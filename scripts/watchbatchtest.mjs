#!/usr/bin/env node
/**
 * Batch runs, the rating page, the refit and the notes' themes (PLAN 47p-5:
 * scripts/watchbatch.mjs, watchrate.mjs, watchfit.mjs, watchnotes.mjs).
 *
 *   node scripts/watchbatchtest.mjs
 *
 * What a person does with them, in order, held step by step:
 *
 *   (a) a folder of four clips made here (one cut every second to a click
 *       track, one vivid take, one calm take, and a file that is not a video)
 *       is watched as one batch: every clip gets its own folder with its
 *       report and a rate.mp4 (H.264, the watched window's length), the
 *       broken file a row that says why, at the bottom, and the batch goes on
 *       past it; batch.md, batch.csv, batch.json, index.html and rate.html
 *       are written;
 *   (b) the table is ranked by the measure its heading names: by default
 *       colourfulness when not every clip has a card (the vivid take above the
 *       calm one), `pace` puts the fast cutter first, `score` the best card;
 *   (c) a list file (relative paths and links, comments skipped) and a
 *       playlist (its listing stubbed, so no network) give the same items,
 *       and two clips of one name get two folders;
 *   (d) rate.html is one file that loads nothing from anywhere (no script
 *       or picture from a link; the clips are the batch's own rate.mp4 files
 *       beside it), names every clip, and carries each clip's measures for a
 *       refit;
 *   (e) the page in a browser is watchpagetest.mjs (R-25);
 *   (f) the refit: on twelve clips whose marks rise with colourfulness, the
 *       fit's bands are the clips rated highest, its left-out agreement is
 *       high and it is used; card-fit.json is written beside ratings.json;
 *       a later watch of footage that would get no card (general) gets the
 *       fitted card and says so in its first line; with the same marks
 *       shuffled the left-out agreement falls and the fit is not used (the
 *       real-show card stays); clips kept aside are never fitted on and give
 *       their own figure; fewer than five rated clips are refused;
 *   (g) the card's agreement now reads the overall mark too (most raters give
 *       only that), and merging two rating files keeps both sets of moments;
 *   (h) the notes: "froze", "stuck" and "frozen" on three low-rated clips are
 *       one theme, freezes, flagged as a candidate fault check with the moments
 *       it was pinned at; "lovely colours" on two clips is a theme and no
 *       fault; a word on one clip is no theme; the batch table gains the
 *       person's marks and each clip's themes, and batch.md the themes; a
 *       batch written with `--group` puts the group on every clip of its
 *       rating page (the refit's groups, watchfittest.mjs).
 *   (i) every single-run option reaches each clip, and --no-rate-clip;
 *   (j) --metrics-only and --no-frame-exact reach each clip, whose folder
 *       then holds no picture, page or video (R-120);
 *   (k) with no --rate every clip is watched at BATCH_RATE (4 a second), so
 *       motion compares across clip lengths (R-121); a --rate given is kept.
 *   (l) --jobs 2 (R-117): the same clips read two at once leave the files one
 *       by one leaves, byte for byte but for the reads' own stopwatches, the
 *       broken file's row included (it quotes ffmpeg in whole lines, without
 *       its memory addresses), and are announced in order; a clip whose
 *       process is killed costs its own row, and the ones after it are read;
 *   (m) --before/--after (R-116): the two reads side by side give the same
 *       design.json, diff.md and result as one after the other; the same file
 *       twice is read once, its copy naming its own folder; a file that is
 *       not there fails as it did, with its exit code.
 *
 * Mutants (each tried by hand, 2026-11-28, and each turned this red): the fit
 * always used (f), the held-out clips fitted on (f), the moments dropped on
 * merge (g), the fault words not folded (h), the broken clip ending the batch
 * (a). In the sound shard for its ffmpeg. About twenty seconds.
 */

