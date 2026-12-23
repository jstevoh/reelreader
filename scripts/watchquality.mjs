/**
 * The technical-quality read (PLAN R-40): how sharp, how noisy, how clipped
 * and how steady the picture is, as numbers a quality score can be checked
 * against.
 *
 * Why it exists. The owner asked (2026-11-28) that reelreader learn from
 * public rated video. A pilot ran 36 YouTube-UGC clips (CC BY, each with a
 * mean opinion score from 100 or more people) through `--batch --general`:
 * the report card agreed with the scores at rho 0.02, because every measure
 * on the card is about colour, motion and form, and what people mark a
 * phone video down for is a soft, noisy, blown-out or blocky picture. The
 * footage check already measured blockiness (watchfootage.mjs) only to decide
 * whether the detail measures can be trusted, and on the same clips it
 * followed the scores at rho -0.55 on its own. So this read gives the card
 * the technical side, measured the way the published no-reference methods
 * measure it, and every measure here is held to made pictures with a known
 * answer in watchqualitytest.mjs before any rating is fitted on it.
 *
 * The measures, each per still and then the median over the stills:
 *
 * - blur: the re-blur ratio of Crete, Dolmiere, Ladret and Nicolas (2007,
 *   "The blur effect: perception and estimation with a new no-reference
 *   perceptual blur metric"). Blur the picture again with a 9-pixel box and
 *   see how much of its pixel-to-pixel variation survives: a sharp picture
 *   loses most of it (blur near 0.2 to 0.3), a soft one has little left to
 *   lose (near 1). It needs no edge detector and no threshold, which is why
 *   it was chosen over an edge-width measure: an edge-width read has to find
 *   edges first, and on a liquid plate or a dark stage it finds few.
 *   The picture is read at a working width of at most 1280 (each working
 *   pixel the mean of the pixels it covers), so a 4K clip and a 720p one are
 *   judged at about the size a person watches them.
 * - noise: Immerkaer's fast estimate (1996, "Fast noise variance
 *   estimation"): the mean absolute response to the 3x3 mask that cancels
 *   any plane, scaled to the standard deviation of white noise, in 8-bit
 *   grey levels. Edges answer the mask too, so only the pixels whose
 *   gradient is in the lowest 80% are used (the adaptive form most later
 *   papers use); a picture that is all edges says less than it should,
 *   which the test set shows.
 * - clipHigh, clipLow: the share of pixels at 250 or more and 5 or less of
 *   255 in luminance. Blown highlights and crushed shadows are the exposure
 *   faults people name; a share, not a mean, because a well-exposed night
 *   scene has a low mean and nothing clipped.
 * - flicker: the root mean square of the second difference of the frame's
 *   mean luminance over time, in 8-bit levels, leaving out every step that
 *   touches a cut, a fade or a title. A steady fade has no second
 *   difference, so a fade is not flicker; lights pulsing at 2 Hz are.
 *
 * - tapeLines: thin horizontal dashes that are there for one frame and gone,
 *   as a worn tape's dropouts are; see dropoutRead() below (PLAN R-179).
 *
 * Banding (flat steps across a gradient sky) is not here yet: a read that
 * tells banding from a hard-edged graphic needs its own made pictures
 * (PLAN R-40, open).
 */

import { spawn } from 'node:child_process';
import { toWork } from './watchimage.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The read's bars, adjustable through the config's `weights.quality`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): the 8-bit levels
 * that count as blown and crushed, and where the blur's word turns from sharp
 * to a little soft to soft. The working width and the flattest-80% share of
 * the noise estimate are how the measures are taken, so they stay constants.
 */
export const qualityWeights = defineWeights('quality', { clipHigh: 250, clipLow: 5, blurSharp: 0.4, blurSoft: 0.55, flickerFault: 15, darkMean: 35, blowMean: 235, contrastTail: 0.01, darkShare: 0.25, blowShare: 0.25, lineLevel: 6, tapeLines: 300, tapeAcross: 2.5, tapeCells: 0.3 },
  'picture quality: clipped levels and the blur words (watchquality.mjs)');

/** The working width the stills are read at. */
export const QUALITY_WIDTH = 1280;

const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

