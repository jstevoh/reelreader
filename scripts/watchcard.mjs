/**
 * Artistic report card for the watch tool (PLAN 47x-10).
 *
 * Grades a watched film across seven canons against real liquid light shows
 * (`REAL_SHOW_CARDS`) using the just-noticeable steps shared with
 * `compareDesign`, `comparePhysics` and `compareReads`. Nothing here runs in
 * the browser app.
 */

import fs from 'node:fs';
import path from 'node:path';
import { libraryDirs, refName } from './watchrefs.mjs';
import { defineWeights } from './watchweights.mjs';

// ─── Calibration: real moving liquid light shows ─────────────────────────────
// Watched with this version of `reelreader` (after 47x-11 footage checks)
// at 4 samples/s, max 3 min span, into ~/cg-scratch/watchcal/<name>. Only
// moving footage of real optical liquid shows is included (not still photos,
// slideshows or digital video-mirror colourisers).
//
// The first three rows (2026-11-22) left the bands so narrow that a row
// scored against the other two fell below 6 on Intensity, Restraint, Unity
// or Surprise: three shows are not a band. The ten after them (47x-16,
// watched 2026-12-19 with 0.4.0) were taken in search order from 170
// public candidates by rules fixed before any card was read: a real optical
// projection (not a screensaver, stock clip or digital effect), a show and
// not a tutorial or product demo, moving footage, at least 30 s where the
// projection fills the frame or crops to a clean rectangle, and one row per
// show or artist. A span may not open with more than 30 s of nearly still
// liquid (the operator not yet working): one clip did, for two minutes, so
// its span starts where its frames show the liquid flowing (47x-16b). Rows
// whose source is too
// compressed to read detail carry null spectrum, forms and scaleX, so
// Complexity's band comes only from the rows that can measure it.
export const REAL_SHOW_CARDS = [
  {
    name: 'bill-ham-lights',
    title: 'Bill Ham Lights - sample 1',
    // https://www.youtube.com/watch?v=27iY97RF458 (0:00–0:37.25, 4/s, watched 2026-11-22)
    what: 'Bill Ham Lights sample (SF overhead liquid projection, layered cyan/green oil-water, 37 s; overlay masked, 22% camera pan subtracted)',
    hues: 3,
    hueSpread: 0.0529,
    hueGap: 30,
    lifetime: null,        // longer than the 37 s clip (lifeCapped: true)
    reorgPerMin: 3.22,
    spectrum: -2.84,
    forms: 7,
    scaleX: 8.52,
    colourfulness: 136.2,
    rms: 0.154,
    blackMean: 0.141,
    p5: 0.208,
    arcShape: 'builds',
    thirdsSpread: 0.440,
    peakOver: 6.41,
    surge: 0.832,
    swellsPerMin: 3.22,
    sync: 0.220,
    lag: -0.50,
    longestRest: 3.5,
    calm: 0.106,
  },
  {
    name: 'jls-fillmore-east-1968',
    title: '1968 Psychedelic Liquid Light Show — Joshua’s Lights LIVE at Fillmore East',
    // https://www.youtube.com/watch?v=hBf7CPangGA (0:24–1:45, crop 0.22,0.2,0.56,0.72, 4/s, watched 2026-11-22)
    what: 'Joshua Light Show at Fillmore East 1968, cropped to the dish projection (81 s; 2 corner overlays masked, silent video)',
    hues: 3,
    hueSpread: 0.135,
    hueGap: 30,
    lifetime: 8.90,
    reorgPerMin: 5.19,
    spectrum: -3.21,
    forms: 12,
    scaleX: 11.82,
    colourfulness: 34.6,
    rms: 0.311,
    blackMean: 0.347,
    p5: 0.052,
    arcShape: 'builds',
    thirdsSpread: 0.642,
    peakOver: 3.15,
    surge: 0.663,
    swellsPerMin: 3.70,
    sync: null,
    lag: null,
    longestRest: 12.25,
    calm: 0.342,
  },
  {
    name: 'jls-liquid-loops-1969',
    title: 'The Joshua Light Show - Liquid Loops (1969)',
    // https://www.youtube.com/watch?v=TW733Ut5zE0 (0:00–3:00 capped at 3 min, 4/s, watched 2026-11-22)
    what: 'Joshua Light Show Liquid Loops 1969: 35 mm film of overhead oil/water/glycerin projections (first 3 min, silent)',
    hues: 3,
    hueSpread: 0.0795,
    hueGap: 30,
    lifetime: 0.881,
    reorgPerMin: 10.0,
    spectrum: -2.85,
    forms: 11,
    scaleX: 11.98,
    colourfulness: 76.4,
    rms: 0.145,
    blackMean: 0.218,
    p5: 0.073,
    arcShape: 'dips',
    thirdsSpread: 0.706,
    peakOver: 2.92,
    surge: 0.621,
    swellsPerMin: 3.33,
    sync: null,
    lag: null,
    longestRest: 24.0,
    calm: 0.376,
  },
  {
    name: 'trippy-show-2',
    title: 'Psychedelic Trippy Liquid Light Show #2',
    // https://www.youtube.com/watch?v=WliCPOtIClg (0:00–3:00, 4/s, watched 2026-12-19)
    what: 'Trippy liquid light show #2 (overhead oil/dye projection, purple/magenta with cyan cells, full frame, 180 s)',
    hues: 4,
    hueSpread: 0.21,
    hueGap: 30,
    lifetime: 0.943,
    reorgPerMin: 11.7,
    spectrum: -1.98,
    forms: 29,
    scaleX: 9.21,
    colourfulness: 62.8,
    rms: 0.12,
    blackMean: 0.52,
    p5: 0.0264,
    arcShape: 'holds',
    thirdsSpread: 0.195,
    peakOver: 2.77,
    surge: 0.403,
    swellsPerMin: 1.67,
    sync: 0.312,
    lag: 0,
    longestRest: 4,
    calm: 0.138,
  },
  {
    name: 'liquid-dot-lighting',
    title: 'colorful 60\'s retro liquid light show visuals',
    // https://www.youtube.com/watch?v=hVcU8704g10 (0:00–3:00, crop 0.3,0.15,0.4,0.6, 4/s, watched 2026-12-19)
    what: 'LIQUID dot LIGHTING (60s-style oil projection in a round vignetted spot, many-coloured cells, cropped inside the spot, 180 s; source detail unreliable: low bitrate 0.026 bpp, blockiness 1.10)',
    hues: 4,
    hueSpread: 0.302,
    hueGap: 30,
    lifetime: 1.19,
    reorgPerMin: 11.7,
    spectrum: null,      // source detail unreliable (low bitrate): no spectrum/forms/scaleX
    forms: null,
    scaleX: null,
    colourfulness: 79.3,
    rms: 0.155,
    blackMean: 0.0977,
    p5: 0.145,
    arcShape: 'holds',
    thirdsSpread: 0.254,
    peakOver: 2.5,
    surge: 0.453,
    swellsPerMin: 1,
    sync: null,
    lag: null,
    longestRest: 12.5,
    calm: 0.145,
  },
  {
    name: 'eds-voyage-34',
    title: 'Porcupine Tree - Voyage 34 Phase I & II - Ed\'s Amazing Liquid Light Show',
    // https://www.youtube.com/watch?v=z0nO0dXXio4 (0:40–3:20, 4/s, watched 2026-12-19)
    what: 'Ed\'s Amazing Liquid Light Show to Porcupine Tree Voyage 34 (overhead oil/dye, cream ground with orange/green blooms, exposure swings, title skipped, 160 s)',
    hues: 2,
    hueSpread: 0.275,
    hueGap: 30,
    lifetime: 9.17,
    reorgPerMin: 5.63,
    spectrum: -1.36,
    forms: 13,
    scaleX: 4.96,
    colourfulness: 76.1,
    rms: 0.279,
    blackMean: 0.0726,
    p5: 0.124,
    arcShape: 'builds',
    thirdsSpread: 1.74,
    peakOver: 2.83,
    surge: 0.881,
    swellsPerMin: 3.75,
    sync: 0.42,
    lag: 0.75,
    longestRest: 66.3,
    calm: 0.466,
  },
  {
    name: 'tendrel-noisia-2018',
    title: 'NOISIA Live Visuals - Nightmare Fest 2018 - 4k Resin Liquid Light Show',
    // https://www.youtube.com/watch?v=ky_2Q1pUcsQ (0:00–3:00, 4/s, watched 2026-12-19)
    what: 'TENDREL resin liquid show, 2018 (UV green/blue resin on a dark field, small blob growing, full frame, 180 s)',
    hues: 3,
    hueSpread: 0.0727,
    hueGap: 30,
    lifetime: 13.6,
    reorgPerMin: 0.333,
    spectrum: -0.901,
    forms: 11,
    scaleX: 7.78,
    colourfulness: 59.3,
    rms: 0.131,
    blackMean: 0.898,
    p5: 0.00338,
    arcShape: 'builds',
    thirdsSpread: 1.44,
    peakOver: 6.06,
    surge: 0.957,
    swellsPerMin: 4,
    sync: null,
    lag: null,
    longestRest: 64.8,
    calm: 0.652,
  },
  {
    name: 'analog-visuals-hour',
    title: 'Liquid Light Show Analog Visuals 1 Hour',
    // https://www.youtube.com/watch?v=cFW0wruDkh4 (0:40–3:20, crop 0.12,0.08,0.76,0.84, 4/s, watched 2026-12-19)
    what: 'analog liquid visuals (round dish projection, cyan oil/water on cream with red/black dye drops, cropped off the rim, dropper shadow late, 160 s; source detail unreliable: low bitrate 0.044 bpp, blockiness 1.20)',
    hues: 3,
    hueSpread: 0.342,
    hueGap: 120,
    lifetime: 2.92,
    reorgPerMin: 2.25,
    spectrum: null,      // source detail unreliable (low bitrate): no spectrum/forms/scaleX
    forms: null,
    scaleX: null,
    colourfulness: 54,
    rms: 0.108,
    blackMean: 0.0201,
    p5: 0.598,
    arcShape: 'builds',
    thirdsSpread: 0.939,
    peakOver: 7.65,
    surge: 0.781,
    swellsPerMin: 3.38,
    sync: -0.00224,
    lag: 1,
    longestRest: 28.8,
    calm: 0.453,
  },
  {
    name: 'optikinetics-bubble-wheel',
    title: 'Optikinetics bubble wheel. Liquid light show. No sound.',
    // https://www.youtube.com/watch?v=yfysgVd4Mk0 (0:12–3:12, crop 0,0.08,1,0.72, 4/s, watched 2026-12-19)
    what: 'Optikinetics bubble wheel (rotating oil wheel projection, magenta/violet/teal bubbles, letterbox and watermark cropped out, no sound, 180 s)',
    hues: 4,
    hueSpread: 0.276,
    hueGap: 30,
    lifetime: 3.48,
    reorgPerMin: 0.667,
    spectrum: -1.89,
    forms: 18,
    scaleX: 7.18,
    colourfulness: 112.8,
    rms: 0.206,
    blackMean: 0.00426,
    p5: 0.202,
    arcShape: 'holds',
    thirdsSpread: 0.134,
    peakOver: 2.28,
    surge: 0.265,
    swellsPerMin: 1,
    sync: null,
    lag: null,
    longestRest: 0,
    calm: 0,
  },
  {
    name: 'mountaintop-thoughts',
    title: 'Mountaintop Thoughts liquid lightshow',
    // https://www.youtube.com/watch?v=M1CbT-qZ8Qg (0:00–3:00, 4/s, watched 2026-12-19)
    what: 'Mountaintop Thoughts (overhead oil/dye, pale yellow ground with crimson and orange drops, full frame, 180 s; source detail unreliable: low bitrate 0.040 bpp, blockiness 1.22)',
    hues: 2,
    hueSpread: 0.0259,
    hueGap: 30,
    lifetime: 27,
    reorgPerMin: 1.33,
    spectrum: null,      // source detail unreliable (low bitrate): no spectrum/forms/scaleX
    forms: null,
    scaleX: null,
    colourfulness: 70.9,
    rms: 0.173,
    blackMean: 0.0129,
    p5: 0.339,
    arcShape: 'builds',
    thirdsSpread: 0.651,
    peakOver: 3.87,
    surge: 0.632,
    swellsPerMin: 3,
    sync: 0.0988,
    lag: 1,
    longestRest: 15.8,
    calm: 0.346,
  },
  {
    name: 'clock-glass-first-test',
    title: 'Liquid Light Show, first test.',
    // https://www.youtube.com/watch?v=7js6la2S8Ts (0:40–2:20, crop 0.28,0.12,0.44,0.76, 4/s, watched 2026-12-19)
    what: 'first test (clock glass on an overhead projector filmed from above, cyan ground with dark dye ring, cropped inside the dish, 100 s)',
    hues: 3,
    hueSpread: 0.341,
    hueGap: 30,
    lifetime: 5.24,
    reorgPerMin: 11.4,
    spectrum: -1.98,
    forms: 8,
    scaleX: 12,
    colourfulness: 107.7,
    rms: 0.216,
    blackMean: 0.145,
    p5: 0.0425,
    arcShape: 'holds',
    thirdsSpread: 0.208,
    peakOver: 6.34,
    surge: 0.723,
    swellsPerMin: 4.2,
    sync: 0.0982,
    lag: 0.25,
    longestRest: 6.5,
    calm: 0.337,
  },
  {
    name: 'sixties-recreated',
    title: '\'60\'s Psychedelic Light Show recreated.',
    // https://www.youtube.com/watch?v=HwQPPysrTTM (1:12–3:20 to the clip's end, crop 0,0,1,0.82, 4/s, watched 2026-12-19)
    what: '60s light show recreated (oil/water projection, orange-red ground with yellow/white/blue cells, screen\'s lower edge cropped, 128 s from where the liquid starts flowing; source detail unreliable: low bitrate 0.039 bpp, blockiness 1.14)',
    hues: 3,
    hueSpread: 0.26,
    hueGap: 30,
    lifetime: 53.1,
    reorgPerMin: 0.469,
    spectrum: null,      // source detail unreliable (low bitrate): no spectrum/forms/scaleX
    forms: null,
    scaleX: null,
    colourfulness: 132.2,
    rms: 0.18,
    blackMean: 0.0821,
    p5: 0.0885,
    arcShape: 'builds',
    thirdsSpread: 1.35,
    peakOver: 13.5,
    surge: 1.1,
    swellsPerMin: 4.69,
    sync: null,
    lag: null,
    longestRest: 54.5,
    calm: 0.549,
  },
  {
    name: 'uk-style-60s',
    title: '60\'s psychedelic lightshow (UKstyle)',
    // https://www.youtube.com/watch?v=Y83t2_gBx6U (0:00–3:00, crop 0.25,0.35,0.5,0.55, 4/s, watched 2026-12-19)
    what: '60s UK-style lightshow (magnified oil/water, red/pink with bubble cells, dark surround cropped out, 180 s)',
    hues: 2,
    hueSpread: 0.048,
    hueGap: 60,
    lifetime: 0.472,
    reorgPerMin: 7.67,
    spectrum: -3.02,
    forms: 5,
    scaleX: 9.19,
    colourfulness: 70.1,
    rms: 0.194,
    blackMean: 0.0692,
    p5: 0.0662,
    arcShape: 'builds',
    thirdsSpread: 0.975,
    peakOver: 2.2,
    surge: 0.564,
    swellsPerMin: 2.67,
    sync: 0.134,
    lag: -1,
    longestRest: 26.8,
    calm: 0.281,
  },
];

