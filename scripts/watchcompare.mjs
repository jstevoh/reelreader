/**
 * Niche benchmarks (PLAN R-130): where one video stands among videos of its
 * own kind, measure by measure, as percentiles.
 *
 *   reelreader benchmark ~/cooking-shorts [--name "cooking shorts"] [--out DIR]
 *   reelreader benchmark batch.json            (a finished --batch, re-read)
 *   reelreader compare take.mp4 --against benchmark.json [--out DIR]
 *   reelreader compare take.mp4 --against ~/cooking-shorts   (watched first)
 *   reelreader compare ~/my-batch --against benchmark.json   (every clip of a batch)
 *
 * Why percentiles and not a score. The question a person brings is "is my
 * cut rate high for a cooking short?", and the honest answer depends on the
 * cooking shorts, not on a rule written here: twenty cuts a minute is frantic
 * for a landscape film and slow for a trailer. So reelreader says where the
 * clip falls among clips the person chose (the 92nd percentile of 40: faster
 * than most of them), with the reference set's median and middle 80% beside
 * it, and never calls a side good. Which side is better for their niche is
 * theirs to judge, or a fit's later (the ratings refit, 47p-5f), never a
 * guess baked in here.
 *
 * Why the clips' own rows and not a summary. benchmark.json keeps each
 * reference clip's measures (named by file name only, never a folder, so the
 * file can be shared), not ten quantiles: percentiles are then exact at any
 * size, a clip that is itself in the reference set is left out of its own
 * comparison (by name, said in the output), and a measure added later is
 * simply missing from old benchmarks rather than wrong.
 *
 * Why the percentile is the mid-rank one, (below + half of equal) / n: a clip
 * equal to every reference clip sits at the 50th, not the 100th or 0th, and
 * with a handful of clips the ends are never claimed. Fewer than MIN_REF
 * reference clips with a measure get the rank among them and no percentile,
 * since "the 80th percentile of 3" claims more than three clips can show.
 *
 * The measures are batch.json's (watchbatch.mjs batchRow), so any batch run
 * since 47p-5 is already a reference set: no new read is made for a
 * comparison, and a measure another read adds (a hook score, on-screen text)
 * joins by one line in MEASURES. Data rule (PLAN, rated video data): a
 * benchmark that ships with reelreader is built only from licence-clean sets
 * (YouTube-UGC, LIVE); the eval-only sets are never committed, benchmarks of
 * them included.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from './watchconfig.mjs';
import { refName } from './watchrefs.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The comparison's numbers, adjustable through the config's `weights.compare`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): `minRef` reference
 * clips with a measure before a percentile is given, and the percentiles under
 * `lowPct` and over `highPct` that are called out. The table's own p10 and p90
 * columns stay the 10th and 90th: they describe the reference set, not a call.
 * MIN_REF is the default, the package's API.
 */
export const compareWeights = defineWeights('compare', { minRef: 5, lowPct: 10, highPct: 90 },
  'where a clip stands among reference clips: when a percentile is given and called out (watchcompare.mjs)');