import assert from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { batchItems, clipKeys, rankRows, runBatch, writeBatch, refitCommand, BATCH_RATE } from './watchbatch.mjs';
import { refit, mergeRatings, MIN_RATED } from './watchfit.mjs';
import { noteThemes } from './watchnotes.mjs';
import { REAL_SHOW_CARDS, reportCard, loadRatings } from './watchcard.mjs';
import { blobTake } from './watchreadtest.mjs';
import { clipAudio, ffmpegVersion } from './watchffmpeg.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const ff = findFfmpeg();
const audio = clipAudio(ff);
if (!audio) { console.log(`FAIL no libvorbis or libopus in ${ffmpegVersion(ff)}`); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchbatch-'));
// The library the ratings and the fit live in, for this run only.
const lib = path.join(dir, 'library');
fs.mkdirSync(lib);
process.env.REELREADER_REFERENCES = lib;

const W = 320, H = 180, FPS = 10, SEC = 8;
async function make(file, frame, sound) {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-f', 'lavfi', '-i', sound, '-c:v', 'libvpx', '-b:v', '2M', ...audio, '-shortest', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < FPS * SEC; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
}
const SETS = [[[240, 30, 20]], [[20, 60, 240]], [[30, 220, 40]], [[240, 200, 20]]];
const cutTakes = SETS.map((c, i) => blobTake(21 + i, [...c, [c[0][1], c[0][2], c[0][0]]], 0.5, W, H));
const vivid = blobTake(6, [[250, 80, 10], [230, 10, 160], [250, 220, 30], [10, 200, 240]], 0.8, W, H);
const calm = blobTake(2, [[60, 40, 30], [40, 50, 60], [50, 40, 55]], 0.1, W, H);
const CLICK = `aevalsrc='0.5*sin(2*PI*60*t)*exp(-30*mod(t\\,0.5))+0.3*sin(2*PI*1500*t)*exp(-80*mod(t\\,0.5))':s=44100:d=${SEC}`;
const folder = path.join(dir, 'takes');
fs.mkdirSync(folder);
await make(path.join(folder, 'a-fast cuts.webm'), f => cutTakes[Math.floor(f / FPS) % 4](f % FPS), CLICK);
await make(path.join(folder, 'b-vivid.webm'), vivid, `sine=f=220:d=${SEC}`);
await make(path.join(folder, 'c-calm.webm'), calm, `sine=f=180:d=${SEC}`);
fs.writeFileSync(path.join(folder, 'd-broken.mp4'), Buffer.from('this is not a video'));
fs.writeFileSync(path.join(folder, 'notes.txt'), 'not a video either, and not picked up');

// ─── (a) the batch ───────────────────────────────────────────────────────────
const out = path.join(dir, 'batch');
const res = await runBatch(folder, { out, quiet: true, rate: 4, frames: 8 }, watchVideo, { ff });
const rows = res.rows;
const byKey = Object.fromEntries(rows.map(r => [r.key, r]));
check('(a) four rows, the text file not picked up', rows.length === 4, rows.map(r => r.key).join(', '));
check('(a) the broken file has a row that says why, at the bottom', rows.at(-1).key === 'd-broken' && !!rows.at(-1).error, rows.at(-1).error?.split('\n')[0]);
const okRows = rows.filter(r => !r.error);
check('(a) the batch went on past it: three clips watched', okRows.length === 3);
const probe = f => JSON.parse(spawnSync(ff.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], { encoding: 'utf8' }).stdout || '{}');
const clipsOk = okRows.map(r => {
  const p = probe(path.join(out, r.key, 'rate.mp4'));
  return { key: r.key, report: fs.existsSync(path.join(out, r.key, 'report.html')), h264: p.streams?.some(s => s.codec_name === 'h264'), dur: Number(p.format?.duration), span: r.span };
});
check('(a) every clip has its report and a rate.mp4 in H.264 of the watched length', clipsOk.every(c => c.report && c.h264 && near(c.dur, c.span, 0.35)), JSON.stringify(clipsOk.map(c => [c.key, c.report, c.h264, c.dur?.toFixed(2), c.span?.toFixed(2)])));
const files = ['batch.md', 'batch.csv', 'batch.json', 'index.html', 'rate.html'];
check('(a) batch.md, batch.csv, batch.json, index.html and rate.html written', files.every(f => fs.existsSync(path.join(out, f))), files.filter(f => !fs.existsSync(path.join(out, f))).join(', '));
const csv = fs.readFileSync(path.join(out, 'batch.csv'), 'utf8').trim().split('\n');
check('(a) batch.csv: a header and a row a clip', csv.length === 5 && /^rank,clip,input/.test(csv[0]), `${csv.length} lines`);
const idx = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
check('(a) index.html links each clip\'s report and the rating page', okRows.every(r => idx.includes(`href="${encodeURI(`${r.key}/report.html`)}"`)) && idx.includes('href="rate.html"'));

