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

import { spawn, spawnSync } from 'node:child_process';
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

// ─── (i) non-camera motion (PLAN R-48, R-174) ───────────────────────────────
// Motion that is not a camera's: a subject growing or crossing a still
// background, a subject filling a narrow 9:16 frame, a scrolling feed with a
// fixed header and pauses, text growing on a flat card, wipes over a static
// scene, and a game HUD over a moving view. Each shot records { source, trust }
// and only 'camera' (and 'unsure', marked) counts in "N of M shots move".
import { cameraRead } from './watchcamera.mjs';
{
  const back = texture(29);
  const sampleAt = (t, cx, cy, z = 1, th = 0, w = W, h = H) => {
    const hw = w / 2, hh = h / 2, d = new Uint8Array(hw * hh), c = Math.cos(th), s = Math.sin(th);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const X = (2 * (x + 0.5) - w / 2) / z, Y = (2 * (y + 0.5) - h / 2) / z;
      const sx = Math.max(0, Math.min(TW - 2, cx + c * X - s * Y)), sy = Math.max(0, Math.min(TH - 2, cy + s * X + c * Y));
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, p = y0 * TW + x0;
      d[y * hw + x] = Math.round(t[p] * (1 - fx) * (1 - fy) + t[p + 1] * fx * (1 - fy) + t[p + TW] * (1 - fx) * fy + t[p + TW + 1] * fx * fy);
    }
    return { w: hw, h: hh, d };
  };
  const readFrames = (F, { rate = 4, secs = 5, text = null, footage = null } = {}) => {
    const times = F.map((_, k) => k / rate);
    const track = cameraTrack(F, { times, rate });
    return cameraRead({ track, shots: { shots: [{ n: 1, start: 0, end: secs }] }, end: secs, text, footage });
  };
  const paintSubj = (s, cx, cy, r) => {
    const hw = s.w, hh = s.h;
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy < r * r) s.d[y * hw + x] = Math.round(40 + 30 * Math.sin(dx / 2) * Math.cos(dy / 2) + 150 * ((Math.floor((dx + 200) / 3) + Math.floor((dy + 200) / 3)) & 1));
    }
  };
  const paintWatermark = s => {
    const hw = s.w;
    for (let y = 4; y < 14; y++) for (let x = hw - 26; x < hw - 6; x++) s.d[y * hw + x] = (x === hw - 26 || x === hw - 7 || y === 4 || y === 13 || ((x >> 1) & 1)) ? 245 : 30;
  };
  const paintCaption = s => {
    const hw = s.w, hh = s.h;
    for (let y = hh - 18; y < hh - 8; y++) for (let x = 40; x < hw - 40; x++) {
      const g = (x - 40) % 14;
      if (g < 10 && (y === hh - 18 || y === hh - 9 || (x & 2) === 0)) s.d[y * hw + x] = 245;
    }
  };
  const rate = 4;
  const ffCodec = findFfmpeg();
  const codecDir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchcamera-crf-'));
  let codecSeq = 0;
  // Encode half-size luminance frames upscaled 2x through libx264 at `crf`
  // and decode back, pooling 2x2 back to half size just as watch.mjs does.
  // Keeps every non-camera check honest against H.264 quantization, ringing
  // and keyframe noise rather than resting on uncompressed pictures.
  const encodeDecode = (F, crf, fps = rate) => {
    const hw = F[0].w, hh = F[0].h, w = hw * 2, h = hh * 2;
    const raw = Buffer.alloc(F.length * w * h);
    for (let k = 0; k < F.length; k++) {
      const d = F[k].d, off = k * w * h;
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        const v = d[y * hw + x];
        raw[off + (2 * y) * w + 2 * x] = v;
        raw[off + (2 * y) * w + 2 * x + 1] = v;
        raw[off + (2 * y + 1) * w + 2 * x] = v;
        raw[off + (2 * y + 1) * w + 2 * x + 1] = v;
      }
    }
    const id = ++codecSeq;
    const rawPath = path.join(codecDir, `in-${id}.raw`);
    const mp4 = path.join(codecDir, `c-${id}-${crf}.mp4`);
    fs.writeFileSync(rawPath, raw);
    const enc = spawnSync(ffCodec, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-r', String(fps), '-i', rawPath,
      '-c:v', 'libx264', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-preset', 'veryfast', mp4], { maxBuffer: 1 << 24 });
    if (enc.status !== 0) throw new Error(`libx264 crf ${crf} failed: ${String(enc.stderr)}`);
    const dec = spawnSync(ffCodec, ['-hide_banner', '-loglevel', 'error', '-i', mp4, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 });
    if (dec.status !== 0) throw new Error(`decode crf ${crf} failed: ${String(dec.stderr)}`);
    const out = [];
    const nF = Math.floor(dec.stdout.length / (w * h));
    for (let k = 0; k < nF; k++) {
      const d = new Uint8Array(hw * hh), base = k * w * h;
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        const p = base + 2 * y * w + 2 * x;
        d[y * hw + x] = (dec.stdout[p] + dec.stdout[p + 1] + dec.stdout[p + w] + dec.stdout[p + w + 1] + 2) >> 2;
      }
      out.push({ w: hw, h: hh, d });
    }
    fs.rmSync(rawPath, { force: true });
    fs.rmSync(mp4, { force: true });
    return out;
  };
  const codecs = [null, 23, 30];
  const tagOf = crf => (crf == null ? '' : ` [libx264 crf ${crf}]`);

  // Baseline reads captured before these checks were added:
  const show = (name, r, before) => {
    const s = r.shots[0];
    return `before "${before}" → after "${s.move}" [${s.source}, trust ${s.trust?.toFixed(2)}, moving ${r.moving}, unsure ${r.unsure}]`;
  };

  // 1. Subject growing over a still background
  {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, s = sampleAt(tex, C0.cx, C0.cy), r = 36 + 3 * t, z = Math.exp(0.1 * t);
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const dx = x - s.w / 2, dy = y - s.h / 2;
        if (dx * dx + dy * dy < r * r) {
          const sx = Math.max(0, Math.min(TW - 2, C0.cx + (dx * 2) / z)), sy = Math.max(0, Math.min(TH - 2, C0.cy + (dy * 2) / z));
          s.d[y * s.w + x] = Math.round(back[Math.floor(sy) * TW + Math.floor(sx)]);
        }
      }
      F.push(s);
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) subject growing over a still background reads subject motion${tagOf(crf)}`, s.source === 'subject' && s.move === 'subject motion' && r.moving === 0, show('grow', r, 'still, then push in'));
    }
  }

  // 2. Large subject crossing a still background
  {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, s = sampleAt(tex, C0.cx, C0.cy), sx0 = 60 + 10 * t;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const dx = x - sx0, dy = y - s.h / 2;
        if ((dx / 68) ** 2 + (dy / 38) ** 2 < 1) {
          const u = Math.max(0, Math.min(TW - 2, C0.cx + dx * 2)), v = Math.max(0, Math.min(TH - 2, C0.cy + dy * 2));
          s.d[y * s.w + x] = Math.round(back[Math.floor(v) * TW + Math.floor(u)]);
        }
      }
      F.push(s);
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) large subject crossing a still background reads subject motion${tagOf(crf)}`, s.source === 'subject' && s.move === 'subject motion' && r.moving === 0, show('cross', r, 'pan left'));
    }
  }

  // 3. Narrow 9:16 subject filling the width (growing and sliding)
  {
    const Fg = [], Fs = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, sg = sampleAt(tex, C0.cx, C0.cy, 1, 0, 180, 320), ss = sampleAt(tex, C0.cx, C0.cy, 1, 0, 180, 320), z = Math.exp(0.1 * t);
      for (let y = 0; y < sg.h; y++) for (let x = 0; x < sg.w; x++) {
        const dx = x - sg.w / 2, dy = y - sg.h / 2;
        if (Math.abs(dy) < 52 + 2 * t && Math.abs(dx) < 42) {
          const u = Math.max(0, Math.min(TW - 2, C0.cx + (dx * 2) / z)), v = Math.max(0, Math.min(TH - 2, C0.cy + (dy * 2) / z));
          sg.d[y * sg.w + x] = Math.round(back[Math.floor(v) * TW + Math.floor(u)]);
        }
        if (Math.abs(dy) < 56 && Math.abs(dx) < 42) {
          const u = Math.max(0, Math.min(TW - 2, C0.cx + dx * 2 - 14 * t)), v = Math.max(0, Math.min(TH - 2, C0.cy + dy * 2));
          ss.d[y * ss.w + x] = Math.round(back[Math.floor(v) * TW + Math.floor(u)]);
        }
      }
      Fg.push(sg); Fs.push(ss);
    }
    for (const crf of codecs) {
      const rg = readFrames(crf == null ? Fg : encodeDecode(Fg, crf), { secs });
      const rs = readFrames(crf == null ? Fs : encodeDecode(Fs, crf), { secs });
      check(`(i) 9:16 subject growing reads subject motion${tagOf(crf)}`, rg.shots[0].source === 'subject' && rg.moving === 0, show('9:16 grow', rg, 'push in'));
      check(`(i) 9:16 subject sliding reads subject motion${tagOf(crf)}`, rs.shots[0].source === 'subject' && rs.moving === 0, show('9:16 slide', rs, 'pan left'));
    }
  }

  // 4. Scrolling feed with fixed header and pauses of exact stillness
  {
    const F = [], secs = 6;
    const scrollY = t => (t < 1 ? 0 : t < 3 ? (t - 1) * 35 : t < 4 ? 70 : 70 + (t - 4) * 35);
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, hw = W / 2, hh = H / 2, d = new Uint8Array(hw * hh).fill(240), sy = scrollY(t);
      for (let y = 0; y < hh; y++) {
        if (y < 14) {
          for (let x = 0; x < hw; x++) d[y * hw + x] = y === 13 ? 160 : (y >= 4 && y <= 9 && x >= 10 && x <= 70 && ((x >> 2) & 1) ? 30 : 230);
        } else {
          const wy = Math.floor(y + sy), card = wy % 28;
          for (let x = 8; x < hw - 8; x++) if (card >= 2 && card <= 24) {
            let v = 252;
            if (card === 2 || card === 24 || x === 8 || x === hw - 9) v = 190;
            else if (card >= 6 && card <= 9 && x >= 16 && x <= 110 && ((x >> 1) & 1)) v = 40;
            else if (card >= 13 && card <= 16 && x >= 16 && x <= 130 && ((x + wy) & 3) === 0) v = 90;
            else if (card >= 6 && card <= 20 && x >= 120 && x <= 140) v = (x + wy) & 2 ? 120 : 180;
            d[y * hw + x] = v;
          }
        }
      }
      F.push({ w: hw, h: hh, d });
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) scrolling feed with fixed header and pauses reads scrolling screen${tagOf(crf)}`, s.source === 'screen' && s.move === 'scrolling screen' && r.moving === 0, show('scroll', r, 'tilt down'));
    }
  }

  // 4b. Fast-flick phone feed with NO footer (fixed header, photo cards on
  //     white, two fast eased flicks exceeding flowField's ±24 px range).
  {
    const F = [], secs = 6, fw = 180, fh = 320;
    const ease = u => u * u * (3 - 2 * u);
    const scrollY = t => (t < 0.75 ? 0 : t < 1.75 ? 120 * ease((t - 0.75) / 1.0) : t < 3.25 ? 120 : t < 4.25 ? 120 + 120 * ease((t - 3.25) / 1.0) : 240);
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, hw = fw / 2, hh = fh / 2, d = new Uint8Array(hw * hh).fill(248), sy = scrollY(t);
      for (let y = 0; y < hh; y++) {
        if (y < 14) {
          for (let x = 0; x < hw; x++) d[y * hw + x] = y === 13 ? 110 : (y >= 4 && y <= 9 && x >= 10 && x <= 50 && ((x >> 1) & 1) ? 245 : 75);
        } else {
          const wy = Math.floor(y + sy), idx = Math.floor(wy / 68), local = wy - idx * 68;
          if (local >= 4 && local <= 60) {
            for (let x = 6; x < hw - 6; x++) {
              let v = 252;
              if (local === 4 || local === 60 || x === 6 || x === hw - 7) v = 195;
              else if (local >= 8 && local <= 46 && x >= 10 && x < hw - 10) {
                const tx = ((x + idx * 97) * 3) % (TW - 4), ty = ((local + idx * 131) * 3) % (TH - 4);
                v = Math.round(tex[ty * TW + tx]);
              } else if (local >= 50 && local <= 54 && x >= 10 && x <= 68 && ((x >> 1) & 1)) v = 45;
              d[y * hw + x] = v;
            }
          }
        }
      }
      F.push({ w: hw, h: hh, d });
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) fast-flick feed with no footer reads scrolling screen${tagOf(crf)}`, s.source === 'screen' && s.move === 'scrolling screen' && r.moving === 0, show('feed no footer', r, 'handheld tilt/roll'));
    }
  }

  // 4c. Horizontal carousel under a fixed header and static lower UI band
  {
    const F = [], secs = 6, hw = W / 2, hh = H / 2;
    const scrollX = t => (t < 1 ? 0 : t < 2.5 ? 90 * ((t - 1) / 1.5) : t < 3.5 ? 90 : 90 + 90 * ((t - 3.5) / 1.5));
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, d = new Uint8Array(hw * hh).fill(245), sx = scrollX(t);
      for (let y = 0; y < hh; y++) {
        if (y < 14) {
          for (let x = 0; x < hw; x++) d[y * hw + x] = y === 13 ? 130 : (y >= 4 && y <= 9 && x >= 12 && x <= 68 && ((x >> 1) & 1) ? 30 : 225);
        } else if (y >= hh - 16) {
          for (let x = 0; x < hw; x++) d[y * hw + x] = y === hh - 16 ? 130 : (y >= hh - 11 && y <= hh - 6 && x >= 20 && x <= 140 && ((x >> 2) & 1) ? 45 : 230);
        } else if (y >= 20 && y < hh - 20) {
          for (let x = 0; x < hw; x++) {
            const wx = Math.floor(x + sx), card = Math.floor(wx / 46), lx = wx - card * 46;
            if (lx >= 3 && lx <= 41) {
              if (lx === 3 || lx === 41 || y === 20 || y === hh - 21) d[y * hw + x] = 175;
              else {
                const tx = ((lx + card * 113) * 3) % (TW - 4), ty = ((y + card * 71) * 3) % (TH - 4);
                d[y * hw + x] = Math.round(tex[ty * TW + tx]);
              }
            }
          }
        }
      }
      F.push({ w: hw, h: hh, d });
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) horizontal carousel under fixed header/footer reads scrolling screen${tagOf(crf)}`, s.source === 'screen' && s.move === 'scrolling screen' && r.moving === 0, show('carousel', r, 'pan right'));
    }
  }

  // 4d. Scrolling feed with a small video playing in one card
  {
    const F = [], secs = 6, hw = W / 2, hh = H / 2;
    const scrollY = t => (t < 1.25 ? 0 : t < 2.5 ? (t - 1.25) * 44 : t < 3.75 ? 55 : 55 + (t - 3.75) * 44);
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, d = new Uint8Array(hw * hh).fill(245), sy = scrollY(t);
      for (let y = 0; y < hh; y++) {
        if (y < 14) {
          for (let x = 0; x < hw; x++) d[y * hw + x] = y === 13 ? 120 : (y >= 4 && y <= 9 && x >= 10 && x <= 70 && ((x >> 1) & 1) ? 35 : 225);
        } else {
          const wy = Math.floor(y + sy), idx = Math.floor(wy / 38), local = wy - idx * 38;
          for (let x = 8; x < hw - 8; x++) if (local >= 2 && local <= 34) {
            if (local === 2 || local === 34 || x === 8 || x === hw - 9) d[y * hw + x] = 185;
            else if (idx === 1 && local >= 5 && local <= 31 && x >= 22 && x <= 74) {
              // Playing video inside card 1 (moves continuously even during pauses).
              const tx = Math.max(0, Math.min(TW - 2, Math.floor(200 + x * 2 + 48 * t)));
              const ty = Math.max(0, Math.min(TH - 2, Math.floor(200 + local * 2 + 20 * Math.sin(t * 2))));
              d[y * hw + x] = Math.round(back[ty * TW + tx]);
            } else if (local >= 6 && local <= 30 && x >= 14 && x < hw - 14) {
              const tx = ((x + idx * 89) * 3) % (TW - 4), ty = ((local + idx * 127) * 3) % (TH - 4);
              d[y * hw + x] = Math.round(tex[ty * TW + tx]);
            }
          }
        }
      }
      F.push({ w: hw, h: hh, d });
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) feed with a small video playing in it reads scrolling screen${tagOf(crf)}`, s.source === 'screen' && s.move === 'scrolling screen' && r.moving === 0, show('feed+video', r, 'tilt down'));
    }
  }

  // 5. Text growing on a flat card
  {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, hw = W / 2, hh = H / 2, d = new Uint8Array(hw * hh).fill(28), sc = Math.exp(0.12 * t);
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        const lx = (x - hw / 2) / sc, ly = (y - hh / 2) / sc;
        if (Math.abs(ly) < 10 && Math.abs(lx) < 42) {
          const gx = Math.floor(lx + 42), gy = Math.floor(ly + 10), ch = gx % 9;
          if (ch < 7 && (gy < 3 || gy > 16 || ch < 2 || (ch >= 4 && ch < 6) || (gy >= 8 && gy <= 11))) d[y * hw + x] = 240;
        }
      }
      F.push({ w: hw, h: hh, d });
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) text growing on a flat card reads graphics moving${tagOf(crf)}`, s.source === 'graphics' && s.move === 'graphics moving' && r.moving === 0, show('text card', r, 'handheld: pan left and pull out, then pull out, then push in'));
    }
  }

  // 6. Motion-graphics wipes (textured panel, solid flat panel, and diagonal wipe)
  {
    const Ft = [], Fs = [], Fd = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, st = sampleAt(tex, C0.cx, C0.cy), ss = sampleAt(tex, C0.cx, C0.cy), sd = sampleAt(tex, C0.cx, C0.cy);
      const edge = t * 32, dEdge = 25 + t * 40;
      for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
        if (x < edge) {
          const sx = Math.max(0, Math.min(TW - 2, C0.cx + (x - edge) * 2 + 200)), sy = Math.max(0, Math.min(TH - 2, C0.cy + y * 2 - st.h));
          st.d[y * st.w + x] = Math.round(back[Math.floor(sy) * TW + Math.floor(sx)]);
          ss.d[y * ss.w + x] = 35;
        } else if (x < edge + 3) { st.d[y * st.w + x] = 245; ss.d[y * ss.w + x] = 245; }
        if (x + y < dEdge) {
          const sx = Math.max(0, Math.min(TW - 2, C0.cx + (x - dEdge / 2) * 2 + 120)), sy = Math.max(0, Math.min(TH - 2, C0.cy + y * 2 - sd.h));
          sd.d[y * sd.w + x] = Math.round(back[Math.floor(sy) * TW + Math.floor(sx)]);
        } else if (x + y < dEdge + 3) sd.d[y * sd.w + x] = 245;
      }
      Ft.push(st); Fs.push(ss); Fd.push(sd);
    }
    for (const crf of codecs) {
      const rt = readFrames(crf == null ? Ft : encodeDecode(Ft, crf), { secs });
      const rs = readFrames(crf == null ? Fs : encodeDecode(Fs, crf), { secs });
      const rd = readFrames(crf == null ? Fd : encodeDecode(Fd, crf), { secs });
      check(`(i) textured wipe over a static scene reads graphics moving${tagOf(crf)}`, rt.shots[0].source === 'graphics' && rt.shots[0].move === 'graphics moving' && rt.moving === 0, show('wipe textured', rt, 'still, then pan left and pull out, then pan left'));
      check(`(i) solid flat wipe over a static scene reads graphics moving${tagOf(crf)}`, rs.shots[0].source === 'graphics' && rs.shots[0].move === 'graphics moving' && rs.moving === 0, show('wipe solid', rs, 'static'));
      check(`(i) diagonal wipe over a static scene reads graphics moving${tagOf(crf)}`, rd.shots[0].source === 'graphics' && rd.shots[0].move === 'graphics moving' && rd.moving === 0, show('wipe diag', rd, 'camera'));
    }
  }

  // 7. HUD over a moving view (lowers trust, marked unsure, says may be a game's view)
  {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, s = sampleAt(tex, C0.cx + 0.08 * W * t, C0.cy), hw = s.w, hh = s.h;
      for (let y = 6; y < 18; y++) for (let x = 6; x < 34; x++) s.d[y * hw + x] = (x === 6 || x === 33 || y === 6 || y === 17 || ((x + y) & 3) === 0) ? 245 : 30;
      for (let y = 6; y < 26; y++) for (let x = hw - 30; x < hw - 6; x++) s.d[y * hw + x] = (x === hw - 30 || x === hw - 7 || y === 6 || y === 25 || ((x >> 1) ^ (y >> 1)) & 1) ? 235 : 40;
      for (let d = -5; d <= 5; d++) if (Math.abs(d) > 1) { s.d[Math.floor(hh / 2) * hw + Math.floor(hw / 2) + d] = 250; s.d[(Math.floor(hh / 2) + d) * hw + Math.floor(hw / 2)] = 250; }
      F.push(s);
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(i) HUD over a moving view lowers trust and marks it unsure${tagOf(crf)}`, s.source === 'unsure' && s.trust < 0.5 && /may be a game's view/.test(s.move) && r.moving === 1 && r.unsure === 1 && /1 unsure/.test(r.lines[0]), show('HUD', r, 'pan right'));
    }
  }

  // ─── (j) reverse cases (must stay camera moves) & liquid footage ──────────
  // Crane shot tilting down a building with flat black letterbox bars: must
  // NOT read as a scrolling screen (camera or unsure is right).
  {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, s = sampleAt(tex, C0.cx, C0.cy + 0.06 * W * t), hw = s.w, hh = s.h;
      const bar = Math.round(hh * 0.12);
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        if (y < bar || y >= hh - bar) s.d[y * hw + x] = 0;
        else {
          // Building floors and window mullions move up together as the camera tilts down.
          const wy = Math.floor(y + 0.06 * (W / 2) * t);
          const floorLine = ((wy % 14) + 14) % 14 < 2;
          const windowPane = ((wy % 14) + 14) % 14 >= 4 && ((wy % 14) + 14) % 14 <= 10 && (((x % 16) + 16) % 16 >= 3 && ((x % 16) + 16) % 16 <= 12);
          if (floorLine) s.d[y * hw + x] = Math.min(255, s.d[y * hw + x] + 35);
          else if (windowPane) s.d[y * hw + x] = Math.max(0, s.d[y * hw + x] - 30);
        }
      }
      F.push(s);
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(j) crane shot tilting down building with letterbox bars is not scrolling screen${tagOf(crf)}`, s.source !== 'screen' && (s.source === 'camera' || s.source === 'unsure') && /tilt down/.test(s.move), show('crane+letterbox', r, 'tilt down'));
    }
  }
  // Train window view with a fixed textured frame on all four sides: must NOT
  // read as a scrolling screen (camera or unsure is right).
  {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, s = sampleAt(tex, C0.cx + 0.10 * W * t, C0.cy), hw = s.w, hh = s.h;
      const by = Math.round(hh * 0.10), bx = Math.round(hw * 0.09);
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        if (y < by || y >= hh - by || x < bx || x >= hw - bx) {
          const rivet = ((x % 12 === 0 || y % 12 === 0) ? 35 : 0);
          const grain = ((x * 7 + y * 13) & 3) * 8;
          const trim = (y === by - 1 || y === hh - by || x === bx - 1 || x === hw - bx) ? 140 : 0;
          s.d[y * hw + x] = trim || (38 + rivet + grain);
        }
      }
      F.push(s);
    }
    for (const crf of codecs) {
      const r = readFrames(crf == null ? F : encodeDecode(F, crf), { secs }), s = r.shots[0];
      check(`(j) train window view with fixed frame all round is not scrolling screen${tagOf(crf)}`, s.source !== 'screen' && (s.source === 'camera' || s.source === 'unsure'), show('train window', r, 'pan right'));
    }
  }
  for (const [name, fn, want, before] of [
    ['pan right', t => ({ cx: C0.cx + 0.08 * W * t, cy: C0.cy }), m => m === 'pan right', 'pan right'],
    ['tilt up', t => ({ cx: C0.cx, cy: C0.cy - 0.06 * W * t }), m => m === 'tilt up', 'tilt up'],
    ['push in', t => ({ cx: C0.cx, cy: C0.cy, z: Math.exp(0.06 * t) }), m => m === 'push in', 'push in'],
    ['roll clockwise', t => ({ cx: C0.cx, cy: C0.cy, th: 6 * DEG * t }), m => /roll clockwise/.test(m), 'roll clockwise'],
    ['handheld', t => { const j = hand(t); return { cx: C0.cx + j.x, cy: C0.cy + j.y }; }, m => m === 'handheld, no move', 'handheld, no move'],
  ]) {
    const F = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, c = fn(t), s = sampleAt(tex, c.cx, c.cy, c.z ?? 1, c.th ?? 0);
      paintSubj(s, 30 + 22 * t, 45, 22);
      F.push(s);
    }
    const r = readFrames(F, { secs }), s = r.shots[0];
    check(`(j) real ${name} with crossing subject stays camera`, s.source === 'camera' && want(s.move), show(`${name}+subj`, r, before));
  }
  {
    const Fw = [], Fc = [], Fb = [], Fs = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate;
      const sw = sampleAt(tex, C0.cx + 0.08 * W * t, C0.cy); paintWatermark(sw); Fw.push(sw);
      const sc = sampleAt(tex, C0.cx + 0.08 * W * t, C0.cy); paintCaption(sc); Fc.push(sc);
      const sb = sampleAt(tex, C0.cx + 0.08 * W * t, C0.cy); paintWatermark(sb); paintCaption(sb); Fb.push(sb);
      const ss = sampleAt(tex, C0.cx + 0.08 * W * t, C0.cy); for (let y = 0; y < Math.floor(ss.h * 0.55); y++) for (let x = 0; x < ss.w; x++) ss.d[y * ss.w + x] = 200; Fs.push(ss);
    }
    const rw = readFrames(Fw, { secs, text: { pieces: [{ from: 0, to: 5, kind: 'mark', box: { x: 0.83, y: 0.04, w: 0.14, h: 0.12 } }] } });
    const rc = readFrames(Fc, { secs, text: { pieces: [{ from: 0, to: 5, kind: 'caption', box: { x: 0.25, y: 0.78, w: 0.5, h: 0.14 } }] } });
    const rb = readFrames(Fb, { secs });
    const rs = readFrames(Fs, { secs });
    check('(j) real pan right with watermark stays camera', rw.shots[0].source === 'camera' && rw.shots[0].move === 'pan right', show('pan+watermark', rw, 'pan right'));
    check('(j) real pan right with caption stays camera', rc.shots[0].source === 'camera' && rc.shots[0].move === 'pan right', show('pan+caption', rc, 'pan right'));
    check('(j) real pan right with watermark and caption (no text read) stays camera', rb.shots[0].source === 'camera' && rb.shots[0].move === 'pan right', show('pan+both', rb, 'pan right'));
    check('(j) real pan right over low-texture sky stays camera', rs.shots[0].source === 'camera' && rs.shots[0].move === 'pan right', show('pan+sky', rs, 'pan right'));
  }
  {
    const Fl = [], Fp = [], secs = 5;
    for (let k = 0; k < rate * secs; k++) {
      const t = k / rate, hw = W / 2, hh = H / 2, dl = new Uint8Array(hw * hh), dp = new Uint8Array(hw * hh);
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        // Multi-directional flowing liquid (no net camera move)
        const ul = x + 3 * Math.sin(y / 9 + t * 2.1), vl = y + 3 * Math.cos(x / 9 - t * 1.9);
        dl[y * hw + x] = Math.round(tex[Math.max(0, Math.min(TH - 1, Math.floor(C0.cy + (vl - hh / 2) * 2))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(C0.cx + (ul - hw / 2) * 2)))]);
        // Flowing liquid under a real pan right
        const up = x + 0.08 * hw * t + 3 * Math.sin(y / 10 + t * 2), vp = y + 3 * Math.cos(x / 10 + t * 2);
        dp[y * hw + x] = Math.round(tex[Math.max(0, Math.min(TH - 1, Math.floor(C0.cy + (vp - hh / 2) * 2))) * TW + Math.max(0, Math.min(TW - 1, Math.floor(C0.cx + (up - hw / 2) * 2)))]);
      }
      Fl.push({ w: hw, h: hh, d: dl }); Fp.push({ w: hw, h: hh, d: dp });
    }
    const rl = readFrames(Fl, { secs }), rp = readFrames(Fp, { secs });
    check('(j) flowing liquid does not read as a camera move', rl.moving === 0, show('liquid', rl, 'static'));
    check('(j) real pan right over flowing liquid stays camera pan right', rp.shots[0].source === 'camera' && rp.shots[0].move === 'pan right', show('liquid+pan', rp, 'pan right'));
  }
  fs.rmSync(codecDir, { recursive: true, force: true });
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
