/**
 * Fit the report card to one person's own ratings (PLAN 47p-5, the public
 * form of 47x-15), and say how far to trust the fit.
 *
 * Why. The card's bands are the range each measure takes over two or three
 * real liquid light shows (REAL_SHOW_CARDS in watchcard.mjs): a canon's score
 * is a distance from those films. On anyone else's footage, or for anyone
 * whose taste is not those films, that is not a measure of what they like.
 * The owner asked (2026-11-27) that a person can rate their own clips and
 * have the tool learn from them, so the ratings page and this step ship with
 * the tool.
 *
 * What the fit is. The same card, with the bands taken from the clips this
 * person rated highest instead of from the real shows: a measure's band is
 * its range over their best clips, and a clip scores high on a canon when it
 * sits where their best clips sit. "Highest" is every clip rated 4 or 5 of 5
 * (on the 1-5 the rating page gives; any scale is read by its top fifth),
 * or the top third when fewer than two are. That is the card's own idea of a
 * good film (inside the range real good films take), with the person's good
 * films in place of the real shows, so nothing new is invented and every
 * line of the card still reads the same way. It was chosen over the obvious
 * alternative, a regression from measures to marks, because a regression on
 * ten to twenty clips with twenty-five measures fits anything, and its
 * weights would say nothing a person could read.
 *
 * How far to trust it. A fit always agrees with the clips it was fitted on,
 * so that agreement is printed but never relied on. The figure that counts
 * is leave-one-out: each clip scored by a fit made without it. Clips the
 * person marked "keep aside" on the rating page (`heldOut`) are never fitted
 * on and give a second, cleaner figure. The fit is used by later runs
 * (`used` in card-fit.json, read by loadFit) only when leave-one-out agreement
 * is at least USE_RHO over at least MIN_RATED clips: below that the
 * real-show card is no worse a guess, and it is at least calibrated on
 * something real.
 *
 * Groups (PLAN 47p-5j, 47x-18). The first real round (ChromaGlass, 19 clips,
 * 2026-11-28) rated seven cuts of real shows 3 to 4 and twelve of the app's
 * own takes 2 to 3. The real-show card agreed rho 0.59 over the nineteen, and
 * the fit could not help: every clip marked 4 was a real show, so its bands
 * were the real shows' again. Both figures were the card telling a real show
 * from a take; among the twelve takes alone the card agreed -0.05. So an
 * entry may carry a `group` (any word: "real show", "take", "phone"), and
 * when two groups or more are rated the fit takes its bands from the best of
 * each group (likedOf within the group: 4 and 5, or its top third), the
 * agreement is also read within each group (a rank correlation inside the
 * group, then the groups' mean weighted by clips), and that within figure is
 * the one `used` is decided on, since it is what ranks one take against
 * another. Clips with no group are one group of their own.
 *
 * Leads (47x-18). Which measures follow the marks, within the groups, each
 * with how often shuffled marks (shuffled inside each group, a fixed seed)
 * follow it as closely. Twenty-odd measures on a dozen clips will show one
 * or two strong ones by chance, so the step says how many to expect and
 * calls them leads: what to rate a round on purpose to test, not findings.
 */

import fs from 'node:fs';
import path from 'node:path';
import { REAL_SHOW_CARDS, cardMetrics, ratedRead, reportCard, spearman } from './watchcard.mjs';

export const MIN_RATED = 5;
export const USE_RHO = 0.3;
/** card-fit.json's layout: raised when a key changes meaning (1: groups, leads, p values). */
export const FIT_SCHEMA = 1;
/** Shuffles behind each p value: enough for p near 0.01 to be told from 0.05. */
export const DRAWS = 2000;
/** A group's agreement is read only over this many clips or more. */
export const MIN_GROUP = 3;

/** An entry's group, trimmed, or null when it has none. */
export function groupOf(entry) {
  const g = entry?.group;
  return typeof g === 'string' && g.trim() ? g.trim() : null;
}

/**
 * Ratings in the one shape the tool reads, an object keyed by clip. A list
 * of rows (what a database or a sheet exports: [{ key, overall, … }]) is
 * taken too, each row under its `key`; rows with no key are dropped and
 * counted. Anything else is no ratings.
 */
