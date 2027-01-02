/**
 * The sound's hits, and whether the picture answers them (PLAN R-400).
 *
 * What was asked. A person judging blind pairs of liquid light films made to
 * songs (2026-12-23 and 12-24) kept writing one reason for a loss: "A isn't
 * reactive to the music", "B reacts to the music better", "kinda boring and
 * not reactive to the music", "there needs to be more movement on the clap",
 * "a little more movement on the beat". Nothing here could say it. The sync
 * line sets motion against loudness four times a second, which is whole
 * sections rising and falling together, and the beat sync (watchshots.mjs)
 * asks whether cuts and big jumps of motion sit on a steady beat's grid, ten
 * times a second at best. What the person saw happens inside a tenth of a
 * second: a drum is struck, and the picture either does something on that
 * frame or it does not.
 *
 * What it measures. Two things are read every frame, on a small grey copy of
 * the picture (HITS_W wide, sixteen bits a pixel, since at eight the rounding
 * of a dim picture is as big as the changes looked for):
 *
 *   form    how much of the picture's light is somewhere else than in the
 *           frame before, as a % of all its light, once the two frames are
 *           levelled to one brightness. Movement, a push, new material, a
 *           wipe: anything that changes where the light is.
 *   light   how far the whole picture's brightness stepped, as a % of it. A
 *           lamp that flashes, a fade, an exposure pumping.
 *
 * The hits come from the sound itself: the peaks of the onset envelope the
 * beat reader already makes (watchshots.mjs onsetEnvelope: the rise in level
 * over the three hundredths of a second before, whole band plus low band), at
 * least `hitDb` high. No beat is needed, so a live band that drifts, a
 * syncopated clap and a single door slam all count; a steady tone, speech
 * over a pad or a wash of noise have few or none, and the read says so
 * instead of reading ripple.
 *
 * Then, hit by hit, the biggest step of the picture in the `winSec` after the
 * hit is set against the biggest in the `winSec` before it. Two windows of
 * one length, side by side, so a film that is simply busy, or busier in the
 * loud part of a song, is busy on both sides and answers nothing; a picture
 * that knows nothing of the sound is ahead after as often as before, a coin.
 * So the first number is a count, with what chance gives beside it and how
 * likely chance is to have given it (the same binomial tail the cuts on a
 * beat use); the second, `lift`, is the sum of the steps after over the sum
 * before; the third, `size`, is how much more of the picture's light changed
 * after than before, in % of its light, because a tiny corner twitching on a
 * still picture has a large lift and nobody calls that reacting; the fourth,
 * `lagMs`, is how long after the hit the biggest step came.
 *
 * The windows start `guardSec` early: a film's sound and picture are seldom
 * laid closer than a frame, and a step drawn on the hit's own frame belongs
 * to the hit. A hit less than `gapSec` after another is left out, since the
 * one before is still in its "before"; so is a hit within `cutSec` of a cut,
 * because a cut on the beat is the shot list's to count and would read here
 * as the largest answer of all.
 *
 * Bass and bright. "On the clap" and "on the beat" are different asks, so
 * each hit is sorted by where its rise is: `bright` when the band over 1 kHz
 * rises by `brightDb` and by more than the band under 150 Hz does (a clap, a
 * snare or a hat standing clear of the bass), `bass` when the low band rises
 * by `bassDb` (a kick or a bass note). At 8 kHz a snare or clap laid on a kick
 * loses everything above 4 kHz and reads as bass, and a kick that starts near
 * the end of a hop can split its slow low rise across two hops while its
 * attack spikes the high band in one. When `hitsFile` decodes a second mono
 * copy at 22 kHz (PLAN R-403), any hit with a low rise is judged by its
 * sustained energy above 3 kHz instead: two hops (20 ms) after the onset
 * peak, a kick's beater click has faded while a snare or clap is still loud.
 *
 * Calibrated on real films (2026-12-24, 65 films of one fluid light show made
 * to five songs, 20 to 42 s each at 60 frames a second), where a look that
 * answers a hit does it in the first or second frame after it, 17 to 33 ms:
 *
 *   - One build, one look, one song, filmed with and without a press on the
 *     glass tied to the clap: on the bright hits 4.3x (25 of 26) without it
 *     and 21x (26 of 26) with it, size 1.9% and 13%; on the bass hits, which
 *     the press is not tied to, 4.8x and 2.2x. A second look to a second
 *     song: 2.1x and 5.1x, size 0.5% and 2.0%.
 *   - The person's own words, on seven pairs where the music was named. The
 *     look they called more reactive has the larger lift in six: in four it
 *     answers and the other does not (1.39x against 1.02x, 1.41x against
 *     1.02x, 1.21x against 1.06x, 1.24x against 1.11x), in one both do, the
 *     one with fifty times the size (1.39x and 1.6% against 1.11x and 0.03%),
 *     and in one neither count is past luck (1.13x against 0.97x). The
 *     seventh is on a song with no drums, where what "fits" is not an answer
 *     to a hit, and the read has it the other way round (PLAN R-401).
 *   - A second person ticked "fits the music" on five of twenty films: four
 *     of the five answer their hits. Of the fifteen not ticked, seven answer
 *     too. So an answer is not a promise of a tick; too few to say more.
 *   - The two looks told "more movement on the beat" and "on the clap" answer
 *     nearly every hit (3.0x, 39 of 46; 4.6x, 29 of 29) but with 0.3% and
 *     1.2% of their light, where the looks called reactive on the same songs
 *     move 1.4 to 2.2%. That is why `size` is printed beside `lift`: a small
 *     thing moving on every beat is in time, and still is not much.
 *   - Luck: each film's picture set against the hits of the other songs, 585
 *     reads. Nine were said to answer (1.5%), and 37 to be late (6.3%; the
 *     songs share a tempo, so a look pulsing to its own is out of step with
 *     another in the same way every beat).
 *
 * What it cannot see, and says where it can:
 *
 *   - A slow answer: a swell that takes half a second to build after a bass
 *     note is inside neither window. The sync line and the sections line are
 *     for that; nothing yet times a swell to a note (PLAN R-402).
 *   - Whether the change is movement. A patch that brightens under a press
 *     and liquid pushed aside by it both change where the light is, and both
 *     read as `form`; only the whole picture's light is told apart. ChromaGlass's
 *     own check (its `npm run beatlock`) fits a slide to each window of the
 *     picture and lets the brightness go, which tells the two apart on its own
 *     plates and stops at two pixels a frame.
 *   - A picture that pulses in time but a steady half beat late: it reads as
 *     no answer, or as fewer hits answered than a coin, which the line names.
 *   - A clap laid on a kick that is very quiet, ends inside 20 ms, or keeps
 *     all its energy under 3 kHz still counts as bass. Stronger snares and
 *     claps on a kick are split by the second 22 kHz decode (PLAN R-403).
 *   - How much is enough. A look of fine moving lines changes half its light
 *     on any frame (one read 29%), so `size` compares takes of one look, not
 *     one look with another (PLAN R-404).
 *   - Fit. Calm pictures for calm music is a judgement, not a measure; this
 *     counts answers to hits, and a song without hits has none to count.
 *   - Only the first `maxSec` of the span are read: it is one more decode of
 *     every frame, and a minute holds a hundred hits.
 */
