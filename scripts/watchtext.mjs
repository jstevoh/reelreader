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

/**
 * How the frames are decoded and cut into cells: how the read is computed,
 * not where a bar sits, so these stay constants (scripts/watchweights.mjs,
 * "What is not here").
 */
const SIZES = Object.freeze({
  height: 360,      // lines every frame is decoded at
  cell: 6,          // pixels a side of a cell
  readHeight: 720,  // lines the frames a piece is read from are decoded at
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
  gap: 2,           // cells of gap closed along a line (a space between words)
  coarse: true,     // look again at half the size, for big letters (withCoarse)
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
  sameOverlap: 0.5, // (intersection over union of the boxes)...
  sameCellW: 20,    // ...and both boxes at least this many cells wide (a line of words, not a speck of texture)
  minSeen: 2,       // samples a piece needs to count as text
  miss: 1,          // samples a piece may be missed and go on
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
 * The text lines in one grey frame: [{ x, y, w, h } in cells, profile: the
 * signature sameWords compares] with the frame's cell grid { cw, ch }.
 */
export function findLines(g, W, H, o = textNow()) {
  const C = o.cell, cw = Math.floor(W / C), ch = Math.floor(H / C);
  let r = linesAt(g, W, H, C, cw, ch, o.edge, o.contrast, o);
  // A busy picture (noise, foliage, a fractal) is texty almost everywhere at
  // the usual step, and a caption on it joins the texture. Captions on busy
  // ground are drawn with a hard outline or on a bar so they can be read,
  // and so they are found again at a step only such edges reach.
  const busy = r.busy > o.busy;
  if (busy) r = linesAt(g, W, H, C, cw, ch, o.hardEdge, o.hardContrast, o);
  // A busy picture is not looked at again at half the size: its texture,
  // averaged, makes runs of texty cells there too (the zooming fractal of
  // watchtexttest (d) read "text" in every corner).
  return { lines: o.coarse && !busy ? withCoarse(r.lines, g, W, H, o) : r.lines, cw, ch };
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
function withCoarse(lines, g, W, H, o) {
  const w2 = W >> 1, h2 = H >> 1, s = new Uint8Array(w2 * h2), C = o.cell;
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i = 2 * y * W + 2 * x;
    s[y * w2 + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1] + 2) >> 2;
  }
  const cw2 = Math.floor(w2 / C), ch2 = Math.floor(h2 / C);
  let r = linesAt(s, w2, h2, C, cw2, ch2, o.edge, o.contrast, o);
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

function linesAt(g, W, H, C, cw, ch, edge, contrast, o) {
  const texty = new Uint8Array(cw * ch), ex = new Uint8Array(W * H);
  let n = 0;
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    let nx = 0, ny = 0, lo = 255, hi = 0;
    for (let y = cy * C; y < cy * C + C; y++) {
      const row = y * W, up = Math.max(0, y - 1) * W, dn = Math.min(H - 1, y + 1) * W;
      for (let x = cx * C; x < cx * C + C; x++) {
        const v = g[row + x];
        if (v < lo) lo = v; if (v > hi) hi = v;
        const l = g[row + Math.max(0, x - 1)], rr = g[row + Math.min(W - 1, x + 1)];
        if (Math.abs(rr - l) >= edge) { nx++; ex[row + x] = 1; }
        if (Math.abs(g[dn + x] - g[up + x]) >= edge) ny++;
      }
    }
    if (nx >= o.across && ny >= o.down && hi - lo >= contrast) { texty[cy * cw + cx] = 1; n++; }
  }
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
    // The line's signature: strong edges across, counted down each pixel
    // column of its box. The same words keep it whatever moves behind them;
    // the next caption in the same place does not.
    const profile = new Float32Array(w * C);
    for (let y = y0 * C; y < (y1 + 1) * C; y++) for (let x = x0 * C; x < (x1 + 1) * C; x++) profile[x - x0 * C] += ex[y * W + x];
    lines.push({ x: x0, y: y0, w, h, profile });
  }
  return { lines, busy: n / (cw * ch) };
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
export function trackPieces(samples, step, o = textNow()) {
  const open = [], done = [];
  samples.forEach((s, i) => {
    const used = new Set();
    for (const pc of open) {
      let best = -1, bs = 0;
      s.lines.forEach((l, k) => {
        const ov = overlap(pc.last, l);
        if (used.has(k) || ov < 0.3) return;
        let j = sameWords(pc.last, l, o.cell);
        // Coarser where the boxes nearly coincide: the same words grown or
        // faded a little (sameCells says why).
        if (j < o.same && ov >= o.sameOverlap && Math.min(pc.last.w, l.w) >= o.sameCellW) { const c = sameCells(pc.last, l, o.cell); if (c >= o.sameCell) j = o.same * c; }
        if (j >= o.same * o.sameCell && j > bs && (j >= o.same || (ov >= o.sameOverlap && Math.min(pc.last.w, l.w) >= o.sameCellW))) { bs = j; best = k; }
      });
      if (best >= 0) {
        const l = s.lines[best]; used.add(best);
        pc.last = l; pc.lastI = i; pc.seen++; pc.to = s.t + step;
        if (l.w > pc.box.w) { pc.box = { x: l.x, y: l.y, w: l.w, h: l.h }; pc.at = i; }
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
      open.push({ from: before ? Math.min(s.t, before.to) : s.t, to: s.t + step, seen: 1, last: l, lastI: i, box: { x: l.x, y: l.y, w: l.w, h: l.h }, at: i, chain });
    });
    for (const pc of open) if (pc.lastI === i && pc.seen > 1) pc.chain.seen++;
  });
  done.push(...open);
  return done.filter(p => p.seen >= o.minSeen || p.chain.seen >= o.minSeen).sort((a, b) => a.from - b.from)
    .map(({ from, to, seen, box, at }) => ({ from, to, seen, box, at }));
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
    h.performRequestsError($([req]), null);
    const res = req.results, words = [], confs = [];
    for (let i = 0; i < (res ? res.count : 0); i++) {
      const c = res.objectAtIndex(i).topCandidates(1).objectAtIndex(0);
      words.push(c.string.js); confs.push(Math.round(c.confidence * 100));
    }
    out.push(JSON.stringify({ text: words.join(' '), conf: confs.length ? Math.min(...confs) : 0 }));
  }
  return out.join('\\n');
}`;

/** The reader this machine has: 'vision' (macOS), 'tesseract' (on PATH), or null; REELREADER_OCR picks or turns it off. */
export function findReader(env = process.env, platform = process.platform) {
  const want = (env.REELREADER_OCR ?? '').toLowerCase();
  if (want === 'off' || want === 'none') return null;
  if ((want === 'vision' || !want) && platform === 'darwin' && whichBin('osascript', env)) return { kind: 'vision' };
  const t = whichBin('tesseract', env);
  if (t && want !== 'vision') return { kind: 'tesseract', bin: t };
  return null;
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

/** Tesseract on one PNG as a single block: { text, conf } from its TSV, words at minConf and over. */
function tesseract(bin, file, minConf) {
  const r = spawnSync(bin, [file, 'stdout', '-l', tesseractLangs(bin), '--psm', '6', '-c', 'tessedit_create_tsv=1'], { encoding: 'utf8', windowsHide: true, env: tesseractEnv() });
  if (r.status !== 0) return { text: '', conf: 0 };
  const words = [], confs = [];
  for (const line of r.stdout.split(/\r?\n/).slice(1)) {
    const c = line.split('\t');
    if (c.length < 12 || !c[11].trim()) continue;
    const conf = Number(c[10]);
    if (conf >= minConf && /[\p{L}\p{N}]/u.test(c[11])) { words.push(c[11].trim()); confs.push(conf); }
  }
  return { text: words.join(' '), conf: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0 };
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

/**
 * The words of each piece that has a `crop` ({ g, w, h }). Sets `words` on
 * each (a string, '' for none read) and returns the reader's name, or null
 * when there is none (the pieces keep `words: null`).
 */
export function readWords(pieces, { env = process.env, platform = process.platform, o = textNow() } = {}) {
  const reader = findReader(env, platform);
  if (!reader) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reelreader-text-'));
  try {
    const todo = pieces.filter(p => p.crop).sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, o.maxRead);
    // Vision reads the grey crop as it is; Tesseract gets the four binarised
    // pictures (binarised) and the best-trusted reading wins.
    const per = reader.kind === 'vision' ? 1 : 4, files = [];
    todo.forEach((p, i) => {
      const u = upscale(p.crop.g, p.crop.w, p.crop.h, p.crop.h < 60 ? 2 : 1);
      (per === 1 ? [u] : binarised(u)).forEach((img, j) => { const f = path.join(dir, `p${i}-${j}.png`); greyPng(f, img); files.push(f); });
    });
    let reads;
    if (reader.kind === 'vision') {
      const js = path.join(dir, 'vision.js'); fs.writeFileSync(js, VISION_JS);
      const r = spawnSync('osascript', ['-l', 'JavaScript', js, ...files], { encoding: 'utf8', maxBuffer: 1 << 24 });
      if (r.status !== 0) return null;
      reads = r.stdout.trim().split('\n').map(l => { try { const v = JSON.parse(l); return { text: v.conf >= o.minConf ? v.text : '', conf: v.conf }; } catch { return { text: '', conf: 0 }; } });
    } else reads = files.map(f => tesseract(reader.bin, f, o.minConf));
    // Fewer than three letters or digits in all, or a mean confidence under
    // TEXT.minLine, is a reader guessing at a texture, not words: on the made
    // clips every false find read at 29 to 48 and every true line at 77 to 96.
    const enough = r => r.conf >= o.minLine && (r.text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 3;
    todo.forEach((p, i) => {
      const best = reads.slice(i * per, (i + 1) * per).filter(enough).sort((a, b) => b.conf - a.conf)[0];
      p.words = best ? best.text.replace(/\s+/g, ' ').trim() : '';
      p.conf = best ? Math.round(best.conf) : 0;
    });
    return reader.kind;
  } finally { if (env.REELREADER_TEXT_KEEP) process.stderr.write(`text crops kept in ${dir}\n`); else fs.rmSync(dir, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- the whole read

/** Decode grey frames at `rate` a second and call onFrame(g, i, W, H) for each. */
function decodeGrey({ ff, seek, pre = '', rate, height = TEXT.height }, onFrame) {
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf',
      `${pre}setpts=PTS-STARTPTS,fps=${rate},scale=-2:${height}:flags=area,format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1']);
    let err = '', W = 0, buf = Buffer.alloc(0), i = 0;
    p.stderr.on('data', d => {
      err += d;
      if (!W) { const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err); if (m) W = +m[1]; }
    });
    p.stdout.on('data', d => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      if (!W) return;
      const size = W * height;
      while (buf.length >= size) { onFrame(buf.subarray(0, size), i++, W, height); buf = buf.subarray(size); }
    });
    p.on('close', code => (code === 0 ? resolve(i) : reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`))));
  });
}

/**
 * Grey frames at `times` (seconds, absolute; `from` is where the decode
 * starts), `height` lines, in one decode: [{ g, W, H }] in the order asked,
 * null for a time past the end. watchscale's framesAt in grey.
 */
function greyAt({ ff, seek, pre = '', from = 0, times, height }) {
  const rel = times.map(t => Math.max(0, t - from));
  const uniq = [...new Set(rel.map(t => t.toFixed(3)))];
  const sel = anyOf(uniq.map(t => `gte(t,${t})*(lt(prev_t,${t})+isnan(prev_t))`));
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...seek, '-an', '-vf',
      `${pre}setpts=PTS-STARTPTS,select='${sel}',scale=-2:${height}:flags=lanczos,format=gray,showinfo`,
      '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1']);
    const chunks = []; let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}\n${err.slice(-400)}`));
      const m = /Output #0[\s\S]*?Video: rawvideo[^\n]*?(\d{2,5})x(\d{2,5})/.exec(err);
      const W = m ? +m[1] : 0, H = m ? +m[2] : 0, size = W * H;
      const pts = [...err.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.]+)/g)].map(x => Number(x[1]));
      const b = Buffer.concat(chunks), frames = [];
      for (let i = 0; size && i < Math.min(pts.length, Math.floor(b.length / size)); i++) frames.push({ t: pts[i], g: b.subarray(i * size, (i + 1) * size), W, H });
      resolve(rel.map(t => frames.find(f => f.t >= t - 1e-3) ?? null));
    });
  });
}