// Score sits high inside the calibrated real-show band [lo, hi] and drops
// with each just-noticeable step outside the nearer edge.
// (bandScore 9.0, stepDrop 2.2, holdMax 6.5 in the card's weights below.)

const round1 = x => Math.round(x * 10) / 10;
const clamp10 = x => Math.max(0, Math.min(10, round1(x)));
const fmt = (x, d = 2) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));

// A band is the 10th to 90th percentile of the calibration rows, not their
// whole range (47x-16d). With the first three rows the range was the only
// choice, and it left the bands too narrow. With thirteen rows the range is
// set by the one most unusual show on each measure: a single faded clip
// pulled the low end of Intensity's band so far down that a washed grey test
// clip scored inside it, and one very slow show and one very fast one let
// both a slow and a fast clip score the same on Restraint. Trimming the
// outer tenth at each end keeps those shows in the calibration (they still
// move the percentiles) while the band says where real shows usually sit.
// Percentiles interpolate between neighbouring rows (the common
// "linear" definition, R's type 7), so a band never reaches past the rows
// and one row gives a band of just its own value. This rule was chosen after seeing which checks the
// range failed; it is disclosed here and in the CHANGELOG for that reason.
export const BAND_LOW_PCT = 0.10;
export const BAND_HIGH_PCT = 0.90;

