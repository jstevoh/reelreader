/**
 * The shot list (PLAN 47p-5): where each cut falls to the frame, how long
 * each shot runs, each shot's palette, and how many of the cuts land on a
 * beat of the music. Beside watch.mjs, which hands it the samples' rows, the
 * cuts it found, the sound it decoded and how to decode the picture again.
 *
 * Who asked: an editor reads a film by its cutting first (where the cuts
 * fall, the average shot length, whether the picture is cut to the music),
 * and a colourist by whether shots match. watch.mjs found the cuts, but only
 * to the sample (a quarter of a second at the usual four a second), which is
 * too coarse to say whether a cut sits on a beat: at 120 bpm a beat comes
 * every half second, so a cut known only to within a quarter of a second
 * would land "on a beat" half the time by chance. So:
 *
 *   1. Every hard cut is found again to the frame. The picture is decoded
 *      once more at its own frame rate, at 32x18 grey (cheap: the decoder's
 *      work is the same pass the samples cost, the output a few hundred bytes
 *      a frame), and inside the one sample interval where watch.mjs saw the
 *      cut, the cut is the frame that differs most from the one before. A
 *      dissolve has no one frame; it keeps its middle and is left out of the
 *      beat count (a dissolve is not cut on anything).
 *
 *   2. The beat comes from the sound itself, not the loudness rows (one value
 *      a sample, again too coarse). An onset envelope at 10 ms hops: the rise
 *      in log energy over the hops before, on the whole band and on the low
 *      band (a one-pole filter at about 150 Hz, where a kick drum sits), so a
 *      drum hit under a held chord still rises. The beats are then tracked
 *      by dynamic programming over that envelope (Ellis 2007, "Beat tracking
 *      by dynamic programming"): each hop's score is its own onset strength
 *      plus the best score one beat period back, less a penalty for a gap
 *      unlike the period. This is the method librosa uses, and it was chosen
 *      over the obvious one, a grid at the tempo from the envelope's
 *      autocorrelation, because a grid drifts: a period off by one 10 ms hop
 *      is a whole beat off after fifty beats, and three minutes at 120 bpm is
 *      360. The tracker follows the music's own beats and so cannot drift.
 *
 *   3. A cut is on a beat when it falls within BEAT_TOL of one. 70 ms is
 *      about two frames at 30 fps, the window an editor cutting "on the beat"
 *      by eye lands in. Every such count is printed beside what chance alone
 *      would give (twice the tolerance over the beat period: 28% at 120 bpm),
 *      because a share of cuts on a beat means nothing without it.
 *
 * A palette per shot is the shot's colour histogram (the 4x4x4 one the cut
 * test already keeps on every row) summed over its samples, its strongest
 * bins as colours. Coarse (64 colours), and said so: it tells shots apart and
 * says when one is warmer than the next, not a grade.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { esc } from './watchreport.mjs';
import { defineWeights } from './watchweights.mjs';
import { late } from './watchhdr.mjs';

/**
 * The shot list's numbers, adjustable through the config's `weights.shots`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): the beat (how near
 * a cut must land, when the count is luck, when cuts sit between the beats,
 * the tempo finder's bars), the motion accents inside shots, the lurch, and a
 * shot's palette. The exported names (BEAT_TOL, ONSET_DB, LURCH_*, ACCENT_*)
 * are the defaults, the package's API; the reads use the weights in force.
 * The envelope's hop, the tempo prior around 120 bpm and its 0.3 to 1 s range
 * are how the beat is computed, not bars, so they stay constants; so do the
 * seek costs, which are speed and not judgement.
 */
export const shotWeights = defineWeights('shots', {
  beat: { tol: 0.07, luckP: 0.05, minCuts: 3, offBeatSpread: 0.375 },
  tempo: { onsetDb: 3, minOnsets: 8, minCorr: 0.1 },
  accent: { ratio: 3, min: 1, winSec: 2, maxChance: 0.4, floor: 0.05 },
  lurch: { stillSec: 0.5, stillMax: 1.0, withinSec: 0.3, min: 4, ratio: 1.5 },
  paletteShare: 0.08,
}, 'shots: cuts on the beat, the tempo, motion hits, lurches, each shot\'s palette (watchshots.mjs)');
const SD = shotWeights.defaults;
export const BEAT_TOL = SD.beat.tol;
export const HOP = 0.01;
/** The rise, in dB over the hops before, that counts as an onset when tempoPeriod counts them. */
export const ONSET_DB = SD.tempo.onsetDb;
const SR = 8000;

