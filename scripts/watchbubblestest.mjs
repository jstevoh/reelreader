/**
 * Known answers for the bubbles and drops (scripts/watchbubbles.mjs, PLAN R-410).
 *
 *   (a) on pictures made here: discs of known size are all found, once each,
 *       at their width and cover; an oval too, a drop riding off centre in a
 *       drop is two; a bar, a square-cornered cross, grain and a flat picture
 *       are none; a body cut by the frame is left out.
 *   (b) rims put in at known widths and strengths come back, on a plain ground
 *       and beside neighbours; a plain drop has none; a bright rim is bright;
 *       a white disc, its place and whose the picture's white is.
 *   (c) the eye: black rings with white middles on a coloured ground hold far
 *       more than their size; the same discs a shade off the ground, in a
 *       picture with colour of its own, do not.
 *   (d) followed: a drift and an own speed that were put in, a pop, an arrival
 *       and a join at their times and nothing else; bodies that only leave the
 *       frame, a plate that is kicked twice a second and a cut make no event,
 *       and the kicks are counted.
 *   (e) end to end on made files: a round dish in a black frame gives sizes in
 *       shares of the dish, bars are left out, a still file has no movement;
 *       the command's words, JSON, picture, comparison and errors.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findFfmpeg } from './watch.mjs';
import { bubblesCompare, bubblesFrame, bubblesLines, bubblesOf, bubblesRead, bubblesWeights, command, follow, kicksOf, overlap, planes, shiftOf } from './watchbubbles.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
const f = (v, d = 3) => (v == null ? 'none' : v.toFixed(d));
let seed = 20261225;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const med = v => [...v].sort((a, b) => a - b)[v.length >> 1];
const o = bubblesWeights();

const RED = [150, 20, 50], YELLOW = [225, 180, 40], BLACK = [8, 6, 8], WHITE = [250, 250, 250], PURPLE = [120, 70, 170], CREAM = [235, 225, 200];
/** A picture: a ground (a colour, or a function of the place) and discs over it, each { x, y, r, c, long, turn, rim: { w, c }, mid: { r, c, dx, dy } }, their edges a pixel soft. */
function draw(W, H, ground, discs) {
  const b = Buffer.alloc(3 * W * H), g = typeof ground === 'function' ? ground : () => ground;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 3) { const c = g(x, y); b[i] = c[0]; b[i + 1] = c[1]; b[i + 2] = c[2]; }
  const put = (x, y, c, a) => { const i = 3 * (y * W + x); for (let j = 0; j < 3; j++) b[i + j] = Math.round(b[i + j] * (1 - a) + c[j] * a); };
  const disc = (cx, cy, r, c, long = 1, turn = 0) => {
    const A = r * Math.sqrt(long), B = r / Math.sqrt(long), R = Math.ceil(A) + 2, C = Math.cos(turn), S = Math.sin(turn);
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, cx + R); x++) {
      const dx = x - cx, dy = y - cy, d = Math.hypot((dx * C + dy * S) / A, (dy * C - dx * S) / B), a = Math.min(1, Math.max(0, (1 - d) * r + 0.5)); if (a > 0) put(x, y, c, a);
    }
  };
  for (const d of discs) {
    disc(d.x, d.y, d.r, d.rim ? d.rim.c : d.c, d.long, d.turn);
    if (d.rim) disc(d.x, d.y, d.r * (1 - d.rim.w), d.c, d.long, d.turn);
    if (d.mid) disc(d.x + (d.mid.dx ?? 0) * d.r, d.y + (d.mid.dy ?? 0) * d.r, d.r * d.mid.r, d.mid.c);
  }
  return b;
}
const closest = (r, x, y, W, H) => r.bodies.reduce((m, b) => { const d = Math.hypot(b.x - x, b.y - y); return d < m.d ? { d, b } : m; }, { d: 6, b: null }).b;