export const MIN_REF = compareWeights.defaults.minRef;
// Each measure: how to read it from a batch row, its unit, how to print it, and the
// words for each side (neutral: which side is better depends on the niche).
export const MEASURES = [
  { id: 'span', label: 'length watched', unit: 's', d: 1, get: r => r.span, lo: 'shorter', hi: 'longer' },
  { id: 'cutsPerMin', label: 'pace', unit: 'cuts a minute', d: 1, get: r => r.cutsPerMin, lo: 'slower cutting', hi: 'faster cutting' },
  { id: 'avgShot', label: 'average shot', unit: 's', d: 1, get: r => r.avgShot, lo: 'shorter shots', hi: 'longer shots' },
  { id: 'onBeat', label: 'hard cuts on a beat', unit: '%', d: 0, get: r => (r.onBeat?.of ? (100 * r.onBeat.on) / r.onBeat.of : null), lo: 'fewer cuts on the beat', hi: 'more cuts on the beat' },
  { id: 'bpm', label: 'tempo', unit: 'bpm', d: 0, get: r => r.bpm, lo: 'slower music', hi: 'faster music' },
  { id: 'motion', label: 'motion (median change)', unit: '', d: 2, get: r => r.motion, lo: 'stiller', hi: 'busier' },
  { id: 'colourfulness', label: 'colourfulness', unit: '', d: 0, get: r => r.colourfulness ?? r.read?.colourfulness, lo: 'more muted', hi: 'more colourful' },
  { id: 'contrast', label: 'contrast (luma spread)', unit: '', d: 1, get: r => r.read?.rms, lo: 'flatter', hi: 'more contrast' },
  { id: 'hueSpread', label: 'hue spread', unit: '', d: 1, get: r => r.read?.hueSpread, lo: 'fewer hues', hi: 'more hues' },
  { id: 'swellsPerMin', label: 'swells a minute', unit: '', d: 1, get: r => r.read?.swellsPerMin, lo: 'fewer swells', hi: 'more swells' },
  { id: 'uniqueShare', label: 'frames not repeated', unit: '%', d: 0, get: r => (r.uniqueShare == null ? null : 100 * r.uniqueShare), lo: 'more repetition', hi: 'less repetition' },
  { id: 'loopScore', label: 'loop score', unit: '', d: 2, get: r => r.loopScore, lo: 'loops less cleanly', hi: 'loops more cleanly' },
  { id: 'score', label: 'report card score', unit: '', d: 1, get: r => r.score, lo: 'lower card', hi: 'higher card' },
  // How a liquid moves and looks (R-197): the flow read's own numbers (watchphysics.mjs, the
  // columns of its REAL_SHOWS rows) and the card's design ones. Without them a liquid take
  // compared with real shows was placed on pace, colour and loops alone, the measures of an
  // edit, and two takes that flowed nothing alike read the same. Each is in the units its own
  // section prints, so a percentile here and a line in summary.md say the same thing.
  { id: 'own', label: 'own flow speed', unit: '%/s', d: 1, get: r => r.physics?.own, lo: 'slower flow', hi: 'faster flow' },
  { id: 'carried', label: 'carried by the flow', unit: '', d: 2, get: r => r.physics?.carried, lo: 'more change in place', hi: 'more carried' },
  { id: 'turnover', label: 'turnover', unit: 's', d: 1, get: r => r.physics?.turnover, lo: 'more churning', hi: 'more stately' },
  { id: 'wholeShare', label: 'whole-picture share of motion', unit: '', d: 2, get: r => r.physics?.wholeShare, lo: 'more of its own flow', hi: 'more whole-picture motion' },
  { id: 'lifetime', label: 'form lifetime', unit: 's', d: 1, get: r => r.read?.lifetime, lo: 'shorter-lived forms', hi: 'longer-lived forms' },
  { id: 'spectrum', label: 'detail spectrum slope', unit: '', d: 2, get: r => r.read?.spectrum, lo: 'smoother, less fine detail', hi: 'more fine detail' },
  { id: 'forms', label: 'forms a frame', unit: '', d: 0, get: r => r.read?.forms, lo: 'fewer forms', hi: 'more forms' },
  { id: 'scaleX', label: 'form size', unit: '% of width', d: 1, get: r => r.read?.scaleX, lo: 'smaller forms', hi: 'larger forms' },
  { id: 'coloured', label: 'coloured share of the frame', unit: '', d: 2, get: r => r.read?.coloured, lo: 'less of it coloured', hi: 'more of it coloured' },
  { id: 'blackMean', label: 'near-black share', unit: '', d: 2, get: r => r.read?.blackMean, lo: 'less dark ground', hi: 'more dark ground' },
];

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** One clip's measures from a batch row: { id: value } for every measure it has. */
export function measuresOf(row) {
  const out = {};
  for (const m of MEASURES) { const v = num(m.get(row)); if (v != null) out[m.id] = v; }
  return out;
}

/** A benchmark from batch rows (failed rows dropped). File names only, never folders. */
export function makeBenchmark(rows, { name = '', made = new Date().toISOString().slice(0, 10) } = {}) {
  const clips = rows.filter(r => r && !r.error).map(r => ({ key: r.key, file: r.input && !/^https?:/.test(r.input) ? path.basename(r.input) : (r.input ?? null), values: measuresOf(r) }));
  return { reelreader: 'benchmark', version: 1, name: name || 'reference set', made, count: clips.length, clips };
}

