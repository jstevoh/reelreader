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
 * (j) one word's own edge (words.bands) and one technique guess's bar
 *     (physics.techniques) each change what the read says.
 * (f) end to end on a made clip: watchVideo with `weights` writes design.json
 *     `weights` and a summary line; without, neither, and every other number
 *     is the same.
 * (k) a failed run leaves nothing behind (found by ChromaGlass on 0.3.5): after
 *     watchVideo throws on a bad config's mode, a bad config's weights or a
 *     program's bad weights, compareReads with no config still works, and a
 *     useConfig() that throws leaves the config before it in force.
 * (l) a module loaded twice (a test's `?q` cache-buster beside the plain
 *     import) defines its section twice with the same defaults: a no-op that
 *     hands back the same weights, while different defaults are still an error.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useConfig, loadConfig } from './watchconfig.mjs';
import { defineWeights, mergeWeights, weightsFor, useWeights, checkWeights, allWeights, WEIGHTED, defaultWeights } from './watchweights.mjs';
import { hardCuts, cutWeights, WIN_S, SAME_S, BLEND } from './watchcuts.mjs';
import { reportCard, REAL_SHOW_CARDS, bandOf, quantile, BAND_LOW_PCT, BAND_HIGH_PCT } from './watchcard.mjs';
import { HOOK_S, MIN_SHOTS, PENALTY, SIGMA_FLOOR, SPLIT_RATIO } from './watchpace.mjs';
import { REPEAT } from './watchrepeat.mjs';
import { deadStretchRead, DEAD, deadWeights } from './watchdead.mjs';
import { endingRead, ENDING, endingWeights } from './watchending.mjs';
import { headTurn, YAW, faceWeights } from './watchfaces.mjs';
import { compareClip, MEASURES, MIN_REF } from './watchcompare.mjs';
import { cutsOnBeat, BEAT_TOL, LURCH_MIN, ACCENT_RATIO } from './watchshots.mjs';
import { platformRead } from './watchplatform.mjs';
import { TEXT, textNow, textOptions, textWeights } from './watchtext.mjs';
import { TW, TH } from './watchcuts.mjs';
import { shotMove, PAN_MIN } from './watchcamera.mjs';
import { liquidCues, MAX_CUTS_PER_MIN } from './watchmode.mjs';
import { qualityLines } from './watchquality.mjs';
import { scaleOf, SCALES, MIN_SCORE } from './watchscale.mjs';
import { lookCloser, CITE_SLACK } from './watchstory.mjs';
import { compareReads, describe } from './watchwords.mjs';
import { overall } from './watchoverall.mjs';
import { designLines, designGaps } from './watchdesign.mjs';
import { physicsGaps, physicsLines, guessTechniques } from './watchphysics.mjs';
import { illustrated } from './watchstructure.mjs';
import { detectAutocrop } from './watchfootage.mjs';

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

    // ─── (k) a failed run leaves nothing behind ──────────────────────────────
    // ChromaGlass's watchmodetest (f) then (g): a config whose mode is "wet" made
    // watchVideo throw, as it should, and then a compareReads with no config at
    // all threw too, from inside the words' weights, because the bad file was
    // still the named config and every later loadConfig() read it again.
    const r = await watchVideo(clip, { out: path.join(dir, 'k'), quiet: true, config: none, report: false, faces: false });
    const after = () => { try { compareReads(r, r); return 'ok'; } catch (e) { return e.message.split('\n')[0]; } };
    const fails = async o => { try { await watchVideo(clip, { out: path.join(dir, 'k-bad'), quiet: true, report: false, faces: false, ...o }); return 'no error'; } catch (e) { return e.message.split('\n')[0]; } };
    const badMode = cfgFile('bad-mode.json', { mode: 'wet' });
    const e1 = await fails({ config: badMode });
    const c1 = after();
    check('(k) a bad mode fails the run, and compareReads after it still works', /mode is "wet"/.test(e1) && c1 === 'ok', `${e1} / ${c1}`);
    check('(k) and the bad file is not the config any more', loadConfig().file !== badMode, String(loadConfig().file));
    const badWeights = cfgFile('bad-weights.json', { weights: { words: { notAWeight: 1 } } });
    const e2 = await fails({ config: badWeights });
    const c2 = after();
    check("(k) a config's bad weights fail the run, and compareReads after it still works", /notAWeight is not a weight/.test(e2) && c2 === 'ok', `${e2} / ${c2}`);
    const e3 = await fails({ config: none, weights: { words: { notAWeight: 1 } } });
    const c3 = after();
    check("(k) a program's bad weights fail the run, and compareReads after it still works", /notAWeight is not a weight/.test(e3) && c3 === 'ok', `${e3} / ${c3}`);
    const good = cfgFile('good.json', { weights: { freeze: { still: 7 } } });
    useConfig(good);
    const e4 = (() => { try { useConfig(badMode); return 'no error'; } catch (e) { return e.message; } })();
    check('(k) a useConfig() that throws leaves the config before it in force', /mode is "wet"/.test(e4) && loadConfig().file === good && weightsFor('freeze').still === 7, `${e4.split('\n')[0]}; in force ${loadConfig().file}`);
    useConfig(cfgFile('none3.json', {}));
  }
}

