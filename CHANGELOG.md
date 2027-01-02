# Changelog

## Unreleased

- Advanced mode (PLAN R-62, R-63): `reelreader --advanced <clip>` runs every describer
  connected on the machine and writes `describe.json` beside the watch, with an "Advanced
  reads" section in `summary.md`; `reelreader advanced --check` lists them and how to connect
  the rest. `sound` (YAMNet, Apache-2.0, fetched once and checked like the face model) names
  what is heard every 0.48 s, its scores within 0.0002 of TensorFlow's; `speech` reads what is
  said word by word through whisper.cpp when installed (0.0% word error on a 38-word spoken
  script on an M4 Mac), each word placed by the model's own alignment. Answers are cached per shot: a second run makes no model calls. Keys
  for future cloud describers come only from the environment or the macOS Keychain. New
  modules `scripts/watchdescribe.mjs`, `watchsound.mjs`, `watchspeech.mjs`; `watchVideo`
  takes `advanced: true` and its result carries `describe`. No export changed.
  `--batch` passes it on. A clip with no sound, or a silent one, is said to have none and no
  model runs on it.

## 0.11.0 (2026-12-26)

**Bubbles and drops, one by one** (PLAN R-410). `reelreader bubbles <clip> [<show> …] [--no-track]
[--from S] [--to S] [--json] [--out DIR]`, new module `scripts/watchbubbles.mjs`, weights section
`bubbles`. The bubbles of a drawn light show read as distracting, and nothing here could say how a
real dish's differ. It finds every body with a closed round outline at the file's own pixels, in
light and in colour, and gives each one's width, rim (width, and light against what is round it),
middle, white disc and glint; how much of the dish they cover and the spread of sizes; how each
moves, and the kicks that throw them all at once; how many appear, join and pop, with those it
could not tell counted apart; and `pull`, how much of the picture's contrast they hold over their
size. With shows after the clip it says where the clip's are far from theirs. `--out` writes every
body and event as `bubbles.json` and a picture of each file with what was found drawn on it. On
seven clips of real dishes and seven of a drawn one: [docs/bubbles.md](docs/bubbles.md).

## 0.10.0 (2026-12-24)

