/**
 * Bubbles and drops, one by one (PLAN R-410): `reelreader bubbles <clip> [<show> ...]`.
 *
 * What was asked: the bubbles in a drawn liquid light show read as too distracting, and the people making it wanted
 * the details of the bubbles in films of real dishes to put that right. Nothing here could give them. The structure
 * read counts cells over the whole frame, the blink read sums the thin detail of all rims together, and a bubble on a
 * full frame decoded small is a few pixels with its rim gone (R-255).
 *
 * Finding them. A bubble is a closed round outline. Each frame, at the file's own pixels, is cut at some twenty levels
 * of lightness and of its two colour axes (Oklab), and every region on either side of a cut, its holes filled, that is
 * as round as an ellipse is and stands off what lies round it for three quarters of the way or more is a candidate; of
 * those that lie on one another the strongest outline is kept. Colour counts as much as light: the yellow drops on
 * violet of a 1969 film hardly differ in light. A ring, its inside and its glint are one body. What it is not told: air
 * from oil. A drop, a bubble and a round hole between drops are all bodies. When cells are packed until they share thin
 * bright or dark walls (a foam or a raft), the same colour lies on both sides of the wall, so `outline()` steps across
 * it and misses the cell. A separate wall pass (`wallCells`) isolates thin ridges and valleys by morphological top-hat
 * and black-hat, seals tiny breaks, and takes the enclosed regions only when they form a connected web sharing real wall
 * pixels with neighbours, leaving pictures of separate bubbles untouched.
 *
 * Reading them. The rim is measured on the ring of median light at each share of the radius, so that a neighbour or a
 * glint on one side does not count; its width is taken at half its depth on either side, which a blurred file widens,
 * and only on bodies 16 pixels across or more. The eye read asks what a first glance goes to: how far each point
 * stands off its surroundings at three sizes, in light and in colour, and how much of that sum lies in the bodies over
 * how much of the picture they cover. Real dishes read 1.0 to 1.5, the drawn one 4.9.
 *
 * Following them. Thirty times a second in two stretches of five seconds. The first try counted 264 pops in six seconds
 * of a film with none: a plate kicked on every beat throws its bubbles further in a frame than they lie apart, and the
 * nearest one is then another. So the shift most bodies share is found first, by a vote, over the frame and in each part
 * of it; what is lost is looked for by its own outline, then further off by its size, strength and colour. A pop is
 * counted only when the place went to the colour that was round it, nothing of that size turned up near by, and the
 * plate was not being thrown at the time; what could not be told is counted apart (`unsure`), not guessed. A join is a
 * body lost inside one that grew by it, or two lost where one of both their areas came.
 *
 * Tried and dropped: taking the levels from the middle 98% of the picture (one bubble on a plain ground is under a
 * hundredth of it and was never cut out), judging a lost body's place a second later (the whole plate has moved on and
 * every place is empty: 10 false pops in 1.8 s of a dish where one happened), and the middle speed as the measure of
 * movement (it hides the kicks: see kicksOf).
 *
 * docs/bubbles.md has what it reads on real dishes and what it cannot see.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { detectAutocrop } from './watchfootage.mjs';
import { findDisc, savePng } from './watchimage.mjs';
import { blinkWindows } from './watchblink.mjs';
import { defineWeights } from './watchweights.mjs';
import { hdrPlan, tonePre, late } from './watchhdr.mjs';

/** The stills' greatest width, and the followed frames' width and rate: how it is read, not a judgement, so not weights. */
export const STILL_W = 1280, TRACK_W = 640, TRACK_FPS = 30;
const ANG = 32, COS = Float64Array.from({ length: ANG }, (_, i) => Math.cos((2 * Math.PI * i) / ANG)), SIN = Float64Array.from({ length: ANG }, (_, i) => Math.sin((2 * Math.PI * i) / ANG));
const RHO = 0.05, NR = 33;
// How much of a cut body's circular arc must show before its fitted diameter can be trusted for `largest`.
// Calibrated on synthetic arcs (R = 20 and R = 50, 200 trials each with 0.5–1 px jitter or 2/3-lobe wobble)
// and on blurred H.264 (crf 28, gblur 1.5) discs: at 120° (a third of a circle, which is a quarter of a
// disc's width showing on a straight edge and below the 129° of a corner cut leaving two thirds of the width),
// R = 50 stays within 2.0% (p95) under 1 px jitter and 1.2% under H.264 blur; shorter arcs climb past 5–8%
// error, especially at small radii. The radial residual must stay within 1.5% of R: clean discs read
// 0.02–0.06%, 1 px wobble 0.33–0.55%, H.264 blur 0.55–0.62%, while a 1.2:1 oval already reads 1.84% and
// under-reads radius by 11%.
const CUT_MIN_ARC = Math.PI / 3, CUT_MAX_REL_RMS = 0.025;
const FIT_MIN_ARC = (2 * Math.PI) / 3, FIT_MIN_PTS = 20, FIT_MAX_REL_RMS = 0.015;
// Thin-wall tracing for foams and rafts (PLAN R-411). A cell packed against neighbours has the same colour on both
// sides of a thin wall, so outline() jumps over it. Morphological white/black top-hat isolates ridges and valleys
// thinner than twice the box radius; a frame counts as a foam or raft only when enclosed cells share real (un-bridged)
// wall pixels with neighbours (at least six packed cells, six shared edges, and 30% of their wall perimeter shared).
// Across 602 random interior Voronoi cells, roundness ranged 0.867–0.99 (median 0.959), so 0.85 keeps irregular cells.
const WALL_MIN_CELLS = 6, WALL_MIN_ROUND = 0.85, WALL_MIN_SHARED = 0.3, WALL_CELL_SHARED = 0.15, WALL_MIN_EDGE = 6, WALL_TH_PART = 0.35, WALL_MIN_HITS = 40;

export const bubblesWeights = defineWeights('bubbles', {
  moments: 8, levels: 14, levelMost: 0.05, minPx: 5, minShare: 0.006, maxShare: 0.45, round: 0.9, long: 2.2, edge: 0.05, same: 0.55, centred: 0.25, echo: 0.7,
  rimPx: 8, rimDeep: 0.8, disc: 0.05,
  windows: 2, windowSec: 5, followShare: 0.012, minSec: 0.4, eventLong: 1.5, kick: 0.006, kickTimes: 3, kickLeast: 0.2, clear: 0.06, hold: 0.45, gone: 0.3, reach: 0.02, joinSec: 1, grew: 0.4, cut: 0.12,
  step: 1.5,
});

const q = (v, p) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), x = p * (s.length - 1), i = Math.floor(x); return s[i] + (x - i) * ((s[i + 1] ?? s[i]) - s[i]); };
const med = v => q(v, 0.5);

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const CB = Float32Array.from({ length: 4097 }, (_, i) => Math.cbrt(i / 4096));

/** RGB bytes to Oklab planes, softened by a 3 by 3 (1 2 1) so that grain and blocks do not break an outline, and grey 0..1 as shown (not softened). */
export function planes(px, w, h) {
  const n = w * h, P = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], Y = new Float32Array(n), white = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const R = px[j], G = px[j + 1], B = px[j + 2], r = LIN[R], g = LIN[G], b = LIN[B];
    const l = CB[(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) * 4096 | 0], m = CB[(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) * 4096 | 0], s = CB[(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) * 4096 | 0];
    P[0][i] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    P[1][i] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    P[2][i] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    Y[i] = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
    white[i] = Math.min(R, G, B) >= 204 ? 1 : 0;
  }
  const t = new Float32Array(n);
  for (const a of P) {
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) t[i] = (a[x ? i - 1 : i] + 2 * a[i] + a[x < w - 1 ? i + 1 : i]) / 4;
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) a[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4;
  }
  return { w, h, P, Y, white };
}

const at = (I, w, h, x, y) => {
  x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = y0 * w + x0;
  return (I[p] * (1 - fx) + I[p + 1] * fx) * (1 - fy) + (I[p + w] * (1 - fx) + I[p + w + 1] * fx) * fy;
};

/** The outline's strength: how far the colour just outside differs from just inside, all the way round (the weakest quarter of the way). */
export function outline(img, b) {
  const { w, h, P } = img, R = Math.sqrt(b.a * b.b), e = Math.max(1.2, 0.08 * R) / R, D = new Float64Array(3 * ANG), M = [0, 0, 0], c = Math.cos(b.turn), s = Math.sin(b.turn);
  for (let k = 0; k < ANG; k++) {
    const ux = b.a * COS[k] * c - b.b * SIN[k] * s, uy = b.a * COS[k] * s + b.b * SIN[k] * c;
    for (let j = 0; j < 3; j++) { const d = at(P[j], w, h, b.x + ux * (1 + e), b.y + uy * (1 + e)) - at(P[j], w, h, b.x + ux * (1 - e), b.y + uy * (1 - e)); D[3 * k + j] = d; M[j] += d; }
  }
  const L = Math.hypot(...M); if (L < 1e-9) return { edge: 0, dir: [0, 0, 0] };
  const v = []; for (let k = 0; k < ANG; k++) v.push((D[3 * k] * M[0] + D[3 * k + 1] * M[1] + D[3 * k + 2] * M[2]) / L);
  return { edge: q(v, 0.25), dir: M.map(x => x / ANG) };
}

// Runs of one value joined into regions, both sides of a level at once.
function regions(on, w, h, S) {
  const { lab, par } = S; let n = 0;
  const root = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const v = on[i], l = x && on[i - 1] === v ? lab[i - 1] : -1, u = y && on[i - w] === v ? lab[i - w] : -1;
    if (l >= 0) { lab[i] = l; if (u >= 0 && u !== l) { const a = root(l), b = root(u); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } } }
    else if (u >= 0) lab[i] = u; else { par[n] = n; lab[i] = n++; }
  }
  for (let i = 0; i < n; i++) par[i] = root(i);
  return n;
}

/** Every closed round-ish outline in a frame: { x, y, a, b, turn, edge, round } in pixels, best first, no two the same body. */
export function findBodies(img, o = bubblesWeights(), dish = null, minShare = o.minShare) {
  return scanBodies(img, o, dish, minShare, false).bodies;
}

