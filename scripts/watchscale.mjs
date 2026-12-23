/**
 * Shot scale from faces (PLAN R-11): whether each shot is a close-up, a
 * medium shot or a wide one, read from the size of the largest face in it.
 * Beside watch.mjs, which hands it the shot list (scripts/watchshots.mjs) and
 * how to decode the picture again.
 *
 * Who asked: shot scale is the shot measure film studies uses most (the
 * apparent distance of the camera from its subject: docs/narrative.md, and
 * the Cinescale set of 792 000 graded frames). Editors cut from wide to close
 * to bring an audience in, and a short that lives in close-ups feels unlike
 * one that watches from across the room. None of reelreader's other reads can
 * see it: the structure read's focus layers tell a large sharp subject on a
 * soft ground, which a close-up often is and a macro shot of a flower also is.
 * What tells a close-up from a wide shot of a person is how big the person's
 * face is in the frame, and that needs a face detector. The owner approved an
 * optional detection model for it (2026-11-28), on the condition that
 * `npx reelreader` installs nothing extra.
 *
 * The detector. YuNet (Wu, Peng and Yu 2023, "YuNet: a tiny millisecond-level
 * face detector"), from the OpenCV model zoo, MIT licence: 53 000 weights,
 * 227 KB, trained on WIDER Face: the smallest detector in common use that
 * holds up on small faces. The usual way to run an .onnx model
 * from Node is onnxruntime-node, and it was tried first: its install is 566 MB
 * (the native library for every platform, and on Linux the CUDA and TensorRT
 * providers), which is no way to add one measure to a tool whose install is a
 * few hundred kilobytes. YuNet's graph uses eight operators (Conv with groups,
 * Relu, MaxPool, nearest Resize, Add, Transpose, Reshape, Sigmoid), so this
 * file reads the .onnx file itself (a protobuf, decoded below in fifty lines)
 * and runs those eight in plain JavaScript. Its outputs were held against
 * onnxruntime's on the same 640x640 input while this was written: the largest
 * difference over all twelve outputs was 6e-6 (float sums in another order),
 * and the test holds the face it finds on the test portrait to onnxruntime's
 * box within half a pixel. It runs a 576x320 frame in about 0.3 s on one core
 * of the cloud machine this was written on; the pointwise convolutions are most of that,
 * and are summed four output channels at a time over blocks of the picture,
 * which took a frame from 0.42 s to 0.27 s.
 *
 * The model is fetched on first use, not shipped: from the OpenCV model zoo
 * at a fixed commit, checked against its SHA-256 before it is used, and kept
 * in the user's cache folder (REELREADER_CACHE, else XDG_CACHE_HOME or
 * ~/Library/Caches on a Mac or ~/.cache, then reelreader/). REELREADER_FACE_MODEL
 * names a copy already on disk (an offline machine). With no copy and no
 * network the read says so and the rest of the run goes on. `--no-faces`
 * skips it.
 *
 * The scale. A face box from YuNet runs from the brow to the chin and is
 * about 0.7 of the head's height (measured on the test portrait: box 112 px,
 * crown of the hair to chin about 165 px). A standing adult is about 7.5
 * heads tall. So, with a little room above the head as framing gives it, the
 * face box's share of the frame's height in each of the shots a shot list
 * names is about:
 *
 *   extreme close-up   the face alone, cut by the frame        0.6 and over
 *   close-up           head and neck, about 1.5 heads (0.47)    0.35 to 0.6
 *   medium close-up    head to chest, about 2.5 heads (0.28)    0.22 to 0.35
 *   medium             head to waist, about 3.9 heads (0.18)    0.12 to 0.22
 *   full               the whole body, about 8.5 heads (0.08)   0.05 to 0.12
 *   long               the body small in its place              under 0.05
 *
 * (0.7 over the heads shown, framing room in; each line drawn at the
 * geometric mean of the two shots beside it, rounded.) These are the
 * conventions of a shot list, not a measured boundary: shots are graded by
 * eye, and two graders part at the edges. So each shot also keeps its face's
 * share as a number. The three coarse names the summary counts are close (extreme
 * close-up and close-up), medium (medium close-up and medium) and wide (full,
 * long, and a shot with no face in it).
 *
 * What it cannot see. A shot with no face reads "wide, or no one in it":
 * a landscape, a hand at work, an animal, a product on a table and an empty
 * room are all faceless, and the detector does not say which. A face turned
 * away, in profile past about 60 degrees or under a mask is often missed by
 * YuNet; where it finds none, a second model looks for a profile
 * (watchprofile.mjs, R-186), and a face seen only from behind is still
 * missed. A
 * painted, drawn or animated face is found when it is drawn like a face and
 * missed when it is not. An extreme close-up whose frame cuts off the chin or
 * brow is often missed too, and then reads "no face": the summary says so when
 * it prints a count of those. The read finds that a face is there and how big;
 * it never says whose face it is, and keeps nothing of it.
 *
 * Which frames. Three to a shot, at a quarter, a half and three quarters of
 * its length (one for a shot under half a second), decoded in one pass at 320
 * pixels high. On the test portrait the smallest face found at that height is
 * about 6% of it (under 20 px: at 5% the score falls to 0.42, at 6% it is
 * 0.81), and faces under 8% read up to an eighth small. So a long shot mostly
 * reads "no face", which is wide all the same; decoding at 448 finds faces
 * down to 4% for 1.8 times the time, and was left for when a long shot needs
 * telling from an empty one. A shot's face is the largest face in each of its
 * frames, and the shot's share is the median of those over the frames where
 * one was found; a face found in fewer than half the frames (a passer-by, or
 * one false find) does not make the shot a close-up.
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { anyOf } from './watchffmpeg.mjs';
import { faceRead, faceLines, headTurn, loadExpressions } from './watchfaces.mjs';
import { defineWeights } from './watchweights.mjs';
import { confirmProfiles, loadProfile, profilePass, profileWeights } from './watchprofile.mjs';
import { bodyScaleOf, detectPeople, loadPeople, peopleLines, peopleRead, peopleWeights } from './watchpeople.mjs';

export const MODEL = Object.freeze({
  file: 'face_detection_yunet_2023mar.onnx',
  url: 'https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet/face_detection_yunet_2023mar.onnx',
  sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  bytes: 232589,
});
/** The input height every frame is decoded at (a multiple of 32, as YuNet's three strides need). */
export const INPUT_H = 320;
/** A find counts as a face at this score and over. OpenCV's own example uses 0.9; 0.75 keeps small faces in wide shots, and a false find is held off by needing half a shot's frames. */
/**
 * The read's bars, adjustable through the config's `weights.scale`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): the detector's
 * score and overlap bars, the share of a shot's frames that must hold a face,
 * and the face height (a share of the frame's) where each shot size begins.
 * MIN_SCORE, NMS_IOU and SCALES are the defaults, the package's API.
 */