// ─── (a) finding ───
{
  const W = 960, H = 600, R = [6, 8, 11, 14, 18, 22, 27, 33, 40, 50, 60, 75], discs = R.map((r, i) => ({ x: 100 + (i % 4) * 240, y: 110 + Math.floor(i / 4) * 190, r, c: YELLOW }));
  const r = bubblesFrame(draw(W, H, PURPLE, discs), W, H), off = discs.map(d => { const b = closest(r, d.x, d.y); return b ? b.width * W / (2 * d.r) - 1 : 9; }), area = discs.reduce((s, d) => s + Math.PI * d.r ** 2, 0) / (W * H);
  check('(a) twelve discs 12 to 150 px across: twelve bodies, each within 5% of its width', r.bodies.length === 12 && off.every(v => Math.abs(v) < 0.05), `${r.bodies.length}; worst ${f(100 * Math.max(...off.map(Math.abs)), 1)}%`);
  check('(a) and their cover within a twentieth of what was drawn', near(r.cover / area, 1, 0.05), `${f(100 * r.cover, 2)}% against ${f(100 * area, 2)}%`);
  const oval = bubblesFrame(draw(W, H, RED, [{ x: 300, y: 300, r: 40, c: CREAM, long: 1.8, turn: 0.6 }]), W, H);
  check('(a) an oval 1.8 times as long as it is wide is one body, its length and area kept', oval.bodies.length === 1 && near(oval.bodies[0].a / oval.bodies[0].b, 1.8, 0.1) && near(oval.bodies[0].width * W, 80, 2), `${oval.bodies.length}, ${f(oval.bodies[0]?.a / oval.bodies[0]?.b, 2)}`);
  const ride = bubblesFrame(draw(W, H, PURPLE, [{ x: 400, y: 300, r: 90, c: YELLOW }, { x: 440, y: 290, r: 35, c: [160, 225, 255] }]), W, H);
  check('(a) a drop riding off centre in a drop: two bodies', ride.bodies.length === 2, `${ride.bodies.length}`);
  const ring = bubblesFrame(draw(W, H, RED, [{ x: 400, y: 300, r: 30, c: RED, rim: { w: 0.4, c: BLACK }, mid: { r: 0.4, c: WHITE } }]), W, H);
  check('(a) a black ring with a white middle: one body, at the ring\'s outside', ring.bodies.length === 1 && near(ring.bodies[0].width * W, 60, 2), `${ring.bodies.length}, ${f(ring.bodies[0]?.width * W, 1)} px`);
  const none = [
    ['a bar', draw(W, H, (x, y) => (y > 280 && y < 310 && x > 200 && x < 700 ? YELLOW : PURPLE), [])],
    ['a cross', draw(W, H, (x, y) => ((Math.abs(x - 400) < 12 && Math.abs(y - 300) < 80) || (Math.abs(y - 300) < 12 && Math.abs(x - 400) < 80) ? YELLOW : PURPLE), [])],
    ['grain', draw(W, H, () => { const n = 24 * (rnd() - 0.5); return RED.map(v => Math.max(0, v + n)); }, [])],
    ['a flat picture', draw(W, H, RED, [])],
    ['a disc cut by the frame', draw(W, H, RED, [{ x: 10, y: 300, r: 50, c: CREAM }])],
  ].map(([n, px]) => [n, bubblesFrame(px, W, H).bodies.length]);
  check('(a) a bar, a cross, grain, a flat picture and a disc cut by the frame: none', none.every(([, n]) => n === 0), none.map(([n, k]) => `${n} ${k}`).join(', '));
  check('(a) two circles of one size: all shared on one place, a quarter one radius apart, none further', overlap({ x: 0, y: 0, a: 10, b: 10 }, { x: 0, y: 0, a: 10, b: 10 }) === 1 && near(overlap({ x: 0, y: 0, a: 10, b: 10 }, { x: 10, y: 0, a: 10, b: 10 }), 0.243, 0.002) && overlap({ x: 0, y: 0, a: 10, b: 10 }, { x: 21, y: 0, a: 10, b: 10 }) === 0);
  // Bodies cut by the frame (PLAN R-415): counted toward cover and `cut`, kept out of whole-body measures, and sized for `largest` only when enough arc shows.
  const trueCover = discs => { let c = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (discs.some(d => Math.hypot(x - d.x, y - d.y) <= d.r)) c++; return c / (W * H); };
  const whole = [
    { x: 220, y: 150, r: 40, c: YELLOW }, { x: 380, y: 140, r: 30, c: YELLOW }, { x: 540, y: 160, r: 45, c: YELLOW }, { x: 720, y: 150, r: 35, c: YELLOW },
    { x: 260, y: 310, r: 50, c: YELLOW }, { x: 430, y: 300, r: 38, c: YELLOW }, { x: 600, y: 310, r: 42, c: YELLOW }, { x: 780, y: 300, r: 32, c: YELLOW },
    { x: 230, y: 460, r: 36, c: YELLOW }, { x: 400, y: 470, r: 44, c: YELLOW }, { x: 570, y: 460, r: 30, c: YELLOW }, { x: 740, y: 450, r: 48, c: YELLOW },
  ];
  const cutThird = [
    { x: -10, y: 120, r: 55, c: YELLOW }, { x: 940, y: 200, r: 70, c: YELLOW }, { x: 300, y: -15, r: 65, c: YELLOW },
    { x: 640, y: 610, r: 80, c: YELLOW }, { x: 935, y: 575, r: 75, c: YELLOW }, { x: -40, y: 360, r: 120, c: YELLOW },
  ];
  const dishThird = [...whole, ...cutThird], tcThird = trueCover(dishThird), rThird = bubblesFrame(draw(W, H, PURPLE, dishThird), W, H), sThird = bubblesOf([rThird], []);
  check('(a) a dish with a third cut by the frame and its largest showing a third: cover within 2 points, largest within 5%, whole measures unchanged', rThird.bodies.length === 12 && rThird.cutBodies?.length === 6 && near(rThird.cover, tcThird, 0.02) && near(sThird.largest, 240 / W, 0.05 * 240 / W) && sThird.measured === 12 && sThird.rimmed === 0, `whole ${rThird.bodies.length}, cut ${rThird.cutBodies?.length ?? 'none'}, cover ${f(100 * rThird.cover, 2)}% against ${f(100 * tcThird, 2)}% (${f(100 * (rThird.cover - tcThird), 2)} pts), largest ${f(100 * sThird.largest, 2)}% against 25.00%`);
  const dishTwoThirds = [...whole, ...cutThird.slice(0, 5), { x: 40, y: 360, r: 120, c: YELLOW }], tcTwo = trueCover(dishTwoThirds), rTwo = bubblesFrame(draw(W, H, PURPLE, dishTwoThirds), W, H), sTwo = bubblesOf([rTwo], []);
  check('(a) the same dish with a third of the largest cut off: cover within 2 points, largest within 5%', rTwo.cutBodies?.length === 6 && near(rTwo.cover, tcTwo, 0.02) && near(sTwo.largest, 240 / W, 0.05 * 240 / W), `cover ${f(100 * rTwo.cover, 2)}% against ${f(100 * tcTwo, 2)}%, largest ${f(100 * sTwo.largest, 2)}%`);
  const sliver = bubblesFrame(draw(W, H, PURPLE, [{ x: -70, y: 300, r: 100, c: YELLOW }, { x: 400, y: 300, r: 30, c: YELLOW }]), W, H), sSliver = bubblesOf([sliver], []);
  check('(a) a cut sliver showing 15% of its width counts in cover and cut, not in largest', sliver.bodies.length === 1 && sliver.cutBodies?.length === 1 && sliver.cutBodies[0].fit === false && sliver.cutBodies[0].width === null && near(sSliver.largest, 60 / W, 0.05 * 60 / W), `cut ${sliver.cutBodies?.length ?? 'none'}, fit ${sliver.cutBodies?.[0]?.fit}, largest ${f(100 * sSliver.largest, 2)}%`);
  const cutRing = bubblesFrame(draw(W, H, RED, [{ x: 10, y: 300, r: 50, c: RED, rim: { w: 0.4, c: BLACK }, mid: { r: 0.4, c: WHITE } }]), W, H), tcRing = trueCover([{ x: 10, y: 300, r: 50 }]), sRing = bubblesOf([cutRing], []);
  check('(a) a cut ring with a white middle: counted once in cover and cut, fitted to its outer arc, kept out of rims and whites', cutRing.bodies.length === 0 && cutRing.cutBodies?.length === 1 && cutRing.cutBodies[0].ring === true && near(cutRing.cover, tcRing, 0.002) && near(sRing.largest, 100 / W, 0.05 * 100 / W) && sRing.measured === 0, `cut ${cutRing.cutBodies?.length ?? 'none'}, cover ${f(100 * cutRing.cover, 2)}% against ${f(100 * tcRing, 2)}%, largest ${f(100 * sRing.largest, 2)}%`);
  const edgeNone = [
    ['a rectangle on the edge', draw(W, H, (x, y) => (x < 80 && y > 200 && y < 360 ? YELLOW : PURPLE), [])],
    ['stripes on the edge', draw(W, H, (x, y) => [90 + 40 * Math.sin(x / 40), 30, 60], [])],
    ['swirls on the edge', draw(W, H, (x, y) => { const t = Math.sin(x / 60 + 2 * Math.sin(y / 80)); return [150 + 50 * t, 20 + 40 * Math.max(0, -t), 60 + 60 * Math.sin(y / 70 + x / 200)].map(v => Math.max(0, Math.round(v))); }, [])],
  ].map(([n, px]) => { const res = bubblesFrame(px, W, H); return [n, res.cutBodies?.length ?? 0, res.cover]; });
  check('(a) a rectangle, stripes and swirls touching the frame: no cut bodies and no cover', edgeNone.every(([, n, cov]) => n === 0 && cov === 0), edgeNone.map(([n, k]) => `${n} ${k}`).join(', '));
  const cutOnlyLines = bubblesLines({ across: 'frame', least: 0.006, ...sRing });
  check('(a) a frame with only cut bodies does not say no bubbles', cutOnlyLines.some(l => /1 cut by the frame/.test(l)) && !cutOnlyLines.some(l => /no bubbles/.test(l)), cutOnlyLines.join(' | '));
}

