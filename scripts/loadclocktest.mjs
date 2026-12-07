#!/usr/bin/env node
/**
 * Known answers for the timed checks' clock (scripts/loadclock.mjs, PLAN R-252).
 *
 * The machine this runs on may itself be loaded (the owner's Mac runs three
 * CI parts at once, which is why the clock exists), so nothing here asks for
 * a quiet machine. Load is made: busy processes, twice as many as there are
 * cores, each a loop that never ends, and every answer is a ratio between a
 * run with them and a run without. Twice, because that is about the load the
 * clock was made for: the Mac's three parts read 2.8 to 3 times quiet when
 * the check flaked. At three times as many on top of the Mac's own three
 * parts (6.9 times quiet, PR #94's first two Mac runs) the light read scaled
 * back to 1.42 and 1.44 times its quiet time, with an integer loop and with
 * a floating-point one alike: past the load it was made for, the clock
 * under-scales, which errs toward a failing check, never a hidden slowdown.
 *
 *   (a) the factor is never under 1, and a first run with no file of best
 *       times keeps its own best, so a fresh machine is judged against itself;
 *   (b) with the busy processes running, the factor rises by half or more
 *       (on four cloud cores with eight busy, about 1.0 to 2.1 to 2.3 while
 *       this was written), and the waiting it reads is wall time over CPU time;
 *   (c) what the clock is for: a fixed piece of work timed under that load
 *       and scaled reads within 40% of the same work timed and scaled with
 *       the load gone (0.91 to 1.05 of it here), where unscaled it reads 1.8
 *       times as long or more (2.3 to 2.5 here), and work
 *       three times heavier, under load and scaled, still reads at least
 *       twice the light work's quiet time, so the scaling does not hide a
 *       read that became slower;
 *   (d) a machine that runs slowly without waiting (an efficiency core, a
 *       hot fanless laptop): a best kept at half this run's time reads a
 *       factor near 2 though the wait is near 1; a slower best is replaced
 *       by a faster run; a folder that cannot be written costs only the
 *       memory, not the check; the runner's tool cache, when there is one,
 *       holds the file.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startClock, spinOnce, bestFile, clockLine } from './loadclock.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'loadclock-'));
const f2 = v => v.toFixed(2);

// The "read" (c) times: a different loop from the clock's own, floating point
// and an array, so the clock is not simply timing itself.
const work = reps => {
  const a = new Float64Array(4096);
  let s = 0;
  for (let r = 0; r < reps; r++) for (let i = 0; i < a.length; i++) { a[i] = Math.sqrt(a[i] + i * 0.5 + r); s += a[i]; }
  return s;
};
const timed = (reps, file) => {
  const clock = startClock({ file });
  const t0 = performance.now(); work(reps); const ms = performance.now() - t0;
  const c = clock.stop();
  return { ms, c, quiet: c.scale(ms) };
};
// Pick reps so the light work takes about 300 ms here, unloaded (after a first
// run for the JIT): long enough that one lucky time slice is a small part of it.
work(200);
const t = performance.now(); work(400); const per = (performance.now() - t) / 400;
const REPS = Math.max(50, Math.round(300 / per));
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const busy = () => Array.from({ length: 2 * os.cpus().length }, () => spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }));
const stopAll = ps => ps.forEach(p => p.kill('SIGKILL'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ─── (a) a first run ────────────────────────────────────────────────────────
{
  const file = path.join(tmp, 'a.json');
  const c = startClock({ file }).stop();
  const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('(a) never under 1, and a first run keeps its own best', c.factor >= 1 && Object.values(kept)[0] === Math.min(...c.spins), `factor ${f2(c.factor)}, best ${c.best.toFixed(1)} ms of ${c.spins.map(v => v.toFixed(1)).join(', ')}`);
}

// ─── (b) and (c) under load ─────────────────────────────────────────────────
{
  const file = path.join(tmp, 'bc.json');
  const before = [0, 1, 2].map(() => timed(REPS, file));
  const procs = busy();
  await sleep(300);
  let loaded, heavy;
  try {
    loaded = [0, 1, 2].map(() => timed(REPS, file));
    heavy = [0, 1, 2].map(() => timed(3 * REPS, file));
  } finally { stopAll(procs); }
  await sleep(300);
  const after = [0, 1, 2].map(() => timed(REPS, file));
  const fq = median([...before, ...after].map(x => x.c.factor)), fl = median(loaded.map(x => x.c.factor));
  check('(b) twice as many busy processes as cores raise the factor by half or more', fl >= 1.5 * fq, `${f2(fq)} without, ${f2(fl)} with ${2 * os.cpus().length} busy`);
  const w = loaded[1].c;
  check('(b) the wait it reads is wall time over CPU time, and is most of the factor', w.byWait >= 1.3 && w.factor >= w.byWait, `waiting ${f2(w.byWait)}, against best ${f2(w.bySpeed)}`);
  const quiet = median([...before, ...after].map(x => x.quiet)), raw = median(loaded.map(x => x.ms)), scaled = median(loaded.map(x => x.quiet));
  check('(c) under load the work reads 1.8 times as long or more unscaled, and within 40% of its quiet time scaled',
    raw >= 1.8 * quiet && scaled / quiet > 0.6 && scaled / quiet < 1.4, `quiet ${quiet.toFixed(0)} ms; loaded ${raw.toFixed(0)} ms as read, ${scaled.toFixed(0)} ms scaled (${f2(scaled / quiet)}x)`);
  const hq = median(heavy.map(x => x.quiet));
  check('(c) work three times heavier, under load and scaled, still reads at least twice the light work\'s quiet time', hq >= 2 * quiet,
    `${hq.toFixed(0)} ms scaled against ${quiet.toFixed(0)} ms (${f2(hq / quiet)}x)`);
  console.log(`  e.g. ${clockLine(Math.round(loaded[1].ms), ' ms', loaded[1].c)}`);
}

// ─── (d) slow without waiting, and the file ─────────────────────────────────
{
  const file = path.join(tmp, 'd.json');
  const KEY = c => Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')))[0];
  startClock({ file }).stop();
  const key = KEY();
  const own = median([0, 1, 2].map(() => spinOnce().wall));
  fs.writeFileSync(file, JSON.stringify({ [key]: own / 2 }));
  const c = startClock({ file }).stop();
  check('(d) a best at half this run\'s time reads near 2 though the wait reads near 1', c.factor > 1.6 && c.factor < 2.5 && c.byWait < 1.3, `factor ${f2(c.factor)}, waiting ${f2(c.byWait)}, against best ${f2(c.bySpeed)}`);
  fs.writeFileSync(file, JSON.stringify({ [key]: own * 5 }));
  const c2 = startClock({ file }).stop();
  const now = JSON.parse(fs.readFileSync(file, 'utf8'))[key];
  check('(d) a slower best is replaced by a faster run', now < own * 5 && now === Math.min(...c2.spins), `${(own * 5).toFixed(1)} ms kept, ${now.toFixed(1)} ms now`);
  const c3 = startClock({ file: path.join(tmp, 'no', 'such', 'folder', 'x.json') }).stop();
  check('(d) a folder that cannot be written: the clock still reads', c3.factor >= 1 && Number.isFinite(c3.factor), f2(c3.factor));
  check('(d) the runner\'s tool cache holds the file when there is one, else the temporary folder',
    bestFile({ RUNNER_TOOL_CACHE: '/x/tools' }) === path.join('/x/tools', 'reelreader-loadclock.json') && bestFile({}) === path.join(os.tmpdir(), 'reelreader-loadclock.json'));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
