/**
 * What is heard, by time (PLAN R-63): speech, music, applause, a tone, noise,
 * silence and the rest of AudioSet's 521 classes, every 0.48 s, read by
 * YAMNet. The `sound` describer of advanced mode (scripts/watchdescribe.mjs).
 *
 * Who asked: the agent that judges a reelreader watch cannot hear. It reads
 * the sheets and the numbers, and the numbers of sound were loudness, onsets
 * and beats (watch.mjs): how loud and when, never what. A talk and a song at
 * the same loudness read the same; a film whose score drops out under a line
 * of dialogue read as quieter. What the sound is needs a classifier.
 *
 * The model. YAMNet (Plakal and Ellis, Google, in tensorflow/models under
 * research/audioset/yamnet, Apache-2.0): MobileNet v1 (Howard et al. 2017)
 * trained on AudioSet (Gemmeke et al. 2017, about two million ten-second
 * clips from video, 527 labels of which it keeps 521). It is the small
 * tagger in common use: 3.7 million weights, a 96 x 64 log-mel patch in and
 * 521 scores out. The weights are fetched once from the file its authors
 * publish (storage.googleapis.com/audioset/yamnet.h5, 15.3 MB, unchanged
 * since 2019), checked against the SHA-256 written below and kept in the
 * user's cache folder beside the face model (scripts/watchscale.mjs); the
 * class names from its class map at a fixed commit of tensorflow/models.
 * REELREADER_SOUND_MODEL names a copy of the .h5 already on disk.
 *
 * Why no runtime. As with the face model, the usual way (TensorFlow, or an
 * ONNX runtime) is hundreds of megabytes to install for one read. The .h5 is
 * HDF5, which is a large format, but a Keras weights file uses a small corner
 * of it: version 0 superblock, groups as symbol tables (a B-tree of nodes
 * that name their children through a local heap), each weight one contiguous
 * little-endian float32 array. That corner is read below in about a hundred
 * lines, and anything else in the file stops the read with a message rather
 * than a wrong number. The network itself is fourteen layers of one kind
 * (3 x 3 convolution, then thirteen depthwise-and-pointwise pairs, each with
 * a batch norm and a ReLU), a mean over the patch and one dense layer with a
 * sigmoid, written out in plain loops. Batch norm is folded into the weights
 * once, when they are read (YAMNet's has no scale, only centre: y = (x -
 * mean) / sqrt(var + 1e-4) + beta).
 *
 * The front end is the one YAMNet was trained with (its features.py, not
 * the TFLite variant): 16 kHz mono, a 25 ms periodic Hann window every 10 ms,
 * each frame zero-padded at its end to 512 for the FFT, the magnitude
 * through a 64-band mel bank from 125 to 7500 Hz on the HTK mel scale (as
 * tf.signal.linear_to_mel_weight_matrix makes it, the DC bin dropped), log
 * of that plus 0.001, and patches of 96 frames every 48. The waveform is
 * padded with silence to a whole number of patches, as YAMNet pads it.
 *
 * Checked against TensorFlow running the authors' own yamnet.py on the same
 * waveform while this was written (scripts/watchdescribetest.mjs keeps the
 * known answers that came out of it): the largest difference over all 24 x
 * 521 scores of a 12 s made clip was 0.0002 (the FFT here is in doubles,
 * TensorFlow's in floats), and every patch's top class the same. It reads one
 * second of sound in about 0.15 s on one core of the cloud machine it was
 * written on.
 *
 * What it says, and what it does not. A score is the model's belief that
 * the class is present in that 0.96 s, each class on its own (sigmoid, so
 * several can be high at once: music and singing together). AudioSet's
 * labels are what people heard in YouTube clips, so "Music" and "Speech" are
 * reliable and the rarer classes less so; the evidence names the class and
 * its score and leaves the judging to the reader. Its times are the middle
 * half of each patch (patches every 0.48 s, 0.96 s long), so a sound is
 * placed to about a quarter of a second.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cacheDir } from './watchscale.mjs';

const MODELS_COMMIT = '8f3b2e48fff92a7fa8d504908b51a6eb51e868a0';
export const SOUND_MODEL = Object.freeze({
  file: 'yamnet.h5',
  url: 'https://storage.googleapis.com/audioset/yamnet.h5',
  sha256: '13c3308955bbfaef262f175ac9c40e47b134573a93984f009220dd7cc12a1744',
  bytes: 15296092,
});
export const SOUND_CLASSES = Object.freeze({
  file: 'yamnet_class_map.csv',
  url: `https://raw.githubusercontent.com/tensorflow/models/${MODELS_COMMIT}/research/audioset/yamnet/yamnet_class_map.csv`,
  sha256: 'cdf24d193e196d9e95912a2667051ae203e92a2ba09449218ccb40ef787c6df2',
  bytes: 14096,
});

export const RATE = 16000;
/** ffmpeg's word, across its versions, for a file with no sound track to take. */
export const NO_STREAM = /does not contain any stream|matches no streams/i;
const WIN = 400, HOP = 160, NFFT = 512, BINS = NFFT / 2 + 1, MELS = 64;
const PATCH = 96, PATCH_HOP = 48;
/** Seconds between patches, and a patch's length. */
export const PATCH_SECONDS = 0.96, PATCH_HOP_SECONDS = 0.48;

