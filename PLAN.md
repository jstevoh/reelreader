# reelreader plan

What is open, in order. Item ids keep the ids they had in the ChromaGlass plan (§47p, §47x),
where reelreader grew, so old commits and comments still find them; new items here are
`R-<n>`. Mark an item ~~shipped~~ in the PR that ships it, with the PR's number.

## Status

| Item | What | State |
|---|---|---|
| 0.1.0 | first public release: npm with provenance, plugin + marketplace, skill zip | ~~shipped~~ 2026-11-28 |
| R-1 | this repository becomes the source of truth (CLAUDE.md, this plan, repotest, skillzip) | ~~shipped~~ #1 |
| R-2 | structure and light read: cells and borders, edge profiles, light vs structure, focus and motion layers, specks, an "illustrated" index, with a known-answer set; built in ChromaGlass 2026-11-28 (its 47q-1), carried here | ~~shipped~~ #2 |
| R-3 | 0.2.0 release (R-1 + R-2), then ChromaGlass drops its copy and pins the package | ~~shipped~~ #4 (version bump; release run from the Actions tab) |
| 47p-5j | the refit reads groups: bands from the best of each group, agreement and `used` within the groups, leads with shuffled-marks p, row-list ratings, `--group` on a batch | ~~shipped~~ this PR |
| 47p-6f | npm trusted publishing: `release.yml` is ready; set the trusted publisher on npmjs.com (package reelreader, GitHub Actions, this repo, `release.yml`), release once by OIDC, then delete the `NPM_TOKEN` secret (it expires 2026-12-05) | owed (needs the owner's npm login) |

## Open: reads that misfire

- **47p-5c** a freeze is filed as a title card: on the test set's frozen take the Footage read
  drops 0:04.8 to 0:10.2 as a "title span", so the motion reads never meet it and the summary
  never prints what `freezes()` finds (4.7 to 10.3 s). Print the freezes; keep a still span that
  is the picture itself (not a card) in the reads.
- **47p-5d** a whole-picture turn reads as the liquid's own flow: the turned take (clockwise once
  every 8 s inside a fixed rim) reads own flow 17.2%/s, "fast, churning", whole-field only 31%,
  "one turn in 22 s". The affine fit takes out too little of a rotation inside a round mask; name
  a rigid turn and its true period.
- **47p-5e** the Footage read misfires on a slow dark liquid take: the good take gets four "still
  overlays" masked and three 0.4 s "title spans" dropped, with neither on the sheets.
- **47p-3b** an edited film of a liquid show (hard cuts) reads general; a drained or frozen take
  fails the light or motion cue. A sidecar or flag that says "this is liquid footage" for a
  program's own takes; a real show's splices (3 cuts a minute) should not flip it.
- **47p-3c** continuous, coloured footage on a dark ground that moves by itself reads liquid though
  it is not (neon street on a tripod, a VJ loop, a fish tank). A fourth cue, rigid motion (blocks
  moving as solid pieces), would tell them apart.
- **47x-17** own flow speed on a rigid slide is the read's own floor (0.11 to 0.16% of the width a
  second), so a ratio between two takes that only slide can still reach most of a step. Take the
  floor out, as carried does (47v-5), or compare under the floor as held.
- **47x-9** the overall read against itself: run two takes of one look and mark which sentences
  hold between takes, as 47x-2 did for the words. No check of its own yet.

## Open: features

- **R-4 fault and jitter reads** (from the old handoff's 7a): named detectors for drained, frozen,
  halo, seam and whole-plate turn, from the bad-take clips; they feed 47p-5c and 47p-5d.
- **47p-4b** the best moment judged on real footage (a real show, an edited film, an app take):
  is `best.mp4` the moment a person would pick? A liquid take may want the swell's peak.
- **47p-5f** refit from real ratings: done once in ChromaGlass (2026-11-28, 19 clips: the
  real-show card 0.59 over all, -0.05 among the 12 takes; the fit 0.17, not used). Its two
  faults are 47p-5j (shipped) and 47x-18. Next round: rate with groups.
- **47x-18** the card cannot rank one take against another: among ChromaGlass's 12 takes the
  real-show card agreed -0.05. The leads found by hand (coloured share -0.63, sound rms 0.63,
  hue spread 0.58) are what the refit's leads now print; a takes-only round spread on purpose
  along them would test them, and a canon built on the ones that hold would rank takes.
- **R-8** the grouped fit takes one set of bands, the union of each group's best. A card per
  group (a take graded against the best takes) would be finer for a program that knows its
  footage's group; `card-fit.json` would carry each group's bands and `loadFit` take a group.
- **R-9** the rating page's script is checked here only through its text and by hand in a
  browser (2026-11-28, Chromium: a prior entry's `group` and `source` saved back out). A browser
  check like ChromaGlass's `ratepagetest` would hold it, where CI has a browser.
- **47x-16** calibrate the report card's real-show bands with more real optical liquid shows, so
  leave-one-out scoring passes on at least five canons a row.
- **47p-5g** a shot's palette is its share of 64 colour bins: two greens a colourist calls
  different read as one. The design read's palette per shot would be finer, at a pass's cost.
- **47p-5h** the beat comes only from music with a steady pulse; ambient, rubato or a live band
  reads "no steady beat". A beat from the motion's own swells would read those.
- **47p-5i** the notes' themes read English words from a fixed list of fault names; another
  language, or an unlisted fault, comes up only as a repeated word.
- **47p-6e** watchmodetest stayed in ChromaGlass (it needs an app's settings map); a version of its
  general-versus-liquid cases with no map would cover the mode choice here.

## Open: platform and reach

- **47p-6d** native Windows untried: watch.mjs's run-as-command test compares a URL's pathname with
  a resolved path, which differs on a drive letter. macOS, Linux and WSL work.
- **47x-6b** confirm the self-test and words tests on macOS with Homebrew's default ffmpeg and with
  ffmpeg-full.
- **47p-6c** community lists (awesome-claude-skills, awesome-claude-plugins, marketplaces):
  submissions drafted; post only with the owner's OK.
- **R-5** the plugin validator warns there is no icon: add one.
- **R-6** the structure read's gaps-to-targets step (`structuretargets`, each gap turned into
  the control that gives it) is ChromaGlass's own layer and stays there; a general version
  (gaps between any two reads, in words) would serve anyone comparing their take to a film.
- **R-7** the structure read costs about a minute and a half of its test here (55 checks in
  82 s on the cloud); `npm test` is now past ten minutes. If CI time grows, split the test
  jobs rather than drop checks.

Later, not now: photosensitivity (flash) screening, real units (mm/s), dance and pose, "what is
in it". The reference library stays private and ships empty.

## Failed

Nothing tried here yet. Add each approach that did not work, with why, so it is not retried.
