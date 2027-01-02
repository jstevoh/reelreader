#!/usr/bin/env node
/**
 * `node scripts/watchfocustest.mjs`: focus over time (scripts/watchfocus.mjs,
 * PLAN R-85) held to made frames and encoded clips with known answers.
 *
 * Checks:
 *   1. `focusFrame` matches `blurRatio` (watchquality.mjs) on unmasked frames,
 *      runs fast enough for 1000 320-wide samples, and excludes the overlay mask
 *      with no edge bleed.
 *   2. Real focus events read as what they are: pulled off (sharp -> soft),
 *      pulled in (soft -> sharp), pulled off then pulled in (two legs), a pull
 *      with a tiny dip under the reversal bar (one leg), and racks (left/right,
 *      top/bottom, centre/edges) even when whole-frame blur stays flat.
 *   3. Every look-alike is rejected: pan with horizontal motion blur, tilt with
 *      vertical motion blur, push in with radial motion blur, push in without
 *      motion blur, brightness ramp / fade, soft object entering a sharp frame,
 *      hard cut sharp -> soft, dissolve sharp -> soft, title card between sharp
 *      and soft, held sharp, held soft, heavy noise, freeze, and small
 *      breathing under the bar.
 *   4. End to end through `watchVideo`: `design.quality.blurTrend`,
 *      `design.focus.events`, and the `## Picture quality` lines in summary.md.
 *
 * Nothing private; node and ffmpeg only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { blurRatio } from './watchquality.mjs';
import { focusFrame, focusRead, focusLines } from './watchfocus.mjs';
import { cameraTrack } from './watchcamera.mjs';
import { boxBlur3 } from './watchknown.mjs';

let oks = 0, fails = 0;
const ok = (cond, msg, detail = '') => {
  if (cond) { oks++; console.log(`ok    ${msg}${detail ? ` — ${detail}` : ''}`); }
  else { fails++; console.log(`FAIL  ${msg}${detail ? ` — ${detail}` : ''}`); }
};
const f2 = x => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(2));
const f3 = x => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(3));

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
const gauss = r => () => Math.sqrt(-2 * Math.log(Math.max(1e-12, 1 - r()))) * Math.cos(2 * Math.PI * r());

const W = 320, H = 180;

/** A textured luminance plane (0..1) with large forms, mid blobs and fine hard detail. */
function makeScene(seed = 1, w = W, h = H) {
  const r = rng(seed);
  const L = new Float32Array(w * h);
  // Base gradient.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    L[y * w + x] = 0.28 + 0.24 * (x / w) + 0.16 * (y / h);
  }
  // Large forms for coarse layout (as walls, sky, foreground).
  for (let i = 0; i < 6; i++) {
    const cx = r() * w, cy = r() * h, rx = 45 + r() * 80, ry = 35 + r() * 65, a = (r() - 0.5) * 0.45;
    for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(h, cy + ry); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(w, cx + rx); x++) {
        const d2 = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d2 < 1) L[y * w + x] += a * Math.min(1, 3 * (1 - d2));
      }
    }
  }
  // Hard bars and fine strokes so sharp frames are truly pin sharp.
  for (let i = 0; i < 30; i++) {
    const x0 = Math.floor(r() * w), y0 = Math.floor(r() * h);
    const bw = 4 + Math.floor(r() * 18), bh = 4 + Math.floor(r() * 18), a = (r() - 0.5) * 0.45;
    for (let y = y0; y < Math.min(h, y0 + bh); y++) {
      for (let x = x0; x < Math.min(w, x0 + bw); x++) L[y * w + x] += a;
    }
  }
  for (let i = 0; i < 550; i++) {
    const x0 = r() * w, y0 = r() * h, len = 4 + r() * 16, ang = r() * Math.PI, v = r() < 0.5 ? 0.35 : -0.35;
    for (let k = 0; k < len; k++) {
      const x = Math.round(x0 + k * Math.cos(ang)), y = Math.round(y0 + k * Math.sin(ang));
      if (x >= 0 && y >= 0 && x < w && y < h) L[y * w + x] += v;
    }
  }
  for (let i = 0; i < L.length; i++) L[i] = Math.max(0.02, Math.min(0.98, L[i]));
  return L;
}

/** Smooth isotropic Gaussian blur on a 1-channel plane via 3 box passes. */
function blurL(src, sigma, w = W, h = H) {
  if (!(sigma > 0.25)) return Float32Array.from(src);
  const rgb = new Float32Array(w * h * 3);
  for (let i = 0; i < src.length; i++) rgb[i * 3] = src[i];
  boxBlur3(rgb, w, h, sigma);
  const out = new Float32Array(w * h);
  for (let i = 0; i < src.length; i++) out[i] = rgb[i * 3];
  return out;
}