const sha = b => crypto.createHash('sha256').update(b).digest('hex');

/**
 * A file's bytes, the way the face model's are got: a named copy (checked),
 * else the cached copy (checked), else fetched once (checked) and cached.
 * Throws with a sentence the evidence can print when none is to be had.
 */
async function pinnedBytes(spec, { env = process.env, fetcher = globalThis.fetch, named = '' } = {}) {
  if (named) {
    const b = fs.readFileSync(named);
    if (sha(b) !== spec.sha256) throw new Error(`${named} is not ${spec.file} (its SHA-256 differs)`);
    return b;
  }
  const dir = cacheDir(env), file = path.join(dir, spec.file);
  if (fs.existsSync(file)) { const b = fs.readFileSync(file); if (sha(b) === spec.sha256) return b; }
  let b;
  try {
    const r = await fetcher(spec.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    b = Buffer.from(await r.arrayBuffer());
  } catch (e) { throw new Error(`could not fetch ${spec.file} (${e.cause?.code ?? e.message}); set REELREADER_SOUND_MODEL to a copy of ${SOUND_MODEL.file} and keep ${SOUND_CLASSES.file} beside it`); }
  if (sha(b) !== spec.sha256) throw new Error(`${spec.file} as fetched does not match its SHA-256, so it was not used`);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file); } catch { /* an unwritable cache only costs a fetch next time */ }
  return b;
}

/** Whether the model is on this machine already (cached or named), without fetching it. */
export function soundModelHere(env = process.env) {
  if (env.REELREADER_SOUND_MODEL) return fs.existsSync(env.REELREADER_SOUND_MODEL);
  return fs.existsSync(path.join(cacheDir(env), SOUND_MODEL.file));
}

// ---------------------------------------------------------------- reading .h5

/**
 * Every dataset in an HDF5 file of the kind Keras writes, as a Map from its
 * path ('layer1/conv/layer1/conv/kernel:0') to { shape, data: Float32Array }.
 * Only the corner of HDF5 named in the header is read; anything outside it
 * throws, naming what it met.
 */
