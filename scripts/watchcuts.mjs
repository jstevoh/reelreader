/**
 * Dissolves, for the watch tool (scripts/watch.mjs, PLAN 47w-2).
 *
 * What was reported: on *Streams II* the cut detector read 3.8 cuts a minute
 * where the takes, counted by eye, run about 7, and its "longest shots" were
 * several takes each. The film joins most of its takes with dissolves of a
 * second or so. watch.mjs finds a cut as one sample that changes several
 * times more than the samples around it; a dissolve spreads the same change
 * over ten or twenty samples, each of which changes only a little more than
 * the liquid does by itself, so none of them is an outlier and the take
 * boundary is never seen.
 *
 * The obvious fix, a lower threshold on the per-sample change, cannot work
 * here: liquid footage changes by itself, smoothly and sometimes fast, and a
 * pour or a colour wheel turning raises the change for a second just as a
 * dissolve does. What a dissolve has that the liquid does not is its
 * arithmetic. Every frame inside it is a weighted mix of the last frame of
 * the old take and the first frame of the new one, with the weight running
 * from one to the other. A pour moves dye across the frame: the frame halfway
 * through has the dye halfway across, which no mix of the two ends gives.
 *
 * So a dissolve is found in four steps, on a 32×18 thumbnail of each
 * sample's brightness (small enough that a slow drift inside each take
 * stays near a mix, and cheap to keep for an hour of samples):
 *
 *   1. A run of samples whose change is raised above the take's own: more
 *      than 1.6 times the median change of the three seconds either side.
 *   2. Its two ends differ by a cut's worth: more than 2.5 times what each
 *      side's take changes by itself over the same number of samples (a
 *      fast take's ends always differ a lot), and by more than 4% of full
 *      brightness. Both halves were set on real footage: without the first
 *      the Joshua Light Show film read 37 dissolves where the sheets show
 *      about a dozen, and without the second a bar show filmed on one
 *      camcorder read four, each 0.2 s of its noise and the lamp.
 *   3. Every frame inside it is the mix: fitting a·A + (1−a)·B to it leaves
 *      under a fifth of the ends' difference unexplained.
 *   4. What follows is new: the frame after it is unlike every frame of the
 *      three seconds before it, and the frame before it unlike every frame
 *      of the three seconds after, each by more than half the ends'
 *      difference. A light that dims and comes back, or a flash, is a mix of
 *      its ends too (brightness scales every pixel alike), but it returns to
 *      a picture the take already showed; a dissolve does not.
 *
 * A run that holds or touches a hard cut is the hard cut's (watch.mjs counts
 * a two-sample blend there already). A fade to black passes as a dissolve
 * into a black take, which for counting takes is what it is.
 */

import { defineWeights } from './watchweights.mjs';

export const TW = 32, TH = 18;

/** A TW×TH box average of a W×H brightness frame (values 0..1). */
export function thumb(lum, W, H) {
  const t = new Float32Array(TW * TH), c = new Uint16Array(TW * TH);
  for (let y = 0; y < H; y++) {
    const ty = Math.min(TH - 1, Math.floor((y * TH) / H));
    for (let x = 0; x < W; x++) {
      const i = ty * TW + Math.min(TW - 1, Math.floor((x * TW) / W));
      t[i] += lum[y * W + x]; c[i]++;
    }
  }
  for (let i = 0; i < t.length; i++) t[i] /= Math.max(1, c[i]);
  return t;
}

// Mean absolute difference, in percent of full brightness: the same unit as
// watch.mjs's per-sample motion.
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return (s / a.length) * 100; };
const histDiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / 2; };
const median = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);

// Standard deviation of a thumbnail's brightness (0..1), used to tell a flat
// black/white frame from a structured shot when checking spatial correlation.
const thumbStd = a => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m += a[i];
  m /= a.length;
  let v = 0;
  for (let i = 0; i < a.length; i++) v += (a[i] - m) ** 2;
  return Math.sqrt(v / a.length);
};

// Mean and standard deviation of a thumbnail's brightness (0..1) in one pass,
// used by findWhiteFades to tell a flat near-white bridge from a bright
// textured shot or white title card.
const thumbStats = a => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m += a[i];
  m /= a.length;
  let v = 0;
  for (let i = 0; i < a.length; i++) v += (a[i] - m) ** 2;
  return { mean: m, std: Math.sqrt(v / a.length) };
};

// Active-picture brightness correlation and spatial gradient correlation
// between two TW×TH thumbnails. Black letterbox or pillarbox bars (rows or
// columns whose mean brightness stays at or under 0.02 in both ends) are left
// out so shared bars cannot inflate two unrelated shots into reading as the
// same layout (e.g. 0.88–0.92 full-frame vs 0.37–0.57 active on the dev reel).
// Exposure ramps, lamp dims and global tint shifts keep both the brightness
// layout and its edges in place (corr 0.96–1.00, gradCorr 0.87–1.00), while a
// dissolve between two similarly lit shots changes the edges (gradCorr
// -0.18–0.41 on the dev reel). When either end is flat (a fade to or from
// black), returns null so a fade to black is never taken for a tint shift.
function activeLayoutCorr(a, b) {
  const rowsOk = [], colsOk = [];
  for (let y = 0; y < TH; y++) {
    let sa = 0, sb = 0;
    for (let x = 0; x < TW; x++) { sa += a[y * TW + x]; sb += b[y * TW + x]; }
    if (sa / TW > 0.02 || sb / TW > 0.02) rowsOk.push(y);
  }
  for (let x = 0; x < TW; x++) {
    let sa = 0, sb = 0;
    for (let y = 0; y < TH; y++) { sa += a[y * TW + x]; sb += b[y * TW + x]; }
    if (sa / TH > 0.02 || sb / TH > 0.02) colsOk.push(x);
  }
  if (rowsOk.length < 3 || colsOk.length < 3) return { corr: null, gCorr: null };
  let ma = 0, mb = 0, cnt = 0;
  for (const y of rowsOk) for (const x of colsOk) { ma += a[y * TW + x]; mb += b[y * TW + x]; cnt++; }
  ma /= cnt; mb /= cnt;
  let num = 0, da = 0, db = 0;
  for (const y of rowsOk) for (const x of colsOk) {
    const u = a[y * TW + x] - ma, v = b[y * TW + x] - mb;
    num += u * v; da += u * u; db += v * v;
  }
  if (Math.sqrt(da / cnt) < 0.01 || Math.sqrt(db / cnt) < 0.01) return { corr: null, gCorr: null };
  const corr = num / Math.sqrt(da * db);
  let gn = 0, gda = 0, gdb = 0;
  for (const y of rowsOk) for (let i = 1; i < colsOk.length; i++) {
    const x1 = colsOk[i], x0 = colsOk[i - 1];
    if (x1 !== x0 + 1) continue;
    const u = a[y * TW + x1] - a[y * TW + x0], v = b[y * TW + x1] - b[y * TW + x0];
    gn += u * v; gda += u * u; gdb += v * v;
  }
  for (let i = 1; i < rowsOk.length; i++) {
    const y1 = rowsOk[i], y0 = rowsOk[i - 1];
    if (y1 !== y0 + 1) continue;
    for (const x of colsOk) {
      const u = a[y1 * TW + x] - a[y0 * TW + x], v = b[y1 * TW + x] - b[y0 * TW + x];
      gn += u * v; gda += u * u; gdb += v * v;
    }
  }
  const gCorr = gda > 1e-6 && gdb > 1e-6 ? gn / Math.sqrt(gda * gdb) : null;
  return { corr, gCorr };
}

