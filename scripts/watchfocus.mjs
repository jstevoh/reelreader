/**
 * Focus over time: pulls off, pulls in and racks (PLAN R-85).
 *
 * Why it exists. The technical-quality read (scripts/watchquality.mjs) keeps
 * one median re-blur ratio over a handful of stills, so a shot that drifts
 * from pin sharp to out of focus reads as "a little soft" with nothing to say
 * that it moved, and a rack focus between foreground and background averages
 * to a flat line. The known-answer reel's `focus-pull` (blur 0 to 4 px over
 * 6 s, whose re-blur ratio rises from about 0.35 to 0.55) went unnoticed.
 *
 * How it measures each sample. On the 320-wide luminance frame `watch.mjs`
 * already builds in its first pass (`cur`, 0 to 1 floats), `focusFrame`
 * computes Crete's re-blur ratio (Crete, Dolmiere, Ladret and Nicolas, 2007,
 * the same 9-pixel box difference ratio as `blurRatio()` in watchquality.mjs),
 * but with a running sum in each direction (one pass across, one pass down,
 * O(1) a pixel instead of O(9)), since a long clip decodes up to 1000
 * samples. Horizontal and vertical ratios are kept apart (`bx`, `by`), both
 * for the whole frame and on an 8×6 grid of blocks, alongside each block's
 * mean neighbour difference (texture strength) and mean luminance (the coarse
 * picture). Pixels covered by the overlay mask are excluded: a running count
 * of masked pixels inside the 9-pixel window drops any pair whose box touches
 * the mask, so a hard-edged logo never bleeds into the blur reading.
 *
 * How it reads each shot. `focusRead` works strictly inside each shot: every
 * `cut` begins a new segment, and `fade` (dissolve) and `title` samples are
 * skipped and split the segment, so a hard cut or dissolve from a sharp shot
 * to a soft one never reads as a focus pull. Within a segment, each series is
 * passed through a 3-sample median (removes single-frame codec glitches) and
 * a short moving average (`smoothSec`), then split into sustained legs with a
 * reversal (zig-zag) rule: a leg only ends once the smoothed curve turns back
 * by `reversal`.
 *
 * Three events are reported as `{ kind, from, to, b0, b1 }`:
 *
 *   pulled off  whole-frame blur rises (sharp to soft)
 *   pulled in   whole-frame blur falls (soft to sharp)
 *   racked      one group of textured blocks softens while another sharpens
 *               over the same span, even if the whole-frame ratio stays flat
 *               (adds `soft`, `sharp` region names and each group's values)
 *
 * Why the guards. Several everyday things move a plain re-blur ratio without
 * a lens ever touching its focus ring:
 *
 *   - A pan or tilt at speed smears motion blur along the travel axis, so one
 *     direction rises while the other stays flat. Requiring both `bx` and
 *     `by` to move together (`minDirRise`, `dirBalance`) rejects it.
 *   - A push in with radial motion blur smears horizontally at the left and
 *     right edges, vertically at the top and bottom, and hardly at all in the
 *     centre. Requiring most textured blocks to agree in *both* directions
 *     (`blockMinRise`, `minAgreeShare`) rejects radial blur too.
 *   - A hard cut or missed jump inside a leg breaks the coarse layout from
 *     one moment to the next. Checking coarse 8×6 luminance correlation
 *     between neighbouring samples about `contSec` apart all through the leg
 *     (`minContCorr`, affine-invariant so a gain ramp or fade passes through)
 *     catches jumps without rejecting true pulls on footage that rearranges
 *     itself over several seconds, such as flowing liquid.
 *   - A push in without motion blur enlarges the picture instead of defocusing
 *     it: a sharp texture spreads out in pixel spacing at the full width
 *     while its half-size re-blur ratio hardly moves (or even drops), whereas
 *     optical defocus moves both scales in the same direction (`minHalfRatio`).
 *     A radial scale change (including a push in with radial motion blur,
 *     whose diagonal corners blur in both directions) also makes a radially
 *     scaled copy of the start frame's 8×6 coarse grid match the end frame
 *     much better than the unscaled grid (`maxZoomGain`, `minZoomCorr`),
 *     working even when no camera track is passed. When `watch.mjs` hands in
 *     the camera track (`camTrack`), any leg whose cumulative scale change
 *     exceeds `maxLogZoom` is rejected too (catching push-ins on soft shots).
 *   - Darkening with clipping (such as subtracting brightness until shadows
 *     crush to black) introduces hard 1-pixel step edges along the clipped
 *     boundary, which lowers Crete's ratio at every scale while crushing mean
 *     gradient strength (`sF`). Real defocus raises blur while lowering `sF`,
 *     and real refocus lowers blur while raising `sF`; legs whose gradient
 *     energy moves strongly in the wrong direction (`maxWrongGradLog`) are
 *     rejected.
 *   - A brightness ramp or fade multiplies luminance uniformly; Crete's ratio
 *     is scale-invariant, and the coarse Pearson correlation is invariant to
 *     affine shifts too.
 *   - Noise, small breathing under `minRise`, held shots and freezes never
 *     build a sustained, agreed leg over the bars.
 *   - Soft-edged shots (PLAN R-344) leave little headroom at full resolution:
 *     the 9-pixel re-blur ratio already sits near saturation (or dips when
 *     8-bit rounding or mild sensor grain dwarfs the soft pixel-to-pixel
 *     gradient). For legs not already covered by a full-size event, when full
 *     size starts at or above `SOFT_FULL_MIN` or half size at or above
 *     `SOFT_HALF_MIN`, `focusRead` tries the same re-blur, isotropy,
 *     continuity, zoom, gradient-direction and per-block agreement checks at
 *     half size (18-pixel effective box) and then quarter size (36-pixel box),
 *     keeping `b0`/`b1` as the full-size ratios and recording `scale`,
 *     `scaleB0` and `scaleB1` on the event.
 *   - Low-contrast or dark clean footage can have few blocks above a fixed
 *     texture bar. Each frame estimates its noise floor from the median of
 *     Immerkaer's 3×3 Laplacian (which cancels linear ramps and ignores sparse
 *     crisp edges), letting the per-block texture bar drop between
 *     `minTexFloor` and `minBlockTex` (`noiseTexMult * noise`) on clean dark
 *     shots while capping at `minBlockTex` so grain never votes as texture.
 *
 * Finding racks without knowing the split. During a rack focus, the spatial
 * spread of blur can stay constant (e.g. left 0.3 → 0.6 while right
 * 0.6 → 0.3). Instead, for each shot the centred per-block blur matrix is
 * projected onto its first principal component (a few steps of power
 * iteration on the tiny 48-block matrix), which aligns automatically with
 * whichever two regions traded sharpness — left/right, top/bottom, centre/
 * edges, or an arbitrary subject/background mask. The same reversal rule
 * finds candidate legs on that projection, and each leg must have enough
 * textured blocks genuinely softening *and* enough genuinely sharpening in
 * both directions, with the coarse scene unchanged.
 *
 * A whole-frame candidate pull that also has a substantial opposing group
 * sharpening (or softening) is classified as a rack rather than a pull, so
 * an asymmetric rack (say a small foreground subject against a larger
 * background) reads as what it is.
 */

