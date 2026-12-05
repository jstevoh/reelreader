#!/usr/bin/env node
/**
 * Is the owner's Mac awake to take this run's Mac parts? (A repository tool,
 * never packed; docs/mac-runner.md.)
 *
 * test.yml's `mac` job runs this on GitHub's Linux before anything is sent to
 * the Mac, and writes `mac=true` or `mac=false` to $GITHUB_OUTPUT. Only `true`
 * starts the Mac parts; `false` leaves the run as it was before the Mac, on
 * GitHub's Linux and Windows alone, which run every test either way.
 *
 * Why ask first, and not just `runs-on: [self-hosted, reelreader-mac]`: a job
 * that asks for a self-hosted label waits in the queue until a runner with it
 * comes online, for up to a day, and `timeout-minutes` does not count the
 * queue. A Mac asleep, off or set aside for a show would hold every pull
 * request at "pending" with nothing wrong in the code.
 *
 * How it knows: the Mac says so. A LaunchAgent on the Mac
 * (scripts/macrunner-heartbeat.sh, every two minutes) writes the time into the
 * repository variable MAC_RUNNER_SEEN, but only while a reelreader runner is
 * running there; a sleeping Mac writes nothing. A heartbeat younger than
 * FRESH seconds is "awake". ChromaGlass asks GitHub's runners API instead,
 * which needs a stored token with Administration rights (GITHUB_TOKEN cannot
 * list runners); the heartbeat needs no stored key at all, since the Mac
 * writes with the sign-in it already has and the workflow reads a variable,
 * which every run can. A missing or unreadable heartbeat is `false`, with a
 * notice saying which, never a red run.
 *
 * Against what time: GitHub reads `vars` once, when the run is made, not when
 * this job starts. On the first run that should have used the Mac (2026-12-05,
 * PR #52) the run was made at 17:31:06, the variable then held 17:29:31, and
 * this job started at 17:36:49 behind a queue: the Mac had beaten every two
 * minutes all along (launchd counted the runs), but measured against the
 * job's own clock the heartbeat read 7 minutes old and the Mac was skipped. So
 * the age is taken against the run's start (run_started_at, which a re-run
 * moves on, and which the runs API gives to the workflow's own token), and only
 * when that cannot be read, against now.
 *
 *   MAC_RUNNER_SEEN=<epoch s> node scripts/macrunner.mjs     (against now, by hand)
 */
import { appendFileSync } from 'node:fs';

export const LABEL = 'reelreader-mac';
export const FRESH = 330; // two beats of 120 s, and a margin for a slow write

const answer = (mac, why, level = 'notice') => {
  console.log(`${process.env.GITHUB_ACTIONS ? `::${level} title=The owner's Mac::` : ''}${why}`);
  console.log(`mac=${mac}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `mac=${mac}\n`);
  process.exit(0);
};

if (process.env.MAC_RUNNER_OFF === '1') answer(false, 'the repository variable MAC_RUNNER_OFF is 1: the Mac is set aside, every part runs on GitHub');
const raw = (process.env.MAC_RUNNER_SEEN || '').trim();
if (!raw) answer(false, 'no MAC_RUNNER_SEEN heartbeat: the Mac has never said it is awake (docs/mac-runner.md); every part runs on GitHub');
const seen = Number(raw);
if (!Number.isFinite(seen) || seen <= 0) answer(false, `MAC_RUNNER_SEEN is "${raw}", not a time; every part runs on GitHub`, 'warning');
let at = Date.now() / 1000, against = 'now';
if (process.env.GITHUB_RUN_ID && process.env.GH_TOKEN) {
  try {
    const repo = process.env.GITHUB_REPOSITORY || 'jstevoh/reelreader';
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`, {
      headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    const t = Date.parse((await r.json()).run_started_at);
    if (r.ok && Number.isFinite(t)) { at = t / 1000; against = 'the run\'s start'; }
  } catch { /* against now, as said */ }
}
const age = Math.round(at - seen);
if (age > FRESH) answer(false, `the owner's Mac last said it was awake ${Math.round(age / 60)} min before ${against}; every part runs on GitHub`);
answer(true, `the owner's Mac said it was awake ${Math.max(0, age)} s before ${against}: its parts run there`);