/** Directional box motion blur along `(dx, dy)` of half-length `len` pixels. */
function motionBlur(src, dx, dy, len, w = W, h = H) {
  if (!(len >= 0.5)) return Float32Array.from(src);
  const out = new Float32Array(w * h);
  const steps = Math.max(3, Math.ceil(len * 2) | 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = 0; k < steps; k++) {
      const u = (k / (steps - 1)) - 0.5;
      const sx = Math.max(0, Math.min(w - 1, Math.round(x + u * len * 2 * dx)));
      const sy = Math.max(0, Math.min(h - 1, Math.round(y + u * len * 2 * dy)));
      s += src[sy * w + sx];
    }
    out[y * w + x] = s / steps;
  }
  return out;
}

/** Radial motion blur (simulates camera push in shutter smear). */
function radialMotionBlur(src, strength, w = W, h = H) {
  if (!(strength >= 0.005)) return Float32Array.from(src);
  const out = new Float32Array(w * h);
  const cx = w / 2, cy = h / 2, steps = 9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy;
    let s = 0;
    for (let k = 0; k < steps; k++) {
      const sc = 1 + ((k / (steps - 1)) - 0.5) * 2 * strength;
      const sx = Math.max(0, Math.min(w - 1, Math.round(cx + dx * sc)));
      const sy = Math.max(0, Math.min(h - 1, Math.round(cy + dy * sc)));
      s += src[sy * w + sx];
    }
    out[y * w + x] = s / steps;
  }
  return out;
}

/** Sample a `sw`×`sh` plane into a `dw`×`dh` frame with zoom/pan/tilt (bilinear, clamped). */
function warp(src, { cx = W, cy = H, zoom = 1 } = {}, sw = W * 2, sh = H * 2, dw = W, dh = H) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    const sx = Math.max(0, Math.min(sw - 1.001, cx + (x - dw / 2) / zoom));
    const sy = Math.max(0, Math.min(sh - 1.001, cy + (y - dh / 2) / zoom));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    const p = y0 * sw + x0;
    out[y * dw + x] = (src[p] * (1 - fx) + src[p + 1] * fx) * (1 - fy) + (src[p + sw] * (1 - fx) + src[p + sw + 1] * fx) * fy;
  }
  return out;
}

function addGrain(src, sigma, seed) {
  const g = gauss(rng(seed));
  return Float32Array.from(src, v => Math.max(0, Math.min(1, v + (sigma / 255) * g())));
}

function makeRows(n, rate, flags = () => ({})) {
  return Array.from({ length: n }, (_, k) => ({ t: k / rate, ...flags(k) }));
}

const sceneA = makeScene(11);
const sceneB = makeScene(29);
const bigScene = makeScene(41, W * 2, H * 2);

// ─── 1. fast Crete equivalence, speed, and overlay mask ──────────────────────
{
  const sharp = sceneA, soft = blurL(sceneA, 3);
  const fS = focusFrame(sharp, W, H), fB = focusFrame(soft, W, H);
  const refS = blurRatio(sharp, W, H), refB = blurRatio(soft, W, H);
  ok(Math.abs(fS.blur - refS) < 1e-6 && Math.abs(fB.blur - refB) < 1e-6,
    `focusFrame matches watchquality.blurRatio (sharp ${f3(fS.blur)} vs ${f3(refS)}, soft ${f3(fB.blur)} vs ${f3(refB)})`);
  ok(fS.gridBx.length === 48 && fS.gridBy.length === 48 && fS.bx != null && fS.by != null,
    `returns 8×6 grid keeping bx (${f2(fS.bx)}) and by (${f2(fS.by)}) apart`);
  const flat = new Float32Array(W * H).fill(0.5);
  const fFlat = focusFrame(flat, W, H);
  ok(fFlat.blur === null && fFlat.bx === null && fFlat.by === null, 'flat grey returns null ratios');

  // Speed: 1000 frames at 320×180 should finish comfortably fast.
  const t0 = Date.now();
  for (let i = 0; i < 1000; i++) focusFrame(sharp, W, H);
  const ms = Date.now() - t0;
  ok(ms < 5000, `1000 320×180 frames measured in ${ms} ms`);

  // Overlay mask: stamp a sharp high-contrast checkerboard in a 100×80 corner box
  // onto a soft frame; unmasked it looks sharper, masked it matches the clean soft frame.
  const withLogo = Float32Array.from(soft);
  const mask = new Uint8Array(W * H);
  for (let y = 10; y < 90; y++) for (let x = 10; x < 110; x++) {
    withLogo[y * W + x] = ((x + y) & 1) ? 1 : 0;
    mask[y * W + x] = 1;
  }
  const fNoMask = focusFrame(withLogo, W, H, null);
  const fMasked = focusFrame(withLogo, W, H, mask);
  ok(fNoMask.blur < fB.blur - 0.1 && Math.abs(fMasked.blur - fB.blur) < 0.02,
    `overlay mask excludes corner logo with no bleed (clean ${f3(fB.blur)}, unmasked ${f3(fNoMask.blur)}, masked ${f3(fMasked.blur)})`);
}

