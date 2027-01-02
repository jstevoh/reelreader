/**
 * Plate moved by hand against a camera glide (PLAN R-304).
 *
 * Why. The movement read (`watchmovement.mjs`) splits each flow field into one
 * rigid similarity motion of the whole picture and the liquid's own flow left
 * over. On film a whole plate slid or rocked under a fixed lens and a camera
 * gliding over a still plate produce the same rigid velocity field, so until
 * now the camera line could only say "a camera, or the plate itself moved".
 *
 * What this footage can and cannot prove.
 * Over the spans where the picture moves rigidly, ask what does NOT move with
 * it. Relative motion between two physical layers — the liquid sliding under a
 * fixed off-centre lamp or inside a fixed aperture, or sloshing on after a push
 * stops — proves `'plate'`. The converse can NEVER prove `'camera'`: anything
 * that travels rigidly with the picture (dark ground, a dish's own rim, or even
 * a smooth neutral brightness gradient) can belong to the plate itself. In
 * particular, a plate with broad neutral dye-density shading slid by hand under
 * flat light is pixel-for-pixel identical to a camera gliding over a lit plate.
 * So `answer` is `'plate'` or `'cannot tell'` (never `'camera'`), and `null`
 * when there are no gliding fields.
 *
 * 1. The slow brightness field (`light`).
 *    a) Fixed off-centre lamp (`vote: 'plate'`). A plate slid under a fixed
 *       lamp carries its dye and bubbles through a stationary pool of light:
 *       taking `dz(p) = log I2(T(p)) - log I1(p)` cancels the plate's own blobs
 *       pixel for pixel. Fitting one single frame-fixed 2D quadratic `L(x, y)`
 *       to mean-centred `dz` across all gliding pairs at once (so global
 *       exposure drift or lamp flicker drops out) recovers a frame-fixed
 *       shading field cleanly on steady slides, turns and rocks alike.
 *
 *       Trap: lens vignetting and an on-camera lamp ALSO stay fixed to the
 *       frame during a real camera glide! Both are centred and radially
 *       symmetric (concave-down: brighter at the centre, darker at the corners),
 *       so by even/odd parity across `[-1, 1]²` they have zero linear tilt
 *       along the glide (`c1 = c2 = c4 = 0`, `c3 <= 0`, `c5 <= 0`). Comparing
 *       the uncentred 5-parameter fit against a centred concave-down dome
 *       `a*x² + b*y²` (`a <= 0, b <= 0`) gives `asymR2 = r2Full - max(0, r2Sym)`:
 *       nearly `0.00` for any centred vignette (10%–45%) or centred on-camera
 *       lamp, and `~0.14–0.49` for an off-centre fixed lamp. On a pure
 *       single-axis glide, the cross-glide terms vanish and `asymR2` collapses
 *       to `0`, so when `hasFixed` holds and `asymR2 < fixedAsymR2` we also
 *       compare the tracked log-brightness slope along the glide on the two
 *       outer thirds across it (`crossAsym`). That catches off-centre lamps
 *       with an ambient floor or non-separable falloff (e.g. `1/d²`), though a
 *       pure multiplicative Gaussian lamp (`floor = 0`) separates in log space
 *       and has zero cross-glide slope asymmetry, and an off-centre
 *       camera-mounted lamp remains indistinguishable from a room lamp (R-335).
 *       Only an off-centre fixed field (`asymR2 >= fixedAsymR2`, or
 *       `crossAsym >= fixedCrossAsym` with `crossT >= fixedCrossT`) votes
 *       `'plate'`; a centred symmetric dome records `centredDome: true` and
 *       answers `'cannot tell'`.
 *
 *    b) Travelling smooth neutral light (`travels: true/false`, NOT a vote).
 *       When no frame-fixed dome is present, we still test whether a smooth
 *       achromatic brightness dome travels with the picture — measuring patch
 *       mean, p90 and spread over lit pixels only (`v >= litMin`, at least
 *       `minPatches` of the 40 macro-patches, adjusted R²) and requiring all
 *       three RGB channels to share one smooth dome (`chromaErr <= chromaMax`,
 *       which rejects two-colour and single-colour Beer–Lambert dye gradients).
 *       When `travels` is true and no `'plate'` cue fired, `words` states the
 *       fact plainly ("the light travels with the picture, so a camera, or a
 *       plate with its own shading"). Because a travelling dome is compatible
 *       with a plate carrying its own broad shading, it never contradicts
 *       direct positive `'plate'` evidence from a fixed border or post-stop
 *       slosh.
 *
 * 2. A fixed border, dish edge or lit disc (`plate` only).
 *    A round projector stage, dish rim or aperture that STAYS PUT while the
 *    picture slides inside it is direct evidence that the plate moved. To keep
 *    dark gaps between blobs on a near-black ground from interfering (both as
 *    false borders and by flooding into a real border on single frames), the
 *    candidate fixed dark surround `meanDark` is taken from the temporal mean
 *    across the gliding span — where moving blob gaps blur away while a fixed
 *    border stays uniformly dark. Across each gliding pair's rigid warp `T`,
 *    we test for occlusion and disocclusion of LIT pixels (`>= litMin`) at
 *    `meanDark`'s boundary: a lit blob approaching a fixed rim disappears to
 *    `< darkMax` behind it, and one emerging from a fixed rim appears from
 *    `< darkMax`. Only when a substantial boundary is swept (`minPred`),
 *    enough lit pixels cross it (`minActive`), the surround itself stays dark
 *    (`stayDark >= 0.85`) and at least `occMin` of those crossings are clipped
 *    at the fixed rim does the border vote `'plate'`. A dark region that
 *    travels with the picture never proves anything. A circular border rotated
 *    around its own centre has near-zero swept share and abstains.
 *
 * 3. Burnt-in logos, captions and watermarks.
 *    These stay fixed to the frame in both cases and must never count as
 *    evidence for `'plate'`. Besides any `overlayMask` the footage check
 *    already found, an internal guard compares the directional gradient ALONG
 *    the glide axis of the temporal mean against the mean of each frame's own
 *    directional gradient: moving blobs blur completely along their travel
 *    direction (even when rows of blobs keep vertical contrast on a pure
 *    horizontal slide), while an opaque logo or even a semi-transparent
 *    watermark keeps sharp edges at the same pixels. Pixels on the rim of the
 *    temporal mean's outer dark surround are spared so a fixed dish edge is
 *    not masked.
 *
 * 4. The liquid's own reply (slosh, `plate` only).
 *    When a hand pushes a plate and stops, inertia carries the bulk liquid on
 *    in the push's direction just after the rigid glide ends; a camera that
 *    stops leaves none. Checked only on fields starting strictly after the
 *    gliding run ends, requiring non-rigid flow (`rigid < maxRigid`) aligned
 *    with the just-ended push and stronger than any forward own-flow that was
 *    already there during the glide.
 *
 * 5. The path (stops and reversals).
 *    Weak alone (a handheld camera stops, starts and reverses too), so it never
 *    decides the answer: it only supports `'plate'` evidence in the words, or
 *    notes its ambiguity under `'cannot tell'`.
 */

import { similarityFit } from './watchcamera.mjs';
import { defineWeights } from './watchweights.mjs';

export const handWeights = defineWeights('hand', {
  minShift: 2.5,
  spanSec: 3,
  targetShift: 8,
  overlay: { gradMin: 7, staticRatio: 0.55, maxShare: 0.25 },
  light: {
    fixedAmp: 0.12, fixedTrackRms: 0.02, fixedR2: 0.45, fixedAsymR2: 0.10, fixedCrossAsym: 0.12, fixedCrossT: 2.7,
    litMin: 12, minPatches: 26, lampAmp: 0.25, lampR2: 0.34, meanR2: 0.28, lampCorrMS: 0.50, chromaMax: 0.50, minStay: 0.03, moveScore: 0.70, maxFixedR2: 0.30,
  },
  border: { darkMax: 14, litMin: 25, minShare: 0.06, maxShare: 0.80, minPred: 0.015, minActive: 0.004, occMin: 0.70 },
  slosh: { pushMin: 2.5, winSec: 1.5, maxRigid: 0.55, minSpeed: 0.8, minAlign: 0.50, minShare: 0.45 },
  path: { revDot: -0.5 },
}, 'plate moved by hand against a camera glide, over gliding spans (watchhand.mjs)');

const MAX_PAIRS = 16;
const MAX_MEAN_FRAMES = 24;
const MAX_ENV_FRAMES = 12;

