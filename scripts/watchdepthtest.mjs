#!/usr/bin/env node
/**
 * `node scripts/watchdepthtest.mjs`: the focus-layer read (`sharpnessLayers`,
 * `depthLines` in scripts/watchdepth.mjs) held to made pictures with known
 * depth layers, sensor grain, and both 480- and 640-wide frames (PLAN 47q-3).
 *
 * Why this exists: the block-based read took one blur per block (the 90th
 * percentile gradient, fine over coarse) and clustered blocks. That broke two
 * ways: a block holding a sharp foam wall or reflection over a blurred second
 * foam read as sharp alone (hiding the second layer), and a block holding
 * naturally soft forms on an in-focus plane read as blurred (turning one plane
 * into two or three). Every case below is drawn to catch one of those traps:
 *
 * - one plane with sharp strokes and soft discs in focus (1 layer): soft forms
 *   on the same plane must not split it;
 * - everything blurred by 3 px with sensor grain added afterwards (1 layer at
 *   ~3 px): grain must not invent sharp edges;
 * - left half sharp, right half blurred by 3 px (2 layers);
 * - sharp foam (cells with walls) whose windows show a second foam blurred 3
 *   to 5 px behind it (2 layers, co-located in the same neighbourhoods);
 * - sparse sharp reflections scattered over a blurred foam (2 layers, where
 *   the sharp layer is a small minority of edges);
 * - a tilted plane whose blur grows smoothly from 0 to 4 px across the frame
 *   (1 layer, a continuous ramp with no valley);
 * - in-focus liquid oil: crisp-rimmed round forms beside smooth parabolic domes
 *   (1 - (r/R)^2, R = 12 to 57 px) over slow background shading, grain 1.5 to 3
 *   (1 layer: shading ramps and dome rims must not pile up into a false layer);
 * - domes alone in focus with only a few crisp rims (1 layer);
 * - two-depth macro glitter: pin-sharp bright specks (1 to 3 px) in front of
 *   large soft streaks and bokeh discs (4 to 10 px across) -> 2 layers;
 * - glitter alone all sharp (1 layer) and glitter all one bokeh size (1 layer);
 * - two stills each of one plane at different sharpness (1 layer: pooling
 *   stills from separate shots must not invent a second depth);
 * - pure sensor grain with no edges (null), and `depthLines` output.
 *
 * Every scene is tested across 5 seeds at both 480 and 640 wide with sensor
 * grain of sigma 1.5 to 3 levels of 255. Nothing but node.
 */

import { sharpnessLayers, depthLines } from './watchdepth.mjs';
import { toWork, blur } from './watchimage.mjs';

let fails = 0, oks = 0;
const ok = (cond, msg) => { if (cond) { oks++; console.log(`ok    ${msg}`); } else { fails++; console.log(`FAIL  ${msg}`); } };
const f1 = x => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(1));
const f2 = x => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(2));
const descLayers = r => (!r ? 'null' : `${r.count} (${r.layers.map(l => `${Math.round(l.share * 100)}% @ ${f1(l.blurPx)} px`).join(', ')}; sharp ${f2(r.sharpShare)}, med ${f1(r.blurPx)} px, ${r.edges} edges)`);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(r) {
  let u = 0, v = 0;
  while (!u) u = r();
  while (!v) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Add sensor grain (sigma in 0..255 levels) and wrap as a working still. */
function withGrain(L, w, h, grainSigma, seed) {
  const r = rng(seed), px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const v = Math.max(0, Math.min(255, Math.round(L[i] * 255 + (grainSigma ? randn(r) * grainSigma : 0))));
    px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = v;
  }
  return toWork(px, w, h);
}

/** Distance from each pixel to the nearest Voronoi cell wall. */
function wallDistMap(seeds, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let i1 = -1, i2 = -1, d1 = Infinity, d2 = Infinity;
    for (let i = 0; i < seeds.length; i++) {
      const dx = seeds[i][0] - x, dy = seeds[i][1] - y, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; } else if (d < d2) { d2 = d; i2 = i; }
    }
    const [ax, ay] = seeds[i1], [bx, by] = seeds[i2];
    out[y * w + x] = (d2 - d1) / (2 * Math.hypot(bx - ax, by - ay));
  }
  return out;
}

