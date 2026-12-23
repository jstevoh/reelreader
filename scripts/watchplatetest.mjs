#!/usr/bin/env node
/**
 * Plate fault reads: halo, hard seam and shaking plate (PLAN R-4,
 * scripts/watchplate.mjs).
 *
 *   node scripts/watchplatetest.mjs
 *
 * Every read is tested across three independent seeds of synthetic liquid-like
 * scenes (soft coloured blobs advected by a swirling flow) so nothing is tuned
 * to one seed, with:
 *   - null returns when there is too little evidence (too few edges, too few
 *     samples, still frame or flat frames);
 *   - each fault at two strengths (moderate and strong), plus dark/tilted/
 *     mirrored variants;
 *   - every NOT case from the specification:
 *       halo:  clean liquid, ring-drawn bubbles/cells, thin dark oil outlines
 *              on only some forms, directional rim light on one side only,
 *              smooth soft glow without a ring;
 *       seam:  clean liquid, black letterbox/dish border, moving straight
 *              liquid edge, single-frame streak, burnt-in caption/logo bar;
 *       shake: clean liquid, steady glide, slow sway under 1 Hz, rapid
 *              non-rigid liquid boil, lamp flicker, beat zoom;
 *   - one end-to-end watchVideo check per fault on clips encoded with ffmpeg;
 *   - the test set's good-take.mp4: no plate fault may be reported there.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { blur } from './watchimage.mjs';
import { readHalo, plateAcc, plateFrame, readSeam, readShake, plateLines } from './watchplate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SET = path.join(HERE, '..', 'skills', 'reelreader', 'testset');
const SEEDS = [11, 29, 47];

let total = 0, failed = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

/** Deterministic Park-Miller PRNG. */
function makeRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** Generate a set of soft coloured blobs advected by a swirl for a given seed. */
function makeLiquidScene(seed, W, H, { count = 12, bg = [14, 14, 18], soft = 1.8 } = {}) {
  const rnd = makeRng(seed);
  const blobs = [];
  for (let i = 0; i < count; i++) {
    const hue = rnd() * 6;
    const sat = 0.65 + 0.3 * rnd();
    const val = 0.55 + 0.35 * rnd();
    const c = val * sat, x = c * (1 - Math.abs((hue % 2) - 1)), m = val - c;
    const rgb = hue < 1 ? [c, x, 0] : hue < 2 ? [x, c, 0] : hue < 3 ? [0, c, x] : hue < 4 ? [0, x, c] : hue < 5 ? [x, 0, c] : [c, 0, x];
    blobs.push({
      x0: (0.12 + 0.76 * rnd()) * W,
      y0: (0.12 + 0.76 * rnd()) * H,
      rad: (0.06 + 0.065 * rnd()) * W,
      vx: (rnd() - 0.5) * 0.08 * W,
      vy: (rnd() - 0.5) * 0.08 * H,
      phase: rnd() * 2 * Math.PI,
      col: rgb.map(v => Math.round((v + m) * 255)),
    });
  }
  return {
    W, H, bg, soft, blobs,
    swirlX: (0.42 + 0.16 * rnd()) * W,
    swirlY: (0.42 + 0.16 * rnd()) * H,
    swirlAmp: 0.045 * W,
    swirlFreq: 0.032,
  };
}

/**
 * Render one RGB24 frame of `scene` at time `t` seconds.
 * Optional transforms:
 *   shiftX, shiftY   rigid translation in pixels
 *   scale            zoom factor about the frame centre
 *   gain             global brightness multiplier (lamp flicker)
 *   boil             rapid independent per-blob churn strength
 *   sdfHalo          { amp, width } fixed-width halo ring at each blob's outline
 *   outlineShare     fraction of blobs given a thin dark oil-drop rim
 *   litDir           [lx, ly] unit light vector for a one-sided lit rim
 *   softGlow         wide smooth falloff multiplier (no ring)
 */
