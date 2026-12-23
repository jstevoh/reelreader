// Depth for the structure and light read (`watchstructure.mjs`): the focus
// layers a still holds, and the motion layers a clip holds.
//
// What was reported (the owner, 2026-11-28, of a macro film of soap foam):
// "his looks are substantially more complex and have layers as well". The
// layers are depth: a sharp foam in front of a second foam far out of focus,
// moving at a different rate as the camera glides. The watch tool had no
// sharpness map, so it could not see a sharp layer over a blurred one, and
// its flow read fits one affine field to the whole frame, so a glide whose
// near layer outran its far one left a shear in the fit, half of which is
// rotation by arithmetic (a velocity gradient du/dy = g is a turn of g/2
// plus a shear of g/2), and the read said "turning clockwise".
//
// Focus layers. Earlier versions took one blur per block (the 90th-percentile
// fine gradient over the coarse one) and clustered blocks. That failed two
// ways: a block holding a sharp foreground wall or reflection over a blurred
// background foam read as sharp alone (two depths read as one layer), and a
// block holding only naturally soft forms on an in-focus plane read as blurred
// (one plane read as two or three).
//
// Here blur is read per edge pixel, not per block:
// 1. Noise floor. Sensor grain is measured from the still itself by the median
//    absolute response to Immerkaer's 3x3 zero-sum Laplacian mask (which
//    annihilates smooth ramps and surfaces while leaving white noise at 6*s).
//    From that noise level each Gaussian derivative scale gets its exact
//    Rayleigh gradient floor (5.5 sigma), so grain produces no edges.
// 2. Two-scale edge detection. Non-maximum suppression along the gradient
//    normal runs at a fine scale (sigma 0.8) where fine gradient stands clear
//    of the medium gradient and noise, and at a medium scale (sigma 1.8)
//    elsewhere (excluding the immediate 5x5 halo of fine edges so sharp edges
//    are not double-counted). Detecting blurred edges at sigma 1.8 cuts grain
//    noise by ~5x relative to sigma 0.8 while preserving blurred gradients.
// 3. Per-edge 1-D normal-profile blur and shading rejection. Re-blurring in
//    2-D attenuates curved dots and stroke ends as S^-3 instead of a step's
//    S^-1 or a line's S^-2. Slicing luminance along the edge normal removes
//    curvature perpendicular to the edge: both a thin 1-D line and a 2-D
//    Gaussian dot become 1-D Gaussian ridges (peak gradient ~ S^-2), while an
//    isolated step stays a 1-D step (~ S^-1). Sharp edges (including 3-4 px
//    foam walls and small specular dots, which a coarse sigma 3.2 kernel would
//    swallow) are measured first from a fine 1-D pair (sigma 0.55 over 1.10 on
//    raw luminance smoothed only along the tangent, adding zero blur along the
//    normal); softer edges are measured from a coarse 1-D pair (sigma 1.6 over
//    3.2 on lightly smoothed luminance), blended smoothly across 0.8 to 1.8 px.
//    A continuous step-to-line exponent p in [1, 2] is set from the sub-pixel
//    distance to an opposite-sign gradient reversal relative to the feature's
//    spread S, so steps, foam walls, thin lines and small blobs all report
//    their true blur in working pixels.
//    Shaded liquid domes (brightness falling as 1-(r/R)^2 to zero at the rim,
//    width set by the form's radius rather than defocus) and wide glows break
//    a two-scale ratio alone: the rim's slope kink fools a 1.6/3.2 ratio into
//    piling up near 5-6 px regardless of radius, and blurs past the kernel
//    ceiling collapse together. On every soft detection (b >= 2 px) we walk
//    the sigma-1.8 directional gradient outward along both normals (up to 32 px)
//    to measure three shape invariants of a real defocused edge:
//    - gradient-decay symmetry (dLong/dShort is ~1.0 for a Gaussian step and
//      ~1.63 for a blurred ridge or bokeh disc, whereas a parabolic dome drops
//      abruptly outside the rim and lingers across the interior, >= 2.3);
//    - mid-ramp placement (the peak gradient of a Gaussian edge sits near the
//      midpoint of its monotonic luminance rise, fPos ~ 0.39..0.61, whereas a
//      dome's rim kink sits at the very foot, |fPos - 0.5| >= 0.24);
//    - true monotonic rise width dI / (k * gPeak), which has no two-scale
//      ceiling so wide domes and glows honestly read > 9 px (smooth shading).
//    Blocks dominated by smooth shading (no sharp edge and at least twice as
//    many smooth detections as edges) count as smooth shading rather than
//    edged blocks, and any soft mode sitting against the 9-px ceiling or as a
//    broad shoulder beside heavy smooth shading is dropped rather than
//    promoted to a layer.
// 4. Layer separation per still. A defocused layer has a blur floor: nothing
//    in it is sharper than the defocus s0, so its edges pile up in a narrow
//    peak at s0 leaving a valley below it, whereas an in-focus plane with soft
//    forms has a continuous spread running down to sharp, and a tilted plane's
//    blur forms a broad continuum without a valley. Each still is analysed on
//    its own — pooling stills from different shots into one histogram would
//    mistake a sharp shot followed by a soft shot for two depths in one frame.
//    Across stills the layer count is the conservative lower median of the
//    per-still counts. Within each still, edge blurs are mapped to
//    u = log(s + 1) and read with a boundary-reflected Gaussian KDE and
//    valley-persistence mode merging on three complementary cues:
//    (a) Neighbourhood blur floor (15th-percentile blur over overlapping 2x2
//        block windows, ~40-48 px): separates spatially distinct focus planes
//        even when the sharp plane also holds soft forms, while staying
//        unimodal on one in-focus plane with soft discs and flat on a tilted
//        plate.
//    (b) Per-edge area-weighted density (each edge pixel weighted by 1/N in
//        its block so dense fine texture cannot drown out a softer layer):
//        separates co-located layers in the same neighbourhoods (a sharp foam
//        over a blurred foam, or sparse sharp reflections over a blurred foam)
//        when every blurred peak shows a narrow blur-floor pile-up (high peak
//        concentration relative to its share) separated by a deep valley.
//    (c) Direct 2-D speck and bokeh cue (when (a) and (b) see one layer and
//        the frame is not already mostly sharp edges): tiny pin-sharp glitter
//        specks (1-3 px across) have almost no perimeter area and can be
//        drowned out by large soft streaks and bokeh discs (4-10 px across).
//        Isolated sharp specks are found as local peaks surrounded by a closed
//        7x7 perimeter with no stroke exits, measured by sub-pixel-invariant
//        axis-paired diameters; soft bokeh discs are round, soft-edged local
//        peaks at sigma 1.8. Two depths are reported only when both groups are
//        present, spatially intermingled (not split across a tilted plane),
//        the non-speck background holds few sharp edges (so in-focus planes of
//        strokes and mixed discs are rejected), and the bokeh discs cluster
//        around one defocus diameter (tight IQR and CV).
//
// Motion layers. The flow of the physics read (`flowField`, block matching
// with sub-pixel refinement) on pairs a third of a second apart, then three
// fits to each pair's vectors: one translation; translation with a turn and a
// zoom about the vectors' centre; a full affine field. Their gains split the
// motion into translation, turn, zoom, shear and what no field explains (the
// scene's own motion). Speeds along a glide that spread 1.6 times or more (the fastest tenth over the slowest) are parallax too. A pair is a turn when the turn explains at least 30%
// and the shear less than half as much (a turn has no shear; parallax across a
// tilted scene brings equal parts of both); a glide when the vectors point one
// way (coherence |Σv|/Σ|v| at least 0.85) and translation explains half; a
// glide with parallax when, along the glide, the speeds fall into two groups
// (the near layer and the far one) or a sixth of the motion is shear or own.

import { quantile, median } from './watchimage.mjs';
import { flowField } from './watchphysics.mjs';

/** Pool an RGB24 frame's luminance by k (the physics read's own pooling): { w, h, d }. */
export function poolFrame(px, W, H, k) {
  const w = Math.floor(W / k), h = Math.floor(H / k), d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = ((y * k + j) * W + x * k + i) * 3; s += 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2]; }
    d[y * w + x] = Math.round(s / (k * k));
  }
  return { w, h, d };
}