export function quantile(sorted, p) {
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * p;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

export function bandOf(cal, key) {
  const vals = (cal ?? []).map(r => r[key]).filter(x => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!vals.length) return null;
  return [quantile(vals, BAND_LOW_PCT), quantile(vals, BAND_HIGH_PCT)];
}

function stepDistance(value, band, step, kind = 'linear', dir = 'both', pastHigh = 0.35) {
  if (value == null || !Number.isFinite(value) || !band) return null;
  const [lo, hi] = band;
  if (value >= lo && value <= hi) return 0;
  if (dir === 'lowBad' && value > hi) {
    // Past the high end of dark space or rests only gently loses credit.
    const d = (value - hi) / step;
    return d * pastHigh;
  }
  if (dir === 'lowOnly' && value >= lo) return 0;
  if (dir === 'highBad' && value < lo) return 0;
  if (kind === 'ratio') {
    const edge = value < lo ? lo : hi;
    if (value <= 0 || edge <= 0) return 5;
    return Math.abs(Math.log(value / edge)) / Math.log(step);
  }
  return value < lo ? (lo - value) / step : (value - hi) / step;
}

/**
 * Extract normalized card metrics from any of:
 * - full `watchVideo()` result object
 * - saved `design.json` object
 * - a `REAL_SHOW_CARDS` calibration row
 */
export function cardMetrics(read) {
  if (!read || typeof read !== 'object') return {};
  if ('blackMean' in read && 'rms' in read && typeof read.rms === 'number') {
    return { ...read, reliability: { detail: true, reason: null } };
  }
  const ds = read.design ?? read;
  const ph = ds.physics ?? read.physics ?? {};
  const sh = read.shape ?? {};
  const ov = read.overall ?? {};
  const arc = ov.arc ?? {};
  const ft = read.footage ?? {};
  const relDetail = ft.reliable?.detail !== false
    && ds.edgeWidth?.reliable !== false
    && ds.scaleX?.reliable !== false
    && ds.forms?.reliable !== false
    && ph.spectrum?.reliable !== false;

  const thirds = Array.isArray(arc.thirds) && arc.thirds.length === 3 && arc.thirds.every(Number.isFinite)
    ? Math.max(...arc.thirds) - Math.min(...arc.thirds)
    : null;

  return {
    hues: sh.hues ?? null,
    hueSpread: ds.hueSpread?.med ?? null,
    hueGap: ds.hueGap?.med ?? null,
    lifetime: ph.lifetime ?? null,
    lifeCapped: !!ph.lifeCapped,
    reorgPerMin: sh.reorgPerMin ?? null,
    spectrum: ph.spectrum?.reliable === false ? null : (ph.spectrum?.med ?? null),
    forms: ds.forms?.reliable === false ? null : (ds.forms?.med ?? null),
    scaleX: ds.scaleX?.reliable === false ? null : (ds.scaleX?.med ?? null),
    colourfulness: ds.colourfulness?.med ?? null,
    coloured: ds.coloured?.med ?? null,
    rms: ds.rms?.med ?? null,
    blackMean: sh.black?.mean ?? null,
    p5: ds.p5?.med ?? null,
    arcShape: arc.shape ?? null,
    thirdsSpread: thirds,
    peakOver: arc.peakOver ?? null,
    surge: arc.surge ?? null,
    swellsPerMin: sh.swells?.perMin ?? null,
    sync: read.sync?.best ?? arc.sync ?? null,
    lag: read.sync?.lag ?? null,
    longestRest: arc.rest ?? (sh.still === false ? 0 : null),
    calm: Number.isFinite(sh.calm) ? sh.calm : null,
    still: !!sh.still,
    // The technical side (PLAN R-40, watchquality.mjs): no canon grades these
    // yet; they are here so a refit's leads and a fitted prior can read them.
    blur: ds.quality?.blur?.med ?? null,
    noise: ds.quality?.noise?.med ?? null,
    clipHigh: ds.quality?.clipHigh?.med ?? null,
    clipLow: ds.quality?.clipLow?.med ?? null,
    flicker: ds.quality?.flicker ?? null,
    blockiness: Number.isFinite(ft.blockiness) ? ft.blockiness : null,
    cutoff: Number.isFinite(ft.cutoff) ? ft.cutoff : null,
    bpp: Number.isFinite(ft.bpp) ? ft.bpp : null,
    reliability: { detail: relDetail, reason: ft.reliable?.reason ?? null },
  };
}

function evalMeasures(m, bandFor, specs, steps, pastHigh) {
  const measures = [];
  const dists = [];
  for (const s of specs) {
    const val = m[s.key];
    const band = bandFor(s.key);
    const d = stepDistance(val, band, steps[s.key], s.kind ?? 'linear', s.dir ?? 'both', pastHigh);
    measures.push({ measure: s.label, value: val ?? null, band, dist: d, key: s.key });
    if (d != null) dists.push(d);
  }
  return { measures, dists };
}

function bandStr(b, d = 2) {
  if (!b) return 'no cal';
  return b[0] === b[1] ? fmt(b[0], d) : `${fmt(b[0], d)}–${fmt(b[1], d)}`;
}

// Step sizes from compareDesign / comparePhysics / compareReads; any new ones note why:
// - p5: 0.1 (same luminance quantile step size as compareReads' p95 luminance)
// - thirdsSpread: 0.25 (matches overall.mjs 0.30 holds-flat threshold)
// - peakOver: 1.0 (half the range from flat 1.0 to the overall.mjs 1.8 swell bar)
// - surge: 0.2 (spans the distance from overall.mjs steady 0.25 to surging 0.60 in ~2 steps)
// - reorgPerMin: 1.5 (1–2 reorgs in a 1–2 min clip, paired with compareReads swellsPerMin 1.0)
// - sync: 0.2 (exact threshold from compareOverall)
// - lag: 0.5 (half-second audio-to-motion tolerance, matching bill-ham-lights |lag| = 0.50 s)
// - longestRest: 3.0 (one short rest beyond the 2.0 s minimum rest bar in overall.mjs)
const UNITY_SPECS = [
  { key: 'hues', label: 'hues a frame', d: 0 },
  { key: 'hueSpread', label: 'hue spread', d: 2 },
  { key: 'hueGap', label: 'hue gap', d: 0 },
  { key: 'lifetime', label: 'lifetime (s)', kind: 'ratio', d: 2 },
  { key: 'reorgPerMin', label: 'reorgs/min', d: 1 },
];

const COMPLEXITY_SPECS = [
  { key: 'spectrum', label: 'spectrum slope', d: 2 },
  { key: 'forms', label: 'forms a frame', kind: 'ratio', d: 1 },
  { key: 'scaleX', label: 'form scale (% w)', kind: 'ratio', d: 1 },
];

const INTENSITY_SPECS = [
  { key: 'rms', label: 'RMS contrast', d: 2 },
  { key: 'colourfulness', label: 'colourfulness', d: 0 },
  { key: 'blackMean', label: 'near-black share', dir: 'lowBad', d: 2 },
  { key: 'p5', label: 'p5 luminance', step: 0.1, dir: 'highBad', d: 2 },
];

const ARC_SPECS = [
  { key: 'thirdsSpread', label: 'thirds spread', dir: 'lowOnly', d: 2 },
  { key: 'peakOver', label: 'peak over median', dir: 'lowOnly', d: 2 },
  { key: 'surge', label: 'surge spread', d: 2 },
];

const SURPRISE_SPECS = [
  { key: 'reorgPerMin', label: 'reorgs/min', d: 1 },
  { key: 'swellsPerMin', label: 'swells/min', d: 1 },
];

const MUSIC_SPECS = [
  { key: 'sync', label: 'motion-sound r', dir: 'lowOnly', d: 2 },
  { key: 'lag', label: 'sound lag (s)', dir: 'both', d: 2 },
];

const RESTRAINT_SPECS = [
  { key: 'blackMean', label: 'near-black share', dir: 'lowBad', d: 2 },
  { key: 'longestRest', label: 'longest rest (s)', dir: 'lowBad', d: 1 },
  { key: 'calm', label: 'calm share', dir: 'lowBad', d: 2 },
];

function scoreFromDists(dists, w = cardWeights()) {
  if (!dists.length) return null;
  const meanD = dists.reduce((s, x) => s + x, 0) / dists.length;
  return clamp10(w.bandScore - w.stepDrop * meanD);
}

const SPEC_KEYS = { unity: UNITY_SPECS, complexity: COMPLEXITY_SPECS, intensity: INTENSITY_SPECS, arc: ARC_SPECS, surprise: SURPRISE_SPECS, musicFit: MUSIC_SPECS, restraint: RESTRAINT_SPECS };
const STEP_DEFAULTS = {
  unity: { hues: 1.0, hueSpread: 0.2, hueGap: 45, lifetime: 1.5, reorgPerMin: 1.5 },
  complexity: { spectrum: 0.4, forms: 1.5, scaleX: 1.5 },
  intensity: { rms: 0.05, colourfulness: 15, blackMean: 0.15, p5: 0.1 },
  arc: { thirdsSpread: 0.25, peakOver: 1.0, surge: 0.2 },
  surprise: { reorgPerMin: 1.5, swellsPerMin: 1.0 },
  musicFit: { sync: 0.2, lag: 0.5 },
  restraint: { blackMean: 0.15, longestRest: 3.0, calm: 0.15 },
};

/**
 * The card's numbers, adjustable through the config's `weights.card`
 * (scripts/watchweights.mjs, docs/weights.md). `steps` are the just-noticeable
 * steps above, one per canon and measure; `bands` the real-show bands each
 * measure is scored against (each measure's range over REAL_SHOW_CARDS, null
 * where no real show has it). A company with its own rated footage can put
 * its own bands here, the same thing `reelreader --refit` does from a
 * ratings.json; a fit in use (card-fit.json) still takes the bands' place.
 */
export const cardWeights = defineWeights('card', {
  bandScore: 9.0, stepDrop: 2.2, holdMax: 6.5, pastHighShare: 0.35, stillScore: 0.5,
  steps: STEP_DEFAULTS,
  bands: Object.fromEntries([...new Set(Object.values(SPEC_KEYS).flat().map(x => x.key))].map(k => [k, bandOf(REAL_SHOW_CARDS, k)])),
  mud: { minHues: 4, colourfulness: 30, step: 15, drop: 1.5 },
  music: { lagFloor: 0.5, strongSync: 0.4, strongBase: 8.8, strongSlope: 1.2, strongMax: 9.5, weakBase: 8.5, weakDrop: 2.2, lagDrop: 1.5 },
  weakTie: 0.6,
}, 'the report card: steps, bands and scores (watchcard.mjs)');

/** Spearman's rank correlation with average tie handling over finite numeric pairs. */
export function spearman(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const rank = arr => {
    const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const r = new Float64Array(n);
    for (let i = 0; i < n;) {
      let j = i;
      while (j + 1 < n && idx[j + 1].v === idx[i].v) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k].i] = avg;
      i = j + 1;
    }
    return r;
  };
  const rx = rank(xs), ry = rank(ys);
  const mx = (n + 1) / 2;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) {
    const a = rx[i] - mx, b = ry[i] - mx;
    num += a * b; dx2 += a * a; dy2 += b * b;
  }
  return dx2 > 0 && dy2 > 0 ? num / Math.sqrt(dx2 * dy2) : 0;
}

