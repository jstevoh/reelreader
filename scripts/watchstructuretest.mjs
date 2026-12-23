#!/usr/bin/env node
/**
 * `node scripts/watchstructuretest.mjs`: the structure and light read (watchstructure.mjs,
 * watchdepth.mjs) held to pictures whose answers are known by construction.
 *
 * Why this exists (the owner, 2026-11-28): the watch tool read three macro
 * foam films as whole-frame statistics and missed what made them look real
 * (cells, double-walled borders, light on the edges, a sharp foam over a
 * blurred one, satellite bubbles), and the eye that supplied those words is
 * the thing a measure is meant to replace. So every measure here is built on
 * a picture drawn to hold a known answer, and each answer is chosen so the
 * obvious wrong measure fails it:
 *
 * - a honeycomb and a random Voronoi tiling with the same walls: both have
 *   six sides on average (Euler), so the mean alone proves nothing; the
 *   honeycomb's μ2 is 0 and its junctions sit at 120°, the random tiling's
 *   do not. A read that cannot tell them apart cannot check Plateau's law.
 * - the same honeycomb lit both ways: bright walls on dark cells (dark field)
 *   and dark walls on light cells (bright field) must read opposite signs.
 * - walls pink at their core and blue at their flanks: the hue by structure
 *   must find both, where a mean hue would call the wall violet.
 * - profiles of a step, a line, a double line and a halo, each with a known
 *   width.
 * - planted highlights, a planted lateral colour fringe and none.
 * - specks of three known sizes and counts; dots on a ring against dots at
 *   random.
 * - a texture half sharp and half blurred (two focus layers) against one all
 *   sharp; a picture drawn flat against one with depth, grain and specks.
 * - motion: a glide with a near layer at 2.5 times the far one, a glide over
 *   a tilted scene (speed growing down the frame, the trap that read as a
 *   turn: its shear is half rotation by arithmetic), a true turn of known
 *   period and sense, and a still frame.
 * - many specks: 15,000 made ones, as crisp 1080p footage gives across the
 *   octaves, through the grid in under half a second and equal, speck for
 *   speck and to the last digit of Clark and Evans' ratio, to the all-pairs
 *   loops the grid replaced (which took seconds there, growing as the square).
 * - and the watch itself: a clip of foam through `watchVideo` carries the
 *   section in summary.md and the read in design.json.
 *
 * Nothing but node and ffmpeg (for the last). About a minute and a half.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { structureFrame, structureSummary, structureLines, structureRead, readFile, classifyProfile, illustrated, hueSplit, suppressSpecks, speckNeighbours } from './watchstructure.mjs';
import { sharpnessLayers, motionLayers } from './watchdepth.mjs';
import { toWork, blur, findDisc, toneRead } from './watchimage.mjs';
import { containerFacts, containerLine } from './watchcontainer.mjs';
// The clock beside a timed check (PLAN R-252): the limit is a quiet machine's,
// so a time read on a loaded one is first brought back to quiet (loadclock.mjs).
import { startClock, clockLine } from './loadclock.mjs';

let fails = 0, oks = 0;
const ok = (cond, msg) => { if (cond) { oks++; console.log(`ok    ${msg}`); } else { fails++; console.log(`FAIL  ${msg}`); } };
const f2 = x => (x == null ? '–' : Number(x).toFixed(2));

// A seeded generator, so every run draws the same pictures.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const W = 640, H = 480;
const img = (fn, w = W, h = H) => { const px = Buffer.alloc(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = fn(x, y); const p = (y * w + x) * 3; px[p] = Math.max(0, Math.min(255, r)); px[p + 1] = Math.max(0, Math.min(255, g)); px[p + 2] = Math.max(0, Math.min(255, b)); } return toWork(px, w, h); };

// Seeds of a honeycomb (cells `a` across flat to flat) or at random.
const hexSeeds = a => { const s = []; for (let j = -1; j * a * Math.sqrt(3) / 2 < H + a; j++) for (let i = -1; i * a < W + a; i++) s.push([i * a + (j % 2 ? a / 2 : 0), j * a * Math.sqrt(3) / 2]); return s; };
const randSeeds = (n, seed) => { const r = rng(seed); return Array.from({ length: n }, () => [r() * (W + 80) - 40, r() * (H + 80) - 40]); };
/** Distance from (x, y) to the wall between its nearest seed and the next. */
function wallDist(seeds, x, y) {
  let i1 = -1, i2 = -1, d1 = Infinity, d2 = Infinity;
  for (let i = 0; i < seeds.length; i++) { const d = (seeds[i][0] - x) ** 2 + (seeds[i][1] - y) ** 2; if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; } else if (d < d2) { d2 = d; i2 = i; } }
  const [ax, ay] = seeds[i1], [bx, by] = seeds[i2];
  return (d2 - d1) / (2 * Math.hypot(bx - ax, by - ay));
}
const PINK = [255, 90, 170], BLUE = [60, 120, 255], DARK = [8, 12, 30], LIGHT = [230, 200, 140], INK = [30, 20, 15];
function foam(seeds, { wall = 8, dark = true, core = false, double = false, grain = 0 } = {}) {
  const r = rng(7);
  return img((x, y) => {
    const d = wallDist(seeds, x, y), n = grain ? (r() - 0.5) * grain : 0;
    if (double) {
      // Two thin bright walls 3 px wide with a dark gap between them.
      const on = d < wall / 2 && d > wall / 2 - 3;
      return (on ? [235, 235, 235] : DARK).map(v => v + n);
    }
    if (d < wall / 2) return (dark ? (core && d < wall / 4 ? PINK : core ? BLUE : [235, 235, 235]) : INK).map(v => v + n);
    return (dark ? DARK : LIGHT).map(v => v + n);
  });
}

// ─── cells, junctions, borders ───────────────────────────────────────────────
const hex = hexSeeds(64), hexF = structureFrame(foam(hex));
// The hexagons whose inside (less half the 8-px wall) lies wholly in the
// frame: flat sides a/2 either side of the seed, corners a/√3 above and below.
const hexWhole = hex.filter(([x, y]) => x - 32 + 4 > 0 && x + 32 - 4 < W - 1 && y - 64 / Math.sqrt(3) + 4 > 0 && y + 64 / Math.sqrt(3) - 4 < H - 1).length;
ok(Math.abs(hexF.cells.whole - hexWhole) <= 3, `honeycomb: ${hexF.cells.whole} whole cells (${hexWhole} lie wholly in the frame)`);
ok(hexF.cells.sidesN >= hexF.cells.whole - 3 && Math.abs(hexF.cells.sides - 6) < 0.3 && hexF.cells.mu2 != null && hexF.cells.mu2 < 0.2, `honeycomb: ${f2(hexF.cells.sides)} sides over ${hexF.cells.sidesN} cells, μ2 ${f2(hexF.cells.mu2)} (6 and 0, every whole cell counted)`);
ok(hexF.cells.threeWay > 0.9 && hexF.cells.angleN >= 300 && hexF.cells.angleDev != null && hexF.cells.angleDev < 6, `honeycomb: ${f2(hexF.cells.threeWay)} of junctions three-way, ${hexF.cells.angleN} angles ${f2(hexF.cells.angleDev)}° off 120° (all three-way, 300 angles or more, under 6°)`);
const thickPx = hexF.cells.thick / 100 * W;
ok(Math.abs(thickPx - 8) < 2.4, `honeycomb: walls ${f2(thickPx)} px thick (drawn 8, within 30%)`);
ok(Math.abs(hexF.cells.diam - 64 * Math.sqrt(2 * Math.sqrt(3) / Math.PI) / W * 100 * (1 - 8 / 64)) < 1.5, `honeycomb: cells ${f2(hexF.cells.diam)}% across (a 64-px hexagon less its wall is about 8.5% of 640 as a circle of equal area)`);
const vor = structureFrame(foam(randSeeds(70, 3)));
ok(vor.cells.whole >= 25, `random tiling: ${vor.cells.whole} whole cells (70 seeds, most inside)`);
ok(vor.cells.sidesN >= vor.cells.whole - 3 && Math.abs(vor.cells.sides - 6) < 0.8, `random tiling: ${f2(vor.cells.sides)} sides on average (Euler: about 6 for any tiling with three-way junctions)`);
ok(vor.cells.mu2 != null && vor.cells.mu2 > 0.8, `random tiling: μ2 ${f2(vor.cells.mu2)} (a Poisson–Voronoi tiling's is about 1.8; the honeycomb's 0)`);
ok(vor.cells.angleN >= 100 && vor.cells.angleDev > hexF.cells.angleDev + 8, `random tiling: angles ${f2(vor.cells.angleDev)}° off 120° against the honeycomb's ${f2(hexF.cells.angleDev)}° (Plateau's law tells them apart)`);

