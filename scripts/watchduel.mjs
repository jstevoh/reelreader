/**
 * Blind side-by-side duels: which of these is more amazing, asked of a person
 * and answered with numbers (PLAN R-270).
 *
 *   reelreader duel <contenders> [--bar <reference clips>] [--champion ENTRY]
 *                   [--pairs 16] [--seconds 20] [--mute] [--picks picks.json] [--out DIR]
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
 * And one tap for why, from a short list, because a loss says a clip is worse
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
 * that has only won from running off to infinity, and Laplace's approximation around the fit gives
 * draws of every strength, so each figure comes with the range the picks
 * leave open. A strength printed bare after nine picks would be believed.
 *
 * Who counts. Only people's picks make the standing. A model can judge the
 * same pairs from the sheets in `judge/` (its file says `"kind": "model"`),
 * and what is printed is how often it picks what the people picked. General
 * vision-language models pick the experts' choice on video aesthetics about
 * 60% of the time where a coin gives 50 (arXiv 2604.28078), so it earns a job,
 * sorting versions before a person looks, only when the low end of its
 * agreement clears a coin over `trustPairs` pairs. It never enters the
 * standing whatever it scores: a hill climbed on a model's taste is that
 * model's hill.
 *
 * Checks built into the round. Which side a clip is on is balanced; one pair
 * in `repeatEvery` comes back later with its sides swapped, so the page
 * measures how often a person agrees with themselves, the ceiling for anyone
 * agreeing with them. A repeat is used for that alone, never twice in the fit.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { batchItems, clipKeys } from './watchbatch.mjs';
import { loadConfig } from './watchconfig.mjs';
import { marksLeads } from './watchfit.mjs';
import { refName } from './watchrefs.mjs';
import { esc } from './watchreport.mjs';
import { defineWeights } from './watchweights.mjs';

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
 */
