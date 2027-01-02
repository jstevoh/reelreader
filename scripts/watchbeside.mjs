/**
 * Beside: do a clip's colour and detail hold up next to another clip, such as
 * a real light show of its kind (`reelreader beside <clip> <show>`, PLAN R-394).
 *
 * What was asked. Two people judged six silent pairs, one of our looks against
 * a real show of the same kind, each cut to the show's own size and frame rate.
 * Where ours lost, colour and detail were the reasons four times in five, and
 * the notes said how: "A has a lot more contrast and interesting shapes. B is
 * a bit washed out and muddy", and of a close-up, "needs more defined details -
 * it's blurry". No read said so. The design read called the washed-out look
 * very colourful (colourfulness 86 against the show's 84, 97% of the frame
 * coloured against 65%): a pastel is colourful by that measure. Its tones ran
 * from 0.33 to 0.59 of full where the show's ran from 0.04 to 0.80, which the
 * read printed as two numbers among forty and no report set against anything.
 *
 * What it does. A few moments of each clip, two frames each, 480 wide, in
 * Oklab (lightness and two colour axes in which equal steps look about equal).
 * Five measures of colour and three of detail, each a plain property of the
 * picture, and each set beside the other clip's:
 *
 *   range     tonal range: from the darkest tone to the lightest (2nd to 98th
 *             percentile of lightness). Washed out is a short range with the
 *             blacks raised.
 *   chroma    how strong the colour is where the picture is lit.
 *   hues      how many hues it has, as an effective number: 12 equal hues
 *             count 12, one hue with a trace of another barely over 1.
 *             Reported both pooled over the whole clip (`hues`) and as the
 *             median per moment (`huesMoment`).
 *   contrast  how far each place differs from its surroundings (a fiftieth of
 *             the width around), in colour and light together: areas that
 *             stand apart, against areas that melt into each other.
 *   coloured  the share of the whole frame that is strongly coloured. A mostly
 *             black picture has little, however strong its colours.
 *   amount    fine detail, about a hundredth of the width across and less,
 *             measured in colour as well as light (a red rim on purple at the
 *             same lightness is detail to the eye), and counted only as far as
 *             the next frame has it too: grain and codec noise are new in
 *             every frame.
 *   cover     the share of the frame, in tiles a twentieth of the width, that
 *             holds such detail.
 *   edge      how wide its edges are, in pixels at 480 wide. Where the slope
 *             peaks, it is measured at two sizes of blur; a hard edge loses
 *             half its slope from one to the other, a soft one hardly any,
 *             and the edge's own width follows from the ratio. A step blurred
 *             by 1, 2 and 4 px reads 1.0, 1.8 and 3.2.
 *
 * A measure is clearly behind or ahead when it differs by `step` times (1.25
 * by default, a rule of thumb, not a fitted threshold). Colour, and detail,
 * "falls short" when more of its measures are clearly behind than ahead,
 * is "ahead" the other way round, "mixed" when they balance, and "holds"
 * when none differs clearly. The line names each measure that is behind in the
 * words the notes used, with both numbers.
 *
 * On the six judged pairs (docs/beside.md has the table): in the three that
 * both judges gave to the show, colour was a reason and colour falls short: by
 * tonal range, hues and contrast in the look called washed out (tones from
 * 0.44 to 0.73 of full against 0.15 to 0.89) and in the close-up, and by hues
 * alone in the third (1.6 hues against 7.9). Where detail was a reason, detail
 * falls short in both, on all three measures (edges 1.7 px against 0.8 for the
 * look called blurry). Where ours won or drew, colour is ahead or mixed, with
 * one miss on detail: an old film of fine bubbles measures more detail than
 * the look that beat it, and both judges gave detail as a reason for ours.
 *
 * What it is not. It does not say which clip is better, and it is not fitted
 * to anyone's picks: an earlier model of one person's picks did no better than
 * a coin (R-305). It says in which plain properties one picture is short of
 * another. The amount of fine detail and how much of the frame has it are
 * contrasts, so a washed-out picture has less of both for that reason; edge
 * width does not move with colour. Two clips that differ in size or sharpness
 * of file differ in detail for that reason alone, so it says when the two
 * files are not the same size. Hues are reported both pooled over the whole
 * clip (`hues`) and per moment (`huesMoment`), and comparisons use the
 * per-moment count whenever more than one moment was read so a show edited
 * from several single-hue shots does not outcount a single take; the output
 * says which count was used and why.
 * Heavy speckle that is new in every frame is separated using the next frame
 * (both for fine detail and for edges, R-395), though speckle that stays the
 * same or moves further than `shift` pixels between frames still counts as the
 * picture. Movement, shapes and whether a look answers the music are other
 * reads'.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineWeights } from './watchweights.mjs';
import { detectAutocrop } from './watchfootage.mjs';
import { hdrPlan, tonePre, late } from './watchhdr.mjs';

export const BESIDE_W = 480;
const COLS = 20, HUE_BINS = 12;
export const besideWeights = defineWeights('beside', {
  moments: 10, step: 1.25,
  // Oklab lightness over which a pixel is lit, chroma over which it has a hue at all and over which it is strongly coloured.
  lit: 0.2, tinted: 0.04, coloured: 0.12,
  // Greyed: lit, not bright, and nearly colourless. Said, not counted, when ours has this much more of it.
  grey: 0.05, bright: 0.85, greyMore: 0.08,
  // A tile's fine contrast over which it holds detail; how far detail may travel to the next frame, and how alike noise is at the best of those tries.
  detail: 0.008, shift: 3, chance: 0.3,
  // Blacks are raised when the darkest tone is over this.
  raised: 0.25,
  // Hues are counted only in a clip with at least this share of its frame strongly coloured: a nearly colourless film has no palette to count.
  palette: 0.05,
  // The least each measure is compared at, so nothing is "ten times more" than almost nothing.
  // An edge under half a pixel is as sharp as a picture this size can show (a hard step reads 0.4 to 0.6 px), so no edge is sharper than that.
  floors: { range: 0.05, chroma: 0.01, hues: 1, contrast: 0.005, coloured: 0.02, amount: 0.001, cover: 0.03, edge: 0.5 },
});

/** sRGB bytes to Oklab: three Float32Arrays (lightness 0 to 1, a, b). */
export function oklab(px, n) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 3) {
    const r = LIN[px[p]], g = LIN[px[p + 1]], b = LIN[px[p + 2]];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    L[i] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s; A[i] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; B[i] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  return [L, A, B];
}
const LIN = Float32Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

