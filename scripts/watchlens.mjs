/**
 * Lens vignetting read: how much the light falls toward the corners through a
 * clip (PLAN R-60, vignette half; motion blur direction against flow is left
 * for later work in this module).
 *
 * Why a clip and not a still. In one frame, a lens that dims the corners by
 * half looks the same as a bright subject in a dark room. Over a moving clip,
 * the two come apart: a lens vignette multiplies every pixel by a fixed
 * radial factor V(r) as scene content moves through it, so the brightness of
 * both the middle and the corners fluctuates over time in proportion to their
 * own mean (same coefficient of variation). A dark static set stays put.
 *
 * How it works:
 *
 *   1. Linear light. Frames arrive as 8-bit sRGB (RGB24). Each channel is
 *      decoded with the IEC 61966-2-1 transfer function before weighting to
 *      Rec. 709 luminance, so a physical 50% irradiance drop reads 50% rather
 *      than the ~27% it looks like in gamma space (and saturated colours do
 *      not suffer error from the sRGB toe).
 *
 *   2. Spatial grid and online stats. Each frame is pooled into a grid of
 *      about 20 cells along the long side (zero extra decode: watch.mjs hands
 *      in the Pass 1 frames, skipping titles, freezes and masked overlays).
 *      Per cell, Welford's online mean and variance track both the raw linear
 *      luminance and the frame-normalized luminance (divided by the frame's
 *      mean across valid cells). Requiring BOTH to fluctuate blocks two
 *      traps: a static dark set lit by a global exposure flicker (fails the
 *      normalized check), and a static dark set beside a pulsing bright
 *      subject (fails the raw check).
 *
 *   3. Cosine-fourth fit. For a rectilinear lens, off-axis angle satisfies
 *      tan(theta) = sqrt(k) * r where r in [0, 1] is pixel-space distance from
 *      frame centre divided by the half-diagonal, so
 *
 *        V(r) = cos^4(theta) = 1 / (1 + k * r^2)^2
 *
 *      and the corner falloff is f = 1 - V(1) = 1 - 1 / (1 + k)^2. Taking logs
 *      of each cell's time-averaged normalized brightness makes the intercept
 *      ln(a) linear with a closed-form mean, leaving one scalar k found by a
 *      coarse scan and golden-section search. Allowing k slightly below zero
 *      during the fit keeps a flat clip centred near 0% instead of biasing
 *      noise upward.
 *
 *   4. Guards against non-vignettes. The read reports not known (falloff null,
 *      with a reason) when there are too few frames or valid cells, when the
 *      centre or fewer than three outer corner quadrants change over time,
 *      when corners are too dark for 8-bit ratios, when corners fluctuate far
 *      less than the centre, or when a putative falloff >= reportMin fails to
 *      fit radially or does not hold across at least three quadrants.
 *
 * What it does not see: a static wall that happens to be painted darker in
 * all four corners under uniformly moving light, a vignette whose corners
 * are clipped to black (peephole/iris mask), or motion blur direction.
 */

export const LENS_DEFAULTS = Object.freeze({
  cols: 20,
  minFrames: 6,
  minCells: 48,
  minFrameMean: 0.015,
  maxFrameMean: 0.96,
  minCellMean: 0.008,
  minOuterMean: 0.015,
  minCv: 0.05,
  minRawStd: 0.004,
  minCvRatio: 0.30,
  innerR: 0.45,
  outerR: 0.65,
  minR2: 0.15,
  minAxisRatio: 0.30,
  reportMin: 0.05,
});

// IEC 61966-2-1 sRGB to linear lookup for 8-bit channel values.
const SRGB_TO_LIN = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

const round3 = v => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1e3) / 1e3);
const median = arr => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length & 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
};
const unknown = (reason, frames = 0, cells = 0, extra = {}) => ({
  known: false, falloff: null, k: null, r2: null, reason, frames, cells, ...extra,
});

