/**
 * Several clips read at once, each in a process of its own (PLAN R-116,
 * R-117): `--batch --jobs N`, and the two reads of `--before A --after B`.
 *
 * Why processes. A read is one long run of plain JavaScript over pixels with
 * ffmpeg between: profiled on a 12 s 1080x1920 clip, 59% of the clock was
 * JavaScript and its garbage collection on one thread, 12% calls that stop
 * that thread until ffmpeg is done, and 29% waiting. Two of them awaited
 * together in one process would take turns, and could not anyway: a run's
 * options and the weights in force are module state (watch.mjs `opt`,
 * watchweights.mjs), one set a process. A process each gives each its own
 * core, its own state and its own heap, and a clip that kills its process (out
 * of memory on a very long file) costs its own row and not the batch.
 *
 * Why not worker threads: they share one process's memory limit and its fate,
 * and starting a process costs a fifth of a second against the minute a read
 * takes.
 *
 * The same file is both ends: imported, it is `runJobs`; started by runJobs as
 * the child, it takes one job at a time over the process's message channel and
 * answers. Results cross by structured clone (`serialization: 'advanced'`), so
 * a typed array, a Buffer, NaN and undefined arrive as they left.
 */
import { fork } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

/** The memory this process may use, in bytes: the machine's, or the container's limit when that is less. */
const memory = () => { const c = process.constrainedMemory?.() ?? 0; return c > 0 ? Math.min(c, os.totalmem()) : os.totalmem(); };

/**
 * Whether two reads at once are safe to choose unasked: two cores, and the
 * memory. A pair of 19 and 12 s at 1080x1920 peaked at 1.6 GB, both reads and
 * their ffmpeg together (two 480x300 takes, 0.6 GB against 0.4 one after
 * the other), and a longer clip holds more, so 6 GB in the machine. On Linux, where the figure is reliable, 3 GB of it must be free
 * too (macOS counts its caches as used and would always say no).
 */
export function roomForTwo({ cores = os.availableParallelism?.() ?? os.cpus().length, total = memory(), free = process.platform === 'linux' ? process.availableMemory?.() ?? os.freemem() : Infinity } = {}) {
  return cores >= 2 && total >= 6e9 && free >= 3e9;
}

/**
 * Run `jobs` in at most `n` processes, started in order; resolves to one
 * { value } or { error } a job, in the jobs' order. A job is { kind: 'watch',
 * input, options } (the value is watchVideo's result) or { kind: 'batch', … }
 * (watchbatch.mjs's clipRow). `onStart(i)` as each begins. What a job printed
 * is printed when it ends, and after every job before it, so the output reads
 * as the serial run's does. `stopOnError`: the first failure ends the rest.
 */
export function runJobs(jobs, { n = 2, onStart = () => {}, stopOnError = false } = {}) {
  const results = Array(jobs.length).fill(null), said = Array(jobs.length).fill(''), kids = new Set();
  let next = 0, shown = 0, stopped = false;
  const settle = (i, r) => {
    results[i] = r;
    for (; shown < jobs.length && results[shown]; shown++) if (said[shown]) process.stdout.write(said[shown]);
    if (r.error && stopOnError) { stopped = true; for (const k of kids) k.kill(); }
  };
  // One lane: a process that takes the next job until none is left, replaced when it dies.
  const lane = () => new Promise(done => {
    if (stopped || next >= jobs.length) return done();
    const kid = fork(SELF, ['--watch-worker'], { serialization: 'advanced', stdio: ['ignore', 'pipe', 'inherit', 'ipc'], execArgv: process.execArgv.filter(a => !/^--(inspect|cpu-prof|heap-prof)/.test(a)) });
    let at = -1, answer = null, failed = null, over = false;
    const end = why => { if (over) return; over = true; kids.delete(kid); if (at >= 0) settle(at, stopped ? { error: { message: 'stopped' } } : { error: { message: why } }); lane().then(done); };
    kids.add(kid);
    const give = () => {
      if (stopped || next >= jobs.length) { at = -1; kid.disconnect(); return; }
      at = next++; answer = null; onStart(at); kid.send(jobs[at]);
    };
    kid.stdout.setEncoding('utf8');
    // A job's printing ends with a NUL, so its last line is never taken for the next job's.
    let answered = false, flushed = false;
    const both = () => { if (!answered || !flushed) return; answered = flushed = false; const i = at; settle(i, answer); give(); };
    kid.stdout.on('data', d => { const [mine, ...rest] = d.split('\0'); if (at >= 0) said[at] += mine; if (rest.length) { flushed = true; both(); } });
    kid.on('message', m => { answer = m; answered = true; both(); });
    kid.on('error', e => { failed = e; if (kid.pid == null) end(`the read's process did not start: ${e.message}`); });
    // 'exit', not 'close': after disconnect() from this side Node (22) never sent 'close', and the run ended without a word.
    kid.on('exit', (code, signal) => end(`the read's process ended before it was done (${failed?.message ?? signal ?? `exit ${code}`})`));
    give();
  });
  return Promise.all(Array.from({ length: Math.max(1, Math.min(n, jobs.length)) }, lane)).then(() => results);
}

/** A job's error as watch.mjs threw it: its message and, for a WatchError, its exit code. */
export async function rethrow(error) {
  if (error.code == null) throw new Error(error.message);
  const { WatchError } = await import('./watch.mjs');
  throw new WatchError(error.message, error.code);
}

// ─── the child ───────────────────────────────────────────────────────────────

if (process.argv[2] === '--watch-worker' && process.send && path.resolve(process.argv[1]) === path.resolve(SELF)) {
  // The parent gone (killed, or out of jobs), there is nobody to read for.
  process.on('disconnect', () => process.exit(0));
  process.on('message', async job => {
    let r;
    try {
      const { watchVideo } = await import('./watch.mjs');
      if (job.kind === 'batch') r = { value: await (await import('./watchbatch.mjs')).clipRow(job, watchVideo) };
      else r = { value: await watchVideo(job.input, job.options) };
    } catch (e) { r = { error: { message: e?.message ?? String(e), code: typeof e?.code === 'number' ? e.code : null } }; }
    process.stdout.write('\0');
    try { process.send(r); } catch (e) { process.send({ error: { message: `the read's result could not be handed over: ${e.message}` } }); }
  });
}
