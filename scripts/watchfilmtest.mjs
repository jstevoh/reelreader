#!/usr/bin/env node
/**
 * `node scripts/watchfilmtest.mjs`: known answers for the thin-film order read
 * (scripts/watchfilm.mjs, PLAN R-59).
 *
 * A wedge of soap film 0 to 1000 nm thick (refractive index 1.33, two
 * reflections with a half-wave loss) must read as following Newton's sequence
 * whichever way it is turned and with the light 30% dimmer (either in linear
 * light or in sRGB); the same colours shuffled, a plain rainbow in spectral
 * order (forward, reversed, rotated to any starting hue, monochromatic, or
 * wrapped twice), and two-colour gradients must not. Every case prints its
 * score beside the check line.
 */

import { toWork } from './watchimage.mjs';
import { newtonColor, newtonSeries, filmOrder, filmFrame, FILM_INDEX, FILM_THRESHOLD } from './watchfilm.mjs';

let fails = 0, oks = 0;
const ok = (cond, msg) => { if (cond) { oks++; console.log(`ok    ${msg}`); } else { fails++; console.log(`FAIL  ${msg}`); } };
const f3 = x => (x == null ? '–' : Number(x).toFixed(3));
const say = r => `score ${f3(r.score)}, r2 ${f3(r.r2)}, hue ${f3(r.hueCorr)}, ${r.d0 ?? '–'}..${r.d1 ?? '–'} nm${r.angleDeg != null ? `, ${r.angleDeg}°` : ''}${r.reason ? `, ${r.reason}` : ''}`;

// Seeded PRNG so every run draws the exact same shuffles and pairs.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const shuffle = (arr, rand) => { const b = [...arr]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const srgbToLin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linToSrgb = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp01 = v => Math.max(0, Math.min(1, v));
const hsvToSrgb = (h, s, v) => {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
};
const lerpRgb = (a, b, n) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return a.map((v, c) => v + (b[c] - v) * t); });
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// Build an RGB24 frame evaluated across a rotated coordinate u in [0, 1].
function makeGradientFrame(w, h, angleDeg, colorAt) {
  const rad = (angleDeg * Math.PI) / 180, ux = Math.cos(rad), uy = Math.sin(rad);
  let tMin = Infinity, tMax = -Infinity;
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
    const t = x * ux + y * uy;
    if (t < tMin) tMin = t;
    if (t > tMax) tMax = t;
  }
  const span = tMax - tMin || 1, px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = Math.max(0, Math.min(1, (x * ux + y * uy - tMin) / span));
    const [r, g, b] = colorAt(u), p = (y * w + x) * 3;
    px[p] = Math.round(clamp01(r) * 255);
    px[p + 1] = Math.round(clamp01(g) * 255);
    px[p + 2] = Math.round(clamp01(b) * 255);
  }
  return toWork(px, w, h);
}

// ─── physics of Newton's series (n = 1.33, half-wave loss) ───────────────────
{
  const c0 = newtonColor(0);
  const c103 = newtonColor(103);
  const c169 = newtonColor(169);
  const c202 = newtonColor(202);
  const c244 = newtonColor(244);
  const c330 = newtonColor(330);
  ok(FILM_INDEX === 1.33 && c0.value < 0.01, `0 nm is Newton black (value ${f3(c0.value)})`);
  ok(c103.value > 0.9 && c103.chroma < 0.1, `103 nm is first-order silvery white (value ${f3(c103.value)}, chroma ${f3(c103.chroma)})`);
  ok(c169.hue >= 25 && c169.hue <= 50 && c169.chroma > 0.5, `169 nm is first-order gold (hue ${c169.hue.toFixed(0)}°, chroma ${f3(c169.chroma)})`);
  ok(c202.hue >= 270 && c202.hue <= 325 && c202.chroma > 0.4, `202 nm is first-order magenta-purple (hue ${c202.hue.toFixed(0)}°, chroma ${f3(c202.chroma)})`);
  ok(c244.hue >= 190 && c244.hue <= 230 && c244.chroma > 0.7, `244 nm is second-order blue (hue ${c244.hue.toFixed(0)}°, chroma ${f3(c244.chroma)})`);
  ok(c330.hue >= 40 && c330.hue <= 65 && c330.chroma > 0.6, `330 nm is second-order yellow (hue ${c330.hue.toFixed(0)}°, chroma ${f3(c330.chroma)})`);
  const sLow = newtonSeries({ minNm: 200, maxNm: 500, stepNm: 10 });
  const sHigh = newtonSeries({ minNm: 700, maxNm: 1000, stepNm: 10 });
  const meanChroma = s => s.reduce((a, c) => a + c.chroma, 0) / s.length;
  ok(meanChroma(sHigh) < meanChroma(sLow) * 0.7, `higher orders wash out (chroma ${f3(meanChroma(sHigh))} at 700..1000 nm vs ${f3(meanChroma(sLow))} at 200..500 nm)`);
}

