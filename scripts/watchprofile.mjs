/**
 * Faces turned away from the camera: a second face detector for the frames
 * where the first finds none (PLAN R-186).
 *
 * What was reported. The varied-clip test of 0.3.5 (docs/varied-footage.md)
 * ran a phone selfie, YouTube-UGC VerticalVideo_720P-456c: a person laughs
 * into the camera for seven seconds, then turns to a laptop on their right
 * and talks to it in profile from 8 to 12 s. The face read said 36% of the
 * running time (7 of 20 frames); a person's face is in 11 of those 20 frames
 * by eye. YuNet (watchscale.mjs) finds faces from the front and to about 60
 * degrees of turn; past that it scores a profile under its bar or not at all
 * (at 9.5 s its best box scored 0.12). Screen time counted frontal faces
 * only, so a talking head who turns to the thing they are talking about left
 * the screen in the read while staying on it in the picture.
 *
 * What this is. Ultra-Light-Fast-Generic-Face-Detector-1MB (MIT; the
 * version-RFB-640 weights at a fixed commit, 1.6 MB, fetched on first use and
 * checked by SHA-256 like YuNet, kept in the same cache folder; set
 * REELREADER_PROFILE_MODEL offline). It is trained on WIDER FACE with its
 * profile faces in, and gives boxes with no landmarks. It is run only on a
 * frame where YuNet found nothing, so a frontal face keeps YuNet's box and
 * its five points (the head turn and the expression read need them), and
 * the extra cost falls only on faceless frames. A face this model finds is
 * marked `profile: true`, and the face read counts it as on screen and as
 * not turned to the camera (it is a face YuNet could not see from the front).
 *
 * Why this model and not another. Measured on the selfie (one frame a
 * second, 20 frames; a face in 11 by eye, frames 0-6 and 8-11 s; 7.5 s is
 * the top of a cap, the face down out of sight):
 *
 *   YuNet alone (0.75)                                  7 of 20
 *   + this model on the 180x320 frame itself (0.7)     11 of 20, the 11
 *   + this model on the frame scaled 1.5 times          9 of 20
 *   + its version-RFB-320 weights, letterboxed         about YuNet's (a
 *     into their 320x240 input                          vertical frame is
 *                                                       135 px wide there)
 *
 * SCRFD and the RetinaFace weights in insightface find profiles better but
 * carry a non-commercial licence; the YOLO face models are AGPL; MediaPipe's
 * full-range BlazeFace is Apache 2.0 but ships as TFLite, which nothing here
 * reads. This model is an ONNX graph of Conv, BatchNormalization and Relu
 * with a decoding tail, which the runner in watchscale.mjs now runs (it
 * gained dilated Conv, BatchNormalization and the shape arithmetic; its
 * output matched onnxruntime 1.23 within 1e-6 on a 640x480 test input).
 *
 * Any size. The file's own tail decodes boxes against anchors baked in for
 * 640x480. The graph before it is all convolution, so it is cut at the two
 * Concats that feed the tail (the class logits and the box offsets), and the
 * anchors are made here for the frame's own size by the model's own recipe
 * (vision/ssd/config/fd_config.py: four feature maps at strides 8, 16, 32
 * and 64, ceil(size / stride) cells, minimum boxes 10-16-24, 32-48, 64-96 and
 * 128-192-256 px; centre variance 0.1, size variance 0.2). watchprofiletest
 * (b) holds the anchors made for 640x480 to the file's baked ones. A frame
 * (decoded 320 high for YuNet) goes in at its own size by default
 * (PROFILE.scale 1): scaled 1.5 times, nearer the 480 high the weights were
 * trained at, the selfie's profiles at 8.5, 9.5 and 10.5 s scored 0.37 to
 * 0.45 and were lost, and each frame cost twice as much.
 *
 * The bar, and what keeps a false find out. 0.7 is the model's own demo's
 * threshold. A test card, noise and flat grey score at most 0.11. But on
 * the skill's liquid takes it scored a bright fold of dye 0.81 to 0.95 in
 * the first second, so a find is kept only beside another face in a shot
 * with a person in it (confirmProfiles), and the model runs only where such
 * a shot can be (profilePass). A false face on liquid would matter: a face
 * in a quarter of the frames vetoes the liquid reading (watchmode.mjs,
 * R-171). That veto (watchscale.mjs faceShareOver, eight frames seconds
 * apart, before any shot list) stays YuNet's alone: it has no shots and no
 * neighbours to confirm a profile by.
 */

