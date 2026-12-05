#!/usr/bin/env bash
# The owner's Mac says it can take reelreader's Mac parts (a repository tool,
# never packed; docs/mac-runner.md).
#
# A LaunchAgent runs this every two minutes (scripts/macrunner-setup.sh
# installs it as ~/.reelreader-runner/heartbeat.sh). While at least one
# reelreader runner is running here, it writes the time into the repository
# variable MAC_RUNNER_SEEN, which test.yml's probe (scripts/macrunner.mjs)
# reads to decide whether to send parts to the Mac. A Mac asleep writes
# nothing, so its heartbeat ages and runs stop asking for it within about five
# minutes. It writes with `gh`'s own sign-in on this Mac: no key is stored
# anywhere for it.
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
REPO=jstevoh/reelreader
pgrep -f "actions-runner-reelreader[^ ]*/bin/Runner.Listener" > /dev/null || { echo "no reelreader runner is running: no heartbeat"; exit 0; }
gh variable set MAC_RUNNER_SEEN --repo "$REPO" --body "$(date +%s)"