// ─── a tiling, or the picture's own edges (R-16) ────────────────────────────
// The read named "5 whole cells a frame" with three-way junctions on an
// animated rabbit on grass. A tiling's walls are thin against its cells and
// its junctions near 120°; a scene's edges (grass blades, a body, flowers)
// enclose regions too, but with "borders" as thick as the regions and
// junctions far off. Every made foam here must stay a tiling, down to three
// whole cells in the frame, and a made meadow, which the old rule (three
// whole cells) called 38 cells, must not.
{
  const foams = {
    'honeycomb': hexF, 'random tiling': vor, 'ink honeycomb': structureFrame(foam(hex, { dark: false })),
    'cored walls': structureFrame(foam(hex, { core: true, wall: 12 })), 'double walls': structureFrame(foam(hex, { wall: 12, double: true })),
    'a honeycomb of 7 whole cells': structureFrame(foam(hexSeeds(160))), 'a honeycomb of 5': structureFrame(foam(hexSeeds(200), { wall: 10 })),
    'a random tiling of 14 seeds': structureFrame(foam(randSeeds(14, 1))), 'a light random tiling of 25 seeds': structureFrame(foam(randSeeds(25, 1), { dark: false })),
  };
  for (const [name, fr] of Object.entries(foams)) ok(fr.cells.tiling === true && fr.cells.thickOverCell < 0.3, `${name}: a tiling (${fr.cells.whole} whole cells, walls ${f2(fr.cells.thickOverCell)} of a cell, angles ${f2(fr.cells.angleDev)}° off 120°)`);
  // Neither is a field of separate discs, packed close or thrown at random,
  // light on dark or dark on light (R-19): the gaps are under half a disc and
  // the ground's knots near 120°, and all of these read as a foam before.
  const discs = (list, fg = 235, bg = 8) => structureFrame(img((x, y) => { const e = Math.max(...list.map(([a, b, q]) => q - Math.hypot(a - x, b - y))); return Array(3).fill(bg + (fg - bg) * Math.max(0, Math.min(1, e))); }));
  const thrown = (() => { const r2 = rng(3), d = []; let t = 0; while (d.length < 120 && t++ < 40000) { const q = [r2() * W, r2() * H, 12 + r2() * 28]; if (d.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) > o[2] + q[2] + 1)) d.push(q); } return d; })();
  for (const [name, fr] of [['discs packed at 0.9 of touching', discs(hexSeeds(64).map(([x, y]) => [x, y, 28.8]))], ['small discs, packed', discs(hexSeeds(40).map(([x, y]) => [x, y, 17]))], ['discs of many sizes at random', discs(thrown)], ['the same, dark on light', discs(thrown, 20, 235)]])
    ok(fr.cells.round && !fr.cells.tiling && fr.cells.thickOverCell < 0.5 && /\*\*round forms\*\*: \d+ whole/.test(structureLines(structureSummary([fr])).join('\n')), `${name}: ${fr.cells.whole} round forms, not a tiling (gaps ${f2(fr.cells.thickOverCell)} of one, outlines spread ${fr.cells.roundCv.toFixed(3)})`);
  const jit = rng(4), loose = structureFrame(foam(hex.map(([x, y]) => [x + (jit() - 0.5) * 16, y + (jit() - 0.5) * 16])));
  ok(loose.cells.tiling && hexF.cells.roundCv > 0.036, `a honeycomb knocked about is still a tiling (outlines spread ${loose.cells.roundCv.toFixed(3)}; the honeycomb's ${hexF.cells.roundCv.toFixed(3)}, over 0.036)`);
  const r = rng(11), blades = Array.from({ length: 160 }, () => ({ x: r() * W, y: H * 0.45 + r() * H * 0.55, h: 20 + r() * 50, a: (r() - 0.5) * 0.6 }));
  const flowers = Array.from({ length: 14 }, () => [r() * W, H * 0.5 + r() * H * 0.5, 6 + r() * 8]);
  // A white body and head on a green field under sky, bright blades of
  // grass and white flowers in front: the rabbit sample's parts, drawn.
  const meadow = structureFrame(img((x, y) => {
    if (((x - 330) / 120) ** 2 + ((y - 230) / 150) ** 2 < 1 || ((x - 300) / 40) ** 2 + ((y - 70) / 70) ** 2 < 1) return [240, 240, 235];
    for (const [a, b, d] of flowers) if (Math.hypot(a - x, b - y) < d) return [250, 250, 250];
    for (const b of blades) { const t = (b.y - y) / b.h; if (t >= 0 && t <= 1 && Math.abs(x - (b.x + b.a * b.h * t)) < 2.5 * (1 - t) + 0.5) return [150, 220, 70]; }
    return y < H * 0.4 ? [120, 180, 250] : [60, 140, 40];
  }));
  ok(meadow.cells.whole >= 3 && meadow.cells.tiling === false && meadow.cells.thickOverCell > 0.5, `a drawn meadow: ${meadow.cells.whole} regions (the old rule's "cells") but no tiling, "borders" ${f2(meadow.cells.thickOverCell)} of a region (over 0.5), angles ${f2(meadow.cells.angleDev)}° off`);
  const ml = structureLines(structureSummary([meadow])).join('\n');
  ok(/\*\*cells\*\*: no cell structure/.test(ml) && !/\*\*borders\*\*/.test(ml) && !/colour by structure/.test(ml) && !/satellites/.test(ml), 'a drawn meadow\'s summary says "no cell structure" and prints no borders, no colour by structure, no satellites');
  const hl = structureLines(structureSummary([hexF])).join('\n');
  ok(/\*\*cells\*\*: \d+ whole a frame/.test(hl) && /\*\*borders\*\*/.test(hl) && /colour by structure/.test(hl) && /Plateau's 120° holds/.test(hl), 'the honeycomb\'s summary still names its cells, borders, colour by structure and Plateau\'s law');
}

