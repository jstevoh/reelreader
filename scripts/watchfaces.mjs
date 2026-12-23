/**
 * Faces beyond their size (PLAN R-140): how long a face is on screen, whether
 * it is turned to the camera, and, when asked for, what it is expressing.
 * Beside watchscale.mjs, which finds the faces (YuNet) and hands this file
 * every frame it looked at with the faces in it.
 *
 * Who asked: the owner's list of what a short video's audience answers to
 * (2026-12-05, item 6, "is someone looking into the camera, and what are they
 * expressing?"). A face on screen early and often, turned to the viewer, is
 * the commonest advice for short video, and the hook read (pace, opening) had
 * only "is there a face". The shot scale read already decodes three frames a
 * shot and runs the detector on each, so screen time and head turn cost
 * nothing more: they are read from the same finds.
 *
 * Screen time. Each shot's frames with at least one face, as a share of its
 * frames, times the shot's length, summed and divided by the running time.
 * Three frames a shot is a sample, not a count: a face that crosses a long
 * shot between two picks is missed, and the read says it is "from N frames".
 * Faces under about 6% of the frame's height are not found at all (R-11b),
 * so a wide shot of a crowd counts as no face.
 *
 * Turned to the camera. YuNet gives five landmarks with each face: both eyes,
 * the nose tip and the two corners of the mouth. Turned level (the eyes'
 * tilt taken off), the nose tip of a face looking straight at the lens sits
 * half way between the eyes, and about half way down from the eye line to the
 * mouth line (the opencv_zoo alignment template, a mean frontal face, puts it
 * at 0.003 of the eye distance across and 0.49 down). The nose stands out
 * from the face by about 0.6 of the eye distance, so turning the head by an
 * angle a moves its tip across by about 0.6 sin a / cos a eye distances:
 * 0.22 at 20 degrees, 0.35 at 30. A face counts as turned to the camera when
 * the nose is within YAW of the middle (about 18 degrees) and within PITCH of
 * the frontal 0.49 down (about the same tilt up or down). This is the head,
 * not the eyes: at 320 pixels high an eye is a few pixels across, too small
 * to find the iris, so a presenter looking at the camera and one facing it
 * while glancing at notes read the same. Each judged face also keeps its
 * margin: how far inside or outside the line it fell, as a share of the line
 * (0 on the line, 1 dead centre or twice the line out), and the summary gives
 * their mean, so a read that rests on faces all near the line says so.
 * The eyes' tilt (roll) is taken off but not reported: YuNet's anchors are
 * upright and its landmarks follow a face tilted in the frame only in part
 * (0.06 rad read for a 0.35 rad tilt of the test portrait).
 *
 * Expression (opt-in, `--expressions`). The opencv_zoo facial expression
 * model (Progressive Teacher on a MobileFaceNet, Jiang et al. 2021, 88% on
 * RAF-DB; Apache 2.0; 4.8 MB, fetched on first use from the same pinned
 * opencv_zoo commit as YuNet, SHA-256 checked and cached beside it). It names
 * seven expressions: angry, disgust, fearful, happy, neutral, sad, surprised.
 * It reads a face aligned to 112x112 by the five landmarks (a similarity
 * transform onto the template, as opencv_zoo's own demo does), and needs only
 * three operators YuNet lacks (PRelu, Flatten, Gemm), added to the runner in
 * watchscale.mjs. It is opt-in, not on with the faces, for three reasons: it
 * costs a second download and about 0.1 s a face; an expression read is a
 * judgement about a person that a user should choose to ask for; and its
 * training set is posed and candid photographs of adults, so a drawn face, a
 * child, a face lit from one side or one smaller than about 32 pixels (a
 * medium shot at 320) reads worse, and faces under that are skipped. The
 * model's softmax is kept as each face's probabilities and the summary
 * reports the mean of them, the expression most often on top and, for that
 * one, the mean probability it was given: a "happy" at 0.9 and one at 0.4
 * are different reads. It names what a face shows, never what a person
 * feels, and nothing of a face is kept.
 *
 * Which face. In each frame, the largest. A two-shot reads by whoever is
 * nearer the camera.
 */

import { readOnnx, runOnnx, modelBytes } from './watchscale.mjs';
import { defineWeights } from './watchweights.mjs';

