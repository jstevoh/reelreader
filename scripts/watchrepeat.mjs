/**
 * Repetition and loops, for the watch tool (scripts/watch.mjs, PLAN R-123).
 *
 * What was asked: a user running a few hundred short vertical clips wanted
 * to tell, from the numbers alone, a slideshow (a few stills held), a clip
 * that loops (the same few seconds played again, which is also what a
 * ChromaGlass liquid loop is) and footage that keeps showing something new.
 * watch.mjs already makes a 32×18 brightness thumbnail of every sample for
 * the dissolve read (scripts/watchcuts.mjs) and threw them away after it;
 * these three measures are read from them first, at almost no cost.
 *
 *   staticHoldShare  the share of neighbouring sample pairs inside one shot
 *                    (titles, cuts and dissolves left out) whose thumbnails
 *                    differ by under HOLD, 0.1% of full brightness. That is
 *                    watch.mjs's STILL: a repeated frame through libvpx reads
 *                    0.01% a sample, a frozen plate with its grain 0.03 to
 *                    0.08, while the stillest real show measured has a median
 *                    of 1.1 and the app's soap film 0.7. The thumbnail is a
 *                    10-pixel box average, which lowers grain further, so a
 *                    hold with compression flicker sits well under it and a
 *                    slow pour well over it.
 *
 *   uniqueFrameShare the share of samples (up to 300, evenly spaced, titles
 *                    left out) whose nearest earlier sample is farther than
 *                    half the clip's own change from one of these samples to
 *                    the next at that point (the median of the five steps
 *                    around it), and farther than FLOOR, 0.2%. The obvious
 *                    rule, a fixed distance, cannot work: a slow clip that
 *                    never repeats changes by less from sample to sample
 *                    than a fast one does between two takes of the same
 *                    thing, so whatever fixed distance passes the fast
 *                    clip's repeats fails the slow clip's new frames. Half
 *                    the local step scales with the clip and with the
 *                    sampling rate: a new frame is about one step from its
 *                    predecessor and farther from everything before, a
 *                    repeat is about nothing from the frame it repeats. The
 *                    step is local, not the clip's median, because drifting
 *                    dye slows as it leaves the frame: against the clip's
 *                    median step the made unique clip read 0.73 new, against
 *                    the local one 0.98. FLOOR, twice HOLD, keeps a still (a
 *                    step of nothing) from counting its codec flicker as new
 *                    pictures. A cut back to an earlier shot is a repeat,
 *                    which is what it is (repeated B-roll).
 *
 *   loopScore        how much better than "two seconds on" the clip's best
 *                    return is: for each 1-second window of samples, every
 *                    later window LOOP_GAP (2 s) or more on is scored
 *                    1 − d / ref, d their mean difference and ref the
 *                    difference to the window exactly LOOP_GAP on; the
 *                    clip's loopScore is the best score, floored at 0. A
 *                    loop's second pass matches its first to the codec's
 *                    noise (near 1); footage that drifts and never returns
 *                    matches nothing better than its own two seconds later
 *                    (0). Scoring each window against its own reference,
 *                    not the clip's median, matters for the same reason as
 *                    above: against the median two-second difference the
 *                    made unique clip, slowing as its dye leaves the frame,
 *                    scored 0.74, as high as a weak loop; now 0. The plain
 *                    similarity the user's spec names, 1 − L1, is kept as
 *                    loopSimilarity, but by itself it does not separate
 *                    anything: two frames of the same dark plate seconds
 *                    apart are already 87 to 95% alike on a 32×18 thumbnail.
 *                    A window that does not move (its own steps under HOLD)
 *                    is left out, or every still and slideshow would read as
 *                    a perfect loop; that is staticHoldShare's to say.
 *                    loopPeriod is the best return's spacing in seconds and
 *                    loopAt its two windows' starts, given when loopScore is
 *                    0.5 or more (under it there is no loop to place).
 *
 * Windows of one second, not single frames, because a single frame of a
 * pour can happen to sit near a frame of another pour; a second of motion
 * matching a second of motion is a loop. All three are null when there is
 * too little to measure (under four usable samples; no moving window for
 * the loop).
 */

import { TW, TH } from './watchcuts.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The read's numbers, adjustable through the config's `weights.repetition`
 * (scripts/watchweights.mjs, docs/weights.md); `loopScoreMin` is the loop
 * score from which a period and its times are named. REPEAT is the defaults,
 * kept as the package's API; a caller's own `o` still wins.
 */
