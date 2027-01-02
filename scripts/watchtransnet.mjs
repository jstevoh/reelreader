/**
 * TransNet V2 as an optional cut reader, for the watch tool (scripts/watch.mjs, PLAN R-89).
 *
 * What was measured: R-78 graded reelreader's cuts against a frame-exact key
 * on made reels (33 hard cuts and 13 dissolves) and found F1 0.85, where
 * PySceneDetect scored 0.89 and TransNet V2 (Souček and Lokoč 2020,
 * "TransNet V2: an effective deep network architecture for fast shot
 * transition detection") 0.99. reelreader's own read is a rule on sampled
 * frames: a cut is an outlier in colour or picture change, a dissolve is a
 * run whose frames are a mix of its ends (scripts/watchcuts.mjs). It misses a
 * hard cut into a fast shot or to black (R-82) and half the dissolves (R-84),
 * and a rule that caught those would fire on liquid footage that only moves.
 * TransNet V2 was trained on thousands of real and made transitions and sees
 * every frame, so `--cuts transnet` lets it read the cuts instead, on the
 * user's own machine, when they ask for it.
 *
 * Licences. The network and its weights are MIT (github.com/soCzech/TransNetV2,
 * copyright Tomáš Souček). The weights here come from the PyTorch port's
 * wheel on PyPI (transnetv2-pytorch 1.0.5, MIT, the original's weights
 * converted), fetched once into the user's cache, checked against the
 * wheel's SHA-256 as PyPI lists it, and never shipped in this package: the
 * package stays a few hundred kilobytes and has no required dependency.
 *
 * Why it runs here, in plain JavaScript. The usual ways to run it are the
 * Python port (needs PyTorch, about 800 MB) or onnxruntime-node (566 MB, see
 * scripts/watchscale.mjs on YuNet). Both are a lot to ask of someone who
 * wants better cuts. The network is small and regular: three stacks of
 * dilated 3D convolutions on 48x27 frames, factored into a 3x3 spatial
 * convolution and a 3-tap temporal one, batch norm, average pooling, two
 * similarity features (learned features and colour histograms compared
 * across 101 frames) and two dense layers, about 7.6 million weights. That is
 * a few hundred lines below, read straight from the port's .pth file (a zip
 * holding a pickle and raw float32 arrays, both decoded here) and checked
 * against PyTorch's own output on the same frames (watchtransnettest.mjs
 * holds the predictions to within 0.0001 of the port's; they were within
 * 0.0000003 when this was written).
 *
 * How it reads a clip, as the original does: every frame at 48x27 RGB,
 * windows of 100 frames stepped by 50 with the first and last frame repeated
 * as padding, and from each window the middle 50 predictions. A frame whose
 * transition probability passes 0.5 is inside a transition; a run of them is
 * one transition. The port reports the new shot as starting on the frame
 * after the run, and so do we. Whether it is a hard cut or a gradual
 * transition (a dissolve, a fade or a wipe), and a gradual one's span, come
 * from the network's second head (see transitions() below). The windows are independent, so they are shared among
 * worker threads, one per core.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { cacheDir } from './watchscale.mjs';
import { defineWeights } from './watchweights.mjs';
import { threadArgs } from './watchffmpeg.mjs';
import { toneFilter } from './watchhdr.mjs';

export const MODEL = {
  name: 'TransNet V2',
  wheel: 'transnetv2_pytorch-1.0.5-py3-none-any.whl',
  url: 'https://files.pythonhosted.org/packages/85/be/bb14f9015d357c9dff395a065bd658d1f7a199eb1f8d3abb9f4792416f11/transnetv2_pytorch-1.0.5-py3-none-any.whl',
  sha256: '9f8e72085526aaa95383d219b6750b1fa45b865fd10d840cafa12ef78ab3bf27',
  entry: 'transnetv2_pytorch/transnetv2-pytorch-weights.pth',
  file: 'transnetv2-pytorch-weights.pth',
  pthSha256: 'a313d0b3bebfa9a71914b375bfdf918a30b5c3b1e6be51972d35dd8078b442de',
};
export const W = 48, H = 27, WINDOW = 100, STEP = 50, THRESHOLD = 0.5;
/** A run longer than this many frames is a gradual transition, not a hard cut. */
export const HARD_FRAMES = 3;

const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------- the weights

