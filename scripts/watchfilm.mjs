/**
 * Thin-film order: whether the colours along a gradient follow Newton's
 * interference sequence for a soap or water film in air (PLAN R-59).
 *
 * Why a module of its own: watchstructure.mjs is already large, and the
 * physical series and gradient fit stand on their own without pulling in
 * segmentation. Wiring this read into the structure report is the next piece.
 *
 * How Newton's series is worked out (no lookup table of colours):
 *
 *   1. Two-beam thin-film interference with a half-wave loss. A ray meeting a
 *      film of refractive index n (default 1.33, water/soap in air) and
 *      thickness d (nm) at incidence angle θ_i refracts to cos θ_t =
 *      sqrt(1 − (sin θ_i / n)²) by Snell's law. The reflection at the front
 *      surface (air → film, rarer to denser) undergoes a half-wave (π) phase
 *      reversal; the reflection at the back surface (film → air) does not.
 *      The optical path difference between them is Δ = 2 n d cos θ_t, giving a
 *      total phase difference δ = 4 π n d cos θ_t / λ + π. Under the
 *      equal-amplitude two-beam approximation (exact two-beam Fresnel
 *      amplitudes r and r(1 − r²) differ by less than 0.2% for n = 1.33, since
 *      r² ≈ 0.02), the normalised reflectance is
 *
 *        R(λ, d) = cos²(δ / 2) = sin²(2 π n d cos θ_t / λ)
 *                = (1 − cos(4 π n d cos θ_t / λ)) / 2
 *
 *      which vanishes at d = 0 nm (Newton black film) and oscillates with
 *      order as thickness grows.
 *
 *   2. Illuminant. Planck's blackbody radiation law B(λ, T) ∝ λ⁻⁵ /
 *      (exp(c₂ / (λ T)) − 1) with second radiation constant c₂ = 1.4388×10⁻²
 *      m·K at T = 6504 K (the correlated colour temperature of CIE D65
 *      daylight), or an equal-energy illuminant (1) when tempK is 0 or null.
 *
 *   3. The eye's response (analytic fit). Wyman, Sloan, and Shirley (2013),
 *      "Simple Analytic Approximations to the CIE XYZ Color Matching
 *      Functions", Journal of Computer Graphics Techniques 2(2):1–11: a sum of
 *      asymmetric Gaussians fitting the CIE 1931 2° standard observer
 *      x̄(λ), ȳ(λ), z̄(λ), integrated from 380 to 780 nm at 5 nm steps.
 *
 *   4. CIE XYZ to sRGB. Diagonal (von Kries) white balance scales the
 *      illuminant's white integral to D65 (0.95047, 1.0, 1.08883) so a unit
 *      reflector R(λ) = 1 maps to neutral (1, 1, 1), followed by the
 *      IEC 61966-2-1 XYZ → linear sRGB matrix, clamped to [0, 1], and encoded
 *      with the IEC 61966-2-1 sRGB transfer function.
 *
 * How a gradient is scored:
 *
 *   Along a 1D sequence of colours converted to linear RGB, we fit the
 *   three-parameter model obs_i ≈ k · N(d₀ + (d₁ − d₀) · u_i) over candidate
 *   endpoints d₀, d₁ ∈ [0, maxNm] with |d₁ − d₀| >= minSpanNm (coarse 40 nm
 *   grid, then 5 nm refinement around the best candidates). For each (d₀, d₁),
 *   the single positive exposure gain k = max(0, (obs · ref) / (ref · ref)) is
 *   solved analytically by least squares, and the fit is measured by the
 *   coefficient of determination R² = 1 − SSE / SST (score = clamp01(R²)).
 *
 *   Fitting one positive gain k makes the score exact-invariant to uniform
 *   changes in light level (30% dimmer leaves the score unchanged) while still
 *   checking hue order, band spacing, order-to-order washout, and brightness
 *   dips (including Newton black at 0 nm). Searching both d₀ < d₁ and d₀ > d₁
 *   handles either gradient direction. Allowing a linear stretch of thickness
 *   also absorbs moderate changes in refractive index or viewing angle, since
 *   both simply scale 2 n d cos θ_t.
 *
 *   For a 2D working frame ({ w, h, R, G, B, L } from watchimage.mjs), the
 *   dominant colour gradient direction is found from the Di Zenzo (1986)
 *   colour structure tensor on lightly blurred linear RGB, then unblurred
 *   pixels are projected and averaged into bins along that axis so a wedge
 *   reads identically whichever way it is turned.
 *
 * What it does not see: a strongly curved thickness profile (such as d ∝ u^1.3)
 * lags a straight-line (d₀, d₁) fit; a film on a denser substrate with no
 * half-wave loss still shifts near green to match much of the sequence; and a
 * region spanning less than minSpanNm (300 nm) or a frame filled with many
 * overlapping bubbles cannot yet be read as one straight gradient.
 */