export const EXPR_MODEL = Object.freeze({
  file: 'facial_expression_recognition_mobilefacenet_2022july.onnx',
  url: 'https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/facial_expression_recognition/facial_expression_recognition_mobilefacenet_2022july.onnx',
  sha256: '4f61307602fc089ce20488a31d4e4614e3c9753a7d6c41578c854858b183e1a9',
  bytes: 4791892,
});
export const EXPRESSIONS = Object.freeze(['angry', 'disgust', 'fearful', 'happy', 'neutral', 'sad', 'surprised']);
/** The five landmarks of a mean frontal face in a 112x112 crop (opencv_zoo's alignment template). */
export const TEMPLATE = Object.freeze([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]]);
/**
 * The read's numbers, adjustable through the config's `weights.faces`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150):
 * - yaw: nose across from the eyes' middle, in eye distances, within which a face is turned to the camera (about 18 degrees);
 * - pitchFront, pitch: nose down from the eye line, as a share of the eye-to-mouth drop, for a frontal face, and the room either side;
 * - exprMinPx: the smallest face (box height in pixels at 320 high) whose expression is read;
 * - exprMax: at most this many faces are given to the expression model, spread over the frames.
 * The exported names below are the defaults, the package's API; the read uses the weights in force.
 */
export const faceWeights = defineWeights('faces', { yaw: 0.2, pitchFront: 0.49, pitch: 0.17, exprMinPx: 32, exprMax: 60 },
  'faces turned to the camera, and which faces have their expression read (watchfaces.mjs)');
export const YAW = faceWeights.defaults.yaw;
export const PITCH_FRONT = faceWeights.defaults.pitchFront;
export const PITCH = faceWeights.defaults.pitch;
export const EXPR_MIN_PX = faceWeights.defaults.exprMinPx;
export const EXPR_MAX = faceWeights.defaults.exprMax;

// ---------------------------------------------------------------- head turn

/**
 * The head's turn from its five landmarks: yaw (nose across from the eyes'
 * middle, in eye distances, + to the picture's right), pitch (nose down from
 * the eye line as a share of the drop to the mouth line), roll (the eyes'
 * tilt, radians), and whether that is turned to the camera, with its margin.
 * Null without landmarks or with the eyes on one point.
 */
export function headTurn(kps) {
  if (!kps || kps.length < 5) return null;
  const [l, r, nose, ml, mr] = kps;
  const dx = r[0] - l[0], dy = r[1] - l[1], d = Math.hypot(dx, dy);
  if (d < 1e-6) return null;
  const roll = Math.atan2(dy, dx), co = Math.cos(-roll), si = Math.sin(-roll);
  const mx = (l[0] + r[0]) / 2, my = (l[1] + r[1]) / 2;
  const level = p => [(p[0] - mx) * co - (p[1] - my) * si, (p[0] - mx) * si + (p[1] - my) * co];
  const n = level(nose), m = [level(ml), level(mr)], mouthY = (m[0][1] + m[1][1]) / 2;
  const yaw = n[0] / d, pitch = mouthY > 1e-6 ? n[1] / mouthY : NaN;
  if (!Number.isFinite(pitch)) return { yaw, pitch: null, roll, toward: false, margin: 1 };
  const w = faceWeights();
  const off = Math.max(Math.abs(yaw) / w.yaw, Math.abs(pitch - w.pitchFront) / w.pitch);
  return { yaw, pitch, roll, toward: off <= 1, margin: Math.min(1, Math.abs(1 - off)) };
}

// ---------------------------------------------------------------- expression

let loaded = null;
/** The expression model, read once a process. */
export async function loadExpressions(opts = {}) {
  if (!loaded) loaded = modelBytes({ ...opts, model: EXPR_MODEL, envKey: 'REELREADER_EXPRESSION_MODEL', what: 'the expression model', off: 'leave out --expressions' }).then(b => readOnnx(b));
  try { return await loaded; } catch (e) { loaded = null; throw e; }
}

/**
 * The similarity transform (scale, turn, shift; no mirror) that best carries
 * `src` points onto `dst` by least squares: { a, b, tx, ty } with
 * x' = a x - b y + tx, y' = b x + a y + ty. Closed form: centre both sets,
 * then a and b are the summed dot and cross products over the source's spread.
 */