// ─── 2. positive focus events ────────────────────────────────────────────────
const RATE = 10;
{
  // Pulled off: 0 -> 4 px over 6 s.
  const frames = Array.from({ length: 60 }, (_, k) => focusFrame(addGrain(blurL(sceneA, (4 * k) / 59), 1.5, 100 + k), W, H));
  const r = focusRead({ frames, rows: makeRows(60, RATE), rate: RATE });
  ok(r.events.length === 1 && r.events[0].kind === 'pulled off' && r.blurTrend?.rise > 0.1,
    `pulled off 0 → 4 px detected (${JSON.stringify(r.events[0])})`);

  // Pulled in: 4 -> 0 px over 6 s.
  const framesIn = Array.from({ length: 60 }, (_, k) => focusFrame(addGrain(blurL(sceneA, (4 * (59 - k)) / 59), 1.5, 200 + k), W, H));
  const rIn = focusRead({ frames: framesIn, rows: makeRows(60, RATE), rate: RATE });
  ok(rIn.events.length === 1 && rIn.events[0].kind === 'pulled in' && rIn.blurTrend?.rise < -0.1,
    `pulled in 4 → 0 px detected (${JSON.stringify(rIn.events[0])})`);

  // Pull off then pull in: two legs (0 -> 3.5 -> 0 px over 8 s).
  const framesZZ = Array.from({ length: 80 }, (_, k) => {
    const s = k <= 40 ? (3.5 * k) / 40 : (3.5 * (79 - k)) / 39;
    return focusFrame(addGrain(blurL(sceneA, s), 1.2, 300 + k), W, H);
  });
  const rZZ = focusRead({ frames: framesZZ, rows: makeRows(80, RATE), rate: RATE });
  ok(rZZ.events.length === 2 && rZZ.events[0].kind === 'pulled off' && rZZ.events[1].kind === 'pulled in',
    `pull off then pull in splits into two events (${rZZ.events.map(e => `${e.kind} ${f2(e.from)}–${f2(e.to)}`).join(', ')})`);

  // Pull with a slight mid-pull dip under the reversal bar stays one leg.
  const framesDip = Array.from({ length: 60 }, (_, k) => {
    let s = (4 * k) / 59;
    if (k >= 25 && k <= 29) s -= 0.12;
    return focusFrame(blurL(sceneA, Math.max(0, s)), W, H);
  });
  const rDip = focusRead({ frames: framesDip, rows: makeRows(60, RATE), rate: RATE });
  ok(rDip.events.length === 1 && rDip.events[0].kind === 'pulled off',
    `pull with small mid-pull dip stays one leg (${rDip.events.length} event)`);

  // Rack focus: left half softens (0 -> 3.5 px) while right half sharpens (3.5 -> 0 px).
  const makeRack = (pred, label) => {
    const fs_ = Array.from({ length: 50 }, (_, k) => {
      const u = k / 49;
      const sA = blurL(sceneA, 3.5 * u);
      const sB = blurL(sceneA, 3.5 * (1 - u));
      const out = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        out[y * W + x] = pred(x, y) ? sA[y * W + x] : sB[y * W + x];
      }
      return focusFrame(addGrain(out, 1.0, 400 + k), W, H);
    });
    const res = focusRead({ frames: fs_, rows: makeRows(50, RATE), rate: RATE });
    return { res, line: focusLines(res)[0] || '', label };
  };
  const rackLR = makeRack((x) => x < W / 2, 'left/right');
  const eLR = rackLR.res.events[0];
  ok(rackLR.res.events.length === 1 && eLR.kind === 'racked' && eLR.soft === 'left' && eLR.sharp === 'right',
    `rack left/right detected even with flat whole-frame blur (${rackLR.line})`);
  const rackTB = makeRack((x, y) => y < H / 2, 'top/bottom');
  const eTB = rackTB.res.events[0];
  ok(rackTB.res.events.length === 1 && eTB.kind === 'racked' && eTB.soft === 'top' && eTB.sharp === 'bottom',
    `rack top/bottom detected (${rackTB.line})`);
  const rackCE = makeRack((x, y) => Math.hypot((x - W / 2) / (W / 2), (y - H / 2) / (H / 2)) < 0.62, 'centre/edges');
  const eCE = rackCE.res.events[0];
  ok(rackCE.res.events.length === 1 && eCE.kind === 'racked' && eCE.soft === 'centre' && eCE.sharp === 'edges',
    `rack centre/edges detected (${rackCE.line})`);

  // Homogeneous scene (low coarse variance) still reads a focus pull.
  const homo = new Float32Array(W * H).fill(0.5);
  const rh = rng(77);
  for (let i = 0; i < 900; i++) {
    const x0 = rh() * W, y0 = rh() * H, len = 4 + rh() * 14, ang = rh() * Math.PI, v = rh() < 0.5 ? 0.3 : -0.3;
    for (let k = 0; k < len; k++) {
      const x = Math.round(x0 + k * Math.cos(ang)), y = Math.round(y0 + k * Math.sin(ang));
      if (x >= 0 && y >= 0 && x < W && y < H) homo[y * W + x] = Math.max(0.05, Math.min(0.95, homo[y * W + x] + v));
    }
  }
  const fHomo = Array.from({ length: 50 }, (_, k) => focusFrame(blurL(homo, (3.5 * k) / 49), W, H));
  const rHomo = focusRead({ frames: fHomo, rows: makeRows(50, RATE), rate: RATE });
  ok(rHomo.events.length === 1 && rHomo.events[0].kind === 'pulled off',
    `homogeneous textured scene (low coarse variance) still reads pulled off`);

  // Flowing (rearranging) texture: domain-warped drifting waves whose coarse
  // layout rearranges over 3 s (end-to-end r ~ 0.35, neighbour 0.3 s r > 0.95).
  const flowFrame = t => {
    const L = new Float32Array(W * H), u = t * 0.25;
    for (let y = 0; y < H; y++) {
      const ny = y / H;
      for (let x = 0; x < W; x++) {
        const nx = x / W;
        const wx = nx + 0.14 * Math.sin(ny * 7 + u * 1.1) + 0.09 * Math.cos((nx + ny) * 9 - u * 0.9);
        const wy = ny + 0.14 * Math.cos(nx * 6 - u) + 0.09 * Math.sin((nx - ny) * 8 + u * 1.2);
        const c1 = Math.sin(wx * 10 + u * 0.7) * Math.cos(wy * 8 - u * 0.6);
        const c2 = Math.sin(wx * 19 - wy * 15 + u * 1.3);
        const c3 = Math.cos(wx * 31 + wy * 27 - u * 1.7);
        L[y * W + x] = Math.max(0.02, Math.min(0.98, 0.5 + 0.35 * Math.tanh(4 * c1) + 0.18 * Math.tanh(5 * c2) + 0.12 * Math.tanh(6 * c3)));
      }
    }
    return L;
  };
  const flowNone = Array.from({ length: 60 }, (_, k) => focusFrame(flowFrame(k / RATE), W, H));
  const rFlowNone = focusRead({ frames: flowNone, rows: makeRows(60, RATE), rate: RATE });
  ok(rFlowNone.events.length === 0,
    `flowing texture with no pull reads steady (${rFlowNone.events.length} events)`);

  const flowOff = Array.from({ length: 60 }, (_, k) => {
    const u = Math.max(0, Math.min(1, (k - 15) / 30));
    return focusFrame(blurL(flowFrame(k / RATE), 4 * u), W, H);
  });
  const rFlowOff = focusRead({ frames: flowOff, rows: makeRows(60, RATE), rate: RATE });
  ok(rFlowOff.events.length === 1 && rFlowOff.events[0].kind === 'pulled off',
    `flowing texture pulled off detected (${JSON.stringify(rFlowOff.events[0])})`);

  const flowIn = Array.from({ length: 60 }, (_, k) => {
    const u = Math.max(0, Math.min(1, (k - 15) / 30));
    return focusFrame(blurL(flowFrame(k / RATE), 4 * (1 - u)), W, H);
  });
  const rFlowIn = focusRead({ frames: flowIn, rows: makeRows(60, RATE), rate: RATE });
  ok(rFlowIn.events.length === 1 && rFlowIn.events[0].kind === 'pulled in',
    `flowing texture pulled in detected (${JSON.stringify(rFlowIn.events[0])})`);

  const flowRack = Array.from({ length: 60 }, (_, k) => {
    const u = Math.max(0, Math.min(1, (k - 15) / 30));
    const base = flowFrame(k / RATE);
    const sA = blurL(base, 3.5 * u), sB = blurL(base, 3.5 * (1 - u));
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = x < W / 2 ? sA[y * W + x] : sB[y * W + x];
    return focusFrame(out, W, H);
  });
  const rFlowRack = focusRead({ frames: flowRack, rows: makeRows(60, RATE), rate: RATE });
  ok(rFlowRack.events.length === 1 && rFlowRack.events[0].kind === 'racked' && rFlowRack.events[0].soft === 'left' && rFlowRack.events[0].sharp === 'right',
    `flowing texture racked left/right detected (${focusLines(rFlowRack)[0] || ''})`);
}

