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
 *   (a) the factor is never under 1;
 *   (b) with the busy processes running, the factor rises by half or more
 *       (on four cloud cores with eight busy, about 1.0 to 2.1 to 2.3 while
 *       this was written);
 *   (c) what the clock is for: a fixed piece of work timed under that load
 *       and scaled reads within 40% of the same work timed and scaled with
 *       the load gone, where unscaled it reads 1.8 times as long or more, and
 *       work three times heavier, under load and scaled, still reads at least
 *       twice the light work's quiet time, so the scaling does not hide a
 *       read that became slower.
 */
import os from 'node:os';
import { spawn } from 'node:child_process';
import { startClock, clockLine } from './loadclock.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const f2 = v => v.toFixed(2);

// The "read" (c) times: a different loop from the clock's own, floating point
// and an array, so the clock is not simply timing itself.
const work = reps => {
  const a = new Float64Array(4096);
  let s = 0;
  for (let r = 0; r < reps; r++) for (let i = 0; i < a.length; i++) { a[i] = Math.sqrt(a[i] + i * 0.5 + r); s += a[i]; }
  return s;
};
const timed = reps => {
  const clock = startClock();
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

// ─── (a) the factor ─────────────────────────────────────────────────────────
{
  const c = startClock().stop();
  check('(a) never under 1', c.factor >= 1, `factor ${f2(c.factor)}, spins ${c.spins.map(v => v.toFixed(1)).join(', ')} ms`);
}

// ─── (b) and (c) under load ─────────────────────────────────────────────────
{
    const before = [0, 1, 2].map(() => timed(REPS));
  const procs = busy();
  await sleep(300);
  let loaded, heavy;
  try {
    loaded = [0, 1, 2].map(() => timed(REPS));
    heavy = [0, 1, 2].map(() => timed(3 * REPS));
  } finally { stopAll(procs); }
  await sleep(300);
  const after = [0, 1, 2].map(() => timed(REPS));
  const fq = median([...before, ...after].map(x => x.c.factor)), fl = median(loaded.map(x => x.c.factor));
  check('(b) twice as many busy processes as cores raise the factor by half or more', fl >= 1.5 * fq, `${f2(fq)} without, ${f2(fl)} with ${2 * os.cpus().length} busy`);
  const quiet = median([...before, ...after].map(x => x.quiet)), raw = median(loaded.map(x => x.ms)), scaled = median(loaded.map(x => x.quiet));
  check('(c) under load the work reads 1.8 times as long or more unscaled, and within 40% of its quiet time scaled',
    raw >= 1.8 * quiet && scaled / quiet > 0.6 && scaled / quiet < 1.4, `quiet ${quiet.toFixed(0)} ms; loaded ${raw.toFixed(0)} ms as read, ${scaled.toFixed(0)} ms scaled (${f2(scaled / quiet)}x)`);
  const hq = median(heavy.map(x => x.quiet));
  check('(c) work three times heavier, under load and scaled, still reads at least twice the light work\'s quiet time', hq >= 2 * quiet,
    `${hq.toFixed(0)} ms scaled against ${quiet.toFixed(0)} ms (${f2(hq / quiet)}x)`);
  console.log(`  e.g. ${clockLine(Math.round(loaded[1].ms), ' ms', loaded[1].c)}`);
}

console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
