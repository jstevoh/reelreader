/**
 * Known answers for the frame-cadence read (scripts/watchcadence.mjs, R-166).
 *
 *   (a) on frames made here, no codec (64×36 grey, a drifting pattern and a
 *       moving blob, 60 a second): under 8 frames is null; a steady film has
 *       no hitch; one frame shown twice and the content then catching up is
 *       one stutter, at its time; one frame never shown is one skip; a bright
 *       patch that appears in one frame and stays (a dye splat, a beat flash)
 *       is no skip, though its step is three times the others; a cut from a
 *       fast look to a slow one is no repeat; a still picture has nothing
 *       judged; uneven timestamps are counted, and a 50 ms hole in them is a
 *       gap of 3 frames.
 *       One frame missing from the file and its clock, the motion kept to
 *       time, is one gap and no skip (R-195), and a skip on top of a gap is
 *       still found; a long first interval is the recorder starting, except
 *       in a span that begins part way in (R-196).
 *   (b) end to end on 6 s clips at 60 fps made here and encoded with x264
 *       (and VP9 where the ffmpeg has libvpx-vp9), each with its known hitch:
 *         smooth     none;
 *         dup        frame 120 shows 119 again, then 121: one stutter at
 *                    2.00 s;
 *         drop       content frame 200 never shown: one skip at 3.33 s;
 *         stutter2   frame 150 held, then two frames' jump: one stutter at
 *                    2.50 s of at least 30 ms;
 *         half       a 30 fps picture in a 60 fps file: the pattern (about
 *                    2 frames a picture, 30 pictures a second), no hitch;
 *         half+hold  the same with one picture held three frames: one repeat
 *                    at about 3.02 s;
 *         gap        frames after 4 s moved 50 ms on in a variable-rate
 *                    file: one gap of 3 frames at about 3.98 s;
 *         slow       the smooth film at 0.15 the speed, where x264 updates
 *                    the picture in uneven pieces: nothing judged, no hitch
 *                    (the line says the picture barely moves);
 *         slowhold   the slow film held for 12 frames: one hold of 200 ms;
 *                    held for 6, or easing to rest and off again: none;
 *         vp9 dup    the dup clip through libvpx: one stutter at 2.00 s.
 *   (c) watchVideo on the dup clip: design.json carries `cadence` with the
 *       stutter, and summary.md its "frame cadence" line; --no-cadence
 *       (cadence: false) leaves both out.
 *   (d) weights: `cadence.skipRatio` at 5 through useWeights hides the drop
 *       clip's skip, and the default finds it again.
 *   (e) the batch bounds from an emailed review of 0.3.9: maxSec 3 on the
 *       6 s drop clip reads about 180 frames, says it was cut there and so
 *       never reaches the skip at 3.33 s; maxSec 10 reads it whole and finds
 *       it; `-threads 2 -filter_threads 2` before the input (threadArgs)
 *       changes nothing read. Through watchVideo, cadenceMaxSec 3 and
 *       ffmpegThreads 2 still find the dup clip's stutter at 2.00 s, and
 *       structure: false (and a --general --metrics-only run, unless
 *       structure: true) leaves the structure read out, saying why.
 *   (g) the frame times are asked for without showinfo's sums (R-422): the
 *       same times, key frames and pictures, and no read has them worked out
 *       on full-size frames.
 *   (h) the Mac's video chip (R-423) is asked for on 4K 10-bit HEVC and on
 *       nothing else: not H.264, AV1, 8 bits, a smaller or a lighter film, another system
 *       or an ffmpeg without it. On a Mac, a made film of that kind decodes
 *       to the same pictures and times with it as without.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cadenceFromFrames, cadenceRead, cadenceLines, cadenceWeights, CW, CH } from './watchcadence.mjs';
import { useWeights } from './watchweights.mjs';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { threadArgs, chipArgs, TIMES } from './watchffmpeg.mjs';
import { hitsDecode, hitsAcc, hitsFrame, HITS_W } from './watchhits.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const show = c => (c ? `${c.hitchCount} hitches [${c.hitches.map(h => `${h.kind} ${h.t}s ${h.ms}ms`).join(', ')}], judged ${c.movingShare}${c.pattern ? `, pattern ${c.pattern.framesPerPicture}/${c.pattern.picturesPerSec}` : ''}` : 'null');
const one = (c, kind, t, tol = 0.02) => c && c.hitchCount === 1 && c.hitches[0].kind === kind && Math.abs(c.hitches[0].t - t) <= tol;

// ─── (a) made frames ────────────────────────────────────────────────────────
const FPS = 60;
// The content at time t (in content frames): a drifting pattern and a blob.
function small(ci, speed = 1, extra = null) {
  const f = new Uint8Array(CW * CH), t = ci / FPS;
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    let v = 0.5 + 0.25 * Math.sin((x + speed * 12 * t) / 4.6) + 0.2 * Math.sin((y * 0.7 + x * 0.3 - speed * 8 * t) / 6.2);
    const bx = 32 + 20 * Math.sin(t * speed * 0.9), by = 18 + 10 * Math.cos(t * speed * 1.3);
    v += 0.4 * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / 32);
    if (extra) v = extra(x, y, v);
    f[y * CW + x] = Math.max(0, Math.min(255, Math.round(v * 200)));
  }
  return f;
}
const N = 360, seq = [...Array(N).keys()];
const times = seq.map(k => k / FPS);
const read = (idx, o = {}) => cadenceFromFrames({ times: o.times ?? times, frames: idx.map(i => (o.frame ?? small)(i)) });

check('(a) under 8 frames is null', cadenceFromFrames({ times: times.slice(0, 7), frames: seq.slice(0, 7).map(i => small(i)) }) === null);
let c = read(seq);
check('(a) a steady film has no hitch, all judged', c.hitchCount === 0 && c.movingShare > 0.95 && c.smooth, show(c));
c = read(seq.map(i => (i === 120 ? 119 : i)));
check('(a) a frame shown twice then a catch-up is one stutter at 2.00 s', one(c, 'stutter', 2.0), show(c));
c = read(seq.map(i => (i >= 200 ? i + 1 : i)));
check('(a) a frame never shown is one skip at 3.33 s', one(c, 'skip', 3.333), show(c));
const patch = (x, y, v) => (x > 40 && x < 56 && y > 6 && y < 20 ? v + 0.35 : v);
c = read(seq, { frame: i => small(i, 1, i >= 180 ? patch : null) });
check('(a) a patch that appears and stays (a splat, a flash) is no skip', c.hitchCount === 0, show(c));
c = read(seq, { frame: i => (i < 180 ? small(i, 1) : small(i, 0.05)) });
check('(a) a cut from a fast look to a slow one is no repeat', c.repeats === 0 && c.stutters === 0, show(c));
c = read(seq, { frame: () => small(0) });
check('(a) a still picture has nothing judged and no hitch', c.hitchCount === 0 && c.movingShare === 0, show(c));
const jt = times.map((t, k) => t + (k % 2 ? 0.006 : 0));
c = read(seq, { times: jt });
check('(a) intervals 10.7 and 22.7 ms in turn are uneven', c.unevenIntervals > 300 && c.intervalCV > 0.3 && !c.smooth, `CV ${c.intervalCV}, uneven ${c.unevenIntervals}`);
const gt = times.map(t => (t >= 4 ? t + 0.05 : t));
c = read(seq, { times: gt });
check('(a) a 50 ms hole in the timestamps is one gap of 3 frames at 3.98 s', one(c, 'gap', 3.983) && c.hitches[0].frames === 3 && Math.abs(c.hitches[0].ms - 50) < 1, show(c));

// R-195: a refresh the renderer missed: one frame is not in the file, the clock
// says so, and the next frame carries two frames' motion. Read before as a gap
// at 3.000 s and a skip at 3.033 s.
const lost = seq.filter(i => i !== 181);
c = cadenceFromFrames({ times: lost.map(i => i / FPS), frames: lost.map(i => small(i)) });
check('(a) one frame missing from the clock, its motion kept to time, is one gap and no skip', one(c, 'gap', 3.0) && c.skips === 0, show(c));
c = cadenceFromFrames({ times: lost.map(i => i / FPS), frames: lost.map(i => small(i > 181 ? i + 2 : i)) });
check('(a) the same hole with the content two frames further on still has its skip, of those two frames', c.gaps === 1 && c.skips === 1 && Math.abs(c.hitches.find(h => h.kind === 'skip').ms - 33) < 8, show(c));
// R-196: the recorder's start. The first interval of a file, not of a span.
const late = times.map((t, k) => (k ? t + 0.05 : t));
c = read(seq, { times: late });
check('(a) a long first interval is the recorder starting, said and not counted', c.hitchCount === 0 && c.gaps === 0 && Math.abs(c.startGapMs - 50) < 1 && /recorder starting, not counted/.test(cadenceLines(c)[0]), `${c.startGapMs}; ${show(c)}`);
c = cadenceFromFrames({ times: late, frames: seq.map(i => small(i)), from: 10 });
check('(a) the same in a span that starts 10 s in is a gap', one(c, 'gap', 10) && c.startGapMs === null, show(c));
c = read(seq, { times: times.map((t, k) => (k > 1 ? t + 0.05 : t)) });
check('(a) a long second interval is a gap', one(c, 'gap', 0.017) && c.startGapMs === null, show(c));

// ─── (b) made clips through codecs ──────────────────────────────────────────
const ff = findFfmpeg();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-cadence-'));
const W = 320, H = 180;
function big(ci, speed) {
  const b = Buffer.alloc(W * H * 3), t = ci / FPS;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0.5 + 0.25 * Math.sin((x + speed * 60 * t) / 23) + 0.2 * Math.sin((y * 0.7 + x * 0.3 - speed * 40 * t) / 31);
    const bx = 160 + 100 * Math.sin(t * speed * 0.9), by = 90 + 50 * Math.cos(t * speed * 1.3);
    v += 0.4 * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / 800);
    const g = Math.max(0, Math.min(255, Math.round(v * 200))), i = (y * W + x) * 3;
    b[i] = g; b[i + 1] = (g * 0.7) | 0; b[i + 2] = 255 - g;
  }
  return b;
}
const X264 = ['-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p'];
function make(name, idx, { speed = 1, codec = X264, vf = null } = {}) {
  const file = path.join(dir, name);
  const raw = Buffer.concat(idx.map(i => big(i, speed)));
  const r = spawnSync(ff, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    ...(vf ? ['-vf', vf, '-fps_mode', 'passthrough'] : []), ...codec, file], { input: raw, maxBuffer: 1 << 30 });
  if (r.status) throw new Error(`could not make ${name}: ${r.stderr}`);
  return file;
}
const readFile = f => cadenceRead({ ff, seek: ['-i', f] });
const dupIdx = seq.map(i => (i === 120 ? 119 : i));
const dropIdx = seq.map(i => (i >= 200 ? i + 1 : i));
const half = seq.map(i => (i >> 1) << 1);
const halfHold = half.map((v, i) => (i === 182 ? 180 : v));

c = await readFile(make('smooth.mp4', seq));
check('(b) smooth: no hitch', c.hitchCount === 0 && c.fps === 60, show(c));
const dupFile = make('dup.mp4', dupIdx);
c = await readFile(dupFile);
check('(b) dup: one stutter at 2.00 s', one(c, 'stutter', 2.0), show(c));
const dropFile = make('drop.mp4', dropIdx);
c = await readFile(dropFile);
check('(b) drop: one skip at 3.33 s', one(c, 'skip', 3.333), show(c));
c = await readFile(make('stutter2.mp4', seq.map(i => (i === 150 ? 149 : i >= 151 ? i + 1 : i))));
check('(b) stutter2: one stutter at 2.50 s of at least 30 ms', one(c, 'stutter', 2.5) && c.hitches[0].ms >= 30, show(c));
c = await readFile(make('half.mp4', half));
check('(b) half: the 30-in-60 pattern, no hitch', c.hitchCount === 0 && c.pattern && Math.abs(c.pattern.framesPerPicture - 2) < 0.1 && Math.abs(c.pattern.picturesPerSec - 30) < 1.5, show(c));
c = await readFile(make('halfhold.mp4', halfHold));
check('(b) half+hold: one repeat at about 3.02 s', one(c, 'repeat', 3.017), show(c));
c = await readFile(make('gap.mkv', seq, { vf: "setpts='if(gte(N,240),PTS+3/60/TB,PTS)'" }));
check('(b) gap: one gap of 3 frames at about 3.98 s', one(c, 'gap', 3.983) && c.hitches[0].frames === 3, show(c));
c = await readFile(make('slow.mp4', seq, { speed: 0.15 }));
check('(b) slow: nothing judged, no hitch, and the line says why', c.hitchCount === 0 && c.movingShare < 0.2 && /barely moves/.test(cadenceLines(c)[0]), `${show(c)}; ${cadenceLines(c)[0]}`);
// R-167 (b): a slow picture that stops for a fifth of a second and goes on.
// Nothing was read here before; 12 frames is found, 6 is under what the codec's
// own unevenness allows, and a picture that eases to rest and off again is not
// a hold.
c = await readFile(make('slowhold.mp4', seq.map(i => (i >= 180 && i < 192 ? 180 : i)), { speed: 0.15 }));
check('(b) slow, held 12 frames: one hold at 3.0 s of about 200 ms', one(c, 'hold', 3.0, 0.04) && Math.abs(c.hitches[0].ms - 200) <= 35 && c.holds === 1, show(c));
c = await readFile(make('slowhold6.mp4', seq.map(i => (i >= 180 && i < 186 ? 180 : i)), { speed: 0.15 }));
check('(b) slow, held 6 frames: under the read, nothing claimed', c.hitchCount === 0, show(c));
c = await readFile(make('slowrest.mp4', seq.map(i => { const t = i / FPS; return 60 * (t - Math.sin(Math.PI * t) / Math.PI); }), { speed: 0.15 }));
check('(b) slow, easing to rest and off again every 2 s: a rhythm, no hold', c.holds === 0, show(c));
const enc = spawnSync(ff, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '';
if (/libvpx-vp9/.test(enc)) {
  c = await readFile(make('dup.webm', dupIdx, { codec: ['-c:v', 'libvpx-vp9', '-b:v', '4M', '-g', '120'] }));
  check('(b) vp9 dup: one stutter at 2.00 s', one(c, 'stutter', 2.0), show(c));
} else console.log('skip (b) vp9 dup: this ffmpeg has no libvpx-vp9');

// ─── (c) through watchVideo ─────────────────────────────────────────────────
const out = path.join(dir, 'out');
await watchVideo(dupFile, { out, quiet: true, report: false, faces: false, text: false });
const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
const md = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
check('(c) design.json carries the cadence read with the stutter', one(dj.cadence, 'stutter', 2.0), show(dj.cadence));
check('(c) summary.md has the "frame cadence" line', /- frame cadence: 60 fps, 360 frames: 1 hitch/.test(md), (md.match(/- frame cadence.*/) ?? ['none'])[0]);
const out2 = path.join(dir, 'out2');
await watchVideo(dupFile, { out: out2, quiet: true, report: false, faces: false, text: false, cadence: false });
const dj2 = JSON.parse(fs.readFileSync(path.join(out2, 'design.json'), 'utf8'));
check('(c) cadence: false leaves it out', dj2.cadence == null && !/frame cadence/.test(fs.readFileSync(path.join(out2, 'summary.md'), 'utf8')));

