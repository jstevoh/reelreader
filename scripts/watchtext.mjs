/**
 * On-screen text (PLAN R-64's first half, R-64): when words are on the
 * picture, how long each piece stays up, where it sits, how much of the frame
 * it covers, whether it is a run of burned-in captions, a title, a lower third
 * or a corner mark, and, when a reader is on the machine, the words.
 *
 * Who asked: most short video is watched with the sound off, so the captions
 * and the titles carry what the sound would have, and a hook read (what is on
 * screen in the first three seconds) cannot be made without knowing whether a
 * line of text is there. Before this nothing in reelreader could see text at
 * all: the structure read finds a sharp subject, and a caption bar is one, but
 * says nothing of it being words; the critique could only quote a sidecar
 * .srt, which a burned-in caption does not have.
 *
 * Two layers, so that `npx reelreader` still installs nothing.
 *
 * 1. Finding the text, in plain JavaScript, always. Printed text is a run of
 *    short strokes, sharp in both directions, at two levels of grey (the
 *    letters and what is behind them), laid out along a line that is several
 *    times wider than it is tall, and it stands still on the picture while it
 *    is up. A frame is decoded in grey at 360 lines and cut into 6-pixel
 *    cells; a cell is "texty" when it holds enough strong steps across and
 *    enough down (TEXT.edge, TEXT.across, TEXT.down) and its darkest and
 *    lightest pixels are far apart (TEXT.contrast). Texty cells closed across
 *    small gaps (a space between words) and joined are a candidate line;
 *    a candidate is kept when it is short (under TEXT.maxH of the frame), wide
 *    for its height (TEXT.aspect) and mostly texty inside its box
 *    (TEXT.fill). Busy pictures (noise, foliage, a crowd) fill the frame with
 *    texty cells as well, and fail the height and the fill: their texty cells
 *    join into one blob the size of the frame. A candidate counts as text only
 *    when the same cells are there, at the same place, in the next sample too
 *    (TEXT.same, a quarter or half a second later): a moving picture's
 *    texture does not hold its pattern, burned-in words do. A pattern that
 *    changes while the box stays is a new piece (a caption replaced by the
 *    next). This is the classic edge-density text finder of the 2000s (Lienhart
 *    and Wernicke 2002, Lyu, Song and Cai 2005, both on broadcast video),
 *    with their temporal check; a learned detector (EAST, DBNet, CRAFT) finds
 *    curved and small scene text far better, and was not taken because the
 *    small ones are 25 to 90 MB of weights in operators this repository would
 *    have to write in JavaScript, as watchscale.mjs did for an 8-operator
 *    face detector, and the text a video maker puts on the picture is the
 *    straight, large, high-contrast kind this finds. Scene text (a shop sign,
 *    a T-shirt) is a gap, in PLAN.
 *
 * 2. Reading the words, only when a reader is already on the machine: Apple's
 *    Vision framework on a Mac (part of macOS; run through osascript's
 *    JavaScript bridge, nothing to install), else Tesseract (Apache-2.0) on
 *    PATH. Each piece is read once, from the sample where its box was widest,
 *    cut out with a margin and scaled three times up (Tesseract reads best at
 *    30 px a letter and a caption at 360 lines is 10 to 20), in both
 *    polarities (light letters on dark and dark on light; Tesseract wants the
 *    latter), keeping the reading with the higher confidence. A piece the
 *    reader finds no letter or digit in at TEXT.minConf is dropped as not
 *    text: the finder's false finds (a fence, a barcode of shadows) are the
 *    pieces a reader reads nothing from. Without a reader the finder's pieces
 *    stand, marked unread, and the summary says no words were read and why.
 *    REELREADER_OCR=tesseract|vision|off picks one.
 *
 * What it reports (design.json `text`, a summary line, and lines for the
 * report): the share of the watched time with text up, when text first
 * appears, the coverage (the share of the frame under text boxes, mean while
 * text is up and the most), the pieces with their times, box, place and kind,
 * whether there are burned-in captions (three or more pieces one after another
 * in one band at the top or bottom, centred) and the share of the time they
 * are up, and the words. `opening` says whether text is up in the first three
 * seconds and when, for the hook read.
 *
 * Calibrated on made clips (watchtexttest.mjs): drawtext lines on a still
 * colour, on a moving gradient, on moving noise and on a moving fractal read
 * back with their times to within one sample; the same backgrounds with no
 * text read none.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { savePng } from './watchimage.mjs';
import { whichBin } from './watchtools.mjs';
import { anyOf } from './watchffmpeg.mjs';
import { defineWeights } from './watchweights.mjs';
import { late } from './watchhdr.mjs';

/**
 * How the frames are decoded and cut into cells: how the read is computed,
 * not where a bar sits, so these stay constants (scripts/watchweights.mjs,
 * "What is not here").
 */
const SIZES = Object.freeze({
  height: 360,      // lines every frame is decoded at
  cell: 6,          // pixels a side of a cell
  readHeight: 720,  // lines the frames a piece is read from are decoded at
  meanFrames: 8,    // moments averaged for a piece Tesseract read nothing in
});

/**
 * Every bar the read judges with, adjustable through the config's
 * `weights.text` (scripts/watchweights.mjs, docs/weights.md, PLAN R-150).
 */
export const textWeights = defineWeights('text', {
  edge: 56,         // a step of this much grey (0..255) over two pixels is a stroke's edge
  across: 4,        // edges across (a vertical stroke) a cell needs, of 36 pixels
  down: 2,          // edges down (a horizontal stroke or a round) a cell needs
  contrast: 100,    // darkest to lightest in a cell
  chroma: true,     // also measure edge steps and contrast in the largest RGB channel difference (catches low-luma-contrast coloured text, R-173)
  gap: 2,           // cells of gap closed along a line (a space between words)
  coarse: true,     // look again at half the size, for big letters (withCoarse)
  calm: true,       // on a non-busy frame, look again with lower bars on a calm ground and for outlined/3D lines (R-163, R-173)
  calmEdge: 30,     // edge step (0..255) for the calm-ground pass (muted text, soft white on dark wall, doubled 180-line strokes)
  calmContrast: 55, // cell contrast (0..255) for the calm-ground pass
  calmRatio: 3,     // a calm-pass line's median cell contrast must be at least this many times its surrounding ring's
  calmRingBusy: 0.08, // at most this share of the surrounding ring's cells may be active at the calm bar
  outlineMaxH: 0.26, // height ceiling for the outlined/tall line pass (a large corner clock on a 180-line source is ~0.22 of the frame)
  minRowPairs: 8,   // opposite-edge pairs along a row (75th percentile) a candidate line needs (drops bubble rings and fractal wisps)
  shortRowPairs: 4, // floor for short words of three or four letters when both polarities balance (shortPairBal)
  shortMaxW: 24,    // widest box (cells, 144 px at 360 lines) eligible for the short-word pair floor (drops wide bubble clusters)
  shortPairBal: 0.5, // weaker-to-stronger polarity pair count ratio a short-word box (under minRowPairs) needs; hollow bubble rings stay under 0.45
  uprunRows: 3,     // rows an upright edge has to run on down to count as part of a letter's stem...
  minUprun: 0.52,   // ...the share of a box's upright edge pixels in such runs a line needs...
  minGround: 0.4,   // ...unless this share of the box is one even ground, as behind words too small to have stems (drops strips of pixel noise along a fractal's edge)
  minStrokeInlier: 0.65, // share of opposite-edge stroke widths of the stronger polarity falling near the median width
  maxH: 0.2,        // a line's box is under this share of the frame's height...
  minH: 2,          // ...and at least this many cells tall...
  minW: 8,          // ...and this many wide (48 px at 360 lines: a word of three or four letters at caption size)
  aspect: 1.6,      // and this many times as wide as tall
  fill: 0.4,        // and this share of its box's cells texty
  run: 4,           // cells a run along a row needs (after closing gaps) to be part of a line
  busy: 0.25,       // a frame with more of its cells texty than this is read again at...
  hardEdge: 150,    // ...this step...
  hardContrast: 180, // ...and this contrast (see findLines)
  same: 0.9,        // signatures this alike (Pearson's r) are the same words (sameWords)
  sameCell: 0.7,    // ...or, where two boxes overlap by sameOverlap or more, cell signatures this alike (sameCells)
  sameInk: 0.7,     // ...or ink-trimmed resampled profiles this alike, so a growing title stays one piece (sameInk, R-194)
  sameOverlap: 0.5, // (intersection over union of the boxes)...
  sameCellW: 20,    // ...and both boxes at least this many cells wide (a line of words, not a speck of texture)
  minSeen: 2,       // samples a piece needs to count as text
  miss: 1,          // samples a piece may be missed and go on
  backdateSec: 4,   // seconds before a piece's first sighting to check its box in earlier frames for a fade-in (R-173)
  backdateCorr: 0.5, // signed-gradient correlation with the confirmed box needed to backdate a sample
  backdateMin: 0.06, // relative edge energy (projection onto the confirmed box) needed so a blank frame never backdates
  minConf: 20,      // a reader's confidence (0..100) for a word to count (the reading as a whole is then judged on its mean)
  minLine: 60,      // a reading's mean confidence for it to be words at all (readWords)
  maxRead: 40,      // pieces read at most (the longest first)
}, 'on-screen text: what is a line of text, when it is the same words, when a reading is words (watchtext.mjs)');

/** Every setting at its default, the package's API since 0.3.2: the sizes and the weights. */
export const TEXT = Object.freeze({ ...SIZES, ...textWeights.defaults });

let nowFor = null, nowVal = TEXT;
/** TEXT with the weights in force: TEXT itself when they are the defaults. */
export function textNow() {
  const w = textWeights();
  if (w === textWeights.defaults) return TEXT;
  if (w !== nowFor) { nowFor = w; nowVal = Object.freeze({ ...SIZES, ...w }); }
  return nowVal;
}

/**
 * TEXT with a run's own values over it (the owner, 2026-12-05: every weight
 * and threshold adjustable by whoever runs reelreader). `over` is a plain
 * object of TEXT's keys, from a config's weights section; an unknown key or a
 * value that is not a finite number is an error naming it, not a quiet
 * default, so a typo cannot pass for a tuned run. No `over` is TEXT itself.
 */
export function textOptions(over) {
  if (over == null) return textNow();
  if (typeof over !== 'object' || Array.isArray(over)) throw new Error('text weights: expected an object of numbers');
  for (const [k, v] of Object.entries(over)) {
    if (!(k in TEXT)) throw new Error(`text weights: no such setting "${k}" (one of ${Object.keys(TEXT).join(', ')})`);
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`text weights: ${k} is ${JSON.stringify(v)}, not a number`);
  }
  return Object.freeze({ ...textNow(), ...over });
}

/** Samples a second: four for a short clip, two for most, fewer past ten minutes, so a watch never decodes more than 1500 frames for this. */
export function textRate(span) {
  if (span <= 60) return 4;
  return Math.max(0.25, Math.min(2, 1500 / Math.max(span, 1)));
}

// ---------------------------------------------------------------- finding

/**
 * The text lines in one frame: [{ x, y, w, h } in cells, profile: the
 * signature sameWords compares] with the frame's cell grid { cw, ch }.
 * When `rgb` (RGB24, W*H*3) is supplied and `o.chroma` is true, edge steps
 * and cell contrast also look at the largest RGB channel difference, so
 * saturated low-luminance-contrast text (green on pale grey, R-173) reads
 * cleanly alongside luminance text.
 */
export function findLines(g, W, H, o = textNow(), rgb = null) {
  const C = o.cell, cw = Math.floor(W / C), ch = Math.floor(H / C);
  const useRgb = o.chroma && rgb && rgb.length >= W * H * 3 ? rgb : null;
  // Primary pass stays on luminance so colourful busy pictures (fractals,
  // saturated noise) do not inflate `busy` or merge their chroma swirls into
  // a luminance caption or title.
  let r = linesAt(g, W, H, C, cw, ch, o.edge, o.contrast, o, null, 1);
  // A busy picture (noise, foliage, a fractal) is texty almost everywhere at
  // the usual step, and a caption on it joins the texture. Captions on busy
  // ground are drawn with a hard outline or on a bar so they can be read,
  // and so they are found again at a step only such edges reach.
  const busy = r.busy > o.busy;
  if (busy) {
    r = linesAt(g, W, H, C, cw, ch, o.hardEdge, o.hardContrast, o, null, 1);
    return { lines: r.lines, cw, ch };
  }
  // A busy picture is not looked at again at half the size: its texture,
  // averaged, makes runs of texty cells there too (the zooming fractal of
  // watchtexttest (d) read "text" in every corner).
  let out = o.coarse ? withCoarse(r.lines, g, W, H, o, null) : r.lines;
  // On calm (non-busy) frames, also look for (a) tall outlined or 3D lines
  // whose middle rows carry only vertical edges and top/bottom rows only
  // horizontal edges, (b) chroma edges (saturated low-luma-contrast text like
  // green on pale grey), (c) lower-contrast lines on a calm ground normalised
  // against their surrounding ring, and (d) reach-2 edges for doubled
  // low-resolution sources (a 180-line corner clock, R-163).
  if (o.calm || useRgb) {
    out = withCalmAndOutlined(out, g, W, H, C, cw, ch, o, useRgb);
  }
  return { lines: out, cw, ch };
}

/**
 * Downsample a grey or RGB buffer by 2x (box filter).
 */
