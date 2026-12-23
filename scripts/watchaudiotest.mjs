#!/usr/bin/env node
/**
 * The speech, music and silence read (PLAN R-122, scripts/watchaudio.mjs).
 *
 *   node scripts/watchaudiotest.mjs
 *
 * Each measure is held to 8 kHz signals made here, whose answers are known
 * because they were made that way:
 *
 *   (a) the FFT: a 1 kHz sine in 256 points puts its energy in bin 32 and
 *       nowhere else (within 1e-9), and an impulse is flat;
 *   (b) silence: 10 s of zeros is all silent, no voice, no first speech;
 *   (c) a steady 440 Hz tone: in the speech band and tonal (flatness under
 *       0.2) but never a voice, since it never rises and falls;
 *   (d) a chord held as a music bed (220, 277, 330, 440, 554 Hz with their
 *       harmonics, a slow 0.5 Hz swell): in the band and harmonic, read as
 *       no voice, and its loudness range under 6 dB;
 *   (e) syllable-paced "speech": a 140 Hz voice with harmonics through
 *       3400 Hz, its loudness opened and closed syllable by syllable at an
 *       uneven pace (0.12 to 0.32 s each) with a breath every 2 s: a voice
 *       over 60% of the clip, first within 0.1 s of its start, the speech
 *       band over 0.7 of the energy; and music that moves at a syllable's
 *       rate but repeats (plucks every half second over a 4 Hz tremolo
 *       chord, a 4.5 Hz tremolo tone, a 120 bpm click track) is no voice
 *       (before the repetition test the first two read 99%);
 *   (f) white noise: flatness over 0.7, zero-crossing rate near 0.5, no
 *       voice; the same noise opened at the voice's syllable pace (a rattle, bursts
 *       of applause) passes the syllable-rate and repetition tests and is still no voice, kept
 *       out by its flatness (a whisper, being noise, is missed the same way);
 *   (g) a tone at 1.6x full scale, clipped to 16 bits: clippingShare over
 *       0.3, where the same tone at half scale reads 0;
 *   (h) the hook case the read was asked for: 5 s of the music bed and then
 *       the speech over it, the bed ducked 14 dB as a mix does under a
 *       voice: first speech within 0.3 s of 5.0 s (with a 2 s modulation
 *       window it read 4.61 s: the window around 4.6 s already held the
 *       speech; the 1 s window reads 5.25 s);
 *   (i) the voice moved to 300 frames per second, out of the syllable
 *       rate (a 25 Hz flutter), is not a voice: the 3-8 Hz test, and not
 *       the band, does the work;
 *   (j) end to end: a 12 s film made with ffmpeg, a tone for 4 s then the
 *       speech, watched; design.json has audio with first speech near 4 s
 *       and summary.md the voice line; a film with no sound has audio null;
 *   (m) a track with nothing to hear (silentTrack, R-73): digital silence, and
 *       hiss at -64 dB with one click, are silent; the same hiss under one
 *       spoken second, and a quiet room at -45 dB, are not; end to end, a film
 *       with the hiss for its track says "no sound" and no sentence about
 *       music, a beat or loudness, and its audio is null;
 *   (l) loudness comfort (audioComfort, v0.4.0 item 3): a steady tone has
 *       no shock and no spread; a tone stepping between -40 and -20 dBFS
 *       every 2 s over 12 s has three rises of 20 dB (15 a minute; the
 *       drops are not shocks) and a spread of 10 dB; a 997 Hz sine at
 *       ffmpeg's default amplitude, 1/8 (-18.06 dBFS peak), reads -21.1 LUFS
 *       through ffmpeg's EBU R128 meter (a full-scale sine is -3.01 LUFS by
 *       the standard's definition), a true peak of -18.1 and a loudness
 *       range under 1 LU, and design.json carries all five beside the
 *       voice read.
 *   (k) the voice under the chord at about its own level, not ducked, is
 *       still a voice, and the chord alone is none (R-178);
 *   (m) gliding formant speech with consonant bursts and pauses at +6, 0,
 *       -3, -6 and -10 dB under four beds (a held chord, a bass-heavy
 *       score, a moving melody with vibrato, drums and a strum), plus a
 *       table of voice share before and after and the lowest level heard;
 *       thirteen negatives (each bed alone, a solo violin with vibrato and
 *       slides, a solo cello with legato slides and vibrato, a low random
 *       arpeggio, a low random arpeggio under a sweeping filter, a tremolo
 *       pad, hi-hat eighths, applause/noise, a synth arpeggio, a siren) all
 *       under 5% voice; bed-then-speech onset near 4 s; and optional
 *       /usr/bin/say speech where available and non-empty;
 *   (n) drum-and-stab loops repeating at 1.5, 2.0 and 2.4 s bars with
 *       different stab spectra (saw, square and formant-shaped chords, both
 *       exact-repeat and fresh-noise drums, 2-bar and 4-bar progressions)
 *       all read no voice (< 0.03 and firstSpeechSec null), while the made
 *       gliding speech over the 2.0 s formant loop is still heard down to
 *       -10 dB (repeatMinLagSec / repeatCorrMin / repeatSpecMin /
 *       repeatMinCount).
 *
 * Mutants (each tried by hand, 2026-12-05, each turned this red): the
 * modulation gate removed (c, d, h, i, j), the flatness gate removed (f, the
 * opened noise), the gap closing removed (e, h, j), the repetition test removed (e, the plucks and tremolo). About twenty seconds.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fft, audioRead, audioLines, audioComfort, comfortLines, silentTrack } from './watchaudio.mjs';
import { measureLoudness } from './watchplatform.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
const show = a => JSON.stringify(a);

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const SR = 8000;
const toPcm = xs => Int16Array.from(xs, x => Math.max(-32768, Math.min(32767, Math.round(x * 32767))));
const gen = (sec, f) => Array.from({ length: Math.round(sec * SR) }, (_, i) => f(i / SR, i));

// (a) FFT
{
  const re = Float64Array.from({ length: 256 }, (_, i) => Math.sin((2 * Math.PI * 1000 * i) / SR)), im = new Float64Array(256);
  fft(re, im);
  const p = [...re].map((r, k) => Math.hypot(r, im[k]));
  check('a: a 1 kHz sine lands in bin 32 alone', near(p[32], 128, 1e-6) && p.every((x, k) => k === 32 || k === 224 || x < 1e-9), `bin 32 ${p[32].toFixed(3)}`);
  const r2 = new Float64Array(256), i2 = new Float64Array(256); r2[0] = 1; fft(r2, i2);
  check('a: an impulse is flat', [...r2].every((x, k) => near(Math.hypot(x, i2[k]), 1, 1e-12)));
}

const tone = (t, f, a = 0.3) => a * Math.sin(2 * Math.PI * f * t);
const chord = t => {
  const swell = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.5 * t);
  let s = 0; for (const f of [220, 277.2, 329.6, 440, 554.4]) for (let h = 1; h <= 4; h++) s += Math.sin(2 * Math.PI * f * h * t) / h;
  return 0.06 * swell * s;
};
// A voice: harmonics of 140 Hz from 2 to 24 (280-3360 Hz) with a weak
// fundamental and a light vibrato, opened and closed syllable by syllable at
// an uneven pace as talk is (each syllable 0.12 to 0.32 s, mean about 4.5 a
// second, a 0.3 s breath every 2 s). `rate` scales the pace: 25/4.5 makes a
// flutter.
const SYL = (() => { const out = []; let t = 0; while (t < 30) { const d = 0.12 + 0.2 * rnd(); out.push([t, d]); t += d; } return out; })();
const sylEnv = t => { let lo = 0, hi = SYL.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (SYL[m][0] <= t) lo = m; else hi = m - 1; } const [t0, d] = SYL[lo]; return Math.sin(Math.PI * Math.min(1, (t - t0) / d)) ** 1.5; };
const voice = (t, rate = 4.5) => {
  // The phase integrated from the pitch (140 Hz, 2% vibrato at 5 Hz), not
  // f0(t) * t, which would sweep further from 140 Hz the longer it ran.
  const ph = 2 * Math.PI * 140 * (t - (0.02 / (2 * Math.PI * 5)) * Math.cos(2 * Math.PI * 5 * t));
  let s = 0.2 * Math.sin(ph); for (let h = 2; h <= 24; h++) s += Math.sin(ph * h) / Math.sqrt(h);
  const syl = sylEnv((t * rate) / 4.5), breath = (t % 2) < 1.7 ? 1 : 0;
  return 0.08 * s * syl * breath;
};

// (b) silence
{
  const a = audioRead(new Int16Array(10 * SR));
  check('b: silence is all silent with no voice', a.silenceShare === 1 && a.speechActiveShare === 0 && a.firstSpeechSec === null && a.loudnessRangeDb === null, show(a));
  check('b: and its line says no voice', /no voice heard; silent 100%/.test(audioLines(a)[0]), audioLines(a)[0]);
}
// (c) steady tone
{
  const a = audioRead(toPcm(gen(10, t => tone(t, 440))));
  check('c: a steady 440 Hz tone is in the band and tonal but no voice', a.speechBandRatio > 0.95 && a.spectralFlatness < 0.2 && a.speechActiveShare === 0 && a.firstSpeechSec === null, show(a));
}
// (d) music bed
{
  const a = audioRead(toPcm(gen(10, chord)));
  check('d: a held chord is harmonic, mostly in band, and no voice', a.spectralFlatness < 0.3 && a.speechBandRatio > 0.6 && a.speechActiveShare < 0.02 && a.firstSpeechSec === null, show(a));
  check('d: its loudness range is under 6 dB', a.loudnessRangeDb < 6, show(a));
}
// (e) speech
let speechA;
{
  const a = speechA = audioRead(toPcm(gen(10, t => voice(t))));
  check('e: syllable-paced speech is a voice over 60% of the clip', a.speechActiveShare > 0.6, show(a));
  check('e: first speech within 0.1 s of its start', near(a.firstSpeechSec, 0, 0.1), show(a));
  check('e: the speech band holds over 0.7 of the energy', a.speechBandRatio > 0.7, show(a));
  check('e: its line names the voice and when it starts', /a voice in about \d+% of it, first at 0\.\d s/.test(audioLines(a)[0]), audioLines(a)[0]);
}
// (f) noise
{
  const a = audioRead(toPcm(gen(10, () => 0.3 * (rnd() * 2 - 1))));
  check('f: white noise is flat, crosses zero half the time, and no voice', a.spectralFlatness > 0.7 && near(a.zcr, 0.5, 0.05) && a.speechActiveShare === 0, show(a));
}
{
  // Noise opened and closed at the voice's uneven syllable pace (a rattle,
  // bursts of applause, a whisper): it passes the 3-8 Hz and repetition
  // tests, so only the flatness keeps it out.
  const a = audioRead(toPcm(gen(10, t => 0.3 * (rnd() * 2 - 1) * sylEnv(t))));
  check('f: noise opened at the syllable pace is still no voice', a.speechActiveShare < 0.02, show(a));
}
// (e2) music at a syllable's rate that repeats
{
  const plucks = audioRead(toPcm(gen(10, t => 0.3 * Math.sin(2 * Math.PI * 1000 * t) * Math.exp(-12 * (t % 0.5)) + 0.1 * (Math.sin(2 * Math.PI * 330 * t) + Math.sin(2 * Math.PI * 440 * t)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)))));
  const trem = audioRead(toPcm(gen(10, t => 0.3 * Math.sin(2 * Math.PI * 440 * t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 4.5 * t)))));
  const clicks = audioRead(toPcm(gen(10, t => 0.5 * Math.sin(2 * Math.PI * 60 * t) * Math.exp(-30 * (t % 0.5)) + 0.3 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-80 * (t % 0.5)) + 0.05 * Math.sin(2 * Math.PI * 220 * t))));
  check('e: plucks over a 4 Hz tremolo chord, a 4.5 Hz tremolo and a click track are no voice', plucks.speechActiveShare < 0.02 && trem.speechActiveShare < 0.02 && clicks.speechActiveShare < 0.02, `${plucks.speechActiveShare}, ${trem.speechActiveShare}, ${clicks.speechActiveShare}`);
}
// (g) clipping
{
  const hot = audioRead(toPcm(gen(4, t => tone(t, 440, 1.6)))), ok = audioRead(toPcm(gen(4, t => tone(t, 440, 0.5))));
  check('g: a tone at 1.6x full scale is clipped on over 30% of samples', hot.clippingShare > 0.3, show(hot));
  check('g: the same tone at half scale is not clipped', ok.clippingShare === 0, show(ok));
  check('g: the line says so', /clipped on \d+\.\d% of samples/.test(audioLines(hot)[0]), audioLines(hot)[0]);
}
// (h) music then speech
{
  const a = audioRead(toPcm(gen(12, t => chord(t) * 0.2 + (t >= 5 ? voice(t - 5) : 0))));
  check('h: 5 s of music, then speech: first speech within 0.3 s of 5.0 s', near(a.firstSpeechSec, 5, 0.3), show(a));
}
// (k) a voice under a score, not ducked (PLAN R-178)
{
  // The same voice under the held, swelling chord at one and a half times
  // the level of (h)'s ducked bed, about the voice's own: the chord fills
  // the band between syllables. Before the floor-relative level it read 0%
  // voice; the chord alone stays no voice.
  const a = audioRead(toPcm(gen(12, t => chord(t) * 1.5 + voice(t)))), m = audioRead(toPcm(gen(12, t => chord(t) * 1.5)));
  check('k: a voice under a chord at its own level is a voice over 60% of the clip; the chord alone is none', a.speechActiveShare > 0.6 && m.speechActiveShare === 0, `${a.speechActiveShare} vs ${m.speechActiveShare}`);
}
// (i) the voice at a 25 Hz flutter
{
  const a = audioRead(toPcm(gen(10, t => voice(t, 25))));
  check('i: the same voice opened 25 times a second is not a voice', a.speechActiveShare < 0.05, `${show(a)} vs 4.5 a second ${speechA.speechActiveShare}`);
}

// (j) end to end
{
  const { watchVideo, findFfmpeg } = await import('./watch.mjs');
  const ff = findFfmpeg();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-audio-'));
  const wav = path.join(dir, 's.wav');
  const xs = toPcm(gen(12, t => (t < 4 ? tone(t, 440, 0.2) : voice(t - 4))));
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + xs.length * 2, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16);
  hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22); hdr.writeUInt32LE(SR, 24); hdr.writeUInt32LE(SR * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34);
  hdr.write('data', 36); hdr.writeUInt32LE(xs.length * 2, 40);
  fs.writeFileSync(wav, Buffer.concat([hdr, Buffer.from(xs.buffer)]));
  const film = path.join(dir, 'talk.mp4'), mute = path.join(dir, 'mute.mp4');
  const mk = (args, f) => spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=12', ...args, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', f], { stdio: 'inherit' });
  mk(['-i', wav, '-c:a', 'aac', '-b:a', '128k', '-shortest'], film);
  mk([], mute);
  const quiet = { report: false, faces: false, quiet: true, liquid: false };
  const r = await watchVideo(film, { out: path.join(dir, 'o1'), ...quiet });
  const d = JSON.parse(fs.readFileSync(path.join(r.out, 'design.json'), 'utf8'));
  const sum = fs.readFileSync(path.join(r.out, 'summary.md'), 'utf8');
  check('j: design.json carries the audio read, first speech near 4 s', near(d.audio?.firstSpeechSec, 4, 0.4) && d.audio.speechActiveShare > 0.3, show(d.audio));
  check('j: summary.md has the voice line', /^- voice and music \(from the sound alone, a rule of thumb\): a voice in about \d+% of it, first at [34]\.\d s/m.test(sum), sum.split('\n').find(l => /voice and music/.test(l)) ?? 'no line');
  check('j: the result carries it too', r.audio?.firstSpeechSec === d.audio.firstSpeechSec);
  const m = await watchVideo(mute, { out: path.join(dir, 'o2'), ...quiet });
  const dm = JSON.parse(fs.readFileSync(path.join(m.out, 'design.json'), 'utf8'));
  check('j: a film with no sound has audio null and no voice line', dm.audio === null && !/voice and music/.test(fs.readFileSync(path.join(m.out, 'summary.md'), 'utf8')), show(dm.audio));
  // (m) end to end: the hiss of a film transfer with no sound of its own.
  const hiss = path.join(dir, 'hiss.mp4');
  mk(['-f', 'lavfi', '-i', 'anoisesrc=r=48000:a=0.0027:d=12:seed=3', '-c:a', 'aac', '-b:a', '128k', '-shortest'], hiss);
  const h = await watchVideo(hiss, { out: path.join(dir, 'o3'), ...quiet });
  const hs = fs.readFileSync(path.join(h.out, 'summary.md'), 'utf8').split('\n');
  const said = hs.filter(l => !l.startsWith('|') && !/docs\/platforms\.md/.test(l) && /music|beat|loudness|voice/i.test(l) && !/no sound|silent/.test(l));
  check('m: a film whose track is hiss at about -64 dB says "no sound", and nothing of music, a beat or loudness', h.silentTrack && near(h.silentTrack.medianDb, -64, 3) && h.audio === null && h.sync === null && hs.some(l => /^- sound: no sound; the track is silent/.test(l)) && !said.length, `${show(h.silentTrack)} ${said.join(' | ')}`);
  check('m: the film with speech is not silent, nor is one with no track', r.silentTrack === null && m.silentTrack === null);
  fs.rmSync(dir, { recursive: true, force: true });
}

// (m) which tracks hold nothing to hear
{
  const lv = (n, f) => Array.from({ length: n }, (_, k) => f(k));
  check('m: digital silence, and -64 dB hiss with one click, are silent', silentTrack(lv(60, () => -80), 10)?.peakDb === -80 && silentTrack(lv(2100, k => (k === 900 ? -20 : -64)), 10)?.medianDb === -64);
  check('m: one spoken second in 210 s of hiss is a sound; so is a room at -45 dB', silentTrack(lv(2100, k => (k >= 900 && k < 910 ? -25 : -64)), 10) === null && silentTrack(lv(100, () => -45), 10) === null);
  check('m: no track at all is not a silent one', silentTrack(null, 10) === null && silentTrack([], 10) === null);
}

// (l) loudness comfort
{
  const sq = db => (_, i) => (i % 2 ? 1 : -1) * 10 ** (db / 20);   // a square wave's RMS is its height
  const flat = audioComfort(toPcm(gen(12, sq(-20))));
  check('l: a steady level: no shock, no spread', flat.audioShockRatePm === 0 && flat.rmsStdDb === 0 && flat.ebur128Lufs === null, show(flat));
  const step = audioComfort(toPcm(gen(12, (t, i) => sq(Math.floor(t / 2) % 2 ? -20 : -40)(t, i))));
  check('l: -40 and -20 dBFS by turns every 2 s: 3 rises in 12 s, 15 a minute, the drops not counted; spread 10 dB', step.audioShockRatePm === 15 && near(step.rmsStdDb, 10, 0.05), show(step));
  check('l: under two seconds: no shock rate and no spread', audioComfort(toPcm(gen(1.5, sq(-20)))).audioShockRatePm === null);
  // R-213: a 12 dB step wherever it lands in the file's seconds. On whole
  // seconds the one at 5.5 s read 9.3 and 2.7 dB: no shock.
  const at = s => audioComfort(toPcm(gen(12, t => sq(t < s ? -32 : -20)(t, Math.round(t * SR)))));
  const on = at(5), mid = at(5.5), rate = x => x.audioShockRatePm;
  check('l: a 12 dB step at 5.0 s and at 5.5 s is one shock each', rate(on) === 5 && rate(mid) === 5, `${rate(on)} and ${rate(mid)} a minute`);
  const swell = audioComfort(toPcm(gen(12, t => sq(-32 + 12 * Math.max(0, Math.min(1, (t - 3.5) / 4)))(t, Math.round(t * SR)))));
  check('l: the same 12 dB over four seconds is a swell, no shock', rate(swell) === 0, show(swell));
  // A jolt is a shock over the clip's own level: a sting is named, a talker
  // going on after a pause is not, though both are rises.
  const talk = gen(20, t => (t > 8 && t < 9.4 ? 0 : voice(t)));
  const pause = audioComfort(toPcm(talk)), sting = audioComfort(toPcm(talk.map((x, i) => (i / SR > 14.4 && i / SR < 15.6 ? sq(-5)(0, i) : x))), { integrated: -20, truePeak: -5, lra: 6 }, undefined, 60);
  check('l: a talk that stops for 1.4 s and goes on: a rise, no jolt', rate(pause) === 3 && pause.audioJolts.length === 0, show(pause));
  check('l: a sting over the talk at 14.4 s, in a span from 1:00: one jolt at 1:14.4', sting.audioJolts.length === 1 && near(sting.audioJolts[0].t, 74.4, 0.15), show(sting));
  const line = comfortLines(sting)[0], calm = comfortLines({ ebur128Lufs: -16, ebur128LraLu: 7, truePeakDbfs: -1.5, audioShockRatePm: 0, audioJolts: [] })[0], rough = comfortLines({ ebur128Lufs: -24, ebur128LraLu: 23, truePeakDbfs: 0.3, audioShockRatePm: 0, audioJolts: [] })[0];
  check('l: the comfort line names the jolt and its time (R-212)', /1 sudden jump well over the usual level, at 1:14\.\d \(\+\d+ dB\)/.test(line) && !/wide range|may clip/.test(line), line);
  check('l: it names nothing of an ordinary master, and a wide range and a hot peak where they are', /nothing to reach for/.test(calm) && /wide range.*over -1 dBTP/.test(rough) && comfortLines(null).length === 0, `${calm} | ${rough}`);
  const { findFfmpeg, watchVideo } = await import('./watch.mjs');
  const ff = findFfmpeg();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-comfort-'));
  const film = path.join(dir, 'sine.mkv');
  spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=997:sample_rate=48000:duration=8',
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'pcm_s16le', film], { stdio: 'inherit' });
  const ebu = measureLoudness(spawnSync, ff, ['-i', film]);
  check('l: ffmpeg\'s R128 meter on a 997 Hz sine at 1/8: -21.1 LUFS, true peak -18.1, range under 1 LU', near(ebu?.integrated, -21.07, 0.3) && near(ebu?.truePeak, -18.06, 0.3) && ebu.lra < 1, show(ebu));
  const r = await watchVideo(film, { out: path.join(dir, 'o'), report: false, faces: false, quiet: true, liquid: false });
  const a = JSON.parse(fs.readFileSync(path.join(r.out, 'design.json'), 'utf8')).audio;
  check('l: design.json audio carries them, beside the voice read', near(a?.ebur128Lufs, -21.1, 0.3) && near(a.truePeakDbfs, -18.1, 0.3) && a.ebur128LraLu < 1 && a.audioShockRatePm === 0 && a.rmsStdDb < 0.5 && 'speechActiveShare' in a, show(a));
  check('l: summary.md has the comfort line', /^- loudness comfort: -2[01]\.\d* LUFS, range [\d.]+ LU, true peak -1[78]/m.test(fs.readFileSync(path.join(r.out, 'summary.md'), 'utf8')), fs.readFileSync(path.join(r.out, 'summary.md'), 'utf8').match(/- loudness comfort.*/)?.[0] ?? 'none');
  fs.rmSync(dir, { recursive: true, force: true });
}

