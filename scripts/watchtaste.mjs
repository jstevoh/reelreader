/**
 * One person's taste, learned from the picks they have made, small enough to
 * be honest about (PLAN R-301).
 *
 *   reelreader taste --evidence evidence.json picks.json [more.json ...]
 *                    [--guess round/duels.json] [--next 16] [--without ENTRY,ENTRY] [--out DIR]
 *
 * Why not a big one. A round of duels is twenty-odd picks and a person's
 * patience is a few rounds. Nothing with weights of its own can be trained on
 * that, so the seeing is left to what already exists (this tool's measures, and
 * a video model's fingerprint of each clip where there is one) and what is
 * learned is only which way in that space this person leans.
 *
 * The model. Each clip has a liking f; a is picked over b with chance
 * 1/(1+exp(f(b)-f(a))), the duels' own rule (watchduel.mjs). Before any pick, clips
 * that are alike are expected to be liked alike, and how alike is a kernel:
 * the mean of one kernel for each kind of evidence, so a fingerprint of a
 * thousand numbers does not outvote fourteen measures by counting. A share
 * (`own`) is each clip's own business that no evidence explains. That is a
 * Gaussian process on preferences (Chu and Ghahramani 2005), solved over the
 * picks by Laplace's approximation (Rasmussen and Williams, algorithm 3.1). It
 * is chosen over a fitted line because it also says how sure it is, and that
 * is what picks the next question: a pair it cannot call AND that would teach
 * it something, not two clips it has rightly learned are equals.
 *
 * What it may do. It says which of two clips this person would likely take.
 * Its picks are a model's, and never enter a standing (watchduel.mjs).
 * `leaveOut` is the only figure to judge it by: every pair guessed by a model
 * that has seen no pick of either entry.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gatherPicks, viewsApart } from './watchduel.mjs';
import { defineWeights } from './watchweights.mjs';

export const tasteWeights = defineWeights('taste', { spread: 1.5, own: 0.2, slight: 0.75 },
  'the taste model: how far likings spread, the share no evidence explains, and what a slight preference counts as (watchtaste.mjs)');

const sigmoid = x => 1 / (1 + Math.exp(-x));
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

/**
 * How alike every two clips are, from their evidence. `kinds` is
 * `{ name: [vector per clip] }`; a vector may be null (that clip was not read
 * so) and a number in it null (that measure did not apply): both sit at the
 * average. `scale` true for measures, each in its own unit and so put on one
 * footing by its spread; a fingerprint's numbers share a unit and are only
 * centred. Every kind is then brought to the same size, an average clip's
 * likeness to itself being 1.
 */
export function likeness(kinds, n, { own = tasteWeights().own } = {}) {
  const K = Array.from({ length: n }, () => new Float64Array(n)), used = [];
  for (const [name, { rows, scale = false }] of Object.entries(kinds)) {
    const have = rows.filter(Boolean);
    if (have.length < 3) continue;
    const d = have[0].length, X = rows.map(() => new Float64Array(d));
    for (let j = 0; j < d; j++) {
      const v = have.map(r => r[j]).filter(Number.isFinite);
      if (v.length < 3) continue;
      const m = mean(v), sd = Math.sqrt(mean(v.map(x => (x - m) ** 2)));
      if (!(sd > 1e-12)) continue;
      // A clip three spreads out is far out; one at thirty should not own the kernel.
      rows.forEach((r, i) => { if (r && Number.isFinite(r[j])) X[i][j] = scale ? Math.max(-3, Math.min(3, (r[j] - m) / sd)) : r[j] - m; });
    }
    const G = X.map(a => X.map(b => { let s = 0; for (let j = 0; j < d; j++) s += a[j] * b[j]; return s; }));
    const size = mean(G.map((g, i) => g[i]));
    if (!(size > 0)) continue;
    used.push(name);
    G.forEach((g, i) => g.forEach((v, k) => { K[i][k] += v / size; }));
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) K[i][k] = (used.length ? ((1 - own) * K[i][k]) / used.length : 0) + (i === k ? (used.length ? own : 1) : 0);
  return { K, used };
}

