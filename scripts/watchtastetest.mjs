/**
 * Known answers for the taste model (scripts/watchtaste.mjs, PLAN R-301), with
 * a made person whose rule is known.
 *
 *   (a) the likeness: alike clips are alike, a kind that tells nothing apart is
 *       left out, a thousand-number fingerprint does not outvote two measures,
 *       and a missing reading sits at the average.
 *   (b) learning: with no picks every pair is even; one pick moves the pair
 *       and clips like its two; asking either way round gives the same answer;
 *       it is surer of what it has seen.
 *   (c) unseen entries: a person who likes one measure is guessed well above a
 *       coin, one who picks at random is not. This is the check that its own
 *       score does not flatter it.
 *   (d) the next pairs: it asks where it does not know and not where it has
 *       learned two clips are level, and its questions teach it more than as
 *       many drawn at random.
 *   (e) the command: evidence, picks and marks in; guesses out that
 *       `duel --score` reads as a model's; pairs out that `duel` accepts.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gatherPicks, givenPairs, rng, scoreDuels } from './watchduel.mjs';
import { guessScore, learn, leaveOut, likeness, nextPairs, readEvidence, readGames, pickValue } from './watchtaste.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const f2 = x => x.toFixed(2);

{
  const rows = [[0, 0], [0.1, 0], [5, 5], [5, 5.1], [2.5, 2.5], null], { K, used } = likeness({ m: { rows, scale: true }, flat: { rows: rows.map(() => [3]), scale: true } }, 6);
  check('(a) near clips are alike, far ones are not, and the kind that is the same for all is left out', K[0][1] > 0.5 && K[0][2] < -0.5 && used.join() === 'm', `${f2(K[0][1])}, ${f2(K[0][2])}`);
  check('(a) a clip with no reading is like nothing in particular', K[5].every((v, i) => i === 5 || Math.abs(v) < 1e-9));
  const r = rng(3), two = Array.from({ length: 20 }, (_, i) => [i % 2, i % 2]), wide = Array.from({ length: 20 }, () => Array.from({ length: 1000 }, () => r() - 0.5));
  const both = likeness({ two: { rows: two, scale: true }, wide: { rows: wide } }, 20).K, same = [], other = [];
  for (let i = 0; i < 20; i++) for (let j = 0; j < i; j++) (i % 2 === j % 2 ? same : other).push(both[i][j]);
  const m = a => a.reduce((x, y) => x + y, 0) / a.length;
  check('(a) a thousand numbers of noise do not drown two that matter', m(same) - m(other) > 0.6, `${f2(m(same))} against ${f2(m(other))}`);
}

// A made world: 30 entries of two takes; a take has a movement (4 measures) and a fingerprint (40 numbers) that carries the entry's look.
const world = seed => {
  const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), clips = [];
  for (let e = 0; e < 30; e++) { const mv = [g(), g(), g(), g()], look = Array.from({ length: 40 }, g); for (let t = 0; t < 2; t++) clips.push({ entry: `e${e}`, mv: mv.map(x => x + 0.2 * g()), fp: look.map(x => x + 0.3 * g()) }); }
  const { K } = likeness({ movement: { rows: clips.map(c => c.mv), scale: true }, fingerprint: { rows: clips.map(c => c.fp) } }, clips.length);
  const likes = (a, b) => (r() < 1 / (1 + Math.exp(3 * (clips[b].mv[1] - clips[a].mv[1]))) ? 1 : 0), coin = () => (r() < 0.5 ? 1 : 0);
  const pairs = n => Array.from({ length: n }, () => { let a, b; do { a = Math.floor(r() * 60); b = Math.floor(r() * 60); } while (clips[a].entry === clips[b].entry); return [a, b]; });
  return { clips, K, likes, coin, pairs, entry: clips.map(c => c.entry) };
};
{
  const w = world(1), none = learn(w.K, []).ask(0, 5);
  check('(b) with no picks every pair is even', none.p === 0.5 && none.diff === 0);
  const one = learn(w.K, [{ a: 0, b: 10, y: 1 }]), q = one.ask(0, 10), back = one.ask(10, 0);
  check('(b) one pick moves its pair, and the other takes of its two entries the same way', q.p > 0.55 && one.ask(1, 11).p > 0.52, `${f2(q.p)}, ${f2(one.ask(1, 11).p)}`);
  check('(b) the same answer whichever clip comes first', near(q.p + back.p, 1, 1e-9));
  check('(b) surer of what it has seen', q.sd < none.sd && q.sd < one.ask(20, 40).sd, `${f2(q.sd)} against ${f2(one.ask(20, 40).sd)}`);
}
{
  let right = 0, of = 0, bits = 0, cr = 0, co = 0, cb = 0;
  for (let s = 1; s <= 5; s++) {
    const w = world(s), p = w.pairs(70), a = guessScore(leaveOut(w.K, p.map(([x, y]) => ({ a: x, b: y, y: w.likes(x, y) })), w.entry)), c = guessScore(leaveOut(w.K, p.map(([x, y]) => ({ a: x, b: y, y: w.coin() })), w.entry));
    right += a.right; of += a.of; bits += a.bits / 5; cr += c.right; co += c.of; cb += c.bits / 5;
  }
  check('(c) a person with a rule, 70 picks each, on entries it never saw judged: well over a coin', right / of > 0.65 && bits < 0.95, `${right} of ${of}, ${f2(bits)} bits`);
  check('(c) a person who picks by coin: a coin, and it does not claim better', near(cr / co, 0.5, 0.08) && cb > 0.98, `${cr} of ${co}, ${f2(cb)} bits`);
}
{
  // The same people answering on five points: how far apart the two felt, noise and all, decides whether it is "by a lot".
  let plain = 0, graded = 0; const n = 12;
  for (let s = 21; s < 21 + n; s++) {
    const w = world(s), r = rng(s + 900), felt = w.pairs(40).map(([a, b]) => { const u = r(); return [a, b, 3 * (w.clips[a].mv[1] - w.clips[b].mv[1]) + Math.log(u / (1 - u))]; });
    const picks = felt.map(([a, b, d]) => ({ a, b, win: d > 0 ? 'a' : 'b', strength: d > 2.5 ? 1 : d > 0 ? 2 : d > -2.5 ? 4 : 5 })), test = w.pairs(300).map(([a, b]) => ({ a, b, y: w.clips[a].mv[1] > w.clips[b].mv[1] ? 1 : 0 }));
    const score = f => { const t = learn(w.K, picks.map(p => ({ a: p.a, b: p.b, y: f(p) }))); return guessScore(test.map(g => ({ ...g, ...t.ask(g.a, g.b) }))).right / 300 / n; };
    plain += score(p => pickValue({ win: p.win })); graded += score(pickValue);
  }
  check('(c) 40 answers on five points teach it more than the same 40 as plain wins', graded > plain, `${(100 * graded).toFixed(1)}% against ${(100 * plain).toFixed(1)}% of 3600 unseen pairs`);
  check('(c) a pick from before the scale, a tie and both slight answers', pickValue({ win: 'a' }) === 1 && pickValue({ win: 'b' }) === 0 && pickValue({ win: 'tie', strength: 3 }) === 0.5 && pickValue({ win: 'a', strength: 2 }) === 0.75 && pickValue({ win: 'b', strength: 4 }) === 0.25);
}
{
  const w = world(2), level = []; for (let i = 0; i < 25; i++) level.push({ a: 0, b: 10, y: i % 2 });
  const m = learn(w.K, level), known = m.ask(0, 10), fresh = m.ask(20, 40);
  check('(d) two clips learned to be level are not worth asking about; two unseen are', near(known.p, 0.5, 0.06) && known.teaches < fresh.teaches / 3, `${known.teaches.toFixed(3)} against ${fresh.teaches.toFixed(3)} bits`);
  const list = nextPairs(w.K, level, 60, { count: 12, each: 2, ok: (a, b) => w.entry[a] !== w.entry[b] }), uses = {};
  list.forEach(p => [p.a, p.b].forEach(k => { uses[k] = (uses[k] ?? 0) + 1; }));
  check('(d) twelve pairs, none twice, no clip over twice, never two takes of one entry', list.length === 12 && new Set(list.map(p => `${p.a},${p.b}`)).size === 12 && Math.max(...Object.values(uses)) <= 2 && list.every(p => w.entry[p.a] !== w.entry[p.b]));
  let ask = 0, luck = 0;
  for (let s = 11; s <= 16; s++) {
    const v = world(s), test = v.pairs(300).map(([a, b]) => ({ a, b, y: v.clips[a].mv[1] > v.clips[b].mv[1] ? 1 : 0 })), ans = l => l.map(([a, b]) => ({ a, b, y: v.likes(a, b) }));
    const score = games => { const t = learn(v.K, games); return guessScore(test.map(g => ({ ...g, ...t.ask(g.a, g.b) }))).right / test.length; };
    ask += score(ans(nextPairs(v.K, [], 60, { count: 24, ok: (a, b) => v.entry[a] !== v.entry[b] }).map(p => [p.a, p.b]))) / 6; luck += score(ans(v.pairs(24))) / 6;
  }
  check('(d) 24 pairs it chose teach it at least as much as 24 drawn at random', ask >= luck, `${f2(ask)} against ${f2(luck)} right on 300 unseen pairs`);
}
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taste-')), at = f => path.join(dir, f), w = world(4), key = i => `${w.entry[i]}--${(i % 2) + 1}`;
  const cli = fileURLToPath(new URL('../bin/reelreader.mjs', import.meta.url)), run = (...a) => { const r = spawnSync(process.execPath, [cli, 'taste', ...a], { cwd: dir, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
  const clips = Object.fromEntries(w.clips.map((c, i) => [key(i), { entry: c.entry, movement: { speed: c.mv[0], swirl: c.mv[1], alive: i === 7 ? null : c.mv[2], breath: c.mv[3] }, fingerprint: c.fp }]));
  fs.writeFileSync(at('evidence.json'), JSON.stringify({ clips }));
  const round = (name, n) => { const pairs = w.pairs(n).map(([a, b], i) => ({ pair: `P${i + 1}`, a: key(a), b: key(b) })), used = new Set(pairs.flatMap(p => [p.a, p.b])), o = { reelreader: 'duels', title: name, clips: Object.fromEntries([...used].map(k => [k, { entry: clips[k].entry, group: 'contender' }])), pairs };
    return { ...o, judge: 'person', kind: 'person', picks: pairs.map(p => ({ pair: p.pair, win: clips[p.a].movement.swirl > clips[p.b].movement.swirl ? 'a' : 'b' })) }; };
  const past = round('one', 60), next = round('two', 30);
  fs.writeFileSync(at('picks.json'), JSON.stringify(past)); fs.writeFileSync(at('duels.json'), JSON.stringify({ ...next, picks: undefined }));
  const ev = readEvidence([{ clips }]);
  check('(e) evidence: measures and a fingerprint told apart, a missing number kept as missing', ev.kinds.movement.scale && !ev.kinds.fingerprint.scale && ev.kinds.movement.rows[7][2] === null && ev.keys.length === 60);
  const two = readEvidence([{ clips }, { clips: { [key(3)]: { heard: [1, 2] } } }]);
  check('(e) a second file adds to a clip and takes nothing from it', two.kinds.heard.rows[3]?.length === 2 && two.kinds.heard.rows[4] === null && two.kinds.movement.rows[3] && two.entry[3] === w.entry[3]);
  const moved = i => ({ liquid: { followed: 0.5, speed: i, fast: 2 * i, alive: 0.4, swirl: 0.3, oneWay: 0.2, steady: null, breath: 1 }, camera: { glideShare: 0 }, arrivals: null });
  fs.mkdirSync(at('batch')); fs.writeFileSync(at('batch/batch.json'), JSON.stringify({ rows: w.clips.map((_, i) => ({ key: key(i), folder: `c${i}` })) }));
  w.clips.forEach((_, i) => { fs.mkdirSync(at(`batch/c${i}`)); fs.writeFileSync(at(`batch/c${i}/design.json`), JSON.stringify({ movement: moved(i + 1) })); });
  const fb = run('--evidence', 'batch', 'picks.json');
  check('(e) a batch folder is evidence too, by each clip\'s movement', fb.code === 0 && /60 pairs over 60 clips, from movement/.test(fb.out), fb.out.split('\n')[0]);
  const mk = readGames([{ marks: { [key(0)]: 4, [key(2)]: 2, [key(4)]: 4, gone: 1 } }], ev.keys);
  check('(e) marks: a game for each two marked differently, a clip not in the evidence counted and left out', mk.games.length === 2 && mk.unknown === 3 && mk.games[0].y === 1, `${mk.games.length} games, ${mk.unknown} left out`);
  const g = run('--evidence', 'evidence.json', 'picks.json', '--guess', 'duels.json');
  const said = g.code === 0 ? JSON.parse(fs.readFileSync(at('taste-picks.json'), 'utf8')) : null;
  const st = said && scoreDuels(gatherPicks([next, said]));
  check('(e) its guesses at a new round are read by duel --score as a model\'s, beside the person\'s', st?.models[0]?.judge === 'taste model' && st.models[0].of >= 25 && st.models[0].same / st.models[0].of > 0.6 && st.picks === 30, st ? `${st.models[0].same} of ${st.models[0].of}` : g.out);
  check('(e) it says how it did on entries it had not seen', /never seen judged: \d+ of \d+ right/.test(g.out), g.out.split('\n')[1]);
  const n = run('--evidence', 'evidence.json', 'picks.json', '--next', '10', '--without', 'e0,e1');
  const plan = n.code === 0 ? JSON.parse(fs.readFileSync(at('pairs.json'), 'utf8')).pairs : [];
  check('(e) --next writes pairs, none with an entry held back', plan.length === 10 && !plan.some(p => /^e[01]--/.test(p.a) || /^e[01]--/.test(p.b)), n.out.trim().split('\n').at(-1));
  const list = Object.keys(clips).map(k => ({ key: k })), dealt = givenPairs(list, plan, 5), pk = p => [p.a, p.b].sort().join();
  check('(e) duel keeps the plan\'s pairs, deals the sides evenly and adds a repeat', dealt.length === 11 && dealt[10].repeat && dealt[10].a === dealt[0].b && plan.every(p => dealt.some(d => pk(d) === pk(p))) && dealt.slice(0, 10).filter(d => plan.some(p => p.a === d.a && p.b === d.b)).length === 5);
  let threw = ''; try { givenPairs(list, [{ a: 'nobody--1', b: key(0) }]); } catch (e) { threw = e.message; }
  check('(e) a plan naming a clip that is not there is refused by name', /nobody--1/.test(threw), threw);
  // Views: half the entries macro. The person always takes the macro one across views, so those picks say nothing about the rest.
  const views = Object.fromEntries([...new Set(w.entry)].map((e, i) => [e, i % 2 ? 'macro' : 'wide'])); fs.writeFileSync(at('views.json'), JSON.stringify(views));
  const viewOf = k => views[k.replace(/--\d+$/, '')], across = past.pairs.filter(p => viewOf(p.a) !== viewOf(p.b)).length;
  const v = run('--evidence', 'evidence.json', 'picks.json', '--next', '12', '--views', 'views.json');
  const vp = v.code === 0 ? JSON.parse(fs.readFileSync(at('pairs.json'), 'utf8')).pairs : [];
  check('(e) with views, picks across them are left out and counted', across > 0 && v.out.includes(`${across} left out for setting different views`), v.out.split('\n')[0]);
  check('(e) with views, no pair asked for crosses them', vp.length === 12 && vp.every(p => viewOf(p.a) === viewOf(p.b)), `${vp.filter(p => viewOf(p.a) !== viewOf(p.b)).length} of ${vp.length} cross`);
  let crossed = ''; try { givenPairs(list.map(c => ({ ...c, view: viewOf(c.key) })), [{ a: Object.keys(clips).find(k => viewOf(k) === 'macro'), b: Object.keys(clips).find(k => viewOf(k) === 'wide') }]); } catch (e) { crossed = e.message; }
  check('(e) a plan that crosses views is refused, with both named', /\(macro\) and .*\(wide\)/.test(crossed), crossed);
  const bad = run('picks.json');
  check('(e) no evidence: the usage, and a failing code', bad.code === 2 && /--evidence/.test(bad.out));
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