const med = a => {
  const s = a.filter(Number.isFinite).sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : null;
};
const r3 = x => (x == null || !Number.isFinite(x) ? null : +x.toFixed(3));
const r2 = x => (x == null || !Number.isFinite(x) ? null : +x.toFixed(2));

/** Pool an RGB24 frame (W×H) down 2×2 to half-size luminance `{ w, h, d }`, matching physicsFrame. */
export function lumFrame(px, W, H) {
  const w = W >> 1, h = H >> 1, d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const p = ((y * 2 + j) * W + x * 2 + i) * 3;
      s += 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2];
    }
    d[y * w + x] = Math.round(s / 4);
  }
  return { w, h, d };
}

/** Normalise a frame entry to `{ w, h, d }`: already pooled luminance, or RGB24 pooled on demand. */
function asLum(frame, W, H) {
  if (!frame) return null;
  if (frame.d && frame.w && frame.h) return frame;
  if (frame.length === W * H * 3) return lumFrame(frame, W, H);
  return null;
}

/** Bilinear sample of a half-size luminance frame, or NaN outside bounds. */
function sampLum(frame, x, y) {
  const { w, h, d } = frame;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return NaN;
  const fx = x - x0, fy = y - y0, p = y0 * w + x0;
  return d[p] * (1 - fx) * (1 - fy) + d[p + 1] * fx * (1 - fy) + d[p + w] * (1 - fx) * fy + d[p + w + 1] * fx * fy;
}

/**
 * Similarity transform `(x, y) -> (a*x - b*y + cx, b*x + a*y + cy)` in centred
 * coordinates (% of width, origin at frame centre) for one velocity fit over
 * `dt` seconds. Uses the exact rotation+scale about the fit's fixed point so a
 * fast rigid turn (like a 45°/s dish) preserves radius rather than shearing out.
 */
function fitToTransform(fit, dt) {
  const s = fit.s ?? 0, r = fit.r ?? 0, tx = fit.tx ?? 0, ty = fit.ty ?? 0;
  const det = s * s + r * r;
  if (Math.abs(s * dt) + Math.abs(r * dt) < 1e-3 || det < 1e-8) {
    return { a: 1 + s * dt, b: r * dt, cx: tx * dt, cy: ty * dt };
  }
  const lam = Math.exp(s * dt), th = r * dt;
  const a = lam * Math.cos(th), b = lam * Math.sin(th);
  const fx = -(s * tx + r * ty) / det, fy = (r * tx - s * ty) / det;
  return { a, b, cx: fx - (a * fx - b * fy), cy: fy - (b * fx + a * fy) };
}

/** Compose two similarity transforms `T2(T1(p))`. */
function composeT(T1, T2) {
  return {
    a: T2.a * T1.a - T2.b * T1.b,
    b: T2.b * T1.a + T2.a * T1.b,
    cx: T2.a * T1.cx - T2.b * T1.cy + T2.cx,
    cy: T2.b * T1.cx + T2.a * T1.cy + T2.cy,
  };
}

/** RMS displacement (% of width) of a transform over a 5×3 grid of frame points. */
function shiftRms(T, aspect) {
  let s = 0, n = 0;
  for (let j = -1; j <= 1; j++) for (let i = -2; i <= 2; i++) {
    const x = i * 18, y = j * 18 * aspect;
    const dx = (T.a - 1) * x - T.b * y + T.cx, dy = T.b * x + (T.a - 1) * y + T.cy;
    s += dx * dx + dy * dy; n++;
  }
  return Math.sqrt(s / n);
}

/** Build a pixel-space warp `(x, y) -> [x2, y2]` on a half-size `hw × hh` frame. */
function makeWarp(T, hw, hh, aspect) {
  const sx = 100 / hw, sy = (100 * aspect) / hh, ix = hw / 100, iy = hh / (100 * aspect);
  return (x, y) => {
    const X = (x + 0.5) * sx - 50, Y = (y + 0.5) * sy - 50 * aspect;
    const Xp = T.a * X - T.b * Y + T.cx, Yp = T.b * X + T.a * Y + T.cy;
    return [(Xp + 50) * ix - 0.5, (Yp + 50 * aspect) * iy - 0.5];
  };
}

/** Solve a small linear system `A x = b` by Gaussian elimination with partial pivoting. */
function solveLin(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/** Fit a 2D quadratic `c0 + c1*x + c2*y + c3*x^2 + c4*x*y + c5*y^2` to `[{ x, y, z }]`. */
function fitQuad(pts) {
  if (pts.length < 10) return null;
  const A = Array.from({ length: 6 }, () => new Float64Array(6)), b = new Float64Array(6);
  for (const p of pts) {
    const f = [1, p.x, p.y, p.x * p.x, p.x * p.y, p.y * p.y];
    for (let i = 0; i < 6; i++) { b[i] += f[i] * p.z; for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j]; }
  }
  const coef = solveLin(A, b);
  if (!coef) return null;
  const evalAt = (x, y) => coef[0] + coef[1] * x + coef[2] * y + coef[3] * x * x + coef[4] * x * y + coef[5] * y * y;
  let mz = 0; for (const p of pts) mz += p.z; mz /= pts.length;
  let ssTot = 0, ssRes = 0, ssFit = 0;
  for (const p of pts) {
    const pr = evalAt(p.x, p.y);
    ssTot += (p.z - mz) ** 2; ssRes += (p.z - pr) ** 2; ssFit += (pr - mz) ** 2;
  }
  const r2 = ssTot > 1e-9 ? 1 - ssRes / ssTot : 0;
  const adjR2 = pts.length > 6 ? 1 - ((1 - r2) * (pts.length - 1)) / (pts.length - 6) : 0;
  return { coef, evalAt, amp: Math.sqrt(ssFit / pts.length), r2, adjR2, n: pts.length };
}

/**
 * Reconstruct a single frame-fixed 2D quadratic illumination field
 * `L(x, y) = c1*x + c2*y + c3*x^2 + c4*x*y + c5*y^2` directly from the
 * texture-cancelled tracked brightness changes `dz = log I2(T(p)) - log I1(p)`
 * across ALL gliding pairs simultaneously:
 *
 *   dz(p) = L(T(p)) - L(p) = sum_j c_j [phi_j(T(p)) - phi_j(p)]
 *
 * Each pair is mean-centred in both `dz` and `dphi`, so global exposure drift
 * or lamp flicker drops out cleanly. Because the plate's own blobs cancel out
 * pixel for pixel inside `dz`, even a plate with a large random dark hole that
 * biases the temporal mean still recovers the true fixed lamp with R² ~ 0.85+.
 * On a rocking plate `dphi` flips sign with the reversal, so one fixed `L`
 * explains both forward and backward strokes at once.
 */
