/**
 * People (bodies) beside faces (PLAN R-160): finding people in shots where no
 * face is visible — most commonly someone seen from behind or turned away —
 * with a lightweight object detector run by the plain-JS ONNX runner in
 * watchscale.mjs.
 *
 * Who asked: the shot scale read (watchscale.mjs) only looked for faces
 * (YuNet, plus the profile model in watchprofile.mjs). A person seen from
 * behind read as "no one in it", even when they filled the frame. The task
 * asks for a body detector run on the same decoded frames per shot: count of
 * people after non-max suppression, the largest body's height as a share of
 * the frame, and per clip the share of time with people.
 *
 * The model. NanoDet from opencv_zoo (Apache 2.0, 3.8 MB,
 * object_detection_nanodet_2022nov.onnx, fixed commit, SHA-256 checked and
 * cached beside the face model; REELREADER_PEOPLE_MODEL names a local copy on
 * an offline machine). Class 0 is person. It takes a 416x416 BGR image,
 * letterboxed (aspect ratio kept, padded with black before mean/std
 * subtraction), normalized with ImageNet BGR mean [103.53, 116.28, 123.675]
 * and std [57.375, 57.12, 58.395].
 *
 * Note on strides and decode. This pinned 2022nov export is the three-stride
 * graph (8, 16 and 32: 52x52, 26x26 and 13x13 grids at 416x416), with six
 * outputs: three sigmoid class tensors ([1, H*W, 80]) and three regression
 * distribution tensors ([1, H*W, 32], four sides times reg_max + 1 = 8 bins).
 * Each side distance is the expectation over the softmax of its 8 bins, times
 * the stride, measured from the cell centre ((col + 0.5) * stride,
 * (row + 0.5) * stride).
 *
 * Operators added to watchscale.mjs for this graph: LeakyRelu, Split
 * (multi-output), padded MaxPool, and bilinear Resize with pytorch_half_pixel
 * coordinates and an explicit sizes input. Channel shuffle transposes
 * ([0, 2, 1, 3, 4]) also gained a contiguous block-copy fast path there,
 * pointwise 1x1 convolutions run through a small WebAssembly 128-bit SIMD
 * kernel (with a plain JavaScript fallback), adjacent Conv + Relu/LeakyRelu
 * nodes fuse, and the 3x3 RGB stem, padded 3x3 MaxPool and Concat have fast
 * paths.
 *
 * Calibration and liquid art false alarms. Measured on the repository's
 * test images and made pictures (letterboxed BGR with zero padding before
 * mean/std subtraction):
 *   - scripts/testdata/portrait.jpg (260x330):          0.871
 *   - scripts/testdata/profile.jpg (180x320):           0.571
 *   - portrait pasted at face shares 0.45/0.28/0.16/0.085: 0.746/0.646/0.619/0.573
 *   - testsrc2 / noise / flat grey:                     0.153 / 0.076 / 0.020
 *   - mandelbrot / life / radial gradients:             0.147 / 0.039 / 0.057
 *   - made liquid textures (swirl, blobs, dark, marble, rings):
 *     0.340 / 0.231 / 0.481 / 0.392 / 0.300
 * So minScore 0.55 keeps portrait.jpg, profile.jpg and every tested pasted
 * scale while rejecting every made picture and made liquid-like texture with
 * margin (0.069 above 0.481).
 *
 * Known limit on real liquid light shows: on the skill's three real liquid
 * takes (skills/reelreader/testset/), NanoDet scored up to 0.800 on good-take
 * (13 s, a glowing round red/magenta dish on black), 0.558 on turned-take and
 * 0.699 on frozen-take. No score bar that keeps profile.jpg (0.571) rejects
 * good-take (0.800). For that reason bodies NEVER feed the liquid-or-general
 * vote (watchmode.mjs readMode calls faceShareOver, YuNet only), nor any
 * score calibrated on faces (hook face score, face screen time, head turn).
 *
 * Body-height shot scale lines and box aspect ratio. Measured on
 * portrait.jpg pasted into 640x360 at face shares 0.45, 0.28, 0.16 and 0.085,
 * the body box heights were 0.988, 0.818, 0.438 and 0.250 of the frame (2.2x
 * to 2.9x the face height), and their width-to-height ratios were 0.924,
 * 0.751, 0.772 and 0.754 (portrait.jpg itself is 0.770; profile.jpg is
 * 0.618). A body cut off by the frame's top or bottom edge cannot tell a
 * close shot from a full one by height alone: a standing man filling 99% of
 * the frame's height reads as narrow (width-to-height roughly 0.3 to 0.45),
 * whereas head and shoulders filling the frame are near 1 or wider. So
 * bodyScaleOf caps narrow boxes at full (ratio <= fullAspect, 0.5) and
 * intermediate torso boxes at medium close-up (ratio < closeAspect, 0.85),
 * while leaving head-and-shoulders boxes uncapped. A scale read from a body
 * is always labelled as such ("medium, from a body, no face showing").
 *
 * Persistence and cost. One 568x320 frame takes about 52 ms median (down from
 * about 318 ms before the WebAssembly SIMD pointwise kernel, Conv+LeakyRelu
 * fusion and the 3x3 stem/MaxPool/Concat fast paths). In general footage a
 * body counts for a shot only when bodies are found in at least half the
 * frames looked at in that shot, and in at least two frames where there are
 * two or more, keeping single-frame false alarms rare. In scaleRead, the body
 * detector runs only on frames where no face was found (a face already counts
 * as a person), so a talking-head clip pays no extra inference time; and when
 * the footage is read as liquid, the body detector is not loaded or run at
 * all, and design.json records why.
 */

