/**
 * Plate fault reads for liquid renders and video (`reelreader`, PLAN R-4).
 *
 * Three independent reads for faults that make a liquid render or projection
 * look broken, beside the freeze read (`watch.mjs`) and the rigid-turn read
 * (`watchphysics.mjs`):
 *
 *   1. halo   a light or dark ring hugging the outline of nearly every form,
 *             of one width, whatever the form's size or colour: the overshoot
 *             of unsharp-mask sharpening or a bad distance field. Measured by
 *             sampling luminance profiles normal to many strong edges across
 *             working stills, requiring a true step between two plateaus (so
 *             bubbles or cells drawn as rings, whose rim IS the form, are left
 *             out), an overshoot beside the step with consistent sign and
 *             width, and directional symmetry around the circle (so a lit rim
 *             from one side only is left out). Soft glow falls off without an
 *             overshoot; thin dark outlines on only some oil drops fall under
 *             the edge-share bar.
 *
 *   2. seam   a hard straight line that holds its place while the liquid moves
 *             through it: a tile border, wrap-around join or mirror join, at
 *             any angle (vertical, horizontal or tilted) of at least about a
 *             third of the frame. Accumulated per pixel from the 320-wide
 *             samples Pass 1 already decodes, requiring a step far above its
 *             parallel neighbours across many samples, with BOTH sides of the
 *             line moving over time and lit above black (so letterboxes, dish
 *             borders, moving liquid edges, one-frame streaks and burnt-in
 *             captions or logos are left out). Also checks for a true mirror
 *             join (no step, symmetric moving halves across a vertical or
 *             horizontal line), reported as "mirrored".
 *
 *   3. shake  the whole plate jittering: one rigid translation that flips sign
 *             every few samples, with no net travel. Measured on consecutive
 *             half-size luminance samples (`phys.frames`, already kept by
 *             watch.mjs) via brightness-invariant zero-mean normalised
 *             cross-correlation (ZNCC) in four independent quadrants, so a
 *             lamp flicker yields zero shift, a beat zoom or turn gives
 *             opposing quadrant shifts (low rigid share), and a liquid boil
 *             gives incoherent quadrant shifts. Linear detrending removes any
 *             steady glide, and a Hann-windowed spectrum isolates motion above
 *             about 1 Hz (excluding slow sway), reporting RMS size (% of
 *             width), rate (Hz) and a caution when the rate sits near half the
 *             sample rate (Nyquist).
 *
 * Each read returns `null` (not a guess) when there is not enough evidence to
 * judge (too few strong edges, too few moving samples, or too few textured
 * frame pairs). Every tunable threshold goes through `defineWeights('plate')`.
 */

import { blur, derivs, median, quantile, sample, toWork } from './watchimage.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The plate fault reads' bars, adjustable through `weights.plate`
 * (scripts/watchweights.mjs, docs/weights.md). Sampling strides, profile
 * radius and search windows stay code because they define the measurement.
 */
export const plateWeights = defineWeights('plate', {
  halo: {
    minEdges: 24,
    minStep: 0.08,
    minStepShare: 0.32,
    minOvershoot: 0.025,
    minRelOvershoot: 0.07,
    minShare: 0.55,
    maxWidthCv: 0.55,
    minHalfShare: 0.3,
    minHalfRatio: 0.45,
  },
  seam: {
    minSamples: 8,
    minStep: 0.05,
    flankRatio: 2.5,
    minPixelHold: 0.35,
    minLengthShare: 0.3,
    edge: 0.04,
    minHoldShare: 0.45,
    minSideStd: 0.015,
    minSideLit: 0.06,
    minLineRatio: 2.0,
    mirrorCorr: 0.93,
    mirrorMaxRatio: 0.35,
    mirrorHoldShare: 0.65,
  },
  shake: {
    minPairs: 12,
    minHz: 1.0,
    minSize: 0.2,
    minRigidShare: 0.55,
    maxNetRatio: 0.45,
    nyquistShare: 0.35,
  },
}, 'plate faults: halo around forms, hard seam that holds, shaking plate (watchplate.mjs)');

