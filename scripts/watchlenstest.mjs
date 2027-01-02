/**
 * Known answers for the lens vignette read (scripts/watchlens.mjs, PLAN R-60).
 *
 *   (a) unit checks on made moving frames: cosine-fourth falloff of 10%, 25%
 *       and 50% at the corner (applied in linear light, encoded to sRGB) read
 *       within 5 points; 0% falloff reads under 3% with no summary line;
 *       coloured moving scenes, global exposure swings, aspect ratios 16:9
 *       and 4:3, and an overlay mask covering one corner.
 *   (b) controls that must NOT read as a vignette: a bright subject held in
 *       the middle of a dark static set (static, pulsing subject, moving
 *       subject inside the middle, global flicker, and ±3-level sensor noise),
 *       a bright static subject over a moving surround, pitch-black corners,
 *       one dark corner patch, a left-to-right gradient, a bright vertical
 *       band, inverted bright corners, and too few frames.
 *   (c) end to end through watchVideo on made MP4 clips: 0%, 10%, 25% and 50%
 *       cosine-fourth falloff, and a bright subject held in the middle of a
 *       dark static set (design.json and summary.md).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { lensAcc, lensFrame, lensLines, lensRead } from './watchlens.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };

const clampByte = v => Math.max(0, Math.min(255, Math.round(v)));
const linToSrgb = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
const vigGain = (falloff, r2) => {
  if (!falloff) return 1;
  const k = 1 / Math.sqrt(1 - falloff) - 1;
  return 1 / (1 + k * r2) ** 2;
};

/** Small deterministic PRNG (mulberry32) for repeatable noise. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw one RGB24 frame of a drifting multi-wave texture in linear light,
 * multiplied by a cosine-fourth lens vignette of `falloff` at the corners.
 */
function movingFrame(W, H, t, { falloff = 0, colour = false, exposure = 1, gainFn = null } = {}) {
  const buf = Buffer.alloc(W * H * 3);
  const cx = W / 2, cy = H / 2, maxR2 = cx * cx + cy * cy;
  for (let y = 0; y < H; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx;
      const r2 = (dx * dx + dy * dy) / maxR2;
      const u = x / W, v = y / H;
      const w1 = 0.5 + 0.5 * Math.sin(2 * Math.PI * (2.3 * u + 1.1 * v - 0.85 * t));
      const w2 = 0.5 + 0.5 * Math.cos(2 * Math.PI * (1.7 * u - 2.9 * v + 0.65 * t));
      const w3 = 0.5 + 0.5 * Math.sin(2 * Math.PI * (3.7 * u + 2.3 * v + 0.5 * t + 0.4));
      let rl = 0.14 + 0.66 * (0.45 * w1 + 0.35 * w2 + 0.20 * w3);
      let gl = rl, bl = rl;
      if (colour) {
        rl = 0.10 + 0.72 * (0.6 * w1 + 0.4 * w3);
        gl = 0.12 + 0.62 * (0.5 * w2 + 0.5 * w1);
        bl = 0.10 + 0.68 * (0.6 * w3 + 0.4 * w2);
      }
      const g = (gainFn ? gainFn(x, y, r2) : vigGain(falloff, r2)) * exposure;
      const i = (y * W + x) * 3;
      buf[i] = clampByte(255 * linToSrgb(Math.min(1, rl * g)));
      buf[i + 1] = clampByte(255 * linToSrgb(Math.min(1, gl * g)));
      buf[i + 2] = clampByte(255 * linToSrgb(Math.min(1, bl * g)));
    }
  }
  return buf;
}