/**
 * The on-screen text read for one watch. `ff`, `seek`, `pre`, `from`, `span`
 * as watch.mjs decodes with. Returns { pieces, ...textSummary, reader,
 * rate, lines } (lines for summary.md).
 */
export async function textRead({ ff, seek, pre = '', from = 0, span, env = process.env, platform = process.platform, o = textNow() }) {
  const t0 = Date.now(), rate = textRate(span), step = 1 / rate;
  const samples = []; let W = 0, cw = 0, ch = 0;
  await decodeGrey({ ff, seek, pre, rate, height: o.height }, (g, i, w, h) => {
    const f = findLines(g, w, h, o);
    W = w; cw = f.cw; ch = f.ch;
    samples.push({ t: from + i * step, lines: f.lines, cw: f.cw, ch: f.ch });
  });
  const raw = trackPieces(samples, step, o);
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
      p.crop = cropOf(f.g, f.W, f.H, Math.round((b.x * C - mx) * sx), Math.round((b.y * C - my) * sy), Math.round(((b.x + b.w) * C + mx) * sx), Math.round(((b.y + b.h) * C + my) * sy));
    });
    reader = readWords(todo, { env, platform, o });
    for (const bl of blocks) for (const m of bl.members) { m.words = bl.words ?? null; if (bl.conf != null) m.conf = bl.conf; }
  }
  for (const p of pieces) { delete p._t; delete p._cells; }
  const kept = reader ? pieces.filter(p => p.words == null || p.words) : pieces;
  for (const p of pieces) delete p.crop;
  if (reader && kept.length !== pieces.length) { classify(kept, span); sameKind(kept); }
  const times = samples.map(s => s.t);
  const sum = textSummary(kept, times, step, from, span);
  const out = { ...sum, pieces: kept, dropped: pieces.length - kept.length, reader, rate, width: W, seconds: round((Date.now() - t0) / 1000) };
  out.lines = textLines(out);
  return out;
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

function cropOf(g, W, H, x0, y0, x1, y1) {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  const w = x1 - x0, h = y1 - y0;
  const c = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++) g.copy(c, y * w, (y0 + y) * W + x0, (y0 + y) * W + x1);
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
    + (r.reader ? '' : '; words not read (no reader: macOS Vision, or Tesseract on PATH)');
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