// One level-cut pass for whole bodies, and optionally for bodies cut by the frame border (PLAN R-415).
// Cut bodies stay out of `bodies` (and so out of roundness, rim, width percentiles and tracking) because
// those need the whole outline; they only feed `cover`, `cut` and — when enough of the arc shows — `largest`.
function scanBodies(img, o, dish, minShare, wantCut) {
  const { w, h, P } = img, n = w * h, S = findBodies.s?.n === n ? findBodies.s : (findBodies.s = { n, lab: new Int32Array(n), par: new Int32Array(n), on: new Uint8Array(n), x0: new Int32Array(n), x1: new Int32Array(n), y0: new Int32Array(n), y1: new Int32Array(n), c: new Int32Array(n) });
  const found = [], cutFound = [], most = o.maxShare * Math.max(w, h), least = Math.PI * (Math.max(o.minPx, minShare * (dish ? 2 * dish.r : w)) / 2) ** 2;
  for (const I of P) {
    // The whole range, not its middle 98%: one bubble on a plain ground is under a hundredth of the picture.
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (I[i] < lo) lo = I[i]; if (I[i] > hi) hi = I[i]; }
    if (hi - lo < o.edge) continue;
    const step = Math.min(o.levelMost, Math.max(o.edge / 2, (hi - lo) / (o.levels + 1)));
    for (let t = lo + step / 2; t < hi; t += step) {
      for (let i = 0; i < n; i++) S.on[i] = I[i] > t ? 1 : 0;
      const m = regions(S.on, w, h, S), { x0, x1, y0, y1, c, lab, par } = S;
      for (let k = 0; k < m; k++) { x0[k] = w; x1[k] = -1; y0[k] = h; y1[k] = -1; c[k] = 0; }
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const k = lab[i] = par[lab[i]]; if (x < x0[k]) x0[k] = x; if (x > x1[k]) x1[k] = x; if (y < y0[k]) y0[k] = y; y1[k] = y; c[k]++; }
      for (let k = 0; k < m; k++) {
        if (par[k] !== k || c[k] < 6) continue;
        const onEdge = x0[k] === 0 || y0[k] === 0 || x1[k] === w - 1 || y1[k] === h - 1;
        const bw = x1[k] - x0[k] + 1, bh = y1[k] - y0[k] + 1;
        if (onEdge) {
          if (!wantCut || c[k] < Math.max(12, 0.2 * least) || bw < o.minPx - 1 || bh < o.minPx - 1 || bw > most || bh > most) continue;
          const cb = cutCandidate(img, I, t, lab, k, x0[k], y0[k], bw, bh, c[k], most, o, dish);
          if (cb) cutFound.push(cb);
          continue;
        }
        if (bw < o.minPx - 1 || bh < o.minPx - 1 || bw > most || bh > most || bw > 2.5 * bh || bh > 2.5 * bw || (bw * bh < 4 * least && c[k] < 0.3 * bw * bh)) continue;
        const b = shape(lab, w, k, x0[k], y0[k], bw, bh);
        if (!b || b.area < least || b.round < o.round || b.a > o.long * b.b) continue;
        const e = outline(img, b); if (e.edge < o.edge) continue;
        if (dish && Math.hypot(b.x - dish.cx, b.y - dish.cy) + b.b > dish.r * 0.985) continue;
        found.push({ ...b, ...e, score: e.edge * (b.round - 0.6) });
      }
    }
  }
  found.sort((p, r) => r.score - p.score);
  // Two outlines share over `same` only when their sizes and centres are close: only those are compared, by size (in octaves) and place.
  const keep = [], bins = new Map();
  for (const b of found) {
    const R = Math.sqrt(b.a * b.b), z = Math.floor(Math.log2(R)); let twin = false;
    for (let s = z - 1; s <= z + 1 && !twin; s++) { const c = 2 ** (s + 1), X = Math.floor(b.x / c), Y = Math.floor(b.y / c); for (let y = Y - 1; y <= Y + 1 && !twin; y++) for (let x = X - 1; x <= X + 1 && !twin; x++) twin = (bins.get(`${s} ${x} ${y}`) ?? []).some(k => overlap(k, b) > o.same); }
    if (twin) continue;
    keep.push(b); const c = 2 ** (z + 1), key = `${z} ${Math.floor(b.x / c)} ${Math.floor(b.y / c)}`; if (bins.has(key)) bins.get(key).push(b); else bins.set(key, [b]);
  }
  const bodies = oneEach(img, keep, o);
  const wc = wallCells(img, o, dish, minShare, S);
  const cutBodies = wantCut ? dedupeCut(cutFound, keep, o) : [];
  if (!wc) return { bodies, cutBodies, walls: null };
  // Drop stray outline detections that overlap the packed cell web, while keeping any separate bubble outside a raft.
  const traced = wc.cells.map(b => ({ ...b, ...rimOf(img, b, o) }));
  const keepSep = bodies.filter(b => !traced.some(c => overlap(b, c) > 0.2 || (Math.hypot(c.x - b.x, c.y - b.y) < Math.max(b.a, b.b) && b.area > 0.5 * c.area)));
  return { bodies: [...keepSep, ...traced].sort((p, r) => r.score - p.score), cutBodies, walls: wc.kind };
}

// Separable O(n) sliding-window min/max (monotonic deque) for morphological white/black top-hat.
function minMaxRow(src, tmp, w, h, r, isMax, qi) {
  for (let y = 0; y < h; y++) {
    const off = y * w, lim = Math.min(w, r); let head = 0, tail = 0;
    if (isMax) {
      for (let i = 0; i < lim; i++) { const v = src[off + i]; while (tail > head && v >= src[off + qi[tail - 1]]) tail--; qi[tail++] = i; }
      for (let i = 0; i < w; i++) { if (i + r < w) { const v = src[off + i + r]; while (tail > head && v >= src[off + qi[tail - 1]]) tail--; qi[tail++] = i + r; } if (qi[head] < i - r) head++; tmp[off + i] = src[off + qi[head]]; }
    } else {
      for (let i = 0; i < lim; i++) { const v = src[off + i]; while (tail > head && v <= src[off + qi[tail - 1]]) tail--; qi[tail++] = i; }
      for (let i = 0; i < w; i++) { if (i + r < w) { const v = src[off + i + r]; while (tail > head && v <= src[off + qi[tail - 1]]) tail--; qi[tail++] = i + r; } if (qi[head] < i - r) head++; tmp[off + i] = src[off + qi[head]]; }
    }
  }
}
function minMaxCol(tmp, out, w, h, r, isMax, qi) {
  for (let x = 0; x < w; x++) {
    const lim = Math.min(h, r); let head = 0, tail = 0;
    if (isMax) {
      for (let i = 0; i < lim; i++) { const v = tmp[i * w + x]; while (tail > head && v >= tmp[qi[tail - 1] * w + x]) tail--; qi[tail++] = i; }
      for (let i = 0; i < h; i++) { if (i + r < h) { const v = tmp[(i + r) * w + x]; while (tail > head && v >= tmp[qi[tail - 1] * w + x]) tail--; qi[tail++] = i + r; } if (qi[head] < i - r) head++; out[i * w + x] = tmp[qi[head] * w + x]; }
    } else {
      for (let i = 0; i < lim; i++) { const v = tmp[i * w + x]; while (tail > head && v <= tmp[qi[tail - 1] * w + x]) tail--; qi[tail++] = i; }
      for (let i = 0; i < h; i++) { if (i + r < h) { const v = tmp[(i + r) * w + x]; while (tail > head && v <= tmp[qi[tail - 1] * w + x]) tail--; qi[tail++] = i + r; } if (qi[head] < i - r) head++; out[i * w + x] = tmp[qi[head] * w + x]; }
    }
  }
}
function morphHat(L, w, h, r, bright, ws) {
  minMaxRow(L, ws.tmp, w, h, r, !bright, ws.qi); minMaxCol(ws.tmp, ws.a, w, h, r, !bright, ws.qi);
  minMaxRow(ws.a, ws.tmp, w, h, r, bright, ws.qi); minMaxCol(ws.tmp, ws.b, w, h, r, bright, ws.qi);
  for (let i = 0; i < w * h; i++) ws.a[i] = bright ? L[i] - ws.b[i] : ws.b[i] - L[i];
  return ws.a;
}
// 3x3 binary closing seals 1–2 px breaks in a thin wall without thickening solid wall segments.
function closeBin(on, w, h, tmp, out) {
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    tmp[i] = (on[i] || (x && on[i - 1]) || (x < w - 1 && on[i + 1]) || (y && on[i - w]) || (y < h - 1 && on[i + w]) || (x && y && on[i - w - 1]) || (x < w - 1 && y && on[i - w + 1]) || (x && y < h - 1 && on[i + w - 1]) || (x < w - 1 && y < h - 1 && on[i + w + 1])) ? 1 : 0;
  }
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
    out[i] = (tmp[i] && (!x || tmp[i - 1]) && (x === w - 1 || tmp[i + 1]) && (!y || tmp[i - w]) && (y === h - 1 || tmp[i + w]) && (!x || !y || tmp[i - w - 1]) && (x === w - 1 || !y || tmp[i - w + 1]) && (!x || y === h - 1 || tmp[i + w - 1]) && (x === w - 1 || y === h - 1 || tmp[i + w + 1])) ? 1 : 0;
  }
}
function statsShape(A, sx, sy, xx, yy, xy) {
  if (!A) return null;
  const mx = sx / A, my = sy / A, u = xx / A - mx * mx + 1 / 12, v = yy / A - my * my + 1 / 12, c = xy / A - mx * my, det = u * v - c * c;
  if (!(det > 0)) return null;
  const m = (u + v) / 2, d = Math.sqrt(((u - v) / 2) ** 2 + c * c), a = 2 * Math.sqrt(m + d), b = 2 * Math.sqrt(Math.max(1e-6, m - d)), f = Math.sqrt(A / (Math.PI * a * b));
  return { x: mx, y: my, a: a * f, b: b * f, turn: 0.5 * Math.atan2(2 * c, u - v), area: A, round: A / (4 * Math.PI * Math.sqrt(det)) };
}