export function asRatings(x) {
  if (Array.isArray(x)) {
    const out = {};
    let dropped = 0;
    for (const row of x) {
      const key = row && typeof row === 'object' && typeof row.key === 'string' && row.key.trim() ? row.key.trim() : null;
      if (!key) { dropped++; continue; }
      const { key: _k, ...e } = row;
      out[key] = out[key] ? mergeRatings({ [key]: out[key] }, { [key]: e })[key] : e;
    }
    return Object.defineProperty(out, 'dropped', { value: dropped, enumerable: false });
  }
  return x && typeof x === 'object' ? x : {};
}

// A small seeded generator (mulberry32), so a p value is the same on every run.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rank agreement inside each group: Spearman's rho within every group of
 * MIN_GROUP clips or more whose marks, and measure, are not all one, and their mean
 * weighted by clips. `gs` null (or
 * one group) is the plain rho over all. Pairs with a null are left out.
 */
export function withinRho(xs, ys, gs = null) {
  const by = new Map();
  xs.forEach((x, i) => {
    if (x == null || ys[i] == null || !Number.isFinite(x) || !Number.isFinite(ys[i])) return;
    const g = gs ? (gs[i] ?? '') : '';
    if (!by.has(g)) by.set(g, { x: [], y: [] });
    by.get(g).x.push(x); by.get(g).y.push(ys[i]);
  });
  const groups = {};
  let sum = 0, n = 0;
  for (const [g, v] of by) {
    // A group whose marks (or whose measure) are all one says nothing about ranking inside it.
    if (v.x.length < MIN_GROUP || v.y.every(y => y === v.y[0]) || v.x.every(x => x === v.x[0])) continue;
    const rho = spearman(v.x, v.y);
    if (rho == null) continue;
    groups[g || '(no group)'] = { rho, n: v.x.length };
    sum += rho * v.x.length; n += v.x.length;
  }
  return n ? { rho: sum / n, n, groups } : null;
}

/**
 * How often marks shuffled inside their groups agree with `xs` as strongly
 * (by size, either sign when `twoSided`) as the real marks do. One more than
 * the hits over one more than the draws, so it is never 0.
 */
export function shuffledP(xs, ys, gs = null, { draws = DRAWS, seed = 1, twoSided = false } = {}) {
  const obs = withinRho(xs, ys, gs);
  if (!obs) return null;
  const rand = rng(seed), idx = new Map();
  ys.forEach((_, i) => { const g = gs ? (gs[i] ?? '') : ''; if (!idx.has(g)) idx.set(g, []); idx.get(g).push(i); });
  const size = r => (twoSided ? Math.abs(r) : r);
  let hits = 0;
  const sh = ys.slice();
  for (let d = 0; d < draws; d++) {
    for (const list of idx.values()) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const a = list[i], b = list[j];
        [sh[a], sh[b]] = [sh[b], sh[a]];
      }
    }
    const r = withinRho(xs, sh, gs);
    if (r && size(r.rho) >= size(obs.rho) - 1e-12) hits++;
  }
  return (hits + 1) / (draws + 1);
}

// The card's measures a lead is looked for in: every number cardMetrics gives.
const leadKeys = items => [...new Set(items.flatMap(x => Object.keys(x.m)))]
  .filter(k => items.filter(x => typeof x.m[k] === 'number' && Number.isFinite(x.m[k])).length >= MIN_RATED);

/**
 * The measures that follow the marks within the groups, strongest first,
 * each with its shuffled-marks p (two-sided). `expected`: how many of them
 * would reach p 0.05 with marks that mean nothing.
 */