/** A Voronoi foam luminance map and its wall-distance field. */
function makeFoam(seed, w, h, { nCells = 45, wall = 5, fg = 0.85, bg = 0.1 } = {}) {
  const r = rng(seed);
  const seeds = Array.from({ length: nCells }, () => [r() * (w + 60) - 30, r() * (h + 60) - 30]);
  const dm = wallDistMap(seeds, w, h), L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = bg + (fg - bg) * Math.max(0, Math.min(1, wall / 2 + 0.5 - dm[i]));
  return { L, dm };
}

/** One textured plane holding both sharp strokes/bars and naturally soft discs. */
function makeStrokesAndDiscs(seed, w, h) {
  const r = rng(seed), L = new Float32Array(w * h).fill(0.42), scale = (w * h) / (640 * 480);
  for (let d = 0; d < Math.round(160 * scale); d++) {
    const x0 = r() * w, y0 = r() * h, rad = 3 + r() * 15, a = (r() - 0.5) * 0.65;
    for (let y = Math.max(0, Math.floor(y0 - rad)); y < Math.min(h, y0 + rad); y++)
      for (let x = Math.max(0, Math.floor(x0 - rad)); x < Math.min(w, x0 + rad); x++) {
        const d2 = ((x - x0) ** 2 + (y - y0) ** 2) / (rad * rad);
        if (d2 < 1) L[y * w + x] += a * (1 - d2);
      }
  }
  for (let k = 0; k < Math.round(350 * scale); k++) {
    const x0 = r() * w, y0 = r() * h, len = 10 + r() * 35, ang = r() * Math.PI, v = r() < 0.5 ? 0.35 : -0.35, wd = r() < 0.5 ? 1 : 2;
    for (let t = 0; t < len; t++) for (let o = 0; o < wd; o++) {
      const x = Math.round(x0 + t * Math.cos(ang) - o * Math.sin(ang)), y = Math.round(y0 + t * Math.sin(ang) + o * Math.cos(ang));
      if (x >= 0 && y >= 0 && x < w && y < h) L[y * w + x] += v;
    }
  }
  for (let b = 0; b < Math.round(20 * scale); b++) {
    const x0 = Math.floor(r() * w), y0 = Math.floor(r() * h), bw = Math.floor(8 + r() * 24), bh = Math.floor(8 + r() * 24), a = (r() - 0.5) * 0.5;
    for (let y = y0; y < Math.min(h, y0 + bh); y++) for (let x = x0; x < Math.min(w, x0 + bw); x++) L[y * w + x] += a;
  }
  for (let i = 0; i < L.length; i++) L[i] = Math.max(0.02, Math.min(0.98, L[i]));
  return L;
}

/** One plane of liquid oil: crisp-rimmed round forms beside smooth parabolic domes (1 - (r/R)^2) over slow shading. */
function makeOilDomes(seed, w, h, { nCrisp = 10, nDomes = 22 } = {}) {
  const r = rng(seed), L = new Float32Array(w * h);
  const ax = 0.08 + r() * 0.12, ay = 0.08 + r() * 0.12, ph1 = r() * Math.PI * 2, ph2 = r() * Math.PI * 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    L[y * w + x] = 0.18 + 0.12 * Math.sin((x / w) * Math.PI + ph1) * Math.cos((y / h) * Math.PI + ph2) + ax * (x / w) + ay * (y / h);
  }
  for (let k = 0; k < nDomes; k++) {
    const cx = r() * w, cy = r() * h, R = 12 + r() * 45, amp = 0.35 + r() * 0.45;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, Math.ceil(cy + R)); y++)
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x++) {
        const d2 = ((x - cx) ** 2 + (y - cy) ** 2) / (R * R);
        if (d2 < 1) L[y * w + x] = Math.min(0.97, L[y * w + x] + amp * (1 - d2));
      }
  }
  for (let k = 0; k < nCrisp; k++) {
    const cx = r() * w, cy = r() * h, R = 10 + r() * 32, v = 0.60 + r() * 0.32;
    for (let y = Math.max(0, Math.floor(cy - R - 1)); y <= Math.min(h - 1, Math.ceil(cy + R + 1)); y++)
      for (let x = Math.max(0, Math.floor(cx - R - 1)); x <= Math.min(w - 1, Math.ceil(cx + R + 1)); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= R + 0.5) {
          const a = Math.max(0, Math.min(1, R + 0.5 - d));
          L[y * w + x] = L[y * w + x] * (1 - a) + v * a;
        }
      }
  }
  return L;
}

