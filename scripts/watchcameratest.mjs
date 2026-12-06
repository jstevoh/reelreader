#!/usr/bin/env node
/**
 * The camera move read (PLAN R-9, scripts/watchcamera.mjs).
 *
 *   node scripts/watchcameratest.mjs
 *
 * Every answer is known because the camera was made here: a large still
 * texture of soft-edged blobs, and a virtual camera over it whose centre,
 * zoom and roll are set for every frame, so the picture moves exactly as a
 * pan, a tilt, a push, a roll or a hand would move it.
 *
 *   (a) the fit, on vectors made from a known motion: pan, tilt, growth and
 *       turn come back to 1e-6; with a third of the vectors replaced by a
 *       subject moving its own way, the camera's four still come back within
 *       2%;
 *   (b) the track, on made samples (no codec) at 2, 4 and 10 samples a
 *       second: a tripod reads static; a pan right at 8% of the width a
 *       second reads "pan right" at 8 within 10%; a tilt up at 6%/s, "tilt
 *       up"; a push in growing 6% a second, "push in" at 0.06 within 10%; a
 *       pull out, "pull out"; a roll of the camera clockwise at 6° a second,
 *       "roll clockwise" at 6 within 10%; a hand-held camera aimed still,
 *       "handheld, no move", its shake over the bar and the tripod's under a
 *       fifth of it;
 *   (c) start and stop: still 2 s, a pan left 3 s, still 2 s reads three
 *       parts, still, pan left, still, breaking within half a second of 2 and
 *       5 s, and not handheld (its two corners are not a shake);
 *   (d) a hand-held pan right reads "handheld: pan right";
 *   (e) a subject (a fifth of the frame) crossing a tripod shot at 30% of the
 *       width a second leaves it static;
 *   (f) a flat grey shot is not read (no texture to follow), not static;
 *   (h) a picture shrunk into a box at the bottom right over a still
 *       second picture reads still, squeeze, still (no pull out, no pan),
 *       and a crash zoom about the centre is still a push in (R-182);
 *   (g) end to end, a 41 s film made here at 30 frames a second, eight shots
 *       (static, pan right, tilt up, push in, roll, handheld, still then pan
 *       left then still, pull out), watched at four samples a second: every
 *       cut found, every shot's move read, the summary's camera lines, the
 *       read in design.json, and the report's Camera moves section after Pace
 *       and structure.
 *
 * Mutants (each tried by hand, 2026-11-28, and each turned this red): the
 * fit's weights all one (a, b, e: the subject pulls the camera into a pan,
 * and the pan's edge blocks into a pull out; 9 checks), the pan sign flipped
 * (b, c, d, g; 7), pairs one sample apart (b, the pan at 10 a second read
 * 7.45), the shake's trend a moving average in place of the running median
 * (c and g, the still-pan-still shot read handheld; 3). SMOOTH_S 0.25 stayed
 * green: the made hand is not wild enough to tell it from 1. About half a
 * minute.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { similarityFit, cameraTrack, shotMove, SHAKE_MIN } from './watchcamera.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
const rel = (a, b, r) => a != null && Math.abs(a - b) <= r * Math.abs(b);

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const DEG = Math.PI / 180;

// ─── the made world: a still texture and a camera over it ───────────────────
const TW = 1280, TH = 900;
/** A grey texture of 1400 soft discs, 3 to 17 pixels across, light and dark. */
export function texture(sd) {
  seed = sd;
  const t = new Float32Array(TW * TH);
  for (let b = 0; b < 1400; b++) {
    const x0 = rnd() * TW, y0 = rnd() * TH, r = 3 + rnd() * 14, a = (rnd() - 0.5) * 160;
    for (let y = Math.max(0, Math.floor(y0 - r)); y < Math.min(TH, y0 + r); y++) for (let x = Math.max(0, Math.floor(x0 - r)); x < Math.min(TW, x0 + r); x++) {
      const d2 = ((x - x0) ** 2 + (y - y0) ** 2) / (r * r);
      if (d2 < 1) t[y * TW + x] += a * (1 - d2);
    }
  }
  return t.map(v => Math.max(0, Math.min(255, 128 + v)));
}
const W = 320, H = 180;
/**
 * The camera's view of texture `t`, `w`×`h` pixels (each four times sampled):
 * its centre (cx, cy) in the texture, zoom z (2 shows the texture twice as
 * large), roll th (radians; positive turns the camera clockwise on screen,
 * so the picture turns anticlockwise). `subject` paints a disc that moves
 * on its own: { x, y, r } in the frame's pixels.
 */