// ─── helpers ─────────────────────────────────────────────────────────────────

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/** Convert a frame ({ px, W, H } RGB24, { w, h, L } float luma, or { w, h, d } byte luma) to { w, h, L, R?, G?, B? }. */
function toLuma(frame, maxW = 640) {
  if (!frame) return null;
  if (frame.L instanceof Float32Array && frame.w && frame.h) return { w: frame.w, h: frame.h, L: frame.L, R: frame.R ?? null, G: frame.G ?? null, B: frame.B ?? null };
  if (frame.d instanceof Uint8Array && frame.w && frame.h) {
    const L = new Float32Array(frame.d.length);
    for (let i = 0; i < frame.d.length; i++) L[i] = frame.d[i] / 255;
    return { w: frame.w, h: frame.h, L, R: null, G: null, B: null };
  }
  const px = frame.px ?? frame, W = frame.W ?? frame.w, H = frame.H ?? frame.h;
  if (!px || !W || !H) return null;
  if (W > maxW) {
    const work = toWork(px, W, H, maxW);
    return { w: work.w, h: work.h, L: work.L, R: work.R, G: work.G, B: work.B };
  }
  const N = W * H;
  const L = new Float32Array(N), R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  for (let i = 0, p = 0; p < N; i += 3, p++) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    R[p] = r; G[p] = g; B[p] = b;
    L[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return { w: W, h: H, L, R, G, B };
}

/** Downsample or copy a byte mask (mW×mH) to (w×h), returning null if none. */
function fitMask(mask, mW, mH, w, h) {
  if (!mask || !mW || !mH) return null;
  if (mW === w && mH === h) return mask;
  const out = new Uint8Array(w * h);
  const sx = mW / w, sy = mH / h;
  for (let y = 0; y < h; y++) {
    const my = Math.min(mH - 1, Math.floor((y + 0.5) * sy));
    for (let x = 0; x < w; x++) {
      const mx = Math.min(mW - 1, Math.floor((x + 0.5) * sx));
      out[y * w + x] = mask[my * mW + mx] ? 1 : 0;
    }
  }
  return out;
}

// ─── 1. HALO ─────────────────────────────────────────────────────────────────

/**
 * Analyse a single cross-edge luminance profile `p` (length 2R+1, oriented so
 * luminance rises across the centre) for a bright-side overshoot and/or a
 * dark-side undershoot beside a genuine step between two plateaus.
 *
 * Why plateau settling is checked rather than taking the profile's raw min and
 * max: a small smooth blob (such as a Gaussian drop) rises to a peak at its
 * centre and immediately drops away on the far side with no plateau between.
 * A true sharpening or distance-field halo peaks right beside the edge and
 * then flattens onto an elevated interior plateau (turning concave-up while
 * still on the bright side of the step); a ring-drawn bubble or cell wall
 * drops all the way back to the same level on both sides, so its step over
 * local range falls far below `minStepShare`.
 */
function inspectEdgeProfile(p, R, w, H, rgb = null) {
  const n = p.length;
  // Recentre on the steepest positive 1-px step within ±2 of the NMS point.
  let c = R, bestD = -Infinity;
  for (let i = Math.max(2, R - 2); i <= Math.min(n - 3, R + 2); i++) {
    const d = p[i + 1] - p[i - 1];
    if (d > bestD) { bestD = d; c = i; }
  }
  if (!(bestD > 0.01)) {
    // An iso-luminant coloured form edge with no luminance step has no
    // luminance halo either, but must stay in the edge denominator so forms
    // of every colour count equally.
    if (rgb) {
      const dr = rgb.r[R + 2] - rgb.r[R - 2], dg = rgb.g[R + 2] - rgb.g[R - 2], db = rgb.b[R + 2] - rgb.b[R - 2];
      if (Math.sqrt((dr * dr + dg * dg + db * db) / 3) > 0.03) {
        return { isStep: true, hasPlus: false, hasMinus: false, ovPlus: 0, relPlus: 0, wPlus: null, ovMinus: 0, relMinus: 0, wMinus: null };
      }
    }
    return null;
  }

  const maxSide = Math.min(c, n - 1 - c);
  if (maxSide < 6) return null;
  const wMax = Math.min(maxSide - 4, Math.max(4, Math.round(0.032 * w)));
  const setMax = maxSide - 1;

  // Bright side (s > 0): look for a peak in [1..wMax] that settles onto a plateau.
  let sPk = 1;
  for (let s = 2; s <= wMax; s++) if (p[c + s] > p[c + sPk]) sPk = s;
  let lPlus = null, ovPlus = 0, wPlus = 0, plusSettled = false;
  let sSetPlus = Math.max(3, Math.floor(maxSide * 0.45));
  if (sPk < setMax) {
    let maxDrop = 0, sSet = -1;
    const pkVal = p[c + sPk];
    for (let s = sPk + 1; s < setMax; s++) {
      const drop = p[c + s - 1] - p[c + s];
      if (drop > maxDrop) maxDrop = drop;
      const nextDrop = p[c + s] - p[c + s + 1];
      if (pkVal - p[c + s] >= 0.015 && (nextDrop <= 0.002 || (maxDrop > 0.004 && nextDrop <= 0.2 * maxDrop))) {
        sSet = s;
        break;
      }
    }
    if (sSet > sPk) {
      const tailEnd = Math.min(n, c + sSet + 4);
      const tail = [];
      for (let i = c + sSet; i < tailEnd; i++) tail.push(p[i]);
      const plat = median(tail);
      // Confirm the curve does not plunge straight down past the plateau on
      // the next samples (which happens on the back slope of a narrow ridge).
      const afterMin = Math.min(...tail);
      if (plat != null && pkVal - plat >= H.minOvershoot && plat - afterMin <= 0.5 * (pkVal - plat) + 0.03) {
        lPlus = plat;
        ovPlus = pkVal - plat;
        plusSettled = true;
        sSetPlus = sSet;
        // Full width at half maximum of the overshoot lobe above lPlus.
        const half = lPlus + 0.5 * ovPlus;
        let sIn = 0;
        for (let s = sPk; s >= 1; s--) {
          if (p[c + s - 1] <= half) {
            const den = p[c + s] - p[c + s - 1];
            sIn = (s - 1) + (den > 1e-6 ? clamp((half - p[c + s - 1]) / den, 0, 1) : 0);
            break;
          }
        }
        let sOut = sSet;
        for (let s = sPk; s < sSet; s++) {
          if (p[c + s + 1] <= half) {
            const den = p[c + s] - p[c + s + 1];
            sOut = s + (den > 1e-6 ? clamp((p[c + s] - half) / den, 0, 1) : 0);
            break;
          }
        }
        wPlus = Math.max(0.5, sOut - sIn) / w * 100;
      }
    }
  }
  if (!plusSettled) {
    const a = c + Math.max(3, Math.floor(maxSide * 0.3)), b = Math.min(n, c + Math.max(6, Math.floor(maxSide * 0.75)) + 1);
    const tail = [];
    for (let i = a; i < b; i++) tail.push(p[i]);
    lPlus = median(tail);
  }

  // Dark side (s < 0): mirror of the bright side, looking for a trough below lMinus.
  let sTr = 1;
  for (let s = 2; s <= wMax; s++) if (p[c - s] < p[c - sTr]) sTr = s;
  let lMinus = null, ovMinus = 0, wMinus = 0, minusSettled = false;
  let sSetMinus = Math.max(3, Math.floor(maxSide * 0.45));
  if (sTr < setMax) {
    let maxRise = 0, sSet = -1;
    const trVal = p[c - sTr];
    for (let s = sTr + 1; s < setMax; s++) {
      const rise = p[c - s] - p[c - s + 1];
      if (rise > maxRise) maxRise = rise;
      const nextRise = p[c - s - 1] - p[c - s];
      if (p[c - s] - trVal >= 0.015 && (nextRise <= 0.002 || (maxRise > 0.004 && nextRise <= 0.2 * maxRise))) {
        sSet = s;
        break;
      }
    }
    if (sSet > sTr) {
      const tailStart = Math.max(0, c - sSet - 3);
      const tail = [];
      for (let i = tailStart; i <= c - sSet; i++) tail.push(p[i]);
      const plat = median(tail);
      const afterMax = Math.max(...tail);
      if (plat != null && plat - trVal >= H.minOvershoot && afterMax - plat <= 0.5 * (plat - trVal) + 0.03) {
        lMinus = plat;
        ovMinus = plat - trVal;
        minusSettled = true;
        sSetMinus = sSet;
        const half = lMinus - 0.5 * ovMinus;
        let sIn = 0;
        for (let s = sTr; s >= 1; s--) {
          if (p[c - s + 1] >= half) {
            const den = p[c - s + 1] - p[c - s];
            sIn = (s - 1) + (den > 1e-6 ? clamp((p[c - s + 1] - half) / den, 0, 1) : 0);
            break;
          }
        }
        let sOut = sSet;
        for (let s = sTr; s < sSet; s++) {
          if (p[c - s - 1] >= half) {
            const den = p[c - s - 1] - p[c - s];
            sOut = s + (den > 1e-6 ? clamp((half - p[c - s]) / den, 0, 1) : 0);
            break;
          }
        }
        wMinus = Math.max(0.5, sOut - sIn) / w * 100;
      }
    }
  }
  if (!minusSettled) {
    const a = Math.max(0, c - Math.max(6, Math.floor(maxSide * 0.75))), b = c - Math.max(3, Math.floor(maxSide * 0.3)) + 1;
    const tail = [];
    for (let i = a; i < b; i++) tail.push(p[i]);
    lMinus = median(tail);
  }

  if (lPlus == null || lMinus == null) return null;
  const step = lPlus - lMinus;
  // A strong halo ring creates a secondary gradient peak on its own back
  // slope, where luminance rises from the plateau up to the halo crest and
  // then drops across the form's true boundary onto the opposite side. Along
  // that back slope the local gradient opposes the far-side step (step <=
  // -minStep). Dropping these back slopes keeps strong halos from counting
  // themselves twice and halving their own edge share, while ring-drawn
  // bubbles (whose far-side step is near zero) remain in the denominator.
  if (step <= -H.minStep) return null;
  const rChk = Math.min(maxSide, Math.max(8, Math.round(0.038 * w)));
  let lo = Infinity, hi = -Infinity;
  for (let i = c - rChk; i <= c + rChk; i++) {
    if (p[i] < lo) lo = p[i];
    if (p[i] > hi) hi = p[i];
  }
  const rng = Math.max(1e-6, hi - lo);
  // When RGB profiles are available, also check the colour step between the
  // two settled plateaus: a coloured form on an iso-luminant ground (e.g. a
  // saturated blue or red dye body on mid grey) still separates two distinct
  // regions, whereas a ring-drawn bubble has the same colour on both sides.
  let rgbStep = 0;
  if (rgb) {
    const iP = clamp(c + sSetPlus + 1, 0, n - 1), iM = clamp(c - sSetMinus - 1, 0, n - 1);
    const dr = rgb.r[iP] - rgb.r[iM], dg = rgb.g[iP] - rgb.g[iM], db = rgb.b[iP] - rgb.b[iM];
    rgbStep = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
  }
  const effStep = Math.max(step, rgbStep);
  // A genuine step between two regions separates a form's interior from its
  // ground. A ring-drawn bubble or cell wall has nearly equal levels and
  // colours on both sides, so effStep / rng collapses toward zero.
  const isStep = effStep >= H.minStep && effStep / Math.max(rng, rgbStep) >= H.minStepShare;
  const hasPlus = isStep && plusSettled && ovPlus >= H.minOvershoot && ovPlus / effStep >= H.minRelOvershoot;
  const hasMinus = isStep && minusSettled && ovMinus >= H.minOvershoot && ovMinus / effStep >= H.minRelOvershoot;
  return {
    isStep,
    hasPlus,
    hasMinus,
    ovPlus: hasPlus ? ovPlus : 0,
    relPlus: hasPlus ? ovPlus / effStep : 0,
    wPlus: hasPlus ? wPlus : null,
    ovMinus: hasMinus ? ovMinus : 0,
    relMinus: hasMinus ? ovMinus / effStep : 0,
    wMinus: hasMinus ? wMinus : null,
  };
}

/**
 * Directional symmetry of overshoot-bearing edges across 8 half-plane splits
 * of the unit normal angle. Any closed form has equally many outward normals
 * in opposing half-planes; a directional rim light puts its bright rim on only
 * one side of each form, so the opposite half-plane carries almost no hits.
 */
function directionalBalance(edges, predicate) {
  let minShare = 1, minRatio = 1, checked = 0;
  const minSide = Math.max(6, Math.floor(0.15 * edges.length));
  for (let m = 0; m < 8; m++) {
    const phi = (m * Math.PI) / 8, cx = Math.cos(phi), sy = Math.sin(phi);
    let nA = 0, hA = 0, nB = 0, hB = 0;
    for (const e of edges) {
      if (e.nx * cx + e.ny * sy >= 0) { nA++; if (predicate(e)) hA++; }
      else { nB++; if (predicate(e)) hB++; }
    }
    if (nA < minSide || nB < minSide) continue;
    checked++;
    const sA = hA / nA, sB = hB / nB;
    const lo = Math.min(sA, sB), hi = Math.max(sA, sB);
    if (lo < minShare) minShare = lo;
    const r = hi > 1e-6 ? lo / hi : 0;
    if (r < minRatio) minRatio = r;
  }
  return checked ? { minShare, minRatio } : { minShare: null, minRatio: null };
}

/**
 * Read whether nearly every form carries a consistent-width, consistent-sign
 * overshoot halo around its outline.
 *
 * `frames`: array of working frames ({ px, W, H } RGB24 or { w, h, L } luma).
 * Returns `null` when fewer than `halo.minEdges` strong edges are found across
 * the frames, otherwise `{ found, share, width, widthCv, strength,
 * absStrength, sign, minHalfShare, minHalfRatio, edges }`.
 */
export function readHalo(frames, { mask = null, maskW = 0, maskH = 0 } = {}) {
  if (!Array.isArray(frames) || !frames.length) return null;
  const H = plateWeights().halo;
  const pick = frames.length <= 6
    ? frames
    : Array.from({ length: 6 }, (_, i) => frames[Math.floor(((i + 0.5) * frames.length) / 6)]);

  const edges = [];
  for (const raw of pick) {
    const img = toLuma(raw, 640);
    if (!img || img.w < 48 || img.h < 48) continue;
    const { w, h, L } = img;
    const m = fitMask(mask, maskW || raw.W || w, maskH || raw.H || h, w, h);
    // Light blur solely for stable edge locations and normals; profiles are
    // read from raw `L` averaged along the edge tangent so narrow 1–2 px
    // sharpening rings are never smoothed away.
    const sigma = clamp(0.85 * (w / 480), 0.7, 1.3);
    const d = derivs(blur(L, w, h, sigma), w, h);
    // When RGB channels are present, include the chromatic gradient in edge
    // detection so saturated forms near the background's luminance (e.g. blue
    // or red drops on a mid ground) enter the edge set alongside high-luma
    // forms, rather than letting a few dark-outlined drops monopolise G.
    const hasRgb = !!(img.R && img.G && img.B);
    const dR = hasRgb ? derivs(blur(img.R, w, h, sigma), w, h) : null;
    const dG = hasRgb ? derivs(blur(img.G, w, h, sigma), w, h) : null;
    const dB = hasRgb ? derivs(blur(img.B, w, h, sigma), w, h) : null;
    const G = new Float32Array(w * h);
    const nonZero = [];
    const R = Math.round(clamp(0.055 * w, 14, 28));
    const margin = R + 2;
    for (let y = margin; y < h - margin; y++) {
      for (let x = margin; x < w - margin; x++) {
        const p = y * w + x;
        if (m?.[p]) continue;
        const gL = Math.hypot(d.gx[p], d.gy[p]);
        const g = hasRgb
          ? Math.max(gL, Math.sqrt((dR.gx[p] ** 2 + dR.gy[p] ** 2 + dG.gx[p] ** 2 + dG.gy[p] ** 2 + dB.gx[p] ** 2 + dB.gy[p] ** 2) / 3))
          : gL;
        G[p] = g;
        if (g > 0.005) nonZero.push(g);
      }
    }
    if (nonZero.length < 20) continue;
    const g98 = quantile(nonZero, 0.98) ?? 0;
    const gMin = Math.max(0.022, 0.18 * g98);
    if (!(g98 >= 0.025)) continue;

    // One strongest NMS edge point per spatial cell gives even angular and
    // form-size coverage without letting one huge border dominate the count.
    const cell = Math.max(4, Math.round(w / 36));
    const cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
    const best = new Array(cw * ch).fill(null);
    for (let y = margin; y < h - margin; y++) {
      for (let x = margin; x < w - margin; x++) {
        const p = y * w + x, g = G[p];
        if (g < gMin) continue;
        // Normal direction: luminance gradient when strong, else the strongest
        // RGB channel's gradient (oriented so luminance rises across the edge).
        let gx = d.gx[p], gy = d.gy[p], gL = Math.hypot(gx, gy);
        if (hasRgb && gL < 0.25 * g) {
          const cands = [[dR.gx[p], dR.gy[p]], [dG.gx[p], dG.gy[p]], [dB.gx[p], dB.gy[p]]];
          let bestCh = cands[0], bestM = Math.hypot(bestCh[0], bestCh[1]);
          for (let ci = 1; ci < 3; ci++) {
            const cm = Math.hypot(cands[ci][0], cands[ci][1]);
            if (cm > bestM) { bestM = cm; bestCh = cands[ci]; }
          }
          if (bestM > 1e-6) {
            gx = bestCh[0]; gy = bestCh[1];
            if (gx * d.gx[p] + gy * d.gy[p] < 0) { gx = -gx; gy = -gy; }
          }
        }
        const gn = Math.hypot(gx, gy);
        if (!(gn > 1e-6)) continue;
        const nx = gx / gn, ny = gy / gn;
        // Non-maximum suppression along the edge normal.
        const gFwd = sample(G, w, h, x + nx, y + ny);
        const gBwd = sample(G, w, h, x - nx, y - ny);
        if (g < gFwd || g < gBwd) continue;
        const key = Math.floor(y / cell) * cw + Math.floor(x / cell);
        if (!best[key] || g > best[key].g) best[key] = { x, y, nx, ny, g };
      }
    }

    const prof = new Float32Array(2 * R + 1);
    const rgbProf = hasRgb ? { r: new Float32Array(2 * R + 1), g: new Float32Array(2 * R + 1), b: new Float32Array(2 * R + 1) } : null;
    for (const pt of best) {
      if (!pt) continue;
      const { x, y, nx, ny } = pt, tx = -ny, ty = nx;
      for (let s = -R; s <= R; s++) {
        const cx = x + s * nx, cy = y + s * ny;
        prof[s + R] = (
          sample(L, w, h, cx - tx, cy - ty) +
          sample(L, w, h, cx, cy) +
          sample(L, w, h, cx + tx, cy + ty)
        ) / 3;
        if (rgbProf) {
          rgbProf.r[s + R] = sample(img.R, w, h, cx, cy);
          rgbProf.g[s + R] = sample(img.G, w, h, cx, cy);
          rgbProf.b[s + R] = sample(img.B, w, h, cx, cy);
        }
      }
      const res = inspectEdgeProfile(prof, R, w, H, rgbProf);
      if (res) edges.push({ ...res, nx, ny });
    }
  }

  if (edges.length < H.minEdges) return null;

  // Evaluate light (+) and dark (-) overshoots independently so inconsistent
  // signs (half bright rims, half dark rims) cannot pool past the share bar.
  const evalSign = (which) => {
    const pred = which === 'light' ? (e => e.hasPlus) : (e => e.hasMinus);
    const hits = edges.filter(pred);
    const rawShare = hits.length / edges.length;
    if (!hits.length) return { which, ok: false, share: 0, rawShare: 0, width: null, widthCv: null, strength: null, absStrength: null, minHalfShare: 0, minHalfRatio: 0 };
    const ws = hits.map(e => (which === 'light' ? e.wPlus : e.wMinus)).filter(Number.isFinite);
    const width = median(ws);
    const q25 = quantile(ws, 0.25), q75 = quantile(ws, 0.75);
    const widthCv = width > 0 && q25 != null && q75 != null ? ((q75 - q25) / 1.349) / width : null;
    // Share of all strong edges whose overshoot matches this sign and sits
    // near the common width (within 0.4× to 2.2× the median width).
    const consistent = hits.filter(e => {
      const ew = which === 'light' ? e.wPlus : e.wMinus;
      return ew != null && ew >= 0.4 * width && ew <= 2.2 * width;
    });
    const share = consistent.length / edges.length;
    const strength = median(consistent.map(e => (which === 'light' ? e.relPlus : e.relMinus)));
    const absStrength = median(consistent.map(e => (which === 'light' ? e.ovPlus : e.ovMinus)));
    const consSet = new Set(consistent);
    const bal = directionalBalance(edges, e => consSet.has(e));
    const ok = share >= H.minShare
      && (widthCv != null && widthCv <= H.maxWidthCv)
      && (bal.minShare == null || (bal.minShare >= H.minHalfShare && bal.minRatio >= H.minHalfRatio));
    return { which, ok, share, rawShare, width, widthCv, strength, absStrength, minHalfShare: bal.minShare, minHalfRatio: bal.minRatio };
  };

  const light = evalSign('light'), dark = evalSign('dark');
  const found = light.ok || dark.ok;
  let sign = null, primary;
  if (light.ok && dark.ok) {
    sign = 'both';
    primary = light.share >= dark.share ? light : dark;
  } else if (light.ok) {
    sign = 'light';
    primary = light;
  } else if (dark.ok) {
    sign = 'dark';
    primary = dark;
  } else {
    primary = light.share >= dark.share ? light : dark;
  }

  return {
    found,
    sign,
    share: primary.share,
    width: primary.width,
    widthCv: primary.widthCv,
    strength: primary.strength,
    absStrength: primary.absStrength,
    minHalfShare: primary.minHalfShare,
    minHalfRatio: primary.minHalfRatio,
    lightShare: light.share,
    darkShare: dark.share,
    edges: edges.length,
  };
}

// ─── 2. SEAM ─────────────────────────────────────────────────────────────────

/** Create a running seam accumulator fed one RGB24 sample at a time by `plateFrame`. */
export function plateAcc({ every = 1, maxMirrorFrames = 16 } = {}) {
  return {
    every: Math.max(1, every),
    maxMirrorFrames,
    seen: 0,
    n: 0,
    W: 0,
    H: 0,
    sumL: null,
    sumL2: null,
    maxL: null,
    vHit: null,
    hHit: null,
    vLit: null,
    hLit: null,
    vStepSum: null,
    hStepSum: null,
    vFlankSum: null,
    hFlankSum: null,
    mirrorFrames: [],
    mirrorEvery: 1,
    dxBuf: null,
    dyBuf: null,
    lumBuf: null,
  };
}

/**
 * Feed one sample (RGB24, W×H) to the seam accumulator.
 *
 * Computes 1-pixel horizontal and vertical RGB step magnitudes and marks each
 * pixel whose step stands far above its parallel neighbours 2–3 pixels away.
 * Tilted straight seams trigger `vHit` (within 45° of vertical) or `hHit`
 * (within 45° of horizontal) cleanly along every step of the line while their
 * flanks 3 pixels off sit in the smooth liquid on either side.
 */
export function plateFrame(px, W, H, acc, k = 0, { mask = null, skip = false, totalSamples = 0 } = {}) {
  if (!acc || skip || !px || W < 32 || H < 32) return;
  const idx = acc.seen++;
  if (idx % acc.every !== 0) return;

  const S = plateWeights().seam;
  const N = W * H;
  if (!acc.sumL) {
    acc.W = W;
    acc.H = H;
    acc.sumL = new Float32Array(N);
    acc.sumL2 = new Float32Array(N);
    acc.maxL = new Float32Array(N);
    acc.vHit = new Uint16Array(N);
    acc.hHit = new Uint16Array(N);
    acc.vLit = new Uint16Array(N);
    acc.hLit = new Uint16Array(N);
    acc.vStepSum = new Float32Array(N);
    acc.hStepSum = new Float32Array(N);
    acc.vFlankSum = new Float32Array(N);
    acc.hFlankSum = new Float32Array(N);
    acc.dxBuf = new Float32Array(N);
    acc.dyBuf = new Float32Array(N);
    acc.lumBuf = new Float32Array(N);
    if (totalSamples > 0) {
      const est = Math.max(1, Math.ceil(totalSamples / acc.every));
      acc.mirrorEvery = Math.max(1, Math.floor(est / acc.maxMirrorFrames));
    }
  }
  if (W !== acc.W || H !== acc.H) return;

  const { sumL, sumL2, maxL, vHit, hHit, vLit, hLit, vStepSum, hStepSum, vFlankSum, hFlankSum, dxBuf, dyBuf, lumBuf } = acc;
  const inv = 1 / 255;
  const invRms = 1 / (Math.sqrt(3) * 255);

  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = row + x, i = p * 3;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) * inv;
      lumBuf[p] = L;
      sumL[p] += L;
      sumL2[p] += L * L;
      if (L > maxL[p]) maxL[p] = L;
      if (x > 0) {
        const dr = r - px[i - 3], dg = g - px[i - 2], db = b - px[i - 1];
        dxBuf[p] = Math.sqrt(dr * dr + dg * dg + db * db) * invRms;
      } else dxBuf[p] = 0;
      if (y > 0) {
        const j = i - W * 3;
        const dr = r - px[j], dg = g - px[j + 1], db = b - px[j + 2];
        dyBuf[p] = Math.sqrt(dr * dr + dg * dg + db * db) * invRms;
      } else dyBuf[p] = 0;
    }
  }

  // Compare each pixel's 1-px step against parallel steps 2–3 px to either
  // side (skipping ±1 px so a seam sitting on a sub-pixel boundary after area
  // downscaling does not pollute its own flank).
  const minStep = S.minStep, ratio = S.flankRatio, litFloor = S.minSideLit;
  for (let y = 4; y < H - 4; y++) {
    const row = y * W;
    for (let x = 4; x < W - 4; x++) {
      const p = row + x;
      if (mask?.[p]) continue;
      const sx = dxBuf[p];
      const fx = 0.25 * (dxBuf[p - 3] + dxBuf[p - 2] + dxBuf[p + 2] + dxBuf[p + 3]);
      vStepSum[p] += sx;
      vFlankSum[p] += fx;
      if (lumBuf[p - 2] >= litFloor || lumBuf[p + 1] >= litFloor) vLit[p]++;
      if (sx >= minStep && sx > ratio * fx) vHit[p]++;

      const sy = dyBuf[p];
      const fy = 0.25 * (dyBuf[p - 3 * W] + dyBuf[p - 2 * W] + dyBuf[p + 2 * W] + dyBuf[p + 3 * W]);
      hStepSum[p] += sy;
      hFlankSum[p] += fy;
      if (lumBuf[p - 2 * W] >= litFloor || lumBuf[p + W] >= litFloor) hLit[p]++;
      if (sy >= minStep && sy > ratio * fy) hHit[p]++;
    }
  }

  // Keep a small set of byte luma frames for the mirror-join read.
  if (acc.mirrorFrames.length < acc.maxMirrorFrames && acc.n % acc.mirrorEvery === 0) {
    const f = new Uint8Array(N);
    for (let p = 0; p < N; p++) f[p] = Math.round(lumBuf[p] * 255);
    acc.mirrorFrames.push(f);
  }
  acc.n++;
}