function initGrid(acc, W, H) {
  const maxSide = acc.maxSide;
  const cols = W >= H ? maxSide : Math.max(8, Math.round((maxSide * W) / H));
  const rows = H > W ? maxSide : Math.max(8, Math.round((maxSide * H) / W));
  const count = cols * rows;
  const rowIdx = new Int32Array(H);
  const colIdx = new Int32Array(W);
  for (let y = 0; y < H; y++) rowIdx[y] = Math.floor((y * rows) / H) * cols;
  for (let x = 0; x < W; x++) colIdx[x] = Math.floor((x * cols) / W);

  const total = new Int32Array(count);
  const rx2Sum = new Float64Array(count);
  const ry2Sum = new Float64Array(count);
  const cxSum = new Float64Array(count);
  const cySum = new Float64Array(count);
  const cx0 = W / 2, cy0 = H / 2, maxR2 = cx0 * cx0 + cy0 * cy0;
  for (let y = 0; y < H; y++) {
    const py = y + 0.5, dy2 = (py - cy0) ** 2, ro = rowIdx[y];
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, q = ro + colIdx[x];
      total[q]++;
      rx2Sum[q] += (px - cx0) ** 2 / maxR2;
      ry2Sum[q] += dy2 / maxR2;
      cxSum[q] += px;
      cySum[q] += py;
    }
  }
  const r2 = new Float64Array(count), rx2 = new Float64Array(count), ry2 = new Float64Array(count);
  const quad = new Uint8Array(count);
  for (let q = 0; q < count; q++) {
    if (!total[q]) continue;
    rx2[q] = rx2Sum[q] / total[q];
    ry2[q] = ry2Sum[q] / total[q];
    r2[q] = rx2[q] + ry2[q];
    const cx = cxSum[q] / total[q], cy = cySum[q] / total[q];
    quad[q] = (cy >= cy0 ? 2 : 0) + (cx >= cx0 ? 1 : 0);
  }
  acc.W = W; acc.H = H; acc.cols = cols; acc.rows = rows; acc.count = count;
  acc.rowIdx = rowIdx; acc.colIdx = colIdx; acc.total = total; acc.r2 = r2; acc.rx2 = rx2; acc.ry2 = ry2; acc.quad = quad;
  acc.n = new Int32Array(count);
  acc.rawMean = new Float64Array(count); acc.rawM2 = new Float64Array(count);
  acc.normMean = new Float64Array(count); acc.normM2 = new Float64Array(count);
  acc.sum = new Float64Array(count); acc.cnt = new Int32Array(count);
}

/** Create an accumulator for a clip's lens vignette read. */
export function lensAcc({ cols = LENS_DEFAULTS.cols, minFrameMean = LENS_DEFAULTS.minFrameMean, maxFrameMean = LENS_DEFAULTS.maxFrameMean, every = 1 } = {}) {
  return { maxSide: cols, minFrameMean, maxFrameMean, every: Math.max(1, every), seen: 0, frames: 0, W: 0, H: 0, count: 0 };
}

/** Add one RGB24 frame to `acc`, skipping masked pixels and near-black or blown frames. */
export function lensFrame(acc, px, W, H, mask = null, { skip = false } = {}) {
  if (!acc || skip || !px || W < 8 || H < 8) return;
  if (acc.seen++ % acc.every !== 0) return;
  if (!acc.W) initGrid(acc, W, H);
  if (acc.W !== W || acc.H !== H) return;

  const { rowIdx, colIdx, total, sum, cnt, count, n, rawMean, rawM2, normMean, normM2 } = acc;
  sum.fill(0); cnt.fill(0);
  for (let y = 0, p = 0, i = 0; y < H; y++) {
    const ro = rowIdx[y];
    for (let x = 0; x < W; x++, p++, i += 3) {
      if (mask && mask[p]) continue;
      const q = ro + colIdx[x];
      sum[q] += 0.2126 * SRGB_TO_LIN[px[i]] + 0.7152 * SRGB_TO_LIN[px[i + 1]] + 0.0722 * SRGB_TO_LIN[px[i + 2]];
      cnt[q]++;
    }
  }
  let frameSum = 0, frameCells = 0;
  for (let q = 0; q < count; q++) {
    if (total[q] && cnt[q] >= 0.5 * total[q]) {
      frameSum += sum[q] / cnt[q];
      frameCells++;
    }
  }
  if (!frameCells) return;
  const frameMean = frameSum / frameCells;
  if (frameMean < acc.minFrameMean || frameMean > acc.maxFrameMean) return;

  for (let q = 0; q < count; q++) {
    if (!total[q] || cnt[q] < 0.5 * total[q]) continue;
    const raw = sum[q] / cnt[q], norm = raw / frameMean;
    const c = ++n[q];
    const dr = raw - rawMean[q]; rawMean[q] += dr / c; rawM2[q] += dr * (raw - rawMean[q]);
    const dn = norm - normMean[q]; normMean[q] += dn / c; normM2[q] += dn * (norm - normMean[q]);
  }
  acc.frames++;
}

