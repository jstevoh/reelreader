# Agents working here

`CLAUDE.md` holds this repository's rules for every agent, whatever tool runs it: read it
first, then your item in `PLAN.md` (grep its id; the plan is long). If you are not Claude
Code, read `docs/handoff.md` next: who takes what, what your pull request says, and what
merges by itself.

- One plan item, one pull request, on an `antigravity/<item>-<slug>` branch, opened as a draft.
- Add a check line that fails on the code as it was. Never change, loosen, move or delete a
  line already in a test; if one is in your way, leave it red and say so under `Left:`.
- Run the test files your change touches and `node scripts/repotest.mjs`, one at a time. CI runs
  the rest.
- Quote what each command printed, before and after, never "passed".
- Nothing private in a file, a commit or a pull request: no home or machine folder, no address,
  no person's name, no model's name.
- Never merge, release or publish, and leave `.github/`, versions, the plugin folders and the
  skill to Claude Code.
