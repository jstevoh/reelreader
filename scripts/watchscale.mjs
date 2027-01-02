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
 * close-up and close-up), medium (medium close-up and medium) and wide (full and
 * long). A shot with no face in it is none of the three: it is unknown, counted
 * apart and left out of the shares of the running time (PLAN R-46). It was
 * counted wide until then, and a cartoon whose faces the detector misses read
 * 7 wide shots of 8 where most are medium or closer.
 *
 * Wider frames. The heights above are a 16:9 frame's. A 2.39:1 frame is a
 * quarter shorter for its width, and a camera operator does not step back to
 * make up for it: the same close-up loses the hair and the room above it, and
 * its face fills a third more of the height (R-188: a film's over-the-shoulder
 * close-ups read "extreme close-up"). So a frame wider than 16:9 is measured
 * as it plays, letterboxed on a 16:9 screen: against 9/16 of its width. The
 * same film with its black bars baked in has always been measured so, and now
 * the two read alike. A frame narrower than 16:9 (4:3, square, 9:16) is still
 * measured against its own height, which is also how it plays on that screen,
 * with bars at the sides: the scale says how much of a standing person is in
 * the frame, and a tall frame shows as many heads as its height holds. A 9:16
 * head and shoulders does fill more of the width than a 16:9 one, and to
 * grade it by the width would call it closer than what it shows of the body.
 * `face` stays the plain share of the frame's height, as measured.
 *
 * A shot that changes size. A shot that opens wide and ends close was given
 * whole to one size (R-47). The running time at each size is now counted
 * frame by frame: each frame looked at stands for its share of the shot. The
 * shot's own name is its median face's, and one that ends at another size
 * than it began (another coarse name, and the face at least half as big again
 * or smaller by as much, so a face that hovers at a line is not a move) is
 * said to go from one to the other.
 *
 * What it cannot see. A shot with no face reads "no face", which is not a size:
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
 * reads "no face", so it is counted unknown and the wide shots are the count
 * most likely to be short; decoding at 448 finds faces down to 4% for 1.8 times
 * the time, and was left for when a long shot needs telling from an empty one. A shot's face is the largest face in each of its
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
import { faceRead, faceLines, faceScore, headTurn, loadExpressions } from './watchfaces.mjs';
import { defineWeights } from './watchweights.mjs';
import { confirmProfiles, loadProfile, profilePass, profileWeights } from './watchprofile.mjs';
import { bodyScaleOf, detectPeople, loadPeople, peopleLines, peopleRead, peopleWeights } from './watchpeople.mjs';
import { late } from './watchhdr.mjs';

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
  minScore: 0.75, nmsIou: 0.3, faceShare: 0.5, every: 1, maxFrames: 300, wider: 16 / 9, moveRatio: 1.5,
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

/** The height a face is measured against: the frame's own, or, for a frame wider than 16:9, the 16:9 screen's it plays on (R-188; see the header). */
export const screenHeight = (W, H) => (W > 0 && H > 0 ? Math.max(H, W / scaleWeights().wider) : H);

/** A face box's share of the frame's height as its shot's name, coarse name and all. Null or 0 for no face, which is no size (R-46). */
export function scaleOf(share) {
  if (!share) return { name: 'no face', coarse: 'unknown' };
  const from = scaleWeights().from;
  if (from !== scalesFor) { scalesFor = from; scalesNow = scalesOf(from); }
  return scalesNow.find(s => share >= s.from);
}

/**
 * How far a graded shot fell from the nearest line that would have given it
 * another size (R-81): 0 on a line, 1 as far as twice the line or more. The
 * lines are where each size begins and, for every shot, the share of its frames
 * that must hold a face (a shot with no face in any frame is 1). Not a
 * probability: nobody has measured how often a margin of 0.1 is wrong.
 */
export function scaleMargin({ face, faceIn }) {
  const { from, faceShare } = scaleWeights(), off = (v, bar) => Math.min(1, Math.abs(v - bar) / bar);
  return Math.min(off(faceIn, faceShare), ...(face ? Object.values(from).map(bar => off(face, bar)) : []));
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

// ---------------------------------------------------------------- Conv 1x1 SIMD kernel

/**
 * Dense pointwise Conv (1x1, stride 1, no pad, group 1) in WebAssembly with
 * standard 128-bit SIMD (Node 16+; verified by WebAssembly.validate at first
 * use, with a plain JavaScript fallback below). Follows the same zero-build
 * byte-emitter style as watchtransnet.mjs, minus its sparse gather because
 * NanoDet's and the face models' 1x1 layers are dense.
 *
 * Signature: k(xPtr, wPtr, bPtr, yPtr, M, C, P, act, alpha)
 *   - X is [C, P], W is [M, C], B is [M] (or bPtr === 0 for no bias), Y is [M, P]
 *   - act: 0 = none, 1 = Relu, 2 = LeakyRelu(alpha)
 *
 * Computes 4 output channels by 16 pixels (four v128 registers) at a time so
 * every input vector and every weight scalar is reused four times in
 * registers, then handles 4-pixel and 1-pixel tails and remaining 1..3 output
 * channels. Uses only standard SIMD v1.0 instructions (f32x4.mul + f32x4.add,
 * max/min; no relaxed-simd), so it runs identically on Node 20+ on macOS,
 * Linux and Windows.
 */
function leb(n, signed = false) {
  const out = [];
  for (;;) {
    let b = n & 0x7f;
    n = signed ? n >> 7 : n >>> 7;
    const done = signed ? (n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40)) : n === 0;
    if (!done) b |= 0x80;
    out.push(b);
    if (done) return out;
  }
}