function view(t, { cx, cy, z = 1, th = 0, subject = null }, w, h, scale) {
  const out = new Float32Array(w * h), c = Math.cos(th), s = Math.sin(th);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let acc = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const X = (scale * (x + ox) - W / 2) / z, Y = (scale * (y + oy) - H / 2) / z;
      const sx = cx + c * X - s * Y, sy = cy + s * X + c * Y;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, p = y0 * TW + x0;
      acc += t[p] * (1 - fx) * (1 - fy) + t[p + 1] * fx * (1 - fy) + t[p + TW] * (1 - fx) * fy + t[p + TW + 1] * fx * fy;
    }
    let v = acc / 4;
    if (subject) {
      const dx = scale * (x + 0.5) - subject.x, dy = scale * (y + 0.5) - subject.y;
      if (dx * dx + dy * dy < subject.r ** 2) v = 40 + 30 * Math.sin(dx / 3) * Math.cos(dy / 3) + 150 * ((Math.floor((dx + 400) / 6) + Math.floor((dy + 400) / 6)) & 1);
    }
    out[y * w + x] = v;
  }
  return out;
}
/** The half-size luminance sample the physics read keeps ({w, h, d}). */
const halfSample = (t, cam) => { const d = view(t, cam, W / 2, H / 2, 2); return { w: W / 2, h: H / 2, d: Uint8Array.from(d, v => Math.round(Math.max(0, Math.min(255, v)))) }; };

// Camera paths, each a function of seconds into the shot. The hand: three
// sines a dimension at 0.8 to 2.2 Hz, about 1% of the width in all.
const C0 = { cx: TW / 2, cy: TH / 2 };
const hand = t => ({ x: 1.3 * (Math.sin(7.1 * t) + Math.sin(11.3 * t + 1) + 0.6 * Math.sin(13.9 * t + 2)), y: 1.3 * (Math.sin(5.3 * t + 2) + Math.sin(13.7 * t) + 0.6 * Math.sin(9.1 * t + 4)) });
const PATHS = {
  static: () => ({ ...C0 }),
  'pan right': t => ({ ...C0, cx: C0.cx + 0.08 * W * t }),
  'tilt up': t => ({ ...C0, cy: C0.cy - 0.06 * W * t }),
  'push in': t => ({ ...C0, z: Math.exp(0.06 * t) }),
  'pull out': t => ({ ...C0, z: 1.4 * Math.exp(-0.06 * t) }),
  'roll clockwise': t => ({ ...C0, th: 6 * DEG * t }),
  'handheld, no move': t => { const j = hand(t); return { ...C0, cx: C0.cx + j.x, cy: C0.cy + j.y }; },
  'still, then pan left, then still': t => ({ ...C0, cx: C0.cx - 0.1 * W * Math.min(3, Math.max(0, t - 2)) }),
  'handheld: pan right': t => { const j = hand(t); return { ...C0, cx: C0.cx + 0.08 * W * t + j.x, cy: C0.cy + j.y }; },
};

function readMade(tex, path, { rate, secs = 5, subject = null }) {
  const n = Math.round(rate * secs), F = [], times = [];
  for (let k = 0; k < n; k++) { const t = k / rate; F.push(halfSample(tex, { ...path(t), subject: subject?.(t) })); times.push(t); }
  const tr = cameraTrack(F, { times, rate });
  return shotMove(tr.pairs, { start: 0, end: secs, rate });
}

// ─── (a) the fit ────────────────────────────────────────────────────────────
{
  const truth = { tx: -5, ty: 2, s: 0.04, r: 0.05 };
  const vs = [];
  for (let y = -25; y <= 25; y += 5) for (let x = -45; x <= 45; x += 6) vs.push({ x, y, u: truth.tx + truth.s * x - truth.r * y, w: truth.ty + truth.r * x + truth.s * y });
  const f = similarityFit(vs);
  check('(a) a made motion comes back exactly', ['tx', 'ty', 's', 'r'].every(k => near(f[k], truth[k], 1e-6)), ['tx', 'ty', 's', 'r'].map(k => f[k].toFixed(4)).join(' '));
  const mixed = vs.map((v, i) => (i % 3 === 0 ? { ...v, u: 20 + 3 * rnd(), w: -8 + 3 * rnd() } : v));
  const g = similarityFit(mixed);
  check('(a) a third of the vectors a subject of its own: the camera within 2%', ['tx', 'ty', 's', 'r'].every(k => rel(g[k], truth[k], 0.02)), ['tx', 'ty', 's', 'r'].map(k => g[k].toFixed(4)).join(' '));
}

