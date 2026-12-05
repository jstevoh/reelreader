#!/usr/bin/env node
/**
 * Cut finding and motion at any sampling rate (PLAN R-121).
 *
 *   node scripts/watchcutratetest.mjs
 *
 * What was reported: a user's batch mixed 15 s clips (read at 10 samples a
 * second) and 10 minute videos (2 a second, or 1 when asked), and the long
 * ones read about a quarter of the cuts on fast edits. The cut finder counted
 * in samples: it judged a sample against the six on each side (0.6 s at 10 a
 * second, 6 s at 1) and allowed no second cut within two samples of the last
 * (2 s at 1 a second), so at one or two samples a second a shot of a second
 * could not be found. Motion is change per sample, so the same footage read
 * faster at a lower rate.
 *
 *   (a) a 36 s film made here of moving colour takes, shots of 4, 1.0, 4,
 *       1.5, 3, 1.0, 3, 1.5, 4, 1.0, 3, 1.5, 4.5 s (twelve cuts): watched at
 *       1, 2, 4 and 10 samples a second, every cut is found, each at the
 *       first sample after it, and nothing else (before R-121, measured on main 2026-12-05: 7 of 12 at one
 *       a second);
 *   (b) design.json carries the rate and motion per second (motion times the
 *       rate, over samples that are no cut, fade or title), whose median on one
 *       steadily moving take is the same within 25% at 2, 4 and 10 samples a
 *       second, where motion per sample differs by about the ratio of rates.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { blobTake } from './watchreadtest.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

const ff = findFfmpeg();
const W = 320, H = 180, FPS = 30;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchcutrate-'));

async function make(file, frames, frame) {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-an', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => p.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}: ${err.trim()}`)))));
  for (let f = 0; f < frames; f++) if (!p.stdin.write(frame(f))) await new Promise(r => p.stdin.once('drain', r));
  p.stdin.end();
  await done;
}

// ─── (a) cuts at 1, 2, 4 and 10 samples a second ────────────────────────────
const LENS = [4, 1.0, 4, 1.5, 3, 1.0, 3, 1.5, 4, 1.0, 3, 1.5, 4.5];
const COLS = [
  [[240, 30, 20], [200, 60, 10]], [[20, 60, 240], [10, 120, 220]], [[30, 220, 40], [120, 230, 20]], [[240, 200, 20], [250, 140, 10]],
  [[200, 20, 200], [140, 30, 230]], [[20, 220, 220], [30, 160, 200]], [[230, 230, 230], [180, 180, 200]], [[250, 120, 160], [200, 90, 60]],
];
const starts = LENS.reduce((a, l) => [...a, a.at(-1) + l], [0]);
const CUTS = starts.slice(1, -1);
const takes = LENS.map((_, i) => blobTake(31 + i, COLS[i % COLS.length], 0.8, W, H));
const film = path.join(dir, 'cuts.mp4');
await make(film, Math.round(starts.at(-1) * FPS), f => {
  const i = starts.findLastIndex(s => f >= Math.round(s * FPS) - 1e-9);
  return takes[Math.min(i, LENS.length - 1)](f - Math.round(starts[i] * FPS));
});
const runs = {};
for (const rate of [1, 2, 4, 10]) {
  const r = await watchVideo(film, { out: path.join(dir, `r${rate}`), rate, quiet: true, liquid: false, faces: false, report: false, metricsOnly: true });
  runs[rate] = r;
  const found = r.cuts.map(k => r.rows[k].t);
  const hit = CUTS.filter(c => found.some(t => t >= c - 1e-6 && t < c + 1 / rate + 1e-6));
  check(`(a) at ${rate} a second: all ${CUTS.length} cuts found, each at the first sample after it, and no other`, hit.length === CUTS.length && found.length === CUTS.length,
    `${hit.length} of ${CUTS.length} found, ${found.length} in all: ${found.map(t => t.toFixed(1)).join(' ')}`);
}

// ─── (b) motion per second ──────────────────────────────────────────────────
{
  const take = blobTake(77, [[240, 200, 20], [20, 120, 240]], 0.5, W, H);
  const steady = path.join(dir, 'steady.mp4');
  await make(steady, 12 * FPS, take);
  const per = {}, raw = {};
  for (const rate of [2, 4, 10]) {
    const r = await watchVideo(steady, { out: path.join(dir, `m${rate}`), rate, quiet: true, liquid: false, faces: false, report: false, metricsOnly: true });
    const dj = JSON.parse(fs.readFileSync(path.join(dir, `m${rate}`, 'design.json'), 'utf8'));
    per[rate] = dj.motionPerSec?.median; raw[rate] = r.motionPerSec?.median / rate;
    check(`(b) at ${rate} a second design.json says the rate`, dj.rate === rate, `${dj.rate}`);
  }
  const v = Object.values(per);
  check('(b) motion per second on one steady take: the same within 25% at 2, 4 and 10 samples a second', v.every(Number.isFinite) && Math.max(...v) / Math.min(...v) <= 1.25,
    `per second ${v.map(x => x?.toFixed(1)).join(', ')}; per sample ${Object.values(raw).map(x => x?.toFixed(2)).join(', ')}`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