// ─── 3. every look-alike must NOT read as a focus event ──────────────────────
const checkNone = (name, frames, rows = makeRows(frames.length, RATE)) => {
  const r = focusRead({ frames, rows, rate: RATE });
  const b0 = frames[0]?.blur, b1 = frames[frames.length - 1]?.blur;
  ok(r.events.length === 0 && r.blurTrend === null,
    `not a focus event: ${name} (blur ${f2(b0)} → ${f2(b1)}, events ${r.events.length})`,
    r.events.length ? JSON.stringify(r.events) : '');
};

// Pan at speed with horizontal motion blur.
checkNone('pan with horizontal motion blur', Array.from({ length: 50 }, (_, k) => {
  const p = warp(bigScene, { cx: W * 0.6 + k * 4.5, cy: H });
  return focusFrame(motionBlur(p, 1, 0, (4 * k) / 49), W, H);
}));

// Tilt at speed with vertical motion blur.
checkNone('tilt with vertical motion blur', Array.from({ length: 50 }, (_, k) => {
  const p = warp(bigScene, { cx: W, cy: H * 0.6 + k * 2.5 });
  return focusFrame(motionBlur(p, 0, 1, (4 * k) / 49), W, H);
}));

// Push in at speed with radial motion blur.
checkNone('push in with radial motion blur', Array.from({ length: 50 }, (_, k) => {
  const u = k / 49;
  const p = warp(bigScene, { cx: W, cy: H, zoom: Math.exp(0.1 * u * 5) });
  return focusFrame(radialMotionBlur(p, 0.08 * u), W, H);
}));

