/**
 * Known answers for the blinking detail read (scripts/watchblink.mjs, PLAN R-312).
 *
 *   (a) on lines made here: a tone's rate, depth and share; noise and a slow
 *       drift have none.
 *   (b) on pictures made here, moving rings on a soft ground: rims that darken
 *       and fade twice a second in step are found, at 2.0 a second; the same
 *       rings only moving, rims that each keep their own time, a swell of one
 *       in two seconds, and small bright spots (found, as bright) are told apart; a lamp
 *       that pumps the whole picture leaves its detail where it was.
 *   (c) windows stay inside shots and go to the longest; the verdict wants half
 *       of them at one rate.
 *   (d) end to end on made clips: summary.md, design.json and the report say so;
 *       rings that only move say none, an encoder's B frames (7.5 a second) and
 *       key frames (2 a second, pressed hard) included, and --no-blink's option skips it.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { blinkFrame, blinkLines, blinkVerdict, blinkWeights, blinkWindow, blinkWindows, tone } from './watchblink.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
let seed = 20261222;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const o = blinkWeights(), FPS = 30, TAU = 2 * Math.PI;

// ─── (a) lines ───
{
  const t = Array.from({ length: 240 }, (_, i) => 0.05 * Math.sin(TAU * 2 * i / FPS) + 0.3 * i / 240);
  const r = tone(t, FPS);
  check('(a) a tone of 2 a second, 10.5% peak to trough, on a drift', near(r.hz, 2, 0.06) && near(r.depth, 10.5, 1) && r.regular > 0.9, `${r.hz.toFixed(2)} Hz, ${r.depth.toFixed(1)}%, ${r.regular.toFixed(2)}`);
  let hits = 0; for (let k = 0; k < 40; k++) if (tone(Array.from({ length: 240 }, () => 0.1 * (rnd() - 0.5)), FPS).regular >= o.regular) hits++;
  check('(a) noise is not regular', hits === 0, `${hits} of 40`);
}

// ─── (b) pictures ───
const W = 240, H = 136;
const rings = Array.from({ length: 26 }, () => ({ x: rnd() * W, y: rnd() * H, r: 7 + rnd() * 9, u: (rnd() - 0.5) * 9, w: (rnd() - 0.5) * 9, p: rnd() * TAU }));
/** One frame: soft ground, rings `rim(t, ring)` darker than it, light times `lamp(t)`. */
function draw(t, { rim = () => 60, lamp = () => 1, spots = null }, buf = Buffer.alloc(W * H)) {
  const f = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = 130 + 40 * Math.sin(x / 31 + t * 0.2) * Math.cos(y / 27 - t * 0.15);
  for (const c of rings) {
    const cx = ((c.x + c.u * t) % W + W) % W, cy = ((c.y + c.w * t) % H + H) % H, dark = spots ? -spots(t, c) : rim(t, c), R = spots ? 0 : c.r;
    for (let y = Math.max(0, Math.floor(cy - R - 2)); y <= Math.min(H - 1, cy + R + 2); y++) for (let x = Math.max(0, Math.floor(cx - R - 2)); x <= Math.min(W - 1, cx + R + 2); x++) {
      const d = Math.abs(Math.hypot(x - cx, y - cy) - R); if (d < 1.5) f[y * W + x] -= dark * (1 - d / 1.5);
    }
  }
  const L = lamp(t); for (let i = 0; i < f.length; i++) buf[i] = Math.max(0, Math.min(255, Math.round(f[i] * L + (rnd() - 0.5) * 3)));
  return buf;
}
const made = opt => blinkWindow(Array.from({ length: 240 }, (_, i) => blinkFrame(draw(i / FPS, opt), W, H, o)), FPS, o);
const say = r => `${r.which} ${r.hz.toFixed(2)} Hz, regular ${r.regular.toFixed(2)}, depth ${r.depth.toFixed(1)}%, together ${r.together.toFixed(2)}, lamp ${r.lamp.toFixed(1)}%`;
const step = (hz, mid = 60, amp = 20) => t => mid + amp * Math.sin(TAU * hz * t);
{
  const a = made({ rim: step(2) }), v = blinkVerdict([a]);
  check('(b) rims that darken and fade twice a second are found at 2.0', v.found && !v.pulse && v.which === 'dark' && near(v.hz, 2, 0.1), say(a));
  const b = made({}); check('(b) the same rings only moving are not', !blinkVerdict([b]).found, say(b));
  const c = made({ rim: (t, r) => 60 + 20 * Math.sin(TAU * 2 * t + r.p) }); check('(b) rims that each keep their own time are not in step', !blinkVerdict([c]).found, say(c));
  const d = made({ rim: step(0.5) }); check('(b) a swell once in two seconds is not a blink', !blinkVerdict([d]).found, say(d));
  const e = made({ spots: t => 80 + 30 * Math.sin(TAU * 3 * t) }), ve = blinkVerdict([e]); check('(b) small bright spots three times a second are found, as bright', ve.found && ve.which === 'bright' && near(ve.hz, 3, 0.1), say(e));
  const f = made({ lamp: t => 1 + 0.15 * Math.sin(TAU * 2 * t) }), vf = blinkVerdict([f]); check('(b) a lamp pumping the picture is never called a rim blink', !vf.found || vf.pulse, say(f));
  const g = made({ rim: step(2, 60, 25), lamp: t => 1 + 0.15 * Math.sin(TAU * 2 * t) }), vg = blinkVerdict([g]); check('(b) rims and lamp together are the whole picture pulsing', vg.found && vg.pulse && /whole picture pulses 2\.0 times/.test(blinkLines(vg)[0]), say(g));
}