/** The entries of a zip file: name, and a function that gives its bytes. Stored and deflated only. */
export function readZip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  let count = buf.readUInt16LE(e + 10), p = buf.readUInt32LE(e + 16);
  const out = new Map();
  for (; count > 0; count--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('a broken zip directory');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    out.set(name, () => {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(start, start + csize);
      if (method === 0) return raw;
      if (method === 8) return zlib.inflateRawSync(raw);
      throw new Error(`${name}: zip method ${method}`);
    });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/**
 * Enough of Python's pickle to read a PyTorch state dict: an ordered dict of
 * names to tensors, each rebuilt by torch._utils._rebuild_tensor_v2 from a
 * persistent id ('storage', type, key, device, size), an offset, a shape and
 * strides. Returns [name, { key, offset, shape, stride }] pairs in order.
 */
export function readStateDict(pkl) {
  const stack = [], memo = new Map(), marks = [];
  const popMark = () => { const m = marks.pop(); return stack.splice(m); };
  let i = 0;
  const u8 = () => pkl[i++], u16 = () => { const v = pkl.readUInt16LE(i); i += 2; return v; }, u32 = () => { const v = pkl.readUInt32LE(i); i += 4; return v; };
  const str = n => { const s = pkl.toString('utf8', i, i + n); i += n; return s; };
  const line = () => { const j = pkl.indexOf(10, i); const s = pkl.toString('latin1', i, j); i = j + 1; return s; };
  for (;;) {
    const op = u8();
    switch (op) {
      case 0x80: i++; break; // PROTO
      case 0x95: i += 8; break; // FRAME
      case 0x7d: stack.push(new Map()); break; // EMPTY_DICT
      case 0x5d: stack.push([]); break; // EMPTY_LIST
      case 0x29: stack.push([]); break; // EMPTY_TUPLE
      case 0x28: marks.push(stack.length); break; // MARK
      case 0x71: memo.set(u8(), stack.at(-1)); break; // BINPUT
      case 0x72: memo.set(u32(), stack.at(-1)); break; // LONG_BINPUT
      case 0x94: memo.set(memo.size, stack.at(-1)); break; // MEMOIZE
      case 0x68: stack.push(memo.get(u8())); break; // BINGET
      case 0x6a: stack.push(memo.get(u32())); break; // LONG_BINGET
      case 0x58: stack.push(str(u32())); break; // BINUNICODE
      case 0x8c: stack.push(str(u8())); break; // SHORT_BINUNICODE
      case 0x4b: stack.push(u8()); break; // BININT1
      case 0x4d: stack.push(u16()); break; // BININT2
      case 0x4a: { const v = pkl.readInt32LE(i); i += 4; stack.push(v); break; } // BININT
      case 0x8a: { const n = u8(); let v = 0; for (let k = n - 1; k >= 0; k--) v = v * 256 + pkl[i + k]; i += n; stack.push(v); break; } // LONG1 (small, non-negative)
      case 0x47: { const v = pkl.readDoubleBE(i); i += 8; stack.push(v); break; } // BINFLOAT
      case 0x4e: stack.push(null); break; // NONE
      case 0x88: stack.push(true); break; case 0x89: stack.push(false); break;
      case 0x85: stack.push([stack.pop()]); break; // TUPLE1
      case 0x86: { const b = stack.pop(), a = stack.pop(); stack.push([a, b]); break; } // TUPLE2
      case 0x87: { const c = stack.pop(), b = stack.pop(), a = stack.pop(); stack.push([a, b, c]); break; } // TUPLE3
      case 0x74: stack.push(popMark()); break; // TUPLE
      case 0x63: stack.push({ global: `${line()}.${line()}` }); break; // GLOBAL
      case 0x93: { const n = stack.pop(), m = stack.pop(); stack.push({ global: `${m}.${n}` }); break; } // STACK_GLOBAL
      case 0x51: stack.push({ pid: stack.pop() }); break; // BINPERSID
      case 0x52: { const args = stack.pop(), f = stack.pop(); // REDUCE
        if (f.global === 'torch._utils._rebuild_tensor_v2') { const [st, offset, shape, stride] = args; stack.push({ key: st.pid[2], offset, shape, stride }); }
        else stack.push(f.global === 'collections.OrderedDict' ? new Map() : { reduced: f.global, args });
        break; }
      case 0x62: stack.pop(); break; // BUILD: the state (a dict's metadata) is not needed
      case 0x73: { const v = stack.pop(), k = stack.pop(); stack.at(-1).set(k, v); break; } // SETITEM
      case 0x75: { const kv = popMark(), d = stack.at(-1); for (let k = 0; k < kv.length; k += 2) d.set(kv[k], kv[k + 1]); break; } // SETITEMS
      case 0x61: { const v = stack.pop(); stack.at(-1).push(v); break; } // APPEND
      case 0x65: { const vs = popMark(); stack.at(-1).push(...vs); break; } // APPENDS
      case 0x2e: return [...stack.pop()]; // STOP
      default: throw new Error(`pickle opcode 0x${op.toString(16)} at ${i - 1} is not one a state dict uses`);
    }
  }
}

/** Every tensor of a .pth file as name -> { shape, data: Float32Array }. */
export function readPth(buf) {
  const zip = readZip(buf), names = [...zip.keys()];
  const pklName = names.find(n => n.endsWith('/data.pkl'));
  if (!pklName) throw new Error('no data.pkl in the .pth file');
  const root = pklName.slice(0, -'data.pkl'.length), out = new Map();
  for (const [name, t] of readStateDict(zip.get(pklName)())) {
    if (!t || t.key == null) continue;
    const raw = zip.get(`${root}data/${t.key}`)();
    const all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const size = t.shape.reduce((a, b) => a * b, 1);
    out.set(name, { shape: t.shape, data: all.slice(t.offset, t.offset + size) });
  }
  return out;
}

/**
 * The .pth file's bytes: $REELREADER_TRANSNET_MODEL if set (the .pth itself,
 * or the port's wheel), else the cached copy, else the wheel fetched once from
 * PyPI and its .pth kept. The wheel is checked against PyPI's SHA-256 and the
 * .pth against its own; a copy that fails is never used. Throws with a line a
 * user can act on.
 */
export async function modelBytes({ env = process.env, fetcher = globalThis.fetch } = {}) {
  const fromWheel = b => {
    if (sha(b) !== MODEL.sha256) throw new Error(`the TransNet V2 wheel does not match its SHA-256 (${MODEL.wheel}), so it was not used`);
    const get = readZip(b).get(MODEL.entry);
    if (!get) throw new Error(`${MODEL.wheel} holds no ${MODEL.entry}`);
    return get();
  };
  const checked = b => { if (sha(b) !== MODEL.pthSha256) throw new Error(`that is not ${MODEL.file} from ${MODEL.wheel} (its SHA-256 differs)`); return b; };
  if (env.REELREADER_TRANSNET_MODEL) {
    const b = fs.readFileSync(env.REELREADER_TRANSNET_MODEL);
    return checked(b.readUInt32LE(0) === 0x04034b50 && b.length > 32e6 ? fromWheel(b) : b);
  }
  const dir = cacheDir(env), file = path.join(dir, MODEL.file);
  if (fs.existsSync(file)) { const b = fs.readFileSync(file); if (sha(b) === MODEL.pthSha256) return b; }
  let wheel;
  try {
    const r = await fetcher(MODEL.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    wheel = Buffer.from(await r.arrayBuffer());
  } catch (e) { throw new Error(`could not fetch TransNet V2's weights (${e.cause?.code ?? e.message}); set REELREADER_TRANSNET_MODEL to a copy of ${MODEL.wheel} or its ${MODEL.file}`); }
  const b = checked(fromWheel(wheel));
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file); } catch { /* an unwritable cache only costs a fetch next time */ }
  return b;
}

