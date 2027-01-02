#!/usr/bin/env node
/**
 * Known answers for the shot scale read (scripts/watchscale.mjs, PLAN R-11).
 *
 *   (a) the .onnx reader: the face model's graph reads as the 53 Conv, 15
 *       Relu, 4 MaxPool, 2 Resize, 2 Add, 12 Transpose, 12 Reshape and 6
 *       Sigmoid nodes it holds, with its one input and twelve outputs;
 *   (b) the runtime against onnxruntime: on the test portrait
 *       (scripts/testdata/portrait.jpg, a public-domain NASA portrait cropped
 *       to head and shoulders) onnxruntime-node 1.31 found one face at
 *       x 88.1, y 67.1, 89.8 by 111.6 px, score 0.929 (run once while this was
 *       written; onnxruntime is not a dependency, so its answer is kept here).
 *       This runtime must find the same box within half a pixel and the score
 *       within 0.005;
 *   (c) the face's size is read at every scale: the portrait pasted into a
 *       640x360 frame with its face box at 45%, 28%, 16%, 8.5% and 7% of the
 *       frame's height, decoded at 320 high as the read decodes; each found
 *       within 10% of its size (15% at 7%, where the finest stride reads a
 *       little small); at 4% it is missed or read under the full shot's line,
 *       wide either way;
 *   (d) no face where there is none: a test card, noise and a flat grey find
 *       none;
 *   (e) the scale lines: each share names the shot a shot list would, and a
 *       face in fewer than half a shot's frames does not count;
 *   (f) the model file: a copy whose SHA-256 is wrong is refused, whether
 *       fetched or named by REELREADER_FACE_MODEL; a good copy is cached and the
 *       next load does not fetch; no network says what to do;
 *   (g) a cut film of five shots made from the portrait at known scales (full,
 *       close-up, medium, no one, medium close-up), watched end to end: each
 *       shot graded what it was made as, the counts and the closest shot in
 *       the summary, the scale in shots.csv and design.json, and `--no-faces`
 *       leaves it out; and the opening (R-119): a face in the first three
 *       seconds, the largest the close-up's at 2.5 s, in design.json's
 *       scale.opening;
 *   (h) many shots in one decode (R-119): ffmpeg 7.1 and later refuse a select
 *       expression more than 100 levels deep ("Cannot allocate memory"), and
 *       the flat sum the read built for 120 shots was 362 deep; the bracketed
 *       one stays under the limit up to 5000 frames, and on a 60 s film cut
 *       into 120 half-second shots it returns, in one ffmpeg run, the first
 *       frame at or after every one of the 360 times, in the order asked;
 *       a film with no face opens with none.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { MODEL, INPUT_H, readOnnx, detectFaces, loadDetector, modelBytes, scaleOf, scaleMargin, shotScaleFrom, shotPicks, scaleSummary, framesAt, scaleRead, openingTimes } from './watchscale.mjs';
import { detectFacesTurned, faceShareOver } from './watchscale.mjs';
import { headTurn } from './watchfaces.mjs';
import { anyOf, exprDepth, EXPR_DEPTH } from './watchffmpeg.mjs';
import { loadProfile } from './watchprofile.mjs';
// The clock beside a timed check (PLAN R-252): the limit is a quiet machine's,
// so a time read on a loaded one is first brought back to quiet (loadclock.mjs).
import { startClock, clockLine } from './loadclock.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORTRAIT = path.join(HERE, 'testdata', 'portrait.jpg');
const ff = findFfmpeg();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rr scale '));

// The face box in the portrait (from (b)): where to put it for a wanted size.
const BOX = { cx: 88.1 + 89.8 / 2, cy: 67.1 + 111.6 / 2, h: 111.6 };
/** ffmpeg filter that pastes the portrait into a 640x360 frame of `bg` with its face box at `share` of the height. */
const pasted = (share, bg = '0x5a6e80', moving = false) => {
  const k = (share * 360) / BOX.h;
  // A moving shot drifts sideways 12 px a second under fresh grain, so the cut finder sees a live picture, not a frozen one.
  return `color=c=${bg}:s=640x360${moving ? ':r=25' : ':d=1'}[b];[0:v]scale=iw*${k.toFixed(4)}:-1[p];[b][p]overlay=x=${(320 - BOX.cx * k).toFixed(1)}${moving ? '+12*t' : ''}:y=${(0.42 * 360 - BOX.cy * k).toFixed(1)}${moving ? ':shortest=1,noise=alls=10:allf=t' : ''}`;
};
/** One frame as RGB at W by H: from `args` (inputs), through the complex graph `graph` when given. */
const rgb = (args, W, H, graph = null) => {
  const vf = graph ? ['-filter_complex', `${graph},scale=${W}:${H}:flags=area`] : ['-vf', `scale=${W}:${H}:flags=area`];
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', ...args, ...vf, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(String(r.stderr));
  return r.stdout;
};