import { defineWeights } from './watchweights.mjs';

export const FOCUS_COLS = 8;
export const FOCUS_ROWS = 6;
const GRID_N = FOCUS_COLS * FOCUS_ROWS;
const BOX_R = 4;            // 9-pixel box, matching watchquality.mjs blurRatio()
const BOX_W = BOX_R * 2 + 1;
const SOFT_FULL_MIN = 0.8;  // full-size ratio where soft edges approach saturation
const SOFT_HALF_MIN = 0.6;  // half-size ratio showing a soft scene even under mild grain or codec rounding

/**
 * Bars for focus pulls and racks, adjustable through `weights.focus`
 * (scripts/watchweights.mjs, docs/weights.md). The grid size (8×6) and the
 * 9-pixel Crete box are how the measure is defined, so they stay constants.
 */
export const focusWeights = defineWeights('focus', {
  smoothSec: 0.5,
  reversal: 0.025,
  minRise: 0.08,
  minSec: 0.5,
  minDirRise: 0.04,
  dirBalance: 0.35,
  minBlockTex: 0.008,
  minTexFloor: 0.002,
  noiseTexMult: 2,
  blockMinRise: 0.03,
  minAgreeShare: 0.6,
  contSec: 0.3,
  minContCorr: 0.8,
  minCoarseStd: 0.015,
  minHalfRatio: 0.3,
  maxZoomGain: 0.06,
  minZoomCorr: 0.85,
  maxLogZoom: 0.2,
  maxWrongGradLog: 0.15,
  minRackBlocks: 4,
  minRackShare: 0.15,
  minRackActiveShare: 0.55,
  rackBlockRise: 0.045,
  rackMinSwing: 0.08,
  minBlockPx: 64,
}, 'focus pulls and racks over time (watchfocus.mjs)');

const r2 = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const f2 = v => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2));
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Fast Crete re-blur measure on an 8×6 grid (optionally skipping coarse luminance means on downsampled scales). */
function creteGrid(L, w, h, mask = null, { wantLum = true } = {}) {
  if (!L || w < 12 || h < 12) return null;
  const cols = FOCUS_COLS, rows = FOCUS_ROWS;
  const gN = new Uint32Array(GRID_N);
  const gLum = wantLum ? new Float64Array(GRID_N) : null;
  const gSFx = new Float64Array(GRID_N), gSVx = new Float64Array(GRID_N), gPx = new Uint32Array(GRID_N);
  const gSFy = new Float64Array(GRID_N), gSVy = new Float64Array(GRID_N), gPy = new Uint32Array(GRID_N);
  const bxOf = new Uint8Array(w), byOf = new Uint8Array(h);
  for (let x = 0; x < w; x++) bxOf[x] = Math.min(cols - 1, Math.floor((x * cols) / w));
  for (let y = 0; y < h; y++) byOf[y] = Math.min(rows - 1, Math.floor((y * rows) / h));

  // Unmasked pixel counts (and coarse luminance means for the full-size grid).
  for (let y = 0; y < h; y++) {
    const ro = y * w, gb = byOf[y] * cols;
    for (let x = 0; x < w; x++) {
      const p = ro + x;
      if (mask && mask[p]) continue;
      const gi = gb + bxOf[x];
      if (gLum) gLum[gi] += L[p];
      gN[gi]++;
    }
  }

  let sFx = 0, sVx = 0, nPx = 0;
  let sFy = 0, sVy = 0, nPy = 0;
  const invW = 1 / BOX_W;

  // Horizontal pass: running 9-pixel box sum along each row.
  const rowB = new Float64Array(w);
  const rowM = mask ? new Uint8Array(w) : null;
  for (let y = 0; y < h; y++) {
    const ro = y * w, gb = byOf[y] * cols;
    let sum = 0, mc = 0;
    for (let k = -BOX_R; k <= BOX_R; k++) {
      const idx = ro + clamp(k, 0, w - 1);
      sum += L[idx];
      if (mask && mask[idx]) mc++;
    }
    rowB[0] = sum * invW;
    if (rowM) rowM[0] = mc;
    for (let x = 1; x < w; x++) {
      const addIdx = ro + (x + BOX_R < w ? x + BOX_R : w - 1);
      const subIdx = ro + (x - BOX_R - 1 >= 0 ? x - BOX_R - 1 : 0);
      sum += L[addIdx] - L[subIdx];
      rowB[x] = sum * invW;
      if (mask) {
        if (mask[addIdx]) mc++;
        if (mask[subIdx]) mc--;
        rowM[x] = mc;
      }
      if (mask && (mask[ro + x] || mask[ro + x - 1] || rowM[x] || rowM[x - 1])) continue;
      const dF = Math.abs(L[ro + x] - L[ro + x - 1]);
      const dB = Math.abs(rowB[x] - rowB[x - 1]);
      const dV = dF > dB ? dF - dB : 0;
      sFx += dF; sVx += dV; nPx++;
      const gi = gb + bxOf[x];
      gSFx[gi] += dF; gSVx[gi] += dV; gPx[gi]++;
    }
  }

  // Vertical pass: sequential row-by-row running 9-pixel box sum per column
  // (keeps cache access linear for every pixel in the frame).
  const colSum = new Float64Array(w);
  const colMc = mask ? new Int16Array(w) : null;
  const prevB = new Float64Array(w);
  const prevMc = mask ? new Int16Array(w) : null;
  for (let k = -BOX_R; k <= BOX_R; k++) {
    const ry = clamp(k, 0, h - 1) * w;
    for (let x = 0; x < w; x++) {
      const idx = ry + x;
      colSum[x] += L[idx];
      if (mask && mask[idx]) colMc[x]++;
    }
  }
  for (let x = 0; x < w; x++) {
    prevB[x] = colSum[x] * invW;
    if (mask) prevMc[x] = colMc[x];
  }
  for (let y = 1; y < h; y++) {
    const ro = y * w, po = (y - 1) * w;
    const addRo = (y + BOX_R < h ? y + BOX_R : h - 1) * w;
    const subRo = (y - BOX_R - 1 >= 0 ? y - BOX_R - 1 : 0) * w;
    const gb = byOf[y] * cols;
    for (let x = 0; x < w; x++) {
      const addIdx = addRo + x, subIdx = subRo + x;
      colSum[x] += L[addIdx] - L[subIdx];
      const bNow = colSum[x] * invW;
      const bPrev = prevB[x];
      prevB[x] = bNow;
      let skip = false;
      if (mask) {
        const mcPrev = prevMc[x];
        if (mask[addIdx]) colMc[x]++;
        if (mask[subIdx]) colMc[x]--;
        const mcNow = colMc[x];
        prevMc[x] = mcNow;
        if (mask[ro + x] || mask[po + x] || mcNow || mcPrev) skip = true;
      }
      if (skip) continue;
      const dF = Math.abs(L[ro + x] - L[po + x]);
      const dB = Math.abs(bNow - bPrev);
      const dV = dF > dB ? dF - dB : 0;
      sFy += dF; sVy += dV; nPy++;
      const gi = gb + bxOf[x];
      gSFy[gi] += dF; gSVy[gi] += dV; gPy[gi]++;
    }
  }

  const gridBx = new Float32Array(GRID_N).fill(NaN);
  const gridBy = new Float32Array(GRID_N).fill(NaN);
  const gridSFx = new Float32Array(GRID_N);
  const gridSFy = new Float32Array(GRID_N);
  const gridLum = wantLum ? new Float32Array(GRID_N).fill(NaN) : null;
  for (let i = 0; i < GRID_N; i++) {
    if (gridLum && gN[i] > 0) gridLum[i] = gLum[i] / gN[i];
    if (gPx[i] > 0) {
      gridSFx[i] = gSFx[i] / gPx[i];
      if (gSFx[i] > 1e-9) gridBx[i] = (gSFx[i] - gSVx[i]) / gSFx[i];
    }
    if (gPy[i] > 0) {
      gridSFy[i] = gSFy[i] / gPy[i];
      if (gSFy[i] > 1e-9) gridBy[i] = (gSFy[i] - gSVy[i]) / gSFy[i];
    }
  }
  const bx = sFx > 1e-9 ? (sFx - sVx) / sFx : null;
  const by = sFy > 1e-9 ? (sFy - sVy) / sFy : null;
  const blur = bx == null && by == null ? null : Math.max(bx ?? 0, by ?? 0);
  const noise = frameNoise(L, w, h, mask);
  const out = {
    bx, by, blur,
    noise,
    sFx: nPx ? sFx / nPx : 0,
    sFy: nPy ? sFy / nPy : 0,
    cols, rows,
    gridBx, gridBy, gridSFx, gridSFy, gridN: gN,
  };
  if (gridLum) out.gridLum = gridLum;
  return out;
}

