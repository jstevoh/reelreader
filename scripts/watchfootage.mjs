/**
 * Reading YouTube and phone footage honestly (`reelreader`, PLAN 47x-11).
 *
 * A clean recording from the app's Record button fills its frame with the
 * plate, has no title cards or watermarks, holds the camera still, and runs
 * at high bitrate. Real YouTube and phone references do not:
 *
 *   1. Letterbox / pillarbox: black bars on the edges stay black and still
 *      on >= 95% of samples, whereas a dark-ground plate has grain and moves.
 *      Detected first and cropped before any read (`--crop` wins; `--no-autocrop`
 *      disables).
 *   2. Overlays (logos, watermarks, captions): regions that stay still with
 *      sharp edges while the rest of the frame moves. Masked out of every
 *      pixel, design and flow read so a corner mark does not bias colourfulness,
 *      forms or flow.
 *   3. Title cards: spans where most of the frame is still on a flat ground
 *      with sharp text edges, then gone. Excluded from design, physics and
 *      shape reads the way cuts and fades are.
 *   4. Compression softness: 8 px blockiness, high-frequency spectral cutoff,
 *      and bits per pixel. When a clip is too blocky or bitrate-starved for
 *      fine detail, detail measures (spectrum slope, edge width, form scale,
 *      forms a frame) are flagged `reliable: false`, printed as
 *      "unreliable (compression)", skipped in `--vs` gaps, and withheld on
 *      the report card.
 *
 * Camera motion is estimated from the block flow in `watchphysics.mjs` via a
 * robust (Tukey IRLS) global translation fit and subtracted from the fluid
 * drift; `cameraShare` is the share of motion explained by global camera
 * translation, while `wholeShare` keeps its documented meaning (full affine
 * whole-field fit including dish rotation and uniform spread).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fft } from './watchphysics.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The footage check's bars, adjustable through the config's `weights.footage`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): what is a black bar
 * (`bars`), a title card (`title`) and a still overlay such as a burnt-in
 * caption or a logo (`overlay`). Each read binds the bars in force at its start.
 */
export const footageWeights = defineWeights('footage', {
  bars: {
    lumaMax: 0.035,
    brightShare: 0.02,
    diffMax: 0.004,
    spatialStdMax: 0.009,
    holdFrac: 0.95,
    minShare: 0.02,
    minRemaining: 0.25,
  },
  title: {
    diffMax: 0.008,
    movedFracMax: 0.02,
    groundShareMin: 0.60,
    flatFracMin: 0.65,
    edgeMin: 0.004,
    edgeMax: 0.35,
    apart: 4,
    apartMin: 0.03,
    nearest: 3,
  },
  overlay: {
    stillFrac: 0.90,
    diffMax: 0.015,
    edgeMin: 0.08,
    maxShare: 0.35,
    pairMoves: 0.00025,
    surroundSide: 0.2,
    surroundStep: 0.03,
    surroundEdge: 0.95,
  },
}, "the footage check: black bars, title cards, still overlays (watchfootage.mjs)");



/** Compute [0, 1] luminance array for an RGB24 frame. */
export function frameLuma(px, W, H) {
  const N = W * H;
  const lum = new Float32Array(N);
  for (let i = 0, p = 0; p < N; i += 3, p++) {
    lum[p] = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
  }
  return lum;
}

/**
 * Detect contiguous black-and-still letterbox/pillarbox bars from frame edges.
 * A dark-ground plate moves and carries grain (higher temporal diff or spatial
 * spread) and is left untouched. Returns `{ x, y, w, h, top, bottom, left, right }`
 * in fractions of frame dimensions, or `null` when no bars are present.
 */