import { spawn } from 'node:child_process';
import { esc } from './watchreport.mjs';
import { onsetEnvelope, binomTail, HOP } from './watchshots.mjs';
import { defineWeights } from './watchweights.mjs';
import { late } from './watchhdr.mjs';

/** The grey copy's width, and the sound's sample rate as watch.mjs decodes it: how it is read, not judgements. */
export const HITS_W = 160;
const SR = 8000;
// A second decode at 22.05 kHz keeps the band above 4 kHz that 8 kHz drops,
// for classifying hits alone; hit times still come from the 8 kHz envelope.
// Two hops (20 ms) past the onset peak skips a kick's brief beater click while
// a snare or clap is still ringing; needing both a `brightDb` rise over the
// hops before and a level within LAYER_DB of the low peak rejects steady
// washes and quiet hats buried under a kick.
const KIND_SR = 22050;
const LAYER_HZ = 3000;
const LAYER_DB = -30;
// Slow brightness swells (PLAN R-402): cross-correlate the sound's onset
// envelope with the picture's mean brightness over 0 to SWELL_MAX_SEC after
// each hit, on the same 10 ms hop grid. Mean brightness keeps the peak at the
// swell's top, whereas the absolute step size vanishes there and peaks halfway
// up and down. Subtracting the clip's linear trend clears slow fades without
// bending wide swells; dividing each hit's curve by its own window's spread
// skips flat clips only below SWELL_MIN_REL of the mean brightness (above
// compression ripple). A delay is reported only when the mean curve clears
// SWELL_MIN_R and the per-hit peak lags cluster within SWELL_TOL_SEC far past
// chance (SWELL_MAX_P), so a clip swelling on its own schedule reads no delay.
const SWELL_MAX_SEC = 1;
const SWELL_HALF_HOPS = 3;
const SWELL_MIN_REL = 0.003;
const SWELL_TOL_SEC = 0.1;
const SWELL_MIN_R = 0.85;
const SWELL_MAX_P = 0.001;

export const hitsWeights = defineWeights('hits', {
  hitDb: 10, bassDb: 8, brightDb: 12,
  guardSec: 0.02, winSec: 0.12, gapSec: 0.2, cutSec: 0.15,
  least: 8, kindLeast: 6, luckP: 0.05, secondP: 0.01, lampShare: 0.1, formFloor: 0.025, lightFloor: 0.01,
  words: { lift: [1.25, 2] },
  maxSec: 60,
}, 'the sound\'s hits and whether the picture answers them (watchhits.mjs)');

/*
  The rise, in dB over the three hops before, of the band under 150 Hz and of
  the band over 1 kHz, a value every HOP. Two one-pole filters in a row each
  way (12 dB an octave): with one, a clap at 2 kHz is only 22 dB down in the
  "low" band, and in the gap between two kicks, where that band is nearly
  silent, its rise there was as large as a kick's. Nothing under -70 dBFS
  rises: the floor of a quiet passage is not a hit.
*/
function bandRises(pcm, sr = SR) {
  const per = Math.round(sr * HOP), n = Math.floor(pcm.length / per);
  const lo = new Float64Array(n), hi = new Float64Array(n);
  const aL = 1 - Math.exp(-2 * Math.PI * 150 / sr), aH = 1 - Math.exp(-2 * Math.PI * 1000 / sr);
  let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
  for (let i = 0; i < n; i++) {
    let el = 0, eh = 0;
    for (let j = i * per; j < (i + 1) * per; j++) {
      const x = pcm[j] / 32768;
      l1 += aL * (x - l1); l2 += aL * (l1 - l2);
      h1 += aH * (x - h1); h2 += aH * (h1 - h2);
      el += l2 * l2; eh += (x - h2) * (x - h2);
    }
    lo[i] = 10 * Math.log10(el / per + 1e-10); hi[i] = 10 * Math.log10(eh / per + 1e-10);
  }
  const rise = L => {
    const r = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      if (L[i] < -70) continue;
      r[i] = Math.max(0, L[i] - Math.max(L[i - 1], L[Math.max(0, i - 2)], L[Math.max(0, i - 3)], -70));
    }
    return r;
  };
  return { lo: rise(lo), hi: rise(hi), n };
}

