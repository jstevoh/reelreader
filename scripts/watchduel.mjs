/**
 * Blind side-by-side duels: which of these is more amazing, asked of a person
 * and answered with numbers (PLAN R-270).
 *
 *   reelreader duel <contenders> [--bar <reference clips>] [--champion ENTRY]
 *                   [--pairs 16] [--seconds 20] [--mute] [--match] [--picks picks.json] [--out DIR]
 *                   [--judge claude | ollama:MODEL | "COMMAND"] [--taste FOLDER] [--reads]
 *   reelreader duel --score picks.json [more-picks.json ...] [--champion ENTRY] [--out DIR]
 *
 * Why. Every other read here measures a film; none can say it is amazing. The
 * report card says how close a film sits to real shows, and on public footage
 * it followed viewers' marks at rho 0.02 (R-41's pilot): a floor check, not a
 * hill to climb. Marks out of five did not give a hill either. In the first
 * real round (ChromaGlass, 2026-11-28, nineteen clips with a mark) every mark
 * was a 2, a 3 or a 4, so two versions of one look nearly always tie, and
 * a tie cannot say which to keep. A forced choice between two clips has no
 * middle to hide in. Published comparisons agree: adaptive paired comparison
 * told video qualities apart with a larger effect than marks did and, unlike
 * marks, found no difference where there was none (arXiv 1807.02175), and
 * comparing across different contents puts them all on one scale (Zerman and
 * others, 2018).
 *
 * What is asked. Two clips, A and B, the same length and the same loudness
 * (the louder of two is preferred for being louder), with no names. "Which
 * would you stop and watch?" is the pick. Beside it an absolute question, for
 * each clip on its own: did it wow you? A pick is relative, so a page of dull
 * clips still has a winner; the wow is what stops a team climbing a molehill.
 * The answer is on five points, from A by a lot to B by a lot, because a
 * landslide and a near miss are different news to anything that learns from the
 * picks. It is saved as `strength` (1 to 5) beside the `win` it amounts to, so
 * picks made before the scale still score with those made on it.
 *
 * And one tap for what decided it, from a short list, because a loss says a clip is worse
 * and only the reason says what to work on.
 *
 * `--mute` leaves the sound out. A film's music is half of why it moves people, so
 * a contender on one song against a bar film on another is partly a duel of songs;
 * to ask about the picture alone, take it out of both.
 *
 * Entries and clips. What competes is an entry (a look, a version, a film);
 * what is watched is a clip of it. `glow--1.mp4` and `glow--2.mp4` are two
 * clips of the entry `glow`. Several clips of each matter: ten picks on the
 * same two files say those files differ, not that the versions do.
 *
 * The bar. `--bar` is a second set: the things a person already finds
 * amazing. Without it duels only rank contenders against each other. With it
 * the figure to move is the bar win rate: how often a contender is picked over
 * a bar clip. 0.5 is a draw with the best things they know.
 *
 * The sum. A Bradley-Terry model: each entry has a strength s and is picked
 * over another with chance 1/(1+exp(sB-sA)); a "can't choose" is half a win
 * each. A Gaussian prior (`priorSd`) around its own set's level keeps an entry
 * that has only won from running off to infinity, and preconditioned
 * Hamiltonian Monte Carlo around the fit gives draws of every strength, so each
 * figure comes with the range the picks leave open. A strength printed bare
 * after nine picks would be believed.
 *
 * Who counts. Only people's picks make the standing. A model can judge the
 * same pairs from the sheets in `judge/` (its file says `"kind": "model"`),
 * and what is printed is how often it picks what the people picked. General
 * vision-language models pick the experts' choice on video aesthetics about
 * 60% of the time where a coin gives 50 (arXiv 2604.28078), so it earns a job,
 * sorting versions before a person looks, only when the low end of its
 * agreement clears a coin over `trustPairs` pairs of two versions (pairs with
 * the bar do not count toward it, see `agreement`). It never enters the
 * standing whatever it scores: a hill climbed on a model's taste is that
 * model's hill.
 *
 * Checks built into the round. Which side a clip is on is balanced; one pair
 * in `repeatEvery` comes back later with its sides swapped, so the page
 * measures how often a person agrees with themselves, the ceiling for anyone
 * agreeing with them. A repeat is used for that alone, never twice in the fit.
 *
 * The autorater (R-290, watchjudge.mjs). `--judge` has a model answer the
 * round. With no person's picks beside it `--score` prints an autorating: the
 * same sum over the model's picks, headed as such, with how often that judge
 * has matched people, or that nobody has checked. It is a way to sort many
 * versions, still never a line in a person's standing.
 *
 * Losses (R-290). A rate says how far; a loss says where. Every contender's
 * loss is listed with the clip that beat it, the reason tapped, a judge's
 * account when it picked the same winner, and, when the clips were read
 * (`--reads`, or a finished batch), what the two measure differently. Across
 * the round, `gaps` asks which measures the winners have more of.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BATCH_RATE, batchItems, clipKeys, clipReads } from './watchbatch.mjs';
import { loadConfig } from './watchconfig.mjs';
import { asRatings, marksLeads } from './watchfit.mjs';
import { judgeFrom, judgeRound } from './watchjudge.mjs';
import { refName } from './watchrefs.mjs';
import { esc } from './watchreport.mjs';
import { defineWeights } from './watchweights.mjs';
import { tonePre, toneKind, late } from './watchhdr.mjs';

/** The duels' numbers, adjustable through the config's `weights.duel` (docs/weights.md, R-150). */
export const duelWeights = defineWeights('duel', { priorSd: 1.5, keepP: 0.9, trustPairs: 20, repeatEvery: 8 },
  'blind side-by-side duels: the strength prior, when a challenger replaces the champion, when a model judge may screen (watchduel.mjs)');

export const BAR = 'bar';
export const REASONS = ['colour', 'movement', 'light', 'detail', 'shapes', 'surprise', 'music'];
const DRAWS = 4000;

/** A small seeded generator (mulberry32): the same seed makes the same round and the same draws. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sigmoid = x => 1 / (1 + Math.exp(-x));
const log1pexp = x => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));
const pairId = (x, y) => (x < y ? `${x}\n${y}` : `${y}\n${x}`);

/** `glow--2` is a clip of the entry `glow`; a name with no `--<n>` is its own entry. */
export const entryOf = key => key.replace(/--\d+$/, '') || key;

/** Wilson's 95% interval for k of n. */
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}

// ─── The fit ─────────────────────────────────────────────────────────────────

