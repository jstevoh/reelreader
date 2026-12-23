// Image plumbing for the structure and light read (`watchstructure.mjs`,
// `watchdepth.mjs`): a frame brought to a working size, Gaussian blur,
// derivatives, labels, a distance transform and a PNG writer. Plain loops
// over typed arrays and nothing but node, like the rest of the watch tool.
//
// Why a module of its own: the two reads share every one of these, and the
// watch tool's older modules each carry their own small copy of a blur or a
// pool tuned to their one use (watchphysics.mjs pools luminance by whole
// pixels for the flow's block search). These work in floats on any size, and
// the structure read's tests hold them to known answers before the measures
// built on them are trusted.

import zlib from 'node:zlib';
import fs from 'node:fs';

/**
 * A frame (RGB24, W×H) as floats at a working width of at most `maxW`:
 * { w, h, R, G, B, L, scale } with L the Rec. 709 luminance of the 8-bit
 * values (0 to 1) and scale the source pixels per working pixel. Each
 * working pixel is the mean of the source pixels it covers, so a 4K take and
 * a 640-wide one are read at the same size, and the small specks a phone's
 * 1206-wide recording holds are kept as a smaller contrast, not dropped.
 */
export function toWork(px, W, H, maxW = 640) {
  const w = Math.min(W, maxW), s = W / w, h = Math.max(1, Math.round(H / s));
  const R = new Float32Array(w * h), G = new Float32Array(w * h), B = new Float32Array(w * h), L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * s), y1 = Math.max(y0 + 1, Math.min(H, Math.floor((y + 1) * s)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * s), x1 = Math.max(x0 + 1, Math.min(W, Math.floor((x + 1) * s)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const p = (yy * W + xx) * 3;
        r += px[p]; g += px[p + 1]; b += px[p + 2]; n++;
      }
      const q = y * w + x;
      R[q] = r / n / 255; G[q] = g / n / 255; B[q] = b / n / 255;
      L[q] = 0.2126 * R[q] + 0.7152 * G[q] + 0.0722 * B[q];
    }
  }
  return { w, h, R, G, B, L, scale: s };
}

/**
 * How a still's tones meet the two ends of the range (PLAN R-54), on its own
 * pixels (RGB24), not the working frame's means, which pull a clipped pixel
 * off the end:
 *
 *   clip0, clip255  the share of each channel [R, G, B] at 0 and at 255
 *   dark            the darkest 1%'s level, 0 to 255 luminance
 *   stops           the 99.9th percentile of luminance over the middle one, in
 *                   linear light and stops: how far the highlights stand above
 *                   the picture
 *   top             how the brightest end is met. `under`: nothing much gets
 *                   there (the 99.9th percentile under 235). `hard`: a pile at
 *                   the last two levels, eight times or more what a level
 *                   just below holds, light cut off mid-climb. `shoulder`: the
 *                   tones thin out or crowd toward white with no such pile,
 *                   as film and a camera's curve do.
 *
 * The brightest channel is what is read for `top`: a red highlight clips in
 * red long before its luminance is near white.
 */
