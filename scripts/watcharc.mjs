/**
 * The arc probe: three short windows across the whole file, for the watch tool
 * (scripts/watch.mjs, PLAN R-198).
 *
 * What was reported (an emailed review of 0.3.9, 2026-12-06): people watching
 * 5 to 25 minute videos run reelreader with `--to 120` so the decode stays
 * quick, and then reelreader is blind past minute two. A talk that sags in its
 * middle, a vlog whose last third is dead air, a film that goes dark, a mix
 * whose loudness drops by ten dB: none of it reaches design.json, because
 * nothing after the watched span is ever decoded. Watching the whole file at
 * the usual sample rate fixes that and costs what `--to` was there to save.
 *
 * So a sparse probe: three windows, each one ffmpeg run that decodes only its
 * own seconds (the seek goes before `-i`, so ffmpeg jumps to the key frame
 * before the window and decodes from there, never the minutes before it):
 *
 *   open   0 s to min(25 s, the file)      how it starts
 *   mid    from 48% of the file, 15 s      the middle, where a long piece sags
 *   late   from 85% of the file, 15 s      the last stretch before the end
 *
 * 48 and not 50: a piece built in halves often turns at its middle (a section
 * card, a change of speaker), and the window should land in the second
 * section's flow, not on the seam. 85 and not the end: the last seconds are
 * credits, an end card or a sign-off, which the ending read (watchending.mjs)
 * covers when the end is watched; the probe asks what the body of the last
 * stretch is like. The three run side by side, so the probe costs about one
 * window's decode: on the owner's long test films (see docs/arc.md for the
 * timings) a second or less on four cloud cores.
 *
 * Each window is pictured at 1.5 frames a second, 320 wide, through three of
 * ffmpeg's own filters, so nothing new is needed:
 *
 *   signalstats  YAVG (mean luma, 0-255 code values), and YDIF, the mean
 *                change in luma from the frame before: at 1.5 frames a second
 *                that is the change over two thirds of a second, given as a
 *                percent of full scale, as watch.mjs gives its own motion.
 *   scdet        a scene change score per frame; a frame over `cutScore`
 *                (12, ffmpeg's own scale of 0 to 100) is a cut. At 1.5 frames
 *                a second a fast whip pan can pass for one and two cuts a
 *                second apart count once; the probe is for the drift between
 *                windows, which the same reader on all three keeps fair.
 *   ebur128      integrated loudness (LUFS), loudness range (LU) and true peak
 *                (dBFS) of the window, the broadcast measures, and
 *   silencedetect stretches under `silenceDb` (-35 dB) for `silenceSec`
 *                (0.6 s) or longer, summed as a share of the window.
 *
 * Every window's numbers are absolute, and the drift between them is given as
 * the review asked, in scale-free terms: loudness differences in dB, motion,
 * cuts and brightness as ratios to the opening, silence as the change in its
 * share. A ratio over an opening of zero (no cuts in the first 25 s, an
 * opening of black) is null, not infinite: the windows' own numbers say what
 * happened.
 *
 * End credits. A film's credits can run past the 85% mark (Tears of Steel's
 * are up at 10:24 of 12:14), and the late window then said "dark, no cuts" of
 * a stretch that is meant to be (R-199). When the late window is about to be
 * named and has no cut in it, `findRoll` looks at it once more, small: a roll
 * is words on one flat ground (`rollGround`, 60% of the picture within a few
 * levels of one grey) that all move up at one speed for the whole window,
 * further than the picture is tall. The distance is what makes it safe: a
 * camera tilting up a night skyline moves the same way, but not past a whole
 * frame height at one speed for fifteen seconds, and a hand scrolling a phone
 * stops and starts. Then the roll's start is halved in on, four seconds
 * at a time, and the late window is taken again just before it, saying so
 * (`roll`, and `movedFrom` on the window). Anything less certain (credits as
 * cards that cut or fade, a roll beside a moving picture) is not called a
 * roll and the window stays where it was.
 *
 * When it runs: by itself when the file's full length is known and is longer
 * than `autoSec` (150 s) or longer than the span watched, `--probe-arc` to ask
 * for it on anything with a known length, `--no-probe-arc` never. A file with
 * no length in its header (a WebM from MediaRecorder) has no 48% to seek to,
 * and is not probed. A short clip watched whole adds nothing, so its
 * design.json stays what it was.
 */
