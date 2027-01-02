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

import { hardCuts, findDissolves, motionPerSec, thumb, mixFit, WIN_S } from './watchcuts.mjs';
import { knownTexture } from './watchknown.mjs';
import { blobTake } from './watchreadtest.mjs';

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

// ─── helpers for made frames (watchknown textures at watch.mjs's 320×180) ───
const FW = 320, FH = 180, FRATE = 10, TW_ = 1600, TH_ = 1000;
function softBin(hist, r, g, b) {
  const at = v => { const p = Math.max(0, Math.min(3, (v - 32) / 64)), lo = Math.min(2, Math.floor(p)); return [lo, p - lo]; };
  const [r0, rf] = at(r), [g0, gf] = at(g), [b0, bf] = at(b);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
    const w = (i ? rf : 1 - rf) * (j ? gf : 1 - gf) * (k ? bf : 1 - bf);
    if (w) hist[(r0 + i) * 16 + (g0 + j) * 4 + b0 + k] += w;
  }
}
const texCache = new Map();
const getTex = seed => (texCache.has(seed) ? texCache.get(seed) : (texCache.set(seed, knownTexture(seed)), texCache.get(seed)));
function renderTex(tex, { cx = TW_ / 2, cy = TH_ / 2, tint = [1, 1, 1], gain = 1 }, out) {
  for (let y = 0; y < FH; y++) {
    const sy = Math.max(0, Math.min(TH_ - 1, Math.round(cy + (y - FH / 2))));
    for (let x = 0; x < FW; x++) {
      const sx = Math.max(0, Math.min(TW_ - 1, Math.round(cx + (x - FW / 2))));
      const p = (sy * TW_ + sx) * 3, q = (y * FW + x) * 3;
      for (let c = 0; c < 3; c++) out[q + c] = Math.max(0, Math.min(255, Math.round(tex[p + c] * gain * tint[c])));
    }
  }
  return out;
}
const bounce = (x, lo, hi) => { const sp = hi - lo; const p = ((x - lo) % (2 * sp) + 2 * sp) % (2 * sp); return lo + (p <= sp ? p : 2 * sp - p); };
const mixBuf = (a, b, u) => { const o = Buffer.alloc(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.round(a[i] * (1 - u) + b[i] * u); return o; };
const blackBuf = (out, val = 0) => { out.fill(val); return out; };
function buildRowsThumbs(frameFn, nSamples, titleAt = () => false) {
  const rows = [], thumbs = [], N = FW * FH;
  let prevLum = null, prevTitle = false;
  for (let k = 0; k < nSamples; k++) {
    const px = frameFn(k, k / FRATE);
    const title = titleAt(k, k / FRATE);
    const cur = new Float32Array(N), hist = new Float32Array(64);
    let lum = 0, dark = 0, diff = 0;
    for (let i = 0, p = 0; p < N; i += 3, p++) {
      const Y = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      cur[p] = Y; lum += Y;
      if (Y < 0.1) dark++;
      if (prevLum) diff += Math.abs(Y - prevLum[p]);
      softBin(hist, px[i], px[i + 1], px[i + 2]);
    }
    const sameShot = prevLum && !title && !prevTitle;
    rows.push({ t: k / FRATE, lum: lum / N, dark: dark / N, motion: sameShot ? (diff / N) * 100 : 0, hist: hist.map(v => v / N), title });
    thumbs.push(thumb(cur, FW, FH));
    prevLum = cur; prevTitle = title;
  }
  return { rows, thumbs };
}

/** The dissolve finder as it was before R-84 (thumbnail raised-run only), for before numbers. */
function oldDissolves({ thumbs, cuts = [], rate, rejected = null }) {
  const n = thumbs.length;
  if (n < 6) return [];
  const tdiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return (s / a.length) * 100; };
  const med = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
  const d = [0];
  for (let k = 1; k < n; k++) d.push(tdiff(thumbs[k], thumbs[k - 1]));
  const W = Math.max(3, Math.round(3 * rate));
  const base = d.map((_, k) => med(d.slice(Math.max(1, k - W), k + W + 1)));
  const raised = d.map((v, k) => k > 0 && v > 1.6 * base[k] + 0.3);
  const runs = [];
  for (let k = 1; k < n; k++) {
    if (!raised[k]) continue;
    let e = k;
    while (e + 1 < n && (raised[e + 1] || (e + 2 < n && raised[e + 2]))) e += raised[e + 1] ? 1 : 2;
    runs.push([k, e]); k = e;
  }
  const near = Math.max(1, Math.round(rate / 3)), W3 = Math.round(3 * rate), out = [];
  for (const [s, e] of runs) {
    const from = s - 1, to = e, L = to - from;
    const no = why => rejected?.push({ from, to, why });
    if (L < 2) { no('len'); continue; }
    if (cuts.some(c => c >= from - near && c <= to + near)) { no('cut'); continue; }
    const gap = tdiff(thumbs[from], thumbs[to]);
    const sides = [];
    if (from - L >= 0) sides.push(tdiff(thumbs[from], thumbs[from - L]));
    if (to + L < n) sides.push(tdiff(thumbs[to], thumbs[to + L]));
    if (!sides.length) { no('len'); continue; }
    if (!(gap > 4 && gap > 2.5 * Math.max(...sides))) { no('gap'); continue; }
    const fits = [];
    for (let j = from + 1; j < to; j++) fits.push(mixFit(thumbs[j], thumbs[from], thumbs[to]));
    const left = fits.reduce((a, f) => a + f.left, 0) / fits.length;
    if (!(left < 0.1)) { no('mix'); continue; }
    let seen = Infinity;
    for (let j = Math.max(0, from - W3); j < from; j++) seen = Math.min(seen, tdiff(thumbs[to], thumbs[j]));
    for (let j = to + 1; j <= Math.min(n - 1, to + W3); j++) seen = Math.min(seen, tdiff(thumbs[from], thumbs[j]));
    if (!(seen > 0.5 * gap)) { no('revisit'); continue; }
    out.push({ from, to, mid: Math.round((from + to) / 2), gap, inside: Math.max(...sides), left });
  }
  return out;
}