/** 2×2 area downsample with conservative masking (masked if any of the 4 pixels is masked). */
function downsample2(L, w, h, mask = null) {
  const hw = w >> 1, hh = h >> 1;
  const hL = new Float32Array(hw * hh);
  const hM = mask ? new Uint8Array(hw * hh) : null;
  for (let y = 0; y < hh; y++) {
    const r0 = y * 2 * w, r1 = r0 + w, ho = y * hw;
    for (let x = 0; x < hw; x++) {
      const x0 = x * 2, p0 = r0 + x0, p1 = r1 + x0;
      hL[ho + x] = 0.25 * (L[p0] + L[p0 + 1] + L[p1] + L[p1 + 1]);
      if (hM && (mask[p0] || mask[p0 + 1] || mask[p1] || mask[p1 + 1])) hM[ho + x] = 1;
    }
  }
  return { L: hL, w: hw, h: hh, mask: hM };
}

/**
 * Robust per-frame noise estimate from the median of Immerkaer's 3×3 Laplacian
 * `[1 -2 1; -2 4 -2; 1 -2 1] / 6` over unmasked interior pixels (stride 4).
 * The kernel cancels constant regions and linear ramps, and the median ignores
 * sparse sharp edges (clean sharp synthetic frames read ~0, while grainy ones
 * track the true noise sigma).
 */
function frameNoise(L, w, h, mask = null) {
  if (w < 6 || h < 6) return 0;
  const stride = 4;
  const maxN = Math.ceil((h - 2) / stride) * Math.ceil((w - 2) / stride);
  const vals = new Float32Array(maxN);
  let k = 0;
  for (let y = 1; y < h - 1; y += stride) {
    const uo = (y - 1) * w, ro = y * w, do_ = (y + 1) * w;
    for (let x = 1; x < w - 1; x += stride) {
      if (mask && (
        mask[uo + x - 1] || mask[uo + x] || mask[uo + x + 1]
        || mask[ro + x - 1] || mask[ro + x] || mask[ro + x + 1]
        || mask[do_ + x - 1] || mask[do_ + x] || mask[do_ + x + 1]
      )) continue;
      vals[k++] = Math.abs(
        L[uo + x - 1] - 2 * L[uo + x] + L[uo + x + 1]
        - 2 * L[ro + x - 1] + 4 * L[ro + x] - 2 * L[ro + x + 1]
        + L[do_ + x - 1] - 2 * L[do_ + x] + L[do_ + x + 1]
      );
    }
  }
  if (!k) return 0;
  const sub = vals.subarray(0, k);
  sub.sort();
  // Median of |N(0, sigma)| is 0.6745 * sigma; Immerkaer scaling factor is 6.
  return sub[k >> 1] / (6 * 0.6745);
}

/**
 * Per-sample fast Crete re-blur measure on a luminance plane `L` (0 to 1
 * floats, `w` × `h`), whole frame and on an 8×6 grid, keeping horizontal and
 * vertical ratios apart and storing the coarse block luminance means, the
 * half-size whole-frame ratio (for telling enlargement apart from defocus),
 * and the frame's noise floor (for low-contrast texture thresholding).
 * Pixels where `mask[p]` is truthy are excluded with no edge bleed across
 * the 9-pixel box window.
 */
export function focusFrame(L, w, h, mask = null) {
  const full = creteGrid(L, w, h, mask, { wantLum: true });
  if (!full) return null;
  const half = downsample2(L, w, h, mask);
  const hc = creteGrid(half.L, half.w, half.h, half.mask, { wantLum: false });
  const quarter = downsample2(half.L, half.w, half.h, half.mask);
  const qc = creteGrid(quarter.L, quarter.w, quarter.h, quarter.mask, { wantLum: false });
  return {
    ...full,
    halfBx: hc?.bx ?? null,
    halfBy: hc?.by ?? null,
    halfBlur: hc?.blur ?? null,
    half: hc,
    quarter: qc,
  };
}