function halfGrey(g, W, H) {
  const w2 = W >> 1, h2 = H >> 1, s = new Uint8Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i = 2 * y * W + 2 * x;
    s[y * w2 + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1] + 2) >> 2;
  }
  return { buf: s, w: w2, h: h2 };
}

function halfRgb(rgb, W, H) {
  const w2 = W >> 1, h2 = H >> 1, s = new Uint8Array(w2 * h2 * 3);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i0 = (2 * y * W + 2 * x) * 3, i1 = i0 + 3, i2 = i0 + W * 3, i3 = i2 + 3, o = (y * w2 + x) * 3;
    s[o] = (rgb[i0] + rgb[i1] + rgb[i2] + rgb[i3] + 2) >> 2;
    s[o + 1] = (rgb[i0 + 1] + rgb[i1 + 1] + rgb[i2 + 1] + rgb[i3 + 1] + 2) >> 2;
    s[o + 2] = (rgb[i0 + 2] + rgb[i1 + 2] + rgb[i2 + 2] + rgb[i3 + 2] + 2) >> 2;
  }
  return s;
}

/**
 * Lines found again at half the size, for big letters.
 * Why (main's Mac CI, 2026-12-06). The texty test asks each cell for several
 * strong edges across and down; a line of big bold letters (a title six cells
 * tall, the made "HELLO WORLD" of watchtexttest (j) growing to 130%) has
 * whole cells inside one thick stroke or one counter, so its cells pass only
 * here and there: "WORLD" was found and "HELLO" not, the box jumped from
 * word to word, and in some samples neither word made a run long enough.
 * The title read "up 58%" of its 67% on Linux and 50% on the Mac, whose
 * ffmpeg scales it slightly differently. At half the size the same letters
 * are three cells tall, the size the cell test was made for, and the line
 * is found whole in every sample. A line found at half size is kept only
 * where it holds every full-size line it touches, touches at least one, and
 * is wider than they are together (the whole title for its second word); a
 * caption found at full size keeps its own, finer box. Alone, the half-size
 * look also found bare branches against the sky as a line across the top of
 * a bike ride (Sports_720P-00a1, YouTube-UGC); asking for a piece of the line
 * at full size too keeps it out.
 * Captions two or three cells tall are a cell or less at half size and are
 * not found there at all, so they are untouched.
 */
function withCoarse(lines, g, W, H, o, rgb = null) {
  const { buf: s, w: w2, h: h2 } = halfGrey(g, W, H), C = o.cell;
  const srgb = rgb ? halfRgb(rgb, W, H) : null;
  const cw2 = Math.floor(w2 / C), ch2 = Math.floor(h2 / C);
  const r = linesAt(s, w2, h2, C, cw2, ch2, o.edge, o.contrast, o, srgb, 1);
  if (r.busy > o.busy) return lines;
  const out = lines.slice();
  for (const c of r.lines) {
    // Only lines three or more cells tall at half size, letters six or more
    // at full size: shorter ones the full-size look reads well, and a
    // fractal's texture at half size makes runs two cells tall (watchtexttest
    // (e)); the made title is four.
    if (c.h < 3) continue;
    // Back to full-size cells; the profile's pixel columns each stand for two.
    const L = { x: 2 * c.x, y: 2 * c.y, w: 2 * c.w, h: 2 * c.h, profile: new Float32Array(2 * c.w * C) };
    for (let i = 0; i < L.profile.length; i++) L.profile[i] = c.profile[i >> 1];
    const touch = out.filter(f => f.x < L.x + L.w && L.x < f.x + f.w && f.y < L.y + L.h && L.y < f.y + f.h);
    const inside = f => f.x >= L.x - 1 && f.x + f.w <= L.x + L.w + 1 && f.y >= L.y - 1 && f.y + f.h <= L.y + L.h + 1;
    if (!touch.length) continue;
    if (touch.every(inside) && L.w > touch.reduce((a, f) => a + f.w, 0)) {
      for (const f of touch) out.splice(out.indexOf(f), 1);
      out.push(L);
    }
  }
  return out;
}

/**
 * Pick the single channel (luminance, R, G, or B) with the strongest total
 * edge energy inside a pixel box, so stroke-width and backdating checks see
 * coloured text (green on pale grey) just as crisply as white on black.
 */
function bestChannel(g, rgb, W, H, x0, y0, x1, y1, reach = 1) {
  if (!rgb) return g;
  const sx0 = Math.max(reach, x0), sx1 = Math.min(W - reach, x1);
  let best = -1, bestE = -1;
  // c = 0 -> R, 1 -> G, 2 -> B, -1 -> luminance
  let gE = 0;
  for (let y = y0; y < y1; y += 2) {
    const row = y * W;
    for (let x = sx0; x < sx1; x += 2) gE += Math.abs(g[row + x + reach] - g[row + x - reach]);
  }
  bestE = gE;
  for (let c = 0; c < 3; c++) {
    let e = 0;
    for (let y = y0; y < y1; y += 2) {
      const row = y * W;
      for (let x = sx0; x < sx1; x += 2) e += Math.abs(rgb[(row + x + reach) * 3 + c] - rgb[(row + x - reach) * 3 + c]);
    }
    if (e > bestE * 1.15) { bestE = e; best = c; }
  }
  if (best < 0) return g;
  // A view of the one channel, read through pixAt; nothing is copied.
  return { rgb, c: best, W, H };
}

const pixAt = (ch, i) => (ch.rgb ? ch.rgb[i * 3 + ch.c] : ch[i]);

/**
 * Opposite-edge pairs and stroke-width consistency inside a candidate box
 * (cells). Walks every row across the box on the strongest channel, pairs
 * rising and falling edge peaks up to maxSW pixels apart, and separates light
 * strokes (+ then -) from dark strokes (- then +). Letters keep one stroke
 * width along a row of several vertical strokes; hollow bubble rings and
 * fractal wisps produce few pairs per row and/or chaotic widths.
 */
export function strokeStats(g, W, H, box, { cell = TEXT.cell, edge = TEXT.edge, reach = 1, rgb = null, uprunRows = TEXT.uprunRows } = {}) {
  const x0 = Math.max(0, box.x * cell), y0 = Math.max(0, box.y * cell);
  const x1 = Math.min(W, (box.x + box.w) * cell), y1 = Math.min(H, (box.y + box.h) * cell);
  const bh = y1 - y0, maxSW = Math.min(28, Math.max(10, Math.round(bh * 0.45)));
  const ch = bestChannel(g, rgb, W, H, x0, y0, x1, y1, reach);
  const sx0 = Math.max(reach, x0), sx1 = Math.min(W - reach, x1);
  const pos = [], neg = [], rowPairs = [];
  // Every upright edge followed down the rows: `above` holds, per pixel
  // column of the row before, how many rows its edge has run (signed by the
  // step's direction), and an edge within one pixel of it, the same way
  // round, carries it on. `uprun` is the share of edge pixels in runs of at
  // least uprunRows rows (strokeOk says why).
  const span = Math.max(0, sx1 - sx0) + 2;
  let above = new Int16Array(span), here = new Int16Array(span), edges = 0, held = 0;
  const endRuns = () => {
    for (let i = 1; i < span - 1; i++) {
      const v = above[i];
      if (v && !(v * here[i] > 0 || v * here[i - 1] > 0 || v * here[i + 1] > 0) && Math.abs(v) >= uprunRows) held += Math.abs(v);
    }
  };
  for (let y = y0; y < y1; y++) {
    const row = y * W;
    let lp = -1, ls = 0, cnt = 0;
    here.fill(0);
    for (let x = sx0; x < sx1; x++) {
      const d = pixAt(ch, row + x + reach) - pixAt(ch, row + x - reach);
      if (Math.abs(d) < edge) continue;
      const xl = Math.max(0, x - 1 - reach), xr = Math.min(W - 1, x + 1 + reach);
      const dL = pixAt(ch, row + Math.min(W - 1, x - 1 + reach)) - pixAt(ch, row + xl);
      const dR = pixAt(ch, row + xr) - pixAt(ch, row + Math.max(0, x + 1 - reach));
      if (Math.abs(d) < Math.abs(dL) || Math.abs(d) < Math.abs(dR)) continue;
      const s = d > 0 ? 1 : -1, i = x - sx0 + 1;
      here[i] = s * (1 + Math.max(0, s * above[i], s * above[i - 1], s * above[i + 1]));
      edges++;
      if (lp >= 0 && s === -ls) {
        const w = x - lp;
        if (w >= 1 && w <= maxSW) { (ls > 0 ? pos : neg).push(w); cnt++; }
        lp = -1; ls = 0;
      } else { lp = x; ls = s; }
    }
    rowPairs.push(cnt);
    endRuns();
    [above, here] = [here, above];
  }
  here.fill(0);
  endRuns();
  const summ = arr => {
    if (!arr.length) return { n: 0, median: 0, inlier: 0 };
    const s = arr.slice().sort((a, b) => a - b), med = s[s.length >> 1];
    const inlier = s.filter(v => v >= med * 0.5 && v <= Math.max(med * 1.6, med + 2)).length / s.length;
    return { n: arr.length, median: med, inlier };
  };
  const ps = summ(pos), ns = summ(neg);
  const rs = rowPairs.slice().sort((a, b) => a - b);
  const p75RowPairs = rs.length ? rs[Math.floor(rs.length * 0.75)] : 0;
  const medRowPairs = rs.length ? rs[rs.length >> 1] : 0;
  const bestInlier = Math.max(ps.n >= 4 ? ps.inlier : 0, ns.n >= 4 ? ns.inlier : 0);
  return { p75RowPairs, medRowPairs, bestInlier, pos: ps, neg: ns, total: pos.length + neg.length, uprun: edges ? Math.min(1, held / edges) : 0 };
}

/**
 * The largest share of a box (cells) lying within eight levels of one grey:
 * the ground words are set on, when there is one.
 */
export function evenGround(g, W, box, cell = TEXT.cell) {
  const hist = new Uint32Array(256), x1 = (box.x + box.w) * cell, y1 = (box.y + box.h) * cell;
  for (let y = box.y * cell; y < y1; y++) for (let x = box.x * cell; x < x1; x++) hist[g[y * W + x]]++;
  let sum = 0, most = 0;
  for (let v = 0; v < 256 + 8; v++) {
    if (v < 256) sum += hist[v];
    if (v > 16) sum -= hist[v - 17];
    if (sum > most) most = sum;
  }
  return most / (box.w * box.h * cell * cell);
}

/**
 * Whether a candidate box passes the opposite-edge pair and stroke-width
 * consistency checks. Long lines need `o.minRowPairs` pairs per row (75th
 * percentile). A short, strong-contrast word of three or four letters ("YES",
 * "CAT", at least 4 cells tall and at most `o.shortMaxW` wide, reach 1) has
 * fewer vertical strokes than that, yet keeps balanced stroke and counter-space
 * pairs of both polarities; hollow bubble rings stay mostly one polarity
 * (measured: 0 of 302 bubble boxes across 10 random seeds reach 0.5, against
 * 0.61 to 0.99 for plain "YES"/"CAT" at 28 to 56 px tall and 0.66 to 0.93 for
 * outlined ones), and fractal cusps fail the height and contrast bar.
 *
 * And its upright edges have to run on down, or the box has to be mostly one
 * even ground (PLAN R-418). Pixel noise strung along a curve, the edge of a
 * zooming fractal, makes as many pairs a row as a short caption does, nearly
 * all one or two pixels wide, and held its place for two samples in 18 of 46
 * made fractals that differ from watchtexttest (e)'s only in the last figures
 * of where they zoom or in how they were encoded. That test's own clip was
 * clean by luck, and on a Mac with a newer ffmpeg it read "text" at 3.25 s.
 * What noise has not got is a stem: each row's edges have nothing to do with
 * the row's above. The share of upright edge pixels in runs of three rows or
 * more is 0.16 to 0.54 (median 0.34) in 735 such specks, and 0.58 or more in
 * every made line of words, at 45% of their size and compressed hard too.
 * Stems alone lost real words: a phone's screen filmed upright
 * (VerticalVideo_720P-0f61, YouTube-UGC) has letters about five pixels tall at
 * 360 lines, half of its lines score 0.3 to 0.53, and ten of its pieces went. But small print is
 * set on a plain ground, 0.37 to 0.81 of the box within a few levels of one
 * grey, and the specks have none (median 0.21, nine in ten under 0.35). So a
 * line is dropped only when it has neither.
 */
function strokeOk(g, W, H, box, o, edge, reach, rgb) {
  const st = strokeStats(g, W, H, box, { cell: o.cell, edge, reach, rgb, uprunRows: o.uprunRows });
  if (st.bestInlier < o.minStrokeInlier) return false;
  if (st.uprun < o.minUprun && evenGround(g, W, box, o.cell) < o.minGround) return false;
  if (st.p75RowPairs >= o.minRowPairs) return true;
  if (reach !== 1 || edge < o.edge || box.h < 4 || box.w > o.shortMaxW || st.p75RowPairs < o.shortRowPairs) return false;
  const bal = Math.min(st.pos.n, st.neg.n) / Math.max(1, st.pos.n, st.neg.n);
  return bal >= o.shortPairBal;
}

/**
 * Calmness of a box's surrounding ring (cells) relative to the box itself.
 * Used to normalise local contrast on calm-ground and outlined-line passes so
 * lower absolute bars apply only when the ground around the words is truly
 * quiet (a pale grey card, a dark wall, smooth smoke) and never on foliage,
 * foam, noise or a fractal.
 */
