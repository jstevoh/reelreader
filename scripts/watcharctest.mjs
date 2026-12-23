/**
 * Known answers for the arc probe (scripts/watcharc.mjs, PLAN R-198).
 *
 * (a) The parts on numbers made here: where the three windows fall on a long
 *     file and on a short one, when the probe runs by itself, what is read
 *     from ffmpeg's printout (a silence still open at the window's end, a
 *     true peak of -inf), and that a ratio over an opening of zero is null.
 * (b) A made clip of 200 s in three acts, each with a known answer:
 *       0-60 s    the picture flips between dark and light grey every 2 s
 *                 (twelve cuts in the opening's 25 s: 28.8 a minute), under a
 *                 tone at half of full scale;
 *       60-140 s  ffmpeg's moving test card, no cuts, the tone 12 dB lower;
 *       140-200 s near black (luma about 23 of 255), still, silent.
 *     The middle window (96-111 s) must read 12 dB quieter and no cuts; the
 *     late one (170-185 s) silent, dark, still; and the summary must name
 *     both. The probe's wall time is printed and held under 20 s, far above
 *     the second it takes, so a slow runner does not fail it but a probe that
 *     decoded the whole file at full size would.
 * (c) Through watchVideo: watched to 20 s, design.json gains `arcProbe` with
 *     the same drift; `probeArc: false` leaves it out; a 6 s clip watched
 *     whole is not probed, so its design.json has no key it did not have.
 *   (d) end credits (R-199): words rolling past are told from words that
 *       stand, a hand's scroll and noise; in a 200 s film whose credits roll
 *       from 150 s the late window is taken before them, and a slow tilt over
 *       the same page moves nothing.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { rollOf, arcWindows, shouldProbe, parseArcWindow, arcDrift, arcFlags, arcProbe, arcLines, ARC_WEIGHTS } from './watcharc.mjs';
// The clock beside a timed check (PLAN R-252): the limit is a quiet machine's,
// so a time read on a loaded one is first brought back to quiet (loadclock.mjs).
import { startClock, clockLine } from './loadclock.mjs';
import { clipAudio, ffmpegVersion } from './watchffmpeg.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;

// ─── (a) the parts ──────────────────────────────────────────────────────────
{
  const w = arcWindows(600);
  check('(a) a 10-minute file: 0-25 s, 288-303 s, 510-525 s', JSON.stringify(w.map(x => [x.from, x.len])) === '[[0,25],[288,15],[510,15]]', JSON.stringify(w));
  const s = arcWindows(20);
  check('(a) a 20 s file: every window inside the file', s.every(x => x.from >= 0 && x.from + x.len <= 20 + 1e-9) && s[0].len === 20, JSON.stringify(s));
  check('(a) no length: no windows', arcWindows(null).length === 0 && arcWindows(0).length === 0);
  check('(a) runs by itself past 150 s, watched whole', shouldProbe({ duration: 151, from: 0, end: 151 }) === true);
  check('(a) a 100 s clip watched whole: no probe', shouldProbe({ duration: 100, from: 0, end: 100 }) === false);
  check('(a) a 100 s clip watched to 20 s: probe', shouldProbe({ duration: 100, from: 0, end: 20 }) === true);
  check('(a) --no-probe-arc wins; --probe-arc asks on a short clip; no length never', shouldProbe({ duration: 600, end: 20, flag: false }) === false
    && shouldProbe({ duration: 10, end: 10, flag: true }) === true && shouldProbe({ duration: null, flag: true }) === false);
  check("(a) a caller's own autoSec (60): a 100 s clip watched whole is probed", shouldProbe({ duration: 100, end: 100 }, { ...ARC_WEIGHTS, autoSec: 60 }) === true);

  const out = ['frame:0 pts:0 pts_time:0', 'lavfi.scd.score=0.000', 'lavfi.signalstats.YAVG=20', 'lavfi.signalstats.YDIF=0',
    'frame:1 pts:1 pts_time:0.67', 'lavfi.scd.score=40.0', 'lavfi.scd.time=0.67', 'lavfi.signalstats.YAVG=200', 'lavfi.signalstats.YDIF=180',
    'frame:2 pts:2 pts_time:1.33', 'lavfi.scd.score=1.0', 'lavfi.signalstats.YAVG=190', 'lavfi.signalstats.YDIF=10'].join('\n');
  const err = ['[Parsed_ebur128_0] t: 0.1 M: -120.7 S: -120.7 I: -70.0 LUFS LRA: 0.0 LU', '[silencedetect] silence_end: 1.5 | silence_duration: 1.5',
    '[silencedetect] silence_start: 9', '[Parsed_ebur128_0] Summary:', '  Integrated loudness:', '    I:         -23.4 LUFS',
    '  Loudness range:', '    LRA:        5.2 LU', '  True peak:', '    Peak:       -inf dBFS'].join('\n');
  const p = parseArcWindow(out, err, 10);
  check('(a) parsed: 3 frames, 1 cut in 10 s = 6 a minute, median luma 190, one dark frame of three', p.frames === 3 && p.cutsPerMin === 6 && p.lumaMed === 190 && near(p.darkCrushShare, 1 / 3, 0.001), JSON.stringify(p));
  check('(a) parsed: motion is the mean YDIF after the first frame, in % of 255', near(p.motionMean, (95 / 255) * 100, 0.01), p.motionMean);
  check('(a) parsed: the summary\'s loudness, not the running lines\' (-23.4, LRA 5.2), and a peak of -inf is null', p.lufs === -23.4 && p.lraLu === 5.2 && p.truePeakDbfs === null, JSON.stringify(p));
  check('(a) parsed: silence from the start to 1.5 s, and from 9 s to the end: 25%', p.silenceShare === 0.25, p.silenceShare);
  const noAudio = parseArcWindow(out, '', 10);
  const windowsOf = lufs => ({ duration: 200, windows: Object.fromEntries(['open', 'mid', 'late'].map((n, i) => [n, { from: i * 60, len: 25, lufs, silenceShare: lufs == null ? null : 1, motionMean: 2, cutsPerMin: 0, lumaMed: 90 }])) });
  check('(a) the line leaves loudness and silence out with no track, and with a silent one at the -70 LUFS floor; keeps them with sound (R-73)',
    !/loudness|silence/.test(arcLines(windowsOf(null))[0]) && !/loudness|silence/.test(arcLines(windowsOf(-70))[0]) && /loudness -23 LUFS.*silence/.test(arcLines(windowsOf(-23))[0]), arcLines(windowsOf(-70))[0]);
  check('(a) no sound: loudness and silence null', noAudio.lufs === null && noAudio.silenceShare === null, JSON.stringify(noAudio));

  const d = arcDrift({ open: { lufs: -20, motionMean: 4, cutsPerMin: 0, silenceShare: 0, lumaMed: 100 }, mid: { lufs: -26, motionMean: 1, cutsPerMin: 6, silenceShare: 0.5, lumaMed: 50 }, late: null });
  check('(a) drift: -6 dB, motion ×0.25, cuts over an opening of none null, silence +0.5, brightness ×0.5, late all null',
    d.midVsOpenLufsDb === -6 && d.midVsOpenMotionRatio === 0.25 && d.midVsOpenCutsRatio === null && d.midVsOpenSilenceDelta === 0.5 && d.midVsOpenLumaRatio === 0.5 && d.lateVsOpenLufsDb === null, JSON.stringify(d));
  const f = arcFlags(d);
  check('(a) flags: the middle named for each of its four drops, the late stretch not at all', f.length === 1 && f[0].window === 'mid' && f[0].said.length === 4, JSON.stringify(f));
}

// ─── (b) a made clip in three acts ──────────────────────────────────────────
const ff = findFfmpeg();
const audio = clipAudio(ff);
if (!audio) { console.log(`FAIL no libvorbis or libopus in ${ffmpegVersion(ff)}`); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watcharc-'));
const file = path.join(dir, 'acts.webm');
const video = "color=c=gray:s=160x90:r=10:d=60,format=yuv420p,geq=lum='if(mod(floor(T/2)\\,2)\\,210\\,50)':cb=128:cr=128[a];"
  + 'testsrc2=s=160x90:r=10:d=80,format=yuv420p[b];color=c=0x080808:s=160x90:r=10:d=60,format=yuv420p[c];[a][b][c]concat=n=3:v=1:a=0[out0]';
const sound = "aevalsrc='if(lt(t\\,60)\\,0.5\\,if(lt(t\\,140)\\,0.125\\,0))*sin(2*PI*440*t)':s=48000:d=200";
const made = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', video, '-f', 'lavfi', '-i', sound,
  '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '300k', ...audio, '-shortest', file], { encoding: 'utf8' });
if (made.status !== 0) { console.log(`FAIL could not make the clip: ${made.stderr}`); process.exit(1); }

const clock = startClock();
const A = await arcProbe({ ff, file, duration: 200, hasAudio: true });
const load = clock.stop();
const { open, mid, late } = A.windows;
console.log(`  probe: ${A.seconds} s\n  ${arcLines(A).join('\n  ')}\n  ${JSON.stringify(A.drift)}`);
check('(b) the windows: 0-25, 96-111, 170-185', open.from === 0 && open.len === 25 && mid.from === 96 && late.from === 170, `${open.from} ${mid.from} ${late.from}`);
check('(b) opening: twelve flips in 25 s, 28.8 cuts a minute (26 to 31)', open.cutsPerMin >= 26 && open.cutsPerMin <= 31, open.cutsPerMin);
check('(b) middle: no cuts on the moving test card', mid.cutsPerMin === 0, mid.cutsPerMin);
check('(b) middle: 12 dB under the opening (11 to 13)', near(A.drift.midVsOpenLufsDb, -12, 1), A.drift.midVsOpenLufsDb);
check('(b) opening and middle: no silence', open.silenceShare === 0 && mid.silenceShare === 0, `${open.silenceShare} ${mid.silenceShare}`);
check('(b) late: silent throughout (share over 0.95, drift over +0.95)', late.silenceShare > 0.95 && A.drift.lateVsOpenSilenceDelta > 0.95, `${late.silenceShare} ${A.drift.lateVsOpenSilenceDelta}`);
check('(b) late: every frame dark (luma under 35), median about 23', late.darkCrushShare === 1 && near(late.lumaMed, 23, 4), `${late.darkCrushShare} ${late.lumaMed}`);
check('(b) late: still (motion under 0.1%) against an opening that moves (over 5%)', late.motionMean < 0.1 && open.motionMean > 5 && A.drift.lateVsOpenMotionRatio < 0.02, `${open.motionMean} ${late.motionMean}`);
check('(b) late: brightness under 0.6 of the opening', A.drift.lateVsOpenLumaRatio < 0.6, A.drift.lateVsOpenLumaRatio);
check('(b) every drift the review named is present', ['midVsOpenLufsDb', 'lateVsOpenLufsDb', 'midVsOpenMotionRatio', 'lateVsOpenMotionRatio', 'midVsOpenCutsRatio', 'lateVsOpenCutsRatio',
  'midVsOpenSilenceDelta', 'lateVsOpenSilenceDelta', 'midVsOpenLumaRatio', 'lateVsOpenLumaRatio'].every(k => k in A.drift), Object.keys(A.drift).join(','));
check('(b) the summary names the middle (quieter, no cuts) and the late stretch (silence, brightness)', /the middle against the opening: 12(\.\d)? dB quieter.*no cuts/.test(arcLines(A).join('\n'))
  && /the late stretch against the opening: .*points more silence.*of the brightness/.test(arcLines(A).join('\n')), arcLines(A).slice(1).join(' | '));
check('(b) the probe took under 20 s (on this machine quiet)', load.scale(A.seconds) < 20, clockLine(A.seconds, ' s', load));

// ─── (c) through watchVideo ─────────────────────────────────────────────────
const run = async (name, options, src = file) => {
  const out = path.join(dir, name);
  await watchVideo(src, { out, quiet: true, liquid: false, report: false, faces: false, text: false, cadence: false, metricsOnly: true, ...options });
  return { dj: JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8')), summary: fs.readFileSync(path.join(out, 'summary.md'), 'utf8') };
};
const W20 = await run('to20', { to: 20 });
// The late window starts at 85% of the file's length as the header gives it;
// the made clip's libopus sound runs it a few ms past 200 s on the owner's Mac,
// so 170.00x there. (b) holds the arithmetic exact on an exact length.
check('(c) watched to 20 s: design.json has arcProbe, with the same middle drift', near(W20.dj.arcProbe?.drift?.midVsOpenLufsDb, -12, 1) && Math.abs(W20.dj.arcProbe.windows.late.from - 170) < 0.5, `late from ${W20.dj.arcProbe?.windows?.late?.from}; ${JSON.stringify(W20.dj.arcProbe?.drift)}`);
check('(c) ...and the summary its line', /- arc \(three windows across the whole/.test(W20.summary));
const off = await run('off', { to: 20, probeArc: false });
check('(c) probeArc false: no arcProbe, no arc line', !('arcProbe' in off.dj) && !/- arc/.test(off.summary));
const short = path.join(dir, 'short.webm');
spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=10:d=6', '-c:v', 'libvpx', '-deadline', 'realtime', '-b:v', '200k', short]);
const S = await run('short', {}, short);
check('(c) a 6 s clip watched whole: not probed, no arcProbe key', !('arcProbe' in S.dj), Object.keys(S.dj).join(','));

// ─── (d) end credits (R-199) ────────────────────────────────────────────────
// A tall page of made words: lines of dark-ground bars, each its own length
// and breaks, so no line matches the next; a window slides down it.
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const page = (w, h, line) => {
    const p = Buffer.alloc(w * h, 12);
    for (let y = line; y + line < h; y += line) {
      if (rnd() < 0.15) continue;
      let x = Math.floor(w * (0.2 + 0.2 * rnd())); const end = Math.floor(w * (0.6 + 0.2 * rnd()));
      while (x < end) { const len = 3 + Math.floor(rnd() * w / 12); for (let r = 0; r < line * 0.45; r++) p.fill(220, (y + r) * w + x, (y + r) * w + Math.min(end, x + len)); x += len + 3; }
    }
    return p;
  };
  const tall = page(96, 1800, 9);
  const frames = at => Array.from({ length: 90 }, (_, k) => { const y = Math.round(at(k / 6)); return tall.subarray(y * 96, (y + 180) * 96); });
  const roll = rollOf(frames(t => 18 * t));
  check('(d) words rolling a tenth of the frame a second for 15 s are a roll, 1.5 frames of it', roll && near(roll.heightsPerSec, 0.1, 0.005) && near(roll.travel, 1.5, 0.08), JSON.stringify(roll));
  check('(d) the same words standing still are not', rollOf(frames(() => 200)) === null);
  check('(d) nor scrolled down, nor by a hand that stops and starts', rollOf(frames(t => 900 - 18 * t)) === null && rollOf(frames(t => 60 * Math.floor(t / 2) + 60 * Math.min(1, (t % 2) * 2))) === null);
  const noise = Array.from({ length: 90 }, () => Buffer.from(Array.from({ length: 96 * 180 }, () => Math.floor(rnd() * 255))));
  check('(d) nor a picture with no ground', rollOf(noise) === null);

  // A 200 s film whose credits roll from 150 s: 85% is inside them. Two takes,
  // one with its last 50 s a slow tilt across the same page, under a frame height.
  const W = 160, H = 90, raw = path.join(dir, 'page.gray');
  fs.writeFileSync(raw, page(W, 700, 6));
  const film = (name, speed) => {
    const f = path.join(dir, name);
    const v = `[0:v]loop=-1:1,setpts=N/10/TB,trim=duration=50,crop=${W}:${H}:0:'min(610\\,t*${speed})',format=yuv420p,setsar=1[r];testsrc2=s=${W}x${H}:r=10:d=150,format=yuv420p,setsar=1[a];[a][r]concat=n=2:v=1:a=0[v]`;
    const p = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x700`, '-r', '10', '-i', raw, '-filter_complex', v, '-map', '[v]', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '600k', '-g', '50', f], { encoding: 'utf8' });
    if (p.status !== 0) throw new Error(p.stderr);
    return f;
  };
  const C = await arcProbe({ ff, file: film('credits.webm', 12), duration: 200, hasAudio: false }), said = arcLines(C).join('\n');
  check('(d) credits from 150 s are found within 3 s, and the late window is taken before them', C.roll && near(C.roll.from, 150, 3) && C.windows.late.movedFrom === 170 && C.windows.late.from + 15 <= 150 && C.windows.late.cutsPerMin === 0 && C.windows.late.from > 125, JSON.stringify({ roll: C.roll, late: C.windows.late }));
  check('(d) ...so the late stretch is not called dark, and the summary says why it moved', !C.flags.some(f => f.window === 'late') && /end credits roll from about 2:\d\d, so the late window was taken just before them/.test(said), said.split('\n').slice(1).join(' | '));
  const T = await arcProbe({ ff, file: film('tilt.webm', 1.5), duration: 200, hasAudio: false });
  check('(d) the same page tilted across slowly, a quarter of a frame in the window, is no roll: the window stays and is named', !T.roll && T.windows.late.from === 170 && T.flags.some(f => f.window === 'late'), JSON.stringify(T.flags));
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