/*
  Per-hop dBFS levels under 150 Hz and over `hiHz` from a higher-rate decode,
  using two cascaded one-pole filters each way (12 dB an octave). Fractional
  hop bounds keep the 22.05 kHz read locked to the 8 kHz hops over a full
  minute without drifting.
*/
function bandLevels(pcm, sr, hiHz) {
  const n = Math.floor(pcm.length / (sr * HOP));
  const lo = new Float64Array(n), hi = new Float64Array(n);
  const aL = 1 - Math.exp(-2 * Math.PI * 150 / sr), aH = 1 - Math.exp(-2 * Math.PI * hiHz / sr);
  let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
  for (let i = 0; i < n; i++) {
    const j0 = Math.round(i * sr * HOP), j1 = Math.round((i + 1) * sr * HOP), len = j1 - j0;
    let el = 0, eh = 0;
    for (let j = j0; j < j1; j++) {
      const x = pcm[j] / 32768;
      l1 += aL * (x - l1); l2 += aL * (l1 - l2);
      h1 += aH * (x - h1); const p1 = x - h1; h2 += aH * (p1 - h2); const p2 = p1 - h2;
      el += l2 * l2; eh += p2 * p2;
    }
    lo[i] = 10 * Math.log10(el / len + 1e-10); hi[i] = 10 * Math.log10(eh / len + 1e-10);
  }
  return { lo, hi, n };
}

/**
 * The sound's hits: [{ t, strength, kind }], `t` in seconds from the first
 * sample plus `t0`, `strength` the onset envelope's peak in dB, `kind`
 * 'bass', 'bright' or 'other'. `pcm` is mono Int16 at 8 kHz, as watch.mjs
 * decodes it. When `kindPcm` (mono Int16 at `kindSr`, default 22050 Hz, on
 * the same clock) is given, the hit kinds separate snares and claps laid on
 * a kick using the sustained band above 3 kHz while keeping hit timing and
 * strength from `pcm`.
 */
export function soundHits(pcm, { t0 = 0, kindPcm = null, kindSr = KIND_SR } = {}, o = hitsWeights()) {
  const env = onsetEnvelope(pcm), B = bandRises(pcm), n = Math.min(env.length, B.n), hits = [];
  const L = kindPcm && kindPcm.length ? bandLevels(kindPcm, kindSr, LAYER_HZ) : null;
  const near = (r, i) => Math.max(r[i - 1], r[i], r[i + 1], r[Math.min(n - 1, i + 2)]);
  const layered = i => {
    if (!L || i + 2 >= L.n) return false;
    const base = Math.max(L.hi[Math.max(0, i - 2)], L.hi[Math.max(0, i - 3)], L.hi[Math.max(0, i - 4)], -70);
    const hi = L.hi[i + 2];
    const lo = Math.max(L.lo[Math.max(0, i - 1)], L.lo[i], L.lo[i + 1], L.lo[i + 2]);
    return hi - base >= o.brightDb && hi - lo >= LAYER_DB;
  };
  for (let i = 2; i + 1 < n; i++) {
    if (!(env[i] >= o.hitDb && env[i] >= env[i - 1] && env[i] > env[i + 1])) continue;
    const lo = near(B.lo, i), hi = near(B.hi, i);
    // With 22 kHz audio, any hit with a low rise is judged by sustained energy
    // above 3 kHz: that catches snares laid on kicks and stops a bare kick
    // whose 150 Hz rise split across two hops from reading as bright.
    const kind = L
      ? (lo >= o.bassDb ? (layered(i) ? 'bright' : 'bass') : (hi >= o.brightDb && hi >= lo) || layered(i) ? 'bright' : 'other')
      : hi >= o.brightDb && hi >= lo ? 'bright' : lo >= o.bassDb ? 'bass' : 'other';
    hits.push({ t: t0 + i * HOP, strength: env[i], kind });
  }
  return hits;
}

/** A running read of the picture: each frame's time, form and light changes, and mean brightness. */
export function hitsAcc() { return { t: [], form: [], light: [], lum: [], prev: null, mean: 0 }; }

/**
 * Take one frame: `px` its grey values (any numeric array, one a pixel), `t`
 * its time. Form is half the summed difference from the frame before once
 * this frame is scaled to that one's mean, over that frame's sum: half,
 * because with the two levelled what one place lost another gained, and light
 * that moved is counted once. So 0 is the same picture (a lamp turned up
 * included, since that multiplies every pixel alike) and 100 is all of its
 * light somewhere else. Light is the step of the mean over the mean. The
 * first frame has nothing before it and reads 0 on both.
 */