function ringCalm(box, contrastGrid, activeGrid, cw, ch, o) {
  const x0 = box.x, y0 = box.y, x1 = box.x + box.w - 1, y1 = box.y + box.h - 1;
  // Median contrast inside the box (from active cells so hollow interiors of
  // big letters do not pull it down).
  const inside = [], ring = [];
  let ringActive = 0;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const p = cy * cw + cx;
    if (activeGrid[p]) inside.push(contrastGrid[p]);
  }
  const pad = 3, gap = 1;
  for (let cy = Math.max(0, y0 - pad); cy <= Math.min(ch - 1, y1 + pad); cy++) {
    for (let cx = Math.max(0, x0 - pad); cx <= Math.min(cw - 1, x1 + pad); cx++) {
      // Exclude the box itself and a 1-cell margin around it (outer stroke fringes).
      if (cx >= x0 - gap && cx <= x1 + gap && cy >= y0 - gap && cy <= y1 + gap) continue;
      const p = cy * cw + cx;
      ring.push(contrastGrid[p]);
      if (activeGrid[p]) ringActive++;
    }
  }
  if (!inside.length || !ring.length) return { ok: false, ratio: 0, ringBusy: 1 };
  inside.sort((a, b) => a - b); ring.sort((a, b) => a - b);
  const medIn = inside[inside.length >> 1];
  const medRing = Math.max(1, ring[ring.length >> 1]);
  const ringBusy = ringActive / ring.length;
  return { ok: ringBusy <= o.calmRingBusy && medIn >= o.calmRatio * medRing, ratio: medIn / medRing, ringBusy, medIn, medRing };
}

/**
 * Compute cell edge counts and contrast for luminance only, without allocating
 * a full-frame pixel edge map (profiles are computed directly over surviving
 * candidate boxes via `boxProfileFrom`).
 */
function lumaGrid(g, W, H, C, cw, ch, edge, contrast, o) {
  const nCells = cw * ch;
  const texty = new Uint8Array(nCells);
  const across = o.across, down = o.down;
  let active = 0;
  for (let cy = 0; cy < ch; cy++) {
    const yStart = cy * C, yEnd = yStart + C, rowOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const xStart = cx * C, xEnd = xStart + C;
      let ylo = 255, yhi = 0;
      for (let y = yStart; y < yEnd; y++) {
        const row = y * W;
        for (let x = xStart; x < xEnd; x++) {
          const v = g[row + x];
          if (v < ylo) ylo = v;
          if (v > yhi) yhi = v;
        }
      }
      if (yhi - ylo < contrast) continue;
      let nx = 0, ny = 0;
      for (let y = yStart; y < yEnd; y++) {
        const row = y * W;
        const up = (y > 0 ? y - 1 : 0) * W;
        const dn = (y + 1 < H ? y + 1 : H - 1) * W;
        for (let x = xStart; x < xEnd; x++) {
          const xl = x > 0 ? x - 1 : 0, xr = x + 1 < W ? x + 1 : W - 1;
          let dx = g[row + xl] - g[row + xr]; if (dx < 0) dx = -dx;
          if (dx >= edge) nx++;
          let dy = g[up + x] - g[dn + x]; if (dy < 0) dy = -dy;
          if (dy >= edge) ny++;
        }
      }
      if (nx >= across && ny >= down) {
        texty[rowOff + cx] = 1;
        active++;
      }
    }
  }
  return { texty, active, busy: active / nCells };
}

/**
 * Compute reach-1 cell grids for the standard bar (when `rgb` is supplied) and
 * the calm-ground bar (when `o.calm` is true) in a single pass over the frame,
 * returning cell contrast `cellC` so reach-2 can skip flat cells immediately.
 */
function calmChromaGrids(g, W, H, C, cw, ch, o, rgb) {
  const nCells = cw * ch;
  const edge = o.edge, contrast = o.contrast, cEdge = o.calmEdge, cContrast = o.calmContrast;
  const minContrast = o.calm ? Math.min(contrast, cContrast) : contrast;
  const across = o.across, down = o.down;
  const cellC = new Uint8Array(nCells);
  const hx1 = new Uint8Array(nCells), hy1 = new Uint8Array(nCells), texty1 = new Uint8Array(nCells), either1 = new Uint8Array(nCells);
  const hxC = o.calm ? new Uint8Array(nCells) : null;
  const hyC = o.calm ? new Uint8Array(nCells) : null;
  const textyC = o.calm ? new Uint8Array(nCells) : null;
  const eitherC = o.calm ? new Uint8Array(nCells) : null;
  let act1 = 0, actC = 0;
  for (let cy = 0; cy < ch; cy++) {
    const yStart = cy * C, yEnd = yStart + C, rowOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const xStart = cx * C, xEnd = xStart + C;
      let ylo = 255, yhi = 0, rlo = 255, rhi = 0, glo = 255, ghi = 0, blo = 255, bhi = 0;
      if (rgb) {
        for (let y = yStart; y < yEnd; y++) {
          const row = y * W;
          for (let x = xStart; x < xEnd; x++) {
            const i = row + x, v = g[i], p = i * 3;
            if (v < ylo) ylo = v; if (v > yhi) yhi = v;
            const rv = rgb[p], gv = rgb[p + 1], bv = rgb[p + 2];
            if (rv < rlo) rlo = rv; if (rv > rhi) rhi = rv;
            if (gv < glo) glo = gv; if (gv > ghi) ghi = gv;
            if (bv < blo) blo = bv; if (bv > bhi) bhi = bv;
          }
        }
      } else {
        for (let y = yStart; y < yEnd; y++) {
          const row = y * W;
          for (let x = xStart; x < xEnd; x++) {
            const v = g[row + x];
            if (v < ylo) ylo = v; if (v > yhi) yhi = v;
          }
        }
      }
      let c = yhi - ylo;
      if (rgb) {
        const rc = rhi - rlo, gc = ghi - glo, bc = bhi - blo;
        if (rc > c) c = rc; if (gc > c) c = gc; if (bc > c) c = bc;
      }
      const p = rowOff + cx;
      cellC[p] = c;
      if (c < minContrast) continue;
      let nx1 = 0, ny1 = 0, nxC = 0, nyC = 0;
      for (let y = yStart; y < yEnd; y++) {
        const row = y * W;
        const up = (y > 0 ? y - 1 : 0) * W;
        const dn = (y + 1 < H ? y + 1 : H - 1) * W;
        for (let x = xStart; x < xEnd; x++) {
          const xl = x > 0 ? x - 1 : 0, xr = x + 1 < W ? x + 1 : W - 1;
          let dx = g[row + xl] - g[row + xr]; if (dx < 0) dx = -dx;
          let dy = g[up + x] - g[dn + x]; if (dy < 0) dy = -dy;
          if (rgb && (dx < edge || dy < edge)) {
            if (dx < edge) {
              const pl = (row + xl) * 3, pr = (row + xr) * 3;
              let d = rgb[pl] - rgb[pr]; if (d < 0) d = -d; if (d > dx) dx = d;
              d = rgb[pl + 1] - rgb[pr + 1]; if (d < 0) d = -d; if (d > dx) dx = d;
              d = rgb[pl + 2] - rgb[pr + 2]; if (d < 0) d = -d; if (d > dx) dx = d;
            }
            if (dy < edge) {
              const pu = (up + x) * 3, pd = (dn + x) * 3;
              let d = rgb[pu] - rgb[pd]; if (d < 0) d = -d; if (d > dy) dy = d;
              d = rgb[pu + 1] - rgb[pd + 1]; if (d < 0) d = -d; if (d > dy) dy = d;
              d = rgb[pu + 2] - rgb[pd + 2]; if (d < 0) d = -d; if (d > dy) dy = d;
            }
          }
          if (dx >= cEdge) { nxC++; if (dx >= edge) nx1++; }
          if (dy >= cEdge) { nyC++; if (dy >= edge) ny1++; }
        }
      }
      if (c >= contrast) {
        const h1 = nx1 >= across, v1 = ny1 >= down;
        if (h1) hx1[p] = 1;
        if (v1) hy1[p] = 1;
        if (h1 || v1) either1[p] = 1;
        if (h1 && v1) { texty1[p] = 1; act1++; }
      }
      if (o.calm && c >= cContrast) {
        const hC = nxC >= across, vC = nyC >= down;
        if (hC) hxC[p] = 1;
        if (vC) hyC[p] = 1;
        if (hC || vC) eitherC[p] = 1;
        if (hC && vC) { textyC[p] = 1; actC++; }
      }
    }
  }
  return {
    cellC,
    g1: { hx: hx1, hy: hy1, texty: texty1, either: either1, cellC, active: act1, busy: act1 / nCells },
    gc1: o.calm ? { hx: hxC, hy: hyC, texty: textyC, either: eitherC, cellC, active: actC, busy: actC / nCells } : null,
  };
}

/**
 * Reach-2 calm grid reusing `cellC` from reach-1 so flat cells (below
 * `o.calmContrast`) are skipped with a single byte check.
 */
function calmGridReach2(g, W, H, C, cw, ch, o, rgb, cellC) {
  const nCells = cw * ch, cEdge = o.calmEdge, cContrast = o.calmContrast;
  const across = o.across, down = o.down;
  const hx = new Uint8Array(nCells), hy = new Uint8Array(nCells), texty = new Uint8Array(nCells), either = new Uint8Array(nCells);
  let active = 0;
  for (let cy = 0; cy < ch; cy++) {
    const yStart = cy * C, yEnd = yStart + C, rowOff = cy * cw;
    for (let cx = 0; cx < cw; cx++) {
      const p = rowOff + cx;
      if (cellC[p] < cContrast) continue;
      const xStart = cx * C, xEnd = xStart + C;
      let nx = 0, ny = 0;
      for (let y = yStart; y < yEnd; y++) {
        const row = y * W;
        const up = (y >= 2 ? y - 2 : 0) * W;
        const dn = (y + 2 < H ? y + 2 : H - 1) * W;
        for (let x = xStart; x < xEnd; x++) {
          const xl = x >= 2 ? x - 2 : 0, xr = x + 2 < W ? x + 2 : W - 1;
          let dx = g[row + xl] - g[row + xr]; if (dx < 0) dx = -dx;
          let dy = g[up + x] - g[dn + x]; if (dy < 0) dy = -dy;
          if (rgb) {
            const pl = (row + xl) * 3, pr = (row + xr) * 3;
            let d = rgb[pl] - rgb[pr]; if (d < 0) d = -d; if (d > dx) dx = d;
            d = rgb[pl + 1] - rgb[pr + 1]; if (d < 0) d = -d; if (d > dx) dx = d;
            d = rgb[pl + 2] - rgb[pr + 2]; if (d < 0) d = -d; if (d > dx) dx = d;
            const pu = (up + x) * 3, pd = (dn + x) * 3;
            d = rgb[pu] - rgb[pd]; if (d < 0) d = -d; if (d > dy) dy = d;
            d = rgb[pu + 1] - rgb[pd + 1]; if (d < 0) d = -d; if (d > dy) dy = d;
            d = rgb[pu + 2] - rgb[pd + 2]; if (d < 0) d = -d; if (d > dy) dy = d;
          }
          if (dx >= cEdge) nx++;
          if (dy >= cEdge) ny++;
        }
      }
      const h = nx >= across, v = ny >= down;
      if (h) hx[p] = 1;
      if (v) hy[p] = 1;
      if (h || v) either[p] = 1;
      if (h && v) { texty[p] = 1; active++; }
    }
  }
  return { hx, hy, texty, either, cellC, active, busy: active / nCells };
}

/**
 * Compute a box's horizontal-edge column signature directly from the frame
 * pixels (instead of writing a full-frame edge map on every pass).
 */
function boxProfileFrom(g, W, H, x0, y0, x1, y1, C, edge, rgb, reach) {
  const w = x1 - x0 + 1;
  const profile = new Float32Array(w * C);
  const px0 = x0 * C, px1 = Math.min(W, (x1 + 1) * C);
  const py0 = y0 * C, py1 = Math.min(H, (y1 + 1) * C);
  for (let y = py0; y < py1; y++) {
    const row = y * W;
    for (let x = px0; x < px1; x++) {
      const xl = x >= reach ? x - reach : 0, xr = x + reach < W ? x + reach : W - 1;
      let dx = g[row + xl] - g[row + xr]; if (dx < 0) dx = -dx;
      if (rgb && dx < edge) {
        const pl = (row + xl) * 3, pr = (row + xr) * 3;
        let d = rgb[pl] - rgb[pr]; if (d < 0) d = -d; if (d > dx) dx = d;
        d = rgb[pl + 1] - rgb[pr + 1]; if (d < 0) d = -d; if (d > dx) dx = d;
        d = rgb[pl + 2] - rgb[pr + 2]; if (d < 0) d = -d; if (d > dx) dx = d;
      }
      if (dx >= edge) profile[x - px0]++;
    }
  }
  return profile;
}

/**
 * Calm-ground and outlined/3D line passes on non-busy frames:
 *  1) outlined/tall pass at normal bar (reach 1): catches 3D & hollow outlined
 *     titles whose middle rows have only vertical edges and top/bottom rows
 *     only horizontal edges (R-173), merging horizontally adjacent words on
 *     the same band;
 *  2) calm-ground pass at (calmEdge, calmContrast), first reach 1 (soft white
 *     on a dark wall, muted green on pale grey) and then reach 2 (doubled
 *     180-line corner clock, R-163), keeping only boxes whose surrounding ring
 *     is calm and whose strokes are consistent.
 */
