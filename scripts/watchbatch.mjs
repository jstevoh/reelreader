/**
 * Batch runs (PLAN 47p-5): watch a folder of videos, a playlist or a list of
 * links as one run, rank them in one table, and write the page a person rates
 * them on; and the two steps that follow a rating round, the refit and the
 * notes' themes. Beside watch.mjs, which reaches it through `--batch`,
 * `--refit` and `--notes` and hands it watchVideo.
 *
 *   reelreader --batch ~/takes [--rank score|colour|motion|pace|beat] [--out DIR]
 *   reelreader --batch https://www.youtube.com/playlist?list=…
 *   reelreader --batch links.txt          (one file or link a line; # comments)
 *   reelreader --batch ~/takes --jobs 3    (three clips at once; the same files as one by one)
 *   reelreader --batch ~/takes --no-rate-clip   (the table and data only: no rate.mp4 a clip)
 *   reelreader --refit [ratings.json]     (merge it into the library's, fit, report)
 *   reelreader --notes [ratings.json]     (what the notes keep saying)
 *
 * Why one table. Watching one film tells a person about that film; the
 * questions people bring a folder to are comparative (which of my takes is
 * strongest, which edit cuts faster, which grade drifts), and twenty
 * summaries side by side answer none of them. The table is ranked by one
 * measure, said in its heading, so the ranking is never a mystery score:
 * `score` (the report card's mean, the default when every clip has a card:
 * liquid footage, or any footage once the card is fitted to the person's
 * ratings), `colour` (colourfulness, the default otherwise), `motion`
 * (median change between samples), `pace` (cuts a minute) or `beat` (the
 * share of hard cuts on a beat). A clip that could not be watched keeps its
 * row, with the reason, at the bottom.
 *
 * Every clip is watched exactly as a single run watches it (same reads, same
 * folder of files, its own report.html), into `<out>/<key>/`, and the batch
 * adds batch.md, batch.csv and batch.json (every row with its measures),
 * index.html (the table, linking each clip's report) and rate.html
 * (watchrate.mjs). For the rating page each clip's watched window is copied
 * small (rate.mp4, H.264 at 640 px, which every browser plays, where the
 * source may be an MKV a phone will not open).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, useConfig } from './watchconfig.mjs';
import { findYtDlp } from './watchtools.mjs';
import { libraryDirs, libraryForKeep, refName } from './watchrefs.mjs';
import { cardMetrics, loadRatings } from './watchcard.mjs';
import { asRatings, cardScore, mergeRatings, refit, writeFit } from './watchfit.mjs';
import { clipThemes, noteThemes, themeLines } from './watchnotes.mjs';
import { dataUri, esc, renderPage } from './watchreport.mjs';
import { ratePage } from './watchrate.mjs';
import { tonePre, toneKind, late } from './watchhdr.mjs';

export const VIDEO_EXT = /\.(mp4|m4v|mov|mkv|webm|avi|mpg|mpeg|ts|mts|ogv)$/i;
const RANKS = {
  score: { label: 'report card score (mean of graded canons)', get: r => r.score, desc: true },
  colour: { label: 'colourfulness', get: r => r.colourfulness, desc: true },
  motion: { label: 'median motion', get: r => r.motion, desc: true },
  pace: { label: 'cuts a minute', get: r => r.cutsPerMin, desc: true },
  beat: { label: 'share of hard cuts on a beat', get: r => (r.onBeat?.of ? r.onBeat.on / r.onBeat.of : null), desc: true },
};
// Every option a single run takes that should reach each clip of the batch. `faces` was
// missing until a user's offline batch with --no-faces still ran the face detector (and
// tried to download its model) on every clip: an option the command line accepts and the
// batch drops is a silent lie, so the batch test (i) checks each of these arrives.
/** The sampling rate a batch watches every clip at when --rate is not given (R-121). */
export const BATCH_RATE = 4;
export const PASS = ['frames', 'perSheet', 'rate', 'from', 'to', 'crop', 'noAutocrop', 'settings', 'config', 'liquid', 'report', 'faces', 'expressions', 'text', 'frameExact', 'metricsOnly', 'cadence', 'blink', 'hits', 'texture', 'waves', 'structure', 'cadenceMaxSec', 'ffmpegThreads', 'hwaccel', 'toneMap', 'cuts'];

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