// Grade hard cuts and dissolves one-to-one against truth (0.25 s slack on
// hard cuts, anywhere inside the span ±0.25 s on dissolves, as watchagree.mjs).
function scoreJoins(cuts, dissolves, rows, truth) {
  const found = [
    ...cuts.map(k => ({ kind: 'cut', t: rows[k].t })),
    ...dissolves.map(d => ({ kind: 'dissolve', t: rows[d.mid].t, from: rows[d.from].t, to: rows[d.to].t })),
  ].sort((a, b) => a.t - b.t);
  const used = new Set(), missed = [], wrongKind = [];
  let tp = 0;
  for (const tr of truth) {
    const hit = tr.kind === 'cut'
      ? found.findIndex((f, i) => !used.has(i) && Math.abs(f.t - tr.t) <= 0.25)
      : found.findIndex((f, i) => !used.has(i) && f.t >= tr.from - 0.25 && f.t <= tr.to + 0.25);
    if (hit >= 0) {
      used.add(hit); tp++;
      if (tr.kind === 'dissolve' && found[hit].kind === 'cut') wrongKind.push({ tr, f: found[hit] });
    } else missed.push(tr);
  }
  const extra = found.filter((_, i) => !used.has(i));
  const fp = extra.length, fn = missed.length;
  return { tp, fp, fn, P: tp / Math.max(1, tp + fp), R: tp / Math.max(1, truth.length), missed, wrongKind, extra };
}