/** Cells separated by thin shared walls (bright ridges or dark valleys) when the frame is a foam or raft, else null. */
function wallCells(img, o, dish, minShare, S) {
  const { w, h, P } = img, n = w * h, L = P[0];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (L[i] < lo) lo = L[i]; if (L[i] > hi) hi = L[i]; }
  if (hi - lo < o.edge) return null;
  const r = Math.max(3, Math.min(10, Math.round(w / 160)));
  const ws = wallCells.s?.n === n ? wallCells.s : (wallCells.s = { n, tmp: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n), qi: new Int32Array(Math.max(w, h) + 32), wall: new Uint8Array(n), closed: new Uint8Array(n), inv: new Uint8Array(n), ctmp: new Uint8Array(n), own: new Int32Array(n), dist: new Uint8Array(n), q: new Int32Array(n), bins: new Int32Array(100) });
  const { wall, closed, inv, ctmp, own, dist, q: queue, bins } = ws, { lab, par, x0, x1, y0, y1, c: cnts } = S;
  const least = Math.PI * (Math.max(o.minPx, minShare * (dish ? 2 * dish.r : w)) / 2) ** 2, most = o.maxShare * Math.max(w, h);
  let best = null;
  for (const bright of [true, false]) {
    const hat = morphHat(L, w, h, r, bright, ws);
    bins.fill(0); let cnt = 0;
    for (let i = 0; i < n; i++) if (hat[i] > o.edge) { bins[Math.min(99, (hat[i] * 100) | 0)]++; cnt++; }
    if (cnt < WALL_MIN_HITS) continue;
    let acc = 0, p75 = o.edge;
    for (let k = 0; k < 100; k++) { acc += bins[k]; if (acc >= 0.75 * cnt) { p75 = (k + 0.5) / 100; break; } }
    const th = Math.max(o.edge, WALL_TH_PART * p75);
    for (let i = 0; i < n; i++) wall[i] = hat[i] >= th ? 1 : 0;
    closeBin(wall, w, h, ctmp, closed);
    for (let i = 0; i < n; i++) inv[i] = closed[i] ? 0 : 1;
    const m = regions(inv, w, h, S);
    for (let k = 0; k < m; k++) { x0[k] = w; x1[k] = -1; y0[k] = h; y1[k] = -1; cnts[k] = 0; }
    const sx = new Float64Array(m), sy = new Float64Array(m), xx = new Float64Array(m), yy = new Float64Array(m), xy = new Float64Array(m);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!inv[i]) continue;
      const k = lab[i] = par[lab[i]];
      if (x < x0[k]) x0[k] = x; if (x > x1[k]) x1[k] = x; if (y < y0[k]) y0[k] = y; y1[k] = y;
      cnts[k]++; sx[k] += x; sy[k] += y; xx[k] += x * x; yy[k] += y * y; xy[k] += x * y;
    }
    const cand = [], remap = new Int32Array(m).fill(-1);
    for (let k = 0; k < m; k++) {
      if (par[k] !== k || cnts[k] < least) continue;
      if (x0[k] === 0 || y0[k] === 0 || x1[k] === w - 1 || y1[k] === h - 1) continue;
      const bw = x1[k] - x0[k] + 1, bh = y1[k] - y0[k] + 1;
      if (bw < o.minPx - 1 || bh < o.minPx - 1 || bw > most || bh > most) continue;
      const b = statsShape(cnts[k], sx[k], sy[k], xx[k], yy[k], xy[k]);
      if (!b || b.round < WALL_MIN_ROUND || b.a > o.long * b.b) continue;
      if (dish && Math.hypot(b.x - dish.cx, b.y - dish.cy) + b.b > dish.r * 0.985) continue;
      remap[k] = cand.length; cand.push(b);
    }
    if (cand.length < WALL_MIN_CELLS) continue;
    // Propagate each cell across the wall pixels up to r+1 so opposite sides meet at the wall midline (and never leak outside a raft).
    own.fill(-1); dist.fill(0); let qh = 0, qt = 0;
    for (let i = 0; i < n; i++) if (inv[i] && remap[lab[i]] >= 0) own[i] = remap[lab[i]];
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!closed[i]) continue;
      let c = -1;
      if (x && inv[i - 1] && own[i - 1] >= 0) c = own[i - 1];
      else if (x < w - 1 && inv[i + 1] && own[i + 1] >= 0) c = own[i + 1];
      else if (y && inv[i - w] && own[i - w] >= 0) c = own[i - w];
      else if (y < h - 1 && inv[i + w] && own[i + w] >= 0) c = own[i + w];
      if (c >= 0) { own[i] = c; dist[i] = 1; queue[qt++] = i; }
    }
    while (qh < qt) {
      const i = queue[qh++], d = dist[i]; if (d >= r + 1) continue;
      const x = i % w, y = (i / w) | 0, c = own[i];
      if (x && closed[i - 1] && own[i - 1] < 0) { own[i - 1] = c; dist[i - 1] = d + 1; queue[qt++] = i - 1; }
      if (x < w - 1 && closed[i + 1] && own[i + 1] < 0) { own[i + 1] = c; dist[i + 1] = d + 1; queue[qt++] = i + 1; }
      if (y && closed[i - w] && own[i - w] < 0) { own[i - w] = c; dist[i - w] = d + 1; queue[qt++] = i - w; }
      if (y < h - 1 && closed[i + w] && own[i + w] < 0) { own[i + w] = c; dist[i + w] = d + 1; queue[qt++] = i + w; }
    }
    // Count only un-bridged wall pixels meeting another cell so separate rims 1–2 px apart closed by closeBin do not pass.
    const nc = cand.length, wallTot = new Int32Array(nc), wallSh = new Int32Array(nc), edges = new Set(), hats = Array.from({ length: nc }, () => []);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!closed[i] || own[i] < 0) continue;
      const c = own[i]; let hit = 0;
      if (wall[i]) {
        const chk = j => { if (own[j] >= 0 && own[j] !== c && (wall[j] || !closed[j])) { hit = 1; const d = own[j]; edges.add(c < d ? c * nc + d : d * nc + c); } };
        if (x) chk(i - 1); if (x < w - 1) chk(i + 1); if (y) chk(i - w); if (y < h - 1) chk(i + w);
      }
      if (hit) { wallSh[c]++; hats[c].push(hat[i]); }
      if (dist[i] === 1) wallTot[c]++;
    }
    let shSum = 0, totSum = 0, packed = 0;
    for (let c = 0; c < nc; c++) { shSum += wallSh[c]; totSum += wallTot[c]; if (wallTot[c] && wallSh[c] >= WALL_CELL_SHARED * wallTot[c]) packed++; }
    const shFrac = totSum ? shSum / totSum : 0;
    if (packed < WALL_MIN_CELLS || edges.size < WALL_MIN_EDGE || shFrac < WALL_MIN_SHARED) continue;
    if (best && (packed < best.packed || (packed === best.packed && edges.size <= best.edges))) continue;
    // Re-measure each cell including its owned half of the shared wall so cell widths stay unbiased by wall thickness.
    const fA = new Int32Array(nc), fsx = new Float64Array(nc), fsy = new Float64Array(nc), fxx = new Float64Array(nc), fyy = new Float64Array(nc), fxy = new Float64Array(nc);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const c = own[i]; if (c < 0) continue;
      fA[c]++; fsx[c] += x; fsy[c] += y; fxx[c] += x * x; fyy[c] += y * y; fxy[c] += x * y;
    }
    const cells = [];
    for (let c = 0; c < nc; c++) {
      if (!wallSh[c]) continue;
      const b = statsShape(fA[c], fsx[c], fsy[c], fxx[c], fyy[c], fxy[c]) ?? cand[c];
      const e = hats[c].length ? q(hats[c], 0.25) : th;
      cells.push({ ...b, edge: e, dir: [bright ? e : -e, 0, 0], score: e * (b.round - 0.6) });
    }
    best = { kind: bright ? 'bright' : 'dark', packed, edges: edges.size, cells };
  }
  return best;
}

function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-14) return null;
    for (let j = i + 1; j < 3; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k < 4; k++) M[j][k] -= f * M[i][k]; }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) { let s = M[i][3]; for (let j = i + 1; j < 3; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

// Taubin algebraic fit followed by Levenberg-Marquardt orthogonal-distance refinement: avoids the
// small-radius bias of Kasa's fit on short arcs while staying fast (a 3x3 solve per step).
function fitCircle(pts) {
  const n = pts.length;
  if (n < 8) return null;
  let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= n; my /= n;
  let Mxx = 0, Myy = 0, Mxy = 0, Mxz = 0, Myz = 0, Mzz = 0;
  for (const p of pts) { const x = p[0] - mx, y = p[1] - my, z = x * x + y * y; Mxx += x * x; Myy += y * y; Mxy += x * y; Mxz += x * z; Myz += y * z; Mzz += z * z; }
  Mxx /= n; Myy /= n; Mxy /= n; Mxz /= n; Myz /= n; Mzz /= n;
  const Mz = Mxx + Myy, Cov = Mxx * Myy - Mxy * Mxy, VarZ = Mzz - Mz * Mz;
  const c2 = -3 * Mz * Mz - Mzz, c1 = Mzz * Mz - Mz ** 3 + 4 * Cov * Mz - Mxz * Mxz - Myz * Myz;
  const c0 = Mxz * (Mxz * Myy - Myz * Mxy) + Myz * (Myz * Mxx - Mxz * Mxy) - VarZ * Cov;
  let xnew = 0, ynew = 1e20;
  for (let i = 0; i < 20; i++) {
    const yold = ynew; ynew = c0 + xnew * (c1 + xnew * (c2 + xnew * 4 * Mz));
    if (Math.abs(ynew) > Math.abs(yold)) { xnew = 0; break; }
    const dy = c1 + xnew * (2 * c2 + xnew * 12 * Mz); if (!dy) break;
    const xold = xnew; xnew = xold - ynew / dy; if (Math.abs((xnew - xold) / (xnew || 1)) < 1e-12) break;
  }
  const det = xnew * xnew - xnew * Mz + Cov;
  let cx = mx, cy = my, R = Math.sqrt(Mz);
  if (Math.abs(det) > 1e-12) { const X = (Mxz * (Myy - xnew) - Myz * Mxy) / (2 * det), Y = (Myz * (Mxx - xnew) - Mxz * Mxy) / (2 * det); cx = mx + X; cy = my + Y; R = Math.sqrt(X * X + Y * Y + Mz + 2 * xnew); }
  if (!Number.isFinite(R) || R <= 0) return null;
  const cost = (a, b, r) => { let s = 0; for (const p of pts) { const e = Math.hypot(p[0] - a, p[1] - b) - r; s += e * e; } return s; };
  let lam = 1e-3, err = cost(cx, cy, R);
  for (let it = 0; it < 30; it++) {
    const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
    for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy, d = Math.hypot(dx, dy) || 1e-9, e = d - R, j0 = -dx / d, j1 = -dy / d; H[0][0] += j0 * j0; H[0][1] += j0 * j1; H[0][2] -= j0; H[1][1] += j1 * j1; H[1][2] -= j1; H[2][2] += 1; g[0] += j0 * e; g[1] += j1 * e; g[2] -= e; }
    H[1][0] = H[0][1]; H[2][0] = H[0][2]; H[2][1] = H[1][2];
    const step = solve3(H.map((r, i) => r.map((v, j) => (i === j ? v * (1 + lam) + 1e-9 : v))), g.map(v => -v));
    if (!step) break;
    const nc = cx + step[0], ny = cy + step[1], nr = R + step[2];
    if (nr > 0 && Number.isFinite(nr)) { const ne = cost(nc, ny, nr); if (ne < err) { cx = nc; cy = ny; R = nr; err = ne; lam = Math.max(1e-9, lam * 0.3); if (Math.hypot(...step) < 1e-4) break; continue; } }
    lam *= 5; if (lam > 1e9) break;
  }
  const rms = Math.sqrt(err / n);
  const ang = pts.map(p => Math.atan2(p[1] - cy, p[0] - cx)).sort((a, b) => a - b);
  let maxGap = 2 * Math.PI - (ang[n - 1] - ang[0]); for (let i = 1; i < n; i++) maxGap = Math.max(maxGap, ang[i] - ang[i - 1]);
  return { cx, cy, r: R, rms, relRms: rms / R, span: 2 * Math.PI - maxGap };
}

function arcOutline(img, pts, cx, cy, R) {
  const { w, h, P } = img, step = Math.max(1.2, 0.08 * R), D = [], M = [0, 0, 0], stride = Math.max(1, Math.floor(pts.length / ANG));
  for (let i = 0; i < pts.length; i += stride) {
    const [px, py] = pts[i], dl = Math.hypot(px - cx, py - cy) || 1, nx = (px - cx) / dl, ny = (py - cy) / dl;
    const ox = px + nx * step, oy = py + ny * step, ix = px - nx * step, iy = py - ny * step;
    if (ox < 0 || oy < 0 || ox >= w || oy >= h || ix < 0 || iy < 0 || ix >= w || iy >= h) continue;
    const d = [0, 1, 2].map(j => at(P[j], w, h, ox, oy) - at(P[j], w, h, ix, iy));
    D.push(d); for (let j = 0; j < 3; j++) M[j] += d[j];
  }
  const L = Math.hypot(...M); if (D.length < 4 || L < 1e-9) return { edge: 0, dir: [0, 0, 0] };
  return { edge: q(D.map(d => (d[0] * M[0] + d[1] * M[1] + d[2] * M[2]) / L), 0.25), dir: M.map(v => v / D.length) };
}

// Inspect a region touching the frame border. Separating 8-connected boundary chains splits a cut ring's
// outer convex arc from its inner concave arc (and from any closed glint hole).
function cutCandidate(img, I, t, lab, k, X, Y, bw, bh, count, most, o, dish) {
  const { w, h } = img, bmap = new Int32Array(bw * bh).fill(-1), bpts = [];
  for (let yy = Y; yy < Y + bh; yy++) for (let xx = X; xx < X + bw; xx++) {
    const i = yy * w + xx; if (lab[i] !== k) continue;
    const edges = [];
    if (xx > 0 && lab[i - 1] !== k) edges.push([-1, 0]);
    if (xx < w - 1 && lab[i + 1] !== k) edges.push([1, 0]);
    if (yy > 0 && lab[i - w] !== k) edges.push([0, -1]);
    if (yy < h - 1 && lab[i + w] !== k) edges.push([0, 1]);
    if (!edges.length) continue;
    bmap[(yy - Y) * bw + (xx - X)] = bpts.length;
    bpts.push({ x: xx, y: yy, edges, border: xx <= 1 || yy <= 1 || xx >= w - 2 || yy >= h - 2 });
  }
  const seen = new Uint8Array(bpts.length), chains = [];
  for (let si = 0; si < bpts.length; si++) {
    if (seen[si]) continue;
    const stk = [si], comp = []; seen[si] = 1; let touches = false;
    while (stk.length) {
      const idx = stk.pop(); comp.push(bpts[idx]); if (bpts[idx].border) touches = true;
      const px = bpts[idx].x - X, py = bpts[idx].y - Y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = px + dx, ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue;
        const ni = bmap[ny * bw + nx];
        if (ni >= 0 && !seen[ni]) { seen[ni] = 1; stk.push(ni); }
      }
    }
    chains.push({ comp, touches });
  }
  let best = null;
  for (let ci = 0; ci < chains.length; ci++) {
    const { comp, touches } = chains[ci];
    if (!touches || comp.length < 6) continue;
    const pts = [];
    for (const bp of comp) {
      if (bp.border) continue;
      const i = bp.y * w + bp.x, v = I[i] - t;
      for (const [dx, dy] of bp.edges) {
        const vn = I[i + dy * w + dx] - t;
        const f = v !== vn ? Math.min(1, Math.max(0, v / (v - vn))) : 0.5;
        pts.push([bp.x + dx * f, bp.y + dy * f, dx, dy]);
      }
    }
    if (pts.length < 8) continue;
    const fit = fitCircle(pts);
    if (!fit || fit.r > most || fit.span < CUT_MIN_ARC || (fit.relRms > CUT_MAX_REL_RMS && fit.rms > 0.5)) continue;
    // Convexity rejects the background region and the inner arc of a cut ring (both curve away from the region).
    let conv = 0; for (const p of pts) if ((p[0] - fit.cx) * p[2] + (p[1] - fit.cy) * p[3] > 0) conv++;
    if (conv / pts.length < 0.85) continue;
    // A round dish's own edge is never a cut body.
    if (dish && pts.some(p => Math.hypot(p[0] - dish.cx, p[1] - dish.cy) > dish.r * 0.985)) continue;
    const e = arcOutline(img, pts, fit.cx, fit.cy, fit.r);
    if (e.edge < o.edge) continue;
    const rx0 = Math.max(0, Math.floor(fit.cx - fit.r)), rx1 = Math.min(w - 1, Math.ceil(fit.cx + fit.r));
    const ry0 = Math.max(0, Math.floor(fit.cy - fit.r)), ry1 = Math.min(h - 1, Math.ceil(fit.cy + fit.r));
    let inCirc = 0, hit = 0;
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
      if (Math.hypot(x - fit.cx, y - fit.cy) <= fit.r - 0.5) { inCirc++; if (lab[y * w + x] === k) hit++; }
    }
    const fill = inCirc ? hit / inCirc : 0, outFrac = Math.max(0, count - hit - pts.length) / count;
    if (fill < 0.15 || outFrac >= 0.05) continue;
    // A hollow cut ring has a second boundary chain strictly inside the fitted circle (its inner rim or a hole).
    const ring = fill < 0.85 && chains.some((ch, j) => j !== ci && ch.comp.length >= 6 && ch.comp.every(bp => Math.hypot(bp.x - fit.cx, bp.y - fit.cy) < fit.r * 0.98));
    if (fill < 0.85 && !ring) continue;
    const score = e.edge * (1 - 10 * fit.relRms);
    if (best && score <= best.score) continue;
    const sure = fit.span >= FIT_MIN_ARC && pts.length >= FIT_MIN_PTS && fit.relRms <= FIT_MAX_REL_RMS;
    let mask = null;
    if (!ring) {
      mask = new Uint8Array(bw * bh);
      for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) if (lab[(Y + yy) * w + X + xx] === k) mask[yy * bw + xx] = 1;
    }
    best = { x: fit.cx, y: fit.cy, r: fit.r, arc: fit.span, err: fit.relRms, fit: sure, ring, edge: e.edge, dir: e.dir, score, x0: X, y0: Y, bw, bh, mask, area: ring ? inCirc : count };
  }
  return best;
}