export function hitsFrame(acc, px, t) {
  const n = px.length;
  let sum = 0; for (let i = 0; i < n; i++) sum += px[i];
  const mean = sum / n;
  let form = 0, light = 0;
  if (acc.prev && acc.mean > 0) {
    const k = mean > 0 ? acc.mean / mean : 1, p = acc.prev;
    let d = 0; for (let i = 0; i < n; i++) d += Math.abs(px[i] * k - p[i]);
    form = (50 * d) / (n * acc.mean); light = (100 * Math.abs(mean - acc.mean)) / acc.mean;
  }
  if (!acc.prev || acc.prev.length !== n) acc.prev = new Float64Array(n);
  acc.prev.set(px); acc.mean = mean;
  acc.t.push(t); acc.form.push(form); acc.light.push(light);
  if (acc.lum) acc.lum.push(mean);
  return acc;
}

/*
  One count over a list of hits. `x` is a change a frame (form or light), `t`
  the frames' times, `hits` the ones to count and `all` every hit heard, in
  time order (a hit's own "before" must be clear of any other hit, counted or
  not). `floor` is added to both sides of the lift for each hit, so a picture
  that stands dead still until the hit reads many times and not a division by
  nothing, and one that never moves reads 1.
*/
function count(x, t, hits, all, cuts, floor, o) {
  const first = v => { let a = 1, b = t.length; while (a < b) { const m = (a + b) >> 1; if (t[m] > v) b = m; else a = m + 1; } return a; };   // the first frame after v (frame 0 has no change)
  const prior = new Map(); for (let i = 0; i < all.length; i++) prior.set(all[i], i ? all[i - 1].t : -Infinity);
  let of = 0, answered = 0, after = 0, before = 0, atCuts = 0;
  const lags = [];
  for (const h of hits) {
    if (h.t - (prior.get(h) ?? -Infinity) < o.gapSec) continue;
    const mid = h.t - o.guardSec, lo = mid - o.winSec, hi = mid + o.winSec;
    if (!(t.length > 1 && t[0] <= lo && t[t.length - 1] >= hi)) continue;
    if (cuts.some(c => c > lo - o.cutSec && c <= hi + o.cutSec)) { atCuts++; continue; }
    const i0 = first(lo), i1 = first(mid), i2 = first(hi);
    if (i1 <= i0 || i2 <= i1) continue;
    let b = 0, a = 0, at = i1;
    for (let i = i0; i < i1; i++) if (x[i] > b) b = x[i];
    for (let i = i1; i < i2; i++) if (x[i] > a) { a = x[i]; at = i; }
    of++; before += b; after += a;
    if (a > b) { answered++; lags.push(t[at] - h.t); }
  }
  lags.sort((p, q) => p - q);
  return { of, answered, atCuts, p: binomTail(answered, of, 0.5),
    lift: of ? (after + of * floor) / (before + of * floor) : null, size: of ? (after - before) / of : null,
    lagMs: lags.length ? Math.round(1000 * lags[lags.length >> 1]) : null };
}

function linearDetrend(x) {
  const n = x.length;
  if (n < 2) return Float64Array.from(x);
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += i; sy += x[i]; sxx += i * i; sxy += i * x[i]; }
  const d = n * sxx - sx * sx;
  const slope = d ? (n * sxy - sx * sy) / d : 0;
  const inter = (sy - slope * sx) / n;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = x[i] - (inter + slope * i);
  return out;
}

/*
  Resample the picture's mean brightness onto the 10 ms hop grid and clear any
  steady linear fade across the clip, so slow fades do not pin every hit's
  cross-correlation peak to 0 or 1 s.
*/
function swellGrid(acc) {
  const t = acc.t, lum = acc.lum;
  if (!lum || lum.length !== t.length || t.length < 2) return null;
  const g0 = t[0], gN = Math.floor((t[t.length - 1] - g0) / HOP) + 1;
  const maxLag = Math.round(SWELL_MAX_SEC / HOP);
  if (gN <= maxLag + 2 * SWELL_HALF_HOPS + 1) return null;
  const raw = new Float64Array(gN);
  let k = 0, meanLum = 0;
  for (let i = 0; i < gN; i++) {
    const u = g0 + i * HOP;
    while (k + 1 < t.length && t[k + 1] < u) k++;
    const k2 = Math.min(k + 1, t.length - 1);
    const frac = t[k2] > t[k] ? (u - t[k]) / (t[k2] - t[k]) : 0;
    raw[i] = lum[k] + frac * (lum[k2] - lum[k]);
    meanLum += raw[i];
  }
  meanLum /= gN;
  if (meanLum <= 0) return null;
  return { g0, gN, p: linearDetrend(raw), meanLum };
}

function pulseEnv(hits, g0, gN) {
  const env = new Float64Array(gN);
  for (const h of hits) {
    const ih = Math.round((h.t - g0) / HOP);
    if (ih >= 0 && ih < gN) env[ih] += Math.max(0, h.strength || 1);
  }
  return env;
}

function firstPeak(curve, frac = 0.9) {
  let maxV = -Infinity;
  for (let d = 0; d < curve.length; d++) if (curve[d] > maxV) maxV = curve[d];
  for (let d = 0; d < curve.length; d++) {
    const m = curve[d];
    const isLocal = (d === 0 || m >= curve[d - 1]) && (d === curve.length - 1 || m >= curve[d + 1]);
    if (isLocal && m >= frac * maxV) return d;
  }
  return 0;
}