// Push in at speed without motion blur.
checkNone('push in without motion blur', Array.from({ length: 60 }, (_, k) => {
  const p = warp(bigScene, { cx: W, cy: H, zoom: Math.exp(0.08 * (k / RATE)) });
  return focusFrame(p, W, H);
}));

// Push in of x2 over 3 s with no motion blur (both standalone and with cameraTrack).
{
  const push2L = Array.from({ length: 30 }, (_, k) => warp(bigScene, { cx: W, cy: H, zoom: Math.pow(2, k / 29) }));
  const push2F = push2L.map(p => focusFrame(p, W, H));
  checkNone('push in x2 over 3 s without motion blur', push2F);
  // Also on a slightly soft source where both scales rise together, with cameraTrack.
  const softBig = blurL(bigScene, 2, W * 2, H * 2);
  const softPushL = Array.from({ length: 30 }, (_, k) => warp(softBig, { cx: W, cy: H, zoom: Math.pow(2, k / 29) }));
  const softPushF = softPushL.map(p => focusFrame(p, W, H));
  const physF = softPushL.map(L => {
    const hw = W >> 1, hh = H >> 1, d = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const p0 = y * 2 * W + x * 2;
      d[y * hw + x] = 63.75 * (L[p0] + L[p0 + 1] + L[p0 + W] + L[p0 + W + 1]);
    }
    return { w: hw, h: hh, d };
  });
  const rows = makeRows(30, RATE);
  const cam = cameraTrack(physF, { times: rows.map(r => r.t), rate: RATE });
  const rCam = focusRead({ frames: softPushF, rows, rate: RATE, camera: cam });
  ok(rCam.events.length === 0 && rCam.blurTrend === null,
    `not a focus event: push in x2 over 3 s on soft shot with cameraTrack (events ${rCam.events.length})`,
    rCam.events.length ? JSON.stringify(rCam.events) : '');
}