// ─── (g) the reads wired in stage 3 (R-150c): each one's weights take ────────
{
  useConfig(cfgFile('none3.json', {}));
  useWeights(null);
  check('(g) the old exported names are still the defaults', DEAD === deadWeights.defaults && ENDING === endingWeights.defaults && YAW === 0.2 && MIN_REF === 5 && BEAT_TOL === 0.07 && LURCH_MIN === 4 && ACCENT_RATIO === 3 && TEXT.edge === 56 && TEXT.height === 360 && textNow() === TEXT);
  // Dead stretches: 3 s of one held frame with no sound is dead at 2 s, not at 5 s.
  const held = Array.from({ length: 30 }, () => new Float32Array(TW * TH).fill(0.5));
  const hrows = held.map((_, k) => ({ t: k / 10, motion: 0, lum: 0.5 }));
  const d0 = deadStretchRead({ thumbs: held, rows: hrows, rate: 10 });
  useWeights({ deadStretches: { minSec: 5 } });
  const d1 = deadStretchRead({ thumbs: held, rows: hrows, rate: 10 });
  useWeights(null);
  check('(g) deadStretches.minSec: a 3 s hold is dead at 2 s and not at 5 s', d0?.count === 1 && d1?.count === 0 && d1.minSec === 5, `${d0?.count} then ${d1?.count}`);
  // Ending: a steady drift of 1% a sample jumps 9 steps at the seam: not seamless at 2, a loop at 10.
  const drift = Array.from({ length: 10 }, (_, k) => new Float32Array(TW * TH).fill(0.3 + k * 0.01));
  const drows = drift.map((_, k) => ({ t: k / 10, motion: 1, lum: 0.3 + k * 0.01 }));
  const e0 = endingRead({ thumbs: drift, rows: drows });
  useWeights({ ending: { seamRatio: 10 } });
  const e1 = endingRead({ thumbs: drift, rows: drows });
  useWeights(null);
  check('(g) ending.seamRatio: the drift is no loop at 2 and a loop at 10', e0?.seam.seamless === false && e1?.seam.seamless === true && e1.ending.kind === 'loop', `${e0?.seam.ratio}: ${e0?.ending.kind} then ${e1?.ending.kind}`);
  // Faces: a nose 0.3 eye distances off the middle is turned away at 0.2, toward at 0.5.
  const kps = [[0, 0], [10, 0], [8, 5], [2, 10], [8, 10]];
  const f0 = headTurn(kps);
  useWeights({ faces: { yaw: 0.5 } });
  const f1 = headTurn(kps);
  useWeights(null);
  check('(g) faces.yaw: a 0.3 turn is away at 0.2 and toward at 0.5', f0?.toward === false && f1?.toward === true, `${f0?.yaw}`);
  // Compare: four reference clips give a rank only at minRef 5, a percentile at 3.
  const id = MEASURES[0].id;
  const bench = { clips: [1, 2, 3, 4].map(v => ({ file: `c${v}.mp4`, values: { [id]: v } })) };
  const c0 = compareClip({ [id]: 10 }, bench).lines[0];
  useWeights({ compare: { minRef: 3 } });
  const c1 = compareClip({ [id]: 10 }, bench).lines[0];
  useWeights(null);
  check('(g) compare.minRef: 4 clips get no percentile at 5 and one at 3', c0?.pct === null && c1?.pct > 90 && c1.side === 'hi', `${c0?.pct} then ${c1?.pct}`);
  // Shots: a cut 0.1 s after a beat is off it at 70 ms and on it at 150 ms.
  const beat = { beats: [0, 0.5, 1], period: 0.5, bpm: 120 };
  const b0 = cutsOnBeat([0.6], beat);
  useWeights({ shots: { beat: { tol: 0.15 } } });
  const b1 = cutsOnBeat([0.6], beat);
  useWeights(null);
  check('(g) shots.beat.tol: a cut 100 ms late is off at 70 ms and on at 150 ms', b0?.on === 0 && b1?.on === 1, `${b0?.on} then ${b1?.on}`);
  // Platform: a vertical master at -18 LUFS is too quiet for TikTok at 3 dB of room, fine at 5.
  const pr = () => platformRead({ w: 1080, h: 1920, duration: 30, hasAudio: true, loudness: { integrated: -18, truePeak: -3 }, only: ['tiktok'] }).platforms.tiktok.checks.find(c => c.check === 'loudness');
  const p0 = pr();
  useWeights({ platform: { loudness: { quietDb: 5 } } });
  const p1 = pr();
  useWeights(null);
  check('(g) platform.loudness.quietDb: -18 LUFS fails at 3 dB of room and passes at 5', p0?.ok === false && p1?.ok === true, `${p0?.note} then ${p1?.ok}`);
  // Text: the weights in force reach TEXT's readers, sizes stay.
  useWeights({ text: { edge: 70 } });
  const t1 = textNow(), t2 = textOptions({ minSeen: 3 });
  useWeights(null);
  check('(g) text.edge reaches textNow and textOptions, the decode sizes stay', t1.edge === 70 && t1.height === 360 && t2.edge === 70 && t2.minSeen === 3 && textNow() === TEXT, JSON.stringify({ edge: t1.edge, h: t1.height }));
  check('(g) text\'s sizes are not weights', !('height' in textWeights.defaults) && !('cell' in textWeights.defaults));
}