function dedupeCut(found, whole, o) {
  found.sort((p, r) => r.score - p.score);
  const asCircle = b => ({ x: b.x, y: b.y, a: b.r, b: b.r }), keep = [];
  for (const b of found) {
    const c = asCircle(b);
    if (keep.some(k => overlap(asCircle(k), c) > o.same) || whole.some(k => overlap(k, c) > o.same)) continue;
    keep.push(b);
  }
  // Same concentric merging as oneEach: largest first, so a cut ring keeps its outer size and swallows its middle.
  const alike = (k, b) => Math.hypot(k.x - b.x, k.y - b.y) < 0.12 * k.r && k.dir[0] * b.dir[0] + k.dir[1] * b.dir[1] + k.dir[2] * b.dir[2] > 0.8 * Math.hypot(...k.dir) * Math.hypot(...b.dir);
  keep.sort((p, r) => r.r - p.r);
  const out = [];
  for (const b of keep) {
    const over = out.find(k => Math.hypot(k.x - b.x, k.y - b.y) < o.centred * k.r && b.r <= k.r && (b.r > o.echo * k.r || k.ring || b.r < 0.35 * k.r || alike(k, b)));
    if (over) { if (over.edge < 0.35 * b.edge && !over.ring && b.r > o.echo * over.r) out[out.indexOf(over)] = b; continue; }
    out.push(b);
  }
  return out;
}

// A region with its holes filled, as an ellipse of the same spread; `round` is 1 for any ellipse and less for any other shape.
let box = new Uint8Array(0), stack = new Int32Array(0);
function shape(lab, w, k, X, Y, bw, bh) {
  const W = bw + 2, H = bh + 2, N = W * H; if (box.length < N) { box = new Uint8Array(N); stack = new Int32Array(N); }
  box.fill(0, 0, N);
  for (let y = 0; y < bh; y++) for (let x = 0, i = (Y + y) * w + X, j = (y + 1) * W + 1; x < bw; x++, i++, j++) if (lab[i] === k) box[j] = 1;
  let top = 0; stack[top++] = 0; box[0] = 2;
  while (top) { const p = stack[--top], x = p % W; if (x && !box[p - 1]) { box[p - 1] = 2; stack[top++] = p - 1; } if (x < W - 1 && !box[p + 1]) { box[p + 1] = 2; stack[top++] = p + 1; } if (p >= W && !box[p - W]) { box[p - W] = 2; stack[top++] = p - W; } if (p < N - W && !box[p + W]) { box[p + W] = 2; stack[top++] = p + W; } }
  let A = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) if (box[j] !== 2) { A++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; }
  if (!A) return null;
  const mx = sx / A, my = sy / A, u = xx / A - mx * mx + 1 / 12, v = yy / A - my * my + 1 / 12, c = xy / A - mx * my, det = u * v - c * c;
  if (!(det > 0)) return null;
  const m = (u + v) / 2, d = Math.sqrt(((u - v) / 2) ** 2 + c * c), a = 2 * Math.sqrt(m + d), b = 2 * Math.sqrt(Math.max(1e-6, m - d)), f = Math.sqrt(A / (Math.PI * a * b));
  return { x: X + mx - 1, y: Y + my - 1, a: a * f, b: b * f, turn: 0.5 * Math.atan2(2 * c, u - v), area: A, round: A / (4 * Math.PI * Math.sqrt(det)) };
}

// How much two bodies share, as circles of their own area: shared over both.
function overlap(p, r) {
  const R = Math.sqrt(p.a * p.b), S = Math.sqrt(r.a * r.b), d = Math.hypot(p.x - r.x, p.y - r.y);
  if (d >= R + S) return 0;
  const lo = Math.min(R, S), hi = Math.max(R, S);
  if (d <= hi - lo) return (lo / hi) ** 2;
  const A = R * R * Math.acos((d * d + R * R - S * S) / (2 * d * R)) + S * S * Math.acos((d * d + S * S - R * R) / (2 * d * S)) - 0.5 * Math.sqrt((-d + R + S) * (d + R - S) * (d - R + S) * (d + R + S));
  return A / (Math.PI * (R * R + S * S) - A);
}
export { overlap };

/**
 * A bubble has more than one closed outline: its rim's outside, its rim's inside, its glint. Those that share a centre
 * are one body when the bigger has a rim, when the two are nearly the same size, when both are steps of one soft edge,
 * or when the smaller is a glint.
 * What is left inside a bigger body with no rim to explain it is a body of its own (a drop riding in a drop).
 */
function oneEach(img, list, o) {
  // A soft-edged drop is closed at many levels: outlines on one centre across which the colour changes the same way are one edge.
  const alike = (k, b) => Math.hypot(k.x - b.x, k.y - b.y) < 0.12 * Math.sqrt(k.a * k.b) && k.dir[0] * b.dir[0] + k.dir[1] * b.dir[1] + k.dir[2] * b.dir[2] > 0.8 * Math.hypot(...k.dir) * Math.hypot(...b.dir);
  const R = b => Math.sqrt(b.a * b.b), big = [...list].sort((p, r) => R(r) - R(p)), out = [];
  for (const b of big) {
    const over = out.find(k => Math.hypot(k.x - b.x, k.y - b.y) < o.centred * R(k) && R(b) <= R(k) && (R(b) > o.echo * R(k) || k.rim?.kind || R(b) < 0.35 * R(k) || alike(k, b)));
    if (over) { if (over.edge < 0.35 * b.edge && !over.rim?.kind && R(b) > o.echo * R(over)) out[out.indexOf(over)] = { ...b, ...rimOf(img, b, o) }; continue; }
    out.push({ ...b, ...rimOf(img, b, o) });
  }
  return out;
}

/** The mean ring of grey (and of whiteness) at each share of the radius, 0 to 1.6. */
export function profile(img, b) {
  const { w, h, Y } = img, c = Math.cos(b.turn), s = Math.sin(b.turn), L = [], v = new Float64Array(ANG);
  for (let r = 0; r < NR; r++) {
    let n = 0;
    for (let k = 0; k < ANG; k++) {
      const x = b.x + r * RHO * (b.a * COS[k] * c - b.b * SIN[k] * s), y = b.y + r * RHO * (b.a * COS[k] * s + b.b * SIN[k] * c);
      if (x >= 0 && y >= 0 && x < w && y < h) v[n++] = at(Y, w, h, x, y);
    }
    L.push(n < ANG / 3 ? null : med(Array.from(v.subarray(0, n))));
  }
  return L;
}

/**
 * The rim, read from that profile. The ground is the light from 1.25 to 1.5 radii out, the middle the inner 0.3. The
 * rim is the darkest (or lightest) ring between half way out and just past the outline that is darker (lighter) than
 * both; its width runs between where the light is half way back to the ground and half way back to the middle.
 */