import { modelBytes, readOnnx, runOnnx } from './watchscale.mjs';
import { defineWeights } from './watchweights.mjs';

export const PROFILE_MODEL = Object.freeze({
  file: 'ultra_light_rfb_640.onnx',
  url: 'https://raw.githubusercontent.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB/dffdddda9794a50607cba8f318507a28c1c27cab/models/onnx/version-RFB-640.onnx',
  sha256: '8f4c659275977e7a3bfbfa339a9c769ad793df50f9c0baa8c14b11baa1646430',
  bytes: 1588012,
});

/**
 * The read's bars, in the config's `weights.profile`: the score a find needs,
 * the overlap at which two finds are one, and how much the 320-high frame is
 * scaled before the model sees it. `on: false` turns the second model off
 * (YuNet alone, as before 0.3.11).
 */
export const profileWeights = defineWeights('profile', {
  on: true, minScore: 0.7, nmsIou: 0.3, scale: 1,
}, 'faces turned away: the second face model run where YuNet finds none (watchprofile.mjs)');
export const PROFILE = profileWeights.defaults;

const STRIDES = [8, 16, 32, 64];
const MIN_BOXES = [[10, 16, 24], [32, 48], [64, 96], [128, 192, 256]];

/**
 * The anchors for a W by H input, in the model's order (feature map by
 * feature map, row by row, column by column, box size), each
 * [cx, cy, w, h] as shares of the input, clipped to 0..1 as the model's
 * training clipped them.
 */
export function anchors(W, H) {
  const out = [];
  STRIDES.forEach((s, k) => {
    const fw = Math.ceil(W / s), fh = Math.ceil(H / s);
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) for (const m of MIN_BOXES[k]) {
      // The centre is the cell's middle as a share of the map (the model's
      // shrinkage is the input over the map's cell count, not the stride:
      // at 480 high the stride-64 map has 8 rows, and its first centre is
      // 0.0625, not 0.0667).
      out.push([(i + 0.5) / fw, (j + 0.5) / fh, m / W, m / H].map(v => Math.min(1, Math.max(0, v))));
    }
  });
  return out;
}

/** The graph cut before its decoding tail: everything up to the Concats of the logits and the offsets. */
function trunk(g) {
  const at = g.nodes.findIndex(n => n.op === 'Softmax');
  if (at < 0) throw new Error('the profile model has no Softmax to cut at');
  const logits = g.nodes[at].inputs[0];
  // The offsets' Concat is the input of the first Slice after the Softmax.
  const offsets = g.nodes.slice(at).find(n => n.op === 'Slice').inputs[0];
  const need = new Set([logits, offsets]), keep = [];
  // Keep only the nodes the two outputs depend on.
  for (let i = g.nodes.length - 1; i >= 0; i--) {
    const n = g.nodes[i];
    if (n.outputs.some(o => need.has(o))) { keep.push(n); for (const x of n.inputs) if (x) need.add(x); }
  }
  return fold({ ...g, nodes: keep.reverse(), outputs: [logits, offsets] });
}

/**
 * BatchNormalization folded into the Conv before it, and a Relu after that
 * Conv done inside it (Conv attribute `_relu`, runOnnx). The export left all
 * 35 batch norms unfolded; with their Relus they were 123 of 530 ms on a
 * 568x320 frame (each a full pass over a new tensor). Folding is exact up to
 * float rounding: w' = w * k, b' = (b - mean) * k + beta, k = gamma / sqrt(var + eps).
 */