/** 1-D k-means (k groups), seeded at evenly spaced quantiles: [{ m, v, n }] sorted by mean. */
function kmeans1(xs, k) {
  let c = Array.from({ length: k }, (_, i) => quantile(xs, (i + 0.5) / k));
  let g = [];
  for (let it = 0; it < 30; it++) {
    g = c.map(() => []);
    for (const x of xs) { let b = 0; for (let i = 1; i < k; i++) if (Math.abs(x - c[i]) < Math.abs(x - c[b])) b = i; g[b].push(x); }
    const nc = g.map((a, i) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : c[i]));
    if (nc.every((v, i) => Math.abs(v - c[i]) < 1e-6)) break;
    c = nc;
  }
  return g.map((a, i) => ({ m: c[i], v: a.length > 1 ? a.reduce((s, x) => s + (x - c[i]) ** 2, 0) / (a.length - 1) : 0, n: a.length, xs: a })).sort((a, b) => a.m - b.m);
}

/** Do adjacent groups stand apart: each big enough, separated by `sep` pooled spreads and `ratio` in value? */
function apart(gs, total, { share, sep, ratio, val }) {
  if (gs.some(g => g.n < share * total)) return false;
  for (let i = 1; i < gs.length; i++) {
    const a = gs[i - 1], b = gs[i], sd = Math.sqrt((a.v + b.v) / 2) || 1e-6;
    if ((b.m - a.m) / sd < sep || val(b.m) / Math.max(1e-6, val(a.m)) < ratio) return false;
  }
  return true;
}

/** Blur (in working pixels) read back from the fine-over-coarse gradient ratio. */
export const blurFromRatio = r => (r >= 2.85 ? 0 : r <= 1.02 ? 20 : Math.sqrt(Math.max(0, (4 - 0.49 * r * r) / (r * r - 1))));

/** Sensor-grain standard deviation (in 0..1 luminance) via Immerkaer's 3x3 zero-sum Laplacian MAD. */
function estimateNoise(L, w, h) {
  const vals = new Float32Array((((h - 2) >> 1) + 1) * (((w - 2) >> 1) + 1));
  let n = 0;
  for (let y = 1; y < h - 1; y += 2) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 2) {
      const p = row + x;
      const v = L[p - w - 1] - 2 * L[p - w] + L[p - w + 1]
        - 2 * L[p - 1] + 4 * L[p] - 2 * L[p + 1]
        + L[p + w - 1] - 2 * L[p + w] + L[p + w + 1];
      vals[n++] = v < 0 ? -v : v;
    }
  }
  if (!n) return 0;
  const slice = vals.subarray(0, n);
  slice.sort();
  return slice[n >> 1] / (6 * 0.67448975);
}

/** Light 3-tap separable smoothing [0.15, 0.70, 0.15] (variance 0.30) for the coarse 1-D normal profiles. */
function smoothLight(src, w, h) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    tmp[row] = 0.85 * src[row] + 0.15 * src[row + 1];
    for (let x = 1; x < w - 1; x++) tmp[row + x] = 0.15 * src[row + x - 1] + 0.7 * src[row + x] + 0.15 * src[row + x + 1];
    tmp[row + w - 1] = 0.15 * src[row + w - 2] + 0.85 * src[row + w - 1];
  }
  for (let y = 0; y < h; y++) {
    const r0 = (y > 0 ? y - 1 : 0) * w, r1 = y * w, r2 = (y < h - 1 ? y + 1 : h - 1) * w;
    for (let x = 0; x < w; x++) out[r1 + x] = 0.15 * tmp[r0 + x] + 0.7 * tmp[r1 + x] + 0.15 * tmp[r2 + x];
  }
  return out;
}

/** Separable Gaussian derivative gradients (and optional smoothed luminance `I`) at scale `sigma`. */
function gaussScale(src, w, h, sigma, wantI = false) {
  const r = Math.max(2, Math.ceil(2.8 * sigma)), len = 2 * r + 1;
  const g = new Float32Array(len), dg = new Float32Array(len);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += g[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < len; i++) { g[i] /= sum; dg[i] = ((i - r) / (sigma * sigma)) * g[i]; }
  let ramp = 0;
  for (let i = -r; i <= r; i++) ramp += i * dg[i + r];
  for (let i = 0; i < len; i++) dg[i] /= ramp;
  let g2 = 0, dg2 = 0;
  for (let i = 0; i < len; i++) { g2 += g[i] * g[i]; dg2 += dg[i] * dg[i]; }
  const noiseFactor = Math.sqrt(g2 * dg2);

  const tmpX = new Float32Array(w * h), tmpY = new Float32Array(w * h);
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h);
  const I = wantI ? new Float32Array(w * h) : null;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < r; x++) {
      let sx = 0, sy = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; const v = src[row + xx]; sx += dg[i + r] * v; sy += g[i + r] * v; }
      tmpX[row + x] = sx; tmpY[row + x] = sy;
    }
    for (let x = r; x < w - r; x++) {
      let sx = 0, sy = 0;
      const base = row + x - r;
      for (let k = 0; k < len; k++) { const v = src[base + k]; sx += dg[k] * v; sy += g[k] * v; }
      tmpX[row + x] = sx; tmpY[row + x] = sy;
    }
    for (let x = Math.max(r, w - r); x < w; x++) {
      let sx = 0, sy = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; const v = src[row + xx]; sx += dg[i + r] * v; sy += g[i + r] * v; }
      tmpX[row + x] = sx; tmpY[row + x] = sy;
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    if (y >= r && y < h - r) {
      for (let x = 0; x < w; x++) {
        let sx = 0, sy = 0, si = 0, p = (y - r) * w + x;
        if (wantI) {
          for (let k = 0; k < len; k++, p += w) { const gk = g[k]; sx += gk * tmpX[p]; sy += dg[k] * tmpY[p]; si += gk * tmpY[p]; }
          I[row + x] = si;
        } else {
          for (let k = 0; k < len; k++, p += w) { sx += g[k] * tmpX[p]; sy += dg[k] * tmpY[p]; }
        }
        gx[row + x] = sx; gy[row + x] = sy; mag[row + x] = Math.sqrt(sx * sx + sy * sy);
      }
    } else {
      for (let x = 0; x < w; x++) {
        let sx = 0, sy = 0, si = 0;
        for (let i = -r; i <= r; i++) {
          const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i, p = yy * w + x;
          const gk = g[i + r];
          sx += gk * tmpX[p]; sy += dg[i + r] * tmpY[p];
          if (wantI) si += gk * tmpY[p];
        }
        if (wantI) I[row + x] = si;
        gx[row + x] = sx; gy[row + x] = sy; mag[row + x] = Math.sqrt(sx * sx + sy * sy);
      }
    }
  }
  return { I, gx, gy, mag, noiseFactor };
}

function make1dDerivKernel(sigma) {
  const r = Math.max(2, Math.ceil(2.8 * sigma)), dg = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = -r; i <= r; i++) dg[i + r] = (i / (sigma * sigma)) * Math.exp(-(i * i) / (2 * sigma * sigma)) / sum;
  let ramp = 0;
  for (let i = -r; i <= r; i++) ramp += i * dg[i + r];
  for (let i = 0; i < dg.length; i++) dg[i] /= ramp;
  let n2 = 0;
  for (let i = 0; i < dg.length; i++) n2 += dg[i] * dg[i];
  return { dg, r, len: 2 * r + 1, sigma, nNorm: Math.sqrt(n2) };
}

// 1-D normal-profile derivative kernels: a fine pair on raw tangent-smoothed
// luminance (zero added blur along the normal, so 3-4 px walls and small dots
// read sharp) and a coarse pair on lightly smoothed luminance (high SNR for
// defocused edges up to 9 px).
const KA = make1dDerivKernel(0.55), KB = make1dDerivKernel(1.10);
const EFFA = KA.sigma, EFFB = KB.sigma, EFFA_2 = EFFA * EFFA, EFFB_2 = EFFB * EFFB;
const SMOOTH_VAR = 0.30;
const K1 = make1dDerivKernel(1.6), K2 = make1dDerivKernel(3.2);
const EFF1 = Math.sqrt(K1.sigma * K1.sigma + SMOOTH_VAR), EFF2 = Math.sqrt(K2.sigma * K2.sigma + SMOOTH_VAR);
const EFF1_2 = EFF1 * EFF1, EFF2_2 = EFF2 * EFF2;

function blurFrom1dRatio(r, aEff, bEff, a2, b2, p, pixVar = 0.25) {
  const rp = p === 1 ? r : p === 2 ? Math.sqrt(r) : Math.pow(r, 1 / p);
  if (rp >= bEff / aEff) return 0;
  if (rp <= 1.005) return 20;
  const rp2 = rp * rp, s2 = (b2 - a2 * rp2) / (rp2 - 1) - pixVar;
  return s2 > 0 ? Math.sqrt(s2) : 0;
}