// ─── (d) weights ────────────────────────────────────────────────────────────
useWeights({ cadence: { skipRatio: 5 } });
c = await cadenceRead({ ff, seek: ['-i', dropFile] }, cadenceWeights());
check('(d) cadence.skipRatio 5 hides the drop', c.hitchCount === 0, show(c));
useWeights(null);
c = await cadenceRead({ ff, seek: ['-i', dropFile] }, cadenceWeights());
check('(d) the default finds it again', one(c, 'skip', 3.333), show(c));

// ─── (e) --cadence-max-sec and --ffmpeg-threads; --no-structure ─────────────
c = await cadenceRead({ ff, seek: ['-i', dropFile], maxSec: 3, span: 6 });
check('(e) maxSec 3 on 6 s: about 180 frames, cut there and saying so, the skip at 3.33 s not reached', c.frames >= 175 && c.frames <= 182 && c.truncated === true && c.maxSec === 3 && c.hitchCount === 0, `${c.frames} frames, truncated ${c.truncated}, maxSec ${c.maxSec}; ${show(c)}`);
c = await cadenceRead({ ff, seek: ['-i', dropFile], maxSec: 10, span: 6 });
check('(e) maxSec 10 on 6 s: read whole, not cut, the skip found', c.truncated === false && c.maxSec == null && one(c, 'skip', 3.333), `${c.frames} frames, truncated ${c.truncated}; ${show(c)}`);
c = await cadenceRead({ ff, seek: [...threadArgs(2), '-i', dropFile] });
check('(e) two ffmpeg threads: the same skip', threadArgs(2).join(' ') === '-threads 2 -filter_threads 2' && threadArgs(0).length === 0 && one(c, 'skip', 3.333), show(c));
const out3 = path.join(dir, 'out3');
await watchVideo(dupFile, { out: out3, quiet: true, report: false, faces: false, text: false, cadenceMaxSec: 3, ffmpegThreads: 2, structure: false });
const dj3 = JSON.parse(fs.readFileSync(path.join(out3, 'design.json'), 'utf8'));
const md3 = fs.readFileSync(path.join(out3, 'summary.md'), 'utf8');
check('(e) watchVideo with cadenceMaxSec 3 and ffmpegThreads 2: the stutter at 2.00 s, about 180 frames, cut at 3 s', one(dj3.cadence, 'stutter', 2.0) && dj3.cadence.frames <= 182 && dj3.cadence.maxSec === 3, `${dj3.cadence?.frames} frames; ${show(dj3.cadence)}`);
check('(e) structure: false: design.json says it was skipped, summary.md says why', !!dj3.structure?.skipped && dj3.structure.stills === 0 && /Structure and light[\s\S]*not read: skipped/.test(md3), JSON.stringify(dj3.structure?.skipped ?? null));
const out4 = path.join(dir, 'out4'), out5 = path.join(dir, 'out5');
await watchVideo(dupFile, { out: out4, quiet: true, faces: false, text: false, cadence: false, metricsOnly: true, liquid: false });
await watchVideo(dupFile, { out: out5, quiet: true, faces: false, text: false, cadence: false, metricsOnly: true, liquid: false, structure: true });
const dj4 = JSON.parse(fs.readFileSync(path.join(out4, 'design.json'), 'utf8')), dj5 = JSON.parse(fs.readFileSync(path.join(out5, 'design.json'), 'utf8'));
check('(e) --general --metrics-only skips the structure read; --structure reads it again', !!dj4.structure?.skipped && dj5.structure && !dj5.structure.skipped, `${JSON.stringify(dj4.structure?.skipped ?? null)} / ${JSON.stringify(dj5.structure?.skipped ?? null)}`);

