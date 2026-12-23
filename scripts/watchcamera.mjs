/**
 * Camera moves (PLAN R-9): what the camera does in each shot. Static, a pan
 * (left or right), a tilt (up or down), a push in or a pull out, a roll, a
 * handheld shake, and when a move starts and stops inside a shot. Beside
 * watch.mjs, which hands it the half-size luminance samples the physics read
 * keeps (scripts/watchphysics.mjs) and, once the cuts are timed, the shot
 * list (scripts/watchshots.mjs).
 *
 * Who asked: the owner wanted narrative footage read the way editors and
 * film scholars read it, and the camera's moves are half of what a shot
 * list in a script supervisor's notes says about a shot (the other half is
 * its scale, PLAN R-11). Cutting, Brunick, DeLong, Iricinschi and Candan
 * (2011, 160 Hollywood films) counted the shots whose camera moves: 16% in
 * 1959, 6% in 1999 (docs/narrative.md). Short-video practice cuts or moves
 * every few seconds to reset attention, and a push in is the move it names
 * most. So the read says, shot by shot, which move, how fast and for how
 * long, and over the whole clip what share of shots and of the runtime moves.
 *
 * How. Every pair of neighbouring samples inside a shot (none across a cut,
 * a title or a freeze) gets the block vectors of the physics read's flow
 * field (flowField: 8-pixel blocks at half size, coarse to fine, each block
 * kept to what its own texture can see), and those vectors get one fit of
 * the motion a camera makes of a still scene seen from far enough away:
 *
 *     u = tx + s·X − r·Y,   v = ty + r·X + s·Y
 *
 * about the frame's centre (X, Y), in % of the width a second. (tx, ty) is
 * the picture sliding (a pan or a tilt, or a truck or a crane: from one
 * viewpoint the two look the same, so the words say pan and tilt); s is the
 * picture growing (a zoom or a dolly, which only parallax tells apart, so
 * the words say push in and pull out); r is the picture turning (a roll).
 * This is the four-parameter similarity model, the affine fit of the
 * physics read with its shear left out: a camera does not shear a picture,
 * and a fit that is let shear takes up some of a subject's own motion. The
 * fit is iteratively reweighted (Tukey's biweight on the residual, its
 * scale 1.4826 times the median residual, the same weights as the physics
 * read's camera estimate) from the median vector, so an actor crossing a
 * still background is left out of the camera's motion while the background
 * is most of the frame. Where the subject fills the frame and moves, the
 * camera read follows the subject: what any reading of global motion does,
 * and the words call it the picture's motion, not the camera's proof.
 *
 * The signs, so the words say what the camera did and not the picture:
 * image x runs right and y runs down, so the picture sliding left (tx < 0)
 * is the camera panning right, sliding down (ty > 0) is the camera tilting
 * up, growing (s > 0) is pushing in, and turning clockwise on screen
 * (r > 0) is the camera rolling anticlockwise.
 *
 * Moves. Each pair's four numbers are averaged over a window of about a second
 * (SMOOTH_S) so the codec's grain and a hand's wander do not flip a pair
 * between moving and still (at half a second the made hand read as a pan
 * left and a tilt up), then held to the bars: a slide of
 * PAN_MIN % of the width a second (the frame crossed in under 50 s), a
 * growth of ZOOM_MIN a second, a turn of ROLL_MIN degrees a second. A pair
 * over a bar carries that move; over none it is still. Runs shorter than
 * MIN_RUN_S are given to their longer neighbour, and the shot's parts are
 * the runs left: "still, then pan left, then still" is a camera that waits,
 * moves and stops, with the times of each.
 *
 * Shake. A handheld camera wanders around the path it means to take. The
 * pairs' slides add up to the picture's path through the shot (in % of the
 * width); the path less its own running median over SHAKE_WIN_S is the
 * wander, and its RMS is the shake. A median and not a mean: a pan that
 * starts and stops has two corners, a moving average cuts them, and a made
 * still-pan-still shot read 0.44% of the width that way, handheld, from its
 * corners alone (runMedian). On the made clips a tripod, a steady pan, a
 * push and a roll read under 0.01% of the width, a hand aimed still about
 * 0.5 to 0.7, a hand-held pan 0.4; the bar, SHAKE_MIN, is 0.25. Over
 * SHAKE_MIN the shot is handheld, whatever else it does.
 *
 * Whip pans (a pan so fast the picture smears, often across a cut) are not
 * read here: a smeared pair has no blocks to match, so it reads as a pair
 * not read. They are PLAN R-10's, from the cut finder's thumbnails.
 */

import { flowField } from './watchphysics.mjs';
import { esc } from './watchreport.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The read's bars, adjustable through the config's `weights.camera`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150). The exported names
 * are the defaults, the package's API; the read uses the weights in force.
 * LAG_S (how far apart a pair's two frames are) and MAX_PAIRS (a speed cap)
 * are how the track is taken, not bars, so they stay constants.
 */
export const cameraWeights = defineWeights('camera', {
  panMin: 2, zoomMin: 0.02, rollMin: 2, shakeMin: 0.25,
  smoothSec: 1, minRunSec: 0.75, shakeWinSec: 1, residMax: 0.6, readMin: 0.5,
  squeezeMin: 0.2, squeezeOff: 0.6, squeezeShare: 0.6,
  // Non-camera source checks (PLAN R-48, R-174). Each pair measures how far
  // the similarity fit is backed by the frame's border/background against one
  // connected interior region, plus flat synthetic ground, exact pixel
  // stillness, fixed edge bars, wipe fronts and small sharp still HUD boxes.
  borderRing: 2,           // blocks inward from the outer valid ring counted as border on wide sides
  fitTolPct: 0.35,         // residual allowance as a share of predicted speed for an inlier block
  fitTolFloor: 0.8,        // minimum residual allowance (% of width/s) for an inlier block
  stillSpeedMax: 0.4,      // % of width/s below which a block is treated as still
  stillPredMin: 1.0,       // minimum predicted speed (% of width/s) before a still border block argues against the fit
  bgStillMin: 0.45,        // share of predicted-moving border blocks sitting still that marks subject motion
  bgAgreeMin: 0.40,        // below this agreeing share on predicted-moving border blocks, fit misses the background
  subjectPairShare: 0.40,  // share of moving pairs failing background support to call the shot subject motion
  inlierCompMin: 0.70,     // share of moving inliers in one 8-connected region when border moves otherwise
  flatGradMax: 0,          // floor |gx|+|gy| grey levels for flat synthetic ground (raised from pair's still-part noise)
  flatGroundMin: 0.70,     // share of interior pixels flat to treat the ground as synthetic (cards, feeds)
  exactDiffMax: 2,         // floor pixel |B-A| grey levels for unchanged / exact-still pixels (raised from still-part noise)
  exactStillFrac: 0.97,    // share of interior pixels unchanged to call a pair a pause of exact stillness
  codecDiffCap: 6,         // upper bound on measured still-part codec noise floor (H.264 crf 30 pause p95 is 3)
  quietRowFrac: 0.90,      // share of pixels in a row within codecDiffCap to count it as quiet for noise estimation
  quietRowZero: 0.65,      // share of strictly unchanged pixels in a quiet row (keeps panning caption rows out; crf 30 pause is 0.70)
  localPauseStillFrac: 0.70, // unchanged share to count a pause while one small video plays inside a feed
  localPauseBoxMax: 0.35,  // max area share of the changing patch's bounding box for a local pause
  scrollAxisRatio: 0.15,   // off-axis / on-axis speed ratio allowed for a strict vertical or horizontal scroll
  scrollRigidMin: 0.75,    // share of moving blocks matching the median axis-aligned scroll vector
  scrollProfileInlier: 0.70, // share of moving pixels matching a whole-row/col scroll shift (leaves room for an embedded video)
  scrollProfileErrMax: 0.30, // max shifted / zero-shift mean pixel error ratio for a profile scroll (encoded flicks: 0.002-0.12)
  scrollPairShare: 0.60,   // share of moving pairs strictly axis-aligned rigid to call a scrolling screen
  barDiffMax: 1.5,         // floor mean pixel |B-A| grey levels allowed in a fixed header/footer/side bar
  barRowSpan: 0.80,        // share of a row's width (or col's height) still for a fixed bar (leaves watermarks/captions out)
  barMinShare: 0.04,       // minimum bar thickness as a fraction of frame height (or width)
  barMaxShare: 0.35,       // maximum bar thickness as a fraction of frame height (or width)
  barEdgeMin: 0.02,        // minimum sharp edge pixel share so an empty black or sky margin is not a fixed bar
  barBleedFrac: 0.015,     // seam pad past a fixed bar (share of side, min 2 px) so bar border/ringing is not a HUD widget
  wipeChangeMin: 0.02,     // minimum share of pixels changing during a wipe (a thin solid edge changes only a few percent)
  wipeChangeMax: 0.60,     // maximum share of pixels changing during a wipe (above this the whole frame moves)
  wipeStillFrac: 0.90,     // share of textured pixels in a row/col unchanged to call it an exact-still side of a wipe
  wipeMoveFrac: 0.50,      // below this unchanged share, a row/col belongs to the moving side of a wipe
  wipeSideMin: 0.12,       // minimum share of frame columns/rows on the exact-still side of a wipe
  gfxTextEdgeMin: 0.08,    // minimum sharp edge share inside changing pixels for growing text on a card
  gfxPairShare: 0.35,      // share of moving pairs showing wipe or growing-text cues to call graphics moving
  hudMinBoxes: 2,          // distinct small sharp still regions (excluding captions/marks) to flag a game HUD
  hudMaxBoxShare: 0.12,    // maximum area fraction of one HUD widget
  hudEdgeMin: 0.08,        // minimum sharp edge pixel share inside a HUD widget
  hudStillFrac: 0.85,      // share of moving pairs where a bar or HUD widget must stay unchanged
  hudMoveMin: 0.45,        // minimum average changing pixel share across moving pairs before checking for a HUD
  hudTrust: 0.40,          // lowered trust when a HUD sits over a moving view ("may be a game's view")
}, 'camera moves: pan, tilt, push, roll, handheld and non-camera sources (watchcamera.mjs)');
const CW = cameraWeights.defaults;
export const PAN_MIN = CW.panMin;          // % of the width a second
export const ZOOM_MIN = CW.zoomMin;      // picture growth a second (2% larger)
export const ROLL_MIN = CW.rollMin;         // degrees a second
export const SHAKE_MIN = CW.shakeMin;     // RMS wander, % of the width
export const SMOOTH_S = CW.smoothSec;
export const LAG_S = 0.25;
export const MIN_RUN_S = CW.minRunSec;
export const SHAKE_WIN_S = CW.shakeWinSec;
export const MAX_PAIRS = 6000;     // past this, two-second runs spread evenly

const DEG = Math.PI / 180;

/** Solve a small linear system by Gaussian elimination with pivoting. */
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/**
 * The camera's similarity fit to block vectors `vs` ({x, y, u, w}: positions
 * about the frame's centre in % of the width, velocities in % of the width a
 * second). Returns { tx, ty, s, r, share, n } or null under six vectors.
 */
export function similarityFit(vs) {
  const n = vs.length;
  if (n < 6) return null;
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  let p = [med(vs.map(v => v.u)), med(vs.map(v => v.w)), 0, 0];
  const pred = (v, q) => [q[0] + q[2] * v.x - q[3] * v.y, q[1] + q[3] * v.x + q[2] * v.y];
  const resid = (v, q) => { const [pu, pv] = pred(v, q); return Math.hypot(v.u - pu, v.w - pv); };
  for (let it = 0; it < 8; it++) {
    const res = vs.map(v => resid(v, p));
    const c = 4.685 * Math.max(0.05, 1.4826 * med(res));
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
    let ws = 0;
    vs.forEach((v, i) => {
      const w = res[i] < c ? (1 - (res[i] / c) ** 2) ** 2 : 0;
      if (!w) return;
      ws += w;
      // Two rows per vector: u = [1 0 x −y]·p, v = [0 1 y x]·p.
      for (const [row, y] of [[[1, 0, v.x, -v.y], v.u], [[0, 1, v.y, v.x], v.w]]) {
        for (let i2 = 0; i2 < 4; i2++) { b[i2] += w * row[i2] * y; for (let j = 0; j < 4; j++) A[i2][j] += w * row[i2] * row[j]; }
      }
    });
    if (ws < 3) break;
    const q = solve(A, b);
    if (!q) break;
    p = q;
  }
  let tot = 0, rem = 0;
  for (const v of vs) { const [pu, pv] = pred(v, p); tot += v.u * v.u + v.w * v.w; rem += (v.u - pu) ** 2 + (v.w - pv) ** 2; }
  return { tx: p[0], ty: p[1], s: p[2], r: p[3], share: tot > 0 ? Math.max(0, 1 - rem / tot) : null, n };
}

/** Dilate a binary image separately by rx horizontally and ry vertically. */
function dilateXY(src, w, h, rx, ry) {
  const n = w * h, tmp = new Uint8Array(n), out = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const off = y * w;
    let last = -rx - 1;
    for (let x = 0; x < w; x++) { if (src[off + x]) last = x; if (x - last <= rx) tmp[off + x] = 1; }
    last = w + rx;
    for (let x = w - 1; x >= 0; x--) { if (src[off + x]) last = x; if (last - x <= rx) tmp[off + x] = 1; }
  }
  for (let x = 0; x < w; x++) {
    let last = -ry - 1;
    for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= ry) out[y * w + x] = 1; }
    last = h + ry;
    for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= ry) out[y * w + x] = 1; }
  }
  return out;
}

