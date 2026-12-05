/**
 * Known answers for the dead-stretch read (scripts/watchdead.mjs, R-151).
 *
 *   (a) onsets on sound made here, no video: silence and a steady hum have
 *       none; a hum that starts halfway has one, where it starts; a made
 *       voice (syllables of a 140 Hz buzz at an uneven pace) has one for
 *       about every syllable.
 *   (b) on thumbnails made here: too few samples give null; a cut and a
 *       title card are new picture, so a still interrupted by them breaks
 *       into stretches too short to count.
 *   (c) end to end on made 12 s clips with sound, read at 4 a second:
 *         gap        drifting dye 0-4 s, a held frame 4-9 s, drift again,
 *                    all silent: one silent stretch, from about 4.5 s (half
 *                    a second into the hold, when there is a held frame to
 *                    compare with) to 9 s;
 *         gap at 10/s the same clip at 10 a second: the same stretch;
 *         talk       one held frame for 12 s under the made voice: no
 *                    stretch, and the picture held nearly all the time;
 *         hum        one held frame under a steady 120 Hz hum: one stretch
 *                    of nearly the whole clip, its sound "steady";
 *         sway       dye swaying back and forth on a one-second cycle,
 *                    silent: plenty of motion, nothing new, one stretch of
 *                    nearly the whole clip;
 *         drift      dye drifting at a third of the known-answer speed,
 *                    silent: always new, no stretch;
 *       design.json carries the read under `deadStretches` and summary.md
 *       its line.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { deadStretchRead, soundOnsets } from './watchdead.mjs';
import { TW, TH } from './watchcuts.mjs';
import { blobTake } from './watchreadtest.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const show = d => (d ? `${d.count} stretches [${d.stretches.map(s => `${s.from}-${s.to} ${s.sound}`).join(', ')}], held ${d.pictureHoldShare}` : 'null');

// ─── made sound ─────────────────────────────────────────────────────────────
const SR = 8000, SEC = 12;
const pcmOf = f => Int16Array.from({ length: SR * SEC }, (_, i) => Math.max(-32767, Math.min(32767, Math.round(f(i / SR) * 32767))));
const hum = t => 0.1 * Math.sin(2 * Math.PI * 120 * t) + 0.03 * Math.sin(2 * Math.PI * 240 * t);
// Syllables of 0.1 to 0.25 s with gaps of 0.05 to 0.3 s, at an uneven pace.
const syl = (() => {
  let s = 4242, t = 0.05; const out = [];
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  while (t < SEC) { const d = 0.1 + 0.15 * rnd(); out.push([t, t + d]); t += d + 0.05 + 0.25 * rnd(); }
  return out;
})();
const voice = t => {
  const z = syl.find(([a, b]) => t >= a && t < b);
  if (!z) return 0;
  const p = (t - z[0]) / (z[1] - z[0]), env = Math.sin(Math.PI * p);
  let v = 0; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * 140 * h * t) / h;
  return 0.12 * env * v;
};

// ─── (a) onsets ─────────────────────────────────────────────────────────────
{
  check('(a) silence: no onsets', soundOnsets(pcmOf(() => 0)).length === 0);
  check('(a) a steady hum: no onsets', soundOnsets(pcmOf(hum)).length === 0, soundOnsets(pcmOf(hum)).length);
  const late = soundOnsets(pcmOf(t => (t >= 6 ? hum(t) : 0)));
  check('(a) a hum from 6 s: one onset, at 6 s', late.length === 1 && Math.abs(late[0] - 6) < 0.05, late.map(x => x.toFixed(2)).join(', '));
  const v = soundOnsets(pcmOf(voice));
  check(`(a) the made voice: about one onset a syllable (${syl.length} syllables; 0.8 to 1.2 of that)`, v.length >= 0.8 * syl.length && v.length <= 1.2 * syl.length, v.length);
}

// ─── (b) thumbnails made here ───────────────────────────────────────────────
{
  const flat = v => new Float32Array(TW * TH).fill(v);
  const rowsAt = (n, f = () => ({})) => Array.from({ length: n }, (_, k) => ({ t: k / 4, ...f(k) }));
  check('(b) three samples: null', deadStretchRead({ thumbs: [flat(0.1), flat(0.2), flat(0.3)], rows: rowsAt(3), rate: 4 }) === null);
  const still = deadStretchRead({ thumbs: Array.from({ length: 40 }, () => flat(0.3)), rows: rowsAt(40), rate: 4 });
  check('(b) a 10 s still, no sound: one stretch from 0.5 s to 10 s', still?.count === 1 && still.stretches[0].from === 0.5 && still.stretches[0].to === 10 && still.stretches[0].sound === 'silent' && !still.hasSound, show(still));
  // Stills cut every 1.5 s, and a title card in a still: each a new picture.
  const cutEvery = deadStretchRead({ thumbs: Array.from({ length: 48 }, (_, k) => flat(0.1 + 0.15 * (Math.floor(k / 6) % 4))), rows: rowsAt(48, k => ({ cut: k > 0 && k % 6 === 0 })), rate: 4 });
  check('(b) stills cut every 1.5 s: no stretch (each still is 1 s of nothing after its first half second)', cutEvery?.count === 0, show(cutEvery));
  const titled = deadStretchRead({ thumbs: Array.from({ length: 24 }, () => flat(0.3)), rows: rowsAt(24, k => ({ title: k >= 8 && k < 10 })), rate: 4 });
  check('(b) a 6 s still with a title card at 2 s: one stretch, after the card (2.5 s to 6 s; the 1.5 s before it is too short)', titled?.count === 1 && titled.stretches[0].from === 2.5 && titled.stretches[0].to === 6, show(titled));
}

// ─── (c) end to end ─────────────────────────────────────────────────────────
const ff = findFfmpeg();
const W = 320, H = 180, FPS = 30;
const WARM = [[230, 90, 20], [200, 20, 120], [240, 200, 40]], COOL = [[20, 160, 200], [40, 200, 90], [90, 60, 220]];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchdead-'));
const run = (args, input) => new Promise((res, rej) => {
  const p = spawn(ff, args, { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] });
  let err = ''; p.stderr.on('data', d => { err += d; });
  p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`))));
  if (input) input(p.stdin);
});
async function clip(name, frame, sound, rate = 4) {
  const file = path.join(dir, `${name}.mkv`);
  if (!fs.existsSync(file)) {
    const wav = path.join(dir, `${name}.s16`);
    const pcm = pcmOf(sound);
    fs.writeFileSync(wav, Buffer.from(pcm.buffer));
    await run(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
      '-f', 's16le', '-ar', String(SR), '-ac', '1', '-i', wav, '-c:v', 'libvpx', '-b:v', '3M', '-c:a', 'pcm_s16le', '-shortest', file], async stdin => {
      for (let f = 0; f < FPS * SEC; f++) if (!stdin.write(frame(f))) await new Promise(r => stdin.once('drain', r));
      stdin.end();
    });
  }
  const out = path.join(dir, `${name}-${rate}-out`);
  const r = await watchVideo(file, { out, rate, frames: 12, quiet: true, liquid: false, report: false, faces: false });
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  const line = fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('\n').find(l => l.startsWith('- dead stretches')) ?? '';
  return { d: r.deadStretches, dj: dj.deadStretches, line };
}

const silent = () => 0;
const drift = blobTake(31, [...WARM, ...COOL], 0.6, W, H);
const held = drift(4 * FPS);
const G = await clip('gap', f => (f >= 4 * FPS && f < 9 * FPS ? held : drift(f)), silent);
const G10 = await clip('gap', null, null, 10);
const stillFrame = blobTake(32, [...COOL, ...WARM], 0, W, H)(0);
const T = await clip('talk', () => stillFrame, voice);
const Hm = await clip('hum', () => stillFrame, hum);
const swayTake = blobTake(33, [...WARM, ...COOL], 1.2, W, H);
const S = await clip('sway', f => swayTake(Math.abs(((f + 15) % 30) - 15)), silent);
const slow = blobTake(34, [...WARM, ...COOL], 0.2, W, H);
const D = await clip('drift', f => slow(f), silent);
console.log(`  gap:      ${show(G.d)}\n  gap 10/s: ${show(G10.d)}\n  talk:     ${show(T.d)}\n  hum:      ${show(Hm.d)}\n  sway:     ${show(S.d)}\n  drift:    ${show(D.d)}`);

const one = (d, a, b, sound, tol = 0.35) => d?.count === 1 && Math.abs(d.stretches[0].from - a) <= tol && Math.abs(d.stretches[0].to - b) <= tol && d.stretches[0].sound === sound;
check('(c) design.json carries the read under deadStretches', JSON.stringify(G.dj) === JSON.stringify(G.d) && G.dj?.hasSound === true);
check('(c) summary.md has the line, with the stretch', /^- dead stretches .*: 1, .* 0:04\.\d to 0:0[89]\.\d .*silent/.test(G.line), G.line);
check('(c) gap: one silent stretch, about 4.5 s to 9 s', one(G.d, 4.5, 9, 'silent'), show(G.d));
check('(c) gap at 10 a second: the same stretch', one(G10.d, 4.5, 9, 'silent'), show(G10.d));
check('(c) talk: no stretch under the voice, the picture held over 0.9 of the time', T.d?.count === 0 && T.d.pictureHoldShare > 0.9, show(T.d));
check('(c) talk: summary.md says none', /: none; held picture 9\d%/.test(T.line), T.line);
check('(c) hum: one steady stretch of nearly the whole clip (0.5 s to 12 s)', one(Hm.d, 0.5, 12, 'steady'), show(Hm.d));
check('(c) sway: moving all the time, yet one silent stretch of nearly the whole clip', one(S.d, 0.5, 12, 'silent', 0.6), show(S.d));
check('(c) drift: always new, no stretch', D.d?.count === 0 && D.d.pictureHoldShare < 0.1, show(D.d));

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