/** 3-sample median (removes isolated codec spikes) then edge-clamped moving average. */
function smoothSeries(arr, win) {
  const n = arr.length;
  if (n === 0) return new Float64Array(0);
  const med = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1 || !Number.isFinite(arr[i - 1]) || !Number.isFinite(arr[i + 1])) {
      med[i] = arr[i];
    } else {
      const a = arr[i - 1], b = arr[i], c = arr[i + 1];
      med[i] = a > b ? (b > c ? b : a > c ? c : a) : (a > c ? a : b > c ? c : b);
    }
  }
  const w = Math.max(1, win | 0);
  if (w <= 1 || n < 3) return med;
  const half = w >> 1;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    const lo = Math.max(0, i - half), hi = Math.min(n - 1, i + half);
    for (let j = lo; j <= hi; j++) if (Number.isFinite(med[j])) { s += med[j]; c++; }
    out[i] = c ? s / c : NaN;
  }
  return out;
}

/**
 * Reversal (zig-zag) leg segmentation on a smoothed series `y`. Returns
 * consecutive monotonic legs `{ a, b, v0, v1, delta }` where each turn
 * reversed by at least `rev`.
 */
export function findLegs(y, rev) {
  const n = y.length;
  if (n < 2) return [];
  const pivots = [];
  let dir = 0;
  let minI = -1, minV = Infinity, maxI = -1, maxV = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (minI < 0) { minI = maxI = i; minV = maxV = v; continue; }
    if (dir === 0) {
      if (v < minV) { minV = v; minI = i; }
      if (v > maxV) { maxV = v; maxI = i; }
      if (v - minV >= rev) {
        pivots.push(minI);
        dir = 1;
        maxI = i; maxV = v;
      } else if (maxV - v >= rev) {
        pivots.push(maxI);
        dir = -1;
        minI = i; minV = v;
      }
    } else if (dir === 1) {
      if (v >= maxV) { maxV = v; maxI = i; }
      else if (maxV - v >= rev) {
        pivots.push(maxI);
        dir = -1;
        minI = i; minV = v;
      }
    } else {
      if (v <= minV) { minV = v; minI = i; }
      else if (v - minV >= rev) {
        pivots.push(minI);
        dir = 1;
        maxI = i; maxV = v;
      }
    }
  }
  if (dir === 1) pivots.push(maxI);
  else if (dir === -1) pivots.push(minI);
  else if (minI >= 0 && maxI >= 0 && minI !== maxI) {
    // No reversal at all, and the monotonic move was under `rev`: still return
    // it if callers want to inspect; downstream minRise filters it.
    pivots.push(Math.min(minI, maxI), Math.max(minI, maxI));
  }
  const legs = [];
  for (let j = 0; j + 1 < pivots.length; j++) {
    const a = pivots[j], b = pivots[j + 1];
    if (b <= a) continue;
    legs.push({ a, b, v0: y[a], v1: y[b], delta: y[b] - y[a] });
  }
  return legs;
}

/** Trim flat lead-in and lead-out tails from a leg so `from` and `to` hug the actual ramp. */
function trimLeg(y, a, b) {
  const v0 = y[a], v1 = y[b], d = v1 - v0;
  if (!(Math.abs(d) > 1e-6)) return [a, b];
  const s = Math.sign(d), tol = Math.min(0.01, 0.05 * Math.abs(d));
  let i = a, j = b;
  while (i < j && s * (y[i + 1] - v0) <= tol) i++;
  while (j > i && s * (v1 - y[j - 1]) <= tol) j--;
  return [i, j];
}

/** Pearson correlation of coarse 8×6 block luminance between two frames (affine-invariant). */
function coarseCorr(fa, fb, minPx, minStd) {
  const xs = [], ys = [];
  for (let i = 0; i < GRID_N; i++) {
    if (fa.gridN[i] < minPx || fb.gridN[i] < minPx) continue;
    const a = fa.gridLum[i], b = fb.gridLum[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    xs.push(a); ys.push(b);
  }
  if (xs.length < 6) return { ok: true, r: null, lowVar: true };
  let mx = 0, my = 0;
  for (let i = 0; i < xs.length; i++) { mx += xs[i]; my += ys[i]; }
  mx /= xs.length; my /= xs.length;
  let vx = 0, vy = 0, cov = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    vx += dx * dx; vy += dy * dy; cov += dx * dy;
  }
  const sx = Math.sqrt(vx / xs.length), sy = Math.sqrt(vy / xs.length);
  if (sx < minStd && sy < minStd) return { ok: true, r: 1, lowVar: true };
  if (sx < 1e-6 || sy < 1e-6) return { ok: false, r: 0, lowVar: false };
  const r = cov / Math.sqrt(vx * vy);
  return { ok: true, r, lowVar: false };
}

/**
 * Check scene continuity across `[a, b]` by requiring neighbouring samples
 * about `contSec` apart to keep their coarse 8×6 luminance layout all through
 * the leg. Unlike an end-to-end check, this lets real footage whose subject
 * rearranges itself over several seconds (flowing liquid above all) pass,
 * while still catching missed hard cuts and sudden jumps inside a leg.
 */
function checkContinuity(raw, a, b, rate, o) {
  const step = Math.max(1, Math.round(o.contSec * rate));
  let minR = null;
  let allLowVar = true;
  for (let k = a; k < b; k++) {
    const k2 = Math.min(b, k + step);
    const cc = coarseCorr(raw[k], raw[k2], o.minBlockPx, o.minCoarseStd);
    if (!cc.ok) return { ok: false, minR: 0 };
    if (cc.lowVar) continue;
    allLowVar = false;
    if (minR == null || cc.r < minR) minR = cc.r;
    if (cc.r < o.minContCorr) return { ok: false, minR };
    if (k2 === b) break;
  }
  return { ok: true, minR: allLowVar ? null : minR };
}

/**
 * Check whether radially scaling `fa`'s 8×6 coarse luminance grid explains
 * `fb`'s grid far better than leaving it unscaled (same-support comparison so
 * border cells dropping out never inflate the score). Catches push-ins (with
 * or without radial motion blur) and pull-outs even when no camera track is
 * supplied, while leaving flowing footage alone because random rearrangement
 * does not match a scaled copy at or above `minZoomCorr`.
 */