import { modelBytes, readOnnx, runOnnx } from './watchscale.mjs';
import { defineWeights } from './watchweights.mjs';

export const PEOPLE_MODEL = Object.freeze({
  file: 'object_detection_nanodet_2022nov.onnx',
  url: 'https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/object_detection_nanodet/object_detection_nanodet_2022nov.onnx',
  sha256: '4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186',
  bytes: 3800954,
});

export const INPUT_SIZE = 416;
export const STRIDES = Object.freeze([8, 16, 32]);
export const REG_MAX = 7;
export const NUM_CLASSES = 80;
export const PERSON_CLASS = 0;
export const MEAN_BGR = Object.freeze([103.53, 116.28, 123.675]);
export const STD_BGR = Object.freeze([57.375, 57.12, 58.395]);

/**
 * Thresholds for the people detector, adjustable via `weights.people` in the
 * config (scripts/watchweights.mjs, docs/weights.md):
 * - on: run the body detector beside the face detector (false skips it);
 * - minScore: person-class confidence bar (0.55 sits above every made
 *   liquid-like texture tested, max 0.481, while keeping profile.jpg at 0.571);
 * - nmsIou: overlap threshold above which a weaker box is suppressed (0.45 is
 *   standard for person boxes that can stand closer together than faces);
 * - personShare: share of a shot's frames that must hold a body to count a
 *   person from bodies in that shot (matches scaleWeights().faceShare; at least
 *   two frames are required whenever a shot has two or more frames);
 * - from: body box height as a share of frame height where each shot scale
 *   begins (calibrated on portrait.jpg pasted at known face shares);
 * - fullAspect: width-to-height ratio at or below which a box is capped at
 *   full (standing bodies are about 0.3 to 0.45 wide for their height, while
 *   profile.jpg is 0.618 and portrait.jpg is 0.770);
 * - closeAspect: width-to-height ratio below which a box is capped at medium
 *   close-up (head and shoulders alone are near 1 or wider; pasted 0.45 is
 *   0.924, while a torso filling the frame height is narrower).
 */
export const peopleWeights = defineWeights('people', {
  on: true,
  minScore: 0.55,
  nmsIou: 0.45,
  personShare: 0.5,
  from: {
    extremeCloseUp: 0.96,
    closeUp: 0.9,
    mediumCloseUp: 0.7,
    medium: 0.4,
    full: 0.2,
  },
  fullAspect: 0.5,
  closeAspect: 0.85,
}, 'people (bodies) seen without a face: detector bars and body-height shot scale lines (watchpeople.mjs)');

export const PEOPLE = peopleWeights.defaults;