const g = await loadDetector();
// The profile model (watchprofile.mjs, R-186) is loaded here too, as YuNet
// is, so (g) times the read and not a first-run download: on a fresh CI
// machine its 1.6 MB fetch fell inside the read's clock, and (g) read 0.65 s
// a frame on Windows (main's runs before R-186: 0.20 to 0.39).
await loadProfile();

// ─── (a) the .onnx reader ───────────────────────────────────────────────────
{
  const count = {}; for (const n of g.nodes) count[n.op] = (count[n.op] ?? 0) + 1;
  const want = { Conv: 53, Relu: 15, MaxPool: 4, Resize: 2, Add: 2, Transpose: 12, Reshape: 12, Sigmoid: 6 };
  check('(a) the graph reads as its 106 nodes, by operator', Object.entries(want).every(([k, v]) => count[k] === v) && g.nodes.length === 106, JSON.stringify(count));
  check('(a) one input, twelve outputs, the weights as tensors', g.inputs.filter(n => !g.init.has(n)).length === 1 && g.outputs.length === 12
    && g.init.get('420')?.dims.join('x') === '16x3x3x3' && g.init.get('420').data.length === 432, `${g.outputs.length} outputs`);
}

// ─── (b) against onnxruntime ────────────────────────────────────────────────
{
  const px = rgb(['-i', PORTRAIT], 260, 330);
  const f = detectFaces(g, px, 260, 330);
  const ort = { x: 88.15, y: 67.10, w: 89.81, h: 111.64, score: 0.9286 };
  check('(b) one face on the portrait', f.length === 1, `${f.length}`);
  check('(b) the box onnxruntime found, within half a pixel', f.length && ['x', 'y', 'w', 'h'].every(k => near(f[0][k], ort[k], 0.5)),
    f.length ? `x ${f[0].x.toFixed(2)} y ${f[0].y.toFixed(2)} ${f[0].w.toFixed(2)} by ${f[0].h.toFixed(2)}` : '');
  check('(b) and its score within 0.005', f.length && near(f[0].score, ort.score, 0.005), f.length ? f[0].score.toFixed(4) : '');
}

// ─── (c) the face's size at every scale ─────────────────────────────────────
for (const share of [0.45, 0.28, 0.16, 0.085, 0.07]) {
  const W = Math.round((640 / 360) * INPUT_H / 2) * 2;
  const px = rgb(['-i', PORTRAIT], W, INPUT_H, pasted(share));
  const f = detectFaces(g, px, W, INPUT_H);
  const got = f.length ? Math.max(...f.map(x => x.h)) / INPUT_H : null;
  // The smallest faces come out of the finest stride a little small (7% reads 6.2%), so 15% there.
  const tol = share < 0.08 ? 0.15 : 0.1;
  check(`(c) a face at ${(share * 100).toFixed(1)}% of the height reads within ${tol * 100}%`, got != null && Math.abs(got / share - 1) <= tol, got == null ? 'none found' : `${(got * 100).toFixed(1)}%`);
}

{
  // Under about 6% of the height a face is under 20 px at 320 high: missed, or read small. Either way the shot reads wide.
  const W = 568, px = rgb(['-i', PORTRAIT], W, INPUT_H, pasted(0.04));
  const f = detectFaces(g, px, W, INPUT_H), got = f.length ? Math.max(...f.map(x => x.h)) / INPUT_H : null;
  check('(c) a face at 4% reads wide all the same (missed, or under the full shot\'s line)', got == null || scaleOf(got).coarse === 'wide', got == null ? 'none found' : `${(got * 100).toFixed(1)}%`);
}

// ─── (d) no face where there is none ────────────────────────────────────────
for (const [name, src] of [['a test card', 'testsrc2=s=640x360'], ['noise', 'color=c=gray:s=640x360,noise=alls=80:allf=t'], ['flat grey', 'color=c=0x808080:s=640x360']]) {
  const px = rgb(['-f', 'lavfi', '-i', src], 576, INPUT_H);
  const f = detectFaces(g, px, 576, INPUT_H);
  check(`(d) ${name} has no face`, f.length === 0, `${f.length} found`);
}

