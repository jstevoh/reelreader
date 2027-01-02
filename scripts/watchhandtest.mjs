/**
 * Known answers for telling a plate moved by hand from a camera glide
 * (scripts/watchhand.mjs, PLAN R-304).
 *
 * Every synthetic clip carries grain and is checked across several seeds (never
 * the exploration seeds). Every check prints the measured numbers.
 *
 *   (a) plate slid under a fixed off-centre lamp -> plate
 *   (b) camera gliding over a lit plate, light travelling with it -> cannot tell, not plate, light.travels true
 *   (c) plate slid inside a fixed round border (flat light inside) -> plate
 *   (d) travelling round dish rim under flat light -> cannot tell (travelling dark proves neither cause)
 *   (e) flat light with no border (steady glide AND rocking path) -> cannot tell
 *   (f) camera glide with a burnt-in opaque logo or semi-transparent watermark -> cannot tell (not plate; light.travels true when lit)
 *   (g) plate rocked back and forth under a fixed lamp -> plate
 *   (h) no rigid glide (liquid moving on its own) -> mover is null, nothing said
 *   (i) liquid slosh after a push stops -> plate; camera stopping or easing rigidly -> cannot tell
 *   (j) end to end through watchVideo: fixed-lamp plate -> plate; lit camera glide -> cannot tell, not plate, light.travels true
 *   (l-p) 6-seed near-black ground checks: flat blobs across densities and glide directions -> cannot tell;
 *         travelling dish rim -> cannot tell; fixed round border -> plate; fixed lamp -> plate;
 *         flat coloured dye shading (two-colour & Beer–Lambert) -> cannot tell
 *   (q) neutral achromatic dye shading on a slid plate (6 seeds) -> cannot tell, never plate, never camera
 *   (r) lens vignetting of 10%, 25% and 45% at the corners during camera glides (6 seeds each) -> cannot tell (not plate)
 *   (s) no input anywhere in the suite ever answers 'camera'
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { flowField } from './watchphysics.mjs';
import { movementAcc, movementFrame, movementRead } from './watchmovement.mjs';
import { handRead, handWeights, lumFrame } from './watchhand.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };

const W = 320, H = 180, RATE = 6;
const SEEDS = [11, 29, 47, 73];
const SEEDS6 = [11, 29, 47, 73, 89, 107];

function makeRng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => ((s = (Math.imul(s, 16807) % 2147483647 + 2147483647) % 2147483647 || 1) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
  return { rnd, gauss };
}

/** Pre-render a wide liquid-like plate (blobs, near-black blobs, or swirling marble) for fast warping. */
function makePlate(seed, kind = 'blobs', { count = 240, bg = 26, rMin = 8, rSpan = 13, twoColour = false, beerDye = false, neutralShade = false } = {}) {
  const CW = 700, CH = 400;
  const buf = new Float32Array(CW * CH * 3);
  const { rnd } = makeRng(seed);
  if (kind === 'marble') {
    const waves = Array.from({ length: 12 }, () => {
      const ang = rnd() * 6.283, f = 0.07 + rnd() * 0.13;
      return { kx: Math.cos(ang) * f, ky: Math.sin(ang) * f, ph: rnd() * 6.283, a: 0.5 + rnd() * 0.5, c: [0.35 + rnd() * 0.65, 0.35 + rnd() * 0.65, 0.35 + rnd() * 0.65] };
    });
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const wx = x + 16 * Math.sin(y * 0.04 + waves[0].ph) + 12 * Math.cos(x * 0.05 + waves[1].ph);
      const wy = y + 16 * Math.cos(x * 0.04 + waves[2].ph) + 12 * Math.sin(y * 0.05 + waves[3].ph);
      let r = 42, g = 46, b = 56;
      for (const w of waves) {
        const v = (0.5 + 0.5 * Math.sin(w.kx * wx + w.ky * wy + w.ph)) ** 2;
        r += v * w.a * w.c[0] * 42; g += v * w.a * w.c[1] * 42; b += v * w.a * w.c[2] * 42;
      }
      const i = (y * CW + x) * 3;
      buf[i] = Math.min(255, r); buf[i + 1] = Math.min(255, g); buf[i + 2] = Math.min(255, b);
    }
  } else {
    buf.fill(bg);
    for (let b = 0; b < count; b++) {
      const bx = rnd() * CW, by = rnd() * CH, r = rMin + rnd() * rSpan;
      let c;
      if (twoColour) {
        const u = Math.max(0, Math.min(1, (bx - 190) / W));
        c = [220 * (1 - u) + 35 * u, 180 * (1 - u) + 45 * u, 35 * (1 - u) + 140 * u];
      } else {
        c = [55 + rnd() * 110, 45 + rnd() * 110, 75 + rnd() * 130];
      }
      const q = Math.ceil(2.5 * r), inv = 1 / (2 * r * r);
      const y0 = Math.max(0, Math.floor(by - q)), y1 = Math.min(CH, Math.ceil(by + q));
      const x0 = Math.max(0, Math.floor(bx - q)), x1 = Math.min(CW, Math.ceil(bx + q));
      for (let y = y0; y < y1; y++) {
        const dy2 = (y - by) ** 2;
        for (let x = x0; x < x1; x++) {
          const w = Math.exp(-((x - bx) ** 2 + dy2) * inv);
          const i = (y * CW + x) * 3;
          buf[i] += w * c[0]; buf[i + 1] += w * c[1]; buf[i + 2] += w * c[2];
        }
      }
    }
    if (beerDye) {
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
        const u = Math.max(0, Math.min(1, (x - 190) / W));
        const i = (y * CW + x) * 3;
        buf[i] *= Math.exp(-2.0 * u);
        buf[i + 1] *= Math.exp(-1.1 * u);
        buf[i + 2] *= Math.exp(-0.2 * u);
      }
    }
    if (neutralShade) {
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
        const u = Math.max(0, Math.min(1, (x - 190) / W));
        const g = 0.25 + 0.75 * (1 - u);
        const i = (y * CW + x) * 3;
        buf[i] *= g; buf[i + 1] *= g; buf[i + 2] *= g;
      }
    }
    for (let i = 0; i < buf.length; i++) if (buf[i] > 255) buf[i] = 255;
  }
  return { CW, CH, buf };
}