/*
  Cross-correlate the local sound onset envelope (±SWELL_HALF_HOPS around each
  hit) against the detrended brightness envelope over 0 to SWELL_MAX_SEC after
  each hit. Each hit's curve is centered and scaled by that hit's own 1 s
  brightness spread (not the tiny slice's spread, which vanishes at the peak
  of a swell and blows up on its slopes), averaged across hits, and checked
  both for peak strength and for per-hit lag agreement against chance. When
  hits sit closer than SWELL_MAX_SEC apart (e.g. a 120 bpm flash), the next
  hit's answer repeats inside the 1 s window; taking the earliest local peak
  within 90% of the curve's maximum both per hit and on the mean curve keeps
  rounding noise from splitting votes onto the echo.
*/
function swellCount(grid, env, envFrom, envHop, hits, all, cuts, on, minOf, maxP, o) {
  const { g0, gN, p, meanLum } = grid;
  const maxLag = Math.round(SWELL_MAX_SEC / HOP), pad = SWELL_HALF_HOPS * HOP;
  const prior = new Map(); for (let i = 0; i < all.length; i++) prior.set(all[i], i ? all[i - 1].t : -Infinity);
  const sum = new Float64Array(maxLag + 1), curve = new Float64Array(maxLag + 1), lags = [], weights = new Float64Array(2 * SWELL_HALF_HOPS + 1);
  let of = 0;
  for (const h of hits) {
    if (h.t - (prior.get(h) ?? -Infinity) < o.gapSec) continue;
    if (cuts.some(c => c > h.t - pad - o.cutSec && c <= h.t + SWELL_MAX_SEC + pad + o.cutSec)) continue;
    const ih = Math.round((h.t - g0) / HOP);
    if (ih - SWELL_HALF_HOPS < 0 || ih + SWELL_HALF_HOPS + maxLag >= gN) continue;
    let mu = 0, cnt = 0;
    for (let j = ih - SWELL_HALF_HOPS; j <= ih + SWELL_HALF_HOPS + maxLag; j++) { mu += p[j]; cnt++; }
    mu /= cnt;
    let vr = 0;
    for (let j = ih - SWELL_HALF_HOPS; j <= ih + SWELL_HALF_HOPS + maxLag; j++) vr += (p[j] - mu) ** 2;
    const sd = Math.sqrt(vr / cnt);
    if (sd < SWELL_MIN_REL * meanLum) continue;
    let sw = 0;
    for (let m = -SWELL_HALF_HOPS; m <= SWELL_HALF_HOPS; m++) {
      const ei = Math.round((h.t + m * HOP - envFrom) / envHop);
      const w = ei >= 0 && ei < env.length && env[ei] > 0 ? env[ei] : 0;
      weights[m + SWELL_HALF_HOPS] = w;
      sw += w;
    }
    if (sw <= 0) continue;
    for (let d = 0; d <= maxLag; d++) {
      let num = 0;
      for (let m = -SWELL_HALF_HOPS; m <= SWELL_HALF_HOPS; m++) num += weights[m + SWELL_HALF_HOPS] * (p[ih + m + d] - mu);
      const r = num / (sw * sd);
      curve[d] = r;
      sum[d] += r;
    }
    lags.push(firstPeak(curve) * HOP);
    of++;
  }
  if (of < minOf) return null;
  const mean = Float64Array.from(sum, v => v / of);
  const peakD = firstPeak(mean), peakR = mean[peakD];
  const delay = peakD * HOP;
  const near = lags.filter(x => Math.abs(x - delay) <= SWELL_TOL_SEC).length;
  const pVal = binomTail(near, of, Math.min(1, (2 * SWELL_TOL_SEC) / SWELL_MAX_SEC));
  if (!(peakR >= SWELL_MIN_R && pVal < maxP)) return null;
  const absDev = lags.map(x => Math.abs(x - delay)).sort((a, b) => a - b);
  return { of, near, delayMs: Math.round(delay * 1000), spreadMs: Math.round(absDev[absDev.length >> 1] * 1000), r: peakR, p: pVal, on };
}

function swellRead(acc, all, cuts, { soundEnv, soundHop, soundFrom }, o) {
  const grid = swellGrid(acc);
  if (!grid) return null;
  const env = soundEnv && soundEnv.length ? soundEnv : pulseEnv(all, grid.g0, grid.gN);
  const envFrom = soundEnv && soundEnv.length ? (soundFrom ?? grid.g0) : grid.g0;
  const envHop = soundEnv && soundEnv.length ? soundHop : HOP;
  const whole = swellCount(grid, env, envFrom, envHop, all, all, cuts, 'all', o.least, SWELL_MAX_P, o);
  if (whole && whole.near / whole.of >= 0.7) return whole;
  const maxKindP = Math.min(SWELL_MAX_P, o.secondP);
  const kinds = ['bright', 'bass'].map(k => swellCount(grid, env, envFrom, envHop, all.filter(h => h.kind === k), all, cuts, k, o.kindLeast, maxKindP, o))
    .filter(k => k && (!whole || (k.near / k.of >= 0.8 && k.p < whole.p)))
    .sort((a, b) => a.p - b.p || b.r - a.r);
  return kinds[0] ?? whole ?? null;
}

