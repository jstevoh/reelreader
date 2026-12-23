/**
 * Known answers for the face read beyond size (scripts/watchfaces.mjs, R-140):
 *
 *   (a) the expression model runs here as onnxruntime runs it: its 97 nodes
 *       read by operator, and on the test portrait's aligned face the seven
 *       outputs onnxruntime 1.x gave for the same input, within 0.01;
 *   (b) the alignment: a known similarity transform is recovered exactly, and
 *       the portrait's five landmarks land within 0.15 eye distances of the
 *       template;
 *   (c) head turn on made landmarks: the template is turned to the camera at
 *       yaw 0 and pitch 0.49; the nose moved 0.3 eye distances across, or
 *       down to 0.75, is not; the same face tilted 30 degrees reads the same;
 *   (d) head turn on the portrait (a face looking into the lens) and on it
 *       tilted 20 degrees in the frame: turned to the camera both times;
 *   (e) expression on the portrait (a broad smile) and its mirror: happy at
 *       0.9 and over both times; under 0.5 s a face;
 *   (f) the sums on made frames: screen time weighted by shot length, the
 *       share turned to the camera, the line; a face under EXPR_MIN_PX is not
 *       given to the model; with the model missing the line says why;
 *   (g) the model file: a copy named by REELREADER_EXPRESSION_MODEL whose
 *       SHA-256 is wrong is refused with what to do;
 *   (h) a cut film watched end to end with --expressions: a close-up of the
 *       portrait, two seconds with no one, a medium close-up; a face on screen
 *       for two thirds of it, turned to the camera in every frame with one,
 *       happy, in summary.md and design.json's scale.faces, the opening turned
 *       to the camera seven frames in ten; and without --expressions no
 *       expression is read;
 *   (i) a face in most of eight frames reads a clip general over three
 *       passed liquid cues (R-171).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { loadDetector, detectFaces } from './watchscale.mjs';
import { EXPR_MODEL, EXPRESSIONS, TEMPLATE, EXPR_MIN_PX, headTurn, similarity, alignedInput, expressionOf, loadExpressions, faceRead, faceLines, faceScore } from './watchfaces.mjs';
import { runOnnx } from './watchscale.mjs';
import { readMode } from './watchmode.mjs';
// The clock beside a timed check (PLAN R-252): the limit is a quiet machine's,
// so a time read on a loaded one is first brought back to quiet (loadclock.mjs).
import { startClock, clockLine } from './loadclock.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORTRAIT = path.join(HERE, 'testdata', 'portrait.jpg');
const ff = findFfmpeg();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rr faces '));
const rgb = (vf, W, H) => {
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-i', PORTRAIT, '-vf', `${vf},scale=${W}:${H}:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(String(r.stderr));
  return r.stdout;
};

const g = await loadDetector();
const e = await loadExpressions();
const px = rgb('null', 260, 330), [face] = detectFaces(g, px, 260, 330);

// ─── (a) the runtime against onnxruntime ────────────────────────────────────
{
  const count = {}; for (const n of e.nodes) count[n.op] = (count[n.op] ?? 0) + 1;
  check('(a) the expression graph reads as its 97 nodes, by operator', count.Conv === 50 && count.PRelu === 33 && count.Add === 12 && count.Flatten === 1 && count.Gemm === 1 && e.nodes.length === 97, JSON.stringify(count));
  // onnxruntime on the same aligned input (scratch run while this was written):
  const ort = [-2.06363, -0.7530737, -1.0967985, 12.258145, -3.1263611, -3.2132523, -1.1150283];
  const got = Array.from(Object.values(runOnnx(e, alignedInput(px, 260, 330, face.kps)))[0].data);
  check('(a) the seven outputs onnxruntime gave, within 0.01', got.length === 7 && got.every((v, i) => near(v, ort[i], 0.01)), got.map(v => v.toFixed(3)).join(' '));
}

// ─── (b) alignment ──────────────────────────────────────────────────────────
{
  const a = 0.8 * Math.cos(0.3), b = 0.8 * Math.sin(0.3), tx = 12, ty = -7;
  const src = TEMPLATE.map(([x, y]) => [x * 1.3 + 5, y * 0.9 + 40]);
  const dst = src.map(([x, y]) => [a * x - b * y + tx, b * x + a * y + ty]);
  const s = similarity(src, dst);
  check('(b) a known similarity is recovered', near(s.a, a, 1e-9) && near(s.b, b, 1e-9) && near(s.tx, tx, 1e-6) && near(s.ty, ty, 1e-6), JSON.stringify(s));
  const t = similarity(face.kps, TEMPLATE);
  const worst = Math.max(...face.kps.map(([x, y], i) => Math.hypot(t.a * x - t.b * y + t.tx - TEMPLATE[i][0], t.b * x + t.a * y + t.ty - TEMPLATE[i][1])));
  // A real face is not the mean face: the portrait's worst point lands 3.7 px
  // off in a template whose eyes are 35 px apart (0.1 of the eye distance).
  check('(b) the portrait\'s landmarks land within 0.15 eye distances of the template', worst / (TEMPLATE[1][0] - TEMPLATE[0][0]) < 0.15, `${worst.toFixed(2)} px`);
}

// ─── (c) head turn on made landmarks ────────────────────────────────────────
{
  const t0 = headTurn(TEMPLATE);
  check('(c) the template faces the camera, yaw 0 and pitch 0.49', t0.toward && near(t0.yaw, 0, 0.01) && near(t0.pitch, 0.49, 0.01), JSON.stringify(t0));
  const d = TEMPLATE[1][0] - TEMPLATE[0][0];
  const side = TEMPLATE.map((p, i) => (i === 2 ? [p[0] + 0.3 * d, p[1]] : p));
  const ts = headTurn(side);
  check('(c) the nose 0.3 eye distances across is turned away', !ts.toward && near(ts.yaw, 0.3, 0.02), JSON.stringify(ts));
  const eyeY = (TEMPLATE[0][1] + TEMPLATE[1][1]) / 2, mouthY = (TEMPLATE[3][1] + TEMPLATE[4][1]) / 2;
  const down = TEMPLATE.map((p, i) => (i === 2 ? [p[0], eyeY + 0.75 * (mouthY - eyeY)] : p));
  check('(c) the nose 0.75 of the way down is turned away (head bowed)', !headTurn(down).toward, JSON.stringify(headTurn(down)));
  const rot = (ps, r) => ps.map(([x, y]) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]);
  const tr = headTurn(rot(side, 0.52));
  check('(c) tilted 30 degrees, the same yaw and roll 0.52', near(tr.yaw, ts.yaw, 1e-6) && near(tr.pitch, ts.pitch, 1e-6) && near(tr.roll, 0.52, 0.01), JSON.stringify(tr));
  check('(c) no landmarks, no read', headTurn(null) === null && headTurn([[1, 1], [1, 1], [1, 2], [0, 3], [2, 3]]) === null);
}

// ─── (d) head turn on the portrait ──────────────────────────────────────────
{
  const t = headTurn(face.kps);
  check('(d) the portrait is turned to the camera', t.toward && Math.abs(t.yaw) < 0.05, JSON.stringify(t));
  const rpx = rgb('pad=iw*1.6:ih*1.6:(ow-iw)/2:(oh-ih)/2:color=0x5a6e80,rotate=20*PI/180:fillcolor=0x5a6e80', 416, 528);
  const rf = detectFaces(g, rpx, 416, 528);
  const tr = rf.length ? headTurn(rf[0].kps) : null;
  // YuNet's landmarks follow a tilt in the frame only in part (roll read 0.06
  // rad for 0.35 while this was written: its anchors are upright), so the roll
  // is not reported and only the verdict is held here.
  check('(d) tilted 20 degrees in the frame: still turned to the camera', tr?.toward === true, JSON.stringify(tr));
}

// ─── (e) expression on the portrait ─────────────────────────────────────────
{
  const clock = startClock();
  const t0 = Date.now(); const p = expressionOf(e, px, 260, 330, face); const ms = Date.now() - t0;
  const load = clock.stop();
  check('(e) the portrait smiles: happy at 0.9 and over', p.happy >= 0.9, EXPRESSIONS.map(k => `${k} ${p[k].toFixed(3)}`).join(', '));
  check('(e) the probabilities sum to 1', near(Object.values(p).reduce((a, b) => a + b, 0), 1, 1e-6));
  const mpx = rgb('hflip', 260, 330), [mf] = detectFaces(g, mpx, 260, 330);
  const mp = mf ? expressionOf(e, mpx, 260, 330, mf) : null;
  check('(e) and in the mirror', mp?.happy >= 0.9, mp ? mp.happy.toFixed(3) : 'no face');
  check('(e) under 0.5 s a face (on this machine quiet)', load.scale(ms) < 500, clockLine(ms, ' ms', load));
}

// ─── (f) the sums ───────────────────────────────────────────────────────────
{
  const f = (h, kps = TEMPLATE) => ({ x: 0, y: 0, w: h, h, score: 0.9, kps });
  const side = TEMPLATE.map((p, i) => (i === 2 ? [p[0] + 12, p[1]] : p));
  const fr = faces => ({ px: null, W: 576, H: 320, faces });
  const shots = [{ n: 1, start: 0, length: 2 }, { n: 2, start: 2, length: 6 }];
  const per = [[fr([f(100)]), fr([f(100)]), fr([f(100), f(40)])], [fr([f(80, side)]), fr([]), fr([])]];
  const r = faceRead(shots, per);
  check('(f) screen time weighted by shot length: (2 + 6/3) of 8 s', near(r.screenTime, 0.5, 1e-9) && near(r.screenSeconds, 4, 1e-9) && r.framesWithFace === 4 && r.frames === 6 && r.mostFaces === 2, JSON.stringify({ s: r.screenTime, n: r.framesWithFace }));
  check('(f) turned to the camera in 3 of the 4 frames with a face', near(r.toward.share, 0.75, 1e-9) && r.toward.frames === 4 && r.perShot[0].toward === 1 && r.perShot[1].toward === 0, JSON.stringify(r.toward));
  check('(f) no expression asked, none read', r.expressions === null);
  // YuNet's own score (PLAN R-81): the largest face's, the middle one over the frames with a face; a profile find is another model's.
  const s = (h, score, profile) => ({ ...f(h), score, ...(profile ? { profile } : {}) });
  const sc = [[s(100, 0.95), s(40, 0.76)], [s(100, 0.8)], [], [s(90, 0.9)], [s(120, 0.99, true)]];
  check('(f) the detector\'s score: the largest face\'s, the median over frames, profile finds left out, null for none', near(faceScore(sc), 0.9, 1e-9) && faceScore([[], [s(120, 0.99, true)]]) === null
    && near(faceRead(shots, [[fr(sc[0])], [fr(sc[1])]]).score, 0.875, 1e-9) && near(faceRead(shots, [[fr(sc[0])], [fr(sc[1])]]).perShot[1].score, 0.8, 1e-9), String(faceScore(sc)));
  const line = faceLines(r)[0] ?? '';
  check('(f) the line', /^- faces: on screen 50% of the running time \(4\.0 s; 4 of 6 frames .* up to 2 in a frame\); the largest face turned to the camera in 75% of 4 frames/.test(line), line);
  // A face under EXPR_MIN_PX is never given to the model.
  let calls = 0; const fake = { nodes: [], init: new Map(), inputs: ['x'], outputs: ['y'] };
  const small = faceRead([{ n: 1, start: 0, length: 1 }], [[fr([f(EXPR_MIN_PX - 1)])]], { expr: new Proxy(fake, { get: (o, k) => { calls++; return o[k]; } }) });
  check('(f) a face under 32 px is not read', small.expressions.faces === 0 && calls === 0 && /no face large enough/.test(faceLines(small)[0]), JSON.stringify(small.expressions));
  const miss = faceRead(shots, per, { exprError: 'could not fetch the expression model (ENOTFOUND)' });
  check('(f) with the model missing the line says why', /expression not read, could not fetch/.test(faceLines(miss)[0]), faceLines(miss)[0]);
}

// ─── (g) the model file ─────────────────────────────────────────────────────
{
  const wrong = path.join(tmp, 'wrong.onnx'); fs.writeFileSync(wrong, 'not a model');
  const { modelBytes } = await import('./watchscale.mjs');
  let msg = ''; try { await modelBytes({ env: { REELREADER_EXPRESSION_MODEL: wrong }, model: EXPR_MODEL, envKey: 'REELREADER_EXPRESSION_MODEL', what: 'the expression model', off: 'leave out --expressions' }); } catch (x) { msg = x.message; }
  check('(g) a wrong copy is refused', /REELREADER_EXPRESSION_MODEL is not facial_expression_recognition/.test(msg), msg);
  let off = ''; try { await modelBytes({ env: { REELREADER_CACHE: path.join(tmp, 'c') }, fetcher: async () => { throw Object.assign(new Error('x'), { cause: { code: 'ENOTFOUND' } }); }, model: EXPR_MODEL, envKey: 'REELREADER_EXPRESSION_MODEL', what: 'the expression model', off: 'leave out --expressions' }); } catch (x) { off = x.message; }
  check('(g) offline says what to do', /ENOTFOUND/.test(off) && /REELREADER_EXPRESSION_MODEL/.test(off) && /leave out --expressions/.test(off), off);
}

// ─── (i) faces vote against the liquid read (PLAN R-171) ────────────────────
// A phone selfie passed all three liquid cues (one take, its own motion,
// lit against dark corners) and read as liquid. With a face in six of eight
// frames it reads general, the cues passed named; a face in one frame of
// eight (a reflection, a false find) leaves the liquid read; no face read
// (no detector) is no vote; `--liquid` still wins.
{
  const pass = { cutsPerMin: 0, wholeShare: 0.3, own: 2.7, black: 0.41, colourfulness: 40 };
  const six = readMode({ m: { ...pass, faces: 6 / 8, faceFrames: 8 } }), one = readMode({ m: { ...pass, faces: 1 / 8, faceFrames: 8 } });
  const none = readMode({ m: pass }), asked = readMode({ forced: true, how: '--liquid', m: { ...pass, faces: 1, faceFrames: 8 } });
  check('(i) a face in 6 of 8 frames reads general over three passed cues; 1 of 8, none read, or --liquid stay liquid',
    six.liquid === false && /a face on screen in 6 of 8 frames/.test(six.line) && /though one take/.test(six.line)
      && one.liquid === true && none.liquid === true && asked.liquid === true,
    `six: ${six.line}`);
}

// ─── (h) a cut film, end to end ─────────────────────────────────────────────
{
  const BOX = { cx: 88.1 + 89.8 / 2, cy: 67.1 + 111.6 / 2, h: 111.6 };
  const pasted = (share, bg) => {
    const k = (share * 360) / BOX.h;
    return `color=c=${bg}:s=640x360:r=25[b];[0:v]scale=iw*${k.toFixed(4)}:-1[p];[b][p]overlay=x=${(320 - BOX.cx * k).toFixed(1)}+12*t:y=${(0.42 * 360 - BOX.cy * k).toFixed(1)}:shortest=1,noise=alls=10:allf=t`;
  };
  const made = [[0.45, '0x806048'], [null, null], [0.28, '0x704870']];
  const parts = made.map(([share, bg], i) => {
    const f = path.join(tmp, `s${i}.mp4`);
    const args = share == null ? ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=2'] : ['-loop', '1', '-framerate', '25', '-t', '2', '-i', PORTRAIT, '-filter_complex', `${pasted(share, bg)},format=yuv420p`];
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-t', '2', '-r', '25', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', f]);
    if (r.status !== 0) throw new Error(String(r.stderr));
    return f;
  });
  const list = path.join(tmp, 'list.txt');
  fs.writeFileSync(list, parts.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
  const film = path.join(tmp, 'faces.mp4');
  spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', film]);
  const out = path.join(tmp, 'out');
  const r = await watchVideo(film, { out, rate: 4, frames: 12, quiet: true, liquid: false, report: false, expressions: true });
  const fc = r.scale?.faces;
  check('(h) three shots', r.shots.shots.length === 3, `${r.shots.shots.length}`);
  check('(h) a face on screen for two thirds of the running time', near(fc?.screenTime, 2 / 3, 0.03), fc?.screenTime?.toFixed(3));
  check('(h) turned to the camera in every frame with one', fc?.toward?.share === 1 && fc.toward.frames === 6, JSON.stringify(fc?.toward));
  check('(h) happy, on top in every face read', fc?.expressions?.dominant === 'happy' && fc.expressions.share === 1 && fc.expressions.faces === 6 && fc.expressions.confidence > 0.8, JSON.stringify(fc?.expressions));
  check('(h) each shot with a face carries its expression', fc?.perShot?.filter(s => s.expression === 'happy').length === 2, JSON.stringify(fc?.perShot));
  const line = fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('\n').find(l => l.startsWith('- faces:')) ?? '';
  check('(h) summary.md carries the line', /on screen 6\d% .*turned to the camera in 100% of 6 frames.*expression mostly happy/.test(line), line);
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  check('(h) design.json carries scale.faces', dj.scale?.faces?.expressions?.dominant === 'happy' && Array.isArray(dj.scale.faces.perShot));
  // The opening's frames (every half second from 0.25 s) and the shot
  // frames inside its three seconds (R-172): 0.25, 0.75, 1.25, 1.75 and the
  // close-up's 0.33, 1.0, 1.67 hold the face, 2.25, 2.75 and the empty
  // shot's 2.33 do not: seven frames in ten.
  check('(h) the opening is turned to the camera seven frames in ten', near(dj.scale?.opening?.towardCamera, 7 / 10, 1e-9) && dj.scale.opening.frames === 10, JSON.stringify(dj.scale?.opening));
  const r2 = await watchVideo(film, { out: path.join(tmp, 'out2'), rate: 4, frames: 12, quiet: true, liquid: false, report: false });
  check('(h) without --expressions no expression is read', r2.scale?.faces && r2.scale.faces.expressions === null && r2.scale.faces.toward?.share === 1, JSON.stringify(r2.scale?.faces?.expressions));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} face checks passed`);
process.exit(failed ? 1 : 0);