/**
 * A still stretch broken by a jump inside one shot (PLAN R-115). A user's 2.0 s
 * closing shot stood still for about a second (motion 0.57) and then lurched into a fast
 * zoom and tilt (10.92); story.md called the shot static, though timeline.png showed the
 * spike. A renderer that stalls and then catches up does exactly this, and so does a
 * still scene where something suddenly moves: the line names the shape and both readings.
 *
 * The bars, in the motion column's units (mean % change between samples): a run of at
 * least LURCH_STILL_S under LURCH_STILL_MAX (a tripod on a still scene reads well under
 * 0.1, H.264's grain a few hundredths; a slow drift 0.5 to 1.5), then within
 * LURCH_WITHIN_S of its end a sample of at least LURCH_MIN that is also LURCH_RATIO times
 * the pace just before the still run (its median over LURCH_STILL_S), when the shot moved
 * before it. Against the pace before and not the shot's whole pace: in the user's shot the
 * fast zoom after the jump is most of the shot, so its own pace hides the jump; and a busy
 * shot that holds and carries on at its own pace is a hold, not a lurch. On the made clips
 * (a test pattern moving about 3 a sample, frozen for a second): resuming where it left
 * off reads 2.4 on release (under LURCH_MIN), resuming three seconds on reads 8.1 (2.5
 * times the pace before: a lurch).
 */
export const LURCH_STILL_S = SD.lurch.stillSec;
export const LURCH_STILL_MAX = SD.lurch.stillMax;
export const LURCH_WITHIN_S = SD.lurch.withinSec;
export const LURCH_MIN = SD.lurch.min;
export const LURCH_RATIO = SD.lurch.ratio;

/** The first still-then-jump in rows [k0, k1) (cut and fade samples never count), or null. */
export function shotLurch(rows, k0, k1, rate) {
  const ok = k => k > k0 && k < k1 && Number.isFinite(rows[k]?.motion) && !rows[k].cut && !rows[k].fade;
  const L = shotWeights().lurch;
  const need = Math.max(2, Math.round(L.stillSec * rate)), within = Math.max(1, Math.round(L.withinSec * rate));
  const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
  for (let k = k0 + 1; k < k1; k++) {
    if (!ok(k) || rows[k].motion >= L.stillMax) continue;
    let e = k; while (e + 1 < k1 && ok(e + 1) && rows[e + 1].motion < L.stillMax) e++;
    if (e - k + 1 >= need) {
      let best = -1;
      for (let j = e + 1; j <= Math.min(k1 - 1, e + within); j++) if (ok(j) && (best < 0 || rows[j].motion > rows[best].motion)) best = j;
      const before = [];
      for (let j = Math.max(k0 + 1, k - need); j < k; j++) if (ok(j)) before.push(rows[j].motion);
      const pace = med(before) ?? 0;
      if (best >= 0 && rows[best].motion >= L.min && rows[best].motion >= L.ratio * pace) {
        return { from: rows[k - 1]?.t ?? rows[k].t, to: rows[e].t, at: rows[best].t, still: med(rows.slice(k, e + 1).map(r => r.motion)), jump: rows[best].motion, pace };
      }
    }
    k = e;
  }
  return null;
}

/** The lurch in words, for the summary and the story brief. */
export const lurchWords = l => `still ${stamp(l.from)}–${stamp(l.to)} (motion ${l.still.toFixed(2)}), then a jump at ${stamp(l.at)} (${l.jump.toFixed(1)}, ${l.pace ? `${(l.jump / l.pace).toFixed(1)}× the pace before it` : 'from a standing start'}): a stall that catches up, or a sudden move`;

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/**
 * The onset envelope of mono 8 kHz samples (Int16Array): one value every HOP
 * seconds, the rise in dB of the band energies over the three hops before,
 * summed over the whole band and the low band, never below zero. A rise is
 * counted only where the sound is above -60 dBFS, so the noise floor of a
 * quiet passage does not make onsets.
 */
export function onsetEnvelope(pcm, sr = SR) {
  const per = Math.round(sr * HOP), n = Math.floor(pcm.length / per);
  const full = new Float64Array(n), low = new Float64Array(n);
  const a = 1 - Math.exp(-2 * Math.PI * 150 / sr);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    let e = 0, el = 0;
    for (let j = i * per; j < (i + 1) * per; j++) {
      const x = pcm[j] / 32768;
      lp += a * (x - lp);
      e += x * x; el += lp * lp;
    }
    full[i] = 10 * Math.log10(e / per + 1e-10);
    low[i] = 10 * Math.log10(el / per + 1e-10);
  }
  const env = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    let r = 0;
    for (const L of [full, low]) {
      if (L[i] < -60) continue;
      const before = Math.max(L[i - 1], L[Math.max(0, i - 2)], L[Math.max(0, i - 3)]);
      r += Math.max(0, L[i] - Math.max(before, -60));
    }
    env[i] = r;
  }
  return env;
}

