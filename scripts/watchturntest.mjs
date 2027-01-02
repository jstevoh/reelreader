/**
 * Known answers for the turn read as it goes (readTurns in
 * scripts/watchphysics.mjs, PLAN R-22, 47q-4): a turn that changes pace, stops
 * or is turned back, two turns across a cut, and what stands still round it.
 *
 *   (a) a made texture turned by a known angle: the parts, their rates to a
 *       twentieth and their ends to half a second, and what ends each;
 *   (b) what is no turn: a hand's roll of three degrees each way, a slide, a
 *       standing picture; and a steady turn, cut or not, stays the one turn it
 *       was, on `turn` as before;
 *   (c) dish or camera: a disc turning on a still textured ground is the dish;
 *       the whole frame turning, a disc on black, and a frame turning under a
 *       logo or a caption that stands still are not said to be;
 *   (d) the good take turned by ffmpeg's rotate filter, there and back, watched
 *       end to end: the words, and the liquid's own flow with the turn out.
 *
 * Before, on the good take turned eight ways (own flow of the take unturned
 * 1.4% of the width a second in this harness): turned one way for six seconds
 * and back for six read no turn and an own flow of 10.9; a
 * dish that sped up from 11 to 80 degrees a second read as one steady turn.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { physicsAcc, physicsFrame, readTurns, turnWords, turnedBy } from './watchphysics.mjs';
import { watchVideo, findFfmpeg } from './watch.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, t) => Math.abs(a - b) <= t;

const W = 320, H = 180, TS = 480, RATE = 10, D = Math.PI / 180;
const texture = seed => {
  const t = new Float32Array(TS * TS); let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < 900; b++) {
    const bx = rnd() * TS, by = rnd() * TS, r = 3 + rnd() * 5, a = 60 + rnd() * 160;
    for (let y = Math.max(0, Math.floor(by - 3 * r)); y < Math.min(TS, by + 3 * r); y++) for (let x = Math.max(0, Math.floor(bx - 3 * r)); x < Math.min(TS, bx + 3 * r); x++) t[y * TS + x] += a * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (2 * r * r));
  }
  return t;
};
const A = texture(11), B = texture(77);
const at = (T, x, y) => {
  const x0 = Math.max(0, Math.min(TS - 2, Math.floor(x))), y0 = Math.max(0, Math.min(TS - 2, Math.floor(y))), fx = x - x0, fy = y - y0, p = y0 * TS + x0;
  return T[p] * (1 - fx) * (1 - fy) + T[p + 1] * fx * (1 - fy) + T[p + TS] * (1 - fx) * fy + T[p + TS + 1] * fx * fy;
};
const turned = (T, x, y, deg, cx = 160, cy = 90) => { const c = Math.cos(deg * D), s = Math.sin(deg * D), X = x - cx, Y = y - cy; return 20 + at(T, 240 + c * X + s * Y, 240 - s * X + c * Y); };
const ground = (x, y) => 20 + at(B, x + 80, y + 150);
/** `sec` seconds of `px(x, y, t)`, read for its turns. */
const read = (sec, px, cuts = []) => {
  const acc = physicsAcc(), n = Math.round(sec * RATE), shotOf = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    const im = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) im.fill(Math.max(0, Math.min(255, Math.round(px(x, y, k / RATE)))), (y * W + x) * 3, (y * W + x) * 3 + 3);
    physicsFrame(im, W, H, acc, k);
    if (k) shotOf[k] = shotOf[k - 1] + (cuts.includes(k / RATE) ? 1 : 0);
  }
  const r = readTurns(acc.frames, { rate: RATE, shotOf });
  const p = { turn: r.turn && { ...r.turn }, turns: r.turns?.map(t => ({ ...t, degPerSec: t.omega / D, degFrom: t.omegaFrom / D, degTo: t.omegaTo / D })) ?? null, turnRound: r.round };
  return { ...p, words: turnWords(p), by: turnedBy(p) };
};
const frame = angle => (x, y, t) => turned(A, x, y, angle(t));