function fold(g0) {
  // Copies of the nodes: the uncut graph (`full`, run by the tests) keeps its own.
  const g = { ...g0, nodes: g0.nodes.map(n => ({ ...n, inputs: [...n.inputs], outputs: [...n.outputs], attrs: { ...n.attrs } })) };
  const uses = new Map();
  for (const n of g.nodes) for (const x of n.inputs) uses.set(x, (uses.get(x) ?? 0) + 1);
  for (const o of g.outputs) uses.set(o, (uses.get(o) ?? 0) + 1);
  const init = new Map(g.init), byOut = new Map(g.nodes.map(n => [n.outputs[0], n])), gone = new Set();
  for (const bn of g.nodes) {
    if (bn.op !== 'BatchNormalization') continue;
    const cv = byOut.get(bn.inputs[0]);
    if (!cv || cv.op !== 'Conv' || uses.get(cv.outputs[0]) !== 1) continue;
    const [gm, bt, mu, vr] = bn.inputs.slice(1).map(n => init.get(n).data), eps = bn.attrs.epsilon ?? 1e-5;
    const w = init.get(cv.inputs[1]), M = w.dims[0], per = w.data.length / M;
    const nw = new Float32Array(w.data.length), nb = new Float32Array(M), b0 = cv.inputs[2] ? init.get(cv.inputs[2]).data : null;
    for (let m = 0; m < M; m++) {
      const k = gm[m] / Math.sqrt(vr[m] + eps);
      for (let i = m * per; i < (m + 1) * per; i++) nw[i] = w.data[i] * k;
      nb[m] = ((b0 ? b0[m] : 0) - mu[m]) * k + bt[m];
    }
    const wn = `${cv.outputs[0]}__w`, bn_ = `${cv.outputs[0]}__b`;
    init.set(wn, { name: wn, dims: w.dims, data: nw }); init.set(bn_, { name: bn_, dims: [M], data: nb });
    cv.inputs = [cv.inputs[0], wn, bn_]; cv.outputs = [bn.outputs[0]]; gone.add(bn);
  }
  let nodes = g.nodes.filter(n => !gone.has(n));
  const by2 = new Map(nodes.map(n => [n.outputs[0], n])), uses2 = new Map();
  for (const n of nodes) for (const x of n.inputs) uses2.set(x, (uses2.get(x) ?? 0) + 1);
  for (const r of nodes) {
    if (r.op !== 'Relu') continue;
    const cv = by2.get(r.inputs[0]);
    if (!cv || cv.op !== 'Conv' || uses2.get(cv.outputs[0]) !== 1 || g.outputs.includes(cv.outputs[0])) continue;
    cv.attrs = { ...cv.attrs, _relu: true }; cv.outputs = [r.outputs[0]]; gone.add(r);
  }
  nodes = nodes.filter(n => !gone.has(n));
  return { ...g, nodes, init };
}

let loaded = null;
/** The profile model, read once a process, cut before its tail. */
export async function loadProfile(opts = {}) {
  if (!loaded) {
    loaded = modelBytes({ ...opts, model: PROFILE_MODEL, envKey: 'REELREADER_PROFILE_MODEL', what: 'the profile face model', off: 'set weights.profile.on to false' })
      .then(b => { const g = readOnnx(b); return { full: g, trunk: trunk(g) }; });
  }
  try { return await loaded; } catch (e) { loaded = null; throw e; }
}