export function readH5(buf) {
  const sig = [0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!sig.every((v, i) => buf[i] === v)) throw new Error('not an HDF5 file');
  if (buf[8] !== 0) throw new Error(`HDF5 superblock version ${buf[8]}; only 0 is read`);
  if (buf[13] !== 8 || buf[14] !== 8) throw new Error('HDF5 offsets or lengths not 8 bytes');
  const u8 = o => buf[o], u16 = o => buf.readUInt16LE(o), u32 = o => buf.readUInt32LE(o);
  const u64 = o => Number(buf.readBigUInt64LE(o));
  const ascii = (o, n) => buf.toString('latin1', o, o + n);
  // The root's symbol table entry follows the eight-byte addresses at 24.
  const rootHeader = u64(56 + 8);

  /** An object header's messages, continuation blocks followed (version 1 headers only). */
  function messages(at) {
    if (u8(at) !== 1) throw new Error(`object header version ${u8(at)} at ${at}; only 1 is read`);
    const count = u16(at + 2), size = u32(at + 8);
    const out = [], blocks = [[at + 16, size]];
    while (blocks.length && out.length < count) {
      const [start, len] = blocks.shift();
      for (let p = start; p + 8 <= start + len && out.length < count;) {
        const type = u16(p), n = u16(p + 2);
        const body = p + 8;
        if (type === 0x10) blocks.push([u64(body), u64(body + 8)]);
        out.push({ type, body, n });
        p = body + n;
      }
    }
    return out;
  }

  /** A name from a local heap. */
  function heapName(heap, off) {
    if (ascii(heap, 4) !== 'HEAP') throw new Error('no local heap where a group names its children');
    const data = u64(heap + 24);
    let e = data + off; while (buf[e] !== 0) e++;
    return ascii(data + off, e - (data + off));
  }

  /** A group's children as [name, object header address], through its B-tree. */
  function children(btree, heap) {
    const out = [];
    const walk = node => {
      if (ascii(node, 4) !== 'TREE') throw new Error('no group B-tree where one was named');
      if (u8(node + 4) !== 0) throw new Error('a B-tree that is not a group B-tree');
      const level = u8(node + 5), used = u16(node + 6);
      // keys and children alternate after the 24-byte head: key0 child0 key1 child1 ... keyN
      for (let i = 0; i < used; i++) {
        const child = u64(node + 24 + 8 + i * 16);
        if (level > 0) { walk(child); continue; }
        if (ascii(child, 4) !== 'SNOD') throw new Error('no symbol node where a group lists its children');
        const n = u16(child + 6);
        for (let k = 0; k < n; k++) {
          const e = child + 8 + k * 40;
          out.push([heapName(heap, u64(e)), u64(e + 8)]);
        }
      }
    };
    walk(btree);
    return out;
  }

  const found = new Map();
  const visit = (at, name) => {
    const msgs = messages(at);
    const symtab = msgs.find(m => m.type === 0x11);
    if (symtab) {
      for (const [child, header] of children(u64(symtab.body), u64(symtab.body + 8))) visit(header, name ? `${name}/${child}` : child);
      return;
    }
    const space = msgs.find(m => m.type === 0x01), type = msgs.find(m => m.type === 0x03), layout = msgs.find(m => m.type === 0x08);
    if (!space || !type || !layout) return; // not a dataset (an empty group written without a table)
    const sv = u8(space.body), rank = u8(space.body + 1);
    const dims0 = space.body + (sv === 1 ? 8 : 4);
    const shape = Array.from({ length: rank }, (_, i) => u64(dims0 + i * 8));
    const cls = u8(type.body) & 0x0f, bits = u8(type.body + 1), tsize = u32(type.body + 4);
    if (cls !== 1 || tsize !== 4 || (bits & 1)) throw new Error(`${name}: not little-endian float32`);
    const lv = u8(layout.body);
    let addr;
    if (lv === 3) {
      if (u8(layout.body + 1) !== 1) throw new Error(`${name}: not stored contiguous (layout class ${u8(layout.body + 1)})`);
      addr = u64(layout.body + 2);
    } else if (lv === 1 || lv === 2) {
      if (u8(layout.body + 2) !== 1) throw new Error(`${name}: not stored contiguous`);
      addr = u64(layout.body + 8);
    } else throw new Error(`${name}: layout message version ${lv}`);
    const len = shape.reduce((a, b) => a * b, 1);
    const data = new Float32Array(len);
    for (let i = 0; i < len; i++) data[i] = buf.readFloatLE(addr + i * 4);
    found.set(name, { shape, data });
  };
  visit(rootHeader, '');
  return found;
}

// ---------------------------------------------------------------- the network

const LAYERS = [
  ['conv', 2, 32], ['sep', 1, 64], ['sep', 2, 128], ['sep', 1, 128], ['sep', 2, 256], ['sep', 1, 256],
  ['sep', 2, 512], ['sep', 1, 512], ['sep', 1, 512], ['sep', 1, 512], ['sep', 1, 512], ['sep', 1, 512],
  ['sep', 2, 1024], ['sep', 1, 1024],
];
const EPS = 1e-4;

