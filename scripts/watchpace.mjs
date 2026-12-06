/**
 * Pace and structure (PLAN R-8): how a cut film opens, the rhythm of its shot
 * lengths, the sections its cutting falls into and where it is most and least
 * intense. Beside watch.mjs, which hands it the shot list (scripts/watchshots.mjs)
 * and the samples' rows.
 *
 * Who asked: the owner wanted narrative footage read the way editors, film
 * scholars and people who make short videos for a living read it, and asked
 * what the research says makes films, television and viral videos hold an
 * audience (docs/narrative.md has that research and where each number below
 * comes from). Of what the research measures, these are the parts that can be
 * read from the cutting, the motion and the loudness alone, with no model of
 * what is in the picture:
 *
 *   1. The hook. Short-video platforms report most of their drop-off in the
 *      first seconds, and people who cut for them open on change: a cut, a
 *      move, a sound. So the opening HOOK_S seconds are read against the rest:
 *      when the first cut comes, how many cuts the opening holds against an
 *      average stretch of the same length after it, the opening's motion as a
 *      share of the rest's, its loudness against the rest's, and when the
 *      sound starts. These say what the opening does, not whether it works:
 *      no measure here has been held against an audience's retention, and the
 *      words say so (PLAN R-14 is the set that would).
 *
 *   2. The rhythm of the shot lengths. The average shot length (ASL) is the
 *      measure the cinemetrics literature is built on: Hollywood features ran
 *      about 10 s in the 1930s and 1940s and under 4 s after 2000 (Cutting,
 *      Brunick, DeLong, Iricinschi and Candan 2011, 160 films). The median is
 *      printed beside it because shot lengths are skewed and one long take
 *      moves the mean (Salt's point, and Redfern's). The spread is the
 *      coefficient of variation; whether neighbouring shots are alike is the
 *      lag-one correlation of the log lengths (an editor who cuts a quick run
 *      then a slow run gives a high one; lengths shuffled at random give
 *      none). And the 1/f slope: Cutting, DeLong and Nothelfer (2010) found
 *      that the shot lengths of later Hollywood films, taken as a sequence,
 *      have a power spectrum near 1/f (long waves of quick and slow cutting
 *      over the runtime, like the fluctuations of human attention), and
 *      Cutting, DeLong and Brunick (2018) measured 0.55 on average over 263
 *      films, 0 to 1.54. Here the slope comes from Welch's method on the log
 *      lengths (log because the lengths are skewed and the slope should not
 *      hang on one long take): segments of 64 shots, half overlapped, a Hann
 *      window, the periodogram averaged, a straight line fitted to log power
 *      against log frequency over the 31 frequencies above zero. It needs 64
 *      shots and says so below that (a short has a dozen: no slope to read).
 *
 *   3. Sections. Films and episodes are built in parts (acts, sequences, a
 *      cold open, a montage) and the cutting often changes pace between
 *      them. The parts are the runs of log shot length that fit the lengths
 *      best, found by dynamic programming over every place a break could go
 *      (paceBreaks says how), each run at least MIN_SHOTS shots, and then
 *      neighbouring runs whose average lengths differ by less than
 *      SPLIT_RATIO (less than an editor would call a change of pace) joined.
 *      A first try split in two and split each side again (binary
 *      segmentation, on a t between the sides); it never found a slow middle
 *      between two quick ends, because no single split leaves one side all
 *      quick (PLAN, Failed). The penalty was set on made lengths: of 200
 *      films of 200 shots drawn from one log-normal (no sections in them),
 *      PENALTY 3 split one and 4 none, so it is 5; at every penalty from 1
 *      to 6 three made sections (the test's) split exactly where they were
 *      made, 50 of 50.
 *
 *   4. Intensity over the runtime. Where a film is most intense is where its
 *      cutting, motion and loudness are high together. Windows a tenth of the
 *      runtime long (5 s at least), each step half a window: in each, the
 *      cuts a second, the median motion (cut samples left out: a cut is a
 *      change of shot, not motion), and the median loudness; each turned into
 *      a z-score across the windows, and their mean is the window's
 *      intensity. The peak and the calmest window are printed with how far
 *      into the runtime they fall: Hollywood structure puts a climax late,
 *      a short that front-loads its payoff peaks early, and that difference
 *      is what this shows.
 */