const kernels = new Map();
function blur(src, W, H, s) {
  if (!kernels.has(s)) { const r = Math.ceil(3 * s), k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))); const t = k.reduce((a, b) => a + b); kernels.set(s, k.map(v => v / t)); }
  const k = kernels.get(s), r = k.length >> 1, a = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let i = -r; i <= r; i++) { const p = x + i; v += k[i + r] * src[y * W + (p < 0 ? 0 : p >= W ? W - 1 : p)]; } a[y * W + x] = v; }
  for (let i = -r; i <= r; i++) { const f = k[i + r]; for (let y = 0; y < H; y++) { const p = Math.min(H - 1, Math.max(0, y + i)) * W, o = y * W; for (let x = 0; x < W; x++) b[o + x] += f * a[p + x]; } }
  return b;
}
const pct = (v, q) => { const s = Float32Array.from(v).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };
const median = v => { const s = v.filter(x => x != null && Number.isFinite(x)).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const effectiveHues = hue => {
  const sum = hue.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return null;
  let h = 0;
  for (const v of hue) if (v > 0) h -= (v / sum) * Math.log(v / sum);
  return Math.exp(h);
};

/**
 * One moment: a frame and the one after it (RGB bytes, `next` may be null).
 * Returns the frame's measures and its hue histogram (chroma in each of 12 hues).
 */
export function besideFrame(px, next, W, H, o = besideWeights()) {
  const n = W * H, lab = oklab(px, n), [L, A, B] = lab;
  const p2 = pct(L, 0.02), p98 = pct(L, 0.98), hue = new Float64Array(HUE_BINS);
  let lit = 0, csum = 0, strong = 0, grey = 0;
  for (let i = 0; i < n; i++) {
    const c = Math.hypot(A[i], B[i]);
    if (c > o.coloured) strong++;
    if (c > o.tinted) hue[Math.min(HUE_BINS - 1, Math.floor(((Math.atan2(B[i], A[i]) / (2 * Math.PI) + 1) % 1) * HUE_BINS))] += c;
    if (L[i] > o.lit) { lit++; csum += c; if (c < o.grey && L[i] < o.bright) grey++; }
  }
  // Each place against its surroundings, a fiftieth of the width around.
  const wide = lab.map(c => blur(c, W, H, Math.max(2, W / 50))), b1 = lab.map(c => blur(c, W, H, 1)), b2 = lab.map(c => blur(c, W, H, 2));
  let contrast = 0;
  const fine = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    contrast += Math.hypot(L[i] - wide[0][i], A[i] - wide[1][i], B[i] - wide[2][i]);
    fine[i] = Math.hypot(L[i] - b2[0][i], A[i] - b2[1][i], B[i] - b2[2][i]);
  }
  // How much of the fine detail the next frame has too, tile by tile, across all three Oklab axes at the best small shift.
  // Multiplying an amplitude by a variance correlation (which drops as signal^2 / (signal^2 + noise^2)) hides real detail
  // under heavy new speckle, so once a tile clears `chance` we subtract the tile's frame-to-frame noise variance from
  // the aligned frame average instead: exact when there is no noise, and unbiased for the signal under heavy speckle.
  const lab2 = next ? oklab(next, n) : null;
  const nb1 = lab2 ? lab2.map(c => blur(c, W, H, 1)) : null, nb2 = lab2 ? lab2.map(c => blur(c, W, H, 2)) : null;
  const r1 = lab2 ? lab.map((ch, c) => { const d = new Float32Array(n), s = b2[c]; for (let i = 0; i < n; i++) d[i] = ch[i] - s[i]; return d; }) : null;
  const r2 = lab2 ? lab2.map((ch, c) => { const d = new Float32Array(n), s = nb2[c]; for (let i = 0; i < n; i++) d[i] = ch[i] - s[i]; return d; }) : null;
  const T = W / COLS, rows = Math.max(1, Math.round(H / T)), tileCount = rows * COLS;
  const tileDx = lab2 ? new Int8Array(tileCount) : null, tileDy = lab2 ? new Int8Array(tileCount) : null, tileEdgeR = lab2 ? new Float32Array(tileCount) : null;
  let amount = 0, holds = 0, tiles = 0, heldSum = 0, heldW = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    const x0 = Math.floor(c * T), x1 = Math.floor((c + 1) * T), y0 = Math.floor((r * H) / rows), y1 = Math.floor(((r + 1) * H) / rows), ti = r * COLS + c;
    let f = 0, m = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { f += fine[y * W + x]; m++; }
    f /= m;
    let held = 1, detail = f, fdx = 0, fdy = 0, matched = false;
    if (lab2 && f > 1e-4) {
      let best = 0;
      for (let dy = -o.shift; dy <= o.shift; dy++) for (let dx = -o.shift; dx <= o.shift; dx++) {
        let ab = 0, aa = 0, bb = 0;
        for (let y = Math.max(y0, -dy); y < Math.min(y1, H - dy); y++) for (let x = Math.max(x0, -dx); x < Math.min(x1, W - dx); x++) {
          const i = y * W + x, j = i + dy * W + dx;
          for (let ch = 0; ch < 3; ch++) { const u = r1[ch][i], v = r2[ch][j]; ab += u * v; aa += u * u; bb += v * v; }
        }
        const k = ab / Math.sqrt(aa * bb + 1e-12); if (k > best) { best = k; fdx = dx; fdy = dy; }
      }
      held = Math.max(0, (best - o.chance) / (1 - o.chance));
      heldSum += held * f; heldW += f;
      if (held > 0) {
        matched = true;
        // Half the frame difference carries the same noise variance as the frame average, without the persistent detail.
        let nf = 0, fc = 0, wS = 0;
        for (let y = Math.max(y0, -fdy); y < Math.min(y1, H - fdy); y++) for (let x = Math.max(x0, -fdx); x < Math.min(x1, W - fdx); x++) {
          const i = y * W + x, j = i + fdy * W + fdx;
          nf += 0.25 * ((r1[0][i] - r2[0][j]) ** 2 + (r1[1][i] - r2[1][j]) ** 2 + (r1[2][i] - r2[2][j]) ** 2); fc++;
        }
        nf /= fc;
        for (let y = Math.max(y0, -fdy); y < Math.min(y1, H - fdy); y++) for (let x = Math.max(x0, -fdx); x < Math.min(x1, W - fdx); x++) {
          const i = y * W + x, j = i + fdy * W + fdx;
          wS += Math.sqrt(Math.max(0, 0.25 * ((r1[0][i] + r2[0][j]) ** 2 + (r1[1][i] + r2[1][j]) ** 2 + (r1[2][i] + r2[2][j]) ** 2) - nf));
        }
        detail = wS / fc;
      } else detail = 0;
    }
    if (lab2) {
      // Edge persistence is measured on the wider blur's slopes, so blurred pictures with little fine residual still keep
      // their real edges while flat noisy tiles (whose smoothed slopes correlate by chance less than a sharp residual) drop out.
      const step = x1 - x0 >= 6 && y1 - y0 >= 6 ? 2 : 1;
      const edgeCorr = (dx, dy) => {
        let ab = 0, aa = 0, bb = 0;
        for (let y = Math.max(y0, 1, 1 - dy); y < Math.min(y1, H - 1, H - 1 - dy); y += step) {
          for (let x = Math.max(x0, 1, 1 - dx); x < Math.min(x1, W - 1, W - 1 - dx); x += step) {
            const i = y * W + x, j = i + dy * W + dx;
            for (let ch = 0; ch < 3; ch++) {
              const gx1 = b2[ch][i + 1] - b2[ch][i - 1], gy1 = b2[ch][i + W] - b2[ch][i - W];
              const gx2 = nb2[ch][j + 1] - nb2[ch][j - 1], gy2 = nb2[ch][j + W] - nb2[ch][j - W];
              ab += gx1 * gx2 + gy1 * gy2; aa += gx1 * gx1 + gy1 * gy1; bb += gx2 * gx2 + gy2 * gy2;
            }
          }
        }
        return ab / Math.sqrt(aa * bb + 1e-12);
      };
      let eBest = 0, eDx = fdx, eDy = fdy;
      if (matched) eBest = edgeCorr(fdx, fdy);
      else for (let dy = -o.shift; dy <= o.shift; dy++) for (let dx = -o.shift; dx <= o.shift; dx++) {
        const k = edgeCorr(dx, dy); if (k > eBest) { eBest = k; eDx = dx; eDy = dy; }
      }
      tileEdgeR[ti] = eBest; tileDx[ti] = eDx; tileDy[ti] = eDy;
    }
    tiles++; amount += detail; if (detail > o.detail) holds++;
  }
  const heldMean = heldW ? heldSum / heldW : null;
  // The picture's edges, at two sizes of blur. An edge is where the slope is at its peak across itself (no steeper
  // to either side along the way it climbs): measured on its flanks, a hard edge reads soft, since the wider blur
  // spreads the slope there. Peaks are found in the wider blur, where grain and codec noise have mostly gone and
  // would otherwise be the sharpest thing in the picture; of them the steeper half are its edges, the rest ripples.
  // With a next frame, each peak is weighted by how well its tile's wider-blur slopes persist (above the midpoint
  // between `chance` and 1, since smoothing leaves fewer independent pixels in a tile than the fine residual has).
  // When fine detail is nearly unchanged between frames, the linear slope sum is kept so persistent texture keeps
  // its reading; when new speckle is present, even light noise inflates the sharper blur's linear sum and pushes
  // hard edges to 0 px, so the aligned cross-gradient dot product is used to cancel zero-mean noise instead.
  const g1 = new Float32Array(n), g2 = new Float32Array(n), across = new Uint8Array(n);
  const d1 = lab2 ? new Float32Array(n) : null, d2 = lab2 ? new Float32Array(n) : null, wArr = lab2 ? new Float32Array(n) : null;
  const barR = (1 + o.chance) / 2;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (!lab2) {
      let s1 = 0, sx = 0, sy = 0;
      for (let c = 0; c < 3; c++) {
        const dx = b2[c][i + 1] - b2[c][i - 1], dy = b2[c][i + W] - b2[c][i - W];
        sx += dx * dx; sy += dy * dy; s1 += (b1[c][i + 1] - b1[c][i - 1]) ** 2 + (b1[c][i + W] - b1[c][i - W]) ** 2;
      }
      g1[i] = Math.sqrt(s1); g2[i] = Math.sqrt(sx + sy); across[i] = sx >= sy ? 1 : 0;
    } else {
      const ti = Math.min(rows - 1, Math.floor((y * rows) / H)) * COLS + Math.min(COLS - 1, Math.floor((x * COLS) / W));
      if (tileEdgeR[ti] <= barR) continue;
      const x2 = x + tileDx[ti], y2 = y + tileDy[ti];
      if (x2 < 1 || x2 >= W - 1 || y2 < 1 || y2 >= H - 1) continue;
      const j = y2 * W + x2;
      let s1 = 0, s2 = 0, q1 = 0, ax = 0, ay = 0;
      for (let c = 0; c < 3; c++) {
        const gx1 = b1[c][i + 1] - b1[c][i - 1], gy1 = b1[c][i + W] - b1[c][i - W];
        const gx2 = nb1[c][j + 1] - nb1[c][j - 1], gy2 = nb1[c][j + W] - nb1[c][j - W];
        s1 += gx1 * gx2 + gy1 * gy2; q1 += gx1 * gx1 + gy1 * gy1;
        const hx1 = b2[c][i + 1] - b2[c][i - 1], hy1 = b2[c][i + W] - b2[c][i - W];
        const hx2 = nb2[c][j + 1] - nb2[c][j - 1], hy2 = nb2[c][j + W] - nb2[c][j - W];
        s2 += hx1 * hx2 + hy1 * hy2;
        const mx = (hx1 + hx2) * 0.5, my = (hy1 + hy2) * 0.5;
        ax += mx * mx; ay += my * my;
      }
      d1[i] = s1; d2[i] = s2; g1[i] = Math.sqrt(q1); g2[i] = Math.sqrt(ax + ay); across[i] = ax >= ay ? 1 : 0;
      wArr[i] = (tileEdgeR[ti] - barR) / (1 - barR);
    }
  }
  const peaks = [];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, d = across[i] ? 1 : W;
    if (g2[i] > 1e-3 && g2[i] >= g2[i - d] && g2[i] > g2[i + d]) peaks.push(i);
  }
  let ratio2 = null;
  if (peaks.length) {
    const bar = pct(peaks.map(i => g2[i]), 0.5);
    if (!lab2) {
      let t1 = 0, t2 = 0; for (const i of peaks) if (g2[i] >= bar) { t1 += g1[i]; t2 += g2[i]; }
      ratio2 = t2 > 0 ? (t1 / t2) ** 2 : null;
    } else if (heldMean == null || heldMean >= 0.9) {
      let t1 = 0, t2 = 0;
      for (const i of peaks) if (g2[i] >= bar) {
        const w = wArr[i];
        let q2 = 0;
        for (let c = 0; c < 3; c++) q2 += (b2[c][i + 1] - b2[c][i - 1]) ** 2 + (b2[c][i + W] - b2[c][i - W]) ** 2;
        t1 += g1[i] * w; t2 += Math.sqrt(q2) * w;
      }
      ratio2 = t2 > 0 ? (t1 / t2) ** 2 : null;
    } else {
      let c1 = 0, c2 = 0;
      for (const i of peaks) if (g2[i] >= bar) { const w = wArr[i]; c1 += d1[i] * w; c2 += d2[i] * w; }
      ratio2 = c2 > 0 && c1 > 0 ? c1 / c2 : null;
    }
  }
  // A step blurred by s keeps a slope of 1 / sqrt(s^2 + b^2) under a blur of b, so the ratio of the two slopes gives
  // s. Taking the slope across two pixels blurs a little more (a third of a pixel, squared), which is added to both.
  const B1 = 1 + 1 / 3, B2 = 4 + 1 / 3;
  const edge = ratio2 == null ? null : ratio2 >= B2 / B1 ? 0 : ratio2 <= 1 ? W / 50 : Math.min(W / 50, Math.sqrt((B2 - ratio2 * B1) / (ratio2 - 1)));
  return {
    range: p98 - p2, dark: p2, light: p98, chroma: lit ? csum / lit : 0, coloured: strong / n, grey: lit ? grey / lit : 0, lit: lit / n,
    contrast: contrast / n, amount: amount / tiles, cover: holds / tiles, held: heldMean, edge, hue,
  };
}