function withCalmAndOutlined(lines, g, W, H, C, cw, ch, o, rgb) {
  const out = lines.slice();
  const addBox = (L, replaceInside = false) => {
    const touch = out.filter(f => f.x < L.x + L.w && L.x < f.x + f.w && f.y < L.y + L.h && L.y < f.y + f.h);
    if (!touch.length) { out.push(L); return; }
    const inside = f => f.x >= L.x - 1 && f.x + f.w <= L.x + L.w + 1 && f.y >= L.y - 1 && f.y + f.h <= L.y + L.h + 1;
    if (replaceInside && touch.every(inside) && (L.h > Math.max(...touch.map(f => f.h)) || L.w > touch.reduce((a, f) => a + f.w, 0))) {
      for (const f of touch) out.splice(out.indexOf(f), 1);
      out.push(L);
    }
  };
  const { cellC, g1, gc1 } = calmChromaGrids(g, W, H, C, cw, ch, o, rgb);
  if (g1.busy <= o.busy) {
    if (rgb) {
      for (const L of linesFromGrid(g1.texty, g, W, H, C, cw, ch, o.edge, o, rgb, 1, (b) => ringCalm(b, cellC, g1.either, cw, ch, o).ok)) addBox(L, false);
    }
    if (o.calm) {
      for (const L of outlinedFrom(g1, g, W, H, C, cw, ch, o, o.edge, 1, rgb)) addBox(L, true);
    }
  }
  if (!o.calm) return out;
  if (gc1.busy <= o.busy) {
    const r1 = linesFromGrid(gc1.texty, g, W, H, C, cw, ch, o.calmEdge, o, rgb, 1, (b) => ringCalm(b, cellC, gc1.either, cw, ch, o).ok);
    for (const L of r1) addBox(L, false);
    for (const L of outlinedFrom(gc1, g, W, H, C, cw, ch, o, o.calmEdge, 1, rgb)) addBox(L, true);
  }
  const gc2 = calmGridReach2(g, W, H, C, cw, ch, o, rgb, cellC);
  if (gc2.busy <= o.busy) {
    const r2 = linesFromGrid(gc2.texty, g, W, H, C, cw, ch, o.calmEdge, o, rgb, 2, (b) => ringCalm(b, cellC, gc2.either, cw, ch, o).ok);
    for (const L of r2) addBox(L, false);
    for (const L of outlinedFrom(gc2, g, W, H, C, cw, ch, o, o.calmEdge, 2, rgb)) addBox(L, true);
  }
  return out;
}

/**
 * Find tall lines where cells may hold either vertical OR horizontal edges,
 * provided the joined component holds enough of both, sits in a calm ring,
 * and passes the stroke-width / opposite-edge pair check.
 */
function outlinedFrom(gr, g, W, H, C, cw, ch, o, edge, reach, rgb) {
  const n = cw * ch, either = gr.either;
  // Close small gaps horizontally (o.gap) to keep letters of one word joined.
  const closed = new Uint8Array(n);
  for (let cy = 0; cy < ch; cy++) {
    const row = cy * cw;
    let last = -1;
    for (let cx = 0; cx < cw; cx++) {
      if (!either[row + cx]) continue;
      closed[row + cx] = 1;
      if (last >= 0 && cx - last - 1 <= o.gap) for (let k = last + 1; k < cx; k++) closed[row + k] = 1;
      last = cx;
    }
  }
  const lab = new Uint8Array(n), stack = [], comps = [];
  for (let p0 = 0; p0 < n; p0++) {
    if (!closed[p0] || lab[p0]) continue;
    let x0 = cw, x1 = -1, y0 = ch, y1 = -1, nhx = 0, nhy = 0, ne = 0;
    lab[p0] = 1; stack.push(p0);
    while (stack.length) {
      const p = stack.pop(), x = p % cw, y = (p - x) / cw;
      if (either[p]) { ne++; if (gr.hx[p]) nhx++; if (gr.hy[p]) nhy++; }
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const q = ny * cw + nx;
        if (closed[q] && !lab[q]) { lab[q] = 1; stack.push(q); }
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    // Allow slightly taller boxes (big corner clock / 3D title) and require both directions.
    if (h < 4 || h > o.outlineMaxH * ch || w < 4 || ne < 6) continue;
    if (nhx / ne < 0.2 || nhy / ne < 0.15) continue;
    comps.push({ x: x0, y: y0, w, h, nhx, nhy, ne });
  }
  // Merge horizontally adjacent word/digit-pair components on the same vertical
  // band (a space in a big title or between "02" and "37" is up to ~0.85 of
  // the height, wider than o.gap = 2 cells).
  comps.sort((a, b) => a.x - b.x);
  const merged = [];
  for (const c of comps) {
    const prev = merged.find(m => {
      const oy = Math.min(m.y + m.h, c.y + c.h) - Math.max(m.y, c.y);
      const gap = c.x - (m.x + m.w);
      return oy >= 0.6 * Math.min(m.h, c.h) && gap >= -2 && gap <= Math.min(10, Math.max(o.gap, Math.round(0.85 * Math.min(m.h, c.h)))) && (c.x + c.w - m.x) <= 0.9 * cw;
    });
    if (prev) {
      const nx0 = Math.min(prev.x, c.x), ny0 = Math.min(prev.y, c.y);
      const nx1 = Math.max(prev.x + prev.w, c.x + c.w), ny1 = Math.max(prev.y + prev.h, c.y + c.h);
      prev.x = nx0; prev.y = ny0; prev.w = nx1 - nx0; prev.h = ny1 - ny0;
      prev.nhx += c.nhx; prev.nhy += c.nhy; prev.ne += c.ne;
    } else merged.push({ ...c });
  }
  const out = [];
  for (const b of merged) {
    if (b.w < o.minW || b.w < o.aspect * b.h) continue;
    if (!ringCalm(b, gr.cellC, either, cw, ch, o).ok) continue;
    if (!strokeOk(g, W, H, b, o, edge, reach, rgb)) continue;
    out.push({ x: b.x, y: b.y, w: b.w, h: b.h, profile: boxProfileFrom(g, W, H, b.x, b.y, b.x + b.w - 1, b.y + b.h - 1, C, edge, rgb, reach) });
  }
  return out;
}

function linesAt(g, W, H, C, cw, ch, edge, contrast, o, rgb = null, reach = 1) {
  const gr = lumaGrid(g, W, H, C, cw, ch, edge, contrast, o);
  const lines = linesFromGrid(gr.texty, g, W, H, C, cw, ch, edge, o, rgb, reach, null);
  return { lines, busy: gr.busy };
}

function linesFromGrid(texty, g, W, H, C, cw, ch, edge, o, rgb, reach, extraOk) {
  // Close small gaps along each row, so the words of a line join, then keep
  // only runs at least TEXT.run cells long: a line of text is a long run,
  // texture is scattered short ones that would otherwise chain a caption to
  // the picture around it.
  const on = new Uint8Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    const row = cy * cw, filled = texty.slice(row, row + cw);
    let last = -1;
    for (let cx = 0; cx < cw; cx++) {
      if (!texty[row + cx]) continue;
      if (last >= 0 && cx - last - 1 <= o.gap) for (let k = last + 1; k < cx; k++) filled[k] = 1;
      last = cx;
    }
    for (let cx = 0; cx < cw;) {
      if (!filled[cx]) { cx++; continue; }
      let e = cx; while (e < cw && filled[e]) e++;
      if (e - cx >= o.run) for (let k = cx; k < e; k++) on[row + k] = 1;
      cx = e;
    }
  }
  // Join (8 neighbours) and keep the boxes shaped like lines of text.
  const lab = new Uint8Array(cw * ch), stack = [], lines = [];
  for (let p0 = 0; p0 < cw * ch; p0++) {
    if (!on[p0] || lab[p0]) continue;
    let x0 = cw, x1 = -1, y0 = ch, y1 = -1, t = 0;
    lab[p0] = 1; stack.push(p0);
    while (stack.length) {
      const p = stack.pop(), x = p % cw, y = (p - x) / cw;
      if (texty[p]) t++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const q = ny * cw + nx;
        if (on[q] && !lab[q]) { lab[q] = 1; stack.push(q); }
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (h < o.minH || h > o.maxH * ch || w < o.minW || w < o.aspect * h || t / (w * h) < o.fill) continue;
    const box = { x: x0, y: y0, w, h };
    if (extraOk && !extraOk(box)) continue;
    if (!strokeOk(g, W, H, box, o, edge, reach, rgb)) continue;
    // The line's signature: strong edges across, counted down each pixel
    // column of its box. The same words keep it whatever moves behind them;
    // the next caption in the same place does not.
    lines.push({ x: x0, y: y0, w, h, profile: boxProfileFrom(g, W, H, x0, y0, x1, y1, C, edge, rgb, reach) });
  }
  return lines;
}

/**
 * How alike two lines' signatures are: Pearson's r over the pixel columns
 * both boxes cover, 0 when they share under 70% of the wider one's columns.
 */
export function sameWords(a, b, C = TEXT.cell) {
  const x0 = Math.max(a.x, b.x) * C, x1 = Math.min(a.x + a.w, b.x + b.w) * C, n = x1 - x0;
  if (n < 0.7 * Math.max(a.w, b.w) * C) return 0;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let x = x0; x < x1; x++) {
    const u = a.profile[x - a.x * C], v = b.profile[x - b.x * C];
    sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v;
  }
  const cov = sab - sa * sb / n, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 0;
}

/**
 * The same words, read coarser: the strong edges across counted down each
 * cell column of the box (not each pixel column), compared as sameWords
 * does at shifts of one cell either way. Pearson's r, 0 when the boxes
 * share under 70% of the wider one's cell columns.
 * Why (PLAN R-173). A lyric card that grows slowly on the screen, or fades
 * in and out, keeps its words but not its pixel columns: on
 * LyricVideo_720P-1c89 (YouTube-UGC) the same three lines, a quarter of a
 * second apart, scored 0.18 to 0.47 by sameWords, every piece was seen once
 * and dropped, and the cards, up about 85% of the time, read "up 15%". Per
 * cell column the same pairs score 0.72 to 0.95. Used only where the boxes
 * nearly coincide (trackPieces), so a caption replaced by the next one in
 * the same place still has to differ by its cells' strokes. And only for
 * boxes 20 cells wide or more (TEXT.sameCellW, 120 px at 360 lines, a line
 * of a few words): a zooming fractal's specks (watchtexttest (e)) are 10 to
 * 19 cells wide and also score 0.6 to 0.93 per cell column as they grow,
 * where the lyric lines are 21 to 49. A short word that grows or fades
 * alone is still lost; PLAN says so.
 */
export function sameCells(a, b, C = TEXT.cell) {
  const bins = p => { const n = Math.floor(p.length / C), o = new Float32Array(n); for (let i = 0; i < n * C; i++) o[(i / C) | 0] += p[i]; return o; };
  const A = bins(a.profile), B = bins(b.profile);
  let best = 0;
  for (let d = -1; d <= 1; d++) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (let k = 0; k < A.length; k++) {
      const j = a.x + k + d - b.x;
      if (j < 0 || j >= B.length) continue;
      const u = A[k], v = B[j];
      sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; n++;
    }
    if (n < 2 || n < 0.7 * Math.max(A.length, B.length)) continue;
    const cov = sab - sa * sb / n, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
    if (va > 0 && vb > 0) best = Math.max(best, cov / Math.sqrt(va * vb));
  }
  // And the one stretched to the other's width, when they differ by under a
  // fifth: a line that grows on the screen keeps its words' order and
  // spacing but not their cell columns, which drift apart from the middle
  // out, one cell a sample at each end for the made title of watchtexttest
  // (j) growing to 130%. Compared cell for cell its samples scored 0.64 to
  // 0.82, too near the bar to hold it; stretched to the same width, they
  // score well above it, and two different lines in one place still differ
  // in their strokes at any width.
  const ratio = b.w / a.w;
  if (ratio > 0.8 && ratio < 1.25 && b.w !== a.w) {
    const n = Math.min(a.profile.length, b.profile.length), pa = stretch(a.profile, n), pb = stretch(b.profile, n);
    best = Math.max(best, pearson(bins(pa), bins(pb)));
  }
  return best;
}

/**
 * The same words after trimming both profiles to their ink's extent (first to
 * last column with edge energy) and resampling to a fixed width (48 bins),
 * lightly smoothed ([1, 2, 1] / 4). Pearson's r.
 * Why (PLAN R-194): a growing title tracked by `sameWords` or `sameCells`
 * drifts against the cell grid as it scales, and switches between full-size
 * and half-size boxes whose border padding jumps by a cell at a time. The
 * ink's extent stays fixed in normalized [0, 1] coordinates whatever the
 * scale or cell alignment, while different words in the same place still
 * have unrelated stroke positions (measured on watchtexttest (j) grow: 0.78
 * to 0.94 on consecutive pairs, against -0.49 to 0.00 between cap1/cap2/cap3).
 */
export function sameInk(a, b, bins = 48) {
  const norm = p => {
    let lo = 0, hi = p.length - 1;
    while (lo < hi && p[lo] === 0) lo++;
    while (hi > lo && p[hi] === 0) hi--;
    const len = hi - lo + 1;
    if (len < 4) return null;
    const o = new Float32Array(bins), k = len / bins;
    for (let i = 0; i < bins; i++) {
      const s0 = lo + i * k, s1 = lo + (i + 1) * k;
      let sum = 0;
      for (let j = Math.floor(s0); j < Math.ceil(s1) && j <= hi; j++) sum += p[j] * (Math.min(s1, j + 1) - Math.max(s0, j));
      o[i] = sum / k;
    }
    const sm = new Float32Array(bins);
    for (let i = 0; i < bins; i++) sm[i] = (o[Math.max(0, i - 1)] + 2 * o[i] + o[Math.min(bins - 1, i + 1)]) / 4;
    return sm;
  };
  const A = norm(a.profile), B = norm(b.profile);
  return A && B ? pearson(A, B) : 0;
}