import { esc } from './watchreport.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The pace read's numbers, adjustable through the config's `weights.pace`
 * (scripts/watchweights.mjs, docs/weights.md). The exported names below are
 * the defaults, kept as the package's API; the read uses the weights in force.
 * `alphaMin` (the 1/f slope's segment) is how the slope is computed, not a bar,
 * so it stays a constant.
 */
export const paceWeights = defineWeights('pace', {
  hookSec: 3, hookMinSpans: 4, soundDb: -45,
  minShots: 4, penalty: 5, sigmaFloor: 0.15, splitRatio: 1.5,
  paceRatio: 1.33,
  curve: { windowDiv: 10, windowMinSec: 5 },
}, 'shot rhythm, sections by pace, the opening against the rest (watchpace.mjs)');
const PD = paceWeights.defaults;
export const HOOK_S = PD.hookSec;
export const MIN_SHOTS = PD.minShots;
export const PENALTY = PD.penalty;
export const SIGMA_FLOOR = PD.sigmaFloor;
export const SPLIT_RATIO = PD.splitRatio;
export const ALPHA_MIN = 64;

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const median = a => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const meanOf = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const sdOf = a => { const m = meanOf(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };

/**
 * The 1/f slope of a sequence (alpha in 1/f^alpha), by Welch's method:
 * segments of `seg` values, half overlapped, Hann windowed, periodograms
 * averaged, a least-squares line through log power against log frequency
 * over every frequency above zero and below Nyquist. Null when the sequence
 * is shorter than one segment.
 */
export function spectralSlope(x, seg = ALPHA_MIN) {
  if (x.length < seg) return null;
  const m = meanOf(x), sd = sdOf(x) || 1;
  const z = x.map(v => (v - m) / sd);
  const win = Array.from({ length: seg }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (seg - 1)));
  const K = seg / 2, P = new Float64Array(K);
  let nseg = 0;
  for (let s0 = 0; s0 + seg <= z.length; s0 += seg / 2) {
    const part = z.slice(s0, s0 + seg), pm = meanOf(part);
    for (let k = 1; k < K; k++) {
      let re = 0, im = 0;
      for (let i = 0; i < seg; i++) { const v = (part[i] - pm) * win[i], a = (2 * Math.PI * k * i) / seg; re += v * Math.cos(a); im -= v * Math.sin(a); }
      P[k] += re * re + im * im;
    }
    nseg++;
  }
  const lx = [], ly = [];
  for (let k = 1; k < K; k++) { lx.push(Math.log10(k / seg)); ly.push(Math.log10(P[k] / nseg + 1e-12)); }
  const mx = meanOf(lx), my = meanOf(ly);
  let num = 0, den = 0;
  for (let i = 0; i < lx.length; i++) { num += (lx[i] - mx) * (ly[i] - my); den += (lx[i] - mx) ** 2; }
  return -num / den;
}

/** The rhythm of a list of shot lengths (seconds). */
export function shotRhythm(lengths) {
  const n = lengths.length;
  if (!n) return { n: 0 };
  const logs = lengths.map(v => Math.log(Math.max(1e-3, v)));
  let lag1 = null;
  if (n >= 8) {
    const m = meanOf(logs); let num = 0, den = 0;
    for (let i = 0; i < n; i++) { den += (logs[i] - m) ** 2; if (i) num += (logs[i] - m) * (logs[i - 1] - m); }
    lag1 = den > 0 ? num / den : 0;
  }
  const mean = meanOf(lengths);
  return { n, mean, median: median(lengths), cv: n > 1 ? sdOf(lengths) / mean : 0, lag1, alpha: spectralSlope(logs) };
}

/**
 * Where the cutting changes pace: indices into `lengths` where a new section
 * starts. The log lengths are cut into the runs that fit them best, by
 * dynamic programming over every place a break could go (each run's cost its
 * sum of squares about its own mean, each run beyond the first costing a
 * penalty of PENALTY · σ² · ln n, σ the shot-to-shot spread read from the
 * median of neighbouring differences, floored at SIGMA_FLOOR), each run
 * MIN_SHOTS long at least. Then neighbouring runs whose average lengths
 * differ by less than SPLIT_RATIO are joined, the closest pair first.
 */
export function paceBreaks(lengths, { minShots = paceWeights().minShots, penalty = paceWeights().penalty, ratio = paceWeights().splitRatio, sigmaFloor = paceWeights().sigmaFloor } = {}) {
  const x = lengths.map(v => Math.log(Math.max(1e-3, v)));
  const n = x.length;
  if (n < 2 * minShots) return [];
  const d = []; for (let i = 1; i < n; i++) d.push(Math.abs(x[i] - x[i - 1]));
  const sigma = Math.max(sigmaFloor, (median(d) ?? 0) / (0.6745 * Math.SQRT2));
  const beta = penalty * sigma * sigma * Math.log(n);
  const S = [0], Q = [0];
  for (let i = 0; i < n; i++) { S.push(S[i] + x[i]); Q.push(Q[i] + x[i] * x[i]); }
  const cost = (i, j) => { const m = j - i, s = S[j] - S[i]; return Q[j] - Q[i] - (s * s) / m; };
  const F = new Float64Array(n + 1).fill(Infinity), from = new Int32Array(n + 1).fill(-1);
  F[0] = -beta;
  for (let j = minShots; j <= n; j++) {
    for (let i = 0; i <= j - minShots; i++) {
      if (i > 0 && i < minShots) continue;
      if (F[i] === Infinity) continue;
      const v = F[i] + cost(i, j) + beta;
      if (v < F[j]) { F[j] = v; from[j] = i; }
    }
  }
  let edges = [n];
  for (let j = n; j > 0; j = from[j]) edges.unshift(from[j]);
  // Join neighbours whose average lengths are too alike to call a change of pace.
  const gm = (a, b) => Math.exp((S[b] - S[a]) / (b - a));
  for (;;) {
    let best = -1, bestR = Infinity;
    for (let k = 1; k < edges.length - 1; k++) {
      const r = Math.max(gm(edges[k - 1], edges[k]), gm(edges[k], edges[k + 1])) / Math.min(gm(edges[k - 1], edges[k]), gm(edges[k], edges[k + 1]));
      if (r < bestR) { bestR = r; best = k; }
    }
    if (best < 0 || bestR >= ratio) break;
    edges.splice(best, 1);
  }
  return edges.slice(1, -1);
}

/**
 * Intensity over the runtime: windows of a tenth of the span (5 s at least),
 * half-window steps, each the mean z-score of its cuts a second, its median
 * motion and its median loudness (whichever of them vary across windows).
 */
export function intensityCurve({ rows, boundaries, from, end }) {
  const span = end - from, cw = paceWeights().curve;
  const W = Math.max(cw.windowMinSec, span / cw.windowDiv);
  if (span < 2 * W) return null;
  const wins = [];
  for (let a = from; a + W <= end + 1e-6; a += W / 2) {
    const b = a + W;
    const rs = rows.filter(r => r.t >= a && r.t < b && !r.cut && !r.fade && !r.title);
    const loud = rs.map(r => r.loud).filter(v => v != null);
    wins.push({ from: a, to: b, mid: a + W / 2, cuts: boundaries.filter(t => t >= a && t < b).length / W,
      motion: median(rs.map(r => r.motion)) ?? 0, loud: loud.length ? median(loud) : null });
  }
  const keys = ['cuts', 'motion', 'loud'].filter(k => wins.every(w => w[k] != null));
  const z = {};
  for (const k of keys) {
    const v = wins.map(w => w[k]), m = meanOf(v), sd = sdOf(v);
    z[k] = sd > 1e-9 ? v.map(x => (x - m) / sd) : null;
  }
  const used = keys.filter(k => z[k]);
  wins.forEach((w, i) => { w.intensity = used.length ? meanOf(used.map(k => z[k][i])) : 0; });
  let peak = wins[0], calm = wins[0];
  for (const w of wins) { if (w.intensity > peak.intensity) peak = w; if (w.intensity < calm.intensity) calm = w; }
  return { window: W, wins, used, peak, calm, flat: !used.length };
}

/**
 * The opening HOOK_S seconds against the rest. Null when the watched span is
 * under four openings long (nothing to hold the opening against).
 */
export function hookRead({ rows, boundaries, from, end, hasSound }) {
  const w = paceWeights();
  const span = end - from, H = w.hookSec;
  if (span < w.hookMinSpans * H) return null;
  const inHook = boundaries.filter(t => t < from + H).length;
  const after = boundaries.filter(t => t >= from + H).length;
  const restPerHook = (after / (span - H)) * H;
  const calm = r => !r.cut && !r.fade && !r.title;
  const mH = median(rows.filter(r => r.t < from + H && calm(r)).map(r => r.motion));
  const mR = median(rows.filter(r => r.t >= from + H && calm(r)).map(r => r.motion));
  let loudDiff = null, soundAt = null;
  if (hasSound) {
    const lH = median(rows.filter(r => r.t < from + H && r.loud != null).map(r => r.loud));
    const lR = median(rows.filter(r => r.t >= from + H && r.loud != null).map(r => r.loud));
    if (lH != null && lR != null) loudDiff = lH - lR;
    const first = rows.find(r => r.loud != null && r.loud > w.soundDb);
    soundAt = first ? first.t - from : null;
  }
  return { seconds: H, firstCut: boundaries.length ? boundaries[0] - from : null, cuts: inHook, restPerHook,
    // The rest's motion under STILL's 0.1% a sample is no motion to hold the
    // opening against: a still clip printed "motion in the opening 170.6×
    // the rest's" from codec noise over codec noise (PLAN R-183).
    motionRatio: mH != null && mR >= 0.1 ? mH / mR : null, loudDiff, soundAt };
}

const paceWord = (len, overall, k = paceWeights().paceRatio) => (len < overall / k ? 'quick' : len > overall * k ? 'slow' : 'even');

/**
 * The whole read. `shots` is shotList's result; `rows` watch.mjs's samples;
 * `from` and `end` the watched window; `hasSound` whether the clip has sound.
 */
export function paceRead({ shots, rows, from = 0, end, hasSound = false }) {
  const list = shots?.shots ?? [];
  const stop = end ?? (list.length ? list[list.length - 1].end : from);
  const boundaries = list.slice(1).map(s => s.start);
  const lengths = list.map(s => s.length);
  const rhythm = shotRhythm(lengths);
  const brk = paceBreaks(lengths);
  const edges = [0, ...brk, list.length];
  const sections = list.length > 1 ? edges.slice(0, -1).map((a, i) => {
    const part = list.slice(a, edges[i + 1]);
    const avg = meanOf(part.map(s => s.length));
    return { from: part[0].start, to: part[part.length - 1].end, shots: part.length, avg, pace: paceWord(avg, rhythm.mean) };
  }) : [];
  const hook = hookRead({ rows, boundaries, from, end: stop, hasSound });
  const curve = intensityCurve({ rows, boundaries, from, end: stop });
  const res = { hook, rhythm, sections, curve, span: stop - from, from };
  res.lines = paceLines(res);
  return res;
}

const x10 = v => Math.round(v * 10) / 10;

/** The summary's lines. */
export function paceLines(p) {
  const out = [];
  const h = p.hook;
  if (h) {
    const parts = [h.firstCut == null ? 'no cut at all' : `first cut at ${h.firstCut.toFixed(1)} s`,
      `${h.cuts} cut${h.cuts === 1 ? '' : 's'} in the first ${h.seconds} s against ${x10(h.restPerHook)} in an average ${h.seconds} s after`];
    if (h.motionRatio != null) parts.push(`motion in the opening ${h.motionRatio.toFixed(1)}× the rest's`);
    if (h.loudDiff != null) parts.push(`loudness ${h.loudDiff >= 0 ? '+' : ''}${h.loudDiff.toFixed(0)} dB against the rest`);
    if (h.soundAt != null) parts.push(`sound from ${h.soundAt.toFixed(1)} s`);
    out.push(`- opening: ${parts.join('; ')} (what the opening does, not whether it holds an audience)`);
  } else out.push(`- opening: under ${paceWeights().hookMinSpans * paceWeights().hookSec} s watched, so no opening to hold against the rest`);
  const r = p.rhythm;
  if (r.n > 1) {
    const bits = [`${r.n} shots, average ${r.mean.toFixed(1)} s, median ${r.median.toFixed(1)} s, spread (CV) ${r.cv.toFixed(2)}`];
    if (r.lag1 != null) bits.push(`neighbouring shots alike r = ${r.lag1.toFixed(2)}`);
    bits.push(r.alpha != null
      ? `1/f slope ${r.alpha.toFixed(2)} (0 is shot lengths in no order; feature films measured 0.55 on average, 0 to 1.5)`
      : `1/f slope needs ${ALPHA_MIN} shots (has ${r.n})`);
    out.push(`- rhythm: ${bits.join('; ')}`);
  } else out.push('- rhythm: one shot, no cutting to read');
  if (p.sections.length > 1) {
    out.push(`- sections by pace: ${p.sections.map(s => `${stamp(s.from)}–${stamp(s.to)} ${s.pace} (${s.shots} shots, average ${s.avg.toFixed(1)} s)`).join('; ')}`);
  } else if (p.sections.length === 1) out.push('- sections by pace: one, the cutting keeps one pace throughout');
  const c = p.curve;
  if (c && !c.flat) {
    const at = w => `${stamp(w.mid)} (${Math.round(((w.mid - p.from) / p.span) * 100)}% of the way)`;
    out.push(`- intensity (${c.used.join(', ')} together, ${c.window.toFixed(0)} s windows): peak at ${at(c.peak)}, calmest at ${at(c.calm)}`);
  } else if (c) out.push('- intensity: even throughout, no peak');
  return out;
}

/** For design.json: the read without its lines or per-window rows. */
export function paceOut(p) {
  if (!p) return null;
  const { lines, curve, ...rest } = p;
  return { ...rest, curve: curve && { window: curve.window, used: curve.used, peak: curve.peak, calm: curve.calm,
    wins: curve.wins.map(w => ({ mid: +w.mid.toFixed(2), intensity: +w.intensity.toFixed(3) })) } };
}

/** The report page's section, after the shot list. */
export function paceSection(p) {
  if (!p) return null;
  const c = p.curve;
  let svg = '';
  if (c && !c.flat && c.wins.length > 1) {
    const W = 600, H = 80, lo = Math.min(...c.wins.map(w => w.intensity)), hi = Math.max(...c.wins.map(w => w.intensity));
    const X = t => ((t - p.from) / p.span) * W, Y = v => H - 6 - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - 12);
    const pts = c.wins.map(w => `${X(w.mid).toFixed(1)},${Y(w.intensity).toFixed(1)}`).join(' ');
    const bands = p.sections.map((s, i) => `<rect x="${X(s.from).toFixed(1)}" y="0" width="${(X(s.to) - X(s.from)).toFixed(1)}" height="${H}" fill="currentColor" opacity="${i % 2 ? 0.04 : 0.1}"/>`).join('');
    svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="intensity over the runtime">${bands}<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
  }
  const items = p.lines.map(l => `<li>${esc(l.replace(/^- /, ''))}</li>`).join('');
  return { after: 'shots', id: 'pace', title: 'Pace and structure', html: `${svg}<ul>${items}</ul>` };
}