const UMAX = Math.log(10), NBINS = 115, DU = UMAX / (NBINS - 1);

/** Reflected Gaussian KDE on u = log(blur + 1) in [0, log 10]; reflection at u = 0 preserves sharp-peak density. */
function kdeReflected(us, ws, bw) {
  const dens = new Float64Array(NBINS), hist = new Float64Array(NBINS);
  let wSum = 0;
  for (let i = 0; i < us.length; i++) {
    const w = ws ? ws[i] : 1, f = us[i] / DU;
    const j0 = Math.max(0, Math.min(NBINS - 2, Math.floor(f))), a = Math.max(0, Math.min(1, f - j0));
    hist[j0] += w * (1 - a); hist[j0 + 1] += w * a; wSum += w;
  }
  if (!(wSum > 0)) return dens;
  const norm = 1 / (wSum * bw * Math.sqrt(2 * Math.PI)), inv2 = 1 / (2 * bw * bw);
  for (let j = 0; j < NBINS; j++) {
    const uj = j * DU;
    let s = 0;
    for (let k = 0; k < NBINS; k++) {
      if (!hist[k]) continue;
      const uk = k * DU, d1 = uj - uk, d2 = uj + uk;
      s += hist[k] * (Math.exp(-d1 * d1 * inv2) + Math.exp(-d2 * d2 * inv2));
    }
    dens[j] = s * norm;
  }
  return dens;
}

/** Persistent modes of a KDE: iteratively merges adjacent peaks too close, too small, or without a deep valley. */
function findModes(dens, { minSepU = 0.62, minSepPx = 1.2, maxValleyRatio = 0.42, minShare = 0.01 } = {}) {
  const peaks = [];
  for (let j = 0; j < NBINS; j++) {
    const left = j === 0 ? -1 : dens[j - 1], right = j === NBINS - 1 ? -1 : dens[j + 1];
    if (dens[j] >= left && dens[j] > right && dens[j] > 1e-6) peaks.push(j);
  }
  if (peaks.length <= 1) return { peaks, valleys: [] };
  const valleyBetween = (a, b) => {
    let vi = a, vv = dens[a];
    for (let j = a + 1; j < b; j++) if (dens[j] < vv) { vv = dens[j]; vi = j; }
    return { i: vi, v: vv };
  };
  const peakShares = pks => {
    const cuts = [0];
    for (let i = 0; i < pks.length - 1; i++) cuts.push(valleyBetween(pks[i], pks[i + 1]).i);
    cuts.push(NBINS - 1);
    const total = dens.reduce((s, v) => s + v, 0) || 1;
    return pks.map((_, i) => { let s = 0; for (let j = cuts[i]; j <= cuts[i + 1]; j++) s += dens[j]; return s / total; });
  };
  while (peaks.length > 1) {
    const shares = peakShares(peaks);
    let worstIdx = -1, worstScore = Infinity;
    for (let i = 0; i < peaks.length - 1; i++) {
      const a = peaks[i], b = peaks[i + 1], ua = a * DU, ub = b * DU;
      const sa = Math.exp(ua) - 1, sb = Math.exp(ub) - 1;
      const val = valleyBetween(a, b), vRatio = val.v / (Math.min(dens[a], dens[b]) || 1e-9);
      const smallShare = Math.min(shares[i], shares[i + 1]);
      const tooClose = (ub - ua) < minSepU || (sb - sa) < minSepPx;
      const tooShallow = vRatio > maxValleyRatio, tooSmall = smallShare < minShare;
      if (tooClose || tooShallow || tooSmall) {
        const score = tooClose ? -10 + (ub - ua) : tooSmall ? -5 + smallShare : -vRatio;
        if (score < worstScore) { worstScore = score; worstIdx = i; }
      }
    }
    if (worstIdx < 0) break;
    // When a sharp boundary peak at u = 0 merges with a close sub-peak (e.g.
    // 1-3 px specks split across 0 and 0.8 px), keep the sharper boundary peak
    // so the true separation to a defocused layer is not artificially shrunk.
    const a = peaks[worstIdx], b = peaks[worstIdx + 1];
    const drop = (a === 0 && dens[a] >= 0.75 * dens[b] && (b - a) * DU < minSepU)
      ? worstIdx + 1
      : (dens[a] < dens[b] ? worstIdx : worstIdx + 1);
    peaks.splice(drop, 1);
  }
  const valleys = [];
  for (let i = 0; i < peaks.length - 1; i++) valleys.push(valleyBetween(peaks[i], peaks[i + 1]));
  return { peaks, valleys };
}

function weightedMedian(xs, ws) {
  const n = xs.length, idx = new Int32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  idx.sort((a, b) => xs[a] - xs[b]);
  let tot = 0;
  for (let i = 0; i < n; i++) tot += ws[i];
  const half = tot * 0.5;
  let acc = 0;
  for (let k = 0; k < n; k++) { const i = idx[k]; acc += ws[i]; if (acc >= half) return xs[i]; }
  return xs[idx[n - 1]];
}

const DIRS8 = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]];
// Closed 24-pixel perimeter of a 7x7 square (max(|dx|,|dy|) === 3) in clockwise
// order: no 1-px stroke or crossing passing through the centre can slip through
// a gap, whereas an isolated 1-3 px speck sits cleanly inside it.
const PERIM3 = [];
for (let dx = -3; dx <= 3; dx++) PERIM3.push([dx, -3]);
for (let dy = -2; dy <= 3; dy++) PERIM3.push([3, dy]);
for (let dx = 2; dx >= -3; dx--) PERIM3.push([dx, 3]);
for (let dy = 2; dy >= -2; dy--) PERIM3.push([-3, dy]);