/**
 * Signed-gradient normalized cross-correlation between a reference frame
 * patch and an earlier frame at the exact same cell box: returns { r, proj }
 * where `proj = dot(ref, cur) / dot(ref, ref)` estimates the earlier frame's
 * relative edge amplitude (opacity) on that logo or title. A smooth shifting
 * background contributes zero gradient; a logo fading in at 10% opacity
 * keeps the exact same gradient directions at every edge, giving r >= 0.85
 * while proj stays near 0.10.
 */
function gradMatch(refCh, curCh, W, H, x0, y0, x1, y1) {
  let dot = 0, nr = 0, nc = 0;
  for (let y = Math.max(1, y0); y < Math.min(H - 1, y1); y++) {
    const row = y * W, up = (y - 1) * W, dn = (y + 1) * W;
    for (let x = Math.max(1, x0); x < Math.min(W - 1, x1); x++) {
      const rx = pixAt(refCh, row + x + 1) - pixAt(refCh, row + x - 1);
      const ry = pixAt(refCh, dn + x) - pixAt(refCh, up + x);
      if (rx === 0 && ry === 0) continue;
      const cx = pixAt(curCh, row + x + 1) - pixAt(curCh, row + x - 1);
      const cy = pixAt(curCh, dn + x) - pixAt(curCh, up + x);
      dot += rx * cx + ry * cy;
      nr += rx * rx + ry * ry;
      nc += cx * cx + cy * cy;
    }
  }
  if (nr <= 0 || nc <= 0) return { r: 0, proj: 0 };
  return { r: dot / Math.sqrt(nr * nc), proj: dot / nr };
}

/**
 * Backdate a confirmed piece's first sighting by checking its box in earlier
 * frames (newest to oldest) for the same signed-gradient pattern. Stops at
 * the first frame that falls below `o.backdateCorr` or `o.backdateMin`, or at
 * `minT` (so a replacement caption never backdates into the previous piece).
 */
export function backdateBox(box, refFrame, earlierFrames, W, H, o = textNow(), minT = -Infinity) {
  const C = o.cell;
  const x0 = Math.max(1, box.x * C), y0 = Math.max(1, box.y * C);
  const x1 = Math.min(W - 1, (box.x + box.w) * C), y1 = Math.min(H - 1, (box.y + box.h) * C);
  const refCh = bestChannel(refFrame.g, o.chroma ? refFrame.rgb : null, W, H, x0, y0, x1, y1, 1);
  let earliest = null;
  for (let k = earlierFrames.length - 1; k >= 0; k--) {
    const f = earlierFrames[k];
    if (f.t < minT - 1e-6) break;
    const curCh = refCh.rgb && f.rgb ? { rgb: f.rgb, c: refCh.c, W, H } : f.g;
    const m = gradMatch(refCh, curCh, W, H, x0, y0, x1, y1);
    if (m.r >= o.backdateCorr && m.proj >= o.backdateMin) earliest = f.t;
    else break;
  }
  return earliest;
}

function stretch(p, n) {
  if (p.length === n) return p;
  const o = new Float32Array(n), k = p.length / n;
  for (let i = 0; i < n; i++) {
    const a = i * k, b = (i + 1) * k;
    let s = 0;
    for (let j = Math.floor(a); j < Math.ceil(b) && j < p.length; j++) s += p[j] * (Math.min(b, j + 1) - Math.max(a, j));
    o[i] = s / k;
  }
  return o;
}

/**
 * Whether the narrower line's cell-column edge profile sits inside the wider
 * line's at the aligned horizontal offset (shifts of one cell either way).
 * Used when a fragment of a growing title (e.g. its last word) meets the full
 * line on the next frame: IoU is low, yet the overlapping sub-slice matches
 * the exact same letters (0.896 on a two-line trailer title's first word-to-
 * full-line transition).
 */
function sameSub(a, b, C = TEXT.cell) {
  const [sm, lg] = a.w <= b.w ? [a, b] : [b, a];
  const oy = Math.min(sm.y + sm.h, lg.y + lg.h) - Math.max(sm.y, lg.y);
  const ox = Math.min(sm.x + sm.w, lg.x + lg.w) - Math.max(sm.x, lg.x);
  if (sm.w < 12 || oy < 0.5 * sm.h || ox < 0.8 * sm.w) return 0;
  const bins = p => { const n = Math.floor(p.length / C), o = new Float32Array(n); for (let i = 0; i < n * C; i++) o[(i / C) | 0] += p[i]; return o; };
  const A = bins(sm.profile), B = bins(lg.profile);
  let best = 0;
  for (let d = -1; d <= 1; d++) {
    const start = sm.x + d - lg.x;
    if (start < 0 || start + A.length > B.length) continue;
    best = Math.max(best, pearson(A, B.subarray(start, start + A.length)));
  }
  return best;
}

function pearson(A, B) {
  const n = Math.min(A.length, B.length);
  if (n < 2) return 0;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let k = 0; k < n; k++) { const u = A[k], v = B[k]; sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; }
  const cov = sab - sa * sb / n, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 0;
}

const overlap = (a, b) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ix * iy / (a.w * a.h + b.w * b.h - ix * iy);
};

/**
 * Pieces of text over a run of samples. `samples` is [{ t, lines, cw?, ch?, crop? }]
 * from findLines, in time order, `step` the seconds between them. A line
 * continues a piece when its box and its texty cells match the piece's last
 * (TEXT.same); a piece missed for more than TEXT.miss samples ends. Pieces
 * seen fewer than TEXT.minSeen times are dropped. Returns [{ from, to, seen,
 * box (cells), at (index of the sample its box was widest in) }].
 */
/**
 * Incremental tracker backing trackPieces so textRead can backdate each piece
 * the moment it hits `minSeen`, using only a small streaming ring buffer of
 * recent frames instead of holding a whole long clip in memory.
 */
function createTracker(step, o = textNow(), onConfirm = null) {
  const open = [], done = [];
  const push = (s, i) => {
    const used = new Set();
    for (const pc of open) {
      let best = -1, bs = 0;
      s.lines.forEach((l, k) => {
        if (used.has(k)) return;
        const ov = overlap(pc.last, l);
        let j = 0, subMatch = false;
        if (ov >= 0.3) {
          j = sameWords(pc.last, l, o.cell);
          // Coarser where the boxes nearly coincide: the same words grown or
          // faded a little (sameCells says why), or trimmed to the ink's extent
          // so a growing title stays one piece as it scales (sameInk, R-194).
          const big = ov >= o.sameOverlap && Math.min(pc.last.w, l.w) >= o.sameCellW;
          if (j < o.same && big) {
            const c = sameCells(pc.last, l, o.cell);
            const ink = sameInk(pc.last, l);
            if (c >= o.sameCell || ink >= o.sameInk) j = o.same * Math.max(c, ink);
          }
          if (!(j >= o.same * Math.min(o.sameCell, o.sameInk) && (j >= o.same || big))) j = 0;
        }
        if (j === 0) {
          const sub = sameSub(pc.last, l, o.cell);
          if (sub >= o.sameCell) { j = o.same * sub; subMatch = true; }
        }
        if (j > bs && (j >= o.same || subMatch || ov >= o.sameOverlap)) { bs = j; best = k; }
      });
      if (best >= 0) {
        const l = s.lines[best]; used.add(best);
        pc.last = l; pc.lastI = i; pc.seen++; pc.to = s.t + step;
        if (l.w > pc.box.w) { pc.box = { x: l.x, y: l.y, w: l.w, h: l.h }; pc.at = i; pc.best = l; }
        if (onConfirm && pc.seen === o.minSeen && !pc.backdated) {
          pc.backdated = true;
          const prev = [...open, ...done].filter(q => q !== pc && q.lastI < pc.firstI && overlap(q.box, pc.box) >= 0.3);
          const minT = prev.length ? Math.max(...prev.map(q => q.to)) : -Infinity;
          const t0 = onConfirm(pc, i, minT);
          if (t0 != null && t0 < pc.from) pc.from = t0;
        }
      }
    }
    for (let k = open.length - 1; k >= 0; k--) if (i - open[k].lastI > o.miss) done.push(...open.splice(k, 1));
    s.lines.forEach((l, k) => {
      if (used.has(k)) return;
      // A new piece where one was the sample before, over most of the same
      // box, follows it: text that stayed up but changed (a title growing,
      // a caption followed by the next in its place). It is its own piece,
      // but it is not a speck seen once: TEXT.minSeen counts the samples of
      // the whole run of pieces in that place. A made title growing to 130%
      // (watchtexttest (j)) changes enough every second or so to start a
      // new piece, and each last piece, seen once, was dropped: "up 58%" of
      // its 67% on Linux, 50% on the Mac (main's Mac CI, 2026-12-06).
      // Only for lines TEXT.sameCellW cells wide or more, as sameCells: a
      // zooming fractal's specks (watchtexttest (d), (e)) sit in one place
      // sample after sample, 10 to 19 cells wide, each unlike the last. And
      // not for a box that touches the frame's edge, which the frame cuts,
      // not a line of text set inside it: bare branches against the sky,
      // found as a line along the top of a bike ride (Sports_720P-00a1,
      // YouTube-UGC) sample after sample, stay specks.
      const edge = l.x === 0 || l.y === 0 || l.x + l.w >= (s.cw ?? Infinity) || l.y + l.h >= (s.ch ?? Infinity);
      const before = l.w < o.sameCellW || edge ? null : [...open, ...done].find(p => i - p.lastI <= o.miss + 1 && p.lastI < i && p.last.w >= o.sameCellW && overlap(p.last, l) >= o.sameOverlap);
      const chain = before ? before.chain : { seen: 0 };
      chain.seen++;
      // Across a sample missed between them (TEXT.miss, as within a piece),
      // it starts where the one before ended: the text was up all along.
      open.push({ from: before ? Math.min(s.t, before.to) : s.t, firstI: i, to: s.t + step, seen: 1, first: l, last: l, best: l, lastI: i, box: { x: l.x, y: l.y, w: l.w, h: l.h }, at: i, chain });
    });
    for (const pc of open) if (pc.lastI === i && pc.seen > 1) pc.chain.seen++;
  };
  const finish = () => {
    done.push(...open);
    const kept = done.filter(p => p.seen >= o.minSeen || p.chain.seen >= o.minSeen);
    // Drop a single-sample orphan that sat inside another kept piece's span
    // and box (e.g. a growing title missed for one sample and bridged across
    // TEXT.miss, while the skipped sample opened a 1-sample chained piece
    // inside the same box, R-194).
    const clean = kept.filter(p => !(p.seen === 1 && kept.some(q => q !== p && q.seen > 1 && q.from <= p.from + 1e-6 && q.to >= p.to - 1e-6 && overlap(q.box, p.box) >= o.sameOverlap)));
    return clean.sort((a, b) => a.from - b.from);
  };
  return { push, finish };
}

export function trackPieces(samples, step, o = textNow()) {
  const tr = createTracker(step, o);
  samples.forEach((s, i) => tr.push(s, i));
  return mergeSameLine(tr.finish(), step, o).map(({ from, to, seen, box, at }) => ({ from, to, seen, box, at }));
}

/**
 * Merge overlapping pieces that belong to the same physical line of text:
 *  1) Simultaneous overlap: two pieces up in the same frame (strict time
 *     overlap) on the same vertical band whose horizontal overlap covers at
 *     least half the narrower box. A growing title whose letters dip past the
 *     edge bar leaves sub-fragments on the same row while the full line is
 *     found on other samples; they are literally the same ink.
 *  2) Back-to-back continuation of the same ink: two pieces touching or at
 *     most `o.miss` samples apart whose endpoint boxes overlap by
 *     `o.sameOverlap` and whose signatures match by `sameWords`, `sameCells`
 *     or `sameInk` (so a fragment temporarily swallowed by the full line
 *     rejoins itself before simultaneous merging pulls it into the full line).
 * Sequential different captions (zero strict time overlap, unrelated
 * signatures) and stacked lines (zero vertical overlap) are never merged.
 */