function hasGridZoom(fa, fb, o) {
  const pear = (xs, ys) => {
    const n = xs.length;
    if (n < 8) return null;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
    mx /= n; my /= n;
    let vx = 0, vy = 0, cov = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx, dy = ys[i] - my;
      vx += dx * dx; vy += dy * dy; cov += dx * dy;
    }
    if (Math.sqrt(vx / n) < o.minCoarseStd || Math.sqrt(vy / n) < o.minCoarseStd) return null;
    return cov / Math.sqrt(vx * vy);
  };
  const cx = (FOCUS_COLS - 1) / 2, cy = (FOCUS_ROWS - 1) / 2;
  for (const z of [0.67, 0.8, 1.25, 1.5, 1.8]) {
    const a1 = [], az = [], b = [];
    for (let r = 0; r < FOCUS_ROWS; r++) for (let c = 0; c < FOCUS_COLS; c++) {
      const i = r * FOCUS_COLS + c;
      if (fa.gridN[i] < o.minBlockPx || fb.gridN[i] < o.minBlockPx) continue;
      if (!Number.isFinite(fa.gridLum[i]) || !Number.isFinite(fb.gridLum[i])) continue;
      const su = cx + (c - cx) / z, sv = cy + (r - cy) / z;
      if (su < 0 || su > FOCUS_COLS - 1 || sv < 0 || sv > FOCUS_ROWS - 1) continue;
      const c0 = Math.floor(su), r0 = Math.floor(sv), fx = su - c0, fy = sv - r0;
      const c1 = Math.min(FOCUS_COLS - 1, c0 + 1), r1 = Math.min(FOCUS_ROWS - 1, r0 + 1);
      const p00 = r0 * FOCUS_COLS + c0, p01 = r0 * FOCUS_COLS + c1;
      const p10 = r1 * FOCUS_COLS + c0, p11 = r1 * FOCUS_COLS + c1;
      if (fa.gridN[p00] < o.minBlockPx || fa.gridN[p01] < o.minBlockPx || fa.gridN[p10] < o.minBlockPx || fa.gridN[p11] < o.minBlockPx) continue;
      const vz = (fa.gridLum[p00] * (1 - fx) + fa.gridLum[p01] * fx) * (1 - fy)
        + (fa.gridLum[p10] * (1 - fx) + fa.gridLum[p11] * fx) * fy;
      if (!Number.isFinite(vz)) continue;
      az.push(vz); a1.push(fa.gridLum[i]); b.push(fb.gridLum[i]);
    }
    const rz = pear(az, b), r1 = pear(a1, b);
    if (rz != null && r1 != null && rz >= o.minZoomCorr && rz - r1 >= o.maxZoomGain) return true;
  }
  return false;
}

/**
 * Cumulative log-scale change (`ln(zoom)`) over `[t0, t1]` from `watch.mjs`'s
 * `cameraTrack` output, or null when no track or too little overlap exists.
 */
function legLogZoom(camera, t0, t1, minSpan = 0.25) {
  if (!camera?.pairs?.length || !(t1 > t0)) return null;
  let num = 0, den = 0;
  for (const p of camera.pairs) {
    if (!Number.isFinite(p?.s) || !(p.dt > 0)) continue;
    const ov = Math.min(t1, p.t + p.dt) - Math.max(t0, p.t);
    if (ov <= 0) continue;
    num += p.s * ov;
    den += ov;
  }
  if (den < Math.min(minSpan, (t1 - t0) * 0.4)) return null;
  return (num / den) * (t1 - t0);
}

/** Noise-relative per-block texture bar between two frames, clamped to `[minTexFloor, minBlockTex]`. */
function blockTexBar(fa, fb, o) {
  const na = fa?.noise, nb = fb?.noise;
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return o.minBlockTex;
  return clamp(o.noiseTexMult * Math.max(na, nb), o.minTexFloor, o.minBlockTex);
}

/** Check whether a whole-frame change is isotropic (both bx and by change in lockstep). */
function isIsotropic(dbx, dby, sign, o) {
  if (!Number.isFinite(dbx) || !Number.isFinite(dby)) return false;
  if (sign * dbx < o.minDirRise || sign * dby < o.minDirRise) return false;
  const lo = Math.min(Math.abs(dbx), Math.abs(dby));
  const hi = Math.max(Math.abs(dbx), Math.abs(dby));
  return hi > 0 && lo / hi >= o.dirBalance;
}

/** Name a group of blocks by where they sit relative to an opposing group. */
export function describeRegion(blocks, other, cols = FOCUS_COLS, rows = FOCUS_ROWS) {
  const stats = list => {
    let sx = 0, sy = 0, sr = 0;
    for (const i of list) {
      const x = ((i % cols) + 0.5) / cols, y = (Math.floor(i / cols) + 0.5) / rows;
      sx += x; sy += y; sr += Math.hypot(x - 0.5, y - 0.5);
    }
    const n = Math.max(1, list.length);
    return { x: sx / n, y: sy / n, r: sr / n };
  };
  const a = stats(blocks), b = stats(other);
  const dx = a.x - b.x, dy = a.y - b.y, dr = a.r - b.r;
  // Left vs right or top vs bottom when the centroids separate clearly.
  if (Math.abs(dx) >= 0.25 && Math.abs(dx) >= Math.abs(dy) * 1.15) return dx < 0 ? 'left' : 'right';
  if (Math.abs(dy) >= 0.25 && Math.abs(dy) >= Math.abs(dx) * 1.15) return dy < 0 ? 'top' : 'bottom';
  // Centre vs edges when one surrounds the other.
  if (Math.abs(dr) >= 0.1) return dr < 0 ? 'centre' : 'edges';
  // Diagonal / quadrant when both axes differ.
  if (Math.abs(dx) >= 0.15 && Math.abs(dy) >= 0.15) return `${dy < 0 ? 'top' : 'bottom'}-${dx < 0 ? 'left' : 'right'}`;
  if (Math.abs(dx) >= 0.12) return dx < 0 ? 'left' : 'right';
  if (Math.abs(dy) >= 0.12) return dy < 0 ? 'top' : 'bottom';
  return 'one area';
}

/** First principal component score series of the centred per-block blur matrix (power iteration). */
function firstComponent(blockSeries, m) {
  const k = blockSeries.length;
  if (k < 2 || m < 2) return null;
  const mean = new Float64Array(k);
  const centred = blockSeries.map((s, bi) => {
    let acc = 0, cnt = 0;
    for (let t = 0; t < m; t++) if (Number.isFinite(s[t])) { acc += s[t]; cnt++; }
    mean[bi] = cnt ? acc / cnt : 0;
    return Float64Array.from(s, v => (Number.isFinite(v) ? v - mean[bi] : 0));
  });
  // Deterministic non-zero start vector (avoid symmetry cancelling a symmetric split).
  let u = Float64Array.from({ length: k }, (_, i) => ((i % 2 === 0 ? 1 : -1) * (1 + 0.1 * i)));
  const norm = v => {
    let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i];
    const d = Math.sqrt(s);
    if (d > 1e-12) for (let i = 0; i < v.length; i++) v[i] /= d;
    return d;
  };
  norm(u);
  const score = new Float64Array(m);
  const next = new Float64Array(k);
  for (let it = 0; it < 20; it++) {
    score.fill(0);
    for (let bi = 0; bi < k; bi++) {
      const w = u[bi], row = centred[bi];
      for (let t = 0; t < m; t++) score[t] += w * row[t];
    }
    next.fill(0);
    for (let bi = 0; bi < k; bi++) {
      const row = centred[bi];
      let acc = 0;
      for (let t = 0; t < m; t++) acc += row[t] * score[t];
      next[bi] = acc;
    }
    if (norm(next) < 1e-12) return null;
    u = Float64Array.from(next);
  }
  score.fill(0);
  for (let bi = 0; bi < k; bi++) {
    const w = u[bi], row = centred[bi];
    for (let t = 0; t < m; t++) score[t] += w * row[t];
  }
  // Convert to the scale of a typical block's change (divide by sqrt(k)).
  const scale = Math.sqrt(k);
  for (let t = 0; t < m; t++) score[t] /= scale;
  return score;
}