function fitFixedLamp(pairObs) {
  const rows = [], rawRows = [];
  for (const obs of pairObs) {
    const n = obs.length;
    if (n < 12) continue;
    let md = 0;
    const mp = new Float64Array(5);
    for (const o of obs) {
      md += o.dz;
      for (let j = 0; j < 5; j++) mp[j] += o.dp[j];
    }
    md /= n;
    for (let j = 0; j < 5; j++) mp[j] /= n;
    for (const o of obs) {
      const dp = new Float64Array(5);
      for (let j = 0; j < 5; j++) dp[j] = o.dp[j] - mp[j];
      rows.push({ dz: o.dz - md, dp });
      rawRows.push(o);
    }
  }
  if (rows.length < 24) return null;
  const A = Array.from({ length: 5 }, () => new Float64Array(5)), b = new Float64Array(5);
  for (const r of rows) {
    for (let i = 0; i < 5; i++) {
      b[i] += r.dp[i] * r.dz;
      for (let j = 0; j < 5; j++) A[i][j] += r.dp[i] * r.dp[j];
    }
  }
  // Tiny ridge so a purely horizontal slide (where dy == 0 leaves y and y^2 unconstrained) stays well-conditioned.
  for (let i = 0; i < 5; i++) A[i][i] += 1e-6;
  const c = solveLin(A, b);
  if (!c) return null;
  let ssTot = 0, ssRes = 0, ssPred = 0;
  for (const r of rows) {
    let pred = 0;
    for (let i = 0; i < 5; i++) pred += c[i] * r.dp[i];
    ssTot += r.dz * r.dz;
    ssRes += (r.dz - pred) * (r.dz - pred);
    ssPred += pred * pred;
  }
  // Off-centre test: compare the uncentred 5-parameter fit against a centred
  // concave-down symmetric dome `s2*x^2 + s4*y^2` (s2 <= 0, s4 <= 0). Lens
  // vignetting and centred on-camera lamps satisfy `dz(-x,-y) = -dz(x,y)` and
  // are explained completely by `(s2, s4)` (`asymR2 ≈ 0`), whereas an off-centre
  // lamp shifts the mean brightness along the glide (`asymR2 ~ 0.14–0.49`).
  const Au = Array.from({ length: 5 }, () => new Float64Array(5)), bu = new Float64Array(5);
  for (const r of rawRows) {
    for (let i = 0; i < 5; i++) {
      bu[i] += r.dp[i] * r.dz;
      for (let j = 0; j < 5; j++) Au[i][j] += r.dp[i] * r.dp[j];
    }
  }
  for (let i = 0; i < 5; i++) Au[i][i] += 1e-4;
  const cu = solveLin(Au, bu);
  let a22 = 1e-4, a24 = 0, a44 = 1e-4, b2 = 0, b4 = 0;
  for (const r of rawRows) {
    a22 += r.dp[2] * r.dp[2]; a24 += r.dp[2] * r.dp[4]; a44 += r.dp[4] * r.dp[4];
    b2 += r.dp[2] * r.dz; b4 += r.dp[4] * r.dz;
  }
  const det = a22 * a44 - a24 * a24;
  let s2 = det > 1e-12 ? (a44 * b2 - a24 * b4) / det : 0;
  let s4 = det > 1e-12 ? (a22 * b4 - a24 * b2) / det : 0;
  if (s2 > 0 && s4 > 0) { s2 = 0; s4 = 0; }
  else if (s2 > 0) { s2 = 0; s4 = Math.min(0, b4 / a44); }
  else if (s4 > 0) { s4 = 0; s2 = Math.min(0, b2 / a22); }
  let uTot = 0, uFull = 0, uSym = 0;
  for (const r of rawRows) {
    let pf = 0;
    if (cu) for (let i = 0; i < 5; i++) pf += cu[i] * r.dp[i];
    const ps = s2 * r.dp[2] + s4 * r.dp[4];
    uTot += r.dz * r.dz;
    uFull += (r.dz - pf) * (r.dz - pf);
    uSym += (r.dz - ps) * (r.dz - ps);
  }
  const r2Full = uTot > 1e-9 ? Math.max(0, 1 - uFull / uTot) : 0;
  const r2Sym = uTot > 1e-9 ? Math.max(0, 1 - uSym / uTot) : 0;
  const asymR2 = Math.max(0, r2Full - r2Sym);

  // Spatial spread (RMS) of the reconstructed fixed lamp across the interior [-0.8, 0.8]².
  const vals = [];
  for (let y = -0.8; y <= 0.801; y += 0.2) for (let x = -0.8; x <= 0.801; x += 0.2) {
    vals.push(c[0] * x + c[1] * y + c[2] * x * x + c[3] * x * y + c[4] * y * y);
  }
  const mv = vals.reduce((a, b2) => a + b2) / vals.length;
  const amp = Math.sqrt(vals.reduce((s, v) => s + (v - mv) ** 2, 0) / vals.length);
  return {
    coef: c,
    amp,
    trackRms: Math.sqrt(ssPred / rows.length),
    r2: ssTot > 1e-9 ? Math.max(0, 1 - ssRes / ssTot) : 0,
    asymR2,
  };
}

/**
 * Cross-glide asymmetry of the tracked brightness slope, for the blind spot of
 * `asymR2` when a plate glides strictly along one axis (PLAN R-336). On a pure
 * horizontal glide `dy == 0`, the cross-glide terms `y` and `y^2` vanish from
 * `dz = log I2(T(p)) - log I1(p)`, so `asymR2` drops to `0` even when a fixed
 * lamp sits near the top or bottom edge.
 *
 * Projecting each block onto the dominant glide axis `u = (ux, uy)` and its
 * perpendicular `v = (-uy, ux)` in isotropic frame-centred coordinates
 * (fraction of width, origin at frame centre), the tracked change at fixed `v`
 * follows `dz ≈ du * (c1(v) + 2*c2(v)*u)`. Mean-centring `dz` and `du * u`
 * inside each `(pair, strip)` cancels per-pair exposure drift or flicker and
 * lets rocking strokes (`du` flipping sign) reinforce the same curvature
 * `2*c2(v) = ∂²L/∂u²`. Comparing the positive outer third (`v >= vCut`)
 * against the negative outer third (`v <= -vCut`) gives `|log(slopePos /
 * slopeNeg)|`: near `0` for a centred vignette or centred lamp (both are even
 * in `v`), and well above `0.12` for an off-centre lamp with an ambient floor
 * or `1/d²` falloff.
 *
 * Limitation: a pure multiplicative Gaussian lamp with `floor = 0` separates
 * into `f(u) * g(v)`, so `log L(u, v) = log f(u) + log g(v)` has identical
 * curvature `∂²L/∂u²` at every `v` and zero cross-glide slope asymmetry; only
 * lamps with an ambient floor or non-separable radial falloff (e.g. `1/d²`)
 * are caught here. Also, an off-centre camera-mounted lamp stays
 * indistinguishable from a fixed room lamp (R-335).
 */
function crossGlideAsym(pairObs, glideDir, minSide = 24) {
  const [ux, uy] = glideDir ?? [];
  if (ux == null || uy == null) return null;
  let vMaxAbs = 0;
  for (const obs of pairObs) {
    for (const o of obs) {
      const av = Math.abs(-o.mx * uy + o.my * ux);
      if (av > vMaxAbs) vMaxAbs = av;
    }
  }
  if (vMaxAbs < 1e-4) return null;
  const vCut = vMaxAbs / 3;
  let nPos = 0, sxxPos = 0, sxyPos = 0, syyPos = 0, pPos = 0;
  let nNeg = 0, sxxNeg = 0, sxyNeg = 0, syyNeg = 0, pNeg = 0;
  const addStrip = (strip, isPos) => {
    if (strip.length < 6) return;
    let mx = 0, mz = 0;
    for (const r of strip) { mx += r.x; mz += r.z; }
    mx /= strip.length; mz /= strip.length;
    let sxx = 0, sxy = 0, syy = 0;
    for (const r of strip) {
      const dx = r.x - mx, dz = r.z - mz;
      sxx += dx * dx; sxy += dx * dz; syy += dz * dz;
    }
    if (isPos) { nPos += strip.length; sxxPos += sxx; sxyPos += sxy; syyPos += syy; pPos++; }
    else { nNeg += strip.length; sxxNeg += sxx; sxyNeg += sxy; syyNeg += syy; pNeg++; }
  };
  for (const obs of pairObs) {
    const pos = [], neg = [];
    for (const o of obs) {
      const vm = -o.mx * uy + o.my * ux;
      if (vm >= vCut) {
        const um = o.mx * ux + o.my * uy, du = o.dx * ux + o.dy * uy;
        pos.push({ x: du * um, z: o.dz });
      } else if (vm <= -vCut) {
        const um = o.mx * ux + o.my * uy, du = o.dx * ux + o.dy * uy;
        neg.push({ x: du * um, z: o.dz });
      }
    }
    addStrip(pos, true);
    addStrip(neg, false);
  }
  if (nPos < minSide || nNeg < minSide || sxxPos <= 1e-8 || sxxNeg <= 1e-8) return null;
  const slopePos = sxyPos / sxxPos, slopeNeg = sxyNeg / sxxNeg;
  if (slopePos * slopeNeg <= 0) return null;
  const asym = Math.abs(Math.log(slopePos / slopeNeg));
  // Overlapping pairs share one plate's warp residual, so scale each side's
  // slope standard error by sqrt(pairCount) to get a clip-length-invariant
  // single-pair t-statistic for log(slopePos / slopeNeg). This separates real
  // cross-glide curvature shifts from warp-error noise on diagonal vignettes.
  const rssPos = Math.max(0, syyPos - slopePos * sxyPos);
  const rssNeg = Math.max(0, syyNeg - slopeNeg * sxyNeg);
  const varRelPos = (rssPos / Math.max(1, nPos - 2) / sxxPos) / (slopePos * slopePos) * pPos;
  const varRelNeg = (rssNeg / Math.max(1, nNeg - 2) / sxxNeg) / (slopeNeg * slopeNeg) * pNeg;
  const se = Math.sqrt(varRelPos + varRelNeg);
  const t = se > 0 ? asym / se : Infinity;
  return { asym, t };
}