/** Render one frame (RGB24) of a moving plate under optional lamp, vignette, border, logo and grain. */
function renderFrame(plate, t, gauss, { motion, lamp = null, vignette = 0, border = null, logo = null, grain = 4, drift = null }) {
  const { CW, CH, buf } = plate;
  const ox = (CW - W) / 2, oy = (CH - H) / 2, maxR2 = (W / 2) ** 2 + (H / 2) ** 2;
  const { dx = 0, dy = 0, th = 0 } = motion(t);
  const ct = Math.cos(-th), st = Math.sin(-th);
  const img = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let lxOff = 0, lyOff = 0;
    if (drift) [lxOff, lyOff] = drift(x, y, t);
    const rx = x - W / 2 - dx - lxOff, ry = y - H / 2 - dy - lyOff;
    const sx = rx * ct - ry * st + W / 2 + ox;
    const sy = rx * st + ry * ct + H / 2 + oy;
    const x0 = Math.max(0, Math.min(CW - 2, Math.floor(sx))), y0 = Math.max(0, Math.min(CH - 2, Math.floor(sy)));
    const fx = Math.max(0, Math.min(1, sx - x0)), fy = Math.max(0, Math.min(1, sy - y0));
    const p00 = (y0 * CW + x0) * 3, p10 = p00 + 3, p01 = p00 + CW * 3, p11 = p01 + 3;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    let gain = 1;
    if (lamp) {
      const lx = lamp.fixed ? x : x - dx, ly = lamp.fixed ? y : y - dy;
      const d2 = (lx - lamp.cx) ** 2 + (ly - lamp.cy) ** 2;
      gain *= lamp.floor + (1 - lamp.floor) * Math.exp(-d2 / (2 * lamp.sigma * lamp.sigma));
    }
    if (vignette > 0) {
      const r2 = ((x - W / 2) ** 2 + (y - H / 2) ** 2) / maxR2;
      gain *= Math.max(0.05, 1 - vignette * r2);
    }
    if (border) {
      const bx = border.fixed ? x : x - dx, by = border.fixed ? y : y - dy;
      const r = Math.hypot(bx - border.cx, by - border.cy);
      gain *= Math.max(0, Math.min(1, (border.r - r) / (border.soft ?? 4) + 0.5));
    }
    const g = grain ? gauss() * grain : 0;
    const i = (y * W + x) * 3;
    for (let c = 0; c < 3; c++) {
      const v = buf[p00 + c] * w00 + buf[p10 + c] * w10 + buf[p01 + c] * w01 + buf[p11 + c] * w11;
      img[i + c] = Math.max(0, Math.min(255, Math.round(v * gain + g)));
    }
  }
  if (logo) {
    for (let y = logo.y; y < Math.min(H, logo.y + logo.h); y++) for (let x = logo.x; x < Math.min(W, logo.x + logo.w); x++) {
      const isBar = ((x - logo.x) % 7 < 4) && ((y - logo.y) % 9 < 6);
      const v = isBar ? 235 : 20;
      const i = (y * W + x) * 3, a = logo.alpha ?? 1;
      for (let c = 0; c < 3; c++) img[i + c] = Math.round(img[i + c] * (1 - a) + v * a);
    }
  }
  return img;
}

