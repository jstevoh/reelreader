/**
 * Known answers for the hook score (scripts/watchhook.mjs, R-141).
 *
 *   (a) on reads made here, no video: each component's known score (a face a
 *       quarter of the frame tall scores full, a small one about half and a
 *       bit; sound by 0.5 s full and at 3 s nothing; text by 1.5 s full, by
 *       3 s 0.6; a cut adds a quarter); a component not read is left out and
 *       the weights of the rest still add to 1; the voice read, where it
 *       ran, is half the sound part; the opening is the window's first three
 *       seconds, not the file's.
 *   (b) end to end on three made clips of six seconds, read at 4 a second
 *       with the face detector off (the detector's own known answers are in
 *       watchscaletest.mjs):
 *         still  one grey frame, no sound;
 *         busy   drifting colour, a hard cut at 1.5 s, a tone from 0.2 s;
 *         late   the first frame held for three seconds, then drifting, a
 *                tone from 2.5 s.
 *       busy scores strong (70 and up), still weak (under 40) from one
 *       component of four, late between them and at least 30 under busy.
 *       design.json carries the read under `hook`, and the report a section
 *       with the score and a row for each part.
 *   (c) the weights are whoever runs it's to set (the owner, 2026-12-05):
 *       `tuned` lays a config's `weights.hook` and a call's `weights` over
 *       HOOK, later over earlier, and refuses a misspelt key, a score it does
 *       not know, a negative or non-number value and weights adding to 0.
 *       End to end: the late clip, which scores 4 on the defaults, scores 0
 *       with the sound weighted 0 through a config file, and 50 with the
 *       sound alone weighted and its onset counted full up to 3 s through
 *       the call's `weights` (half: its tone is no voice); the summary line and the report say which keys
 *       were set.
 *   (d) the opening's raw numbers beside the score (hookTelemetry, v0.4.0
 *       item 4): made sound at -20 dBFS for 2 s then -40 to 12 s reads +20
 *       dB against the body and against 2 to 10 s; hum at -50 dBFS until
 *       1.5 s then a -20 sound has its -35 dB onset at 1.5 s, where the
 *       score's -45 floor would have heard nothing until then either but
 *       hum at -42 would fire at 0; cuts at 1, 2.5 and 3.5 s are 2 in the
 *       first three seconds; the first sample's level, spread and
 *       saturation are passed through; no sound gives nulls. End to end:
 *       the late clip's tone onset reads 2.5 s and its opening far quieter
 *       than its body, busy's cut is counted, and the score is the one
 *       hookRead gave.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { hookRead, onsetScore, HOOK, hookTelemetry } from './watchhook.mjs';
import { tuned } from './watchconfig.mjs';
import { blobTake } from './watchreadtest.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const parts = h => Object.entries(h.components).map(([k, v]) => `${k} ${v.score}`).join(', ');

// ─── (a) reads made here ────────────────────────────────────────────────────
{
  const rows = (motion, loudFrom = null, from = 0) => Array.from({ length: 24 }, (_, k) => ({ t: from + k / 4, motion, loud: loudFrom == null ? -90 : k / 4 >= loudFrom ? -20 : -90 }));
  check('(a) onset: by 0.5 s full, at 1.75 s half, at 3 s and never nothing', onsetScore(0.25) === 1 && onsetScore(1.75) === 0.5 && onsetScore(3) === 0 && onsetScore(null) === 0,
    [0.25, 1.75, 3, null].map(s => onsetScore(s)).join(', '));
  const big = hookRead({ rows: rows(3, 0), opening: { frames: 3, hasFace: true, faceCount: 1, maxFaceHeight: 0.3 }, hasAudio: true, text: [{ t: 0.5 }] });
  check('(a) every part full: 100, strong, all four used', big.score === 100 && big.band === 'strong' && big.used.length === 4, `${big.score}, ${parts(big)}`);
  const small = hookRead({ rows: rows(0), opening: { frames: 3, hasFace: true, faceCount: 2, maxFaceHeight: 0.05 } });
  check('(a) a face a twentieth of the frame tall: 0.6', small.components.face.score === 0.6 && /2 at once/.test(small.components.face.why), small.components.face.why);
  check('(a) no text reader and no sound track: two parts left out, the rest weighted 0.5 and 0.5',
    small.used.join() === 'face,motion' && small.components.face.weight === 0.5 && small.components.motion.weight === 0.5 && small.components.text.score === null && small.components.sound.score === null && small.score === 30 && /from 2 of 4/.test(small.lines[0]),
    `${small.score}; ${small.lines[0]}`);
  // An opening that is all title card (R-183): not "fewer than two samples".
  const card = hookRead({ rows: rows(0).map(r => ({ ...r, title: true })) });
  check('(a) a title-card opening: motion not read, and it says why', card.components.motion.score === null && /title card/.test(card.components.motion.why), card.components.motion.why);
  const cut = hookRead({ rows: rows(0), cutTimes: [1, 2, 5] });
  check('(a) a still opening with two cuts inside it (the third after): motion 0.5', cut.components.motion.score === 0.5 && cut.components.motion.cuts === 2, cut.components.motion.why);
  const late = hookRead({ rows: rows(0), text: [{ t: 2.2 }, { t: 4 }] }), none = hookRead({ rows: rows(0), text: [{ t: 3.5 }] });
  check('(a) text at 2.2 s: 0.6; text only after 3 s: 0', late.components.text.score === 0.6 && none.components.text.score === 0, `${late.components.text.score}, ${none.components.text.score}`);
  const tr = hookRead({ rows: rows(0), text: { opening: { textBy3s: true, firstAt: 1.0 } } }), tn = hookRead({ rows: rows(0), text: { opening: { textBy3s: false, firstAt: null } } }), te = hookRead({ rows: rows(0), text: { error: 'x', lines: [] } });
  check('(a) the text read\'s own shape: first at 1 s full, none 0, a failed read not read', tr.components.text.score === 1 && tn.components.text.score === 0 && te.components.text.score === null,
    `${tr.components.text.score}, ${tn.components.text.score}, ${te.components.text.score}`);
  const voice = hookRead({ rows: rows(0, 0), hasAudio: true, audio: { firstSpeechSec: 1.75 } });
  check('(a) sound at once and a voice at 1.75 s: sound part 0.75', voice.components.sound.score === 0.75 && /a voice at 1.8 s/.test(voice.components.sound.why), voice.components.sound.why);
  const noVoice = hookRead({ rows: rows(0, 0), hasAudio: true, audio: { firstSpeechSec: null } });
  check('(a) music at once and no voice in a read that looked: 0.5', noVoice.components.sound.score === 0.5 && /no voice/.test(noVoice.components.sound.why), noVoice.components.sound.why);
  const shifted = hookRead({ rows: rows(3, null, 10).map(r => ({ ...r, motion: r.t < 13 ? 0 : 3 })), from: 10 });
  check('(a) a window from 10 s: the opening is 10 to 13 s (still), not the file\'s start', shifted.components.motion.score === 0, shifted.components.motion.why);
  const ws = Object.values(HOOK.weights).reduce((a, b) => a + b, 0);
  check('(a) the weights add to 1', Math.abs(ws - 1) < 1e-9, ws);
}

// ─── (b) end to end ─────────────────────────────────────────────────────────
const ff = findFfmpeg();
const W = 320, H = 180, FPS = 30, SEC = 6;
const WARM = [[230, 90, 20], [200, 20, 120], [240, 200, 40]], COOL = [[20, 160, 200], [40, 200, 90], [90, 60, 220]];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchhook-'));
function clip(name, frame, toneFrom = null) {
  const raw = Buffer.concat(Array.from({ length: FPS * SEC }, (_, f) => frame(f)));
  const v = path.join(dir, `${name}-v.mkv`), file = path.join(dir, `${name}.mkv`);
  const run = args => { const p = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input: raw, maxBuffer: 1 << 30 }); if (p.status) throw new Error(String(p.stderr)); };
  run(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', toneFrom == null ? file : v]);
  if (toneFrom != null) {
    const ms = Math.round(toneFrom * 1000);
    run(['-i', v, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${SEC}`, '-filter_complex', `[1:a]adelay=${ms}:all=1,apad[a]`, '-map', '0:v', '-map', '[a]', '-t', String(SEC), '-c:v', 'copy', '-c:a', 'pcm_s16le', file]);
  }
  return file;
}
async function read(name, file, extra = {}) {
  const out = path.join(dir, `${name}-out`);
  const r = await watchVideo(file, { out, rate: 4, frames: 12, quiet: true, liquid: false, faces: false, text: false, ...extra });
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  const html = fs.existsSync(path.join(out, 'report.html')) ? fs.readFileSync(path.join(out, 'report.html'), 'utf8') : '';
  return { h: r.hook, dj: dj.hook, html };
}

const grey = Buffer.alloc(W * H * 3, 120);
const driftA = blobTake(31, WARM, 3, W, H), driftB = blobTake(32, COOL, 3, W, H), driftC = blobTake(33, [...WARM, ...COOL], 3, W, H);
const still = await read('still', clip('still', () => grey));
const busy = await read('busy', clip('busy', f => (f < 1.5 * FPS ? driftA(f) : driftB(f)), 0.2));
const lateFile = clip('late', f => driftC(Math.max(0, f - 3 * FPS)), 2.5);
const late = await read('late', lateFile);
for (const [n, x] of [['still', still], ['busy', busy], ['late', late]]) console.log(`  ${n}: ${x.h?.lines[0]}`);

check('(b) busy: strong (70 and up), motion, cut and sound all read', busy.h?.score >= 70 && busy.h.components.motion.cuts >= 1 && busy.h.components.sound.soundSec <= 0.5, busy.h && `${busy.h.score}, ${parts(busy.h)}`);
check('(b) still: weak (under 40), from motion alone (no face read, no text reader, no sound track)', still.h?.score < 40 && still.h.used.join() === 'motion', still.h && `${still.h.score}, used ${still.h.used}`);
// The made clips above leave the on-screen text read off, so their numbers
// stay those of three parts. With it on, the hook takes the text read itself
// (R-64): the grey still has no words, so text reads 0 and joins motion.
const stillText = await read('still-text', clip('still-text', () => grey), { text: true });
check('(b) with the text read on: the still\'s text part read, 0 (no words on screen), used with motion',
  stillText.h?.components.text.score === 0 && stillText.h.used.join() === 'motion,text' && /no words on screen/.test(stillText.h.lines[0]),
  stillText.h && `${stillText.h.components.text.score}, used ${stillText.h.used}`);
check('(b) late: under busy by 30 or more, its sound from about 2.5 s', late.h?.score <= busy.h?.score - 30 && Math.abs(late.h.components.sound.soundSec - 2.5) <= 0.15 && late.h.score > still.h.score,
  late.h && `${late.h.score} vs ${busy.h?.score}; sound at ${late.h.components.sound.soundSec}`);
check('(b) design.json carries the read under hook, without the summary lines', busy.dj?.score === busy.h?.score && busy.dj.components?.motion && !('lines' in busy.dj), busy.dj && Object.keys(busy.dj).join(', '));
check('(b) the report has a hook section with the score and a row for each of the four parts, its sources labelled',
  /id="hook"/.test(busy.html) && busy.html.includes(`${busy.h?.score} of 100`) && ['face', 'motion', 'text', 'sound'].every(k => busy.html.includes(`<td>${k}</td>`)) && /id="hook"[\s\S]{0,400}class="src"/.test(busy.html),
  busy.html ? `${(busy.html.match(/<td>(face|motion|text|sound)<\/td>/g) ?? []).length} part rows` : 'no report');

// ─── (c) the weights, set by whoever runs it ───────────────────────────────
{
  const t = tuned('hook', HOOK, { hook: { weights: { face: 0.5 }, motionFull: 4 } }, { hook: { motionFull: 6 } });
  check('(c) config then call: face 0.5, the call\'s motionFull 6 over the config\'s 4, the rest default, the keys named',
    t.values.weights.face === 0.5 && t.values.weights.motion === 0.3 && t.values.motionFull === 6 && t.values.faceFull === HOOK.faceFull && t.changed.join() === 'weights.face,motionFull',
    `${JSON.stringify(t.values.weights)}, ${t.values.motionFull}, ${t.changed}`);
  const none = tuned('hook', HOOK, {}, null);
  check('(c) nothing set: HOOK itself, nothing named', none.values.motionFull === HOOK.motionFull && !none.changed.length);
  const refuses = [
    [{ hook: { WEIGHT: { face: 1 } } }, /no setting "WEIGHT"/],
    [{ hook: { weights: { faces: 1 } } }, /no setting "weights.faces"/],
    [{ hookk: {} }, /no score "hookk"/],
    [{ hook: { motionFull: -1 } }, /0 or more/],
    [{ hook: { motionFull: '3' } }, /0 or more/],
    [{ hook: { weights: 1 } }, /wants an object/],
    [{ hook: { weights: { face: 0, motion: 0, text: 0, sound: 0 } } }, /add to 0/],
  ].map(([layer, re]) => { try { tuned('hook', HOOK, layer); return 'accepted'; } catch (e) { return re.test(e.message) ? 'ok' : e.message; } });
  check('(c) refused, each with its reason: a misspelt key or score, a negative, a string, an object\'s place, weights adding to 0', refuses.every(x => x === 'ok'), refuses.join(' | '));

  const cfg = path.join(dir, 'reelreader.config.json');
  fs.writeFileSync(cfg, JSON.stringify({ weights: { hook: { weights: { sound: 0 } } } }));
  const quiet = await read('late-cfg', lateFile, { config: cfg });
  const loud = await read('late-call', lateFile, { weights: { hook: { weights: { face: 0, motion: 0, text: 0, sound: 1 }, onsetFull: 3 } } });
  console.log(`  late, sound weighted 0 by the config: ${quiet.h?.lines[0]}\n  late, sound alone by the call: ${loud.h?.lines[0]}`);
  check('(c) a config file weighting the sound 0: the late clip 4 -> 0, from motion alone, the line names weights.sound',
    quiet.h?.score === 0 && quiet.h.used.join() === 'motion' && /weights set by the config or caller: weights.sound/.test(quiet.h.lines[0]), quiet.h && `${quiet.h.score}; used ${quiet.h.used}`);
  // The tone is not a voice (the voice read, R-122, finds none), so the sound
// part is half: the sound's onset full, the voice's nothing.
check('(c) a call\'s weights, sound alone and full up to 3 s: the late clip 50 (a tone, no voice), the report says who set them, its table in the new full marks',
    loud.h?.score === 50 && loud.h.components.sound.voiceSec === null && /whoever ran it set weights.face, weights.motion, weights.text, weights.sound, onsetFull/.test(loud.html) && /Full by 3 s, nothing at 3 s/.test(loud.html),
    loud.h && `${loud.h.score}; tuned ${loud.h.tuned}`);
  let bad = '';
  try { await read('late-bad', lateFile, { weights: { hook: { weights: { faces: 1 } } } }); bad = 'accepted'; } catch (e) { bad = e.message; }
  // Since R-150 the run checks every section through scripts/watchweights.mjs, whose message names the path.
  check('(c) a run with a misspelt weight stops and says so, not a quiet default', /weights\.hook \(useWeights\)\.weights\.faces is not a weight/.test(bad), bad);
}

// ─── (d) the opening's raw numbers ─────────────────────────────────────────
{
  const SR = 8000, sq = (sec, dbAt) => Int16Array.from({ length: sec * SR }, (_, i) => Math.round((i % 2 ? 1 : -1) * 32767 * 10 ** (dbAt(i / SR) / 20)));
  const t1 = hookTelemetry({ pcm: sq(12, t => (t < 2 ? -20 : -40)) });
  check('(d) -20 dBFS for 2 s, then -40: +20 dB against the body and against 2 to 10 s', Math.abs(t1.first2sDbVsBody - 20) <= 0.1 && Math.abs(t1.first2sDbVs2To10s - 20) <= 0.1 && t1.audioOnsetSec35 === 0, JSON.stringify(t1));
  const t2 = hookTelemetry({ pcm: sq(6, t => (t < 1.5 ? -42 : -20)) });
  check('(d) hum at -42 dBFS, a sound from 1.5 s: the -35 dB onset at 1.5 s (the -45 floor hears the hum at 0)', t2.audioOnsetSec35 === 1.5, t2.audioOnsetSec35);
  const rows = Array.from({ length: 24 }, (_, k) => ({ t: k / 4, motion: k < 4 ? 0 : 2, lum: k ? 0.9 : 0.25, sat: k ? 0.1 : 0.6, title: k === 1 }));
  const t3 = hookTelemetry({ rows, cutTimes: [1, 2.5, 3.5], spread: [140, 10] });
  // Samples 1 to 11 are in [0, 3) after the first; 1 is a title card: 2..3 at 0, 4..11 at 2, a mean of 1.6.
  check('(d) 2 cuts in the first 3 s, mean motion 1.6 (title left out), the first sample\'s 0.25 luma, 140 spread, 0.6 saturation, no sound nulls',
    t3.first3sCuts === 2 && t3.first3sMotion === 1.6 && t3.firstFrameLuma === 0.25 && t3.firstFrameContrast === 140 && t3.firstFrameSat === 0.6 && t3.first2sDbVsBody === null && t3.audioOnsetSec35 === null, JSON.stringify(t3));
  check('(d) end to end: late\'s tone onset at 2.5 s, its opening 20 dB and more under its body; busy\'s cut counted; the score is hookRead\'s',
    Math.abs(late.dj?.audioOnsetSec35 - 2.5) <= 0.15 && late.dj.first2sDbVsBody <= -20 && busy.dj?.first3sCuts >= 1 && busy.dj.score === busy.h.score && Number.isFinite(busy.dj.firstFrameLuma) && Number.isFinite(busy.dj.firstFrameContrast),
    `late ${late.dj?.audioOnsetSec35} s, ${late.dj?.first2sDbVsBody} dB; busy ${busy.dj?.first3sCuts} cuts`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