/** Direct 2-D speck and bokeh cue: detects pin-sharp glitter (1-3 px) over soft bokeh discs of one size (4-10 px). */
function speckBokehCue(L, Ls, g0, g1, w, h, noise) {
  const g0mag = g0.mag, g1mag = g1.mag, I1 = g1.I;
  const sharpPts = [], bokehPts = [];
  const sharpMask = new Uint8Array(w * h);
  const minAmpSharp = Math.max(0.10, 6.5 * noise);
  const minAmpBokeh = Math.max(0.06, 5.5 * noise);
  const p3Buf = new Float64Array(24), ringBuf = new Float64Array(8), rays = new Float64Array(8);

  // Opposite-ray sum D_k = r_k + r_{k+4} stays round under sub-pixel shifts of
  // 1-2 px specks where single-ray rMax/rMin would look 3-4x elongated.
  const measureAxisDiam = (src, x0, y0, maxR, pk, bg) => {
    const half = bg + 0.5 * (pk - bg);
    for (let k = 0; k < 8; k++) {
      const dx = DIRS8[k][0], dy = DIRS8[k][1];
      let prevV = pk, hit = maxR;
      for (let d = 1; d <= maxR; d++) {
        const sx = x0 + d * dx, sy = y0 + d * dy;
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, p = iy * w + ix;
        const v = (src[p] + (src[p + 1] - src[p]) * fx) * (1 - fy) + (src[p + w] + (src[p + w + 1] - src[p + w]) * fx) * fy;
        if (v <= half) { hit = (d - 1) + (prevV - half) / (prevV - v || 1); break; }
        prevV = v;
      }
      if (hit >= maxR) return null;
      rays[k] = hit;
    }
    let dMin = Infinity, dMax = 0, dSum = 0;
    for (let k = 0; k < 4; k++) {
      const dk = rays[k] + rays[k + 4];
      if (dk < dMin) dMin = dk;
      if (dk > dMax) dMax = dk;
      dSum += dk;
    }
    return { diam: dSum / 4, aspect: dMax / (dMin || 0.1) };
  };

  // 1. Pin-sharp isolated bright specks (1-3 px across); maxima are taken on
  //    lightly smoothed luminance so flat-top 2x2 specks do not tie themselves out.
  for (let y = 5; y < h - 5; y++) {
    const row = y * w;
    for (let x = 5; x < w - 5; x++) {
      const p = row + x, v = Ls[p];
      if (v <= Ls[p - 1] || v < Ls[p + 1] || v <= Ls[p - w] || v < Ls[p + w]
        || v <= Ls[p - w - 1] || v <= Ls[p - w + 1] || v < Ls[p + w - 1] || v < Ls[p + w + 1]) continue;
      if (sharpMask[p]) continue;
      const pk = L[p];
      for (let k = 0; k < 24; k++) p3Buf[k] = L[(y + PERIM3[k][1]) * w + x + PERIM3[k][0]];
      const sorted = Float64Array.from(p3Buf).sort();
      const bg = 0.5 * (sorted[11] + sorted[12]);
      const amp = pk - bg;
      if (amp < minAmpSharp) continue;
      const exitThr = bg + 0.35 * amp;
      let brightExits = 0, runs = 0;
      for (let k = 0; k < 24; k++) {
        if (p3Buf[k] > exitThr) { brightExits++; if (k === 0 || p3Buf[k - 1] <= exitThr) runs++; }
      }
      if (p3Buf[0] > exitThr && p3Buf[23] > exitThr && runs > 1) runs--;
      if (runs >= 2 || brightExits >= 4) continue;
      const dm = measureAxisDiam(L, x, y, 4, pk, bg);
      if (!dm || dm.diam > 3.6 || dm.aspect > 1.9) continue;
      sharpPts.push({ x, y, d: dm.diam });
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) sharpMask[(y + dy) * w + (x + dx)] = 1;
    }
  }
  if (sharpPts.length < 8) return null;

  // 2. Soft bokeh discs (4 to 11.5 px across, isolated, round, soft-edged).
  for (let y = 10; y < h - 10; y++) {
    const row = y * w;
    for (let x = 10; x < w - 10; x++) {
      const p = row + x;
      if (sharpMask[p]) continue;
      const v = I1[p];
      if (v <= I1[p - 1] || v < I1[p + 1] || v <= I1[p - w] || v < I1[p + w]) continue;
      let isMax = true;
      for (let dy = -2; dy <= 2 && isMax; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        if (I1[(y + dy) * w + x + dx] > v) { isMax = false; break; }
      }
      if (!isMax) continue;
      for (let k = 0; k < 8; k++) ringBuf[k] = Ls[Math.round(y + 9 * DIRS8[k][1]) * w + Math.round(x + 9 * DIRS8[k][0])];
      ringBuf.sort();
      const bg = 0.5 * (ringBuf[3] + ringBuf[4]);
      const pk = Ls[p], amp = pk - bg;
      if (amp < minAmpBokeh || ringBuf[6] - bg > 0.35 * amp) continue;
      const dm = measureAxisDiam(Ls, x, y, 9, pk, bg);
      if (!dm || dm.diam < 4.2 || dm.diam > 11.5 || dm.aspect > 1.65) continue;
      let ringG0 = 0;
      const rRing = dm.diam * 0.5;
      for (let k = 0; k < 8; k++) {
        const rx = Math.round(x + rRing * DIRS8[k][0]), ry = Math.round(y + rRing * DIRS8[k][1]);
        if (rx >= 0 && ry >= 0 && rx < w && ry < h) ringG0 += g0mag[ry * w + rx];
      }
      ringG0 /= 8;
      // Crisp hard-edged dots in focus have ringG0/amp ~ 0.45-0.65; blurred
      // bokeh discs sit well below 0.34.
      if (ringG0 / amp > 0.34) continue;
      bokehPts.push({ x, y, d: dm.diam });
    }
  }
  if (bokehPts.length < 8) return null;

  // 3. Spatial intermingling: sharp specks must lie across the bokeh field,
  //    not segregated onto opposite halves of a tilted plane.
  const maxDist2 = (0.20 * Math.min(w, h)) ** 2;
  let nearCnt = 0;
  for (const s of sharpPts) {
    for (const b of bokehPts) {
      const dx = s.x - b.x, dy = s.y - b.y;
      if (dx * dx + dy * dy <= maxDist2) { nearCnt++; break; }
    }
  }
  if (nearCnt < 0.5 * sharpPts.length) return null;

  const sxm = sharpPts.reduce((a, p) => a + p.x, 0) / sharpPts.length;
  const sym = sharpPts.reduce((a, p) => a + p.y, 0) / sharpPts.length;
  const bxm = bokehPts.reduce((a, p) => a + p.x, 0) / bokehPts.length;
  const bym = bokehPts.reduce((a, p) => a + p.y, 0) / bokehPts.length;
  const cdx = bxm - sxm, cdy = bym - sym, cdl = Math.hypot(cdx, cdy);
  if (cdl > 1) {
    const ex = cdx / cdl, ey = cdy / cdl;
    let vs = 0, vb = 0, sSide = 0;
    for (const p of sharpPts) { const t = (p.x - sxm) * ex + (p.y - sym) * ey; vs += t * t; }
    for (const p of bokehPts) { const t = (p.x - sxm) * ex + (p.y - sym) * ey; vb += (t - cdl) ** 2; if (t <= 0) sSide++; }
    vs /= sharpPts.length; vb /= bokehPts.length;
    const fisher = cdl / (Math.sqrt(0.5 * (vs + vb)) || 1);
    if (fisher > 0.90 || sSide / bokehPts.length < 0.22) return null;
  }

  // 4. Non-speck background check: outside the detected specks, a real
  //    glitter-over-bokeh shot has a soft background rather than dense sharp
  //    non-speck strokes (g0 >= 1.70 * g1 corresponds to blur < 0.85 px).
  const sig0 = noise * g0.noiseFactor, sig1 = noise * g1.noiseFactor;
  const thr0 = Math.max(0.015, 5.5 * sig0), thr1 = Math.max(0.004, 5.5 * sig1);
  let nsFine = 0, nsMed = 0;
  for (let y = 5; y < h - 5; y += 2) {
    const row = y * w;
    for (let x = 5; x < w - 5; x += 2) {
      const p = row + x;
      if (sharpMask[p]) continue;
      if (g1mag[p] >= thr1) nsMed++;
      if (g0mag[p] >= thr0 && g0mag[p] >= 1.70 * g1mag[p]) nsFine++;
    }
  }
  if (nsMed > 0 && nsFine / nsMed > 0.14) return null;

  // 5. Bokeh discs must cluster around one defocus size, not span arbitrarily
  //    sized soft forms on an in-focus plane.
  const sharpDiams = sharpPts.map(p => p.d);
  const bokehDiams = bokehPts.map(p => p.d).sort((a, b) => a - b);
  const medS = median(sharpDiams);
  const medB = bokehDiams[bokehDiams.length >> 1];
  const iqrB = (bokehDiams[Math.floor(0.75 * (bokehDiams.length - 1))] - bokehDiams[Math.floor(0.25 * (bokehDiams.length - 1))]) / (medB || 1);
  const meanB = bokehDiams.reduce((a, b) => a + b, 0) / bokehDiams.length;
  const sdB = Math.sqrt(bokehDiams.reduce((a, b) => a + (b - meanB) ** 2, 0) / bokehDiams.length);
  const cvB = sdB / (meanB || 1);
  if (medB / Math.max(0.8, medS) >= 2.2 && iqrB <= 0.32 && cvB <= 0.28) {
    return {
      sharpN: sharpPts.length, bokehN: bokehPts.length,
      sharpBlur: Math.max(0, (medS - 1.5) / 2.355),
      bokehBlur: medB / 2.355,
    };
  }
  return null;
}