function cholesky(A) {
  const n = A.length, L = A.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(1e-12, s)) : s / L[j][j]; }
  return L;
}
const down = (L, b) => { const y = new Float64Array(b.length); for (let i = 0; i < b.length; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; } return y; };
const up = (L, y) => { const n = y.length, x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x; };

/**
 * Learn from `games` `[{ a, b, y }]` (clip numbers; y 1 when a was picked, 0
 * when b was, 0.5 for "can't choose"). Returns `ask(a, b)`: the chance a is
 * picked, the difference in liking behind it and how unsure that is, and
 * `teaches`, the expected information in bits from putting the pair to the
 * person (Houlsby and others 2011): high only where the model is unsure of the
 * liking, not where it is sure that the two are level.
 */
export function learn(K0, games, { spread = tasteWeights().spread } = {}) {
  const m = games.length, s2 = spread * spread, k = (a, b, c, d) => s2 * (K0[a][c] - K0[a][d] - K0[b][c] + K0[b][d]);
  const G = games.map(g => Float64Array.from(games, h => k(g.a, g.b, h.a, h.b)));
  let z = new Float64Array(m), grad = new Float64Array(m), w = new Float64Array(m), L = null;
  const at = () => { for (let i = 0; i < m; i++) { const p = sigmoid(z[i]); grad[i] = games[i].y - p; w[i] = Math.sqrt(Math.max(1e-9, p * (1 - p))); }
    L = cholesky(G.map((r, i) => Float64Array.from(r, (v, j) => w[i] * v * w[j] + (i === j ? 1 : 0)))); };
  for (let it = 0; it < 100 && m; it++) {
    at();
    const b = z.map((v, i) => w[i] * w[i] * v + grad[i]);
    const u = up(L, down(L, Float64Array.from({ length: m }, (_, i) => { let s = 0; for (let j = 0; j < m; j++) s += G[i][j] * b[j]; return w[i] * s; })));
    const alpha = b.map((v, i) => v - w[i] * u[i]);
    let big = 0;
    const next = Float64Array.from({ length: m }, (_, i) => { let s = 0; for (let j = 0; j < m; j++) s += G[i][j] * alpha[j]; big = Math.max(big, Math.abs(s - z[i])); return s; });
    z = next;
    if (big < 1e-8) break;
  }
  if (m) at();
  const H = p => (p <= 0 || p >= 1 ? 0 : -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)));
  return {
    ask(a, b) {
      const c = Float64Array.from(games, g => k(a, b, g.a, g.b));
      let diff = 0; for (let i = 0; i < m; i++) diff += c[i] * grad[i];
      let v = k(a, b, a, b);
      if (m) for (const x of down(L, c.map((q, i) => w[i] * q))) v -= x * x;
      v = Math.max(0, v);
      const p = sigmoid(diff / Math.sqrt(1 + (Math.PI * v) / 8));
      // The mean entropy of the answer over what the liking might be, by a plain sum across four spreads.
      let h = 0, t = 0; for (let q = -4; q <= 4; q += 0.25) { const g = Math.exp(-q * q / 2); h += g * H(sigmoid(diff + q * Math.sqrt(v))); t += g; }
      return { p, diff, sd: Math.sqrt(v), teaches: Math.max(0, H(p) - h / t) };
    },
  };
}

/** Every game guessed by a model that saw no pick of either entry. `entry[i]` is clip i's; `extra` games (another round's) are learned from too, on the same rule. */
export function leaveOut(K, games, entry, { extra = [], ...o } = {}) {
  return games.map(g => {
    const out = new Set([entry[g.a], entry[g.b]]), rest = [...games, ...extra].filter(h => !out.has(entry[h.a]) && !out.has(entry[h.b]));
    return { ...g, of: rest.length, ...learn(K, rest, o).ask(g.a, g.b) };
  });
}