/** Draw one frame of a bright subject held in the middle of a dark static set. */
function subjectInDarkSet(W, H, t, { mode = 'static', noise = 0, rand = null } = {}) {
  const buf = Buffer.alloc(W * H * 3);
  const cx = W / 2, cy = H / 2;
  const rx = W * 0.18, ry = H * 0.28;
  const flicker = mode === 'flicker' ? 0.75 + 0.35 * Math.sin(2 * Math.PI * 0.7 * t) : 1;
  const pulse = mode === 'pulse' ? 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.9 * t) : 1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ex = (x + 0.5 - cx) / rx, ey = (y + 0.5 - cy) / ry;
      const inside = ex * ex + ey * ey <= 1;
      let lin = 0.04;
      if (inside) {
        if (mode === 'moving-subject') {
          const pat = 0.5 + 0.5 * Math.sin(2 * Math.PI * (ex * 1.6 - 1.2 * t)) * Math.cos(2 * Math.PI * (ey * 1.4 + 0.9 * t));
          lin = 0.35 + 0.50 * pat;
        } else {
          lin = 0.78 * pulse;
        }
      }
      lin *= flicker;
      let s = 255 * linToSrgb(Math.min(1, lin));
      if (noise && rand) s += (rand() * 2 - 1) * noise;
      const b = clampByte(s), i = (y * W + x) * 3;
      buf[i] = b; buf[i + 1] = b; buf[i + 2] = b;
    }
  }
  return buf;
}

const runFrames = (frames, W, H, mask = null) => {
  const acc = lensAcc();
  for (const f of frames) lensFrame(acc, f, W, H, mask);
  return lensRead(acc);
};
const pct = x => (x == null ? 'null' : `${(100 * x).toFixed(1)}%`);

// ─── (a) made moving frames with known cosine-fourth falloff ───
const W = 320, H = 180, N = 24;
const times = Array.from({ length: N }, (_, k) => k * 0.15);

{
  const r0 = runFrames(times.map(t => movingFrame(W, H, t, { falloff: 0 })), W, H);
  check('(a) 0% falloff reads under 3% and emits no summary line',
    r0.vignette.known && r0.vignette.falloff < 0.03 && lensLines(r0).length === 0,
    `known=${r0.vignette.known}, falloff=${pct(r0.vignette.falloff)}, lines=${lensLines(r0).length}`);

  for (const target of [0.10, 0.25, 0.50]) {
    const r = runFrames(times.map(t => movingFrame(W, H, t, { falloff: target })), W, H);
    const lines = lensLines(r);
    check(`(a) ${Math.round(target * 100)}% cosine-fourth falloff reads within 5 points with one summary line`,
      r.vignette.known && Math.abs(r.vignette.falloff - target) <= 0.05 && lines.length === 1 && /^- vignette: /.test(lines[0]),
      `falloff=${pct(r.vignette.falloff)}, r2=${r.vignette.r2}, line="${lines[0] ?? ''}"`);
  }

  // Coloured moving picture: verifies per-channel sRGB -> linear before Rec. 709 luminance.
  const rc = runFrames(times.map(t => movingFrame(W, H, t, { falloff: 0.50, colour: true })), W, H);
  check('(a) coloured moving picture with 50% falloff reads within 5 points',
    rc.vignette.known && Math.abs(rc.vignette.falloff - 0.50) <= 0.05,
    `falloff=${pct(rc.vignette.falloff)}, r2=${rc.vignette.r2}`);

  // Varying global exposure should cancel out without breaking the fit.
  const re = runFrames(times.map((t, k) => movingFrame(W, H, t, { falloff: 0.25, exposure: 0.55 + 0.55 * (k / (N - 1)) })), W, H);
  check('(a) 25% falloff under 2x global exposure swing reads within 5 points',
    re.vignette.known && Math.abs(re.vignette.falloff - 0.25) <= 0.05,
    `falloff=${pct(re.vignette.falloff)}, r2=${re.vignette.r2}`);

  // 4:3 aspect ratio.
  const r43 = runFrames(times.map(t => movingFrame(320, 240, t, { falloff: 0.25 })), 320, 240);
  check('(a) 4:3 frame with 25% falloff reads within 5 points',
    r43.vignette.known && Math.abs(r43.vignette.falloff - 0.25) <= 0.05,
    `falloff=${pct(r43.vignette.falloff)}, r2=${r43.vignette.r2}`);

  // Overlay mask covering top-right corner.
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < 56; y++) for (let x = W - 96; x < W; x++) mask[y * W + x] = 1;
  const rm = runFrames(times.map(t => movingFrame(W, H, t, { falloff: 0.25 })), W, H, mask);
  check('(a) 25% falloff with one masked corner still reads within 5 points',
    rm.vignette.known && Math.abs(rm.vignette.falloff - 0.25) <= 0.05,
    `falloff=${pct(rm.vignette.falloff)}, r2=${rm.vignette.r2}`);
}