export const scaleWeights = defineWeights('scale', {
  minScore: 0.75, nmsIou: 0.3, faceShare: 0.5, every: 1, maxFrames: 300,
  from: { extremeCloseUp: 0.6, closeUp: 0.35, mediumCloseUp: 0.22, medium: 0.12, full: 0.05 },
}, 'shot size from faces: the detector\'s bars and where each size begins (watchscale.mjs)');
export const MIN_SCORE = scaleWeights.defaults.minScore;
export const NMS_IOU = scaleWeights.defaults.nmsIou;
const scalesOf = from => Object.freeze([
  { name: 'extreme close-up', from: from.extremeCloseUp, coarse: 'close' },
  { name: 'close-up', from: from.closeUp, coarse: 'close' },
  { name: 'medium close-up', from: from.mediumCloseUp, coarse: 'medium' },
  { name: 'medium', from: from.medium, coarse: 'medium' },
  { name: 'full', from: from.full, coarse: 'wide' },
  { name: 'long', from: 0, coarse: 'wide' },
]);
/** The face box's share of the frame's height where each shot begins (see the header). */
export const SCALES = scalesOf(scaleWeights.defaults.from);
let scalesFor = scaleWeights.defaults.from, scalesNow = SCALES;

/** A face box's share of the frame's height as its shot's name, coarse name and all. Null or 0 for no face. */
export function scaleOf(share) {
  if (!share) return { name: 'no face', coarse: 'wide' };
  const from = scaleWeights().from;
  if (from !== scalesFor) { scalesFor = from; scalesNow = scalesOf(from); }
  return scalesNow.find(s => share >= s.from);
}

// ---------------------------------------------------------------- the model file

/** The cache folder this machine keeps the model in. */
export function cacheDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.REELREADER_CACHE) return env.REELREADER_CACHE;
  if (env.XDG_CACHE_HOME) return path.join(env.XDG_CACHE_HOME, 'reelreader');
  return path.join(home, platform === 'darwin' ? 'Library/Caches' : '.cache', 'reelreader');
}

const sha = b => crypto.createHash('sha256').update(b).digest('hex');

/**
 * The model's bytes: REELREADER_FACE_MODEL if set, else the cached copy, else
 * fetched once and cached. Every copy is checked against MODEL.sha256; a copy
 * that fails is never used (a cached one is fetched again). Throws with a
 * sentence the summary can print when there is none to be had.
 */
export async function modelBytes({ env = process.env, fetcher = globalThis.fetch, model = MODEL, envKey = 'REELREADER_FACE_MODEL', what = 'the face model', off = '--no-faces' } = {}) {
  // `model`, `envKey`, `what` and `off` let the expression read
  // (watchfaces.mjs) fetch its own model by the same rules.
  if (env[envKey]) {
    const b = fs.readFileSync(env[envKey]);
    if (sha(b) !== model.sha256) throw new Error(`${envKey} is not ${model.file} (its SHA-256 differs)`);
    return b;
  }
  const dir = cacheDir(env), file = path.join(dir, model.file);
  if (fs.existsSync(file)) { const b = fs.readFileSync(file); if (sha(b) === model.sha256) return b; }
  let b;
  try {
    const r = await fetcher(model.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    b = Buffer.from(await r.arrayBuffer());
  } catch (e) { throw new Error(`could not fetch ${what} (${e.cause?.code ?? e.message}); set ${envKey} to a copy of ${model.file}, or ${off === '--no-faces' ? 'pass --no-faces' : off}`); }
  if (sha(b) !== model.sha256) throw new Error(`${what} fetched does not match its SHA-256, so it was not used`);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file); } catch { /* an unwritable cache only costs a fetch next time */ }
  return b;
}

// ---------------------------------------------------------------- reading .onnx

