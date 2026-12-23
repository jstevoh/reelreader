/**
 * Small colour arrivals: a new hue coming from nothing and staying (PLAN R-283).
 *
 * Why this read exists. The slow-changes read (`scripts/watchslow.mjs`) averages
 * the whole frame, so a small arrival — blue dye entering a black corner of a
 * red take and sitting there for forty-five seconds, covering half a percent or
 * two percent of the picture — barely moves the frame's hue histogram and never
 * opens a chapter. Yet a viewer sees it at once, because that colour was not
 * there before and now holds a clear place of its own.
 *
 * How it works, and why each gate is there:
 *
 *   1. Compact denoised hue map per sample (`arriveFrame`). Each decoded sample
 *      frame (320 wide in watch.mjs) is box-downsampled 2x2 (to 160x90) and
 *      given one 3x3 box pass, which cuts pixel-level grain variance by about
 *      36x while keeping a 0.3% blob (~43 cells at 160x90) solid at its core.
 *      A cell counts as coloured only when its HSV saturation (`minSat`), value
 *      (`minVal`) AND absolute RGB chroma `max - min` (`minChroma`, 0.10 = ~25
 *      of 255 levels) all pass. Why absolute chroma beside saturation: in the
 *      dark a codec chroma error of [5, 5, 18] has 72% saturation but only 13
 *      levels of chroma; `minChroma` keeps dark noise and 4:2:0 block tint out
 *      while keeping deep real dye (e.g. [10, 20, 75], chroma 0.25). Each
 *      coloured cell stores its fine 10-degree hue bin (0..35; 255 = none), so
 *      a thousand samples take only ~14 MB. An 8x6 grid of mean RGB is kept per
 *      frame for the hard-cut and colour-wash checks below.
 *
 *   2. Eight hue families (red, orange, yellow, green, cyan, blue, purple,
 *      magenta), mapped from the 36 fine bins. Within each shot (split at cuts
 *      and dissolves, plus a built-in whole-frame jump guard when called
 *      without cut indices), each family is scanned for runs where a single
 *      connected component reaches at least `minArea` (~0.3% of the frame) and
 *      stays for at least `minSec` (2.5 s, rejecting flashes under ~2 s, with
 *      brief dips up to `maxGapSec` bridged).
 *
 *   3. Six rejections — what is NOT a small arrival:
 *      - Hard cut's new scene: an arrival needs at least `beforeSec` (3 s) of
 *        clean history inside the same shot before onset, so anything present
 *        when a shot begins is the new scene, not an arrival. Even when the
 *        upstream cut reader misses a cut (for instance a dim macro shot cutting
 *        to another dim shot where global luma and histogram changes stay under
 *        hardCuts' bars), `isSceneCutAtOnset` checks that the REST of the
 *        picture (outside the arriving blob's own mask on a 40x22 RGB
 *        thumbnail) carries on across onset: it compares the outside jump
 *        against both the outside picture's own above-black light (`cutRelLight`)
 *        and how much the outside picture normally changes over the same
 *        interval (`cutOver`). A missed dim cut jumps sharply on both, while a
 *        real dye drop landing in fast-moving liquid has a ratio near 1x
 *        because the liquid outside keeps moving at its normal pace.
 *      - Thing already present moving around: during that before-window, the
 *        arriving hue family must hold under `beforeMax` (0.1% of the frame at
 *        the median), so a spot already on screen and drifting around fails.
 *      - Brief flash: runs shorter than `minSec` (2.5 s) are dropped.
 *      - Grain or codec colour noise in the dark: killed by 2x2 + 3x3 smoothing,
 *        `minChroma`, connected-area `minArea`, and `minSec` persistence.
 *      - Small thing drifting in hue across a family's border: from onset, the
 *        blob is tracked backwards through the before-window using a widened
 *        hue band (`±driftDeg` around the blob's own hue). If a comparable
 *        connected component already existed there in an adjacent hue (outside
 *        the arriving family) for at least `driftSec` (1.5 s), it is a colour
 *        drift across a border, not a colour coming from nothing.
 *      - Lamp's colour wash over the whole frame: rejected if the arriving hue
 *        grows past `maxShare` (25% of the frame), spans most of both axes
 *        diffusely (low local concentration), or shifts `washBlocks` (60%) of
 *        the outside 8x6 blocks in both the arriving hue's zero-mean chroma
 *        direction and its positive light channels (`washShift`, 0.04). Checking
 *        the positive light channels too stops another colour leaving (e.g. red
 *        retreating to black, which raises B - mean(RGB) even as B falls) from
 *        looking like a blue lamp turning on.
 */

import { defineWeights } from './watchweights.mjs';

export const arriveWeights = defineWeights('arrive', {
  minSat: 0.28,
  minVal: 0.15,
  minChroma: 0.10,
  beforeSec: 3.0,
  beforeMax: 0.001,
  minArea: 0.0025,
  maxShare: 0.25,
  minSec: 2.5,
  maxGapSec: 0.6,
  driftDeg: 50,
  driftSec: 1.5,
  washShift: 0.04,
  washBlocks: 0.6,
  minLocalShare: 0.35,
  cutRelLight: 0.22,
  cutOver: 3.0,
}, 'small colour arrivals that come from nothing and stay (watcharrive.mjs)');
export const ARRIVE = arriveWeights.defaults;