/** Separable square dilation of a binary mask by radius `rad` pixels. */
function dilateMask(src, w, h, rad) {
  const N = w * h;
  let any = false;
  for (let p = 0; p < N; p++) if (src[p]) { any = true; break; }
  if (!any) return new Uint8Array(N);
  const tmp = new Uint8Array(N), out = new Uint8Array(N);
  for (let y = 0; y < h; y++) {
    const off = y * w;
    let last = -rad - 1;
    for (let x = 0; x < w; x++) { if (src[off + x]) last = x; if (x - last <= rad) tmp[off + x] = 1; }
    last = w + rad;
    for (let x = w - 1; x >= 0; x--) { if (src[off + x]) last = x; if (last - x <= rad) tmp[off + x] = 1; }
  }
  for (let x = 0; x < w; x++) {
    let last = -rad - 1;
    for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= rad) out[y * w + x] = 1; }
    last = h + rad;
    for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= rad) out[y * w + x] = 1; }
  }
  return out;
}

/**
 * Outer dark surround of a half-size luminance frame: pixels connected to the
 * frame's outer boundary inside a uniformly dark region (not dark gaps between
 * moving blobs). Seeded where a `(2r+1)²` box of 3×3-averaged luminance stays
 * under `darkMax`, flood-filled from the frame edges, then expanded up to `r+1`
 * pixels through dark pixels (`avg < darkMax`) so the boundary lands cleanly on
 * the dish or aperture edge itself.
 */
function darkSurround(d, w, h, darkMax, exclude = null) {
  const N = w * h;
  // Fast exit: a boundary-connected dark surround must have dark pixels on the outer edge.
  let edgeDark = 0;
  for (let x = 0; x < w; x++) {
    if (d[x] < darkMax + 6) edgeDark++;
    if (d[(h - 1) * w + x] < darkMax + 6) edgeDark++;
  }
  for (let y = 1; y < h - 1; y++) {
    if (d[y * w] < darkMax + 6) edgeDark++;
    if (d[y * w + w - 1] < darkMax + 6) edgeDark++;
  }
  if (edgeDark < 6) return { mask: new Uint8Array(N), share: 0 };
  const avg = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        s += d[yy * w + xx]; c++;
      }
    }
    avg[y * w + x] = s / c;
  }
  const r = Math.max(3, Math.round(w * 0.03));
  const hMax = new Float32Array(N), bMax = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const off = y * w;
    for (let x = 0; x < w; x++) {
      let m = 0;
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
      for (let xx = x0; xx <= x1; xx++) if (avg[off + xx] > m) m = avg[off + xx];
      hMax[off + x] = m;
    }
  }
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    let m = 0;
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let yy = y0; yy <= y1; yy++) if (hMax[yy * w + x] > m) m = hMax[yy * w + x];
    bMax[y * w + x] = m;
  }
  const core = new Uint8Array(N), stack = [];
  const seed = p => { if (!core[p] && bMax[p] < darkMax && !exclude?.[p]) { core[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { seed(y * w); seed(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p - x) / w;
    if (x > 0) seed(p - 1);
    if (x + 1 < w) seed(p + 1);
    if (y > 0) seed(p - w);
    if (y + 1 < h) seed(p + w);
  }
  const vis = new Uint8Array(N), dist = new Int8Array(N).fill(-1), bfs = [];
  for (let p = 0; p < N; p++) if (core[p]) { vis[p] = 1; dist[p] = 0; bfs.push(p); }
  for (let head = 0; head < bfs.length; head++) {
    const p = bfs[head], dd = dist[p];
    if (dd >= r + 1) continue;
    const x = p % w, y = (p - x) / w;
    const tryAdd = np => {
      if (!vis[np] && avg[np] < darkMax && !exclude?.[np]) { vis[np] = 1; dist[np] = dd + 1; bfs.push(np); }
    };
    if (x > 0) tryAdd(p - 1);
    if (x + 1 < w) tryAdd(p + 1);
    if (y > 0) tryAdd(p - w);
    if (y + 1 < h) tryAdd(p + w);
  }
  let count = 0;
  for (let p = 0; p < N; p++) if (vis[p]) count++;
  return { mask: vis, share: count / N };
}

/**
 * Static overlay guard: combines any full-res `mask` from `watchfootage.mjs`
 * with sharp static edges found directly over the gliding frames via the ratio
 * of the directional derivative ALONG the glide direction:
 *   `|∇ meanI · u_hat| / (mean(|∇ I_k · u_hat|) + 4)`.
 * Checking along the glide direction is critical: on a pure horizontal slide,
 * horizontal rows of blobs keep sharp vertical gradients in `meanI` while
 * blurring completely along x, whereas a burnt-in logo or semi-transparent
 * watermark stays sharp along the glide direction too. Pixels on the rim of
 * the temporal mean's outer dark surround are spared so a fixed dish border
 * is not masked.
 */
function buildOverlayMask(meanI, meanAlongGrad, meanDark, hw, hh, fullMask, W, H, dir, ov) {
  const N = hw * hh;
  const base = new Uint8Array(N);
  if (fullMask && W && H) {
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const p0 = 2 * y * W + 2 * x;
      if (fullMask[p0] || fullMask[p0 + 1] || fullMask[p0 + W] || fullMask[p0 + W + 1]) base[y * hw + x] = 1;
    }
  }
  const nearDark = dilateMask(meanDark.mask, hw, hh, 5);
  const raw = new Uint8Array(N);
  const [ux, uy] = dir;
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < hw - 1; x++) {
    const p = y * hw + x;
    if (nearDark[p]) continue;
    const gx = (meanI[p + 1] - meanI[p - 1]) * 0.5, gy = (meanI[p + hw] - meanI[p - hw]) * 0.5;
    const g = ux != null ? Math.abs(gx * ux + gy * uy) : Math.hypot(gx, gy);
    if (g >= ov.gradMin && g / (meanAlongGrad[p] + 4) >= ov.staticRatio) raw[p] = 1;
  }
  const grown = dilateMask(raw, hw, hh, 4);
  let grownCount = 0;
  for (let p = 0; p < N; p++) if (grown[p]) grownCount++;
  const out = dilateMask(base, hw, hh, 2);
  if (grownCount / N <= ov.maxShare) {
    for (let p = 0; p < N; p++) if (grown[p]) out[p] = 1;
  }
  let total = 0;
  for (let p = 0; p < N; p++) if (out[p]) total++;
  return { mask: out, share: total / N };
}

/**
 * Coarse 8×5 macro-patch illumination envelope on one frame over LIT pixels
 * (`v >= litMin`, outside overlays and dark borders). Computing the envelope
 * over lit pixels only keeps near-black ground between sparse blobs from
 * mimicking a lamp's shading. When the coarse RGB grid (`grid`, from
 * `movementFrame`) is available, also measures `chromaErr` — the largest
 * pairwise RMS difference between the zero-mean log-R, log-G and log-B smooth
 * domes divided by their mean spread — which stays small for a neutral lamp
 * (`~0.02–0.35`) and grows large (`> 1`) for both two-colour dye gradients and
 * single-colour Beer–Lambert dye absorption.
 */
