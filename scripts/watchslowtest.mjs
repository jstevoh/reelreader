/**
 * Known answers for the slow-change read (scripts/watchslow.mjs, PLAN R-275).
 *
 *   (a) on rows made here, no video: a light on a 7 s sine, a square and a
 *       saw is found at 7 s; the same at 10 samples a second; a light and a
 *       colour swinging together are one cycle of two; a swing in the last
 *       minute of three is placed there; a hue turning right round is a cycle
 *       of hue. A darkening is a drift and not a cycle; a jump half-way is two
 *       chapters and not a drift; a look that comes back takes its letter; a
 *       change over 8 s is said to take about 8 s, one at a cut to be with a
 *       cut; a slow swing alone is one chapter; a montage is one chapter.
 *       Over a cut film a 9 s light is still found, and levels that only
 *       follow even cuts, or a film that darkens under them, are no cycle. A take
 *       that plays again in another hue is said to, and one that does not is not.
 *   (b) 300 made wanders (random walks, and noise that forgets itself in 2 to
 *       20 s, half of them smoothed), the slow change every clip has: at most
 *       one may read as a cycle. This is the check that the read does not see
 *       an LFO in anything that goes up and down.
 *   (c) end to end: a made one-take clip of 72 s, warm dye, cool dye, warm
 *       again, each change a 4 s mix with no cut, the light swinging every
 *       6 s throughout. It reads A B A with the changes where they were made
 *       and the light at 6 s; the pace read, which has only cuts to go by,
 *       has one section for it. summary.md, design.json, story.md and the
 *       report carry it.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { slowRead, findCycle, slowWeights, slowSection } from './watchslow.mjs';
import { blobTake } from './watchreadtest.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
let seed = 20261222;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());

// ─── (a) rows made here ─────────────────────────────────────────────────────
const hues = deg => { const h = new Array(12).fill(0), p = (((deg % 360) + 360) % 360) / 30, i = Math.floor(p); h[i % 12] += 100 * (1 - (p - i)); h[(i + 1) % 12] += 100 * (p - i); return h; };
// A row is a calm blue picture, a little noise on everything; `f(t)` says what is different.
const make = (sec, rate, f, cuts = []) => Array.from({ length: Math.round(sec * rate) }, (_, k) => {
  const t = k / rate, o = { lum: 0.4, colour: 0.6, hue: 240, motion: 6 / rate, ...f(t) };
  return { t, lum: o.lum + 0.01 * gauss(), colour: o.colour + 0.01 * gauss(), hue12: hues(o.hue), motion: Math.max(0, o.motion * (1 + 0.15 * gauss())),
    cut: cuts.some(c => t >= c && t < c + 1 / rate - 1e-9) };
});
const read = (sec, f, { rate = 4, cuts = [] } = {}) => slowRead({ rows: make(sec, rate, f, cuts), rate });
const cyc = s => (s.cycles.length ? s.cycles.map(c => `${c.measures.map(m => m.measure).join('+')} ${c.period} s, ${c.from} to ${c.to}, ${c.measures[0].regularity}`).join('; ') : 'none');
const chap = s => `${s.form}: ${s.chapters.map(c => `${c.from}–${c.to}`).join(', ')}`;
const dri = s => s.drifts.map(d => `${d.measure} ${d.start} to ${d.end}`).join('; ') || 'none';
const sin = (t, p) => Math.sin((2 * Math.PI * t) / p);

{
  check('(a) seven samples: null', slowRead({ rows: make(1.75, 4, () => ({})), rate: 4 }) === null);
  const calm = read(60, () => ({}));
  check('(a) nothing changing: no cycle, no drift, one chapter', !calm.cycles.length && !calm.drifts.length && calm.form === 'A' && /nothing changes by a noticeable step/.test(calm.lines[0]), `${cyc(calm)}; ${dri(calm)}; ${chap(calm)}`);

  const shapes = { sine: t => sin(t, 7), square: t => (t % 7 < 3.5 ? 1 : -1), saw: t => ((t % 7) / 7) * 2 - 1 };
  for (const [name, f] of Object.entries(shapes)) {
    const s = read(60, t => ({ lum: 0.4 + 0.08 * f(t) }));
    check(`(a) light on a 7 s ${name}: one cycle, of light, at 7 s; one chapter`, s.cycles.length === 1 && s.cycles[0].measures[0].measure === 'light' && near(s.cycles[0].period, 7, 0.2) && s.form === 'A', `${cyc(s)}; ${chap(s)}`);
  }
  const ten = read(60, t => ({ lum: 0.4 + 0.08 * sin(t, 7) }), { rate: 10 });
  check('(a) the same at 10 samples a second', ten.cycles.length === 1 && near(ten.cycles[0].period, 7, 0.2), cyc(ten));
  const slow = read(100, t => ({ lum: 0.4 + 0.12 * sin(t, 30) }));
  check('(a) a 30 s swing, three times round: a cycle, not a chapter each way', slow.cycles.length === 1 && near(slow.cycles[0].period, 30, 1.5) && slow.form === 'A', `${cyc(slow)}; ${chap(slow)}`);
  const both = read(80, t => ({ lum: 0.4 + 0.08 * sin(t, 10), colour: 0.6 + 0.15 * sin(t + 2, 10) }));
  check('(a) light and colour swinging together: one cycle of two', both.cycles.length === 1 && both.cycles[0].measures.length === 2 && near(both.cycles[0].period, 10, 0.4), cyc(both));
  const late = read(180, t => ({ lum: 0.4 + (t >= 120 ? 0.1 * sin(t, 8) : 0) }));
  check('(a) a swing in the last minute of three is placed there', late.cycles.length === 1 && near(late.cycles[0].period, 8, 0.3) && late.cycles[0].from >= 85 && late.cycles[0].to > 175, cyc(late));
  const round = read(60, t => ({ hue: t * 24 }));
  check('(a) hue turning right round every 15 s: a cycle of hue at 15 s', round.cycles.length === 1 && round.cycles[0].measures[0].measure === 'hue' && near(round.cycles[0].period, 15, 0.7), cyc(round));

  const dark = read(60, t => ({ lum: 0.6 - 0.4 * (t / 60) }));
  const d0 = dark.drifts.find(d => d.measure === 'light' && d.from === 0 && d.to === 60);
  check('(a) a darkening from 0.6 to 0.2: a drift of light by those figures, no cycle', d0 && near(d0.start, 0.6, 0.03) && near(d0.end, 0.2, 0.03) && !dark.cycles.length, `${dri(dark)}; ${cyc(dark)}`);
  const turn = read(60, t => ({ hue: 330 + 2 * t }));
  const h0 = turn.drifts.find(d => d.measure === 'hue' && d.from === 0);
  check('(a) hue from 330° through red to 90°: one drift of about 120°, not one of 240° back', h0 && near(h0.degrees, 120, 12), h0 && `${h0.start} to ${h0.end}, ${h0.degrees}°`);
  const jump = read(60, t => ({ lum: t < 30 ? 0.6 : 0.3 }), { cuts: [30] });
  check('(a) a jump half-way at a cut: A B, changed with a cut at 30 s, and no drift', jump.form === 'A B' && near(jump.chapters[1].from, 30, 0.3) && jump.chapters[1].change.cut && !jump.drifts.length && /darker \(0\.60 to 0\.30\)/.test(jump.chapters[1].change.what[0].text), `${chap(jump)}; ${dri(jump)}`);
  const ramp = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const home = read(120, t => { const k = ramp(t, 36, 52) * (1 - ramp(t, 80, 80.01)); return { lum: 0.5 - 0.2 * k, colour: 0.3 + 0.5 * k }; });
  const [, B, A2] = home.chapters;
  check('(a) away over 16 s and home at once: A B A, half-way at 44 s and at 80 s', home.form === 'A B A' && near(B.from, 44, 3) && near(A2.from, 80, 0.5), chap(home));
  check('(a) the first change said to take about 8 s (its middle half), the second at once, no cut in either', near(B.change.seconds, 8, 2.5) && A2.change.seconds <= 1.5 && !B.change.cut && !A2.change.cut, `${B.change.seconds} s, ${A2.change.seconds} s`);
  // Every 2 s another picture, no stretch unlike the next.
  const shots = Array.from({ length: 45 }, () => ({ lum: 0.2 + 0.5 * rnd(), colour: 0.2 + 0.6 * rnd(), hue: 360 * rnd() }));
  const mont = read(90, t => shots[Math.floor(t / 2)], { cuts: shots.map((_, i) => 2 * i).slice(1) });
  check('(a) a montage, every shot different: one chapter, no cycle', mont.form === 'A' && !mont.cycles.length, `${chap(mont)}; ${cyc(mont)}`);

  // Over a cut film: levels that jump, at uneven cuts, with a 9 s light on top.
  const at = [13, 31, 42, 66, 79], levels = [0.55, 0.25, 0.65, 0.35, 0.6, 0.3];
  const cutLfo = read(100, t => ({ lum: levels[at.filter(c => t >= c).length] + 0.1 * sin(t, 9) }), { cuts: at });
  check('(a) a 9 s light over a film of uneven shots and big steps: found at 9 s', cutLfo.cycles.some(c => c.measures[0].measure === 'light' && near(c.period, 9, 0.4)), cyc(cutLfo));
  const wheel = read(100, t => ({ hue: [10, 200, 90, 300, 140, 50][at.filter(c => t >= c).length] + t * 22.5 }), { cuts: at });
  const w0 = wheel.drifts.find(d => d.measure === 'hue');
  check('(a) hue turning right round every 16 s over uneven shots of other hues: said, at 16 s', w0 && near((w0.to - w0.from) * 360 / w0.degrees, 16, 1) && /hue goes right round the wheel, once every 1[567] s/.test(wheel.lines.join()), w0 ? `${w0.degrees}° in ${w0.to - w0.from} s` : `none; ${cyc(wheel)}`);
  const even = [10, 20, 30, 40, 50];
  const beat = read(60, t => ({ lum: Math.floor(t / 10) % 2 ? 0.3 : 0.6 }), { cuts: even });
  check('(a) two pictures intercut every 10 s: the cutting\'s period, not a cycle of light', !beat.cycles.length, cyc(beat));
  const fade = read(100, t => ({ lum: [0.3, 0.6, 0.4, 0.7, 0.5][Math.floor(t / 20)] - 0.2 * (t / 100) }), { cuts: [20, 40, 60, 80] });
  check('(a) a film that darkens under even cuts: no cycle at the shot length', !fade.cycles.length, cyc(fade));

  // A film that plays twice: eighty seconds of one wandering take, then the same again two samples late, darker and in another hue.
  const wl = [], wm = []; { let a = 0, b = 0; for (let i = 0; i < 400; i++) { a = 0.8 * a + 0.03 * gauss(); b = 0.7 * b + 0.5 * gauss(); wl.push(a); wm.push(b); } }
  const wand = t => { const i = Math.round(t * 4); return { lum: 0.45 + wl[i], motion: 1.5 * 2 ** wm[i] }; };
  const twice = read(170, t => (t < 80 ? wand(t) : t < 90 ? {} : { ...wand(t - 90), hue: 20 }));
  check('(a) a take played again 90 s on in another hue: said, at 90 s', twice.replays.length === 1 && near(twice.replays[0].again - twice.replays[0].from, 90, 0.6) && twice.replays[0].to - twice.replays[0].from > 60 && /- plays again: /.test(twice.lines.join('\n')), JSON.stringify(twice.replays));
  const once = read(170, t => { const i = Math.round(t * 2.3); return { lum: 0.45 + wl[i], motion: 1.5 * 2 ** wm[399 - i] }; });
  const evenOne = read(120, () => ({}));
  check('(a) an even picture: whether it plays again is not known, and that is said', evenOne.replayable === 0 && /- plays again: not known/.test(evenOne.lines.join('\n')) && twice.replayable > 0.8, `${evenOne.replayable}, ${twice.replayable}`);
  const swing = read(120, t => ({ lum: 0.4 + 0.1 * sin(t, 11), motion: 1.5 * 2 ** sin(t, 11) }));
  check('(a) a take that never repeats, and an even swing: nothing plays again', !once.replays.length && !swing.replays.length, `${once.replays.length}, ${swing.replays.length}`);
  // The same 1.5 s fade with a cut wrongly marked inside it, and a true cut.
  const fadeIn = read(60, t => ({ lum: 0.6 - 0.4 * ramp(t, 29.25, 30.75) }), { cuts: [30] });
  check('(a) a fade of 1.5 s with a cut found in it is not called a cut', fadeIn.form === 'A B' && !fadeIn.chapters[1].change.cut, `${chap(fadeIn)}, ${fadeIn.chapters[1].change.seconds} s`);
  const third = read(90, t => (t < 30 ? { hue: 30 } : t < 60 ? { lum: 0.75, colour: 0.1, hue: 30 } : { hue: 90 }));
  check('(a) an orange look, a pale one, then a yellow-green one as bright as the first: three letters, not a return', third.form === 'A B C', chap(third));
  const pale = read(60, t => ({ colour: 0.5 * ramp(t, 20, 60) }));
  check('(a) a drift\'s figures stay between 0 and 1', pale.drifts.some(d => d.measure === 'colour') && pale.drifts.every(d => d.start >= 0 && d.end <= 1), dri(pale));

  const quick = read(60, t => ({ lum: 0.4 + 0.1 * (Math.floor(t * 4) % 2) }), {}), S = quick.scales.light, L = slow.scales.light;
  check('(a) a flicker is fast change, a 30 s swing slow', S.fast > 0.9 && L.slow > 0.8, `flicker fast ${S.fast}; swing slow ${L.slow}`);
  const short = read(18, () => ({}));
  check('(a) 18 s: no speeds, drifts or chapters, and it says so', short.scales === null && short.drifts === null && short.chapters === null && /too short/.test(short.lines.at(-1)) && slowSection(short, make(18, 4, () => ({})), 4)?.id === 'slow', short.lines.at(-1));
  // A watch that starts at 100 s reports times in the clip's own seconds.
  const rows = make(60, 4, t => ({ lum: t < 30 ? 0.6 : 0.3 })).map(r => ({ ...r, t: r.t + 100 }));
  const off = slowRead({ rows, rate: 4, from: 100 });
  check('(a) watched from 1:40, times are the clip\'s own', near(off.chapters[1].from, 130, 0.5) && off.chapters[1].to === 160, chap(off));
}

// ─── (b) wanders are not cycles ─────────────────────────────────────────────
{
  const rate = 4, o = { ...slowWeights().cycle, minSteps: 0 }, hits = [];
  for (let i = 0; i < 300; i++) {
    const n = [24, 40, 60][i % 3] * rate, tau = [2, 5, 20, 1e9][i % 4], a = Math.exp(-1 / (rate * tau));
    let v = 0; const x = Float64Array.from({ length: n + 40 }, () => (v = a * v + gauss()));
    const y = i % 2 ? x : x.map((_, k) => { let s = 0; for (let j = Math.max(0, k - 4); j <= Math.min(n + 39, k + 4); j++) s += x[j]; return s; });
    const c = findCycle([y.subarray(20, 20 + n)], 1 / rate, o);
    if (c) hits.push(`${(n / rate)} s, ${c.cycles.toFixed(1)} times, ${c.regularity.toFixed(2)}`);
  }
  check('(b) of 300 wanders at most one reads as a cycle', hits.length <= 1, `${hits.length}${hits.length ? `: ${hits.join('; ')}` : ''}`);
}

// ─── (c) end to end ─────────────────────────────────────────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchslow-'));
{
  const W = 320, H = 180, FPS = 8, SEC = 72, file = path.join(dir, 'aba.webm');
  const warm = blobTake(3, [[230, 90, 20], [220, 60, 30], [240, 130, 30]], 0.5), cool = blobTake(8, [[20, 110, 210], [30, 90, 230], [40, 150, 220]], 0.5);
  const p = spawn(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '3M', '-an', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = new Promise((res, rej) => p.on('close', c => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
  const mixAt = t => Math.max(0, Math.min(1, (t - 22) / 4)) * (1 - Math.max(0, Math.min(1, (t - 46) / 4)));
  for (let f = 0; f < FPS * SEC; f++) {
    const t = f / FPS, k = mixAt(t), g = 0.75 + 0.25 * sin(t, 6), g1 = (1 - k) * g, g2 = k * g;
    // The dye drifts within one frame's width: 72 s of straight drift would carry it all out of the picture.
    const q = 24 * Math.sin(t / 9), a = k < 1 ? warm(q) : null, b = k > 0 ? cool(q) : null, img = Buffer.alloc(W * H * 3);
    for (let i = 0; i < img.length; i++) img[i] = (a ? a[i] * g1 : 0) + (b ? b[i] * g2 : 0);
    if (!p.stdin.write(img)) await new Promise(r => p.stdin.once('drain', r));
  }
  p.stdin.end(); await done;
  const out = path.join(dir, 'out');
  const r = await watchVideo(file, { out, rate: 4, frames: 12, quiet: true, liquid: false });
  const s = r.slow;
  check('(c) warm, cool, warm again with no cut: A B A, the changes half-way at 24 s and 48 s', s.form === 'A B A' && near(s.chapters[1].from, 24, 1.5) && near(s.chapters[2].from, 48, 1.5), chap(s));
  check('(c) neither change is called a cut, and the hue is what changed', s.chapters.slice(1).every(c => !c.change.cut && c.change.what.some(x => x.measure === 'hue')), s.chapters.slice(1).map(c => c.change.what.map(x => x.text).join(', ')).join(' | '));
  check('(c) the light on a 6 s cycle', s.cycles.some(c => c.measures.some(m => m.measure === 'light') && near(c.period, 6, 0.2)), cyc(s));
  check('(c) the pace read has no sections for it (what was missing)', r.pace.sections.length <= 1, `${r.pace.sections.length}`);
  const txt = f => fs.readFileSync(path.join(out, f), 'utf8');
  check('(c) summary.md has the four lines', /- speeds of change: /.test(txt('summary.md')) && /- slow cycles .*every 6\.\d s/.test(txt('summary.md')) && /- drifts: /.test(txt('summary.md')) && /- chapters by look and sound: 3, A B A/.test(txt('summary.md')), txt('summary.md').split('\n').filter(l => /^- (speeds|slow|drifts|chapters)/.test(l)).join(' | '));
  const dj = JSON.parse(txt('design.json')).slow;
  check('(c) design.json carries it without its lines', dj?.form === 'A B A' && dj.cycles.length > 0 && !('lines' in dj), dj && Object.keys(dj).join(', '));
  check('(c) the story brief has the chapters and the cycle', /- chapters by look and sound: A B A/.test(txt('story.md')) && /- slow cycles/.test(txt('story.md')) && JSON.parse(txt('story.json')).chapters.length === 3);
  const page = txt('report.html');
  check('(c) report.html has the section, its curves and where it comes from', /<section id="slow"/.test(page) && /Slow changes and chapters/.test(page) && /aria-label="light, colour, motion and sound over the clip/.test(page));
  if (process.env.KEEP_SLOW) fs.cpSync(out, process.env.KEEP_SLOW, { recursive: true });
}

// ─── (d) lit area (PLAN R-282) ──────────────────────────────────────────────
{
  const litRows = (sec, rate, darkAt) => Array.from({ length: Math.round(sec * rate) }, (_, k) => {
    const t = k / rate, r = { t, lum: 0.30, colour: 0.50, hue12: hues(30), motion: 1.0, loud: -30 };
    if (darkAt) r.dark = darkAt(t, k);
    return r;
  });
  const shrink = slowRead({ rows: litRows(50, 2, (_, k) => 0.36 + (0.93 - 0.36) * (k / 99)), rate: 2 });
  const ld = shrink.drifts.find(d => d.measure === 'lit' && d.from === 0 && d.to === 50);
  check('(d) lit area shrinking 0.64 -> 0.07 at constant lum: lit drift reported and worded',
    Boolean(ld && near(ld.start, 0.64, 0.03) && near(ld.end, 0.07, 0.03) && /lit area shrinks/i.test(shrink.lines.join('\n'))),
    `${dri(shrink)}; ${chap(shrink)}; ${shrink.lines.join(' | ')}`);
  const flatDark = slowRead({ rows: litRows(50, 2, () => 0.50), rate: 2 });
  check('(d) constant dark (0.50): no lit drift, no cycle, one chapter, no step',
    !flatDark.drifts.length && !flatDark.cycles.length && flatDark.form === 'A' && /nothing changes by a noticeable step/.test(flatDark.lines[0]),
    `${dri(flatDark)}; ${cyc(flatDark)}; ${chap(flatDark)}; ${flatDark.lines[0]}`);
  const noDark = slowRead({ rows: litRows(50, 2, null), rate: 2 });
  check('(d) omitted dark: no lit scale, no drift, no cycle, one chapter, no step',
    !('lit' in noDark.scales) && !noDark.drifts.length && !noDark.cycles.length && noDark.form === 'A' && /nothing changes by a noticeable step/.test(noDark.lines[0]),
    `scales=${Object.keys(noDark.scales).join(',')}; ${dri(noDark)}; ${chap(noDark)}; ${noDark.lines[0]}`);

  const W = 320, H = 180, FPS = 4, SEC = 50, file = path.join(dir, 'shrink-disc.webm');
  const p = spawn(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '3M', '-an', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = new Promise((res, rej) => p.on('close', c => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
  for (let f = 0; f < FPS * SEC; f++) {
    const t = f / FPS, area = 0.43 + (0.13 - 0.43) * (t / SEC);
    const rad = Math.sqrt((area * W * H) / Math.PI), cx = W / 2 + (W / 2 - rad) * Math.sin(t * 0.7), cy = H / 2;
    const grey = Math.min(255, Math.round((0.12 / area) * 255)), img = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < rad + 0.5) {
        const w = d <= rad - 0.5 ? 1 : rad + 0.5 - d, v = Math.round(grey * w), i = (y * W + x) * 3;
        img[i] = v; img[i + 1] = v; img[i + 2] = v;
      }
    }
    if (!p.stdin.write(img)) await new Promise(r => p.stdin.once('drain', r));
  }
  p.stdin.end(); await done;
  const out = path.join(dir, 'out-lit');
  const r = await watchVideo(file, { out, rate: 2, frames: 6, quiet: true, liquid: false, faces: false, text: false, cadence: false, report: false });
  const ed = r.slow.drifts.find(d => d.measure === 'lit');
  check('(d) ffmpeg shrinking disc at flat mean lum: lit drift downward detected',
    Boolean(ed && ed.end < ed.start && near(ed.start, 0.43, 0.05) && near(ed.end, 0.13, 0.05) && !r.slow.drifts.some(d => d.measure === 'light')),
    `drifts=${dri(r.slow)}; titles=${r.rows.filter(x => x.title).length}; lum=${Math.min(...r.rows.map(x => x.lum)).toFixed(3)}..${Math.max(...r.rows.map(x => x.lum)).toFixed(3)}`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
