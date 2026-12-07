/**
 * How fast is this machine running right now, against how fast it runs when
 * nothing else is on it? A clock for the timed checks of `npm test` (PLAN
 * R-252), a repository tool imported only by tests, never packed.
 *
 * What was reported. On main's push run for 0.4.0 (2026-12-07) watchscaletest
 * (g) read the face read at 9.1 s for 15 frames, 0.61 s a frame against its
 * 0.6 limit, on the owner's Mac, and 3.2 s (0.21 a frame) when the one part
 * was re-run alone. The read had not changed; the machine had. The Mac runs
 * three CI parts at once (three runner instances), and each part was written
 * for a whole machine: ffmpeg takes every core, watchknowntest runs as many
 * lanes as there are cores. That test took 373 s against 70 s alone. A wall
 * clock on such a machine measures the queue, not the code.
 *
 * Why not run the Mac's parts one at a time, which PLAN offered first. Eight
 * parts of four to six minutes each, in a row, is forty minutes, against the
 * fourteen a run takes on GitHub's runners: the Mac would turn from the
 * fastest platform into the one every merge waits for. And it would not end
 * the flake, only move it: the owner works on that Mac, and ChromaGlass's
 * runners can share it.
 *
 * Why not widen the limits. A limit set for a loaded Mac would pass a read
 * three times slower on a quiet machine, which is what the check is there to
 * catch. So the limits stay as they are, and the time a check reads is first
 * brought back to what it would have been on this machine with nothing else
 * running, by a factor this clock measures.
 *
 * How. A fixed piece of work (`SPIN`: a xorshift loop with a square root and
 * a store into a small array every fourth step; no allocation, no garbage
 * collector and nothing for the JIT to remove, since its result is kept) is
 * run just before and just after the timed section. The floating point is
 * there because the reads it stands for are floating point (the face model's
 * convolutions, the specks' distances), and an efficiency core falls further
 * behind a performance core on that than on integers: with integers only, on
 * the owner's Mac under thirty busy loops, a floating-point read scaled back
 * to 1.42 times its quiet time (loadclocktest (c), PR #94's first Mac run).
 * Its time is held against two references, and the larger ratio is the
 * factor:
 *
 *   - its own CPU time. Wall time over CPU time is the share of the section
 *     the thread spent waiting for a core: three parts' worth of threads on
 *     one machine's cores reads near 3. This needs no reference kept
 *     anywhere, and on a quiet machine reads 1.00 to 1.05;
 *   - the fastest this machine has ever run it (`best`, kept in a small file,
 *     below). Wall over CPU cannot see a thread that is never kept waiting
 *     but runs slowly: Apple's chips move work to their efficiency cores
 *     when the performance cores are busy, and a fanless MacBook Air lowers
 *     its clock when hot. Both make the CPU time itself longer. Against the
 *     fastest run seen, they show.
 *
 * The factor is never under 1, so on a quiet machine a check reads exactly
 * what it read before this clock; only a machine shown to be slower than its
 * own best gets its time scaled. A read that itself became three times slower
 * still reads three times slower after the scaling, loaded or not
 * (loadclocktest.mjs (c) holds that).
 *
 * The file of best times lives in the runner's tool cache when there is one
 * (`RUNNER_TOOL_CACHE`, which a self-hosted runner keeps between jobs, so the
 * Mac learns its quiet speed once and keeps it), else the system's temporary
 * folder, keyed by system, architecture and Node's version (the loop's speed
 * is the JIT's). A first run with no file, as on a fresh GitHub machine, uses
 * the better of its two runs as its best, so that machine is never judged
 * against another's.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// About 80 ms on four cloud cores (the integer-only first version: 67 there,
// 79 on the owner's Mac under CI): long enough that a scheduler's time slice
// (10 ms) is a small part of it, short enough that two per check cost under a
// fifth of a second.
export const SPIN = 4e7;
let sink = 0;
const SPIN_ROW = new Float64Array(1024);

/** One run of the fixed work: { wall, cpu } in milliseconds. */
export function spinOnce(n = SPIN) {
  const c0 = process.cpuUsage(), t0 = performance.now();
  let x = 2463534242 | 0, y = 1;
  const a = SPIN_ROW;
  for (let i = 0; i < n; i++) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    if ((i & 3) === 0) { y = Math.sqrt(y + (x & 1023)); a[i & 1023] += y; }
  }
  sink ^= x ^ (a[x & 1023] | 0);
  const wall = performance.now() - t0, c = process.cpuUsage(c0);
  return { wall, cpu: (c.user + c.system) / 1000 };
}

const KEY = `${process.platform}-${process.arch}-node${process.versions.node.split('.')[0]}-${SPIN}`;
export const bestFile = (env = process.env) => path.join(env.RUNNER_TOOL_CACHE || os.tmpdir(), 'reelreader-loadclock.json');

function readBest(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8'))[KEY]; return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
}
function writeBest(file, ms) {
  // Written whole to a file of its own and renamed over the old one, so a
  // part reading it while another writes reads either the old or the new.
  try {
    let all = {}; try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
    all[KEY] = ms;
    const tmp = `${file}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(all));
    fs.renameSync(tmp, file);
  } catch { /* a read-only folder: no memory, only this run's own best */ }
}

/**
 * Start the clock before a timed section; `stop()` after it returns
 * { factor, byWait, bySpeed, spins } and `scale(seconds)` divides a time read
 * inside the section by the factor. `file` and `n` are for the test.
 */
export function startClock({ file = bestFile(), n = SPIN } = {}) {
  spinOnce(n >> 3); // the JIT's first compile, outside the measure
  const before = spinOnce(n);
  return {
    stop() {
      const after = spinOnce(n);
      const wall = before.wall + after.wall, cpu = before.cpu + after.cpu;
      const kept = readBest(file);
      const mine = Math.min(before.wall, after.wall);
      if (kept == null || mine < kept) writeBest(file, mine);
      const best = Math.min(kept ?? Infinity, mine);
      const byWait = cpu > 0 ? wall / cpu : 1, bySpeed = wall / 2 / best;
      const factor = Math.max(1, byWait, bySpeed);
      return { factor, byWait, bySpeed, best, spins: [before.wall, after.wall], scale: s => s / factor };
    },
  };
}

/** One line for a check's detail: what was read, the factor, and what that is on a quiet machine. */
export const clockLine = (raw, unit, c) => c.factor > 1.05
  ? `${raw}${unit} as read, the machine at ${c.factor.toFixed(2)}x its quiet time (waiting ${c.byWait.toFixed(2)}x, against its best ${c.bySpeed.toFixed(2)}x): ${(raw / c.factor).toPrecision(3)}${unit} quiet`
  : `${raw}${unit}, the machine quiet (${c.factor.toFixed(2)}x)`;