import { spawn } from 'node:child_process';
import { defineWeights } from './watchweights.mjs';
import { audioWeights } from './watchaudio.mjs';
import { late } from './watchhdr.mjs';

/** Where the windows sit and how they are pictured: how the probe is made, not a judgement, so not weights. */
export const ARC = Object.freeze({ openSec: 25, windowSec: 15, midAt: 0.48, lateAt: 0.85, fps: 1.5, width: 320 });

/**
 * The probe's bars, adjustable through the config's `weights.arc`
 * (scripts/watchweights.mjs, docs/weights.md).
 */
export const arcWeights = defineWeights('arc', {
  autoSec: 150, cutScore: 12, silenceDb: -35, silenceSec: 0.6, darkLuma: 35,
  dropDb: 6, motionDrop: 0.5, cutsDrop: 0.5, silenceRise: 0.3, darker: 0.6,
  rollGround: 0.6, rollMatch: 0.75,
}, 'the sparse three-window probe of a long file (watcharc.mjs)');
export const ARC_WEIGHTS = arcWeights.defaults;

const r1 = v => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** The three windows of a file `duration` seconds long: { name, from, len }. */
export function arcWindows(duration) {
  if (!(duration > 0)) return [];
  const at = (name, f, len) => { const from = Math.max(0, Math.min(f, duration - 1)); return { name, from: r3(from), len: r3(Math.max(0.5, Math.min(len, duration - from))) }; };
  return [at('open', 0, ARC.openSec), at('mid', duration * ARC.midAt, ARC.windowSec), at('late', duration * ARC.lateAt, ARC.windowSec)];
}

/**
 * Whether to probe: `flag` is --probe-arc (true), --no-probe-arc (false) or
 * neither (null). Only with a known length; by itself past `autoSec` or when
 * the watch stops short of the end (or starts after the beginning).
 */
export function shouldProbe({ duration, from = 0, end, flag = null }, o = arcWeights()) {
  if (flag === false || !(duration > 0)) return false;
  if (flag === true) return true;
  const watchedEnd = Number.isFinite(end) && end > 0 ? end : duration;
  return duration > o.autoSec || from > 1 || duration - watchedEnd > 1;
}

/** One window's ffmpeg arguments (after the ffmpeg path). `pre` is a crop already in the watch, ending in a comma, or ''. */
export function arcArgs({ file, from, len, hasAudio = true, pre = '', threads = 0, chip = [] }, o = arcWeights()) {
  const vf = `${pre}fps=${ARC.fps},scale=${ARC.width}:-2,format=yuv420p,scdet=t=${o.cutScore},signalstats,metadata=mode=print:file=-`;
  return ['-hide_banner', '-nostats', ...(threads > 0 ? ['-threads', String(threads)] : []), ...chip, '-ss', String(from), '-t', String(len), '-i', file,
    '-vf', late(vf), ...(hasAudio ? ['-af', `ebur128=peak=true,silencedetect=noise=${o.silenceDb}dB:d=${o.silenceSec}`] : ['-an']),
    '-sn', '-dn', '-f', 'null', '-'];
}

/**
 * One window's numbers from what ffmpeg printed: `out` the metadata lines
 * (stdout), `err` the log (stderr, where ebur128's summary and silencedetect's
 * stretches are). `len` is the window's length in seconds.
 */