// ─── (h) the modules wired in stage 2 (R-150b, first part) ───────────────────
{
  useWeights(null);
  check('(h) the old exported names are still the defaults', PAN_MIN === 2 && MAX_CUTS_PER_MIN === 2 && MIN_SCORE === 0.75 && SCALES[1].from === 0.35 && CITE_SLACK === 0.25);
  // Camera: a steady 1.5% a second slide is still at panMin 2 and a pan at 1.
  const pairs = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.25, dt: 0.25, run: 1, tx: -1.5, ty: 0, s: 0, r: 0 }));
  const m0 = shotMove(pairs, { start: 0, end: 5, rate: 4 }).move;
  useWeights({ camera: { panMin: 1 } });
  const m1 = shotMove(pairs, { start: 0, end: 5, rate: 4 }).move;
  useWeights(null);
  check('(h) camera.panMin: a 1.5%/s slide is still at 2 and a pan at 1', m0 === 'static' && m1 === 'pan right', `${m0} then ${m1}`);
  // Mode: 3 cuts a minute is not one take at 2, is at 4.
  const k0 = liquidCues({ cutsPerMin: 3 })[0].ok;
  useWeights({ mode: { maxCutsPerMin: 4 } });
  const k1 = liquidCues({ cutsPerMin: 3 })[0].ok;
  useWeights(null);
  check('(h) mode.maxCutsPerMin: 3 a minute fails at 2 and passes at 4', k0 === false && k1 === true);
  // Quality: a re-blur ratio of 0.45 is a little soft at 0.4, sharp at 0.5.
  const q = { stills: 3, blur: { med: 0.45, p10: 0.4, p90: 0.5 } };
  const q0 = qualityLines(q)[2];
  useWeights({ quality: { blurSharp: 0.5 } });
  const q1 = qualityLines(q)[2];
  useWeights(null);
  check('(h) quality.blurSharp: 0.45 is a little soft at 0.4 and sharp at 0.5', /a little soft/.test(q0) && /\(sharp\)/.test(q1), `${q0.slice(0, 40)} / ${q1.slice(0, 40)}`);
  // Scale: a face 0.3 of the frame high is a medium close-up at 0.35, a close-up at 0.25.
  const s0 = scaleOf(0.3).name;
  useWeights({ scale: { from: { closeUp: 0.25 } } });
  const s1 = scaleOf(0.3).name;
  useWeights(null);
  check('(h) scale.from.closeUp: a 0.3 face is a medium close-up at 0.35 and a close-up at 0.25', s0 === 'medium close-up' && s1 === 'close-up' && scaleOf(0.3).name === s0, `${s0} then ${s1}`);
  // Story: four long shots give three look-closer stills at 3, four at 4.
  const ev = { shots: [0, 1, 2, 3].map(i => ({ n: i + 1, start: i * 10, end: i * 10 + 9, length: 9 })) };
  const l0 = lookCloser(ev).length;
  useWeights({ story: { closer: { longShots: 4 } } });
  const l1 = lookCloser(ev).length;
  useWeights(null);
  check('(h) story.closer.longShots: three stills at 3, four at 4', l0 === 3 && l1 === 4, `${l0} then ${l1}`);
  // Words: colourfulness 50 to 60 held at a step of 15, changed at 5.
  const rd = c => ({ design: { colourfulness: { med: c } } });
  const w0 = compareReads(rd(50), rd(60)), wHeld = w0.held.some(h => h.label === 'colourfulness');
  useWeights({ words: { steps: { colourfulness: 5 } } });
  const w1 = compareReads(rd(50), rd(60)), wChanged = w1.changed.some(c => c.measure === 'colourfulness');
  useWeights(null);
  check('(h) words.steps.colourfulness: 50 to 60 held at 15, a change at 5', wHeld && wChanged, JSON.stringify({ held: w0.held.length, changed: w1.changed.map(c => c.measure) }));
  // Overall: a film whose last third moves 1.35 times its first does not build at 1.4, builds at 1.2.
  const orows = Array.from({ length: 30 }, (_, k) => ({ t: k / 4, motion: k < 10 ? 2 : k < 20 ? 1.8 : 2.7, lum: 0.5, colour: 0.5 }));
  const o0 = overall({ rows: orows, rate: 4 }).arc.shape;
  useWeights({ overall: { arc: { buildRatio: 1.2 } } });
  const o1 = overall({ rows: orows, rate: 4 }).arc.shape;
  useWeights(null);
  check('(h) overall.arc.buildRatio: a 1.35x rise does not build at 1.4, builds at 1.2', o0 !== 'builds' && o1 === 'builds', `${o0} then ${o1}`);
}