// ─── (b) to (f) the track on made samples ───────────────────────────────────
const tex = texture(11);
for (const rate of [2, 4, 10]) {
  const r = {};
  for (const name of ['static', 'pan right', 'tilt up', 'push in', 'pull out', 'roll clockwise', 'handheld, no move']) r[name] = readMade(tex, PATHS[name], { rate });
  const moves = Object.entries(r).map(([k, m]) => `${k} → ${m.move}`);
  check(`(b) at ${rate}/s every made move named`, Object.entries(r).every(([k, m]) => m.move === k), moves.filter((_, i) => Object.entries(r)[i][1].move !== Object.keys(r)[i]).join('; ') || 'all seven');
  check(`(b) at ${rate}/s pan 8, tilt 6, push 0.06, pull −0.06, roll −6 within 10%`,
    rel(-r['pan right'].pan, 8, 0.1) && rel(r['tilt up'].tilt, 6, 0.1) && rel(r['push in'].zoom, 0.06, 0.1) && rel(r['pull out'].zoom, -0.06, 0.1) && rel(r['roll clockwise'].roll, -6, 0.1),
    `${r['pan right'].pan?.toFixed(2)} ${r['tilt up'].tilt?.toFixed(2)} ${r['push in'].zoom?.toFixed(3)} ${r['pull out'].zoom?.toFixed(3)} ${r['roll clockwise'].roll?.toFixed(2)}`);
  const sh = r['handheld, no move'].shake, still = Math.max(...['static', 'pan right', 'tilt up', 'push in'].map(k => r[k].shake));
  check(`(b) at ${rate}/s the hand's shake over ${SHAKE_MIN}, the steady shots' under a fifth of it`, sh >= SHAKE_MIN && still < SHAKE_MIN / 5, `hand ${sh.toFixed(3)}, steadiest-worst ${still.toFixed(3)}`);
}
{
  const m = readMade(tex, PATHS['still, then pan left, then still'], { rate: 4, secs: 7 });
  check('(c) still, pan left, still, breaking within 0.5 s of 2 and 5 s, and not handheld', !m.handheld && m.parts.map(p => p.move).join(',') === 'still,pan left,still' && near(m.parts[1].from, 2, 0.5) && near(m.parts[2].from, 5, 0.5),
    `${m.parts.map(p => `${p.from.toFixed(2)}–${p.to.toFixed(2)} ${p.move}`).join('; ')}, shake ${m.shake.toFixed(3)}`);
  const d = readMade(tex, PATHS['handheld: pan right'], { rate: 4 });
  check('(d) a hand-held pan right', d.move === 'handheld: pan right', `${d.move}, shake ${d.shake?.toFixed(3)}`);
  const e = readMade(tex, PATHS.static, { rate: 4, subject: t => ({ x: 40 + 0.3 * W * t, y: 90, r: 45 }) });
  check('(e) a subject a fifth of the frame crossing at 30%/s leaves the shot static', e.move === 'static', e.move);
  const flat = new Float32Array(TW * TH).fill(128);
  const f = readMade(flat, PATHS['pan right'], { rate: 4 });
  check('(f) a flat grey shot is not read', f.move === 'not read', f.move);
}

// ─── (h) a squeeze into a box (PLAN R-182) ──────────────────────────────────
// A lecture's camera picture shrank into a box at the bottom right over its
// slides and read "pan left and tilt up and pull out and roll". Made here: a
// tripod view of one texture, from 2 to 3.5 s shrunk into a box pinned to
// the bottom right corner (to 40% of the frame), over a still second texture
// that it uncovers. It reads still, then a squeeze into a box at the bottom
// right, then still, with no pull out or pan; and a crash zoom about the
// centre, growing 30% a second, is still a push in.
{
  const back = texture(31);
  const box = t => 1 - 0.6 * Math.min(1, Math.max(0, (t - 2) / 1.5));
  const F = [], times = [], rate = 4, secs = 6;
  for (let k = 0; k < rate * secs; k++) {
    const t = k / rate, b = box(t), w = W / 2, h = H / 2;
    const fg = view(tex, C0, w, h, 2), bg = view(back, C0, w, h, 2), d = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // Inside the box (its bottom right corner at the frame's), the whole
      // camera picture shrunk by b; outside, the still second texture.
      const bx = w - (w - x) / b, by = h - (h - y) / b;
      let v = bg[y * w + x];
      if (bx >= 0 && by >= 0) {
        const x0 = Math.min(w - 2, Math.floor(bx)), y0 = Math.min(h - 2, Math.floor(by)), fx = bx - x0, fy = by - y0;
        v = fg[y0 * w + x0] * (1 - fx) * (1 - fy) + fg[y0 * w + x0 + 1] * fx * (1 - fy) + fg[(y0 + 1) * w + x0] * (1 - fx) * fy + fg[(y0 + 1) * w + x0 + 1] * fx * fy;
      }
      d[y * w + x] = Math.round(Math.max(0, Math.min(255, v)));
    }
    F.push({ w, h, d }); times.push(t);
  }
  const m = shotMove(cameraTrack(F, { times, rate }).pairs, { start: 0, end: secs, rate });
  const sq = m.parts.find(p => p.squeeze);
  // Its start within half a second; its end inside the shrinking, as the
  // box gets small the still picture it uncovers holds the fit, and the read
  // ends the squeeze early (2.75 of 3.5 s here; PLAN says so).
  check('(h) a picture shrunk into a box at the bottom right reads still, squeeze, still: no pull out, no pan',
    m.parts.map(p => p.move).join(',') === 'still,squeeze into a box at the bottom right,still' && sq && near(sq.from, 2, 0.5) && sq.to > 2.5 && sq.to <= 4,
    m.parts.map(p => `${p.from.toFixed(2)}–${p.to.toFixed(2)} ${p.move}`).join('; '));
  const crash = readMade(tex, t => ({ ...C0, z: Math.exp(0.3 * t) }), { rate: 4, secs: 3 });
  check('(h) a crash zoom about the centre, growing 30% a second, is still a push in', crash.move === 'push in' && !crash.squeezes.length, crash.move);
}