const scalesOf = from => Object.freeze([
  { name: 'extreme close-up', from: from.extremeCloseUp, coarse: 'close' },
  { name: 'close-up', from: from.closeUp, coarse: 'close' },
  { name: 'medium close-up', from: from.mediumCloseUp, coarse: 'medium' },
  { name: 'medium', from: from.medium, coarse: 'medium' },
  { name: 'full', from: from.full, coarse: 'wide' },
  { name: 'long', from: 0, coarse: 'wide' },
]);
let bodyScalesFor = peopleWeights.defaults.from, bodyScalesNow = scalesOf(bodyScalesFor);

/**
 * A body box's share of frame height (and optional width-to-height ratio) as
 * its shot scale name and coarse group. Narrow standing bodies are capped at
 * full and torso-proportioned boxes at medium close-up so a tall body cut off
 * by the top or bottom edge is not misnamed a close-up.
 */
export function bodyScaleOf(share, ratio = null) {
  if (!share) return { name: 'no person', coarse: 'wide' };
  const w = peopleWeights();
  if (w.from !== bodyScalesFor) { bodyScalesFor = w.from; bodyScalesNow = scalesOf(w.from); }
  let band = bodyScalesNow.find(s => share >= s.from);
  if (ratio != null && ratio > 0) {
    const cap = ratio <= w.fullAspect ? 'full' : ratio < w.closeAspect ? 'medium close-up' : null;
    if (cap) {
      const capIdx = bodyScalesNow.findIndex(s => s.name === cap);
      const bandIdx = bodyScalesNow.indexOf(band);
      if (capIdx > bandIdx) band = bodyScalesNow[capIdx];
    }
  }
  return band;
}

// ---------------------------------------------------------------- model loading

let loaded = null;
/** The people detector graph, read once per process. */
export async function loadPeople(opts = {}) {
  if (!loaded) {
    loaded = modelBytes({
      ...opts,
      model: PEOPLE_MODEL,
      envKey: 'REELREADER_PEOPLE_MODEL',
      what: 'the people model',
      off: 'set weights.people.on to false',
    }).then(b => readOnnx(b));
  }
  try { return await loaded; } catch (e) { loaded = null; throw e; }
}

// ---------------------------------------------------------------- preprocess & decode

/**
 * Preprocess an RGB frame (Buffer/Uint8Array of W*H*3) into a 1x3xSxS
 * Float32Array tensor: BGR channel order, aspect-ratio-preserving bilinear
 * letterbox centred in the square, padded with 0 before subtracting MEAN_BGR
 * and dividing by STD_BGR. Returns { tensor, scale, ox, oy }.
 */