/** Longest contiguous run of true entries in `flags`, bridging gaps up to `maxGap`. */
function longestRun(flags, maxGap = 4) {
  let bestLen = 0, bestStart = 0, bestEnd = -1, bestHits = 0;
  let start = -1, lastTrue = -1, hits = 0;
  for (let i = 0; i < flags.length; i++) {
    if (flags[i]) {
      if (start < 0) { start = i; hits = 0; }
      lastTrue = i;
      hits++;
      const len = lastTrue - start + 1;
      if (len > bestLen) { bestLen = len; bestStart = start; bestEnd = lastTrue; bestHits = hits; }
    } else if (start >= 0 && i - lastTrue > maxGap) {
      start = -1; lastTrue = -1; hits = 0;
    }
  }
  return { len: bestLen, start: bestStart, end: bestEnd, hits: bestHits };
}

/**
 * Evaluate one straight line (sampled as points `{ x, y, ax, ay, bx, by }`
 * where (ax, ay) and (bx, by) are 3 px to either side along the line normal)
 * against the accumulated hit and temporal-motion maps.
 */
function scoreStepLine(pts, acc, stdL, mask, useVert, S) {
  const { W, H, n, maxL, vHit, hHit, vLit, hLit, vStepSum, hStepSum, vFlankSum, hFlankSum } = acc;
  const hitArr = useVert ? vHit : hHit;
  const litArr = useVert ? vLit : hLit;
  const stepArr = useVert ? vStepSum : hStepSum;
  const flankArr = useVert ? vFlankSum : hFlankSum;
  const flags = new Uint8Array(pts.length);
  const active = new Uint8Array(pts.length);
  const holds = new Float32Array(pts.length);
  const steps = new Float32Array(pts.length);
  const flanks = new Float32Array(pts.length);
  const stdAAll = new Float32Array(pts.length);
  const stdBAll = new Float32Array(pts.length);
  const litAAll = new Float32Array(pts.length);
  const litBAll = new Float32Array(pts.length);
  const minAbsHits = Math.max(3, Math.ceil(0.2 * n));

  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    const p = pt.y * W + pt.x;
    if (mask?.[p]) continue;
    const pA = pt.ay * W + pt.ax, pB = pt.by * W + pt.bx;
    stdAAll[i] = stdL[pA];
    stdBAll[i] = stdL[pB];
    litAAll[i] = maxL[pA];
    litBAll[i] = maxL[pB];
    // At a single pixel on a dark-ground liquid seam, one side may sit in
    // dark background while a bright moving blob is cut off on the other side,
    // so mark a pixel active when at least one side moves and is lit, and
    // require BOTH sides moving and lit across the segment as a whole (below).
    if (Math.max(stdL[pA], stdL[pB]) < S.minSideStd) continue;
    if (Math.max(maxL[pA], maxL[pB]) < S.minSideLit) continue;
    active[i] = 1;
    // Allow ±1 px along the step direction for sub-pixel/Bresenham alignment.
    const off1 = useVert ? 1 : W;
    const h0 = hitArr[p], h1 = pt.allowNext ? hitArr[p + off1] : 0;
    const pickP = h1 > h0 ? p + off1 : p;
    const hits = hitArr[pickP];
    const lit = Math.max(1, litArr[pickP]);
    const hold = hits / lit;
    holds[i] = hold;
    steps[i] = stepArr[pickP] / n;
    flanks[i] = flankArr[pickP] / n;
    if (hits >= minAbsHits && hold >= S.minPixelHold) flags[i] = 1;
  }

  // Find the longest seam run, bridging inactive dark-background gaps between
  // blobs while breaking whenever moving liquid crosses the line smoothly
  // without a step for more than `maxMoveGap` pixels.
  const maxMoveGap = 6;
  let bestStart = 0, bestEnd = -1, bestHits = 0, bestActive = 0;
  let start = -1, lastHit = -1, hits = 0, act = 0, moveGap = 0;
  for (let i = 0; i < pts.length; i++) {
    if (flags[i]) {
      if (start < 0) { start = i; hits = 0; act = 0; }
      lastHit = i;
      hits++;
      act++;
      moveGap = 0;
      if (hits > bestHits) { bestHits = hits; bestStart = start; bestEnd = lastHit; bestActive = act; }
    } else if (start >= 0 && active[i]) {
      act++;
      moveGap++;
      if (moveGap > maxMoveGap) { start = -1; lastHit = -1; hits = 0; act = 0; moveGap = 0; }
    }
  }
  const lengthShare = pts.length ? bestHits / pts.length : 0;
  const hitDensity = bestActive > 0 ? bestHits / bestActive : 0;
  if (lengthShare < S.minLengthShare || hitDensity < 0.55 || bestHits < Math.max(12, 0.2 * Math.min(W, H))) return null;

  // Segment-level two-sided check: both sides of the seam must carry moving,
  // lit liquid along at least a tenth of the segment (90th percentile). A
  // letterbox or dish border stays black and still along the whole outside
  // (p90 ≈ 0); a burnt-in caption or logo stays still along the whole bar
  // (p90 std ≈ 0), whereas a sparse dark-ground liquid still has moving dye
  // crossing both sides of the seam.
  const segHolds = [], segSteps = [], segFlanks = [], segStdA = [], segStdB = [], segLitA = [], segLitB = [];
  for (let i = bestStart; i <= bestEnd; i++) {
    segStdA.push(stdAAll[i]);
    segStdB.push(stdBAll[i]);
    segLitA.push(litAAll[i]);
    segLitB.push(litBAll[i]);
    if (!flags[i]) continue;
    segHolds.push(holds[i]);
    segSteps.push(steps[i]);
    segFlanks.push(flanks[i]);
  }
  if ((quantile(segStdA, 0.9) ?? 0) < S.minSideStd || (quantile(segStdB, 0.9) ?? 0) < S.minSideStd) return null;
  if ((quantile(segLitA, 0.9) ?? 0) < S.minSideLit || (quantile(segLitB, 0.9) ?? 0) < S.minSideLit) return null;
  const holdShare = median(segHolds) ?? 0;
  const meanStep = segSteps.reduce((a, b) => a + b, 0) / Math.max(1, segSteps.length);
  const meanFlank = segFlanks.reduce((a, b) => a + b, 0) / Math.max(1, segFlanks.length);
  const ratio = meanStep / Math.max(0.004, meanFlank);
  if (holdShare < S.minHoldShare || ratio < S.minLineRatio) return null;

  return {
    lengthShare,
    holdShare,
    ratio,
    step: meanStep,
    startPt: pts[bestStart],
    endPt: pts[bestEnd],
    score: lengthShare * holdShare * Math.min(8, ratio),
  };
}