/**
 * The tempo's period in hops from the envelope's autocorrelation over 60 to
 * 200 bpm, weighted toward 120 bpm on a log scale (as beat trackers do, so a
 * track whose half-time and double-time both correlate gets the one a
 * listener taps). Null when the envelope has no periodic structure: its best
 * lag correlates under 0.1 of its zero lag, or it has fewer than eight
 * onsets (rises of ONSET_DB or more). The count matters more than it looks:
 * a steady 220 Hz tone, measured in 10 ms hops, rises and falls by a few
 * tenths of a dB as its cycles fall across the hops, and that ripple repeats
 * every half second (110 whole cycles), so its autocorrelation found 120 bpm
 * in a tone with no beat at all (the first run of `node scripts/watchshotstest.mjs`).
 */
export function tempoPeriod(env) {
  const n = env.length;
  if (n < 400) return null;
  const T = shotWeights().tempo;
  let peaks = 0;
  for (let i = 1; i + 1 < n; i++) if (env[i] >= T.onsetDb && env[i] >= env[i - 1] && env[i] > env[i + 1]) peaks++;
  if (peaks < T.minOnsets) return null;
  let mean = 0; for (const v of env) mean += v; mean /= n;
  const x = Float64Array.from(env, v => v - mean);
  let r0 = 0; for (const v of x) r0 += v * v;
  if (!(r0 > 0)) return null;
  const lo = Math.round(0.3 / HOP), hi = Math.round(1.0 / HOP);
  let best = null, bestW = -Infinity, bestR = 0;
  for (let lag = lo; lag <= hi; lag++) {
    let r = 0; for (let i = lag; i < n; i++) r += x[i] * x[i - lag];
    r /= r0;
    const bpm = 60 / (lag * HOP);
    const w = r * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    if (w > bestW) { bestW = w; best = lag; bestR = r; }
  }
  return bestR >= T.minCorr ? best : null;
}

/**
 * Beat times in seconds (on the clip's clock, starting at `t0`) from an onset
 * envelope, by Ellis's dynamic programme with the period from tempoPeriod.
 * Tightness 100 is librosa's default: a gap of 1.2 periods costs 3.3, a
 * strong onset after normalising is 3 to 10, so the tracker takes a beat
 * slightly off the period for a real hit but not a whole half period.
 */
export function trackBeats(env, { t0 = 0, tightness = 100 } = {}) {
  const P = tempoPeriod(env);
  if (!P) return { beats: [], period: null, bpm: null };
  const n = env.length;
  let sd = 0, m = 0; for (const v of env) m += v; m /= n;
  for (const v of env) sd += (v - m) ** 2; sd = Math.sqrt(sd / n) || 1;
  const o = Float64Array.from(env, v => v / sd);
  const score = new Float64Array(n), back = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let best = 0, arg = -1;
    for (let j = i - 2 * P; j <= i - Math.round(P / 2); j++) {
      if (j < 0) continue;
      const pen = -tightness * Math.log((i - j) / P) ** 2;
      const s = score[j] + pen;
      if (arg < 0 || s > best) { best = s; arg = j; }
    }
    score[i] = o[i] + (arg >= 0 ? best : 0);
    back[i] = arg >= 0 && best > 0 ? arg : -1;
  }
  // The last beat: the best score in the final period (scores grow along
  // the clip, so the overall maximum would always sit at its very end).
  let end = n - 1;
  for (let i = Math.max(0, n - P); i < n; i++) if (score[i] > score[end]) end = i;
  const beats = [];
  for (let i = end; i >= 0; i = back[i]) { beats.push(t0 + i * HOP); if (back[i] < 0) break; }
  beats.reverse();
  return { beats, period: P * HOP, bpm: 60 / (P * HOP) };
}

/** Each frame of the watched window as 32x18 grey, with its time on the samples' clock. */
function tinyFrames({ ff, seek, pre = '', from = 0 }) {
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf', late(`${pre}setpts=PTS-STARTPTS,scale=32:18:flags=area,format=gray,showinfo`),
      '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      const times = [...err.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.]+)/g)].map(m => from + Number(m[1]));
      const b = Buffer.concat(chunks), size = 32 * 18, frames = [];
      for (let i = 0; i < Math.min(times.length, Math.floor(b.length / size)); i++) frames.push({ t: times[i], px: b.subarray(i * size, (i + 1) * size) });
      resolve(frames);
    });
  });
}