/**
 * Largest 8-connected component share among moving inlier blocks. Used to
 * tell one connected moving subject from a camera move (or turbulent liquid)
 * that matches blocks spread across the frame.
 */
function largestCompShare(nodes) {
  const n = nodes.length;
  if (!n) return 0;
  const by = new Map();
  for (let idx = 0; idx < n; idx++) by.set(nodes[idx].j * 4096 + nodes[idx].i, idx);
  const seen = new Uint8Array(n);
  let best = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const stack = [s]; seen[s] = 1;
    let cnt = 0;
    while (stack.length) {
      const u = stack.pop(); cnt++;
      const { i, j } = nodes[u];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const v = by.get((j + dj) * 4096 + (i + di));
        if (v != null && !seen[v]) { seen[v] = 1; stack.push(v); }
      }
    }
    if (cnt > best) best = cnt;
  }
  return best / n;
}

/**
 * Check a 1D array of line states (still=1, moving=-1, flat/neutral=0) for a
 * wipe front: a substantial exact-still side and a moving side separated by a
 * single boundary (1 or 2 flips across the frame). Why textured lines only:
 * on a real pan over a low-texture sky, the sky rows are flat (0), not
 * exact-still texture (1), so a sky never looks like a wipe.
 */
function hasWipeFront(states, C) {
  const total = states.length;
  if (total < 6) return false;
  // Count runs of still (1) and moving (-1), ignoring isolated 1-2 line
  // specks (such as the trailing 1-px edge of a solid wipe bar) so they do
  // not turn a single wipe boundary into two flips.
  const runs = [];
  for (let i = 0; i < total;) {
    const s = states[i];
    if (s === 0) { i++; continue; }
    let j = i;
    while (j < total && states[j] === s) j++;
    const len = j - i;
    if (len >= 2) {
      if (runs.length && runs[runs.length - 1].s === s) runs[runs.length - 1].len += len;
      else runs.push({ s, len });
    }
    i = j;
  }
  let stillN = 0, moveN = 0;
  for (const r of runs) { if (r.s === 1) stillN += r.len; else moveN += r.len; }
  // Exactly two alternating runs (still|moving or moving|still) separates a
  // wipe sweeping from one edge across a static scene from a subject sitting
  // in the middle (still|moving|still, three runs).
  return runs.length === 2 && stillN >= Math.max(3, C.wipeSideMin * total) && moveN >= 2;
}

/**
 * Estimate a pair's own still-part codec noise from quiet interior rows (rows
 * where at least `quietRowFrac` of pixels changed by at most `codecDiffCap`).
 * Why: on a moving camera shot (pan, tilt, push), almost no rows are quiet so
 * the noise estimate stays 0 and nothing is loosened. On a pause or a screen
 * with a fixed header/footer under lossy encoding (e.g. H.264 crf 23–30), the
 * quiet rows carry the encoder's own 1–3 grey-level quantization floor, which
 * lets exact-stillness, flat-ground and fixed-bar checks scale to the codec
 * instead of breaking on uncompressed-only thresholds of 0 or 2.
 */
function measureStillNoise(A, B, C) {
  const hw = A.w, hh = A.h, intW = hw - 2;
  const needQuiet = Math.max(3, Math.floor(hh * C.barMinShare));
  const quiet = [];
  let quietRows = 0;
  for (let y = 1; y < hh - 1; y++) {
    const off = y * hw;
    let ok = 0, zero = 0;
    const rd = [];
    for (let x = 1; x < hw - 1; x++) {
      const df = Math.abs(B.d[off + x] - A.d[off + x]);
      if (df <= C.codecDiffCap) ok++;
      if (df === 0) zero++;
      rd.push(df);
    }
    // Require a genuinely still row (most pixels strictly unchanged and p95
    // within codecDiffCap) so a panning row partially covered by a static
    // caption or bar does not inflate the noise estimate.
    if (ok / intW >= C.quietRowFrac && zero / intW >= C.quietRowZero) {
      rd.sort((a, b) => a - b);
      if (rd[Math.min(rd.length - 1, Math.floor(rd.length * 0.95))] <= C.codecDiffCap) {
        quietRows++;
        for (let i = 0; i < rd.length; i += 2) quiet.push(rd[i]);
      }
    }
  }
  if (quietRows < needQuiet || !quiet.length) return 0;
  quiet.sort((a, b) => a - b);
  return Math.min(C.codecDiffCap, quiet[Math.min(quiet.length - 1, Math.floor(quiet.length * 0.95))]);
}

/**
 * Find the largest contiguous moving band inside a 1D array of fixed-line
 * flags (excluding outer edge bars and a small seam pad). Used to restrict
 * whole-row / whole-column scroll matching to the moving feed or carousel
 * strip between fixed bars.
 */
function movingSpan(fixed, len, pad) {
  let lo = 1, hi = len - 1;
  while (lo < hi && fixed[lo]) lo++;
  while (hi > lo && fixed[hi - 1]) hi--;
  if (lo > 1) lo = Math.min(hi, lo + pad);
  if (hi < len - 1) hi = Math.max(lo, hi - pad);
  return [lo, hi];
}

/**
 * Measure a rigid axis-aligned scroll shift along one axis (`'v'` or `'h'`)
 * inside the rectangle `[x0, x1) × [y0, y1)` using 1D whole-row (or
 * whole-column) profiles to shortlist candidate shifts, then verifying the top
 * candidates on the actual 2D pixels inside the rectangle.
 *
 * Why both stages:
 *   1. Fast flicks on phone feeds easily move 30+ half-size pixels in 0.25 s,
 *      exceeding flowField's ±24 coarse search window; 1D profiles scan up to
 *      45% of the active span cheaply in a few milliseconds.
 *   2. Repeated card layouts at one pitch fool local 8×8 block matching by a
 *      full period (producing fake roll, zoom and pan). Matching whole rows
 *      against 2D interior pixels breaks periodic ties using the unique image
 *      content inside every card, and prefers the smallest shift on a tie.
 */