const CANON_KEY = {
  Unity: 'unity',
  Complexity: 'complexity',
  Intensity: 'intensity',
  Arc: 'arc',
  Surprise: 'surprise',
  'Music fit': 'musicFit',
  Restraint: 'restraint',
};

/**
 * Load `ratings.json` from the reference library if present, together with its
 * directory list so rated film `design.json` files can be resolved.
 */
export function loadRatings({ env = process.env, libDirs = null } = {}) {
  const dirs = libDirs ?? libraryDirs(env);
  for (const dir of dirs) {
    const f = path.join(dir, 'ratings.json');
    if (fs.existsSync(f)) {
      let ratings = null;
      try { ratings = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* unreadable: no ratings */ }
      return { ratings, libDirs: dirs, ...loadFit(dir) };
    }
  }
  return { ratings: null, libDirs: dirs };
}

/**
 * The card fitted to the user's own ratings, `card-fit.json` beside
 * ratings.json (written by `--refit`, scripts/watchfit.mjs, PLAN 47p-5 and
 * 47x-15). Its rows replace REAL_SHOW_CARDS as the bands only when the fit
 * predicted clips it was not fitted on (`used`, set by the refit from its
 * leave-one-out agreement): a fit that only agrees with its own clips would
 * swap a calibration on real shows for one on nothing. Returns `cal` and
 * `fitNote` (the card's first line) when it is used, nothing otherwise.
 */