/**
 * Search for a true mirror join (no step, symmetric moving halves) along
 * vertical or horizontal lines. Compares mirrored pixel pairs against
 * unflipped translated pairs of the same separation so translation-invariant
 * stripes cannot trigger it, and requires symmetry to peak sharply at the
 * mirror line itself.
 */
function findMirrorSeam(acc, stdL, mask, S) {
  const { W, H, maxL, mirrorFrames } = acc;
  if (mirrorFrames.length < 4) return null;
  const minD = 2, maxD = Math.min(16, Math.floor(Math.min(W, H) / 6));
  if (maxD < 8) return null;

  const evalAxis = (isVert, pos) => {
    const span = isVert ? H : W;
    const flags = new Uint8Array(span);
    for (let u = 4; u < span - 4; u++) {
      const pA = isVert ? u * W + (pos - 4) : (pos - 4) * W + u;
      const pB = isVert ? u * W + (pos + 4) : (pos + 4) * W + u;
      if (mask?.[pA] || mask?.[pB]) continue;
      if (stdL[pA] >= S.minSideStd && stdL[pB] >= S.minSideStd && maxL[pA] >= S.minSideLit && maxL[pB] >= S.minSideLit) flags[u] = 1;
    }
    const run = longestRun(flags, Math.max(8, Math.round(0.1 * span)));
    const lengthShare = run.len / span;
    if (lengthShare < S.minLengthShare || run.hits < Math.max(18, 0.2 * span)) return null;

    const uStep = Math.max(1, Math.floor(run.len / 48));
    let goodFrames = 0;
    const corrs = [], ratios = [];
    for (const f of mirrorFrames) {
      let bestFrameR = -1, bestFrameRatio = Infinity;
      for (const parity of [0, 1]) {
        let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, errM = 0, errU = 0, cnt = 0;
        for (let u = run.start; u <= run.end; u += uStep) {
          if (!flags[u]) continue;
          for (let d = minD; d <= maxD; d += 2) {
            const iA = isVert ? u * W + (pos - d) : (pos - d) * W + u;
            const iB = isVert ? u * W + (pos + d - parity) : (pos + d - parity) * W + u;
            const iU = isVert ? u * W + (pos + (maxD - d)) : (pos + (maxD - d)) * W + u;
            const a = f[iA], b = f[iB], c = f[iU];
            sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
            errM += Math.abs(a - b);
            errU += Math.abs(a - c);
            cnt++;
          }
        }
        if (cnt < 24) continue;
        const va = saa - (sa * sa) / cnt, vb = sbb - (sb * sb) / cnt;
        if (va < cnt * 25 || vb < cnt * 25) continue;
        const r = (sab - (sa * sb) / cnt) / Math.sqrt(va * vb);
        const er = errM / Math.max(cnt * 2, errU);
        if (r > bestFrameR) { bestFrameR = r; bestFrameRatio = er; }
      }
      if (bestFrameR > -1) {
        corrs.push(bestFrameR);
        ratios.push(bestFrameRatio);
        if (bestFrameR >= S.mirrorCorr && bestFrameRatio <= S.mirrorMaxRatio) goodFrames++;
      }
    }
    if (corrs.length < 4) return null;
    const holdShare = goodFrames / corrs.length;
    const medR = median(corrs) ?? 0;
    const medRatio = median(ratios) ?? 1;
    return { isVert, pos, lengthShare, holdShare, medR, medRatio, start: run.start, end: run.end };
  };

  let best = null;
  for (const isVert of [true, false]) {
    const lim = isVert ? W : H;
    const margin = maxD + 4;
    // Coarse scan every 2 pixels, then refine ±1 around the top candidate.
    let topPos = -1, topScore = -1;
    for (let pos = margin; pos <= lim - margin; pos += 2) {
      const ev = evalAxis(isVert, pos);
      if (ev && ev.holdShare >= S.mirrorHoldShare && ev.medR >= S.mirrorCorr && ev.medRatio <= S.mirrorMaxRatio) {
        const sc = ev.medR * ev.holdShare * ev.lengthShare;
        if (sc > topScore) { topScore = sc; topPos = pos; }
      }
    }
    if (topPos < 0) continue;
    let local = null;
    for (let pos = Math.max(margin, topPos - 2); pos <= Math.min(lim - margin, topPos + 2); pos++) {
      const ev = evalAxis(isVert, pos);
      if (ev && ev.holdShare >= S.mirrorHoldShare && ev.medR >= S.mirrorCorr && ev.medRatio <= S.mirrorMaxRatio) {
        if (!local || ev.medR > local.medR) local = ev;
      }
    }
    if (!local) continue;
    // Confirm symmetry peaks sharply at the seam rather than holding across a
    // broad featureless region.
    const leftEv = local.pos - 4 >= margin ? evalAxis(isVert, local.pos - 4) : null;
    const rightEv = local.pos + 4 <= lim - margin ? evalAxis(isVert, local.pos + 4) : null;
    const flankR = Math.max(leftEv?.medR ?? 0, rightEv?.medR ?? 0);
    if (local.medR - flankR < 0.08) continue;
    if (!best || local.medR * local.lengthShare > best.medR * best.lengthShare) best = local;
  }
  if (!best) return null;
  const where = best.isVert
    ? { orientation: 'vertical', x: best.pos / W, y0: best.start / H, y1: best.end / H }
    : { orientation: 'horizontal', y: best.pos / H, x0: best.start / W, x1: best.end / W };
  return {
    kind: 'mirrored',
    ...where,
    lengthShare: best.lengthShare,
    holdShare: best.holdShare,
    mirrorCorr: best.medR,
    mirrorErrRatio: best.medRatio,
  };
}