// ─── (b) rims and middles ───
{
  const W = 960, H = 600, G = [150, 150, 150], grey = v => [v, v, v];
  const cases = []; for (const w of [0.12, 0.25, 0.45]) for (const k of [0.1, 0.4]) cases.push({ w, k });
  const discs = cases.map((c, i) => ({ x: 150 + (i % 3) * 320, y: 150 + Math.floor(i / 3) * 300, r: 60, c: G, rim: { w: c.w, c: grey(Math.round(150 * c.k)) } }));
  const r = bubblesFrame(draw(W, H, G, discs), W, H), got = discs.map((d, i) => ({ ...cases[i], b: closest(r, d.x, d.y) }));
  check('(b) six rims, 12, 25 and 45% of the radius at a tenth and two fifths of the light: each within 4% of the radius and 0.05 of the light', got.every(g => g.b?.rim?.kind === 'dark' && near(g.b.rim.width, g.w, 0.04) && near(g.b.rim.light, g.k, 0.05)), got.map(g => `${f(g.b?.rim?.width, 2)} at ${f(g.b?.rim?.light, 2)}`).join(', '));
  check('(b) their middles are the ground\'s own light', got.every(g => near(g.b?.centre, 1, 0.05)));
  const small = bubblesFrame(draw(W, H, G, [{ x: 300, y: 300, r: 10, c: G, rim: { w: 0.35, c: grey(15) } }, { x: 500, y: 300, r: 6, c: G, rim: { w: 0.35, c: grey(15) } }]), W, H), s10 = closest(small, 300, 300), s6 = closest(small, 500, 300);
  check('(b) at 20 px across a rim is read (within 10% of the radius); at 12 px it is not read and says so', near(s10?.rim?.width, 0.35, 0.1) && s6 && s6.rim === null && s6.measured === false, `${f(s10?.rim?.width, 2)} at ${f(s10?.rim?.light, 2)}; ${s6?.measured}`);
  const plain = bubblesFrame(draw(W, H, PURPLE, [{ x: 300, y: 300, r: 50, c: YELLOW }, { x: 405, y: 300, r: 50, c: YELLOW }, { x: 700, y: 300, r: 50, c: [40, 10, 60] }]), W, H);
  check('(b) plain drops, light and dark, two of them nearly touching: no rim', plain.bodies.length === 3 && plain.bodies.every(b => b.rim === null), plain.bodies.map(b => b.rim?.kind ?? 'none').join());
  const glow = bubblesFrame(draw(W, H, grey(20), [{ x: 300, y: 300, r: 50, c: grey(20), rim: { w: 0.2, c: grey(200) } }]), W, H).bodies[0];
  check('(b) a bright ring on black is a bright rim', glow?.rim?.kind === 'bright' && near(glow.rim.width, 0.2, 0.05), `${glow?.rim?.kind} ${f(glow?.rim?.width, 2)}`);
  const w = bubblesFrame(draw(W, H, RED, [{ x: 300, y: 300, r: 40, c: RED, rim: { w: 0.4, c: BLACK }, mid: { r: 0.4, c: WHITE } }, { x: 600, y: 300, r: 40, c: RED, rim: { w: 0.15, c: BLACK }, mid: { r: 0.12, c: WHITE, dx: 0.5 } }]), W, H), a = closest(w, 300, 300), b = closest(w, 600, 300);
  check('(b) a white disc over two fifths of the radius: 16% of the body, dead centre; a glint half way out: 1.4%, at 0.5', near(a?.white, 0.16, 0.02) && a.whiteOff < 0.05 && near(b?.white, 0.0144, 0.006) && near(b.whiteOff, 0.5, 0.05), `${f(a?.white)} at ${f(a?.whiteOff, 2)}; ${f(b?.white)} at ${f(b?.whiteOff, 2)}`);
  check('(b) all of that picture\'s white is theirs; with as much again outside them, half', near(w.blownIn, 1, 0.001) && near(bubblesFrame(draw(W, H, (x, y) => (x > 800 && x < 832 && y > 100 && y < 170 ? WHITE : RED), [{ x: 300, y: 300, r: 60, c: RED, rim: { w: 0.4, c: BLACK }, mid: { r: 0.447, c: WHITE } }]), W, H).blownIn, 0.5, 0.05));
}

