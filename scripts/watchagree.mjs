/**
 * Agreement with reference tools, for the watch tool (scripts/watch.mjs, PLAN R-78).
 *
 * What was asked: ChromaGlass checks its fluid against exact references
 * (a path tracer for the light, a published solver for the flow) and prints
 * how far it is from them. reelreader had nothing of the kind. Its cuts were
 * checked on one test clip with seven cuts, and its quality measures on made
 * pictures and on 36 rated clips, so nobody could say how its reads stand
 * against the tools a video person already trusts. This module is the
 * grader: give it what reelreader read and what a reference tool read, and
 * it says how closely they agree, with the same numbers the tools' own
 * papers use, so a reader can put ours beside theirs.
 *
 * Two kinds of agreement, because the reads are of two kinds:
 *
 *   1. Boundaries (cuts and dissolves). Shot-boundary papers (TRECVID, and
 *      TransNet V2's own tables) score a detector by precision, recall and F1
 *      against a key, each true boundary matched to at most one detection.
 *      A hard cut is a moment; a dissolve is a span, and different tools put
 *      its boundary at its start, its middle or its end, so a key's dissolve
 *      is a span [from, to] and any detection inside it, give or take the
 *      tolerance, is the match. The tolerance is in seconds (0.25 s by
 *      default, a little over seven frames at 30 fps): reelreader samples a
 *      few times a second and then puts each cut on its frame, and a test of
 *      to-the-frame placement belongs in watchshotstest, not here. Matching
 *      is one-to-one and nearest first, so a tool that fires twice on one
 *      cut gets one hit and one false alarm, as it should.
 *
 *   2. Scores (a quality measure against VMAF, against a learned quality
 *      model's score, or against the mean opinion scores a rated set
 *      publishes). Quality papers report Spearman's rho (SROCC), Pearson's r
 *      (PLCC) and often Kendall's tau; we print all three, and since our sets
 *      are small (tens of clips, not thousands) a bootstrap 95% interval for
 *      rho and a shuffled-scores p beside it, so a rho of 0.3 on 36 clips is
 *      not read as a result. When the scores come in groups (one source clip
 *      encoded at several qualities), rho is taken within each group and
 *      averaged by size, because a measure that tells the sources apart is
 *      not one that ranks the encodes of each.
 *
 * The reference tools themselves are never part of reelreader: they are the
 * user's own installs (PySceneDetect `scenedetect`, the TransNet V2 port
 * `transnetv2_pytorch`, Netflix's `vmaf` command), found on PATH and run
 * only by `reelreader agree run`. Their outputs are read from the files they
 * write, so a run made elsewhere (another machine, another version) is
 * graded the same way. A learned quality model such as DOVER (S-Lab
 * licence, non-commercial) is read from a CSV of its scores only: nothing of
 * it is fetched, run or shipped from here.
 *
 *   reelreader agree cuts --truth key.json --tol 0.25 ours/design.json sd.csv tn.csv
 *   reelreader agree scores table.csv --target mos [--group source]
 *   reelreader agree run clip.mp4 --out refs/ [--ref original.mp4 [--vmaf-model vmaf_v0.6.1.json]]
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const TOLERANCE = 0.25;
const DRAWS = 2000;

// --- boundaries ------------------------------------------------------------

/** A boundary as a span: a number t is the hard cut [t, t]; {from, to} or {t} as given. */
function asSpan(b) {
  if (typeof b === 'number') return { from: b, to: b };
  if (Array.isArray(b)) return { from: b[0], to: b[1] ?? b[0] };
  if (b && Number.isFinite(b.from)) return { from: b.from, to: Number.isFinite(b.to) ? b.to : b.from };
  if (b && Number.isFinite(b.t)) return { from: b.t, to: b.t };
  throw new Error(`not a boundary: ${JSON.stringify(b)}`);
}

/** A detection's distance from a key span: 0 inside it, else to its nearer end. */
function gap(t, s) { return t < s.from ? s.from - t : t > s.to ? t - s.to : 0; }

/**
 * Precision, recall and F1 of `found` (seconds) against `key` (seconds or
 * spans), matched one-to-one, nearest pairs first, within `tol` seconds.
 * `offsets` are found minus the matched span's nearer edge (0 inside it),
 * whose median says whether a tool places its cuts early or late.
 */