/** Mid-rank percentile of x among values: (below + equal / 2) / n * 100. */
export function percentile(values, x) {
  if (!values.length) return null;
  let below = 0, equal = 0;
  for (const v of values) { if (v < x) below++; else if (v === x) equal++; }
  return (100 * (below + equal / 2)) / values.length;
}

/** The q-quantile (0..1) of sorted values, linear between neighbours. */
export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

const ordinal = n => { const k = Math.round(n), t = k % 100; return `${k}${t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] ?? 'th'}`; };

/**
 * Compare one clip's measures with a benchmark. `skip` names reference clips to
 * leave out (the clip itself, when it is in the set). Returns one line per measure
 * the clip has: value, n, percentile (null under MIN_REF), rank, median, p10, p90 and
 * side ('lo' under the 10th percentile, 'hi' over the 90th, else null).
 */
export function compareClip(values, bench, { skip = [] } = {}) {
  const ref = bench.clips.filter(c => !skip.includes(c.file) && !skip.includes(c.key));
  const lines = [], w = compareWeights();
  for (const m of MEASURES) {
    const x = num(values[m.id]);
    if (x == null) continue;
    const vs = ref.map(c => num(c.values?.[m.id])).filter(v => v != null).sort((a, b) => a - b);
    if (!vs.length) continue;
    const pct = vs.length >= w.minRef ? percentile(vs, x) : null;
    const rank = 1 + vs.filter(v => v > x).length;
    const side = pct == null ? null : pct < w.lowPct ? 'lo' : pct > w.highPct ? 'hi' : null;
    lines.push({ id: m.id, label: m.label, unit: m.unit, value: x, n: vs.length, pct, rank, median: quantile(vs, 0.5), p10: quantile(vs, 0.1), p90: quantile(vs, 0.9), side, words: side ? m[side] : null });
  }
  return { left: bench.clips.length - ref.length, lines };
}

const fmt = (id, v) => { const m = MEASURES.find(x => x.id === id); return v == null ? '–' : `${v.toFixed(m?.d ?? 1)}${m?.unit === '%' ? '%' : ''}`; };

/** A comparison as Markdown lines. */
export function compareLines(title, bench, res) {
  const out = [`## ${title} against ${bench.name} (${bench.count} clips${res.left ? `, ${res.left} left out: the clip itself` : ''})`, ''];
  if (!res.lines.length) return [...out, 'No measure in common with the reference set.', ''];
  out.push('| measure | this clip | percentile | reference median | middle 80% | reads as |', '|---|---|---|---|---|---|');
  for (const l of res.lines) {
    const unit = l.unit && l.unit !== '%' ? ` ${l.unit}` : '';
    const pct = l.pct == null ? `#${l.rank} of ${l.n} (too few for a percentile)` : `${ordinal(l.pct)} of ${l.n}`;
    out.push(`| ${l.label} | ${fmt(l.id, l.value)}${unit} | ${pct} | ${fmt(l.id, l.median)} | ${fmt(l.id, l.p10)} to ${fmt(l.id, l.p90)} | ${l.words ?? (l.pct == null ? '–' : 'typical')} |`);
  }
  const far = res.lines.filter(l => l.side), w = compareWeights(), mid = `middle ${w.highPct - w.lowPct}%`;
  out.push('', far.length ? `Outside the ${mid}: ${far.map(l => `${l.label} (${l.words}, ${ordinal(l.pct)})`).join('; ')}. Which side is better for this kind of video is the reader's call.` : `Every measure is inside the reference set's ${mid}.`, '');
  return out;
}

/** Split the verb's own flags from the options a watch takes. */
export function splitArgs(argv) {
  const own = { against: '', name: '' }, rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--against') own.against = argv[++i] ?? '';
    else if (argv[i] === '--name') own.name = argv[++i] ?? '';
    else rest.push(argv[i]);
  }
  return { own, rest };
}