function sseFor(cells, k) {
  const m = cells.length;
  let s = 0;
  for (let i = 0; i < m; i++) s += cells[i].logM + 2 * Math.log(1 + k * cells[i].r2);
  const c = s / m;
  let sse = 0;
  for (let i = 0; i < m; i++) {
    const e = cells[i].logM + 2 * Math.log(1 + k * cells[i].r2) - c;
    sse += e * e;
  }
  return sse;
}

/** Fit ln(m) = c - 2 ln(1 + k r^2) by coarse scan plus golden-section refinement. */
function fitCos4(cells) {
  const m = cells.length;
  if (m < 4) return null;
  let meanLog = 0;
  for (let i = 0; i < m; i++) meanLog += cells[i].logM;
  meanLog /= m;
  let sst = 0;
  for (let i = 0; i < m; i++) sst += (cells[i].logM - meanLog) ** 2;

  const K_MIN = -0.3, K_MAX = 4.0, STEP = 0.05;
  let bestK = 0, bestSse = Infinity;
  for (let k = K_MIN; k <= K_MAX + 1e-9; k += STEP) {
    const sse = sseFor(cells, k);
    if (sse < bestSse) { bestSse = sse; bestK = k; }
  }
  let lo = Math.max(K_MIN, bestK - STEP), hi = Math.min(K_MAX, bestK + STEP);
  const phi = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - phi * (hi - lo), x2 = lo + phi * (hi - lo);
  let f1 = sseFor(cells, x1), f2 = sseFor(cells, x2);
  for (let it = 0; it < 32; it++) {
    if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = hi - phi * (hi - lo); f1 = sseFor(cells, x1); }
    else { lo = x1; x1 = x2; f1 = f2; x2 = lo + phi * (hi - lo); f2 = sseFor(cells, x2); }
  }
  const k = f1 < f2 ? x1 : x2;
  const sse = Math.min(f1, f2);
  return { k, falloff: 1 - 1 / (1 + k) ** 2, r2: sst > 1e-12 ? 1 - sse / sst : 0 };
}

/**
 * Separate horizontal and vertical log-falloff slopes (ln m ~ c + a rx^2 + b ry^2)
 * so a vertical or horizontal bright band cannot masquerade as a circular lens
 * vignette (on a wide 16:9 frame, x dominates r^2 enough for a band to pass r^2 alone).
 */
function axisSlopes(cells) {
  const A = [new Float64Array(3), new Float64Array(3), new Float64Array(3)], b = new Float64Array(3);
  for (const d of cells) {
    const row = [1, d.rx2, d.ry2];
    for (let j = 0; j < 3; j++) {
      b[j] += row[j] * d.logM;
      for (let k = 0; k < 3; k++) A[j][k] += row[j] * row[k];
    }
  }
  for (let j = 0; j < 3; j++) {
    let piv = j;
    for (let i = j + 1; i < 3; i++) if (Math.abs(A[i][j]) > Math.abs(A[piv][j])) piv = i;
    if (Math.abs(A[piv][j]) < 1e-12) return null;
    [A[j], A[piv]] = [A[piv], A[j]];
    [b[j], b[piv]] = [b[piv], b[j]];
    for (let i = 0; i < 3; i++) {
      if (i === j) continue;
      const f = A[i][j] / A[j][j];
      for (let k = j; k < 3; k++) A[i][k] -= f * A[j][k];
      b[i] -= f * b[j];
    }
  }
  return { a: b[1] / A[1][1], b: b[2] / A[2][2] };
}