// Eight everyday hue families matching watch.mjs's palette names, each a set
// of 10-degree bins (bin b covers [10b, 10b+10) degrees).
export const HUE_FAMILIES = Object.freeze([
  { name: 'red', bins: [33, 34, 35, 0, 1] },
  { name: 'orange', bins: [2, 3, 4] },
  { name: 'yellow', bins: [5, 6] },
  { name: 'green', bins: [7, 8, 9, 10, 11, 12, 13, 14, 15] },
  { name: 'cyan', bins: [16, 17, 18, 19] },
  { name: 'blue', bins: [20, 21, 22, 23, 24, 25] },
  { name: 'purple', bins: [26, 27, 28] },
  { name: 'magenta', bins: [29, 30, 31, 32] },
]);

const BIN_TO_FAM = new Uint8Array(36);
HUE_FAMILIES.forEach((f, fi) => { for (const b of f.bins) BIN_TO_FAM[b] = fi; });
const FAM_COUNT = HUE_FAMILIES.length;

// Coarse grid for lamp-wash and fallback cut detection: 8x6 = 48 blocks.
const GX = 8, GY = 6, GN = GX * GY;
// Compact RGB thumbnail for outside-of-blob onset continuity (40x22 = 880
// cells, ~2.6 KB a sample): fine enough that an arrival interleaved with other
// shapes (e.g. gold streaks beside blue streaks on one side of a dark frame)
// leaves the other shapes outside the blob's mask instead of swallowing them in
// a padded bounding box.
const TX = 40, TY = 22;
// 3x3 place names, matching watchdesign.mjs's thirdNames.
const PLACES = ['top left', 'top', 'top right', 'left', 'centre', 'right', 'bottom left', 'bottom', 'bottom right'];

const r2 = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const quant = (a, p) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
};
const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** Frame coordinates (x, y in 0..1) in plain words on a 3x3 grid. */
export function placeWords(x, y) {
  const ix = x < 1 / 3 ? 0 : x > 2 / 3 ? 2 : 1;
  const iy = y < 1 / 3 ? 0 : y > 2 / 3 ? 2 : 1;
  return PLACES[iy * 3 + ix];
}

/** Create a running accumulator for `arriveFrame` and `arriveRead`. */
export function arriveAcc() {
  return { frames: [], gw: 0, gh: 0, tw: 0, th: 0, scratch: {} };
}

/**
 * Process one RGB24 sample frame (`px`, WxH) into the accumulator.
 * Keeps a compact 36-bin (10-degree) denoised hue map on a half-size grid
 * (~160x90 for 320x180), per-family counts, an 8x6 mean-RGB grid, and a
 * 40x22 RGB thumbnail for the outside-of-blob scene-continuity check.
 */
