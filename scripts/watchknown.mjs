/**
 * The known-answer reel (PLAN R-82): short clips made here, each with an
 * answer known before it is read, so every read reelreader makes can be
 * graded against the truth instead of against an eye.
 *
 *   import { makeKnownReel, gradeKnown, KNOWN_CLIPS } from 'reelreader/scripts/watchknown.mjs';
 *   const clips = await makeKnownReel(dir);              // writes the clips and answers.json
 *   const r = await watchVideo(clips[0].file, { out });  // read one
 *   const card = gradeKnown(r, clips[0]);                // one line per answer: truth, read, ok
 *
 * Why it exists. The owner asked (2026-11-29) for test footage with a
 * known answer: a planned pan, a push in, a held shot, a focus pull, cuts.
 * The idea comes from ChromaGlass, which grades its renderer against
 * reference renderers instead of trusting how a picture looks. The four
 * clips in skills/reelreader/testset have answers counted by eye (seven cuts
 * at these times, a freeze from 5 s to 10 s); the unit tests beside each
 * read hold its arithmetic to made numbers (watchcameratest.mjs makes a
 * camera over a texture, but reads it without a codec, at half size, through
 * the camera module alone). Neither asks the question a user asks: given a
 * file, does the whole read, from ffmpeg's decode to the summary, say what
 * happened? Here a camera is planned, a picture drawn for every frame,
 * encoded to H.264 the way a phone or an editor would, and then read end to
 * end by watchVideo, so the codec's blocks, the sampling, the cut finder,
 * the freeze finder and every later read stand between the plan and the
 * answer, as they do on real footage.
 *
 * Why made pictures and not footage. A real pan's speed is whatever the
 * operator's hand did: its true value is not known to better than a guess,
 * so a read can only be checked to "about right". A made pan moves a set
 * number of pixels a frame, a made dissolve has a set length, a made focus
 * pull blurs by a set radius, a click track has a set tempo. No footage needs
 * shooting, nothing is licensed, the reel is the same on every machine
 * (a seeded generator, no Math.random), and a clip can be made to the
 * edge of a read's bars on purpose. What made pictures cannot check is
 * whether a read means anything on real scenes (does a measured pan read
 * as the pan a viewer saw): that is the test set's job and the rated sets'.
 *
 * The world. A colour texture of soft discs and a few hard-edged bars, 1600
 * by 1000 pixels, with sensor grain added to every frame (two levels of
 * eight-bit grey, as a clean phone sensor in daylight) so a held shot is a
 * held shot and not a frozen one. A camera over it, set for every frame by
 * its centre, zoom and roll; the frame is drawn at 480 by 270 (the size the
 * test set's clips are stored at), four samples a pixel, 30 frames a second,
 * then optionally blurred (three box passes, which approach a Gaussian of the
 * radius asked for), tinted, scaled in brightness, joined to the next shot
 * by a hard cut or a dissolve, and encoded with libx264 at CRF 18. A clip
 * may carry a sound track made by ffmpeg itself (a click track, or silence).
 *
 * Each clip's `answer` names what the read must say. `gradeKnown` turns an
 * answer and a read into lines of truth against measure, with the tolerance
 * used and why. An answer marked `open` with a PLAN id is a read that is
 * known to miss today: it is graded and printed like the others, and the
 * test that uses this (watchknowntest.mjs) fails if it starts to pass, so
 * the PLAN item is closed the day it is fixed, not forgotten.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const KNOWN_W = 480, KNOWN_H = 270, KNOWN_FPS = 30;
const TW = 1600, TH = 1000;
const DEG = Math.PI / 180;

function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/**
 * The colour texture (RGB floats, TW×TH): a slow colour gradient under 1600
 * soft discs, 3 to 23 pixels across, each its own colour, and 40 hard-edged
 * bars, so the picture has both soft forms (for the flow and the camera) and
 * sharp edges (for focus). `grey` draws the same forms without colour, for a
 * shot whose hue is set by its tint alone.
 */