export function loadFit(dir) {
  const f = path.join(dir, 'card-fit.json');
  if (!fs.existsSync(f)) return {};
  try {
    const fit = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!fit?.used || !Array.isArray(fit.cal) || fit.cal.length < 2) return {};
    const within = fit.agreement?.within?.leaveOneOut;
    const loo = within ?? fit.agreement?.leaveOneOut;
    return { cal: fit.cal, fitNote: `Bands fitted to your ratings (${fit.liked?.length ?? fit.cal.length} clips you rated highest of ${fit.n}; on clips left out of the fit it agrees rho ${loo?.rho?.toFixed(2) ?? '–'}${within ? ' within their groups' : ''}), not to the real shows. The agreement below is with the same ratings, so it flatters the fit.` };
  } catch { return {}; }
}

/** The read a rated clip is graded from: its kept design.json, a real show's row, or the entry's own `read`. */
export function ratedRead(filmKey, ratings, dirs) {
  return resolveFilmRead(filmKey, ratings, dirs);
}

function resolveFilmRead(filmKey, ratings, dirs) {
  const slug = refName(filmKey);
  for (const dir of dirs) {
    for (const candidate of [filmKey, slug]) {
      if (!candidate) continue;
      const f = path.join(dir, candidate, 'design.json');
      if (fs.existsSync(f)) {
        try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* skip unreadable */ }
      }
    }
  }
  const calHit = REAL_SHOW_CARDS.find(r => r.name === filmKey || r.name === slug);
  if (calHit) return calHit;
  const entry = ratings?.[filmKey];
  if (entry?.read && typeof entry.read === 'object') return entry.read;
  return null;
}