// Darkening with clipping (additive brightness drop that crushes shadows to 0,
// dropping Crete's ratio from 0.96 to 0.75 while crushing gradient strength).
{
  const smooth = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    smooth[y * W + x] = 0.35 + 0.25 * Math.sin(x * 0.07) * Math.cos(y * 0.08) + 0.15 * Math.sin((x + y) * 0.11);
  }
  checkNone('darkening with clipping', Array.from({ length: 50 }, (_, k) => {
    const drop = 0.55 * (k / 49);
    return focusFrame(Float32Array.from(smooth, v => Math.max(0, v - drop)), W, H);
  }));
}

// Brightness ramp / exposure rise (0.3 -> 1.4).
checkNone('brightness ramp', Array.from({ length: 60 }, (_, k) => {
  const g = 0.3 + (1.1 * k) / 59;
  return focusFrame(Float32Array.from(sceneA, v => Math.max(0, Math.min(1, v * g))), W, H);
}));

// Fade to black.
checkNone('fade to black', Array.from({ length: 40 }, (_, k) => {
  const g = Math.max(0.02, 1 - k / 39);
  return focusFrame(Float32Array.from(sceneA, v => v * g), W, H);
}));

// Soft object entering a sharp frame (~25% of frame area, moving across).
checkNone('soft object entering a sharp frame', Array.from({ length: 50 }, (_, k) => {
  const out = Float32Array.from(sceneA);
  const u = k / 49;
  const ox = -60 + u * 220, oy = H * 0.5, rad = 48;
  for (let y = Math.max(0, Math.floor(oy - rad)); y < Math.min(H, oy + rad); y++) {
    for (let x = Math.max(0, Math.floor(ox - rad)); x < Math.min(W, ox + rad); x++) {
      const d2 = ((x - ox) ** 2 + (y - oy) ** 2) / (rad * rad);
      if (d2 < 1) out[y * W + x] = 0.25 + 0.5 * (1 - d2 * 0.3);
    }
  }
  return focusFrame(out, W, H);
}));

// Hard cut from sharp shot to soft shot.
{
  const fSharp = focusFrame(sceneA, W, H), fSoft = focusFrame(blurL(sceneA, 4), W, H);
  const frames = Array.from({ length: 60 }, (_, k) => (k < 30 ? fSharp : fSoft));
  checkNone('hard cut sharp → soft', frames, makeRows(60, RATE, k => ({ cut: k === 30 })));
}

// Dissolve from sharp shot to soft shot (marked fade during the mix).
{
  const softA = blurL(sceneA, 4);
  const frames = Array.from({ length: 60 }, (_, k) => {
    if (k < 25) return focusFrame(sceneA, W, H);
    if (k > 35) return focusFrame(softA, W, H);
    const u = (k - 25) / 10;
    return focusFrame(Float32Array.from(sceneA, (v, i) => v * (1 - u) + softA[i] * u), W, H);
  });
  checkNone('dissolve sharp → soft', frames, makeRows(60, RATE, k => ({ fade: k >= 25 && k <= 35 })));
}

// Title card separating sharp shot and soft shot.
{
  const fSharp = focusFrame(sceneA, W, H), fSoft = focusFrame(blurL(sceneB, 4), W, H);
  const frames = Array.from({ length: 60 }, (_, k) => (k < 25 ? fSharp : k > 35 ? fSoft : null));
  checkNone('title card between sharp and soft shots', frames, makeRows(60, RATE, k => ({ title: k >= 25 && k <= 35 })));
}

// Held sharp shot (with slight grain).
checkNone('held sharp shot', Array.from({ length: 50 }, (_, k) => focusFrame(addGrain(sceneA, 2, 500 + k), W, H)));

// Held soft shot (with slight grain).
{
  const softA = blurL(sceneA, 3.5);
  checkNone('held soft shot', Array.from({ length: 50 }, (_, k) => focusFrame(addGrain(softA, 2, 600 + k), W, H)));
}

// Heavy temporal noise on a sharp shot and on a soft shot.
checkNone('heavy noise on sharp shot', Array.from({ length: 50 }, (_, k) => focusFrame(addGrain(sceneA, 22, 700 + k), W, H)));
{
  const softA = blurL(sceneA, 3);
  checkNone('heavy noise on soft shot', Array.from({ length: 50 }, (_, k) => focusFrame(addGrain(softA, 22, 800 + k), W, H)));
}

// Freeze (identical frames).
{
  const f = focusFrame(sceneA, W, H);
  checkNone('freeze', Array.from({ length: 50 }, () => f));
}

// Small focus breathing under the bar (0 to 0.35 px sigma oscillation).
checkNone('small breathing under the bar', Array.from({ length: 60 }, (_, k) => {
  const s = 0.35 * (0.5 + 0.5 * Math.sin((2 * Math.PI * k) / 15));
  return focusFrame(blurL(sceneA, s), W, H);
}));

