/**
 * Frame cadence: repeated, skipped and missing frames at the file's own frame
 * rate, for the watch tool (scripts/watch.mjs, PLAN R-166).
 *
 * What was asked (the owner's ChromaGlass report on 0.3.5, 2026-12-05): no
 * jitter is ChromaGlass's first need before launch, and nothing in reelreader
 * could see it. Every other read samples the clip at 4 to 10 pictures a second
 * (watch.mjs's rate), so a single 16 ms hitch, one frame shown twice or one
 * frame never shown in a 60 fps film, falls between two samples and is gone;
 * `lurch` and motionPerSec's p90 and max only catch jumps big enough to show
 * across a quarter of a second. This read decodes every frame, small, once.
 *
 * What it measures, from two things ffmpeg gives for each decoded frame:
 *
 *   the timestamp   (showinfo's pts_time). The median interval is the file's
 *                   frame period. An interval of `gapRatio` (1.5) periods or
 *                   more is a gap: frames missing from the timeline itself,
 *                   which is what a recorder that falls behind writes in a
 *                   variable-rate file (MediaRecorder's WebM, a screen
 *                   recording). The spread of the intervals is
 *                   intervalJitterMs and intervalCV; an interval more than
 *                   `uneven` (25%) off the period is counted as uneven. A
 *                   WebM's millisecond clock alternates 16 and 17 ms at
 *                   60 fps, 6% off: even, as it should be.
 *
 *   the picture     a 64×36 grey box average of the frame (ffmpeg's area
 *                   scale), and its step from the frame before, the mean
 *                   absolute difference in % of full brightness, as the
 *                   cuts read's thumbnails are measured. A smooth film moves
 *                   by about the same step frame to frame; a hitch breaks
 *                   that rhythm for one frame, and that is what is looked for:
 *
 *       repeat  a step under max(`repeatPct`, `repeatFrac` × the local
 *               step) while the picture around it moves (local step at least
 *               `movePct`). The frame on screen was shown again: the renderer
 *               missed its frame and the recorder kept the last one. A
 *               repeated frame through x264 decodes identical (step 0) and
 *               through libvpx at about 0.01%; the slowest motion this read
 *               can judge (movePct, 0.05%) is five times that.
 *
 *       skip    a step over `skipRatio` (1.6) times the local step AND over
 *               `skipRatio` times both its neighbours' steps: the content
 *               jumped ahead by about a frame, one frame never shown though
 *               the clock ran on. One step of two frames' motion reads 2.0.
 *               The neighbours rule is what keeps a real change of speed out
 *               (a beat that pushes the dye harder speeds up the steps after
 *               it too, so it is never one step alone), and a step over
 *               `cutRatio` (6) times the local one and over `cutPct` (8%) is a
 *               cut, not a skip. A codec's key frame is not judged for a skip:
 *               it re-sends the whole picture, and its change of grain alone
 *               steps up for one frame (watch.mjs's freezes found the same
 *               blip from MediaRecorder's VP9, 0.15% on a still plate).
 *
 *               A step is judged against its own interval: the frame after a
 *               gap carries the gap's motion with it, so a frame that closes a
 *               two-period hole and moves two frames' worth has skipped
 *               nothing the timeline did not already say (R-195). Before, a
 *               refresh the renderer missed in a MediaRecorder take was
 *               counted twice, a gap and then a skip one frame later (three
 *               planted: 3 gaps and 3 skips; after: 3 gaps). Only what the
 *               picture moved past the hole is still a skip, and its size is
 *               that excess.
 *
 *       stutter a repeat straight followed by a skip: the frame shown twice,
 *               then the content catching up. One hitch, not two.
 *
 * The local step is the median of the steps within `window` (7) frames either
 * side, leaving out the frame itself and the steps that are themselves under
 * repeatPct, so a run of repeats or a film made of held pictures does not drag
 * it to nothing. The obvious bar, a fixed step for "moved", fails because a
 * slow liquid plate steps a fifth as far as a pan does: half the pan's step is
 * more than the plate's whole one.
 *
 *       hold    a slow picture that stops for `holdSec` (0.2 s) or longer and
 *               goes on (R-167 b). Motion under about 0.1% a frame is coded in
 *               uneven pieces, so no single frame of it can be judged and none
 *               is. Over a fifth of a second the pieces add up: on the made
 *               slow clips (0.05 and 0.15 of the pan's speed, x264 at crf 16,
 *               20 and 26) the step across 12 frames never fell under 0.58 of
 *               its median while the picture moved, and fell to 0.20 or less
 *               across a 12-frame hold; a 6-frame hold read 0.64 to 0.74, inside
 *               the steady clips' own range, so shorter holds stay unread. A
 *               person who pauses must not count, so the motion either side has
 *               to be steady (each fifth of a second at least `holdSteady` of
 *               the local median) and along one path (`coherence`), before the
 *               hold and after it. Looked for only where frames are not judged
 *               one by one; past `holdMaxSec` it is a freeze, which watch.mjs
 *               reports itself.
 *
 * The first interval of a file is not judged as a gap (R-196). A recorder
 * hands over its first frame when it starts and the next when its encoder is
 * warm, so nearly every browser recording opens on a long first interval that
 * no dropped frame made. It is kept as startGapMs, the time past one period,
 * and said on the line, not counted; a run that starts part way in (`from`
 * over 0) has no recorder start in it, and there a gap is a gap.
 *
 * Held pictures as a pattern. A 30 fps picture in a 60 fps file shows each
 * picture for two frames: half the frames repeat, by design, and none of them
 * is a hitch. When repeats are `patternShare` (20%) or more of the moving
 * frames, the read says so (framesPerPicture, picturesPerSec) and counts as
 * hitches only the runs of repeats longer than the pattern's own (its 90th
 * percentile run: 1 for 2:1, 2 for 3:2 pulldown).
 *
 * Uneven frame-rate conversions (R-393). The opposite conversion cuts a faster
 * film down by dropping frames: 60 to 24 keeps two source frames, then three,
 * the whole way (period 2, step ratio 1.5), and 60 to 25 repeats 2 2 3 2 3
 * (period 5, four of every five adjacent pairs at 1.5). Every output frame is
 * distinct, so the repeat pattern above sees nothing, and the skip rule only
 * catches the few long steps that pass `skipRatio`. `stepRatio` is the median
 * ratio of each distinct-picture step to the one beside it (the larger over
 * the smaller) over judged non-cut pairs. When it reaches `CONVERSION_RATIO`
 * (1.35, midway between the highest native 24 to 30 fps show read in R-393 at
 * 1.28 and the lowest 60 fps take cut to 24 or 25 fps at 1.41) and a short
 * low/high cycle of period 2 to 5 repeats across contiguous motion with a
 * long-to-short ratio matching consecutive integers `k` and `k + 1` (1 and 2,
 * or 2 and 3), the read names the conversion (`conversion`: period, steps,
 * ratio, idealRatio, sourceFps, agreement), sets `smooth` false, and keeps the
 * conversion's own long steps apart from renderer hitches. Still clips, random
 * jumps (no repeating period) and jumps steeper than 1:2 (past sqrt(6)) are
 * not named.
 *
 * Each hitch has a time (seconds on the clip's clock), a kind and a size in
 * milliseconds: how much longer a picture stayed up than it should have
 * (a repeat run of L frames, L periods; L less the pattern's run under a
 * pattern), how far the content jumped ahead (a skip of ratio r, (r − 1)
 * periods), or how long the timeline's gap is past one period. The worst is
 * the longest. secondDiff is the second difference of the step series, the
 * motion curve's own roughness: the median over moving frames of
 * |step[k+1] − step[k]| over the local step, with secondDiffP99 its 99th
 * percentile; a smooth pan reads near 0, uneven pacing that never quite
 * repeats or skips reads high. smooth is no hitch, intervalCV under
 * `unevenCV` (5%), and no gap.
 *
 * Cost: one more decode of the watched span, every frame, scaled to 64×36
 * before it leaves ffmpeg (about the cost of the watch's own decode). Capped
 * at MAX_FRAMES (10 minutes at 60 fps); a longer span is read to the cap and
 * says so. `--no-cadence` skips it. `--cadence-max-sec S` reads only the
 * first S seconds of the span (`maxSec`): a batch over fifteen-minute videos
 * where the first minute says enough about how the file was made need not
 * decode all fifteen at full rate. A span shorter than S is read whole; one
 * longer is cut there and says so, as the frame cap does (`truncated`, and
 * `maxSec` in design.json).
 */
