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
 *   (e) no text on noise, a fractal, a moving gradient: none found, with and without a reader;
 *       eight more fractals, zoomed elsewhere, and small print on a plain ground (R-418)
 *   (f) a corner mark up throughout is a mark, and not counted as text up
 *   (g) a lower third is one
 *   (h) the words, exactly, when a reader is on this machine (Tesseract or
 *       macOS Vision); CI on Linux installs Tesseract so this runs there
 *   (j) a title that grows and two stacked caption lines (R-173, R-177)
 *   (k) words up most of the time vote against the liquid read (R-185)
 *   (l) open cases (R-173, R-163, R-194): low-contrast green and muted green
 *       on pale grey, 3D and hollow outlined titles, plain and soft white on
 *       a dark textured wall, a logo fading in from 0.4 s, a large outlined
 *       seven-segment clock in a corner on a 180-line source, and growing
 *       title piece count; short words ("YES", "CAT"); plus negatives that
 *       must read no text: liquid cells/bubbles with crisp rings, foam,
 *       foliage, fences, crowds, and window grids
 *   (m) reader failure handling: stub osascript timing out, crashing,
 *       answering empty with control read (pieces dropped), answering empty
 *       with control unread (pieces kept), failing once then succeeding on
 *       retry, and failing twice in auto mode with fallback to Tesseract;
 *       plus overlapping growing two-line fragments collapsing into one block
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
import { textRead, textRate, sameWords, sameInk, trackPieces, textBlocks, classify, otsuGrey, findReader, runReadWords, textLines, textOptions, tesseractEnv, TEXT } from './watchtext.mjs';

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
  // Regression check for the Windows pipe race seen on short clips: all rawvideo
  // stdout arrives before stderr reports Output #0's dimensions.
  {
    const { EventEmitter } = await import('node:events');
    const { readFrames } = await import('./watchtext.mjs');
    const proc = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    const got = [];
    const done = readFrames(proc, 16, (g, _rgb, i, W, H) => got.push({ i, W, H, g0: g[0] }));
    proc.stdout.emit('data', Buffer.alloc(16 * 16 * 3, 200));
    proc.stdout.emit('data', Buffer.alloc(16 * 16 * 3, 100));
    proc.stderr.emit('data', "Output #0, rawvideo, to 'pipe:':\n  Stream #0:0: Video: rawvideo, rgb24, 16x16\n");
    proc.emit('close', 0);
    const nFrames = await done;
    check('(a) readFrames drains stdout buffered before stderr reports Output #0 width',
      nFrames === 2 && got.length === 2 && got[0].W === 16 && got[0].H === 16 && got[0].g0 === 200 && got[1].g0 === 100,
      `n=${nFrames} got=${got.map(f => `${f.W}x${f.H}:${f.g0}`).join(',')}`);
  }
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
// One clean fractal can be luck (R-418): (e)'s own was, on every machine but
// the first Mac with a newer ffmpeg, while eighteen of forty-six near copies of
// it read "text". So eight more, each zoomed at its own place, are read here,
// and one of the eight may still fool it (two of the ninety it was measured on
// do). The controls turn each half of the rule off: without the stems most of
// the eight are misread, and with the stems alone small print, whose letters
// are too short to have any, is lost.
{
  const at = [[-0.7436449440405697, 2.4112, 250], [-0.7436463222569071, 3.0159, 300], [-0.7436442851630567, 2.2978, 250], [-0.7436419259244106, 2.3733, 300],
    [-0.7436417362264044, 2.6055, 300], [-0.7436465294301389, 2.4883, 400], [-0.743643887037158704, 2.9, 400], [-0.743643887037158704, 3.2, 400]];
  const readAt = (file, span, w) => textRead({ ff, seek: ['-i', file], span, env: { ...process.env, ...off }, o: textOptions(w) });
  const fooled = [], before = [];
  for (const [i, [x, scale, end]] of at.entries()) {
    const f = clip(`zoom${i}`, `mandelbrot=${S}:start_x=${x}:start_scale=${scale}:end_pts=${end}`, [], 6);
    const r = await readAt(f, 6), b = await readAt(f, 6, { minUprun: 0 });
    if (r.pieces.length) fooled.push(`${i}: ${show(r)}`);
    if (b.pieces.length) before.push(i);
  }
  check('(e) no text on eight more fractals, one allowed', fooled.length <= 1, `${fooled.length} misread${fooled.length ? ` (${fooled.join('; ')})` : ''}`);
  check('(e) control: without the stems most of the eight are misread', before.length >= 4, `${before.length} misread`);
  // A lower third laid at 240 pixels wide on a frame 202 wide: letters about
  // five pixels tall, as on a phone's screen filmed upright.
  const small = path.join(dir, 'small.mp4');
  const m = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x203040:s=202x360:r=25', '-i', path.join(TD, 'lower.png'),
    '-filter_complex', '[1:v]scale=240:-1:flags=area[a];[0:v][a]overlay=(W-w)/2:160', '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', small], { encoding: 'utf8' });
  if (m.status !== 0) throw new Error(`small: ${m.stderr}`);
  const rp = await readAt(small, 3), stems = await readAt(small, 3, { minGround: 2 });
  check('(e) small print on a plain ground: one piece, up throughout', rp.pieces.length === 1 && near(rp.pieces[0].from, 0) && near(rp.pieces[0].to, 3), show(rp));
  check('(e) control: with the stems alone the small print is lost', stems.pieces.length === 0, show(stems));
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
  // One frame of noise is luck: at two of these eight seeds a single frame read
  // as nothing. Tesseract is asked by name, so a Mac that has it checks this too.
  if (reader.kind === 'tesseract' || findReader({ ...process.env, REELREADER_OCR: 'tesseract' })) {
    const got = [], none = [];
    for (let seed = 0; seed < 8; seed++) {
      const n = `noise=alls=60:allf=t:all_seed=${seed}`;
      const a = await read(clip(`noisy-s${seed}`, `color=c=gray:${S}`, [lay('noisy', 287, 2, 5)], 6, n), 6, { REELREADER_OCR: 'tesseract' });
      got.push(a.pieces.some(p => /words/.test(norm(p.words))));
      if (seed < 3) none.push((await read(clip(`noise-s${seed}`, `color=c=gray:${S}`, [], 6, n), 6, { REELREADER_OCR: 'tesseract' })).pieces.length);
    }
    check('(h) tesseract: the caption is read at each of eight noise patterns, and nothing in noise alone', got.every(Boolean) && none.every(k => k === 0), `${got.filter(Boolean).length} of 8; ${none}`);
  }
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
  // R-194: before ink-extent tracking, grow split into 7 pieces (first 1.25 s,
  // share 0.625) and growN into 8 pieces (first 1 s, share 0.667).
  check('(j) growing titles stay one piece each (R-194)', rg.pieces.length === 1 && rn.pieces.length === 1, `grow ${rg.pieces.length} pc (share ${rg.share}, first ${rg.firstAt}), growN ${rn.pieces.length} pc (share ${rn.share}, first ${rn.firstAt})`);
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