// ─── light ───────────────────────────────────────────────────────────────────
const bright = structureFrame(foam(hex, { dark: false }));
ok(hexF.light.darkField > 0.5, `dark field (bright walls, dark cells): index ${f2(hexF.light.darkField)} (over 0.5)`);
ok(bright.light.darkField < -0.4, `bright field (ink walls, light cells): index ${f2(bright.light.darkField)} (under -0.4)`);
ok(bright.cells.whole >= 30 && Math.abs(bright.cells.sides - 6) < 0.3, `bright field: the same honeycomb, ${bright.cells.whole} cells, ${f2(bright.cells.sides)} sides`);
// A raft of separate bubbles, each a bright ring round a dark core on black
// (R-75): the light is all on the forms' edges, and the read called it -0.80
// to -0.88, "bright field", at every ring width from 4 to 8 px, because the
// borders it finds are the black gaps between the bubbles. The same rafts with
// the light the other way (ink rings on white) read +0.13 to +0.32. Rings of
// one size packed and of many sizes at random, a dim grey core, and as the
// neighbour that must not change, filled discs, whose edges carry no light of
// their own.
{
  const pack = (seed, n, r0, r1, gap = 1) => { const r = rng(seed), d = []; let t = 0; while (d.length < n && t++ < 40000) { const q = { x: r() * W, y: r() * H, r: r0 + r() * (r1 - r0) }; if (d.every(o => Math.hypot(o.x - q.x, o.y - q.y) > o.r + q.r + gap)) d.push(q); } return d; };
  const raft = (discs, wide, { fg = 235, bg = 8, core = bg } = {}) => img((x, y) => {
    for (const q of discs) { const e = q.r - Math.hypot(q.x - x, q.y - y); if (e <= 0) continue; const on = Math.min(1, e), off = Math.max(0, Math.min(1, e - wide)), v = bg + (fg - bg) * on; return Array(3).fill(v + (core - v) * off); }
    return [bg, bg, bg];
  });
  const many = pack(3, 90, 14, 42), one = hexSeeds(60).map(([x, y]) => ({ x, y, r: 28 }));
  for (const [name, d, wide, o] of [['4 px rings of many sizes', many, 4], ['6 px rings of one size', one, 6], ['8 px rings of many sizes', many, 8], ['8 px rings round dim grey cores', many, 8, { core: 60 }]]) {
    const fr = structureFrame(raft(d, wide, o));
    ok(fr.light.darkField > 0.25 && fr.light.edgeLight > 1.5 && fr.light.lightOn === 'rims', `a raft of ${name} on black: index ${f2(fr.light.darkField)} (over 0.25), the rims hold ${f2(fr.light.edgeLight)}× their share (over 1.5)`);
    if (wide === 6) ok(/dark field: the light lives on the edges\); the rims hold/.test(structureLines(structureSummary([fr])).join('\n')), 'the raft\'s summary says dark field, and that it was read on the rims');
  }
  const ink = structureFrame(raft(many, 6, { fg: 25, bg: 235 }));
  ok(ink.light.darkField < -0.25, `the same raft in ink on white: index ${f2(ink.light.darkField)} (under -0.25)`);
  const filled = structureFrame(raft(pack(3, 60, 14, 30, 8), 99));
  ok(filled.light.darkField < -0.5 && filled.light.lightOn !== 'rims', `filled bright discs on black (no rims): index ${f2(filled.light.darkField)}, the borders' answer as before (-0.93)`);
  ok(hexF.light.lightOn === 'borders' && bright.light.lightOn === 'borders', 'the thin-walled honeycomb is read on its walls, both ways');
}
const cored = structureFrame(foam(hex, { core: true, wall: 12 }));
const ch = cored.light.hues;
ok(ch.cores?.name === 'rose' || ch.cores?.name === 'magenta', `walls pink at the core: cores read ${ch.cores?.name} (rose or magenta)`);
ok(ch.flanks?.name === 'blue' || ch.flanks?.name === 'azure', `walls blue at the flanks: flanks read ${ch.flanks?.name} (blue or azure)`);
const cs = structureSummary([cored]);
ok(cs.light.hueSplit > 0.6, `interiors (dark navy) against walls (pink and blue): colour split ${f2(cs.light.hueSplit)} (over 0.6)`);
{
  // A known middle answer: interiors the hue of the flanks (azure navy), so
  // only the cores differ. A split read from the cores alone reads about 1,
  // one from the flanks alone about 0.
  const navy = img((x, y) => { const d = wallDist(hex, x, y); return d < 6 ? (d < 3 ? PINK : BLUE) : [20, 40, 85]; });
  const mid = structureSummary([structureFrame(navy)]).light.hueSplit;
  ok(mid > 0.3 && mid < 0.6, `interiors the flanks' hue, cores pink: colour split ${f2(mid)} (0.3 to 0.6)`);
}
ok(hueSplit({ interiors: { bins: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, flanks: { bins: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }) === 0, 'one hue throughout: colour split 0');

// Speculars: 20 small white highlights in the cells, and none.
{
  const r = rng(11), dots = [];
  while (dots.length < 20) { const x = 30 + r() * (W - 60), y = 30 + r() * (H - 60); if (wallDist(hex, x, y) > 14 && dots.every(([a, b]) => Math.hypot(a - x, b - y) > 20)) dots.push([x, y]); }
  const base = foam(hex), withDots = img((x, y) => { for (const [a, b] of dots) if (Math.hypot(a - x, b - y) < 2.2) return [255, 255, 255]; const p = y * W + x; return [base.R[p] * 255, base.G[p] * 255, base.B[p] * 255]; });
  const sp = structureFrame(withDots).light.speculars;
  ok(Math.abs(sp - 20) <= 3, `20 planted highlights: ${sp} speculars (17 to 23)`);
  ok(hexF.light.speculars <= 2, `no highlights planted: ${hexF.light.speculars} speculars`);
}
// A lateral colour fringe: red drawn 1.5% further from the centre and blue
// 1.5% nearer than green, as a lens's lateral aberration does; and none.
{
  const ch3 = (k, x, y) => { const d = wallDist(hex, W / 2 + (x - W / 2) / k, H / 2 + (y - H / 2) / k); return d < 4 ? 235 : 12; };
  const fr = structureFrame(img((x, y) => [ch3(1.015, x, y), ch3(1, x, y), ch3(0.985, x, y)])).light.fringe;
  const half = structureFrame(img((x, y) => [ch3(1.0075, x, y), ch3(1, x, y), ch3(0.9925, x, y)])).light.fringe;
  ok(fr && fr.radialPx > 0.8, `lateral fringe planted (red out, blue in, 3% apart): ${f2(fr?.radialPx)} px outward (over 0.8)`);
  // Half the aberration, half the fringe: the read follows its size, not
  // only its sign.
  const ratio = fr?.radialPx / half?.radialPx;
  ok(ratio > 1.6 && ratio < 2.4, `half the aberration: ${f2(half?.radialPx)} px, the full one ${f2(ratio)}× it (1.6 to 2.4)`);
  ok(hexF.light.fringe?.n >= 50 && hexF.light.fringe.radialPx != null && Math.abs(hexF.light.fringe.radialPx) < 0.3, `no fringe planted: ${f2(hexF.light.fringe?.radialPx)} px over ${hexF.light.fringe?.n} edges (under 0.3, 50 edges or more)`);
}

// The neighbours a lens must not be read into (R-50, R-53): dye beside dye,
// planes out of register, and a compressed source.
{
  const F = fr => structureSummary([fr]).light, line = (fr, source) => structureLines(structureSummary([fr], { source })).find(t => /colour fringe/.test(t));
  // Pools of red, blue, violet and amber dye with soft borders, blue softer
  // than red (as a denser dye's edge is), and no lens at all.
  const seeds = randSeeds(45, 9), dyes = [[0.8, 0.1, 0.1], [0.1, 0.1, 0.7], [0.5, 0.1, 0.6], [0.9, 0.5, 0.1]], which = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let b = 0, d = Infinity; seeds.forEach(([a, c], i) => { const e = (a - x) ** 2 + (c - y) ** 2; if (e < d) { d = e; b = i; } }); which[y * W + x] = b % 4; }
  const plane = [0, 1, 2].map(j => blur(Float32Array.from(which, k => dyes[k][j]), W, H, j === 2 ? 3.2 : 2));
  const dye = structureFrame(img((x, y) => plane.map(c => 255 * c[y * W + x])));
  ok(dye.light.strongEdges >= 50 && dye.light.fringeEdges <= 0.1 * dye.light.strongEdges && dye.light.fringe === null, `dye pools, no lens: ${dye.light.fringeEdges} of ${dye.light.strongEdges} strong edges fit to show a fringe (a tenth at most), so none is read`);
  ok(/not read: \d+ of \d+ strong edges/.test(line(dye)), 'the dye pools\' line says how many edges qualified');
  ok(/on 26\d of 26\d strong edges: none to speak of/.test(line(hexF)), `the plain honeycomb: ${line(hexF).slice(20)}`);
  const lensAt = k => structureFrame(img((x, y) => [k, 1, 2 - k].map(z => (wallDist(hex, W / 2 + (x - W / 2) / z, H / 2 + (y - H / 2) / z) < 4 ? 235 : 12))));
  const lens = lensAt(1.0075), small = lensAt(1.003);
  ok(F(lens).fringe.kind === 'lens' && F(small).fringe.kind === 'lens', `a lens's fringe, 1.5% and 0.6% apart: ${f2(F(lens).fringe.radialPx)} and ${f2(F(small).fringe.radialPx)} px outward, ${f2(F(small).fringe.agree)} of the edges agreeing: read as a lens's`);
  // Red printed 1.5 px right and blue 1.5 px left all over the frame.
  const off = structureFrame(img((x, y) => [-1.5, 0, 1.5].map(dx => (wallDist(hex, x + dx, y) < 4 ? 235 : 12))));
  const pl = F(off).fringe.planes;
  ok(F(off).fringe.kind === 'planes' && Math.abs(pl.x - 3) < 0.6 && Math.abs(pl.y) < 0.3 && /not a lens/.test(line(off)), `planes 3 px out of register: read ${f2(pl.x)} px across, ${f2(pl.y)} down, ${f2(pl.lens)} outward (3, 0, 0), and "not a lens"`);
  ok(/not read as a lens's: the source is compressed \(blockiness 1\.40/.test(line(lens, { compressed: 'blockiness 1.40 on 8 px grid' })), 'the same fringe on a source the footage check finds compressed is not put down to a lens');
  ok(/none to speak of/.test(line(hexF, { compressed: 'blockiness 1.40 on 8 px grid' })), 'a compressed source with no fringe still says none');
}

// ─── edge profiles ───────────────────────────────────────────────────────────
{
  // The blur's fast paths against the plain sum they replaced, to the bit.
  const w = 61, h = 47, r = rng(8), I = Float32Array.from({ length: w * h }, () => r());
  for (const sg of [0.7, 2, 9, 25]) {
    const R = Math.ceil(3 * sg), k = new Float32Array(2 * R + 1), tmp = new Float32Array(w * h), out = new Float32Array(w * h); let sum = 0;
    for (let i = -R; i <= R; i++) sum += k[i + R] = Math.exp(-(i * i) / (2 * sg * sg));
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -R; i <= R; i++) s += k[i + R] * I[y * w + Math.min(w - 1, Math.max(0, x + i))]; tmp[y * w + x] = s; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -R; i <= R; i++) s += k[i + R] * tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x]; out[y * w + x] = s; }
    ok(blur(I, w, h, sg).every((v, i) => v === out[i]), `blur σ ${sg}: the same to the bit as the plain sum`);
  }
}
{
  const n = 41, c = 20, g = (x, s) => Math.exp(-(x * x) / (2 * s * s));
  const step = classifyProfile(Array.from({ length: n }, (_, i) => 0.2 + 0.6 / (1 + Math.exp(-(i - c) / 1.5))));
  ok(step?.type === 'step' && Math.abs(step.width - 6.6) < 1.2, `step (logistic, scale 1.5): ${step?.type}, 10–90% rise ${f2(step?.width)} (6.6)`);
  const line = classifyProfile(Array.from({ length: n }, (_, i) => 0.1 + 0.7 * g(i - c, 2)));
  ok(line?.type === 'line' && Math.abs(line.width - 4.7) < 1, `line (Gaussian σ 2): ${line?.type}, width at half height ${f2(line?.width)} (4.7)`);
  const dbl = classifyProfile(Array.from({ length: n }, (_, i) => 0.1 + 0.7 * (g(i - c - 4, 1.2) + g(i - c + 4, 1.2))));
  ok(dbl?.type === 'double' && dbl.gap === 8, `double line (two walls 8 apart): ${dbl?.type}, gap ${dbl?.gap}`);
  const halo = classifyProfile(Array.from({ length: n }, (_, i) => 0.4 + 0.5 * g(i - c, 1.5) - 0.25 * (g(i - c - 5, 1.5) + g(i - c + 5, 1.5))));
  ok(halo?.type === 'halo', `line with dark fringes either side: ${halo?.type} (halo)`);
  ok(classifyProfile(Array.from({ length: n }, () => 0.5)) === null, 'flat profile: not classed');
}
{
  const plain = structureFrame(foam(hex, { wall: 4 })), dbl = structureFrame(foam(hex, { wall: 12, double: true }));
  ok(plain.edges.types.line > 0.6, `thin bright walls: ${f2(plain.edges.types.line)} of profiles read as lines (over 0.6)`);
  ok(dbl.edges.types.double > 0.5, `double walls (two bright lines, a dark gap): ${f2(dbl.edges.types.double)} read as double lines (over 0.5)`);
}

