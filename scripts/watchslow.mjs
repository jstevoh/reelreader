/**
 * Slow changes and the longest shifts, for the watch tool (scripts/watch.mjs,
 * PLAN R-275).
 *
 * What was asked: the owner, watching light shows, pointed out that some
 * visual changes happen quickly and some over time, "like an LFO" (the
 * low-frequency oscillator of a synthesiser, which sweeps a sound's filter or
 * level round and round over seconds), and wanted reelreader to follow the
 * slow ones too, up to changes in the "story". Until now nearly every read
 * worked from one sample to the next (motion, cuts, flow, swells). What went
 * over minutes was read in thirds (the Overall), from shot lengths (the
 * pace's sections, one section for any film without cuts) or from subtitles
 * (the script's arc). A one-take liquid show whose light breathed every
 * twenty seconds while its colour went from amber to blue and back had
 * nothing said about either.
 *
 * Five measures are followed, each already in watch.mjs's rows: light (mean
 * brightness), colour (the coloured share of the frame), hue (which of twelve
 * hues it is), motion (doublings of the change a second) and sound (dB).
 * Each has a `step`, a change of it a viewer would notice between two
 * stretches: 0.08 of brightness and 0.15 of coloured share are the Overall's
 * own bars for a drift; a doubling of motion, 6 dB of sound and a quarter of
 * the hue histogram's mass are set beside them. Everything below is in
 * steps, so five unlike measures can be held to one bar. Four questions:
 *
 *   1. Scales: how fast does each measure change? Its variance is split by
 *      two running means into fast (gone when smoothed over 2 s), medium (2
 *      to 10 s) and slow (what is left after 10 s). Only a measure that moves
 *      by a step or more is spoken of.
 *
 *   2. Drifts: does it go one way? A straight line through windows of the
 *      clip that explains DRIFT_FIT (0.8) of the variance and covers a step.
 *      0.8, because a clip that jumps once half-way, which is a change of
 *      chapter and not a drift, fits a line at exactly 0.75. Hue drifts by
 *      its angle, unwrapped, so red through yellow to green is one drift.
 *
 *   3. Cycles: does it come round again and again, as under an LFO? The
 *      measure is folded at each candidate period: laid out as one row a
 *      cycle, twelve phases across. Every cycle is then predicted from the
 *      mean of the *other* cycles, and `regularity` is the share of the
 *      variance that prediction explains. Why not the usual tallest peak of a
 *      spectrum: the slow wander of any footage has most of its power at its
 *      longest periods, so its spectrum always has a tall slow peak, and an
 *      eye finds two humps in anything. A wander's next hump does not come
 *      when the last ones say it should. Folding also takes any shape (a
 *      square, a saw), where a sine fit wants a sine. At least MIN_CYCLES (3)
 *      must fit. The bar falls with the number of cycles seen, because three
 *      agreeing by luck is common and ten is not; cycleBar says how it was
 *      set. Long clips are read in overlapping windows of 1 minute, 2
 *      minutes, 4 and so on as well as whole, since an LFO is often run for one
 *      passage. Measures with one period are told together, since a light
 *      that dims and a colour that goes with it are one move.
 *
 *   4. Chapters: where does the look change and stay changed? This is the
 *      nearest thing to a story that can be read with no words, cuts or
 *      model of what is in the picture. The clip's windows, all measures
 *      together, are cut into the runs that fit best (dynamic programming, as
 *      the pace's sections are), after the cycles found above are taken out:
 *      otherwise each half of a slow LFO is a chapter. Neighbours closer
 *      than CHAPTER_GAP, or closer than their own windows spread, are joined,
 *      which is what keeps a montage (every shot different, no stretch
 *      different from the next) one chapter. A chapter close to an earlier
 *      one takes its letter, so a show that comes home reads A B A. Each
 *      change says what changed, and whether at once, with a cut, or over how
 *      many seconds. A stretch that plays again later is named too (replayRead).
 *
 * What it cannot see: what any of it means. A chapter here is a change of
 * light, colour, form, lit area, motion or sound; a film can turn on one line with none of
 * them moving, and a grade can change with no turn in the story. The lines
 * say what changed and the agent (story.md) says what it was for.
 *
 * Form (PLAN R-276) is the sixth measure: how large the shapes on screen are,
 * in % of the frame's width, placed on a log2 scale so one step is a doubling.
 * The design read's own `scaleX` and `forms` jump around from sample to sample
 * (a single bright region splitting or crossing the frame's midpoint shifts
 * them abruptly) and depend on luminance alone, so a hue turn between two
 * colours of similar brightness changes the reading. Instead, `formFrame`
 * measures how much total spatial variance across all three RGB channels
 * survives successive blurs, normalised by the frame's own contrast. Why all
 * three channels: an affine shift or scaling of brightness or contrast cancels
 * out of the variance ratio exactly, and a hue rotation around the grey axis
 * is an orthogonal rotation in RGB, which preserves total RGB variance even
 * for isoluminant colour forms. Why start the ratio at a light blur (2x2
 * downsample plus a 2-pass 3x3 box blur, sigma about 2.4 full-res pixels,
 * ~0.75% of the width) and subtract an estimate of pixel-level white noise
 * from quiet 16x16 blocks: pixel grain and 2x2 codec noise lose nearly all of
 * their variance under that first blur while real forms down to ~2% of the
 * width survive it, and a flat frame with grain alone fails the contrast floor
 * and returns null rather than guessing a scale from noise. The blur scale at
 * which half of that denoised variance has vanished, corrected for the baseline
 * blur width, is proportional to the forms' diameter and steady from sample to
 * sample as shapes drift across the frame.
 *
 * Lit area (PLAN R-282) is the seventh measure: `1 - r.dark`, the share of the
 * frame's unmasked pixels at or above Y = 0.1, already recorded on every
 * watch.mjs sample row so it costs no extra decode. A projected disc shrinking
 * while its brightness rises to hold mean luminance steady leaves `light` flat
 * but drops `lit` steadily. Like `form`, it is omitted when rows carry no
 * finite `dark` values, so callers without that field behave unchanged. Its
 * step is 0.15, matching `colour`'s share of the frame.
 */

import { esc } from './watchreport.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The read's numbers, adjustable through the config's `weights.slow`
 * (scripts/watchweights.mjs, docs/weights.md).
 */
export const slowWeights = defineWeights('slow', {
  steps: { light: 0.08, colour: 0.15, hue: 0.25, motion: 1, sound: 6, form: 1, lit: 0.15 },
  form: { minContrast: 0.02 },
  scales: { fastSec: 2, slowSec: 10, minSec: 20 },
  drift: { fit: 0.8, minSteps: 1, hueDeg: 45 },
  cycle: { minSec: 2, minCycles: 3, barBase: 0.3, barPerCycle: 1.2, minSteps: 0.5, windowSec: 60, together: 0.08 },
  replay: { minSec: 30, windowSec: 20, lengthSec: 40, match: 0.85, minSteps: 0.15 },
  chapter: { minSpanSec: 30, minSec: 8, minShare: 0.05, penalty: 0.1, gap: 1, spread: 1.4, back: 0.75, home: 0.85, soundWeight: 0.5, motionWeight: 0.5, formWeight: 1, litWeight: 1, said: 0.75 },
}, 'slow drifts, repeating cycles and chapters of the look (watchslow.mjs)');
export const SLOW = slowWeights.defaults;

export const MEASURES = ['light', 'colour', 'hue', 'motion', 'sound', 'form', 'lit'];
const HUE_NAMES = ['red', 'orange', 'yellow', 'chartreuse', 'green', 'spring green', 'cyan', 'azure', 'blue', 'violet', 'magenta', 'rose'];
const PHASES = 12;         // cells across one folded cycle
const PER_PERIOD = 8;      // grid samples in the shortest period looked for
const FINE = 8;            // candidate frequencies per 1/length: the phase slips by under 1/8 of a cycle end to end
const TURN_IN = 0.4;
const CUT_TURNS = 0.75;    // of a period's turns with a cut at one phase: the period is the edit's
const HUE_FULL = 0.2;
const WINDOWS = 80;        // windows the chapters are cut from, at most