function macroEnvelope(frame, exclude, grid, litMin) {
  const { w: hw, h: hh, d } = frame;
  const gx = 8, gy = 5;
  const hist = new Uint32Array(256);
  const mPts = [], p90Pts = [], stdPts = [];
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const x0 = Math.floor((i * hw) / gx), x1 = Math.floor(((i + 1) * hw) / gx);
    const y0 = Math.floor((j * hh) / gy), y1 = Math.floor(((j + 1) * hh) / gy);
    hist.fill(0);
    let s = 0, s2 = 0, cnt = 0, tot = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = y * hw + x;
      if (exclude[p]) continue;
      tot++;
      const v = d[p];
      if (v < litMin) continue;
      hist[v]++; s += v; s2 += v * v; cnt++;
    }
    if (tot < (x1 - x0) * (y1 - y0) * 0.5) continue;
    if (cnt < Math.max(12, tot * 0.12)) continue;
    const mu = s / cnt, sd = Math.sqrt(Math.max(0, s2 / cnt - mu * mu));
    const want = Math.floor(0.9 * (cnt - 1));
    let acc = 0, p90 = 255;
    for (let v = litMin; v < 256; v++) { acc += hist[v]; if (acc > want) { p90 = v; break; } }
    const cx = ((i + 0.5) / gx) * 2 - 1, cy = ((j + 0.5) / gy) * 2 - 1;
    mPts.push({ x: cx, y: cy, z: Math.log(mu) });
    p90Pts.push({ x: cx, y: cy, z: Math.log(p90) });
    if (sd >= 3) stdPts.push({ x: cx, y: cy, z: Math.log(sd) });
  }
  const qM = fitQuad(mPts), qP90 = fitQuad(p90Pts), qStd = fitQuad(stdPts);
  const corrQ = (qa, qb) => {
    if (!qa || !qb) return null;
    const va = [], vb = [];
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      const cx = ((i + 0.5) / gx) * 2 - 1, cy = ((j + 0.5) / gy) * 2 - 1;
      va.push(qa.evalAt(cx, cy)); vb.push(qb.evalAt(cx, cy));
    }
    const ma = va.reduce((a, b) => a + b) / va.length, mb = vb.reduce((a, b) => a + b) / vb.length;
    let sab = 0, saa = 0, sbb = 0;
    for (let k = 0; k < va.length; k++) {
      sab += (va[k] - ma) * (vb[k] - mb); saa += (va[k] - ma) ** 2; sbb += (vb[k] - mb) ** 2;
    }
    return saa > 1e-9 && sbb > 1e-9 ? sab / Math.sqrt(saa * sbb) : 0;
  };
  let chromaErr = null;
  if (grid?.d && grid.cols && grid.rows) {
    const { cols, rows, d: gd } = grid;
    const rPts = [], gPts = [], bPts = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const idx = (y * cols + x) * 4, r = gd[idx], g = gd[idx + 1], b = gd[idx + 2];
      if (!Number.isFinite(r)) continue;
      if (0.2126 * r + 0.7152 * g + 0.0722 * b < 0.06) continue;
      const cx = ((x + 0.5) / cols) * 2 - 1, cy = ((y + 0.5) / rows) * 2 - 1;
      rPts.push({ x: cx, y: cy, z: Math.log(Math.max(0.02, r)) });
      gPts.push({ x: cx, y: cy, z: Math.log(Math.max(0.02, g)) });
      bPts.push({ x: cx, y: cy, z: Math.log(Math.max(0.02, b)) });
    }
    const qR = fitQuad(rPts), qG = fitQuad(gPts), qB = fitQuad(bPts);
    if (qR && qG && qB) {
      const vr = [], vg = [], vb = [];
      for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
        const cx = ((i + 0.5) / gx) * 2 - 1, cy = ((j + 0.5) / gy) * 2 - 1;
        vr.push(qR.evalAt(cx, cy)); vg.push(qG.evalAt(cx, cy)); vb.push(qB.evalAt(cx, cy));
      }
      const zm = a => { const m = a.reduce((x, y) => x + y) / a.length; return a.map(v => v - m); };
      const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
      const diff = (a, b) => rms(a.map((v, i) => v - b[i]));
      const r0 = zm(vr), g0 = zm(vg), b0 = zm(vb);
      const avgAmp = (rms(r0) + rms(g0) + rms(b0)) / 3;
      if (avgAmp >= 0.03) chromaErr = Math.max(diff(r0, g0), diff(g0, b0), diff(r0, b0)) / avgAmp;
    }
  }
  return {
    patches: mPts.length,
    mR2: qM?.adjR2 ?? null,
    p90Amp: qP90?.amp ?? null, p90R2: qP90?.adjR2 ?? null,
    corrMS: corrQ(qM, qStd), chromaErr,
  };
}

/**
 * Select up to `MAX_PAIRS` gliding pairs `(k1, k2, T, shift)` inside shots,
 * chaining contiguous gliding steps on slow glides so each pair carries enough
 * displacement to separate a fixed feature from one travelling with the picture.
 */
function pickGlidePairs(gliding, { frames, rate, aspect, shot, skip, w }) {
  const byK = new Map(gliding.map(f => [f.k, f]));
  const cands = [];
  for (const f of gliding) {
    const k1 = f.k, dt1 = f.dt ?? 1, L1 = Math.max(1, Math.round(dt1 * rate));
    if (k1 + L1 >= frames.length || skip[k1] || skip[k1 + L1] || shot[k1] !== shot[k1 + L1]) continue;
    let k2 = k1 + L1, T = fitToTransform(f.fit, dt1), disp = shiftRms(T, aspect);
    let last = f, span = dt1;
    // Chain up to `spanSec` seconds when a single step is small, stopping before a reversal or shot break.
    while (disp < w.targetShift && span + 0.5 <= w.spanSec) {
      const nxt = byK.get(k2);
      if (!nxt || !nxt.fit) break;
      const dtN = nxt.dt ?? 1, LN = Math.max(1, Math.round(dtN * rate));
      if (k2 + LN >= frames.length || skip[k2 + LN] || shot[k2 + LN] !== shot[k1]) break;
      const dotT = last.fit.tx * nxt.fit.tx + last.fit.ty * nxt.fit.ty;
      const sameR = Math.abs(last.fit.r) >= 0.05 && Math.sign(last.fit.r) === Math.sign(nxt.fit.r);
      if (dotT <= 0 && !sameR) break;
      const T2 = composeT(T, fitToTransform(nxt.fit, dtN));
      const d2 = shiftRms(T2, aspect);
      if (d2 <= disp) break;
      T = T2; disp = d2; k2 += LN; span += dtN; last = nxt;
    }
    if (disp >= w.minShift) cands.push({ k1, k2, T, shift: disp, span });
  }
  if (cands.length <= MAX_PAIRS) return cands;
  const out = [];
  for (let i = 0; i < MAX_PAIRS; i++) out.push(cands[Math.floor((i * cands.length) / MAX_PAIRS)]);
  return out;
}

/** Normalised median neighbour test (matching watchmovement.mjs) for filtering outlier quick-field vectors. */
function filterQuick(vs, step, dt) {
  if (!vs.length) return vs;
  const o = vs[0], ij = v => [Math.round((v.x - o.x) / step), Math.round((v.y - o.y) / step)], key = (i, j) => i * 4096 + j;
  const at = new Map(vs.map(v => [key(...ij(v)), v]));
  return vs.filter(v => {
    const [i, j] = ij(v), near = [];
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) if (p || q) { const u = at.get(key(i + p, j + q)); if (u) near.push(u); }
    if (near.length < 3) return false;
    const mu = med(near.map(u => u.u)), mw = med(near.map(u => u.w)), r = med(near.map(u => Math.hypot(u.u - mu, u.w - mw)));
    if (r > Math.max(step / 2 / dt, Math.hypot(mu, mw) / 2)) return false;
    return Math.hypot(v.u - mu, v.w - mw) <= 2 * (r + 0.12 / dt);
  });
}

/**
 * Inertial slosh after a push stops: watch for non-rigid liquid flow carrying
 * on in the just-ended push's direction once the rigid glide has truly ended.
 */
