/**
 * Known answers for the liquid-or-general read's cues (scripts/watchmode.mjs,
 * PLAN 47p-3, 47x-16e), on rows of numbers measured from real footage with
 * the tool itself, so a change to a bar shows here as the film it moves.
 *
 * The rows are typed, not re-measured: the clips are other people's films and
 * shows and are not kept in this repository. Where each row came from is in
 * its note; the report card's calibration (`REAL_SHOW_CARDS` in
 * scripts/watchcard.mjs) holds the thirteen real shows, read with 0.4.1 on
 * 2026-12-21.
 *
 *   (a) every general film fails at least two cues; every liquid sample in
 *       watchmode.mjs's header passes all three
 *   (b) the thirteen real shows on the card: which pass the light cue, and
 *       which read liquid, with the dim one-take shows passing light by
 *       filling the frame with strong colour (47x-16e)
 *   (c) the second way into the light cue is for one take only: a cut film
 *       as dim and as colourful as the dim shows fails it, and Big Buck
 *       Bunny's colour (59) fails it even uncut
 *   (d) the words say which way the light cue passed, and what it wanted
 *   (e) `mode.minFilledColourfulness` moves the second way's bar
 *   (f) a clip's own info.json can say liquid or general, for one clip of a
 *       folder, under the flags and over the config (47p-3b)
 *   (g) a scene most of which never moves is warned of, not decided (47p-3c)
 */
import { liquidCues, readMode, sidecarMode, MIN_FILLED_COLOURFULNESS } from './watchmode.mjs';
import { useWeights } from './watchweights.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const row = (name, cutsPerMin, wholeShare, own, black, colourfulness) => ({ name, m: { cutsPerMin, wholeShare, own, black, colourfulness } });
const failing = m => liquidCues(m).filter(c => !c.ok).map(c => c.key);
const lightOk = m => liquidCues(m).find(c => c.key === 'light').ok;

// ─── (a) the header's rows (measured 2026-11-28) ────────────────────────────
{
  const general = [
    row('Big Buck Bunny, first minute', 14, 0.21, 0.95, 0.02, 59), row('Big Buck Bunny, second minute', 14, 0.21, 1.1, 0.07, 51),
    row('Sintel trailer', 10, 0.53, 3.5, 0.42, 9),
    row('New York streets, a', 0, 0.91, 2.5, 0.00, 5), row('New York streets, b', 0, 0.98, 0.43, 0.00, 4),
    row('an interview', 6, 0.89, 0.43, 0.04, 37),
  ];
  const liquid = [
    row('JLS Liquid Loops, a', 0, 0.14, 8.4, 0.14, 98), row('JLS Liquid Loops, b', 0, 0.14, 3.8, 0.41, 85),
    row('glow ink in water', 0, 0.41, 3.0, 0.58, 109),
    row('the app, take 1', 0, 0.21, 4.0, 0.50, 106), row('the app, take 2', 0, 0.23, 0.65, 0.41, 124),
  ];
  const weak = general.filter(r => failing(r.m).length < 2);
  check('(a) every general film fails at least two cues', !weak.length, weak.map(r => `${r.name}: ${failing(r.m).join(' ') || 'none'}`).join('; '));
  const missed = liquid.filter(r => !readMode({ m: r.m }).liquid);
  check('(a) every liquid sample reads liquid', !missed.length, missed.map(r => `${r.name}: fails ${failing(r.m).join(' ')}`).join('; '));
  const bbb = failing(general[0].m).join(' ');
  check('(a) Big Buck Bunny fails one take and light', bbb === 'take light', bbb);
}

