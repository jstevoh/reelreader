/**
 * Every read's weights can be moved by whoever runs reelreader, and nothing
 * moves when nobody does (PLAN R-150, scripts/watchweights.mjs).
 *
 * (a) the merge rules on made sections: deep merge, lists replaced whole, a
 *     number stays a number, a band with no default takes a list, an unknown
 *     key or the wrong kind is an error naming the path.
 * (b) with no config every section's weights are its defaults, the very
 *     object, and the old exported names still read the defaults.
 * (c) a named config moves a read by a known amount: two cuts 0.2 s apart are
 *     one at the default sameSec (0.33 s) and two at 0.1; the report card's
 *     scores drop by the change in bandScore exactly; checkWeights lists both
 *     changes; an unknown section fails before any work.
 * (d) a config merely found in the folder the command runs in keeps its
 *     places but not its weights; useWeights() goes over the config's.
 * (e) WEIGHTED names every module that defines weights, and docs/weights.md
 *     names every key of every section (and no key that is not one).
 * (f) end to end on a made clip: watchVideo with `weights` writes design.json
 *     `weights` and a summary line; without, neither, and every other number
 *     is the same.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useConfig, loadConfig } from './watchconfig.mjs';
import { defineWeights, mergeWeights, weightsFor, useWeights, checkWeights, allWeights, WEIGHTED, defaultWeights } from './watchweights.mjs';
import { hardCuts, cutWeights, WIN_S, SAME_S, BLEND } from './watchcuts.mjs';
import { reportCard, REAL_SHOW_CARDS } from './watchcard.mjs';
import { HOOK_S, MIN_SHOTS, PENALTY, SIGMA_FLOOR, SPLIT_RATIO } from './watchpace.mjs';
import { REPEAT } from './watchrepeat.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-weights-'));
const cfgFile = (name, body) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(body)); return f; };

// ─── (a) the merge rules ─────────────────────────────────────────────────────
{
  const base = { a: 1, deep: { b: 2, c: 3 }, list: [1, 2], band: null, word: 'x' };
  const m = mergeWeights(base, { deep: { c: 30 }, list: [5, 6, 7], band: [0.1, 0.2] }, 'w.t');
  check('(a) objects merge deep, lists replace whole, a band with no default takes a list', m.a === 1 && m.deep.b === 2 && m.deep.c === 30 && m.list.join() === '5,6,7' && m.band.join() === '0.1,0.2', JSON.stringify(m));
  check('(a) an unknown key names its path and the known keys', throws(() => mergeWeights(base, { deep: { bb: 1 } }, 'w.t'), /^w\.t\.deep\.bb is not a weight \(known: b, c\)/));
  check('(a) a string where a number goes is an error, not a NaN', throws(() => mergeWeights(base, { a: '2' }, 'w.t'), /w\.t\.a should be a number/));
  check('(a) so is Infinity, a list of the wrong kind, a value where an object goes', throws(() => mergeWeights(base, { a: 1e999 }, 'w.t'), /number/) && throws(() => mergeWeights(base, { list: ['1'] }, 'w.t'), /list of numbers/) && throws(() => mergeWeights(base, { deep: 4 }, 'w.t'), /should be an object/));
  check('(a) a section is camelCase and defined once', throws(() => defineWeights('Bad-name', {}), /camelCase/) && throws(() => defineWeights('cuts', {}), /defined twice/));
}

// ─── (b) no config: the defaults, the very objects ───────────────────────────
useConfig(cfgFile('none.json', {}));
{
  const secs = await allWeights();
  const same = [...secs.keys()].filter(k => weightsFor(k) === secs.get(k).defaults);
  check('(b) with no weights in the config every section is its defaults, the same object', same.length === secs.size && secs.size >= 6, `${same.length} of ${secs.size}: ${[...secs.keys()].join(', ')}`);
  check('(b) and nothing is reported changed', (await checkWeights()).length === 0);
  const old = [WIN_S, SAME_S, BLEND, HOOK_S, MIN_SHOTS, PENALTY, SIGMA_FLOOR, SPLIT_RATIO, REPEAT.hold, REPEAT.loopGap].join();
  check('(b) the old exported names still read the defaults', old === '0.6,0.33,0.8,3,4,5,0.15,1.5,0.1,2', old);
}

// ─── (c) a named config moves reads by known amounts ─────────────────────────
// Rows at 10 a second: shot A to 5.0 s, shot B for 0.2 s, shot C after. The default
// keeps cuts 0.33 s apart from being two; at sameSec 0.1 the 0.2 s shot is its own.
const hist = i => Array.from({ length: 64 }, (_, j) => ([i * 9, i * 9 + 2, i * 9 + 4].includes(j) ? 0.8 / 3 : 0.2 / 61));
const rowsFor = () => Array.from({ length: 100 }, (_, k) => {
  const t = k / 10, shot = t < 5 - 1e-9 ? 0 : t < 5.2 - 1e-9 ? 1 : 2;
  return { t, hist: hist(shot), motion: k === 50 || k === 52 ? 20 : 1, title: false };
});
const read = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'docs', 'demo', 'design.json'), 'utf8'));
{
  const before = hardCuts(rowsFor(), 10).map(k => k / 10);
  const cardBefore = reportCard(read).canons.map(c => c.score);
  useConfig(cfgFile('moved.json', { weights: { cuts: { hard: { sameSec: 0.1 } }, card: { bandScore: 8.0 } } }));
  const after = hardCuts(rowsFor(), 10).map(k => k / 10);
  check('(c) cuts 0.2 s apart: one at the default sameSec, two at 0.1', before.join() === '5' && after.join() === '5,5.2', `${before.join()} then ${after.join()}`);
  const cardAfter = reportCard(read).canons.map(c => c.score);
  // A canon scored from distances (not capped at 10, not held at a still's 0.5) drops by exactly 1.0.
  const drops = cardBefore.map((b, i) => (b == null || cardAfter[i] == null ? null : Math.round((b - cardAfter[i]) * 10) / 10));
  check('(c) bandScore 9 to 8 lowers every distance-scored canon by 1.0', drops.filter(d => d != null).some(d => d === 1) && drops.every(d => d == null || d === 1 || d === 0), `before ${cardBefore.join(' ')}, after ${cardAfter.join(' ')}`);
  const changed = await checkWeights();
  check('(c) checkWeights lists each change with its default', changed.map(c => `${c.path}:${c.default}>${c.value}`).join() === 'card.bandScore:9>8,cuts.hard.sameSec:0.33>0.1', JSON.stringify(changed));
  check('(c) the merged weights are frozen', Object.isFrozen(cutWeights().hard) && cutWeights().hard.sameSec === 0.1);
  useConfig(cfgFile('unknown.json', { weights: { cutz: { hard: {} } } }));
  let msg = '';
  await checkWeights().catch(e => { msg = e.message; });
  check('(c) an unknown section fails, naming the file and the known sections', /weights\.cutz \(.*unknown\.json\) is not a section \(known: .*cuts/.test(msg), msg);
  useConfig(cfgFile('kind.json', { weights: { card: { steps: { unity: { hues: 'one' } } } } }));
  msg = '';
  await checkWeights().catch(e => { msg = e.message; });
  check('(c) a wrong kind deep inside fails with the whole path', /weights\.card \(.*kind\.json\)\.steps\.unity\.hues should be a number/.test(msg), msg);
}

// ─── (d) a found config keeps its places, not its weights; useWeights goes over ──
{
  const folder = path.join(dir, 'downloaded');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'reelreader.config.json'), JSON.stringify({ scratch: 'found', weights: { card: { bandScore: 1 } } }));
  useConfig(null); // no --config in force, as on a plain run
  const found = loadConfig({ cwd: folder, env: {}, here: path.join(dir, 'elsewhere'), fresh: true });
  check('(d) a found config keeps its places but not its weights, and says it skipped them', found.scratch === 'found' && found.weights === null && found.weightsSkipped === true);
  const named = loadConfig({ file: path.join(folder, 'reelreader.config.json'), env: {}, fresh: true });
  check('(d) the same file named is trusted', named.weights?.card?.bandScore === 1 && !named.weightsSkipped);
  useConfig(cfgFile('base.json', { weights: { cuts: { hard: { sameSec: 0.2, blend: 0.7 } } } }));
  useWeights({ cuts: { hard: { sameSec: 0.1 } } });
  const w = cutWeights().hard;
  check('(d) a program\'s own weights go over the config\'s, key by key', w.sameSec === 0.1 && w.blend === 0.7 && w.winSec === 0.6, JSON.stringify(w));
  useWeights(null);
  check('(d) and clearing them goes back to the config\'s', cutWeights().hard.sameSec === 0.2);
}

// ─── (e) every module listed, every key documented ───────────────────────────
{
  const defining = fs.readdirSync(HERE).filter(f => /^watch.*\.mjs$/.test(f) && !/test\.mjs$/.test(f) && f !== 'watchweights.mjs')
    .filter(f => /defineWeights\(\s*'/.test(fs.readFileSync(path.join(HERE, f), 'utf8'))).map(f => `./${f}`).sort();
  check('(e) WEIGHTED names every module that defines weights', defining.join() === [...WEIGHTED].sort().join(), `defining ${defining.join(', ')}; listed ${WEIGHTED.join(', ')}`);
  const paths = [];
  const walk = (o, at) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, `${at}.${k}`); else paths.push(`${at}.${k}`); } };
  for (const [sec, d] of Object.entries(await defaultWeights())) {
    // A card band or step is documented as a family (`card.bands.<measure>`), each measure named in it.
    walk(d, sec);
  }
  const doc = fs.readFileSync(path.join(HERE, '..', 'docs', 'weights.md'), 'utf8');
  const named = new Set([...doc.matchAll(/`([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+(?:\.\*)?)`/g)].map(m => m[1]));
  const families = [...named].filter(p => p.endsWith('.*')).map(p => p.slice(0, -2));
  const covered = p => named.has(p) || named.has(p.split('.').slice(0, -1).join('.') + '.*') || families.some(f => p.startsWith(f + '.'));
  const missing = paths.filter(p => !covered(p));
  check('(e) docs/weights.md names every key of every section', missing.length === 0, missing.length ? `missing ${missing.slice(0, 12).join(', ')}${missing.length > 12 ? ` and ${missing.length - 12} more` : ''}` : `${paths.length} keys`);
  const sections = new Set(Object.keys(await defaultWeights()));
  const ghosts = [...named].filter(p => sections.has(p.split('.')[0]) && !p.endsWith('.*') && !paths.includes(p) && !paths.some(q => q.startsWith(p + '.')));
  check('(e) and no key that is not one', ghosts.length === 0, ghosts.join(', '));
}

// ─── (f) end to end ──────────────────────────────────────────────────────────
{
  const clip = path.join(dir, 'clip.mp4');
  const ff = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=10:d=4', '-pix_fmt', 'yuv420p', clip]);
  if (ff.status !== 0) check('(f) a made clip', false, String(ff.stderr));
  else {
    const { watchVideo } = await import('./watch.mjs');
    const none = cfgFile('none2.json', {});
    const a = path.join(dir, 'a'), b = path.join(dir, 'b');
    await watchVideo(clip, { out: a, quiet: true, config: none, report: false, faces: false });
    await watchVideo(clip, { out: b, quiet: true, config: none, report: false, faces: false, weights: { freeze: { still: 1000 } } });
    const da = JSON.parse(fs.readFileSync(path.join(a, 'design.json'), 'utf8')), db = JSON.parse(fs.readFileSync(path.join(b, 'design.json'), 'utf8'));
    const sa = fs.readFileSync(path.join(a, 'summary.md'), 'utf8'), sb = fs.readFileSync(path.join(b, 'summary.md'), 'utf8');
    check('(f) with no weights: no `weights` in design.json, no line in the summary', !('weights' in da) && !/^- weights:/m.test(sa));
    check('(f) with weights: design.json names the change, the summary says whose scores these are', db.weights?.changed?.[0]?.path === 'freeze.still' && db.weights.program === true && /^- weights: 1 changed from reelreader's defaults by whoever ran it \(freeze\.still\)/m.test(sb), JSON.stringify(db.weights));
    check('(f) and the change took: the moving test card reads as a still at a bar of 1000%', da.shape?.still === false && db.shape?.still === true, `${da.shape?.still} then ${db.shape?.still}`);
  }
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