export function knownTexture(seed, { grey = false, flat = false, plain = false } = {}) {
  const r = rng(seed), t = new Float32Array(TW * TH * 3);
  const g0 = [r(), r(), r()].map(v => 0.6 + 0.8 * v);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const q = (y * TW + x) * 3, u = x / TW, v = y / TH;
    for (let c = 0; c < 3; c++) t[q + c] = 110 * (grey ? 1 : g0[c] * (0.8 + 0.4 * (c === 0 ? u : c === 1 ? v : 1 - u)));
  }
  // Surface texture everywhere: three octaves of smooth value noise, 4 to
  // 16 pixels across, ±20 levels each, as bark, cloth, skin or gravel give a
  // real picture. Without it the ground between the forms is one flat grey,
  // which no camera sees. `plain` leaves it out.
  if (!plain) for (const cell of [4, 8, 16]) {
    const gw = Math.ceil(TW / cell) + 2, gh = Math.ceil(TH / cell) + 2, g = Float32Array.from({ length: gw * gh }, () => (r() - 0.5) * 40);
    for (let y = 0; y < TH; y++) {
      const gy = y / cell, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < TW; x++) {
        const gx = x / cell, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx), p = y0 * gw + x0;
        const v = (g[p] * (1 - sx) + g[p + 1] * sx) * (1 - sy) + (g[p + gw] * (1 - sx) + g[p + gw + 1] * sx) * sy, q = (y * TW + x) * 3;
        t[q] += v; t[q + 1] += v; t[q + 2] += v;
      }
    }
  }
  for (let b = 0; b < 1600; b++) {
    const x0 = r() * TW, y0 = r() * TH, rad = 1.5 + r() * 10, a = (r() - 0.4) * 170;
    const col = grey ? [1, 1, 1] : [0.3 + r(), 0.3 + r(), 0.3 + r()];
    for (let y = Math.max(0, Math.floor(y0 - rad)); y < Math.min(TH, y0 + rad); y++) for (let x = Math.max(0, Math.floor(x0 - rad)); x < Math.min(TW, x0 + rad); x++) {
      const d2 = ((x - x0) ** 2 + (y - y0) ** 2) / (rad * rad);
      if (d2 < 1) { const q = (y * TW + x) * 3, w = a * (1 - d2); for (let c = 0; c < 3; c++) t[q + c] += w * col[c]; }
    }
  }
  // Large forms: the layout a real scene has (a sky, a wall, a figure), so
  // two shots differ at a glance and not only in their detail (a dissolve
  // between two textures of small discs alone, with no surface texture
  // either, was not found: the dissolve finder reads 32×18 thumbnails of
  // brightness, and those were alike). `flat` leaves them out.
  if (!flat) for (let b = 0; b < 7; b++) {
    const x0 = r() * TW, y0 = r() * TH, rx = 120 + r() * 300, ry = 80 + r() * 220, a = (r() - 0.5) * 140;
    for (let y = Math.max(0, Math.floor(y0 - ry)); y < Math.min(TH, y0 + ry); y++) for (let x = Math.max(0, Math.floor(x0 - rx)); x < Math.min(TW, x0 + rx); x++) {
      const d2 = ((x - x0) / rx) ** 2 + ((y - y0) / ry) ** 2;
      if (d2 < 1) { const q = (y * TW + x) * 3, w = a * Math.min(1, 3 * (1 - d2)); for (let c = 0; c < 3; c++) t[q + c] += w; }
    }
  }
  // Fine hard detail: strokes one or two pixels wide, as grass, text or
  // hair, so an in-focus plane is pin sharp (soft discs alone have no edge
  // finer than their own size, and read soft at any focus).
  for (let b = 0; b < 1500; b++) {
    const x0 = r() * TW, y0 = r() * TH, len = 6 + r() * 30, ang = r() * Math.PI, v = r() < 0.5 ? 70 : -70, wd = r() < 0.5 ? 1 : 2;
    for (let k = 0; k < len; k++) for (let o = 0; o < wd; o++) {
      const x = Math.round(x0 + k * Math.cos(ang) - o * Math.sin(ang)), y = Math.round(y0 + k * Math.sin(ang) + o * Math.cos(ang));
      if (x >= 0 && y >= 0 && x < TW && y < TH) { const q = (y * TW + x) * 3; for (let c = 0; c < 3; c++) t[q + c] += v; }
    }
  }
  for (let b = 0; b < 40; b++) {
    const x0 = r() * TW, y0 = r() * TH, bw = 6 + r() * 40, bh = 6 + r() * 40, a = (r() - 0.5) * 120;
    for (let y = Math.floor(y0); y < Math.min(TH, y0 + bh); y++) for (let x = Math.floor(x0); x < Math.min(TW, x0 + bw); x++) { const q = (y * TW + x) * 3; for (let c = 0; c < 3; c++) t[q + c] += a; }
  }
  for (let i = 0; i < t.length; i++) t[i] = Math.max(0, Math.min(255, t[i]));
  return t;
}

