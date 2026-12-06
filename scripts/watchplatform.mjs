/**
 * Platform fit (R-135): would this video sit well on YouTube Shorts, TikTok,
 * Instagram Reels or a regular YouTube upload, as it is?
 *
 * What was asked: the owner's list of reads that help short-form work (item
 * 8, 2026-12-05): aspect ratio, captions clear of the app's buttons, length
 * against each platform's limits, loudness against platform targets, and
 * resolution. Each of those is a fact about the file a person can check by
 * hand, so this module does not guess what an audience likes; it holds the
 * file against the platforms' own published numbers and says which it
 * breaks, by how much, and where the number came from.
 *
 * The numbers are in PLATFORMS below, each with the page it was read from
 * and the date. They change (YouTube Shorts went from 60 s to 3 minutes on
 * 2024-10-15; Meta moved its Reels safe zone in March 2026), so they live in
 * one table, and docs/platforms.md says how each was checked and which are a
 * platform's own words and which are measured by others. Two kinds are not
 * the platforms' own:
 *
 *   - Safe zones. Google, Meta and TikTok publish safe zones for ads, as
 *     templates, not for ordinary posts; an organic post's caption and
 *     buttons sit in about the same place, and the ad zones are the only
 *     numbers any of them print. TikTok prints none at all: its zones here
 *     are measured off TikTok's own In-Feed template by a design studio
 *     (see docs/platforms.md). They are a guide to where the buttons are, not
 *     a rule the platform enforces.
 *   - Loudness. YouTube turns loud uploads down to about -14 LUFS and never
 *     turns quiet ones up, but has never published the number; it is what
 *     every measurement finds. TikTok and Instagram level adaptively (xHE-AAC
 *     loudness metadata) and publish no target. So the loudness check says
 *     "YouTube will turn this down by 4 dB" as a measured fact and, for the
 *     other two, only that a master far from -14 LUFS or peaking over
 *     -1 dBTP is likely to be levelled or to clip in the encode.
 *
 * Where key content sits. Nothing in reelreader reads text yet (on-screen
 * text is its own read, being built beside this one), so two things stand
 * in for "is anything important under the buttons":
 *
 *   - the still sharp overlays watchfootage.mjs already finds (burnt-in
 *     captions, logos, watermarks), as boxes. Any box a quarter or more under
 *     a platform's buttons or caption is named, with where it is. A caller
 *     with real text boxes (the on-screen text read, when it lands) passes
 *     them as `textBoxes` and they are checked the same way.
 *   - where the picture's detail is: the luma gradient summed over every
 *     sample, on a grid. A frame of even texture has as much detail under the
 *     buttons as the buttons' share of the screen; a talking head framed low,
 *     or a product shot in the bottom third, has much more. The check fires
 *     when the clear middle of the screen holds under 40% of its share of the
 *     detail (on Shorts, whose zones cover 61% of the screen, that is 84% or
 *     more of the detail under the app). That is a coarse stand-in for "the subject",
 *     chosen because it needs no model and is right about the clear cases
 *     (the test's pattern low in the frame against the same pattern in the
 *     middle); a face or text read will do better, and is the gap R-135 leaves.
 *
 * A video that does not fill the platform's screen is placed the way the
 * app places it, fitted inside and centred, and the zones are read on the
 * screen: a 16:9 clip on a 9:16 phone sits in the middle third, mostly clear
 * of the caption and the top bar, and is flagged for its shape instead.
 */

import { defineWeights } from './watchweights.mjs';

/**
 * The checks' own bars, adjustable through the config's `weights.platform`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): how near a shape
 * must be to fill the screen, the slack on a length limit, how far from the
 * loudness target a master may sit, the peak bar, how much of a box under the
 * app counts, and how starved of detail the clear middle may be. The
 * platforms' own numbers (lengths, sizes, zones, targets) are not weights:
 * they are facts with a source and a date, in PLATFORMS, and change when the
 * platforms do (docs/platforms.md, PLAN R-137).
 */