// ─── (e) the scale lines ────────────────────────────────────────────────────
{
  const named = [[0.7, 'extreme close-up'], [0.45, 'close-up'], [0.3, 'medium close-up'], [0.16, 'medium'], [0.08, 'full'], [0.03, 'long'], [null, 'no face']];
  check('(e) each share names its shot', named.every(([v, n]) => scaleOf(v).name === n), named.map(([v]) => scaleOf(v).name).join(', '));
  check('(e) close, medium and wide group them', scaleOf(0.45).coarse === 'close' && scaleOf(0.3).coarse === 'medium' && scaleOf(0.08).coarse === 'wide');
  check('(e) no face is no size, not a wide shot (R-46)', scaleOf(null).coarse === 'unknown' && scaleOf(0).coarse === 'unknown');
  const box = h => ({ x: 0, y: 0, w: h, h, score: 0.9 });
  check('(e) the largest face, median over the frames with one', near(shotScaleFrom([[box(100), box(30)], [box(110)], [box(90)]], 320).face, 100 / 320, 1e-9));
  check('(e) a face in one frame of three does not count', shotScaleFrom([[box(150)], [], []], 320).name === 'no face');
  check('(e) a face in two frames of three does', shotScaleFrom([[box(150)], [], [box(140)]], 320).name === 'close-up');
  // How sure each size is (PLAN R-81): on a line 0, clear of every line more, whichever line is nearest.
  const mg = (face, faceIn = 1) => scaleMargin({ face, faceIn });
  check('(e) the margin: 0 on a size\'s line, larger away from it, held down by a face in barely half the frames, 1 with no face at all',
    near(mg(0.35), 0, 1e-9) && near(mg(0.36), 0.01 / 0.35, 1e-9) && mg(0.45) > mg(0.36) && near(mg(0.45, 0.55), 0.1, 1e-9) && mg(null, 0) === 1 && near(mg(null, 0.4), 0.2, 1e-9),
    `0.35 ${mg(0.35)}, 0.36 ${mg(0.36).toFixed(3)}, 0.45 ${mg(0.45).toFixed(3)}, 0.45 in 55% ${mg(0.45, 0.55).toFixed(3)}, none ${mg(null, 0)}, in 40% ${mg(null, 0.4).toFixed(3)}`);
  // One a second, spread evenly, at least three (PLAN R-172: three a shot
  // was a three-frame sample of a one-shot clip); one in a short shot; and
  // as far apart as asked (scaleRead spreads a long film).
  check('(e) a pick a second in a shot, at least three, one in a short one, spread as asked',
    shotPicks({ start: 2, length: 4 }).join() === '2.5,3.5,4.5,5.5' && shotPicks({ start: 2, length: 1 }).length === 3
      && shotPicks({ start: 2, length: 0.4 }).length === 1 && shotPicks({ start: 0, length: 20 }).length === 20 && shotPicks({ start: 0, length: 20 }, { every: 4 }).length === 5,
    `${shotPicks({ start: 2, length: 4 }).join()}; 1 s ${shotPicks({ start: 2, length: 1 }).length}; 20 s ${shotPicks({ start: 0, length: 20 }).length}, every 4 s ${shotPicks({ start: 0, length: 20 }, { every: 4 }).length}`);
  const s = scaleSummary([{ n: 1, start: 0, length: 3, scale: 'close-up', coarse: 'close', face: 0.4 }, { n: 2, start: 3, length: 1, scale: 'no face', coarse: 'unknown', face: null }]);
  check('(e) the summary counts, times and names the closest', s.counts.close === 1 && s.counts.wide === 0 && s.counts.unknown === 1 && near(s.timeShare.close, 1, 1e-9) && near(s.unknownShare, 0.25, 1e-9) && s.closest.n === 1 && /1 close shot \(close 100%, medium 0%, wide 0% of the time a face could be sized; 25% of the running time has none\)/.test(s.lines[0]) && /1 shot has no face found, so no size/.test(s.lines[0]), s.lines[0]);
  const none = scaleSummary([{ n: 1, start: 0, length: 3, scale: 'no face', coarse: 'unknown', face: null }]);
  check('(e) a film with no face has no shares, not a film of wide shots', none.timeShare.wide === null && none.unknownShare === 1 && /one shot, no shot sized; 1 shot has no face found/.test(none.lines[0]) && !/NaN|null|undefined|wide \d/.test(none.lines[0]), none.lines[0]);
  const real = scaleSummary([{ n: 1, start: 0, length: 3, scale: 'long', coarse: 'wide', face: 0.03 }]);
  check('(e) a small face found is still a wide shot', real.counts.wide === 1 && real.timeShare.wide === 1 && real.counts.unknown === 0, real.lines[0]);

  // R-47: wide for three quarters of its length, then close.
  const push = shotScaleFrom([[box(25)], [box(26)], [box(26)], [box(27)], [box(28)], [box(30)], [box(140)], [box(150)]], 320);
  check('(e) a shot that moves in is timed at each size and says so', near(push.times.wide, 0.75, 1e-9) && near(push.times.close, 0.25, 1e-9) && push.change?.from === 'full' && push.change.to === 'close-up' && push.name === 'full', JSON.stringify(push));
  const ps = scaleSummary([{ n: 1, start: 0, length: 8, scale: push.name, coarse: push.coarse, face: push.face, scaleTimes: push.times, scaleChange: push.change }]);
  check('(e) and the running time follows', near(ps.timeShare.close, 0.25, 1e-9) && near(ps.timeShare.wide, 0.75, 1e-9) && /shot 1 goes from full to close-up/.test(ps.lines[0]), ps.lines[0]);
  const late = shotScaleFrom([[], [], [], [box(140)], [box(142)], [box(150)]], 320);
  check('(e) the stretch before a face is found is unknown, not close', near(late.times.close, 0.5, 1e-9) && near(late.times.unknown, 0.5, 1e-9) && late.change === null, JSON.stringify(late.times));
  const hover = shotScaleFrom([[box(108)], [box(110)], [box(111)], [box(113)], [box(114)], [box(116)]], 320);
  check('(e) a face that hovers at a line (34% to 36%) is not a move', hover.change === null, `${JSON.stringify(hover.times)} ${hover.name}`);

  // R-188: the same picture as a 2.39:1 file and with its bars baked into 16:9.
  const scope = shotScaleFrom([[box(0.68 * 320)]], 320, 2.39 * 320), boxed = shotScaleFrom([[box(0.68 * 320)]], 320 * 2.39 / (16 / 9), 2.39 * 320);
  check('(e) a face 68% of a 2.39:1 frame is a close-up, as the same film letterboxed reads', scope.name === 'close-up' && boxed.name === scope.name && near(scope.face, 0.68, 1e-9), `${scope.name}, letterboxed ${boxed.name}; by height alone ${scaleOf(0.68).name}`);
  check('(e) the face cut by a scope frame is still an extreme close-up', shotScaleFrom([[box(0.95 * 320)]], 320, 2.39 * 320).name === 'extreme close-up');
  check('(e) 16:9, 4:3, square and 9:16 are measured by their own height, unchanged', [16 / 9, 4 / 3, 1, 9 / 16].every(a => [0.7, 0.45, 0.3, 0.16, 0.08].every(v => shotScaleFrom([[box(v * 320)]], 320, a * 320).name === scaleOf(v).name)));
}