/** Crete's re-blur ratio of a luminance plane (0 to 1 floats), the larger of the two directions. */
export function blurRatio(L, w, h) {
  if (w < 12 || h < 12) return null;
  const r = 4;
  const dir = horizontal => {
    let sF = 0, sV = 0;
    const n = horizontal ? w : h, m = horizontal ? h : w;
    const at = horizontal ? (i, j) => L[j * w + i] : (i, j) => L[i * w + j];
    const B = new Float32Array(n);
    for (let j = 0; j < m; j++) {
      // A 9-pixel box along the line, edges clamped.
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += at(Math.min(n - 1, Math.max(0, i + k)), j);
        B[i] = s / (2 * r + 1);
      }
      for (let i = 1; i < n; i++) {
        const dF = Math.abs(at(i, j) - at(i - 1, j)), dB = Math.abs(B[i] - B[i - 1]);
        sF += dF; sV += Math.max(0, dF - dB);
      }
    }
    return sF > 1e-9 ? (sF - sV) / sF : null;
  };
  const bx = dir(true), by = dir(false);
  if (bx == null && by == null) return null;
  return Math.max(bx ?? 0, by ?? 0);
}

/** Immerkaer's noise sigma of a luminance plane (0 to 1 floats), in 8-bit grey levels, over its flattest 80%. */
export function noiseSigma(L, w, h) {
  if (w < 8 || h < 8) return null;
  const resp = [], grad = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    const a = L[p - w - 1], b = L[p - w], c = L[p - w + 1], d = L[p - 1], e = L[p], f = L[p + 1], g = L[p + w - 1], hh = L[p + w], i = L[p + w + 1];
    resp.push(Math.abs(a - 2 * b + c - 2 * d + 4 * e - 2 * f + g - 2 * hh + i));
    const gx = (c + 2 * f + i) - (a + 2 * d + g), gy = (g + 2 * hh + i) - (a + 2 * b + c);
    grad.push(Math.abs(gx) + Math.abs(gy));
  }
  const sorted = Float64Array.from(grad).sort();
  const bar = sorted[Math.floor(0.8 * (sorted.length - 1))];
  let s = 0, n = 0;
  for (let k = 0; k < resp.length; k++) if (grad[k] <= bar) { s += resp[k]; n++; }
  // E|N * M| = sqrt(2/pi) * sigma * sqrt(36): the mask's weights squared sum to 36.
  return n ? (s / n) * Math.sqrt(Math.PI / 2) / 6 * 255 : null;
}

/** The measures of one still (a working image from toWork). */
export function qualityFrame(img) {
  const { L, w, h } = img, { clipHigh, clipLow } = qualityWeights();
  let hi = 0, lo = 0;
  for (let p = 0; p < L.length; p++) { const v = L[p] * 255; if (v >= clipHigh) hi++; else if (v <= clipLow) lo++; }
  return { blur: blurRatio(L, w, h), noise: noiseSigma(L, w, h), clipHigh: hi / L.length, clipLow: lo / L.length };
}

/**
 * Flicker from the per-sample mean luminance (0 to 1), in 8-bit levels: the
 * RMS second difference over runs with no cut, fade or title (`skip[k]`
 * true leaves sample k out of every difference that touches it).
 */
export function flicker(lum, skip = null) {
  const d2 = [];
  for (let k = 1; k + 1 < lum.length; k++) {
    if (skip && (skip[k - 1] || skip[k] || skip[k + 1])) continue;
    if (![lum[k - 1], lum[k], lum[k + 1]].every(Number.isFinite)) continue;
    d2.push((lum[k + 1] - 2 * lum[k] + lum[k - 1]) * 255);
  }
  return d2.length >= 4 ? Math.sqrt(d2.reduce((s, v) => s + v * v, 0) / d2.length) : null;
}

/**
 * The read over a clip: `stills` as [{ px, W, H }] (RGB24) and `lum` the
 * mean luminance a sample. Returns medians and the 10th and 90th
 * percentiles over the stills, the flicker and how many stills were read.
 */