export function arriveFrame(px, W, H, acc, { mask = null, skip = false, t = null } = {}, w = arriveWeights()) {
  const gw = W >= 160 ? W >> 1 : W, gh = H >= 90 ? H >> 1 : H, n = gw * gh;
  const tw = Math.min(TX, gw), th = Math.min(TY, gh);
  const stepX = W >= 160 ? 2 : 1, stepY = H >= 90 ? 2 : 1;
  acc.gw = gw; acc.gh = gh; acc.tw = tw; acc.th = th;
  if (skip || gw < 8 || gh < 4) {
    acc.frames.push({ skip: true, t, map: null, fam: new Float32Array(FAM_COUNT), grid: null, thumb: null, valid: 0 });
    return;
  }
  const sc = acc.scratch;
  if (sc.n !== n) {
    sc.n = n;
    sc.r = new Float32Array(n); sc.g = new Float32Array(n); sc.b = new Float32Array(n);
    sc.sr = new Float32Array(n); sc.sg = new Float32Array(n); sc.sb = new Float32Array(n);
    sc.ok = new Uint8Array(n);
  }
  const { r: R, g: G, b: B, sr, sg, sb, ok } = sc;
  // 2x2 box average (or 1x1 on small frames), respecting any overlay mask.
  let valid = 0;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let cr = 0, cg = 0, cb = 0, k = 0;
      const y0 = y * stepY, x0 = x * stepX;
      for (let dy = 0; dy < stepY; dy++) for (let dx = 0; dx < stepX; dx++) {
        const p = (y0 + dy) * W + (x0 + dx);
        if (mask?.[p]) continue;
        const i = p * 3;
        cr += px[i]; cg += px[i + 1]; cb += px[i + 2]; k++;
      }
      const q = y * gw + x;
      if (k) { const inv = 1 / (k * 255); R[q] = cr * inv; G[q] = cg * inv; B[q] = cb * inv; ok[q] = 1; valid++; }
      else { R[q] = G[q] = B[q] = 0; ok[q] = 0; }
    }
  }
  // 8x6 mean RGB grid for the lamp-wash and fallback cut checks.
  const grid = new Float32Array(GN * 3), gcnt = new Uint32Array(GN);
  for (let y = 0; y < gh; y++) {
    const gy = Math.min(GY - 1, Math.floor((y * GY) / gh));
    for (let x = 0; x < gw; x++) {
      const q = y * gw + x;
      if (!ok[q]) continue;
      const gx = Math.min(GX - 1, Math.floor((x * GX) / gw)), gi = (gy * GX + gx) * 3;
      grid[gi] += R[q]; grid[gi + 1] += G[q]; grid[gi + 2] += B[q];
      gcnt[gy * GX + gx]++;
    }
  }
  for (let i = 0; i < GN; i++) if (gcnt[i]) { const inv = 1 / gcnt[i]; grid[i * 3] *= inv; grid[i * 3 + 1] *= inv; grid[i * 3 + 2] *= inv; }

  // Compact 40x22 RGB thumbnail (Uint8) for outside-of-blob scene continuity.
  const tn = tw * th;
  const tsum = new Float64Array(tn * 3), tcnt = new Uint32Array(tn);
  for (let y = 0; y < gh; y++) {
    const ty = Math.min(th - 1, Math.floor((y * th) / gh));
    for (let x = 0; x < gw; x++) {
      const q = y * gw + x;
      if (!ok[q]) continue;
      const tx = Math.min(tw - 1, Math.floor((x * tw) / gw)), ti = (ty * tw + tx) * 3;
      tsum[ti] += R[q]; tsum[ti + 1] += G[q]; tsum[ti + 2] += B[q];
      tcnt[ty * tw + tx]++;
    }
  }
  const thumb = new Uint8Array(tn * 3);
  for (let i = 0; i < tn; i++) if (tcnt[i]) {
    const s = 255 / tcnt[i];
    thumb[i * 3] = Math.round(tsum[i * 3] * s);
    thumb[i * 3 + 1] = Math.round(tsum[i * 3 + 1] * s);
    thumb[i * 3 + 2] = Math.round(tsum[i * 3 + 2] * s);
  }

  // 3x3 box smooth on the working grid: kills residual pixel grain and 2x2
  // codec chroma noise while keeping a 0.3% blob (~7 cells wide) solid.
  for (let y = 0; y < gh; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y + 1 < gh ? y + 1 : gh - 1;
    for (let x = 0; x < gw; x++) {
      const q = y * gw + x;
      if (!ok[q]) { sr[q] = sg[q] = sb[q] = 0; continue; }
      const xm = x > 0 ? x - 1 : 0, xp = x + 1 < gw ? x + 1 : gw - 1;
      let ar = 0, ag = 0, ab = 0, k = 0;
      for (const yy of [ym, y, yp]) {
        const row = yy * gw;
        for (const xx of [xm, x, xp]) {
          const p = row + xx;
          if (ok[p]) { ar += R[p]; ag += G[p]; ab += B[p]; k++; }
        }
      }
      const inv = 1 / k;
      sr[q] = ar * inv; sg[q] = ag * inv; sb[q] = ab * inv;
    }
  }

  // Classify each cell into a 10-degree hue bin (0..35) or uncoloured (255).
  const map = new Uint8Array(n).fill(255);
  const fam = new Float32Array(FAM_COUNT);
  const den = Math.max(1, valid);
  for (let q = 0; q < n; q++) {
    if (!ok[q]) continue;
    const r = sr[q], g = sg[q], b = sb[q];
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const chroma = mx - mn;
    if (mx < w.minVal || chroma < w.minChroma || chroma / mx < w.minSat) continue;
    let h = mx === r ? ((g - b) / chroma) % 6 : mx === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    h = (h * 60 + 360) % 360;
    const bin = Math.floor(h / 10) % 36;
    map[q] = bin;
    fam[BIN_TO_FAM[bin]]++;
  }
  for (let fi = 0; fi < FAM_COUNT; fi++) fam[fi] /= den;
  acc.frames.push({ skip: false, t, map, fam, grid, thumb, valid: den });
}

/**
 * Connected components (8-connected) on `map` (gw x gh) of cells whose 10-deg
 * bin passes `binMask[bin] === 1`. Returns components sorted largest first:
 * { area (fraction of valid cells), count, cx, cy, x0, x1, y0, y1, hue, outShare }.
 * `outMask` (optional) marks bins OUTSIDE the arriving family, so `outShare`
 * says how much of the component lies in an adjacent hue.
 */
function components(map, gw, gh, valid, binMask, outMask = null) {
  const n = gw * gh;
  const seen = new Uint8Array(n);
  const qx = new Int32Array(n), qy = new Int32Array(n);
  const out = [];
  for (let y = 0; y < gh; y++) {
    const row = y * gw;
    for (let x = 0; x < gw; x++) {
      const p0 = row + x;
      if (seen[p0]) continue;
      const b0 = map[p0];
      if (b0 === 255 || !binMask[b0]) continue;
      let head = 0, tail = 0;
      seen[p0] = 1; qx[tail] = x; qy[tail] = y; tail++;
      let sx = 0, sy = 0, x0 = x, x1 = x, y0 = y, y1 = y, hx = 0, hy = 0, outCnt = 0;
      while (head < tail) {
        const cx = qx[head], cy = qy[head]; head++;
        const p = cy * gw + cx, b = map[p];
        sx += cx + 0.5; sy += cy + 0.5;
        if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
        const rad = ((b * 10 + 5) * Math.PI) / 180;
        hx += Math.cos(rad); hy += Math.sin(rad);
        if (outMask && outMask[b]) outCnt++;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= gh) continue;
          const nrow = ny * gw;
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= gw) continue;
            const np = nrow + nx;
            if (seen[np]) continue;
            const nb = map[np];
            if (nb !== 255 && binMask[nb]) { seen[np] = 1; qx[tail] = nx; qy[tail] = ny; tail++; }
          }
        }
      }
      const hue = (((Math.atan2(hy, hx) * 180) / Math.PI) + 360) % 360;
      out.push({
        count: tail, area: tail / valid,
        cx: sx / tail / gw, cy: sy / tail / gh,
        x0: x0 / gw, x1: (x1 + 1) / gw, y0: y0 / gh, y1: (y1 + 1) / gh,
        hue, outShare: outCnt / tail,
      });
    }
  }
  out.sort((a, b) => b.count - a.count);
  return out;
}