import { blur, eig2, hcv } from './watchimage.mjs';

export const FILM_INDEX = 1.33;
export const FILM_THRESHOLD = 0.8;

const D65 = [0.95047, 1.0, 1.08883];
const STEP_NM = 5;
const C2_MK = 1.4388e-2;
const clamp01 = x => Math.max(0, Math.min(1, x));
const srgbToLin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linToSrgb = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Asymmetric Gaussian lobe used in Wyman, Sloan, and Shirley (2013). */
const asymGauss = (x, mu, t1, t2) => {
  const t = (x - mu) * (x < mu ? t1 : t2);
  return Math.exp(-0.5 * t * t);
};

// Wyman, Sloan, and Shirley (2013) analytic fit to the CIE 1931 2° observer.
const xBar = l => 1.056 * asymGauss(l, 599.8, 0.0264, 0.0323) + 0.362 * asymGauss(l, 442.0, 0.0624, 0.0374) - 0.065 * asymGauss(l, 501.1, 0.0490, 0.0382);
const yBar = l => 0.821 * asymGauss(l, 568.8, 0.0213, 0.0247) + 0.286 * asymGauss(l, 530.9, 0.0613, 0.0322);
const zBar = l => 1.217 * asymGauss(l, 437.0, 0.0845, 0.0278) + 0.681 * asymGauss(l, 459.0, 0.0385, 0.0725);

/** Planck's blackbody spectral radiance B(λ, T) in arbitrary units. */
const planck = (lambdaNm, tempK) => {
  const lm = lambdaNm * 1e-9;
  return 1 / (lm ** 5 * (Math.exp(C2_MK / (lm * tempK)) - 1));
};

const observerCache = new Map();
/** Pre-weighted spectral integration samples and D65 white-balance factors for `tempK`. */
function observerWeights(tempK = 6504) {
  const key = tempK ? Number(tempK) : 0;
  if (observerCache.has(key)) return observerCache.get(key);
  const samples = [];
  let wx = 0, wy = 0, wz = 0;
  for (let l = 380; l <= 780; l += 5) {
    const spd = key > 0 ? planck(l, key) : 1;
    const x = xBar(l) * spd, y = yBar(l) * spd, z = zBar(l) * spd;
    samples.push([l, x, y, z]);
    wx += x; wy += y; wz += z;
  }
  const entry = { samples, sx: D65[0] / wx, sy: D65[1] / wy, sz: D65[2] / wz };
  observerCache.set(key, entry);
  return entry;
}

/**
 * Physical interference colour of a thin film of thickness `dNm` (nm) in air,
 * computed from two-beam interference with a half-wave phase reversal, Planck
 * daylight (or equal-energy when `tempK` is 0/null), and the Wyman–Sloan–Shirley
 * analytic CIE 1931 2° fit. Returns sRGB `r, g, b`, linear `lin`, and HSV
 * `hue` (−1 for grey, 0..360), `chroma`, `value`.
 */
