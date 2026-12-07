#!/usr/bin/env bash
# The owner's Mac takes only test.yml, for this repository's own branches and
# main (a repository tool, never packed; docs/mac-runner.md).
#
# GitHub's runner calls this before every job it takes, as the job-started hook
# (ACTIONS_RUNNER_HOOK_JOB_STARTED in the runner's .env, which
# scripts/macrunner-setup.sh writes), and fails the job before its first step
# when this exits non-zero.
#
# Why the runner itself has to refuse, and not only test.yml's `if:`: this
# repository is public, and the workflow a run follows is the one on the branch
# being tested. A fork's pull request can carry a workflow of its own that asks
# for the Mac's label by name. Two fences keep it off: every outside
# contributor's run waits for the owner's approval (Settings, Actions, General,
# set 2026-12-05 to all external contributors), and this hook, which lives on
# the Mac outside the runner's folder, where no branch and no runner update can
# rewrite it, refuses any job that is not
#   - test.yml, on a push to main or a run by hand on main, or
#   - test.yml, on a pull request whose head branch is in this repository.
# A `pull_request_target` or `workflow_run` run carries main's ref but can be
# started by a fork, which is why the event is named and not only the ref.
# Anything missing or unreadable is a refusal.
#
# Then the host's hold, if the Mac has one. The Mac is the owner's, and other
# work runs there that times itself on the same GPU and cores (another
# project's films and timed checks, under that project's own lock). A test
# part beside one spoils both: the part's timing lines and the other work's
# frame rate. So a job that is taken runs ~/.reelreader-runner/hold.sh when
# that file is there and executable, and the host decides there what a job
# waits for and what it tells the rest of the Mac while it runs. reelreader
# knows nothing of it: no hold, nothing waits. The hold lives beside this
# hook, outside every runner's folder, for the same reason this does. A hold
# that fails is a warning and the job goes on: it is the host's courtesy, not
# a fence. (Its exit code is the hold's own; a refusal above never reaches it.)
#
#   bash scripts/macrunner-hook.sh --selftest
set -uo pipefail
REPO=jstevoh/reelreader
WF=".github/workflows/test.yml"

refuse() { echo "::error title=Not a job for the owner's Mac::$1 (docs/mac-runner.md)"; exit 1; }

# The pull request's head repository, from the event file the runner hands the
# job. node reads it: the Mac has it, and so does every machine the self-test
# runs on.
head_repo() {
  [ -r "${GITHUB_EVENT_PATH:-}" ] || return 1
  node -e 'const e = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(String(e.pull_request?.head?.repo?.full_name ?? ""))' "$GITHUB_EVENT_PATH" 2>/dev/null
}

check() {
  [ "${GITHUB_REPOSITORY:-}" = "$REPO" ] || refuse "repository '${GITHUB_REPOSITORY:-}' is not $REPO"
  case "${GITHUB_EVENT_NAME:-}" in
    push | workflow_dispatch)
      [ "${GITHUB_REF:-}" = refs/heads/main ] || refuse "ref '${GITHUB_REF:-}' is not main"
      [ "${GITHUB_WORKFLOW_REF:-}" = "$REPO/$WF@refs/heads/main" ] || refuse "workflow '${GITHUB_WORKFLOW_REF:-}' is not main's test.yml"
      ;;
    pull_request)
      case "${GITHUB_WORKFLOW_REF:-}" in
        "$REPO/$WF@refs/pull/"*/merge) ;;
        *) refuse "workflow '${GITHUB_WORKFLOW_REF:-}' is not a pull request's test.yml" ;;
      esac
      local head
      head="$(head_repo)" || refuse "the pull request's event could not be read"
      [ "$head" = "$REPO" ] || refuse "the pull request comes from '$head', not a branch of $REPO"
      ;;
    *) refuse "event '${GITHUB_EVENT_NAME:-}' is not a push, a run by hand or a pull request" ;;
  esac
  echo "test.yml ($GITHUB_EVENT_NAME, run ${GITHUB_RUN_ID:-?}): taken"
}

hold() {
  local h="${HOME:-}/.reelreader-runner/hold.sh"
  [ -n "${HOME:-}" ] && [ -x "$h" ] || return 0
  "$h" || echo "::warning title=The host's hold failed::$h exited $?; the job goes on (docs/mac-runner.md)"
  return 0
}

if [ "${1:-}" != --selftest ]; then check; hold; exit 0; fi