export function detectAutocrop(frames, W, H) {
  const W_ = footageWeights(), BAR_LUMA_MAX = W_.bars.lumaMax, BAR_BRIGHT_SHARE = W_.bars.brightShare, BAR_DIFF_MAX = W_.bars.diffMax, BAR_SPATIAL_STD_MAX = W_.bars.spatialStdMax, BAR_HOLD_FRAC = W_.bars.holdFrac, BAR_MIN_SHARE = W_.bars.minShare, MIN_REMAINING = W_.bars.minRemaining;
  if (!frames || frames.length < 2 || W < 16 || H < 16) return null;
  const lums = frames.map(f => (f instanceof Float32Array ? f : frameLuma(f.px ?? f, W, H)));
  const n = lums.length;
  const pairs = n - 1;
  const rowCounts = new Int32Array(H);
  const colCounts = new Int32Array(W);

  const rowOk = (L, y) => {
    let sum = 0, sum2 = 0, bright = 0;
    const off = y * W;
    for (let x = 0; x < W; x++) {
      const v = L[off + x];
      sum += v; sum2 += v * v;
      if (v > 0.06) bright++;
    }
    const mean = sum / W;
    const std = Math.sqrt(Math.max(0, sum2 / W - mean * mean));
    return mean < BAR_LUMA_MAX && bright / W < BAR_BRIGHT_SHARE && std < BAR_SPATIAL_STD_MAX;
  };
  const colOk = (L, x) => {
    let sum = 0, sum2 = 0, bright = 0;
    for (let y = 0; y < H; y++) {
      const v = L[y * W + x];
      sum += v; sum2 += v * v;
      if (v > 0.06) bright++;
    }
    const mean = sum / H;
    const std = Math.sqrt(Math.max(0, sum2 / H - mean * mean));
    return mean < BAR_LUMA_MAX && bright / H < BAR_BRIGHT_SHARE && std < BAR_SPATIAL_STD_MAX;
  };

  let prevRowOk = Array.from({ length: H }, (_, y) => rowOk(lums[0], y));
  let prevColOk = Array.from({ length: W }, (_, x) => colOk(lums[0], x));

  for (let k = 1; k < n; k++) {
    const cur = lums[k], prv = lums[k - 1];
    const curRowOk = Array.from({ length: H }, (_, y) => rowOk(cur, y));
    const curColOk = Array.from({ length: W }, (_, x) => colOk(cur, x));
    for (let y = 0; y < H; y++) {
      if (!prevRowOk[y] || !curRowOk[y]) continue;
      let d = 0;
      const off = y * W;
      for (let x = 0; x < W; x++) d += Math.abs(cur[off + x] - prv[off + x]);
      if (d / W < BAR_DIFF_MAX) rowCounts[y]++;
    }
    for (let x = 0; x < W; x++) {
      if (!prevColOk[x] || !curColOk[x]) continue;
      let d = 0;
      for (let y = 0; y < H; y++) d += Math.abs(cur[y * W + x] - prv[y * W + x]);
      if (d / H < BAR_DIFF_MAX) colCounts[x]++;
    }
    prevRowOk = curRowOk;
    prevColOk = curColOk;
  }

  const barRow = Array.from({ length: H }, (_, y) => rowCounts[y] / pairs >= BAR_HOLD_FRAC);
  const barCol = Array.from({ length: W }, (_, x) => colCounts[x] / pairs >= BAR_HOLD_FRAC);

  let top = 0;
  while (top < H && barRow[top]) top++;
  let bottom = 0;
  while (bottom < H - top && barRow[H - 1 - bottom]) bottom++;
  let left = 0;
  while (left < W && barCol[left]) left++;
  let right = 0;
  while (right < W - left && barCol[W - 1 - right]) right++;

  const minH = Math.max(3, Math.round(BAR_MIN_SHARE * H));
  const minW = Math.max(3, Math.round(BAR_MIN_SHARE * W));
  if (top < minH) top = 0;
  if (bottom < minH) bottom = 0;
  if (left < minW) left = 0;
  if (right < minW) right = 0;

  // A letterbox or pillarbox appears as an opposite pair (top+bottom or
  // left+right); a single-sided black margin (e.g. a widening dark side) stays.
  if (!top || !bottom) { top = 0; bottom = 0; }
  if (!left || !right) { left = 0; right = 0; }

  if (!top && !bottom && !left && !right) return null;
  const cw = (W - left - right) / W;
  const ch = (H - top - bottom) / H;
  if (cw < MIN_REMAINING || ch < MIN_REMAINING) return null;

  // When all four sides look bordered, skip centered dark-ground discs whose
  // bounding-box corners remain black and still across the shot.
  if (top && bottom && left && right) {
    const iw = W - left - right, ih = H - top - bottom;
    const cs = Math.max(2, Math.floor(Math.min(iw, ih) * 0.12));
    const corners = [
      [left, top], [W - right - cs, top],
      [left, H - bottom - cs], [W - right - cs, H - bottom - cs],
    ];
    let darkCorners = 0;
    for (const [cx, cy] of corners) {
      let maxMean = 0;
      for (let k = 0; k < n; k++) {
        const L = lums[k];
        let s = 0;
        for (let y = cy; y < cy + cs; y++) for (let x = cx; x < cx + cs; x++) s += L[y * W + x];
        const m = s / (cs * cs);
        if (m > maxMean) maxMean = m;
      }
      if (maxMean < BAR_LUMA_MAX) darkCorners++;
    }
    if (darkCorners >= 3) return null;
  }

  return {
    x: left / W,
    y: top / H,
    w: cw,
    h: ch,
    top: top / H,
    bottom: bottom / H,
    left: left / W,
    right: right / W,
  };
}

/**
 * Find title-card spans: consecutive samples that are still, mostly flat
 * ground with sharp text edges, and then gone (leaving active footage).
 */