/**
 * The read, from the picture's changes (`hitsAcc`'s, filled) and the sound's
 * hits (`soundHits`', on the same clock). `cuts` are the times of the cuts.
 *
 * Returns `heard` (hits in the sound over the stretch the picture covers),
 * and when at least `least` of them could be counted: `of`, `answered`, `p`,
 * `lift`, `size`, `lagMs` for the picture's form, the same count for its
 * `light`, and for the `bass` and `bright` hits alone where there are
 * `kindLeast` of them, `swell` (the cross-correlated brightness-swell delay
 * over 0 to 1 s per hit, or null), and a `verdict`:
 *
 *   'faint', 'clear', 'strong'  the form answers, by the lift's words. `on`
 *            says which hits: 'all', or 'bright' or 'bass' when the count
 *            over all of them could be luck and that kind's alone could not
 *            (at `secondP`, stricter, since it is a second and third look).
 *            A look that moves on the clap and not on the kick, to a song
 *            with as many kicks as claps, is ahead after half of all its
 *            hits, which is what a coin gives.
 *   'light'  the whole picture's light steps on the hits and its form does
 *            not (the light's count held to `secondP` too), or changes by
 *            less than `lampShare` of what the light does: a lamp or a
 *            flash in time. Eight bits a pixel round a
 *            dim picture differently at two brightnesses, and that alone
 *            read as 0.3% of the light moving under a 30% flash.
 *   'late'   the picture is ahead after the hit far less often than a coin
 *            (at `secondP`).
 *   'none'   none of these.
 *
 * Otherwise `few: true`.
 */
export function hitsRead(acc, hits, { cuts = [], soundEnv = null, soundHop = HOP, soundFrom = null } = {}, o = hitsWeights()) {
  const t = acc.t, last = t.length ? t[t.length - 1] : -Infinity;
  const all = hits.filter(h => h.t >= (t[0] ?? Infinity) && h.t <= last).sort((a, b) => a.t - b.t);
  const sec = t.length > 1 ? last - t[0] : 0, fps = sec > 0 ? (t.length - 1) / sec : null;
  const form = count(acc.form, t, all, all, cuts, o.formFloor, o);
  const base = { heard: all.length, sec, fps };
  if (form.of < o.least) return { ...base, of: form.of, atCuts: form.atCuts, few: true };
  const kind = k => { const c = count(acc.form, t, all.filter(h => h.kind === k), all, cuts, o.formFloor, o); return c.of >= o.kindLeast ? c : null; };
  const [faint, strong] = o.words.lift, word = c => (c.lift < faint ? 'faint' : c.lift < strong ? 'clear' : 'strong');
  const light = count(acc.light, t, all, all, cuts, o.lightFloor, o), bass = kind('bass'), bright = kind('bright');
  let on = 'all', lead = form, verdict = 'none';
  if (form.p < o.luckP) verdict = word(form);
  else {
    const k = [['bright', bright], ['bass', bass]].filter(([, c]) => c && c.p < o.secondP).sort((a, b) => a[1].p - b[1].p)[0];
    if (k) { on = k[0]; lead = k[1]; verdict = word(lead); }
    else if (binomTail(form.of - form.answered, form.of, 0.5) < o.secondP) verdict = 'late';
  }
  const answers = verdict !== 'none' && verdict !== 'late';
  if (answers ? light.p < o.luckP && lead.size < o.lampShare * light.size : light.p < o.secondP) { verdict = 'light'; on = 'all'; }
  const swell = swellRead(acc, all, cuts, { soundEnv, soundHop, soundFrom }, o);
  return { ...base, ...form, verdict, on, light, bass, bright, swell };
}

const pWords = p => (p < 0.001 ? 'p under 0.001' : `p ${p.toFixed(p < 0.01 ? 3 : 2)}`);
const times = x => `${x >= 10 ? x.toFixed(0) : x >= 3 ? x.toFixed(1) : x.toFixed(2)}×`;
const pct = x => `${Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(1)}%`;
const swellWords = s => (s ? `brightness swells peak ${s.delayMs} ms after ${s.on === 'all' ? 'the hit' : s.on === 'bass' ? 'bass hits' : 'bright hits'} (${s.near} of ${s.of} within ${Math.round(SWELL_TOL_SEC * 1000)} ms, r ${s.r.toFixed(2)})` : null);