export const platformWeights = defineWeights('platform', {
  screenTol: 0.02, aspectSlack: 0.01, lengthSlack: 0.5,
  loudness: { turnsDownDb: 1, quietDb: 3, loudDb: 3, peakDbtp: -1 },
  boxUnder: 0.25, clearShare: 0.4,
}, 'platform fit: the bars each platform\'s numbers are checked with (watchplatform.mjs)');

/**
 * The platforms. Lengths in seconds; margins as fractions of a 1080x1920
 * screen (rects: x, y, w, h, the area the app covers). `sources` are the
 * pages the numbers were read from, on `checked`.
 */
export const PLATFORMS = {
  shorts: {
    name: 'YouTube Shorts', vertical: true, checked: '2026-12-05',
    // A Short is square or vertical and up to 3 minutes (uploads after
    // 2024-10-15); a wider or longer upload is a regular video, not a Short.
    maxLength: 180, maxAspect: 1,
    recommended: { w: 1080, h: 1920 }, minShort: 720,
    // Google Ads, vertical video ads on YouTube, 1080x1920: top 288, bottom
    // 672, left 48, right 192 (the like, comment and share column).
    zones: margins(288, 672, 48, 192),
    loudness: { target: -14, turnsDown: true, published: false },
    sources: ['https://support.google.com/youtube/answer/15424877', 'https://support.google.com/google-ads/answer/9128498'],
  },
  tiktok: {
    name: 'TikTok', vertical: true, checked: '2026-12-05',
    // Up to 10 minutes recorded in the app, up to 60 minutes uploaded.
    maxLength: 3600, maxAspect: null,
    recommended: { w: 1080, h: 1920 }, minShort: 720,
    // Measured off TikTok's In-Feed standard template (TikTok prints no
    // pixels): top 240, bottom 660, left and right 120, and the icon column
    // on the right, 180 wide, from 1080 px above the bottom.
    zones: [...margins(240, 660, 120, 120), { x: (1080 - 180) / 1080, y: (1920 - 1080) / 1920, w: 180 / 1080, h: 1080 / 1920 }],
    loudness: { target: -14, turnsDown: false, published: false },
    sources: ['https://www.kapwing.com/resources/the-best-tiktok-video-size-guide-for-2022/', 'https://ads.tiktok.com/help/article/video-ads-specifications', 'https://www.manypixels.co/blog/social-media-design/tiktok-ad-specs'],
  },
  reels: {
    name: 'Instagram Reels', vertical: true, checked: '2026-12-05',
    // The app takes reels up to 20 minutes, but Instagram does not recommend
    // reels over 3 minutes to people who do not follow the account.
    maxLength: 1200, reachLength: 180, maxAspect: null,
    recommended: { w: 1080, h: 1920 }, minShort: 720,
    // Meta's unified Reels safe zone (March 2026): top 14%, bottom 35%
    // (captions vary, so the whole 35%), 6% each side.
    zones: margins(0.14 * 1920, 0.35 * 1920, 0.06 * 1080, 0.06 * 1080),
    loudness: { target: -14, turnsDown: false, published: false },
    sources: ['https://www.socialync.io/tools/video-specs/instagram-reels', 'https://billo.app/blog/meta-ads-safe-zones'],
  },
  youtube: {
    name: 'YouTube', vertical: false, checked: '2026-12-05',
    // 15 minutes until the account is verified, then 12 hours (or 256 GB).
    maxLength: 12 * 3600, verifyLength: 15 * 60, maxAspect: null,
    recommended: { w: 1920, h: 1080 }, minShort: 720,
    // The player fits any shape; nothing of YouTube's sits over a regular
    // video while it plays except the controls, which hide.
    zones: [],
    loudness: { target: -14, turnsDown: true, published: false },
    sources: ['https://support.google.com/youtube/answer/1722171', 'https://support.google.com/youtube/answer/71673'],
  },
};

function margins(top, bottom, left, right) {
  return [
    { x: 0, y: 0, w: 1, h: top / 1920 },
    { x: 0, y: 1 - bottom / 1920, w: 1, h: bottom / 1920 },
    { x: 0, y: 0, w: left / 1080, h: 1 },
    { x: 1 - right / 1080, y: 0, w: right / 1080, h: 1 },
  ];
}

