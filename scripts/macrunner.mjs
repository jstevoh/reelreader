#!/usr/bin/env node
/**
 * Is the owner's Mac awake to take this run's Mac parts? (A repository tool,
 * never packed; docs/mac-runner.md.)
 *
 * Asked only while the repository variable MAC_RUNNER_ON is 1. Since 2026-12-26
 * macOS is tested on GitHub's own machines (test.yml's `test-macos`) and the
 * owner's Mac is set aside unless it is switched on: it was a switch to turn it
 * off before, so forgetting it sent the tests to a Mac with other work to do,
 * and now forgetting it sends them to GitHub.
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
 *   MAC_RUNNER_ON=1 MAC_RUNNER_SEEN=<epoch s> GH_TOKEN=$(gh auth token) node scripts/macrunner.mjs   (by hand)
 */
import { appendFileSync } from 'node:fs';
import { isMainModule } from './watchtools.mjs';

export const LABEL = 'reelreader-mac';
export const FRESH = 330; // two beats of 120 s, and a margin for a slow write
const RUNNERS = Number(process.env.MAC_RUNNERS) || 3;

// Awake is not enough: the Mac is three runners shared by every run, and
// GitHub is twenty. On 2026-12-05, with eight pull requests pushing, every run
// sent the Mac its 8 parts (Node 20 and 22): PR #63's hosted parts were green
// by 19:38 and its last Mac part started at 20:33, two hours after the run
// began. So a run sends the Mac its parts only when the Mac has room for them
// now: no Mac job of another run waiting for a runner, and fewer running than
// it has runners (MAC_RUNNERS, 3). Otherwise the run is GitHub's alone, Node
// 20 included, as before the Mac; a busy hour then spills over instead of
// piling up. The count comes from the runs API with the workflow's own token;
// a count that cannot be made sends nothing to the Mac.
// The Mac jobs of other runs, by state: what the decision below reads.
export function macLoad(jobsByRun, self) {
  let waiting = 0, running = 0;
  for (const [id, jobs] of jobsByRun) {
    if (String(id) === String(self)) continue;
    for (const j of jobs) {
      if (!j.labels?.includes(LABEL)) continue;
      if (j.status === 'in_progress') running++;
      else if (['queued', 'waiting', 'pending', 'requested'].includes(j.status)) waiting++;
    }
  }
  return { waiting, running };
}
export const hasRoom = ({ waiting, running }, runners = RUNNERS) => waiting === 0 && running < runners;

const answer = (mac, why, level = 'notice') => {
  console.log(`${process.env.GITHUB_ACTIONS ? `::${level} title=The owner's Mac::` : ''}${why}`);
  console.log(`mac=${mac}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `mac=${mac}\n`);
  process.exit(0);
};

const queue = async () => {
  const repo = process.env.GITHUB_REPOSITORY || 'jstevoh/reelreader';
  const get = async u => {
    const r = await fetch(`https://api.github.com/repos/${repo}/${u}`, {
      headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} on ${u.split('?')[0]}`);
    return r.json();
  };
  const runs = [];
  for (const status of ['in_progress', 'queued']) runs.push(...(await get(`actions/runs?status=${status}&per_page=100`)).workflow_runs);
  const jobsByRun = [];
  for (const run of runs) if (String(run.id) !== String(process.env.GITHUB_RUN_ID)) jobsByRun.push([run.id, (await get(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`)).jobs]);
  return macLoad(jobsByRun, process.env.GITHUB_RUN_ID);
};

async function main() {
  if (process.env.MAC_RUNNER_ON !== '1') answer(false, 'the repository variable MAC_RUNNER_ON is not 1: the owner\'s Mac is set aside, every part runs on GitHub');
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

  if (!process.env.GH_TOKEN) answer(false, 'no token to count the Mac\'s queue; every part runs on GitHub', 'warning');
  let q;
  try { q = await queue(); } catch (e) { answer(false, `the Mac's queue could not be counted (${String(e.message).split('\n')[0]}); every part runs on GitHub`, 'warning'); }
  if (!hasRoom(q)) answer(false, `the owner's Mac is awake but full (${q.running} running, ${q.waiting} waiting, ${RUNNERS} runners); every part runs on GitHub`);
  answer(true, `the owner's Mac said it was awake ${Math.max(0, age)} s before ${against} and has room (${q.running} of ${RUNNERS} runners busy, none waiting): its parts run there`);
}

if (isMainModule(import.meta.url)) await main();
