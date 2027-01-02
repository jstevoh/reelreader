<img src=".claude-plugin/icon.png" alt="" width="96" align="right">

# reelreader

**Analyse any video link or file.** reelreader turns a clip into the pictures and numbers that
carry how it looks and moves: contact sheets, a slit-scan timeline of the whole clip, a shot
list, and measures of motion, colour, light, form, cuts and sound, all on one page you can open
on a phone. It reads **how a video looks and moves**, not what is in it. Used as a Claude
skill, it lets Claude watch a video for you: Claude reads the sheets for what is in it, and the
skill holds it to honesty rules so every claim comes with its evidence.

```
npx reelreader https://www.youtube.com/watch?v=…      # or a file: npx reelreader take.mp4
```

For film students, editors, colourists, VJs and liquid light artists, ad and video teams,
YouTubers, video QA: anyone who wants to know how a video is cut, graded and paced, or how two
versions differ.

## What a run looks like

A 22-second excerpt of *Big Buck Bunny* (© Blender Foundation, CC BY 3.0), the first clip of
the test set. The full page it made is [docs/demo/report.html](docs/demo/report.html)
(download it and open it in a browser); the summary is [docs/demo/summary.md](docs/demo/summary.md).

The timeline: the centre column of every sampled frame side by side, time left to right, with
motion under it and every hard cut in red.

![The timeline of the demo clip](docs/demo/timeline.png)

The first contact sheet: frames at even intervals plus every cut, each stamped with its time.

<img src="docs/demo/sheet-1.jpg" width="560" alt="The first contact sheet of the demo clip">

And from the summary, in its own words:

> - cuts: 0:00.7, 0:03.8, 0:09.5, 0:11.3, 0:13.5, 0:15.6, 0:20.0
> - shots: 8 shots, average 2.8 s (shortest 0.7 s, longest 5.6 s); no sound, so no beat to cut on
> - colour: 62% of pixels are coloured; of those green 41%, blue 37%, cyan 14%
>
> Read as general footage, not a liquid light show: 19.1 hard cuts a minute (a show is one
> take, at most 2); 2% of the frame near black.
>
> Across the film it builds, starting quiet and gathering toward the end, in surges. Its
> strongest moment comes about a third of the way in, at 0:06, about three times the usual
> motion.

## Install

**Command line.** Node 20 or later and `ffmpeg` (with `ffprobe`) on the PATH; `yt-dlp` too for
links. No npm dependencies: it uses only Node's own modules.

```
npx reelreader --selftest          # does this machine's ffmpeg do? (about two minutes)
npm install -g reelreader          # then: reelreader <file or link>
```