/** Build a sequence of frames + real block-matched flow fields and run `movementRead` (which calls `handRead`). */
let handMs = 0, handCalls = 0;
const allAnswers = [];
function runScene(seed, opts) {
  const sec = opts.sec ?? 6, rate = opts.rate ?? RATE, n = sec * rate;
  const plate = opts.plate ?? makePlate(seed, opts.kind ?? 'blobs', opts.plateOpts);
  const { gauss } = makeRng(seed + 777);
  const frames = [], acc = movementAcc();
  for (let k = 0; k < n; k++) {
    const img = renderFrame(plate, k / rate, gauss, opts);
    frames.push(lumFrame(img, W, H));
    movementFrame(img, W, H, acc);
  }
  // Real block-matched 1-second fields (every 2 samples for speed) + 0.33-second quick fields when requested.
  const L = rate, stride = opts.stride ?? 2;
  const toVs = (fl, dt) => {
    const vs = [], sc = (2 / W) * 100 / dt;
    for (const g of fl.v) {
      if (!g || g.edge || g.resid > 0.6) continue;
      vs.push({ x: (g.x * 2 / W) * 100, y: (g.y * 2 / W) * 100, u: g.dx * sc, w: g.dy * sc });
    }
    return vs;
  };
  for (let k = 0; k + L < n; k += stride) acc.fields.push({ k, vs: toVs(flowField(frames[k], frames[k + L]), L / rate) });
  if (opts.withQuick) {
    const qL = Math.max(1, Math.round(rate * 0.33));
    for (let k = 0; k + qL < n; k += qL) acc.quick.push({ k, dt: qL / rate, vs: toVs(flowField(frames[k], frames[k + qL]), qL / rate) });
  }
  const r = movementRead(acc, { rate, W, H, frames });
  if (r?.mover) {
    allAnswers.push(r.mover.answer);
    const t0 = performance.now();
    const F = acc.fields.map(f => ({ k: f.k, t: f.k / rate, dt: 1, glide: r.camera.glide, fit: { tx: 5, ty: 0, s: 0, r: 0 }, own: [] }));
    handRead({ fields: F, quick: acc.quick, frames, rate, W, H });
    handMs += performance.now() - t0; handCalls++;
  }
  return r;
}

const fmt = m => !m ? 'null'
  : `${m.answer} [fR2=${m.light?.fixedR2 ?? '–'} aR2=${m.light?.asymR2 ?? '–'} tr=${m.light?.travels ? 'T' : 'F'} lScr=${m.light?.score ?? '–'} lAmp=${m.light?.lampAmp ?? '–'} bOcc=${m.border?.occluded ?? '–'} ov=${m.overlayShare ?? '–'} slosh=${m.slosh?.sloshes ?? 0}/${m.slosh?.stops ?? 0} path=${m.path?.kind ?? '–'}]`;