/**
 * Grade a watched film (or `design.json` / `REAL_SHOW_CARDS` row) across the
 * seven canons calibrated against `REAL_SHOW_CARDS`.
 */
export function reportCard(read, { cal = REAL_SHOW_CARDS, ratings = null, libDirs = null, fitNote = null } = {}) {
  const m = cardMetrics(read);
  const w = cardWeights();
  // The real-show bands come from the weights (so a config can move them); a fit's rows are its own.
  const band = key => (cal === REAL_SHOW_CARDS ? w.bands[key] ?? null : bandOf(cal, key));
  const ev = (canon, specs) => evalMeasures(m, band, specs, w.steps[canon], w.pastHighShare);
  const fromDists = d => scoreFromDists(d, w);

  // 1. Unity (Monroe Beardsley)
  const uEval = ev('unity', UNITY_SPECS);
  const uScore = fromDists(uEval.dists);
  const uWhy = uScore == null
    ? 'not graded (palette and hold measures missing)'
    : `${m.hues ?? '–'} hues (band ${bandStr(band('hues'), 0)}), spread ${fmt(m.hueSpread, 2)} (${bandStr(band('hueSpread'), 2)}), gap ${fmt(m.hueGap, 0)}°, reorgs ${fmt(m.reorgPerMin, 1)}/min${m.lifetime != null ? `, lifetime ${fmt(m.lifetime, 1)} s` : ''}`;

  // 2. Complexity (Beardsley, Birkhoff, Berlyne's inverted U)
  let cEval = ev('complexity', COMPLEXITY_SPECS);
  let cScore;
  let cWhy;
  if (m.reliability?.detail === false) {
    cScore = null;
    cWhy = `not graded (compression softness: ${m.reliability.reason ?? 'detail measures unreliable'})`;
  } else if (m.forms === 0 && (m.scaleX == null || m.spectrum == null)) {
    cScore = 0.0;
    cWhy = `0 forms a frame, no spectral or scale structure (flat ground; real shows ${bandStr(band('forms'), 0)} forms, spectrum ${bandStr(band('spectrum'), 2)})`;
  } else if (!cEval.dists.length) {
    cScore = null;
    cWhy = 'not graded (form and spectrum measures missing)';
  } else {
    // Mud penalty: greyed low colourfulness across many hues.
    const mudSteps = (m.hues ?? 0) >= w.mud.minHues && m.colourfulness != null && m.colourfulness < w.mud.colourfulness
      ? (w.mud.colourfulness - m.colourfulness) / w.mud.step : 0;
    cScore = clamp10(fromDists(cEval.dists) - mudSteps * w.mud.drop);
    cWhy = `spectrum ${fmt(m.spectrum, 2)} (${bandStr(band('spectrum'), 2)}), ${fmt(m.forms, 0)} forms (${bandStr(band('forms'), 0)}), scale ${fmt(m.scaleX, 1)}% (${bandStr(band('scaleX'), 1)}%)${mudSteps > 0 ? `; muted mud (${fmt(m.colourfulness, 0)} across ${m.hues} hues)` : ''}`;
  }

  // 3. Intensity (Monroe Beardsley)
  const iEval = ev('intensity', INTENSITY_SPECS);
  const iScore = fromDists(iEval.dists);
  const iWhy = iScore == null
    ? 'not graded (light and colour measures missing)'
    : `RMS ${fmt(m.rms, 2)} (${bandStr(band('rms'), 2)}), colourfulness ${fmt(m.colourfulness, 0)} (${bandStr(band('colourfulness'), 0)}), near-black ${m.blackMean != null ? `${(m.blackMean * 100).toFixed(0)}%` : '–'}, p5 ${fmt(m.p5, 2)}`;

  // 4. Arc (Leonard Meyer, David Huron)
  const aEval = ev('arc', ARC_SPECS);
  let aScore = null;
  let aWhy;
  if (m.arcShape === 'still' || m.still) {
    aScore = w.stillScore;
    aWhy = 'still picture with no build, peak or release';
  } else if (!aEval.dists.length) {
    aScore = null;
    aWhy = 'not graded (motion arc measures missing)';
  } else {
    const raw = fromDists(aEval.dists);
    const capped = m.arcShape === 'holds' ? Math.min(raw, w.holdMax) : raw;
    aScore = round1(capped);
    aWhy = `${m.arcShape ?? 'arc'} (thirds spread ${fmt(m.thirdsSpread, 2)}, peak ${fmt(m.peakOver, 1)}× median, surge ${fmt(m.surge, 2)})`;
  }

  // 5. Surprise (David Huron, Daniel Berlyne's inverted U)
  const sEval = ev('surprise', SURPRISE_SPECS);
  const sScore = m.still ? w.stillScore : fromDists(sEval.dists);
  const sWhy = m.still
    ? 'still picture with no pattern breaks'
    : sScore == null
      ? 'not graded (reorganisation and swell measures missing)'
      : `${fmt(m.reorgPerMin, 1)} reorgs/min (band ${bandStr(band('reorgPerMin'), 1)}), ${fmt(m.swellsPerMin, 1)} swells/min (${bandStr(band('swellsPerMin'), 1)})`;

  // 6. Music fit (David Huron): "not graded" (score null) when no audio track
  const mEval = ev('musicFit', MUSIC_SPECS);
  let mScore = null;
  let mWhy;
  if (m.sync == null || !Number.isFinite(m.sync)) {
    mScore = null;
    mWhy = 'not graded (no audio track or flat sound)';
  } else {
    const lagBand = band('lag');
    const lagAbs = m.lag != null ? Math.abs(m.lag) : 0;
    const mw = w.music;
    const calLagMax = lagBand ? Math.max(Math.abs(lagBand[0]), Math.abs(lagBand[1]), mw.lagFloor) : mw.lagFloor;
    const syncDist = stepDistance(m.sync, band('sync'), w.steps.musicFit.sync, 'linear', 'lowOnly') ?? 0;
    const lagDist = Math.max(0, lagAbs - calLagMax) / w.steps.musicFit.lag;
    // Reward higher correlation monotonically inside/above the single real audio reference.
    const base = m.sync >= mw.strongSync ? Math.min(mw.strongMax, mw.strongBase + (m.sync - mw.strongSync) * mw.strongSlope) : mw.weakBase - syncDist * mw.weakDrop;
    mScore = clamp10(base - lagDist * mw.lagDrop);
    mWhy = `motion-sound r ${fmt(m.sync, 2)} (band >= ${bandStr(band('sync'), 2)}), lag ${fmt(m.lag ?? 0, 2)} s`;
  }

  // 7. Restraint (the wet show)
  const rEval = ev('restraint', RESTRAINT_SPECS);
  const rScore = fromDists(rEval.dists);
  const rWhy = rScore == null
    ? 'not graded (dark space and calm measures missing)'
    : `near-black ${m.blackMean != null ? `${(m.blackMean * 100).toFixed(0)}%` : '–'} (${m.blackMean != null ? `${(band('blackMean')[0] * 100).toFixed(0)}–${(band('blackMean')[1] * 100).toFixed(0)}%` : '–'}), rest ${fmt(m.longestRest, 1)} s, calm ${m.calm != null ? `${(m.calm * 100).toFixed(0)}%` : '–'}`;

  const cleanMeasures = ms => ms.map(({ measure, value, band }) => ({ measure, value, band }));
  const evalsByName = new Map([
    ['Unity', uEval], ['Complexity', cEval], ['Intensity', iEval],
    ['Arc', aEval], ['Surprise', sEval], ['Music fit', mEval], ['Restraint', rEval],
  ]);

  const canons = [
    { name: 'Unity', score: uScore, measures: cleanMeasures(uEval.measures), why: uWhy, source: 'Monroe Beardsley' },
    { name: 'Complexity', score: cScore, measures: cleanMeasures(cEval.measures), why: cWhy, source: 'Monroe Beardsley; George Birkhoff; Daniel Berlyne' },
    { name: 'Intensity', score: iScore, measures: cleanMeasures(iEval.measures), why: iWhy, source: 'Monroe Beardsley' },
    { name: 'Arc', score: aScore, measures: cleanMeasures(aEval.measures), why: aWhy, source: 'Leonard Meyer; David Huron' },
    { name: 'Surprise', score: sScore, measures: cleanMeasures(sEval.measures), why: sWhy, source: 'David Huron; Daniel Berlyne' },
    { name: 'Music fit', score: mScore, measures: cleanMeasures(mEval.measures), why: mWhy, source: 'David Huron' },
    { name: 'Restraint', score: rScore, measures: cleanMeasures(rEval.measures), why: rWhy, source: 'the wet show' },
  ];

  // Verdict: two or three sentences: strongest, weakest, and the one change to lift weakest most.
  const graded = canons.filter(c => c.score != null).sort((a, b) => b.score - a.score);
  const ungraded = canons.filter(c => c.score == null).map(c => c.name);
  let verdict;
  if (!graded.length) {
    verdict = 'Too few measures to grade this clip against the real-show calibration.';
  } else {
    const strongest = graded.slice(0, 2).map(c => `${c.name} (${c.score.toFixed(1)})`).join(' and ');
    const weakest = graded.at(-1);
    const secondWeak = graded.length > 2 && graded.at(-2).score < weakest.score + w.weakTie ? ` and ${graded.at(-2).name} (${graded.at(-2).score.toFixed(1)})` : '';
    const wMeasures = evalsByName.get(weakest.name)?.measures ?? [];
    const worst = [...wMeasures].filter(x => x.dist != null).sort((a, b) => b.dist - a.dist)[0];
    let lift;
    if (worst && worst.dist > 0 && worst.band) {
      const dir = worst.value < worst.band[0] ? 'raising' : 'lowering';
      const target = worst.value < worst.band[0] ? worst.band[0] : worst.band[1];
      lift = `${dir} ${worst.measure} from ${fmt(worst.value)} toward ${fmt(target)} would lift ${weakest.name} most`;
    } else {
      lift = `giving ${weakest.name} more breathing room would lift it most`;
    }
    verdict = `Strongest on ${strongest}; weakest on ${weakest.name} (${weakest.score.toFixed(1)})${secondWeak}.${ungraded.length ? ` Not graded: ${ungraded.join(', ')}.` : ''} Most helpful change: ${lift}.`;
  }

  // Ratings agreement (the user's own ratings.json) (Spearman's rho per canon where n >= 3).
  const agreement = {};
  const agreementParts = [];
  if (ratings && typeof ratings === 'object') {
    const dirs = libDirs ?? libraryDirs();
    const cachedCards = new Map();
    for (const filmKey of Object.keys(ratings)) {
      const entry = ratings[filmKey];
      if (!entry || typeof entry !== 'object') continue;
      const rRead = resolveFilmRead(filmKey, ratings, dirs);
      if (!rRead) continue;
      cachedCards.set(filmKey, reportCard(rRead, { cal, ratings: null }));
    }
    for (const canon of canons) {
      const rKey = CANON_KEY[canon.name];
      const toolScores = [], ownerScores = [];
      for (const [filmKey, subCard] of cachedCards) {
        const entry = ratings[filmKey];
        const oVal = entry?.[rKey] ?? entry?.[canon.name] ?? entry?.[canon.name.toLowerCase()];
        const cEntry = subCard.canons.find(c => c.name === canon.name);
        if (typeof oVal === 'number' && Number.isFinite(oVal) && cEntry?.score != null && Number.isFinite(cEntry.score)) {
          toolScores.push(cEntry.score);
          ownerScores.push(oVal);
        }
      }
      if (toolScores.length >= 3) {
        const rho = spearman(toolScores, ownerScores);
        agreement[canon.name] = { rho, n: toolScores.length };
        agreementParts.push(`${canon.name} rho ${rho.toFixed(2)} (n=${toolScores.length})`);
      }
    }
    // Overall: the mean of a clip's graded canons against its overall mark
    // (47p-5). Most raters give one mark a clip and leave the canons blank,
    // and with only the canons read their ratings never met the card.
    const tool = [], own = [];
    for (const [filmKey, subCard] of cachedCards) {
      const o = ratings[filmKey]?.overall, g = subCard.canons.filter(c => c.score != null);
      if (typeof o === 'number' && Number.isFinite(o) && g.length) { tool.push(g.reduce((a, c) => a + c.score, 0) / g.length); own.push(o); }
    }
    if (tool.length >= 3) {
      const rho = spearman(tool, own);
      agreement.Overall = { rho, n: tool.length };
      agreementParts.push(`Overall rho ${rho.toFixed(2)} (n=${tool.length})`);
    }
  }

  const lines = [...(fitNote ? [fitNote, ''] : []), ...formatCardLines({ canons, verdict, agreementParts })];
  return { canons, verdict, agreement, lines };
}