export function detectTitleSpans(lums, W, H, rate, t0 = 0) {
  const W_ = footageWeights(), TITLE_DIFF_MAX = W_.title.diffMax, TITLE_MOVED_FRAC_MAX = W_.title.movedFracMax, TITLE_GROUND_SHARE_MIN = W_.title.groundShareMin, TITLE_FLAT_FRAC_MIN = W_.title.flatFracMin, TITLE_EDGE_MIN = W_.title.edgeMin, TITLE_EDGE_MAX = W_.title.edgeMax, TITLE_APART = W_.title.apart, TITLE_APART_MIN = W_.title.apartMin, TITLE_NEAREST = W_.title.nearest;
  const n = lums.length;
  const isTitle = new Array(n).fill(false);
  if (n < 4 || W < 16 || H < 16) return { isTitle, spans: [] };

  const N = W * H;
  const diffMean = new Float64Array(n);
  const movedFrac = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const a = lums[k - 1], b = lums[k];
    let s = 0, mv = 0;
    for (let p = 0; p < N; p++) {
      const d = Math.abs(b[p] - a[p]);
      s += d;
      if (d > 0.03) mv++;
    }
    diffMean[k] = s / N;
    movedFrac[k] = mv / N;
  }

  const looksLikeTitle = new Array(n).fill(false);
  const isBlack = new Array(n).fill(false);
  const hist = new Int32Array(16);
  const intN = Math.max(1, (W - 2) * (H - 2));
  for (let k = 0; k < n; k++) {
    const L = lums[k];
    hist.fill(0);
    let dark = 0;
    for (let p = 0; p < N; p++) {
      hist[Math.min(15, Math.max(0, Math.floor(L[p] * 16)))]++;
      if (L[p] < 0.1) dark++;
    }
    // Blank black (true or raised, matching watch.mjs's `blackShare` of
    // 0.9999 under Y = 0.1, R-176) carries no letters and is not footage.
    // Checking `dark` rather than mean luminance keeps white letters on true
    // black (mean ~0.019, dark ~0.973) out of `isBlack`.
    if (dark / N >= 0.9999) { isBlack[k] = true; continue; }
    let bestGround = 0;
    for (let b = 0; b < 15; b++) bestGround = Math.max(bestGround, hist[b] + hist[b + 1]);
    if (bestGround / N < TITLE_GROUND_SHARE_MIN) continue;

    let flat = 0, sharp = 0;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        const gx = (L[p + 1] - L[p - 1]) * 0.5;
        const gy = (L[p + W] - L[p - W]) * 0.5;
        const g = Math.hypot(gx, gy);
        if (g < 0.015) flat++;
        if (g > 0.12) sharp++;
      }
    }
    // Text/captions cross each scanline many times (letters), unlike a single solid shape.
    const rowStep = H >= 60 ? 2 : 1;
    let textRows = 0;
    for (let y = 1; y < H - 1; y += rowStep) {
      let crossings = 0, lastX = -10;
      const off = y * W;
      for (let x = 2; x < W - 2; x++) {
        if (Math.abs(L[off + x + 1] - L[off + x - 1]) > 0.12 && x - lastX >= 2) {
          crossings++;
          lastX = x;
        }
      }
      if (crossings >= 6) textRows++;
    }
    if (flat / intN >= TITLE_FLAT_FRAC_MIN && sharp / intN >= TITLE_EDGE_MIN && sharp / intN <= TITLE_EDGE_MAX && textRows >= Math.max(3, Math.floor((H / rowStep) * 0.03))) {
      looksLikeTitle[k] = true;
    }
  }

  // A sample is a static title frame if it has title-card structure AND stays
  // still relative to its predecessor or successor.
  const cand = new Array(n).fill(false);
  for (let k = 0; k < n; k++) {
    if (!looksLikeTitle[k]) continue;
    const stillPrev = k > 0 && diffMean[k] < TITLE_DIFF_MAX && movedFrac[k] < TITLE_MOVED_FRAC_MAX;
    const stillNext = k + 1 < n && diffMean[k + 1] < TITLE_DIFF_MAX && movedFrac[k + 1] < TITLE_MOVED_FRAC_MAX;
    if (stillPrev || stillNext) cand[k] = true;
  }

  // Group into spans of at least 0.4 s (min 2 samples), and require that
  // active non-title footage remains ("then gone").
  const minLen = Math.max(2, Math.round(0.4 * rate));
  const rawSpans = [];
  for (let k = 0; k < n; k++) {
    if (!cand[k]) continue;
    let e = k;
    while (e + 1 < n && cand[e + 1]) e++;
    if (e - k + 1 >= minLen) rawSpans.push([k, e]);
    k = e;
  }

  const totalTitle = rawSpans.reduce((s, [a, b]) => s + (b - a + 1), 0);
  if (!rawSpans.length || totalTitle >= 0.75 * n || n - totalTitle < Math.max(3, Math.round(0.5 * rate))) {
    return { isTitle, spans: [] };
  }

  // Verify the title span actually transitions into/from different content
  // (a stationary dark frame with a border isn't a title that is "then gone").
  //
  // And that its picture is not the footage's own (PLAN 47p-5c, 47p-5e). A
  // still span of a dark take passes every test above: a liquid show on black
  // is mostly flat ground, its seams and beads are sharp edges that cross a
  // scanline six times, and a frozen picture or a slow second of it is still.
  // The test set's frozen take lost its whole five-second freeze this way,
  // 0:04.8 to 0:10.2 dropped as a "title span", so no motion read met it; the
  // good take lost three 0.4 s slow moments. A card is a picture set apart
  // from the footage: the span's middle frame against the footage a second
  // before it and a second after it differs, both ways, by far more than the
  // footage changes in a second of its own. Measured (the middle
  // frame against the nearest footage a second or more outside the span,
  // mean |dY|): a card of bars on black spliced or faded into the good take
  // differs 0.131 to 0.144, 11.5 to 12.6 times the take's own one-second
  // change (0.011); the frozen take's held frame 0.015 to 0.019, at most 1.7
  // times; the slow moments of both takes 0.017 to 0.026, at most 2.1 times.
  // The bar sits at TITLE_APART times, never under TITLE_APART_MIN, between.
  // Blank black frames are no picture, not the footage a card must stand
  // apart from (R-360): white letters on raised black (level 24) or true
  // black differ from their own black by only ~0.005–0.019 mean |dY|, under
  // TITLE_APART_MIN (0.03), so comparing the card to that black hid it from
  // both `apart` and `nearest`, and on raised black freezes() then read the
  // card as a freeze. Skipping blank black leaves the card tested against
  // the real footage, and a card sitting strictly between black and black
  // (`alone`) has already passed the letter-edge checks and left/returned to
  // black.
  const r1 = Math.max(1, Math.round(rate));
  const skip = k => cand[k] || isBlack[k];
  const dLum = (a, b) => { let t = 0; const A = lums[a], B = lums[b]; for (let p = 0; p < N; p++) t += Math.abs(A[p] - B[p]); return t / N; };
  const ownSecond = [];
  for (let k = 0; k + r1 < n; k += Math.max(1, r1 >> 2)) if (!skip(k) && !skip(k + r1)) ownSecond.push(dLum(k, k + r1));
  ownSecond.sort((a, b) => a - b);
  const ownMed = ownSecond.length ? ownSecond[ownSecond.length >> 1] : 0;
  const apartBar = Math.max(TITLE_APART_MIN, TITLE_APART * ownMed);
  // The bar above needs the footage to change slowly. Fast footage changes
  // as much in a second as a card differs from it: a card of white letters
  // on black cut to a bright plate of moving blobs at the start of a clip
  // (ChromaGlass's footage check, its watchcardtest (c), on 0.2.1) differs
  // 0.22 from the plate a second on, but the plate changes 0.13 in a second
  // of its own, so the bar stood at 0.52, the card read as a two-second
  // freeze, and its samples weighed every read. A freeze and a slow moment
  // are the footage's own picture: their middle frame sits within about one
  // sample's change of some footage sample (the one before the freeze, the
  // neighbours of a slow moment). A card is no picture the footage ever
  // shows. Measured (the middle frame against the nearest footage sample
  // anywhere, over the footage's median one-sample change): the frozen
  // take's freeze 0.85, its slow moments 0.86 and 1.44, the good take's slow
  // moments 0.78 to 1.34; the blob plate's card 6.1, a card before dark
  // gradients changing 0.20 a second (watchfaulttest (e)) 9.3, and before the
  // good take 6.1 to 10.9. So a span apart from the footage a second away,
  // or set apart from every footage sample by TITLE_NEAREST of its
  // one-sample change, is a card. Footage that changes as much in a sample
  // as a card differs from it (cellular noise: 1.7) still cannot tell a card
  // from a freeze this way, and keeps the card.
  const ownSample = [];
  for (let k = 0; k + 1 < n; k++) if (!skip(k) && !skip(k + 1)) ownSample.push(dLum(k, k + 1));
  ownSample.sort((x, y) => x - y);
  const ownSampleMed = ownSample.length ? ownSample[ownSample.length >> 1] : 0;
  const nearestBar = Math.max(TITLE_APART_MIN, TITLE_NEAREST * ownSampleMed);
  const spans = [];
  for (const [s, e] of rawSpans) {
    const outNext = e + 1 < n && (diffMean[e + 1] >= 0.02 || movedFrac[e + 1] >= 0.04 || isBlack[e + 1]);
    const outPrev = s > 0 && (diffMean[s] >= 0.02 || movedFrac[s] >= 0.04 || isBlack[s - 1]);
    if (!outNext && !outPrev) continue;
    // The span's middle frame (its ends can take in a slow sample of the
    // footage beside a card), against the nearest footage a second or more
    // outside it that is no candidate itself (a slow moment beside a card
    // would otherwise be held against the card).
    const mid = (s + e) >> 1;
    let b = s - r1, a = e + r1;
    while (b >= 0 && skip(b)) b--;
    while (a < n && skip(a)) a++;
    // Apart on every side that has footage: a slow moment just after a
    // faded card reached back into the fade (half card) and read as a card
    // itself; a card spliced into footage differs from it both ways, one at
    // the start or the end of the clip on the one side it has.
    const sides = [b >= 0 ? dLum(mid, b) : null, a < n ? dLum(mid, a) : null].filter(x => x != null);
    let nearest = Infinity;
    for (let k = 0; k < n; k++) if (!skip(k)) nearest = Math.min(nearest, dLum(mid, k));
    const apart = sides.length && Math.min(...sides) >= apartBar;
    const alone = !sides.length && !Number.isFinite(nearest);
    if (!apart && !(Number.isFinite(nearest) && nearest >= nearestBar) && !alone) continue;
    for (let k = s; k <= e; k++) isTitle[k] = true;
    spans.push({
      fromSample: s,
      toSample: e,
      from: t0 + s / rate,
      to: t0 + (e + 1) / rate,
    });
  }
  return { isTitle, spans };
}