export function preprocessFrame(px, W, H, size = INPUT_SIZE) {
  const plane = size * size;
  const data = new Float32Array(3 * plane);
  data.fill(-MEAN_BGR[0] / STD_BGR[0], 0, plane);
  data.fill(-MEAN_BGR[1] / STD_BGR[1], plane, 2 * plane);
  data.fill(-MEAN_BGR[2] / STD_BGR[2], 2 * plane, 3 * plane);
  const scale = Math.min(size / W, size / H);
  const dw = Math.max(1, Math.round(W * scale));
  const dh = Math.max(1, Math.round(H * scale));
  const ox = Math.floor((size - dw) / 2);
  const oy = Math.floor((size - dh) / 2);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(H - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(sy), y1 = Math.min(H - 1, y0 + 1), fy = sy - y0;
    const row0 = y0 * W * 3, row1 = y1 * W * 3;
    const diRow = (y + oy) * size + ox;
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(W - 1, Math.max(0, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(sx), x1 = Math.min(W - 1, x0 + 1), fx = sx - x0;
      const i00 = row0 + x0 * 3, i01 = row0 + x1 * 3;
      const i10 = row1 + x0 * 3, i11 = row1 + x1 * 3;
      const w00 = (1 - fx) * (1 - fy), w01 = fx * (1 - fy), w10 = (1 - fx) * fy, w11 = fx * fy;
      const b = px[i00 + 2] * w00 + px[i01 + 2] * w01 + px[i10 + 2] * w10 + px[i11 + 2] * w11;
      const gr = px[i00 + 1] * w00 + px[i01 + 1] * w01 + px[i10 + 1] * w10 + px[i11 + 1] * w11;
      const r = px[i00] * w00 + px[i01] * w01 + px[i10] * w10 + px[i11] * w11;
      const di = diRow + x;
      data[di] = (b - MEAN_BGR[0]) / STD_BGR[0];
      data[plane + di] = (gr - MEAN_BGR[1]) / STD_BGR[1];
      data[2 * plane + di] = (r - MEAN_BGR[2]) / STD_BGR[2];
    }
  }
  return { tensor: { shape: [1, 3, size, size], data }, scale, ox, oy };
}

/**
 * Distribution focal loss decode for one anchor cell: four sides (left, top,
 * right, bottom), each a softmax expectation over bins 0..regMax in stride
 * units.
 */
export function dflDecode(reg, offset, regMax = REG_MAX) {
  const bins = regMax + 1;
  const dists = [0, 0, 0, 0];
  for (let side = 0; side < 4; side++) {
    const off = offset + side * bins;
    let mx = -Infinity;
    for (let j = 0; j < bins; j++) if (reg[off + j] > mx) mx = reg[off + j];
    let sum = 0, ex = 0;
    for (let j = 0; j < bins; j++) {
      const e = Math.exp(reg[off + j] - mx);
      sum += e;
      ex += e * j;
    }
    dists[side] = ex / sum;
  }
  return dists;
}

const iou = (p, q) => {
  const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
  const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
  const i = ix * iy;
  const u = p.w * p.h + q.w * q.h - i;
  return u > 0 ? i / u : 0;
};

/** Non-maximum suppression: best score first, drop boxes overlapping a kept box past `iouBar`. */
export function nms(boxes, iouBar = peopleWeights().nmsIou) {
  const sorted = [...boxes].sort((p, q) => q.score - p.score);
  const kept = [];
  for (const b of sorted) if (kept.every(k => iou(k, b) <= iouBar)) kept.push(b);
  return kept;
}

/**
 * Decode NanoDet's outputs (a map of name -> { shape, data }) into person
 * boxes { x, y, w, h, score } in the original frame's pixels, best first.
 * Matches class and regression tensors by their last dimension and grid cell
 * count rather than hardcoded graph node names.
 */
export function decodeNanodet(outputs, {
  inputSize = INPUT_SIZE,
  strides = STRIDES,
  regMax = REG_MAX,
  numClasses = NUM_CLASSES,
  classId = PERSON_CLASS,
  scale = 1,
  ox = 0,
  oy = 0,
  W = inputSize,
  H = inputSize,
  minScore = peopleWeights().minScore,
  nmsIou = peopleWeights().nmsIou,
  best = false,
} = {}) {
  const tensors = Object.values(outputs);
  const regWidth = 4 * (regMax + 1);
  const found = [];
  let top = 0;
  for (const st of strides) {
    const cols = inputSize / st;
    const cells = cols * cols;
    const cls = tensors.find(t => t.shape?.[1] === cells && t.shape?.[2] === numClasses);
    const reg = tensors.find(t => t.shape?.[1] === cells && t.shape?.[2] === regWidth);
    if (!cls || !reg) continue;
    const cdata = cls.data, rdata = reg.data;
    for (let i = 0; i < cells; i++) {
      const score = cdata[i * numClasses + classId];
      if (score > top) top = score;
      if (score < minScore) continue;
      const row = Math.floor(i / cols), col = i % cols;
      const cx = (col + 0.5) * st, cy = (row + 0.5) * st;
      const [dl, dt, dr, db] = dflDecode(rdata, i * regWidth, regMax);
      const x0 = (cx - dl * st - ox) / scale;
      const y0 = (cy - dt * st - oy) / scale;
      const x1 = (cx + dr * st - ox) / scale;
      const y1 = (cy + db * st - oy) / scale;
      found.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, score });
    }
  }
  const kept = nms(found, nmsIou).map(f => {
    const x0 = Math.max(0, f.x), y0 = Math.max(0, f.y);
    const x1 = Math.min(W, f.x + f.w), y1 = Math.min(H, f.y + f.h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, score: f.score };
  }).filter(f => f.w > 0 && f.h > 0);
  return best ? { people: kept, top } : kept;
}

/** Detect people in one RGB frame (W*H*3). Returns boxes in frame pixels, best first. */
export function detectPeople(g, px, W, H, opts = {}) {
  const { tensor, scale, ox, oy } = preprocessFrame(px, W, H, INPUT_SIZE);
  const out = runOnnx(g, tensor);
  return decodeNanodet(out, { scale, ox, oy, W, H, ...opts });
}