/** The summary's line. */
export function hitsLines(r, o = hitsWeights()) {
  if (!r) return [];
  if (r.error) return [`- picture on the sound's hits: not read, ${r.error}`];
  if (r.few) return [`- picture on the sound's hits: too few clear hits in the sound to say (${r.of} that could be counted${r.atCuts ? `, ${r.atCuts} more on a cut` : ''}${r.heard > r.of + (r.atCuts ?? 0) ? `, of ${r.heard} heard` : ''})`];
  const tenth = `${Math.round(o.winSec * 100) / 100} s`, chance = `${(r.of / 2).toFixed(r.of % 2 ? 1 : 0)} by chance`;
  const counted = `after ${r.answered} of ${r.of} hits it changed more in the next ${tenth} than in the ${tenth} before (${chance}, ${pWords(r.p)})`;
  const sw = swellWords(r.swell), tail = sw ? `; ${sw}` : '';
  if (r.verdict === 'none') return [`- picture on the sound's hits: it does not answer them: ${counted}${tail}`];
  if (r.verdict === 'light') return [`- picture on the sound's hits: its whole light steps on them and little else changes, a lamp or a flash in time and not movement: after ${r.light.answered} of ${r.light.of} hits its light stepped further in the next ${tenth} than in the ${tenth} before (${chance}, ${pWords(r.light.p)}), ${times(r.light.lift)} as far, by ${pct(r.light.size)} of itself more; where the light is changed by ${pct(r.size)} with them${tail}`];
  if (r.verdict === 'late') return [`- picture on the sound's hits: it changes less after a hit than before it: ${counted}; a picture in time with the sound but ahead of it, or half a beat behind, reads like this${tail}`];
  const how = { faint: 'faintly', clear: 'clearly', strong: 'strongly' }[r.verdict];
  const kindWords = (k, name) => (k ? `${name} ${times(k.lift)} (${k.answered} of ${k.of}${k.p < o.luckP ? '' : ', could be luck'}), ${pct(k.size)} of its light` : null);
  const BRIGHT = 'bright hits (claps, snares, hats clear of the bass)', k = r.on === 'bright' ? r.bright : r.on === 'bass' ? r.bass : null;
  const parts = [
    k ? `it answers the ${r.on === 'bright' ? BRIGHT : 'bass hits'} ${how} and not the rest: after ${k.answered} of ${k.of} of them it changed more in the next ${tenth} than in the ${tenth} before (${(k.of / 2).toFixed(k.of % 2 ? 1 : 0)} by chance, ${pWords(k.p)}), ${times(k.lift)} as much, ${pct(k.size)} more of its light${k.lagMs != null ? `, ${Math.max(0, k.lagMs)} ms after the hit` : ''}; over all the hits ${r.answered} of ${r.of} (${chance})`
      : `it answers them ${how}: ${counted}, ${times(r.lift)} as much, ${pct(r.size)} more of its light${r.lagMs != null ? `, ${Math.max(0, r.lagMs)} ms after the hit` : ''}`,
    r.light.p < o.luckP ? `its whole light steps on them too (${times(r.light.lift)}, ${r.light.answered} of ${r.light.of})` : null,
    k ? kindWords(r.on === 'bright' ? r.bass : r.bright, r.on === 'bright' ? 'bass hits' : BRIGHT)
      : [kindWords(r.bass, 'bass hits'), kindWords(r.bright, BRIGHT)].filter(Boolean).join('; ') || null,
    r.atCuts ? `${r.atCuts} hit${r.atCuts > 1 ? 's' : ''} on a cut left to the shot list` : null,
    sw,
  ].filter(Boolean);
  return [`- picture on the sound's hits: ${parts.join('; ')}`];
}

/** The report's section, when the sound had hits to count. */
export function hitsSection(r, o = hitsWeights()) {
  if (!r || r.error || r.few) return null;
  const row = (name, c) => (c ? `<tr><td>${esc(name)}</td><td>${c.answered} of ${c.of}</td><td>${esc(pWords(c.p))}</td><td>${esc(times(c.lift))}</td><td>${esc(pct(c.size))}</td><td>${c.lagMs == null ? '' : `${Math.max(0, c.lagMs)} ms`}</td></tr>` : '');
  const s = r.swell;
  const swellHtml = s ? `<p>Brightness swell delay (cross-correlated over 0 to ${SWELL_MAX_SEC} s per hit): ${s.delayMs} ms after ${s.on === 'all' ? 'the hit' : `${s.on} hits`} (${s.near} of ${s.of} within ${Math.round(SWELL_TOL_SEC * 1000)} ms, typical spread ${s.spreadMs} ms, r ${s.r.toFixed(2)}, ${esc(pWords(s.p))}).</p>` : '';
  return { after: 'shots', id: 'hits', title: 'The sound\'s hits',
    html: `<p>${esc(hitsLines(r, o)[0].replace(/^- picture on the sound's hits: /, 'The picture on the sound\'s hits: '))}.</p>`
      + `<div class="scroll"><table><thead><tr><th>hits</th><th title="hits after which the picture's biggest step was larger than its biggest step before">answered</th><th title="how likely a picture that knows nothing of the sound is to do as well">luck</th><th title="the steps after the hits over the steps before them">lift</th><th title="how much more of the picture's light changed after than before">size</th><th title="when the biggest step came">after the hit</th></tr></thead><tbody>`
      + `${row('all, the picture\'s form', r)}${row('bass', r.bass)}${row('bright', r.bright)}${row('all, its whole light', r.light)}</tbody></table></div>`
      + swellHtml
      + `<p>${r.heard} hits heard in ${r.sec.toFixed(0)} s${r.capped ? `, the first ${r.sec.toFixed(0)} s of the span` : ''}; a hit close behind another, or on a cut, is not counted.</p>` };
}

/** design.json's copy: the numbers, rounded. */
export function hitsOut(r) {
  if (!r || r.error) return r ?? null;
  const n = (x, d = 3) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(d));
  const c = k => (k ? { of: k.of, answered: k.answered, p: n(k.p, 4), lift: n(k.lift), size: n(k.size), lagMs: k.lagMs } : null);
  const sw = s => (s ? { of: s.of, near: s.near, delayMs: s.delayMs, spreadMs: s.spreadMs, r: n(s.r), p: n(s.p, 4), on: s.on } : null);
  const base = { heard: r.heard, sec: n(r.sec, 2), fps: n(r.fps, 2), ...(r.capped ? { capped: true } : {}) };
  return r.few ? { ...base, of: r.of, atCuts: r.atCuts, few: true } : { ...base, ...c(r), atCuts: r.atCuts, verdict: r.verdict, on: r.on, light: c(r.light), bass: c(r.bass), bright: c(r.bright), swell: sw(r.swell) };
}

