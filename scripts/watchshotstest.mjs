#!/usr/bin/env node
/**
 * The watch tool's shot list (PLAN 47p-5, scripts/watchshots.mjs).
 *
 *   node scripts/watchshotstest.mjs
 *
 * An editor asks where the cuts fall, how long the shots run and whether the
 * picture is cut to the music; a colourist whether the shots match. This
 * holds the shot list to films and sounds whose answers are known because
 * they were made here:
 *
 *   (a) the beat tracker on sound alone: a click track at 128 bpm for a
 *       minute (a period, 0.469 s, that is no whole number of the envelope's
 *       10 ms hops, so a fixed grid at the measured tempo would drift off
 *       the clicks within the minute) gives 128 bpm and every beat within
 *       20 ms of its click, the last as close as the first; 90 bpm reads 90,
 *       not its double or half; a steady tone and white noise give no beat;
 *   (b) cutsOnBeat counts a cut 50 ms from a beat as on, one 100 ms off as
 *       off, and chance as twice the tolerance over the period;
 *   (c) end to end, on a 24 s film made here at 30 frames a second with a
 *       click track at 120 bpm and seven hard cuts, five on a beat (3.0,
 *       5.5, 11.0, 17.5, 20.0 s) and two off it (8.25 s, a quarter beat off,
 *       and 14.1 s, 100 ms off): watched at four samples a second, seven
 *       cuts are found, each to within one frame of where it was made (the
 *       samples alone put them up to a quarter second late), 5 of 7 are on a
 *       beat at 120 bpm, against 2.0 by chance; eight shots whose lengths
 *       are the made ones within a frame; shots.csv holds them; the summary,
 *       design.json and report.html say so;
 *   (d) each shot's palette is its own: the red shot's colours are red and
 *       hold no blue, the blue shot's the other way about;
 *   (e) the same film without its sound says "no sound", and with a steady
 *       tone "no steady beat", and neither counts a cut on a beat;
 *   (f) a dissolve is a shot boundary but not a cut on a beat (rows made by
 *       hand, so the count is the tool's and not the dissolve finder's);
 *   (g) a still stretch broken by a jump inside one shot (R-115, a user's
 *       freeze-then-lurch shot read "static"): two 5 s clips made here, a
 *       moving test pattern frozen from 2 to 3 s; one resumes three seconds
 *       on (a lurch, flagged in shots and in the story brief with a
 *       look-closer time), the other where it left off (no lurch);
 *   (h) cut times refined in windows (R-120: a user's batch timed out
 *       decoding every frame of 5-20 minute videos for a few cuts): the 24 s
 *       film twice over as a 48 s H.264 file, fifteen cuts, rows at four
 *       samples a second; refined from windows around each cut, every cut is
 *       within one frame of the whole decode's time and of where it was made,
 *       watched from 0 and from 10 s in (a seek, so the windows' clock is the
 *       samples'); a long seekable clip with few cuts takes the windows, a
 *       stream with no duration or a short clip reads whole, and
 *       --no-frame-exact keeps the samples' times;
 *   (j) beat sync (R-129): on-beat cuts' lag and every cut's spread, the
 *       chance the count is luck (the binomial tail, checked by hand), and big
 *       changes of motion inside shots: a still test card jumping 8 px on every
 *       beat of a 120 bpm click track puts every jump on a beat, the same card
 *       jumping on the off-beat puts none there and is called off-beat, and
 *       hand rows show a cut, the sample after it, a fade and grain make no
 *       accent;
 *   (i) --metrics-only writes stats.tsv, shots.csv, design.json and
 *       summary.md and no picture, page or video, with cut times to the
 *       sample.
 *
 * Mutants (each tried by hand, 2026-11-28, and each turned this red): the
 * grid in place of the tracker (a), cut times left at the sample (c), the
 * tolerance doubled (b and c), the palette taken over the whole clip (d),
 * dissolves counted as cuts (f). In the sound shard for its ffmpeg. About
 * half a minute.
 */