/** The camera's view: centre (cx, cy) in the texture, zoom z, roll th (radians, positive clockwise on screen). */
function view(t, { cx = TW / 2, cy = TH / 2, z = 1, th = 0 }, out) {
  const W = KNOWN_W, H = KNOWN_H, c = Math.cos(th), s = Math.sin(th);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const X = (x + ox - W / 2) / z, Y = (y + oy - H / 2) / z;
      const sx = cx + c * X - s * Y, sy = cy + s * X + c * Y;
      const x0 = Math.max(0, Math.min(TW - 2, Math.floor(sx))), y0 = Math.max(0, Math.min(TH - 2, Math.floor(sy)));
      const fx = sx - x0, fy = sy - y0, p = (y0 * TW + x0) * 3, P = p + TW * 3;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      r += t[p] * w00 + t[p + 3] * w10 + t[P] * w01 + t[P + 3] * w11;
      g += t[p + 1] * w00 + t[p + 4] * w10 + t[P + 1] * w01 + t[P + 4] * w11;
      b += t[p + 2] * w00 + t[p + 5] * w10 + t[P + 2] * w01 + t[P + 5] * w11;
    }
    const q = (y * W + x) * 3;
    out[q] = r / 4; out[q + 1] = g / 4; out[q + 2] = b / 4;
  }
  return out;
}

/**
 * A Gaussian blur of radius `sigma` pixels, as three box passes each way
 * (Kovesi's widths, "Fast almost-Gaussian filtering", 2010), on an RGB float
 * frame in place. Three passes are within 3% of the Gaussian's spread, and
 * cost the same at any radius, which a 6 s focus pull at 30 frames needs.
 */
export function boxBlur3(px, W, H, sigma) {
  if (!(sigma > 0.3)) return px;
  const n = 3, wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  const tmp = new Float32Array(px.length);
  const pass = (src, dst, rad, horiz) => {
    const len = horiz ? W : H, lines = horiz ? H : W, k = 1 / (2 * rad + 1);
    for (let l = 0; l < lines; l++) for (let c = 0; c < 3; c++) {
      const at = i => (horiz ? (l * W + Math.max(0, Math.min(W - 1, i))) : (Math.max(0, Math.min(H - 1, i)) * W + l)) * 3 + c;
      let acc = 0;
      for (let i = -rad; i <= rad; i++) acc += src[at(i)];
      for (let i = 0; i < len; i++) { dst[at(i)] = acc * k; acc += src[at(i + rad + 1)] - src[at(i - rad)]; }
    }
  };
  for (let i = 0; i < n; i++) {
    const rad = ((i < m ? wl : wl + 2) - 1) / 2;
    pass(px, tmp, rad, true); pass(tmp, px, rad, false);
  }
  return px;
}

// Camera paths, each a function of seconds into the shot.
const C0 = { cx: TW / 2, cy: TH / 2 };
const hand = t => ({ x: 2 * (Math.sin(7.1 * t) + Math.sin(11.3 * t + 1) + 0.6 * Math.sin(13.9 * t + 2)), y: 2 * (Math.sin(5.3 * t + 2) + Math.sin(13.7 * t) + 0.6 * Math.sin(9.1 * t + 4)) });
const still = () => ({ ...C0 });
const pan = pctPerS => t => ({ ...C0, cx: C0.cx + (pctPerS / 100) * KNOWN_W * t });
const tilt = pctPerS => t => ({ ...C0, cy: C0.cy - (pctPerS / 100) * KNOWN_W * t });
const push = perS => t => ({ ...C0, z: Math.exp(perS * t) });

/**
 * The clips. Each shot: `secs`, texture `seed`, camera `cam(t)`, and any of
 * `tint` (RGB multipliers), `gain(t)` (brightness), `blur(t)` (pixels),
 * `hold` ([from, to] seconds: the frame at `from` is shown until `to`, a
 * freeze), `contrast` (the picture's spread about its grey, 1 as made),
 * `plain` and `flat` (leave out the surface texture, the large forms), `split` (a second texture and blur for the right half: two depths).
 * `join` on a shot is how it meets the one before: 'cut' (default) or
 * { dissolve: seconds }. `sound` is 'clicks' (a click on every beat at `bpm`)
 * or 'silence' (a track of digital silence); none means no audio stream.
 */
