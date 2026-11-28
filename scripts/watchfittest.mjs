#!/usr/bin/env node
/**
 * The refit with groups, leads and shuffled-marks p values (PLAN 47p-5j,
 * 47x-18; scripts/watchfit.mjs).
 *
 *   node scripts/watchfittest.mjs
 *
 * Why. The first real rating round (ChromaGlass, 2026-11-28: 7 cuts of real
 * shows marked 3 to 4, 12 of the app's own takes marked 2 to 3) showed the
 * refit learning only "real show or take": the clips marked 4 were all real
 * shows, so the fit's bands were the real shows' again, and the agreement
 * over all nineteen (0.59) was the card telling the sources apart, while
 * among the takes alone it was -0.05. The measures that did follow the marks
 * among the takes were found by hand. These checks hold the step that now
 * does both, on made rows with known answers:
 *
 *   (a) that round, made: six real-show rows (the card's own three, and the
 *       same three a quarter off) all marked 4, twelve takes further from the
 *       shows marked 2 or 3 at random against that distance. With no groups
 *       the fit's bands are the shows alone and it is used (the fault, held
 *       here so it is seen); with groups the bands take the best takes too,
 *       the agreement inside the groups is near nothing and the fit is not
 *       used, though the real-show card over all eighteen is 0.5 or more;
 *       and with every take marked 2, a fit that agrees 0.3 or more over all
 *       only by telling a show from a take is not used;
 *   (b) a round the card can rank: the same rows with each group's marks
 *       rising as its clips near the shows: with groups the fit is used, on
 *       the agreement inside the groups, and the takes' own figure is high;
 *   (c) leads: in (a) the marks among the takes were made to fall with the
 *       coloured share; it comes first, below -0.8, with shuffled marks
 *       matching it in 1% of draws or fewer; the step says how many of its
 *       measures would reach p 0.05 by chance (a twentieth of them);
 *   (d) p values: marks that mean nothing get a large p, and the same input
 *       gives the same p twice (a fixed seed);
 *   (e) withinRho: two groups ranked perfectly inside but against each other
 *       read 1 within and below 0 over all; a group marked all one way is
 *       left out of the figure;
 *   (f) a ratings file that is a list of rows (a database's export) is read
 *       as the object, rows with no key dropped and counted, through
 *       `--refit` too;
 *   (g) card-fit.json carries the schema, the within-group figures, the
 *       groups and the leads, and a later card's first line says the
 *       agreement is within the groups;
 *   (h) the rating page carries a batch's `--group` on every clip.
 *
 * Mutants (each tried by hand, 2026-11-28, and each turned this red): the
 * bands taken over all clips with groups present (a), `used` decided on the
 * agreement over all (a), constant groups kept in withinRho (e), the seed
 * replaced by Math.random (d), the rows' keys left on their entries (f).
 * No ffmpeg; about two seconds.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { refit, withinRho, shuffledP, asRatings, writeFit, FIT_SCHEMA, USE_RHO } from './watchfit.mjs';
import { REAL_SHOW_CARDS, loadFit } from './watchcard.mjs';
import { ratePage } from './watchrate.mjs';

let total = 0, failed = 0;
function check(name, ok, detail = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}

// ─── the made round ──────────────────────────────────────────────────────────
// A row's measures scaled by f: 1 is a real show, larger is further from the bands.
const NUM = ['hueSpread', 'lifetime', 'reorgPerMin', 'spectrum', 'forms', 'scaleX', 'colourfulness', 'rms', 'swellsPerMin', 'surge', 'thirdsSpread'];
const row = (src, f) => { const o = { ...src, name: undefined, title: undefined }; for (const k of NUM) if (typeof o[k] === 'number') o[k] *= f; return o; };
const shows = Array.from({ length: 6 }, (_, i) => row(REAL_SHOW_CARDS[i % 3], i < 3 ? 1 : 1.25));
const takes = Array.from({ length: 12 }, (_, i) => row(REAL_SHOW_CARDS[2], 2.6 - 1.5 * i / 11)); // take-12 nearest the shows
const round = (showMarks, takeMarks, grouped) => {
  const r = {};
  shows.forEach((m, i) => { r[`show-${i + 1}`] = { overall: showMarks[i], ...(grouped ? { group: 'real show' } : {}), read: m }; });
  // The takes' coloured share falls as their mark rises (the lead (c) must find).
  takes.forEach((m, i) => { r[`take-${i + 1}`] = { overall: takeMarks[i], ...(grouped ? { group: 'take' } : {}), read: { ...m, coloured: 0.6 - 0.12 * takeMarks[i] + 0.01 * (i % 3) } }; });
  return r;
};
const AGAINST = [3, 2, 3, 2, 2, 3, 3, 2, 2, 3, 2, 3];
const FOLLOWS = [2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3];
const DRAWS = 1000;

// ─── (a) the round the card cannot rank ──────────────────────────────────────
const flat = refit(round([4, 4, 4, 4, 4, 4], AGAINST, false), { draws: DRAWS });
check('(a) with no groups the bands are the real shows alone, and the fit is used (the fault)', flat.ok && flat.liked.every(k => k.startsWith('show-')) && flat.used,
  `liked ${flat.liked?.join(', ')}; left-out ${flat.agreement?.leaveOneOut?.rho?.toFixed(2)}`);
const g = refit(round([4, 4, 4, 4, 4, 4], AGAINST, true), { draws: DRAWS });
check('(a) with groups the bands take the best takes as well as the shows', g.ok && g.liked.some(k => k.startsWith('take-')) && g.liked.some(k => k.startsWith('show-')), g.liked?.join(', '));
check('(a) the real-show card agrees 0.5 or more over all, and near nothing within the groups', g.agreement.stock.rho >= 0.5 && Math.abs(g.agreement.within.stock.rho) < 0.2,
  `all ${g.agreement.stock.rho.toFixed(2)}, within ${g.agreement.within.stock.rho.toFixed(2)}`);
check(`(a) within the groups the fit agrees under ${USE_RHO}, so it is not used, and the step says so`, !g.used && g.agreement.within.leaveOneOut.rho < USE_RHO && g.lines.some(l => /^Not used: .* within the groups/.test(l)),
  g.lines.find(l => /within each group, on clips left out/.test(l)));
check('(a) a group marked all one way gives no within figure of its own', !('real show' in g.agreement.within.stock.groups) && g.agreement.within.stock.groups.take?.n === 12, JSON.stringify(g.agreement.within.stock.groups));

// Shows marked 4 and 3, every take 2: over all, the fit ranks clips 0.3 or more
// only by telling a show from a take, and inside the shows it does not rank.
const apart = refit(round([4, 4, 4, 3, 3, 3], Array(12).fill(2), true), { draws: DRAWS });
check('(a) a fit that only tells the groups apart is not used, though it agrees over all', !apart.used && apart.agreement.leaveOneOut.rho >= USE_RHO && apart.agreement.within.leaveOneOut.rho < USE_RHO,
  `all ${apart.agreement.leaveOneOut.rho.toFixed(2)}, within ${apart.agreement.within.leaveOneOut.rho.toFixed(2)}`);

// ─── (b) the round the card can rank ─────────────────────────────────────────
const gf = refit(round([4, 4, 4, 3, 3, 3], FOLLOWS, true), { draws: DRAWS });
check('(b) when each group\'s marks rise toward the shows the fit is used, on the within figure', gf.used && gf.agreement.within.leaveOneOut.rho >= USE_RHO && gf.agreement.within.leaveOneOut.groups.take.rho >= 0.6,
  `within ${gf.agreement.within.leaveOneOut.rho.toFixed(2)}, takes ${gf.agreement.within.leaveOneOut.groups.take?.rho?.toFixed(2)}`);
check('(b) the real-show card ranks inside both groups, and shuffled marks rarely do as well', gf.agreement.within.stock.rho >= 0.6 && gf.agreement.within.stock.p <= 0.02,
  `${gf.agreement.within.stock.rho.toFixed(2)}, p ${gf.agreement.within.stock.p.toFixed(3)}`);

// ─── (c) leads ───────────────────────────────────────────────────────────────
const lead = g.leads.measures[0];
check('(c) the coloured share leads, falling with the marks, p 0.01 or less', lead?.measure === 'coloured' && lead.rho <= -0.8 && lead.p <= 0.01, JSON.stringify(lead));
check('(c) the step says how many measures would reach p 0.05 by chance', g.leads.tried >= 10 && Math.abs(g.leads.expected - g.leads.tried * 0.05) < 0.06 && g.lines.some(l => /about [\d.]+ reach p 0\.05 by chance/.test(l)),
  `${g.leads.tried} tried, ${g.leads.expected} expected`);
check('(c) only the lead the round was made with clears p 0.05 among the takes', g.leads.measures.filter(l => l.p <= 0.05).map(l => l.measure).join() === 'coloured',
  g.leads.measures.slice(0, 4).map(l => `${l.measure} ${l.rho.toFixed(2)} p ${l.p.toFixed(3)}`).join('; '));

// ─── (d) p values ────────────────────────────────────────────────────────────
{
  const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], noise = [3, 7, 1, 9, 5, 2, 8, 6, 10, 4];
  const p1 = shuffledP(xs, noise, null, { draws: DRAWS }), p2 = shuffledP(xs, noise, null, { draws: DRAWS });
  check('(d) marks that mean nothing get a large p, the same twice', p1 > 0.2 && p1 === p2, `${p1.toFixed(3)}, ${p2.toFixed(3)}`);
  const pr = shuffledP(xs, xs, null, { draws: DRAWS });
  check('(d) marks in the measure\'s own order get the smallest p the draws can give', pr <= 2 / (DRAWS + 1) + 1e-9, pr.toFixed(4));
}

// ─── (e) withinRho ───────────────────────────────────────────────────────────
{
  const xs = [1, 2, 3, 4, 11, 12, 13, 14], ys = [5, 6, 7, 8, 1, 2, 3, 4], gs = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'];
  const w = withinRho(xs, ys, gs), all = withinRho(xs, ys);
  check('(e) ranked perfectly inside each group, against each other: 1 within, below 0 over all', Math.abs(w.rho - 1) < 1e-9 && all.rho < 0 && w.groups.a.n === 4, `within ${w.rho.toFixed(2)}, all ${all.rho.toFixed(2)}`);
  const c = withinRho([1, 2, 3, 4, 5, 6], [2, 2, 2, 1, 2, 3], ['a', 'a', 'a', 'b', 'b', 'b']);
  check('(e) a group marked all one way is left out', c.n === 3 && !('a' in c.groups) && Math.abs(c.rho - 1) < 1e-9, JSON.stringify(c));
}

// ─── (f) a list of rows ──────────────────────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reelreader-fit-'));
const lib = path.join(dir, 'library');
fs.mkdirSync(lib);
process.env.REELREADER_REFERENCES = lib;
{
  const obj = round([4, 4, 4, 3, 3, 3], FOLLOWS, true);
  const rows = [...Object.entries(obj).map(([key, e]) => ({ key, ...e })), { overall: 3 }];
  const r = asRatings(rows);
  check('(f) a list of rows is read as the object, the keyless row dropped and counted', Object.keys(r).length === 18 && r.dropped === 1 && r['take-3'].overall === 2 && !('key' in r['take-3']),
    `${Object.keys(r).length} clips, ${r.dropped} dropped`);
  fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify(rows));
  const { refitCommand } = await import('./watchbatch.mjs');
  const cmd = refitCommand({ input: path.join(dir, 'rows.json'), quiet: true });
  const saved = JSON.parse(fs.readFileSync(path.join(lib, 'ratings.json'), 'utf8'));
  check('(f) --refit takes the list, saves it as the object and fits it', !Array.isArray(saved) && Object.keys(saved).length === 18 && cmd.fit?.ok && /1 rows had no key/.test(cmd.lines[0]), cmd.lines[0]);

  // ─── (g) card-fit.json ─────────────────────────────────────────────────────
  const f = JSON.parse(fs.readFileSync(path.join(lib, 'card-fit.json'), 'utf8'));
  check('(g) card-fit.json carries the schema, the within figures, the groups and the leads', f.schema === FIT_SCHEMA && typeof f.agreement?.within?.leaveOneOut?.rho === 'number'
    && f.groups?.take?.n === 12 && f.groups?.['real show']?.n === 6 && Array.isArray(f.leads?.measures) && typeof f.agreement.stock.p === 'number', Object.keys(f).join(', '));
  const lf = loadFit(lib);
  check('(g) a later card says its agreement is within the groups', f.used && /within their groups/.test(lf.fitNote ?? ''), lf.fitNote);
  writeFit(g, lib);
  check('(g) a fit that is not used is not loaded', !loadFit(lib).cal);
}

// ─── (h) the rating page carries the group ───────────────────────────────────
{
  const page = ratePage({ title: 't', id: 't', clips: [{ key: 'a', title: 'a', video: 'a/rate.mp4', from: 0, span: 4, timeline: null, sheet: null, read: null, group: 'take' }, { key: 'b', title: 'b', video: 'b/rate.mp4', from: 0, span: 4, timeline: null, sheet: null, read: null }] });
  const data = JSON.parse(page.match(/const DATA=(\{.*?\});\n/)[1]);
  check('(h) a clip rated in a --group run carries its group on the page; one with none carries none', data.clips[0].group === 'take' && !('group' in data.clips[1]), JSON.stringify(data.clips.map(c => c.group ?? null)));
  check('(h) the page writes the group, and keys it does not set, back out', /if\(c\.group&&!e\.group\)e\.group=c\.group/.test(page) && /OWN\.indexOf\(f\)<0/.test(page));
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