/** Focus layers read on a single working still. */
function sharpnessStill(img) {
  const { w, h, L } = img;
  if (w < 12 || h < 12) return null;
  const edgeBlurs = [], edgeWeights = [], neighFloors = [];
  let activeBlocks = 0, smoothBlocks = 0;

  const FHALF = 7, FPLEN = 2 * FHALF + 1, fProf = new Float32Array(FPLEN);
  const HALF = 14, PLEN = 2 * HALF + 1, prof = new Float32Array(PLEN);
  const kadg = KA.dg, kar = KA.r, kalen = KA.len, kbdg = KB.dg, kbr = KB.r, kblen = KB.len;
  const k1dg = K1.dg, k1r = K1.r, k1len = K1.len, k2dg = K2.dg, k2r = K2.r, k2len = K2.len;

  const conv = (buf, plen, dg, r, len, c) => {
    let s = 0;
    const base = c - r;
    if (base >= 0 && base + len <= plen) {
      for (let i = 0; i < len; i++) s += dg[i] * buf[base + i];
    } else {
      for (let i = 0; i < len; i++) {
        const j = base + i;
        s += dg[i] * buf[j < 0 ? 0 : j >= plen ? plen - 1 : j];
      }
    }
    return s;
  };

  const noise = estimateNoise(L, w, h);
  const Ls = smoothLight(L, w, h);
  const g0 = gaussScale(L, w, h, 0.8, false), g1 = gaussScale(L, w, h, 1.8, true);

  const sig0 = noise * g0.noiseFactor, sig1 = noise * g1.noiseFactor;
  const thr0 = Math.max(0.015, 5.5 * sig0), thr1 = Math.max(0.004, 5.5 * sig1);
  const sigA1d = noise * 0.612 * KA.nNorm;
  const thr11d = Math.max(0.003, 4.0 * noise * 0.55 * K1.nNorm);
  const wMax = w - 1.001, hMax = h - 1.001;

  const sampleL = (arr, sx, sy) => {
    if (sx < 0) sx = 0; else if (sx > wMax) sx = wMax;
    if (sy < 0) sy = 0; else if (sy > hMax) sy = hMax;
    const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, p = y0 * w + x0;
    const a = arr[p] + (arr[p + 1] - arr[p]) * fx;
    const b = arr[p + w] + (arr[p + w + 1] - arr[p + w]) * fx;
    return a + (b - a) * fy;
  };

  const g1x = g1.gx, g1y = g1.gy;
  const dirG1 = (sx, sy, nx, ny) => sampleL(g1x, sx, sy) * nx + sampleL(g1y, sx, sy) * ny;

  const measure1D = (x, y, nx, ny, fromFine) => {
    let bFine = null;
    if (fromFine) {
      const tx = -ny, ty = nx;
      for (let u = -FHALF; u <= FHALF; u++) {
        const bx = x + u * nx, by = y + u * ny;
        fProf[u + FHALF] = 0.5 * sampleL(L, bx, by) + 0.25 * sampleL(L, bx + tx, by + ty) + 0.25 * sampleL(L, bx - tx, by - ty);
      }
      let ma = 0, ua = 0, mb = 0;
      for (let u = -1; u <= 1; u++) { const v = conv(fProf, FPLEN, kadg, kar, kalen, u + FHALF); if (v > ma) { ma = v; ua = u; } }
      for (let u = -2; u <= 2; u++) { const v = conv(fProf, FPLEN, kbdg, kbr, kblen, u + FHALF); if (v > mb) mb = v; }
      if (ma > 5.0 * sigA1d && mb > 1e-6 && ma > mb + 2.0 * sigA1d) {
        const mac = Math.sqrt(Math.max(0, ma * ma - sigA1d * sigA1d)), rab = mac / mb;
        let dz = Infinity;
        const oppA = 0.35 * ma;
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          let crossed = false, d0 = 0, maxOpp = 0, prevV = ma;
          for (let d = 1; d <= 5; d++) {
            const idx = ua + sgn * d + FHALF;
            if (idx < 1 || idx >= FPLEN - 1) break;
            const v = conv(fProf, FPLEN, kadg, kar, kalen, idx);
            if (!crossed) { if (v <= 0) { crossed = true; d0 = (d - 1) + prevV / (prevV - v || 1); } prevV = v; }
            else { if (-v > maxOpp) maxOpp = -v; else if (-v < 0.7 * maxOpp && maxOpp > oppA) break; }
          }
          if (crossed && maxOpp > oppA && d0 < dz) dz = d0;
        }
        const bLab = blurFrom1dRatio(rab, EFFA, EFFB, EFFA_2, EFFB_2, 2, 0.28);
        const Sa = Math.sqrt(bLab * bLab + EFFA_2);
        const lw = dz === Infinity ? 0 : Math.max(0, Math.min(1, (1.48 - dz / Sa) / 0.30));
        bFine = blurFrom1dRatio(rab, EFFA, EFFB, EFFA_2, EFFB_2, 1 + lw, 0.28);
        if (bFine <= 0.8) return bFine;
      }
    }

    for (let u = -HALF; u <= HALF; u++) prof[u + HALF] = sampleL(Ls, x + u * nx, y + u * ny);
    let m1 = 0, u1 = 0;
    for (let u = -2; u <= 2; u++) { const v = conv(prof, PLEN, k1dg, k1r, k1len, u + HALF); if (v > m1) { m1 = v; u1 = u; } }
    if (m1 < thr11d) return bFine;
    let m2 = 0;
    for (let u = u1 - 2; u <= u1 + 2; u++) { const v = conv(prof, PLEN, k2dg, k2r, k2len, u + HALF); if (v > m2) m2 = v; }
    if (m2 < 1e-6) return bFine;

    let dZero = Infinity;
    const oppThr = 0.35 * m1;
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      let crossed = false, dz = 0, maxOpp = 0, prevV = m1;
      for (let d = 1; d <= 10; d++) {
        const idx = u1 + sgn * d;
        if (idx < -11 || idx > 11) break;
        const v = conv(prof, PLEN, k1dg, k1r, k1len, idx + HALF);
        if (!crossed) { if (v <= 0) { crossed = true; dz = (d - 1) + prevV / (prevV - v || 1); } prevV = v; }
        else { if (-v > maxOpp) maxOpp = -v; else if (-v < 0.7 * maxOpp && maxOpp > oppThr) break; }
      }
      if (crossed && maxOpp > oppThr && dz < dZero) dZero = dz;
    }

    const r12 = m1 / m2;
    const bL12 = blurFrom1dRatio(r12, EFF1, EFF2, EFF1_2, EFF2_2, 2, 0.25);
    const S1tot = Math.sqrt(bL12 * bL12 + EFF1_2);
    const lineWeight = dZero === Infinity ? 0 : Math.max(0, Math.min(1, (2.05 - dZero / S1tot) / 0.65));
    let b12 = blurFrom1dRatio(r12, EFF1, EFF2, EFF1_2, EFF2_2, 1 + lineWeight, 0.25);

    // On soft detections (b >= 2 px), test the normal profile against shading
    // domes and wide glows so slope kinks and kernel-ceiling collapse do not
    // pile up as a false defocused layer.
    if (b12 >= 2.0) {
      const x1 = x + u1 * nx, y1 = y + u1 * ny;
      const gPeak = dirG1(x1, y1, nx, ny);
      if (gPeak > 1e-6) {
        const cut25 = 0.25 * gPeak, cut15 = 0.15 * gPeak;
        let dPlus25 = 0, dMinus25 = 0, dPlus15 = 0, dMinus15 = 0;
        for (let d = 1; d <= 32; d++) {
          const v = dirG1(x1 + d * nx, y1 + d * ny, nx, ny);
          if (!dPlus25 && v <= cut25) dPlus25 = d;
          if (v <= cut15) { dPlus15 = d; break; }
          dPlus15 = d;
        }
        if (!dPlus25) dPlus25 = dPlus15;
        for (let d = 1; d <= 32; d++) {
          const v = dirG1(x1 - d * nx, y1 - d * ny, nx, ny);
          if (!dMinus25 && v <= cut25) dMinus25 = d;
          if (v <= cut15) { dMinus15 = d; break; }
          dMinus15 = d;
        }
        if (!dMinus25) dMinus25 = dMinus15;

        const dLong = Math.max(dPlus25, dMinus25), dShort = Math.max(1, Math.min(dPlus25, dMinus25));
        if (dLong >= 6 && dLong / dShort >= 2.3) return 20;

        const iMid = sampleL(g1.I, x1, y1);
        const iHi = sampleL(g1.I, x1 + dPlus15 * nx, y1 + dPlus15 * ny);
        const iLo = sampleL(g1.I, x1 - dMinus15 * nx, y1 - dMinus15 * ny);
        const dI = iHi - iLo;
        if (dI > 1e-5) {
          const fPos = (iMid - iLo) / dI;
          if (dLong >= 5 && Math.abs(fPos - 0.5) >= 0.24) return 20;
          const kShape = 2.5066 - 0.8579 * lineWeight;
          const sRise2 = (dI / (kShape * gPeak)) ** 2 - 1.8 * 1.8;
          const bRise = sRise2 > 0 ? Math.sqrt(sRise2) : 0;
          if (bRise > 9) return 20;
          if (b12 >= 4.0 && bRise > b12) b12 = bRise;
        }
      }
    }

    if (bFine != null && bFine < 1.8) {
      const t = (bFine - 0.8) / 1.0;
      return bFine * (1 - t) + b12 * t;
    }
    return b12;
  };

  const g0mag = g0.mag, g0x = g0.gx, g0y = g0.gy, g1mag = g1.mag;
  const nmsAt = (mag, gx, gy, x, y, p, m) => {
    const nx = gx[p] / m, ny = gy[p] / m;
    const sx1 = x + nx, sy1 = y + ny, x1 = sx1 | 0, y1 = sy1 | 0, fx1 = sx1 - x1, fy1 = sy1 - y1, p1 = y1 * w + x1;
    const m1 = (mag[p1] + (mag[p1 + 1] - mag[p1]) * fx1) * (1 - fy1) + (mag[p1 + w] + (mag[p1 + w + 1] - mag[p1 + w]) * fx1) * fy1;
    if (m < m1) return false;
    const sx2 = x - nx, sy2 = y - ny, x2 = sx2 | 0, y2 = sy2 | 0, fx2 = sx2 - x2, fy2 = sy2 - y2, p2 = y2 * w + x2;
    const m2 = (mag[p2] + (mag[p2 + 1] - mag[p2]) * fx2) * (1 - fy2) + (mag[p2 + w] + (mag[p2 + w + 1] - mag[p2 + w]) * fx2) * fy2;
    return m > m2;
  };

  const bs = Math.max(20, Math.round(24 * (w / 640)));
  const nbx = Math.ceil(w / bs), nby = Math.ceil(h / bs);
  const blkEdges = Array.from({ length: nbx * nby }, () => []);
  const blkSmooth = new Int32Array(nbx * nby);
  const nearFine = new Uint8Array(w * h);

  for (let y = 4; y < h - 4; y++) {
    const by = Math.floor(y / bs) * nbx, row = y * w;
    for (let x = 4; x < w - 4; x++) {
      const p = row + x, m0 = g0mag[p];
      if (m0 < thr0 || m0 < g1mag[p] + 3 * sig0 || !nmsAt(g0mag, g0x, g0y, x, y, p, m0)) continue;
      const b = measure1D(x, y, g0x[p] / m0, g0y[p] / m0, true);
      if (b == null) continue;
      const bi = by + Math.floor(x / bs);
      // Past a blur of 9 the edge is a ramp, not an edge (smooth shading
      // reads the same as a far defocus), so it counts as smooth shading.
      if (b > 9) { blkSmooth[bi]++; continue; }
      blkEdges[bi].push(b);
      for (let dy = -2; dy <= 2; dy++) { const r2 = (y + dy) * w + x; nearFine[r2 - 2] = nearFine[r2 - 1] = nearFine[r2] = nearFine[r2 + 1] = nearFine[r2 + 2] = 1; }
    }
  }

  for (let y = 5; y < h - 5; y++) {
    const by = Math.floor(y / bs) * nbx, row = y * w;
    for (let x = 5; x < w - 5; x++) {
      const p = row + x, m1 = g1mag[p];
      if (m1 < thr1 || nearFine[p] || !nmsAt(g1mag, g1x, g1y, x, y, p, m1)) continue;
      const b = measure1D(x, y, g1x[p] / m1, g1y[p] / m1, false);
      if (b == null) continue;
      const bi = by + Math.floor(x / bs);
      if (b > 9) { blkSmooth[bi]++; continue; }
      blkEdges[bi].push(b);
    }
  }

  // A block dominated by smooth shading (no sharp edge and at least twice as
  // many smooth detections as remaining edges) is shading rather than a
  // defocused layer, so its leftover ramp detections are not fed into the KDE.
  for (let bi = 0; bi < blkEdges.length; bi++) {
    const arr = blkEdges[bi];
    const hasSharp = arr.some(b => b < 1.2);
    if (!arr.length || (!hasSharp && blkSmooth[bi] >= Math.max(3, 2 * arr.length))) {
      if (blkSmooth[bi] >= 3) smoothBlocks++;
      blkEdges[bi] = [];
      continue;
    }
    activeBlocks++;
    const wt = 1 / arr.length;
    for (let i = 0; i < arr.length; i++) { edgeBlurs.push(arr[i]); edgeWeights.push(wt); }
  }
  // Neighbourhood blur floor over overlapping 2x2 block windows (~40-48 px):
  // an isolated soft disc on an in-focus plane shares its window with sharp
  // strokes, whereas a defocused region has no sharp edges across the window.
  for (let by = 0; by < nby - 1; by++) for (let bx = 0; bx < nbx - 1; bx++) {
    const comb = [];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const arr = blkEdges[(by + dy) * nbx + (bx + dx)];
      for (let i = 0; i < arr.length; i++) comb.push(arr[i]);
    }
    if (comb.length >= 6) {
      comb.sort((a, b) => a - b);
      neighFloors.push(comb[Math.floor(0.15 * (comb.length - 1))]);
    }
  }

  if (activeBlocks < 8 || edgeBlurs.length < 40) return null;

  const smoothShare = smoothBlocks / (smoothBlocks + activeBlocks);
  const edgeUs = new Float64Array(edgeBlurs.length);
  for (let i = 0; i < edgeBlurs.length; i++) edgeUs[i] = Math.log(edgeBlurs[i] + 1);
  const floorUs = new Float64Array(neighFloors.length);
  for (let i = 0; i < neighFloors.length; i++) floorUs[i] = Math.log(neighFloors[i] + 1);

  const dFloor = kdeReflected(floorUs, null, 0.16);
  const mFloor = findModes(dFloor, { minSepU: 0.60, minSepPx: 1.2, maxValleyRatio: 0.28, minShare: 0.12 });

  // A soft peak sitting against the 9-px ceiling or as a broad shoulder when
  // smooth shading covers much of the frame is clipped shading, not a layer.
  const fPeaks = mFloor.peaks.slice();
  if (fPeaks.length > 1) {
    for (let i = fPeaks.length - 1; i >= 1; i--) {
      const pk = fPeaks[i], sPx = Math.exp(pk * DU) - 1;
      const atCeiling = dFloor[NBINS - 1] >= 0.22 * dFloor[pk];
      const shadingTail = sPx >= 5.5 && smoothShare >= 0.20;
      const domeShoulder = sPx >= 2.5 && smoothShare >= 0.25 && dFloor[pk] < 1.8;
      if (atCeiling || shadingTail || domeShoulder) fPeaks.splice(i, 1);
    }
  }
  const fValleys = [];
  for (let i = 0; i < fPeaks.length - 1; i++) {
    let vi = fPeaks[i], vv = dFloor[fPeaks[i]];
    for (let j = fPeaks[i] + 1; j < fPeaks[i + 1]; j++) if (dFloor[j] < vv) { vv = dFloor[j]; vi = j; }
    fValleys.push({ i: vi, v: vv });
  }

  const dEdge = kdeReflected(edgeUs, edgeWeights, 0.18);
  const mEdgeRaw = findModes(dEdge, { minSepU: 0.65, minSepPx: 1.3, maxValleyRatio: 0.40, minShare: 0.008 });

  let usePeaks = fPeaks, useValleys = fValleys, dUse = dFloor;
  if (mEdgeRaw.peaks.length > usePeaks.length) {
    const pks = mEdgeRaw.peaks.slice();
    const valleyBetween = (a, b) => { let vi = a, vv = dEdge[a]; for (let j = a + 1; j < b; j++) if (dEdge[j] < vv) { vv = dEdge[j]; vi = j; } return { i: vi, v: vv }; };
    while (pks.length > 1) {
      const vals = [];
      for (let i = 0; i < pks.length - 1; i++) vals.push(valleyBetween(pks[i], pks[i + 1]));
      const totalD = dEdge.reduce((s, v) => s + v, 0) || 1;
      const cuts = [0, ...vals.map(v => v.i), NBINS - 1];
      const shares = pks.map((_, i) => { let s = 0; for (let j = cuts[i]; j <= cuts[i + 1]; j++) s += dEdge[j]; return s / totalD; });
      const rawCounts = new Int32Array(pks.length);
      for (let i = 0; i < edgeUs.length; i++) {
        let g = 0; while (g < vals.length && edgeUs[i] >= vals[g].i * DU) g++;
        rawCounts[g]++;
      }
      let badIdx = -1;
      for (let i = 0; i < pks.length; i++) {
        const pk = pks[i], sh = shares[i], sPx = Math.exp(pk * DU) - 1;
        const conc = dEdge[pk] / (sh || 1e-9);
        const vAdj = Math.max(i > 0 ? vals[i - 1].v : 0, i < vals.length ? vals[i].v : 0);
        const vRatio = vAdj / (dEdge[pk] || 1e-9);
        const atCeiling = sPx >= 5.5 && (dEdge[NBINS - 1] >= 0.22 * dEdge[pk] || smoothShare >= 0.20);
        const domeShoulder = sPx >= 2.5 && smoothShare >= 0.25 && conc < 2.2;
        const ok = sPx >= 1.5
          // A co-located defocused layer must show a narrow blur-floor pile-up
          // (concentrated peak, deep valley, substantial share), not a broad
          // tail of naturally soft forms or shading in focus.
          ? (!atCeiling && !domeShoulder && sh >= 0.18 && vRatio <= 0.38 && conc >= 1.55)
          // A sharp foreground layer (e.g. sparse reflections over a blurred
          // foam) can hold a small share as long as it has real edge support
          // and sits across a clear valley from the defocused layer.
          : (sh >= 0.008 && rawCounts[i] >= 60 && vRatio <= 0.38);
        if (!ok) { badIdx = i; break; }
      }
      if (badIdx < 0) break;
      pks.splice(badIdx, 1);
    }
    if (pks.length > usePeaks.length) {
      usePeaks = pks;
      useValleys = [];
      for (let i = 0; i < pks.length - 1; i++) useValleys.push(valleyBetween(pks[i], pks[i + 1]));
      dUse = dEdge;
    }
  }

  let totalW = 0, sharpW = 0;
  for (let i = 0; i < edgeBlurs.length; i++) { totalW += edgeWeights[i]; if (edgeBlurs[i] < 1) sharpW += edgeWeights[i]; }
  const sharpShare = sharpW / totalW;

  if (usePeaks.length === 1 && sharpShare < 0.55) {
    const speckSplit = speckBokehCue(L, Ls, g0, g1, w, h, noise);
    if (speckSplit) {
      const cutBlur = Math.sqrt(Math.max(0.5, speckSplit.sharpBlur + 0.5) * Math.max(1.5, speckSplit.bokehBlur));
      const g0b = [], g0w = [], g1b = [], g1w = [];
      let w0s = 0;
      for (let i = 0; i < edgeBlurs.length; i++) {
        if (edgeBlurs[i] < cutBlur) { g0b.push(edgeBlurs[i]); g0w.push(edgeWeights[i]); w0s += edgeWeights[i]; }
        else { g1b.push(edgeBlurs[i]); g1w.push(edgeWeights[i]); }
      }
      const px0 = g0b.length ? weightedMedian(g0b, g0w) : speckSplit.sharpBlur;
      const px1 = g1b.length ? weightedMedian(g1b, g1w) : speckSplit.bokehBlur;
      const sh0 = g0b.length ? w0s / totalW : speckSplit.sharpN / (speckSplit.sharpN + speckSplit.bokehN);
      return {
        count: 2, blocks: activeBlocks, edges: edgeBlurs.length, smoothShare, sharpShare,
        blurPx: weightedMedian(edgeBlurs, edgeWeights),
        layers: [
          { share: sh0, blurPx: px0, blur: (px0 / w) * 100 },
          { share: 1 - sh0, blurPx: px1, blur: (px1 / w) * 100 },
        ],
      };
    }
  }

  if (usePeaks.length > 3) {
    const top = usePeaks.map(p => ({ p, h: dUse[p] })).sort((a, b) => b.h - a.h).slice(0, 3).sort((a, b) => a.p - b.p).map(x => x.p);
    usePeaks = top;
    useValleys = [];
    for (let i = 0; i < top.length - 1; i++) {
      let vi = top[i], vv = dUse[top[i]];
      for (let j = top[i] + 1; j < top[i + 1]; j++) if (dUse[j] < vv) { vv = dUse[j]; vi = j; }
      useValleys.push({ i: vi, v: vv });
    }
  }

  const cutUs = useValleys.map(v => v.i * DU);
  const groups = Array.from({ length: usePeaks.length }, () => ({ bs: [], ws: [], wSum: 0 }));
  for (let i = 0; i < edgeBlurs.length; i++) {
    const b = edgeBlurs[i], u = edgeUs[i], wt = edgeWeights[i];
    let g = 0;
    while (g < cutUs.length && u >= cutUs[g]) g++;
    groups[g].bs.push(b); groups[g].ws.push(wt); groups[g].wSum += wt;
  }
  const kept = groups.filter(g => g.bs.length > 0);
  return {
    count: kept.length,
    blocks: activeBlocks,
    edges: edgeBlurs.length,
    smoothShare,
    sharpShare,
    blurPx: weightedMedian(edgeBlurs, edgeWeights),
    layers: kept.map(g => {
      const px = weightedMedian(g.bs, g.ws);
      return { share: g.wSum / totalW, blurPx: px, blur: (px / w) * 100 };
    }),
  };
}

