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
| R-4 | fault reads: a freeze is no title card and is named; a rigid turn is named with its period and taken out of the flow (47p-5c, 47p-5d) | ~~shipped~~ #3 |
| 47p-5j | the refit reads groups: bands from the best of each group, agreement and `used` within the groups, leads with shuffled-marks p, row-list ratings, `--group` on a batch | ~~shipped~~ #8 |
| R-8 | pace and structure read: the opening against the rest, shot-length rhythm (ASL, median, CV, neighbours alike, 1/f slope from 64 shots), sections by pace, intensity peak; research in `docs/narrative.md` | ~~shipped~~ #9 |
| R-17 | the omnibrains.org card shows a 0.2.0 report (same testset clip, `--general`); deployed 2026-11-28, live file matches the built one byte for byte | ~~shipped~~ (site, no repo change) |
| 47p-6f | npm trusted publishing: trusted publisher set on npmjs.com (GitHub Actions, this repo, `release.yml`); 0.2.0 published by OIDC (registry: `trustedPublisher.id` github, SLSA provenance); `NPM_TOKEN` secret gone, `release.yml` holds no secret (repotest (g)) | ~~shipped~~ #7 |

## Open: reads that misfire

- ~~**47p-5c**~~ shipped (R-4): a title span must differ from the footage a second either side
  by 4 times the footage's own one-second change (cards 11.5 to 12.6 times, a freeze at most 1.7,
  slow moments 2.1); the frozen take keeps every sample, the header and the Overall say "freezes
  0:05.0 to 0:10.1" (made at 5 to 10 s; was "one steady pace"), and the flow is read outside it
  (own flow 2.7, was 2.1 with it counted). `FREEZE_READ` carries the codec's re-send inside a
  freeze (H.264 settles for two samples and re-sends once, 0.167% at 8.4 s).
- ~~**47p-5d**~~ shipped (R-4): `findTurn` turns the picture itself between samples one apart
  (block matching cannot see a 45° turn over the second); a turn takes the flow pairs back and is
  added to every vector. Turned take: one turn in 7.9 s clockwise (true 8), own flow 3.3 (was
  17.2, the good take 2.9), whole-field 99% (was 31%), carried 0.29 (was 0.10). A made texture
  turned once every 8 s: 8.01 s, curl 1.57/s (was 0.89), own 0.6 (was 11.2).
- **47p-5e** the Footage read misfires on a slow dark liquid take: the good take gets four "still
  overlays" masked, none on the sheets (one a strip down the left quarter). The three 0.4 s
  "title spans" are gone with 47p-5c; the overlays are open.
- **R-10** the turn read finds a steady turn only (one rate over the clip, one centre). A dish
  that speeds up, stops, or turns back, or two turns in one clip (before and after a cut), reads
  as the median or as none. A rate per shot would name them; no test clip has one yet.
- **R-11** a freeze inside the design read: the held frame is counted once a sample, so a long
  freeze weighs the palette and forms toward one frame. Leave the frozen samples out of the
  design read as the flow does, or say the look is the moving picture's.