const LEVEL_SD = 2;
export function fitStrengths(entries, games, { priorSd = duelWeights().priorSd, groupOf = () => '' } = {}) {
  const at = new Map(entries.map((e, i) => [e, i])), n = entries.length;
  const groups = [...new Set(entries.map(groupOf))], level = entries.map(e => n + groups.indexOf(groupOf(e)));
  const N = n + groups.length, s = new Float64Array(N);
  const tau = Float64Array.from({ length: N }, (_, i) => 1 / (i < n ? priorSd * priorSd : LEVEL_SD * LEVEL_SD));
  const full = x => Float64Array.from({ length: n }, (_, i) => x[i] + x[level[i]]);
  let L = null;
  for (let it = 0; it < 200; it++) {
    const g = Float64Array.from(s, (x, i) => -tau[i] * x);
    const H = Array.from({ length: N }, (_, i) => { const r = new Float64Array(N); r[i] = tau[i]; return r; });
    for (const { a, b, y } of games) {
      const i = at.get(a), j = at.get(b), p = sigmoid(s[i] + s[level[i]] - s[j] - s[level[j]]), w = p * (1 - p);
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
  const draws = (count = DRAWS, seed = 1) => {
    const r = rng(seed), out = [];
    const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    // H = L L', so x = L'^-1 z has covariance H^-1.
    for (let c = 0; c < count; c++) out.push(full(backward(L, Float64Array.from({ length: N }, normal)).map((x, i) => x + s[i])));
    return out;
  };
  const f = full(s);
  return { entries, strength: Object.fromEntries(entries.map((e, i) => [e, f[i]])), index: at, draws };
}

// ─── Which pairs to show ─────────────────────────────────────────────────────

/**
 * The round's pairs. Picked one at a time: the entries shown least so far,
 * pairs not yet met, contender against bar before contender against contender
 * (the bar win rate is the figure to move), the champion against each
 * challenger when one is named, and, once there are picks, the pairs whose
 * result is least known (a pick between two entries at 0.5 says the most, one
 * at 0.95 almost nothing). Two bar entries never meet while there is a
 * contender: that would spend a person's attention ranking films we did not make.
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
    all.push([x, y]);
  }
  const repeats = pairs >= repeatEvery ? Math.floor(pairs / repeatEvery) : 0;
  const out = [];
  const clipFor = e => {
    const own = clips.filter(c => c.entry === e), least = Math.min(...own.map(c => used.get(c.key)));
    const from = own.filter(c => used.get(c.key) === least), c = from[Math.floor(r() * from.length)];
    used.set(c.key, used.get(c.key) + 1);
    return c.key;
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
    out.push({ a: clipFor(a), b: clipFor(b) });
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

/** A file's length in seconds, by decoding it: a recorder's WebM carries no length. */
function lengthOf(ff, file) {
  const r = spawnSync(ff, ['-hide_banner', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const m = [...(r.stderr ?? '').matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  if (r.status !== 0 || !m) throw new Error(`duel: ${path.basename(file)} could not be read as a video`);
  return { seconds: +m[1] * 3600 + +m[2] * 60 + +m[3], audio: /Stream #.*Audio:/.test(r.stderr) };
}

/**
 * One clip for the page: `seconds` from the middle of what was watched (the
 * middle, not the best moment: a clip chosen by our own idea of best would
 * put that idea into the answer), at most 1280 wide, loudness set to -16 LUFS.
 * Liquid loses its fine detail first when squeezed, so it gets 6 Mbit/s,
 * not the rating page's.
 */
function cutClip(ff, c, seconds, out, mute = false) {
  const len = lengthOf(ff, c.file);
  if (mute) len.audio = false;
  const from0 = c.from ?? 0, span = Math.min(c.span ?? len.seconds, len.seconds - from0);
  const take = Math.min(seconds, span), from = from0 + (span - take) / 2;
  const enc = spawnSync(ff, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '';
  const video = /^\s*V\S*\s+libx264\s/m.test(enc) ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p'] : ['-c:v', 'mpeg4', '-q:v', '4', '-pix_fmt', 'yuv420p'];
  // -ss after -i: a recorder's WebM has no cues, so a seek before it lands anywhere.
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', c.file, '-ss', from.toFixed(3), '-t', take.toFixed(3), '-map', '0:v:0', ...(len.audio ? ['-map', '0:a:0'] : []),
    '-vf', "fps='min(60,source_fps)',scale='trunc(min(1280,iw)/2)*2':-2,setsar=1", ...video, ...(len.audio ? ['-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '48000', '-c:a', 'aac', '-b:a', '160k'] : []), '-map_metadata', '-1', '-movflags', '+faststart', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`duel: ${path.basename(c.file)} could not be cut: ${(r.stderr || '').trim().split('\n').pop()}`);
  return { from: +from.toFixed(2), seconds: +take.toFixed(2), audio: len.audio };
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
export function makeDuels({ source, bar = '', out, ff, pairs = 16, seconds = 20, picks = [], champion = '', seed = 1, title = '', sheets = true, mute = false, plan: given = null }) {
  const clips = [...duelClips(source, 'contender'), ...(bar ? duelClips(bar, BAR) : [])];
  const twice = clips.map(c => c.key).filter((k, i, all) => all.indexOf(k) !== i);
  if (twice.length) throw new Error(`duel: two clips are called ${[...new Set(twice)].join(', ')}; rename one`);
  const mixed = clips.find(c => clips.some(d => d.entry === c.entry && d.group !== c.group));
  if (mixed) throw new Error(`duel: ${mixed.entry} is both a contender and in the bar; rename one`);
  const plan = given ? givenPairs(clips, given, seed) : planPairs(clips, { pairs, picks, champion, seed });
  const shown = clips.filter(c => plan.some(p => p.a === c.key || p.b === c.key));
  fs.mkdirSync(path.join(out, 'v'), { recursive: true });
  // Numbers in a shuffled order: a file name is the first thing a browser shows.
  const r = rng(seed + 7), order = [...shown];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((c, i) => {
    c.video = `v/${String(i + 1).padStart(2, '0')}.mp4`;
    c.cut = cutClip(ff, c, seconds, path.join(out, c.video), mute);
  });
  const uneven = order.filter(c => Math.abs(c.cut.seconds - seconds) > 0.5);
  const round = {
    reelreader: 'duels', title: title || path.basename(path.resolve(source)), seconds, seed, ...(mute ? { mute } : {}), ...(champion ? { champion } : {}),
    clips: Object.fromEntries(shown.map(c => [c.key, { entry: c.entry, group: c.group, title: c.title, video: c.video, from: c.cut.from, seconds: c.cut.seconds, ...(c.read ? { read: c.read } : {}) }])),
    pairs: plan,
  };
  fs.writeFileSync(path.join(out, 'duels.json'), JSON.stringify(round, null, 1) + '\n');
  fs.writeFileSync(path.join(out, 'duels.html'), duelPage(round));
  if (sheets) {
    const dir = path.join(out, 'judge');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'JUDGE.md'), JUDGE_MD);
    for (const p of plan.filter(x => !x.repeat)) for (const side of ['a', 'b']) {
      const c = round.clips[p[side]], name = `${p.pair}-${side.toUpperCase()}`;
      judgeSheets(ff, path.join(out, c.video), c.seconds, path.join(dir, `${name}.png`), path.join(dir, `${name}-motion.png`));
    }
  }
  return { round, out, uneven: uneven.map(c => c.key) };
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
 * The standing. `picks` and `clips` as gatherPicks returns them. Everything
 * the score says is in the returned object; standingLines puts it in words.
 */
export function scoreDuels({ clips, picks, champion = '' }, { seed = 1 } = {}) {
  const w = duelWeights();
  const people = picks.filter(p => p.kind !== 'model'), first = people.filter(p => !p.repeat);
  if (!first.length) throw new Error('duel: no picks by a person');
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
  const reps = people.filter(p => p.repeat).map(p => [p, named(p, first)]).filter(([p, o]) => o && winner(p) && winner(o));
  const self = { of: reps.length, same: reps.filter(([p, o]) => winner(p) === winner(o)).length };
  const sided = first.filter(p => p.win !== 'tie');
  const firstSide = { of: sided.length, a: sided.filter(p => p.win === 'a').length };
  firstSide.range = wilson(firstSide.a, firstSide.of);
  const judges = [...new Set(people.map(p => p.judge))];
  const byPair = new Map();
  for (const p of sided) { const id = pairId(p.a, p.b); byPair.set(id, [...(byPair.get(id) ?? []), p]); }
  let shared = 0, agreed = 0;
  for (const ps of byPair.values()) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (ps[i].judge !== ps[j].judge) { shared++; if (winner(ps[i]) === winner(ps[j])) agreed++; }

  const models = [...new Set(picks.filter(p => p.kind === 'model').map(p => p.judge))].map(judge => {
    let of = 0, same = 0;
    for (const p of picks.filter(x => x.kind === 'model' && x.judge === judge && !x.repeat && winner(x))) {
      const ps = byPair.get(pairId(p.a, p.b)) ?? [], votes = ps.filter(x => winner(x) === winner(p)).length;
      if (!ps.length || votes * 2 === ps.length) continue; // people split evenly: no answer to match
      of++; if (votes * 2 > ps.length) same++;
    }
    const [low, high] = wilson(same, of);
    return { judge, of, same, low, high, screens: of >= w.trustPairs && low > 0.5 };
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
  return { picks: first.length, judges: judges.length, rows, bar, why, climb, self, firstSide, between: { of: shared, same: agreed }, models, leads };
}

const pct = x => `${Math.round(x * 100)}%`;
const half = x => (Number.isInteger(x) ? String(x) : x.toFixed(1));

/** The standing in words, as Markdown lines. */
export function standingLines(s) {
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, out = [];
  if (s.bar) {
    const b = s.bar;
    out.push(`**Bar win rate ${pct(b.rate.mid)}** (90% range ${pct(b.rate.low)} to ${pct(b.rate.high)}): how often a contender is picked over a bar clip. Picked ${half(b.won)} of ${b.picks} times. 50% is a draw with the bar.`,
      `**Wow rate ${b.wowOf ? pct(b.wow / b.wowOf) : '–'}**: contenders wowed on ${b.wow} of ${plural(b.wowOf, 'showing')}.`, '');
  }
  out.push(`${plural(s.picks, 'pick')} by ${plural(s.judges, 'person').replace('persons', 'people')}.`, '',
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
  out.push('## How far to trust the round', '');
  out.push(s.self.of ? `- The same pair shown twice, sides swapped: the same clip picked ${s.self.same} of ${s.self.of} times. Nobody can agree with a person more often than they agree with themselves.` : '- No pair was answered twice, so how steady the picks are is not known.');
  const [lo, hi] = s.firstSide.range;
  out.push(`- The first clip shown was picked ${s.firstSide.a} of ${s.firstSide.of} times${s.firstSide.of && (lo > 0.5 || hi < 0.5) ? ': **more than chance, so the side is steering the picks**' : ', within chance'}.`);
  if (s.between.of) out.push(`- Two people given the same pair picked the same clip ${s.between.same} of ${s.between.of} times.`);
  for (const m of s.models) out.push(`- The model judge "${m.judge}" picked what people picked on ${m.same} of ${plural(m.of, 'pair')} (95% range ${pct(m.low)} to ${pct(m.high)}): ${m.screens ? 'better than a coin, so it may sort versions before a person looks' : 'not yet shown to beat a coin, so do not let it sort anything'}. Its picks are not in the standing.`);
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
.row .pick{flex:2;font-weight:700}.row .wow{flex:1}
button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#1a1206}
button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.foot{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}.foot .grow{flex:1}
.why{margin-top:12px}.why span{color:var(--dim);display:block;margin-bottom:6px}.why button{min-height:40px;padding:6px 12px;margin:0 6px 6px 0}
.dim{color:var(--dim);font-size:.9rem}textarea{width:100%;min-height:140px;background:#0004;color:var(--ink);border:1px solid var(--rule);border-radius:8px;font:12px ui-monospace,Menlo,monospace}
`;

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
<div class="two">${['a', 'b'].map(s => `<div class="side" data-side="${s}"><video playsinline controls preload="auto" loop aria-label="Clip ${s.toUpperCase()}"></video><div class="row"><button type="button" class="pick" disabled>${s.toUpperCase()} wins</button><button type="button" class="wow" aria-pressed="false">Wow</button></div></div>`).join('')}</div>
<div class="why"><span>Why? (tap one or two, if you know)</span>${reasons.map(x => `<button type="button" data-why="${x}" aria-pressed="false">${x}</button>`).join('')}</div>
<div class="foot"><button type="button" id="back">Back</button><button type="button" id="tie" disabled>Can't choose</button><span class="grow dim" id="hint"></span><button type="button" id="next" disabled>Next</button></div>
<p class="dim">Tap Wow on either clip if it made you go wow on its own, whichever one wins. Leave it off if it did not.</p>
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
var sides={};document.querySelectorAll('.side').forEach(function(el){sides[el.dataset.side]={el:el,v:el.querySelector('video'),pick:el.querySelector('.pick'),wow:el.querySelector('.wow')}});
function list(){return P.map(function(p){return picks[p.pair]}).filter(Boolean)}
function done(d){return !!(d&&d.win)}
function cur(){var p=P[at];return picks[p.pair]||(picks[p.pair]={pair:p.pair,a:p.a,b:p.b,wow:[],why:[]})}
function keep(){var d=cur();d.at=new Date().toISOString();if(P[at].repeat)d.repeat=true;store.save(list());paint()}
function file(){return{reelreader:'duels',title:DATA.title,judge:'person',kind:'person',champion:DATA.champion,clips:DATA.clips,pairs:P,picks:list().filter(done)}}
function need(){return Math.min(3,DATA.seconds/2)}
function paint(){var n=list().filter(done).length;$('count').textContent=n+' of '+P.length;$('fill').style.width=100*n/P.length+'%';
  if(at>=P.length)return;var d=picks[P[at].pair]||{wow:[],why:[]},ready=done(d)||(played.a>=need()&&played.b>=need());
  ['a','b'].forEach(function(s){var o=sides[s];o.pick.disabled=!ready;o.pick.setAttribute('aria-pressed',String(d.win===s));o.el.classList.toggle('picked',d.win===s);o.wow.setAttribute('aria-pressed',String((d.wow||[]).indexOf(s)>=0))});
  $('tie').disabled=!ready;$('tie').setAttribute('aria-pressed',String(d.win==='tie'));$('next').disabled=!done(d);$('back').disabled=at===0;
  $('hint').textContent=ready?'':'Watch a little of both first';
  document.querySelectorAll('[data-why]').forEach(function(b){b.setAttribute('aria-pressed',String((d.why||[]).indexOf(b.dataset.why)>=0))})}
function show(i){at=i;played={a:0,b:0};$('duel').hidden=i>=P.length;$('end').hidden=i<P.length;
  ['a','b'].forEach(function(s){var v=sides[s].v;v.pause();if(i<P.length){v.src=DATA.clips[P[i][s]].video;v.load()}else v.removeAttribute('src')});
  if(i>=P.length){var n=list().filter(done).length;$('said').textContent=n+' of '+P.length+' pairs picked.';$('dump').value=JSON.stringify(file(),null,1)}
  else scrollTo(0,0);
  paint()}
function toggle(l,x){var i=l.indexOf(x);if(i<0)l.push(x);else l.splice(i,1)}
['a','b'].forEach(function(s){var o=sides[s],last=0;
  o.v.addEventListener('play',function(){last=o.v.currentTime;sides[s==='a'?'b':'a'].v.pause()});
  // Time really played: a drag along the bar is not watching.
  o.v.addEventListener('timeupdate',function(){var dt=o.v.currentTime-last;last=o.v.currentTime;if(dt>0&&dt<1){var was=played[s];played[s]+=dt;if(was<need()&&played[s]>=need())paint()}});
  o.pick.onclick=function(){cur().win=s;keep()};o.wow.onclick=function(){toggle(cur().wow,s);keep()}});
$('tie').onclick=function(){cur().win='tie';keep()};
document.querySelectorAll('[data-why]').forEach(function(b){b.onclick=function(){toggle(cur().why,b.dataset.why);keep()}});
$('next').onclick=function(){show(at+1)};$('back').onclick=function(){show(at-1)};$('again').onclick=function(){show(0)};
$('save').onclick=function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(file(),null,1)+'\n'],{type:'application/json'}));a.download='picks.json';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1000)};
Promise.resolve(store.load()).catch(function(){return[]}).then(function(l){(l||[]).forEach(function(d){if(P.some(function(p){return p.pair===d.pair&&p.a===d.a&&p.b===d.b}))picks[d.pair]=JSON.parse(JSON.stringify(d))});
  var i=0;while(i<P.length&&done(picks[P[i].pair]))i++;show(i)});
})();
`;

// ─── The command ─────────────────────────────────────────────────────────────

const USAGE = `reelreader duel <folder | list.txt | batch folder> [--bar <folder | batch folder>] [--champion ENTRY]
                [--pairs 16] [--seconds 20] [--picks picks.json] [--mute] [--seed N] [--title TEXT] [--no-sheets]
                [--plan pairs.json] [--out DIR]
reelreader duel --score picks.json [more.json ...] [--champion ENTRY] [--out DIR]`;

/** `reelreader duel …`: returns the exit code. */
export async function command(argv, { ff } = {}) {
  const o = { source: '', bar: '', champion: '', pairs: 16, seconds: 20, picks: [], seed: 1, title: '', out: '', plan: '', score: [], sheets: true, mute: false };
  const text = { '--bar': 'bar', '--champion': 'champion', '--title': 'title', '--out': 'out', '--plan': 'plan' }, number = { '--pairs': 'pairs', '--seconds': 'seconds', '--seed': 'seed' };
  try {
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      const value = () => { const v = argv[++i]; if (v == null || v.startsWith('--')) throw new Error(`duel: ${a} needs a value`); return v; };
      if (text[a]) o[text[a]] = value();
      else if (number[a]) { o[number[a]] = Number(value()); if (!(o[number[a]] > 0)) throw new Error(`duel: ${a} needs a number above 0`); }
      else if (a === '--picks') o.picks.push(value());
      else if (a === '--no-sheets') o.sheets = false;
      else if (a === '--mute') o.mute = true;
      else if (a === '--score') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) o.score.push(argv[++i]); if (!o.score.length) throw new Error('duel: --score needs a picks.json'); }
      else if (a.startsWith('--')) throw new Error(`duel: unknown option ${a}\n${USAGE}`);
      else if (!o.source) o.source = a;
      else throw new Error(`duel: one set of contenders at a time (${o.source}, then ${a})`);
    }
    const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    if (o.score.length) {
      const g = gatherPicks(o.score.map(read)), s = scoreDuels({ ...g, champion: o.champion || g.champion });
      const lines = ['# The standing', '', ...standingLines(s)];
      const out = path.resolve(o.out || path.dirname(o.score[0]));
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, 'standing.md'), lines.join('\n') + '\n');
      fs.writeFileSync(path.join(out, 'standing.json'), JSON.stringify(s, null, 1) + '\n');
      console.log([...lines, '', `duel: ${path.join(out, 'standing.md')}`].join('\n'));
      return 0;
    }
    if (!o.source) throw new Error(USAGE);
    ff ??= (await import('./watch.mjs')).findFfmpeg();
    const out = path.resolve(o.out || path.join(os.tmpdir(), loadConfig().scratch, `duel-${refName(o.title || path.basename(path.resolve(o.source))) || 'round'}`));
    const picks = o.picks.length ? gatherPicks(o.picks.map(read)).picks.filter(p => p.kind !== 'model' && !p.repeat) : [];
    const res = makeDuels({ ...o, out, ff, picks, plan: o.plan ? read(o.plan).pairs ?? [] : null });
    const n = new Set(Object.values(res.round.clips).map(c => c.entry)).size;
    console.log([`duel: ${res.round.pairs.length} pairs over ${n} entries, about ${Math.ceil(res.round.pairs.length * (2 * o.seconds + 8) / 60)} minutes to judge in full`,
      ...(res.uneven.length ? [`duel: shorter than ${o.seconds} s, so easier to tell apart: ${res.uneven.join(', ')}`] : []),
      `page: ${path.join(out, 'duels.html')}`, ...(o.sheets ? [`for a model judge: ${path.join(out, 'judge', 'JUDGE.md')}`] : []),
      'then: reelreader duel --score picks.json'].join('\n'));
    return 0;
  } catch (e) {
    console.error(e.message.startsWith('duel') || e.message.startsWith('reelreader') ? e.message : `duel: ${e.message}`);
    return 2;
  }
}