export function boundaryAgreement(found, key, { tol = TOLERANCE } = {}) {
  const spans = key.map(asSpan);
  const pairs = [];
  found.forEach((t, i) => spans.forEach((s, j) => { const d = gap(t, s); if (d <= tol + 1e-9) pairs.push({ i, j, d, off: t < s.from ? t - s.from : t > s.to ? t - s.to : 0 }); }));
  pairs.sort((a, b) => a.d - b.d || a.i - b.i);
  const usedF = new Set(), usedK = new Set(), offsets = [], missed = [], extra = [];
  for (const p of pairs) {
    if (usedF.has(p.i) || usedK.has(p.j)) continue;
    usedF.add(p.i); usedK.add(p.j); offsets.push(p.off);
  }
  spans.forEach((s, j) => { if (!usedK.has(j)) missed.push(s.from === s.to ? s.from : [s.from, s.to]); });
  found.forEach((t, i) => { if (!usedF.has(i)) extra.push(t); });
  const tp = usedK.size, fp = found.length - tp, fn = spans.length - tp;
  // An empty key met by no detections is full agreement, not 0/0.
  const precision = found.length ? tp / found.length : (spans.length ? 0 : 1);
  const recall = spans.length ? tp / spans.length : (found.length ? 0 : 1);
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, fp, fn, precision, recall, f1, offset: median(offsets), missed, extra };
}

