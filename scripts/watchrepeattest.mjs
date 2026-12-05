/**
 * Known answers for the repetition read (scripts/watchrepeat.mjs, R-124).
 *
 *   (a) on thumbnails made here, no video: too few samples give null; a
 *       title card's samples are left out of everything; a cut is never a
 *       hold; a still clip has no loop to score (every window is still).
 *   (b) end to end on three made clips of twelve seconds, read at 4 a
 *       second, the three the user's spec names:
 *         unique     drifting dye that never comes back;
 *         looped     six seconds of drifting dye played twice, exactly;
 *         slideshow  three stills of four seconds each, cut hard.
 *       They separate on each measure: unique has nearly every frame new,
 *       no loop and no holds; the loop has about half its frames new, a
 *       loop scored near 1 at a period of 6 s, and no holds; the slideshow
 *       has few frames new, nearly every pair held, and no loop to score.
 *       design.json carries the read under `repetition`. The loop again at
 *       10 samples a second, and a drift at a third of the speed at 10 a
 *       second (steps a twelfth of the first clip's), read the same: the
 *       measures are not counts of samples.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { repetitionRead } from './watchrepeat.mjs';
import { TW, TH } from './watchcuts.mjs';
import { blobTake } from './watchreadtest.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const show = r => (r ? `unique ${r.uniqueFrameShare}, loop ${r.loopScore} (sim ${r.loopSimilarity}, period ${r.loopPeriod}), holds ${r.staticHoldShare}` : 'null');

// ─── (a) thumbnails made here ───────────────────────────────────────────────
{
  const flat = v => new Float32Array(TW * TH).fill(v);
  const rowsAt = (n, f = () => ({})) => Array.from({ length: n }, (_, k) => ({ t: k / 4, ...f(k) }));
  check('(a) three samples: null', repetitionRead({ thumbs: [flat(0.1), flat(0.2), flat(0.3)], rows: rowsAt(3) }) === null);
  // Twenty samples of a still, then a title card of six: the card is left out,
  // so it neither adds new frames nor breaks the holds.
  const still = Array.from({ length: 26 }, (_, k) => (k >= 20 ? flat(0.9) : flat(0.3)));
  const r = repetitionRead({ thumbs: still, rows: rowsAt(26, k => ({ title: k >= 20 })) });
  check('(a) a still with a title card: one new frame of 20, every pair held, no loop', r?.frames === 20 && r.uniqueFrameShare === 0.05 && r.staticHoldShare === 1 && r.loopScore === null, show(r));
  // A cut between two stills is not a hold, and does not count as one held.
  const two = Array.from({ length: 20 }, (_, k) => flat(k < 10 ? 0.2 : 0.7));
  const r2 = repetitionRead({ thumbs: two, rows: rowsAt(20, k => ({ cut: k === 10 })) });
  check('(a) two stills cut together: two new frames, 18 of 18 pairs held (the cut left out)', r2?.uniqueFrameShare === 0.1 && r2.staticHoldShare === 1, show(r2));
}

// ─── (b) end to end ─────────────────────────────────────────────────────────
const ff = findFfmpeg();
const W = 320, H = 180, FPS = 30, SEC = 12;
const WARM = [[230, 90, 20], [200, 20, 120], [240, 200, 40]], COOL = [[20, 160, 200], [40, 200, 90], [90, 60, 220]];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchrepeat-'));
async function clip(name, frame, rate = 4) {
  const file = path.join(dir, `${name}.webm`);
  if (!fs.existsSync(file)) {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-c:v', 'libvpx', '-b:v', '3M', '-an', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < FPS * SEC; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
  }
  const out = path.join(dir, `${name}-${rate}-out`);
  const r = await watchVideo(file, { out, rate, frames: 12, quiet: true, liquid: false, report: false, faces: false });
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  return { r: r.repetition, dj: dj.repetition };
}

const drift = blobTake(11, [...WARM, ...COOL], 0.6, W, H);
const loopTake = blobTake(12, [...WARM, ...COOL], 0.6, W, H);
const slides = [blobTake(21, WARM, 0, W, H)(0), blobTake(22, COOL, 0, W, H)(0), blobTake(23, [...COOL, ...WARM], 0, W, H)(0)];
const U = await clip('unique', f => drift(f));
const L = await clip('looped', f => loopTake(f % (FPS * SEC / 2)));
const S = await clip('slideshow', f => slides[Math.min(2, Math.floor(f / (FPS * 4)))]);
// The same loop at 10 a second, and a slow drift (a third of the speed) at
// 10 a second, where each step is small: the measures are not counts of samples.
const L10 = await clip('looped', null, 10);
const slow = blobTake(13, [...WARM, ...COOL], 0.2, W, H);
const U10 = await clip('slow', f => slow(f), 10);
console.log(`  unique:    ${show(U.r)}\n  looped:    ${show(L.r)}\n  slideshow: ${show(S.r)}\n  looped at 10/s: ${show(L10.r)}\n  slow drift at 10/s: ${show(U10.r)}`);

check('(b) design.json carries the read under repetition', JSON.stringify(U.dj) === JSON.stringify(U.r) && U.dj?.frames > 40, U.dj && Object.keys(U.dj).join(', '));
check('(b) unique: nearly every frame new (over 0.9)', U.r?.uniqueFrameShare > 0.9, U.r?.uniqueFrameShare);
check('(b) looped: about half its frames new (0.4 to 0.6)', L.r?.uniqueFrameShare >= 0.4 && L.r?.uniqueFrameShare <= 0.6, L.r?.uniqueFrameShare);
check('(b) slideshow: few frames new (under 0.15)', S.r?.uniqueFrameShare < 0.15, S.r?.uniqueFrameShare);
check('(b) looped: a loop near 1 (over 0.9) at a period of 6 s', L.r?.loopScore > 0.9 && Math.abs(L.r?.loopPeriod - 6) <= 0.25, `${L.r?.loopScore} at ${L.r?.loopPeriod} s`);
check('(b) unique: no loop (under 0.5)', U.r?.loopScore < 0.5, U.r?.loopScore);
check('(b) slideshow: no loop to score (null or under 0.5)', S.r?.loopScore === null || S.r?.loopScore < 0.5, S.r?.loopScore);
check('(b) slideshow: nearly every pair held (over 0.9)', S.r?.staticHoldShare > 0.9, S.r?.staticHoldShare);
check('(b) unique and looped: no holds (under 0.05)', U.r?.staticHoldShare < 0.05 && L.r?.staticHoldShare < 0.05, `${U.r?.staticHoldShare}, ${L.r?.staticHoldShare}`);
check('(b) looped at 10 a second: the same loop (over 0.9, period 6 s), about half new', L10.r?.loopScore > 0.9 && Math.abs(L10.r?.loopPeriod - 6) <= 0.25 && L10.r?.uniqueFrameShare >= 0.4 && L10.r?.uniqueFrameShare <= 0.6, show(L10.r));
check('(b) a slow drift at 10 a second: still nearly every frame new, no loop, no holds', U10.r?.uniqueFrameShare > 0.9 && U10.r?.loopScore < 0.5 && U10.r?.staticHoldShare < 0.05, show(U10.r));

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