/** Focus layers over working stills (from `toWork`), read per still so separate shots do not merge into false layers. */
export function sharpnessLayers(imgs) {
  if (!imgs?.length) return null;
  const perStill = imgs.map(sharpnessStill).filter(Boolean);
  if (!perStill.length) return null;
  if (perStill.length === 1) return perStill[0];
  const counts = perStill.map(r => r.count).sort((a, b) => a - b);
  const count = counts[Math.floor((counts.length - 1) / 2)];
  const match = perStill.filter(r => r.count === count);
  const w0 = imgs[0].w;
  const rawLayers = Array.from({ length: count }, (_, k) => ({
    share: median(match.map(r => r.layers[k].share)),
    blurPx: median(match.map(r => r.layers[k].blurPx)),
  }));
  const shSum = rawLayers.reduce((s, l) => s + l.share, 0) || 1;
  return {
    count,
    blocks: perStill.reduce((s, r) => s + r.blocks, 0),
    edges: perStill.reduce((s, r) => s + r.edges, 0),
    smoothShare: median(perStill.map(r => r.smoothShare)),
    sharpShare: median(perStill.map(r => r.sharpShare)),
    blurPx: median(perStill.map(r => r.blurPx)),
    layers: rawLayers.map(l => ({ share: l.share / shSum, blurPx: l.blurPx, blur: (l.blurPx / w0) * 100 })),
  };
}