function mergeSameLine(raw, step, o = textNow()) {
  if (raw.length < 2) return raw;
  const n = raw.length, parent = raw.map((_, i) => i);
  const root = i => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const join = (i, j) => { const a = root(i), b = root(j); if (a !== b) parent[b] = a; };
  const sameBand = (A, B) => {
    const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
    const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    return oy >= 0.5 * Math.min(A.h, B.h) && ox >= 0.5 * Math.min(A.w, B.w);
  };
  const sameEp = (a, b) => {
    if (!a || !b) return false;
    if (sameSub(a, b, o.cell) >= o.sameCell) return true;
    if (overlap(a, b) < o.sameOverlap) return false;
    if (sameWords(a, b, o.cell) >= o.same) return true;
    return Math.min(a.w, b.w) >= o.sameCellW && (sameCells(a, b, o.cell) >= o.sameCell || sameInk(a, b) >= o.sameInk);
  };
  // Pass 1: join back-to-back fragments with matching endpoint ink (checked on
  // the original unmerged pieces so unrelated sequential captions cannot chain).
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = raw[i], b = raw[j];
    const gap = Math.max(a.from, b.from) - Math.min(a.to, b.to);
    if (gap > step * (o.miss + 0.01) || gap < -1e-6) continue;
    const epA = a.from <= b.from ? a.last : b.last;
    const epB = a.from <= b.from ? b.first : a.first;
    if (sameEp(epA, epB)) join(i, j);
  }
  // Pass 2: iterate simultaneous same-line overlap to a fixed point so a wide
  // line absorbs all fragments sharing frames with it (and transitively with
  // the back-to-back continuation from Pass 1).
  let changed = true;
  while (changed) {
    changed = false;
    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const r = root(i);
      if (!groups.has(r)) groups.set(r, { r, from: raw[i].from, to: raw[i].to, box: raw[i].box, best: raw[i].best ?? raw[i].last ?? raw[i].first, w: raw[i].box.w });
      else {
        const g = groups.get(r);
        if (raw[i].from < g.from) g.from = raw[i].from;
        if (raw[i].to > g.to) g.to = raw[i].to;
        if (raw[i].box.w > g.w) { g.w = raw[i].box.w; g.box = raw[i].box; g.best = raw[i].best ?? raw[i].last ?? raw[i].first; }
      }
    }
    const list = [...groups.values()];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const ovT = Math.min(a.to, b.to) - Math.max(a.from, b.from);
      if (ovT > 1e-6 && sameBand(a.box, b.box)) {
        join(a.r, b.r);
        changed = true;
      } else if (ovT >= -step * (o.miss + 0.01) && sameBand(a.box, b.box) && a.best && b.best && sameSub(a.best, b.best, o.cell) >= o.sameCell) {
        join(a.r, b.r);
        changed = true;
      }
    }
  }
  const by = new Map();
  for (let i = 0; i < n; i++) {
    const r = root(i);
    if (!by.has(r)) by.set(r, []);
    by.get(r).push(raw[i]);
  }
  const out = [];
  for (const ms of by.values()) {
    if (ms.length === 1) { out.push(ms[0]); continue; }
    // Prefer the widest box (the whole line over any sub-fragment), breaking
    // ties by sample count.
    const best = ms.reduce((p, q) => (q.box.w > p.box.w || (q.box.w === p.box.w && q.seen > p.seen) ? q : p));
    out.push({
      from: Math.min(...ms.map(m => m.from)),
      to: Math.max(...ms.map(m => m.to)),
      seen: ms.reduce((s, m) => s + m.seen, 0),
      box: { ...best.box },
      at: best.at,
      first: best.first,
      last: best.last,
      best: best.best,
    });
  }
  return out.sort((a, b) => a.from - b.from);
}

/**
 * Where each piece sits and what kind it is, and the captions. `pieces` with
 * boxes as fractions of the frame ({ x, y, w, h }), `span` the seconds
 * watched. Kinds: 'caption' (one of three or more pieces in a row in one band
 * at the top or the bottom, centred), 'mark' (small, in a corner, up for most
 * of the watch: a channel's logo or a watermark), 'title' (centred, a line
 * taller than 6% of the frame), 'lower third' (bottom, starting in the left
 * third), else 'text'.
 */
export function classify(pieces, span) {
  for (const p of pieces) {
    const cy = p.box.y + p.box.h / 2, cx = p.box.x + p.box.w / 2;
    p.place = cy < 0.33 ? 'top' : cy > 0.62 ? 'bottom' : 'middle';
    p.centred = Math.abs(cx - 0.5) < 0.12;
    p.kind = null;
  }
  // Captions: centred pieces in one band, following one another.
  for (const band of ['bottom', 'top']) {
    const c = pieces.filter(p => p.place === band && p.centred && p.box.h < 0.15);
    const groups = [];
    for (const p of c) {
      const g = groups.find(gr => gr.some(q => Math.min(q.box.y + q.box.h, p.box.y + p.box.h) - Math.max(q.box.y, p.box.y) > 0.5 * Math.min(q.box.h, p.box.h)));
      if (g) g.push(p); else groups.push([p]);
    }
    for (const g of groups) if (g.length >= 3) for (const p of g) p.kind = 'caption';
  }
  for (const p of pieces) {
    if (p.kind) continue;
    const corner = (p.box.x < 0.2 || p.box.x + p.box.w > 0.8) && (p.box.y < 0.2 || p.box.y + p.box.h > 0.8);
    if (corner && p.box.w * p.box.h < 0.02 && p.to - p.from >= 0.8 * span) p.kind = 'mark';
    else if (p.centred && p.box.h >= 0.06 && p.place !== 'bottom') p.kind = 'title';
    else if (p.place === 'bottom' && p.box.x < 0.33 && !p.centred) p.kind = 'lower third';
    else p.kind = 'text';
  }
  return pieces;
}

/** The read's numbers from classified pieces over `times` (each sample's time) and `span`. */
export function textSummary(pieces, times, step, from, span) {
  const shown = pieces.filter(p => p.kind !== 'mark');
  const up = times.map(t => shown.filter(p => t >= p.from - 1e-6 && t < p.to - 1e-6));
  const withText = up.filter(u => u.length);
  const area = u => Math.min(1, u.reduce((s, p) => s + p.box.w * p.box.h, 0));
  const caps = shown.filter(p => p.kind === 'caption');
  // A block of stacked lines (textRead sets `block`) counts once.
  const once = ps => { const seen = new Set(); return ps.filter(p => p.block == null || (!seen.has(p.block) && seen.add(p.block))); };
  const capUp = times.filter(t => caps.some(p => t >= p.from - 1e-6 && t < p.to - 1e-6)).length;
  const first = shown.length ? Math.min(...shown.map(p => p.from)) : null;
  const r3 = x => Math.round(x * 1000) / 1000;
  return {
    share: times.length ? r3(withText.length / times.length) : 0,
    firstAt: first == null ? null : r3(first - from),
    coverage: withText.length ? { mean: r3(withText.reduce((s, u) => s + area(u), 0) / withText.length), max: r3(Math.max(...withText.map(area))) } : { mean: 0, max: 0 },
    captions: once(caps).length >= 3,
    captionShare: times.length ? r3(capUp / times.length) : 0,
    captionCount: once(caps).length,
    opening: { textBy3s: first != null && first - from < 3, firstAt: first == null ? null : r3(first - from) },
    counts: once(shown).reduce((m, p) => ((m[p.kind] = (m[p.kind] ?? 0) + 1), m), {}),
    marks: pieces.length - shown.length,
  };
}

// ---------------------------------------------------------------- reading words

const VISION_JS = `ObjC.import('Vision'); ObjC.import('Foundation');
function run(argv) {
  const out = [];
  for (const f of argv) {
    const req = $.VNRecognizeTextRequest.alloc.init;
    req.recognitionLevel = 0; req.usesLanguageCorrection = true;
    const h = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(f), $({}));
    const ok = h.performRequestsError($([req]), null);
    const res = req.results;
    if (!ok || !res) {
      out.push(JSON.stringify({ text: '', conf: 0, error: 'request failed' }));
      continue;
    }
    const words = [], confs = [];
    for (let i = 0; i < res.count; i++) {
      const cands = res.objectAtIndex(i).topCandidates(1);
      if (!cands || cands.count === 0) continue;
      const c = cands.objectAtIndex(0);
      words.push(c.string.js); confs.push(Math.round(c.confidence * 100));
    }
    out.push(JSON.stringify({ text: words.join(' '), conf: confs.length ? Math.min(...confs) : 0 }));
  }
  return out.join('\\n');
}`;

/** Minimal 5x7 bitmap glyphs for the Vision control crop ("READ"). */
const CTRL_WORD = 'READ';
const CTRL_FONT = {
  R: [30, 17, 17, 30, 20, 18, 17],
  E: [31, 16, 16, 30, 16, 16, 31],
  A: [14, 17, 17, 31, 17, 17, 17],
  D: [28, 18, 17, 17, 17, 18, 28],
};

/**
 * Draw a crisp known-good word (black on white) sent alongside every Vision
 * batch. When Vision returns empty for every piece at once, the control tells
 * "Vision ran and saw no letters" (control read) apart from "Vision silently
 * gave nothing back" (control unread, seen when macOS Vision is busy or
 * blocked by a sandbox).
 */
function writeControlPng(file) {
  const s = 6, pad = 24, gw = CTRL_WORD.length * 6 - 1;
  const W = gw * s + 2 * pad, H = 7 * s + 2 * pad;
  const rgb = Buffer.alloc(W * H * 3, 255);
  [...CTRL_WORD].forEach((ch, idx) => {
    const g = CTRL_FONT[ch];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c))
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
        const x = pad + (idx * 6 + c) * s + dx, y = pad + r * s + dy, p = (y * W + x) * 3;
        rgb[p] = rgb[p + 1] = rgb[p + 2] = 0;
      }
  });
  savePng(file, W, H, rgb);
}

const OCR_MIN_TIMEOUT_MS = 15000;
const OCR_PER_CROP_MS = 3000;

/** The reader this machine has: 'vision' (macOS), 'tesseract' (on PATH), or null; REELREADER_OCR picks or turns it off. */
export function findReader(env = process.env, platform = process.platform) {
  return candidateReaders(env, platform)[0] ?? null;
}

/**
 * Ordered list of readers to try: when REELREADER_OCR is unset, macOS tries
 * Vision first and keeps Tesseract (if on PATH) as a fallback when Vision
 * fails after retrying once; when REELREADER_OCR pins one reader, only that
 * reader is used so callers and tests get what they asked for.
 */
function candidateReaders(env = process.env, platform = process.platform) {
  const want = (env.REELREADER_OCR ?? '').toLowerCase();
  if (want === 'off' || want === 'none') return [];
  const out = [];
  if ((want === 'vision' || !want) && platform === 'darwin' && whichBin('osascript', env)) out.push({ kind: 'vision' });
  if (want === 'tesseract' || !want) {
    const t = whichBin('tesseract', env);
    if (t) out.push({ kind: 'tesseract', bin: t });
  }
  return out;
}

/**
 * The environment Tesseract runs in: the caller's, with OMP_THREAD_LIMIT=1.
 * Tesseract is built with OpenMP, and each call starts a thread per core
 * that spins while it waits for the others. With the rest of a watch (or a
 * second watch beside it) on the same cores those threads fight, and a crop
 * that takes a tenth of a second alone takes several. Measured on 4 cloud
 * cores with two other watches running (PLAN R-184): eight caption crops
 * took 53 s with the default and 0.8 s with one thread, and a 20 s clip's
 * text read took about four minutes. Our crops are small single blocks, so
 * one thread loses nothing on an idle machine either. A caller that sets
 * OMP_THREAD_LIMIT itself keeps its own value.
 */
export function tesseractEnv(env = process.env) {
  return { ...env, OMP_THREAD_LIMIT: env.OMP_THREAD_LIMIT ?? '1' };
}

/**
 * The languages Tesseract reads in: REELREADER_OCR_LANGS when set (as
 * Tesseract spells them, "eng+chi_sim"), else English and every other
 * language this machine's Tesseract has installed. It read English only,
 * so a news clip's Chinese lower third and headline (NewsClip_720P-4e87)
 * were never read, or read as "SERRE" (PLAN R-173). A machine with only
 * English installed, the usual case, reads as before; whoever installs a
 * language pack (apt's tesseract-ocr-chi-sim, Homebrew's tesseract-lang)
 * has it read. Asked once a run.
 */
const langsFor = new Map();
export function tesseractLangs(bin, env = process.env) {
  if (env.REELREADER_OCR_LANGS) return env.REELREADER_OCR_LANGS;
  if (!langsFor.has(bin)) {
    const r = spawnSync(bin, ['--list-langs'], { encoding: 'utf8', windowsHide: true, env: tesseractEnv(env) });
    const have = String(r.stdout ?? '').split(/\r?\n/).slice(1).map(x => x.trim()).filter(x => /^[a-z_]+$/.test(x) && x !== 'osd' && x !== 'equ');
    langsFor.set(bin, have.includes('eng') ? ['eng', ...have.filter(x => x !== 'eng')].join('+') : have.join('+') || 'eng');
  }
  return langsFor.get(bin);
}

/** Tesseract on one PNG as a single block: { text, conf, failed } from its TSV, words at minConf and over. */
function tesseract(bin, file, minConf, env = process.env, timeoutMs = OCR_MIN_TIMEOUT_MS) {
  const r = spawnSync(bin, [file, 'stdout', '-l', tesseractLangs(bin, env), '--psm', '6', '-c', 'tessedit_create_tsv=1'], { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, env: tesseractEnv(env) });
  if (r.error || r.signal || r.status !== 0) return { text: '', conf: 0, failed: true, reason: r.error?.code || r.signal || `exit ${r.status}` };
  const words = [], confs = [];
  for (const line of String(r.stdout ?? '').split(/\r?\n/).slice(1)) {
    const c = line.split('\t');
    if (c.length < 12 || !c[11].trim()) continue;
    const conf = Number(c[10]);
    if (conf >= minConf && /[\p{L}\p{N}]/u.test(c[11])) { words.push(c[11].trim()); confs.push(conf); }
  }
  return { text: words.join(' '), conf: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0, failed: false };
}