const mean = a => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };
const variance = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) ** 2; return a.length ? s / a.length : 0; };
const quant = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const r2 = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Gaps (null, NaN) filled along a straight line; null when over half is missing. */
function filled(a) {
  const ok = []; a.forEach((v, i) => { if (Number.isFinite(v)) ok.push(i); });
  if (ok.length < Math.max(2, a.length / 2)) return null;
  const out = Float64Array.from(a);
  for (let i = 0; i < ok[0]; i++) out[i] = a[ok[0]];
  for (let i = ok.at(-1) + 1; i < a.length; i++) out[i] = a[ok.at(-1)];
  for (let q = 1; q < ok.length; q++) for (let i = ok[q - 1] + 1; i < ok[q]; i++) {
    const f = (i - ok[q - 1]) / (ok[q] - ok[q - 1]);
    out[i] = a[ok[q - 1]] * (1 - f) + a[ok[q]] * f;
  }
  return out;
}

/** A running mean over `n` samples, the window cut short at the ends. */
function smooth(a, n) {
  const h = Math.floor(n / 2), pre = new Float64Array(a.length + 1);
  for (let i = 0; i < a.length; i++) pre[i + 1] = pre[i] + a[i];
  return Float64Array.from(a, (_, i) => { const lo = Math.max(0, i - h), hi = Math.min(a.length, i + h + 1); return (pre[hi] - pre[lo]) / (hi - lo); });
}

/** `a` averaged into cells of `size` samples (a last short cell joins the one before when under half full). */
function cells(a, size) {
  const n = Math.max(1, Math.round(a.length / size)), out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.floor((i * a.length) / n), hi = Math.max(lo + 1, Math.floor(((i + 1) * a.length) / n));
    let s = 0; for (let j = lo; j < hi; j++) s += a[j];
    out[i] = s / (hi - lo);
  }
  return out;
}

/** The least-squares line through `a`: its slope, its value at the middle, and how much of the variance it explains. */
function line(a) {
  const n = a.length, mx = (n - 1) / 2, my = mean(a);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (i - mx) * (a[i] - my); sxx += (i - mx) ** 2; syy += (a[i] - my) ** 2; }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, mid: my, fit: syy > 0 ? (slope * sxy) / syy : 0 };
}

// ─── form scale per sample (PLAN R-276) ──────────────────────────────────────

// Blur radii on the half-size (160x90 for 320x180) and quarter-size (80x45)
// grids, spaced geometrically so each octave has two to three steps and the
// coarsest blur reaches across most of the frame while keeping per-frame work
// under about 2 ms.
const FORM_FINE_R = [1, 2, 3];
const FORM_COARSE_R = [2, 3, 5, 8, 13, 21, 32];
// Standard deviation of a two-pass 1D box blur of radius r (a tent kernel of
// width 4r+1), and the fraction of pixel-independent white noise variance that
// survives it in 2D.
const blurSigma = r => Math.sqrt((2 * r * (r + 1)) / 3);
const noiseKeep2D = r => { const m = 2 * r + 1, k1 = (2 * m * m + 1) / (3 * m * m * m); return k1 * k1; };

function boxH(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let dx = -r; dx <= r; dx++) sum += src[row + (dx < 0 ? 0 : dx >= w ? w - 1 : dx)];
    dst[row] = sum * inv;
    for (let x = 1; x < w; x++) {
      const a = x + r < w ? x + r : w - 1, s = x - r - 1 >= 0 ? x - r - 1 : 0;
      sum += src[row + a] - src[row + s];
      dst[row + x] = sum * inv;
    }
  }
}

function boxV(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let dy = -r; dy <= r; dy++) sum += src[(dy < 0 ? 0 : dy >= h ? h - 1 : dy) * w + x];
    dst[x] = sum * inv;
    for (let y = 1; y < h; y++) {
      const a = y + r < h ? y + r : h - 1, s = y - r - 1 >= 0 ? y - r - 1 : 0;
      sum += src[a * w + x] - src[s * w + x];
      dst[y * w + x] = sum * inv;
    }
  }
}

function blur2(src, tmp, dst, w, h, r) {
  boxH(src, tmp, w, h, r); boxV(tmp, dst, w, h, r);
  boxH(dst, tmp, w, h, r); boxV(tmp, dst, w, h, r);
}

function planeVar(a) {
  let s = 0, q = 0;
  const n = a.length;
  for (let i = 0; i < n; i++) { const v = a[i]; s += v; q += v * v; }
  const m = s / n;
  return Math.max(0, q / n - m * m);
}

/**
 * Total 3-channel white-noise variance on a full-size RGB24 frame, estimated
 * with the 3x3 Immerkaer Laplacian mask ([1 -2 1; -2 4 -2; 1 -2 1], squared
 * norm 36) over 16x16 blocks, taking the 25th percentile of blocks so sharp
 * edges on a clean picture do not inflate the floor while frame-wide grain
 * reads accurately.
 */
function frameNoiseVar(px, W, H, mask = null) {
  const B = 16, bx = Math.floor((W - 2) / B), by = Math.floor((H - 2) / B);
  const blocks = [];
  for (let cy = 0; cy < by; cy++) for (let cx = 0; cx < bx; cx++) {
    let sum = 0, cnt = 0;
    const y0 = 1 + cy * B, x0 = 1 + cx * B;
    for (let y = y0; y < y0 + B; y += 2) for (let x = x0; x < x0 + B; x += 2) {
      if (mask?.[y * W + x]) continue;
      let s = 0;
      for (let c = 0; c < 3; c++) {
        const i = (y * W + x) * 3 + c;
        const lap = 4 * px[i] - 2 * (px[i - 3] + px[i + 3] + px[i - W * 3] + px[i + W * 3])
          + (px[i - W * 3 - 3] + px[i - W * 3 + 3] + px[i + W * 3 - 3] + px[i + W * 3 + 3]);
        s += lap * lap;
      }
      sum += s / (36 * 255 * 255);
      cnt++;
    }
    if (cnt >= 8) blocks.push(sum / cnt);
  }
  if (!blocks.length) return 0;
  blocks.sort((a, b) => a - b);
  return blocks[Math.floor(blocks.length * 0.25)];
}

/**
 * Characteristic form size of one sample frame (`px` RGB24, WxH), as % of the
 * frame's width, or null when there is too little denoised contrast to have a
 * form. `scratch` is an optional plain object reused across frames so a long
 * clip allocates its typed arrays once.
 *
 * Calibration: on made pictures of discs (3%, 6%, 12%, 14%, 24% of the width),
 * soft blobs, stripes and checkerboards, the blur width `rEff` at which half
 * of the denoised RGB variance is gone (corrected for the baseline blur width
 * `s0`: `sqrt(sHalf^2 - s0^2)`) scales linearly with feature size and equals
 * about 0.30 of a disc's diameter, so `3.3 * rEff / W * 100` reads ~3.4% for
 * 3% beads, ~10.8% for 12% blobs, ~13.5% for 14% pools and ~22.4% for a 24%
 * pool. Brightening, contrast scaling, hue rotation and isoluminant colour
 * shifts leave it unchanged; pixel grain and 2x2 codec grain move it by under
 * 0.02 doublings and read null on a flat ground.
 */