// True when two thumbnails share both active-picture layout and spatial edges,
// as exposure ramps, lamp dims and global tint shifts do even on slowly
// drifting liquid, while a dissolve between two unlike or similarly framed
// shots changes its edges.
function isExposureLike(a, b, corrMax, gradCorrMin) {
  const { corr, gCorr } = activeLayoutCorr(a, b);
  return corr != null && corr >= corrMax && (gCorr == null || gCorr >= gradCorrMin);
}

// Mean vector over list[lo..hi] inclusive, using precomputed prefix sums
// when available.
function meanFromPrefix(prefix, dim, lo, hi) {
  const m = new Float64Array(dim), cnt = hi - lo + 1;
  const p0 = lo * dim, p1 = (hi + 1) * dim;
  for (let i = 0; i < dim; i++) m[i] = (prefix[p1 + i] - prefix[p0 + i]) / cnt;
  return m;
}

function buildPrefix(list, dim) {
  const p = new Float64Array((list.length + 1) * dim);
  for (let k = 0; k < list.length; k++) {
    const src = list[k], prev = k * dim, cur = (k + 1) * dim;
    for (let i = 0; i < dim; i++) p[cur + i] = p[prev + i] + src[i];
  }
  return p;
}

// Project F onto the line from A (u=0) to B (u=1), returning u and the share
// of |B−A|² left unexplained.
function projFit(F, A, B) {
  let num = 0, den = 0;
  for (let i = 0; i < A.length; i++) { const d = B[i] - A[i]; num += (F[i] - A[i]) * d; den += d * d; }
  const u = den > 0 ? num / den : 0;
  let res = 0;
  for (let i = 0; i < A.length; i++) { const e = F[i] - (A[i] + u * (B[i] - A[i])); res += e * e; }
  return { u, left: den > 0 ? res / den : Infinity };
}

// Ordinary least-squares slope of evenly spaced samples.
function linSlope(ys, lo, hi) {
  const n = hi - lo + 1;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  let my = 0;
  for (let i = lo; i <= hi; i++) my += ys[i];
  my /= n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { const dx = i - mx; num += dx * (ys[lo + i] - my); den += dx * dx; }
  return den > 0 ? num / den : 0;
}

// Take bounds [segLo, segHi] around a candidate span [from, to], keeping
// every comparison inside the two neighbouring joins (hard cuts and any
// dissolves already accepted). A hard cut c is the first frame of the new
// take (so c−1 ends the old one); a dissolve d has last old frame d.from and
// first new frame d.to.
function takeBounds(from, to, n, cutsSorted, accepted) {
  let lo = 0, hi = n - 1;
  for (const c of cutsSorted) {
    if (c <= from) lo = Math.max(lo, c);
    else if (c > to) { hi = Math.min(hi, c - 1); break; }
  }
  for (const d of accepted) {
    if (d.to <= from) lo = Math.max(lo, d.to);
    else if (d.from >= to) hi = Math.min(hi, d.from);
  }
  return [lo, hi];
}

/**
 * The best a with F ≈ a·A + (1−a)·B, and the share of |A−B|² it leaves.
 */
export function mixFit(F, A, B) {
  let num = 0, den = 0;
  for (let i = 0; i < F.length; i++) { const d = A[i] - B[i]; num += (F[i] - B[i]) * d; den += d * d; }
  const a = den > 0 ? num / den : 0;
  let res = 0;
  for (let i = 0; i < F.length; i++) res += (F[i] - B[i] - a * (A[i] - B[i])) ** 2;
  return { a, left: den > 0 ? res / den : Infinity };
}

/**
 * The cut and dissolve finders' bars, adjustable through the config's
 * `weights.cuts` (scripts/watchweights.mjs, docs/weights.md). The defaults
 * are the values each step's comment above and below gives its reason for.
 */