/** The moments together: the median of each measure, and hues both pooled and per moment. */
export function besideOf(list, o = besideWeights()) {
  if (!list.length) return null;
  const hue = new Float64Array(HUE_BINS); for (const f of list) f.hue.forEach((v, i) => { hue[i] += v / list.length; });
  const out = { moments: list.length };
  for (const k of ['range', 'dark', 'light', 'chroma', 'coloured', 'grey', 'lit', 'contrast', 'amount', 'cover', 'held', 'edge']) out[k] = median(list.map(f => f[k]));
  // Pooled hues count every hue seen anywhere in the clip; huesMoment is the median over moments
  // with enough strong colour, so an edited clip of single-hue shots reads 1 a moment beside 4 pooled.
  const hasPalette = out.coloured >= o.palette;
  out.hues = hasPalette ? effectiveHues(hue) : null;
  out.huesMoment = hasPalette ? median(list.map(f => (f.coloured >= o.palette ? effectiveHues(f.hue) : null))) : null;
  return out;
}

// What each measure is called when ours has less of it, and when it has more.
const MEASURES = {
  colour: [
    { key: 'range', less: 'a shorter tonal range', more: 'a longer tonal range' },
    { key: 'chroma', less: 'weaker colour', more: 'stronger colour' },
    { key: 'hues', less: 'fewer hues', more: 'more hues' },
    { key: 'contrast', less: 'less contrast between neighbouring areas', more: 'more contrast between neighbouring areas' },
    { key: 'coloured', less: 'less of the frame strongly coloured', more: 'more of the frame strongly coloured', share: true },
  ],
  detail: [
    { key: 'amount', less: 'less fine detail', more: 'more fine detail' },
    { key: 'cover', less: 'fine detail in less of the frame', more: 'fine detail in more of the frame', share: true },
    // Wider is worse: the ratio is turned over, so that under 1 is always behind.
    { key: 'edge', less: 'softer edges', more: 'sharper edges', lower: true, unit: ' px' },
  ],
};
const VERDICT = { short: 'falls short', ahead: 'is ahead', mixed: 'is mixed', holds: 'holds' };