// ─── (b) the thirteen real shows on the card (0.4.1, 2026-12-21) ────────────
// Seven of them sit under 10% near black: the projection fills the frame, or
// the room is not dark. Six of those seven are one take with colourfulness
// 70 to 132 and now pass the light cue that way; Analog Visuals (2.2 hard
// cuts a minute, colourfulness 54) still fails it. Which read liquid
// overall goes from three to six, and to seven with the Fillmore film, whose
// 3.7 hard cuts a minute are splices (47p-3b): liquid-dot, eds-voyage and sixties still
// fail their own-motion cue (the whole picture moving, or too little).
{
  const shows = [
    row('bill-ham-lights', 0.0, 0.32, 1.00, 0.139, 136), row('jls-fillmore-east-1968', 3.7, 0.14, 4.62, 0.347, 34),
    row('jls-liquid-loops-1969', 1.3, 0.21, 6.64, 0.218, 74), row('trippy-show-2', 0.0, 0.26, 4.67, 0.520, 62),
    row('liquid-dot-lighting', 0, 0.84, 6.83, 0.098, 78), row('eds-voyage-34', 0, 0.26, 0.26, 0.071, 76),
    row('tendrel-noisia-2018', 0, 0.85, 0.47, 0.896, 59), row('analog-visuals-hour', 2.2, 0.82, 0.88, 0.020, 54),
    row('optikinetics-bubble-wheel', 0, 0.43, 1.65, 0.004, 112), row('mountaintop-thoughts', 0, 0.45, 1.80, 0.013, 71),
    row('clock-glass-first-test', 10.2, 0.29, 3.35, 0.147, 107), row('sixties-recreated', 0, 0.06, 0.11, 0.084, 132),
    row('uk-style-60s', 0, 0.15, 9.45, 0.069, 70),
  ];
  const noLight = shows.filter(r => !lightOk(r.m)).map(r => r.name);
  check('(b) twelve of thirteen real shows pass the light cue; analog-visuals-hour (cut, colourfulness 54) does not',
    noLight.join() === 'analog-visuals-hour', noLight.join(', '));
  const dim = shows.filter(r => r.m.black < 0.1 && r.m.cutsPerMin <= 2).map(r => r.name);
  check('(b) six dim one-take shows pass light by filling the frame', dim.length === 6 && dim.every(n => lightOk(shows.find(r => r.name === n).m)), dim.join(', '));
  const liquid = shows.filter(r => readMode({ m: r.m }).liquid).map(r => r.name);
  const want = ['bill-ham-lights', 'jls-fillmore-east-1968', 'jls-liquid-loops-1969', 'trippy-show-2', 'optikinetics-bubble-wheel', 'mountaintop-thoughts', 'uk-style-60s'];
  check('(b) seven of thirteen read liquid (three before 47x-16e; the Fillmore film with its 3.7 splices a minute since 47p-3b)', liquid.join() === want.join(), liquid.join(', '));
}

// ─── (c) the second way is for one take only ────────────────────────────────
{
  const cutDim = { cutsPerMin: 6, wholeShare: 0.3, own: 2, black: 0.05, colourfulness: 110 };
  const bbbUncut = { cutsPerMin: 0, wholeShare: 0.21, own: 0.95, black: 0.02, colourfulness: 59 };
  const atBar = { ...bbbUncut, colourfulness: MIN_FILLED_COLOURFULNESS }, under = { ...bbbUncut, colourfulness: MIN_FILLED_COLOURFULNESS - 0.5 };
  check('(c) a cut film, dim and colourful (110), fails light', !lightOk(cutDim));
  check("(c) Big Buck Bunny's colour (59) fails light even uncut", !lightOk(bbbUncut) && !readMode({ m: bbbUncut }).liquid);
  check(`(c) one take at colourfulness ${MIN_FILLED_COLOURFULNESS} passes, half a point under fails`, lightOk(atBar) && !lightOk(under));
  check('(c) no cut count is not one take', !lightOk({ ...atBar, cutsPerMin: null }));
  check('(c) the dark-ground way is unchanged: 10% near black and colourfulness 30, cut or not',
    lightOk({ cutsPerMin: 9, black: 0.1, colourfulness: 30 }) && !lightOk({ cutsPerMin: 9, black: 0.099, colourfulness: 30 }) && !lightOk({ cutsPerMin: 0, black: 0.1, colourfulness: 29.9 }));
}