/** The fields of one protobuf message: [field number, wire type, value] with lengths as subarrays. */
function* fields(buf) {
  let i = 0;
  const varint = () => {
    let v = 0, mul = 1, b;
    do { b = buf[i++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
    return v;
  };
  while (i < buf.length) {
    const key = varint(), f = Math.floor(key / 8), wt = key & 7;
    if (wt === 0) yield [f, wt, varint()];
    else if (wt === 1) { yield [f, wt, buf.subarray(i, i + 8)]; i += 8; }
    else if (wt === 2) { const n = varint(); yield [f, wt, buf.subarray(i, i + n)]; i += n; }
    else if (wt === 5) { yield [f, wt, buf.subarray(i, i + 4)]; i += 4; }
    else throw new Error(`protobuf wire type ${wt} not read`);
  }
}

/** Packed or single varints (int64 fields as numbers: shapes and attributes here are small). */
const signed = x => (x >= 2 ** 63 ? x - 2 ** 64 : x);
function ints(wt, v) {
  if (wt === 0) return [signed(v)];
  const out = []; let i = 0;
  while (i < v.length) {
    let x = 0, mul = 1, b;
    do { b = v[i++]; x += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
    out.push(signed(x));
  }
  return out;
}
const str = v => Buffer.from(v).toString('utf8');
const f32 = v => new Float32Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.length));

function tensorOf(buf) {
  const t = { name: '', dims: [], type: 0, data: null }; let floats = null, i64 = null, raw = null;
  for (const [f, wt, v] of fields(buf)) {
    if (f === 1) t.dims.push(...ints(wt, v));
    else if (f === 2) t.type = v;
    else if (f === 4) floats = f32(v);
    else if (f === 7) i64 = ints(wt, v);
    else if (f === 8) t.name = str(v);
    else if (f === 9) raw = v;
  }
  if (t.type === 1) t.data = raw ? f32(raw) : (floats ?? new Float32Array(0));
  else if (t.type === 7) t.data = raw ? Array.from({ length: raw.length / 8 }, (_, k) => Number(Buffer.from(raw).readBigInt64LE(k * 8))) : (i64 ?? []);
  else throw new Error(`tensor ${t.name}: data type ${t.type} not read`);
  return t;
}

function attrOf(buf) {
  const a = { name: '', value: null }; const list = [];
  for (const [f, wt, v] of fields(buf)) {
    if (f === 1) a.name = str(v);
    else if (f === 2) a.value = f32(v)[0];
    else if (f === 3) a.value = ints(wt, v)[0];
    else if (f === 4) a.value = str(v);
    else if (f === 5) a.value = tensorOf(v);
    else if (f === 7) list.push(...f32(v));
    else if (f === 8) list.push(...ints(wt, v));
  }
  if (a.value == null) a.value = list;
  return a;
}

/** An .onnx file as { nodes, init, inputs, outputs }: only what running it here needs. */
export function readOnnx(bytes) {
  let graph = null;
  for (const [f, , v] of fields(bytes)) if (f === 7) graph = v;
  if (!graph) throw new Error('no graph in the .onnx file');
  const g = { nodes: [], init: new Map(), inputs: [], outputs: [] };
  const valueName = v => { for (const [f, , x] of fields(v)) if (f === 1) return str(x); return ''; };
  for (const [f, , v] of fields(graph)) {
    if (f === 1) {
      const n = { op: '', inputs: [], outputs: [], attrs: {} };
      for (const [nf, , nv] of fields(v)) {
        if (nf === 1) n.inputs.push(str(nv));
        else if (nf === 2) n.outputs.push(str(nv));
        else if (nf === 4) n.op = str(nv);
        else if (nf === 5) { const a = attrOf(nv); n.attrs[a.name] = a.value; }
      }
      g.nodes.push(n);
    } else if (f === 5) { const t = tensorOf(v); g.init.set(t.name, t); }
    else if (f === 11) g.inputs.push(valueName(v));
    else if (f === 12) g.outputs.push(valueName(v));
  }
  return g;
}

// ---------------------------------------------------------------- running it

/** A tensor: shape and a Float32Array, batch of one, channels first. */
const T = (shape, data = new Float32Array(shape.reduce((a, b) => a * b, 1))) => ({ shape, data });

function conv(x, w, b, at) {
  const [, C, H, W] = x.shape, [M, Cg, KH, KW] = w.dims;
  const g = at.group ?? 1, [sh, sw] = at.strides ?? [1, 1], [pt, pl] = at.pads ?? [0, 0, 0, 0];
  // Dilation (a kernel spread over every dh-th row, dw-th column) is the
  // profile model's (watchprofile.mjs: its receptive-field block has three
  // branches at 2, 3 and 5); YuNet's and the expression model's are all 1.
  const [dh, dw] = at.dilations ?? [1, 1];
  const pb = (at.pads ?? [0, 0, 0, 0])[2], pr = (at.pads ?? [0, 0, 0, 0])[3];
  const OH = Math.floor((H + pt + pb - (KH - 1) * dh - 1) / sh) + 1, OW = Math.floor((W + pl + pr - (KW - 1) * dw - 1) / sw) + 1;
  const y = T([1, M, OH, OW]), X = x.data, Y = y.data, Wt = w.data, Mg = M / g, plane = OH * OW;
  if (C !== Cg * g) throw new Error('Conv channels do not match');
  if (KH === 1 && KW === 1 && sh === 1 && sw === 1 && pt === 0 && pl === 0 && g === 1) {
    // A pointwise Conv is a matrix product; done in blocks of the picture so
    // the block being summed stays in the processor's nearest cache (three
    // times faster than whole planes at 576x320).
    const B = 512, acc = new Float32Array(4 * B);
    for (let m0 = 0; m0 < M; m0 += 4) {
      const mn = Math.min(4, M - m0);
      for (let p0 = 0; p0 < plane; p0 += B) {
        const n = Math.min(B, plane - p0);
        // Four output channels at once: each input value is read once for four sums.
        for (let j = 0; j < 4; j++) acc.fill(j < mn && b ? b.data[m0 + j] : 0, j * B, j * B + n);
        for (let c = 0; c < C; c++) {
          const k0 = Wt[m0 * C + c], k1 = mn > 1 ? Wt[(m0 + 1) * C + c] : 0, k2 = mn > 2 ? Wt[(m0 + 2) * C + c] : 0, k3 = mn > 3 ? Wt[(m0 + 3) * C + c] : 0;
          const xin = c * plane + p0;
          for (let p = 0; p < n; p++) {
            const v = X[xin + p];
            acc[p] += k0 * v; acc[B + p] += k1 * v; acc[2 * B + p] += k2 * v; acc[3 * B + p] += k3 * v;
          }
        }
        for (let j = 0; j < mn; j++) Y.set(acc.subarray(j * B, j * B + n), (m0 + j) * plane + p0);
      }
    }
    return y;
  }
  if (g === C && M === C && Cg === 1 && KH === 3 && KW === 3 && dh === 1 && dw === 1 && pt === 1 && pl === 1 && pb === 1 && pr === 1) {
    // A depthwise 3x3 (every channel its own kernel): each plane copied once
    // into a frame one pixel wider all round, so the nine taps need no edge
    // tests. Both face models are mostly this and the pointwise Conv above;
    // on YuNet's 576x320 these went from 56 to about 25 ms a frame (R-186,
    // when the second face model made the read's cost matter again).
    const PW = W + 2, pad = new Float32Array((H + 2) * PW);
    for (let c = 0; c < C; c++) {
      for (let yy = 0; yy < H; yy++) pad.set(X.subarray((c * H + yy) * W, (c * H + yy + 1) * W), (yy + 1) * PW + 1);
      const k = Wt.subarray(c * 9, c * 9 + 9), bias = b ? b.data[c] : 0, base = c * plane;
      const [k0, k1, k2, k3, k4, k5, k6, k7, k8] = k;
      for (let oy = 0; oy < OH; oy++) {
        const r0 = oy * sh * PW, r1 = r0 + PW, r2 = r1 + PW, orow = base + oy * OW;
        for (let ox = 0; ox < OW; ox++) {
          const i = ox * sw;
          Y[orow + ox] = bias + k0 * pad[r0 + i] + k1 * pad[r0 + i + 1] + k2 * pad[r0 + i + 2]
            + k3 * pad[r1 + i] + k4 * pad[r1 + i + 1] + k5 * pad[r1 + i + 2]
            + k6 * pad[r2 + i] + k7 * pad[r2 + i + 1] + k8 * pad[r2 + i + 2];
        }
      }
    }
    return y;
  }
  for (let m = 0; m < M; m++) {
    const base = m * plane, bias = b ? b.data[m] : 0;
    Y.fill(bias, base, base + plane);
    const c0 = Math.floor(m / Mg) * Cg;
    for (let c = 0; c < Cg; c++) {
      const xin = (c0 + c) * H * W;
      for (let ky = 0; ky < KH; ky++) for (let kx = 0; kx < KW; kx++) {
        const k = Wt[((m * Cg + c) * KH + ky) * KW + kx];
        if (k === 0) continue;
        // The output columns whose input column lands inside the picture.
        const kxd = kx * dw, kyd = ky * dh;
        const ox0 = Math.max(0, Math.ceil((pl - kxd) / sw)), ox1 = Math.min(OW, Math.floor((W - 1 + pl - kxd) / sw) + 1);
        for (let oy = 0; oy < OH; oy++) {
          const iy = oy * sh - pt + kyd;
          if (iy < 0 || iy >= H) continue;
          const row = xin + iy * W - pl + kxd, orow = base + oy * OW;
          for (let ox = ox0; ox < ox1; ox++) Y[orow + ox] += k * X[row + ox * sw];
        }
      }
    }
  }
  return y;
}

function maxPool(x, at) {
  const [, C, H, W] = x.shape, [kh, kw] = at.kernel_shape, [sh, sw] = at.strides ?? [kh, kw];
  const [pt, pl, pb, pr] = at.pads ?? [0, 0, 0, 0];
  if (at.ceil_mode) throw new Error('MaxPool with ceil_mode not run here');
  const OH = Math.floor((H + pt + pb - kh) / sh) + 1, OW = Math.floor((W + pl + pr - kw) / sw) + 1, y = T([1, C, OH, OW]);
  // Out-of-bounds taps are skipped (ONNX MaxPool pads with -Infinity).
  for (let c = 0; c < C; c++) for (let oy = 0; oy < OH; oy++) for (let ox = 0; ox < OW; ox++) {
    let m = -Infinity;
    for (let ky = 0; ky < kh; ky++) {
      const iy = oy * sh - pt + ky;
      if (iy < 0 || iy >= H) continue;
      for (let kx = 0; kx < kw; kx++) {
        const ix = ox * sw - pl + kx;
        if (ix < 0 || ix >= W) continue;
        m = Math.max(m, x.data[(c * H + iy) * W + ix]);
      }
    }
    y.data[(c * OH + oy) * OW + ox] = m;
  }
  return y;
}

function resize(x, scales, sizes, at) {
  const [, C, H, W] = x.shape;
  const OH = sizes?.length ? sizes[2] : Math.floor(H * scales[2]);
  const OW = sizes?.length ? sizes[3] : Math.floor(W * scales[3]);
  const y = T([1, C, OH, OW]);
  if (at.mode === 'nearest') {
    const fy = sizes?.length ? OH / H : scales[2], fx = sizes?.length ? OW / W : scales[3];
    // asymmetric coordinates, floor: output pixel o reads input floor(o / f).
    for (let c = 0; c < C; c++) for (let oy = 0; oy < OH; oy++) {
      const iy = Math.min(H - 1, Math.floor(oy / fy));
      for (let ox = 0; ox < OW; ox++) y.data[(c * OH + oy) * OW + ox] = x.data[(c * H + iy) * W + Math.min(W - 1, Math.floor(ox / fx))];
    }
    return y;
  }
  if (at.mode === 'linear') {
    if (at.coordinate_transformation_mode && at.coordinate_transformation_mode !== 'pytorch_half_pixel') {
      throw new Error(`Resize coordinate_transformation_mode ${at.coordinate_transformation_mode} not run here`);
    }
    // Bilinear Resize with pytorch_half_pixel coordinates (used by NanoDet's
    // feature pyramid, watchpeople.mjs): output pixel o maps to
    // (o + 0.5) * (in / out) - 0.5, clamped to [0, in - 1].
    const ys = new Float32Array(OH), y0s = new Int32Array(OH), y1s = new Int32Array(OH);
    const xs = new Float32Array(OW), x0s = new Int32Array(OW), x1s = new Int32Array(OW);
    for (let oy = 0; oy < OH; oy++) {
      const v = OH > 1 ? Math.max(0, Math.min(H - 1, (oy + 0.5) * (H / OH) - 0.5)) : 0;
      const i0 = Math.floor(v); y0s[oy] = i0; y1s[oy] = Math.min(H - 1, i0 + 1); ys[oy] = v - i0;
    }
    for (let ox = 0; ox < OW; ox++) {
      const v = OW > 1 ? Math.max(0, Math.min(W - 1, (ox + 0.5) * (W / OW) - 0.5)) : 0;
      const i0 = Math.floor(v); x0s[ox] = i0; x1s[ox] = Math.min(W - 1, i0 + 1); xs[ox] = v - i0;
    }
    const X = x.data, Y = y.data;
    for (let c = 0; c < C; c++) {
      const cin = c * H * W, cout = c * OH * OW;
      for (let oy = 0; oy < OH; oy++) {
        const r0 = cin + y0s[oy] * W, r1 = cin + y1s[oy] * W, fy = ys[oy], orow = cout + oy * OW;
        for (let ox = 0; ox < OW; ox++) {
          const x0 = x0s[ox], x1 = x1s[ox], fx = xs[ox];
          Y[orow + ox] = (X[r0 + x0] * (1 - fx) + X[r0 + x1] * fx) * (1 - fy) + (X[r1 + x0] * (1 - fx) + X[r1 + x1] * fx) * fy;
        }
      }
    }
    return y;
  }
  throw new Error(`Resize mode ${at.mode} not run here`);
}

/** Split tensor `x` along `axis` into pieces of lengths `sizes` (used by NanoDet). */
function split(x, axis, sizes) {
  const s = x.shape, ax = axis < 0 ? axis + s.length : axis;
  const outer = s.slice(0, ax).reduce((p, v) => p * v, 1);
  const inner = s.slice(ax + 1).reduce((p, v) => p * v, 1);
  const outs = sizes.map(sz => { const ns = [...s]; ns[ax] = sz; return T(ns); });
  const X = x.data;
  let src = 0;
  for (let o = 0; o < outer; o++) {
    for (let k = 0; k < sizes.length; k++) {
      const n = sizes[k] * inner;
      outs[k].data.set(X.subarray(src, src + n), o * n);
      src += n;
    }
  }
  return outs;
}

function transpose(x, perm) {
  const s = x.shape, ns = perm.map(p => s[p]), y = T(ns), n = s.length;
  const st = new Array(n); st[n - 1] = 1; for (let i = n - 2; i >= 0; i--) st[i] = st[i + 1] * s[i + 1];
  // When trailing axes keep their original order (as in channel shuffle
  // [0, 2, 1, 3, 4], which NanoDet runs 16 times), copy whole contiguous runs
  // instead of one float at a time.
  let tail = n;
  while (tail > 0 && perm[tail - 1] === tail - 1) tail--;
  const block = tail < n ? ns.slice(tail).reduce((a, b) => a * b, 1) : 1;
  if (block > 1 && tail > 0) {
    const outer = y.data.length / block, idx = new Array(tail).fill(0);
    const X = x.data, Y = y.data;
    for (let o = 0; o < outer; o++) {
      let src = 0; for (let i = 0; i < tail; i++) src += idx[i] * st[perm[i]];
      Y.set(X.subarray(src, src + block), o * block);
      for (let i = tail - 1; i >= 0; i--) { if (++idx[i] < ns[i]) break; idx[i] = 0; }
    }
    return y;
  }
  const idx = new Array(n).fill(0);
  for (let o = 0; o < y.data.length; o++) {
    let src = 0; for (let i = 0; i < n; i++) src += idx[i] * st[perm[i]];
    y.data[o] = x.data[src];
    for (let i = n - 1; i >= 0; i--) { if (++idx[i] < ns[i]) break; idx[i] = 0; }
  }
  return y;
}

/** A weight or constant as read from the file ({ dims, data }) as a tensor ({ shape, data }). */
const asTensor = t => (t.shape ? t : { shape: t.dims, dims: t.dims, data: t.data });

/** Two same-sized tensors, or one and a single number, element by element. */
function binary(a, b, op) {
  const big = a.data.length >= b.data.length ? a : b, y = T(big.shape), A = a.data, B = b.data, Y = y.data;
  if (A.length === B.length) for (let i = 0; i < Y.length; i++) Y[i] = op(A[i], B[i]);
  else if (B.length === 1) { const q = B[0]; for (let i = 0; i < Y.length; i++) Y[i] = op(A[i], q); }
  else if (A.length === 1) { const p = A[0]; for (let i = 0; i < Y.length; i++) Y[i] = op(p, B[i]); }
  else throw new Error('broadcast other than of one number not run here');
  return y;
}

/** Tensors joined along `axis`; lists of whole numbers (shapes) stay plain lists. */
function concat(xs, axis) {
  const s0 = xs[0].shape, ax = axis < 0 ? axis + s0.length : axis;
  const outer = s0.slice(0, ax).reduce((p, d) => p * d, 1), inner = s0.slice(ax + 1).reduce((p, d) => p * d, 1);
  const shape = [...s0]; shape[ax] = xs.reduce((p, x) => p + x.shape[ax], 0);
  const ints = !(xs[0].data instanceof Float32Array), y = ints ? { shape, data: [] } : T(shape);
  let o = 0;
  for (let i = 0; i < outer; i++) for (const x of xs) {
    const n = x.shape[ax] * inner, src = i * n;
    for (let j = 0; j < n; j++) y.data[o++] = x.data[src + j];
  }
  return y;
}

/** Slice by attributes (opset 9): starts, ends and axes. */
function slice(x, at) {
  const s = x.shape, lo = s.map(() => 0), hi = [...s];
  (at.axes ?? s.map((_, i) => i)).forEach((ax, k) => {
    const d = s[ax], cl = v => Math.max(0, Math.min(d, v < 0 ? v + d : v));
    // "To the end" is written as INT64_MAX, which a double reads as 2^63
    // and the varint reader turns to -2^63: either way, past 2^62 is the end.
    lo[ax] = cl(at.starts[k]); hi[ax] = Math.abs(at.ends[k]) >= 2 ** 62 ? d : cl(at.ends[k]);
  });
  const shape = s.map((_, i) => hi[i] - lo[i]), y = T(shape), n = s.length;
  const st = new Array(n); st[n - 1] = 1; for (let i = n - 2; i >= 0; i--) st[i] = st[i + 1] * s[i + 1];
  const idx = new Array(n).fill(0);
  for (let o = 0; o < y.data.length; o++) {
    let src = 0; for (let i = 0; i < n; i++) src += (lo[i] + idx[i]) * st[i];
    y.data[o] = x.data[src];
    for (let i = n - 1; i >= 0; i--) { if (++idx[i] < shape[i]) break; idx[i] = 0; }
  }
  return y;
}

/** Run a graph read by readOnnx on one input tensor. Returns every output by name. */
export function runOnnx(g, input) {
  const env = new Map([[g.inputs.find(n => !g.init.has(n)), input]]);
  const get = n => env.get(n) ?? (g.init.has(n) ? asTensor(g.init.get(n)) : undefined);
  for (const nd of g.nodes) {
    const [a, b, c, d] = nd.inputs.map(n => (n ? get(n) : null)), at = nd.attrs;
    let y;
    switch (nd.op) {
      case 'Conv': {
        y = conv(a, b, c, at);
        // A Relu folded into the Conv before it (watchprofile.mjs fold).
        if (at._relu) { const Y = y.data; for (let i = 0; i < Y.length; i++) if (Y[i] < 0) Y[i] = 0; }
        break;
      }
      case 'Relu': { y = T(a.shape); const A = a.data, Y = y.data; for (let i = 0; i < A.length; i++) Y[i] = A[i] > 0 ? A[i] : 0; break; }
      case 'LeakyRelu': { const al = at.alpha ?? 0.01; y = T(a.shape); const A = a.data, Y = y.data; for (let i = 0; i < A.length; i++) Y[i] = A[i] >= 0 ? A[i] : al * A[i]; break; }
      case 'Sigmoid': { y = T(a.shape); const A = a.data, Y = y.data; for (let i = 0; i < A.length; i++) Y[i] = 1 / (1 + Math.exp(-A[i])); break; }
      // Add, Sub, Mul and Div of two tensors the same size, or of a tensor
      // and one number (the profile model's box decoding ends in these).
      case 'Add': y = binary(a, b, (p, q) => p + q); break;
      case 'Sub': y = binary(a, b, (p, q) => p - q); break;
      case 'Mul': y = binary(a, b, (p, q) => p * q); break;
      case 'Div': y = binary(a, b, (p, q) => p / q); break;
      case 'MaxPool': y = maxPool(a, at); break;
      case 'Resize': y = resize(a, c?.data?.length ? Array.from(c.data) : null, d?.data?.length ? Array.from(d.data) : null, at); break;
      case 'Split': {
        const ax = at.axis ?? 0, norm = ax < 0 ? ax + a.shape.length : ax;
        const sizes = at.split?.length ? at.split : Array(nd.outputs.length).fill(a.shape[norm] / nd.outputs.length);
        const outs = split(a, norm, sizes);
        nd.outputs.forEach((name, k) => env.set(name, outs[k]));
        continue;
      }
      case 'Transpose': y = transpose(a, at.perm); break;
      // PRelu, Flatten and Gemm are the expression model's (watchfaces.mjs:
      // MobileFaceNet, a per-channel PRelu after most Convs and one Gemm at
      // the end); YuNet has none of them.
      case 'PRelu': {
        y = T(a.shape); const A = a.data, S = b.data, Y = y.data, C = a.shape[1], plane = A.length / C;
        for (let ch = 0; ch < C; ch++) { const k = S.length === 1 ? S[0] : S[ch]; for (let i = ch * plane, e = i + plane; i < e; i++) Y[i] = A[i] > 0 ? A[i] : k * A[i]; }
        break;
      }
      case 'Flatten': { const ax = at.axis ?? 1, lead = a.shape.slice(0, ax).reduce((p, d) => p * d, 1); y = T([lead, a.data.length / lead], a.data); break; }
      case 'Gemm': {
        // y = alpha * A * B' + beta * C, A one row (batch of one); B as stored, transposed when transB.
        const [K] = [a.data.length], tb = at.transB, N = tb ? b.dims[0] : b.dims[1], al = at.alpha ?? 1, be = at.beta ?? 1;
        if (at.transA) throw new Error('Gemm with transA not run here');
        y = T([1, N]);
        for (let n = 0; n < N; n++) {
          let acc = 0; for (let k = 0; k < K; k++) acc += a.data[k] * (tb ? b.data[n * K + k] : b.data[k * N + n]);
          y.data[n] = al * acc + (c ? be * c.data[c.data.length === 1 ? 0 : n] : 0);
        }
        break;
      }
      case 'Reshape': {
        const want = Array.from(b.data), total = a.data.length;
        const known = want.reduce((p, d, i) => p * (d === -1 ? 1 : d === 0 ? a.shape[i] : d), 1);
        y = T(want.map((d, i) => (d === -1 ? total / known : d === 0 ? a.shape[i] : d)), a.data); break;
      }
      // The rest are the profile model's (watchprofile.mjs, a PyTorch export
      // of opset 9): batch norm left unfolded, and the arithmetic on shapes
      // that its Reshapes are built from (Shape, Gather, Unsqueeze, Concat of
      // whole numbers), then Softmax, Exp and Slice in the box decoding.
      case 'BatchNormalization': {
        const [, , , mean, vr] = nd.inputs.map(get), eps = at.epsilon ?? 1e-5, C = a.shape[1], plane = a.data.length / C;
        y = T(a.shape);
        for (let ch = 0; ch < C; ch++) {
          const k = b.data[ch] / Math.sqrt(vr.data[ch] + eps), o = c.data[ch] - mean.data[ch] * k;
          for (let i = ch * plane, e = i + plane; i < e; i++) y.data[i] = a.data[i] * k + o;
        }
        break;
      }
      case 'Constant': y = asTensor(at.value); break;
      case 'Shape': y = { shape: [a.shape.length], data: [...a.shape] }; break;
      case 'Gather': {
        if ((at.axis ?? 0) !== 0 || a.shape.length !== 1) throw new Error('Gather other than of one list not run here');
        const ix = Array.from(b.data, i => a.data[i < 0 ? i + a.data.length : i]);
        y = { shape: b.shape.length ? [ix.length] : [], data: ix }; break;
      }
      case 'Unsqueeze': {
        const shape = [...a.shape]; for (const ax of [...at.axes].sort((p, q) => p - q)) shape.splice(ax, 0, 1);
        y = { shape, data: a.data }; break;
      }
      case 'Concat': y = concat(nd.inputs.map(get), at.axis); break;
      case 'Slice': y = slice(a, at); break;
      case 'Exp': { y = T(a.shape); for (let i = 0; i < a.data.length; i++) y.data[i] = Math.exp(a.data[i]); break; }
      case 'Softmax': {
        const n = a.shape[a.shape.length - 1];
        if ((at.axis ?? -1) !== -1 && at.axis !== a.shape.length - 1) throw new Error('Softmax over another axis than the last not run here');
        y = T(a.shape);
        for (let i = 0; i < a.data.length; i += n) {
          let m = -Infinity; for (let j = 0; j < n; j++) m = Math.max(m, a.data[i + j]);
          let sum = 0; for (let j = 0; j < n; j++) sum += (y.data[i + j] = Math.exp(a.data[i + j] - m));
          for (let j = 0; j < n; j++) y.data[i + j] /= sum;
        }
        break;
      }
      default: throw new Error(`operator ${nd.op} not run here`);
    }
    env.set(nd.outputs[0], y);
  }
  return Object.fromEntries(g.outputs.map(n => [n, env.get(n)]));
}

// ---------------------------------------------------------------- faces

let loaded = null;
/** The detector, read once a process. */
export async function loadDetector(opts = {}) {
  if (!loaded) loaded = modelBytes(opts).then(b => readOnnx(b));
  try { return await loaded; } catch (e) { loaded = null; throw e; }
}

const iou = (p, q) => {
  const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
  const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
  const i = ix * iy; return i / (p.w * p.h + q.w * q.h - i);
};

/**
 * The faces in one RGB frame (Buffer of W*H*3), each { x, y, w, h, score } in
 * the frame's pixels, best first. YuNet takes BGR at 0-255 with no mean taken
 * off (as OpenCV's FaceDetectorYN feeds it), padded right and down to a
 * multiple of 32. Each of its three strides puts a box at every cell: centre
 * (column + dx, row + dy) * stride, size exp(dw), exp(dh) * stride, score the
 * geometric mean of the class and object scores. Overlapping boxes are thinned
 * by non-maximum suppression at NMS_IOU.
 */
export function detectFaces(g, px, W, H, { minScore = scaleWeights().minScore, nmsIou = scaleWeights().nmsIou } = {}) {
  const PW = Math.ceil(W / 32) * 32, PH = Math.ceil(H / 32) * 32, plane = PW * PH;
  const x = T([1, 3, PH, PW]);
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
    const s = (yy * W + xx) * 3, d = yy * PW + xx;
    x.data[d] = px[s + 2]; x.data[plane + d] = px[s + 1]; x.data[2 * plane + d] = px[s];
  }
  const out = runOnnx(g, x), found = [];
  for (const s of [8, 16, 32]) {
    const cls = out[`cls_${s}`].data, obj = out[`obj_${s}`].data, box = out[`bbox_${s}`].data, cols = PW / s;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (score < minScore) continue;
      const r = Math.floor(i / cols), c = i % cols;
      const cx = (c + box[i * 4]) * s, cy = (r + box[i * 4 + 1]) * s, w = Math.exp(box[i * 4 + 2]) * s, h = Math.exp(box[i * 4 + 3]) * s;
      // The five landmarks (R-140, watchfaces.mjs): the eye on the picture's
      // left, the other eye, the nose tip, then the mouth's left and right
      // corners, each (column + dx, row + dy) * stride as the box's centre.
      const kp = out[`kps_${s}`]?.data, kps = kp ? [0, 1, 2, 3, 4].map(j => [(c + kp[i * 10 + 2 * j]) * s, (r + kp[i * 10 + 2 * j + 1]) * s]) : null;
      found.push({ x: cx - w / 2, y: cy - h / 2, w, h, score, kps });
    }
  }
  found.sort((p, q) => q.score - p.score);
  const kept = [];
  for (const f of found) if (kept.every(k => iou(k, f) <= nmsIou)) kept.push(f);
  // Clip to the picture (padding is not picture).
  return kept.map(f => {
    const x0 = Math.max(0, f.x), y0 = Math.max(0, f.y), x1 = Math.min(W, f.x + f.w), y1 = Math.min(H, f.y + f.h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, score: f.score, kps: f.kps };
  }).filter(f => f.w > 0 && f.h > 0);
}

