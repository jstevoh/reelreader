#!/usr/bin/env node
/**
 * The autorater and the losses (PLAN R-290, scripts/watchjudge.mjs and the
 * score's side in watchduel.mjs), on made judges whose taste is known. No
 * real model is called: what one is worth is measured against people, round by
 * round, and docs/duels.md holds the figures.
 *
 *   node scripts/watchjudgetest.mjs
 *
 *   (a) an answer is found in fences, chatter and a draft before it; one with
 *       no pick, or a word that is not on the list, is not made up for;
 *   (b) a clip has to win both ways round: a judge who takes whichever comes
 *       first gets every pair a tie, and one with a real taste keeps its picks;
 *   (c) the gaps: over 40 made rounds a planted measure is found, and measures
 *       of pure noise reach p 0.05 no more than 8 times in 100;
 *   (d) the score: an autorating is headed as one, says nobody has checked it
 *       or how often it matched people, and never enters a person's standing;
 *       an account of a loss is taken only from a judge who picked that winner;
 *   (e) end to end with a command as the judge: it sees four pictures and
 *       nothing else, a finished pair is not asked twice, a missing command and
 *       a judge that answers nonsense exit 2 with a reason, and a model judge's
 *       clips can be read so a loss carries measures; with --taste it also gets
 *       what the person liked and passed over, never a clip of the pair's entries;
 *   (f) an Ollama judge sends the four pictures to this computer's own server.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findFfmpeg } from './watch.mjs';
import { BAR, REASONS, pairGaps, ratedClips, rng, scoreDuels, standingLines } from './watchduel.mjs';
import { joinAnswers, judgeFrom, parseAnswer, tasteSheets } from './watchjudge.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let total = 0, failed = 0;
const check = (name, ok, seen = '') => { total++; if (!ok) failed++; console.log(`${ok ? ' ok ' : 'FAIL'} ${name}${seen ? ` — ${seen}` : ''}`); };

// ─── (a) reading an answer ───────────────────────────────────────────────────
{
  const say = t => parseAnswer(t, REASONS);
  const full = say('Looking at both...\n```json\n{"win":"Second","wow":["second"],"why":["light","glitter"],"has":"depth","weakest":"flat  colour","frame":7}\n```\nHope that helps {really}.');
  check('(a) found in a fence with words round it', full?.win === 'second' && full.wow[0] === 'second' && full.frame === 7 && full.weakest === 'flat colour', JSON.stringify(full));
  check('(a) a reason not on the list is left out', full.why.join() === 'light');
  check('(a) the last answer counts, not a draft', say('{"win":"first"} no, wait: {"win":"second"}').win === 'second');
  check('(a) no pick is no answer', say('I like them both') === null && say('{"win":"both"}') === null && say('') === null);
  check('(a) a frame that is not on the sheet is dropped', say('{"win":"first","frame":19}').frame === null);
}

// ─── (b) both ways round ─────────────────────────────────────────────────────
{
  const ans = (win, more = {}) => ({ win, wow: [], why: [], has: '', weakest: '', frame: null, ...more });
  const sided = joinAnswers(ans('first'), ans('first')), real = joinAnswers(ans('first', { why: ['light', 'colour'], wow: ['first'] }), ans('second', { why: ['colour'], wow: ['second'], weakest: 'still', frame: 3 }));
  check('(b) always the first clip: a tie, and said to have flipped', sided.win === 'tie' && sided.flipped === true);
  check('(b) the same clip both ways: a pick, with the shared reason first', real.win === 'a' && real.why[0] === 'colour' && real.wow.join() === 'a' && real.frame === 3, JSON.stringify(real));
  const once = joinAnswers(ans('first', { wow: ['first'] }), ans('tie'));
  check('(b) sure one way and not the other is a tie, not a flip', once.win === 'tie' && !once.flipped && !once.wow.length);
}

// ─── (c) what winners have more of ───────────────────────────────────────────
{
  let found = 0, noise = 0, tried = 0;
  for (let k = 0; k < 40; k++) {
    const r = rng(900 + k), clips = {}, picks = [];
    for (let i = 0; i < 16; i++) clips[`c${i}`] = { entry: `c${i}`, group: 'contender', read: { depth: r(), n1: r(), n2: r(), n3: r(), n4: r(), n5: r() } };
    for (let i = 0; i < 24; i++) {
      const a = `c${Math.floor(r() * 16)}`; let b = a; while (b === a) b = `c${Math.floor(r() * 16)}`;
      const better = clips[a].read.depth > clips[b].read.depth ? 'a' : 'b';
      picks.push({ a, b, win: r() < 0.85 ? better : better === 'a' ? 'b' : 'a' });
    }
    const g = pairGaps(clips, picks, { draws: 300 });
    if (g.measures.find(m => m.measure === 'depth').p <= 0.05) found++;
    for (const m of g.measures) if (m.measure !== 'depth') { tried++; if (m.p <= 0.05) noise++; }
  }
  check('(c) a measure the picks follow 85 times in 100 is found', found >= 36, `${found} of 40 rounds`);
  check('(c) noise reaches p 0.05 about as often as it should', noise / tried <= 0.08, `${noise} of ${tried}`);
}

// ─── (d) the autorating and the losses ───────────────────────────────────────
{
  const clips = Object.fromEntries([...Array.from({ length: 22 }, (_, i) => [`o${i}`, 'contender']), ['b1', BAR]].map(([k, group]) => [k, { entry: k, group }]));
  const people = Array.from({ length: 22 }, (_, i) => ({ pair: `P${i}`, a: `o${i}`, b: 'b1', win: 'b', judge: 'person', kind: 'person' }));
  const model = right => people.map((p, i) => ({ ...p, win: i < right ? 'b' : 'a', judge: 'm', kind: 'model', has: 'depth', weakest: 'flat colour', at: 65, asks: ['first', 'second'] }));
  const alone = scoreDuels({ clips, picks: model(20) }, { by: 'm' }), both = scoreDuels({ clips, picks: [...people, ...model(20)] }, { by: 'm' }), person = scoreDuels({ clips, picks: [...people, ...model(20)] });
  const text = s => standingLines(s).join('\n');
  check('(d) alone it says nobody has checked it', /This is an autorating/.test(text(alone)) && /Nobody has judged the same pairs/.test(text(alone)) && !/by \d+ (person|people)/.test(text(alone)));
  check('(d) beside people it says how often it matched them', both.auto.trust.same === 20 && both.auto.trust.of === 22 && /20 of 22/.test(text(both)));
  check('(d) against the bar alone it earns nothing, and the rule is printed beside it', /not yet shown to tell versions apart/.test(text(both)) && /matched on 20 of 22, where always taking the bar's clip matches on 22/.test(text(both)));
  const always = text(scoreDuels({ clips, picks: [...people, ...model(22)] }, { by: 'm' }));
  check('(d) a judge that takes the bar every time is said to', /it took the bar's clip every time/.test(always) && /do not act on it/.test(always));
  const level = { ...clips, b1: { entry: 'b1', group: 'contender' } }, inside = n => text(scoreDuels({ clips: level, picks: [...people, ...model(n)] }, { by: 'm' }));
  check('(d) 20 of 22 between versions may sort them, 13 may not', /use it to sort versions/.test(inside(20)) && /do not act on it/.test(inside(13)));
  check('(d) a judge no better than a coin is not to be acted on', /do not act on it/.test(text(scoreDuels({ clips, picks: [...people, ...model(12)] }, { by: 'm' }))));
  check('(d) the person\'s standing is theirs alone', !person.auto && person.bar.won === 0 && both.bar.won === 2 && !/This is an autorating/.test(text(person)));
  check('(d) an account comes only from a judge who picked that winner', person.losses.length === 22 && person.losses.filter(l => l.account).length === 20 && /see 1:05/.test(text(person)), `${person.losses.filter(l => l.account).length} of ${person.losses.length}`);
  let threw = ''; try { scoreDuels({ clips, picks: model(20) }); } catch (e) { threw = e.message; }
  check('(d) a model\'s picks alone never make a person\'s standing', /no picks by a person/.test(threw), threw);
}

// ─── (e) end to end, a command as the judge ──────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'judge test ')), ff = findFfmpeg();
{
  const ours = path.join(tmp, 'ours'), bar = path.join(tmp, 'bar'), out = path.join(tmp, 'round one');
  fs.mkdirSync(ours); fs.mkdirSync(bar);
  // The bar is colour bars that move; ours a flat grey. The judge likes the bigger file, which is the busier picture.
  const made = (file, src) => { const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-c:v', 'mpeg4', '-q:v', '3', file], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };
  made(path.join(ours, 'fog.mp4'), 'color=c=gray:s=320x200:r=30:d=5'); made(path.join(ours, 'mist.mp4'), 'color=c=navy:s=320x200:r=30:d=5');
  made(path.join(bar, 'famous.mp4'), 'testsrc2=s=320x200:r=30:d=5'); made(path.join(bar, 'known.mp4'), 'mandelbrot=s=320x200:r=30,trim=duration=5');
  const log = path.join(tmp, 'asked.log'), fake = path.join(tmp, 'judge.mjs');
  fs.writeFileSync(fake, `import fs from 'node:fs';
let q = ''; for await (const d of process.stdin) q += d;
const files = fs.readdirSync('.').sort(), big = f => fs.statSync(f).size;
fs.appendFileSync(${JSON.stringify(log)}, files.join() + '|' + /fog|mist|famous|known/i.test(q + process.cwd()) + '|' + (process.env.REELREADER_PICTURES ?? '').split('\\n').length + '\\n');
const win = big('first.png') > big('second.png') ? 'first' : 'second';
console.log('Here you are: ' + JSON.stringify({ win, wow: [], why: ['detail'], has: 'detail to look at', weakest: 'nothing happens', frame: 7 }));
`);
  const cli = (...a) => spawnSync(process.execPath, [path.join(HERE, 'watch.mjs'), 'duel', ...a], { encoding: 'utf8' });
  const cmd = `"${process.execPath}" "${fake}"`;
  const one = cli(ours, '--bar', bar, '--pairs', '4', '--seconds', '4', '--mute', '--out', out, '--judge', cmd);
  const asked = () => fs.readFileSync(log, 'utf8').trim().split('\n');
  const file = path.join(out, 'judge', 'picks.json'), picks = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { picks: [] };
  check('(e) the round is judged and rated', one.status === 0 && /This is an autorating/.test(one.stdout) && fs.existsSync(path.join(out, 'judge', 'autorating.md')), (one.stderr || one.stdout).split('\n')[0]);
  check('(e) each pair is asked twice, on four pictures and nothing else, with no name', asked().length === 8 && asked().every(l => l === 'first-motion.png,first.png,second-motion.png,second.png|false|4'), `${asked().length} asks, ${[...new Set(asked())].join(' ; ')}`);
  check('(e) its taste is what comes out: the busy clips win', picks.picks.length === 4 && picks.kind === 'model' && picks.picks.every(p => picks.clips[p[p.win]]?.group === BAR), picks.picks.map(p => p.win).join());
  check('(e) frame 7 of a 4 s clip is 2 s in', picks.picks.every(p => p.at === 2), String(picks.picks[0]?.at));
  const n = asked().length, two = cli(out, '--judge', cmd, '--reads');
  check('(e) a finished round is not asked again', two.status === 0 && asked().length === n, `${asked().length - n} more asks`);
  const auto = JSON.parse(fs.readFileSync(path.join(out, 'judge', 'autorating.json'), 'utf8')), round = JSON.parse(fs.readFileSync(path.join(out, 'duels.json'), 'utf8'));
  check('(e) --reads measures the clips, and the losses carry the measures', Object.values(round.clips).every(c => Number.isFinite(c.read?.motion ?? c.read?.colourfulness ?? NaN) || Object.values(c.read ?? {}).some(Number.isFinite)) && auto.losses.length === 4 && auto.losses.every(l => l.differs.length && l.account.weakest === 'nothing happens'), auto.losses[0]?.differs.map(d => d.measure).join());
  // Taught: a folder of eight marked clips, one of them called fog as one of ours is.
  const rated = path.join(tmp, 'rated'); fs.mkdirSync(rated);
  const shades = { fog: 5, r1: 5, r2: 4, r3: 4, r4: 4, g1: 1, g2: 2, g3: 1, g4: 2 };
  for (const k of Object.keys(shades)) made(path.join(rated, `${k}.mp4`), `color=c=${k === 'fog' ? 'blue' : k[0] === 'r' ? 'red' : 'green'}:s=320x200:r=30:d=2`);
  fs.writeFileSync(path.join(rated, 'ratings.json'), JSON.stringify(Object.fromEntries(Object.entries(shades).map(([k, overall]) => [k, { overall }]))));
  const known = ratedClips(rated, ff), to = path.join(tmp, 'to'), strips = path.join(tmp, 'strips'); fs.mkdirSync(to); fs.mkdirSync(strips);
  tasteSheets(known, { a: 'fog', b: 'famous' }, { to, strips }, ff);
  const mean = f => [...spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-i', path.join(to, f), '-vf', 'crop=iw:ih-60:0:30,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']).stdout];
  const [liked, passed] = [mean('liked.png'), mean('passed-over.png')];
  check('(e) the taste pictures: the liked are the liked, and no clip of the pair\'s own entries is in them', liked[0] > 100 && liked[2] < 40 && passed[1] > 50 && passed[0] < 40, `liked ${liked}, passed over ${passed}`);
  const taught = cli(out, '--judge', cmd, '--taste', rated), after = asked().slice(n);
  check('(e) taught, it is another judge: every pair asked again, with the two pictures', taught.status === 0 && after.length === 8 && after.every(l => l.startsWith('first-motion.png,first.png,liked.png,passed-over.png,') && l.endsWith('|6')) && /shown your taste/.test(taught.stdout), after[0]);
  const person = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(path.join(out, 'picks.json'), JSON.stringify({ ...person, judge: 'person', kind: 'person' }));
  const fromRound = ratedClips(out, ff);
  check('(e) a finished round teaches too: what was picked ranks over what was not', fromRound.length === 4 && Math.min(...fromRound.filter(c => /famous|known/.test(c.entry)).map(c => c.liking)) > Math.max(...fromRound.filter(c => /fog|mist/.test(c.entry)).map(c => c.liking)));
  const bad = path.join(tmp, 'bad.mjs'); fs.writeFileSync(bad, 'console.log("They are both lovely.")');
  fs.rmSync(file);
  const refused = [['a command that is not there', cli(out, '--judge', 'no-such-judge-here'), /answered nothing/], ['a judge that gives no pick', cli(out, '--judge', `"${process.execPath}" "${bad}"`), /not the JSON asked for/], ['too few clips to teach from', cli(out, '--judge', cmd, '--taste', out), /at least six judged clips/], ['a taste folder with neither', cli(out, '--judge', cmd, '--taste', ours), /neither a round/], ['a finished round with nothing to do', cli(out), /finished round/]];
  for (const [what, r, re] of refused) check(`(e) ${what} exits 2 with a reason`, r.status === 2 && re.test(r.stderr) && !/\n\s+at /.test(r.stderr), r.stderr.trim().split('\n').pop());
}

// ─── (f) Ollama ──────────────────────────────────────────────────────────────
{
  const dir = path.join(tmp, 'four'); fs.mkdirSync(dir);
  const names = ['first.png', 'first-motion.png', 'second.png', 'second-motion.png'];
  names.forEach((f, i) => fs.writeFileSync(path.join(dir, f), `picture ${i}`));
  let got = null;
  const server = http.createServer((q, s) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { got = { url: q.url, ...JSON.parse(b) }; s.end(JSON.stringify({ message: { content: '{"win":"second"}' } })); }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const was = process.env.OLLAMA_HOST; process.env.OLLAMA_HOST = `127.0.0.1:${server.address().port}`;
  const j = judgeFrom('ollama:some-model', REASONS), text = await j.ask(dir);
  check('(f) four pictures in order, to the local server', got.url === '/api/chat' && got.model === 'some-model' && got.messages[0].images.map(x => Buffer.from(x, 'base64').toString()).join() === 'picture 0,picture 1,picture 2,picture 3' && parseAnswer(text, REASONS).win === 'second');
  await new Promise(r => server.close(r));
  let why = ''; try { await judgeFrom('ollama:some-model', REASONS).ask(dir); } catch (e) { why = e.message; }
  check('(f) no server is said plainly', /not answering/.test(why), why);
  if (was == null) delete process.env.OLLAMA_HOST; else process.env.OLLAMA_HOST = was;
}
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`\n${total - failed} of ${total} passed`);
process.exit(failed ? 1 : 0);