/** Fits to one set of vectors (see the head of the file). */
function fitCore(V) {
  const n = V.length;
  let su = 0, sv = 0, xm = 0, ym = 0, tot = 0, mag = 0;
  for (const p of V) { su += p.dx; sv += p.dy; xm += p.x; ym += p.y; tot += p.dx * p.dx + p.dy * p.dy; mag += Math.hypot(p.dx, p.dy); }
  const tu = su / n, tv = sv / n; xm /= n; ym /= n;
  let resT = 0, Sxx = 0, Syy = 0, Sxy = 0, Sxu = 0, Syu = 0, Sxv = 0, Syv = 0;
  for (const p of V) {
    const x = p.x - xm, y = p.y - ym, u = p.dx - tu, v = p.dy - tv;
    resT += u * u + v * v; Sxx += x * x; Syy += y * y; Sxy += x * y; Sxu += x * u; Syu += y * u; Sxv += x * v; Syv += y * v;
  }
  const r2 = Sxx + Syy || 1e-9;
  const om = (Sxv - Syu) / r2, s = (Sxu + Syv) / r2;
  const rotG = om * om * r2, zoomG = s * s * r2, resR = Math.max(0, resT - rotG - zoomG);
  const det = Sxx * Syy - Sxy * Sxy || 1e-9;
  const a = (Sxu * Syy - Syu * Sxy) / det, b = (Syu * Sxx - Sxu * Sxy) / det, c = (Sxv * Syy - Syv * Sxy) / det, d = (Syv * Sxx - Sxv * Sxy) / det;
  const resA = Math.max(0, resT - (a * Sxu + b * Syu) - (c * Sxv + d * Syv));
  const t = tot || 1e-9;
  const coh = mag > 0 ? Math.hypot(su, sv) / mag : 0;
  // Speeds along the glide's direction, for two groups.
  const el = Math.hypot(tu, tv) || 1, ex = tu / el, ey = tv / el;
  const along = V.map(p => p.dx * ex + p.dy * ey);
  // Two layers when the speeds along the glide fall into two groups four
  // pooled spreads apart (a continuum split in two, as a tilted scene gives,
  // sits 3.5 apart), the ratio of their medians; and the speeds' spread, the
  // 90th over the 10th percentile, for parallax that is a gradient.
  let parallax = null, spread = null;
  if (coh >= 0.85) {
    const g = kmeans1(along, 2);
    if (g[0].m > 0 && apart(g, n, { share: 0.15, sep: 4, ratio: 1.3, val: m => m })) parallax = median(g[1].xs) / median(g[0].xs);
    const p10 = quantile(along, 0.1), p90 = quantile(along, 0.9);
    if (p10 > 0) spread = p90 / p10;
  }
  // Where the turn's field is still: the centre of the turn, in the vectors' own pixels.
  const centre = Math.abs(om) > 1e-6 ? [xm - tv / om, ym + tu / om] : null;
  const resid = V.map(p => { const x = p.x - xm, y = p.y - ym; return Math.hypot(p.dx - tu - a * x - b * y, p.dy - tv - c * x - d * y); });
  return { resid, centre, trans: 1 - resT / t, rot: rotG / t, zoom: zoomG / t, shear: Math.max(0, resR - resA) / t, own: resA / t, coh, om, speed: median(V.map(p => Math.hypot(p.dx, p.dy))), parallax, spread };
}