export const repeatWeights = defineWeights('repetition', { maxFrames: 300, hold: 0.1, floor: 0.2, loopGap: 2.0, loopWindow: 1.0, loopScoreMin: 0.5 },
  'unique frames, loops and held stills (watchrepeat.mjs)');
export const REPEAT = repeatWeights.defaults;

// Mean absolute difference in percent of full brightness, as watchcuts.mjs's.
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return (s / a.length) * 100; };
const median = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);

/**
 * `thumbs[k]` is sample k's TW×TH thumbnail; `rows[k]` its row (t, and the
 * flags title, cut, fade). Returns { frames, uniqueFrameShare, loopScore,
 * loopSimilarity, loopPeriod, loopAt, staticHoldShare } or null.
 */
export function repetitionRead({ thumbs, rows }, o = repeatWeights()) {
  const n = Math.min(thumbs.length, rows.length);
  const ok = [];
  for (let k = 0; k < n; k++) if (!rows[k].title && thumbs[k]?.length === TW * TH) ok.push(k);
  if (ok.length < 4) return null;

  let pairs = 0, held = 0;
  for (let k = 1; k < n; k++) {
    const a = rows[k - 1], b = rows[k];
    if (a.title || b.title || b.cut || b.fade) continue;
    pairs++;
    if (diff(thumbs[k], thumbs[k - 1]) < o.hold) held++;
  }

  const m = Math.min(o.maxFrames, ok.length);
  const sel = Array.from({ length: m }, (_, j) => ok[Math.min(ok.length - 1, Math.floor(((j + 0.5) * ok.length) / m))]);
  const t = sel.map(k => rows[k].t);
  const D = new Float32Array(m * m);
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) D[i * m + j] = D[j * m + i] = diff(thumbs[sel[i]], thumbs[sel[j]]);
  const d = (i, j) => D[i * m + j];

  const steps = Array.from({ length: m }, (_, j) => (j ? d(j - 1, j) : NaN));
  let unique = 1;
  for (let j = 1; j < m; j++) {
    const thr = Math.max(o.floor, median(steps.slice(Math.max(1, j - 2), j + 3)) / 2);
    let near = Infinity;
    for (let i = 0; i < j && near > thr; i++) near = Math.min(near, d(i, j));
    if (near > thr) unique++;
  }

  // The loop: windows of W samples spanning about a second.
  const dt = median(Array.from({ length: m - 1 }, (_, j) => t[j + 1] - t[j])) || 1;
  const W = Math.max(1, Math.round(o.loopWindow / dt));
  const last = m - W;   // a window at i needs i..i+W-1, and i+W for its own motion
  const moving = Array.from({ length: m }, (_, i) => {
    if (i >= last) return false;
    let s = 0; for (let w = 0; w < W; w++) s += d(i + w, i + w + 1);
    return s / W >= o.hold;
  });
  const win = (i, j) => { let s = 0; for (let w = 0; w < W; w++) s += d(i + w, j + w); return s / W; };
  // Each moving window against every later moving window LOOP_GAP or more
  // on, scored against the window LOOP_GAP on (moving or not): footage that
  // drifts and never returns matches nothing better than its own two
  // seconds later, whatever its speed at that point of the clip.
  let score = -Infinity, best = Infinity, at = null;
  for (let i = 0; i < last; i++) {
    if (!moving[i]) continue;
    let i2 = i + 1;
    while (i2 < last && t[i2] - t[i] < o.loopGap - 1e-9) i2++;
    if (i2 >= last) break;
    const ref = win(i, i2);
    if (!(ref >= o.hold)) continue;
    for (let j = i2; j < last; j++) {
      if (!moving[j]) continue;
      const v = win(i, j), s = 1 - v / ref;
      if (s > score) { score = s; best = v; at = [i, j]; }
    }
  }
  return {
    frames: m,
    uniqueFrameShare: r3(unique / m),
    loopScore: at ? r3(Math.max(0, score)) : null,
    loopSimilarity: at ? r3(1 - best / 100) : null,
    loopPeriod: at && score >= (o.loopScoreMin ?? 0.5) ? r3(t[at[1]] - t[at[0]]) : null,
    loopAt: at && score >= (o.loopScoreMin ?? 0.5) ? [r3(t[at[0]]), r3(t[at[1]])] : null,
    staticHoldShare: pairs ? r3(held / pairs) : null,
  };
}