// ─── (f) the model file ─────────────────────────────────────────────────────
{
  const good = await modelBytes();
  const cache = path.join(tmp, 'cache');
  const env = { REELREADER_CACHE: cache };
  let calls = 0;
  const fetcher = async () => { calls++; return { ok: true, status: 200, arrayBuffer: async () => good.buffer.slice(good.byteOffset, good.byteOffset + good.length) }; };
  const b1 = await modelBytes({ env, fetcher });
  const b2 = await modelBytes({ env, fetcher });
  check('(f) a good copy is fetched once, cached, and read from the cache after', calls === 1 && b1.equals(good) && b2.equals(good) && fs.existsSync(path.join(cache, MODEL.file)), `${calls} fetch(es)`);
  const junk = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(1000) });
  let e1 = ''; try { await modelBytes({ env: { REELREADER_CACHE: path.join(tmp, 'c2') }, fetcher: junk }); } catch (e) { e1 = e.message; }
  check('(f) a fetched copy with the wrong SHA-256 is refused and not cached', /SHA-256/.test(e1) && !fs.existsSync(path.join(tmp, 'c2', MODEL.file)), e1);
  fs.writeFileSync(path.join(cache, MODEL.file), 'not the model');
  const b3 = await modelBytes({ env, fetcher });
  check('(f) a damaged cached copy is fetched again', calls === 2 && b3.equals(good), `${calls} fetch(es)`);
  const wrong = path.join(tmp, 'wrong.onnx'); fs.writeFileSync(wrong, 'x');
  let e2 = ''; try { await modelBytes({ env: { REELREADER_FACE_MODEL: wrong } }); } catch (e) { e2 = e.message; }
  check('(f) REELREADER_FACE_MODEL naming another file is refused', /REELREADER_FACE_MODEL/.test(e2), e2);
  const right = path.join(tmp, 'right.onnx'); fs.writeFileSync(right, good);
  check('(f) and naming the model is read, with no fetch', (await modelBytes({ env: { REELREADER_FACE_MODEL: right }, fetcher: async () => { throw new Error('no'); } })).equals(good));
  const offline = async () => { const e = new Error('fetch failed'); e.cause = { code: 'ENOTFOUND' }; throw e; };
  let e3 = ''; try { await modelBytes({ env: { REELREADER_CACHE: path.join(tmp, 'c3') }, fetcher: offline }); } catch (e) { e3 = e.message; }
  check('(f) no network says why and what to do', /ENOTFOUND/.test(e3) && /--no-faces/.test(e3) && /REELREADER_FACE_MODEL/.test(e3), e3);
}