/**
 * The stretches of the samples' clock that frame-exact cut times need: for
 * each hard cut at sample k, from `pad` before the sample before it to `pad`
 * after it (refineCut looks inside (t(k-1), t(k)] and compares each frame
 * with the one before, so the pad keeps that one in), joined where they
 * touch, and kept inside [from, end].
 */
export function cutWindows(rows, hard, { pad = 0.15, from = 0, end = Infinity } = {}) {
  const wins = hard.map(k => [Math.max(from, (rows[k - 1]?.t ?? rows[k].t) - pad), Math.min(end, rows[k].t + pad)]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const w of wins) { if (out.length && w[0] <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], w[1]); else out.push([...w]); }
  return out;
}

/** How many seconds of picture a window costs to decode beyond its own length: the seek lands on the keyframe before it. */
export const SEEK_COST_S = 1.5;
/** The longest stretch read whole: below it the windows' seeks save too little to be worth their ffmpeg starts. */
export const WINDOWS_FROM_S = 30;

/**
 * The same frames as tinyFrames, for the windows only (R-120). Each window is
 * its own ffmpeg run with an input seek, which lands on the keyframe before
 * the window and decodes from there (ffmpeg's accurate seek), not from the
 * start of the file.
 *
 * The clock: a seek by `-ss S` puts the file's time F at F - S, while the
 * samples' clock puts F at F - ps, ps being where the watched window's first
 * frame sits (watch.mjs's pictureStart, which is on the same seek-shifted
 * clock as the full read). So a window [a, b] on the samples' clock is read
 * from S = a + ps, and a frame there at p is at p + S - ps. Four at a time:
 * each run is mostly the decoder's start and its keyframe's distance.
 */
function tinyWindows({ ff, file, pre = '', windows, ps = 0 }) {
  const one = ([a, b]) => new Promise((resolve, reject) => {
    const S = Math.max(0, a + ps);
    const p = spawn(ff, ['-hide_banner', '-nostats', '-ss', S.toFixed(4), '-i', file, '-t', (b - a + 1e-3).toFixed(4), '-an', '-vf', late(`${pre}scale=32:18:flags=area,format=gray,showinfo`),
      '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      const times = [...err.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.]+)/g)].map(m => Number(m[1]) + S - ps);
      const buf = Buffer.concat(chunks), size = 32 * 18, frames = [];
      for (let i = 0; i < Math.min(times.length, Math.floor(buf.length / size)); i++) frames.push({ t: times[i], px: buf.subarray(i * size, (i + 1) * size) });
      resolve(frames);
    });
  });
  return (async () => {
    const res = new Array(windows.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(4, windows.length) }, async () => { while (next < windows.length) { const i = next++; res[i] = await one(windows[i]); } }));
    return res.flat().sort((x, y) => x.t - y.t);
  })();
}

/**
 * A hard cut's time to the frame: inside (t(k-1), t(k)], the frame that
 * differs most from the one before it. The sample at k is the last frame at
 * or before t(k) (watch.mjs's clock), so the new shot's first frame lies in
 * that interval. Falls back to t(k) when no frame lies there.
 */
export function refineCut(frames, tPrev, tCut) {
  let best = null, bestD = -1;
  for (let i = 1; i < frames.length; i++) {
    const f = frames[i];
    if (f.t <= tPrev + 1e-6 || f.t > tCut + 1e-6) continue;
    let d = 0; const a = frames[i - 1].px, b = f.px;
    for (let j = 0; j < a.length; j++) d += Math.abs(a[j] - b[j]);
    if (d > bestD) { bestD = d; best = f.t; }
  }
  return best ?? tCut;
}

const hex = bin => {
  const c = v => (32 + 64 * v).toString(16).padStart(2, '0');
  return `#${c(bin >> 4)}${c((bin >> 2) & 3)}${c(bin & 3)}`;
};

/** A shot's palette: its strongest colour bins (at least 8% of its pixels), three at most. */
export function shotPalette(rows) {
  const sum = new Float64Array(64); let n = 0;
  for (const r of rows) { if (!r.hist || r.cut || r.fade || r.title) continue; for (let i = 0; i < 64; i++) sum[i] += r.hist[i]; n++; }
  if (!n) return [];
  return [...sum].map((v, i) => ({ colour: hex(i), share: v / n })).filter(c => c.share >= shotWeights().paletteShare).sort((a, b) => b.share - a.share).slice(0, 3);
}

/**
 * The beat read of a list of cut times: how many lie within `tol` of a beat,
 * and what chance would give. Null with no beats.
 */