/** A batch norm's weights as a scale and a shift per channel. */
function bn(w, prefix) {
  const beta = w.get(`${prefix}/beta:0`).data, mean = w.get(`${prefix}/moving_mean:0`).data, v = w.get(`${prefix}/moving_variance:0`).data;
  const scale = new Float32Array(beta.length), shift = new Float32Array(beta.length);
  for (let c = 0; c < beta.length; c++) { scale[c] = 1 / Math.sqrt(v[c] + EPS); shift[c] = beta[c] - mean[c] * scale[c]; }
  return { scale, shift };
}

/** YAMNet's weights read from the .h5, batch norms folded in. */
export function yamnetNet(h5) {
  const need = k => { const d = h5.get(k); if (!d) throw new Error(`the sound model has no ${k}`); return d; };
  const layers = LAYERS.map(([kind, stride, out], i) => {
    const L = `layer${i + 1}`;
    if (kind === 'conv') {
      const k = need(`${L}/conv/${L}/conv/kernel:0`).data; // 3,3,1,32
      const { scale, shift } = bn(h5, `${L}/conv/bn/${L}/conv/bn`);
      const W = new Float32Array(k.length);
      for (let j = 0; j < 9; j++) for (let o = 0; o < out; o++) W[j * out + o] = k[j * out + o] * scale[o];
      return { kind, stride, out, W, b: shift };
    }
    const dk = need(`${L}/depthwise_conv/${L}/depthwise_conv/depthwise_kernel:0`); // 3,3,C,1
    const C = dk.shape[2];
    const d = bn(h5, `${L}/depthwise_conv/bn/${L}/depthwise_conv/bn`);
    const D = new Float32Array(9 * C);
    for (let j = 0; j < 9; j++) for (let c = 0; c < C; c++) D[j * C + c] = dk.data[j * C + c] * d.scale[c];
    const pk = need(`${L}/pointwise_conv/${L}/pointwise_conv/kernel:0`).data; // 1,1,C,out
    const p = bn(h5, `${L}/pointwise_conv/bn/${L}/pointwise_conv/bn`);
    const P = new Float32Array(C * out);
    for (let c = 0; c < C; c++) for (let o = 0; o < out; o++) P[c * out + o] = pk[c * out + o] * p.scale[o];
    return { kind, stride, in: C, out, D, db: d.shift, P, pb: p.shift };
  });
  return { layers, dense: need('logits/logits/kernel:0').data, bias: need('logits/logits/bias:0').data };
}

// TensorFlow's 'same' padding: the extra row or column goes after.
const padBefore = (n, s, k = 3) => Math.floor(Math.max((Math.ceil(n / s) - 1) * s + k - n, 0) / 2);