function readSlosh(fields, quick, { rate, W, H, shot, skip, w }) {
  const hw = W >> 1, step = 800 / hw, aspect = H / W;
  // Prefer `quick` (0.25 s fields) when dense enough around stops: a 1 s field smears a brief slosh.
  let seq = fields;
  if (quick?.length >= 6) {
    seq = quick.filter(q => !skip[q.k]).map(q => {
      const kept = filterQuick(q.vs, step, q.dt);
      const c = kept.map(v => ({ ...v, x: v.x - 50, y: v.y - 50 * aspect }));
      const fit = similarityFit(c);
      let glide = 0, rigid = null;
      if (fit && c.length) {
        const at = v => [fit.tx + fit.s * v.x - fit.r * v.y, fit.ty + fit.r * v.x + fit.s * v.y];
        glide = Math.sqrt(c.reduce((s, v) => { const [a, b] = at(v); return s + a * a + b * b; }, 0) / c.length);
        const tol = Math.max(0.35 / q.dt, 0.2 * glide);
        rigid = c.filter(v => { const [a, b] = at(v); return Math.hypot(v.u - a, v.w - b) <= tol; }).length / c.length;
      }
      const isCam = glide >= 1 && rigid >= 0.6;
      const own = c.map(v => {
        const a = isCam ? fit.tx + fit.s * v.x - fit.r * v.y : 0;
        const b = isCam ? fit.ty + fit.r * v.x + fit.s * v.y : 0;
        return { x: v.x, y: v.y, u: v.u - a, w: v.w - b };
      });
      return { k: q.k, t: q.k / rate, dt: q.dt, glide: isCam ? glide : 0, rigid, fit: isCam ? fit : null, own };
    });
  }
  if (seq.length < 4) return { stops: 0, sloshes: 0, surge: null, align: null, vote: null };
  const stops = [];
  for (let i = 0; i < seq.length - 1; i++) {
    const f = seq[i];
    if (!(f.glide >= w.slosh.pushMin && f.fit)) continue;
    const tMag = Math.hypot(f.fit.tx, f.fit.ty);
    if (tMag < 0.7 * f.glide) continue; // translational push, not pure roll/zoom
    // Require a real push (at least one preceding gliding field in much the same direction).
    const ux = f.fit.tx / tMag, uy = f.fit.ty / tMag;
    const prev = i > 0 ? seq[i - 1] : null;
    if (!prev || shot[prev.k] !== shot[f.k] || !(prev.glide >= w.slosh.pushMin * 0.6 && prev.fit) || prev.fit.tx * ux + prev.fit.ty * uy <= 0) continue;
    // Is this the end of a gliding run (next field in same shot stops)?
    const nxt = seq[i + 1];
    if (shot[nxt.k] !== shot[f.k] || nxt.glide >= w.slosh.pushMin * 0.5) continue;
    // Baseline own forward flow during the push (up to 3 fields ending at i).
    const baseF = [];
    for (let b = Math.max(0, i - 2); b <= i; b++) {
      if (shot[seq[b].k] !== shot[f.k] || !seq[b].own?.length) continue;
      baseF.push(seq[b].own.reduce((s, v) => s + v.u * ux + v.w * uy, 0) / seq[b].own.length);
    }
    const base = Math.max(0, med(baseF) ?? 0);
    // Only inspect fields starting strictly after the push's window ended, and require the stop
    // to hold for at least 0.5 s (a single-frame dropout inside a continuous glide is not a stop).
    // Also require the forward speed to have truly dropped below 65% of the push speed (ruling out
    // a camera still cruising at full speed whose rigidity dipped just under 0.60), that at least
    // `minShare` of blocks carry on in the push's direction (bulk liquid, not one small object),
    // and that the surge decays rather than holding steady after its peak.
    const tEnd = f.t + (f.dt ?? 1);
    let bestSurge = -Infinity, bestAlign = 0, bestShare = 0, bestT = -1, lastFwd = null, stoppedSpan = 0, slowed = false;
    for (let j = i + 1; j < seq.length; j++) {
      const g = seq[j];
      if (shot[g.k] !== shot[f.k] || g.t > tEnd + w.slosh.winSec) break;
      if (g.t < tEnd - 1e-6) continue;
      if (g.glide >= w.slosh.pushMin) break; // another push started
      stoppedSpan = Math.max(stoppedSpan, g.t + (g.dt ?? 1) - tEnd);
      if (!g.own?.length) continue;
      let fwd = 0, mag = 0, movingFwd = 0;
      for (const v of g.own) {
        const vf = v.u * ux + v.w * uy;
        fwd += vf; mag += Math.hypot(v.u, v.w);
        if (vf >= w.slosh.minSpeed) movingFwd++;
      }
      fwd /= g.own.length; mag /= g.own.length;
      if (fwd > 0.65 * tMag) continue; // still moving near full push speed: not a stop, a noisy glide frame
      slowed = true;
      lastFwd = fwd;
      if (g.rigid != null && g.rigid >= w.slosh.maxRigid) continue; // rigid deceleration = camera easing
      const share = movingFwd / g.own.length;
      const surge = fwd - base, align = mag > 0.1 ? fwd / mag : 0;
      if (surge > bestSurge) { bestSurge = surge; bestAlign = align; bestShare = share; bestT = g.t; }
    }
    if (stoppedSpan >= 0.5 && slowed) {
      const decayed = lastFwd == null || bestT < 0 || lastFwd <= 0.8 * (bestSurge + base);
      const ok = bestSurge >= w.slosh.minSpeed && bestAlign >= w.slosh.minAlign && bestShare >= w.slosh.minShare && decayed;
      stops.push({ surge: bestSurge > -Infinity ? bestSurge : 0, align: bestAlign, ok });
    }
  }
  const sloshes = stops.filter(s => s.ok);
  const vote = sloshes.length > 0 && sloshes.length >= stops.length / 2 ? 'plate' : null;
  return {
    stops: stops.length, sloshes: sloshes.length,
    surge: r2(med(stops.map(s => s.surge))), align: r2(med(stops.map(s => s.align))), vote,
  };
}

/**
 * Character of the rigid path: reversals and stops. Weak alone (a handheld
 * camera stops, starts and reverses too), so it never votes.
 */
function readPath(fields, { shot, w }) {
  let reversals = 0, stops = 0;
  let lastDir = null, lastRSign = 0, wasGliding = false, lastShot = -1;
  const speeds = [];
  for (const f of fields) {
    const sh = shot[f.k] ?? 0;
    if (sh !== lastShot) { lastDir = null; lastRSign = 0; wasGliding = false; lastShot = sh; }
    const isG = f.glide > 0 && f.fit;
    if (wasGliding && !isG) stops++;
    wasGliding = !!isG;
    if (!isG) continue;
    speeds.push(f.glide);
    const tMag = Math.hypot(f.fit.tx, f.fit.ty);
    if (tMag >= 1.5) {
      const ux = f.fit.tx / tMag, uy = f.fit.ty / tMag;
      if (lastDir && ux * lastDir[0] + uy * lastDir[1] < w.path.revDot) reversals++;
      lastDir = [ux, uy];
    } else if (Math.abs(f.fit.r) >= 0.05) {
      const sg = Math.sign(f.fit.r);
      if (lastRSign && sg !== lastRSign) reversals++;
      lastRSign = sg;
    }
  }
  const meanSp = speeds.length ? speeds.reduce((a, b) => a + b) / speeds.length : 0;
  const sdSp = speeds.length > 1 ? Math.sqrt(speeds.reduce((s, x) => s + (x - meanSp) ** 2, 0) / speeds.length) : 0;
  const speedCv = meanSp > 1e-6 ? sdSp / meanSp : null;
  const kind = reversals >= 1 || (stops >= 2 && (speedCv ?? 0) >= 0.4) ? 'hand-like' : 'steady';
  return { kind, reversals, stops, speedCv: r2(speedCv) };
}

/**
 * Over the spans where the picture glides or turns rigidly, judge whether the
 * plate moved under a fixed view (`'plate'`) or the footage cannot prove who
 * moved (`'cannot tell'`). Never answers `'camera'`. Returns `null` when there
 * are no gliding fields.
 */