// ---------------------------------------------------------------- the network

/**
 * The weights rearranged for the loops below: each layer's four spatial
 * convolutions (one per dilation) joined into one, laid out [ky][kx][in][out]
 * so the innermost loop runs along contiguous outputs; each temporal one laid
 * out [tap][in][out]; and the batch norm that follows them folded into the
 * temporal weights and a bias (eval mode: y = (x - mean) / sqrt(var + 0.001)
 * * gamma + beta, eps as the original's Keras layer had it).
 */
export function prepare(sd) {
  const g = n => { const t = sd.get(n); if (!t) throw new Error(`TransNet V2 weights lack ${n}`); return t; };
  const stacks = [];
  for (let s = 0; s < 3; s++) {
    const blocks = [];
    for (let b = 0; b < 2; b++) {
      const pre = `SDDCNN.${s}.DDCNN.${b}`, dil = [1, 2, 4, 8];
      const c1 = dil.map(d => g(`${pre}.Conv3D_${d}.layers.0.weight`)), c2 = dil.map(d => g(`${pre}.Conv3D_${d}.layers.1.weight`));
      const [F2, Cin] = c1[0].shape, F = c2[0].shape[0], C1 = 4 * F2, C2 = 4 * F;
      const w1 = new Float32Array(9 * Cin * C1);
      c1.forEach((t, br) => { for (let o = 0; o < F2; o++) for (let c = 0; c < Cin; c++) for (let k = 0; k < 9; k++) w1[(k * Cin + c) * C1 + br * F2 + o] = t.data[(o * Cin + c) * 9 + k]; });
      const gamma = g(`${pre}.bn.weight`).data, beta = g(`${pre}.bn.bias`).data, mean = g(`${pre}.bn.running_mean`).data, vr = g(`${pre}.bn.running_var`).data;
      const scale = Float32Array.from(gamma, (v, o) => v / Math.sqrt(vr[o] + 1e-3)), bias = Float32Array.from(beta, (v, o) => v - mean[o] * scale[o]);
      // Per branch: [tap][2F in][F out], scaled by the branch's slice of the batch norm.
      const w2 = c2.map((t, br) => { const w = new Float32Array(3 * F2 * F); for (let o = 0; o < F; o++) for (let c = 0; c < F2; c++) for (let k = 0; k < 3; k++) w[(k * F2 + c) * F + o] = t.data[(o * F2 + c) * 3 + k] * scale[br * F + o]; return w; });
      blocks.push({ Cin, F2, F, C1, C2, w1, w2, bias, relu: b === 0 });
    }
    stacks.push(blocks);
  }
  const lin = n => ({ w: g(`${n}.weight`).data, b: sd.has(`${n}.bias`) ? g(`${n}.bias`).data : null, out: g(`${n}.weight`).shape[0], in: g(`${n}.weight`).shape[1] });
  return { stacks, proj: lin('frame_sim_layer.projection'), simFc: lin('frame_sim_layer.fc'), histFc: lin('color_hist_layer.fc'), fc1: lin('fc1'), cls1: lin('cls_layer1'), cls2: lin('cls_layer2') };
}

/**
 * The inner product, in WebAssembly with 128-bit SIMD (every Node since 16
 * has it): out[o] = sum over j < m of vs[j] * wt[ws[j] + o], for o < n,
 * sixteen outputs at a time in four four-lane registers. The inputs that are
 * zero (about half, after a ReLU) were left out when vs was gathered, and ws
 * holds each kept input's weight row as a byte address in the module's
 * memory, where the weights were copied once. Timed on stack 1's second
 * spatial convolution over a 100-frame window, one core: the plain loop that
 * adds into the output one input at a time took 10.4 s, the same sum with
 * eight outputs held in JavaScript locals 4.3 s, and this module 1.0 s. The
 * module is forty instructions, written out below as bytes because the
 * package has no build step and no dependencies; each line says what it is.
 */