/** Format report-card lines for `summary.md` (`"Canon 7.2/10: <why>"`, then verdict). */
export function formatCardLines({ canons, verdict, agreementParts = [] }) {
  const rows = canons.map(c => (
    c.score == null
      ? `${c.name} not graded: ${c.why}`
      : `${c.name} ${c.score.toFixed(1)}/10: ${c.why}`
  ));
  return [
    ...rows,
    '',
    verdict,
    ...(agreementParts.length ? ['', `Agreement with your ratings (Spearman's rho): ${agreementParts.join('; ')}`] : []),
  ];
}

/** Side-by-side table comparing this film's report card against a reference's card. */
export function formatSideBySideCards(curCard, refCard, refTitle = 'reference') {
  if (!curCard?.canons || !refCard?.canons) return [];
  const fmtS = c => (c?.score == null ? 'not graded' : `${c.score.toFixed(1)}/10`);
  const out = [
    `## Report card (side by side: this film vs ${refTitle})`,
    '',
    `| Canon | This film | ${refTitle} |`,
    '|---|---|---|',
  ];
  for (let i = 0; i < curCard.canons.length; i++) {
    const a = curCard.canons[i];
    const b = refCard.canons.find(c => c.name === a.name) ?? refCard.canons[i];
    out.push(`| ${a.name} | ${fmtS(a)} | ${fmtS(b)} |`);
  }
  return out;
}
