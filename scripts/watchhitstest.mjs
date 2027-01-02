/**
 * Known answers for the sound's hits and whether the picture answers them
 * (scripts/watchhits.mjs, PLAN R-400).
 *
 *   (a) on sounds made here: thumps and clicks are heard where they were put
 *       and told apart as bass and bright; a steady tone, steady noise and a
 *       rise far under hearing make no hit.
 *   (b) on frames made here: the same picture and a lamp turned up read no
 *       change of form, a lamp reads as light; all of the light moved is 100.
 *   (c) on series made here: a step after every hit is answered, with the
 *       lift, size and lag that were put in; a step before every hit is
 *       'late'; a picture that knows nothing is 'none'; a step on the hit's
 *       own frame belongs to the hit; a hit close behind another and a hit on
 *       a cut are not counted; too few hits says so.
 *   (d) end to end on made clips: shapes that jolt the frame after every hit
 *       answer strongly, 33 ms after it, in summary.md, design.json and the
 *       report; the same shapes jolting half a beat late, or only drifting,
 *       do not; a lamp that flashes on the hit is the light's answer, not the
 *       form's; with thumps and clicks in turn and jolts on the clicks alone
 *       the bright hits are answered and the bass hits are not; a steady tone
 *       has too few hits to say; no sound and `hits: false` have no line.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { clipReads } from './watchbatch.mjs';
import { hitsAcc, hitsFrame, hitsLines, hitsOut, hitsRead, hitsSection, hitsWeights, soundHits } from './watchhits.mjs';
import * as hitsMod from './watchhits.mjs';
import { cadenceRead } from './watchcadence.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
let seed = 20261224;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const o = hitsWeights(), TAU = 2 * Math.PI;

// A sound: a quiet pad, and a thump (60 Hz, dying in a tenth of a second) or a
// click (2.5 kHz, dying in a thirtieth) at each time given. Floats, at `sr`.
function sound(sec, { thumps = [], clicks = [], pad = 0.01, sr = 8000 } = {}) {
  const x = new Float64Array(Math.round(sec * sr));
  for (let i = 0; i < x.length; i++) x[i] = pad * Math.sin(TAU * 220 * i / sr);
  const put = (t0, hz, amp, die) => { for (let i = Math.round(t0 * sr), k = 0; i < x.length && k < sr * 0.4; i++, k++) x[i] += amp * Math.sin(TAU * hz * k / sr) * Math.exp(-die * k / sr); };
  for (const t of thumps) put(t, 60, 0.6, 25);
  for (const t of clicks) put(t, 2500, 0.4, 80);
  return x;
}
const int16 = x => Int16Array.from(x, v => Math.max(-32768, Math.min(32767, Math.round(v * 32767))));
const every = (from, step, sec) => { const a = []; for (let t = from; t < sec - 0.3; t += step) a.push(+t.toFixed(3)); return a; };

// ─── (a) sounds ───
{
  const thumps = every(0.2, 1, 12), clicks = every(0.7, 1, 12);
  const h = soundHits(int16(sound(12, { thumps, clicks })));
  const at = (t, kind) => h.some(x => x.kind === kind && x.t - t >= 0 && x.t - t <= 0.03);
  check('(a) 12 thumps and 11 clicks: 23 hits heard, each within 30 ms after it was put', thumps.length === 12 && clicks.length === 11 && h.length === 23 && thumps.every(t => at(t, 'bass')) && clicks.every(t => at(t, 'bright')), `${h.length} hits; ${h.filter(x => x.kind === 'bass').length} bass, ${h.filter(x => x.kind === 'bright').length} bright; first at ${h[0]?.t.toFixed(2)} s`);
  const tone = soundHits(int16(sound(12, { pad: 0.3 })));
  const hiss = soundHits(Int16Array.from({ length: 12 * 8000 }, () => Math.round(6000 * (rnd() - 0.5))));
  check('(a) a steady tone and steady noise have no hit', tone.length === 0 && hiss.length === 0, `${tone.length}, ${hiss.length}`);
  const faint = soundHits(int16(sound(12, { pad: 0 }).map((_, i) => (i > 40000 ? 0.0002 * Math.sin(TAU * 220 * i / 8000) : 0))));
  check('(a) a tone that starts 74 dB under full scale is not a hit', faint.length === 0, `${faint.length}`);
  check('(a) the clock: t0 is added to every hit', near(soundHits(int16(sound(3, { clicks: [1] })), { t0: 30 })[0]?.t, 31.01, 0.021));
  // R-403: a made song with a kick on every beat at 124 bpm (48 s, ~98 hits,
  // off the 10 ms hop grid so every phase is tested) and a snare laid on every
  // second kick. Without the 22 kHz read the snare sits under the kick's low
  // rise; with it, at least 95% of the snared kicks are bright and no bare
  // kick is, while the hit times and strengths stay unchanged.
  const snaredSong = (sec, sr, { beater = false, clap = false } = {}) => {
    const x = new Float64Array(Math.round(sec * sr)), beat = 60 / 124, beats = [];
    for (let i = 0; i < x.length; i++) x[i] = 0.01 * Math.sin(TAU * 220 * i / sr);
    const bp = (buf, fLo, fHi) => {
      const aL = 1 - Math.exp(-2 * Math.PI * fLo / sr), aH = 1 - Math.exp(-2 * Math.PI * fHi / sr);
      let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
      for (let i = 0; i < buf.length; i++) {
        h1 += aL * (buf[i] - h1); const p1 = buf[i] - h1; h2 += aL * (p1 - h2); const p2 = p1 - h2;
        l1 += aH * (p2 - l1); l2 += aH * (l1 - l2); buf[i] = l2;
      }
      return buf;
    };
    let s = 20261226; const u = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let b = 0; 0.25 + b * beat < sec - 0.5; b++) {
      const t = 0.25 + b * beat, i0 = Math.round(t * sr), snared = b % 2 === 1;
      let ph = 0;
      for (let k = 0; k < sr * 0.25 && i0 + k < x.length; k++) {
        const dt = k / sr; ph += TAU * (55 + 110 * Math.exp(-35 * dt)) / sr;
        x[i0 + k] += 0.65 * Math.sin(ph) * Math.exp(-14 * dt) + (beater ? 0.35 * u() * Math.exp(-200 * dt) : 0);
      }
      if (snared) {
        const len = Math.round(0.2 * sr), raw = new Float64Array(len);
        if (clap) {
          for (const d of [0, 0.011, 0.022, 0.032]) {
            const d0 = Math.round(d * sr);
            for (let k = d0; k < len; k++) raw[k] += u() * Math.exp(-(d === 0.032 ? 25 : 150) * (k - d0) / sr);
          }
          bp(raw, 1000, 5000);
          let pk = 0; for (let k = 0; k < len; k++) if (Math.abs(raw[k]) > pk) pk = Math.abs(raw[k]);
          for (let k = 0; k < len && i0 + k < x.length; k++) x[i0 + k] += (pk ? 0.45 / pk : 0) * raw[k];
        } else {
          for (let k = 0; k < len && i0 + k < x.length; k++) x[i0 + k] += 0.25 * u() * Math.exp(-28 * k / sr);
        }
      }
      beats.push({ t, snared });
    }
    return { x, beats };
  };
  const s8 = snaredSong(48, 8000), s22 = snaredSong(48, 22050);
  const h8 = soundHits(int16(s8.x)), h22 = soundHits(int16(s8.x), { kindPcm: int16(s22.x), kindSr: 22050 });
  const ofBeat = h => { let best = null, bd = Infinity; for (const b of s8.beats) { const d = Math.abs(h.t - b.t); if (d < bd) { bd = d; best = b; } } return bd < 0.05 ? best : null; };
  const snared22 = h22.filter(h => ofBeat(h)?.snared), bare22 = h22.filter(h => ofBeat(h) && !ofBeat(h).snared);
  const snBright = snared22.filter(h => h.kind === 'bright').length, bareBright = bare22.filter(h => h.kind === 'bright').length;
  check('(a) a snare laid on every second kick: at least 95% of snared kicks are bright and no bare kick is bright (22 kHz)', snared22.length >= 45 && bare22.length >= 45 && snBright >= 0.95 * snared22.length && bareBright === 0, `${h22.length} hits; 8 kHz bright ${h8.filter(h => h.kind === 'bright').length}; 22 kHz snared bright ${snBright} of ${snared22.length}, bare bright ${bareBright} of ${bare22.length}`);
  check('(a) the 22 kHz read keeps hit timing and strength unchanged', h22.length === h8.length && h22.every((h, i) => h.t === h8[i].t && h.strength === h8[i].strength), `${h22.length} of ${h8.length}`);
  const c8 = snaredSong(48, 8000, { beater: true, clap: true }), c22 = snaredSong(48, 22050, { beater: true, clap: true });
  const ch22 = soundHits(int16(c8.x), { kindPcm: int16(c22.x), kindSr: 22050 });
  const cSn = ch22.filter(h => ofBeat(h)?.snared), cBare = ch22.filter(h => ofBeat(h) && !ofBeat(h).snared);
  const cSnBr = cSn.filter(h => h.kind === 'bright').length, cBareBr = cBare.filter(h => h.kind === 'bright').length;
  check('(a) a kick with a beater click and a clap on every second kick: at least 95% of clapped kicks are bright and no bare kick is bright (22 kHz)', cSn.length >= 45 && cBare.length >= 45 && cSnBr >= 0.95 * cSn.length && cBareBr === 0, `${cSnBr} of ${cSn.length} clapped bright, ${cBareBr} of ${cBare.length} bare bright`);
  const th8 = int16(sound(12, { thumps, clicks })), th22 = int16(sound(12, { thumps, clicks, sr: 22050 }));
  const tk8 = soundHits(th8), tk22 = soundHits(th8, { kindPcm: th22, kindSr: 22050 });
  check('(a) existing thumps and clicks keep the same kinds with the 22 kHz read', tk22.length === tk8.length && tk22.every((h, i) => h.kind === tk8[i].kind && h.t === tk8[i].t), `${tk22.filter(h => h.kind === 'bass').length} bass, ${tk22.filter(h => h.kind === 'bright').length} bright`);
}

// ─── (b) frames ───
{
  const n = 1000, flat = Float64Array.from({ length: n }, (_, i) => 100 + (i % 7) * 10);
  const acc = hitsAcc();
  hitsFrame(acc, flat, 0); hitsFrame(acc, flat, 1 / 30); hitsFrame(acc, flat.map(v => v * 1.2), 2 / 30);
  check('(b) the same picture: 0 and 0; a lamp turned up a fifth: form 0, light 20%', acc.form[0] === 0 && acc.form[1] === 0 && acc.light[1] === 0 && near(acc.form[2], 0, 1e-9) && near(acc.light[2], 20, 1e-9), `form ${acc.form.map(v => v.toFixed(3))}, light ${acc.light.map(v => v.toFixed(1))}`);
  const left = Float64Array.from({ length: n }, (_, i) => (i < n / 2 ? 200 : 0)), right = Float64Array.from({ length: n }, (_, i) => (i < n / 2 ? 0 : 200));
  const b = hitsAcc(); hitsFrame(b, left, 0); hitsFrame(b, right, 1 / 30);
  check('(b) all of the light moved to the other half: form 100%, light 0', near(b.form[1], 100, 1e-9) && b.light[1] === 0, `${b.form[1]}`);
  const c = hitsAcc(); hitsFrame(c, left, 0); hitsFrame(c, left.map((v, i) => (i < n / 10 ? 0 : i >= n / 2 && i < n * 0.6 ? 200 : v)), 1 / 30);
  check('(b) a fifth of the light moved: form 20%', near(c.form[1], 20, 1e-9), `${c.form[1]}`);
}

// ─── (c) series ───
{
  const FPS = 30, SEC = 20, N = FPS * SEC;
  // 30 frames a second; a hit every half second from 1 s, on a frame's time.
  const hits = every(1, 0.5, SEC - 1).map(t => ({ t, strength: 20, kind: 'bass' }));
  const series = fn => { const acc = hitsAcc(); for (let i = 0; i < N; i++) { acc.t.push(i / FPS); acc.form.push(fn(i)); acc.light.push(0); } return acc; };
  const frameOf = t => Math.round(t * FPS);
  const stepAt = d => { const on = new Set(hits.map(h => frameOf(h.t) + d)); return series(i => (on.has(i) ? 3 : 0.5)); };
  const A = hitsRead(stepAt(1), hits);
  check('(c) a step of 3% on the frame after every hit, 0.5% otherwise: all answered, lift (3 + floor) / (0.5 + floor), size 2.5%, 33 ms', A.of === hits.length && A.answered === A.of && A.verdict === 'strong' && near(A.lift, (3 + o.formFloor) / (0.5 + o.formFloor), 1e-9) && near(A.size, 2.5, 1e-9) && A.lagMs === 33 && A.p < 1e-6 && near(A.fps, 30, 0.01), `${A.answered} of ${A.of}, ${A.lift.toFixed(2)}×, size ${A.size}, ${A.lagMs} ms, ${A.verdict}`);
  const own = hitsRead(stepAt(0), hits);
  check('(c) a step on the hit\'s own frame belongs to the hit', own.answered === own.of && own.lagMs === 0, `${own.answered} of ${own.of}, ${own.lagMs} ms`);
  const L = hitsRead(stepAt(-2), hits);
  check('(c) a step two frames before every hit: none answered, said to be ahead of the sound', L.answered === 0 && L.verdict === 'late' && near(L.size, -2.5, 1e-9) && /changes less after a hit than before it/.test(hitsLines(L)[0]), `${L.answered} of ${L.of}, ${L.verdict}`);
  const half = hitsRead(stepAt(8), hits);
  check('(c) a step half a beat late is in neither window: a tie every time, none answered, lift 1', half.answered === 0 && near(half.lift, 1, 1e-9) && half.size === 0, `${half.answered} of ${half.of}, ${half.lift}`);
  let said = 0;
  for (let k = 0; k < 200; k++) { const r = hitsRead(series(() => 0.5 + rnd()), hits); if (r.verdict !== 'none' && r.verdict !== 'late') said++; }
  check('(c) 200 pictures that know nothing of the sound: said to answer no more often than the 5% the count allows', said <= 16, `${said} of 200`);
  const weak = hitsRead(series(i => (hits.some(h => frameOf(h.t) + 1 === i) ? 0.6 : 0.5)), hits), mid = hitsRead(series(i => (hits.some(h => frameOf(h.t) + 1 === i) ? 0.8 : 0.5)), hits);
  check('(c) the words: under 1.25× faint, under 2× clear', weak.verdict === 'faint' && mid.verdict === 'clear', `${weak.lift.toFixed(2)}× ${weak.verdict}, ${mid.lift.toFixed(2)}× ${mid.verdict}`);
  const still = hitsRead(stepAt(1).form.map ? { ...stepAt(1), form: stepAt(1).form.map(v => (v === 3 ? 3 : 0)) } : null, hits);
  check('(c) dead still until the hit: a large lift, not a division by nothing', Number.isFinite(still.lift) && near(still.lift, (3 + o.formFloor) / o.formFloor, 1e-9), `${still.lift}`);
  // A second hit a tenth of a second behind every other one: it is not counted, and the first still is.
  const close = [...hits, ...hits.filter((_, i) => i % 2 === 0).map(h => ({ ...h, t: h.t + 0.1 }))].sort((p, q) => p.t - q.t);
  const G = hitsRead(stepAt(1), close);
  check('(c) a hit a tenth of a second behind another is not counted', G.heard === close.length && G.of === hits.length && G.answered === G.of, `${G.of} of ${G.heard} heard`);
  const cuts = hits.filter((_, i) => i % 3 === 0).map(h => h.t), C = hitsRead(stepAt(1), hits, { cuts });
  check('(c) a hit on a cut is left to the shot list', C.atCuts === cuts.length && C.of === hits.length - cuts.length && /on a cut left to the shot list/.test(hitsLines(C)[0]), `${C.atCuts} on cuts, ${C.of} counted`);
  const kinds = hits.map((h, i) => ({ ...h, kind: i % 2 ? 'bright' : 'bass' })), on = new Set(kinds.filter(h => h.kind === 'bright').map(h => frameOf(h.t) + 1));
  const K = hitsRead(series(i => (on.has(i) ? 3 : 0.5)), kinds);
  check('(c) steps on the bright hits alone, as many bass hits: half of all answered, a coin, and the line says it answers the bright ones', K.verdict === 'strong' && K.on === 'bright' && K.answered * 2 === K.of && K.p > 0.5 && K.bright.answered === K.bright.of && K.bass.answered === 0 && /it answers the bright hits \(claps, snares, hats clear of the bass\) strongly and not the rest: after 18 of 18 of them/.test(hitsLines(K)[0]) && /bass hits 1\.00× \(0 of 18, could be luck\)/.test(hitsLines(K)[0]) && hitsOut(K).on === 'bright', hitsLines(K)[0].slice(0, 420));
  const six = kinds.slice(0, 13), S6 = hitsRead(series(i => (on.has(i) ? 3 : 0.5)), six);
  check('(c) six bright hits of thirteen, all answered: a second look needs more than six, so none', S6.bright.of === 6 && S6.bright.answered === 6 && S6.verdict === 'none' && S6.on === 'all', `${S6.bright.answered} of ${S6.bright.of}, p ${S6.bright.p.toFixed(4)}, ${S6.verdict}`);
  const lampOnly = { ...series(() => 0.5), light: series(i => (hits.some(h => frameOf(h.t) + 1 === i) ? 20 : 0.1)).form }, LO = hitsRead(lampOnly, hits);
  const lampLeak = { ...stepAt(1), form: stepAt(1).form.map(v => (v === 3 ? 0.8 : 0.5)), light: lampOnly.light }, LL = hitsRead(lampLeak, hits);
  const both = { ...stepAt(1), light: lampOnly.light }, LB = hitsRead(both, hits);
  check('(c) the light steps a fifth on every hit: with the form still, or changing by a sixtieth of it, the answer is the light\'s; with the form changing by an eighth of it, the form\'s too', LO.verdict === 'light' && LL.verdict === 'light' && LB.verdict === 'strong' && /whole light steps on them and little else changes/.test(hitsLines(LL)[0]) && /its whole light steps on them too/.test(hitsLines(LB)[0]), `${LO.verdict}, ${LL.verdict} (${LL.size.toFixed(2)} of ${LL.light.size.toFixed(1)}), ${LB.verdict}`);
  const few = hitsRead(stepAt(1), hits.slice(0, o.least - 1));
  check('(c) seven hits are too few to say, and there is no section', few.few === true && /too few clear hits/.test(hitsLines(few)[0]) && hitsSection(few) === null && hitsOut(few).few === true, hitsLines(few)[0]);
  const sec = hitsSection(A);
  check('(c) the section and design.json\'s copy', sec.id === 'hits' && sec.after === 'shots' && /answered/.test(sec.html) && hitsOut(A).verdict === 'strong' && hitsOut(A).light.of === A.of && hitsLines(null).length === 0 && /not read, boom/.test(hitsLines({ error: 'boom' })[0]));
  // R-402: slow brightness swells over 0 to 1 s, cross-correlated per hit.
  const slowHits = every(0.2, 1, 16).map(t => ({ t, strength: 20, kind: 'bass' }));
  const lumSeries = (fn, formFn = () => 0.5 + 0.01 * (rnd() - 0.5)) => {
    const acc = hitsAcc(), px = new Float64Array(16);
    for (let i = 0; i < 16 * FPS; i++) {
      const t = i / FPS, v = fn(t);
      px.fill(v);
      hitsFrame(acc, px, t);
      acc.form[i] = formFn(i);
    }
    return acc;
  };
  const gaussLum = (ts, d, sig = 0.08) => t => { let g = 40; for (const b of ts) { const u = t - (b + d); g += 15 * Math.exp(-0.5 * (u / sig) ** 2); } return g; };
  const swDelays = [0.1, 0.3, 0.5, 0.8].map(d => ({ d, r: hitsRead(lumSeries(gaussLum(slowHits.map(h => h.t), d, 0.06)), slowHits) }));
  check('(c) brightness swells peaking 0.1, 0.3, 0.5 and 0.8 s after each bass hit read within 50 ms, while slow ones keep verdict none',
    swDelays.every(({ d, r }) => r.swell && near(r.swell.delayMs, d * 1000, 50) && (d < 0.5 || r.verdict === 'none')),
    swDelays.map(({ d, r }) => `${d}s->${r.swell ? `${r.swell.delayMs}ms` : 'none'} (${r.verdict})`).join(', '));
  const rcos5 = hitsRead(lumSeries(t => { let g = 40; for (const h of slowHits) { const u = t - h.t; if (u >= 0 && u <= 1) g += 15 * 0.5 * (1 - Math.cos(Math.PI * u / 0.5)); } return g; }), slowHits);
  check('(c) a raised-cosine swell peaking 0.5 s after each hit reads 500 ms within 50 ms (brightness level, not step size)',
    rcos5.swell && near(rcos5.swell.delayMs, 500, 50) && rcos5.verdict === 'none',
    rcos5.swell ? `${rcos5.swell.delayMs} ms, r ${rcos5.swell.r.toFixed(2)}` : 'none');
  const swUnrel = hitsRead(lumSeries(gaussLum(every(0.1, 1.37, 16), 0, 0.08)), slowHits);
  const swSlow = hitsRead(lumSeries(t => 40 + 15 * Math.sin(TAU * t / 5)), slowHits);
  const swDrift = hitsRead(lumSeries(t => 40 + 1.5 * t), slowHits);
  const swNoise = hitsRead(lumSeries(() => 40 + 8 * (rnd() - 0.5)), slowHits);
  check('(c) unrelated periodic swells, a 5 s wave, a linear drift and random noise read no swell delay',
    swUnrel.swell === null && swSlow.swell === null && swDrift.swell === null && swNoise.swell === null,
    [swUnrel, swSlow, swDrift, swNoise].map(x => x.swell ? `${x.swell.delayMs}ms` : 'none').join(', '));
  const swCuts = hitsRead(lumSeries(gaussLum(slowHits.map(h => h.t), 0.5, 0.06)), slowHits, { cuts: slowHits.map(h => h.t + 0.5) });
  check('(c) cuts inside every swell window skip those hits so no swell is reported', swCuts.swell === null);
  const mixHits = [...slowHits, ...[0.57, 1.63, 2.71, 3.49, 4.82, 5.55, 6.68, 7.45, 8.77, 9.61, 10.53, 11.79, 12.62, 13.48].map(t => ({ t, strength: 20, kind: 'bright' }))].sort((a, b) => a.t - b.t);
  const swBass = hitsRead(lumSeries(gaussLum(slowHits.map(h => h.t), 0.5, 0.06)), mixHits);
  check('(c) swells tied to bass hits with irregular bright hits between them read on bass within 50 ms',
    swBass.swell && swBass.swell.on === 'bass' && near(swBass.swell.delayMs, 500, 50),
    swBass.swell ? `${swBass.swell.on} ${swBass.swell.delayMs} ms` : 'none');
  const sw5 = swDelays[2].r;
  check('(c) summary line, report section and design.json carry the swell delay when found and null when absent',
    /brightness swells peak \d+ ms after the hit/.test(hitsLines(sw5)[0]) && /Brightness swell delay/.test(hitsSection(sw5)?.html ?? '') && near(hitsOut(sw5).swell?.delayMs, 500, 50) && hitsOut(swUnrel).swell === null && !/brightness swells/.test(hitsLines(swUnrel)[0]),
    hitsLines(sw5)[0].slice(-100));
}

// ─── (d) end to end ───
const ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hits-'));
const W = 160, H = 90, FPS = 30;
// Eight soft round shapes on a dim ground that drift a fifth of a pixel a
// frame and wrap round the edges, so the picture's light never changes by
// their moving. `jolts` are the frames on which they all jump six pixels;
// `lamp(f)` is a gain on the whole picture.
const SHAPES = Array.from({ length: 8 }, () => ({ x: rnd() * W, y: rnd() * H, r: 6 + rnd() * 8, a: 60 + rnd() * 80, dx: rnd() - 0.5, dy: rnd() - 0.5 }));
function draw(f, { jolts = new Set(), lamp = null }, state) {
  if (jolts.has(f)) state.off += 6;
  const px = Buffer.alloc(W * H), g = lamp ? lamp(f) : 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 24;
    for (const s of SHAPES) {
      let ex = Math.abs(x - ((s.x + state.off + 0.2 * f * s.dx) % W + W) % W), ey = Math.abs(y - ((s.y + 0.2 * f * s.dy) % H + H) % H);
      if (ex > W / 2) ex = W - ex; if (ey > H / 2) ey = H - ey;
      const d2 = (ex * ex + ey * ey) / (s.r * s.r);
      if (d2 < 9) v += s.a * Math.exp(-d2);
    }
    px[y * W + x] = Math.max(0, Math.min(255, Math.round(v * g)));
  }
  return px;
}
function wav(file, x, sr) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  const s = int16(x); for (let i = 0; i < s.length; i++) b.writeInt16LE(s[i], 44 + i * 2);
  fs.writeFileSync(file, b);
}
// A clip: the picture piped in, the sound (when there is one) from a WAV made
// here and kept as it is (PCM in Matroska), so a hit is where it was put.
const clip = (name, sec, pic, snd) => new Promise((ok, no) => {
  const file = path.join(dir, `${name}.mkv`), w = path.join(dir, `${name}.wav`);
  if (snd) wav(w, sound(sec, { ...snd, sr: 44100 }), 44100);
  const p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', ...(snd ? ['-i', w] : []),
    '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', ...(snd ? ['-c:a', 'pcm_s16le'] : ['-an']), file]);
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { const state = { off: 0 }; for (let f = 0; f < sec * FPS; f++) if (!p.stdin.write(draw(f, pic, state))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
const base = { quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false, blink: false, texture: false, liquid: false };
const read = async (file, more = {}) => {
  const out = `${file}-out${Object.keys(more).length}`, r = await watchVideo(file, { ...base, ...more, out });
  return { r, summary: fs.readFileSync(path.join(out, 'summary.md'), 'utf8'), design: JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8')), report: more.metricsOnly ? '' : fs.readFileSync(path.join(out, 'report.html'), 'utf8') };
};
const line = s => s.split('\n').find(l => /picture on the sound's hits/.test(l)) ?? 'no line';
const SECTION = /<section id="hits">/, quick = { metricsOnly: true };
try {
  const SEC = 16, beats = every(0.2, 0.5, SEC), thumps = every(0.2, 1, SEC), clicks = every(0.7, 1, SEC);
  const frames = (ts, d) => new Set(ts.map(t => Math.round(t * FPS) + d));
  const flash = f => { let g = 1; for (const t of beats) { const k = f - Math.round(t * FPS) - 1; if (k >= 0 && k < 12) g += 0.3 * Math.exp(-k / 3); } return g; };
  const [on, off, drift, lamp, kinds, tone, mute] = await Promise.all([
    clip('on', SEC, { jolts: frames(beats, 1) }, { thumps: beats }),
    clip('off', SEC, { jolts: frames(beats, 8) }, { thumps: beats }),
    clip('drift', SEC, {}, { thumps: beats }),
    clip('lamp', SEC, { lamp: flash }, { thumps: beats }),
    clip('kinds', SEC, { jolts: frames(clicks, 1) }, { thumps, clicks }),
    clip('tone', SEC, { jolts: frames(beats, 1) }, { pad: 0.3 }),
    clip('mute', SEC, { jolts: frames(beats, 1) }, null),
  ]);
  const A = await read(on), a = A.design.hits;
  check('(d) jolts the frame after every hit: answered strongly, about 33 ms after, in summary.md, design.json and the report', a?.verdict === 'strong' && a.answered >= a.of - 1 && a.of >= 28 && a.lift > 3 && a.size > 2 && near(a.lagMs, 33, 25) && a.on === 'all' && /it answers them strongly/.test(line(A.summary)) && SECTION.test(A.report), line(A.summary));
  check('(d) the jolts do not change the picture\'s light, and its light does not answer', a?.light && Math.abs(a.light.size) < 0.5, `light ${a?.light?.lift}×, size ${a?.light?.size}`);
  check('(d) a duel\'s reads carry the lift and the size', clipReads(A.r).hitLift === A.r.hits.lift && clipReads(A.r).hitSize === A.r.hits.size && A.r.hits.lift > 3);
  const B = await read(off, quick), b = B.design.hits;
  check('(d) the same jolts half a beat late: not said to answer clearly, lift under 1.25', b && !b.few && !['clear', 'strong', 'light'].includes(b.verdict) && b.lift < 1.25, line(B.summary));
  const D = await read(drift, quick), d = D.design.hits;
  check('(d) only drifting: not said to answer clearly, lift under 1.25', d && !d.few && !['clear', 'strong', 'light'].includes(d.verdict) && d.lift < 1.25, line(D.summary));
  const Lm = await read(lamp), l = Lm.design.hits;
  check('(d) a lamp that flashes on the hit: the light answers nearly every one by a fifth or more, the form by under a tenth of that, and it is called the light\'s', l?.verdict === 'light' && l.light.answered >= l.light.of - 1 && l.light.p < 0.001 && l.light.size > 20 && Math.abs(l.size) < l.light.size / 10 && /whole light steps on them and little else changes/.test(line(Lm.summary)), line(Lm.summary));
  const K = await read(kinds), k = K.design.hits;
  check('(d) thumps and clicks in turn, jolts on the clicks: bright hits answered, bass hits not', k?.bright?.of >= 13 && k.bass?.of >= 13 && k.bright.answered >= k.bright.of - 1 && k.bright.lift > 3 && k.bass.lift < 1.25 && k.bass.p > 0.01 && /bright hits \(claps, snares, hats clear of the bass\)/.test(line(K.summary)), line(K.summary));
  const T = await read(tone), M = await read(mute, quick), X = await read(on, { ...quick, hits: false });
  check('(d) a steady tone: too few hits to say, and no section', T.design.hits?.few === true && /too few clear hits/.test(line(T.summary)) && !SECTION.test(T.report) && SECTION.test(K.report), line(T.summary));
  check('(d) no sound, and hits turned off: no line, null in design.json', line(M.summary) === 'no line' && M.design.hits === null && line(X.summary) === 'no line' && X.design.hits === null);
  const snFile = path.join(dir, 'snared.mkv'), snWav = path.join(dir, 'snared.wav');
  const snAudio = new Float64Array(SEC * 44100), snBeat = 0.5, snTimes = [];
  for (let i = 0; i < snAudio.length; i++) snAudio[i] = 0.01 * Math.sin(TAU * 220 * i / 44100);
  for (let b = 0; 0.2 + b * snBeat < SEC - 0.3; b++) {
    const t = +(0.2 + b * snBeat).toFixed(3), i0 = Math.round(t * 44100);
    let ph = 0;
    for (let k = 0; k < 44100 * 0.25 && i0 + k < snAudio.length; k++) {
      const dt = k / 44100; ph += TAU * (55 + 110 * Math.exp(-35 * dt)) / 44100;
      snAudio[i0 + k] += 0.65 * Math.sin(ph) * Math.exp(-14 * dt);
    }
    if (b % 2 === 1) {
      snTimes.push(t);
      for (let k = 0; k < 44100 * 0.2 && i0 + k < snAudio.length; k++) snAudio[i0 + k] += 0.25 * (rnd() * 2 - 1) * Math.exp(-28 * k / 44100);
    }
  }
  wav(snWav, snAudio, 44100);
  await new Promise((ok, no) => {
    const p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-i', snWav,
      '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', snFile]);
    p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok()));
    (async () => { const state = { off: 0 }, j = frames(snTimes, 1); for (let f = 0; f < SEC * FPS; f++) if (!p.stdin.write(draw(f, { jolts: j }, state))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
  });
  const Sn = await read(snFile, quick), sn = Sn.design.hits;
  check('(d) kick on every beat with a snare on every second kick, jolts on the snared kicks: bright hits answered, bare kicks not (22 kHz)', sn?.bright?.of >= 14 && sn.bass?.of >= 14 && sn.bright.answered >= sn.bright.of - 1 && sn.bright.lift > 3 && sn.bass.lift < 1.25 && sn.bass.p > 0.01 && /bright hits \(claps, snares, hats clear of the bass\)/.test(line(Sn.summary)), line(Sn.summary));
  // R-402: end-to-end slow brightness swells on made clips.
  const slowBeats = every(0.2, 1, SEC);
  const swellGain = (ts, d, sig = 0.06) => f => { const t = f / FPS; let g = 1; for (const b of ts) { const u = t - (b + d); g += 0.35 * Math.exp(-0.5 * (u / sig) ** 2); } return g; };
  const [sw01, sw03, sw05, sw08, swOwn] = await Promise.all([
    clip('swell-01', SEC, { lamp: swellGain(slowBeats, 0.1) }, { thumps: slowBeats }),
    clip('swell-03', SEC, { lamp: swellGain(slowBeats, 0.3) }, { thumps: slowBeats }),
    clip('swell-05', SEC, { lamp: swellGain(slowBeats, 0.5) }, { thumps: slowBeats }),
    clip('swell-08', SEC, { lamp: swellGain(slowBeats, 0.8) }, { thumps: slowBeats }),
    clip('swell-own', SEC, { lamp: swellGain(every(0.1, 1.37, SEC), 0, 0.08) }, { thumps: slowBeats }),
  ]);
  const R01 = await read(sw01, quick), R03 = await read(sw03, quick), R05 = await read(sw05), R08 = await read(sw08, quick), Rown = await read(swOwn, quick);
  check('(d) brightness swells 0.1, 0.3, 0.5 and 0.8 s after each bass note read within 50 ms; slow ones are not counted as answered clearly and report the delay',
    [[0.1, R01], [0.3, R03], [0.5, R05], [0.8, R08]].every(([d, R]) => R.design.hits?.swell && near(R.design.hits.swell.delayMs, d * 1000, 50) && /brightness swells peak \d+ ms after/.test(line(R.summary)))
      && [R03, R05, R08].every(R => !['clear', 'strong', 'light'].includes(R.design.hits.verdict) && R.design.hits.lift < 1.25) && SECTION.test(R05.report),
    [[0.1, R01], [0.3, R03], [0.5, R05], [0.8, R08]].map(([d, R]) => `${d}s->${R.design.hits?.swell ? `${R.design.hits.swell.delayMs}ms` : 'none'} (${R.design.hits?.verdict})`).join(', '));
  check('(d) a clip swelling on its own 1.37 s schedule, and flat-brightness clips, read no swell delay',
    Rown.design.hits?.swell === null && !/brightness swells/.test(line(Rown.summary)) && a.swell === null && b.swell === null && d.swell === null,
    line(Rown.summary));
  check('(d) a lamp flashing every half second reports its first peak, not the next beat\'s echo',
    l.swell && near(l.swell.delayMs, 33, 50) && l.swell.near >= l.swell.of - 2,
    l.swell ? `${l.swell.delayMs} ms (${l.swell.near} of ${l.swell.of})` : 'none');
  // R-405: shared decode helpers and watchVideo parity with cadence enabled.
  const hitPcm = int16(sound(SEC, { thumps: beats })), tonePcm = int16(sound(SEC, { pad: 0.3 }));
  check('(d) hitsNeedsDecode distinguishes hits from tone, silence and missing audio',
    typeof hitsMod.hitsNeedsDecode === 'function' && hitsMod.hitsNeedsDecode(hitPcm, 0) === true && hitsMod.hitsNeedsDecode(tonePcm, 0) === false && hitsMod.hitsNeedsDecode(null, 0) === false && hitsMod.hitsNeedsDecode(hitPcm.subarray(0, 4000), 0) === false,
    `fn=${typeof hitsMod.hitsNeedsDecode}`);
  const sharedAcc = hitsAcc(), hitsH = Math.max(16, 2 * Math.round((hitsMod.HITS_W * (H / W)) / 2));
  const sharedC = await cadenceRead({ ff, seek: ['-i', on], span: SEC, hits: { width: hitsMod.HITS_W, height: hitsH, maxSec: o.maxSec, onFrame: (px, t) => hitsFrame(sharedAcc, px, t) } });
  const sharedKind = typeof hitsMod.hitsDecodeAudio === 'function' ? await hitsMod.hitsDecodeAudio({ ff, seek: ['-i', on], maxSec: o.maxSec }) : null;
  const sepHDirect = await hitsMod.hitsFile({ ff, seek: ['-i', on], aspect: H / W, pcm: hitPcm, span: SEC }, o);
  const sharedH = sharedAcc.t.length && sharedKind ? await hitsMod.hitsFile({ ff, seek: ['-i', on], aspect: H / W, pcm: hitPcm, span: SEC, acc: sharedAcc, kindPcm: sharedKind }, o) : null;
  const sepCOnly = await read(on, { ...quick, cadence: true, hits: false });
  const bothOn = await read(on, { ...quick, cadence: true, hits: true });
  check('(d) shared decode gives the same hits and cadence as running them separately',
    sharedAcc.t.length === SEC * FPS && JSON.stringify(sharedC) === JSON.stringify(sepCOnly.design.cadence) && JSON.stringify(hitsOut(sharedH)) === JSON.stringify(hitsOut(sepHDirect)) && JSON.stringify(bothOn.design.hits) === JSON.stringify(a) && JSON.stringify(bothOn.design.cadence) === JSON.stringify(sepCOnly.design.cadence),
    `sharedFrames=${sharedAcc.t.length}, directSame=${JSON.stringify(hitsOut(sharedH)) === JSON.stringify(hitsOut(sepHDirect))}, hitsSame=${JSON.stringify(bothOn.design.hits) === JSON.stringify(a)}, cadSame=${JSON.stringify(bothOn.design.cadence) === JSON.stringify(sepCOnly.design.cadence)}`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} of ${total} FAILED` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
