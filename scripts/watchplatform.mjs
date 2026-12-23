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
 * Where key content sits. Four things answer "is anything important under the
 * buttons", the first two since R-136 (before, a caption that was not a still
 * overlay, or a face behind the like button, went unsaid):
 *
 *   - the words the on-screen text read found (watchtext.mjs), each piece that
 *     is up for `textSec` (1 s) or longer, corner marks left out. A quarter or
 *     more of a piece under the app is what `boxUnder` asks, and the note
 *     counts them by kind ("9 of 12 captions") rather than listing each.
 *   - faces: the largest face in each frame the shot-scale read looked at
 *     (watchscale.mjs, about one a second). One face passing behind a button
 *     is nothing; it counts when a quarter of the face is under the app in
 *     `faceTime` (a quarter) of the frames that have a face.
 *
 * and two that need no reader and no model:
 *
 *   - the still sharp overlays watchfootage.mjs already finds (burnt-in
 *     captions, logos, watermarks), as boxes. Any box a quarter or more under
 *     a platform's buttons or caption is named, with where it is; one that
 *     is mostly a text piece is left to the text line, so a burnt-in caption
 *     is not said twice.
 *   - where the picture's detail is: the luma gradient summed over every
 *     sample, on a grid. A frame of even texture has as much detail under the
 *     buttons as the buttons' share of the screen; a talking head framed low,
 *     or a product shot in the bottom third, has much more. The check fires
 *     when the clear middle of the screen holds under 40% of its share of the
 *     detail (on Shorts, whose zones cover 61% of the screen, that is 84% or
 *     more of the detail under the app). That is a coarse stand-in for "the subject",
 *     chosen because it needs no model and is right about the clear cases
 *     (the test's pattern low in the frame against the same pattern in the
 *     middle).
 *
 * A film wider than 16:9 is not a fault (R-189). A 1920x800 scope film was
 * told "resolution: under 1080 on the short side: upscaled by the app" and
 * given a wrong shape for YouTube. Nothing scales it: it fills the player's
 * width at its own 1920 and has bars above and below, as it had in the
 * cinema. So a frame as long as the recommended one's long side passes on
 * resolution everywhere, and on YouTube a wider frame passes on shape with a
 * note. A 1280x534 scope film still fails on resolution: that one is scaled.
 *
 * A video that does not fill the platform's screen is placed the way the
 * app places it, fitted inside and centred, and the zones are read on the
 * screen: a 16:9 clip on a 9:16 phone sits in the middle third, mostly clear
 * of the caption and the top bar, and is flagged for its shape instead.
 */