const VS = 0, WS = 16384, OUT = 32768, WEIGHTS = 65536;
function leb(n, signed = false) {
  const out = [];
  for (;;) { let b = n & 0x7f; n = signed ? n >> 7 : n >>> 7; const done = signed ? (n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40)) : n === 0; if (!done) b |= 0x80; out.push(b); if (done) return out; }
}
export function kernelWasm() {
  const get = i => [0x20, i], set = i => [0x21, i], tee = i => [0x22, i], simd = op => [0xfd, ...leb(op)];
  const M = 0, NB = 1, O = 2, J = 3, ADDR = 4, V = 5, A = 6; // locals: params m and n (in bytes), then o, j, addr, v, a0..a3
  const body = [
    0x02, 0x03, 0x7f, 0x05, 0x7b, // locals: three i32, five v128
    0x02, 0x40, 0x03, 0x40, // block, loop: over o, 16 outputs (64 bytes) at a time
    ...get(O), ...get(NB), 0x4f, 0x0d, 0x01, // if o >= n: leave
    0x43, 0, 0, 0, 0, ...simd(0x13), ...tee(A), ...tee(A + 1), ...tee(A + 2), ...set(A + 3), // a0..a3 = 0
    0x41, 0x00, ...set(J), // j = 0
    0x02, 0x40, 0x03, 0x40, // block, loop: over the kept inputs
    ...get(J), ...get(M), 0x4f, 0x0d, 0x01, // if j >= m: leave
    ...get(J), 0x2a, 0x02, ...leb(VS), ...simd(0x13), ...set(V), // v = splat(vs[j])
    ...get(J), 0x28, 0x02, ...leb(WS), ...get(O), 0x6a, ...set(ADDR), // addr = ws[j] + o
    ...[0, 1, 2, 3].flatMap(i => [...get(A + i), ...get(V), ...get(ADDR), ...simd(0x00), 0x04, ...leb(16 * i), ...simd(0xe6), ...simd(0xe4), ...set(A + i)]), // a_i += v * wt[addr + 16i]
    ...get(J), 0x41, 0x04, 0x6a, ...set(J), 0x0c, 0x00, // j += 4, again
    0x0b, 0x0b,
    ...[0, 1, 2, 3].flatMap(i => [...get(O), ...get(A + i), ...simd(0x0b), 0x04, ...leb(OUT + 16 * i)]), // out[o + 4i..] = a_i
    ...get(O), 0x41, ...leb(64, true), 0x6a, ...set(O), 0x0c, 0x00, // o += 64, again
    0x0b, 0x0b, 0x0b,
  ];
  const sec = (id, bytes) => [id, ...leb(bytes.length), ...bytes];
  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...sec(1, [0x01, 0x60, 0x02, 0x7f, 0x7f, 0x00]), // one type: (i32, i32) -> ()
    ...sec(2, [0x01, 0x01, 0x6d, 0x03, 0x6d, 0x65, 0x6d, 0x02, 0x00, 0x01]), // import memory m.mem
    ...sec(3, [0x01, 0x00]),
    ...sec(7, [0x01, 0x01, 0x6b, 0x00, 0x00]), // export it as k
    ...sec(10, [0x01, ...leb(body.length), ...body]),
  ]);
}

/**
 * A kernel instance with every weight array copied into its memory. Returns
 * the memory's views (for gathering into) and each array's byte address.
 */
function kernel(arrays) {
  let size = WEIGHTS; const at = new Map();
  for (const a of arrays) { at.set(a, size); size += Math.ceil(a.length * 4 / 64) * 64; }
  const memory = new WebAssembly.Memory({ initial: Math.ceil(size / 65536) });
  const f32 = new Float32Array(memory.buffer);
  for (const a of arrays) f32.set(a, at.get(a) / 4);
  const { k } = new WebAssembly.Instance(new WebAssembly.Module(kernelWasm()), { m: { mem: memory } }).exports;
  return { k, at, vs: new Float32Array(memory.buffer, VS, 4096), ws: new Int32Array(memory.buffer, WS, 4096), out: new Float32Array(memory.buffer, OUT, 512) };
}