/** Summarise accumulated frames into `{ vignette: { known, falloff, k, r2, quadrants, frames, cells, reason? } }`. */
export function lensRead(acc, opts = {}) {
  const o = { ...LENS_DEFAULTS, ...opts };
  if (!acc || acc.frames < o.minFrames) return { vignette: unknown('too few frames', acc?.frames ?? 0, 0) };

  const cells = [];
  for (let q = 0; q < acc.count; q++) {
    const c = acc.n[q];
    if (c < o.minFrames) continue;
    const rawMean = acc.rawMean[q], rawStd = Math.sqrt(acc.rawM2[q] / (c - 1));
    const normMean = acc.normMean[q], normStd = Math.sqrt(acc.normM2[q] / (c - 1));
    const rawCv = rawMean > 0 ? rawStd / rawMean : 0;
    const normCv = normMean > 0 ? normStd / normMean : 0;
    const active = rawMean >= o.minCellMean && rawStd >= o.minRawStd && rawCv >= o.minCv && normCv >= o.minCv;
    cells.push({ r2: acc.r2[q], rx2: acc.rx2[q], ry2: acc.ry2[q], r: Math.sqrt(acc.r2[q]), quad: acc.quad[q], rawMean, rawStd, rawCv, normMean, normCv, logM: normMean > 0 ? Math.log(normMean) : -Infinity, active });
  }
  if (cells.length < o.minCells) return { vignette: unknown('too few valid cells', acc.frames, cells.length) };

  const inner = cells.filter(c => c.r < o.innerR);
  if (inner.length < 4) return { vignette: unknown('too few centre cells', acc.frames, 0) };
  const innerRawMean = median(inner.map(c => c.rawMean));
  if (innerRawMean < o.minOuterMean) return { vignette: unknown('centre too dark to measure', acc.frames, 0) };
  if (median(inner.map(c => c.rawStd)) < o.minRawStd || median(inner.map(c => c.rawCv)) < o.minCv || median(inner.map(c => c.normCv)) < o.minCv) {
    return { vignette: unknown('centre does not change', acc.frames, 0) };
  }

  let activeQuads = 0, darkQuads = 0, presentQuads = 0;
  for (let q = 0; q < 4; q++) {
    const qc = cells.filter(c => c.quad === q && c.r >= o.outerR);
    if (qc.length < 4) continue;
    presentQuads++;
    if (median(qc.map(c => c.rawMean)) < o.minOuterMean) { darkQuads++; continue; }
    if (median(qc.map(c => c.rawStd)) >= o.minRawStd && median(qc.map(c => c.rawCv)) >= o.minCv && median(qc.map(c => c.normCv)) >= o.minCv) activeQuads++;
  }
  if (activeQuads < 3) {
    const reason = darkQuads && darkQuads >= presentQuads - activeQuads ? 'corners too dark to measure' : 'corners do not change';
    return { vignette: unknown(reason, acc.frames, 0) };
  }

  const activeInner = inner.filter(c => c.active);
  const activeOuter = cells.filter(c => c.r >= o.outerR && c.active);
  if (activeInner.length < 4 || activeOuter.length < 12) return { vignette: unknown('corners do not change', acc.frames, 0) };
  const cvRatio = median(activeOuter.map(c => c.normCv)) / Math.max(1e-9, median(activeInner.map(c => c.normCv)));
  if (cvRatio < o.minCvRatio) return { vignette: unknown('corners change much less than centre', acc.frames, 0) };

  const active = cells.filter(c => c.active);
  if (active.length < o.minCells) return { vignette: unknown('too few changing cells', acc.frames, active.length) };
  const fit = fitCos4(active);
  if (!fit) return { vignette: unknown('could not fit falloff', acc.frames, active.length) };
  if (fit.falloff < -0.08) return { vignette: unknown('corners brighter than centre', acc.frames, active.length, { r2: round3(fit.r2) }) };

  const quadrants = [0, 1, 2, 3].map(q => {
    const qc = active.filter(c => c.quad === q);
    const qf = qc.length >= 8 ? fitCos4(qc) : null;
    return qf ? round3(Math.max(0, qf.falloff)) : null;
  });
  const falloff = Math.max(0, fit.falloff);
  if (falloff >= o.reportMin) {
    if (fit.r2 < o.minR2) return { vignette: unknown('brightness falloff is not radial', acc.frames, active.length, { r2: round3(fit.r2), quadrants }) };
    if (quadrants.filter(v => v != null && v >= 0.02).length < 3) {
      return { vignette: unknown('falloff is not symmetric across the corners', acc.frames, active.length, { r2: round3(fit.r2), quadrants }) };
    }
    const axes = axisSlopes(active);
    if (!axes || axes.a >= 0 || axes.b >= 0 || Math.min(-axes.a, -axes.b) < o.minAxisRatio * Math.max(-axes.a, -axes.b)) {
      return { vignette: unknown('brightness falloff is not circular', acc.frames, active.length, { r2: round3(fit.r2), quadrants }) };
    }
  }
  return {
    vignette: {
      known: true,
      falloff: round3(falloff),
      k: round3(falloff === 0 ? 0 : fit.k),
      r2: round3(fit.r2),
      quadrants,
      frames: acc.frames,
      cells: active.length,
    },
  };
}

/** One summary line only when a vignette is actually detected. */
export function lensLines(lens, { reportMin = LENS_DEFAULTS.reportMin } = {}) {
  const v = lens?.vignette;
  if (!v || !v.known || v.falloff == null || v.falloff < reportMin) return [];
  return [`- vignette: light falls ${Math.round(v.falloff * 100)}% toward the corners (cosine-fourth fit r² = ${v.r2.toFixed(2)}, ${v.frames} frames)`];
}