// ─── (c) the eye ───
{
  const W = 960, H = 600, places = Array.from({ length: 24 }, (_, i) => ({ x: 80 + (i % 8) * 114 + 20 * rnd(), y: 120 + Math.floor(i / 8) * 180 + 20 * rnd(), r: 12 }));
  const swirl = (x, y) => { const t = Math.sin(x / 60 + 2 * Math.sin(y / 80)); return [150 + 50 * t, 20 + 40 * Math.max(0, -t), 60 + 60 * Math.sin(y / 70 + x / 200)].map(v => Math.max(0, Math.round(v))); };
  const loud = bubblesFrame(draw(W, H, swirl, places.map(p => ({ ...p, c: RED, rim: { w: 0.5, c: BLACK }, mid: { r: 0.45, c: WHITE } }))), W, H), soft = bubblesFrame(draw(W, H, swirl, places.map(p => ({ ...p, c: [185, 50, 85] }))), W, H);
  check('(c) black rings with white middles hold over five times their size, and more of it in light and dark than the rest of the picture does', loud.bodies.length === 24 && loud.pull > 5 && loud.light > loud.restLight + 0.1, `${loud.bodies.length} bodies, ${f(loud.pull, 1)} times, light ${f(loud.light, 2)}`);
  check('(c) the same bodies a shade off the liquid hold under two thirds of that', soft.pull < loud.pull * 2 / 3 && soft.bodies.length > 12, `${soft.bodies.length} bodies, ${f(soft.pull, 1)} times`);
  const none = bubblesFrame(draw(W, H, swirl, []), W, H);
  check('(c) no bodies: no pull', none.bodies.length === 0 && none.pull === null && none.share === 0, `${none.bodies.length}`);
}