// ---------------------------------------------------------------- shots

/**
 * The times to look at in one shot: one every `every` seconds, evenly
 * spread (each in the middle of its stretch), and never fewer than three;
 * one for a shot under half a second.
 * It was three a shot, a quarter, a half and three quarters in, whatever the
 * shot's length, so a one-shot clip was a three-frame sample (PLAN R-172).
 * TelevisionClip_720P-3f4c (YouTube-UGC, one 20 s shot under strobe light)
 * had all three land on dark moments and read faces 0% while a lit speaker
 * faces the camera at 1.1 s and 3.1 to 3.4 s; NewsClip_720P-4e87's anchor,
 * up from 13.5 s, read 18% of the running time for the true 32%. A face is
 * on screen for a stretch of time, not for a share of a shot, so the read
 * samples by time. scaleRead sets `every` from the clip's length
 * (SCALE.maxFrames), so a long film still costs a bounded number of
 * detections.
 */
export function shotPicks(shot, opts) {
  // An options object, so shotPicks can go straight to map and flatMap
  // (whose second argument is an index).
  const every = (opts && typeof opts === 'object' && opts.every) || 1;
  if (shot.length < 0.5) return [shot.start + shot.length / 2];
  const n = Math.max(3, Math.round(shot.length / every));
  return Array.from({ length: n }, (_, i) => shot.start + ((i + 0.5) / n) * shot.length);
}