// ─── (b) ranking ─────────────────────────────────────────────────────────────
const fast = byKey['a-fast-cuts'], viv = byKey['b-vivid'], cal = byKey['c-calm'];
check('(b) the fast cutter has its cuts, the takes none', fast?.shots >= 7 && viv?.shots === 1 && cal?.shots === 1, `${fast?.shots}, ${viv?.shots}, ${cal?.shots}`);
const allScored = okRows.every(r => r.score != null);
check('(b) by default: colourfulness when not every clip has a card (the calm take gets none)', !allScored && res.rankedBy === 'colour' && rows.indexOf(viv) < rows.indexOf(cal), `${res.rankedBy}; scored ${okRows.filter(r => r.score != null).map(r => r.key).join(', ') || 'none'}`);
const [byColour] = rankRows(rows, 'colour');
check('(b) by colour: the vivid take above the calm one, the broken file last', byColour.indexOf(viv) < byColour.indexOf(cal) && byColour.at(-1).error, byColour.map(r => `${r.key} ${r.colourfulness?.toFixed(0)}`).join(', '));
const [byPace, kp, labelPace] = rankRows(rows, 'pace');
check('(b) --rank pace puts the fast cutter first and says so', byPace[0] === fast && kp === 'pace' && /cuts a minute/.test(labelPace), byPace.map(r => r.key).join(', '));
const md = fs.readFileSync(path.join(out, 'batch.md'), 'utf8');
check('(b) the table\'s heading names its measure', /^Ranked by colourfulness \(--rank colour\)\./m.test(md), (md.match(/^Ranked by.*/m) ?? [''])[0]);

// ─── (c) where a batch comes from ────────────────────────────────────────────
fs.writeFileSync(path.join(dir, 'list.txt'), `# my clips\ntakes/b-vivid.webm\n\nhttps://example.org/v/1\ntakes/c-calm.webm\n`);
const li = batchItems(path.join(dir, 'list.txt'));
check('(c) a list file: paths from its folder, links kept, comments skipped', li.length === 3 && li[0].input === path.join(folder, 'b-vivid.webm') && li[1].input === 'https://example.org/v/1', JSON.stringify(li));
const pl = batchItems('https://example.org/playlist?list=x', { listPlaylist: () => [{ input: 'https://example.org/v/1', name: 'First' }, { input: 'https://example.org/v/2', name: 'First' }] });
const keys = clipKeys(pl);
check('(c) a playlist\'s entries, two of one name in two folders', pl.length === 2 && keys[0] === 'first' && keys[1] === 'first-2', keys.join(', '));