export function formFrame(px, W, H, mask = null, scratch = null, o = slowWeights().form) {
  const dw = W >> 1, dh = H >> 1, dn = dw * dh;
  const qw = dw >> 1, qh = dh >> 1, qn = qw * qh;
  if (qw < 8 || qh < 4) return null;
  const sc = scratch ?? {};
  if (sc.dn !== dn) {
    sc.dn = dn; sc.qn = qn;
    sc.f = [new Float32Array(dn), new Float32Array(dn), new Float32Array(dn)];
    sc.ft = new Float32Array(dn); sc.fd = new Float32Array(dn);
    sc.q = [new Float32Array(qn), new Float32Array(qn), new Float32Array(qn)];
    sc.qt = new Float32Array(qn); sc.qd = new Float32Array(qn);
  }
  let mr = 0, mg = 0, mb = 0;
  if (mask) {
    let cnt = 0;
    for (let p = 0, i = 0; p < W * H; p++, i += 3) if (!mask[p]) { mr += px[i]; mg += px[i + 1]; mb += px[i + 2]; cnt++; }
    if (cnt < W * H * 0.1) return null;
    mr /= cnt * 255; mg /= cnt * 255; mb /= cnt * 255;
  }
  const mCol = [mr, mg, mb];
  for (let y = 0; y < dh; y++) {
    const r0 = (y * 2) * W, r1 = (y * 2 + 1) * W;
    for (let x = 0; x < dw; x++) {
      const p00 = r0 + x * 2, p01 = p00 + 1, p10 = r1 + x * 2, p11 = p10 + 1, p = y * dw + x;
      if (!mask) {
        const i00 = p00 * 3, i01 = p01 * 3, i10 = p10 * 3, i11 = p11 * 3;
        sc.f[0][p] = (px[i00] + px[i01] + px[i10] + px[i11]) * (1 / 1020);
        sc.f[1][p] = (px[i00 + 1] + px[i01 + 1] + px[i10 + 1] + px[i11 + 1]) * (1 / 1020);
        sc.f[2][p] = (px[i00 + 2] + px[i01 + 2] + px[i10 + 2] + px[i11 + 2]) * (1 / 1020);
      } else {
        for (let c = 0; c < 3; c++) {
          let s = 0, k = 0;
          for (const pp of [p00, p01, p10, p11]) if (!mask[pp]) { s += px[pp * 3 + c] / 255; k++; }
          sc.f[c][p] = k ? s / k : mCol[c];
        }
      }
    }
  }
  for (let y = 0; y < qh; y++) {
    const r0 = (y * 2) * dw, r1 = (y * 2 + 1) * dw;
    for (let x = 0; x < qw; x++) {
      const p00 = r0 + x * 2, p10 = r1 + x * 2, p = y * qw + x;
      for (let c = 0; c < 3; c++) sc.q[c][p] = 0.25 * (sc.f[c][p00] + sc.f[c][p00 + 1] + sc.f[c][p10] + sc.f[c][p10 + 1]);
    }
  }
  const nVar = frameNoiseVar(px, W, H, mask), scale = dw / 160;
  const sigmas = [], vs = [];
  for (const r0 of FORM_FINE_R) {
    const r = Math.max(1, Math.round(r0 * scale));
    let v = 0;
    for (let c = 0; c < 3; c++) { blur2(sc.f[c], sc.ft, sc.fd, dw, dh, r); v += planeVar(sc.fd); }
    vs.push(Math.max(0, v - nVar * 0.25 * noiseKeep2D(r)));
    sigmas.push(Math.sqrt((2 * blurSigma(r)) ** 2 + 0.5));
  }
  for (const r0 of FORM_COARSE_R) {
    const r = Math.max(1, Math.round(r0 * scale));
    let v = 0;
    for (let c = 0; c < 3; c++) { blur2(sc.q[c], sc.qt, sc.qd, qw, qh, r); v += planeVar(sc.qd); }
    vs.push(Math.max(0, v - nVar * 0.0625 * noiseKeep2D(r)));
    sigmas.push(Math.sqrt((4 * blurSigma(r)) ** 2 + 2.5));
  }
  // Denoised per-channel RMS contrast at the baseline blur (~2.4 full-res px):
  // under minContrast there is no real form (a flat frame or grain alone).
  if (Math.sqrt(vs[0] / 3) < o.minContrast || vs[0] <= 1e-6) return null;
  for (let i = 1; i < vs.length; i++) if (vs[i] > vs[i - 1]) vs[i] = vs[i - 1];
  const target = 0.5 * vs[0];
  let sHalf = sigmas.at(-1);
  for (let i = 1; i < vs.length; i++) {
    if (vs[i] <= target) {
      const f = (vs[i - 1] - target) / Math.max(1e-12, vs[i - 1] - vs[i]);
      sHalf = Math.exp(Math.log(sigmas[i - 1]) * (1 - f) + Math.log(sigmas[i]) * f);
      break;
    }
  }
  const s0 = sigmas[0], rEff = Math.sqrt(Math.max(1e-6, sHalf * sHalf - s0 * s0));
  return r2(Math.min(100, (3.3 * rEff / W) * 100));
}

/**
 * The measures as series in steps, from watch.mjs's rows: { light: [Float64Array],
 * hue: twelve of them, ... }. Every measure is a list, because hue is not a
 * number: averaging 350° and 10° gives 180°. It is the hue histogram, each hue
 * lent a quarter to its two neighbours so that a slide between bins is a slide
 * and not a jump, as shares of the coloured part, faded out as that part falls
 * under HUE_FULL (a fifth) of the frame so a grey picture has no hue. Not as
 * shares of the whole frame, the first try: colour coming and going then read
 * as its hue changing too.
 * Titles are left out (a card is not a change of the show); a cut's own motion
 * too, since that is the size of the cut.
 */
export function slowSeries(rows, rate, w = slowWeights()) {
  const S = w.steps, out = {};
  const put = (name, dims) => { const f = dims.map(filled); if (f.every(Boolean)) out[name] = f; };
  const of = get => rows.map((r, k) => (r.title ? NaN : get(r, k)));
  put('light', [of(r => r.lum / S.light)]);
  put('colour', [of(r => r.colour / S.colour)]);
  put('hue', Array.from({ length: 12 }, (_, h) => of(r => {
    const H = r.hue12, tot = H.reduce((a, b) => a + b, 0);
    return tot > 0 ? ((0.5 * H[h] + 0.25 * H[(h + 1) % 12] + 0.25 * H[(h + 11) % 12]) / tot) * Math.min(1, r.colour / HUE_FULL) / S.hue : 0;
  })));
  // 0.5% a second is added under the log so that a still picture's codec noise is not many halvings of motion.
  put('motion', [of((r, k) => (k === 0 || r.cut || r.fade ? NaN : Math.log2(r.motion * rate + 0.5) / S.motion))]);
  if (rows.some(r => Number.isFinite(r.loud))) put('sound', [of(r => Math.max(-60, r.loud) / S.sound)]);
  if (rows.some(r => Number.isFinite(r.form) && r.form > 0)) put('form', [of(r => (Number.isFinite(r.form) && r.form > 0 ? Math.log2(r.form) / S.form : NaN))]);
  if (rows.some(r => Number.isFinite(r.dark))) put('lit', [of(r => (Number.isFinite(r.dark) ? (1 - r.dark) / S.lit : NaN))]);
  return out;
}

/**
 * The regularity a swing must show after `c` cycles to be called one. Set on
 * 3,000 made wanders of 24 to 120 s (random walks, and noise that forgets
 * itself in 1 to 20 s, rough and smoothed): the best period of each explained
 * at most 0.50 of the variance at 3 to 5 cycles, 0.44 at 5 to 6, 0.28 at 6 to
 * 9 and 0.22 past that, so the bar is 0.70 at 3, 0.54 at 5 and 0.40 at 12. Of 6,000
 * more, 2,400 of them smoothed, one passed (four at a barBase of 0.25); 0.3 is also what a hundred and twelve public clips
 * of 20 s needed to read none. What it costs: a sine as strong as the wander
 * under it is found four times in five at ten cycles, one in five at five.
 */
export const cycleBar = (c, w = slowWeights().cycle) => w.barBase + w.barPerCycle / c;

/**
 * One period tried on a series of dims (each with its line taken out):
 * laid out a cycle to a row, each cell predicted from the other cycles' cells
 * at its phase. Returns the share of the variance explained and the mean cycle.
 */
function fold(dims, period, phases) {
  const n = dims[0].length, C = Math.ceil(n / period - 1e-9);
  let err = 0, tot = 0;
  const shape = [];
  const cnt = new Float64Array(C * phases);
  const at = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i / period, c = Math.floor(p), b = Math.min(phases - 1, Math.floor((p - c) * phases));
    at[i] = c * phases + b; cnt[at[i]]++;
  }
  for (const x of dims) {
    const cell = new Float64Array(C * phases);
    for (let i = 0; i < n; i++) cell[at[i]] += x[i];
    const prof = new Float64Array(phases);
    for (let b = 0; b < phases; b++) {
      let s = 0, m = 0;
      for (let c = 0; c < C; c++) { const j = c * phases + b; if (cnt[j]) { cell[j] /= cnt[j]; s += cell[j]; m++; } }
      prof[b] = m ? s / m : 0;
      if (m < 2) continue;
      for (let c = 0; c < C; c++) {
        const j = c * phases + b;
        if (!cnt[j]) continue;
        const others = (s - cell[j]) / (m - 1);
        err += (cell[j] - others) ** 2; tot += cell[j] ** 2;
      }
    }
    shape.push(prof);
  }
  return { score: tot > 0 ? 1 - err / tot : 0, shape };
}

