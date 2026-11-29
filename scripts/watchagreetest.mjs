#!/usr/bin/env node
/**
 * `node scripts/watchagreetest.mjs`: the grader that sets reelreader's reads
 * beside reference tools' (watchagree.mjs, PLAN R-78), held to answers known
 * by construction or by hand.
 *
 * A grader that is wrong flatters or condemns everything it grades, so each
 * of its numbers is first held to arithmetic:
 *
 * - boundaries: a key of three cuts against four detections, one of them a
 *   second fire on the same cut, must give 2 hits, 2 false alarms and 1 miss
 *   (P 0.50, R 0.67), not 3 hits; a dissolve in the key is a span, matched
 *   anywhere inside it and nowhere past the tolerance; an empty key met by
 *   nothing is agreement (F1 1), not 0/0.
 * - the files: PySceneDetect's and TransNet V2's own outputs on the test
 *   set's general-film.mp4 (made with scenedetect 0.7.3 and transnetv2-pytorch
 *   1.0.5, kept in scripts/testdata/agree/) read back as the seven cuts the
 *   test set's key gives, as does a design.json and the original TransNet V2's
 *   frame-pair `.scenes.txt` at its frame rate.
 * - scores: a monotone pair has rho 1 and tau 1, a reversed one -1; Pearson's
 *   r and Kendall's tau-b match hand-worked values on a five-point set with a
 *   tie; noise against noise is not significant and a strong pair is; when
 *   each group ranks perfectly but the groups' levels run the other way, the
 *   grouped rho is 1 while the pooled rho is negative.
 * - VMAF: a libvmaf JSON log reads its pooled mean.
 * - the watch itself: a made clip of four plain pictures joined by two hard
 *   cuts and a one-second dissolve, read by `watchVideo`, agrees with its key
 *   at F1 1; and the same read graded against a key with one cut moved two
 *   seconds scores 2 of 3.
 *
 * Nothing but node and ffmpeg (for the last). About ten seconds.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundaryAgreement, pooled, readCuts, spearmanRho, kendall, pearson, scoreAgreement, readVmaf, tableAgreement } from './watchagree.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let fails = 0, oks = 0;
const ok = (cond, msg) => { if (cond) { oks++; console.log(`ok    ${msg}`); } else { fails++; console.log(`FAIL  ${msg}`); } };
const near = (a, b, e = 1e-6) => a != null && Math.abs(a - b) <= e;
const f2 = x => (x == null ? '–' : Number(x).toFixed(2));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agree-'));

// ─── boundaries ──────────────────────────────────────────────────────────────
{
  const r = boundaryAgreement([1.1, 2.0, 2.05, 5], [1, 2, 3], { tol: 0.25 });
  ok(r.tp === 2 && r.fp === 2 && r.fn === 1 && near(r.precision, 0.5) && near(r.recall, 2 / 3), `a double fire on one cut is one hit and one false alarm (hits ${r.tp}, false ${r.fp}, missed ${r.fn}, P ${f2(r.precision)}, R ${f2(r.recall)})`);
  ok(r.missed.length === 1 && r.missed[0] === 3 && r.extra.includes(5), `the missed cut (3) and the stray detection (5) are named`);
  const d = boundaryAgreement([4.6], [{ from: 4, to: 5 }]);
  const past = boundaryAgreement([5.3], [{ from: 4, to: 5 }], { tol: 0.25 });
  ok(d.tp === 1 && d.offset === 0 && past.tp === 0, `a dissolve's span matches a detection inside it (offset ${d.offset}) and not one 0.3 s past its end`);
  const e = boundaryAgreement([], []);
  ok(e.f1 === 1 && boundaryAgreement([3], []).precision === 0, `no cuts and no detections agree (F1 ${e.f1}); a detection with no key is a false alarm`);
  const late = boundaryAgreement([1.1, 2.1], [1, 2]);
  ok(near(late.offset, 0.1), `the median offset says a tool fires late (${late.offset.toFixed(2)} s)`);
  const p = pooled([r, d]);
  ok(p.tp === 3 && p.fp === 2 && p.fn === 1 && near(p.f1, 2 * 0.6 * 0.75 / 1.35), `pooled over clips from the summed counts (F1 ${f2(p.f1)})`);
}

// ─── the tools' files ────────────────────────────────────────────────────────
{
  const key = [0.667, 3.8, 9.5, 11.3, 13.5, 15.6, 20.0]; // skills/reelreader/testset/README.md, general-film.mp4
  const sd = readCuts(path.join(here, 'testdata/agree/general-film.pyscenedetect.csv'));
  const tn = readCuts(path.join(here, 'testdata/agree/general-film.transnetv2.csv'));
  ok(sd.tool === 'pyscenedetect' && sd.cuts.length === 7 && boundaryAgreement(sd.cuts, key, { tol: 0.1 }).f1 === 1, `PySceneDetect's CSV reads as the key's seven cuts (${sd.cuts.join(', ')})`);
  ok(tn.tool === 'transnetv2' && tn.cuts.length === 7 && boundaryAgreement(tn.cuts, key, { tol: 0.1 }).f1 === 1, `TransNet V2's CSV reads as the key's seven cuts (${tn.cuts.join(', ')})`);
  const st = path.join(tmp, 'clip.scenes.txt');
  fs.writeFileSync(st, '0 19\n20 113\n114 282\n283 338\n339 403\n404 465\n466 598\n599 659\n');
  const tx = readCuts(st, { fps: 30 });
  ok(tx.cuts.length === 7 && near(tx.cuts[1], 3.8), `the original TransNet V2's frame pairs read at 30 fps (${tx.cuts.map(f2).join(', ')})`);
  const dj = path.join(tmp, 'design.json');
  fs.writeFileSync(dj, JSON.stringify({ shots: { shots: [{ start: 0, startsWith: 'start' }, { start: 2.5, startsWith: 'cut' }, { start: 6, startsWith: 'dissolve' }] } }));
  const rr = readCuts(dj);
  ok(rr.tool === 'reelreader' && rr.cuts.join() === '2.5,6' && rr.kinds.join() === 'cut,dissolve', `a design.json reads its shots' starts after the first (${rr.cuts.join(', ')})`);
}

// ─── scores ──────────────────────────────────────────────────────────────────
{
  const a = [1, 2, 3, 4, 5, 6], b = [10, 20, 25, 40, 41, 90];
  ok(spearmanRho(a, b) === 1 && kendall(a, b) === 1 && spearmanRho(a, b.slice().reverse()) === -1, 'a monotone pair has rho 1 and tau 1, reversed rho -1');
  // By hand: x 1..5, y 2 1 4 3 3. Of the ten pairs 6 are concordant, 3 discordant
  // ((1,2), (3,4), (3,5)) and one is tied in y (4,5): tau-b = 3 / sqrt(10 * 9).
  const x = [1, 2, 3, 4, 5], y = [2, 1, 4, 3, 3];
  ok(near(kendall(x, y), 3 / Math.sqrt(90)), `Kendall's tau-b with a tie: ${kendall(x, y).toFixed(4)} (by hand ${(3 / Math.sqrt(90)).toFixed(4)})`);
  // Pearson: sum dx*dy = 4, sum dx^2 = 10, sum dy^2 = 5.2.
  ok(near(pearson(x, y), 4 / Math.sqrt(52)), `Pearson's r: ${pearson(x, y).toFixed(4)} (by hand ${(4 / Math.sqrt(52)).toFixed(4)})`);
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n1 = Array.from({ length: 40 }, r), n2 = Array.from({ length: 40 }, r);
  const noise = scoreAgreement(n1, n2, { draws: 500 });
  const strong = scoreAgreement(n1, n1.map(v => v + 0.2 * r()), { draws: 500 });
  ok(noise.p > 0.05 && noise.lo < 0 && noise.hi > 0, `noise against noise: rho ${f2(noise.rho)}, 95% ${f2(noise.lo)} to ${f2(noise.hi)}, p ${f2(noise.p)}`);
  ok(strong.rho > 0.8 && strong.p < 0.01 && strong.lo > 0.6, `a strong pair: rho ${f2(strong.rho)}, 95% ${f2(strong.lo)} to ${f2(strong.hi)}, p ${strong.p.toFixed(3)}`);
  // Three sources, each encoded five ways: the measure ranks every source's
  // encodes right but the sources' levels run the other way.
  const xs = [], ys = [], gs = [];
  for (let g = 0; g < 3; g++) for (let k = 0; k < 5; k++) { xs.push(k - 10 * g); ys.push(k + 10 * g); gs.push(`s${g}`); }
  const within = scoreAgreement(xs, ys, { groups: gs, draws: 300 }), all = scoreAgreement(xs, ys, { draws: 300 });
  ok(within.rho === 1 && all.rho < 0, `grouped rho ranks within each source (${f2(within.rho)}) where the pooled rho is ${f2(all.rho)}`);
  ok(scoreAgreement([1, null, 3, 4], [1, 2, NaN, 4]).n === 2, 'pairs with a missing side are left out');
  const tf = path.join(tmp, 't.csv');
  fs.writeFileSync(tf, 'name,mos,good,bad,label\n' + a.map((v, i) => `c${i},${v},${b[i]},${-b[i]},x`).join('\n'));
  const { readTable } = await import('./watchagree.mjs');
  const t = tableAgreement(readTable(tf), 'mos', { draws: 200 });
  ok(t.length === 2 && t.map(c => c.column).sort().join() === 'bad,good' && t.find(c => c.column === 'bad').rho === -1, `a table's numeric columns against its target, text columns left out (${t.map(c => `${c.column} ${f2(c.rho)}`).join(', ')})`);
}

// ─── VMAF ────────────────────────────────────────────────────────────────────
{
  const v = path.join(tmp, 'vmaf.json');
  fs.writeFileSync(v, JSON.stringify({ version: '3', frames: [{ frameNum: 0, metrics: { vmaf: 90 } }, { frameNum: 1, metrics: { vmaf: 80 } }], pooled_metrics: { vmaf: { min: 80, max: 90, mean: 85, harmonic_mean: 84.7 } } }));
  ok(readVmaf(v) === 85, 'a libvmaf JSON log reads its pooled mean');
}

// ─── the watch itself ────────────────────────────────────────────────────────
{
  const ff = spawnSync('ffmpeg', ['-version']).status === 0;
  if (!ff) ok(false, 'ffmpeg is needed for the watch check');
  else {
    // Four pictures that differ in colour and layout, 3 s each: hard cuts at
    // 3 and 6 s, then a 1 s dissolve from 8.5 to 9.5 s (xfade at offset 8.5
    // on a 9.5 s stream gives a 12.5 s clip whose last picture starts at 9.5).
    const f = path.join(tmp, 'made.mp4');
    const src = ['testsrc2=s=320x180:r=25', 'smptebars=s=320x180:r=25', 'mandelbrot=s=320x180:r=25', 'rgbtestsrc=s=320x180:r=25'];
    const args = ['-y', '-v', 'error'];
    src.forEach(s => args.push('-f', 'lavfi', '-t', '3', '-i', s));
    args.push('-filter_complex', '[0][1][2]concat=n=3:v=1:a=0,format=yuv420p,settb=1/25[a];[3]format=yuv420p,settb=1/25[b];[a][b]xfade=transition=fade:duration=1:offset=8.5,format=yuv420p[v]', '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', f);
    const mk = spawnSync('ffmpeg', args, { encoding: 'utf8' });
    if (mk.status !== 0) ok(false, `the made clip: ${mk.stderr}`);
    else {
      const { watchVideo } = await import('./watch.mjs');
      const out = path.join(tmp, 'run');
      await watchVideo(f, { out, rate: 10, frames: 6, quiet: true, report: false, liquid: false, faces: false });
      const ours = readCuts(path.join(out, 'design.json'));
      const key = [3, 6, { from: 8.5, to: 9.5 }];
      const g = boundaryAgreement(ours.cuts, key);
      ok(g.f1 === 1, `the watch's cuts on a made clip agree with its key: ${ours.cuts.map(f2).join(', ')} (${ours.kinds.join(', ')}) against 3, 6 and the dissolve 8.5 to 9.5, F1 ${f2(g.f1)}`);
      const moved = boundaryAgreement(ours.cuts, [3, 8, { from: 8.5, to: 9.5 }]);
      ok(moved.tp === 2 && moved.fn === 1 && moved.fp === 1, `graded against a key with a cut moved two seconds it scores 2 of 3 (F1 ${f2(moved.f1)})`);
    }
  }
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${oks} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
