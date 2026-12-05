#!/usr/bin/env node
/**
 * The known-answer reel, read end to end (PLAN R-82, scripts/watchknown.mjs).
 *
 *   node scripts/watchknowntest.mjs            # make, read and grade every clip
 *   node scripts/watchknowntest.mjs --table    # and print the scorecard as Markdown
 *   node scripts/watchknowntest.mjs --only pan-right,cuts
 *   node scripts/watchknowntest.mjs --json grades.json  # every line, for scripts/hfdataset.mjs
 *
 * Each clip of KNOWN_CLIPS is drawn here, encoded with libx264, and read by
 * watchVideo exactly as a user's file is (no flag but the output folder),
 * then every answer the clip carries is graded: the shot count, each cut's
 * time, the dissolve's span, each shot's camera move and its rate, handheld
 * or not, the freeze's span, the number of focus layers, the rise of a
 * brightening light, the flicker of a pulsing one, the strongest hue, the
 * tempo of a click track and whether the cuts sit on it.
 *
 * What is checked:
 *   (a) every answer not marked open is read right, within the tolerance
 *       gradeKnown gives with its reason;
 *   (b) every answer marked open (a read known to miss, with its PLAN id) is
 *       still missed: the day one passes, this fails, so its PLAN item is
 *       marked shipped and its `open` taken off, and the reel grades it from
 *       then on;
 *   (c) the reel is what it says, measured on the encoded files and not on
 *       the plan: the freeze clip's frames repeat exactly through the
 *       freeze (motion between samples there is zero to the codec's
 *       last bit) and move outside it, and the focus pull's re-blur ratio
 *       (watchquality.mjs's blur) rises from its first frame to its last,
 *       so an open answer is a miss of the read and not of the footage.
 *
 * The clips are read in child processes, up to four at once: watchVideo keeps
 * its options in one module-wide object, so two reads in one process would
 * share them. About two minutes on four cores.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KNOWN_CLIPS, KNOWN_W, KNOWN_H, makeClip, gradeKnown, knownTable } from './watchknown.mjs';
import { findFfmpeg } from './watch.mjs';
import { blurRatio } from './watchquality.mjs';

const HERE = fileURLToPath(import.meta.url);
const args = process.argv.slice(2);

// ─── a child: make one clip, read it, write the parts the grade needs ─────────
if (args[0] === '--one') {
  const [, name, dir] = args;
  const { watchVideo } = await import('./watch.mjs');
  const clip = KNOWN_CLIPS.find(c => c.name === name);
  const file = path.join(dir, `${name}.mp4`), out = path.join(dir, `out-${name}`);
  const t0 = Date.now();
  await makeClip(clip, file, { ff: findFfmpeg() });
  const t1 = Date.now();
  const r = await watchVideo(file, { out, quiet: true });
  const slim = {
    shots: r.shots && { count: r.shots.count, shots: r.shots.shots.map(s => ({ start: s.start, startsWith: s.startsWith })), beat: r.shots.beat, onBeat: r.shots.onBeat },
    camera: r.camera && { shots: r.camera.shots.map(({ move, pan, tilt, zoom, roll, handheld, shake }) => ({ move, pan, tilt, zoom, roll, handheld, shake })) },
    dissolves: (r.dissolves || []).map(v => ({ from: r.rows[v.from]?.t, to: r.rows[v.to]?.t })), freezes: r.freezes, span: r.span,
    rows: r.rows.map(w => ({ t: w.t, lum: w.lum })),
    design: { hues: r.design?.hues, quality: r.design?.quality, structure: { layers: r.design?.structure?.layers } },
    summary: fs.readFileSync(path.join(out, 'summary.md'), 'utf8'),
    seconds: { make: (t1 - t0) / 1000, read: (Date.now() - t1) / 1000 },
  };
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(slim));
  process.exit(0);
}

// ─── the parent ──────────────────────────────────────────────────────────────
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const oi = args.indexOf('--only');
const only = oi >= 0 ? args[oi + 1].split(',') : null;
const clips = KNOWN_CLIPS.filter(c => !only || only.includes(c.name));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchknown-'));
const ff = findFfmpeg();
const t0 = Date.now();

const runOne = name => new Promise(res => {
  const p = spawn(process.execPath, [HERE, '--one', name, dir], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ name, code, err }));
});
const lanes = Math.max(1, Math.min(4, os.cpus().length));
const queue = clips.map(c => c.name), done = [];
await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) done.push(await runOne(queue.shift())); }));

const reads = {};
for (const d of done) {
  const f = path.join(dir, `${d.name}.json`);
  if (d.code === 0 && fs.existsSync(f)) reads[d.name] = JSON.parse(fs.readFileSync(f, 'utf8'));
  else check(`${d.name} made and read`, false, d.err.trim().split('\n').slice(-3).join(' / '));
}

const heldFlicker = reads.held?.design?.quality?.flicker ?? null;
const lines = clips.filter(c => reads[c.name]).flatMap(c => gradeKnown(reads[c.name], c, { heldFlicker, summary: reads[c.name].summary }));

// (a) and (b)
for (const l of lines) {
  const what = `${l.clip}: ${l.aspect} (truth ${l.truth}, read ${l.got}, within ${l.tol})`;
  if (l.open) check(`(b) ${what} is still missed, as PLAN ${l.open} says`, !l.ok, l.ok ? `it now reads right: mark ${l.open} shipped and take its open off` : 'open');
  else check(`(a) ${what}`, l.ok);
}

// (c) the reel is what it says, read from the encoded files.
const decode = (file, at) => {
  const p = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 24 });
  return p.status === 0 && p.stdout.length === KNOWN_W * KNOWN_H ? p.stdout : null;
};
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
if (reads.freeze) {
  const f = path.join(dir, 'freeze.mp4'), [a, b, c, d] = [3, 5, 6, 7].map(t => decode(f, t));
  const inside = a && b ? diff(a, b) : null, outside = c && d ? diff(c, d) : null;
  check('(c) the freeze clip repeats its frame from 3 to 5 s and moves from 6 to 7 s', inside != null && outside > 10 * inside, `mean change ${inside?.toFixed(2)} levels inside, ${outside?.toFixed(2)} outside`);
}
if (reads['focus-pull']) {
  const f = path.join(dir, 'focus-pull.mp4');
  const blur = at => { const g = decode(f, at); if (!g) return null; return blurRatio(Float32Array.from(g, v => v / 255), KNOWN_W, KNOWN_H); };
  const b0 = blur(0.1), b1 = blur(5.9);
  check('(c) the focus pull\'s re-blur ratio rises from its first frame to its last', b0 != null && b1 > b0 + 0.15, `${b0?.toFixed(2)} → ${b1?.toFixed(2)}`);
}

const secs = Object.values(reads).map(r => r.seconds);
console.log(`\n${clips.length} clips, ${lines.length} answers: ${lines.filter(l => l.ok).length} right, ${lines.filter(l => !l.ok && l.open).length} open, ${lines.filter(l => !l.ok && !l.open).length} wrong; made in ${secs.reduce((s, v) => s + v.make, 0).toFixed(0)} s and read in ${secs.reduce((s, v) => s + v.read, 0).toFixed(0)} s of work, ${((Date.now() - t0) / 1000).toFixed(0)} s on ${lanes} lanes`);
if (args.includes('--table')) console.log(`\n${knownTable(lines)}\n`);
// --json <file>: every graded line and the counts, for the Hugging Face card
// (scripts/hfdataset.mjs), so the scores it prints are read, never typed.
const ji = args.indexOf('--json');
if (ji >= 0) fs.writeFileSync(args[ji + 1], `${JSON.stringify({ clips: clips.length, answers: lines.length, right: lines.filter(l => l.ok).length, open: lines.filter(l => !l.ok && l.open).length, wrong: lines.filter(l => !l.ok && !l.open).length, lines }, null, 2)}\n`);
fs.rmSync(dir, { recursive: true, force: true });
console.log(`${total - failed}/${total} ok`);
process.exit(failed ? 1 : 0);