// ─── (f) uneven frame-rate conversions (R-393) ──────────────────────────────
// A constant-speed panning texture (distinct from the oscillating blob above,
// whose speed varies with sin t) at 60 fps, then cut down by dropping frames.
function panRgb(t) {
  const b = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 0.5 + 0.3 * Math.sin((x + 80 * t) / 18) + 0.15 * Math.cos((y + 40 * t) / 24);
    const g = Math.max(0, Math.min(255, Math.round(v * 200))), i = (y * W + x) * 3;
    b[i] = g; b[i + 1] = (g * 0.7) | 0; b[i + 2] = 255 - g;
  }
  return b;
}
function makeAt(name, fps, secs, fn, vf = null) {
  const file = path.join(dir, name);
  const raw = Buffer.concat(Array.from({ length: Math.round(fps * secs) }, (_, i) => fn(i / fps, i)));
  const r = spawnSync(ff, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-',
    ...(vf ? ['-vf', vf] : []), ...X264, file], { input: raw, maxBuffer: 1 << 30 });
  if (r.status) throw new Error(`could not make ${name}: ${r.stderr}`);
  return file;
}
const showConv = x => (x ? `stepRatio ${x.stepRatio}, conv ${x.conversion ? `${x.conversion.sourceFps}->${x.fps} [${x.conversion.steps.join(' ')}] p=${x.conversion.period} r=${x.conversion.ratio} ag=${x.conversion.agreement}` : 'none'}, hitches ${x.hitchCount}, smooth ${x.smooth}` : 'null');

