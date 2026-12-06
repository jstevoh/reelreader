/**
 * Known answers for the loops and endings read (scripts/watchending.mjs, R-156).
 *
 *   (a) on thumbnails made here, no video: too few samples give null; a
 *       still at both ends is "still", not a loop; a drift that comes back
 *       to its first picture is seamless; one that does not is abrupt; a
 *       last second of one held picture after motion is an end card; a
 *       last stretch dissolving into the first picture is a crossfade loop.
 *   (b) end to end on made clips of six seconds, read at 4 a second:
 *         loop       one turn of a drift that returns to its start (the
 *                    blobs swing out and back on a sine, at full speed
 *                    across the seam), with a steady tone: seamless
 *                    in picture and sound, kind "loop";
 *         trimmed    six seconds of a drift that never returns, with a tone
 *                    that swells from quiet to loud: the seam jumps many
 *                    steps and the level jumps, kind "abrupt", sound "cut off";
 *         fade       the trimmed drift dimmed to black over its last two
 *                    seconds, its tone faded out: kind "fade" to black,
 *                    sound "fade", and the drift before the fade holds;
 *         card       four seconds of drift then a cut to one held picture
 *                    for two: kind "end card", the drift before it holds;
 *         slowing    a drift that slows to a stop over its last two seconds:
 *                    energy "trails off".
 *       design.json carries the read under `ending`. The loop again at 10
 *       samples a second reads seamless too: the seam is in steps, not in
 *       a fixed distance.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { endingRead, endingLine, ENDING } from './watchending.mjs';
import { TW, TH } from './watchcuts.mjs';
import { blobTake } from './watchreadtest.mjs';
import { clipAudio, ffmpegVersion } from './watchffmpeg.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const show = e => (e ? `${e.ending.kind}; seam ${e.seam.ratio}x (jump ${e.seam.jump}, step ${e.seam.step}) seamless ${e.seam.seamless}, sound ${e.ending.audio} (jump ${e.seam.audioJumpDb} dB, step ${e.seam.audioStepDb}, seamless ${e.seam.audioSeamless}); energy ${e.ending.energy.verdict} ${e.ending.energy.motionRatio}` : 'null');

// ─── (a) thumbnails made here ───────────────────────────────────────────────
{
  // A thumbnail whose brightness ramps across with a phase: moving the
  // phase is motion, the same phase is the same picture.
  const at = ph => Float32Array.from({ length: TW * TH }, (_, i) => 0.5 + 0.4 * Math.sin((i % TW) / 3 + ph));
  const rowsOf = (n, f = () => ({})) => Array.from({ length: n }, (_, k) => ({ t: k / 4, lum: 0.5, motion: 3, ...f(k) }));
  check('(a) three samples: null', endingRead({ thumbs: [at(0), at(1), at(2)], rows: rowsOf(3) }) === null);
  const flat = Array.from({ length: 24 }, () => at(0));
  const s = endingRead({ thumbs: flat, rows: rowsOf(24, () => ({ motion: 0 })) });
  check('(a) a still: kind still, no energy verdict', s?.ending.kind === 'still' && s.ending.energy.verdict === null, show(s));
  // 24 samples whose phase goes round once: the 25th would be the first.
  const round = Array.from({ length: 24 }, (_, k) => at((2 * Math.PI * k) / 24));
  const l = endingRead({ thumbs: round, rows: rowsOf(24) });
  check('(a) a phase that comes round: seamless, kind loop', l?.seam.seamless === true && l.ending.kind === 'loop' && l.seam.ratio < 1.5, show(l));
  // The thresholds are the caller's: the same clip with a seam limit of half
  // a step is not seamless.
  const strict = endingRead({ thumbs: round, rows: rowsOf(24) }, { ...ENDING, seamRatio: 0.5 });
  check("(a) a caller's own ENDING (seamRatio 0.5): the same turn is not seamless", strict?.seam.seamless === false && strict.ending.kind === 'abrupt', show(strict));
  const half = Array.from({ length: 24 }, (_, k) => at((Math.PI * k) / 24));
  const h = endingRead({ thumbs: half, rows: rowsOf(24) });
  check('(a) half a turn: not seamless, kind abrupt', h?.seam.seamless === false && h.ending.kind === 'abrupt' && h.seam.ratio > 5, show(h));
  // A crossfade loop: a slow drift whose last six samples mix into the
  // first picture, flagged as a dissolve, as watch.mjs flags one.
  const mix = (a, b, x) => a.map((v, i) => v * (1 - x) + b[i] * x);
  const xf = Array.from({ length: 30 }, (_, k) => (k < 24 ? at(k / 12) : mix(at(k / 12), at(0), (k - 23) / 7)));
  const x = endingRead({ thumbs: xf, rows: rowsOf(30, k => ({ fade: k >= 24, dissolve: k === 27, cut: k === 27 })) });
  check('(a) the last 1.5 s dissolving into the first picture: a crossfade loop', x?.ending.kind === 'loop' && x.seam.crossfade === true && x.seam.seamless, show(x));
  const card = Array.from({ length: 24 }, (_, k) => (k < 18 ? at(k / 3) : at(20)));
  const c = endingRead({ thumbs: card, rows: rowsOf(24, k => ({ cut: k === 18, motion: k > 18 ? 0 : 3 })) });
  check('(a) motion, a cut, then 1.5 s held: end card, held frame, energy holds before it', c?.ending.kind === 'end card' && c.ending.card === 'held frame' && c.ending.energy.verdict === 'holds', show(c));
}

// ─── (b) end to end ─────────────────────────────────────────────────────────
const ff = findFfmpeg();
// libvorbis where the build has it, else libopus: the owner's Mac's ffmpeg
// has no libvorbis, and the first version, asking for it by name, died there
// with ffmpeg gone and node writing frames into a closed pipe (EPIPE).
const audio = clipAudio(ff);
if (!audio) { console.log(`FAIL no libvorbis or libopus in ${ffmpegVersion(ff)}`); process.exit(1); }
const W = 320, H = 180, FPS = 30, SEC = 6, N = FPS * SEC;
const COLS = [[230, 90, 20], [200, 20, 120], [240, 200, 40], [20, 160, 200], [40, 200, 90], [90, 60, 220]];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchending-'));
// `sound` is an ffmpeg lavfi source for the clip's sound, or null for none.
async function clip(name, frame, sound, rate = 4) {
  const file = path.join(dir, `${name}.webm`);
  if (!fs.existsSync(file)) {
    const aIn = sound ? ['-f', 'lavfi', '-i', sound] : [];
    const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', ...aIn,
      '-c:v', 'libvpx', '-b:v', '3M', ...(sound ? [...audio, '-t', String(SEC)] : ['-an']), file], { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    p.stdin.on('error', () => {});   // ffmpeg's own exit, below, says why
    p.stderr.on('data', d => { err += d; });
    const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
    for (let f = 0; f < N; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
    p.stdin.end();
    await done;
  }
  const out = path.join(dir, `${name}-${rate}-out`);
  const r = await watchVideo(file, { out, rate, frames: 12, quiet: true, liquid: false, report: false, faces: false });
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  return { r: r.ending, dj: dj.ending, freezes: r.freezes };
}

const drift = blobTake(31, COLS, 0.8, W, H);
// Out and back on a sine: frame N would be frame 0 again, and the blobs are
// at full speed across the seam (a cosine out and back, slow at both ends,
// read a seam of 0.19 steps and would pass a clip that merely pauses there).
const outBack = f => drift((N / 2) * Math.sin((2 * Math.PI * f) / N));
const dim = (img, g) => { const o = Buffer.alloc(img.length); for (let i = 0; i < img.length; i++) o[i] = img[i] * g; return o; };
const held = blobTake(32, COLS.slice(0, 3), 0, W, H)(0);
// Slowing: full speed for four seconds, then the position eases to a stop.
const slowPos = f => (f < 4 * FPS ? f : 4 * FPS + (2 * FPS / 2) * (1 - (1 - (f - 4 * FPS) / (2 * FPS)) ** 2) * 1);
const tone = `sine=frequency=330:sample_rate=48000:duration=${SEC}`;
const swell = `aevalsrc='0.9*(0.02+0.98*t/${SEC})*sin(2*PI*330*t)':s=48000:d=${SEC}`;
const fadeTone = `aevalsrc='0.5*min(1\\,(${SEC}-t)/2)*sin(2*PI*330*t)':s=48000:d=${SEC}`;

const L = await clip('loop', outBack, tone);
const T = await clip('trimmed', f => drift(f), swell);
const F = await clip('fade', f => (f < 4 * FPS ? drift(f) : dim(drift(f), Math.max(0, 1 - (f - 4 * FPS + 1) / (2 * FPS)))), fadeTone);
// A fade that holds black (PLAN R-176): the drift for 2 s, dimmed to black
// over 1.5 s, then black to the end at 6 s with the tone going on, as the
// Sintel trailer ends (fades 1:59.5 to 2:00.6, black to 2:03.5 under the
// score). Read before: kind "end card", a held frame, and a 2.5 s freeze.
const FH = await clip('fadehold', f => (f < 2 * FPS ? drift(f) : dim(drift(f), Math.max(0, 1 - (f - 2 * FPS + 1) / (1.5 * FPS)))), tone);
const C = await clip('card', f => (f < 4 * FPS ? drift(f) : held), null);
const S = await clip('slowing', f => drift(slowPos(f)), null);
const L10 = await clip('loop', null, null, 10);
console.log(`  loop:     ${show(L.r)}\n  trimmed:  ${show(T.r)}\n  fade:     ${show(F.r)}\n  card:     ${show(C.r)}\n  slowing:  ${show(S.r)}\n  loop 10/s: ${show(L10.r)}`);
console.log(`  ${endingLine(L.r)}\n  ${endingLine(T.r)}`);

check('(b) design.json carries the read under ending', JSON.stringify(L.dj) === JSON.stringify(L.r) && !!L.dj?.seam, L.dj && Object.keys(L.dj).join(', '));
check('(b) loop: seamless in picture and sound (seam under 1.5 steps), kind loop, sound runs on', L.r?.seam.seamless && L.r.seam.ratio < 1.5 && L.r.seam.audioSeamless === true && L.r.ending.kind === 'loop' && L.r.ending.audio === 'runs on', show(L.r));
check('(b) trimmed: the seam jumps over 4 steps and the level jumps, kind abrupt, sound cut off', L.r && T.r?.seam.ratio > 4 && T.r.seam.audioSeamless === false && T.r.ending.kind === 'abrupt' && T.r.ending.audio === 'cut off', show(T.r));
check('(b) trimmed: energy holds', T.r?.ending.energy.verdict === 'holds', T.r?.ending.energy.motionRatio);
check('(b) fade: kind fade to black, sound fade', F.r?.ending.kind === 'fade' && F.r.ending.fadeTo === 'black' && F.r.ending.audio === 'fade', show(F.r));
check('(b) fade then black under the sound: kind fade to black, not an end card, and no freeze (R-176)',
  FH.r?.ending.kind === 'fade' && FH.r.ending.fadeTo === 'black' && FH.r.ending.card === null && FH.freezes.length === 0,
  `${show(FH.r)}; freezes ${JSON.stringify(FH.freezes)}`);
check('(b) fade: the drift before the fade holds (the dimming is not motion that builds)', F.r?.ending.energy.verdict === 'holds', F.r?.ending.energy.motionRatio);
check('(b) card: kind end card, and the drift before it does not trail off (energy read before the card)', C.r?.ending.kind === 'end card' && C.r.ending.energy.verdict !== 'trails off' && C.r.ending.energy.motionRatio > 0.7, show(C.r));
check('(b) slowing: energy trails off', S.r?.ending.energy.verdict === 'trails off', show(S.r));
check('(b) loop at 10 a second: still seamless', L10.r?.seam.seamless === true && L10.r.ending.kind === 'loop', show(L10.r));

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
