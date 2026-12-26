/**
 * Tests for TransNet V2 as a cut reader (scripts/watchtransnet.mjs, PLAN R-89).
 *
 *   node scripts/watchtransnettest.mjs
 *
 * The weights are fetched once from PyPI into the cache, as a user's run
 * fetches them (or read from $REELREADER_TRANSNET_MODEL, a copy of the wheel
 * or its .pth). What is checked:
 *
 *   (a) the .pth is read without PyTorch: every tensor the network needs, at
 *       its shape, from the zip and the pickle.
 *   (b) the network matches PyTorch's own. 160 frames are made below (four
 *       shots of drifting discs, hard cuts at frames 40 and 80, a 12-frame
 *       dissolve from 120 to 132); the port (transnetv2-pytorch 1.0.5,
 *       torch 2.15 on CPU) read those same frames once, through its own
 *       predict_frames, and its predictions are in testdata/transnet-made.json.
 *       Ours must be within 0.0001 of every one of its 320 numbers (it was
 *       within 0.0000003 when this was written: the same sums in another
 *       order).
 *   (c) the transitions on those frames: both cuts on their frames, the
 *       dissolve as one gradual transition inside its span, nothing else.
 *   (d) the weights are checked: a file that is not the .pth is refused, and
 *       with no copy, no cache and no network the error names the variable
 *       that fixes it.
 *   (e) the known-answer reel's clips with joins (scripts/watchknown.mjs:
 *       cuts, cuts-low, dissolve, cuts-alike, beat) and `held`, read end to end with
 *       --cuts transnet: every cut and dissolve answer right, the cuts F1
 *       against each clip's key at least 0.95 and printed beside the rules'
 *       F1 on the same clips, the summary's line and the report's sources
 *       naming the model. The model's own known miss (beat, R-126, see
 *       MODEL_MISSES) is held as a miss.
 *   (f) a model that cannot be had is a line, not a failure: the run goes on
 *       with the rules' cuts and says TransNet V2 did not run.
 *   (h) dark, low-contrast frames are stretched to full range first (R-181);
 *   (g) torn tape is not a shot (R-164, mergeDropouts): on the made frames,
 *       with eight frames of noise laid between shot 1 and shot 2 and the
 *       network's two firings around them, one cut is left, at the first;
 *       four frames of noise inside shot 3 with the picture coming back, no
 *       cut; a steady 6-frame shot between two cuts, both cuts kept; and on
 *       the frames as made, the cuts untouched. Without the merge the
 *       countdown sample read 22 hard cuts, with it 18.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readZip, readStateDict, readPth, modelBytes, prepare, predict, transitions, windows, mergeDropouts, stretchLevels, MODEL, W, H } from './watchtransnet.mjs';

/**
 * The made frames for (b) and (c): Uint8Array [160][27][48][3]. Each shot is
 * a flat ground with eight soft discs, every colour and path from a seeded
 * generator, the discs drifting a little each frame; the dissolve is a
 * straight mix of shot 3's frames running on and shot 4's.
 */
export function madeFrames() {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const shots = Array.from({ length: 4 }, () => ({
    ground: [rnd() * 255, rnd() * 255, rnd() * 255],
    discs: Array.from({ length: 8 }, () => ({ x: rnd() * W, y: rnd() * H, r: 3 + rnd() * 7, vx: (rnd() - 0.5) * 1.2, vy: (rnd() - 0.5) * 0.8, c: [rnd() * 255, rnd() * 255, rnd() * 255] })),
  }));
  const draw = (s, f) => {
    const px = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++) px.set(s.ground, i * 3);
    for (const d of s.discs) {
      const cx = d.x + d.vx * f, cy = d.y + d.vy * f;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const a = Math.max(0, Math.min(1, d.r - Math.hypot(x - cx, y - cy)));
        if (a > 0) for (let c = 0; c < 3; c++) px[(y * W + x) * 3 + c] = px[(y * W + x) * 3 + c] * (1 - a) + d.c[c] * a;
      }
    }
    return px;
  };
  const N = 160, frames = new Uint8Array(N * W * H * 3);
  for (let f = 0; f < N; f++) {
    let px;
    if (f < 40) px = draw(shots[0], f);
    else if (f < 80) px = draw(shots[1], f - 40);
    else if (f < 120) px = draw(shots[2], f - 80);
    else if (f < 132) { const a = (f - 119) / 13, p = draw(shots[2], f - 80), q = draw(shots[3], f - 120); px = p.map((v, i) => v * (1 - a) + q[i] * a); }
    else px = draw(shots[3], f - 120);
    for (let i = 0; i < px.length; i++) frames[f * W * H * 3 + i] = Math.round(px[i]);
  }
  return { frames, n: N, cuts: [40, 80], dissolve: { from: 120, to: 132 } };
}