// On frames made directly: 60->24, 60->25, 60->30, native 24, still, jumps.
const n24 = 144, t24 = Array.from({ length: n24 }, (_, k) => k / 24);
const n25 = 150, t25 = Array.from({ length: n25 }, (_, k) => k / 25);
const n30 = 180, t30 = Array.from({ length: n30 }, (_, k) => k / 30);
const f60 = i => small(i);
c = cadenceFromFrames({ times: t24, frames: t24.map((_, k) => f60(Math.floor(k * 2.5))) });
check('(f) frames 60->24: ratio >= 1.4, named as 2 3 from 60 fps, no hitch, not smooth', c.stepRatio >= 1.4 && c.conversion?.period === 2 && c.conversion?.steps.join(' ') === '2 3' && Math.abs((c.conversion?.sourceFps ?? 0) - 60) < 1 && c.hitchCount === 0 && !c.smooth, showConv(c));
c = cadenceFromFrames({ times: t25, frames: t25.map((_, k) => f60(Math.floor(k * 2.4))) });
check('(f) frames 60->25: ratio >= 1.4, named as 2 2 3 2 3 from 60 fps, no hitch, not smooth', c.stepRatio >= 1.4 && c.conversion?.period === 5 && c.conversion?.steps.join(' ') === '2 2 3 2 3' && Math.abs((c.conversion?.sourceFps ?? 0) - 60) < 1 && c.hitchCount === 0 && !c.smooth, showConv(c));
c = cadenceFromFrames({ times: t30, frames: t30.map((_, k) => f60(k * 2)) });
check('(f) frames 60->30: ratio < 1.1, not named', c.stepRatio < 1.1 && c.conversion === null, showConv(c));
c = cadenceFromFrames({ times: t24, frames: t24.map(t => small(t * FPS)) });
check('(f) frames native 24: ratio < 1.1, not named', c.stepRatio < 1.1 && c.conversion === null, showConv(c));
c = cadenceFromFrames({ times: t24, frames: t24.map(() => small(0)) });
check('(f) frames still: ratio null, not named', c.stepRatio === null && c.conversion === null, showConv(c));
{
  let seed = 1234567, acc = 0;
  const nextRand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const randFrames = t24.map(() => { acc += 0.3 + 2.5 * nextRand(); return small(acc * 2.5); });
  c = cadenceFromFrames({ times: t24, frames: randFrames });
  check('(f) frames random jumps: not named', c.conversion === null, showConv(c));
  let jump = 0;
  const alt13Frames = t24.map((_, k) => { jump += k % 2 ? 3 : 1; return small(jump * 1.5); });
  c = cadenceFromFrames({ times: t24, frames: alt13Frames });
  check('(f) frames alternating 1:3 jumps: not named', c.conversion === null, showConv(c));
}