/** How a set of guesses did: decided pairs right, and the mean surprise in bits a pair (a coin's is 1). */
export function guessScore(guesses) {
  const d = guesses.filter(g => g.y !== 0.5), bit = (y, p) => -(y * Math.log2(Math.max(1e-6, p)) + (1 - y) * Math.log2(Math.max(1e-6, 1 - p)));
  return { right: d.filter(g => g.p > 0.5 === (g.y > 0.5)).length, of: d.length, bits: guesses.length ? mean(guesses.map(g => bit(g.y, g.p))) : null };
}

/**
 * The next pairs to ask about: the most to learn first, no clip more than
 * `each` times, and each chosen as if the ones before it had been answered, so
 * ten questions are not one question ten ways. `ok(a, b)` rules pairs out.
 */
export function nextPairs(K, games, n, { count = 16, each = 2, ok = () => true, ...o } = {}) {
  const used = new Array(n).fill(0), out = [], done = new Set(games.map(g => [g.a, g.b].sort((x, y) => x - y).join())), known = [...games];
  while (out.length < count) {
    const m = learn(K, known, o);
    let best = null;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (used[a] >= each || used[b] >= each || done.has(`${a},${b}`) || !ok(a, b)) continue;
      const r = m.ask(a, b);
      if (!best || r.teaches > best.teaches) best = { a, b, ...r };
    }
    if (!best) break;
    out.push(best); used[best.a]++; used[best.b]++; done.add(`${best.a},${best.b}`);
    // "Can't choose" is the answer that moves the liking least and still says the pair has been asked.
    known.push({ a: best.a, b: best.b, y: 0.5 });
  }
  return out;
}

// ─── The command ─────────────────────────────────────────────────────────────

const USAGE = `reelreader taste --evidence <evidence.json | batch folder> <picks.json | marks.json> [more ...]
                 [--guess round/duels.json] [--next 16] [--without ENTRY,ENTRY] [--views views.json] [--out DIR]`;

/**
 * The evidence file as clip lists and kinds. `{ clips: { KEY: { entry,
 * movement: { speed: 2.1, … }, fingerprint: [ … ] } } }`: beside `entry`, an
 * object of numbers is a set of measures and a list is a fingerprint. Given
 * several files, a clip has what any of them says of it.
 */
export function readEvidence(files) {
  const clips = {};
  for (const f of files) for (const [k, c] of Object.entries(f.clips ?? {})) clips[k] = { ...clips[k], ...c };
  const keys = Object.keys(clips), kinds = {};
  if (keys.length < 3) throw new Error('taste: the evidence needs at least three clips');
  const names = [...new Set(keys.flatMap(k => Object.keys(clips[k]).filter(n => clips[k][n] && typeof clips[k][n] === 'object')))];
  for (const n of names) {
    const lists = keys.map(k => clips[k][n] ?? null), scale = !Array.isArray(lists.find(Boolean));
    const cols = scale ? [...new Set(lists.flatMap(l => Object.keys(l ?? {})))].filter(c => lists.some(l => Number.isFinite(l?.[c]))) : null;
    if (!scale && new Set(lists.filter(Boolean).map(l => l.length)).size > 1) throw new Error(`taste: the ${n} lists are not all the same length`);
    kinds[n] = { scale, rows: lists.map(l => (l ? (scale ? cols.map(c => (Number.isFinite(l[c]) ? l[c] : null)) : l) : null)) };
  }
  return { keys, entry: keys.map(k => clips[k].entry ?? k.replace(/--\d+$/, '')), kinds };
}