export function toneRead(px, W, H) {
  const c = [0, 1, 2].map(() => new Float64Array(256)), Y = new Float64Array(256), M = new Float64Array(256), n = W * H;
  for (let p = 0, q = 0; p < n; p++, q += 3) {
    const r = px[q], g = px[q + 1], b = px[q + 2];
    c[0][r]++; c[1][g]++; c[2][b]++; M[r > g ? (r > b ? r : b) : g > b ? g : b]++;
    Y[Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++;
  }
  const level = (hist, share) => { let s = 0; for (let v = 0; v < 256; v++) { s += hist[v]; if (s >= share * n) return v; } return 255; };
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const mid = level(Y, 0.5), high = level(Y, 0.999), pile = M[254] + M[255];
  let below = 0;
  for (let v = 236; v < 252; v++) below += M[v] / 16;
  return { clip0: c.map(k => k[0] / n), clip255: c.map(k => k[255] / n), dark: level(Y, 0.01), mid, high, stops: high > 0 ? Math.log2(lin(high) / lin(Math.max(1, mid))) : null,
    top: level(M, 0.999) < 235 ? 'under' : pile > 0.001 * n && pile >= 8 * below ? 'hard' : 'shoulder' };
}

/** Separable Gaussian blur, edges clamped. */
export function blur(src, w, h, sigma) {
  if (!(sigma > 0.3)) return Float32Array.from(src);
  const r = Math.ceil(3 * sigma), k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  // Only the pixels within a radius of the side need the clamp, and the
  // second pass runs along the rows it sums rather than down each column. The
  // sums are taken in the same order as the plain loop's, in doubles, so the
  // result is the same to the bit (watchstructuretest.mjs holds it to that).
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      if (x >= r && x < w - r) for (let i = 0, q = o + x - r; i <= 2 * r; i++) s += k[i] * src[q + i];
      else for (let i = -r; i <= r; i++) s += k[i + r] * src[o + Math.min(w - 1, Math.max(0, x + i))];
      tmp[o + x] = s;
    }
  }
  const row = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    row.fill(0);
    for (let i = -r; i <= r; i++) {
      const q = Math.min(h - 1, Math.max(0, y + i)) * w, c = k[i + r];
      for (let x = 0; x < w; x++) row[x] += c * tmp[q + x];
    }
    out.set(row, y * w);
  }
  return out;
}

/** Central-difference derivatives of a (blurred) image: { gx, gy, xx, yy, xy }. */
export function derivs(I, w, h) {
  const n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  const at = (x, y) => I[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, c = I[p];
    gx[p] = (at(x + 1, y) - at(x - 1, y)) / 2;
    gy[p] = (at(x, y + 1) - at(x, y - 1)) / 2;
    xx[p] = at(x + 1, y) - 2 * c + at(x - 1, y);
    yy[p] = at(x, y + 1) - 2 * c + at(x, y - 1);
    xy[p] = (at(x + 1, y + 1) - at(x - 1, y + 1) - at(x + 1, y - 1) + at(x - 1, y - 1)) / 4;
  }
  return { gx, gy, xx, yy, xy };
}

/** Eigenvalues of the 2×2 symmetric [[a, b], [b, c]], larger magnitude first. */
export function eig2(a, b, c) {
  const m = (a + c) / 2, d = Math.sqrt(((a - c) / 2) ** 2 + b * b);
  const l1 = m + d, l2 = m - d;
  return Math.abs(l1) >= Math.abs(l2) ? [l1, l2] : [l2, l1];
}

/**
 * Quantile of the finite values of an array (copied, sorted). The copy is a
 * typed one: a plain array of a frame's 300,000 values sorted through a
 * comparison function was the most of a still's read, half of it with the
 * copying, and a typed array sorts numbers by itself to the same order.
 */
export function quantile(a, p) {
  const c = a instanceof Float32Array ? new Float32Array(a.length) : new Float64Array(a.length);
  let m = 0;
  for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i])) c[m++] = a[i];
  const s = c.subarray(0, m).sort();
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : null;
}

export const median = a => quantile(a, 0.5);
export const mean = a => { let s = 0, n = 0; for (const v of a) if (Number.isFinite(v)) { s += v; n++; } return n ? s / n : null; };
/** Coefficient of variation (sd over mean) of the finite values. */
export function cv(a) {
  const v = Array.from(a).filter(Number.isFinite);
  if (v.length < 2) return null;
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  if (!(m > 0)) return null;
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) / m;
}

/** Otsu's threshold over values in [lo, hi] (256 bins). */
export function otsu(v, lo, hi) {
  const bins = new Float64Array(256), span = hi - lo || 1;
  let n = 0;
  for (const x of v) { if (!Number.isFinite(x)) continue; bins[Math.min(255, Math.max(0, Math.floor(((x - lo) / span) * 256)))]++; n++; }
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * bins[i];
  let wB = 0, sumB = 0, best = 0, at = 128;
  for (let i = 0; i < 256; i++) {
    wB += bins[i]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sumB += i * bins[i];
    const d = sumB / wB - (sumAll - sumB) / wF, between = wB * wF * d * d;
    if (between > best) { best = between; at = i; }
  }
  return lo + ((at + 1) / 256) * span;
}