// Through x264 with ffmpeg's fps filter.
c = await readFile(makeAt('pan60_24.mp4', 60, 6, panRgb, 'fps=24'));
check('(f) x264 60->24 (fps=24): ratio >= 1.4, named as 2 3 from about 60 fps, no hitch, not smooth',
  c.stepRatio >= 1.4 && c.conversion?.period === 2 && c.conversion?.steps.join(' ') === '2 3' && Math.abs((c.conversion?.sourceFps ?? 0) - 60) < 1 && c.hitchCount === 0 && !c.smooth && /converted unevenly from about 60 fps to 24 fps/.test(cadenceLines(c)[0] ?? ''),
  `${showConv(c)}; ${cadenceLines(c)[0]}`);
c = await readFile(makeAt('pan60_25.mp4', 60, 6, panRgb, 'fps=25'));
check('(f) x264 60->25 (fps=25): ratio >= 1.4, named as 2 2 3 2 3 from about 60 fps, no hitch, not smooth',
  c.stepRatio >= 1.4 && c.conversion?.period === 5 && c.conversion?.steps.join(' ') === '2 2 3 2 3' && Math.abs((c.conversion?.sourceFps ?? 0) - 60) < 1 && c.hitchCount === 0 && !c.smooth && /converted unevenly from about 60 fps to 25 fps/.test(cadenceLines(c)[0] ?? ''),
  `${showConv(c)}; ${cadenceLines(c)[0]}`);