import { spawn } from 'node:child_process';
import { defineWeights } from './watchweights.mjs';
import { esc } from './watchreport.mjs';
import { TIMES } from './watchffmpeg.mjs';
import { late } from './watchhdr.mjs';

export const CW = 64, CH = 36;
/** Frames read at most: 10 minutes at 60 fps. How the read is bounded, not a judgement, so not a weight. */
export const MAX_FRAMES = 36000;

/**
 * The read's bars, adjustable through the config's `weights.cadence`
 * (scripts/watchweights.mjs, docs/weights.md). CADENCE is the defaults.
 */
export const cadenceWeights = defineWeights('cadence', {
  gapRatio: 1.5, uneven: 0.25, unevenCV: 0.05,
  repeatPct: 0.02, repeatFrac: 0.2, movePct: 0.05,
  skipRatio: 1.6, calm: 0.4, coherence: 0.4, cutRatio: 6, cutPct: 8,
  window: 7, patternShare: 0.2,
  holdSec: 0.2, holdLow: 0.25, holdSteady: 0.5, holdMaxSec: 1,
}, 'repeated, skipped and missing frames at the full frame rate (watchcadence.mjs)');
export const CADENCE = cadenceWeights.defaults;

// Thresholds for uneven frame-rate conversions (PLAN R-393). CONVERSION_RATIO
// sits at 1.35, halfway between the highest native 24 to 30 fps show measured
// in R-393 (1.28) and the lowest 60 fps take cut to 24 or 25 fps (1.41; the
// four read back ran 1.41 to 1.46, while the same takes halved to 30 read 1.05
// and native shows 1.02 to 1.28). A frame-dropping conversion only ever mixes
// k and k + 1 source frames, so the long-to-short step ratio lands near 1.5
// (2 and 3) or 2.0 (1 and 2); sqrt(3) and sqrt(6) are the geometric midpoints
// separating 1.5 from 2.0 and 2.0 from 3.0 (non-conversion alternating jumps).
// Kept outside cadenceWeights so this change stays inside its brief's files;
// move into cadenceWeights and docs/weights.md if a caller needs to tune them.
const CONVERSION_RATIO = 1.35;
const CONVERSION_MIN_PAIRS = 20;
const CONVERSION_PERIOD_MAX = 5;
const CONVERSION_PERIOD_MATCH = 0.85;
const CONVERSION_PERIOD_MARGIN = 0.15;
const K1_MIN_RATIO = Math.sqrt(3);
const K1_MAX_RATIO = Math.sqrt(6);