// ─── specks ──────────────────────────────────────────────────────────────────
{
  const r = rng(5), discs = [];
  const place = (cnt, d) => { let tries = 0; while (cnt && tries++ < 20000) { const x = 20 + r() * (W - 40), y = 20 + r() * (H - 40); if (discs.every(q => Math.hypot(q.x - x, q.y - y) > (q.d + d) / 2 + 6)) { discs.push({ x, y, d }); cnt--; } } };
  place(10, 24); place(20, 10); place(40, 4);
  const sp = structureFrame(img((x, y) => { for (const q of discs) { const e = Math.hypot(q.x - x, q.y - y) - q.d / 2; if (e < 0.5) return Array(3).fill(100 + 140 * Math.min(1, 0.5 - e)); } return [100, 100, 100]; })).specks;
  const band = (lo, hi) => Object.entries(sp.bands).filter(([b]) => { const m = /([\d.]+)–([\d.]+)%/.exec(b); return m && +m[1] >= lo && +m[2] <= hi; }).reduce((s, [, v]) => s + v, 0);
  ok(Math.abs(sp.n - 70) <= 10, `70 planted specks: ${sp.n} found (60 to 80)`);
  ok(Math.abs(band(0.5, 1) - 40) <= 8, `40 of 4 px (0.6%): ${band(0.5, 1)} in 0.5–1%`);
  ok(Math.abs(band(1, 2) - 20) <= 5, `20 of 10 px (1.6%): ${band(1, 2)} in 1–2%`);
  ok(Math.abs(band(2, 4) - 10) <= 3, `10 of 24 px (3.8%): ${band(2, 4)} in 2–4%`);
  const dotsAt = pts => structureFrame(img((x, y) => (pts.some(([a, b]) => Math.hypot(a - x, b - y) < 2.5) ? [230, 230, 230] : [40, 40, 40]))).specks;
  const ring = dotsAt(Array.from({ length: 24 }, (_, i) => [W / 2 + 150 * Math.cos(i / 24 * 2 * Math.PI), H / 2 + 150 * Math.sin(i / 24 * 2 * Math.PI)]));
  const rr = rng(9), pts = Array.from({ length: 60 }, () => [20 + rr() * (W - 40), 20 + rr() * (H - 40)]), random = dotsAt(pts);
  // The planted points' own ratio (this draw happens to sit at 0.85), so the
  // read is held to the truth of the draw, not to the 1 of an endless one.
  const truth = pts.map(a => Math.min(...pts.filter(b => b !== a).map(b => Math.hypot(a[0] - b[0], a[1] - b[1])))).reduce((t, v) => t + v, 0) / pts.length / (0.5 / Math.sqrt(pts.length / (W * H)));
  const lattice = dotsAt(Array.from({ length: 48 }, (_, i) => [40 + (i % 8) * 80, 40 + Math.floor(i / 8) * 80]));
  ok(ring.chain > 0.8, `24 dots on a ring: ${f2(ring.chain)} in chains (over 0.8)`);
  ok(random.chain < 0.35 && Math.abs(random.clarkEvans - truth) < 0.1, `60 dots at random: ${f2(random.chain)} in chains, Clark–Evans ${f2(random.clarkEvans)} (under 0.35; the draw's own ${f2(truth)})`);
  ok(lattice.clarkEvans > 1.6, `48 dots on a square lattice: Clark–Evans ${f2(lattice.clarkEvans)} (even: about 2 for a lattice this sparse)`);
}