export function newtonColor(dNm, { index = FILM_INDEX, angleDeg = 0, tempK = 6504 } = {}) {
  const sinT = Math.sin((angleDeg * Math.PI) / 180) / index;
  const cosT = Math.sqrt(Math.max(0, 1 - sinT * sinT));
  const { samples, sx, sy, sz } = observerWeights(tempK);
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < samples.length; i++) {
    const [l, xb, yb, zb] = samples[i];
    const delta = (4 * Math.PI * index * dNm * cosT) / l;
    const refl = 0.5 * (1 - Math.cos(delta));
    X += refl * xb;
    Y += refl * yb;
    Z += refl * zb;
  }
  X *= sx; Y *= sy; Z *= sz;
  // IEC 61966-2-1 XYZ to linear sRGB.
  const lin = [
    clamp01(3.2406 * X - 1.5372 * Y - 0.4986 * Z),
    clamp01(-0.9689 * X + 1.8758 * Y + 0.0415 * Z),
    clamp01(0.0557 * X - 0.2040 * Y + 1.0570 * Z),
  ];
  const r = linToSrgb(lin[0]), g = linToSrgb(lin[1]), b = linToSrgb(lin[2]);
  const [hue, chroma, value] = hcv(r, g, b);
  return { r, g, b, lin, hue, chroma, value };
}

/** Newton's interference series from `minNm` to `maxNm` (inclusive) in steps of `stepNm`. */
export function newtonSeries({ minNm = 0, maxNm = 1000, stepNm = STEP_NM, index = FILM_INDEX, angleDeg = 0, tempK = 6504 } = {}) {
  const out = [];
  for (let dNm = minNm; dNm <= maxNm; dNm += stepNm) {
    out.push({ dNm, ...newtonColor(dNm, { index, angleDeg, tempK }) });
  }
  return out;
}

const tableCache = new Map();
/** Cached linear-RGB lookup table computed from `newtonColor` every 5 nm. */
function refTable({ index = FILM_INDEX, angleDeg = 0, tempK = 6504, maxNm = 1200 }) {
  const key = `${index}:${angleDeg}:${tempK ? Number(tempK) : 0}:${maxNm}`;
  if (tableCache.has(key)) return tableCache.get(key);
  const rows = [];
  for (let d = 0; d <= maxNm; d += STEP_NM) rows.push(newtonColor(d, { index, angleDeg, tempK }).lin);
  tableCache.set(key, rows);
  return rows;
}

/** Least-squares single positive gain `k` and coefficient of determination `R²`. */
function fitScale(obsL, refRows, d0, d1, maxIdx) {
  const n = obsL.length, denom = n > 1 ? n - 1 : 1, span = (d1 - d0) / STEP_NM;
  let dot = 0, rr = 0;
  for (let i = 0; i < n; i++) {
    const idx = Math.max(0, Math.min(maxIdx, Math.round((d0 / STEP_NM) + (span * i) / denom)));
    const o = obsL[i], r = refRows[idx];
    dot += o[0] * r[0] + o[1] * r[1] + o[2] * r[2];
    rr += r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
  }
  const gain = rr > 0 ? Math.max(0, dot / rr) : 0;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const idx = Math.max(0, Math.min(maxIdx, Math.round((d0 / STEP_NM) + (span * i) / denom)));
    const o = obsL[i], r = refRows[idx];
    const e0 = o[0] - gain * r[0], e1 = o[1] - gain * r[1], e2 = o[2] - gain * r[2];
    sse += e0 * e0 + e1 * e1 + e2 * e2;
  }
  return { sse, gain };
}

/** Chroma-weighted mean cos(Δhue) between observed and fitted linear RGB sequences. */
function hueCorrelation(obsL, refRows, d0, d1, maxIdx) {
  const n = obsL.length, denom = n > 1 ? n - 1 : 1, span = (d1 - d0) / STEP_NM;
  let wSum = 0, cSum = 0;
  for (let i = 0; i < n; i++) {
    const idx = Math.max(0, Math.min(maxIdx, Math.round((d0 / STEP_NM) + (span * i) / denom)));
    const [ho, co] = hcv(obsL[i][0], obsL[i][1], obsL[i][2]);
    const [hr, cr] = hcv(refRows[idx][0], refRows[idx][1], refRows[idx][2]);
    const w = Math.sqrt(co * cr);
    if (ho >= 0 && hr >= 0 && w > 0) {
      wSum += w;
      cSum += w * Math.cos(((ho - hr) * Math.PI) / 180);
    }
  }
  return wSum > 0 ? cSum / wSum : 0;
}

