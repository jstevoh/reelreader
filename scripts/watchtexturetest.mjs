/**
 * Known answers for the texture read (scripts/watchtexture.mjs, PLAN R-315).
 *
 *   (a) pictures made here: a soft ramp is smooth; combed stripes are lines;
 *       speckle that stays is grain; the same speckle new in every frame is
 *       noise and leaves the picture smooth; speckle carried 3 pixels to the next frame
 *       is still texture; fine speckle reads finer than coarse; the dark half
 *       of a picture is left out.
 *   (b) end to end on made clips: speckle that drifts is texture, grain more than
 *       lines, in summary.md, design.json and the report; a soft clip is
 *       mostly smooth; turned off, no line.
 *   (c) the reads a duel sets side by side carry it, with the kinds of movement
 *       and the blink (R-316).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { clipReads } from './watchbatch.mjs';
import { textureFrame, textureOf } from './watchtexture.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
// A value for a cell of a lattice, the same every time it is asked: speckle that can be moved.
const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = t => t * t * (3 - 2 * t);
const speck = (x, y, size, s = 1) => { const a = Math.floor(x / size), b = Math.floor(y / size), u = smooth(x / size - a), v = smooth(y / size - b); return (hash(a, b, s) * (1 - u) + hash(a + 1, b, s) * u) * (1 - v) + (hash(a, b + 1, s) * (1 - u) + hash(a + 1, b + 1, s) * u) * v - 0.5; };
const W = 640, H = 360;
const pic = f => { const b = Buffer.alloc(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[y * W + x] = Math.max(0, Math.min(255, Math.round(f(x, y)))); return b; };
const read = (f, g = f) => textureOf([textureFrame(pic(f), pic(g), W, H)]);
const say = r => (r ? `cover ${r.cover.toFixed(2)}, lines ${r.lines.toFixed(2)}, grain ${r.grain.toFixed(2)}, fine ${r.fine?.toFixed(2) ?? '–'}, held ${r.held.toFixed(2)}` : 'null');

// ─── (a) pictures ───
const soft = (x, y) => 120 + 50 * Math.sin(x / 90) * Math.cos(y / 80), dots = (size, dx = 0, s = 1) => (x, y) => 120 + 70 * speck(x - dx, y, size, s);
{
  const a = read(soft); check('(a) a soft ramp is smooth', a.cover < 0.02, say(a));
  const b = read((x, y) => 120 + 30 * Math.sin((x + y * 0.4) / 2)); check('(a) combed stripes are lines', b.lines > 0.95, say(b));
  const c = read(dots(5)); check('(a) speckle that stays is grain', c.grain > 0.8, say(c));
  const d = read(dots(5), dots(5, 0, 2)); check('(a) speckle new in every frame is noise', d.cover < 0.25 && d.held < 0.1, say(d));
  const e = read(dots(5), dots(5, 3)); check('(a) carried 3 pixels on, it is texture', e.grain > 0.8 && e.held > 0.8, say(e));
  const f = read(dots(16)); check('(a) fine speckle reads finer than coarse', c.fine > 2 * f.fine, `${c.fine.toFixed(2)} against ${f.fine.toFixed(2)}`);
  const g = read((x, y) => (x < W / 2 ? 10 : dots(5)(x, y))); check('(a) the dark half is left out', g.cover > 0.8, say(g));
  check('(a) a black picture says nothing', read(() => 4) === null);
}

// ─── (b) end to end ───
const FPS = 24, ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'texture-'));
const clip = (name, f) => new Promise((ok, no) => {
  const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', file]);
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { for (let i = 0; i < 4 * FPS; i++) if (!p.stdin.write(pic(f(i / FPS)))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
const watch = async (file, more = {}) => { const out = `${file}-out${Object.keys(more).length}`, r = await watchVideo(file, { out, quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false, ...more }); const text = n => fs.readFileSync(path.join(out, n), 'utf8'); return { r, line: text('summary.md').split('\n').find(l => /^- texture:/.test(l)) ?? 'no line', design: JSON.parse(text('design.json')), report: text('report.html') }; };
try {
  const [a, b] = await Promise.all([clip('speckle.mp4', t => dots(5, 40 * t)), clip('soft.mp4', t => (x, y) => soft(x + 40 * t, y))]);
  const A = await watch(a), B = await watch(b), C = await watch(b, { texture: false });
  check('(b) drifting speckle: texture, grain more than lines', /grain, beads and spots more than lines/.test(A.line) && A.design.texture?.cover > 0.7 && /beads and spots more than lines/.test(A.report), A.line);
  check('(b) a soft clip is mostly smooth', /mostly smooth/.test(B.line) && B.design.texture?.cover < 0.1, B.line);
  check('(b) turned off, no line', C.line === 'no line' && C.design.texture === null);
  const q = clipReads(A.r); check('(c) a duel\'s reads carry it', q.textured === A.r.texture.cover && q.grain > 0.5 && q.fineness > 0 && q.blinking === 0 && 'movementKinds' in q && 'colourfulness' in q, `textured ${q.textured?.toFixed(2)}, grain ${q.grain?.toFixed(2)}, fineness ${q.fineness?.toFixed(2)}, blinking ${q.blinking}`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} of ${total} FAILED` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