/** One 96 x 64 log-mel patch through the network: 521 scores (sigmoid) and the 1024 embedding. */
export function yamnetPatch(net, patch) {
  let H = PATCH, W = MELS, C = 1, x = patch;
  for (const L of net.layers) {
    const s = L.stride, OH = Math.ceil(H / s), OW = Math.ceil(W / s), pt = padBefore(H, s), pl = padBefore(W, s);
    if (L.kind === 'conv') {
      const y = new Float32Array(OH * OW * L.out);
      for (let oy = 0; oy < OH; oy++) for (let ox = 0; ox < OW; ox++) {
        const o0 = (oy * OW + ox) * L.out;
        for (let o = 0; o < L.out; o++) y[o0 + o] = L.b[o];
        for (let ky = 0; ky < 3; ky++) {
          const iy = oy * s + ky - pt; if (iy < 0 || iy >= H) continue;
          for (let kx = 0; kx < 3; kx++) {
            const ix = ox * s + kx - pl; if (ix < 0 || ix >= W) continue;
            const v = x[iy * W + ix], w0 = (ky * 3 + kx) * L.out;
            for (let o = 0; o < L.out; o++) y[o0 + o] += v * L.W[w0 + o];
          }
        }
        for (let o = 0; o < L.out; o++) if (y[o0 + o] < 0) y[o0 + o] = 0;
      }
      x = y; H = OH; W = OW; C = L.out; continue;
    }
    // depthwise 3x3
    const d = new Float32Array(OH * OW * C);
    for (let oy = 0; oy < OH; oy++) for (let ox = 0; ox < OW; ox++) {
      const o0 = (oy * OW + ox) * C;
      for (let c = 0; c < C; c++) d[o0 + c] = L.db[c];
      for (let ky = 0; ky < 3; ky++) {
        const iy = oy * s + ky - pt; if (iy < 0 || iy >= H) continue;
        for (let kx = 0; kx < 3; kx++) {
          const ix = ox * s + kx - pl; if (ix < 0 || ix >= W) continue;
          const i0 = (iy * W + ix) * C, w0 = (ky * 3 + kx) * C;
          for (let c = 0; c < C; c++) d[o0 + c] += x[i0 + c] * L.D[w0 + c];
        }
      }
      for (let c = 0; c < C; c++) if (d[o0 + c] < 0) d[o0 + c] = 0;
    }
    // pointwise: (positions x C) times (C x out)
    const P = OH * OW, O = L.out, y = new Float32Array(P * O);
    for (let p = 0; p < P; p++) {
      const y0 = p * O, i0 = p * C;
      for (let o = 0; o < O; o++) y[y0 + o] = L.pb[o];
      for (let c = 0; c < C; c++) {
        const v = d[i0 + c]; if (v === 0) continue;
        const w0 = c * O;
        for (let o = 0; o < O; o++) y[y0 + o] += v * L.P[w0 + o];
      }
      for (let o = 0; o < O; o++) if (y[y0 + o] < 0) y[y0 + o] = 0;
    }
    x = y; H = OH; W = OW; C = O;
  }
  const emb = new Float32Array(C);
  for (let p = 0; p < H * W; p++) for (let c = 0; c < C; c++) emb[c] += x[p * C + c];
  for (let c = 0; c < C; c++) emb[c] /= H * W;
  const K = net.bias.length, scores = new Float32Array(K);
  for (let k = 0; k < K; k++) scores[k] = net.bias[k];
  for (let c = 0; c < C; c++) { const v = emb[c], w0 = c * K; for (let k = 0; k < K; k++) scores[k] += v * net.dense[w0 + k]; }
  for (let k = 0; k < K; k++) scores[k] = 1 / (1 + Math.exp(-scores[k]));
  return { scores, emb };
}

// ---------------------------------------------------------------- the front end

let MEL_ = null;
/** The 257 x 64 mel bank, as tf.signal.linear_to_mel_weight_matrix makes it. */
export function melBank() {
  if (MEL_) return MEL_;
  const mel = f => 1127 * Math.log(1 + f / 700);
  const lo = mel(125), hi = mel(7500);
  const edges = Array.from({ length: MELS + 2 }, (_, i) => lo + (hi - lo) * i / (MELS + 1));
  const m = new Float32Array(BINS * MELS);
  for (let b = 1; b < BINS; b++) {
    const f = mel(b * (RATE / 2) / (BINS - 1));
    for (let j = 0; j < MELS; j++) {
      const lower = (f - edges[j]) / (edges[j + 1] - edges[j]), upper = (edges[j + 2] - f) / (edges[j + 2] - edges[j + 1]);
      m[b * MELS + j] = Math.max(0, Math.min(lower, upper));
    }
  }
  return (MEL_ = m);
}

/** In-place radix-2 FFT of re/im (length a power of two). */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** The waveform padded with silence to a whole number of patches, as YAMNet's pad_waveform does. */
export function padWaveform(x) {
  const min = Math.trunc((PATCH_SECONDS + 0.025 - 0.010) * RATE), hop = Math.trunc(PATCH_HOP_SECONDS * RATE);
  const n = Math.max(x.length, min), after = n - min;
  const total = n + hop * Math.ceil(after / hop) - after;
  if (total === x.length) return x;
  const y = new Float32Array(total); y.set(x); return y;
}