/** The best repeating cycle in one stretch of one measure, or null. `dt` seconds a sample. */
export function findCycle(dims, dt, o = slowWeights().cycle, minSec = o.minSec) {
  const len = dims[0].length * dt;
  if (len < o.minCycles * minSec) return null;
  const size = Math.max(1, Math.floor(minSec / PER_PERIOD / dt));
  const flat = dims.map(d => {
    const c = cells(d, size), l = line(c), mid = (c.length - 1) / 2;
    return c.map((v, i) => v - l.mid - l.slope * (i - mid));
  });
  // Of hue's twelve, those that hardly move cost as much to fold as the ones that do and say nothing.
  const move = flat.map(variance), all = move.reduce((a, b) => a + b, 0);
  if (all < 1e-6) return null;
  const kept = flat.map((_, i) => i).filter(i => move[i] > all / 100), live = kept.map(i => flat[i]);
  const n = live[0].length;
  const tries = [];
  // From the longest that fits minCycles down to the shortest, evenly in frequency.
  for (let q = Math.round(o.minCycles * FINE); q / FINE <= len / minSec + 1e-9; q++) {
    const cycles = q / FINE, period = n / cycles;
    tries.push({ cycles, period: len / cycles, ...fold(live, period, Math.max(4, Math.min(PHASES, Math.floor(period)))) });
  }
  if (!tries.length) return null;
  // What repeats every P repeats every 2P too: the shortest that explains nearly as much is the period.
  const top = Math.max(...tries.map(t => t.score));
  let k = tries.length - 1;
  while (k > 0 && tries[k].score < top - 0.1) k--;
  while (k > 0 && tries[k - 1].score > tries[k].score) k--;
  const t = tries[k];
  if (t.score < cycleBar(t.cycles, o)) return null;
  let depth = 0;
  const P = t.shape[0].length;
  for (let a = 0; a < P; a++) for (let b = a + 1; b < P; b++) depth = Math.max(depth, Math.hypot(...t.shape.map(s => s[a] - s[b])));
  if (depth < o.minSteps) return null;
  return { period: t.period, cycles: t.cycles, regularity: t.score, depth, shape: t.shape, kept };
}

/**
 * Is this period only the edit's? Cuts that fall at one place in nearly every
 * turn (cut to a bar, a slideshow, clips of one length end to end) hand the
 * fold a few levels at a fixed spacing, and three or six levels fall into
 * line by luck far more often than a wander does: public clips of 20 s laid
 * end to end read a 20 s and a 40 s cycle in five minutes. So a period with a
 * cut within a twentieth of the same phase in CUT_TURNS of its turns is the
 * cutting's, which the pace and the beat reads have. What that gives up: an
 * LFO in step with the cutting (PLAN R-277).
 */
function onTheCuts(cuts, period, len) {
  const turns = Math.floor(len / period);
  if (cuts.length < 2 || turns < 2) return false;
  return cuts.some(k0 => {
    const hit = new Set();
    for (const k of cuts) { const q = (k - k0) / period; if (Math.abs(q - Math.round(q)) < 0.05) hit.add(Math.round(q)); }
    return hit.size >= CUT_TURNS * turns;
  });
}

/**
 * A passage cut back to the turns that swing. A window can hold a minute of
 * swing and a minute of calm and still fold well, and joining windows only
 * lengthens it: a light that began to swing at 2:00 was placed from 1:00. So
 * turns come off either end while the mean cycle, at whichever phase suits
 * the turn best (the period is known to an eighth of a turn), is there at
 * under TURN_IN of its depth. Never to fewer turns than a cycle needs.
 */
function trimmed(f, rate, minCycles) {
  const P = f.period * rate, phases = f.shape[0].length;
  const shape = f.shape.map(s => { const m = mean(s); return s.map(v => v - m); });
  const power = shape.reduce((s, x) => s + x.reduce((a, v) => a + v * v, 0), 0);
  const swing = a => {
    const turn = f.shape.map((_, q) => { const src = f.live[q]; const c = cells(src.subarray(Math.round(a), Math.min(src.length, Math.round(a + P))), P / phases), m = mean(c); return c.map(v => v - m); });
    let best = 0;
    for (let h = 0; h < phases; h++) { let s = 0; turn.forEach((x, q) => x.forEach((v, i) => { s += v * shape[q][(i + h) % phases]; })); best = Math.max(best, s / power); }
    return best;
  };
  let a = f.from * rate, b = f.to * rate;
  while (b - a >= (minCycles + 1) * P && swing(a) < TURN_IN) a += P;
  while (b - a >= (minCycles + 1) * P && swing(b - P) < TURN_IN) b -= P;
  return { ...f, from: a / rate, to: b / rate };
}

/** Every cycle of every measure over the clip: whole, and in windows for a passage; one entry a passage. */
export function cycleRead(series, rate, w = slowWeights(), cuts = []) {
  const o = w.cycle, found = [];
  // An LFO put over a cut film rides on a new level at every shot, and the
  // levels' steps (black to white in the test clip) are many times its swing.
  // So each stretch is folded twice, as it is and with every shot's own mean
  // taken out. Not only the second: a swing longer than the shots is mostly
  // in their means, and goes with them. The slope inside the shots goes first
  // (one for all of them): a clip that only darkens, cut every 20 s, left a
  // saw's tooth in every shot and read as light on a 20 s cycle.
  const levelled = d => {
    const out = Float64Array.from(d), edges = [0, ...cuts, d.length];
    let xy = 0, xx = 0;
    for (let i = 1; i < edges.length; i++) {
      const a = edges[i - 1], b = edges[i], m = mean(d.subarray(a, b)), mid = (a + b - 1) / 2;
      for (let k = a; k < b; k++) { out[k] -= m; xy += (k - mid) * out[k]; xx += (k - mid) ** 2; }
    }
    const slope = xx ? xy / xx : 0;
    for (let i = 1; i < edges.length; i++) for (let k = edges[i - 1], mid = (edges[i - 1] + edges[i] - 1) / 2; k < edges[i]; k++) out[k] -= slope * (k - mid);
    return out;
  };
  for (const m of Object.keys(series)) {
    const dims = series[m], flat = cuts.length ? dims.map(levelled) : null, n = dims[0].length, span = n / rate, mine = [];
    const levels = [];
    for (let L = o.windowSec; L < span * 0.75; L *= 2) levels.push(L);
    levels.push(span);
    for (const L of levels) {
      const step = L / 2, count = L === span ? 1 : Math.max(1, Math.ceil((span - L) / step) + 1);
      for (let i = 0; i < count; i++) {
        const a = L === span ? 0 : Math.min(span - L, i * step), ka = Math.round(a * rate), kb = Math.min(n, Math.round((a + L) * rate));
        // The shortest period at this length: sixty cycles of it, never under minSec. A shorter one is a shorter window's to find.
        const cutHere = cuts.some(k => k > ka && k < kb);
        const c = [dims, cutHere ? flat : null].filter(Boolean).map(D => { const q = findCycle(D.map(d => d.subarray(ka, kb)), 1 / rate, o, Math.max(o.minSec, L / 60)); return q && { ...q, on: D }; })
          .reduce((x, y) => (!x || (y && y.regularity > x.regularity) ? y : x), null);
        if (!c || onTheCuts(cuts.filter(k => k >= ka - 1 && k <= kb + 1), c.period * rate, kb - ka)) continue;
        const f = { measure: m, from: ka / rate, to: kb / rate, period: c.period, regularity: c.regularity, depth: c.depth, shape: c.shape, live: c.kept.map(q => c.on[q]) };
        // The same swing seen in the next window, or at a longer one: one passage, the clearer of the two kept.
        const same = mine.find(g => Math.abs(Math.log(g.period / f.period)) < 0.12 && f.from <= g.to && g.from <= f.to);
        if (!same) { mine.push(f); continue; }
        const from = Math.min(same.from, f.from), to = Math.max(same.to, f.to);
        if (f.regularity > same.regularity) Object.assign(same, f);
        Object.assign(same, { from, to });
      }
    }
    found.push(...mine.map(f => trimmed(f, rate, o.minCycles)));
  }
  return found;
}

/** The found cycles taken out of the series, each over its own passage. */
function withoutCycles(series, cycles, rate) {
  const out = Object.fromEntries(Object.entries(series).map(([m, d]) => [m, d.map(x => Float64Array.from(x))]));
  for (const c of cycles) {
    // Refolded on the samples, not the stored shape: the passage may have been joined from two windows.
    const a = Math.round(c.from * rate), P = c.period * rate;
    for (const x of out[c.measure]) {
      const b = Math.min(x.length, Math.round(c.to * rate)), sum = new Float64Array(PHASES), cnt = new Float64Array(PHASES);
      const l = line(x.subarray(a, b)), mid = (b - a - 1) / 2;
      const ph = i => Math.min(PHASES - 1, Math.floor(((i / P) % 1) * PHASES));
      for (let i = 0; i < b - a; i++) { sum[ph(i)] += x[a + i] - l.mid - l.slope * (i - mid); cnt[ph(i)]++; }
      for (let i = 0; i < b - a; i++) x[a + i] -= sum[ph(i)] / cnt[ph(i)];
    }
  }
  return out;
}