/**
 * Fallback whole-frame cut detection on the 8x6 RGB grids when `arriveRead`
 * is called standalone without cut indices from watch.mjs. A hard cut moves
 * most of the frame at once (> 0.12 mean L1 RGB step and > 4x the local
 * median + 0.04); a small arrival (0.3% to 10% of the frame) moves at most
 * ~0.05 and never fires it.
 */
function fallbackCuts(frames, rate) {
  const n = frames.length;
  const diff = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const a = frames[k - 1].grid, b = frames[k].grid;
    if (!a || !b) continue;
    let s = 0;
    for (let i = 0; i < GN * 3; i++) s += Math.abs(a[i] - b[i]);
    diff[k] = s / (GN * 3);
  }
  const win = Math.max(3, Math.round(0.6 * rate)), out = new Set();
  for (let k = 1; k < n; k++) {
    if (diff[k] <= 0.12) continue;
    const near = [];
    for (let j = Math.max(1, k - win); j <= Math.min(n - 1, k + win); j++) if (j !== k && frames[j].grid && frames[j - 1].grid) near.push(diff[j]);
    const med = quant(near, 0.5);
    if (diff[k] > 4 * med + 0.04) out.add(k);
  }
  return out;
}

/**
 * Check if a candidate arrival at `k0` is actually an existing small object
 * drifting in hue across the family's border: track the blob backwards from
 * `(cx0, cy0)` and `hue0` through `[s0, k0)` using bins within `±driftDeg` of
 * the tracked hue. Returns true if it tracks back in adjacent (outside-family)
 * hues for at least `w.driftSec`.
 */
function isHueDrift(frames, gw, gh, famMask, s0, k0, onsetComp, rate, w) {
  const backLimit = Math.max(s0, k0 - Math.round(Math.max(w.beforeSec, w.driftSec + 2) * rate));
  let cx = onsetComp.cx, cy = onsetComp.cy, hue = onsetComp.hue, area = onsetComp.area;
  const maxStep = Math.max(0.08, 0.35 / rate); // allows motion up to 35% of frame width/s
  let adjFrames = 0, misses = 0;
  const outMask = new Uint8Array(36);
  for (let b = 0; b < 36; b++) outMask[b] = famMask[b] ? 0 : 1;
  for (let k = k0 - 1; k >= backLimit; k--) {
    const fr = frames[k];
    if (fr.skip || !fr.map) { misses++; if (misses > 2) break; continue; }
    const bandMask = new Uint8Array(36);
    for (let b = 0; b < 36; b++) if (angDiff(b * 10 + 5, hue) <= w.driftDeg) bandMask[b] = 1;
    const comps = components(fr.map, gw, gh, fr.valid, bandMask, outMask);
    // Match a comparable isolated component near the tracked position.
    const areaCap = Math.max(0.10, 6 * area);
    const areaFloor = Math.max(w.minArea * 0.25, 0.2 * area);
    let best = null, bestD = Infinity;
    for (const c of comps) {
      if (c.area < areaFloor || c.area > areaCap) continue;
      const d = Math.hypot(c.cx - cx, c.cy - cy);
      if (d <= maxStep * (misses + 1) && d < bestD) { best = c; bestD = d; }
    }
    if (best) {
      misses = 0;
      cx = best.cx; cy = best.cy; hue = best.hue; area = best.area;
      if (best.outShare >= 0.5) adjFrames++;
    } else {
      // If the drifting blob touched or overlapped a larger region of its
      // prior hue (for example a red blob drifting into orange across a red
      // background), its connected component merges with that background.
      // Check whether the blob's own spot around (cx, cy) already held
      // adjacent-hue pixels (outside family F, within ±driftDeg).
      const rad = Math.max(3, Math.sqrt((area * gw * gh) / Math.PI) * 1.4);
      const px = cx * gw, py = cy * gh;
      const x0 = Math.max(0, Math.floor(px - rad)), x1 = Math.min(gw - 1, Math.ceil(px + rad));
      const y0 = Math.max(0, Math.floor(py - rad)), y1 = Math.min(gh - 1, Math.ceil(py + rad));
      let disc = 0, adj = 0, band = 0, sx = 0, sy = 0, hx = 0, hy = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (Math.hypot(x + 0.5 - px, y + 0.5 - py) > rad) continue;
        disc++;
        const b = fr.map[y * gw + x];
        if (b !== 255 && bandMask[b]) {
          band++;
          if (outMask[b]) {
            adj++;
            sx += x + 0.5; sy += y + 0.5;
            const a = ((b * 10 + 5) * Math.PI) / 180;
            hx += Math.cos(a); hy += Math.sin(a);
          }
        }
      }
      if (disc > 0 && adj / disc >= 0.35) {
        misses = 0;
        hue = (((Math.atan2(hy, hx) * 180) / Math.PI) + 360) % 360;
        // Nudge position gently toward the local adjacent-hue centroid.
        cx = 0.5 * cx + 0.5 * (sx / adj / gw);
        cy = 0.5 * cy + 0.5 * (sy / adj / gh);
        adjFrames++;
      } else if (disc > 0 && band / disc >= 0.35) {
        misses = 0;
      } else {
        misses++;
        if (misses > 1) break;
      }
    }
    if (adjFrames / rate >= w.driftSec - 1e-6) return true;
  }
  return false;
}

