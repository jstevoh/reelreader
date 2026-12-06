/**
 * Known answers for the platform-fit read (scripts/watchplatform.mjs, R-135).
 *
 *   (a) on inputs made here, no video, one platform rule each: a 1080x1920
 *       clip of 45 s at -14 LUFS fits the three vertical platforms and is
 *       the wrong shape for YouTube; a 16:9 clip is not a Short and fills a
 *       third of a phone; 3:20 is too long for a Short and past Reels' reach
 *       but fine on TikTok; 20 minutes on YouTube needs a verified account;
 *       -8 LUFS peaking at +0.5 dBTP is turned down 6 dB by YouTube and
 *       fails on the peak; -24 LUFS is 10 dB quiet; 720x1280 is upscaled and
 *       480x854 soft; a burnt-in caption in the bottom tenth sits under every
 *       vertical app's caption, the same box in the middle under none; a 16:9
 *       clip's bottom caption, letterboxed in the middle of a phone, is clear.
 *   (b) end to end, two made 540x960 clips of 6 s with a test pattern on
 *       black and a 997 Hz tone (BS.1770: a full-scale 997 Hz sine reads
 *       -3.01 LUFS, so amplitude A reads -3.01 + 20 log10 A):
 *         low     the pattern in the bottom fifth, tone at 0.5 (-9.0 LUFS);
 *         middle  the pattern in the middle,       tone at 0.1 (-23.0 LUFS).
 *       The loudness reads within 1 dB of those; "low" fails the safe zone on
 *       Shorts, TikTok and Reels and "middle" passes on all three; both are
 *       9:16 and under 1080 wide, so resolution fails and shape passes;
 *       design.json and the summary carry the read.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { platformRead, detailAcc, GX, GY } from './watchplatform.mjs';
import { clipAudio } from './watchffmpeg.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const C = (r, p, c) => r.platforms[p].checks.find(x => x.check === c);
const say = x => (x ? `${x.ok ? 'ok' : 'not ok'}: ${x.got}${x.note ? `; ${x.note}` : ''}` : 'none');

// ─── (a) inputs made here ───────────────────────────────────────────────────
{
  const even = detailAcc(); even.grid.fill(1); even.n = 1;
  const base = { w: 1080, h: 1920, stored: '1080x1920', duration: 45, hasAudio: true, loudness: { integrated: -14, truePeak: -2 }, detail: even };
  const v = platformRead(base);
  check('(a) 1080x1920, 45 s, -14 LUFS, even detail: fits Shorts, TikTok and Reels', v.platforms.shorts.fits && v.platforms.tiktok.fits && v.platforms.reels.fits,
    ['shorts', 'tiktok', 'reels'].map(p => v.platforms[p].checks.filter(c => !c.ok).map(c => `${p} ${c.check}`).join(',')).join(' '));
  check('(a) ... and the wrong shape for YouTube, filling under a third of its screen', !C(v, 'youtube', 'aspect').ok && /fills 32%/.test(C(v, 'youtube', 'aspect').note), say(C(v, 'youtube', 'aspect')));

  const wide = platformRead({ ...base, w: 1920, h: 1080, stored: '1920x1080' });
  // R-183: a 4:3 frame (1280x960) was called "wide"; it is narrower than 16:9.
  const fourThree = platformRead({ ...base, w: 1280, h: 960, stored: '1280x960' }), threeTwo = platformRead({ ...base, w: 1440, h: 960, stored: '1440x960' });
  check('(a) 4:3 is named 4:3 and 3:2 "landscape, narrower than 16:9", not "wide"', C(fourThree, 'youtube', 'aspect').got === '4:3' && /narrower than 16:9/.test(C(threeTwo, 'youtube', 'aspect').got), say(C(fourThree, 'youtube', 'aspect')));
  check('(a) 16:9: not a Short', !C(wide, 'shorts', 'aspect').ok && /not a Short/.test(C(wide, 'shorts', 'aspect').note), say(C(wide, 'shorts', 'aspect')));
  check('(a) 16:9: fills 32% of a TikTok screen, bars above and below; fits YouTube', /fills 32%.*above and below/.test(C(wide, 'tiktok', 'aspect').note) && wide.platforms.youtube.fits, say(C(wide, 'tiktok', 'aspect')));

  const long = platformRead({ ...base, duration: 200 });
  check('(a) 3:20: too long for a Short, past Reels\' reach, fine on TikTok', !C(long, 'shorts', 'length').ok && !C(long, 'reels', 'length').ok && C(long, 'tiktok', 'length').ok,
    `${say(C(long, 'shorts', 'length'))} | ${say(C(long, 'reels', 'length'))}`);
  const film = platformRead({ ...base, w: 1920, h: 1080, stored: '1920x1080', duration: 1200 });
  check('(a) 20 minutes on YouTube: allowed, with a verified account', C(film, 'youtube', 'length').ok && /verified/.test(C(film, 'youtube', 'length').note), say(C(film, 'youtube', 'length')));

  const hot = platformRead({ ...base, loudness: { integrated: -8, truePeak: 0.5 } });
  check('(a) -8 LUFS, +0.5 dBTP: YouTube turns it down 6 dB, and the peak fails', !C(hot, 'shorts', 'loudness').ok && /down by about 6 dB.*over -1/.test(C(hot, 'shorts', 'loudness').note), say(C(hot, 'shorts', 'loudness')));
  const quiet = platformRead({ ...base, loudness: { integrated: -24, truePeak: -10 } });
  check('(a) -24 LUFS: 10 dB quieter than most, never turned up on YouTube', !C(quiet, 'youtube', 'loudness').ok && /10 dB quieter.*never turns/.test(C(quiet, 'youtube', 'loudness').note), say(C(quiet, 'youtube', 'loudness')));
  const silent = platformRead({ ...base, hasAudio: false, loudness: null });
  check('(a) no sound track: the loudness check passes and says so', C(silent, 'tiktok', 'loudness').ok && C(silent, 'tiktok', 'loudness').got === 'no sound track', say(C(silent, 'tiktok', 'loudness')));

  const hd = platformRead({ ...base, stored: '720x1280' }), sd = platformRead({ ...base, stored: '480x854' });
  check('(a) 720x1280 is upscaled, 480x854 shown soft', !C(hd, 'reels', 'resolution').ok && /upscaled/.test(C(hd, 'reels', 'resolution').note) && /soft/.test(C(sd, 'reels', 'resolution').note),
    `${say(C(hd, 'reels', 'resolution'))} | ${say(C(sd, 'reels', 'resolution'))}`);
  const turned = platformRead({ ...base, stored: '1920x1080' });
  check('(a) a phone clip stored 1920x1080 and shown upright reads as 1080x1920', turned.size === '1080x1920' && C(turned, 'shorts', 'resolution').ok, turned.size);

  const capLow = platformRead({ ...base, overlays: [{ x: 0.1, y: 0.86, w: 0.8, h: 0.08 }] });
  check('(a) a caption in the bottom tenth: under the caption on Shorts, TikTok and Reels', ['shorts', 'tiktok', 'reels'].every(p => !C(capLow, p, 'safe zone').ok && /still overlay.*100% under the app's caption/.test(C(capLow, p, 'safe zone').note)), say(C(capLow, 'reels', 'safe zone')));
  const capMid = platformRead({ ...base, overlays: [{ x: 0.2, y: 0.45, w: 0.5, h: 0.08 }] });
  check('(a) the same box in the middle: clear on all three', ['shorts', 'tiktok', 'reels'].every(p => C(capMid, p, 'safe zone').ok), say(C(capMid, 'tiktok', 'safe zone')));
  const wideCap = platformRead({ ...base, w: 1920, h: 1080, stored: '1920x1080', overlays: [{ x: 0.1, y: 0.86, w: 0.8, h: 0.08 }] });
  check('(a) a 16:9 clip\'s bottom caption, letterboxed mid-phone: clear on Reels', C(wideCap, 'reels', 'safe zone').ok, say(C(wideCap, 'reels', 'safe zone')));
  const lowDetail = detailAcc(); lowDetail.n = 1;
  for (let gy = Math.floor(GY * 0.8); gy < GY; gy++) for (let gx = 0; gx < GX; gx++) lowDetail.grid[gy * GX + gx] = 1;
  const low = platformRead({ ...base, detail: lowDetail });
  check('(a) all the detail in the bottom fifth: flagged on Shorts', !C(low, 'shorts', 'safe zone').ok && C(low, 'shorts', 'safe zone').detailUnderUi === 1, say(C(low, 'shorts', 'safe zone')));
  check('(a) even detail: not flagged (the zones hold their share of it, not more)', ['shorts', 'tiktok', 'reels'].every(p => C(v, p, 'safe zone').ok), say(C(v, 'shorts', 'safe zone')));
  check('(a) every platform names its sources and the date they were read', Object.values(v.platforms).every(p => p.sources.length && /^\d{4}-\d\d-\d\d$/.test(p.checked)));
}

// ─── (b) end to end ─────────────────────────────────────────────────────────
const ff = findFfmpeg();
const audio = clipAudio(ff);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchplatform-'));
function clip(name, y, amp) {
  const file = path.join(dir, `${name}.webm`);
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=black:s=540x960:r=30:d=6', '-f', 'lavfi', '-i', 'testsrc=s=400x150:r=30:d=6',
    '-f', 'lavfi', '-i', `aevalsrc=${amp}*sin(2*PI*997*t):s=48000:d=6`,
    '-filter_complex', `[0:v][1:v]overlay=70:${y}[v]`, '-map', '[v]', '-map', '2:a', '-c:v', 'libvpx', '-b:v', '2M', ...(audio ?? []), '-b:a', '128k', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return file;
}
async function read(name, y, amp) {
  const out = path.join(dir, `${name}-out`);
  const r = await watchVideo(clip(name, y, amp), { out, rate: 4, frames: 12, quiet: true, liquid: false, report: false, faces: false, metricsOnly: true });
  return { r: r.platform, dj: JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8')).platform, summary: fs.readFileSync(path.join(out, 'summary.md'), 'utf8') };
}
if (!audio) check('(b) ffmpeg has a sound encoder for the clips', false, 'neither libvorbis nor libopus');
else {
  const L = await read('low', 760, 0.5), M = await read('middle', 400, 0.1);
  console.log(`  low:    ${L.r.shape} ${L.r.size}, ${L.r.loudness?.integrated} LUFS, detail under Shorts ${C(L.r, 'shorts', 'safe zone').detailUnderUi}\n  middle: ${M.r.shape} ${M.r.size}, ${M.r.loudness?.integrated} LUFS, detail under Shorts ${C(M.r, 'shorts', 'safe zone').detailUnderUi}`);
  check('(b) tone at 0.5 reads -9.0 LUFS within 1 dB', Math.abs(L.r.loudness?.integrated + 9.03) <= 1, L.r.loudness?.integrated);
  check('(b) tone at 0.1 reads -23.0 LUFS within 1 dB', Math.abs(M.r.loudness?.integrated + 23.01) <= 1, M.r.loudness?.integrated);
  check('(b) low: the pattern under the caption on Shorts, TikTok and Reels', ['shorts', 'tiktok', 'reels'].every(p => !C(L.r, p, 'safe zone').ok), ['shorts', 'tiktok', 'reels'].map(p => say(C(L.r, p, 'safe zone'))).join(' | '));
  check('(b) middle: clear on all three', ['shorts', 'tiktok', 'reels'].every(p => C(M.r, p, 'safe zone').ok), ['shorts', 'tiktok', 'reels'].map(p => say(C(M.r, p, 'safe zone'))).join(' | '));
  check('(b) both 9:16 at 540x960: the shape passes, the resolution does not', L.r.shape === '9:16' && L.r.size === '540x960' && C(L.r, 'reels', 'aspect').ok && !C(L.r, 'reels', 'resolution').ok, `${L.r.shape} ${L.r.size}`);
  check('(b) low at -9 LUFS: YouTube turns it down about 5 dB', /down by about [456](\.\d)? dB/.test(C(L.r, 'youtube', 'loudness').note ?? ''), say(C(L.r, 'youtube', 'loudness')));
  check('(b) design.json carries the read under platform', JSON.stringify(L.dj) === JSON.stringify(L.r));
  check('(b) the summary has a Platform fit section, one line a platform', /## Platform fit\n\n- YouTube Shorts: .*\n- TikTok: .*\n- Instagram Reels: .*\n- YouTube: /.test(L.summary));
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