export function parseArcWindow(out, err, len, o = arcWeights()) {
  const frames = [];
  let cur = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('frame:')) { cur = {}; frames.push(cur); continue; }
    const m = /^lavfi\.(signalstats\.(YAVG|YDIF|YMIN|YMAX)|scd\.(time|score))=(.*)$/.exec(line.trim());
    if (m && cur) cur[m[2] ?? `scd${m[3]}`] = Number(m[4]);
  }
  const luma = frames.map(f => f.YAVG).filter(Number.isFinite);
  const dif = frames.slice(1).map(f => f.YDIF).filter(Number.isFinite);
  const cuts = frames.filter(f => Number.isFinite(f.scdtime)).length;
  // ebur128 prints its summary once, at the end; its per-100ms lines also say
  // "I:", so the summary's own heading anchors the match.
  const sum = err.slice(err.lastIndexOf('Summary:'));
  const hasSum = err.includes('Summary:');
  // A silent window integrates to -70 LUFS, ebur128's floor; keep it: a late
  // stretch of silence is exactly the drop the probe is for.
  const lufsV = hasSum ? (() => { const m = /I:\s+(-?[\d.]+)\s+LUFS/.exec(sum); return m ? Number(m[1]) : null; })() : null;
  const lra = hasSum ? (() => { const m = /LRA:\s+(-?[\d.]+)\s+LU\b/.exec(sum); return m ? Number(m[1]) : null; })() : null;
  const peak = hasSum ? (() => { const m = /Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(sum); return m && m[1] !== '-inf' ? Number(m[1]) : null; })() : null;
  // Silence: every start paired with the end after it; a start with no end
  // runs to the end of the window.
  let silent = null;
  if (hasSum || /silencedetect/.test(err)) {
    silent = 0;
    let open = null;
    for (const m of err.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
      const t = Math.max(0, Math.min(len, Number(m[2])));
      if (m[1] === 'start') open = t;
      else if (open != null) { silent += Math.max(0, t - open); open = null; }
      else silent += t; // an end with no start: silent from the window's first sample
    }
    if (open != null) silent += Math.max(0, len - open);
  }
  return {
    frames: frames.length,
    lufs: r1(lufsV), lraLu: r1(lra), truePeakDbfs: r1(peak),
    silenceShare: silent == null ? null : r3(Math.min(1, silent / len)),
    cutsPerMin: frames.length ? r1(cuts / (len / 60)) : null,
    motionMean: dif.length ? r3((dif.reduce((a, b) => a + b, 0) / dif.length) * (100 / 255)) : null,
    lumaMed: luma.length ? r1(median(luma)) : null,
    darkCrushShare: luma.length ? r3(luma.filter(v => v < o.darkLuma).length / luma.length) : null,
  };
}

/** The drift of the middle and late windows from the opening, in the review's names. */
export function arcDrift(w) {
  const { open, mid, late } = w;
  const d = (a, b) => (a != null && b != null ? r1(a - b) : null);
  const ratio = (a, b) => (a != null && b != null && b > 0 ? r3(a / b) : null);
  const dd = (a, b) => (a != null && b != null ? r3(a - b) : null);
  return {
    midVsOpenLufsDb: d(mid?.lufs, open?.lufs), lateVsOpenLufsDb: d(late?.lufs, open?.lufs),
    midVsOpenMotionRatio: ratio(mid?.motionMean, open?.motionMean), lateVsOpenMotionRatio: ratio(late?.motionMean, open?.motionMean),
    midVsOpenCutsRatio: ratio(mid?.cutsPerMin, open?.cutsPerMin), lateVsOpenCutsRatio: ratio(late?.cutsPerMin, open?.cutsPerMin),
    midVsOpenSilenceDelta: dd(mid?.silenceShare, open?.silenceShare), lateVsOpenSilenceDelta: dd(late?.silenceShare, open?.silenceShare),
    midVsOpenLumaRatio: ratio(mid?.lumaMed, open?.lumaMed), lateVsOpenLumaRatio: ratio(late?.lumaMed, open?.lumaMed),
  };
}

/**
 * What a reader should look at, in words: each window whose drift crosses a
 * bar. A quieter, stiller, slower, more silent or darker stretch than the
 * opening by the weights' margins (6 dB, half the motion, half the cuts, 30
 * points more silence, 60% of the brightness).
 */
export function arcFlags(drift, o = arcWeights()) {
  const flags = [];
  for (const [w, W] of [['mid', 'Mid'], ['late', 'Late']]) {
    const g = k => drift[`${w}VsOpen${k}`];
    const said = [];
    if (g('LufsDb') != null && g('LufsDb') <= -o.dropDb) said.push(`${-g('LufsDb')} dB quieter`);
    if (g('MotionRatio') != null && g('MotionRatio') <= o.motionDrop) said.push(`${Math.round(g('MotionRatio') * 100)}% of the motion`);
    if (g('CutsRatio') != null && g('CutsRatio') <= o.cutsDrop) said.push(g('CutsRatio') === 0 ? 'no cuts' : `${Math.round(g('CutsRatio') * 100)}% of the cut rate`);
    if (g('SilenceDelta') != null && g('SilenceDelta') >= o.silenceRise) said.push(`${Math.round(g('SilenceDelta') * 100)} points more silence`);
    if (g('LumaRatio') != null && g('LumaRatio') <= o.darker) said.push(`${Math.round(g('LumaRatio') * 100)}% of the brightness`);
    if (said.length) flags.push({ window: w, label: W === 'Mid' ? 'the middle' : 'the late stretch', said });
  }
  return flags;
}