/**
 * Two clips' measures (from `besideOf`) set side by side: for colour and for
 * detail, each measure's two values, how many times more or less ours has, in
 * steps, and a verdict.
 */
export function besideCompare(ours, show, o = besideWeights()) {
  const out = { lines: [] };
  const num = (m, v) => (v == null ? 'none' : m.share ? `${Math.round(100 * v)}%` : `${v.toFixed(v < 0.1 ? 3 : 2)}${m.unit ?? ''}`);
  // Compare hues per moment whenever multiple moments were read and both sides have them, so cuts across
  // single-hue shots do not inflate the count against a single take. With one moment each, pooled matches
  // per-moment; when a caller omits huesMoment, fall back to pooled and say so.
  const bothHaveMoment = ours.huesMoment !== undefined && show.huesMoment !== undefined;
  const useMoment = bothHaveMoment && ((ours.moments ?? 1) > 1 || (show.moments ?? 1) > 1);
  const huesKey = useMoment ? 'huesMoment' : 'hues';
  const huesWhy = useMoment
    ? 'multiple moments were read, so cuts across shots do not add hues'
    : bothHaveMoment
      ? 'each clip has only one moment, so pooled and per-moment match'
      : 'per-moment hue counts were not given';
  for (const [dim, list] of Object.entries(MEASURES)) {
    const measures = [], skipped = [];
    for (const m of list) {
      const isHues = m.key === 'hues';
      const a = isHues ? ours[huesKey] : ours[m.key], b = isHues ? show[huesKey] : show[m.key];
      // A flat picture has no edge to measure, a nearly colourless one no hues to count: said, and left out of the count.
      if (a == null || b == null) { skipped.push(`${isHues ? 'hues' : 'edges'} not compared: ${a == null ? ours.file ?? 'the clip' : show.file ?? 'the show'} has ${isHues ? 'almost no strong colour' : 'no edge to measure'}`); continue; }
      const fa = Math.max(a, o.floors[m.key]), fb = Math.max(b, o.floors[m.key]), ratio = m.lower ? fb / fa : fa / fb, steps = Math.log(ratio) / Math.log(o.step);
      const label = isHues && useMoment ? (steps < 0 ? 'fewer hues per moment' : 'more hues per moment') : (steps < 0 ? m.less : m.more);
      measures.push({ key: m.key, ours: a, show: b, ratio, steps, clear: steps <= -1 ? 'behind' : steps >= 1 ? 'ahead' : null, say: `${label}: ${num(m, a)} against ${num(m, b)}`, ...(isHues ? { used: huesKey } : {}) });
    }
    const behind = measures.filter(m => m.clear === 'behind'), ahead = measures.filter(m => m.clear === 'ahead');
    const verdict = behind.length > ahead.length ? 'short' : ahead.length > behind.length ? 'ahead' : behind.length ? 'mixed' : 'holds';
    const notes = [...skipped];
    let huesMeta;
    if (dim === 'colour') {
      const r = behind.find(m => m.key === 'range');
      // Washed out is a short range that does not reach black; said in those words, with where the tones run.
      if (r) r.say = `${ours.dark > o.raised && ours.dark > show.dark ? 'washed out beside it' : 'a shorter tonal range'}: tones from ${ours.dark.toFixed(2)} to ${ours.light.toFixed(2)} of full against ${show.dark.toFixed(2)} to ${show.light.toFixed(2)}`;
      if (ours.grey - show.grey >= o.greyMore) notes.push(`more of it greyed: ${Math.round(100 * ours.grey)}% of the lit picture is nearly colourless against ${Math.round(100 * show.grey)}%`);
      const h = measures.find(m => m.key === 'hues');
      const pooled = { ours: ours.hues ?? null, show: show.hues ?? null }, moment = { ours: ours.huesMoment ?? null, show: show.huesMoment ?? null };
      if (h) {
        const fmt = v => (v == null ? 'none' : v.toFixed(2));
        if (useMoment) {
          const counts = h.clear ? `pooled ${fmt(pooled.ours)} against ${fmt(pooled.show)}` : `${fmt(h.ours)} against ${fmt(h.show)}; pooled ${fmt(pooled.ours)} against ${fmt(pooled.show)}`;
          notes.push(`hues compared per moment (${counts}), since ${huesWhy}`);
        } else {
          notes.push(`hues compared pooled${h.clear ? '' : ` (${fmt(h.ours)} against ${fmt(h.show)})`}, since ${huesWhy}`);
        }
        huesMeta = { used: huesKey, why: huesWhy, pooled, moment };
      } else {
        huesMeta = { used: null, why: skipped.find(s => s.startsWith('hues not compared')) ?? 'hues not compared', pooled, moment };
      }
    }
    out[dim] = { verdict, behind: behind.length, ahead: ahead.length, of: measures.length, measures, notes, ...(huesMeta ? { hues: huesMeta } : {}) };
    const cap = s => s[0].toUpperCase() + s.slice(1);
    const parts = [`${dim} ${VERDICT[verdict]}${measures.length ? ` (behind on ${behind.length} of ${measures.length}, ahead on ${ahead.length})` : ''}.`,
      ...behind.sort((x, y) => x.steps - y.steps).map(m => `${cap(m.say)}.`), ...notes.map(s => `${cap(s)}.`),
      ...(ahead.length ? [`Ahead: ${ahead.sort((x, y) => y.steps - x.steps).map(m => m.say).join('; ')}.`] : [])];
    out.lines.push(`- ${parts.join(' ')}`);
  }
  return out;
}