/** A grey crop scaled `k` times up (bilinear) with a margin of `pad` pixels of its border's median grey. */
function upscale(g, w, h, k, pad = 24) {
  const edge = [];
  for (let x = 0; x < w; x++) edge.push(g[x], g[(h - 1) * w + x]);
  for (let y = 0; y < h; y++) edge.push(g[y * w], g[y * w + w - 1]);
  edge.sort((p, q) => p - q);
  const bg = edge[edge.length >> 1], W = w * k + 2 * pad, H = h * k + 2 * pad, out = new Uint8Array(W * H).fill(bg);
  for (let y = 0; y < h * k; y++) {
    const sy = Math.min(h - 1, Math.max(0, (y + 0.5) / k - 0.5)), y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < w * k; x++) {
      const sx = Math.min(w - 1, Math.max(0, (x + 0.5) / k - 0.5)), x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
      out[(y + pad) * W + x + pad] = (g[y0 * w + x0] * (1 - fx) + g[y0 * w + x1] * fx) * (1 - fy) + (g[y1 * w + x0] * (1 - fx) + g[y1 * w + x1] * fx) * fy;
    }
  }
  return { g: out, W, H };
}

/** Otsu's threshold of a grey image (0..255). */
export function otsuGrey(g) {
  const hist = new Float64Array(256); for (const v of g) hist[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue; const wF = g.length - wB; if (!wF) break;
    sB += t * hist[t];
    const d = wB * wF * (sB / wB - (sum - sB) / wF) ** 2;
    if (d > best) { best = d; thr = t; }
  }
  return thr;
}

/**
 * The pictures a piece is offered to Tesseract as: black letters on white,
 * for light letters (above a threshold) and for dark ones (below), each at
 * Otsu's threshold and at one halfway to the extreme. Captions are mostly
 * white letters with a black outline over a picture; Otsu's line alone falls
 * between the picture and the outline and keeps both, and halfway to the
 * brightest keeps the letters' fill alone. Measured on the made fractal
 * title: the grey crop read "MitlelOver Fractal", the fill alone "Title Over
 * Fractal".
 */
export function binarised(img) {
  const t = otsuGrey(img.g), s = Array.from(img.g).sort((p, q) => p - q);
  const hi = s[Math.floor(0.99 * (s.length - 1))], lo = s[Math.floor(0.01 * (s.length - 1))];
  const make = test => { const o = new Uint8Array(img.g.length); for (let i = 0; i < o.length; i++) o[i] = test(img.g[i]) ? 0 : 255; return { g: o, W: img.W, H: img.H }; };
  return [make(v => v > t), make(v => v > (t + hi) / 2), make(v => v < t), make(v => v < (t + lo) / 2)];
}

const greyPng = (file, img) => { const rgb = Buffer.alloc(img.W * img.H * 3); for (let i = 0; i < img.g.length; i++) rgb[3 * i] = rgb[3 * i + 1] = rgb[3 * i + 2] = img.g[i]; savePng(file, img.W, img.H, rgb); };

/** Run macOS Vision via osascript on `files` plus a control crop, telling failure apart from "no letters". */
function runVision(files, dir, env, o, timeoutMs) {
  const js = path.join(dir, 'vision.js');
  if (!fs.existsSync(js)) fs.writeFileSync(js, VISION_JS);
  const ctrlFile = path.join(dir, 'control.png');
  if (!fs.existsSync(ctrlFile)) writeControlPng(ctrlFile);
  const timeout = timeoutMs ?? Math.max(OCR_MIN_TIMEOUT_MS, (files.length + 1) * OCR_PER_CROP_MS);
  const r = spawnSync('osascript', ['-l', 'JavaScript', js, ...files, ctrlFile], { encoding: 'utf8', maxBuffer: 1 << 24, timeout, env });
  if (r.error || r.signal || r.status !== 0) {
    return { failed: true, reason: r.error?.code || r.signal || `exit ${r.status}` };
  }
  const lines = String(r.stdout ?? '').trim().split('\n').filter(Boolean);
  if (lines.length !== files.length + 1) {
    return { failed: true, reason: `short answer (${lines.length} of ${files.length + 1})` };
  }
  const parsed = [];
  for (const l of lines) {
    try {
      const v = JSON.parse(l);
      if (v && v.error) return { failed: true, reason: String(v.error) };
      if (!v || typeof v.text !== 'string' || typeof v.conf !== 'number') return { failed: true, reason: 'bad answer' };
      parsed.push({ text: v.conf >= o.minConf ? v.text : '', conf: v.conf });
    } catch {
      return { failed: true, reason: 'bad answer' };
    }
  }
  const reads = parsed.slice(0, files.length);
  const ctrl = parsed[files.length];
  const anyRead = reads.some(x => /[\p{L}\p{N}]/u.test(x.text));
  const ctrlRead = ctrl.conf >= o.minLine && /read/i.test(ctrl.text.replace(/[^a-z]/gi, ''));
  if (!anyRead && !ctrlRead) {
    return { failed: true, reason: 'empty answer with control unread' };
  }
  return { failed: false, reads };
}

/** Run Tesseract on `todo`'s binarised crops, returning failed if every call errored or timed out. */
function runTesseract(bin, files, env, o, timeoutMs) {
  const timeout = timeoutMs ?? OCR_MIN_TIMEOUT_MS;
  const reads = files.map(f => tesseract(bin, f, o.minConf, env, timeout));
  const failedCount = reads.filter(r => r.failed).length;
  if (reads.length && failedCount === reads.length) {
    return { failed: true, reason: reads[0].reason || 'tesseract failed' };
  }
  return { failed: false, reads };
}

/**
 * Like readWords, but returns `{ reader, failed, reason }` so textRead can
 * tell "no reader installed/requested" apart from "the reader did not answer".
 * When a reader fails (timeout, crash, malformed output, or Vision returning
 * empty for every piece with the control unread), it retries once, then falls
 * back to the next candidate reader if there is one; otherwise every piece is
 * left unread (`words: null`).
 */
export function runReadWords(pieces, { env = process.env, platform = process.platform, o = textNow(), timeoutMs } = {}) {
  const readers = candidateReaders(env, platform);
  if (!readers.length) return { reader: null, failed: false };
  const todo = pieces.filter(p => p.crop).sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, o.maxRead);
  if (!todo.length) return { reader: readers[0].kind, failed: false };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reelreader-text-'));
  try {
    let visionFiles = null, tessFiles = null;
    const getVisionFiles = () => {
      if (!visionFiles) {
        visionFiles = [];
        todo.forEach((p, i) => {
          const u = upscale(p.crop.g, p.crop.w, p.crop.h, p.crop.h < 60 ? 2 : 1);
          const f = path.join(dir, `v${i}.png`);
          greyPng(f, u);
          visionFiles.push(f);
        });
      }
      return visionFiles;
    };
    const getTessFiles = () => {
      if (!tessFiles) {
        tessFiles = [];
        todo.forEach((p, i) => {
          const u = upscale(p.crop.g, p.crop.w, p.crop.h, p.crop.h < 60 ? 2 : 1);
          binarised(u).forEach((img, j) => {
            const f = path.join(dir, `t${i}-${j}.png`);
            greyPng(f, img);
            tessFiles.push(f);
          });
        });
      }
      return tessFiles;
    };
    // Fewer than three letters or digits in all, or a mean confidence under
    // TEXT.minLine, is a reader guessing at a texture, not words: on the made
    // clips every false find read at 29 to 48 and every true line at 77 to 96.
    const enough = r => r.conf >= o.minLine && (r.text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 3;
    let lastReason = '';
    for (const reader of readers) {
      const per = reader.kind === 'vision' ? 1 : 4;
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = reader.kind === 'vision'
          ? runVision(getVisionFiles(), dir, env, o, timeoutMs)
          : runTesseract(reader.bin, getTessFiles(), env, o, timeoutMs);
        if (!res.failed) {
          todo.forEach((p, i) => {
            const best = res.reads.slice(i * per, (i + 1) * per).filter(enough).sort((a, b) => b.conf - a.conf)[0];
            p.words = best ? best.text.replace(/\s+/g, ' ').trim() : '';
            p.conf = best ? Math.round(best.conf) : 0;
          });
          return { reader: reader.kind, failed: false };
        }
        lastReason = res.reason;
      }
    }
    return { reader: null, failed: true, reason: lastReason };
  } finally {
    if (env.REELREADER_TEXT_KEEP) process.stderr.write(`text crops kept in ${dir}\n`);
    else fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The words of each piece that has a `crop` ({ g, w, h }). Sets `words` on
 * each (a string, '' for none read) and returns the reader's name, or null
 * when there is none or the reader did not answer (the pieces keep `words: null`).
 */
export function readWords(pieces, opts = {}) {
  return runReadWords(pieces, opts).reader;
}

// ---------------------------------------------------------------- the whole read

/**
 * Read raw RGB24 frames from an ffmpeg child process, holding stdout until
 * stderr reports the output width ("Output #0 … rawvideo … WxH") and draining
 * buffered frames as soon as the header arrives and again on close. Without
 * that drain (like watch.mjs's decode() does for pending chunks), stdout
 * finishing before stderr's header on Windows left `buf` unread and resolved
 * 0 frames (textRead returning share=0, firstAt=null, pieces=[]).
 */
export function readFrames(p, height, onFrame) {
  return new Promise((resolve, reject) => {
    let err = '', W = 0, buf = Buffer.alloc(0), i = 0;
    const drain = () => {
      if (!W) return;
      const size = W * height * 3;
      while (buf.length >= size) {
        const rgb = buf.subarray(0, size);
        const g = new Uint8Array(W * height);
        for (let k = 0; k < g.length; k++) g[k] = (77 * rgb[k * 3] + 150 * rgb[k * 3 + 1] + 29 * rgb[k * 3 + 2] + 128) >> 8;
        onFrame(g, rgb, i++, W, height);
        buf = buf.subarray(size);
      }
    };
    p.stderr.on('data', d => {
      err += d;
      if (!W) { const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err); if (m) { W = +m[1]; drain(); } }
    });
    p.stdout.on('data', d => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      drain();
    });
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      drain();
      resolve(i);
    });
  });
}

/** Decode RGB24 frames at `rate` a second and call onFrame(g, rgb, i, W, H) for each. */
function decodeFrames({ ff, seek, pre = '', rate, height = TEXT.height }, onFrame) {
  const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf',
    late(`${pre}setpts=PTS-STARTPTS,fps=${rate},scale=-2:${height}:flags=area,format=rgb24`), '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  return readFrames(p, height, onFrame);
}

/**
 * Frames at `times` (seconds, absolute; `from` is where the decode starts),
 * `height` lines, in one decode: [{ g, W, H }] in the order asked, null for
 * a time past the end. Keeps ffmpeg's raw Y plane (`format=gray`), which
 * matches what Tesseract expects on high-contrast/noisy captions; when a crop
 * has low luminance spread, `rgbAt` fetches the RGB frame for its strongest
 * colour channel.
 */
function framesAtFmt({ ff, seek, pre = '', from = 0, times, height, fmt = 'gray' }) {
  const rel = times.map(t => Math.max(0, t - from));
  const uniq = [...new Set(rel.map(t => t.toFixed(3)))];
  const sel = anyOf(uniq.map(t => `gte(t,${t})*(lt(prev_t,${t})+isnan(prev_t))`));
  const bpp = fmt === 'rgb24' ? 3 : 1;
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf',
      late(`${pre}setpts=PTS-STARTPTS,select='${sel}',scale=-2:${height}:flags=lanczos,format=${fmt},showinfo`),
      '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', fmt, 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err);
      const W = m ? +m[1] : 0, H = m ? +m[2] : 0, size = W * H * bpp;
      const pts = [...err.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.]+)/g)].map(x => Number(x[1]));
      const b = Buffer.concat(chunks), frames = [];
      for (let i = 0; size && i < Math.min(pts.length, Math.floor(b.length / size)); i++) {
        const slice = b.subarray(i * size, (i + 1) * size);
        frames.push(fmt === 'rgb24' ? { t: pts[i], rgb: slice, W, H } : { t: pts[i], g: slice, W, H });
      }
      resolve(rel.map(t => frames.find(f => f.t >= t - 1e-3) ?? null));
    });
  });
}
const greyAt = args => framesAtFmt({ ...args, fmt: 'gray' });
const rgbAt = args => framesAtFmt({ ...args, fmt: 'rgb24' });

/**
 * The on-screen text read for one watch. `ff`, `seek`, `pre`, `from`, `span`
 * as watch.mjs decodes with. Returns { pieces, ...textSummary, reader,
 * rate, lines } (lines for summary.md).
 */