export const KNOWN_CLIPS = [
  {
    name: 'held', about: 'a tripod shot held for 6 s: grain and a slow drift of light, no camera move, no cut',
    shots: [{ secs: 6, seed: 11, cam: still, gain: t => 1 + 0.03 * Math.sin(0.5 * t) }],
    answer: { shots: 1, cuts: [], moves: ['static'], handheld: [false], freezes: [] },
  },
  {
    name: 'pan-right', about: 'a tripod pan right at 10% of the frame width a second, 6 s',
    shots: [{ secs: 6, seed: 12, cam: pan(10) }],
    answer: { shots: 1, cuts: [], moves: ['pan right'], pan: [10], handheld: [false] },
  },
  {
    name: 'tilt-up', about: 'a tilt up at 6% of the frame width a second, 6 s',
    shots: [{ secs: 6, seed: 13, cam: tilt(6) }],
    answer: { shots: 1, moves: ['tilt up'], tilt: [6] },
  },
  {
    name: 'push-in', about: 'a push in, the picture growing 8% a second, 6 s',
    shots: [{ secs: 6, seed: 14, cam: push(0.08) }],
    answer: { shots: 1, cuts: [], moves: ['push in'], zoom: [0.08] },
  },
  {
    name: 'handheld', about: 'a hand-held camera aimed still: a wander of about 1.5% of the width at 0.8 to 2.2 Hz, 6 s',
    shots: [{ secs: 6, seed: 15, cam: t => { const j = hand(t); return { ...C0, cx: C0.cx + j.x, cy: C0.cy + j.y }; } }],
    answer: { shots: 1, moves: ['handheld, no move'], handheld: [true] },
  },
  {
    name: 'cuts', about: 'five shots, four hard cuts at 1.5, 3.0, 5.0 and 6.5 s, each shot its own picture and tint',
    shots: [
      { secs: 1.5, seed: 21, cam: still, tint: [1.1, 0.8, 0.7] },
      { secs: 1.5, seed: 22, cam: pan(6), tint: [0.7, 0.9, 1.2] },
      { secs: 2, seed: 23, cam: still, tint: [0.8, 1.15, 0.8] },
      { secs: 1.5, seed: 24, cam: still, tint: [1.2, 1.1, 0.6] },
      { secs: 1.5, seed: 25, cam: still, tint: [1, 0.75, 1.15] },
    ],
    answer: { shots: 5, cuts: [1.5, 3, 5, 6.5] },
  },
  {
    name: 'cuts-low', about: 'four held shots at 40% of the contrast (fog, a dim room), in like colours, cut at 1.5, 3 and 4.5 s',
    shots: [
      { secs: 1.5, seed: 26, cam: still, contrast: 0.4, tint: [1.05, 0.95, 0.9] },
      { secs: 1.5, seed: 27, cam: still, contrast: 0.4, tint: [0.95, 1, 1.05] },
      { secs: 1.5, seed: 28, cam: still, contrast: 0.4, tint: [1, 1.05, 0.95] },
      { secs: 1.5, seed: 29, cam: still, contrast: 0.4, tint: [1.05, 1, 1] },
    ],
    answer: { shots: 4, cuts: [1.5, 3, 4.5] },
  },
  {
    name: 'dissolve', about: 'two held shots joined by a 1 s dissolve centred on 4 s, then a hard cut at 6.5 s',
    shots: [
      { secs: 4, seed: 31, cam: still, tint: [1.15, 0.85, 0.7] },
      { secs: 2.5, seed: 32, cam: still, tint: [0.7, 0.9, 1.2], join: { dissolve: 1 } },
      { secs: 2, seed: 33, cam: still, tint: [0.85, 1.15, 0.8] },
    ],
    answer: { cuts: [6.5], dissolves: [{ from: 3.5, to: 4.5 }] },
  },
  {
    name: 'cuts-alike', about: 'three held shots of busy detail in near colours (rose-violet, then orange, then blue), cut at 2 and 4 s',
    shots: [
      { secs: 2, seed: 94, cam: still, tint: [1, 0.75, 1.15] },
      { secs: 2, seed: 95, cam: still, tint: [1.15, 0.8, 0.7] },
      { secs: 2, seed: 96, cam: still, tint: [0.7, 0.9, 1.2] },
    ],
    answer: { shots: 3, cuts: [2, 4] },
  },
  {
    name: 'freeze', about: 'a pan right at 8%/s whose picture freezes from 2.5 s to 5.5 s, then pans on, 8 s',
    shots: [{ secs: 8, seed: 41, cam: pan(8), hold: [2.5, 5.5] }],
    answer: { shots: 1, cuts: [], freezes: [{ from: 2.5, to: 5.5 }], open: { freezes: 'R-86' } },
  },
  {
    name: 'two-depths', about: 'a held shot of two planes: the left half pin sharp, the right half a second picture 3 px out of focus',
    shots: [{ secs: 4, seed: 51, cam: still, split: { seed: 52, blur: 3 } }],
    answer: { layers: 2, open: { layers: '47q-3' } },
  },
  {
    name: 'one-plane', about: 'the same framing with both halves sharp: one plane of focus',
    shots: [{ secs: 4, seed: 51, cam: still, split: { seed: 52, blur: 0 } }],
    answer: { layers: 1, open: { layers: '47q-3' } },
  },
  {
    name: 'focus-pull', about: 'a held shot whose focus is pulled off it: the blur growing evenly from 0 to 4 px over 6 s',
    shots: [{ secs: 6, seed: 61, cam: still, blur: t => (4 * t) / 6 }],
    answer: { focusPull: { from: 0, to: 4 }, open: { focusPull: 'R-85' } },
  },
  {
    name: 'exposure', about: 'a held shot brightening steadily from 40% to 130% of its exposure over 6 s (a lamp coming up)',
    shots: [{ secs: 6, seed: 71, cam: still, gain: t => 0.4 + (0.9 * t) / 6 }],
    answer: { lumRise: { from: 0.4, to: 1.3 } },
  },
  {
    name: 'flicker', about: 'a held shot whose light pulses ±12% at 2 Hz (a failing lamp), 6 s',
    shots: [{ secs: 6, seed: 72, cam: still, gain: t => 1 + 0.12 * Math.sin(2 * Math.PI * 2 * t) }],
    answer: { flicker: { amp: 0.12, hz: 2 } },
  },
  {
    name: 'orange', about: 'a held grey picture tinted orange (hue 30°), 4 s',
    shots: [{ secs: 4, seed: 81, cam: still, grey: true, tint: [1.35, 0.78, 0.25] }],
    answer: { hue: 'orange' },
  },
  {
    name: 'beat', about: 'a click on every beat at 120 bpm for 10 s, and a cut on every second beat (every 1 s)',
    sound: 'clicks', bpm: 120,
    shots: Array.from({ length: 10 }, (_, i) => ({ secs: 1, seed: 90 + i, cam: still, tint: [[1.2, 0.8, 0.6], [0.6, 0.85, 1.2], [0.8, 1.2, 0.7], [1.2, 0.7, 1.1], [0.7, 1.15, 1.15]][i % 5] })),
    answer: { shots: 10, bpm: 120, onBeat: 1 },
  },
  {
    name: 'silent', about: 'a pan right at 6%/s with a sound track of digital silence, 6 s',
    sound: 'silence',
    shots: [{ secs: 6, seed: 99, cam: pan(6) }],
    answer: { noSound: true, open: { noSound: 'R-73' } },
  },
];