export function cutsOnBeat(cutTimes, beat, tol = shotWeights().beat.tol) {
  if (!beat?.beats?.length || !beat.period) return null;
  const bs = beat.beats;
  const offs = cutTimes.map(t => {
    let lo = 0, hi = bs.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (bs[mid] < t) lo = mid; else hi = mid; }
    const near = Math.abs(bs[lo] - t) < Math.abs(bs[hi] - t) ? bs[lo] : bs[hi];
    return t - near;
  });
  const on = offs.filter(d => Math.abs(d) <= tol).length;
  const chance = Math.min(1, (2 * tol) / beat.period);
  return { on, of: cutTimes.length, offsets: offs, chance, bpm: beat.bpm, tol, ...offsetRead(offs, tol), p: binomTail(on, cutTimes.length, chance) };
}

/**
 * How far the events sit from their beats, beyond the yes or no of on or off
 * (PLAN R-129). Two numbers, because they answer two questions an editor asks:
 *
 *   lag      the signed mean offset of the events that are on a beat, in
 *            seconds: positive when they land after it. An editor who cuts by
 *            ear tends to cut a little late (the hand follows the hit); one
 *            who cuts on the waveform lands on it. Only the on-beat events,
 *            since an event a quarter beat off has no "early" or "late": it
 *            is equally far from two beats, and its sign is a coin.
 *   spread   the mean absolute offset over every event, on or off: how tight
 *            the whole edit is to the music. Chance alone (events anywhere)
 *            gives a quarter of the beat period, 125 ms at 120 bpm, printed
 *            beside it as `spreadChance`'s companion in the words.
 *
 * Null for an empty list.
 */
export function offsetRead(offs, tol = shotWeights().beat.tol) {
  if (!offs.length) return { lag: null, spread: null };
  const onOffs = offs.filter(d => Math.abs(d) <= tol);
  return { lag: onOffs.length ? onOffs.reduce((a, b) => a + b, 0) / onOffs.length : null,
    spread: offs.reduce((a, b) => a + Math.abs(b), 0) / offs.length };
}

/**
 * The chance that `n` events dropped anywhere would put `k` or more on a beat,
 * each landing with probability `q`: the binomial upper tail. The share on a
 * beat says how much; this says whether it could be luck. Five of seven at 28%
 * is 2.1%, so not luck; two of three is 19%, too few cuts to tell.
 */
export function binomTail(k, n, q) {
  if (!n || k <= 0 || q >= 1) return 1;
  if (q <= 0) return k > 0 ? 0 : 1;
  let p = 0, c = 1;   // c = n choose i, built up as i runs
  for (let i = 0; i <= n; i++) {
    if (i >= k) p += c * q ** i * (1 - q) ** (n - i);
    c = (c * (n - i)) / (i + 1);
  }
  return Math.min(1, p);
}

/**
 * Big changes of motion inside shots, and whether they land on the beat
 * (PLAN R-129). An edit can hit the music without cutting: a whip pan, a
 * dancer's stamp, a flash of the plate, a jolt of the camera. Those read as a
 * spike in the motion column inside one shot, and they are what a music
 * video or a light show is timed on.
 *
 * An accent is a sample that is a local peak of motion (no lower than either
 * neighbour), at least ACCENT_RATIO times the shot's median motion over the
 * ACCENT_WIN_S around it and at least ACCENT_MIN (so a still shot's grain,
 * a few hundredths, never makes accents of noise), and not a cut, not inside
 * a fade, and not the first sample after a cut (whose motion is measured
 * across it). A sample's motion is the change from the sample before, so the
 * jolt happened somewhere between the two: its time is put at their middle,
 * and the window for "on a beat" widens to half the sample interval when that
 * is wider than BEAT_TOL (at 10 samples a second it is 50 ms, under BEAT_TOL;
 * at 4 a second, 125 ms). When that window makes chance more than
 * ACCENT_MAX_CHANCE the read is not made: at 4 samples a second and 120 bpm,
 * half of all moments are "on a beat", and a count would mean nothing; the
 * result says why instead.
 *
 * Calibrated on made clips (scripts/watchshotstest.mjs (j)): a test pattern
 * that sits still and jolts for two frames on every beat of a 120 bpm click
 * track, watched at 10 samples a second, puts every accent on a beat; the same
 * pattern jolting on the off-beat puts none there.
 */