/**
 * Check if a candidate arrival is a whole-frame lamp colour wash: compare the
 * 8x6 mean-RGB blocks OUTSIDE the arriving component's bounding box between
 * the before-window and the arrival run. A coloured lamp washing over the
 * frame shifts most outside blocks coherently along ONE chromatic direction
 * (the lamp's own colour, even when it mixes with the background to create a
 * third hue such as blue lamp + red take -> magenta) AND brightens those
 * positive colour channels (so another colour fading to black is not mistaken
 * for a lamp turning on).
 */
function isColourWash(frames, s0, k0, k1, hueDeg, bbox, rate, w) {
  const bStart = Math.max(s0, k0 - Math.round(w.beforeSec * rate));
  const bEnd = Math.max(bStart + 1, k0 - Math.round(0.5 * rate));
  const before = new Float64Array(GN * 3); let bn = 0;
  for (let k = bStart; k < bEnd; k++) {
    const g = frames[k].grid;
    if (!g) continue;
    for (let i = 0; i < GN * 3; i++) before[i] += g[i];
    bn++;
  }
  const during = new Float64Array(GN * 3); let dn = 0;
  for (let k = k0; k <= k1; k++) {
    const g = frames[k].grid;
    if (!g) continue;
    for (let i = 0; i < GN * 3; i++) during[i] += g[i];
    dn++;
  }
  if (!bn || !dn) return false;
  // Expand the arrival's bounding box by one coarse cell so the dye's own
  // halo does not count as an outside block.
  const padX = 1 / GX, padY = 1 / GY;
  const deltas = [];
  for (let gy = 0; gy < GY; gy++) {
    const yMid = (gy + 0.5) / GY;
    for (let gx = 0; gx < GX; gx++) {
      const xMid = (gx + 0.5) / GX;
      if (xMid >= bbox.x0 - padX && xMid <= bbox.x1 + padX && yMid >= bbox.y0 - padY && yMid <= bbox.y1 + padY) continue;
      const i = (gy * GX + gx) * 3;
      deltas.push([during[i] / dn - before[i] / bn, during[i + 1] / dn - before[i + 1] / bn, during[i + 2] / dn - before[i + 2] / bn]);
    }
  }
  if (deltas.length < 6) return false;
  // Coherent wash direction: the median RGB shift of the outside blocks.
  const mdr = quant(deltas.map(d => d[0]), 0.5);
  const mdg = quant(deltas.map(d => d[1]), 0.5);
  const mdb = quant(deltas.map(d => d[2]), 0.5);
  const mm = (mdr + mdg + mdb) / 3;
  const mc = [mdr - mm, mdg - mm, mdb - mm];
  const mcNorm = Math.hypot(mc[0], mc[1], mc[2]);
  if (mcNorm < w.washShift) return false;
  const u = [mc[0] / mcNorm, mc[1] / mcNorm, mc[2] / mcNorm];
  const pos = [Math.max(0, mc[0]), Math.max(0, mc[1]), Math.max(0, mc[2])];
  const pSum = pos[0] + pos[1] + pos[2];
  if (pSum <= 1e-6) return false;
  const cpos = [pos[0] / pSum, pos[1] / pSum, pos[2] / pSum];
  let shifted = 0;
  for (const [dr, dg, db] of deltas) {
    const chromaProj = dr * u[0] + dg * u[1] + db * u[2];
    const lightProj = dr * cpos[0] + dg * cpos[1] + db * cpos[2];
    if (chromaProj >= w.washShift && lightProj >= w.washShift) shifted++;
  }
  return shifted / deltas.length >= w.washBlocks;
}

/**
 * At a real arrival's onset, the REST of the picture carries on; at a missed
 * cut (for instance a dim scene cutting to another dim scene whose global jump
 * stays under hardCuts' bar), the outside of the arriving blob changes
 * discontinuously.
 *
 * On the 40x22 RGB thumbnails, mask out only the cells belonging to the
 * arriving hue family during its first ~0.5 s (dilated by 1 cell so its soft
 * edge does not leak, while leaving other shapes beside or interleaved with
 * it outside the mask). Across onset (testing both a 1-sample step for crisp
 * cuts and a ~0.5 s step for 2-sample blends), compare the outside change:
 *   1. relative to the outside picture's own light above the near-black floor
 *      (so dim scenes with a lifted black background still show their true
 *      fractional change, while pitch-black noise stays under the floor);
 *   2. relative to the median outside change over the same interval in the
 *      surrounding shot (so a real dye drop landing in fast-moving liquid
 *      reads ~1x and passes, while a missed cut spikes well above `cutOver`).
 */