// ─── (f) dissolve rejection steps (len, cut, gap, mix, revisit) ─────────────
{
  const mk = (v) => new Float32Array(32 * 18).fill(v);
  const lenThumbs = Array.from({ length: 20 }, (_, k) => mk(k < 10 ? 0.2 : 0.6));
  const cutThumbs = Array.from({ length: 20 }, (_, k) => mk(k < 8 ? 0.2 : k >= 12 ? 0.6 : 0.2 + 0.4 * (k - 8) / 4));
  const gapThumbs = Array.from({ length: 20 }, (_, k) => mk(k < 8 ? 0.2 : k >= 12 ? 0.22 : 0.2 + 0.02 * (k - 8) / 4));
  const rejStep = (thumbs, cuts = []) => { const rej = []; findDissolves({ thumbs, cuts, rate: FRATE, rejected: rej }); return rej.map(r => r.why); };
  const t1 = getTex(501), t2 = getTex(502);
  const buf = Buffer.alloc(FW * FH * 3);
  const rampThumbs = buildRowsThumbs(k => renderTex(t1, { gain: 0.4 + 0.9 * Math.max(0, Math.min(1, (k - 20) / 10)) }, buf), 50).thumbs;
  const dimThumbs = buildRowsThumbs(k => { const e = u => Math.max(0, Math.min(1, u)); return renderTex(t1, { gain: 1 - 0.55 * (e((k - 20) / 10) - e((k - 42) / 10)) }, buf); }, 75).thumbs;
  const mixRej = rejStep(rampThumbs), revRej = rejStep(dimThumbs);
  const lenRej = rejStep(lenThumbs), cutRej = rejStep(cutThumbs, [10]), gapRej = rejStep(gapThumbs);
  // Also make a 2-sample bump that clears gapMin (4%) on a gentle base so `gap` fires (gapOver = 2.5):
  const gap2 = Array.from({ length: 20 }, (_, k) => mk(k < 8 ? 0.2 : k < 10 ? 0.2 + 0.015 * (k - 7) : k < 12 ? 0.24 + 0.03 * (k - 9) : 0.30));
  const gap2Rej = rejStep(gap2);
  const allSteps = { len: lenRej, cut: cutRej, gap: [...gapRej, ...gap2Rej], mix: mixRej, revisit: revRej };
  console.log(`     dissolve steps: ${Object.entries(allSteps).map(([s, v]) => `${s}=[${[...new Set(v)].join(',') || 'none'}]`).join(' ')}`);
  check('(f) findDissolves turns down each case at its own step (len, cut, mix, revisit)',
    lenRej.includes('len') && cutRej.includes('cut') && mixRej.includes('mix') && revRej.includes('revisit'),
    Object.entries(allSteps).map(([s, v]) => `${s}:${v.join('/') || 'none'}`).join(', '));
  // And a moving dissolve (slow pan, same tex cache) shows which step stopped it before R-84:
  const mA = Buffer.alloc(FW * FH * 3), mB = Buffer.alloc(FW * FH * 3);
  const movBuild = (d, spd, sd1, sd2) => {
    const a = getTex(sd1), b = getTex(sd2), L = Math.round(d * FRATE), start = 35, end = start + L;
    return buildRowsThumbs(k => {
      renderTex(a, { cx: 600 + k * spd, tint: [1.15, 0.85, 0.7] }, mA);
      renderTex(b, { cx: 600 + k * spd, tint: [0.7, 0.9, 1.2] }, mB);
      const u = Math.max(0, Math.min(1, (k - start) / L));
      return u <= 0 ? Buffer.from(mA) : u >= 1 ? Buffer.from(mB) : mixBuf(mA, mB, u);
    }, 80);
  };
  const diagDis = [];
  for (const [d, spd, s1, s2] of [[0.5, 0, 601, 602], [1.0, 0, 603, 604], [1.5, 0, 605, 606], [0.5, 3, 611, 612], [1.0, 3, 613, 614], [1.5, 3, 615, 616]]) {
    const { rows, thumbs } = movBuild(d, spd, s1, s2);
    const oldR = [], oldC = oldCuts(fresh(rows), FRATE), oldD = oldDissolves({ thumbs, cuts: oldC, rate: FRATE, rejected: oldR });
    const newR = [], newC = hardCuts(fresh(rows), FRATE, { thumbs }), newD = findDissolves({ thumbs, cuts: newC, rate: FRATE, rejected: newR, rows });
    const whyOld = oldD.length ? 'ok' : oldC.length ? `hard-cut@${rows[oldC[0]].t.toFixed(1)}` : oldR.map(x => x.why).join('/') || 'no-raised-run';
    const whyNew = newD.length ? 'ok' : newC.length ? `hard-cut@${rows[newC[0]].t.toFixed(1)}` : newR.map(x => x.why).join('/') || 'no-raised-run';
    diagDis.push(`${d}s/spd${spd}: ${whyOld}→${whyNew}`);
  }
  console.log(`     dissolve diagnostic (old→new): ${diagDis.join('; ')}`);
  check('(f) all 6 calm and moving dissolves (0.5, 1.0, 1.5 s) are found without hard-cut fires',
    diagDis.every(s => s.endsWith('→ok')), diagDis.join(', '));
  // Explicit test that a 0.5 s dissolve between two textures is NOT turned into a hard cut:
  const { rows: r05, thumbs: th05 } = movBuild(0.5, 3, 611, 612);
  check('(f) a 0.5 s moving dissolve produces no hard cut inside its span', hardCuts(fresh(r05), FRATE, { thumbs: th05 }).length === 0, `cuts=${hardCuts(fresh(r05), FRATE, { thumbs: th05 }).join(',') || 'none'}`);
  // And the t1/t2 unused silence:
  void t2;
}