const median = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN);
const quant = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const r1 = v => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const stepOf = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return (s / a.length) * (100 / 255); };

/**
 * The read itself, on frames already decoded. `times[k]` is frame k's time in
 * seconds, `frames[k]` its CW×CH grey bytes (any equal length works), `keys[k]`
 * true on a codec key frame (optional). `from` is added to every time given
 * out. Returns the cadence object (see the header), or null under 8 frames.
 */
export function cadenceFromFrames({ times, frames, keys = [], from = 0, truncated = false }, o = cadenceWeights()) {
  const n = Math.min(times.length, frames.length);
  if (n < 8) return null;
  const dt = [];
  for (let k = 1; k < n; k++) dt.push(times[k] - times[k - 1]);
  // The period: the mean of the intervals that are not gaps, the gaps judged
  // against the median first. The median alone is a poor period for a clock
  // that alternates (11 and 23 ms in turn has a median of either).
  const p0 = median(dt.filter(d => d > 0));
  if (!(p0 > 0)) return null;
  const even = dt.filter(d => d > 0 && d < o.gapRatio * p0);
  const period = even.reduce((a, d) => a + d, 0) / even.length;

  // The timeline: gaps and uneven intervals.
  const hitches = [];
  let uneven = 0, gaps = 0, startGapMs = null;
  for (let k = 1; k < n; k++) {
    const d = dt[k - 1];
    if (k === 1 && !(from > 0) && d >= o.gapRatio * p0) startGapMs = (d - period) * 1000;
    else if (d >= o.gapRatio * p0) {
      gaps++;
      hitches.push({ t: times[k - 1] + from, kind: 'gap', ms: (d - period) * 1000, frames: Math.round(d / period) - 1 });
    } else if (Math.abs(d - period) > o.uneven * period) uneven++;
  }
  const mean = period;
  const sd = Math.sqrt(even.reduce((a, d) => a + (d - mean) ** 2, 0) / even.length);

  // The picture. First each frame's step from the one before and the local
  // step around it, which finds the repeats; then the same on the distinct
  // pictures alone (repeats taken out), where a skip is looked for by the
  // direction of the change, not only its size (see the header).
  const s = new Float64Array(n);
  for (let k = 1; k < n; k++) s[k] = stepOf(frames[k], frames[k - 1]);
  const W = Math.max(2, Math.round(o.window));
  const localMedian = (vals, i, ok) => {
    const near = [];
    for (let j = Math.max(1, i - W); j <= Math.min(vals.length - 1, i + W); j++) if (j !== i && ok(j)) near.push(vals[j]);
    return near.length >= 3 ? median(near) : NaN;
  };
  const ref = Float64Array.from({ length: n }, (_, k) => (k ? localMedian(s, k, j => s[j] >= o.repeatPct) : NaN));
  const cand = Uint8Array.from({ length: n }, (_, k) => (k && ref[k] >= o.movePct && s[k] < Math.max(o.repeatPct, o.repeatFrac * ref[k]) ? 1 : 0));
  // A repeat is a pause inside motion: the picture moves at its usual step on
  // both sides of the run. Without that, the first frame after a cut from a
  // fast look to a slow one (ChromaGlass's hero film, a step of 1.0 then
  // 0.07 for good) reads as the fast look stopping.
  for (let k = 1; k < n; k++) if (cand[k] && !cand[k - 1]) {
    let L = 0; while (k + L < n && cand[k + L]) L++;
    const bar = (1 - o.calm) * ref[k];
    if (!(s[k - 1] >= bar && k + L < n && s[k + L] >= bar)) for (let j = k; j < k + L; j++) cand[j] = 0;
  }

  // The distinct pictures, their steps, and how each change lines up with
  // its neighbours' (a: its projection on their mean, 1 for steady motion,
  // 2 for a change two frames' worth along the same path, near 1 for a flash
  // across a moving picture, near 0 for grain).
  const U = [];
  for (let k = 0; k < n; k++) if (!cand[k]) U.push(k);
  const m = U.length;
  const sU = new Float64Array(m), a = new Float64Array(m).fill(NaN);
  for (let i = 1; i < m; i++) sU[i] = stepOf(frames[U[i]], frames[U[i - 1]]);
  for (let i = 2; i < m - 1; i++) {
    const f0 = frames[U[i - 2]], f1 = frames[U[i - 1]], f2 = frames[U[i]], f3 = frames[U[i + 1]];
    let num = 0, den = 0;
    for (let p = 0; p < f2.length; p++) { const r = (f1[p] - f0[p] + f3[p] - f2[p]) / 2; num += (f2[p] - f1[p]) * r; den += r * r; }
    a[i] = den > 0 ? num / den : NaN;
  }
  const refU = Float64Array.from({ length: m }, (_, i) => (i ? localMedian(sU, i, j => j > 0) : NaN));
  const coh = Float64Array.from({ length: m }, (_, i) => localMedian(a, i, j => Number.isFinite(a[j])));
  const ui = new Int32Array(n).fill(-1);
  U.forEach((k, i) => { ui[k] = i; });
  // A frame is judged when the picture around it moves by at least movePct a
  // frame and its changes follow one another (coherence): a slow drift under
  // a codec's grain, or a codec updating blocks in turn, steps up and down at
  // random, and every rule below would read that as hitches.
  const judgedU = i => i > 0 && refU[i] >= o.movePct && coh[i] >= o.coherence;
  const nextU = k => { while (k < n && ui[k] < 0) k++; return k < n ? ui[k] : m - 1; };
  const judged = k => (ui[k] >= 0 ? judgedU(ui[k]) : judgedU(nextU(k)));
  const isCut = i => sU[i] > o.cutPct && sU[i] > o.cutRatio * refU[i];

  const rep = new Uint8Array(n);
  let movingN = 0;
  for (let k = 1; k < n; k++) if (judged(k)) { movingN++; if (cand[k]) rep[k] = 1; }
  const skipU = new Float64Array(m);
  for (let i = 2; i < m - 1; i++) {
    if (!judgedU(i) || keys[U[i]] || isCut(i)) continue;
    // The periods this frame's own interval spans, when it closes a gap: its
    // motion is measured per period of that, 1 on an even clock.
    const d = dt[U[i] - 1], spans = d >= o.gapRatio * p0 ? d / period : 1;
    const rel = a[i] / coh[i] - (spans - 1), calm = (1 + o.calm) * refU[i];
    if (rel >= o.skipRatio && sU[i] >= (o.skipRatio + spans - 1) * refU[i] && sU[i - 1] <= calm && sU[i + 1] <= calm) skipU[i] = rel;
  }
  const fpp = m > 1 ? median(Array.from({ length: m - 1 }, (_, i) => U[i + 1] - U[i])) : 1;

  // Uneven frame-rate conversion (R-393): median ratio of adjacent
  // distinct-picture steps, and the repeating k/(k+1) cycle when one holds.
  // Any skip that is only the conversion's own long step is kept apart from
  // renderer hitches, while a larger jump (an extra dropped frame) stays.
  const adj = [];
  for (let i = 2; i < m; i++) {
    if (judgedU(i) && judgedU(i - 1) && !isCut(i) && !isCut(i - 1) && sU[i] > 0 && sU[i - 1] > 0) {
      adj.push(Math.max(sU[i], sU[i - 1]) / Math.min(sU[i], sU[i - 1]));
    }
  }
  const stepRatio = r3(median(adj));
  const convInfo = conversionOf({ sU, m, judgedU, isCut, W, outFps: 1 / period, stepRatio, pairCount: adj.length });
  const conversion = convInfo?.conversion ?? null;
  if (convInfo) {
    for (let i = 1; i < m; i++) if (skipU[i] && convInfo.rel[i] < convInfo.skipCap) skipU[i] = 0;
  }

  // Runs of repeats, and the pattern if held pictures are the film's own rhythm.
  const runs = [];
  for (let k = 1; k < n; k++) if (rep[k] && !rep[k - 1]) { let L = 0; while (k + L < n && rep[k + L]) L++; runs.push({ k, L }); }
  const repeatN = runs.reduce((acc, r) => acc + r.L, 0);
  const patterned = movingN > 0 && repeatN / movingN >= o.patternShare;
  const allowed = patterned ? Math.round(quant(runs.map(r => r.L), 0.9)) : 0;
  const pattern = patterned ? { framesPerPicture: r3(movingN / Math.max(1, movingN - repeatN)), picturesPerSec: r1((1 / period) * (1 - repeatN / movingN)), heldRun: allowed } : null;

  let repeats = 0, skips = 0, stutters = 0;
  const skipDone = new Set();
  const skipMs = i => (skipU[i] - 1) * fpp * period * 1000;
  for (const r of runs) {
    if (r.L <= allowed) continue;
    const after = r.k + r.L, iu = after < n ? ui[after] : -1;
    const ms = (r.L - allowed) * period * 1000;
    if (iu > 0 && skipU[iu]) {
      stutters++; skipDone.add(iu);
      hitches.push({ t: times[r.k] + from, kind: 'stutter', ms: Math.max(ms, skipMs(iu)), frames: r.L - allowed });
    } else {
      repeats++;
      hitches.push({ t: times[r.k] + from, kind: 'repeat', ms, frames: r.L - allowed });
    }
  }
  for (let i = 1; i < m; i++) if (skipU[i] && !skipDone.has(i)) {
    skips++;
    hitches.push({ t: times[U[i]] + from, kind: 'skip', ms: skipMs(i), frames: Math.max(1, Math.round((skipU[i] - 1) * fpp)) });
  }
  const slowHolds = holdsOf({ frames, times, n, period, judged }, o);
  for (const h of slowHolds) hitches.push({ t: times[h.k] + from, kind: 'hold', ms: h.L * period * 1000, frames: h.L });
  hitches.sort((x, y) => x.t - y.t);
  for (const h of hitches) { h.t = r3(h.t); h.ms = r1(h.ms); }

  // The motion curve's own roughness: second difference of the distinct pictures' steps.
  const sd2 = [];
  for (let i = 2; i < m; i++) if (judgedU(i) && judgedU(i - 1) && !isCut(i) && !isCut(i - 1)) sd2.push(Math.abs(sU[i] - sU[i - 1]) / refU[i]);


  const worst = hitches.reduce((w, h) => (!w || h.ms > w.ms ? h : w), null);
  const seconds = times[n - 1] - times[0] + period;
  const intervalCV = mean > 0 ? sd / mean : null;
  return {
    fps: r1(1 / period),
    frames: n,
    seconds: r3(seconds),
    truncated,
    periodMs: r3(period * 1000),
    intervalJitterMs: r3(sd * 1000),
    intervalCV: r3(intervalCV),
    unevenIntervals: uneven,
    movingShare: r3(movingN / (n - 1)),
    pattern,
    stepRatio,
    conversion,
    hitchCount: hitches.length,
    hitchesPerMin: r1((hitches.length / seconds) * 60),
    repeats, skips, stutters, gaps, holds: slowHolds.length,
    startGapMs: r1(startGapMs),
    worst: worst ? { ...worst } : null,
    hitches: hitches.slice(0, 50),
    secondDiff: r3(median(sd2)),
    secondDiffP99: r3(quant(sd2, 0.99)),
    smooth: hitches.length === 0 && !conversion && (intervalCV ?? 0) < o.unevenCV,
  };
}

