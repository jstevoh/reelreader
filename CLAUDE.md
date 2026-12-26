# reelreader: working here

reelreader reads how a video looks and moves (contact sheets, a slit-scan timeline, a shot
list, motion, colour, light, form, cuts and sound) and ships four ways from this repository:
the npm package (`npx reelreader`), a Claude Code plugin that is its own marketplace, a skill
zip for the Claude apps, and the page on omnibrains.org. MIT. **This repository is public.**

It grew inside the ChromaGlass project and was built from that project's source until 0.2.0.
Since then this repository is the source of truth: every change to reelreader lands here, by
pull request, and ChromaGlass consumes the published package like anyone else.

## Before starting

- Read `PLAN.md`: what is open, in what order, and what was tried and failed.
- Look at open pull requests so two sessions do not build the same thing.
- Antigravity builds here too, on `antigravity/…` branches (`docs/handoff.md`: who takes what,
  what merges by itself). Take any open pull request labelled `review-owed` or `owed-claude`.

## Where things live

- `scripts/watch.mjs` is the command and the library entry; `scripts/watch*.mjs` are its reads
  (design, physics, cuts, shots, report, batch, refit, notes, config). The comments say why
  each measure is the way it is and where it was calibrated: keep that style, prose, at length.
- `scripts/*test.mjs` are the tests; `scripts/repotest.mjs`, `scripts/skillzip.mjs` and `scripts/agentfiles.mjs` are tools
  for this repository only (never packed).
- `skills/reelreader/` the judging skill, its words guide, evals and the test set with known
  answers; `agents/` the helper agent (a copy of the skill's); `commands/` the `/reelreader`
  command; `.claude-plugin/` the plugin and marketplace files. `directory/` the listing in Anthropic's
  plugin directory: text and pictures only (no scripts, as the directory requires of an
  unverified organization), the same skill and agent byte for byte (repotest (b)) and a
  command that calls the npm package. Change the skill or agent in both places.
- `scripts/watchinstall.mjs` `reelreader install` and `update` for Codex, Antigravity and Claude
  Code; `.codex-plugin/`, `.antigravity-plugin/` and `.agents/plugins/` are made by
  `scripts/agentfiles.mjs` (a repository tool, never packed), never edited by hand.
- `bin/reelreader.mjs` the npm command. `docs/demo/` the README's real run.

Other programs import the modules by path (`reelreader/scripts/watch.mjs`), so an exported
function's name and arguments are the package's API: a change that breaks one is a minor
version while we are 0.x, and says so in `CHANGELOG.md`.

## Rules

- **Nothing private.** No home or machine folder, no email address, no model's name, no
  person's name in any file, commit or PR: write "the owner". `scripts/repotest.mjs` (c) scans
  every text file and fails the build on a hit; never loosen it, rephrase the line.
- **Every claim has a check.** A new measure comes with a known-answer test (made clips or the
  test set) in `scripts/*test.mjs`, run from `npm test`; repotest (a) fails on a test that
  `npm test` does not run. Never loosen, skip or delete a check to get green: find why it is red.
- **Every module is packed.** A new `scripts/watch*.mjs` goes in package.json's `files` (repotest
  (a) fails until it does).
- **General first.** reelreader watches anyone's footage. Anything that knows about one app (a
  settings map, an app's own places) lives in that app's repository and reaches reelreader
  through `reelreader.config.json` (see `scripts/watchconfig.mjs`).
- Commit messages say what was wrong, what changed and what it measured, numbers before and
  after.

## Checks

`npm test` (about ten minutes: the self-test, every test, then repotest). While fixing one
failure, rerun only that test file. Needs Node 20+ and ffmpeg (`apt-get install ffmpeg`).
CI runs `npm test` in parts side by side (`scripts/testparts.mjs`) on Linux (Node 20 and 22),
Windows and macOS for every pull request and push to main, all on GitHub's machines; the
owner's Mac is set aside unless the repository variable `MAC_RUNNER_ON` is 1 (`docs/mac-runner.md`).

## Ship fast

- One PR per piece of work, a draft until CI is green; squash-merge as soon as it is green,
  without asking. After a merge, restart the working branch from main.
- Every PR updates `PLAN.md`: mark what it ships, add any new gap or idea found on the way.
- A thread whose PR merged ends there; the next piece gets a new thread. Handoffs are short:
  what shipped, what is open, the traps, the commands, and what was tried and failed.

## Releasing

1. Raise the version in `package.json`, `.claude-plugin/plugin.json`,
   `.claude-plugin/marketplace.json` and `directory/.claude-plugin/plugin.json` (repotest (b)
   holds them equal), run `node scripts/agentfiles.mjs` (it makes the Codex and Antigravity
   plugin files from those; repotest (b) fails until it is run) and add its section to
   `CHANGELOG.md` (the release notes are cut from it). Merge that PR.
2. Run the `release` workflow from the Actions tab on main (workflow_dispatch; cloud sessions
   cannot push tags). It runs the tests, makes the tag `v<version>` at that commit, puts the
   skill zip on the GitHub release and publishes to npm with provenance.
3. npm publishes by trusted publishing (OIDC from `release.yml`, set on the package's npm
   page for this repository and `release.yml`): no npm token is stored anywhere. Renaming
   `release.yml` breaks publishing until the trusted publisher on npmjs.com is changed too.
4. Then bump consumers that pin it (ChromaGlass pins an exact version).