/** Tally softening, sharpening and total textured blocks between smoothed indices `a` and `b`. */
function blockVotes(gBx, gBy, raw, a, b, o, rise) {
  const soft = [], sharp = [];
  let textured = 0;
  const fa = raw[a], fb = raw[b];
  const bar = blockTexBar(fa, fb, o);
  for (let i = 0; i < GRID_N; i++) {
    if (fa.gridN[i] < o.minBlockPx || fb.gridN[i] < o.minBlockPx) continue;
    const tex = Math.max(fa.gridSFx[i], fa.gridSFy[i], fb.gridSFx[i], fb.gridSFy[i]);
    if (!(tex >= bar)) continue;
    const dbx = gBx[i][b] - gBx[i][a], dby = gBy[i][b] - gBy[i][a];
    if (!Number.isFinite(dbx) || !Number.isFinite(dby)) continue;
    textured++;
    if (dbx >= rise && dby >= rise) soft.push(i);
    else if (dbx <= -rise && dby <= -rise) sharp.push(i);
  }
  return { textured, soft, sharp };
}

/** Mean log-change in gradient strength (`sF`) for a list of blocks between frames `a` and `b`. */
function groupGradLog(raw, list, a, b) {
  const fa = raw[a], fb = raw[b];
  let sA = 0, sB = 0;
  for (const i of list) {
    sA += 0.5 * (fa.gridSFx[i] + fa.gridSFy[i]);
    sB += 0.5 * (fb.gridSFx[i] + fb.gridSFy[i]);
  }
  if (!(sA > 1e-9) || !(sB > 1e-9)) return 0;
  return Math.log(sB / sA);
}

/** Build a rack event if two opposing textured block groups traded sharpness over `[a, b]`. */
function makeRackEvent(gBx, gBy, raw, times, rate, sBlur, camera, a, b, o, existing = null) {
  const votes = existing ?? blockVotes(gBx, gBy, raw, a, b, o, o.rackBlockRise);
  const { textured, soft, sharp } = votes;
  if (textured < o.minRackBlocks * 2) return null;
  if (soft.length < o.minRackBlocks || sharp.length < o.minRackBlocks) return null;
  if (soft.length / textured < o.minRackShare || sharp.length / textured < o.minRackShare) return null;
  // Require most textured blocks to actually participate in the trade: a
  // rearranging scene without a rack can move a scattering of blocks each way
  // while leaving most of the frame unchanged.
  if ((soft.length + sharp.length) / textured < o.minRackActiveShare) return null;
  const meanAt = (list, t) => {
    let s = 0, c = 0;
    for (const i of list) {
      const bx = gBx[i][t], by = gBy[i][t];
      if (Number.isFinite(bx) && Number.isFinite(by)) { s += Math.max(bx, by); c++; }
    }
    return c ? s / c : NaN;
  };
  const softFrom = meanAt(soft, a), softTo = meanAt(soft, b);
  const sharpFrom = meanAt(sharp, a), sharpTo = meanAt(sharp, b);
  const swing = (softTo - softFrom) - (sharpTo - sharpFrom);
  if (!(swing >= o.rackMinSwing)) return null;
  const cont = checkContinuity(raw, a, b, rate, o);
  if (!cont.ok) return null;
  if (hasGridZoom(raw[a], raw[b], o)) return null;
  const logZ = legLogZoom(camera, times[a], times[b]);
  if (logZ != null && Math.abs(logZ) >= o.maxLogZoom) return null;
  // Optical consistency on each side: softening should not strongly raise
  // gradient strength, and sharpening should not strongly crush it.
  if (groupGradLog(raw, soft, a, b) > o.maxWrongGradLog) return null;
  if (groupGradLog(raw, sharp, a, b) < -o.maxWrongGradLog) return null;
  const softName = describeRegion(soft, sharp);
  const sharpName = describeRegion(sharp, soft);
  return {
    kind: 'racked',
    from: r2(times[a]),
    to: r2(times[b]),
    b0: r3(sBlur[a]),
    b1: r3(sBlur[b]),
    soft: softName,
    sharp: sharpName,
    softFrom: r3(softFrom),
    softTo: r3(softTo),
    sharpFrom: r3(sharpFrom),
    sharpTo: r3(sharpTo),
    softBlocks: soft.length,
    sharpBlocks: sharp.length,
    coarseR: r3(cont.minR),
  };
}

/** Whether two `[from, to]` intervals overlap by more than a third of the shorter. */
function overlaps(e1, e2) {
  const ov = Math.min(e1.to, e2.to) - Math.max(e1.from, e2.from);
  const sh = Math.max(0.01, Math.min(e1.to - e1.from, e2.to - e2.from));
  return ov > sh / 3;
}

/**
 * Read focus pulls and racks inside each shot of a clip.
 * `frames[k]` is sample k's `focusFrame(...)` (or null), `rows[k]` its row
 * (`t`, and flags `cut`, `fade`, `title`), `rate` samples a second, and
 * optional `camera` is `watch.mjs`'s `camTrack` (used to reject push-ins on
 * already-soft shots).
 * Returns `{ events, blurTrend, samples, shotsRead, grid }`.
 */