/** An RGB frame scaled by k (bilinear, centres aligned) as { px, W, H }. */
export function scaled(px, W, H, k) {
  if (k === 1) return { px, W, H };
  const OW = Math.round(W * k), OH = Math.round(H * k), out = new Uint8Array(OW * OH * 3);
  for (let y = 0; y < OH; y++) {
    const sy = Math.min(H - 1, Math.max(0, (y + 0.5) / k - 0.5)), y0 = Math.floor(sy), y1 = Math.min(H - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < OW; x++) {
      const sx = Math.min(W - 1, Math.max(0, (x + 0.5) / k - 0.5)), x0 = Math.floor(sx), x1 = Math.min(W - 1, x0 + 1), fx = sx - x0;
      for (let c = 0; c < 3; c++) {
        const a = px[(y0 * W + x0) * 3 + c], b = px[(y0 * W + x1) * 3 + c], d = px[(y1 * W + x0) * 3 + c], e = px[(y1 * W + x1) * 3 + c];
        out[(y * OW + x) * 3 + c] = Math.round((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy);
      }
    }
  }
  return { px: out, W: OW, H: OH };
}

const iou = (p, q) => {
  const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
  const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
  const i = ix * iy; return i / (p.w * p.h + q.w * q.h - i);
};

/**
 * The faces this model finds in one RGB frame (Buffer of W*H*3), each
 * { x, y, w, h, score, kps: null, profile: true } in the frame's pixels,
 * best first. The model takes RGB as (v - 127) / 128. With `best`, also
 * returns the best score under the bar, for the tests' printouts.
 */
export function detectProfiles(m, px, W, H, { minScore = profileWeights().minScore, nmsIou = profileWeights().nmsIou, scale = profileWeights().scale, best = false } = {}) {
  const s = scaled(px, W, H, scale), plane = s.W * s.H;
  const x = { shape: [1, 3, s.H, s.W], data: new Float32Array(3 * plane) };
  for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) x.data[c * plane + i] = (s.px[i * 3 + c] - 127) / 128;
  const out = runOnnx(m.trunk, x), [ln, on] = m.trunk.outputs, logit = out[ln].data, off = out[on].data;
  const pri = anchors(s.W, s.H);
  if (pri.length * 2 !== logit.length) throw new Error(`profile model gave ${logit.length / 2} boxes for ${pri.length} anchors`);
  const found = []; let top = 0;
  for (let i = 0; i < pri.length; i++) {
    const score = 1 / (1 + Math.exp(logit[2 * i] - logit[2 * i + 1]));
    if (score > top) top = score;
    if (score < minScore) continue;
    const [pcx, pcy, pw, ph] = pri[i];
    const cx = off[4 * i] * 0.1 * pw + pcx, cy = off[4 * i + 1] * 0.1 * ph + pcy;
    const w = Math.exp(off[4 * i + 2] * 0.2) * pw, h = Math.exp(off[4 * i + 3] * 0.2) * ph;
    found.push({ x: (cx - w / 2) * W, y: (cy - h / 2) * H, w: w * W, h: h * H, score });
  }
  found.sort((p, q) => q.score - p.score);
  const kept = [];
  for (const f of found) if (kept.every(k => iou(k, f) <= nmsIou)) kept.push(f);
  const faces = kept.map(f => {
    const x0 = Math.max(0, f.x), y0 = Math.max(0, f.y), x1 = Math.min(W, f.x + f.w), y1 = Math.min(H, f.y + f.h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, score: f.score, kps: null, profile: true };
  }).filter(f => f.w > 0 && f.h > 0);
  return best ? { faces, top } : faces;
}

/**
 * A profile face is kept only when two things hold. A face (either model's)
 * is in a frame beside it: the frame before or after in the same shot, no
 * more than `gap` seconds away, its centre within the larger box's height of
 * this one's. And its shot is a shot with a person in it: YuNet found a
 * frontal face in some frame of it, or this model found faces in at least
 * `share` of its frames (the share a shot's size needs, scale weights
 * faceShare).
 *
 * Why both. On the skill's liquid takes the model scored a bright fold of
 * dye 0.81 to 0.95 at 0.25 to 0.75 s and under 0.3 a second later. With the
 * neighbour rule alone, the opening's frames half a second apart kept each
 * other (good-take: 1 of 16 frames read a face). A fold of dye holds for
 * half a second; it does not hold for half a shot, and a liquid show has no
 * frontal face to vouch for it. A person who turns away stays turned for
 * more than a moment, stays about where they were, and was seen from the
 * front in the same shot, or is in profile through most of it. On the
 * selfie every profile find (8.5 to 11.5 s) passes both; on the liquid
 * takes none does. `frames` are { t, shot, faces } in any order; the faces
 * of a frame that fails are emptied in place, and the count is returned.
 */