// ─── 1D colour sequences ─────────────────────────────────────────────────────
{
  const M = 64, rand = rng(59);
  const wedge = Array.from({ length: M }, (_, i) => { const c = newtonColor((1000 * i) / (M - 1)); return [c.r, c.g, c.b]; });
  const rFwd = filmOrder(wedge);
  const rRev = filmOrder([...wedge].reverse());
  const rDimLin = filmOrder(wedge.map(p => p.map(v => linToSrgb(0.7 * srgbToLin(v)))));
  const rDimSrgb = filmOrder(wedge.map(p => p.map(v => 0.7 * v)));
  const rEE = filmOrder(Array.from({ length: M }, (_, i) => { const c = newtonColor((1000 * i) / (M - 1), { tempK: 0 }); return [c.r, c.g, c.b]; }));
  const rAng = filmOrder(Array.from({ length: M }, (_, i) => { const c = newtonColor((1000 * i) / (M - 1), { angleDeg: 30 }); return [c.r, c.g, c.b]; }));
  const rSub = filmOrder(Array.from({ length: M }, (_, i) => { const c = newtonColor(150 + (350 * i) / (M - 1)); return [c.r, c.g, c.b]; }));
  ok(rFwd.inOrder && rFwd.score > 0.98 && Math.abs(rFwd.d0) <= 10 && Math.abs(rFwd.d1 - 1000) <= 10, `1D wedge 0..1000 nm: ${say(rFwd)}`);
  ok(rRev.inOrder && rRev.score > 0.98 && Math.abs(rRev.d0 - 1000) <= 10 && Math.abs(rRev.d1) <= 10, `1D wedge 1000..0 nm: ${say(rRev)}`);
  ok(rDimLin.inOrder && rDimLin.score > 0.98 && Math.abs(rDimLin.gain - 0.7) < 0.02, `1D wedge 30% dimmer (linear): ${say(rDimLin)}, gain ${f3(rDimLin.gain)}`);
  ok(rDimSrgb.inOrder && rDimSrgb.score > 0.98, `1D wedge 30% dimmer (sRGB): ${say(rDimSrgb)}, gain ${f3(rDimSrgb.gain)}`);
  ok(rEE.inOrder && rEE.score > 0.95, `1D wedge equal-energy light: ${say(rEE)}`);
  ok(rAng.inOrder && rAng.score > 0.95, `1D wedge 30° incidence: ${say(rAng)}`);
  ok(rSub.inOrder && rSub.score > 0.95, `1D partial wedge 150..500 nm: ${say(rSub)}`);

  // Shuffled colours (same colour set, order destroyed)
  const rShuf = filmOrder(shuffle(wedge, rand));
  let maxShuf = rShuf.r2;
  for (let k = 0; k < 15; k++) maxShuf = Math.max(maxShuf, filmOrder(shuffle(wedge, rand)).r2);
  const bands = Array.from({ length: 8 }, (_, b) => wedge.slice(b * 8, (b + 1) * 8));
  const rBand = filmOrder(shuffle(bands, rand).flat());
  ok(!rShuf.inOrder && maxShuf < FILM_THRESHOLD, `1D shuffled wedge (16 seeds max r2 ${f3(maxShuf)}): ${say(rShuf)}`);
  ok(!rBand.inOrder && rBand.r2 < FILM_THRESHOLD, `1D 8-band shuffled wedge: ${say(rBand)}`);

  // Rainbows: forward, reversed, all starting hues and directions, two-cycle
  const rRbFwd = filmOrder(Array.from({ length: M }, (_, i) => hsvToSrgb((360 * i) / (M - 1), 1, 1)));
  const rRbRev = filmOrder(Array.from({ length: M }, (_, i) => hsvToSrgb((-360 * i) / (M - 1), 1, 1)));
  let worstRb1 = -9, worstRb2 = -9;
  for (let h0 = 0; h0 < 360; h0 += 30) {
    for (const dir of [1, -1]) {
      worstRb1 = Math.max(worstRb1, filmOrder(Array.from({ length: M }, (_, i) => hsvToSrgb(h0 + (dir * 360 * i) / (M - 1), 1, 1))).r2);
      worstRb2 = Math.max(worstRb2, filmOrder(Array.from({ length: M }, (_, i) => hsvToSrgb(h0 + (dir * 720 * i) / (M - 1), 1, 1))).r2);
    }
  }
  ok(!rRbFwd.inOrder && !rRbRev.inOrder && worstRb1 < FILM_THRESHOLD, `1D rainbow 0..360° fwd/rev (24 shifts max r2 ${f3(worstRb1)}): ${say(rRbFwd)}`);
  ok(worstRb2 < FILM_THRESHOLD, `1D two-cycle rainbow 0..720° (24 shifts max r2 ${f3(worstRb2)})`);

  // Two-colour gradients
  const pairs = {
    'red->blue': lerpRgb([1, 0, 0], [0, 0, 1], M),
    'yellow->purple': lerpRgb([1, 0.9, 0.2], [0.6, 0, 0.8], M),
    'cyan->magenta': lerpRgb([0, 1, 1], [1, 0, 1], M),
    'black->white': lerpRgb([0, 0, 0], [1, 1, 1], M),
  };
  for (const [name, seq] of Object.entries(pairs)) {
    const r = filmOrder(seq);
    ok(!r.inOrder && r.r2 < FILM_THRESHOLD, `1D two-colour ${name}: ${say(r)}`);
  }
  let maxPair = -9;
  for (let k = 0; k < 100; k++) {
    const a = [rand(), rand(), rand()], b = [rand(), rand(), rand()];
    maxPair = Math.max(maxPair, filmOrder(lerpRgb(a, b, M)).r2);
  }
  ok(maxPair < FILM_THRESHOLD, `1D 100 random two-colour gradients (max r2 ${f3(maxPair)})`);

  // Degenerate inputs
  const rShort = filmOrder(wedge.slice(0, 4));
  const rFlat = filmOrder(Array.from({ length: M }, () => [0.5, 0.5, 0.5]));
  const rTiny = filmOrder(wedge.map(p => p.map(v => linToSrgb(0.5 + 0.002 * srgbToLin(v)))));
  ok(!rShort.inOrder && rShort.score === 0, `1D too few samples: ${say(rShort)}`);
  ok(!rFlat.inOrder && rFlat.score === 0, `1D solid colour: ${say(rFlat)}`);
  ok(!rTiny.inOrder && rTiny.score === 0, `1D tiny wiggle on grey: ${say(rTiny)}`);
}