export function conv1x1Wasm() {
  const get = i => [0x20, i], set = i => [0x21, i], tee = i => [0x22, i];
  const simd = op => [0xfd, ...leb(op)];
  const i32c = n => [0x41, ...leb(n, true)];
  const f32c = v => { const b = new ArrayBuffer(4); new Float32Array(b)[0] = v; return [0x43, ...new Uint8Array(b)]; };
  const vload = (off = 0) => [...simd(0x00), 0x02, ...leb(off)]; // 4-byte alignment works for odd P
  const vstore = (off = 0) => [...simd(0x0b), 0x02, ...leb(off)];
  const fload = (off = 0) => [0x2a, 0x02, ...leb(off)];
  const fstore = (off = 0) => [0x38, 0x02, ...leb(off)];
  const vsplat = simd(0x13), vmul = simd(0xe6), vadd = simd(0xe4), vmin = simd(0xe8), vmax = simd(0xe9);

  // Params: xPtr, wPtr, bPtr, yPtr, M, C, P, act, alpha
  const XP = 0, WP = 1, BP = 2, YP = 3, M = 4, C = 5, P = 6, ACT = 7, ALPHA = 8;
  // i32 locals: 9..24
  const M0 = 9, P0 = 10, CC = 11, W0 = 12, W1 = 13, W2 = 14, W3 = 15, XADDR = 16, YADDR = 17, MEND = 18, PEND16 = 19, PEND4 = 20, PBYTES = 21, CBYTES = 22;
  // v128 locals: 23..45 (x0..x3, wv, zero, alv, a[0..3][0..3])
  const X0 = 23, WV = 27, ZERO = 28, ALV = 29;
  const A = (j, k) => 30 + j * 4 + k;
  // f32 locals: 46..50 (s0..s3, sv)
  const S0 = 46, SV = 50;

  const yRow = j => [...get(YP), ...get(M0), ...(j ? [...i32c(j), 0x6a] : []), ...get(PBYTES), 0x6c, 0x6a, ...get(P0), ...i32c(2), 0x74, 0x6a];
  const actStoreV = (reg, off, actCode) => [
    ...get(YADDR), ...get(reg),
    ...(actCode === 1 ? [...get(ZERO), ...vmax]
      : actCode === 2 ? [...get(ZERO), ...vmax, ...get(reg), ...get(ZERO), ...vmin, ...get(ALV), ...vmul, ...vadd]
        : []),
    ...vstore(off),
  ];
  const dispatchAct = (emit) => [
    ...get(ACT), 0x45, 0x04, 0x40, ...emit(0),
    0x05, ...get(ACT), ...i32c(1), 0x46, 0x04, 0x40, ...emit(1), 0x05, ...emit(2), 0x0b, 0x0b,
  ];
  const scalarAct = sLocal => [
    ...get(ACT), 0x45, 0x04, 0x7d, ...get(sLocal),
    0x05, ...get(sLocal), ...f32c(0), 0x60, 0x04, 0x7d, ...get(sLocal), // f32.ge
    0x05, ...get(ACT), ...i32c(1), 0x46, 0x04, 0x7d, ...f32c(0), 0x05, ...get(sLocal), ...get(ALPHA), 0x94, 0x0b,
    0x0b, 0x0b,
  ];

  const initBias = (rows) => [
    ...get(BP), 0x45, 0x04, 0x40,
    ...Array.from({ length: rows }, (_, j) => [...get(ZERO), ...tee(A(j, 0)), ...tee(A(j, 1)), ...tee(A(j, 2)), ...set(A(j, 3))]).flat(),
    0x05,
    ...Array.from({ length: rows }, (_, j) => [...get(BP), ...get(M0), ...i32c(2), 0x74, 0x6a, ...fload(j * 4), ...vsplat, ...tee(A(j, 0)), ...tee(A(j, 1)), ...tee(A(j, 2)), ...set(A(j, 3))]).flat(),
    0x0b,
  ];
  const initBias1v = (rows) => [
    ...get(BP), 0x45, 0x04, 0x40,
    ...Array.from({ length: rows }, (_, j) => [...get(ZERO), ...set(A(j, 0))]).flat(),
    0x05,
    ...Array.from({ length: rows }, (_, j) => [...get(BP), ...get(M0), ...i32c(2), 0x74, 0x6a, ...fload(j * 4), ...vsplat, ...set(A(j, 0))]).flat(),
    0x0b,
  ];
  const initBiasS = (rows) => [
    ...get(BP), 0x45, 0x04, 0x40,
    ...Array.from({ length: rows }, (_, j) => [...f32c(0), ...set(S0 + j)]).flat(),
    0x05,
    ...Array.from({ length: rows }, (_, j) => [...get(BP), ...get(M0), ...i32c(2), 0x74, 0x6a, ...fload(j * 4), ...set(S0 + j)]).flat(),
    0x0b,
  ];
  const storeRows = (rows, vecs) => dispatchAct(actCode =>
    Array.from({ length: rows }, (_, j) => [
      ...yRow(j), ...set(YADDR),
      ...Array.from({ length: vecs }, (_, k) => actStoreV(A(j, k), k * 16, actCode)).flat(),
    ]).flat(),
  );

  // One output-channel block (`rows` is 4 or 1): loops over P in chunks of 16, 4, then 1.
  const runRows = (rows) => [
    ...get(WP), ...get(M0), ...get(CBYTES), 0x6c, 0x6a,
    ...(rows === 4 ? [...tee(W0), ...get(CBYTES), 0x6a, ...tee(W1), ...get(CBYTES), 0x6a, ...tee(W2), ...get(CBYTES), 0x6a, ...set(W3)] : [...set(W0)]),
    ...i32c(0), ...set(P0),
    // 16 pixels at a time
    0x02, 0x40, 0x03, 0x40,
      ...get(P0), ...get(PEND16), 0x4a, 0x0d, 0x01,
      ...initBias(rows),
      ...get(XP), ...get(P0), ...i32c(2), 0x74, 0x6a, ...set(XADDR),
      ...i32c(0), ...set(CC),
      0x02, 0x40, 0x03, 0x40,
        ...get(CC), ...get(C), 0x4f, 0x0d, 0x01,
        ...get(XADDR), ...vload(0), ...set(X0),
        ...get(XADDR), ...vload(16), ...set(X0 + 1),
        ...get(XADDR), ...vload(32), ...set(X0 + 2),
        ...get(XADDR), ...vload(48), ...set(X0 + 3),
        ...Array.from({ length: rows }, (_, j) => [
          ...get(W0 + j), ...get(CC), ...i32c(2), 0x74, 0x6a, ...fload(0), ...vsplat, ...set(WV),
          ...[0, 1, 2, 3].flatMap(k => [...get(A(j, k)), ...get(WV), ...get(X0 + k), ...vmul, ...vadd, ...set(A(j, k))]),
        ]).flat(),
        ...get(XADDR), ...get(PBYTES), 0x6a, ...set(XADDR),
        ...get(CC), ...i32c(1), 0x6a, ...set(CC),
        0x0c, 0x00,
      0x0b, 0x0b,
      ...storeRows(rows, 4),
      ...get(P0), ...i32c(16), 0x6a, ...set(P0),
      0x0c, 0x00,
    0x0b, 0x0b,
    // 4 pixels at a time
    0x02, 0x40, 0x03, 0x40,
      ...get(P0), ...get(PEND4), 0x4a, 0x0d, 0x01,
      ...initBias1v(rows),
      ...get(XP), ...get(P0), ...i32c(2), 0x74, 0x6a, ...set(XADDR),
      ...i32c(0), ...set(CC),
      0x02, 0x40, 0x03, 0x40,
        ...get(CC), ...get(C), 0x4f, 0x0d, 0x01,
        ...get(XADDR), ...vload(0), ...set(X0),
        ...Array.from({ length: rows }, (_, j) => [
          ...get(A(j, 0)), ...get(W0 + j), ...get(CC), ...i32c(2), 0x74, 0x6a, ...fload(0), ...vsplat, ...get(X0), ...vmul, ...vadd, ...set(A(j, 0)),
        ]).flat(),
        ...get(XADDR), ...get(PBYTES), 0x6a, ...set(XADDR),
        ...get(CC), ...i32c(1), 0x6a, ...set(CC),
        0x0c, 0x00,
      0x0b, 0x0b,
      ...storeRows(rows, 1),
      ...get(P0), ...i32c(4), 0x6a, ...set(P0),
      0x0c, 0x00,
    0x0b, 0x0b,
    // 1 pixel at a time
    0x02, 0x40, 0x03, 0x40,
      ...get(P0), ...get(P), 0x4f, 0x0d, 0x01,
      ...initBiasS(rows),
      ...get(XP), ...get(P0), ...i32c(2), 0x74, 0x6a, ...set(XADDR),
      ...i32c(0), ...set(CC),
      0x02, 0x40, 0x03, 0x40,
        ...get(CC), ...get(C), 0x4f, 0x0d, 0x01,
        ...get(XADDR), ...fload(0), ...set(SV),
        ...Array.from({ length: rows }, (_, j) => [
          ...get(S0 + j), ...get(W0 + j), ...get(CC), ...i32c(2), 0x74, 0x6a, ...fload(0), ...get(SV), 0x94, 0x92, ...set(S0 + j),
        ]).flat(),
        ...get(XADDR), ...get(PBYTES), 0x6a, ...set(XADDR),
        ...get(CC), ...i32c(1), 0x6a, ...set(CC),
        0x0c, 0x00,
      0x0b, 0x0b,
      ...Array.from({ length: rows }, (_, j) => [...yRow(j), ...scalarAct(S0 + j), ...fstore(0)]).flat(),
      ...get(P0), ...i32c(1), 0x6a, ...set(P0),
      0x0c, 0x00,
    0x0b, 0x0b,
  ];

  const body = [
    0x03, 14, 0x7f, 23, 0x7b, 5, 0x7d, // locals: 14 i32 (9..22), 23 v128 (23..45), 5 f32 (46..50)
    ...f32c(0), ...vsplat, ...set(ZERO),
    ...get(ALPHA), ...vsplat, ...set(ALV),
    ...get(P), ...i32c(2), 0x74, ...set(PBYTES),
    ...get(C), ...i32c(2), 0x74, ...set(CBYTES),
    ...get(M), ...i32c(~3), 0x71, ...set(MEND),
    ...get(P), ...i32c(16), 0x6b, ...set(PEND16),
    ...get(P), ...i32c(4), 0x6b, ...set(PEND4),
    ...i32c(0), ...set(M0),
    0x02, 0x40, 0x03, 0x40,
      ...get(M0), ...get(MEND), 0x4f, 0x0d, 0x01,
      ...runRows(4),
      ...get(M0), ...i32c(4), 0x6a, ...set(M0),
      0x0c, 0x00,
    0x0b, 0x0b,
    0x02, 0x40, 0x03, 0x40,
      ...get(M0), ...get(M), 0x4f, 0x0d, 0x01,
      ...runRows(1),
      ...get(M0), ...i32c(1), 0x6a, ...set(M0),
      0x0c, 0x00,
    0x0b, 0x0b,
    0x0b,
  ];
  const sec = (id, bytes) => [id, ...leb(bytes.length), ...bytes];
  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...sec(1, [0x01, 0x60, 0x09, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7d, 0x00]),
    ...sec(2, [0x01, 0x01, 0x6d, 0x03, 0x6d, 0x65, 0x6d, 0x02, 0x00, 0x01]),
    ...sec(3, [0x01, 0x00]),
    ...sec(7, [0x01, 0x01, 0x6b, 0x00, 0x00]),
    ...sec(10, [0x01, ...leb(body.length), ...body]),
  ]);
}