export function qualityRead(stills, { lum = null, skip = null } = {}) {
  const fr = (stills ?? []).map(s => qualityFrame(toWork(s.px, s.W, s.H, QUALITY_WIDTH)));
  const band = k => {
    const v = fr.map(f => f[k]).filter(Number.isFinite).sort((a, b) => a - b);
    return v.length ? { med: median(v), p10: v[Math.floor(0.1 * (v.length - 1))], p90: v[Math.ceil(0.9 * (v.length - 1))] } : null;
  };
  return {
    stills: fr.length,
    blur: band('blur'), noise: band('noise'), clipHigh: band('clipHigh'), clipLow: band('clipLow'),
    flicker: lum ? flicker(lum, skip) : null,
  };
}

const f2 = x => (x == null ? '–' : x.toFixed(2));
const f1 = x => (x == null ? '–' : x.toFixed(1));
const pc = x => (x == null ? '–' : `${(100 * x).toFixed(1)}%`);

/** Lines for summary.md, with the footage check's compression figures beside them. */
export function qualityLines(q, footage = null) {
  if (!q || !q.stills) return [];
  const { blurSharp, blurSoft } = qualityWeights();
  const blurWord = b => (b == null ? '' : b < blurSharp ? ' (sharp)' : b < blurSoft ? ' (a little soft)' : ' (soft)');
  return [
    '## Picture quality',
    '',
    `- **blur** ${f2(q.blur?.med)}${blurWord(q.blur?.med)} on the re-blur ratio (about 0.3 sharp, over 0.6 soft); 10th to 90th percentile ${f2(q.blur?.p10)} to ${f2(q.blur?.p90)} over ${q.stills} stills`,
    `- **noise** ${f1(q.noise?.med)} grey levels (sigma, in the flattest 80% of each still)`,
    `- **clipped** ${pc(q.clipHigh?.med)} blown, ${pc(q.clipLow?.med)} crushed`,
    `- **flicker** ${f1(q.flicker)} grey levels (RMS of the mean's second difference, cuts and fades left out)`,
    ...(q.tapeLines ? [`- **thin lines** ${q.tapeLines.perMpx} a megapixel across and ${q.tapeLines.down} down, there for one frame and gone (a tape's dropouts lie across, ${qualityWeights().tapeLines} or more)`] : []),
    ...(footage ? [`- **compression** blockiness ${f2(footage.blockiness)} on the 8 px grid (1 clean, over 1.25 blocky), spectral cutoff ${f2(footage.cutoff)}${footage.bpp != null ? `, ${footage.bpp.toFixed(3)} bits a pixel` : ''}`] : []),
  ];
}

/**
 * The thin lines of one frame that are in neither frame beside it: `a`, `b`
 * and `c` three frames running, 8-bit grey, w by h; the lines counted are `b`'s.
 * A pixel counts when it stands over `level` grey levels above (or under) the
 * same pixel before and after, those two agreeing, and the pixels two rows up
 * and down; a line is 5 to 40 such pixels in a row, all one way. With
 * `across: false` the same is counted down the columns.
 *
 * Why this and not the lines in one still. A dropout is a gap in the tape's
 * signal: part of one scan line, for one field. A still cannot tell it from
 * a blind, a caption's strokes or a roof's edge: counted in stills, the tape
 * clip (YouTube-UGC TelevisionClip_720P-3f4c, dashes in every frame) had 2,715
 * lines a megapixel and clean clips up to 11,314. Restorers of old film find
 * dirt by asking what is in one frame and in neither neighbour, and so does
 * this: 648 for the tape clip, 165 or less for 113 of 114 clean ones. The upper
 * bound on the length is for a blind or a roller door that moves by half its
 * pitch a frame: it too is there and gone, in lines as long as the door.
 */