function profileScrollAxis(A, B, axis, x0, x1, y0, y1, dt, stillDiff, C) {
  const hw = A.w, bw = x1 - x0, bh = y1 - y0;
  const span = axis === 'v' ? bh : bw, cross = axis === 'v' ? bw : bh;
  if (span < 24 || cross < 24) return null;
  const stepC = cross > 120 ? 2 : 1;
  const makeProf = img => {
    const m = new Float32Array(span), sd = new Float32Array(span), gr = new Float32Array(span);
    for (let i = 0; i < span; i++) {
      let s = 0, s2 = 0, g = 0, cnt = 0;
      for (let j = 0; j < cross; j += stepC) {
        const x = axis === 'v' ? x0 + j : x0 + i;
        const y = axis === 'v' ? y0 + i : y0 + j;
        const p = y * hw + x, v = img.d[p];
        s += v; s2 += v * v;
        if (j > 0 && j + 1 < cross) {
          g += axis === 'v' ? Math.abs(img.d[p + 1] - img.d[p - 1]) : Math.abs(img.d[p + hw] - img.d[p - hw]);
        }
        cnt++;
      }
      const mu = s / cnt;
      m[i] = mu; sd[i] = Math.sqrt(Math.max(0, s2 / cnt - mu * mu)); gr[i] = g / cnt;
    }
    return { m, sd, gr };
  };
  const pa = makeProf(A), pb = makeProf(B);
  const maxS = Math.min(Math.floor(span * 0.45), Math.floor((axis === 'v' ? A.h : hw) * 0.45));
  const minOv = Math.max(20, Math.floor(span * 0.45));
  const scores = [];
  for (let sh = -maxS; sh <= maxS; sh++) {
    if (Math.abs(sh) < 1) continue;
    const lo = Math.max(0, -sh), hi = Math.min(span, span - sh);
    if (hi - lo < minOv) continue;
    let d = 0;
    for (let i = lo; i < hi; i++) {
      d += Math.abs(pa.m[i] - pb.m[i + sh]) + Math.abs(pa.sd[i] - pb.sd[i + sh]) + 0.5 * Math.abs(pa.gr[i] - pb.gr[i + sh]);
    }
    scores.push({ sh, sc: d / (hi - lo) });
  }
  if (!scores.length) return null;
  // Pick up to 6 distinct local minima (spaced >= 3 px apart) so periodic
  // card layouts cannot hide the true shift behind a slightly closer alias.
  const cands = [];
  const bySc = [...scores].sort((a, b) => a.sc - b.sc);
  for (const c of bySc) {
    if (cands.every(k => Math.abs(k.sh - c.sh) >= 3)) cands.push(c);
    if (cands.length >= 6) break;
  }
  const verify = shF => {
    const lo = Math.max(0, Math.ceil(-shF)), hi = Math.min(span, Math.floor(span - shF));
    if (hi - lo < minOv) return null;
    const stepI = hi - lo > 120 ? 2 : 1;
    const baseTol = Math.max(6, stillDiff * 2);
    let errS = 0, errZ = 0, tot = 0, mvCnt = 0, mvIn = 0;
    const i0 = Math.floor(shF), frac = shF - i0;
    for (let i = lo; i < hi; i += stepI) {
      for (let j = 0; j < cross; j += stepC) {
        const x = axis === 'v' ? x0 + j : x0 + i;
        const y = axis === 'v' ? y0 + i : y0 + j;
        const p = y * hw + x, a = A.d[p], b0 = B.d[p];
        const xs = axis === 'v' ? x : x + i0, ys = axis === 'v' ? y + i0 : y;
        const ps = ys * hw + xs;
        const bs = frac === 0 ? B.d[ps] : B.d[ps] * (1 - frac) + B.d[ps + (axis === 'v' ? hw : 1)] * frac;
        const d0 = Math.abs(b0 - a), ds = Math.abs(bs - a);
        const gx = Math.abs(A.d[p + 1] - A.d[p - 1]), gy = Math.abs(A.d[p + hw] - A.d[p - hw]);
        const tol = baseTol + 0.25 * (gx + gy);
        errS += ds; errZ += d0; tot++;
        if (d0 > baseTol) { mvCnt++; if (ds <= tol) mvIn++; }
      }
    }
    if (!tot || mvCnt < Math.max(20, tot * 0.05) || errZ <= 1e-6) return null;
    return { sh: shF, errS: errS / tot, errZ: errZ / tot, errRatio: errS / errZ, inlierFrac: mvIn / mvCnt };
  };
  let best = null;
  for (const c of cands) {
    for (const delta of [-0.5, 0, 0.5]) {
      const shF = c.sh + delta;
      if (Math.abs(shF) < 0.5) continue;
      const v = verify(shF);
      if (!v) continue;
      if (!best || v.errS < best.errS * 0.95 || (v.errS <= best.errS * 1.05 && Math.abs(v.sh) < Math.abs(best.sh))) best = v;
    }
  }
  if (!best) return null;
  const speedPct = (Math.abs(best.sh) * (100 / hw)) / Math.max(1e-6, dt);
  const ok = speedPct >= C.panMin && best.inlierFrac >= C.scrollProfileInlier && best.errRatio <= C.scrollProfileErrMax;
  return { axis, shift: best.sh, speedPct, errRatio: best.errRatio, inlierFrac: best.inlierFrac, ok };
}

/**
 * Check a pair for a whole-frame rigid axis-aligned scroll between any fixed
 * rows/columns. Tests vertical scrolling in the moving vertical band and
 * horizontal scrolling in the largest contiguous non-fixed horizontal strip
 * (so a horizontal carousel inside a page with a fixed header/footer is also
 * measured cleanly without the header dragging down the shift score).
 */
function profileScroll(A, B, fixedRow, fixedCol, dt, stillDiff, C) {
  const hw = A.w, hh = A.h, pad = Math.max(2, Math.round(Math.min(hw, hh) * C.barBleedFrac));
  const [y0, y1] = movingSpan(fixedRow, hh, pad);
  const [x0, x1] = movingSpan(fixedCol, hw, pad);
  const v = profileScrollAxis(A, B, 'v', x0, x1, y0, y1, dt, stillDiff, C);
  // For horizontal scrolling, also try the largest contiguous band of moving
  // rows so a horizontal carousel sitting below a header and above static page
  // rows is tested on its own strip.
  let hx0 = x0, hx1 = x1, hy0 = y0, hy1 = y1;
  let bestLen = 0, runStart = -1;
  for (let y = 1; y < hh - 1; y++) {
    if (!fixedRow[y]) { if (runStart < 0) runStart = y; }
    else if (runStart >= 0) { if (y - runStart > bestLen) { bestLen = y - runStart; hy0 = runStart; hy1 = y; } runStart = -1; }
  }
  if (runStart >= 0 && hh - 1 - runStart > bestLen) { bestLen = hh - 1 - runStart; hy0 = runStart; hy1 = hh - 1; }
  if (bestLen >= Math.max(24, Math.floor(hh * 0.20))) {
    hy0 = Math.min(hy1, hy0 + (hy0 > 1 ? pad : 0));
    hy1 = Math.max(hy0, hy1 - (hy1 < hh - 1 ? pad : 0));
  } else { hy0 = y0; hy1 = y1; }
  const h = profileScrollAxis(A, B, 'h', hx0, hx1, hy0, hy1, dt, stillDiff, C);
  const okV = v?.ok ? v : null, okH = h?.ok ? h : null;
  if (okV && okH) return okV.errRatio <= okH.errRatio ? okV : okH;
  return okV ?? okH ?? null;
}

/**
 * Per-pair non-camera diagnostics read directly from the half-size luminance
 * pair (A, B) and its block vectors `bvs` ({ i, j, x, y, u, w }). Runs inside
 * cameraTrack while the pixel buffers are still live (watch.mjs frees them
 * immediately after cameraTrack returns).
 */
