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
 * queue. A Mac asleep, off or busy with a show would hold every pull request
 * at "pending" with nothing wrong in the code. So the question goes first to
 * the repository's runners API, and only a runner that is online gets the parts
 * (busy is fine: the Mac's parts are short, and a busy runner frees within
 * minutes; offline is not).
 *
 * The API needs a token GITHUB_TOKEN cannot be (listing runners is an
 * Administration permission): MAC_RUNNER_PROBE, a fine-grained token for this
 * repository only, with Administration: read. A fork's pull request never sees
 * the secret and never reaches this job (test.yml's `if:`). No token, a refused
 * one, an API that does not answer: each is `false` with a notice saying which,
 * never a red run.
 *
 *   GH_TOKEN=<token> node scripts/macrunner.mjs     (in CI)
 *   GH_TOKEN=$(gh auth token) node scripts/macrunner.mjs --dry   (by hand)
 */
import { appendFileSync } from 'node:fs';

export const LABEL = 'reelreader-mac';
const repo = process.env.GITHUB_REPOSITORY || 'jstevoh/reelreader';
const dry = process.argv.includes('--dry');

const answer = (mac, why, level = 'notice') => {
  console.log(`${process.env.GITHUB_ACTIONS ? `::${level} title=The owner's Mac::` : ''}${why}`);
  console.log(`mac=${mac}`);
  if (process.env.GITHUB_OUTPUT && !dry) appendFileSync(process.env.GITHUB_OUTPUT, `mac=${mac}\n`);
  process.exit(0);
};

if (process.env.MAC_RUNNER_OFF === '1') answer(false, 'the repository variable MAC_RUNNER_OFF is 1: the Mac is set aside, every part runs on GitHub');
if (!process.env.GH_TOKEN) answer(false, 'no MAC_RUNNER_PROBE secret, so nothing goes to the Mac (docs/mac-runner.md says how to make one)', 'warning');

let runners;
try {
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/runners?per_page=100`, {
    headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  ({ runners } = await r.json());
} catch (e) {
  answer(false, `the runners API did not answer (${String(e.message).split('\n')[0]}); an expired or refused MAC_RUNNER_PROBE reads this way. Every part runs on GitHub`, 'warning');
}
const ours = (runners || []).filter(r => r.labels?.some(l => l.name === LABEL));
for (const r of ours) console.log(`runner ${r.name}: ${r.status}${r.busy ? ', busy' : ''}`);
if (!ours.length) answer(false, `no runner labelled ${LABEL} is registered; every part runs on GitHub`);
const online = ours.filter(r => r.status === 'online');
if (!online.length) answer(false, "the owner's Mac is offline or asleep; every part runs on GitHub");
answer(true, `the owner's Mac is online (${online.map(r => r.name).join(', ')}): its parts run there`);