macOS: `brew install ffmpeg yt-dlp`. Debian or Ubuntu: `sudo apt install ffmpeg`, and yt-dlp
from its own releases (the distribution's copy is often too old for YouTube). Windows:
`winget install Gyan.FFmpeg yt-dlp.yt-dlp`, then open a new terminal so the PATH has them
(or `choco install ffmpeg yt-dlp`).

**Claude Code plugin** (the skill, a helper agent and a `/reelreader` command):

```
/plugin marketplace add jstevoh/reelreader
/plugin install reelreader@reelreader
```

Then send Claude a link or a file, or type `/reelreader <link or file>`.

**Claude apps (claude.ai, Claude Desktop).** Download `reelreader-skill.zip` from the
[latest release](https://github.com/jstevoh/reelreader/releases/latest) and add it under
Settings → Capabilities → Skills. The zip carries the scripts inside it, so it runs where
Claude runs code; that sandbox needs ffmpeg, and links need a network that the site serves.

**Codex and Antigravity.** The same skill, in the open Agent Skills form both read (a
`SKILL.md` folder), with its scripts inside, so the agent runs reelreader itself:

```
npx reelreader install                       # every agent this machine has
npx reelreader install --agent codex         # ~/.agents/skills/reelreader
npx reelreader install --agent antigravity   # a plugin, through Antigravity's agy command
npx reelreader install --project             # this project's .agents/skills (Codex and Antigravity both read it)
```

Or as a plugin from this repository: `agy plugin install https://github.com/jstevoh/reelreader`
for Antigravity, and `codex plugin marketplace add jstevoh/reelreader` for Codex, then install
reelreader from the Plugins list in the Codex app. Without npm, unzip `reelreader-skill.zip`
from the [latest release](https://github.com/jstevoh/reelreader/releases/latest) into
`~/.agents/skills/` (Codex) or a project's `.agents/skills/` (Codex and Antigravity), or into
the global skills folder [Antigravity's skills page](https://antigravity.google/docs/skills)
names. The agent needs Node 20+ and ffmpeg where it runs commands.

**Keeping every copy current.** A release goes to npm, to the GitHub release (the skill zip)
and to this repository's plugin files at once, from one version. Then:

| Where | Update with |
|---|---|
| command line | `npx reelreader@latest …` is always the newest; `npm update -g reelreader` for a global install |
| skills put in place by `reelreader install` | `npx reelreader@latest update` (finds and rewrites every copy, user-wide and in this project) |
| Claude Code plugin | `/plugin marketplace update reelreader` (or turn on auto-update in `/plugin`) |
| Codex plugin | `codex plugin marketplace upgrade reelreader` |
| Antigravity plugin | `agy plugin install https://github.com/jstevoh/reelreader` again |
| Claude apps | download the zip from the latest release and add it again |

`reelreader --version` says which version this copy is, and whether npm has a newer one.

## What it makes

From one clip, in its out folder (`--out DIR`, else a temp folder):

- `report.html`: all of it on one page for a person, best moment first, then the timeline, the
  read, the words, the numbers and every sheet. Self-contained (the pictures are inside it), so
  it can be mailed or opened on a phone; it names no folder of the machine that made it. Each
  section opens with where its claims come from (measured, a published figure, fitted to
  ratings, a trained model, our rule of thumb, or the agent's writing) and the page ends with
  the key ([docs/provenance.md](docs/provenance.md)).
- `sheet-N.png`: frames at even intervals plus every hard cut, each stamped with its time.
- `timeline.png`: the slit-scan, with motion, loudness and cuts under it.
- `summary.md` and `stats.tsv`: brightness, dark share, saturation, motion and loudness per
  frame; a design read (palette, colourfulness, contrast, texture, edge width, form scale, flow lines,
  symmetry, composition); a motion read (on-screen speed, how much is the camera, zoom, roll,
  how long a view holds); a movement read (how the liquid flows, how many kinds of movement run at once, whether it moves in waves, whether it or the camera is
  moving, and how often something new appears); rims and spots that blink in step, and how fast; a slow-change read (what drifts, what swings round at an even period
  like an LFO, and the chapters where the look changes and comes back, [docs/slow.md](docs/slow.md)); how motion follows the sound, and whether the picture answers the sound's hits (the drum, the clap) within a tenth of a second ([docs/hits.md](docs/hits.md)); the overall arc in words, each word
  with the number that chose it and its source in film, design or colour theory; and, when a file's
  colour range label disagrees with its picture, that its contrast and colour are off and how to
  correct it ([docs/colour-range.md](docs/colour-range.md)).
- `shots.csv`: every hard cut found again to the frame, each shot's start, length and
  palette, and whether the cut landed on a beat of the music (the beat tracked from the sound
  itself), with how many did against what chance would give; and each shot's scale (close-up,
  medium, wide) from the size of the largest face in it.
- `story.md` and `story.json`: the brief and the evidence for the report's **Story and
  critique** (plot, characters, structure, form, theme, tone and genre, a judgment). reelreader
  does not see what is in a video, so the agent running the skill writes the critique from the
  sheets, in the order art critics are taught (describe, analyse, interpret, judge), and
  reelreader checks every time it cites against the clip (`docs/critique.md` says why).
- `best.mp4` and `best.png`: the clip's strongest 10 to 15 seconds and its strongest frame.
- `design.json`, `palette.png`: the reads as data, for comparing two films.

## Commands

```
reelreader <file or URL> [--out DIR] [--from S] [--to S] [--crop x,y,w,h]
reelreader <file> --vs <reference>          # the gaps against a reference, biggest first
reelreader --before A --after B             # what changed between two films (both read at once where there is room; --jobs 1: in turn)
reelreader <file> --keep NAME               # keep it in your reference library
reelreader <file> --liquid | --general      # the liquid or the general read, whatever the footage shows
reelreader <file> --no-report               # no report.html, best.mp4 or best.png
reelreader <file> --no-faces                # no shot scale read (and no model fetched)
reelreader <file> --cuts transnet           # cuts and dissolves read by TransNet V2 (a model, fetched once)
reelreader <file> --expressions             # also what the largest face expresses (a second small model)
reelreader <file> --no-text                 # no on-screen text read
reelreader <file> --no-probe-arc            # no arc probe (3 short windows across a long file, on by itself past 150 s or a --to)
reelreader <file> --no-structure            # no cells/edges/specks read (off by default with --general --metrics-only)
reelreader <file> --work-width 1920         # read cells, edges and specks at this width, not 640 (fine detail; slower)
reelreader <file> --cadence-max-sec 60      # the frame cadence read on the first 60 s only
reelreader <file> --ffmpeg-threads 2        # each ffmpeg to 2 threads (for batches side by side)
reelreader <file> --no-hwaccel               # heavy 4K 10-bit HEVC (a phone's) not decoded on the Mac's video chip
reelreader <file> --metrics-only            # the numbers only: stats.tsv, shots.csv, design.json, summary.md
reelreader <file> --no-frame-exact          # cut times to the sample (no second decode for them)
reelreader <file> --advanced                # and what is heard and said: describe.json (see below)
reelreader advanced --check                 # which advanced reads this machine can make, how to add the rest
reelreader --critique critique.md --out DIR # check a written critique against that run, put it in its report
reelreader <file> --subs clip.srt           # a transcript for the story brief and the script's arc (clip.srt beside it is found)
reelreader --batch <folder | playlist | list.txt> [--rank score|colour|motion|pace|beat] [--group NAME] [--no-rate-clip]
reelreader --batch <folder> --jobs 3        # three clips at once, each in its own process; the same files as in turn
reelreader benchmark <folder | batch.json> [--name NAME]   # a reference set of clips of one kind
reelreader compare <file | batch folder> --against <benchmark.json | folder>   # percentiles among them
reelreader duel <folder> [--bar <folder>] [--champion ENTRY] [--pairs 16] [--mute] [--picks picks.json]   # a blind side-by-side page
reelreader duel --score picks.json [more.json]   # who wins, the bar win rate, and why
reelreader beside <clip> <show> [<show> …] [--json]   # the clip's colour and detail set beside a show's
reelreader duel <folder | round folder> --judge claude|ollama:MODEL|"COMMAND" [--taste FOLDER] [--reads]   # the autorater
reelreader bubbles <clip> [<show> …] [--out DIR] [--json]   # every bubble and drop measured and followed, beside a real show's
reelreader --refit [ratings.json]           # fit the report card to your own ratings
reelreader --notes [ratings.json]           # what your rating notes keep saying
reelreader --refs | --selftest
reelreader agree cuts --truth key.json run/design.json other-tool.csv   # cuts against a key: P, R, F1
reelreader agree scores table.csv --target mos [--group source]    # rho, tau, PLCC with a 95% interval
reelreader agree run <file> [--ref original]  # run the reference tools you have installed on it
reelreader install [--agent codex|antigravity|claude|all] [--project [DIR]] [--force]
reelreader update | --version                # every installed copy to this version; which version this is
```

**Against clips of its own kind.** `reelreader benchmark` reads a folder of clips you chose
(the best cooking shorts you can find, your own past edits) into `benchmark.json`, numbers
only, and `reelreader compare` places a clip among them: for pace, shot length, cuts on the
beat, motion, colour, loops and the rest, its percentile, the set's median and middle 80%, and
which side it falls on when outside it ("faster cutting"). It never says which side is better;
that depends on the kind of video.

**Batch runs and your own eval set.** `--batch` watches every clip in a folder, a playlist or a
list of paths and links, and writes one ranked table (`batch.md`, `.csv`, `.json`), an
`index.html` linking each clip's page, and `rate.html`: a page that plays each clip beside its
sheet, takes a mark from 1 to 5, a note, and notes pinned to moments, and saves
`ratings.json`. It runs from the disk with no server and sends nothing anywhere. `--refit`
fits the report card's bands to the clips you rated highest and says how well the fit agrees
on clips left out of it; later runs grade with your fit only when that agreement holds. When
you rate clips from different sources (your own takes and the films you measure them against),
give each round a group (`--batch takes/ --group take`, or `"group"` on an entry): the refit
then takes its bands from the best of each group and decides on the agreement inside the
groups, so a card that only tells one source from the other is not taken for one that ranks
your takes. It also lists the measures that follow your marks, each with how often shuffled
marks do as well, and writes every figure to `card-fit.json` for other programs. A ratings
file may also be a list of rows (`[{ "key": …, "overall": … }]`), as a database exports it.
`--notes` groups what the notes keep saying, and flags a theme on three clips or more as a
candidate fault check.

**Which one is more amazing: duels.** No number here says a film is amazing; people do.
`reelreader duel mine/ --bar the-best-i-know/` makes `duels.html`: two clips at a time, the same
length and loudness, no names, "which would you stop and watch?", a Wow button for each, and
one tap for what decided it. `duel --score picks.json` turns the picks into a standing with the range they
leave open: the **bar win rate** (how often yours is picked over the best you know; 50% is a
draw), the wow rate, what the bar wins on, and, with `--champion`, whether a new version has
earned the old one's place.

**The autorater.** `--judge claude` (your own Claude Code) or `--judge ollama:MODEL` has a model
answer the same pairs, each asked both ways round, and writes its own standing and a list of the
**losses**: what each clip lost to, why, and what the winner measured differently. Give it
`--taste` and a folder you have already rated: between two versions it matched the person
on 16 of 22 pairs that way, and on 11 of 24 without. It is not yet proven: on a later round it
always took the reference clip. Its picks never mix with yours; the score
says how often the two agree. How to run a round and climb with it: [docs/duels.md](docs/duels.md).
`reelreader taste` learns from your picks, to
guess the next round before you see it and to choose which pairs to ask; it says each time how
well it guesses, which so far is not well: [docs/taste.md](docs/taste.md).

**Bubbles and drops.** `reelreader bubbles mine.mp4 show.mp4` finds every bubble and drop with a
closed round outline and measures it: width, the width and darkness of its rim, how bright its middle
is, how it moves; how much of the dish they cover, how many appear, join and pop, and how much of the
picture's contrast they hold for their size. With one or more shows after the clip it says where the
clip's bubbles are far from theirs, furthest first. What it reads on seven clips of real dishes, and
what it cannot see: [docs/bubbles.md](docs/bubbles.md).

**Beside a real show.** `reelreader beside mine.mp4 show.mp4` sets one clip's colour and detail
beside another's and says where it falls short, in plain measures: tonal range ("washed out beside
it: tones from 0.44 to 0.73 of full against 0.15 to 0.89"), strength of colour, how many hues, contrast
between neighbouring areas, how much of the frame is coloured; fine detail, how much of the frame has
it, and how wide the edges are. It is not a judge and is fitted to no one's picks. On six pairs two
people judged, it falls short on colour in the three pairs both gave to the real show, and on detail
in the two of those where detail was a reason, with one miss the other way: [docs/beside.md](docs/beside.md).

**Shot scale and the face model.** Each shot is graded extreme close-up, close-up, medium
close-up, medium, full or long from the height of the largest face in it, by a small face
detector (YuNet, MIT licence, 227 KB) that reelreader runs itself, in plain JavaScript, with
no package to install. The model is fetched once, on the first run, from the OpenCV model zoo
at a fixed commit, checked against its SHA-256 and kept in your cache folder
(`~/Library/Caches/reelreader` on a Mac, `~/.cache/reelreader` elsewhere, or
`REELREADER_CACHE`). Offline, point `REELREADER_FACE_MODEL` at a copy; `--no-faces` skips the
read. It finds that a face is there and how big, never whose, and keeps nothing of it. A shot
with no face has no size: it reads "no face" and is left out of the close, medium and wide
shares. A frame wider than 16:9 is sized as it plays, letterboxed on a 16:9 screen. Where YuNet finds no face, a second small model
(Ultra-Light-Fast-Generic-Face-Detector, MIT licence, 1.6 MB, fetched and checked the same way;
offline, `REELREADER_PROFILE_MODEL`) looks for a face turned away, in profile; a find counts
only when its shot holds a person and a face is beside it a moment before or after, and the faces
line says how many were found turned away. `weights.profile.on: false` turns it off.

**People with no face showing.** On the frames where no face is found, a small body detector
(NanoDet, Apache 2.0, 3.8 MB, from the OpenCV model zoo, fetched and checked the same way;
offline, `REELREADER_PEOPLE_MODEL`) looks for people seen from behind or turned away. The `people`
line gives the share of the running time with a person in it and how many were seen without a
face, and a shot sized by a body says so ("medium, from a body, no face showing"). It adds about
a twentieth of a second for each such frame, counts crowds low, and does not run on liquid light, where it
takes glowing round forms for bodies. `weights.people.on: false` turns it off.

**Cuts by TransNet V2.** `--cuts transnet` has TransNet V2 (Souček and Lokoč 2020, MIT licence,
code and weights) read the cuts and dissolves instead of reelreader's own rules. It sees every
frame, so it finds the cuts the rules miss (into a fast shot, to black) and most dissolves, and
puts each hard cut on its frame. reelreader runs it itself, in plain JavaScript with a small
WebAssembly kernel, with no PyTorch and no package to install; it matches the PyTorch port's
predictions to within 0.0000003. The weights (30 MB) are fetched once from the PyTorch port's
wheel on PyPI, checked against PyPI's SHA-256 and kept in the same cache folder; offline, point
`REELREADER_TRANSNET_MODEL` at a copy of the wheel or its `.pth`. It reads about 26 frames a
second on four cores (a third of PyTorch's speed), so it is off unless asked for; without the model the run goes
on with the rules' cuts and says so. On old tape, where a switch between feeds leaves a few frames of torn
picture and the network fires on the tear and again on the settle, the two are folded into one cut,
and a tear that returns to the same picture is no cut at all (weights `transnet.dropout`).
To keep it on, put `"cuts": "transnet"` in your config; `--cuts own` turns it off for one run.

**Faces on screen, turned to the camera, and expression.** From the same faces, the summary's
`faces` line and design.json's `scale.faces` give how much of the running time a face is on
screen, and how often the largest face is turned to the camera, from its eyes, nose and mouth
(the head, not the gaze: an eye is a few pixels at this size). `--expressions` adds what that
face expresses (angry, disgust, fearful, happy, neutral, sad or surprised, each with the
model's probability) from a second small model, opencv_zoo's facial expression model (Apache
2.0, 4.8 MB), fetched and checked the same way (`REELREADER_EXPRESSION_MODEL` offline). It is
off unless asked: it names what a face shows, never what a person feels.

**On-screen text.** reelreader finds the words put on the picture (captions, titles, lower
thirds, a corner logo) in plain JavaScript, with nothing to install: when each piece appears,
how long it stays, where it sits and how much of the frame it covers, and whether a run of
them is burned-in captions. It reads the words themselves only with a reader already on your
machine: Apple's Vision on a Mac (part of macOS), else Tesseract if it is on your PATH
(`brew install tesseract`, `apt install tesseract-ocr`). Tesseract reads every language you
have installed for it (`REELREADER_OCR_LANGS=eng+chi_sim` picks). `REELREADER_OCR=off` keeps it to
finding; `--no-text` skips the read. It finds straight, high-contrast text laid on by an
editor; text in the scene (a sign, a T-shirt) it mostly misses.

**Graded against reference tools.** `reelreader agree` sets reelreader's reads beside the
tools a video person already trusts, with the numbers their own papers use: cuts against
PySceneDetect and TransNet V2 (or a key) as precision, recall and F1; a quality measure against
VMAF, a learned quality model or a rated set's opinion scores as Spearman's rho, Kendall's tau
and Pearson's r, with a bootstrap interval and a shuffled p. The tools are your own installs,
run only by `agree run`; none ships with reelreader. What they agree on, with the numbers:
[docs/agreement.md](docs/agreement.md).

**Advanced mode: what is heard and said.** `--advanced` adds reads made by models on your own
machine, and writes them as evidence with its source to `describe.json` beside the watch, with
an "Advanced reads" section in the summary. Each read is optional, and `reelreader advanced
--check` says which are connected and how to connect the rest. Nothing leaves the machine.

- **sound**: what is heard, every half second (speech, music, applause, a tone, noise,
  silence and the rest of AudioSet's 521 classes), by YAMNet (Apache-2.0, 15 MB), run in plain
  JavaScript like the face model and fetched once the same way (`REELREADER_SOUND_MODEL` names a
  copy). Its scores match TensorFlow's run of the same weights to 0.0002.
- **speech**: what is said, word by word with its times, by
  [whisper.cpp](https://github.com/ggml-org/whisper.cpp) when you have it (`brew install
  whisper-cpp` on a Mac) and a model in your cache folder's `whisper/` (or
  `REELREADER_WHISPER_MODEL`): `ggml-base.en.bin` (140 MB) or `ggml-large-v3-turbo.bin`
  (1.6 GB). Not fetched for you.

Each answer is cached per shot under the cache folder's `describe/`, so a second run of the
same clip makes no model calls. Reads that would use a cloud service will run only on your own
account, with a key from your environment or your Keychain; reelreader ships no key and runs
no service, so it never pays for, or sees, your use.

## Liquid or general

Most footage gets the **general read**. A **liquid read** adds what was calibrated on real
liquid light shows (overhead projections of oils, inks and water on glass): a physics read of
the fluid's own flow, technique guesses, and a seven-canon report card. reelreader reads a clip
as liquid only when it shows one (one take, motion of its own rather than a camera move,
coloured light on a dark ground); the summary's **Read as** line says which it chose and the
numbers that chose it. `--liquid` or `--general` decides instead, and so does `"mode": "liquid"`
in a `<clip>.info.json` beside the file, for one clip of a folder.

## The judging skill

[skills/reelreader/SKILL.md](skills/reelreader/SKILL.md) tells Claude how to run reelreader,
in what order to read what it makes, and how to judge a clip for the person asking: lenses
for an editor, a colourist, a VJ or liquid light artist, or anyone. Its honesty rules come
first: every claim carries its evidence, a measure the footage flags is reported as flagged,
one take is one take, and the numbers miss faults that your eyes must not. It comes with:

- a helper agent that watches long or several videos in its own context,
- a words guide (where every word in a summary comes from),
- a worked example, and a guide to building an eval set from your own ratings,
- a **test set** of four short clips with known answers (an animated short, a good liquid
  take, the same take frozen for five seconds, the same take turning like a record), each with
  the trap a careless read falls into. Hold Claude's account to the key before trusting it on
  your footage.

## Its config file

Every field is optional. `reelreader.config.json` in the folder you run from (or `--config
FILE`, or `$REELREADER_CONFIG`):

| Field | What it says | With no config |
|---|---|---|
| `references` | the reference library's folders, in order (`~` and `$ENV_VAR` entries allowed) | `~/reelreader-references` |
| `fetch` | for a link this machine is refused: which machine to fetch it on, its folder, where its `yt-dlp` and `ffmpeg` are | plain `yt-dlp` into `~/reelreader/<name>` |
| `settingsMap` | a module turning `--vs` gaps into your app's settings ("Settings to try") | no such section |
| `scratch` | the temp folder name used when `--out` is not given | `reelreader` |
| `mode` | `auto` (the footage decides), `liquid` or `general` | `auto` |
| `faults` | your own words for faults in rating notes, by fault: `{ "freezes": ["einfrieren"] }`, or a new fault of your own | the English list |
| `cuts` | `own` (reelreader's rules) or `transnet` (TransNet V2, above), used only from a config named with `--config` or `$REELREADER_CONFIG` | `own` |
| `weights` | your own numbers for any read's weights and thresholds (the card's bands, cut bars, voice gates...), used only from a config named with `--config` or `$REELREADER_CONFIG`; `reelreader weights` prints every default, [docs/weights.md](docs/weights.md) lists them | the defaults in the code |

The details of each field are at the top of [scripts/watchconfig.mjs](scripts/watchconfig.mjs).

## Fetching videos

```
reelreader fetch <link>... --out films     # or a list.txt with a link a line, or a playlist
reelreader fetch --check                   # is this machine set up for YouTube?
```

`fetch` keeps the videos themselves. YouTube links go 20 seconds apart (`--wait` changes it), a
dropped connection is tried once more, and running the same line again fetches only what is
missing. When a link fails, here or when watching one, it says why in plain words and prints the
command that fixes it. Most often that is an out-of-date `yt-dlp`, which looks like a fault in the
video ("Requested format is not available"). If YouTube asks this machine to prove it is a person,
the rest of the run's YouTube links are left for later. More in [docs/fetching.md](docs/fetching.md).

## Limits

- **YouTube downloads only from a home connection, and not many at once.** YouTube answers a
  cloud or datacenter address, and a home one after a run of downloads, with "Sign in to confirm
  you're not a bot". reelreader then saves the stills YouTube
  serves to anyone and prints a one-line fetch to run on a computer on a home connection; bring
  the file back and watch that. Never hand it YouTube cookies: they are a login.
- **Vimeo can't be fetched.** It asks every visitor to sign in and its copies are DRM-locked.
  Use a screen recording of your own playback, or a file the maker sends.
- **Only analyse videos you have the right to.** Your own footage, films you have licensed or
  been sent, Creative Commons or public-domain work. Downloading from a platform is bound by its
  terms. A reference kept in the library holds frames of someone else's film: keep it private.
- **It measures; it does not judge content.** No people, objects, text or speech: Claude reads
  those from the sheets. A read from one take may vary from take to take, and the summary says
  which words did.
- **The report card is calibrated on two real liquid light shows.** Treat it as a description
  against those shows, not a quality score, until you refit it to your own ratings.
- macOS, Linux, WSL and native Windows. CI runs `npm test` on Linux and on Windows for every
  change; the owner's Mac runs it by hand.

## Tests

`npm test` runs the self-test, the tests that make their own clips or use the test set (with
nothing but Node and ffmpeg) and `scripts/repotest.mjs`, which holds the package whole: every
module packed, every test run, one version everywhere, the command working through npx, the
skill zip running from its own folder, the Codex and Antigravity plugin files made from one
source (about ten minutes). `scripts/watchinstalltest.mjs` installs and updates the skill for
each agent in a made-up home folder.

The known-answer reel (18 made clips whose answers were planned before they were drawn, graded
by `scripts/watchknowntest.mjs`) is also a public dataset, MIT, for grading any video tool:
[omnibrains/reelreader-known-answers](https://huggingface.co/datasets/omnibrains/reelreader-known-answers)
on Hugging Face. How it was made: `docs/known-answers.md`.

## Use it from code

The modules are plain ES modules and can be imported by path, for a program that films its own
takes and wants the numbers:

```js
import { watchVideo } from 'reelreader/scripts/watch.mjs';
```

Exported names and their arguments are the package's API: a change that breaks one is called
out in [CHANGELOG.md](CHANGELOG.md). Put a `reelreader.config.json` in the folder you run from
to give it your reference library and your app's settings map.

## Where it comes from

reelreader began as the way the ChromaGlass liquid light show judged its own picture against
real liquid light shows, and lives on at [omnibrains.org](https://omnibrains.org). The comments
in the code keep the reasons each measure is the way it is, and the plan items they came from.
Since 0.2.0 this repository is where it is made: issues and pull requests are welcome here.
[PLAN.md](PLAN.md) says what is open.

## Licence

MIT (see [LICENSE](LICENSE)). The test clips keep their own licences, listed in
[skills/reelreader/testset/README.md](skills/reelreader/testset/README.md).