export function marksLeads(items, { draws = DRAWS } = {}) {
  const keys = leadKeys(items), gs = items.map(x => x.group);
  const marks = items.map(x => x.overall);
  const all = [];
  keys.forEach((k, i) => {
    const xs = items.map(x => (typeof x.m[k] === 'number' && Number.isFinite(x.m[k]) ? x.m[k] : null));
    const r = withinRho(xs, marks, gs);
    if (!r || !Number.isFinite(r.rho)) return;
    all.push({ measure: k, rho: r.rho, n: r.n, p: shuffledP(xs, marks, gs, { draws, seed: 101 + i, twoSided: true }) });
  });
  all.sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho) || a.measure.localeCompare(b.measure));
  return { measures: all, tried: all.length, expected: Math.round(all.length * 0.05 * 10) / 10 };
}

/** A card's score in one number: the mean of its graded canons, null when none is graded. */
export function cardScore(card) {
  const g = (card?.canons ?? []).filter(c => c.score != null && Number.isFinite(c.score));
  return g.length ? g.reduce((a, c) => a + c.score, 0) / g.length : null;
}

const CANONS = { Unity: 'unity', Complexity: 'complexity', Intensity: 'intensity', Arc: 'arc', Surprise: 'surprise', 'Music fit': 'musicFit', Restraint: 'restraint' };

/** The clips a fit is made from: rated 4 or more on 1-5 (the top fifth of the scale in use), or the top third. */
export function likedOf(items) {
  if (!items.length) return [];
  const top = Math.max(...items.map(x => x.overall)), bottom = Math.min(...items.map(x => x.overall));
  const scaleTop = top <= 5 ? 5 : top <= 10 ? 10 : top;
  const bar = scaleTop === 5 ? 4 : scaleTop * 0.8;
  let liked = items.filter(x => x.overall >= bar);
  if (liked.length < 2) liked = [...items].sort((a, b) => b.overall - a.overall).slice(0, Math.max(2, Math.ceil(items.length / 3)));
  if (top === bottom) return [];
  return liked;
}

/** likedOf inside each group when two groups or more are rated (47p-5j), else likedOf over all. */
export function likedOfGroups(items) {
  const groups = [...new Set(items.map(x => x.group ?? null))];
  if (groups.length < 2) return likedOf(items);
  // A group marked all one way is liked whole when that mark clears the bar
  // over every clip (all real shows marked 4 are good films), else not at all.
  const top = Math.max(...items.map(x => x.overall));
  const bar = top <= 5 ? 4 : (top <= 10 ? 10 : top) * 0.8;
  return groups.flatMap(g => {
    const in_ = items.filter(x => (x.group ?? null) === g);
    if (in_.every(x => x.overall === in_[0].overall)) return in_[0].overall >= bar ? in_ : [];
    return likedOf(in_);
  });
}

const calOf = liked => liked.map(x => ({ name: x.key, ...x.m }));

/**
 * Merge rating files: an entry from a later file replaces the earlier one's
 * marks where it has them (newer `updatedAt` wins when both carry one), and
 * the moment notes of both are kept, once each. So a person who rates half a
 * batch on a phone and half on a laptop loses neither half.
 */
export function mergeRatings(...sets) {
  const out = {};
  for (const set of sets) {
    if (!set || typeof set !== 'object') continue;
    for (const [k, e] of Object.entries(set)) {
      if (!e || typeof e !== 'object') continue;
      const old = out[k];
      if (!old) { out[k] = { ...e }; continue; }
      const newer = !(old.updatedAt && e.updatedAt && e.updatedAt < old.updatedAt);
      const merged = newer ? { ...old, ...e } : { ...e, ...old };
      const seen = new Set(), moments = [];
      for (const m of [...(old.moments ?? []), ...(e.moments ?? [])]) {
        const id = `${Number(m.t).toFixed(1)}|${m.note}`;
        if (!seen.has(id)) { seen.add(id); moments.push(m); }
      }
      if (moments.length) merged.moments = moments.sort((a, b) => a.t - b.t);
      out[k] = merged;
    }
  }
  return out;
}

/**
 * Fit the card to `ratings` (the ratings.json object). Each entry needs a
 * numeric `overall` and a read the card can grade (a kept clip's design.json,
 * or the `read` the rating page stores). Returns the fit, its agreement and
 * the lines to print; nothing is written (writeFit does that).
 */