/**
 * Does a stretch play again later (PLAN R-281)? A 1969 light show film on
 * the owner's Mac runs its reel twice, the second time with parts flipped,
 * turned or in other colours, and neither the loop read (which compares
 * pictures, so a flip ends the match) nor the chapters said so. What a flip, a
 * turn and a recolouring leave alone is when the light rises and when the
 * picture moves. So light and motion, each less its own 10 s mean (the slow
 * part of any two stretches can agree by luck) and smoothed over a second (the
 * second pass is not on the same samples), are correlated in 20 s windows at
 * every distance of `minSec` or more, and windows in a row that match at one
 * distance are one replay. Cycles come out first, or a swing would match
 * itself a turn on. A window where neither moves has nothing to match.
 */
export function replayRead(series, rate, o = slowWeights().replay) {
  if (!series.light || !series.motion) return [];
  const n = series.light[0].length, W = Math.round(o.windowSec * rate), hop = Math.max(1, W >> 1), first = Math.round(o.minSec * rate);
  if (n < first + W) return [];
  const band = [series.light[0], series.motion[0]].map(x => { const s = smooth(x, rate), t = smooth(x, 10 * rate); return s.map((v, i) => v - t[i]); });
  const stir = band.map(x => { const e = smooth(x.map(v => v * v), W); return i => Math.sqrt(e[i + (W >> 1)]); });
  // One cut or one splash is most of a window's variance, and any two windows
  // with a splash each match at some distance: public clips laid end to end
  // in random order were full of "replays" (up to six in five minutes) until
  // each sample was held to its neighbourhood's usual size (its mean absolute
  // value over the window), and a match asked to last `lengthSec`.
  for (const x of band) { const usual = smooth(x.map(Math.abs), W); for (let i = 0; i < n; i++) x[i] = Math.max(-2, Math.min(2, x[i] / (usual[i] || 1))); }
  const stats = band.map(x => {
    const s = new Float64Array(n + 1), q = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { s[i + 1] = s[i] + x[i]; q[i + 1] = q[i] + x[i] * x[i]; }
    return i => { const m = (s[i + W] - s[i]) / W; return [m, Math.sqrt(Math.max(0, (q[i + W] - q[i]) / W - m * m))]; };
  });
  const at = Array.from({ length: n - W + 1 }, (_, i) => stats.map(f => f(i)));
  const live = at.map((_, i) => stir.every(f => f(i) >= o.minSteps)), alive = i => live[i];
  const runs = [];
  // The mean correlation of the two measures in the windows at i and i + lag; -1 where there is nothing to match.
  const like = (i, lag) => {
    if (i < 0 || i + lag + W > n || !alive(i) || !alive(i + lag)) return -1;
    let r = 0;
    for (let b = 0; b < 2; b++) {
      const x = band[b], [ma, sa] = at[i][b], [mb, sb] = at[i + lag][b];
      let s = 0; for (let k = 0; k < W; k++) s += x[i + k] * x[i + lag + k];
      r += (s / W - ma * mb) / (sa * sb) / 2;
    }
    return r;
  };
  for (let lag = first; lag + W <= n; lag++) {
    let run = null;
    for (let i = 0; i + lag + W <= n; i += hop) {
      const r = like(i, lag);
      if (r < o.match) { run = null; continue; }
      if (!run) runs.push(run = { a: i, lag, sum: 0, count: 0 });
      run.b = i + W; run.sum += r; run.count++;
    }
  }
  // The strongest first (long and close); what is left of a stretch already told is not told again.
  const long = runs.filter(r => r.b - r.a >= o.lengthSec * rate - 1);
  const out = [], over = (a, b, c, d) => Math.min(b, d) - Math.max(a, c) > 0;
  for (const r of long.sort((x, y) => y.sum - x.sum)) {
    if (out.some(q => over(q.a, q.b, r.a, r.b) || over(q.a + q.lag, q.b + q.lag, r.a + r.lag, r.b + r.lag))) continue;
    out.push(r);
  }
  // Pieces at one distance (a flip or a splice between them breaks the run) are one replay.
  const joined = [];
  for (const r of out.sort((x, y) => x.a - y.a)) {
    const p = joined.find(q => Math.abs(q.lag - r.lag) <= 2 * rate);
    if (p) { p.b = Math.max(p.b, r.b); p.sum += r.sum; p.count += r.count; } else joined.push({ ...r });
  }
  // The ends, a window at a time while one within a second of the distance still
  // matches: two passes slip by a sample or two (a real reel's first 10 s sat
  // at 211.25 s and the rest at 211.5, and were left off).
  const slip = Math.round(rate), near = (i, lag) => { let r = -1; for (let e = -slip; e <= slip; e++) r = Math.max(r, like(i, lag + e)); return r; };
  for (const r of joined) {
    while (r.a - hop >= 0 && near(r.a - hop, r.lag) >= o.match) r.a -= hop;
    while (near(r.b - W + hop, r.lag) >= o.match) r.b += hop;
  }
  return joined.map(r => ({ from: r.a / rate, to: r.b / rate, again: (r.a + r.lag) / rate, match: r.sum / r.count}));
}

/** The share of 20 s windows with enough stirring in both light and motion for a replay to be found in them. */
export function replayable(series, rate, o = slowWeights().replay) {
  if (!series.light || !series.motion) return 0;
  const W = Math.round(o.windowSec * rate), n = series.light[0].length;
  const e = [series.light[0], series.motion[0]].map(x => { const s = smooth(x, rate), t = smooth(x, 10 * rate); return smooth(s.map((v, i) => (v - t[i]) ** 2), W); });
  let ok = 0, all = 0;
  for (let i = W >> 1; i < n - (W >> 1); i += Math.max(1, W >> 1)) { all++; if (e.every(x => Math.sqrt(x[i]) >= o.minSteps)) ok++; }
  return all ? ok / all : 0;
}

const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };

/** Where `X` (one feature vector a window) is best cut into runs: indices of the first window of each run after the first. */
export function chapterBreaks(X, minLen, o = slowWeights().chapter) {
  const N = X.length, D = X[0].length;
  const S = Array.from({ length: N + 1 }, () => new Float64Array(D)), Q = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) { let q = 0; for (let d = 0; d < D; d++) { S[i + 1][d] = S[i][d] + X[i][d]; q += X[i][d] ** 2; } Q[i + 1] = Q[i] + q; }
  const sse = (a, b) => { let s = Q[b] - Q[a]; for (let d = 0; d < D; d++) s -= (S[b][d] - S[a][d]) ** 2 / (b - a); return Math.max(0, s); };
  const avg = (a, b) => S[b].map((v, d) => (v - S[a][d]) / (b - a));
  const best = new Float64Array(N + 1).fill(Infinity), prev = new Int32Array(N + 1).fill(-1);
  best[0] = -o.penalty * N;
  for (let b = minLen; b <= N; b++) for (let a = 0; a <= b - minLen; a++) {
    if (best[a] === Infinity) continue;
    const v = best[a] + sse(a, b) + o.penalty * N;
    if (v < best[b]) { best[b] = v; prev[b] = a; }
  }
  let edges = [N];
  if (prev[N] < 0) return [];
  while (edges[0] > 0) edges.unshift(prev[edges[0]]);
  // Join the closest neighbours until every change stands clear of the bar and of the windows' own spread.
  while (edges.length > 2) {
    let worst = Infinity, at = -1;
    for (let i = 1; i < edges.length - 1; i++) {
      const [a, b, c] = [edges[i - 1], edges[i], edges[i + 1]];
      const own = Math.sqrt((sse(a, b) + sse(b, c)) / (c - a));
      const r = dist(avg(a, b), avg(b, c)) / Math.max(o.gap, o.spread * own);
      if (r < worst) { worst = r; at = i; }
    }
    if (worst >= 1) break;
    edges.splice(at, 1);
  }
  return edges.slice(1, -1);
}

const hueOf = row => { // the hue vector of a mean histogram: its angle, or null when no hue leads
  let x = 0, y = 0, t = 0;
  row.forEach((v, h) => { const a = (h * Math.PI) / 6; x += v * Math.cos(a); y += v * Math.sin(a); t += v; });
  return t > 0 && Math.hypot(x, y) / t > 0.3 ? ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 : null;
};
const hueName = deg => HUE_NAMES[Math.round(deg / 30) % 12];