/** Every shot's start, and the clip's length. */
function clipTimes(clip) {
  const starts = [0];
  for (const s of clip.shots) starts.push(starts[starts.length - 1] + s.secs);
  return { starts, secs: starts[starts.length - 1] };
}

/** One shot's frame at `t` seconds into it (RGB floats), before grain. */
function shotFrame(shot, t, texs, buf) {
  const tt = shot.hold && t >= shot.hold[0] && t < shot.hold[1] ? shot.hold[0] : t;
  view(texs.get(shot.seed), shot.cam(tt), buf);
  if (shot.split) {
    const right = view(texs.get(shot.split.seed), shot.cam(tt), new Float32Array(buf.length));
    boxBlur3(right, KNOWN_W, KNOWN_H, shot.split.blur);
    for (let y = 0; y < KNOWN_H; y++) for (let x = KNOWN_W / 2; x < KNOWN_W; x++) for (let c = 0; c < 3; c++) buf[(y * KNOWN_W + x) * 3 + c] = right[(y * KNOWN_W + x) * 3 + c];
  }
  const b = shot.blur ? shot.blur(tt) : 0;
  if (b) boxBlur3(buf, KNOWN_W, KNOWN_H, b);
  if (shot.contrast != null) for (let i = 0; i < buf.length; i++) buf[i] = 110 + shot.contrast * (buf[i] - 110);
  const g = shot.gain ? shot.gain(tt) : 1, tint = shot.tint || [1, 1, 1];
  if (g !== 1 || shot.tint) for (let i = 0; i < buf.length; i++) buf[i] *= g * tint[i % 3];
  return { frozen: tt !== t, buf };
}