export function rimOf(img, b, o = bubblesWeights()) {
  const L = profile(img, b), mean = (p, r) => { const v = L.slice(Math.round(p / RHO), Math.round(r / RHO) + 1).filter(x => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const ground = mean(1.25, 1.5), centre = mean(0, 0.3), R = Math.sqrt(b.a * b.b);
  const out = { ground, centre, centreRatio: ground == null ? null : centre / Math.max(0.02, ground), rim: null };
  if (R < o.rimPx || ground == null) return out;
  let best = null;
  for (const sign of [1, -1]) {
    const S = L.map(v => (v == null ? null : sign * v)), g = sign * ground;
    let k = -1; for (let i = Math.round(0.5 / RHO); i <= Math.round(1.1 / RHO); i++) if (S[i] != null && (k < 0 || S[i] < S[k])) k = i;
    if (k < 0) continue;
    // The near side of the middle is the lightest (darkest) ring inside the rim, so that a glint off centre does not hide a rim.
    let inner = -Infinity; for (let i = 0; i < k; i++) inner = Math.max(inner, S[i]);
    const dG = g - S[k], dI = inner - S[k], deep = Math.min(dG, dI);
    const lo = sign > 0 ? L[k] / Math.max(0.02, Math.min(ground, inner)) : Math.max(ground, -inner) / Math.max(0.02, L[k]);
    if (!(deep > 0.03) || lo > o.rimDeep) continue;
    const cross = (from, step, to) => { for (let i = from; i + step >= 0 && i + step < NR; i += step) { if (S[i + step] == null) return null; if (S[i + step] >= to) return (i + step * (to - S[i]) / (S[i + step] - S[i])) * RHO; } return null; };
    const outer = cross(k, 1, S[k] + dG / 2), inn = cross(k, -1, S[k] + dI / 2);
    if (outer == null || inn == null) continue;
    if (!best || deep > best.deep) best = { kind: sign > 0 ? 'dark' : 'bright', width: (outer - inn) / outer, light: L[k] / Math.max(0.02, ground), deep, inner: inn };
  }
  if (best) { const { deep, ...r } = best; out.rim = r; }
  return out;
}

/** What the inside looks like: the share of it that is flat white, the biggest bright spot and how far off centre it sits, and its mean colour. */
export function insideOf(img, b) {
  const { w, h, white, P } = img, r = Math.ceil(Math.max(b.a, b.b)), c = Math.cos(b.turn), s = Math.sin(b.turn);
  let n = 0, m = 0, sx = 0, sy = 0; const col = [0, 0, 0], round = [0, 0, 0]; let g = 0;
  for (let y = Math.max(0, Math.floor(b.y - 1.5 * r)); y <= Math.min(h - 1, b.y + 1.5 * r); y++) for (let x = Math.max(0, Math.floor(b.x - 1.5 * r)); x <= Math.min(w - 1, b.x + 1.5 * r); x++) {
    const dx = x - b.x, dy = y - b.y, d = Math.hypot((dx * c + dy * s) / b.a, (dy * c - dx * s) / b.b), i = y * w + x;
    if (d <= 1) { n++; if (white[i]) { m++; sx += dx; sy += dy; } if (d < 0.85) for (let j = 0; j < 3; j++) col[j] += P[j][i]; if (d < 0.85) g++; }
  }
  const O = [[], [], []]; for (let k = 0; k < ANG; k++) for (let j = 0; j < 3; j++) O[j].push(at(P[j], w, h, b.x + 1.3 * (b.a * COS[k] * c - b.b * SIN[k] * s), b.y + 1.3 * (b.a * COS[k] * s + b.b * SIN[k] * c)));
  for (let j = 0; j < 3; j++) { col[j] /= g || 1; round[j] = med(O[j]); }
  return { white: n ? m / n : 0, whiteOff: m ? Math.hypot(sx / m, sy / m) / Math.sqrt(b.a * b.b) : null, colour: col, around: round };
}

// ── the eye ──
const PULL_W = 320;
function mean3(I, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; const g = y * w; for (let x = -r; x <= r; x++) s += I[g + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { t[g + x] = s / (2 * r + 1); s += I[g + Math.min(w - 1, x + r + 1)] - I[g + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  return o;
}

/**
 * How much of the picture's contrast the bodies hold. Every point is set against its surroundings at three sizes (a
 * hundredth, a fiftieth and a twenty-fifth of the width), in lightness and in colour: what a first glance goes to. `share` is
 * the part of it inside the bodies (and a little round them), `pull` that over the part of the picture they cover (1 is no
 * more than their size), `light` how much of theirs is lightness and not colour, `restLight` the same for the rest.
 */
export function pullOf(img, bodies, dish = null) {
  const f = Math.max(1, img.w / PULL_W), w = Math.floor(img.w / f), h = Math.floor(img.h / f), S = img.P.map(I => {
    const o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let yy = Math.floor(y * f); yy < (y + 1) * f && yy < img.h; yy++) for (let xx = Math.floor(x * f); xx < (x + 1) * f && xx < img.w; xx++) { s += I[yy * img.w + xx]; n++; } o[y * w + x] = s / n; }
    return o;
  });
  const lum = new Float32Array(w * h), col = new Float32Array(w * h);
  for (const [c, s] of [[0, 3], [1, 6], [2, 12]]) {
    const a = S.map(I => (c ? mean3(I, w, h, c) : I)), b = S.map(I => mean3(I, w, h, s));
    for (let i = 0; i < w * h; i++) { lum[i] += Math.abs(a[0][i] - b[0][i]); col[i] += Math.hypot(a[1][i] - b[1][i], a[2][i] - b[2][i]); }
  }
  const M = maskOf(bodies.map(b => ({ ...b, x: b.x / f, y: b.y / f, a: b.a / f, b: b.b / f })), w, h, 1.1, 0.5);
  let inL = 0, inC = 0, L = 0, C = 0, k = 0, n = 0;
  for (let i = 0; i < w * h; i++) {
    if (dish && Math.hypot((i % w) * f - dish.cx, Math.floor(i / w) * f - dish.cy) > 0.96 * dish.r) continue;
    n++; L += lum[i]; C += col[i]; if (M[i]) { k++; inL += lum[i]; inC += col[i]; }
  }
  const share = L + C > 0 ? (inL + inC) / (L + C) : 0;
  return { share, pull: k ? share / (k / n) : null, light: inL + inC > 0 ? inL / (inL + inC) : null, restLight: L + C - inL - inC > 0 ? (L - inL) / (L + C - inL - inC) : null };
}
function maskOf(bodies, w, h, k = 1, plus = 0) {
  const M = new Uint8Array(w * h);
  for (const b of bodies) {
    const A = b.a * k + plus, B = b.b * k + plus, r = Math.ceil(Math.max(A, B)), c = Math.cos(b.turn), s = Math.sin(b.turn);
    for (let y = Math.max(0, Math.floor(b.y - r)); y <= Math.min(h - 1, b.y + r); y++) for (let x = Math.max(0, Math.floor(b.x - r)); x <= Math.min(w - 1, b.x + r); x++) { const dx = x - b.x, dy = y - b.y; if (((dx * c + dy * s) / A) ** 2 + ((dy * c - dx * s) / B) ** 2 <= 1) M[y * w + x] = 1; }
  }
  return M;
}

function paintCut(M, cut, w, h) {
  for (const b of cut) {
    if (b.mask) {
      for (let yy = 0; yy < b.bh; yy++) for (let xx = 0; xx < b.bw; xx++) if (b.mask[yy * b.bw + xx]) M[(b.y0 + yy) * w + b.x0 + xx] = 1;
    } else {
      const rx0 = Math.max(0, Math.floor(b.x - b.r)), rx1 = Math.min(w - 1, Math.ceil(b.x + b.r));
      const ry0 = Math.max(0, Math.floor(b.y - b.r)), ry1 = Math.min(h - 1, Math.ceil(b.y + b.r));
      for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) if (Math.hypot(x - b.x, y - b.y) <= b.r) M[y * w + x] = 1;
    }
  }
}

/** One moment at full size: every body measured, the share of the dish they cover (including bodies cut by the frame), and what they hold of the eye. */
export function bubblesFrame(px, w, h, o = bubblesWeights(), dish = null) {
  const img = planes(px, w, h), W = dish ? 2 * dish.r : w, { bodies: B, cutBodies: C, walls } = scanBodies(img, o, dish, o.minShare, true), M = maskOf(B, w, h);
  let blown = 0, theirs = 0;
  for (let i = 0; i < M.length; i++) if (img.white[i] && !(dish && Math.hypot((i % w) - dish.cx, Math.floor(i / w) - dish.cy) > dish.r)) { blown++; theirs += M[i]; }
  // Cut bodies count toward cover (without double-counting overlap with whole bodies), and stay out of rim, whiteDiscs, pull and width percentiles.
  if (C.length) paintCut(M, C, w, h);
  let c = 0; for (let i = 0; i < M.length; i++) c += M[i];
  const all = dish ? Math.PI * dish.r ** 2 : w * h;
  const bodies = B.map(b => { const i = insideOf(img, b); return { x: b.x, y: b.y, a: b.a, b: b.b, turn: b.turn, width: (2 * Math.sqrt(b.a * b.b)) / W, edge: b.edge, rim: b.rim, measured: Math.sqrt(b.a * b.b) >= o.rimPx, centre: b.centreRatio, white: i.white, whiteOff: i.whiteOff }; });
  const cutBodies = C.map(b => ({ x: b.x, y: b.y, r: b.r, width: b.fit ? (2 * b.r) / W : null, arc: b.arc, err: b.err, fit: b.fit, ring: b.ring, area: b.area }));
  return { bodies, cutBodies, walls, cover: c / all, blown: blown / all, blownIn: blown > 0.0005 * all ? theirs / blown : null, ...pullOf(img, B, dish) };
}

// ── over time ──
/**
 * How far the whole picture moved between two frames, by a vote: every body then with every body of its size near it now,
 * and the shift most of them share. A plate that is shaken carries its bubbles further in a frame than they lie apart,
 * and the nearest one is then the wrong one.
 */
export function shiftOf(was, now, far, none = [0, 0]) {
  const n = 2 * Math.ceil(far / 2) + 3, c = n >> 1, V = new Float32Array(n * n), all = [];
  for (const p of was) for (const b of now) { const dx = b.x - p.x, dy = b.y - p.y, z = Math.log((b.a * b.b) / (p.a * p.b)); if (Math.abs(dx) > far || Math.abs(dy) > far || Math.abs(z) > 0.3) continue; all.push([dx, dy]); const X = Math.round(dx / 2) + c, Y = Math.round(dy / 2) + c; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (X + x >= 0 && Y + y >= 0 && X + x < n && Y + y < n) V[(Y + y) * n + X + x] += (x ? 1 : 2) * (y ? 1 : 2) / 4; }
  let best = -1, most = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = V[y * n + x] - 0.001 * Math.hypot(x - c, y - c); if (v > most) { most = v; best = y * n + x; } }
  // One or two bodies are no crowd: their own way is theirs, not the picture's.
  if (best < 0 || was.length < 4 || most < 0.35 * was.length) return none;
  const X = 2 * ((best % n) - c), Y = 2 * (Math.floor(best / n) - c), near = all.filter(d => Math.hypot(d[0] - X, d[1] - Y) < 3.5);
  return near.length ? [med(near.map(d => d[0])), med(near.map(d => d[1]))] : none;
}

const grid = img => { const v = []; for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) { const i = Math.floor(((y + 0.5) * img.h) / 18) * img.w + Math.floor(((x + 0.5) * img.w) / 32); v.push(img.P[0][i], img.P[1][i], img.P[2][i]); } return v; };
const apart = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]);
const areaOf = b => Math.PI * b.a * b.b;

/**
 * Bodies followed from frame to frame, and what becomes of them. Feed it frames in order; `end()` gives the tracks and
 * the events: { t, kind: 'appear' | 'pop' | 'merge', x, y, width, sec }.
 */