/**
 * Detect still sharp-edged burnt-in overlays (logos, watermarks, captions)
 * while the rest of the frame moves. Returns `{ mask: Uint8Array | null, boxes }`.
 */
export function detectOverlays(frames, lums, isTitle, W, H) {
  const W_ = footageWeights(), OVERLAY_STILL_FRAC = W_.overlay.stillFrac, OVERLAY_DIFF_MAX = W_.overlay.diffMax, OVERLAY_EDGE_MIN = W_.overlay.edgeMin, OVERLAY_MAX_SHARE = W_.overlay.maxShare;
  const active = [];
  for (let k = 0; k < frames.length; k++) if (!isTitle[k]) active.push(k);
  if (active.length < 4 || W < 16 || H < 16) return { mask: null, boxes: [] };

  const N = W * H;
  const diffSum = new Float64Array(N);
  const stillCnt = new Int32Array(N);
  const meanRgb = new Float32Array(N * 3);
  let pairs = 0;

  // An overlay is what stands still while the picture moves, so two samples
  // between which nothing moved at all say nothing about one: a hockey shot
  // held for 5 of 11 s had two "still overlays" on its ice (PLAN 47p-5e). The
  // pieces are found over every pair, and one is dropped below when over the
  // moving pairs alone most of its points do not stand still. Why not find them
  // by the moving pairs in the first place: the bars that say "this is the whole
  // picture, not an overlay" then let through a drawing that stops growing,
  // with 49 overlays. This way round a piece can only go, never come.
  const step = new Float32Array(N), diffMoving = new Float64Array(N), stillMoving = new Int32Array(N);
  let moving = 0;
  for (let idx = 0; idx < active.length; idx++) {
    const px = frames[active[idx]].px ?? frames[active[idx]];
    for (let i = 0; i < N * 3; i++) meanRgb[i] += px[i] / 255;
    if (idx === 0 || active[idx] !== active[idx - 1] + 1) continue;
    const prev = frames[active[idx - 1]].px ?? frames[active[idx - 1]];
    pairs++;
    let sum = 0;
    for (let p = 0, i = 0; p < N; p++, i += 3) {
      const d = (Math.abs(px[i] - prev[i]) + Math.abs(px[i + 1] - prev[i + 1]) + Math.abs(px[i + 2] - prev[i + 2])) / (3 * 255);
      step[p] = d; sum += d;
      diffSum[p] += d;
      if (d < 0.025) stillCnt[p]++;
    }
    if (sum / N < W_.overlay.pairMoves) continue;
    moving++;
    for (let p = 0; p < N; p++) { diffMoving[p] += step[p]; if (step[p] < 0.025) stillMoving[p]++; }
  }
  if (pairs < 3) return { mask: null, boxes: [] };
  for (let i = 0; i < N * 3; i++) meanRgb[i] /= active.length;
  const holds = p => moving < 3 || (stillMoving[p] / moving >= OVERLAY_STILL_FRAC && diffMoving[p] / moving < OVERLAY_DIFF_MAX);

  const still = new Uint8Array(N);
  let movingPixels = 0;
  for (let p = 0; p < N; p++) {
    const sFrac = stillCnt[p] / pairs;
    const mDiff = diffSum[p] / pairs;
    if (sFrac >= OVERLAY_STILL_FRAC && mDiff < OVERLAY_DIFF_MAX) still[p] = 1;
    else if (sFrac < 0.75 || mDiff > 0.02) movingPixels++;
  }
  // If almost nothing moves, the whole shot is still — not an overlay over moving footage.
  if (movingPixels / N < 0.08) return { mask: null, boxes: [] };

  // A pixel is a seed if it is still AND has a sharp edge between two
  // still pixels (so a moving shape beside a still black/flat region never fires).
  const seed = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (!still[p]) continue;
      const i = p * 3;
      let stillGrad = 0;
      for (const q of [p - 1, p + 1, p - W, p + W]) {
        if (!still[q]) continue;
        const qi = q * 3;
        const mg = Math.max(Math.abs(meanRgb[i] - meanRgb[qi]), Math.abs(meanRgb[i + 1] - meanRgb[qi + 1]), Math.abs(meanRgb[i + 2] - meanRgb[qi + 2]));
        if (mg > stillGrad) stillGrad = mg;
      }
      if (stillGrad > OVERLAY_EDGE_MIN) seed[p] = 1;
    }
  }

  // Flood-fill from edge seeds into any connected still, non-black interior
  // (so a solid opaque logo/badge wider than 8 px is masked whole, not just its rim).
  const filled = new Uint8Array(seed);
  const fstack = [];
  for (let p = 0; p < N; p++) if (seed[p]) fstack.push(p);
  while (fstack.length) {
    const p = fstack.pop();
    const x = p % W, y = (p - x) / W;
    for (const q of [x > 0 ? p - 1 : -1, x + 1 < W ? p + 1 : -1, y > 0 ? p - W : -1, y + 1 < H ? p + W : -1]) {
      if (q < 0 || filled[q] || !still[q]) continue;
      const qi = q * 3;
      const qLum = 0.2126 * meanRgb[qi] + 0.7152 * meanRgb[qi + 1] + 0.0722 * meanRgb[qi + 2];
      if (qLum > 0.12) { filled[q] = 1; fstack.push(q); }
    }
  }

  // Dilate by 4 px to bridge thin letter strokes and codec halos into one component.
  const dilate = (src, r) => {
    const tmp = new Uint8Array(N), out = new Uint8Array(N);
    for (let y = 0; y < H; y++) {
      let last = -r - 1;
      for (let x = 0; x < W; x++) {
        if (src[y * W + x]) last = x;
        if (x - last <= r) tmp[y * W + x] = 1;
      }
      last = W + r;
      for (let x = W - 1; x >= 0; x--) {
        if (src[y * W + x]) last = x;
        if (last - x <= r) tmp[y * W + x] = 1;
      }
    }
    for (let x = 0; x < W; x++) {
      let last = -r - 1;
      for (let y = 0; y < H; y++) {
        if (tmp[y * W + x]) last = y;
        if (y - last <= r) out[y * W + x] = 1;
      }
      last = H + r;
      for (let y = H - 1; y >= 0; y--) {
        if (tmp[y * W + x]) last = y;
        if (last - y <= r) out[y * W + x] = 1;
      }
    }
    return out;
  };

  // The picture's own rim is no overlay (PLAN 47p-5e). A round dish on a
  // black table, a porthole, a phone's screen on a plain ground: the ground
  // stands still, the picture inside it moves, and the line between them is a
  // sharp still edge, which is all a seed asks for. The test set's good take,
  // a dish filmed from above, had its rim masked as four overlays, one with
  // the whole left quarter. What sets a rim apart is what it is the edge of:
  // a plain, still ground that goes round the picture, reaching all four sides
  // of the frame. So: grow the plain ground in from the frame's border over
  // still pixels, never across a step of `surroundStep`; when it covers
  // `surroundSide` of every side it is a surround, and a piece with
  // `surroundEdge` of its seeds beside it, half of them beside the picture
  // too, is the rim. A logo printed on the surround is away
  // from the picture; a badge, a ticker or a game's bar over the
  // picture has no such ground (the most a side of four real clips with HUDs,
  // boards or graphics got on its barest side: 0.00 to 0.09; the dish 0.61).
  const far = (p, q) => Math.max(Math.abs(meanRgb[p * 3] - meanRgb[q * 3]), Math.abs(meanRgb[p * 3 + 1] - meanRgb[q * 3 + 1]), Math.abs(meanRgb[p * 3 + 2] - meanRgb[q * 3 + 2]));
  const ground = new Uint8Array(N), gstack = [];
  const grow = p => { if (still[p] && !ground[p]) { ground[p] = 1; gstack.push(p); } };
  for (let x = 0; x < W; x++) { grow(x); grow((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { grow(y * W); grow(y * W + W - 1); }
  while (gstack.length) {
    const p = gstack.pop(), x = p % W, y = (p - x) / W;
    if (x > 0 && far(p, p - 1) <= W_.overlay.surroundStep) grow(p - 1);
    if (x + 1 < W && far(p, p + 1) <= W_.overlay.surroundStep) grow(p + 1);
    if (y > 0 && far(p, p - W) <= W_.overlay.surroundStep) grow(p - W);
    if (y + 1 < H && far(p, p + W) <= W_.overlay.surroundStep) grow(p + W);
  }
  const sides = [0, 0, 0, 0];
  for (let x = 0; x < W; x++) { sides[0] += ground[x] / W; sides[1] += ground[(H - 1) * W + x] / W; }
  for (let y = 0; y < H; y++) { sides[2] += ground[y * W] / H; sides[3] += ground[y * W + W - 1] / H; }
  const surround = Math.min(...sides) >= W_.overlay.surroundSide;
  // How far a rim's own width reaches: a fortieth of the picture's short side,
  // and no less than the 4 px the pieces are bridged by. A glass rim has two
  // lines, the table's and the liquid's, and with the black bars cropped away
  // the good take's dish fills the sampled frame, so its inner line lies 5 to 6
  // px in, just past a fixed 4: 9% of the left rim's points were "not by the
  // ground" (4% on another build of ffmpeg), against the 5% a piece may have.
  const reach = Math.max(4, Math.round(Math.min(W, H) / 40));
  const nearGround = surround ? dilate(ground, reach) : null;
  // Which side is the picture's: everything that is not ground and hangs
  // together with a real part (a tenth) of what moves. It was "within 4 px of a
  // pixel that moves", and that share hangs on how fast the clip is sampled: the
  // more samples a second, the less a slow picture changes between two, and the
  // further from the rim its first moving pixel lies. The frozen take's long
  // left rim read 1.00 at 4 samples a second, 0.74 at 8 and 0.53 at 15, against
  // a bar of 0.5, and a newer ffmpeg, which rounds a colour the other way here
  // and there, tipped it over: one overlay, on Windows only. A rim hangs
  // together with its picture at any rate; a logo printed on the ground has
  // ground all round it and hangs together with nothing.
  const picture = new Uint8Array(N);
  if (surround) {
    let moves = 0;
    for (let p = 0; p < N; p++) if (!still[p]) moves++;
    const been = new Uint8Array(ground);
    for (let s0 = 0; s0 < N; s0++) {
      if (been[s0]) continue;
      const part = [s0]; been[s0] = 1;
      let own = 0;
      for (let k = 0; k < part.length; k++) {
        const p = part[k], x = p % W;
        if (!still[p]) own++;
        for (const q of [x > 0 ? p - 1 : -1, x + 1 < W ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !been[q]) { been[q] = 1; part.push(q); }
      }
      if (own >= 0.1 * moves) for (const p of part) picture[p] = 1;
    }
  }
  const nearPicture = surround ? dilate(picture, reach) : null;

  // Bridge nearby still pixels (up to 2 px inside still regions + 1 px edge fringe)
  // without expanding the reported overlay box deep into moving background pixels.
  const bridged = dilate(filled, 2);
  for (let p = 0; p < N; p++) bridged[p] = bridged[p] && still[p] ? 1 : 0;
  const dilated = dilate(bridged, 1);
  const seen = new Uint8Array(N);
  const stack = new Int32Array(N);
  const kept = new Uint8Array(N);
  const boxes = [];
  let keptCount = 0;

  for (let s0 = 0; s0 < N; s0++) {
    if (!dilated[s0] || seen[s0]) continue;
    let top = 0; stack[top++] = s0; seen[s0] = 1;
    let seedsInComp = 0, byGround = 0, byPicture = 0, held = 0;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
    const pts = [];
    while (top) {
      const p = stack[--top];
      pts.push(p);
      if (seed[p]) { seedsInComp++; held += holds(p); if (surround) { byGround += nearGround[p]; byPicture += nearPicture[p]; } }
      const x = p % W, y = (p - x) / W;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (filled[p]) {
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
        if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
      if (x > 0 && dilated[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x + 1 < W && dilated[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && dilated[p - W] && !seen[p - W]) { seen[p - W] = 1; stack[top++] = p - W; }
      if (y + 1 < H && dilated[p + W] && !seen[p + W]) { seen[p + W] = 1; stack[top++] = p + W; }
    }
    if (seedsInComp < 12) continue;
    keptCount += pts.length; // a piece dropped next still counts toward "this is the whole picture"
    if (held < 0.5 * seedsInComp) continue;
    if (surround && byGround >= W_.overlay.surroundEdge * seedsInComp && byPicture >= 0.5 * seedsInComp) continue;
    for (const p of pts) kept[p] = 1;
    if (bx1 < bx0) { bx0 = x0; by0 = y0; bx1 = x1; by1 = y1; }
    boxes.push({
      x: bx0 / W,
      y: by0 / H,
      w: (bx1 - bx0 + 1) / W,
      h: (by1 - by0 + 1) / H,
    });
  }

  if (!boxes.length || keptCount / N > OVERLAY_MAX_SHARE) return { mask: null, boxes: [] };
  return { mask: kept, boxes };
}

/**
 * 8-pixel blockiness: ratio of mean luminance step across 8 px block boundaries
 * to mean step between them. Near 1.0 on clean footage; > 1.25 when blocky.
 */
export function measureBlockiness(frames, W, H) {
  if (!frames?.length || W < 24 || H < 24) return 1.0;
  const step = Math.max(1, Math.floor(frames.length / 6));
  const ratios = [];
  for (let idx = 0; idx < frames.length && ratios.length < 6; idx += step) {
    const px = frames[idx].px ?? frames[idx];
    const lum = frameLuma(px, W, H);
    let bh = 0, ch = 0, ih = 0, cih = 0;
    let bv = 0, cv = 0, iv = 0, civ = 0;
    for (let y = 0; y < H; y++) {
      const off = y * W;
      for (let x = 1; x < W; x++) {
        const d = Math.abs(lum[off + x] - lum[off + x - 1]) * 255;
        if (x % 8 === 0) { bh += d; ch++; } else { ih += d; cih++; }
      }
    }
    for (let y = 1; y < H; y++) {
      const off = y * W;
      for (let x = 0; x < W; x++) {
        const d = Math.abs(lum[off + x] - lum[off - W + x]) * 255;
        if (y % 8 === 0) { bv += d; cv++; } else { iv += d; civ++; }
      }
    }
    const iMean = (ih / Math.max(1, cih)) + (iv / Math.max(1, civ));
    if (iMean < 0.35) continue;
    const bMean = (bh / Math.max(1, ch)) + (bv / Math.max(1, cv));
    ratios.push(bMean / iMean);
  }
  if (!ratios.length) return 1.0;
  ratios.sort((a, b) => a - b);
  return ratios[ratios.length >> 1];
}

/**
 * High-frequency cutoff of the 2D radial power spectrum (normalized to Nyquist,
 * 0..1): the wavenumber where 95% of non-DC radial power has arrived.
 */
export function measureCutoff(frames, W, H) {
  let S = 128;
  while (S > Math.min(W, H)) S >>= 1;
  if (!frames?.length || S < 32) return null;
  const step = Math.max(1, Math.floor(frames.length / 8));
  const cutoffs = [];
  const x0 = (W - S) >> 1, y0 = (H - S) >> 1;
  const half = S >> 1;
  const re = Array.from({ length: S }, () => new Float64Array(S));
  const im = Array.from({ length: S }, () => new Float64Array(S));
  const cr = new Float64Array(S), ci = new Float64Array(S);
  const bins = new Float64Array(half + 1);

  for (let idx = 0; idx < frames.length && cutoffs.length < 8; idx += step) {
    const px = frames[idx].px ?? frames[idx];
    let mean = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const p = ((y0 + y) * W + x0 + x) * 3;
        const v = 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2];
        re[y][x] = v; im[y][x] = 0; mean += v;
      }
    }
    mean /= S * S;
    for (let y = 0; y < S; y++) {
      const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * y) / (S - 1));
      for (let x = 0; x < S; x++) {
        const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / (S - 1));
        re[y][x] = (re[y][x] - mean) * wx * wy;
      }
    }
    for (let y = 0; y < S; y++) fft(re[y], im[y]);
    for (let x = 0; x < S; x++) {
      for (let y = 0; y < S; y++) { cr[y] = re[y][x]; ci[y] = im[y][x]; }
      fft(cr, ci);
      for (let y = 0; y < S; y++) { re[y][x] = cr[y]; im[y][x] = ci[y]; }
    }
    bins.fill(0);
    let tot = 0;
    for (let y = 0; y < S; y++) {
      const ky = y <= half ? y : y - S;
      for (let x = 0; x < S; x++) {
        const kx = x <= half ? x : x - S;
        const k = Math.round(Math.hypot(kx, ky));
        if (k >= 2 && k <= half) {
          const pw = re[y][x] ** 2 + im[y][x] ** 2;
          bins[k] += pw;
          tot += pw;
        }
      }
    }
    if (tot <= 1e-6) continue;
    let run = 0, k95 = half;
    for (let k = 2; k <= half; k++) {
      run += bins[k];
      if (run >= 0.95 * tot) { k95 = k; break; }
    }
    cutoffs.push(k95 / half);
  }
  if (!cutoffs.length) return null;
  cutoffs.sort((a, b) => a - b);
  return cutoffs[cutoffs.length >> 1];
}

