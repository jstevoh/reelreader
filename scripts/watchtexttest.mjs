/**
 * Known answers for the on-screen text read (scripts/watchtext.mjs, R-64).
 *
 * Clips are made here by laying pictures of words (scripts/testdata/text) on
 * made grounds with ffmpeg's overlay, so every piece of text has a
 * known start, end, place and spelling, over grounds chosen to be hard in
 * different ways: a still colour (the easy case), moving noise (every cell
 * edgy, so the finder's second, harder pass must find the caption), a
 * zooming fractal (sharp scattered edges that chain to a title), and the
 * same grounds with no text at all, which must read none. Times are held to
 * within one sample (a quarter second for a short clip) at each end, except
 * on the fractal, where a zoom that crosses the title's last half second may
 * cost a second sample.
 *
 *   (a) the parts: textRate, sameWords, classify, otsuGrey, textOptions
 *   (b) a still ground: a title, then three captions one after another
 *   (c) moving noise: one caption, at its times
 *   (d) a zooming fractal: a title, at its times
 *   (e) no text on noise, a fractal, a moving gradient: none found, with and without a reader
 *   (f) a corner mark up throughout is a mark, and not counted as text up
 *   (g) a lower third is one
 *   (h) the words, exactly, when a reader is on this machine (Tesseract or
 *       macOS Vision); CI on Linux installs Tesseract so this runs there
 *   (j) a title that grows and two stacked caption lines (R-173, R-177)
 *   (k) words up most of the time vote against the liquid read (R-185)
 *   (i) end to end: watchVideo puts the read in design.json and summary.md,
 *       and --no-text leaves it out
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { readMode } from './watchmode.mjs';
import { textRead, textRate, sameWords, classify, otsuGrey, findReader, textOptions, tesseractEnv, TEXT } from './watchtext.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol = 0.26) => a != null && Math.abs(a - b) <= tol;
const show = r => JSON.stringify(r.pieces.map(p => [p.from, p.to, p.kind, p.words]));

// ─── (k) words up most of the time vote against the liquid read (R-185) ────
// A show's stand-by card (a drawn "PLEASE STAND BY", text up all of it) read
// general only from its cuts; a still card passes the liquid cues. Words up
// 90% of the time read general over three passed cues and say so; a title
// over the first fifth, no text read, or --liquid leave the liquid read.
{
  const pass = { cutsPerMin: 0, wholeShare: 0.3, own: 2.7, black: 0.41, colourfulness: 40 };
  const card = readMode({ m: { ...pass, text: 0.9 } }), title = readMode({ m: { ...pass, text: 0.2 } });
  const none = readMode({ m: pass }), asked = readMode({ forced: true, how: '--liquid', m: { ...pass, text: 1 } });
  check('(k) words up 90% of the time read general over three passed cues; a title up 20%, none read, or --liquid stay liquid',
    card.liquid === false && /words on screen 90% of the time/.test(card.line) && card.text === 0.9
      && title.liquid === true && none.liquid === true && asked.liquid === true,
    `card: ${card.line}`);
}

// ─── (a) the parts ──────────────────────────────────────────────────────────
{
  check('(a) four samples a second for a short clip, two for most, at most 1500 frames', textRate(30) === 4 && textRate(300) === 2 && textRate(3600) * 3600 <= 1500);
  const C = TEXT.cell, prof = (x, w, f) => ({ x, w, profile: Float32Array.from({ length: w * C }, (_, i) => f(i)) });
  const a = prof(10, 20, i => (i % 7 < 3 ? 6 : 0)), b = prof(10, 20, i => (i % 7 < 3 ? 5 : 1)), c = prof(10, 20, i => (i % 5 < 1 ? 6 : 0));
  check('(a) sameWords: the same strokes under a changed ground alike, other strokes not', sameWords(a, b) > 0.95 && sameWords(a, c) < 0.5, `${sameWords(a, b).toFixed(2)}, ${sameWords(a, c).toFixed(2)}`);
  check('(a) sameWords: boxes sharing under 70% of their columns are not the same words', sameWords(a, prof(18, 20, i => (i % 7 < 3 ? 6 : 0))) === 0);
  const P = (from, to, x, y, w, h) => ({ from, to, box: { x, y, w, h } });
  const ps = classify([P(0, 2, 0.3, 0.85, 0.4, 0.05), P(2, 4, 0.28, 0.85, 0.44, 0.05), P(4, 6, 0.32, 0.86, 0.36, 0.05), P(1, 3, 0.2, 0.4, 0.6, 0.1), P(0, 10, 0.85, 0.03, 0.1, 0.04), P(6, 8, 0.05, 0.8, 0.3, 0.06)], 10);
  check('(a) classify: three centred pieces in the bottom band are captions; a big centred line a title; a corner piece up throughout a mark; bottom left a lower third',
    ps.slice(0, 3).every(p => p.kind === 'caption') && ps[3].kind === 'title' && ps[4].kind === 'mark' && ps[5].kind === 'lower third', ps.map(p => p.kind).join(', '));
  const g = new Uint8Array(1000); g.fill(30, 0, 600); g.fill(220, 600);
  const t = otsuGrey(g);
  check('(a) otsuGrey splits two levels between them', t >= 30 && t < 220, t);
  // R-184: Tesseract's OpenMP threads spin against the rest of a watch; one thread a call.
  check('(a) Tesseract runs with OMP_THREAD_LIMIT=1 unless the caller set it', tesseractEnv({ PATH: '/x' }).OMP_THREAD_LIMIT === '1' && tesseractEnv({ PATH: '/x' }).PATH === '/x' && tesseractEnv({ OMP_THREAD_LIMIT: '4' }).OMP_THREAD_LIMIT === '4');
  const thr = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
  const o2 = textOptions({ edge: 70, minW: 6 });
  check('(a) textOptions: values over the defaults, the rest kept; none is the defaults', o2.edge === 70 && o2.minW === 6 && o2.cell === TEXT.cell && textOptions() === TEXT && textOptions(null) === TEXT);
  check('(a) textOptions: an unknown key or a non-number is an error that names it', /"edg"/.test(thr(() => textOptions({ edg: 70 }))) && /minW is "6"/.test(thr(() => textOptions({ minW: '6' }))));
}

// ─── the clips ──────────────────────────────────────────────────────────────
const ff = findFfmpeg();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchtext-'));
// The words are pictures made once with drawtext (DejaVu Sans Bold, white with
// a black outline, on a transparent strip 640 wide; scripts/testdata/text) and
// laid on with overlay, which every ffmpeg has: Homebrew's ffmpeg 8 has no
// drawtext (no freetype), and the first run of this test on the owner's Mac
// stopped at "No such filter: 'drawtext'".
const TD = path.join(path.dirname(fileURLToPath(import.meta.url)), 'testdata', 'text');
const lay = (png, y, from, to) => ({ png: path.join(TD, `${png}.png`), y, from, to });
function clip(name, src, layers, seconds, ground = '') {
  const file = path.join(dir, `${name}.mp4`);
  const ins = layers.flatMap(l => ['-i', l.png]);
  let graph = `[0:v]${ground || 'null'}[v0]`;
  layers.forEach((l, i) => { graph += `;[v${i}][${i + 1}:v]overlay=0:${l.y}:enable='gte(t,${l.from})*lt(t,${l.to})'[v${i + 1}]`; });
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, ...ins, '-filter_complex', graph, '-map', `[v${layers.length}]`,
    '-t', String(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${name}: ${r.stderr}`);
  return file;
}
const read = (file, span, env = {}) => textRead({ ff, seek: ['-i', file], span, env: { ...process.env, ...env } });
const off = { REELREADER_OCR: 'off' };
const S = 's=640x360:r=25';
const still = clip('still', `color=c=0x3050a0:${S}`, [lay('hello', 148, 1, 4), lay('cap1', 300, 4, 5.5), lay('cap2', 300, 5.5, 7), lay('cap3', 300, 7, 8.5)], 9);
const noisy = clip('noisy', `color=c=gray:${S}`, [lay('noisy', 287, 2, 5)], 6, 'noise=alls=60:allf=t');
const fractal = clip('fractal', `mandelbrot=${S}`, [lay('fractal', 25, 1, 4)], 6);
const noise0 = clip('noise0', `color=c=gray:${S}`, [], 6, 'noise=alls=60:allf=t');
const fractal0 = clip('fractal0', `mandelbrot=${S}`, [], 6);
const grad0 = clip('grad0', `gradients=${S}:speed=0.05`, [], 6);
const marked = clip('marked', `color=c=0x204030:${S}`, [lay('channel', 6, 0, 99), lay('lower', 281, 2, 5)], 6);

// ─── (b) a still ground ─────────────────────────────────────────────────────
const rS = await read(still, 9, off);
{
  const [t, c1, c2, c3] = rS.pieces;
  check('(b) four pieces', rS.pieces.length === 4, show(rS));
  check('(b) the title from 1 to 4 s, a title', t && near(t.from, 1) && near(t.to, 4) && t.kind === 'title', t && `${t.from}-${t.to} ${t.kind}`);
  check('(b) three captions at 4, 5.5 and 7 s, each to the next', c1 && c2 && c3 && near(c1.from, 4) && near(c1.to, 5.5) && near(c2.from, 5.5) && near(c2.to, 7) && near(c3.from, 7) && near(c3.to, 8.5) && [c1, c2, c3].every(p => p.kind === 'caption' && p.place === 'bottom'), show(rS));
  check('(b) burned-in captions, three, up 50% of the time (4.5 of 9 s)', rS.captions && rS.captionCount === 3 && near(rS.captionShare, 0.5, 0.04), `${rS.captions} ${rS.captionCount} ${rS.captionShare}`);
  check('(b) text up 83% of the time (7.5 of 9 s), first at 1 s, text in the opening three seconds', near(rS.share, 0.833, 0.04) && near(rS.firstAt, 1) && rS.opening.textBy3s, `${rS.share} ${rS.firstAt}`);
  check('(b) coverage: a few percent of the frame while up, the title the most', rS.coverage.mean > 0.01 && rS.coverage.mean < 0.1 && rS.coverage.max >= rS.coverage.mean && near(rS.coverage.max, t.box.w * t.box.h, 0.001), JSON.stringify(rS.coverage));
  check('(b) no reader asked for: words null and the line says why', rS.reader === null && rS.pieces.every(p => p.words === null) && /words not read/.test(rS.lines[0]), rS.lines[0]);
}

// ─── (c) moving noise ───────────────────────────────────────────────────────
const rN = await read(noisy, 6, off);
check('(c) moving noise: one caption, 2 to 5 s', rN.pieces.length === 1 && near(rN.pieces[0].from, 2) && near(rN.pieces[0].to, 5), show(rN));

// ─── (d) a zooming fractal ──────────────────────────────────────────────────
const rF = await read(fractal, 6, off);
const ft = rF.pieces.find(p => p.kind === 'title');
check('(d) a zooming fractal: the title, 1 to 4 s (the end within two samples)', ft && near(ft.from, 1) && near(ft.to, 4, 0.51), show(rF));

// ─── (e) no text ────────────────────────────────────────────────────────────
for (const [name, f] of [['noise', noise0], ['a fractal', fractal0], ['a moving gradient', grad0]]) {
  const r = await read(f, 6, off);
  check(`(e) no text on ${name}: none found`, r.pieces.length === 0 && /none found/.test(r.lines[0]), show(r));
}

// ─── (f, g) a corner mark and a lower third ────────────────────────────────
const rM = await read(marked, 6, off);
{
  const mark = rM.pieces.find(p => p.kind === 'mark'), low = rM.pieces.find(p => p.kind === 'lower third');
  check('(f) a corner mark up throughout is a mark', mark && mark.box.x > 0.7 && mark.box.y < 0.15, show(rM));
  check('(f) the mark is not text up: share is the lower third\'s 3 of 6 s', near(rM.share, 0.5, 0.05), rM.share);
  check('(g) a lower third from 2 to 5 s', low && near(low.from, 2) && near(low.to, 5), show(rM));
}

// ─── (h) the words ──────────────────────────────────────────────────────────
const reader = findReader();
if (!reader) console.log('--   (h) no reader on this machine (Tesseract or macOS Vision): the words are checked where there is one (CI on Linux installs Tesseract)');
else {
  const norm = s => (s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  const rw = await read(still, 9);
  const words = rw.pieces.map(p => norm(p.words));
  check(`(h) ${reader.kind}: the title and the three captions read back exactly`, JSON.stringify(words) === JSON.stringify(['hello world', 'first caption here', 'and the second one', 'third line now']), JSON.stringify(words));
  check(`(h) the summary quotes them with their times`, /words on screen/.test(rw.lines[1] ?? '') && /0:01\.0 "HELLO WORLD"/.test(rw.lines[1] ?? ''), rw.lines[1]);
  const rn = await read(noisy, 6);
  check('(h) the caption on noise reads "words show" in it', rn.pieces.length === 1 && /words show/.test(norm(rn.pieces[0].words)), show(rn));
  const rf = await read(fractal, 6);
  check('(h) the fractal\'s title reads "Fractal" in it', rf.pieces.some(p => /fractal/.test(norm(p.words))), show(rf));
  for (const [name, f] of [['noise', noise0], ['a fractal', fractal0]]) {
    const r = await read(f, 6);
    check(`(h) no text on ${name}: none read`, r.pieces.length === 0, show(r));
  }
}

// ─── (j) growing text, and two lines up together (PLAN R-173, R-177) ────────
// A title that grows slowly (to 130% over its four seconds, as a lyric card
// does on LyricVideo_720P-1c89) is the same words all the while: one stretch
// of text 1 to 5 s, not specks seen once and dropped. Two caption lines up
// together, stacked, are one piece: counted once, read together.
{
  const grow = path.join(dir, 'grow.mp4');
  const g = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x3050a0:${S}`, '-loop', '1', '-i', path.join(TD, 'hello.png'),
    '-filter_complex', `[1:v]scale=w='trunc(640*(1+0.3*min(max(t-1\\,0)\\,4)/4)/2)*2':h=-2:eval=frame[s];[0:v][s]overlay=x='(W-w)/2':y='(H-h)/2':enable='between(t,1,5)':shortest=1`,
    '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', grow], { encoding: 'utf8' });
  if (g.status !== 0) throw new Error(`grow: ${g.stderr}`);
  const rg = await read(grow, 6, off);
  check('(j) a title growing to 130% over 1 to 5 s is text up for those four seconds', near(rg.share, 4 / 6, 0.09) && near(rg.firstAt, 1, 0.3), `share ${rg.share}, first ${rg.firstAt}; ${show(rg)}`);
  // The same title scaled with the nearest pixel, not the default filter:
  // the read must not hang on how the letters' edges were smoothed. Big bold
  // letters failed the cell test in patches, and this one read "up 37%"
  // before the half-size look (withCoarse) and the run of pieces in a place;
  // the default scaler gave 58% here and 50% on the Mac's ffmpeg (main's Mac
  // CI, 2026-12-06).
  const growN = path.join(dir, 'grown.mp4');
  const gn = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x3050a0:${S}`, '-loop', '1', '-i', path.join(TD, 'hello.png'),
    '-filter_complex', `[1:v]scale=w='trunc(640*(1+0.3*min(max(t-1\\,0)\\,4)/4)/2)*2':h=-2:eval=frame:flags=neighbor[s];[0:v][s]overlay=x='(W-w)/2':y='(H-h)/2':enable='between(t,1,5)':shortest=1`,
    '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', growN], { encoding: 'utf8' });
  if (gn.status !== 0) throw new Error(`grown: ${gn.stderr}`);
  const rn = await read(growN, 6, off);
  check('(j) the same title scaled with the nearest pixel is up the same four seconds', near(rn.share, 4 / 6, 0.09) && near(rn.firstAt, 1, 0.3), `share ${rn.share}, first ${rn.firstAt}; ${show(rn)}`);
  const two = clip('two', `color=c=0x3050a0:${S}`, [lay('cap1', 262, 1, 4), lay('cap2', 297, 1, 4)], 5);
  const r2 = await read(two, 5, off);
  const n = Object.values(r2.counts).reduce((a, b) => a + b, 0);
  check('(j) two caption lines up together are one piece of text', r2.pieces.length === 2 && n === 1 && r2.pieces[0].block != null && r2.pieces[0].block === r2.pieces[1].block, `${n} counted; ${show(r2)}`);
  if (reader) {
    const rr = await read(two, 5);
    const norm = s => (s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    check(`(j) ${reader.kind}: and read together, both lines, said once`, rr.pieces.every(p => norm(p.words) === 'first caption here and the second one') && (rr.lines[1].match(/first caption/gi) ?? []).length === 1, `${rr.pieces.map(p => p.words).join(' | ')}; ${rr.lines[1]}`);
  }
}

// ─── (i) end to end ─────────────────────────────────────────────────────────
{
  const out = path.join(dir, 'out'), out2 = path.join(dir, 'out2');
  const opts = { rate: 4, frames: 12, quiet: true, liquid: false, report: false, faces: false };
  process.env.REELREADER_OCR = 'off';
  const r = await watchVideo(still, { ...opts, out });
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  const sum = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
  check('(i) design.json carries the read under text, the same pieces', dj.text && dj.text.pieces?.length === 4 && dj.text.captions === true && !('lines' in dj.text) && JSON.stringify(dj.text.pieces) === JSON.stringify(r.text.pieces), dj.text && Object.keys(dj.text).join(', '));
  check('(i) summary.md has the on-screen text line', /- on-screen text: up 8\d% of the time, first at 0:01\.0; 1 title, 3 captions/.test(sum), sum.split('\n').find(l => /on-screen/.test(l)));
  const r2 = await watchVideo(still, { ...opts, out: out2, text: false });
  const dj2 = JSON.parse(fs.readFileSync(path.join(out2, 'design.json'), 'utf8'));
  check('(i) --no-text leaves it out', r2.text === null && dj2.text === null && !/on-screen text/.test(fs.readFileSync(path.join(out2, 'summary.md'), 'utf8')));
  delete process.env.REELREADER_OCR;
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