// ─── (i) the modules wired in stage 2 (R-150b, second part) ──────────────────
{
  useWeights(null);
  // Footage: 6 rows of black top and bottom in 48 are a letterbox at minShare 0.02, too thin at 0.2.
  const W = 64, H = 48; let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const frames = Array.from({ length: 6 }, () => { const px = new Uint8Array(W * H * 3); for (let y = 6; y < 42; y++) for (let x = 0; x < W * 3; x++) px[y * W * 3 + x] = 40 + rnd() * 200; return px; });
  const a0 = detectAutocrop(frames, W, H);
  useWeights({ footage: { bars: { minShare: 0.2 } } });
  const a1 = detectAutocrop(frames, W, H);
  useWeights(null);
  check('(i) footage.bars.minShare: a 12.5% letterbox is cropped at 0.02 and kept at 0.2', a0?.top === 0.125 && a1 === null, `${JSON.stringify(a0)} then ${a1}`);
  // Design: colourfulness 40 is moderately colourful by the default steps, quite colourful with the steps lowered.
  const ds = { samples: 4, palette: [], hues: [], colourfulness: { med: 40, p10: 40, p90: 40 } };
  const word = () => designLines(ds).find(l => l.includes('**colourfulness**'));
  const d0 = word();
  useWeights({ design: { words: { colourfulness: [5, 10, 20, 30, 39, 60] } } });
  const d1 = word();
  useWeights(null);
  check('(i) design.words.colourfulness: 40 is moderately colourful by default, highly colourful by a lower list', /moderately colourful/.test(d0) && /highly colourful/.test(d1), `${d0.slice(0, 60)} / ${d1.slice(0, 60)}`);
  useWeights({ design: { words: { colourfulness: [10, 5] } } });
  check('(i) design.words: a list of the wrong length or falling is an error naming it', throws(() => designLines(ds), /weights\.design \(useWeights\)\.words\.colourfulness should be 6 rising numbers/));
  useWeights(null);
  const g0 = designGaps({ colourfulness: { med: 40 } }, { colourfulness: { med: 50 } }).rows[0].size;
  useWeights({ design: { steps: { colourfulness: 5 } } });
  const g1 = designGaps({ colourfulness: { med: 40 } }, { colourfulness: { med: 50 } }).rows[0].size;
  useWeights(null);
  check('(i) design.steps.colourfulness: 40 to 50 is 0.67 of a step at 15, 2 at 5', Math.abs(g0 - 10 / 15) < 1e-9 && g1 === 2, `${g0} then ${g1}`);
  // Physics: carried 0.4 to 0.6 is 1.33 steps at 0.15, 0.5 at 0.4.
  const pg = () => physicsGaps({ carried: { med: 0.4 } }, { carried: { med: 0.6 } }).rows[0].size;
  const p0 = pg();
  useWeights({ physics: { steps: { carried: 0.4 } } });
  const p1 = pg();
  useWeights(null);
  check('(i) physics.steps.carried: 0.4 to 0.6 is 1.33 steps at 0.15, 0.5 at 0.4', Math.abs(p0 - 0.2 / 0.15) < 1e-9 && Math.abs(p1 - 0.5) < 1e-9, `${p0} then ${p1}`);
  // Structure: two parts read give no index at minParts 3, one at 2.
  const i0 = illustrated({ flatShare: 0.3, lineCv: 0.2 }).index;
  useWeights({ structure: { illustrated: { minParts: 2 } } });
  const i1 = illustrated({ flatShare: 0.3, lineCv: 0.2 }).index;
  useWeights(null);
  check('(i) structure.illustrated.minParts: two parts give no index at 3, one at 2', i0 === null && Number.isFinite(i1), `${i0} then ${i1}`);
}

