# CI in parts, and the owner's Mac as a runner

## Why

By 2026-12-05 `npm test` ran its files one after another: 21 to 32 minutes on each of
GitHub's runners (Linux on Node 20 and 22, Windows on 22), and 35 to 55 minutes from push to
green over that day's fifteen runs, once the queue was counted. The same files took 728
seconds in a row on the owner's M4. The owner chose (2026-12-05) to keep every platform
before a merge and make each faster, rather than gate pull requests on the Mac alone.

## What runs where (`.github/workflows/test.yml`)

- **Four parts per platform.** `scripts/testparts.mjs` reads the commands of `npm test` and
  deals them to four parts by their measured seconds, so a run takes about as long as its
  longest part. Linux (Node 20 and 22) and Windows each run all four. repotest (h) fails if
  the parts lose or repeat a command, or if test.yml runs fewer parts than it deals.
  `node scripts/testparts.mjs --list 4` prints the parts; `node scripts/testparts.mjs 2/4`
  runs one, as CI does.
- **The Mac adds macOS and takes Node 20.** When the Mac is awake, a same-repo run runs the
  four parts there on Node 20 and 22 (label `reelreader-mac`, Homebrew's ffmpeg), and Linux
  runs Node 22 only: 8 jobs asked of GitHub instead of 12 (the owner's choice, 2026-12-05,
  after a busy hour queued runs 20 minutes on the free plan's 20 jobs at once). When it is
  asleep, and for a fork's pull request, Linux runs Node 20 as well, as before the Mac.
- **The probe.** A job that asks for a self-hosted label waits up to a day for one, and the
  queue counts toward no timeout. So the `mac` job first asks whether the Mac is awake
  (`scripts/macrunner.mjs`), and only then are the Mac parts queued. The Mac says so itself:
  a LaunchAgent there (`scripts/macrunner-heartbeat.sh`, every two minutes, only while a
  reelreader runner is running) writes the time into the repository variable
  `MAC_RUNNER_SEEN`, with the `gh` sign-in the Mac already has. A heartbeat under five and a
  half minutes old is awake; older, missing or unreadable, the Mac parts are skipped with a
  notice saying why. No key is stored for any of it (ChromaGlass's probe asks the runners
  API, which needs a stored token with Administration rights). The repository variable
  `MAC_RUNNER_OFF=1` sets the Mac aside without touching it.
- **Awake and with room.** The Mac is three runners shared by every run; GitHub is twenty
  jobs at once. So the probe also counts, with the workflow's own token, the Mac jobs of other
  runs: any waiting for a runner, or all three running, and this run is GitHub's alone, Node 20
  included. On 2026-12-05, before this rule, eight pull requests each sent the Mac 8 parts and
  one run's last Mac part started two hours after the run began, its GitHub parts long green.
  `node scripts/macrunnertest.mjs` holds the counting.

## The fences (the repository is public)

A self-hosted runner runs whatever the workflow on the tested branch says, so:

1. A fork's pull request never reaches the `mac` job or the Mac parts (their `if:` names
   this repository as the head).
2. Every outside contributor's run waits for the owner's approval (Settings, Actions,
   General: "Require approval for all external contributors", set 2026-12-05).
3. The runner itself refuses every job but test.yml on main (push or by hand) or on a pull
   request whose head branch is in this repository (`scripts/macrunner-hook.sh`, its
   job-started hook). It runs from `~/.reelreader-runner/`, outside the runner's folder, so
   no branch and no runner update can edit it. `bash scripts/macrunner-hook.sh --selftest`
   runs it against every way a job can arrive; the `mac` job runs that self-test too.

A fork's pull request also sees no secret here: there is none.

A job on the Mac runs as the owner's user (as ChromaGlass's Mac runner does), so it could
read what that user can. What runs there is only this repository's own branches, which only
the owner and the owner's sessions push. A separate macOS user is PLAN R-7a.

## Sharing the Mac

The Mac is the owner's, and other work runs there that times itself on the same GPU and
cores: another project's films and timed checks, under that project's own lock. A test part
beside one spoils both, its timing lines and the other work's frame rate (on 2026-12-06 the
three runners ran through every timed run of the day there). So a job that the hook takes
then runs `~/.reelreader-runner/hold.sh`, when the host has put one there and made it
executable: the host decides in it what a job waits for and what it tells the rest of the Mac
while it runs. Nothing in this repository writes it or knows what it does; with none, nothing
waits. It is read at every job, so putting one there or changing it needs no runner restart.
The wait is inside the job's own clock, so the Mac job's limit is 155 minutes (a hold of up to two
hours, setup, and the tests) and the tests have 30 of their own on their step: with 30 for the whole
job, a film cancelled parts that had not begun a test (PLAN R-406).
A hold that fails is a warning and the job goes on. The self-test covers it: run after a
take, never after a refusal, a failing hold still a take.

Three parts run at once on the Mac, so a check that times itself would read the queue for a
core as much as its own code. The four timed checks (watchscaletest (g), watchfacestest (e),
watchstructuretest's specks, watcharctest (b)) carry a clock beside them
(`scripts/loadclock.mjs`, PLAN R-252) that measures how much slower than quiet the machine runs
during the section (how long a thread waits for a core, and on Apple's chips how much slower
than its fastest kept run, which the runner's tool cache holds as `reelreader-loadclock.json`)
and scales the time back before it meets the limit; the limits are the quiet machine's and are
unchanged.

## Setting it up (at the Mac, once)

```bash
bash scripts/macrunner-setup.sh              # three runners
```

from an up-to-date checkout, with `gh` signed in. It sets the approval policy, installs the
guard, downloads GitHub's runner (checked against the release's checksum) into
`~/actions-runner-reelreader`, `-2`, `-3`, registers each with the label `reelreader-mac`,
gives each its own `REELREADER_CACHE` and `TMPDIR` (so parts side by side share nothing, and
nothing touches the owner's own cache), starts each as a LaunchAgent, and starts the
heartbeat. Each step is
skipped when done; run it again after any change to the guard. ChromaGlass's runners
(`~/actions-runner`, `-2`) are registered to that repository and are not touched.

Keep the Mac awake on power. A Mac that sleeps after the probe said awake holds that run's
Mac parts until it wakes (PLAN R-7b): cancel the run and re-run all jobs, and the probe asks
again.

## Pausing or removing

```bash
for d in ~/actions-runner-reelreader*; do (cd "$d" && ./svc.sh stop); done   # start to resume
```

With no runner running, the heartbeat stops, and within about five minutes runs skip the Mac. To remove one for good: in its
folder `./svc.sh uninstall`, then `./config.sh remove --token <token>` with a removal token
from `gh api -X POST repos/jstevoh/reelreader/actions/runners/remove-token --jq .token`.