// ─── counts by area, and the width a still is read at (R-52, R-51) ───────────
{
  // One field of dots, whole and as a quarter of it at the same pixel scale:
  // the counts differ by the area, the density does not.
  const r = rng(15), dots = [];
  while (dots.length < 160) { const q = [6 + r() * (W - 12), 6 + r() * (H - 12)]; if (dots.every(d => Math.hypot(d[0] - q[0], d[1] - q[1]) > 16)) dots.push(q); }
  const field = (x, y) => { let v = 40; for (const [a, b] of dots) { const e = 2.9 - Math.hypot(a - x, b - y); if (e > 0) v = Math.max(v, 40 + 215 * Math.min(1, e)); } return [v, v, v]; };
  const whole = structureFrame(img(field)), tile = structureFrame(img(field, W / 2, H / 2)), ratio = (a, b) => a / b;
  ok(ratio(whole.specks.n, tile.specks.n) > 3 && Math.abs(ratio(whole.specks.perMp, tile.specks.perMp) - 1) < 0.25, `the same dots, whole and a quarter: ${whole.specks.n} and ${tile.specks.n} specks a frame, ${whole.specks.perMp.toFixed(0)} and ${tile.specks.perMp.toFixed(0)} a megapixel (within a quarter)`);
  ok(ratio(whole.light.speculars, tile.light.speculars) > 3 && Math.abs(ratio(whole.light.specularsPerMp, tile.light.specularsPerMp) - 1) < 0.25, `and as highlights: ${whole.light.speculars} and ${tile.light.speculars} a frame, ${whole.light.specularsPerMp.toFixed(0)} and ${tile.light.specularsPerMp.toFixed(0)} a megapixel`);
  ok(/\*\*specks\*\*: \d+ a frame \(\d+ bright; \d+ a megapixel read\)/.test(structureLines(structureSummary([whole])).join('\n')), 'the summary prints specks a megapixel beside the count');

  // A still 1280 wide with 120 white points 2 px across, and one hard edge:
  // at 640 most of the points sink under the bars and the edge is no sharper
  // than a pixel of 640.
  const w2 = 1280, h2 = 720, pts = [], px = Buffer.alloc(w2 * h2 * 3, 70);
  for (let y = 0; y < h2; y++) for (let x = 900; x < w2; x++) px.fill(150, (y * w2 + x) * 3, (y * w2 + x) * 3 + 3);
  while (pts.length < 120) { const q = [21 + 2 * Math.floor(r() * 420), 21 + 2 * Math.floor(r() * 335)]; if (pts.every(d => Math.hypot(d[0] - q[0], d[1] - q[1]) > 24)) pts.push(q); }
  for (const [a, b] of pts) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px.fill(255, ((b + j) * w2 + a + i) * 3, ((b + j) * w2 + a + i) * 3 + 3);
  const at = workWidth => structureRead([{ px, W: w2, H: h2 }], workWidth ? { workWidth } : {}), low = at(), full = at(w2);
  ok(low.size === '640x360' && full.size === '1280x720', `a 1280 still is read at ${low.size}, and at ${full.size} when asked`);
  ok(Math.abs(full.light.speculars - 120) <= 6 && low.light.speculars < 60, `its 120 points of 2 px: ${low.light.speculars} highlights at 640, ${full.light.speculars} at 1280`);
  // A point a pixel or two across is level over its middle pixels: taken as an
  // extremum at each, these read 212. (A few sit where the ground's regions
  // meet and go with the junctions, hence the lower bound.)
  ok(full.specks.n >= 100 && full.specks.n <= 122, `and ${full.specks.n} specks at 1280, each counted once (100 to 122)`);
  ok(full.edges.width < 0.7 * low.edges.width, `edge width ${f2(low.edges.width)}% of the width at 640, ${f2(full.edges.width)}% at 1280 (hard edges: under 0.7 of it)`);
  ok(/scaled from 1280 wide .*--work-width 1280/.test(low.lines.join('\n')) && !/scaled from/.test(full.lines.join('\n')), 'the summary says when a still was scaled down, and which flag reads it whole');
}