let simd1x1 = undefined;
/** Reusable Conv 1x1 SIMD kernel and scratch memory, or null if unsupported. */
function getConv1x1Simd() {
  if (simd1x1 !== undefined) return simd1x1;
  try {
    const bytes = conv1x1Wasm();
    if (typeof WebAssembly !== 'object' || !WebAssembly.validate(bytes)) { simd1x1 = null; return null; }
    const memory = new WebAssembly.Memory({ initial: 64 });
    const { k } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { m: { mem: memory } }).exports;
    simd1x1 = { k, memory, f32: new Float32Array(memory.buffer) };
  } catch { simd1x1 = null; }
  return simd1x1;
}

function ensureSimdMem(kern, bytesNeed) {
  const cur = kern.memory.buffer.byteLength;
  if (bytesNeed <= cur) return kern.f32;
  kern.memory.grow(Math.ceil((bytesNeed - cur) / 65536));
  kern.f32 = new Float32Array(kern.memory.buffer);
  return kern.f32;
}

const applyAct = (Y, act, alpha) => {
  if (act === 1) { for (let i = 0; i < Y.length; i++) if (Y[i] < 0) Y[i] = 0; }
  else if (act === 2) { for (let i = 0; i < Y.length; i++) if (Y[i] < 0) Y[i] *= alpha; }
};