export function follow({ fps = TRACK_FPS, w, h, dish = null, t0 = 0 }, o = bubblesWeights()) {
  const W = dish ? 2 * dish.r : w, tracks = [], events = [], back = [];
  const drift = [], ended = [], moved = [];
  let live = [], waiting = [], k = -1, id = 0, last = null;
  const secs = n => n / fps, inPlay = b => { const r = Math.max(b.a, b.b) + 2 + 0.01 * w; return b.x > r && b.y > r && b.x < w - r && b.y < h - r && (!dish || Math.hypot(b.x - dish.cx, b.y - dish.cy) < dish.r - r); };
  // Bits of a streak are closed outlines too; what comes and goes is only counted for bodies near round.
  const round = t => med(t.at.map(p => p.a / p.b)) < o.eventLong;
  const real = t => t.life >= Math.max(3, o.minSec * fps) && med(t.edges) >= o.clear;
  // A change of size is judged on the median of a few frames either side: one frame's outline can jump a level.
  const wasArea = t => med(t.at.slice(-6).map(p => p.area));
  const retire = t => { t.end = k; t.found = k - t.missed; ended.push(t); waiting.push(t); };
  const event = (kind, t, n, more = {}) => events.push({ t: t0 + secs(n), kind, x: t.at.at(-1).x / w, y: t.at.at(-1).y / h, width: (2 * Math.sqrt(wasArea(t) / Math.PI)) / W, ...more });
  // A place judged a tenth of a second after its body was lost: later, the whole plate has moved on and any place is empty.
  const look = (t, img, next) => {
    // Nobody grew by it and nothing new closed over it. It popped if its place went to the colour that was round it and
    // its outline is no longer there; a body that only stopped being round keeps its colour and is not counted.
    const b = t.at.at(-1), i = insideOf(img, b), told = apart(t.colour, t.around);
    const cleared = told < 0.06 || apart(i.colour, t.around) < 0.6 * apart(i.colour, t.colour);
    // A drop that slides under the dark edge of a dish fades like one that pops: its place then goes dark, not to the liquid's light.
    t.gone = outline(img, b).edge < o.gone * med(t.edges) && cleared && i.colour[0] > 0.8 * t.around[0] && i.around[0] > 0.8 * t.around[0]
      && !next.some(c => { const n = c.at.at(-1), z = Math.abs(Math.log((n.a * n.b) / (b.a * b.b))) / 2; if (z > 0.25 || c.start < t.end - 3 || c.edges.at(-1) < 0.6 * med(t.edges)) return false; return Math.hypot(n.x - b.x, n.y - b.y) < 2 * o.reach * w; });
  };
  // One of its size that started near here just after is the same body found again: nothing is said. (`by` is what it may have joined.)
  let doubt = 0;
  const again = (t, by = null) => {
    const p = t.at.at(-1), yes = tracks.some(c => { const n = c.at[0]; return c !== t && c !== by && c.start >= t.end - 3 && c.start <= t.end + 0.5 * fps && Math.hypot(n.x - p.x, n.y - p.y) < 0.08 * w && Math.abs(Math.log((n.a * n.b) / (p.a * p.b))) < 0.7; });
    if (yes) doubt++; return yes;
  };
  const settle = t => {
    if (t.gone && !again(t)) { const m = med(t.edges.slice(0, -1)); let n = t.edges.length - 1; while (n > 0 && t.edges[n] < 0.75 * m) n--; event('pop', t, t.end, { sec: secs(t.edges.length - n) }); }
  };
  const step = img => {
    k++;
    const g = grid(img);
    if (last) { let d = 0; for (let i = 0; i < g.length; i += 3) d += Math.hypot(g[i] - last[i], g[i + 1] - last[i + 1], g[i + 2] - last[i + 2]); if ((3 * d) / g.length > o.cut) { for (const t of live) t.end = k; live = []; waiting = []; back.length = 0; } }
    last = g;
    const B = findBodies(img, o, dish, o.followShare), used = new Set(), pairs = [];
    const was = live.map(t => t.at.at(-1)), D = shiftOf(was, B, 0.05 * w); drift.push(D);
    // A kick that throws everything outward moves each part of the plate its own way: the vote is taken again in each of 5 by 4 places.
    const near = Array.from({ length: 20 }, (_, i) => { const x = ((i % 5) + 0.5) * w / 5, y = (Math.floor(i / 5) + 0.5) * h / 4, there = b => Math.hypot(b.x - x, b.y - y) < 0.2 * w; return shiftOf(was.filter(there), B.filter(b => Math.hypot(b.x - x, b.y - y) < 0.25 * w), 0.05 * w, D); });
    const go = p => near[Math.min(3, Math.max(0, Math.floor((4 * p.y) / h))) * 5 + Math.min(4, Math.max(0, Math.floor((5 * p.x) / w)))];
    live.forEach((t, i) => {
      const p = t.at.at(-1), R = Math.sqrt(p.a * p.b), S = go(p), x = p.x + S[0] + t.v[0], y = p.y + S[1] + t.v[1], far = Math.max(0.6 * o.reach * w, 0.9 * R);
      B.forEach((b, j) => { const r = Math.sqrt(b.a * b.b), d = Math.hypot(b.x - x, b.y - y), z = Math.abs(Math.log(r / R)); if (d < far && z < 0.35 && (b.dir[0] * t.dir[0] + b.dir[1] * t.dir[1] + b.dir[2] * t.dir[2]) > 0) pairs.push([d / far + 2 * z, i, j]); });
    });
    pairs.sort((a, b) => a[0] - b[0]);
    const got = new Map(); for (const [, i, j] of pairs) if (!got.has(i) && !used.has(j)) { got.set(i, j); used.add(j); }
    // Who is left on both sides, looked for further off: a kick can throw a body several of its own widths in a frame. Only its
    // own size and strength of outline will do, and each has to be the other's nearest.
    const left = [];
    live.forEach((t, i) => { if (got.has(i)) return; const p = t.at.at(-1), S = go(p), m = med(t.edges.slice(-9)); B.forEach((b, j) => { if (used.has(j)) return; const d = Math.hypot(b.x - p.x - S[0] - t.v[0], b.y - p.y - S[1] - t.v[1]), z = Math.abs(Math.log((b.a * b.b) / (p.a * p.b))) / 2; if (d < 2.5 * o.reach * w && z < 0.15 && b.edge > 0.65 * m && b.edge < 1.5 * m && b.dir[0] * t.dir[0] + b.dir[1] * t.dir[1] + b.dir[2] * t.dir[2] > 0) left.push([d, i, j]); }); });
    left.sort((a, b) => a[0] - b[0]);
    const seenI = new Set(), seenJ = new Set(); for (const [, i, j] of left) { if (!seenI.has(i) && !seenJ.has(j)) { got.set(i, j); used.add(j); } seenI.add(i); seenJ.add(j); }
    const put = (t, b) => { const p = t.at.at(-1); if (p) { const S = go(p); t.v = [0.6 * t.v[0] + 0.4 * (b.x - p.x - S[0]), 0.6 * t.v[1] + 0.4 * (b.y - p.y - S[1])]; } t.at.push({ k, x: b.x, y: b.y, a: b.a, b: b.b, turn: b.turn, area: areaOf(b) }); t.edges.push(b.edge); t.dir = b.dir; t.life++; };
    const next = [];
    live.forEach((t, i) => {
      if (got.has(i)) { put(t, B[got.get(i)]); t.missed = 0; next.push(t); return; }
      // Not found, but is it still there? A level can miss a body for a frame; its outline at the place it was going says.
      const p = t.at.at(-1), S = go(p), m = med(t.edges); let best = null;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const b = { ...p, x: p.x + S[0] + t.v[0] + dx, y: p.y + S[1] + t.v[1] + dy }, e = outline(img, b); if (e.dir[0] * t.dir[0] + e.dir[1] * t.dir[1] + e.dir[2] * t.dir[2] > 0 && (!best || e.edge > best.edge)) best = { ...b, ...e }; }
      const taken = best && B.some((b, j) => used.has(j) && overlap(b, best) > o.same);
      if (best && best.edge >= o.hold * m && !taken && ++t.missed <= fps / 2) { put(t, best); next.push(t); } else if (taken) { t.end = k; ended.push(t); } else retire(t);
    });
    // How far a body went since the frame before, the middle one of all: a kick to the plate shows here.
    const far = next.map(t => { const a = t.at.at(-2), b = t.at.at(-1); return a ? Math.hypot(b.x - a.x, b.y - a.y) : null; }).filter(v => v != null); moved.push(far.length >= 3 ? med(far) : null);
    const fresh = [];
    B.forEach((b, j) => {
      if (used.has(j) || next.some(t => overlap(t.at.at(-1), b) > o.same)) return;
      // One of its size, strength and colour that was lost near here a moment ago is this one, thrown further than it was looked for.
      const i = insideOf(img, b); let old = null, nearest = Infinity;
      for (const q of waiting) { if (q.life < 3 || k - q.end > 0.5 * fps) continue; const p = q.at.at(-1), m = med(q.edges.slice(-9)), d = Math.hypot(b.x - p.x, b.y - p.y), z = Math.abs(Math.log((b.a * b.b) / (p.a * p.b))) / 2; if (z < 0.2 && d < (0.04 + 0.1 * secs(k - q.end)) * w && b.edge > 0.6 * m && b.edge < 1.6 * m && apart(i.colour, q.colour) < 0.12 && d < nearest) { nearest = d; old = q; } }
      if (old) { waiting.splice(waiting.indexOf(old), 1); delete old.end; old.v = [0, 0]; old.at.push({ k, x: b.x, y: b.y, a: b.a, b: b.b, turn: b.turn, area: areaOf(b) }); old.edges.push(b.edge); old.dir = b.dir; old.life++; old.missed = 0; next.push(old); return; }
      const t = { id: id++, start: k, at: [], edges: [], v: [0, 0], life: 0, missed: 0, dir: b.dir };
      put(t, b); t.colour = i.colour; t.around = i.around;
      // Was it there before it was found? The oldest frame kept says what stood in its place.
      const was = back[0]; if (was && back.length >= 3) { const e = outline(was, b), c = insideOf(was, b), told = apart(t.colour, t.around); t.fresh = e.edge < o.gone * b.edge && (told < 0.06 || apart(c.colour, t.around) < 0.6 * apart(c.colour, t.colour)) && !ended.some(q => { const p = q.at.at(-1); return k - q.end <= 0.5 * fps && Math.hypot(p.x - b.x, p.y - b.y) < 0.08 * w && Math.abs(Math.log((p.a * p.b) / (b.a * b.b))) < 0.7; }); }
      tracks.push(t); next.push(t); fresh.push(t);
    });
    // What the ones that ended became: part of one that grew, or, with another that ended, of a new one.
    const still = [];
    for (const t of waiting) {
      if (!real(t) || !round(t) || !inPlay(t.at.at(-1))) { if (k - t.end < 0.5 * fps) still.push(t); continue; }
      if (k - t.end < 4) { if (t.gone == null && k - t.end === 3) look(t, img, next); still.push(t); continue; }
      const p = t.at.at(-1), mine = wasArea(t);
      const over = next.filter(c => { const b = c.at.at(-1), R = Math.sqrt(b.a * b.b), r = Math.sqrt(p.a * p.b); return Math.hypot(b.x - p.x, b.y - p.y) < R + 0.6 * r && areaOf(b) > mine; });
      const by = over.find(c => {
        const b = areaOf(c.at.at(-1));
        if (c.start < t.found - 1) { const before = med(c.at.filter(q => q.k <= t.found - 1).slice(-6).map(q => q.area)); return k > t.found + 2 && med(c.at.slice(-3).map(q => q.area)) - before >= o.grew * mine; }
        const all = waiting.filter(q => { const z = q.at.at(-1), a = c.at.at(-1); return Math.hypot(z.x - a.x, z.y - a.y) < Math.sqrt(a.a * a.b) * 1.1; });
        const sum = all.reduce((s, q) => s + wasArea(q), 0);
        return c.life >= 3 && all.length > 1 && b > 0.65 * sum && b < 1.5 * sum;
      });
      if (by && again(t, by)) continue;
      if (by) { t.into = by.id; if (by.start >= t.found - 1) { const first = !by.made; by.made = (by.made ?? 0) + 1; by.fresh = false; if (!first) event('merge', t, t.found, { sec: secs(Math.max(0, by.start - t.found)) }); } else event('merge', t, t.found, { sec: null }); continue; }
      if (k - t.end >= o.joinSec * fps) { settle(t); continue; }
      still.push(t);
    }
    waiting = still; live = next;
    back.push(img); if (back.length > 5) back.shift();
  };
  const end = () => {
    if (back.length) for (const t of waiting) if (real(t) && round(t) && inPlay(t.at.at(-1)) && k - t.end >= 0.5 * fps) settle(t);
    for (const t of live) t.end = k + 1;
    const good = tracks.filter(real);
    for (const t of good) if (t.fresh && round(t) && !t.made && inPlay(t.at[0])) events.push({ t: t0 + secs(t.start), kind: 'appear', x: t.at[0].x / w, y: t.at[0].y / h, width: (2 * Math.sqrt(med(t.at.slice(0, 6).map(q => q.area)) / Math.PI)) / W });
    // One of a size gone and one of that size come, near each other within half a second, is one body the reader lost and
    // found: neither is counted. A froth that really turns over that fast is undercounted by it.
    const lost = new Set(), kicked = moved.map((v, i) => (v != null && v > o.kick * w * 30 / fps ? i : -1)).filter(i => i >= 0);
    // While the plate is being thrown, bodies go further in a frame than they lie apart: what seems to come and go then is not counted.
    for (const e of events) if (kicked.some(i => Math.abs(t0 + secs(i) - e.t) <= 0.2)) lost.add(e);
    for (const p of events.filter(e => e.kind === 'pop' && !lost.has(e))) { const q = events.filter(e => e.kind === 'appear' && !lost.has(e) && Math.abs(e.t - p.t) <= 0.5 && Math.hypot(e.x - p.x, ((e.y - p.y) * h) / w) < 0.1 && Math.abs(Math.log(e.width / p.width)) < 0.35).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; if (q) { lost.add(p); lost.add(q); } }
    const kept = events.filter(e => !lost.has(e));
    const L = Math.max(1, Math.round(fps / 3)), X = [0], Y = [0]; for (const d of drift) { X.push(X.at(-1) + d[0]); Y.push(Y.at(-1) + d[1]); }
    const out = good.map(t => {
      const v = [], own = []; for (let i = 0; i + L < t.at.length; i++) { const p = t.at[i], r = t.at[i + L]; if (r.k - p.k !== L) continue; const dx = r.x - p.x, dy = r.y - p.y; v.push([dx / L, dy / L]); own.push(Math.hypot(dx - X[r.k + 1] + X[p.k + 1], dy - Y[r.k + 1] + Y[p.k + 1]) / L); }
      const sp = v.length ? med(v.map(q => Math.hypot(...q))) : null, u = v.length ? [med(v.map(q => q[0])), med(v.map(q => q[1]))] : [0, 0];
      return { from: t0 + secs(t.start), to: t0 + secs(t.end), x: t.at[0].x / w, y: t.at[0].y / h, width: (2 * Math.sqrt(med(t.at.map(q => q.area)) / Math.PI)) / W, speed: sp == null ? null : (sp * fps) / W, own: own.length ? (med(own) * fps) / W : null, vx: (u[0] * fps) / W, vy: (u[1] * fps) / W };
    });
    return { tracks: out, unsure: lost.size + doubt, kicks: kicksOf(moved.map(v => (v == null ? null : (v * fps) / W)), fps, o), events: kept.sort((a, b) => a.t - b.t), seconds: secs(k + 1), bodySeconds: good.reduce((s, t) => s + secs(t.life), 0) };
  };
  return { step, end };
}