/**
 * Bits per pixel per frame from ffprobe stream bitrate, ffmpeg probe line,
 * or file size over duration. Returns `null` if size/rate cannot be known.
 */
export function probeBitrate(file, pr, span, ff) {
  const [sw, sh] = String(pr?.stored ?? '').split('x').map(Number);
  const fps = pr?.fps || 30;
  if (!sw || !sh || !fps) return null;
  let bps = null;
  if (ff) {
    const ffprobe = ff.replace(/ffmpeg$/, 'ffprobe');
    try {
      const r = spawnSync(ffprobe, [
        '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=bit_rate', '-of', 'default=nw=1:nk=1', file,
      ], { encoding: 'utf8', timeout: 10_000 });
      const v = Number((r.stdout ?? '').trim());
      if (r.status === 0 && Number.isFinite(v) && v > 0) bps = v;
    } catch { /* ffprobe optional */ }
  }
  if (bps == null && pr?.raw) {
    const m = /bitrate:\s*(\d+)\s*kb\/s/i.exec(pr.raw);
    if (m) bps = Number(m[1]) * 1000;
  }
  if (bps == null) {
    const dur = pr?.duration ?? span;
    if (dur && dur > 0 && fs.existsSync(file)) {
      const bytes = fs.statSync(file).size;
      if (bytes > 0) bps = (bytes * 8) / dur;
    }
  }
  if (bps == null || !Number.isFinite(bps)) return null;
  return bps / (sw * sh * fps);
}