export const ACCENT_RATIO = SD.accent.ratio;
export const ACCENT_MIN = SD.accent.min;
export const ACCENT_WIN_S = SD.accent.winSec;
export const ACCENT_MAX_CHANCE = SD.accent.maxChance;
export function motionAccents(rows, rate) {
  const ok = k => k > 0 && !rows[k].cut && !rows[k].fade && !rows[k - 1].cut;
  const A = shotWeights().accent;
  const half = Math.max(1, Math.round((A.winSec * rate) / 2));
  const out = [];
  for (let k = 1; k < rows.length; k++) {
    if (!ok(k)) continue;
    const m = rows[k].motion;
    if (!(m >= A.min)) continue;
    if ((ok(k - 1) && rows[k - 1].motion > m) || (k + 1 < rows.length && ok(k + 1) && rows[k + 1].motion > m)) continue;
    const around = [];
    for (let j = Math.max(1, k - half); j <= Math.min(rows.length - 1, k + half); j++) if (j !== k && ok(j)) around.push(rows[j].motion);
    if (around.length < 2) continue;
    around.sort((a, b) => a - b);
    const med = around[around.length >> 1];
    if (m < A.ratio * Math.max(med, A.floor)) continue;
    out.push({ k, t: (rows[k].t + rows[k - 1].t) / 2, motion: m });
  }
  return out;
}

/** The accents' beat read: cutsOnBeat on their times with the wider window, or why not. */
export function motionOnBeat(rows, rate, beat) {
  if (!beat?.beats?.length || !beat.period) return null;
  const w = shotWeights();
  const tol = Math.max(w.beat.tol, 0.5 / rate);
  const chance = Math.min(1, (2 * tol) / beat.period);
  if (chance > w.accent.maxChance) return { of: 0, tol, chance, coarse: true };
  const acc = motionAccents(rows, rate);
  const r = cutsOnBeat(acc.map(a => a.t), beat, tol);
  // No lag: an accent's time is only known to half a sample interval, so an
  // early or late of a few tens of milliseconds would be the sampling's, not the edit's.
  return { on: r.on, of: r.of, chance: r.chance, tol, spread: r.spread, p: r.p, times: acc.map(a => a.t) };
}

/**
 * The whole shot list for one run. `rows`, `cuts`, `dissolves` and `rate`
 * as watch.mjs keeps them; `pcm` the sound it decoded (null without one);
 * `ff`, `seek`, `pre`, `from` to decode the picture again for the frame-exact
 * cuts; `end` the watched window's end. Writes shots.csv into `out`.
 * `cutAt` (sample index to seconds) gives a hard cut's time when a reader
 * that saw every frame already placed it (TransNet V2, R-89): it is kept, not
 * found again.
 */
export async function shotList({ rows, cuts, dissolves = [], cutAt = new Map(), rate, pcm = null, ff, seek, pre = '', from = 0, end, out = null, frameExact = true, file = null, ps = 0, seekable = false, refine = 'auto' }) {
  const n = rows.length;
  const stop = end ?? (n ? rows[n - 1].t + 1 / rate : 0);
  const dissolveAt = new Map(dissolves.map(v => [v.mid, v]));
  const hard = cuts.filter(k => !dissolveAt.has(k) && !cutAt.has(k));
  // Frame-exact cut times (R-120). What was reported: on 5-20 minute videos
  // this was the slowest step of a batch, past a 180 s timeout, since it
  // decoded every native frame of the whole video for a handful of cuts.
  // Now a long, seekable clip decodes only a window around each cut, when
  // the windows (and a keyframe's distance before each) come to under half
  // the clip; a short clip, a stream with no duration in its header (a
  // MediaRecorder WebM, which seeks badly), or one cut every few seconds,
  // still reads whole. `frameExact: false` (--no-frame-exact, --metrics-only)
  // keeps the samples' times. `refine` forces 'whole' or 'windows' (tests).
  let frames = [], how = null;
  if (hard.length && ff && seek && frameExact) {
    const wins = cutWindows(rows, hard, { from, end: stop });
    const cost = wins.reduce((a, [x, y]) => a + y - x + SEEK_COST_S, 0);
    how = refine !== 'auto' ? refine : file && seekable && stop - from > WINDOWS_FROM_S && cost < (stop - from) / 2 ? 'windows' : 'whole';
    try { frames = how === 'windows' ? await tinyWindows({ ff, file, pre, windows: wins, ps }) : await tinyFrames({ ff, seek, pre, from }); } catch { frames = []; }
    if (!frames.length) how = null;
  }
  const bounds = cuts.map(k => {
    const v = dissolveAt.get(k);
    if (v) return { k, t: rows[k].t, kind: 'dissolve', from: rows[v.from].t, to: rows[v.to].t };
    if (cutAt.has(k)) return { k, t: cutAt.get(k), kind: 'cut' };
    return { k, t: frames.length ? refineCut(frames, rows[k - 1]?.t ?? rows[k].t - 1 / rate, rows[k].t) : rows[k].t, kind: 'cut' };
  });
  const env = pcm && pcm.length > SR ? onsetEnvelope(pcm) : null;
  const beat = env ? trackBeats(env, { t0: from }) : null;
  const onBeat = cutsOnBeat(bounds.filter(b => b.kind === 'cut').map(b => b.t), beat);
  const starts = [{ t: n ? rows[0].t : from, kind: 'start', k: 0 }, ...bounds];
  let ci = 0;
  const shots = starts.map((s, i) => {
    const e = i + 1 < starts.length ? starts[i + 1].t : stop;
    const k1 = i + 1 < starts.length ? starts[i + 1].k : n;
    const off = s.kind === 'cut' && onBeat ? onBeat.offsets[ci++] : null;
    return { n: i + 1, start: s.t, end: e, length: e - s.t, startsWith: s.kind,
      onBeat: off == null ? null : Math.abs(off) <= shotWeights().beat.tol, beatOffset: off, palette: shotPalette(rows.slice(s.k, k1)), lurch: shotLurch(rows, s.k, k1, rate) };
  });
  const lens = shots.map(s => s.length);
  const avg = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length);
  const res = { count: shots.length, avg, shortest: Math.min(...lens), longest: Math.max(...lens), shots,
    beat: beat?.bpm ? { bpm: beat.bpm, beats: beat.beats.length } : null,
    onBeat: onBeat && { on: onBeat.on, of: onBeat.of, chance: onBeat.chance, tol: onBeat.tol, lag: onBeat.lag, spread: onBeat.spread, p: onBeat.p },
    motionOnBeat: beat?.bpm ? motionOnBeat(rows, rate, beat) : null,
    frameExact: frames.length > 0 || (cutAt.size > 0 && cutAt.size === bounds.filter(b => b.kind === 'cut').length), refined: how };
  res.lines = shotLines(res, { hasSound: !!pcm });
  if (out) res.csv = writeShotsCsv(res, out);
  return res;
}