/**
 * Connected components (4-neighbour) of the pixels where `on(p)` holds:
 * { lab: Int32Array (0 = none, 1.. = component), n, area: [], touches: [] }
 * with touches[k] true when component k reaches the frame's edge.
 */
export function components(w, h, on) {
  const lab = new Int32Array(w * h), area = [0], touches = [false], stack = new Int32Array(w * h);
  let n = 0;
  for (let p0 = 0; p0 < w * h; p0++) {
    if (lab[p0] || !on(p0)) continue;
    n++; let top = 0, a = 0, t = false;
    stack[top++] = p0; lab[p0] = n;
    while (top) {
      const p = stack[--top], x = p % w, y = (p - x) / w;
      a++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) t = true;
      if (x > 0 && !lab[p - 1] && on(p - 1)) { lab[p - 1] = n; stack[top++] = p - 1; }
      if (x < w - 1 && !lab[p + 1] && on(p + 1)) { lab[p + 1] = n; stack[top++] = p + 1; }
      if (y > 0 && !lab[p - w] && on(p - w)) { lab[p - w] = n; stack[top++] = p - w; }
      if (y < h - 1 && !lab[p + w] && on(p + w)) { lab[p + w] = n; stack[top++] = p + w; }
    }
    area.push(a); touches.push(t);
  }
  return { lab, n, area, touches };
}

/**
 * Every pixel given the label of the nearest labelled pixel, by a breadth-first
 * growth from all of them at once (4-neighbour). Where two cells' growths meet
 * is the middle of the border between them, which is all the sides, junctions
 * and border profiles need.
 */
export function grow(lab, w, h) {
  const out = Int32Array.from(lab), q = new Int32Array(w * h);
  let head = 0, tail = 0;
  for (let p = 0; p < w * h; p++) if (out[p]) q[tail++] = p;
  while (head < tail) {
    const p = q[head++], x = p % w, l = out[p];
    if (x > 0 && !out[p - 1]) { out[p - 1] = l; q[tail++] = p - 1; }
    if (x < w - 1 && !out[p + 1]) { out[p + 1] = l; q[tail++] = p + 1; }
    if (p >= w && !out[p - w]) { out[p - w] = l; q[tail++] = p - w; }
    if (p < w * (h - 1) && !out[p + w]) { out[p + w] = l; q[tail++] = p + w; }
  }
  return out;
}

/** Chamfer (3-4) distance from each `on` pixel to the nearest off pixel, in pixels. */
export function distance(w, h, on) {
  const BIG = 1e9, d = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) d[p] = on(p) ? BIG : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (!d[p]) continue;
    let v = d[p];
    if (x > 0) v = Math.min(v, d[p - 1] + 3);
    if (y > 0) { v = Math.min(v, d[p - w] + 3); if (x > 0) v = Math.min(v, d[p - w - 1] + 4); if (x < w - 1) v = Math.min(v, d[p - w + 1] + 4); }
    d[p] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x; if (!d[p]) continue;
    let v = d[p];
    if (x < w - 1) v = Math.min(v, d[p + 1] + 3);
    if (y < h - 1) { v = Math.min(v, d[p + w] + 3); if (x < w - 1) v = Math.min(v, d[p + w + 1] + 4); if (x > 0) v = Math.min(v, d[p + w - 1] + 4); }
    d[p] = v;
  }
  for (let p = 0; p < w * h; p++) d[p] = d[p] >= BIG ? Math.max(w, h) : d[p] / 3;
  return d;
}

/** Bilinear sample of a float image. */
export function sample(I, w, h, x, y) {
  x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, p = y0 * w + x0;
  return I[p] * (1 - fx) * (1 - fy) + I[p + 1] * fx * (1 - fy) + I[p + w] * (1 - fx) * fy + I[p + w + 1] * fx * fy;
}