import { spawn, spawnSync } from 'node:child_process';
const spawnSyncText = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' }).stderr ?? '';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { onsetEnvelope, trackBeats, cutsOnBeat, shotList, BEAT_TOL, cutWindows, binomTail, motionAccents } from './watchshots.mjs';
import { blobTake } from './watchreadtest.mjs';
import { clipAudio, ffmpegVersion } from './watchffmpeg.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ─── (a) beats from sound alone ──────────────────────────────────────────────
const SR = 8000;
function clicks(bpm, seconds, { drone = 0.05, noise = 0 } = {}) {
  const a = new Int16Array(SR * seconds), P = 60 / bpm;
  let s = 1;
  for (let i = 0; i < a.length; i++) {
    const t = i / SR, ph = t % P;
    const n = noise ? ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise : 0;
    a[i] = Math.round(32767 * Math.max(-1, Math.min(1, 0.5 * Math.sin(2 * Math.PI * 60 * t) * Math.exp(-30 * ph) + 0.3 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-80 * ph) + drone * Math.sin(2 * Math.PI * 220 * t) + n)));
  }
  return a;
}
{
  const b = trackBeats(onsetEnvelope(clicks(128, 60)));
  const P = 60 / 128;
  const errs = b.beats.map(t => { const k = Math.round(t / P); return Math.abs(t - k * P); });
  const late = errs.slice(-10);
  check('(a) 128 bpm reads 128', b.bpm && near(b.bpm, 128, 2), `${b.bpm?.toFixed(1)} bpm`);
  check('(a) every beat within 20 ms of its click over the minute, the last ten too (no drift)', errs.length > 100 && Math.max(...errs) <= 0.02 && Math.max(...late) <= 0.02,
    `${errs.length} beats, worst ${(Math.max(...errs) * 1000).toFixed(0)} ms, last ten worst ${(Math.max(...late) * 1000).toFixed(0)} ms`);
  const b90 = trackBeats(onsetEnvelope(clicks(90, 30)));
  check('(a) 90 bpm reads 90, not its double or half', b90.bpm && near(b90.bpm, 90, 2), `${b90.bpm?.toFixed(1)} bpm`);
  const tone = new Int16Array(SR * 20).map((_, i) => Math.round(12000 * Math.sin(2 * Math.PI * 220 * i / SR)));
  const noise = clicks(120, 20, { drone: 0, noise: 0.4 }).map((v, i) => { let s = (i * 2654435761) >>> 0; s ^= s >>> 13; return Math.round(((s % 20000) - 10000) * 1.2); });
  check('(a) a steady tone has no beat', trackBeats(onsetEnvelope(tone)).bpm == null, `${trackBeats(onsetEnvelope(tone)).bpm}`);
  const nb = trackBeats(onsetEnvelope(noise));
  check('(a) white noise has no beat', nb.bpm == null, `${nb.bpm?.toFixed(1)}`);
}

// ─── (b) on a beat or not ────────────────────────────────────────────────────
{
  const beat = { beats: [0, 0.5, 1, 1.5, 2], period: 0.5, bpm: 120 };
  const c = cutsOnBeat([0.55, 1.1, 1.97], beat);
  check('(b) 50 ms and 30 ms from a beat are on, 100 ms is off', c.on === 2 && c.of === 3, `${c.on} of ${c.of}, offsets ${c.offsets.map(x => x.toFixed(2)).join(', ')}`);
  check('(b) chance is twice the tolerance over the period', near(c.chance, (2 * BEAT_TOL) / 0.5, 1e-9), `${c.chance}`);
  check('(b) no beat, no count', cutsOnBeat([1], { beats: [], period: null }) === null);
  // How late, how tight, and whether it could be luck (R-129). Cuts 40 ms after
  // three beats and one a quarter beat off: the lag is the on-beat three's
  // +40 ms (the quarter-beat one has no side), the spread all four's mean.
  const late = cutsOnBeat([0.54, 1.04, 1.54, 0.25], beat);
  check('(b) on-beat cuts 40 ms after the beat read 40 ms late; the spread is all four', near(late.lag, 0.04, 1e-9) && near(late.spread, (3 * 0.04 + 0.25) / 4, 1e-9), `lag ${late.lag}, spread ${late.spread}`);
  const early = cutsOnBeat([0.47, 0.97], beat);
  check('(b) …and 30 ms before reads early (negative)', near(early.lag, -0.03, 1e-9));
  // The binomial tail by hand: 2 of 2 at 0.28 is 0.0784; 0 of n is 1; 5 of 7 at 0.28 is 2.1%.
  check('(b) the chance of the count by luck', near(binomTail(2, 2, 0.28), 0.0784, 1e-9) && near(binomTail(0, 5, 0.3), 1, 1e-9) && near(binomTail(5, 7, 0.28), 0.0213, 1e-4),
    `${binomTail(2, 2, 0.28)}, ${binomTail(5, 7, 0.28).toFixed(5)}`);
}