import { defineWeights } from './watchweights.mjs';
import { esc } from './watchreport.mjs';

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
  boxUnder: 0.25, clearShare: 0.4, textSec: 1, faceTime: 0.25,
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
 * (`hasAudio` false), `detail` a detailAcc, `overlays`, `textBoxes` and
 * `faceBoxes` boxes in fractions of the picture the reads saw ({x, y, w, h}; a
 * text box may carry the text read's kind, words, from and seconds), and
 * `crop` where that picture sits in the file's own frame when bars were cut
 * off first ({x, y, w, h} in fractions). Returns { platforms: { id: {...} } }.
 */
export function platformRead({ w, h, stored, duration, hasAudio, loudness, detail, overlays = [], textBoxes = [], faceBoxes = [], crop = null, only = null }) {
  if (!(w > 0 && h > 0)) return null;
  const a = w / h;
  let [sw, sh] = (stored ?? `${w}x${h}`).split('x').map(Number);
  if ((sw > sh) !== (w > h) && sw !== sh) [sw, sh] = [sh, sw];
  const short = Math.min(sw, sh);
  const out = { aspect: r2(a), shape: Math.abs(a - 9 / 16) < 0.02 ? '9:16' : Math.abs(a - 16 / 9) < 0.04 ? '16:9' : Math.abs(a - 1) < 0.02 ? '1:1' : Math.abs(a - 4 / 5) < 0.02 ? '4:5' : Math.abs(a - 4 / 3) < 0.02 ? '4:3' : a < 1 ? 'vertical' : a < 16 / 9 ? 'landscape, narrower than 16:9' : 'wide',
    size: `${sw}x${sh}`, duration: duration != null ? r1(duration) : null, loudness: loudness ?? null, platforms: {} };
  const W = platformWeights(), L = W.loudness;
  const texts = textBoxes.filter(b => b.kind !== 'mark' && (b.seconds == null || b.seconds >= W.textSec)).map(b => ({ ...b, kind: b.kind ?? 'text' }));
  // A still overlay that is mostly one of the text pieces is that text.
  const shared = (o, t) => Math.max(0, Math.min(o.x + o.w, t.x + t.w) - Math.max(o.x, t.x)) * Math.max(0, Math.min(o.y + o.h, t.y + t.h) - Math.max(o.y, t.y)) / (o.w * o.h || 1);
  const boxes = overlays.filter(o => !texts.some(t => shared(o, t) >= 0.5)).map(b => ({ ...b, kind: 'still overlay' }));

  for (const [id, p] of Object.entries(PLATFORMS)) {
    if (only && !only.includes(id)) continue;
    const checks = [];
    const add = (check, ok, got, want, note = '') => checks.push({ check, ok, got, want, ...(note ? { note } : {}) });

    // Shape.
    const screen = p.vertical ? 9 / 16 : 16 / 9;
    if (p.maxAspect != null && a > p.maxAspect + W.aspectSlack) add('aspect', false, out.shape, 'square or vertical', `wider than square: YouTube files it as a regular video, not a Short`);
    else if (Math.abs(a - screen) / screen <= W.screenTol) add('aspect', true, out.shape, p.vertical ? '9:16' : '16:9');
    else if (!p.vertical && a > screen) add('aspect', true, out.shape, '16:9 or wider', `letterboxed, plays at full width`);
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
    // A frame as long as the recommended one's long side fills the screen that
    // way at its own size, however narrow it is the other way (a scope film).
    if (short >= want || Math.max(sw, sh) >= Math.max(p.recommended.w, p.recommended.h)) add('resolution', true, out.size, `${p.recommended.w}x${p.recommended.h}`);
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
      const full = placeOn(a, screen);
      const pl = crop ? { x: full.x + crop.x * full.w, y: full.y + crop.y * full.h, w: crop.w * full.w, h: crop.h * full.h } : full;
      const under = bs => bs.map(b => ({ b, c: boxCovered(b, pl, p.zones) })).filter(x => x.c >= W.boxUnder);
      const hits = under(boxes), textHits = under(texts), faceHits = under(faceBoxes);
      const facesUnder = faceHits.length > 0 && faceHits.length >= W.faceTime * faceBoxes.length;
      // Which part of the app a box is under, by where its middle is on the screen.
      const part = b => { const y = pl.y + (b.y + b.h / 2) * pl.h; return y > 0.6 ? 'caption' : y < 0.2 ? 'top bar' : 'buttons'; };
      const parts = hs => [...new Set(hs.map(({ b }) => part(b)))].join(', ').replace(/, ([^,]*)$/, ' and $1');
      const kinds = [...new Set(textHits.map(({ b }) => b.kind))];
      const plural = (k, n) => (n === 1 ? (k === 'text' ? 'piece of text' : k) : k === 'text' ? 'pieces of text' : `${k}s`);
      const textNotes = kinds.map(k => {
        const hs = textHits.filter(x => x.b.kind === k), of = texts.filter(b => b.kind === k).length, { b, c } = hs.reduce((m, x) => (x.c > m.c ? x : m));
        const said = b.words ? ` "${String(b.words).slice(0, 40)}${String(b.words).length > 40 ? '…' : ''}"` : '';
        return `${of === 1 ? `the ${plural(k, 1)}` : `${hs.length} of ${of} ${plural(k, of)}`} under the app's ${parts(hs)} (${of === 1 ? '' : 'the most covered, '}${b.from != null ? `at ${mmss(b.from)}` : `at x ${r2(b.x)}, y ${r2(b.y)}`}${said}, ${Math.round(c * 100)}%)`;
      });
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
        ...hits.map(({ b, c }) => `${b.kind} at x ${r2(b.x)}, y ${r2(b.y)} (${r2(b.w)}×${r2(b.h)}) is ${Math.round(c * 100)}% under the app's ${part(b)}`),
        ...textNotes,
        ...(facesUnder ? [`the main face is a quarter or more under the app's ${parts(faceHits)} in ${Math.round((100 * faceHits.length) / faceBoxes.length)}% of the frames with a face`] : []),
        ...(crowded ? [`${Math.round(zoneShare * 100)}% of the picture's detail sits under the app's buttons and caption, which cover ${Math.round(areaShare * 100)}% of it`] : []),
      ];
      const nb = hits.length + textHits.length, count = `${nb} box${nb === 1 ? '' : 'es'}`;
      add('safe zone', !notes.length, zoneShare != null ? `${Math.round(zoneShare * 100)}% of the detail under the app, ${count}` : count,
        'key content and text clear of the buttons and caption', notes.join('; '));
      checks.at(-1).detailUnderUi = zoneShare != null ? r2(zoneShare) : null;
      if (texts.length) checks.at(-1).textUnderUi = `${textHits.length} of ${texts.length}`;
      if (faceBoxes.length) checks.at(-1).faceUnderUi = r2(faceHits.length / faceBoxes.length);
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

/**
 * The read as a report section (R-159): summary.md and design.json had it from
 * the start and report.html, the page people are sent, had no word of it. A
 * list a platform and not a table: a failed check's reason is a sentence, and
 * four columns of sentences do not fit a phone.
 */
export function platformSection(pf) {
  const all = Object.values(pf?.platforms ?? {});
  if (!all.length) return null;
  const one = p => {
    const bad = p.checks.filter(c => !c.ok), good = p.checks.filter(c => c.ok);
    return `<h3>${esc(p.name)}: ${bad.length ? `${bad.length} to fix` : 'fits'}</h3><ul>${bad.map(c => `<li><strong>${esc(c.check)}</strong>: ${esc(c.got)}; wants ${esc(c.want)}${c.note ? `. ${esc(c.note[0].toUpperCase() + c.note.slice(1))}` : ''}</li>`).join('')}${good.length ? `<li>passes: ${good.map(c => `${esc(c.check)}${c.note ? ` (${esc(c.note)})` : ''}`).join(', ')}</li>` : ''}</ul>`;
  };
  return { after: 'read', id: 'platform', title: 'Platform fit', html: `<p>The file as it is, against each platform's own limits as read on ${esc(all[0].checked)}. What the app draws over the picture is taken from the ad templates: no platform publishes it for ordinary posts.</p>${all.map(one).join('')}` };
}