let padScratch = new Float32Array(0);
function getPadScratch(len) {
  if (padScratch.length < len) padScratch = new Float32Array(len);
  return padScratch;
}

function conv(x, w, b, at, act = 0, alpha = 0) {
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
  if (KH === 1 && KW === 1 && sh === 1 && sw === 1 && pt === 0 && pl === 0 && pb === 0 && pr === 0 && g === 1) {
    const kern = getConv1x1Simd();
    if (kern && M > 0 && C > 0 && plane > 0) {
      // Offset 16 keeps every valid pointer non-zero so bPtr === 0 safely means "no bias".
      const xPtr = 16;
      const wPtr = (xPtr + X.length * 4 + 15) & ~15;
      const bPtr = b ? ((wPtr + Wt.length * 4 + 15) & ~15) : 0;
      const yPtr = ((b ? bPtr + M * 4 : wPtr + Wt.length * 4) + 15) & ~15;
      const f32 = ensureSimdMem(kern, yPtr + Y.length * 4);
      f32.set(X, xPtr >> 2);
      f32.set(Wt, wPtr >> 2);
      if (b) f32.set(b.data, bPtr >> 2);
      kern.k(xPtr, wPtr, bPtr, yPtr, M, C, plane, act, alpha);
      Y.set(f32.subarray(yPtr >> 2, (yPtr >> 2) + Y.length));
      return y;
    }
    // Plain JS fallback: pointwise Conv as a matrix product in cache-sized
    // blocks of the picture, four output channels at once.
    const B = 512, acc = new Float32Array(4 * B);
    for (let m0 = 0; m0 < M; m0 += 4) {
      const mn = Math.min(4, M - m0);
      for (let p0 = 0; p0 < plane; p0 += B) {
        const n = Math.min(B, plane - p0);
        for (let j = 0; j < 4; j++) acc.fill(j < mn && b ? b.data[m0 + j] : 0, j * B, j * B + n);
        for (let c = 0; c < C; c++) {
          const k0 = Wt[m0 * C + c], k1 = mn > 1 ? Wt[(m0 + 1) * C + c] : 0, k2 = mn > 2 ? Wt[(m0 + 2) * C + c] : 0, k3 = mn > 3 ? Wt[(m0 + 3) * C + c] : 0;
          const xin = c * plane + p0;
          for (let p = 0; p < n; p++) {
            const v = X[xin + p];
            acc[p] += k0 * v; acc[B + p] += k1 * v; acc[2 * B + p] += k2 * v; acc[3 * B + p] += k3 * v;
          }
        }
        for (let j = 0; j < mn; j++) {
          const off = j * B, out = (m0 + j) * plane + p0;
          if (act === 1) for (let p = 0; p < n; p++) { const v = acc[off + p]; Y[out + p] = v > 0 ? v : 0; }
          else if (act === 2) for (let p = 0; p < n; p++) { const v = acc[off + p]; Y[out + p] = v >= 0 ? v : v * alpha; }
          else Y.set(acc.subarray(off, off + n), out);
        }
      }
    }
    return y;
  }
  if (g === C && M === C && Cg === 1 && KH === 3 && KW === 3 && dh === 1 && dw === 1 && pt === 1 && pl === 1 && pb === 1 && pr === 1) {
    // A depthwise 3x3 (every channel its own kernel): each plane copied once
    // into a reused frame one pixel wider all round, so the nine taps need no
    // edge tests, with any fused activation applied before writing out.
    const PW = W + 2, PH = H + 2, pad = getPadScratch(PH * PW);
    pad.fill(0, 0, PW); // top border
    pad.fill(0, (H + 1) * PW, PH * PW); // bottom border
    for (let yy = 1; yy <= H; yy++) { pad[yy * PW] = 0; pad[yy * PW + W + 1] = 0; } // left & right borders
    for (let c = 0; c < C; c++) {
      const cin = c * H * W;
      for (let yy = 0; yy < H; yy++) pad.set(X.subarray(cin + yy * W, cin + (yy + 1) * W), (yy + 1) * PW + 1);
      const ko = c * 9, k0 = Wt[ko], k1 = Wt[ko + 1], k2 = Wt[ko + 2], k3 = Wt[ko + 3], k4 = Wt[ko + 4], k5 = Wt[ko + 5], k6 = Wt[ko + 6], k7 = Wt[ko + 7], k8 = Wt[ko + 8];
      const bias = b ? b.data[c] : 0, base = c * plane;
      for (let oy = 0; oy < OH; oy++) {
        const r0 = oy * sh * PW, r1 = r0 + PW, r2 = r1 + PW, orow = base + oy * OW;
        for (let ox = 0; ox < OW; ox++) {
          const i = ox * sw;
          Y[orow + ox] = bias + k0 * pad[r0 + i] + k1 * pad[r0 + i + 1] + k2 * pad[r0 + i + 2]
            + k3 * pad[r1 + i] + k4 * pad[r1 + i + 1] + k5 * pad[r1 + i + 2]
            + k6 * pad[r2 + i] + k7 * pad[r2 + i + 1] + k8 * pad[r2 + i + 2];
        }
      }
      if (act === 1) for (let i = base, e = base + plane; i < e; i++) { if (Y[i] < 0) Y[i] = 0; }
      else if (act === 2) for (let i = base, e = base + plane; i < e; i++) { if (Y[i] < 0) Y[i] *= alpha; }
    }
    return y;
  }
  if (g === 1 && C === 3 && KH === 3 && KW === 3 && dh === 1 && dw === 1 && pt === 1 && pl === 1 && pb === 1 && pr === 1) {
    // RGB 3x3 stem conv (used by NanoDet, YuNet and the profile model): pad
    // the three input planes once into a reused buffer so every output pixel
    // accumulates all 27 taps in registers and writes Y once instead of 27
    // read-modify-write passes.
    const PW = W + 2, PH = H + 2, pStride = PW * PH, pad = getPadScratch(3 * pStride);
    for (let c = 0; c < 3; c++) {
      const dst = c * pStride, src = c * H * W;
      pad.fill(0, dst, dst + PW);
      pad.fill(0, dst + (H + 1) * PW, dst + pStride);
      for (let yy = 0; yy < H; yy++) {
        const drow = dst + (yy + 1) * PW;
        pad[drow] = 0;
        pad[drow + W + 1] = 0;
        pad.set(X.subarray(src + yy * W, src + (yy + 1) * W), drow + 1);
      }
    }
    for (let m = 0; m < M; m++) {
      const wo = m * 27;
      const a0 = Wt[wo], a1 = Wt[wo + 1], a2 = Wt[wo + 2], a3 = Wt[wo + 3], a4 = Wt[wo + 4], a5 = Wt[wo + 5], a6 = Wt[wo + 6], a7 = Wt[wo + 7], a8 = Wt[wo + 8];
      const b0 = Wt[wo + 9], b1 = Wt[wo + 10], b2 = Wt[wo + 11], b3 = Wt[wo + 12], b4 = Wt[wo + 13], b5 = Wt[wo + 14], b6 = Wt[wo + 15], b7 = Wt[wo + 16], b8 = Wt[wo + 17];
      const c0 = Wt[wo + 18], c1 = Wt[wo + 19], c2 = Wt[wo + 20], c3 = Wt[wo + 21], c4 = Wt[wo + 22], c5 = Wt[wo + 23], c6 = Wt[wo + 24], c7 = Wt[wo + 25], c8 = Wt[wo + 26];
      const bias = b ? b.data[m] : 0, base = m * plane;
      for (let oy = 0; oy < OH; oy++) {
        const y0 = oy * sh * PW, y1 = y0 + PW, y2 = y1 + PW, orow = base + oy * OW;
        for (let ox = 0; ox < OW; ox++) {
          const i = ox * sw, i1 = i + pStride, i2 = i1 + pStride;
          Y[orow + ox] = bias
            + a0 * pad[y0 + i] + a1 * pad[y0 + i + 1] + a2 * pad[y0 + i + 2]
            + a3 * pad[y1 + i] + a4 * pad[y1 + i + 1] + a5 * pad[y1 + i + 2]
            + a6 * pad[y2 + i] + a7 * pad[y2 + i + 1] + a8 * pad[y2 + i + 2]
            + b0 * pad[y0 + i1] + b1 * pad[y0 + i1 + 1] + b2 * pad[y0 + i1 + 2]
            + b3 * pad[y1 + i1] + b4 * pad[y1 + i1 + 1] + b5 * pad[y1 + i1 + 2]
            + b6 * pad[y2 + i1] + b7 * pad[y2 + i1 + 1] + b8 * pad[y2 + i1 + 2]
            + c0 * pad[y0 + i2] + c1 * pad[y0 + i2 + 1] + c2 * pad[y0 + i2 + 2]
            + c3 * pad[y1 + i2] + c4 * pad[y1 + i2 + 1] + c5 * pad[y1 + i2 + 2]
            + c6 * pad[y2 + i2] + c7 * pad[y2 + i2 + 1] + c8 * pad[y2 + i2 + 2];
        }
      }
      if (act === 1) for (let i = base, e = base + plane; i < e; i++) { if (Y[i] < 0) Y[i] = 0; }
      else if (act === 2) for (let i = base, e = base + plane; i < e; i++) { if (Y[i] < 0) Y[i] *= alpha; }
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
  if (act) applyAct(Y, act, alpha);
  return y;
}

function maxPool(x, at) {
  const [, C, H, W] = x.shape, [kh, kw] = at.kernel_shape, [sh, sw] = at.strides ?? [kh, kw];
  const [pt, pl, pb, pr] = at.pads ?? [0, 0, 0, 0];
  if (at.ceil_mode) throw new Error('MaxPool with ceil_mode not run here');
  const OH = Math.floor((H + pt + pb - kh) / sh) + 1, OW = Math.floor((W + pl + pr - kw) / sw) + 1, y = T([1, C, OH, OW]);
  const X = x.data, Y = y.data;
  if (kh === 3 && kw === 3) {
    // Unrolled 3x3 path: interior pixels need no bounds checks; border rows
    // and columns skip out-of-bounds taps (ONNX MaxPool pads with -Infinity).
    const oyIn0 = Math.max(0, Math.ceil(pt / sh)), oyIn1 = Math.min(OH, Math.floor((H - 3 + pt) / sh) + 1);
    const oxIn0 = Math.max(0, Math.ceil(pl / sw)), oxIn1 = Math.min(OW, Math.floor((W - 3 + pl) / sw) + 1);
    const poolEdge = (cin, cout, oy, ox) => {
      let m = -Infinity;
      for (let ky = 0; ky < 3; ky++) {
        const iy = oy * sh - pt + ky;
        if (iy < 0 || iy >= H) continue;
        const r = cin + iy * W;
        for (let kx = 0; kx < 3; kx++) {
          const ix = ox * sw - pl + kx;
          if (ix < 0 || ix >= W) continue;
          const v = X[r + ix]; if (v > m) m = v;
        }
      }
      Y[cout + oy * OW + ox] = m;
    };
    for (let c = 0; c < C; c++) {
      const cin = c * H * W, cout = c * OH * OW;
      for (let oy = 0; oy < oyIn0; oy++) for (let ox = 0; ox < OW; ox++) poolEdge(cin, cout, oy, ox);
      for (let oy = oyIn0; oy < oyIn1; oy++) {
        for (let ox = 0; ox < oxIn0; ox++) poolEdge(cin, cout, oy, ox);
        const r0 = cin + (oy * sh - pt) * W - pl, r1 = r0 + W, r2 = r1 + W, orow = cout + oy * OW;
        for (let ox = oxIn0; ox < oxIn1; ox++) {
          const i = ox * sw;
          let m = X[r0 + i];
          let v = X[r0 + i + 1]; if (v > m) m = v;
          v = X[r0 + i + 2]; if (v > m) m = v;
          v = X[r1 + i]; if (v > m) m = v;
          v = X[r1 + i + 1]; if (v > m) m = v;
          v = X[r1 + i + 2]; if (v > m) m = v;
          v = X[r2 + i]; if (v > m) m = v;
          v = X[r2 + i + 1]; if (v > m) m = v;
          v = X[r2 + i + 2]; if (v > m) m = v;
          Y[orow + ox] = m;
        }
        for (let ox = oxIn1; ox < OW; ox++) poolEdge(cin, cout, oy, ox);
      }
      for (let oy = Math.max(oyIn0, oyIn1); oy < OH; oy++) for (let ox = 0; ox < OW; ox++) poolEdge(cin, cout, oy, ox);
    }
    return y;
  }
  // Out-of-bounds taps are skipped (ONNX MaxPool pads with -Infinity).
  for (let c = 0; c < C; c++) for (let oy = 0; oy < OH; oy++) for (let ox = 0; ox < OW; ox++) {
    let m = -Infinity;
    for (let ky = 0; ky < kh; ky++) {
      const iy = oy * sh - pt + ky;
      if (iy < 0 || iy >= H) continue;
      for (let kx = 0; kx < kw; kx++) {
        const ix = ox * sw - pl + kx;
        if (ix < 0 || ix >= W) continue;
        m = Math.max(m, X[(c * H + iy) * W + ix]);
      }
    }
    Y[(c * OH + oy) * OW + ox] = m;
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
    if (ints) { for (let j = 0; j < n; j++) y.data[o++] = x.data[src + j]; }
    else { y.data.set(x.data.subarray(src, src + n), o); o += n; }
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

// Cached per graph so g.nodes is never mutated (watchscaletest (a) checks raw counts).
const fusionCache = new WeakMap();
function fusionPlan(g) {
  let plan = fusionCache.get(g);
  if (plan) return plan;
  const uses = new Map();
  for (const nd of g.nodes) for (const x of nd.inputs) if (x) uses.set(x, (uses.get(x) ?? 0) + 1);
  const outs = new Set(g.outputs);
  plan = new Array(g.nodes.length).fill(null);
  for (let i = 0; i + 1 < g.nodes.length; i++) {
    const nd = g.nodes[i], next = g.nodes[i + 1];
    if (nd.op !== 'Conv' || nd.attrs._relu) continue;
    const out = nd.outputs[0];
    if (outs.has(out) || uses.get(out) !== 1 || next.inputs[0] !== out) continue;
    if (next.op === 'Relu') plan[i] = { act: 1, alpha: 0, out: next.outputs[0] };
    else if (next.op === 'LeakyRelu') plan[i] = { act: 2, alpha: next.attrs.alpha ?? 0.01, out: next.outputs[0] };
  }
  fusionCache.set(g, plan);
  return plan;
}

/** Run a graph read by readOnnx on one input tensor. Returns every output by name. */
export function runOnnx(g, input) {
  const env = new Map([[g.inputs.find(n => !g.init.has(n)), input]]);
  const get = n => env.get(n) ?? (g.init.has(n) ? asTensor(g.init.get(n)) : undefined);
  const plan = fusionPlan(g);
  for (let ni = 0; ni < g.nodes.length; ni++) {
    const nd = g.nodes[ni];
    const [a, b, c, d] = nd.inputs.map(n => (n ? get(n) : null)), at = nd.attrs;
    let y;
    switch (nd.op) {
      case 'Conv': {
        const fuse = plan[ni];
        if (fuse) {
          y = conv(a, b, c, at, fuse.act, fuse.alpha);
          env.set(fuse.out, y);
          ni++;
          continue;
        }
        // A Relu folded into the Conv before it (watchprofile.mjs fold).
        y = conv(a, b, c, at, at._relu ? 1 : 0, 0);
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

const rotateRgb90 = (px, W, H, cw) => {
  const out = Buffer.allocUnsafe(W * H * 3);
  if (cw) {
    for (let y = 0; y < H; y++) {
      const rx = H - 1 - y;
      for (let x = 0; x < W; x++) {
        const s = (y * W + x) * 3, d = (x * H + rx) * 3;
        out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2];
      }
    }
  } else {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const s = (y * W + x) * 3, d = ((W - 1 - x) * H + y) * 3;
        out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2];
      }
    }
  }
  return out;
};

const unrotateFace = (f, W, H, cw) => {
  const x = cw ? f.y : W - f.y - f.h;
  const y = cw ? H - f.x - f.w : f.x;
  const kps = f.kps ? f.kps.map(([kx, ky]) => (cw ? [ky, H - kx] : [W - ky, kx])) : null;
  // On a 90-degree-turned face the chin-to-brow height runs along x in the
  // upright frame (`f.h`, equal to the mapped box's `w`), so `faceH` keeps
  // that anatomical height beside the upright box for shot scale and opening
  // sizing without skewing safe-zone boxes.
  return { x, y, w: f.h, h: f.w, faceH: f.h, score: f.score, kps };
};

/**
 * Faces in one RGB frame, falling back to 90-degree clockwise and
 * counter-clockwise copies only when the upright pass finds none (PLAN R-428:
 * YuNet misses faces lying sideways). Keeps the turned pass with the higher
 * top score and maps every box and landmark back into upright (W, H)
 * coordinates; turned finds carry their chin-to-brow height as `faceH`.
 */
export function detectFacesTurned(g, px, W, H, opts) {
  const up = detectFaces(g, px, W, H, opts);
  if (up.length) return up;
  const cw = detectFaces(g, rotateRgb90(px, W, H, true), H, W, opts);
  const ccw = detectFaces(g, rotateRgb90(px, W, H, false), H, W, opts);
  if (!cw.length && !ccw.length) return up;
  const useCw = !ccw.length || (cw.length && cw[0].score >= ccw[0].score);
  return (useCw ? cw : ccw).map(f => unrotateFace(f, W, H, useCw));
}

const faceHeight = f => f.faceH ?? f.h;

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
 *
 * `W` is the picture's width as shown, for a frame wider than 16:9 (R-188);
 * without it the height alone is used. `times` is the share of the shot's
 * frames at each coarse size, `unknown` for the ones with no face, and
 * `change` { from, to } the names of its first and last thirds when they are
 * different sizes (R-47).
 */
export function shotScaleFrom(frameFaces, H, W = 0) {
  const shares = frameFaces.map(fs => (fs.length ? Math.max(...fs.map(faceHeight)) / H : 0));
  const with_ = shares.filter(v => v > 0).sort((a, b) => a - b);
  const faces = Math.max(0, ...frameFaces.map(fs => fs.length));
  if (!with_.length || with_.length < shares.length * scaleWeights().faceShare) return { face: null, faces: 0, times: { close: 0, medium: 0, wide: 0, unknown: 1 }, change: null, ...scaleOf(null) };
  const k = H / screenHeight(W, H), times = { close: 0, medium: 0, wide: 0, unknown: 0 };
  for (const v of shares) times[scaleOf(v * k).coarse] += 1 / shares.length;
  const mid = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null);
  // The first and last thirds of the frames with a face, in time order.
  const seen = shares.filter(v => v > 0), n3 = Math.max(1, Math.floor(seen.length / 3));
  const a = mid(seen.slice(0, n3)), b = mid(seen.slice(-n3)), sa = scaleOf(a * k), sb = scaleOf(b * k);
  const change = seen.length > 1 && sa.coarse !== sb.coarse && Math.max(a / b, b / a) >= scaleWeights().moveRatio ? { from: sa.name, to: sb.name } : null;
  const m = with_.length % 2 ? with_[(with_.length - 1) / 2] : (with_[with_.length / 2 - 1] + with_[with_.length / 2]) / 2;
  return { face: m, faces, times, change, ...scaleOf(m * k) };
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
      late(`${pre}setpts=PTS-STARTPTS,select='${sel}',scale=-2:${INPUT_H}:flags=area,showinfo`),
      '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err);
      const W = m ? +m[1] : 0, H = m ? +m[2] : 0, size = W * H * 3;
      // The width as shown: scale keeps a stored picture's pixel shape (an
      // anamorphic 720x480 DVD stays 480x320 here), so the shape it is meant
      // to be seen at is ffmpeg's DAR, on the same line.
      const dar = m ? /DAR (\d+):(\d+)/.exec(err.slice(m.index, err.indexOf('\n', m.index + m[0].length))) : null;
      const shownW = dar && +dar[2] ? (H * +dar[1]) / +dar[2] : W;
      const pts = [...err.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.]+)/g)].map(x => Number(x[1]));
      const b = Buffer.concat(chunks), frames = [];
      for (let i = 0; size && i < Math.min(pts.length, Math.floor(b.length / size)); i++) frames.push({ t: pts[i], px: b.subarray(i * size, (i + 1) * size), W, H, shownW });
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
    for (const f of ff_) { f.faces ??= detectFacesTurned(g, f.px, f.W, f.H); f.shot ??= s; }
  }
  // The opening is read from its own three frames and from every shot
  // frame inside its three seconds: Big Buck Bunny's close-up of the rabbit
  // (0:00.7 to 3.8) had a face in the shot read and none at 0.5, 1.5 and
  // 2.5 s, and the hook scored "face 0" over it (PLAN R-172).
  const shotOpen = times.map((t, i) => ({ t, f: frames[i] })).filter(x => x.f && x.t < from + 3).map(x => x.f);
  const of = [...new Set([...frames.slice(times.length).filter(Boolean), ...shotOpen])];
  for (const f of of) { f.faces ??= detectFacesTurned(g, f.px, f.W, f.H); f.shot ??= shotAt(from + f.t); }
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
    if (!ff_.length) { Object.assign(list[s], { scale: null, coarse: null, face: null, faces: 0, scaleTimes: null, scaleChange: null }); continue; }
    const found = ff_.map(f => f.faces);
    const r = shotScaleFrom(found, ff_[0].H, ff_[0].shownW);
    // By shot number: a shot with no decoded frame has no row, so an index would slip.
    const ps = ppl ? pplSum.perShot.find(p => p.n === list[s].n) ?? null : null;
    if (r.name === 'no face' && ps?.body != null) {
      // On a scope frame, against the 16:9 frame it was cut from, as a face is (R-188).
      const { H, shownW } = ff_[0], bs = bodyScaleOf((ps.body * H) / screenHeight(shownW, H), ps.bodyAspect);
      Object.assign(list[s], {
        scale: `${bs.name}, from a body, no face showing`,
        coarse: bs.coarse,
        scaleFrom: 'body',
        scaleTimes: { close: 0, medium: 0, wide: 0, unknown: 0, [bs.coarse]: 1 },
        scaleChange: null,
        face: null,
        faces: 0,
        faceIn: found.filter(x => x.length).length / found.length,
        body: ps.body,
        bodyAspect: ps.bodyAspect,
        peopleCount: ps.peopleCount,
        seenFromBehind: ps.seenFromBehind,
      });
    } else {
      Object.assign(list[s], { scale: r.name, coarse: r.coarse, face: r.face, faces: r.faces, scaleTimes: r.times, scaleChange: r.change, faceIn: found.filter(x => x.length).length / found.length });
      if (ps) Object.assign(list[s], { body: ps.body, bodyAspect: ps.bodyAspect, peopleCount: ps.peopleCount, seenFromBehind: ps.seenFromBehind });
    }
  }
  const openFaces = of.map(f => f.faces);
  // How sure each is, for design.json (R-81).
  // The margin is taken on the height the size was graded by: on a scope frame
  // that is the 16:9 frame it was cut from (screenHeight, R-188), or a shot sitting
  // on a line would read as sure.
  for (const [s, x] of list.entries()) if (x.scale) {
    const { H, shownW } = perShot[s][0];
    Object.assign(x, { faceScore: faceScore(perShot[s].map(f => f.faces)), scaleMargin: x.scaleFrom === 'body' ? null : scaleMargin({ ...x, face: x.face && (x.face * H) / screenHeight(shownW, H) }) });
  }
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
  if (of.length) opening.towardCamera = openFaces.filter(fs => fs.length && headTurn(fs.reduce((p, q) => (faceHeight(q) > faceHeight(p) ? q : p)).kps)?.toward).length / of.length;
  // Screen time, head turn and the opt-in expression read (watchfaces.mjs),
  // from the frames already decoded and the faces already found.
  let expr = exprModel, exprError = null;
  if (expressions && !expr) { try { expr = await loadExpressions({ env }); } catch (e) { exprError = e.message; } }
  const faces = faceRead(list, perShot, { expr: expressions ? expr : null, exprError });
  faces.profile = prof ? { runs: profRuns, seconds: profSec, unconfirmed } : { error: profError ?? 'turned off (weights.profile.on)' };
  const sum = scaleSummary(list, opening, times.length && frames[0] ? { W: frames[0].shownW, H: frames[0].H } : null);
  // The largest face of every frame looked at, in fractions of the frame, for
  // the platform safe zones (R-136, watchplatform.mjs); not in design.json.
  const boxes = perShot.flat().filter(f => f.faces?.length).map(f => {
    const b = f.faces.reduce((p, q) => (faceHeight(q) > faceHeight(p) ? q : p));
    return { x: b.x / f.W, y: b.y / f.H, w: b.w / f.W, h: b.h / f.H, t: from + f.t };
  });
  return { ...sum, faces, people: pplSum, boxes, lines: [...sum.lines, ...faceLines(faces), ...peopleLines(pplSum)], seconds: (Date.now() - t0) / 1000 };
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
  const hit = frames.filter(f => detectFacesTurned(g, f.px, f.W, f.H).length).length;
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
  const heights = frameFaces.flat().map(f => faceHeight(f) / H);
  return {
    seconds: 3, frames: frameFaces.length, hasFace: heights.length > 0,
    faceCount: Math.max(0, ...frameFaces.map(fs => fs.length)),
    maxFaceHeight: heights.length ? Math.max(...heights) : null,
  };
}