/** Make one clip at `file` (an .mp4), with ffmpeg at `ff`. */
export async function makeClip(clip, file, { ff = 'ffmpeg' } = {}) {
  const W = KNOWN_W, H = KNOWN_H, FPS = KNOWN_FPS;
  const { starts, secs } = clipTimes(clip);
  const texs = new Map();
  for (const s of clip.shots) for (const seed of [s.seed, s.split?.seed].filter(v => v != null)) if (!texs.has(seed)) texs.set(seed, knownTexture(seed, { grey: !!s.grey, flat: !!s.flat, plain: !!s.plain }));
  const audio = clip.sound === 'clicks'
    ? ['-f', 'lavfi', '-i', `aevalsrc=0.8*sin(2*PI*1200*t)*exp(-80*mod(t\\,${60 / clip.bpm})):s=44100:d=${secs}`]
    : clip.sound === 'silence' ? ['-f', 'lavfi', '-i', `anullsrc=r=44100:cl=mono:d=${secs}`] : [];
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', ...audio,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-g', '60',
    ...(audio.length ? ['-c:a', 'aac', '-b:a', '96k', '-shortest'] : ['-an']), '-movflags', '+faststart', file];
  const p = spawn(ff, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => { p.on('error', rej); p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))); });
  const grain = rng(1000 + clip.name.length * 31 + clip.shots[0].seed);
  const A = new Float32Array(W * H * 3), B = new Float32Array(W * H * 3);
  let held = null;
  for (let f = 0; f < Math.round(FPS * secs); f++) {
    const t = f / FPS;
    let i = starts.findIndex((s, j) => t >= s - 1e-9 && t < starts[j + 1] - 1e-9);
    const shot = clip.shots[i];
    let { frozen } = shotFrame(shot, t - starts[i], texs, A);
    // A dissolve centred on the join: half its length out of the old shot
    // (which runs on past its end), half into the new (which starts early).
    const near = (k, side) => { const s = clip.shots[k]; return s?.join?.dissolve ? { k, d: s.join.dissolve, side } : null; };
    const dz = [near(i, 'in'), near(i + 1, 'out')].filter(Boolean).find(z => Math.abs(t - starts[z.k]) < z.d / 2);
    if (dz) {
      const a = (t - (starts[dz.k] - dz.d / 2)) / dz.d; // 0 all old, 1 all new
      const other = dz.side === 'in' ? dz.k - 1 : dz.k;
      shotFrame(clip.shots[other], t - starts[other], texs, B);
      const wNew = a, [oldF, newF] = dz.side === 'in' ? [B, A] : [A, B];
      for (let q = 0; q < A.length; q++) A[q] = oldF[q] * (1 - wNew) + newF[q] * wNew;
      frozen = false;
    }
    // A new buffer every frame: a stream keeps the buffer it was handed
    // until it is flushed, so one buffer written over would put the last
    // frame drawn in place of every frame still queued (the first version
    // did that, and a clip of five shots read as two and a still).
    let px;
    if (frozen && held) px = held;
    else {
      px = Buffer.alloc(W * H * 3);
      for (let q = 0; q < A.length; q++) px[q] = Math.max(0, Math.min(255, Math.round(A[q] + 2 * (grain() + grain() + grain() - 1.5) * 2)));
      held = frozen ? px : null;
    }
    if (!p.stdin.write(px)) await new Promise(r => p.stdin.once('drain', r));
  }
  p.stdin.end();
  await done;
  return { file, secs };
}