/** The summary's lines for a shot list. */
export function shotLines(s, { hasSound = true } = {}) {
  const pace = s.count > 1
    ? `${s.count} shots, average ${s.avg.toFixed(1)} s (shortest ${s.shortest.toFixed(1)} s, longest ${s.longest.toFixed(1)} s)`
    : `one shot, ${s.avg.toFixed(1)} s, no cuts`;
  let beatLine;
  if (!hasSound) beatLine = 'no sound, so no beat to cut on';
  else if (!s.beat) beatLine = 'no steady beat found in the sound';
  else if (!s.onBeat?.of) beatLine = `a beat at about ${s.beat.bpm.toFixed(0)} bpm, no hard cuts to land on it`;
  else beatLine = `${s.onBeat.on} of ${s.onBeat.of} hard cuts on a beat (within ${Math.round(s.onBeat.tol * 1000)} ms) at about ${s.beat.bpm.toFixed(0)} bpm, against ${Math.round(s.onBeat.of * s.onBeat.chance * 10) / 10} by chance (${(s.onBeat.chance * 100).toFixed(0)}%)`;
  const lurches = s.shots.filter(x => x.lurch);
  return [`- shots: ${pace}; ${beatLine}${s.count > 1 && !s.frameExact ? '; cut times to the sample only' : ''}`,
    ...(s.beat && hasSound ? syncLines(s) : []),
    ...lurches.map(x => `- a still stretch broken by a jump in shot ${x.n}: ${lurchWords(x.lurch)}`)];
}

/**
 * The line on how tight the edit sits to the beat (R-129): how late or early the
 * on-beat cuts land, how far the cuts sit from a beat on average against what
 * chance gives (a quarter of the period), whether the count could be luck, and the
 * same for the big changes of motion inside shots.
 */