function isSceneCutAtOnset(frames, sa, sb, onsetK, k0, k1, famMask, gw, gh, tw, th, rate, w) {
  const tn = tw * th;
  if (tn < 16) return false;
  // Build the blob's own exclusion mask on the tw x th grid over onset..onset+0.5s.
  const rawMask = new Uint8Array(tn);
  const maskEnd = Math.min(k1, k0 + Math.max(1, Math.round(0.5 * rate)));
  for (let j = onsetK; j <= maskEnd; j++) {
    const map = frames[j]?.map;
    if (!map) continue;
    for (let y = 0; y < gh; y++) {
      const ty = Math.min(th - 1, Math.floor((y * th) / gh)), row = y * gw;
      for (let x = 0; x < gw; x++) {
        const b = map[row + x];
        if (b !== 255 && famMask[b]) rawMask[ty * tw + Math.min(tw - 1, Math.floor((x * tw) / gw))] = 1;
      }
    }
  }
  // Dilate by 1 thumbnail cell (~2.5% of width) so soft dye rims do not leak.
  const excl = new Uint8Array(tn);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    if (!rawMask[y * tw + x]) continue;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= th) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < tw) excl[ny * tw + nx] = 1;
      }
    }
  }
  const outIdx = [];
  for (let i = 0; i < tn; i++) if (!excl[i]) outIdx.push(i);
  if (outIdx.length < Math.max(8, tn * 0.2)) return false;

  const outDiff = (a, b) => {
    const ta = frames[a]?.thumb, tb = frames[b]?.thumb;
    if (!ta || !tb) return null;
    let s = 0;
    for (let q = 0; q < outIdx.length; q++) {
      const i = outIdx[q] * 3;
      s += Math.abs(tb[i] - ta[i]) + Math.abs(tb[i + 1] - ta[i + 1]) + Math.abs(tb[i + 2] - ta[i + 2]);
    }
    return s / (outIdx.length * 3 * 255);
  };
  const outLight = (a, b) => {
    const ta = frames[a]?.thumb, tb = frames[b]?.thumb;
    if (!ta || !tb) return 0.02;
    const la = new Float64Array(outIdx.length), lb = new Float64Array(outIdx.length);
    for (let q = 0; q < outIdx.length; q++) {
      const i = outIdx[q] * 3;
      la[q] = (ta[i] + ta[i + 1] + ta[i + 2]) / (3 * 255);
      lb[q] = (tb[i] + tb[i + 1] + tb[i + 2]) / (3 * 255);
    }
    // Subtract a near-black floor (capped at 0.10 so bright flat frames keep
    // their true brightness) so dim scenes on black or lifted-black grounds
    // are measured against their own lit light.
    const flA = Math.min(0.10, quant(la, 0.1)), flB = Math.min(0.10, quant(lb, 0.1));
    let saL = 0, sbL = 0;
    for (let q = 0; q < outIdx.length; q++) {
      if (la[q] > flA) saL += la[q] - flA;
      if (lb[q] > flB) sbL += lb[q] - flB;
    }
    return Math.max(0.02, 0.5 * (saL + sbL) / outIdx.length);
  };

  const win = Math.max(Math.round(w.beforeSec * rate), Math.round(4 * rate));
  const halfLag = Math.max(2, Math.round(0.5 * rate));
  const lags = halfLag > 1 ? [1, halfLag] : [1];
  for (const lag of lags) {
    const pLo = Math.max(sa + lag, onsetK - 1);
    const pHi = Math.min(sb - 1, k0 + lag - 1);
    let bestJump = 0, bestK = -1;
    for (let k = pLo; k <= pHi; k++) {
      const d = outDiff(k - lag, k);
      if (d != null && d > bestJump) { bestJump = d; bestK = k; }
    }
    if (bestK < 0) continue;
    const light = outLight(bestK - lag, bestK);
    const relLight = bestJump / light;
    if (relLight < w.cutRelLight) continue;
    // Normal outside change over the same interval `lag` in the surrounding
    // shot, excluding pairs that straddle the onset transition window.
    const nLo = Math.max(sa + lag, onsetK - win);
    const nHi = Math.min(sb - 1, k0 + win);
    const norms = [];
    for (let j = nLo; j <= nHi; j++) {
      // Skip any pair [j - lag, j] that crosses [onsetK - 1, k0].
      if (j >= onsetK - 1 && j - lag <= k0) continue;
      const d = outDiff(j - lag, j);
      if (d != null) norms.push(d);
    }
    if (norms.length < 2) continue;
    const normal = quant(norms, 0.5);
    const spike = bestJump / Math.max(0.002, normal);
    if (spike >= w.cutOver) return true;
  }
  return false;
}

/**
 * Read small colour arrivals from the accumulated frames.
 * `rate` samples/s, `from` clip start time, `cuts` optional cut sample indices,
 * `rows` optional watch.mjs rows (providing `.t`, `.cut`, `.fade`, `.title`).
 * Returns { span, arrivals, lines }, or null when too short to tell.
 */