// ─── (j) the words' own edges and the technique guesses (R-150d) ─────────────
{
  useWeights(null);
  // Words: edges 3% of the width wide are soft by the guide's edges (2 to 4),
  // painterly once painterly starts at 2.5 and soft stops there.
  const er = { design: { edgeWidth: { med: 3 } } };
  const terms = () => describe(er, { liquid: false }).words.filter(w => w.area === 'edges').map(w => w.term).join(',');
  const e0 = terms();
  useWeights({ words: { bands: { edgesSoft: { below: 2.5 }, edgesPainterly: { atLeast: 2.5 } } } });
  const e1 = terms();
  useWeights(null);
  check('(j) words.bands.edgesPainterly: 3% edges are soft by default, painterly from 2.5', e0 === 'soft' && e1 === 'painterly', `${e0} then ${e1}`);
  // Physics: 8 cuts a minute is a montage at the default 6, not at 10.
  const has = () => guessTechniques({}, {}, 8).some(g => /montage/.test(g.text));
  const t0 = has();
  useWeights({ physics: { techniques: { montageCuts: 10 } } });
  const t1 = has();
  useWeights(null);
  check('(j) physics.techniques.montageCuts: 8 cuts a minute is a montage at 6, not at 10', t0 === true && t1 === false, `${t0} then ${t1}`);
}