export const cutWeights = defineWeights('cuts', {
  hard: {
    winSec: 0.6, sameSec: 0.33, blend: 0.8,
    colourMin: 0.25, colourOver: 3, colourPlus: 0.05,
    motionMin: 8, motionOver: 4, motionPlus: 1, motionFloor: 2,
    // Asymmetric fast-shot rule (R-82): a cut into or out of a fast shot
    // must still clear fastOver times the fast side's median motion, and
    // (on coarse 32×18 thumbnails) jump by fastThumbMin% and fastThumbOver
    // times the fast side's own thumbnail step, unlike every picture on the
    // calm side. Calm-into-fast motion inside one shot reads near 1.0×.
    fastOver: 2, fastThumbMin: 6, fastThumbOver: 1.6,
    // Cuts to or from black (R-82): judged by brightness so dim shots
    // (hist change 0, motion under 8) and black title cards (motion zeroed
    // by watch.mjs's isTitle guard) are still caught, while fades to black
    // fail the blackOver spike test against neighbouring brightness steps.
    blackLum: 0.03, blackTitleLum: 0.08, blackTitleDark: 0.85, blackJump: 0.025, blackOver: 3, blackPlus: 0.01,
    // Suppress hard-cut fires inside smooth multi-sample linear colour ramps
    // (dissolves like mandelbrot→rgbtestsrc at 8.80 s) when neighbours carry
    // at least rampShare of the step along the same line.
    rampShare: 0.35,
    // Suppress strobes and flashes: a cut whose picture returns within
    // sameSec to within flashReturn of the step from k−1 is a flash, not a cut.
    flashReturn: 0.25,
  },
  dissolve: {
    baseSec: 3, raisedOver: 1.6, raisedPlus: 0.3, cutGuardDiv: 3, gapMin: 4, gapOver: 2.5, leftMax: 0.1, revisitSec: 3, revisitShare: 0.5,
    // Colour-histogram dissolve path (R-84): when both shots move, mixing
    // them cancels part of their per-sample thumbnail change, so thumbnail
    // diff never raises a run even for 0.5–1.5 s dissolves. Translation
    // leaves the colour histogram nearly unchanged (base 0.001–0.011), while
    // a dissolve raises it cleanly (0.02–0.33) along a straight path
    // (histLineMin: 0.61–0.96 vs pour/wheel 0.32). Active-picture correlation
    // (corrMax) paired with spatial gradient correlation (gradCorrMin) keeps
    // exposure ramps (1.00/1.00; 0.965/0.870 on drifting liquid), lamp dims
    // (1.00/1.00; 0.986/0.949 on drifting liquid) and global tint shifts
    // (1.00/1.00) from reading as dissolves, without rejecting letterboxed or
    // similarly framed dissolves whose edges change (active corr 0.37–0.57,
    // grad corr -0.18–0.41 on the dev reel).
    histOver: 3, histPlus: 0.01, histGapMin: 0.25, histLineMin: 0.45, corrMax: 0.75, gradCorrMin: 0.6,
    // Projection span finder (third pass): for dissolves whose raised run is
    // missing or only a fragment because both takes move, try spans of
    // projMinSec to projMaxSec, average each side over projEndSec inside its
    // take, and project every sample onto the line between the two means. A
    // dissolve has flat ends (within projEndMax of 0 before and 1 after, with
    // outside slope at most projSlopeMax of the inside slope), little left
    // over (projLeftMax), a steady linear rise (projLinR2Min), and a raised
    // colour-histogram step inside vs outside (projHistStepOver) so soft
    // drifting liquid (0.01–1.20×) cannot pass as a dissolve (3.29–84.3× on
    // the dev reel).
    projMinSec: 0.4, projMaxSec: 2.0, projEndSec: 0.45, projEndMax: 0.18, projSlopeMax: 0.4, projLeftMax: 0.1, projLinR2Min: 0.9, projHistStepOver: 2.0,
  },
}, 'hard cuts and dissolves (watchcuts.mjs)');

// Fade-through-white bridge bounds (PLAN R-348): limited-range video white is
// 235/255 ≈ 0.922 and an off-grid peak at 4/s on textured blobs reads mean
// 0.932 and std 0.034, whereas even 1% dark text on a white title card lifts
// std above 0.08. When colour histograms are present, requiring mass in the
// bright neutral [3, 3, 3] bin keeps saturated pale frames (pure yellow: 0.00)
// from acting as white bridges. The bridge itself stays short (up to 1.5 s) so
// a long white shot stays two separate joins; each fade leg walks out up to
// 2.5 s from the bridge, stopping when brightness turns around or drops under
// 30% of the leg's own peak step (and never jumping a sudden cut >2.5x peak).
const WHITE_LUM = 0.9;
const WHITE_STD = 0.04;
const WHITE_BIN_MIN = 0.8;
const WHITE_MAX_SEC = 1.5;
const WHITE_RAMP_MAX_SEC = 2.5;
const WHITE_LEG_STEP_MIN = 0.008;
const WHITE_LEG_STEP_SHARE = 0.3;
const WHITE_DISTINCT_OVER = 1.5;

// Find fades through white: a short, flat near-white bridge [w0..w1] entered
// and/or left via a linear brightness ramp from shot A (`from`) and into an
// unlike shot B (`to`). Both hardCuts and findDissolves share this helper so
// a fade through white never splits into two hard cuts at the [3, 3, 3] bin
// edge, two dissolves around the hold, or zero transitions when a smooth peak
// misses mixFit or a held bridge inflates inside change. A hard cut into and
// out of a short white card (no ramp frame on either side) is left alone to
// match how hard cuts to and from black behave.
function findWhiteFades({ thumbs, rows = null, rate }) {
  const n = thumbs ? thumbs.length : 0;
  if (n < 6 || !(rate > 0)) return [];
  const w = cutWeights().dissolve;
  const hasRows = rows && rows.length === n;
  const hasHist = hasRows && rows.every(r => r?.hist);
  const tOf = k => (hasRows && Number.isFinite(rows[k]?.t) ? rows[k].t : k / rate);
  const st = thumbs.map(thumbStats);
  const isW = k =>
    !(hasRows && rows[k]?.title) &&
    st[k].mean >= WHITE_LUM &&
    st[k].std <= WHITE_STD &&
    (!hasHist || rows[k].hist[63] >= WHITE_BIN_MIN);

  const runs = [];
  for (let k = 0; k < n; k++) {
    if (!isW(k)) continue;
    let e = k;
    while (e + 1 < n && isW(e + 1)) e++;
    if (k > 0 && e < n - 1 && tOf(e) - tOf(k) <= WHITE_MAX_SEC) runs.push([k, e]);
    k = e;
  }
  if (!runs.length) return [];

  const maxLeg = Math.max(2, Math.round(WHITE_RAMP_MAX_SEC * rate));
  const minAvail = Math.max(2, Math.round(0.25 * rate));
  const W3 = Math.round(w.revisitSec * rate);
  const out = [];

  for (const [w0, w1] of runs) {
    let from = w0, peakL = 0;
    while (from > 0 && w0 - from < maxLeg && !isW(from - 1)) {
      const step = st[from].mean - st[from - 1].mean;
      if (step < Math.max(WHITE_LEG_STEP_MIN, WHITE_LEG_STEP_SHARE * peakL)) break;
      if (peakL >= 0.04 && step > Math.max(peakL * 2.5, 0.25)) break;
      peakL = Math.max(peakL, step);
      from--;
    }
    let to = w1, peakR = 0;
    while (to + 1 < n && to - w1 < maxLeg && !isW(to + 1)) {
      const step = st[to].mean - st[to + 1].mean;
      if (step < Math.max(WHITE_LEG_STEP_MIN, WHITE_LEG_STEP_SHARE * peakR)) break;
      if (peakR >= 0.04 && step > Math.max(peakR * 2.5, 0.25)) break;
      peakR = Math.max(peakR, step);
      to++;
    }
    // Require at least one intermediate ramp frame so a hard cut into and out
    // of a short pure-white card stays two hard cuts, matching black shots.
    if (w0 - from < 2 && to - w1 < 2) continue;
    if (hasRows && (rows[from]?.title || rows[to]?.title)) continue;
    if (diff(thumbs[from], thumbs[w0]) <= w.gapMin || diff(thumbs[to], thumbs[w1]) <= w.gapMin) continue;

    // Each ramped leg must stay linear between its shot end and the bridge;
    // gain ramps lift contrast instead of pulling pixels toward white.
    let lLeft = 0, lCnt = 0, rLeft = 0, rCnt = 0;
    for (let j = from + 1; j < w0; j++) { lLeft += mixFit(thumbs[j], thumbs[from], thumbs[w0]).left; lCnt++; }
    for (let j = w1 + 1; j < to; j++) { rLeft += mixFit(thumbs[j], thumbs[w1], thumbs[to]).left; rCnt++; }
    const lAvg = lCnt ? lLeft / lCnt : 0, rAvg = rCnt ? rLeft / rCnt : 0;
    if (!(lAvg < w.leftMax && rAvg < w.leftMax)) continue;

    // Reject a dip through white that returns to the same shot (even after a
    // gain shift or steady drift over the bridge). Comparing the end-to-end
    // difference against each side's own drift over the same span, stopping
    // before any neighbouring white frame, keeps moving dips from firing.
    if (isExposureLike(thumbs[from], thumbs[to], w.corrMax, w.gradCorrMin)) continue;
    const L = to - from, need = Math.min(L, minAvail);
    let availB = 0;
    while (availB < L && from - availB - 1 >= 0 && !isW(from - availB - 1)) availB++;
    let availA = 0;
    while (availA < L && to + availA + 1 < n && !isW(to + availA + 1)) availA++;
    if (availB < need && availA < need) continue;
    const tSides = [], hSides = [];
    if (availB >= need) {
      tSides.push(diff(thumbs[from], thumbs[from - availB]) * (L / availB));
      if (hasHist) hSides.push(histDiff(rows[from].hist, rows[from - availB].hist) * (L / availB));
    }
    if (availA >= need) {
      tSides.push(diff(thumbs[to], thumbs[to + availA]) * (L / availA));
      if (hasHist) hSides.push(histDiff(rows[to].hist, rows[to + availA].hist) * (L / availA));
    }
    const tIn = Math.max(...tSides), hIn = hSides.length ? Math.max(...hSides) : 0;
    const gap = diff(thumbs[from], thumbs[to]);
    const hGap = hasHist ? histDiff(rows[from].hist, rows[to].hist) : 0;
    const byHist = hasHist && hGap > w.histGapMin && hGap > WHITE_DISTINCT_OVER * hIn;
    const byThumb = gap > w.gapMin && gap > WHITE_DISTINCT_OVER * tIn;
    if (!byHist && !byThumb) continue;

    let seen = Infinity;
    for (let j = Math.max(0, from - W3); j < from; j++) seen = Math.min(seen, diff(thumbs[to], thumbs[j]));
    for (let j = to + 1; j <= Math.min(n - 1, to + W3); j++) seen = Math.min(seen, diff(thumbs[from], thumbs[j]));
    out.push({ from, to, mid: Math.round((w0 + w1) / 2), gap, inside: tIn, left: Math.max(lAvg, rAvg), fall: 1, seen });
  }
  return out;
}