const ms = x => `${Math.round(Math.abs(x) * 1000)} ms`;
const lagWords = x => (Math.abs(x) < 0.0055 ? 'right on it' : `${ms(x)} ${x > 0 ? 'late' : 'early'} on average`);
// Fewer on the beat than chance, and sitting near the half-beat on average:
// placed between the beats on purpose (an off-beat edit), not merely loose.
const between = (x, period) => x.on < x.of * x.chance && x.spread >= shotWeights().beat.offBeatSpread * period;
const luck = p => (p < shotWeights().beat.luckP ? `not luck (p ${p < 0.001 ? '< 0.001' : p.toFixed(3)})` : `could be luck (p ${p.toFixed(2)})`);
export function syncLines(s) {
  const period = 60 / s.beat.bpm, parts = [];
  const o = s.onBeat;
  if (o?.of) {
    parts.push(`cuts sit ${ms(o.spread)} from the nearest beat on average (chance ${ms(period / 4)})`);
    if (o.on) parts.push(`the on-beat cuts land ${lagWords(o.lag)}`);
    if (o.of >= shotWeights().beat.minCuts) parts.push(between(o, period) ? 'they fall between the beats (off-beat)' : `the count is ${luck(o.p)}`);
  }
  const m = s.motionOnBeat;
  if (m?.coarse) parts.push(`motion hits not timed: samples too far apart to place them within a beat (${ms(m.tol)} window, ${(m.chance * 100).toFixed(0)}% by chance); watch with --rate 10`);
  else if (m && !m.of) parts.push('no big changes of motion inside shots to land on the beat');
  else if (m) parts.push(`${m.on} of ${m.of} big changes of motion inside shots on a beat (within ${ms(m.tol)}), against ${Math.round(m.of * m.chance * 10) / 10} by chance, ${ms(m.spread)} from a beat on average${m.of < shotWeights().beat.minCuts ? '' : between(m, period) ? ', between the beats (off-beat)' : `, ${luck(m.p)}`}`);
  return parts.length ? [`- beat sync: ${parts.join('; ')}`] : [];
}

/** shots.csv in `out`; with the scale read's columns once it has graded the shots (scripts/watchscale.mjs). */
export function writeShotsCsv(s, out) {
  const f = path.join(out, 'shots.csv');
  const q = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const scaled = s.shots.some(x => x.scale !== undefined);
  const lines = [`shot,start_s,end_s,length_s,starts_with,on_beat,beat_offset_s,palette${scaled ? ',scale,face_height' : ''}`,
    ...s.shots.map(x => [x.n, x.start.toFixed(3), x.end.toFixed(3), x.length.toFixed(3), x.startsWith, x.onBeat == null ? '' : x.onBeat ? 1 : 0,
      x.beatOffset == null ? '' : x.beatOffset.toFixed(3), q(x.palette.map(c => `${c.colour} ${(c.share * 100).toFixed(0)}%`).join(' ')),
      ...(scaled ? [x.scale ?? '', x.face == null ? '' : x.face.toFixed(3)] : [])].join(','))];
  fs.writeFileSync(f, lines.join('\n') + '\n');
  return f;
}

/** For design.json: the shot list without its summary lines. */
export function shotsOut(s) {
  if (!s) return null;
  const { lines, csv, scaleLine, ...rest } = s;
  return rest;
}

/** The report page's section, after the timeline (writeReport's `extra`). */
export function shotSection(s) {
  if (!s) return null;
  const sw = p => p.map(c => `<span title="${esc(c.colour)} ${(c.share * 100).toFixed(0)}%" style="display:inline-block;width:${Math.max(10, Math.round(c.share * 60))}px;height:14px;border-radius:3px;margin-right:2px;vertical-align:-2px;background:${esc(c.colour)}"></span>`).join('');
  const scaled = s.shots.some(x => x.scale !== undefined);
  const sc = x => (scaled ? `<td>${esc(x.scaleChange ? `${x.scaleChange.from} to ${x.scaleChange.to}` : x.scale ?? '')}${x.face ? ` (${Math.round(x.face * 100)}%)` : x.scaleFrom === 'body' && x.body ? ` (${Math.round(x.body * 100)}%)` : ''}</td>` : '');
  const rows = s.shots.map(x => `<tr><td>${x.n}</td><td>${esc(stamp(x.start))}</td><td>${x.length.toFixed(1)} s</td><td>${esc(x.startsWith)}</td><td>${x.onBeat == null ? '' : x.onBeat ? `on (${(x.beatOffset * 1000).toFixed(0)} ms)` : `off (${(x.beatOffset * 1000).toFixed(0)} ms)`}</td><td>${sw(x.palette)}</td>${sc(x)}</tr>`).join('');
  return { after: 'timeline', id: 'shots', title: 'Shot list',
    html: `<p>${esc(s.lines[0].replace(/^- shots: /, ''))}.${s.scaleLine ? ` ${esc(s.scaleLine.replace(/^- shot scale \(([^)]+)\): /, 'Shot scale, $1: '))}.` : ''} Every shot is in shots.csv beside this page.</p>${(s.lines.find(l => l.startsWith('- beat sync: ')) ?? '') && `<p>${esc(s.lines.find(l => l.startsWith('- beat sync: ')).replace(/^- beat sync: /, 'Beat sync: '))}.</p>`}<div class="scroll"><table><thead><tr><th>#</th><th>starts</th><th>length</th><th>after</th><th>beat</th><th>palette</th>${scaled ? '<th title="from the largest face, or largest body when no face shows: its height as a share of the frame\'s">scale</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>` };
}