// ---------------------------------------------------------------- per-shot & clip summary

const medianOf = arr => (arr.length % 2 ? arr[(arr.length - 1) / 2] : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2);

/**
 * Summarize people across the shots' already-decoded frames. A face already
 * counts as a person. Bodies count for a shot only when found in at least
 * `peopleWeights().personShare` of its frames, and at least two frames where
 * the shot has two or more, keeping single-frame false alarms rare.
 * `shots` is the shot list ({ n, start, length }); `perShot[s]` holds frames
 * with `{ H, faces, people }`.
 */
export function peopleRead(shots, perShot) {
  let total = 0, onScreen = 0, frames = 0, framesWithPerson = 0, framesWithFace = 0, seenFromBehindFrames = 0, mostPeople = 0;
  const rows = [];
  const bar = peopleWeights().personShare;
  for (let s = 0; s < shots.length; s++) {
    const fr = perShot[s] ?? [], len = shots[s].length;
    total += len;
    if (!fr.length) continue;
    const faceHit = fr.filter(f => f.faces?.length);
    const bodyHit = fr.filter(f => f.people?.length);
    const need = bar <= 0 ? 0 : Math.max(fr.length >= 2 ? 2 : 1, Math.ceil(fr.length * bar));
    const hasBodyEnough = bodyHit.length > 0 && bodyHit.length >= need;
    const noFaceBodyHit = hasBodyEnough ? bodyHit.filter(f => !f.faces?.length) : [];
    const personFrames = faceHit.length + noFaceBodyHit.length;
    frames += fr.length;
    framesWithPerson += personFrames;
    framesWithFace += faceHit.length;
    seenFromBehindFrames += noFaceBodyHit.length;
    onScreen += (personFrames / fr.length) * len;
    const peopleCount = Math.max(0, ...fr.map(f => Math.max(f.faces?.length ?? 0, hasBodyEnough ? (f.people?.length ?? 0) : 0)));
    if (peopleCount > mostPeople) mostPeople = peopleCount;
    const largest = hasBodyEnough ? bodyHit.map(f => f.people.reduce((a, b) => (b.h > a.h ? b : a))) : [];
    const shares = hasBodyEnough ? bodyHit.map((f, i) => largest[i].h / f.H).sort((a, b) => a - b) : [];
    const ratios = hasBodyEnough ? largest.filter(p => p.w > 0 && p.h > 0).map(p => p.w / p.h).sort((a, b) => a - b) : [];
    const body = shares.length ? medianOf(shares) : null;
    const bodyAspect = ratios.length ? medianOf(ratios) : null;
    rows.push({
      n: shots[s].n,
      peopleCount,
      body,
      bodyAspect,
      bodyIn: bodyHit.length / fr.length,
      seenFromBehind: hasBodyEnough && faceHit.length === 0,
    });
  }
  return {
    frames,
    framesWithPerson,
    framesWithFace,
    seenFromBehindFrames,
    timeShare: total ? onScreen / total : 0,
    personSeconds: onScreen,
    mostPeople,
    perShot: rows,
  };
}

const pct = v => `${Math.round(v * 100)}%`;

/** The summary's one line for the people read (empty when skipped for liquid footage). */
export function peopleLines(r) {
  if (!r || r.skipped) return [];
  if (r.error) return [`- people: not read, ${r.error}`];
  if (!r.frames) return [];
  const behind = r.seenFromBehindFrames ?? 0;
  const faceFrames = r.framesWithFace ?? (r.framesWithPerson - behind);
  const multi = r.mostPeople > 1 ? `, up to ${r.mostPeople} in a frame` : '';
  let how = '';
  if (r.framesWithPerson > 0) {
    if (faceFrames > 0 && behind > 0) how = `, ${faceFrames} by face and ${behind} by body with no face showing`;
    else if (faceFrames > 0) how = ', all by face';
    else how = behind === r.framesWithPerson
      ? ', all seen from behind or turned away (no face found)'
      : `, ${behind} seen from behind or turned away (no face found)`;
  }
  return [
    `- people: seen in ${pct(r.timeShare)} of the running time (${r.personSeconds.toFixed(1)} s; ${r.framesWithPerson} of ${r.frames} frames looked at have a person${how}${multi})`,
  ];
}