function runWindow(ff, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ff, args);
    let out = '', err = '';
    p.stdout.setEncoding('utf8').on('data', s => { out += s; });
    p.stderr.setEncoding('utf8').on('data', s => { err += s; });
    p.on('error', reject);
    p.on('close', code => (code === 0 ? resolve({ out, err }) : reject(new Error(`ffmpeg exited ${code}: ${err.trim().split('\n').slice(-1)[0] ?? ''}`))));
  });
}

/** How the roll look is taken: small, six pictures a second, each compared with the one half a second on. */
const ROLL = Object.freeze({ w: 96, h: 180, fps: 6, lag: 3, bands: 6, most: 45 });

/**
 * Whether a stretch of small grey pictures (ROLL.w × ROLL.h bytes each) is a
 * credit roll: { heightsPerSec, travel } (frame heights a second, and over the
 * stretch), or null. Each picture's words are counted by row in ROLL.bands
 * columns, and the shift that best lines one picture's counts up with those of
 * half a second later is the speed there; a roll has one speed throughout.
 */
export function rollOf(frames, o = arcWeights()) {
  const { w, h, fps, lag, bands, most } = ROLL, n = frames.length;
  if (n < 2 * lag + 2) return null;
  const hist = new Float64Array(256);
  for (const f of frames) for (let i = 0; i < f.length; i++) hist[f[i]]++;
  let ground = 0, best = -1;
  for (let v = 0; v < 256; v++) { let s = 0; for (let u = Math.max(0, v - 6); u <= Math.min(255, v + 6); u++) s += hist[u]; if (s > best) { best = s; ground = v; } }
  if (best < o.rollGround * n * w * h) return null;
  const prof = frames.map(f => {
    const p = new Float64Array(h * bands);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(f[y * w + x] - ground) > 20) p[y * bands + Math.floor((x * bands) / w)]++;
    return p;
  });
  // Pearson's r of picture a's rows s down against picture b's.
  const match = (a, b, s) => {
    let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0; const m = (h - s) * bands;
    for (let i = 0; i < m; i++) { const x = a[i + s * bands], y = b[i]; sa += x; sb += y; aa += x * x; bb += y * y; ab += x * y; }
    const va = aa - (sa * sa) / m, vb = bb - (sb * sb) / m;
    return va > 0 && vb > 0 ? (ab - (sa * sb) / m) / Math.sqrt(va * vb) : 0;
  };
  const shifts = []; let worded = 0;
  for (let k = 0; k + lag < n; k++) {
    if (prof[k].filter(v => v > 0).length < 2 * bands || prof[k + lag].filter(v => v > 0).length < 2 * bands) continue;
    worded++;
    let top = { r: 0, s: 0 };
    for (let s = 0; s <= most; s++) { const r = match(prof[k], prof[k + lag], s); if (r > top.r) top = { r, s }; }
    if (top.s > 0 && top.r >= o.rollMatch) shifts.push(top.s);
  }
  if (worded < (n - lag) / 2 || shifts.length < 0.8 * worded) return null;
  const mid = median(shifts);
  if (shifts.filter(s => Math.abs(s - mid) <= 1.5).length < 0.9 * shifts.length) return null;
  const heightsPerSec = (mid * fps) / lag / h;
  return { heightsPerSec: r3(heightsPerSec), travel: r3((heightsPerSec * n) / fps) };
}

function rollFrames(ff, { file, from, len, pre }) {
  return new Promise(resolve => {
    const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-ss', String(from), '-t', String(len), '-i', file, '-an', '-sn', '-dn',
      '-vf', late(`${pre}fps=${ROLL.fps},scale=${ROLL.w}:${ROLL.h}:flags=area,format=gray`), '-f', 'rawvideo', 'pipe:1']);
    const chunks = [], size = ROLL.w * ROLL.h;
    p.stdout.on('data', d => chunks.push(d));
    p.on('error', () => resolve([]));
    p.on('close', () => { const b = Buffer.concat(chunks); resolve(Array.from({ length: Math.floor(b.length / size) }, (_, i) => b.subarray(i * size, (i + 1) * size))); });
  });
}