/** Macro glitter: pin-sharp bright specks (1 to 3 px) over large soft streaks and out-of-focus bokeh discs (4 to 10 px). */
function makeGlitter(seed, w, h, { nSharp = 55, nBokeh = 70, nStreaks = 12, bokehR = 3.5 } = {}) {
  const r = rng(seed), bg = new Float32Array(w * h);
  for (let k = 0; k < nStreaks; k++) {
    const x0 = r() * w, y0 = r() * h, len = 80 + r() * 200, ang = r() * Math.PI, wd = 6 + r() * 14, amp = 0.20 + r() * 0.25;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x - x0, dy = y - y0, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (Math.abs(u) < len / 2 && Math.abs(v) < wd * 2) {
        const wv = Math.exp(-(v * v) / (2 * wd * wd)), wu = Math.cos((u / (len / 2)) * (Math.PI / 2));
        bg[y * w + x] = Math.max(bg[y * w + x], amp * wv * wu);
      }
    }
  }
  const bk = new Float32Array(w * h);
  for (let k = 0; k < nBokeh; k++) {
    const cx = 12 + r() * (w - 24), cy = 12 + r() * (h - 24), R = bokehR * (0.85 + r() * 0.30), amp = 0.28 + r() * 0.38;
    const lim = Math.ceil(R + 2);
    for (let y = Math.max(0, Math.floor(cy - lim)); y <= Math.min(h - 1, Math.ceil(cy + lim)); y++)
      for (let x = Math.max(0, Math.floor(cx - lim)); x <= Math.min(w - 1, Math.ceil(cx + lim)); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= R + 1.2) bk[y * w + x] += amp * Math.max(0, Math.min(1, (R + 0.6 - d) / 1.2));
      }
  }
  const bkS = nBokeh ? blur(bk, w, h, 1.3) : bk;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = Math.min(0.95, 0.06 + bg[i] + bkS[i]);
  for (let k = 0; k < nSharp; k++) {
    const cx = 8 + r() * (w - 16), cy = 8 + r() * (h - 16), rad = 0.55 + r() * 0.9, amp = 0.45 + r() * 0.45;
    for (let y = Math.max(0, Math.floor(cy - 3)); y <= Math.min(h - 1, Math.ceil(cy + 3)); y++)
      for (let x = Math.max(0, Math.floor(cx - 3)); x <= Math.min(w - 1, Math.ceil(cx + 3)); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < rad + 0.7) L[y * w + x] = Math.min(0.99, Math.max(L[y * w + x], 0.06 + bg[y * w + x] + amp * Math.max(0, 1 - d / (rad + 0.7))));
      }
  }
  return L;
}

const SEEDS = [1, 2, 3, 4, 5];
const WIDTHS = [480, 640];