export function thinLines(a, b, c, w, h, { level = 6, across = true } = {}) {
  const n1 = across ? h : w, n2 = across ? w : h, step = across ? 1 : w, side = across ? w : 1;
  const cells = new Uint32Array(144);
  let n = 0;
  for (let i = 2; i < n1 - 2; i++) {
    let run = 0, way = 0;
    for (let j = 0; j <= n2; j++) {
      let s = 0;
      if (j < n2) {
        const p = i * side + j * step, v = b[p], x = a[p], y = c[p];
        if (Math.abs(x - y) <= level) {
          const u = b[p - 2 * side], d = b[p + 2 * side];
          if (v - Math.max(x, y, u, d) > level) s = 1;
          else if (Math.min(x, y, u, d) - v > level) s = -1;
        }
      }
      if (s && s === way) { run++; continue; }
      if (way && run >= 5 && run <= 40) {
        n++;
        const X = across ? j - 1 : i, Y = across ? i : j - 1;
        cells[Math.min(8, Math.floor((Y * 9) / h)) * 16 + Math.min(15, Math.floor((X * 16) / w))]++;
      }
      run = s ? 1 : 0; way = s;
    }
  }
  return { perMpx: (n / (w * h)) * 1e6, cells: cells.reduce((t, v) => t + (v > 0), 0) / 144 };
}

/**
 * Tape lines over a clip: thinLines() on frames running at five places, the
 * median of each number. Returns { perMpx, down, cells, seen, places } (lines a
 * megapixel of frame across, the same down the columns, the share of a 16 by 9
 * grid of cells with one, and whether that is a fault), or null when under
 * three places could be read.
 *
 * What makes it a fault (`quality.tapeLines`, `tapeAcross`, `tapeCells`): at
 * least 300 lines a megapixel, 2.5 times as many across as down (sensor
 * noise, rain, glitter and fast motion have no such lean), in 0.3 of the
 * frame's cells or more (a flickering sign is in one). Read on 117 clips, three
 * pass: the tape clip (648 across, 40 down, 0.67 of the cells) and two nobody had
 * marked, both of them right when looked at: a hockey game with a comb of
 * thin tilted lines over the whole ice (955, 126, 0.50) and a game that draws
 * a bad tape's static over its menu (1,419, 0, 0.84). Of the
 * other 114 (39 of them fetched after the bars were set) one fast game has
 * 525 across but 1,428 down, and the rest 165 at most.
 *
 * Frames that repeat the one before are dropped first: 24 frames a second
 * stored as 30, or 25 as 50, have no frame that differs from both neighbours.
 * A failure costs this number and never the watch.
 */
export async function dropoutRead({ ff, file, from = 0, span, pre = '', width = QUALITY_WIDTH }) {
  const { lineLevel: level, tapeLines, tapeAcross, tapeCells } = qualityWeights();
  const frames = at => new Promise(resolve => {
    // PGM pictures down a pipe: each carries its own size.
    const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-ss', at.toFixed(3), '-i', file, '-an', '-vf', `${pre}scale='trunc(min(${width},iw)/2)*2':-2:flags=area,format=gray`, '-frames:v', '6', '-fps_mode', 'passthrough', '-f', 'image2pipe', '-c:v', 'pgm', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const got = [];
    p.stdout.on('data', d => got.push(d));
    p.on('error', () => resolve([]));
    p.on('close', () => {
      const all = Buffer.concat(got), out = [];
      for (let o = 0; o < all.length;) {
        const m = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(all.toString('latin1', o, o + 40));
        if (!m) break;
        const w = +m[1], h = +m[2], s = o + m[0].length;
        if (+m[3] !== 255 || s + w * h > all.length) break;
        out.push({ L: all.subarray(s, s + w * h), w, h });
        o = s + w * h;
      }
      resolve(out);
    });
  });
  const reads = [];
  for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const fr = (await frames(from + u * span)).filter((f, i, all) => {
      if (!i) return true;
      let s = 0;
      for (let p = 0; p < f.L.length; p++) s += Math.abs(f.L[p] - all[i - 1].L[p]);
      return s / f.L.length > 0.1;
    });
    if (fr.length < 3) { if (fr.length) reads.push({ perMpx: 0, down: 0, cells: 0 }); continue; }
    const [{ L: a, w, h }, { L: b }, { L: c }] = fr;
    reads.push({ ...thinLines(a, b, c, w, h, { level }), down: thinLines(a, b, c, w, h, { level, across: false }).perMpx });
  }
  if (reads.length < 3) return null;
  const mid = k => { const v = reads.map(r => r[k]).sort((x, y) => x - y); return v[v.length >> 1]; };
  const perMpx = Math.round(mid('perMpx')), down = Math.round(mid('down')), cells = Math.round(mid('cells') * 100) / 100;
  return { perMpx, down, cells, seen: perMpx >= tapeLines && perMpx >= tapeAcross * down && cells >= tapeCells, places: reads.length };
}