const fmtForm = v => `${v < 2 ? v.toFixed(1) : Math.round(v)}%`;

/** What a stretch of rows looks like, in the measures' own units; motion, form and sound averaged as the series are (doublings, dB), so a change is worded with the figures it was found by. */
function look(rows, rate) {
  const own = rows.filter(r => !r.title), use = own.length ? own : rows;
  const hue12 = Array.from({ length: 12 }, (_, h) => mean(use.map(r => { const t = r.hue12.reduce((a, b) => a + b, 0); return t ? (r.hue12[h] / t) * r.colour : 0; })));
  const colour = mean(use.map(r => r.colour)), mv = use.filter(r => !r.cut && !r.fade).map(r => r.motion * rate);
  const loud = use.map(r => r.loud).filter(Number.isFinite).map(v => Math.max(-60, v));
  const fm = use.map(r => r.form).filter(v => Number.isFinite(v) && v > 0);
  const lt = use.map(r => r.dark).filter(Number.isFinite).map(d => 1 - d);
  const hues = colour < 0.1 ? [] : hue12.map((v, h) => [HUE_NAMES[h], v / colour]).filter(x => x[1] >= 0.2).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
  return { light: r3(mean(use.map(r => r.lum))), colour: r3(colour), hues, motion: r2(Math.max(0, 2 ** mean((mv.length ? mv : [0]).map(v => Math.log2(v + 0.5))) - 0.5)), sound: loud.length ? r2(mean(loud)) : null, ...(fm.length ? { form: r2(2 ** mean(fm.map(Math.log2))) } : {}), ...(lt.length ? { lit: r3(mean(lt)) } : {}) };
}

/** What changed from one look to the next, biggest first, in words with the figures. */
function changes(a, b, gaps, o) {
  const say = {
    light: () => `${b.light > a.light ? 'brighter' : 'darker'} (${a.light.toFixed(2)} to ${b.light.toFixed(2)})`,
    colour: () => `${b.colour > a.colour ? 'more' : 'less'} colour (${Math.round(a.colour * 100)}% to ${Math.round(b.colour * 100)}% of the frame)`,
    hue: () => (a.hues.join() === b.hues.join() ? null : `${a.hues.join(' and ') || 'no leading hue'} to ${b.hues.join(' and ') || 'no leading hue'}`),
    motion: () => `${b.motion > a.motion ? 'busier' : 'calmer'} (${a.motion.toFixed(1)} to ${b.motion.toFixed(1)}% a second)`,
    sound: () => (a.sound == null ? null : `${b.sound > a.sound ? 'louder' : 'quieter'} (${a.sound.toFixed(0)} to ${b.sound.toFixed(0)} dB)`),
    form: () => (a.form == null || b.form == null ? null : `the forms ${b.form > a.form ? 'grow' : 'shrink'} from about ${fmtForm(a.form)} to ${fmtForm(b.form)} of the width`),
    lit: () => (a.lit == null || b.lit == null ? null : `the lit area ${b.lit > a.lit ? 'grows' : 'shrinks'} from ${Math.round(a.lit * 100)}% to ${Math.round(b.lit * 100)}% of the frame`),
  };
  const all = Object.entries(gaps).sort((x, y) => y[1] - x[1]).map(([m, g]) => ({ measure: m, steps: r2(g), text: say[m]() })).filter(x => x.text);
  const said = all.filter(x => x.steps >= o.said);
  return said.length ? said : all.slice(0, 1);
}

/** Drifts of `series` over samples a..b: the measures that go one way. */
function drifts(series, a, b, rate, w, cuts = []) {
  const out = [], n = b - a, size = Math.max(1, n / 40);
  for (const m of Object.keys(series)) {
    if (m === 'hue') continue;
    const c = cells(series[m][0].subarray(a, b), size), l = line(c), move = l.slope * (c.length - 1);
    if (l.fit >= w.drift.fit && Math.abs(move) >= w.drift.minSteps) {
      // The line's ends, kept to what the measure can be: one read from -4% of the frame.
      const [v0, v1] = [l.mid - move / 2, l.mid + move / 2].map(v => v * w.steps[m]).map(v => (m === 'light' || m === 'colour' || m === 'lit' ? Math.max(0, Math.min(1, v)) : v));
      const val = v => (m === 'motion' ? Math.max(0, 2 ** v - 0.5) : m === 'form' ? Math.max(0.1, Math.min(100, 2 ** v)) : v);
      out.push({ measure: m, from: a / rate, to: b / rate, start: val(v0), end: val(v1), steps: Math.abs(move), fit: l.fit });
    }
  }
  if (series.hue && mean(series.colour[0].subarray(a, b)) * w.steps.colour >= 0.1) {
    // Hue by the angle of its leading colour, turn added to turn. In windows
    // of 2 s at most, so a hue going round every 16 s moves by under a
    // quarter turn a window; past that its direction is a guess and nothing
    // is said. Over a cut the hue jumps to the next shot's own, which is the
    // edit's doing: those windows take the others' average step, so a hue
    // turned round over a whole cut film still adds up (real clips under a
    // 16 s turn read none before this, each shot's jump hiding it).
    const N = Math.max(8, Math.round(n / Math.min(size, 2 * rate))), c = series.hue.map(d => cells(d.subarray(a, b), n / N));
    const deg = Array.from({ length: c[0].length }, (_, i) => hueOf(c.map(d => d[i]))), M = deg.length;
    const cutIn = new Set(cuts.filter(k => k > a && k < b).map(k => Math.min(M - 1, Math.floor(((k - a) * M) / n))));
    const step = deg.map((d, i) => (i && d != null && deg[i - 1] != null && !cutIn.has(i) && !cutIn.has(i - 1) ? ((((d - deg[i - 1]) % 360) + 540) % 360) - 180 : NaN));
    const ok = step.filter(Number.isFinite);
    if (ok.length >= M * 0.6 && ok.every(v => Math.abs(v) <= 90)) {
      const usual = mean(ok); let at = deg.find(d => d != null) ?? 0;
      const u = Float64Array.from(step, (v, i) => (at += i ? (Number.isFinite(v) ? v : usual) : 0));
      const l = line(u), move = l.slope * (M - 1);
      // Across cuts the first and last hue are different shots', so only a turn right round is said.
      if (l.fit >= w.drift.fit && Math.abs(move) >= (cutIn.size ? 360 : w.drift.hueDeg)) {
        const turn = v => ((v % 360) + 360) % 360;
        out.push({ measure: 'hue', from: a / rate, to: b / rate, start: turn(l.mid - move / 2), end: turn(l.mid + move / 2), degrees: Math.abs(move), steps: Math.abs(move) / w.drift.hueDeg, fit: l.fit });
      }
    }
  }
  return out;
}

/**
 * The whole read. `rows` are watch.mjs's samples (t, lum, colour, hue12,
 * motion, loud, and the flags title, cut, fade), `rate` samples a second,
 * `from` the watched start. Returns { span, scales, drifts, cycles, chapters,
 * form, lines }; scales and drifts are null under `scales.minSec` (20 s) and
 * chapters under `chapter.minSpanSec` (30 s), where they have no room (of 112
 * public clips of 20 s, half split in two at 20 s on one gesture or one cut). Null with too few samples.
 */