// ─── (c) everyday footage under the bar ─────────────────────────────────────
// The clips of everyday footage (YouTube UGC) that pass take and own and sit
// between Big Buck Bunny and the dim shows: hands making a bracelet at a table
// (67.1) and a how-to clip (63.9). At the first bar tried, 65, the bracelet
// read as liquid; the bar is 68 so that it does not.
{
  const bracelet = { cutsPerMin: 0, wholeShare: 0.18, own: 2.48, black: 0.037, colourfulness: 67.1 };
  const howto = { cutsPerMin: 0, wholeShare: 0.14, own: 0.47, black: 0.0002, colourfulness: 63.9 };
  check('(c) everyday one-take clips under the bar (67.1 bracelet, 63.9 how-to) fail light and do not read liquid',
    !lightOk(bracelet) && !readMode({ m: bracelet }).liquid && !lightOk(howto) && !readMode({ m: howto }).liquid);
  check('(c) the bar sits between the bracelet (67.1) and the dim shows\' lowest (70)', MIN_FILLED_COLOURFULNESS > 67.1 && MIN_FILLED_COLOURFULNESS <= 70, String(MIN_FILLED_COLOURFULNESS));
}

// ─── (c) splices (47p-3b) ───────────────────────────────────────────────────
// A few hard cuts a minute are a show's splices only where its motion and its
// dark ground both say show; a cut film with one of them missing stays general.
{
  const loops = { cutsPerMin: 3, wholeShare: 0.21, own: 6.64, black: 0.218, colourfulness: 74 }, r = readMode({ m: loops });
  check('(c) the 1969 loops at three splices a minute read liquid, and the line says so', r.liquid && /nearly one take \(3\.0 hard cuts a minute, few enough for a show's splices\)/.test(r.line), r.line.slice(0, 120));
  const not = { 'five cuts a minute': { ...loops, cutsPerMin: 5 }, 'no dark ground': { ...loops, black: 0.05 }, 'a camera moving': { ...loops, wholeShare: 0.6 }, 'little motion': { ...loops, own: 0.2 }, 'little colour': { ...loops, colourfulness: 20 },
    'one cut in 20 s (an animation of beads)': { cutsPerMin: 3, seconds: 20, wholeShare: 0.27, own: 3.95, black: 0.43, colourfulness: 44 } };
  const wrong = Object.entries(not).filter(([, m]) => readMode({ m }).liquid || liquidCues(m)[0].ok).map(([n]) => n);
  check('(c) not with five cuts a minute, no dark ground, a camera moving, little motion, little colour, or one cut in a 20 s clip', !wrong.length, wrong.join(', '));
  check('(c) and a face or words still overrule it', !readMode({ m: { ...loops, faces: 0.5, faceFrames: 8 } }).liquid && !readMode({ m: { ...loops, text: 0.8 } }).liquid);
}

// ─── (g) a scene that stands still (47p-3c) ─────────────────────────────────
{
  const m = { cutsPerMin: 0, wholeShare: 0.1, own: 1, black: 0.3, colourfulness: 80 }, street = readMode({ m: { ...m, still: 0.68 } }), take = readMode({ m: { ...m, still: 0.16 } });
  check('(g) a fixed camera on moving things is warned of, not decided: still liquid, with the share that never moves', street.liquid && /68% of what can be followed in the frame never moves/.test(street.line) && street.stillScene === 0.68, street.line.slice(-150));
  check('(g) the good take\'s share (0.16), or none read, says nothing', take.liquid && !/never moves/.test(take.line) && !/never moves/.test(readMode({ m }).line) && !('stillScene' in take));
}

// ─── (d) the words ──────────────────────────────────────────────────────────
{
  const filled = liquidCues({ cutsPerMin: 0, black: 0.013, colourfulness: 71 }).find(c => c.key === 'light');
  const dark = liquidCues({ cutsPerMin: 0, black: 0.52, colourfulness: 62 }).find(c => c.key === 'light');
  const dim = liquidCues({ cutsPerMin: 2.2, black: 0.02, colourfulness: 54 }).find(c => c.key === 'light');
  check('(d) a filled take says so', /strongly coloured light filling one take \(colourfulness 71, 1% near black\)/.test(filled.yes), filled.yes);
  check('(d) a dark ground says so', /coloured light on a dark ground \(52% near black, colourfulness 62\)/.test(dark.yes), dark.yes);
  check('(d) a fail names both ways', /2% of the frame near black and colourfulness 54/.test(dim.no) && /at least 10%/.test(dim.no) && new RegExp(`at least ${MIN_FILLED_COLOURFULNESS}\\)`).test(dim.no), dim.no);
}

// ─── (e) the weight ─────────────────────────────────────────────────────────
{
  const m = { cutsPerMin: 0, black: 0.013, colourfulness: 71 };
  const k0 = lightOk(m);
  useWeights({ mode: { minFilledColourfulness: 80 } });
  const k1 = lightOk(m);
  useWeights(null);
  check('(e) mode.minFilledColourfulness: 71 passes at the default and fails at 80', k0 === true && k1 === false && lightOk(m) === true);
}

// ─── (f) what the clip's maker says it is (47p-3b) ──────────────────────────
// A drained take has no light and a held one no motion, so the footage cannot
// say; a word in the clip's own info.json can, for one clip of a folder.
{
  const { default: fs } = await import('node:fs'), { default: os } = await import('node:os'), { default: path } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const { watchVideo, findFfmpeg } = await import('./watch.mjs'), { runBatch } = await import('./watchbatch.mjs');
  check('(f) mode in info.json: liquid, general, auto or nothing', sidecarMode({ mode: 'liquid' }) === 'liquid' && sidecarMode({ mode: 'general' }) === 'general' && sidecarMode({ mode: 'auto' }) === null && sidecarMode({}) === null && sidecarMode(null) === null);
  let typo = ''; try { sidecarMode({ mode: 'wet' }); } catch (e) { typo = e.message; }
  check('(f) any other word is an error, not a silent fall back', /not "liquid"/.test(typo), typo);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mode-')), folder = path.join(dir, 'takes'), base = { rate: 4, frames: 4, quiet: true, metricsOnly: true, report: false, faces: false, text: false, cadence: false, structure: false };
  try {
    fs.mkdirSync(folder);
    for (const n of ['drained', 'street']) spawnSync(findFfmpeg(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=12:duration=3', '-vf', 'hue=s=0.1', path.join(folder, `${n}.mp4`)]);
    fs.writeFileSync(path.join(folder, 'drained.info.json'), JSON.stringify({ mode: 'liquid' }));
    const own = await watchVideo(path.join(folder, 'drained.mp4'), { ...base, out: path.join(dir, 'a') }), flag = await watchVideo(path.join(folder, 'drained.mp4'), { ...base, liquid: false, out: path.join(dir, 'b') });
    check('(f) a grey take its info.json calls liquid reads liquid and says who said so; --general still wins', own.mode.liquid && /info\.json/.test(own.mode.line) && !flag.mode.liquid && flag.mode.how === '--general', own.mode.line.slice(0, 90));
    check('(f) a sidecar with nothing but a mode leaves no empty page line in the summary', !/undefined/.test(fs.readFileSync(path.join(dir, 'a', 'summary.md'), 'utf8').split('\n').slice(0, 6).join('\n')));
    const { rows } = await runBatch(folder, { ...base, out: path.join(dir, 'batch') }, watchVideo);
    check('(f) in a batch each clip is read as its own', rows.map(r => `${r.key} ${r.readAs}`).sort().join() === 'drained liquid,street general', rows.map(r => `${r.key} ${r.readAs ?? r.error}`).join(', '));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