/** The movement read as measures (design.json `movement`): speeds in doublings, since 1 to 2% a second is as big a step as 10 to 20. */
export function movementMeasures(m) {
  if (!m?.liquid) return null;
  const L = m.liquid, two = x => (Number.isFinite(x) ? Math.log2(x + 0.25) : null);
  return { followed: L.followed, speed: two(L.speed), fast: two(L.fast), alive: L.alive, swirl: L.swirl, oneWay: L.oneWay, steady: L.steady, breath: L.breath,
    glide: m.camera?.glideShare ?? null, fresh: m.arrivals ? Math.sqrt(m.arrivals.fresh) : null, arrivals: m.arrivals?.perMin ?? null };
}

/** `--evidence` as a finished batch's folder: each clip's movement from its own design.json, named as the duels name it. */
function batchEvidence(dir) {
  const clips = {};
  for (const r of JSON.parse(fs.readFileSync(path.join(dir, 'batch.json'), 'utf8')).rows) {
    const f = path.join(dir, r.folder ?? r.key, 'design.json');
    if (!r.error && fs.existsSync(f)) clips[r.key] = { movement: movementMeasures(JSON.parse(fs.readFileSync(f, 'utf8')).movement) };
  }
  return { clips };
}

/** A pick as the model hears it, from 1 (A, by a lot) to 0 (B, by a lot). A slight preference, 2 or 4 of 5, is an answer that could have gone the other way one time in four. A pick from before the scale is a plain win. */
export const pickValue = (p, { slight = tasteWeights().slight } = {}) => (p.win === 'tie' ? 0.5 : p.win === 'a' ? (p.strength === 2 ? slight : 1) : p.strength === 4 ? 1 - slight : 0);

/** Picks and marks as games over the evidence's clips. A marks file `{ marks: { KEY: 4 } }` gives a game for every two of its clips marked differently: marks from two sittings are not on one scale, so files are never crossed. */
export function readGames(files, keys) {
  const at = new Map(keys.map((k, i) => [k, i])), games = [];
  let unknown = 0;
  const add = (a, b, y) => { if (at.has(a) && at.has(b)) games.push({ a: at.get(a), b: at.get(b), y }); else unknown++; };
  const duels = files.filter(f => !f.marks);
  if (duels.length) for (const p of gatherPicks(duels).picks) if (p.kind !== 'model' && !p.repeat) add(p.a, p.b, pickValue(p));
  for (const f of files) if (f.marks) {
    const m = Object.entries(f.marks);
    m.forEach(([a, x], i) => m.slice(i + 1).forEach(([b, y]) => { if (x !== y) add(a, b, x > y ? 1 : 0); }));
  }
  return { games, unknown };
}

/** Each clip's view, from the rounds that name one and then from a views file (by clip or by entry), which wins. */
export function viewsOf(keys, entry, rounds, views = {}) {
  const said = {};
  for (const f of rounds) for (const [k, c] of Object.entries(f.clips ?? {})) if (c.view) said[k] = c.view;
  return keys.map((k, i) => { const v = views[k] ?? views[entry[i]] ?? said[k]; return v ? String(v).toLowerCase() : ''; });
}