/** Hue (degrees, -1 for grey), chroma (max − min) and value of an RGB triple in 0..1. */
export function hcv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (c <= 1e-6) return [-1, 0, mx];
  let hh = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [(hh * 60 + 360) % 360, c, mx];
}

/**
 * The round lit picture inside a black frame, or null: { cx, cy, r } in
 * pixels of the working frame.
 *
 * Why (PLAN 47q-2): a liquid show's dish, a microscope's or a telescope's
 * field and a peephole vignette are discs, and the black corners round them
 * were read as part of the picture: the disc's rim as its strongest border
 * and the corners as its smoothest ground. The autocrop sees rectangles only.
 * The disc may be cut by the frame's sides (a dish framed wide loses its top
 * and bottom), so it is fitted to the outline rather than taken from the lit
 * box.
 *
 * It has to be plainly a disc, since a picture on black (bubbles lit from the
 * side, one lit ball among others) must not be cropped to a circle that is
 * not there: all four corners dark; the lit part's outline, seen from the
 * frame's four sides, on one circle for three points in four; the circle's
 * arc seen on both sides of its centre; under 1% of what lies outside it
 * lit; most of what lies inside lit; and at least 0.6 of the frame's shorter
 * side across.
 * The brightest channel is what is held to dark, not the luminance: a violet
 * dye at full strength is 0.1 in luminance.
 */
export function findDisc({ w, h, R, G, B }) {
  const V = p => Math.max(R[p], G[p], B[p]), cs = Math.max(4, Math.round(0.04 * w));
  let bg = 0;
  for (const [x0, y0] of [[0, 0], [w - cs, 0], [0, h - cs], [w - cs, h - cs]]) {
    const c = [];
    for (let y = y0; y < y0 + cs; y++) for (let x = x0; x < x0 + cs; x++) c.push(V(y * w + x));
    const m = median(c);
    if (m > 0.12) return null;
    bg = Math.max(bg, m);
  }
  const T = bg + 0.06, lit = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) lit[p] = V(p) > T ? 1 : 0;
  // The outline: from each side, the first of three lit pixels in a row.
  const pts = [], scan = (len, at, put) => { for (let i = 0; i + 2 < len; i++) if (lit[at(i)] && lit[at(i + 1)] && lit[at(i + 2)]) { if (i > 1) pts.push(put(i)); return; } };
  for (let y = 0; y < h; y += 2) { scan(w, i => y * w + i, i => [i, y]); scan(w, i => y * w + w - 1 - i, i => [w - 1 - i, y]); }
  for (let x = 0; x < w; x += 2) { scan(h, i => i * w + x, i => [x, i]); scan(h, i => (h - 1 - i) * w + x, i => [x, h - 1 - i]); }
  if (pts.length < 40) return null;
  const tol = Math.max(1.5, 0.008 * w), N = pts.length;
  const through = ([ax, ay], [bx, by], [cx, cy]) => {
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1e-6) return null;
    const a = ax * ax + ay * ay, b = bx * bx + by * by, c = cx * cx + cy * cy, x = (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d, y = (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d;
    return [x, y, Math.hypot(ax - x, ay - y)];
  };
  let best = null, most = 0, seed = 1;
  const next = () => (seed = (seed * 16807) % 2147483647) % N;
  for (let k = 0; k < 300; k++) {
    const c = through(pts[next()], pts[next()], pts[next()]);
    if (!c || c[2] < 0.3 * Math.min(w, h) || c[2] > 0.75 * w) continue;
    let m = 0;
    for (const [x, y] of pts) if (Math.abs(Math.hypot(x - c[0], y - c[1]) - c[2]) < tol) m++;
    if (m > most) { most = m; best = c; }
  }
  if (!best || most < 0.75 * N) return null;
  // Refined on its own points (the algebraic least-squares circle).
  const on = pts.filter(([x, y]) => Math.abs(Math.hypot(x - best[0], y - best[1]) - best[2]) < tol), mx = mean(on.map(q => q[0])), my = mean(on.map(q => q[1]));
  let uu = 0, vv = 0, uv = 0, u3 = 0, v3 = 0;
  for (const [x, y] of on) { const u = x - mx, v = y - my, z = u * u + v * v; uu += u * u; vv += v * v; uv += u * v; u3 += u * z; v3 += v * z; }
  const D = uu * vv - uv * uv; if (!(D > 0)) return null;
  const a = (u3 * vv - v3 * uv) / (2 * D), b = (v3 * uu - u3 * uv) / (2 * D), cx = mx + a, cy = my + b, r = Math.sqrt(a * a + b * b + (uu + vv) / on.length);
  const seen = new Set(on.map(([x, y]) => Math.floor((Math.atan2(y - cy, x - cx) + Math.PI) / (Math.PI / 18)) % 36));
  let facing = 0;
  for (const s of seen) if (seen.has((s + 18) % 36) || seen.has((s + 17) % 36) || seen.has((s + 19) % 36)) facing++;
  if (seen.size < 12 || facing < 8) return null;
  let out = 0, outLit = 0, ins = 0, insLit = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > r + 2 * tol) { out++; outLit += lit[y * w + x]; } else if (d < r) { ins++; insLit += lit[y * w + x]; }
  }
  if (out < 0.05 * w * h || outLit > 0.01 * out || insLit < 0.6 * ins) return null;
  return { cx, cy, r };
}