const probe = (ff, file) => {
  const s = spawnSync(ff, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr ?? '';
  const size = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(s), d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s), fps = /Video:.*?(\d+(?:\.\d+)?) fps/.exec(s) ?? /Video:.*?(\d+(?:\.\d+)?) tbr/.exec(s);
  if (!size) throw new Error(`no video in ${file}`);
  return { tone: tonePre(hdrPlan(ff, s)?.kind), width: +size[1], height: +size[2], duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null, fps: fps ? +fps[1] : null };
};

/** Two frames at a time of a file, RGB, `at` seconds in. */
const pair = ({ ff, input, at, tone, W, H, threads }) => new Promise((resolve, reject) => {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', ...threads, '-ss', at.toFixed(3), '-i', input, '-an', '-sn', '-dn', '-frames:v', '2', '-vf', late(`${tone}scale=${W}:${H}:flags=area,format=rgb24`), '-f', 'rawvideo', 'pipe:1']);
  const parts = []; let err = '';
  p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', d => { err = (err + d).slice(-400); });
  p.on('error', reject); p.on('close', c => (c ? reject(new Error(`ffmpeg exited ${c}: ${err}`)) : resolve(Buffer.concat(parts))));
});

/**
 * A clip's colour and detail: `moments` pairs of frames spread over it (or
 * over `from` to `end`), black bars left out, measured and put together.
 */
