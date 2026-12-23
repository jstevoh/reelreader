/**
 * Known answers for the waves read (scripts/watchwaves.mjs, PLAN R-317).
 *
 *   (a) one place's velocity over time: a steady stream has no swell, with
 *       the match's own wander on it too; a speed that halves and doubles every two
 *       seconds swells by about two doublings; a rock to and fro turns back;
 *       a slow drift from 3 to 9 is still a steady flow; too short, too still or seldom
 *       followed says nothing.
 *   (b) vectors that agree are averaged and a stray one is dropped; a place
 *       whose vectors go every way says nothing.
 *   (c) end to end on made clips: dots that stream at one speed read steady,
 *       and dots pushed by a wave that crosses the frame, so that its whole speed hardly
 *       changes, read as speeding up and slowing down; summary.md, design.json
 *       and the report say so.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { placeFlow, placeWave, wavesWeights } from './watchwaves.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
let seed = 20261222;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const TAU = 2 * Math.PI, FPS = 12, line = f => Array.from({ length: 8 * FPS }, (_, i) => f(i / FPS));
const say = r => (r ? `swell ${r.swell.toFixed(2)}, turnback ${r.turnback.toFixed(2)}, speed ${r.speed.toFixed(1)}` : 'null');

// ─── (a) one place ───
{
  const a = placeWave(line(() => [5, 1]), FPS); check('(a) a steady stream has no swell', a.swell < 0.05 && a.turnback < 0.01, say(a));
  const b = placeWave(line(() => [2 + 0.25 * gauss(), 0.25 * gauss()]), FPS); check('(a) nor with the match\'s wander on a slow one', b.swell < 0.6, say(b));
  const c = placeWave(line(t => [6 * 2 ** Math.sin(TAU * t / 2), 0]), FPS); check('(a) a speed that halves and doubles swells by near two', c.swell > 1.5 && c.swell < 2.1 && c.turnback < 0.01, say(c));
  const d = placeWave(line(t => [6 * Math.sin(TAU * t / 2), 0]), FPS); check('(a) a rock to and fro turns back', d.turnback > 0.9, say(d));
  const e = placeWave(line(t => [3 + 0.75 * t, 0]), FPS); check('(a) a slow drift from 3 to 9 still reads as a steady flow', e.swell < wavesWeights().words.swell[0], say(e));
  check('(a) too short, too still, seldom followed: nothing', placeWave(line(() => [5, 0]).slice(0, 20), FPS) === null && placeWave(line(() => [0.3, 0]), FPS) === null && placeWave(line(t => (t % 1 < 0.4 ? [5, 0] : null)), FPS) === null);
}

// ─── (b) vectors ───
{
  const q = Array.from({ length: 12 }, () => [5 + 0.2 * gauss(), 0.2 * gauss()]), a = placeFlow([...q, [-40, 30]]);
  check('(b) a stray vector is dropped', Math.abs(a[0] - 5) < 0.3 && Math.abs(a[1]) < 0.3, a.map(v => v.toFixed(2)).join(', '));
  check('(b) vectors every way say nothing', placeFlow(Array.from({ length: 12 }, () => [8 * gauss(), 8 * gauss()])) === null && placeFlow(q.slice(0, 4)) === null);
}

// ─── (c) end to end ───
const W = 480, H = 270, VF = 24, ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waves-'));
const dots = Array.from({ length: 900 }, () => ({ x: rnd() * W, y: rnd() * H, r: 2 + rnd() * 4, c: 60 + rnd() * 180 }));
// Each dot streams at 30 pixels a second; the wave's push is a displacement, so its speed runs from 6 to 54.
const place = (d, t, wave) => { const x = d.x + 30 * t + (wave ? (24 * 2 / TAU) * Math.sin(TAU * (t / 2 - d.x / W)) : 0); return ((x % W) + W) % W; };
function draw(t, wave) {
  const b = Buffer.alloc(W * H, 30);
  for (const d of dots) {
    const x = place(d, t, wave), y = d.y;
    for (let j = Math.max(0, Math.floor(y - d.r - 1)); j <= Math.min(H - 1, y + d.r + 1); j++) for (let i = Math.max(0, Math.floor(x - d.r - 1)); i <= Math.min(W - 1, x + d.r + 1); i++) { const m = Math.min(1, Math.max(0, d.r + 0.5 - Math.hypot(i - x, j - y))); b[j * W + i] = Math.round(b[j * W + i] * (1 - m) + d.c * m); }
  }
  return b;
}
const clip = (name, wave) => new Promise((ok, no) => {
  const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(VF), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', file]);
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { for (let i = 0; i < 8 * VF; i++) if (!p.stdin.write(draw(i / VF, wave))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
const read = async (f, more = {}) => { const out = `${f}-out${Object.keys(more).length}`; await watchVideo(f, { out, quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false, blink: false, texture: false, waves: true, ...more }); const text = n => fs.readFileSync(path.join(out, n), 'utf8'); return { w: JSON.parse(text('design.json')).waves, line: text('summary.md').split('\n').find(l => /^- waves:/.test(l)) ?? 'no line', report: text('report.html') }; };
try {
  const [one, two] = await Promise.all([clip('stream.mp4', false), clip('wave.mp4', true)]);
  const A = await read(one), B = await read(two), C = await read(one, { waves: false });
  check('(c) a stream is steady', A.w?.swell < 0.4 && /a steady flow/.test(A.line), A.line);
  check('(c) a wave that crosses it speeds up and slows down', B.w?.swell > 1.1 && /speeds up and slows down|strong waves/.test(B.line) && /waves: (it speeds|strong)/.test(B.report), B.line);
  check('(c) turned off, no line', C.line === 'no line' && C.w === null);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} of ${total} FAILED` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