/**
 * Fits to one pair's vectors, after one pass that drops the wild ones: a
 * vector more than three times the median distance from the affine field
 * (and more than half a pixel) is a block that matched the wrong place,
 * at a layer's edge or in a featureless patch. On the test's checker of near
 * and far patches one block in six was wild, at up to five times the glide's
 * speed, and they alone made a clean glide read as the scene's own motion.
 * Two layers at two speeds are each well inside three medians of the field
 * between them, so parallax is not dropped as wild. `wild` is their share.
 */
export function fitPair(V) {
  const first = fitCore(V), med = median(first.resid) ?? 0, lim = Math.max(0.5, 3 * med);
  const keep = V.filter((_, i) => first.resid[i] <= lim);
  if (keep.length < 12 || keep.length === V.length) return { ...first, wild: 1 - keep.length / V.length };
  return { ...fitCore(keep), wild: 1 - keep.length / V.length };
}

/** The kind of one pair's motion from its fit and its speed (% of width a second). */
export function pairKind(fp, speedPct) {
  if (speedPct < 0.4) return 'still';
  if (fp.rot >= 0.3 && fp.shear < 0.5 * fp.rot) return 'turn';
  if (fp.coh >= 0.85 && fp.trans >= 0.5) return fp.parallax || fp.spread >= 1.6 || fp.shear + fp.own >= 0.15 ? 'glide with parallax' : 'glide';
  if (fp.zoom >= 0.3) return 'zoom';
  return 'own motion';
}

/** Motion layers over pooled luminance samples ({ w, h, d }) at `rate` a second. */
export function motionLayers(lum, { rate = 10, cut = null } = {}) {
  const g = Math.max(1, Math.round(rate * 0.3)), w = lum[0].w;
  const ks = [];
  for (let k = 0; k + g < lum.length; k++) {
    let ok = true;
    for (let j = k + 1; j <= k + g; j++) if (cut?.[j]) ok = false;
    if (ok) ks.push(k);
  }
  const stride = Math.max(1, Math.ceil(ks.length / 40)), fits = [];
  for (let i = 0; i < ks.length; i += stride) {
    const k = ks[i], F = flowField(lum[k], lum[k + g]);
    const V = F.v.filter(v => v && !v.edge && v.resid < 0.6);
    if (V.length < 12) continue;
    const fp = fitPair(V), sp = (fp.speed * rate / g / w) * 100;
    fits.push({ ...fp, speedPct: sp, kind: pairKind(fp, sp), cx: fp.centre ? fp.centre[0] / w : null, cy: fp.centre ? fp.centre[1] / lum[0].h : null });
  }
  if (!fits.length) return null;
  const tally = {};
  for (const fp of fits) tally[fp.kind] = (tally[fp.kind] ?? 0) + 1;
  const moving = fits.filter(fp => fp.kind !== 'still');
  let kind = 'still';
  if (moving.length >= Math.max(2, 0.3 * fits.length)) {
    // Glide and glide with parallax are one kind of camera move: counted
    // together for the verdict, then named by which of the two has more.
    const t = { ...tally }; delete t.still;
    const glides = (t.glide ?? 0) + (t['glide with parallax'] ?? 0);
    const best = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
    if (glides >= 0.4 * moving.length && glides >= best[1]) kind = (t['glide with parallax'] ?? 0) >= (t.glide ?? 0) ? 'glide with parallax' : 'glide';
    else kind = best[1] >= 0.4 * moving.length ? best[0] : 'mixed';
  }
  // A steady turn under the scene's own motion: half the moving pairs or
  // more with a turn of at least 15% of their motion, nine in ten of those
  // turning the same way. Measured 2026-11-28 on a macro foam film: every
  // second pair turned about the same point (0.45, 0.75 of the frame) at the
  // same rate, one turn in about 33 s, under 40 to 60% motion no one field
  // explains (bubbles and a second layer moving on their own), so no one pair
  // kind held the clip and it read as own motion.
  const turning = moving.filter(fp => fp.rot >= 0.15);
  const pos = turning.filter(fp => fp.om > 0).length;
  const steady = turning.length >= 0.5 * moving.length && turning.length >= 3 && Math.max(pos, turning.length - pos) >= 0.9 * turning.length;
  if (steady && kind !== 'turn' && !kind.startsWith('glide')) kind = 'turn with own motion';
  const par = moving.map(fp => fp.parallax).filter(Boolean);
  const turnSet = kind.startsWith('turn') ? (steady ? turning : moving.filter(fp => fp.kind === 'turn')) : moving;
  const om = median(turnSet.map(fp => fp.om)) ?? 0, omPerS = om * rate / g;
  const inside = turnSet.filter(fp => fp.cx != null && fp.cx > -0.5 && fp.cx < 1.5 && fp.cy > -0.5 && fp.cy < 1.5);
  return {
    kind, pairs: fits.length, shares: Object.fromEntries(Object.entries(tally).map(([k, v]) => [k, v / fits.length])),
    speed: median(moving.map(fp => fp.speedPct)), coherence: median(moving.map(fp => fp.coh)),
    turn: median(moving.map(fp => fp.rot)), shear: median(moving.map(fp => fp.shear)), own: median(moving.map(fp => fp.own)),
    parallax: par.length >= Math.max(2, 0.25 * moving.length) ? median(par) : null,
    spread: median(moving.map(fp => fp.spread).filter(Boolean)),
    period: kind.startsWith('turn') && Math.abs(omPerS) > 1e-3 ? (2 * Math.PI) / Math.abs(omPerS) : null,
    // Image y runs down, so a positive ω here turns clockwise on screen.
    sense: kind.startsWith('turn') ? (omPerS > 0 ? 'clockwise' : 'anticlockwise') : null,
    centre: kind.startsWith('turn') && inside.length >= 0.5 * turnSet.length ? [median(inside.map(fp => fp.cx)), median(inside.map(fp => fp.cy))] : null,
  };
}

const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
const pc = x => (x == null ? '–' : `${Math.round(x * 100)}%`);

/** The focus and motion lines of the structure section. */
export function depthLines(layers, motion) {
  const out = [];
  out.push(layers
    ? `- **focus layers**: ${layers.count} (${layers.layers.map(l => `${pc(l.share)} at blur ${f(l.blurPx, 1)} px`).join(', ')}); ${pc(layers.sharpShare)} of the edged area sharp, ${pc(layers.smoothShare)} of the textured blocks smooth shading`
    : '- **focus layers**: not read (too few edges)');
  if (motion) {
    const what = {
      still: 'still',
      turn: `a turn, ${motion.sense}, one turn in about ${f(motion.period, 0)} s${motion.centre ? ` about (${f(motion.centre[0], 2)}, ${f(motion.centre[1], 2)}) of the frame` : ''} (a turning dish and a camera's roll read alike from the picture)`,
      'turn with own motion': `a steady turn, ${motion.sense}, one turn in about ${f(motion.period, 0)} s${motion.centre ? ` about (${f(motion.centre[0], 2)}, ${f(motion.centre[1], 2)}) of the frame` : ''}, under the scene's own motion (a turning dish and a camera's roll read alike from the picture)`,
      glide: 'a camera glide (one direction, one speed)',
      'glide with parallax': `a camera glide with parallax${motion.parallax ? `: two layers, the near one moving ${f(motion.parallax, 1)}× the far one` : `: speeds along it spread ${f(motion.spread, 1)}× (fastest tenth over slowest), depth as a gradient`}`,
      zoom: 'a zoom',
      'own motion': 'the scene\'s own motion (no one field explains it)',
      mixed: 'mixed (no one kind holds 40% of the moving pairs)',
    }[motion.kind];
    out.push(`- **motion layers**: ${what}; ${f(motion.speed, 1)}% of the width a second, coherence ${f(motion.coherence, 2)}, turn ${pc(motion.turn)} and shear ${pc(motion.shear)} of the motion (${motion.pairs} pairs: ${Object.entries(motion.shares).map(([k, v]) => `${k} ${pc(v)}`).join(', ')})`);
  }
  return out;
}