// ─── (l) open cases and hard negatives (R-173, R-163, R-194) ───────────────
// Drawn with the repository's 5x7 bitmap font (plus '$' and outlined
// seven-segment digits) and encoded to MP4 via rawvideo so every case has
// exact times, colours, source resolution and backgrounds.
{
  const FONT = {
    '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14],
    '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
    '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12], '$': [4, 15, 20, 14, 5, 30, 4], ' ': [0, 0, 0, 0, 0, 0, 0],
    A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28],
    E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
    I: [14, 4, 4, 4, 4, 4, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17],
    N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17],
    S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
    W: [17, 17, 17, 21, 21, 21, 10], Y: [17, 17, 17, 10, 4, 4, 4],
  };
  const SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
  const fillBg = (b, W, H, c) => { for (let i = 0; i < W * H; i++) { b[i * 3] = c[0]; b[i * 3 + 1] = c[1]; b[i * 3 + 2] = c[2]; } };
  const box = (b, W, H, x, y, w, h, c) => {
    for (let yy = Math.max(0, y | 0); yy < Math.min(H, (y + h) | 0); yy++)
      for (let xx = Math.max(0, x | 0); xx < Math.min(W, (x + w) | 0); xx++) {
        const p = (yy * W + xx) * 3; b[p] = c[0]; b[p + 1] = c[1]; b[p + 2] = c[2];
      }
  };
  const drawText = (buf, W, H, x0, y0, str, s, rgb, { outline = null, ow = 2, shadow3d = null, depth = 0 } = {}) => {
    const mask = new Uint8Array(W * H);
    [...str.toUpperCase()].forEach((ch, idx) => {
      const g = FONT[ch] ?? FONT[' '];
      for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c))
        for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
          const x = x0 + (idx * 6 + c) * s + dx, y = y0 + r * s + dy;
          if (x >= 0 && x < W && y >= 0 && y < H) mask[y * W + x] = 1;
        }
    });
    if (shadow3d && depth > 0) for (let d = depth; d >= 1; d--)
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) {
        const xx = x + d, yy = y + d;
        if (xx < W && yy < H) { const p = (yy * W + xx) * 3; buf[p] = shadow3d[0]; buf[p + 1] = shadow3d[1]; buf[p + 2] = shadow3d[2]; }
      }
    if (outline) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x])
      for (let dy = -ow; dy <= ow; dy++) for (let dx = -ow; dx <= ow; dx++) if (dx * dx + dy * dy <= ow * ow + 1) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < W && yy >= 0 && yy < H) { const p = (yy * W + xx) * 3; buf[p] = outline[0]; buf[p + 1] = outline[1]; buf[p + 2] = outline[2]; }
      }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) {
      const p = (y * W + x) * 3; buf[p] = rgb[0]; buf[p + 1] = rgb[1]; buf[p + 2] = rgb[2];
    }
  };
  const draw7Seg = (buf, W, H, x0, y0, str, dw, dh, th, rgb, bg) => {
    let x = x0;
    for (const ch of str) {
      if (ch === ' ') { x += Math.round(dw * 0.6); continue; }
      const segs = SEG[ch] ?? '', hm = Math.round(dh / 2);
      const seg = (sx, sy, sw, sh) => {
        for (let yy = sy; yy < sy + sh; yy++) for (let xx = sx; xx < sx + sw; xx++) {
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const border = xx === sx || xx === sx + sw - 1 || yy === sy || yy === sy + sh - 1;
          const c = border ? rgb : bg, p = (yy * W + xx) * 3;
          buf[p] = c[0]; buf[p + 1] = c[1]; buf[p + 2] = c[2];
        }
      };
      if (segs.includes('a')) seg(x + th, y0, dw - 2 * th, th);
      if (segs.includes('g')) seg(x + th, y0 + hm - (th >> 1), dw - 2 * th, th);
      if (segs.includes('d')) seg(x + th, y0 + dh - th, dw - 2 * th, th);
      if (segs.includes('f')) seg(x, y0 + th, th, hm - th - (th >> 1));
      if (segs.includes('b')) seg(x + dw - th, y0 + th, th, hm - th - (th >> 1));
      if (segs.includes('e')) seg(x, y0 + hm + (th >> 1), th, dh - hm - th - (th >> 1));
      if (segs.includes('c')) seg(x + dw - th, y0 + hm + (th >> 1), th, dh - hm - th - (th >> 1));
      x += dw + Math.round(dw * 0.25);
    }
  };
  const rng = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const enc = (name, W, H, fps, secs, fn) => {
    const f = path.join(dir, `${name}.mp4`), raw = path.join(dir, `${name}.raw`), frames = [];
    for (let i = 0; i < Math.round(fps * secs); i++) { const b = Buffer.alloc(W * H * 3); fn(b, W, H, i / fps); frames.push(b); }
    fs.writeFileSync(raw, Buffer.concat(frames));
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', raw, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${name}: ${r.stderr}`);
    return f;
  };

  // sameInk unit check: scaled copy stays alike, different words do not.
  const C = TEXT.cell;
  const makeP = (w, fn) => ({ x: 10, y: 10, w, h: 6, profile: Float32Array.from({ length: w * C }, (_, i) => fn(i / (w * C))) });
  const sigA = makeP(30, u => (u < 0.08 || u > 0.92 ? 0 : Math.max(0, Math.sin(((u - 0.08) / 0.84) * 28))));
  const sigAScaled = makeP(39, u => (u < 0.02 || u > 0.96 ? 0 : Math.max(0, Math.sin(((u - 0.02) / 0.94) * 28))));
  const sigB = makeP(30, u => (u < 0.05 || u > 0.95 ? 0 : Math.max(0, Math.cos(((u - 0.05) / 0.9) * 17))));
  check('(l) sameInk: scaled and shifted ink extent stays alike; different strokes do not',
    sameInk(sigA, sigAScaled) > 0.9 && sameInk(sigA, sigB) < 0.4,
    `${sameInk(sigA, sigAScaled).toFixed(2)}, ${sameInk(sigA, sigB).toFixed(2)}`);

  // Open cases (before numbers noted in comments from the baseline probe).
  const lowConGreen = enc('lowcon_green', 640, 360, 8, 5, (b, W, H, t) => { fillBg(b, W, H, [185, 185, 185]); if (t >= 1 && t < 4) drawText(b, W, H, 200, 145, '$100', 10, [40, 175, 40]); });
  const lowConMuted = enc('lowcon_muted', 640, 360, 8, 5, (b, W, H, t) => { fillBg(b, W, H, [195, 195, 195]); if (t >= 1 && t < 4) drawText(b, W, H, 180, 145, '$100', 10, [115, 165, 115]); });
  const title3d = enc('title3d', 640, 360, 8, 5, (b, W, H, t) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 3; b[p] = 30 + ((x + t * 30) & 31); b[p + 1] = 45; b[p + 2] = 90 + ((y * 40 / H) | 0); }
    if (t >= 0.5 && t < 3.5) drawText(b, W, H, 65, 140, 'ACCURATE FAST', 6, [245, 220, 80], { shadow3d: [90, 45, 10], depth: 5 });
  });
  const outlined = enc('outlined', 640, 360, 8, 5, (b, W, H, t) => {
    fillBg(b, W, H, [55, 65, 85]);
    if (t >= 0.5 && t < 3.5) drawText(b, W, H, 110, 140, 'BIG TITLE', 7, [55, 65, 85], { outline: [240, 240, 245], ow: 2 });
  });
  const whiteWall = enc('white_wall', 640, 360, 8, 6, (b, W, H, t) => {
    const r = rng(42);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 30 + Math.round(12 * Math.sin(x * 0.04) * Math.cos(y * 0.05) + (r() - 0.5) * 14); const p = (y * W + x) * 3; b[p] = v; b[p + 1] = v - 2; b[p + 2] = v + 3; }
    if (t >= 1 && t < 5) drawText(b, W, H, 90, 285, 'SOME THINGS CANNOT BE UNDONE', 3, [235, 235, 235]);
  });
  const whiteWallSoft = enc('white_wall_soft', 640, 360, 8, 6, (b, W, H, t) => {
    const r = rng(42);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 38 + Math.round(10 * Math.sin(x * 0.04) * Math.cos(y * 0.05) + (r() - 0.5) * 10); const p = (y * W + x) * 3; b[p] = v; b[p + 1] = v; b[p + 2] = v + 2; }
    if (t >= 1 && t < 5) drawText(b, W, H, 90, 285, 'SOME THINGS CANNOT BE UNDONE', 3, [120, 120, 120]);
  });
  const logoFade = enc('logo_fade', 640, 360, 8, 6, (b, W, H, t) => {
    fillBg(b, W, H, [25, 35, 60]);
    if (t >= 0.4 && t < 5) { const a = Math.min(1, Math.max(0, (t - 0.4) / 2.4)); drawText(b, W, H, 220, 145, 'LOGO', 8, [Math.round(25 + a * 225), Math.round(35 + a * 215), Math.round(60 + a * 190)]); }
  });
  const clock180 = enc('clock180', 320, 180, 8, 6, (b, W, H, t) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = 60 + Math.round(25 * Math.sin(x * 0.05 + t * 0.8) + 20 * Math.cos(y * 0.07 - t * 0.5)); const p = (y * W + x) * 3; b[p] = s; b[p + 1] = s + 2; b[p + 2] = s + 5; }
    if (t >= 1 && t < 5.5) draw7Seg(b, W, H, 18, 16, `02 ${String(37 - Math.floor(t - 1)).padStart(2, '0')}`, 20, 36, 5, [195, 195, 195], [65, 67, 70]);
  });
  const clockLow = enc('clock_low', 320, 180, 8, 6, (b, W, H, t) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = 80 + Math.round(25 * Math.sin(x * 0.05 + t * 0.8) + 20 * Math.cos(y * 0.07 - t * 0.5)); const p = (y * W + x) * 3; b[p] = s; b[p + 1] = s + 2; b[p + 2] = s + 4; }
    if (t >= 1 && t < 5.5) draw7Seg(b, W, H, 18, 16, `02 ${String(37 - Math.floor(t - 1)).padStart(2, '0')}`, 20, 36, 5, [165, 165, 165], [82, 84, 86]);
  });

  const stat = r => `share=${r.share}, first=${r.firstAt}, pieces=${r.pieces.length}`;
  // Before: share 0, first null, pieces 0
  const rLCG = await read(lowConGreen, 5, off);
  check('(l) low-contrast green "$100" on pale grey (1 to 4 s)', near(rLCG.share, 0.6, 0.06) && near(rLCG.firstAt, 1, 0.3) && rLCG.pieces.length === 1, stat(rLCG));
  // Before: share 0, first null, pieces 0
  const rLCM = await read(lowConMuted, 5, off);
  check('(l) muted green "$100" on pale grey (luma diff ~44, 1 to 4 s)', near(rLCM.share, 0.6, 0.06) && near(rLCM.firstAt, 1, 0.3) && rLCM.pieces.length === 1, stat(rLCM));
  // Before: share 0.6, first 0.5, pieces 4
  const r3D = await read(title3d, 5, off);
  check('(l) 3D extruded "ACCURATE FAST" (0.5 to 3.5 s, one piece)', near(r3D.share, 0.6, 0.06) && near(r3D.firstAt, 0.5, 0.3) && r3D.pieces.length === 1, stat(r3D));
  // Before: share 0.6, first 0.5, pieces 3
  const rOut = await read(outlined, 5, off);
  check('(l) hollow outlined "BIG TITLE" (0.5 to 3.5 s, one piece)', near(rOut.share, 0.6, 0.06) && near(rOut.firstAt, 0.5, 0.3) && rOut.pieces.length === 1, stat(rOut));
  // Before: share 0.667, first 1, pieces 1
  const rWW = await read(whiteWall, 6, off);
  check('(l) plain white line on a dark textured wall (1 to 5 s)', near(rWW.share, 4 / 6, 0.06) && near(rWW.firstAt, 1, 0.3) && rWW.pieces.length === 1, stat(rWW));
  // Before: share 0, first null, pieces 0
  const rWWS = await read(whiteWallSoft, 6, off);
  check('(l) soft white line on a dark textured wall (contrast ~82, 1 to 5 s)', near(rWWS.share, 4 / 6, 0.06) && near(rWWS.firstAt, 1, 0.3) && rWWS.pieces.length === 1, stat(rWWS));
  // Before: share 0.542, first 1.75, pieces 1
  const rLF = await read(logoFade, 6, off);
  check('(l) fading-in logo up from 0.4 s backdated near its start', near(rLF.share, 4.6 / 6, 0.08) && near(rLF.firstAt, 0.5, 0.3) && rLF.pieces.length === 1, stat(rLF));
  // Before: share 0.167, first 2, pieces 2
  const rC180 = await read(clock180, 6, off);
  check('(l) large outlined seven-segment clock on a 180-line source (1 to 5.5 s)', rC180.share >= 0.55 && rC180.firstAt != null && rC180.firstAt <= 1.6, stat(rC180));
  // Before: share 0, first null, pieces 0
  const rCLow = await read(clockLow, 6, off);
  check('(l) low-contrast outlined seven-segment clock on a 180-line source (white ~85 over smoke)', rCLow.share >= 0.55 && rCLow.firstAt != null && rCLow.firstAt <= 1.6, stat(rCLow));

  // Short words ("YES", "CAT"): plain and outlined, found without letting bubbles back in.
  for (const word of ['YES', 'CAT']) {
    for (const s of [4, 6]) {
      const f = enc(`short_${word}_${s}`, 640, 360, 8, 4, (b, W, H, t) => {
        fillBg(b, W, H, [35, 55, 95]);
        if (t >= 0.5 && t < 3) drawText(b, W, H, Math.round((W - word.length * 6 * s) / 2), Math.round((H - 7 * s) / 2), word, s, [245, 245, 245]);
      });
      const r = await read(f, 4, off);
      check(`(l) short word "${word}" at ${7 * s} px tall`, r.pieces.length === 1 && near(r.share, 2.5 / 4, 0.08), `${stat(r)} ${show(r)}`);
      if (reader && process.env.REELREADER_OCR === 'tesseract' && (word === 'YES' || s === 4)) {
        const rw = await read(f, 4);
        const norm = x => (x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
        check(`(l) short word "${word}" at ${7 * s} px tall reads back`, rw.pieces.length === 1 && norm(rw.pieces[0].words) === word.toLowerCase(), show(rw));
      }
    }
    const fOut = enc(`short_${word}_out`, 640, 360, 8, 4, (b, W, H, t) => {
      fillBg(b, W, H, [48, 80, 160]);
      if (t >= 0.5 && t < 3) drawText(b, W, H, Math.round((W - word.length * 6 * 4) / 2), Math.round((H - 7 * 4) / 2), word, 4, [245, 245, 245], { outline: [10, 10, 10], ow: 2 });
    });
    const rOut = await read(fOut, 4, off);
    check(`(l) outlined short word "${word}" at 28 px tall`, rOut.pieces.length === 1 && near(rOut.share, 2.5 / 4, 0.08), `${stat(rOut)} ${show(rOut)}`);
  }

  // Negatives that must read no text at all.
  // Before: bubbles read share 0.6, first 1.25, pieces 4.
  const negCases = [
    ['liquid cells and bubbles with crisp rings', enc('neg_bubbles', 640, 360, 8, 5, (b, W, H, t) => {
      fillBg(b, W, H, [10, 12, 20]); const r = rng(7);
      const cells = Array.from({ length: 28 }, () => [r() * W, r() * H, 10 + r() * 28, r() * 40 - 20, r() * 40 - 20, [100 + r() * 155 | 0, 60 + r() * 195 | 0, 80 + r() * 175 | 0]]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const [cx, cy, rad, vx, vy, col] of cells) {
        if (Math.abs(Math.hypot(x - (cx + vx * t), y - (cy + vy * t)) - rad) < 2) { const p = (y * W + x) * 3; b[p] = col[0]; b[p + 1] = col[1]; b[p + 2] = col[2]; }
      }
    })],
    ['foam', enc('neg_foam', 640, 360, 8, 5, (b, W, H, t) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = Math.sin(x * 0.23 + t * 3) * Math.cos(y * 0.19 - t * 2) + Math.sin((x + y) * 0.17 + t * 2.1) + Math.cos((x - y) * 0.31 - t * 1.7);
        const v = u > 1 ? 235 : 40 + Math.round(20 * u), p = (y * W + x) * 3; b[p] = v; b[p + 1] = v; b[p + 2] = v;
      }
    })],
    ['foliage', enc('neg_foliage', 640, 360, 8, 5, (b, W, H, t) => {
      const r = rng(99);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const n = Math.sin(x * 0.3 + t * 1.5) * Math.sin(y * 0.4 - t) + Math.cos(x * 0.13 - y * 0.22 + t * 0.7);
        const g = Math.max(0, Math.min(255, Math.round(70 + n * 55 + (r() - 0.5) * 35))), p = (y * W + x) * 3;
        b[p] = Math.round(g * 0.55); b[p + 1] = g; b[p + 2] = Math.round(g * 0.3);
      }
    })],
    ['a moving fence', enc('neg_fence', 640, 360, 8, 5, (b, W, H, t) => {
      fillBg(b, W, H, [120, 160, 200]); const offX = Math.round(t * 25);
      for (let x = 0; x < W; x++) if (((x + offX) % 24) < 6) box(b, W, H, x, 60, 1, 240, [40, 35, 30]);
      box(b, W, H, 0, 110, W, 12, [45, 38, 32]); box(b, W, H, 0, 230, W, 12, [45, 38, 32]);
    })],
    ['a still fence', enc('neg_fence_still', 640, 360, 8, 5, (b, W, H) => {
      fillBg(b, W, H, [120, 160, 200]);
      for (let x = 0; x < W; x++) if ((x % 24) < 6) box(b, W, H, x, 60, 1, 240, [40, 35, 30]);
      box(b, W, H, 0, 110, W, 12, [45, 38, 32]); box(b, W, H, 0, 230, W, 12, [45, 38, 32]);
    })],
    ['a window grid', enc('neg_windows', 640, 360, 8, 5, (b, W, H, t) => {
      fillBg(b, W, H, [60, 62, 68]); const ox = Math.round(t * 10);
      for (let gy = 20; gy < H - 20; gy += 44) for (let gx = -20; gx < W + 20; gx += 36)
        box(b, W, H, gx + ox, gy, 24, 30, ((gx * 7 + gy * 3) & 1) ? [220, 225, 235] : [30, 35, 45]);
    })],
    ['a crowd', enc('neg_crowd', 640, 360, 8, 5, (b, W, H, t) => {
      fillBg(b, W, H, [190, 195, 205]); const r = rng(123);
      for (let i = 0; i < 45; i++) {
        const px = r() * W, py = 180 + r() * 120, pw = 14 + r() * 10, ph = 40 + r() * 30, vx = (r() - 0.5) * 30, cx = px + vx * t;
        box(b, W, H, cx, py, pw, ph, [20 + r() * 90 | 0, 20 + r() * 90 | 0, 20 + r() * 90 | 0]);
        box(b, W, H, cx + pw * 0.25, py - 10, pw * 0.5, 10, [180, 140, 110]);
      }
    })],
  ];
  for (const [name, f] of negCases) {
    const r = await read(f, 5, off);
    check(`(l) no text on ${name}: none found`, r.pieces.length === 0 && r.share === 0, `${stat(r)} ${show(r)}`);
  }
}

