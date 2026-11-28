# reelreader plan

What is open, in order. Item ids keep the ids they had in the ChromaGlass plan (§47p, §47x),
where reelreader grew, so old commits and comments still find them; new items here are
`R-<n>`. Mark an item ~~shipped~~ in the PR that ships it, with the PR's number.

## Status

| Item | What | State |
|---|---|---|
| 0.1.0 | first public release: npm with provenance, plugin + marketplace, skill zip | ~~shipped~~ 2026-11-28 |
| R-1 | this repository becomes the source of truth (CLAUDE.md, this plan, repotest, skillzip) | ~~shipped~~ #1 |
| R-2 | structure and light read: cells and borders, edge profiles, light vs structure, focus and motion layers, specks, an "illustrated" index, with a known-answer set; built in ChromaGlass 2026-11-28 as 47q-1, carried here | this PR |
| R-3 | 0.2.0 release (R-1 + R-2), then ChromaGlass drops its copy and pins the package | next |
| 47p-6f | npm trusted publishing: trust saved on npmjs.com, NPM_TOKEN deleted, `release.yml` publishes by OIDC only; validated by the 0.2.0 publish, which must run before 2026-11-30 17:47 UTC | with 0.2.0 |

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

## Open: the structure and light read (47q)

- **47q-2** a round dish in a dark frame: black corners read as border and as smooth blocks.
  Find the lit disc (the footage read's autocrop sees rectangles only) and read inside it; until
  then crop to the picture.
- **47q-3** focus layers under a sharp layer: a block holding a sharp reflection over a soft foam
  reads sharp, so a foam film reads one focus layer where the eye sees two. Split each block's
  gradients into two populations, or read layers per pixel at edges.
- **47q-4** dish or camera: a steady turn reads alike from either. A second layer that does not
  turn, or turns at another rate, tells them apart.
- **47q-5** the illustrated index's bands were set on four films and three takes (2026-11-28);
  refit them on real ratings when there are some (47p-5f).
- **47q-6** the structure read in report.html and the report card, and `--vs` against a
  reference's structure in the watch itself (watch.mjs is near 100 KB: a pure split first).
- **47q-7** per-cell motion: follow cells between stills for coarsening (von Neumann's law: a
  cell's area changes at a rate set by its sides minus six) and neighbour swaps (T1 events).
- **47q-8** the lateral fringe reads 2.7 to 6.6 px on screen recordings of a renderer with no
  lens: 4:2:0 chroma and scaling make one. Read it on an uncompressed still before trusting it
  on recorded footage, or discount chroma subsampling.

## Open: features

- **R-4 fault and jitter reads** (from the old handoff's 7a): named detectors for drained, frozen,
  halo, seam and whole-plate turn, from the bad-take clips; they feed 47p-5c and 47p-5d.
- **47p-4b** the best moment judged on real footage (a real show, an edited film, an app take):
  is `best.mp4` the moment a person would pick? A liquid take may want the swell's peak.
- **47p-5f** refit from real ratings: a rating page's rows as ratings.json, each film with a read
  the refit can find, then `reelreader --refit` (calibration of 47x-15, 47x-16).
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
- **R-6** rate.html (`scripts/watchrate.mjs`) likely loses score taps while the note box has focus
  on iOS: the first tap only blurs the textarea. In the score buttons' `pointerdown`, call
  `preventDefault()` when `document.activeElement` is a TEXTAREA, so focus stays and the tap
  lands (the same fix the owner's ratings page needed, 2026-11-28). Test in a phone-width
  Chromium with touch, as ChromaGlass's ratepage check does.
- **R-5** the plugin validator warns there is no icon: add one.

Later, not now: photosensitivity (flash) screening, real units (mm/s), dance and pose, "what is
in it". The reference library stays private and ships empty.

## Failed

Nothing tried here yet. Add each approach that did not work, with why, so it is not retried.