function pairDiagnostics(A, B, bvs, nx, ny, fit, dt, C) {
  const hw = A.w, hh = A.h, intW = hw - 2, intH = hh - 2, intN = Math.max(1, intW * intH);
  // Measure this pair's own still-part codec noise so flat-ground, stillness
  // and fixed-bar checks tolerate H.264 quantization without loosening real
  // moving camera shots (which have no quiet rows and keep noise = 0).
  const stillNoise = measureStillNoise(A, B, C);
  const stillDiff = Math.max(C.exactDiffMax, Math.min(C.codecDiffCap, stillNoise > 0 ? stillNoise + 1 : C.exactDiffMax));
  const flatGrad = Math.max(C.flatGradMax, Math.min(C.codecDiffCap, stillNoise > 0 ? stillNoise + 1 : C.flatGradMax));
  const barDiff = Math.max(C.barDiffMax, Math.min(C.codecDiffCap, stillNoise > 0 ? stillNoise + 0.5 : C.barDiffMax));

  const rowStill = new Int32Array(hh), rowEdge = new Int32Array(hh);
  const rowTex = new Int32Array(hh), rowTexStill = new Int32Array(hh), rowMove = new Int32Array(hh);
  const colStill = new Int32Array(hw), colEdge = new Int32Array(hw);
  const colTex = new Int32Array(hw), colTexStill = new Int32Array(hw), colMove = new Int32Array(hw);
  const diagLen = intW + intH;
  const d1Tex = new Int32Array(diagLen), d1TexStill = new Int32Array(diagLen), d1Move = new Int32Array(diagLen), d1N = new Int32Array(diagLen);
  const d2Tex = new Int32Array(diagLen), d2TexStill = new Int32Array(diagLen), d2Move = new Int32Array(diagLen), d2N = new Int32Array(diagLen);
  let flatCnt = 0, stillCnt = 0, texCnt = 0, texStillCnt = 0, changeCnt = 0;
  let movingCnt = 0, movingSharpCnt = 0, textRows = 0;
  let chgX0 = hw, chgY0 = hh, chgX1 = 0, chgY1 = 0;
  const bandH = Math.max(3, Math.floor(hh * 0.15)), bandW = Math.max(3, Math.floor(hw * 0.15));
  let topFlat = 0, topN = 0, botFlat = 0, botN = 0, leftFlat = 0, leftN = 0, rightFlat = 0, rightN = 0;
  const rowStep = hh >= 60 ? 2 : 1;
  // Exact-still & sharp-edge bits feed the per-shot fixed-bar / HUD accumulator.
  const exactMask = new Uint8Array(hw * hh), edgeMask = new Uint8Array(hw * hh);
  for (let y = 1; y < hh - 1; y++) {
    let crossings = 0, lastX = -10;
    const off = y * hw;
    for (let x = 1; x < hw - 1; x++) {
      const p = off + x;
      const gx = Math.abs(A.d[p + 1] - A.d[p - 1]);
      const gy = Math.abs(A.d[p + hw] - A.d[p - hw]);
      const grad = gx + gy;
      const diff = Math.abs(B.d[p] - A.d[p]);
      const isFlat = grad <= flatGrad;
      const isStill = diff <= stillDiff;
      const isTex = grad >= 6;
      const isEdge = grad >= 16;
      const isSharp = grad >= 24;
      const isChange = diff > 10;
      const d1 = (x - 1) + (y - 1), d2 = (x - 1) - (y - 1) + intH;
      d1N[d1]++; d2N[d2]++;
      if (isFlat) flatCnt++;
      if (isStill) { stillCnt++; exactMask[p] = 1; rowStill[y]++; colStill[x]++; }
      if (isTex) {
        texCnt++; rowTex[y]++; colTex[x]++; d1Tex[d1]++; d2Tex[d2]++;
        if (isStill) { texStillCnt++; rowTexStill[y]++; colTexStill[x]++; d1TexStill[d1]++; d2TexStill[d2]++; }
      }
      if (isEdge) { edgeMask[p] = 1; rowEdge[y]++; colEdge[x]++; }
      if (isChange) {
        changeCnt++; rowMove[y]++; colMove[x]++; d1Move[d1]++; d2Move[d2]++;
        if (x < chgX0) chgX0 = x; if (x > chgX1) chgX1 = x;
        if (y < chgY0) chgY0 = y; if (y > chgY1) chgY1 = y;
      }
      if (diff > 6) { movingCnt++; if (isSharp) movingSharpCnt++; }
      if (y <= bandH) { topN++; if (isFlat) topFlat++; }
      if (y >= hh - 1 - bandH) { botN++; if (isFlat) botFlat++; }
      if (x <= bandW) { leftN++; if (isFlat) leftFlat++; }
      if (x >= hw - 1 - bandW) { rightN++; if (isFlat) rightFlat++; }
      if (y % rowStep === 1 && gx >= 30 && x - lastX >= 2) { crossings++; lastX = x; }
    }
    if (crossings >= 4) textRows++;
  }
  const flatGround = flatCnt / intN;
  const exactStillFrac = stillCnt / intN;
  const exactStill = exactStillFrac >= C.exactStillFrac;
  const chgBoxArea = changeCnt > 0 ? ((chgX1 - chgX0 + 1) * (chgY1 - chgY0 + 1)) / intN : 0;
  // A pause in a feed where one small video plays in place leaves most of the
  // screen unchanged while the changing pixels stay inside one small box.
  const localPause = !exactStill && changeCnt > 0 && exactStillFrac >= C.localPauseStillFrac && chgBoxArea <= C.localPauseBoxMax;
  const texStillShare = texCnt ? texStillCnt / texCnt : 0;
  const changeShare = changeCnt / intN;
  const movingSharpShare = movingCnt ? movingSharpCnt / movingCnt : 0;
  const flatTopBot = topN && botN && topFlat / topN >= 0.85 && botFlat / botN >= 0.85;
  const flatLeftRight = leftN && rightN && leftFlat / leftN >= 0.85 && rightFlat / rightN >= 0.85;

  // Row/col flags for fixed edge bars (requires barRowSpan across the ENTIRE
  // row width or col height so corner watermarks and centred captions never
  // qualify as fixed bars) and 1D line states for wipe fronts. A wipe's moving
  // front spans most of a column or row (mv >= 0.55), unlike a crossing disc
  // or a slow push in whose edge only touches a fraction of a line.
  const fixedRow = new Uint8Array(hh), fixedCol = new Uint8Array(hw);
  const colStates = new Int8Array(intW), rowStates = new Int8Array(intH);
  for (let y = 1; y < hh - 1; y++) {
    const tc = rowTex[y], mv = rowMove[y] / intW;
    rowStates[y - 1] = tc >= Math.max(4, intW * 0.08) && rowTexStill[y] / tc >= C.wipeStillFrac && mv < 0.05 ? 1 : (mv >= 0.55 ? -1 : 0);
    if (rowStill[y] / intW < C.barRowSpan) continue;
    let ds = 0; const off = y * hw;
    for (let x = 1; x < hw - 1; x++) ds += Math.abs(B.d[off + x] - A.d[off + x]);
    fixedRow[y] = ds / intW <= barDiff ? 1 : 0;
  }
  for (let x = 1; x < hw - 1; x++) {
    const tc = colTex[x], mv = colMove[x] / intH;
    colStates[x - 1] = tc >= Math.max(4, intH * 0.08) && colTexStill[x] / tc >= C.wipeStillFrac && mv < 0.05 ? 1 : (mv >= 0.55 ? -1 : 0);
    if (colStill[x] / intH < C.barRowSpan) continue;
    let ds = 0;
    for (let y = 1; y < hh - 1; y++) ds += Math.abs(B.d[y * hw + x] - A.d[y * hw + x]);
    fixedCol[x] = ds / intH <= barDiff ? 1 : 0;
  }
  // Diagonal line states (reusing hasWipeFront) so diagonal wipes over static
  // scenes are caught cleanly without a second boundary rule.
  const minDiag = Math.max(12, Math.floor(Math.min(intW, intH) * 0.25));
  const d1States = new Int8Array(diagLen), d2States = new Int8Array(diagLen);
  for (let i = 0; i < diagLen; i++) {
    if (d1N[i] >= minDiag) {
      const tc = d1Tex[i], mv = d1Move[i] / d1N[i];
      d1States[i] = tc >= Math.max(4, d1N[i] * 0.08) && d1TexStill[i] / tc >= C.wipeStillFrac && mv < 0.05 ? 1 : (mv >= 0.55 ? -1 : 0);
    }
    if (d2N[i] >= minDiag) {
      const tc = d2Tex[i], mv = d2Move[i] / d2N[i];
      d2States[i] = tc >= Math.max(4, d2N[i] * 0.08) && d2TexStill[i] / tc >= C.wipeStillFrac && mv < 0.05 ? 1 : (mv >= 0.55 ? -1 : 0);
    }
  }

  // Strict axis-aligned piecewise-rigid translation: first from moving blocks
  // only (zero-velocity fixed header/footer blocks cannot pull the scroll axis
  // or corrupt it into a fake push in or roll), then confirmed/rescued by
  // whole-row / whole-column profile matching between the fixed bars (which
  // handles fast flicks beyond flowField's ±24 px limit and periodic card
  // layouts that alias individual 8×8 blocks by one card pitch).
  const mv = bvs.filter(v => Math.hypot(v.u, v.w) >= Math.max(1.2, C.stillSpeedMax));
  let scrollAxis = null, scrollRigid = 0;
  if (mv.length >= 6) {
    const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
    const mu = med(mv.map(v => v.u)), mw = med(mv.map(v => v.w)), mspd = Math.hypot(mu, mw);
    if (Math.abs(mw) >= C.panMin && Math.abs(mu) <= Math.max(0.5, C.scrollAxisRatio * Math.abs(mw))) scrollAxis = 'v';
    else if (Math.abs(mu) >= C.panMin && Math.abs(mw) <= Math.max(0.5, C.scrollAxisRatio * Math.abs(mu))) scrollAxis = 'h';
    if (scrollAxis) {
      const tol = Math.max(C.fitTolFloor, C.fitTolPct * mspd);
      scrollRigid = mv.filter(v => Math.hypot(v.u - mu, v.w - mw) <= tol).length / mv.length;
    }
  }
  const scrollProf = !exactStill && changeShare >= 0.02
    ? profileScroll(A, B, fixedRow, fixedCol, dt, stillDiff, C)
    : null;
  const scrollStrict = (scrollAxis != null && scrollRigid >= C.scrollRigidMin) || !!scrollProf?.ok;
  if (scrollProf?.ok) { scrollAxis = scrollProf.axis; scrollRigid = Math.max(scrollRigid, scrollProf.inlierFrac); }

  // Border/background support for the similarity fit vs one connected moving
  // region. Flat border blocks (like a low-texture sky) are absent from `bvs`
  // and never count against the fit; only textured border blocks that sit
  // still or disagree with the fit do.
  const fitMoving = fit != null && (Math.abs(fit.tx) >= C.panMin || Math.abs(fit.ty) >= C.panMin || Math.abs(fit.s) >= C.zoomMin || Math.abs(fit.r) >= C.rollMin * DEG);
  let bgN = 0, bgAgree = null, bgStill = null, inlierCompShare = 0, bgPairFail = false, bgSides = 0;
  if (fit && bvs.length) {
    // Skip flat-black letterbox/pillarbox seams (and the block row straddling
    // them) so a camera shot passed without autocrop does not mistake the
    // sharp bar edge for a still background disagreeing with the tilt/pan.
    const isDarkRow = y => { let s = 0, mx = 0; const off = y * hw; for (let x = 1; x < hw - 1; x++) { const v = A.d[off + x]; s += v; if (v > mx) mx = v; } return s / intW <= 12 && mx <= 24; };
    const isDarkCol = x => { let s = 0, mx = 0; for (let y = 1; y < hh - 1; y++) { const v = A.d[y * hw + x]; s += v; if (v > mx) mx = v; } return s / intH <= 12 && mx <= 24; };
    let topBlk = 0, botBlk = 0, leftBlk = 0, rightBlk = 0;
    while (topBlk < Math.floor(hh * C.barMaxShare) && isDarkRow(topBlk)) topBlk++;
    while (botBlk < Math.floor(hh * C.barMaxShare) && isDarkRow(hh - 1 - botBlk)) botBlk++;
    while (leftBlk < Math.floor(hw * C.barMaxShare) && isDarkCol(leftBlk)) leftBlk++;
    while (rightBlk < Math.floor(hw * C.barMaxShare) && isDarkCol(hw - 1 - rightBlk)) rightBlk++;
    const jLo = topBlk >= 3 ? Math.min(ny - 2, Math.ceil((topBlk + 1) / 8)) : 0;
    const jHi = botBlk >= 3 ? Math.max(jLo + 1, ny - 1 - Math.ceil((botBlk + 1) / 8)) : ny - 1;
    const iLo = leftBlk >= 3 ? Math.min(nx - 2, Math.ceil((leftBlk + 1) / 8)) : 0;
    const iHi = rightBlk >= 3 ? Math.max(iLo + 1, nx - 1 - Math.ceil((rightBlk + 1) / 8)) : nx - 1;
    // One block thick on narrow sides (e.g. 9:16 width) so border checks stay out of the subject.
    const rx = nx <= 14 ? 1 : C.borderRing, ry = ny <= 14 ? 1 : C.borderRing;
    const inLive = v => v.i >= iLo && v.i <= iHi && v.j >= jLo && v.j <= jHi;
    const isBorder = v => inLive(v) && (v.i <= iLo + rx || v.i >= iHi - rx || v.j <= jLo + ry || v.j >= jHi - ry);
    const pred = v => [fit.tx + fit.s * v.x - fit.r * v.y, fit.ty + fit.r * v.x + fit.s * v.y];
    let bgIn = 0, bgSt = 0, sideMask = 0;
    const movingInliers = [];
    for (const v of bvs) {
      const bd = isBorder(v);
      const [pu, pw] = pred(v), pspd = Math.hypot(pu, pw), vspd = Math.hypot(v.u, v.w);
      const tol = Math.max(C.fitTolFloor, C.fitTolPct * pspd);
      const inlier = Math.hypot(v.u - pu, v.w - pw) <= tol;
      if (inlier && vspd >= C.stillSpeedMax) movingInliers.push(v);
      if (bd && pspd >= C.stillPredMin) {
        bgN++;
        if (inlier) {
          bgIn++;
          if (v.j <= jLo + ry) sideMask |= 1;
          if (v.j >= jHi - ry) sideMask |= 2;
          if (v.i <= iLo + rx) sideMask |= 4;
          if (v.i >= iHi - rx) sideMask |= 8;
        }
        if (vspd <= Math.max(C.stillSpeedMax, 0.25 * pspd)) bgSt++;
      }
    }
    bgSides = (sideMask & 1) + ((sideMask >> 1) & 1) + ((sideMask >> 2) & 1) + ((sideMask >> 3) & 1);
    if (bgN > 0) { bgAgree = bgIn / bgN; bgStill = bgSt / bgN; }
    if (movingInliers.length) inlierCompShare = largestCompShare(movingInliers);
    if (fitMoving && bgN >= 4) {
      bgPairFail = (bgStill >= C.bgStillMin && bgAgree < 0.65)
        || (bgAgree < C.bgAgreeMin && inlierCompShare >= C.inlierCompMin && bgN >= 6);
    }
  }

  // Graphics cues: (1) a wipe front (exact-still textured side vs moving side
  // across one straight boundary — catches both textured-panel and solid-panel
  // wipes over a static scene), or (2) growing/moving sharp text surrounded by
  // flat or static card ground (NOT a low-texture sky, where the textured
  // ground touches the bottom/left/right borders and moves).
  const wipeFront = !exactStill && changeShare >= C.wipeChangeMin && changeShare <= C.wipeChangeMax
    && (hasWipeFront(colStates, C) || hasWipeFront(rowStates, C) || hasWipeFront(d1States, C) || hasWipeFront(d2States, C));
  const cardText = !exactStill && movingCnt >= Math.max(20, intN * 0.004) && (
    (flatGround >= C.flatGroundMin && (flatTopBot || flatLeftRight) && (textRows >= 2 || movingSharpShare >= C.gfxTextEdgeMin) && bgN < 6)
    || (texStillShare >= 0.45 && movingSharpShare >= C.gfxTextEdgeMin && textRows >= 3 && flatGround >= 0.50 && bgN < 6)
  );
  const pairGfx = wipeFront || cardText;

  const texMoveFrac = texCnt ? (texCnt - texStillCnt) / texCnt : 0;
  return {
    flatGround, exactStill, exactStillFrac, localPause, stillNoise, texStillShare, texMoveFrac, changeShare,
    scrollAxis, scrollRigid, scrollStrict, scrollProf,
    fitMoving, bgN, bgAgree, bgStill, bgSides, inlierCompShare, bgPairFail,
    wipeFront, cardText, pairGfx, textRows,
    fixedRow, fixedCol, rowEdge, colEdge, exactMask, edgeMask,
  };
}

