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
 *       still a voice, and the chord alone is none (R-178).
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

console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