/**
 * Finalise the seam read from an accumulator fed by `plateFrame`.
 *
 * Returns `null` when too few samples were seen or the picture is still (no
 * moving liquid passes through any line to separate a seam from a still edge).
 * Otherwise returns `{ found, kind, orientation, where, lengthShare, holdShare,
 * holdSeconds, ratio, samples }`.
 */
export function readSeam(acc, { rate = null, mask = null } = {}) {
  const S = plateWeights().seam;
  if (!acc || acc.n < S.minSamples || acc.W < 32 || acc.H < 32) return null;
  const { W, H, n, sumL, sumL2, vHit, hHit } = acc;
  const N = W * H;

  const stdL = new Float32Array(N);
  let movingPx = 0;
  for (let p = 0; p < N; p++) {
    const m = sumL[p] / n;
    const sd = Math.sqrt(Math.max(0, sumL2[p] / n - m * m));
    stdL[p] = sd;
    if (sd >= S.minSideStd && !mask?.[p]) movingPx++;
  }
  // A still clip has no moving liquid crossing lines, so a seam cannot be
  // distinguished from a static picture's own straight edges.
  if (movingPx / N < 0.05) return null;

  let best = null;

  // Lines along the outer 4% of the frame are left out: there a straight line
  // that holds is the picture's own border. A 1969 film scanned with a sliver of
  // its printed frame edge showing (lit, and flickering with the print, so it
  // passes both the lit and the moving test) read as a seam 2% across for 17 s
  // of 20. A tile join that close to the side would show no second tile anyway.
  const inX = Math.max(5, Math.round(S.edge * W)), inY = Math.max(5, Math.round(S.edge * H));

  // 1. Exhaustive search over every vertical column.
  for (let x = inX; x < W - inX; x++) {
    const pts = [];
    for (let y = 4; y < H - 4; y++) pts.push({ x, y, ax: x - 3, ay: y, bx: x + 3, by: y, allowNext: false });
    const res = scoreStepLine(pts, acc, stdL, mask, true, S);
    if (res && (!best || res.score > best.score)) {
      best = {
        ...res,
        kind: 'step',
        orientation: 'vertical',
        where: { x: x / W, y0: res.startPt.y / H, y1: res.endPt.y / H },
      };
    }
  }

  // 2. Exhaustive search over every horizontal row.
  for (let y = inY; y < H - inY; y++) {
    const pts = [];
    for (let x = 4; x < W - 4; x++) pts.push({ x, y, ax: x, ay: y - 3, bx: x, by: y + 3, allowNext: false });
    const res = scoreStepLine(pts, acc, stdL, mask, false, S);
    if (res && (!best || res.score > best.score)) {
      best = {
        ...res,
        kind: 'step',
        orientation: 'horizontal',
        where: { y: y / H, x0: res.startPt.x / W, x1: res.endPt.x / W },
      };
    }
  }

  // 3. Hough search for tilted straight lines at any other angle.
  const hot = [];
  const minHot = Math.max(3, Math.ceil(0.25 * n));
  for (let y = 5; y < H - 5; y++) {
    for (let x = 5; x < W - 5; x++) {
      const p = y * W + x;
      if (mask?.[p]) continue;
      if (vHit[p] >= minHot || hHit[p] >= minHot) hot.push([x, y]);
    }
  }
  if (hot.length >= Math.max(12, Math.floor(0.25 * Math.min(W, H)))) {
    const diag = Math.ceil(Math.hypot(W, H));
    const rhoBins = diag + 2; // 2-px bins covering [-diag, +diag]
    const nAng = 90;          // 2° steps across [0°, 180°)
    const cosT = new Float64Array(nAng), sinT = new Float64Array(nAng);
    for (let a = 0; a < nAng; a++) {
      const th = (a * Math.PI) / nAng;
      cosT[a] = Math.cos(th);
      sinT[a] = Math.sin(th);
    }
    const votes = new Int32Array(nAng * rhoBins);
    for (const [x, y] of hot) {
      for (let a = 0; a < nAng; a++) {
        // Skip within ±2° of exact vertical/horizontal (already checked above).
        if (a <= 1 || a >= nAng - 1 || Math.abs(a - nAng / 2) <= 1) continue;
        const rBin = Math.floor((x * cosT[a] + y * sinT[a] + diag) * 0.5);
        if (rBin >= 0 && rBin < rhoBins) votes[a * rhoBins + rBin]++;
      }
    }
    // Keep top 4 well-separated Hough peaks and refine each to 0.5° and 0.5 px.
    const peaks = [];
    for (let a = 2; a < nAng - 1; a++) {
      if (Math.abs(a - nAng / 2) <= 1) continue;
      for (let r = 0; r < rhoBins; r++) {
        const v = votes[a * rhoBins + r];
        if (v < 12) continue;
        if (peaks.length < 4 || v > peaks[peaks.length - 1].v) {
          const near = peaks.find(pk => Math.abs(pk.a - a) <= 3 && Math.abs(pk.r - r) <= 3);
          if (near) { if (v > near.v) { near.a = a; near.r = r; near.v = v; } }
          else peaks.push({ a, r, v });
          peaks.sort((u, q) => q.v - u.v);
          if (peaks.length > 4) peaks.length = 4;
        }
      }
    }
    const evalTilted = (th, rho) => {
      const ca = Math.cos(th), sa = Math.sin(th);
      const useVert = Math.abs(ca) >= Math.abs(sa);
      const pts = [];
      if (useVert) {
        for (let y = 5; y < H - 5; y++) {
          const xf = (rho - y * sa) / ca, x = Math.round(xf);
          if (x < 5 || x >= W - 5) continue;
          const ax = clamp(Math.round(x - 3 * ca), 0, W - 1), ay = clamp(Math.round(y - 3 * sa), 0, H - 1);
          const bx = clamp(Math.round(x + 3 * ca), 0, W - 1), by = clamp(Math.round(y + 3 * sa), 0, H - 1);
          pts.push({ x, y, ax, ay, bx, by, allowNext: true });
        }
      } else {
        for (let x = 5; x < W - 5; x++) {
          const yf = (rho - x * ca) / sa, y = Math.round(yf);
          if (y < 5 || y >= H - 5) continue;
          const ax = clamp(Math.round(x - 3 * ca), 0, W - 1), ay = clamp(Math.round(y - 3 * sa), 0, H - 1);
          const bx = clamp(Math.round(x + 3 * ca), 0, W - 1), by = clamp(Math.round(y + 3 * sa), 0, H - 1);
          pts.push({ x, y, ax, ay, bx, by, allowNext: true });
        }
      }
      if (pts.length < Math.max(16, 0.3 * Math.min(W, H))) return null;
      const res = scoreStepLine(pts, acc, stdL, mask, useVert, S);
      if (!res) return null;
      // A border scanned a degree off true is still the border.
      const a = res.startPt, b = res.endPt;
      if (Math.max(a.x, b.x) < inX || Math.min(a.x, b.x) >= W - inX || Math.max(a.y, b.y) < inY || Math.min(a.y, b.y) >= H - inY) return null;
      const angleDeg = ((Math.atan2(res.endPt.y - res.startPt.y, res.endPt.x - res.startPt.x) * 180) / Math.PI + 180) % 180;
      return {
        ...res,
        kind: 'step',
        orientation: 'tilted',
        where: {
          angleDeg: +angleDeg.toFixed(1),
          x0: res.startPt.x / W,
          y0: res.startPt.y / H,
          x1: res.endPt.x / W,
          y1: res.endPt.y / H,
        },
      };
    };
    for (const pk of peaks) {
      const baseTh = (pk.a * Math.PI) / nAng;
      const baseRho = pk.r * 2 - diag + 1;
      for (let dt = -2; dt <= 2; dt += 0.5) {
        const th = baseTh + (dt * Math.PI) / 180;
        for (let dr = -2; dr <= 2; dr += 1) {
          const res = evalTilted(th, baseRho + dr);
          if (res && (!best || res.score > best.score)) best = res;
        }
      }
    }
  }

  // 4. If no hard step seam was found, check for a mirrored join.
  if (!best) {
    const mir = findMirrorSeam(acc, stdL, mask, S);
    if (mir) {
      const spanSec = rate ? (acc.seen / rate) : null;
      return {
        found: true,
        kind: 'mirrored',
        orientation: mir.orientation,
        where: mir.orientation === 'vertical'
          ? { x: mir.x, y0: mir.y0, y1: mir.y1 }
          : { y: mir.y, x0: mir.x0, x1: mir.x1 },
        lengthShare: mir.lengthShare,
        holdShare: mir.holdShare,
        holdSeconds: spanSec != null ? mir.holdShare * spanSec : null,
        mirrorCorr: mir.mirrorCorr,
        ratio: null,
        samples: n,
      };
    }
    return {
      found: false,
      kind: null,
      orientation: null,
      where: null,
      lengthShare: 0,
      holdShare: 0,
      holdSeconds: 0,
      ratio: null,
      samples: n,
    };
  }

  const spanSec = rate ? (acc.seen / rate) : null;
  return {
    found: true,
    kind: 'step',
    orientation: best.orientation,
    where: best.where,
    lengthShare: best.lengthShare,
    holdShare: best.holdShare,
    holdSeconds: spanSec != null ? best.holdShare * spanSec : null,
    ratio: best.ratio,
    step: best.step,
    samples: n,
  };
}