/**
 * Per-shot-run pixel accumulator for fixed edge bars (scrolling screens) and
 * small sharp still regions (game HUDs). Freed as soon as the shot ends so
 * memory stays constant even on a long film.
 */
function newRunAcc(hw, hh) {
  return {
    hw, hh, mvPairs: 0, changeSum: 0,
    rowFixed: new Int32Array(hh), colFixed: new Int32Array(hw),
    rowEdge: new Float32Array(hh), colEdge: new Float32Array(hw),
    exactAcc: new Int32Array(hw * hh), edgeAcc: new Int32Array(hw * hh),
  };
}

function addToRunAcc(acc, d) {
  if (d.exactStill || d.changeShare < 0.08) return;
  const { hw, hh } = acc;
  acc.mvPairs++; acc.changeSum += d.texMoveFrac;
  for (let y = 1; y < hh - 1; y++) { acc.rowFixed[y] += d.fixedRow[y]; acc.rowEdge[y] += d.rowEdge[y] / (hw - 2); }
  for (let x = 1; x < hw - 1; x++) { acc.colFixed[x] += d.fixedCol[x]; acc.colEdge[x] += d.colEdge[x] / (hh - 2); }
  const n = hw * hh;
  for (let p = 0; p < n; p++) { if (d.exactMask[p]) acc.exactAcc[p]++; if (d.edgeMask[p]) acc.edgeAcc[p]++; }
}

function finishRunAcc(acc, C) {
  if (!acc || acc.mvPairs < 2) return { mvPairs: acc?.mvPairs ?? 0, moveFrac: 0, bars: { top: 0, bottom: 0, left: 0, right: 0 }, stillWidgets: [] };
  const { hw, hh, mvPairs } = acc, N = hw * hh;
  const minLine = Math.max(2, Math.ceil(mvPairs * C.hudStillFrac));
  const scanRun = (len, fixedCnt) => {
    let run = 0;
    for (let i = 1; i < len - 1; i++) {
      if (fixedCnt[i] >= minLine) run++;
      else break;
    }
    const share = run / len;
    return share >= C.barMinShare && share <= C.barMaxShare ? run : 0;
  };
  const rev = a => a.slice().reverse();
  const topRun = scanRun(hh, acc.rowFixed), botRun = scanRun(hh, rev(acc.rowFixed));
  const leftRun = scanRun(hw, acc.colFixed), rightRun = scanRun(hw, rev(acc.colFixed));
  // Require sharp edges inside the bar to reject empty black letterbox margins.
  // For left/right bars, count edges ONLY between topRun and hh-botRun so the
  // header/footer crossing a flat white page margin cannot turn that margin
  // into a fake side bar (a textured train window frame still has edges along
  // its pillars between top and bottom).
  const checkBar = (run, len, isTopOrLeft, axis) => {
    if (!run) return 0;
    let edgePx = 0, totPx = 0;
    const minEdge = Math.max(1, Math.ceil(mvPairs * 0.5));
    // Drop the innermost 2 px from the edge count so the boundary between a
    // flat black letterbox bar and the moving picture never counts as bar texture.
    const trim = run > 3 ? 2 : 0;
    if (axis === 'h') {
      const y0 = isTopOrLeft ? 1 : hh - 1 - run + trim, y1 = isTopOrLeft ? 1 + run - trim : hh - 1;
      for (let y = y0; y < y1; y++) for (let x = 1; x < hw - 1; x++) {
        totPx++; if (acc.edgeAcc[y * hw + x] >= minEdge) edgePx++;
      }
    } else {
      const x0 = isTopOrLeft ? 1 : hw - 1 - run + trim, x1 = isTopOrLeft ? 1 + run - trim : hw - 1;
      const y0 = Math.max(1, topRun + 1), y1 = Math.min(hh - 1, hh - 1 - botRun);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        totPx++; if (acc.edgeAcc[y * hw + x] >= minEdge) edgePx++;
      }
    }
    return totPx > 0 && edgePx / totPx >= C.barEdgeMin ? run / len : 0;
  };
  const bars = {
    top: checkBar(topRun, hh, true, 'h'),
    bottom: checkBar(botRun, hh, false, 'h'),
    left: checkBar(leftRun, hw, true, 'v'),
    right: checkBar(rightRun, hw, false, 'v'),
  };

  // Pixels that stayed exact-still AND sharp across the moving pairs, outside
  // any fixed edge bar plus a small seam pad (so a fixed header/footer's own
  // bottom/top border and codec ringing right against the scrolling content do
  // not break up into fake HUD boxes). No pad is applied when no bar exists.
  const padY = Math.max(2, Math.round(hh * C.barBleedFrac)), padX = Math.max(2, Math.round(hw * C.barBleedFrac));
  const topPx = bars.top > 0 ? Math.round(bars.top * hh) + 1 + padY : 1;
  const botPx = bars.bottom > 0 ? hh - 1 - Math.round(bars.bottom * hh) - padY : hh - 1;
  const leftPx = bars.left > 0 ? Math.round(bars.left * hw) + 1 + padX : 1;
  const rightPx = bars.right > 0 ? hw - 1 - Math.round(bars.right * hw) - padX : hw - 1;
  const seed = new Uint8Array(N), minEdge = Math.max(1, Math.ceil(mvPairs * 0.5));
  for (let y = Math.max(1, topPx); y < Math.min(hh - 1, botPx); y++) for (let x = Math.max(1, leftPx); x < Math.min(hw - 1, rightPx); x++) {
    const p = y * hw + x;
    if (acc.exactAcc[p] >= minLine && acc.edgeAcc[p] >= minEdge) seed[p] = 1;
  }
  // Dilate wider horizontally than vertically so letters in one caption line
  // merge into a single component instead of splitting across word gaps.
  const grouped = dilateXY(seed, hw, hh, 4, 2);
  const seen = new Uint8Array(N), stack = new Int32Array(N), stillWidgets = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!grouped[s0] || seen[s0]) continue;
    let top = 0; stack[top++] = s0; seen[s0] = 1;
    let x0 = hw, y0 = hh, x1 = 0, y1 = 0, seedCnt = 0;
    while (top) {
      const p = stack[--top];
      if (seed[p]) seedCnt++;
      const x = p % hw, y = (p - x) / hw;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && grouped[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x + 1 < hw && grouped[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && grouped[p - hw] && !seen[p - hw]) { seen[p - hw] = 1; stack[top++] = p - hw; }
      if (y + 1 < hh && grouped[p + hw] && !seen[p + hw]) { seen[p + hw] = 1; stack[top++] = p + hw; }
    }
    if (seedCnt < 4) continue;
    const bx = x0 / hw, by = y0 / hh, bw = (x1 - x0 + 1) / hw, bh = (y1 - y0 + 1) / hh;
    const area = bw * bh, edgeFrac = seedCnt / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
    // A wide centred horizontal band at the bottom or top is caption-shaped, not a HUD widget.
    const isCaptionBand = bw >= 0.25 && bh <= 0.20 && Math.abs(bx + bw / 2 - 0.5) < 0.14 && (by >= 0.70 || by + bh <= 0.25);
    stillWidgets.push({ x: bx, y: by, w: bw, h: bh, area, edgeFrac, isCaptionBand });
  }
  return { mvPairs, moveFrac: acc.changeSum / mvPairs, bars, stillWidgets };
}

/**
 * The camera's track: one fit for each pair of neighbouring samples inside
 * a shot. `F` the half-size luminance samples ({w, h, d}); `times` each
 * sample's time; `rate` samples a second; `cut[k]` sample k starts a shot;
 * `skip[k]` sample k is a title or a freeze. Returns { rate, lag, pairs, runs }
 * with null fits where the pair had too little texture to follow; `run`
 * numbers the stretches of neighbouring pairs, and `shotRun` groups pairs of
 * the same shot (split only at `cut`) for per-shot fixed-bar and HUD checks.
 * `onField(k, vs, dt)` is given each pair's vectors, for the movement read.
 */