/**
 * The counts, the closest and the summary lines, from shots already graded.
 * `counts` has each shot once, `unknown` for those with no face to size;
 * `timeShare` is each size's share of the running time that could be sized,
 * null when none could, and `unknownShare` the rest's share of all of it.
 * A shot graded without `scaleTimes` counts whole at its own size.
 * `frame` { W, H } is the picture's shape as shown, named when it is wider
 * than 16:9.
 */
export function scaleSummary(list, opening = null, frame = null) {
  const graded = list.filter(s => s.scale);
  const counts = { close: 0, medium: 0, wide: 0, unknown: 0 }, byName = {}, sec = { close: 0, medium: 0, wide: 0, unknown: 0 };
  for (const s of graded) {
    // A caller's shots graded before R-46 say 'wide' for a shot with no face.
    const own = s.scale === 'no face' ? 'unknown' : s.coarse;
    counts[own]++; byName[s.scale] = (byName[s.scale] ?? 0) + 1;
    const t = s.scaleTimes ?? { [own]: 1 };
    for (const c of Object.keys(sec)) sec[c] += (t[c] ?? 0) * s.length;
  }
  const withFace = graded.filter(s => s.face);
  const fromBody = graded.filter(s => s.scaleFrom === 'body');
  const closestFace = withFace.length ? withFace.reduce((a, b) => (b.face > a.face ? b : a)) : null;
  const closestBody = !closestFace && fromBody.length ? fromBody.reduce((a, b) => ((b.body ?? 0) > (a.body ?? 0) ? b : a)) : null;
  const sized = sec.close + sec.medium + sec.wide, total = sized + sec.unknown;
  const timeShare = c => (sized > 0 ? sec[c] / sized : null);
  const res = { counts, byName,
    closest: closestFace
      ? { n: closestFace.n, start: closestFace.start, face: closestFace.face, scale: closestFace.scale }
      : closestBody
        ? { n: closestBody.n, start: closestBody.start, face: null, body: closestBody.body, scale: closestBody.scale, scaleFrom: 'body' }
        : null,
    timeShare: { close: timeShare('close'), medium: timeShare('medium'), wide: timeShare('wide') }, unknownShare: total > 0 ? sec.unknown / total : null,
    changes: graded.filter(s => s.scaleChange).map(s => ({ n: s.n, start: s.start, ...s.scaleChange })),
    noFace: byName['no face'] ?? 0,
    ...(fromBody.length ? { fromBody: fromBody.length } : {}),
    graded: graded.length,
    // Of the shots with no size, those where the detector did find a face,
    // in fewer than half the frames looked at (scaleWeights().faceShare):
    // "no face found" was said of them too, beside a face line that counted
    // their faces (PLAN R-172, Big Buck Bunny's shot 2).
    someFace: graded.filter(s => s.scale === 'no face' && s.faceIn > 0).length };
  if (frame?.W > 0 && frame.W / frame.H > scaleWeights().wider * 1.02) res.frame = frame.W / frame.H;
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
  const some = r.someFace ?? 0, nobody = r.noFace - some, S = (k, one, more) => (k > 1 ? more : one);
  const time = r.timeShare.close == null ? '' : ` (close ${pct(r.timeShare.close)}, medium ${pct(r.timeShare.medium)}, wide ${pct(r.timeShare.wide)} of the ${r.unknownShare > 0.005 ? `time a face could be sized; ${pct(r.unknownShare)} of the running time has none` : 'running time'})`;
  const none = (nobody > 0 ? `; ${nobody} ${S(nobody, 'shot has', 'shots have')} no face found, so no size (a wide shot, no one in it, a face turned away or drawn, or an extreme close-up cut by the frame: grade ${S(nobody, 'it', 'them')} by eye)` : '')
    + (some > 0 ? `; ${some} ${S(some, 'shot has', 'shots have')} a face in under half of ${S(some, 'its', 'their')} frames, too seldom to size the shot by` : '');
  const ch = r.changes ?? [], moves = ch.length ? `; ${ch.slice(0, 3).map(c => `shot ${c.n} goes from ${c.from} to ${c.to}`).join(', ')}${ch.length > 3 ? ` and ${ch.length - 3} more change size` : ''}` : '';
  const wide = r.frame ? `; the frame is ${r.frame.toFixed(2)}:1, so faces are sized as it plays, letterboxed on a 16:9 screen` : '';
  const closest = r.closest
    ? (r.closest.scaleFrom === 'body'
      ? `; closest shot ${r.closest.n} at ${stamp(r.closest.start)}, ${scalePhrase(r.closest.scale)} (body ${pct(r.closest.body)} of the frame's height)`
      : `; closest shot ${r.closest.n} at ${stamp(r.closest.start)}, ${scalePhrase(r.closest.scale)} (face ${pct(r.closest.face)} of the frame's height)`)
    : '';
  const how = r.fromBody ? `from faces; ${r.fromBody} from a body, no face showing` : 'from faces';
  return [`- shot scale (${how}): ${n === 1 ? 'one shot, ' : ''}${bits || 'no shot sized'}${time}${closest}${moves}${none}${wide}`];
}

/** For design.json. */
export function scaleOut(r) {
  if (!r) return null;
  const { lines, boxes, ...rest } = r;
  return rest;
}