export function refit(input, { libDirs = [], draws = DRAWS } = {}) {
  const ratings = asRatings(input);
  const all = [];
  for (const [key, e] of Object.entries(ratings)) {
    if (!e || typeof e !== 'object' || typeof e.overall !== 'number' || !Number.isFinite(e.overall)) continue;
    const read = ratedRead(key, ratings, libDirs);
    if (!read) continue;
    all.push({ key, overall: e.overall, entry: e, held: !!e.heldOut, group: groupOf(e), m: cardMetrics(read) });
  }
  const train = all.filter(x => !x.held), held = all.filter(x => x.held);
  const unread = Object.keys(ratings).filter(k => typeof ratings[k]?.overall === 'number' && !all.some(x => x.key === k));
  if (train.length < MIN_RATED) {
    return { ok: false, n: train.length, lines: [`Refit needs at least ${MIN_RATED} rated clips with a read (have ${train.length}${unread.length ? `; ${unread.length} rated without one: ${unread.slice(0, 5).join(', ')}` : ''}). Rate more, then run it again.`] };
  }
  const groupNames = [...new Set(train.map(x => x.group ?? null))];
  const grouped = groupNames.length >= 2;
  const liked = likedOfGroups(train);
  if (!liked.length) return { ok: false, n: train.length, lines: ['Every clip has the same mark, so there is nothing to fit: rate the ones you like and dislike apart.'] };
  const cal = calOf(liked);
  const scoreWith = (m, c) => cardScore(reportCard(m, { cal: c }));
  const rhoOf = (xs, ys) => {
    const p = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => x != null && y != null);
    return p.length >= 3 ? { rho: spearman(p.map(q => q[0]), p.map(q => q[1])), n: p.length } : null;
  };
  const inSample = rhoOf(train.map(x => scoreWith(x.m, cal)), train.map(x => x.overall));
  const marks = train.map(x => x.overall), gs = grouped ? train.map(x => x.group ?? '') : null;
  const looScores = train.map(x => {
    const rest = likedOfGroups(train.filter(y => y !== x));
    return rest.length ? scoreWith(x.m, calOf(rest)) : null;
  });
  const loo = rhoOf(looScores, marks);
  const heldOut = held.length ? rhoOf(held.map(x => scoreWith(x.m, cal)), held.map(x => x.overall)) : null;
  const stockScores = train.map(x => scoreWith(x.m, REAL_SHOW_CARDS));
  const stock = rhoOf(stockScores, marks);
  if (stock) stock.p = shuffledP(stockScores, marks, null, { draws, seed: 7 });
  // Within the groups: the figures that rank one take against another.
  const within = grouped ? { leaveOneOut: withinRho(looScores, marks, gs), stock: withinRho(stockScores, marks, gs) } : null;
  if (within?.stock) within.stock.p = shuffledP(stockScores, marks, gs, { draws, seed: 11 });
  const leads = marksLeads(train, { draws });
  const canons = {};
  for (const [name, key] of Object.entries(CANONS)) {
    const rated = train.filter(x => typeof x.entry[key] === 'number');
    if (rated.length < 3) continue;
    const cards = rated.map(x => reportCard(x.m, { cal }).canons.find(c => c.name === name)?.score ?? null);
    const r = rhoOf(cards, rated.map(x => x.entry[key]));
    if (r) canons[name] = r;
  }
  const trust = grouped ? within.leaveOneOut : loo;
  const used = !!trust && trust.rho >= USE_RHO;
  const pct = p => (p < 0.001 ? 'under 0.1%' : `${(100 * p).toFixed(1)}%`);
  const pOf = p => (p == null ? '' : `, shuffled marks match it in ${pct(p)} of draws`);
  const f2 = r => (r ? `rho ${r.rho.toFixed(2)} over ${r.n}${pOf(r.p)}` : 'too few clips');
  const perGroup = r => (r ? Object.entries(r.groups).map(([g, v]) => `${g} ${v.rho.toFixed(2)} over ${v.n}`).join(', ') : '');
  const fw = r => (r ? `rho ${r.rho.toFixed(2)} over ${r.n} (${perGroup(r)})${pOf(r.p)}` : `too few clips (a group needs ${MIN_GROUP})`);
  const byGroup = grouped ? groupNames.map(g => `${g ?? 'no group'}: ${liked.filter(x => (x.group ?? null) === g).map(x => x.key).join(', ') || 'none (one mark for all)'}`).join('; ') : '';
  const leadLines = leads.measures.length ? [
    `Measures that follow your marks${grouped ? ' within each group' : ''} (leads to test with a round rated on purpose, not findings: of ${leads.tried} measures about ${leads.expected} reach p 0.05 by chance):`,
    ...leads.measures.slice(0, 5).map(l => `  - ${l.measure} ${l.rho >= 0 ? '+' : ''}${l.rho.toFixed(2)} over ${l.n} (shuffled marks match it in ${pct(l.p)} of draws)`),
  ] : [];
  const lines = [
    grouped
      ? `Fitted the card to ${train.length} rated clips in ${groupNames.length} groups: bands from the clips you rated highest in each (${byGroup}).`
      : `Fitted the card to ${train.length} rated clips: bands from the ${liked.length} you rated highest (${liked.map(x => x.key).join(', ')}).`,
    ...(grouped ? [
      `- within each group, on clips left out of the fit (the figure to trust: it ranks one clip of a group against another): ${fw(within.leaveOneOut)}`,
      `- the real-show card within each group, before the fit: ${fw(within.stock)}`,
    ] : []),
    `- on clips left out of the fit, one at a time${grouped ? ', all groups together (rewards telling the groups apart)' : ' (the figure to trust)'}: ${f2(loo)}`,
    ...(held.length ? [`- on the ${held.length} clips you kept aside: ${f2(heldOut)}`] : ['- no clips kept aside: mark three or four "keep aside" on the rating page for a second check']),
    `- on the clips it was fitted on (always flatters a fit): ${f2(inSample)}`,
    `- the real-show card on the same clips, before the fit: ${f2(stock)}`,
    ...Object.entries(canons).map(([n, r]) => `- ${n} against your ${n} marks: ${f2(r)}`),
    ...leadLines,
    used
      ? `Later runs grade with these bands (left-out agreement${grouped ? ' within the groups' : ''} ${trust.rho.toFixed(2)} >= ${USE_RHO}), on any footage, and say so on the card.`
      : `Not used: on clips it was not fitted on it agrees${grouped ? ' within the groups' : ''} ${trust ? `only ${trust.rho.toFixed(2)}` : 'on too few'} (needs ${USE_RHO}), no better a guess than the real-show card. Rate more clips${grouped ? ' in each group' : ''}, spread from bad to good, and refit.`,
    ...(unread.length ? [`- ${unread.length} rated clips had no read and were left out: ${unread.slice(0, 5).join(', ')}${unread.length > 5 ? ', …' : ''}`] : []),
  ];
  const groups = grouped ? Object.fromEntries(groupNames.map(g => [g ?? '(no group)', { n: train.filter(x => (x.group ?? null) === g).length, liked: liked.filter(x => (x.group ?? null) === g).map(x => x.key) }])) : null;
  return { ok: true, n: train.length, liked: liked.map(x => x.key), cal, used, agreement: { leaveOneOut: loo, heldOut, inSample, stock, canons, within }, groups, leads, lines };
}

/**
 * Write card-fit.json into `dir` (beside ratings.json), where later runs read
 * it and where another program finds every figure the step printed: `schema`
 * (FIT_SCHEMA), `n`, `liked`, `used`, `agreement` (leaveOneOut, heldOut,
 * inSample, stock with its p, canons, and `within` when grouped), `groups`,
 * `leads` and `cal`.
 */
export function writeFit(fit, dir) {
  const f = path.join(dir, 'card-fit.json');
  fs.writeFileSync(f, JSON.stringify({ schema: FIT_SCHEMA, fittedAt: new Date().toISOString(), n: fit.n, liked: fit.liked, used: fit.used, agreement: fit.agreement, groups: fit.groups ?? null, leads: fit.leads ?? null, cal: fit.cal }, null, 1) + '\n');
  return f;
}