/**
 * What TransNet V2 itself gets wrong on the known-answer reel, each with its
 * PLAN id: the check expects the miss, and fails the day it reads right, as
 * watchknowntest does with the rules' misses. `beat` (ten 1 s shots, five tints
 * in turn): the cut at 8.0 s peaks at 0.49 on the
 * one-frame head, under the 0.5 every published use of the network takes,
 * while the every-frame head reads 0.98 there. The PyTorch port reads the
 * same 0.49, so it is the model's, not this copy's; 8 of 9 cuts.
 */
export const MODEL_MISSES = { beat: { aspect: 'shots', plan: 'R-126', f1: 0.9 } };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  let total = 0, failed = 0;
  const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

  // (g) torn tape, before anything needs the weights.
  {
    const made = madeFrames(), S = W * H * 3, fr = made.frames.slice();
    let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const tear = (a, b) => { for (let f = a; f < b; f++) for (let i = 0; i < S; i++) fr[f * S + i] = Math.round(rnd() * 255); };
    tear(40, 48); tear(96, 100);
    const cut = (from, to) => ({ from, to, at: to, kind: 'cut', p: 0.9 });
    const torn = mergeDropouts([cut(39, 40), cut(47, 48), cut(95, 96), cut(99, 100)], fr, made.n, 25).transitions;
    check('(g) eight frames of tear between two shots: one cut, at the first', torn.length === 1 && torn[0].at === 40 && torn[0].torn === 1, torn.map(v => v.at).join(', ') || 'none');
    // A real 6-frame shot: shot 3's frames, steady, between shots 1 and 2.
    const fr2 = made.frames.slice();
    for (let f = 40; f < 46; f++) fr2.set(made.frames.subarray((90 + f - 40) * S, (91 + f - 40) * S), f * S);
    const short = mergeDropouts([cut(39, 40), cut(45, 46)], fr2, made.n, 25).transitions;
    check('(g) a steady 6-frame shot keeps both its cuts', short.length === 2, short.map(v => v.at).join(', '));
    const clean = mergeDropouts([cut(39, 40), cut(79, 80)], made.frames, made.n, 25).transitions;
    check('(g) the made frames\' own cuts are untouched', clean.map(v => v.at).join(',') === '40,80', clean.map(v => v.at).join(', '));
  }

  // (i) film-rate times (R-366), before anything needs the weights:
  // decodeSmall reads the rate as a fraction from ffprobe (r_frame_rate,
  // matching the constant-rate frames ffmpeg's rawvideo muxer emits) so
  // 24000/1001 and 30000/1001 do not drift from ffmpeg's rounded 23.98 /
  // 29.97 probe line, 24, 25 and 30 stay exact, a clip whose r_frame_rate
  // and avg_frame_rate differ reports r_frame_rate, and without ffprobe
  // beside ffmpeg it falls back to that printed line.
  {
    const { spawnSync } = await import('node:child_process');
    const { decodeSmall } = await import('./watchtransnet.mjs');
    const { findFfmpeg } = await import('./watch.mjs');
    const { whichBin } = await import('./watchtools.mjs');
    const ffFound = findFfmpeg();
    const ffPath = whichBin(ffFound) ?? ffFound;
    const rateTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'transnet-rate-'));
    try {
      const makeRate = (name, rate, secs = 2) => {
        const f = path.join(rateTmp, `${name}.mp4`);
        const r = spawnSync(ffPath, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=64x36:r=${rate}:d=${secs}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', f], { encoding: 'utf8' });
        if (r.status !== 0) throw new Error(`ffmpeg failed making ${name}: ${r.stderr}`);
        return f;
      };
      const f24k = makeRate('ntsc24', '24000/1001');
      const d24k = await decodeSmall({ ff: ffPath, file: f24k });
      const t24k = 14000 / d24k.fps;
      check('(i) 24000/1001 clip: rate within 1e-5 of 23.976024 and frame 14,000 at 583.917 s within 0.005',
        Math.abs(d24k.fps - 23.976024) < 1e-5 && Math.abs(t24k - 583.917) < 0.005,
        `fps ${d24k.fps.toFixed(6)}, frame 14000 at ${t24k.toFixed(3)} s`);

      const f30k = makeRate('ntsc30', '30000/1001');
      const d30k = await decodeSmall({ ff: ffPath, file: f30k });
      const t30k = 14000 / d30k.fps;
      check('(i) 30000/1001 clip: rate within 1e-5 of 29.970030 and frame 14,000 at 467.133 s within 0.005',
        Math.abs(d30k.fps - 29.970030) < 1e-5 && Math.abs(t30k - 467.133) < 0.005,
        `fps ${d30k.fps.toFixed(6)}, frame 14000 at ${t30k.toFixed(3)} s`);

      for (const r of [24, 25, 30]) {
        const f = makeRate(`r${r}`, String(r));
        const d = await decodeSmall({ ff: ffPath, file: f });
        check(`(i) ${r} fps clip: exact rate and frame 14,000 time`, d.fps === r && 14000 / d.fps === 14000 / r,
          `fps ${d.fps}, frame 14000 at ${(14000 / d.fps).toFixed(6)} s`);
      }

      const list = path.join(rateTmp, 'concat.txt');
      fs.writeFileSync(list, 'file ntsc24.mp4\nfile ntsc30.mp4\n');
      const fMixed = path.join(rateTmp, 'mixed.mp4');
      const cm = spawnSync(ffPath, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', fMixed], { encoding: 'utf8' });
      if (cm.status !== 0) throw new Error(`ffmpeg concat failed: ${cm.stderr}`);
      const dMixed = await decodeSmall({ ff: ffPath, file: fMixed });
      const ffprobeBin = ffPath.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
      const dur = Number(spawnSync(ffprobeBin, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'default=nw=1:nk=1', fMixed], { encoding: 'utf8' }).stdout.trim());
      check('(i) mixed 24000/1001 + 30000/1001 clip: follows r_frame_rate, matching the decoded frame count',
        Math.abs(dMixed.fps - 24000 / 1001) < 1e-5 && Math.abs(dMixed.n / dMixed.fps - dur) < 0.05,
        `fps ${dMixed.fps.toFixed(6)}, ${dMixed.n} frames over ${dur.toFixed(3)} s (${(dMixed.n / dMixed.fps).toFixed(3)} s)`);

      const solo = path.join(rateTmp, 'no-probe');
      fs.mkdirSync(solo);
      const ffOnly = path.join(solo, path.basename(ffPath));
      for (const link of [() => fs.symlinkSync(ffPath, ffOnly), () => fs.linkSync(ffPath, ffOnly), () => fs.copyFileSync(ffPath, ffOnly)]) {
        try { link(); break; } catch { /* try next */ }
      }
      const fb = await decodeSmall({ ff: ffOnly, file: f24k });
      check("(i) without ffprobe beside ffmpeg, decodeSmall falls back to ffmpeg's printed rate",
        fb.fps === 23.98, `fps ${fb.fps}`);
    } finally {
      fs.rmSync(rateTmp, { recursive: true, force: true });
    }
  }

  const t0 = Date.now();
  const pth = await modelBytes();
  console.log(`weights: ${(pth.length / 1e6).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  // (a) the .pth without PyTorch.
  const zip = readZip(pth), pkl = [...zip.keys()].find(k => k.endsWith('data.pkl'));
  const sd = readPth(pth), names = readStateDict(zip.get(pkl)()).map(([k]) => k);
  const shape = n => sd.get(n)?.shape.join('x');
  check('(a) the state dict reads: every tensor, in order', sd.size === names.length && names.length > 80, `${sd.size} tensors`);
  check('(a) shapes as the network has them', shape('SDDCNN.0.DDCNN.0.Conv3D_1.layers.0.weight') === '32x3x1x3x3' && shape('SDDCNN.2.DDCNN.1.Conv3D_8.layers.1.weight') === '64x128x3x1x1' && shape('fc1.weight') === '1024x4864' && shape('cls_layer2.weight') === '1x1024',
    `${shape('SDDCNN.0.DDCNN.0.Conv3D_1.layers.0.weight')}, ${shape('fc1.weight')}`);
  const params = [...sd].filter(([k]) => !/running_|num_batches/.test(k)).reduce((s, [, t]) => s + t.data.length, 0);
  check('(a) about 7.6 million weights, as the paper gives', Math.abs(params - 7.6e6) < 0.2e6, `${params}`);
  prepare(sd);

  // (b) the network against PyTorch's own predictions.
  const made = madeFrames();
  const ref = JSON.parse(fs.readFileSync(path.join(HERE, 'testdata', 'transnet-made.json'), 'utf8'));
  const t1 = Date.now();
  const got = await predict(pth, made.frames, made.n);
  const secs = (Date.now() - t1) / 1000;
  let worst = 0;
  for (let i = 0; i < made.n; i++) worst = Math.max(worst, Math.abs(got.single[i] - ref.single[i]), Math.abs(got.many[i] - ref.many[i]));
  check('(b) every prediction within 0.0001 of PyTorch\'s', ref.single.length === made.n && worst < 1e-4, `largest difference ${worst.toExponential(1)}; ${made.n} frames in ${secs.toFixed(1)} s`);
  const { starts } = windows(made.n);
  check('(b) the windows step as the original\'s (100 frames, 50 apart, 25 repeated at the start)', starts.join(',') === '0,50,100,150', starts.join(','));

  // (c) the transitions on the made frames.
  const tr = transitions(got.single, got.many);
  const cutsAt = tr.filter(v => v.kind === 'cut').map(v => v.at), grad = tr.filter(v => v.kind === 'gradual');
  check('(c) the two hard cuts, on their frames', cutsAt.join(',') === made.cuts.join(','), `cuts at frames ${cutsAt.join(', ') || 'none'}`);
  check('(c) the dissolve as one gradual transition inside its span', grad.length === 1 && Math.abs(grad[0].from - made.dissolve.from) <= 2 && Math.abs(grad[0].to - made.dissolve.to) <= 2,
    grad.map(v => `${v.from}–${v.to}`).join(', ') || 'none');

  // (h) dark footage stretched to full range before the model (R-181): the
  // made frames as they are fill the range and are left untouched; darkened
  // to the Spring film's range (values a third as bright, a dim blue cast)
  // they are stretched, and read the two cuts and the dissolve as the full
  // range frames do.
  {
    const full = made.frames.slice();
    const untouched = stretchLevels(full) === null && full.every((v, i) => v === made.frames[i]);
    const dark = made.frames.map((v, i) => Math.round(4 + v * (i % 3 === 2 ? 0.48 : 0.36)));
    const raw = transitions(...Object.values(await predict(pth, dark.slice(), made.n)));
    const lv = stretchLevels(dark);
    const st = transitions(...Object.values(await predict(pth, dark, made.n)));
    const ok = v => v.filter(x => x.kind === 'cut').map(x => x.at).join(',') === '40,80' && v.filter(x => x.kind === 'gradual').length === 1;
    const say = v => v.map(x => `${x.kind} ${x.at}`).join(', ') || 'none';
    check('(h) full-range frames are left as they are; dark ones are stretched and read both cuts and the dissolve', untouched && lv && lv.gain > 2 && ok(st),
      `levels ${JSON.stringify(lv)}; dark as it was: ${say(raw)}; stretched: ${say(st)}`);
  }

  // (d) the weights are checked.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'transnet-'));
  const bad = path.join(tmp, 'bad.pth'); fs.writeFileSync(bad, pth.subarray(0, 1000));
  let e1 = ''; try { await modelBytes({ env: { REELREADER_TRANSNET_MODEL: bad } }); } catch (e) { e1 = e.message; }
  check('(d) a file that is not the .pth is refused', /SHA-256 differs/.test(e1), e1);
  let e2 = ''; try { await modelBytes({ env: { REELREADER_CACHE: tmp }, fetcher: async () => { throw Object.assign(new Error('offline'), { cause: { code: 'ENOTFOUND' } }); } }); } catch (e) { e2 = e.message; }
  check('(d) offline with no copy: the error says how to give one', /ENOTFOUND/.test(e2) && /REELREADER_TRANSNET_MODEL/.test(e2), e2);

  // (e) the known-answer reel's joins, end to end.
  const { KNOWN_CLIPS, makeClip, gradeKnown } = await import('./watchknown.mjs');
  const { watchVideo, findFfmpeg } = await import('./watch.mjs');
  const { boundaryAgreement, readCuts } = await import('./watchagree.mjs');
  const ff = findFfmpeg();
  const slim = r => ({ shots: r.shots && { count: r.shots.count, shots: r.shots.shots.map(s => ({ start: s.start, startsWith: s.startsWith })), beat: r.shots.beat, onBeat: r.shots.onBeat },
    dissolves: (r.dissolves || []).map(v => ({ from: r.rows[v.from]?.t, to: r.rows[v.to]?.t })), freezes: r.freezes, span: r.span });
  const bounds = r => (r.shots?.shots || []).slice(1).map(s => s.startsWith === 'dissolve' ? null : s.start).filter(t => t != null)
    .concat((r.dissolves || []).map(v => (r.rows[v.from].t + r.rows[v.to].t) / 2));
  const sum = { own: { tp: 0, fp: 0, fn: 0 }, tn: { tp: 0, fp: 0, fn: 0 } };
  // The clips with joins, and `held` (no cut: a false alarm would show there).
  // The other one-shot clips add minutes and no cut to find.
  const joins = KNOWN_CLIPS.filter(c => c.answer.cuts?.length || c.answer.dissolves?.length || (c.answer.shots ?? 1) > 1 || c.name === 'held');
  for (const clip of joins) {
    const file = path.join(tmp, `${clip.name}.mp4`);
    await makeClip(clip, file, { ff });
    // The key: the answer's cuts and dissolves, or for a clip that gives only a
    // shot count (beat) the joins of its planned shots, all hard cuts.
    let at = 0;
    const planned = clip.answer.cuts || clip.answer.dissolves ? [] : clip.shots.slice(0, -1).map(x => (at += x.secs));
    const key = { cuts: [...(clip.answer.cuts || []), ...(clip.answer.dissolves || []), ...planned] };
    fs.writeFileSync(path.join(tmp, `${clip.name}.key.json`), JSON.stringify(key));
    const truth = readCuts(path.join(tmp, `${clip.name}.key.json`)).cuts;
    const own = await watchVideo(file, { out: path.join(tmp, `own-${clip.name}`), quiet: true, faces: false, report: false });
    const ownF = boundaryAgreement(bounds(own), truth);
    const outDir = path.join(tmp, `tn-${clip.name}`);
    const r = await watchVideo(file, { out: outDir, quiet: true, faces: false, cuts: 'transnet' });
    const f = boundaryAgreement(bounds(r), truth);
    for (const [k, v] of [['own', ownF], ['tn', f]]) { sum[k].tp += v.tp; sum[k].fp += v.fp; sum[k].fn += v.fn; }
    const lines = gradeKnown(slim(r), clip).filter(l => l.aspect === 'cuts' || l.aspect === 'dissolves' || l.aspect === 'shots');
    const miss = MODEL_MISSES[clip.name];
    for (const l of lines) {
      if (miss && l.aspect === miss.aspect) check(`(e) ${clip.name}: ${l.aspect} is still TransNet V2's known miss, as PLAN ${miss.plan} says`, !l.ok, l.ok ? `it now reads right: mark ${miss.plan} shipped and take it out of MODEL_MISSES` : `truth ${l.truth}, read ${l.got}`);
      else check(`(e) ${clip.name}: ${l.aspect} with --cuts transnet`, l.ok, `truth ${l.truth}, read ${l.got}`);
    }
    check(`(e) ${clip.name}: cuts F1 at least ${miss ? miss.f1 : 0.95} with TransNet V2`, f.f1 >= (miss ? miss.f1 : 0.95), `F1 ${f.f1.toFixed(2)} (the rules alone ${ownF.f1.toFixed(2)})`);
    const summary = fs.readFileSync(path.join(outDir, 'summary.md'), 'utf8');
    check(`(e) ${clip.name}: the summary says TransNet V2 read the cuts`, /cuts read by TransNet V2/.test(summary) && !r.cutReader?.error, summary.split('\n').find(l => /TransNet/.test(l)) ?? 'no line');
    if (clip.name === 'dissolve') {
      const html = fs.readFileSync(path.join(outDir, 'report.html'), 'utf8');
      check('(e) the report\'s shots section names the model as its source', /model[^<]{0,40}<\/[^>]+>[^<]*cut times and transitions, from TransNet V2/.test(html) || /cut times and transitions, from TransNet V2/.test(html), 'report.html');
    }
  }
  const F = s => { const p = s.tp / Math.max(1, s.tp + s.fp), rc = s.tp / Math.max(1, s.tp + s.fn); return p + rc ? (2 * p * rc) / (p + rc) : 0; };
  console.log(`\nknown-answer reel, ${joins.length} clips with joins: cuts F1 ${F(sum.tn).toFixed(2)} with --cuts transnet (${sum.tn.tp} hits, ${sum.tn.fp} false, ${sum.tn.fn} missed), ${F(sum.own).toFixed(2)} with the rules (${sum.own.tp}, ${sum.own.fp}, ${sum.own.fn})\n`);
  check('(e) over the reel: F1 at least 0.95 with TransNet V2', F(sum.tn) >= 0.95, `${F(sum.tn).toFixed(2)} (rules ${F(sum.own).toFixed(2)})`);

  // (f) no model: a line, not a failure.
  const dclip = KNOWN_CLIPS.find(c => c.name === 'cuts');
  const saved = process.env.REELREADER_TRANSNET_MODEL;
  process.env.REELREADER_TRANSNET_MODEL = bad;
  let r6 = null, err6 = '';
  try { r6 = await watchVideo(path.join(tmp, `${dclip.name}.mp4`), { out: path.join(tmp, 'nomodel'), quiet: true, faces: false, report: false, cuts: 'transnet' }); } catch (e) { err6 = e.message; }
  if (saved == null) delete process.env.REELREADER_TRANSNET_MODEL; else process.env.REELREADER_TRANSNET_MODEL = saved;
  const s6 = r6 ? fs.readFileSync(path.join(tmp, 'nomodel', 'summary.md'), 'utf8') : '';
  check('(f) without the model the run passes, with the rules\' cuts, and says why', !!r6 && /TransNet V2 was asked for but did not run/.test(s6) && r6.shots.count === dclip.answer.shots,
    err6 || s6.split('\n').find(l => /TransNet/.test(l)) || 'no line');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${total - failed} of ${total} checks passed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(failed ? 1 : 0);
}