- ~~**R-16**~~ shipped (#15): the structure read named cells on footage with none. A frame is
  now a tiling only where its walls are under half a cell thick and, with fewer than 8 whole
  cells, its junction angles sit within 25° of 120°; the summary says "no cell structure" where
  most stills are not, and leaves out the borders, colour-by-structure and satellites lines.
  Made foams read 0.05 to 0.24 of a cell (angles 2° to 17° off, down to 3 whole cells), all still
  tilings. `general-film.mp4` read "5 whole cells", "8 junctions, 32° from 120°" in 0.2.0; it
  reads 9 regions with "borders" 1.26 of a region, 24° off, 0 of 6 stills a tiling (alone), and 4
  regions, 1.09, 0 of 5 (in `watch.mjs`). A drawn meadow read 38 cells, now none (0.83).
  `good-take.mp4` (the liquid dish) read 5 cells too, borders 1.99 of a cell: also no tiling now.
- **R-18** the "illustrated" index reads 0.26 to 0.33 (photographic side) on the CG cartoon
  `general-film.mp4`, which may be fair for a rendered film; a CG test clip would tell (split
  from R-16). And the light line's "the strong edges hold N× their share" on a non-tiling is
  still read on the segmentation's border pixels: an edge map of its own would be truer.
- **R-19** a field of separate discs (dots on a ground) sits at 0.54 of a cell, just over the
  tiling line (0.5): a tight packing of discs could cross it. No real clip of one yet.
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

- **R-4 fault and jitter reads** (from the old handoff's 7a): frozen and whole-plate turn shipped
  (this PR). Open: drained (the picture emptying to black or a flat field), halo (a ring round
  every form), seam (a hard line that holds), and jitter (the plate shaking: a translation that
  flips sign every few samples), each with a made bad take in the test set.
- **47p-4b** the best moment judged on real footage (a real show, an edited film, an app take):
  is `best.mp4` the moment a person would pick? A liquid take may want the swell's peak.
- **47p-5f** refit from real ratings: done once in ChromaGlass (2026-11-28, 19 clips: the
  real-show card 0.59 over all, -0.05 among the 12 takes; the fit 0.17, not used). Its two
  faults are 47p-5j (shipped) and 47x-18. Next round: rate with groups.
- **47x-18** the card cannot rank one take against another: among ChromaGlass's 12 takes the
  real-show card agreed -0.05. The leads found by hand (coloured share -0.63, sound rms 0.63,
  hue spread 0.58) are what the refit's leads now print; a takes-only round spread on purpose
  along them would test them, and a canon built on the ones that hold would rank takes.
- **R-18** the grouped fit takes one set of bands, the union of each group's best. A card per
  group (a take graded against the best takes) would be finer for a program that knows its
  footage's group; `card-fit.json` would carry each group's bands and `loadFit` take a group.
- **R-19** the rating page's script is checked here only through its text and by hand in a
  browser (2026-11-28, Chromium: a prior entry's `group` and `source` saved back out). A browser
  check like ChromaGlass's `ratepagetest` would hold it, where CI has a browser.
- **Public rated video** (survey 2026-11-28, nineteen rated sets checked on their own pages).
  Only YouTube-UGC (videos CC BY, MOS 1-5 from 100+ raters, ~1,500 clips), LIVE-VQC and LSVQ
  (LIVE's notice: "for any purpose", notice kept) and TIGER-Lab's VideoFeedback sets (apache-2.0)
  clearly let this MIT package ship something fitted on them. Maxwell (13 named factors:
  composition, colour, lighting, camera trajectory, sharpness, noise ...), DIVIDE-3k and VADB
  (film-school experts) fit the card best but state no licence. Engagement sets (SnapUGC,
  MicroLens, LVU) carry platform terms and measure the account as much as the picture: not for
  training. A pilot on 36 YouTube-UGC clips at 360p (MOS 1.48 to 4.52, ten categories,
  `--batch --general`, about 50 s a clip) found the real-show card agrees rho 0.02 with MOS
  (shuffled scores match it in 46% of draws), the band refit 0.21 left out, and a rank ridge on
  the card's measures 0.35 left out at lambda 1 (p 0.019) but 0.21 and 0.05 at lambda 3 and 10:
  a hint on 36 clips, not a result. No card measure passed chance (best lifetime +0.36 over
  24, p 0.08), but the footage check's 8 px blockiness, which the card leaves out, follows MOS
  at rho -0.55 over 36 and the structure read's strong-edge count at +0.47. Nothing from the sets is in this repository.
  Decided by the owner (2026-11-28): no requests to authors; Maxwell, DIVIDE-3k and VADB are used
  to evaluate and tune measures, but their videos, ratings and feature rows never enter this
  repository, and the prior that ships is fitted only on YouTube-UGC and the LIVE sets. Full
  reads run on the owner's Mac.
- **R-40** a technical-quality read for the card: bring in the footage check's blockiness,
  spectral cutoff and bits per pixel and the structure read's focus layers, which the card
  leaves out, and add noise, banding, flicker and exposure clipping. That is what public quality
  scores reward (the pilot above).
  Known answers from a clean made clip degraded step by step; then checked against YouTube-UGC
  and LIVE-VQC scores.
- **R-41** a public-ratings prior: read YouTube-UGC, LIVE-VQC and LSVQ once, keep only the card's
  measure rows, fit a rank ridge (weights printed per measure), and ship it with attribution as
  the `--general` grade only if it beats the real-show card on each set's held-out split and
  across sets. Full YouTube-UGC at 360p is about 21 hours of reading in the cloud.
- **R-42** the refit blends a person's marks with the R-41 prior, shrinking toward the prior when
  few clips are rated (`n_prior` chosen by left-out agreement within groups); the takes-only
  round decides prior, own fit or blend.
- **R-43** per-dimension checks: colour, lighting, composition and camera trajectory against
  Maxwell or VADB (once their authors allow it), camera moves against CameraBench's CC BY labels
  (R-9), shot scale against MovieNet or CineScale (R-11), cuts against AutoShot. Research-only
  sets report a rho and p only; nothing fitted on them ships.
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

## Open: narrative reads (research in `docs/narrative.md`)

In order. Each comes with known-answer checks like R-8's; none claims a video "works".

- **R-9 camera moves per shot**: static, pan, tilt, push in / pull out, roll, handheld shake, and
  when a move starts and stops, from the global motion fit the physics and structure reads
  already make (whole-field share, glide, turn), read per shot. Made clips: a pan, a zoom, a
  shake. Whip pans (a burst of blur-fast pan across a cut) are the bridge to R-10.
- **R-10 more transitions**: wipes (a moving edge between two shots, which the cut finder now
  reads as several small changes), whip pans, flash frames (one or two frames of white or
  black), jump cuts (same framing, small change across the cut), match cuts (shape or colour
  layout alike across a cut). From the 32×18 thumbnails watchcuts already keeps.
- **R-11 shot scale** (wide, medium, close): the research's most used shot measure, and the
  hardest without a model. Options, to decide with the owner: (a) from the structure read's
  focus layers (a close shot has one large sharp subject on a soft ground), cheap but weak;
  (b) an optional face or person detector when installed (bigger face, closer shot), like
  yt-dlp is optional; (c) Claude grades it from the sheets, with the skill saying how. Start
  with (c) in the skill and (a) as a hint.
- **R-12 speech and words**: from the sound alone first (no model): where someone is speaking
  (voice-band energy with a syllable-rate modulation near 4 Hz), talk share, pauses, syllables
  a second, speech over music. Then the words: subtitles from yt-dlp for links, a sidecar
  `.srt`/`.vtt` beside a file, or an optional speech-to-text tool when installed (ffmpeg 8's
  whisper filter or whisper.cpp). From the words: words a minute, the first spoken line (the
  hook's words), questions and promises in the opening, and a sentiment arc fitted to the six
  shapes. The skill's rule that reelreader never reads speech changes with it.
- **R-13 scenes and loops**: shots grouped into scenes by palette and layout alike (a scene's
  shots come back: A B A B is shot/reverse-shot, a conversation); scene count and scene
  lengths; whether the end matches the start (a loop).
- **R-14 a narrative test set with known answers**: public-domain films and episodes whose shot
  counts are published (Cinemetrics lists ASLs), so the cut count and ASL can be held to a
  real number; and, with the owner, short videos whose retention is known, the only way to
  test whether any opening measure tracks an audience.
- **R-15 the pace read on real footage**: run R-8 on an edited film, a talk and a short, and
  log every place it misreads (an edited liquid show's 3 cuts a minute, 47p-3b, is one).

## Open: platform and reach

- **47p-6d** native Windows untried: watch.mjs's run-as-command test compares a URL's pathname with
  a resolved path, which differs on a drive letter. macOS, Linux and WSL work.
- **47x-6b** confirm the self-test and words tests on macOS with Homebrew's default ffmpeg and with
  ffmpeg-full.
- **47p-6c** community lists (awesome-claude-skills, awesome-claude-plugins, marketplaces):
  submissions drafted; post only with the owner's OK.
- **47p-6c** community lists. Anthropic's plugin directory: its validator takes from an
  unverified organization only text and pictures (no scripts, no bin/, no CLAUDE.md, no
  package.json `bin`), so the whole repository is refused (3 blocking, 22 refused). The
  listing is `directory/`, a text-only edition (skill, agent, a command calling the npm
  package), submitted with plugin path `directory`. awesome-claude-code takes only resources
  14 days past their first commit (here 2026-12-12) or with 100 stars, through its web issue
  form, filed by a person, not a tool: the owner files it from the drafted text after that
  date. Others (Show HN, r/ClaudeAI) only with the owner's OK. Agensi.io: declined.
- **R-5** icon: shipped (`.claude-plugin/icon.png`, a film strip with a slit-scan and two cuts,
  1024 px). The directory takes the listing icon once, at first save.
  The directory edition also names its support, documentation and privacy links.
- **R-6** the structure read's gaps-to-targets step (`structuretargets`, each gap turned into
  the control that gives it) is ChromaGlass's own layer and stays there; a general version
  (gaps between any two reads, in words) would serve anyone comparing their take to a film.
- **R-7** the structure read costs about a minute and a half of its test here (55 checks in
  82 s on the cloud); `npm test` is now past ten minutes. If CI time grows, split the test
  jobs rather than drop checks.

Later, not now: photosensitivity (flash) screening, real units (mm/s), dance and pose, "what is
in it". The reference library stays private and ships empty.

## Failed

Add each approach that did not work, with why, so it is not retried.

- R-4, a title card told from a freeze by the jump into or out of it (the old `outNext`/`outPrev`
  test alone): a slow liquid take's 0.4 s still moments jump 0.015 mean |dY| out, as much as
  the frozen take's freeze does, so no bar on the jump separates them.
- R-4, the card's own end frames against the footage a second away: a card's span takes in a
  slow sample of the footage at each end, and then reads as footage. The middle frame works.
- R-4, apart on either side: a slow moment straight after a faded card reached back into the
  fade and read as a card (7.3 to 7.7 s on the faded test clip). Apart on every side that has
  footage works.
- R-4, the turn read on raw grey levels: the turned take's encoder key frame every 3 s raised
  the change between two samples from about 4.5 grey levels to 8.7, and only 7 of 27 pairs
  fell under 0.6 of the residual with no turn. With each image's mean and spread matched
  first: 20 of 27 (22 under the bar of 0.75 it uses).
- **R-8 sections by binary segmentation** (split where a t between the two sides is largest,
  then split each side): on three made sections, quick, slow, quick, no single split leaves one
  side all of one pace, so the best t was 3.9 and nothing split. Replaced by the best-fitting
  runs by dynamic programming with a penalty, which splits them exactly at every penalty tried.
  Welch's t on four alike shots also split films with no sections at their edges (3 of 50).