**Whether the picture answers the sound's hits** (PLAN R-400). New module `scripts/watchhits.mjs`,
weights section `hits`, `--no-hits` (library option `hits: false`). A person judging light-show
films made to songs kept giving one reason for a loss, "not reactive to the music", and no read
could say it: the sync line compares whole sections four times a second, and the beat sync asks
whether cuts and jumps sit on a steady beat's grid. This one takes each sharp rise in the sound
(no beat needed), reads every frame of the picture small and grey, and sets its biggest step in
the 0.12 s after the hit against its biggest in the 0.12 s before. The summary gains a line,
`design.json` gains `hits` (`answered` of `of` with `p`, `lift`, `size` in % of the picture's
light, `lagMs`, a `verdict` of none, faint, clear, strong, light or late, and the same count for
the whole picture's `light` and for `bass` and `bright` hits alone), the report gains a section
when there are hits to count, and a duel's reads gain `hitLift` and `hitSize`. It costs one more
decode of every frame of the first minute, about five seconds for a 40 s film at 1080p60, and
nothing when the sound has fewer than eight hits. Checked on films with a known answer and on a
person's own judgements: [docs/hits.md](docs/hits.md).

**Beside a real show** (PLAN R-394). New command `reelreader beside <clip> <show> [<show> …] [--json]
[--out <file.json>]` and module `scripts/watchbeside.mjs` (`besideRead`, `besideFrame`, `besideOf`,
`besideCompare`, weights section `beside`). It sets one clip's colour and detail beside another's
and says where it falls short, with both numbers: tonal range ("washed out beside it"), strength of
colour, how many hues, contrast between neighbouring areas, how much of the frame is coloured; fine
detail that holds from frame to frame, how much of the frame has it, and edge width. A plain
measured read, fitted to no one's picks. On six pairs that two people judged it falls short on
colour in the three both gave to the real show and on detail in the two of those where detail was
a reason, with one miss: `docs/beside.md`. Nothing existing changes.

## 0.9.0 (2026-12-23)

About forty known misreads fixed at once, and batches and comparisons that use more than one core.
No existing argument changed, but some default readings do: each says so below.

**Shot sizes** (PLAN R-46, R-47, R-188, R-251). A shot with no face found is "unknown" and left out of
the close, medium and wide shares; it used to count as wide. A shot that moves in is shared between
its sizes by time, and says "goes from full to close-up". A 2.39:1 frame no longer reads a step too
close. Someone turned away for part of a shot is found again. A shot sized
from a body counts by its time too.

**Freezes and overlays** (R-86, R-23, R-176, 47p-5e). A freeze that spans a key frame is found. Raised
black before a title is not a freeze. A long freeze no longer pulls the palette toward its one frame.
The rim of a round or inset picture is no longer masked as a still overlay.

**A broken file's error** (PLAN R-391) quotes ffmpeg in whole lines and without its memory addresses,
so the same file gives the same error every time.

**Silent clips** (R-73). A silent or near-silent track reads "no sound" once: `audio` is null, the
result gains `silentTrack`, and it no longer lowers the hook score or fails a platform's loudness.

**Overall and best moment** (R-49, R-180). They no longer contradict each other, a dip in the light is
not called a darkening, and the best moment is not taken from a stretch weaker than the clip's average.

**Liquid or general** (47p-3b, R-22, 47q-4, 47x-17). `"mode": "liquid"` or `"general"` in a clip's
`<clip>.info.json` settles it for that clip. A show's few splices (up to 4 a minute) or a turned dish no
longer make it read general. A turn that speeds up, slows, stops or reverses is named with its times
(`physics.turns`; `physics.turn` is then null) and taken out of the flow numbers, and the summary says
when the dish and not the camera was turned. Two takes that only slide no longer compare as a change
of flow. A liquid read warns when most of the frame never moves.

**Structure read** (R-75, R-50 to R-54, R-61, R-19, 47q-2, R-18). Thick bright rims on black read as dark
field. Colour fringe is read only on edges that could show a lens, and says whether it is a lens,
planes out of register or compression. Specks and highlights are printed per megapixel too, and a
two-pixel highlight counts once. `--work-width PX` reads a still wider than 640. A round dish in a black
frame is found and read inside its rim. Packed discs read as round forms. New: a dynamic-range line,
and a still's file facts (bit depth, profile, HDR), in the new module `scripts/watchcontainer.mjs`.

**Platform fit, frame cadence and comfort on the report** (R-159, R-167, R-212, R-213, R-136, R-189).
report.html gains both sections. On-screen words and the main face are held against each app's safe
zones. A film at a cinema shape and full width fits YouTube. Loudness jumps are found wherever they
land in a second, and loudness and picture comfort have a line each.

**Dropped frames** (R-195, R-196, R-167). A missed refresh in a variable-rate take counts once, not as a
gap and a skip. The recorder's start is not a gap (`startGapMs`). A stop in slow motion is a `hold`.

**Story, script and arc** (R-187, R-71, R-191, R-192, R-199). Story sheets take their three pictures from
the film's own frames. The brief marks what to check by eye. A transcript's looped or held line is
flagged. The arc's late window moves in front of rolling end credits.

**Picture faults** (R-179). Tape lines are named in the Footage section.

**Side by side** (R-116, R-117). `--batch --jobs N` reads clips in parallel: three clips in 30 s for 63 s.
`--before/--after` reads both clips at once where there are two cores and 6 GB (`--jobs 1` for in turn),
and the same file given twice is read once.

**Config and data** (R-124, R-81, 47p-5i). `"cuts": "transnet"` in a named config keeps TransNet V2 on, and
`--batch` now passes `--cuts` on. design.json says how sure each face and shot size is (`faceScore`,
`scaleMargin`). Repeated words in rating notes are themes in any language, and the config's `faults` adds
your own words.

**Rating and duel pages** (R-21). A mark tapped while a note is being typed is kept.

- `compare` and `benchmark` read how a liquid moves (PLAN R-376). A batch row carries the flow
  read (`physics`: own speed, carried, turnover, whole-picture share; new export `physicsRow`
  in watchbatch.mjs), and the comparison adds ten measures: those four, form lifetime, the
  detail spectrum, forms a frame, form size, the coloured share and the near-black share.
  Additive: old benchmarks lack the new measures and simply skip them.

**No machine's folder in the code** (PLAN R-390): `reelreader fetch` told a Homebrew yt-dlp by the name
of Homebrew's folder, which a project that scans its tools for baked-in paths refuses. It now goes by
the Cellar every Homebrew has. The advice it gives is the same.

**A plate moved by hand** (PLAN R-304, `scripts/watchhand.mjs`): when the whole picture glides, the
camera line now says the plate likely moved if a fixed light, a fixed border or the liquid's own
carry-on shows it, and otherwise says it cannot tell and why. It never claims the camera moved, since
the picture cannot prove that. Kept in `design.json` as `movement.mover`. New weights section `hand`.

**Focus layers that count depth** (PLAN 47q-3): the structure read measures blur at each edge, so a
sharp layer in front of a blurred one reads as two layers, and soft forms, shaded drops and grain on
one plane read as one. Several stills are read one at a time, so two shots of different sharpness are
no longer taken for two depths. A real film of glitter over streaks still reads one (PLAN R-332).

**Chapters see form** (PLAN R-325): the slow-changes read follows a sixth measure, how large the
shapes on screen are, so fine beads giving way to one large pool in the same colours is a new chapter
and says so. Rows gain `form` (% of the width, null when there is too little contrast); new weights
`slow.steps.form`, `slow.form.minContrast` and `slow.chapter.formWeight`.

**Small arrivals** (PLAN R-328, `scripts/watcharrive.mjs`): a colour that comes from nothing and
stays, down to about 0.3% of the frame, is said with its time, colour, size and place, and kept in
`design.json` as `arrivals`. New weights section `arrive`.

**Faults of a liquid render** (PLAN R-320, `scripts/watchplate.mjs`): three more faults are named in
the summary when they are there, and kept in `design.json` as `plate`: a **halo** (a ring of one
width round nearly every form), a **seam** (a straight line that holds its place while the picture
moves through it, or a mirror join) and a **shake** (the whole picture jittering, with its size and
rate). Bubbles drawn as rings, letterbox bars, captions, a film's printed frame edge, a glide and a
lamp's flicker are not faults and are not called one. New weights section `plate`.

**People with no face showing** (PLAN R-160, new module `scripts/watchpeople.mjs`): someone seen
from behind no longer reads as "no one in it". A small body detector (NanoDet, Apache 2.0, 3.8 MB,
fetched once) looks at the frames where no face is found. New `people` line in the summary, `people`
beside the scale read in the numbers, and shots sized "from a body, no face showing". Not run on
liquid footage. New weights section `people`; `REELREADER_PEOPLE_MODEL` for an offline copy. The
hook's score does not change.

**Focus pulls and racks** (PLAN R-85, new module `scripts/watchfocus.mjs`): the summary's picture
quality now says when focus is pulled off, pulled in or racked, with the times and how far the blur
moved. `focus` and `quality.blurTrend` in design.json, new weights section `focus`. A picture with
only soft edges can hide a pull, so "no pull or rack found" is not proof of none.

**Cuts and dissolves** (PLAN R-82, R-84, R-125, docs/agreement.md): the default reader finds cuts into
a fast shot, cuts to and from black, and most dissolves, moving shots included: 84 of 94 joins on
two made reels, from 65. Shot counts and lengths can change on a clip read before. New keys in
`weights.cuts`; `--cuts transnet` is unchanged.

**What moved, the camera or the picture** (PLAN R-48, R-174): each shot in the camera read says what
its motion came from, and how sure it is. A large moving subject reads "subject motion", a phone
recording "scrolling screen", a wipe or a growing title "graphics moving"; a view under still
panels says it "may be a game's view". New `source` and `trust` for each shot, `nonCamera` and
`unsure` counts. Shots that are not the camera's no longer count toward "shots move".

**Voices under music** (PLAN R-178): speech is heard under a score far more often, and plain speech for
more of its length. `speechActiveShare` rises on most clips with talk, and `firstSpeechSec` can move
earlier. New keys in `weights.audio`. An hour of sound takes about 17 s to read, from 2.

**Titles read whole** (PLAN R-194, R-173, R-163): a growing or fading title is one piece with its full
words, where it was split into many. Coloured text as bright as its ground, soft white on dark,
outlined letters and big outlined clocks are found. A text reader that does not answer is reported
("the reader did not answer") and tried again, where every title was dropped without a word. With
Tesseract, a line one frame reads nothing in is read again from the mean of eight moments, so a
caption over heavy grain no longer depends on which frame was picked.

## 0.8.0 (2026-12-22)

Four reads of what makes moving liquid worth watching or spoils it, duels on five points, and
fetching that says why it failed. No existing argument changed.

**Fetching that says why** (PLAN R-312, docs/fetching.md). New module `scripts/watchfetch.mjs`, new
command `reelreader fetch <links, list.txt or playlist> --out DIR`, and `reelreader fetch --check`.
A failed link is now named from everything yt-dlp said, warnings included, with the command that
fixes it: a stale yt-dlp used to surface as "Requested format is not available", as if the video
were at fault. A dropped connection or a 403 is tried once more. YouTube links are 20 seconds
apart, `--batch` included, and once YouTube asks this machine to stop, the run's other YouTube
links are left alone. The pip line is now `"yt-dlp[default]"`, which brings the solver YouTube needs.

`reelreader taste` (PLAN R-301, docs/taste.md): a small model of one person's picks. It learns
from their duels, guesses a new round before they see it, and names the pairs it would learn the
most from. New module `scripts/watchtaste.mjs`, new weights section `taste`; `duel` takes
`--plan pairs.json`. It says every time how it did on entries it had not seen judged. On the one
person tried so far that is a coin's score, so it is not for sorting anything yet.

**Duels on five points** (PLAN R-308, docs/duels.md): each pair is answered from 1, A by a lot, to 5,
B by a lot, with 3 for no preference, in place of "A wins", "B wins" and "Can't choose". Picks gain
`strength` (1 to 5) and keep `win`, so older rounds still score and score alike. "What decided it?"
takes one reason, not several, or "other" and a line in the person's own words (`note`). The standing says how strong the picks were, and how far a pair shown
twice moved, a move to no preference included (R-307).

**Views** (PLAN R-309, docs/duels.md): `duel` and `taste` take `--views views.json`, a word for each
clip or entry (macro, wide). Clips of two views are never paired, a plan that pairs them is refused,
and the taste model does not learn from picks across them. Without the file nothing changes.

**Texture** (PLAN R-315). New module `scripts/watchtexture.mjs`, weights section `texture`,
design.json `texture` and a line beside the design read: how much of the lit picture has fine
detail that stays from frame to frame, lines or grain, and how fine. About 3 s a clip on a cloud
core; `--no-texture` (`texture: false`) skips it. `duel --reads` and a batch's rows now carry these
three reads too (R-316), so a round says which of them its winners have more of.

**Waves** (PLAN R-317). New module `scripts/watchwaves.mjs`, weights section `waves`, design.json
`waves` and a line with the movement read: whether places in the frame speed up and slow down as they
move, and how far they rock back. About 5 s for each of up to three stretches on a cloud core, so
only on footage read as liquid; `--waves` or `--no-waves` (`waves: true` or `false`) says otherwise.

**Kinds of movement at once** (PLAN R-314). New module `scripts/watchkinds.mjs`, weights section
`kinds`, design.json `movement.kinds` and a line in the summary and report: how much of the frame
is sliding, turning, spreading, stretching, breaking up or still, how many of those run at once, and
whether the regions head the same way at the same speed.

**Blinking detail** (PLAN R-318). New module `scripts/watchblink.mjs`, weights section `blink`,
design.json `blink`, a summary line, and a report section when something is found: rims, thin lines
and small spots that go light and dark in step, one to five times a second, while the picture's
light holds steady. It reads up to three stretches of 8 s at 30 pictures a second, 1.6 s each on a
cloud core. `--no-blink` (`blink: false`) skips it.

## 0.7.0 (2026-12-22)

Two pieces: an autorater that says why a clip lost, and a read of how the liquid moves.

**The autorater** (PLAN R-290, docs/duels.md). New module `scripts/watchjudge.mjs`. No existing
argument changed; a model judge's `screens` in `standing.json` is stricter (below).

- **`duel --judge claude | ollama:MODEL | "COMMAND"`**: a model answers the round's pairs from
  pictures with no names, each asked twice with the sides swapped; a clip must win both ways or
  it is a tie. It runs on your own account or machine. Works on a new round or one already made,
  carries on where it stopped, and writes `autorating.md` and `.json`, never mixed with people's.
- **`--taste FOLDER`** shows the judge what you liked and passed over, from a round with your
  picks or clips with your ratings, never the pair's own entries. Between two versions it matched
  one person on 16 of 22 pairs; without, on 11 of 24. On a new round it took the bar's clip every
  time, which matches as often as that rule does and no more: a lead, not yet proof.
- **When a model may sort versions is stricter**: only pairs of two versions count toward the 20,
  and the pairs with the bar are printed apart, beside what "always the bar" would match.
- **The losses**: every standing now lists what each clip lost to and the reason, with the judge's
  account and a time to look at.
- **`--reads`** measures a round's clips, so a loss says where the winner measured differently and
  the standing says what winners have more of, each with how often shuffled picks do as well.

**The movement read** (PLAN R-300): how the liquid flows, whether the camera or the liquid is moving,
and how often something new appears. New module `scripts/watchmovement.mjs`, new `design.json` key
`movement`, new weights section `movement`, four lines in the summary and a section in the report.
`physicsSummary` and `cameraTrack` take an optional `onField`, given each pair's vectors; nothing
else changed.

- **How it flows**: speed, the share of the frame seen to move, swirl, one way or many, how long a
  current stands, and how far its pace rises and falls. Vectors their neighbours contradict are
  dropped first, and the share that could be followed is given: on two real shows with a
  flickering lamp it is 4 and 6%, and the line says to take the rest as a hint.
- **Camera or liquid**: the camera gets the motion only when most of the frame obeys one slide,
  zoom and turn. A made pan of 5% of the width a second reads 5.00, with 0.07 left for the liquid.
- **Something new**: a patch unlike anything near it in the ten seconds before, with arrivals at a
  cut counted apart. Dye opening at 0:12 is one arrival; a travelling disc, a pumping lamp and a
  disc that keeps coming back are none.

## 0.6.1 (2026-12-22)

The slow-change read, after six real light shows and two software takes were read whole and its
claims checked against the frames (PLAN R-281). `slow` gains `replays`; no key changed meaning.

- **Plays again**: a stretch of 40 s or more that comes back later in the film, found from when
  the light and the motion change, so a second pass that is flipped or recoloured still counts.
  One of the shows runs its reel twice and nothing said so. In three hours of public clips laid
  end to end at random it named one stretch, and that one was the same clip come round again.
  Read again, that show's second pass is found 211.5 s after its first. `slow.replayable` says how
  much of a film stirs enough for this to be told.
- A chapter takes an earlier letter only within 0.85 of a step of it (new weight
  `slow.chapter.home`; it was 1.5): a green look had taken an orange one's.
- A fade of a second or two is no longer said to be a cut.
- A drift's light and colour stay between 0 and 1 (one read "-4% of the frame").

## 0.6.0 (2026-12-22)

Slow changes and chapters: what moves over seconds and minutes, beside what moves between frames
(PLAN R-275, docs/slow.md). New module `scripts/watchslow.mjs`, new `design.json` key `slow`, new
weights section `slow`; `story.json` gains `chapters` and `slowLines`. Nothing else changed.

- **Speeds of change**: whether light, colour, hue, motion and sound each move mostly within 2 s
  or over more than 10 s.
- **Slow cycles**: a measure that swings round at an even period, as under an LFO, with its
  period, how regular it is and when it runs. Put on real footage with ffmpeg, light on a 9 s
  sine read 9.1 s, on 25 s 25.0 s, saturation on 12 s 12.0 s. None read in 112 public clips.
- **Drifts**: what goes steadily one way, hue included, which may go right round.
- **Chapters**: where the look changes and stays changed, with no need of cuts or words, and
  what changed at each. A look that comes back keeps its letter, so a show that leaves and
  returns reads A B A. A made one-take clip of warm, cool and warm dye, which the pace read had
  no sections for, reads A B A with its changes within a second of where they were made.
- The report has the section with its curves, and the story brief hands the chapters to whoever
  writes the critique.

## 0.5.0 (2026-12-22)

Blind side-by-side duels (PLAN R-270). New command `reelreader duel`, new weights section
`duel`; no existing flag, export or design.json key changed.

- `reelreader duel <contenders> --bar <reference clips>` writes `duels.html`, a page that shows
  two unnamed clips at a time (same length, both at -16 LUFS), asks which one you would stop and
  watch, whether either wowed you, and why. `duel --score picks.json` prints the standing: the
  bar win rate, the wow rate, each entry's place with a 90% range, what the bar wins on, and with
  `--champion` whether a challenger replaces it. `--picks` makes the next round from what is
  still unsettled; `--mute` asks about the picture alone.
- On made judges with a known taste: the true bar win rate falls inside the printed 90% range in
  51 of 60 rounds of 40 picks; a challenger no better than the champion is let in 10% of the
  time, one picked three times in four 80% of the time over 16 direct picks.
- A model judge can answer from picture sheets. Its agreement with people is printed; its picks
  never enter the standing.

## 0.4.2 (2026-12-21)

The mode read's light cue gets a second way through, for one take only (PLAN 47x-16e). New
weight `mode.minFilledColourfulness` (default 68) and export `MIN_FILLED_COLOURFULNESS`; no
design.json key changed.

- Seven of the thirteen real shows in the calibration failed the light cue: filmed close, the
  projection fills the frame, so under 10% of it is near black, while the cue asked for a dark
  ground. Colour statistics and a chromatic-edge read did not separate those shows from Big Buck
  Bunny (black .02/.07, colourfulness 59); only the cut rate did. So light now also passes when
  the clip is one take (at most 2 cuts a minute, the take cue's own bar) and its colourfulness is
  at least 68, above Big Buck Bunny's 59 and below the dim shows' lowest, 70. At 65, the first
  bar tried, one of 195 clips of everyday footage (hands making a bracelet, one take,
  colourfulness 67.1) read as liquid; at 68 none does.
- On the thirteen real shows, light now passes on 12 (was 6) and liquid reads on 6 (was 3).
  The one still failing, a one-hour analog visuals film, cuts 2.2 times a minute at colourfulness 54.
- General films keep failing at least two cues. New test `scripts/watchmodetest.mjs`.

## 0.4.1 (2026-12-20)

The report card's real-show calibration (PLAN 47x-16). No API, flag or design.json key changed.

- `REAL_SHOW_CARDS` grows from three rows to thirteen: ten more real optical liquid light shows
  (overhead oil and dye, a resin show, a bubble wheel, a clock glass on an overhead projector),
  watched at 4 samples/s for up to 3 minutes and chosen in search order by rules fixed before
  any card was read (a span may not open with more than 30 s of still liquid). With three rows a band was too narrow to hold its own members: scored
  leave-one-out, Bill Ham's sample fell to Intensity 5.8 and Restraint 5.3, the 1968 Fillmore
  East film to Intensity 5.6, and Liquid Loops to Unity 5.1 and Surprise 5.5. With thirteen,
  every row grades 5 to 7 canons, the lowest at 6.5, so a real show scored against the others
  now reads as a real show. `reportCard` scores against the wider bands by default, so a film's
  card can move by a few tenths on any canon.
- A band is now the 10th to 90th percentile of the calibration rows, not their whole range
  (47x-16d). With thirteen rows the range was set by the one most unusual show on each measure:
  a washed grey test clip scored Intensity 5.2 inside it, and a slow two-hue clip tied a fast
  dense one on Restraint. With the percentile band the grey clip reads 2.7 and the two clips sit
  1.5 apart, and leave-one-out still passes on every row (lowest 6.4). The rule was chosen after
  those failures were seen. The same rule applies to a fit's own rows. New exports `bandOf`,
  `quantile`, `BAND_LOW_PCT`, `BAND_HIGH_PCT`.

## 0.4.0 (2026-12-06)

The arc probe, the last piece of the 0.4.0 brief from a user's stress test of 0.3.9 (the rest
went out in 0.3.11, below). Additive: no design.json key changed, no new dependency.

- The arc probe (PLAN R-198): three short windows across the whole file (0-25 s, 15 s from 48%,
  15 s from 85%), run side by side in about a second, so a long video watched only to `--to`
  still reports how its middle and late stretch differ from the opening. Additive
  design.json `arcProbe` (per-window LUFS, LRA, true peak, silence, cuts a minute, motion,
  median luma, dark share, ten drift ratios, flags) and an "arc" summary line. On by itself past
  150 s or when the watch stops short of the end; `--probe-arc`, `--no-probe-arc`,
  `watchVideo({ probeArc })`; new weights section `arc`; new module `scripts/watcharc.mjs`.

## 0.3.11 (2026-12-06)

Faces turned away are found (PLAN R-186). Additive; a new weights section, no default read removed.

- Where YuNet finds no face, a second small face model (Ultra-Light-Fast-Generic-Face-Detector
  RFB-640, MIT, 1.6 MB, fetched once and checked by SHA-256 like YuNet; offline,
  `REELREADER_PROFILE_MODEL`) looks for a face in profile. It runs only in shots that can hold a
  person, and a find counts only beside another face in such a shot, so a fold of dye on liquid
  footage is not a face. A phone selfie that turns to a laptop read faces 36% of the time, now
  57% (the true 55%); the faces line says how many were found turned away, and they count as not
  turned to the camera. New weights section `profile` (`on`, `minScore`, `nmsIou`, `scale`);
  `profile.on: false` is the old read. The liquid-or-general face veto stays YuNet's.
- The in-repo ONNX runner runs dilated Conv, BatchNormalization, Shape, Gather, Unsqueeze,
  Concat, Slice, Softmax, Exp and Add/Sub/Mul/Div with one number. New module
  `scripts/watchprofile.mjs` (`detectProfiles`, `anchors`, `confirmProfiles`, `profilePass`,
  `loadProfile`, `PROFILE_MODEL`); `scaleRead` takes `profile`.

Also in this release, merged to main while it waited for CI (PRs #85, #86, #88). All additive.

- The script's arc from subtitles (PLAN R-240, #86):
  - design.json `subtitles` (`source`, `arc`) and a summary line "script" when `--subs` is given or
    an .srt/.vtt sits beside the clip: `totalWpm`, `q1Ttr`..`q4Ttr`, `midVsEarlyTtrRatio`,
    `lateVsEarlyTtrRatio`, `q2NewVocabRate`, `lateNewVocabRate`, `q1Q4CallbackRate`,
    `signpostRatePer1k`, `fillerRatePer1k`, `introFluffHits` (and `introFluff`, `words`, `cues`,
    `firstWordSec`, `wordsPerQuarter`, `quarterStartSec`, `droppedRepeats`, `durationSec`). Read
    over the whole subtitle file, not only the watched span. Plain JavaScript, no dependency.
    Without subtitles nothing is added. Its bars are the config's `weights.script`.
  - New module `scripts/watchscript.mjs` (`scriptArc`, `subtitlesRead`, `scriptLines`,
    `scriptWeights`, `spokenText`, `wordsOf`, `contentKey`, `dropRepeats`, `STOP`), and its known
    answers in `scripts/watchscripttest.mjs`. The library's result carries `subtitles`.
- Comfort on a big screen and the opening's raw numbers (PLAN R-210, R-211, #85), design.json
  only: `audio` gains `ebur128Lufs`, `ebur128LraLu`, `truePeakDbfs`, `audioShockRatePm`,
  `rmsStdDb`; `quality` gains `darkCrushShare`, `highlightBlowoutShare`, `contrastRangeMed`;
  `hook` gains `first2sDbVsBody`, `first2sDbVs2To10s`, `audioOnsetSec35`, `first3sCuts`,
  `first3sMotion`, `firstFrameLuma`, `firstFrameContrast`, `firstFrameSat` (not in the score).
  New weights `audio.shockDb`, `quality.darkMean`, `quality.blowMean`, `quality.contrastTail`,
  `hook.sharpOnsetDb`.
- The structure read about 25 times faster on dense specks (PLAN R-220, #88): 15,000 specks
  2.9 s to 0.11 s, the same answer speck for speck. `--no-structure` (and skipped by default
  under `--general --metrics-only`), `--cadence-max-sec S`, `--ffmpeg-threads N`; the batch
  passes them on. New exports `suppressSpecks`, `speckNeighbours`, `threadArgs`.

## 0.3.10 (2026-12-06)

Three more of the varied-clip misses. Additive; new weights keys, no default read removed.

- Words on screen half the time or more read the clip as general footage, as faces do
  (`mode.maxTextShare`, PLAN R-185): a card, a page or a lyric video is not a light show. The
  on-screen text read now runs before the liquid-or-general read; the mode line says
  "words on screen N% of the time" and design.json's mode carries `text`.
- A squeeze, a picture shrinking into a box or growing out of one, is named and left out of the
  camera's moves (`camera.squeezeMin`, `squeezeOff`, `squeezeShare`, PLAN R-182). A lecture's
  camera picture squeezed into a box at the bottom right read "pan left and tilt up and pull out
  and roll"; it now reads "squeeze into a box at the bottom right", with a "squeezes" summary
  line and design.json `camera.squeezes`. Six other clips, handheld and game footage among them,
  read none. New export `fixedPoint`.
- A voice under a held score is heard (`audio.holdSec`, part of PLAN R-178): the speech band's
  level above each bin's own floor over 1.5 s is tested for the syllable swing as well as the
  band's own level. A made voice under a chord at its own level read 0% voice, now 79%; three
  films without dialogue read about as before (3.5 to 3.7%, 2.6 to 3.0%, 0%).

## 0.3.9 (2026-12-06)

On-screen text holds a big growing title on every platform (part of PLAN R-173). No default
read removed.

- Lines of big bold letters are looked for again at half the size (`text.coarse`, on by
  default). Six cells tall, such letters fail the per-cell edge test in patches: a made title
  growing to 130% lost whole samples, read "up 58%" of its 67% with Linux's ffmpeg and 50% with
  the Mac's, and failed main's Mac CI. A half-size line is kept only where it holds every
  full-size line it touches and is wider, so captions keep their own boxes, and busy pictures
  are not looked at again.
- A new piece that follows another in the same place (over half the same box, a line 20 cells
  wide or more, not cut by the frame's edge, at most one sample missed between) counts toward
  `text.minSeen` with the run before it, and starts where it ended. The growing title, drawn
  with five different ffmpeg scalers, read 37% to 67% before and 67% on all five after;
  watchtexttest (j) checks it with the nearest-pixel scaler too.

## 0.3.8 (2026-12-06)

Fixes for the misses a test on 23 varied clips found in 0.3.5 (PLAN R-170 to R-184). Nothing
removed; new weights keys have the old behaviour's neighbours as defaults. #75, #76 and #77 first
shipped in 0.3.7 without notes; they are written up here.

### Speed and wording (#75, first shipped in 0.3.7)

- Tesseract runs one thread a call (`OMP_THREAD_LIMIT=1`, PLAN R-184): eight text crops under
  load went from 53 s to 0.8 s, and a 20 s clip's text read from about 4 minutes to under 1.
- The TransNet line says "X s of video, read in Y s"; a 4:3 frame is named 4:3 (part of R-183).

### Freezes (#76, first shipped in 0.3.7)

- A freeze needs the whole picture held (R-170): each sample's `changed`, the share of pixels
  that moved more than 8 grey levels, must be under `freeze.read.changedBelow` (0.0001), so a
  small figure moving on a still background is no longer a freeze. Held black is not a freeze
  (`freeze.read.blackBelow`, R-175); a fade into held black is found as the ending's fade.
- A clip that holds one picture from start to end is "still", not a freeze (R-176):
  design.json `held`, a summary line, and new export `splitHeld`.

### Faces, liquid, text, flicker (#77, first shipped in 0.3.7)

- Faces are looked for one frame a second (at least three a shot, at most 300; `scale.every`,
  `scale.maxFrames`) and every half second in the opening (R-172): a television clip's faces
  0% to 25%, its hook's face score 0 to 72. A shot with a face in under half its frames says so.
- A face in a quarter or more of the frames looked at vetoes the liquid read
  (`mode.maxFaceShare`, R-171): a phone selfie read liquid, now general. New export
  `faceShareOver`.
- On-screen text: a title that grows letter by letter is one piece, and stacked caption lines
  are one block read together (`text.sameCell`, `sameOverlap`, `sameCellW`; R-173): a lyric
  video's text share 15% to 68%. Tesseract reads every installed language, or
  `REELREADER_OCR_LANGS`.
- Footage names a pumping brightness as flicker past `quality.flickerFault` (15 grey levels,
  R-179). A still rest gives no motion ratio; the peak's place is said by time; a rest ends at a
  cut or a fade (R-180). A title-card opening gives no hook motion score and says why; a still
  picture says no swells are read (R-183).

### Dark footage for TransNet (#78)

- Dark, low-contrast footage is stretched to full range before TransNet V2 (`stretchLevels`,
  only when the 1st to 99th percentile spans under 192 levels, gain at most 3; R-181): five
  made 1 s dissolves on a dark animated film, before 2 of 5 and a false cut, after 5 of 5 and
  no false cut. The summary line says when it stretched.

## 0.3.7 (2026-12-06)

A frame-cadence read for jitter, and two weights bugs ChromaGlass hit bumping to 0.3.5.

### Frame cadence

A frame-cadence read (PLAN R-166). Additive.

- design.json `cadence` and a summary line "frame cadence": every frame decoded small, once, so a
  single repeated, skipped or missing frame is found with its time and size in ms (repeats,
  skips, stutters, timestamp gaps, interval jitter, and the motion curve's roughness). The
  sampled reads at 4 to 10 a second could not see a 16 ms hitch. `--no-cadence` (or
  `cadence: false`) skips it; its bars are the config's `weights.cadence`.
- New module `scripts/watchcadence.mjs` (`cadenceRead`, `cadenceFromFrames`, `cadenceLines`,
  `cadenceWeights`, `CADENCE`), and its known answers in `scripts/watchcadencetest.mjs`.

### Weights fixes

Two weights bugs ChromaGlass hit bumping to 0.3.5 (PLAN R-168, R-169). No default changes.

- A failed config no longer sticks. `useConfig(file)` that throws (missing, not JSON, a mode that
  is not auto, liquid or general) keeps the config before it, and a `watchVideo` that throws
  resets the config and the program's weights to the usual search. Before, a later
  `compareReads` or `reportCard` with no config read the bad file again and threw.
- A module loaded twice (a `?q` cache-buster beside the plain import) no longer throws
  `weights section "…" is defined twice`: the same defaults under the same name are one section.
  Different defaults under one name still throw.
- watchweightstest (k) and (l) check both.

## 0.3.6 (2026-12-06)

Two misses found on the omnibrains.org NASA countdown sample. Fixes; nothing removed.

- `--cuts transnet` on old tape (PLAN R-164): a switch between feeds that leaves a few frames of
  torn picture made the network fire twice, on the tear and on the settle. A stretch under a
  second that changes 5 times more from frame to frame than the shots beside it is now torn
  picture: its two cuts become one, and a tear that comes back to the same picture is no cut.
  The countdown sample reads 18 hard cuts, not 22, and its 1.0, 0.5, 0.1 and 0.9 s "shots" are
  gone. New export `mergeDropouts`, new weights section `transnet` (`transnet.dropout.*`); the
  read's result has `torn` (the folded firings) and `raw` (the count before folding), and the
  summary's TransNet line names them.
- report.html's Hook table stays inside its card (PLAN R-165): it was the one section table
  outside a scrolling box, 1317 px in a 1066 px card at a 1280 px window; now 1034 px, its two
  sentence columns wrapping, and on a phone it scrolls in its box.

## 0.3.5 (2026-12-06)

Weights everywhere, finished (PLAN R-150d). Additive; no default changes.

- `words.bands.<key>`: each of the 45 words' own edges (`below`, `atMost`, `atLeast`, `above`),
  keyed by the word's area and term in camelCase (`colourOfHue`, `edgesSoft`). The defaults are
  the edges `skills/reelreader/watch-words.md` states; the gates a word borrows from another
  measure stay in the code. New export `bandKey`.
- `physics.techniques.*`: the 20 bars at which `guessTechniques` names how footage was made
  (turned dish, pan, pours, gravity, viscous or thin liquids, shear, cells, mirror, focus, dark
  ground, montage). The carried bar stays the lowest real show, a measurement.
- watchweightstest (j): a changed word edge and a changed technique bar each change the read.

## 0.3.4 (2026-12-06)

Weights everywhere, the rest: every read's bars can now be set from a named config. Additive; no
default changes (four runs, 58 output files, 0 differ from 0.3.3, and no slower).

- Weights for the newer reads (PLAN R-150c): sections `compare`, `deadStretches`, `ending`,
  `faces`, `platform` (the checks' bars; the platforms' own numbers stay a sourced table), `shots`
  (beat, tempo, motion hits, lurch, palette) and `text` (TEXT's bars; decode sizes stay constants).
- Weights for the older modules (PLAN R-150b): `camera`, `scale`, `mode`, `quality`, `overall`,
  `story`, `words` (the compare's steps), `shape` (swells, calm, hues, reorganisations), `footage`,
  `design`, `physics` and `structure`. Word bands are rising lists, checked for length and order.
- 252 new keys, each in `docs/weights.md`; `reelreader weights` lists 26 sections.
- New exports: one getter per module (`cameraWeights`, `scaleWeights`, `modeWeights`,
  `qualityWeights`, `overallWeights`, `storyWeights`, `wordsWeights`, `footageWeights`,
  `designWeights`, `physicsWeights`, `structureWeights`, `compareWeights`, `deadWeights`,
  `endingWeights`, `faceWeights`, `platformWeights`, `shotWeights`, `textWeights`), `textNow`,
  `hasWeights`. Every old exported constant is kept as its default. `tuned()` and TUNABLE in
  watchconfig.mjs are deprecated (unused since 0.3.3) and go at 0.4.

## 0.3.3 (2026-12-05)

Loops and endings, and weights anyone can change across the reads. Additive, with one narrowing:
weights are read only from a config named with `--config` (or `$REELREADER_CONFIG`, or the
library's `config`/`weights` options); a `reelreader.config.json` merely found in the folder no
longer sets them, as it no longer sets a settings map since 0.3.0.

- Weights everywhere (PLAN R-150a): `scripts/watchweights.mjs`, one `weights` block per read in a
  named config or `watchVideo(input, { weights })` / `useWeights()`; deep merge, kinds held, an
  unknown key stops the run with its path; a changed run says so in design.json and the summary.
  `reelreader weights` prints every default as a config; every key is in `docs/weights.md`.
  Sections so far: `audio`, `card`, `cuts`, `freeze`, `pace`, `repetition` and the hook. Defaults
  byte for byte: 61 output files over four runs, 0 differ. New exports `defineWeights`,
  `mergeWeights`, `weightsFor`, `useWeights`, `allWeights`, `checkWeights`, `defaultWeights`,
  `WEIGHTED`; the hook's `hookWeights`.
- Loops and endings (PLAN R-156): design.json gains `ending` { seam { jump, step, ratio,
  seamless, crossfade, audioJumpDb, audioStepDb, audioSeamless }, ending { kind (loop, end card,
  fade, cut to black, still, abrupt), audio (fade, silent, cut off, settles, runs on), fadeTo,
  card, energy { tailSeconds, endsAt, motionRatio, loudnessDeltaDb, cutRatio, verdict (builds,
  holds, trails off) } } }: whether the end runs back into the start without a jump in picture
  or sound, how the clip ends, and whether its last stretch keeps up. Made clips of each kind
  read as that kind (`scripts/watchendingtest.mjs`). New module `scripts/watchending.mjs`,
  exports `endingRead`, `endingLine` and `ENDING`; `watchVideo`'s result gains `ending`.

## 0.3.2 (2026-12-05)

- Every read's weights and thresholds can be changed by whoever runs reelreader (PLAN R-150a):
  a `weights` section in a config named with `--config` or `$REELREADER_CONFIG`, or
  `watchVideo(input, { weights })` and `useWeights()` in a program. `reelreader weights` prints
  every default as a config to edit; `docs/weights.md` lists every key. First sections: `audio`,
  `card`, `cuts`, `freeze`, `pace`, `repetition`. With nothing changed every output is byte for
  byte as before; a run with changed weights adds `weights` to design.json and a line to the
  summary. New exports: watchweights.mjs (`defineWeights`, `weightsFor`, `useWeights`,
  `checkWeights`, `defaultWeights`, `mergeWeights`, `WEIGHTED`), `cutWeights`, `cardWeights`,
  `paceWeights`, `repeatWeights`, `audioWeights`; `REPEAT` gains `loopScoreMin`; `paceBreaks`
  takes `sigmaFloor`; `audioRead` takes `w` and `audioLines` a second argument.
The new reads, part two. Every change adds fields or options; nothing was renamed or dropped.

- The hook (PLAN R-141): one score out of 100 for the first 3 s from face, motion and cuts,
  on-screen text and sound onset, in summary.md, the report's Hook section (a row per part) and
  design.json `hook`. A part not read is left out and named. Its text part comes from the
  on-screen text read below (`hookRead` takes the read itself, or bare finds).
- Weights you can set: `reelreader.config.json` takes `weights` (by score; the hook first) and
  the library a `weights` option over it, so a score can be fitted to your own audience data.
  A misspelt key or score stops the run. New export `tuned` in scripts/watchconfig.mjs.
- Dead stretches (PLAN R-151): windows of 2 s or more where the picture shows nothing new (no
  frame 0.8% away from those 0.5 to 2 s before it, no cut, dissolve or title) and no new sound
  starts (no onset within 0.6 s), the likely drop-off points. design.json gains `deadStretches`
  { minSec, hasSound, stretches [{ from, to, sec, sound }], count, deadSec, deadShare,
  longestSec, firstAt, pictureHoldShare } and summary.md a "dead stretches" line. New module
  `scripts/watchdead.mjs`, exports `deadStretchRead`, `soundOnsets`, `deadLines` and `DEAD`;
  `watchVideo`'s result gains `deadStretches`.
- On-screen text (PLAN R-64, its first half): design.json gains `text` { share, firstAt,
  coverage, captions, captionShare, captionCount, opening { textBy3s, firstAt }, counts, marks,
  pieces [{ from, to, seconds, box, place, centred, kind, words }], reader, rate } and summary.md
  an "on-screen text" line, with a "words on screen" line when a reader is on the machine
  (macOS Vision, or Tesseract on PATH; `REELREADER_OCR=tesseract|vision|off`). Finding needs
  nothing installed. New flag `--no-text`, passed on by `--batch`. New module
  `scripts/watchtext.mjs` (exports `textRead`, `textOut`, `textLines`, `findLines`,
  `trackPieces`, `classify`, `textSummary`, `readWords`, `findReader`, `sameWords`, `textOptions`,
  `TEXT`; every threshold is in `TEXT` and `textRead` takes `o`, so a run can set its own);
  `watchVideo`'s result gains `text`. Checks: `scripts/watchtexttest.mjs`.
- Platform fit (PLAN R-135): design.json gains `platform` { aspect, shape, size, duration,
  loudness { integrated, truePeak }, platforms { shorts, tiktok, reels, youtube: { fits, checks,
  checked, sources } } }, and summary.md a "Platform fit" section: shape, length, resolution,
  loudness (BS.1770, ffmpeg `ebur128`) and safe zones (burnt-in overlays and where the detail
  sits, against each app's buttons and caption), each against the platform's published numbers
  with the page and date (`docs/platforms.md`). New module `scripts/watchplatform.mjs`, exports
  `PLATFORMS`, `platformRead`, `platformLines`, `measureLoudness`, `detailAcc`, `detailFrame`,
  `GX`, `GY`; `watchVideo`'s result gains `platform`.
- Niche benchmarks (PLAN R-130): `reelreader benchmark <folder | batch.json> [--name NAME]`
  reads a folder of clips of one kind into `benchmark.json` (numbers only), and
  `reelreader compare <file | batch folder> --against <benchmark.json | folder>` places a clip
  among them: per measure its percentile, the set's median and middle 80%, and which side it
  falls on when outside it. New module `scripts/watchcompare.mjs`.

## 0.3.1 (2026-12-05)

TransNet V2 as an optional cut reader, and the first of the new reads (faces on screen, beat
sync). Every change adds fields or options; nothing was renamed or dropped.

- Beat sync (PLAN R-129): `shots.onBeat` gains `lag` (signed mean offset of the cuts that land
  on a beat, positive when late), `spread` (mean distance of every hard cut from a beat) and `p`
  (the chance the count is luck); `shots.motionOnBeat` counts big changes of motion inside shots
  that land on a beat (or says the samples are too far apart to tell). summary.md gains a
  "beat sync" line. New exports in `scripts/watchshots.mjs`: `offsetRead`, `binomTail`,
  `motionAccents`, `motionOnBeat`, `syncLines` and the `ACCENT_*` constants.

- TransNet V2 as an optional cut reader (`--cuts transnet`, `scripts/watchtransnet.mjs`, PLAN
  R-89). The network (MIT, code and weights) runs in plain JavaScript with a small WebAssembly
  SIMD kernel, no PyTorch and no package to install; its weights are fetched once from the
  PyTorch port's wheel on PyPI, checked by SHA-256 and cached (`REELREADER_TRANSNET_MODEL` for
  an offline copy). Its cuts and dissolves replace the rules' in the shots, shot list and report,
  whose shots section names it as a model source. On the two made reels (46 boundaries) cuts F1
  0.98 against the rules' 0.85, the same boundaries as the PyTorch port. Off by default; without
  the model the run goes on and says so. New exports in `watchtransnet.mjs`; `shotList` takes an
  optional `cutAt` (additive).
- Faces on screen, turned to the camera, and expression (PLAN R-140, the owner's list of what
  short-video audiences answer to, item 6). From the faces the shot scale read already finds:
  summary.md's `faces` line and design.json `scale.faces` { frames, framesWithFace, screenTime,
  screenSeconds, mostFaces, toward { share, frames, margin }, expressions, perShot }, and
  `scale.opening.towardCamera` for the hook. Turned to the camera is read from YuNet's five
  landmarks (the head, not the eyes). `--expressions` (opt-in, passed on by `--batch`) adds the
  largest face's expression from opencv_zoo's facial expression model (Apache 2.0, 4.8 MB,
  fetched on first use, SHA-256 checked; `REELREADER_EXPRESSION_MODEL` offline), with the
  model's probabilities. New module `scripts/watchfaces.mjs` (exports `faceRead`, `faceLines`,
  `headTurn`, `similarity`, `alignedInput`, `expressionOf`, `loadExpressions`, `EXPR_MODEL`,
  `EXPRESSIONS`, `TEMPLATE`); `detectFaces` gains each face's `kps`; `modelBytes` takes
  `model`, `envKey`, `what` and `off`; `scaleRead` takes `expressions` and `exprModel`; the
  in-repo .onnx runner runs PRelu, Flatten and Gemm.

## 0.3.0 (2026-12-05)

A user's two batch reviews of 0.2.4 (R-111..R-123). Two changes can break a caller: a
`reelreader.config.json` found in the working folder no longer loads its `settingsMap` (pass
`--config`; ChromaGlass's `npm run watch` must become `reelreader --config reelreader.config.json`
when it bumps to this version), and `--batch` reads every clip at 4 samples a second unless `--rate`
is given. Every other change adds fields; nothing in stats.tsv, shots.csv, design.json or
summary.md was renamed or dropped.

- Cut finding that does not change with the sampling rate (PLAN R-121, from a user's review):
  the hard-cut finder's windows are in seconds, so long videos (read at two samples a second)
  no longer lose cuts that short ones find; at ten a second it picks the same samples as
  before. design.json gains `rate` and `motionPerSec` ({ median, p90, max }), and the run's
  result `motionPerSec`. `--batch` now watches every clip at 4 samples a second unless
  `--rate` is given. New exports `hardCuts`, `motionPerSec`, `WIN_S`, `SAME_S`, `BLEND`
  (watchcuts.mjs) and `BATCH_RATE` (watchbatch.mjs).
- Voice, music and silence from the sound alone (PLAN R-122, from a user's v0.3.0 brief):
  design.json gains `audio` (speechBandRatio, spectralFlatness, zcr, speechActiveShare,
  firstSpeechSec, loudnessRangeDb, silenceShare, clippingShare; null with no sound) and
  summary.md a "voice and music" line. New module `scripts/watchaudio.mjs` exports `audioRead`,
  `audioLines` and `fft`. stats.tsv is unchanged.
- Repetition and loops (PLAN R-123, from a user's v0.3.0 spec, item 5): design.json gains
  `repetition` { frames, uniqueFrameShare, loopScore, loopSimilarity, loopPeriod, loopAt,
  staticHoldShare }, read from the 32x18 thumbnails the dissolve read already made, before they
  are dropped. A slideshow, a looped clip and footage that never returns separate on all three
  (`scripts/watchrepeattest.mjs`). New module `scripts/watchrepeat.mjs`, export `repetitionRead`
  and `REPEAT`; `watchVideo`'s result gains `repetition`.
- Long videos refine their cut times from a window around each cut, not a decode of every
  frame (PLAN R-120, from a user's batch): a 5-minute 720p clip with 40 cuts went from 8.2 s to
  1.6 s for the same times. `shots.refined` says `windows` or `whole`. New flags:
  `--no-frame-exact` (cut times to the sample) and `--metrics-only` (stats.tsv, shots.csv,
  design.json and summary.md; no sheets, timeline, palette, story sheets, report or best moment),
  both passed on by `--batch`, which writes no rate clip under `--metrics-only`. `shotList` takes
  `frameExact`, `file`, `ps`, `seekable` and `refine`; new exports `cutWindows`, `SEEK_COST_S`,
  `WINDOWS_FROM_S`.
- Long videos no longer lose the shot scale read or the story sheets on ffmpeg 7.1 and later
  (PLAN R-119, from a user's batch): the select filters summed one term per frame in a chain
  ffmpeg now refuses past 100 levels ("Cannot allocate memory"); they are bracketed, still one
  decode. A failure inside the scale read now costs only its line. design.json's `scale` gains
  `opening` (a face in the first three seconds: `hasFace`, `faceCount`, `maxFaceHeight`). New
  exports: `anyOf`, `exprDepth`, `EXPR_DEPTH` (watchffmpeg.mjs), `framesAt`, `openingTimes`,
  `openingFrom` (watchscale.mjs); `scaleSummary(list, opening)` takes an optional second argument.
- The skill and the story brief ask for a morph check on generated clips (each shot's first,
  middle and last frame) and for the why, the cost and the kind of claim behind each change a
  critique suggests (PLAN R-118, from a user's review). `CRITIQUE_SECTIONS` asks changed.
- A still stretch broken by a jump inside one shot (PLAN R-115, from a user's review): each shot
  gains `lurch` (still from, to, the jump's time and size, the pace before), named in the
  summary, the story brief's camera column and its Look closer times. New exports `shotLurch`,
  `lurchWords` and the `LURCH_*` bars.
- `--before/--after` compares the sound (PLAN R-114, from a user's review): loudness, dynamic
  spread, tempo, cuts on the beat and motion-loudness sync join diff.md, which says when only
  the sound changed. `compareReads` returns `soundOnly`; its changes may have the area `sound`.
- **Changed (a minor break):** a `reelreader.config.json` found in the folder a command runs in
  no longer loads its `settingsMap`, which is code: name the config with `--config` or
  `$REELREADER_CONFIG` to keep it (the run says so). Watching a clip inside a downloaded folder
  could otherwise run that folder's module (PLAN R-113, from a user's review). The config beside
  the scripts still loads its map. `settingsMapFor(cfg, warn)` takes an optional second argument;
  the config gains `settingsMapSkipped`. The fetch line now quotes every configured path; the
  story brief flattens the video's title and captions and marks them as data (`untrusted`, new);
  a cmd.exe line refuses `"`, `%` and line breaks (`cmdLine`, new).
- `--batch` passes `--no-faces` to each clip (it was dropped, so an offline batch fetched the face
  model), and `--no-rate-clip` skips the per-clip rate.mp4 (PLAN R-111).
- summary.md says "transitions a minute (N hard cuts and M dissolves)" when a clip has dissolves,
  where it called them all cuts (PLAN R-112; `cutRateWords`, new).
- The known-answer reel (`scripts/watchknown.mjs`, PLAN R-82; notes in `docs/known-answers.md`).
  18 clips made here with a planned answer each (camera moves at set rates, cuts at set times, a
  dissolve, a freeze, two depths, a focus pull, an exposure ramp, a flicker, a hue, a click track
  at 120 bpm, a silent track), encoded with libx264 and read end to end. `watchknowntest.mjs`
  grades 41 answers: 36 right, five known misses planned as R-73, R-85, R-86 and 47q-3, each
  failing the test the day it starts to read right. New exports (`makeKnownReel`, `makeClip`,
  `gradeKnown`, `knownTable`, `knownTexture`, `boxBlur3`, `KNOWN_CLIPS`), none changed.
- Graded against reference tools (`scripts/watchagree.mjs`, PLAN R-78; numbers in
  `docs/agreement.md`). `reelreader agree cuts` scores cuts against a key or another tool's read
  (precision, recall and F1, matched one-to-one within 0.25 s, a dissolve matched anywhere in its
  span), reading reelreader's `design.json`, PySceneDetect's CSV and TransNet V2's CSV or
  `.scenes.txt`; `agree scores` sets every numeric column of a table against a target (Spearman's
  rho, within groups when given, a bootstrap 95% interval, a shuffled p, Kendall's tau-b,
  Pearson's r); `agree run` runs the reference tools the user has installed on a clip (VMAF
  against `--ref`). None of the tools ships. First numbers: on two made reels exact to the frame
  (33 cuts, 13 dissolves) cuts F1 0.85 (PySceneDetect 0.88 to 0.89, TransNet V2 0.99); on 36
  YouTube-UGC clips blockiness follows the opinion scores at rho -0.55 (DOVER 0.64); on 84 encodes of 12 of them,
  blur ranks each source's encodes as VMAF does (rho -1.00 within every source).
  `scripts/watchagreetest.mjs`, 21 checks. New exports, none changed.
- Where each claim comes from (`scripts/watchsource.mjs`, PLAN R-79; why in
  `docs/provenance.md`). The report said counts, published bands, our own thresholds, a face
  detector's finds and the agent's critique in one voice. Every section of `report.html` now
  opens with a line naming the kinds of claim in it (measured, published, fitted, model, rule of
  thumb, agent) and what each rests on, with the trust the run knows (the face detector's bar,
  the refit's agreement on clips it did not see, the critique check's result), and the page ends
  with a key to the kinds it uses. Before: 0 of 11 sections labelled; after: 11 of 11 on the
  test film, and `--critique` relabels the story section the agent's and adds it to the key.
  `scripts/watchreporttest.mjs` (i) fails on a section the table does not label. New exports
  (`sectionSources`, `sourceLine`, `sourceKey`, `KINDS`); `writeReport` takes an optional
  `sources` option; nothing changed shape.

## 0.2.4 (2026-11-29)

- Story and critique (`scripts/watchstory.mjs`, PLAN R-69; research in `docs/critique.md`).
  Reports had no plot, characters or judgment of the story. Every run now writes `story.md` (a
  brief and the evidence: each shot's times, scale and camera, the pace sections, the intensity
  peak and calm, the best moment, and a transcript when an `.srt`/`.vtt` sits beside the clip or
  comes with `--subs`) and `story.json`, and the report gets a **Story and critique** section.
  The agent running the skill writes `critique.md` in seven sections in Feldman's order
  (Synopsis, Characters, Structure, Form and style, Theme, Tone and genre, Judgment), every moment
  cited by its time; `reelreader --critique critique.md --out <dir>` (or `--critique` in a run)
  checks it against the clip and puts it in the report, listing any problem and exiting 1. The
  check: every section present, every cited time inside the clip, ranges forward, the Synopsis
  cited beat by beat in time order from the first shot to the last, each character cited, at
  least two moments in Structure, each interpretation and the judgment cited, and no judging
  words in the describing sections outside a "Reading:". The test set's worked critique of
  `general-film.mp4` passes (63 cited moments); each rule broken once is caught
  (`scripts/watchstorytest.mjs`, 36 checks). New exports, none changed.
- Story sheets (PLAN R-72): every run writes `story-N.png`, each shot's first, middle and last
  frame, one row a shot, five shots a sheet, so the frames a story is read from grow with the
  shots (24 even frames are one every 25 s on a ten-minute film). A shot found to the frame
  between two samples starts at the first sample after its cut: built the first way, the test
  set's shot 4 opened on shot 3's last frame. The brief lists the sheets first and a Look closer
  set of stills (the three longest shots' middles, the intensity peak, the best frame).
  `watchstorytest` (g), 48 checks in all.

## 0.2.3 (2026-11-28)

- The structure and light read (`readFile` in `scripts/watchstructure.mjs`, and every watch
  that reads structure) asks ffmpeg for one frame at each still. It had asked for a seek and
  no frame count, so ffmpeg decoded from the still to the end of the clip into the pipe: on a
  60 s take at 1280 wide any still in the first 40 s passed spawnSync's 1 GB buffer and came
  back empty, and a read with an early `--from` said "no still at a size the read needs".
  Measured on a made 24 s 1280×720 clip read from 2 s with two stills: 1 of 2 read before,
  2 of 2 after (R-45; known answer in `scripts/watchstructuretest.mjs`). No export changed.
- A picture quality read (`scripts/watchquality.mjs`, PLAN R-40, #20): blur (re-blur ratio),
  noise, blown and crushed shares and flicker, in a "Picture quality" section of `summary.md` and
  `quality` in `design.json`; the card's measures carry them with the footage check's blockiness,
  spectral cutoff and bits per pixel. The structure read calls a hue that falls in no bin grey,
  so a grey clip through a 4:2:0 codec no longer crashes it.

## 0.2.2 (2026-11-28)

- A title card at the start of a clip, cut to footage that changes fast, is a card again, not a
  freeze. 0.2.1 held a card to differing from the footage a second away by four times the
  footage's own change in a second, which fast footage never allows (a card before a bright plate
  of moving blobs: 0.22 against a bar of 0.52), so the card's samples weighed every read. A span is
  now also a card when it sits far from every footage sample, three times the footage's change
  in one sample: freezes and slow moments 0.78 to 1.44, cards 6.1 to 10.9. Held by
  `scripts/watchfaulttest.mjs` (e).
- Shot scale from faces (`scripts/watchscale.mjs`, PLAN R-11): each shot graded extreme
  close-up, close-up, medium close-up, medium, full or long from the height of its largest
  face, and counted close, medium and wide by shots and by running time, with the closest shot
  named. In the summary, `shots.csv` (`scale`, `face_height`), `design.json` (`scale`, and each
  shot's) and the report's shot list. The detector is YuNet (MIT, 227 KB), run in plain
  JavaScript by a small .onnx reader here, so nothing new installs; the model is fetched once
  and cached, checked by SHA-256 (`REELREADER_FACE_MODEL` for an offline copy, `--no-faces` to
  skip). It matches onnxruntime's box on the test portrait within half a pixel. Held by
  `scripts/watchscaletest.mjs`. `writeShotsCsv` is exported from `scripts/watchshots.mjs`.
- Native Windows: reelreader runs there, and CI runs the whole `npm test` on `windows-latest`
  beside Linux. Tools are found with `where` as well as `command -v`, Python as `python` or `py`
  as well as `python3` (scripts/watchtools.mjs, with its test); the command starts when node is
  handed it under any spelling of its path (drive letter case, short 8.3 names); the skill zip is
  made with `tar` where there is no `zip`; the repository checks out with LF line ends
  (.gitattributes). package.json's `os` now includes `win32`, so npm installs it there. The
  private-text scan also catches a Windows home folder. `reelreader install` and `update` find
  and run Antigravity's `agy` on Windows too (an `agy.cmd` included).

## 0.2.1 (2026-11-28)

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
- The structure read no longer names cells on footage with none. A frame is a tiling only where
  its walls are under half a cell thick (and, with few cells, its junctions near 120°); elsewhere
  the summary says "no cell structure" and leaves out the borders, colour-by-structure and
  satellites lines. The test set's animated rabbit read "5 whole cells" with junctions 32° off
  120°; its "borders" are 1.1 to 1.3 times the regions they enclose, and it now reads none.
  `structureFrame` returns `cells.tiling` (true or false), `structureSummary` the share of stills
  that are tilings.
- A frozen picture is no longer taken for a title card and dropped: the summary's header and
  Overall name each freeze ("It freezes from 0:05.0 to 0:10.1"), and the flow is read outside
  it. A title card must now stand apart from the footage on every side it has; cards spliced or
  faded in are still found.
- A rigid turn (a turned dish, a rolling camera) is found by turning the picture itself, named
  with its sense and period in the header, the Overall and the rotation line, and taken out of
  the flow: the test set's turned take reads one turn in 7.9 s and its own flow 3.3% of the width
  a second (it read 17.2%, "fast, churning"). `physicsSummary` returns `turn`, and takes a
  `still` mask; `watchVideo` returns `freezes`; `FREEZE_READ` is exported.
- The refit reads groups. An entry's `group` ("take", "real show"; a batch run's `--group NAME`
  writes it on every clip) makes the refit take its bands from the best of each group, print
  the agreement within each group beside the one over all, and decide whether later runs use
  the fit on the within figure. Before, a round that marked real shows above one's own takes
  fitted the real shows' bands again and could be used for agreeing only on which was which.
- The refit lists the measures that follow the marks (within the groups), each with how often
  shuffled marks do as well, and how many would by chance; the real-show card's agreement gets
  the same shuffled-marks figure.
- `card-fit.json` carries `schema: 1`, the within-group figures, `groups` and `leads`.
- A ratings file may be a list of rows (`[{ key, overall, … }]`), as a database exports it.
- The rating page keeps keys it does not set (a group, another page's own) when it saves.
- New exports from `scripts/watchfit.mjs`: `asRatings`, `groupOf`, `likedOfGroups`,
  `withinRho`, `shuffledP`, `marksLeads`, `FIT_SCHEMA`, `DRAWS`, `MIN_GROUP`. `refit` takes a
  `draws` option and returns `groups` and `leads`; nothing existing changed its arguments.
- A pace and structure read for cut footage (`scripts/watchpace.mjs`): how the first 3 s
  compare with the rest (first cut, cuts, motion, loudness, when sound starts), the rhythm of
  the shot lengths (average and median, spread, whether neighbouring shots are alike, and from
  64 shots the 1/f slope film research measures), the sections the cutting falls into by pace,
  and where cuts, motion and loudness peak together. In every summary, `design.json` (`pace`)
  and the report's new Pace and structure section. Held by `scripts/watchpacetest.mjs`.
- A camera move read (`scripts/watchcamera.mjs`): for every shot, static, pan, tilt, push in
  or pull out, roll or handheld, when each move starts and stops inside the shot, and how
  fast, from one fit of the picture's slide, growth and turn to the flow between samples a
  quarter second apart; over the clip, how many shots move against the 16% (1959) and 6%
  (1999) of Hollywood films, and what share of the runtime each move takes. In every summary,
  `design.json` (`camera`) and the report's new Camera moves section, after Pace and structure.
  Held by `scripts/watchcameratest.mjs` on made camera paths: every move named at 2, 4 and 10
  samples a second, speeds within 10%.
- `docs/narrative.md`: what research on films, television and short video measures, and the
  plan for narrative reads (camera moves, more transitions, shot scale, speech, scenes).
- `watchstructure.mjs` starts its command line only when run under its own name. A program that
  bundles a script importing reelreader into one file ran it inside the bundle, where it printed
  its usage and exited 2. `repotest` now runs each module under another name and holds that.
- The release publishes to npm by trusted publishing only (the token line is gone).
- A text-only directory edition of the plugin (`directory/`) for Anthropic's plugin directory, and an icon.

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