export async function besideRead({ ff, input, from = 0, end = null, threads = [] }, o = besideWeights()) {
  const pr = probe(ff, input), W = BESIDE_W, H = Math.max(32, 2 * Math.round((W * pr.height) / pr.width / 2)), N = 3 * W * H;
  const stop = end ?? pr.duration ?? from + 1, n = Math.max(1, Math.min(o.moments, Math.floor((stop - from) * 2))), got = [];
  for (let i = 0; i < n; i++) {
    const b = await pair({ ff, input, at: from + ((i + 0.5) * (stop - from)) / n, tone: pr.tone, W, H, threads });
    if (b.length >= N) got.push([b.subarray(0, N), b.length >= 2 * N ? b.subarray(N, 2 * N) : null]);
  }
  if (!got.length) throw new Error(`no frames read from ${input}`);
  // Black bars are not the picture: a letterboxed show would read darker, less coloured and longer in range than it is.
  const bars = detectAutocrop(got.map(g => g[0]), W, H);
  let cw = W, ch = H, cut = b => b;
  if (bars) {
    const x0 = Math.round(bars.x * W), y0 = Math.round(bars.y * H); cw = Math.max(16, Math.round(bars.w * W)); ch = Math.max(16, Math.round(bars.h * H));
    cut = b => { if (!b) return null; const out = Buffer.alloc(3 * cw * ch); for (let y = 0; y < ch; y++) b.copy(out, 3 * y * cw, 3 * ((y0 + y) * W + x0), 3 * ((y0 + y) * W + x0 + cw)); return out; };
  }
  const read = besideOf(got.map(([a, b]) => besideFrame(cut(a), cut(b), cw, ch, o)), o);
  return { ...read, file: path.basename(input), size: `${pr.width}x${pr.height}`, width: pr.width, height: pr.height, fps: pr.fps, bars: bars ? { top: bars.top, bottom: bars.bottom, left: bars.left, right: bars.right } : null };
}