/**
 * Analyse decoded samples and file metadata for footage artefacts:
 * title cards, burnt-in overlays, blockiness, spectral cutoff, bpp,
 * and detail reliability.
 */
export function analyseFootage({ frames, W, H, rate, from, file, pr, span, crop, autocrop, optCrop, ff, nativeFrames }) {
  const lums = frames.map(f => frameLuma(f.px ?? f, W, H));
  const { isTitle, spans: titleSpans } = detectTitleSpans(lums, W, H, rate, from);
  const { mask: overlayMask, boxes: overlays } = detectOverlays(frames, lums, isTitle, W, H);

  const activeNative = nativeFrames?.length ? nativeFrames : frames.filter((_, k) => !isTitle[k]);
  const nW = nativeFrames?.length ? nativeFrames[0].W : W;
  const nH = nativeFrames?.length ? nativeFrames[0].H : H;
  const activeDown = frames.filter((_, k) => !isTitle[k]);
  const blockiness = measureBlockiness(activeNative.length ? activeNative : frames, nW, nH);
  const cutoff = measureCutoff(activeDown.length ? activeDown : frames, W, H);
  const bpp = probeBitrate(file, pr, span, ff);

  // Flag detail unreliable when clear blocking is visible OR bitrate is starved
  // alongside blocky/soft high frequencies. Sparse/dark sharp plates compress
  // to low bpp with zero blocking and high spectral cutoff and stay reliable.
  const severeBlocking = blockiness >= 1.30;
  const starvedLow = bpp != null && bpp < 0.015 && (blockiness >= 1.10 || (cutoff != null && cutoff < 0.50));
  const starvedMid = bpp != null && bpp < 0.045 && (blockiness >= 1.12 || (cutoff != null && cutoff < 0.42));
  const compressedSoft = severeBlocking || starvedLow || starvedMid;
  let detailOk = true;
  let detailReason = null;
  if (compressedSoft) {
    detailOk = false;
    detailReason = severeBlocking
      ? `blockiness ${blockiness.toFixed(2)} on 8 px grid`
      : `low bitrate (${bpp.toFixed(3)} bpp) with ${blockiness >= 1.10 ? `blockiness ${blockiness.toFixed(2)}` : `soft cutoff ${cutoff.toFixed(2)}`}`;
  }

  return {
    crop: crop ? { ...crop } : null,
    autocrop: autocrop ? { ...autocrop } : null,
    manualCrop: !!optCrop,
    overlays,
    overlayMask,
    titleSpans,
    isTitle,
    cameraShare: null,
    blockiness,
    cutoff,
    bpp,
    reliable: { detail: detailOk, reason: detailReason },
  };
}

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const pct = x => `${(x * 100).toFixed(0)}%`;