// ─── (a) a turn that changes ────────────────────────────────────────────────
{
  const up = read(8, frame(t => 12 * t + 3 * t * t)), u = up.turns?.[0];
  check('(a) 12 to 60 degrees a second over 8 s: one part, speeding up, not one steady turn', !up.turn && up.turns?.length === 1 && u.how === 'speeds up' && near(u.degFrom, 20, 4) && near(u.degTo, 52, 4), up.words);
  const down = read(8, frame(t => 60 * t - 3 * t * t)), d = down.turns?.[0];
  check('(a) 60 to 12: slowing down', !down.turn && down.turns?.length === 1 && d.how === 'slows down' && near(d.degFrom, 52, 4) && near(d.degTo, 20, 4), down.words);
  const stop = read(8, frame(t => 45 * Math.min(t, 4)));
  check('(a) once every 8 s until 4 s, then standing: the part ends there and says it stops', !stop.turn && stop.turns?.length === 1 && near(stop.turns[0].to, 4, 0.5) && near(stop.turns[0].degPerSec, 45, 2) && /then stops/.test(stop.words), stop.words);
  const start = read(8, frame(t => -45 * Math.max(0, t - 4)));
  check('(a) standing until 4 s, then anticlockwise: from standing', !start.turn && start.turns?.length === 1 && near(start.turns[0].from, 4, 0.5) && near(start.turns[0].degPerSec, -45, 2) && /anticlockwise from 0:0[34]\.\d to .*from standing/.test(start.words), start.words);
  const back = read(8, frame(t => (t < 4 ? 45 * t : 180 - 30 * (t - 4))));
  check('(a) clockwise, then turned back slower at 4 s: two parts, each its own rate', !back.turn && back.turns?.length === 2 && near(back.turns[0].degPerSec, 45, 2) && near(back.turns[1].degPerSec, -30, 2) && near(back.turns[1].from, 4, 0.5) && /then turns back/.test(back.words), back.words);
  const edit = read(8, (x, y, t) => (t < 4 ? turned(A, x, y, 45 * t) : turned(B, x, y, 90 * t)), [4]);
  check('(a) two turns across a cut: one a shot, 45 and 90 degrees a second, and neither "stops"', !edit.turn && edit.turns?.length === 2 && near(edit.turns[0].degPerSec, 45, 2) && near(edit.turns[1].degPerSec, 90, 4) && !/stops|back/.test(edit.words), edit.words);
}

// ─── (b) no turn, and a steady one ──────────────────────────────────────────
{
  const hand = read(8, frame(t => 3 * Math.sin((2 * Math.PI * t) / 3)));
  check('(b) a hand rolling three degrees each way is no turn', !hand.turn && !hand.turns, hand.words || 'none');
  const lean = read(6, frame(t => 20 * Math.max(0, Math.min(1, t - 1)) - 20 * Math.max(0, Math.min(1, t - 4))));
  check('(b) a skier\'s camera leaning 20 degrees in a second, and back three later, is no turn', !lean.turn && !lean.turns, lean.words || 'none');
  const slide = read(6, (x, y, t) => 20 + at(A, x + 80 - 8 * t, y + 150));
  check('(b) a slide is no turn', !slide.turn && !slide.turns, slide.words || 'none');
  const stood = read(4, ground);
  check('(b) a standing picture is no turn', !stood.turn && !stood.turns, stood.words || 'none');
  const steady = read(6, frame(t => 45 * t)), cut = read(8, (x, y, t) => (t < 4 ? turned(A, x, y, 45 * t) : turned(B, x, y, 45 * t)), [4]);
  check('(b) a steady turn is still the one turn, under a cut or not', near(steady.turn?.period ?? 0, 8, 0.2) && near(cut.turn?.period ?? 0, 8, 0.2) && steady.turns.length === 1 && cut.turns.length === 1
    && /^turns clockwise as one body, once every (7\.9|8\.0|8\.1) s$/.test(steady.words), `${steady.words}; cut: ${cut.words}`);
}

// ─── (c) dish or camera ─────────────────────────────────────────────────────
{
  const disc = (cx, cy, r, under) => (x, y, t) => (Math.hypot(x - cx, y - cy) < r ? turned(A, x, y, 45 * t, cx, cy) : under(x, y));
  const say = r => `${r.words || 'no turn'}; ${JSON.stringify(r.turnRound)}`;
  const mid = read(4, disc(160, 90, 80, ground)), off = read(4, disc(130, 95, 70, ground));
  check('(c) a disc on a still textured ground: the turn is found, and it is the dish', near(mid.turn?.period ?? 0, 8, 0.2) && mid.turnRound?.dish && /the dish is turned/.test(mid.by), say(mid));
  check('(c) and off the middle of the frame', near(off.turn?.period ?? 0, 8, 0.2) && off.turnRound?.dish, say(off));
  const cockpit = read(5, (x, y, t) => (Math.hypot(x - 160, y - 90) < 80 ? turned(A, x, y, 30 * Math.min(t, 2)) : ground(x, y)));
  check('(c) a view leaning a sixth of a turn inside a still surround (a cockpit, a bike) is not called a dish', cockpit.turns?.length === 1 && !cockpit.turnRound?.dish, say(cockpit));
  const whole = read(4, frame(t => 45 * t)), black = read(4, disc(160, 90, 80, () => 4));
  check('(c) the whole frame turning, or a disc on black: either, as before', whole.turn && black.turn && !whole.turnRound?.dish && !black.turnRound?.dish && /a turned dish or a rolling camera/.test(whole.by), `${say(whole)}; ${say(black)}`);
  const logo = read(4, (x, y, t) => (x > 270 && y < 35 ? ground(x, y) : turned(A, x, y, 45 * t))), caption = read(4, (x, y, t) => (y > 150 && x > 60 && x < 260 ? ground(x, y) : turned(A, x, y, 45 * t)));
  check('(c) a logo or a caption standing still over a turning frame is no table', logo.turn && caption.turn && !logo.turnRound?.dish && !caption.turnRound?.dish, `${say(logo)}; ${say(caption)}`);
}

