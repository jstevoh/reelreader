#!/usr/bin/env node
/**
 * The pace and structure read (PLAN R-8, scripts/watchpace.mjs).
 *
 *   node scripts/watchpacetest.mjs
 *
 * Each measure is held to lengths, rows and a film whose answers are known
 * because they were made here:
 *
 *   (a) the 1/f slope: sequences of 512 made with a 1/f spectrum (random
 *       phases) read 1 within 0.2, five seeds; 1/f^0.5 reads 0.5 within 0.2;
 *       white noise reads within 0.3 of 0; the 1/f sequence shuffled (the same
 *       values, no order) reads within 0.3 of 0 too, so the slope is the
 *       order of the shots and not their spread; under 64 shots, no slope;
 *   (b) the rhythm: mean, median and CV of a short list worked by hand; a run
 *       of twenty quick shots then twenty slow ones has neighbouring shots
 *       alike (r over 0.8), the same lengths alternating quick and slow have
 *       them unlike (r under -0.8);
 *   (c) sections: three made sections (8 shots of about 2 s, 6 of about 6 s,
 *       10 of about 1.5 s, each length jittered by up to 15%) split at
 *       exactly shots 8 and 14; 50 made films of 200 shots from one log-normal
 *       split nowhere; 30 shots of 2 s then 30 of 2.6 s are one section (the fit
 *       alone splits them, the ratio bar joins them); one section of 30 shots
 *       does not split;
 *   (d) the opening, on rows made by hand: a 30 s clip with cuts at 0.5, 1.5
 *       and 2.5 s and then one every 9 s reads first cut 0.5 s, three cuts in
 *       the first 3 s against 1/3 in an average 3 s after, motion in the
 *       opening twice the rest's, loudness +10 dB, sound from 0.0 s; a clip
 *       under 12 s has no opening read;
 *   (e) intensity, on rows made by hand: a 60 s clip whose cuts, motion and
 *       loudness are raised only from 40 to 50 s peaks inside 40 to 50 s and
 *       is calmest outside it; rows that never change read "even throughout";
 *   (f) end to end, on a 48 s film made here at 30 frames a second: four
 *       quick opening shots (first cut at 1.0 s), four slow ones of 6 s, then
 *       ten quick ones of 1.5 s with faster motion, and a last one of 3.5 s.
 *       Watched at four samples a second: three sections, breaking within a
 *       frame of 5.5 and 29.5 s, read quick, slow, quick; the opening's first
 *       cut at 1.0 s; the intensity peak inside the last quick section; the
 *       summary, design.json and report.html carry it.
 *
 * Mutants (each tried by hand, 2026-11-28, and each turned this red): the
 * lengths shuffled before the slope (a), binary segmentation in place of
 * the fit (c and f, the slow middle), PENALTY 1 (c, the null films), no
 * joining of runs too alike (c), the opening window at 1 s (d). About half a minute.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { spectralSlope, shotRhythm, paceBreaks, hookRead, intensityCurve, paceLines } from './watchpace.mjs';
import { blobTake } from './watchreadtest.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
// A sequence of n with power falling as 1/f^a: a sum of cosines, amplitude
// k^(-a/2), random phases.
function coloured(n, a) {
  const ph = Array.from({ length: n / 2 }, () => rnd() * 2 * Math.PI);
  return Array.from({ length: n }, (_, t) => { let v = 0; for (let k = 1; k < n / 2; k++) v += k ** (-a / 2) * Math.cos((2 * Math.PI * k * t) / n + ph[k]); return v; });
}
const shuffle = x => { const y = [...x]; for (let i = y.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [y[i], y[j]] = [y[j], y[i]]; } return y; };

// ─── (a) the 1/f slope ───────────────────────────────────────────────────────
{
  const pink = Array.from({ length: 5 }, () => spectralSlope(coloured(512, 1)));
  check('(a) 1/f reads 1 within 0.2, five seeds', pink.every(v => near(v, 1, 0.2)), pink.map(v => v.toFixed(2)).join(' '));
  const half = Array.from({ length: 5 }, () => spectralSlope(coloured(512, 0.5)));
  check('(a) 1/f^0.5 reads 0.5 within 0.2', half.every(v => near(v, 0.5, 0.2)), half.map(v => v.toFixed(2)).join(' '));
  const white = Array.from({ length: 5 }, () => spectralSlope(Array.from({ length: 512 }, gauss)));
  check('(a) white noise reads within 0.3 of 0', white.every(v => near(v, 0, 0.3)), white.map(v => v.toFixed(2)).join(' '));
  const shuf = Array.from({ length: 5 }, () => spectralSlope(shuffle(coloured(512, 1))));
  check('(a) the 1/f values shuffled read within 0.3 of 0 (the slope is the order)', shuf.every(v => near(v, 0, 0.3)), shuf.map(v => v.toFixed(2)).join(' '));
  check('(a) under 64 values, no slope', spectralSlope(coloured(62, 1)) === null && shotRhythm(Array(40).fill(2)).alpha === null);
}

// ─── (b) the rhythm ──────────────────────────────────────────────────────────
{
  const r = shotRhythm([1, 2, 3, 10]);
  const sd = Math.sqrt(((1 - 4) ** 2 + (2 - 4) ** 2 + (3 - 4) ** 2 + (10 - 4) ** 2) / 3);
  check('(b) mean 4, median 2.5, CV worked by hand', r.mean === 4 && r.median === 2.5 && near(r.cv, sd / 4, 1e-9), `${r.mean} ${r.median} ${r.cv.toFixed(3)}`);
  const blocks = [...Array(20).fill(1), ...Array(20).fill(5)].map((v, i) => v * (1 + 0.05 * Math.sin(i)));
  const alt = Array.from({ length: 40 }, (_, i) => (i % 2 ? 5 : 1));
  const rb = shotRhythm(blocks), ra = shotRhythm(alt);
  check('(b) a quick run then a slow run: neighbours alike', rb.lag1 > 0.8, rb.lag1.toFixed(2));
  check('(b) quick and slow alternating: neighbours unlike', ra.lag1 < -0.8, ra.lag1.toFixed(2));
}

// ─── (c) sections ────────────────────────────────────────────────────────────
{
  const jit = v => v * (1 + 0.15 * (2 * rnd() - 1));
  const L = [...Array(8).fill(2), ...Array(6).fill(6), ...Array(10).fill(1.5)].map(jit);
  const b = paceBreaks(L);
  check('(c) three made sections split at shots 8 and 14', b.length === 2 && b[0] === 8 && b[1] === 14, JSON.stringify(b));
  let split = 0;
  for (let i = 0; i < 50; i++) if (paceBreaks(Array.from({ length: 200 }, () => Math.exp(Math.log(3) + 0.6 * gauss()))).length) split++;
  check('(c) 50 films of one log-normal pace split nowhere', split === 0, `${split} of 50 split`);
  check('(c) 30 shots of 2 s then 30 of 2.6 s: too alike to call a change of pace, one section', paceBreaks([...Array(30).fill(2), ...Array(30).fill(2.6)]).length === 0 && paceBreaks([...Array(30).fill(2), ...Array(30).fill(2.6)], { ratio: 1 }).length === 1);
  check('(c) one section of 30 shots does not split', paceBreaks(Array.from({ length: 30 }, () => jit(3))).length === 0);
}

// Rows made by hand: rate 4, motion and loudness by time, cuts flagged.
// ─── (g) the Overall's wording (R-183, R-180) ───────────────────────────────
// Where the peak falls is said by time: rows that leave a title out (5 to 25
// s of a 50 s film) put the peak at 30 s a third of the way through the
// samples and three fifths of the way through the film. And a rest ends at
// a cut: calm from 10 to 22 s with a cut at 16 is two rests of 6 s, not one
// of 12.
async function overallChecks() {
  const { overall } = await import('./watchoverall.mjs');
  const rows = [];
  for (let k = 0; k < 200; k++) { const t = k / 4; if (t >= 5 && t < 25) continue; rows.push({ t, motion: Math.abs(t - 30) < 0.6 ? 12 : 1 + 0.2 * Math.sin(t), lum: 0.5, colour: 0.5 }); }
  const o = overall({ rows, rate: 4 });
  check('(g) a peak at 0:30 of a 50 s film with a title left out comes "about two thirds through"', near(o.arc.peakShare, 0.6, 0.02) && /about two thirds through, at 0:30/.test(o.lines.join(' ')), `${o.arc.peakShare?.toFixed(2)}: ${o.lines.find(l => /strongest/.test(l))}`);
  const r2 = Array.from({ length: 120 }, (_, k) => { const t = k / 4; return { t, motion: t >= 10 && t < 22 ? 0.2 : 2 + Math.sin(t), lum: 0.5, colour: 0.5, cut: Math.abs(t - 16) < 1e-9 }; });
  const o2 = overall({ rows: r2, rate: 4 });
  check('(g) a rest ends at a cut', o2.arc.rest != null && o2.arc.rest <= 7, `rest ${o2.arc.rest} s at ${o2.arc.restAt}`);
  // R-49: the light in six stretches, as a film would hold it. The first is the test set's own
  // (the open movie's six sixths), which read "darkens".
  const lit = six => overall({ rows: Array.from({ length: 120 }, (_, k) => ({ t: k / 4, motion: 1 + 0.2 * Math.sin(k), lum: six[Math.floor(k / 20)], colour: 0.5 })), rate: 4 }).lines[0].match(/From start to end it [^.]*\./)?.[0] ?? '';
  const said = { film: lit([0.676, 0.549, 0.528, 0.371, 0.41, 0.544]), dip: lit([0.68, 0.6, 0.31, 0.31, 0.5, 0.64]), dark: lit([0.7, 0.65, 0.6, 0.5, 0.45, 0.4]), bright: lit([0.3, 0.3, 0.4, 0.4, 0.55, 0.6]), swell: lit([0.3, 0.4, 0.7, 0.7, 0.4, 0.3]), wobble: lit([0.5, 0.53, 0.48, 0.52, 0.47, 0.5]), held: lit([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]) };
  check('(g) light that falls and comes back is not called a darkening', /darkens to about 0:17 and then comes part of the way back/.test(said.film) && /darkens to about 0:\d+ and then comes back\./.test(said.dip) && /brightens to about 0:\d+ and then comes back\./.test(said.swell), JSON.stringify(said));
  check('(g) a one-way change of light still is, and a held or wobbling light says nothing', said.dark === 'From start to end it darkens.' && said.bright === 'From start to end it brightens.' && !said.wobble && !said.held);
  check('(g) the strongest moment is named as the motion\'s', /Its motion is strongest about two thirds through/.test(o.lines[0]) && !/strongest moment/.test(o.lines[0]));
}

function rowsFor(span, { cuts, motion, loud }) {
  const rows = [];
  for (let k = 0; k < span * 4; k++) {
    const t = k / 4;
    rows.push({ t, motion: motion(t), loud: loud ? loud(t) : null, cut: cuts.some(c => Math.abs(c - t) < 1e-9) });
  }
  return rows;
}

// ─── (d) the opening ─────────────────────────────────────────────────────────
{
  const cuts = [0.5, 1.5, 2.5, 3.0 + 9, 3.0 + 18, 3.0 + 27 - 0.5];
  const rows = rowsFor(30, { cuts, motion: t => (t < 3 ? 2 : 1), loud: t => (t < 3 ? -20 : -30) });
  rows.filter(r => r.cut).forEach(r => { r.motion = 40; });
  const h = hookRead({ rows, boundaries: cuts, from: 0, end: 30, hasSound: true });
  check('(d) first cut at 0.5 s, three in the first 3 s', h.firstCut === 0.5 && h.cuts === 3, `${h.firstCut} ${h.cuts}`);
  check('(d) against 1/3 in an average 3 s after (one cut every 9 s)', near(h.restPerHook, 1 / 3, 1e-9), h.restPerHook.toFixed(2));
  check('(d) motion twice the rest\'s (cut samples left out), +10 dB, sound from 0.0 s', near(h.motionRatio, 2, 1e-9) && near(h.loudDiff, 10, 1e-9) && h.soundAt === 0, `${h.motionRatio} ${h.loudDiff} ${h.soundAt}`);
  // A still clip: the rest's motion is codec noise (0.002%), no motion to
  // hold the opening against; it printed "170.6× the rest's" (R-183).
  const st = hookRead({ rows: rowsFor(30, { cuts: [], motion: t => (t < 3 ? 0.34 : 0.002) }), boundaries: [], from: 0, end: 30, hasSound: false });
  check('(d) a still rest gives no motion ratio, and the line does not print one', st.motionRatio === null && !/motion in the opening/.test(paceLines({ hook: st, rhythm: { n: 1 }, sections: [] }).join('\n')), `${st.motionRatio}`);
  check('(d) under 12 s, no opening read', hookRead({ rows: rows.slice(0, 40), boundaries: cuts.slice(0, 3), from: 0, end: 10, hasSound: true }) === null);
}

// ─── (e) intensity ───────────────────────────────────────────────────────────
{
  const hot = t => t >= 40 && t < 50;
  const cuts = [10, 25, 41, 42, 43, 44, 45, 46, 47, 48, 49, 55];
  const rows = rowsFor(60, { cuts, motion: t => (hot(t) ? 3 : 1), loud: t => (hot(t) ? -15 : -30) });
  rows.filter(r => r.cut).forEach(r => { r.motion = 60; });
  const c = intensityCurve({ rows, boundaries: cuts, from: 0, end: 60 });
  check('(e) peak inside 40 to 50 s, from cuts, motion and loudness', c.peak.from >= 40 - 1e-9 && c.peak.to <= 50 + 1e-9 && c.used.length === 3, `peak ${c.peak.from}–${c.peak.to}, ${c.used.join(', ')}`);
  check('(e) calmest outside it', c.calm.to <= 40 + 1e-9 || c.calm.from >= 50 - 1e-9, `${c.calm.from}–${c.calm.to}`);
  const flat = intensityCurve({ rows: rowsFor(60, { cuts: [], motion: () => 1 }), boundaries: [], from: 0, end: 60 });
  const lines = paceLines({ hook: null, rhythm: { n: 1 }, sections: [], curve: flat, span: 60, from: 0 });
  check('(e) rows that never change: "even throughout"', flat.flat && lines.some(l => /even throughout/.test(l)), lines.join(' | '));
}

// ─── (f) end to end ──────────────────────────────────────────────────────────
const ff = findFfmpeg();
const W = 320, H = 180, FPS = 30, SEC = 48;
const LENS = [1.0, 1.5, 1.5, 1.5, 6, 6, 6, 6, ...Array(10).fill(1.5), 3.5];
const CUTS = LENS.slice(0, -1).reduce((a, l) => [...a, (a.length ? a[a.length - 1] : 0) + l], []);
const COL = [
  [[240, 30, 20], [200, 60, 10]], [[20, 60, 240], [10, 120, 220]], [[30, 220, 40], [120, 230, 20]], [[240, 200, 20], [250, 140, 10]],
  [[200, 20, 200], [140, 30, 230]], [[20, 220, 220], [30, 160, 200]], [[230, 230, 230], [180, 180, 200]],
];
const takes = LENS.map((_, i) => blobTake(31 + i, COL[i % COL.length], i >= 8 && i < 18 ? 2.4 : 0.5, W, H));
const shotOf = t => CUTS.filter(c => t >= c - 1e-9).length;
const frame = f => { const i = shotOf(f / FPS + 1e-6); return takes[i](f - (i ? Math.round(CUTS[i - 1] * FPS) : 0)); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchpace-'));
const film = path.join(dir, 'film.webm');
{
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-c:v', 'libvpx', '-b:v', '3M', '-an', film], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < FPS * SEC; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
}
const out = path.join(dir, 'out');
const r = await watchVideo(film, { out, rate: 4, frames: 12, quiet: true, liquid: false });
const p = r.pace;
check('(f) every cut found', r.shots.count === LENS.length, `${r.shots.count} shots of ${LENS.length}`);
const secs = p.sections;
check('(f) three sections, quick, slow, quick', secs.length === 3 && secs.map(s => s.pace).join(' ') === 'quick slow quick', secs.map(s => `${s.from.toFixed(2)}–${s.to.toFixed(2)} ${s.pace} ${s.avg.toFixed(2)}`).join('; '));
check('(f) breaking within a frame of 5.5 s and 29.5 s', secs.length === 3 && near(secs[1].from, 5.5, 1 / FPS + 1e-3) && near(secs[2].from, 29.5, 1 / FPS + 1e-3), secs.map(s => s.from.toFixed(3)).join(', '));
check('(f) the opening\'s first cut at 1.0 s', near(p.hook?.firstCut, 1.0, 1 / FPS + 1e-3), `${p.hook?.firstCut}`);
check('(f) the intensity peak inside the last quick section', p.curve && p.curve.peak.mid >= 29.5 && p.curve.peak.mid <= 44.5, p.curve && `${p.curve.peak.mid.toFixed(1)} s (${p.curve.used.join(', ')})`);
const summary = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
check('(f) the summary has the opening, rhythm, sections and intensity', /- opening: first cut at 1\.0 s/.test(summary) && /- rhythm: 19 shots/.test(summary) && /- sections by pace: 0:00\.0–0:05\.5 quick/.test(summary) && /- intensity \(cuts, motion together/.test(summary),
  summary.split('\n').filter(l => /^- (opening|rhythm|sections|intensity)/.test(l)).join(' | '));
const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
check('(f) design.json carries it without its lines', dj.pace?.sections?.length === 3 && dj.pace?.rhythm?.n === 19 && !('lines' in dj.pace), `${dj.pace?.sections?.length}`);
const page = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
const ids = [...page.matchAll(/<section id="([^"]+)"/g)].map(m => m[1]);
check('(f) report.html has it after the shot list, with its curve', ids[ids.indexOf('shots') + 1] === 'pace' && /aria-label="intensity over the runtime"/.test(page), ids.join(', '));

await overallChecks();
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