function renderLiquid(scene, t, opts = {}) {
  const { W, H, bg, soft, blobs, swirlX, swirlY, swirlAmp, swirlFreq } = scene;
  const {
    shiftX = 0, shiftY = 0, scale = 1, gain = 1, boil = 0,
    sdfHalo = null, outlineShare = 0, litDir = null, softGlow = 0,
  } = opts;
  const px = Buffer.alloc(W * H * 3);
  const cx = W / 2, cy = H / 2;

  // Advect blob centres smoothly along a gentle swirl.
  const bPos = blobs.map((b, idx) => {
    const ang = 0.25 * t + b.phase;
    let bx = b.x0 + b.vx * t + 10 * Math.cos(ang);
    let by = b.y0 + b.vy * t + 8 * Math.sin(ang);
    let rad = b.rad * (1 + 0.06 * Math.sin(0.9 * t + b.phase));
    if (boil > 0) {
      // Independent high-frequency local churning per blob (non-rigid).
      bx += boil * 9 * Math.sin(19 * t + idx * 2.3 + b.phase);
      by += boil * 9 * Math.cos(23 * t + idx * 1.7 + b.phase);
      rad *= 1 + 0.35 * boil * Math.sin(27 * t + idx * 3.1);
    }
    // Wrap gently inside extended frame so blobs stay abundant.
    bx = ((bx + 0.2 * W) % (1.4 * W) + 1.4 * W) % (1.4 * W) - 0.2 * W;
    by = ((by + 0.2 * H) % (1.4 * H) + 1.4 * H) % (1.4 * H) - 0.2 * H;
    const reach = rad + (softGlow ? 30 : 14);
    return { bx, by, rad, reach, reach2: reach * reach, col: b.col, outlined: idx < Math.round(outlineShare * blobs.length) };
  });

  const clamp255 = v => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  const twistBase = 0.35 * Math.sin(0.5 * t);
  const invR = 1 / (0.45 * W);
  const sinY = new Float32Array(H), cosX = new Float32Array(W);
  const invScale = 1 / scale;
  for (let y = 0; y < H; y++) sinY[y] = swirlAmp * Math.sin(swirlFreq * ((y - shiftY - cy) * invScale + cy) + 0.7 * t);
  for (let x = 0; x < W; x++) cosX[x] = swirlAmp * Math.cos(swirlFreq * ((x - shiftX - cx) * invScale + cx) - 0.6 * t);
  for (let y = 0; y < H; y++) {
    const ly = (y - shiftY - cy) * invScale + cy;
    const dy0 = ly - swirlY, syW = sinY[y];
    for (let x = 0; x < W; x++) {
      // Inverse rigid transform (plate shift + zoom) into liquid coordinates.
      const lx = (x - shiftX - cx) * invScale + cx;
      const dx0 = lx - swirlX;
      const r0 = Math.sqrt(dx0 * dx0 + dy0 * dy0);
      const twist = twistBase * Math.exp(-r0 * invR);
      const ct = Math.cos(twist), st = Math.sin(twist);
      const wx = swirlX + dx0 * ct - dy0 * st + syW;
      const wy = swirlY + dx0 * st + dy0 * ct + cosX[x];

      let rr = bg[0], gg = bg[1], bb = bg[2];
      for (let bi = 0; bi < bPos.length; bi++) {
        const b = bPos[bi];
        const rx = wx - b.bx, ry = wy - b.by;
        const d2 = rx * rx + ry * ry;
        if (d2 > b.reach2) continue;
        const d = Math.sqrt(d2);
        const sDist = d - b.rad; // < 0 inside blob, > 0 outside
        const alpha = 1 / (1 + Math.exp(sDist / soft));
        if (alpha > 0.002) {
          rr = rr * (1 - alpha) + b.col[0] * alpha;
          gg = gg * (1 - alpha) + b.col[1] * alpha;
          bb = bb * (1 - alpha) + b.col[2] * alpha;
        }
        if (softGlow > 0 && sDist > 0) {
          // Smooth monotonic Gaussian glow falling off outside the form.
          const g = softGlow * Math.exp(-(sDist * sDist) / (2 * 9 * 9));
          rr += b.col[0] * g * 0.45;
          gg += b.col[1] * g * 0.45;
          bb += b.col[2] * g * 0.45;
        }
        if (sdfHalo) {
          // Fixed-width ring hugging the outline of every form (bad SDF halo).
          const off = sdfHalo.offset ?? -1.8;
          const ring = Math.exp(-((sDist - off) ** 2) / (2 * sdfHalo.width * sdfHalo.width));
          rr += sdfHalo.amp * 255 * ring;
          gg += sdfHalo.amp * 255 * ring;
          bb += sdfHalo.amp * 255 * ring;
        }
        if (b.outlined) {
          // Thin dark refraction outline on only this subset of oil drops.
          const rim = Math.exp(-((sDist - 0.8) ** 2) / (2 * 1.4 * 1.4));
          rr -= 110 * rim; gg -= 110 * rim; bb -= 110 * rim;
        }
        if (litDir && d > 1) {
          // Directional rim light on one side of each blob only.
          const align = (rx * litDir[0] + ry * litDir[1]) / d;
          if (align > 0.25) {
            const rim = Math.exp(-((sDist + 1.5) ** 2) / (2 * 1.6 * 1.6)) * ((align - 0.25) / 0.75);
            rr += 120 * rim; gg += 120 * rim; bb += 120 * rim;
          }
        }
      }
      const p = (y * W + x) * 3;
      px[p] = clamp255(rr * gain);
      px[p + 1] = clamp255(gg * gain);
      px[p + 2] = clamp255(bb * gain);
    }
  }
  return { px, W, H };
}