/** `reelreader taste …`: returns the exit code. */
export async function command(argv) {
  const o = { evidence: [], files: [], guess: '', next: 0, without: [], views: '', out: '' };
  try {
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i], value = () => { const v = argv[++i]; if (v == null || v.startsWith('--')) throw new Error(`taste: ${a} needs a value`); return v; };
      if (a === '--evidence') o.evidence.push(value());
      else if (a === '--guess') o.guess = value();
      else if (a === '--next') { o.next = Number(value()); if (!(o.next > 0)) throw new Error('taste: --next needs a number above 0'); }
      else if (a === '--without') o.without.push(...value().split(','));
      else if (a === '--views') o.views = value();
      else if (a === '--out') o.out = value();
      else if (a.startsWith('--')) throw new Error(`taste: unknown option ${a}\n${USAGE}`);
      else o.files.push(a);
    }
    if (!o.evidence.length || (!o.files.length && !o.next)) throw new Error(USAGE);
    const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    const { keys, entry, kinds } = readEvidence(o.evidence.map(f => (fs.statSync(f).isDirectory() ? batchEvidence(f) : read(f)))), files = o.files.map(read), told = readGames(files, keys), unknown = told.unknown;
    const view = viewsOf(keys, entry, [...files, ...(o.guess ? [read(o.guess)] : [])], o.views ? read(o.views) : {}), apart = (a, b) => viewsApart(view[a], view[b]);
    // A pick between a macro film and a whole plate is about the view, so it teaches nothing else (watchduel.mjs viewsApart).
    const games = told.games.filter(g => !apart(g.a, g.b)), crossed = told.games.length - games.length;
    const { K, used } = likeness(kinds, keys.length), out = path.resolve(o.out || '.'), say = [];
    if (!used.length) throw new Error('taste: nothing in the evidence tells the clips apart');
    say.push(`taste: ${games.length} pairs over ${keys.length} clips, from ${used.join(' and ')}${unknown ? `; ${unknown} pairs left out, their clips are not in the evidence` : ''}${crossed ? `; ${crossed} left out for setting different views against each other` : ''}`);
    if (games.length) {
      const s = guessScore(leaveOut(K, games, entry));
      say.push(`guessing pairs whose two entries it had never seen judged: ${s.right} of ${s.of} right, ${s.bits.toFixed(2)} bits a pair (a coin: ${Math.round(s.of / 2)} of ${s.of}, 1.00; under a coin's bits is better)`);
      if (s.bits >= 0.95) say.push('that is no better than a coin: do not sort anything by it yet');
    }
    fs.mkdirSync(out, { recursive: true });
    if (o.guess) {
      if (!games.length) throw new Error('taste: --guess needs picks to learn from');
      const round = read(o.guess), at = new Map(keys.map((k, i) => [k, i])), m = learn(K, games), missing = new Set();
      const picks = round.pairs.filter(p => !p.repeat).flatMap(p => {
        if (!at.has(p.a) || !at.has(p.b)) { for (const k of [p.a, p.b]) if (!at.has(k)) missing.add(k); return []; }
        const g = m.ask(at.get(p.a), at.get(p.b));
        return [{ pair: p.pair, a: p.a, b: p.b, win: g.p > 0.5 ? 'a' : 'b', chance: +g.p.toFixed(3), wow: [], why: [] }];
      });
      if (!picks.length) throw new Error('taste: none of that round\'s clips are in the evidence');
      const f = path.join(out, 'taste-picks.json');
      fs.writeFileSync(f, JSON.stringify({ reelreader: 'duels', title: round.title, judge: 'taste model', kind: 'model', learnedFrom: games.length, evidence: used, clips: round.clips, pairs: round.pairs, picks }, null, 1) + '\n');
      say.push(`${picks.length} pairs guessed: ${f} (score it beside the person's: reelreader duel --score picks.json ${path.basename(f)})${missing.size ? `; not in the evidence: ${[...missing].join(', ')}` : ''}`);
    }
    if (o.next) {
      const no = new Set(o.without), list = nextPairs(K, games, keys.length, { count: o.next, ok: (a, b) => entry[a] !== entry[b] && !apart(a, b) && !no.has(entry[a]) && !no.has(entry[b]) });
      if (!list.length) throw new Error('taste: no pairs left to ask about');
      const f = path.join(out, 'pairs.json');
      fs.writeFileSync(f, JSON.stringify({ pairs: list.map(p => ({ a: keys[p.a], b: keys[p.b], teaches: +p.teaches.toFixed(3) })) }, null, 1) + '\n');
      say.push(`${list.length} pairs that would teach it the most: ${f} (ask them: reelreader duel <folder of the clips> --plan ${path.basename(f)})`);
    }
    console.log(say.join('\n'));
    return 0;
  } catch (e) {
    console.error(/^(taste|duel|reelreader)/.test(e.message) ? e.message : `taste: ${e.message}`);
    return 2;
  }
}