export function arriveRead(acc, { rate, from = 0, cuts = null, rows = null } = {}, w = arriveWeights()) {
  const frames = acc?.frames ?? [], n = frames.length;
  if (n < 8 || !(rate > 0)) return null;
  const span = n / rate;
  const minSpan = w.beforeSec + w.minSec;
  if (span < minSpan - 1e-6) {
    const res = { span: r2(span), arrivals: [], tooShort: true };
    res.lines = arriveLines(res, w);
    return res;
  }
  const timeOf = k => (rows?.[k]?.t ?? frames[k]?.t ?? (from + k / rate));
  const endTime = rows?.length ? rows.at(-1).t + 1 / rate : (frames.at(-1)?.t != null ? frames.at(-1).t + 1 / rate : from + span);

  // Build shot boundaries: cuts/fades from watch.mjs plus fallback whole-frame
  // jump detection when called standalone without cuts.
  const isCut = new Uint8Array(n), isFade = new Uint8Array(n);
  if (cuts) for (const k of cuts) if (k > 0 && k < n) isCut[k] = 1;
  if (rows) for (let k = 0; k < n; k++) {
    if (rows[k].cut && k > 0) isCut[k] = 1;
    if (rows[k].fade) isFade[k] = 1;
  }
  if (!cuts && !rows) {
    for (const k of fallbackCuts(frames, rate)) isCut[k] = 1;
  }
  // Split into contiguous non-fade shots [s0, s1).
  const shots = [];
  let s0 = 0;
  for (let k = 0; k < n; k++) {
    if (isFade[k]) {
      if (k > s0) shots.push([s0, k]);
      while (k < n && isFade[k]) k++;
      s0 = k;
      k--;
    } else if (k > s0 && isCut[k]) {
      shots.push([s0, k]);
      s0 = k;
    }
  }
  if (s0 < n) shots.push([s0, n]);

  const beforeFrames = Math.max(2, Math.round(w.beforeSec * rate));
  const maxGapFrames = Math.max(1, Math.round(w.maxGapSec * rate));
  const raw = [];

  for (const [sa, sb] of shots) {
    if ((sb - sa) / rate < minSpan - 1e-6) continue;
    for (let fi = 0; fi < FAM_COUNT; fi++) {
      // Quick pre-check: does this family ever reach minArea in this shot?
      let anyHit = false;
      for (let k = sa + beforeFrames; k < sb; k++) {
        if (!frames[k].skip && frames[k].fam[fi] >= w.minArea) { anyHit = true; break; }
      }
      if (!anyHit) continue;

      const famMask = new Uint8Array(36);
      for (const b of HUE_FAMILIES[fi].bins) famMask[b] = 1;

      // Scan runs where total family share >= minArea (bridging short dips up to maxGapFrames).
      let k = sa + beforeFrames;
      while (k < sb) {
        if (frames[k].skip || frames[k].fam[fi] < w.minArea) { k++; continue; }
        const runStart = k;
        let lastOn = k, gap = 0;
        while (k < sb) {
          if (!frames[k].skip && frames[k].fam[fi] >= w.minArea) { lastOn = k; gap = 0; }
          else { gap++; if (gap > maxGapFrames) break; }
          k++;
        }
        const runEnd = lastOn;
        if ((runEnd - runStart + 1) / rate < w.minSec - 1e-6) continue;

        // Check clean before-window inside the same shot. Allow up to 0.5 s of
        // onset ramp right before runStart so a slow fade-in still passes.
        const rampFrames = Math.min(Math.round(0.5 * rate), Math.floor(beforeFrames / 3));
        const bLo = Math.max(sa, runStart - beforeFrames);
        const bHi = Math.max(bLo + 1, runStart - rampFrames);
        const beforeVals = [];
        for (let j = bLo; j < bHi; j++) if (!frames[j].skip) beforeVals.push(frames[j].fam[fi]);
        if (beforeVals.length < Math.max(2, (beforeFrames - rampFrames) * 0.5)) continue;
        if (quant(beforeVals, 0.5) > w.beforeMax || quant(beforeVals, 0.9) > w.beforeMax * 2.5) continue;

        // Connected-component analysis across the run.
        const active = [];
        let maxFamShare = 0;
        for (let j = runStart; j <= runEnd; j++) {
          const fr = frames[j];
          if (fr.skip || !fr.map) continue;
          if (fr.fam[fi] > maxFamShare) maxFamShare = fr.fam[fi];
          if (fr.fam[fi] < w.minArea) continue;
          const comps = components(fr.map, acc.gw, acc.gh, fr.valid, famMask);
          if (!comps.length || comps[0].area < w.minArea) continue;
          const top = comps[0];
          active.push({ k: j, comp: top, localShare: top.area / Math.max(1e-9, fr.fam[fi]), famShare: fr.fam[fi] });
        }
        if (!active.length) continue;

        // Split `active` into sub-runs bridged by at most maxGapFrames so that
        // disconnected noise frames do not fuse into a fake sustained arrival.
        const subRuns = [];
        let cur = [active[0]];
        for (let i = 1; i < active.length; i++) {
          if (active[i].k - active[i - 1].k <= maxGapFrames + 1) cur.push(active[i]);
          else { subRuns.push(cur); cur = [active[i]]; }
        }
        subRuns.push(cur);

        for (const sub of subRuns) {
          const k0 = sub[0].k, k1 = sub.at(-1).k;
          const dur = (k1 - k0 + 1) / rate;
          if (dur < w.minSec - 1e-6) continue;
          // At least 75% of the run's samples must actually hold a qualifying component.
          if (sub.length / (k1 - k0 + 1) < 0.75) continue;

          // Whole-frame / wash size and localisation gates.
          const peakItem = sub.reduce((a, b) => (b.comp.area > a.comp.area ? b : a));
          const maxSubFam = Math.max(...sub.map(x => x.famShare));
          if (peakItem.comp.area > w.maxShare || maxSubFam > w.maxShare) continue;
          const medLocal = quant(sub.map(x => x.localShare), 0.5);
          if (medLocal < w.minLocalShare) continue;

          // Spatial extent gate: a diffuse wash covering >75% of both width
          // and height is not a small localised arrival.
          const medW = quant(sub.map(x => x.comp.x1 - x.comp.x0), 0.5);
          const medH = quant(sub.map(x => x.comp.y1 - x.comp.y0), 0.5);
          if (medW > 0.75 && medH > 0.75) continue;

          // Check hue drift across a family border (backwards tracking from onset).
          if (isHueDrift(frames, acc.gw, acc.gh, famMask, sa, k0, sub[0].comp, rate, w)) continue;

          // Aggregate bounding box across the run for the outside-blocks wash check.
          const bbox = {
            x0: Math.min(...sub.map(x => x.comp.x0)), x1: Math.max(...sub.map(x => x.comp.x1)),
            y0: Math.min(...sub.map(x => x.comp.y0)), y1: Math.max(...sub.map(x => x.comp.y1)),
          };
          // Circular mean hue across the run.
          let hx = 0, hy = 0;
          for (const x of sub) { const a = (x.comp.hue * Math.PI) / 180; hx += Math.cos(a); hy += Math.sin(a); }
          const meanHue = (((Math.atan2(hy, hx) * 180) / Math.PI) + 360) % 360;

          if (isColourWash(frames, sa, k0, k1, meanHue, bbox, rate, w)) continue;

          // Walk onset back up to 1.5 s while a smaller seed of the same blob
          // (>= 25% of minArea) is already visible right there, so a gradual
          // fade-in reports when it began arriving, within 1 s.
          let onsetK = k0, ox = sub[0].comp.cx, oy = sub[0].comp.cy;
          const seedFloor = w.minArea * 0.25;
          for (let j = k0 - 1; j >= Math.max(sa, k0 - Math.round(1.5 * rate)); j--) {
            const fr = frames[j];
            if (fr.skip || !fr.map || fr.fam[fi] < seedFloor) break;
            const comps = components(fr.map, acc.gw, acc.gh, fr.valid, famMask);
            const hit = comps.find(c => c.area >= seedFloor && Math.hypot(c.cx - ox, c.cy - oy) <= 0.12);
            if (!hit) break;
            onsetK = j; ox = hit.cx; oy = hit.cy;
          }

          // Check that the rest of the picture carries on across onset: a
          // missed cut (including dim-to-dim scenes) changes the outside of
          // the blob sharply relative to both its own light and its normal pace.
          if (isSceneCutAtOnset(frames, sa, sb, onsetK, k0, k1, famMask, acc.gw, acc.gh, acc.tw, acc.th, rate, w)) continue;

          const medX = quant(sub.map(x => x.comp.cx), 0.5);
          const medY = quant(sub.map(x => x.comp.cy), 0.5);
          const tFrom = timeOf(onsetK);
          const tTo = k1 + 1 < n ? timeOf(k1 + 1) : endTime;
          const stayedToEnd = k1 >= n - 1 - Math.round(0.5 * rate);
          raw.push({
            colour: HUE_FAMILIES[fi].name,
            hue: Math.round(meanHue) % 360,
            from: r2(tFrom),
            to: r2(tTo),
            left: stayedToEnd ? null : r2(tTo),
            duration: r2(tTo - tFrom),
            peakShare: r3(peakItem.comp.area),
            peakAt: r2(timeOf(peakItem.k)),
            where: { x: r2(medX), y: r2(medY), place: placeWords(medX, medY) },
          });
        }
      }
    }
  }

  // Deduplicate arrivals that straddle a hue-family border at the same time
  // and place (keep the larger peakShare).
  raw.sort((a, b) => b.peakShare - a.peakShare);
  const arrivals = [];
  for (const a of raw) {
    const dup = arrivals.find(b =>
      Math.abs(a.from - b.from) <= 2.0 &&
      Math.hypot(a.where.x - b.where.x, a.where.y - b.where.y) <= 0.15 &&
      angDiff(a.hue, b.hue) <= 45);
    if (!dup) arrivals.push(a);
  }
  arrivals.sort((a, b) => a.from - b.from || b.peakShare - a.peakShare);

  const res = { span: r2(span), arrivals };
  res.lines = arriveLines(res, w);
  return res;
}

/** Plain-language summary lines for the slow-changes section. */
export function arriveLines(r) {
  if (!r) return [];
  if (r.tooShort) return [];
  if (!r.arrivals?.length) return ['- small arrivals: none'];
  const fmtPct = s => `${(s * 100).toFixed(s < 0.1 ? 1 : 0)}%`;
  return [
    '- small arrivals (a new colour coming from nothing and staying):',
    ...r.arrivals.map(a => `  - ${stamp(a.from)}: ${a.colour}, grew to ${fmtPct(a.peakShare)} of the frame, ${a.where.place} (${a.where.x.toFixed(2)} across, ${a.where.y.toFixed(2)} down), ${a.left == null ? 'stayed to the end' : `left at ${stamp(a.left)}`}`),
  ];
}

/** For design.json: the read without its lines. */
export function arriveOut(r) {
  if (!r) return null;
  const { lines, ...rest } = r;
  return rest;
}