// ─── (g) 48-join seeded made reel (watchknown textures + blobTake) ──────────
{
  const rr = rng(42);
  const tints = [
    [1.25, 0.65, 0.55], [0.55, 0.85, 1.3], [0.65, 1.25, 0.7], [1.3, 1.1, 0.5],
    [1.1, 0.55, 1.25], [0.5, 1.15, 1.15],
  ];
  const pickTint = avoid => { let c; do { c = tints[Math.floor(rr() * tints.length)]; } while (avoid && c === avoid); return c; };
  const WARM = [[230, 90, 20], [200, 20, 120], [240, 200, 40]], COOL = [[20, 160, 200], [40, 200, 90], [90, 60, 220]];
  const shots = [];
  let sd = 100;
  const add = ({ secs = 2.0, kind = 'hard', speed = 0, join = 'cut', label = '', tint = null, gain = 1, black = false, title = false, blob = null, bars = false }) => {
    const prevTint = shots.at(-1)?.tint;
    const tex = black || blob ? null : getTex(sd++);
    const tn = tint ?? pickTint(prevTint);
    const ang = rr() * 2 * Math.PI;
    shots.push({ secs, kind, tex, blob, tint: tn, gain, vx: speed * Math.cos(ang), vy: speed * Math.sin(ang), join, label, black, title, bars });
  };
  add({ secs: 2.0 });
  // 10 calm→calm hard cuts
  for (let i = 0; i < 10; i++) add({ secs: 1.8 + rr() * 0.4, label: `hard-${i}` });
  // 6 calm→fast, 4 fast→fast, 6 out-of-fast (some same tint to stress motion/fast rule)
  for (let i = 0; i < 6; i++) {
    const pt = shots.at(-1).tint;
    add({ secs: 1.8, speed: 25 + rr() * 20, tint: i < 4 ? pt : null, label: `into-fast-${i}` });
    if (i < 4) add({ secs: 1.8, speed: 25 + rr() * 20, tint: i < 2 ? pt : null, label: `fast-fast-${i}` });
    add({ secs: 1.8, tint: i < 3 ? pt : null, label: `out-fast-${i}` });
  }
  // 8 cuts to/from black: bright, dim, fast, and black title card (motion 0)
  add({ secs: 1.6, black: true, label: 'bright-to-black' });
  add({ secs: 1.8, label: 'black-to-bright' });
  add({ secs: 1.8, gain: 0.10, label: 'to-dim' });
  add({ secs: 1.6, black: true, label: 'dim-to-black' });
  add({ secs: 1.8, gain: 0.10, label: 'black-to-dim' });
  add({ secs: 1.8, speed: 30, label: 'fast-before-black' });
  add({ secs: 1.6, black: true, label: 'fast-to-black' });
  add({ secs: 1.8, speed: 30, label: 'black-to-fast' });
  add({ secs: 1.8, label: 'before-black-title' });
  add({ secs: 1.6, black: true, title: true, label: 'bright-to-black-title' });
  add({ secs: 1.8, label: 'black-title-to-bright' });
  // 16 dissolves: 0.5, 1.0, 1.5 s (calm, moving, same-tint moving, into/out of fast, liquid blobs)
  const disSpecs = [
    { d: 0.5, s: 0, l: 'dis-0.5-calm-a' }, { d: 0.5, s: 0, l: 'dis-0.5-calm-b' },
    { d: 1.0, s: 0, l: 'dis-1.0-calm-a' }, { d: 1.0, s: 0, l: 'dis-1.0-calm-b' },
    { d: 1.5, s: 0, l: 'dis-1.5-calm-a' }, { d: 1.5, s: 0, l: 'dis-1.5-calm-b' },
    { d: 0.5, s: 3, l: 'dis-0.5-mov-a' }, { d: 0.5, s: 6, l: 'dis-0.5-mov-b' },
    { d: 1.0, s: 3, l: 'dis-1.0-mov-a' }, { d: 1.0, s: 6, l: 'dis-1.0-mov-b' },
    { d: 1.5, s: 3, l: 'dis-1.5-mov-a' }, { d: 1.5, s: 6, l: 'dis-1.5-mov-b' },
    { d: 1.0, s: 6, sameTint: true, l: 'dis-1.0-mov-sametint' },
    { d: 1.0, s: 0, l: 'dis-1.0-out-mov' },
    { d: 1.0, blob: blobTake(1, WARM, 0.4, FW, FH), l: 'dis-1.0-blob-a' },
    { d: 1.5, blob: blobTake(4, COOL, 0.4, FW, FH), l: 'dis-1.5-blob-b' },
  ];
  for (const sp of disSpecs) add({ secs: 3.0, speed: sp.s, blob: sp.blob ?? null, tint: sp.sameTint ? shots.at(-1).tint : null, join: { dissolve: sp.d }, label: sp.l });
  // Fast-edit dissolves 1.8 to 4 s apart from neighbouring cuts, blacks and each
  // other (testing bounded revisit/inside windows and letterboxed layouts).
  add({ secs: 1.8, label: 'tight-cut-before-dis' });
  add({ secs: 2.2, join: { dissolve: 0.5 }, label: 'dis-0.5-after-cut' });
  add({ secs: 0.8, black: true, label: 'tight-to-black' });
  add({ secs: 2.0, label: 'tight-from-black' });
  add({ secs: 2.5, speed: 3, join: { dissolve: 1.0 }, label: 'dis-1.0-after-black' });
  add({ secs: 3.8, speed: 3, join: { dissolve: 1.5 }, label: 'dis-1.5-after-dis' });
  add({ secs: 2.0, bars: true, tint: [1.3, 0.7, 0.55], label: 'letterbox-cut' });
  add({ secs: 2.2, bars: true, tint: [0.55, 0.85, 1.35], join: { dissolve: 0.5 }, label: 'dis-0.5-letterbox' });
  add({ secs: 2.0, label: 'tight-cut-after-dis' });
  const starts = [0];
  for (const s of shots) starts.push(starts.at(-1) + Math.round(s.secs * FRATE));
  const truth = [];
  for (let i = 1; i < shots.length; i++) {
    const s = shots[i];
    if (s.join === 'cut') truth.push({ kind: 'cut', t: starts[i] / FRATE, label: s.label });
    else truth.push({ kind: 'dissolve', from: starts[i] / FRATE - s.join.dissolve / 2, to: starts[i] / FRATE + s.join.dissolve / 2, label: s.label });
  }
  const bA = Buffer.alloc(FW * FH * 3), bB = Buffer.alloc(FW * FH * 3);
  const drawShot = (s, dt, out) => {
    if (s.black) {
      blackBuf(out, s.title ? 2 : 0);
      if (s.title) for (let y = 70; y < 110; y += 8) for (let x = 80; x < 240; x += 6) { const p = (y * FW + x) * 3; out[p] = out[p + 1] = out[p + 2] = 220; }
      return out;
    }
    if (s.blob) { s.blob(Math.max(0, dt) * 3).copy(out); return out; }
    const cx = bounce(TW_ / 2 + s.vx * dt, FW / 2 + 20, TW_ - FW / 2 - 20);
    const cy = bounce(TH_ / 2 + s.vy * dt, FH / 2 + 20, TH_ - FH / 2 - 20);
    renderTex(s.tex, { cx, cy, tint: s.tint, gain: s.gain }, out);
    if (s.bars) {
      for (let y = 0; y < 24; y++) out.fill(0, y * FW * 3, (y + 1) * FW * 3);
      for (let y = FH - 24; y < FH; y++) out.fill(0, y * FW * 3, (y + 1) * FW * 3);
    }
    return out;
  };
  const { rows, thumbs } = buildRowsThumbs(k => {
    let i = starts.findIndex((st, j) => k >= st && k < starts[j + 1]);
    if (i < 0) i = shots.length - 1;
    drawShot(shots[i], k - starts[i], bA);
    for (const [j, side] of [[i, 'in'], [i + 1, 'out']]) {
      const sj = shots[j];
      if (!sj?.join?.dissolve) continue;
      const half = (sj.join.dissolve * FRATE) / 2, dist = k - starts[j];
      if (dist >= -half && dist <= half) {
        const u = Math.max(0, Math.min(1, (dist + half) / (2 * half)));
        const other = side === 'in' ? j - 1 : j;
        drawShot(shots[other], k - starts[other], bB);
        return side === 'in' ? mixBuf(bB, bA, u) : mixBuf(bA, bB, u);
      }
    }
    return Buffer.from(bA);
  }, starts.at(-1), k => { let i = starts.findIndex((st, j) => k >= st && k < starts[j + 1]); return !!shots[i]?.title; });

  const oldC = oldCuts(fresh(rows), FRATE), oldD = oldDissolves({ thumbs, cuts: oldC, rate: FRATE });
  const newC = hardCuts(fresh(rows), FRATE, { thumbs }), newD = findDissolves({ thumbs, cuts: newC, rate: FRATE, rows });
  const sb = scoreJoins(oldC, oldD, rows, truth), sa = scoreJoins(newC, newD, rows, truth);
  const f3 = x => x.toFixed(3);
  console.log(`     made reel (${truth.length} joins): before ${sb.tp}/${truth.length} P=${f3(sb.P)} R=${f3(sb.R)} (FP=${sb.fp}, missed: ${sb.missed.map(m => m.label).join(', ') || 'none'})`);
  console.log(`     made reel (${truth.length} joins): after  ${sa.tp}/${truth.length} P=${f3(sa.P)} R=${f3(sa.R)} (FP=${sa.fp}, missed: ${sa.missed.map(m => m.label).join(', ') || 'none'}${sa.wrongKind.length ? `, hard-cut-in-dissolve: ${sa.wrongKind.map(w => w.tr.label).join(', ')}` : ''})`);
  check(`(g) ${truth.length}-join made reel: recall improves over old rules and clears 95%`,
    sa.R > sb.R && sa.R >= 0.95, `R ${f3(sb.R)} → ${f3(sa.R)} (${sb.tp} → ${sa.tp}/${truth.length})`);
  check(`(g) ${truth.length}-join made reel: precision stays 1.00 and no dissolve is called a hard cut`,
    sa.fp === 0 && sa.wrongKind.length === 0, `FP=${sa.fp}, hard-cut-in-dissolve=${sa.wrongKind.length}`);
}