/** Apply an unsharp-mask sharpening filter I' = I + amount * (I - blur(I, sigma)) to an RGB24 frame. */
function applyUnsharp(frame, amount, sigma) {
  const { px, W, H } = frame;
  const N = W * H;
  const out = Buffer.alloc(px.length);
  for (let ch = 0; ch < 3; ch++) {
    const src = new Float32Array(N);
    for (let p = 0; p < N; p++) src[p] = px[p * 3 + ch] / 255;
    const bl = blur(src, W, H, sigma);
    for (let p = 0; p < N; p++) {
      const v = src[p] + amount * (src[p] - bl[p]);
      out[p * 3 + ch] = Math.max(0, Math.min(255, Math.round(v * 255)));
    }
  }
  return { px: out, W, H };
}

/** Render a picture of bubbles / cells drawn purely as rings (rim IS the form). */
function renderRingBubbles(seed, W, H) {
  const rnd = makeRng(seed);
  const px = Buffer.alloc(W * H * 3);
  const rings = Array.from({ length: 16 }, () => ({
    x: (0.12 + 0.76 * rnd()) * W,
    y: (0.12 + 0.76 * rnd()) * H,
    r: (0.05 + 0.08 * rnd()) * W,
    thick: 1.5 + 1.5 * rnd(),
    col: [150 + Math.round(100 * rnd()), 120 + Math.round(120 * rnd()), 180 + Math.round(70 * rnd())],
  }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let rr = 12, gg = 12, bb = 16;
    for (const c of rings) {
      const dr = Math.abs(Math.hypot(x - c.x, y - c.y) - c.r);
      const a = Math.exp(-(dr * dr) / (2 * c.thick * c.thick));
      rr += c.col[0] * a; gg += c.col[1] * a; bb += c.col[2] * a;
    }
    const p = (y * W + x) * 3;
    px[p] = Math.min(255, Math.round(rr));
    px[p + 1] = Math.min(255, Math.round(gg));
    px[p + 2] = Math.min(255, Math.round(bb));
  }
  return { px, W, H };
}

/** Pool an RGB24 frame down by 2 to half-size byte luminance ({ w, h, d }), as watchphysics.mjs does. */
function toHalfLum(frame) {
  const { px, W, H } = frame;
  const w = W >> 1, h = H >> 1, d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const p = ((y * 2 + j) * W + x * 2 + i) * 3;
      s += 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2];
    }
    d[y * w + x] = Math.round(s / 4);
  }
  return { w, h, d };
}

/** Feed an array of RGB24 frames into plateAcc and return readSeam. */
function runSeam(frames, rate = 10) {
  const acc = plateAcc();
  frames.forEach((f, k) => plateFrame(f.px, f.W, f.H, acc, k, { totalSamples: frames.length }));
  return readSeam(acc, { rate });
}

/** Copy an RGB24 frame so edits do not mutate the source. */
const cloneFrame = f => ({ px: Buffer.from(f.px), W: f.W, H: f.H });