export function similarity(src, dst) {
  const n = src.length, mean = ps => [ps.reduce((s, p) => s + p[0], 0) / n, ps.reduce((s, p) => s + p[1], 0) / n];
  const [sx, sy] = mean(src), [dx, dy] = mean(dst);
  let dot = 0, cross = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    const x = src[i][0] - sx, y = src[i][1] - sy, u = dst[i][0] - dx, v = dst[i][1] - dy;
    dot += x * u + y * v; cross += x * v - y * u; ss += x * x + y * y;
  }
  const a = dot / ss, b = cross / ss;
  return { a, b, tx: dx - (a * sx - b * sy), ty: dy - (b * sx + a * sy) };
}

/**
 * The face aligned to 112x112 as the model's input (1x3x112x112, RGB,
 * (v / 255 - 0.5) / 0.5), sampled bilinearly from the RGB frame through the
 * inverse of the landmarks' transform onto TEMPLATE; outside the frame is 0
 * before scaling, as OpenCV's warpAffine leaves it.
 */
export function alignedInput(px, W, H, kps) {
  const { a, b, tx, ty } = similarity(kps, TEMPLATE), det = a * a + b * b, S = 112, plane = S * S;
  const data = new Float32Array(3 * plane);
  for (let oy = 0; oy < S; oy++) for (let ox = 0; ox < S; ox++) {
    // Inverse of [a -b; b a]: [a b; -b a] / det.
    const u = ox - tx, v = oy - ty, x = (a * u + b * v) / det, y = (-b * u + a * v) / det;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    for (let ch = 0; ch < 3; ch++) {
      const at = (xx, yy) => (xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : px[(yy * W + xx) * 3 + ch]);
      const val = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      data[ch * plane + oy * S + ox] = (val / 255 - 0.5) / 0.5;
    }
  }
  return { shape: [1, 3, S, S], data };
}

/** The seven expressions' probabilities (softmax of the model's output) for one face with landmarks. */
export function expressionOf(g, px, W, H, face) {
  const out = runOnnx(g, alignedInput(px, W, H, face.kps));
  const z = Array.from(Object.values(out)[0].data), top = Math.max(...z), e = z.map(v => Math.exp(v - top)), s = e.reduce((p, q) => p + q, 0);
  return Object.fromEntries(EXPRESSIONS.map((k, i) => [k, e[i] / s]));
}

const topOf = probs => Object.entries(probs).reduce((p, q) => (q[1] > p[1] ? q : p));

// ---------------------------------------------------------------- the read

const largest = fs => (fs.length ? fs.reduce((p, q) => (q.h > p.h ? q : p)) : null);

const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

/**
 * YuNet's own score for the faces the reads rest on (R-81): the median, over
 * the frames with one, of the largest face's score (the geometric mean of its
 * class and object scores). It runs from the detector's bar (weights
 * `scale.minScore`, 0.75) to 1, so 0.76 is a face the bar only just let in. A
 * face only the profile model found has another model's score, on another scale,
 * and is left out; null when no frame has a YuNet face.
 */
export function faceScore(frameFaces) {
  return median(frameFaces.map(fs => largest(fs.filter(f => !f.profile))?.score).filter(v => v != null));
}

/**
 * Screen time, head turn and (with `expr`, the expression model) expression
 * from the frames the shot scale read looked at. `shots` is the shot list
 * (each { n, start, length }); `perShot[s]` the frames of shot s, each
 * { px, W, H, faces }. Returns { score, frames, framesWithFace, screenTime,
 * screenSeconds, mostFaces, toward, expressions, perShot }.
 */