/**
 * The dissolves in a clip: `thumbs[k]` is sample k's thumbnail, `cuts` the
 * hard cuts' samples, `rate` samples a second, `rows` (optional) the sample
 * rows carrying `hist` for the moving-shot colour-histogram path. Returns
 * [{ from, to, mid, gap, inside, left, fall }]: samples `from` (the old
 * take's last frame) to `to` (the new take's first), the ends' difference,
 * the takes' own change over that span, the share the mix leaves, how far
 * the mix weight falls, and how near the takes come to each other. `rejected`,
 * if given, collects every raised run that was not a dissolve with the step
 * that turned it down (`len`, `cut`, `gap`, `mix`, `revisit`), so the
 * self-test can hold each step to the case only it catches.
 */
export function findDissolves({ thumbs, cuts = [], rate, rejected = null, rows = null }) {
  const n = thumbs.length, w = cutWeights().dissolve;
  if (n < 6) return [];
  const cutsSorted = [...cuts].sort((a, b) => a - b);
  const cutSet = new Set(cutsSorted);
  // Segment of sample k bounded by hard cuts (used for pass 2's histogram
  // median so a calm neighbour never lowers a fast shot's histogram baseline).
  const segOf = k => {
    let lo = 0, hi = n - 1;
    for (const c of cutsSorted) {
      if (c <= k) lo = c;
      else { hi = c - 1; break; }
    }
    return [lo, hi];
  };
  // Pass 1's thumbnail medians exclude hard-cut jumps d[c] (single-sample
  // spikes that belong to neither take) while keeping the full ±baseSec
  // window: bounding the thumbnail median itself to a short segment (2–3.5 s)
  // that holds a 1–1.5 s dissolve lets the dissolve fill up to half the
  // window and raise its own baseline, erasing it (14 → 1 raised sample on
  // the dev reel). Meanwhile `inside`, `revisit` and the projection pass
  // below ARE strictly bounded to each take by cuts and accepted dissolves.
  const d = [0];
  for (let k = 1; k < n; k++) d.push(diff(thumbs[k], thumbs[k - 1]));
  const W = Math.max(3, Math.round(w.baseSec * rate));
  const base = d.map((_, k) => {
    const a = Math.max(1, k - W), b = Math.min(d.length, k + W + 1), vals = [];
    for (let i = a; i < b; i++) if (!cutSet.has(i)) vals.push(d[i]);
    return median(vals);
  });
  const raised = d.map((v, k) => k > 0 && v > w.raisedOver * base[k] + w.raisedPlus);
  // One quiet sample inside a dissolve (the codec, or the takes' own motion
  // cancelling the mix for a moment) does not end it.
  const runs = [];
  for (let k = 1; k < n; k++) {
    if (!raised[k]) continue;
    let e = k;
    while (e + 1 < n && (raised[e + 1] || (e + 2 < n && raised[e + 2]))) e += raised[e + 1] ? 1 : 2;
    runs.push([k, e]); k = e;
  }
  const near = Math.max(1, Math.round(rate / w.cutGuardDiv)), W3 = Math.round(w.revisitSec * rate);
  const minAvail = Math.max(2, Math.round(0.25 * rate));
  const out = [];
  for (const wf of findWhiteFades({ thumbs, rows, rate })) {
    if (cutsSorted.some(c => c > wf.from && c <= wf.to)) continue;
    out.push(wf);
  }
  const overlaps = (list, a, b) => list.some(x => a <= (x.to ?? x[1]) && b >= (x.from ?? x[0]));
  const pending = runs.map(([s, e]) => ({ from: s - 1, to: e, done: false, last: null, mixCand: false, mixBad: false }));
  // Pre-flag thumbnail runs whose interior frames are (or are not) a clean
  // mix of their ends:
  // - `mixCand`: clean mix (gap > gapMin and left < leftMax). During revisit
  //   checks, frames strictly inside another clean-mix candidate (never its
  //   endpoints) are blends between two takes, not takes themselves: skipping
  //   them breaks A→B→C mutual deadlocks on fast edits while leaving A→B→A
  //   lamp dims and passing objects caught by the endpoints.
  // - `mixBad`: non-mix (gap > gapMin and left >= leftMax). Pass 2 and pass 3
  //   never override a non-mix thumbnail run even if pass 1 already stopped
  //   at `gap` (e.g. a fast pan or pour whose ends differ by a cut's worth
  //   with gap ≈ inside, which would otherwise let the histogram pass fire on
  //   a non-mix picture change).
  for (const r of pending) {
    const L = r.to - r.from;
    if (L < 2) continue;
    if (cutsSorted.some(c => c >= r.from - near && c <= r.to + near)) continue;
    const gap = diff(thumbs[r.from], thumbs[r.to]);
    if (!(gap > w.gapMin)) continue;
    let ls = 0;
    for (let j = r.from + 1; j < r.to; j++) ls += mixFit(thumbs[j], thumbs[r.from], thumbs[r.to]).left;
    if (ls / (L - 1) < w.leftMax) r.mixCand = true;
    else r.mixBad = true;
  }
  const isMidMix = (j, selfFrom, selfTo) => pending.some(p => !p.done && p.mixCand && !(p.from === selfFrom && p.to === selfTo) && j > p.from && j < p.to);
  const revisitMin = (from, to, A, B, segLo, segHi) => {
    let seen = Infinity;
    for (let j = Math.max(segLo, from - W3); j < from; j++) {
      if (isMidMix(j, from, to)) continue;
      seen = Math.min(seen, diff(B, thumbs[j]));
    }
    for (let j = to + 1; j <= Math.min(segHi, to + W3); j++) {
      if (isMidMix(j, from, to)) continue;
      seen = Math.min(seen, diff(A, thumbs[j]));
    }
    return seen;
  };
  const insideChange = (from, to, segLo, segHi) => {
    const L = to - from, sides = [], availB = from - segLo, availA = segHi - to;
    const need = Math.min(L, minAvail);
    if (availB >= need) { const a = Math.min(L, availB); sides.push(diff(thumbs[from], thumbs[from - a]) * (L / a)); }
    if (availA >= need) { const a = Math.min(L, availA); sides.push(diff(thumbs[to], thumbs[to + a]) * (L / a)); }
    return sides;
  };
  const evalThumbRun = r => {
    const { from, to } = r, L = to - from, at = {};
    // Two samples at least: one inner frame to test the mix on. No upper
    // bound: a slow dissolve over five seconds is still one.
    if (L < 2) return { ok: false, why: 'len', at };
    if (cutsSorted.some(c => c >= from - near && c <= to + near)) return { ok: false, why: 'cut', at };
    const [segLo, segHi] = takeBounds(from, to, n, cutsSorted, out);
    const gap = diff(thumbs[from], thumbs[to]);
    const sides = insideChange(from, to, segLo, segHi);
    if (!sides.length) return { ok: false, why: 'len', at };
    const inside = Math.max(...sides);
    Object.assign(at, { gap, inside });
    if (!(gap > w.gapMin && gap > w.gapOver * inside)) return { ok: false, why: 'gap', at };
    const fits = [];
    for (let j = from + 1; j < to; j++) fits.push(mixFit(thumbs[j], thumbs[from], thumbs[to]));
    const left = fits.reduce((a, f) => a + f.left, 0) / fits.length;
    // How far the weight runs, reported but not required: a crossfade that
    // flickers or pauses on its way is still a change of take, and the
    // first draft's demand that the weight fall steadily turned down
    // nothing the other steps let through (the check-skeptic pass).
    const fall = fits[0].a - fits.at(-1).a;
    Object.assign(at, { left, fall });
    if (!(left < w.leftMax)) return { ok: false, why: 'mix', at };
    const seen = revisitMin(from, to, thumbs[from], thumbs[to], segLo, segHi);
    if (!(seen > w.revisitShare * gap)) return { ok: false, why: 'revisit', at };
    // An exposure ramp, lamp dim or global tint shift fits a linear mix
    // closely because brightness scales every pixel alike; require either the
    // active-picture layout or its spatial edges to change when neither end
    // is flat black/white. Checked after revisit so a dimming lamp that
    // returns is still logged as revisit.
    if (isExposureLike(thumbs[from], thumbs[to], w.corrMax, w.gradCorrMin)) return { ok: false, why: 'mix', at };
    return { ok: true, rec: { from, to, mid: Math.round((from + to) / 2), gap, inside, left, fall, seen } };
  };

  // Second pass (R-84): moving-shot dissolves via colour-histogram change.
  // When both shots pan or drift, averaging them inside the dissolve lowers
  // the per-sample thumbnail difference, so the pass above sees no raised
  // run at all (all 9 moving dissolves of 0.5–1.5 s at 1.5–6 px/sample in
  // the diagnostic missed that way). Translation leaves the 64-bin colour
  // histogram nearly unchanged (base 0.001–0.011), while a dissolve between
  // two unlike shots — even in the same tint — drives it steadily (0.02–0.33)
  // straight from one end to the other (hGap / Σ hd: 0.61–0.96).
  //
  // We never override a run already found, nor one the thumbnail pass turned
  // down as no mix (a liquid pour or spreading dye body) or a revisit (a
  // dimming lamp or passing object). A colour wheel bends through hues
  // (hLine ~0.32) and keeps the spatial layout; an exposure ramp keeps both
  // layout and edges (~1.00); a steady pan or drifting liquid moves the
  // histogram only slightly (hGap 0.04–0.10 vs histGapMin 0.25).
  const hasHist = rows && rows.length === n && rows.every(r => r?.hist);
  const hists = hasHist ? rows.map(r => r.hist) : null;
  let hd = null, hRuns = [];
  if (hasHist) {
    hd = [0];
    for (let k = 1; k < n; k++) hd.push(histDiff(hists[k], hists[k - 1]));
    const baseH = hd.map((_, k) => {
      const [slo, shi] = segOf(k);
      const a = Math.max(slo + 1, k - W), b = Math.min(shi + 1, k + W + 1);
      return a < b ? median(hd.slice(a, b)) : 0;
    });
    const raisedH = hd.map((v, k) => k > 0 && v > w.histOver * baseH[k] + w.histPlus);
    for (let k = 1; k < n; k++) {
      if (!raisedH[k]) continue;
      let e = k;
      while (e + 1 < n && (raisedH[e + 1] || (e + 2 < n && raisedH[e + 2]))) e += raisedH[e + 1] ? 1 : 2;
      hRuns.push({ from: k - 1, to: e, done: false }); k = e;
    }
  }

  // Third pass: projection scan for dissolves whose raised run is missing or
  // only a fragment (both takes moving). Tries spans of projMinSec to
  // projMaxSec inside each segment bounded by hard cuts and already-accepted
  // dissolves, taking each side's mean picture and colour histogram just
  // outside the span, projecting every sample onto the line between them,
  // and picking the best span with flat ends, a steady linear rise inside,
  // little left over, and a raised histogram step inside vs outside.
  const tDim = thumbs[0].length, hDim = hasHist ? hists[0].length : 0;
  const tPrefix = buildPrefix(thumbs, tDim);
  const hPrefix = hasHist ? buildPrefix(hists, hDim) : null;
  const minL = Math.max(3, Math.round(w.projMinSec * rate));
  const maxL = Math.max(minL, Math.round(w.projMaxSec * rate));
  const M = Math.max(3, Math.round(w.projEndSec * rate));
  const bestProjSpan = mixVetos => {
    let best = null;
    for (let f = 0; f + minL < n; f++) {
      for (let L = minL; L <= maxL && f + L < n; L++) {
        const t = f + L;
        if (overlaps(out, f, t) || overlaps(mixVetos, f, t)) continue;
        if (cutsSorted.some(c => c >= f - near && c <= t + near)) continue;
        const [segLo, segHi] = takeBounds(f, t, n, cutsSorted, out);
        const preLo = Math.max(segLo, f - M), postHi = Math.min(segHi, t + M);
        if (f - preLo + 1 < 3 || postHi - t + 1 < 3) continue;
        const tA = meanFromPrefix(tPrefix, tDim, preLo, f);
        const tB = meanFromPrefix(tPrefix, tDim, t, postHi);
        const gap = diff(tA, tB);
        if (!(gap > w.gapMin)) continue;
        if (hasHist) {
          const hA = meanFromPrefix(hPrefix, hDim, preLo, f);
          const hB = meanFromPrefix(hPrefix, hDim, t, postHi);
          if (!(histDiff(hA, hB) > w.histGapMin)) continue;
        }
        if (isExposureLike(tA, tB, w.corrMax, w.gradCorrMin)) continue;
        const seen = revisitMin(f, t, tA, tB, segLo, segHi);
        if (!(seen > w.revisitShare * gap)) continue;
        // Project every sample in [preLo, postHi] onto tA → tB.
        const len = postHi - preLo + 1, ut = new Float64Array(len);
        let endMax = 0, inLeftSum = 0, inCnt = 0, ok = true;
        for (let k = preLo; k <= postHi; k++) {
          const pf = projFit(thumbs[k], tA, tB);
          ut[k - preLo] = pf.u;
          if (k <= f) endMax = Math.max(endMax, Math.abs(pf.u));
          else if (k >= t) endMax = Math.max(endMax, Math.abs(1 - pf.u));
          else { inLeftSum += pf.left; inCnt++; }
          if (endMax > w.projEndMax) { ok = false; break; }
        }
        if (!ok || !inCnt) continue;
        const inLeft = inLeftSum / inCnt;
        if (!(inLeft < w.projLeftMax)) continue;
        const preEnd = f - preLo, postStart = t - preLo;
        const sPre = linSlope(ut, 0, preEnd);
        const sIn = linSlope(ut, preEnd, postStart);
        const sPost = linSlope(ut, postStart, len - 1);
        const endSlopeR = sIn > 0 ? Math.max(Math.abs(sPre), Math.abs(sPost)) / sIn : Infinity;
        if (!(endSlopeR <= w.projSlopeMax)) continue;
        const np = postStart - preEnd + 1;
        let su = 0, st = 0, stt = 0, sut = 0, sU2 = 0;
        for (let i = 0; i < np; i++) { su += ut[preEnd + i]; st += i; }
        const mu = su / np, mt = st / np;
        for (let i = 0; i < np; i++) { const du = ut[preEnd + i] - mu, dt = i - mt; sut += du * dt; stt += dt * dt; sU2 += du * du; }
        const linR2 = sU2 > 0 && stt > 0 ? (sut * sut) / (sU2 * stt) : 0;
        if (!(linR2 >= w.projLinR2Min)) continue;
        if (hasHist) {
          const hdIn = [], hdOut = [];
          for (let k = f + 1; k <= t; k++) hdIn.push(hd[k]);
          for (let k = preLo + 1; k <= f; k++) hdOut.push(hd[k]);
          for (let k = t + 1; k <= postHi; k++) hdOut.push(hd[k]);
          if (!(median(hdIn) / Math.max(1e-6, median(hdOut)) >= w.projHistStepOver)) continue;
        }
        const score = inLeft + endMax * 0.5 + (1 - linR2) + 0.1 * endSlopeR;
        if (!best || score < best.score) {
          const sides = insideChange(f, t, segLo, segHi);
          const inside = sides.length ? Math.max(...sides) : 0;
          best = { from: f, to: t, mid: Math.round((f + t) / 2), gap, inside, left: inLeft, fall: 1, seen, score };
        }
      }
    }
    return best;
  };

  // Fixed-point outer loop: every dissolve accepted bounds the windows of its
  // neighbours, so a later dissolve can unblock an earlier one that was only
  // turned down on `gap` or `revisit` while reaching across the join.
  // Thumbnail runs always run to convergence before histogram runs, and
  // histogram runs before the projection scan.
  // No count bounds it: every turn accepts a dissolve or ends the loop.
  for (;;) {
    let added = 0;
    for (let round = 0; round < 5; round++) {
      let rAdd = 0;
      for (const r of pending) {
        if (r.done) continue;
        if (overlaps(out, r.from, r.to)) { r.done = true; continue; }
        const res = evalThumbRun(r);
        if (res.ok) { out.push(res.rec); r.done = true; rAdd++; added++; }
        else r.last = res;
      }
      if (!rAdd) break;
    }
    if (hasHist) {
      const mixVetos = pending.filter(p => !p.done && (p.last?.why === 'mix' || p.mixBad));
      for (const r of hRuns) {
        if (r.done) continue;
        const { from, to } = r, L = to - from;
        if (L < 2) { r.done = true; continue; }
        if (overlaps(out, from, to)) { r.done = true; continue; }
        if (overlaps(mixVetos, from, to)) continue;
        if (cutsSorted.some(c => c >= from - near && c <= to + near)) { r.done = true; continue; }
        const [segLo, segHi] = takeBounds(from, to, n, cutsSorted, out);
        const gap = diff(thumbs[from], thumbs[to]);
        if (!(gap > w.gapMin)) continue;
        const hGap = histDiff(hists[from], hists[to]);
        let hSum = 0;
        for (let j = from + 1; j <= to; j++) hSum += hd[j];
        if (!(hGap > w.histGapMin && hSum > 0 && hGap / hSum > w.histLineMin)) continue;
        if (isExposureLike(thumbs[from], thumbs[to], w.corrMax, w.gradCorrMin)) continue;
        const seen = revisitMin(from, to, thumbs[from], thumbs[to], segLo, segHi);
        if (!(seen > w.revisitShare * gap)) continue;
        const fits = [];
        for (let j = from + 1; j < to; j++) fits.push(mixFit(thumbs[j], thumbs[from], thumbs[to]));
        const left = fits.reduce((a, f) => a + f.left, 0) / fits.length;
        const fall = fits[0].a - fits.at(-1).a;
        const sides = insideChange(from, to, segLo, segHi);
        const inside = sides.length ? Math.max(...sides) : 0;
        out.push({ from, to, mid: Math.round((from + to) / 2), gap, inside, left, fall, seen });
        r.done = true; added++;
      }
    }
    if (!added) {
      const mixVetos = pending.filter(p => !p.done && (p.last?.why === 'mix' || p.mixBad));
      const b = bestProjSpan(mixVetos);
      if (b) { out.push(b); added++; }
    }
    if (!added) break;
  }
  out.sort((a, b) => a.from - b.from);
  for (const r of pending) {
    if (!r.done && !overlaps(out, r.from, r.to) && r.last) rejected?.push({ from: r.from, to: r.to, why: r.last.why, ...r.last.at });
  }
  return out;
}