export function slowRead({ rows, rate, from = 0 }, w = slowWeights()) {
  const n = rows.length;
  if (n < 8 || !(rate > 0)) return null;
  const span = n / rate, series = slowSeries(rows, rate, w), names = Object.keys(series);
  if (!names.length) return null;
  const cuts = rows.flatMap((r, k) => (r.cut && k ? [k] : [])), raw = cycleRead(series, rate, w, cuts);
  const res = { span: r2(span), scales: null, drifts: null, cycles: groupCycles(raw, from, w), chapters: null, form: null, replays: null, replayable: null };

  if (span >= w.scales.minSec) {
    res.scales = {};
    for (const m of names) {
      let fast = 0, medium = 0, slow = 0, lo = 0;
      for (const x of series[m]) {
        const s2 = smooth(x, w.scales.fastSec * rate), s10 = smooth(x, w.scales.slowSec * rate);
        fast += variance(x.map((v, i) => v - s2[i])); medium += variance(s2.map((v, i) => v - s10[i])); slow += variance(s10);
        lo += (quant(x, 0.95) - quant(x, 0.05)) ** 2;
      }
      const t = fast + medium + slow || 1;
      res.scales[m] = { range: r2(Math.sqrt(lo)), fast: r3(fast / t), medium: r3(medium / t), slow: r3(slow / t) };
    }
    const calm = withoutCycles(series, raw, rate);
    res.replays = replayRead(calm, rate, w.replay).map(r => ({ from: r2(r.from + from), to: r2(r.to + from), again: r2(r.again + from), match: r2(r.match) }));
    res.replayable = r2(replayable(calm, rate, w.replay));
    if (span >= w.chapter.minSpanSec) {
      res.chapters = chapterRead({ rows, series: calm, rate, from }, w);
      res.form = res.chapters.map(c => c.letter).join(' ');
    }
    const whole = drifts(calm, 0, n, rate, w, cuts), parts = [];
    // A drift inside one chapter, when that measure does not drift over the whole.
    if (res.chapters?.length > 1) for (const c of res.chapters) {
      if (c.to - c.from >= w.scales.minSec) parts.push(...drifts(calm, Math.round((c.from - from) * rate), Math.min(n, Math.round((c.to - from) * rate)), rate, w, cuts).filter(d => !whole.some(q => q.measure === d.measure)));
    }
    res.drifts = [...whole, ...parts].map(d => ({ ...d, from: r2(d.from + from), to: r2(d.to + from), start: r3(d.start), end: r3(d.end), steps: r2(d.steps), fit: r2(d.fit), ...(d.degrees ? { degrees: Math.round(d.degrees) } : {}) }));
  }
  res.lines = slowLines(res, w);
  return res;
}

/** Cycles of several measures at one period over one passage, told as one. */
function groupCycles(raw, from, w) {
  const groups = [];
  for (const c of [...raw].sort((a, b) => b.regularity - a.regularity)) {
    const own = { measure: c.measure, depth: r2(c.depth), regularity: r2(c.regularity) };
    const g = groups.find(q => Math.abs(Math.log(q.period / c.period)) < w.cycle.together && c.from < q.to && q.from < c.to && !q.measures.some(x => x.measure === c.measure));
    if (g) { g.measures.push(own); continue; }
    groups.push({ from: c.from, to: c.to, period: c.period, measures: [own] });
  }
  return groups.map(g => ({ from: r2(g.from + from), to: r2(g.to + from), period: r2(g.period), cycles: r2((g.to - g.from) / g.period), measures: g.measures })).sort((a, b) => a.from - b.from || b.period - a.period);
}

/** The chapters: runs of one look, with what changed at each edge. */
function chapterRead({ rows, series, rate, from }, w) {
  const o = w.chapter, n = rows.length, span = n / rate;
  const minSec = Math.max(o.minSec, o.minShare * span), winSec = Math.max(1, span / WINDOWS);
  const N = Math.max(2, Math.round(span / winSec));
  const weight = { motion: o.motionWeight, sound: o.soundWeight, form: o.formWeight, lit: o.litWeight };
  const dims = Object.keys(series).flatMap(m => series[m].map(x => ({ m, x: x.map(v => v * (weight[m] ?? 1)) })));
  const wins = dims.map(d => cells(d.x, n / N));
  const X = Array.from({ length: N }, (_, i) => Float64Array.from(wins, c => c[i]));
  const breaks = chapterBreaks(X, Math.max(2, Math.round(minSec / (span / N))), o);
  // A slow change can be long enough to stand as a run of its own, half-way
  // between the two looks: away over 16 s read A B C A. A short run that sits
  // between its neighbours and goes steadily from one to the other is the
  // change, not a chapter; its two edges become one in its middle.
  const at = (a, b) => Float64Array.from(wins, c => mean(c.subarray(a, b)));
  for (let i = 0; i < breaks.length - 1; i++) {
    const [z, a, b, y] = [breaks[i - 1] ?? 0, breaks[i], breaks[i + 1], breaks[i + 2] ?? N];
    if (((b - a) * span) / N > 3 * minSec) continue;
    const A = at(z, a), B = at(b, y), full = dist(A, B);
    if (full < o.gap) continue;
    const along = v => { let s = 0; for (let d = 0; d < v.length; d++) s += (v[d] - A[d]) * (B[d] - A[d]); return s / full ** 2; };
    const p = Float64Array.from(X.slice(a, b), along), m = at(a, b), k = along(m), l = line(p);
    const off = Math.sqrt(Math.max(0, dist(m, A) ** 2 - (k * full) ** 2));
    if (k > 0.2 && k < 0.8 && off < 0.3 * full && l.fit > 0.7 && l.slope > 0) { breaks.splice(i, 2, Math.round((a + b) / 2)); i--; }
  }
  // Each edge placed on the samples: the split of the two chapters' samples that leaves least over, within two windows of where it was.
  const edges = [0, ...breaks.map(b => Math.round((b * n) / N)), n];
  const avg = (a, b) => Float64Array.from(dims, d => mean(d.x.subarray(a, b)));
  const reach = Math.round((2 * n) / N);
  for (let i = 1; i < edges.length - 1; i++) {
    const L = avg(edges[i - 1], edges[i]), R = avg(edges[i], edges[i + 1]);
    let sum = 0, best = 0, at = Math.max(edges[i - 1] + 1, edges[i] - reach);
    for (let k = at; k < Math.min(edges[i + 1], edges[i] + reach); k++) {
      let a = 0, b = 0;
      dims.forEach((d, q) => { a += (d.x[k] - L[q]) ** 2; b += (d.x[k] - R[q]) ** 2; });
      sum += a - b;
      if (sum < best) { best = sum; at = k + 1; }
    }
    edges[i] = at;
  }
  const out = [], homes = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const [a, b] = [edges[i], edges[i + 1]], me = avg(a, b);
    // Back at an earlier look: closer to it than the bar, much closer than to
    // the chapter just left, and with no step in light, colour or hue taken
    // alone. How close is `home`, in steps: over two real shows the true
    // returns stood 0.10 to 0.45 from the look they came back to, and the false
    // ones (a green look given an orange one's letter, a medley given a blue
    // dish's) 0.96 and 1.44, all of which passed the first bar, 1.5. A tighter
    // one, 0.7, lost a true return in the Apollo 11 countdown (0.8 keeps it).
    const seen = h => { const g = {}; dims.forEach((d, q) => { const wt = weight[d.m] ?? 1; if (d.m !== 'motion' && d.m !== 'sound' && wt > 0) g[d.m] = (g[d.m] ?? 0) + ((me[q] - h.mean[q]) / wt) ** 2; }); return Math.sqrt(Math.max(0, ...Object.values(g))); };
    const left = out.length ? dist(me, out.at(-1).mean) : 0;
    let home = null;
    for (const h of homes) { const d = dist(me, h.mean); if (h !== homes.find(q => q.letter === out.at(-1)?.letter) && d < o.back * left && d < o.home && seen(h) < o.gap && (!home || d < home.d)) home = { ...h, d }; }
    const letter = home?.letter ?? (homes.length < 26 ? String.fromCharCode(65 + homes.length) : `A${homes.length - 25}`);
    if (!home) homes.push({ letter, mean: me });
    const c = { from: r2(rows[a].t), to: r2(b < n ? rows[b].t : from + span), letter, mean: me, look: look(rows.slice(a, b), rate) };
    if (out.length) {
      const p = out.at(-1), gaps = {};
      dims.forEach((d, q) => { const wt = weight[d.m] ?? 1; if (wt > 0) gaps[d.m] = (gaps[d.m] ?? 0) + ((me[q] - p.mean[q]) / wt) ** 2; });
      for (const m of Object.keys(gaps)) gaps[m] = Math.sqrt(gaps[m]);
      c.change = { ...crossing(dims, p.mean, me, a, edges[i - 1], b, rate, rows), size: r2(left), what: changes(p.look, c.look, gaps, o) };
    }
    out.push(c);
  }
  return out.map(({ mean: _, ...c }) => c);
}

/** How long a change took: along the line from the old look to the new, from the last sample under a quarter to the first over three quarters. */
function crossing(dims, A, B, at, lo, hi, rate, rows) {
  let den = 0; for (let q = 0; q < A.length; q++) den += (B[q] - A[q]) ** 2;
  const p = Float64Array.from({ length: hi - lo }, (_, i) => { let s = 0; dims.forEach((d, q) => { s += (d.x[lo + i] - A[q]) * (B[q] - A[q]); }); return s / (den || 1); });
  const sm = smooth(p, Math.max(1, Math.round(rate / 2)));
  let a = at - lo, b = at - lo;
  while (a > 0 && sm[a] > 0.25) a--;
  while (b < sm.length - 1 && sm[b] < 0.75) b++;
  // A cut only when the picture goes at least half the way in the one sample
  // where the cut was found: a fade of a second or two through black can be
  // read as a cut too, and was said to be one (two on a real show).
  const half = Math.ceil(rate / 2), seconds = r2((b - a) / rate);
  let cut = false;
  for (let k = Math.max(1, at - lo - half); k <= Math.min(p.length - 1, at - lo + half); k++) if (rows[lo + k].cut && !rows[lo + k].dissolve && p[k] - p[k - 1] >= 0.5) cut = true;
  return { seconds, cut: cut && seconds <= 1.5 };
}