export function cameraTrack(F, { times, rate, cut = [], skip = [], mask2 = null, onField = null }) {
  const n = F.length;
  // Pairs LAG_S apart (at least one sample), chained end to start inside a
  // shot: a pair one sample apart at ten samples a second moves a slow pan a
  // fraction of a pixel, and the block match's sub-pixel parabola pulls it
  // toward a whole pixel (a made 8%/s pan read 7.4 at one sample, 7.8 at a
  // quarter second; a 6%/s push in 0.040 and 0.061).
  const L = Math.max(1, Math.round(rate * LAG_S));
  const okSpan = k => { if (k + L >= n) return false; for (let j = k; j <= k + L; j++) if (skip[j] || (j > k && cut[j])) return false; return true; };
  let starts = [];
  for (let k = 0; k < n;) { if (okSpan(k)) { starts.push(k); k += L; } else k++; }
  if (starts.length > MAX_PAIRS) {
    // Runs of about two seconds, spread evenly: the shake needs neighbouring
    // pairs, so a long film is sampled in runs rather than every n-th pair.
    const runLen = Math.max(3, Math.round((2 * rate) / L)), every = Math.ceil(starts.length / MAX_PAIRS) * runLen;
    starts = starts.filter((_, i) => i % every < runLen);
  }
  const pairs = [], runs = {};
  let run = 0, shotRun = 0, prev = -Infinity, acc = null;
  const C = cameraWeights(), residMax = C.residMax;
  const cutBetween = (a, b) => { for (let j = a + 1; j <= b; j++) if (cut[j]) return true; return false; };
  for (const k of starts) {
    if (k !== prev + L) run++;
    if (prev === -Infinity || cutBetween(prev, k)) {
      if (acc) runs[shotRun] = finishRunAcc(acc, C);
      shotRun++; acc = newRunAcc(F[k].w, F[k].h);
    }
    prev = k;
    const A = F[k], B = F[k + L], hw = A.w, dt = (times[k + L] - times[k]) || L / rate;
    const fl = flowField(A, B, null, 1, mask2);
    const vs = [], bvs = [];
    const sc = 100 / hw, cx = hw / 2, cy = A.h / 2;
    for (let j = 0; j < fl.ny; j++) for (let i = 0; i < fl.nx; i++) {
      const g = fl.v[j * fl.nx + i];
      if (!g || g.edge || g.resid > residMax) continue;
      const v = { x: (g.x - cx) * sc, y: (g.y - cy) * sc, u: (g.dx * sc) / dt, w: (g.dy * sc) / dt };
      vs.push(v); bvs.push({ i, j, ...v });
    }
    onField?.(k, vs, dt);
    const fit = similarityFit(vs);
    const diag = pairDiagnostics(A, B, bvs, fl.nx, fl.ny, fit, dt, C);
    addToRunAcc(acc, diag);
    // Drop per-pixel arrays before keeping the pair in memory.
    const { fixedRow, fixedCol, rowEdge, colEdge, exactMask, edgeMask, ...keep } = diag;
    pairs.push({ k, t: times[k], dt, run, shotRun, ay: (50 * A.h) / hw, ...(fit ?? { tx: null, ty: null, s: null, r: null, share: null, n: vs.length }), diag: keep });
  }
  if (acc) runs[shotRun] = finishRunAcc(acc, C);
  return { rate, lag: L, pairs, runs };
}

/** The words for one pair's (smoothed) motion: [] is still. */
function movesOf(m, C = cameraWeights()) {
  const out = [];
  if (Math.abs(m.tx) >= C.panMin) out.push(m.tx < 0 ? 'pan right' : 'pan left');
  if (Math.abs(m.ty) >= C.panMin) out.push(m.ty > 0 ? 'tilt up' : 'tilt down');
  if (Math.abs(m.s) >= C.zoomMin) out.push(m.s > 0 ? 'push in' : 'pull out');
  if (Math.abs(m.r) >= C.rollMin * DEG) out.push(m.r > 0 ? 'roll anticlockwise' : 'roll clockwise');
  return out;
}

const meanOf = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const rms = a => (a.length ? Math.sqrt(a.reduce((x, y) => x + y * y, 0) / a.length) : null);

/** Centred moving average of `a` over ±h, shrunk symmetrically at the ends. */
function smooth(a, h) {
  return a.map((_, i) => { const r = Math.min(h, i, a.length - 1 - i); let s = 0; for (let j = i - r; j <= i + r; j++) s += a[j]; return s / (2 * r + 1); });
}

/**
 * Centred running median of `a` over ±h, shrunk symmetrically at the ends.
 * The path's own trend for the shake: a moving average cuts the corner where
 * a pan starts or stops, and a made still-pan-still shot read a shake of
 * 0.44% of the width from its two corners alone (handheld, wrongly); the
 * median of a path that only goes one way is the path, corner and all.
 */
function runMedian(a, h) {
  return a.map((_, i) => { const r = Math.min(h, i, a.length - 1 - i); const w = a.slice(i - r, i + r + 1).sort((x, y) => x - y); return w[r]; });
}

/**
 * One shot's read from its pairs (those whose time falls in [start, end)).
 * Returns { move, parts: [{ from, to, move }], handheld, shake, pan, tilt,
 * zoom, roll, read } with the medians of the moving parts' speeds.
 */
/**
 * Where a pair's picture holds still while it grows or shrinks: the fixed
 * point of its similarity motion, in % of the width from the frame's centre
 * ({ x, y }, y down), or null when it neither grows nor turns.
 */
export function fixedPoint(p) {
  const det = p.s * p.s + p.r * p.r;
  if (!(det > 0)) return null;
  return { x: -(p.s * p.tx + p.r * p.ty) / det, y: (p.r * p.tx - p.s * p.ty) / det };
}

/**
 * A squeeze: the picture shrinking into a box (or growing out of one), an
 * editor's picture-in-picture move, not the camera's.
 * Why (PLAN R-182). A lecture (Lecture_720P-07e0, YouTube-UGC) shrinks its
 * camera picture into a box at the bottom right over its slides at 17.5 to
 * 18.0 s; the read called it "pan left and tilt up and pull out and roll".
 * A camera zooms (or dollies) about the middle of its frame, the optical
 * axis, and does so slowly: the made push in grows 6% a second, and a fast
 * real zoom a few tens of percent. The squeeze shrank the picture 42% and
 * 66% a second about a point at (64, 29) and (50, 29) % of the width from
 * the centre: the frame's bottom right corner, where the box sits. So a
 * pair that grows or shrinks by `squeezeMin` a second or more about a point
 * `squeezeOff` or more of the way from the centre to the frame's edge
 * (across or down) is a squeeze. A zoom that also pans moves its fixed
 * point off the centre too, but by the pan over the zoom: 10% of the width
 * a second over a growth of 0.2 is 50, a whip of a pan on a crash zoom,
 * which the bar leaves to be called a squeeze.
 */
function squeezeOf(p, C) {
  // And held to the fit: a box neither turns (a turn under a quarter of
  // the growth) nor leaves most of the frame unexplained (the fit's share
  // `squeezeShare` or more). A bike ride's and a game's shaking camera
  // (Sports_720P-00a1, Gaming_720P-2dbe) made pairs that grew and shrank
  // 20 to 60% a second about points off the frame, turning as much, half
  // the blocks fitted: without these bars 7 "squeezes" each.
  if (p.s == null || Math.abs(p.s) < C.squeezeMin || Math.abs(p.r) > 0.25 * Math.abs(p.s) || !(p.share >= C.squeezeShare)) return null;
  const f = fixedPoint(p);
  if (!f) return null;
  const ay = p.ay ?? 28.125;
  if (Math.abs(f.x) < 50 * C.squeezeOff && Math.abs(f.y) < ay * C.squeezeOff) return null;
  const where = [Math.abs(f.y) >= ay * C.squeezeOff ? (f.y > 0 ? 'bottom' : 'top') : '', Math.abs(f.x) >= 50 * C.squeezeOff ? (f.x > 0 ? 'right' : 'left') : ''].filter(Boolean).join(' ');
  return { into: p.s < 0, where };
}

/** Fraction of overlap relative to the smaller box, for matching widgets against text boxes. */
function boxOverlap(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  return ((x1 - x0) * (y1 - y0)) / Math.max(1e-9, Math.min(a.w * a.h, b.w * b.h));
}

/**
 * Decide whether the shot's measured motion came from the camera, a moving
 * subject, a scrolling screen, moving graphics, or an unsure view (such as a
 * game HUD). Keeps a clean camera call (and a single watermark or caption over
 * a real pan/tilt/push/roll) untouched as `source: 'camera'`.
 */