/**
 * One shot's scale from its frames' faces: the largest face's share of the
 * frame's height in each frame, its median over the frames with a face, when
 * at least half of them have one.
 */
export function shotScaleFrom(frameFaces, H) {
  const shares = frameFaces.map(fs => (fs.length ? Math.max(...fs.map(f => f.h)) / H : 0));
  const with_ = shares.filter(v => v > 0).sort((a, b) => a - b);
  const faces = Math.max(0, ...frameFaces.map(fs => fs.length));
  if (!with_.length || with_.length < shares.length * scaleWeights().faceShare) return { face: null, faces: 0, ...scaleOf(null) };
  const m = with_.length % 2 ? with_[(with_.length - 1) / 2] : (with_[with_.length / 2 - 1] + with_[with_.length / 2]) / 2;
  return { face: m, faces, ...scaleOf(m) };
}

/**
 * Decode the frames at `times` (on the samples' clock, `from` at the window's
 * start) at INPUT_H high, RGB, in one pass: ffmpeg's select keeps a frame when
 * a wanted time falls between the frame before and it, so each time gets the
 * first frame at or after it, and nothing else crosses the pipe.
 *
 * The terms are summed in brackets (anyOf, watchffmpeg.mjs), not in one flat
 * chain: since ffmpeg 7.1 a chain of more than about 98 frames (33 shots) is
 * refused as "Cannot allocate memory", and a user's batch lost the whole
 * watch to it on every long video (R-119). Still one decode, whatever the
 * count. Exported for watchscaletest (h).
 */
