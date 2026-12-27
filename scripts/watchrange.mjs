/**
 * Colour range: whether a clip's range label agrees with its picture (PLAN R-425).
 *
 * Why. Video keeps brightness on one of two scales: limited, with black at 16
 * and white at 235, or full, 0 to 255. A label in the file says which, and a
 * file without one is taken as limited. When the label is wrong nothing fails:
 * a full picture read as limited has everything under 16 cut to black and
 * everything over 235 to white, and a limited picture read as full never
 * reaches either, a grey veil. Every colour and contrast figure here is
 * measured on the picture after that step. On three clips re-labelled the
 * wrong way (docs/colour-range.md) the contrast range and colourfulness moved
 * 7 to 16%, and the share of one picture crushed to black went from under 2 to 19%.
 *
 * What it does. Up to `stills` moments, the brightness plane exactly as
 * stored (ffmpeg's extractplanes, which converts nothing; format=gray does
 * convert, and by the label in question). The levels are counted over means of 4 by 4
 * pixels and not over pixels: a codec rings a level or two past 16 at every
 * hard edge, and of 327 real clips 149 had more than one pixel in ten
 * thousand under 13 where 48 had that many blocks. ffmpeg 8's own colordetect
 * goes by single pixels, which is why it is not used: it called a correct
 * limited clip full (and older builds do not have it).
 *
 * A clip labelled limited, or not labelled:
 *
 *   full        over `below` of the picture sits at levels 4 to 12, and the
 *               count runs on smoothly through 16: nothing marks 16 as black.
 *               Levels 0 to 3 are left out of the share, since a border padded
 *               with zeros by an editor is that and nothing else.
 *   shadows     as much sits there, but the levels at 16 hold `floor` times
 *               what lies just under them: the picture does have its black at 16, and
 *               something in it (an insert, a camera's undershoot) goes
 *               below. The label may well be right; the cut is real.
 *   highlights  nothing below, but over `above` of the picture is past 239.
 *               Cameras write there on purpose, so it says nothing about the
 *               label, only that players cut it.
 *
 * A clip labelled full:
 *
 *   limited     the darkest and the brightest of the picture sit on 16 and on
 *               235, both. One end alone is not enough, and a picture inside
 *               the two with neither on its mark is only low in contrast.
 *
 * What it does not see: a wrong label on a picture that never goes near
 * black, which is most of the ones it misses. It changes no other figure:
 * a player goes by the label too, so the numbers are what a viewer gets, and
 * the line says why they may not be what the maker saw.
 */
import { spawn } from 'node:child_process';
import { defineWeights } from './watchweights.mjs';

export const rangeWeights = defineWeights('range', { stills: 12, below: 0.006, floor: 10, above: 0.02, tail: 0.001, black: [14, 18], white: [232, 238] });

/**
 * What the file says of its range, from ffmpeg's `-i` text: 'full', 'limited',
 * 'none', or null for a picture not stored as brightness and colour (RGB has
 * no limited form worth asking about, and no brightness plane to read).
 * ffmpeg writes the range first inside the brackets after the pixel format,
 * and names 8-bit full-range formats yuvj.
 */
export function rangeLabel(probeText) {
  const v = /Video: ([^\n]*)/.exec(probeText ?? '')?.[1] ?? '', m = /,\s*(yuvj?a?4\d\d\w*|gray\w*)(?:\(([^)]*)\))?/.exec(v);
  if (!m) return null;
  return /^yuvj/.test(m[1]) || /\bpc\b/.test(m[2] ?? '') ? 'full' : /\btv\b/.test(m[2] ?? '') ? 'limited' : 'none';
}

/** Add one brightness plane's 4 by 4 means to `hist` (256 bins, 8-bit levels). `deep` is the bits over 8 of a 16-bit-a-sample plane, or 0. */
export function addLevels(hist, buf, W, H, deep = 0) {
  const at = deep ? i => buf.readUInt16LE(2 * i) : i => buf[i], div = 16 * 2 ** deep;
  for (let y = 0; y + 4 <= H; y += 4) for (let x = 0; x + 4 <= W; x += 4) {
    let s = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += at((y + j) * W + x + i);
    hist[Math.min(255, Math.round(s / div))]++;
  }
  return hist;
}

const sum = (h, a, b) => { let s = 0; for (let i = a; i <= b; i++) s += h[i]; return s; };