function classifySource(mine, all, runs, { isStatic, squeezeOnly, textPieces, C }) {
  const withDiag = mine.filter(p => p.diag);
  if (!withDiag.length) return { source: 'camera', trust: isStatic ? 0.85 : 0.8, reason: null };

  // Gather per-shot bar & HUD info from the shotRuns covered by this shot.
  const shotRunIds = [...new Set(withDiag.map(p => p.shotRun).filter(id => runs?.[id]))];
  const bar = { top: 0, bottom: 0, left: 0, right: 0 };
  let widgets = [], mvPairs = 0, moveSum = 0;
  for (const id of shotRunIds) {
    const r = runs[id];
    if (!r) continue;
    for (const k of ['top', 'bottom', 'left', 'right']) bar[k] = Math.max(bar[k], r.bars?.[k] ?? 0);
    if (r.mvPairs >= mvPairs) { mvPairs = r.mvPairs; widgets = r.stillWidgets ?? []; }
    if (r.mvPairs > 0) moveSum += (r.moveFrac ?? 0) * r.mvPairs;
  }
  const totalMv = shotRunIds.reduce((s, id) => s + (runs[id]?.mvPairs ?? 0), 0);
  const moveFrac = totalMv ? moveSum / totalMv : 0;
  const hasFixedBar = bar.top > 0 || bar.bottom > 0 || bar.left > 0 || bar.right > 0;

  // Growing text on a flat card can change only 2–5% of the frame's pixels
  // per pair (the letter strokes themselves), so active uses a 2% floor.
  // A localPause (one small changing patch on a mostly still frame) must NOT
  // hide growing text or a thin solid wipe from the graphics check, so only
  // the scrolling-screen rule treats localPause as a pause.
  const active = withDiag.filter(p => !p.diag.exactStill && p.diag.changeShare >= 0.02);
  const scrollActive = active.filter(p => !p.diag.localPause);
  const pauses = withDiag.filter(p => p.diag.exactStill).length;
  const localPauses = withDiag.filter(p => p.diag.localPause).length;
  const medFlat = active.length ? [...active.map(p => p.diag.flatGround)].sort((a, b) => a - b)[active.length >> 1] : 0;
  const wipeShare = active.length ? active.filter(p => p.diag.wipeFront).length / active.length : 0;

  // 2. Scrolling screen: strictly axis-aligned piecewise-rigid translation
  //    with a fixed header/footer/side bar (not a still textured frame
  //    wrapping all four sides, like a train window), plus pauses of exact
  //    stillness, local pauses (small video playing in a paused feed) or flat
  //    synthetic ground. Both vertical feeds and horizontal carousels under a
  //    fixed header/footer match here. A wipe sweeping across static texture
  //    is excluded so its untouched side is never mistaken for a fixed bar.
  const barCount = (bar.top > 0) + (bar.bottom > 0) + (bar.left > 0) + (bar.right > 0);
  if (hasFixedBar && barCount < 4 && scrollActive.length >= 2 && wipeShare < C.gfxPairShare) {
    const vScroll = scrollActive.filter(p => p.diag.scrollStrict && p.diag.scrollAxis === 'v').length / scrollActive.length;
    const hScroll = scrollActive.filter(p => p.diag.scrollStrict && p.diag.scrollAxis === 'h').length / scrollActive.length;
    const horizBars = bar.top > 0 || bar.bottom > 0;
    const vertBars = bar.left > 0 || bar.right > 0;
    const aligned = (vScroll >= C.scrollPairShare && horizBars) || (hScroll >= C.scrollPairShare && (vertBars || horizBars));
    if (aligned && (pauses >= 1 || localPauses >= 1 || medFlat >= C.flatGroundMin)) {
      return { source: 'screen', trust: 0.9, reason: 'fixed bar with strict axis-aligned scrolling' };
    }
  }

  // 3. Graphics moving: a wipe front sweeping across exact-still texture, or
  //    sharp text growing/moving on a flat or static card ground. Squeezes
  //    already have their own editor-move label, so do not overwrite them.
  if (active.length >= 2 && !squeezeOnly) {
    const cardShare = active.filter(p => p.diag.cardText).length / active.length;
    const hasTitleText = (textPieces ?? []).some(tp => tp.kind === 'title' || tp.kind === 'text');
    if (wipeShare >= C.gfxPairShare) {
      return { source: 'graphics', trust: 0.85, reason: 'wipe front across static texture' };
    }
    if (!isStatic && (cardShare >= C.gfxPairShare || (hasTitleText && medFlat >= C.flatGroundMin && active.every(p => p.diag.bgN < 6)))) {
      return { source: 'graphics', trust: 0.85, reason: 'text moving on a flat or static card' };
    }
  }

  // 1. Subject motion: only reclassifies shots that actually read as moving
  //    or handheld (a small subject crossing a tripod shot leaves it static,
  //    test (e)). When the fit holds only on a moving subject while the
  //    border/background is still or moves otherwise, it is subject motion.
  if (!isStatic && !squeezeOnly) {
    const movingPairs = all.filter(p => p.diag && (p.diag.fitMoving || p.diag.bgPairFail));
    const checkSet = movingPairs.length >= 2 ? movingPairs : active.filter(p => p.diag);
    if (checkSet.length >= 2) {
      const failShare = checkSet.filter(p => p.diag.bgPairFail).length / checkSet.length;
      if (failShare >= C.subjectPairShare) {
        return { source: 'subject', trust: 0.85, reason: 'fit held only on a moving region while border disagreed' };
      }
    }
  }

  // 4. Game HUD: multiple distinct small sharp still regions (excluding
  //    caption bands and known text marks/captions) while the rest of the
  //    frame moves. Mouse-look without a HUD is NOT separated by an invented
  //    rule; when a HUD is present we lower trust and mark the shot unsure.
  if (!isStatic && !squeezeOnly && mvPairs >= 2 && moveFrac >= C.hudMoveMin) {
    const ignoreText = (textPieces ?? []).filter(tp => tp.kind === 'caption' || tp.kind === 'mark').map(tp => tp.box);
    const hudBoxes = widgets.filter(w => {
      if (w.isCaptionBand || w.area > C.hudMaxBoxShare) return false;
      if (w.edgeFrac < C.hudEdgeMin) return false;
      if (ignoreText.some(tb => boxOverlap(w, tb) >= 0.4)) return false;
      return true;
    });
    if (hudBoxes.length >= C.hudMinBoxes) {
      return { source: 'unsure', trust: C.hudTrust, reason: `${hudBoxes.length} small still HUD-like regions over moving view` };
    }
  }

  // Default: camera move (or static camera). Adjust trust modestly by border support.
  const bgs = active.filter(p => p.diag.bgAgree != null);
  const trust = bgs.length ? Math.max(0.55, Math.min(0.95, 0.55 + 0.4 * (bgs.reduce((s, p) => s + p.diag.bgAgree, 0) / bgs.length))) : 0.7;
  return { source: 'camera', trust, reason: null };
}

export function shotMove(pairs, { start, end, rate, runs = null, textPieces = null, overlays = null }) {
  const mine = pairs.filter(p => p.t >= start - 1e-6 && p.t < end - 1e-6);
  const all = mine.filter(p => p.tx != null);
  const read = mine.length ? all.length / mine.length : 0, C = cameraWeights();
  if (all.length < 2 || read < C.readMin) {
    // A solid wipe over a static scene can leave too few block vectors to fit;
    // still check wipe fronts before falling back to 'not read'.
    const active = mine.filter(p => p.diag && !p.diag.exactStill && p.diag.changeShare >= 0.05);
    if (active.length >= 2 && active.filter(p => p.diag.wipeFront).length / active.length >= C.gfxPairShare) {
      return { start, end, move: 'graphics moving', source: 'graphics', trust: 0.85, parts: [{ from: start, to: end, move: 'graphics moving' }], handheld: false, shake: null, read, pairs: mine.length, squeezes: [] };
    }
    return { start, end, move: 'not read', source: 'unsure', trust: 0, parts: [], handheld: false, shake: null, read, pairs: mine.length, squeezes: [] };
  }
  // Squeezes (squeezeOf) are left out of the camera's moves, with the pair
  // either side in their run: the box's edges sweep through those, and the
  // lecture's read a pan of 15% of the width a second on each.
  // Two pairs in a row at least, shrinking (or growing) the same way about
  // much the same place (fixed points within a fifth of the width): a box
  // takes its time over half a second or more and goes to one corner. A
  // single pair is most often a camera's jolt; at eight samples a second
  // the lecture's squeeze is two.
  const one = all.map(p => squeezeOf(p, C));
  const fp = all.map(p => (p.s != null ? fixedPoint(p) : null));
  const pairOk = (i, j) => one[i] && one[j] && all[i].run === all[j].run && one[i].into === one[j].into && Math.hypot(fp[i].x - fp[j].x, fp[i].y - fp[j].y) <= 20;
  // Or one pair that leaves no doubt: twice the growth, four fifths of the
  // blocks fitted, hardly a turn. At four samples a second the lecture's
  // squeeze is one such pair (shrinking 55% a second, 95% fitted) and a
  // second the box's edge has torn.
  // And neither neighbour swings back the other way as fast: a shaking
  // camera's jolts alternate (the bike ride at 4.25 to 4.75 s grew 30%,
  // shrank 76%, grew 44% a second), a box does not come back.
  const back = (i, j) => all[j] && all[j].run === all[i].run && all[j].s != null && Math.sign(all[j].s) !== Math.sign(all[i].s) && Math.abs(all[j].s) >= C.squeezeMin;
  const strong = i => one[i] && Math.abs(all[i].s) >= 2 * C.squeezeMin && all[i].share >= 0.8 && Math.abs(all[i].r) <= 0.1 * Math.abs(all[i].s) && !back(i, i - 1) && !back(i, i + 1);
  const sq = one.map((q, i) => (q && (pairOk(i, i - 1) || pairOk(i, i + 1) || strong(i)) ? q : null));
  const out = new Set();
  all.forEach((p, i) => { if (!sq[i]) return; out.add(i); for (const j of [i - 1, i + 1]) if (all[j] && all[j].run === p.run) out.add(j); });
  const squeezes = [];
  [...out].sort((a, b) => a - b).forEach(i => {
    const p = all[i], last = squeezes[squeezes.length - 1];
    if (last && last.run === p.run && last.last === i - 1) { last.to = p.t + p.dt; last.last = i; if (sq[i] && !last.where) Object.assign(last, sq[i]); }
    else squeezes.push({ from: p.t, to: p.t + p.dt, run: p.run, last: i, ...(sq[i] ?? { into: null, where: '' }) });
  });
  for (const q of squeezes) { delete q.run; delete q.last; q.move = `squeeze ${q.into ? 'into' : 'out of'} a box${q.where ? ` at the ${q.where}` : ''}`; }
  const good = all.filter((_, i) => !out.has(i));
  if (good.length < 2) {
    const parts = squeezes.length ? [{ from: start, to: end, move: squeezes[0].move }] : [];
    return { start, end, move: parts.length ? parts[0].move : 'not read', source: parts.length ? 'graphics' : 'unsure', trust: parts.length ? 0.85 : 0, parts, handheld: false, shake: null, read, pairs: mine.length, squeezes };
  }
  const pr = rate / Math.max(1, Math.round(rate * LAG_S));   // pairs a second
  const h = Math.max(1, Math.round((C.smoothSec * pr) / 2));
  // Per run of neighbouring pairs: smooth, label, and the path's wander.
  const labelled = [], wander = [];
  const runIds = [...new Set(good.map(p => p.run))];
  for (const id of runIds) {
    const ps = good.filter(p => p.run === id);
    const sm = ['tx', 'ty', 's', 'r'].map(key => smooth(ps.map(p => p[key]), h));
    ps.forEach((p, i) => labelled.push({ t: p.t, dt: p.dt, m: { tx: sm[0][i], ty: sm[1][i], s: sm[2][i], r: sm[3][i] } }));
    if (ps.length >= Math.max(3, pr * C.shakeWinSec)) {
      // Path in % of the width: each pair's slide over its own seconds.
      let x = 0, y = 0; const px = [0], py = [0];
      for (const p of ps) { x += p.tx * p.dt; y += p.ty * p.dt; px.push(x); py.push(y); }
      const hw = Math.max(1, Math.round((C.shakeWinSec * pr) / 2));
      const sx = runMedian(px, hw), sy = runMedian(py, hw);
      px.forEach((_, i) => wander.push(Math.hypot(px[i] - sx[i], py[i] - sy[i])));
    }
  }
  labelled.sort((a, b) => a.t - b.t);
  // Runs of the same words, then runs too short given to the longer neighbour.
  let parts = [];
  for (const l of labelled) {
    const move = movesOf(l.m, C).join(' and ') || 'still';
    const last = parts[parts.length - 1];
    if (last && last.move === move) { last.to = l.t + l.dt; last.ms.push(l.m); }
    else parts.push({ from: l.t, to: l.t + l.dt, move, ms: [l.m] });
  }
  for (let again = true; again && parts.length > 1;) {
    again = false;
    const len = p => p.to - p.from;
    let i = -1, shortest = Infinity;
    parts.forEach((p, j) => { if (len(p) < C.minRunSec && len(p) < shortest) { shortest = len(p); i = j; } });
    if (i < 0) break;
    const L = parts[i - 1], R = parts[i + 1];
    const into = !L ? R : !R ? L : len(L) >= len(R) ? L : R;
    into.from = Math.min(into.from, parts[i].from); into.to = Math.max(into.to, parts[i].to); into.ms.push(...parts[i].ms);
    parts.splice(i, 1);
    // Neighbours that now say the same thing become one.
    parts = parts.reduce((a, p) => { const q = a[a.length - 1]; if (q && q.move === p.move) { q.to = p.to; q.ms.push(...p.ms); } else a.push(p); return a; }, []);
    again = true;
  }
  parts[0].from = start; parts[parts.length - 1].to = end;
  for (let i = 1; i < parts.length; i++) parts[i].from = parts[i - 1].to;
  // The squeezes go in as parts of their own, cutting the camera's parts
  // they fall in; a camera part left under MIN_RUN_S beside one is dropped
  // into it.
  for (const q of squeezes) {
    const next = [];
    for (const p of parts) {
      if (p.to <= q.from || p.from >= q.to) { next.push(p); continue; }
      if (p.from < q.from) next.push({ ...p, to: q.from });
      if (p.to > q.to) next.push({ ...p, from: q.to, ms: p.ms });
    }
    next.push({ from: q.from, to: q.to, move: q.move, ms: [], squeeze: true });
    parts = next.sort((a, b) => a.from - b.from).filter(p => p.squeeze || p.to - p.from >= C.minRunSec || next.length === 1);
    for (let i = 1; i < parts.length; i++) parts[i].from = parts[i - 1].to;
    parts[0].from = start; parts[parts.length - 1].to = end;
  }
  const shake = rms(wander);
  const handheld = shake != null && shake >= C.shakeMin;
  const med = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const moving = parts.filter(p => p.move !== 'still' && !p.squeeze).flatMap(p => p.ms);
  const speeds = {
    pan: med(moving.map(m => m.tx)), tilt: med(moving.map(m => m.ty)),
    zoom: med(moving.map(m => m.s)), roll: med(moving.map(m => m.r / DEG)),
  };
  const words = parts.map(p => p.move);
  const isStatic = !handheld && words.every(w => w === 'still' || w.startsWith('squeeze'));
  const squeezeOnly = !handheld && words.length > 0 && words.every(w => w === 'still' || w.startsWith('squeeze')) && squeezes.length > 0;
  let move = words.length === 1 && words[0] === 'still' ? (handheld ? 'handheld, no move' : 'static')
    : `${handheld ? 'handheld: ' : ''}${words.join(', then ')}`;
  const cls = classifySource(mine, all, runs, { isStatic, squeezeOnly, textPieces, overlays, C });
  if (cls.source === 'subject') {
    return { start, end, move: 'subject motion', source: 'subject', trust: cls.trust, parts: [{ from: start, to: end, move: 'subject motion' }], handheld: false, shake, pan: null, tilt: null, zoom: null, roll: null, read, pairs: mine.length, squeezes };
  }
  if (cls.source === 'screen') {
    return { start, end, move: 'scrolling screen', source: 'screen', trust: cls.trust, parts: [{ from: start, to: end, move: 'scrolling screen' }], handheld: false, shake, pan: null, tilt: null, zoom: null, roll: null, read, pairs: mine.length, squeezes };
  }
  if (cls.source === 'graphics') {
    return { start, end, move: 'graphics moving', source: 'graphics', trust: cls.trust, parts: [{ from: start, to: end, move: 'graphics moving' }], handheld: false, shake, pan: null, tilt: null, zoom: null, roll: null, read, pairs: mine.length, squeezes };
  }
  if (cls.source === 'unsure') {
    move = `${move} (may be a game's view)`;
  }
  return { start, end, move, source: cls.source, trust: cls.trust, parts: parts.map(({ ms, ...p }) => p), handheld, shake, ...speeds, read, pairs: mine.length, squeezes };
}