// ─── (h) negatives: must NOT become joins (precision 1.00) ──────────────────
{
  const nTex = getTex(777), nA = Buffer.alloc(FW * FH * 3);
  const WARM = [[230, 90, 20], [200, 20, 120], [240, 200, 40]];
  const cases = [
    ['calm into fast (step)', 60, k => renderTex(nTex, { cx: TW_ / 2 - 200 + (k < 30 ? 0 : (k - 30) * 14) }, nA)],
    ['calm into fast (ramp)', 60, k => renderTex(nTex, { cx: TW_ / 2 - 200 + (k < 25 ? 0 : (k - 25) * (k - 25) * 0.45) }, nA)],
    ['whip pan (fast and stop)', 60, k => { const u = Math.max(0, Math.min(1, (k - 25) / 5)); return renderTex(nTex, { cx: TW_ / 2 - 220 + u * 440 }, nA); }],
    ['strobe flash (1 frame)', 60, k => (k === 30 ? blackBuf(nA, 250) : renderTex(nTex, {}, nA))],
    ['strobe flash (2 frames)', 60, k => (k === 30 || k === 31 ? blackBuf(nA, 250) : renderTex(nTex, {}, nA))],
    ['black dip flash (1 frame)', 60, k => (k === 30 ? blackBuf(nA, 0) : renderTex(nTex, {}, nA))],
    ['lamp dim and return', 80, k => { const t = k / FRATE, e = u => Math.max(0, Math.min(1, u)); return renderTex(nTex, { gain: 1 - 0.55 * (e((t - 2.5) / 1.0) - e((t - 4.5) / 1.0)) }, nA); }],
    ['liquid pour', 80, (() => { const bt = blobTake(5, WARM, 0.12, FW, FH); return k => { const img = bt(k * 3), px = 30 + 260 * Math.max(0, Math.min(1, (k / FRATE - 2.5) / 1.5)); for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (Math.hypot(x - px, y - 60) < 35) img.set([250, 250, 230], (y * FW + x) * 3); return img; }; })()],
    ['colour wheel (moving liquid)', 80, (() => { const bt = blobTake(9, WARM, 0.25, FW, FH); return k => { const img = bt(k * 3), ang = Math.max(0, Math.min(1, (k / FRATE - 2.5) / 2.0)) * Math.PI, c = Math.cos(ang), s = Math.sin(ang); for (let i = 0; i < img.length; i += 3) { const r = img[i], g = img[i + 1], b = img[i + 2]; img[i] = Math.max(0, Math.min(255, Math.round((0.333 + 0.667 * c) * r + (0.333 - 0.333 * c - 0.577 * s) * g + (0.333 - 0.333 * c + 0.577 * s) * b))); img[i + 1] = Math.max(0, Math.min(255, Math.round((0.333 - 0.333 * c + 0.577 * s) * r + (0.333 + 0.667 * c) * g + (0.333 - 0.333 * c - 0.577 * s) * b))); img[i + 2] = Math.max(0, Math.min(255, Math.round((0.333 - 0.333 * c - 0.577 * s) * r + (0.333 - 0.333 * c + 0.577 * s) * g + (0.333 + 0.667 * c) * b))); } return img; }; })()],
    ['exposure ramp (4 s)', 80, k => renderTex(nTex, { gain: 0.4 + 1.0 * Math.max(0, Math.min(1, (k / FRATE - 1.5) / 4.0)) }, nA)],
    ['exposure ramp (1.2 s)', 60, k => renderTex(nTex, { gain: 0.4 + 1.0 * Math.max(0, Math.min(1, (k / FRATE - 2.0) / 1.2)) }, nA)],
    ['exposure ramp (letterbox)', 60, k => { renderTex(nTex, { gain: 0.4 + 1.0 * Math.max(0, Math.min(1, (k / FRATE - 2.0) / 1.2)) }, nA); for (let y = 0; y < 24; y++) nA.fill(0, y * FW * 3, (y + 1) * FW * 3); for (let y = FH - 24; y < FH; y++) nA.fill(0, y * FW * 3, (y + 1) * FW * 3); return nA; }],
    ['tint shift (1 s)', 60, k => { const u = Math.max(0, Math.min(1, (k - 25) / 10)); return renderTex(nTex, { tint: [1.2 - 0.5 * u, 0.8 + 0.1 * u, 0.7 + 0.55 * u] }, nA); }],
    ['steady liquid blob', 80, (() => { const bt = blobTake(3, WARM, 0.4, FW, FH); return k => bt(k * 3); })()],
    ['large object crossing lens', 80, k => { const img = Buffer.from(renderTex(nTex, {}, nA)), t = k / FRATE, cx = -180 + (FW + 360) * ((t - 2.5) / 1.3); if (t >= 2.3 && t <= 4.0) for (let y = 0; y < FH; y++) for (let x = Math.max(0, Math.floor(cx - 120)); x < Math.min(FW, Math.ceil(cx + 120)); x++) { const p = (y * FW + x) * 3; img[p] = 18; img[p + 1] = 16; img[p + 2] = 20; } return img; }],
  ];
  const bad = [];
  for (const [name, n, fn] of cases) {
    const { rows, thumbs } = buildRowsThumbs(fn, n);
    const c = hardCuts(fresh(rows), FRATE, { thumbs });
    const d = findDissolves({ thumbs, cuts: c, rate: FRATE, rows });
    if (c.length || d.length) bad.push(`${name}: cuts=[${c.map(k => rows[k].t.toFixed(1)).join(',')}] dis=[${d.map(x => `${rows[x.from].t.toFixed(1)}-${rows[x.to].t.toFixed(1)}`).join(',')}]`);
  }
  check(`(h) ${cases.length} non-join cases (burst, whip pan, strobe, dim, pour, colour wheel, exposure, occluder) produce 0 joins`,
    bad.length === 0, bad.join('; ') || '0 false joins');
  // A fade to black (0.5, 1.0, 1.5 s) is NOT a hard cut:
  const fadeBad = [];
  for (const dur of [0.5, 1.0, 1.5]) {
    const { rows, thumbs } = buildRowsThumbs(k => renderTex(nTex, { gain: Math.max(0, Math.min(1, 1 - (k / FRATE - 2.5) / dur)) }, nA), 60);
    const c = hardCuts(fresh(rows), FRATE, { thumbs });
    if (c.length) fadeBad.push(`${dur}s: cuts=[${c.map(k => rows[k].t.toFixed(1)).join(',')}]`);
  }
  check('(h) fades to black (0.5, 1.0, 1.5 s) are never called hard cuts', fadeBad.length === 0, fadeBad.join('; ') || '0 hard cuts');
}