c = await readFile(makeAt('pan60_30.mp4', 60, 6, panRgb, 'fps=30'));
check('(f) x264 60->30 (fps=30): ratio < 1.1, not named', c.stepRatio < 1.1 && c.conversion === null, showConv(c));
c = await readFile(makeAt('pan24.mp4', 24, 6, panRgb));
check('(f) x264 native 24: ratio < 1.1, not named', c.stepRatio < 1.1 && c.conversion === null, showConv(c));
c = await readFile(makeAt('pan30_24.mp4', 30, 6, panRgb, 'fps=24'));
check('(f) x264 30->24 (fps=24): named as 1 1 1 2 from about 30 fps, its own long steps not counted as hitches',
  c.conversion?.period === 4 && c.conversion?.steps.join(' ') === '1 1 1 2' && Math.abs((c.conversion?.sourceFps ?? 0) - 30) < 1 && c.hitchCount === 0 && !c.smooth,
  showConv(c));
c = await readFile(makeAt('pan60_24_skip.mp4', 60, 6, (_, i) => panRgb((i >= 180 ? i + 2 : i) / 60), 'fps=24'));
check('(f) x264 60->24 with one real extra skip: conversion still named and the skip still counted',
  c.conversion?.period === 2 && c.conversion?.steps.join(' ') === '2 3' && c.skips === 1,
  showConv(c));
{
  let seed = 1234567, acc = 0;
  const nextRand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  c = await readFile(makeAt('pan_jumps.mp4', 24, 6, () => { acc += 0.3 + 2.5 * nextRand(); return panRgb(acc / 24); }));
  check('(f) x264 random jumps: not named', c.conversion === null, showConv(c));
}

