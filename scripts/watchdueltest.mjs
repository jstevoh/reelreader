#!/usr/bin/env node
/**
 * Blind side-by-side duels (PLAN R-270, scripts/watchduel.mjs), on made judges
 * whose taste is known and made clips whose loudness and length are.
 *
 *   node scripts/watchdueltest.mjs
 *
 *   (a) the fit: with no prior to speak of, 3 wins in 4 is a strength gap of
 *       ln 3, its chance 0.75; nine wins and no loss stays finite; a "can't
 *       choose" is half a win each;
 *   (b) the standing on a judge with known strengths: 60 rounds of 40 picks
 *       over six contenders and four bar entries; the true bar win rate falls
 *       inside the 90% range at least 80% of the time, and the ranking follows
 *       the truth (mean rho over 0.7);
 *   (c) the climb: a challenger exactly as good as the champion is let in no
 *       more than 15% of the time (0.9 asks for 10), and one picked three
 *       times in four gets in at least half the time over 16 direct picks;
 *   (d) the plan: the count asked for, sides balanced to one, two bar entries
 *       never paired, every entry shown, each repeat an earlier pair with its
 *       sides swapped, the same seed the same plan; with a champion, more
 *       pairs against it; with picks, fewer of the pairs already settled;
 *   (e) the checks: a judge who always takes the first clip is called out and
 *       a fair one is not; repeats are left out of the fit and counted as
 *       self-agreement; two people on one pair are compared; reasons are
 *       split into why the bar won and why a contender did;
 *   (f) a model judge never moves the standing, may screen at 20 of 22 and
 *       may not at 13 of 22 or at 8 of 8;
 *   (g) end to end on made clips: the page's files are numbered and carry no
 *       source name, metadata included; a quiet and a loud clip leave within
 *       1.5 LU of each other, and with --mute with no sound at all; each cut is the length asked for; the picks file
 *       scores from the command line; a clip in both sets, one entry alone, a
 *       bad picks file and an unknown flag each exit 2 with a reason.
 *
 * The page's own script is driven in a browser by watchpagetest.mjs (PLAN
 * R-273); (g) holds what can be read from its text.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findFfmpeg } from './watch.mjs';
import { spearman } from './watchcard.mjs';
import { BAR, command, duelClips, entryOf, fitStrengths, gatherPicks, makeDuels, planPairs, rng, scoreDuels, setViews, standingLines, wilson } from './watchduel.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (x, y, e) => Math.abs(x - y) <= e;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const sig = x => 1 / (1 + Math.exp(-x));

// ─── (a) the fit ─────────────────────────────────────────────────────────────
const g = (a, b, y, n = 1) => Array.from({ length: n }, () => ({ a, b, y }));
const f34 = fitStrengths(['x', 'y'], [...g('x', 'y', 1, 30), ...g('x', 'y', 0, 10)], { priorSd: 1000 });
check('(a) 30 wins in 40 is a gap of ln 3', near(f34.strength.x - f34.strength.y, Math.log(3), 1e-3), (f34.strength.x - f34.strength.y).toFixed(4));
const f9 = fitStrengths(['x', 'y'], g('x', 'y', 1, 9));
check('(a) nine wins and no loss stays finite', f9.strength.x > 0.5 && f9.strength.x < 4 && near(f9.strength.x, -f9.strength.y, 1e-6), f9.strength.x.toFixed(2));
const ft = fitStrengths(['x', 'y'], g('x', 'y', 0.5, 6));
check('(a) all ties is no gap', near(ft.strength.x, ft.strength.y, 1e-9));
const dr = f34.draws(4000, 3).map(d => d[0] - d[1]), m = dr.reduce((a, b) => a + b, 0) / dr.length, sd = Math.sqrt(dr.reduce((a, b) => a + (b - m) ** 2, 0) / dr.length);
check('(a) the draws spread as the counts allow', near(sd, 1 / Math.sqrt(40 * 0.75 * 0.25), 0.03), `${sd.toFixed(3)} against ${(1 / Math.sqrt(7.5)).toFixed(3)}`);
const [wl, wh] = wilson(8, 10);
check('(a) Wilson for 8 of 10 is 0.49 to 0.94', near(wl, 0.490, 0.002) && near(wh, 0.943, 0.002), `${wl.toFixed(3)} ${wh.toFixed(3)}`);

// ─── made judges ─────────────────────────────────────────────────────────────
const clipSet = (ours, bars, per = 1) => [...ours.map(e => [e, 'contender']), ...bars.map(e => [e, BAR])]
  .flatMap(([entry, group]) => Array.from({ length: per }, (_, i) => ({ key: per > 1 ? `${entry}--${i + 1}` : entry, entry, group })));
const asClips = set => Object.fromEntries(set.map(c => [c.key, { entry: c.entry, group: c.group, title: c.key }]));
const judged = (plan, set, truth, r, extra = {}) => {
  const E = Object.fromEntries(set.map(c => [c.key, c.entry]));
  return plan.map(p => ({ ...p, repeat: !!p.repeat, win: r() < sig(truth[E[p.a]] - truth[E[p.b]]) ? 'a' : 'b', judge: 'person', kind: 'person', ...extra }));
};

// ─── (b) the standing against the truth ──────────────────────────────────────
{
  const ours = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6'], bars = ['b1', 'b2', 'b3', 'b4'], set = clipSet(ours, bars), clips = asClips(set);
  let inside = 0, rho = 0; const N = 60;
  for (let k = 0; k < N; k++) {
    const r = rng(1000 + k), truth = Object.fromEntries([...ours.map(e => [e, -1 + 2 * (r() - 0.5) * 1.5]), ...bars.map(e => [e, 0.8 + (r() - 0.5)])]);
    const s = scoreDuels({ clips, picks: judged(planPairs(set, { pairs: 40, seed: k + 1 }), set, truth, r) });
    const real = ours.reduce((a, e) => a + bars.reduce((x, b) => x + sig(truth[e] - truth[b]), 0) / bars.length, 0) / ours.length;
    if (real >= s.bar.rate.low && real <= s.bar.rate.high) inside++;
    rho += spearman(s.rows.map(x => x.strength), s.rows.map(x => truth[x.entry])) / N;
  }
  check('(b) the true bar win rate is inside the 90% range', inside / N >= 0.8, `${inside} of ${N}`);
  check('(b) the ranking follows the truth', rho > 0.7, `mean rho ${rho.toFixed(2)} over ${N} rounds of 40 picks`);
}

// ─── (c) the climb ───────────────────────────────────────────────────────────
{
  const set = clipSet(['old', 'new'], []), clips = asClips(set);
  const letIn = (gap, seed0) => { let k = 0; const N = 300; for (let i = 0; i < N; i++) { const r = rng(seed0 + i); const picks = judged(Array.from({ length: 16 }, (_, j) => (j % 2 ? { a: 'old', b: 'new' } : { a: 'new', b: 'old' })), set, { old: 0, new: gap }, r); if (scoreDuels({ clips, picks, champion: 'old' }).climb.challengers[0].verdict === 'replaces') k++; } return k / N; };
  const same = letIn(0, 5000), better = letIn(Math.log(3), 9000);
  check('(c) no better than the champion rarely gets in', same <= 0.15, `${(same * 100).toFixed(0)}% of 300`);
  check('(c) picked three times in four mostly gets in', better >= 0.5, `${(better * 100).toFixed(0)}% of 300 over 16 picks`);
}

// ─── (d) the plan ────────────────────────────────────────────────────────────
{
  const set = clipSet(['o1', 'o2', 'o3', 'o4', 'o5'], ['b1', 'b2', 'b3'], 2), by = Object.fromEntries(set.map(c => [c.key, c]));
  const plan = planPairs(set, { pairs: 24, seed: 4 }), firsts = plan.filter(p => !p.repeat), reps = plan.filter(p => p.repeat);
  check('(d) as many pairs as asked for, repeats among them', plan.length === 24 && reps.length === 3, `${plan.length}, ${reps.length} repeats`);
  check('(d) two bar entries never meet, nor two clips of one entry', plan.every(p => !(by[p.a].group === BAR && by[p.b].group === BAR) && by[p.a].entry !== by[p.b].entry));
  const mixed = firsts.filter(p => by[p.a].group !== by[p.b].group), oursLeft = mixed.filter(p => by[p.a].group !== BAR).length;
  const left = firsts.filter(p => (by[p.a].group !== BAR && by[p.b].group === BAR)).length;
  check('(d) contenders and bar share the first side', Math.abs(oursLeft - mixed.length / 2) <= mixed.length * 0.25, `${left} of ${mixed.length} first`);
  check('(d) every entry is shown', new Set(firsts.flatMap(p => [by[p.a].entry, by[p.b].entry])).size === 8);
  check('(d) both clips of an entry are used', new Set(firsts.flatMap(p => [p.a, p.b])).size === set.length, `${new Set(firsts.flatMap(p => [p.a, p.b])).size} of ${set.length}`);
  check('(d) a repeat is an earlier pair with its sides swapped, at least four pairs later', reps.every(q => { const i = plan.findIndex(p => !p.repeat && p.a === q.b && p.b === q.a); return i >= 0 && plan.indexOf(q) - i >= 4; }));
  check('(d) the same seed, the same plan', JSON.stringify(plan) === JSON.stringify(planPairs(set, { pairs: 24, seed: 4 })) && JSON.stringify(plan) !== JSON.stringify(planPairs(set, { pairs: 24, seed: 5 })));
  const against = (pl, e) => pl.filter(p => !p.repeat && [by[p.a].entry, by[p.b].entry].includes(e) && by[p.a].group === by[p.b].group).length;
  const withC = against(planPairs(set, { pairs: 24, seed: 4, champion: 'o1' }), 'o1');
  check('(d) a champion meets its challengers more', withC > against(plan, 'o1') && withC >= 4, `${withC} against ${against(plan, 'o1')}`);
  // o1 has lost to b1 eight times and split with o2: the next round asks about o2.
  const past = [...Array(8).fill({ a: 'o1--1', b: 'b1--1', win: 'b' }), { a: 'o1--1', b: 'o2--1', win: 'a' }, { a: 'o1--1', b: 'o2--1', win: 'b' }];
  const next = planPairs(set, { pairs: 12, seed: 2, picks: past }), met = (x, y) => next.filter(p => [by[p.a].entry, by[p.b].entry].sort().join() === [x, y].sort().join()).length;
  check('(d) a settled pair is not asked again', met('o1', 'b1') === 0, `${met('o1', 'b1')} times`);
  // Views: o1 filmed both ways, o2 and b1 macro, the rest wide, one nobody could place.
  const vset = clipSet(['o1', 'o2', 'o3', 'o4'], ['b1', 'b2'], 2), vby = Object.fromEntries(vset.map(c => [c.key, c]));
  const said = setViews(vset, { 'o1--1': 'macro', 'o1--2': 'wide', o2: 'Macro', o3: 'wide', o4: 'unsure', b1: 'macro', nobody: 'wide' });
  const vplan = planPairs(vset, { pairs: 32, seed: 4 }), pairView = p => [vby[p.a].view ?? '-', vby[p.b].view ?? '-'].sort().join('/');
  const kindsMet = [...new Set(vplan.map(pairView))].sort();
  check('(d) two views never meet, and an entry filmed both ways meets each with the right clip', vplan.length === 32 && kindsMet.includes('macro/macro') && kindsMet.includes('wide/wide') && !kindsMet.includes('macro/wide') && !kindsMet.includes('macro/unsure'), kindsMet.join(', '));
  check('(d) a clip nobody could place is only met by one with no view', vplan.filter(p => [p.a, p.b].some(k => vby[k].entry === 'o4')).every(p => pairView(p) === '-/unsure'));
  check('(d) without a views file the same clips do cross', (() => { const v = planPairs(clipSet(['o1', 'o2', 'o3', 'o4'], ['b1', 'b2'], 2), { pairs: 32, seed: 4 }); return v.some(p => pairView(p) === 'macro/wide'); })());
  check('(d) clips without a view and names that fit no clip are said', said.unlabelled.join() === 'b2--1,b2--2' && said.unused.join() === 'nobody', `${said.unlabelled}; ${said.unused}`);
  let noPair = ''; const two = clipSet(['o1', 'o2'], []); setViews(two, { o1: 'macro', o2: 'wide' }); try { planPairs(two); } catch (e) { noPair = e.message; }
  check('(d) nothing but different views is refused', /share a view/.test(noPair), noPair);
  let threw = ''; try { planPairs(clipSet(['one'], [], 2)); } catch (e) { threw = e.message; }
  check('(d) one entry alone is refused', /two entries/.test(threw));
}

// ─── (e) the round's own checks ──────────────────────────────────────────────
const setE = clipSet(['o1', 'o2'], ['b1', 'b2']), clipsE = asClips(setE);
{
  const plan = planPairs(setE, { pairs: 24, seed: 9 }), firstAlways = plan.map(p => ({ ...p, win: 'a', judge: 'p', kind: 'person' }));
  const s = scoreDuels({ clips: clipsE, picks: firstAlways });
  check('(e) always taking the first clip is called out', standingLines(s).some(l => /side is steering/.test(l)), `${s.firstSide.a} of ${s.firstSide.of}`);
  check('(e) and never agrees with itself on a swapped pair', s.self.of === 3 && s.self.same === 0, `${s.self.same} of ${s.self.of}`);
  const steady = plan.map(p => ({ ...p, win: p.a.startsWith('b') === p.b.startsWith('b') ? (p.a < p.b ? 'a' : 'b') : p.a.startsWith('b') ? 'a' : 'b', wow: [p.a.startsWith('b') ? 'a' : 'b'], why: [p.a.startsWith('b') !== p.b.startsWith('b') ? 'movement' : 'colour'], judge: 'p', kind: 'person' }));
  const s2 = scoreDuels({ clips: clipsE, picks: steady });
  check('(e) a steady judge is not', !standingLines(s2).some(l => /side is steering/.test(l)) && s2.self.same === 3);
  check('(e) repeats stay out of the fit', s2.picks === 21, String(s2.picks));
  check('(e) a bar that always wins: the rate is low and the reason is named', s2.bar.won === 0 && s2.bar.rate.high < 0.35 && s2.why.lost[0].reason === 'movement' && s2.why.wonOf === 0, `${(s2.bar.rate.mid * 100).toFixed(0)}% (to ${(s2.bar.rate.high * 100).toFixed(0)}%), ${s2.why.lost[0].reason} ${s2.why.lost[0].n}`);
  // The first repeat answered strongly the same way, the second level, the third turned round.
  const how = plan.map((p, i) => ({ ...steady[i], strength: 1 })), rep = how.filter(p => p.repeat), of = q => how.find(p => !p.repeat && p.a === q.b && p.b === q.a);
  for (const p of how) { p.strength = p.win === 'a' ? 1 : 5; }
  Object.assign(rep[1], { win: 'tie', strength: 3 }); Object.assign(rep[2], { win: of(rep[2]).win, strength: of(rep[2]).win === 'a' ? 2 : 4 });
  how[0].why = ['other']; how[0].note = ' the way  it breathes ';
  const s3 = scoreDuels({ clips: clipsE, picks: how }), l3 = standingLines(s3).join('\n');
  check('(e) a repeat\'s strength is read with its sides swapped, and an answer that moved to no preference is said', s3.self.of === 2 && s3.self.same === 1 && s3.self.half === 1 && Math.abs(s3.self.steps - (0 + 2 + 3) / 3) < 1e-9 && /1 moved between a pick and no preference/.test(l3) && !/No pair was answered twice/.test(l3), JSON.stringify(s3.self));
  check('(e) strength is counted beside the standing and changes no win in it', s3.strength.strong === 21 && JSON.stringify(s3.rows) === JSON.stringify(s2.rows), JSON.stringify(s3.strength));
  check('(e) a reason in the person\'s own words is printed with the pair it was about', s3.notes.length === 1 && l3.includes(`**${s3.notes[0].won}** over ${s3.notes[0].lost}: "the way it breathes"`) && !/In their own words/.test(standingLines(s2).join('\n')), JSON.stringify(s3.notes));
  const two = scoreDuels({ clips: clipsE, picks: [...steady, ...steady.filter(p => !p.repeat).map((p, i) => ({ ...p, judge: 'q', win: i < 6 ? (p.win === 'a' ? 'b' : 'a') : p.win }))] });
  const samePairs = two.between;
  check('(e) two people are compared on the pairs they share', two.judges === 2 && samePairs.of >= 21 && samePairs.same < samePairs.of, `${samePairs.same} of ${samePairs.of}`);
  const tie = scoreDuels({ clips: clipsE, picks: [{ a: 'o1', b: 'b1', win: 'tie', kind: 'person', judge: 'p' }] });
  check('(e) a tie is half a win', tie.bar.won === 0.5 && tie.bar.picks === 1);
}

// ─── (f) the model judge ─────────────────────────────────────────────────────
{
  const names = Array.from({ length: 22 }, (_, i) => `o${i + 1}`), set = clipSet([...names, 'b1'], []), clips = asClips(set);
  const people = names.map(n => ({ a: n, b: 'b1', win: 'b', judge: 'p', kind: 'person' }));
  const model = (right, of) => people.slice(0, of).map((p, i) => ({ ...p, win: i < right ? 'b' : 'a', judge: 'model', kind: 'model' }));
  const base = scoreDuels({ clips, picks: people }), sc = (r, n) => scoreDuels({ clips, picks: [...people, ...model(r, n)] });
  check('(f) a model\'s picks leave the standing as it was', JSON.stringify(sc(2, 22).rows) === JSON.stringify(base.rows));
  const [hi, mid, few] = [sc(20, 22).models[0], sc(13, 22).models[0], sc(8, 8).models[0]];
  check('(f) 20 of 22 may screen; 13 of 22 and 8 of 8 may not', hi.screens && !mid.screens && !few.screens, `${hi.low.toFixed(2)}, ${mid.low.toFixed(2)}, ${few.low.toFixed(2)} over ${few.of}`);
  const barred = asClips(clipSet(names, ['b1'])), [always] = scoreDuels({ clips: barred, picks: [...people, ...model(22, 22)] }).models;
  check('(f) 22 of 22 by always taking the bar may not screen, and the rule scores the same', !always.screens && always.bar.same === 22 && always.bar.rule === 22 && !always.inside.of);
}

// ─── (g) end to end ──────────────────────────────────────────────────────────
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'duel test ')), ff = findFfmpeg(), ours = path.join(tmp, 'ours'), bar = path.join(tmp, 'the bar');
  fs.mkdirSync(ours); fs.mkdirSync(bar);
  const made = (file, vol, hz, secs = 6) => { const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=320x200:r=30:d=${secs}`, '-f', 'lavfi', '-i', `sine=f=${hz}:d=${secs}`, '-af', `volume=${vol}`, '-metadata', `title=${path.basename(file)}`, '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', file], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };
  made(path.join(ours, 'glow--1.mp4'), 0.1, 440); made(path.join(ours, 'glow--2.mp4'), 3, 440); made(path.join(ours, 'tide.mp4'), 1, 440);
  made(path.join(bar, 'famous show.mp4'), 1, 440);
  check('(g) glow--1 and glow--2 are one entry', entryOf('glow--2') === 'glow' && new Set(duelClips(ours, 'contender').map(c => c.entry)).size === 2, duelClips(ours, 'contender').map(c => `${c.key}:${c.entry}`).join(' '));
  const out = path.join(tmp, 'round'), { round } = makeDuels({ source: ours, bar, out, ff, pairs: 8, seconds: 4, seed: 3 });
  const files = fs.readdirSync(path.join(out, 'v')).sort();
  check('(g) the clips are numbered', files.join() === '01.mp4,02.mp4,03.mp4,04.mp4', files.join());
  const loud = f => { const r = spawnSync(ff, ['-hide_banner', '-i', path.join(out, f), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; return { I: Number([...r.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()[1]), secs: [...r.matchAll(/time=\d+:\d+:([\d.]+)/g)].pop()[1], title: (/^\s*title\s*:.*/im.exec(r) ?? [''])[0].trim() }; };
  const [quiet, noisy] = [loud(round.clips['glow--1'].video), loud(round.clips['glow--2'].video)];
  check('(g) the quiet and the loud clip leave equally loud', Math.abs(quiet.I - noisy.I) <= 1.5, `${quiet.I} and ${noisy.I} LUFS, made 30 dB apart`);
  check('(g) each cut is as long as asked for', near(+quiet.secs, 4, 0.15), `${quiet.secs} s`);
  check('(g) no title left in the file', !quiet.title, quiet.title || '');
  const quietOut = path.join(tmp, 'muted'), { round: muted } = makeDuels({ source: ours, out: quietOut, ff, pairs: 1, seconds: 2, mute: true, sheets: false });
  const streams = spawnSync(ff, ['-hide_banner', '-i', path.join(quietOut, Object.values(muted.clips)[0].video)], { encoding: 'utf8' }).stderr;
  check('(g) --mute takes the sound out, and music off the reasons', !/Audio:/.test(streams) && /Video:/.test(streams) && !/data-why="music"/.test(fs.readFileSync(path.join(quietOut, 'duels.html'), 'utf8')) && /data-why="music"/.test(fs.readFileSync(path.join(out, 'duels.html'), 'utf8')));
  const html = fs.readFileSync(path.join(out, 'duels.html'), 'utf8'), seen = html.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<script>[\s\S]*<\/script>/, '');
  check('(g) the page shows no clip\'s name', !/glow|tide|famous/i.test(seen) && !/<\/script>[\s\S]*<script/.test(html));
  const sheets = fs.readdirSync(path.join(out, 'judge')).filter(f => f.endsWith('.png'));
  check('(g) a model judge gets four pictures a pair', sheets.length === round.pairs.filter(p => !p.repeat).length * 4, `${sheets.length} for ${round.pairs.filter(p => !p.repeat).length}`);

  const { pairs, clips } = round, person = { reelreader: 'duels', judge: 'person', kind: 'person', clips, pairs, picks: pairs.map(p => ({ pair: p.pair, a: p.a, b: p.b, repeat: p.repeat, win: clips[p.a].group === BAR ? 'a' : 'b', wow: [], why: ['light'] })) };
  const model = { reelreader: 'duels', judge: 'model', kind: 'model', picks: pairs.filter(p => !p.repeat).map(p => ({ pair: p.pair, win: 'a' })) };
  const pf = path.join(tmp, 'picks.json'), mf = path.join(tmp, 'model.json');
  fs.writeFileSync(pf, JSON.stringify(person)); fs.writeFileSync(mf, JSON.stringify(model));
  check('(g) a model\'s picks take their clips from the round', gatherPicks([person, model]).picks.filter(p => p.kind === 'model').every(p => clips[p.a] && clips[p.b]));
  const cli = (...a) => spawnSync(process.execPath, [path.join(HERE, 'watch.mjs'), 'duel', ...a], { encoding: 'utf8' });
  const ok = cli('--score', pf, mf, '--out', path.join(tmp, 'standing'));
  check('(g) the command line scores it', ok.status === 0 && /Bar win rate/.test(ok.stdout) && fs.existsSync(path.join(tmp, 'standing', 'standing.json')), (ok.stdout + ok.stderr).split('\n')[2]);
  fs.copyFileSync(path.join(ours, 'tide.mp4'), path.join(bar, 'tide.mp4'));
  const refused = [['a clip in both sets', cli(ours, '--bar', bar, '--out', path.join(tmp, 'x')), /two clips are called tide/], ['no picks file', cli('--score', path.join(out, 'duels.json')), /not a picks file/], ['an unknown flag', cli(ours, '--nope'), /unknown option --nope/]];
  for (const [what, r, re] of refused) check(`(g) ${what} exits 2 with a reason`, r.status === 2 && re.test(r.stderr) && !/\n\s+at /.test(r.stderr), r.stderr.split('\n')[0]);
  void command;
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ─── (h) --match (R-392) ─────────────────────────────────────────────────────
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'duel-match-')), ff = findFfmpeg();
  const makeDir = name => { const d = path.join(tmp, name); fs.mkdirSync(d); return d; };
  const probe = file => {
    const s = spawnSync(ff, ['-hide_banner', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? '';
    const sz = /Video:.*?, (\d{2,5})x(\d{2,5})/.exec(s);
    const fps = /Video:.*?(\d+(?:\.\d+)?)\s*fps/.exec(s) ?? /Video:.*?(\d+(?:\.\d+)?)\s*tbr/.exec(s);
    const br = /Video:.*?(\d+)\s*kb\/s/.exec(s);
    const tot = /bitrate:\s*(\d+)\s*kb\/s/.exec(s);
    return { w: sz ? +sz[1] : 0, h: sz ? +sz[2] : 0, fps: fps ? +fps[1] : 0, br: br ? +br[1] : 0, tot: tot ? +tot[1] : 0 };
  };
  const mkClip = (file, s, r, secs = 4) => {
    const res = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=${s}:r=${r}:d=${secs}`, '-f', 'lavfi', '-i', `sine=f=440:d=${secs}`, '-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'aac', '-shortest', file], { encoding: 'utf8' });
    if (res.status) throw new Error(res.stderr);
  };
  const ours = makeDir('ours'), bar = makeDir('bar');
  mkClip(path.join(ours, 'wide.mp4'), '1920x1080', 60);
  mkClip(path.join(bar, 'small.mp4'), '640x480', 25);

  const plainOut = path.join(tmp, 'plain'), { round: plain } = makeDuels({ source: ours, bar, out: plainOut, ff, pairs: 2, seconds: 4, seed: 1, sheets: false });
  const pw = probe(path.join(plainOut, plain.clips.wide.video)), ps = probe(path.join(plainOut, plain.clips.small.video));
  check('(h) without --match, output stays as it is today (1280x720 at 60 fps, no match field)',
    pw.w === 1280 && pw.h === 720 && near(pw.fps, 60, 0.1) && ps.w === 640 && ps.h === 480 && near(ps.fps, 25, 0.1) && !('match' in plain) && !('match' in plain.pairs[0]),
    `wide ${pw.w}x${pw.h}@${pw.fps} ${pw.br}kb/s, small ${ps.w}x${ps.h}@${ps.fps} ${ps.br}kb/s`);

  const matchOut = path.join(tmp, 'matched'), { round: matched } = makeDuels({ source: ours, bar, out: matchOut, ff, pairs: 2, seconds: 4, seed: 1, sheets: false, match: true });
  const mw = probe(path.join(matchOut, matched.clips.wide.video)), ms = probe(path.join(matchOut, matched.clips.small.video));
  const brGap = ms.br > 0 ? Math.abs(mw.br - ms.br) / ms.br : Infinity;
  const pm = matched.pairs[0].match;
  check('(h) --match cuts 1920x1080@60 down to <=640x480, 30 fps (60 halved) and bitrate within 15% of 640x480@25',
    mw.w <= ms.w && mw.h <= ms.h && ms.w === 640 && ms.h === 480 && near(mw.fps, 30, 0.1) && near(ms.fps, 25, 0.1) && brGap <= 0.15 && matched.match === true && pm?.fps?.matched === true && pm?.bitrate?.matched === true,
    `wide ${mw.w}x${mw.h}@${mw.fps} ${mw.br}kb/s, small ${ms.w}x${ms.h}@${ms.fps} ${ms.br}kb/s (${Number.isFinite(brGap) ? (brGap * 100).toFixed(1) : '?'}% gap)`);

  // Frame rate with no whole divisor within 20%: 30 against 25 is left alone and noted.
  const o30 = makeDir('o30'), b25 = makeDir('b25');
  mkClip(path.join(o30, 'thirty.mp4'), '640x480', 30);
  mkClip(path.join(b25, 'twentyfive.mp4'), '640x480', 25);
  const oddOut = path.join(tmp, 'odd'), { round: odd } = makeDuels({ source: o30, bar: b25, out: oddOut, ff, pairs: 2, seconds: 4, seed: 2, sheets: false, match: true });
  const o30p = probe(path.join(oddOut, odd.clips.thirty.video)), om = odd.pairs[0].match;
  check('(h) --match leaves 30 fps alone against 25 fps and records why in duels.json',
    near(o30p.fps, 30, 0.1) && om?.fps?.matched === false && /whole divisor/.test(om?.fps?.note ?? ''),
    `fps ${o30p.fps}, match.fps ${JSON.stringify(om?.fps)}`);

  // Never scale up: 320x240@24 against 640x480@48 shrinks the larger and leaves the smaller alone.
  const tiny = makeDir('tiny'), big = makeDir('big');
  mkClip(path.join(tiny, 'tiny.mp4'), '320x240', 24);
  mkClip(path.join(big, 'big.mp4'), '640x480', 48);
  const upOut = path.join(tmp, 'noscaleup'), { round: up } = makeDuels({ source: tiny, bar: big, out: upOut, ff, pairs: 2, seconds: 4, seed: 3, sheets: false, match: true });
  const tp = probe(path.join(upOut, up.clips.tiny.video)), bp = probe(path.join(upOut, up.clips.big.video));
  check('(h) --match never scales up: 640x480@48 shrinks to 320x240@24 and 320x240@24 stays as it is',
    tp.w === 320 && tp.h === 240 && near(tp.fps, 24, 0.1) && bp.w === 320 && bp.h === 240 && near(bp.fps, 24, 0.1),
    `tiny ${tp.w}x${tp.h}@${tp.fps}, big ${bp.w}x${bp.h}@${bp.fps}`);

  // Multi-pair round: one 1920x1080@60 clip against a 640x480@25 and a 1280x720@30 gets per-pair cuts, sheets and mirrored repeat.
  const multiBar = makeDir('multibar');
  fs.copyFileSync(path.join(bar, 'small.mp4'), path.join(multiBar, 'small.mp4'));
  mkClip(path.join(multiBar, 'hd.mp4'), '1280x720', 30);
  const multiOut = path.join(tmp, 'multi'), { round: multi } = makeDuels({ source: ours, bar: multiBar, out: multiOut, ff, pairs: 8, seconds: 4, seed: 1, sheets: true, match: true });
  const pSmall = multi.pairs.find(p => !p.repeat && [p.a, p.b].includes('small'));
  const pHd = multi.pairs.find(p => !p.repeat && [p.a, p.b].includes('hd'));
  const rep = multi.pairs.find(p => p.repeat), orig = rep && multi.pairs.find(p => !p.repeat && p.a === rep.b && p.b === rep.a);
  const vidFor = (p, k) => p.videos?.[p.a === k ? 'a' : 'b'] ?? multi.clips[k].video;
  const ws = pSmall && probe(path.join(multiOut, vidFor(pSmall, 'wide')));
  const wh = pHd && probe(path.join(multiOut, vidFor(pHd, 'wide')));
  check('(h) --match matches each pair to its own floor and mirrors repeats',
    !!(ws && wh && ws.w === 640 && ws.h === 360 && near(ws.fps, 30, 0.1) && wh.w === 1280 && wh.h === 720 && near(wh.fps, 30, 0.1) && rep && orig && rep.match?.size?.a?.to === orig.match?.size?.b?.to && fs.existsSync(path.join(multiOut, 'judge', `${pSmall.pair}-A.png`))),
    `vs small ${ws?.w}x${ws?.h}@${ws?.fps}, vs hd ${wh?.w}x${wh?.h}@${wh?.fps}`);

  // CLI flag --match end to end.
  const cliOut = path.join(tmp, 'cli');
  const cliRes = spawnSync(process.execPath, [path.join(HERE, 'watch.mjs'), 'duel', ours, '--bar', bar, '--match', '--pairs', '2', '--seconds', '4', '--no-sheets', '--out', cliOut], { encoding: 'utf8' });
  const cliJson = cliRes.status === 0 ? JSON.parse(fs.readFileSync(path.join(cliOut, 'duels.json'), 'utf8')) : null;
  check('(h) duel --match writes match info to duels.json from the command line',
    cliRes.status === 0 && cliJson?.match === true && cliJson?.pairs?.[0]?.match?.fps?.matched === true,
    (cliRes.stdout + cliRes.stderr).split('\n')[0]);

  fs.rmSync(tmp, { recursive: true, force: true });
}

// ─── (i) MCMC posterior draws (R-274) ────────────────────────────────────────
{
  // Exact 1D numerical quadrature for one-group 9-0 (d = s_x - s_y ~ N(0, 2 * 1.5^2)).
  const log1pexp = x => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));
  const priorVar = 2 * 1.5 * 1.5, xs = [], ws = [];
  let Z = 0;
  for (let d = -12; d <= 12; d += 0.005) {
    const w = Math.exp(-0.5 * d * d / priorVar + 9 * d - 9 * log1pexp(d));
    xs.push(d); ws.push(w); Z += w;
  }
  const exact = {};
  let cdf = 0;
  for (let i = 0; i < xs.length; i++) {
    cdf += ws[i] / Z;
    if (exact.low == null && cdf >= 0.05) exact.low = sig(xs[i]);
    if (exact.mid == null && cdf >= 0.5) exact.mid = sig(xs[i]);
    if (exact.high == null && cdf >= 0.95) exact.high = sig(xs[i]);
  }
  const qOf = (arr, p) => arr[Math.round(p * (arr.length - 1))];
  const p9 = f9.draws(4000, 1).map(d => sig(d[0] - d[1])).sort((a, b) => a - b);
  const got = { low: qOf(p9, 0.05), mid: qOf(p9, 0.5), high: qOf(p9, 0.95) };
  check('(i) 9-0 one-group draws match exact posterior quadrature',
    near(got.low, exact.low, 0.025) && near(got.mid, exact.mid, 0.025) && near(got.high, exact.high, 0.025),
    `${got.low.toFixed(3)}/${got.mid.toFixed(3)}/${got.high.toFixed(3)} against ${exact.low.toFixed(3)}/${exact.mid.toFixed(3)}/${exact.high.toFixed(3)}`);

  const f9g = fitStrengths(['o1', 'b1'], g('o1', 'b1', 1, 9), { groupOf: e => (e === 'b1' ? BAR : 'contender') });
  const p9g = f9g.draws(4000, 1).map(d => sig(d[0] - d[1])).sort((a, b) => a - b);
  const r9g = { low: qOf(p9g, 0.05), mid: qOf(p9g, 0.5), high: qOf(p9g, 0.95) };
  check('(i) 9-0 two-group draws stay inside (0, 1), are not a point, and follow the skew',
    r9g.low > 0.8 && r9g.high < 1 && r9g.high - r9g.low > 0.05 && r9g.mid > 0.96,
    `${r9g.low.toFixed(3)}/${r9g.mid.toFixed(3)}/${r9g.high.toFixed(3)}`);

  const a7 = f9.draws(20, 7).map(d => [...d]);
  const b7 = f9.draws(20, 7).map(d => [...d]);
  const a8 = f9.draws(20, 8).map(d => [...d]);
  check('(i) draws are repeatable for the same seed and differ across seeds',
    JSON.stringify(a7) === JSON.stringify(b7) && JSON.stringify(a7) !== JSON.stringify(a8));

  // Extreme one-sided truth (bar far ahead): Laplace puts the range too high and misses low.
  const ours = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6'], bars = ['b1', 'b2', 'b3', 'b4'], set = clipSet(ours, bars), clips = asClips(set);
  const truth = Object.fromEntries([...ours.map(e => [e, -2.5]), ...bars.map(e => [e, 1.5])]);
  const real = sig(-4);
  let inside = 0, maxMidGap = 0;
  for (let k = 0; k < 60; k++) {
    const r = rng(2000 + k), picks = judged(planPairs(set, { pairs: 40, seed: k + 1 }), set, truth, r);
    const s = scoreDuels({ clips, picks });
    if (real >= s.bar.rate.low && real <= s.bar.rate.high) inside++;
    const byE = Object.fromEntries(s.rows.map(row => [row.entry, row.strength]));
    const mapRate = ours.reduce((acc, e) => acc + bars.reduce((x, b) => x + sig(byE[e] - byE[b]), 0) / bars.length, 0) / ours.length;
    maxMidGap = Math.max(maxMidGap, Math.abs(s.bar.rate.mid - mapRate));
  }
  check('(i) extreme one-sided rounds hold the truth in the 90% range', inside / 60 >= 0.8, `${inside} of 60`);
  check('(i) extreme one-sided mid stays within 1 point of the MAP bar win rate', maxMidGap < 0.01, `max gap ${maxMidGap.toFixed(4)}`);
}

console.log(`\n${total - failed} of ${total} passed`);
process.exit(failed ? 1 : 0);