// ─── (c) windows ───
{
  const s = w => w.map(x => `${x.at.toFixed(1)}+${x.sec.toFixed(1)}`).join(' ');
  const one = blinkWindows({ from: 0, end: 60 }), cut = blinkWindows({ from: 0, end: 40, cuts: [3, 6, 20, 22] });
  check('(c) one long shot: three stretches spread along it', s(one) === '6.0+8.0 26.0+8.0 46.0+8.0', s(one));
  check('(c) none crosses a cut, short shots are left', cut.length === 3 && cut.every(w => (w.at >= 6 && w.at + w.sec <= 20) || w.at >= 22), s(cut));
  check('(c) a clip of 3 s, and one cut every 2 s, are not read', !blinkWindows({ end: 3 }).length && !blinkWindows({ end: 20, cuts: [2, 4, 6, 8, 10, 12, 14, 16, 18] }).length);
  const y = { which: 'dark', hz: 2, regular: 0.5, depth: 10, together: 0.9, lamp: 0.2, spread: 0.5 }, n = { ...y, regular: 0.05 };
  check('(c) one of two is a blink, one of three is not, nor are three rates', blinkVerdict([y, n]).found && !blinkVerdict([y, n, n]).found && !blinkVerdict([y, { ...y, hz: 3.5 }, { ...y, hz: 5 }]).found && blinkVerdict([null]) === null);
}

// ─── (d) end to end ───
const ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blink-'));
const clip = (name, sec, opt, enc = ['-crf', '16']) => new Promise((ok, no) => {
  const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', ...enc, '-pix_fmt', 'yuv420p', file]);
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { for (let i = 0; i < sec * FPS; i++) if (!p.stdin.write(Buffer.from(draw(i / FPS, opt)))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
const base = { quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false };
const read = async (file, more = {}) => { const out = `${file}-out${Object.keys(more).length}`; await watchVideo(file, { ...base, ...more, out }); return { summary: fs.readFileSync(path.join(out, 'summary.md'), 'utf8'), design: JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8')), report: fs.readFileSync(path.join(out, 'report.html'), 'utf8') }; };
try {
  const [a, b, k] = await Promise.all([clip('blink.mp4', 10, { rim: step(2) }), clip('moves.mp4', 10, {}), clip('keys.mp4', 10, {}, ['-crf', '33', '-g', '15'])]);
  const A = await read(a), B = await read(b), C = await read(a, { blink: false });
  const line = s => s.split('\n').find(l => /blinking detail/.test(l)) ?? 'no line';
  check('(d) the blink: summary, design.json and report', /darken and fade 2\.0 times a second/.test(line(A.summary)) && A.design.blink?.found && near(A.design.blink.hz, 2, 0.1) && /Blinking detail/.test(A.report), line(A.summary));
  check('(d) only moving: none, and no section', /none in step/.test(line(B.summary)) && B.design.blink?.found === false && !/Blinking detail/.test(B.report), line(B.summary));
  const K = await read(k); check('(d) a hard-pressed file with a key frame twice a second is not a blink', K.design.blink?.found === false, line(K.summary));
  check('(d) turned off, no line', line(C.summary) === 'no line' && C.design.blink === null);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} of ${total} FAILED` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