// ─── 3. SHAKE ────────────────────────────────────────────────────────────────

/** Pool a half-size luminance frame ({ w, h, d }) down by 2 for coarse search. */
function halveByte(img) {
  const w = img.w >> 1, h = img.h >> 1, d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = 2 * y * img.w + 2 * x;
    d[y * w + x] = (img.d[p] + img.d[p + 1] + img.d[p + img.w] + img.d[p + img.w + 1] + 2) >> 2;
  }
  return { w, h, d };
}

/**
 * Zero-mean normalised cross-correlation (ZNCC) between rectangle
 * [x0..x1) × [y0..y1) of A and the shifted rectangle at (dx, dy) in B, sampled
 * every `st` pixels. Invariant to global and local brightness gain and offset
 * (so a lamp flicker reads zero shift).
 */
function znccRect(A, B, x0, y0, x1, y1, dx, dy, st, mask) {
  const { w, h } = A, ad = A.d, bd = B.d;
  if (x0 + dx < 0 || y0 + dy < 0 || x1 + dx > w || y1 + dy > h) return -2;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, cnt = 0;
  for (let y = y0; y < y1; y += st) {
    const ra = y * w, rb = (y + dy) * w + dx;
    for (let x = x0; x < x1; x += st) {
      if (mask?.[ra + x]) continue;
      const a = ad[ra + x], b = bd[rb + x];
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
      cnt++;
    }
  }
  if (cnt < 12) return -2;
  const va = saa - (sa * sa) / cnt, vb = sbb - (sb * sb) / cnt;
  if (va < cnt * 9 || vb < cnt * 9) return -2; // flat patch: sd < 3 grey levels
  return (sab - (sa * sb) / cnt) / Math.sqrt(va * vb);
}

/**
 * Sub-pixel shift of one quadrant from A to B via two-level coarse-to-fine
 * ZNCC. Returns `{ dx, dy, corr }` in A's pixels, or null if the quadrant is
 * too flat or fails to match.
 */
function matchQuadrant(A, B, Qa, Qb, qBox, maxShift, mask, qMask) {
  const [x0, y0, x1, y1] = qBox;
  const qx0 = x0 >> 1, qy0 = y0 >> 1, qx1 = x1 >> 1, qy1 = y1 >> 1;
  const cR = Math.max(2, Math.ceil(maxShift / 2));
  const cSt = Math.max(1, Math.floor(Math.min(qx1 - qx0, qy1 - qy0) / 10));
  const fSt = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 14));

  // Verify the quadrant has texture before searching.
  if (znccRect(A, A, x0, y0, x1, y1, 0, 0, fSt, mask) < 0.5) return { textured: false };

  let bestC = -2, bdx = 0, bdy = 0;
  for (let dy = -cR; dy <= cR; dy++) {
    for (let dx = -cR; dx <= cR; dx++) {
      const c = znccRect(Qa, Qb, qx0, qy0, qx1, qy1, dx, dy, cSt, qMask);
      if (c > bestC || (c === bestC && Math.abs(dx) + Math.abs(dy) < Math.abs(bdx) + Math.abs(bdy))) {
        bestC = c; bdx = dx; bdy = dy;
      }
    }
  }
  if (bestC < 0.3) return { textured: true, matched: false };

  const fx0 = clamp(bdx * 2, -maxShift, maxShift), fy0 = clamp(bdy * 2, -maxShift, maxShift);
  let bestF = -2, fdx = fx0, fdy = fy0;
  for (let dy = fy0 - 2; dy <= fy0 + 2; dy++) {
    if (Math.abs(dy) > maxShift) continue;
    for (let dx = fx0 - 2; dx <= fx0 + 2; dx++) {
      if (Math.abs(dx) > maxShift) continue;
      const c = znccRect(A, B, x0, y0, x1, y1, dx, dy, fSt, mask);
      if (c > bestF || (c === bestF && Math.abs(dx) + Math.abs(dy) < Math.abs(fdx) + Math.abs(fdy))) {
        bestF = c; fdx = dx; fdy = dy;
      }
    }
  }
  if (bestF < 0.5) return { textured: true, matched: false };

  // Parabolic sub-pixel peak refinement around the maximising ZNCC.
  const cl = znccRect(A, B, x0, y0, x1, y1, fdx - 1, fdy, fSt, mask);
  const cr = znccRect(A, B, x0, y0, x1, y1, fdx + 1, fdy, fSt, mask);
  const cu = znccRect(A, B, x0, y0, x1, y1, fdx, fdy - 1, fSt, mask);
  const cd = znccRect(A, B, x0, y0, x1, y1, fdx, fdy + 1, fSt, mask);
  const par = (l, c, r) => (l > -1 && r > -1 && l + r - 2 * c < -1e-6 ? clamp((l - r) / (2 * (l + r - 2 * c)), -0.5, 0.5) : 0);
  return { textured: true, matched: true, dx: fdx + par(cl, bestF, cr), dy: fdy + par(cu, bestF, cd), corr: bestF };
}