// ─── (d) the rating page, as a file ──────────────────────────────────────────
const ratePath = path.join(out, 'rate.html');
const rateHtml = fs.readFileSync(ratePath, 'utf8');
const links = [...rateHtml.matchAll(/\s(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('data:') && !u.startsWith('#'));
check('(d) it loads nothing from anywhere: its only files are the clips beside it', links.length === okRows.length && links.every(u => /^[\w.-]+\/rate\.mp4$/.test(u)) && !/<script[^>]+src=/.test(rateHtml) && !/https?:\/\//.test(links.join(' ')), links.join(', '));
const dataJson = JSON.parse(/const DATA=(.*?);\n/.exec(rateHtml)?.[1] ?? 'null');
check('(d) it names every watched clip and carries each one\'s read', dataJson?.clips?.length === 3 && dataJson.clips.every(c => okRows.some(r => r.key === c.key) && c.read && typeof c.read.rms === 'number'), dataJson?.clips?.map(c => c.key).join(', '));

// ─── (f) the refit ───────────────────────────────────────────────────────────
const base = REAL_SHOW_CARDS[2];
const reads = Array.from({ length: 12 }, (_, i) => ({ ...base, name: undefined, title: undefined, colourfulness: 20 + 10 * i, rms: 0.05 + 0.02 * i, forms: 4 + i }));
const marks = reads.map((_, i) => 1 + Math.floor(i / 3));
const rated = order => Object.fromEntries(reads.map((r, i) => [`clip-${i + 1}`, { overall: order[i], read: r }]));
const fit = refit(rated(marks));
check('(f) the fit\'s bands are the clips rated highest', fit.ok && fit.liked.join(',') === 'clip-10,clip-11,clip-12', fit.liked?.join(', '));
check('(f) left-out agreement high, and it is used', fit.used && fit.agreement.leaveOneOut.rho >= 0.6, fit.lines?.[1]);
const shuffled = [3, 1, 4, 2, 2, 4, 1, 3, 1, 3, 4, 2];
const bad = refit(rated(shuffled));
check('(f) with the marks shuffled the left-out agreement falls and it is not used', bad.ok && !bad.used && bad.agreement.leaveOneOut.rho < fit.agreement.leaveOneOut.rho, bad.lines?.find(l => /left out of the fit/.test(l)));
const withHeld = rated(marks);
for (const k of ['clip-2', 'clip-7', 'clip-12']) withHeld[k].heldOut = true;
const fh = refit(withHeld);
check('(f) clips kept aside are never fitted on, and get their own figure', fh.ok && !fh.liked.includes('clip-12') && fh.n === 9 && fh.agreement.heldOut?.n === 3, `${fh.liked?.join(', ')}; held ${JSON.stringify(fh.agreement?.heldOut)}`);
const few = refit(Object.fromEntries(Object.entries(rated(marks)).slice(0, MIN_RATED - 1)));
check(`(f) fewer than ${MIN_RATED} rated clips are refused`, !few.ok && /at least 5/.test(few.lines[0]), few.lines[0]);
// Through the command: the file merged into the library, card-fit.json beside it.
fs.writeFileSync(path.join(dir, 'mine.json'), JSON.stringify(rated(marks)));
const cmd = refitCommand({ input: path.join(dir, 'mine.json'), quiet: true });
check('(f) --refit merges the file into the library and writes card-fit.json beside it', fs.existsSync(path.join(lib, 'ratings.json')) && fs.existsSync(path.join(lib, 'card-fit.json')) && cmd.fit?.used, cmd.lines.slice(0, 2).join(' / '));
const loaded = loadRatings();
check('(f) later runs load the fit', Array.isArray(loaded.cal) && loaded.cal.length === 3 && /^Bands fitted to your ratings/.test(loaded.fitNote ?? ''), loaded.fitNote);
const rf = await watchVideo(path.join(folder, 'c-calm.webm'), { out: path.join(dir, 'calm-fitted'), rate: 4, frames: 8, quiet: true, liquid: false, report: false });
check('(f) footage that gets no card of its own gets the fitted card, and says so first', !!rf.card && /^Bands fitted to your ratings/.test(rf.card.lines[0]), rf.card?.lines?.[0]);
fs.writeFileSync(path.join(dir, 'shuffled.json'), JSON.stringify(rated(shuffled)));
fs.rmSync(path.join(lib, 'ratings.json'));
refitCommand({ input: path.join(dir, 'shuffled.json'), quiet: true });
const after = loadRatings(), fitFile = JSON.parse(fs.readFileSync(path.join(lib, 'card-fit.json'), 'utf8'));
check('(f) a fit that is not used is not loaded: the real-show card stays', Object.keys(after.ratings ?? {}).length === 12 && fitFile.used === false && !after.cal, `${Object.keys(after.ratings ?? {}).length} ratings, used ${fitFile.used}, cal ${!!after.cal}`);

// ─── (g) overall agreement, merging ──────────────────────────────────────────
{
  const card = reportCard(reads[11], { ratings: rated(marks), libDirs: [] });
  check('(g) the card\'s agreement reads the overall mark', card.agreement.Overall?.n === 12 && card.lines.some(l => /Overall rho/.test(l)), JSON.stringify(card.agreement.Overall));
  const m = mergeRatings({ x: { overall: 2, moments: [{ t: 1, note: 'a' }], updatedAt: '2026-11-28T01:00:00Z' } }, { x: { overall: 4, moments: [{ t: 3, note: 'b' }], updatedAt: '2026-11-28T02:00:00Z' } },
    { x: { overall: 1, moments: [{ t: 1, note: 'a' }], updatedAt: '2026-11-27T00:00:00Z' } });
  check('(g) merging: the newest mark wins, every moment kept once', m.x.overall === 4 && m.x.moments?.map(q => q.note).join() === 'a,b', JSON.stringify(m.x));
}

// ─── (h) the notes ───────────────────────────────────────────────────────────
const noted = {
  p: { overall: 1, note: 'It froze near the end', moments: [{ t: 12.4, note: 'froze' }] },
  q: { overall: 2, moments: [{ t: 3.0, note: 'stuck here for ages' }] },
  r: { overall: 1, note: 'frozen, then drained' },
  s: { overall: 5, note: 'lovely colours' },
  t: { overall: 4, note: 'Lovely colour, slow swirls' },
  u: { overall: 4, note: 'magnificent' },
};
const th = noteThemes(noted);
const fz = th.find(t => t.theme === 'freezes'), lv = th.find(t => t.theme === 'colour'), lov = th.find(t => t.theme === 'lovely');
check('(h) froze, stuck and frozen are one theme on three clips', fz?.clips.length === 3, JSON.stringify(fz?.clips));
check('(h) …a candidate fault check, with its moments and its low marks', fz?.candidate && fz.moments.length === 2 && fz.mean < fz.rest - 1, JSON.stringify({ moments: fz?.moments.map(m => `${m.key} ${m.t}`), mean: fz?.mean, rest: fz?.rest }));
check('(h) "lovely colours" on two clips is a theme and no fault', lv?.clips.length === 2 && lov?.clips.length === 2 && !lv.candidate && !lov.candidate, JSON.stringify(th.map(t => t.theme)));
check('(h) a word on one clip is no theme', !th.some(t => t.theme === 'magnificent' || t.theme === 'drained'), th.map(t => t.theme).join(', '));
{
  // Another language, and a fault nobody listed (47p-5i). Before, "körnig" split into "k" and "rnig", and a note in
  // Japanese or Russian left no word at all.
  const say = (...notes) => Object.fromEntries(notes.map((note, i) => [`n${i}`, { overall: i < 3 ? 1 : 5, note }]));
  const names = (r, o) => noteThemes(r, { faults: {}, ...o }).map(t => t.theme);
  const de = names(say('viel zu körnig', 'KÖRNIG am Rand', 'wieder körnig', 'schön')), ja = names(say('画面が止まる', 'また止まる', '止まる', '綺麗')), ru = names(say('картинка замерла', 'снова замерла', 'замерла', 'красиво'));
  check('(h) a repeated word in German, Japanese or Russian is a theme, whole', de.includes('körnig') && !de.includes('rnig') && ja.includes('止まる') && ru.includes('замерла'), `${de}; ${ja}; ${ru}`);
  const own = noteThemes(say('das Bild hängt', 'friert ein', 'froze', 'schön'), { faults: { freezes: ['hängt', 'friert ein'], plastic: ['plasticky'] } });
  const fz2 = own.find(t => t.theme === 'freezes');
  check('(h) the config\'s own words join a listed fault, a phrase too, and it is a candidate', fz2?.clips.length === 3 && fz2.fault && fz2.candidate, JSON.stringify(own.map(t => [t.theme, t.clips.length])));
  const plastic = noteThemes(say('plasticky', 'plasticky look', 'so plasticky', 'fine'), { faults: { 'looks like plastic': ['plasticky'] } })[0];
  check('(h) and can name a fault of its own; without them it is a word', plastic.theme === 'looks like plastic' && plastic.fault && noteThemes(say('plasticky', 'plasticky'), { faults: {} })[0].fault === false, JSON.stringify(plastic?.theme));
}
const okKeys = okRows.map(r => r.key);
const ratedBatch = { [okKeys[0]]: { overall: 2, note: 'froze in the middle' }, [okKeys[1]]: { overall: 1, note: 'frozen', moments: [{ t: 2, note: 'stuck' }] }, [okKeys[2]]: { overall: 5, note: 'froze once but lovely' } };
const wb = writeBatch({ out, title: 'takes', rows, ratings: ratedBatch, ff, group: 'take' });
const md2 = fs.readFileSync(path.join(out, 'batch.md'), 'utf8');
check('(h) the table gains the marks and each clip\'s themes; batch.md the themes', /\| you \| notes \|/.test(md2) && /## What your notes keep saying/.test(md2) && /\*\*freezes\*\* on 3 clips/.test(md2) && wb.sorted.length === 4,
  (md2.match(/^\|.*you.*/m) ?? [''])[0]);
{
  const rd = JSON.parse(fs.readFileSync(path.join(out, 'rate.html'), 'utf8').match(/const DATA=(\{.*?\});\n/)[1]);
  check('(h) a batch written with a group puts it on every clip of its rating page (47p-5j)', rd.clips.length === 3 && rd.clips.every(c => c.group === 'take'), JSON.stringify(rd.clips.map(c => c.group)));
}

// ─── (i) every single-run option reaches each clip; --no-rate-clip ──────────
// A user's offline batch with --no-faces still ran the face detector on every clip: the
// batch passed on a fixed list of options and `faces` was not on it. The spy records what
// each clip was watched with, then watches it for real.
{
  const one = path.join(dir, 'one');
  fs.mkdirSync(one);
  fs.copyFileSync(path.join(folder, 'c-calm.webm'), path.join(one, 'c-calm.webm'));
  const seen = [];
  const spy = (input, o) => { seen.push(o); return watchVideo(input, o); };
  const o2 = path.join(dir, 'batch-one');
  const r2 = await runBatch(one, { out: o2, quiet: true, rate: 4, frames: 8, faces: false, rateClip: false, report: false }, spy, { ff });
  check('(i) --no-faces and --no-report reach the clip\'s run', seen.length === 1 && seen[0].faces === false && seen[0].report === false, JSON.stringify(seen.map(o => ({ faces: o.faces, report: o.report }))));
  check('(i) --no-rate-clip: no rate.mp4, the table and data still written', r2.rows.length === 1 && !r2.rows[0].error && !fs.existsSync(path.join(o2, 'c-calm', 'rate.mp4')) && ['batch.csv', 'batch.json', 'rate.html'].every(f => fs.existsSync(path.join(o2, f))),
    `${r2.rows[0]?.error ?? ''} rate.mp4 ${fs.existsSync(path.join(o2, 'c-calm', 'rate.mp4'))}`);
}

// ─── (j) --metrics-only and --no-frame-exact reach each clip (R-120) ─────────
{
  const one = path.join(dir, 'one-m');
  fs.mkdirSync(one);
  fs.copyFileSync(path.join(folder, 'c-calm.webm'), path.join(one, 'c-calm.webm'));
  const seen = [];
  const spy = (input, o) => { seen.push(o); return watchVideo(input, o); };
  const o3 = path.join(dir, 'batch-metrics');
  const r3 = await runBatch(one, { out: o3, quiet: true, rate: 4, frames: 8, faces: false, metricsOnly: true, frameExact: false, cadence: false, structure: false, cadenceMaxSec: 5, ffmpegThreads: 2 }, spy, { ff });
  const files = fs.existsSync(path.join(o3, 'c-calm')) ? fs.readdirSync(path.join(o3, 'c-calm')) : [];
  check('(j) --metrics-only and --no-frame-exact reach the clip\'s run', seen.length === 1 && seen[0].metricsOnly === true && seen[0].frameExact === false, JSON.stringify(seen.map(o => ({ metricsOnly: o.metricsOnly, frameExact: o.frameExact }))));
  check('(j) …and the clip\'s folder holds no picture, page or video, its rate clip included', r3.rows.length === 1 && !r3.rows[0].error && files.includes('design.json') && !files.some(f => /\.(png|html|mp4)$/.test(f)), files.join(' '));
}

// ─── (k) one sampling rate for every clip (R-121) ───────────────────────────
// A single watch picks its rate from the clip's length, so a batch of short and long clips
// compared motion read at different rates. With no --rate every clip is watched at
// BATCH_RATE; a --rate given is kept. The stub records the options and watches nothing.
{
  const seen = [];
  const stub = (input, o) => { seen.push(o.rate); throw new Error('stub'); };
  await runBatch(folder, { out: path.join(dir, 'batch-rate'), quiet: true, rateClip: false }, stub, { ff });
  await runBatch(folder, { out: path.join(dir, 'batch-rate10'), quiet: true, rateClip: false, rate: 10 }, stub, { ff });
  const n = seen.length / 2;
  check('(k) no --rate: every clip of a batch is watched at 4 a second; --rate 10 is kept', BATCH_RATE === 4 && n >= 3 && seen.slice(0, n).every(r => r === 4) && seen.slice(n).every(r => r === 10), JSON.stringify(seen));
}

// ─── (l) clips at once ──────────────────────────────────────────────────────
// The reads time themselves; nothing else in a design.json may depend on how it was run.
const STOPWATCH = [['scale', 'seconds'], ['scale', 'faces', 'profile', 'seconds'], ['text', 'seconds'], ['arcProbe', 'seconds'], ['cutReader', 'seconds']];
const unclocked = o => { const j = structuredClone(o); for (const p of STOPWATCH) { const at = p.slice(0, -1).reduce((q, k) => q?.[k], j); if (at) delete at.seconds; } return j; };
const design = d => JSON.stringify(unclocked(JSON.parse(fs.readFileSync(path.join(d, 'design.json'), 'utf8'))));
{
  const into = path.join(dir, 'batch-jobs'), names = ['batch.md', 'batch.csv', 'batch.json', 'index.html', 'rate.html'];
  const once = async (jobs, onLog) => {
    const log = console.log, said = [];
    fs.rmSync(into, { recursive: true, force: true });
    console.log = s => { said.push(String(s)); onLog?.(String(s)); };
    let r;
    try { r = await runBatch(folder, { out: into, rate: 4, frames: 6, faces: false, structure: false, metricsOnly: true, jobs }, watchVideo, { ff }); } finally { console.log = log; }
    return { r, said: said.join('\n'), files: names.map(n => fs.readFileSync(path.join(into, n), 'utf8')), designs: r.rows.filter(x => !x.error).map(x => [x.key, design(path.join(into, x.key))]).sort() };
  };
  const one = await once(1), two = await once(2);
  const off = names.filter((n, i) => one.files[i] !== two.files[i]);
  check('(l) two at once: the batch\'s five files are the serial run\'s to the byte', !off.length && two.r.rows.length === 4 && !!two.r.rows.at(-1).error,
    off.map(n => { const a = one.files[names.indexOf(n)], b = two.files[names.indexOf(n)]; let k = 0; while (a[k] === b[k]) k++; return `${n} at ${k}: ${JSON.stringify(a.slice(Math.max(0, k - 40), k + 60))} | ${JSON.stringify(b.slice(Math.max(0, k - 40), k + 60))}`; }).join('; '));
  const quoted = one.r.rows.at(-1).error.split('\n').slice(1);
  check('(l) the broken file\'s error quotes ffmpeg in whole lines, with none of its memory addresses', quoted.length > 0 && !quoted.some(l => /@ ?(0x)?[0-9a-f]{6,}|^[^[]*\]/i.test(l)), JSON.stringify(quoted.map(l => l.slice(0, 60))));
  check('(l) …and so is every clip\'s design.json but for its stopwatches', two.designs.length === 3 && JSON.stringify(one.designs) === JSON.stringify(two.designs));
  check('(l) …and what is printed', one.said === two.said, two.said.split('\n').slice(0, 4).join(' '));
  if (process.platform === 'win32') console.log('skip (l): a killed process, no pgrep on Windows');
  else {
    // The first process dies once the first clip has begun.
    let killed = 0;
    const hurt = await once(2, s => { if (!killed && s.startsWith('[2/')) killed = setTimeout(() => { const pid = Number(spawnSync('pgrep', ['-P', String(process.pid), '-f', 'watch-worker'], { encoding: 'utf8' }).stdout.split('\n')[0]); if (pid) process.kill(pid, 'SIGKILL'); }, 300); });
    const bad = hurt.r.rows.filter(x => x.error);
    check('(l) a killed process costs its own clip, with the reason, and the rest are read', bad.length === 2 && bad.some(x => /process ended.*SIGKILL/.test(x.error)) && hurt.r.rows.filter(x => !x.error).length === 2, bad.map(x => `${x.key}: ${x.error.split('\n')[0]}`).join('; '));
  }
}

// ─── (m) before and after, side by side ─────────────────────────────────────
{
  const { watchPair } = await import('./watchpair.mjs');
  const A = path.join(folder, 'a-fast cuts.webm'), B = path.join(folder, 'b-vivid.webm'), into = path.join(dir, 'pair');
  const once = async (x, y, jobs) => {
    fs.rmSync(into, { recursive: true, force: true });
    const r = await watchPair(x, y, { out: into, quiet: true, rate: 4, frames: 6, faces: false, structure: false, report: false, jobs });
    return { r, diff: fs.readFileSync(path.join(into, 'diff.md'), 'utf8'), designs: ['before', 'after'].map(d => design(path.join(into, d))), files: ['before', 'after'].map(d => fs.readdirSync(path.join(into, d)).join()) };
  };
  const one = await once(A, B, 1), two = await once(A, B, 2);
  check('(m) side by side: design.json, diff.md and the folders are the serial run\'s', one.designs.join() === two.designs.join() && one.diff === two.diff && one.files.join() === two.files.join(), two.diff.split('\n')[5]);
  let why = '';
  try { assert.deepStrictEqual(unclocked(two.r.after), unclocked(one.r.after)); assert.deepStrictEqual(unclocked(two.r.before), unclocked(one.r.before)); } catch (e) { why = e.message.split('\n').slice(0, 12).join(' '); }
  check('(m) …and so is what a program gets back, every array of its kind', !why, why);
  const same = await once(A, A, 0);
  const sum = fs.readFileSync(path.join(into, 'after', 'summary.md'), 'utf8');
  check('(m) one file twice: read once, the copy whole and naming its own folder, nothing changed', same.files[0] === same.files[1] && same.designs[0] === same.designs[1] && same.r.after.out === path.join(into, 'after') && same.r.after.timeline === path.join(into, 'after', 'timeline.png') && !sum.includes(path.join(into, 'before')) && sum.includes(path.join(into, 'after')) && same.r.before.out === path.join(into, 'before'), same.diff.split('\n')[5]);
  let e = null;
  try { await once(A, path.join(folder, 'none.webm'), 2); } catch (x) { e = x; }
  check('(m) a file that is not there fails with its own reason and code', /no such file .*none\.webm/.test(e?.message ?? '') && e.code === 2, `${e?.code} ${e?.message}`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