// ─── (g) a cut film, end to end ─────────────────────────────────────────────
{
  const made = [[0.085, 'full', '0x5a6e80'], [0.45, 'close-up', '0x806048'], [0.16, 'medium', '0x406848'], [null, 'no face', null], [0.28, 'medium close-up', '0x704870']];
  const parts = made.map(([share, , bg], i) => {
    const f = path.join(tmp, `s${i}.mp4`);
    const args = share == null
      ? ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=2']
      : ['-loop', '1', '-framerate', '25', '-t', '2', '-i', PORTRAIT, '-filter_complex', `${pasted(share, bg, true)},format=yuv420p`];
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-t', '2', '-r', '25', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', f]);
    if (r.status !== 0) throw new Error(String(r.stderr));
    return f;
  });
  const list = path.join(tmp, 'list.txt');
  fs.writeFileSync(list, parts.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
  const film = path.join(tmp, 'scales.mp4');
  spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', film]);
  const out = path.join(tmp, 'out');
  const clock = startClock();
  const t0 = Date.now();
  const r = await watchVideo(film, { out, rate: 4, frames: 12, quiet: true, liquid: false, report: false });
  const secs = (Date.now() - t0) / 1000;
  const load = clock.stop();
  const sh = r.shots.shots;
  check('(g) five shots found', sh.length === 5, `${sh.length}`);
  check('(g) each shot graded what it was made as', sh.length === 5 && made.every(([, n], i) => sh[i].scale === n), sh.map(s => `${s.scale}${s.face ? ` ${(s.face * 100).toFixed(0)}%` : ''}`).join(', '));
  check('(g) each face share within 10% of what it was made at', sh.length === 5 && made.every(([v], i) => (v == null ? sh[i].face == null : near(sh[i].face / v, 1, 0.1))), sh.map(s => s.face?.toFixed(3) ?? '-').join(', '));
  const line = fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('\n').find(l => l.startsWith('- shot scale')) ?? '';
  check('(g) the summary counts 1 close, 2 medium, 1 wide, leaves the test card out and names shot 2 the closest', /1 close shot, 2 medium shots, 1 wide shot \(close 25%, medium 50%, wide 25% of the time a face could be sized; 20% of the running time has none\)/.test(line) && /1 shot has no face found/.test(line) && /closest shot 2 at 0:02\.0, a close-up/.test(line), line);
  const csv = fs.readFileSync(path.join(out, 'shots.csv'), 'utf8').trim().split('\n');
  check('(g) shots.csv carries the scale and the face height', /,scale,face_height$/.test(csv[0]) && csv[2].includes(',close-up,0.4'), `${csv[0]} | ${csv[2]}`);
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  check('(g) design.json carries the read and each shot\'s scale', dj.scale?.counts?.medium === 2 && dj.shots.shots[4].scale === 'medium close-up');
  const d5 = dj.shots.shots;
  check('(g) …with YuNet\'s score and the margin on every sized shot, no score on the one with no face (R-81)', d5.every((s, i) => (made[i][0] == null ? s.faceScore === null : s.faceScore >= 0.75 && s.faceScore <= 1) && s.scaleMargin >= 0 && s.scaleMargin <= 1) && dj.scale.faces.score >= 0.75,
    d5.map(s => `${s.scale} ${s.faceScore?.toFixed(3) ?? '-'} margin ${s.scaleMargin?.toFixed(2)}`).join(', '));
  const out2 = path.join(tmp, 'out2');
  const t1 = Date.now();
  const r2 = await watchVideo(film, { out: out2, rate: 4, frames: 12, quiet: true, liquid: false, report: false, faces: false });
  const secs2 = (Date.now() - t1) / 1000;
  // Timed inside the read (decode and detection), not as the difference of two
  // whole watches: on CI two watches of this film differ by more than the read costs.
  const nFrames = sh.reduce((a, x) => a + shotPicks(x).length, 0);
  const perFrame = r.scale?.seconds / nFrames;
  check('(g) the read costs about 0.3 s a frame (under 0.6 s, for slower machines; on this machine quiet)', load.scale(perFrame) < 0.6,
    `${r.scale?.seconds?.toFixed(1)} s for ${nFrames} frames, ${clockLine(+perFrame.toFixed(3), ' s a frame', load)}; the whole watch ${secs.toFixed(1)} s, ${secs2.toFixed(1)} s without it`);
  const op = dj.scale?.opening;
  // The opening's three frames and every shot frame inside its first three
  // seconds (R-172), each frame once.
  const openN = 6 + sh.flatMap(x => shotPicks(x)).filter(t => t < 3 && ![0.25, 0.75, 1.25, 1.75, 2.25, 2.75].some(o => Math.abs(o - t) < 1 / 30)).length;
  check('(g) the opening: a face in its first three seconds, the largest the close-up at 2.5 s', op?.hasFace === true && op.frames === openN && op.faceCount === 1 && near(op.maxFaceHeight / 0.45, 1, 0.1), JSON.stringify(op));
  check('(g) --no-faces leaves it out', r2.scale === null && r2.shots.shots[0].scale === undefined && !/shot scale/.test(fs.readFileSync(path.join(out2, 'summary.md'), 'utf8')));
}