// ─── 1. One plane: sharp strokes plus soft discs in focus -> 1 ───────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2);
    const r = sharpnessLayers([withGrain(makeStrokesAndDiscs(s * 17, w, h), w, h, grain, s + 100)]);
    ok(r?.count === 1, `one plane strokes+discs (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 2. Everything blurred by 3 px (+ grain after blur) -> 1 ─────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2);
    const r = sharpnessLayers([withGrain(blur(makeStrokesAndDiscs(s * 19, w, h), w, h, 3), w, h, grain, s + 200)]);
    ok(r?.count === 1 && r.blurPx > 2 && r.blurPx < 5 && r.sharpShare < 0.15,
      `all blurred 3 px (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1 at ~3 px, sharpShare < 0.15)`);
  }
}

// ─── 3. Left sharp / right blurred 3 px -> 2 ─────────────────────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2);
    const A = makeStrokesAndDiscs(s * 23, w, h), B = blur(makeStrokesAndDiscs(s * 29, w, h), w, h, 3);
    const L = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = x < w / 2 ? A[y * w + x] : B[y * w + x];
    const r = sharpnessLayers([withGrain(L, w, h, grain, s + 300)]);
    ok(r?.count === 2 && r.layers[0].blurPx < 1.2 && r.layers[1].blurPx > 2 && r.layers[1].blurPx < 5.5,
      `left sharp / right blur 3 px (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 2)`);
  }
}

// ─── 4. Sharp foam over a second foam blurred 3 to 5 px -> 2 ─────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2), bgBlur = 3 + (s % 3); // 3, 4 or 5 px
    const bg = blur(makeFoam(s * 31, w, h, { nCells: 50, wall: 5, fg: 0.75, bg: 0.08 }).L, w, h, bgBlur);
    const fg = makeFoam(s * 37, w, h, { nCells: 22, wall: 4, fg: 0.92, bg: 0 });
    const L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) { const a = Math.max(0, Math.min(1, 2.5 - fg.dm[i])); L[i] = bg[i] * (1 - a) + 0.92 * a; }
    const r = sharpnessLayers([withGrain(L, w, h, grain, s + 400)]);
    ok(r?.count === 2 && r.layers[0].blurPx < 1.5 && r.layers[1].blurPx > 2.2,
      `sharp foam over blur-${bgBlur} foam (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 2)`);
  }
}

// ─── 5. Sparse sharp reflections over a blurred foam -> 2 ────────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2), bgBlur = 3 + (s % 3);
    const bg = blur(makeFoam(s * 47, w, h, { nCells: 45, wall: 5, fg: 0.75, bg: 0.1 }).L, w, h, bgBlur);
    const L = Float32Array.from(bg), r0 = rng(s * 53);
    for (let k = 0; k < 20; k++) {
      const cx = 20 + r0() * (w - 40), cy = 20 + r0() * (h - 40), rad = 3 + r0() * 6, ang0 = r0() * Math.PI * 2, span = 0.8 + r0() * 1.4;
      for (let t = 0; t <= 20; t++) {
        const a = ang0 + (t / 20) * span, x = cx + rad * Math.cos(a), y = cy + rad * Math.sin(a);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xi = Math.round(x + dx), yi = Math.round(y + dy);
          if (xi < 0 || yi < 0 || xi >= w || yi >= h) continue;
          const dist = Math.hypot(xi - x, yi - y);
          if (dist < 1.3) L[yi * w + xi] = Math.max(L[yi * w + xi], 0.96 * Math.max(0, 1 - dist / 1.3));
        }
      }
    }
    const r = sharpnessLayers([withGrain(L, w, h, grain, s + 500)]);
    ok(r?.count === 2 && r.layers[0].blurPx < 1.2 && r.layers[1].blurPx > 2.2,
      `sparse sharp reflections over blur-${bgBlur} foam (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 2)`);
  }
}

// ─── 6. Tilted plane, blur 0 to 4 px smoothly -> 1 ───────────────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2);
    const base = makeStrokesAndDiscs(s * 59, w, h);
    const sigmas = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
    const levels = sigmas.map(sg => (sg === 0 ? base : blur(base, w, h, sg)));
    const L = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const sg = (4 * y) / (h - 1), idx = Math.min(sigmas.length - 2, Math.floor(sg * 2)), f = sg * 2 - idx;
      const A = levels[idx], B = levels[idx + 1];
      for (let x = 0; x < w; x++) L[y * w + x] = A[y * w + x] * (1 - f) + B[y * w + x] * f;
    }
    const r = sharpnessLayers([withGrain(L, w, h, grain, s + 600)]);
    ok(r?.count === 1, `tilted plane 0–4 px (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 7. In-focus oil liquid: crisp rims + smooth parabolic domes -> 1 ────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 1.5 + (s % 4) * 0.5;
    const r = sharpnessLayers([withGrain(makeOilDomes(s * 101, w, h, { nCrisp: 10, nDomes: 22 }), w, h, grain, s + 800)]);
    ok(r?.count === 1, `oil domes + crisp rims (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 8. Domes alone in focus with only a few crisp rims -> 1 ─────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 1.5 + (s % 4) * 0.5;
    const r = sharpnessLayers([withGrain(makeOilDomes(s * 107, w, h, { nCrisp: 3, nDomes: 24 }), w, h, grain, s + 850)]);
    ok(r?.count === 1, `domes + few crisp rims (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 9. Sharp glitter (1-3 px) over soft streaks and bokeh (4-10 px) -> 2 ───
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 1.8 + (s % 3) * 0.5, bokehR = 2.8 + (s % 3) * 0.9;
    const r = sharpnessLayers([withGrain(makeGlitter(s * 131, w, h, { nSharp: 55, nBokeh: 70, nStreaks: 12, bokehR }), w, h, grain, s + 900)]);
    ok(r?.count === 2 && r.layers[0].blurPx < 1.5 && r.layers[1].blurPx > 1.8,
      `glitter + bokeh + soft streaks (${w}x${h}, seed ${s}, bokehR ${f1(bokehR)}, grain ${grain}): ${descLayers(r)} (expected 2)`);
  }
}

// ─── 10. Glitter alone all sharp -> 1 ────────────────────────────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2);
    const r = sharpnessLayers([withGrain(makeGlitter(s * 151, w, h, { nSharp: 90, nBokeh: 0, nStreaks: 0 }), w, h, grain, s + 950)]);
    ok(r?.count === 1, `glitter alone all sharp (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 11. Glitter all one bokeh size -> 1 ─────────────────────────────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2), bokehR = 3.0 + (s % 3) * 0.6;
    const r = sharpnessLayers([withGrain(makeGlitter(s * 157, w, h, { nSharp: 0, nBokeh: 80, nStreaks: 0, bokehR }), w, h, grain, s + 1000)]);
    ok(r?.count === 1, `glitter all one bokeh size (${w}x${h}, seed ${s}, bokehR ${f1(bokehR)}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 12. Two stills each of one plane at different sharpness -> 1 ────────────
for (const w of WIDTHS) {
  const h = Math.round(w * 0.75);
  for (const s of SEEDS) {
    const grain = 2 + (s % 2);
    const sharpStill = withGrain(makeStrokesAndDiscs(s * 179, w, h), w, h, grain, s + 1050);
    const softStill = withGrain(blur(makeStrokesAndDiscs(s * 181, w, h), w, h, 3.5), w, h, grain, s + 1060);
    const r = sharpnessLayers([sharpStill, softStill]);
    ok(r?.count === 1, `two stills diff sharpness (${w}x${h}, seed ${s}, grain ${grain}): ${descLayers(r)} (expected 1)`);
  }
}

// ─── 13. Pure grain -> null; depthLines contract ─────────────────────────────
{
  const g480 = sharpnessLayers([withGrain(new Float32Array(480 * 360).fill(0.5), 480, 360, 3, 701)]);
  const g640 = sharpnessLayers([withGrain(new Float32Array(640 * 480).fill(0.5), 640, 480, 3, 702)]);
  ok(g480 === null && g640 === null, `pure sensor grain (sigma 3, no edges): 480 -> ${g480}, 640 -> ${g640} (both null)`);
  ok(sharpnessLayers([]) === null, 'empty stills list -> null');
  const dlNull = depthLines(null, null).join('\n');
  ok(/\*\*focus layers\*\*: not read/.test(dlNull), `depthLines(null): ${dlNull}`);
  const sample = sharpnessLayers([withGrain(makeStrokesAndDiscs(99, 640, 480), 640, 480, 2, 703)]);
  const dl = depthLines(sample, null).join('\n');
  ok(/\*\*focus layers\*\*: 1 \(100% at blur [\d.]+ px\)/.test(dl), `depthLines(1 layer): ${dl}`);
}

console.log(`\n${oks} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