// ─── (c)–(e) end to end ──────────────────────────────────────────────────────
const ff = findFfmpeg();
const audio = clipAudio(ff);
if (!audio) { console.log(`FAIL no libvorbis or libopus in ${ffmpegVersion(ff)}`); process.exit(1); }
const W = 320, H = 180, FPS = 30, SEC = 24;
const CUTS = [3.0, 5.5, 8.25, 11.0, 14.1, 17.5, 20.0];
const ON = [true, true, false, true, false, true, true];
const SETS = [
  [[240, 30, 20], [200, 60, 10]],            // red
  [[20, 60, 240], [10, 120, 220]],           // blue
  [[30, 220, 40], [120, 230, 20]],           // green
  [[240, 200, 20], [250, 140, 10]],          // amber
  [[200, 20, 200], [140, 30, 230]],          // violet
  [[20, 220, 220], [30, 160, 200]],          // cyan
  [[240, 30, 20], [200, 60, 10]],            // red again
  [[230, 230, 230], [180, 180, 200]],        // white
];
const takes = SETS.map((c, i) => blobTake(11 + i, c, 0.6, W, H));
const shotOf = t => CUTS.filter(c => t >= c - 1e-9).length;
// Frame f shows the take for its own time; a cut at t lands on frame round(t * FPS).
const frame = f => { const i = shotOf(f / FPS + 1e-6); return takes[i](f - (i ? Math.round(CUTS[i - 1] * FPS) : 0)); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchshots-'));
async function make(file, sound) {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    ...(sound ? ['-f', 'lavfi', '-i', sound] : []), '-c:v', 'libvpx', '-b:v', '3M', ...(sound ? [...audio, '-shortest'] : ['-an']), file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < FPS * SEC; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
}
const CLICK = `aevalsrc='0.5*sin(2*PI*60*t)*exp(-30*mod(t\\,0.5))+0.3*sin(2*PI*1500*t)*exp(-80*mod(t\\,0.5))+0.05*sin(2*PI*220*t)':s=44100:d=${SEC}`;
const film = path.join(dir, 'film.webm'), mute = path.join(dir, 'mute.webm'), drone = path.join(dir, 'drone.webm');
await make(film, CLICK);
await make(mute, null);
await make(drone, `sine=f=220:d=${SEC}`);

const out = path.join(dir, 'out');
const r = await watchVideo(film, { out, rate: 4, frames: 12, quiet: true, liquid: false });
const s = r.shots;
const hard = s.shots.filter(x => x.startsWith === 'cut');
check('(c) seven hard cuts found', hard.length === 7, `${hard.length}: ${hard.map(x => x.start.toFixed(3)).join(', ')}`);
const frameErr = hard.map((x, i) => Math.abs(x.start - Math.round(CUTS[i] * FPS) / FPS));
check('(c) each cut within one frame of where it was made', hard.length === 7 && Math.max(...frameErr) <= 1 / FPS + 1e-3, `worst ${(Math.max(...frameErr) * 1000).toFixed(0)} ms`);
const sampleErr = r.cuts.map((k, i) => Math.abs(r.rows[k].t - CUTS[i]));
check('(c) …where the samples alone were coarser', Math.max(...sampleErr) > 1 / FPS + 1e-3, `samples' worst ${(Math.max(...sampleErr) * 1000).toFixed(0)} ms`);
check('(c) 5 of 7 cuts on a beat at 120 bpm', s.onBeat?.on === 5 && s.onBeat?.of === 7 && near(s.beat?.bpm ?? 0, 120, 2), `${s.onBeat?.on} of ${s.onBeat?.of} at ${s.beat?.bpm?.toFixed(1)} bpm`);
check('(c) the right five', hard.length === 7 && hard.every((x, i) => x.onBeat === ON[i]), hard.map(x => `${x.start.toFixed(2)} ${x.onBeat ? 'on' : 'off'} (${(x.beatOffset * 1000).toFixed(0)} ms)`).join(', '));
const want = [0, ...CUTS, SEC].map(t => Math.round(t * FPS) / FPS);
const lenErr = s.shots.map((x, i) => Math.abs(x.length - (want[i + 1] - want[i])));
check('(c) eight shots, their lengths the made ones within a frame', s.count === 8 && Math.max(...lenErr) <= 1 / FPS + 0.01, `${s.count} shots, worst ${(Math.max(...lenErr) * 1000).toFixed(0)} ms; average ${s.avg.toFixed(2)} s`);
const csv = fs.existsSync(path.join(out, 'shots.csv')) ? fs.readFileSync(path.join(out, 'shots.csv'), 'utf8').trim().split('\n') : [];
check('(c) shots.csv: a header and a row a shot', csv.length === 9 && /^shot,start_s,end_s,length_s,starts_with,on_beat/.test(csv[0]), `${csv.length} lines`);
const summary = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
check('(c) the summary says it, chance beside it', /- shots: 8 shots, average 3\.0 s .*5 of 7 hard cuts on a beat .* at about 120 bpm, against 2 by chance \(28%\)/.test(summary), (summary.match(/- shots:.*/) ?? [''])[0]);
// R-129: the five on-beat cuts were made on the beat's frame, so they land
// within 15 ms of it on average (the tracker's own placement, two frames at
// most); across all seven, the spread is about (250 + 100) / 7 = 50 ms; and 5 of
// 7 at 28% is about 2.1% by luck. At four samples a second the motion hits
// cannot be placed within a beat, and the line says so.
const sync = (summary.match(/- beat sync:.*/) ?? [''])[0];
check('(c) on-beat cuts land on the beat: the lag within 15 ms, the spread about 50 ms', Math.abs(s.onBeat?.lag ?? 1) <= 0.015 && near(s.onBeat?.spread ?? 0, 0.05, 0.015), `lag ${((s.onBeat?.lag ?? NaN) * 1000).toFixed(1)} ms, spread ${((s.onBeat?.spread ?? NaN) * 1000).toFixed(1)} ms`);
check('(c) the count is not luck, p about 0.021', near(s.onBeat?.p ?? 1, 0.0213, 0.002), `${s.onBeat?.p}`);
check('(c) the summary has the beat-sync line, and says the motion hits are not timed at 4 samples a second', /cuts sit \d+ ms from the nearest beat on average \(chance 125 ms\); the on-beat cuts land .*not luck/.test(sync) && /motion hits not timed/.test(sync) && s.motionOnBeat?.coarse === true, sync);
const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
check('(c) design.json carries the lag, spread and p', Number.isFinite(dj.shots?.onBeat?.lag) && Number.isFinite(dj.shots?.onBeat?.spread) && Number.isFinite(dj.shots?.onBeat?.p), JSON.stringify(dj.shots?.onBeat));
check('(c) design.json carries the list', dj.shots?.count === 8 && dj.shots?.onBeat?.on === 5 && !('lines' in dj.shots), `${dj.shots?.count}`);
const page = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
const ids = [...page.matchAll(/<section id="([^"]+)"/g)].map(m => m[1]);
// Rows counted inside the shot list only: the camera section (R-9) has a row a shot too.
check('(c) report.html has the shot list after the timeline', ids.includes('timeline') && ids[ids.indexOf('timeline') + 1] === 'shots' && ((page.split('<section id="shots">')[1] ?? '').split('</section>')[0].match(/<tr><td>\d+<\/td><td>\d:\d\d\.\d/g) ?? []).length === 8, ids.join(', '));

// (d) palettes: shot 1 red, shot 2 blue.
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const colours = sh => sh.palette.map(c => hexRGB(c.colour)).filter(([R, G, B]) => Math.max(R, G, B) > 80);
const red = colours(s.shots[0]), blue = colours(s.shots[1]);
check('(d) the red shot\'s colours are red, none blue', red.length > 0 && red.every(([R, , B]) => R > B), JSON.stringify(s.shots[0].palette));
check('(d) the blue shot\'s colours are blue, none red', blue.length > 0 && blue.every(([R, , B]) => B > R), JSON.stringify(s.shots[1].palette));

// (e) no sound, no beat.
const rm = await watchVideo(mute, { out: path.join(dir, 'mute'), rate: 4, frames: 12, quiet: true, report: false });
check('(e) without sound: "no sound", no count', /no sound, so no beat/.test(rm.shots.lines[0]) && rm.shots.onBeat == null && rm.shots.count === 8, rm.shots.lines[0]);
const rd = await watchVideo(drone, { out: path.join(dir, 'drone'), rate: 4, frames: 12, quiet: true, report: false });
check('(e) with a steady tone: "no steady beat", no count', /no steady beat/.test(rd.shots.lines[0]) && rd.shots.onBeat == null, rd.shots.lines[0]);

// ─── (f) a dissolve is a boundary, not a cut on a beat ───────────────────────
{
  const rate = 4, n = 40;
  const rows = Array.from({ length: n }, (_, k) => ({ t: k / rate, motion: 1, hist: Array(64).fill(1 / 64) }));
  const cuts = [8, 20, 32];
  rows[8].cut = rows[32].cut = true;
  rows[20].cut = rows[20].dissolve = true;
  for (let j = 17; j <= 23; j++) rows[j].fade = true;
  const pcm = clicks(120, 10);
  const sl = await shotList({ rows, cuts, dissolves: [{ from: 16, to: 23, mid: 20 }], rate, pcm, end: 10 });
  check('(f) four shots, one after a dissolve', sl.count === 4 && sl.shots[2].startsWith === 'dissolve', sl.shots.map(x => x.startsWith).join(', '));
  check('(f) the beat count is the two hard cuts only', sl.onBeat?.of === 2, `${sl.onBeat?.on} of ${sl.onBeat?.of}`);
  check('(f) cut times stay at the sample with no picture to read, and say so', /to the sample only/.test(sl.lines[0]), sl.lines[0]);
}

// ─── (g) a still stretch broken by a jump ────────────────────────────────────
{
  const make = (name, resume) => new Promise((res, rej) => {
    const f = path.join(dir, name);
    const p = spawn(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=8', '-filter_complex',
      `[0:v]split=3[a][b][c];[a]trim=end_frame=48,setpts=PTS-STARTPTS[x];[b]trim=start_frame=47:end_frame=48,loop=loop=23:size=1,setpts=N/24/TB[y];[c]trim=start_frame=${resume}:end_frame=${resume + 48},setpts=PTS-STARTPTS[z];[x][y][z]concat=n=3:v=1[v]`,
      '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f]);
    p.on('close', c => (c === 0 ? res(f) : rej(new Error(`ffmpeg ${c}`))));
  });
  const lurchClip = await make('lurch.mp4', 120), resumeClip = await make('resume.mp4', 48);
  const L = await watchVideo(lurchClip, { out: path.join(dir, 'g-lurch'), quiet: true, frames: 8, faces: false, report: false, liquid: false });
  const R = await watchVideo(resumeClip, { out: path.join(dir, 'g-resume'), quiet: true, frames: 8, faces: false, report: false, liquid: false });
  const l = L.shots.shots.find(x => x.lurch)?.lurch;
  check('(g) frozen 2 to 3 s, then three seconds on: one shot, a still stretch to about 3 s and a jump just after it',
    L.shots.count === 1 && l && Math.abs(l.from - 2) <= 0.25 && Math.abs(l.to - 3) <= 0.25 && l.at > 2.9 && l.at <= 3.35 && l.jump >= 4 && l.still < 0.1,
    l ? `${L.shots.count} shot; still ${l.from}–${l.to} (${l.still.toFixed(3)}), jump at ${l.at} to ${l.jump.toFixed(1)}, pace ${l.pace.toFixed(1)}` : `${L.shots.count} shots, no lurch`);
  const brief = fs.readFileSync(path.join(dir, 'g-lurch', 'story.md'), 'utf8');
  check('(g) the summary and the story brief name it, and the brief asks for a still at the jump',
    L.shots.lines.some(x => /still stretch broken by a jump in shot 1/.test(x)) && /\| 1 \|.*then a sudden jump at 0:03/.test(brief) && /the jump after a still stretch in shot 1/.test(brief),
    brief.split('\n').find(x => x.startsWith('| 1 |')));
  check('(g) the same freeze resuming where it left off is no lurch', R.shots.count === 1 && !R.shots.shots.some(x => x.lurch), JSON.stringify(R.shots.shots.map(x => x.lurch)));
}

// ─── (h) cut times refined in windows ───────────────────────────────────────
{
  const long = path.join(dir, 'long.mp4');
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p', '-an', long], { stdio: ['pipe', 'ignore', 'pipe'] });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}`)))));
  for (let f = 0; f < FPS * SEC * 2; f++) if (!p.stdin.write(frame(f % (FPS * SEC)))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
  const made = [...CUTS, SEC, ...CUTS.map(c => c + SEC)].map(t => Math.round(t * FPS) / FPS);
  const RATE = 4;
  const setup = from => {
    const n = Math.round((2 * SEC - from) * RATE);
    const rows = Array.from({ length: n }, (_, k) => ({ t: from + k / RATE }));
    const mine = made.filter(m => m > from);
    const cuts = mine.map(m => Math.ceil((m - from) * RATE - 1e-9));
    const seek = from ? ['-ss', String(from), '-i', long] : ['-i', long];
    // Where the window's first frame sits, as watch.mjs's pictureStart reads it.
    const ps = Number(/pts_time:\s*(-?[\d.]+)/.exec(spawnSyncText(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf', 'showinfo', '-frames:v', '1', '-f', 'null', '-']))?.[1] ?? 0);
    return { rows, cuts, mine, base: { rows, cuts, rate: RATE, ff, seek, from, end: 2 * SEC, file: long, ps, seekable: true } };
  };
  for (const from of [0, 10]) {
    const { cuts, mine, base } = setup(from);
    const t0 = Date.now(); const whole = await shotList({ ...base, refine: 'whole' }); const tw = Date.now() - t0;
    const t1 = Date.now(); const win = await shotList({ ...base, refine: 'windows' }); const tn = Date.now() - t1;
    const ws = whole.shots.slice(1).map(x => x.start), ns = win.shots.slice(1).map(x => x.start);
    const vsWhole = Math.max(...ns.map((t, i) => Math.abs(t - ws[i]))), vsMade = Math.max(...ns.map((t, i) => Math.abs(t - mine[i])));
    check(`(h) from ${from} s: ${cuts.length} cuts from windows, each within a frame of the whole decode and of where it was made`,
      win.refined === 'windows' && whole.refined === 'whole' && ns.length === cuts.length && vsWhole <= 1 / FPS + 1e-3 && vsMade <= 1 / FPS + 1e-3,
      `worst ${(vsWhole * 1000).toFixed(0)} ms from the whole decode, ${(vsMade * 1000).toFixed(0)} ms from the made times; whole ${tw} ms, windows ${tn} ms`);
  }
  const { rows, base } = setup(0);
  const three = [made[0], made[7], made[13]].map(m => Math.ceil(m * RATE - 1e-9));
  check('(h) the windows join where they touch', cutWindows(rows, [12, 13]).length === 1 && cutWindows(rows, [12, 40]).length === 2);
  const auto = await shotList({ ...base, cuts: three });
  const noDur = await shotList({ ...base, cuts: three, seekable: false });
  const short = await shotList({ ...base, cuts: [three[0]], rows: rows.slice(0, 100), end: 25 });
  const busy = await shotList({ ...base });
  check('(h) a long seekable clip with few cuts takes windows; no duration, a short clip or a cut every few seconds reads whole',
    auto.refined === 'windows' && noDur.refined === 'whole' && short.refined === 'whole' && busy.refined === 'whole', [auto, noDur, short, busy].map(x => x.refined).join(', '));
  const coarse = await shotList({ ...base, cuts: three, frameExact: false });
  check('(h) --no-frame-exact keeps the samples\' times and says so', coarse.frameExact === false && coarse.refined === null && coarse.shots[1].start === rows[three[0]].t && /to the sample only/.test(coarse.lines[0]));
}

// ─── (j) big changes of motion on the beat (R-129) ──────────────────────────
// A still test card that jumps 8 px sideways on every beat of a 120 bpm click
// track, and the same card jumping on every off-beat (a quarter second later),
// each 10 s at 30 frames a second, watched at 10 samples a second: no cuts in
// either; the first puts all its jumps on a beat, far more than the 28% chance
// gives, the second none, a quarter second (half a beat) from one, and says so.
// Hand rows check the accent finder's guards: a cut, the sample after it and a
// fade make no accent, and a still shot's grain never does.
{
  const SECJ = 10;
  const CLICKJ = CLICK.replace(`d=${SEC}`, `d=${SECJ}`);
  const jolt = (name, phase) => new Promise((res, rej) => {
    const f = path.join(dir, name);
    const p = spawn(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x180:r=30:d=1', '-f', 'lavfi', '-i', CLICKJ, '-filter_complex',
      `[0:v]trim=end_frame=1,loop=loop=${30 * SECJ}:size=1,setpts=N/30/TB,crop=320:180:x='8*floor(2*t+${phase})':y=0[v]`,
      '-map', '[v]', '-map', '1:a', '-c:v', 'libvpx', '-b:v', '3M', ...audio, '-t', String(SECJ), f]);
    p.on('close', c => (c === 0 ? res(f) : rej(new Error(`ffmpeg ${c}`))));
  });
  const onClip = await jolt('jolt-on.webm', 0.001), offClip = await jolt('jolt-off.webm', 0.5);
  const J = await watchVideo(onClip, { out: path.join(dir, 'j-on'), rate: 10, frames: 8, quiet: true, report: false, liquid: false, faces: false });
  const K = await watchVideo(offClip, { out: path.join(dir, 'j-off'), rate: 10, frames: 8, quiet: true, report: false, liquid: false, faces: false });
  const mj = J.shots.motionOnBeat, mk = K.shots.motionOnBeat;
  check('(j) no cuts in either jolting clip, a beat at 120 bpm in both', J.shots.count === 1 && K.shots.count === 1 && near(J.shots.beat?.bpm ?? 0, 120, 2) && near(K.shots.beat?.bpm ?? 0, 120, 2), `${J.shots.count}, ${K.shots.count} shots`);
  check('(j) jumps on the beat: at least 17 found (19 made after the first sample), every one on a beat, not luck', mj?.of >= 17 && mj.on === mj.of && mj.p < 0.001, `${mj?.on} of ${mj?.of}, p ${mj?.p}`);
  check('(j) jumps on the off-beat: at least 17 found, none on a beat, about 250 ms from one, said to be off-beat', mk?.of >= 17 && mk.on === 0 && near(mk.spread, 0.25, 0.03) && /between the beats \(off-beat\)/.test(K.shots.lines.join('\n')), `${mk?.on} of ${mk?.of}, spread ${((mk?.spread ?? NaN) * 1000).toFixed(0)} ms; ${K.shots.lines.find(l => /beat sync/.test(l))}`);
  const rate = 10, rows = Array.from({ length: 60 }, (_, k) => ({ t: k / rate, motion: 0.04 }));
  rows[10].motion = 5;                                   // an accent
  rows[20].motion = 20; rows[20].cut = true; rows[21].motion = 6;   // a cut and the sample after it
  for (let j = 38; j <= 42; j++) rows[j].fade = true; rows[40].motion = 6;   // inside a fade
  const acc = motionAccents(rows, rate);
  check('(j) the accent finder: one accent; a cut, the sample after it, a fade and grain make none', acc.length === 1 && acc[0].k === 10 && near(acc[0].t, 0.95, 1e-9), JSON.stringify(acc));
}

// ─── (i) --metrics-only ─────────────────────────────────────────────────────
{
  const o = path.join(dir, 'metrics');
  const m = await watchVideo(film, { out: o, rate: 4, frames: 12, quiet: true, liquid: false, faces: false, metricsOnly: true });
  const files = fs.readdirSync(o);
  const dj = JSON.parse(fs.readFileSync(path.join(o, 'design.json'), 'utf8'));
  check('(i) --metrics-only: stats.tsv, shots.csv, design.json and summary.md, no picture, page or video', ['stats.tsv', 'shots.csv', 'design.json', 'summary.md'].every(f => files.includes(f)) && !files.some(f => /\.(png|html|mp4)$/.test(f)) && m.sheets.length === 0, files.join(' '));
  check('(i) …and its cuts to the sample, the same seven', dj.shots.frameExact === false && m.shots.shots.filter(x => x.startsWith === 'cut').length === 7, `${m.shots.count} shots`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