// ─── (m) overlapping growing title & reader failure handling ────────────────
{
  // Overlapping fragments of a growing two-line title collapse to one block of two lines.
  const C = TEXT.cell;
  const makeProf = (x, w, seed) => ({
    x, w, h: 4, y: 26,
    profile: Float32Array.from({ length: w * C }, (_, i) => {
      const u = x * C + i;
      return Math.max(0, Math.sin(u * 0.27 + seed) + Math.cos(u * 0.13));
    }),
  });
  const full = makeProf(10, 87, 0);
  const sub = (x, y, w, h, seed = 0) => {
    const p = Float32Array.from({ length: w * C }, (_, i) => {
      const u = x * C + i, k = u - full.x * C;
      return seed === 0 && k >= 0 && k < full.profile.length ? full.profile[k] : Math.max(0, Math.sin(u * 0.27 + seed) + Math.cos(u * 0.13));
    });
    return { x, y, w, h, profile: p };
  };
  const line2 = (x = 40, y = 32, w = 27, h = 4) => ({ x, y, w, h, profile: Float32Array.from({ length: w * C }, (_, i) => (i % 7 < 3 ? 5 : 0)) });
  const samples = [
    { t: 0.0, lines: [] },
    { t: 0.25, lines: [sub(76, 27, 21, 4)] },
    { t: 0.50, lines: [sub(76, 27, 21, 4)] },
    { t: 0.75, lines: [sub(10, 26, 87, 4), line2()] },
    { t: 1.00, lines: [sub(75, 27, 23, 3), line2()] },
    { t: 1.25, lines: [sub(58, 27, 28, 3), line2()] },
    { t: 1.50, lines: [sub(9, 27, 45, 3), line2()] },
    { t: 1.75, lines: [sub(10, 27, 44, 3), sub(72, 27, 25, 3), line2()] },
    { t: 2.00, lines: [sub(17, 26, 38, 4), sub(58, 26, 37, 4), line2()] },
    { t: 2.25, lines: [sub(41, 26, 58, 4), line2()] },
    { t: 2.50, lines: [sub(22, 26, 32, 4), sub(57, 26, 17, 4), line2()] },
    { t: 2.75, lines: [sub(22, 26, 32, 4), sub(57, 26, 17, 4), sub(77, 26, 22, 4), line2()] },
    { t: 3.00, lines: [sub(11, 26, 63, 4), sub(76, 26, 20, 4), line2()] },
    { t: 3.25, lines: [sub(18, 26, 37, 4), sub(76, 27, 24, 3), line2()] },
    { t: 3.50, lines: [sub(7, 26, 93, 4), line2()] },
    { t: 3.75, lines: [sub(7, 26, 93, 4), line2()] },
  ];
  const merged = trackPieces(samples, 0.25).map(p => ({ from: p.from, to: p.to, seconds: p.to - p.from, _t: p.from, _cells: p.box, box: p.box }));
  const blks = textBlocks(merged);
  check('(m) overlapping fragments of a growing two-line title collapse to one block of two lines',
    merged.length === 2 && blks.length === 1 && merged[0].from === 0.25 && merged[0].to === 4,
    `pieces=${merged.length}, blocks=${blks.length}, span=${merged[0]?.from}-${merged[0]?.to}`);

  // Stub readers for Vision timeout, crash, empty+control-read, empty+control-unread, retry, and fallback.
  if (process.platform !== 'win32') {
    const stubDir = fs.mkdtempSync(path.join(dir, 'stub-'));
    const makeStub = (name, body) => {
      const d = path.join(stubDir, name);
      fs.mkdirSync(d, { recursive: true });
      const bin = path.join(d, 'osascript');
      const countFile = path.join(d, 'calls');
      fs.writeFileSync(bin, `#!/usr/bin/env node\nconst fs = require('node:fs');\nconst cf = ${JSON.stringify(countFile)};\nconst n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) + 1 : 1;\nfs.writeFileSync(cf, String(n));\nconst files = process.argv.slice(5);\n${body}\n`);
      fs.chmodSync(bin, 0o755);
      return { binDir: d, calls: () => (fs.existsSync(countFile) ? Number(fs.readFileSync(countFile, 'utf8')) : 0) };
    };
    const fakePieces = () => [
      { from: 0.5, to: 2.0, seconds: 1.5, box: { x: 0.2, y: 0.4, w: 0.5, h: 0.1 }, kind: 'title', words: null, crop: { g: new Uint8Array(64 * 24).fill(200), w: 64, h: 24 } },
      { from: 2.5, to: 4.0, seconds: 1.5, box: { x: 0.2, y: 0.4, w: 0.5, h: 0.1 }, kind: 'title', words: null, crop: { g: new Uint8Array(64 * 24).fill(200), w: 64, h: 24 } },
    ];
    const stubPath = d => `${d}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}/bin${path.delimiter}/usr/bin`;
    const runStub = (binDir, extraEnv = {}, opts = {}) => {
      const pieces = fakePieces();
      const res = runReadWords(pieces, { env: { PATH: stubPath(binDir), REELREADER_OCR: 'vision', ...extraEnv }, platform: 'darwin', ...opts });
      const kept = res.reader ? pieces.filter(p => p.words == null || p.words) : pieces;
      const line = textLines({ share: kept.length ? 0.5 : 0, firstAt: kept.length ? 0.5 : null, coverage: { mean: 0.05, max: 0.05 }, captions: false, captionShare: 0, captionCount: 0, counts: kept.length ? { title: kept.length } : {}, pieces: kept, reader: res.reader, readerFailed: res.failed })[0];
      return { res, pieces, kept, line };
    };

    const sTime = makeStub('timeout', 'setTimeout(() => {}, 5000);');
    const rTime = runStub(sTime.binDir, {}, { timeoutMs: 400 });
    check('(m) stub reader timeout: retries once, keeps pieces unread, says reader did not answer',
      sTime.calls() === 2 && rTime.res.reader === null && rTime.res.failed === true && rTime.kept.length === 2 && rTime.kept.every(p => p.words === null) && /words not read: the reader did not answer/.test(rTime.line),
      `calls=${sTime.calls()} line=${rTime.line}`);

    const sCrash = makeStub('crash', 'process.exit(1);');
    const rCrash = runStub(sCrash.binDir);
    check('(m) stub reader crash: retries once, keeps pieces unread, says reader did not answer',
      sCrash.calls() === 2 && rCrash.res.reader === null && rCrash.res.failed === true && rCrash.kept.length === 2 && /words not read: the reader did not answer/.test(rCrash.line),
      `calls=${sCrash.calls()} line=${rCrash.line}`);

    const sEmptyOk = makeStub('empty-ok', `const out = files.map((_, i) => JSON.stringify(i === files.length - 1 ? { text: 'READ', conf: 98 } : { text: '', conf: 0 })); console.log(out.join('\\n'));`);
    const rEmptyOk = runStub(sEmptyOk.binDir);
    check('(m) stub reader empty with control read: does not retry, drops pieces as not text',
      sEmptyOk.calls() === 1 && rEmptyOk.res.reader === 'vision' && rEmptyOk.res.failed === false && rEmptyOk.kept.length === 0,
      `calls=${sEmptyOk.calls()} reader=${rEmptyOk.res.reader} kept=${rEmptyOk.kept.length}`);

    const sEmptyBad = makeStub('empty-bad', `const out = files.map(() => JSON.stringify({ text: '', conf: 0 })); console.log(out.join('\\n'));`);
    const rEmptyBad = runStub(sEmptyBad.binDir);
    check('(m) stub reader empty with control unread: retries once, keeps pieces unread, says reader did not answer',
      sEmptyBad.calls() === 2 && rEmptyBad.res.reader === null && rEmptyBad.res.failed === true && rEmptyBad.kept.length === 2 && /words not read: the reader did not answer/.test(rEmptyBad.line),
      `calls=${sEmptyBad.calls()} line=${rEmptyBad.line}`);

    const sRetry = makeStub('retry', `if (n === 1) process.exit(1); const out = files.map((_, i) => JSON.stringify({ text: i === files.length - 1 ? 'READ' : 'HELLO', conf: 95 })); console.log(out.join('\\n'));`);
    const rRetry = runStub(sRetry.binDir);
    check('(m) stub reader fails once then answers: retry succeeds',
      sRetry.calls() === 2 && rRetry.res.reader === 'vision' && rRetry.kept.length === 2 && rRetry.kept.every(p => p.words === 'HELLO'),
      `calls=${sRetry.calls()} words=${rRetry.kept.map(p => p.words).join(',')}`);

    const sFall = makeStub('fallback', 'process.exit(1);');
    const tessBin = path.join(sFall.binDir, 'tesseract');
    fs.writeFileSync(tessBin, `#!/usr/bin/env node\nif (process.argv[2] === '--list-langs') { console.log('List\\neng'); process.exit(0); }\nconsole.log('level\\tpage\\tblock\\tpar\\tline\\tword\\tleft\\ttop\\twidth\\theight\\tconf\\ttext\\n5\\t1\\t1\\t1\\t1\\t1\\t0\\t0\\t10\\t10\\t94\\tFALLBACK');\n`);
    fs.chmodSync(tessBin, 0o755);
    const piecesFb = fakePieces();
    const rFb = runReadWords(piecesFb, { env: { PATH: stubPath(sFall.binDir) }, platform: 'darwin' });
    check('(m) stub reader fails twice in auto mode: falls back to Tesseract',
      sFall.calls() === 2 && rFb.reader === 'tesseract' && rFb.failed === false && piecesFb.every(p => p.words === 'FALLBACK'),
      `calls=${sFall.calls()} reader=${rFb.reader} words=${piecesFb.map(p => p.words).join(',')}`);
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