/**
 * Every frame of the span's first `maxSec` as grey, HITS_W wide, read as it
 * comes (`hitsFrame`): only the frame before is kept. `seek` is watch.mjs's
 * seekArgs() (the input and its span), `pre` its crop filter, `aspect` the
 * picture's height over its width after `pre`, `from` where the span starts
 * on the samples' clock. The first frame is put at `from`, as the sound's
 * first sample is (watch.mjs decodeAudio).
 */
export function hitsDecode({ ff, seek, pre = '', aspect = 9 / 16, from = 0, maxSec = hitsWeights().maxSec }) {
  const W = HITS_W, H = Math.max(16, 2 * Math.round((W * aspect) / 2)), size = W * H * 2;
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-sn', '-dn',
      '-vf', late(`${pre}setpts=PTS-STARTPTS,scale=${W}:${H}:flags=area,format=gray16le,showinfo`),
      '-fps_mode', 'passthrough', '-t', String(maxSec), '-f', 'rawvideo', 'pipe:1']);
    const acc = hitsAcc(), px = new Uint16Array(W * H), times = [];
    let buf = Buffer.alloc(0), line = '', tail = '', done = 0;
    // A frame's picture can come before its showinfo line or after it: frames wait for their times.
    const waiting = [];
    const feed = () => { while (waiting.length && done < times.length) { hitsFrame(acc, waiting.shift(), from + times[done++]); } };
    p.stdout.on('data', d => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= size) {
        // Byte by byte, low first: the same on any machine.
        for (let i = 0, j = 0; i < px.length; i++, j += 2) px[i] = buf[j] | (buf[j + 1] << 8);
        waiting.push(Uint16Array.from(px)); buf = buf.subarray(size);
      }
      feed();
    });
    p.stderr.on('data', d => {
      line += d;
      const parts = line.split('\n');
      line = parts.pop();
      for (const l of parts) {
        const m = /pts_time:\s*(-?[\d.e+-]+)/.exec(l);
        if (m && /\bn:\s*\d+/.test(l)) times.push(Number(m[1])); else tail = (tail + l + '\n').slice(-800);
      }
      feed();
    });
    p.on('error', reject);
    p.on('close', code => { if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${tail}`)); feed(); resolve(acc); });
  });
}

/*
  The first frame's presentation time after `seek`, matching watch.mjs
  decodeAudio so the 22 kHz read lines up sample for sample with the 8 kHz one.
*/
function pictureStart(ff, seek) {
  return new Promise(resolve => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf', 'showinfo', '-frames:v', '1', '-f', 'null', '-']);
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('error', () => resolve(0));
    p.on('close', () => {
      const m = /pts_time:\s*(-?[\d.]+)/.exec(err);
      resolve(m ? +m[1] : 0);
    });
  });
}

export async function hitsDecodeAudio({ ff, seek, maxSec = hitsWeights().maxSec, sr = KIND_SR }) {
  const start = await pictureStart(ff, seek);
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', '-loglevel', 'error', ...seek, '-vn', '-ac', '1',
      '-af', `aresample=${sr}:first_pts=0`, '-ar', String(sr), '-t', String(maxSec + Math.max(0, start) + 0.5),
      '-f', 's16le', 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-800)}`));
      const raw = Buffer.concat(chunks), b = raw.byteOffset % 2 ? Buffer.from(raw) : raw;
      const all = new Int16Array(b.buffer, b.byteOffset, b.length >> 1);
      const at = Math.round(start * sr);
      if (at >= 0) return resolve(all.subarray(Math.min(all.length, at)));
      const padded = new Int16Array(all.length - at); padded.set(all, -at); resolve(padded);
    });
  });
}

/** Whether `pcm` has enough hits in the first `maxSec` to justify decoding video frames. */
export function hitsNeedsDecode(pcm, from = 0, o = hitsWeights()) {
  if (!pcm || pcm.length < SR) return false;
  return soundHits(pcm, { t0: from }, o).filter(h => h.t <= from + o.maxSec).length >= o.least;
}

/**
 * A file's read: null without sound; without a decode when the sound has too
 * few hits for one to be worth it. `pcm` is the span's sound (mono 8 kHz, its
 * first sample at the picture's first frame), `cuts` the cuts' times on the
 * samples' clock, `span` the span's length in seconds. Optional `acc` and
 * `kindPcm` reuse frames and 22 kHz audio decoded elsewhere (PLAN R-405).
 */
export async function hitsFile({ ff, seek, pre = '', aspect, from = 0, pcm = null, cuts = [], span = null, acc = null, kindPcm = null }, o = hitsWeights()) {
  if (!pcm || pcm.length < SR) return null;
  const hits8 = soundHits(pcm, { t0: from }, o).filter(h => h.t <= from + o.maxSec);
  if (hits8.length < o.least) return { heard: hits8.length, sec: Math.min(pcm.length / SR, o.maxSec), fps: null, of: 0, atCuts: 0, few: true };
  const [gotAcc, gotKind] = await Promise.all([
    acc ?? hitsDecode({ ff, seek, pre, aspect, from, maxSec: o.maxSec }),
    kindPcm ?? hitsDecodeAudio({ ff, seek, maxSec: o.maxSec }),
  ]);
  const hits = soundHits(pcm, { t0: from, kindPcm: gotKind }, o).filter(h => h.t <= from + o.maxSec);
  const r = hitsRead(gotAcc, hits, { cuts, soundEnv: onsetEnvelope(pcm), soundHop: HOP, soundFrom: from }, o);
  return span != null && span > o.maxSec + 0.5 ? { ...r, capped: true } : r;
}