export async function textRead({ ff, seek, pre = '', from = 0, span, env = process.env, platform = process.platform, o = textNow(), timeoutMs }) {
  const t0 = Date.now(), rate = textRate(span), step = 1 / rate;
  const samples = []; let W = 0, cw = 0, ch = 0;
  const ring = [], ringCap = o.backdateSec > 0 ? Math.ceil(o.backdateSec * rate) + o.minSeen + o.miss + 2 : 0;
  const tracker = createTracker(step, o, ringCap > 0 ? (pc, curI, minT) => {
    const cur = ring.find(f => f.i === curI);
    if (!cur) return null;
    const earlier = ring.filter(f => f.i < pc.firstI);
    return earlier.length ? backdateBox(pc.box, cur, earlier, W, o.height, o, minT) : null;
  } : null);
  await decodeFrames({ ff, seek, pre, rate, height: o.height }, (g, rgb, i, w, h) => {
    const f = findLines(g, w, h, o, rgb);
    W = w; cw = f.cw; ch = f.ch;
    const t = from + i * step;
    if (ringCap > 0) {
      // Reuse the evicted RGB buffer so long clips do not churn allocations.
      let rgbCopy = null;
      if (o.chroma) {
        const reused = ring.length >= ringCap ? ring[0].rgb : null;
        if (reused && reused.length === rgb.length) { reused.set(rgb); rgbCopy = reused; }
        else rgbCopy = Uint8Array.from(rgb);
      }
      if (ring.length >= ringCap) ring.shift();
      ring.push({ i, t, g, rgb: rgbCopy });
    }
    const sample = { t, lines: f.lines, cw: f.cw, ch: f.ch };
    samples.push(sample);
    tracker.push(sample, i);
  });
  const raw = mergeSameLine(tracker.finish(), step, o);
  const pieces = raw.map(p => ({
    from: round(p.from), to: round(Math.min(p.to, from + span)), seconds: round(Math.min(p.to, from + span) - p.from),
    box: { x: round(p.box.x / cw), y: round(p.box.y / ch), w: round(p.box.w / cw), h: round(p.box.h / ch) },
    words: null, _t: samples[p.at].t, _cells: p.box,
  }));
  classify(pieces, span);
  // Stacked lines up together are one piece of text to a viewer (a two-line
  // caption): grouped here (textBlocks), counted once and given one kind,
  // and read together below. The 9:16 caption clip's two-line captions were
  // split into a "caption" and a "text", ten captions for six (PLAN R-177).
  const blocks = textBlocks(pieces);
  blocks.forEach((bl, k) => { if (bl.members.length > 1) for (const m of bl.members) m.block = k; });
  sameKind(pieces);
  let reader = findReader(env, platform)?.kind ?? null;
  let readerFailed = false;
  if (reader && pieces.length) {
    // The words are read from the frame decoded again at twice the lines
    // (TEXT.readHeight), at the sample where each piece was widest: a caption
    // is 10 to 20 lines tall at 360, under what a reader reads well.
    // Lines up at once and stacked (a two-line caption, a card of three
    // lines) are read together, as one block, at a time all of them are up:
    // read one by one, each crop cut its neighbour's letters in half at its
    // edge, and Tesseract read neither (Animation_720P-13b7's "Cycle /
    // Commission" box, up 7 to 13 s, was dropped as no words; read as a
    // block it reads "Cycle Commission", PLAN R-173). Each line of the block
    // carries the block's words; the summary says them once.
    const todo = blocks.slice().sort((a, b) => b.seconds - a.seconds).slice(0, o.maxRead);
    const frames = await greyAt({ ff, seek, pre, from, times: todo.map(p => p._t), height: o.readHeight });
    const lowLuma = [];
    todo.forEach((p, i) => {
      const f = frames[i]; if (!f) return;
      const sx = f.W / W, sy = f.H / o.height, b = p._cells, C = o.cell;
      // A margin of three cells across and one and a half down: a box ends at
      // the last texty cell, and the first and last letters' outer strokes
      // can fall in the cells beside it (the made caption read "tthird
      // linesnow)" with one cell, "third line now" with three). Down, at
      // least a third of the line's height: a big title's letters are hollow
      // inside a cell's view, its box ends short of their tops and bottoms,
      // and the cartoon's "$100" (a line 6 cells tall) lost its feet.
      const lineH = b.h / (p.members?.length ?? 1);
      const mx = 3 * C, my = Math.max(1.5, lineH / 3) * C;
      const x0 = Math.round((b.x * C - mx) * sx), y0 = Math.round((b.y * C - my) * sy);
      const x1 = Math.round(((b.x + b.w) * C + mx) * sx), y1 = Math.round(((b.y + b.h) * C + my) * sy);
      p._rect = { x0, y0, x1, y1 };
      p.crop = cropOf(f.g, f.W, f.H, x0, y0, x1, y1);
      if (o.chroma) {
        const s = Array.from(p.crop.g).sort((u, v) => u - v);
        if (s[Math.floor(0.99 * (s.length - 1))] - s[Math.floor(0.01 * (s.length - 1))] < 90) lowLuma.push({ p, f, x0, y0, x1, y1 });
      }
    });
    if (lowLuma.length) {
      const rframes = await rgbAt({ ff, seek, pre, from, times: lowLuma.map(x => x.p._t), height: o.readHeight });
      lowLuma.forEach(({ p, f, x0, y0, x1, y1 }, k) => {
        const rf = rframes[k]; if (!rf) return;
        const ch = bestChannel(f.g, rf.rgb, rf.W, rf.H, Math.max(0, x0), Math.max(0, y0), Math.min(rf.W, x1), Math.min(rf.H, y1), 1);
        if (ch.rgb) p.crop = cropOf(ch, rf.W, rf.H, x0, y0, x1, y1);
      });
    }
    const readRes = runReadWords(todo, { env, platform, o, timeoutMs });
    reader = readRes.reader;
    readerFailed = readRes.failed;
    // A line Tesseract reads nothing in is read once more from the mean of
    // several moments while it is up: letters hold still and grain does not.
    // One frame of heavy noise is a matter of luck (the made noisy caption
    // read as nothing at two of eight noise seeds).
    const again = reader === 'tesseract' && o.meanFrames > 1 ? todo.filter(p => p.crop && p.words === '') : [];
    if (again.length) {
      const asks = again.map(p => {
        const t0 = Math.max(...p.members.map(m => m.from)), t1 = Math.min(...p.members.map(m => m.to));
        return t1 > t0 ? Array.from({ length: o.meanFrames }, (_, k) => t0 + (t1 - t0) * (0.1 + 0.8 * k / (o.meanFrames - 1))) : [];
      });
      const got = await greyAt({ ff, seek, pre, from, times: asks.flat(), height: o.readHeight });
      let at = 0;
      const second = [];
      again.forEach((p, i) => {
        const fs_ = got.slice(at, at += asks[i].length).filter(Boolean);
        if (fs_.length < 2) return;
        const { x0, y0, x1, y1 } = p._rect, crops = fs_.map(f => cropOf(f.g, f.W, f.H, x0, y0, x1, y1));
        const g = Buffer.alloc(crops[0].g.length);
        for (let k = 0; k < g.length; k++) { let v = 0; for (const c of crops) v += c.g[k]; g[k] = Math.round(v / crops.length); }
        second.push({ p, q: { from: p.members[0].from, to: p.members[0].to, crop: { ...crops[0], g } } });
      });
      if (second.length && !runReadWords(second.map(x => x.q), { env, platform, o, timeoutMs }).failed) {
        for (const { p, q } of second) if (q.words) { p.words = q.words; p.conf = q.conf; }
      }
    }
    for (const bl of blocks) for (const m of bl.members) { m.words = bl.words ?? null; if (bl.conf != null) m.conf = bl.conf; }
  }
  for (const p of pieces) { delete p._t; delete p._cells; }
  const keptRaw = reader ? pieces.filter(p => p.words == null || p.words) : pieces;
  for (const p of pieces) delete p.crop;
  const kept = reader ? dropSubWordDuplicates(keptRaw, step, o) : keptRaw;
  if (reader && kept.length !== pieces.length) { classify(kept, span); sameKind(kept); }
  const times = samples.map(s => s.t);
  const sum = textSummary(kept, times, step, from, span);
  const out = { ...sum, pieces: kept, dropped: pieces.length - kept.length, reader, ...(readerFailed ? { readerFailed: true } : {}), rate, width: W, seconds: round((Date.now() - t0) / 1000) };
  out.lines = textLines(out);
  return out;
}

/**
 * Drop a shorter piece whose read words are a whole-word substring of a
 * longer piece up at overlapping or adjacent times on the same vertical band
 * (a fragment of a growing title read alongside its complete title block).
 */
function dropSubWordDuplicates(pieces, step, o) {
  if (pieces.length < 2) return pieces;
  const norm = s => (s ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const toks = pieces.map(p => norm(p.words));
  const drop = new Set();
  for (let i = 0; i < pieces.length; i++) {
    if (toks[i].length < 3 || drop.has(i)) continue;
    const a = pieces[i];
    for (let j = 0; j < pieces.length; j++) {
      if (i === j || drop.has(j) || toks[j].length <= toks[i].length) continue;
      const b = pieces[j];
      const gap = Math.max(a.from, b.from) - Math.min(a.to, b.to);
      if (gap > step * (o.miss + 0.01)) continue;
      const oy = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
      if (oy < 0.5 * Math.min(a.box.h, b.box.h)) continue;
      if (` ${toks[j]} `.includes(` ${toks[i]} `)) { drop.add(i); break; }
    }
  }
  return drop.size ? pieces.filter((_, i) => !drop.has(i)) : pieces;
}

const round = x => Math.round(x * 1000) / 1000;

/** The lines of one block take one kind: caption if any is one, else the first line's. */
function sameKind(pieces) {
  const by = new Map();
  for (const p of pieces) if (p.block != null) { if (!by.has(p.block)) by.set(p.block, []); by.get(p.block).push(p); }
  for (const ms of by.values()) {
    const kind = ms.some(m => m.kind === 'caption') ? 'caption' : ms.some(m => m.kind === 'mark') && ms.every(m => m.kind === 'mark') ? 'mark' : ms[0].kind;
    for (const m of ms) m.kind = kind;
  }
}

/**
 * Pieces grouped into blocks to be read together: two pieces join when they
 * are up at the same time, overlap across by half the narrower one, and the
 * gap between them is at most one and a half times the taller one's height
 * (a caption's second line sits about one line's height under the first). Each block is
 * { members, _t (a time all members are up), _cells (the union box, in
 * cells), seconds }; a piece alone is a block of one.
 */
export function textBlocks(pieces) {
  const parent = pieces.map((_, i) => i);
  const root = i => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = pieces[i], b = pieces[j], A = a._cells, B = b._cells;
    const t0 = Math.max(a.from, b.from), t1 = Math.min(a.to, b.to);
    if (t1 - t0 <= 0) continue;
    const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    const gap = Math.max(A.y, B.y) - Math.min(A.y + A.h, B.y + B.h);
    if (ox >= 0.5 * Math.min(A.w, B.w) && gap <= 1.5 * Math.max(A.h, B.h)) parent[root(j)] = root(i);
  }
  const groups = new Map();
  pieces.forEach((p, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); });
  return [...groups.values()].map(members => {
    if (members.length === 1) { const p = members[0]; return { members, _t: p._t, _cells: p._cells, seconds: p.seconds }; }
    const t0 = Math.max(...members.map(m => m.from)), t1 = Math.min(...members.map(m => m.to));
    // A time every member is up, when there is one (the middle of it); else
    // the longest member's own.
    const longest = members.reduce((p, q) => (q.seconds > p.seconds ? q : p));
    const x0 = Math.min(...members.map(m => m._cells.x)), y0 = Math.min(...members.map(m => m._cells.y));
    const x1 = Math.max(...members.map(m => m._cells.x + m._cells.w)), y1 = Math.max(...members.map(m => m._cells.y + m._cells.h));
    return { members: members.sort((p, q) => p._cells.y - q._cells.y), _t: t1 > t0 ? (t0 + t1) / 2 : longest._t, _cells: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, seconds: longest.seconds };
  });
}

function cropOf(ch, W, H, x0, y0, x1, y1) {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  const w = x1 - x0, h = y1 - y0;
  const c = Buffer.alloc(w * h);
  if (ch.rgb) {
    const { rgb, c: k } = ch;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c[y * w + x] = rgb[((y0 + y) * W + x0 + x) * 3 + k];
  } else {
    for (let y = 0; y < h; y++) {
      const start = (y0 + y) * W + x0;
      c.set(ch.subarray(start, start + w), y * w);
    }
  }
  return { g: c, w, h };
}

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const pct = x => `${Math.round(x * 100)}%`;

/** summary.md lines for a text read. */
export function textLines(r) {
  if (r.error) return [`- on-screen text: not read, ${r.error}`];
  const shown = r.pieces.filter(p => p.kind !== 'mark');
  const marks = r.pieces.length - shown.length;
  if (!shown.length) return [`- on-screen text: none found${marks ? ` (a corner mark up throughout)` : ''}`];
  const kinds = Object.entries(r.counts).map(([k, n]) => `${n} ${k}${n > 1 ? (k === 'lower third' ? 's' : k.endsWith('s') ? '' : 's') : ''}`).join(', ');
  const head = `- on-screen text: up ${pct(r.share)} of the time, first at ${stamp(r.firstAt)}; ${kinds}; covers ${pct(r.coverage.mean)} of the frame while up (most ${pct(r.coverage.max)})`
    + (r.captions ? `; burned-in captions, ${r.captionCount} of them, up ${pct(r.captionShare)} of the time` : '')
    + (marks ? `; a corner mark up throughout` : '')
    + (r.reader ? '' : r.readerFailed ? '; words not read: the reader did not answer' : '; words not read (no reader: macOS Vision, or Tesseract on PATH)');
  const lines = [head];
  if (r.reader) {
    // The lines of one block carry its words each: said once, at the first.
    const seen = new Set(), worded = shown.filter(p => p.words && (p.block == null || (!seen.has(p.block) && seen.add(p.block))));
    const said = worded.slice(0, 12).map(p => `${stamp(p.from)} "${p.words}"`);
    if (said.length) lines.push(`- words on screen (${r.reader}): ${said.join('; ')}${worded.length > 12 ? '; …' : ''}`);
  }
  return lines;
}

/** design.json's `text`: the numbers and the pieces, no lines. */
export function textOut(r) {
  if (!r) return null;
  if (r.error) return { error: r.error };
  const { lines, ...rest } = r;
  return rest;
}