// The detail grid: fine enough to tell the bottom third from the middle at
// the zones' sizes (the smallest band, Shorts' 48 px left edge, is 4% wide),
// coarse enough that a sample costs nothing.
export const GX = 36, GY = 36;

/** An empty detail accumulator for detailFrame. */
export const detailAcc = () => ({ grid: new Float64Array(GX * GY), n: 0 });

/**
 * Add one sample's detail to the grid: |dx| + |dy| of luma, each pixel's
 * into the cell it falls in. Done on the frame as decoded (the reads' small
 * size), which is plenty for where detail is, not what it is.
 */
export function detailFrame(acc, px, W, H) {
  const Y = (x, y) => { const i = (y * W + x) * 3; return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; };
  for (let y = 0; y < H - 1; y++) {
    const gy = Math.min(GY - 1, Math.floor((y / H) * GY)), row = gy * GX;
    for (let x = 0; x < W - 1; x++) {
      const c = Y(x, y);
      acc.grid[row + Math.min(GX - 1, Math.floor((x / W) * GX))] += Math.abs(Y(x + 1, y) - c) + Math.abs(Y(x, y + 1) - c);
    }
  }
  acc.n++;
}

/** Where a video of aspect `a` (w/h) sits on a screen of aspect `s`, fitted and centred, in screen fractions. */
function placeOn(a, s) {
  return a > s ? { x: 0, w: 1, h: s / a, y: (1 - s / a) / 2 } : { y: 0, h: 1, w: a / s, x: (1 - a / s) / 2 };
}

const inside = (z, x, y) => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h;
const underUi = (zones, x, y) => zones.some(z => inside(z, x, y));

/** The share of a box (video fractions) under the zones, on a 20x20 point grid. */
function boxCovered(b, place, zones) {
  let hit = 0;
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    const vx = b.x + ((i + 0.5) / 20) * b.w, vy = b.y + ((j + 0.5) / 20) * b.h;
    if (underUi(zones, place.x + vx * place.w, place.y + vy * place.h)) hit++;
  }
  return hit / 400;
}

/**
 * Integrated loudness (LUFS), true peak (dBTP) and loudness range (LRA, in
 * LU: the audio read's ebur128LraLu, watchaudio.mjs audioComfort) of the
 * sound ffmpeg's ebur128 filter prints in its summary; null where there is
 * none. `run` is
 * spawnSync bound to ffmpeg, `input` the -ss/-i/-t arguments the reads use.
 */