// ─── (l) a module loaded twice ───────────────────────────────────────────────
{
  // ChromaGlass's mutant check imports watchcard.mjs with a `?q` cache-buster
  // while watch.mjs imports it plain: two copies of the module, one registry.
  let err = '';
  let again = null;
  const busted = new URL(`watchcard.mjs?q=${Date.now()}`, import.meta.url).href;
  try { again = await import(busted); } catch (e) { err = e.message; }
  const { cardWeights } = await import('./watchcard.mjs');
  check('(l) the same module loaded a second time is not an error', !err && !!again, err);
  check('(l) and both copies read the one section', again && again.cardWeights !== cardWeights && again.cardWeights() === cardWeights() && again.cardWeights.defaults === cardWeights.defaults);
  const d = { a: 1, deep: { b: [1, 2] } };
  const g1 = defineWeights('twiceTest', d, 'one');
  const g2 = defineWeights('twiceTest', { a: 1, deep: { b: [1, 2] } }, 'one');
  check('(l) the same defaults twice give the same weights', g1() === g2() && g2.defaults === g1.defaults);
  check('(l) different defaults under a name already taken are still an error', throws(() => defineWeights('twiceTest', { a: 2, deep: { b: [1, 2] } }), /defined twice/) && throws(() => defineWeights('twiceTest', { a: 1 }), /defined twice/));
}

// ─── (m) the card's band rule (47x-16d) ──────────────────────────────────────
{
  // Known answers for the 10th–90th percentile band (linear interpolation).
  const rows = vals => vals.map(v => ({ k: v }));
  const near = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-9;
  const b11 = bandOf(rows([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'k');
  check('(m) eleven rows 0..10 give the band [1, 9]', near(b11[0], 1) && near(b11[1], 9), JSON.stringify(b11));
  const bOut = bandOf(rows([5, 1, 2, 3, 4, 100, 6, 7, 8, 9]), 'k');
  check('(m) one far row moves the edge a tenth of the way, not all of it (hi 18.1, not 100)', near(bOut[0], 1.9) && near(bOut[1], 18.1), JSON.stringify(bOut));
  const b2 = bandOf(rows([2, 4]), 'k');
  check('(m) two rows give [2.2, 3.8], inside their range', near(b2[0], 2.2) && near(b2[1], 3.8), JSON.stringify(b2));
  const b1 = bandOf([{ k: 3 }, { k: null }, { k: NaN }, {}], 'k');
  check('(m) null and non-finite rows are left out; one row is a band of its own value', near(b1[0], 3) && near(b1[1], 3), JSON.stringify(b1));
  check('(m) no rows, no band', bandOf([{ k: null }], 'k') === null && bandOf(null, 'k') === null && quantile([], 0.5) === null);
  check('(m) the band is the 10th to 90th percentile', BAND_LOW_PCT === 0.1 && BAND_HIGH_PCT === 0.9);
  // On the real calibration every band sits inside the rows' own range and
  // is strictly narrower wherever the rows differ.
  const keys = ['colourfulness', 'rms', 'blackMean', 'peakOver', 'surge', 'reorgPerMin'];
  const inside = keys.every(k => {
    const v = REAL_SHOW_CARDS.map(r => r[k]).filter(x => x != null && Number.isFinite(x));
    const [lo, hi] = bandOf(REAL_SHOW_CARDS, k);
    const mn = Math.min(...v), mx = Math.max(...v);
    return lo >= mn && hi <= mx && (mn === mx || hi - lo < mx - mn);
  });
  check('(m) on REAL_SHOW_CARDS each band is inside, and narrower than, the rows\' range', inside);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