/**
 * A working frame with what lies outside a disc replaced by the disc's own
 * edge drawn straight outward, so there is no step at the rim for a filter to
 * find, and `inside` marking the pixels that are the picture. The disc is
 * taken in by 3% of its radius: a dish's glass rim and its glow are the
 * dish's, not the liquid's.
 */
export function fillOutside(img, disc) {
  const { w, h } = img, r = 0.97 * disc.r, inside = new Uint8Array(w * h);
  const out = { ...img, inside, disc: { ...disc, r }, R: Float32Array.from(img.R), G: Float32Array.from(img.G), B: Float32Array.from(img.B), L: Float32Array.from(img.L) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, dx = x - disc.cx, dy = y - disc.cy, d = Math.hypot(dx, dy);
    if (d <= r) { inside[p] = 1; continue; }
    const xx = Math.min(w - 1, Math.max(0, Math.round(disc.cx + dx * r / d))), yy = Math.min(h - 1, Math.max(0, Math.round(disc.cy + dy * r / d))), q = yy * w + xx;
    for (const c of ['R', 'G', 'B', 'L']) out[c][p] = img[c][q];
  }
  return out;
}

/** The largest upright rectangle of a working frame inside a disc and the frame, as a frame of its own. */
export function insideRect(img, { cx, cy, r }) {
  const { w, h } = img;
  let best = null;
  for (let k = 1; k < 90; k++) {
    const a = r * Math.cos(k * Math.PI / 180), b = r * Math.sin(k * Math.PI / 180);
    const x0 = Math.max(0, Math.ceil(cx - a)), x1 = Math.min(w - 1, Math.floor(cx + a)), y0 = Math.max(0, Math.ceil(cy - b)), y1 = Math.min(h - 1, Math.floor(cy + b)), area = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (x1 > x0 && y1 > y0 && (!best || area > best.area)) best = { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area };
  }
  if (!best) return null;
  const cut = I => { const o = new Float32Array(best.w * best.h); for (let y = 0; y < best.h; y++) o.set(I.subarray((best.y0 + y) * w + best.x0, (best.y0 + y) * w + best.x0 + best.w), y * best.w); return o; };
  return { w: best.w, h: best.h, scale: img.scale, R: cut(img.R), G: cut(img.G), B: cut(img.B), L: cut(img.L) };
}

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = buf => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

/** Write an RGB24 buffer as a PNG. */
export function savePng(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy ? rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3) : raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1); }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
