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
- **The Mac adds macOS; it replaces nothing.** When the Mac is awake, a same-repo run also
  runs the four parts there (label `reelreader-mac`, Node 22, Homebrew's ffmpeg). When it is
  not, the run is what it was before the Mac.
- **The probe.** A job that asks for a self-hosted label waits up to a day for one, and the
  queue counts toward no timeout. So the `mac` job first asks GitHub's runners API whether a
  `reelreader-mac` runner is online (`scripts/macrunner.mjs`), and only then are the Mac
  parts queued. It needs the secret `MAC_RUNNER_PROBE`: a fine-grained token for this
  repository only, Administration read-only. No token, an expired one, or no answer: the Mac
  parts are skipped, with a notice saying why. The repository variable `MAC_RUNNER_OFF=1` sets
  the Mac aside without touching it.

## The fences (the repository is public)

A self-hosted runner runs whatever the workflow on the tested branch says, so:

1. A fork's pull request never reaches the `mac` job or the Mac parts (their `if:` names
   this repository as the head), and never sees the probe's secret.
2. Every outside contributor's run waits for the owner's approval (Settings, Actions,
   General: "Require approval for all external contributors", set 2026-12-05).
3. The runner itself refuses every job but test.yml on main (push or by hand) or on a pull
   request whose head branch is in this repository (`scripts/macrunner-hook.sh`, its
   job-started hook). It runs from `~/.reelreader-runner/`, outside the runner's folder, so
   no branch and no runner update can edit it. `bash scripts/macrunner-hook.sh --selftest`
   runs it against every way a job can arrive; the `mac` job runs that self-test too.

A job on the Mac runs as the owner's user (as ChromaGlass's Mac runner does), so it could
read what that user can. What runs there is only this repository's own branches, which only
the owner and the owner's sessions push. A separate macOS user is PLAN R-7a.

## Setting it up (at the Mac, once)

```bash
bash scripts/macrunner-setup.sh              # three runners
```

from an up-to-date checkout, with `gh` signed in. It sets the approval policy, installs the
guard, downloads GitHub's runner (checked against the release's checksum) into
`~/actions-runner-reelreader`, `-2`, `-3`, registers each with the label `reelreader-mac`,
gives each its own `REELREADER_CACHE` and `TMPDIR` (so parts side by side share nothing, and
nothing touches the owner's own cache), and starts each as a LaunchAgent. Each step is
skipped when done; run it again after any change to the guard. ChromaGlass's runners
(`~/actions-runner`, `-2`) are registered to that repository and are not touched.

Then make the probe's token on github.com (Settings, Developer settings, Fine-grained
tokens: only this repository, Administration read-only) and store it as the repository
secret `MAC_RUNNER_PROBE`.

Keep the Mac awake on power. A Mac that sleeps after the probe said awake holds that run's
Mac parts until it wakes (PLAN R-7b): cancel the run and re-run all jobs, and the probe asks
again.

## Pausing or removing

```bash
for d in ~/actions-runner-reelreader*; do (cd "$d" && ./svc.sh stop); done   # start to resume
```

A stopped runner is offline to the probe, so runs skip the Mac. To remove one for good: in its
folder `./svc.sh uninstall`, then `./config.sh remove --token <token>` with a removal token
from `gh api -X POST repos/jstevoh/reelreader/actions/runners/remove-token --jq .token`.