// ─── the light on edges that are no cell's (R-18), and the range (R-54, R-61) ─
{
  // Bright lines wandering over grey, and over shading: their true share of
  // the light over their share of the area is known from the drawing.
  for (const [name, seed, shade] of [['on grey', 1, false], ['on grey, another draw', 2, false], ['on shading', 1, true]]) {
    const r = rng(seed), on = new Uint8Array(W * H);
    for (let k = 0; k < 14; k++) { let x = r() * W, y = r() * H, a = r() * 6.28; for (let i = 0; i < 500; i++) { a += (r() - 0.5) * 0.12; x += Math.cos(a); y += Math.sin(a); for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const X = Math.round(x + dx), Y = Math.round(y + dy); if (X >= 0 && Y >= 0 && X < W && Y < H) on[Y * W + X] = 1; } } }
    const at = (x, y) => (on[y * W + x] ? 235 : shade ? 90 + 60 * Math.sin(x / 70) * Math.cos(y / 90) : 90);
    let sl = 0, n = 0, sa = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = at(x, y); sa += v; if (on[y * W + x]) { sl += v; n++; } }
    const fr = structureFrame(img((x, y) => Array(3).fill(at(x, y)))), truth = (sl / sa) / (n / (W * H));
    ok(!fr.cells.tiling && fr.light.edgeLight > 1.5 && fr.light.edgeLight < truth, `bright lines ${name}, no tiling: the strong edges hold ${f2(fr.light.edgeLight)}× their share (over 1.5; the lines alone ${f2(truth)}; 0.86 to 1.24 on the segmentation's borders)`);
  }
  // One scene of light, even from nothing to twice white, through three ends.
  const scene = curve => { const px = Buffer.alloc(400 * 300 * 3); for (let p = 0; p < 400 * 300; p++) px.fill(Math.round(255 * Math.min(1, Math.max(0, curve(2 * (p % 400) / 399)))), p * 3, p * 3 + 3); return toneRead(px, 400, 300); };
  const hard = scene(v => v), film = scene(v => 1 - Math.exp(-2 * v)), dim = scene(v => 0.4 * v);
  ok(hard.top === 'hard' && Math.abs(hard.clip255[0] - 0.5) < 0.01, `light cut off at white: ${hard.top}, ${f2(hard.clip255[0])} at 255 (half)`);
  ok(film.top === 'shoulder' && film.clip255[0] < 0.01, `the same light through a film's shoulder: ${film.top}, ${f2(film.clip255[0])} at 255`);
  ok(dim.top === 'under' && dim.clip255.every(v => v === 0), `the same light underexposed: ${dim.top}`);
  const one = Buffer.alloc(3000); for (let p = 0; p < 1000; p++) { one[p * 3] = p < 300 ? 255 : 100; one[p * 3 + 1] = p < 200 ? 0 : 100; one[p * 3 + 2] = 100; }
  const sp = toneRead(one, 1000, 1);
  ok(sp.clip255.join() === '0.3,0,0' && sp.clip0.join() === '0,0.2,0', `red at 255 in 0.3 of a picture, green at 0 in 0.2: read ${sp.clip255.join(', ')} and ${sp.clip0.join(', ')}`);
  // 2.0 stops: middle grey 118 is 0.18 of white in linear light, 232 is 0.81.
  const st = Buffer.alloc(3000, 118); st.fill(232, 0, 30);
  ok(Math.abs(toneRead(st, 1000, 1).stops - 2.13) < 0.05, `highlights at 232 over 118: ${f2(toneRead(st, 1000, 1).stops)} stops (2.13)`);

  // Files whose facts are written in by hand.
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, 'latin1'); d.copy(o, 8); return o; };
  const ihdr = bits => { const d = Buffer.alloc(13); d.writeUInt32BE(8, 0); d.writeUInt32BE(8, 4); d[8] = bits; d[9] = 2; return chunk('IHDR', d); };
  const png = (bits, ...c) => Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ihdr(bits), ...c, chunk('IDAT', Buffer.alloc(4))]);
  const icc = name => { const t = Buffer.from(name, 'utf16le').swap16(), b = Buffer.alloc(144 + 28 + t.length); b.writeUInt32BE(1, 128); b.write('desc', 132, 'latin1'); b.writeUInt32BE(144, 136); b.write('mluc', 144, 'latin1'); b.writeUInt32BE(1, 152); b.writeUInt32BE(12, 156); b.writeUInt32BE(t.length, 164); b.writeUInt32BE(28, 168); t.copy(b, 172); return b; };
  const app = (m, d) => { const o = Buffer.alloc(4); o[0] = 0xff; o[1] = m; o.writeUInt16BE(d.length + 2, 2); return Buffer.concat([o, d]); };
  const jpg = (...c) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...c, app(0xc0, Buffer.from([8, 0, 8, 0, 8, 3])), Buffer.from([0xff, 0xda, 0, 2])]);
  const p3 = Buffer.concat([Buffer.from('p\0\0', 'latin1'), zlib.deflateSync(icc('Display P3'))]), iccApp = Buffer.concat([Buffer.from('ICC_PROFILE\0\x01\x01', 'latin1'), icc('sRGB IEC61966-2.1')]);
  const a = containerFacts(png(8, chunk('sRGB', Buffer.from([0])))), b = containerFacts(png(16, chunk('iCCP', p3))), c = containerFacts(png(16, chunk('cICP', Buffer.from([9, 16, 0, 1])))), d = containerFacts(jpg(app(0xe2, iccApp))), e = containerFacts(jpg(app(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0 hdrgm:Version="1.0"')))), n = containerFacts(jpg());
  ok(a.bits === 8 && a.space === 'sRGB' && !a.hdr && !a.wide, 'an 8-bit sRGB PNG: 8 bits, sRGB, no HDR');
  ok(b.bits === 16 && b.profile === 'Display P3' && b.wide && !b.hdr, `a 16-bit PNG with a Display P3 profile: ${b.bits} bits, "${b.profile}", wide`);
  ok(c.transfer === 'PQ' && c.space === 'BT.2020' && c.hdr, `a PNG tagged BT.2020 PQ: ${c.space}, ${c.transfer}`);
  ok(d.bits === 8 && d.profile === 'sRGB IEC61966-2.1' && !d.wide && !d.gainMap, `a JPEG with an sRGB profile: "${d.profile}"`);
  ok(e.gainMap && e.hdr && !n.gainMap && n.space === null && n.profile === null, 'a JPEG with a gain map says so; a bare one names no colour space');
  const v = containerFacts(null, 'Stream #0:0: Video: av1 (Main), yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67), 8x8, 25 fps');
  ok(v.bits === 10 && v.transfer === 'HLG' && v.wide, `ffmpeg's own words for a 10-bit HLG still: ${v.bits} bits, ${v.transfer}`);
  ok(containerFacts(null, 'Video: hevc, p010le(tv), 8x8').bits === 10 && containerFacts(null, 'Video: png, rgb48be(pc), 8x8').bits === 16 && containerFacts(null, 'Video: h264 (High), yuv420p(tv, bt709), 8x8').bits === 8, 'p010, rgb48 and yuv420p: 10, 16 and 8 bits');
  ok(/8 bits a channel, sRGB; nothing is held above white, and the picture clips hard/.test(containerLine(a, hard)) && !/above white/.test(containerLine(c, hard)), 'the hard ceiling is flagged for the 8-bit sRGB file and not for the PQ one');
}

// ─── a round dish in a black frame (47q-2) ──────────────────────────────────
{
  // The same light honeycomb, whole and seen through a disc in a black frame,
  // once whole and once cut by the frame's top and bottom, with a bright glass
  // rim. Read as a full frame, the black corners are a fifth to a half of it.
  const px = (fn, w = W, h = H) => { const b = Buffer.alloc(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(fn(x, y), (y * w + x) * 3); return { px: b, W: w, H: h }; };
  const seedsD = hexSeeds(64), scene = (x, y) => (wallDist(seedsD, x, y) < 4 ? INK : LIGHT);
  const through = (cx, cy, r) => px((x, y) => { const d = Math.hypot(x - cx, y - cy); return d > r ? [2, 2, 2] : d > r - 3 ? [250, 180, 160] : scene(x, y); });
  const open = structureRead([px(scene)]), dish = structureRead([through(320, 240, 215)]), cut = structureRead([through(330, 236, 290)]);
  ok(open.dish === undefined && !/round dish/.test(open.lines.join('\n')), 'the honeycomb filling the frame: no dish');
  for (const [name, s, r] of [['whole', dish, 215], ['cut by the top and bottom', cut, 290]]) {
    ok(s.dish && Math.abs(s.dish.across * W - 2 * 0.97 * r) < 6 && /round dish in a black frame/.test(s.lines.join('\n')), `a dish ${name}: found, ${f2(s.dish?.across * W)} px across less its rim (${f2(2 * 0.97 * r)})`);
    ok(s.cells.tiling === 1 && Math.abs(s.cells.diam / open.cells.diam - 1) < 0.05 && s.cells.mu2 < 0.3, `its cells: ${f2(s.cells.diam)}% across, μ2 ${f2(s.cells.mu2)} (the open frame's ${f2(open.cells.diam)} and ${f2(open.cells.mu2)})`);
    ok(Math.abs(s.light.darkField - open.light.darkField) < 0.08 && Math.abs(s.cells.borderShare - open.cells.borderShare) < 0.06, `dark-field index ${f2(s.light.darkField)}, borders ${f2(s.cells.borderShare)} of the picture (${f2(open.light.darkField)} and ${f2(open.cells.borderShare)})`);
    ok(s.light.speculars <= 2 && s.specks.n <= open.specks.n + 6, `nothing of the rim counted: ${s.light.speculars} highlights, ${s.specks.n} specks (${open.specks.n} in the open frame)`);
  }
  // Pictures on black that are not discs keep the whole frame.
  const balls = (list, ring = 0) => toWork(px((x, y) => { const q = list.find(([a, b, r]) => Math.hypot(a - x, b - y) < r); return q && (!ring || Math.hypot(q[0] - x, q[1] - y) > q[2] - ring) ? [220, 220, 220] : [3, 3, 3]; }).px, W, H);
  for (const [name, i] of [['three lit balls on black', balls([[150, 240, 110], [400, 150, 90], [480, 350, 100]])], ['one great ring on black', balls([[320, 240, 200]], 8)], ['a raft of bubbles on black', balls(hexSeeds(60).filter(([x, y]) => x > 60 && y > 60 && x < 580 && y < 420).map(([x, y]) => [x, y, 27]), 6)],
    ['an oval', toWork(px((x, y) => (((x - 320) / 280) ** 2 + ((y - 240) / 200) ** 2 < 1 ? [200, 150, 90] : [3, 3, 3])).px, W, H)]]) ok(findDisc(i) === null, `${name}: no dish`);
}

// ─── many specks: the grid against the pair loops it replaced ────────────────
// An emailed review of 0.3.9 found the read at full CPU for one to three
// minutes on ten-second clips of crisp footage: the suppression and the
// nearest-neighbour loops held every speck against every other, and such
// footage holds thousands to tens of thousands of extrema across the octaves.
// Here 15,000 made specks (some in clusters, so suppression has work, some
// in ties, so the order matters) go through the grid; the old loops, kept
// below as the reference, are run on a slice small enough to be quick and on
// the whole set once, to show the answer is the same, not near.
{
  const w = 640, h = 360, r = rng(77), made = (() => {
    const s = [];
    for (let i = 0; i < 15000; i++) {
      const cl = i % 5 === 0 && s.length, base = cl ? s[Math.floor(r() * s.length)] : null;
      s.push({ x: Math.round(base ? base.x + (r() - 0.5) * 6 : r() * (w - 1)), y: Math.round(base ? base.y + (r() - 0.5) * 6 : r() * (h - 1)),
        d: [0.31, 0.44, 0.62, 0.88, 1.25, 1.77, 2.5][Math.floor(r() * 7)], bright: r() < 0.7, v: Math.round(r() * 50) / 50 });
    }
    return s.map(p => ({ ...p, x: Math.max(0, Math.min(w - 1, p.x)), y: Math.max(0, Math.min(h - 1, p.y)) }));
  })(), mk = () => made.map(p => ({ ...p }));
  const oldSuppress = sp => { sp.sort((a, b) => b.v - a.v); for (let i = 0; i < sp.length; i++) { const a = sp[i], ra = (a.d / 100) * w / 2; for (let j = 0; j < i; j++) { const b = sp[j]; if (b.drop || b.bright !== a.bright) continue; if (Math.hypot(a.x - b.x, a.y - b.y) < Math.max(ra, (b.d / 100) * w / 2)) { a.drop = true; break; } } } return sp; };
  const oldNeighbours = small => {
    const nn = []; let chained = 0;
    for (const a of small) {
      let d1 = Infinity, d2 = Infinity, b1 = null, b2 = null;
      for (const b of small) { if (a === b) continue; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = b; } else if (d < d2) { d2 = d; b2 = b; } }
      nn.push(d1);
      if (b2 && d2 < 1.5 * d1) { const ang = Math.acos(Math.max(-1, Math.min(1, ((b1.x - a.x) * (b2.x - a.x) + (b1.y - a.y) * (b2.y - a.y)) / (d1 * d2)))); if (ang > (140 * Math.PI) / 180) chained++; }
    }
    return { clarkEvans: nn.reduce((t, v) => t + v, 0) / nn.length / (0.5 / Math.sqrt(small.length / (w * h))), chain: chained / small.length };
  };
  const clock = startClock();
  const t0 = performance.now();
  const kept = suppressSpecks(mk(), w).filter(s => !s.drop), small = kept.filter(s => s.d < 2);
  const nb = speckNeighbours(small, w, h);
  const ms = performance.now() - t0;
  const load = clock.stop();
  ok(load.scale(ms) < 500, `15,000 specks: suppression and Clark–Evans in ${clockLine(Math.round(ms), ' ms', load)} (under 500 on this machine quiet; the pair loops grow as the square)`);
  const t1 = performance.now();
  const keptOld = oldSuppress(mk()).filter(s => !s.drop), smallOld = keptOld.filter(s => s.d < 2), nbOld = oldNeighbours(smallOld);
  const msOld = performance.now() - t1;
  const same = kept.length === keptOld.length && kept.every((s, i) => s.x === keptOld[i].x && s.y === keptOld[i].y && s.d === keptOld[i].d && s.bright === keptOld[i].bright);
  ok(same && kept.length < 15000, `15,000 specks: the grid keeps the same ${kept.length} as the pair loop, in the same order (the pair loop took ${(msOld / 1000).toFixed(1)} s)`);
  ok(nb.clarkEvans === nbOld.clarkEvans && nb.chain === nbOld.chain, `15,000 specks: Clark–Evans ${nb.clarkEvans.toFixed(4)} and chains ${nb.chain.toFixed(4)}, equal to the pair loop's ${nbOld.clarkEvans.toFixed(4)} and ${nbOld.chain.toFixed(4)}`);
  // Sparse dots, where the rings must widen several times to find two
  // neighbours: a lattice of 12 and three at random, against the pair loop.
  for (const [name, pts] of [['12 on a lattice', Array.from({ length: 12 }, (_, i) => ({ x: 40 + (i % 4) * 180, y: 40 + Math.floor(i / 4) * 140 }))], ['9 at random', Array.from({ length: 9 }, () => ({ x: Math.floor(r() * w), y: Math.floor(r() * h) }))]]) {
    const a = speckNeighbours(pts, w, h), b = oldNeighbours(pts);
    ok(a.clarkEvans === b.clarkEvans && a.chain === b.chain, `${name}: Clark–Evans ${f2(a.clarkEvans)}, chains ${f2(a.chain)}, equal to the pair loop's`);
  }
}

// ─── focus layers ────────────────────────────────────────────────────────────
const texture = (seed, w = W, h = H) => { const r = rng(seed), L = new Float32Array(w * h); for (let k = 0; k < 900; k++) { const x0 = r() * w, y0 = r() * h, len = 10 + r() * 40, a = r() * Math.PI, v = r() < 0.5 ? 0.9 : 0.05; for (let t = 0; t < len; t++) { const x = Math.round(x0 + t * Math.cos(a)), y = Math.round(y0 + t * Math.sin(a)); if (x >= 0 && y >= 0 && x < w && y < h) L[y * w + x] = v; } } return L; };
{
  const T = texture(21).map(v => v || 0.4), Tb = blur(T, W, H, 4);
  const half = img((x, y) => Array(3).fill(255 * (x < W / 2 ? T : Tb)[y * W + x])), all = img((x, y) => Array(3).fill(255 * T[y * W + x]));
  const two = sharpnessLayers([half]), one = sharpnessLayers([all]);
  const soft = two?.layers?.[two.layers.length - 1];
  ok(two?.count === 2, `half sharp, half blurred by 4: ${two?.count} focus layers (2)`);
  ok(two?.count === 2 && Math.abs(two.layers[0].share - 0.5) < 0.15 && soft.blurPx > 2.5 && soft.blurPx < 6, `the two layers: ${two?.layers.map(l => `${f2(l.share)} at ${f2(l.blurPx)} px`).join(', ')} (about half each, the soft one at 2.5 to 6 px)`);
  ok(one?.count === 1 && one.sharpShare > 0.8, `all sharp: ${one?.count} layer, ${f2(one?.sharpShare)} sharp`);
}

// ─── the illustrated index ───────────────────────────────────────────────────
{
  const drawn = structureFrame(foam(hex, { dark: false, wall: 6 }));
  const r = rng(13), vs = randSeeds(90, 17), T = texture(31);
  const photo = structureFrame(img((x, y) => {
    const d = wallDist(vs, x, y), n = (r() - 0.5) * 30, g = 40 * Math.sin(x / 23) * Math.cos(y / 17);
    if (d < 5) return (d < 2.5 ? PINK : BLUE).map(v => v + n);
    const t = T[y * W + x];
    return t ? [t * 255 + n, t * 255 + n, t * 255 + n] : [20 + g + n, 40 + g + n, 90 + g + n];
  }));
  const iD = structureSummary([drawn]).illustrated, iP = structureSummary([photo]).illustrated;
  ok(iD.index > 0.6, `drawn (flat fills, one line width, one size, no specks): illustrated ${f2(iD.index)} (over 0.6)`);
  ok(Object.values(iD.parts).every(v => v != null && v > 0.5), `drawn: every part at the drawn end (${Object.entries(iD.parts).map(([k, v]) => `${k} ${f2(v)}`).join(', ')})`);
  ok(iP.index < 0.35, `photographic (shading, grain, specks of every size, colour by structure, cells of many sizes): illustrated ${f2(iP.index)} (under 0.35)`);
  ok(illustrated({ flatShare: null, lineCv: null, diamCv: 0.1, bandsHeld: null, specks: null, hueTv: null }).index === null, 'too few parts measured: no index');
}

// ─── motion layers ───────────────────────────────────────────────────────────
{
  const w = 160, h = 120, rate = 10, base = texture(41, 480, 360), far = blur(base, 480, 360, 1.5), near = texture(43, 480, 360);
  const at = (I, x, y) => { x = ((x % 480) + 480) % 480; y = ((y % 360) + 360) % 360; const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, x1 = (x0 + 1) % 480, y1 = (y0 + 1) % 360; return I[y0 * 480 + x0] * (1 - fx) * (1 - fy) + I[y0 * 480 + x1] * fx * (1 - fy) + I[y1 * 480 + x0] * (1 - fx) * fy + I[y1 * 480 + x1] * fx * fy; };
  const clip = (n, pos) => Array.from({ length: n }, (_, k) => { const d = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = Math.round(255 * Math.min(1, Math.max(0, pos(k, x, y)))); return { w, h, d }; });
  const bgv = v => v || 0.35;
  // Near patches (a checker of 40-px squares) at 2.5 px a frame, the far layer at 1.
  const par = motionLayers(clip(40, (k, x, y) => ((Math.floor(x / 40) + Math.floor(y / 40)) % 2 ? bgv(at(near, x + 2.5 * k + 100, y + 50)) : bgv(at(far, x + 1 * k, y)))), { rate });
  ok(par?.kind === 'glide with parallax', `glide, near layer 2.5× the far: ${par?.kind}`);
  ok(par?.parallax > 1.9 && par?.parallax < 3.1, `parallax speed ratio ${f2(par?.parallax)} (2.5)`);
  const tilt = motionLayers(clip(40, (k, x, y) => bgv(at(base, x + (0.6 + 1.6 * y / h) * k, y))), { rate });
  ok(tilt?.kind?.startsWith('glide'), `glide over a tilted scene (speed 0.6 to 2.2 px a frame down the frame, shear as much as turn): ${tilt?.kind} (a glide, not a turn)`);
  const om = 0.02;
  const turn = motionLayers(clip(40, (k, x, y) => { const c = Math.cos(om * k), s = Math.sin(om * k), dx = x - w / 2, dy = y - h / 2; return bgv(at(base, 240 + c * dx + s * dy, 180 - s * dx + c * dy)); }), { rate });
  ok(turn?.kind === 'turn', `a turn of 0.02 rad a frame: ${turn?.kind}`);
  ok(turn?.period > 26 && turn?.period < 37 && turn?.sense === 'clockwise', `its period ${f2(turn?.period)} s (31.4) and sense ${turn?.sense} (clockwise on screen)`);
  ok(turn?.centre && Math.abs(turn.centre[0] - 0.5) < 0.1 && Math.abs(turn.centre[1] - 0.5) < 0.1, `its centre (${turn?.centre?.map(f2).join(', ')}) (0.5, 0.5)`);
  const r = rng(3), still = motionLayers(clip(30, (k, x, y) => bgv(at(base, x, y)) + (r() - 0.5) * 0.01), { rate });
  ok(still?.kind === 'still' && still.pairs >= 25 && still.shares.still === 1, `a still frame with grain: ${still?.kind}, ${still?.pairs} pairs all still (25 or more)`);
}

// ─── through the watch ───────────────────────────────────────────────────────
{
  const ff = process.env.FFMPEG || 'ffmpeg';
  if (spawnSync(ff, ['-version'], { stdio: 'ignore' }).status !== 0) ok(false, 'ffmpeg is needed for the watch run');
  else {
    const { watchVideo } = await import('./watch.mjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'structure-')), film = path.join(dir, 'foam.mp4');
    const fw = 480, fh = 360, frames = [];
    // A random foam, not a honeycomb: a lattice drifting one pixel a frame
    // matches itself a period away as well as one pixel away, and the flow
    // read took the period (16 px) on the first try of this test.
    const foamSeeds = Array.from({ length: 60 }, (_, i) => { const r = rng(100 + i); return [r() * (fw + 60) - 30, r() * (fh + 60) - 30]; });
    let firstPx = null;
    for (let k = 0; k < 30; k++) { const seeds = foamSeeds.map(([x, y]) => [x + k, y]), px = Buffer.alloc(fw * fh * 3); for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const d = wallDist(seeds, x, y), v = d < 3 ? 235 : 15; px.fill(v, (y * fw + x) * 3, (y * fw + x) * 3 + 3); } frames.push(px); firstPx ??= px; }
    const enc = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${fw}x${fh}`, '-r', '10', '-i', 'pipe:0', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '12', film], { input: Buffer.concat(frames) });
    if (enc.status !== 0) ok(false, `encode the foam clip: ${enc.stderr}`);
    else {
      const out = path.join(dir, 'out'), r = await watchVideo(film, { out, rate: 10, frames: 6, quiet: true, report: false });
      const st = r.design.structure, md = fs.readFileSync(path.join(out, 'summary.md'), 'utf8'), dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
      // The same count as the read of its first frame straight from the
      // pixels (the honeycomb tests above hold that read to the truth), give
      // or take what the drift and the codec move.
      const exp = structureFrame(toWork(firstPx, fw, fh)).cells.whole;
      ok(Math.abs(st?.cells?.whole - exp) <= Math.max(3, 0.1 * exp), `watchVideo on a drifting foam: ${st?.cells?.whole} whole cells in the structure read (about ${exp})`);
      ok(/## Structure and light/.test(md) && /\*\*cells\*\*: \d+ whole/.test(md) && /illustrated index\*\* \d\.\d\d/.test(md), 'summary.md carries the structure and light section, with numbers');
      ok(dj.structure?.cells?.whole === st.cells.whole, 'design.json carries the structure read (for a later --vs)');
      ok(st?.cells?.tiling >= 0.5 && /colour by structure/.test(md), `the drifting foam reads as a tiling in ${f2(st?.cells?.tiling)} of the stills, and its summary keeps colour by structure`);
      const png = fs.existsSync(path.join(out, 'structure.png')) ? fs.readFileSync(path.join(out, 'structure.png')) : null;
      ok(png && png.readUInt32BE(16) === fw && png.readUInt32BE(20) === fh, `structure.png (the overlay) written beside the summary at ${png ? `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}` : 'nothing'} (${fw}×${fh})`);
      // 1 px a frame at 10 a second on 480 px: 2.08% of the width a second.
      ok(st?.motion?.kind?.startsWith('glide') && Math.abs(st.motion.speed - 2.08) < 0.5, `the foam drifts one way at one speed: motion ${st?.motion?.kind} at ${f2(st?.motion?.speed)}% of the width a second (2.08)`);
    }
    // A long clip read from an early --from (R-45). Each still was a seek
    // and then a decode to the end of the clip into the pipe: 24 s at 1280
    // by 720 and 30 a second is 720 frames of 2.8 MB, so a still at 7.5 s
    // asked for 1.4 GB, past spawnSync's 1 GB buffer, and came back as
    // nothing. Two stills from 2 s sit at 7.5 s (16.5 s to the end, 1.4 GB)
    // and 18.5 s (5.5 s, 0.5 GB): before the fix one was read, now both.
    {
      const long = path.join(dir, 'long.mp4');
      const mk = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=24', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', long]);
      if (mk.status !== 0) ok(false, `long clip made: ${mk.stderr}`);
      else {
        const rd = readFile(long, { from: 2, stills: 2 });
        ok(rd.stills === 2 && /Read on 2 stills/.test(rd.lines.join('\n')), `a 24 s 1280×720 clip read from 2 s: ${rd.stills} of 2 stills (one still decoded to the clip's end overflowed the pipe)`);
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
    // The test set's footage with no cells (R-16). general-film.mp4, the
    // animated rabbit on grass, read "5 whole cells a frame", "100% of 8
    // junctions three-way, angles 32° from 120°" and borders over 45% of the
    // frame in 0.2.0; the liquid dish good-take.mp4 read 5 cells, 33° off,
    // with "borders" 1.99 of a cell. Neither frame is a tiling.
    const ts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'reelreader', 'testset');
    for (const clip of ['general-film.mp4', 'good-take.mp4']) {
      const rd = readFile(path.join(ts, clip)), txt = rd.lines.join('\n');
      ok(rd.cells.whole >= 3 && rd.cells.tiling < 0.5 && rd.cells.thickOverCell > 0.5, `${clip}: ${rd.cells.whole} regions a still but ${f2(rd.cells.tiling)} of the stills a tiling ("borders" ${f2(rd.cells.thickOverCell)} of a region, angles ${f2(rd.cells.angleDev)}° off 120°)`);
      // The takes are a dish in a black frame (47q-2); the film fills its own.
      ok(clip === 'good-take.mp4' ? Math.abs(rd.dish?.across - 0.709) < 0.02 && rd.light.fringe?.kind !== 'lens' : !rd.dish, `${clip}: ${rd.dish ? `a round dish, ${f2(rd.dish.across)} of the width across (0.71, the disc less its rim), and no lens in its colours` : 'no dish'}`);
      ok(/\*\*cells\*\*: no cell structure/.test(txt) && !/\*\*borders\*\*/.test(txt) && !/border cores|nodes where borders meet/.test(txt), `${clip}: the summary says "no cell structure" and names no borders, cores or nodes`);
    }
  }
}

console.log(`\n${oks} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