// ─── (a) plate slid under a fixed off-centre lamp -> plate ──────────────────
{
  const kinds = ['blobs', 'blobs', 'marble', 'marble'];
  const lamps = [
    { cx: 90, cy: 70, sigma: 105, floor: 0.22, fixed: true },
    { cx: 230, cy: 110, sigma: 115, floor: 0.25, fixed: true },
    { cx: 95, cy: 65, sigma: 110, floor: 0.25, fixed: true },
    { cx: 220, cy: 120, sigma: 100, floor: 0.22, fixed: true },
  ];
  const res = SEEDS.map((s, i) => runScene(s, { kind: kinds[i], motion: t => ({ dx: 15 * t, dy: (i % 2 ? 3 : -2) * t }), lamp: lamps[i] }));
  check('(a) plate slid under a fixed off-centre lamp -> plate (4 seeds)',
    res.every(r => r.mover?.answer === 'plate'),
    res.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (b) camera gliding over a lit plate, light travelling with it -> cannot tell, light.travels true
{
  const kinds = ['blobs', 'blobs', 'marble', 'marble'];
  const res = SEEDS.map((s, i) => runScene(s, {
    kind: kinds[i],
    motion: t => ({ dx: 16 * t, dy: 0 }),
    lamp: { cx: 65, cy: 75, sigma: 110, floor: 0.20, fixed: false },
  }));
  check('(b) camera gliding over a lit plate, light travelling with it -> cannot tell, not plate, light.travels true (4 seeds)',
    res.every(r => r.mover?.answer === 'cannot tell' && r.mover?.answer !== 'plate' && r.mover?.light?.travels === true),
    res.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (c) plate slid inside a fixed round border -> plate ────────────────────
{
  const res = SEEDS.map((s, i) => runScene(s, {
    kind: i < 2 ? 'blobs' : 'marble',
    motion: t => ({ dx: 15 * t, dy: 0 }),
    border: { cx: 160, cy: 90, r: 112, soft: 4, fixed: true },
  }));
  check('(c) plate slid inside a fixed round border (flat light inside) -> plate (4 seeds)',
    res.every(r => r.mover?.answer === 'plate' && r.mover?.border?.vote === 'plate'),
    res.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (d) travelling round dish rim under flat light -> cannot tell ──────────
// A dark rim or ground travelling with the picture happens both when a camera
// glides over a dish and when a hand slides the dish itself, so it never votes camera.
{
  const res = SEEDS.slice(0, 3).map((s, i) => runScene(s, {
    kind: i === 0 ? 'marble' : 'blobs',
    motion: t => ({ dx: 15 * t, dy: 0 }),
    border: { cx: 115, cy: 90, r: 92, soft: 4, fixed: false },
  }));
  check('(d) travelling round dish rim under flat light -> cannot tell (3 seeds)',
    res.every(r => r.mover?.answer === 'cannot tell' && r.mover?.border?.vote === null),
    res.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (e) both under flat light with no border -> cannot tell ────────────────
{
  const res = SEEDS.map((s, i) => runScene(s, {
    kind: i % 2 ? 'marble' : 'blobs',
    motion: i < 2 ? (t => ({ dx: 16 * t, dy: 0 })) : (t => ({ dx: 28 * Math.sin(t * 1.5), dy: 0 })),
  }));
  check('(e) flat light with no border (steady glide & rocking path) -> cannot tell (4 seeds)',
    res.every(r => r.mover?.answer === 'cannot tell'),
    res.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (f) camera glide with a burnt-in logo / watermark -> not plate ─────────
{
  const flatLogo = SEEDS.slice(0, 2).map(s => runScene(s, {
    motion: t => ({ dx: 16 * t, dy: 0 }),
    logo: { x: 242, y: 142, w: 68, h: 28, alpha: 1 },
  }));
  const flatWm = SEEDS.slice(2, 4).map(s => runScene(s, {
    motion: t => ({ dx: 16 * t, dy: 0 }),
    logo: { x: 224, y: 136, w: 84, h: 32, alpha: 0.35 },
  }));
  const litLogo = SEEDS.slice(0, 2).map((s, i) => runScene(s, {
    kind: i === 0 ? 'blobs' : 'marble',
    motion: t => ({ dx: 16 * t, dy: 0 }),
    lamp: { cx: 65, cy: 75, sigma: 110, floor: 0.20, fixed: false },
    logo: { x: 242, y: 142, w: 68, h: 28, alpha: 1 },
  }));
  check('(f) camera glide under flat light with opaque logo -> cannot tell (not plate)',
    flatLogo.every(r => r.mover?.answer === 'cannot tell'),
    flatLogo.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
  check('(f) camera glide under flat light with semi-transparent watermark -> cannot tell (not plate)',
    flatWm.every(r => r.mover?.answer === 'cannot tell'),
    flatWm.map((r, i) => `s${SEEDS[i + 2]}:${fmt(r.mover)}`).join(' ; '));
  check('(f) camera glide over lit plate with opaque logo -> cannot tell, not plate, light.travels true',
    litLogo.every(r => r.mover?.answer === 'cannot tell' && r.mover?.answer !== 'plate' && r.mover?.light?.travels === true),
    litLogo.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (g) a plate rocked back and forth under a fixed lamp -> plate ──────────
{
  const res = SEEDS.map((s, i) => runScene(s, {
    sec: 7,
    kind: i < 2 ? 'blobs' : 'marble',
    motion: t => ({ dx: 28 * Math.sin(t * 1.4), dy: 0 }),
    lamp: { cx: 95, cy: 75, sigma: 110, floor: 0.22, fixed: true },
  }));
  check('(g) plate rocked back and forth under a fixed lamp -> plate (4 seeds)',
    res.every(r => r.mover?.answer === 'plate' && r.mover?.path?.reversals >= 1),
    res.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (h) no glide -> nothing said ───────────────────────────────────────────
{
  // Non-rigid swirl/shear in place: liquid flows, whole picture does not glide.
  const res = SEEDS.slice(0, 3).map(s => runScene(s, {
    motion: () => ({ dx: 0, dy: 0 }),
    drift: (x, y, t) => [Math.sin(y * 0.05) * 14 * t, Math.cos(x * 0.04) * 10 * t],
  }));
  check('(h) no glide -> mover is null and camera line says picture does not glide (3 seeds)',
    res.every(r => r.mover === null && r.lines.some(l => /the whole picture does not glide/.test(l))),
    res.map((r, i) => `s${SEEDS[i]}:glide=${r.camera.glideShare.toFixed(2)},mover=${r.mover}`).join(' ; '));
}

// ─── (i) liquid slosh after push stops vs camera easing to a stop ───────────
{
  // Push plate right for 2.5 s, stop at t = 2.5 s; interior liquid sloshes on non-rigidly (parabolic profile).
  const sloshRes = SEEDS.slice(0, 3).map(s => runScene(s, {
    sec: 6, withQuick: true,
    motion: t => ({ dx: 22 * Math.min(t, 2.5), dy: 0 }),
    drift: (x, y, t) => {
      if (t <= 2.5) return [0, 0];
      const dt = t - 2.5;
      const env = Math.max(0, 1 - ((y - H / 2) / (H * 0.45)) ** 2); // faster in middle, zero at dish walls -> non-rigid!
      return [14 * env * (1 - Math.exp(-dt / 0.8)), 0];
    },
  }));
  // Camera glides right and eases rigidly to a halt (under flat light, no border).
  const easeRes = SEEDS.slice(0, 3).map(s => runScene(s, {
    sec: 6, withQuick: true,
    motion: t => {
      if (t <= 2.5) return { dx: 22 * t, dy: 0 };
      const dt = Math.min(t - 2.5, 1.5);
      return { dx: 22 * 2.5 + 22 * (dt - (dt * dt) / 3), dy: 0 }; // smooth rigid deceleration
    },
  }));
  check('(i) plate pushed and stopped with non-rigid forward slosh -> plate (3 seeds)',
    sloshRes.every(r => r.mover?.answer === 'plate' && r.mover?.slosh?.vote === 'plate'),
    sloshRes.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
  check('(i) camera easing rigidly to a halt under flat light -> cannot tell (3 seeds)',
    easeRes.every(r => r.mover?.answer === 'cannot tell' && r.mover?.slosh?.vote === null),
    easeRes.map((r, i) => `s${SEEDS[i]}:${fmt(r.mover)}`).join(' ; '));
}

// ─── (j) end-to-end watchVideo checks: plate and camera ─────────────────────
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hand-e2e-'));
  const FPS = 10;
  const makeClip = async (name, seed, opts) => {
    const file = path.join(dir, `${name}.webm`);
    const plate = makePlate(seed, opts.kind ?? 'blobs');
    const { gauss } = makeRng(seed + 555);
    const p = spawn(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '4M', '-an', file], { stdio: ['pipe', 'ignore', 'inherit'] });
    const done = new Promise((res, rej) => p.on('close', c => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
    for (let f = 0; f < 8 * FPS; f++) {
      const img = renderFrame(plate, f / FPS, gauss, opts);
      if (!p.stdin.write(img)) await new Promise(r => p.stdin.once('drain', r));
    }
    p.stdin.end(); await done;
    const out = path.join(dir, name);
    const r = await watchVideo(file, { out, rate: FPS, frames: 8, quiet: true, liquid: true, report: false, faces: false, text: false, cadence: false });
    return { r, out };
  };

  const { r: rp, out: op } = await makeClip('plate', 53, {
    kind: 'blobs',
    motion: t => ({ dx: 16 * t, dy: 0 }),
    lamp: { cx: 95, cy: 75, sigma: 110, floor: 0.22, fixed: true },
  });
  const sp = fs.readFileSync(path.join(op, 'summary.md'), 'utf8');
  const djp = JSON.parse(fs.readFileSync(path.join(op, 'design.json'), 'utf8')).movement;
  if (rp.movement?.mover) allAnswers.push(rp.movement.mover.answer);
  check('(j) end-to-end watchVideo: plate slid under fixed lamp -> plate in mover, summary & design.json',
    rp.movement?.mover?.answer === 'plate' && /likely the plate moved/.test(sp) && djp?.mover?.answer === 'plate',
    fmt(rp.movement?.mover));

  const { r: rc, out: oc } = await makeClip('camera', 61, {
    kind: 'marble',
    motion: t => ({ dx: 16 * t, dy: 0 }),
    lamp: { cx: 65, cy: 75, sigma: 110, floor: 0.20, fixed: false },
  });
  const sc = fs.readFileSync(path.join(oc, 'summary.md'), 'utf8');
  const djc = JSON.parse(fs.readFileSync(path.join(oc, 'design.json'), 'utf8')).movement;
  if (rc.movement?.mover) allAnswers.push(rc.movement.mover.answer);
  check('(j) end-to-end watchVideo: camera gliding over lit plate -> cannot tell, not plate, light.travels true',
    rc.movement?.mover?.answer === 'cannot tell' && rc.movement?.mover?.answer !== 'plate' && rc.movement?.mover?.light?.travels === true
    && /cannot tell: the light travels with the picture/.test(sc)
    && djc?.mover?.answer === 'cannot tell' && djc?.mover?.light?.travels === true,
    fmt(rc.movement?.mover));

  fs.rmSync(dir, { recursive: true, force: true });
}

// ─── (l-p) near-black ground checks across 6 seeds each ─────────────────────
{
  // (l) flat-lit soft bright blobs of several sizes on a near-black ground,
  // across sparse/medium/dense blob counts and horizontal/diagonal/vertical glides -> cannot tell.
  const specs = [
    { count: 60, vx: 19, vy: 0 },
    { count: 100, vx: 19, vy: 0 },
    { count: 170, vx: 19, vy: 0 },
    { count: 100, vx: 15, vy: 10 },
    { count: 100, vx: 0, vy: 14 },
    { count: 75, vx: -17, vy: 6 },
  ];
  const flatNB = SEEDS6.map((s, i) => runScene(s, {
    sec: 5, stride: 2, grain: 3,
    plateOpts: { count: specs[i].count, bg: 4, rMin: 6, rSpan: 20 },
    motion: t => ({ dx: specs[i].vx * t, dy: specs[i].vy * t }),
  }));
  check('(l) flat-lit blobs on near-black ground across densities & directions -> cannot tell (6 seeds)',
    flatNB.every(r => r.mover?.answer === 'cannot tell'),
    flatNB.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));

  // (m) near-black ground blobs with a dish rim that travels -> cannot tell (6 seeds).
  const rimMove = SEEDS6.map(s => runScene(s, {
    sec: 5, stride: 2, grain: 3,
    plateOpts: { count: 120, bg: 4, rMin: 6, rSpan: 20 },
    motion: t => ({ dx: 16 * t, dy: 0 }),
    border: { cx: 115, cy: 90, r: 92, soft: 4, fixed: false },
  }));
  check('(m) near-black ground blobs with travelling dish rim -> cannot tell (6 seeds)',
    rimMove.every(r => r.mover?.answer === 'cannot tell'),
    rimMove.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));

  // (n) near-black ground blobs inside a fixed round border -> plate (6 seeds).
  const rimFix = SEEDS6.map(s => runScene(s, {
    sec: 5, stride: 2, grain: 3,
    plateOpts: { count: 130, bg: 4, rMin: 6, rSpan: 18 },
    motion: t => ({ dx: 16 * t, dy: 0 }),
    border: { cx: 160, cy: 90, r: 112, soft: 4, fixed: true },
  }));
  check('(n) near-black ground blobs inside fixed round border -> plate (6 seeds)',
    rimFix.every(r => r.mover?.answer === 'plate' && r.mover?.border?.vote === 'plate'),
    rimFix.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));

  // (o) near-black ground blobs under a fixed off-centre lamp -> plate (6 seeds).
  const lampFix = SEEDS6.map(s => runScene(s, {
    sec: 5, stride: 2, grain: 3,
    plateOpts: { count: 120, bg: 4, rMin: 6, rSpan: 18 },
    motion: t => ({ dx: 16 * t, dy: 0 }),
    lamp: { cx: 95, cy: 75, sigma: 110, floor: 0.22, fixed: true },
  }));
  check('(o) near-black ground blobs under fixed off-centre lamp -> plate (6 seeds)',
    lampFix.every(r => r.mover?.answer === 'plate' && r.mover?.light?.vote === 'plate'),
    lampFix.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));

  // (p) flat-lit plate with broad coloured dye shading (3 two-colour + 3 single-colour Beer–Lambert) -> cannot tell (6 seeds).
  const dyeShade = SEEDS6.map((s, i) => runScene(s, {
    sec: 5, stride: 2, grain: 3,
    plateOpts: i < 3
      ? { count: 140, bg: 4, rMin: 6, rSpan: 18, twoColour: true }
      : { count: 240, bg: 26, rMin: 8, rSpan: 13, beerDye: true },
    motion: t => ({ dx: 16 * t, dy: 0 }),
  }));
  check('(p) flat-lit plate with broad coloured dye shading (two-colour & Beer-Lambert) -> cannot tell (6 seeds)',
    dyeShade.every(r => r.mover?.answer === 'cannot tell'),
    dyeShade.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));
  // (q) neutral achromatic dye shading on a slid plate under flat light -> cannot tell, never plate, never camera (6 seeds).
  const neutralDye = SEEDS6.map(s => runScene(s, {
    sec: 5, stride: 2, grain: 3,
    plateOpts: { count: 240, bg: 26, rMin: 8, rSpan: 13, neutralShade: true },
    motion: t => ({ dx: 16 * t, dy: 0 }),
  }));
  check('(q) flat-lit plate with neutral dye shading -> cannot tell, never plate or camera (6 seeds)',
    neutralDye.every(r => r.mover?.answer === 'cannot tell'),
    neutralDye.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));

  // (r) camera glide with lens vignetting (10%, 25% and 45% at corners) -> cannot tell, never plate (6 seeds each).
  const vigPlates = SEEDS6.map(s => makePlate(s, 'blobs', { count: 240, bg: 26, rMin: 8, rSpan: 13 }));
  for (const [pct, vig] of [[10, 0.10], [25, 0.25], [45, 0.45]]) {
    const vigRes = SEEDS6.map((s, i) => runScene(s, {
      sec: 5, stride: 2, grain: 3, plate: vigPlates[i],
      vignette: vig,
      motion: i % 2 ? (t => ({ dx: 14 * t, dy: 7 * t })) : (t => ({ dx: 16 * t, dy: 0 })),
    }));
    check(`(r) camera glide with ${pct}% corner lens vignetting -> cannot tell, not plate (6 seeds)`,
      vigRes.every(r => r.mover?.answer === 'cannot tell' && r.mover?.answer !== 'plate'),
      vigRes.map((r, i) => `s${SEEDS6[i]}:${fmt(r.mover)}`).join(' ; '));
  }
}

// ─── (t) fixed lamp off-centre only across the slide (PLAN R-336) ───────────
// When a plate glides along one axis, `asymR2` collapses to 0, so a lamp near
// the top/bottom (horizontal slide) or left/right (vertical slide) edge is told
// from a centred lamp or vignette by cross-glide slope asymmetry `crossAsym`.
{
  const runInvSqScene = (seed, { cx, cy, r0 = 70, floor = 0.1, vx = 15, vy = 0, sec = 5, stride = 2, grain = 4 }) => {
    const n = sec * RATE, plate = makePlate(seed, 'blobs');
    const { CW, CH, buf } = plate, ox = (CW - W) / 2, oy = (CH - H) / 2;
    const { gauss } = makeRng(seed + 777), frames = [], acc = movementAcc();
    for (let k = 0; k < n; k++) {
      const t = k / RATE, dx = vx * t, dy = vy * t;
      const img = Buffer.alloc(W * H * 3);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const sx = x + ox - dx, sy = y + oy - dy;
        const x0 = Math.max(0, Math.min(CW - 2, Math.floor(sx))), y0 = Math.max(0, Math.min(CH - 2, Math.floor(sy)));
        const fx = Math.max(0, Math.min(1, sx - x0)), fy = Math.max(0, Math.min(1, sy - y0));
        const p00 = (y0 * CW + x0) * 3, p10 = p00 + 3, p01 = p00 + CW * 3, p11 = p01 + 3;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        const gain = floor + (1 - floor) / (1 + ((x - cx) ** 2 + (y - cy) ** 2) / (r0 * r0));
        const g = grain ? gauss() * grain : 0;
        const i = (y * W + x) * 3;
        for (let c = 0; c < 3; c++) {
          const v = buf[p00 + c] * w00 + buf[p10 + c] * w10 + buf[p01 + c] * w01 + buf[p11 + c] * w11;
          img[i + c] = Math.max(0, Math.min(255, Math.round(v * gain + g)));
        }
      }
      frames.push(lumFrame(img, W, H));
      movementFrame(img, W, H, acc);
    }
    const L = RATE, sc = (2 / W) * 100;
    for (let k = 0; k + L < n; k += stride) {
      const fl = flowField(frames[k], frames[k + L]), vs = [];
      for (const g of fl.v) if (g && !g.edge && g.resid <= 0.6) vs.push({ x: (g.x * 2 / W) * 100, y: (g.y * 2 / W) * 100, u: g.dx * sc, w: g.dy * sc });
      acc.fields.push({ k, vs });
    }
    const r = movementRead(acc, { rate: RATE, W, H, frames });
    if (r?.mover) allAnswers.push(r.mover.answer);
    return r;
  };
  const fmtC = m => !m ? 'null' : `${m.answer} [fR2=${m.light?.fixedR2 ?? '–'} aR2=${m.light?.asymR2 ?? '–'} cAsym=${m.light?.crossAsym ?? '–'}]`;

  const acrossCases = [
    ['top cy=25', { cx: 160, cy: 25, sigma: 105, floor: 0.22, fixed: true }, t => ({ dx: 15 * t, dy: 0 })],
    ['bottom cy=155', { cx: 160, cy: 155, sigma: 105, floor: 0.22, fixed: true }, t => ({ dx: 15 * t, dy: 0 })],
    ['vertical left cx=40', { cx: 40, cy: 90, sigma: 105, floor: 0.22, fixed: true }, t => ({ dx: 0, dy: 14 * t })],
    ['vertical right cx=280', { cx: 280, cy: 90, sigma: 105, floor: 0.22, fixed: true }, t => ({ dx: 0, dy: 14 * t })],
  ];
  for (const [label, lamp, motion] of acrossCases) {
    const res = SEEDS6.map(s => runScene(s, { sec: 5, stride: 2, grain: 4, motion, lamp }));
    check(`(t) fixed lamp off-centre only across slide (${label}) -> plate (6 seeds)`,
      res.every(r => r.mover?.answer === 'plate' && r.mover?.light?.vote === 'plate' && r.mover?.light?.crossAsym >= 0.12),
      res.map((r, i) => `s${SEEDS6[i]}:${fmtC(r.mover)}`).join(' ; '));
  }
  const invSqRes = SEEDS6.map(s => runInvSqScene(s, { cx: 160, cy: 30 }));
  check('(t) fixed 1/d^2 lamp off-centre across horizontal slide (cy=30) -> plate (6 seeds)',
    invSqRes.every(r => r.mover?.answer === 'plate' && r.mover?.light?.vote === 'plate' && r.mover?.light?.crossAsym >= 0.12),
    invSqRes.map((r, i) => `s${SEEDS6[i]}:${fmtC(r.mover)}`).join(' ; '));
  const centredRes = SEEDS6.map(s => runScene(s, {
    sec: 5, stride: 2, grain: 4,
    motion: t => ({ dx: 15 * t, dy: 0 }),
    lamp: { cx: 160, cy: 90, sigma: 105, floor: 0.22, fixed: true },
  }));
  check('(t) centred lamp on horizontal slide (cy=90) -> cannot tell (6 seeds)',
    centredRes.every(r => r.mover?.answer === 'cannot tell' && r.mover?.light?.centredDome === true),
    centredRes.map((r, i) => `s${SEEDS6[i]}:${fmtC(r.mover)}`).join(' ; '));
}

// ─── (s) no input in the suite ever answers 'camera' ────────────────────────
check('(s) no input in the suite ever answers camera',
  allAnswers.length >= 60 && allAnswers.every(a => a !== 'camera'),
  `${allAnswers.length} mover answers checked; camera count = ${allAnswers.filter(a => a === 'camera').length}`);

// ─── (k) weights & timing ───────────────────────────────────────────────────
check('(k) handWeights defaults present and movementRead+handRead fast',
  handWeights.defaults.light.fixedR2 === 0.45 && handMs / Math.max(1, handCalls) < 100,
  `mean ${(handMs / Math.max(1, handCalls)).toFixed(1)} ms over ${handCalls} calls`);

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