/**
 * Score a 1D sequence of colours (`[[r, g, b], ...]` in 0..1, sRGB unless
 * `linear` is true) against Newton's interference series. Returns `{ score,
 * r2, hueCorr, inOrder, d0, d1, gain, samples }` (plus `reason` when flat or
 * too short to score).
 */
export function filmOrder(colors, {
  index = FILM_INDEX,
  angleDeg = 0,
  tempK = 6504,
  maxNm = 1200,
  minSpanNm = 300,
  minSpread = 0.03,
  threshold = FILM_THRESHOLD,
  linear = false,
} = {}) {
  const total = colors?.length ?? 0;
  if (total < 8) {
    return { score: 0, r2: 0, hueCorr: 0, inOrder: false, d0: null, d1: null, gain: null, samples: total, reason: 'too few samples' };
  }
  // Subsample evenly when given a very long strip so the grid search stays fast
  // without averaging away a shuffled sequence's variation.
  const n = total > 128 ? 64 : total;
  const obsL = Array.from({ length: n }, (_, i) => {
    const c = colors[n === total ? i : Math.round((i * (total - 1)) / (n - 1))];
    return linear ? [c[0], c[1], c[2]] : [srgbToLin(c[0]), srgbToLin(c[1]), srgbToLin(c[2])];
  });
  let m0 = 0, m1 = 0, m2 = 0;
  for (let i = 0; i < n; i++) { m0 += obsL[i][0]; m1 += obsL[i][1]; m2 += obsL[i][2]; }
  m0 /= n; m1 /= n; m2 /= n;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    const a0 = obsL[i][0] - m0, a1 = obsL[i][1] - m1, a2 = obsL[i][2] - m2;
    sst += a0 * a0 + a1 * a1 + a2 * a2;
  }
  if (Math.sqrt(sst / (3 * n)) < minSpread) {
    return { score: 0, r2: 0, hueCorr: 0, inOrder: false, d0: null, d1: null, gain: null, samples: n, reason: 'no colour gradient' };
  }

  const refRows = refTable({ index, angleDeg, tempK, maxNm });
  const maxIdx = refRows.length - 1;
  const cands = [];
  for (let d0 = 0; d0 <= maxNm; d0 += 40) {
    for (let d1 = 0; d1 <= maxNm; d1 += 40) {
      if (Math.abs(d1 - d0) < minSpanNm) continue;
      const { sse, gain } = fitScale(obsL, refRows, d0, d1, maxIdx);
      cands.push({ sse, gain, d0, d1 });
    }
  }
  if (!cands.length) {
    return { score: 0, r2: 0, hueCorr: 0, inOrder: false, d0: null, d1: null, gain: null, samples: n, reason: 'thickness span too narrow' };
  }
  cands.sort((a, b) => a.sse - b.sse);

  let best = cands[0];
  for (let k = 0; k < Math.min(8, cands.length); k++) {
    const c = cands[k];
    for (let d0 = Math.max(0, c.d0 - 35); d0 <= Math.min(maxNm, c.d0 + 35); d0 += STEP_NM) {
      for (let d1 = Math.max(0, c.d1 - 35); d1 <= Math.min(maxNm, c.d1 + 35); d1 += STEP_NM) {
        if (Math.abs(d1 - d0) < minSpanNm) continue;
        const { sse, gain } = fitScale(obsL, refRows, d0, d1, maxIdx);
        if (sse < best.sse) best = { sse, gain, d0, d1 };
      }
    }
  }
  const r2 = 1 - best.sse / sst;
  const score = clamp01(r2);
  const hueCorr = hueCorrelation(obsL, refRows, best.d0, best.d1, maxIdx);
  return {
    score,
    r2,
    hueCorr,
    inOrder: r2 >= threshold,
    d0: best.d0,
    d1: best.d1,
    gain: best.gain,
    samples: n,
  };
}