export function confirmProfiles(frames, { gap = 1.5, share = 0.5 } = {}) {
  const list = frames.filter(f => f && f.faces).sort((p, q) => p.t - q.t);
  const onlyProfile = f => f.faces.length && f.faces.every(x => x.profile);
  const shots = new Map();
  for (const f of list) {
    const s = shots.get(f.shot) ?? { n: 0, prof: 0, frontal: false }; shots.set(f.shot, s);
    s.n++; if (onlyProfile(f)) s.prof++; else if (f.faces.length) s.frontal = true;
  }
  const near = (a, b) => a.faces.some(p => b.faces.some(q => Math.hypot(p.x + p.w / 2 - q.x - q.w / 2, p.y + p.h / 2 - q.y - q.h / 2) <= Math.max(p.h, q.h)));
  const drop = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (!onlyProfile(f)) continue;
    const s = shots.get(f.shot), person = s.frontal || s.prof >= s.n * share;
    const side = [list[i - 1], list[i + 1]].filter(o => o && o.shot === f.shot && Math.abs(o.t - f.t) <= gap && o.faces.length);
    if (!person || !side.some(o => near(f, o))) drop.push(f);
  }
  for (const f of drop) f.faces = [];
  return drop.length;
}

/**
 * The profile model over a read's frames, after YuNet has been over them all
 * (each frame { t, shot, px, W, H, faces }; faces found are added in place).
 * Where it runs, and why not everywhere: at 568x320 it costs about 0.45 s a
 * frame against YuNet's 0.3, so run on every faceless frame it more than
 * doubled the read on footage with no one in it (watchscaletest (g) timed
 * 0.69 s a frame). confirmProfiles keeps a find only in a shot with a
 * person, so only such shots need it: every faceless frame of a shot where
 * YuNet found a face, and in a shot where it found none, two frames spread
 * through it first, the rest only when both hold a profile (an estimate of
 * "half the shot", the other way a shot shows a person). It was three probes
 * with two to hit; on CI's slower runners the three cost the read up to 3 s
 * on watchscaletest (g)'s film, and two decide the same on every clip here.
 * That was so of whole-shot profiles only (R-251): someone turned away for 6
 * of a shot's 10 seconds is under one probe and not the other, and the shot
 * read as faceless. Over every place an unbroken stretch of a half to three
 * quarters of a 5 to 30 frame shot can sit, two probes that must both hit went
 * on for 27%, the old two of three for 84%. So when the two disagree the
 * middle frame decides: 99%, and a shot with no one in it (both miss) still
 * costs two. A liquid show of one long shot costs two detections more, not
 * three hundred. Returns the count of detections run.
 */
export function profilePass(m, frames, { probes = 2 } = {}) {
  const byShot = new Map();
  for (const f of frames) if (f) { const l = byShot.get(f.shot) ?? []; l.push(f); byShot.set(f.shot, l); }
  let runs = 0;
  const run = f => { runs++; f.faces = detectProfiles(m, f.px, f.W, f.H); return f.faces.length > 0; };
  for (const list of byShot.values()) {
    const empty = list.filter(f => !f.faces.length).sort((p, q) => p.t - q.t);
    if (!empty.length) continue;
    if (list.length > empty.length) { empty.forEach(run); continue; }
    const pick = empty.length <= probes ? empty : Array.from({ length: probes }, (_, i) => empty[Math.floor((i + 0.5) * empty.length / probes)]);
    let hits = pick.filter(run).length;
    if (empty.length > probes && hits > 0 && hits * 2 === pick.length) {
      const mid = empty[empty.length >> 1];
      if (!pick.includes(mid)) { pick.push(mid); if (run(mid)) hits = probes; }
    }
    if (empty.length > probes && hits === probes) empty.filter(f => !pick.includes(f)).forEach(run);
  }
  return runs;
}

/**
 * The faces in a frame by both models: YuNet's (watchscale.mjs detectFaces,
 * passed in as `frontal` so this module need not import it in a cycle), and
 * where it finds none and a profile model is loaded, this model's.
 */
export function bothFaces(frontal, g, prof, px, W, H) {
  const f = frontal(g, px, W, H);
  if (f.length || !prof || !profileWeights().on) return f;
  return detectProfiles(prof, px, W, H);
}