# Every way a job can arrive, and what the guard must say. Each case runs the
# guard in a clean environment holding only the variables given.
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
printf '{"pull_request":{"head":{"repo":{"full_name":"%s"}}}}' "$REPO" > "$tmp/own.json"
printf '{"pull_request":{"head":{"repo":{"full_name":"someone/reelreader"}}}}' > "$tmp/fork.json"
printf '{"pull_request":{"head":{"repo":null}}}' > "$tmp/gone.json"
printf 'not json' > "$tmp/bad.json"
pass=0 fail=0
expect() {
  local want="$1"; shift
  if env -i PATH="$PATH" "$@" bash "$0" > /dev/null 2>&1; then got=take; else got=refuse; fi
  if [ "$got" = "$want" ]; then pass=$((pass + 1)); echo " ok   $want: $*"; else fail=$((fail + 1)); echo " FAIL wanted $want, got $got: $*"; fi
}
R="GITHUB_REPOSITORY=$REPO"
M="GITHUB_WORKFLOW_REF=$REPO/$WF@refs/heads/main"
P="GITHUB_WORKFLOW_REF=$REPO/$WF@refs/pull/7/merge"
expect take    $R GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main "$M"
expect take    $R GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REF=refs/heads/main "$M"
expect take    $R GITHUB_EVENT_NAME=pull_request GITHUB_REF=refs/pull/7/merge "$P" GITHUB_EVENT_PATH="$tmp/own.json"
expect refuse  $R GITHUB_EVENT_NAME=pull_request GITHUB_REF=refs/pull/7/merge "$P" GITHUB_EVENT_PATH="$tmp/fork.json"
expect refuse  $R GITHUB_EVENT_NAME=pull_request GITHUB_REF=refs/pull/7/merge "$P" GITHUB_EVENT_PATH="$tmp/gone.json"
expect refuse  $R GITHUB_EVENT_NAME=pull_request GITHUB_REF=refs/pull/7/merge "$P" GITHUB_EVENT_PATH="$tmp/bad.json"
expect refuse  $R GITHUB_EVENT_NAME=pull_request GITHUB_REF=refs/pull/7/merge "$P"
expect refuse  $R GITHUB_EVENT_NAME=pull_request GITHUB_REF=refs/pull/7/merge GITHUB_WORKFLOW_REF=$REPO/.github/workflows/mine.yml@refs/pull/7/merge GITHUB_EVENT_PATH="$tmp/own.json"
expect refuse  $R GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/claude/x GITHUB_WORKFLOW_REF=$REPO/$WF@refs/heads/claude/x
expect refuse  $R GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REF=refs/heads/claude/x GITHUB_WORKFLOW_REF=$REPO/$WF@refs/heads/claude/x
expect refuse  $R GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main GITHUB_WORKFLOW_REF=$REPO/.github/workflows/mine.yml@refs/heads/main
expect refuse  $R GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main
expect refuse  $R GITHUB_EVENT_NAME=pull_request_target GITHUB_REF=refs/heads/main "$M" GITHUB_EVENT_PATH="$tmp/own.json"
expect refuse  $R GITHUB_EVENT_NAME=workflow_run GITHUB_REF=refs/heads/main "$M"
expect refuse  $R GITHUB_EVENT_NAME=schedule GITHUB_REF=refs/heads/main "$M"
expect refuse  GITHUB_REPOSITORY=someone/reelreader GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main GITHUB_WORKFLOW_REF=someone/reelreader/$WF@refs/heads/main
expect refuse  GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main "$M"
expect refuse

# The host's hold: run after a take, never after a refusal; a failing hold
# leaves the job taken; no hold file, or one not executable, is no hold.
H="$tmp/home"; mkdir -p "$H/.reelreader-runner"
TAKE="$R GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main $M"
printf '#!/usr/bin/env bash\necho held >> "%s/held"\n' "$tmp" > "$H/.reelreader-runner/hold.sh"; chmod +x "$H/.reelreader-runner/hold.sh"
heldif() {
  local want="$1" what="$2"; shift 2
  local n; n=$(cat "$tmp/held" 2>/dev/null | wc -l | tr -d ' ')
  if [ "$n" = "$want" ]; then pass=$((pass + 1)); echo " ok   $what"; else fail=$((fail + 1)); echo " FAIL $what (the hold ran $n times, wanted $want)"; fi
}
rm -f "$tmp/held"; expect take    HOME="$H" $TAKE; heldif 1 "a taken job runs the host's hold"
rm -f "$tmp/held"; expect refuse  HOME="$H" $R GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/claude/x; heldif 0 "a refused job never reaches it"
printf '#!/usr/bin/env bash\necho held >> "%s/held"; exit 3\n' "$tmp" > "$H/.reelreader-runner/hold.sh"
rm -f "$tmp/held"; expect take    HOME="$H" $TAKE; heldif 1 "a failing hold leaves the job taken"
chmod -x "$H/.reelreader-runner/hold.sh"
rm -f "$tmp/held"; expect take    HOME="$H" $TAKE; heldif 0 "a hold that is not executable is no hold"
echo "$pass passed, $fail failed"
[ "$fail" = 0 ] && [ "$pass" -gt 0 ]