// ─── (g2) a push in and a scope frame, end to end (R-47, R-188) ─────────────
{
  // One 8 s shot: the portrait at 8.5% of the height for 6 s, then growing to 45% over a second
  // and held; and the same face at 68% of a 2.39:1 frame, plain and with bars baked in to 16:9.
  const portrait = ['-loop', '1', '-framerate', '25', '-i', PORTRAIT];
  const mk = (name, args) => { const f = path.join(tmp, name); const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-r', '25', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', f]); if (r.status !== 0) throw new Error(String(r.stderr)); return f; };
  const grow = 'if(lt(t,6),0.085,min(0.45,0.085+0.365*(t-6)))';
  const k = `360*(${grow})/111.6`;
  const push = mk('push.mp4', [...portrait, '-t', '8', '-filter_complex', `[0:v]fps=25,scale=w='2*trunc(260*${k}/2)':h='2*trunc(330*${k}/2)':eval=frame[p];color=c=0x5a6e80:s=640x360:r=25:d=8[b];[b][p]overlay=x=(W-w)/2:y=(H-h)/2:shortest=1`]);
  const one = async (f, length) => { const shots = { shots: [{ n: 1, start: 0, length }] }; const r = await scaleRead({ shots, ff, seek: ['-i', f], from: 0, detector: g }); return { ...r, s: shots.shots[0] }; };
  const p = await one(push, 8);
  check('(g2) a made push in from 8.5% to 45%: mostly wide, some close, and named as a change', p.timeShare.wide >= 0.6 && p.timeShare.close > 0 && p.timeShare.close <= 0.25 && p.s.scaleChange?.from === 'full' && p.s.scale === 'full', p.lines[0]);
  const fw = 860, fh = 360, sk = (0.68 * fh) / BOX.h;
  const scopeF = `[0:v]scale=iw*${sk.toFixed(4)}:-1[p];color=c=0x806048:s=${fw}x${fh}:r=25:d=2[b];[b][p]overlay=x=${(fw / 2 - BOX.cx * sk).toFixed(1)}:y=${(fh / 2 - BOX.cy * sk).toFixed(1)}:shortest=1`;
  const plain = await one(mk('scope.mp4', [...portrait, '-t', '2', '-filter_complex', scopeF]), 2);
  const bars = await one(mk('bars.mp4', [...portrait, '-t', '2', '-filter_complex', `${scopeF},pad=${fw}:484:0:62`]), 2);
  // The same scope film stored squeezed (an anamorphic file), so only its pixel shape says it is wide.
  const squeezed = await one(mk('squeezed.mp4', [...portrait, '-t', '2', '-filter_complex', `${scopeF},scale=640:360,setsar=43/32`]), 2);
  check('(g2) a scope close-up reads close-up, with bars or without or stored squeezed', [plain, bars, squeezed].every(x => x.s.scale === 'close-up') && scaleOf(plain.s.face).name === 'extreme close-up' && /the frame is 2\.39:1/.test(plain.lines[0]) && !/the frame is/.test(bars.lines[0]),
    `${plain.s.scale} ${plain.s.face?.toFixed(2)}, bars ${bars.s.scale} ${bars.s.face?.toFixed(2)}, squeezed ${squeezed.s.scale} ${squeezed.s.face?.toFixed(2)}; by height alone ${scaleOf(plain.s.face).name}`);
}