// ─── (d) followed ───
const W = 480, H = 300, FPS = 30;
const run = (n, at, more = {}) => { const F = follow({ fps: FPS, w: W, h: H, ...more }, o); for (let k = 0; k < n; k++) F.step(planes(at(k), W, H)); return F.end(); };
const kinds = r => r.events.map(e => `${e.kind} ${e.t.toFixed(2)}`).join(', ') || 'none';
const SPOTS = Array.from({ length: 15 }, (_, i) => ({ x: 60 + (i % 5) * 85, y: 55 + Math.floor(i / 5) * 92, r: 7 + (i * 5) % 9 }));
{
  const drift = run(60, k => draw(W, H, RED, SPOTS.map((s, i) => ({ ...s, x: s.x + 0.4 * k, c: CREAM, y: s.y + (i === 7 ? 0.3 * k : 0) }))));
  check('(d) fifteen discs carried at 2.5% of the width a second: all followed, at that speed, none of it their own, no event', drift.tracks.length === 15 && near(med(drift.tracks.map(t => t.speed)), 0.025, 0.002) && med(drift.tracks.map(t => t.own)) < 0.003 && !drift.events.length, `${drift.tracks.length}, ${f(100 * med(drift.tracks.map(t => t.speed)), 2)}%, own ${f(100 * med(drift.tracks.map(t => t.own)), 2)}%, ${kinds(drift)}`);
  const own = Math.max(...drift.tracks.map(t => t.own));
  check('(d) the one that also goes down at 1.9% a second is told from the drift', near(own, 0.01875, 0.004), `${f(100 * own, 2)}%`);
  const pop = run(90, k => draw(W, H, RED, SPOTS.map((s, i) => ({ ...s, c: CREAM, i })).filter(s => !(s.i === 6 && k >= 30))));
  check('(d) one disc gone at 1.00 s: one pop, then, there, of its size, over in a frame or two', pop.events.length === 1 && pop.events[0].kind === 'pop' && near(pop.events[0].t, 1, 0.05) && near(pop.events[0].x * W, SPOTS[6].x, 2) && near(pop.events[0].width * W, 2 * SPOTS[6].r, 1.5) && pop.events[0].sec <= 0.1, `${kinds(pop)}, ${f(pop.events[0]?.sec, 2)} s`);
  const glide = run(90, k => { const g = Math.min(1, Math.max(0, (k - 30) / 15)); return draw(W, H, RED, SPOTS.map((s, i) => ({ ...s, c: i === 6 ? CREAM.map((v, j) => v * (1 - g) + RED[j] * g) : CREAM }))); });
  check('(d) one that fades over half a second: one pop, said to take between 0.1 and 0.5 s', glide.events.length === 1 && glide.events[0].kind === 'pop' && glide.events[0].sec >= 0.1 && glide.events[0].sec <= 0.5, `${kinds(glide)}, ${f(glide.events[0]?.sec, 2)} s`);
  const come = run(90, k => draw(W, H, RED, SPOTS.map((s, i) => ({ ...s, c: CREAM, i })).filter(s => !(s.i === 8 && k < 45))));
  check('(d) one that comes at 1.50 s: one arrival, then', come.events.length === 1 && come.events[0].kind === 'appear' && near(come.events[0].t, 1.5, 0.05), kinds(come));
  // Two of 14 px meet, are a neck for a third of a second, and come round as one of both their areas.
  const still = SPOTS.filter((_, i) => ![6, 7, 8].includes(i));
  const join = run(100, k => { const gap = Math.max(28, 80 - 1.3 * k), a = { x: 230 - gap / 2, y: 147, r: 14, c: CREAM }, b = { x: 230 + gap / 2, y: 147, r: 14, c: CREAM }; return draw(W, H, RED, [...still.map(s => ({ ...s, c: CREAM })), ...(k < 40 ? [a, b] : k < 50 ? [a, b, { x: 230, y: 147, r: 12, c: CREAM }] : [{ x: 230, y: 147, r: 14 * Math.SQRT2, c: CREAM }])]); });
  check('(d) two that meet and come round as one: one join, no pop and no arrival', join.events.length === 1 && join.events[0].kind === 'merge' && near(join.events[0].t, 1.33, 0.15), `${kinds(join)}, round in ${f(join.events[0]?.sec, 2)} s`);
  const eat = run(100, k => { const x = 230 - 1.2 * Math.min(k, 40); return draw(W, H, RED, [...still.map(s => ({ ...s, c: CREAM })), k < 45 ? { x: 150, y: 147, r: 22, c: CREAM } : { x: 150 + 39 * 225 / 709, y: 147, r: Math.hypot(22, 15), c: CREAM }, ...(k < 45 ? [{ x: x + 7, y: 147, r: 15, c: CREAM }] : [])]); });
  check('(d) one taken in by a bigger one that grows by it: one join', eat.events.length === 1 && eat.events[0].kind === 'merge', kinds(eat));
  const leave = run(90, k => draw(W, H, RED, SPOTS.map(s => ({ ...s, x: s.x + 2 * k, c: CREAM }))));
  check('(d) discs that drift out of the frame: no pop', !leave.events.length, kinds(leave));
  // A drop that goes as its place goes dark slid under the dish's edge; the same drop gone from a lit place popped (above).
  const sink = run(90, k => draw(W, H, (x, y) => (k >= 30 && Math.hypot(x - SPOTS[6].x, y - SPOTS[6].y) < 60 ? BLACK : RED), SPOTS.map((s, i) => ({ ...s, c: CREAM, i })).filter(s => !(s.i === 6 && k >= 30))));
  check('(d) one whose place goes dark with it: no pop', !sink.events.some(e => e.kind === 'pop'), kinds(sink));
  const bit = run(90, k => draw(W, H, RED, SPOTS.map((s, i) => ({ ...s, c: CREAM, i, long: i === 6 ? 2 : 1 })).filter(s => !(s.i === 6 && k >= 30))));
  check('(d) a bit twice as long as it is wide that goes: followed, and no pop', !bit.events.length && bit.tracks.length >= SPOTS.length, `${kinds(bit)}, ${bit.tracks.length} followed`);
  // Kicked outward from the middle every half second, up to 9 px in a frame, and back.
  const push = k => { const p = (k % 15) / 15; return 0.16 * Math.sin(Math.PI * Math.min(1, p / 0.6)) ** 2 * (k >= 15 ? 1 : 0); };
  const ringed = s => ({ ...s, c: RED, rim: { w: 0.45, c: BLACK }, mid: { r: 0.4, c: WHITE } });
  const kick = run(120, k => draw(W, H, RED, SPOTS.map(s => ringed({ ...s, x: 230 + (s.x - 230) * (1 + push(k)), y: 147 + (s.y - 147) * (1 + push(k)) }))));
  check('(d) a plate kicked twice a second: no pop, no arrival, no join, and the kicks are counted', !kick.events.length && kick.kicks.count === 7, `${kinds(kick)}, ${kick.tracks.length} followed, ${kick.kicks.count} kicks in 3.5 s, peak ${f(100 * kick.kicks.peak, 0)}%`);
  check('(d) and a steady drift has none', drift.kicks.count === 0 && kicksOf([null, null], FPS) === null);
  const cut = run(60, k => (k < 30 ? draw(W, H, RED, SPOTS.map(s => ({ ...s, c: CREAM }))) : draw(W, H, [20, 60, 160], SPOTS.slice(0, 7).map(s => ({ ...s, x: s.x + 30, c: YELLOW })))));
  check('(d) a cut to another picture: no event', !cut.events.length, kinds(cut));
  const was = SPOTS.map(s => ({ x: s.x, y: s.y, a: s.r, b: s.r })), now = was.map((b, i) => ({ ...b, x: b.x + 11 + 0.3 * (i % 3), y: b.y - 6 }));
  check('(d) the shift most bodies share is found; too few to be a crowd have none', near(shiftOf(was, now, 24)[0], 11.3, 0.4) && near(shiftOf(was, now, 24)[1], -6, 0.1) && shiftOf(was.slice(0, 3), now.slice(0, 3), 24).every(v => v === 0), shiftOf(was, now, 24).join());
}

