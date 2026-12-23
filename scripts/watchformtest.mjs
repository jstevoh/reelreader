/**
 * Known answers for the form-size measure in slow changes and chapters
 * (scripts/watchslow.mjs `formFrame` and `slowRead`, PLAN R-276).
 *
 *   (a) Made pictures across multiple seeds: form size tracks feature width
 *       proportionally across doublings (3%, 6%, 12%, 24% discs; stripes and
 *       checkers; 320x180 and 640x360). It does not move under brightness,
 *       contrast, hue rotation (including isoluminant colours), motion/speed,
 *       pixel grain or 2x2 blocky grain. Low-contrast and grain-only frames
 *       return null rather than a guess.
 *   (b) Made series: beads merging into one pool at the same light, colour,
 *       hue and speed give two chapters naming form ("the forms grow from
 *       about ... to ... of the width"), and shrinking reverses it; steady
 *       growth reads as a drift; pulsing form reads as a cycle; rows without
 *       form keep working unchanged; mostly-null form is omitted; weights
 *       control the step size.
 *   (c) End to end through watchVideo on an ffmpeg-encoded clip: 49 small
 *       moving beads merging into 1 large moving pool of the same total area,
 *       colour, light and speed -> two chapters naming form, carried in
 *       summary.md, design.json and report.html; and a second clip of moving
 *       beads whose brightness, hue and grain change -> form stays flat.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { formFrame, slowRead } from './watchslow.mjs';
import { useWeights } from './watchweights.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
const lcg = s => { let x = s; return () => ((x = (x * 16807) % 2147483647) / 2147483647); };
const gauss = rnd => Math.sqrt(-2 * Math.log(Math.max(1e-9, rnd()))) * Math.cos(2 * Math.PI * rnd());

const W = 320, H = 180;
const makeFrame = (fn, w = W, h = H) => {
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y), i = (y * w + x) * 3;
    px[i] = Math.max(0, Math.min(255, Math.round(r)));
    px[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    px[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  }
  return px;
};

const makeDiscs = (n, dPct, seed, { w = W, h = H, fg = [230, 80, 30], bg = [15, 12, 18], shiftX = 0, shiftY = 0 } = {}) => {
  const rnd = lcg(seed * 7919 + 17), r = (dPct / 100) * w / 2, r2 = r * r;
  const cs = Array.from({ length: n }, () => [((rnd() * w + shiftX) % w + w) % w, ((rnd() * h + shiftY) % h + h) % h]);
  return makeFrame((x, y) => {
    for (let i = 0; i < cs.length; i++) {
      let dx = Math.abs(x - cs[i][0]); if (dx > w / 2) dx = w - dx;
      let dy = Math.abs(y - cs[i][1]); if (dy > h / 2) dy = h - dy;
      if (dx * dx + dy * dy <= r2) return fg;
    }
    return bg;
  }, w, h);
};

const addGrain = (px, amp, seed) => {
  const rnd = lcg(seed * 48271 + 7), out = Buffer.from(px);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(out[i] + amp * (rnd() * 2 - 1))));
  return out;
};

const addBlockyGrain = (px, amp, seed, w = W, h = H) => {
  const rnd = lcg(seed * 48271 + 19), out = Buffer.from(px);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const dr = amp * (rnd() * 2 - 1), dg = amp * (rnd() * 2 - 1), db = amp * (rnd() * 2 - 1);
    for (let dy = 0; dy < 2 && y + dy < h; dy++) for (let dx = 0; dx < 2 && x + dx < w; dx++) {
      const i = ((y + dy) * w + (x + dx)) * 3;
      out[i] = Math.max(0, Math.min(255, Math.round(out[i] + dr)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(out[i + 1] + dg)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(out[i + 2] + db)));
    }
  }
  return out;
};

const shiftBright = (px, mul, add) => {
  const out = Buffer.from(px);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(out[i] * mul + add)));
  return out;
};

const rotateHue = (px, deg) => {
  const rad = (deg * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad), a = (1 - c) / 3, sq = s / Math.sqrt(3);
  const m = [[c + a, a - sq, a + sq], [a + sq, c + a, a - sq], [a - sq, a + sq, c + a]];
  const out = Buffer.from(px);
  for (let i = 0; i < out.length; i += 3) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    out[i] = Math.max(0, Math.min(255, Math.round(m[0][0] * r + m[0][1] * g + m[0][2] * b)));
    out[i + 1] = Math.max(0, Math.min(255, Math.round(m[1][0] * r + m[1][1] * g + m[1][2] * b)));
    out[i + 2] = Math.max(0, Math.min(255, Math.round(m[2][0] * r + m[2][1] * g + m[2][2] * b)));
  }
  return out;
};

// ─── (a) made pictures, multi-seed ──────────────────────────────────────────
{
  const sc = {};
  const SEEDS = [1, 2, 3, 4];

  // Monotonic scaling across 3%, 6%, 12%, 24% discs over 4 seeds.
  const sizes = [3, 6, 12, 24], counts = [55, 18, 6, 1];
  const bySize = sizes.map((d, idx) => SEEDS.map(s => formFrame(makeDiscs(counts[idx], d, s), W, H, null, sc)));
  const means = bySize.map(a => a.reduce((x, y) => x + y, 0) / a.length);
  const ratios = [1, 2, 3].map(i => means[i] / means[i - 1]);
  const allOrdered = SEEDS.every((_, si) => bySize[0][si] < bySize[1][si] && bySize[1][si] < bySize[2][si] && bySize[2][si] < bySize[3][si]);
  check('(a) discs of 3%, 6%, 12%, 24% scale monotonically and nearly double per step (4 seeds)',
    allOrdered && ratios.every(r => r > 1.55 && r < 2.55) && means[0] > 2 && means[0] < 5 && means[3] > 16 && means[3] < 32,
    `means ${means.map(v => `${v.toFixed(1)}%`).join(' -> ')}; ratios ${ratios.map(v => `${v.toFixed(2)}x`).join(', ')}`);

  // Stripes & checkerboards doubling and quadrupling.
  const stripe = P => formFrame(makeFrame((x, y) => { const v = 128 + 100 * Math.sin((2 * Math.PI * y) / P); return [v, v, v]; }), W, H, null, sc);
  const s16 = stripe(16), s32 = stripe(32), s64 = stripe(64);
  check('(a) stripes of period 16, 32, 64 px double cleanly',
    s32 / s16 > 1.65 && s32 / s16 < 2.35 && s64 / s32 > 1.75 && s64 / s32 < 2.35,
    `${s16.toFixed(2)}% -> ${s32.toFixed(2)}% -> ${s64.toFixed(2)}% (${(s32 / s16).toFixed(2)}x, ${(s64 / s32).toFixed(2)}x)`);

  // Resolution invariance (320x180 vs 640x360 across 3 seeds).
  const resDiffs = [1, 2, 3].map(s => {
    const a = formFrame(makeDiscs(50, 3, s), 320, 180, null, sc);
    const b = formFrame(makeDiscs(50, 3, s, { w: 640, h: 360 }), 640, 360, null, sc);
    return Math.abs(Math.log2(b / a));
  });
  check('(a) same 3% beads at 320x180 and 640x360 agree within 0.15 steps (3 seeds)',
    Math.max(...resDiffs) < 0.15, `max diff ${Math.max(...resDiffs).toFixed(3)} steps (${resDiffs.map(v => v.toFixed(3)).join(', ')})`);

  // Brightness, contrast, hue (including isoluminant) and grain invariance across 4 seeds.
  let maxBright = 0, maxHue = 0, maxIso = 0, maxGrain = 0, maxBlocky = 0, maxMoveSd = 0;
  for (const s of SEEDS) {
    const baseImg = makeDiscs(55, 3, s);
    const base = formFrame(baseImg, W, H, null, sc);
    for (const [m, add] of [[0.4, 20], [0.5, 60], [1.0, 20]]) {
      const f = formFrame(shiftBright(baseImg, m, add), W, H, null, sc);
      maxBright = Math.max(maxBright, Math.abs(Math.log2(f / base)));
    }
    for (const deg of [90, 120, 210]) {
      const f = formFrame(rotateHue(baseImg, deg), W, H, null, sc);
      maxHue = Math.max(maxHue, Math.abs(Math.log2(f / base)));
    }
    const iso = formFrame(makeDiscs(55, 3, s, { fg: [210, 40, 40], bg: [40, 110, 40] }), W, H, null, sc);
    maxIso = Math.max(maxIso, Math.abs(Math.log2(iso / base)));
    const gr1 = formFrame(addGrain(baseImg, 25, s), W, H, null, sc);
    const gr2 = formFrame(addGrain(shiftBright(baseImg, 0.4, 20), 20, s + 10), W, H, null, sc);
    maxGrain = Math.max(maxGrain, Math.abs(Math.log2(gr1 / base)), Math.abs(Math.log2(gr2 / base)));
    const bl = formFrame(addBlockyGrain(baseImg, 20, s), W, H, null, sc);
    maxBlocky = Math.max(maxBlocky, Math.abs(Math.log2(bl / base)));

    const shifts = Array.from({ length: 12 }, (_, k) => Math.log2(formFrame(makeDiscs(55, 3, s, { shiftX: k * 9.3, shiftY: k * 4.7 }), W, H, null, sc)));
    const mu = shifts.reduce((a, b) => a + b, 0) / shifts.length;
    const sd = Math.sqrt(shifts.reduce((a, b) => a + (b - mu) ** 2, 0) / shifts.length);
    maxMoveSd = Math.max(maxMoveSd, sd);
  }
  check('(a) brightness and contrast changes do not move form (4 seeds)', maxBright < 0.05, `max ${maxBright.toFixed(4)} steps`);
  check('(a) hue rotation and isoluminant colour swaps do not move form (4 seeds)', maxHue < 0.05 && maxIso < 0.05, `hue max ${maxHue.toFixed(4)}, isoluminant max ${maxIso.toFixed(4)} steps`);
  check('(a) pixel grain and 2x2 blocky grain do not move form (4 seeds)', maxGrain < 0.08 && maxBlocky < 0.08, `grain max ${maxGrain.toFixed(4)}, blocky max ${maxBlocky.toFixed(4)} steps`);
  check('(a) moving beads stay steady from sample to sample (4 seeds)', maxMoveSd < 0.08, `max sd ${maxMoveSd.toFixed(4)} steps`);

  // Low contrast and grain-only frames return null, not a guess.
  const nulls = [
    formFrame(makeFrame(() => [0, 0, 0]), W, H, null, sc),
    formFrame(makeFrame(() => [128, 128, 128]), W, H, null, sc),
    formFrame(makeDiscs(40, 4, 1, { fg: [55, 50, 50], bg: [50, 50, 50] }), W, H, null, sc),
    ...SEEDS.map(s => formFrame(addGrain(makeFrame(() => [30, 30, 30]), 35, s), W, H, null, sc)),
    ...SEEDS.map(s => formFrame(addBlockyGrain(makeFrame(() => [30, 30, 30]), 20, s), W, H, null, sc)),
  ];
  check('(a) flat, low-contrast and grain-only frames return null (not a guess)', nulls.every(v => v === null), `got ${nulls.map(v => String(v)).join(', ')}`);
}

// ─── (b) made series (slowRead with form) ───────────────────────────────────
{
  const hues = deg => { const h = new Array(12).fill(0), p = (((deg % 360) + 360) % 360) / 30, i = Math.floor(p); h[i % 12] += 100 * (1 - (p - i)); h[(i + 1) % 12] += 100 * (p - i); return h; };
  const makeRows = (sec, rate, seed, f) => {
    const rnd = lcg(seed * 997 + 31);
    return Array.from({ length: Math.round(sec * rate) }, (_, k) => {
      const t = k / rate, o = { lum: 0.35, colour: 0.55, hue: 15, motion: 5 / rate, ...f(t) };
      const r = { t, lum: o.lum + 0.008 * gauss(rnd), colour: o.colour + 0.008 * gauss(rnd), hue12: hues(o.hue), motion: Math.max(0, o.motion * (1 + 0.1 * gauss(rnd))), cut: false };
      if ('form' in o) r.form = o.form == null ? null : Math.max(0.2, o.form * 2 ** (0.04 * gauss(rnd)));
      return r;
    });
  };
  const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));

  // Beads -> pool across 3 seeds: A B naming form ("the forms grow from about 3% to 14% of the width").
  const growRes = [1, 2, 3].map(seed => slowRead({ rows: makeRows(60, 4, seed, t => ({ form: 3 * (14 / 3) ** ramp(t, 28, 32) })), rate: 4 }));
  const growOk = growRes.every(s => s.form === 'A B' && near(s.chapters[1].from, 30, 1.5)
    && s.chapters[1].change.what.some(x => x.measure === 'form' && /the forms grow from about 3% to 14% of the width/.test(x.text)));
  check('(b) beads to pool at same light/colour/hue/speed: two chapters naming form (3 seeds)',
    growOk, growRes.map(s => `${s.form}@${s.chapters[1]?.from}s (${s.chapters[1]?.change.what.map(x => x.text).join('; ')})`).join(' | '));

  // Pool -> beads -> pool: A B A, naming shrink then grow.
  const aba = slowRead({ rows: makeRows(90, 4, 7, t => ({ form: t < 30 ? 14 : t < 60 ? 3 : 14 })), rate: 4 });
  check('(b) pool -> beads -> pool: A B A, naming shrink then grow',
    aba.form === 'A B A' && /the forms shrink from about 14% to 3% of the width/.test(aba.chapters[1].change.what[0].text)
      && /the forms grow from about 3% to 14% of the width/.test(aba.chapters[2].change.what[0].text),
    `${aba.form}: ${aba.chapters.slice(1).map(c => c.change.what[0].text).join(' | ')}`);

  // Steady growth of form -> drift of form, no cycle.
  const dr = slowRead({ rows: makeRows(60, 4, 9, t => ({ form: 2.5 * (16 / 2.5) ** (t / 60) })), rate: 4 });
  const fd = dr.drifts.find(d => d.measure === 'form' && d.from === 0 && d.to === 60);
  check('(b) steady form growth 2.5% -> 16%: drift of form, no cycle',
    fd && near(fd.start, 2.5, 0.4) && near(fd.end, 16, 2) && !dr.cycles.length && /form .*of the width/.test(dr.lines.join('\n')),
    fd ? `form ${fd.start} to ${fd.end} (fit ${fd.fit})` : 'no form drift');

  // Pulsing form every 10 s -> cycle of form at 10 s, one chapter.
  const cy = slowRead({ rows: makeRows(60, 4, 11, t => ({ form: 6 * 2 ** (0.9 * Math.sin((2 * Math.PI * t) / 10)) })), rate: 4 });
  check('(b) pulsing form every 10 s: cycle of form at 10 s, one chapter',
    cy.cycles.length === 1 && cy.cycles[0].measures[0].measure === 'form' && near(cy.cycles[0].period, 10, 0.4) && cy.form === 'A',
    cy.cycles.map(c => `${c.measures[0].measure} ${c.period} s (${c.measures[0].regularity})`).join('; ') || 'none');

  // Rows without form keep working unchanged; mostly-null form is omitted.
  const noForm = slowRead({ rows: makeRows(60, 4, 13, () => ({})), rate: 4 });
  const mostlyNull = slowRead({ rows: makeRows(60, 4, 13, t => ({ form: t < 20 ? 5 : null })), rate: 4 });
  check('(b) rows without form or mostly-null form omit form cleanly',
    !('form' in noForm.scales) && !('form' in noForm.chapters[0].look) && !('form' in mostlyNull.scales),
    `noForm keys: ${Object.keys(noForm.scales).join(',')}; mostlyNull keys: ${Object.keys(mostlyNull.scales).join(',')}`);

  // Weights control the form step size.
  const stepRows = makeRows(60, 4, 17, t => ({ form: t < 30 ? 4 : 10 }));
  const defR = slowRead({ rows: stepRows, rate: 4 });
  useWeights({ slow: { steps: { form: 5 } } });
  const tunedR = slowRead({ rows: stepRows, rate: 4 });
  useWeights(null);
  check('(b) slow.steps.form weight moves the chapter bar (4% -> 10%: A B at 1, A at 5)',
    defR.form === 'A B' && tunedR.form === 'A', `default ${defR.form}, tuned ${tunedR.form}`);
}

// ─── (c) end to end through watchVideo on ffmpeg clips ──────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchform-'));
try {
  const FPS = 4, SEC = 60;
  const encodeClip = async (file, sec, renderFrame) => {
    const p = spawn(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '3M', '-an', file], { stdio: ['pipe', 'ignore', 'inherit'] });
    const done = new Promise((res, rej) => p.on('close', c => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
    for (let f = 0; f < FPS * sec; f++) {
      const img = renderFrame(f, f / FPS);
      if (!p.stdin.write(img)) await new Promise(r => p.stdin.once('drain', r));
    }
    p.stdin.end();
    await done;
  };

  // Clip 1: 36 small soft-edged moving beads (radius 7.5 px, diameter ~4.7%)
  // merging smoothly over 28..32 s into 1 large soft-edged moving pool (radius
  // 45 px, diameter ~28%, same total area 36 * 7.5^2 = 45^2 -> ~18% of frame)
  // in the same colour, light and calm speed. Soft edges and steady motion
  // match real liquid footage so the footage check does not read crisp static
  // dots on flat black as a title card.
  const rnd = lcg(202612);
  const beads = [];
  for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 6; gx++) {
    beads.push([
      (gx + 0.5) * (W / 6) + (rnd() - 0.5) * 14,
      (gy + 0.5) * (H / 6) + (rnd() - 0.5) * 8,
    ]);
  }
  const FG = [230, 85, 25], BG = [16, 14, 18];
  const rBead = 7.5, rPool = 45;
  const clip1 = path.join(dir, 'beads-to-pool.webm');
  await encodeClip(clip1, SEC, (_, t) => {
    const u = Math.max(0, Math.min(1, (t - 28) / 4));
    // Smooth drift (~4 px/s for beads, ~18 px/s for pool so both halves keep
    // comparable pixel-change motion and neither reads as a static title card).
    const dx = 18 * Math.sin(t * 0.4), dy = 12 * Math.cos(t * 0.35);
    const px = Buffer.alloc(W * H * 3);
    const px0 = W / 2 + 28 * Math.sin(t * 0.55), py0 = H / 2 + 18 * Math.cos(t * 0.45);
    const rad = rBead * (1 - u) + rPool * u, edge = 2.5 + 4 * u, rOut = rad + edge;
    const centers = u >= 0.999 ? [[px0, py0]] : beads.map(([bx, by]) => [
      ((bx + dx) % W + W) % W * (1 - u) + px0 * u,
      ((by + dy) % H + H) % H * (1 - u) + py0 * u,
    ]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let best = 0;
      for (let i = 0; i < centers.length; i++) {
        let ex = Math.abs(x - centers[i][0]); if (u < 0.001 && ex > W / 2) ex = W - ex;
        let ey = Math.abs(y - centers[i][1]); if (u < 0.001 && ey > H / 2) ey = H - ey;
        if (ex < rOut && ey < rOut) {
          const d = Math.hypot(ex, ey);
          if (d < rOut) {
            const w = d <= rad - edge ? 1 : Math.max(0, (rOut - d) / (2 * edge));
            if (w > best) { best = w; if (best >= 1) break; }
          }
        }
      }
      const p = (y * W + x) * 3;
      px[p] = Math.round(BG[0] + best * (FG[0] - BG[0]));
      px[p + 1] = Math.round(BG[1] + best * (FG[1] - BG[1]));
      px[p + 2] = Math.round(BG[2] + best * (FG[2] - BG[2]));
    }
    return px;
  });

  const out1 = path.join(dir, 'out1');
  const r1 = await watchVideo(clip1, { out: out1, rate: 4, frames: 8, quiet: true, liquid: false, faces: false, text: false, cadence: false });
  const s1 = r1.slow;
  const fA = s1.chapters[0]?.look.form, fB = s1.chapters[1]?.look.form;
  const what1 = s1.chapters[1]?.change?.what ?? [];
  const sum1 = fs.readFileSync(path.join(out1, 'summary.md'), 'utf8');
  const dj1 = JSON.parse(fs.readFileSync(path.join(out1, 'design.json'), 'utf8'));
  const html1 = fs.readFileSync(path.join(out1, 'report.html'), 'utf8');
  check('(c) ffmpeg beads-to-pool clip: two chapters A B at ~30 s',
    s1.form === 'A B' && near(s1.chapters[1].from, 30, 2.5),
    `${s1.form}: ${s1.chapters.map(c => `${c.from}–${c.to} (form ${c.look.form}%)`).join(', ')}`);
  check('(c) chapter change names form growing, with no cut, and small beads to large pool',
    !s1.chapters[1].change.cut && what1.some(x => x.measure === 'form' && /the forms grow from about \d+% to \d+% of the width/.test(x.text)) && fA < 6.5 && fB > 15 && what1[0]?.measure === 'form',
    `form ${fA}% -> ${fB}%; what: ${what1.map(x => `${x.measure}(${x.steps}): ${x.text}`).join(' | ')}`);
  check('(c) summary.md, design.json and report.html carry form',
    /the forms grow from about \d+% to \d+% of the width/.test(sum1) && dj1.slow?.scales?.form?.range > 1.5 && /the forms grow from about/.test(html1),
    `design.json form range ${dj1.slow?.scales?.form?.range}`);

  // Clip 2: same 49 beads moving, brightening, shifting hue and with grain -> form stays flat.
  const clip2 = path.join(dir, 'beads-invariance.webm');
  const grnd = lcg(9991);
  await encodeClip(clip2, 36, (_, t) => {
    const dx = (t < 18 ? 6 : 16) * Math.sin(t / 3), dy = 5 * Math.cos(t / 4);
    const bright = 0.55 + 0.45 * (t / 36);
    const ang = (t * 6) * Math.PI / 180;
    const fg = [
      Math.round(bright * (140 + 95 * Math.cos(ang))),
      Math.round(bright * (140 + 95 * Math.cos(ang - 2.094))),
      Math.round(bright * (140 + 95 * Math.cos(ang + 2.094))),
    ];
    const bg = [Math.round(14 * bright), Math.round(14 * bright), Math.round(16 * bright)];
    const grainAmp = t >= 18 ? 16 : 0;
    const px = Buffer.alloc(W * H * 3);
    const rad2 = rBead * rBead;
    const centers = beads.map(([bx, by]) => [((bx + dx) % W + W) % W, ((by + dy) % H + H) % H]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let hit = false;
      for (let i = 0; i < centers.length; i++) {
        let ex = Math.abs(x - centers[i][0]); if (ex > W / 2) ex = W - ex;
        let ey = Math.abs(y - centers[i][1]); if (ey > H / 2) ey = H - ey;
        if (ex * ex + ey * ey <= rad2) { hit = true; break; }
      }
      const c = hit ? fg : bg, p = (y * W + x) * 3;
      const g = grainAmp ? grainAmp * (grnd() * 2 - 1) : 0;
      px[p] = Math.max(0, Math.min(255, Math.round(c[0] + g)));
      px[p + 1] = Math.max(0, Math.min(255, Math.round(c[1] + g)));
      px[p + 2] = Math.max(0, Math.min(255, Math.round(c[2] + g)));
    }
    return px;
  });
  const out2 = path.join(dir, 'out2');
  const r2 = await watchVideo(clip2, { out: out2, rate: 4, frames: 6, quiet: true, liquid: false, faces: false, text: false, cadence: false, report: false });
  const formRange2 = r2.slow?.scales?.form?.range ?? 0;
  const formVals2 = r2.rows.map(r => r.form).filter(Number.isFinite);
  check('(c) ffmpeg beads with brightening, hue rotation, speed change and grain: form does not move (range < 0.35 steps)',
    formVals2.length > 100 && formRange2 < 0.35,
    `form range ${formRange2} steps (${Math.min(...formVals2).toFixed(2)}% to ${Math.max(...formVals2).toFixed(2)}%)`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