/** One dilated block: [T][h][w][Cin] -> [T][h][w][4F]. */
function ddcnn(x, T, h, w, bl, K) {
  const { Cin, F2, F, C1, C2, w1, w2, bias, relu } = bl, P = h * w, { k, vs, ws, out: ko } = K;
  const y1 = new Float32Array(T * P * C1), b1 = K.at.get(w1);
  // The four spatial 3x3 convolutions at once (zero padding of one).
  for (let t = 0; t < T; t++) for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    let m = 0;
    for (let ky = 0; ky < 3; ky++) {
      const sy = yy + ky - 1; if (sy < 0 || sy >= h) continue;
      for (let kx = 0; kx < 3; kx++) {
        const sx = xx + kx - 1; if (sx < 0 || sx >= w) continue;
        const ib = ((t * h + sy) * w + sx) * Cin, kb = (ky * 3 + kx) * Cin;
        for (let c = 0; c < Cin; c++) { const v = x[ib + c]; if (v !== 0) { vs[m] = v; ws[m++] = b1 + (kb + c) * C1 * 4; } }
      }
    }
    k(m * 4, C1 * 4); y1.set(ko.subarray(0, C1), ((t * h + yy) * w + xx) * C1);
  }
  // Each branch's temporal 3-tap convolution at its dilation (zero padding
  // in time), then the folded batch norm.
  const out = new Float32Array(T * P * C2);
  const dil = [1, 2, 4, 8];
  for (let br = 0; br < 4; br++) {
    const d = dil[br], b2 = K.at.get(w2[br]);
    for (let t = 0; t < T; t++) for (let p = 0; p < P; p++) {
      let m = 0;
      for (let kk = 0; kk < 3; kk++) {
        const st = t + (kk - 1) * d; if (st < 0 || st >= T) continue;
        const ib = (st * P + p) * C1 + br * F2;
        for (let c = 0; c < F2; c++) { const v = y1[ib + c]; if (v !== 0) { vs[m] = v; ws[m++] = b2 + (kk * F2 + c) * F * 4; } }
      }
      k(m * 4, F * 4);
      const ob = (t * P + p) * C2 + br * F;
      for (let o = 0; o < F; o++) { const v = ko[o] + bias[br * F + o]; out[ob + o] = relu && v < 0 ? 0 : v; }
    }
  }
  return out;
}

/** A dense layer over rows of `n` inputs. */
function dense(x, rows, L, act) {
  const y = new Float32Array(rows * L.out);
  for (let r = 0; r < rows; r++) for (let o = 0; o < L.out; o++) {
    let s = L.b ? L.b[o] : 0; const xb = r * L.in, wb = o * L.in;
    for (let i = 0; i < L.in; i++) s += x[xb + i] * L.w[wb + i];
    y[r * L.out + o] = act && s < 0 ? 0 : s;
  }
  return y;
}

/** Rows of `dim` values to unit length, then each row's similarity to the 50 rows either side (zeros past the ends). */
function lookup(x, T, dim) {
  for (let t = 0; t < T; t++) { let s = 0; for (let i = 0; i < dim; i++) s += x[t * dim + i] ** 2; const n = Math.max(Math.sqrt(s), 1e-12); for (let i = 0; i < dim; i++) x[t * dim + i] /= n; }
  const out = new Float32Array(T * 101);
  for (let t = 0; t < T; t++) for (let j = 0; j < 101; j++) {
    const u = t + j - 50; if (u < 0 || u >= T) continue;
    let s = 0; for (let i = 0; i < dim; i++) s += x[t * dim + i] * x[u * dim + i];
    out[t * 101 + j] = s;
  }
  return out;
}

/** One window: frames as Uint8Array [T][27][48][3] -> { single, many } probabilities per frame. */
export function runWindow(net, frames, T = WINDOW) {
  net.K ??= kernel(net.stacks.flatMap(bl => bl.flatMap(b => [b.w1, ...b.w2])));
  let x = Float32Array.from(frames, v => v / 255), h = H, w = W, C = 3;
  const means = [];
  for (const blocks of net.stacks) {
    const a = ddcnn(x, T, h, w, blocks[0], net.K);
    const b = ddcnn(a, T, h, w, blocks[1], net.K);
    const C2 = blocks[1].C2;
    for (let i = 0; i < b.length; i++) b[i] = (b[i] < 0 ? 0 : b[i]) + a[i];
    // Average pooling over 2x2 (floor, as PyTorch's AvgPool3d).
    const h2 = h >> 1, w2 = w >> 1, p = new Float32Array(T * h2 * w2 * C2);
    for (let t = 0; t < T; t++) for (let yy = 0; yy < h2; yy++) for (let xx = 0; xx < w2; xx++) {
      const ob = ((t * h2 + yy) * w2 + xx) * C2;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const ib = ((t * h + 2 * yy + dy) * w + 2 * xx + dx) * C2;
        for (let o = 0; o < C2; o++) p[ob + o] += b[ib + o] * 0.25;
      }
    }
    x = p; h = h2; w = w2; C = C2;
    const m = new Float32Array(T * C);
    for (let t = 0; t < T; t++) for (let q = 0; q < h * w; q++) for (let o = 0; o < C; o++) m[t * C + o] += x[(t * h * w + q) * C + o] / (h * w);
    means.push({ m, C });
  }
  // Learned-feature similarity: every stack's spatial mean, projected to 128, compared across the window.
  const D = means.reduce((s, v) => s + v.C, 0), cat = new Float32Array(T * D);
  for (let t = 0; t < T; t++) { let off = 0; for (const { m, C: c } of means) { cat.set(m.subarray(t * c, (t + 1) * c), t * D + off); off += c; } }
  const sim = dense(lookup(dense(cat, T, net.proj, false), T, net.proj.out), T, net.simFc, true);
  // Colour histograms: 8 levels a channel, 512 bins, compared the same way.
  const hist = new Float32Array(T * 512);
  for (let t = 0; t < T; t++) for (let q = 0; q < H * W; q++) { const i = (t * H * W + q) * 3; hist[t * 512 + ((frames[i] >> 5) << 6) + ((frames[i + 1] >> 5) << 3) + (frames[i + 2] >> 5)]++; }
  const col = dense(lookup(hist, T, 512), T, net.histFc, true);
  // [colour 128, similarity 128, features h*w*C] per frame, then the two dense layers.
  const fd = h * w * C, all = 256 + fd, feat = new Float32Array(T * all);
  for (let t = 0; t < T; t++) { feat.set(col.subarray(t * 128, (t + 1) * 128), t * all); feat.set(sim.subarray(t * 128, (t + 1) * 128), t * all + 128); feat.set(x.subarray(t * fd, (t + 1) * fd), t * all + 256); }
  const hid = dense(feat, T, net.fc1, true);
  const sig = v => 1 / (1 + Math.exp(-v));
  return { single: dense(hid, T, net.cls1, false).map(sig), many: dense(hid, T, net.cls2, false).map(sig) };
}