/** Format `## Footage` lines for `summary.md`. */
export function footageLines(ft, q = null, { flickerFault = 15 } = {}) {
  const items = [];
  // Flicker the quality read measured, said here too (PLAN R-179):
  // TelevisionClip_720P-3f4c (YouTube-UGC) pumps under strobe light at 29.6
  // grey levels and this section said "clean", while the most any other of
  // 17 varied clips measured was 9.3 (a POV bike ride, cut fast) and a still
  // 0.003. Over `quality.flickerFault` (15) it is a fault a viewer sees.
  const flick = q?.flicker != null && q.flicker > flickerFault
    ? `- flicker: the brightness pumps ${q.flicker.toFixed(1)} grey levels from sample to sample (over ${flickerFault}: strobe light, a camera's exposure hunting, mains flicker or a tape fault)` : null;
  // Tape dropouts (the same clip's other fault, in every frame of it).
  const tl = q?.tapeLines;
  const tape = tl?.seen ? `- thin lines: short horizontal lines flicker over ${pct(tl.cells)} of the picture, new ones in every frame (${tl.perMpx} a megapixel): a worn tape's dropouts, a bad transfer, or an effect made to look like one` : null;
  if (!ft) return ['## Footage', '', ...(flick || tape ? [flick, tape].filter(Boolean) : ['clean'])];
  if (ft.autocrop) {
    const a = ft.autocrop;
    const sides = [
      a.top ? `top ${pct(a.top)}` : null,
      a.bottom ? `bottom ${pct(a.bottom)}` : null,
      a.left ? `left ${pct(a.left)}` : null,
      a.right ? `right ${pct(a.right)}` : null,
    ].filter(Boolean).join(', ');
    items.push(`- cropped black bars (${sides}) → crop ${a.x.toFixed(3)},${a.y.toFixed(3)},${a.w.toFixed(3)},${a.h.toFixed(3)}`);
  } else if (ft.manualCrop && ft.crop) {
    const c = ft.crop;
    items.push(`- manual crop: ${c.x.toFixed(3)},${c.y.toFixed(3)},${c.w.toFixed(3)},${c.h.toFixed(3)}`);
  }
  if (ft.overlays?.length) {
    items.push(`- masked ${ft.overlays.length} still overlay${ft.overlays.length > 1 ? 's' : ''}: ${ft.overlays.map(b => `(${b.x.toFixed(2)}, ${b.y.toFixed(2)}, ${b.w.toFixed(2)}×${b.h.toFixed(2)})`).join('; ')}`);
  }
  if (ft.titleSpans?.length) {
    items.push(`- excluded ${ft.titleSpans.length} title span${ft.titleSpans.length > 1 ? 's' : ''}: ${ft.titleSpans.map(s => `${stamp(s.from)}–${stamp(s.to)}`).join(', ')}`);
  }
  if (ft.cameraShare != null && ft.cameraShare >= 0.15) {
    items.push(`- camera motion: ${pct(ft.cameraShare)} of total motion (global translation subtracted)`);
  }
  if (ft.reliable && ft.reliable.detail === false) {
    items.push(`- compression softness: detail measures unreliable (${ft.reliable.reason}; blockiness ${ft.blockiness?.toFixed(2) ?? '–'}, cutoff ${ft.cutoff?.toFixed(2) ?? '–'}${ft.bpp != null ? `, ${ft.bpp.toFixed(3)} bpp` : ''})`);
  }
  if (flick) items.push(flick);
  if (tape) items.push(tape);
  return ['## Footage', '', ...(items.length ? items : ['clean'])];
}

/** Strip non-serializable per-pixel/per-sample arrays before saving to design.json. */
export function footageOut(ft) {
  if (!ft) return null;
  const { overlayMask, isTitle, manualCrop, ...rest } = ft;
  return rest;
}