// ─── (g) end to end ─────────────────────────────────────────────────────────
const ff = findFfmpeg();
const FPS = 30;
const SHOTS = [
  ['static', 5], ['pan right', 5], ['tilt up', 5], ['push in', 5], ['roll clockwise', 5], ['handheld, no move', 5], ['still, then pan left, then still', 7], ['pull out', 4],
];
const TINT = [[1, 0.5, 0.4], [0.4, 0.6, 1], [0.5, 1, 0.5], [1, 0.9, 0.3], [0.9, 0.4, 1], [0.4, 1, 1], [1, 1, 1], [1, 0.6, 0.2]];
const texs = SHOTS.map((_, i) => texture(101 + i));
const starts = SHOTS.reduce((a, [, l]) => [...a, a[a.length - 1] + l], [0]);
const SEC = starts[starts.length - 1];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchcamera-'));
const film = path.join(dir, 'film.webm');
{
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-c:v', 'libvpx', '-b:v', '4M', '-an', film], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < FPS * SEC; f++) {
    const t = f / FPS, i = starts.findIndex((s, j) => t >= s - 1e-9 && t < starts[j + 1] - 1e-9);
    const lum = view(texs[i], PATHS[SHOTS[i][0]](t - starts[i]), W, H, 1), px = Buffer.alloc(W * H * 3);
    for (let q = 0; q < W * H; q++) for (let c = 0; c < 3; c++) px[q * 3 + c] = Math.max(0, Math.min(255, Math.round(lum[q] * TINT[i][c])));
    if (!p.stdin.write(px)) await new Promise(r => p.stdin.once('drain', r));
  }
  p.stdin.end();
  await done;
}
const out = path.join(dir, 'out');
const r = await watchVideo(film, { out, rate: 4, frames: 12, quiet: true, liquid: false });
check('(g) every cut found', r.shots.count === SHOTS.length, `${r.shots.count} shots of ${SHOTS.length}`);
const got = r.camera.shots.map(s => s.move);
check('(g) every shot\'s move read', got.length === SHOTS.length && got.every((m, i) => m === SHOTS[i][0]), got.map((m, i) => (m === SHOTS[i]?.[0] ? m : `${m} (made ${SHOTS[i]?.[0]})`)).join('; '));
const summary = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
check('(g) the summary: 6 of 8 shots move, 1 handheld, and the moves', /- camera: 6 of 8 shots move \(75%; in Hollywood films 16% of shots in 1959, 6% in 1999\), 1 handheld/.test(summary) && /- camera moves: shot 2 at 0:05\.0 pan right \(pan \d\.\d% of the width\/s\)/.test(summary),
  summary.split('\n').filter(l => /^- camera/.test(l)).join(' | '));
const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
check('(g) design.json carries it without its lines', dj.camera?.shots?.length === SHOTS.length && dj.camera.moving === 6 && !('lines' in dj.camera), `${dj.camera?.shots?.length} ${dj.camera?.moving}`);
// R-121: the rate a run was watched at and its motion per second, so runs at different rates compare.
const mps = dj.motionPerSec;
check('(g) design.json says its rate (4) and motion per second (median <= p90 <= max)', dj.rate === 4 && mps && mps.median > 0 && mps.median <= mps.p90 && mps.p90 <= mps.max, `rate ${dj.rate} ${JSON.stringify(mps)}`);
const page = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
const ids = [...page.matchAll(/<section id="([^"]+)"/g)].map(m => m[1]);
check('(g) report.html has Camera moves after Pace and structure', ids[ids.indexOf('pace') + 1] === 'camera' && /<h2[^>]*>Camera moves/.test(page), ids.join(', '));

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