// ─── (b) controls that must not read as a vignette ───
{
  for (const [label, opts] of [
    ['bright subject held in dark static set', { mode: 'static' }],
    ['bright subject pulsing in dark static set', { mode: 'pulse' }],
    ['moving bright subject inside dark static set', { mode: 'moving-subject' }],
    ['dark static set with global flicker', { mode: 'flicker' }],
    ['dark static set with ±3 sRGB noise', { mode: 'static', noise: 3, rand: rng(42) }],
  ]) {
    const r = runFrames(times.map(t => subjectInDarkSet(W, H, t, opts)), W, H);
    check(`(b) ${label} is reported as not known`,
      !r.vignette.known && r.vignette.falloff === null && lensLines(r).length === 0,
      `known=${r.vignette.known}, falloff=${pct(r.vignette.falloff)}, reason=${r.vignette.reason ?? ''}`);
  }

  // Bright static subject held in the middle while the surround moves.
  const staticMid = times.map(t => {
    const f = movingFrame(W, H, t, { falloff: 0.25 });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ex = (x + 0.5 - W / 2) / (W * 0.26), ey = (y + 0.5 - H / 2) / (H * 0.30);
      if (ex * ex + ey * ey <= 1) { const i = (y * W + x) * 3; f[i] = f[i + 1] = f[i + 2] = 225; }
    }
    return f;
  });
  const rMid = runFrames(staticMid, W, H);
  check('(b) static bright centre over moving surround is reported as not known',
    !rMid.vignette.known && rMid.vignette.falloff === null && lensLines(rMid).length === 0,
    `known=${rMid.vignette.known}, reason=${rMid.vignette.reason ?? ''}`);

  // Pitch-black corners (peephole mask).
  const rPeep = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: (_x, _y, r2) => (r2 > 0.55 ? 0 : 1),
  })), W, H);
  check('(b) pitch-black corners are reported as not known',
    !rPeep.vignette.known && rPeep.vignette.falloff === null && lensLines(rPeep).length === 0,
    `known=${rPeep.vignette.known}, reason=${rPeep.vignette.reason ?? ''}`);

  // Single dark moving corner patch (not symmetric across all corners).
  const rOne = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: (x, y) => (x > W * 0.55 && y > H * 0.55 ? 0.45 : 1),
  })), W, H);
  check('(b) single dark corner patch is not reported as a vignette',
    lensLines(rOne).length === 0 && (!rOne.vignette.known || rOne.vignette.falloff < 0.05),
    `known=${rOne.vignette.known}, falloff=${pct(rOne.vignette.falloff)}, reason=${rOne.vignette.reason ?? ''}`);

  // Left-to-right lighting gradient (not a radial vignette).
  const rGrad = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: x => 0.35 + 0.65 * (x / W),
  })), W, H);
  check('(b) left-to-right gradient is not reported as a vignette',
    lensLines(rGrad).length === 0 && (!rGrad.vignette.known || rGrad.vignette.falloff < 0.05),
    `known=${rGrad.vignette.known}, falloff=${pct(rGrad.vignette.falloff)}, reason=${rGrad.vignette.reason ?? ''}`);

  // Bright vertical stripe down the centre (hard and soft), dimmer moving sides.
  const rBand = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: x => (Math.abs(x - W / 2) < W * 0.22 ? 1 : 0.45),
  })), W, H);
  check('(b) vertical bright band is not reported as a vignette',
    lensLines(rBand).length === 0 && (!rBand.vignette.known || rBand.vignette.falloff < 0.05),
    `known=${rBand.vignette.known}, falloff=${pct(rBand.vignette.falloff)}, reason=${rBand.vignette.reason ?? ''}`);

  const rSoftBand = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: x => 0.45 + 0.55 * Math.cos(Math.PI * (x - W / 2) / W) ** 2,
  })), W, H);
  check('(b) soft vertical band is not reported as a vignette',
    lensLines(rSoftBand).length === 0 && (!rSoftBand.vignette.known || rSoftBand.vignette.falloff < 0.05),
    `known=${rSoftBand.vignette.known}, falloff=${pct(rSoftBand.vignette.falloff)}, reason=${rSoftBand.vignette.reason ?? ''}`);

  const rHBand = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: (_x, y) => (Math.abs(y - H / 2) < H * 0.22 ? 1 : 0.45),
  })), W, H);
  check('(b) horizontal bright band is not reported as a vignette',
    lensLines(rHBand).length === 0 && (!rHBand.vignette.known || rHBand.vignette.falloff < 0.05),
    `known=${rHBand.vignette.known}, falloff=${pct(rHBand.vignette.falloff)}, reason=${rHBand.vignette.reason ?? ''}`);

  // Inverted vignette (brighter corners than centre).
  const rInv = runFrames(times.map(t => movingFrame(W, H, t, {
    gainFn: (_x, _y, r2) => Math.min(1, 0.55 + 0.45 * r2),
  })), W, H);
  check('(b) brighter corners than centre are reported as not known',
    !rInv.vignette.known && rInv.vignette.falloff === null && lensLines(rInv).length === 0,
    `known=${rInv.vignette.known}, reason=${rInv.vignette.reason ?? ''}`);

  // Too few frames.
  const rFew = runFrames(times.slice(0, 3).map(t => movingFrame(W, H, t, { falloff: 0.25 })), W, H);
  check('(b) fewer than 6 frames is reported as not known',
    !rFew.vignette.known && rFew.vignette.falloff === null,
    `known=${rFew.vignette.known}, reason=${rFew.vignette.reason ?? ''}`);

  // lensLines handles null cleanly.
  check('(b) lensLines returns empty for null', lensLines(null).length === 0 && lensLines({}).length === 0);
}