/**
 * Where the credits that fill the window at `from` began to roll: { from,
 * heightsPerSec }, or null when that window is no roll. `after` is the
 * earliest time looked at.
 */
export async function findRoll({ ff, file, from, len, after = 0, pre = '' }, o = arcWeights()) {
  const whole = rollOf(await rollFrames(ff, { file, from, len, pre }), o);
  if (!whole || whole.travel < 1) return null;
  let lo = after, hi = from;
  while (hi - lo > 1) {
    const at = (lo + hi) / 2, r = rollOf(await rollFrames(ff, { file, from: at, len: 4, pre }), o);
    if (r && Math.abs(r.heightsPerSec - whole.heightsPerSec) <= 0.25 * whole.heightsPerSec) hi = at; else lo = at;
  }
  return { from: r1(hi), heightsPerSec: whole.heightsPerSec };
}

/**
 * The probe: the three windows of `file` (a path or anything ffmpeg opens),
 * `duration` seconds long, run side by side. Returns the object design.json
 * keeps as `arcProbe`: { duration, seconds (the probe's wall time), windows:
 * { open, mid, late } each with its from, len and numbers, drift, flags }.
 */
export async function arcProbe({ ff, file, duration, hasAudio = true, pre = '', threads = 0, chip = [] }, o = arcWeights()) {
  const t0 = Date.now();
  const wins = arcWindows(duration);
  if (!wins.length) return null;
  const read = w => runWindow(ff, arcArgs({ file, from: w.from, len: w.len, hasAudio, pre, threads, chip }, o))
    .then(({ out, err }) => ({ from: w.from, len: w.len, ...parseArcWindow(out, err, w.len, o) }));
  const res = await Promise.all(wins.map(read));
  const windows = Object.fromEntries(wins.map((w, i) => [w.name, res[i]]));
  let drift = arcDrift(windows), roll = null;
  const { mid, late } = windows;
  if (late.cutsPerMin === 0 && arcFlags(drift, o).some(f => f.window === 'late')) {
    const after = mid.from + mid.len;
    roll = await findRoll({ ff, file, from: late.from, len: late.len, after, pre }, o);
    // Three seconds clear of the roll's start (known to about one: with two the
    // made film's window ended 1.4 s into its credits), and only when a whole window
    // fits between the middle one and it.
    const to = roll ? roll.from - 3 : 0;
    if (roll && to - ARC.windowSec >= after) {
      windows.late = { ...await read({ from: r3(to - ARC.windowSec), len: ARC.windowSec }), movedFrom: late.from };
      drift = arcDrift(windows);
    }
  }
  return { duration: r3(duration), seconds: r3((Date.now() - t0) / 1000), windows, drift, flags: arcFlags(drift, o), ...(roll ? { roll } : {}) };
}

/** The summary's lines. `stamp` writes a time as m:ss. */
export function arcLines(arc, stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`) {
  if (!arc) return [];
  if (arc.error) return [`- arc probe: not read, ${arc.error}`];
  const { open, mid, late } = arc.windows;
  const three = (k, f = v => v) => [open, mid, late].map(w => (w?.[k] == null ? '–' : f(w[k]))).join(', ');
  const when = [open, mid, late].map(w => `${stamp(w.from)}-${stamp(w.from + w.len)}`).join(', ');
  // With no window louder than silence there is no loudness to follow (PLAN
  // R-73): a film with no track read "loudness –, –, –", a silent track three
  // times ebur128's floor.
  const heard = [open, mid, late].some(w => w?.lufs != null && w.lufs > audioWeights().heardDb);
  const lines = [
    `- arc (three windows across the whole ${stamp(arc.duration)}: ${when}): ${heard ? `loudness ${three('lufs', v => `${v} LUFS`)}; ` : ''}motion ${three('motionMean', v => v.toFixed(2))}; cuts a minute ${three('cutsPerMin')}; ${heard ? `silence ${three('silenceShare', v => `${Math.round(v * 100)}%`)}; ` : ''}brightness ${three('lumaMed')} of 255`,
  ];
  if (arc.roll) lines.push(`- arc: end credits roll from about ${stamp(arc.roll.from)}${late.movedFrom != null ? ', so the late window was taken just before them' : ' and fill the late window'}`);
  for (const f of arc.flags ?? []) lines.push(`- arc: ${f.label} against the opening: ${f.said.join(', ')}`);
  return lines;
}