export function framesAt({ ff, seek, pre = '', from = 0, times }) {
  const rel = times.map(t => Math.max(0, t - from));
  const uniq = [...new Set(rel.map(t => t.toFixed(3)))];
  const sel = anyOf(uniq.map(t => `gte(t,${t})*(lt(prev_t,${t})+isnan(prev_t))`));
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf',
      `${pre}setpts=PTS-STARTPTS,select='${sel}',scale=-2:${INPUT_H}:flags=area,showinfo`,
      '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err);
      const W = m ? +m[1] : 0, H = m ? +m[2] : 0, size = W * H * 3;
      const pts = [...err.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.]+)/g)].map(x => Number(x[1]));
      const b = Buffer.concat(chunks), frames = [];
      for (let i = 0; size && i < Math.min(pts.length, Math.floor(b.length / size)); i++) frames.push({ t: pts[i], px: b.subarray(i * size, (i + 1) * size), W, H });
      // Each time takes the first kept frame at or after it (the last frame for a time past the end).
      resolve(rel.map(t => frames.find(f => f.t >= t - 1e-3) ?? frames[frames.length - 1] ?? null));
    });
  });
}

/**
 * Shot scale for a whole shot list. `shots` as shotList returns it (each shot
 * gains `scale`, `coarse`, `face` and `faces`); `ff`, `seek`, `pre`, `from` to
 * decode the picture again. Returns the summary { counts, closest, widest,
 * lines } or, with no detector to be had, { error, lines }.
 */
