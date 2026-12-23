/**
 * Known answers for the kinds of movement read (scripts/watchkinds.mjs, PLAN R-314).
 *
 *   (a) one region of each kind: a slide, a turn, a spread, a stretch and a
 *       jumble each put their energy in their own part, and the parts add up.
 *   (b) whole fields: a slide is one kind; half sliding and half turning is
 *       two; two halves sliding against each other are one kind that heads
 *       different ways; a still plate with match wander on it is one kind,
 *       still; a slow slide with the same wander is not breaking up.
 *   (c) end to end: dots that slide on the left and turn on the right read as
 *       more kinds than dots that all slide (a glide, given to the camera), in summary.md and design.json.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { KINDS, kindsLine, kindsOf, kindsRead, regionParts } from './watchkinds.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
let seed = 20261222;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());

// ─── (a) one region ───
const STEP = 5, block = f => { const q = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const [u, w] = f(i * STEP, j * STEP); q.push({ x: 50 + i * STEP, y: 30 + j * STEP, u, w }); } return q; };
const made = [['sliding', () => [3, 1]], ['turning', (x, y) => [-0.3 * y, 0.3 * x]], ['spreading', (x, y) => [0.3 * x, 0.3 * y]], ['stretching', (x, y) => [0.3 * x, -0.3 * y]], ['breaking up', () => [3 * gauss(), 3 * gauss()]]];
for (const [name, f] of made) {
  const r = regionParts(block(f)), sum = r.parts.reduce((a, b) => a + b), k = KINDS.indexOf(name), e = block(f);
  check(`(a) ${name}`, r.parts[k] / sum > (name === 'breaking up' ? 0.6 : 0.999), `${(100 * r.parts[k] / sum).toFixed(0)}% of its energy`);
  if (name === 'turning') { const all = e.reduce((p, v) => p + v.u ** 2 + v.w ** 2, 0) / e.length; check('(a) the parts add up to all of the motion', Math.abs(sum - all) < 1e-6 * all, `${sum.toFixed(4)} of ${all.toFixed(4)}`); }
}

// ─── (b) whole fields ───
const field = f => { const own = []; for (let i = 0; i < 18; i++) for (let j = 0; j < 9; j++) { const x = (i - 8.5) * STEP, y = (j - 4) * STEP, [u, w] = f(x, y); own.push({ x, y, u, w }); } return own; };
const swirl = (x, y, cx) => [-0.35 * y, 0.35 * (x - cx)];
const say = k => `${k.kinds.toFixed(2)} kinds, slide ${k.slide?.toFixed(2)}, ways ${k.ways?.toFixed(2)}, ${KINDS.map((n, i) => `${n} ${k.shares[i].toFixed(2)}`).filter(s => !/ 0\.00$/.test(s)).join(' ')}`;
{
  const a = kindsOf(field(() => [4, 0]), STEP); check('(b) one slide is one kind, all of it sliding, one way', a.kinds < 1.01 && a.slide > 0.99 && a.ways < 0.01, say(a));
  const b = kindsOf(field((x, y) => (x < 0 ? [4, 0] : swirl(x, y, 22))), STEP); check('(b) half sliding, half turning is about two', b.kinds > 1.6 && b.shares[1] > 0.25 && b.slide < 0.9, say(b));
  const c = kindsOf(field(x => (x < 0 ? [4, 0] : [-4, 0])), STEP); check('(b) two halves against each other head different ways', c.ways > 0.7, say(c));
  const d = kindsOf(field(() => [0.24 * gauss(), 0.24 * gauss()]), STEP); check('(b) a still plate with match wander is still', d.shares[5] > 0.95 && d.kinds < 1.2, say(d));
  const e = kindsOf(field(() => [0.8 + 0.24 * gauss(), 0.24 * gauss()]), STEP); check('(b) a slow slide with match wander is a slide', e.shares[0] > 0.9 && e.slide > 0.85, say(e));
  check('(b) too few vectors say nothing', kindsOf(field(() => [1, 0]).slice(0, 20), STEP) === null && kindsRead([], STEP) === null && kindsLine(null) === null);
}

// ─── (c) end to end ───
const W = 480, H = 270, FPS = 30, ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kinds-'));
const dots = Array.from({ length: 700 }, () => ({ x: rnd() * W, y: rnd() * H, r: 2 + rnd() * 4, c: 60 + rnd() * 180 }));
function draw(t, two) {
  const b = Buffer.alloc(W * H, 30);
  for (const d of dots) {
    let x = d.x, y = d.y;
    if (two && d.x > W / 2) { const cx = W * 0.75, cy = H / 2, a = 0.35 * t, p = d.x - cx, q = d.y - cy; x = cx + p * Math.cos(a) - q * Math.sin(a); y = cy + p * Math.sin(a) + q * Math.cos(a); if (x < W / 2) continue; }
    else { const w = two ? W / 2 : W; x = (d.x + 14 * t) % w; }
    for (let j = Math.max(0, Math.floor(y - d.r - 1)); j <= Math.min(H - 1, y + d.r + 1); j++) for (let i = Math.max(0, Math.floor(x - d.r - 1)); i <= Math.min(W - 1, x + d.r + 1); i++) { const m = Math.min(1, Math.max(0, d.r + 0.5 - Math.hypot(i - x, j - y))); b[j * W + i] = Math.round(b[j * W + i] * (1 - m) + d.c * m); }
  }
  return b;
}
const clip = (name, two) => new Promise((ok, no) => {
  const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', file]);
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { for (let i = 0; i < 6 * FPS; i++) if (!p.stdin.write(draw(i / FPS, two))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
try {
  const [one, two] = await Promise.all([clip('one.mp4', false), clip('two.mp4', true)]);
  const read = async f => { const out = `${f}-out`; await watchVideo(f, { out, quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false, blink: false, report: false, liquid: true }); return { k: JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8')).movement?.kinds, line: fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('\n').find(l => /kinds of movement at once/.test(l)) ?? 'no line' }; };
  const A = await read(one), B = await read(two);
  check('(c) all sliding: the glide is the camera\'s, and what is left is one kind', A.k?.kinds < 1.25 && /one, the same all over/.test(A.line), A.line);
  check('(c) sliding and turning: more kinds, less sliding', B.k?.kinds > A.k?.kinds + 0.4 && B.k.slide < 0.85 && B.k.shares.turning > 0.2 && B.k.shares.sliding > 0.3, B.line);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} of ${total} FAILED` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