// ─── (i) fades through white (PLAN R-348) ────────────────────────────────────
{
  const wW = 160, wH = 90;
  const WARM = [[230, 90, 20], [200, 20, 120], [240, 200, 40]];
  const COOL = [[20, 160, 200], [40, 200, 90], [90, 60, 220]];
  const hardBin = (hist, r, g, b) => { hist[Math.min(3, r >> 6) * 16 + Math.min(3, g >> 6) * 4 + Math.min(3, b >> 6)] += 1; };
  const buildWhite = (frameFn, n, rate, binner = softBin) => {
    const rows = [], thumbs = [], N = wW * wH;
    let prev = null;
    for (let k = 0; k < n; k++) {
      const px = frameFn(k, k / rate);
      const cur = new Float32Array(N), hist = new Float32Array(64);
      let lum = 0, dark = 0, d = 0;
      for (let i = 0, p = 0; p < N; i += 3, p++) {
        const Y = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
        cur[p] = Y; lum += Y;
        if (Y < 0.1) dark++;
        if (prev) d += Math.abs(Y - prev[p]);
        binner(hist, px[i], px[i + 1], px[i + 2]);
      }
      rows.push({ t: k / rate, lum: lum / N, dark: dark / N, motion: prev ? (d / N) * 100 : 0, hist: hist.map(v => v / N), title: false });
      thumbs.push(thumb(cur, wW, wH));
      prev = cur;
    }
    return { rows, thumbs };
  };
  const makeBlobWhite = (outS, holdS, inS, rate, { same = false, whiteVal = 255, binner = softBin, start = 4.0 } = {}) => {
    const bA = blobTake(1, WARM, 0.4, wW, wH);
    const bB = same ? bA : blobTake(4, COOL, 0.4, wW, wH);
    const n = Math.floor((start + outS + holdS + inS + 4.0) * rate);
    return buildWhite((k, t) => {
      if (t < start) return bA(k * 3);
      if (t < start + outS) {
        const u = (t - start) / outS, a = bA(k * 3), o = Buffer.alloc(a.length);
        for (let i = 0; i < o.length; i++) o[i] = Math.round(a[i] * (1 - u) + whiteVal * u);
        return o;
      }
      if (t < start + outS + holdS) return Buffer.alloc(wW * wH * 3, whiteVal);
      if (t < start + outS + holdS + inS) {
        const u = (t - (start + outS + holdS)) / inS, b = bB(k * 3), o = Buffer.alloc(b.length);
        for (let i = 0; i < o.length; i++) o[i] = Math.round(whiteVal * (1 - u) + b[i] * u);
        return o;
      }
      return bB(k * 3);
    }, n, rate, binner);
  };
  const makeSolidWhite = (outS, holdS, inS, rate, start = 4.0) => {
    const n = Math.floor((start + outS + holdS + inS + 4.0) * rate);
    return buildWhite((_, t) => {
      const o = Buffer.alloc(wW * wH * 3);
      let r = 255, g = 0, b = 0;
      if (t < start) { r = 255; g = 0; b = 0; }
      else if (t < start + outS) { const u = (t - start) / outS; r = 255; g = Math.round(255 * u); b = Math.round(255 * u); }
      else if (t < start + outS + holdS) { r = g = b = 255; }
      else if (t < start + outS + holdS + inS) { const u = (t - (start + outS + holdS)) / inS; r = Math.round(255 * (1 - u)); g = Math.round(255 * (1 - u)); b = 255; }
      else { r = 0; g = 0; b = 255; }
      for (let i = 0; i < o.length; i += 3) { o[i] = r; o[i + 1] = g; o[i + 2] = b; }
      return o;
    }, n, rate, softBin);
  };
  const runWhite = ({ rows, thumbs }, rate) => {
    const c = hardCuts(fresh(rows), rate, { thumbs });
    const d = findDissolves({ thumbs, cuts: c, rate, rows });
    return { c, d, fmt: `cuts=[${c.map(k => rows[k].t.toFixed(2)).join(',')}] dis=[${d.map(x => `${rows[x.from].t.toFixed(2)}-${rows[x.to].t.toFixed(2)}`).join(',')}]` };
  };
  const whiteSpecs = [
    [0.5, 0.3, 0.5, 10],
    [0.6, 0.6, 0.6, 10],
    [0.75, 0.5, 0.75, 4],
    [0.75, 0.5, 0.75, 10],
    [0.75, 0, 0.75, 10],
  ];
  const blobSoft = [], blobHard = [], solidRes = [];
  for (const [o, h, i, rate] of whiteSpecs) {
    const center = 4.0 + o + h / 2, slack = Math.max(0.2, 1 / rate);
    const s = makeBlobWhite(o, h, i, rate, { binner: softBin }), sr = runWhite(s, rate);
    const sOk = sr.c.length + sr.d.length === 1 && sr.d.length === 1 && Math.abs(s.rows[sr.d[0].mid].t - center) <= slack;
    blobSoft.push({ label: `${o}/${h}/${i}@${rate}`, ok: sOk, fmt: sr.fmt });
    const hb = makeBlobWhite(o, h, i, rate, { binner: hardBin }), hr = runWhite(hb, rate);
    const hOk = hr.c.length + hr.d.length === 1 && hr.d.length === 1 && Math.abs(hb.rows[hr.d[0].mid].t - center) <= slack;
    blobHard.push({ label: `${o}/${h}/${i}@${rate}`, ok: hOk, fmt: hr.fmt });
    const sol = makeSolidWhite(o, h, i, rate), solr = runWhite(sol, rate);
    const solOk = solr.c.length + solr.d.length === 1 && solr.d.length === 1 && Math.abs(sol.rows[solr.d[0].mid].t - center) <= slack;
    solidRes.push({ label: `${o}/${h}/${i}@${rate}`, ok: solOk, fmt: solr.fmt });
  }
  check('(i) textured A→white→B fades (softBin) each report 1 transition centred on the white bridge',
    blobSoft.every(x => x.ok), blobSoft.map(x => `${x.label}: ${x.fmt}`).join('; '));
  check('(i) textured A→white→B fades (hardBin) each report 1 transition centred on the white bridge',
    blobHard.every(x => x.ok), blobHard.map(x => `${x.label}: ${x.fmt}`).join('; '));
  check('(i) solid red→white→blue fades each report 1 transition centred on the white bridge',
    solidRes.every(x => x.ok), solidRes.map(x => `${x.label}: ${x.fmt}`).join('; '));

  // Controls: white flashes and fades returning to the same shot, direct cut between bright shots,
  // 4 s white shot, white title card (dark text), and 0.8 s hard-cut pure white card.
  const flash01 = runWhite(makeBlobWhite(0, 0.1, 0, 10, { same: true }), 10);
  const flash02 = runWhite(makeBlobWhite(0, 0.2, 0, 10, { same: true }), 10);
  const returnFade = runWhite(makeBlobWhite(0.5, 0.3, 0.5, 10, { same: true }), 10);
  check('(i) A→white flash/fade→A (same shot returning) reports 0 transitions',
    flash01.c.length + flash01.d.length === 0 && flash02.c.length + flash02.d.length === 0 && returnFade.c.length + returnFade.d.length === 0,
    `0.1s: ${flash01.fmt}; 0.2s: ${flash02.fmt}; 0.5/0.3/0.5: ${returnFade.fmt}`);

  const brightCut = (() => {
    const t1 = getTex(811), t2 = getTex(812), out = Buffer.alloc(wW * wH * 3);
    const drawBright = (tex, tint) => {
      for (let y = 0; y < wH; y++) for (let x = 0; x < wW; x++) {
        const p = (y * TW_ + x) * 3, q = (y * wW + x) * 3;
        for (let c = 0; c < 3; c++) out[q + c] = Math.min(255, Math.round(145 + tex[p + c] * 0.43 * tint[c]));
      }
      return Buffer.from(out);
    };
    const imgA = drawBright(t1, [1.05, 0.9, 0.7]), imgB = drawBright(t2, [0.7, 0.95, 1.05]);
    return runWhite(buildWhite(k => (k < 40 ? imgA : imgB), 80, 10), 10);
  })();
  check('(i) direct hard cut between two bright shots reports 1 hard cut and 0 dissolves',
    brightCut.c.length === 1 && brightCut.d.length === 0, brightCut.fmt);

  const fourSecWhite = runWhite(makeBlobWhite(0, 4.0, 0, 10), 10);
  check('(i) 4 s bright white shot between two unrelated shots reports 2 hard cuts',
    fourSecWhite.c.length === 2 && fourSecWhite.d.length === 0, fourSecWhite.fmt);

  const whiteTitleCard = (() => {
    const bA = blobTake(1, WARM, 0.4, wW, wH), bB = blobTake(4, COOL, 0.4, wW, wH);
    const card = Buffer.alloc(wW * wH * 3, 255);
    for (let y = 32; y < 58; y += 5) for (let x = 28; x < 132; x += 4) { const p = (y * wW + x) * 3; card[p] = card[p + 1] = card[p + 2] = 20; }
    return runWhite(buildWhite((k, t) => (t < 4.0 ? bA(k * 3) : t < 5.0 ? card : bB(k * 3)), 90, 10), 10);
  })();
  check('(i) 1 s white title card (dark text) between two unrelated shots reports 2 hard cuts',
    whiteTitleCard.c.length === 2 && whiteTitleCard.d.length === 0, whiteTitleCard.fmt);

  const hardWhite08 = runWhite(makeBlobWhite(0, 0.8, 0, 10), 10);
  check('(i) 0.8 s hard-cut white shot (no fade ramp) reports 2 hard cuts',
    hardWhite08.c.length === 2 && hardWhite08.d.length === 0, hardWhite08.fmt);
}

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