/** Totals over several clips: the counts are summed and P/R/F1 taken from the sums (micro), as the papers do. */
export function pooled(results) {
  const tp = results.reduce((s, r) => s + r.tp, 0), fp = results.reduce((s, r) => s + r.fp, 0), fn = results.reduce((s, r) => s + r.fn, 0);
  const precision = tp + fp ? tp / (tp + fp) : (fn ? 0 : 1), recall = tp + fn ? tp / (tp + fn) : (fp ? 0 : 1);
  return { tp, fp, fn, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
}

/**
 * The cuts in a file any of the tools wrote, as seconds from the clip's start:
 *  - reelreader's design.json (each shot's start after the first),
 *  - PySceneDetect's `list-scenes` CSV (a timecode line, then a table with "Start Time (seconds)"),
 *  - the TransNet V2 port's CSV ("start_time" column) or the original's `.scenes.txt`
 *    (start and end frame a line, which needs `fps`),
 *  - a key: JSON {cuts:[…]} or [...] of seconds or spans, or plain text, one time a line.
 * A shot that starts at 0 is the clip's start, not a cut.
 */
export function readCuts(file, { fps = null } = {}) {
  const text = fs.readFileSync(file, 'utf8');
  const name = path.basename(file);
  const after0 = xs => xs.filter(t => (typeof t === 'number' ? t : asSpan(t).from) > 1e-6);
  if (/\.json$/i.test(name)) {
    const j = JSON.parse(text);
    if (j?.shots?.shots) return { tool: 'reelreader', cuts: after0(j.shots.shots.map(s => s.start)), kinds: j.shots.shots.slice(1).map(s => s.startsWith) };
    const list = Array.isArray(j) ? j : j.cuts;
    if (Array.isArray(list)) return { tool: j.tool ?? 'key', cuts: after0(list) };
    throw new Error(`${file}: no shots and no cuts`);
  }
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const head = i => lines[i].split(',').map(s => s.trim());
  const hi = lines.findIndex(l => /Start Time \(seconds\)/.test(l));
  if (hi >= 0) {
    const col = head(hi).indexOf('Start Time (seconds)');
    return { tool: 'pyscenedetect', cuts: after0(lines.slice(hi + 1).map(l => Number(l.split(',')[col])).filter(Number.isFinite)) };
  }
  if (/^shot_id,/.test(lines[0] ?? '')) {
    const col = head(0).indexOf('start_time');
    return { tool: 'transnetv2', cuts: after0(lines.slice(1).map(l => Number(l.split(',')[col])).filter(Number.isFinite)) };
  }
  if (lines.length && lines.every(l => /^\d+\s+\d+$/.test(l.trim()))) {
    if (!fps) throw new Error(`${file}: frame pairs need --fps`);
    return { tool: 'transnetv2', cuts: after0(lines.map(l => Number(l.trim().split(/\s+/)[0]) / fps)) };
  }
  if (lines.every(l => Number.isFinite(Number(l.trim())))) return { tool: 'key', cuts: after0(lines.map(Number)) };
  throw new Error(`${file}: not a cut list this reads (reelreader design.json, PySceneDetect CSV, TransNet V2 CSV or scenes.txt, a key)`);
}

// --- scores ----------------------------------------------------------------

function median(xs) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function ranks(xs) {
  const idx = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

/** Pearson's r (PLCC), null when either side does not vary. */
export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i] - mx, b = ys[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

/** Spearman's rho (SROCC): Pearson's r of the ranks, ties averaged. */
export function spearmanRho(xs, ys) { return xs.length < 3 ? null : pearson(ranks(xs), ranks(ys)); }

/** Kendall's tau-b, ties counted on either side. */
export function kendall(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  let c = 0, d = 0, tx = 0, ty = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = Math.sign(xs[i] - xs[j]), b = Math.sign(ys[i] - ys[j]);
    if (a === 0 && b === 0) continue;
    if (a === 0) tx++; else if (b === 0) ty++; else if (a === b) c++; else d++;
  }
  const den = Math.sqrt((c + d + tx) * (c + d + ty));
  return den ? (c - d) / den : null;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** rho within each group of 3 or more, averaged by size; plain rho when there are no groups. */
function groupedRho(xs, ys, gs) {
  if (!gs) return spearmanRho(xs, ys);
  const by = new Map();
  xs.forEach((x, i) => { const g = gs[i]; if (!by.has(g)) by.set(g, []); by.get(g).push(i); });
  let s = 0, n = 0;
  for (const idx of by.values()) {
    if (idx.length < 3) continue;
    const r = spearmanRho(idx.map(i => xs[i]), idx.map(i => ys[i]));
    if (r == null) continue;
    s += r * idx.length; n += idx.length;
  }
  return n ? s / n : null;
}

/**
 * How closely `xs` ranks like `ys`: n, rho (within groups when `groups` is
 * given), Kendall's tau and Pearson's r over all, a bootstrap 95% interval
 * for rho (groups resampled whole when there are groups) and a two-sided
 * shuffled-scores p (scores shuffled within groups). Pairs with a missing
 * side are left out.
 */
export function scoreAgreement(xs, ys, { groups = null, draws = DRAWS, seed = 1 } = {}) {
  const keep = xs.map((x, i) => i).filter(i => Number.isFinite(xs[i]) && Number.isFinite(ys[i]));
  const X = keep.map(i => xs[i]), Y = keep.map(i => ys[i]), G = groups ? keep.map(i => groups[i]) : null;
  const n = X.length;
  const rho = groupedRho(X, Y, G);
  if (rho == null) return { n, rho: null, tau: null, plcc: null, lo: null, hi: null, p: null };
  const rand = rng(seed), boots = [];
  const units = G ? [...new Set(G)].map(g => keep.map((_, k) => k).filter(k => G[k] === g)) : X.map((_, k) => [k]);
  for (let d = 0; d < draws; d++) {
    const pick = [];
    for (let u = 0; u < units.length; u++) pick.push(...units[Math.floor(rand() * units.length)]);
    const r = groupedRho(pick.map(k => X[k]), pick.map(k => Y[k]), G ? pick.map((k, m) => `${G[k]}#${m < 0 ? 0 : pick.slice(0, m).filter(q => q === k).length}`) : null);
    if (r != null) boots.push(r);
  }
  boots.sort((a, b) => a - b);
  const q = f => boots.length ? boots[Math.min(boots.length - 1, Math.floor(f * boots.length))] : null;
  let hits = 0;
  const sh = Y.slice(), by = units;
  for (let d = 0; d < draws; d++) {
    for (const list of by) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [sh[list[i]], sh[list[j]]] = [sh[list[j]], sh[list[i]]]; }
    if (!G) for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
    const r = groupedRho(X, sh, G);
    if (r != null && Math.abs(r) >= Math.abs(rho) - 1e-12) hits++;
  }
  return { n, rho, tau: kendall(X, Y), plcc: pearson(X, Y), lo: q(0.025), hi: q(0.975), p: (hits + 1) / (draws + 1) };
}

/** A CSV or TSV table as rows of strings keyed by its header. */
export function readTable(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.trim());
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const head = lines[0].split(sep).map(s => s.trim());
  return lines.slice(1).map(l => { const v = l.split(sep); return Object.fromEntries(head.map((h, i) => [h, (v[i] ?? '').trim()])); });
}

