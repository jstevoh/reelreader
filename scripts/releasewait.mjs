#!/usr/bin/env node
/**
 * `node scripts/releasewait.mjs`: wait for main's own CI run on the commit
 * being released, and pass or fail with it (release.yml's `reuse_ci`; a
 * repository tool, never packed).
 *
 * Why not a clock. The step used to look ninety times, half a minute apart, and
 * give up: 45 minutes for the queue and the run together. On 2026-12-06 it gave
 * up twice while nothing was wrong (PLAN R-250): main's run sat queued behind
 * other pull requests' runs, and by the retry two more had merged, so the
 * release had moved to another commit and started waiting again. How long a
 * queue is says nothing about the commit. So what ends the wait is the run
 * itself: it goes on for as long as GitHub says the run is queued or running,
 * ends well when the run passed, and ends badly at once when it failed, or
 * when one of its jobs has (the run's other parts go on for half an hour after
 * the first red one, and nothing they find can make it green).
 *
 * Two limits are left, for the cases with no run to follow. A commit with no
 * run at all after NO_RUN_MIN minutes will not grow one (test.yml was not
 * started, or the commit is not main's), and MAX_MIN stops a run GitHub has
 * lost before the job's own six hours do, with a line that says so. A call to
 * GitHub that fails is not an answer: it is asked again at the next look, and
 * NO_RUN_MIN of nothing but failures ends it.
 */
import { spawnSync } from 'node:child_process';
import { isMainModule } from './watchtools.mjs';

export const NO_RUN_MIN = 10, MAX_MIN = 300, EVERY_SEC = 30;

/**
 * { ok, line }. `api(path)` answers GitHub's REST path as an object and throws
 * when it cannot; `sleep(ms)` and `now()` are given so a test can run hours in
 * no time; `say` gets a line whenever what is waited for changes.
 */
export async function ciWait({ repo, sha, workflow = 'test.yml', api, sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now, say = () => {} }) {
  const t0 = now(), min = () => Math.floor((now() - t0) / 60_000);
  let seen = t0, last = '';
  for (;;) {
    let state = 'no run yet', why = '';
    try {
      const run = (await api(`repos/${repo}/actions/workflows/${workflow}/runs?head_sha=${sha}&event=push&per_page=1`)).workflow_runs?.[0];
      if (run) {
        seen = now();
        if (run.status === 'completed') return { ok: run.conclusion === 'success', line: `CI on ${sha} ended ${run.conclusion}: ${run.html_url}` };
        state = run.status;
        const bad = ((await api(`repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`)).jobs ?? []).find(j => ['failure', 'timed_out', 'startup_failure'].includes(j.conclusion));
        if (bad) return { ok: false, line: `CI on ${sha} has failed in "${bad.name}" (its other jobs are still going): ${run.html_url}` };
      }
    } catch (e) { why = ` (GitHub did not answer: ${String(e.message).split('\n')[0]})`; }
    if (state === 'no run yet' && now() - seen >= NO_RUN_MIN * 60_000) return { ok: false, line: `no CI run on ${sha} in ${NO_RUN_MIN} minutes${why}` };
    if (min() >= MAX_MIN) return { ok: false, line: `CI on ${sha} is still ${state} after ${MAX_MIN} minutes${why}` };
    if (state + why !== last) say(`CI on ${sha}: ${state}${why}, waiting (${min()} min so far)`);
    last = state + why;
    await sleep(EVERY_SEC * 1000);
  }
}

if (isMainModule(import.meta.url)) {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha } = process.env;
  if (!repo || !sha) { console.error('releasewait: runs in a GitHub workflow (GITHUB_REPOSITORY and GITHUB_SHA)'); process.exit(2); }
  const api = p => {
    const r = spawnSync('gh', ['api', p], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
    if (r.status !== 0) throw new Error((r.stderr || r.error?.message || `gh exited ${r.status}`).trim());
    return JSON.parse(r.stdout);
  };
  const { ok, line } = await ciWait({ repo, sha, api, say: l => console.log(l) });
  console.log(ok ? line : `::error::${line}`);
  process.exit(ok ? 0 : 1);
}