export function focusRead({ frames, rows, rate, camera = null }, o = focusWeights()) {
  const n = Math.min(frames?.length ?? 0, rows?.length ?? 0);
  const grid = { cols: FOCUS_COLS, rows: FOCUS_ROWS };
  if (n < 4 || !(rate > 0)) return { events: [], blurTrend: null, samples: 0, shotsRead: 0, grid };

  // Split into contiguous shots, never crossing a cut, fade or title sample.
  const segments = [];
  let cur = [];
  for (let k = 0; k < n; k++) {
    const r = rows[k], f = frames[k];
    if (r?.fade || r?.title || !f) {
      if (cur.length) { segments.push(cur); cur = []; }
      continue;
    }
    if (r?.cut && cur.length) { segments.push(cur); cur = []; }
    cur.push(k);
  }
  if (cur.length) segments.push(cur);

  const smoothWin = Math.max(1, Math.round(o.smoothSec * rate) | 1);
  const events = [];
  let samples = 0, shotsRead = 0;

  for (const seg of segments) {
    const m = seg.length;
    if (m < 4) continue;
    const raw = seg.map(k => frames[k]);
    const times = seg.map(k => rows[k].t);
    if (times[m - 1] - times[0] < o.minSec) continue;
    samples += m;
    shotsRead++;

    const sBx = smoothSeries(raw.map(f => (f.bx == null ? NaN : f.bx)), smoothWin);
    const sBy = smoothSeries(raw.map(f => (f.by == null ? NaN : f.by)), smoothWin);
    const sBlur = smoothSeries(raw.map(f => (f.blur == null ? NaN : f.blur)), smoothWin);
    const sHalf = smoothSeries(raw.map(f => (f.halfBlur == null ? NaN : f.halfBlur)), smoothWin);
    const sGrad = smoothSeries(raw.map(f => 0.5 * (f.sFx + f.sFy)), smoothWin);
    const sIso = Float64Array.from(sBx, (v, i) => (Number.isFinite(v) && Number.isFinite(sBy[i]) ? (v + sBy[i]) / 2 : NaN));

    const gBx = Array.from({ length: GRID_N }, (_, i) => smoothSeries(raw.map(f => f.gridBx[i]), smoothWin));
    const gBy = Array.from({ length: GRID_N }, (_, i) => smoothSeries(raw.map(f => f.gridBy[i]), smoothWin));

    // 1. Rack focus first: project textured block series onto their first
    // principal component so opposing groups reinforce even when whole-frame
    // blur stays flat, and so a full-span asymmetric rack (e.g. a grain-limited
    // centre/edges rack) is not preempted by a half-span whole-frame pull.
    const shotEvents = [];
    const active = [];
    for (let i = 0; i < GRID_N; i++) {
      let okN = 0, texMax = 0, barMin = o.minBlockTex;
      for (let t = 0; t < m; t++) {
        if (raw[t].gridN[i] >= o.minBlockPx && Number.isFinite(gBx[i][t]) && Number.isFinite(gBy[i][t])) {
          okN++;
          texMax = Math.max(texMax, raw[t].gridSFx[i], raw[t].gridSFy[i]);
          if (Number.isFinite(raw[t].noise)) {
            barMin = Math.min(barMin, clamp(o.noiseTexMult * raw[t].noise, o.minTexFloor, o.minBlockTex));
          }
        }
      }
      if (okN >= Math.ceil(m * 0.7) && texMax >= barMin) {
        active.push(Float64Array.from({ length: m }, (_, t) => (Number.isFinite(gBx[i][t]) && Number.isFinite(gBy[i][t]) ? (gBx[i][t] + gBy[i][t]) / 2 : NaN)));
      }
    }
    if (active.length >= o.minRackBlocks * 2) {
      const pc = firstComponent(active, m);
      if (pc) {
        for (const leg of findLegs(pc, o.reversal)) {
          const [a, b] = trimLeg(pc, leg.a, leg.b);
          if (b <= a || times[b] - times[a] < o.minSec) continue;
          const rack = makeRackEvent(gBx, gBy, raw, times, rate, sBlur, camera, a, b, o);
          if (rack) shotEvents.push(rack);
        }
      }
    }

    // 2. Whole-frame focus pulls (using the isotropic mean of bx and by for
    // leg finding, so a directional pan spike cannot even open a false leg).
    for (const leg of findLegs(sIso, o.reversal)) {
      const [a, b] = trimLeg(sIso, leg.a, leg.b);
      if (b <= a || times[b] - times[a] < o.minSec) continue;
      const span = { from: times[a], to: times[b] };
      if (shotEvents.some(e => overlaps(e, span))) continue;
      const b0 = sBlur[a], b1 = sBlur[b];
      const delta = b1 - b0;
      if (!(Math.abs(delta) >= o.minRise) || !Number.isFinite(delta)) continue;
      const sign = Math.sign(delta);
      const dbx = sBx[b] - sBx[a], dby = sBy[b] - sBy[a];
      if (!isIsotropic(dbx, dby, sign, o)) continue;

      const cont = checkContinuity(raw, a, b, rate, o);
      if (!cont.ok) continue;

      if (hasGridZoom(raw[a], raw[b], o)) continue;

      // Multi-scale check: optical defocus/refocus moves the half-size ratio
      // in step with the full-size ratio, whereas enlarging a sharp frame
      // leaves the half-size ratio flat or reversed.
      const h0 = sHalf[a], h1 = sHalf[b];
      if (Number.isFinite(h0) && Number.isFinite(h1)) {
        const dHalf = h1 - h0;
        if (sign * dHalf < o.minHalfRatio * Math.abs(delta)) continue;
      }

      // Camera scale check (when watch.mjs passes camTrack): catches push-ins
      // even on already-soft footage where both scales move together.
      const logZ = legLogZoom(camera, times[a], times[b]);
      if (logZ != null && Math.abs(logZ) >= o.maxLogZoom) continue;

      // Gradient-strength consistency: defocus lowers gradient strength while
      // raising blur; darkening with clipping drops blur while crushing gradients.
      const gA = sGrad[a], gB = sGrad[b];
      if (gA > 1e-9 && gB > 1e-9) {
        const dLogG = Math.log(gB / gA);
        if (sign * dLogG > o.maxWrongGradLog) continue;
      }

      const votes = blockVotes(gBx, gBy, raw, a, b, o, o.blockMinRise);
      if (votes.textured < 2) continue;
      const agree = sign > 0 ? votes.soft : votes.sharp;
      const oppose = sign > 0 ? votes.sharp : votes.soft;
      // An asymmetric rack (e.g. a large background softening while a smaller
      // subject sharpens) is reclassified as a rack, not a whole-frame pull.
      if (oppose.length >= o.minRackBlocks && oppose.length / votes.textured >= o.minRackShare) {
        const rack = makeRackEvent(gBx, gBy, raw, times, rate, sBlur, camera, a, b, o);
        if (rack) shotEvents.push(rack);
        continue;
      }
      if (agree.length / votes.textured < o.minAgreeShare) continue;
      shotEvents.push({
        kind: sign > 0 ? 'pulled off' : 'pulled in',
        from: r2(times[a]),
        to: r2(times[b]),
        b0: r3(b0),
        b1: r3(b1),
        agreeShare: r3(agree.length / votes.textured),
        coarseR: r3(cont.minR),
      });
    }

    // 3. Coarser-scale fallback (PLAN R-344): when edges start soft, the
    // 9-pixel full-size ratio sits near saturation (or dips under 8-bit
    // rounding and mild sensor grain), leaving too little headroom for
    // `minRise`. Try half size (effective 18-pixel box), then quarter size
    // (36-pixel box), on legs not already covered by a full-size event.
    const sQuarter = raw.every(f => f.quarter)
      ? smoothSeries(raw.map(f => (f.quarter.blur == null ? NaN : f.quarter.blur)), smoothWin)
      : null;
    for (const { key, scale } of [{ key: 'half', scale: 0.5 }, { key: 'quarter', scale: 0.25 }]) {
      if (!raw.every(f => f[key])) continue;
      const cRaw = raw.map(f => f[key]);
      const cBx = smoothSeries(cRaw.map(f => (f.bx == null ? NaN : f.bx)), smoothWin);
      const cBy = smoothSeries(cRaw.map(f => (f.by == null ? NaN : f.by)), smoothWin);
      const cBlur = smoothSeries(cRaw.map(f => (f.blur == null ? NaN : f.blur)), smoothWin);
      const cGrad = smoothSeries(cRaw.map(f => 0.5 * (f.sFx + f.sFy)), smoothWin);
      const cIso = Float64Array.from(cBx, (v, i) => (Number.isFinite(v) && Number.isFinite(cBy[i]) ? (v + cBy[i]) / 2 : NaN));
      let cgBx = null, cgBy = null;
      const scaleOpt = {
        ...o,
        minBlockPx: Math.max(scale === 0.5 ? 16 : 8, Math.round(o.minBlockPx * scale * scale)),
      };

      for (const leg of findLegs(cIso, o.reversal)) {
        const [a, b] = trimLeg(cIso, leg.a, leg.b);
        if (b <= a || times[b] - times[a] < o.minSec) continue;
        const span = { from: times[a], to: times[b] };
        if (shotEvents.some(e => overlaps(e, span))) continue;
        const fullSoft = Number.isFinite(sBlur[a]) && Number.isFinite(sBlur[b]) && Math.min(sBlur[a], sBlur[b]) >= SOFT_FULL_MIN;
        const halfSoft = Number.isFinite(sHalf[a]) && Number.isFinite(sHalf[b]) && Math.min(sHalf[a], sHalf[b]) >= SOFT_HALF_MIN;
        if (!fullSoft && !halfSoft) continue;

        const cb0 = cBlur[a], cb1 = cBlur[b];
        const delta = cb1 - cb0;
        if (!(Math.abs(delta) >= o.minRise) || !Number.isFinite(delta)) continue;
        const sign = Math.sign(delta);
        if (!isIsotropic(cBx[b] - cBx[a], cBy[b] - cBy[a], sign, o)) continue;

        const cont = checkContinuity(raw, a, b, rate, o);
        if (!cont.ok) continue;
        if (hasGridZoom(raw[a], raw[b], o)) continue;
        const logZ = legLogZoom(camera, times[a], times[b]);
        if (logZ != null && Math.abs(logZ) >= o.maxLogZoom) continue;

        // Cross-scale check: half scale must be echoed at quarter scale, and
        // quarter scale must not be contradicted by half scale.
        if (scale === 0.5 && sQuarter && Number.isFinite(sQuarter[a]) && Number.isFinite(sQuarter[b])) {
          if (sign * (sQuarter[b] - sQuarter[a]) < o.minHalfRatio * Math.abs(delta)) continue;
        } else if (scale === 0.25 && Number.isFinite(sHalf[a]) && Number.isFinite(sHalf[b])) {
          if (sign * (sHalf[b] - sHalf[a]) < 0) continue;
        }

        const cgA = cGrad[a], cgB = cGrad[b];
        if (cgA > 1e-9 && cgB > 1e-9 && sign * Math.log(cgB / cgA) > o.maxWrongGradLog) continue;

        // Lazily smooth per-block series only when a soft candidate survives every whole-frame guard.
        if (!cgBx) {
          cgBx = Array.from({ length: GRID_N }, (_, i) => smoothSeries(cRaw.map(f => f.gridBx[i]), smoothWin));
          cgBy = Array.from({ length: GRID_N }, (_, i) => smoothSeries(cRaw.map(f => f.gridBy[i]), smoothWin));
        }
        const votes = blockVotes(cgBx, cgBy, cRaw, a, b, scaleOpt, o.blockMinRise);
        if (votes.textured < 2) continue;
        const agree = sign > 0 ? votes.soft : votes.sharp;
        const oppose = sign > 0 ? votes.sharp : votes.soft;
        if (oppose.length >= o.minRackBlocks && oppose.length / votes.textured >= o.minRackShare) continue;
        if (agree.length / votes.textured < o.minAgreeShare) continue;
        shotEvents.push({
          kind: sign > 0 ? 'pulled off' : 'pulled in',
          from: r2(times[a]),
          to: r2(times[b]),
          b0: r3(sBlur[a]),
          b1: r3(sBlur[b]),
          scale,
          scaleB0: r3(cb0),
          scaleB1: r3(cb1),
          agreeShare: r3(agree.length / votes.textured),
          coarseR: r3(cont.minR),
        });
      }
    }
    shotEvents.sort((x, y) => x.from - y.from);
    events.push(...shotEvents);
  }

  // Largest whole-frame leg for design.quality.blurTrend (gradeKnown reads blurTrend.rise > 0).
  const trendDelta = e => (e.scale != null ? e.scaleB1 - e.scaleB0 : e.b1 - e.b0);
  const pulls = events.filter(e => e.kind === 'pulled off' || e.kind === 'pulled in');
  let blurTrend = null;
  if (pulls.length) {
    const best = pulls.reduce((a, b) => (Math.abs(trendDelta(b)) > Math.abs(trendDelta(a)) ? b : a));
    blurTrend = { rise: r3(trendDelta(best)), from: best.from, to: best.to };
    if (best.scale != null) blurTrend.scale = best.scale;
  }
  return { events, blurTrend, samples, shotsRead, grid };
}

/** Lines for the summary's "## Picture quality" section (nothing alarming when steady). */
export function focusLines(focus, stamp = s => `${s.toFixed(1)} s`) {
  if (!focus || !focus.samples) return [];
  if (!focus.events?.length) return ['- **focus** no pull or rack found'];
  const out = focus.events.slice(0, 6).map(e => (e.kind === 'racked'
    ? `- **focus** racked (${e.soft} softened ${f2(e.softFrom)} → ${f2(e.softTo)}, ${e.sharp} sharpened ${f2(e.sharpFrom)} → ${f2(e.sharpTo)}) ${stamp(e.from)} to ${stamp(e.to)}`
    : e.scale != null
      ? `- **focus** ${e.kind} (blur ${f2(e.b0)} → ${f2(e.b1)}, 1/${Math.round(1 / e.scale)} scale ${f2(e.scaleB0)} → ${f2(e.scaleB1)}) ${stamp(e.from)} to ${stamp(e.to)}`
      : `- **focus** ${e.kind} (blur ${f2(e.b0)} → ${f2(e.b1)}) ${stamp(e.from)} to ${stamp(e.to)}`));
  if (focus.events.length > 6) out.push(`- **focus** and ${focus.events.length - 6} more events`);
  return out;
}