// ─── (h) many shots, one decode ─────────────────────────────────────────────
{
  const term = t => `gte(t,${t})*(lt(prev_t,${t})+isnan(prev_t))`;
  const times120 = Array.from({ length: 120 }, (_, i) => ({ start: i * 0.5, length: 0.5 })).flatMap(shotPicks);
  const flat = times120.map(t => term(t.toFixed(3))).join('+');
  const nested = anyOf(times120.map(t => term(t.toFixed(3))));
  check('(h) the flat sum for 120 shots is past ffmpeg\'s depth limit, the bracketed one under it', exprDepth(flat) > EXPR_DEPTH && exprDepth(nested) <= EXPR_DEPTH, `flat ${exprDepth(flat)}, bracketed ${exprDepth(nested)}, limit ${EXPR_DEPTH}`);
  const depths = [1, 2, 16, 17, 98, 99, 300, 1000, 5000].map(n => exprDepth(anyOf(Array.from({ length: n }, (_, i) => term(i)))));
  check('(h) bracketed sums stay under the limit up to 5000 frames', depths.every(d => d <= EXPR_DEPTH), depths.join(', '));
  check('(h) the flat chain fails where the user saw it: 98 frames parse, 99 do not', exprDepth(Array.from({ length: 98 }, (_, i) => term(i)).join('+')) <= EXPR_DEPTH && exprDepth(Array.from({ length: 99 }, (_, i) => term(i)).join('+')) > EXPR_DEPTH);
  check('(h) a small sum is left flat', anyOf(['a', 'b', 'c']) === 'a+b+c' && anyOf(Array.from({ length: 17 }, (_, i) => `x${i}`)).startsWith('(x0+'));
  const film = path.join(tmp, 'long.mp4');
  const mk = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=60', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', film]);
  if (mk.status !== 0) throw new Error(String(mk.stderr));
  // Asked out of order and with repeats, as the opening's times are appended after the shots'.
  const asked = [...times120, 0.5, 1.5, 2.5, 59.9];
  const fr = await framesAt({ ff, seek: ['-i', film], from: 0, times: asked });
  const want = asked.map(t => Math.ceil(t * 30 - 1e-3) / 30);
  const bad = fr.map((f, i) => (f && Math.abs(f.t - want[i]) < 1e-3 ? -1 : i)).filter(i => i >= 0);
  check('(h) 120 shots: every time gets the first frame at or after it, in the order asked', fr.length === asked.length && !bad.length && fr[0].H === INPUT_H,
    bad.length ? `${bad.length} off, first at ${asked[bad[0]]}: got ${fr[bad[0]]?.t}` : `${fr.length} frames at ${fr[0].W}x${fr[0].H}`);
  check('(h) the opening reads every half second from 0.25 s, before the end only', openingTimes(10, 60).join() === '10.25,10.75,11.25,11.75,12.25,12.75' && openingTimes(0, 1).join() === '0.25,0.75');
  const shots = { shots: Array.from({ length: 120 }, (_, i) => ({ n: i + 1, start: i * 0.5, length: 0.5 })) };
  const r = await scaleRead({ shots, ff, seek: ['-i', film], from: 0, detector: g });
  check('(h) the whole read runs on 120 shots, and a film with no face opens with none', !r.error && r.graded === 120 && r.opening?.hasFace === false && r.opening.frames === 6 + shots.shots.flatMap(x => shotPicks(x)).filter(t => t < 3 && ![0.25, 0.75, 1.25, 1.75, 2.25, 2.75].some(o => Math.abs(o - t) < 1 / 30)).length && r.opening.maxFaceHeight === null, JSON.stringify(r.opening));
}