const joinAnd = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const UNIT = { light: v => v.toFixed(2), colour: v => `${Math.round(v * 100)}% of the frame`, motion: v => `${v.toFixed(1)}% a second`, sound: v => `${v.toFixed(0)} dB`, hue: v => hueName(v), form: v => `${fmtForm(v)} of the width`, lit: v => `${Math.round(v * 100)}% of the frame` };

/** The summary's lines. */
export function slowLines(s, w = slowWeights()) {
  if (!s) return [];
  const out = [];
  const label = m => (m === 'lit' ? 'lit area' : m);
  if (s.scales) {
    const at = m => { const q = s.scales[m]; return q.slow >= 0.5 ? 'slowly' : q.fast >= 0.5 ? 'fast' : 'mix'; };
    const live = Object.keys(s.scales).filter(m => s.scales[m].range >= 1);
    const say = (k, words) => { const l = live.filter(m => at(m) === k); return l.length ? `${joinAnd(l.map(m => `${label(m)} (${Math.round(100 * s.scales[m][k === 'fast' ? 'fast' : 'slow'])}%)`))} ${words}` : null; };
    const parts = [say('slowly', `mostly over more than ${w.scales.slowSec} s`), say('fast', `mostly within ${w.scales.fastSec} s`),
      (l => (l.length ? `${joinAnd(l.map(label))} at every speed` : null))(live.filter(m => at(m) === 'mix'))].filter(Boolean);
    out.push(`- speeds of change: ${parts.length ? parts.join('; ') : 'nothing changes by a noticeable step'}`);
  }
  const cyc = s.cycles.map(c => `${joinAnd(c.measures.map(m => label(m.measure)))} every ${c.period.toFixed(1)} s (${stamp(c.from)}–${stamp(c.to)}, ${Math.floor(c.cycles + 0.05)} times, ${Math.round(100 * c.measures[0].regularity)}% regular)`);
  out.push(`- slow cycles (an LFO's kind of swing, ${w.cycle.minSec} s or longer, at least ${w.cycle.minCycles} times round): ${cyc.length ? `${cyc.slice(0, 5).join('; ')}${cyc.length > 5 ? `; and ${cyc.length - 5} more` : ''}` : 'none'}`);
  if (s.drifts) out.push(`- drifts: ${s.drifts.length ? s.drifts.slice(0, 6).map(d => d.degrees > 360 ? `hue goes right round the wheel, once every ${((d.to - d.from) * 360 / d.degrees).toFixed(0)} s, ${stamp(d.from)}–${stamp(d.to)}` : d.measure === 'lit' ? `lit area ${d.end > d.start ? 'grows' : 'shrinks'} from ${Math.round(d.start * 100)}% to ${Math.round(d.end * 100)}% of the frame, ${stamp(d.from)}–${stamp(d.to)}` : `${d.measure} ${UNIT[d.measure](d.start)} to ${UNIT[d.measure](d.end)}${d.measure === 'hue' ? ` (${d.degrees}° round)` : ''}, ${stamp(d.from)}–${stamp(d.to)}`).join('; ') : 'none, nothing goes steadily one way'}`);
  if (s.replays?.length) out.push(`- plays again: ${s.replays.slice(0, 5).map(r => `${stamp(r.from)}–${stamp(r.to)} comes back at ${stamp(r.again)} (light and motion match ${Math.round(100 * r.match)}%, so the same footage, though it may be flipped or recoloured)`).join('; ')}`);
  else if (s.replays && s.span >= 60 && s.replayable < 0.5) out.push(`- plays again: not known, the light or the motion is too even to tell one stretch from another in ${Math.round(100 * (1 - s.replayable))}% of it`);
  if (!s.chapters) { out.push(`- chapters: under ${w.chapter.minSpanSec} s watched, too short for one`); return out; }
  if (s.chapters.length === 1) out.push(`- chapters by look and sound: one, the light, colour, ${s.scales?.form ? 'form, ' : ''}${s.scales?.lit?.range >= 1 ? 'lit area, ' : ''}motion and sound keep to one state`);
  else {
    out.push(`- chapters by look and sound: ${s.chapters.length}, ${s.form} (a letter that comes back is a look that comes back; what changed, not what it means)`);
    for (const c of s.chapters) {
      const L = c.look, is = [L.hues.join(' and ') || 'little or no leading hue', `light ${L.light.toFixed(2)}`, `motion ${L.motion.toFixed(1)}% a second`, ...(L.form != null ? [`forms about ${fmtForm(L.form)}`] : []), ...(L.lit != null && s.scales?.lit?.range >= 1 ? [`lit ${Math.round(L.lit * 100)}%`] : [])].join(', ');
      const how = c.change && (c.change.cut ? 'with a cut' : c.change.seconds <= 1.5 ? 'at once' : `over ${c.change.seconds.toFixed(0)} s`);
      out.push(`  - ${c.letter} ${stamp(c.from)}–${stamp(c.to)}: ${is}${c.change ? `; changed ${how}: ${c.change.what.map(x => x.text).join(', ')}` : ''}`);
    }
  }
  return out;
}

/** For design.json: the read without its lines. */
export function slowOut(s) {
  if (!s) return null;
  const { lines, ...rest } = s;
  return rest;
}

/** The report page's section, after pace and camera: each measure smoothed over the clip, on the chapters. */
export function slowSection(s, rows, rate, from = 0, arrivals = null) {
  if (!s) return null;
  const W = 600, LANE = 34, X = t => ((t - from) / s.span) * W;
  const get = { light: r => r.lum, colour: r => r.colour, motion: r => (r.cut || r.fade ? NaN : Math.log2(r.motion * rate + 0.5)), sound: r => r.loud, form: r => (Number.isFinite(r.form) && r.form > 0 ? Math.log2(r.form) : NaN), lit: r => (Number.isFinite(r.dark) ? 1 - r.dark : NaN) };
  const lanes = Object.keys(get).map(m => [m, filled(rows.map((r, k) => (r.title || (m === 'motion' && !k) ? NaN : get[m](r) ?? NaN)))]).filter(x => x[1]);
  const H = lanes.length * LANE + 16;
  const bands = (s.chapters ?? []).map((c, i) => `<rect x="${X(c.from).toFixed(1)}" y="0" width="${Math.max(0, X(c.to) - X(c.from)).toFixed(1)}" height="${H}" fill="currentColor" opacity="${i % 2 ? 0.04 : 0.1}"/><text x="${(X(c.from) + 4).toFixed(1)}" y="12" font-size="11" fill="currentColor">${c.letter}</text>`).join('');
  const step = Math.max(1, Math.floor(rows.length / W));
  const curves = lanes.map(([m, a], i) => {
    const y = smooth(a, Math.max(1, rate)), lo = Math.min(...y), hi = Math.max(...y), top = 16 + i * LANE;
    const pts = []; for (let k = 0; k < y.length; k += step) pts.push(`${X(from + k / rate).toFixed(1)},${(top + LANE - 5 - ((y[k] - lo) / Math.max(1e-9, hi - lo)) * (LANE - 10)).toFixed(1)}`);
    return `<polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="${W - 4}" y="${top + 9}" font-size="10" text-anchor="end" fill="currentColor" opacity="0.7">${m}</text>`;
  }).join('');
  const allLines = [...s.lines, ...(arrivals?.lines ?? [])];
  const items = allLines.map(l => `<li>${esc(l.replace(/^\s*- /, ''))}</li>`).join('');
  const hasForm = lanes.some(l => l[0] === 'form'), hasLit = lanes.some(l => l[0] === 'lit');
  const extras = [hasForm && 'form', hasLit && 'lit area'].filter(Boolean);
  return { after: 'pace', id: 'slow', title: 'Slow changes and chapters',
    html: `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="light, colour, motion and sound over the clip${extras.length ? `, with ${extras.join(' and ')}` : ''}, smoothed over a second, each on its own scale, with the chapters behind">${bands}${curves}</svg><ul>${items}</ul>` };
}