export function handRead({ fields = [], quick = [], frames = null, grids = [], mask = null, rate = 10, W = 320, H = 180, cut = [], skip = [], what = 'the liquid' } = {}, w = handWeights()) {
  const gliding = fields.filter(f => f.glide > 0 && f.fit);
  if (!gliding.length) return null;

  const maxK = Math.max(frames?.length ?? 0, grids?.length ?? 0, (fields.at(-1)?.k ?? 0) + Math.ceil(rate) + 2);
  const shot = new Int32Array(maxK + 1);
  for (let k = 1; k <= maxK; k++) shot[k] = shot[k - 1] + (cut[k] ? 1 : 0);

  const path = readPath(fields, { shot, w });
  // Liquid slosh applies only to liquid footage: on general footage a subject walking on after a pan stops is not slosh.
  const slosh = what === 'the liquid' ? readSlosh(fields, quick, { rate, W, H, shot, skip, w }) : { stops: 0, sloshes: 0, surge: null, align: null, vote: null };

  // Normalise sample frames to half-size luminance. Without frames (e.g. fields-only call),
  // only slosh can still speak; otherwise admit we cannot tell.
  const lums = frames?.length ? frames.map(f => asLum(f, W, H)) : null;
  const firstLum = lums?.find(Boolean);
  if (!firstLum || firstLum.w < 40 || firstLum.h < 24) {
    const answer = slosh.vote ?? 'cannot tell';
    const words = slosh.vote === 'plate'
      ? `liquid sloshed on after stopping (${slosh.surge.toFixed(1)}%/s, align ${slosh.align.toFixed(2)})`
      : 'no sample frames to check fixed light or borders';
    return { answer, words, pairs: 0, light: null, border: null, slosh, path };
  }

  const hw = firstLum.w, hh = firstLum.h, N = hw * hh, aspect = H / W;
  const pairs = pickGlidePairs(gliding, { frames: lums, rate, aspect, shot, skip, w });

  // Dominant glide axis (ignoring sign, so rocking back and forth shares one axis) for directional overlay guard.
  let axx = 0, ayy = 0, axy = 0;
  for (const f of gliding) {
    const tMag = Math.hypot(f.fit.tx, f.fit.ty);
    if (tMag >= 1) { axx += f.fit.tx * f.fit.tx; ayy += f.fit.ty * f.fit.ty; axy += f.fit.tx * f.fit.ty; }
  }
  let glideDir = [null, null];
  if (axx + ayy > 1) {
    const ang = 0.5 * Math.atan2(2 * axy, axx - ayy);
    glideDir = [Math.cos(ang), Math.sin(ang)];
  }

  // Temporal mean and mean directional gradient over evenly spaced gliding frames (for overlay guard + dark surround).
  const gStep = Math.max(1, Math.floor(gliding.length / MAX_MEAN_FRAMES));
  const meanI = new Float32Array(N), meanAlongGrad = new Float32Array(N);
  let mCnt = 0;
  for (let i = 0; i < gliding.length && mCnt < MAX_MEAN_FRAMES; i += gStep) {
    const fr = lums[gliding[i].k];
    if (!fr) continue;
    const d = fr.d;
    for (let p = 0; p < N; p++) meanI[p] += d[p];
    for (let y = 1; y < hh - 1; y++) for (let x = 1; x < hw - 1; x++) {
      const p = y * hw + x;
      const gx = (d[p + 1] - d[p - 1]) * 0.5, gy = (d[p + hw] - d[p - hw]) * 0.5;
      meanAlongGrad[p] += glideDir[0] != null ? Math.abs(gx * glideDir[0] + gy * glideDir[1]) : Math.hypot(gx, gy);
    }
    mCnt++;
  }
  if (mCnt > 0) for (let p = 0; p < N; p++) { meanI[p] /= mCnt; meanAlongGrad[p] /= mCnt; }

  const meanDark = darkSurround(meanI, hw, hh, w.border.darkMax);
  const ov = buildOverlayMask(meanI, meanAlongGrad, meanDark, hw, hh, mask, W, H, glideDir, w.overlay);

  // Per-frame macro-patch illumination envelopes (up to MAX_ENV_FRAMES gliding frames) for detecting a lit plate.
  const darkCache = new Map();
  const getDark = k => {
    let hit = darkCache.get(k);
    if (!hit) { hit = darkSurround(lums[k].d, hw, hh, w.border.darkMax, ov.mask); darkCache.set(k, hit); }
    return hit;
  };
  const envStep = Math.max(1, Math.floor(gliding.length / MAX_ENV_FRAMES));
  const envs = [];
  for (let i = 0; i < gliding.length && envs.length < MAX_ENV_FRAMES; i += envStep) {
    const k = gliding[i].k;
    if (!lums[k]) continue;
    const dk = getDark(k);
    // Generous 5-pixel margin around any dark surround so a soft dish rim never leaks into interior shading.
    const excl = dilateMask(dk.mask, hw, hh, 5);
    for (let p = 0; p < N; p++) if (ov.mask[p]) excl[p] = 1;
    envs.push(macroEnvelope(lums[k], excl, grids?.[k] ?? null, w.light.litMin));
  }

  // Evaluate each selected gliding pair for:
  // (1a) texture-cancelled tracked brightness change for global fixed-lamp reconstruction,
  // (1b) common-overlap smooth quadratic stay-put vs travel-with residual,
  // (2) dark-surround border stay-put vs travel-with residual.
  const pairObs = [];
  const qStayList = [], qMoveList = [];
  const bSweptList = [], bActiveList = [], bOccList = [], bStayDarkList = [];
  const checkFixedBorder = meanDark.share >= w.border.minShare && meanDark.share <= w.border.maxShare;
  const nearMeanDark = dilateMask(meanDark.mask, hw, hh, 2);

  for (const pr of pairs) {
    const I1 = lums[pr.k1], I2 = lums[pr.k2];
    if (!I1 || !I2) continue;
    const warp = makeWarp(pr.T, hw, hh, aspect);

    // 1a. Tracked brightness change along the exact rigid warp (8×8 half-size blocks cancel blobs pixel-for-pixel).
    const obs = [];
    const nbx = Math.floor(hw / 8), nby = Math.floor(hh / 8);
    for (let by = 1; by < nby - 1; by++) for (let bx = 1; bx < nbx - 1; bx++) {
      let s1 = 0, s2 = 0, cnt = 0;
      for (let dy = 0; dy < 8; dy++) for (let dx = 0; dx < 8; dx++) {
        const x = bx * 8 + dx, y = by * 8 + dy, p = y * hw + x;
        if (ov.mask[p] || nearMeanDark[p]) continue;
        const [x2, y2] = warp(x, y);
        const ix2 = Math.round(x2), iy2 = Math.round(y2);
        if (ix2 < 1 || ix2 >= hw - 1 || iy2 < 1 || iy2 >= hh - 1) continue;
        if (ov.mask[iy2 * hw + ix2] || nearMeanDark[iy2 * hw + ix2]) continue;
        const v1 = I1.d[p], v2 = sampLum(I2, x2, y2);
        if (v1 < 12 || !(v2 >= 12)) continue;
        s1 += v1; s2 += v2; cnt++;
      }
      if (cnt < 20) continue;
      const cx = bx * 8 + 4, cy = by * 8 + 4;
      const [cx2, cy2] = warp(cx, cy);
      const x1 = (cx / hw) * 2 - 1, y1 = (cy / hh) * 2 - 1;
      const x2 = (cx2 / hw) * 2 - 1, y2 = (cy2 / hh) * 2 - 1;
      obs.push({
        dz: Math.log(s2 / cnt) - Math.log(s1 / cnt),
        dp: [x2 - x1, y2 - y1, x2 * x2 - x1 * x1, x2 * y2 - x1 * y1, y2 * y2 - y1 * y1],
        mx: 0.5 * (cx + cx2) / hw - 0.5,
        my: (0.5 * (cy + cy2) / hh - 0.5) * aspect,
        dx: (cx2 - cx) / hw,
        dy: ((cy2 - cy) / hh) * aspect,
      });
    }
    if (obs.length >= 12) pairObs.push(obs);

    // 1b. Common-overlap smooth quadratic: compare I1(p) against I2(p) [stay] and I2(T(p)) [move] on identical pixels.
    const gx = 10, gy = 6, p1 = [], p2s = [], p2m = [];
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      const x0 = Math.floor((i * hw) / gx), x1 = Math.floor(((i + 1) * hw) / gx);
      const y0 = Math.floor((j * hh) / gy), y1 = Math.floor(((j + 1) * hh) / gy);
      let s1 = 0, s2s = 0, s2m = 0, cnt = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = y * hw + x;
        if (ov.mask[p] || nearMeanDark[p]) continue;
        const [x2, y2] = warp(x, y);
        const ix2 = Math.round(x2), iy2 = Math.round(y2);
        if (ix2 < 0 || ix2 >= hw || iy2 < 0 || iy2 >= hh) continue;
        if (ov.mask[iy2 * hw + ix2] || nearMeanDark[iy2 * hw + ix2]) continue;
        const v2m = sampLum(I2, x2, y2);
        if (!Number.isFinite(v2m)) continue;
        s1 += I1.d[p]; s2s += I2.d[p]; s2m += v2m; cnt++;
      }
      if (cnt < 20) continue;
      const m1 = s1 / cnt, m2s = s2s / cnt, m2m = s2m / cnt;
      if (m1 < 6 || m2s < 6 || m2m < 6) continue;
      const cx = ((i + 0.5) / gx) * 2 - 1, cy = ((j + 0.5) / gy) * 2 - 1;
      p1.push({ x: cx, y: cy, z: Math.log(m1) });
      p2s.push({ x: cx, y: cy, z: Math.log(m2s) });
      p2m.push({ x: cx, y: cy, z: Math.log(m2m) });
    }
    const Q1 = fitQuad(p1), Q2s = fitQuad(p2s), Q2m = fitQuad(p2m);
    if (Q1 && Q2s && Q2m) {
      const eS = [], eM = [];
      for (const pt of p1) {
        const v1 = Q1.evalAt(pt.x, pt.y);
        eS.push(Q2s.evalAt(pt.x, pt.y) - v1);
        eM.push(Q2m.evalAt(pt.x, pt.y) - v1);
      }
      const rmsC = arr => {
        const mu = arr.reduce((a, b) => a + b) / arr.length;
        return Math.sqrt(arr.reduce((s, v) => s + (v - mu) ** 2, 0) / arr.length);
      };
      qStayList.push(rmsC(eS)); qMoveList.push(rmsC(eM));
    }

    // 2. Fixed dark-surround occlusion/disocclusion test (`plate` only).
    // Uses `meanDark` so moving dark gaps between blobs never pollute the rim:
    // lit pixels crossing `meanDark`'s boundary under the rigid glide are clipped
    // to `< darkMax` on the dark-surround side when the border is fixed to the frame.
    if (checkFixedBorder) {
      const M = meanDark.mask, dMax = w.border.darkMax, lMin = w.border.litMin;
      let swept = 0, active = 0, occ = 0, bn = 0, inDark = 0, darkBoth = 0;
      for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
        const p = y * hw + x;
        if (ov.mask[p]) continue;
        if (M[p]) { inDark++; if (I1.d[p] < dMax && I2.d[p] < dMax) darkBoth++; }
        const [x2f, y2f] = warp(x, y);
        const x2 = Math.round(x2f), y2 = Math.round(y2f);
        if (x2 < 0 || x2 >= hw || y2 < 0 || y2 >= hh) continue;
        const p2 = y2 * hw + x2;
        if (ov.mask[p2]) continue;
        bn++;
        if (M[p] === M[p2]) continue;
        swept++;
        if (!M[p] && M[p2]) {
          if (I1.d[p] >= lMin) { active++; if (I2.d[p2] < dMax) occ++; }
        } else {
          if (I2.d[p2] >= lMin) { active++; if (I1.d[p] < dMax) occ++; }
        }
      }
      if (bn > 0) {
        bSweptList.push(swept / bn);
        bActiveList.push(active / bn);
        if (active > 0) bOccList.push(occ / active);
        if (inDark > 0) bStayDarkList.push(darkBoth / inDark);
      }
    }
  }

  // Summarise Cue 1 (slow light field)
  const L = w.light;
  const fixedFit = fitFixedLamp(pairObs);
  const fixedAmp = fixedFit?.amp ?? null, fixedR2 = fixedFit?.r2 ?? null, trackRms = fixedFit?.trackRms ?? null;
  const asymR2 = fixedFit?.asymR2 ?? null;
  const stayRms = med(qStayList), moveRms = med(qMoveList);
  const lightScore = stayRms != null && moveRms != null ? (moveRms - stayRms) / (moveRms + stayRms + 1e-6) : null;
  const patches = med(envs.map(e => e.patches));
  const mR2 = med(envs.map(e => e.mR2));
  const p90Amp = med(envs.map(e => e.p90Amp)), p90R2 = med(envs.map(e => e.p90R2));
  const corrMS = med(envs.map(e => e.corrMS)), chromaErr = med(envs.map(e => e.chromaErr));

  const hasFixed = fixedFit != null && fixedAmp >= L.fixedAmp
    && trackRms >= L.fixedTrackRms
    && fixedR2 >= L.fixedR2;
  const crossFit = hasFixed && asymR2 < L.fixedAsymR2 ? crossGlideAsym(pairObs, glideDir) : null;
  const crossAsym = crossFit?.asym ?? null;
  const crossT = crossFit?.t ?? null;
  const crossOffCentre = crossAsym != null && crossAsym >= L.fixedCrossAsym && crossT >= L.fixedCrossT;
  const fixedLamp = hasFixed && (asymR2 >= L.fixedAsymR2 || crossOffCentre);
  const centredDome = hasFixed && !fixedLamp;

  const chromaOk = chromaErr == null || chromaErr <= L.chromaMax;
  const coverOk = patches != null && patches >= L.minPatches;
  const hasLamp = coverOk && chromaOk
    && p90Amp != null && p90Amp >= L.lampAmp
    && p90R2 != null && p90R2 >= L.lampR2 && mR2 != null && mR2 >= L.meanR2
    && corrMS != null && corrMS >= L.lampCorrMS;

  const travels = !hasFixed && hasLamp
    && stayRms != null && stayRms >= L.minStay
    && lightScore != null && lightScore <= -L.moveScore
    && (trackRms == null || trackRms < L.fixedTrackRms)
    && (fixedR2 == null || fixedR2 < L.maxFixedR2);

  const light = {
    vote: fixedLamp ? 'plate' : null,
    travels,
    centredDome,
    fixedAmp: r3(fixedAmp), fixedR2: r2(fixedR2), asymR2: r2(asymR2), crossAsym: r3(crossAsym), crossT: r2(crossT), trackRms: r3(trackRms),
    stayRms: r3(stayRms), moveRms: r3(moveRms), score: r2(lightScore),
    lampAmp: r3(p90Amp), lampR2: r2(p90R2), meanR2: r2(mR2), corrMS: r2(corrMS), chromaErr: r2(chromaErr),
  };

  // Summarise Cue 2 (fixed border / dish edge / lit disc — `plate` only).
  const B = w.border;
  const bPred = med(bSweptList), bActive = med(bActiveList), bOcc = med(bOccList), bStayDark = med(bStayDarkList);
  const borderFixed = checkFixedBorder
    && bPred != null && bPred >= B.minPred
    && bActive != null && bActive >= B.minActive
    && bOcc != null && bOcc >= B.occMin
    && bStayDark != null && bStayDark >= 0.85;
  const border = {
    vote: borderFixed ? 'plate' : null,
    darkShare: r3(meanDark.share), swept: r3(bPred), active: r3(bActive), occluded: r2(bOcc), stayDark: r2(bStayDark),
  };

  // Combine evidence (`plate` or `cannot tell`, never `camera`).
  // A travelling smooth brightness dome (`light.travels`) is NOT a vote and
  // does not contradict direct positive evidence of a fixed border or post-stop
  // slosh: a plate with its own broad dye shading carries that shading along
  // with it while sliding inside a fixed aperture or sloshing after a stop.
  const plateReasons = [];
  if (light.vote === 'plate') {
    plateReasons.push(crossOffCentre
      ? `fixed off-centre light shifted tracked brightness unevenly across the glide (R² = ${light.fixedR2.toFixed(2)}, cross-glide asymmetry ${light.crossAsym.toFixed(2)}, change ${light.trackRms.toFixed(3)})`
      : `fixed off-centre light shifted tracked brightness (R² = ${light.fixedR2.toFixed(2)}, off-centre ${light.asymR2.toFixed(2)}, change ${light.trackRms.toFixed(3)})`);
  }
  if (border.vote === 'plate') plateReasons.push(`dark border held still while the picture slid inside it (${Math.round(100 * border.occluded)}% of crossings clipped)`);
  if (slosh.vote === 'plate') plateReasons.push(`liquid sloshed on after stopping (${slosh.surge.toFixed(1)}%/s, align ${slosh.align.toFixed(2)})`);

  let answer = 'cannot tell', words = '';
  if (plateReasons.length) {
    answer = 'plate';
    words = plateReasons.join('; ');
    if (path.kind === 'hand-like') words += `; path ${path.reversals ? `reverses ${path.reversals}×` : `stops ${path.stops}×`}`;
  } else {
    answer = 'cannot tell';
    const why = [];
    if (centredDome) why.push(`fixed brightness dome is centred and symmetric (off-centre R² = ${light.asymR2.toFixed(2)}), so lens vignetting or an on-camera lamp, not an off-centre lamp`);
    else if (travels) why.push(`the light travels with the picture (score ${light.score.toFixed(2)}, spread ${light.lampAmp.toFixed(2)}), so a camera, or a plate with its own shading`);
    else if (!hasLamp) why.push('flat or weak light');
    else why.push('light neither stayed put nor travelled cleanly');
    if (bPred == null || bPred < B.minPred) why.push('no border crossed by the glide');
    if (path.kind === 'hand-like') why.push('path stops or reverses, which alone cannot tell hand from handheld camera');
    words = why.join('; ');
  }

  return { answer, words, pairs: pairs.length, overlayShare: r3(ov.share), light, border, slosh, path };
}

/** One concise clause for `movementLines`'s camera line. */
export function handClause(m) {
  if (!m) return 'a camera, or the plate itself moved';
  if (m.answer === 'plate') return `likely the plate moved: ${m.words}`;
  return `a camera, or the plate itself moved — cannot tell: ${m.words}`;
}