// ─── (d) end to end ─────────────────────────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
try {
  const good = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'reelreader', 'testset', 'good-take.mp4'), file = path.join(dir, 'back.mp4');
  spawnSync(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-t', '10', '-i', good, '-vf', "rotate=a='if(lt(t,5),PI/4*t,PI/4*(10-t))':c=black", '-crf', '20', file]);
  const opts = { rate: 10, frames: 6, quiet: true, report: false, faces: false, text: false, cadence: false, structure: false };
  const r = await watchVideo(file, { ...opts, out: path.join(dir, 'o') }), p = r.design.physics;
  check('(d) the good take turned there and back: both parts, near 5 s', p.turns?.length === 2 && near(p.turns[0].degPerSec, 45, 3) && near(p.turns[1].degPerSec, -45, 3) && near(p.turns[1].from, 5, 0.6), turnWords(p));
  check('(d) the liquid keeps its own flow (the key\'s 2 to 8), not the turn\'s churn', p.own.med >= 1.5 && p.own.med <= 8, `own ${p.own.med.toFixed(2)}`);
  const md = fs.readFileSync(path.join(dir, 'o', 'summary.md'), 'utf8');
  check('(d) the summary\'s line and the Overall both say it', /- turning: the whole picture turns as one body, clockwise from 0:00\.0 to/.test(md) && /The whole picture turns as one body, clockwise/.test(md) && /then turns back; anticlockwise/.test(md), md.split('\n').find(l => /- turning/.test(l)) ?? 'no line');
  check('(d) and it reads liquid by itself: the turn is not held against its own motion', r.mode.liquid && r.mode.how === 'footage', r.mode.line.slice(0, 160));

  // ─── (e) real liquid with grain (R-384) ───────────────────────────────────
  // On real liquid footage with added temporal grain, per-pair coherence read
  // 0.00 where the liquid kept flowing. Clip-pooled coherence must keep both
  // within 30% of the clean reading of the same 6 s clip.
  const turnedClip = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'reelreader', 'testset', 'turned-take.mp4');
  const makeNoisy = (src, n, outFile) => spawnSync(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-t', '6', '-an', '-vf', `noise=alls=${n}:allf=t`, '-c:v', 'libx264', '-crf', '16', outFile]);
  const good20File = path.join(dir, 'good-20.mp4'), turned12File = path.join(dir, 'turned-12.mp4');
  makeNoisy(good, 20, good20File);
  makeNoisy(turnedClip, 12, turned12File);
  const gOpts = { ...opts, to: 6 };
  const gClean = (await watchVideo(good, { ...gOpts, out: path.join(dir, 'gc') })).design.physics.own.med;
  const g20 = (await watchVideo(good20File, { ...gOpts, out: path.join(dir, 'g20') })).design.physics.own.med;
  const tClean = (await watchVideo(turnedClip, { ...gOpts, out: path.join(dir, 'tc') })).design.physics.own.med;
  const t12 = (await watchVideo(turned12File, { ...gOpts, out: path.join(dir, 't12') })).design.physics.own.med;
  check('(e) good-take with noise=alls=20 keeps its own flow within 30% of clean',
    gClean > 0 && Math.abs(g20 - gClean) <= 0.3 * gClean, `clean ${gClean?.toFixed(2)}, alls=20 ${g20?.toFixed(2)}`);
  check('(e) turned-take with noise=alls=12 keeps its own flow within 30% of clean',
    tClean > 0 && Math.abs(t12 - tClean) <= 0.3 * tClean, `clean ${tClean?.toFixed(2)}, alls=12 ${t12?.toFixed(2)}`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