// ─── 2D frames: turned every way, dimmed, and negative controls ──────────────
{
  const W = 200, H = 160, rand = rng(101);
  const newtonAt = (u, scale = 1, srgbScale = 1) => {
    const c = newtonColor(1000 * u);
    return [c.r, c.g, c.b].map(v => linToSrgb(scale * srgbToLin(v)) * srgbScale);
  };
  for (const ang of [0, 90, 180, 270, 37, 135]) {
    const r = filmFrame(makeGradientFrame(W, H, ang, u => newtonAt(u)));
    ok(r.inOrder && r.score > 0.97 && r.coherence > 0.95 && angleDiff(r.angleDeg, ang) < 3, `2D wedge turned ${ang}°: ${say(r)}`);
  }
  const rDimLin = filmFrame(makeGradientFrame(W, H, 37, u => newtonAt(u, 0.7, 1)));
  const rDimSrgb = filmFrame(makeGradientFrame(W, H, 217, u => newtonAt(u, 1, 0.7)));
  ok(rDimLin.inOrder && rDimLin.score > 0.97 && angleDiff(rDimLin.angleDeg, 37) < 3, `2D wedge 37°, 30% dimmer (linear): ${say(rDimLin)}, gain ${f3(rDimLin.gain)}`);
  ok(rDimSrgb.inOrder && rDimSrgb.score > 0.97 && angleDiff(rDimSrgb.angleDeg, 217) < 3, `2D wedge 217°, 30% dimmer (sRGB): ${say(rDimSrgb)}, gain ${f3(rDimSrgb.gain)}`);

  // Shuffled 2D bands (same colours as 12 stripes permuted)
  const stripeColors = Array.from({ length: 12 }, (_, i) => { const c = newtonColor((1000 * (i + 0.5)) / 12); return [c.r, c.g, c.b]; });
  const permStripes = shuffle(stripeColors, rand);
  const rStripes = filmFrame(makeGradientFrame(W, H, 0, u => permStripes[Math.min(11, Math.floor(u * 12))]));
  ok(!rStripes.inOrder && rStripes.coherence > 0.95, `2D shuffled Newton stripes: ${say(rStripes)}`);

  // Shuffled individual pixels
  const basePx = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = newtonColor((1000 * x) / (W - 1)), p = (y * W + x) * 3;
    basePx[p] = Math.round(c.r * 255); basePx[p + 1] = Math.round(c.g * 255); basePx[p + 2] = Math.round(c.b * 255);
  }
  const idx = shuffle(Array.from({ length: W * H }, (_, i) => i), rand);
  const shufPx = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { basePx.copy(shufPx, i * 3, idx[i] * 3, idx[i] * 3 + 3); }
  const rPxShuf = filmFrame(toWork(shufPx, W, H));
  ok(!rPxShuf.inOrder, `2D pixel-shuffled wedge: ${say(rPxShuf)}`);

  // Plain rainbow in spectral order (0° and 45°, both directions)
  const rRb0 = filmFrame(makeGradientFrame(W, H, 0, u => hsvToSrgb(360 * u, 1, 1)));
  const rRb45 = filmFrame(makeGradientFrame(W, H, 45, u => hsvToSrgb(360 * (1 - u), 1, 1)));
  ok(!rRb0.inOrder, `2D plain rainbow 0°: ${say(rRb0)}`);
  ok(!rRb45.inOrder, `2D plain rainbow 45° rev: ${say(rRb45)}`);

  // Two-colour gradients
  const rPair1 = filmFrame(makeGradientFrame(W, H, 20, u => [1 - u, 0, u]));
  const rPair2 = filmFrame(makeGradientFrame(W, H, 90, u => [1 - 0.4 * u, 0.9 * (1 - u), 0.2 + 0.6 * u]));
  const rPair3 = filmFrame(makeGradientFrame(W, H, 0, u => [u, u, u]));
  ok(!rPair1.inOrder, `2D two-colour red->blue: ${say(rPair1)}`);
  ok(!rPair2.inOrder, `2D two-colour yellow->purple: ${say(rPair2)}`);
  ok(!rPair3.inOrder, `2D two-colour black->white: ${say(rPair3)}`);

  // Flat solid frame
  const rSolid = filmFrame(makeGradientFrame(W, H, 0, () => [0.4, 0.6, 0.8]));
  ok(!rSolid.inOrder && rSolid.score === 0, `2D flat solid frame: ${say(rSolid)}`);
}

console.log(fails ? `\n${fails} of ${oks + fails} FAILED` : `\nall ${oks} ok`);
process.exit(fails ? 1 : 0);