/**
 * Kicks: moments when most of the bodies are thrown at once. `v` is the middle body's speed at each frame, in widths a
 * second. A kick is a run of frames over `kickTimes` the usual (the calm quarter of the time) and over `kickLeast`. The middle speed over a clip hides
 * them: bubbles that drift at 3% and jump at 60% on every beat read as calm.
 */
export function kicksOf(v, fps, o = bubblesWeights()) {
  const all = v.filter(x => x != null); if (all.length < fps / 2) return null;
  const usual = q(all, 0.25), bar = Math.max(o.kickLeast, o.kickTimes * usual), top = []; let last = -Infinity;
  v.forEach((x, i) => { if (x == null || x < bar) return; if (i - last > 0.15 * fps) top.push(x); else top[top.length - 1] = Math.max(top.at(-1), x); last = i; });
  return { usual, count: top.length, perSec: (top.length * fps) / v.length, peak: top.length ? med(top) : null };
}

// ── a clip ──
const probe = (ff, file) => {
  const s = spawnSync(ff, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr ?? '', size = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(s), d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s), f = /Video:.*?(\d+(?:\.\d+)?) fps/.exec(s) ?? /Video:.*?(\d+(?:\.\d+)?) tbr/.exec(s);
  if (!size) throw new Error(`no video in ${file}`);
  // A phone's upright film is stored on its side and turned as it plays: ffmpeg turns it, so the size turns too.
  const turned = /rotation of -?(90|270)/.test(s), w = +size[1], h = +size[2];
  return { tone: tonePre(hdrPlan(ff, s)?.kind), width: turned ? h : w, height: turned ? w : h, duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null, fps: f ? +f[1] : null };
};
const decode = ({ ff, input, at, vf, more = [], N, threads }, each) => new Promise((resolve, reject) => {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', ...threads, '-ss', at.toFixed(3), '-i', input, '-an', '-sn', '-dn', ...more, '-vf', late(vf), '-f', 'rawvideo', 'pipe:1']);
  let parts = [], have = 0, err = '', bad = null;
  p.stdout.on('data', d => {
    parts.push(d); have += d.length; if (have < N) return;
    const buf = Buffer.concat(parts); let i = 0;
    try { for (; i + N <= buf.length; i += N) each(buf.subarray(i, i + N)); } catch (e) { bad ??= e; p.kill(); }
    parts = [buf.subarray(i)]; have = buf.length - i;
  });
  p.stderr.on('data', d => { err = (err + d).slice(-400); });
  p.on('error', reject); p.on('close', c => (bad ? reject(bad) : c ? reject(new Error(`ffmpeg exited ${c}: ${err}`)) : resolve()));
});

/** Moments and followed stretches put together: what the clip's bubbles are like, in one flat set of numbers. */
export function bubblesOf(moments, runs, o = bubblesWeights()) {
  const all = moments.flatMap(m => m.bodies), big = all.filter(b => b.measured), rims = big.filter(b => b.rim?.kind === 'dark'), glow = big.filter(b => b.rim?.kind === 'bright'), W = all.map(b => b.width), wallM = moments.filter(m => m.walls);
  const walls = wallM.length * 2 > moments.length ? (wallM.filter(m => m.walls === 'bright').length >= wallM.filter(m => m.walls === 'dark').length ? 'bright' : 'dark') : null;
  const T = runs.flatMap(r => r.tracks), E = runs.flatMap(r => r.events), sec = runs.reduce((s, r) => s + r.seconds, 0), of = k => E.filter(e => e.kind === k), K = runs.map(r => r.kicks).filter(Boolean), n = K.reduce((s, x) => s + x.count, 0), mid = (list, f) => med(list.map(f).filter(v => v != null));
  return {
    moments: moments.length, count: mid(moments, m => m.bodies.length), cut: mid(moments, m => m.cutBodies?.length ?? 0), walls,
    small: q(W, 0.1), middle: med(W), large: q(W, 0.9), largest: moments.length ? med(moments.map(m => Math.max(0, ...m.bodies.map(b => b.width), ...(m.cutBodies ?? []).filter(b => b.width != null).map(b => b.width)))) : null, cover: mid(moments, m => m.cover),
    measured: big.length, rimmed: big.length ? rims.length / big.length : null, rimWidth: mid(rims, b => b.rim.width), rimLight: mid(rims, b => b.rim.light), glowing: big.length ? glow.length / big.length : null,
    centre: mid(big, b => b.centre), rimmedCentre: mid(rims, b => b.centre), whiteDiscs: big.length ? big.filter(b => b.white >= o.disc && b.whiteOff < 0.25).length / big.length : null, blown: mid(moments, m => m.blown), blownIn: mid(moments, m => m.blownIn),
    eye: mid(moments, m => m.share), pull: mid(moments, m => m.pull), light: mid(moments, m => m.light), restLight: mid(moments, m => m.restLight),
    seconds: sec, followed: T.length, speed: mid(T, t => t.speed), own: mid(T, t => t.own), slow: q(T.map(t => t.own).filter(v => v != null), 0.1), fast: q(T.map(t => t.own).filter(v => v != null), 0.9),
    kicks: K.length && sec ? n / sec : null, kick: n ? med(K.filter(x => x.peak != null).map(x => x.peak)) : null,
    appear: of('appear').length, pop: of('pop').length, merge: of('merge').length, unsure: runs.reduce((s, r) => s + r.unsure, 0), bodySeconds: runs.reduce((s, r) => s + r.bodySeconds, 0),
    popSec: mid(of('pop'), e => e.sec), mergeSec: mid(of('merge'), e => e.sec),
  };
}

/** Read a clip's bubbles and drops. `overlay` is a PNG to write of the fullest moment with what was found drawn on it. */
export async function bubblesRead({ ff, input, from = 0, end = null, overlay = '', track = true, threads = [] }, o = bubblesWeights()) {
  const pr = probe(ff, input), stop = end ?? pr.duration ?? from + 1, span = stop - from, sized = (W, r) => [2 * Math.floor(W / 2), 2 * Math.max(8, Math.round((W * r) / 2))];
  const w = 2 * Math.floor(Math.min(STILL_W, pr.width) / 2), h = 2 * Math.floor((w * pr.height) / pr.width / 2), N = 3 * w * h, n = Math.max(1, Math.min(o.moments, Math.floor(span * 3))), got = [];
  for (let i = 0; i < n; i++) { const at = from + ((i + 0.5) * span) / n; await decode({ ff, input, at, vf: `${pr.tone}scale=${w}:${h}:flags=area,format=rgb24`, more: ['-frames:v', '1'], N, threads }, b => got.push({ t: at, px: Buffer.from(b) })); }
  if (!got.length) throw new Error(`no frames read from ${input}`);
  const bars = detectAutocrop(got.map(g => g.px), w, h), box = bars ? { x: Math.round(bars.x * w), y: Math.round(bars.y * h), w: Math.max(16, Math.round(bars.w * w)), h: Math.max(16, Math.round(bars.h * h)) } : { x: 0, y: 0, w, h };
  if (bars) for (const g of got) { const c = Buffer.alloc(3 * box.w * box.h); for (let y = 0; y < box.h; y++) g.px.copy(c, 3 * y * box.w, 3 * ((box.y + y) * w + box.x), 3 * ((box.y + y) * w + box.x + box.w)); g.px = c; }
  // A round dish in a dark frame is the picture: sizes are then shares of its width, not the frame's. It has to be seen in most moments, at one place.
  const discs = got.map(g => { const n = box.w * box.h, C = [0, 1, 2].map(j => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = g.px[3 * i + j] / 255; return a; }); return findDisc({ w: box.w, h: box.h, R: C[0], G: C[1], B: C[2] }); }).filter(Boolean);
  const dish = discs.length * 2 > got.length ? { cx: med(discs.map(d => d.cx)), cy: med(discs.map(d => d.cy)), r: med(discs.map(d => d.r)) } : null;
  const moments = got.map(g => ({ t: g.t, ...bubblesFrame(g.px, box.w, box.h, o, dish) })), runs = [];
  if (track) {
    const fps = Math.min(TRACK_FPS, pr.fps ?? TRACK_FPS), [tw, th] = sized(Math.min(TRACK_W, box.w), box.h / box.w), f = tw / box.w;
    for (const s of blinkWindows({ from, end: stop, cuts: [] }, { windows: o.windows, windowSec: o.windowSec, minSec: 0.5 })) {
      const F = follow({ fps, w: tw, h: th, dish: dish && { cx: dish.cx * f, cy: dish.cy * f, r: dish.r * f }, t0: s.at }, o);
      // The crop is given in the file's own pixels, since the stills may have been taken smaller than it.
      const z = pr.width / w, crop = bars ? `crop=${Math.round(box.w * z)}:${Math.round(box.h * z)}:${Math.round(box.x * z)}:${Math.round(box.y * z)},` : '';
      await decode({ ff, input, at: s.at, more: ['-t', s.sec.toFixed(3)], vf: `${crop}${pr.tone}fps=${fps},scale=${tw}:${th}:flags=area,format=rgb24`, N: 3 * tw * th, threads }, b => F.step(planes(b, tw, th)));
      runs.push(F.end());
    }
  }
  if (overlay) { const i = moments.reduce((b, m, k) => (m.bodies.length + m.cutBodies.length > moments[b].bodies.length + moments[b].cutBodies.length ? k : b), 0); savePng(overlay, box.w, box.h, drawn(got[i].px, box.w, box.h, moments[i].bodies, moments[i].cutBodies)); }
  const W = dish ? 2 * dish.r : box.w;
  return { file: path.basename(input), size: `${pr.width}x${pr.height}`, across: dish ? 'dish' : 'frame', dish: dish && { x: dish.cx / box.w, y: dish.cy / box.h, width: (2 * dish.r) / box.w }, least: Math.max(o.minPx / W, o.minShare), rimLeast: (2 * o.rimPx) / W, ...bubblesOf(moments, runs, o),
    at: moments.map(m => ({ ...m, bodies: m.bodies.map(({ a, b, turn, measured, x, y, ...r }) => ({ x: x / box.w, y: y / box.h, long: a / b, ...r })), cutBodies: m.cutBodies.map(({ x, y, r, area, ...rest }) => ({ x: x / box.w, y: y / box.h, ...rest })) })), runs };
}