/** Make every clip (or those named in `only`) in `dir`, with answers.json beside them. */
export async function makeKnownReel(dir, { ff = 'ffmpeg', only = null } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const clip of KNOWN_CLIPS.filter(c => !only || only.includes(c.name))) {
    const file = path.join(dir, `${clip.name}.mp4`);
    const { secs } = await makeClip(clip, file, { ff });
    out.push({ name: clip.name, about: clip.about, file, secs, answer: clip.answer });
    // The cut key in the form `reelreader agree cuts --truth` reads (hard cuts
    // as times, dissolves as spans), for the clips that have joins to grade.
    if (clip.answer.cuts || clip.answer.dissolves) fs.writeFileSync(path.join(dir, `${clip.name}.key.json`), `${JSON.stringify({ cuts: [...(clip.answer.cuts || []), ...(clip.answer.dissolves || [])].sort((x, y) => (x.from ?? x) - (y.from ?? y)) })}\n`);
  }
  fs.writeFileSync(path.join(dir, 'answers.json'), `${JSON.stringify(out.map(({ file, ...c }) => ({ ...c, file: path.basename(file) })), null, 2)}\n`);
  return out;
}

const near = (a, b, tol) => a != null && Number.isFinite(a) && Math.abs(a - b) <= tol;
const f2 = v => (v == null || !Number.isFinite(v) ? '—' : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

/**
 * Grade a read (what watchVideo returned) against a clip's answer. Each line:
 * { clip, aspect, truth, got, tol, ok, open }. The tolerances, and why:
 *
 * - shots: exact. A cut is one sample changing several times more than its
 *   neighbours; a made cut between two different textures leaves no doubt.
 * - cuts: within 0.1 s. The cut finder refines to the frame (frameExact), so
 *   a tenth of a second is three frames' slack for the codec's first frame.
 * - dissolves: start and end within 0.3 s. A dissolve's ends are where the
 *   change rises above the take's own, which a slow mix crosses gradually.
 * - moves: the shot's move name exactly; rates within 15%. The camera test
 *   holds the module to 10% without a codec; the extra 5% is H.264's blocks
 *   and the full-size frame.
 * - freezes: start and end within 0.35 s (the freeze finder reads samples a
 *   tenth of a second apart and needs a run of them).
 * - layers: exact (the count of focus layers in the structure read).
 * - lumRise: the last second's mean brightness over the first second's
 *   within 15% of the planned ratio (a gamma and a clip at 255 bend it).
 * - flicker: the quality read's flicker above three times the held clip's
 *   (given as `heldFlicker`), and its own value printed.
 * - hue: the strongest hue name.
 * - bpm: within 2 bpm; onBeat: every cut on a beat.
 * - focusPull: a read of blur over time that rises from the first second to
 *   the last; none exists yet (open).
 * - noSound: no line of the summary about music, beat or loudness.
 */
export function gradeKnown(r, clip, { heldFlicker = null, summary = '' } = {}) {
  const a = clip.answer, L = [], name = clip.name;
  const add = (aspect, truth, got, ok, tol = '') => L.push({ clip: name, aspect, truth, got, tol, ok: !!ok, open: a.open?.[aspect.split(' ')[0]] || null });
  const cam = r.camera?.shots || [];
  if (a.shots != null) add('shots', a.shots, r.shots?.count, r.shots?.count === a.shots, 'exact');
  if (a.cuts) {
    const got = (r.shots?.shots || []).slice(1).filter(s => s.startsWith !== 'dissolve').map(s => s.start);
    add('cuts', a.cuts.join(', ') || 'none', got.map(f2).join(', ') || 'none', got.length === a.cuts.length && a.cuts.every((c, i) => near(got[i], c, 0.1)), '0.1 s');
  }
  if (a.dissolves) {
    const d = r.dissolves || []; // in seconds (the read keeps sample indices; the caller turns them to times)
    add('dissolves', a.dissolves.map(v => `${v.from}–${v.to}`).join(', '), d.map(v => `${f2(v.from)}–${f2(v.to)}`).join(', ') || 'none',
      d.length === a.dissolves.length && a.dissolves.every((v, i) => near(d[i].from, v.from, 0.3) && near(d[i].to, v.to, 0.3)), '0.3 s');
  }
  if (a.moves) add('moves', a.moves.join('; '), cam.map(s => s.move).join('; '), cam.length === a.moves.length && a.moves.every((m, i) => cam[i].move === m), 'exact');
  for (const [k, sign, unit] of [['pan', -1, '%/s'], ['tilt', 1, '%/s'], ['zoom', 1, '/s']]) {
    if (!a[k]) continue;
    const got = cam.map(s => (s[k] == null ? null : sign * s[k]));
    add(k, a[k].map(v => `${v}${unit}`).join(', '), got.map(v => `${f2(v)}${unit}`).join(', '), got.length === a[k].length && a[k].every((v, i) => near(got[i], v, 0.15 * Math.abs(v))), '15%');
  }
  if (a.handheld) add('handheld', a.handheld.join(', '), cam.map(s => s.handheld).join(', '), cam.length === a.handheld.length && a.handheld.every((h, i) => cam[i].handheld === h), 'exact');
  if (a.freezes) {
    const fz = r.freezes || [];
    add('freezes', a.freezes.map(v => `${v.from}–${v.to}`).join(', ') || 'none', fz.map(v => `${f2(v.from)}–${f2(v.to)}`).join(', ') || 'none',
      fz.length === a.freezes.length && a.freezes.every((v, i) => near(fz[i].from, v.from, 0.35) && near(fz[i].to, v.to, 0.35)), '0.35 s');
  }
  if (a.layers != null) { const n = r.design?.structure?.layers?.count; add('layers', a.layers, n, n === a.layers, 'exact'); }
  if (a.lumRise) {
    const rows = r.rows || [], span = r.span || 0;
    const mean = (lo, hi) => { const v = rows.filter(w => w.t >= lo && w.t < hi).map(w => w.lum); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
    const first = mean(0, 1), last = mean(span - 1, span + 1);
    // The plan's ratio is of the exposure at the middle of each second: 0.4
    // + 0.15·0.5 and 0.4 + 0.15·5.5 for the 0.4 to 1.3 ramp over 6 s.
    const lo = a.lumRise.from + (a.lumRise.to - a.lumRise.from) * (0.5 / span), hi = a.lumRise.from + (a.lumRise.to - a.lumRise.from) * ((span - 0.5) / span);
    const ratio = first && last ? last / first : null, truth = hi / lo;
    add('lumRise', `×${f2(truth)}`, `×${f2(ratio)}`, near(ratio, truth, 0.15 * truth), '15%');
  }
  if (a.flicker) {
    const fl = r.design?.quality?.flicker;
    add('flicker', heldFlicker != null ? `over 3× the held shot's ${f2(heldFlicker)}` : 'raised', f2(fl), heldFlicker != null && fl > 3 * heldFlicker, '×3');
  }
  if (a.hue) { const h = r.design?.hues?.[0]?.[0]; add('hue', a.hue, h, h === a.hue, 'exact'); }
  if (a.bpm) { const b = r.shots?.beat?.bpm; add('bpm', a.bpm, f2(b), near(b, a.bpm, 2), '2 bpm'); }
  if (a.onBeat) { const o = r.shots?.onBeat; add('onBeat', 'every cut', o ? `${o.on} of ${o.of}` : 'none', o && o.of > 0 && o.on === o.of, 'exact'); }
  if (a.focusPull) {
    const fp = r.design?.quality?.blurTrend ?? null;
    add('focusPull', `blur ${a.focusPull.from} → ${a.focusPull.to} px over the shot`, fp == null ? 'no read of blur over time' : JSON.stringify(fp), fp != null && fp.rise > 0, 'rises');
  }
  if (a.noSound) {
    // Table rows (the per-sample numbers) are data, not sentences; a line that
    // says there is no beat or no sound is the right answer, not a miss.
    const bad = summary.split('\n').filter(l => !l.trim().startsWith('|') && /music|beat|loudness|loud /i.test(l) && !/no sound|silent|no audio|no steady beat/i.test(l));
    add('noSound', 'no sentence about music, beat or loudness', bad.length ? bad.map(l => l.trim().slice(0, 90)).join(' | ') : 'none', !bad.length, 'none');
  }
  return L;
}

/** The scorecard as a Markdown table. */
export function knownTable(lines) {
  const rows = lines.map(l => `| ${l.clip} | ${l.aspect} | ${l.truth} | ${String(l.got ?? '—').replace(/\|/g, '/')} | ${l.tol} | ${l.ok ? 'right' : l.open ? `open (${l.open})` : 'WRONG'} |`);
  return ['| Clip | Read | Truth | Measured | Tolerance | Verdict |', '|---|---|---|---|---|---|', ...rows].join('\n');
}