/** Every numeric column of `rows` against `target`, strongest |rho| first. */
export function tableAgreement(rows, target, { group = null, draws = DRAWS, skip = [] } = {}) {
  const num = v => (v === '' || v == null ? NaN : Number(v));
  const cols = Object.keys(rows[0] ?? {}).filter(c => c !== target && c !== group && !skip.includes(c)
    && rows.filter(r => Number.isFinite(num(r[c]))).length >= 3);
  const ys = rows.map(r => num(r[target])), gs = group ? rows.map(r => r[group]) : null;
  return cols.map(c => ({ column: c, ...scoreAgreement(rows.map(r => num(r[c])), ys, { groups: gs, draws }) }))
    .sort((a, b) => Math.abs(b.rho ?? 0) - Math.abs(a.rho ?? 0));
}

/** The VMAF score of a libvmaf JSON log (`vmaf --json -o` or ffmpeg's libvmaf log_fmt=json): the pooled mean. */
export function readVmaf(file) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const pooled = j.pooled_metrics?.vmaf?.mean ?? j['VMAF score'] ?? j.aggregate?.VMAF_score;
  if (Number.isFinite(pooled)) return pooled;
  const fr = (j.frames ?? []).map(f => f.metrics?.vmaf).filter(Number.isFinite);
  if (fr.length) return fr.reduce((a, b) => a + b, 0) / fr.length;
  throw new Error(`${file}: no VMAF score`);
}

// --- printing --------------------------------------------------------------

const f2 = x => (x == null ? '–' : x.toFixed(2));
const f3 = x => (x == null ? '–' : x.toFixed(3));

export function cutLines(rows, tol) {
  return [`| read | P | R | F1 | hits | false | missed | median offset (s) |`, `|---|---|---|---|---|---|---|---|`,
    ...rows.map(r => `| ${r.name} | ${f2(r.precision)} | ${f2(r.recall)} | ${f2(r.f1)} | ${r.tp} | ${r.fp} | ${r.fn} | ${r.offset == null ? '–' : r.offset.toFixed(3)} |`),
    '', `Matched one-to-one within ${tol} s; a dissolve in the key matches anywhere inside its span.`];
}

export function scoreLines(rows, target) {
  return [`| measure | n | rho | 95% | p | tau | PLCC |`, `|---|---|---|---|---|---|---|`,
    ...rows.map(r => `| ${r.column} | ${r.n} | ${f2(r.rho)} | ${f2(r.lo)} to ${f2(r.hi)} | ${f3(r.p)} | ${f2(r.tau)} | ${f2(r.plcc)} |`),
    '', `Against ${target}: Spearman's rho (within groups when grouped), a bootstrap 95% interval, a two-sided shuffled p, Kendall's tau-b and Pearson's r over all.`];
}

// --- running the reference tools ------------------------------------------

function has(cmd, args = ['--help']) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return !r.error;
}

/**
 * Run whichever reference tools are installed on one clip and leave their
 * files in `out`: PySceneDetect's content and adaptive detectors, TransNet V2
 * (the `transnetv2_pytorch` port, MIT), and with `ref` (the original the clip
 * was encoded from) Netflix's `vmaf` on both as Y4M through ffmpeg. Returns
 * what ran and what was missing, so a missing tool is said, not silent.
 */