// ─── (c) end to end through watchVideo on made MP4 clips ───
const ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lens-')), FPS = 20, SECS = 2;
const writeClip = (name, makeFrame) => new Promise((ok, no) => {
  const file = path.join(dir, name);
  const p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', file]);
  p.on('error', no);
  p.on('close', c => (c ? no(new Error(`ffmpeg exited ${c}`)) : ok(file)));
  (async () => {
    for (let i = 0; i < FPS * SECS; i++) {
      const f = makeFrame(i / FPS);
      if (!p.stdin.write(f)) await new Promise(r => p.stdin.once('drain', r));
    }
    p.stdin.end();
  })();
});
const watch = async file => {
  const out = `${file}-out`;
  await watchVideo(file, { out, quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false, texture: false, blink: false, report: false });
  const design = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  const line = fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('\n').find(l => /^- vignette:/.test(l)) ?? null;
  return { vignette: design.lens?.vignette ?? null, line };
};

try {
  const clips = await Promise.all([
    writeClip('vig0.mp4', t => movingFrame(W, H, t, { falloff: 0 })),
    writeClip('vig10.mp4', t => movingFrame(W, H, t, { falloff: 0.10 })),
    writeClip('vig25.mp4', t => movingFrame(W, H, t, { falloff: 0.25 })),
    writeClip('vig50.mp4', t => movingFrame(W, H, t, { falloff: 0.50 })),
    writeClip('darkset.mp4', t => subjectInDarkSet(W, H, t, { mode: 'static' })),
  ]);
  const results = [];
  for (const c of clips) results.push(await watch(c));
  const [c0, c10, c25, c50, cDark] = results;

  check('(c) clip with 0% vignette reads under 3%, no summary line',
    c0.vignette?.known === true && c0.vignette.falloff < 0.03 && c0.line === null,
    `falloff=${pct(c0.vignette?.falloff)}, line=${c0.line}`);
  for (const [target, res] of [[0.10, c10], [0.25, c25], [0.50, c50]]) {
    check(`(c) clip with ${Math.round(target * 100)}% cosine-fourth falloff reads within 5 points with one summary line`,
      res.vignette?.known === true && Math.abs(res.vignette.falloff - target) <= 0.05 && res.line !== null,
      `falloff=${pct(res.vignette?.falloff)}, r2=${res.vignette?.r2}, line="${res.line ?? ''}"`);
  }
  check('(c) clip with bright subject in dark static set reports not known and no summary line',
    cDark.vignette?.known === false && cDark.vignette.falloff === null && cDark.line === null,
    `known=${cDark.vignette?.known}, reason=${cDark.vignette?.reason ?? ''}, line=${cDark.line}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`${total - failed}/${total} lens vignette checks passed`);
process.exit(failed ? 1 : 0);
