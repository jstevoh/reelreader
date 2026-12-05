#!/usr/bin/env bash
# Set up the owner's Mac as reelreader's self-hosted runners (a repository
# tool, never packed; docs/mac-runner.md). Run at the Mac, from an up-to-date
# checkout of main, as the owner (not root). Each step is skipped when done.
#
#   bash scripts/macrunner-setup.sh            three runners
#   bash scripts/macrunner-setup.sh --runners 2
#
# Needs `gh` signed in with admin rights on the repository (for the
# registration token and the approval policy).
#
# What it does, and why:
#   - Sets the repository so every outside contributor's workflow run waits for
#     the owner's approval: a fork's pull request brings its own workflow.
#   - Copies scripts/macrunner-hook.sh to ~/.reelreader-runner/job-started.sh,
#     outside every runner's folder, where neither a job nor a runner update can
#     rewrite it, and names it in each runner's .env as the job-started hook.
#     Run this again after a change to the hook.
#   - Downloads GitHub's runner (checked against the release's checksum) into
#     ~/actions-runner-reelreader, -2, -3, registers each with the label
#     reelreader-mac, and starts it as a LaunchAgent, as the owner.
#   - Gives each runner a cache and a temporary folder of its own (its .env),
#     so parts running side by side never share reelreader's cache or the
#     owner's own, and no update check reaches the network from a test.
#   - Installs the heartbeat (scripts/macrunner-heartbeat.sh) as a LaunchAgent
#     that, every two minutes while a runner runs, writes the time into the
#     repository variable MAC_RUNNER_SEEN, which test.yml reads to decide
#     whether to send parts here. It uses gh's sign-in on this Mac; no key is
#     stored anywhere.
set -euo pipefail
REPO=jstevoh/reelreader
LABEL=reelreader-mac
COUNT=3
[ "${1:-}" = --runners ] && COUNT="${2:?--runners needs a count}"
case "$COUNT" in 1 | 2 | 3) ;; *) echo "--runners takes 1, 2 or 3" >&2; exit 2 ;; esac
[ "$(uname -s)" = Darwin ] || { echo "this is for the owner's Mac" >&2; exit 2; }
[ "$(id -u)" != 0 ] || { echo "run as the owner, not root" >&2; exit 2; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"

echo "== outside contributors' runs wait for approval"
gh api -X PUT "repos/$REPO/actions/permissions/fork-pr-contributor-approval" -f approval_policy=all_external_contributors
gh api "repos/$REPO/actions/permissions/fork-pr-contributor-approval" --jq .approval_policy

echo "== the guard"
bash "$HERE/scripts/macrunner-hook.sh" --selftest | tail -1
mkdir -p "$HOME/.reelreader-runner"
install -m 0555 "$HERE/scripts/macrunner-hook.sh" "$HOME/.reelreader-runner/job-started.sh"

echo "== the runner release"
REL="$(gh api repos/actions/runner/releases/latest)"
VER="$(printf '%s' "$REL" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).tag_name.replace(/^v/,"")))')"
TGZ="actions-runner-osx-arm64-$VER.tar.gz"
SUM="$(printf '%s' "$REL" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const b=JSON.parse(s).body;const m=b.match(/BEGIN SHA osx-arm64 -->\s*([0-9a-f]{64})/);console.log(m?m[1]:"")})')"
[ -n "$SUM" ] || { echo "no osx-arm64 checksum in the release notes of $VER" >&2; exit 1; }
CACHE="$HOME/.reelreader-runner/$TGZ"
[ -f "$CACHE" ] || curl -fsSL -o "$CACHE" "https://github.com/actions/runner/releases/download/v$VER/$TGZ"
echo "$SUM  $CACHE" | shasum -a 256 -c -

for i in $(seq 1 "$COUNT"); do
  NAME="reelreader-mac"; DIR="$HOME/actions-runner-reelreader"
  [ "$i" = 1 ] || { NAME="reelreader-mac-$i"; DIR="$HOME/actions-runner-reelreader-$i"; }
  echo "== $NAME in $DIR"
  mkdir -p "$DIR"
  [ -x "$DIR/config.sh" ] || tar -xzf "$CACHE" -C "$DIR"
  if [ ! -f "$DIR/.runner" ]; then
    TOKEN="$(gh api -X POST "repos/$REPO/actions/runners/registration-token" --jq .token)"
    (cd "$DIR" && ./config.sh --unattended --url "https://github.com/$REPO" --token "$TOKEN" \
      --name "$NAME" --labels "$LABEL" --work _work --replace)
  fi
  mkdir -p "$DIR/_cache" "$DIR/_tmp"
  touch "$DIR/.env"
  for kv in "ACTIONS_RUNNER_HOOK_JOB_STARTED=$HOME/.reelreader-runner/job-started.sh" \
            "REELREADER_CACHE=$DIR/_cache" "TMPDIR=$DIR/_tmp/" "REELREADER_NO_UPDATE_CHECK=1"; do
    k="${kv%%=*}"
    grep -v "^$k=" "$DIR/.env" > "$DIR/.env.new" || true
    echo "$kv" >> "$DIR/.env.new"
    mv "$DIR/.env.new" "$DIR/.env"
  done
  # The service reads .env when it starts, so a changed .env needs a restart.
  (
    cd "$DIR"
    if ./svc.sh status 2>&1 | grep -q 'not installed'; then ./svc.sh install; fi
    ./svc.sh stop > /dev/null 2>&1 || true
    ./svc.sh start
  )
done

echo "== the heartbeat"
install -m 0555 "$HERE/scripts/macrunner-heartbeat.sh" "$HOME/.reelreader-runner/heartbeat.sh"
PLIST="$HOME/Library/LaunchAgents/org.omnibrains.reelreader-heartbeat.plist"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>org.omnibrains.reelreader-heartbeat</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$HOME/.reelreader-runner/heartbeat.sh</string></array>
  <key>StartInterval</key><integer>120</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$HOME/.reelreader-runner/heartbeat.log</string>
  <key>StandardErrorPath</key><string>$HOME/.reelreader-runner/heartbeat.log</string>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)" "$PLIST" 2> /dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
sleep 5
gh variable get MAC_RUNNER_SEEN --repo "$REPO" | xargs -I{} sh -c 'echo "MAC_RUNNER_SEEN {} ($(( $(date +%s) - {} )) s ago)"'

echo "== what GitHub sees"
gh api "repos/$REPO/actions/runners" --jq '.runners[] | "\(.name): \(.status)\(if .busy then ", busy" else "" end) [\([.labels[].name] | join(","))]"'