/** The windows of a clip of n frames, as the original pads and steps them: start frames into the padded clip. */
export function windows(n) {
  const endPad = 25 + STEP - (n % STEP || STEP), total = 25 + n + endPad, starts = [];
  for (let s = 0; s + WINDOW <= total; s += STEP) starts.push(s);
  return { starts, padded: i => Math.min(n - 1, Math.max(0, i - 25)) };
}

/** Every frame's transition probability, the windows shared among worker threads. */
export async function predict(pth, frames, n, { threads = Math.max(1, Math.min(os.availableParallelism?.() ?? os.cpus().length, 8)) } = {}) {
  const { starts, padded } = windows(n), FS = H * W * 3;
  const win = s => { const b = new Uint8Array(WINDOW * FS); for (let j = 0; j < WINDOW; j++) b.set(frames.subarray(padded(s + j) * FS, (padded(s + j) + 1) * FS), j * FS); return b; };
  const single = new Float32Array(n), many = new Float32Array(n);
  const put = (wi, r) => { for (let j = 25; j < 75; j++) { const f = starts[wi] + j - 25; if (f < n) { single[f] = r.single[j]; many[f] = r.many[j]; } } };
  const workers = Math.min(threads, starts.length);
  if (workers <= 1) { const net = prepare(readPth(pth)); starts.forEach((s, wi) => put(wi, runWindow(net, win(s)))); return { single, many }; }
  const shared = new Uint8Array(new SharedArrayBuffer(pth.length)); shared.set(pth);
  let next = 0;
  await Promise.all(Array.from({ length: workers }, () => new Promise((resolve, reject) => {
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { pth: shared } });
    const give = () => { if (next >= starts.length) { wk.terminate(); resolve(); return; } const wi = next++; wk.postMessage({ wi, frames: win(starts[wi]) }); };
    wk.on('message', m => { if (m.ready) return give(); put(m.wi, m); give(); });
    wk.on('error', reject);
  })));
  return { single, many };
}

if (!isMainThread && workerData?.pth) {
  const net = prepare(readPth(Buffer.from(workerData.pth.buffer, workerData.pth.byteOffset, workerData.pth.length)));
  parentPort.on('message', ({ wi, frames }) => { const r = runWindow(net, frames); parentPort.postMessage({ wi, single: r.single, many: r.many }); });
  parentPort.postMessage({ ready: true });
}

// ---------------------------------------------------------------- transitions

/**
 * Probabilities to transitions. The network has two heads: `single` was
 * trained to fire on one frame of each transition (the port's scene list
 * thresholds it at 0.5) and `many` on every frame inside one. Each run of
 * `single` over the threshold is one transition, the new shot starting on the
 * frame after it, as the port's scene list has it; its extent is that run
 * widened over the neighbouring frames where `many` is over the threshold
 * too. An extent of HARD_FRAMES or fewer is a hard cut ('cut'), a longer one
 * a gradual transition ('gradual', a dissolve, fade or wipe) whose span is
 * the extent. Measured on the made frames of watchtransnettest.mjs: a hard
 * cut's `many` is over 0.5 on one or two frames, the 12-frame dissolve's on
 * exactly its 13 frames (120 to 132), while `single` fires on two of them
 * (124 and 125), so `single` alone would call the dissolve a hard cut.
 * Frame numbers are of the clip as decoded.
 */
export function transitions(single, many = null, { threshold = THRESHOLD } = {}) {
  const out = [];
  for (let i = 0; i < single.length; i++) {
    if (single[i] <= threshold) continue;
    let j = i; while (j + 1 < single.length && single[j + 1] > threshold) j++;
    let a = i, b = j;
    if (many) { while (a > 0 && many[a - 1] > threshold) a--; while (b + 1 < many.length && many[b + 1] > threshold) b++; }
    if (j + 1 < single.length && i > 0) {
      const gradual = b - a + 1 > HARD_FRAMES;
      out.push({ from: gradual ? a : i, to: gradual ? b + 1 : j + 1, at: j + 1, kind: gradual ? 'gradual' : 'cut', p: Math.max(...single.subarray(i, j + 1)) });
    }
    i = j;
  }
  return out;
}