/**
 * The whole read: every shot's move and, over the clip, the share of shots
 * and of the runtime that move. `shots` is shotList's result. `overlayMask`,
 * `text` and `footage` are optional reads already computed by watch.mjs;
 * watermarks and captions are excluded from HUD checks so they never turn a
 * true camera move into a screen or game.
 */
export function cameraRead({ track, shots, from = 0, end, overlayMask = null, text = null, footage = null }) {
  const list = shots?.shots ?? [];
  const rate = track?.rate ?? 1;
  const overlays = footage?.overlays ?? null;
  const per = list.map(s => {
    const textPieces = text?.pieces ? text.pieces.filter(p => p.to > s.start && p.from < s.end) : null;
    return { n: s.n, ...shotMove(track?.pairs ?? [], { start: s.start, end: s.end, rate, runs: track?.runs ?? null, textPieces, overlays, overlayMask }) };
  });
  const readShots = per.filter(s => s.move !== 'not read');
  const cameraShots = readShots.filter(s => s.source === 'camera' || s.source === 'unsure');
  const movingShots = cameraShots.filter(s => s.parts.some(p => p.move !== 'still' && !p.squeeze));
  const unsureShots = movingShots.filter(s => s.source === 'unsure');
  const nonCamera = {};
  for (const s of readShots) if (s.source !== 'camera' && s.source !== 'unsure') nonCamera[s.source] = (nonCamera[s.source] ?? 0) + 1;
  const time = {};
  let readTime = 0;
  for (const s of cameraShots) for (const p of s.parts) {
    const len = p.to - p.from; readTime += len;
    for (const w of p.move.split(' and ')) time[w] = (time[w] ?? 0) + len;
  }
  const share = Object.fromEntries(Object.entries(time).map(([k, v]) => [k, readTime ? v / readTime : 0]).sort((a, b) => b[1] - a[1]));
  const squeezes = per.flatMap(s => (s.squeezes ?? []).map(q => ({ shot: s.n, ...q })));
  const res = {
    shots: per, read: readShots.length, moving: movingShots.length, unsure: unsureShots.length,
    handheld: cameraShots.filter(s => s.handheld).length,
    ...(Object.keys(nonCamera).length ? { nonCamera } : {}),
    share, squeezes, span: (end ?? from) - from, from,
  };
  res.lines = cameraLines(res);
  return res;
}

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const pc = x => `${Math.round(x * 100)}%`;

/** How fast a shot's move goes, in words for the table and the summary. */
function speedOf(s) {
  const bits = [], C = cameraWeights();
  if (s.pan != null && Math.abs(s.pan) >= C.panMin) bits.push(`pan ${Math.abs(s.pan).toFixed(1)}% of the width/s`);
  if (s.tilt != null && Math.abs(s.tilt) >= C.panMin) bits.push(`tilt ${Math.abs(s.tilt).toFixed(1)}%/s`);
  if (s.zoom != null && Math.abs(s.zoom) >= C.zoomMin) bits.push(`${s.zoom > 0 ? 'growing' : 'shrinking'} ${Math.abs(s.zoom * 100).toFixed(1)}%/s`);
  if (s.roll != null && Math.abs(s.roll) >= C.rollMin) bits.push(`turning ${Math.abs(s.roll).toFixed(1)}°/s`);
  if (s.handheld) bits.push(`shake ${s.shake.toFixed(2)}% of the width`);
  return bits.join(', ');
}

/** The summary's lines. */
export function cameraLines(c) {
  if (!c.shots.length) return [];
  if (!c.read) return ['- camera: no shot had texture enough to follow its motion'];
  const out = [];
  const moves = Object.entries(c.share).filter(([k]) => k !== 'still' && !k.startsWith('squeeze')).map(([k, v]) => `${k} ${pc(v)}`);
  const unsureBit = c.unsure ? `, ${c.unsure} unsure` : '';
  const nonCamBits = c.nonCamera ? Object.entries(c.nonCamera).map(([k, v]) => `${v} ${k === 'subject' ? 'subject motion' : k === 'screen' ? 'scrolling screen' : 'graphics moving'}`) : [];
  out.push(`- camera: ${c.moving} of ${c.read} shots ${c.read < c.shots.length ? `it could read (of the run's ${c.shots.length}) ` : ''}move (${pc(c.moving / c.read)}; in Hollywood films 16% of shots in 1959, 6% in 1999)${unsureBit}${c.handheld ? `, ${c.handheld} handheld` : ''}${nonCamBits.length ? `, not camera: ${nonCamBits.join(', ')}` : ''}; still ${pc(c.share.still ?? 0)} of the runtime${moves.length ? `, ${moves.join(', ')}` : ''} (pans and tilts may be trucks and cranes, pushes may be zooms or dollies: one viewpoint cannot tell them apart)`);
  const shown = c.shots.filter(s => s.move !== 'static' && s.move !== 'not read');
  const say = s => {
    const what = s.parts.length > 1
      ? `${s.handheld ? 'handheld: ' : ''}${s.parts.map(p => `${p.move} ${stamp(p.from)}–${stamp(p.to)}`).join(', then ')}${s.source === 'unsure' ? " (may be a game's view)" : ''}`
      : s.move;
    const fast = speedOf(s);
    return `shot ${s.n} at ${stamp(s.start)} ${what}${fast ? ` (${fast})` : ''}`;
  };
  if (shown.length) out.push(`- camera moves: ${shown.slice(0, 12).map(say).join('; ')}${shown.length > 12 ? `; ${shown.length - 12} more in the report` : ''}`);
  if (c.squeezes?.length) out.push(`- squeezes: ${c.squeezes.map(q => `${stamp(q.from)}–${stamp(q.to)} ${q.move.replace(/^squeeze /, 'the picture squeezed ')}`).join('; ')} (an editor's picture-in-picture move, not the camera's)`);
  return out;
}

/** For design.json: the read without its lines. */
export function cameraOut(c) {
  if (!c) return null;
  const { lines, ...rest } = c;
  const r3 = x => (x == null ? null : +x.toFixed(3));
  return { ...rest, shots: rest.shots.map(s => ({ ...s, shake: r3(s.shake), pan: r3(s.pan), tilt: r3(s.tilt), zoom: r3(s.zoom), roll: r3(s.roll), read: r3(s.read), trust: r3(s.trust),
    parts: s.parts.map(p => ({ ...p, from: r3(p.from), to: r3(p.to) })) })) };
}

/** The report page's section, after pace and structure. */
export function cameraSection(c) {
  if (!c || !c.shots.length) return null;
  const rows = c.shots.map(s => `<tr><td>${s.n}</td><td>${esc(stamp(s.start))}</td><td>${esc(s.move)}</td><td>${esc(s.source ?? 'camera')}${s.trust != null ? ` (${pc(s.trust)})` : ''}</td><td>${esc(s.parts.length > 1 ? s.parts.map(p => `${stamp(p.from)} ${p.move}`).join('; ') : '')}</td><td>${esc(speedOf(s))}</td></tr>`).join('');
  const items = c.lines.slice(0, 1).map(l => `<p>${esc(l.replace(/^- camera: /, ''))}.</p>`).join('');
  return { after: 'pace', id: 'camera', title: 'Camera moves',
    html: `${items}<div class="scroll"><table><thead><tr><th>#</th><th>starts</th><th>camera</th><th>source</th><th>parts</th><th>how fast</th></tr></thead><tbody>${rows}</tbody></table></div>` };
}
