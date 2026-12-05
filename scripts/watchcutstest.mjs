#!/usr/bin/env node
/**
 * Hard cuts read the same at any sampling rate (PLAN R-121, scripts/watchcuts.mjs hardCuts),
 * and motion per second in design.json (motionPerSec).
 *
 *   node scripts/watchcutstest.mjs
 *
 * No video: the finder reads rows (time, motion, a 64-bin colour histogram), so the rows are
 * made here from a cut list known in seconds and sampled at 1, 2, 4 and 10 a second, the
 * rates watch.mjs picks for clips from ten minutes down to a minute and a half. Every shot has
 * its own colours and a little noise; the sample whose interval holds a cut takes the new
 * shot's colours and a jump in motion, as a real cut does. A two-sample blend puts half of
 * each shot in the first sample.
 *
 *   (a) at ten a second (every clip under a minute and a half) the new finder picks exactly
 *       the samples the old sample-counted one did, on a slow edit, a fast edit and blends:
 *       the calibrations on short clips (the self-test, the known-answer reels, the
 *       agreement in docs/agreement.md) all still hold;
 *   (b) an edit with quick shots (every third 1.0 to 1.9 s, the user's report) at one sample
 *       a second: the old finder threw away every cut one sample after another; the new one
 *       finds them;
 *   (c) at every rate the share of the edit's cuts found is within 10 points of what ten a
 *       second finds (the cut rate no longer follows the clip's length);
 *   (d) a two-sample blend is still one cut at every rate (the middle sample is a mix of its
 *       neighbours), and a quick shot between two others is not taken for one;
 *   (e) motionPerSec: a steady motion m at rate r reads m·r, cut, dissolve and title samples
 *       are left out, and no usable sample gives null.
 *
 * Mutant (tried by hand, 2026-12-05, turned (b) red: 94% at one a second): the refractory guard back to
 * `k - last < max(2, rate / 3)`.
 */

import { hardCuts, motionPerSec, WIN_S } from './watchcuts.mjs';

let failed = 0, total = 0;
const check = (name, ok, detail) => { total++; if (!ok) failed++; console.log(` ${ok ? 'ok  ' : 'FAIL'} ${name} — ${detail}`); };

// A small seeded generator, so every run makes the same rows.
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

/** A histogram for shot i: its mass on three bins of its own, plus noise. */
function shotHist(i, r) {
  const h = new Array(64).fill(0.2 / 61);
  for (const b of [(i * 7) % 64, (i * 7 + 3) % 64, (i * 7 + 5) % 64]) h[b] += 0.8 / 3;
  return h.map(v => Math.max(0, v + (r() - 0.5) * 0.004));
}

/** Rows at `rate` over `span` s for cuts at `times` (s); `blend` cuts spread over two samples. */
function makeRows({ times, span, rate, blend = [], seed = 1 }) {
  const r = rng(seed), rows = [], n = Math.floor(span * rate);
  const shotAt = t => times.filter(c => c <= t + 1e-9).length;
  const blendAt = new Set();
  for (let k = 0; k < n; k++) {
    const t = k / rate, t0 = (k - 1) / rate;
    const crossed = k > 0 && times.some(c => c > t0 + 1e-9 && c <= t + 1e-9);
    const i = shotAt(t);
    let hist = shotHist(i, r);
    let motion = 1 + r() * 0.8;
    if (crossed) {
      const c = times.find(c => c > t0 + 1e-9 && c <= t + 1e-9);
      if (blend.includes(c)) { const old = shotHist(i - 1, r); hist = hist.map((v, j) => (v + old[j]) / 2); blendAt.add(k + 1); }
      motion = 18 + r() * 6;
    } else if (blendAt.has(k)) motion = 9 + r() * 3;
    rows.push({ t, motion, hist, title: false });
  }
  return rows;
}

/** The finder as it was before R-121, counted in samples, for (a) and the before numbers. */
function oldCuts(rows, rate) {
  const n = rows.length, cuts = [];
  const median = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
  const change = rows.map((r, k) => (k ? r.hist.reduce((s, v, i) => s + Math.abs(v - rows[k - 1].hist[i]), 0) / 2 : 0));
  for (let k = 1; k < n; k++) {
    if (rows[k].title || rows[k - 1].title) continue;
    const lo = Math.max(1, k - 6, (cuts.at(-1) ?? 0) + 1), hi = Math.min(n, k + 7);
    const cB = median(change.slice(lo, k)), cA = median(change.slice(k + 1, hi));
    const mB = median(rows.slice(lo, k).map(r => r.motion)), mA = median(rows.slice(k + 1, hi).map(r => r.motion));
    const colours = change[k] > 0.25 && change[k] > 3 * Math.max(cB, cA) + 0.05;
    const picture = rows[k].motion > 8 && rows[k].motion > 4 * Math.max(mB, mA) + 1;
    if ((colours || picture) && rows[k].motion > 2 && !(cuts.length && k - cuts.at(-1) < Math.max(2, rate / 3))) cuts.push(k);
  }
  return cuts;
}