/** What stops the two files being a fair pair for detail, in words, or nothing. */
export function unmatched(a, b) {
  const notes = [];
  if (Math.max(a.width, b.width) / Math.min(a.width, b.width) > 1.1) notes.push(`the files are not the same size (${a.size} against ${b.size}): both are read ${BESIDE_W} wide, where the larger file can still be the sharper, so detail may differ for that alone`);
  return notes;
}

const USAGE = `usage: reelreader beside <clip> <show> [<show> …] [--json] [--out <file.json>]
  Sets the clip's colour and detail beside each show's: tonal range, strength of colour, hues (per moment and pooled),
  contrast and how much of the frame is coloured; fine detail, how much of the frame has it, edge width.
  For a fair pair, cut the clip to the show's own size and frame rate first.`;

/** `reelreader beside`: returns the exit code (0 when read, 2 on a bad call). */
export async function command(argv, { ff } = {}) {
  const files = []; let json = false, out = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') json = true;
    else if (a === '--out') { out = argv[++i] ?? ''; if (!out || out.startsWith('--')) { console.error('beside: --out needs a file'); return 2; } }
    else if (a.startsWith('--')) { console.error(`beside: unknown option ${a}\n${USAGE}`); return 2; }
    else files.push(a);
  }
  if (files.length < 2) { console.error(USAGE); return 2; }
  const missing = files.find(f => !fs.existsSync(f));
  if (missing) { console.error(`beside: no such file: ${missing}`); return 2; }
  ff ??= (await import('./watch.mjs')).findFfmpeg();
  if (!ff) { console.error('beside: no ffmpeg found'); return 2; }
  try {
    const [ours, ...shows] = await Promise.all(files.map(f => besideRead({ ff, input: f })));
    const pairs = shows.map(show => ({ show, ...besideCompare(ours, show), notes: unmatched(ours, show) }));
    const result = { reelreader: 'beside', clip: ours, pairs: pairs.map(p => ({ show: p.show, colour: p.colour, detail: p.detail, notes: p.notes, lines: p.lines })) };
    if (out) fs.writeFileSync(out, JSON.stringify(result, null, 1) + '\n');
    if (json) console.log(JSON.stringify(result, null, 1));
    else {
      const lines = [];
      for (const p of pairs) lines.push(`${ours.file} beside ${p.show.file}`, ...p.lines, ...p.notes.map(s => `- note: ${s}`), '');
      if (pairs.length > 1) for (const dim of ['colour', 'detail']) lines.push(`${dim}: falls short beside ${pairs.filter(p => p[dim].verdict === 'short').length} of ${pairs.length} shows`);
      console.log(lines.join('\n').trimEnd());
    }
    return 0;
  } catch (e) { console.error(`beside: ${e.message}`); return 2; }
}