// ─── (e) end to end ───
const ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bubbles-'));
const film = (name, w, h, n, at) => { const file = path.join(dir, name), frames = Buffer.concat(Array.from({ length: n }, (_, k) => at(k))), r = spawnSync(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-r', '30', '-i', '-', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', file], { input: frames, maxBuffer: 1e9 }); if (r.status) throw new Error(String(r.stderr)); return file; };
try {
  const w = 640, h = 400, inDish = (x, y) => (Math.hypot(x - 320, y - 200) < 180 ? PURPLE : [0, 0, 0]);
  const spots = Array.from({ length: 11 }, (_, i) => ({ x: 320 + 120 * Math.cos(i * 0.571), y: 200 + (i % 2 ? 60 : 120) * Math.sin(i * 0.571), r: 9, c: YELLOW })).concat([{ x: 320, y: 200, r: 36, c: YELLOW }]);
  const dish = film('dish.mp4', w, h, 45, k => draw(w, h, inDish, spots.map(s => ({ ...s, x: s.x + 0.1 * k })))), r = await bubblesRead({ ff, input: dish });
  check('(e) a round dish in a black frame: found, and sizes are shares of its width', r.across === 'dish' && near(r.dish.width, 360 / 640, 0.02) && near(r.largest, 0.2, 0.01) && near(r.middle, 0.05, 0.004) && r.count === 12, `${r.across} ${f(r.dish?.width, 2)}, largest ${f(r.largest)}, middle ${f(r.middle)}, ${r.count} bodies`);
  const bars = film('bars.mp4', w, h, 45, k => draw(w, h, (x, y) => (y < 50 || y >= 350 ? [0, 0, 0] : [90 + 40 * Math.sin((x + 3 * k) / 40), 30, 60]), [{ x: 200, y: 200, r: 30, c: YELLOW }, { x: 400, y: 200, r: 30, c: YELLOW }])), b = await bubblesRead({ ff, input: bars, track: false }), share = 2 * Math.PI * 900 / (640 * 300);
  check('(e) black bars are not the picture: the cover is of what lies between them; --no-track has no movement', near(b.cover, share, 0.1 * share) && b.seconds === 0 && b.speed === null, `${f(100 * b.cover, 2)}% against ${f(100 * share, 2)}%`);
  const loud = film('loud.mp4', w, h, 45, k => draw(w, h, RED, spots.map(s => ({ ...s, r: s.r > 20 ? 14 : 10, x: s.x + 0.1 * k, c: RED, rim: { w: 0.45, c: BLACK }, mid: { r: 0.4, c: WHITE } })))), l = await bubblesRead({ ff, input: loud });
  const c = bubblesCompare(l, [r]), said = c.measures.filter(m => m.clear).map(m => m.key);
  check('(e) black and white rings beside plain drops: more dark rims, more white discs, more pull', ['rimmed', 'whiteDiscs', 'pull'].every(k => said.includes(k) && c.measures.find(m => m.key === k).steps > 0), said.join());
  check('(e) a clip beside itself: nothing is far', bubblesCompare(r, [r]).lines[0] === '- nothing is far from the shows');
  check('(e) between two shows it is like one of: not called', !bubblesCompare({ cover: 0.1 }, [{ cover: 0.09 }, { cover: 0.4 }, { cover: 0.5 }]).measures[0].clear && bubblesCompare({ cover: 0.04 }, [{ cover: 0.09 }, { cover: 0.4 }]).measures[0].clear);
  const flat = film('flat.mp4', w, h, 30, () => draw(w, h, RED, [])), z = await bubblesRead({ ff, input: flat });
  check('(e) a flat clip: no bodies, said in one line', z.count === 0 && bubblesLines(z).length === 1 && /no bubbles/.test(bubblesLines(z)[0]));
  // The command, its words caught.
  const say = async argv => { const out = [], err = [], L = console.log, E = console.error; console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' ')); let code; try { code = await command(argv, { ff }); } finally { console.log = L; console.error = E; } return { code, out: out.join('\n'), err: err.join('\n') }; };
  const to = path.join(dir, 'out'), t = await say([loud, dish, '--out', to]), doc = JSON.parse(fs.readFileSync(path.join(to, 'bubbles.json'), 'utf8'));
  check('(e) the command prints both reads and the comparison, and writes the JSON and two pictures', t.code === 0 && /loud\.mp4 \(640x400\)/.test(t.out) && /a round dish/.test(t.out) && /loud\.mp4 beside dish\.mp4/.test(t.out) && doc.clip.at[0].bodies.length === 12 && doc.shows.length === 1 && doc.clip.runs[0].tracks.length === 12 && ['00-loud.png', '01-dish.png'].every(n => fs.statSync(path.join(to, n)).size > 1000));
  check('(e) every figure in the JSON is a number, in words too', !/NaN|undefined|Infinity/.test(t.out + JSON.stringify(doc)));
  const j = await say([dish, '--json', '--no-track', '--from', '0.2', '--to', '1']);
  check('(e) --json is JSON alone, --from and --to keep to their part', JSON.parse(j.out).clip.at.every(m => m.t > 0.2 && m.t < 1));
  const bad = [await say([]), await say(['nowhere.mp4']), await say([dish, '--wrong']), await say([dish, '--from', 'x']), await say([dish, '--from', '3', '--to', '2'])];
  check('(e) no file, a missing file, an unknown option, a bad time: 2 and a reason', bad.every(x => x.code === 2 && x.err), bad.map(x => x.code).join());
  // ─── (f) packed cells / foam (PLAN R-411) ───
  {
    let fseed = 41101;
    const frnd = () => ((fseed = (fseed * 16807) % 2147483647) / 2147483647);
    const FW = 640, FH = 400, cols = 10, rows = 6;
    const voronoiSeeds = () => {
      const s = [], pw = (FW - 20) / cols, ph = (FH - 20) / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) s.push({ x: 10 + (c + 0.5 + (frnd() - 0.5) * 0.45) * pw, y: 10 + (r + 0.5 + (frnd() - 0.5) * 0.45) * ph });
      return s;
    };
    const renderFoam = (seeds, wall, fg, bg, outerWall = true) => {
      const buf = Buffer.alloc(3 * FW * FH), areas = new Int32Array(seeds.length), edge = new Uint8Array(seeds.length);
      for (let y = 0, i = 0; y < FH; y++) for (let x = 0; x < FW; x++, i += 3) {
        let d1 = Infinity, d2 = Infinity, k1 = 0, k2 = 0;
        for (let k = 0; k < seeds.length; k++) { const d = (x - seeds[k].x) ** 2 + (y - seeds[k].y) ** 2; if (d < d1) { d2 = d1; k2 = k1; d1 = d; k1 = k; } else if (d < d2) { d2 = d; k2 = k; } }
        const dist = Math.hypot(seeds[k1].x - seeds[k2].x, seeds[k1].y - seeds[k2].y) || 1, perp = (d2 - d1) / (2 * dist);
        const isBorder = outerWall && (x < 10 + wall || y < 10 + wall || x >= FW - 10 - wall || y >= FH - 10 - wall) && x >= 10 && y >= 10 && x < FW - 10 && y < FH - 10;
        const outside = outerWall && (x < 10 || y < 10 || x >= FW - 10 || y >= FH - 10);
        const col = outside ? bg : (isBorder || perp <= wall / 2) ? fg : bg;
        buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2];
        if (!outside) { areas[k1]++; if (x === 0 || y === 0 || x === FW - 1 || y === FH - 1) edge[k1] = 1; }
      }
      const widths = []; for (let k = 0; k < seeds.length; k++) if (outerWall || !edge[k]) widths.push((2 * Math.sqrt(areas[k] / Math.PI)) / FW);
      return { buf, meanW: widths.reduce((a, b) => a + b, 0) / widths.length };
    };
    const shiftBuf = (src, dx, dy) => {
      const out = Buffer.alloc(3 * FW * FH);
      for (let y = 0, i = 0; y < FH; y++) for (let x = 0; x < FW; x++, i += 3) {
        const sx = Math.min(FW - 1.001, Math.max(0, x - dx)), sy = Math.min(FH - 1.001, Math.max(0, y - dy));
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, p = 3 * (y0 * FW + x0);
        for (let j = 0; j < 3; j++) out[i + j] = Math.round((src[p + j] * (1 - fx) + src[p + 3 + j] * fx) * (1 - fy) + (src[p + 3 * FW + j] * (1 - fx) + src[p + 3 * FW + 3 + j] * fx) * fy);
      }
      return out;
    };
    const seeds = voronoiSeeds();
    const brightFoam = renderFoam(seeds, 2, [240, 240, 240], [50, 55, 65]);
    const darkFoam = renderFoam(seeds, 2, [15, 15, 20], [200, 195, 185]);
    const bf = film('foam-bright.mp4', FW, FH, 45, k => shiftBuf(brightFoam.buf, 0.15 * k, 0.08 * k));
    const df = film('foam-dark.mp4', FW, FH, 45, k => shiftBuf(darkFoam.buf, 0.15 * k, 0.08 * k));
    const br = await bubblesRead({ ff, input: bf }), dr = await bubblesRead({ ff, input: df });
    const meanOf = res => { const all = res.at.flatMap(m => m.bodies); return all.length ? all.reduce((s, b) => s + b.width, 0) / all.length : null; };
    const bMean = meanOf(br), dMean = meanOf(dr);
    check('(f) 60-cell Voronoi foam with thin bright walls moving slowly: 54 to 66 cells and mean size within 10%', br.walls === 'bright' && br.count >= 54 && br.count <= 66 && bMean != null && near(bMean / brightFoam.meanW, 1, 0.1), `${br.count} cells (walls ${br.walls}), mean ${f(100 * bMean, 2)}% against ${f(100 * brightFoam.meanW, 2)}%, followed ${br.followed}`);
    check('(f) 60-cell Voronoi foam with thin dark walls moving slowly: 54 to 66 cells and mean size within 10%', dr.walls === 'dark' && dr.count >= 54 && dr.count <= 66 && dMean != null && near(dMean / darkFoam.meanW, 1, 0.1), `${dr.count} cells (walls ${dr.walls}), mean ${f(100 * dMean, 2)}% against ${f(100 * darkFoam.meanW, 2)}%, followed ${dr.followed}`);
    // A 60-cell raft sitting inside open liquid (bright walls on dark liquid, dark walls on bright liquid).
    const rSeeds = []; for (let tries = 0; rSeeds.length < 60 && tries < 50000; tries++) { const x = (frnd() - 0.5) * 340, y = (frnd() - 0.5) * 300; if (Math.hypot(x / 170, y / 150) <= 0.92 && rSeeds.every(p => Math.hypot(p.x - (320 + x), p.y - (200 + y)) >= 26)) rSeeds.push({ x: 320 + x, y: 200 + y }); }
    const renderRaft = (fg, bg, outerBg) => {
      const buf = Buffer.alloc(3 * FW * FH), areas = new Int32Array(rSeeds.length);
      for (let y = 0, i = 0; y < FH; y++) for (let x = 0; x < FW; x++, i += 3) {
        const dr = Math.hypot((x - 320) / 180, (y - 200) / 160);
        if (dr > 1) { buf[i] = outerBg[0]; buf[i + 1] = outerBg[1]; buf[i + 2] = outerBg[2]; continue; }
        let d1 = Infinity, d2 = Infinity, k1 = 0, k2 = 0;
        for (let k = 0; k < rSeeds.length; k++) { const d = (x - rSeeds[k].x) ** 2 + (y - rSeeds[k].y) ** 2; if (d < d1) { d2 = d1; k2 = k1; d1 = d; k1 = k; } else if (d < d2) { d2 = d; k2 = k; } }
        const dist = Math.hypot(rSeeds[k1].x - rSeeds[k2].x, rSeeds[k1].y - rSeeds[k2].y) || 1, perp = (d2 - d1) / (2 * dist);
        const col = (dr > 0.988 || perp <= 1) ? fg : bg;
        buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; areas[k1]++;
      }
      const widths = Array.from(areas, a => (2 * Math.sqrt(a / Math.PI)) / FW);
      return { buf, meanW: widths.reduce((a, b) => a + b, 0) / widths.length };
    };
    const raftBright = renderRaft([240, 240, 240], [50, 55, 65], [30, 30, 40]);
    const raftDark = renderRaft([15, 15, 20], [200, 195, 185], [210, 205, 195]);
    const rbf = bubblesFrame(raftBright.buf, FW, FH), rdf = bubblesFrame(raftDark.buf, FW, FH);
    const rbMean = rbf.bodies.length ? rbf.bodies.reduce((s, b) => s + b.width, 0) / rbf.bodies.length : null;
    const rdMean = rdf.bodies.length ? rdf.bodies.reduce((s, b) => s + b.width, 0) / rdf.bodies.length : null;
    check('(f) 60-cell raft on open liquid (bright and dark walls): 54 to 66 cells and mean size within 10%', rbf.walls === 'bright' && rbf.bodies.length >= 54 && rbf.bodies.length <= 66 && near(rbMean / raftBright.meanW, 1, 0.1) && rdf.walls === 'dark' && rdf.bodies.length >= 54 && rdf.bodies.length <= 66 && near(rdMean / raftDark.meanW, 1, 0.1), `bright ${rbf.bodies.length} (${f(100 * rbMean, 2)}% vs ${f(100 * raftBright.meanW, 2)}%), dark ${rdf.bodies.length} (${f(100 * rdMean, 2)}% vs ${f(100 * raftDark.meanW, 2)}%)`);
    const foamLines = bubblesLines(br);
    check('(f) a foam says its shared walls were traced; a separate-bubble dish does not', foamLines.some(l => /walls/.test(l)) && !bubblesLines(r).some(l => /walls/.test(l)) && r.walls === null, foamLines[0]);
    // Negative controls: separate thin rings, tight separate discs, 3 touching discs, checkerboard, stripes.
    const drawRaw = fn => { const b = Buffer.alloc(3 * FW * FH); for (let y = 0, i = 0; y < FH; y++) for (let x = 0; x < FW; x++, i += 3) { const c = fn(x, y); b[i] = c[0]; b[i + 1] = c[1]; b[i + 2] = c[2]; } return b; };
    const thinRings = Array.from({ length: 12 }, (_, i) => ({ x: 80 + (i % 4) * 160, y: 75 + Math.floor(i / 4) * 125, r: 22, c: [40, 40, 50], rim: { w: 0.1, c: [240, 240, 240] } }));
    const tightSep = Array.from({ length: 24 }, (_, i) => ({ x: 70 + (i % 6) * 50, y: 70 + Math.floor(i / 6) * 50, r: 24, c: [200, 200, 200], rim: { w: 0.1, c: [10, 10, 10] } }));
    const threeTouch = [{ x: 300, y: 200, r: 30, c: [40, 40, 50], rim: { w: 0.1, c: [240, 240, 240] } }, { x: 356, y: 200, r: 30, c: [40, 40, 50], rim: { w: 0.1, c: [240, 240, 240] } }, { x: 328, y: 248, r: 30, c: [40, 40, 50], rim: { w: 0.1, c: [240, 240, 240] } }];
    const rRings = bubblesFrame(draw(FW, FH, [40, 40, 50], thinRings), FW, FH);
    const rTight = bubblesFrame(draw(FW, FH, [200, 200, 200], tightSep), FW, FH);
    const rThree = bubblesFrame(draw(FW, FH, [40, 40, 50], threeTouch), FW, FH);
    const rCheck = bubblesFrame(drawRaw((x, y) => (((Math.floor(x / 40) + Math.floor(y / 40)) % 2) ? [220, 220, 220] : [40, 40, 40])), FW, FH);
    const rStripe = bubblesFrame(drawRaw(x => (x % 40 < 3 ? [240, 240, 240] : [40, 40, 40])), FW, FH);
    check('(f) separate thin rings, tight separate discs 2 px apart, three touching discs, checkerboard and stripes are not traced as a foam', rRings.walls === null && rRings.bodies.length === 12 && rTight.walls === null && rTight.bodies.length === 24 && rThree.walls === null && rCheck.walls === null && rStripe.walls === null && rStripe.bodies.length === 0, `rings ${rRings.bodies.length}/${rRings.walls}, tight ${rTight.bodies.length}/${rTight.walls}, three ${rThree.walls}, check ${rCheck.bodies.length}/${rCheck.walls}, stripe ${rStripe.bodies.length}/${rStripe.walls}`);
  }
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(`${total - failed} of ${total} passed`);
process.exit(failed ? 1 : 0);