/**
 * Torn tape between two transitions is one cut, not two (PLAN R-164).
 *
 * What was reported: on the omnibrains.org NASA countdown sample (320x180
 * tape off a broadcast switcher) TransNet V2 read 22 hard cuts where the
 * rules read 14, and the shot list held shots of 0.5 s and 0.1 s. In the
 * frames, a switch between two feeds on that tape often lays down a few
 * frames of torn picture (green streaks, a frame split in two, a colour
 * smear) before the new feed settles, and the network fires on the tear and
 * again on the settle. Measured on the clip's 48x27 frames: of 21 stretches
 * between transitions, four were under a second and changed by 10.6, 15.0,
 * 22.6 and 13.7 (mean absolute RGB step, 0..255) from each frame to the next,
 * where every other stretch, liftoff's smoke included, changed by 0.3 to 2.3
 * on the median and the shots either side of those four by 0.3 to 1.7.
 *
 * So a stretch under `maxSec` whose median step from frame to frame is over
 * `ratio` times the steadier of the two neighbouring shots' (each measured
 * over `sideFrames` frames) and over `minStep` is torn picture, not a shot:
 * its two transitions merge into one, at the first, where the old picture
 * ended. Merging repeats, so three in a row become one. If the last frame
 * before the run and the first after it are then alike, the picture came
 * back to where it was and nothing was cut: the run is a dropout inside one
 * shot and goes. Alike is under `sameOver` times what the steadier side
 * changes by itself over as many frames, and never under `sameStep` (a still
 * shot changes by almost nothing). On the clip the three merged runs' ends
 * differ by 50, 73 and 42 against bars of 12, 8 and 9: all three are cuts. A real short shot (a flash cut in a music
 * video) is steady inside, however short, and is kept; a fast shot is fast
 * on either side too, which the ratio allows for.
 *
 * On the clip: 22 hard cuts become 18, with the 1.0 s, 0.5 s, 0.1 s and
 * 0.9 s stretches gone. The rest of the gap to the rules' 14 is switches
 * between two grey pad cameras, which the rules miss and the network sees
 * (checked by eye on the frames at 78.0, 91.5 and 96.7 s).
 */
export const transnetWeights = defineWeights('transnet', {
  dropout: { maxSec: 1, ratio: 5, minStep: 6, sideFrames: 15, sameStep: 8, sameOver: 1.5 },
}, 'TransNet V2 cuts: torn tape between two transitions (watchtransnet.mjs)');

export function mergeDropouts(trs, frames, n, fps, w = transnetWeights().dropout) {
  const S = W * H * 3;
  const at = i => { const k = Math.max(0, Math.min(n - 1, i)); return frames.subarray(k * S, (k + 1) * S); };
  const step = (a, b) => { const A = at(a), B = at(b); let s = 0; for (let i = 0; i < S; i++) s += Math.abs(A[i] - B[i]); return s / S; };
  const steady = (a, b) => { const v = []; for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) v.push(step(i, i + 1)); return v.length ? v.sort((x, y) => x - y)[v.length >> 1] : Infinity; };
  const out = trs.map(v => ({ ...v }));
  const dropped = [];
  for (let k = 0; k + 1 < out.length;) {
    const a = out[k], b = out[k + 1];
    if (a.kind !== 'cut' || b.kind !== 'cut' || (b.from - a.to) / fps >= w.maxSec) { k++; continue; }
    const inside = steady(a.to, Math.max(a.to + 1, b.from));
    const side = Math.min(steady(a.from - 1 - w.sideFrames, a.from - 1), steady(b.to, b.to + w.sideFrames));
    if (!(inside > w.minStep && inside > w.ratio * side)) { k++; continue; }
    dropped.push({ at: b.at, merged: a.at });
    out.splice(k, 2, { ...a, to: b.to, p: Math.max(a.p, b.p), torn: (a.torn ?? 0) + (b.torn ?? 0) + 1, side: Math.min(a.side ?? Infinity, side) });
  }
  const back = v => step(v.from, v.to) < Math.max(w.sameStep, w.sameOver * v.side * (v.to - v.from));
  const kept = out.filter(v => !(v.torn && back(v)));
  for (const v of kept) delete v.side;
  for (const v of out) if (!kept.includes(v)) dropped.push({ at: v.at, merged: null });
  return { transitions: kept, dropped };
}