/** Log-mel frames (frames x 64) of a 16 kHz mono waveform. */
export function logMel(x) {
  const frames = x.length >= WIN ? 1 + Math.floor((x.length - WIN) / HOP) : 0;
  const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN));
  const M = melBank(), out = new Float32Array(frames * MELS);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), mag = new Float64Array(BINS);
  for (let f = 0; f < frames; f++) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < WIN; i++) re[i] = x[f * HOP + i] * hann[i];
    fft(re, im);
    for (let b = 0; b < BINS; b++) mag[b] = Math.hypot(re[b], im[b]);
    for (let j = 0; j < MELS; j++) {
      let s = 0; for (let b = 1; b < BINS; b++) s += mag[b] * M[b * MELS + j];
      out[f * MELS + j] = Math.log(s + 0.001);
    }
  }
  return { frames, data: out };
}

/**
 * Scores of a 16 kHz mono waveform: one row of 521 per patch, every 0.48 s.
 * `onPatch(i, n)` hears progress.
 */
export function yamnetScores(net, wave, { onPatch } = {}) {
  const { frames, data } = logMel(padWaveform(wave));
  const n = frames >= PATCH ? 1 + Math.floor((frames - PATCH) / PATCH_HOP) : 0;
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push(yamnetPatch(net, data.subarray(i * PATCH_HOP * MELS, (i * PATCH_HOP + PATCH) * MELS)).scores);
    onPatch?.(i, n);
  }
  return rows;
}

// ---------------------------------------------------------------- the read

/** The 521 names from the class map CSV. */
export function classNames(csv) {
  return csv.trim().split(/\r?\n/).slice(1).map(l => {
    const m = l.match(/^\d+,[^,]+,(?:"(.*)"|(.*))$/);
    return (m[1] ?? m[2]).replace(/""/g, '"');
  });
}

let LOADED = null;
/** The network and its class names, fetched and read once a process. */
export async function loadSound(opts = {}) {
  if (!LOADED) {
    LOADED = (async () => {
      const env = opts.env ?? process.env, named = env.REELREADER_SOUND_MODEL || '';
      const h5 = await pinnedBytes(SOUND_MODEL, { ...opts, named });
      const csv = await pinnedBytes(SOUND_CLASSES, { ...opts, named: named && fs.existsSync(path.join(path.dirname(named), SOUND_CLASSES.file)) ? path.join(path.dirname(named), SOUND_CLASSES.file) : '' });
      return { net: yamnetNet(readH5(h5)), names: classNames(csv.toString('utf8')) };
    })();
    LOADED.catch(() => { LOADED = null; });
  }
  return LOADED;
}

/** A score counts as heard at this and over. */
export const HEARD = 0.2;

/**
 * Spans of sound from patch scores: each patch stands for the middle half of
 * its 0.96 s (t0 + 0.24 to t0 + 0.72, so patches tile the clip; the first from
 * its start and the last to its end), its top class
 * if that scores HEARD or more; neighbours with the same top class join into
 * one span, its confidence the mean score. `t0` is the waveform's start in the
 * clip, so the times are the clip's.
 */
export function soundSpans(rows, names, { t0 = 0, end = Infinity } = {}) {
  const spans = [];
  rows.forEach((s, i) => {
    let k = 0; for (let j = 1; j < s.length; j++) if (s[j] > s[k]) k = j;
    if (s[k] < HEARD) return;
    const a = t0 + i * PATCH_HOP_SECONDS + (i === 0 ? 0 : PATCH_SECONDS / 4), b = Math.min(end, t0 + i * PATCH_HOP_SECONDS + (i === rows.length - 1 ? PATCH_SECONDS : PATCH_SECONDS * 3 / 4));
    const last = spans.at(-1);
    if (last && last.value === names[k] && Math.abs(last.t1 - a) < 1e-6) { last.t1 = b; last.sum += s[k]; last.n++; return; }
    spans.push({ t0: a, t1: b, value: names[k], sum: s[k], n: 1 });
  });
  return spans.map(({ sum, n, ...x }) => ({ ...x, confidence: +(sum / n).toFixed(3) }));
}