const ytdlp = findYtDlp;

/**
 * What a batch source holds, as [{ input, name }]: a folder's videos (sorted
 * by name, not into its subfolders), a list file's lines, or a playlist's
 * entries (yt-dlp's flat listing, which reads the playlist page without
 * fetching any video). A single video link is a batch of one.
 */
export function batchItems(source, { listPlaylist = defaultPlaylist } = {}) {
  if (/^https?:\/\//i.test(source)) return listPlaylist(source);
  if (!fs.existsSync(source)) throw new Error(`--batch: ${source} is not a folder, a list file or a link`);
  const st = fs.statSync(source);
  if (st.isDirectory()) {
    return fs.readdirSync(source).filter(f => VIDEO_EXT.test(f) && fs.statSync(path.join(source, f)).isFile()).sort()
      .map(f => ({ input: path.join(source, f), name: f.replace(/\.[^.]+$/, '') }));
  }
  const base = path.dirname(path.resolve(source));
  return fs.readFileSync(source, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .map(l => (/^https?:\/\//i.test(l) ? { input: l, name: null } : { input: path.resolve(base, l), name: path.basename(l).replace(/\.[^.]+$/, '') }));
}

function defaultPlaylist(url) {
  const y = ytdlp();
  if (!y) throw new Error('--batch with a link needs yt-dlp (`brew install yt-dlp`, `winget install yt-dlp.yt-dlp`, or `python3 -m pip install "yt-dlp[default]"`)');
  const r = spawnSync(y[0], [...y.slice(1), '--flat-playlist', '--dump-single-json', '--no-warnings', url], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 5 * 60_000 });
  if (r.status !== 0) throw new Error(`--batch: yt-dlp could not list ${url}: ${(r.stderr || '').trim().split('\n').slice(-2).join(' ')}`);
  const j = JSON.parse(r.stdout);
  const entries = Array.isArray(j.entries) ? j.entries : [j];
  return entries.map(e => ({ input: e.webpage_url || e.url || (e.id && j.extractor_key === 'Youtube' ? `https://www.youtube.com/watch?v=${e.id}` : e.url), name: e.title || e.id || null })).filter(e => e.input);
}

/** Unique folder names for the clips, from their names (or links). */
export function clipKeys(items) {
  const seen = new Map();
  return items.map((it, i) => {
    const base = refName(it.name || it.input.replace(/^https?:\/\/(www\.)?/, '')) || `clip-${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    return n > 1 ? `${base}-${n}` : base;
  });
}

/** The watched window as a small H.264 copy for the rating page. */
export function rateClip({ ff, file, from, span, out, hasAudio }) {
  const enc = spawnSync(ff, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '';
  const video = /^\s*V\S*\s+libx264\s/m.test(enc) ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p'] : ['-c:v', 'mpeg4', '-q:v', '6'];
  const f = path.join(out, 'rate.mp4');
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(from), '-i', file, '-t', String(span),
    '-vf', late(`${tonePre(toneKind(ff, file))}scale='min(640,iw)':-2`), ...video, ...(hasAudio ? ['-c:a', 'aac', '-b:a', '96k'] : ['-an']), '-movflags', '+faststart', f]);
  return r.status === 0 && fs.existsSync(f) ? f : null;
}

/** A picture small enough for a page of twenty clips: JPEG, at most 960 px wide. */
function smallJpeg(file, ff, width = 960) {
  if (!file || !fs.existsSync(file)) return null;
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `scale='min(${width},iw)':-2`, '-frames:v', '1', '-q:v', '5', '-f', 'mjpeg', 'pipe:1'], { maxBuffer: 32 * 1024 * 1024 });
  return r.status === 0 && r.stdout?.length ? `data:image/jpeg;base64,${r.stdout.toString('base64')}` : dataUri(file, null, { jpeg: false });
}

/**
 * What a clip measures, for setting two clips side by side: the report card's
 * figures, and the reads a round of duels asked for, which no card grades (R-316).
 */
export const clipReads = r => ({
  ...cardMetrics(r),
  linearity: r.design?.coherence?.med ?? null,
  flowSpeed: r.movement?.liquid?.speed ?? null, movementKinds: r.movement?.kinds?.kinds ?? null, sliding: r.movement?.kinds?.slide ?? null,
  swell: r.waves?.swell ?? null, turnback: r.waves?.turnback ?? null,
  textured: r.texture?.cover ?? null, grain: r.texture?.grain ?? null, fineness: r.texture?.fine ?? null,
  blinking: r.blink?.found == null ? null : r.blink.found ? r.blink.depth : 0,
  hitLift: r.hits && !r.hits.error && !r.hits.few ? r.hits.lift : null, hitSize: r.hits && !r.hits.error && !r.hits.few ? r.hits.size : null,
});

/** One clip's row of the table, from its watchVideo result. */
export function batchRow(key, item, r) {
  const motions = r.rows.filter((x, k) => k > 0 && !x.cut && !x.fade).map(x => x.motion).sort((a, b) => a - b);
  return {
    key, input: item.input, title: item.name || key, out: r.out,
    readAs: r.mode?.liquid ? 'liquid' : 'general',
    from: r.rows[0]?.t ?? 0, span: r.span,
    shots: r.shots?.count ?? null, avgShot: r.shots?.avg ?? null, onBeat: r.shots?.onBeat ?? null, bpm: r.shots?.beat?.bpm ?? null,
    cutsPerMin: r.shape?.cutsPerMin ?? null,
    colourfulness: r.design?.colourfulness?.med ?? null,
    motion: motions.length ? motions[motions.length >> 1] : null,
    score: cardScore(r.card), verdict: r.card?.verdict ?? null,
    best: r.best ? { from: r.best.from, to: r.best.to } : null,
    // The repetition read (R-123), so a benchmark can place a loop among loops (R-130).
    uniqueShare: r.repetition?.uniqueFrameShare ?? null, loopScore: r.repetition?.loopScore ?? null,
    read: clipReads(r),
    // The flow read (watchphysics.mjs), so a benchmark can place a liquid take among real
    // shows on how it moves and not only on how it is cut (R-376): cardMetrics carries
    // lifetime and the detail spectrum, and these are the rest of what the physics section
    // and the REAL_SHOWS rows hold. A general clip has them too; a clip whose flow could not
    // be read (too short, too thin a crop) has nulls, and compare skips a null.
    physics: physicsRow(r.design?.physics),
  };
}

const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** The flow read's own numbers for a batch row (the REAL_SHOWS columns but lifetime and spectrum, which the card carries). */
export function physicsRow(p) {
  if (!p || typeof p !== 'object') return null;
  return { own: fin(p.own?.med), carried: fin(p.carried?.med), turnover: fin(p.turnover), wholeShare: fin(p.wholeShare) };
}

/** Sort rows by a rank key (failed rows and rows without the measure last); returns [rows, key, label]. */
export function rankRows(rows, want = '') {
  const ok = rows.filter(r => !r.error);
  const key = want && RANKS[want] ? want : ok.length && ok.every(r => r.score != null) ? 'score' : 'colour';
  const { get, label } = RANKS[key];
  const sorted = [...rows].sort((a, b) => {
    const va = a.error ? null : get(a), vb = b.error ? null : get(b);
    if (va == null && vb == null) return a.key.localeCompare(b.key);
    if (va == null) return 1;
    if (vb == null) return -1;
    return vb - va || a.key.localeCompare(b.key);
  });
  return [sorted, key, label];
}

const f1 = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
const beatCell = r => (r.onBeat?.of ? `${r.onBeat.on}/${r.onBeat.of} (chance ${(r.onBeat.chance * 100).toFixed(0)}%)` : r.bpm ? 'no cuts' : '–');

/** The table as Markdown lines (batch.md and the command line). */
export function tableLines(rows, { key, label, ratings = null, themes = [] }) {
  const you = ratings && rows.some(r => typeof ratings[r.key]?.overall === 'number');
  const head = ['#', 'clip', 'read as', 'watched', 'shots (avg s)', 'cuts on a beat', 'score', 'colourful', 'motion', ...(you ? ['you'] : []), ...(themes.length ? ['notes'] : [])];
  const lines = [`Ranked by ${label}${key === 'score' ? '' : ` (--rank ${key})`}.`, '', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  rows.forEach((r, i) => {
    if (r.error) { lines.push(`| ${i + 1} | ${r.key} | could not be watched: ${r.error.replace(/\|/g, '/').split('\n')[0].slice(0, 120)} |${' |'.repeat(head.length - 3)}`); return; }
    lines.push(`| ${[i + 1, r.key, r.readAs, `${f1(r.span, 0)} s`, r.shots == null ? '–' : `${r.shots} (${f1(r.avgShot)})`, beatCell(r), f1(r.score), f1(r.colourfulness, 0), f1(r.motion, 2),
      ...(you ? [ratings[r.key]?.overall ?? ''] : []), ...(themes.length ? [clipThemes(themes, r.key).join(', ')] : [])].join(' | ')} |`);
  });
  return lines;
}

/** Write batch.md, batch.csv, batch.json, index.html and rate.html into `out`. */
export function writeBatch({ out, title, rows, rank = '', ratings = null, ff, group = '' }) {
  const [sorted, key, label] = rankRows(rows, rank);
  const themes = ratings ? noteThemes(Object.fromEntries(Object.entries(ratings).filter(([k]) => rows.some(r => r.key === k)))) : [];
  const md = [`# ${title}`, '', `${rows.length} clips, ${rows.filter(r => r.error).length} could not be watched.`, '', ...tableLines(sorted, { key, label, ratings, themes }), '',
    ...(themes.length ? ['## What your notes keep saying', '', ...themeLines(themes), ''] : []),
    'Each clip has its own folder here with its report.html. Rate them on rate.html, then `--refit` with the ratings.json it saves.'];
  fs.writeFileSync(path.join(out, 'batch.md'), md.join('\n') + '\n');
  const q = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = ['rank,clip,input,read_as,from_s,span_s,shots,avg_shot_s,cuts_on_beat,hard_cuts,beat_chance,bpm,cuts_per_min,score,colourfulness,motion,error',
    ...sorted.map((r, i) => [i + 1, r.key, r.input, r.readAs, r.from?.toFixed(2), r.span?.toFixed(2), r.shots, r.avgShot?.toFixed(2), r.onBeat?.on, r.onBeat?.of, r.onBeat?.chance?.toFixed(3),
      r.bpm?.toFixed(1), r.cutsPerMin?.toFixed(2), r.score?.toFixed(2), r.colourfulness?.toFixed(1), r.motion?.toFixed(3), r.error?.split('\n')[0]].map(q).join(','))];
  fs.writeFileSync(path.join(out, 'batch.csv'), csv.join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'batch.json'), JSON.stringify({ title, rankedBy: key, rows: sorted.map(({ out: o, ...r }) => ({ ...r, folder: o ? path.basename(o) : null })) }, null, 1) + '\n');
  // index.html: the table with each clip's report linked, on the shared shell.
  const cells = sorted.map((r, i) => r.error
    ? `<tr><td>${i + 1}</td><td>${esc(r.key)}</td><td colspan="7">could not be watched: ${esc(r.error.split('\n')[0])}</td></tr>`
    : `<tr><td>${i + 1}</td><td><a href="${esc(encodeURI(`${r.key}/report.html`))}">${esc(r.key)}</a></td><td>${esc(r.readAs)}</td><td>${f1(r.span, 0)} s</td><td>${r.shots ?? '–'}${r.avgShot != null ? ` (${f1(r.avgShot)} s)` : ''}</td><td>${esc(beatCell(r))}</td><td>${f1(r.score)}</td><td>${f1(r.colourfulness, 0)}</td><td>${f1(r.motion, 2)}</td></tr>`).join('');
  const index = renderPage({ title, meta: [esc(`${rows.length} clips, ranked by ${label}`)], sections: [
    { id: 'table', title: 'Ranked', html: `<div class="scroll"><table><thead><tr><th>#</th><th>clip</th><th>read as</th><th>watched</th><th>shots</th><th>cuts on a beat</th><th>score</th><th>colourful</th><th>motion</th></tr></thead><tbody>${cells}</tbody></table></div><p><a href="rate.html">Rate these clips</a> to build your own eval set.</p>` },
    ...(themes.length ? [{ id: 'notes', title: 'What your notes keep saying', html: `<ul>${themeLines(themes).map(l => `<li>${esc(l.replace(/^- /, '').replace(/\*\*/g, ''))}</li>`).join('')}</ul>` }] : []),
  ], footer: 'Made by reelreader. Each clip\'s own page is in its folder beside this one.' });
  fs.writeFileSync(path.join(out, 'index.html'), index);
  const clips = sorted.filter(r => !r.error && r.rateClip).map(r => ({ key: r.key, title: r.title, video: `${r.key}/rate.mp4`, from: r.from, span: r.span,
    timeline: smallJpeg(path.join(r.out, 'timeline.png'), ff, 1200), sheet: smallJpeg(path.join(r.out, 'sheet-1.png'), ff), read: r.read, group: group || null }));
  const prior = ratings ? Object.fromEntries(Object.entries(ratings).filter(([k]) => clips.some(c => c.key === k))) : {};
  fs.writeFileSync(path.join(out, 'rate.html'), ratePage({ title: `Rate: ${title}`, id: `${refName(title)}-${clips.length}`, clips, prior, meta: [esc(`${clips.length} clips`)] }));
  return { md, themes, sorted, key };
}

/** One clip of a batch, watched and made its row: a job of runBatch's, here or in a process of its own (watchworker.mjs). */
export async function clipRow({ item, key, options, ff, rateClip: copy }, watchVideo) {
  const r = await watchVideo(item.input, options);
  const row = batchRow(key, item, r);
  if (copy) row.rateClip = rateClip({ ff, file: r.file, from: row.from, span: row.span, out: options.out, hasAudio: !!r.pr?.audio });
  return row;
}

/**
 * The batch run: watch every item into its own folder, copy its window for
 * the rating page, and write the batch's files. `watchVideo` is watch.mjs's;
 * `opt` the command line's options. `opt.jobs` over 1 reads that many clips at
 * once (--jobs N, R-117), each in its own process and by watch.mjs itself, so a
 * `watchVideo` of the caller's own is used only when the clips go one by one.
 */
export async function runBatch(source, opt, watchVideo, { ff, listPlaylist } = {}) {
  ff ??= (await import('./watch.mjs')).findFfmpeg();
  const items = batchItems(source, { listPlaylist });
  if (!items.length) throw new Error(`--batch: no videos in ${source}`);
  const title = /^https?:/.test(source) ? source.replace(/^https?:\/\/(www\.)?/, '').slice(0, 80) : path.basename(path.resolve(source));
  const out = path.resolve(opt.out || path.join(os.tmpdir(), loadConfig().scratch, `batch-${refName(title) || 'run'}`));
  fs.mkdirSync(out, { recursive: true });
  const keys = clipKeys(items), rows = [];
  const pass = Object.fromEntries(PASS.filter(k => opt[k] != null && opt[k] !== '').map(k => [k, opt[k]]));
  // One rate for every clip unless --rate says otherwise (R-121): a single watch picks its rate
  // from the clip's length (ten a second for a short clip, two at ten minutes), and motion is
  // the change between samples, so a batch of short and long clips ranked by motion was partly
  // ranked by length. Four a second is what `film` and the footage study watch at.
  if (!(pass.rate > 0)) pass.rate = BATCH_RATE;
  const say = i => { if (!opt.quiet) console.log(`[${i + 1}/${items.length}] ${keys[i]}`); };
  // --no-rate-clip: someone who wants only batch.csv and batch.json for a corpus skips one
  // re-encode a clip; rate.html then lists no clips to play, and says nothing false.
  // --metrics-only writes no video, the batch's rate clip included (R-120).
  const jobs = items.map((item, i) => ({ kind: 'batch', item, key: keys[i], options: { ...pass, out: path.join(out, keys[i]), quiet: true }, ff, rateClip: opt.rateClip !== false && !opt.metricsOnly }));
  const failed = (i, message) => ({ key: keys[i], input: items[i].input, title: items[i].name || keys[i], error: message });
  if (opt.jobs > 1 && items.length > 1) {
    // Rows go in the clips' order whichever is done first, so every file the batch writes is the
    // serial run's (R-117). The clips are read by watch.mjs's own watchVideo, in the processes.
    const { runJobs } = await import('./watchworker.mjs');
    for (const [i, r] of (await runJobs(jobs, { n: opt.jobs, onStart: say })).entries()) rows.push(r.error ? failed(i, r.error.message) : r.value);
    // A clip read here leaves the batch's config in force for the ratings below; so must this.
    try { useConfig(pass.config || null); } catch { /* each clip's row says so */ }
  } else for (const [i, job] of jobs.entries()) {
    say(i);
    try { rows.push(await clipRow(job, watchVideo)); } catch (e) { rows.push(failed(i, e?.message ?? String(e))); }
  }
  const { ratings } = loadRatings();
  const res = writeBatch({ out, title, rows, rank: opt.rank, ratings, ff, group: opt.group });
  if (!opt.quiet) console.log([...res.md, '', `batch: ${path.join(out, 'batch.md')}`, `table: ${path.join(out, 'index.html')}`, `rate: ${path.join(out, 'rate.html')}`].join('\n'));
  return { out, rows: res.sorted, rankedBy: res.key, themes: res.themes };
}

/**
 * `--refit [file]`: merge the file (if given) into the library's ratings.json,
 * fit the card to the result, write card-fit.json beside it and print the
 * agreement and the notes' themes. `--notes [file]`: the themes alone.
 */
export function refitCommand({ input = '', notesOnly = false, env = process.env, quiet = false } = {}) {
  const lib = libraryDirs(env)[0] ?? libraryForKeep(env);
  const libFile = path.join(lib, 'ratings.json');
  const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  let ratings = fs.existsSync(libFile) ? asRatings(read(libFile)) : {};
  const lines = [];
  if (input) {
    // A list of rows (a database's or a sheet's export) is taken as well as the object.
    const given = asRatings(read(input));
    if (notesOnly) ratings = given;
    else {
      ratings = mergeRatings(ratings, given);
      fs.mkdirSync(lib, { recursive: true });
      fs.writeFileSync(libFile, JSON.stringify(ratings, null, 1) + '\n');
      lines.push(`Merged ${Object.keys(given).length} ratings from ${input} into ${libFile} (${Object.keys(ratings).length} in all)${given.dropped ? `; ${given.dropped} rows had no key and were left out` : ''}.`, '');
    }
  }
  if (!Object.keys(ratings).length) lines.push(`No ratings: rate a batch on its rate.html and pass the ratings.json it saves.`);
  let fit = null;
  if (!notesOnly && Object.keys(ratings).length) {
    fit = refit(ratings, { libDirs: [lib, ...libraryDirs(env).filter(d => d !== lib)] });
    lines.push(...fit.lines);
    if (fit.ok) lines.push(`- written: ${writeFit(fit, lib)}`);
    lines.push('');
  }
  const themes = noteThemes(ratings);
  lines.push('What your notes keep saying:', ...themeLines(themes));
  if (!quiet) console.log(lines.join('\n'));
  return { lines, fit, themes, ratings, lib };
}

/** watch.mjs's way in: `--batch`, `--refit` or `--notes`. */
export async function command(opt, watchVideo) {
  try {
    if (opt.batch) return await runBatch(opt.batch, opt, watchVideo);
    return refitCommand({ input: opt.input, notesOnly: !opt.refit && opt.notes, quiet: opt.quiet });
  } catch (e) {
    // A bad folder or an unreadable ratings.json is the user's to fix: say so, no stack.
    if (e?.code != null && typeof e.code === 'number') throw e;
    console.error(`watch: ${e?.message ?? e}`);
    process.exit(2);
  }
}

export { stamp };
