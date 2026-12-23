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
}, 'camera moves: pan, tilt, push, roll, handheld (watchcamera.mjs)');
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

/**
 * The camera's track: one fit for each pair of neighbouring samples inside
 * a shot. `F` the half-size luminance samples ({w, h, d}); `times` each
 * sample's time; `rate` samples a second; `cut[k]` sample k starts a shot;
 * `skip[k]` sample k is a title or a freeze. `W` is the full sample width
 * (the half-size frame is W/2 across). Returns { rate, pairs: [{ k, t, tx,
 * ty, s, r, share, run }] } with null fits where the pair had too little
 * texture to follow; `run` numbers the stretches of neighbouring pairs.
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
  const pairs = [];
  let run = 0, prev = -Infinity;
  const residMax = cameraWeights().residMax;
  for (const k of starts) {
    if (k !== prev + L) run++;
    prev = k;
    const A = F[k], B = F[k + L], hw = A.w, dt = (times[k + L] - times[k]) || L / rate;
    const fl = flowField(A, B, null, 1, mask2);
    const vs = [];
    const sc = 100 / hw, cx = hw / 2, cy = A.h / 2;
    for (const g of fl.v) {
      if (!g || g.edge || g.resid > residMax) continue;
      vs.push({ x: (g.x - cx) * sc, y: (g.y - cy) * sc, u: (g.dx * sc) / dt, w: (g.dy * sc) / dt });
    }
    onField?.(k, vs, dt);
    const fit = similarityFit(vs);
    pairs.push({ k, t: times[k], dt, run, ay: (50 * A.h) / hw, ...(fit ?? { tx: null, ty: null, s: null, r: null, share: null, n: vs.length }) });
  }
  return { rate, lag: L, pairs };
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

export function shotMove(pairs, { start, end, rate }) {
  const mine = pairs.filter(p => p.t >= start - 1e-6 && p.t < end - 1e-6);
  const all = mine.filter(p => p.tx != null);
  const read = mine.length ? all.length / mine.length : 0, C = cameraWeights();
  if (all.length < 2 || read < C.readMin) return { start, end, move: 'not read', parts: [], handheld: false, shake: null, read, pairs: mine.length, squeezes: [] };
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
    return { start, end, move: parts.length ? parts[0].move : 'not read', parts, handheld: false, shake: null, read, pairs: mine.length, squeezes };
  }
  const pr = rate / Math.max(1, Math.round(rate * LAG_S));   // pairs a second
  const h = Math.max(1, Math.round((C.smoothSec * pr) / 2));
  // Per run of neighbouring pairs: smooth, label, and the path's wander.
  const labelled = [], wander = [];
  const runs = [...new Set(good.map(p => p.run))];
  for (const id of runs) {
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
  const move = words.length === 1 && words[0] === 'still' ? (handheld ? 'handheld, no move' : 'static')
    : `${handheld ? 'handheld: ' : ''}${words.join(', then ')}`;
  return { start, end, move, parts: parts.map(({ ms, ...p }) => p), handheld, shake, ...speeds, read, pairs: mine.length, squeezes };
}

/**
 * The whole read: every shot's move and, over the clip, the share of shots
 * and of the runtime that move. `shots` is shotList's result.
 */
export function cameraRead({ track, shots, from = 0, end }) {
  const list = shots?.shots ?? [];
  const rate = track?.rate ?? 1;
  const per = list.map(s => ({ n: s.n, ...shotMove(track?.pairs ?? [], { start: s.start, end: s.end, rate }) }));
  const readShots = per.filter(s => s.move !== 'not read');
  const movingShots = readShots.filter(s => s.parts.some(p => p.move !== 'still' && !p.squeeze));
  const time = {};
  let readTime = 0;
  for (const s of readShots) for (const p of s.parts) {
    const len = p.to - p.from; readTime += len;
    for (const w of p.move.split(' and ')) time[w] = (time[w] ?? 0) + len;
  }
  const share = Object.fromEntries(Object.entries(time).map(([k, v]) => [k, readTime ? v / readTime : 0]).sort((a, b) => b[1] - a[1]));
  const squeezes = per.flatMap(s => (s.squeezes ?? []).map(q => ({ shot: s.n, ...q })));
  const res = { shots: per, read: readShots.length, moving: movingShots.length, handheld: readShots.filter(s => s.handheld).length, share, squeezes, span: (end ?? from) - from, from };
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
  out.push(`- camera: ${c.moving} of ${c.read} shots ${c.read < c.shots.length ? `it could read (of the run's ${c.shots.length}) ` : ''}move (${pc(c.moving / c.read)}; in Hollywood films 16% of shots in 1959, 6% in 1999)${c.handheld ? `, ${c.handheld} handheld` : ''}; still ${pc(c.share.still ?? 0)} of the runtime${moves.length ? `, ${moves.join(', ')}` : ''} (pans and tilts may be trucks and cranes, pushes may be zooms or dollies: one viewpoint cannot tell them apart)`);
  const shown = c.shots.filter(s => s.move !== 'static' && s.move !== 'not read');
  const say = s => {
    const what = s.parts.length > 1
      ? `${s.handheld ? 'handheld: ' : ''}${s.parts.map(p => `${p.move} ${stamp(p.from)}–${stamp(p.to)}`).join(', then ')}`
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
  return { ...rest, shots: rest.shots.map(s => ({ ...s, shake: r3(s.shake), pan: r3(s.pan), tilt: r3(s.tilt), zoom: r3(s.zoom), roll: r3(s.roll), read: r3(s.read),
    parts: s.parts.map(p => ({ ...p, from: r3(p.from), to: r3(p.to) })) })) };
}

/** The report page's section, after pace and structure. */
export function cameraSection(c) {
  if (!c || !c.shots.length) return null;
  const rows = c.shots.map(s => `<tr><td>${s.n}</td><td>${esc(stamp(s.start))}</td><td>${esc(s.move)}</td><td>${esc(s.parts.length > 1 ? s.parts.map(p => `${stamp(p.from)} ${p.move}`).join('; ') : '')}</td><td>${esc(speedOf(s))}</td></tr>`).join('');
  const items = c.lines.slice(0, 1).map(l => `<p>${esc(l.replace(/^- camera: /, ''))}.</p>`).join('');
  return { after: 'pace', id: 'camera', title: 'Camera moves',
    html: `${items}<div class="scroll"><table><thead><tr><th>#</th><th>starts</th><th>camera</th><th>parts</th><th>how fast</th></tr></thead><tbody>${rows}</tbody></table></div>` };
}