/** The lower Cholesky factor of a symmetric positive definite matrix. */
function cholesky(A) {
  const n = A.length, L = A.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(s) : s / L[j][j];
  }
  return L;
}
function forward(L, b) {
  const y = new Float64Array(b.length);
  for (let i = 0; i < b.length; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
  return y;
}
function backward(L, y) {
  const n = y.length, x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
  return x;
}

/**
 * Bradley-Terry strengths from games `[{ a, b, y }]` (entries; y is 1 when a
 * was picked, 0 when b was, 0.5 for "can't choose"). Returns each entry's
 * strength and a function drawing whole sets of strengths. The posterior is
 * log-concave with the prior, so Newton's steps reach its one top; a step is
 * capped because an early one can overshoot when every game went one way.
 *
 * `groupOf` gives each entry's set. The prior says entries of one set are
 * near each other, not that the sets are: each set has a level of its own,
 * with a wide prior (`LEVEL_SD`, a set can be picked 95 times in 100 over another). With one prior around zero
 * for every entry the contenders were pulled up to the bar and the bar down
 * to them: over 60 made rounds the true bar win rate (about 15%) sat inside
 * the 90% range in 32, always read too kindly; with a level a set, in 51. The figure this whole file is
 * for was the one it flattered.
 *
 * `draws` samples the exact log-concave posterior by seeded preconditioned
 * Hamiltonian Monte Carlo in whitened coordinates `u = L' (x - s)` from the
 * mode's Cholesky factor (PLAN R-274), where the Hessian at the mode is the
 * identity regardless of `priorSd` or game count. Laplace's symmetric Gaussian
 * draws pulled the median high through Jensen's inequality on `sigmoid` and
 * missed the skew when picks went one way; HMC follows the true skew while
 * leaving the MAP `strength` untouched.
 */
const LEVEL_SD = 2;
export function fitStrengths(entries, games, { priorSd = duelWeights().priorSd, groupOf = () => '' } = {}) {
  const at = new Map(entries.map((e, i) => [e, i])), n = entries.length;
  const groups = [...new Set(entries.map(groupOf))], level = Int32Array.from(entries, e => n + groups.indexOf(groupOf(e)));
  const N = n + groups.length, s = new Float64Array(N);
  const tau = Float64Array.from({ length: N }, (_, i) => 1 / (i < n ? priorSd * priorSd : LEVEL_SD * LEVEL_SD));
  const gi = Int32Array.from(games, g => at.get(g.a)), gj = Int32Array.from(games, g => at.get(g.b)), gy = Float64Array.from(games, g => g.y);
  const full = x => Float64Array.from({ length: n }, (_, i) => x[i] + x[level[i]]);
  let L = null;
  for (let it = 0; it < 200; it++) {
    const g = Float64Array.from(s, (x, i) => -tau[i] * x);
    const H = Array.from({ length: N }, (_, i) => { const r = new Float64Array(N); r[i] = tau[i]; return r; });
    for (let m = 0; m < gi.length; m++) {
      const i = gi[m], j = gj[m], y = gy[m], p = sigmoid(s[i] + s[level[i]] - s[j] - s[level[j]]), w = p * (1 - p);
      const plus = [i, level[i]], minus = [j, level[j]];
      for (const u of plus) g[u] += y - p;
      for (const v of minus) g[v] -= y - p;
      for (const u of plus) { for (const t of plus) H[u][t] += w; for (const v of minus) { H[u][v] -= w; H[v][u] -= w; } }
      for (const v of minus) for (const t of minus) H[v][t] += w;
    }
    L = cholesky(H);
    const d = backward(L, forward(L, g));
    const big = Math.max(...d.map(Math.abs), 0), k = big > 1 ? 1 / big : 1;
    for (let i = 0; i < N; i++) s[i] += k * d[i];
    if (big < 1e-9) break;
  }
  const logPostGrad = (x, grad) => {
    let lp = 0;
    for (let i = 0; i < N; i++) { lp -= 0.5 * tau[i] * x[i] * x[i]; grad[i] = -tau[i] * x[i]; }
    for (let m = 0; m < gi.length; m++) {
      const i = gi[m], j = gj[m], li = level[i], lj = level[j], y = gy[m];
      const d = x[i] + x[li] - x[j] - x[lj], r = y - sigmoid(d);
      lp += y * d - log1pexp(d);
      grad[i] += r; grad[li] += r; grad[j] -= r; grad[lj] -= r;
    }
    return lp;
  };
  const draws = (count = DRAWS, seed = 1) => {
    if (count <= 0) return [];
    const r = rng(seed), out = [];
    const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    const u = new Float64Array(N), uNext = new Float64Array(N);
    const p = new Float64Array(N), pNext = new Float64Array(N);
    const x = new Float64Array(N), grad = new Float64Array(N);
    const gu = new Float64Array(N), guNext = new Float64Array(N);
    // H = L L', so x = s + L'^-1 u and grad_u = L^-1 grad_x.
    const toX = z => {
      for (let i = N - 1; i >= 0; i--) {
        let sum = z[i];
        for (let k = i + 1; k < N; k++) sum -= L[k][i] * x[k];
        x[i] = sum / L[i][i];
      }
      for (let i = 0; i < N; i++) x[i] += s[i];
    };
    const toGU = dst => {
      for (let i = 0; i < N; i++) {
        let sum = grad[i];
        for (let k = 0; k < i; k++) sum -= L[i][k] * dst[k];
        dst[i] = sum / L[i][i];
      }
    };
    toX(u);
    let lp = logPostGrad(x, grad);
    toGU(gu);
    // Six leapfrog steps at ~0.26 integrate roughly pi/2 radians in the Gaussian
    // core, giving near-independent draws; jittering the step size independently
    // of the state preserves detailed balance while breaking harmonic periodicity.
    let baseEps = 0.26;
    const burn = 100, steps = 6;
    for (let it = -burn; it < count; it++) {
      const eps = it < 0 ? baseEps : baseEps * (0.8 + 0.4 * r());
      let k0 = 0, k1 = 0;
      for (let i = 0; i < N; i++) { p[i] = normal(); pNext[i] = p[i]; uNext[i] = u[i]; k0 += 0.5 * p[i] * p[i]; }
      guNext.set(gu);
      let lpNext = lp;
      for (let st = 0; st < steps; st++) {
        const h = st === 0 ? 0.5 * eps : eps;
        for (let i = 0; i < N; i++) { pNext[i] += h * guNext[i]; uNext[i] += eps * pNext[i]; }
        toX(uNext);
        lpNext = logPostGrad(x, grad);
        toGU(guNext);
      }
      for (let i = 0; i < N; i++) { pNext[i] += 0.5 * eps * guNext[i]; k1 += 0.5 * pNext[i] * pNext[i]; }
      const dh = lpNext - k1 - (lp - k0);
      const a = Number.isNaN(dh) ? 0 : dh >= 0 ? 1 : Math.exp(dh);
      if (it < 0) baseEps = Math.min(0.3, Math.max(0.03, baseEps * Math.exp(0.08 * (a - 0.85))));
      if (r() < a) { u.set(uNext); gu.set(guNext); lp = lpNext; }
      if (it >= 0) { toX(u); out.push(full(x)); }
    }
    return out;
  };
  const f = full(s);
  return { entries, strength: Object.fromEntries(entries.map((e, i) => [e, f[i]])), index: at, draws };
}

// ─── Which pairs to show ─────────────────────────────────────────────────────

/**
 * Whether two clips are different kinds of view and so should not be compared.
 * A close-up through a macro lens and a projected plate seen whole are not two
 * answers to one question: the first person judged won 87% of the pairs with a
 * macro film for the macro film, whatever it was put against, and said of them
 * "we shouldn't compare macro to non macro, they are too different". Nineteen
 * such pairs in seventy had also been teaching the taste model that one thing
 * (docs/taste.md). `view` is any word (macro, wide); `unsure` is kept from
 * everything, and a clip with no view is not held back, so a round that names
 * none is planned as it always was.
 */
export const viewsApart = (a, b) => !!a && !!b && (a !== b || a === 'unsure');

/** Views from a file `{ "glow--1": "macro", "embers": "wide" }`, by clip or by entry (every clip of it), put on the clips. A name that fits nothing is a slip of the pen, so it is said. */
export function setViews(clips, views) {
  const used = new Set();
  for (const c of clips) for (const k of [c.key, c.entry]) if (views[k] != null) { c.view = String(views[k]).toLowerCase(); used.add(k); break; }
  return { unlabelled: clips.filter(c => !c.view).map(c => c.key), unused: Object.keys(views).filter(k => !used.has(k)) };
}

/**
 * The round's pairs. Picked one at a time: the entries shown least so far,
 * pairs not yet met, contender against bar before contender against contender
 * (the bar win rate is the figure to move), the champion against each
 * challenger when one is named, and, once there are picks, the pairs whose
 * result is least known (a pick between two entries at 0.5 says the most, one
 * at 0.95 almost nothing). Two bar entries never meet while there is a
 * contender: that would spend a person's attention ranking films we did not make.
 * Two clips of different views never meet (viewsApart).
 */
export function planPairs(clips, { pairs = 16, picks = [], champion = '', seed = 1, repeatEvery = duelWeights().repeatEvery } = {}) {
  const r = rng(seed);
  const groups = new Map(clips.map(c => [c.entry, c.group]));
  const entries = [...groups.keys()];
  if (entries.length < 2) throw new Error('duel: at least two entries are needed (two clips of one entry, NAME--1 and NAME--2, are the same entry)');
  const isBar = e => groups.get(e) === BAR;
  const contenders = entries.filter(e => !isBar(e));
  if (champion && !groups.has(champion)) throw new Error(`duel: no entry called ${champion} (have ${entries.join(', ')})`);
  const byKey = new Map(clips.map(c => [c.key, c]));
  const past = picks.filter(p => byKey.has(p.a) && byKey.has(p.b)).map(p => ({ a: byKey.get(p.a).entry, b: byKey.get(p.b).entry, y: p.win === 'a' ? 1 : p.win === 'b' ? 0 : 0.5 }));
  const fit = past.length ? fitStrengths(entries, past, { groupOf: e => groups.get(e) }) : null;
  const seen = new Map(entries.map(e => [e, 0])), met = new Map(), used = new Map(clips.map(c => [c.key, 0]));
  for (const g of past) { seen.set(g.a, seen.get(g.a) + 1); seen.set(g.b, seen.get(g.b) + 1); met.set(pairId(g.a, g.b), (met.get(pairId(g.a, g.b)) ?? 0) + 1); }
  const all = [];
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const [x, y] = [entries[i], entries[j]];
    if (isBar(x) && isBar(y) && contenders.length) continue;
    if (!clips.some(c => c.entry === x && clips.some(d => d.entry === y && !viewsApart(c.view, d.view)))) continue;
    all.push([x, y]);
  }
  if (!all.length) throw new Error('duel: no two entries share a view, so there is nothing to compare');
  const repeats = pairs >= repeatEvery ? Math.floor(pairs / repeatEvery) : 0;
  const out = [];
  // `fits` keeps an entry filmed both ways to the clips its opponent can meet.
  const clipFor = (e, fits) => {
    const own = clips.filter(c => c.entry === e && fits(c)), least = Math.min(...own.map(c => used.get(c.key)));
    const from = own.filter(c => used.get(c.key) === least), c = from[Math.floor(r() * from.length)];
    used.set(c.key, used.get(c.key) + 1);
    return c;
  };
  let flips = 0;
  while (out.length < pairs - repeats) {
    let best = null;
    for (const [x, y] of all) {
      const p = fit ? sigmoid(fit.strength[x] - fit.strength[y]) : 0.5;
      const cost = seen.get(x) + seen.get(y) + 3 * (met.get(pairId(x, y)) ?? 0)
        - 4 * p * (1 - p) * 2 - (isBar(x) !== isBar(y) ? 1 : 0)
        - (champion && (x === champion || y === champion) && !isBar(x) && !isBar(y) ? 2.5 : 0) + r() * 0.5;
      if (!best || cost < best.cost) best = { cost, x, y };
    }
    const { x, y } = best;
    seen.set(x, seen.get(x) + 1); seen.set(y, seen.get(y) + 1);
    met.set(pairId(x, y), (met.get(pairId(x, y)) ?? 0) + 1);
    // Sides: the contender (or the first named) goes left on half the pairs.
    const left = isBar(x) && !isBar(y) ? y : x, right = left === x ? y : x;
    const flip = flips > 0 ? true : flips < 0 ? false : r() < 0.5;
    flips += flip ? -1 : 1;
    const [a, b] = flip ? [right, left] : [left, right];
    const first = clipFor(a, c => clips.some(d => d.entry === b && !viewsApart(c.view, d.view))), second = clipFor(b, d => !viewsApart(first.view, d.view));
    out.push({ a: first.key, b: second.key });
  }
  // Shuffled, so the champion's or the strongest pairs do not all come first.
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  // The repeats: early pairs again at the end, sides swapped, far enough apart to be forgotten.
  for (let k = 0; k < repeats && k < out.length; k++) out.push({ a: out[k].b, b: out[k].a, repeat: true });
  return out.map((p, i) => ({ pair: `P${String(i + 1).padStart(2, '0')}`, ...p }));
}

/**
 * Pairs somebody else chose (`--plan`, as `reelreader taste --next` writes them):
 * kept as pairs, with the sides dealt evenly, the order shuffled and repeats
 * added at the end as in a planned round, since those are what let the round
 * check itself.
 */
export function givenPairs(clips, list, seed = 1, repeatEvery = duelWeights().repeatEvery) {
  const have = new Set(clips.map(c => c.key)), r = rng(seed), lost = list.flatMap(p => [p.a, p.b]).filter(k => !have.has(k));
  if (!list.length) throw new Error('duel: the plan has no pairs');
  if (lost.length) throw new Error(`duel: the plan names clips that are not in the folder: ${[...new Set(lost)].join(', ')}`);
  const view = new Map(clips.map(c => [c.key, c.view])), crossed = list.filter(p => viewsApart(view.get(p.a), view.get(p.b)));
  if (crossed.length) throw new Error(`duel: the plan sets different views against each other: ${crossed.map(p => `${p.a} (${view.get(p.a)}) and ${p.b} (${view.get(p.b)})`).join('; ')}`);
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const flips = mix(list.map((_, i) => i % 2 === 1)), out = mix(list.map((p, i) => (flips[i] ? { a: p.b, b: p.a } : { a: p.a, b: p.b })));
  for (let k = 0, n = Math.floor(list.length / repeatEvery); k < n; k++) out.push({ a: out[k].b, b: out[k].a, repeat: true });
  return out.map((p, i) => ({ pair: `P${String(i + 1).padStart(2, '0')}`, ...p }));
}

// ─── The clips ───────────────────────────────────────────────────────────────

/**
 * The clips of a source: a folder of videos, a list file, or a finished
 * batch (its folder or batch.json), whose reads then come along so the
 * score can say which measures follow the picks.
 */
export function duelClips(source, group) {
  const abs = path.resolve(source);
  const bj = fs.existsSync(abs) && fs.statSync(abs).isDirectory() ? path.join(abs, 'batch.json') : /\.json$/i.test(abs) ? abs : null;
  if (bj && fs.existsSync(bj)) {
    const dir = path.dirname(bj);
    return JSON.parse(fs.readFileSync(bj, 'utf8')).rows.filter(r => !r.error).map(r => {
      const own = r.input && fs.existsSync(r.input) ? r.input : path.join(dir, r.folder ?? r.key, 'rate.mp4');
      return { key: r.key, entry: entryOf(r.key), title: r.title ?? r.key, group, file: own, ...(own === r.input ? { from: r.from, span: r.span } : {}), read: r.read ?? null };
    });
  }
  const items = batchItems(source);
  if (items.some(it => /^https?:/i.test(it.input))) throw new Error('duel: links are not fetched here; run --batch on them first and give its folder');
  const keys = clipKeys(items);
  // clipKeys folds punctuation, so the entry is read from the file's own name.
  return items.map((it, i) => {
    const m = /--(\d+)$/.exec(it.name ?? '');
    const entry = refName(m ? it.name.slice(0, m.index) : it.name) || keys[i];
    return { key: m ? `${entry}--${m[1]}` : keys[i], entry, title: it.name, group, file: it.input };
  });
}