export function faceRead(shots, perShot, { expr = null, exprError = null } = {}) {
  let total = 0, onScreen = 0, frames = 0, withFace = 0, mostFaces = 0, profileFrames = 0;
  const judged = [], rows = [];
  for (let s = 0; s < shots.length; s++) {
    const fr = perShot[s] ?? [], len = shots[s].length;
    total += len;
    if (!fr.length) continue;
    const hit = fr.filter(f => f.faces.length);
    frames += fr.length; withFace += hit.length;
    onScreen += (hit.length / fr.length) * len;
    mostFaces = Math.max(mostFaces, ...fr.map(f => f.faces.length));
    // A face only the profile model found (watchprofile.mjs, R-186) has no
    // landmarks, and is turned past what YuNet sees: not toward the camera.
    const turns = hit.map(f => { const big = largest(f.faces); return big.profile ? { toward: false, margin: 1, profile: true } : headTurn(big.kps); }).filter(Boolean);
    profileFrames += hit.filter(f => f.faces.every(x => x.profile)).length;
    judged.push(...turns);
    rows.push({ n: shots[s].n, face: hit.length / fr.length, toward: turns.length ? turns.filter(t => t.toward).length / turns.length : null, score: faceScore(hit.map(f => f.faces)), _hit: hit });
  }
  const toward = judged.length ? {
    share: judged.filter(t => t.toward).length / judged.length, frames: judged.length,
    margin: judged.reduce((p, t) => p + t.margin, 0) / judged.length,
  } : null;
  let expressions = exprError ? { error: exprError } : null;
  if (expr) {
    // Every face big enough, then an even spread of at most EXPR_MAX of them.
    const all = [], { exprMinPx, exprMax } = faceWeights();
    for (const row of rows) for (const f of row._hit) { const big = largest(f.faces); if (big.kps && big.h >= exprMinPx * f.H / 320) all.push({ row, f, big }); }
    const pick = all.length <= exprMax ? all : Array.from({ length: exprMax }, (_, i) => all[Math.floor((i + 0.5) * all.length / exprMax)]);
    const read = pick.map(p => ({ row: p.row, probs: expressionOf(expr, p.f.px, p.f.W, p.f.H, p.big) }));
    if (read.length) {
      const mean = Object.fromEntries(EXPRESSIONS.map(k => [k, read.reduce((s, r) => s + r.probs[k], 0) / read.length]));
      const tops = read.map(r => topOf(r.probs)), count = {};
      for (const [k] of tops) count[k] = (count[k] ?? 0) + 1;
      const [dominant, n] = Object.entries(count).reduce((p, q) => (q[1] > p[1] ? q : p));
      const sure = tops.filter(([k]) => k === dominant).map(([, p]) => p);
      expressions = { faces: read.length, of: all.length, dominant, share: n / read.length, confidence: sure.reduce((p, q) => p + q, 0) / sure.length, mean, tops: count };
      for (const row of rows) {
        const mine = read.filter(r => r.row === row);
        if (!mine.length) continue;
        const m = Object.fromEntries(EXPRESSIONS.map(k => [k, mine.reduce((s, r) => s + r.probs[k], 0) / mine.length]));
        const [k, p] = topOf(m); row.expression = k; row.p = p;
      }
    } else expressions = { faces: 0, of: 0 };
  }
  return {
    score: faceScore(rows.flatMap(r => r._hit.map(f => f.faces))),
    frames, framesWithFace: withFace, profileFrames, screenTime: total ? onScreen / total : 0, screenSeconds: onScreen, mostFaces, toward, expressions,
    perShot: rows.map(({ _hit, ...r }) => r),
  };
}

const pct = v => `${Math.round(v * 100)}%`;

/** The summary's line for the face read. */
export function faceLines(r) {
  if (!r || !r.frames) return [];
  const side = r.profileFrames ? `, ${r.profileFrames} of them turned away (found by the profile model only)` : '';
  const bits = [`on screen ${pct(r.screenTime)} of the running time (${r.screenSeconds.toFixed(1)} s; ${r.framesWithFace} of ${r.frames} frames looked at have one${side}${r.mostFaces > 1 ? `, up to ${r.mostFaces} in a frame` : ''})`];
  if (r.profile?.error) bits.push(`faces turned away not looked for, ${r.profile.error}`);
  if (r.toward) bits.push(`the largest face turned to the camera in ${pct(r.toward.share)} of ${r.toward.frames} frames (the head, not the eyes; mean margin ${r.toward.margin.toFixed(2)})`);
  const e = r.expressions;
  if (e?.error) bits.push(`expression not read, ${e.error}`);
  else if (e && !e.faces) bits.push('expression: no face large enough to read');
  else if (e) {
    const rest = Object.entries(e.mean).filter(([k]) => k !== e.dominant).sort((p, q) => q[1] - p[1]).slice(0, 2).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
    bits.push(`expression mostly ${e.dominant} (on top in ${pct(e.share)} of ${e.faces} faces, at a mean probability of ${e.confidence.toFixed(2)}; next by mean ${rest})`);
  }
  return [`- faces: ${bits.join('; ')}`];
}
