#!/usr/bin/env node
/**
 * Niche benchmarks (PLAN R-130, scripts/watchcompare.mjs): a clip placed among
 * clips of its own kind, measure by measure, as percentiles.
 *
 *   node scripts/watchcomparetest.mjs
 *
 *   (a) the mid-rank percentile on known answers: 5 among 1..10 is the 45th,
 *       a value equal to every reference is the 50th (never the 0th or
 *       100th), one above all ten the 100th; the quantile is linear between
 *       neighbours;
 *   (b) a benchmark from batch rows drops failed rows and keeps file names
 *       only, never a folder (so the file can be shared);
 *   (c) under MIN_REF reference clips a measure gets its rank and no
 *       percentile; a clip in the reference set is left out of its own
 *       comparison, and the count left out is said; only a value outside
 *       the middle 80% is called out, in the measure's own words;
 *   (d) end to end on made clips: `benchmark` on a folder of five slow-cut
 *       takes (one cut every 4 s) watches them at --metrics-only and writes
 *       benchmark.json with no folder path in it; `compare` of a take cut
 *       every second puts its pace above the 90th percentile, reads as
 *       "faster cutting", and its average shot under the 10th; one of the
 *       slow takes compared against the set is left out of itself and its
 *       pace is not called out;
 *   (e) the command line: `reelreader compare … --against benchmark.json`
 *       exits 0 and writes compare.md and compare.json; a finished batch
 *       folder as the clip compares every clip of it; no --against exits 2
 *       with the usage line;
 *   (f) how a liquid moves (R-197): a batch row's flow read (own speed,
 *       carried, turnover, whole-picture share) and the card's lifetime and
 *       spectrum reach the benchmark; a row with no flow read is skipped, not
 *       read as zero; end to end, five takes of blobs drifting 0.3 px a frame
 *       against one at 3 px a frame put the fast one's own flow past the 90th
 *       percentile ("faster flow") while its pace (no cuts anywhere) is not
 *       called out.
 *
 * Mutants (each tried by hand, 2026-12-05, each turned this red): percentile
 * counting equal values as below (a: 100th, not 50th); the self-skip removed
 * (c, d: left out 0); the side thresholds moved to the median (c: the median
 * clip called faster; (d) alone missed it, its slow takes being equal); the folder kept in the file name (b, d).
 * And for (f), 2026-12-06: batchRow without its physics (f: the drifting takes have no
 * flow read); the liquid measures' words swapped (f: "slower flow"); a null flow read
 * kept as 0 (f: the skipped row).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { command, compareClip, makeBenchmark, percentile, quantile, MIN_REF } from './watchcompare.mjs';
import { blobTake } from './watchreadtest.mjs';
import { clipAudio, ffmpegVersion } from './watchffmpeg.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ─── (a) percentiles ─────────────────────────────────────────────────────────
const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
check('(a) 5 among 1..10 is the 45th percentile', percentile(ten, 5) === 45, String(percentile(ten, 5)));
check('(a) equal to every reference is the 50th', percentile([3, 3, 3, 3, 3], 3) === 50, String(percentile([3, 3, 3, 3, 3], 3)));
check('(a) above all ten is the 100th, below all the 0th', percentile(ten, 11) === 100 && percentile(ten, 0) === 0);
check('(a) quantile is linear between neighbours', quantile(ten, 0.5) === 5.5 && quantile(ten, 0.1) === 1.9 && quantile([4], 0.9) === 4, `${quantile(ten, 0.5)} ${quantile(ten, 0.1)}`);

// ─── (b) a benchmark from rows ───────────────────────────────────────────────
const row = (key, cutsPerMin, input = `/some/folder/${key}.mp4`) => ({ key, input, span: 10, cutsPerMin, avgShot: 60 / Math.max(cutsPerMin, 1), motion: 0.1, read: {} });
const b6 = makeBenchmark([row('a', 4), row('b', 6), row('c', 8), row('d', 10), row('e', 12), { key: 'x', input: '/f/x.mp4', error: 'not a video' }], { name: 'six' });
check('(b) failed rows are dropped', b6.count === 5 && b6.clips.every(c => c.key !== 'x'), `${b6.count} clips`);
check('(b) file names only, never a folder', b6.clips.every(c => !c.file.includes('/')) && !JSON.stringify(b6).includes('/some/folder'), b6.clips[0].file);

// ─── (c) too few, and the clip itself ────────────────────────────────────────
const few = compareClip({ cutsPerMin: 9 }, makeBenchmark([row('a', 4), row('b', 6), row('c', 12)]));
const fl = few.lines.find(l => l.id === 'cutsPerMin');
check(`(c) under ${MIN_REF} reference clips: a rank and no percentile`, fl && fl.pct == null && fl.rank === 2 && fl.n === 3, JSON.stringify(fl));
const self = compareClip({ cutsPerMin: 12 }, b6, { skip: ['e.mp4'] });
const sl = self.lines.find(l => l.id === 'cutsPerMin');
const sideOf = x => compareClip({ cutsPerMin: x }, b6).lines.find(l => l.id === 'cutsPerMin');
check('(c) only outside the middle 80% is called out: the median clip is typical, above all faster, below all slower',
  sideOf(8).side == null && sideOf(13).words === 'faster cutting' && sideOf(3).words === 'slower cutting', [8, 13, 3].map(x => sideOf(x).side).join(','));
check('(c) the clip itself is left out and counted', self.left === 1 && sl.n === 4, `left ${self.left}, n ${sl?.n}`);

// ─── (d) end to end on made clips ────────────────────────────────────────────
const ff = findFfmpeg();
const audio = clipAudio(ff);
if (!audio) { console.log(`FAIL no libvorbis or libopus in ${ffmpegVersion(ff)}`); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchcompare-'));
const W = 320, H = 180, FPS = 10, SEC = 12;
async function make(file, frame) {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-f', 'lavfi', '-i', `sine=f=200:d=${SEC}`, '-c:v', 'libvpx', '-b:v', '2M', ...audio, '-shortest', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < FPS * SEC; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
}
const PAL = [[[240, 30, 20], [30, 40, 220]], [[20, 200, 60], [230, 200, 20]], [[200, 40, 200], [20, 200, 220]], [[250, 120, 20], [40, 40, 40]]];
const takes = seed => PAL.map((c, i) => blobTake(seed * 10 + i, [...c, [c[0][1], c[0][2], c[0][0]]], 0.5, W, H));
const refs = path.join(dir, 'slow');
fs.mkdirSync(refs);
for (let k = 0; k < 5; k++) {
  const t = takes(k + 1);
  await make(path.join(refs, `slow-${k}.webm`), f => t[Math.floor(f / (4 * FPS)) % 4](f % (4 * FPS)));
}
const fastT = takes(9);
const fast = path.join(dir, 'fast.webm');
await make(fast, f => fastT[Math.floor(f / FPS) % 4](f % FPS));

const WO = { rate: 4, frames: 8, quiet: true };
const bout = path.join(dir, 'bench');
const { bench, file: bfile } = await command('benchmark', { name: 'slow takes' }, { ...WO, input: refs, out: bout }, watchVideo);
const btext = fs.readFileSync(bfile, 'utf8');
check('(d) benchmark.json: five clips, named', bench.count === 5 && bench.name === 'slow takes', `${bench.count} ${bench.name}`);
check('(d) benchmark.json holds no folder path', !btext.includes(dir) && !btext.includes(os.tmpdir()));
check('(d) the reference set was read at --metrics-only (no pictures)', !fs.existsSync(path.join(bout, 'reference', 'slow-0', 'sheet-1.png')) && fs.existsSync(path.join(bout, 'reference', 'batch.json')));
const pace = bench.clips.map(c => c.values.cutsPerMin);
check('(d) the slow takes cut about every 4 s', pace.every(v => v > 7 && v < 18), pace.map(v => v.toFixed(1)).join(', '));

const cf = await command('compare', { against: bfile }, { ...WO, input: fast, out: path.join(dir, 'cmp-fast') }, watchVideo);
const fl2 = Object.fromEntries(cf.results[0].lines.map(l => [l.id, l]));
check('(d) the fast take\'s pace is above the 90th percentile: faster cutting', fl2.cutsPerMin?.pct > 90 && fl2.cutsPerMin.words === 'faster cutting', `${fl2.cutsPerMin?.value?.toFixed(1)} cuts/min, ${fl2.cutsPerMin?.pct}`);
check('(d) its average shot is under the 10th: shorter shots', fl2.avgShot?.pct < 10 && fl2.avgShot.side === 'lo', `${fl2.avgShot?.value?.toFixed(2)} s, ${fl2.avgShot?.pct}`);
check('(d) nobody left out of the fast take\'s comparison', cf.results[0].left === 0);
const cs = await command('compare', { against: bfile }, { ...WO, input: path.join(refs, 'slow-2.webm'), out: path.join(dir, 'cmp-slow') }, watchVideo);
const sl2 = cs.results[0].lines.find(l => l.id === 'cutsPerMin');
check('(d) a slow take is left out of itself, and its pace is not called out', cs.results[0].left === 1 && sl2?.n === 4 && sl2.side == null, `left ${cs.results[0].left}, n ${sl2?.n}, rank ${sl2?.rank}`);

// ─── (e) the command line ────────────────────────────────────────────────────
const cli = path.join(HERE, 'watch.mjs');
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
const cout = path.join(dir, 'cli');
const r1 = run(['compare', path.join(bout, 'reference'), '--against', bfile, '--out', cout, '--quiet']);
const cj = fs.existsSync(path.join(cout, 'compare.json')) ? JSON.parse(fs.readFileSync(path.join(cout, 'compare.json'), 'utf8')) : null;
check('(e) compare exits 0 and writes compare.md and compare.json', r1.status === 0 && fs.existsSync(path.join(cout, 'compare.md')) && !!cj, (r1.stderr || '').trim().split('\n').pop());
check('(e) a batch folder as the clip compares each clip, each left out of itself', cj?.clips?.length === 5 && cj.clips.every(c => c.left === 1), `${cj?.clips?.length} clips`);
const r2 = run(['compare', fast]);
check('(e) no --against exits 2 with the usage line', r2.status === 2 && /--against/.test(r2.stderr), r2.stderr.trim());

// ─── (f) how a liquid moves (R-197) ──────────────────────────────────────────
// A row's flow read is carried into the benchmark, and a liquid take is placed among liquid
// takes on it. Known answer: five takes of drifting blobs at 0.3 px a frame, one shot each,
// and a take of the same blobs at 3 px a frame, ten times faster: its own flow speed is above
// every reference, so past the 90th percentile and called "faster flow", and its pace (no
// cuts in any of them) is not called out at all.
const lrow = (key, own) => ({ key, input: `${key}.mp4`, span: 10, read: { lifetime: 2, spectrum: -2.5 }, physics: { own, carried: 0.3, turnover: 2, wholeShare: 0.1 } });
const lb = makeBenchmark([1, 2, 3, 4, 5].map(k => lrow(`l${k}`, k)), { name: 'liquid rows' });
check('(f) the flow read reaches a benchmark row: own, carried, turnover, whole share, lifetime, spectrum',
  ['own', 'carried', 'turnover', 'wholeShare', 'lifetime', 'spectrum'].every(id => typeof lb.clips[0].values[id] === 'number'), Object.keys(lb.clips[0].values).join(' '));
const lf = Object.fromEntries(compareClip({ own: 9 }, lb).lines.map(l => [l.id, l]));
check('(f) a row with no flow read is skipped, not taken for zero', !('own' in makeBenchmark([{ key: 'z', input: 'z.mp4', read: {}, physics: null }]).clips[0].values));
check('(f) faster than all five rows: faster flow', lf.own?.side === 'hi' && lf.own.words === 'faster flow', JSON.stringify(lf.own));
const ldir = path.join(dir, 'drift');
fs.mkdirSync(ldir);
for (let k = 0; k < 5; k++) { const t = blobTake(40 + k, [...PAL[k % 4], [200, 200, 40]], 0.3, W, H); await make(path.join(ldir, `drift-${k}.webm`), f => t(f)); }
const quickT = blobTake(49, [...PAL[2], [200, 200, 40]], 3, W, H);
const quick = path.join(dir, 'quick.webm');
await make(quick, f => quickT(f));
const LO = { ...WO, liquid: true };
const { bench: lbench, file: lfile } = await command('benchmark', { name: 'drifting blobs' }, { ...LO, input: ldir, out: path.join(dir, 'lbench') }, watchVideo);
const own = lbench.clips.map(c => c.values.own);
check('(f) the drifting takes have a flow read', own.every(v => typeof v === 'number' && v > 0), own.map(v => v?.toFixed(2)).join(', '));
const lq = await command('compare', { against: lfile }, { ...LO, input: quick, out: path.join(dir, 'cmp-quick') }, watchVideo);
const lq2 = Object.fromEntries(lq.results[0].lines.map(l => [l.id, l]));
check('(f) ten times faster blobs: own flow above the 90th percentile, "faster flow"', lq2.own?.pct > 90 && lq2.own.words === 'faster flow', `${lq2.own?.value?.toFixed(2)} %/s against ${own.map(v => v?.toFixed(2)).join(', ')}, ${lq2.own?.pct}`);
check('(f) and its pace is not called out (no cuts in any of them)', !lq2.cutsPerMin?.side, JSON.stringify(lq2.cutsPerMin ?? null));

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