// (g) the times are asked for without showinfo's sums (R-422): the same times,
// key frames and pictures, and no read asks for the sums before its scale.
{
  const f = makeAt('times.mp4', 60, 2, (_, i) => panRgb(i / 60));
  const told = by => {
    const r = spawnSync(ff, ['-hide_banner', '-nostats', '-i', f, '-an', '-vf', `${by},scale=64:36:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 26 });
    const log = String(r.stderr);
    return { px: r.stdout, at: log.match(/pts_time:\s*[\d.e+-]+|iskey:\s*\d/g) ?? [], sums: /checksum:\w/.test(log) };
  };
  const a = told('showinfo'), b = told(TIMES);
  check('(g) the times and key frames without the sums are the same, and so is every picture',
    a.at.length === 240 && a.at.join() === b.at.join() && a.px.length === 120 * 64 * 36 && a.px.equals(b.px) && a.sums && !b.sums,
    `${b.at.length} readings, sums ${a.sums} before, ${b.sums} now`);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const early = fs.readdirSync(here).filter(n => /^watch.*(?<!test)\.mjs$/.test(n))
    .filter(n => /showinfo,[^`'\n]*(scale|fps)=/.test(fs.readFileSync(path.join(here, n), 'utf8')));
  check('(g) no read works the sums out on full-size frames', early.length === 0, early.join(', ') || 'none');
}

// (h) the video chip: which films, and the same pictures.
{
  const said = (codec, pix, size, kbps = 98271) => `  Stream #0:0[0x1](und): Video: ${codec} (x) (y / 0x1), ${pix}(tv, bt2020nc/bt2020/arib-std-b67, progressive), ${size} [SAR 1:1 DAR 16:9], ${kbps} kb/s, 59.97 fps`;
  const all = 'Hardware acceleration methods:\nvideotoolbox\n', on = (t, sys = 'darwin', has = all) => chipArgs(ff, t, sys, has).join(' ') === '-hwaccel videotoolbox';
  const phone = said('hevc', 'yuv420p10le', '3840x2160');
  const wrong = [['H.264', said('h264', 'yuv420p', '3840x2160')], ['AV1', said('av1', 'yuv420p10le', '3840x2160')], ['8 bits', said('hevc', 'yuv420p', '3840x2160')], ['a light 4K', said('hevc', 'yuv420p10le', '3840x2160', 39000)], ['1080p', said('hevc', 'yuv420p10le', '1920x1080')], ['no file', undefined]]
    .filter(([, t]) => on(t)).map(([n]) => n);
  if (on(phone, 'linux')) wrong.push('Linux');
  if (on(phone, 'darwin', 'Hardware acceleration methods:\nvdpau\n')) wrong.push('an ffmpeg without it');
  check('(h) the video chip is asked for on a phone\'s 4K 10-bit HEVC, either way up, and nothing else', on(phone) && on(said('hevc', 'yuv420p10le', '2160x3840')) && !wrong.length, wrong.join(', ') || 'none wrong');
  const big = path.join(dir, 'phone.mov');
  const made = process.platform === 'darwin' && spawnSync(ff, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=3840x2160:r=30,noise=alls=40:allf=t', '-t', '0.5', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=error', '-b:v', '80M', '-pix_fmt', 'yuv420p10le', big]).status === 0;
  if (made) {
    const chip = chipArgs(ff, String(spawnSync(ff, ['-hide_banner', '-i', big]).stderr));
    const sums = pre => String(spawnSync(ff, ['-loglevel', 'error', ...pre, '-i', big, '-an', '-pix_fmt', 'yuv420p10le', '-f', 'framemd5', '-']).stdout).split('\n').filter(l => l && !l.startsWith('#'));
    const a = sums([]), b = sums(chip);
    check('(h) a made 4K 10-bit HEVC decodes to the same pictures and times on the chip', a.length === 15 && a.join() === b.join(), `${b.length} frames, asked for: ${chip.join(' ') || 'nothing'}`);
  } else console.log('     (h) not a Mac, or no libx265 here: the decode on the chip is not compared');
}

// (i) shared decode for cadence and hits (R-405): exact parity and independent caps.
{
  const hitsH = Math.max(16, 2 * Math.round((HITS_W * (H / W)) / 2));
  const sepC = await cadenceRead({ ff, seek: ['-i', dupFile] });
  const sepH = await hitsDecode({ ff, seek: ['-i', dupFile], aspect: H / W });
  const combAcc = hitsAcc();
  const combC = await cadenceRead({ ff, seek: ['-i', dupFile], hits: { width: HITS_W, height: hitsH, maxSec: 60, onFrame: (px, t) => hitsFrame(combAcc, px, t) } });
  const sameH = combAcc.t.length === sepH.t.length
    && combAcc.t.every((v, i) => v === sepH.t[i])
    && combAcc.form.every((v, i) => v === sepH.form[i])
    && combAcc.light.every((v, i) => v === sepH.light[i])
    && combAcc.lum.every((v, i) => v === sepH.lum[i]);
  check('(i) shared decode gives the same cadence and hits frames and times', JSON.stringify(combC) === JSON.stringify(sepC) && sameH && combAcc.t.length === 360, `cadence same ${JSON.stringify(combC) === JSON.stringify(sepC)}, hits frames ${combAcc.t.length}/${sepH.t.length}, hits same ${sameH}`);
  let h3 = 0, h60 = 0;
  const c3 = await cadenceRead({ ff, seek: ['-i', dropFile], maxSec: 3, span: 6, hits: { width: HITS_W, height: hitsH, maxSec: 60, onFrame: () => { h60++; } } });
  const cAll = await cadenceRead({ ff, seek: ['-i', dropFile], maxSec: 0, span: 6, hits: { width: HITS_W, height: hitsH, maxSec: 3, onFrame: () => { h3++; } } });
  check('(i) shared decode respects separate caps: cadence 3 s / hits 60 s and cadence all / hits 3 s', c3.frames >= 175 && c3.frames <= 182 && c3.truncated === true && c3.maxSec === 3 && h60 === 360 && one(cAll, 'skip', 3.333) && cAll.frames === 360 && h3 >= 175 && h3 <= 182, `c3=${c3.frames}/h60=${h60}, cAll=${cAll.frames}/h3=${h3}`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
