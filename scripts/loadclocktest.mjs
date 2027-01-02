#!/usr/bin/env node
/**
 * Known answers for the timed checks' clock (scripts/loadclock.mjs, PLAN R-252).
 *
 * The machine this runs on may itself be loaded (the owner's Mac runs three
 * CI parts at once, which is why the clock exists), so nothing here asks for
 * a quiet machine. Load is made: busy processes, twice as many (three times on Linux, see BUSY) as
 * there are cores, each a loop that never ends, and every answer is a ratio between a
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
 *   (c) what the clock is for, in two halves. It takes away most of the load:
 *       a fixed piece of work timed under that load reads 1.8 times as long
 *       or more as read, and scaled it is at most halfway back from there to
 *       its quiet time (most of the excess gone) and over 0.6 of the quiet
 *       time (not scaled past it). And it hides no slowdown: work three times
 *       heavier, under load and scaled, still reads at least twice the light
 *       work's quiet time. Both on Apple's chips with the fastest-run ratio,
 *       elsewhere the wait alone, as the clock runs there.
 *       Why halfway and not "within 40% of quiet", which this check first
 *       asked: on the owner's Mac no one loop slows as much as every read
 *       (PR #94's Mac runs scaled the read back to 1.42, 1.44, 2.33 and 1.43
 *       of quiet, from 4.6 to 5.1 as read), while on Linux it lands at 0.9 to
 *       1.1. Scaling short of quiet errs toward a failing timed check, never a
 *       passing slow one, which the lower bound and the heavier read hold;
 *   (d) the fastest-run ratio, asked for on any system: a best kept at half
 *       this run's time reads a factor near 2 though the wait is near 1 (an
 *       efficiency core); a slower best is replaced by a faster run; a folder
 *       that cannot be written costs only the memory, not the check; the
 *       runner's tool cache, when there is one, holds the file.
 */
import os from 'node:os';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startClock, spinOnce, bestFile, clockLine, APPLE } from './loadclock.mjs';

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

// Three times as many as cores on Linux. At twice, GitHub's Linux runners slowed the work
// by 1.72 and 1.75 times on 2027-01-01, under the 1.8 that (c) needs to have a load to
// take away, and two runs went red with the clock itself right (83% and 126% of the excess
// gone). The load was short, not the bar too high, so the load went up: at three times,
// four cloud cores read 2.6 to 3.6 and scale back to 0.89 to 1.09 of quiet. macOS and
// Windows stay at twice, for the reason at the top of this file.
const BUSY = (process.platform === 'linux' ? 3 : 2) * os.cpus().length;
const busy = () => Array.from({ length: BUSY }, () => spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }));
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
  check('(b) two or three times as many busy processes as cores raise the factor by half or more', fl >= 1.5 * fq, `${f2(fq)} without, ${f2(fl)} with ${BUSY} busy`);
  const quiet = median([...before, ...after].map(x => x.quiet)), raw = median(loaded.map(x => x.ms)), scaled = median(loaded.map(x => x.quiet));
  const gone = (raw - scaled) / (raw - quiet);
  check('(c) under load the work reads 1.8 times as long or more as read; scaled, at least half the excess is gone and it reads over 0.6 of quiet',
    raw >= 1.8 * quiet && gone >= 0.5 && scaled / quiet > 0.6,
    `quiet ${quiet.toFixed(0)} ms; loaded ${raw.toFixed(0)} ms as read, ${scaled.toFixed(0)} ms scaled (${f2(scaled / quiet)}x quiet, ${(100 * gone).toFixed(0)}% of the excess gone)`);
  const hq = median(heavy.map(x => x.quiet));
  check('(c) work three times heavier, under load and scaled, still reads at least twice the light work\'s quiet time', hq >= 2 * quiet,
    `${hq.toFixed(0)} ms scaled against ${quiet.toFixed(0)} ms (${f2(hq / quiet)}x)`);
  console.log(`  e.g. ${clockLine(Math.round(loaded[1].ms), ' ms', loaded[1].c)}`);
}

// ─── (d) slow without waiting, and the file ─────────────────────────────────
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'loadclock-'));
  const file = path.join(tmp, 'd.json');
  startClock({ file, useBest: true }).stop();
  const key = Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')))[0];
  // "Half this run's time" is half of what the clock's own two loops took, not
  // of loops run just before it: on a machine running other tests the two moments
  // differ (1.27 and 2.52 were read for a true 2), and that is the machine
  // changing speed, which is what the clock is for, not a fault in it. The
  // wait has to be low for the claim, and the machine not twice as fast as a
  // moment ago (its own run would then be the best), so the pair is taken
  // again until both hold, up to a minute.
  let own, c;
  for (const t0 = Date.now(); ;) {
    own = median([0, 1, 2].map(() => spinOnce().wall));
    fs.writeFileSync(file, JSON.stringify({ [key]: own / 2 }));
    c = startClock({ file, useBest: true }).stop();
    if ((c.byWait < 1.3 && Math.min(...c.spins) > 0.6 * own) || Date.now() - t0 > 60_000) break;
    await new Promise(r => setTimeout(r, 500));
  }
  const took = (c.spins[0] + c.spins[1]) / 2, factor = c.factor * own / took;
  check('(d) a best at half this run\'s time reads near 2 though the wait reads near 1', factor > 1.9 && factor < 2.1 && c.byWait < 1.3, `factor ${f2(factor)} (${f2(c.factor)} as read, the machine at ${f2(took / own)} of the time it took just before), waiting ${f2(c.byWait)}`);
  fs.writeFileSync(file, JSON.stringify({ [key]: own * 5 }));
  const c2 = startClock({ file, useBest: true }).stop();
  const now = JSON.parse(fs.readFileSync(file, 'utf8'))[key];
  check('(d) a slower best is replaced by a faster run', now < own * 5 && now === Math.min(...c2.spins), `${(own * 5).toFixed(1)} ms kept, ${now.toFixed(1)} ms now`);
  const c3 = startClock({ file: path.join(tmp, 'no', 'such', 'folder', 'x.json'), useBest: true }).stop();
  check('(d) a folder that cannot be written: the clock still reads', c3.factor >= 1 && Number.isFinite(c3.factor), f2(c3.factor));
  check('(d) the runner\'s tool cache holds the file when there is one, else the temporary folder; used on Apple\'s chips only',
    bestFile({ RUNNER_TOOL_CACHE: '/x/tools' }) === path.join('/x/tools', 'reelreader-loadclock.json') && bestFile({}) === path.join(os.tmpdir(), 'reelreader-loadclock.json')
    && APPLE === (process.platform === 'darwin' && process.arch === 'arm64') && (startClock({ file }).stop().bySpeed === null) === !APPLE);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
