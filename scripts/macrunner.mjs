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
 *   MAC_RUNNER_SEEN=<epoch s> node scripts/macrunner.mjs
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
const age = Math.round(Date.now() / 1000 - seen);
if (age > FRESH) answer(false, `the owner's Mac last said it was awake ${Math.round(age / 60)} min ago; every part runs on GitHub`);
answer(true, `the owner's Mac said it was awake ${Math.max(0, age)} s ago: its parts run there`);