// (m) gliding formant speech under four music beds and ten negatives (PLAN R-178, R-122)
{
  const makeRng = seed0 => { let s = seed0; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
  const rmsOf = xs => { let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i] * xs[i]; return Math.sqrt(s / xs.length); };
  const activeRms = (xs, thresh = 0.005) => {
    let s = 0, n = 0; const win = 160;
    for (let i = 0; i + win <= xs.length; i += win) {
      let e = 0; for (let j = 0; j < win; j++) e += xs[i + j] * xs[i + j];
      if (Math.sqrt(e / win) > thresh) { s += e; n += win; }
    }
    return n ? Math.sqrt(s / n) : rmsOf(xs);
  };
  const scaleTo = (xs, target = 0.1) => { const r = rmsOf(xs) || 1; return Float64Array.from(xs, x => x * (target / r)); };
  const mixAtDb = (speech, bed, snrDb) => {
    const rs = activeRms(speech), rb = rmsOf(bed) || 1, g = rs / (rb * 10 ** (snrDb / 20));
    const out = new Float64Array(speech.length);
    for (let i = 0; i < speech.length; i++) out[i] = speech[i] + bed[i] * g;
    let pk = 0; for (let i = 0; i < out.length; i++) pk = Math.max(pk, Math.abs(out[i]));
    if (pk > 0.85) { const s = 0.85 / pk; for (let i = 0; i < out.length; i++) out[i] *= s; }
    return out;
  };
  const VOWELS = [
    { f: [730, 1090, 2440], b: [90, 110, 170] },
    { f: [530, 1840, 2480], b: [80, 120, 160] },
    { f: [270, 2290, 3010], b: [70, 110, 150] },
    { f: [570, 840, 2410],  b: [80, 100, 160] },
    { f: [300, 870, 2240],  b: [70, 100, 150] },
  ];
  const fg = (freq, v) => v.f.reduce((g, fc, i) => g + (1 / (i + 1)) / (1 + ((freq - fc) / v.b[i]) ** 2), 0);
  const makeSpeech = (durSec, baseF0 = 130, s0 = 101) => {
    const rng = makeRng(s0), len = Math.round(durSec * SR), out = new Float64Array(len), active = new Uint8Array(len);
    const syls = []; let t = 0;
    while (t < durSec) {
      const pD = 1.3 + 1.2 * rng(), pS = t, pE = Math.min(durSec, t + pD); let st = pS;
      while (st < pE - 0.1) {
        const d = 0.13 + 0.18 * rng(), sE = Math.min(pE, st + d), frac = (st - pS) / Math.max(0.2, pD);
        const semS = (1 - frac) * 3.5 + (rng() - 0.5) * 4.5, semE = semS + (rng() - 0.35) * -5.0;
        syls.push({ t0: st, t1: sE, semS, semE, v1: VOWELS[Math.floor(rng() * 5)], v2: VOWELS[Math.floor(rng() * 5)], hasC: rng() < 0.65, cD: 0.025 + 0.03 * rng(), cStop: rng() < 0.5, amp: 0.55 + 0.45 * rng() });
        st = sE + (rng() < 0.35 ? 0.03 + 0.04 * rng() : 0.01 * rng());
      }
      t = pE + 0.35 + 0.45 * rng();
    }
    let ph = 0, hp = 0;
    for (const s of syls) {
      const i0 = Math.max(0, Math.floor(s.t0 * SR)), i1 = Math.min(len, Math.floor(s.t1 * SR)), dur = Math.max(1e-4, s.t1 - s.t0);
      for (let i = i0; i < i1; i++) {
        const lt = i / SR - s.t0, u = lt / dur; active[i] = 1;
        if (s.hasC && lt < s.cD) {
          const w = rng() * 2 - 1; hp = w - 0.85 * hp;
          out[i] += hp * (s.cStop ? Math.exp(-lt / 0.012) * 0.45 : Math.sin((Math.PI * lt) / s.cD) * 0.25) * s.amp;
        }
        const f0 = baseF0 * 2 ** ((s.semS + (s.semE - s.semS) * (u * u * (3 - 2 * u))) / 12);
        ph += (2 * Math.PI * f0) / SR;
        const vE = lt < s.cD * 0.5 ? 0 : Math.sin(Math.PI * Math.min(1, (lt - s.cD * 0.5) / Math.max(0.04, dur - s.cD * 0.5))) ** 0.7;
        if (vE > 0) {
          let vs = 0; const mH = Math.floor(3500 / f0);
          for (let h = 1; h <= mH; h++) vs += (Math.sin(ph * h) / h ** 0.75) * (fg(h * f0, s.v1) * (1 - u) + fg(h * f0, s.v2) * u);
          out[i] += vs * vE * 0.28 * s.amp;
        }
      }
    }
    const r = activeRms(out) || 1;
    for (let i = 0; i < len; i++) out[i] *= 0.1 / r;
    let actCount = 0; for (let i = 0; i < len; i++) actCount += active[i];
    return { pcm: out, activeShare: actCount / len };
  };
  const bedChord = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len), freqs = [220, 277.2, 329.6, 440, 554.4];
    for (let i = 0; i < len; i++) {
      const t = i / SR, sw = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.35 * t);
      let s = 0; for (const f of freqs) for (let h = 1; h <= 4; h++) if (f * h < 3600) s += Math.sin(2 * Math.PI * f * h * t) / h;
      out[i] = s * sw;
    }
    return scaleTo(out, 0.1);
  };
  const bedBassScore = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len), bass = [55, 55, 65.4, 49];
    const chords = [[110, 164.8, 220, 261.6, 329.6], [110, 164.8, 220, 293.7, 349.2], [130.8, 196, 261.6, 329.6, 392], [98, 146.8, 196, 246.9, 293.7]];
    let phB = 0, phB2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR, bar = Math.floor(t / 3) % 4, sw = 0.7 + 0.3 * Math.sin(2 * Math.PI * 0.25 * t), fb = bass[bar];
      phB += (2 * Math.PI * fb) / SR; phB2 += (2 * Math.PI * fb * 1.5) / SR;
      const low = 2.6 * Math.sin(phB) + 1.4 * Math.sin(2 * phB) + 0.7 * Math.sin(3 * phB) + 0.5 * Math.sin(phB2);
      let mid = 0; for (const f of chords[bar]) for (let h = 1; h <= 5; h++) if (f * h < 3000) mid += Math.sin(2 * Math.PI * f * h * t) / (h * h);
      out[i] = (low * 1.4 + mid * 0.25) * sw;
    }
    return scaleTo(out, 0.1);
  };
  const bedMovingMelody = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len);
    const notes = [440, 493.9, 523.3, 587.3, 659.3, 587.3, 523.3, 493.9, 392, 440, 523.3, 493.9, 440, 392, 329.6, 392];
    const durs = [0.6, 0.4, 0.8, 0.5, 0.7, 0.35, 0.55, 0.9, 0.5, 0.45, 0.65, 0.4, 0.75, 0.5, 0.6, 0.8];
    let idx = 0, nt = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR; if (t - nt >= durs[idx % durs.length]) { nt += durs[idx % durs.length]; idx++; }
      const lt = t - nt, d = durs[idx % durs.length], base = notes[idx % notes.length];
      ph += (2 * Math.PI * base * (1 + 0.025 * Math.sin(2 * Math.PI * 5.5 * t))) / SR;
      const env = Math.min(1, lt / 0.04) * Math.min(1, (d - lt) / 0.05) * (0.75 + 0.25 * Math.sin((Math.PI * lt) / d));
      let m = 0; for (let h = 1; h <= 6; h++) if (base * h < 3500) m += Math.sin(ph * h) / h;
      let pad = 0; for (const f of [220, 261.6, 329.6]) pad += 0.22 * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t));
      out[i] = m * env * 0.6 + pad * 0.6;
    }
    return scaleTo(out, 0.1);
  };
  const bedDrumsAndStrum = durSec => {
    const rng = makeRng(303), len = Math.round(durSec * SR), out = new Float64Array(len), beat = 0.5;
    const chords = [[196, 246.9, 293.7, 392, 493.9], [164.8, 246.9, 329.6, 392, 493.9], [130.8, 196, 261.6, 329.6, 392], [146.8, 220, 293.7, 370, 440]];
    let prevN = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR, bar = Math.floor(t / (4 * beat)) % 4, bPos = t % beat, ePos = t % (beat / 2);
      const kick = 1.2 * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-35 * bPos)) * bPos) * Math.exp(-14 * bPos);
      const n = rng() * 2 - 1, hp = n - 0.7 * prevN; prevN = n;
      const snPos = (t + beat) % (2 * beat);
      const snare = 0.65 * (hp * Math.exp(-22 * snPos) + 0.5 * Math.sin(2 * Math.PI * 190 * snPos) * Math.exp(-30 * snPos));
      const hat = 0.25 * (n - 0.92 * prevN) * Math.exp(-60 * ePos);
      let strum = 0; const ch = chords[bar];
      for (let s = 0; s < ch.length; s++) {
        const dt = bPos - s * 0.012;
        if (dt >= 0) { const f = ch[s]; strum += 0.16 * (Math.sin(2 * Math.PI * f * dt) + 0.5 * Math.sin(4 * Math.PI * f * dt) + 0.25 * Math.sin(6 * Math.PI * f * dt)) * Math.exp(-6.5 * dt); }
      }
      out[i] = kick + snare + hat + strum;
    }
    return scaleTo(out, 0.1);
  };
  const negSoloViolin = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len);
    const notes = [392, 440, 523.3, 493.9, 659.3, 587.3, 440, 349.2, 392, 523.3, 659.3, 784, 659.3, 523.3];
    const durs = [0.9, 0.7, 1.1, 0.6, 1.2, 0.8, 0.9, 1.0, 0.7, 0.8, 1.1, 0.9, 0.8, 1.0];
    let idx = 0, nt = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR; if (t - nt >= durs[idx % durs.length]) { nt += durs[idx % durs.length]; idx++; }
      const lt = t - nt, d = durs[idx % durs.length], fP = notes[(idx + notes.length - 1) % notes.length], fC = notes[idx % notes.length];
      const sl = Math.min(1, lt / 0.22), f0 = fP * (fC / fP) ** (sl * sl * (3 - 2 * sl));
      ph += (2 * Math.PI * f0 * (1 + 0.025 * Math.min(1, lt / 0.25) * Math.sin(2 * Math.PI * 5.8 * t))) / SR;
      const bow = Math.sin(Math.PI * Math.min(1, lt / d)) ** 0.35;
      let s = 0; for (let h = 1; h <= 10; h++) if (f0 * h < 3600) s += Math.sin(ph * h) / h ** 0.95;
      out[i] = s * bow;
    }
    return scaleTo(out, 0.1);
  };
  const negTremoloPad = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SR, trem = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 4.5 * t));
      let s = 0; for (const f of [220, 261.6, 329.6, 440]) s += Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t);
      out[i] = s * trem;
    }
    return scaleTo(out, 0.1);
  };
  const negHiHatEighths = durSec => {
    const rng = makeRng(404), len = Math.round(durSec * SR), out = new Float64Array(len); let prev = 0;
    for (let i = 0; i < len; i++) { const t = i / SR, n = rng() * 2 - 1, hp = n - 0.9 * prev; prev = n; out[i] = hp * Math.exp(-45 * (t % 0.25)); }
    return scaleTo(out, 0.1);
  };
  const negApplause = durSec => {
    const rng = makeRng(505), len = Math.round(durSec * SR), out = new Float64Array(len);
    for (let c = 0; c < 45; c++) {
      let t = rng() * 0.4; const rate = 2.5 + 2.5 * rng();
      while (t < durSec) {
        const i0 = Math.floor(t * SR), clen = Math.floor((0.02 + 0.03 * rng()) * SR), amp = 0.4 + 0.6 * rng(); let prev = 0;
        for (let j = 0; j < clen && i0 + j < len; j++) { const n = rng() * 2 - 1, bp = n - 0.6 * prev; prev = n; out[i0 + j] += bp * amp * Math.exp(-j / (0.006 * SR)); }
        t += (1 / rate) * (0.7 + 0.6 * rng());
      }
    }
    for (let i = 0; i < len; i++) out[i] += 0.25 * (rng() * 2 - 1);
    return scaleTo(out, 0.1);
  };
  const negSynthArpeggio = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len), arp = [220, 261.6, 329.6, 440, 523.3, 440, 329.6, 261.6], step = 0.18;
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR, idx = Math.floor(t / step), lt = t - idx * step, f = arp[idx % arp.length];
      ph += (2 * Math.PI * f) / SR;
      let s = 0; for (let h = 1; h <= 8; h++) if (f * h < 3600) s += Math.sin(ph * h) / h;
      out[i] = s * Math.min(1, lt / 0.008) * Math.exp(-12 * lt);
    }
    return scaleTo(out, 0.1);
  };
  const negSoloCello = durSec => {
    const rng = makeRng(707), len = Math.round(durSec * SR), out = new Float64Array(len);
    const notes = [110, 123.5, 130.8, 146.8, 164.8, 174.6, 196, 220];
    let t = 0, ph = 0; const segs = [];
    while (t < durSec) {
      const d = 0.18 + 0.35 * rng();
      segs.push({ t0: t, d, f: notes[Math.floor(rng() * notes.length)], fPrev: segs.length ? segs[segs.length - 1].f : 130.8 });
      t += d + (rng() < 0.2 ? 0.1 + 0.25 * rng() : 0.01);
    }
    let si = 0;
    for (let n = 0; n < len; n++) {
      const tt = n / SR; while (si < segs.length && tt > segs[si].t0 + segs[si].d) si++; if (si >= segs.length) break;
      const s = segs[si]; if (tt < s.t0) continue;
      const lt = tt - s.t0, sl = Math.min(1, lt / 0.06);
      const f0 = s.fPrev * (s.f / s.fPrev) ** (sl * sl * (3 - 2 * sl));
      ph += (2 * Math.PI * f0 * (1 + 0.02 * Math.sin(2 * Math.PI * 5.2 * tt))) / SR;
      const bow = Math.sin(Math.PI * Math.min(1, lt / s.d)) ** 0.45;
      let v = 0; for (let h = 1; h <= 20; h++) if (f0 * h < 3400) v += Math.sin(ph * h) / h ** 0.8;
      out[n] = v * bow;
    }
    return scaleTo(out, 0.1);
  };
  const negLowRandArp = (durSec, sweep = false) => {
    const rng = makeRng(808), len = Math.round(durSec * SR), out = new Float64Array(len);
    const notes = [110, 130.8, 146.8, 164.8, 196, 220, 246.9, 261.6];
    let t = 0, ph = 0; const segs = [];
    while (t < durSec) { const d = 0.12 + 0.16 * rng(); segs.push({ t0: t, d, f: notes[Math.floor(rng() * notes.length)] }); t += d; }
    let si = 0;
    for (let n = 0; n < len; n++) {
      const tt = n / SR; while (si < segs.length && tt > segs[si].t0 + segs[si].d) si++; if (si >= segs.length) break;
      const s = segs[si], lt = tt - s.t0; ph += (2 * Math.PI * s.f) / SR;
      const fc = 1200 + 900 * Math.sin(2 * Math.PI * 0.45 * tt);
      const env = Math.min(1, lt / 0.008) * Math.exp(-9 * lt);
      let v = 0; for (let h = 1; h <= 18; h++) if (s.f * h < 3400) v += (Math.sin(ph * h) / h) * (sweep ? 1 / (1 + (s.f * h / fc) ** 4) : 1);
      out[n] = v * env;
    }
    return scaleTo(out, 0.1);
  };
  const negSiren = durSec => {
    const len = Math.round(durSec * SR), out = new Float64Array(len); let ph = 0;
    for (let i = 0; i < len; i++) { const t = i / SR; ph += (2 * Math.PI * (850 + 380 * Math.sin(2 * Math.PI * 0.45 * t))) / SR; out[i] = Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph); }
    return scaleTo(out, 0.1);
  };

  const DUR = 12, levels = [6, 0, -3, -6, -10];
  const sp = makeSpeech(DUR, 130, 101);
  const spHi = makeSpeech(DUR, 215, 202);
  const beds = { chord: bedChord(DUR), bass: bedBassScore(DUR), melody: bedMovingMelody(DUR), drums: bedDrumsAndStrum(DUR) };
  // Measured before the harmonic comb and formant coherence change (same generators):
  const BEFORE = {
    chord:  [0.214, 0.200, 0.222, 0.222, 0.224],
    bass:   [0.154, 0.036, 0.004, 0.000, 0.000],
    melody: [0.198, 0.231, 0.252, 0.296, 0.275],
    drums:  [0.342, 0.280, 0.255, 0.238, 0.040],
  };
  const BEFORE_NEG = {
    'bed: chord': 0, 'bed: bass score': 0, 'bed: moving melody': 0.288, 'bed: drums+strum': 0,
    'solo violin+vib+slide': 0, 'solo cello+vib+slide': 0.168, 'low random arpeggio': 0, 'low arp+filter sweep': 0, 'tremolo pad': 0, 'hi-hat eighths': 0,
    'applause/noise': 0, 'synth arpeggio': 0, 'siren': 0,
  };

  console.log('\nm: gliding speech recall (share / active) before -> after across beds and SNR:');
  console.log('bed     | level | before | after  | recall_est | band@lv');
  for (const [name, bed] of Object.entries(beds)) {
    const shares = [];
    for (let li = 0; li < levels.length; li++) {
      const lv = levels[li];
      const a = audioRead(toPcm(mixAtDb(sp.pcm, bed, lv)));
      shares.push(a.speechActiveShare);
      const est = Math.min(1, a.speechActiveShare / sp.activeShare);
      console.log(`${name.padEnd(7)} | ${`${lv >= 0 ? '+' : ''}${lv}dB`.padStart(5)} | ${BEFORE[name][li].toFixed(3).padStart(6)} | ${a.speechActiveShare.toFixed(3).padStart(6)} | ${`${Math.round(est * 100)}%`.padStart(10)} | ${(a.speechBandRatio ?? 0).toFixed(2)}`);
    }
    const lowestOk = levels.filter((_, li) => shares[li] > 0.35);
    const lowLv = lowestOk.length ? Math.min(...lowestOk) : null;
    check(`m: gliding 130 Hz speech under ${name} heard down to -10 dB`, shares.every(s => s > 0.35), `shares ${shares.map(s => s.toFixed(3)).join(', ')}; lowest heard ${lowLv} dB`);
  }
  const hiBass = levels.map(lv => audioRead(toPcm(mixAtDb(spHi.pcm, beds.bass, lv))).speechActiveShare);
  check('m: high-pitched (215 Hz) gliding speech under bass score heard down to -10 dB', hiBass.every(s => s > 0.35), hiBass.map(s => s.toFixed(3)).join(', '));

  // Onset under a bass-heavy bed: 4 s of bass alone, then speech at -6 dB.
  const spTail = makeSpeech(8, 130, 505).pcm;
  const bed12 = bedBassScore(12);
  const fullSp = new Float64Array(12 * SR);
  for (let i = 0; i < spTail.length; i++) fullSp[4 * SR + i] = spTail[i];
  const rs = activeRms(spTail), rb = rmsOf(bed12) || 1, g = rs / (rb * 10 ** (-6 / 20));
  const onsetMix = Float64Array.from(fullSp, (x, i) => x + bed12[i] * g);
  let pk = 0; for (let i = 0; i < onsetMix.length; i++) pk = Math.max(pk, Math.abs(onsetMix[i]));
  if (pk > 0.85) for (let i = 0; i < onsetMix.length; i++) onsetMix[i] *= 0.85 / pk;
  const onsetA = audioRead(toPcm(onsetMix));
  check('m: 4 s bass score then speech at -6 dB: first speech near 4 s', near(onsetA.firstSpeechSec, 4, 0.8), show(onsetA));

  console.log('\nm: false-voice share on negatives (must stay < 0.05):');
  console.log('negative               | before | after');
  const negs = {
    'bed: chord': beds.chord,
    'bed: bass score': beds.bass,
    'bed: moving melody': beds.melody,
    'bed: drums+strum': beds.drums,
    'solo violin+vib+slide': negSoloViolin(DUR),
    'solo cello+vib+slide': negSoloCello(DUR),
    'low random arpeggio': negLowRandArp(DUR, false),
    'low arp+filter sweep': negLowRandArp(DUR, true),
    'tremolo pad': negTremoloPad(DUR),
    'hi-hat eighths': negHiHatEighths(DUR),
    'applause/noise': negApplause(DUR),
    'synth arpeggio': negSynthArpeggio(DUR),
    'siren': negSiren(DUR),
  };
  for (const [name, sig] of Object.entries(negs)) {
    const a = audioRead(toPcm(sig));
    console.log(`${name.padEnd(22)} | ${BEFORE_NEG[name].toFixed(3).padStart(6)} | ${a.speechActiveShare.toFixed(3).padStart(5)}`);
    check(`m: negative ${name} under 5% voice`, a.speechActiveShare < 0.05, `${a.speechActiveShare}`);
  }

  // Optional real speech via /usr/bin/say (skipped plainly where absent or empty).
  if (!fs.existsSync('/usr/bin/say')) {
    console.log('m: skipped real speech check (/usr/bin/say not present)');
  } else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-say-'));
    const aiff = path.join(dir, 'sp.aiff'), raw = path.join(dir, 'sp.s16');
    const r1 = spawnSync('/usr/bin/say', ['-o', aiff, 'We walked through the rain until the valley opened below us. Listen carefully before the bridge closes.']);
    const ff = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', aiff, '-ac', '1', '-ar', String(SR), '-f', 's16le', raw]);
    const buf = ff.status === 0 && fs.existsSync(raw) ? fs.readFileSync(raw) : Buffer.alloc(0);
    fs.rmSync(dir, { recursive: true, force: true });
    if (r1.status !== 0 || buf.length < SR * 2) {
      console.log('m: skipped real speech check (/usr/bin/say produced no audio samples)');
    } else {
      const i16 = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 2));
      const realSp = Float64Array.from(i16, x => x / 32768);
      const sDur = realSp.length / SR;
      const rBass = audioRead(toPcm(mixAtDb(realSp, bedBassScore(sDur), -3)));
      check('m: real /usr/bin/say speech under bass score at -3 dB is heard', rBass.speechActiveShare > 0.2, show(rBass));
    }
  }

  // (n) drum-and-stab loops past bandPerMaxSec (1.5, 2.0, 2.4 s bars) with
  // different stab spectra (saw, square, formant), and voice over the 2.0 s
  // formant loop down to -10 dB.
  const makeDrumStabLoop = (durSec, barSec, stabType, chords, freshNoise = true, seed0 = 909) => {
    const rng = makeRng(seed0), len = Math.round(durSec * SR), barN = Math.round(barSec * SR), out = new Float64Array(len);
    const beat = barSec / 4, drumStatic = new Float64Array(barN); let prev = 0;
    for (let i = 0; i < barN; i++) {
      const t = i / SR, bPos = t % beat, ePos = t % (beat / 2), snPos = (t + beat) % (2 * beat);
      const kick = 1.6 * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-35 * bPos)) * bPos) * Math.exp(-13 * bPos);
      const n = rng() * 2 - 1, hp = n - 0.7 * prev; prev = n;
      const snare = 0.85 * (hp * Math.exp(-22 * snPos) + 0.5 * Math.sin(2 * Math.PI * 190 * snPos) * Math.exp(-28 * snPos));
      const hat = 0.35 * (n - 0.9 * prev) * Math.exp(-55 * ePos);
      drumStatic[i] = kick + snare + hat;
    }
    let ph1 = 0, ph2 = 0, prevN = 0;
    for (let i = 0; i < len; i++) {
      const bi = Math.floor(i / barN) % chords.length, lt = (i % barN) / SR, ch = chords[bi];
      let drum;
      if (freshNoise) {
        const bPos = lt % beat, ePos = lt % (beat / 2), snPos = (lt + beat) % (2 * beat);
        const kick = 1.6 * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-35 * bPos)) * bPos) * Math.exp(-13 * bPos);
        const n = rng() * 2 - 1, hp = n - 0.7 * prevN; prevN = n;
        const snare = 0.85 * (hp * Math.exp(-22 * snPos) + 0.5 * Math.sin(2 * Math.PI * 190 * snPos) * Math.exp(-28 * snPos));
        const hat = 0.35 * (n - 0.9 * prevN) * Math.exp(-55 * ePos);
        drum = kick + snare + hat;
      } else drum = drumStatic[i % barN];
      ph1 += (2 * Math.PI * ch[0]) / SR; ph2 += (2 * Math.PI * ch[1]) / SR;
      let s = 0; const stabEnv = 0.35 + 0.65 * Math.exp(-9 * (lt % (beat / 2)));
      for (let h = 1; h <= 14; h++) {
        if (stabType === 'square' && h % 2 === 0) continue;
        if (ch[0] * h < 3400) {
          const g = stabType === 'formant'
            ? 1 / (1 + ((ch[0] * h - 900) / 280) ** 2) + 0.6 / (1 + ((ch[0] * h - 2000) / 300) ** 2)
            : 1 / h ** 0.85;
          s += Math.sin(ph1 * h) * g;
        }
        if (ch[1] * h < 3400) s += 0.45 * Math.sin(ph2 * h) / h ** 0.95;
      }
      out[i] = drum + 0.35 * s * stabEnv;
    }
    return scaleTo(out, 0.1);
  };
  const ch4 = [[174.6, 261.6], [196.0, 293.7], [130.8, 196.0], [174.6, 261.6]];
  const ch2 = [[174.6, 261.6], [196.0, 293.7]];
  const loopCases = [
    ['1.5 s saw 4-bar', makeDrumStabLoop(16, 1.5, 'saw', ch4, true)],
    ['1.5 s formant 4-bar exact', makeDrumStabLoop(16, 1.5, 'formant', ch4, false)],
    ['1.5 s formant 4-bar fresh', makeDrumStabLoop(16, 1.5, 'formant', ch4, true)],
    ['2.0 s saw 4-bar', makeDrumStabLoop(16, 2.0, 'saw', ch4, true)],
    ['2.0 s square 4-bar', makeDrumStabLoop(16, 2.0, 'square', ch4, true)],
    ['2.0 s formant 4-bar exact', makeDrumStabLoop(16, 2.0, 'formant', ch4, false)],
    ['2.0 s formant 2-bar fresh', makeDrumStabLoop(16, 2.0, 'formant', ch2, true)],
    ['2.4 s saw 4-bar', makeDrumStabLoop(16, 2.4, 'saw', ch4, true)],
    ['2.4 s formant 4-bar exact', makeDrumStabLoop(16, 2.4, 'formant', ch4, false)],
    ['2.4 s formant 4-bar fresh', makeDrumStabLoop(16, 2.4, 'formant', ch4, true)],
    ['2.4 s formant 2-bar fresh', makeDrumStabLoop(16, 2.4, 'formant', ch2, true)],
  ];
  for (const [name, sig] of loopCases) {
    const a = audioRead(toPcm(sig));
    check(`n: drum-and-stab loop (${name}) reads no voice`, a.speechActiveShare < 0.03 && a.firstSpeechSec === null, show(a));
  }
  const spLoop = makeSpeech(16, 130, 101);
  const bedLoop2 = loopCases.find(([n]) => n === '2.0 s formant 4-bar exact')[1];
  const loopMix = levels.map(lv => audioRead(toPcm(mixAtDb(spLoop.pcm, bedLoop2, lv))));
  check('n: made gliding speech over 2.0 s formant loop heard at +6, 0, -3, -6 and -10 dB',
    loopMix.every(a => a.speechActiveShare >= 0.15 && a.firstSpeechSec != null),
    loopMix.map((a, i) => `${levels[i]}dB:${a.speechActiveShare}@${a.firstSpeechSec}`).join(', '));
}

console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
