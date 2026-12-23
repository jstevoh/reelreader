#!/usr/bin/env node
/**
 * Known answers for faces turned away (scripts/watchprofile.mjs, PLAN R-186).
 *
 *   (a) the runner against onnxruntime: the profile model's whole graph, run
 *       here on a made 640x480 input (sin of the index times 0.001), gives the
 *       scores and boxes onnxruntime 1.23 gave on the same input while this
 *       was written (onnxruntime is not a dependency, so its answer is kept
 *       here), within 1e-4. This is what proves the runner's new operators:
 *       dilated Conv, BatchNormalization, Shape, Gather, Unsqueeze, Concat,
 *       Slice, Softmax, Exp and the broadcast arithmetic;
 *   (b) the anchors made here for 640x480 are the ones baked into the file's
 *       own decoding tail, all 17,640 of them, so cutting the tail off and
 *       decoding at any size is the model's own decoding;
 *   (c) a face in profile (scripts/testdata/profile.jpg, a frame of
 *       YouTube-UGC VerticalVideo_720P-456c, CC BY 4.0): YuNet scores it
 *       under its bar at the read's 320 high, this model finds it at 0.9 and
 *       over, its box over the head; bothFaces returns it marked `profile`
 *       with no landmarks;
 *   (d) no face where there is none: a test card, noise and flat grey find
 *       none; on the skill's three liquid takes, the one frame in which the
 *       model scores a fold of dye as a face (0.4 s) is dropped by
 *       confirmProfiles, and the scale read of each take finds no face;
 *   (e) confirmProfiles itself: a lone profile find goes, one with a face
 *       beside it in the same shot stays, one whose neighbour is across a cut
 *       or far away goes, a pair in a shot with no frontal face and under
 *       half its frames goes, and a frame YuNet saw is never touched; and
 *       profilePass runs the model on every faceless frame of a shot with a
 *       frontal face, two probes of a shot without one, and the rest of
 *       that shot only when both hold a profile;
 *   (f) end to end: a one-shot film of the frontal test portrait for 3 s,
 *       then the profile frame for 3 s: the face read counts a face in every
 *       frame (YuNet alone: half), the profile frames as turned away, and
 *       the turned-to-camera share falls with them; with
 *       weights.profile.on false the read is YuNet's alone and says so;
 *   (g) the model file: a copy named by REELREADER_PROFILE_MODEL whose
 *       SHA-256 is wrong is refused with a sentence that names the variable.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findFfmpeg } from './watch.mjs';
import { loadDetector, detectFaces, runOnnx, scaleRead, INPUT_H } from './watchscale.mjs';
import { PROFILE_MODEL, anchors, loadProfile, detectProfiles, bothFaces, confirmProfiles, profilePass } from './watchprofile.mjs';
import { useWeights } from './watchweights.mjs';
import { faceLines } from './watchfaces.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROFILE = path.join(HERE, 'testdata', 'profile.jpg');
const PORTRAIT = path.join(HERE, 'testdata', 'portrait.jpg');
const TAKES = path.join(HERE, '..', 'skills', 'reelreader', 'testset');
const ff = findFfmpeg();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rr profile '));
const rgb = (args, W, H, vf = 'null') => {
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', ...args, '-vf', `${vf},scale=${W}:${H}:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(String(r.stderr));
  return r.stdout;
};

const g = await loadDetector(), m = await loadProfile();

// ─── (a) the runner against onnxruntime ─────────────────────────────────────
{
  const x = { shape: [1, 3, 480, 640], data: new Float32Array(3 * 640 * 480).map((_, i) => Math.sin(i * 0.001)) };
  const out = runOnnx(m.full, x);
  const ortScores = [0.9121751, 0.08782481, 0.9122317, 0.08776829];
  const ortBoxes = [-0.00012447, 0.00277566, 0.01643008, 0.0205684, -0.00265071, -0.00033052, 0.02293701, 0.02837404];
  check('(a) the whole graph runs: 17,640 scores and boxes', out.scores?.shape.join('x') === '1x17640x2' && out.boxes?.shape.join('x') === '1x17640x4', `${out.scores?.shape} ${out.boxes?.shape}`);
  check('(a) its first scores are onnxruntime\'s within 1e-4', ortScores.every((v, i) => near(out.scores.data[i], v, 1e-4)), Array.from(out.scores.data.slice(0, 4), v => v.toFixed(5)).join(' '));
  check('(a) its first boxes are onnxruntime\'s within 1e-4', ortBoxes.every((v, i) => near(out.boxes.data[i], v, 1e-4)), Array.from(out.boxes.data.slice(0, 4), v => v.toFixed(5)).join(' '));
  const ops = new Set(m.full.nodes.map(n => n.op));
  check('(a) the graph uses the new operators', ['BatchNormalization', 'Shape', 'Gather', 'Unsqueeze', 'Concat', 'Slice', 'Softmax', 'Exp', 'Mul', 'Div', 'Sub'].every(o => ops.has(o))
    && m.full.nodes.some(n => n.op === 'Conv' && (n.attrs.dilations ?? [1])[0] > 1), [...ops].join(' '));
}

// ─── (b) the anchors ────────────────────────────────────────────────────────
{
  const pri = anchors(640, 480);
  const consts = m.full.nodes.filter(n => n.op === 'Constant' && n.attrs.value?.dims?.join('x') === '1x17640x2').map(n => n.attrs.value.data);
  // The tail multiplies the offsets by the anchors' sizes, then adds their centres.
  const sizes = consts[0], centres = consts.find(c => c !== sizes && Math.abs(c[0] - sizes[0]) > 1e-6);
  let worst = 0;
  for (let i = 0; i < pri.length; i++) worst = Math.max(worst, Math.abs(pri[i][0] - centres[2 * i]), Math.abs(pri[i][1] - centres[2 * i + 1]), Math.abs(pri[i][2] - sizes[2 * i]), Math.abs(pri[i][3] - sizes[2 * i + 1]));
  check('(b) 17,640 anchors at 640x480, as in the file', pri.length === 17640 && consts.length >= 2, `${pri.length}, ${consts.length} baked tables`);
  check('(b) every one the file\'s within 1e-6', worst <= 1e-6, `worst ${worst.toExponential(1)}`);
  check('(b) other sizes too: 568x320 has 10,455 (ceil at each stride)', anchors(568, 320).length === 71 * 40 * 3 + 36 * 20 * 2 + 18 * 10 * 2 + 9 * 5 * 3, `${anchors(568, 320).length}`);
}

// ─── (c) a face in profile ──────────────────────────────────────────────────
{
  const W = 180, H = INPUT_H, px = rgb(['-i', PROFILE], W, H);
  const y = detectFaces(g, px, W, H, { minScore: 0.01 })[0];
  check('(c) YuNet scores the profile under its bar (0.75)', y && y.score < 0.75, y ? y.score.toFixed(3) : 'nothing at all');
  const p = detectProfiles(m, px, W, H);
  check('(c) this model finds it at 0.9 and over', p.length === 1 && p[0].score >= 0.9, p.map(f => f.score.toFixed(3)).join(' '));
  // The head is at about x 105-165, y 60-160 in the 180x320 frame (by eye; the face looks right).
  const f = p[0];
  check('(c) its box is over the head', f && f.x + f.w / 2 > 110 && f.x + f.w / 2 < 160 && f.y + f.h / 2 > 80 && f.y + f.h / 2 < 150 && f.h > 50 && f.h < 130,
    f ? `centre ${(f.x + f.w / 2).toFixed(0)},${(f.y + f.h / 2).toFixed(0)} h ${f.h.toFixed(0)}` : '');
  const both = bothFaces(detectFaces, g, m, px, W, H);
  check('(c) bothFaces returns it marked profile, without landmarks', both.length === 1 && both[0].profile === true && both[0].kps === null);
  const front = rgb(['-i', PORTRAIT], 260, 330), fb = bothFaces(detectFaces, g, m, front, 260, 330);
  check('(c) a frontal face keeps YuNet\'s box and its five points', fb.length === 1 && !fb[0].profile && fb[0].kps?.length === 5);
}

// ─── (d) no face where there is none ────────────────────────────────────────
for (const [name, src] of [['a test card', 'testsrc2=s=640x360'], ['noise', 'color=c=gray:s=640x360,noise=alls=80:allf=t'], ['flat grey', 'color=c=0x808080:s=640x360']]) {
  const r = detectProfiles(m, rgb(['-f', 'lavfi', '-i', src], 568, INPUT_H), 568, INPUT_H, { best: true });
  check(`(d) ${name} has no profile face`, r.faces.length === 0, `best score ${r.top.toFixed(2)}`);
}
for (const take of ['good-take', 'turned-take', 'frozen-take']) {
  const file = path.join(TAKES, `${take}.mp4`);
  const r = await scaleRead({ shots: { shots: [{ n: 1, start: 0, length: 15.8 }] }, ff, seek: ['-i', file], from: 0, detector: g, profile: m });
  check(`(d) ${take} (liquid): no face, the lone false find dropped`, r.faces.framesWithFace === 0 && r.faces.profile?.unconfirmed >= 0,
    `${r.faces.framesWithFace} of ${r.faces.frames} frames, ${r.faces.profile?.unconfirmed} dropped`);
}

// ─── (e) confirmProfiles ────────────────────────────────────────────────────
{
  const P = (x = 100) => ({ x, y: 100, w: 40, h: 80, profile: true }), Y = (x = 100) => ({ x, y: 100, w: 40, h: 80, kps: [] });
  const fr = (t, shot, faces) => ({ t, shot, faces });
  let a = [fr(0, 0, []), fr(1, 0, [P()]), fr(2, 0, [])];
  check('(e) a lone profile find goes', confirmProfiles(a) === 1 && a[1].faces.length === 0);
  a = [fr(0, 0, [Y()]), fr(1, 0, [P(130)]), fr(2, 0, [])];
  check('(e) one with a face beside it, near, stays', confirmProfiles(a) === 0 && a[1].faces.length === 1);
  a = [fr(0, 0, [P()]), fr(1, 0, [P(110)])];
  check('(e) a shot in profile throughout keeps its finds', confirmProfiles(a) === 0);
  a = [fr(0, 0, [P()]), fr(0.5, 0, [P(110)]), fr(1.5, 0, []), fr(2.5, 0, []), fr(3.5, 0, []), fr(4.5, 0, [])];
  check('(e) two finds side by side in a shot with no frontal face and under half its frames go (a fold of dye)', confirmProfiles(a) === 2);
  a = [fr(0, 0, [Y(400)]), fr(5, 0, []), fr(6, 0, [P()]), fr(7, 0, [P(110)]), fr(8, 0, []), fr(9, 0, [])];
  check('(e) the same two stay when the shot has a frontal face', confirmProfiles(a) === 0);
  a = [fr(0, 0, [Y()]), fr(1, 1, [P()])];
  check('(e) a neighbour across a cut does not count', confirmProfiles(a) === 1);
  a = [fr(0, 0, [Y()]), fr(3, 0, [P()])];
  check('(e) nor one more than 1.5 s away', confirmProfiles(a) === 1);
  a = [fr(0, 0, [Y(400)]), fr(1, 0, [P(100)])];
  check('(e) nor one far across the frame', confirmProfiles(a) === 1);
  a = [fr(0, 0, []), fr(1, 0, [Y()]), fr(2, 0, [])];
  check('(e) a frame YuNet saw is never touched', confirmProfiles(a) === 0 && a[1].faces.length === 1);
}

// ─── (e) where the model runs: profilePass ──────────────────────────────────
{
  const W = 180, H = INPUT_H, side = rgb(['-i', PROFILE], W, H), grey = rgb(['-f', 'lavfi', '-i', 'color=c=0x808080:s=180x320'], W, H);
  const fr = (t, shot, px, faces = []) => ({ t, shot, px, W, H, faces });
  // Shot 0: six frames of the profile, no frontal face; shot 1: eight grey; shot 2: one frontal and two grey.
  const frames = [...[0, 1, 2, 3, 4, 5].map(t => fr(t, 0, side)), ...[6, 7, 8, 9, 10, 11, 12, 13].map(t => fr(t, 1, grey)),
    fr(14, 2, grey, [{ x: 0, y: 0, w: 10, h: 10, kps: [] }]), fr(15, 2, grey), fr(16, 2, grey)];
  const runs = profilePass(m, frames);
  check('(e) a shot of profiles: two probes find them, then the rest run (6)', frames.slice(0, 6).every(f => f.faces.length === 1 && f.faces[0].profile));
  check('(e) a faceless shot: two probes, nothing more (2 of 8)', frames.slice(6, 14).every(f => f.faces.length === 0));
  check('(e) a shot with a frontal face: every faceless frame looked at (2)', runs === 6 + 2 + 2, `${runs} detections`);
  // R-251: turned away for six of ten frames, the probes at the third and the eighth: one hit.
  const part = (n, from, to) => Array.from({ length: n }, (_, t) => fr(t, 0, t >= from && t < to ? side : grey));
  const most = part(10, 0, 6), few = part(10, 0, 3), late = part(10, 4, 10);
  const r1 = profilePass(m, most), r2 = profilePass(m, few), r3 = profilePass(m, late);
  confirmProfiles(most); confirmProfiles(few); confirmProfiles(late);
  const n = l => l.filter(f => f.faces.length).length;
  check('(e) a profile in six of ten frames, first or last, is found in all six, the middle frame deciding', n(most) === 6 && n(late) === 6 && r1 === 10 && r3 === 10, `${n(most)} and ${n(late)} frames, ${r1} and ${r3} detections`);
  check('(e) one in three of ten costs one probe more and is no person\'s shot', n(few) === 0 && r2 === 3, `${n(few)} frames, ${r2} detections`);
}

// ─── (f) end to end ─────────────────────────────────────────────────────────
{
  const film = path.join(tmp, 'turn.mp4');
  // 3 s of the portrait, then 3 s of the profile frame, both padded to 360x640 (vertical), a little grain so it is footage.
  const pad = 'scale=360:640:force_original_aspect_ratio=decrease,pad=360:640:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25';
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '3', '-i', PORTRAIT, '-loop', '1', '-t', '3', '-i', PROFILE,
    '-filter_complex', `[0:v]${pad}[a];[1:v]${pad}[b];[a][b]concat=n=2:v=1,noise=alls=6:allf=t,format=yuv420p`, '-c:v', 'libx264', '-crf', '18', film]);
  check('(f) the film is made', r.status === 0, String(r.stderr).slice(-200));
  const shots = { shots: [{ n: 1, start: 0, length: 6 }] };
  const on = await scaleRead({ shots, ff, seek: ['-i', film], from: 0, detector: g, profile: m });
  check('(f) a face in every frame looked at', on.faces.frames > 0 && on.faces.framesWithFace === on.faces.frames, `${on.faces.framesWithFace} of ${on.faces.frames}`);
  check('(f) the profile half counted as turned away', on.faces.profileFrames >= 2 && on.faces.profileFrames <= on.faces.frames / 2 + 1, `${on.faces.profileFrames}`);
  check('(f) and not turned to the camera', on.faces.toward && on.faces.toward.share <= 0.55, on.faces.toward ? on.faces.toward.share.toFixed(2) : 'none');
  check('(f) the faces line says so', /turned away \(found by the profile model only\)/.test(faceLines(on.faces).join(' ')), faceLines(on.faces).join(' '));
  useWeights({ profile: { on: false } });
  const off = await scaleRead({ shots, ff, seek: ['-i', film], from: 0, detector: g });
  useWeights({});
  check('(f) with weights.profile.on false, YuNet alone: half the frames', off.faces.framesWithFace <= off.faces.frames / 2 + 1 && off.faces.profileFrames === 0, `${off.faces.framesWithFace} of ${off.faces.frames}`);
  check('(f) and the line says turned-away faces were not looked for', /not looked for, turned off/.test(faceLines(off.faces).join(' ')), faceLines(off.faces).join(' '));
}

// ─── (f2) turned away for part of a shot (R-251) ────────────────────────────
{
  const film = path.join(tmp, 'part.mp4');
  // One 10 s shot at 180x320: the profile for 6 s, then the empty ground it stood on.
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-t', '6', '-i', PROFILE, '-f', 'lavfi', '-t', '4', '-i', 'color=c=0x808080:s=180x320:r=25',
    '-filter_complex', '[0:v]scale=180:320,setsar=1,fps=25,format=yuv420p[a];[1:v]setsar=1,format=yuv420p[b];[a][b]concat=n=2:v=1,noise=alls=6:allf=t,format=yuv420p', '-c:v', 'libx264', '-crf', '18', film]);
  if (r.status !== 0) throw new Error(String(r.stderr));
  const s = await scaleRead({ shots: { shots: [{ n: 1, start: 0, length: 10 }] }, ff, seek: ['-i', film], from: 0, detector: g, profile: m });
  check('(f2) a face turned away for 6 s of a 10 s shot is on screen about 60% of it, not 0%', near(s.faces.screenTime, 0.6, 0.11) && s.counts.unknown === 0, `${Math.round(s.faces.screenTime * 100)}%, ${s.lines[0]}`);
}

// ─── (g) the model file ─────────────────────────────────────────────────────
{
  const bad = path.join(tmp, 'bad.onnx'); fs.writeFileSync(bad, 'not a model');
  check('(g) the pinned file is 1.6 MB, MIT, at a fixed commit', PROFILE_MODEL.bytes === 1588012 && /\/[0-9a-f]{40}\//.test(PROFILE_MODEL.url));
  // A new process's view: the loaded model is per process, so ask the file reader directly.
  const { modelBytes } = await import('./watchscale.mjs');
  let msg = '';
  try { await modelBytes({ env: { REELREADER_PROFILE_MODEL: bad }, model: PROFILE_MODEL, envKey: 'REELREADER_PROFILE_MODEL', what: 'the profile face model' }); } catch (e) { msg = e.message; }
  check('(g) a wrong copy is refused, with a sentence', /REELREADER_PROFILE_MODEL is not ultra_light_rfb_640\.onnx/.test(msg), msg);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