/** The verdict from the counted levels and the label. */
export function rangeOf(hist, label, o = rangeWeights()) {
  const n = sum(hist, 0, 255); if (!n || !label) return null;
  const level = p => { let s = 0; for (let i = 0; i < 256; i++) if ((s += hist[i]) > p * n) return i; return 255; };
  const lo = level(o.tail), hi = level(1 - o.tail), r4 = v => Math.round(v * 1e4) / 1e4;
  // A picture that is all padding has nothing to be a share of.
  const seen = n - sum(hist, 0, 3), below = seen ? sum(hist, 4, 12) / seen : 0, above = sum(hist, 240, 255) / n;
  const under = sum(hist, 9, 12), floor = sum(hist, 16, 19) / Math.max(under, 1);
  let verdict = 'agrees';
  if (label === 'full') { if (lo >= o.black[0] && lo <= o.black[1] && hi >= o.white[0] && hi <= o.white[1]) verdict = 'limited'; }
  else if (below > o.below) verdict = floor < o.floor ? 'full' : 'shadows';
  else if (above > o.above) verdict = 'highlights';
  return { label, verdict, below: r4(below), above: r4(above), darkest: lo, brightest: hi };
}

/** The command that rewrites the label and copies the picture, for the two codecs it was tried on (VP9's leaves the old label in a WebM on ffmpeg 9). */
const fix = r => (/^(h264|hevc)$/.test(r.codec ?? '') ? `. To correct the label: ffmpeg -i in.mp4 -c copy -bsf:v ${r.codec}_metadata=video_full_range_flag=${r.verdict === 'full' ? 1 : 0} out.mp4` : '');

/** The line, only when there is something to say. */
export function rangeLines(r) {
  if (!r) return [];
  if (r.error) return [`- colour range: not read, ${r.error}`];
  const pct = v => `${(100 * v).toFixed(v < 0.1 ? 1 : 0)}%`, says = r.label === 'none' ? 'the file does not say its range, so it plays as limited (16 to 235)' : `the file is labelled ${r.label === 'full' ? 'full (0 to 255)' : 'limited (16 to 235)'}`;
  if (r.verdict === 'full') return [`- colour range: ${says}, but the picture looks full (0 to 255): ${pct(r.below)} of it lies under the black level with no floor there. Dark parts are crushed and contrast and colour read too high, here and in any player${fix(r)}`];
  if (r.verdict === 'limited') return [`- colour range: ${says}, but the picture runs from ${r.darkest} to ${r.brightest}, the limited range's own black and white. It plays washed out, and contrast and colour read too low, here and in any player${fix(r)}`];
  if (r.verdict === 'shadows') return [`- colour range: ${pct(r.below)} of the picture lies under the black level and is cut to black, though the picture's own black is where the label puts it; the label is probably right`];
  if (r.verdict === 'highlights') return [`- colour range: ${pct(r.above)} of the picture lies over the white level and is cut to white, which cameras often record; it does not mean the label is wrong`];
  return [];
}

/** One frame's brightness as stored: { buf, W, H, deep }, or null past the end. */
const plane = ({ ff, input, at, pre, threads }) => new Promise((resolve, reject) => {
  const p = spawn(ff, ['-hide_banner', '-nostats', ...threads, '-ss', at.toFixed(3), '-i', input, '-an', '-sn', '-dn', '-frames:v', '1', '-vf', `${pre}extractplanes=y`, '-f', 'rawvideo', 'pipe:1']);
  const parts = []; let err = '';
  p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', d => { err += d; });
  p.on('error', reject);
  p.on('close', c => {
    if (c) return reject(new Error(`ffmpeg exited ${c}: ${err.trim().split('\n').pop()}`));
    const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?\bgray(\d*)(?:le)?\b[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err), buf = Buffer.concat(parts);
    if (!m || !buf.length) return resolve(null);
    const deep = m[1] ? +m[1] - 8 : 0, W = +m[2], H = +m[3];
    resolve(buf.length >= W * H * (deep ? 2 : 1) ? { buf, W, H, deep } : null);
  });
});

export async function rangeRead({ ff, input, probeText, pre = '', from = 0, end, threads = [] }, o = rangeWeights()) {
  const label = rangeLabel(probeText); if (!label) return null;
  const n = Math.max(1, Math.min(o.stills, Math.floor((end - from) * 2) || 1)), hist = new Array(256).fill(0);
  for (let i = 0; i < n; i++) {
    const f = await plane({ ff, input, at: from + ((i + 0.5) * (end - from)) / n, pre, threads });
    if (f) addLevels(hist, f.buf, f.W, f.H, f.deep);
  }
  const r = rangeOf(hist, label, o);
  return r && { ...r, codec: /Video: (\w+)/.exec(probeText)?.[1] ?? null };
}