export async function scaleRead({ shots, ff, seek, pre = '', from = 0, env = process.env, detector = null, profile = null, people = null, expressions = false, exprModel = null, liquid = false }) {
  const t0 = Date.now();
  let g = detector;
  if (!g) {
    try { g = await loadDetector({ env }); } catch (e) { return { error: e.message, lines: [`- shot scale: not read, ${e.message}`] }; }
  }
  // One frame a second (`every`), or as many seconds apart as keep the
  // whole read to `maxFrames` frames (a two-hour film is 300 frames, not
  // 7,200; each costs a decode and a detection, about 0.3 s on CI by watchscaletest (g)).
  const list = shots.shots, { every: each, maxFrames } = scaleWeights();
  const end = list.length ? Math.max(...list.map(s => s.start + s.length)) : from;
  const every = Math.max(each, (end - (list[0]?.start ?? from)) / maxFrames);
  const picks = list.map(s => shotPicks(s, { every })), times = picks.flat();
  // The opening's frames ride in the same decode (openingTimes).
  const open = openingTimes(from, end);
  const frames = await framesAt({ ff, seek, pre, from, times: [...times, ...open] });
  // The second model, for faces turned away (watchprofile.mjs, R-186): run
  // only where YuNet finds none. Without it (no network, or turned off in
  // the config) the read goes on with YuNet alone and says so.
  let prof = null, profError = null;
  if (profileWeights().on) { try { prof = profile ?? await loadProfile({ env }); } catch (e) { profError = e.message; } }
  // The body detector (watchpeople.mjs, R-160), for people seen from behind
  // or turned away where no face is found. Not run on liquid footage (real
  // liquid light shows mistake glowing round forms for bodies; design.json
  // records why). Offline or turned off means one line saying why, never a
  // lost watch.
  let ppl = null, pplError = null;
  const pplSkip = liquid ? 'liquid footage: the body detector is not run on liquid light shows, where it mistakes glowing round forms for bodies' : null;
  if (!liquid && peopleWeights().on) { try { ppl = people ?? await loadPeople({ env }); } catch (e) { pplError = e.message; } }
  const shotAt = t => list.findIndex(s => t >= s.start - 1e-6 && t < s.start + s.length);
  let k = 0;
  const perShot = [];
  for (let s = 0; s < list.length; s++) {
    const ff_ = picks[s].map(() => frames[k++]).filter(Boolean);
    perShot.push(ff_);
    for (const f of ff_) { f.faces ??= detectFaces(g, f.px, f.W, f.H); f.shot ??= s; }
  }
  // The opening is read from its own three frames and from every shot
  // frame inside its three seconds: Big Buck Bunny's close-up of the rabbit
  // (0:00.7 to 3.8) had a face in the shot read and none at 0.5, 1.5 and
  // 2.5 s, and the hook scored "face 0" over it (PLAN R-172).
  const shotOpen = times.map((t, i) => ({ t, f: frames[i] })).filter(x => x.f && x.t < from + 3).map(x => x.f);
  const of = [...new Set([...frames.slice(times.length).filter(Boolean), ...shotOpen])];
  for (const f of of) { f.faces ??= detectFaces(g, f.px, f.W, f.H); f.shot ??= shotAt(from + f.t); }
  // Then the profile model where YuNet found none, in shots that can hold a
  // person (profilePass), and a find with no face beside it is dropped
  // (confirmProfiles).
  const all = [...new Set(frames.filter(Boolean))];
  const tp = Date.now(), profRuns = prof ? profilePass(prof, all) : 0, profSec = (Date.now() - tp) / 1000;
  const unconfirmed = prof ? confirmProfiles(all, { share: scaleWeights().faceShare }) : 0;
  // Run the body detector only on frames where no face was found (a face is a
  // person already), so a talking-head clip pays no extra inference time.
  const tb = Date.now();
  let pplRuns = 0;
  if (ppl) {
    for (const f of all) {
      if (f.faces?.length) continue;
      if (f.people === undefined) { f.people = detectPeople(ppl, f.px, f.W, f.H); pplRuns++; }
    }
  }
  const pplSec = (Date.now() - tb) / 1000;
  const pplSum = ppl
    ? { ...peopleRead(list, perShot), runs: pplRuns, seconds: pplSec }
    : pplSkip
      ? { skipped: pplSkip }
      : { error: pplError ?? 'turned off (weights.people.on)' };
  for (let s = 0; s < list.length; s++) {
    const ff_ = perShot[s];
    if (!ff_.length) { Object.assign(list[s], { scale: null, coarse: null, face: null, faces: 0 }); continue; }
    const found = ff_.map(f => f.faces);
    const r = shotScaleFrom(found, ff_[0].H);
    // By shot number: a shot with no decoded frame has no row, so an index would slip.
    const ps = ppl ? pplSum.perShot.find(p => p.n === list[s].n) ?? null : null;
    if (r.name === 'no face' && ps?.body != null) {
      const bs = bodyScaleOf(ps.body, ps.bodyAspect);
      Object.assign(list[s], {
        scale: `${bs.name}, from a body, no face showing`,
        coarse: bs.coarse,
        scaleFrom: 'body',
        face: null,
        faces: 0,
        faceIn: found.filter(x => x.length).length / found.length,
        body: ps.body,
        bodyAspect: ps.bodyAspect,
        peopleCount: ps.peopleCount,
        seenFromBehind: ps.seenFromBehind,
      });
    } else {
      Object.assign(list[s], { scale: r.name, coarse: r.coarse, face: r.face, faces: r.faces, faceIn: found.filter(x => x.length).length / found.length });
      if (ps) Object.assign(list[s], { body: ps.body, bodyAspect: ps.bodyAspect, peopleCount: ps.peopleCount, seenFromBehind: ps.seenFromBehind });
    }
  }
  const openFaces = of.map(f => f.faces);
  const opening = openingFrom(openFaces, of[0]?.H ?? INPUT_H);
  if (ppl && of.length) {
    const openBodyHits = of.filter(f => !f.faces?.length && f.people?.length);
    const openBar = peopleWeights().personShare;
    const openNeed = openBar <= 0 ? 0 : Math.max(of.length >= 2 ? 2 : 1, Math.ceil(of.length * openBar));
    if (openBodyHits.length > 0 && openBodyHits.length >= openNeed) {
      opening.hasPerson = true;
      opening.personCount = Math.max(...of.map(f => Math.max(f.faces?.length ?? 0, f.people?.length ?? 0)));
      opening.maxBodyHeight = Math.max(...openBodyHits.flatMap(f => f.people.map(p => p.h / f.H)));
    }
  }
  // Turned to the camera in the opening (R-140), for the hook read: the
  // share of the opening's frames whose largest face is turned to it.
  if (of.length) opening.towardCamera = openFaces.filter(fs => fs.length && headTurn(fs.reduce((p, q) => (q.h > p.h ? q : p)).kps)?.toward).length / of.length;
  // Screen time, head turn and the opt-in expression read (watchfaces.mjs),
  // from the frames already decoded and the faces already found.
  let expr = exprModel, exprError = null;
  if (expressions && !expr) { try { expr = await loadExpressions({ env }); } catch (e) { exprError = e.message; } }
  const faces = faceRead(list, perShot, { expr: expressions ? expr : null, exprError });
  faces.profile = prof ? { runs: profRuns, seconds: profSec, unconfirmed } : { error: profError ?? 'turned off (weights.profile.on)' };
  const sum = scaleSummary(list, opening);
  return { ...sum, faces, people: pplSum, lines: [...sum.lines, ...faceLines(faces), ...peopleLines(pplSum)], seconds: (Date.now() - t0) / 1000 };
}