/** Remove the least-squares linear trend a + b*i from array `a`. */
function detrendLinear(a) {
  const n = a.length;
  if (n < 2) return a.slice();
  const mx = (n - 1) / 2;
  let my = 0;
  for (let i = 0; i < n; i++) my += a[i];
  my /= n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const dx = i - mx; sxx += dx * dx; sxy += dx * (a[i] - my); }
  const b = sxx > 0 ? sxy / sxx : 0;
  const c = my - b * mx;
  return a.map((v, i) => v - (c + b * i));
}

/**
 * Hann-windowed one-sided power spectrum of a real sequence `x`, normalised by
 * Parseval's relation so the sum of bin powers equals the signal's mean-square.
 */
function hannPower(x) {
  const n = x.length;
  const half = n >> 1;
  const w = new Float64Array(n);
  let w2 = 0;
  for (let i = 0; i < n; i++) {
    const wi = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, n - 1));
    w[i] = wi;
    w2 += wi * wi;
  }
  const out = new Float64Array(half + 1);
  if (!(w2 > 0)) return out;
  for (let m = 0; m <= half; m++) {
    let re = 0, im = 0;
    const step = (-2 * Math.PI * m) / n;
    for (let k = 0; k < n; k++) {
      const wk = w[k] * x[k];
      const ang = step * k;
      re += wk * Math.cos(ang);
      im += wk * Math.sin(ang);
    }
    const scale = (m === 0 || (n % 2 === 0 && m === half)) ? 1 : 2;
    out[m] = (scale * (re * re + im * im)) / (n * w2);
  }
  return out;
}

/**
 * Read whether the whole plate (or camera) jitters rapidly as one rigid
 * translation with no net travel.
 *
 * `frames`: consecutive luminance frames ({ w, h, d } Uint8Array, as
 * `phys.frames` already holds in watch.mjs, or { px, W, H } RGB24).
 * Returns `null` when the sample rate is under 2/s, the frames are too small,
 * or fewer than `shake.minPairs` textured consecutive pairs exist. Otherwise
 * returns `{ found, size, rateHz, nyquistCaution, rigidShare, netRatio,
 * pairs, rate }`.
 */
export function readShake(frames, { rate, cut = [], skip = [], mask = null, maskW = 0, maskH = 0 } = {}) {
  const K = plateWeights().shake;
  if (!Array.isArray(frames) || frames.length < K.minPairs + 1 || !(rate >= 2)) return null;

  // Normalise inputs to { w, h, d } byte luma (at most 160 wide for speed).
  const F = frames.map(f => {
    if (f?.d instanceof Uint8Array && f.w && f.h) return f;
    const lum = toLuma(f, 160);
    if (!lum) return null;
    const d = new Uint8Array(lum.L.length);
    for (let i = 0; i < d.length; i++) d[i] = Math.round(lum.L[i] * 255);
    return { w: lum.w, h: lum.h, d };
  });
  if (F.some(x => !x)) return null;
  const w = F[0].w, h = F[0].h;
  if (w < 40 || h < 32) return null;

  const mask2 = fitMask(mask, maskW || w * 2, maskH || h * 2, w, h);
  const qMask = mask2 ? fitMask(mask2, w, h, w >> 1, h >> 1) : null;

  // Build contiguous runs of consecutive in-shot, non-skipped pairs. On long
  // clips cap total pairs to ~240 across up to three contiguous stretches
  // (never striding single pairs, which would alias high-frequency jitter).
  const rawRuns = [];
  let curRun = [];
  for (let k = 0; k + 1 < F.length; k++) {
    if (skip[k] || skip[k + 1] || cut[k + 1]) {
      if (curRun.length >= 6) rawRuns.push(curRun);
      curRun = [];
    } else curRun.push(k);
  }
  if (curRun.length >= 6) rawRuns.push(curRun);

  const selectedRuns = [];
  const totalRaw = rawRuns.reduce((s, r) => s + r.length, 0);
  if (totalRaw <= 240) {
    selectedRuns.push(...rawRuns);
  } else {
    // Up to three 80-pair windows spread across the longest/available runs.
    const flat = rawRuns.filter(r => r.length >= K.minPairs);
    const use = flat.length ? flat : rawRuns;
    const maxW = 80;
    if (use.length === 1) {
      const r = use[0];
      for (const frac of [0.1, 0.5, 0.9]) {
        const s = clamp(Math.floor(frac * r.length - maxW / 2), 0, Math.max(0, r.length - maxW));
        selectedRuns.push(r.slice(s, s + maxW));
      }
    } else {
      let budget = 240;
      for (const r of use) {
        if (budget < 6) break;
        const take = Math.min(r.length, maxW, budget);
        selectedRuns.push(r.slice(0, take));
        budget -= take;
      }
    }
  }

  // Four interior quadrants inside [12%..88%] of each dimension so both full
  // frames and centred dishes keep texture in every quadrant.
  const mx = Math.max(6, Math.round(0.12 * w)), my = Math.max(6, Math.round(0.12 * h));
  const maxShift = Math.min(mx - 2, my - 2, Math.max(5, Math.round(0.06 * w)));
  const cx = w >> 1, cy = h >> 1;
  const qBoxes = [
    [mx, my, cx, cy],
    [cx, my, w - mx, cy],
    [mx, cy, cx, h - my],
    [cx, cy, w - mx, h - my],
  ];

  const qCache = new Map();
  const getQ = idx => {
    if (!qCache.has(idx)) qCache.set(idx, halveByte(F[idx]));
    return qCache.get(idx);
  };

  let texturedPairs = 0;
  let validPairs = 0;
  const runTracks = [];

  for (const run of selectedRuns) {
    const steps = [];
    for (const k of run) {
      const A = F[k], B = F[k + 1], Qa = getQ(k), Qb = getQ(k + 1);
      const qRes = qBoxes.map(box => matchQuadrant(A, B, Qa, Qb, box, maxShift, mask2, qMask));
      const texCount = qRes.filter(q => q.textured).length;
      if (texCount < 3) continue;
      texturedPairs++;
      const matched = qRes.filter(q => q.matched);
      if (matched.length < 3) {
        // Textured frame that failed rigid block matching (e.g. violent boil):
        // mark a non-rigid gap rather than pretending the frame was blank.
        steps.push(null);
        continue;
      }
      validPairs++;
      const toPct = 100 / w;
      const dxs = matched.map(q => q.dx * toPct);
      const dys = matched.map(q => q.dy * toPct);
      const tx = median(dxs), ty = median(dys);
      const quads = qRes.map(q => (q.matched ? [q.dx * toPct, q.dy * toPct] : null));
      steps.push({ k, tx, ty, quads });
    }
    // Split at any failed-match gaps into clean contiguous segments.
    let seg = [];
    for (const st of steps) {
      if (st) seg.push(st);
      else { if (seg.length >= 6) runTracks.push(seg); seg = []; }
    }
    if (seg.length >= 6) runTracks.push(seg);
  }

  if (texturedPairs < K.minPairs) return null;
  if (validPairs < K.minPairs || !runTracks.length) {
    return { found: false, size: 0, rateHz: null, nyquistCaution: false, rigidShare: 0, netRatio: null, pairs: validPairs, rate };
  }

  // Aggregate spectral shake energy, dominant rate, spatial rigidity and net
  // travel across all contiguous tracked segments.
  let numSizeSq = 0, denSize = 0;
  let rigidTot = 0, rigidRem = 0;
  let sumNet = 0, sumOsc = 0;
  let weightedFreq = 0, totalBandPower = 0;
  let peakFreq = null, peakPower = 0;
  let totalFlips = 0, totalFlipSec = 0;

  const smoothWin = Math.max(1, Math.round(rate * 0.5)); // half-window ~0.5 s for removing steady swirl

  for (const seg of runTracks) {
    const m = seg.length;
    if (m < 6) continue;
    // Integrated rigid path in % of width.
    const px = new Float64Array(m + 1), py = new Float64Array(m + 1);
    let oscTravel = 0;
    for (let i = 0; i < m; i++) {
      px[i + 1] = px[i] + seg[i].tx;
      py[i + 1] = py[i] + seg[i].ty;
      oscTravel += Math.hypot(seg[i].tx, seg[i].ty);
    }
    const netTravel = Math.hypot(px[m] - px[0], py[m] - py[0]);
    sumNet += netTravel;
    sumOsc += oscTravel;

    // Linear detrend removes any steady glide; Hann-windowed spectrum isolates
    // oscillatory power at or above `minHz` (~1 Hz), rejecting slow sway.
    const dx = detrendLinear(Array.from(px)), dy = detrendLinear(Array.from(py));
    const sx = hannPower(dx), sy = hannPower(dy);
    const N = dx.length;
    const df = rate / N;
    let bandPower = 0;
    for (let b = 1; b < sx.length; b++) {
      const f = b * df;
      const pw = sx[b] + sy[b];
      if (f >= K.minHz - 1e-6) {
        bandPower += pw;
        weightedFreq += f * pw;
        totalBandPower += pw;
        if (pw > peakPower) { peakPower = pw; peakFreq = f; }
      }
    }
    numSizeSq += bandPower * m;
    denSize += m;

    // Count velocity sign flips on the dominant axis (with steady drift removed).
    let mxT = 0, myT = 0;
    for (const s of seg) { mxT += s.tx; myT += s.ty; }
    mxT /= m; myT /= m;
    let vx = 0, vy = 0;
    for (const s of seg) { vx += (s.tx - mxT) ** 2; vy += (s.ty - myT) ** 2; }
    const axis = vx >= vy ? seg.map(s => s.tx - mxT) : seg.map(s => s.ty - myT);
    const eps = Math.max(0.03, 0.15 * Math.sqrt(Math.max(vx, vy) / m));
    let lastSign = 0, flips = 0;
    for (const v of axis) {
      if (Math.abs(v) < eps) continue;
      const sg = v > 0 ? 1 : -1;
      if (lastSign && sg !== lastSign) flips++;
      lastSign = sg;
    }
    totalFlips += flips;
    totalFlipSec += m / rate;

    // Quadrant rigidity of rapid (high-pass) step changes: subtracting each
    // quadrant's own local ~1 s mean strips away steady swirling liquid flow
    // while leaving plate jitter, beat zooms and rapid boils intact.
    const qMeanX = Array.from({ length: 4 }, () => new Float64Array(m));
    const qMeanY = Array.from({ length: 4 }, () => new Float64Array(m));
    for (let q = 0; q < 4; q++) {
      for (let i = 0; i < m; i++) {
        let sxq = 0, syq = 0, c = 0;
        for (let j = Math.max(0, i - smoothWin); j <= Math.min(m - 1, i + smoothWin); j++) {
          const v = seg[j].quads[q];
          if (v) { sxq += v[0]; syq += v[1]; c++; }
        }
        qMeanX[q][i] = c ? sxq / c : 0;
        qMeanY[q][i] = c ? syq / c : 0;
      }
    }
    for (let i = 0; i < m; i++) {
      const hp = [];
      for (let q = 0; q < 4; q++) {
        const v = seg[i].quads[q];
        if (v) hp.push([v[0] - qMeanX[q][i], v[1] - qMeanY[q][i]]);
      }
      if (hp.length < 3) continue;
      const bx = hp.reduce((s, v) => s + v[0], 0) / hp.length;
      const by = hp.reduce((s, v) => s + v[1], 0) / hp.length;
      for (const [ux, uy] of hp) {
        rigidTot += ux * ux + uy * uy;
        rigidRem += (ux - bx) ** 2 + (uy - by) ** 2;
      }
    }
  }

  const size = denSize > 0 ? Math.sqrt(numSizeSq / denSize) : 0;
  const rigidShare = rigidTot > 1e-9 ? Math.max(0, 1 - rigidRem / rigidTot) : 0;
  const netRatio = sumOsc > 1e-6 ? sumNet / sumOsc : 1;
  const rateHz = totalBandPower > 1e-9
    ? (peakPower >= 0.4 * totalBandPower && peakFreq != null ? peakFreq : weightedFreq / totalBandPower)
    : null;
  const flipHz = totalFlipSec > 0 ? totalFlips / (2 * totalFlipSec) : 0;
  const nyquistCaution = rateHz != null && rateHz >= K.nyquistShare * rate;

  // A shaking plate: rigid translation across quadrants, large enough above
  // 1 Hz, flipping sign rapidly with little net travel.
  const found = size >= K.minSize
    && rigidShare >= K.minRigidShare
    && netRatio <= K.maxNetRatio
    && rateHz != null
    && rateHz >= K.minHz
    && flipHz >= 0.75 * K.minHz;

  return {
    found,
    size,
    rateHz,
    flipHz,
    nyquistCaution,
    rigidShare,
    netRatio,
    pairs: validPairs,
    rate,
  };
}