function parseRate(s) {
  const t = String(s ?? '').trim();
  const m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(t);
  if (m) {
    const num = Number(m[1]), den = Number(m[2]);
    return den > 0 && num > 0 && Number.isFinite(num / den) ? num / den : null;
  }
  const v = Number(t);
  return t !== '' && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * The video stream's frame rate as a fraction from ffprobe beside `ff`, or
 * null when ffprobe is absent or cannot report one (PLAN R-366). Prefers
 * `r_frame_rate` over `avg_frame_rate` because decodeSmall writes `-f rawvideo`,
 * whose default `-fps_mode cfr` paces the frames ffmpeg hands over to the
 * stream's `r_frame_rate` (`tbr` on the probe line), duplicating or dropping
 * frames on variable-rate clips. Checked on made clips: concatenating 2 s of
 * 24000/1001 and 2 s of 30000/1001 gives r_frame_rate 24000/1001 and
 * avg_frame_rate 21600/1001, and ffmpeg outputs 120 frames over 5.005 s
 * (23.976024 fps, not 21.58); a variable 12/24 fps mp4 (r 24/1, avg 18/1)
 * outputs 96 frames over 4.0 s. Falls back to `avg_frame_rate` only when
 * `r_frame_rate` is missing or 0/0. Matches `.exe` case-insensitively on
 * Windows, like watchbatchtest.mjs and watchreporttest.mjs, and skips the
 * spawn when `ff` does not end in `ffmpeg` (such as imageio-ffmpeg's named
 * binary) so it never calls ffmpeg with ffprobe flags.
 */
function probeRate(ff, file, ffprobe) {
  const bin = ffprobe ?? ff.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
  if (bin === ff) return null;
  try {
    const r = spawnSync(bin, [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=r_frame_rate,avg_frame_rate',
      '-of', 'default=nw=1', file,
    ], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
    if (r.status !== 0) return null;
    const vals = {};
    for (const line of (r.stdout ?? '').split(/\r?\n/)) {
      const m = /^(\w+)=(.*)$/.exec(line.trim());
      if (m && !(m[1] in vals)) vals[m[1]] = m[2];
    }
    return parseRate(vals.r_frame_rate) ?? parseRate(vals.avg_frame_rate);
  } catch { return null; }
}

/** The window's frames at 48x27 RGB, as the port decodes them (ffmpeg's default scaler), and the frame rate. */
export function decodeSmall({ ff = 'ffmpeg', ffprobe, file, from = 0, to = 0, ffThreads = 0, chip = [], hdr = null }) {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-nostdin', ...threadArgs(ffThreads), ...chip, ...(from ? ['-ss', String(from)] : []), '-i', file, ...(to > from ? ['-t', String(to - from)] : []), '-map', '0:v:0', ...(hdr ? ['-vf', `scale=${W}:${H},${toneFilter(hdr)}`] : []), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-'];
    const p = spawn(ff, args), chunks = []; let err = '';
    p.stdout.on('data', c => chunks.push(c)); p.stderr.on('data', c => { err += c; });
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg: ${err.trim().split('\n').at(-1)}`));
      const b = Buffer.concat(chunks), n = Math.floor(b.length / (W * H * 3));
      const m = err.match(/Stream #0:\d+[^\n]*Video:[^\n]*?([\d.]+) fps/) ?? err.match(/([\d.]+) tbr/);
      resolve({ frames: new Uint8Array(b.buffer, b.byteOffset, n * W * H * 3), n, fps: probeRate(ff, file, ffprobe) ?? (m ? Number(m[1]) : 25) });
    });
  });
}

/**
 * Dark, low-contrast footage stretched to full range before the model sees
 * it, in place: the clip's 1st and 99th percentile of every channel value
 * mapped to 0 and 255, when they span under LEVELS_SPAN (192) of the 256
 * levels, the gain held to LEVELS_GAIN (3). Returns { lo, hi, gain } or
 * null when the clip already fills the range (left as it is).
 * Why (PLAN R-181). TransNet V2 found 2 of 5 made 1 s dissolves between
 * shots of Spring (the Blender open movie, dark blue night forest, its
 * values 4 to 127 at the 1st and 99th percentile), read one more false cut,
 * and missed the girl plainly fading into the trees at 8.5 s; the made reels
 * of R-84, full range, read 0.98. The model was trained on broadcast and
 * web video at full range; at half range a dissolve is half the change it
 * learned. Stretched, the same clip reads all 5 dissolves (4.58, 8.58,
 * 12.54, 16.58 and 20.58 s, each within 0.1 s of its centre), keeps its 2
 * real hard cuts (3.1 and 15.5 s, inside the source shots) and loses the
 * false one at 24.2 s. One stretch for the whole clip, not frame by frame:
 * a per-frame stretch would flatten a fade to black into no change at all.
 */
const LEVELS_SPAN = 192, LEVELS_GAIN = 3;
export function stretchLevels(frames) {
  const hist = new Float64Array(256);
  for (let i = 0; i < frames.length; i++) hist[frames[i]]++;
  const at = q => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= q * frames.length) return v; } return 255; };
  const lo = at(0.01), hi = at(0.99);
  if (hi - lo >= LEVELS_SPAN || hi <= lo) return null;
  const gain = Math.min(LEVELS_GAIN, 255 / (hi - lo));
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) lut[v] = Math.max(0, Math.min(255, Math.round((v - lo) * gain)));
  for (let i = 0; i < frames.length; i++) frames[i] = lut[frames[i]];
  return { lo, hi, gain: Math.round(gain * 100) / 100 };
}

/**
 * The whole read for one clip (or the window from..to of it): transitions
 * with times in the clip's seconds. Throws when the weights cannot be had;
 * watch.mjs turns that into a line and keeps its own cuts.
 */
export async function transnetRead({ file, ff = 'ffmpeg', from = 0, to = 0, env = process.env, fetcher, threads, ffThreads = 0, chip = [], hdr = null } = {}) {
  const pth = await modelBytes({ env, fetcher });
  const t0 = Date.now();
  const { frames, n, fps } = await decodeSmall({ ff, file, from, to, ffThreads, chip, hdr });
  if (!n) throw new Error('no frames decoded');
  const levels = stretchLevels(frames);
  const { single, many } = await predict(pth, frames, n, { threads });
  const raw = transitions(single, many), md = mergeDropouts(raw, frames, n, fps);
  const sec = v => ({ ...v, t: from + v.at / fps, tFrom: from + v.from / fps, tTo: from + v.to / fps });
  const tr = md.transitions.map(sec);
  return { model: MODEL.name, frames: n, fps, levels, single, many, transitions: tr, torn: md.dropped.map(d => ({ t: from + d.at / fps, mergedInto: d.merged == null ? null : from + d.merged / fps })), raw: raw.length, seconds: (Date.now() - t0) / 1000 };
}
