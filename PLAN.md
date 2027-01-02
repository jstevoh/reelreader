# reelreader plan

What is open, in three tiers (see Order). Item ids keep the ids they had in the ChromaGlass plan (§47p, §47x),
(and §47q, the structure read), where reelreader grew, so old commits and comments still find them; new items here are
`R-<n>`, the next number above the highest in this file. Two open PRs can take the same
number: when merging main, look for a repeated id (`grep -o '\*\*R-[0-9]*' PLAN.md | sort | uniq -d`)
and give the newer item the next free one (2026-11-28: R-10, R-11, R-18 and R-19 were each taken
twice by four PRs; the turn and freeze items became R-22 and R-23, the grouped-fit and rate-script
items R-24 and R-25; 2026-11-29, the story items #27 numbered R-58 to R-61 became R-62 to R-65, the photoreal audit (#26) having merged them first, and then R-69 to R-72, the advanced-mode plan (#28) having merged R-62 to R-68 first). Mark an item ~~shipped~~ in the PR that ships it, with the PR's number.

## Order (the owner, 2026-11-29: "prioritize things that help us first, then things that help others, then things we can share")

1. **Tier 1, helps us**: the owner's own use and the reads' accuracy (missed cuts, freezes and focus pulls, the ratings refit, calibration, liquid misreads).
2. **Tier 2, helps others**: what other users need (claim sources, narrative reads, advanced mode, languages, platforms).
3. **Tier 3, shared outward**: what we publish (Hugging Face dataset, Space and benchmark, listings, the site).

First of all, since 2026-12-27: **R-431**, HDR video read without converting it. Then
the top five, in order (R-86 shipped 2026-12-22): ~~R-85 a focus pull~~ (shipped), 47p-5f the refit
from the owner's ratings, R-97 Physics-IQ's real liquids to calibrate the physics read (from
Dec 4), and R-124 TransNet V2 by config and timed on the Mac (R-89 shipped 2026-12-05).

### Rules for every tier

**Rule: the user's own key, always** (the owner, 2026-11-29: "so we never pay for other
people's work"). Every paid or cloud describer runs on the user's own key or account, read
from their environment, their Keychain or their own `reelreader.config.json`. reelreader ships
no key, runs no proxy and calls no endpoint of ours on a user's behalf; a cloud describer
calls only its provider's own documented host. repotest (c) fails the build on a key or a
hosted proxy URL (a function host, or an api path on our own sites) in any text file.

**Hugging Face work starts Fri 2026-12-04** (the owner, 2026-11-29: "add this all to our plan to
start end of next week"): R-89 to R-98, sorted into the tiers below (R-89, R-91, R-94, R-96 and
R-97 in tier 1; R-92 and R-93 in tier 2; R-90, R-95 and R-98 in tier 3). Every model runs on the
user's own machine; anything hosted runs on free CPU or the visitor's own key, never ours. Each
model's code **and weights** licence is read and written here before it ships; a set without a
licence is for eval only (as Maxwell, DIVIDE-3k and VADB are).

## Status

| Item | What | State |
|---|---|---|
| 0.1.0 | first public release: npm with provenance, plugin + marketplace, skill zip | ~~shipped~~ 2026-11-28 |
| 0.3.0 | the batch-scale release: R-111..R-118 (a user's first review) and R-119..R-123 (the same user's batch spec: ffmpeg 7.1 select depth, windowed cut refinement and `--metrics-only`, rate-invariant cuts and `motionPerSec`, voice and music from the sound, repetition and loops) | ~~shipped~~ 2026-12-05 |
| 0.3.1 | TransNet V2 as an optional cut reader (R-89, R-124..R-126), faces on screen and beat sync (R-129, R-140) | ~~shipped~~ 2026-12-05 |
| 0.3.2 | the new reads, part two: the hook (R-141, its text part fed by the on-screen text read), dead stretches (R-151), on-screen text (R-64, first half), platform fit (R-135), niche benchmarks (R-130), weights for the hook (R-150's start) | ~~shipped~~ 2026-12-05 |
| 0.3.3 | loops and endings (R-156), weights anyone can change (R-150a), and the release's `reuse_ci` option (R-7c) | ~~shipped~~ 2026-12-05 |
| 0.3.4 | weights everywhere, the rest (R-150b, R-150c) | ~~shipped~~ 2026-12-06 |
| 0.3.5 | weights everywhere, finished: the words' edges and the technique guesses (R-150d) | ~~shipped~~ 2026-12-06 |
| 0.3.6 | two misses on the omnibrains.org NASA countdown sample: TransNet on torn tape, the report's Hook table (R-164, R-165) | releasing 2026-12-06 |
| 0.3.7 | the frame-cadence read for jitter (R-166), and two weights bugs ChromaGlass hit on its 0.3.5 bump: a failed config stuck, a module loaded twice threw (R-168, R-169) | releasing 2026-12-06 |
| 0.3.10 | words vote against liquid (R-185), the picture-in-picture squeeze (R-182), a voice under a score (R-178 part) | releasing 2026-12-06 |
| 0.3.9 | on-screen text: big letters looked for at half size, a growing title read up whole on every platform (R-173 part; main's Mac CI) | ~~shipped~~ 2026-12-06 |
| 0.3.8 | the varied-clip fixes: Tesseract speed, freezes, faces, liquid veto, text, flicker, wording, dark footage for TransNet (R-170 to R-184, parts; #75 to #77 first shipped unannounced in 0.3.7) | ~~shipped~~ 2026-12-06 |
| 0.4.0 | the arc probe (R-198), the last of the 0.4.0 brief; the rest (R-220, R-221, R-210, R-211, the script arc) went out in 0.3.11 | ~~shipped~~ 2026-12-06 (9:08 PM PT) |
| 0.4.1 | the report card's real-show calibration: ten more real optical liquid shows, 10th-90th percentile bands, leave-one-out passes on every row (47x-16, 47x-16b, 47x-16d) | ~~shipped~~ 2026-12-21 |
| 0.4.2 | the light cue's second way, for one take: strongly coloured light filling the frame (47x-16e) | ~~shipped~~ 2026-12-21 |
| 0.5.0 | blind side-by-side duels against a bar (R-270) | ~~shipped~~ 2026-12-22 |
| 0.6.0 | slow changes and chapters: speeds of change, drifts, slow cycles, chapters of the look (R-275) | ~~shipped~~ 2026-12-22 |
| 0.6.1 | the slow-change read after real shows: a reel that plays twice, stricter letters, fades (R-281) | ~~shipped~~ 2026-12-22 |
| 0.7.0 | the autorater: a model rates the duels, taught by a person's own ratings, and why each clip lost (R-290); how the liquid moves (R-300) | ~~shipped~~ 2026-12-22 |
| 0.11.0 | bubbles and drops, one by one, beside a real show's (R-410) | releasing 2026-12-26 |
| 0.10.0 | whether the picture answers the sound's hits (R-400); a clip's colour and detail set beside a real show's, `reelreader beside` (R-394) | releasing 2026-12-24 |
| 0.8.0 | four reads asked for by round two's notes: blinking detail, kinds of movement at once, texture, waves (R-314 to R-318); duels on five points and views (R-308, R-309); the taste model, tested and stopped (R-301, R-305); fetching that says why it failed (R-312) | releasing 2026-12-22 |
| R-1 | this repository becomes the source of truth (CLAUDE.md, this plan, repotest, skillzip) | ~~shipped~~ #1 |
| R-2 | structure and light read: cells and borders, edge profiles, light vs structure, focus and motion layers, specks, an "illustrated" index, with a known-answer set; built in ChromaGlass 2026-11-28 (its 47q-1), carried here | ~~shipped~~ #2 |
| R-3 | 0.2.0 release (R-1 + R-2), then ChromaGlass drops its copy and pins the package | ~~shipped~~ #4 (version bump; release run from the Actions tab) |
| R-4 | fault reads: a freeze is no title card and is named; a rigid turn is named with its period and taken out of the flow (47p-5c, 47p-5d) | ~~shipped~~ #3 |
| 47p-5j | the refit reads groups: bands from the best of each group, agreement and `used` within the groups, leads with shuffled-marks p, row-list ratings, `--group` on a batch | ~~shipped~~ #8 |
| R-8 | pace and structure read: the opening against the rest, shot-length rhythm (ASL, median, CV, neighbours alike, 1/f slope from 64 shots), sections by pace, intensity peak; research in `docs/narrative.md` | ~~shipped~~ #9 |
| R-11 | shot scale from faces: YuNet run in plain JavaScript (no new dependency), the model fetched once and checked by SHA-256; six scales from the largest face's height, counted close/medium/wide; summary, shots.csv, design.json, report | ~~shipped~~ (this PR) |
| R-9 | camera moves per shot: static, pan, tilt, push in / pull out, roll, handheld, when each starts and stops and how fast (`scripts/watchcamera.mjs`, a similarity fit to the flow between samples a quarter second apart); made camera paths read right at 2, 4 and 10 samples a second | ~~shipped~~ (this PR) |
| R-17 | the omnibrains.org card shows a 0.2.2 report (same testset clip, `--general`) and the Codex, Antigravity and update install lines, with a Skill zip link to `releases/latest`; deployed 2026-11-28, live index, report and clip match the built ones byte for byte | ~~shipped~~ (site, no repo change) |
| R-90 | the known-answer reel as a Hugging Face dataset, the repository's half: `scripts/hfdataset.mjs` (a dev tool, never packed) builds the folder (18 clips, cut keys, answers.json, metadata.csv for the Hub's viewer, LICENSE, SHA256SUMS) and its card, whose scores are a table of `watchknowntest --json`; `verify` rebuilds every clip and compares bytes (all 18 matched on a second build, 2026-12-05); `hfdatasettest.mjs` in npm test. Published 2026-12-05 as [omnibrains/reelreader-known-answers](https://huggingface.co/datasets/omnibrains/reelreader-known-answers), MIT (the owner's pick), built and verified on the Mac (ffmpeg 9.0.2), a downloaded copy matching all 30 sums; `verify` now skips the Hub's `.gitattributes` | ~~shipped~~ #40 and this PR |
| R-74 | omnibrains.org is now a site of several pages (home, a page each for reelreader, sendreel and Chromesthesia, videos, about), and its sample report is three and a half minutes of the Apollo 11 launch (NASA footage, public domain) read with 0.2.4 `--general`; deployed 2026-11-29, all 11 live files match the built ones byte for byte | ~~shipped~~ (site, no repo change) |
| R-88 | New icon in the OmniBrains logo's family: a film reel drawn as one liquid blob split into the logo's two halves (pink; violet to cyan) with masked ring windows, no tile. `docs/brand/` holds the SVG, every size, favicons and a 1280 x 640 social preview; replaces `.claude-plugin/icon.png`; the README, GitHub's social preview and omnibrains.org use it. The new icon is uploaded in the Anthropic directory's portal, waiting for its review | ~~shipped~~ |
| R-44 | 0.2.2: a title card at the start of a clip cut to fast footage read as a freeze in 0.2.1 (found by ChromaGlass's footage check on its move to the package); a card is also one set apart from every footage sample by 3 times the one-sample change (watchfaulttest (e)); 0.2.2 also carries shot scale (#17) and native Windows (#14), whose CHANGELOG entry sat under 0.2.1 until the fix that followed | ~~shipped~~ #22 |
| R-30 | Codex and Antigravity: `reelreader install` / `update` put the one skill where each agent reads it and keep every copy current; the repository is a Codex marketplace and an Antigravity plugin, its files made from one source | ~~shipped~~ (this PR) |
| 47p-6f | npm trusted publishing: trusted publisher set on npmjs.com (GitHub Actions, this repo, `release.yml`); 0.2.0 published by OIDC (registry: `trustedPublisher.id` github, SLSA provenance); `NPM_TOKEN` secret gone, `release.yml` holds no secret (repotest (g)) | ~~shipped~~ #7 |
| R-45 | a still read on a long clip: each still asked ffmpeg for one frame, not every frame from the seek to the clip's end, so a 60 s take read with an early `--from` no longer overflows the 1 GB pipe and loses its stills ("no still at a size the read needs"); a narrow fix found by ChromaGlass filming Foam Light, 2026-11-28, with its known answer in `watchstructuretest.mjs`; released as 0.2.3 | ~~shipped~~ (this PR) |
| R-69 | story and critique: every run writes the evidence and a brief (`story.md`, `story.json`: shots, pace sections, peak, best moment, a transcript from a sidecar `.srt`/`.vtt` or `--subs`); the agent writes `critique.md` in seven sections (Feldman's describe, analyse, interpret, judge, with Film Art's form, narrative and style); `--critique` checks it against the clip (sections, times inside the clip, Synopsis order and reach, citations, a judging-word screen) and puts it in the report; research in `docs/critique.md`; released as 0.2.4 | ~~shipped~~ (this PR) |
| R-72 | story sheets: every shot's first, middle and last frame, one row a shot (`story-N.png`), so the story read is never sparse (24 frames are one every 25 s on a ten-minute film); a shot found between samples starts at the sample after its cut (the test set's shot 4 had shown shot 3's last frame); the brief's Look closer stills (longest shots, peak, best frame) | ~~shipped~~ (this PR) |
| R-82 | the known-answer reel: 18 clips made here, each with a planned answer (pan, tilt, push in, held, handheld, hard cuts, low-contrast cuts, like-coloured cuts, a dissolve, a freeze, two depths, one plane, a focus pull, an exposure ramp, a flicker, a hue, a click track cut on the beat, a silent track), encoded with libx264 and read end to end; `watchknowntest.mjs` grades 41 answers (39 right, 2 known misses: R-73, R-86; R-85 read since), and fails if a known miss starts passing; notes in `docs/known-answers.md` | ~~shipped~~ (this PR) |
| R-78 | graded against reference tools: `reelreader agree` (`scripts/watchagree.mjs`) scores cuts against a key or another tool (P, R, F1, dissolves as spans) and a measure against VMAF, a learned model or opinion scores (rho, tau, PLCC, bootstrap interval, shuffled p, within groups), and runs the reference tools the user has installed (PySceneDetect, TransNet V2, `vmaf`); first numbers in `docs/agreement.md`: cuts F1 0.85 against a frame-exact key (PySceneDetect 0.89, TransNet V2 0.99), blockiness rho -0.55 with YouTube-UGC MOS (DOVER 0.64); within each of 12 sources' 84 encodes blur ranks like VMAF at rho -1.00, blockiness -0.53 | ~~shipped~~ (this PR) |
| R-130 | niche benchmarks: `reelreader benchmark` makes a reference set from a folder or a batch, `reelreader compare … --against` places a clip among it as percentiles per measure (pace, shots, beat, motion, colour, loops, card) | ~~shipped~~ this PR |
| R-79 | where each claim comes from: every report section opens with its sources (measured, published, fitted, model, rule of thumb, agent) and what each rests on, and the page ends with a key; 0 of 11 sections labelled before, 11 of 11 after; a section the table does not know fails watchreporttest (i); why in `docs/provenance.md` | ~~shipped~~ (this PR) |
| R-89 | TransNet V2 as an optional cut reader: `--cuts transnet` (`scripts/watchtransnet.mjs`) runs the published network (MIT, code and weights) in plain JavaScript with a WebAssembly SIMD kernel, weights fetched once from the PyTorch port's PyPI wheel and checked by SHA-256; predictions within 0.0000003 of PyTorch's; its cuts and dissolve spans replace the rules' in shots.csv and the report (sources: model); made reels' F1 0.98 against the rules' 0.85 (44 and 34 of 46, the port's same 44); known-answer reel: 19 of its 20 joins (the miss is the model's own, R-126); without the model the run says so and goes on | ~~shipped~~ (this PR) |
| R-135 | platform fit: shape, length, resolution, loudness (BS.1770 via ffmpeg `ebur128`) and safe zones against YouTube Shorts, TikTok, Instagram Reels and YouTube, from the platforms' own pages as read 2026-12-05 (`PLATFORMS` in `scripts/watchplatform.mjs`, sources in `docs/platforms.md`); burnt-in overlays and where the detail sits checked against each app's buttons and caption; design.json `platform`, a summary section; `watchplatformtest.mjs`, 25 known answers (tones read -9.0 and -22.9 LUFS for -9.0 and -23.0) | ~~shipped~~ (this PR) |

## Tier 1: helps us (the owner's own use and the reads' accuracy)

What the owner and ChromaGlass hit every day, and what makes reelreader right: misses the
known-answer reel and the reference tools found, the ratings refit and its calibration,
misreads on liquid footage. In order within each group, groups in order.

### Cuts, freezes and focus: misses with a known answer

- **R-89** ~~shipped~~ (this PR, see the table above). Left from it: R-124, R-125 and R-126 below.
- **R-124 TransNet V2 on by config, and speed on the Mac.** The config half shipped (2026-12-23):
  `"cuts": "transnet"` in a config named with `--config` or `$REELREADER_CONFIG` keeps it on,
  `--cuts own` is over it, a config only found in the folder is told of and not obeyed (as
  `weights`), any other word is an error; and a batch, which dropped `--cuts` without a word,
  passes it on (watchconfigtest (c)). Left: its speed was measured only on four cloud cores (about
  26 frames a second with decoding, a third of the PyTorch port's); time it on the owner's Mac and
  say so in the README. A relaxed-SIMD fused multiply-add, or keeping the temporal convolution's
  input in the module's memory, are the next steps if it is too slow.
- **R-126 TransNet V2 misses one cut of the known-answer reel's `beat` clip** (8.0 s: the
  one-frame head peaks at 0.49, under the 0.5 threshold, while the every-frame head reads 0.98;
  the PyTorch port reads the same, so it is the model's). `watchtransnettest` holds it as a known
  miss. A transition could also be taken where the every-frame head passes 0.9 and the one-frame
  head 0.3, but only after checking on real footage (R-83's UGC clips) that it adds no false alarm.
- ~~**R-125**~~ shipped (this PR) as far as the rules go: see R-82 and R-84. TransNet V2 stays the
  better reader where it is asked for. Still open: `bykind.mjs` in R-78's shared scripts counts a
  dissolve that starts 0.1 s after a hard cut as found by the cut's detection, so its per-kind
  counts add to one more than the total.
- ~~**R-86**~~ shipped (2026-12-22): a freeze across a key frame. The reel's `freeze`: before none,
  after 2.6 to 5.5 s (made at 2.5 to 5.5). A key frame sends the whole held picture again: one
  sample, 0.04 to 1.20% on average over five real clips and the reel held at CRF 18 to 36, so no bar
  on the average holds it (over 0.3 on five of the six at CRF 30: 5 s holds read as two of 2 s).
  What a re-send does not do is move any part of the picture: the most a 16 by 9 cell shifted was
  1.8 grey levels, against 4.1 and 86 for real one-sample changes on a phone screen and in a game.
  `freezes()` carries one such sample (a row's `moved`, `freeze.read.resendMoved` 2). No new freeze
  on 15 real clips.
- ~~**R-85**~~ shipped (this PR): focus pulls and racks (`scripts/watchfocus.mjs`). The re-blur ratio
  is taken on every sample, across and down, on an 8×6 grid, and read inside each shot. The reel's
  `focus-pull` passes and is no longer marked open. On eight picture sets kept back from the build
  (five clips each: a pull in, a pull off, a rack, no change, dimming only) it found 21 of 24
  moves and claimed none on the 16 without one. The focus was moved by a made blur, not by a lens.
  Left open:
  - ~~**R-344**~~ shipped (this PR): coarser-scale (half- and quarter-size) Crete re-blur fallback
    in `scripts/watchfocus.mjs` for soft-edged shots where the 9-pixel full-size ratio starts near
    saturation (`>= 0.80`) or dips under 8-bit rounding and mild sensor grain (half size `>= 0.60`),
    keeping the full-size path untouched and keeping full-size `b0`/`b1` while recording `scale`,
    `scaleB0` and `scaleB1` on coarser-scale events. `watchfocustest.mjs` went from `47 ok, 6 failed`
    (missing `2.5`, `3.5`, `3.5` with grain `1.5`, and `5 px` soft-blob pulls and reverse pulls) to
    `53 ok, 0 failed` while rejecting `3.5 px` held soft, dimming, horizontal pan, push-in zoom and
    small breathing (`0` events).
    - **R-344a** the real soft liquid film (3 misses in R-85) and the earlier 12-clip soft set
      (2 of 12) are not in this repository, so they still need to be re-graded against the
      coarser-scale fallback; and `SOFT_FULL_MIN` (`0.80`) / `SOFT_HALF_MIN` (`0.60`) can move into
      `focusWeights` and `docs/weights.md` if footage asks to tune them.
  - ~~**R-345**~~ a dissolve the cut rules missed read as a pull (one liquid film of 18, 16.9 to
    19.9 s). With the cut reads of R-84 in, the dissolve is found (19.5 s) and no pull is claimed.
  - **R-346** no real lens pull has been tried: a rack that breathes (the frame grows as focus moves)
    may be turned down by the zoom guard.
- ~~**R-82**~~ and ~~**R-84**~~ shipped (this PR): cuts into fast shots, cuts to and from black, and
  dissolves, in `scripts/watchcuts.mjs`. Two new made reels (94 joins); the build saw the first and
  not the second. Both: 65 of 94 found before, 84 after (hard cuts 28 to 29 of 30, black 24 to
  27 of 28, dissolves 13 to 28 of 36). The unseen one alone: 32 to 41 of 47. Every find not in the
  key was looked at and is a real join inside a source film. On 18 liquid films nothing new is
  raised but one real dissolve. R-78's own reels were not at hand, so its table stands. Left open:
  - **R-347** dissolves still missed: 8 of 36, most of them 1.5 s ones into a fast shot, between
    two dim shots, or where the old picture comes back within 3 s.
  - ~~**R-348**~~ shipped (this PR): fades through white (`scripts/watchcuts.mjs` `findWhiteFades`,
    shared by `hardCuts` and `findDissolves`). A short, flat near-white bridge (mean ≥ 0.90,
    std ≤ 0.04, bright neutral `[3,3,3]` bin ≥ 0.80 when histograms are present, ≤ 1.5 s) entered or
    left via a linear brightness ramp between unlike shots collapses into one dissolve centred on
    the bridge. Textured `0.5/0.3/0.5 @10`, `0.6/0.6/0.6 @10`, `0.75/0.5/0.75 @4`,
    `0.75/0.5/0.75 @10` and `0.75/0/0.75 @10` go from two hard cuts, two dissolves or zero
    transitions to one dissolve each (`softBin`, `hardBin`, and solid red→white→blue); end-to-end
    H.264 `watchVideo` clips go from `[4.5, 5.75]`/`[]`, `[4.8]`/`['4.00-5.50']`, `[]`/`[]` to
    `[5]`/`['4.00-6.00']`, `[4.8]`/`['4.00-5.50']`, `[5]`/`['4.00-6.00']` (the `cuts` entry is
    the dissolve midpoint added by `watch.mjs`). Flashes and fades returning to the same shot stay
    0 transitions; a direct cut between bright shots stays 1 hard cut; a 4 s white shot, a 1 s
    white title card (dark text), and a 0.8 s hard-cut white shot each stay 2 hard cuts.
    `scripts/watchcutstest.mjs`: `3 of 22 FAIL` before, `all 22 ok` after.
    - **R-348a** unmeasured on real footage (non-uniform white flashes/glows) and off-grid 0 s-hold
      peaks between very dark shots at low sample rates (where the nearest sample stays below
      mean 0.90).
- **R-83** a hand key for the 36 YouTube-UGC pilot clips' cuts: without one, the detectors
  agree with each other at F1 0.44 to 0.67 on real phone footage (reelreader against TransNet V2
  P 0.79 R 0.59; PySceneDetect fires 109 times where TransNet V2 fires 63), and nobody's false
  alarms can be counted.
- ~~**R-73**~~ shipped (2026-12-22): a silent track is no sound. With under 0.5 s in all over -50 dB
  (`audio.heardDb`, `heardSec`; time, not the median, so one spoken line in a quiet film is still a
  sound) the track is dropped before any read, and the summary says "no sound; the track is silent"
  with its level. The reel's `silent`: before a hook marked 0 for sound (60 of 100), "motion vs
  loudness by window", "no steady beat found in the sound", "silent 100%" and a loudness of -70 LUFS
  to fix on every platform; after, none of them. A made film of hiss at -64 dB the same. Also: a
  track too even to compare with the motion said "no audio track"; it now gives its level.
- ~~**R-23**~~ shipped (2026-12-22): a held picture weighs once in the design read (its first sample
  stays, the rest of the freeze is left out, as the flow does). A clip half orange and half blue whose
  orange is held for 6 s more: before 80% orange to red over 100 samples, after 51% over 41. A clip
  still from start to end keeps every sample.
- ~~**R-22**~~ shipped (2026-12-22): the turn is read as it goes (`readTurns`, `physics.turns`):
  a part per run of one sense inside a shot, with its rate, its ends, speeding up or slowing
  down, and "then stops" or "then turns back" only where that was seen. The good take turned by
  a known angle eight ways: turned there and back read no turn and own flow 10.9% of the width a
  second, now both parts (45 and -44 degrees a second, 5.8 s) and 2.0; stopping, 5.7 to 1.8;
  speeding up from 11 to 80 degrees read one turn in 6.2 s, now 25 to 71. Unturned it is 1.4. Of 189
  everyday clips none is named. The steady turn's answer is unchanged. `watchturntest.mjs`. Open: under about 10 degrees a second
  with liquid moving in it, a turn is still not found (6 degrees a second: none, as before).

### HDR video (the owner, 2026-12-27: "lets put this into the plan"; first of the open reelreader work)

- **R-431** open, first in the order: HDR video (HLG or PQ) is read as if it were standard. Phones
  film HDR by default, so this is most phone originals.
  - **What goes wrong:** the container read names HLG and PQ (`watchcontainer.mjs`), but no decode
    converts them, so the picture comes out pale and every colour, light and contrast number on
    such a film is suspect, with whatever is judged from the frames.
  - **Measured** on one phone's 4K HLG original: saturation 0.20, against 0.30 on standard copies
    of the same take; a face found in 14% of it, against 21% and 29%. The copies were 720p, so
    size may account for part of the face difference; it was not measured apart.
  - **The fix:** one tone map to BT.709, put before the reads in every decode (the reads', the
    stills', TransNet's, the arc's, the bubbles'), only where the label says HLG or PQ.
  - **The trap:** `zscale` with `tonemap` does it, but the ffmpeg 9.0.2 on the owner's 10-core Mac
    has no `zscale` or `libplacebo`. It needs a way that works without them (a made lookup table
    through `lut3d` is the first to try), or a line in the report saying the colours were not converted.
  - **How it is checked:** a made clip of known colours, written once as BT.709 and once each as
    HLG and PQ: the HDR ones must read like the standard one, and must fail with the conversion
    taken out. A standard clip's `design.json` must not change at all. Then a real phone original
    beside its standard copy at the same size, and the time it adds to a 4K run.

### Colour range (the owner, 2026-12-27)

- ~~**R-425**~~ shipped: a clip whose range label is wrong or lost is named
  (`scripts/watchrange.mjs`, `docs/colour-range.md`). Nothing read the label before. On three
  clips given the wrong one, contrast and colour moved 7 to 16%, and crushed blacks went from
  under 2% to 19% in a dark one. Of 327 public clips whose label a re-encode had dropped, 19 (6%) are
  called full: 7 of the 12 whose original says full, 3 of the 129 whose original says limited
  (all three look mislabelled at the source). Failed on the way: ffmpeg 8's `colordetect` and the bare
  minimum and maximum, which one ringing pixel sets off (318 of the 327 would be full).
- **R-426** open: `beside`, `duel`, `bubbles` and the batch table do not say when a clip's label
  looks wrong, so a comparison can turn on it. Needs `range` beside each clip's reads.
- **R-427** open: reading a clip as the other range without rewriting it (`--range full`). Every
  decode would have to say it, TransNet's and the bubbles' included; today the label is corrected
  with one ffmpeg command first.

### Ratings, refit and calibration

- ~~**R-394**~~ shipped (0.10.0): `reelreader beside <clip> <show>` (`scripts/watchbeside.mjs`,
  `docs/beside.md`). Asked by the owner (2026-12-24) after a round of six silent pairs against real
  shows, where colour and detail were the reasons in four of five losses ("washed out and muddy",
  "it's blurry") and no read said so: the design read called the washed-out look colourful (86 against
  the show's 84). A plain measured read, fitted to nothing: tonal range, strength of colour, hues,
  contrast between neighbouring areas, share of the frame coloured; fine detail held from frame to
  frame, the share of the frame with it, edge width. A measure is called at a quarter's difference.
  On the six pairs: colour falls short in the three that both judges gave to the show (colour was a
  reason in each), detail in the two of those where detail was a reason; never short on colour where
  the look won or drew; one miss on detail (R-396). Known answers on made pictures and clips (`watchbesidetest.mjs`, 34).
  Tried first and dropped: edge width from the steepest 2% of slopes (a step blurred by 0.5 px read
  9 px, since the flanks of an edge were counted with its peak), and a hue count for every clip (a
  black and white film with 1% of its frame tinted counted four hues).
- ~~**R-395**~~ shipped (this PR), from R-394: heavy speckle that is new in every frame (a made picture
  with noise of a third of full scale) no longer hides the detail under it or reads as 0 px edges.
  `amount` correlates across all three Oklab axes and subtracts the tile's frame-to-frame noise
  variance from the aligned frame average once the tile clears `chance` (`0.008` to `0.022` against
  the clean picture's `0.026`, persistent speckle unchanged at `0.075`); `edge` weights each peak
  by how well its tile's wider-blur slopes persist and, when fine detail is not nearly unchanged
  between frames (`held < 0.9`), uses the aligned cross-gradient dot product so zero-mean noise
  cancels (`0.000` to `0.415 px` against `0.409 px`; blurred with heavy speckle `0.643` to
  `2.520 px` against `2.851 px`; flat with heavy speckle `0` to `null`). Clean persistent texture
  keeps its reading (`base`: `0.0264`, `0.409 px`; `show.mp4`: `0.513 px`, `soft.mp4`: `2.909 px`
  from `2.908 px`). Known answers added to `watchbesidetest.mjs` (34 to 36). Tried and dropped:
  weighting single-frame peak slopes by fine-detail `held` alone (still read `0.000 px` on noisy
  tiles, since the noise lives on the edge tiles too) and `sqrt(best)` scaling of `amount` (biased
  high on sparse edges under dense noise, `0.0332` against `0.0264` at amplitude 40).
- **R-395a** open, from R-395: on a blurred picture under heavy new speckle (`blur 3` with noise of
  a third of full scale), `edge` now stays soft (`2.520 px` against `2.851 px`), but `amount` still
  falls to `0.000` (clean `0.006`) because the blurred fine residual is too faint to clear `chance`;
  `docs/beside.md` still names the old R-395 limit and should be updated once R-395 ships.
- **R-396** open, from R-394: a chemical clock won on detail with both judges and measures less of it
  than the 1969 film of fine bubbles it beat (amount 0.009 against 0.018, edges 1.6 px against 0.9).
  What the judges called detail there is not fine contrast or edge width; look at what it was
  (structure at several sizes at once, fronts that carry detail as they move) before adding a measure.
- **R-397** open, from R-394: the read is checked on six pairs. Run it on the pairs of rounds one to
  three and on the second judge's first six, which have reasons too, and say where it disagrees.
- **R-398** open, from R-394: the eight measures are only in `beside`. Put them in design.json and in
  `benchmark` / `compare --against`, so a look can be set beside a whole folder of shows of its kind
  as percentiles, not one show at a time; and in `duel --reads`, so a loss lists them.
- ~~**R-399**~~ shipped (this PR), from R-394: `besideOf` now reports the median hue count per
  moment (`huesMoment`, over moments with at least `palette` strongly coloured) beside the pooled
  count (`hues`, kept under its name). `besideCompare` compares `huesMoment` whenever more than one
  moment was read and both sides supply it, falling back to `hues` when each clip has only one
  moment or per-moment counts were omitted; the `- colour` line and `colour.hues` say which count
  was used and why, keeping the pooled counts beside it. On made 4 s clips (`watchbesidetest.mjs`,
  36 of 42 to 42 of 42): four single-hue shots read `4.000` pooled / `1.000` a moment (was `none`),
  a four-hue single take reads `4.000` / `4.000` (was `none`), the four-shot clip now reads
  `Fewer hues per moment: 1.00 against 4.00` (was not called), and a one-hue take beside the
  four-shot clip now holds on colour (`1.00 against 1.00; pooled 1.00 against 4.00`, was
  `Fewer hues: 1.00 against 4.00`).
- **R-399a** open, from R-399: the six real judged pairs in `docs/beside.md` still show the pooled
  hue counts from R-394 (the real clips are not in this repository); re-run `reelreader beside` on
  them to record their per-moment hue counts and note whether any verdict changes.

- ~~**R-270**~~ shipped (this PR): blind side-by-side duels, `reelreader duel` (`scripts/watchduel.mjs`,
  `docs/duels.md`). Asked by the owner (2026-12-22): ChromaGlass's checks say a look is not broken;
  something has to say it is amazing, and which of two versions is more so. Marks could not (a
  round of 19 marked clips used only 2, 3 and 4) and nor can the card (rho 0.02 with public
  marks). Pairs, a bar of films the person finds amazing, a wow button and a reason; a
  Bradley-Terry fit with a level per set. First try had one prior for every entry and read the
  bar win rate too kindly (the truth inside the 90% range in 32 of 60 made rounds; with a level
  per set, 51).
- ~~**R-290**~~ shipped (0.7.0): the autorater (`duel --judge`, `scripts/watchjudge.mjs`), taught by
  a folder the person has rated (`--taste`), and the losses with their reasons, accounts and
  measures (`--reads`). Between two versions, 48 marked pairs: 11 of 24 cold, 16 of 22 taught.
  Round one, taught from that set only: 11 of 15 in all, but it took the bar's clip 16 times of
  16, so its 9 of 13 there is what "always the bar" scores. Bar pairs no longer count as trust.
  - **R-291** teach it from round one, where a version beat the bar four times, and score it on
    round two's pairs of two versions, which are what it is wanted for.
  - **R-292** the judge sees stills and a one-second burst. A model that takes video, or more
    bursts, should be tried against the same marks: motion is what the owner's notes name most.
  - **R-293** it hears nothing. Pairs with one piece of music could carry the beat read's figures.
  - **R-294** one liked and one passed-over sheet of six is the first thing tried. How many, and
    whether the person's notes in words help, is not measured.
  - **R-295** a local model has only been run against a stand-in server, never timed or scored.
- ~~**R-300**~~ shipped (0.7.0): the movement read (`scripts/watchmovement.mjs`). Movement was the
  reason for all nine picks a real show took from ours in the first round of duels, and the
  physics read's one median a clip could not say what about it. Now: how the liquid flows, camera
  or liquid, and how often something new appears. Known answers in `watchmovementtest.mjs` (25).
  A first version believed 135 of 162 vectors drawn at random; now none, and a true vortex keeps
  158 of 162. What it does not do:
  - **R-302** it does not predict picks. On 38 clips one person had judged, a model given only these
    measures did no better than a coin (36 of 68 pairs of the first set, 9 of 16 of the second),
    and small changes to the measures moved the first figure between 36 and 49. They describe;
    they do not rank.
  - **R-303** a quick boil under a flickering lamp cannot be followed by matching blocks (4 to 6% of
    the frame on one real show, 14 to 32% on two more). Following it needs every frame, or a
    trained flow model.
  - ~~**R-304** a plate slid or turned by hand reads as a glide~~ shipped (this PR,
    `scripts/watchhand.mjs`): the camera line says the plate likely moved when an off-centre light or
    a border holds still while the picture slides under it, or the liquid carries on after the plate
    stops. Otherwise it says it cannot tell, and why. It never says it was the camera: a plate with
    its own shading, slid by hand, is the same picture as a camera passing over a lit one. A
    camera's own dark corners read as a fixed lamp at first (12 of 12 made glides called the plate),
    so a centred, even falloff proves nothing (now 0 of 18). Small arrivals are R-328.
    - **R-334** made pictures only: none of the five real clips read had a whole-picture glide, so
      no real hand-moved plate has been read yet.
    - **R-335** a lamp fixed to the camera but well off its centre reads as a lamp in the room, so a
      handheld glide with one could be called the plate.
    - **R-336** a lamp off centre only across the slide, not along it, is missed (cannot tell).
- ~~**R-301**~~ shipped (0.8.0): the taste model (`reelreader taste`, `scripts/watchtaste.mjs`,
  docs/taste.md), a Gaussian process on one person's picks over the movement read and a video
  model's fingerprint of each clip (V-JEPA 2 ViT-L, MIT; DINOv2 base, Apache 2.0, for the look).
  First result, one person: on 15 clips marked in one sitting it guessed pairs of unseen entries
  56 of 68 from V-JEPA 2 alone, but marks shuffled among the shows and among the takes give 45 on
  average and did as well 5 times in 60, and on the duels a month later every kind of evidence sat
  at a coin (4 to 11 of 16).
  - ~~**R-305**~~ answered, and it stops there: the promised test. Its guesses and the autorater's were
    both written down before the person opened round two. Of 33 decided pairs the taste model had 23
    (0.95 bits) and the autorater 24, with 3 ties: 15 of 20 against 15 of 17 between versions of one
    look, 8 of 13 against 9 of 13 with the bar, where "always the bar" gets 10. No better, so no more
    work on the model and no more clips for it. Seen afterwards, a lead for the next round: where the
    two agreed on a pair of versions they were right 17 of 19.
  - ~~**R-306**~~ closed with R-305: more picks, on the pairs it asks for (`--next`), from the collected liquid clips. First
    14 pairs answered: guessed 8 of the 13 decided, 0.95 bits, on the pairs it was least sure of. A
    second page of 31: 9 of 24 decided. No more are asked for until R-305 is answered.
    Look at stills of the pool first: some collected clips were a band, or carried a burnt-in clock.
  - ~~**R-307**~~ shipped (0.8.0): a repeat answered "no preference" was reported as "no pair was
    answered twice"; the standing now says how many repeats moved to or from no preference.
  - ~~**R-308**~~ shipped (0.8.0): duels answered on five points, and one reason in place of several, or "other" in the person's words.
    On made people, 40 graded answers taught the taste model 91.0% of 3600 unseen pairs, plain wins
    88.7%. On 63 real duels they did not:
    27 of 53 graded, 28 of 53 as plain wins. Strong answers came back the same when repeated.
  - ~~**R-309**~~ shipped (0.8.0): views (`--views`, `viewsApart`). 19 of the first 70 pairs set a
    macro close-up against a whole plate and the macro film won 87% of them; without those the model
    guesses 26 of 37 held-out pairs, 0.95 bits, where with them it guessed 27 of 53, 1.01. With
    room shots apart as well, which the person asked for, 20 of 30, 0.97: a lead, not a result.
  - ~~**R-310**~~ answered, nothing to build: what the lens and the film do to a picture. The person
    said worn lenses, old film and very sharp close-ups are more interesting. On 63 duels films from
    the 1960s won 47% of 16 and sharpness as a number added nothing once macro was apart (14 of 28).
    Clips that differ in everything cannot answer it, so seven looks were shown against themselves,
    clean and through video filters. A worn lens (soft edges, fringing, glow) won 2 of 6 decided
    pairs and old film (grain, dust, flicker, weave) 2 of 5; four of the seven clean wins were for
    detail. "It might have won if it were more subtle", so film again on five looks: at 55% strength
    it lost all 5, at 30% it won 1, lost 1 and could not be told in 3. No wows. A look laid over a
    finished picture is not what draws them to old films. Tried and dropped: a worn-lens read.
  - **R-311** splits worth watching, from 51 pairs of one view, small groups: nearly colourless clips
    won 14% of 11, mirrored ones 25% of 8, bursts from a centre 72% of 9; made or filmed, old or new,
    drops or ribbons were level. Label them in the next rounds. Perhaps to be kept apart like macro and
    room: edited films against single takes.
- ~~**R-312**~~ shipped (0.8.0): fetching that says why it failed (`scripts/watchfetch.mjs`, docs/fetching.md).
  Of 25 of yt-dlp's failure messages, 4 got an explanation before, always "the address", which was
  wrong for an age check and a guess for a 403; now all 25 are named (`watchfetchtest.mjs` a). Setup check, one retry for what can pass, a pause between YouTube
  links, and none after the bot check. `reelreader fetch` for a list, resumable.
- ~~**R-391**~~ shipped (2026-12-23): a broken file's error was the last 400 letters ffmpeg said, memory
  address and all, and the cut could fall inside the address: "c0]" one run, "40]" the next, which failed
  the Windows batch check on main after it had passed on the pull request. Now whole lines, no addresses.
- ~~**R-390**~~ shipped (unreleased): `updateCommand` named Homebrew's own folder, which a consumer's
  scan for baked-in machine paths refused (ChromaGlass, on 0.8.0). A Cellar says the same on all three Homebrews.
- **R-313** open, from R-312: how much the 20 s pause buys is not measured. The bot check came after
  about ten downloads with no pause; note where it comes with one, from ordinary use, not by probing.
- ~~**R-400**~~ shipped (0.10.0): the sound's hits and whether the picture answers them
  (`scripts/watchhits.mjs`, `docs/hits.md`). "Not reactive to the music" was the commonest reason
  a look lost to another of ours in rounds four and five, and no read could say it. Each sharp rise
  in the sound, and the picture's biggest step in the 0.12 s after it against the 0.12 s before, on
  every frame. Before: nothing told a build with a press on the clap from the same build without.
  After: 21x (26 of 26 claps) against 4.3x (25 of 26), size 13% against 1.9% of the light. On the
  seven pairs where the owner named the music the look called more reactive has the larger lift in
  six. Luck: 9 of 585 reads of a picture against another song's hits said it answers (1.5%).
  Tried and dropped: the mean change in 0.2 s after against 0.1 s before (the answer is one or two
  frames long and the mean drowned it), a null made by sliding the sound round the film (a song with
  a steady beat lines up again every beat, so the spread it gave meant nothing; the count against a
  coin replaced it), one low-pass for the bass band (a clap is only 22 dB down in it, and 36 of 40 hits
  of a song with claps read as bass), and the form as the whole summed difference (all of the light
  moved read 200%).
- ~~**R-410**~~ shipped (0.11.0): bubbles and drops one by one (`scripts/watchbubbles.mjs`,
  `reelreader bubbles`, docs/bubbles.md). The owner found the bubbles of the drawn show too
  distracting. Beside seven clips of real dishes its bubbles hold 4.9 times their size of the
  picture's contrast (real: 1.0 to 1.5), all of those big enough to read have a dark rim (real: 0
  to 21%) at 11% of the light round it (21 to 64%), and they are thrown at 41% of the width a second
  1.8 times a second (real: 0 to 0.3 times). Closes R-255 but for its stair-step read, and most of
  what R-319 needs (a bubble followed). Tried and dropped: levels from the middle 98% of the range,
  a lost body's place judged a second late, the nearest body as the same body (264 false pops in 6 s).
- ~~**R-411**~~ shipped (this PR): trace thin shared walls in `scripts/watchbubbles.mjs`
  (`wallCells`) using separable O(n) morphological white/black top-hat on Oklab lightness, 3×3
  binary closing for 1–2 px breaks, and a Voronoi-like BFS across wall pixels so each cell claims
  its half of the wall for unbiased width. A frame counts as a foam or raft only when at least 6
  interior cells (roundness >= 0.85) share at least 6 edges and 30% of their wall perimeter across
  real (un-bridged) wall pixels; separate bubbles read unchanged (`walls: null`). Before and after
  on `scripts/watchbubblestest.mjs`: 60-cell bright-walled Voronoi foam moving slowly went from 1.5
  cells (followed 2) to 60 (followed 60, mean 11.04% vs 11.02%); dark-walled went from 0.5 cells
  (followed 1) to 60 (followed 60, mean 11.05% vs 11.02%); 60-cell raft on open liquid went from 20
  (mean 5.33% vs 6.75%) to 60 (6.76% vs 6.75%) for bright walls and from 21 (5.32% vs 6.75%) to 60
  (6.76% vs 6.75%) for dark walls.
- **R-411a** open, from R-411: isoluminant chromatic thin walls are missed (`null`, 1 of 60 cells);
  a raft whose wall polarity matches the surrounding liquid drops its outer ring where the rim
  merges with the ground (45 of 60 on bright-on-bright and dark-on-dark); partial foam cells cut by
  the frame border are not counted in `cut`; a regular grid of thin lines also reads as packed cells.
- **R-412** open, from R-410: air or oil. Both are bodies. Air bends light out at its edge (a dark
  rim, a small glint off centre), but seven real clips hold two sure air domes: needs named footage.
- **R-413** open, from R-410: what moves inside a still outline (swirls turning in a dome). Not read.
- **R-414** open, from R-410: pops and joins that can be quoted. Looked at one by one on three real
  clips: 4 of 5 joins between clear drops are real, 0 of 2 where drops touch and stay two, and none
  of 3 counted pops is one (haze at the dish's edge, bits of a swirl). The ones missed were not
  counted by anyone. Needs a minute of real footage with its pops marked by hand; the seven clips
  are 1 to 10 s.
- ~~**R-415**~~ shipped (this PR): bodies cut by the frame are detected separately by sub-pixel
  circle fit to the convex outer boundary chain (60°+, radial RMS <= 2.5% of radius or 0.5 px,
  outside-circle pixels < 5%, edge >= `o.edge`), counted in `cut` and `cover` (with hollow cut rings
  filled inside the fitted circle), and kept out of `bodies`, roundness, rim, white discs, width
  percentiles, `pull`, `blownIn` and tracking. `largest` uses the fitted circle diameter only when at
  least 120° of the arc (20+ points, RMS <= 1.5% of radius) shows, calibrated across synthetic jitter,
  wobble and blurred H.264 discs. On a made dish of 18 discs (6 cut, largest showing a third of its
  width): cover went from 10.43% (-8.40 pts off 18.83%) to 18.96% (+0.13 pts), largest from 10.56%
  to 25.01% (true 25.00%); with a third cut off: cover 22.23% (true 22.10%), largest 25.00%. A dish
  with no cut body reads identically on every existing measure (`cut: 0` added).
- **R-415a** open, from R-415: strongly oval cut bodies (`long >= 1.5`, circle RMS >= 5.9% vs 3.3%
  on wavy swirl lobes) are still skipped, and `blownIn` / `pull` still read whole bodies only.
- **R-401** open, from R-400: fit on a song without drums. The one pair of the seven it had the
  wrong way round is to a quiet song with 20 to 29 soft hits, where the owner picked a look as
  fitting the music and it answers none of them. What fits there is not an answer to a hit: pace
  against the song's, or change with its phrases. Needs judged pairs to quiet songs first.
- ~~**R-402**~~ shipped (this PR): `hitsAcc` / `hitsFrame` now record each frame's mean brightness
  (`lum`), and `hitsRead` cross-correlates the sound's onset envelope (`onsetEnvelope(pcm)`, passed
  from `hitsFile`, or a pulse envelope built from `hits` when called directly) with the linearly
  detrended brightness envelope over 0 to 1 s per hit, on the 10 ms hop grid. Using mean brightness
  keeps the peak at the swell's top (the absolute step size vanishes there). A delay is reported
  beside the existing counts (without changing how hits are counted as answered) only when the mean
  curve clears `0.85` of each hit's own 1 s brightness spread and per-hit peak lags agree within
  100 ms past chance (`p < 0.001`), taking the earliest local peak within 90% of the maximum both
  per hit and on the mean curve so hits closer than 1 s do not split votes onto the next hit's echo
  (a 120 bpm flash read 540 ms on the first draft, `none` on Linux/Windows CI when rounding flipped
  the raw `argmax` per hit to the echo, and 40 ms across all hits after). When `all` hits disagree
  (below 70% within 100 ms), a single hit kind (`bright` or `bass`) with at least 80% agreement and
  tighter `p` is reported instead. On made 16 s clips with bass notes every 1 s and Gaussian
  brightness swells peaking at 0.1, 0.3, 0.5 and 0.8 s: before, no swell delay on any of the four
  (`0.1s` `light`, `0.3s` `none`, `0.5s` `none`, `0.8s` `late`); after, `100`, `300`, `500` and
  `800 ms` with the same verdicts (`0.5s` was `11 of 16`, `lift 1.054`, `none` locally and `faint`
  on Linux/Windows CI from drifting-shape rounding, unchanged from `origin/main`). A clip swelling
  every 1.37 s reads `null`, as do flat-brightness clips, a 5 s wave, a linear drift and random
  noise. `node scripts/watchhitstest.mjs`: `all 35 ok` baseline, `8 of 43 FAILED` on unmodified
  `watchhits.mjs` with the new checks, `all 44 ok` after.
  - **R-402a** open, from R-402: `swell` tracks the whole picture's mean brightness (`lum`), not
    slow `form` motion swells with flat brightness; `docs/hits.md` still lists slow answers as
    unmeasured, and the swell thresholds are module constants rather than `hitsWeights` keys (to
    keep `docs/weights.md` untouched).
- ~~**R-403**~~ shipped (this PR): `hitsFile` decodes a second mono copy of the sound at 22.05 kHz
  (in parallel with the frame decode, aligned to the same first frame) for hit kinds alone, keeping
  hit timing and strength from the 8 kHz onset envelope. When a hit has a low rise, its kind comes
  from the sustained band above 3 kHz (two cascaded one-pole high-pass filters) two hops (20 ms)
  after the peak: past a kick's beater click while a snare or clap still rings, requiring a
  `brightDb` rise over the hops before and a level within 30 dB of the low peak. On a made 48 s
  song at 124 bpm (98 hits, snare on every second kick): 8 kHz alone called 8 of 49 snared kicks
  and 4 of 49 bare kicks bright; with 22.05 kHz, 49 of 49 snared and 0 of 49 bare. With a beater
  click on every kick and a clap on every second kick: 14 of 49 clapped and 7 of 49 bare before,
  49 of 49 clapped and 0 of 49 bare after. End to end on a 16 s clip (31 hits, jolts on snared
  kicks): 0 bright hits before (bass 24×, 23 of 31), 15 of 15 bright answered (48×, 11%) and 8 of
  16 bare kicks (0.98×) after. Existing test clips keep the same hit kinds.
  - **R-403a** open, from R-403: `hitsLines` still reads "bright hits (claps, snares, hats clear
    of the bass)" because existing checks in `scripts/watchhitstest.mjs` match that phrase; update
    both together, and note that very quiet snares, snares ending inside 20 ms, or snares whose
    energy stays under 3 kHz still count as bass. Also note `docs/hits.md` still describes the
    8 kHz-only limitation.
- **R-404** open, from R-400: how much is enough. `size` is not comparable across looks: fine
  moving lines change a third of their light on any frame (one moire look read 29%), and the two
  looks the owner asked to move more on the beat answered nearly every hit with 0.3% and 1.2%.
  Wants a size in what the eye sees (how much of the frame moved, and how far), and a bar from
  judged takes of one look at several strengths.
- ~~**R-405**~~ shipped (this PR): when both the cadence read and the hits read run (and the sound
  has enough hits to decode), one ffmpeg decode feeds both sizes via `split=2` and `vstack` in a
  single `gray16le` rawvideo pipe (`cadenceRead` takes an optional `hits` option; `watchhits.mjs`
  exports `hitsDecodeAudio` and `hitsNeedsDecode`, and `hitsFile` accepts optional `acc` and
  `kindPcm`). Scaling once to `160x90` and down to `64x36` changed cadence's bytes (33,244 diffs,
  max 10 levels on 2 s of 1080p60), so both branches scale straight from the decoded frame; widening
  8-bit `gray` to `gray16le` keeps the exact 8-bit byte in each high byte for both TV and PC
  ranges (0 diffs across 0..255). Each read enforces its own `maxSec` and `maxFrames` caps, and
  `watch.mjs` keeps separate error reporting if only the 22 kHz audio decode fails. Measured on a
  made 20 s 1080p60 H.264 clip with AAC thumps (three interleaved rounds, both reads together
  including the 22 kHz audio decode): `3.05s`/`1.81s` (`40.8%`), `3.03s`/`1.79s` (`40.9%`),
  `2.68s`/`1.62s` (`39.6%`); median `3.03s` to `1.79s` (`40.9%` less). `design.json` is byte for
  byte identical on all four testset clips (`34125`, `39727`, `34507`, `35346` bytes) and on the
  20 s 1080p60 clip with audio (separate cadence + hits merged vs shared). Tests:
  `node scripts/watchcadencetest.mjs` `55/55 passed` baseline, `55/57 passed` with new checks on
  old code, `57/57 passed` after; `node scripts/watchhitstest.mjs` `all 44 ok` baseline,
  `2 of 46 FAILED` with new checks on old code, `all 46 ok` after.
  - **R-405a** open, from R-405: on clips much longer than `hits.maxSec` (60 s) with no
    `--cadence-max-sec`, the combined filter still scales the hits branch past 60 s even though
    the JS side stops feeding `hits` there; also 4K and VP9 whole-run timings were not re-measured
    here (and the four testset clips have no audio track, so audio-bearing parity was checked on
    the made 20 s 1080p60 clip and `watchhitstest.mjs`).
- ~~**R-318**~~ shipped (0.8.0): blinking detail (`scripts/watchblink.mjs`). Three notes in round two
  said bubble rims "go light and dark constantly" and that it distracts, and no read could see it:
  the picture's light stood still (0.2 to 0.3%) and samples are 4 to 10 a second. On the round's 28
  clips it finds all 14 that share the blinking setting, at 2.0 a second, and none of the 2 versions
  without a steady one; of 12 clips of real shows it names 2, both edited films whose whole picture
  pulses, and says that. Tried and dropped: whole-frame regularity alone (waves passing are as
  regular; the tiles' shared moment tells them apart), rates over 5 a second and shallow ones at the
  key frames' rate (the encoder's own pulse, found by the made clips).
- **R-319** spots that blink out of step with each other: they cancel in the whole frame, and in a tile
  one blinking bubble could not be told from one passing. Needs the bubble followed.
- ~~**R-314**~~ shipped (0.8.0): kinds of movement at once (`scripts/watchkinds.mjs`). Notes in round
  two praised "two different types of movement" and "movement that is not just flow", and the
  movement read's medians over the frame could not tell a plate that slides here and turns there
  from one that does the same all over. On 25 of the round's clips it runs from 1.1 to 3.2; the
  version that won all its pairs has the most of the versions (2.8, 3.0), the one that lost all has
  2.2 and 2.9, and against real shows the winner had more in 6 of 10. A description, not a score.
  Tried and changed: kinds by energy alone (a whirl over half the frame read a tenth turning).
  Not seen: two layers crossing in one place, which is the depth work's.
- ~~**R-315**~~ shipped (0.8.0): texture (`scripts/watchtexture.mjs`). "Texture is really important
  - and we probably don't lean into that enough", with a wow for the film that had it. On round two's
  clips the renders read 0.27 to 0.41 fine and 17 to 33% grain, real shows mostly 0.38 to 0.63 and 31
  to 73%. The winner was finer in 7 of 10 pairs of versions and 10 of 13 with a show, grainier in 7
  and 10 (the version that lost everything left out; with it, 9 of 20 and 12 of 20). A lead for the next round to test. Tried
  and changed: comparing the two frames in place (a fast close-up lost two thirds of its texture to its own movement).
- ~~**R-316**~~ shipped (0.8.0): `duel --reads` and batch rows carry flow speed, kinds of movement, texture,
  linearity and the blink, which the score's "what winners have more of" then reads.
- ~~**R-317**~~ shipped (0.8.0): waves (`scripts/watchwaves.mjs`). "B is too smooth. A has acceleration
  and deceleration of the waves": A reads 4.3 doublings of speed up and down in place, B 0.7. The wide
  versions of the look read 0.5 to 1.1, the one that won most the highest; real shows 0.6 to 4.3. The
  winner had more in 5 of 10 pairs of versions and 6 of 9 with a show, so no score. A second note
  about realistic waves is not explained by it (0.6 against 0.6): that film is only faster.
- **R-271** which measures follow duels: once two or three rounds are in, the leads the score
  prints (within contenders, within the bar) against a round made on purpose to move them. A
  measure that holds in a second round is the first thing here that may be called a hint of
  "amazing"; until one does, none is.
- **R-272** a longer sit. A duel is 20 s from the middle, so a film's build, its return and
  whether it can hold a room are not asked. A second page: two minutes each, one question ("when
  would you have looked away?"), fed by the slow-change read when it lands.
- ~~**R-273**~~ shipped (2026-12-22) with R-25: watchpagetest.mjs drives duels.html in Chrome at
  phone width by touch (a pick locked until both clips played, a dragged bar not counted, kept over
  a reload, the saved file's shape). Landscape is still by hand only.
- ~~**R-274**~~ shipped (this PR): `fitStrengths`'s `draws` now runs seeded preconditioned
  Hamiltonian Monte Carlo in whitened coordinates `u = L' (x - s)` from the mode's Cholesky factor
  instead of Laplace's symmetric Gaussian draws, leaving the MAP `strength`, `priorSd` and
  `LEVEL_SD` untouched (`scripts/watchduel.mjs`, +7 ms per round: 71.99 ms to 79.05 ms). On 600
  rounds drawn from the model's exact prior (`N(l_g, 1.5^2)`, `l_g ~ N(0, 2^2)`), 90% coverage
  rises from 515 of 600 (85.8%) to 544 of 600 (90.7%); on 60 extreme one-sided rounds
  (`ours = -2.5`, `bars = 1.5`, `watchdueltest.mjs` (i)), from 39 of 60 (all misses low) to 56
  of 60 (max `|mid - MAP|` 0.0377 to 0.0057); on one-group 9-0, from 0.691/0.933/0.990 to
  0.783/0.946/0.994 against exact 1D quadrature 0.777/0.948/0.995; on `(e)`'s all-bar-wins round,
  from 3% (to 23%) to 2% (to 10%); on 0 of 5, from 7% (0% to 46%) to 4% (0% to 29%). On
  `watchdueltest.mjs` (b)'s 60 rounds, coverage went from 51 of 60 (9 low, 0 high) to 48 of 60
  (6 low, 6 high; over 600 rounds of the same generator, 494/600 = 82.3% with 106 low and 0 high
  and bias +0.0427, to 510/600 = 85.0% with 50 low and 40 high and bias +0.0116).
- **R-274a** the remaining 5% gap on `watchdueltest.mjs` (b)'s generator (`510/600 = 85.0%`,
  `48/60` on its seeds, against the R-274 brief's target of `52 to 57 of 60`) is not Laplace:
  three independent exact samplers (HMC, RWMH, Student-t importance sampling) agree on `48–50/60`
  because `(b)` draws `ours ~ U(-2.5, 0.5)` (`sd = 0.87`) and `bars ~ U(0.3, 1.3)` (`sd = 0.29`),
  narrower than the model's fixed `priorSd = 1.5`, so posterior draws of `o_i - b_j` spread wider
  and compress `mean(sigmoid(o_i - b_j))` at 40 pairs (reaching 88.3% at 400 pairs). Lowering
  `priorSd` to 0.5 raises (b) to 52/60 but drops per-entry coverage from 91.0% to 79.3%; a
  hierarchical shared `sigma` stays at 84.5% (169/200). Also note: `bar.rate.mid` stays within
  0.0019 mean / 0.0049 max of the MAP, but shifts 0.030–0.031 mean / 0.043–0.044 max below
  Laplace's upward-biased median (because symmetric Gaussian logit draws inflate
  `mean(sigmoid(o_i - b_j))` through Jensen's inequality). Decide whether real rounds need a
  tighter entry prior or a MAP-centered bar rate.
- ~~**R-392**~~ shipped (this PR): `duel --match` fits each pair inside the smaller clip's box
  without scaling up, divides a faster clip's frame rate by a whole number where that lands
  within 20% of the other clip's (leaving it alone and noting why otherwise, R-393), matches
  video bitrate in two passes, cuts a clip separately per target when it meets different sizes
  (mirrored on repeats, still numbered blind), and records what it did in `duels.json` under
  `match` and `pairs[].match` (without `--match` the output is unchanged). On a made
  1920x1080@60 clip against a 640x480@25 one (`watchdueltest.mjs` (h)): before,
  1280x720@60 at 1955 kb/s against 640x480@25 at 1009 kb/s (93.8% gap); after `--match`,
  640x360@30 (60 halved) at 1047 kb/s against 640x480@25 at 1009 kb/s (3.8% gap).
- **R-392a** a line in `duel --score` for rounds made without `--match` (the first three rounds
  met shows unmatched), left out of R-392's PR; `duels.json` now carries `match: true` when
  matched so the score can read it.
- **47p-5f** refit from real ratings: done once in ChromaGlass (2026-11-28, 19 clips: the
  real-show card 0.59 over all, -0.05 among the 12 takes; the fit 0.17, not used). Its two
  faults are 47p-5j (shipped) and 47x-18. Next round: rate with groups.
- **R-97 Physics-IQ's real liquid clips to calibrate the physics read**. Physics-IQ films real
  lab scenes (pouring, splashing, fluids and solids) from several angles; its liquid clips give
  the physics read (flow speed, turning, spreading, carried vs fading, lifetime) real liquids to
  be calibrated on, where today it is calibrated on ChromaGlass's plate and made clips. Licence of
  the clips read and written here first; if it does not allow tuning anything shipped, the clips
  only grade. Check: on its liquid clips the physics read's numbers fall in a stated band per
  scene, and a rigid object scene is not read as a liquid.
- **R-94 more rated video sets, licence first**. Look on Hugging Face for rated or labelled video
  sets (quality opinion scores, shot boundaries, shot types, aesthetics) beyond YouTube-UGC and
  LIVE. Each gets a line here: name, size, what it rates, its licence as published, and whether
  it may tune anything shipped (clean licence) or only grade (no licence or non-commercial). The
  read goes on the Mac beside the other sets (`public-ratings/`). Check: R-78's tables gain a
  row per set used, with its licence in the row.
- **R-91 DOVER for quality** (optional local describer, R-62's layer). R-78 put DOVER's
  technical score at rho 0.64 with YouTube-UGC opinion scores against our blockiness at -0.55,
  and R-55 found our noise read follows it. As an optional reader it gives a learned
  technical and aesthetic score per shot, labelled "model" in the report. Licence of code and
  weights to confirm first (trained on rated sets whose own terms matter). Check: on the
  YouTube-UGC subset R-78 used, its rho with MOS is printed and must stay within 0.05 of 0.64.
- **R-96 DINOv2 features as a second realism and quality judge**. A distance between DINOv2
  image features of a clip and of real footage (an FVD-style score with DINOv2 in place of the
  older video network), a second learned judge beside DOVER (R-91), which published comparisons
  find tracks people's judgments of realism more closely. Optional and local like the rest,
  labelled "model" in the report (R-79). Licence of code and weights to confirm first (DINOv2's
  repository says Apache-2.0). Check: against human ratings (YouTube-UGC MOS as in R-78, and the
  owner's takes ratings when they are in), its rho is printed beside DOVER's and our own reads;
  it ships only if it adds to them (a partial correlation above zero with the bootstrap interval
  clear of it).
- **R-41** a public-ratings prior: read YouTube-UGC, LIVE-VQC and LSVQ once, keep only the card's
  measure rows, fit a rank ridge (weights printed per measure), and ship it with attribution as
  the `--general` grade only if it beats the real-show card on each set's held-out split and
  across sets. Full YouTube-UGC at 360p is about 21 hours of reading in the cloud.
- **R-42** the refit blends a person's marks with the R-41 prior, shrinking toward the prior when
  few clips are rated (`n_prior` chosen by left-out agreement within groups); the takes-only
  round decides prior, own fit or blend.
- **R-24** the grouped fit takes one set of bands, the union of each group's best. A card per
  group (a take graded against the best takes) would be finer for a program that knows its
  footage's group; `card-fit.json` would carry each group's bands and `loadFit` take a group.
- **47x-18** the card cannot rank one take against another: among ChromaGlass's 12 takes the
  real-show card agreed -0.05. The leads found by hand (coloured share -0.63, sound rms 0.63,
  hue spread 0.58) are what the refit's leads now print; a takes-only round spread on purpose
  along them would test them, and a canon built on the ones that hold would rank takes.
- **47x-16** calibrate the report card's real-show bands with more real optical liquid shows, so
  leave-one-out scoring passes on at least five canons a row. ~~shipped~~ (this PR, 0.4.1): ten
  rows added (13 in all), watched 2026-12-19 with 0.4.0 at 4/s, up to 3 min, from 170 public
  candidates judged in search order against rules set before any score was read: (a) a real
  optical projection, not a screensaver, stock clip or digital effect; (b) a show, not a tutorial
  or product demo; (c) moving footage; (d) at least 30 s where the projection fills the frame or
  crops to a clean rectangle (no band, stage lights, people or screen edges); (e) one row per show
  or artist. Ten were taken (stopping at candidate 53); leave-one-out passes on all thirteen rows
  (each 5 to 7 canons graded, the lowest 6.5).
- **47x-16b** ~~shipped~~ (this PR): one clip (YouTube HwQPPysrTTM) first scored Restraint 4.2,
  because its 0:00-3:00 span opened with about two minutes of nearly still liquid (longest rest
  120.5 s, calm 0.755): the operator not yet working, not the show. A rule was then fixed before
  any re-watch was read, and applied to all ten: a span may not open with a near-still stretch
  over 30 s; if it does, it starts where the frames show the liquid clearly flowing. Only that
  clip broke it (flowing from 1:12); re-watched 1:12 to its end (128 s) it grades 5/7, lowest
  8.3, and the other rows' spans were unchanged. Disclosed because the rule came after a score.
- **47x-16c** four of the ten new rows are low-bitrate sources (0.026 to 0.044 bits a pixel,
  blockiness 1.10 to 1.20) and carry no spectrum, forms or scale: Complexity's bands come from
  nine rows of thirteen. Better copies of the same shows (or more rows) would widen it; the
  re-watched row passes on five canons, the minimum, and is the weakest.
- **47x-16d** ~~shipped~~ (this PR, 0.4.1): a band is the 10th to 90th percentile of the rows, not
  their range. With thirteen rows the range is set by the one most unusual show on each measure,
  and a user of the package (ChromaGlass's own card check) went red on it: a washed grey test clip
  scored Intensity 5.2 (inside the widened band; its bar is under 3) and a slow two-hue clip and a
  fast dense one tied on Restraint (gap 0; bar 1). With 10th to 90th: grey 2.7, gap 1.5, and
  leave-one-out still passes every row (5 to 7 canons, lowest 6.4). Chosen after those failures
  were seen, and disclosed for that reason; known answers in watchweightstest (m).
- **47x-16e** ~~shipped~~ (this PR, 0.4.2): seven of the thirteen real shows sat under the mode
  read's light cue (near black 0.004 to 0.098 against `minNearBlack` 0.1): projections cropped to
  fill the frame have little dark ground, so `readMode` called them general and ChromaGlass's mode
  check went red on 0.4.1's rows. Lowering the floor alone fails (the lowest row, 0.004, is below
  Big Buck Bunny's 0.02). Tried and failed to separate them from Big Buck Bunny: colour statistics
  (hue spread, saturation of the bright part, chroma percentiles) and a Beer-Lambert chromatic-edge
  read; only the cut rate does. So light now also passes for one take (at most 2 cuts a minute)
  whose colourfulness is at least `mode.minFilledColourfulness` 68 (Big Buck Bunny 59, dim shows'
  lowest 70). Light passes on 12 of 13 real shows (was 6), liquid on 6 (was 3); Analog Visuals
  still fails (2.2 cuts a minute, colourfulness 54). General footage (YouTube UGC, 20 s clips: animation, cover songs, gaming, vlogs and more): at the first bar tried, 65, the second way passed light on 6 more of 195 clips and 4 of those passed all three cues; the vetoes caught 3 (words on screen, a face), and the fourth, hands making a bracelet in one take at colourfulness 67.1, read as liquid. At 68 none of the 195 newly reads liquid (2 pass light alone, failing own or vetoed). The gap between that clip and the dim shows' lowest (70) is narrow: a new real show between 67 and 68, or everyday footage above 68 that passes take and own with no face or text, would cross it.
  `scripts/watchmodetest.mjs` holds the rows.
- **R-43** per-dimension checks: colour, lighting, composition and camera trajectory against
  Maxwell or VADB (once their authors allow it), camera moves against CameraBench's CC BY labels
  (R-9), shot scale against MovieNet or CineScale (R-11), cuts against AutoShot. Research-only
  sets report a rho and p only; nothing fitted on them ships.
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
- ~~**R-55**~~ shipped (this PR): `noiseKind(frames)` in `scripts/watchquality.mjs` (called from
  `qualityRead()`, printed beside `noise` sigma in `summary.md` and stored in `design.json` as
  `quality.noiseKind`, keeping `noiseSigma()` unchanged) tells `'shot'` (residual spread rising as
  the square root of the 3x3 local mean across brightness bins, log-log slope 0.30 to 0.72 and
  R^2 >= 0.80 in both log-log and variance-linear fits), `'grain'` (cross-still residual
  correlation >= 0.40 with fixed sigma >= 0.5 on unclipped flat pixels where the local mean moved
  by more than 4 grey levels), and `'blocks'` (phase-invariant column/row-median 8 px grid step
  ratio >= 1.25, catching motion-compensated P-frames whose old block boundaries drifted off
  `(0, 0) mod 8`), or `'none'`. In `watchqualitytest.mjs` (22 new checks, 36 ok / 22 failed before,
  58 ok / 0 failed after), lossless `ffv1` clips at sigma 4, 8 and 12 name `'shot'` (slopes 0.46,
  0.52, 0.49), `'grain'` (correlations 0.99, 1.00, 1.00) and synthetic 8x8 `'blocks'` (ratios 3.40,
  6.51, 9.56); lossy `mpeg4` (`-q:v` 8, 15, 25; RMSE 3.25, 4.75, 6.13) names `'blocks'` (ratios
  2.68, 2.43, 1.91); clean moving foliage (`noise` 10.85), multiplicatively lit crisp detail
  (`noise` 3.24, slope 0.83), static foliage (`noise` 10.85) and constant white noise (`noise`
  7.99) each name `'none'`.
  - **R-55a** check `noiseKind` on the 36 YouTube-UGC clips against DOVER's technical score and
    Maxwell's noise mark, and decide whether to add a linear-light (gamma-undone) shot-noise check,
    H.264 deblocked-block detection, and a native-resolution read when clip width exceeds
    `QUALITY_WIDTH` (1280). Also `watchquality.mjs` still keeps `noiseSigma` itself unchanged.
- **R-40** a technical-quality read for the card: ~~blur, noise, clipping and flicker~~ shipped
  (this PR, `scripts/watchquality.mjs`: Crete's re-blur ratio, Immerkaer's noise sigma over the
  flattest 80%, blown and crushed shares, RMS second difference of the mean; 18 made-picture
  checks), and `cardMetrics` now carries them with the footage check's blockiness, cutoff and
  bits per pixel. On the 36 pilot clips only blockiness follows MOS (-0.55, p 0.0005); blur
  -0.19 (p 0.27), noise +0.20 (p 0.23, the wrong way: fine detail on good phones reads as
  noise), clipping and flicker near 0. Open: banding (flat steps across a gradient, told from a
  hard-edged graphic), and checking blur and noise against Maxwell's sharpness (T-1) and noise
  (T-3) marks over 4,543 clips before any fit leans on them.
  Banding tried and failed, 2026-12-22: the share of a still in staircases (three or more flat runs
  of 6 px up, joined by steps of 2 to 8 levels the same way). Made ramps posterised to steps of 4 and 6
  levels read 100%, a clean ramp and a hard-edged graphic 0%, but so did a posterised ramp under
  3 levels of grain; and on 117 YouTube-UGC clips the highest were an ordinary chalkboard lecture (8.1%)
  and a filmed game's dark surround (8.4%), with a plain web page at 2.0%, none visibly banded. It
  needs real clips marked as banded to set a bar on.
  Also fixed on the way: a grey clip through a 4:2:0 codec crashed the structure read (a hue
  with no bin); it reads grey now.
- ~~**R-21**~~ shipped (2026-12-22): while a text box has the focus, a press on any control of
  rate.html keeps it there (`preventDefault` on `pointerdown`), so the tap lands. Chromium by touch
  never lost the tap itself (mark saved with the fault in), so watchpagetest.mjs stands the phone
  in: a click whose own tap took the focus out of a text box is swallowed. With that, the mark, a
  canon's mark and Pin were lost before and land after; a tap on no control still closes the
  keyboard. The duel page's own-words box had the same fault (a pick lost) and the same fix. Not
  yet seen on a real iPhone.
- ~~**R-25**~~ shipped (2026-12-22): `scripts/watchpagetest.mjs`, 21 checks on rate.html and
  duels.html in the machine's own Chrome over `--remote-debugging-pipe`, so no dependency and Node
  20 too. No browser: SKIPPED, and SKIP (not ok) in testparts' list; on Linux CI that is a failure.

### Shots and story misreads

- ~~**R-159**~~ shipped (2026-12-22): report.html has a "Platform fit" section after the read (each
  platform, what fails and why, what passes), with its source label. Before, 0 mentions of Shorts or
  TikTok on the page. Checked at 1280 and 390 px: nothing overflows (watchreporttest (f), (i)).
- ~~**R-160**~~ shipped (this PR): people seen from behind read as "no one in it"
  (`scripts/watchpeople.mjs`). A body detector (NanoDet, Apache 2.0) runs on the frames with no
  face. On eight clips kept back from the build: people found in 4 of 4 with people (0 of 4
  before), none claimed in 4 of 4 empty scenes. It never feeds the liquid vote or the hook score,
  which were set on faces. Left open:
  - **R-340** a crowd is counted low: the launch crowd reads "up to 2 in a frame". The model sees
    416 pixels, so small people are lost; tiles would find more, at more time.
  - ~~**R-341**~~ shipped (this PR): 318 ms a frame in plain JavaScript, 52 ms with a small
    WebAssembly kernel for the 1x1 layers, the same outputs to 0.00002. The face models use it too.
  - **R-342** glowing round liquid scores up to 0.80 as a person, above a real one at 0.57, so the
    read is skipped on liquid. With `--general` forced on a liquid show it can still claim people.
  - **R-343** a body cut by the frame's edge cannot be sized by height alone; the box's shape only
    caps it, so a near shot of a back can read a size too wide.
- **R-161** a mounted camera shaken by what it films reads as handheld. The same sample's
  remote cameras on the launch tower (shots 1 to 12) are bolted down and shaken by the launch.
  reelreader calls 6 of 15 shots handheld. Shake that rises and falls with the picture's own
  loudness or motion, with no drift between shakes, is a mount, not a hand.
- **R-163** (part shipped: made outlined clocks on 180 lines, one of them white only 85 over smoke, are found; the real tape is not tried again and its digits may still not be read, R-353) a large burnt-in clock is not found as on-screen text. The omnibrains.org NASA
  countdown sample (0.3.5, 2026-12-06, 320x180 tape) shows the count ("02 37" down to "00 08")
  in a corner, on one camera's shots (0:10–0:22, 0:42–0:55, 1:38–1:44, 2:35–2:39), yet the
  text read finds only the camera number "005", first at 2:43.5. Tried 2026-12-06, not shipped:
  (1) the 180-line source is doubled to 360, so a stroke's 90-level step becomes 45 over the
  edge's two pixels, under `text.edge` 56; measuring across the source pixel (reach 2) alone
  finds the clock on 0 of 210 one-second frames. (2) The digits are outlined seven-segment
  strokes, so no one cell has edges both across and down, and their white is often only 85 over
  the smoke; letting a cell borrow those from its 3x3 neighbours finds the clock on 34 frames
  (every second it is up) but other boxes rise from 2 to 791 (the tape's top line, the grey pad
  pictures), and tighter fill or edge bars lose the clock first. (3) Tesseract reads none of the
  clock's crops ("ip G2", "mT"; digits only: nothing), so found, it would still be dropped as no
  words. Next: a counter test (a fixed box whose strokes change once a second while the rest
  holds) rather than looser cells, and whether macOS Vision reads the crops. The black-boxed
  camera numbers (AA2, 027, 037) are missed too: found at reach 2, not read.
- **R-164** TransNet V2 counts videotape dropouts as hard cuts. The same sample's torn-picture
  flashes (1:08.5, 1:45.4, 2:15.9) give 22 TransNet cuts against the rules' 14, with shots of
  0.5 s and 0.1 s. **Shipped (0.3.6):** `mergeDropouts` folds a torn stretch (under 1 s,
  changing frame to frame over 5 times the steadier neighbour) into one cut, and drops a tear that
  returns to the same picture; weights `transnet.dropout`, watchtransnettest (g). The sample: 22
  hard cuts to 18, the 1.0, 0.5, 0.1 and 0.9 s stretches gone. The rest of the gap to the rules'
  14 is switches between two grey pad cameras the rules miss (78.0, 91.5, 96.7 s, on the frames).
- **R-165** the report's Hook table overflowed its card on a desktop: 1317 px in a 1066 px card at
  1280 px, the one section table outside `.scroll`, every cell on one line. **Shipped (0.3.6):**
  in `.scroll`, its two sentence columns wrap (`td.prose`): 1034 px at 1280. watchreporttest (j)
  fails any section table outside a scrolling box.

- ~~**R-46**~~ shipped (2026-12-22): a shot with no face found is unknown, not wide. It is counted apart
  (`counts.unknown`, `coarse: 'unknown'`) and left out of the close, medium and wide shares, which are
  now of the time a face could be sized; `unknownShare` is the rest. The test set's `general-film.mp4`
  (a cartoon the detector mostly misses): before "1 medium shot, 7 wide shots (medium 20%, wide 80%)",
  after "1 medium shot", 7 with no size. The hook reads the opening's faces, not shot sizes, and the
  batch and compare reads do not use them. R-20's learned scale model would size the unknown ones.
- ~~**R-47**~~ shipped (2026-12-22): the running time at each size is counted by the frames looked at, not
  given whole to the shot's one size, and a shot that ends at another size than it began says so ("shot
  1 goes from full to close-up", in the summary, the story brief and the report). A made 8 s push in from
  a face 8.5% of the height to 45% in its last two seconds: before wide 100%, after wide 75%, medium 13%,
  close 13%. A face that hovers at a line (34 to 36%) is not a move. Frames before any face is found are
  unknown, not the size that follows.
- ~~**R-48**~~ and ~~**R-174**~~ shipped (this PR): each shot's motion now has a source (`camera`,
  `subject`, `screen`, `graphics` or `unsure`) and a trust (`scripts/watchcamera.mjs`). A fit that
  holds on one moving region while the frame's border is still or goes its own way is "subject
  motion"; a strict up-down or sideways slide between fixed bars is a "scrolling screen"; a
  wipe or text growing on a card is "graphics moving"; still panels over a moving view lower the
  trust ("may be a game's view"). Of 12 made pans and pushes over photographs, 10 never shown to
  the build, all 12 stay the camera's. An animated trailer's five title cards were "push in" and
  are "graphics moving". Three shots of 18 liquid films, pushes and rolls before, are now
  "subject motion". Left open:
  - **R-349** a game with no panels on screen still reads as a camera, and the clips R-174 was
    written from were not at hand to try again.
  - **R-350** only one phone recording was tried, and the build saw it.
- ~~**R-49**~~ shipped (2026-12-22): the Overall names the motion ("Its motion is strongest about a third of
  the way in, at 0:06"), so it no longer reads as the best moment (12 s of motion, colour, light and
  sound) or the intensity peak (cuts, motion and loudness), which are other measures at other times. A
  rest already ended at a cut (R-180). The light and colour are read in sixths too: the test set's film
  (0.68, 0.55, 0.53, 0.37, 0.41, 0.54) read "darkens", now "darkens to about 0:12 and then comes part of
  the way back"; a one-way change still reads "darkens", a wobble under a step says nothing.
- ~~**R-71**~~ shipped (2026-12-22): the story brief marks what a known gap still covers (`CHECK_ON_SHEET`,
  watchstory.mjs): a shot with no size, and a camera move the camera read itself does not trust (its
  source unsure, or trust under 0.6, R-48). A clip with neither says nothing.
- R-9 follow-ups, found while building it: (a) whip pans: a smeared pair has no blocks to
  match and reads "not read"; a burst of unmatched pairs between two fast pans is the sign,
  for R-10. (b) Parallax would tell a dolly from a zoom and a truck from a pan (the near
  blocks move more than the far ones in a dolly or truck, not in a zoom or pan); the structure
  read's glide with parallax has the start of it. (c) Run it on real footage with a known
  shot list (R-14, R-15): the bars (PAN_MIN 2%/s, ZOOM_MIN 2%/s, ROLL_MIN 2°/s, SHAKE_MIN
  0.25%) were set on made clips only. (d) A subject that fills the frame and moves is read as
  the camera moving; a check against the shot's own parts (does the background agree?) needs
  real footage to calibrate.

### Misses on varied footage (0.3.5, 2026-12-06)

Twenty-three clips run with every read on (`--cuts transnet --expressions`, Tesseract for words)
and checked frame by frame against what is on screen: fifteen YouTube-UGC clips (CC-BY, no sound:
lyric cards, a lyric sheet, a terminal and a phone screen recording, a lecture, news, a church
stage with captions, a studio interview, hockey, a POV bike ride, a music video, two cartoons,
Minecraft, a phone selfie), Blender open-movie excerpts with sound (the Sintel trailer, Spring,
Big Buck Bunny), the ChromaGlass stand-by card, and four edits made with known answers (Tears of
Steel with six burnt-in captions at known times, the same cropped to 9:16, five 1 s dissolves
between Spring shots, twenty 1 s Big Buck Bunny shots cut on a 120 bpm kick). How they were made
and every result: `docs/varied-footage.md`. Ranked by how far each would mislead a user acting on
the report. Right on the same clips: hard cuts (Big Buck Bunny 13 of 13 within 0.1 s, Spring 15
of 15, the cartoon sketch 3 of 3), beat sync (120 bpm, 19 of 19 made cuts on the kick, p < 0.001),
platform fit for vertical and letterboxed frames, lyric-sheet words, black-and-white, "no sound".

- ~~**R-170**~~ shipped (a freeze also needs under 0.01% of the pixels changing by 8 levels a sample; the Sintel trailer's cave at 1:27 no longer reads frozen: before a 3.5 s freeze, after none). a still, dark shot with a small figure moving in it reads as a frozen picture. Sintel
  trailer 1:27.2–1:30.6: a locked cave-mouth shot, Sintel climbing into view at the centre (the
  largest frame-to-frame difference 25 to 80 levels throughout, never a held frame). The summary
  calls it "a frozen picture, the fault an audience sees first", dead stretches repeat it and
  Overall says "the picture stops dead". A freeze needs the whole frame held, not a mean motion
  under a floor.
- ~~**R-171**~~ a face in a quarter or more of eight frames, looked for only when the cues would say liquid, reads the clip general (`mode.maxFaceShare`): the phone selfie VerticalVideo_720P-456c read with TransNet's cuts, before liquid, after general, "a face on screen in 3 of 8 frames". The stand-by card reads general on its full length (3 hard cuts a minute); words over most of the frame as a vote against liquid is still open, as R-185. a face on screen does not stop the liquid read. A vertical phone selfie
  (VerticalVideo_720P-456c: faces 67% of the running time, a medium close-up, one handheld take)
  reads "liquid footage: coloured light on a dark ground (colourfulness 59)" and gets liquid words
  ("lobes"). The ChromaGlass stand-by card (a drawn "PLEASE STAND BY" card with VHS glitch bars
  and a scrolling ticker, no liquid in it) reads liquid too, from the bars and the ticker. Faces,
  and words over most of the frame, should vote against liquid.
- ~~**R-172**~~ faces looked for one frame a second (at least three a shot, at most 300 a film), the opening every half second plus the shot frames in its first 3 s, and a shot with a face in under half its frames is said so, not "no face found": TelevisionClip_720P-3f4c faces 0% to 25%, hook face 0 to 72; NewsClip_720P-4e87's anchor 32% both. The selfie's faces fell from 62% (3 lucky frames) to 36% (7 of 20): the detector misses the turned-away head at 8 to 12 s, a profile face (R-186). faces are looked for in 3 frames a shot (25, 50 and 75% of it,
  `scripts/watchscale.mjs`), so a one-shot clip is a 3-frame sample. TelevisionClip_720P-3f4c:
  all three land on dark strobe moments, faces read 0% while a lit speaker faces the camera at
  1.1 s and 3.1–3.4 s. NewsClip_720P-4e87: the anchor is up from 13.5 s (32%), read 18%. And the
  scale and hook lines drop faces the detector did find: Big Buck Bunny's shot 2 (0:00.7–3.8, a
  close-up of the rabbit) has a face in `scale.faces.perShot`, yet the summary says "14 of the
  wide have no face found" and the hook "face 0". Sample by time (one a second), not by shot.
- **R-173** (part shipped, more in this PR: coloured text whose brightness matches its ground, soft white on a dark wall, hollow and 3D outlines, a fade-in dated from its first sight, and a reader that does not answer said as such. An animated trailer's titles went from 26 pieces to its 6 whole titles, and a live-action trailer the build never saw gained its main title. The real clips below are not tried again, R-353. Before that: big bold letters are looked for again at half the size (`text.coarse`) and a run of pieces in one place counts toward `minSeen` together, so a title growing on the screen reads up the whole time whatever scaler drew it: watchtexttest (j), five ffmpeg scalers, before 37% to 67% (58% on Linux's default, 50% on the Mac's, which failed main's Mac CI), after 67% on all five; the 12 UGC clips' text shares equal or a little higher (NewsClip 0.53 to 0.59, MusicVideo's RETTI title 0.18 to 0.20); the same words grown or faded a little are tracked by cell columns (`text.sameCell`), stacked lines are read together, a big line's crop keeps its letters' tops and bottoms, and Tesseract reads every language installed: LyricVideo_720P-1c89 up 15% to 68% (true about 85%), the cartoon's "Cycle Commission" box read 7 to 13 s (was dropped), the music video's "RETTI" found at 0.5 s (first text was at 6.25 s), Chinese read when the pack is there; made check (j), a growing title, share 0 to 0.58. Open: low-contrast large text (the cartoon's green "$100" on pale grey, contrast under 100), the news clip's 3D "Accurate Fast", the made caption clip's plain white line on a dark wall, a logo up from 0.4 s read from 2.8 s) on-screen text that moves, fades or is large is missed, and the hook scores text 0
  over it. Lyric cards fading in and out (LyricVideo_720P-1c89): read "up 15%", all within 0–3 s;
  cards are up about 85%. A cartoon's big "$100" and centred "Cycle Commission" box
  (Animation_720P-13b7, 0–3.7 s and 7–13 s) missed. 3D title words "Accurate Fast" at 0.4–2.0 s
  (NewsClip_720P-4e87) and the music video's "RETTI / BRAND NU START" at 0.0–2.3 s
  (MusicVideo_720P-44c1) missed: both hooks say "text 0 (no words on screen)". The made caption
  clip: 5 of 6 captions found, "Some things cannot be undone" (22–27 s, plain white on a dark
  wall) missed, "I came back..." found for 1.5 of 5 s; up 40% against the true 57%. A logo up from
  0.4 s read from 2.8 s (TelevisionClip_720P-1b61). Chinese (the news clip's lower third and
  headline) is never read: Tesseract runs English only.
- ~~**R-175**~~ shipped (a picture held from the first sample to the last is `held`, said as a still, not a freeze: the terminal and lyric-sheet clips before "a frozen picture" 0:00 to 0:20, after "a still picture, not a freeze"). a held picture is a fault on one line and "clean" on the next. A terminal screenshot
  and a lyric sheet (HowTo_720P-06eb, LyricVideo_720P-068d, both meant to be still) read "the
  picture stands still 0:00.0 to 0:20.0: a frozen picture, the fault an audience sees first",
  while "## Footage" says "clean". A whole clip held from the first frame is a still, not a
  freeze, and the two sections must agree.
- ~~**R-176**~~ shipped (black is not a freeze, and a fade is looked for before a held black: the Sintel trailer's ending before "end card", held frame, freeze 2:00.6 to 2:03.5; after "fade" to black, no freeze). Left over, shipped 2026-12-22: black before a film's first title read as a frozen picture when it is not quite 0 (made at video levels 24 and 28, brightness 0.031 and 0.047: before, a freeze 0:00.0 to 0:02.4; after, none); black is now also every pixel under a tenth of full brightness (`freeze.read.blackShare`). a fade to black that holds black under the sound reads as a freeze and an end card.
  Sintel trailer 1:59.5–2:00.6 fades (luma 33 to 16), then black to 2:03.5 with the score going
  on: read "freezes 2:00.6 to 2:03.5", `ending.kind` "end card", `card` "held frame", `fadeTo` null.
- **R-177** (part shipped: two lines up together are one piece, one kind, counted and read once (made check (j): two caption lines, before 2 pieces and 2 readings, after 1). Open: game menus as cuts, tooltips and tweets as captions, the ticker. Tried and failed for the menus, 2026-12-06: how many of a 8×6 grid's textured cells keep their pattern across the cut (Pearson's r 0.7 or more, gain-free, so a dimmed world behind a menu would keep it): the Minecraft menu's three "cuts" 0.13, 0.29, 0.00, while real cuts on a news clip with its graphics up read 0.02 to 0.55; no bar between them) game and app pictures read as edits and captions. Minecraft's inventory screen
  opening and closing over one continuous take (9.6, 14.6, 19.8 s) read as 3 cuts by both TransNet
  and the rules (9 a minute); a mod's block tooltips read as "burned-in captions, 5 of them"; tweets
  in a screen recording as "captions, 3"; a terminal line as a "title"; the stand-by card's
  ticker as "captions, 14" with 54 of its 85 text pieces unread (`words: null`); two-line
  captions on the 9:16 clip split into a "caption" and a "text" (10 captions for 6).
- ~~**R-178**~~ shipped (this PR, after a part in 0.3.10): a voice under music (`scripts/watchaudio.mjs`).
  A voice's harmonics are followed between the music's notes, and must move as speech does: the
  vowels' shape changing apart from the pitch, no locking onto notes, no bar that repeats.
  Three synthetic voices over 12 pieces of music, clips heard of 36 at +6, 0, -3, -6 and -10 dB:
  36, 28, 21, 12, 5 before; 36, 31, 30, 23, 13 after. The music alone reads 0.01 at worst (0.12
  before). The voices with no music: 0.20, 0.57 and 0.79 of the time before, 0.82, 0.73 and 0.81
  after. The build saw half the pieces and two of the voices. Left open:
  - **R-351** over one drum loop, a voice that starts at 4 s is found but dated 1.8 s: the loop's
    first bar no longer has enough copies once speech covers the others.
  - **R-352** no real film dialogue with known times yet (R-122); at -10 dB two mixes in three are
    still missed, and dense noise hides a voice near its own level.
- ~~**R-179**~~ shipped (2026-12-22, the flicker earlier: `quality.flickerFault`, TelevisionClip_720P-3f4c 29.6,
  the most of 16 others 9.3): "clean" footage with visible faults. The dashed tape lines are now
  read (`dropoutRead`, `quality.tapeLines`): short horizontal lines in one frame and in neither
  neighbour. TelevisionClip_720P-3f4c 648 a megapixel (40 down the columns), before "clean", after "thin
  lines ... over 67% of the picture". On 116 other clips two more are named, both right when looked
  at (Sports_720P-2191 has a comb of thin lines over the ice; a game draws tape static over its
  menu); of the other 114 (39 fetched after the bars were set) one fast game has 525 across but 1,428
  down, which the lean tells apart, and the rest 165 at most. Tried and
  failed: the same lines counted in single stills (the tape 2,715, clean clips up to 11,314).
  Costs about one more decode of a short clip.
- ~~**R-360**~~ shipped (this PR): `detectTitleSpans()` skips blank black frames (true or raised,
  at least 99.99% of pixels under `Y = 0.1`, matching `watch.mjs`'s `blackShare`) when measuring
  footage pace and checking `apart`/`nearest`, treats a black neighbour as leaving or entering the
  card, and accepts a card sitting strictly between black and black. Made checks in
  `watchfaulttest.mjs` (i), white letters (`hello.png`) up 2.8 to 5.4 s: on raised black (level 24)
  before no title span and freeze 2.9 to 5.4 s, after 2.8–5.4 and no freeze; on true black before
  no title span (no freeze), after 2.8–5.4 and no freeze; between raised black and raised black
  before no title span and freeze 2.9 to 5.4 s, after 2.8–5.4 and no freeze; a dark box with no
  letters held after raised black stays a freeze (2.8–5.4 s, no title span). (Found on R-176's made
  clip: white letters on video level 24, up from 2.8 to 5.4 s, no title span, "freezes 2.9 to
  5.5".)
- **R-361** a locked camera's still background reads as still overlays: Lecture_720P-07e0's board
  (0.14, 0, 0.86, 0.61) and the coloured panels behind TelevisionClip_480P-3c64's presenter. Groups
  of the clip in which the edge holds do not tell them from a game's HUD (at least 5 of 8 groups:
  70% of the board's edge points, 59% of a minimap's).
- ~~**R-180**~~ shipped (2026-12-22, the rest across a cut before it): the best moment is no longer the
  weakest stretch. Each cut inside the 12 s cost 0.15 of a 0 to 1 score, so in a film that cuts every few
  seconds a long quiet shot could win for having no cut. A cut now costs only past the number the clip's
  usual window holds (or within a second of either end), and a window ranking under the clip's average is
  taken only when there is no other. 200 made films cut every 3 s around one 14 s shot of dark fog: the
  best moment reached into the fog in 21 before, 0 after. Its still is never a near-blank frame while the
  window has another, and the reason says when sound or light is what lifts it.
- **R-181** (part shipped: dark, low-contrast footage is stretched to full range before TransNet V2 (`stretchLevels`, only when the 1st to 99th percentile spans under 192 levels, gain at most 3): the five made 1 s dissolves between Spring shots, before 2 of 5 found and a false cut at 24.2 s, after 5 of 5 within 0.1 s of their centres, the 2 real cuts kept, no false one; the known-answer reel unchanged. Open: the Sintel montage read with the rules, the fade to black and back read as two dissolves) dissolves on dark animation: TransNet finds 2 of 5 made 1 s dissolves between Spring
  shots (4.5 and 20.5 s found; 8.5, 12.5 and 16.5 missed, the 8.5 one plainly visible as the girl
  fading into the trees). The made reels (R-84) had TransNet at 0.98; dark, low-contrast footage
  is where it fails. The Sintel trailer's 0:20–0:38 dissolve montage reads as one 18 s handheld
  shot, so the camera read measures crossfades. A fade to black and back (MusicVideo_720P-44c1,
  2.6–3.1 s) reads as two dissolves.
- ~~**R-182**~~ a squeeze (the picture shrinking into a box or growing out of one) is named, and left out of the camera's moves (`camera.squeeze*`, design.json `camera.squeezes`, a "squeezes" summary line): the lecture at 17.3 to 18.2 s, before "pan left and tilt up and pull out and roll", after "squeeze into a box at the bottom right" at 4, 8 and 10 samples a second (missed at 6); six other UGC clips none (a first, looser bar gave the bike ride and a game 7 each); made check watchcameratest (h). Open: its end is read early as the box gets small (2.75 of 3.5 s on the made one), and a squeeze is not yet a shot boundary in the shot list. Was: a lecture's picture-in-picture squeeze (Lecture_720P-07e0, 17.5–18.5 s, the camera
  shrinking into a box over slides) reads as no cut and a camera "pan left and tilt up and pull
  out and roll". R-10's transitions do not list a squeeze.
- **R-183** (part shipped: a still clip prints no opening motion ratio and "the picture is still" for its shape (was 170.6× and NaN), a title-card opening says so in the hook, and where the strongest moment falls is by time, not by sample (made checks in watchpacetest (d), (g) and watchhooktest (a)). Open: the jump cut inside one framing, the calm man read as disgust (R-140d)) small wording faults (the TransNet line and the 4:3 name shipped with R-184; the rest open). TransNet's "in 237 frames (14 s)" reads as the clip's length;
  it is the time the model took (the clip is 7.9 s). A 4:3 frame (1280x960) is called "wide" in
  platform fit. A clip with no motion prints "motion in the opening 170.6× the rest's",
  "NaN swells a minute, calm NaN%". A title-card opening gives the hook "motion not read (fewer
  than two samples in the opening)" from 30 samples (they are all marked title). "The strongest
  moment comes about halfway, at 0:18" of 50 s. A jump cut inside one framing (the made beat reel
  at 19.0 s) is not counted. Expression "mostly disgust, 0.61" on a man talking calmly
  (TelevisionClip_720P-1b61), a case for R-140d.
- ~~**R-185**~~ words up half the time or more (marks not counted) read the clip general, as faces do (`mode.maxTextShare`; the text read now runs before the mode): made check watchtexttest (k), words up 90% over three passed cues read general and say so, a title up 20% stays liquid. Was: words over most of the frame should vote against the liquid read, as faces now do (R-171); the stand-by card reads general only from its cuts.
- ~~**R-186**~~ shipped (0.3.11): faces turned away found by a second model, Ultra-Light-Fast-Generic-Face-Detector RFB-640 (MIT, 1.6 MB, fetched on first use, `scripts/watchprofile.mjs`), run where YuNet finds none in a shot that can hold a person, a find kept only beside another face in a shot with a person. The selfie's faces 36% (7 of 20) to 57% (11 of 20, the 11 by eye), 4 marked turned away; of 19 varied and test-set clips only two others changed, each by one real face (a woman in profile in MusicVideo_720P-44c1, a drawn face in Animation_720P-13b7); the three liquid takes stay at 0 (a fold of dye scored 0.95 and was dropped). The runner gained dilated Conv, BatchNormalization and the shape arithmetic (onnxruntime within 1e-6). `node scripts/watchprofiletest.mjs`, 39 checks. Was: YuNet misses a head turned away or down (the selfie at 8 to 12 s), so screen time counts frontal faces only.
- **R-197** faces still missed after R-186: a head seen from behind (the music video's walker at 0.5 s scores 0.72 as a "face" and is dropped only for want of a neighbour), a profile under about 30 px at 320 high (the model runs on the read's own frame, and scaled 1.5 times it lost the selfie's profiles), and a shot in profile throughout whose three probes find fewer than two. A person or head detector would count the walker. Tears of Steel (on the owner's Mac) not yet measured with it: the Mac was asleep (2026-12-06).
- ~~**R-184**~~ shipped (Tesseract spawned with `OMP_THREAD_LIMIT=1`; under load 53.4 s -> 0.84 s for eight crops, idle 1.03 s -> 0.85 s). Tesseract ran about 60 times slower than it should on a busy machine: OpenMP threads
  spin against each other when other work shares the cores. Eight crops took 53 s with two other
  reads running and 0.8 s with `OMP_THREAD_LIMIT=1`; a 20 s clip took about 4 minutes. Fix: set it
  when spawning Tesseract.

### Misses on a narrative film (Tears of Steel, 0.3.6, 2026-12-06)

Blender's "Tears of Steel" (CC-BY 3.0, 1920x800, 24 fps), the story without the credits (0:00 to
9:48), run for omnibrains.org's second sample report with `--general --cuts transnet
--expressions` and a sidecar transcript from whisper.cpp (large-v3-turbo with `-mc 0 -ml 70
-sow`; without `-mc 0` it looped "I heard you" fifteen times over 2:27 to 3:18, where nobody
speaks), then checked against all 27 story sheets (133 shots, every first, middle and last
frame). Right on it: the two pace sections split on the press of PLAYBACK (4:55.2), the
intensity peak (7:50.4) inside the battle, 133 TransNet shots against the film's cutting, faces
on screen 59%. Also seen again here: the voice read (R-178: "a voice in about 5%", while the
transcript's lines cover about 36%, 213 of 588 s), on-screen text (R-173: two found; "40 YEARS
LATER" at 0:42.5, the title at 1:07, "SIMULATION READY", "MEMORY OVERWRITE", "PLAYBACK",
"ERROR!!!" and the pink lines written across the houses at 5:14 and 5:53 missed), "rests longest
at 2:09, for 24 s" across cuts at 1:59.9 and 2:15.0 (R-180), and the black title cards 0:00 to
0:08 called frozen pictures (R-176, shipped on main after 0.3.6: recheck on the next release).
Rechecked on 0.3.8 (same clip and transcript, 2026-12-06): the title "TEARS OF STEEL" at 1:07.5
is now read (three pieces of text, not two), and the TransNet line now says "588.0 s of video,
read in 931 s" (R-183 fixed). Still wrong: the 2 s of pure black before the first title card,
0:00.0 to 0:02.0, is "a frozen picture, the fault an audience sees first" (R-176 says black is
not a freeze, so the opening black escapes it), and every other miss below is unchanged.

- ~~**R-187**~~ shipped (2026-12-22): story sheets take their frames from the film's own, not from the
  run's samples (two a second on a long film). Every shot of three frames or more has its three pictures,
  the first and last 0.1 s inside it (`story.inset`), a dissolve at either end stepped past. Made shots at
  two samples a second, 3.25, 0.5, 1.2, 3 and 3.5 s: before 3, 1, 2, 3, 3 cells filled, after 3 each; the
  shot before a dissolve ended on a frame of the mix, now before it. Six drawn shots of 0.9 to 2 s:
  all eighteen cells hold their own shot.
- ~~**R-188**~~ shipped (2026-12-22): a frame wider than 16:9 is sized as it plays, letterboxed on a 16:9
  screen (the face against 9/16 of the width), so a 2.39:1 file and the same film with its bars baked in
  read alike: a made face at 68% of a 2.39:1 frame, before "extreme close-up", after "close-up", as the
  letterboxed copy always read. The face's own share of the frame's height is still what is printed.
  4:3, square and 9:16 are unchanged, measured by their height: the size says how much of a person the
  frame shows, and a tall frame shows as many heads as its height holds. Anamorphic files use their shown
  shape. A shot's face cut by the scope frame itself (over 81% of its height) is still an extreme
  close-up. Not checked: the film this was seen on (bridge shots 56 to 70, and shot 130, whose face read 99%
  of the height with the hair and chin in frame, which looks like a wrong box rather than a wrong scale).
- ~~**R-189**~~ shipped (2026-12-22): a 1920x800 film read 2 to fix for YouTube (wrong shape, "upscaled
  by the app"); now it fits, "letterboxed, plays at full width". A frame as long as the recommended
  long side passes on resolution; a 1280x534 one still fails, and so does 4:3's shape.
- **R-190** visual-effect transitions read as one shot. Shot 40 (3:34.0 to 3:42.5: a man in a
  room, a dome of light, a sunny street) and shot 125 (8:47.5 to 8:51.3: three different
  pictures) each hold three pictures, and the camera read turns them into "pull out and roll
  clockwise, then push in". Like R-181's dark dissolves, but in bright footage with flares and
  particles over the change.
- ~~**R-191**~~ shipped (2026-12-22): `transcriptDoubts` (watchscript.mjs) flags the same line three or
  more times in a row, and a line held over 15 s at under a word a second, in the story brief, the
  summary and design.json `subtitles.doubts`. On Tears of Steel's looped transcript: "I heard you."
  11 times, 2:27 to 3:18, and six more; on the corrected one, two short lines held 30 and 28 s.
  A paragraph of 60 words over 28 s, a sound note and a line said twice are not flagged.
- ~~**R-192**~~ shipped (2026-12-22): the camera line says when it could not read every shot: "68 of 124
  shots it could read (of the run's 133) move". The TransNet line's 434 s was its reading time and says
  so since R-183 ("14113 frames (588.0 s of video, read in 434 s)").
- ~~**R-366**~~ shipped (this PR): `decodeSmall` (watchtransnet.mjs) now reads `r_frame_rate` as a
  fraction from `ffprobe` beside `ff` (falling back to `avg_frame_rate` if `r_frame_rate` is missing or
  `0/0`, and to ffmpeg's printed line when `ffprobe` is absent). `r_frame_rate` matches the constant-rate
  frames `-f rawvideo` emits (`-fps_mode cfr`). On made clips: `24000/1001` went from `23.980000` fps
  (frame 14,000 at `583.820 s`) to `23.976024` (`583.917 s`); `30000/1001` from `29.970000` (`467.134 s`)
  to `29.970030` (`467.133 s`); `24`, `25` and `30` stay exact (`583.333333`, `560.000000` and
  `466.666667 s`); a mixed `24000/1001` + `30000/1001` concat went from `21.580000` fps (120 frames over
  `5.005 s` read as `5.561 s`) to `23.976024` (`5.005 s`). Checked without the model installed in
  `scripts/watchtransnettest.mjs` `(i)`, including fallback to `23.98` without `ffprobe`.
  Tried on review on clips whose frames are not evenly spaced, where the average was worse than rounded:
  a 30 fps clip with bursts of 60 read 31.5 for the 60.0 frames a second it was decoded at, and a 30 fps
  clip with 15% of its frames dropped read 25.34 for 30.0. Both are exact now, and interlaced, telecined,
  WebM, GIF and one frame a second clips are right too.
- **R-366a** open, from R-366: `probeBitrate` (watchfootage.mjs) derives `ffprobe` with
  `ff.replace(/ffmpeg$/, 'ffprobe')`, which does not match `ffmpeg.exe` on Windows (unlike
  `watchtransnet.mjs`, `watchbatchtest.mjs` and `watchreporttest.mjs`, which use `/ffmpeg(\.exe)?$/i`).
  Switch it to the same pattern (or a shared helper in `watchffmpeg.mjs`).
- **R-366b** open, from R-366: `probe()` (watch.mjs) still reads `fps` from ffmpeg's printed line
  (`23.98` on `24000/1001`, `29.97` on `30000/1001`). Reading the fraction from `ffprobe` would keep
  summary headers, sample caps and bitrate math exact too.

### Liquid footage and the structure read (ChromaGlass's takes)

- **R-166** ~~shipped~~ frame cadence (the owner's ChromaGlass report on 0.3.5, 2026-12-05: no
  jitter is ChromaGlass's first need before launch). `scripts/watchcadence.mjs` decodes every frame
  at 64×36 and finds repeated frames, skipped frames (a change two frames' worth along the same
  path, told from a splat or flash by its direction and by calm steps either side), stutters,
  timestamp gaps, interval jitter, and the step curve's second difference. Known answers in
  `watchcadencetest.mjs` (23, x264 and VP9). Before: 0.3.5's reads found nothing on any of these
  (no freeze, lurch null). After, on ChromaGlass's own footage: the testset's good take (a Record
  button take) holds the picture about 100 ms roughly every half second (32 hitches in 16 s); the
  60 fps press clips skip a frame 84 and 213 times a minute; the landing films 0 to 1.
- **R-167** cadence gaps found on the way. (a) Open: a take converted to constant rate (the testset's
  takes are re-encoded at 30 fps) makes its own repeats and skips, so the read cannot say whether
  the app or the conversion dropped a frame. Needs the Record button's own WebM of a known run.
  ~~(b)~~ shipped (2026-12-22): motion slower than about 0.1% a frame is still not judged frame by
  frame, but a stop of 0.2 s or longer in it is now a `hold`. Made slow clips (0.15 speed, x264
  crf 16 to 26) held 12 and 24 frames: nothing before, one hold of 200 and 400 ms at 3.0 s after;
  held 6 frames, not held, or easing to rest and off: none. No hold on 26 real 20 s clips, nor on
  the same at crf 32. At 0.05 speed a hold is under the codec's own noise and stays unread.
  (c) The
  hero films' one skip at 2.63 s (a step of 1.1 between 0.4 and 0.55) is unverified by eye.
  Needs that film and a person looking at its frames 2.5 to 2.8 s.
  ~~(d)~~ shipped (2026-12-22): a "Frame cadence" section on report.html, each hitch drawn and listed.
- ~~**R-393**~~ shipped (this PR): `watchcadence.mjs` now reports `stepRatio` (the median ratio of
  each distinct-picture step to the one beside it, larger over smaller, over judged non-cut pairs)
  and detects uneven frame-rate conversions (`conversion`: `period`, canonical `steps`, `ratio`,
  `idealRatio`, `sourceFps`, `agreement`) when `stepRatio >= 1.35` (midway between the highest
  native 24 to 30 fps show at 1.28 and the lowest 60 fps take cut to 24 or 25 fps at 1.41) and a
  repeating low/high cycle of period 2 to 5 holds across contiguous motion with a long/short ratio
  fitting consecutive integers (`1` and `2`, or `2` and `3`), marking `smooth` false, naming the
  conversion and implied rates in `cadenceLines` (and `report.html`'s cadence section), and
  keeping the conversion's own long steps apart from renderer hitches while leaving larger skips
  counted. Before, on made constant-speed clips (`watchcadencetest.mjs` (f)): 60 to 24 and 60 to
  25 reported `no hitch, intervals even (jitter 0 ms)` and `smooth true`, and 30 to 24 reported
  `hitches 36`. After: 60 to 24 `stepRatio 1.488`, `60->24 [2 3] p=2 r=1.519 ag=1`, `hitches 0`,
  `smooth false`; 60 to 25 `stepRatio 1.466`, `60->25 [2 2 3 2 3] p=5 r=1.481 ag=1`, `hitches 0`,
  `smooth false`; 30 to 24 `stepRatio 1.848`, `30->24 [1 1 1 2] p=4 r=2.098 ag=1`, `hitches 0`,
  `smooth false`; 60 to 24 with one real extra skip still counts `hitches 1`; halved 60 to 30
  `stepRatio 1.023`, native 24 `stepRatio 1.034`, still `stepRatio null`, and random/1:3 jumps
  are not named. (Previously, seven takes were cut that way for pairs against real shows on
  2026-12-24; the four read back read 1.41 to 1.46, halved to 30 read 1.05, six real shows read
  1.02 to 1.28, and two takes reported 8 and 4 skipped hitches at 24 and 25 fps.)
- **R-393a** uneven conversions whose long steps are too rare to move the median adjacent ratio
  (such as 50 to 24, where 10 of 12 pairs are 1.0), whose period exceeds 5, or whose slow motion
  lets codec quantization pull a 1.5 ratio under 1.35 remain unnamed; the conversion thresholds
  also sit as constants outside `cadenceWeights` (so `docs/weights.md` stays unchanged here) and
  can move into `cadenceWeights` if callers need to tune them.

- ~~**R-195**~~ shipped (2026-12-22): a missed frame on a variable-rate take was counted twice, as a gap
  and as a skip on the frame that closes it (found by ChromaGlass adopting 0.3.7). A step is now
  judged against its own interval: a Chromium MediaRecorder take with 3 planted undrawn refreshes read
  3 gaps and 3 skips here, 3 gaps after. Content that jumps further than the hole is still a skip.
- ~~**R-196**~~ shipped (2026-12-22): MediaRecorder's first interval is the encoder starting, not a gap at
  0.000 s. It is kept as `startGapMs` and said on the line, not counted; in a span that starts part
  way in it is still a gap.
- ~~**47p-5e**~~ shipped (2026-12-22): false "still overlays" on a slow dark take. They were the dish's own
  rim against the black table (the whole left quarter among them), a sharp still edge. A plain still
  ground reaching all four sides of the frame is now a surround, and an edge between it and the
  moving picture is the picture's rim (`footage.overlay.surround*`); and a piece that stands still only
  because the picture was held (`pairMoves`) is dropped. Good take and frozen take 4 each before, 0
  after. Of 117 real clips none gained a piece and 110 read as before, every HUD, logo and banner
  among them; 7 lost some: letterbox and drawing edges, a phone app's icons up for half the clip,
  a sports title's ball seen only because its black opening was counted. Tried and dropped: finding
  the pieces by the moving samples alone, which gave a drawing that stops growing 49 of them. With a newer
  ffmpeg (9.1, on Windows) the frozen take still kept one, from two measures that sat at their bars:
  "beside moving picture" hung on the sampling rate (1.00 of the rim at 4 samples a second, 0.53 at
  15, bar 0.5) and is now "beside the picture that hangs together with what moves"; "beside the
  ground" was a fixed 4 px and is now a fortieth of the short side (0.91 before, bar 0.95). Every rim
  piece of the four takes reads 1.00 on both, with ffmpeg 6.1 and 9.1 alike. Of 143 real clips 141 read
  as before; one lost two pieces of its letterbox edge, and a sports hall filmed from a tripod, whose
  own seats read as overlays before and after, changed three of its twenty.
- ~~**47p-3b**~~ shipped (2026-12-22): the flag (`--liquid`) and the config's `mode` were there and
  reach a batch and a compare; added `"mode": "liquid"` in a clip's own `<clip>.info.json`, for one
  clip of a folder. Up to 4 hard cuts a minute, over 40 s or more, are a show's splices where its own
  motion and a dark ground both hold (the Fillmore film, 3.7, and the 1969 minute, 3, read liquid by their stored
  numbers; the films themselves could not be fetched to watch again). A rigid turn no longer counts
  against a take's own motion: the turned take read general at 99% whole-field, now liquid at 19%.
  A show edited like a film still reads general by itself, on purpose: the flag or sidecar says.
- **47p-3c** continuous, coloured footage on a dark ground that moves by itself reads liquid though
  it is not (neon street on a tripod, a VJ loop, a fish tank). A fourth cue, rigid motion (blocks
  moving as solid pieces), was tried (2026-12-22) and not shipped: made street 0.88 and tank 0.79
  of neighbours moving as one, seven app takes 0.02 to 0.25, but oil beads drifting on black, true
  liquid, 0.59, and a turning, zooming loop 0.00. The share of places that never move (street 0.68,
  tank 0.51, liquid 0 to 0.16) is now a warning in the Read as line, not a cue: the real shows'
  films could not be fetched to hold it against. Of 158 everyday 20 s clips (YouTube-UGC) one still
  reads liquid, a fractal zoom, a loop in all but name; a stage on a tripod is stopped by the faces
  (its places that never move: 0.23, so the warning would have missed it). Next: run it on those thirteen films; a loop
  needs another measure (does it repeat, R-9's camera on each piece).
- ~~**47x-17**~~ shipped (2026-12-22): own flow and turnover compare from the read's floor
  (`physics.ownFloor`, 0.25% of the width a second; stills slid at 1 to 5% read 0.06 to 0.25). Two
  slides reading 0.06 and 0.24 were 3.4 steps apart, now held; 1 against 2.5 is as it was. Open:
  heavy grain on a smooth dark plate slid reads 0.8, over the floor (R-384).
- ~~**47x-9**~~ shipped (2026-12-22): `watchwordstest.mjs` runs the Overall on two takes of one look
  (the made stripes, and the good take's two halves). Pace, peak, palette and light: the same
  sentences twice on both. The look's words mostly: 5 of 6 on the stripes, 4 of 7 on the good take,
  where "a dark ground" and cells against lobes came and went at their bands' edges. The closing
  line claimed "the look ... holds"; it now says most of the look's words do.
- ~~**R-4 fault and jitter reads**~~ halo, seam and shake shipped (R-320, this PR), beside the freeze
  and the whole-plate turn shipped before (`scripts/watchplate.mjs`, `watchplatetest.mjs`, 36 checks).
  On made films the code had not been tuned on: a ring round every form read on 95% of the strong
  edges, a join at 62.5% across read at 63%, a jitter read as a shake; nothing false on five other
  made films or seven real clips. Open:
  - **R-321** drained (the picture emptying to black or a flat field) is still not read.
  - **R-322** a mirror join is looked for upright and level only, not at a slant; one symmetric form
    in the middle of the frame could pass for one.
  - **R-323** a seam feathered over more than about 2 px, a halo under 1 px or over 4% of the width,
    and a shake during a quick pan are missed.
  - **R-324** no real render with one of these faults has been read yet, only made ones.
- **47p-4b** the best moment judged on real footage (a real show, an edited film, an app take):
  is `best.mp4` the moment a person would pick? A liquid take may want the swell's peak.
- **R-255** (all but the stair-step read shipped as R-410, 0.11.0) a bubble (or any small disc) read at native pixels. A full frame is decoded at
  320×180, so a 40 px bubble on a 1080p film is about 7 px and its meniscus is gone: on a
  consumer's before/after films (Metal, 1080p, 2026-12-10) a plain change to the bubbles' rims
  moved no read a step. On hand-cut native crops of one bubble it shows: rim roundness
  (elongation) 0.66 to 0.96, symmetry −0.13 to 0.59, brightness 0.33 to 0.57, rim spectrum slope
  −2.31 to −3.52. Find round discs, crop each at native size, and report rim width, the radial
  brightness profile across the rim, the inside's darkness or see-through against the ground
  around it, roundness, and stair-stepping (a faceted or polygonal rim). General: it must read
  real bubble footage too. Known answers: the consumer's before (faceted, half see-through rims)
  and after (round rims with a thin lit meniscus) pairs; a made clip of discs drawn as polygons
  against true circles would hold the stair-step read here. Goes with R-51 (work width) and R-75.
- ~~**R-75**~~ shipped (2026-12-22): a dark-field raft of bubbles with thick bright rims read
  −0.80 to −0.88, "bright field", at every ring width from 4 to 8 px. The borders found there
  are the black gaps between the bubbles, so each region is a whole bubble and its ring was
  averaged into the "middle". Each region's own rim is now found by depth from its border
  (`rimRead`) and taken where it stands farther from the core in brightness than the gap does:
  the same rafts read +0.93, with dim grey cores +0.59 (was −0.83), in ink on white −0.81 (was
  +0.25). The thin-walled honeycomb (+0.89, −0.66) and filled discs (−0.93) are unchanged.
- **R-18** (half shipped 2026-12-22) the "illustrated" index reads 0.26 to 0.33 (photographic side)
  on the CG cartoon `general-film.mp4`, which may be fair for a rendered film; a CG test clip would
  tell (split from R-16): still open. The light line's "the strong edges hold N× their share" on a
  non-tiling is now read on an edge map of its own, the finest scale's border strength: drawn bright
  lines holding 2.42 to 2.56× their share read 0.86 to 1.35 on the segmentation's borders and 1.64
  to 1.80 now, low because the map takes in each line's flanks.
- **R-378** the dark-field index on a picture that is no tiling still comes from the segmentation's
  borders, not R-18's edge map: the index asks for middles as well as edges, and a scene without
  closed regions has no agreed middle. Wants a known answer before it is changed.
- **R-379** colour by structure on a raft of rimmed bubbles names the gaps' colours as "border flanks"
  and "cores", and mixes the rims into the interiors; the rims R-75 finds (`rimRead`'s mask) are the
  walls there. Not printed for round forms (R-19), but it is in the JSON.
- **R-380** the dish 47q-2 finds is known to the structure read only: the palette, edges, motion and
  composition reads still count the black corners.
- ~~**R-19**~~ shipped (2026-12-22): a field of separate discs crossed the tiling line easily once
  packed: gaps 0.12 to 0.49 of a disc and knots near 120°, a foam by both tests. What tells them is
  the outline (`roundness`): made discs spread 0.009 to 0.025 about their middles, a honeycomb's
  cells 0.039 to 0.063, a random tiling's 0.2 and up. Under 0.032 (`structure.words.roundCv`) the
  section says "round forms side by side" with their size and gaps, and no sides or Plateau's law.
  All made pictures; a real wet foam whose bubbles are still round will read as round forms too.
- ~~**47q-2**~~ shipped (2026-12-22): a round dish in a dark frame is found (`findDisc`: dark corners,
  the lit outline on one circle, whole or cut by the frame) and the still read inside it, 3% in
  from its rim. A honeycomb seen through a disc reads its open frame's cells (9.14 and 9.09% across),
  index (−0.69 and −0.66) and border share (0.25 and 0.26). The test set's takes hold a dish 71% and
  60% of the width across: good-take's dark-field index was +0.90, the rim against the black, and is
  −0.23; its focus layers were 2, the rim one of them, and are 1. Three lit balls, one great ring, a
  raft of bubbles, an oval and nine real clips on or off black find no dish and are read whole.
- ~~**47q-3** focus layers under a sharp layer~~ shipped (this PR): blur is now read at each edge
  instead of once a block, so a sharp foam over a blurred one counts as two and a soft form in focus
  does not count as far. On 56 made pictures kept apart from the work, 55 read right where the old
  read got 39; the reel's `two-depths` reads 2 (was 3) and `one-plane` reads 1 (was 2), and both
  answers left the open list (38 of 41 right, was 36).
  - **R-332** a real macro film of glitter over blurred streaks still reads one layer where the eye
    sees at least two. The made version of that scene reads 2, so the made one is too tidy: the
    film's streaks differ widely in blur. Seven real clips all read 1, so no real film has yet been
    seen to read 2: the claim rests on made pictures.
  - **R-333** a thin near layer over a blurred one can be missed when it holds few edges (1 in 8 made
    pictures), and glitter over discs only about 4 px wide sometimes reads as one.
- ~~**47q-4**~~ shipped (2026-12-22) for a ground that stands still: a textured ground round the
  turn, on three sides or more, says the dish was turned (`turnRound`). A made disc on a still
  textured ground read no turn at all (the ground spoiled the match); now 8.0 s, "the dish is
  turned". The whole frame turning, a disc on black, and a logo or caption over a turning frame
  still say "a turned dish or a rolling camera". Not read: a ground that turns at another rate.
- **47q-5** the illustrated index's bands were set on four films and three takes (2026-11-28);
  refit them on ratings when there are some (47p-5f).
- **47q-7** per-cell motion: follow cells between stills for coarsening (von Neumann's law: a
  cell's area changes at a rate set by its sides minus six) and neighbour swaps (T1 events).
- **47q-6** the structure read in report.html and the report card, and `--vs` against a
  reference's structure in the watch itself (watch.mjs is near 100 KB: a pure split first).
- ~~**R-50**~~ shipped (2026-12-22): colour fringe read dye boundaries as a lens's. The takes in the
  test set, which have no lens, read 1.4 to 4.1 px apart on 62 to 105 edges. An edge is now read only
  where its two sides share a hue or are near neutral and red and blue run across it in one shape
  (`fringeEdge`, `channelShift`), the shift is the one at which the two match, and the line says how
  many strong edges qualified. Made dye pools: 0 of 85 edges, "not read". The takes: none read on
  three stills of six, 0.26 to 0.33 px on the rest. A planted 1.5% lens still reads 2.2 px, a 0.6%
  one 1.0, a clean honeycomb 0.00 on 260 of 264.
- ~~**R-51**~~ shipped (2026-12-22): `--work-width <px>` (and `structureRead`'s `workWidth`) reads
  the structure stills wider than 640, with the speck octaves going on down to one pixel there. A
  1280 still holding 120 white points 2 px across reads 0 highlights at 640 and 120 at 1280, and its
  hard edges 0.40% and 0.20% of the width. The default stays 640, since the cost grows with the
  pixels; the section says when a still was scaled down and names the flag. On the way: a highlight
  two pixels across is level over its middle pixels and was counted as two specks (120 points read
  212, now 106; the rest sit on junctions).
- ~~**R-52**~~ shipped (2026-12-22): specks and highlights are printed a megapixel read beside the
  raw count (`specks.perMp`, `light.specularsPerMp`), and specks a cell's area where there are cells.
  One field of dots whole and as a quarter of it: 156 and 35 specks a frame, 508 and 456 a megapixel;
  160 and 38 highlights, 521 and 495. A megapixel is of the still as read, so two pictures compare
  only when read at one pixel scale (`--work-width`, R-51).
- ~~**R-53**~~ shipped (2026-12-22): the fringe now says whose it is. All of a still's edges are
  fitted at once (`fringeFit`) to a shift that grows outward (a lens) and one that is the same all
  over (tape or broadcast colour bleed, a film's colour records out of register): planes set 3 px
  apart read 2.84 px across, 0.02 outward, "not a lens". Where the footage check finds the source
  compressed past trusting its detail, a fringe is printed with that reason and never put down to a
  lens. After R-50 the YouTube-UGC clips tried (360p to 720p, two of them also re-encoded at crf 47
  and as MPEG-4) read no fringe, 0.00 to 0.16 px, so most of what this entry saw was colour
  boundaries. Interlacing is not looked for, and no real old film was at hand.
- ~~**R-54**~~ shipped (2026-12-22): a **range** line (`toneRead`, `tone` in the JSON) from the
  stills' own pixels: the share of each channel at 0 and 255, the darkest 1%, the 99.9th percentile
  over the middle tone in stops of linear light, and how white is met. One ramp of light, cut off at
  white, through a film's shoulder and underexposed, reads hard (0.50 at 255), shoulder (0.00) and
  under. A white page piles up at white as a hard clip does, and the line says it may be either.
- **R-56** depth of field: the focus layers count blur levels, not whether blur grows smoothly
  with depth, nor the bokeh's shape (discs, a polygon iris, cat's-eye at the corners).
- **R-57** refraction: whether a background is seen bent through drops or cells, and a Fresnel
  rim (edges brighter at grazing angles).
- **R-58** specular consistency: whether the highlights point back to one light, and whether each
  is the right size for its surface's curvature.
- ~~**R-59**~~ shipped (this PR): `scripts/watchfilm.mjs` (`newtonColor`, `newtonSeries`, `filmOrder`,
  `filmFrame`) checks whether a colour gradient follows Newton's interference sequence worked out
  from physics (two-beam interference with a half-wave loss at index 1.33, Planck 6504 K daylight,
  Wyman–Sloan–Shirley analytic CIE 1931 2° fit, diagonal D65 balance), fitting one positive gain
  and thickness endpoints `(d0, d1)` in linear RGB along the Di Zenzo colour-gradient axis. Before
  this PR `scripts/watchfilm.mjs` did not exist (`ERR_MODULE_NOT_FOUND`). After: a made 0..1000 nm
  wedge scores 0.993 to 0.997 turned 0°–270°, 0.997 with 30% dimmer light (linear or sRGB), and
  0.998 in 1D (fwd, rev, linear/sRGB 30% dimmer); shuffled colours score 0.000–0.004 in 1D (0.175
  for shuffled 2D stripes, 0.000 pixel-shuffled), a plain rainbow scores 0.329–0.351 (max 0.356
  over 24 shifts; two-cycle max 0.750), and two-colour gradients score 0.000–0.041 (max 0.117 over
  100 random pairs). Module and test only; `package.json` packs and runs them.
- **R-59a** open, from R-59: wire `watchfilm.mjs` into `watchstructure.mjs` and the report (plus
  `watchweights.mjs` and `docs/weights.md`), and extend beyond one straight affine thickness profile
  so strongly curved gradients (e.g. `d ∝ u^1.3`) or local patches on bubbles can be scored.
- **R-60** the lens: vignetting (falloff toward the corners), and motion blur's direction against
  the flow's direction.
- ~~**R-61**~~ shipped (2026-12-22): a still read by `watchstructure.mjs` gets a **file** line
  (`watchcontainer.mjs`): bits a channel, colour space or ICC profile, PQ or HLG, a gain map, and
  "nothing is held above white" for an 8-bit file with none of them. Checked on PNG and JPEG files
  written by hand and on ffmpeg's own wording; HEIC and AVIF gain maps are looked for by name only
  and no real one was at hand.

### Our own tooling

- ~~**R-420**~~ shipped (this PR): Antigravity takes work here as it does in ChromaGlass (the owner,
  2026-12-26). `AGENTS.md` and `docs/handoff.md` say who takes what; a queue on the owner's Mac hands
  it briefs, watches CI, sends a red back and merges a green, and holds one that changes a line
  already in a test for a Claude session. Its first job, R-385, took six minutes from brief to pull
  request. The same day the owner asked for as much of it as possible, so: up to three jobs at once
  (one while ChromaGlass has two going), six open pull requests, never two on one source file;
  nineteen open items briefed with a number to hit; and scouts, jobs that write no code but look for
  the next work (open items, misreads on made clips, rules no test holds) when fewer than four briefs wait.
- **R-421** open, from R-420: nobody reads a scout's brief before it is built. After a week, count
  what the scouts' briefs came to (merged, sent back, reverted, a gain a user would notice) beside
  the ones a Claude session wrote, and tighten or loosen them by that.
- ~~**R-422**~~ shipped (this PR): three decodes did full-size work and threw it away. The cadence
  and blink reads asked `showinfo` for frame times before the scale, and it sums every pixel of
  every plane by default (now `TIMES` in `watchffmpeg.mjs`, sums off); the best clip and still
  scaled, or turned to RGB, every frame before the moment (now a `trim` first). On a 4 s 4K 10-bit
  HEVC clip on four cloud cores: cadence decode 5.2 s to 3.2 s, still 11.6 s to 5.8 s, whole run
  98 s to 90 s; `design.json` (its timers aside), `best.mp4` and `best.png` the same to the byte. No
  measurable change on a 12 s 640 by 360 clip (39 s both). Tried and dropped: seeking to the still before
  `-i`, which gave another frame in 28 of 42 tries over seven made files.
- ~~**R-423**~~ shipped (this PR), for a phone's 4K 10-bit HEVC of 50 Mb/s and up only: full decodes on a Mac's video
  chip (`-hwaccel videotoolbox`; `chipArgs` in `watchffmpeg.mjs`; `--no-hwaccel` turns it off). On a
  real 14 s phone film (4K60, HLG) a loaded 10-core Mac took 266 and 228 s without it and 178
  and 152 s with it, and a busy 18-core one 183 and 123 against 106 and 95; another phone's film, 335 s
  against 105. Every value of `design.json` and `best.png` the same. A lighter one (39 Mb/s, from the
  web) was slower on the 18-core Mac, 85 and 120 s against 79 and 111, hence the floor. On a made 10 s one, 94 s against
  234 to 262, ffmpeg's processor time 76 s against 773 to 821. **Nothing else, on purpose:** on an
  18-core Mac, busy with other work, it was slower at decoding 1080p60 H.264 (2.2 s against 0.5),
  3024 wide VP9 (4.6 against 1.4) and a small 10-bit HEVC (0.28 against 0.17); a real 4K AV1 changed
  86 of 1097 values (a start gap and hitches that are not there) and a made 4K H.264 122 of 1116,
  with no clear gain. R-422's fix alone made no difference to whole runs on the 10-core Mac (235 and
  262 s against 234 and 242). A film sent through a phone app can arrive as a 720p H.264 copy:
  check its codec before timing it.
- ~~**R-428**~~ shipped (this PR): `detectFacesTurned` (`scripts/watchscale.mjs`) runs `detectFaces`
  upright first and, only when it returns `[]`, retries on 90-degree clockwise and counter-clockwise
  copies of the RGB24 buffer, keeps the higher-scoring pass, maps the box and five landmarks back
  into upright coordinates, and carries the turned chin-to-brow height as `faceH` for `shotScaleFrom`,
  `openingFrom`, and largest-face selection without skewing safe-zone `boxes`. `scaleRead` and
  `faceShareOver` now use it; `detectFaces` stays upright-only. `scripts/testdata/portrait.jpg`
  rotated 90° CCW in a 16:9 `568x320` frame went from `[]` (`faceShareOver` `0`, `scaleRead`
  `toward 0`, `face 0.365` from the profile fallback) to 1 face (`score 0.9450`, `faceH 142.72`,
  `face 0.446` close-up, `open 0.446`, `box 0.251x0.351`, `share 1`), matching the upright
  `320x406` reference within `0.5 px`; upright `portrait.jpg` runs 1 pass only (`0.9319`, exact
  same box and score); test card, noise, flat grey, `good-take.mp4`, `turned-take.mp4` and
  `frozen-take.mp4` (3 frames each) all stay `0` faces. `watchscaletest.mjs` (g) read `2.6 s`
  (`0.175 s` a frame, quiet `1.05x`) before and `2.1 s` (`0.142 s` a frame, `1.24x`, `0.115 s`
  unloaded) after; whole test `2:36.87` before, `2:51.88` after (`68/68` vs `57/57`).
  - **R-428a** open: left from R-428 — true side profile (`profile.jpg` reads `0` at upright, 90° CW
    and 90° CCW) and partial occlusion are unchanged; a sideways face that barely clears `minScore`
    (`0.75`) upright (e.g. H.264-encoded 90° CCW `portrait.jpg` at `0.7544`, sizing `0.334` medium
    close-up instead of `0.446` close-up, or 90° CW `portrait.jpg` at `0.8148`) never triggers the
    turned passes.
- **R-429** open, from the same clips: music is claimed where none is shown. On sound measured 85%
  and 58% silent, with no voice, the summary still gave "a beat at about 146 bpm" and 85 bpm and "the
  motion goes with the music" (r 0.81 and 0.52; the second only after moving the sound 0.8 s, -0.08
  without). Wants a floor under both lines: enough sound, and enough clear hits, before a beat or a
  link is named; and "the sound" where nothing says it is music.
- **R-430** open, from the second clip: words on a television inside the room (a score bar, a
  banner), readable in our own contact sheets, were not found by the on-screen text read.
- **R-424** open, from R-422: most of an HD run is not decoding. On the 18-core Mac ffmpeg was 18 of
  49 s at 1080p; a profile of a 10 s clip puts the rest in reelreader's own loops, one thread:
  the flow search (`zsad`, `watchphysics.mjs`), two blurs and the face model's `conv`. `zsad` can
  stop once a block is already worse than the best, with the same answer.
- ~~**R-250**~~ shipped (2026-12-22): the release's `reuse_ci` wait lost to a 45-minute clock twice on 2026-12-06 while main's CI sat queued. `scripts/releasewait.mjs` now waits for as long as GitHub says the run is queued or running, stops at the first failed job, gives up on a commit with no run after 10 minutes and on a lost run after 5 hours (repotest (g), GitHub played: 100 minutes queued and 30 running is waited out; a job red at 5 minutes ends it at 5). Not yet run in a real release.

- **R-20 add-on detection models** (the owner, 2026-11-28 11:16 AM PT: "let's create the add-on
  models. I don't care if it's light"): build the learned detectors (shot scale, close-up against
  wide shot, and the others proposed with them) and ship them with reelreader, even though they
  make the package heavier. Each model gets a known-answer test on the test set (and made clips),
  its size and run time stated in the README, and a way to run without it.
- **R-7** shipped (2026-12-05): CI runs `npm test` in four parts side by side
  (`scripts/testparts.mjs`, which reads the parts from `npm test` itself; repotest (h) holds
  that the parts run each command exactly once and that test.yml runs every part), on Linux
  (Node 20, 22) and Windows as before, and on the owner's Mac as a fourth platform when it is
  awake (self-hosted, `docs/mac-runner.md`; a fork's pull request never reaches it; the Mac says it is awake with a heartbeat, so no key is stored). Before:
  21 to 32 minutes of `npm test` per job, 35 to 55 minutes push to green over that day's 15
  runs; 728 s in a row on the Mac. After: see the PR. Open: **R-7a** a separate macOS user for
  the runners, so a job cannot read the owner's home (needs the owner's admin password once);
  **R-7b** a watchdog that moves the Mac parts to nothing when the Mac sleeps after the probe
  said awake (today such a run waits for the Mac to wake).
  Fixed the same day: `vars` are read when a run is made, so the probe measures the heartbeat's
  age against the run's start, not the job's (a queued probe skipped an awake Mac on #52).
  And: when the Mac is awake it runs Node 20 too and Linux drops it (8 hosted jobs a run, not 12;
  the owner's choice, 2026-12-05, after runs queued 20+ minutes with eight PRs pushing).
  The probe sends parts to the Mac only when it has room (no other run's Mac job waiting, a
  runner free; `scripts/macrunnertest.mjs`): without that, one run's Mac parts finished two
  hours after its start while its GitHub parts were green at one.
  **R-406** shipped (0.10.0): a Mac part that waited for a film spent its own 30-minute limit
  waiting. #122's eight Mac parts were all cancelled with no test failed (one had waited 19
  minutes; another had passed all 15 of its test files and was cut off as it ended), and the
  re-run lost its first two parts the same way. A cancelled run wakes nobody, so the pull request
  sat a day and a half. Now the tests have the 30 minutes on their own step and the job has 155;
  `macrunnertest.mjs` holds the two apart.
  **R-7d** shipped (2026-12-07): the job-started hook runs the host's own hold
  (`~/.reelreader-runner/hold.sh`, when there and executable) after it takes a job, so work
  that shares the Mac and times itself (ChromaGlass's films under its lock) can make a part
  wait and tell the rest of the Mac it runs; `docs/mac-runner.md`, "Sharing the Mac".
  Self-test 22 → 26 lines.
  **R-7e** (2026-12-26, the owner): macOS moved to GitHub's own Macs (`test-macos`, three parts,
  Node 22, every run, a fork's pull request too), and the owner's Mac is set aside unless
  `MAC_RUNNER_ON` is 1 (`docs/mac-runner.md`). Before: 9 of the last 19 green runs tested no
  macOS, because that Mac was asleep or full; where it ran, its parts ended 75 minutes after the
  push, GitHub's at 36. After: three parts side by side, the
  two that ended on the first run at 31 and 33 minutes; the third stopped on what is now R-418.
  Linux's Node 20 no longer waits for the probe (6 minutes queued on main's run that day).
  R-7a and R-7b wait for the day that Mac is switched on again.
  Found on the way, open: repotest (d) reads `npm pack`'s output with its warnings mixed in, so
  npm's once-a-day "new version" notice makes it say "0 files" by hand (never in CI, where npm
  prints no such notice); a second run passes. It should read stdout alone.
  **R-7c** shipped (2026-12-05, the owner): the release workflow's `reuse_ci` input (off by
  default). The release ran the whole suite again, in a row, on a commit main's CI had just
  passed in parts: 0.3.1's and 0.3.2's runs each waited about 35 minutes on it. With `reuse_ci`
  it waits for test.yml's push run on the same commit and publishes only if that run passed;
  untick it, or push a tag, and the tests run in the release as before.
- **47x-6b** half shipped (2026-12-05): every test passes on macOS with Homebrew's default ffmpeg
  (9.0.2, which has no libvorbis), 21 of 21 on the owner's M4, and now on every same-repo run
  there. Still open: ffmpeg-full.

## Tier 2: helps others (anyone running reelreader on their own footage)

Reads and reach other users need that the owner's own work does not: where each claim comes
from, narrative reads, advanced mode on the user's own models, other languages and platforms.

### Where each claim comes from

- ~~**R-80**~~ shipped (this PR): `story.md` now carries a short source label on every finding
  line from `watchsource.mjs`'s `KINDS` table (`storyLineSources`, `STORY_LINE_IDS`, `sourceTag`,
  `storySourceKey`), plus a `source` column on the shots table (`shot: measured; scale: model;
  camera: measured, rule of thumb`) and a `## Sources` key listing the kinds used; lines that mix
  a count with our name for it carry both (`[measured, rule of thumb]`), none of the existing
  line text is reworded, and a finding with no entry in the table gets no label and fails
  `watchstorytest.mjs` (k) and `watchreporttest.mjs` (i). On `skills/reelreader/testset/general-film.mp4`:
  0 of 16 finding lines labelled before, 16 of 16 after; synthetic full brief: 0 of 21 before,
  21 of 21 after.
- **R-80a** `story.md` cannot tell when TransNet V2 (`--cuts transnet`) found the cuts, because
  `storyEvidence` does not carry `cutModel` from `watch.mjs`; those lines read `measured` until
  it does (`storyLineSources` already accepts `ctx.cutModel`).
- **R-80b** `summary.md` and `design.json` still carry no per-line source labels (this PR did
  `story.md` only), and `report.html`'s overall read still mixes counts ("about three times the
  usual motion") with our names for them ("builds, in surges") under one section-level `rule of
  thumb` label.
- **R-81** confidence where the reads have one but do not report it. Faces and shot scale shipped
  (2026-12-22), in design.json only: each shot's `faceScore` (YuNet's score for the largest face,
  the median over its frames; profile finds, another model's, left out) and `scaleMargin` (how far
  the size fell from the nearest line that would have named another, 0 on it, 1 clear), and
  `scale.faces.score`, per shot too. On watchscaletest's made film: full 0.886 and 0.25, close-up
  0.940 and 0.24, medium 0.929 and 0.29, no face none and 1. A margin, not a probability: how often
  a low one is wrong is unmeasured. Left: the cut detector's margin over its threshold, the mode
  read's over each of its own, and carrying any of them to the label.

### Narrative reads (research in `docs/narrative.md`)

In order. Each comes with known-answer checks like R-8's; none claims a video "works".

- **R-10 more transitions**: wipes (a moving edge between two shots, which the cut finder now
  reads as several small changes), whip pans, flash frames (one or two frames of white or
  black), jump cuts (same framing, small change across the cut), match cuts (shape or colour
  layout alike across a cut). From the 32×18 thumbnails watchcuts already keeps.
- **R-12 speech and words** (a sidecar `.srt`/`.vtt` or `--subs` already feeds the story brief, R-69): from the sound alone first (no model): where someone is speaking
  (voice-band energy with a syllable-rate modulation near 4 Hz), talk share, pauses, syllables
  a second, speech over music. Then the words: subtitles from yt-dlp for links, a sidecar
  `.srt`/`.vtt` beside a file, or an optional speech-to-text tool when installed (ffmpeg 8's
  whisper filter or whisper.cpp). From the words: words a minute, the first spoken line (the
  hook's words), questions and promises in the opening, and a sentiment arc fitted to the six
  shapes. The skill's rule that reelreader never reads speech changes with it.
- ~~**R-210**~~ shipped: the script's arc from a subtitle file (the user's 0.4.0 brief, item 6):
  design.json `subtitles.arc` and a "script" summary line whenever `--subs` or a sidecar
  .srt/.vtt is there. Words a minute over the whole file, quarter type-token ratios (quarters of
  equal words, so the ratios compare), new content words in Q2 and in Q3-Q4 against Q1, Q1's
  words back in Q4, signposts, fillers and intro housekeeping per the word lists in
  `scripts/watchscript.mjs`; a run of three or more identical lines (whisper's loop, R-191) is
  dropped and counted. Tears of Steel's transcript: 340 words, 34.7 a minute, 95% new words in
  Q2, 4% callback, no signposts. Open: **R-211** the arc over the watched span too (a run that
  watches 0:00 to 2:00 gets the whole file's arc, by design, and nothing for the span alone);
  **R-212** a real captioned talk or tutorial (signposts, fillers, housekeeping) as a known
  answer, since a short film has none of them; **R-213** content words for other languages
  (the function-word list is English, so a French transcript's new-word rates count its "les").
- **R-13 scenes and loops**: shots grouped into scenes by palette and layout alike (a scene's
  shots come back: A B A B is shot/reverse-shot, a conversation); scene count and scene
  lengths; whether the end matches the start (a loop).
- ~~**R-275**~~ shipped (0.6.0): slow changes and chapters (`scripts/watchslow.mjs`, docs/slow.md). The
  owner, 2026-12-22: some changes are quick and some happen over time, "like an LFO", and the
  read should follow those and changes of the story too. Light, colour, hue, motion and sound
  are each split by speed, read for drifts and for swings at an even period, and cut together
  into chapters whose letters come back when a look does. Known changes put on real clips read
  back at 9.1 s for 9, 25.0 for 25, 12.0 for 12; no cycle in 112 public clips, one in 6,000 made
  wanders. watchslowtest, 32 checks. Gaps:
  - ~~**R-276**~~ shipped (R-325, this PR): `form`, how large the shapes are, is a sixth measure. Not
    the design read's own scale, which jumps from sample to sample, but how far the picture's
    variation survives being blurred, its own contrast and grain taken out. On a made film it was not
    tuned on, beads giving way to one pool at the same colours is two chapters, "the forms grow from
    about 5% to 21% of the width", at 30.1 s for 28 to 32.
    - **R-326** forms finer than about 2% of the width read nearly alike.
    - **R-327** the real show where collage gave way to pure liquid has not been read again with it.
  - **R-277** a swing in step with the cutting is put down to the edit and not said; it could be
    said with that caveat.
  - ~~**R-278**~~ done 2026-12-22 on the owner's Mac: six real light shows (two of 7 minutes, four
    excerpts of 200 s) and two ChromaGlass takes. Both cycles it claimed were in the samples (a
    stir every 62 s, a sound every 8.6 s), and most chapter changes checked were on screen. The
    faults it showed are R-281 to R-284 and what was added to R-276 and R-280.
  - **R-279** `compare`, `--vs` and the batch table do not place a clip by its cycles or chapters.
  - **R-280** the dead-stretch read still calls a slow pool dead (R-153); a drift or a cycle
    running through the stretch would say it is not. (Seen again 2026-12-22: large
    bubbles arriving over 13 s in a real show, half of it called dead.)
  - ~~**R-281**~~ shipped (0.6.1): a stretch that plays again (`replayRead`: light and motion, less
    their 10 s mean, matched in 20 s windows at every distance, 40 s or more in a row), letters
    given again within 0.85 of a step (true returns on two shows stood 0.10 to 0.45 off, false ones 0.96 and 1.44), fades not called cuts, drifts kept to 0-1.
    Tried first without the 40 s and with plain values: up to six false replays in five minutes of
    public clips, since one cut or splash in a window matches any other. Now none false in 3 h.
  - **R-285** a replay cannot be told where light or motion hardly stirs (0 to 42% of three slow
    shows could be compared); the 32x18 thumbnails, turned and flipped, might tell it there.
  - ~~**R-282**~~ shipped (this PR): the lit area (`lit`, `1 - r.dark`, the share of unmasked pixels
    with `Y >= 0.1` already on every `watch.mjs` row) is now the seventh measure in
    `scripts/watchslow.mjs` (step `0.15`, `chapter.litWeight: 1`, documented in `docs/weights.md`).
    Omitted when rows lack finite `dark`, so callers without it behave unchanged and outputs stay
    unworded when `lit` does not move by a step. On a 50 s row series with `lum` held at `0.30`
    and `dark` rising `0.36 -> 0.93`, `drifts` went from `[]` (1 chapter, no step) to
    `lit 0.637 to 0.076` (2 chapters, `A B`, `lit area shrinks from 64% to 8% of the frame`); on a
    made 50 s ffmpeg disc shrinking from 43% to 13% area at flat mean luminance (`0.118..0.122`),
    `drifts` went from `none` to `lit 0.43 to 0.138` with no `light` drift.
    - **R-282a** `lit` reads `1 - r.dark` (`Y >= 0.1`), so a lit shape dimmer than `0.1` is not
      counted, and a shrinking disc's bounding-circle radius (as opposed to lit pixel share) is not
      measured separately.
  - ~~**R-283**~~ shipped (R-328, this PR): a small colour that comes from nothing and stays
    (`scripts/watcharrive.mjs`): when, what colour, how large, where, and when it left. A blue drop at
    0.9% of the frame from 20 to 43 s of a made film is said at 21.0, gone at 42.5. A dim cut the cut
    reader misses first read as an arrival on a real macro film; the rest of the picture must now
    carry on across the moment. Open:
    - **R-329** a very pale or very dark dye (under about a tenth of full colour) is missed, on
      purpose: codec noise in the dark looks the same.
    - **R-330** a new thing in a colour already on screen is not an arrival here, only a new colour.
    - **R-331** a slow dissolve between two dim scenes that the dissolve finder misses could pass.
  - **R-284** no real liquid show longer than 8 minutes read whole yet; the long ones on hand
    are excerpts.
- **R-14 a narrative test set with known answers**: public-domain films and episodes whose shot
  counts are published (Cinemetrics lists ASLs), so the cut count and ASL can be held to a
  real number; and, with the owner, short videos whose retention is known, the only way to
  test whether any opening measure tracks an audience.
- **R-15 the pace read on real footage**: run R-8 on an edited film, a talk and a short, and
  log every place it misreads (an edited liquid show's 3 cuts a minute, 47p-3b, was one).
- **R-70 critiques agree?** Two agents, or one twice, write two critiques of one clip; the
  check holds each to the clip, not to each other. On R-14's narrative set with published
  analyses (or the owner's own notes), measure how often two critiques name the same climax
  shot and the same characters, and whether their cited beats cover the same shots.

### Advanced mode: the reads reelreader cannot make from pixels alone

Research and plan (2026-11-29, the owner asked for "significantly more aspects of videos using
vision models"): the full survey of cloud services, the agent's own sight and local models on
the always-on Mac, with prices, licences and speeds, lives in the project's shared files
(`reelreader/deeper-analysis-2026-11-29/`). The plan: reelreader as it is stays the default;
**advanced mode** turns on deeper reads when the user connects their own model, local (Ollama,
LM Studio, whisper.cpp) or a cloud account of their own. Local first, one evidence file, every
describer optional, nothing leaves the machine unless asked for by name and capped.

- **R-62 the describer layer**: `scripts/watchdescribe.mjs`. A describer declares its name,
  version, where it runs (local, cloud or agent), the aspects it reads, its unit (clip, shot,
  frame or audio span), what it needs (a binary, a model, a key in an environment variable),
  `estimate(job)` (seconds, dollars) and `run(job)` (evidence items). Every run writes
  `describe.json` beside `story.json` (R-58): the describers that ran and what left the machine,
  then items `{shot, t0, t1, aspect, value, confidence, describer}`. A cache per shot under
  `~/.cache/reelreader/describe/`, keyed by the clip's bytes, the span, the describer, its
  version, model and prompt. `reelreader --advanced <clip>` runs what is connected;
  `reelreader advanced --check` lists what is connected and how to connect the rest. Keys only from the environment or the macOS Keychain, never from the config
  file, never in an output. The core keeps zero required dependencies: a missing describer is a
  line, not a failure. Checks: a stand-in describer in CI (no models there); a second run makes
  zero describer calls; with nothing installed the run passes and names each one missing.
- **R-63 sound and speech describers** (R-12's words): `sound`, a small AudioSet tagger (YAMNet,
  Apache-2.0, 7.5 MB, 521 classes every 0.48 s) run in plain JavaScript as YuNet is: speech,
  music, applause, silence and the rest, by time; `speech`, whisper.cpp (MIT) or ffmpeg 8's
  whisper filter when installed, with word times. Checks: a made clip of tone, noise, music and
  silence reads each class at the right seconds; speech made by a text-to-speech tool from a
  known script reads at under 15% word error. The agent cannot hear, so this is the first gap.
- **R-92 Whisper and CLAP for advanced mode's speech and sound** (folds into R-63). Whisper
  (MIT) through whisper.cpp or ffmpeg's filter is already R-63's speech describer; add CLAP, a
  sound and text embedding, so sound can be asked about in words ("crowd", "rain", "a door")
  beyond YAMNet's 521 fixed classes, and so a shot's sound and picture can be compared. Weights
  only under Apache-2.0, MIT or CC0. Checks: R-63's made tone, noise, music and silence clip
  reads right through CLAP's zero-shot labels; a text-to-speech clip from a known script reads at
  under 15% word error (R-63's bar). Model watch 2027-01: a 0.45B speech model (Apache-2.0,
  14 languages, word times from its own alignment head, a Core ML build of about 0.5 GB) came out
  2026-12-07 and publishes 5.2% word error in English; it is a second `speech` candidate beside
  Whisper, for the bench (R-68) to choose between. None of this has been run here.
- **R-64 on-screen text and looks**: `ocr` (Apple Vision on macOS, Tesseract elsewhere) and
  `look`, a local vision-language model through Ollama or LM Studio on a few frames a shot
  (place, people, objects, the action), plus an `agent` describer that keeps the agent's own
  per-shot notes for the next run. Checks: text burned in with drawtext reads back exactly with
  its times; on the test set, hand-labelled place, people count and main action per shot, the
  agreement printed; the skill's eval fails a critique that states a caption as measured
  (captions are "the model says", checked on the sheet).
  - ~~on-screen text~~ shipped (the first half of R-64, `scripts/watchtext.mjs`): when words are
    on the picture, how long each piece stays, its box, place and kind (caption, title, lower
    third, corner mark), the coverage, burned-in captions and their share of the time, and
    `opening.textBy3s` for the hook read, in design.json `text` and a summary line. The finder is
    plain JavaScript (edge-dense cells joined into lines, held for two samples by a stroke
    signature, a harder second pass on busy grounds); the words come from macOS Vision or
    Tesseract when one is on the machine, and a piece neither reads three letters from at a mean
    confidence of 60 is dropped. Made clips (watchtexttest, 29 checks): a title and three
    captions on a still ground read back with their times to the sample and their words exactly
    (Tesseract); a caption on moving noise and a title on a zooming fractal are found at their
    times; noise, a fractal and a moving gradient with no text read none. Tried and dropped: a
    1-cell crop margin ("tthird linesnow)" for "third line now"; 3 cells reads it), grey crops
    for Tesseract on outlined captions ("MitlelOver Fractal"; the letters' fill alone reads
    right), and a learned detector (EAST, DBNet: 25-90 MB in operators not written here).
    On the owner's Mac (macOS Vision, Homebrew ffmpeg 8 without drawtext, so the test lays
    pictures of words with overlay) all 29 ok, and Vision read the fractal title exactly.
    Gaps: not yet tried on real captioned footage; scene text (a
    sign) is mostly missed; word-by-word captions that change faster than a sample (0.25 s) are
    lost; vertical and curved text are not found; not shown in report.html yet; the `look` and
    `agent` describers above are still open.
- **R-65 shot embeddings**: a SigLIP/CLIP-class image embedding per shot (Apache-2.0 or MIT
  weights only) for scenes and loops (R-13), shots alike across clips and the refit's leads.
  Check: a made A B A B clip groups into two scenes; a clip that ends on its first shot is a loop.
- **R-100 a video embedding per shot, not a frame embedding** (model watch 2026-12; refines R-65
  and R-93). R-65 and R-93 embed a still frame, so two shots of the same place, one still and one
  in a fast pan, read alike, and a shot cannot be found by how it moves. A small (about 1B)
  embedding model released 2026-11 by an open-weights lab takes images, video and text into one
  space, so a whole shot (its motion included) can be compared with another shot or with words
  ("slow push in", "handheld crowd"). Try it beside the frame embedding on R-65's checks and add:
  a made clip of one picture still and then panned reads as two different shots under the video
  embedding and one under the frame embedding; a text query for a made motion finds its shot.
  Licence first (not stated on the release notes read; Apache-2.0 or MIT only), and the bench
  (R-68) decides which embedding stays. Model watch 2027-01: the licence is settled, Apache-2.0
  (1.2B, about 2.5 GB), but that model hears nothing. A 0.9B one released 2026-12 (Apache-2.0,
  about 2 GB, a community build runs on Apple Silicon) puts text, pictures, video and sound in one
  space, so one model might do R-65's, R-92's and this item's work: try it first. Its makers'
  sound scores are the weaker half, so R-92's made sound clip is the check that could rule it out.
- **R-93 SigLIP-style captions and similarity** (folds into R-64 and R-65). A SigLIP-class image
  embedding per shot (SigLIP is Apache-2.0) for shots alike within and across clips, scenes and
  loops (R-65's checks: an A B A B clip groups into two scenes, a clip ending on its first shot is
  a loop), and zero-shot labels for place and subject from a word list, kept as "the model says"
  (R-64). Check: on the test set's hand-labelled shots, the label agreement is printed.
- **R-99 depth per shot** (model watch 2026-12). Nothing in reelreader reads space: near and far,
  how deep a shot is, whether the camera moved through the scene or the scene moved past it (R-9
  reads camera moves from flow alone, which cannot tell a dolly from a zoom on a flat subject). A
  monocular metric-depth model, run locally on a few frames a shot, now extends to video (a
  2026-11 release from a hardware maker). A `depth` describer
  (R-62's layer) would add per shot: median depth and its spread (a deep or a shallow shot), the
  share of the frame in the nearest third, and, with R-9's flow, dolly against zoom (parallax
  between near and far against one uniform scale). Weights only under a permissive licence (check
  the release's own licence before any line of code; the earlier version shipped under the maker's
  own sample-code terms). Checks: a made clip of two flat planes at known depths, one scaled
  (zoom) and one moved with parallax (dolly), reads the right move and the planes' depth order;
  on the test set, hand-labelled deep or shallow shots, the agreement printed.
  Model watch 2027-01: that 2026-11 release is ruled out. Its weights are for research only, so they
  cannot be shipped or recommended here. Use an open multi-view depth family instead, in its small
  or base size (Apache-2.0; its largest sizes are non-commercial): it also gives the camera's own
  pose per frame, which answers dolly against zoom directly rather than from parallax.
- **R-66 one cloud describer, opt-in**: a hosted video-language API (Google's is the one that
  takes a whole clip with its sound, about one to four cents a minute) for long videos. Off unless
  `--cloud` and `--max-usd` are given (default 0); estimated before upload and refused over the
  cap; a ledger with a monthly cap; the report header names what was uploaded, where and when;
  `--check` warns that free-tier keys may let the provider train on the footage. Checks: the
  estimate within 20% of billed tokens on three clips; an over-cap job refused before upload
  (mocked in CI). Needs the owner's paid key; nothing is signed up for. Model watch 2026-12: the
  provider's newer models price video and audio by tokens (about $1.50 to $3 per million input
  tokens, well above the older per-minute figure above) and can read only a time slice of an
  upload, so the estimate reads each model's own rate from the config, never a fixed per-minute
  number, and a describer asks only for the shots that need a look.
  Model watch 2027-01: a second provider can now read a clip with its sound (in time ranges it asks for), so this describer
  should not be written around one. List prices worked out per minute at one frame a second, input
  only: about 0.2 to 2.4 cents at the first provider, about 20 cents at the second. The first also
  has a mode that looks only where it needs to (1,500 to 3,000 tokens a minute against about
  6,000), whose cost cannot be known before the run, so the estimate must use the full rate as its
  ceiling.
- **R-432 find a moment from words, and answer a yes or no about a clip** (model watch 2027-01).
  reelreader times what it measures (cuts, hits, text, speech), and cannot answer "when does the
  singer turn round" or "does the glass ever spill": nothing here ties a described event to
  seconds, and a caption per shot (R-64) says what a shot holds, not when in it. A 4B model
  released 2026-12 (Apache-2.0, 3 to 5 GB at 4 or 8 bits, runs on Apple Silicon or the processor)
  takes one clip and a question and returns start and end seconds, or a probability for yes, with
  no prose to parse. A `moment` describer (R-62's layer): `reelreader --advanced <clip> --find
  "<words>"` writes the span, its confidence and a strip of frames from it, marked "the model
  says". A critique's claims could be put to it the same way, as a second opinion and never as a
  measurement. Known limit: it looks at no more than 64 frames of a clip up to three minutes, so an
  event shorter than about three seconds in such a clip can fall between them; feed it one shot at
  a time. Its makers' own timing score is 69% of spans at half overlap, on 42 questions, which is
  too few to trust. Checks: a made clip where a red disc crosses a blue ground at known seconds is
  found within half a second, and the same question on a clip with no disc reads no; on the test
  set, ten hand-timed events, the overlap printed; a stand-in describer covers CI. Waits on R-62.
- ~~**R-7f**~~ shipped (this PR): the load clock's own test went red twice on 2027-01-01 (a pull
  request and main, Linux both times) with nothing wrong: its made load slowed the work by 1.72 and
  1.75 times, and (c) needs 1.8 to have a load to take away. On Linux it now runs three busy
  processes a core, not two: 2.6 to 3.6 times as read, and the same bars.
- **R-433** open: repotest (d) reads `npm pack --json` from stdout and stderr joined, so when npm
  adds its "new version available" notice (about once a week on a machine) the JSON does not parse
  and two checks fail with "0 files". Seen 2027-01-02: 28 of 30, then 30 of 30 on the same tree
  minutes later, the notifier's file stamped by the failing run. Parse stdout alone.
- **R-67 jobs on the Mac**: `reelreader --advanced <clip or folder>` runs one model at a time (a
  vision model and Whisper together fight for memory); a watch folder on the NAS (`inbox/` to
  `done/`) run by launchd, so a cloud session drops a clip and reads `describe.json` back.
  Check: a dropped clip lands in `done/` with its evidence; a second drop is served from cache.
- **R-68 a bench, so new models are compared with numbers**: a small set of made and public
  domain clips with known answers per aspect (spoken script, burned-in text and times, sound
  classes by second, hand-labelled place, people count and action per shot, scene groups), kept
  beside the test set; `reelreader advanced --bench` runs every connected describer on it and
  prints a score per aspect (word error, text exact, class agreement, label agreement), the
  seconds and the dollars, written to a `bench.json` the owner can keep. A new model is a config
  line, and the bench says whether it beats the one in use. How we stay current: a monthly look
  at what Ollama, LM Studio and the providers' model lists offer, each new candidate run on the
  bench on the Mac, and the result logged here (better, worse, or what it reads that we cannot).
  Check: a stand-in describer that answers the bench exactly scores 1.0, one that answers
  nothing scores 0, and a half-right one lands between.
- Not to use: Ultralytics YOLO (AGPL-3.0: its code and trained weights cannot ship in an MIT
  package); face expression stays opt-in, never on by default, since it reads people.

### General reads

- **47p-5g** a shot's palette is its share of 64 colour bins: two greens a colourist calls
  different read as one. The design read's palette per shot would be finer, at a pass's cost.
- **47p-5h** the beat comes only from music with a steady pulse; ambient, rubato or a live band
  reads "no steady beat". A beat from the motion's own swells would read those.
- ~~**47p-5i**~~ shipped (2026-12-22): a word in any language is a theme whole ("körnig" had split
  in two, Japanese and Russian notes left nothing), and the config's `faults` adds a person's own
  words to a fault, or names a new one. Endings and stop words are still English only.
- ~~**47p-6e**~~ done before (found 2026-12-22): `scripts/watchmodetest.mjs` has been here, with no
  settings map, since 47x-16e, and holds the general films, the thirteen real shows and the bars.
- ~~**R-384**~~ shipped (this PR): `watchphysics.mjs` estimates clip grain (`clipGrain`, median
  47v-5 floor across up to 16 pairs); above `1.2` grey levels at half size, `pairCov` and
  `pooledOwnRule` pool post-affine residual neighbour dot products across every pair of the clip
  over the four unit grid directions before any bar is applied. With at least `100` pooled
  neighbour pairs, `t <= 4` or `frac < 0.08` reads `0.00` (uncorrelated grain); `t > 4` and
  `frac >= 0.5` scales each pair's residual by `√frac` (removes additive grain from smooth
  coherent flow); `t > 4` and `0.08 <= frac < 0.5` (short-range real flow) or `< 100` pooled pairs
  keeps the raw reading and prints `(grain may be part of this)`. Above `3.5` grey levels block
  matching runs on 3×3-blurred copies while `carried`, `noiseFloor`, turns and lifetime stay on
  raw frames; under moderate grain (`1.2` to `3.5`) raw runs first and re-matches on 3×3-blurred
  copies only if pooled coherence confirms flow and raw matching kept under `60%` of textured
  blocks (keeping dish-rim slides at `0.00` while recovering `turned-take` `alls=12` from `3.75`
  to `3.26` and `good-take` `alls=20` from `1.63` to `1.56`). `physicsGaps` gates ratio
  comparisons on held values so `0.00` still compares against real flow. Dim slid blobs: clean
  `0.05`, Gaussian sd 12 `0.71` -> `0.00` (slide gap `2.57` -> `0`, gap vs 2%/s flow `2.87` ->
  `5.14`); dim bands at 2%/s: clean `2.15`, sd 12 `2.27` -> `2.01`. Real 6 s clips (clean
  unchanged): `good-take` clean `1.82`, `alls=12` `1.51`, `alls=20` `0.00` -> `1.56` (-14%);
  `turned-take` clean `2.62`, `alls=12` `0.00` -> `3.26` (+24%). `good-take` still slid at
  2.5%/s through H.264: `alls=12` `1.66` -> `0.00`, `alls=12u` `0.42` -> `0.00` (clean `0.12`).
  - **R-384a** `scripts/watchwords.mjs` still skips `ownSpeed` ratio comparisons when either side
    is `<= 0` instead of checking `ownHeld`, so comparing a grainy slide reading `0.00` against
    real flow in words drops that row (not touched in this PR).
- ~~**R-385**~~ shipped (this PR): `readInfo` in `scripts/watch.mjs` carries a sidecar
  `.info.json`'s `settings` only when it is a plain object (not an array, string or null), so
  `watch.mjs` passes it to "Settings to try" when `--settings` is not given while keeping a
  downloaded video's info keys unchanged. Before: `watchconfigtest.mjs` `1 of 11 FAIL`
  (`flag=settings: {"viscosity":0.4,"mix":2} sidecar=settings: none both=settings: {"mix":9}`);
  after: `all 11 ok` (`sidecar=settings: {"viscosity":0.4,"mix":2}`, array and string ignored
  with `settings: none`).
- **R-416** open, from R-385: `--settings <file>` and programmatic `opt.settings` (and the
  `else if (info?.settings && typeof info.settings === 'object')` check in `scripts/watch.mjs`)
  do not check `!Array.isArray(...)` or guard non-object JSON from `--settings`, so an array or
  string passed via `--settings` (or an array on a caller-supplied `info.settings`) still reaches
  `gapSettings`.
- **R-418** shipped, part of it (2026-12-26, found by R-7e's first run on GitHub's Macs): the
  on-screen text reader called a zooming fractal's edge "text". `watchtexttest.mjs` (e) had one
  fractal and it read clean on every machine until a Mac with ffmpeg 9.1 made that clip very
  slightly differently. It was luck: of 90 fractals zoomed elsewhere, 52 were misread on Linux
  too, each as a strip of pixel noise along the edge. A line now also needs stems (upright edges
  that run on down three rows, 52% of its upright edge pixels) or an even ground behind it (40%
  of its box within 8 levels of one grey): 2 of the 90 are misread. Kept: all 36 small and
  squeezed text clips, all of the 60 small-print clips that were read before, and on 17 real
  clips every piece but one, which was pencil hatching.
  Tried and failed: stems of five rows, which lost the smallest letters, and stems alone, which
  lost ten pieces of real words in one upright phone clip (its letters are too short to have any).
  Open: the two still misread; and which part of the Mac's build draws the clip differently (not
  its ffmpeg version nor its processor alone: both give Linux's very frames).
- **R-6** the structure read's gaps-to-targets step (`structuretargets`, each gap turned into
  the control that gives it) is ChromaGlass's own layer and stays there; a general version
  (gaps between any two reads, in words) would serve anyone comparing their take to a film.
- ~~**R-151**~~ shipped: dead stretches, the likely drop-off points (the owner's 2026-12-05 list,
  item 2). `scripts/watchdead.mjs` marks a sample dead when its 32x18 thumbnail comes within 0.8%
  of a thumbnail 0.5 to 2 s before it in the same shot (no new picture; a cut, a dissolve or a
  title card is always new) and no sound onset (a 6 dB rise over the 128 ms before, plain or
  pre-emphasised, re-armed by a 3 dB dip) falls within 0.6 s; two seconds or more of those is a
  stretch. design.json `deadStretches` (stretches with from, to, sec and sound silent or steady;
  count, deadSec, deadShare, longestSec, firstAt, pictureHoldShare) and a summary.md line. Made
  12 s clips: a 5 s held frame between drifts reads 4.5 to 9.0 s at 4/s and at 10/s; a still
  under a made voice none (picture held 96%); a still under a hum 0.5 to 12 s, steady; dye
  swaying on a 1 s cycle 0.75 to 12 s; a slow drift none. Real footage: the Apollo 11 launch
  film (210 s, silent) 4 stretches, 13.9 s, all slow crowd and sky shots; the Fillmore 1968 show
  4 stretches, 11.4 s, a held eye and a slow pool. watchdeadtest, 17 new. Gaps: **R-152** use
  the voice frames of the audio read (R-122) once it exposes them, so a voice reads as voice and
  not only as onsets; **R-153** a liquid light show evolving slowly reads dead (the Fillmore pool,
  0:17 to 0:21): `--liquid` may want a lower bar; **R-154** a legato melody with no attacks reads
  as no new sound, a repeated phrase as new sound, and a small caption change on a still as no new
  picture (on-screen text, item 4 of the same list, would close that); **R-155** not shown in the
  report yet, and not yet tried on real speech or real short-form edits.
- ~~**R-136**~~ shipped (2026-12-22): the on-screen text pieces (up 1 s or longer, corner marks out) and
  the main face of each frame the scale read looks at are held against the safe zones. Captions low
  in the frame: nothing said before unless they were a still overlay, now "2 of 3 captions under the
  app's caption" with the words; a face counts when a quarter of it is under in a quarter of its
  frames. Boxes are placed through the crop when black bars were cut off. Open: **R-372** a sign or
  a screen's own words in the scene count as text too, since the text read cannot tell laid-over
  words from filmed ones.
- **R-137** platform safe zones are the ad templates (no platform publishes one for organic
  posts; TikTok prints no pixels at all) and the -14 LUFS target is measured, not published.
  Recheck `PLATFORMS` every few months against the pages in `docs/platforms.md`.

### From a user's review (2026-12)

A user who ran 0.2.4 hard on short vertical clips, long clips and A/B mixes, beside native video
models, sent seven suggestions. They found reelreader caught a 0.4 s dissolve and a
freeze-then-lurch inside one shot that 1-fps model ingestion missed. What each became:

- ~~**R-111**~~ shipped: `--batch` dropped `--no-faces` (its pass-on list had no `faces`), so an
  offline batch ran the face detector and fetched its model on every clip; and `--no-rate-clip`
  skips the per-clip rate.mp4 when only batch.csv and batch.json are wanted. watchbatchtest (i).
- ~~**R-112**~~ shipped: summary.md called every transition a cut (a dissolve counts as one at its
  middle); it now says "12.9 transitions a minute (4.3 hard cuts and 8.6 dissolves)" when there
  are dissolves, and "cuts a minute" when there are none. Selftest F.
- ~~**R-113**~~ shipped: a reelreader.config.json found in the folder a command runs in no longer
  loads its `settingsMap` (code) unless named with `--config` or `$REELREADER_CONFIG`; the fetch
  line quotes every configured path; the story brief flattens the video's title and captions and
  says they are data; a cmd.exe line refuses `"`, `%` and line breaks. watchconfigtest (new),
  watchstorytest (h), watchtoolstest (f). **ChromaGlass must name its config** (`"watch":
  "reelreader --config reelreader.config.json"`) when it bumps past 0.2.4, or its "Settings to
  try" lines stop (the run says so).
- ~~**R-114**~~ shipped: `--before/--after` compared no sound, so two clips with the same picture
  and different music (-17 dB at 61 bpm against -14 dB at 109 bpm, 16 dB less dynamic range) read
  "no measure moved". diff.md now compares loudness (step 2 dB), its p90-p10 spread (3 dB), tempo
  (8%), the share of cuts on a beat (0.25) and motion-loudness correlation over 1 s (0.3), says
  "The picture held: only the sound changed." when that is so, and names a track on one side
  only. Made pair (one picture, a quiet steady tone against a loud one pulsed at 120 bpm): was no
  change; now loudness -29.0 to -13.5 dB and spread 0.0 to 7.4 dB, no picture measure moved.
  watchwordstest, 2 new. Gap: the made pair's tempo is not compared (the steady tone has no
  beat); a pair of two beats at known tempi would check the tempo step.
- ~~**R-115**~~ shipped: a shot that sat still for a second and then lurched (motion 0.57, then
  10.92) was called "static" in story.md. `shotLurch` finds a run of 0.5 s under 1.0 followed
  within 0.3 s by a sample of 4 or more that is 1.5 times the pace just before the run; the
  summary names it, the brief's camera column says it and Look closer asks for a still at the
  jump (a lurch now outranks a shot's middle when the two are under a second apart). Made clips
  (a test pattern frozen 2 to 3 s): resuming three seconds on was "static" in the brief's camera
  column with no lurch; now "still 0:02.0–0:02.9, then a sudden jump at 0:03.0 (motion 0.0 to
  8.1)". Resuming where it left off reads 2.4 on release: no lurch. watchshotstest (g), 3 new.
  Gap: tried only on made clips and the user's figures; the bars want a look on real footage
  with holds (a held title, a hold-frame edit) for false alarms.
- **R-116** compare mode is slow (319 s for two 15.8 s 1080x1920 clips). Measured first
  (2026-12-23, a 12 s 1080x1920 clip profiled): 59% of the clock is JavaScript on one thread with
  its garbage collection (quantile's sort 13%, the block match 8%, blur 6%, colour 5%), 12% calls
  that stop it for ffmpeg, 29% waiting. Shipped: the two reads side by side in a process each
  (`scripts/watchworker.mjs`), by itself with two cores and 6 GB, `--jobs 1` in turn; 61.5 s became
  37.3 on two 480x300 takes watched to 6 s, one run each at raised priority on a busy four-core
  machine, 0.6 GB at the peak against 0.4 (two 1080x1920 clips 1.6 GB). design.json is the serial
  run's to the byte but for the reads' own stopwatches. The same file twice is read once (watchbatchtest
  (m)); two files alike under two names are still read twice, their names being in every file.
  Left: a `--fast` preset (pacing, loudness, timeline and sheets only), and the block match.
- ~~**R-117**~~ shipped (2026-12-23): `--batch --jobs N`, each clip in a process of its own: three
  takes to 6 s, numbers only, 63.0 s in turn and 30.1 with three (as above, one run each). Rows,
  files and what is printed are the serial run's (watchbatchtest (l)); a clip whose process dies
  costs its own row. One by one unless asked. A batch has no resume, before or now.
- ~~**R-118**~~ shipped: the skill and the story brief now ask for a first-middle-last read of
  each shot for image-to-video morphing (a fixture that bends or changes count, a figure that
  splits or merges, a face or lettering that changes shape), and ask every suggested change in
  Judgment for its why, its cost and whether it is measured, seen or a hypothesis to test. The
  skill also says the before/after diff compares sound (R-114) and that Look closer asks for a
  jump after a still stretch (R-115). watchstorytest (i), 2 new. The user's other idea, a second
  stage with a native audio/video model for speech, music and sync, is advanced mode's
  (R-62..R-68). Gap: nothing measures whether critiques now give reasons; the next critique
  eval (testset/general-film-critique.md) should carry one.

### Batch scale (the same user's second note, 2026-12)

After a few hundred more short vertical clips and 5-20 minute videos on 0.2.4 the user sent a
spec of five bottlenecks, each checked against the code before it was taken:

- ~~**R-119**~~ shipped: the shot scale read failed on every video past about 33 shots ("Cannot
  allocate memory", the whole watch lost) and the story sheets silently vanished on long
  videos. Both summed a select term per frame in one flat chain, and since ffmpeg 7.1
  libavutil/eval.c refuses a tree deeper than 100 levels (MAX_DEPTH); CI's Ubuntu 6.1 has no
  limit, so no test saw it. The sums are now bracketed (`anyOf`, watchffmpeg.mjs): one decode
  still, 34 levels for 120 shots where the flat chain was 362 (the user's spec suggested one
  ffmpeg run per 20 frames, which decodes the video again for every 20). A failure inside the
  read now costs only its line. The read also says whether a face is on screen in the first
  three seconds (`scale.opening`). watchscaletest (g) 1 new, (h) 7 new. Not tried: ffmpeg 7.1+
  itself (none in the cloud); the depth is counted as eval.c counts it.
- ~~**R-121**~~ shipped: cut finding and motion that do not change with the sampling rate (a
  user's batch of 15 s clips at ten samples a second and ten-minute videos at two lost cuts on
  the long ones). The hard-cut finder moved to watchcuts.mjs (`hardCuts`) with its windows in
  seconds: 0.6 s either side (at least three samples), which is the old six samples at ten a
  second, so every short clip reads exactly as before (watchcutstest (a): the same samples on
  93 made cuts; the known-answer reel 36 of 41 right, unchanged); two cuts under a third of a
  second apart are one; a cut on the very next sample is a new one unless the sample between
  is a mix of its neighbours (a blend). Made film (watchcutratetest, twelve cuts, shots of 1 to 4.5 s):
  7 found at one sample a second before, 12 of 12 at 1, 2, 4 and 10 after. design.json gains `rate` and
  `motionPerSec` (median, p90, max of motion times rate, cuts, fades and titles left out): one
  steady take reads 8.0, 7.7, 8.1 at 2, 4, 10 a second where motion per sample is 4.0, 1.9,
  0.8. `--batch` watches every clip at 4 a second unless `--rate` is given (watchbatchtest
  (k)). Not taken from the brief: its 1.5 s window, which reaches into the next shot on fast
  edits and would move every calibration at ten a second. Gap: an edit whose shots are all
  under two samples long cannot be read by any outlier test; the floor rate of two a second
  stays for that reason.
- ~~**R-120**~~ shipped: the frame-exact cut times decoded every native frame of the whole
  video for a few cuts, the step that took the user's 5-20 minute clips past a 180 s timeout.
  A long seekable clip now decodes a window around each cut (`-ss` seeks, four at a time),
  when the windows and a keyframe's distance before each come to under half the clip; short
  clips, a stream with no duration and busy edits still read whole (`shots.refined` says
  which). On a 5-minute 720p clip with 40 cuts, 8.2 s became 1.6 s; the cut times were the same
  to the millisecond (watchshotstest (h), from 0 and from a 10 s seek). `--no-frame-exact`
  keeps the samples' times; `--metrics-only` writes stats.tsv, shots.csv, design.json and
  summary.md and draws nothing (no sheets, timeline, palette, story sheets, report, best
  moment, or batch rate clip). The batch passes both on (watchbatchtest (j)). Not taken: the
  spec's skipping of the detail spectrum under `--general` (400 FFTs at most, 0.9 s, and the
  general read's detail line and before/after compare use it). Gap: the other full decodes
  (autocrop's pre-pass, the blockiness stills, pictureStart) were left as they are; the
  autocrop pass on a long clip is about 30 frames, the stills six.
- ~~**R-122**~~ shipped: no read could tell a voice from music or silence without subtitles, so
  the opening's "sound from 0.0 s" fired on intro music ten seconds before anyone spoke (item 4
  of a user's v0.3.0 brief). `scripts/watchaudio.mjs` reads the 8 kHz samples watch.mjs already
  decodes (no second decode, no model): speech-band ratio, spectral flatness, zero-crossing rate,
  a voice share and first-speech time (band, flatness, a 3-8 Hz syllable-rate swing of over 6 dB
  in the second around each frame, and an envelope that does not repeat at 0.2-1 s lags),
  loudness range, silence and clipping shares, as `audio` in design.json and one summary line.
  Made signals: a steady tone, a held chord, plucks over a 4 Hz tremolo, a 4.5 Hz tremolo and a
  click track read no voice (the two tremolos read 99% before the repetition test); unevenly
  paced harmonic speech 69%; noise 0%, also opened at the syllable pace; music then speech at
  5.0 s reads 5.25 s. watchaudiotest, 23 checks. Gaps: (1) never held to real speech with known
  times (a labelled speech/music set such as MUSAN, eval only unless the licence allows);
  (2) a whisper is missed and fast-phrased singing or rap may read as voice; (3) pace.hook could
  report `speechAt` beside `soundAt` once (1) is done; (4) advanced mode's YAMNet describer
  (PR #30) should be compared against it on the same clips.
- ~~**R-123**~~ shipped: repetition and loops (the user's v0.3.0 spec, item 5). The 32x18
  thumbnails made for the dissolve read were dropped unread for anything else; now
  `scripts/watchrepeat.mjs` reads three measures from them into design.json `repetition`:
  uniqueFrameShare (frames no earlier frame comes within half the local step of), loopScore (the
  best 1-second return 2 s or more on, against the picture 2 s on; with loopPeriod) and
  staticHoldShare (neighbouring pairs inside a shot under 0.1%). Made 12 s clips at 4/s: unique
  0.98 new, loop 0, holds 0; a 6 s take played twice 0.50 new, loop 0.996 at 6.0 s, holds 0;
  three stills 0.06 new, loop 0, holds 1.0; the loop at 10/s and a drift a third as fast at
  10/s read the same. The first versions scored against the clip's median step and median 2 s
  difference: the unique clip, slowing as its dye left the frame, read 0.73 new and loop 0.74.
  watchrepeattest, 14 new. Gaps: not yet shown in summary.md or the report; not tried on real
  ChromaGlass loops or real slideshows (a crossfaded slideshow moves inside its fades and may
  score as partly unique); a loop shorter than 2 s is found at a multiple of its period (loopPeriod reads that multiple).
- ~~**R-129**~~ shipped: beat sync (the owner's brainstorm, 2026-12-05, item 5: do the edits
  land with the music). The share of hard cuts on a beat and the tempo were already there
  (47p-5); now `shots.onBeat` adds `lag` (signed mean offset of the on-beat cuts, + late),
  `spread` (mean distance of every cut from a beat; chance is a quarter period) and `p` (the
  binomial chance the count is luck), and `shots.motionOnBeat` reads big changes of motion
  inside shots (a local peak 3x the shot's median over 2 s, at least 1%) against the same beats,
  with the window widened to half a sample interval and no count when that makes chance over
  40% (at 4 samples a second it says so and asks for --rate 10). summary.md gains a
  "beat sync" line, the report's shot list a sentence. Measured on made clips
  (watchshotstest (b), (c), (j), 11 new): the 24 s film's five on-beat cuts land 0 ms off,
  spread 48 ms (made: 50), p 0.021; a test card jumping 8 px on every beat at 10/s puts 19 of 19
  jumps on a beat (p < 0.001), on the off-beat 0 of 20 at 250 ms, called off-beat. Gaps: the
  motion hits are timed to the sample, so no lag for them (frame-exact refinement as for cuts
  would give one); a change of colour or brightness on the beat (a flash) is not counted unless
  it moves the motion column; not yet tried on real music videos or ChromaGlass takes against a
  track; watchwords and the batch rank still use only the cut share.
- ~~**R-141**~~ shipped: the hook, one score for the first 3 s (the owner, 2026-12-05, from a
  list of what keeps people watching short video; audience retention data was ruled out).
  `scripts/watchhook.mjs` adds four parts the run already reads: face (the scale read's
  opening, R-119), motion (mean change plus a quarter a cut), on-screen text (no reader yet:
  "not read") and sound onset (loudness, and the voice read's firstSpeechSec once R-122 is
  wired in). A part not read is left out and the rest share its weight; the summary line, the
  report's Hook section (a row per part, why it scored) and design.json `hook` say which.
  Made 6 s clips at 4/s, faces off: drifting colour with a cut at 1.5 s and a tone from 0.2 s
  80 (strong: a tone is no voice, so sound scores half); a grey still with no sound 0 (weak,
  motion alone); the first frame held 3 s and a tone from 2.5 s 4 (weak). watchhooktest, 22 new (with (c)). Gaps: the weights and
  full marks are a rule of thumb, not fitted to anything an audience did; `text` is wired to the
  on-screen text read (R-64) since the 0.3.2 integration (the still with the read on: text 0, no
  words, used with motion; watchhooktest (b), 23 checks); the voice read (R-122) is wired in; the face part
  reads three frames (0.5, 1.5, 2.5 s) and misses a face that is gone between them; not tried
  on real short-form footage; the face read's `opening.towardCamera` (R-140) is not used yet.
  Its weights and full marks are whoever runs it's to set (the owner, 2026-12-05: companies
  with their own audience data can fit them): the config's `weights.hook`, then a library
  call's `weights`, through watchconfig.mjs `tuned` (a misspelt key, an unknown score, a
  negative or a string stops the run). The late clip, 4 on the defaults, scores 0 with the sound
  weighted 0 by a config file and 50 with the sound alone by a call (no voice in a tone); watchhooktest (c), 7
  checks. Every other score follows in its own thread ("make all weights configurable").
- ~~**R-220**~~ shipped (0.4.0 brief item 1, from the same user's stress test of 0.3.9): the
  structure read's two speck loops held every speck against every other (suppression of a
  weaker extremum inside a stronger one, and each dot's two nearest for Clark and Evans), n²
  each. Confirmed before fixing: on a made frame of 6,000 dots the two loops took 1.4 s of the
  still's 4 s and grew as the square (1,455 specks 71 ms); 15,000 specks through the old loops
  2.9 s, through the grids now 0.11 s. Both are grids (cells the largest speck radius wide for
  the suppression, about two dots a cell with widening rings for the neighbours; the junction
  test went on a grid too) and give the same answer speck for speck, not an approximation:
  watchstructuretest holds them equal to the old loops on 15,000 made specks (clusters and
  ties included) and on sparse lattices, and four made clips read identical design.json
  structure before and after. Not taken from the brief: the top-2,000 cap, because specks.n is
  in design.json and a cap would change it on exactly the footage that has the most. Also
  `--no-structure`, and the read is skipped by default under `--general --metrics-only`
  (`--structure` reads it); a skipped read says so in design.json (`structure.skipped`) and
  the summary. The motion layers still run, cheap, for the physics read's motionKind.
  watchstructuretest 5 new, watchcadencetest (e) 2 of 6.
- ~~**R-221**~~ shipped (0.4.0 brief item 5): `--cadence-max-sec S` stops the cadence read's
  full-rate decode after S seconds (a span shorter than S is read whole; a longer one is cut
  and says so: `cadence.truncated`, `cadence.maxSec`); `--ffmpeg-threads N` puts `-threads N
  -filter_threads N` before the input of every decode that goes through watch.mjs's seek
  (samples, stills, shots, text, cadence, sound) and TransNet's. On the 6 s drop clip maxSec 3
  reads 180 frames and never reaches the skip at 3.33 s, maxSec 10 reads 360 and finds it;
  two threads read the same skip (watchcadencetest (e)). The batch passes both, and
  `--no-cadence` and `--no-structure`, which it had not passed (watchbatchtest (j)). Gap
  (R-222): the report's best-clip encode, the still grabs and the agree tool's decodes do not
  take the thread bound yet.
  (In the 0.4.0 release PR, watcharctest (c) was loosened from a late window at exactly
  170 s to within half a second: on the owner's Mac the made clip's libopus sound makes the
  file a few ms longer than 200 s, so the window starts at 170.00x; the drift numbers matched
  Linux, and (b) still holds the window arithmetic exact on an exact length.)
- ~~**R-251**~~ shipped (2026-12-22): two probes that must both hit did lose people. A made 10 s shot, turned
  away for 6 s: before faces on screen 0%, after 60%. Over every place an unbroken stretch of a half to
  three quarters of a 5 to 30 frame shot can sit, the two went on for 27%, the old two of three for 84%;
  now, when the two disagree, the middle frame decides: 99%. A shot with no one in it still costs two.
- **R-252** (shipped) a timed check on the owner's Mac read the machine's load: watchscaletest
  (g) read 9.1 s for 15 frames (0.61 s a frame, over the 0.6 limit) on main's push run for
  0.4.0 (run 47746140735, the file 373 s against 70 alone), and 3.2 s (0.21) re-run alone. The
  Mac runs three parts at once (three runner instances; the jobs' runner names), each written
  for a whole machine. Fixed with a clock (`scripts/loadclock.mjs`, a repository tool): a fixed
  loop run just before and after each timed section, its wall time over its CPU time (how long
  a thread waits for a core) and, on Apple's chips only, over the fastest this machine has run it
  (kept in the runner's tool cache: work moved to the efficiency cores). The time read is divided
  by the larger, never under 1, so a quiet machine's checks read exactly as before and every
  limit is unchanged. On the four timed checks: watchscaletest (g), watchfacestest (e),
  watchstructuretest's 15,000 specks, watcharctest (b). Under made load (twelve busy loops on four
  cloud cores): specks 592 ms FAIL before, 380 ms as read and 115 scaled after (109 to 182
  quiet); a face 874 ms FAIL before, 821 ms as read and 262 scaled after (286 to 295 quiet).
  Why each half where it is, from PR #94's Mac, Linux and Windows runs of loadclocktest (c)
  under two busy loops a core: on the Mac the wait alone read 2.2 while a read slowed 5 times
  (scaled to 2.33 of quiet, FAIL); on GitHub's machines, where two vCPUs share a core, the
  fastest-run ratio read 3.7 to 4.2 while a read slowed 2.4 (a three times heavier read scaled
  to 1.78 and 2.00 of the light one, FAIL). What is left unscaled makes a check stricter, never
  laxer. Known limits (**R-254**): on the owner's Mac no one loop slows as much as every read, so
  a light read scaled back to 1.42 to 2.33 of quiet across the PR's four Mac runs (from 4.6 to 5.1
  as read: 67% to 95% of the load's excess gone); loadclocktest (c) asks for half gone and over
  0.6 of quiet (it first asked within 40% of quiet, which the Mac never met); and the film's face read, mostly ffmpeg on several cores,
  scaled to 0.32 s a frame under eight busy loops against 0.45 quiet (a one-thread clock
  over-scales a many-thread section about 1.4 times;
  Linux and Windows still hold the limit quiet). Running the Mac's parts one at a time was not
  chosen: eight parts in a row is about forty minutes against fourteen.
  Open: **R-253** each Mac part still sizes itself for the whole machine (ffmpeg's threads,
  watchknowntest's lanes), so the Mac's parts take 13 to 20 minutes side by side against 4 to 6
  alone; a part could read its share of the cores (three runners) and the Mac would finish sooner.

### Comfort and the opening's raw numbers (items 3 and 4 of a user's 0.4.0 brief, 2026-12-06)

- ~~**R-210**~~ shipped: loudness and picture comfort on a big screen. `audio` gains
  `ebur128Lufs`, `ebur128LraLu`, `truePeakDbfs` (ffmpeg's EBU R128 meter, from the ebur128 pass
  the platform read already made; measureLoudness now also returns `lra`), `audioShockRatePm`
  (rises of 10 dB or more from one whole second to the next, a minute) and `rmsStdDb`;
  `quality` gains `darkCrushShare` and `highlightBlowoutShare` (samples with mean luma under
  35 or over 235 of 255, every sample, not only the stills) and `contrastRangeMed` (each
  frame's spread of luminance 1% in from each end: the brief's bare YMAX - YMIN reads 255 on a
  flat grey frame with one hot pixel). Weights `audio.shockDb`, `quality.darkMean`,
  `quality.blowMean`, `quality.contrastTail`. A 997 Hz sine at 1/8 reads -21.1 LUFS, true peak
  -18.1, LRA under 1 (watchaudiotest (l)); 20/34/36/240 reads half crushed and a quarter blown
  (watchqualitytest). design.json only: summary.md is unchanged.
- ~~**R-211**~~ shipped: the hook's raw numbers beside its score (not in it): `first2sDbVsBody`,
  `first2sDbVs2To10s`, `audioOnsetSec35` (first 100 ms over `hook.sharpOnsetDb`, -35 dBFS),
  `first3sCuts`, `first3sMotion`, `firstFrameLuma`, `firstFrameContrast`, `firstFrameSat`
  (watchhooktest (d)). Four made clips through main and this branch: only new keys differ,
  every existing value and summary.md byte-identical.
- ~~**R-212**~~ shipped (2026-12-22): a "loudness comfort" line and a "comfort" line under Picture
  quality, on the summary and the report. The numbers always; named past a bar: range over 20 LU,
  peak over -1 dBTP, a rise that lands 6 dB over the clip's usual second (so a talker resuming after
  a pause is not one), a quarter of the samples very dark or near white. A liquid show's black
  ground is not named. The bars are rules of thumb, not fitted: **R-373** hold them to viewers.
- ~~**R-213**~~ shipped (2026-12-22): the pair of seconds slides by a tenth. A 12 dB step at 5.0 s read
  one shock and at 5.5 s none; now one each; 12 dB over four seconds is still none. Made sound only:
  **R-374** a real clip with a known jolt, since the clips we can fetch have no sound.

- ~~**R-198** blind past `--to` on a long video~~ (0.4.0 brief, item 2, the emailed review of
  0.3.9, 2026-12-06): shipped, PR #87. The arc probe (`scripts/watcharc.mjs`, docs/arc.md):
  three windows (0-25 s, 15 s from 48%, 15 s from 85%) each one ffmpeg run of `scdet`,
  `signalstats`, `ebur128` and `silencedetect` at 1.5 frames a second, run side by side;
  design.json `arcProbe` (per-window LUFS, LRA, true peak, silence share, cuts a minute, motion,
  median luma, dark share; the ten drift ratios the review named; flags) and a summary line.
  By itself past 150 s or when the watch stops short of the end; `--probe-arc`,
  `--no-probe-arc`, `watchVideo({ probeArc })`; bars in `weights.arc`. Wall time 0.56 to 1.7 s
  on four real films of 3:30 to 12:14 (Tears of Steel 1080p the longest). Before: a watch to
  2:00 of Tears of Steel said nothing of its last ten minutes; after: middle 11.6 dB quieter,
  late stretch 8 dB quieter, no cuts, a third as bright. watcharctest, 31 checks (a made 200 s
  clip in three acts: 12.0 dB quieter against a known 12, 28.8 cuts a minute against 28.8).
- ~~**R-199**~~ shipped (2026-12-22) for credits that roll: when the late window is about to be named and
  has no cut, `findRoll` asks whether it is words on one flat ground moving up at one speed further
  than the frame is tall; if so the roll's start is found and the window taken before it. A made
  200 s film with credits from 150 s: late window 170 s before, 134.5 s after. On 26 real clips
  one roll found, a true one (LiveMusic_480P-559d), and none false. Open: **R-375** cards that cut or
  fade, and a roll beside a moving picture, stay where they were; Tears of Steel itself could not be
  fetched here, so its own late window is unchecked.

### Weights anyone can change (the owner, 2026-12-05)

"Let's make the weights adaptable by whomever runs reelreader code. That way companies with
internal secret data can adjust things as needed", "throughout the entire code base". One
mechanism, `scripts/watchweights.mjs`: a `weights` section in a named config (`--config`,
`$REELREADER_CONFIG`, `watchVideo(input, { config })`) or `watchVideo(input, { weights })` /
`useWeights()`, one camelCase block per read; deep merge, kinds held, an unknown key fails with
its path; a found config's weights are skipped; a changed run says so in design.json and the
summary. `reelreader weights` prints every default as a config. Every key in `docs/weights.md`.

- ~~**R-150a**~~ shipped: the mechanism, and the sections `audio`, `card` (steps, real-show
  bands, scores), `cuts` (hard and dissolve), `freeze`, `pace`, `repetition`. Defaults byte for
  byte: four runs (a made clip with a dissolve and sound, a silent made clip read as liquid, the
  README's demo, the made clip read liquid at 6/s), 61 output files, 0 differ from main.
  `node scripts/watchweightstest.mjs` (24 checks).
- **R-150b** in two parts. ~~Part one~~ shipped: `camera` (pan, zoom, roll, shake bars, smoothing, the residual and read bars), `scale` (MIN_SCORE, NMS_IOU, the half-a-shot face share, each size's start), `mode` (the three cues, and the one cue a page covers), `quality` (clip levels, blur words), `overall` (the arc's thirds, surges, peak, rest, drift, sync), `story` (cite slack, reach, the look-closer stills), `words` (COMPARE_SPECS steps, the 1.5x and 8% steps) and `shape` (watch.mjs: swells, calm, hues a frame, reorganisations; the words' hue rule follows it). Four runs, 58 files, 0 differ; watchweightstest (h). ~~Part two~~ shipped: `footage` (bars, title cards, overlays), `design` (the words' bands as rising lists, checked; stretched, the lines' angle, the gap steps), `physics` (the rigid turn, the flow words, the steady-turn and drift bars, the gap steps; the block match's bars stay constants) and `structure` (edge profiles, the illustrated index's scales, the cells' words). watchweightstest (i). Defaults byte for byte, and no slower (27.2 s against 27.9 s for the four runs).
- ~~**R-168**~~ shipped (0.3.7): a failed config stuck. ChromaGlass's bump to 0.3.5 found it: `watchVideo(clip, { config })` with a mode of "wet" threw, as it should, then a `compareReads` with no config threw the same error from the words' weights, because the bad file stayed the named config. Now `useConfig()` keeps the config before it when the new one fails to load, and a `watchVideo` that throws resets the config and the program's weights to the usual search. watchweightstest (k): bad mode, bad config weights, bad program weights, a throwing useConfig.
- ~~**R-169**~~ shipped (0.3.7): `defineWeights` threw "defined twice" when a module was loaded twice (ChromaGlass's mutant check imports watchcard.mjs with a `?q` cache-buster). The same defaults and about line under a name already taken are now one section; different ones still throw. watchweightstest (l). Gap found on the way, not done here: ChromaGlass asks for a frame-cadence read (dropped and repeated frames, frame-interval variance at the full frame rate); sampling at 4-10/s cannot see a 16 ms hitch. Its own thread.
- ~~**R-150d**~~ shipped (0.3.5): `words.bands.<key>` (each word's own edges, 45 words, defaults = watch-words.md) and `physics.techniques` (guessTechniques' 20 bars). watchweightstest (j). Proof kept short at the owner's ask: one clip's default run against main. Still open: `overall.still` and `freeze.still` are one floor in two keys; one key read by both would be cleaner.
- ~~**R-150c**~~ shipped: the newer reads, each a section: `compare` (minRef, the 10th/90th
  call-outs), `deadStretches` (DEAD), `ending` (ENDING, plus the 0.5 s and 0.25 s sound tails,
  the seam's 2 steps and the fade's from-levels, which were literals), `faces` (YAW, PITCH_FRONT,
  PITCH, EXPR_MIN_PX, EXPR_MAX), `platform` (the checks' bars: screen and length slack, the
  loudness room and peak bar, the box share, the crowded bar; the platforms' own numbers stay a
  sourced table, R-137), `shots` (beat tol, luck p, the off-beat 0.375, the 3-cut minimum, the
  tempo finder's bars, ACCENT_*, LURCH_*, the palette share) and `text` (TEXT's bars; the decode
  sizes stay constants; `textNow()` is TEXT with the weights in force). The hook was already on
  `hookWeights` (R-150a); watchconfig's `tuned()`/TUNABLE stay exported for 0.3.2 callers,
  unused, to go at 0.4. Defaults byte for byte: four runs, 58 files, 0 differ.
  `node scripts/watchweightstest.mjs` (33 checks, (g) one per new section).
- ~~**R-140**~~ shipped: faces on screen, turned to the camera, and expression (the owner's
  2026-12-05 list, item 6). `scripts/watchfaces.mjs` reads the frames the shot scale read already
  decoded: screen time (each shot's share of frames with a face, weighted by its length),
  turned to the camera from YuNet's five landmarks (nose within 0.2 eye distances of the eyes'
  middle and within 0.17 of the frontal 0.49 down to the mouth line; about 18 degrees), and,
  opt-in with `--expressions`, opencv_zoo's MobileFaceNet expression model (Apache 2.0, 4.8 MB,
  seven expressions, softmax kept) on the largest face aligned to 112x112 by the landmarks.
  The in-repo runner matches onnxruntime's seven outputs within 0.01 on the test portrait; the
  portrait reads happy 1.00 (and mirrored); a made film of close-up, nobody, medium close-up
  reads 67% on screen, 100% of 6 frames turned to the camera, happy in 6 of 6; opening
  towardCamera 2/3 for the hook. About 0.3 s a face for expressions, nothing extra for the rest.
  watchfacestest, 32 new. Gaps: **R-140b** a real head turn graded by hand (only made
  landmarks test the turned-away side; no turned-head photo with a clean licence in testdata
  yet); **R-140c** eye gaze itself needs a larger face crop than 320 high gives (decode the face
  box again at full size); **R-140d** expression on real footage against a hand-labelled set
  (RAF-DB and AffectNet are research-only: eval, never shipped); YuNet's landmarks follow an
  in-frame tilt only in part (0.06 rad for 0.35), so roll is not reported.

### Against a niche (the owner, 2026-12-05: the brainstorm's items 2 to 9, built in parallel)

- ~~**R-130**~~ shipped: niche benchmarks. Nothing said whether a clip's 20 cuts a minute is
  high for its kind: `reelreader benchmark <folder|playlist|list|batch.json> [--name N]` writes
  `benchmark.json` (each reference clip's measures, named by file name only, read at
  `--metrics-only`; any finished `--batch` is already one), and `reelreader compare <clip|batch
  folder> --against <benchmark.json|batch|folder>` writes `compare.md` and `compare.json`: per
  measure (length, pace, average shot, cuts on a beat, tempo, motion, colourfulness, contrast,
  hue spread, swells, frames not repeated, loop score, card score) the clip's value, its
  mid-rank percentile among the n reference clips, their median and middle 80%, and, outside
  that 80%, the side in the measure's own neutral words ("faster cutting"), never "better". A
  clip in the set is left out of its own comparison, by name; under 5 clips a measure gets its
  rank only. `scripts/watchcompare.mjs`; batch rows now carry the repetition read (uniqueShare,
  loopScore). Made clips: five takes cut every 4 s (10.0 cuts a minute each) against one cut
  every second (55.0): pace 100th percentile, average shot 0th, a slow take against the rest
  50th and not called out. watchcomparetest, 20 new (four mutants each turn it red).
- **R-131** a benchmark that ships: build one per YouTube-UGC category (Gaming, Sports, Vlog,
  HowTo, Music video and the rest; CC BY, on the NAS) on the Mac and ship the small
  benchmark.json files, so `--against ugc:vlog` works with no folder of one's own. Only
  licence-clean sets; the eval-only sets (Maxwell, DIVIDE-3k, VADB) are never committed, as
  benchmarks either.
- **R-132** the measures the sibling reads add (hook score, dead stretches, on-screen text, faces
  to camera, platform fit) join `MEASURES` in watchcompare.mjs as they land, one line each; and
  the comparison as a section of the clip's report.html, not only compare.md.
- ~~**R-156**~~ shipped: loops and endings (the 2026-12-05 audience list, item 7). The
  repetition read finds a loop inside a clip; nothing asked whether the clip itself is one turn
  of a loop, or how it ends. `scripts/watchending.mjs` reads, from the same thumbnails, rows and
  8 kHz sound, design.json `ending`: the seam (last sample against the first, in the clip's own
  steps near its ends; seamless at 2 steps or under; the sound's level jump against its own
  50 ms steps), the kind of ending (loop, end card, fade, cut to black, still, abrupt), the
  sound's ending, and the last 15% (1 to 3 s) of motion against the clip's, read before any fade
  or card. Made 6 s clips at 4/s: a sine out-and-back loop 1.21 steps (1.03 at 10/s), a trimmed
  drift 13.2 with a 32 dB level jump, a fade to black, a held card, a drift that slows to a stop
  0.49 "trails off". On ChromaGlass's own films: the landing hero (wide and tall) mix their
  last second into the first picture; judged against the drift's step they read 2.7 steps and
  "end card" (every dissolve sample read as held), now crossfade loops at 1.08 and 1.12. The
  landing films machina and undertow loop at 1.12 and 1.13. Every threshold is a key of `ENDING`, endingRead's second argument, for the shared weights config to override. watchendingtest, 16 new.
  Gaps: **R-157** the live stand-by card (`public/live/standby.mp4`, looped on the stream) jumps
  4.8 steps at its seam: a ChromaGlass fix (re-cut it as a crossfade loop), not reelreader's;
  **R-158** the seam hears level, not a waveform click (needs the full-rate sound); not yet in
  summary.md or the report; a fade that is also the loop's way back (fade out, fade in) reads as
  a loop through black, which is what it is but is not named.

### Platforms

- **47p-6d** native Windows: shipped for the command, the library, the skill zip and the tests
  (scripts/watchtools.mjs; CI job `test-windows`, ffmpeg from Chocolatey), and for
  `reelreader install` and `update` (agy found with `where`, an agy.cmd run through cmd.exe;
  watchinstalltest's stand-in is an agy.cmd there). Not tried: a URL fetch through yt-dlp on
  Windows (CI has no network video), a real Codex or Antigravity on Windows, and the
  Microsoft Store Python. Traps found: npm.cmd started as `"npm"` (quoted, no extension) looks
  for npm-cli.js in the working folder; a child env holding both Path and PATH.
- **R-31** Codex and Antigravity are untried by hand: the install paths and plugin files follow
  their pages as read on 2026-11-28 (Codex `~/.agents/skills`, `.agents/plugins/marketplace.json`;
  Antigravity `.agents/skills`, `agy plugin install`), and the test plays `agy` with a stand-in.
  Run `codex plugin marketplace add jstevoh/reelreader` and `agy plugin install` on a machine
  that has them, watch the test set's cartoon through each, and note what differs. Listing in
  the official Codex and Antigravity marketplaces is a submission (with 47p-6c, the owner's OK).

Later, not now: photosensitivity (flash) screening, real units (mm/s), dance and pose, "what is
in it". The reference library stays private and ships empty.

## Tier 3: shared outward (Hugging Face, omnibrains.org, listings)

What reelreader gives back where others find it: the known-answer clips as a dataset, a demo
Space, a liquids benchmark, the directory and community listings, the site's card.

### Hugging Face

- **R-90 the 18 known-answer clips as a public Hugging Face dataset** (from Fri 2026-12-04). The
  clips of R-82 are made here from nothing, so they are clean to share, and no other tool
  publishes a graded set like it: each clip, its planned answer (`*.key.json`), the script that
  makes it, and a dataset card saying how each answer was planned, what reelreader scores (36 of
  41 right, which 5 it misses and why) and how to grade any tool against it with `reelreader
  agree`. Licence: the repository's MIT, or CC0 for the clips, the owner's pick at publish.
  Needs the owner's hands once: a Hugging Face account or organisation for OmniBrains and a
  write token kept on the Mac (never in the repository; repotest (c)). Publishing is outward and
  public, so it goes only with the owner's OK on the final card. Checks: a script rebuilds every
  clip from the repository and its SHA-256 matches the published file; the card's scores are
  read from watchknowntest's output, not typed.
  **The tool is in (2026-12-05):** `node scripts/watchknowntest.mjs --json g.json && node
  scripts/hfdataset.mjs build out/ --grades g.json [--license cc0-1.0|mit]`, then `verify out/`,
  then `hf upload omnibrains/reelreader-known-answers out/ . --repo-type dataset` on the Mac.
  Only the 18 made clips go: R-78's reel-a and reel-b are cut from YouTube-UGC windows (CC BY,
  other people's footage) and stay out. **Published 2026-12-05** (MIT, the
  owner's pick) under the new `omnibrains` organisation; linked from the README and
  `docs/known-answers.md`. Open: a link from omnibrains.org's reelreader page (the site's own
  project); republish when the reel or its scores change (rebuild, verify, upload on one machine,
  since bytes follow the ffmpeg build).
- **R-95 a free reelreader demo Space**. A Hugging Face Space where a visitor drops in a short
  clip and gets the report back, linked from omnibrains.org's reelreader page. It runs on the
  Space's free CPU (a length cap, about a minute of video, and the plain reads only), or on the
  visitor's own key if a cloud describer is ever offered there; it holds no key of ours and calls
  no endpoint of ours. Uploads are deleted after the report is made, and the page says so. It
  installs the published npm package at a pinned version, so the Space is what users get.
  Needs the owner's OK to publish (with R-90's account). Checks: the Space's report on the test
  set's clip matches a local run of the same version byte for byte in its numbers; a two-minute
  clip is refused with a plain message; repotest (c) still finds no key or hosted proxy URL.
- **R-98 a small public benchmark: do video models' liquids move like real liquids?** Real
  liquid clips (R-97, and ChromaGlass's own filmed ones) beside clips that video models make
  from the same prompts or first frames, scored by reelreader's physics read and R-96's judge;
  the result is a short table per model. Shared with ChromaGlass, which films and judges liquids
  daily. Published under omnibrains.org and as a Hugging Face dataset with R-90's account, only
  with the owner's OK, and with every clip's licence in its row (made clips from a model only
  under that model's terms). Check: the real clips score as real (inside R-97's bands), and a
  clip stretched in time or frozen is caught, so the benchmark is shown to tell them apart before
  any model is ranked.
- Cross-project, ChromaGlass's to plan: **Basic Pitch** (a guitar or piano on the mic played as
  notes, no MIDI) and **The Well** (expert physics simulations as reference answers for its
  checks). Noted here so the two plans do not both take them; if The Well's fluid runs prove
  useful as known answers for the physics read, they join R-97.

### Listings and the site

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
- **R-162** omnibrains.org's sample report rebuilt on 0.3.5 (2026-12-06): the same Apollo 11
  launch (NASA, public domain) with `--cuts transnet --expressions` and a critique (61 cited
  moments, every check passed), and the tool page names the new reads (faces and words, sound
  and beat, opening and ending, platform fit, story and critique). ~~shipped~~ (deployed by hand
  from the owner's Mac). The clip is silent and has no faces or words, so the hook, voice, beat
  and face reads come back empty on it; a NASA clip with mission audio and people would show
  them better. Misses found on the way: R-159, R-160, R-161.
- ~~**R-376**~~ shipped: `compare` places a liquid take among real shows on how it moves.
  Comparing liquid takes with a benchmark of real liquid light shows, `compare` held only an
  edit's measures (pace, shots, beat, motion, colour, loops, the card): two takes that flowed
  nothing alike read the same. The batch row now
  carries the flow read (`physics`: own speed, carried, turnover, whole-picture share, the
  REAL_SHOWS columns) and `MEASURES` adds those, the card's lifetime, detail spectrum, forms,
  form size, coloured share and near-black share. Known answer: blobs drifting ten times
  faster than five references read past the 90th percentile, "faster flow"
  (watchcomparetest (f)). Next: the structure read (cells, borders, speculars, the
  illustrated index) as measures too, once its rows are in the batch.
- ~~**R-194**~~ shipped (this PR): a growing title is one piece. Signatures are compared over the
  ink's extent, and pieces on the same line at the same time are joined. Left open:
  - **R-353** the real clips R-163 and R-173 were written from were not at hand; only made copies of
    their cases pass.
  - **R-354** a live-action trailer's title that grows and glows over smoke is found (it was missed)
    but as three overlapping pieces, and a title card gained a stray "W".
  - **R-355** ~~a caption over heavy grain read as nothing when the one frame picked was an unlucky
    one~~ (shipped, this PR): with Tesseract, a line read as nothing is read again from the mean of
    eight moments. The made caption reads at 8 of 8 noise patterns, from 6; five films with no text
    still read none; a real title a made reel's read had dropped is found. macOS Vision is not given
    the second look, since it did not need it on these clips. On Linux too (Tesseract
    5.3.4, 2026-12-23): 8 of 8, and nothing read in noise alone.
  - ~~**R-356**~~ shipped (2026-12-23): words read on Linux went untested while the owner's Mac was awake,
    because only the Node 20 job, skipped then, had Tesseract. The Node 22 job has it now.
- **R-193** a second sample report on omnibrains.org, from a narrative film with dialogue,
  faces and people moving: Blender's "Tears of Steel" (CC-BY 3.0, credited on the page) with a
  whisper.cpp transcript and a critique (142 cited moments, every check passed). ~~shipped~~
  on 0.3.6 (deployed by hand from the owner's Mac); rebuild on the next release. Misses found on
  the way: R-187 to R-192.
- **R-32** omnibrains.org's card is deployed by hand from the owner's Mac; its download links
  point at `releases/latest`, so they follow each release, but its version line does not. A
  release step that redeploys it (or a card that reads the version from npm) would close that.
- **R-5** icon: shipped (`.claude-plugin/icon.png`, a film strip with a slit-scan and two cuts,
  1024 px). The directory takes the listing icon once, at first save. The Codex and Antigravity
  plugin files use it as their logo (R-30).
  Replaced 2026-11-29 by a reel in the OmniBrains logo's family (R-88, `docs/brand/`); the
  directory has the new icon uploaded, waiting for its review.
  The directory edition also names its support, documentation and privacy links.

## Shipped, kept for the record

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
- ~~**R-16**~~ shipped (#15): the structure read named cells on footage with none. A frame is
  now a tiling only where its walls are under half a cell thick and, with fewer than 8 whole
  cells, its junction angles sit within 25° of 120°; the summary says "no cell structure" where
  most stills are not, and leaves out the borders, colour-by-structure and satellites lines.
  Made foams read 0.05 to 0.24 of a cell (angles 2° to 17° off, down to 3 whole cells), all still
  tilings. `general-film.mp4` read "5 whole cells", "8 junctions, 32° from 120°" in 0.2.0; it
  reads 9 regions with "borders" 1.26 of a region, 24° off, 0 of 6 stills a tiling (alone), and 4
  regions, 1.09, 0 of 5 (in `watch.mjs`). A drawn meadow read 38 cells, now none (0.83).
  `good-take.mp4` (the liquid dish) read 5 cells too, borders 1.99 of a cell: also no tiling now.
- ~~**R-11 shot scale**~~: shipped as `scripts/watchscale.mjs` (option (b), the owner's call
  2026-11-28). What is still open on it:
  - **R-11b long against empty.** Decoded at 320 high the detector finds faces down to about
    6% of the frame's height, so a long shot (face under 5%) reads "no face", wide all the
    same but not told from a shot with no one in it. Decoding at 448 finds 4% for 1.8 times
    the time; a person detector would see a body where the face is too small.
  - **R-11c faces that are not people.** On the test set's animated short the rabbit's face,
    filling the frame at the end of shot 3, read as a close-up (face 53%), and shot 2, a medium
    close shot of the same face, read no face. YuNet is trained on people; an animal or a drawn
    face is found when it looks like one. The skill says so; a check on real narrative footage
    with people (R-14) is what would measure the read's agreement with a graded shot list.
  - **R-11d speed.** About 0.3 s a frame, three frames a shot: a 60-shot film adds about a
    minute. Worker threads over the shots would divide it by the cores.

## Failed

Add each approach that did not work, with why, so it is not retried.

- 0.2.1's release run, 2026-11-28: the version PR (#6) merged green beside #12 (Codex and
  Antigravity files), each green alone; together `.codex-plugin/` and `.antigravity-plugin/`
  still said 0.2.0 and the release's repotest (b) stopped it before npm. GitHub merges a PR
  whose branch is behind main when nothing conflicts, so a version PR merges main and reruns
  `node scripts/agentfiles.mjs` just before its merge, or the next release run catches it.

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
- **R-9 the shake's trend as a moving average**: a pan that starts and stops has two corners
  in its path, a moving average cuts them, and the made still-pan-still shot read a shake of
  0.44% of the width (over the 0.25 bar: handheld, wrongly). A running median follows the
  corners (0.000). Pairs one sample apart at 10 samples a second read a made 8%/s pan as 7.4
  and a 6%/s push as 0.040 (sub-pixel pull); a quarter second apart, 8.1 and 0.060.
- **R-8 sections by binary segmentation** (split where a t between the two sides is largest,
  then split each side): on three made sections, quick, slow, quick, no single split leaves one
  side all of one pace, so the best t was 3.9 and nothing split. Replaced by the best-fitting
  runs by dynamic programming with a penalty, which splits them exactly at every penalty tried.
  Welch's t on four alike shots also split films with no sections at their edges (3 of 50).

- R-82, the known-answer reel's first made worlds, 2026-11-29: each read right or wrong for the
  world's sake, not the read's. Soft discs alone (no edge finer than a disc) made every focus
  read soft, so a focus pull's re-blur ratio fell (0.46 to 0.37) as the blur grew; discs on flat
  grey with no large forms made two pictures alike in a 32×18 thumbnail, so a 1 s dissolve was
  never a candidate. The world now has large forms, surface texture at 4 to 16 px and one- and
  two-pixel strokes. And one renderer bug read as a reelreader miss: the frame buffer was reused
  while ffmpeg's pipe still held it, so every queued frame became the last one drawn, a held
  shot read as a title card and its cuts vanished. Check the footage itself (the test's (c))
  before blaming a read.