/** Encode an array of RGB24 frames into an MP4 file via ffmpeg. */
function encodeClip(ff, file, frames, fps = 10) {
  const { W, H } = frames[0];
  const raw = Buffer.concat(frames.map(f => f.px));
  const r = spawnSync(ff, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0',
    '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', file,
  ], { input: raw, maxBuffer: 1 << 27 });
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${path.basename(file)}: ${r.stderr}`);
  return file;
}

const f2 = x => (x == null || !Number.isFinite(x) ? String(x) : x.toFixed(2));
const W = 320, H = 180;

// ─── (0) NULL WHEN TOO LITTLE EVIDENCE ───────────────────────────────────────
{
  const blank = { px: Buffer.alloc(W * H * 3, 40), W, H };
  const hNull = readHalo([blank, blank]);
  check('(null) halo returns null on flat frames with no strong edges', hNull === null, String(hNull));

  const fewAcc = plateAcc();
  for (let k = 0; k < 3; k++) plateFrame(blank.px, W, H, fewAcc, k);
  const sFew = readSeam(fewAcc, { rate: 10 });
  const stillScene = makeLiquidScene(11, W, H);
  const stillF = renderLiquid(stillScene, 0);
  const sStill = runSeam(Array.from({ length: 16 }, () => stillF), 10);
  check('(null) seam returns null on too few samples and on a still clip', sFew === null && sStill === null, `few=${sFew}, still=${sStill}`);

  const kFew = readShake(Array.from({ length: 6 }, () => toHalfLum(stillF)), { rate: 10 });
  const kFlat = readShake(Array.from({ length: 20 }, () => toHalfLum(blank)), { rate: 10 });
  check('(null) shake returns null on too few samples and on flat frames', kFew === null && kFlat === null, `few=${kFew}, flat=${kFlat}`);
}

// ─── (1) HALO: TWO STRENGTHS + ALL NOT CASES (3 SEEDS) ───────────────────────
{
  const cleanRes = [], modRes = [], strRes = [], sdfModRes = [], sdfStrRes = [], darkRes = [];
  const ringRes = [], oilRes = [], rimRes = [], glowRes = [];

  for (const seed of SEEDS) {
    const scDark = makeLiquidScene(seed, W, H, { bg: [14, 14, 18], soft: 1.5 });
    const scMid = makeLiquidScene(seed, W, H, { bg: [90, 90, 95], soft: 1.5 });
    const ts = [0, 1.5, 3.0];

    const cleanFrames = ts.map(t => renderLiquid(scDark, t));
    cleanRes.push(readHalo(cleanFrames));

    // Moderate and strong unsharp-mask halos (radius wider than the blob's
    // soft edge so sharpening actually produces a visible overshoot ring).
    modRes.push(readHalo(cleanFrames.map(f => applyUnsharp(f, 1.6, 4.0))));
    strRes.push(readHalo(cleanFrames.map(f => applyUnsharp(f, 3.0, 4.2))));

    // Moderate and strong bad-SDF light halos (fixed width around every form).
    sdfModRes.push(readHalo(ts.map(t => renderLiquid(scDark, t, { sdfHalo: { amp: 0.25, width: 1.8, offset: -2.0 } }))));
    sdfStrRes.push(readHalo(ts.map(t => renderLiquid(scDark, t, { sdfHalo: { amp: 0.45, width: 2.0, offset: -2.0 } }))));

    // Dark halo hugging every form on a mid ground.
    darkRes.push(readHalo(ts.map(t => renderLiquid(scMid, t, { sdfHalo: { amp: -0.35, width: 1.8, offset: 2.0 } }))));

    // NOT 1: bubbles/cells drawn as rings (rim IS the form).
    ringRes.push(readHalo([renderRingBubbles(seed, W, H), renderRingBubbles(seed + 100, W, H)]));

    // NOT 2: thin dark oil-drop outlines on only 25% of forms.
    oilRes.push(readHalo(ts.map(t => renderLiquid(scMid, t, { outlineShare: 0.25 }))));

    // NOT 3: directional rim light on one side only (from top-left).
    rimRes.push(readHalo(ts.map(t => renderLiquid(scDark, t, { litDir: [-0.707, -0.707] }))));

    // NOT 4: smooth soft glow falling off without a ring.
    glowRes.push(readHalo(ts.map(t => renderLiquid(scDark, t, { softGlow: 0.75 }))));
  }

  const fmtH = arr => arr.map(r => (r ? `${r.found ? 'Y' : 'n'}(sh=${f2(r.share)},w=${f2(r.width)}%,st=${f2(r.strength)},sign=${r.sign})` : 'null')).join('; ');
  check('(halo) clean swirling liquid reads no halo across all seeds', cleanRes.every(r => r && !r.found), fmtH(cleanRes));
  check('(halo) moderate sharpening halo found across all seeds', modRes.every(r => r?.found && r.share >= 0.5 && r.width > 0), fmtH(modRes));
  check('(halo) strong sharpening halo found with greater strength than moderate', strRes.every((r, i) => r?.found && r.strength > modRes[i].strength), fmtH(strRes));
  check('(halo) bad SDF light halo found at two strengths across all seeds', sdfModRes.every(r => r?.found) && sdfStrRes.every((r, i) => r?.found && r.strength > sdfModRes[i].strength), `mod: ${fmtH(sdfModRes)} | str: ${fmtH(sdfStrRes)}`);
  check('(halo) dark halo on mid ground found with dark sign across all seeds', darkRes.every(r => r?.found && (r.sign === 'dark' || r.sign === 'both')), fmtH(darkRes));
  check('(halo NOT) bubbles/cells drawn as rings are not a halo', ringRes.every(r => r && !r.found), fmtH(ringRes));
  check('(halo NOT) thin dark outlines on only some oil drops are not a halo', oilRes.every(r => r && !r.found), fmtH(oilRes));
  check('(halo NOT) directional lit rim on one side only is not a halo', rimRes.every(r => r && !r.found), fmtH(rimRes));
  check('(halo NOT) smooth soft glow without a ring is not a halo', glowRes.every(r => r && !r.found), fmtH(glowRes));
}

// ─── (2) SEAM: TWO STRENGTHS, ORIENTATIONS, MIRROR + ALL NOT CASES (3 SEEDS) ─
{
  const cleanRes = [], vModRes = [], vStrRes = [], hRes = [], tiltRes = [], mirRes = [];
  const lbRes = [], movRes = [], streakRes = [], capRes = [], borderRes = [];

  for (const seed of SEEDS) {
    const sc = makeLiquidScene(seed, W, H, { bg: [18, 20, 26], soft: 2.0 });
    const scOther = makeLiquidScene(seed + 300, W, H, { bg: [18, 20, 26], soft: 2.0 });
    const N = 22;
    const base = Array.from({ length: N }, (_, k) => renderLiquid(sc, k * 0.14));
    // A second independent swirling liquid field (centred in the frame, with
    // no wrap seams of its own and no off-frame empty margin).
    const other = Array.from({ length: N }, (_, k) => renderLiquid(scOther, k * 0.14));

    cleanRes.push(runSeam(base));

    // Vertical tile/wrap seam at x = 50%: right half from a second liquid
    // field (one clean vertical seam, no unintended horizontal wrap seam).
    const makeVertSeam = (blend) => base.map((f, k) => {
      const out = cloneFrame(f), g = other[k];
      const sx = W >> 1;
      for (let y = 0; y < H; y++) {
        for (let x = sx; x < W; x++) {
          const p = (y * W + x) * 3;
          for (let c = 0; c < 3; c++) out.px[p + c] = Math.round(f.px[p + c] * (1 - blend) + g.px[p + c] * blend);
        }
      }
      return out;
    });
    vModRes.push(runSeam(makeVertSeam(0.55)));
    vStrRes.push(runSeam(makeVertSeam(1.0)));

    // Horizontal tile seam at y = 45%.
    const hFrames = base.map((f, k) => {
      const out = cloneFrame(f), g = other[k];
      const sy = Math.round(0.45 * H);
      g.px.copy(out.px, sy * W * 3, sy * W * 3, H * W * 3);
      return out;
    });
    hRes.push(runSeam(hFrames));

    // Tilted straight seam (~30° off vertical, spanning the whole frame).
    const tiltFrames = base.map((f, k) => {
      const out = cloneFrame(f), g = other[k];
      for (let y = 0; y < H; y++) {
        const cutX = Math.round(0.35 * W + 0.55 * y);
        for (let x = Math.max(0, cutX); x < W; x++) {
          const p = (y * W + x) * 3;
          out.px[p] = g.px[p]; out.px[p + 1] = g.px[p + 1]; out.px[p + 2] = g.px[p + 2];
        }
      }
      return out;
    });
    tiltRes.push(runSeam(tiltFrames));

    // True mirror join at x = 50% (no step, symmetric moving halves).
    const mirFrames = base.map(f => {
      const out = cloneFrame(f);
      const mid = W >> 1;
      for (let y = 0; y < H; y++) for (let x = mid; x < W; x++) {
        const mx = Math.max(0, Math.min(W - 1, 2 * mid - 1 - x));
        const dst = (y * W + x) * 3, src = (y * W + mx) * 3;
        out.px[dst] = f.px[src]; out.px[dst + 1] = f.px[src + 1]; out.px[dst + 2] = f.px[src + 2];
      }
      return out;
    });
    mirRes.push(runSeam(mirFrames));

    // NOT 1: letterbox / dish border (black on one side, top and bottom 18% black).
    const lbFrames = base.map(f => {
      const out = cloneFrame(f);
      const bar = Math.round(0.18 * H);
      for (let y = 0; y < bar; y++) out.px.fill(0, y * W * 3, (y + 1) * W * 3);
      for (let y = H - bar; y < H; y++) out.px.fill(0, y * W * 3, (y + 1) * W * 3);
      return out;
    });
    lbRes.push(runSeam(lbFrames));

    // NOT 2: a sharp straight edge of the liquid that moves across the frame.
    const movFrames = base.map((f, k) => {
      const out = cloneFrame(f);
      const edgeX = Math.round(0.18 * W + (k / (N - 1)) * 0.64 * W);
      for (let y = 0; y < H; y++) for (let x = edgeX; x < W; x++) {
        const dst = (y * W + x) * 3;
        out.px[dst] = Math.min(255, f.px[dst] + 110);
        out.px[dst + 1] = Math.max(0, f.px[dst + 1] - 40);
      }
      return out;
    });
    movRes.push(runSeam(movFrames));

    // NOT 3: a single frame's straight streak (1 frame of 28).
    const streakFrames = base.map((f, k) => {
      if (k !== 14) return f;
      const out = cloneFrame(f);
      const sx = W >> 1;
      for (let y = 0; y < H; y++) for (let x = sx; x < W; x++) {
        const wy = (y + Math.floor(H * 0.5)) % H;
        const dst = (y * W + x) * 3, src = (wy * W + x) * 3;
        out.px[dst] = f.px[src]; out.px[dst + 1] = f.px[src + 1]; out.px[dst + 2] = f.px[src + 2];
      }
      return out;
    });
    streakRes.push(runSeam(streakFrames));

    // NOT 4: a static burnt-in caption bar spanning 50% of width (tested WITHOUT overlayMask).
    const capFrames = base.map(f => {
      const out = cloneFrame(f);
      const y0 = Math.round(0.76 * H), y1 = Math.round(0.90 * H);
      const x0 = Math.round(0.25 * W), x1 = Math.round(0.75 * W);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * W + x) * 3;
        const bar = (x % 9 < 3 && y > y0 + 4 && y < y1 - 4);
        out.px[p] = bar ? 240 : 28;
        out.px[p + 1] = bar ? 240 : 28;
        out.px[p + 2] = bar ? 240 : 32;
      }
      return out;
    });
    capRes.push(runSeam(capFrames));

    // NOT 5: the picture's own border: a lit strip of a scanned film's printed
    // frame edge down the left 2%, flickering with the print.
    const edgeFrames = base.map((f, k) => {
      const out = cloneFrame(f), sx = Math.round(0.022 * W), v = 120 + 40 * Math.sin(2.1 * k);
      for (let y = 0; y < H; y++) for (let x = 0; x < sx; x++) out.px.fill(Math.round(v), (y * W + x) * 3, (y * W + x) * 3 + 3);
      return out;
    });
    borderRes.push(runSeam(edgeFrames));
  }

  const fmtS = arr => arr.map(r => (r ? `${r.found ? 'Y' : 'n'}(${r.kind ?? '-'}/${r.orientation ?? '-'},len=${f2(r.lengthShare)},hold=${f2(r.holdShare)},r=${f2(r.ratio ?? r.mirrorCorr)})` : 'null')).join('; ');
  check('(seam) clean swirling liquid reads no seam across all seeds', cleanRes.every(r => r && !r.found), fmtS(cleanRes));
  check('(seam) moderate vertical seam found near 50% across all seeds', vModRes.every(r => r?.found && r.kind === 'step' && r.orientation === 'vertical' && Math.abs(r.where.x - 0.5) < 0.03), fmtS(vModRes));
  check('(seam) strong vertical seam found with higher step ratio than moderate', vStrRes.every((r, i) => r?.found && r.orientation === 'vertical' && r.ratio > vModRes[i].ratio), fmtS(vStrRes));
  check('(seam) horizontal seam found near 45% down across all seeds', hRes.every(r => r?.found && r.kind === 'step' && r.orientation === 'horizontal' && Math.abs(r.where.y - 0.45) < 0.03), fmtS(hRes));
  check('(seam) tilted straight seam found across all seeds', tiltRes.every(r => r?.found && r.kind === 'step' && r.orientation === 'tilted' && r.lengthShare >= 0.35), fmtS(tiltRes));
  check('(seam) true mirror join found as "mirrored" across all seeds', mirRes.every(r => r?.found && r.kind === 'mirrored' && r.orientation === 'vertical' && Math.abs(r.where.x - 0.5) < 0.03), fmtS(mirRes));
  check('(seam NOT) black letterbox/dish border is not a seam', lbRes.every(r => r && !r.found), fmtS(lbRes));
  check('(seam NOT) moving straight edge of the liquid is not a seam', movRes.every(r => r && !r.found), fmtS(movRes));
  check('(seam NOT) single-frame straight streak is not a seam', streakRes.every(r => r && !r.found), fmtS(streakRes));
  check('(seam NOT) static burnt-in caption/logo bar is not a seam', capRes.every(r => r && !r.found), fmtS(capRes));
  check('(seam NOT) the printed frame edge down the outer 2% is not a seam', borderRes.every(r => r && !r.found), fmtS(borderRes));
}

// ─── (3) SHAKE: TWO STRENGTHS + ALL NOT CASES (3 SEEDS) ──────────────────────
{
  const RATE = 10, N = 40;
  const cleanRes = [], modRes = [], strRes = [];
  const glideRes = [], swayRes = [], boilRes = [], flickerRes = [], zoomRes = [];

  for (const seed of SEEDS) {
    const sc = makeLiquidScene(seed, W, H, { bg: [18, 20, 26], soft: 2.0 });
    const seq = (fn) => Array.from({ length: N }, (_, k) => toHalfLum(renderLiquid(sc, k / RATE, fn(k / RATE, k))));

    cleanRes.push(readShake(seq(() => ({})), { rate: RATE }));

    // Moderate shake: 0.7% peak (0.5% RMS) at 2.5 Hz (well below Nyquist 5 Hz).
    modRes.push(readShake(seq((t) => ({ shiftX: 0.007 * W * Math.sin(2 * Math.PI * 2.5 * t), shiftY: 0.004 * W * Math.cos(2 * Math.PI * 2.5 * t) })), { rate: RATE }));

    // Strong shake near Nyquist: 1.8% peak at 4.5 Hz (at 10/s -> nyquistCaution = true).
    strRes.push(readShake(seq((t) => ({ shiftX: 0.018 * W * Math.sin(2 * Math.PI * 4.5 * t), shiftY: 0.010 * W * Math.sin(2 * Math.PI * 4.5 * t + 0.5) })), { rate: RATE }));

    // NOT 1: steady glide (6% of width per second, no jitter).
    glideRes.push(readShake(seq((t) => ({ shiftX: 0.06 * W * t, shiftY: 0.02 * W * t })), { rate: RATE }));

    // NOT 2: slow sway under 1 Hz (0.45 Hz, 2% amplitude).
    swayRes.push(readShake(seq((t) => ({ shiftX: 0.02 * W * Math.sin(2 * Math.PI * 0.45 * t) })), { rate: RATE }));

    // NOT 3: rapid non-rigid liquid boil.
    boilRes.push(readShake(seq(() => ({ boil: 1.0 })), { rate: RATE }));

    // NOT 4: rapid lamp flicker (±35% gain at 3 Hz).
    flickerRes.push(readShake(seq((t) => ({ gain: 1 + 0.35 * Math.sin(2 * Math.PI * 3.0 * t) })), { rate: RATE }));

    // NOT 5: beat zoom (±3.5% scale pulsing at 2.5 Hz).
    zoomRes.push(readShake(seq((t) => ({ scale: 1 + 0.035 * Math.sin(2 * Math.PI * 2.5 * t) })), { rate: RATE }));
  }

  const fmtK = arr => arr.map(r => (r ? `${r.found ? 'Y' : 'n'}(sz=${f2(r.size)}%,hz=${f2(r.rateHz)},rig=${f2(r.rigidShare)},net=${f2(r.netRatio)},nyq=${r.nyquistCaution})` : 'null')).join('; ');
  check('(shake) clean swirling liquid reads no shake across all seeds', cleanRes.every(r => r && !r.found), fmtK(cleanRes));
  check('(shake) moderate rigid shake at 2.5 Hz found across all seeds', modRes.every(r => r?.found && r.size >= 0.3 && r.size <= 1.2 && Math.abs(r.rateHz - 2.5) <= 0.6 && !r.nyquistCaution), fmtK(modRes));
  check('(shake) strong rigid shake near Nyquist found with larger size and Nyquist caution', strRes.every((r, i) => r?.found && r.size > modRes[i].size && r.rateHz >= 3.5 && r.nyquistCaution), fmtK(strRes));
  check('(shake NOT) steady glide is not a shake', glideRes.every(r => r && !r.found), fmtK(glideRes));
  check('(shake NOT) slow sway under 1 Hz is not a shake', swayRes.every(r => r && !r.found), fmtK(swayRes));
  check('(shake NOT) liquid boil (not rigid) is not a shake', boilRes.every(r => r && !r.found), fmtK(boilRes));
  check('(shake NOT) lamp flicker is not a shake', flickerRes.every(r => r && !r.found), fmtK(flickerRes));
  check('(shake NOT) beat zoom is not a shake', zoomRes.every(r => r && !r.found), fmtK(zoomRes));

  // Wording check: says "(the plate, or the camera)" and harmonises with handheld camera read.
  const lPlain = plateLines({ shake: strRes[0] });
  const lHand = plateLines({ shake: strRes[0] }, { camera: { handheld: 1 } });
  check('(shake words) names plate or camera, warns near half the sample rate, and harmonises with handheld',
    /the whole picture shakes \(the plate, or the camera\)/.test(lPlain[0] ?? '')
    && /near half the sample rate/.test(lPlain[0] ?? '')
    && /the whole picture shakes \(the plate, or the camera, matching the camera read's handheld\)/.test(lHand[0] ?? ''),
    `${lPlain[0]} | ${lHand[0]}`);
}

// ─── (4) END-TO-END watchVideo CHECKS (3 FAULT CLIPS + good-take.mp4) ───────
{
  const ff = findFfmpeg();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchplate-'));
  try {
    const sc = makeLiquidScene(101, W, H, { bg: [16, 18, 22], soft: 1.9 });
    const FPS = 10, SEC = 4, NF = FPS * SEC;
    const base = Array.from({ length: NF }, (_, k) => renderLiquid(sc, k / FPS));

    const haloClip = encodeClip(ff, path.join(dir, 'halo.mp4'), base.map(f => applyUnsharp(f, 2.4, 4.2)), FPS);
    const seamClip = encodeClip(ff, path.join(dir, 'seam.mp4'), base.map(f => {
      const out = cloneFrame(f);
      const sx = W >> 1;
      for (let y = 0; y < H; y++) {
        const wy = (y + Math.floor(H * 0.45)) % H;
        for (let x = sx; x < W; x++) {
          const dst = (y * W + x) * 3, src = (wy * W + x) * 3;
          out.px[dst] = f.px[src]; out.px[dst + 1] = f.px[src + 1]; out.px[dst + 2] = f.px[src + 2];
        }
      }
      return out;
    }), FPS);
    const shakeClip = encodeClip(ff, path.join(dir, 'shake.mp4'), Array.from({ length: NF }, (_, k) => {
      const t = k / FPS;
      return renderLiquid(sc, t, { shiftX: 0.014 * W * Math.sin(2 * Math.PI * 3.0 * t), shiftY: 0.008 * W * Math.cos(2 * Math.PI * 3.0 * t) });
    }), FPS);

    const watch = (file, name) => watchVideo(file, { out: path.join(dir, name), quiet: true, report: false, faces: false, text: false, cadence: false, structure: false, liquid: true });

    const rHalo = await watch(haloClip, 'halo');
    const sumHalo = fs.readFileSync(path.join(rHalo.out, 'summary.md'), 'utf8');
    const djHalo = JSON.parse(fs.readFileSync(path.join(rHalo.out, 'design.json'), 'utf8'));
    check('(e2e) halo clip: watchVideo reports halo in design.json and summary, no seam or shake',
      rHalo.plate?.halo?.found === true && !rHalo.plate?.seam?.found && !rHalo.plate?.shake?.found
      && djHalo.plate?.halo?.found === true && /^- halo: /m.test(sumHalo) && !/^- seam/m.test(sumHalo) && !/^- shake:/m.test(sumHalo),
      `halo=${JSON.stringify(djHalo.plate?.halo)}`);

    const rSeam = await watch(seamClip, 'seam');
    const sumSeam = fs.readFileSync(path.join(rSeam.out, 'summary.md'), 'utf8');
    const djSeam = JSON.parse(fs.readFileSync(path.join(rSeam.out, 'design.json'), 'utf8'));
    check('(e2e) seam clip: watchVideo reports seam in design.json and summary, no halo or shake',
      rSeam.plate?.seam?.found === true && !rSeam.plate?.halo?.found && !rSeam.plate?.shake?.found
      && djSeam.plate?.seam?.found === true && /^- seam: /m.test(sumSeam) && !/^- halo:/m.test(sumSeam) && !/^- shake:/m.test(sumSeam),
      `seam=${JSON.stringify(djSeam.plate?.seam)}`);

    const rShake = await watch(shakeClip, 'shake');
    const sumShake = fs.readFileSync(path.join(rShake.out, 'summary.md'), 'utf8');
    const djShake = JSON.parse(fs.readFileSync(path.join(rShake.out, 'design.json'), 'utf8'));
    check('(e2e) shake clip: watchVideo reports shake in design.json and summary, no halo or seam',
      rShake.plate?.shake?.found === true && !rShake.plate?.halo?.found && !rShake.plate?.seam?.found
      && djShake.plate?.shake?.found === true && /^- shake: the whole picture shakes \(the plate, or the camera/m.test(sumShake)
      && !/^- halo:/m.test(sumShake) && !/^- seam/m.test(sumShake),
      `shake=${JSON.stringify(djShake.plate?.shake)}`);

    // The test set's good take: no fault may be said there.
    const rGood = await watchVideo(path.join(SET, 'good-take.mp4'), { out: path.join(dir, 'good'), quiet: true, report: false, faces: false, text: false, cadence: false });
    const sumGood = fs.readFileSync(path.join(rGood.out, 'summary.md'), 'utf8');
    const djGood = JSON.parse(fs.readFileSync(path.join(rGood.out, 'design.json'), 'utf8'));
    check('(e2e) testset good-take.mp4: no plate fault reported and no fault line in summary',
      !rGood.plate?.halo?.found && !rGood.plate?.seam?.found && !rGood.plate?.shake?.found
      && !/^- (halo|seam|shake)/m.test(sumGood),
      JSON.stringify(djGood.plate));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\n${total - failed}/${total} ${failed ? 'FAIL' : 'ok'}`);
process.exit(failed ? 1 : 0);