/**
 * Hard cuts, in seconds rather than samples (PLAN R-121).
 *
 * What was reported: a user batching a few hundred clips found the cut rate
 * drifting with clip length. watch.mjs picks its sampling rate from the
 * length (ten a second up to about a minute and a half, two a second at ten
 * minutes), and this finder counted its windows in samples: the samples
 * around a cut were "six either side", 0.6 s at ten a second and 3 s at two;
 * and two cuts within "max(2, rate / 3)" samples were one cut, so at one
 * sample a second a cut one second after another was always thrown away.
 * A fast edit watched at a low rate lost cuts for no reason but the rate.
 *
 * Both are seconds now:
 *
 *   - Around a cut is WIN_S either side, and never fewer than three samples
 *     (a median of one or two samples is one noisy sample). WIN_S is 0.6 s,
 *     which is the old six samples at ten a second: the default rate for any
 *     clip under a minute and a half reads exactly as before, so every
 *     calibration on short clips (the self-test, the known-answer reels, the
 *     agreement with PySceneDetect in docs/agreement.md) still holds. The
 *     user's brief suggested 1.5 s; a wider window reaches into the next shot
 *     on a fast edit (shots of a second are common there) and its median
 *     then reads that shot's change, so a cut between two fast shots stops
 *     being an outlier. The floor of three samples makes the window wider
 *     than 0.6 s below five samples a second, which only matters for the
 *     median's robustness, not for which cuts are allowed.
 *   - Two cuts closer than SAME_S (a third of a second) are one cut, blended
 *     over two samples (a short dissolve). At ten a second that is the old
 *     rule exactly (three samples). Below three samples a second the next
 *     sample is already more than a third of a second on, and a cut there is
 *     a new one unless the sample between is a mix of its neighbours, the
 *     same arithmetic findDissolves reads: for a blend the colours go from
 *     the old shot to the new one by way of the middle sample, so the change
 *     across both samples is the sum of the two steps (the L1 distance is
 *     additive along a mix); for a shot of its own between two others the
 *     change across both is well under the sum (to different colours each
 *     time) or near none (a cut back). Over BLEND (0.8) of the sum is a
 *     blend. A fixed threshold on the second step's size was tried first and
 *     failed on made rows: both halves of an even blend change alike.
 *
 * `rows` carry t (seconds), motion, hist (64 colour bins' shares) and title;
 * the finder marks `cut` on each row it picks, as watch.mjs did inline, and
 * returns the indices. Held by scripts/watchcutstest.mjs at 1, 2, 4 and 10
 * samples a second on rows made with known cuts.
 */