// ─── 4. end to end through watchVideo ────────────────────────────────────────
{
  const ff = process.env.FFMPEG || 'ffmpeg';
  if (spawnSync(ff, ['-version'], { stdio: 'ignore' }).status !== 0) {
    ok(false, 'ffmpeg is needed for the watchVideo end-to-end check');
  } else {
    const { watchVideo } = await import('./watch.mjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-focus-'));
    const makeClip = (name, blurFn) => {
      const file = path.join(dir, name);
      const chunks = [];
      for (let k = 0; k < 60; k++) {
        const L = addGrain(blurL(sceneA, blurFn(k / 59)), 1.5, 900 + k);
        const buf = Buffer.alloc(W * H * 3);
        for (let i = 0; i < L.length; i++) buf.fill(Math.round(L[i] * 255), i * 3, i * 3 + 3);
        chunks.push(buf);
      }
      const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '10', '-i', 'pipe:0', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', file], { input: Buffer.concat(chunks) });
      return r.status === 0 ? file : null;
    };
    const pullFile = makeClip('pull.mp4', u => 4 * u);
    const heldFile = makeClip('held.mp4', () => 0);
    if (!pullFile || !heldFile) {
      ok(false, 'encode focus test clips');
    } else {
      const outP = path.join(dir, 'pull'), outH = path.join(dir, 'held');
      const rP = await watchVideo(pullFile, { out: outP, rate: 10, frames: 6, quiet: true, report: false, liquid: false, faces: false, text: false, cadence: false });
      const rH = await watchVideo(heldFile, { out: outH, rate: 10, frames: 6, quiet: true, report: false, liquid: false, faces: false, text: false, cadence: false });
      const djP = JSON.parse(fs.readFileSync(path.join(outP, 'design.json'), 'utf8'));
      const mdP = fs.readFileSync(path.join(outP, 'summary.md'), 'utf8');
      const mdH = fs.readFileSync(path.join(outH, 'summary.md'), 'utf8');
      const pqP = mdP.split('## Picture quality')[1]?.split('\n## ')[0] ?? '';
      const pqH = mdH.split('## Picture quality')[1]?.split('\n## ')[0] ?? '';
      ok(rP.design.quality?.blurTrend?.rise > 0.1 && djP.quality?.blurTrend?.rise === rP.design.quality.blurTrend.rise,
        `watchVideo writes design.quality.blurTrend on pull (${JSON.stringify(djP.quality?.blurTrend)})`);
      ok(djP.focus?.events?.length === 1 && djP.focus.events[0].kind === 'pulled off',
        `watchVideo writes design.focus.events (${JSON.stringify(djP.focus?.events?.[0])})`);
      ok(/- \*\*focus\*\* pulled off \(blur \d\.\d\d → \d\.\d\d\)/.test(pqP),
        `summary.md ## Picture quality names the pull (${pqP.split('\n').find(l => l.includes('**focus**')) || 'missing'})`);
      ok(rH.design.quality?.blurTrend === null && /no pull or rack found/.test(pqH),
        `held clip has null blurTrend and calm focus line (${pqH.split('\n').find(l => l.includes('**focus**')) || 'missing'})`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ─── 5. soft-edged focus pulls and look-alikes (PLAN R-344) ─────────────────
{
  const SRATE = 4;
  const makeSoftBlobs = (seed = 19, w = W, h = H) => {
    const r = rng(seed);
    const L = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = 0.28 + 0.24 * (x / w) + 0.16 * (y / h);
    const count = Math.round(35 * (w * h) / (W * H));
    for (let i = 0; i < count; i++) {
      const cx = r() * w, cy = r() * h, rad = 12 + r() * 30, a = (r() - 0.5) * 0.6;
      const hard = i % 3 === 0;
      for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(h, cy + rad); y++) {
        for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(w, cx + rad); x++) {
          const d2 = ((x - cx) / rad) ** 2 + ((y - cy) / rad) ** 2;
          if (d2 < 1) L[y * w + x] += hard ? a : a * (1 - d2);
        }
      }
    }
    for (let i = 0; i < L.length; i++) L[i] = Math.max(0.02, Math.min(0.98, L[i]));
    return L;
  };
  const softScene = makeSoftBlobs(19);
  const softBig = makeSoftBlobs(23, W * 2, H * 2);
  const softRows = makeRows(24, SRATE);
  const softRamp = (base, delta, reverse = false, grain = 0) => Array.from({ length: 24 }, (_, k) => {
    const u0 = Math.max(0, Math.min(1, (k / SRATE - 1) / 4));
    const u = reverse ? 1 - u0 : u0;
    const L = blurL(softScene, base + delta * u);
    return focusFrame(grain ? addGrain(L, grain, 1100 + k) : L, W, H);
  });
  const checkSoftPull = (label, frames, kind) => {
    const r = focusRead({ frames, rows: softRows, rate: SRATE });
    const e = r.events[0];
    const covers = e && e.from <= 1.5 && e.to >= 4.25;
    const signOk = kind === 'pulled off' ? r.blurTrend?.rise > 0 : r.blurTrend?.rise < 0;
    ok(r.events.length === 1 && e.kind === kind && covers && signOk,
      `${label} (${JSON.stringify(r.events)} trend=${JSON.stringify(r.blurTrend)})`);
  };

  // Sharp and slightly soft baselines remain on the full-size path.
  const r0 = focusRead({ frames: softRamp(0, 4), rows: softRows, rate: SRATE });
  ok(r0.events.length === 1 && r0.events[0].kind === 'pulled off' && r0.events[0].scale == null && r0.events[0].b0 === 0.532 && r0.events[0].b1 === 0.922 && r0.events[0].from === 1.25 && r0.events[0].to === 4.5,
    `soft blobs base=0 → +4 keeps full-size event (${JSON.stringify(r0.events[0])})`);
  const r15 = focusRead({ frames: softRamp(1.5, 4), rows: softRows, rate: SRATE });
  ok(r15.events.length === 1 && r15.events[0].kind === 'pulled off' && r15.events[0].scale == null && r15.events[0].b0 === 0.793 && r15.events[0].b1 === 0.951 && r15.events[0].from === 0.75 && r15.events[0].to === 4.5,
    `soft blobs base=1.5 → +4 keeps full-size event (${JSON.stringify(r15.events[0])})`);

  // Soft scenes where full-size Crete saturates (or dips under mild grain).
  checkSoftPull('soft blobs base=2.5 → +4 pulled off', softRamp(2.5, 4), 'pulled off');
  checkSoftPull('soft blobs base=2.5 +4 → 2.5 pulled in', softRamp(2.5, 4, true), 'pulled in');
  checkSoftPull('soft blobs base=3.5 → +4 pulled off', softRamp(3.5, 4), 'pulled off');
  checkSoftPull('soft blobs base=3.5 +4 → 3.5 pulled in', softRamp(3.5, 4, true), 'pulled in');
  checkSoftPull('soft blobs base=3.5 → +4 with grain=1.5 pulled off', softRamp(3.5, 4, false, 1.5), 'pulled off');
  checkSoftPull('soft blobs base=5 → +4 pulled off', softRamp(5, 4), 'pulled off');

  // Look-alikes on the 3.5 px soft scene must all report zero events.
  const checkSoftNone = (name, frames) => {
    const r = focusRead({ frames, rows: softRows, rate: SRATE });
    ok(r.events.length === 0 && r.blurTrend === null,
      `not a soft focus event: ${name} (events ${r.events.length})`,
      r.events.length ? JSON.stringify(r.events) : '');
  };
  const soft35 = blurL(softScene, 3.5);
  const softBig35 = blurL(softBig, 3.5, W * 2, H * 2);
  checkSoftNone('3.5 px held soft', Array.from({ length: 24 }, (_, k) => focusFrame(addGrain(soft35, 2, 1200 + k), W, H)));
  checkSoftNone('3.5 px dimming ramp', Array.from({ length: 24 }, (_, k) => {
    const g = 1 - 0.75 * (k / 23);
    return focusFrame(Float32Array.from(soft35, v => v * g), W, H);
  }));
  checkSoftNone('3.5 px horizontal pan with motion blur', Array.from({ length: 24 }, (_, k) => {
    const u = k / 23;
    const p = warp(softBig35, { cx: W * 0.6 + u * 180, cy: H });
    return focusFrame(motionBlur(p, 1, 0, 4 * u), W, H);
  }));
  checkSoftNone('3.5 px push-in zoom without defocus', Array.from({ length: 24 }, (_, k) => {
    const p = warp(softBig35, { cx: W, cy: H, zoom: Math.exp(Math.log(1.65) * (k / 23)) });
    return focusFrame(p, W, H);
  }));
  checkSoftNone('3.5 px small breathing', Array.from({ length: 24 }, (_, k) => {
    const s = 3.5 + 0.35 * (0.5 + 0.5 * Math.sin((2 * Math.PI * k) / 8));
    return focusFrame(blurL(softScene, s), W, H);
  }));
}

console.log(`\n${oks} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