// ─── combined read, serialisation and summary lines ──────────────────────────

/** Run all three independent plate fault reads on data already decoded by watch.mjs. */
export function plateRead(acc, { stills = null, lum = null, rate = null, cut = [], skip = [], mask = null, W = 0, H = 0 } = {}) {
  const halo = stills?.length ? readHalo(stills, { mask, maskW: W, maskH: H }) : null;
  const seam = acc ? readSeam(acc, { rate, mask }) : null;
  const shake = lum?.length && rate ? readShake(lum, { rate, cut, skip, mask, maskW: W, maskH: H }) : null;
  return { halo, seam, shake };
}

/** Compact JSON view for design.json (rounds floats; keeps null when unread). */
export function plateOut(plate) {
  if (!plate) return null;
  const r = (x, d = 3) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(d));
  const halo = plate.halo ? {
    found: plate.halo.found,
    sign: plate.halo.sign,
    share: r(plate.halo.share),
    width: r(plate.halo.width, 2),
    widthCv: r(plate.halo.widthCv, 2),
    strength: r(plate.halo.strength, 2),
    absStrength: r(plate.halo.absStrength, 3),
    minHalfShare: r(plate.halo.minHalfShare, 2),
    edges: plate.halo.edges,
  } : null;
  const seam = plate.seam ? {
    found: plate.seam.found,
    kind: plate.seam.kind,
    orientation: plate.seam.orientation,
    where: plate.seam.where ? Object.fromEntries(Object.entries(plate.seam.where).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])) : null,
    lengthShare: r(plate.seam.lengthShare),
    holdShare: r(plate.seam.holdShare),
    holdSeconds: r(plate.seam.holdSeconds, 1),
    ratio: r(plate.seam.ratio, 2),
    ...(plate.seam.mirrorCorr != null ? { mirrorCorr: r(plate.seam.mirrorCorr, 3) } : {}),
    samples: plate.seam.samples,
  } : null;
  const shake = plate.shake ? {
    found: plate.shake.found,
    size: r(plate.shake.size, 2),
    rateHz: r(plate.shake.rateHz, 2),
    nyquistCaution: plate.shake.nyquistCaution,
    rigidShare: r(plate.shake.rigidShare, 2),
    netRatio: r(plate.shake.netRatio, 2),
    pairs: plate.shake.pairs,
    rate: plate.shake.rate,
  } : null;
  return { halo, seam, shake };
}

const pct0 = x => `${Math.round(x * 100)}%`;

/** Format where a seam sits in plain words. */
function seamWhereWords(s) {
  if (!s?.where) return '';
  if (s.orientation === 'vertical') return `vertical at ${pct0(s.where.x)} across`;
  if (s.orientation === 'horizontal') return `horizontal at ${pct0(s.where.y)} down`;
  return `tilted ${s.where.angleDeg.toFixed(0)}° from (${pct0(s.where.x0)}, ${pct0(s.where.y0)}) to (${pct0(s.where.x1)}, ${pct0(s.where.y1)})`;
}

/**
 * Summary lines for `summary.md` and `report.html`: emits a bullet ONLY for
 * each fault that was actually found (empty array when the plate is clean).
 *
 * When the shot list's camera read already marks a shot handheld, the shake
 * line notes that it matches rather than contradicting it, and always frames
 * shake as "(the plate, or the camera)".
 */
export function plateLines(plate, { camera = null } = {}) {
  if (!plate) return [];
  const lines = [];
  const { halo, seam, shake } = plate;
  if (halo?.found) {
    const kind = halo.sign === 'both' ? 'light and dark ring' : `${halo.sign} ring`;
    lines.push(`- halo: a ${kind} hugs ${pct0(halo.share)} of strong edges, width ${halo.width.toFixed(2)}% of the width, overshoot ${pct0(halo.strength)} of the edge step (sharpening overshoot or a distance-field halo)`);
  }
  if (seam?.found) {
    const hold = seam.holdSeconds != null ? `${pct0(seam.holdShare)} of samples (${seam.holdSeconds.toFixed(1)} s)` : `${pct0(seam.holdShare)} of samples`;
    if (seam.kind === 'mirrored') {
      lines.push(`- seam (mirrored): a mirror join holds ${seamWhereWords(seam)}, across ${pct0(seam.lengthShare)} of its length for ${hold} (symmetry r = ${seam.mirrorCorr.toFixed(2)})`);
    } else {
      lines.push(`- seam: a hard straight line holds ${seamWhereWords(seam)}, across ${pct0(seam.lengthShare)} of its length for ${hold} (step ${seam.ratio.toFixed(1)}× its neighbours)`);
    }
  }
  if (shake?.found) {
    const handheldNote = camera?.handheld ? ', matching the camera read\'s handheld' : '';
    const caution = shake.nyquistCaution ? `, near half the sample rate (${shake.rate}/s) so the true shake may be faster and aliased` : '';
    lines.push(`- shake: the whole picture shakes (the plate, or the camera${handheldNote}): ${shake.size.toFixed(2)}% of the width at ${shake.rateHz.toFixed(1)}/s${caution}`);
  }
  return lines;
}