// ─── (i) faces lying sideways (PLAN R-428) ──────────────────────────────────
{
  const rawRgb = (args, vf) => {
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', ...args, '-vf', vf, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(String(r.stderr));
    return r.stdout;
  };
  const countRuns = () => { let n = 0; return { g: { ...g, get inputs() { n++; return g.inputs; } }, get: () => n }; };
  const W = 568, H = INPUT_H;
  const pad169 = 'scale=568:320:force_original_aspect_ratio=decrease,pad=568:320:(ow-iw)/2:(oh-ih)/2';
  const upPx = rawRgb(['-i', PORTRAIT], pad169);
  const ccwPx = rawRgb(['-i', PORTRAIT], `transpose=2,${pad169}`);
  const cwPx = rawRgb(['-i', PORTRAIT], `transpose=1,${pad169}`);
  // Reference upright detection at the exact same scale (320x406) and pad offset (y = 81).
  const [ref] = detectFaces(g, rawRgb(['-i', PORTRAIT], 'scale=320:406,pad=320:568:0:81'), 320, 568);
  const refCCW = { x: ref.y, y: H - ref.x - ref.w, w: ref.h, h: ref.w, kps: ref.kps.map(([kx, ky]) => [ky, H - kx]) };
  const refCW = { x: W - ref.y - ref.h, y: ref.x, w: ref.h, h: ref.w, kps: ref.kps.map(([kx, ky]) => [W - ky, kx]) };
  const matchBoxKps = (got, want) => ['x', 'y', 'w', 'h'].every(k => near(got[k], want[k], 0.5))
    && got.kps.every(([x, y], i) => near(x, want.kps[i][0], 0.5) && near(y, want.kps[i][1], 0.5));

  // Upright frame: detectFacesTurned returns the exact same box and score without rotating.
  const upDet = detectFaces(g, upPx, W, H);
  const upWrap = countRuns();
  const upTurn = detectFacesTurned(upWrap.g, upPx, W, H);
  check('(i) upright portrait returns the exact same box and score with no rotated pass',
    upWrap.get() === 1 && upTurn.length === 1 && upTurn[0].faceH === undefined
      && ['x', 'y', 'w', 'h', 'score'].every(k => upTurn[0][k] === upDet[0][k])
      && upTurn[0].kps.every(([x, y], i) => x === upDet[0].kps[i][0] && y === upDet[0].kps[i][1]),
    `${upWrap.get()} run(s), score ${upTurn[0]?.score.toFixed(4)}`);

  // 90° CCW frame: detectFaces stays upright-only ([]), while detectFacesTurned finds and un-rotates it.
  check('(i) detectFaces stays upright-only on 90° CCW portrait', detectFaces(g, ccwPx, W, H).length === 0);
  const ccwWrap = countRuns();
  const ccwTurn = detectFacesTurned(ccwWrap.g, ccwPx, W, H);
  check('(i) 90° CCW portrait is found (score >= 0.90) with box and landmarks mapped back upright',
    ccwWrap.get() === 3 && ccwTurn.length === 1 && ccwTurn[0].score >= 0.9
      && near(ccwTurn[0].faceH, ccwTurn[0].w, 1e-9) && ccwTurn[0].faceH > ccwTurn[0].h
      && matchBoxKps(ccwTurn[0], refCCW) && headTurn(ccwTurn[0].kps)?.toward === true,
    ccwTurn.length ? `${ccwWrap.get()} runs, score ${ccwTurn[0].score.toFixed(4)}, box ${ccwTurn[0].x.toFixed(2)},${ccwTurn[0].y.toFixed(2)} ${ccwTurn[0].w.toFixed(2)}x${ccwTurn[0].h.toFixed(2)}, faceH ${ccwTurn[0].faceH.toFixed(2)}` : 'none found');

  // 90° CW frame: found cleanly at default minScore, and exercises the CCW-rotation branch when upright misses.
  const cwDef = detectFacesTurned(g, cwPx, W, H);
  const cwHighWrap = countRuns();
  const cwHigh = detectFacesTurned(cwHighWrap.g, cwPx, W, H, { minScore: 0.85 });
  check('(i) 90° CW portrait is found cleanly and un-rotates from the CCW pass when upright misses',
    cwDef.length === 1 && cwHighWrap.get() === 3 && cwHigh.length === 1 && cwHigh[0].score >= 0.9
      && near(cwHigh[0].faceH, cwHigh[0].w, 1e-9) && matchBoxKps(cwHigh[0], refCW) && headTurn(cwHigh[0].kps)?.toward === true,
    `default ${cwDef.length} (${cwDef[0]?.score.toFixed(4)}), high ${cwHigh.length} (${cwHigh[0]?.score.toFixed(4)}, ${cwHighWrap.get()} runs)`);

  // End-to-end scaleRead and faceShareOver on a 1 s lossless 90° CCW portrait clip (lossy H.264 nudges upright just above 0.75).
  const ccwClip = path.join(tmp, 'ccw-portrait.mkv');
  const mkCcw = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-framerate', '25', '-t', '1', '-i', PORTRAIT, '-vf', `transpose=2,${pad169}`, '-c:v', 'png', ccwClip]);
  if (mkCcw.status !== 0) throw new Error(String(mkCcw.stderr));
  const shotsCcw = { shots: [{ n: 1, start: 0, length: 1 }] };
  const srCcw = await scaleRead({ shots: shotsCcw, ff, seek: ['-i', ccwClip], from: 0, detector: g });
  const fsCcw = await faceShareOver({ ff, seek: ['-i', ccwClip], from: 0, span: 1, n: 2, detector: g });
  const boxCcw = srCcw.boxes?.[0];
  check('(i) scaleRead sizes a 90° CCW shot by faceH, keeps safe-zone boxes upright, and faceShareOver finds it',
    shotsCcw.shots[0].scale === 'close-up' && near(shotsCcw.shots[0].face, ccwTurn[0].faceH / H, 0.02)
      && srCcw.opening?.hasFace === true && near(srCcw.opening?.maxFaceHeight, ccwTurn[0].faceH / H, 0.02)
      && srCcw.opening?.towardCamera === 1
      && boxCcw != null && near(boxCcw.w, ccwTurn[0].w / W, 0.02) && near(boxCcw.h, ccwTurn[0].h / H, 0.02)
      && fsCcw?.share === 1,
    `scale ${shotsCcw.shots[0].scale}, face ${shotsCcw.shots[0].face?.toFixed(3)}, open ${srCcw.opening?.maxFaceHeight?.toFixed(3)}, box ${boxCcw?.w.toFixed(3)}x${boxCcw?.h.toFixed(3)}, share ${fsCcw?.share}`);

  // No faces added on test card, noise, flat grey, or the three liquid test-set clips.
  for (const [name, src] of [['a test card', 'testsrc2=s=640x360'], ['noise', 'color=c=gray:s=640x360,noise=alls=80:allf=t'], ['flat grey', 'color=c=0x808080:s=640x360']]) {
    const f = detectFacesTurned(g, rgb(['-f', 'lavfi', '-i', src], 576, H), 576, H);
    check(`(i) turned passes add no face on ${name}`, f.length === 0, `${f.length} found`);
  }
  const testset = path.join(HERE, '..', 'skills', 'reelreader', 'testset');
  for (const clip of ['good-take.mp4', 'turned-take.mp4', 'frozen-take.mp4']) {
    const fr = (await framesAt({ ff, seek: ['-i', path.join(testset, clip)], from: 0, times: [1, 3, 5] })).filter(Boolean);
    const hits = fr.reduce((s, f) => s + detectFacesTurned(g, f.px, f.W, f.H).length, 0);
    check(`(i) turned passes add no face on ${clip}`, fr.length === 3 && hits === 0, `${hits} found across ${fr.length} frames`);
  }
}

if (!process.env.KEEP) fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