export function measureLoudness(run, ff, input) {
  const r = run(ff, ['-hide_banner', '-nostats', ...input, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const s = (r.stderr ?? '').split('Summary:').pop();
  const I = /I:\s+(-?[\d.]+|-inf)\s+LUFS/.exec(s), P = /Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(s), R = /LRA:\s+(-?[\d.]+|-inf)\s+LU\b/.exec(s);
  if (!I) return null;
  const num = m => (m && m[1] !== '-inf' ? +m[1] : null);
  return { integrated: num(I), truePeak: num(P), lra: num(R) };
}

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * The read. `w`, `h` the picture as displayed (any size; only its shape is
 * used), `stored` its stored size "WxH" (for resolution, turned to match the
 * displayed shape when a phone's rotation flag turned it), `duration` in
 * seconds, `loudness` from measureLoudness or null when there is no sound
 * (`hasAudio` false), `detail` a detailAcc, `overlays` and `textBoxes` boxes
 * in video fractions ({x, y, w, h}). Returns { platforms: { id: {...} } }.
 */
export function platformRead({ w, h, stored, duration, hasAudio, loudness, detail, overlays = [], textBoxes = [], only = null }) {
  if (!(w > 0 && h > 0)) return null;
  const a = w / h;
  let [sw, sh] = (stored ?? `${w}x${h}`).split('x').map(Number);
  if ((sw > sh) !== (w > h) && sw !== sh) [sw, sh] = [sh, sw];
  const short = Math.min(sw, sh);
  const out = { aspect: r2(a), shape: Math.abs(a - 9 / 16) < 0.02 ? '9:16' : Math.abs(a - 16 / 9) < 0.04 ? '16:9' : Math.abs(a - 1) < 0.02 ? '1:1' : Math.abs(a - 4 / 5) < 0.02 ? '4:5' : Math.abs(a - 4 / 3) < 0.02 ? '4:3' : a < 1 ? 'vertical' : a < 16 / 9 ? 'landscape, narrower than 16:9' : 'wide',
    size: `${sw}x${sh}`, duration: duration != null ? r1(duration) : null, loudness: loudness ?? null, platforms: {} };
  const boxes = [...overlays.map(b => ({ ...b, kind: 'still overlay' })), ...textBoxes.map(b => ({ ...b, kind: 'text' }))];
  const W = platformWeights(), L = W.loudness;

  for (const [id, p] of Object.entries(PLATFORMS)) {
    if (only && !only.includes(id)) continue;
    const checks = [];
    const add = (check, ok, got, want, note = '') => checks.push({ check, ok, got, want, ...(note ? { note } : {}) });

    // Shape.
    const screen = p.vertical ? 9 / 16 : 16 / 9;
    if (p.maxAspect != null && a > p.maxAspect + W.aspectSlack) add('aspect', false, out.shape, 'square or vertical', `wider than square: YouTube files it as a regular video, not a Short`);
    else if (Math.abs(a - screen) / screen <= W.screenTol) add('aspect', true, out.shape, p.vertical ? '9:16' : '16:9');
    else {
      const pl = placeOn(a, screen), fill = pl.w * pl.h;
      add('aspect', false, out.shape, p.vertical ? '9:16' : '16:9', `fills ${Math.round(fill * 100)}% of the screen; the rest is ${pl.w < 1 ? 'bars at the sides' : 'bars above and below'}`);
    }

    // Length.
    if (duration != null) {
      if (duration > p.maxLength + W.lengthSlack) add('length', false, mmss(duration), `up to ${mmss(p.maxLength)}`, id === 'shorts' ? 'longer than 3 minutes: a regular video, not a Short' : 'over the upload limit');
      else if (p.reachLength && duration > p.reachLength + W.lengthSlack) add('length', false, mmss(duration), `up to ${mmss(p.reachLength)} to be recommended`, 'Instagram does not recommend reels over 3 minutes to people who do not follow you');
      else if (p.verifyLength && duration > p.verifyLength + W.lengthSlack) add('length', true, mmss(duration), `up to ${mmss(p.maxLength)}`, 'over 15 minutes needs a verified account');
      else add('length', true, mmss(duration), `up to ${mmss(p.maxLength)}`);
    }

    // Resolution: the short side against the recommended one and the floor.
    const want = Math.min(p.recommended.w, p.recommended.h);
    if (short >= want) add('resolution', true, out.size, `${p.recommended.w}x${p.recommended.h}`);
    else add('resolution', false, out.size, `${p.recommended.w}x${p.recommended.h}`, short < p.minShort ? `under ${p.minShort} on the short side: shown soft on a phone` : `under ${want} on the short side: upscaled by the app`);

    // Loudness.
    if (!hasAudio) add('loudness', true, 'no sound track', 'n/a');
    else if (loudness?.integrated == null) add('loudness', true, 'silent', 'n/a');
    else {
      const I = loudness.integrated, tp = loudness.truePeak, diff = I - p.loudness.target;
      const peakNote = tp != null && tp > L.peakDbtp ? `; peaks at ${r1(tp)} dBTP, over ${L.peakDbtp}, may clip in the platform's encode` : '';
      const got = `${r1(I)} LUFS${tp != null ? `, ${r1(tp)} dBTP` : ''}`;
      if (p.loudness.turnsDown && diff > L.turnsDownDb) add('loudness', !peakNote, got, `about ${p.loudness.target} LUFS`, `YouTube turns it down by about ${r1(diff)} dB${peakNote}`);
      else if (diff < -L.quietDb) add('loudness', false, got, `about ${p.loudness.target} LUFS`, `${r1(-diff)} dB quieter than most${p.loudness.turnsDown ? '; YouTube never turns quiet uploads up' : ''}${peakNote}`);
      else if (!p.loudness.turnsDown && diff > L.loudDb) add('loudness', !peakNote, got, `about ${p.loudness.target} LUFS`, `${r1(diff)} dB louder than the usual master; likely levelled down${peakNote}`);
      else add('loudness', !peakNote, got, `about ${p.loudness.target} LUFS, under ${L.peakDbtp} dBTP`, peakNote.replace(/^; /, ''));
    }

    // What sits under the app's buttons and caption.
    if (p.zones.length) {
      const pl = placeOn(a, screen);
      const hits = boxes.map(b => ({ b, c: boxCovered(b, pl, p.zones) })).filter(x => x.c >= W.boxUnder);
      let zoneShare = null, areaShare = null;
      if (detail?.n) {
        let tot = 0, inZ = 0, cells = 0;
        for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
          const v = detail.grid[gy * GX + gx];
          const sx = pl.x + ((gx + 0.5) / GX) * pl.w, sy = pl.y + ((gy + 0.5) / GY) * pl.h;
          const u = underUi(p.zones, sx, sy);
          tot += v; if (u) { inZ += v; cells++; }
        }
        zoneShare = tot > 0 ? inZ / tot : 0; areaShare = cells / (GX * GY);
      }
      // Crowded when the clear middle holds under 40% of its fair share of
      // the detail. The zones are large (61% of a Shorts screen), so "the
      // zones hold 1.5 times their share" could never fire there; asking how
      // starved the clear area is works at any zone size.
      const crowded = zoneShare != null && areaShare < 1 && 1 - zoneShare < W.clearShare * (1 - areaShare);
      const notes = [
        ...hits.map(({ b, c }) => `${b.kind} at x ${r2(b.x)}, y ${r2(b.y)} (${r2(b.w)}×${r2(b.h)}) is ${Math.round(c * 100)}% under the app's ${b.y + b.h / 2 > 0.6 ? 'caption' : b.y + b.h / 2 < 0.2 ? 'top bar' : 'buttons'}`),
        ...(crowded ? [`${Math.round(zoneShare * 100)}% of the picture's detail sits under the app's buttons and caption, which cover ${Math.round(areaShare * 100)}% of it`] : []),
      ];
      add('safe zone', !notes.length, zoneShare != null ? `${Math.round(zoneShare * 100)}% of the detail under the app, ${hits.length} box${hits.length === 1 ? '' : 'es'}` : `${hits.length} box${hits.length === 1 ? '' : 'es'}`,
        'key content and text clear of the buttons and caption', notes.join('; '));
      checks.at(-1).detailUnderUi = zoneShare != null ? r2(zoneShare) : null;
      checks.at(-1).areaUnderUi = areaShare != null ? r2(areaShare) : null;
    }

    out.platforms[id] = { name: p.name, fits: checks.every(c => c.ok), checks, checked: p.checked, sources: p.sources };
  }
  return out;
}

/** The summary's section: one line a platform, its failed checks after it. */
export function platformLines(pf) {
  if (!pf) return [];
  const lines = ['## Platform fit', ''];
  for (const p of Object.values(pf.platforms)) {
    const bad = p.checks.filter(c => !c.ok);
    const tail = p.checks.filter(c => c.ok && c.note).map(c => c.note);
    lines.push(`- ${p.name}: ${bad.length ? `${bad.length} to fix` : 'fits'}${bad.length ? `: ${bad.map(c => `${c.check} (${c.got}; want ${c.want}${c.note ? `; ${c.note}` : ''})`).join('; ')}` : ''}${tail.length ? ` (${tail.join('; ')})` : ''}`);
  }
  lines.push(`- numbers from each platform's pages as read on ${Object.values(pf.platforms)[0]?.checked ?? '?'}; safe zones are the ad templates, and the -14 LUFS sound targets are measured, not published (docs/platforms.md)`);
  return lines;
}