// Green round a body, red round one with a dark rim, blue round one with a bright rim; amber on cut bodies (dim when the arc is too short to fit).
function drawn(px, w, h, bodies, cutBodies = []) {
  const o = Buffer.from(px);
  for (const b of bodies) { const c = Math.cos(b.turn), s = Math.sin(b.turn), n = Math.ceil(8 * Math.max(b.a, b.b)), K = b.rim?.kind === 'dark' ? [255, 40, 40] : b.rim ? [60, 140, 255] : [0, 255, 0]; for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n, x = Math.round(b.x + b.a * Math.cos(t) * c - b.b * Math.sin(t) * s), y = Math.round(b.y + b.a * Math.cos(t) * s + b.b * Math.sin(t) * c); if (x >= 0 && y >= 0 && x < w && y < h) o.set(K, 3 * (y * w + x)); } }
  for (const b of cutBodies) { const n = Math.ceil(8 * b.r), K = b.fit ? [255, 200, 0] : [180, 140, 0]; for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n, x = Math.round(b.x + b.r * Math.cos(t)), y = Math.round(b.y + b.r * Math.sin(t)); if (x >= 0 && y >= 0 && x < w && y < h) o.set(K, 3 * (y * w + x)); } }
  return o;
}

const pc = (v, d = 0) => (v == null ? '–' : `${(100 * v).toFixed(d)}%`), num = (v, d = 1) => (v == null ? '–' : v.toFixed(d)), times = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** A clip's bubbles in words. */
export function bubblesLines(r) {
  if (!r.count && !r.cut) return [`- no bubbles or drops found: nothing with a closed round outline at least ${pc(r.least, 1)} of the ${r.across}'s width across`];
  if (!r.count) {
    const out = [`- bodies: none whole, ${Math.round(r.cut)} cut by the frame, covering ${pc(r.cover)} of the ${r.across}`];
    if (r.largest) out.push(`- largest: ${pc(r.largest, 1)} of the ${r.across}'s width (fitted from an arc)`);
    return out;
  }
  const out = [
    `- bodies: ${Math.round(r.count)} at a moment${r.cut ? ` (${Math.round(r.cut)} more cut by the frame)` : ''}, covering ${pc(r.cover)} of the ${r.across}`,
    ...(r.walls ? [`- walls: traced ${r.walls} shared walls (packed foam or raft)`] : []),
    `- widths, as shares of the ${r.across}'s: a small one ${pc(r.small, 1)}, the middle one ${pc(r.middle, 1)}, a big one ${pc(r.large, 1)}, the largest ${pc(r.largest, 1)} (under ${pc(r.least, 1)} is not seen)`,
  ];
  if (r.measured) out.push(`- rims, on the ${r.measured} seen at ${pc(r.rimLeast, 1)} of the width or more: ${pc(r.rimmed)} have a dark one${r.rimmed ? `, ${pc(r.rimWidth)} of the radius wide at ${pc(r.rimLight)} of the light around it` : ''}${r.glowing >= 0.01 ? `; ${pc(r.glowing)} have a bright one` : ''}`,
    `- middles: ${num(r.centre)} times the light around them${r.rimmed ? ` (${num(r.rimmedCentre)} inside a dark rim)` : ''}; ${pc(r.whiteDiscs)} hold a flat white disc${r.blownIn != null ? `, and ${pc(r.blownIn)} of all the picture's white is in the bodies` : ''}`);
  else out.push('- rims and middles: not read, every body is too small in this file');
  if (r.pull != null) out.push(`- the eye: they hold ${pc(r.eye)} of the picture's contrast on ${pc(r.eye / r.pull)} of it, ${num(r.pull)} times their size; ${pc(r.light)} of theirs is light and dark, not colour (${pc(r.restLight)} in the rest)`);
  if (r.seconds) {
    out.push(`- movement: the middle one goes ${pc(r.speed, 1)} of the width a second${r.own != null ? `, ${pc(r.own, 1)} with the whole picture's drift taken out (${pc(r.slow, 1)} to ${pc(r.fast, 1)})` : ''}, from ${r.followed} followed over ${num(r.seconds)} s`);
    if (r.kicks) out.push(`- kicks: most of them are thrown at once ${num(r.kicks)} times a second, at ${pc(r.kick)} of the width a second`);
    out.push(`- coming and going: ${times(r.appear, 'appear').replace('appears', 'appear')}, ${times(r.merge, 'join')}, ${times(r.pop, 'pop')} in ${num(r.seconds)} s${r.popSec != null ? `; a pop takes ${num(r.popSec, 2)} s` : ''}${r.mergeSec ? `; a join takes ${num(r.mergeSec, 2)} s to come round` : ''}${r.unsure ? `; ${r.unsure} more could not be told from a body lost and found` : ''}${r.seconds < 20 ? ' (too short a time to give a rate)' : ''}`);
  }
  return out;
}

const MEASURES = [
  { key: 'pull', less: 'they draw the eye less for their size', more: 'they draw the eye more for their size', say: v => `${num(v)} times their size`, floor: 0.3 },
  { key: 'cover', less: 'less of it is covered', more: 'more of it is covered', say: v => pc(v), floor: 0.01 },
  { key: 'count', less: 'there are fewer', more: 'there are more', say: v => String(Math.round(v)), floor: 3 },
  { key: 'middle', less: 'the middle one is smaller', more: 'the middle one is bigger', say: v => pc(v, 1), floor: 0.002 },
  { key: 'largest', less: 'the largest is smaller', more: 'the largest is bigger', say: v => pc(v, 1), floor: 0.005 },
  { key: 'rimmed', less: 'fewer have a dark rim', more: 'more have a dark rim', say: v => pc(v), floor: 0.03 },
  { key: 'rimWidth', less: 'their dark rims are thinner', more: 'their dark rims are wider', say: v => `${pc(v)} of the radius`, floor: 0.02 },
  { key: 'rimLight', less: 'their dark rims are darker', more: 'their dark rims are lighter', say: v => `${pc(v)} of the light around`, floor: 0.03 },
  { key: 'rimmedCentre', less: 'inside the rim they are darker', more: 'inside the rim they are brighter', say: v => `${num(v)} times the light around`, floor: 0.1 },
  { key: 'whiteDiscs', less: 'fewer hold a flat white disc', more: 'more hold a flat white disc', say: v => pc(v), floor: 0.03 },
  { key: 'blownIn', less: 'less of the picture\'s white is theirs', more: 'more of the picture\'s white is theirs', say: v => pc(v), floor: 0.05 },
  { key: 'own', less: 'they move slower on their own', more: 'they move faster on their own', say: v => `${pc(v, 1)} a second`, floor: 0.005 },
  { key: 'kicks', less: 'they are thrown less often', more: 'they are thrown more often', say: v => `${num(v)} times a second`, floor: 0.2 },
];

/** A clip's bubbles beside those of one or more shows: each measure against the shows' middle, called when it is `step` times more or less. */
export function bubblesCompare(ours, shows, o = bubblesWeights()) {
  const measures = [];
  for (const m of MEASURES) {
    const v = shows.map(s => s[m.key]).filter(x => x != null), a = ours[m.key];
    if (a == null || !v.length) continue;
    const show = med(v), lo = Math.min(...v), hi = Math.max(...v), ratio = Math.max(a, m.floor) / Math.max(show, m.floor), steps = Math.log(ratio) / Math.log(o.step);
    // More or less than the middle show is no difference while some show is like it.
    const clear = Math.abs(steps) >= 1 && (a < lo || a > hi || v.length === 1);
    measures.push({ key: m.key, ours: a, show, lo, hi, of: v.length, steps, clear, say: `${steps < 0 ? m.less : m.more}: ${m.say(a)} against ${m.say(show)}${v.length > 1 ? ` (from ${m.say(lo).replace(/ .*/, '')} to ${m.say(hi).replace(/ .*/, '')})` : ''}` });
  }
  const far = measures.filter(m => m.clear).sort((a, b) => Math.abs(b.steps) - Math.abs(a.steps));
  return { measures, lines: far.length ? far.map(m => `- ${m.say}`) : ['- nothing is far from the shows'] };
}

const USAGE = `usage: reelreader bubbles <clip> [<show> ...] [--from S] [--to S] [--no-track] [--json] [--out <folder>]
  Finds every bubble and drop with a closed round outline and measures it: width, rim, middle, movement; how much of
  the dish they cover, how many appear, join and pop, and how much of the picture's contrast they hold.
  With one or more shows after the clip, says where the clip's bubbles are far from theirs.
  --out writes bubbles.json (every body, every event) and a picture of each file with what was found drawn on it.`;

/** `reelreader bubbles`: returns the exit code (0 when read, 2 on a bad call). */
export async function command(argv, { ff } = {}) {
  const files = []; let json = false, out = '', track = true, from = 0, end = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], sec = () => { const v = Number(argv[++i]); if (!Number.isFinite(v) || v < 0) throw new Error(`${a} needs a number of seconds`); return v; };
    if (a === '--help' || a === '-h') { console.log(USAGE); return 0; }
    if (a === '--json') json = true; else if (a === '--no-track') track = false;
    else if (a === '--from' || a === '--to') { try { if (a === '--from') from = sec(); else end = sec(); } catch (e) { console.error(e.message); return 2; } }
    else if (a === '--out') { out = argv[++i] ?? ''; if (!out || out.startsWith('--')) { console.error('--out needs a folder'); return 2; } }
    else if (a === '--config') i++; else if (a.startsWith('--')) { console.error(`unknown option ${a}\n${USAGE}`); return 2; } else files.push(a);
  }
  if (!files.length) { console.error(USAGE); return 2; }
  const gone = files.find(f => !fs.existsSync(f)); if (gone) { console.error(`no such file: ${gone}`); return 2; }
  if (end != null && end <= from) { console.error('--to must come after --from'); return 2; }
  ff ??= (await import('./watch.mjs')).findFfmpeg();
  if (!ff) { console.error('no ffmpeg found'); return 2; }
  if (out) fs.mkdirSync(out, { recursive: true });
  const reads = [];
  // --from and --to are the clip's: a show is another film with times of its own.
  for (const [i, f] of files.entries()) reads.push(await bubblesRead({ ff, input: f, track, ...(i ? {} : { from, end }), overlay: out ? path.join(out, `${String(i).padStart(2, '0')}-${path.basename(f).replace(/\.[^.]+$/, '')}.png`) : '' }));
  const [ours, ...shows] = reads, compare = shows.length ? bubblesCompare(ours, shows) : null, doc = { clip: ours, shows, compare };
  if (out) fs.writeFileSync(path.join(out, 'bubbles.json'), JSON.stringify(doc, null, 1));
  if (json) { console.log(JSON.stringify(doc, null, 1)); return 0; }
  for (const r of reads) console.log([`${r.file} (${r.size}${r.dish ? `, a round dish ${pc(r.dish.width)} of the frame wide` : ''})`, ...bubblesLines(r), ''].join('\n'));
  if (compare) console.log([`${ours.file} beside ${shows.length === 1 ? shows[0].file : `the ${shows.length} shows`}, furthest first`, ...compare.lines, ''].join('\n'));
  if (out) console.log(`written to ${out}`);
  return 0;
}