/** The share of true cuts (s) found: a picked sample at or up to one sample after each. */
// Matched one to one: a cut picked once cannot stand for two true cuts a sample apart.
const recall = (rows, picked, times, rate) => {
  const free = new Set(picked);
  let hit = 0;
  for (const c of times) { const k = [...free].find(k => rows[k].t >= c - 1e-9 && rows[k].t - c <= 1 / rate + 1e-9); if (k != null) { free.delete(k); hit++; } }
  return hit / times.length;
};
const fresh = rows => rows.map(r => ({ ...r }));

// A slow edit (shots of 3 to 8 s) and a fast one (1.0 to 2.4 s), each about two minutes.
const edit = (seed, min, max, span) => { const r = rng(seed), t = []; let x = 0.55; while ((x += min + r() * (max - min)) < span - 1) t.push(Math.round(x * 100) / 100); return t; };
const slow = edit(7, 3, 8, 120), fast = edit(11, 1.0, 2.4, 120);
const blends = [slow[2], slow[6]];

// ─── (a) ten a second reads as before ────────────────────────────────────────
{
  const sets = [{ name: 'slow', times: slow, blend: blends }, { name: 'fast', times: fast, blend: [] }];
  const same = sets.map(s => { const rows = makeRows({ ...s, span: 120, rate: 10 }); const a = oldCuts(fresh(rows), 10), b = hardCuts(fresh(rows), 10); return { name: s.name, ok: a.join() === b.join(), a: a.length, b: b.length }; });
  check(`(a) at 10 a second the cuts are the same samples as before (window ${WIN_S} s = 6 samples)`, same.every(x => x.ok), same.map(x => `${x.name} ${x.a} before, ${x.b} now`).join('; '));
}

// ─── (b), (c) quick shots inside an edit, at every rate ──────────────────────
// Shots of 3 to 6 s with every third one 1.0 to 1.9 s long: the user's "cuts 1.0-1.9 s
// apart". An edit whose every shot is shorter than two samples cannot be read by any outlier
// test (every sample changes), which is why the floor rate is two a second.
{
  const r = rng(13), quick = []; let x = 0.55, i = 0;
  while ((x += (++i % 3 ? 3 + r() * 3 : 1.0 + r() * 0.9)) < 119) quick.push(Math.round(x * 100) / 100);
  const at = {};
  for (const rate of [1, 2, 4, 10]) {
    const rows = makeRows({ times: quick, span: 120, rate, seed: 3 });
    at[rate] = { before: recall(rows, oldCuts(fresh(rows), rate), quick, rate), now: recall(rows, hardCuts(fresh(rows), rate), quick, rate) };
  }
  const pct = x => `${Math.round(x * 100)}%`;
  const line = Object.entries(at).map(([r, v]) => `${r}/s ${pct(v.before)} → ${pct(v.now)}`).join(', ');
  check(`(b) ${quick.length} cuts, every third shot 1.0-1.9 s, at 1 a second: more found than before, and at least 90%`, at[1].now > at[1].before && at[1].now >= 0.9, line);
  check('(c) at 1, 2 and 4 a second the share found is within 10 points of 10 a second', [1, 2, 4].every(r => Math.abs(at[r].now - at[10].now) <= 0.1), line);
}

// ─── (d) a two-sample blend is one cut ───────────────────────────────────────
{
  const out = [1, 2, 4, 10].map(rate => {
    const rows = makeRows({ times: [5.03, 12.03], span: 20, rate, blend: [5.03, 12.03], seed: 5 });
    return { rate, n: hardCuts(rows, rate).length };
  });
  check('(d) two blended cuts read as two cuts at 1, 2, 4 and 10 a second', out.every(x => x.n === 2), out.map(x => `${x.rate}/s ${x.n}`).join(', '));
}

// ─── (e) motion per second ───────────────────────────────────────────────────
{
  const rows = (rate, m) => Array.from({ length: 40 }, (_, k) => ({ t: k / rate, motion: m }));
  const a = motionPerSec(rows(4, 2.5), 4), b = motionPerSec(rows(10, 1), 10);
  const c = rows(4, 2); c[10].motion = 99; c[10].cut = true; c[11].motion = 99; c[11].fade = true; c[12].motion = 99; c[12].title = true;
  const cc = motionPerSec(c, 4);
  check('(e) steady motion m at rate r reads m·r: 2.5 at 4/s and 1 at 10/s both 10 per second', a.median === 10 && a.p90 === 10 && b.median === 10 && b.max === 10, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
  check('(e) cut, dissolve and title samples are left out', cc.max === 8, JSON.stringify(cc));
  check('(e) no usable sample: null', motionPerSec([{ t: 0, motion: 3 }], 4) === null, String(motionPerSec([{ t: 0, motion: 3 }], 4)));
}

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
