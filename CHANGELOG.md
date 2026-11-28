# Changelog

## Unreleased

- reelreader for Codex and Antigravity. `reelreader install [--agent codex|antigravity|claude]
  [--project]` puts the skill, with its scripts inside, where each agent reads skills
  (`~/.agents/skills` for Codex; a project's `.agents/skills` for both; a plugin through `agy`
  for Antigravity user-wide), and `reelreader update` rewrites every copy it put anywhere at the
  running version. `reelreader --version` says the version and whether npm has a newer one. The
  repository is also a Codex plugin marketplace (`codex plugin marketplace add
  jstevoh/reelreader`) and an Antigravity plugin (`agy plugin install <this repository>`); its
  `.codex-plugin`, `.antigravity-plugin` and `.agents/plugins` files are made by
  `scripts/agentfiles.mjs` from package.json and the Claude Code plugin, and repotest fails when
  they drift. The skill is one file for every agent. New module `scripts/watchinstall.mjs`
  (`source`, `stageSkill`, `agentManifests`, `installOne`, `findInstalls`, `command`); the skill
  zip is made by its `stageSkill`, and now carries a `.reelreader.json` stamp with its version.
- A frozen picture is no longer taken for a title card and dropped: the summary's header and
  Overall name each freeze ("It freezes from 0:05.0 to 0:10.1"), and the flow is read outside
  it. A title card must now stand apart from the footage on every side it has; cards spliced or
  faded in are still found.
- A rigid turn (a turned dish, a rolling camera) is found by turning the picture itself, named
  with its sense and period in the header, the Overall and the rotation line, and taken out of
  the flow: the test set's turned take reads one turn in 7.9 s and its own flow 3.3% of the width
  a second (it read 17.2%, "fast, churning"). `physicsSummary` returns `turn`, and takes a
  `still` mask; `watchVideo` returns `freezes`; `FREEZE_READ` is exported.

## 0.2.0 (2026-11-28)

- A structure and light read: what each frame is made of and where its light sits. Cells and
  borders (size, sides, junction angles against Plateau's 120°, border thickness), edge
  profiles (step, line, double line, halo), light against structure (dark-field index, colour
  of interiors, borders and nodes, specular highlights, lateral colour fringe), a speck census,
  focus layers and motion layers (own motion, camera glide with parallax, turn with its centre),
  and an illustrated index with its parts. In every summary and `design.json`, and on its own
  for stills: `node scripts/watchstructure.mjs <video or image>`. Held by
  `scripts/watchstructuretest.mjs`. The physics read's turn line says "no turn" when the curl
  is a camera glide's parallax.
- This repository is now where reelreader is made (it was a build of the project it grew in):
  `PLAN.md`, `CLAUDE.md` for contributors, and `scripts/repotest.mjs` in `npm test`, which
  holds the package whole on every pull request.
- The skill zip is made by `scripts/skillzip.mjs`, the same build the tests unzip and run; the
  release workflow runs `npm test` before it publishes.

## 0.1.0 (2026-11-28)

First public release.

- Watch a file or a link (anything yt-dlp fetches): contact sheets, a slit-scan timeline,
  per-frame numbers, a design read, a motion read, the overall arc in words, a shot list with
  cuts on the beat, and one self-contained `report.html` with the clip's best moment.
- A general read for any footage, and a liquid read (physics, report card) for liquid light
  shows, chosen from the footage itself or by `--liquid` / `--general`.
- `--vs` and `--before/--after` comparisons, a reference library (`--keep`, `--refs`).
- `--batch` over a folder, a playlist or a list, with a ranked table and an offline rating
  page; `--refit` fits the report card to your own ratings; `--notes` finds what your notes
  keep saying.
- A judging skill for Claude (honesty rules, lenses for editors, colourists, VJs and anyone),
  a helper agent, a `/reelreader` command, and a test set of four clips with known answers.