/**
 * Picture comfort on a big screen (item 3 of a user's v0.4.0 brief,
 * 2026-12-06). clipHigh and clipLow above count pixels pinned at the ends of
 * the range; a scene can be too dark to follow on a living-room television
 * with nothing at 0, and flat and grey with nothing near either end. Three
 * numbers over every sample the run takes (not only the quality stills, so a
 * dark minute between two stills is not missed):
 *
 *   darkCrushShare        the share of samples whose mean luminance is under
 *                         darkMean of 255 (35, about where a night scene
 *                         graded for a dark cinema turns to mud on a lit
 *                         living-room set)
 *   highlightBlowoutShare the share whose mean is over blowMean (235): the
 *                         whole picture near white, a flash or a washed-out
 *                         sky shot
 *   contrastRangeMed      the median over samples of each frame's spread of
 *                         luminance, in 8-bit levels: the brightest less the
 *                         darkest, each taken contrastTail (1%) in from its
 *                         end. Not the bare minimum and maximum (signalstats'
 *                         YMAX - YMIN): one hot pixel or a black letterbox
 *                         line reads full range on every frame of a flat,
 *                         foggy picture, and the measure would say nothing.
 *
 * `lum` the samples' mean luminance (0 to 1, watch.mjs's rows), `spread`
 * each sample's lumaSpread (8-bit levels). Checked on made frames in
 * watchqualitytest.mjs (k).
 */
export function comfortRead(lum, spread, w = qualityWeights()) {
  const L = (lum ?? []).filter(Number.isFinite);
  if (!L.length) return { darkCrushShare: null, highlightBlowoutShare: null, contrastRangeMed: null };
  const r3 = x => Math.round(x * 1000) / 1000;
  const c = median(spread ?? []);
  return {
    darkCrushShare: r3(L.filter(v => v * 255 < w.darkMean).length / L.length),
    highlightBlowoutShare: r3(L.filter(v => v * 255 > w.blowMean).length / L.length),
    contrastRangeMed: c == null ? null : Math.round(c * 10) / 10,
  };
}

/**
 * comfortRead as a line under Picture quality (R-212), or none. The shares
 * are always given; a quarter of the samples (darkShare, blowShare) is where
 * one is named, because a fade, a title on black or a flash takes a few
 * percent of nearly any film and says nothing about watching it. Near white
 * can be a page or a white studio as well as a blown exposure, so the words
 * say what is there, not that it is wrong. `darkGround`: a liquid show is dye
 * on black, dark on purpose, and gets the number alone.
 */
export function comfortLine(c, { darkGround = false } = {}, w = qualityWeights()) {
  if (c?.darkCrushShare == null) return [];
  const dark = !darkGround && c.darkCrushShare >= w.darkShare, white = c.highlightBlowoutShare >= w.blowShare;
  return [`- **comfort** ${pc(c.darkCrushShare)} of samples very dark overall (mean under ${w.darkMean} of 255), ${pc(c.highlightBlowoutShare)} near white (over ${w.blowMean}); contrast range ${c.contrastRangeMed ?? '–'} levels${dark ? '; much of it is hard to follow on a screen in a lit room' : ''}${white ? '; much of it is a near-white screen (a page or a white set, or blown), bright in a dark room' : ''}`];
}

/**
 * One frame's spread of luminance for comfortRead: `Y` the plane (0 to 1),
 * the level `tail` in from the top less the level `tail` in from the bottom,
 * in 8-bit levels, from a 256-bin count (one pass, no sort).
 */
export function lumaSpread(Y, tail = qualityWeights().contrastTail) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < Y.length; i++) hist[Math.max(0, Math.min(255, Math.round(Y[i] * 255)))]++;
  const k = Math.floor(tail * Y.length);
  let lo = 0, hi = 255;
  for (let a = 0; lo < 255 && (a += hist[lo]) <= k; lo++);
  for (let a = 0; hi > 0 && (a += hist[hi]) <= k; hi--);
  return Math.max(0, hi - lo);
}