/**
 * The share of `n` frames spread evenly over [from, from + span) that hold a
 * face, for the liquid-or-general choice (watchmode.mjs readMode, PLAN
 * R-171), which is made before the shot list and the scale read exist.
 * Eight frames cost about three seconds, and watch.mjs asks only when the
 * footage's cues would read it as liquid. Returns { share, frames } or null
 * when no detector can be had.
 */
export async function faceShareOver({ ff, seek, pre = '', from = 0, span, n = 8, env = process.env, detector = null }) {
  let g = detector;
  if (!g) { try { g = await loadDetector({ env }); } catch { return null; } }
  const times = Array.from({ length: n }, (_, i) => from + ((i + 0.5) / n) * span);
  const frames = (await framesAt({ ff, seek, pre, from, times })).filter(Boolean);
  if (!frames.length) return null;
  const hit = frames.filter(f => detectFaces(g, f.px, f.W, f.H).length).length;
  return { share: hit / frames.length, frames: frames.length };
}

/**
 * Is there a face in the first three seconds, and how big (R-119, from the
 * same user's batch: short vertical clips are judged on whether a person is
 * on screen at once, the "hook"). Read every half second from 0.25 s into the
 * window, whichever shots those fall in, and only the ones before the end:
 * the per-shot picks cannot answer it, since a first shot of eight seconds
 * has its first pick at two.
 */
export function openingTimes(from, end) {
  // Every half second, not at 0.5, 1.5 and 2.5 s: a lit speaker facing the
  // camera at 1.1 s and 3.1 to 3.4 s under strobe light
  // (TelevisionClip_720P-3f4c) fell between those three and the hook
  // scored "face 0" (PLAN R-172).
  return [0.25, 0.75, 1.25, 1.75, 2.25, 2.75].map(d => from + d).filter(t => t < end);
}

/** The opening's faces: { seconds, frames, hasFace, faceCount (most in one frame), maxFaceHeight (share of the height) }. */
export function openingFrom(frameFaces, H) {
  const heights = frameFaces.flat().map(f => f.h / H);
  return {
    seconds: 3, frames: frameFaces.length, hasFace: heights.length > 0,
    faceCount: Math.max(0, ...frameFaces.map(fs => fs.length)),
    maxFaceHeight: heights.length ? Math.max(...heights) : null,
  };
}

/** The counts, the closest and the summary lines, from shots already graded. */
export function scaleSummary(list, opening = null) {
  const graded = list.filter(s => s.scale);
  const counts = { close: 0, medium: 0, wide: 0 }, byName = {};
  for (const s of graded) { counts[s.coarse]++; byName[s.scale] = (byName[s.scale] ?? 0) + 1; }
  const withFace = graded.filter(s => s.face);
  const fromBody = graded.filter(s => s.scaleFrom === 'body');
  const closestFace = withFace.length ? withFace.reduce((a, b) => (b.face > a.face ? b : a)) : null;
  const closestBody = !closestFace && fromBody.length ? fromBody.reduce((a, b) => ((b.body ?? 0) > (a.body ?? 0) ? b : a)) : null;
  const total = graded.reduce((a, s) => a + s.length, 0) || 1;
  const timeShare = c => graded.filter(s => s.coarse === c).reduce((a, s) => a + s.length, 0) / total;
  const res = { counts, byName,
    closest: closestFace
      ? { n: closestFace.n, start: closestFace.start, face: closestFace.face, scale: closestFace.scale }
      : closestBody
        ? { n: closestBody.n, start: closestBody.start, face: null, body: closestBody.body, scale: closestBody.scale, scaleFrom: 'body' }
        : null,
    timeShare: { close: timeShare('close'), medium: timeShare('medium'), wide: timeShare('wide') },
    noFace: byName['no face'] ?? 0,
    ...(fromBody.length ? { fromBody: fromBody.length } : {}),
    graded: graded.length,
    // Of the shots with no size, those where the detector did find a face,
    // in fewer than half the frames looked at (scaleWeights().faceShare):
    // "no face found" was said of them too, beside a face line that counted
    // their faces (PLAN R-172, Big Buck Bunny's shot 2).
    someFace: graded.filter(s => s.scale === 'no face' && s.faceIn > 0).length };
  if (opening) res.opening = opening;
  res.lines = scaleLines(res);
  return res;
}

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const pct = v => `${Math.round(v * 100)}%`;
const scalePhrase = scale => {
  const s = scale.replace(/^(full|long)(?=$|,)/, '$1 shot');
  return `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
};

/** The summary's line for the scale read. */
export function scaleLines(r) {
  if (r.error) return [`- shot scale: not read, ${r.error}`];
  if (!r.graded) return ['- shot scale: no frames to read'];
  const n = r.graded, c = r.counts;
  const part = (k, word) => (c[k] ? `${c[k]} ${word}${c[k] > 1 ? 's' : ''}` : null);
  const bits = [part('close', 'close shot'), part('medium', 'medium shot'), part('wide', 'wide shot')].filter(Boolean).join(', ');
  const time = `close ${pct(r.timeShare.close)}, medium ${pct(r.timeShare.medium)}, wide ${pct(r.timeShare.wide)} of the running time`;
  const some = r.someFace ?? 0, nobody = r.noFace - some;
  const none = (nobody > 0 ? `; ${nobody} of the wide ${nobody > 1 ? 'have' : 'has'} no face found (wide, or no one in it; an extreme close-up cut by the frame can read so too)` : '')
    + (some > 0 ? `; ${some} ${some > 1 ? 'shots have' : 'shot has'} a face in under half of ${some > 1 ? 'their' : 'its'} frames, too seldom to size the shot by` : '');
  const closest = r.closest
    ? (r.closest.scaleFrom === 'body'
      ? `; closest shot ${r.closest.n} at ${stamp(r.closest.start)}, ${scalePhrase(r.closest.scale)} (body ${pct(r.closest.body)} of the frame's height)`
      : `; closest shot ${r.closest.n} at ${stamp(r.closest.start)}, ${scalePhrase(r.closest.scale)} (face ${pct(r.closest.face)} of the frame's height)`)
    : '';
  const how = r.fromBody ? `from faces; ${r.fromBody} from a body, no face showing` : 'from faces';
  return [`- shot scale (${how}): ${n === 1 ? 'one shot, ' : ''}${bits} (${time})${closest}${none}`];
}

/** For design.json. */
export function scaleOut(r) {
  if (!r) return null;
  const { lines, ...rest } = r;
  return rest;
}
