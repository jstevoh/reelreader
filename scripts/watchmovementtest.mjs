/**
 * Known answers for the movement read (scripts/watchmovement.mjs, PLAN R-300).
 *
 *   (a) on vector fields made here: a turning patch in a still plate is all
 *       swirl, a shear half, a stretch none, grain a quarter; a slide is one
 *       way, a source all ways; a field held is steady and one replaced is not.
 *       A slide of the whole frame is the camera's and what moves against it
 *       the liquid's; a current across a third of the frame is not a camera.
 *       A lookalike's wrong vector is dropped and a true vortex is not.
 *   (b) on pictures made here: a patch of new colour is one arrival, at its
 *       time and about its size; the same patch only travelling, a lamp
 *       pumping, and a colour come back inside the memory are none; a cut's
 *       new scene is counted with the cuts.
 *   (c) end to end on made clips: a pan over blobs that hold still reads as a
 *       glide and the blobs moving alone as their own; a dye that opens half
 *       way through arrives then; summary.md, design.json and the report say so.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { arrivals, believable, movementAcc, movementFrame, movementRead, movementWeights, splitField, swirlShare } from './watchmovement.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
let seed = 20261222;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());

// ─── (a) fields ─────────────────────────────────────────────────────────────
// The blocks of a 320 by 180 picture, as physicsSummary gives them: 18 by 9, 5% of the width apart.
const W = 320, H = 180, STEP = 5, G = { blocks: 18 * 9, aspect: H / W, step: STEP };
const field = f => { const out = []; for (let j = 1; j < 10; j++) for (let i = 1; i < 19; i++) { const x = (i + 0.5) * STEP, y = (j + 0.5) * STEP, [u, w] = f(x - 50, y - 28.125); out.push({ x, y, u, w }); } return out; };
const f2 = x => (x == null ? '–' : x.toFixed(2));
{
  const sw = f => swirlShare(field(f), STEP).share;
  check('(a) swirl: a turn 1, a shear 0.5, a stretch 0, a spread 0', near(sw((x, y) => [-y, x]), 1, 1e-6) && near(sw((x, y) => [y, 0]), 0.5, 1e-6) && near(sw((x, y) => [x, -y]), 0, 1e-6) && near(sw((x, y) => [x, y]), 0, 1e-6));
  const grain = Array.from({ length: 40 }, () => sw(() => [gauss(), gauss()])).reduce((a, b) => a + b) / 40;
  check('(a) grain alone reads a quarter, the floor the line names', near(grain, 0.25, 0.03), f2(grain));

  const slide = splitField(field(() => [6, 0]), G);
  check('(a) the whole frame sliding is the camera\'s, the liquid still', near(slide.glide, 6, 0.1) && slide.speed < 0.1 && slide.alive === 0, `glide ${f2(slide.glide)}, own ${f2(slide.speed)}`);
  const both = splitField(field((x, y) => (Math.hypot(x - 15, y) < 13 ? [6 - y * 0.4, (x - 15) * 0.4] : [6, 0])), G);
  check('(a) a vortex under a slide: both, each its own', near(both.glide, 6, 0.6) && both.alive > 0.05 && both.alive < 0.25, `glide ${f2(both.glide)}, alive ${f2(both.alive)}`);
  const river = splitField(field((x, y) => (Math.abs(y) < 8 ? [5, 0] : [0.05 * gauss(), 0.05 * gauss()])), G);
  check('(a) a current across a third of a still frame is the liquid\'s', river.glide === 0 && river.oneWay > 0.9 && near(river.alive, 1 / 3, 0.12), `glide ${f2(river.glide)}, one way ${f2(river.oneWay)}, alive ${f2(river.alive)}`);
  const source = splitField(field((x, y) => { const r = Math.hypot(x, y); return r < 20 ? [x * 0.3, y * 0.3] : [0, 0]; }), G);
  check('(a) a pour spreading goes all ways', source.oneWay < 0.2, f2(source.oneWay));

  const vortex = field((x, y) => { const r = Math.hypot(x, y), v = r < 8 ? 0.6 : 0.6 * (8 / Math.max(r, 1)) ** 2; return [-y * v, x * v]; }), kept = believable(vortex, STEP).length;
  check('(a) a true vortex keeps its vectors', kept >= 0.85 * vortex.length, `${kept} of ${vortex.length}`);
  const bad = vortex.map((v, i) => (i % 17 === 3 ? { ...v, u: 60, w: -50 } : v)), left = believable(bad, STEP);
  check('(a) lookalikes 78% a second off are dropped', !left.some(v => v.u === 60) && left.length > 0.7 * bad.length, `${left.length} of ${bad.length} left`);
  const boil = believable(field(() => [40 * gauss(), 40 * gauss()]), STEP).length;
  const loud = splitField(field(() => [40 * gauss(), 40 * gauss()]), G);
  check('(a) matches at random are not believed, nor read as a camera', loud.glide === 0 && boil < 0.1 * vortex.length, `${boil} of ${vortex.length} left`);

  const run = make => { const acc = movementAcc(); for (let k = 0; k < 60; k += 2) acc.fields.push({ k, vs: make(k / 10) }); return movementRead(acc, { rate: 10, W, H }); };
  const stand = run(() => vortex), turnabout = run(t => field((x, y) => (Math.floor(t / 2) % 2 ? [y * 0.2, -x * 0.1] : [-y * 0.2, x * 0.1])));
  check('(a) a standing vortex is like itself 2 s on, one that turns about is its opposite', near(stand.liquid.steady, 1, 0.01) && turnabout.liquid.steady < -0.9, `${f2(stand.liquid.steady)}, ${f2(turnabout.liquid.steady)}`);
  const surge = run(t => vortex.map(v => { const g = t % 6 < 3 ? 1 : 4; return { ...v, u: v.u * g, w: v.w * g }; }));
  check('(a) speed four times over is two doublings of breath, an even one none', surge.liquid.breath > 1.2 && surge.liquid.breath <= 2 && stand.liquid.breath < 0.05, `${f2(surge.liquid.breath)}, ${f2(stand.liquid.breath)}`);
}

// ─── (b) arrivals ───────────────────────────────────────────────────────────
const RATE = 4;
// A blue plate with a violet disc on it; `more(t)` gives further discs [x, y, r, colour] and `gain` the lamp.
const scene = (sec, { more = () => [], gain = () => 1, base = () => [30, 60, 150], cut = [] } = {}) => {
  const acc = movementAcc(), n = sec * RATE;
  for (let k = 0; k < n; k++) {
    const t = k / RATE, img = Buffer.alloc(W * H * 3), discs = [[90, 90, 34, [120, 50, 160]], ...more(t)], g = gain(t), b = base(t);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let c = b; for (const d of discs) if ((x - d[0]) ** 2 + (y - d[1]) ** 2 < d[2] ** 2) c = d[3];
      const p = (y * W + x) * 3; for (let i = 0; i < 3; i++) img[p + i] = Math.min(255, c[i] * g);
    }
    movementFrame(img, W, H, acc);
  }
  return arrivals(acc.grids, { rate: RATE, cut: Array.from({ length: n }, (_, k) => cut.includes(k / RATE)) });
};
const ORANGE = [240, 140, 30], say = a => a.events.map(e => `${e.at} s ${(100 * e.size).toFixed(0)}%${e.cut ? ' cut' : ''}`).join(', ') || 'none';
{
  const calm = scene(24);
  check('(b) nothing new: none, and the wait is the whole of what was looked at', !calm.events.length && calm.fresh === 0 && near(calm.longestWait, calm.looked, 0.01), say(calm));
  const one = scene(24, { more: t => (t >= 14 ? [[230, 90, 40, ORANGE]] : []) });
  check('(b) an orange disc at 14 s, 8.7% of the frame: one arrival then, about that size', one.events.length === 1 && near(one.events[0].at, 14, 0.6) && near(one.events[0].size, 0.087, 0.045) && !one.events[0].cut, say(one));
  const moved = scene(24, { more: t => [[60 + 8 * t, 130, 30, ORANGE]] });
  check('(b) a disc crossing the frame at 2.5% a second: none', !moved.events.length, say(moved));
  const lamp = scene(24, { gain: t => 0.8 + 0.25 * Math.sin(t * 1.3) });
  check('(b) a lamp pumping by a third either way: none', !lamp.events.length, say(lamp));
  const back = scene(30, { more: t => (t % 6 < 3 ? [[230, 90, 40, ORANGE]] : []) });
  check('(b) a disc that comes and goes every 6 s is not news each time', !back.events.length, say(back));
  const cuts = scene(24, { base: t => (t >= 15 ? [200, 170, 60] : [30, 60, 150]), cut: [15] });
  check('(b) a new scene at a cut is counted with the cuts', cuts.events.length === 1 && cuts.events[0].cut && cuts.withCuts === 1 && cuts.perMin === 0 && cuts.freshUncut < 0.01, `${say(cuts)}; uncut ${f2(cuts.freshUncut)}`);
  check('(b) six seconds: too short to say', scene(6) === null);
}

// ─── (c) end to end ─────────────────────────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'movement-'));
const FPS = 10;
// Soft blobs on a wide plate. `pan` moves the window over them, `drift` the blobs themselves, each their own way.
const blobs = Array.from({ length: 60 }, () => ({ x: rnd() * 700 - 60, y: rnd() * 200 - 10, r: 9 + rnd() * 12, a: rnd() * 6.283, c: [60 + rnd() * 60, 50 + rnd() * 80, 120 + rnd() * 100] }));
const film = async (name, sec, { pan = 0, drift = 0, dye = 0 }) => {
  const file = path.join(dir, `${name}.webm`);
  const p = spawn(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '4M', '-an', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = new Promise((res, rej) => p.on('close', c => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
  for (let f = 0; f < sec * FPS; f++) {
    const t = f / FPS, acc = new Float32Array(W * H * 3).fill(25), R = dye && t > dye ? Math.min(45, (t - dye) * 30) : 0;
    for (const b of blobs) {
      const X = b.x - pan * t + drift * t * Math.cos(b.a), Y = b.y + drift * t * Math.sin(b.a), q = Math.ceil(3 * b.r);
      for (let y = Math.max(0, Math.floor(Y - q)); y < Math.min(H, Y + q); y++) for (let x = Math.max(0, Math.floor(X - q)); x < Math.min(W, X + q); x++) {
        const w = Math.exp(-((x - X) ** 2 + (y - Y) ** 2) / (2 * b.r * b.r)), i = (y * W + x) * 3;
        acc[i] += w * b.c[0]; acc[i + 1] += w * b.c[1]; acc[i + 2] += w * b.c[2];
      }
    }
    const img = Buffer.alloc(W * H * 3);
    for (let i = 0; i < img.length; i++) img[i] = Math.min(255, acc[i]);
    if (R) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - 200) ** 2 + (y - 80) ** 2 < R * R) { const i = (y * W + x) * 3; img[i] = 245; img[i + 1] = 190; img[i + 2] = 20; }
    if (!p.stdin.write(img)) await new Promise(r => p.stdin.once('drain', r));
  }
  p.stdin.end(); await done;
  const out = path.join(dir, name);
  return { r: await watchVideo(file, { out, rate: FPS, frames: 12, quiet: true, liquid: true }), out };
};
{
  const { r: a } = await film('pan', 14, { pan: 16 });
  check('(c) a pan of 5% of the width a second over a still plate: a glide of 5, the liquid nearly still', a.movement.camera.glideShare > 0.9 && near(a.movement.camera.glide, 5, 0.3) && a.movement.liquid.speed < 0.5, `${f2(a.movement.camera.glideShare)} at ${f2(a.movement.camera.glide)}, own ${f2(a.movement.liquid.speed)}`);
  const { r: b, out } = await film('dye', 20, { drift: 8, dye: 12 });
  const m = b.movement;
  check('(c) blobs drifting each its own way at 2.5% a second: the liquid\'s, no glide, all ways', m.camera.glideShare < 0.1 && near(m.liquid.speed, 2.5, 0.8) && m.liquid.oneWay < 0.6, `glide ${f2(m.camera.glideShare)}, own ${f2(m.liquid.speed)}, one way ${f2(m.liquid.oneWay)}`);
  const own = m.arrivals.events.filter(e => !e.cut);
  check('(c) yellow dye opening at 12 s: one arrival there', own.length === 1 && own[0].at >= 12 && own[0].at <= 14.6 && near(own[0].size, 0.11, 0.05), own.map(e => `${e.at} s ${f2(e.size)}`).join(', '));
  const txt = f => fs.readFileSync(path.join(out, f), 'utf8'), dj = JSON.parse(txt('design.json')).movement;
  check('(c) summary.md has the four lines', [/- movement of the liquid: /, /- how it flows: /, /- camera or liquid: /, /- something new: 1?\d\.\d times a minute/].every(x => x.test(txt('summary.md'))), txt('summary.md').split('\n').filter(l => /^- (movement of|how it|camera or|something new)/.test(l)).join(' | '));
  check('(c) design.json carries it without its lines or series', dj?.liquid && dj.arrivals.events.length >= 1 && !('lines' in dj) && !('series' in dj) && !('share' in dj.arrivals), dj && Object.keys(dj).join(', '));
  check('(c) the report has the section and where it comes from', /<section id="movement"/.test(txt('report.html')) && /less the vectors their neighbours contradict/.test(txt('report.html')));
}
check('the weights are the ones documented', movementWeights.defaults.arrive.differ === 0.1);
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