// The defaults, still exported under their old names (the package's API); hardCuts reads the
// weights in force (weights.cuts.hard).
export const { winSec: WIN_S, sameSec: SAME_S, blend: BLEND } = cutWeights.defaults.hard;

export function hardCuts(rows, rate, { thumbs = null } = {}) {
  const n = rows.length, cuts = [], w = cutWeights().hard;
  const hasThumbs = thumbs && thumbs.length === n;
  const whiteFade = hasThumbs ? new Uint8Array(n) : null;
  if (whiteFade) for (const wf of findWhiteFades({ thumbs, rows, rate })) for (let j = wf.from + 1; j <= wf.to; j++) whiteFade[j] = 1;
  const change = rows.map((r, k) => (k ? histDiff(r.hist, rows[k - 1].hist) : 0));
  const td = hasThumbs ? thumbs.map((t, k) => (k ? diff(t, thumbs[k - 1]) : 0)) : null;
  const hasLum = rows.every(r => Number.isFinite(r.lum));
  const lumStep = hasLum ? rows.map((r, k) => (k ? Math.abs(r.lum - rows[k - 1].lum) : 0)) : null;
  const isBlack = r => r.lum <= w.blackLum || (!!r.title && Number.isFinite(r.dark) && r.dark >= w.blackTitleDark && r.lum <= w.blackTitleLum);
  const hAcross = (a, b) => (a >= 0 && b < n ? histDiff(rows[a].hist, rows[b].hist) : 0);
  const half = Math.max(3, Math.round(w.winSec * rate));
  // True when sample k sits inside a smooth run of three or more consecutive
  // colour steps moving along the same line (a dissolve), not a single hard
  // cut or a two-sample blend.
  const inRamp = k => {
    const min = w.rampShare * change[k];
    if (!(min > 0)) return false;
    const lin = (i, j) => i >= 0 && j < n && change[i + 1] >= min && change[j] >= min && hAcross(i, j) > w.blend * (change[i + 1] + change[j]);
    // Three consecutive steps: (k-1,k,k+1), (k,k+1,k+2), or (k-2,k-1,k).
    const mid = k >= 2 && k + 1 < n && lin(k - 2, k) && lin(k - 1, k + 1);
    const start = k >= 1 && k + 2 < n && lin(k - 1, k + 1) && lin(k, k + 2);
    const end = k >= 3 && lin(k - 3, k - 1) && lin(k - 2, k);
    return mid || start || end;
  };
  // True when sample k is inside a sustained fast burst (such as a whip pan)
  // rather than a one-sample cut spike: two adjacent neighbours move at over
  // half of sample k's own motion.
  const inBurst = k => {
    const m = rows[k].motion;
    if (!(m > 0)) return false;
    const big = j => j >= 1 && j < n && rows[j].motion > 0.5 * m;
    return (big(k - 1) && big(k + 1)) || (big(k + 1) && big(k + 2)) || (big(k - 2) && big(k - 1));
  };
  // True when a cut candidate is either side of a brief flash, strobe, black
  // dip or glitch lasting up to sameSec: on the leading edge k−1 matches a
  // frame shortly after k; on the trailing edge k matches a frame shortly
  // before k−1.
  const isFlash = k => {
    for (let j = k + 1; j < n && rows[j].t - rows[k].t <= w.sameSec + 1e-9; j++) {
      if (hasThumbs) {
        if (td[k] > 0 && diff(thumbs[k - 1], thumbs[j]) < w.flashReturn * td[k]) return true;
      } else if (change[k] > w.colourMin && hAcross(k - 1, j) < w.flashReturn * change[k]) {
        return true;
      }
    }
    for (let j = k - 2; j >= 0 && rows[k].t - rows[j].t <= w.sameSec + 1e-9; j--) {
      if (hasThumbs) {
        if (td[k] > 0 && diff(thumbs[k], thumbs[j]) < w.flashReturn * td[k]) return true;
      } else if (change[k] > w.colourMin && hAcross(j, k) < w.flashReturn * change[k]) {
        return true;
      }
    }
    return false;
  };
  for (let k = 1; k < n; k++) {
    if (whiteFade && whiteFade[k]) continue;
    const last = cuts.at(-1);
    const same = last != null && (rows[k].t - rows[last].t < w.sameSec - 1e-9 || (k - last === 1 && hAcross(k - 2, k) > w.blend * (change[k - 1] + change[k])));
    // Cut to or from black (R-82): checked before the title skip because
    // watch.mjs marks black title cards as titles and zeros their motion,
    // and checked by brightness so dim shots (hist change 0, motion under 8)
    // are caught too. A fade to black fails the spike check against the
    // brightness steps on either side.
    if (hasLum && (isBlack(rows[k]) !== isBlack(rows[k - 1]))) {
      const lo = Math.max(1, k - half, (last ?? 0) + 1), hi = Math.min(n, k + half + 1);
      const dlB = median(lumStep.slice(lo, k)), dlA = median(lumStep.slice(k + 1, hi));
      const blackCut = lumStep[k] >= w.blackJump && lumStep[k] > w.blackOver * Math.max(dlB, dlA) + w.blackPlus;
      if (blackCut && !same && !isFlash(k)) { cuts.push(k); rows[k].cut = true; continue; }
    }
    if (rows[k].title || rows[k - 1].title) continue;
    const lo = Math.max(1, k - half, (last ?? 0) + 1), hi = Math.min(n, k + half + 1);
    const cB = median(change.slice(lo, k)), cA = median(change.slice(k + 1, hi));
    const mB = median(rows.slice(lo, k).map(r => r.motion)), mA = median(rows.slice(k + 1, hi).map(r => r.motion));
    const colours = change[k] > w.colourMin && change[k] > w.colourOver * Math.max(cB, cA) + w.colourPlus && !inRamp(k);
    const picture = rows[k].motion > w.motionMin && rows[k].motion > w.motionOver * Math.max(mB, mA) + w.motionPlus && !inBurst(k);
    // Asymmetric fast-shot cut (R-82): a cut from a calm shot into a fast
    // one (or out of a fast one into a calm one) is judged against the calm
    // side's median, while still clearing fastOver times the fast side's
    // median motion and jumping on coarse thumbnails far above the fast
    // side's own step, unlike every picture on the calm side.
    let fastCut = false;
    if (hasThumbs && !picture && mB !== mA
      && rows[k].motion > w.motionMin
      && rows[k].motion > w.motionOver * Math.min(mB, mA) + w.motionPlus
      && rows[k].motion > w.fastOver * Math.max(mB, mA)
      && !inBurst(k)) {
      const tdB = median(td.slice(lo, k)), tdA = median(td.slice(k + 1, hi));
      if (mA > mB) {
        let minBefore = Infinity;
        for (let j = lo - 1; j < k; j++) minBefore = Math.min(minBefore, diff(thumbs[k], thumbs[j]));
        fastCut = td[k] > w.fastThumbMin && td[k] > w.fastThumbOver * tdA && minBefore > w.fastThumbMin;
      } else {
        let minAfter = Infinity;
        for (let j = k; j < hi; j++) minAfter = Math.min(minAfter, diff(thumbs[k - 1], thumbs[j]));
        fastCut = td[k] > w.fastThumbMin && td[k] > w.fastThumbOver * tdB && minAfter > w.fastThumbMin;
      }
    }
    if ((colours || picture || fastCut) && rows[k].motion > w.motionFloor && !same && !isFlash(k)) { cuts.push(k); rows[k].cut = true; }
  }
  return cuts;
}

/**
 * Motion per second (PLAN R-121). `motion` in stats.tsv is the change between
 * one sample and the next, so a clip watched at four samples a second reads
 * bigger numbers than the same clip at ten, and a batch whose rate followed
 * each clip's length mixed the two. design.json now says the rate it was
 * watched at, and motion times the rate: the median, 90th percentile and
 * highest, over samples that are not a cut, inside a dissolve or a title card
 * (as everything else that reads motion leaves them out). This is per second
 * only to first order: change over a quarter of a second is less than two and
 * a half times the change over a tenth when the motion turns inside it (shape()
 * in watch.mjs measured a peak 7.4 times the median at ten and 5.3 at four), so
 * the batch now also watches every clip at one rate (watchbatch.mjs, BATCH_RATE).
 */
export function motionPerSec(rows, rate) {
  const v = rows.filter((r, k) => k > 0 && !r.cut && !r.fade && !r.title).map(r => r.motion * rate).sort((a, b) => a - b);
  if (!v.length) return null;
  const q = p => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const r2 = x => Math.round(x * 100) / 100;
  return { median: r2(q(0.5)), p90: r2(q(0.9)), max: r2(v.at(-1)) };
}