export function runReferences(clip, out, { ref = null, ff = 'ffmpeg', python = 'python3', vmafModel = null } = {}) {
  fs.mkdirSync(out, { recursive: true });
  const ran = [], missing = [];
  const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(' ')}: ${(r.stderr || '').trim().split('\n').at(-1)}`); return r; };
  if (has('scenedetect', ['version'])) {
    for (const d of ['content', 'adaptive']) { run('scenedetect', ['-q', '-i', clip, '-o', out, `detect-${d}`, 'list-scenes', '-f', `pyscenedetect-${d}.csv`]); ran.push(`pyscenedetect-${d}.csv`); }
  } else missing.push('PySceneDetect (pip install scenedetect opencv-python-headless)');
  if (spawnSync(python, ['-c', 'import transnetv2_pytorch'], { encoding: 'utf8' }).status === 0) {
    run(python, ['-m', 'transnetv2_pytorch', clip, '--device', 'cpu', '--output', path.join(out, 'transnetv2.csv'), '--no-progress-bar', '-q']); ran.push('transnetv2.csv');
  } else missing.push('TransNet V2 (pip install transnetv2-pytorch)');
  if (ref) {
    if (has('vmaf', ['--version'])) {
      const a = path.join(out, 'ref.y4m'), b = path.join(out, 'dist.y4m');
      // Both at the original's size and frame rate, 8-bit 4:2:0, as VMAF's own models were trained.
      const probe = run(ff, ['-hide_banner', '-i', ref, '-frames:v', '1', '-f', 'null', '-']).stderr ?? '';
      const size = (probe.match(/, (\d{2,5})x(\d{2,5})/) ?? []).slice(1, 3).join(':') || '-1:-1';
      run(ff, ['-y', '-v', 'error', '-i', ref, '-pix_fmt', 'yuv420p', '-f', 'yuv4mpegpipe', a]);
      run(ff, ['-y', '-v', 'error', '-i', clip, '-vf', `scale=${size}:flags=bicubic`, '-pix_fmt', 'yuv420p', '-f', 'yuv4mpegpipe', b]);
      // The model: the built-in vmaf_v0.6.1 (Homebrew's and most packaged builds have it), or a
      // model file for a build made without built-in models (`vmafModel`, or $REELREADER_VMAF_MODEL).
      const model = vmafModel ?? process.env.REELREADER_VMAF_MODEL;
      run('vmaf', ['-r', a, '-d', b, '--json', '-o', path.join(out, 'vmaf.json'), '-q', '-m', model ? `path=${model}` : 'version=vmaf_v0.6.1']);
      fs.rmSync(a); fs.rmSync(b); ran.push('vmaf.json');
    } else missing.push("VMAF (Netflix's vmaf command, built from github.com/Netflix/vmaf)");
  }
  return { ran, missing };
}

// --- the command -----------------------------------------------------------

export async function command(argv) {
  const [what, ...rest] = argv;
  const flags = {}, files = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) flags[a.slice(2)] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
    else files.push(a);
  }
  if (what === 'cuts') {
    const tol = flags.tol ? Number(flags.tol) : TOLERANCE, fps = flags.fps ? Number(flags.fps) : null;
    const reads = files.map(f => ({ file: f, ...readCuts(f, { fps }) }));
    const key = flags.truth ? readCuts(flags.truth, { fps }).cuts : reads[0]?.cuts;
    if (!key) { console.error('agree cuts: give --truth <key> or at least two reads'); return 2; }
    const rows = (flags.truth ? reads : reads.slice(1)).map(r => ({ name: `${r.tool} (${path.basename(r.file)})`, ...boundaryAgreement(r.cuts, key, { tol }) }));
    console.log(`Against ${flags.truth ? path.basename(flags.truth) : `${reads[0].tool}'s read`}: ${key.length} boundaries.\n`);
    console.log(cutLines(rows, tol).join('\n'));
    return 0;
  }
  if (what === 'scores') {
    if (!files[0] || !flags.target) { console.error('agree scores: give a table and --target <column>'); return 2; }
    const rows = readTable(files[0]);
    const skip = typeof flags.skip === 'string' ? flags.skip.split(',') : [];
    console.log(scoreLines(tableAgreement(rows, flags.target, { group: flags.group ?? null, skip }), flags.target).join('\n'));
    return 0;
  }
  if (what === 'run') {
    if (!files[0]) { console.error('agree run: give a clip'); return 2; }
    const out = flags.out ?? `${files[0]}.refs`;
    const { ran, missing } = runReferences(files[0], out, { ref: flags.ref ?? null, vmafModel: flags['vmaf-model'] ?? null });
    console.log(`wrote ${ran.length ? ran.join(', ') : 'nothing'} in ${out}`);
    if (missing.length) console.log(`not installed: ${missing.join('; ')}`);
    return 0;
  }
  console.error('reelreader agree cuts|scores|run (see scripts/watchagree.mjs)');
  return 2;
}