/**
 * Measure whether a working frame (`{ w, h, R, G, B, L }` from watchimage.mjs,
 * optionally with an `inside` mask) follows Newton's sequence along its
 * dominant colour gradient. Returns the `filmOrder` result plus `angleDeg`
 * (0..360° pointing thin → thick) and `coherence` (0..1, how one-dimensional
 * the gradient is).
 */
export function filmFrame(img, opts = {}) {
  const { w, h, R, G, B, inside = null } = img;
  const bins = opts.samples ?? 64;
  if (w < 4 || h < 4) {
    return { score: 0, r2: 0, hueCorr: 0, inOrder: false, d0: null, d1: null, gain: null, angleDeg: null, coherence: 0, samples: 0, reason: 'frame too small' };
  }
  const n = w * h;
  const linR = new Float32Array(n), linG = new Float32Array(n), linB = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    linR[p] = srgbToLin(R[p]);
    linG[p] = srgbToLin(G[p]);
    linB[p] = srgbToLin(B[p]);
  }
  // Blur only to estimate the Di Zenzo (1986) colour structure tensor so sharp
  // transitions in shuffled bands stay intact when the profile is binned below.
  const bR = blur(linR, w, h, 1), bG = blur(linG, w, h, 1), bB = blur(linB, w, h, 1);
  let jxx = 0, jyy = 0, jxy = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const p = row + x;
      if (inside && !inside[p]) continue;
      const rx = (bR[p + 1] - bR[p - 1]) * 0.5, ry = (bR[p + w] - bR[p - w]) * 0.5;
      const gx = (bG[p + 1] - bG[p - 1]) * 0.5, gy = (bG[p + w] - bG[p - w]) * 0.5;
      const bx = (bB[p + 1] - bB[p - 1]) * 0.5, by = (bB[p + w] - bB[p - w]) * 0.5;
      jxx += rx * rx + gx * gx + bx * bx;
      jyy += ry * ry + gy * gy + by * by;
      jxy += rx * ry + gx * gy + bx * by;
    }
  }
  const trace = jxx + jyy;
  if (!(trace > 1e-8)) {
    return { score: 0, r2: 0, hueCorr: 0, inOrder: false, d0: null, d1: null, gain: null, angleDeg: null, coherence: 0, samples: 0, reason: 'no colour gradient' };
  }
  const [l1, l2] = eig2(jxx, jxy, jyy);
  const coherence = clamp01((l1 - l2) / (l1 + l2 + 1e-12));
  const theta = 0.5 * Math.atan2(2 * jxy, jxx - jyy);
  const ux = Math.cos(theta), uy = Math.sin(theta);

  let tMin = Infinity, tMax = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (inside && !inside[y * w + x]) continue;
    const t = x * ux + y * uy;
    if (t < tMin) tMin = t;
    if (t > tMax) tMax = t;
  }
  const span = tMax - tMin || 1;
  const sumR = new Float64Array(bins), sumG = new Float64Array(bins), sumB = new Float64Array(bins), cnt = new Int32Array(bins);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      if (inside && !inside[p]) continue;
      const b = Math.min(bins - 1, Math.max(0, Math.floor(((x * ux + y * uy - tMin) / span) * bins)));
      sumR[b] += linR[p];
      sumG[b] += linG[p];
      sumB[b] += linB[p];
      cnt[b]++;
    }
  }
  const profile = [];
  for (let b = 0; b < bins; b++) {
    if (cnt[b] > 0) profile.push([sumR[b] / cnt[b], sumG[b] / cnt[b], sumB[b] / cnt[b]]);
  }
  const res = filmOrder(profile, { ...opts, linear: true });
  const flip = res.d0 != null && res.d1 != null && res.d1 < res.d0 ? -1 : 1;
  const angleDeg = res.d0 == null ? null : Math.round(((Math.atan2(uy * flip, ux * flip) * 180) / Math.PI + 360) % 360) % 360;
  return { ...res, angleDeg, coherence };
}