/**
 * Find a repeating uneven frame-rate conversion (R-393) on the distinct
 * pictures' step series. Each judged non-cut step is classed low (0) or high
 * (1) against the mean of its contiguous judged segment (within W steps either
 * side, so cuts and speed drifts do not skew it). The shortest period p in
 * 2..CONVERSION_PERIOD_MAX whose contiguous lag-p agreement beats 0.85 and
 * every shorter lag by at least 0.15 wins, provided its long/short step ratio
 * fits consecutive integers (k and k + 1, k = 1 or 2).
 */
function conversionOf({ sU, m, judgedU, isCut, W, outFps, stepRatio, pairCount }) {
  if (!(stepRatio >= CONVERSION_RATIO) || pairCount < CONVERSION_MIN_PAIRS) return null;
  const ok = Uint8Array.from({ length: m }, (_, i) => (i > 0 && judgedU(i) && !isCut(i) && sU[i] > 0 ? 1 : 0));
  const hi = new Int8Array(m).fill(-1);
  const rel = new Float64Array(m).fill(NaN);
  for (let i = 1; i < m; i++) {
    if (!ok[i]) continue;
    let lo = i, rt = i;
    while (lo > 1 && i - lo < W && ok[lo - 1]) lo--;
    while (rt < m - 1 && rt - i < W && ok[rt + 1]) rt++;
    if (rt - lo + 1 < 5) continue;
    let sum = 0;
    for (let j = lo; j <= rt; j++) sum += sU[j];
    const mean = sum / (rt - lo + 1);
    if (mean > 0) {
      rel[i] = sU[i] / mean;
      hi[i] = sU[i] > mean ? 1 : 0;
    }
  }
  const match = new Float64Array(CONVERSION_PERIOD_MAX + 1);
  const tot = new Int32Array(CONVERSION_PERIOD_MAX + 1);
  for (let p = 1; p <= CONVERSION_PERIOD_MAX; p++) {
    let run = 0, same = 0, count = 0;
    for (let i = 1; i < m; i++) {
      if (hi[i] < 0) { run = 0; continue; }
      run++;
      if (run > p) { count++; if (hi[i] === hi[i - p]) same++; }
    }
    tot[p] = count;
    match[p] = count ? same / count : 0;
  }
  let p = 0;
  for (let candP = 2; candP <= CONVERSION_PERIOD_MAX; candP++) {
    if (tot[candP] < CONVERSION_MIN_PAIRS || match[candP] < CONVERSION_PERIOD_MATCH) continue;
    let beatsShorter = true;
    for (let q = 1; q < candP; q++) if (match[candP] - match[q] < CONVERSION_PERIOD_MARGIN) { beatsShorter = false; break; }
    if (beatsShorter) { p = candP; break; }
  }
  if (!p) return null;
  const los = [], his = [];
  for (let i = 1; i < m; i++) {
    if (hi[i] === 0) los.push(rel[i]);
    else if (hi[i] === 1) his.push(rel[i]);
  }
  if (!los.length || !his.length) return null;
  const longOverShort = median(his) / median(los);
  if (!(longOverShort >= CONVERSION_RATIO && longOverShort <= K1_MAX_RATIO)) return null;
  const k = longOverShort >= K1_MIN_RATIO ? 1 : 2;
  // Canonicalise each contiguous p-step window to its smallest rotation so
  // the reported cycle does not depend on where the clip began (e.g. 2 2 3 2 3
  // rather than 3 2 3 2 2). Prefer windows that repeat into the next cycle.
  const smallestRot = s => {
    let best = s;
    for (let r = 1; r < s.length; r++) {
      const rot = s.slice(r) + s.slice(0, r);
      if (rot < best) best = rot;
    }
    return best;
  };
  const tally = (requireRepeat) => {
    const counts = new Map();
    for (let i = 1; i + p <= m; i++) {
      let valid = true;
      for (let j = i; j < i + p; j++) if (hi[j] < 0) { valid = false; break; }
      if (!valid) continue;
      if (requireRepeat) {
        if (i + 2 * p > m) continue;
        let repOk = true;
        for (let j = 0; j < p; j++) if (hi[i + p + j] !== hi[i + j]) { repOk = false; break; }
        if (!repOk) continue;
      }
      let bits = '';
      for (let j = i; j < i + p; j++) bits += hi[j];
      const key = smallestRot(bits);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };
  let counts = tally(true);
  if (!counts.size) counts = tally(false);
  let bestBits = '', bestCount = 0;
  for (const [bits, cnt] of counts) if (cnt > bestCount) { bestBits = bits; bestCount = cnt; }
  if (!bestBits.includes('0') || !bestBits.includes('1')) return null;
  const steps = [...bestBits].map(ch => k + Number(ch));
  const avg = steps.reduce((acc, v) => acc + v, 0) / p;
  // Halfway between a conversion's long step (k + 1) and one extra skipped
  // source frame (k + 2), expressed relative to the local mean step.
  const skipCap = (k + 1.5) / avg;
  return {
    conversion: {
      period: p,
      steps,
      ratio: r3(longOverShort),
      idealRatio: r3((k + 1) / k),
      sourceFps: r1(outFps * avg),
      agreement: r3(match[p]),
    },
    rel,
    skipCap,
  };
}

/**
 * The holds in a slow picture (see `hold` in the header): [{ k, L }], the
 * frame each starts on and how many frames it lasts. `judged(k)` says a frame
 * is already read one by one.
 */
function holdsOf({ frames, times, n, period, judged }, o) {
  const S = Math.max(4, Math.round(o.holdSec / period)), around = 6 * S;
  if (n < 6 * S) return [];
  const v = new Float64Array(n).fill(NaN);
  for (let k = S; k < n; k++) v[k] = stepOf(frames[k], frames[k - S]);
  // How two changes line up: the cosine of their difference pictures.
  const along = (a, b) => {
    let ab = 0, aa = 0, bb = 0;
    const [a1, a0, b1, b0] = [frames[a], frames[a - S], frames[b], frames[b - S]];
    for (let p = 0; p < a1.length; p++) { const x = a1[p] - a0[p], y = b1[p] - b0[p]; ab += x * y; aa += x * x; bb += y * y; }
    return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
  };
  const out = [];
  for (let k = 2 * S; k < n - S; k++) {
    const near = [];
    for (let j = Math.max(S, k - around); j <= Math.min(n - 1, k + around); j++) near.push(v[j]);
    const ref = median(near);
    if (!(ref >= 2 * o.movePct) || v[k] >= o.holdLow * ref || judged(k)) continue;
    // The hold's own frames: those within a frame or two's motion of its middle.
    const mid = k - (S >> 1), same = j => stepOf(frames[j], frames[mid]) < 0.15 * ref;
    let a = mid, b = mid;
    while (a > 0 && same(a - 1)) a--;
    while (b < n - 1 && same(b + 1)) b++;
    const L = b - a;
    k = Math.max(k, b + S);
    if (L < 0.8 * S || L * period > o.holdMaxSec) continue;
    // Steady motion along one path on both sides, two stretches each.
    const pts = [a - S, a, b + S + 1, b + 2 * S + 1];
    if (pts[0] < S || pts[3] >= n) continue;
    if (times[pts[3]] - times[pts[0] - S] > 1.5 * (pts[3] - pts[0] + S) * period) continue;
    let steady = true;
    for (let j = pts[0]; j <= a && steady; j++) steady = v[j] >= o.holdSteady * ref && v[j] <= ref / o.holdSteady;
    for (let j = b + S + 1; j <= pts[3] && steady; j++) steady = v[j] >= o.holdSteady * ref && v[j] <= ref / o.holdSteady;
    if (steady && along(pts[1], pts[0]) >= o.coherence && along(pts[2], pts[1]) >= o.coherence && along(pts[3], pts[2]) >= o.coherence) out.push({ k: a + 1, L });
  }
  return out;
}

const KIND = { hold: 'a slow picture held still, then moving on', repeat: 'a repeated frame', skip: 'a skipped frame', stutter: 'a frame shown twice, then a skip', gap: 'frames missing from the timeline' };

/** The summary line(s) for a cadence read (null, an error, or the object above). */
export function cadenceLines(c, stamp = v => `${v.toFixed(2)} s`) {
  if (!c) return [];
  if (c.error) return [`- frame cadence: not read, ${c.error}`];
  const head = `${c.fps} fps, ${c.frames} frames${c.truncated ? ' (the first, to the read\'s cap)' : ''}`;
  const timing = c.intervalCV < CADENCE.unevenCV ? `intervals even (jitter ${c.intervalJitterMs} ms)` : `intervals uneven (jitter ${c.intervalJitterMs} ms, ${c.unevenIntervals} off by over a quarter)`;
  const pat = c.pattern ? `; each picture held about ${c.pattern.framesPerPicture} frames (${c.pattern.picturesPerSec} pictures/s), counted as the film's rhythm` : '';
  const conv = c.conversion ? `; converted unevenly from about ${c.conversion.sourceFps} fps to ${c.fps} fps (steps ${c.conversion.steps.join(' ')}, period ${c.conversion.period}, step ratio ${c.stepRatio})` : '';
  const still = c.movingShare < 0.2 ? `; the picture barely moves frame to frame (${Math.round(c.movingShare * 100)}% of frames), so a repeat of a frame or two there cannot be told from stillness` : '';
  const start = c.startGapMs ? `; the second frame came ${c.startGapMs} ms late, the recorder starting, not counted` : '';
  if (!c.hitchCount) return [`- frame cadence: ${head}: no hitch, ${timing}${start}${pat}${conv}${still}`];
  const parts = [['repeated', c.repeats], ['skipped', c.skips], ['stutter', c.stutters], ['gap', c.gaps], ['hold', c.holds]].filter(([, v]) => v).map(([k, v]) => `${v} ${k}${v > 1 && k !== 'repeated' && k !== 'skipped' ? 's' : ''}`).join(', ');
  const w = c.worst;
  return [`- frame cadence: ${head}: ${c.hitchCount} hitch${c.hitchCount > 1 ? 'es' : ''} (${parts}; ${c.hitchesPerMin}/min), worst ${w.ms} ms at ${stamp(w.t)} (${KIND[w.kind]}); ${timing}${start}${pat}${conv}${still}`];
}

/**
 * The read as a report section (R-167 d), or null without one: the summary's
 * line, where in the clip the hitches fall (a mark each, taller the longer the
 * picture was wrong), and the list. A film with none keeps the section and
 * says so: "no hitch" is the answer someone checking a render came for.
 */
export function cadenceSection(c, from = 0) {
  if (!c || c.error) return null;
  const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const line = cadenceLines(c, stamp)[0].replace(/^- frame cadence: /, '');
  let svg = '', list = '';
  if (c.hitches.length) {
    const W = 600, H = 60, most = Math.max(...c.hitches.map(h => h.ms), 1);
    const marks = c.hitches.map(h => { const x = Math.min(W - 1, Math.max(1, ((h.t - from) / c.seconds) * W)), y = H - Math.max(6, (h.ms / most) * (H - 4)); return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y.toFixed(1)}" y2="${H}"><title>${esc(`${stamp(h.t)}: ${KIND[h.kind]}, ${h.ms} ms`)}</title></line>`; }).join('');
    svg = `<figure><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="where the hitches fall"><g stroke="currentColor" stroke-width="2">${marks}</g><line x1="0" x2="${W}" y1="${H - 0.5}" y2="${H - 0.5}" stroke="currentColor" opacity="0.4"/></svg><figcaption>Each hitch from ${esc(stamp(from))} to ${esc(stamp(from + c.seconds))}, taller the longer; the tallest is ${esc(most)} ms${c.hitchCount > c.hitches.length ? `. The first ${c.hitches.length} of ${c.hitchCount}` : ''}</figcaption></figure>`;
    list = `<details><summary>${c.hitchCount > c.hitches.length ? `The first ${c.hitches.length} hitches` : c.hitches.length > 1 ? `All ${c.hitches.length} hitches` : 'The hitch'}</summary><div class="scroll"><table><thead><tr><th>At</th><th>What</th><th>ms</th><th>Frames</th></tr></thead><tbody>${c.hitches.map(h => `<tr><td>${esc(stamp(h.t))}</td><td>${esc(KIND[h.kind])}</td><td>${esc(h.ms)}</td><td>${esc(h.frames)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  return { after: 'camera', id: 'cadence', title: 'Frame cadence', html: `<p>${esc(line[0].toUpperCase() + line.slice(1))}.</p>${svg}${list}` };
}

/**
 * Decode every frame of the watched span at CW×CH grey, with its timestamp
 * and key-frame flag from ffmpeg's showinfo, and read it. `seek` is
 * watch.mjs's seekArgs() (the input and its span), `pre` its crop filter.
 *
 * When `hits` is given (`{ width, height, maxSec = 0, onFrame }`), the same
 * decode feeds both reads via a `split` filter (PLAN R-405): scaling once to
 * the larger size and down again changes cadence's 64×36 bytes (measured up
 * to 10 levels off on a 1080p clip), so both branches scale straight from the
 * decoded frame. Stacking both in one `gray16le` rawvideo stream keeps a
 * single pipe across macOS, Linux and Windows without `pipe:3`; widening 8-bit
 * `gray` to `gray16le` puts the exact 8-bit value in each high byte for both
 * TV and PC ranges. Each read stops at its own cap (`maxSec`, `maxFrames`,
 * `hits.maxSec`), and `onFrame` receives `from + (pts_time - first_pts_time)`.
 */
export function cadenceRead({ ff, seek, pre = '', from = 0, maxFrames = MAX_FRAMES, maxSec = 0, span = null, hits = null }, o = cadenceWeights()) {
  if (!hits) {
    // An output -t, after the input's own span: the decode stops there.
    const capSec = maxSec > 0 ? ['-t', String(maxSec)] : [];
    return new Promise((resolve, reject) => {
      const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-sn', '-dn',
        '-vf', late(`${pre}${TIMES},scale=${CW}:${CH}:flags=area,format=gray`),
        '-fps_mode', 'passthrough', '-frames:v', String(maxFrames + 1), ...capSec, '-f', 'rawvideo', 'pipe:1']);
      const size = CW * CH;
      const frames = [], times = [], keys = [];
      let buf = Buffer.alloc(0), line = '', tail = '';
      p.stdout.on('data', d => {
        buf = buf.length ? Buffer.concat([buf, d]) : d;
        while (buf.length >= size) { frames.push(Uint8Array.from(buf.subarray(0, size))); buf = buf.subarray(size); }
      });
      // showinfo writes a line a frame; read them as they come rather than keep
      // the whole log (an hour at 60 fps is tens of megabytes of it).
      p.stderr.on('data', d => {
        line += d;
        const parts = line.split('\n');
        line = parts.pop();
        for (const l of parts) {
          const m = /pts_time:\s*(-?[\d.e+-]+)/.exec(l);
          if (m && /\bn:\s*\d+/.test(l)) { times.push(Number(m[1])); keys.push(/iskey:\s*1/.test(l)); }
          else tail = (tail + l + '\n').slice(-800);
        }
      });
      p.on('error', reject);
      p.on('close', code => {
        if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${tail}`));
        // (Half a second of slack: the span is counted in samples.)
        const capped = maxSec > 0 && span != null && span > maxSec + 0.5;
        const truncated = frames.length > maxFrames || capped;
        const k = Math.min(frames.length, times.length, maxFrames);
        const c = cadenceFromFrames({ times: times.slice(0, k), frames: frames.slice(0, k), keys: keys.slice(0, k), from, truncated }, o);
        resolve(capped && c ? { ...c, maxSec } : c);
      });
    });
  }
  const hw = hits.width, hh = hits.height, pw = Math.max(hw, CW), hMax = hits.maxSec ?? 0;
  const vf = `${pre}${TIMES},split=2[h][c];[h]scale=${hw}:${hh}:flags=area,format=gray16le${pw > hw ? `,pad=${pw}:${hh}:0:0` : ''}[hs];[c]scale=${CW}:${CH}:flags=area,format=gray,format=gray16le,pad=${pw}:${CH}:0:0[cs];[hs][cs]vstack=inputs=2`;
  const capSec = maxSec > 0 && hMax > 0 ? ['-t', String(Math.max(maxSec, hMax))] : [];
  const size = pw * (hh + CH) * 2, hBaseBytes = pw * hh * 2;
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-sn', '-dn',
      '-vf', late(vf), '-fps_mode', 'passthrough', ...capSec, '-f', 'rawvideo', 'pipe:1']);
    const frames = [], cadTimes = [], cadKeys = [], times = [], keys = [], waiting = [];
    let buf = Buffer.alloc(0), line = '', tail = '', done = 0, cadCount = 0;
    let cadDone = false, hitsDone = !hits.onFrame, stopped = false;
    // A frame's pixels can arrive before or after its showinfo line, so wait
    // until both are in hand before shifting pts_time relative to frame 0 for
    // hits and enforcing each read's independent time and frame caps.
    const feed = () => {
      if (stopped) return;
      while (waiting.length && done < times.length) {
        const item = waiting.shift();
        const t = times[done], isKey = keys[done], rel = t - times[0];
        done++;
        if (!hitsDone) {
          if (hMax > 0 && rel >= hMax - 1e-6) hitsDone = true;
          else hits.onFrame(item.h, from + rel);
        }
        if (!cadDone) {
          if (maxSec > 0 && rel >= maxSec - 1e-6) cadDone = true;
          else {
            if (frames.length < maxFrames) { frames.push(item.c); cadTimes.push(t); cadKeys.push(isKey); }
            cadCount++;
            if (cadCount > maxFrames) cadDone = true;
          }
        }
      }
      if (cadDone && hitsDone && !stopped && p.exitCode === null) { stopped = true; p.kill(); }
    };
    p.stdout.on('data', d => {
      if (stopped) return;
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      let off = 0;
      while (buf.length - off >= size) {
        let hPx = null;
        if (!hitsDone) {
          hPx = new Uint16Array(hw * hh);
          // Byte by byte, low first: the same on any machine.
          if (pw === hw) {
            for (let i = 0, j = off; i < hPx.length; i++, j += 2) hPx[i] = buf[j] | (buf[j + 1] << 8);
          } else {
            for (let y = 0; y < hh; y++) {
              const row = off + y * pw * 2;
              for (let x = 0; x < hw; x++) hPx[y * hw + x] = buf[row + x * 2] | (buf[row + x * 2 + 1] << 8);
            }
          }
        }
        let cPx = null;
        if (!cadDone) {
          cPx = new Uint8Array(CW * CH);
          const base = off + hBaseBytes;
          for (let y = 0; y < CH; y++) {
            const row = base + y * pw * 2;
            for (let x = 0; x < CW; x++) cPx[y * CW + x] = buf[row + x * 2 + 1];
          }
        }
        waiting.push({ h: hPx, c: cPx });
        off += size;
      }
      buf = off ? (off < buf.length ? buf.subarray(off) : Buffer.alloc(0)) : buf;
      feed();
    });
    p.stderr.on('data', d => {
      line += d;
      const parts = line.split('\n');
      line = parts.pop();
      for (const l of parts) {
        const m = /pts_time:\s*(-?[\d.e+-]+)/.exec(l);
        if (m && /\bn:\s*\d+/.test(l)) { times.push(Number(m[1])); keys.push(/iskey:\s*1/.test(l)); }
        else tail = (tail + l + '\n').slice(-800);
      }
      feed();
    });
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0 && !stopped) return reject(new Error(`ffmpeg exited ${code}\n${tail}`));
      if (!stopped) feed();
      const capped = maxSec > 0 && span != null && span > maxSec + 0.5;
      const truncated = cadCount > maxFrames || capped;
      const c = cadenceFromFrames({ times: cadTimes, frames, keys: cadKeys, from, truncated }, o);
      resolve(capped && c ? { ...c, maxSec } : c);
    });
  });
}