const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
/** A finished batch (its folder or batch.json) or a benchmark file, as a benchmark; null when it is neither. */
export function readReference(p, name = '') {
  const abs = path.resolve(p);
  const file = fs.existsSync(abs) && fs.statSync(abs).isDirectory()
    ? ['benchmark.json', 'batch.json'].map(f => path.join(abs, f)).find(f => fs.existsSync(f))
    : /\.json$/i.test(abs) && fs.existsSync(abs) ? abs : null;
  if (!file) return null;
  const j = readJson(file);
  if (j.reelreader === 'benchmark') return j;
  if (Array.isArray(j.rows)) return makeBenchmark(j.rows, { name: name || j.title });
  throw new Error(`${p}: neither a benchmark.json nor a batch.json`);
}

/** Batch rows of a finished batch (folder or batch.json), or null. */
function readRows(p) {
  const abs = path.resolve(p);
  const f = fs.existsSync(abs) && fs.statSync(abs).isDirectory() ? path.join(abs, 'batch.json') : abs;
  if (!/\.json$/i.test(f) || !fs.existsSync(f)) return null;
  const j = readJson(f);
  return Array.isArray(j.rows) ? j.rows : null;
}

// A reference set needs numbers only: no pictures, pages or rate clips, so a folder of
// forty shorts is read at --metrics-only speed (R-120).
async function watchReference(source, opt, watchVideo, out, name) {
  const { runBatch } = await import('./watchbatch.mjs');
  const res = await runBatch(source, { ...opt, metricsOnly: true, rateClip: false, out: path.join(out, 'reference'), quiet: true }, watchVideo);
  return makeBenchmark(res.rows, { name: name || path.basename(path.resolve(source)) });
}

/** `reelreader benchmark` and `reelreader compare` (watch.mjs hands over parsed options). */
export async function command(verb, own, opt, watchVideo) {
  const scratch = path.join(os.tmpdir(), loadConfig().scratch);
  if (verb === 'benchmark') {
    if (!opt.input) throw new Error('reelreader benchmark <folder|playlist|list.txt|batch.json> [--name NAME] [--out DIR]');
    const out = path.resolve(opt.out || path.join(scratch, `benchmark-${refName(own.name || path.basename(path.resolve(opt.input))) || 'set'}`));
    fs.mkdirSync(out, { recursive: true });
    const bench = readReference(opt.input, own.name) ?? await watchReference(opt.input, opt, watchVideo, out, own.name);
    const file = path.join(out, 'benchmark.json');
    fs.writeFileSync(file, JSON.stringify(bench, null, 1) + '\n');
    if (!opt.quiet) console.log(`benchmark: ${bench.count} clips (${bench.name}) in ${file}`);
    return { bench, file };
  }
  if (!opt.input || !own.against) throw new Error('reelreader compare <video|link|batch folder> --against <benchmark.json|batch folder|folder of videos>');
  const out = path.resolve(opt.out || path.join(scratch, `compare-${refName(path.basename(opt.input)) || 'clip'}`));
  fs.mkdirSync(out, { recursive: true });
  let bench = readReference(own.against, own.name);
  if (!bench) {
    bench = await watchReference(own.against, opt, watchVideo, out, own.name);
    fs.writeFileSync(path.join(out, 'benchmark.json'), JSON.stringify(bench, null, 1) + '\n');
  }
  let clips = readRows(opt.input);
  if (!clips) {
    const { batchRow } = await import('./watchbatch.mjs');
    const r = await watchVideo(opt.input, { ...opt, out: path.join(out, 'clip'), quiet: true });
    clips = [batchRow(path.basename(opt.input), { input: opt.input }, r)];
  }
  const results = clips.filter(r => !r.error).map(r => {
    const skip = [r.key, r.input && path.basename(r.input)].filter(Boolean);
    const res = compareClip(measuresOf(r), bench, { skip });
    return { clip: r.key, ...res, md: compareLines(r.key, bench, res) };
  });
  const md = [`# Compared with ${bench.name}`, '', ...results.flatMap(r => r.md)];
  fs.writeFileSync(path.join(out, 'compare.md'), md.join('\n'));
  fs.writeFileSync(path.join(out, 'compare.json'), JSON.stringify({ against: bench.name, count: bench.count, clips: results.map(({ md: _, ...r }) => r) }, null, 1) + '\n');
  if (!opt.quiet) console.log([...md, `compare: ${path.join(out, 'compare.md')}`].join('\n'));
  return { out, bench, results };
}