/** A file's length, frame size, frame rate, video bitrate (kb/s) and sound, without ffprobe. */
function probeClip(ff, file) {
  const r = spawnSync(ff, ['-hide_banner', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const s = r.stderr ?? '';
  const m = [...s.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  if (r.status !== 0 || !m) throw new Error(`duel: ${path.basename(file)} could not be read as a video`);
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
  const seconds = +m[1] * 3600 + +m[2] * 60 + +m[3];
  const dur = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : seconds;
  const sz = /Video:.*?, (\d{2,5})x(\d{2,5})/.exec(s);
  const fps = /Video:.*?(\d+(?:\.\d+)?)\s*fps/.exec(s) ?? /Video:.*?(\d+(?:\.\d+)?)\s*tbr/.exec(s);
  // Prefer the video stream's own rate; containers like WebM omit it, so fall back to copied video bytes over length.
  const br = /Video:.*?(\d+)\s*kb\/s/.exec(s);
  const kib = /video:(\d+)KiB/.exec(s);
  const bitrate = br ? +br[1] : kib && dur > 0 ? Math.round(+kib[1] * 1024 * 8 / dur / 1000) : null;
  return { seconds, audio: /Stream #.*Audio:/.test(s), width: sz ? +sz[1] : null, height: sz ? +sz[2] : null, fps: fps ? +fps[1] : null, bitrate };
}

/** A file's length in seconds, by decoding it: a recorder's WebM carries no length. */
const lengthOf = (ff, file) => probeClip(ff, file);

const fmtFps = x => (Number.isInteger(x) ? String(x) : String(+x.toFixed(2)));
const divFor = (from, to) => (from > to * 1.01 && Math.abs(from / Math.round(from / to) - to) < 0.1 ? Math.round(from / to) : 1);

/**
 * Divide the faster clip's rate by a whole number where that lands within 20%
 * of the slower clip's, because dropping frames unevenly (like 60 to 25) leaves
 * a regular jerk of its own (R-393). Otherwise leave it alone and say why.
 */
function matchFps(srcFps, otherFps) {
  if (!(srcFps > 0 && otherFps > 0)) return { fps: null, divisor: 1, matched: false, note: 'frame rate unknown' };
  let best = null;
  for (let k = 2; srcFps / k >= otherFps * 0.8 - 1e-9; k++) {
    const cand = srcFps / k;
    if (cand > 60 + 1e-9) continue;
    const err = Math.abs(cand - otherFps) / otherFps;
    // Prefer the closest match; on a tie (60 against 25: 30 and 20 are both 20% off), keep the higher rate.
    if (err <= 0.2 + 1e-9 && (!best || err < best.err - 1e-9)) best = { fps: +cand.toFixed(3), divisor: k, err };
  }
  if (best) return { fps: best.fps, divisor: best.divisor, matched: true };
  return { fps: Math.min(60, srcFps), divisor: 1, matched: false, note: `left alone: no whole divisor of ${fmtFps(srcFps)} lands within 20% of ${fmtFps(otherFps)}` };
}

/** The box, frame-rate divisor and starting bitrate ceiling for one matched pair. */
function pairMatchSpec(pA, pB) {
  if (!(pA.width > 0 && pA.height > 0 && pB.width > 0 && pB.height > 0)) throw new Error('duel: --match could not read a clip\'s frame size');
  const maxW = Math.max(2, Math.floor(Math.min(1280, pA.width, pB.width) / 2) * 2);
  const maxH = Math.max(2, Math.floor(Math.min(pA.height, pB.height) / 2) * 2);
  let fa, fb, fpsMatched = true, fpsNote = '';
  if (!(pA.fps > 0 && pB.fps > 0)) {
    fa = { fps: null, divisor: 1 }; fb = { fps: null, divisor: 1 };
    fpsMatched = false; fpsNote = 'frame rate unknown';
  } else {
    const capA = Math.min(60, pA.fps), capB = Math.min(60, pB.fps);
    if (capA > capB * 1.01) {
      const m = matchFps(pA.fps, capB);
      fa = { fps: m.fps, divisor: m.divisor }; fb = { fps: capB, divisor: divFor(pB.fps, capB) };
      fpsMatched = m.matched; fpsNote = m.note ?? '';
    } else if (capB > capA * 1.01) {
      const m = matchFps(pB.fps, capA);
      fa = { fps: capA, divisor: divFor(pA.fps, capA) }; fb = { fps: m.fps, divisor: m.divisor };
      fpsMatched = m.matched; fpsNote = m.note ?? '';
    } else {
      fa = { fps: capA, divisor: divFor(pA.fps, capA) }; fb = { fps: capB, divisor: divFor(pB.fps, capB) };
    }
  }
  const knownBr = [pA.bitrate, pB.bitrate].filter(x => x > 0);
  const capBitrate = knownBr.length ? Math.min(6000, ...knownBr) : 6000;
  const load = p => p.width * p.height * (p.fps || 30);
  const floorSide = load(pA) < load(pB) || (load(pA) === load(pB) && (pA.bitrate ?? Infinity) <= (pB.bitrate ?? Infinity)) ? 'a' : 'b';
  return { maxW, maxH, a: fa, b: fb, fpsMatched, fpsNote, capBitrate, floorSide };
}

/**
 * One clip for the page: `seconds` from the middle of what was watched (the
 * middle, not the best moment: a clip chosen by our own idea of best would
 * put that idea into the answer), at most 1280 wide, loudness set to -16 LUFS.
 * Liquid loses its fine detail first when squeezed, so it gets 6 Mbit/s,
 * not the rating page's. With `match`, fit inside the pair's smaller box
 * without scaling up, use its chosen frame rate, and either cap at the
 * starting bitrate (floor clip) or hit the floor clip's cut bitrate in two passes.
 */
function cutClip(ff, c, seconds, out, mute = false, match = null) {
  const len = c._probe ?? lengthOf(ff, c.file);
  const audio = mute ? false : len.audio;
  const from0 = c.from ?? 0, span = Math.min(c.span ?? len.seconds, len.seconds - from0);
  const take = Math.min(seconds, span), from = from0 + (span - take) / 2;
  const enc = spawnSync(ff, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '';
  const hasX264 = /^\s*V\S*\s+libx264\s/m.test(enc);
  const vf = late(tonePre(toneKind(ff, c.file)) + (match
    ? `${match.fps ? `fps=${match.fps}` : "fps='min(60,source_fps)'"},scale='min(${match.maxW},iw)':'min(${match.maxH},ih)':force_original_aspect_ratio=decrease,scale='trunc(iw/2)*2':'trunc(ih/2)*2',setsar=1`
    : "fps='min(60,source_fps)',scale='trunc(min(1280,iw)/2)*2':-2,setsar=1"));
  const base = ['-hide_banner', '-loglevel', 'error', '-y', '-i', c.file, '-ss', from.toFixed(3), '-t', take.toFixed(3), '-map', '0:v:0'];
  const sound = audio ? ['-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '48000', '-c:a', 'aac', '-b:a', '160k'] : [];
  const runCut = (args, label) => {
    const r = spawnSync(ff, args, { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`duel: ${path.basename(c.file)} could not be ${label}: ${(r.stderr || '').trim().split('\n').pop()}`);
  };
  // Two-pass holds a target bitrate closely for both libx264 and mpeg4; mpeg4 -q:v ignores -maxrate.
  const target = match?.targetBitrate > 0 ? Math.max(1, Math.round(match.targetBitrate))
    : match && !hasX264 && match.capBitrate < 6000 ? Math.max(1, Math.round(match.capBitrate)) : 0;
  if (target) {
    const passDir = fs.mkdtempSync(path.join(os.tmpdir(), 'duel-pass-')), passLog = path.join(passDir, 'p');
    const codec = hasX264 ? ['-c:v', 'libx264', '-preset', 'veryfast'] : ['-c:v', 'mpeg4'];
    const nullOut = process.platform === 'win32' ? 'NUL' : '/dev/null';
    try {
      runCut([...base, '-an', '-vf', vf, ...codec, '-b:v', `${target}k`, '-pass', '1', '-passlogfile', passLog, '-pix_fmt', 'yuv420p', '-f', 'null', nullOut], 'cut');
      runCut([...base, ...(audio ? ['-map', '0:a:0'] : []), '-vf', vf, ...codec, '-b:v', `${target}k`, '-pass', '2', '-passlogfile', passLog, '-pix_fmt', 'yuv420p', ...sound, '-map_metadata', '-1', '-movflags', '+faststart', out], 'cut');
    } finally { fs.rmSync(passDir, { recursive: true, force: true }); }
  } else {
    const cap = match ? Math.max(1, Math.round(match.capBitrate)) : 6000;
    const maxArg = match ? `${cap}k` : '6M', bufArg = match ? `${cap * 2}k` : '12M';
    const video = hasX264 ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-maxrate', maxArg, '-bufsize', bufArg, '-pix_fmt', 'yuv420p'] : ['-c:v', 'mpeg4', '-q:v', '4', '-pix_fmt', 'yuv420p'];
    // -ss after -i: a recorder's WebM has no cues, so a seek before it lands anywhere.
    runCut([...base, ...(audio ? ['-map', '0:a:0'] : []), '-vf', vf, ...video, ...sound, '-map_metadata', '-1', '-movflags', '+faststart', out], 'cut');
  }
  return { from: +from.toFixed(2), seconds: +take.toFixed(2), audio };
}

/** Cut every pair matched to its own smaller side, reusing cuts with the same target and renaming them blind. */
function cutMatchedPairs(ff, shown, plan, seconds, out, mute, seed) {
  const byKey = new Map(shown.map(c => [c.key, c])), vdir = path.join(out, 'v');
  for (const c of shown) c._probe = probeClip(ff, c.file);
  const cache = new Map(), cuts = [], pairMeta = new Map();
  const makeCut = (c, spec) => {
    const id = `${c.key}|${spec.maxW}x${spec.maxH}|${spec.fps ?? 'cap'}|${spec.targetBitrate ? `br=${spec.targetBitrate}` : `cap=${spec.capBitrate}`}`;
    if (cache.has(id)) return cache.get(id);
    const temp = path.join(vdir, `.tmp-${cuts.length}.mp4`);
    const cut = cutClip(ff, c, seconds, temp, mute, spec);
    const entry = { clip: c, temp, cut, probe: probeClip(ff, temp) };
    cuts.push(entry); cache.set(id, entry);
    return entry;
  };
  const swapMatch = m => ({
    size: { max: m.size.max, a: m.size.b, b: m.size.a, matched: m.size.matched },
    fps: { a: m.fps.b, b: m.fps.a, matched: m.fps.matched, ...(m.fps.note ? { note: m.fps.note } : {}) },
    bitrate: { unit: m.bitrate.unit, target: m.bitrate.target, a: m.bitrate.b, b: m.bitrate.a, matched: m.bitrate.matched, ...(m.bitrate.note ? { note: m.bitrate.note } : {}) },
  });
  try {
    for (const p of plan) {
      if (p.repeat) continue;
      const cA = byKey.get(p.a), cB = byKey.get(p.b), pA = cA._probe, pB = cB._probe;
      const spec = pairMatchSpec(pA, pB), fSide = spec.floorSide, oSide = fSide === 'a' ? 'b' : 'a';
      const cF = fSide === 'a' ? cA : cB, cO = oSide === 'a' ? cA : cB;
      const cutF = makeCut(cF, { maxW: spec.maxW, maxH: spec.maxH, fps: spec[fSide].fps, capBitrate: spec.capBitrate });
      const targetBr = cutF.probe.bitrate > 0 ? Math.round(cutF.probe.bitrate) : Math.round(spec.capBitrate);
      const cutO = makeCut(cO, { maxW: spec.maxW, maxH: spec.maxH, fps: spec[oSide].fps, targetBitrate: targetBr });
      const cutA = fSide === 'a' ? cutF : cutO, cutB = fSide === 'b' ? cutF : cutO;
      const brA = cutA.probe.bitrate, brB = cutB.probe.bitrate;
      const brMatched = brA > 0 && brB > 0 && Math.abs(brA - brB) / Math.min(brA, brB) <= 0.15;
      const brNote = brMatched ? '' : brA > 0 && brB > 0 ? `left ${brA} kb/s against ${brB} kb/s (more than 15% apart)` : 'bitrate could not be read';
      const sizeMatched = cutA.probe.width <= pB.width && cutA.probe.height <= pB.height && cutB.probe.width <= pA.width && cutB.probe.height <= pA.height;
      const match = {
        size: { max: [spec.maxW, spec.maxH], a: { from: `${pA.width}x${pA.height}`, to: `${cutA.probe.width}x${cutA.probe.height}` }, b: { from: `${pB.width}x${pB.height}`, to: `${cutB.probe.width}x${cutB.probe.height}` }, matched: sizeMatched },
        fps: { a: { from: pA.fps, to: cutA.probe.fps, divisor: spec.a.divisor }, b: { from: pB.fps, to: cutB.probe.fps, divisor: spec.b.divisor }, matched: spec.fpsMatched, ...(spec.fpsNote ? { note: spec.fpsNote } : {}) },
        bitrate: { unit: 'kb/s', target: targetBr, a: { from: pA.bitrate, to: brA }, b: { from: pB.bitrate, to: brB }, matched: brMatched, ...(brNote ? { note: brNote } : {}) },
      };
      pairMeta.set(p.pair, { cutA, cutB, match });
    }
    for (const p of plan) {
      if (!p.repeat) continue;
      const orig = plan.find(q => !q.repeat && q.a === p.b && q.b === p.a);
      if (orig && pairMeta.has(orig.pair)) {
        const m = pairMeta.get(orig.pair);
        pairMeta.set(p.pair, { cutA: m.cutB, cutB: m.cutA, match: swapMatch(m.match) });
      }
    }
    // Shuffle before numbering so neither clip names nor cut order show in v/.
    const r = rng(seed + 7), order = [...cuts];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    order.forEach((e, i) => {
      e.video = `v/${String(i + 1).padStart(2, '0')}.mp4`;
      fs.renameSync(e.temp, path.join(out, e.video));
    });
  } finally {
    for (const e of cuts) if (!e.video && fs.existsSync(e.temp)) fs.rmSync(e.temp, { force: true });
    for (const c of shown) delete c._probe;
  }
  const perClip = new Map(shown.map(c => [c.key, new Set()]));
  for (const e of cuts) perClip.get(e.clip.key).add(e.video);
  for (const c of shown) {
    const first = cuts.find(e => e.clip.key === c.key);
    c.video = first.video; c.cut = first.cut;
  }
  return plan.map(p => {
    const m = pairMeta.get(p.pair);
    if (!m) return p;
    const split = perClip.get(p.a).size > 1 || perClip.get(p.b).size > 1;
    return { ...p, ...(split ? { videos: { a: m.cutA.video, b: m.cutB.video } } : {}), match: m.match };
  });
}

/** What a model judge sees of a clip: twelve frames across it, and eight an eighth of a second apart from its middle, for how it moves. */
function judgeSheets(ff, clip, seconds, sheet, burst) {
  const run = (args, out) => spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-frames:v', '1', out]).status === 0;
  return run(['-i', clip, '-vf', `fps=${(12 / seconds).toFixed(4)},scale=384:-2,tile=4x3`], sheet)
    && run(['-ss', String(Math.max(0, seconds / 2 - 0.5)), '-i', clip, '-vf', 'fps=8,scale=384:-2,tile=4x2'], burst);
}

const JUDGE_MD = `# Judging these pairs

You are a judge in a blind side-by-side. For each pair in this folder open \`P01-A.png\` and
\`P01-B.png\` (twelve frames across the clip, left to right, top to bottom) and the two
\`-motion.png\` (eight frames an eighth of a second apart). Do not open \`duels.json\` or
\`duels.html\` in the folder above: they name the clips.

Ask one thing: **which would a person stop and watch?** Not which is more correct, tidier or
more realistic. Then, for each on its own: would it wow them? Say yes rarely.

Write \`picks.json\` here:

\`\`\`json
{ "reelreader": "duels", "judge": "model", "kind": "model",
  "picks": [ { "pair": "P01", "win": "a", "wow": [], "why": ["movement"] } ] }
\`\`\`

\`win\` is "a", "b" or "tie" (rarely). \`why\` is one or two of: ${REASONS.join(', ')}. Then
\`reelreader duel --score <the person's picks.json> judge/picks.json\` prints how often you
picked what they did. Your picks never enter the standing.
`;

/** Make the round: clips cut and renamed blind, duels.html, duels.json and the model judge's sheets. */
export function makeDuels({ source, bar = '', out, ff, pairs = 16, seconds = 20, picks = [], champion = '', seed = 1, title = '', sheets = true, mute = false, match = false, plan: given = null, views = null }) {
  const clips = [...duelClips(source, 'contender'), ...(bar ? duelClips(bar, BAR) : [])];
  const twice = clips.map(c => c.key).filter((k, i, all) => all.indexOf(k) !== i);
  if (twice.length) throw new Error(`duel: two clips are called ${[...new Set(twice)].join(', ')}; rename one`);
  const mixed = clips.find(c => clips.some(d => d.entry === c.entry && d.group !== c.group));
  if (mixed) throw new Error(`duel: ${mixed.entry} is both a contender and in the bar; rename one`);
  const seenViews = views ? setViews(clips, views) : null;
  const plan = given ? givenPairs(clips, given, seed) : planPairs(clips, { pairs, picks, champion, seed });
  const shown = clips.filter(c => plan.some(p => p.a === c.key || p.b === c.key));
  fs.mkdirSync(path.join(out, 'v'), { recursive: true });
  let outPairs = plan;
  if (match) {
    outPairs = cutMatchedPairs(ff, shown, plan, seconds, out, mute, seed);
  } else {
    // Numbers in a shuffled order: a file name is the first thing a browser shows.
    const r = rng(seed + 7), order = [...shown];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    order.forEach((c, i) => {
      c.video = `v/${String(i + 1).padStart(2, '0')}.mp4`;
      c.cut = cutClip(ff, c, seconds, path.join(out, c.video), mute);
    });
  }
  const uneven = shown.filter(c => Math.abs(c.cut.seconds - seconds) > 0.5);
  const round = {
    reelreader: 'duels', title: title || path.basename(path.resolve(source)), seconds, seed, ...(mute ? { mute } : {}), ...(match ? { match: true } : {}), ...(champion ? { champion } : {}),
    clips: Object.fromEntries(shown.map(c => [c.key, { entry: c.entry, group: c.group, ...(c.view ? { view: c.view } : {}), title: c.title, video: c.video, from: c.cut.from, seconds: c.cut.seconds, ...(c.read ? { read: c.read } : {}) }])),
    pairs: outPairs,
  };
  fs.writeFileSync(path.join(out, 'duels.json'), JSON.stringify(round, null, 1) + '\n');
  fs.writeFileSync(path.join(out, 'duels.html'), duelPage(round));
  if (sheets) {
    const dir = path.join(out, 'judge');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'JUDGE.md'), JUDGE_MD);
    for (const p of outPairs.filter(x => !x.repeat)) for (const side of ['a', 'b']) {
      const c = round.clips[p[side]], name = `${p.pair}-${side.toUpperCase()}`;
      judgeSheets(ff, path.join(out, p.videos?.[side] ?? c.video), c.seconds, path.join(dir, `${name}.png`), path.join(dir, `${name}-motion.png`));
    }
  }
  return { round, out, uneven: uneven.map(c => c.key), views: seenViews };
}

/**
 * Read each cut clip, so the score can say what a winner measures that a loser
 * does not. The cut, not the source: the pick was about those twenty seconds.
 */
export async function readRound(dir, watchVideo, { quiet = false } = {}) {
  const file = path.join(dir, 'duels.json'), round = JSON.parse(fs.readFileSync(file, 'utf8'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'duel-read-')), todo = Object.entries(round.clips).filter(([, c]) => !c.read);
  try {
    for (const [i, [, c]] of todo.entries()) {
      if (!quiet) console.log(`reading ${i + 1} of ${todo.length}`);
      try { c.read = clipReads(await watchVideo(path.join(dir, c.video), { out: path.join(tmp, String(i)), rate: BATCH_RATE, metricsOnly: true, report: false, quiet: true })); }
      catch (e) { console.error(`duel: ${c.video} could not be read: ${e.message}`); }
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  fs.writeFileSync(file, JSON.stringify(round, null, 1) + '\n');
  return round;
}

// ─── The score ───────────────────────────────────────────────────────────────

/** One or more picks files as one list, each pick with its judge, its kind and its clips' names filled in from its pair. */
export function gatherPicks(files) {
  const clips = {}, pairsBy = {}, picks = [];
  let champion = '';
  for (const f of files) {
    if (f?.reelreader !== 'duels' || !Array.isArray(f.picks)) throw new Error('duel: not a picks file (the page\'s "Save picks.json" makes one)');
    Object.assign(clips, f.clips ?? {});
    for (const p of f.pairs ?? []) pairsBy[p.pair] ??= p;
    champion ||= f.champion ?? '';
  }
  files.forEach((f, i) => {
    for (const p of f.picks) {
      if (!['a', 'b', 'tie'].includes(p.win)) continue;
      const own = (f.pairs ?? []).find(x => x.pair === p.pair) ?? pairsBy[p.pair];
      const a = p.a ?? own?.a, b = p.b ?? own?.b;
      if (!clips[a] || !clips[b]) throw new Error(`duel: pick ${p.pair ?? ''} names a clip no given file describes; give the round's own picks.json or duels.json first`);
      picks.push({ ...p, a, b, repeat: p.repeat ?? own?.repeat ?? false, judge: p.judge ?? f.judge ?? `judge ${i + 1}`, kind: p.kind ?? f.kind ?? 'person' });
    }
  });
  return { clips, picks, champion };
}

const winner = p => (p.win === 'tie' ? null : p[p.win]);
const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
const range = xs => { const s = [...xs].sort((x, y) => x - y); return { mid: q(s, 0.5), low: q(s, 0.05), high: q(s, 0.95) }; };

/**
 * Clips a person has judged, for `--taste`: `[{ entry, file, seconds, liking }]`.
 * A round's folder with their picks.json in it gives each clip the strength
 * its picks leave it (one win over a strong clip says more than one over a
 * weak one); a folder of clips with a ratings.json gives the marks. Two
 * folders are not on one scale, so each is put in ranks from 0 to 1.
 */
export function ratedClips(folder, ff) {
  const dir = path.resolve(folder), at = f => path.join(dir, f), read = f => JSON.parse(fs.readFileSync(at(f), 'utf8'));
  let clips;
  if (fs.existsSync(at('duels.json'))) {
    if (!fs.existsSync(at('picks.json'))) throw new Error(`duel: --taste ${folder}: save the person's picks.json in that round's folder first`);
    const g = gatherPicks([read('picks.json'), { reelreader: 'duels', clips: read('duels.json').clips, picks: [] }]), picks = g.picks.filter(p => p.kind !== 'model' && !p.repeat);
    const keys = [...new Set(picks.flatMap(p => [p.a, p.b]))];
    if (!keys.length) throw new Error(`duel: --taste ${folder}: no picks by a person in its picks.json`);
    const fit = fitStrengths(keys, picks.map(p => ({ a: p.a, b: p.b, y: p.win === 'a' ? 1 : p.win === 'b' ? 0 : 0.5 })), { groupOf: k => g.clips[k].group });
    clips = keys.map(k => ({ entry: g.clips[k].entry, file: at(g.clips[k].video), seconds: g.clips[k].seconds, liking: fit.strength[k] }));
  } else if (fs.existsSync(at('ratings.json'))) {
    const marks = asRatings(read('ratings.json'));
    clips = duelClips(dir, '').filter(c => Number.isFinite(marks[c.key]?.overall)).map(c => ({ entry: c.entry, file: c.file, seconds: lengthOf(ff, c.file).seconds, liking: marks[c.key].overall }));
    if (!clips.length) throw new Error(`duel: --taste ${folder}: its ratings.json marks none of its clips`);
  } else throw new Error(`duel: --taste ${folder}: neither a round with picks.json nor clips with ratings.json`);
  const all = clips.map(c => c.liking);
  return clips.map(c => ({ ...c, liking: (all.filter(x => x < c.liking).length + all.filter(x => x === c.liking).length / 2) / all.length }));
}

/**
 * How often a model picked what people picked, over the pairs both were given.
 *
 * Counted apart: pairs inside one set (two versions), and pairs of a version
 * against the bar. On the first real round a taught judge matched 11 of 15
 * pairs, which read as a judge with the person's taste, until the pairs were
 * looked at: it had taken the bar's clip in all 16 bar pairs, and missed all
 * four the person gave to a version. "Always the bar" is right as often as the
 * bar wins and knows nothing about versions, which is the job a judge is
 * trusted with. So only the pairs inside a set can earn it that job, and the
 * rule's own score is printed beside the judge's.
 */
function agreement(people, theirs, clips) {
  const w = duelWeights(), byPair = new Map();
  for (const p of people) if (winner(p) && !p.repeat) { const id = pairId(p.a, p.b); byPair.set(id, [...(byPair.get(id) ?? []), p]); }
  let of = 0, same = 0;
  const inside = { of: 0, same: 0 }, bar = { of: 0, same: 0, rule: 0, given: 0, asked: 0 };
  for (const p of theirs) {
    if (p.repeat || !winner(p)) continue;
    const across = clips[p.a].group !== clips[p.b].group, tookBar = clips[winner(p)].group === BAR;
    if (across) { bar.asked++; if (tookBar) bar.given++; }
    const ps = byPair.get(pairId(p.a, p.b)) ?? [], votes = ps.filter(x => winner(x) === winner(p)).length;
    if (!ps.length || votes * 2 === ps.length) continue; // people split evenly: no answer to match
    const right = votes * 2 > ps.length, set = across ? bar : inside;
    of++; set.of++; if (right) { same++; set.same++; }
    if (across && right === tookBar) bar.rule++;
  }
  const [low, high] = wilson(same, of);
  [inside.low, inside.high] = wilson(inside.same, inside.of);
  return { of, same, low, high, inside, bar, screens: inside.of >= w.trustPairs && inside.low > 0.5 };
}

/** What an agreement is worth, in words: where it was earned, and what a rule that knows nothing would have scored. */
function trustWords(t) {
  const { inside: i, bar: b } = t, parts = [];
  if (b.of) parts.push(`Against the bar it matched on ${b.same} of ${b.of}, where always taking the bar's clip matches on ${b.rule}${b.asked >= 5 && (b.given === b.asked || !b.given) ? `; it took ${b.given ? 'the bar\'s' : 'your'} clip every time, so those pairs say nothing of its taste` : ''}`);
  parts.push(i.of ? `Between two of one set it matched on ${i.same} of ${i.of}` : 'It has not been checked on two of one set');
  return `${t.screens ? 'better than a coin at telling versions apart, so use it to sort versions, and people to choose' : 'not yet shown to tell versions apart, so do not act on it'}. ${parts.join('. ')}`;
}

/**
 * Which measures the winners have more (or less) of than the clips they beat.
 * For each: over the pairs, how many times the winner's figure was the higher,
 * as a share from -1 (always lower) to 1, and how often shuffling the clips'
 * figures among them gives a share as far from zero. Shuffled, not a coin per
 * pair: one clip sits in several pairs, so ten pairs are not ten facts, and a
 * sign test over them called a chance difference real too often.
 */
export function pairGaps(clips, picks, { draws = 2000, min = 6 } = {}) {
  const games = picks.filter(p => winner(p) && clips[p.a].read && clips[p.b].read).map(p => [winner(p), p.win === 'a' ? p.b : p.a]);
  if (games.length < min) return null;
  const keys = [...new Set(games.flat())], out = [], r = rng(271);
  for (const m of new Set(keys.flatMap(k => Object.keys(clips[k].read)))) {
    const v = new Map(keys.map(k => [k, clips[k].read[m]]).filter(([, x]) => typeof x === 'number' && Number.isFinite(x)));
    const g = games.filter(([x, y]) => v.has(x) && v.has(y));
    if (g.length < min || new Set(v.values()).size < 4) continue;
    const share = at => g.reduce((s, [x, y]) => s + Math.sign(at.get(x) - at.get(y)), 0) / g.length;
    const real = share(v), names = [...v.keys()], vals = [...v.values()];
    let far = 0;
    for (let d = 0; d < draws; d++) {
      for (let i = vals.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [vals[i], vals[j]] = [vals[j], vals[i]]; }
      if (Math.abs(share(new Map(names.map((k, i) => [k, vals[i]])))) >= Math.abs(real) - 1e-12) far++;
    }
    const mean = i => g.reduce((s, x) => s + v.get(x[i]), 0) / g.length;
    out.push({ measure: m, share: real, n: g.length, p: (far + 1) / (draws + 1), winners: mean(0), losers: mean(1) });
  }
  out.sort((x, y) => x.p - y.p || Math.abs(y.share) - Math.abs(x.share));
  return { measures: out, tried: out.length, expected: Math.round(out.length * 0.5) / 10 };
}

/** Each contender's losses, with what is known of why. `heard` are the model picks an account may come from. */
function lossList(clips, picks, heard) {
  const spread = {};
  for (const c of Object.values(clips)) for (const [k, x] of Object.entries(c.read ?? {})) if (typeof x === 'number' && Number.isFinite(x)) (spread[k] ??= []).push(x);
  const sd = k => { const v = spread[k], m = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length); };
  const sds = Object.fromEntries(Object.keys(spread).filter(k => spread[k].length >= 4).map(k => [k, sd(k)]).filter(([, x]) => x > 1e-9));
  return picks.filter(winner).map(p => ({ p, to: winner(p), lost: p.win === 'a' ? p.b : p.a })).filter(({ lost }) => clips[lost].group !== BAR).map(({ p, to, lost }) => {
    const said = p.weakest || p.has ? p : heard.find(h => pairId(h.a, h.b) === pairId(p.a, p.b) && winner(h) === to && (h.weakest || h.has));
    const differs = Object.keys(sds).map(k => ({ measure: k, lost: clips[lost].read?.[k], to: clips[to].read?.[k] })).filter(d => Number.isFinite(d.lost) && Number.isFinite(d.to)).map(d => ({ ...d, sds: (d.to - d.lost) / sds[d.measure] })).filter(d => Math.abs(d.sds) >= 1).sort((x, y) => Math.abs(y.sds) - Math.abs(x.sds)).slice(0, 3);
    return { pair: p.pair ?? '', entry: clips[lost].entry, lost, to, toBar: clips[to].group === BAR, why: p.why ?? [], ...(said ? { account: { judge: said.judge, ...(said.has ? { has: said.has } : {}), ...(said.weakest ? { weakest: said.weakest } : {}), ...(said.at != null ? { at: said.at } : {}) } } : {}), differs };
  });
}

/**
 * The standing. `picks` and `clips` as gatherPicks returns them. Everything
 * the score says is in the returned object; standingLines puts it in words.
 */
export function scoreDuels({ clips, picks, champion = '' }, { seed = 1, by = '' } = {}) {
  const w = duelWeights();
  // `by` names a model judge to rate by, in a standing of its own (the autorating).
  const persons = picks.filter(p => p.kind !== 'model'), people = by ? picks.filter(p => p.kind === 'model' && p.judge === by) : persons;
  const first = people.filter(p => !p.repeat);
  if (!first.length) throw new Error(by ? `duel: no picks by the model judge ${by}` : 'duel: no picks by a person');
  const E = k => clips[k].entry, G = new Map(Object.values(clips).map(c => [c.entry, c.group]));
  const entries = [...new Set(first.flatMap(p => [E(p.a), E(p.b)]))].sort();
  const isBar = e => G.get(e) === BAR;
  const games = first.map(p => ({ a: E(p.a), b: E(p.b), y: p.win === 'a' ? 1 : p.win === 'b' ? 0 : 0.5 }));
  const fit = fitStrengths(entries, games, { groupOf: e => G.get(e) }), draws = fit.draws(DRAWS, seed);
  const at = e => fit.index.get(e), bars = entries.filter(isBar), ours = entries.filter(e => !isBar(e));
  const barRate = (d, e) => bars.reduce((s, b) => s + sigmoid(d[at(e)] - d[at(b)]), 0) / bars.length;
  const field = ours.length ? ours : entries;
  const topCount = new Map(field.map(e => [e, 0]));
  for (const d of draws) { let t = field[0]; for (const e of field) if (d[at(e)] > d[at(t)]) t = e; topCount.set(t, topCount.get(t) + 1); }
  // A wow is about one clip on its own, so a repeat showing would count it twice.
  const showings = e => first.flatMap(p => ['a', 'b'].filter(s => E(p[s]) === e).map(s => (p.wow ?? []).includes(s)));
  const rows = entries.map(e => {
    const mine = games.filter(g => g.a === e || g.b === e);
    const wows = showings(e);
    return {
      entry: e, group: G.get(e), strength: fit.strength[e], shown: mine.length,
      won: mine.reduce((s, g) => s + (g.a === e ? g.y : 1 - g.y), 0),
      wow: wows.filter(Boolean).length, wowOf: wows.length,
      ...(bars.length && !isBar(e) ? { barRate: range(draws.map(d => barRate(d, e))) } : {}),
      ...(isBar(e) && ours.length ? {} : { top: topCount.get(e) / draws.length }),
    };
  }).sort((x, y) => y.strength - x.strength);

  const vsBar = first.filter(p => isBar(E(p.a)) !== isBar(E(p.b)));
  const barWins = vsBar.reduce((s, p) => s + (p.win === 'tie' ? 0.5 : isBar(E(winner(p))) ? 0 : 1), 0);
  const bar = bars.length && ours.length ? {
    entries: bars.length, picks: vsBar.length, won: barWins,
    rate: range(draws.map(d => ours.reduce((s, e) => s + barRate(d, e), 0) / ours.length)),
    ...(() => { const c = rows.filter(r => r.group !== BAR), n = c.reduce((s, r) => s + r.wowOf, 0), k = c.reduce((s, r) => s + r.wow, 0); return { wow: k, wowOf: n }; })(),
  } : null;

  // Why the other side won, over the picks a contender lost to the bar, and over
  // the ones it won: what to work on, and what to leave alone.
  const tally = ps => { const t = {}; for (const p of ps) for (const y of p.why ?? []) t[y] = (t[y] ?? 0) + 1; return Object.entries(t).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([reason, n]) => ({ reason, n })); };
  const decided = vsBar.filter(p => p.win !== 'tie');
  const lostTo = decided.filter(p => isBar(E(winner(p)))), wonOver = decided.filter(p => !isBar(E(winner(p))));
  const why = bars.length ? { lost: tally(lostTo), lostOf: lostTo.length, won: tally(wonOver), wonOf: wonOver.length } : { won: tally(first.filter(p => p.win !== 'tie')), wonOf: first.filter(p => p.win !== 'tie').length };

  let climb = null;
  if (champion) {
    if (!entries.includes(champion)) throw new Error(`duel: the champion ${champion} has no picks`);
    climb = { champion, keepP: w.keepP, challengers: ours.filter(e => e !== champion).map(e => {
      const p = draws.filter(d => d[at(e)] > d[at(champion)]).length / draws.length;
      const direct = games.filter(g => (g.a === e && g.b === champion) || (g.b === e && g.a === champion)).length;
      return { entry: e, p, direct, verdict: p >= w.keepP ? 'replaces' : p <= 1 - w.keepP ? 'drop' : 'open' };
    }).sort((x, y) => y.p - x.p) };
  }

  // The round's own checks.
  const named = (p, set) => { const id = pairId(p.a, p.b), o = set.find(x => pairId(x.a, x.b) === id && x.judge === p.judge); return o ?? null; };
  const reps = people.filter(p => p.repeat).map(p => [p, named(p, first)]).filter(([, o]) => o), both = reps.filter(([p, o]) => winner(p) && winner(o));
  const notes = first.filter(p => typeof p.note === 'string' && p.note.trim()).map(p => ({ pair: p.pair ?? '', won: winner(p), lost: winner(p) ? (p.win === 'a' ? p.b : p.a) : null, a: p.a, b: p.b, note: p.note.trim().replace(/\s+/g, ' ').slice(0, 200) }));
  // A repeat has its sides swapped, so its strength reads backwards: 5 the second time agrees with 1 the first.
  const steps = reps.filter(([p, o]) => p.strength && o.strength).map(([p, o]) => Math.abs((p.a === o.a ? p.strength : 6 - p.strength) - o.strength));
  const self = { of: both.length, same: both.filter(([p, o]) => winner(p) === winner(o)).length, asked: reps.length, level: reps.filter(([p, o]) => !winner(p) && !winner(o)).length, half: reps.filter(([p, o]) => !winner(p) !== !winner(o)).length, steps: steps.length ? steps.reduce((x, y) => x + y, 0) / steps.length : null };
  // How strongly, told apart from how often: a strong pick is still one win.
  const graded = first.filter(p => p.strength), strength = graded.length ? { of: graded.length, strong: graded.filter(p => p.strength === 1 || p.strength === 5).length, slight: graded.filter(p => p.strength === 2 || p.strength === 4).length, none: graded.filter(p => p.strength === 3).length } : null;
  const sided = first.filter(p => p.win !== 'tie');
  const firstSide = { of: sided.length, a: sided.filter(p => p.win === 'a').length };
  firstSide.range = wilson(firstSide.a, firstSide.of);
  const judges = [...new Set(people.map(p => p.judge))];
  const byPair = new Map();
  for (const p of sided) { const id = pairId(p.a, p.b); byPair.set(id, [...(byPair.get(id) ?? []), p]); }
  let shared = 0, agreed = 0;
  for (const ps of byPair.values()) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (ps[i].judge !== ps[j].judge) { shared++; if (winner(ps[i]) === winner(ps[j])) agreed++; }

  const models = [...new Set(picks.filter(p => p.kind === 'model').map(p => p.judge))].map(judge => {
    return { judge, ...agreement(persons, picks.filter(p => p.kind === 'model' && p.judge === judge), clips) };
  });

  // Which measures follow the strengths, within the contenders and within the bar apart
  // (the refit's own leads, watchfit.mjs), an entry's measures being its clips' mean.
  const items = rows.map(r => {
    const reads = Object.values(clips).filter(c => c.entry === r.entry && c.read).map(c => c.read), m = {};
    for (const k of new Set(reads.flatMap(x => Object.keys(x)))) {
      const v = reads.map(x => x[k]).filter(x => typeof x === 'number' && Number.isFinite(x));
      if (v.length) m[k] = v.reduce((s, x) => s + x, 0) / v.length;
    }
    return { key: r.entry, overall: r.strength, group: r.group, m };
  }).filter(x => Object.keys(x.m).length);
  const leads = items.length >= 5 ? marksLeads(items) : null;
  const losses = lossList(clips, first, picks.filter(p => p.kind === 'model')), gaps = pairGaps(clips, first);
  const asked = by ? first.filter(p => p.asks) : [], sideAsks = asked.flatMap(p => p.asks).filter(x => x !== 'tie');
  const auto = by ? { judge: by, trust: agreement(persons, first, clips), flipped: asked.filter(p => p.flipped).length, asked: asked.length, firstPicked: sideAsks.filter(x => x === 'first').length, asks: sideAsks.length } : null;
  return { ...(auto ? { auto } : {}), picks: first.length, judges: judges.length, rows, bar, why, climb, self, strength, notes, firstSide, between: { of: shared, same: agreed }, models, leads, losses, gaps };
}

const pct = x => `${Math.round(x * 100)}%`;
const fig = x => (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
const half = x => (Number.isInteger(x) ? String(x) : x.toFixed(1));

/** The standing in words, as Markdown lines. */
export function standingLines(s) {
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, out = [];
  if (s.auto) {
    const { judge, trust: t } = s.auto;
    out.push(`**This is an autorating**: the picks are the model judge "${judge}"'s, not a person's. ${t.of ? `It has picked what people picked on ${t.same} of ${plural(t.of, 'pair')} (95% range ${pct(t.low)} to ${pct(t.high)}): ${trustWords(t)}.` : 'Nobody has judged the same pairs, so how far to trust it is not known. Have a person answer the page and score both files.'}${/shown your taste$/.test(judge) ? '' : ' It was not shown what anyone likes (`--taste`), so expect it to know nothing of your taste.'} The ranges below say how far its own picks settle things, not how often it is wrong.`, '');
  }
  if (s.bar) {
    const b = s.bar;
    out.push(`**Bar win rate ${pct(b.rate.mid)}** (90% range ${pct(b.rate.low)} to ${pct(b.rate.high)}): how often a contender is picked over a bar clip. Picked ${half(b.won)} of ${b.picks} times. 50% is a draw with the bar.`,
      `**Wow rate ${b.wowOf ? pct(b.wow / b.wowOf) : '–'}**: contenders wowed on ${b.wow} of ${plural(b.wowOf, 'showing')}.`, '');
  }
  out.push(s.auto ? `${plural(s.picks, 'pair')} judged.` : `${plural(s.picks, 'pick')} by ${plural(s.judges, 'person').replace('persons', 'people')}.`, '',
    `| # | entry | set | picked | wow | ${s.bar ? 'against the bar (90% range) | ' : ''}chance it is the best of its set |`, `|---|---|---|---|---|${s.bar ? '---|' : ''}---|`);
  s.rows.forEach((r, i) => out.push(`| ${i + 1} | ${r.entry} | ${r.group} | ${half(r.won)} of ${r.shown} | ${r.wow} of ${r.wowOf} | ${s.bar ? `${r.barRate ? `${pct(r.barRate.mid)} (${pct(r.barRate.low)} to ${pct(r.barRate.high)})` : ''} | ` : ''}${r.top == null ? '' : pct(r.top)} |`));
  out.push('');
  if (s.climb) {
    out.push(`## Against the champion, ${s.climb.champion}`, '');
    const say = { replaces: 'replaces it', drop: 'drop it', open: 'not settled: show the pair more' };
    for (const c of s.climb.challengers) out.push(`- **${c.entry}**: ${pct(c.p)} likely the stronger (${plural(c.direct, 'direct pick')}); ${say[c.verdict]}.`);
    out.push('', `A challenger replaces the champion at ${pct(s.climb.keepP)}.`, '');
  }
  const list = t => t.slice(0, 5).map(x => `${x.reason} ${x.n}`).join(', ');
  if (s.why.lost?.length) out.push(`**Why the bar won** (${plural(s.why.lostOf, 'loss').replace('losss', 'losses')}): ${list(s.why.lost)}. Work on the first of these.`);
  if (s.why.won?.length) out.push(`**Why ${s.bar ? 'a contender' : 'the pick'} won** (${plural(s.why.wonOf, 'win')}): ${list(s.why.won)}.`);
  if (s.why.lost?.length || s.why.won?.length) out.push('');
  if (s.losses?.length) {
    out.push('## The losses', '');
    for (const l of [...s.losses].sort((x, y) => y.toBar - x.toBar || x.entry.localeCompare(y.entry))) {
      const c = l.account, clock = c?.at == null ? '' : ` (see ${Math.floor(c.at / 60)}:${String(Math.floor(c.at % 60)).padStart(2, '0')})`;
      out.push(`- **${l.lost}** lost to ${l.to}${l.why.length ? `, on ${l.why.join(' and ')}` : ''}.${c?.has ? ` The winner has: ${c.has.replace(/\.$/, '')}.` : ''}${c?.weakest ? ` Weakest here: ${c.weakest.replace(/\.$/, '')}${clock}.` : ''}${l.differs.length ? ` Measured: ${l.differs.map(d => `${d.measure} ${fig(d.lost)} against ${fig(d.to)}`).join(', ')}.` : ''}`);
    }
    if (s.losses.some(l => l.account)) out.push('', 'What the winner has and what is weakest are a model\'s account of pictures, given only where it picked the same winner. Open the clip at the time named before acting on one.');
    out.push('');
  }
  if (s.gaps?.measures.length) {
    const sure = s.gaps.measures.filter(m => m.p <= 0.05).slice(0, 6);
    out.push('## What winners have more of', '');
    for (const m of sure) out.push(`- ${m.measure}: ${m.share > 0 ? 'higher' : 'lower'} in the winner, ${fig(m.winners)} against ${fig(m.losers)} on average over ${plural(m.n, 'pair')} (p ${m.p.toFixed(3)})`);
    if (!sure.length) out.push('- No measure told winners from losers better than shuffled figures do.');
    out.push('', `${s.gaps.tried} measures were tried and ${s.gaps.expected} would get here by chance: something to test in a round made on purpose, not a target.`, '');
  }
  if (s.notes?.length) out.push('## In their own words', '', ...s.notes.map(n => `- ${n.won ? `**${n.won}** over ${n.lost}` : `${n.a} and ${n.b}, level`}: "${n.note}"`), '');
  out.push('## How far to trust the round', '');
  if (s.auto) {
    const a = s.auto;
    if (a.asked) out.push(`- Every pair was asked twice with the sides swapped. It changed its pick with the side on ${a.flipped} of ${a.asked}, counted as ties. The first clip was picked in ${a.firstPicked} of ${a.asks} asks.`);
    return out;
  }
  if (s.strength) out.push(`- How strong the picks were: ${s.strength.strong} by a lot, ${s.strength.slight} a little, ${s.strength.none} no preference, of ${s.strength.of}. Each still counts as one win in the standing.`);
  if (!s.self.asked) out.push('- No pair was answered twice, so how steady the picks are is not known.');
  if (s.self.half || s.self.level) out.push(`- Of ${plural(s.self.asked, 'pair')} shown twice, ${s.self.half} moved between a pick and no preference${s.self.level ? `, and ${s.self.level} had no preference both times` : ''}.`);
  if (s.self.steps != null) out.push(`- On the five-point scale a pair shown twice moved ${s.self.steps.toFixed(1)} steps on average.`);
  if (s.self.of) out.push(`- The same pair shown twice, sides swapped: the same clip picked ${s.self.same} of ${s.self.of} times. Nobody can agree with a person more often than they agree with themselves.`);
  const [lo, hi] = s.firstSide.range;
  out.push(`- The first clip shown was picked ${s.firstSide.a} of ${s.firstSide.of} times${s.firstSide.of && (lo > 0.5 || hi < 0.5) ? ': **more than chance, so the side is steering the picks**' : ', within chance'}.`);
  if (s.between.of) out.push(`- Two people given the same pair picked the same clip ${s.between.same} of ${s.between.of} times.`);
  for (const m of s.models) out.push(`- The model judge "${m.judge}" picked what people picked on ${m.same} of ${plural(m.of, 'pair')} (95% range ${pct(m.low)} to ${pct(m.high)}): ${trustWords(m)}. Its picks are not in the standing.`);
  if (s.leads?.measures.length) {
    out.push('', '## Measures that follow the picks', '');
    for (const l of s.leads.measures.slice(0, 5)) out.push(`- ${l.measure}: rho ${l.rho.toFixed(2)} over ${l.n} entries, p ${l.p.toFixed(3)}`);
    out.push('', `Leads to test in a round made on purpose, not targets: ${s.leads.tried} were tried and ${s.leads.expected} would reach p 0.05 by chance.`);
  }
  return out;
}

// ─── The page ────────────────────────────────────────────────────────────────

const CSS = `
:root{color-scheme:dark;--bg:#0b0b0d;--panel:#17171b;--rule:#32323a;--ink:#f1eee9;--dim:#a5a1a8;--accent:#ffb347}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink)}
body{font:16px/1.45 system-ui,-apple-system,sans-serif;padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
main{max-width:1500px;margin:0 auto}[hidden]{display:none!important}
h1{font-size:1.25rem;margin:4px 0 8px}p{margin:8px 0;max-width:66ch}
.bar{display:flex;gap:12px;align-items:center;color:var(--dim);font-variant-numeric:tabular-nums;margin-bottom:8px}.bar i{flex:1;height:4px;border-radius:2px;background:var(--rule);overflow:hidden}.bar b{display:block;height:100%;background:var(--accent);width:0}
.two{display:grid;gap:12px;grid-template-columns:1fr}@media (min-width:800px),(orientation:landscape){.two{grid-template-columns:1fr 1fr}}
.side{background:var(--panel);border:2px solid var(--rule);border-radius:12px;overflow:hidden}.side.picked{border-color:var(--accent)}
.side video{display:block;width:100%;aspect-ratio:16/9;background:#000;object-fit:contain}
.row{display:flex;gap:8px;padding:8px}
button{appearance:none;border:1px solid var(--rule);background:#26262c;color:var(--ink);border-radius:9px;min-height:46px;padding:8px 14px;font:inherit;cursor:pointer;touch-action:manipulation}
.row{align-items:center}.row .name{flex:1;padding-left:6px;font-size:1.1rem}.row .wow{flex:1}
.scale{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:12px}.scale button{padding:8px 2px;min-height:64px;line-height:1.2}.scale b{display:block;font-size:1.15rem}.scale span{font-size:.82rem}@media (max-width:480px){.scale{gap:5px}.scale span{font-size:.74rem}}
button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#1a1206}
button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.foot{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}.foot .grow{flex:1}
.why{margin-top:12px}.why span{color:var(--dim);display:block;margin-bottom:6px}.why input{display:block;width:100%;max-width:560px;min-height:44px;padding:8px 12px;font:inherit;background:#0004;color:var(--ink);border:1px solid var(--rule);border-radius:9px}.why button{min-height:40px;padding:6px 12px;margin:0 6px 6px 0}
.dim{color:var(--dim);font-size:.9rem}textarea{width:100%;min-height:140px;background:#0004;color:var(--ink);border:1px solid var(--rule);border-radius:8px;font:12px ui-monospace,Menlo,monospace}
`;

/** The five answers. Five because a landslide and a near miss are different news; the middle one is a real answer, not a way out. */
const SCALE = [[1, 'A', 'by a lot'], [2, 'A', 'a little'], [3, 'No', 'preference'], [4, 'B', 'a little'], [5, 'B', 'by a lot']];

/**
 * duels.html: one pair at a time, nothing sent anywhere. Both clips have to
 * have played before a pick is taken (three seconds each, so a re-watch is
 * quick), and nothing about a clip is said until the end, since "that was
 * ours" after one pick colours the next. A page that hosts this one and keeps
 * the picks elsewhere may define `window.duelStore = { load, save }` before
 * the script runs: `load()` returns (or promises) an earlier list of picks,
 * `save(picks)` is called after every change.
 */
export function duelPage(round) {
  const clips = Object.fromEntries(Object.entries(round.clips).map(([k, c]) => [k, { ...c }]));
  const data = { ...round, clips }, reasons = REASONS.filter(x => x !== 'music' || !round.mute);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="generator" content="reelreader"><title>${esc(`Duels: ${round.title}`)}</title><style>${CSS}</style></head>
<body><main>
<div class="bar"><span id="count"></span><i><b id="fill"></b></i></div>
<section id="duel" hidden>
<h1>Which would you stop and watch?</h1>
<div class="two">${['a', 'b'].map(s => `<div class="side" data-side="${s}"><video playsinline controls preload="auto" loop aria-label="Clip ${s.toUpperCase()}"></video><div class="row"><b class="name">${s.toUpperCase()}</b><button type="button" class="wow" aria-pressed="false">Wow</button></div></div>`).join('')}</div>
<div class="scale" role="group" aria-label="How much do you prefer one?">${SCALE.map(([n, big, small]) => `<button type="button" class="pick" data-strength="${n}" aria-pressed="false" disabled><b>${n}</b><span>${big}<br>${small}</span></button>`).join('')}</div>
<div class="why"><span>What decided it? (one, if you know)</span>${[...reasons, 'other'].map(x => `<button type="button" data-why="${x}" aria-pressed="false">${x}</button>`).join('')}<input id="note" type="text" maxlength="200" placeholder="In your own words (optional)" aria-label="What decided it, in your own words" hidden></div>
<div class="foot"><button type="button" id="back">Back</button><span class="grow dim" id="hint"></span><button type="button" id="next" disabled>Next</button></div>
<p class="dim">Tap Wow on either clip if it made you go wow on its own, whichever one you prefer. Leave it off if it did not.</p>
</section>
<section id="end" hidden><h1>Done. Thank you.</h1><p id="said"></p><p><button type="button" id="save">Save picks.json</button> <button type="button" id="again">Look back over the picks</button></p><p class="dim">Then: <code>reelreader duel --score picks.json</code></p><details><summary>The file's text</summary><textarea id="dump" readonly></textarea></details></section>
</main>
<script>const DATA=${JSON.stringify(data).replace(/</g, '\\u003c')};
${SCRIPT}</script></body></html>
`;
}

const SCRIPT = String.raw`
(function(){
var P=DATA.pairs,KEY='reelreader-duels:'+DATA.title+':'+DATA.seed+':'+P.length,picks={},at=0,played={a:0,b:0},$=function(s){return document.getElementById(s)};
var store=window.duelStore||{load:function(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){return[]}},save:function(l){try{localStorage.setItem(KEY,JSON.stringify(l))}catch(e){}}};
var sides={};document.querySelectorAll('.side').forEach(function(el){sides[el.dataset.side]={el:el,v:el.querySelector('video'),wow:el.querySelector('.wow')}});
function list(){return P.map(function(p){return picks[p.pair]}).filter(Boolean)}
function done(d){return !!(d&&d.win)}
function cur(){var p=P[at];return picks[p.pair]||(picks[p.pair]={pair:p.pair,a:p.a,b:p.b,wow:[],why:[]})}
function keep(){var d=cur();d.at=new Date().toISOString();if(P[at].repeat)d.repeat=true;store.save(list());paint()}
function file(){return{reelreader:'duels',title:DATA.title,judge:'person',kind:'person',champion:DATA.champion,clips:DATA.clips,pairs:P,picks:list().filter(done)}}
function need(){return Math.min(3,DATA.seconds/2)}
function paint(){var n=list().filter(done).length;$('count').textContent=n+' of '+P.length;$('fill').style.width=100*n/P.length+'%';
  if(at>=P.length)return;var d=picks[P[at].pair]||{wow:[],why:[]},ready=done(d)||(played.a>=need()&&played.b>=need());
  ['a','b'].forEach(function(s){var o=sides[s];o.el.classList.toggle('picked',d.win===s);o.wow.setAttribute('aria-pressed',String((d.wow||[]).indexOf(s)>=0))});
  document.querySelectorAll('[data-strength]').forEach(function(b){b.disabled=!ready;b.setAttribute('aria-pressed',String(d.strength===+b.dataset.strength))});$('next').disabled=!done(d);$('back').disabled=at===0;
  $('hint').textContent=ready?'':'Watch a little of both first';
  document.querySelectorAll('[data-why]').forEach(function(b){b.setAttribute('aria-pressed',String((d.why||[]).indexOf(b.dataset.why)>=0))});
  var own=(d.why||[])[0]==='other';$('note').hidden=!own;if(document.activeElement!==$('note'))$('note').value=own&&d.note||''}
function show(i){at=i;played={a:0,b:0};$('duel').hidden=i>=P.length;$('end').hidden=i<P.length;
  ['a','b'].forEach(function(s){var v=sides[s].v;v.pause();if(i<P.length){v.src=(P[i].videos&&P[i].videos[s])||DATA.clips[P[i][s]].video;v.load()}else v.removeAttribute('src')});
  if(i>=P.length){var n=list().filter(done).length;$('said').textContent=n+' of '+P.length+' pairs picked.';$('dump').value=JSON.stringify(file(),null,1)}
  else scrollTo(0,0);
  paint()}
function toggle(l,x){var i=l.indexOf(x);if(i<0)l.push(x);else l.splice(i,1)}
['a','b'].forEach(function(s){var o=sides[s],last=0;
  o.v.addEventListener('play',function(){last=o.v.currentTime;sides[s==='a'?'b':'a'].v.pause()});
  // Time really played: a drag along the bar is not watching.
  o.v.addEventListener('timeupdate',function(){var dt=o.v.currentTime-last;last=o.v.currentTime;if(dt>0&&dt<1){var was=played[s];played[s]+=dt;if(was<need()&&played[s]>=need())paint()}});
  o.wow.onclick=function(){toggle(cur().wow,s);keep()}});
document.querySelectorAll('[data-strength]').forEach(function(b){b.onclick=function(){var d=cur(),n=+b.dataset.strength;d.strength=n;d.win=n<3?'a':n>3?'b':'tie';keep()}});
document.querySelectorAll('[data-why]').forEach(function(b){b.onclick=function(){var d=cur(),y=b.dataset.why;d.why=(d.why||[]).length===1&&d.why[0]===y?[]:[y];if(d.why[0]!=='other')delete d.note;keep();if(d.why[0]==='other')$('note').focus()}});
// Kept a moment after the typing stops, and at once on leaving the box, so that Next never loses the last words.
var noteWait=0;function noteKeep(){clearTimeout(noteWait);if(at>=P.length)return;var d=cur(),t=$('note').value.trim();if((d.why||[])[0]!=='other'||t===(d.note||''))return;if(t)d.note=t;else delete d.note;keep()}
$('note').oninput=function(){clearTimeout(noteWait);noteWait=setTimeout(noteKeep,700)};$('note').onchange=noteKeep;$('note').onblur=noteKeep;$('note').onkeydown=function(e){if(e.key==='Enter')$('note').blur()};
// While the words are being typed a press on a button keeps the focus there: on an iPhone the tap would
// otherwise only close the keyboard, and the pick be lost (R-21; the same line is in watchrate.mjs).
document.addEventListener('pointerdown',function(e){if(document.activeElement===$('note')&&e.target.closest('button'))e.preventDefault()});
$('next').onclick=function(){noteKeep();$('note').blur();show(at+1)};$('back').onclick=function(){noteKeep();$('note').blur();show(at-1)};$('again').onclick=function(){show(0)};
$('save').onclick=function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(file(),null,1)+'\n'],{type:'application/json'}));a.download='picks.json';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1000)};
Promise.resolve(store.load()).catch(function(){return[]}).then(function(l){(l||[]).forEach(function(d){if(P.some(function(p){return p.pair===d.pair&&p.a===d.a&&p.b===d.b}))picks[d.pair]=JSON.parse(JSON.stringify(d))});
  var i=0;while(i<P.length&&done(picks[P[i].pair]))i++;show(i)});
})();
`;

// ─── The command ─────────────────────────────────────────────────────────────

const USAGE = `reelreader duel <folder | list.txt | batch folder> [--bar <folder | batch folder>] [--champion ENTRY]
                [--pairs 16] [--seconds 20] [--picks picks.json] [--mute] [--match] [--seed N] [--title TEXT] [--no-sheets]
                [--plan pairs.json] [--views views.json] [--out DIR]
                [--judge claude | ollama:MODEL | "COMMAND"] [--taste FOLDER ...] [--jobs 4] [--reads]
reelreader duel <a round's folder> --judge ...
reelreader duel --score picks.json [more.json ...] [--champion ENTRY] [--out DIR]`;

/** `reelreader duel …`: returns the exit code. */
export async function command(argv, { ff } = {}) {
  const o = { source: '', bar: '', champion: '', pairs: 16, seconds: 20, picks: [], seed: 1, title: '', out: '', plan: '', views: '', score: [], sheets: true, mute: false, match: false, judge: '', jobs: 4, reads: false, taste: [] };
  const text = { '--bar': 'bar', '--champion': 'champion', '--title': 'title', '--out': 'out', '--judge': 'judge', '--plan': 'plan', '--views': 'views' }, number = { '--pairs': 'pairs', '--seconds': 'seconds', '--seed': 'seed', '--jobs': 'jobs' };
  try {
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      const value = () => { const v = argv[++i]; if (v == null || v.startsWith('--')) throw new Error(`duel: ${a} needs a value`); return v; };
      if (text[a]) o[text[a]] = value();
      else if (number[a]) { o[number[a]] = Number(value()); if (!(o[number[a]] > 0)) throw new Error(`duel: ${a} needs a number above 0`); }
      else if (a === '--picks') o.picks.push(value());
      else if (a === '--taste') o.taste.push(value());
      else if (a === '--no-sheets') o.sheets = false;
      else if (a === '--mute') o.mute = true;
      else if (a === '--match') o.match = true;
      else if (a === '--reads') o.reads = true;
      else if (a === '--score') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) o.score.push(argv[++i]); if (!o.score.length) throw new Error('duel: --score needs a picks.json'); }
      else if (a.startsWith('--')) throw new Error(`duel: unknown option ${a}\n${USAGE}`);
      else if (!o.source) o.source = a;
      else throw new Error(`duel: one set of contenders at a time (${o.source}, then ${a})`);
    }
    const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    // Each model judge gets a file of its own; a person's standing is never mixed with one.
    const score = (files, dir) => {
      const g = gatherPicks(files), given = { ...g, champion: o.champion || g.champion }, out = path.resolve(dir);
      const people = g.picks.some(p => p.kind !== 'model' && !p.repeat), models = [...new Set(g.picks.filter(p => p.kind === 'model').map(p => p.judge))];
      fs.mkdirSync(out, { recursive: true });
      const write = (name, title, s) => {
        const lines = [`# ${title}`, '', ...standingLines(s)];
        fs.writeFileSync(path.join(out, `${name}.md`), lines.join('\n') + '\n');
        fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(s, null, 1) + '\n');
        return [lines, path.join(out, `${name}.md`)];
      };
      const autos = models.map(m => write(`autorating${models.length > 1 ? `-${refName(m)}` : ''}`, `Autorating by ${m}`, scoreDuels(given, { by: m })));
      const shown = people ? [write('standing', 'The standing', scoreDuels(given))] : autos;
      if (!shown.length) throw new Error('duel: no picks in the file');
      console.log([...shown.flatMap(([lines, f]) => [...lines, '', `duel: ${f}`]), ...(people ? autos.map(([, f]) => `the model's own rating: ${f}`) : [])].join('\n'));
      return 0;
    };
    if (o.score.length) return score(o.score.map(read), o.out || path.dirname(o.score[0]));
    if (!o.source) throw new Error(USAGE);
    const reads = async dir => { await readRound(dir, (await import('./watch.mjs')).watchVideo); };
    const judged = async dir => {
      const judge = judgeFrom(o.judge, REASONS), res = await judgeRound(dir, judge, { reasons: REASONS, ff, taste, jobs: Math.max(1, Math.round(o.jobs)) });
      for (const f of res.failed) console.error(`duel: ${f.pair} not judged: ${f.why}`);
      return score([read(res.file)], path.join(dir, 'judge'));
    };
    if (o.taste.length && !o.judge) throw new Error('duel: --taste teaches a judge; name one with --judge');
    ff ??= (await import('./watch.mjs')).findFfmpeg();
    // Before anything is cut or asked, so a wrong folder costs nothing.
    const taste = o.taste.length ? o.taste.flatMap(f => ratedClips(f, ff)) : null;
    // A round already made: judge it as it stands, or read its clips.
    if (fs.existsSync(path.join(o.source, 'duels.json'))) {
      const dir = path.resolve(o.source);
      if (!o.judge && !o.reads) throw new Error('duel: that is a finished round; add --judge to have a model answer it, or --reads to measure its clips');
      if (o.reads) await reads(dir);
      return o.judge ? await judged(dir) : 0;
    }
    if (o.judge) { judgeFrom(o.judge, REASONS); if (!o.sheets) throw new Error('duel: a judge needs the pictures --no-sheets leaves out'); }
    const out = path.resolve(o.out || path.join(os.tmpdir(), loadConfig().scratch, `duel-${refName(o.title || path.basename(path.resolve(o.source))) || 'round'}`));
    const picks = o.picks.length ? gatherPicks(o.picks.map(read)).picks.filter(p => p.kind !== 'model' && !p.repeat) : [];
    const res = makeDuels({ ...o, out, ff, picks, plan: o.plan ? read(o.plan).pairs ?? [] : null, views: o.views ? read(o.views) : null });
    const n = new Set(Object.values(res.round.clips).map(c => c.entry)).size;
    const matchNotes = o.match ? res.round.pairs.filter(p => !p.repeat).flatMap(p => [
      ...(p.match?.fps?.matched === false ? [`duel: ${p.pair} frame rate ${p.match.fps.note}`] : []),
      ...(p.match?.bitrate?.matched === false ? [`duel: ${p.pair} bitrate ${p.match.bitrate.note}`] : []),
    ]) : [];
    console.log([`duel: ${res.round.pairs.length} pairs over ${n} entries, about ${Math.ceil(res.round.pairs.length * (2 * o.seconds + 8) / 60)} minutes to judge in full`,
      ...(res.uneven.length ? [`duel: shorter than ${o.seconds} s, so easier to tell apart: ${res.uneven.join(', ')}`] : []),
      ...matchNotes,
      ...(res.views?.unlabelled.length ? [`duel: no view given, so paired with anything: ${res.views.unlabelled.join(', ')}`] : []),
      ...(res.views?.unused.length ? [`duel: views for clips that are not here: ${res.views.unused.join(', ')}`] : []),
      `page: ${path.join(out, 'duels.html')}`, ...(o.sheets ? [`for a model judge: ${path.join(out, 'judge', 'JUDGE.md')}`] : []),
      ...(o.judge ? [] : ['then: reelreader duel --score picks.json'])].join('\n'));
    if (o.reads) await reads(out);
    return o.judge ? await judged(out) : 0;
  } catch (e) {
    console.error(e.message.startsWith('duel') || e.message.startsWith('reelreader') ? e.message : `duel: ${e.message}`);
    return 2;
  }
}
