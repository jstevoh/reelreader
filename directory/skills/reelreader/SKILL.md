---
name: reelreader
description: Analyse any video link or file (a YouTube or other link, a phone recording, a screen capture, a render) as contact sheets, a slit-scan timeline and numbers for motion, colour, light, form, cuts and sound, then judge it honestly for the person asking (an editor, a colourist, a VJ or liquid light artist, or anyone) and say what is in it. Use when someone sends a video or animation, asks what is in it, how it looks, moves, is cut or graded, how two versions differ, or whether a take is good or broken.
---

# reelreader: watch a video, then judge it honestly

Claude reads pictures, not video. reelreader turns a clip into the pictures and numbers that
carry how it looks and moves: contact sheets, a timeline of the whole clip in one image, and
measures of motion, colour, light, form, cuts and sound. It reads **how a video looks and
moves**, never what is in it: no people, objects, text or speech. What is in it comes from
your own eyes on the sheets and stills. This skill says how to run it, in what order to read
what it makes, how to judge a clip for the person in front of you, and, first, what you must
not claim.

Run it however it is installed: `npx reelreader …` (or `reelreader …` after
`npm install -g reelreader`); `node "${CLAUDE_PLUGIN_ROOT}/bin/reelreader.mjs" …` from the
Claude Code plugin; `node bin/reelreader.mjs …` from the root of a Codex or Antigravity plugin
install (two folders above this skill); or `node scripts/watch.mjs …` from its source, or
from this skill's own folder when the skill came as a zip or from `reelreader install`, with
its scripts inside. Below, `reelreader` stands for any of these. This skill is the same in
Claude Code, Codex and Antigravity: where it says Claude, read the agent running it. It needs Node 20 or later and `ffmpeg` with `ffprobe`; `yt-dlp` only for links.
`reelreader --selftest` says at once whether this machine's ffmpeg will do.

## Honesty rules (read these first)

1. **Every claim carries its evidence.** A measured claim names its number ("near black 46%
   of the frame, motion median 1.0"). A seen claim names where ("sheet 2, 0:11.3"). Never
   write a number you did not read, and never describe a long clip from one sheet.
2. **Read the Footage and Read as sections before anything else.** Footage says what the file
   itself does to the reads: letterbox bars cropped, still overlays masked, title cards left
   out, how much of the motion is the camera, and when compression makes detail measures
   unreliable. A measure Footage flags is reported as flagged, or not at all.
3. **One take is one take.** A word marked `(may vary from take to take)` (swells, calm share,
   motion half-life, the strongest moment) did not hold between two takes of the same thing.
   Do not build a verdict on it, and do not call a change real from one take on each side:
   film or fetch a second take first. Near black and hues a frame do hold.
4. **The numbers miss faults; your eyes must not.** The summary describes; it does not
   inspect. It names two faults itself (a `freezes` line when the picture stands still, a
   `turning` line when the whole picture turns as one body), and older versions called the
   test set's frozen take "one steady pace from start to end" and its turned take "fast,
   churning" flow. Every other fault is yours to find. Check every clip for: a flat run in the timeline's motion strip
   (a freeze), the same shapes moved round the centre together from frame to frame (the
   whole picture turning, not the content flowing), the picture emptying to black or to a
   flat field (drained), a ring or halo that sits around every form, a hard seam. When the
   summary and the frames disagree, say so, give both, and trust the frames.
5. **The report card is not a quality score.** Its seven canons are calibrated on two real
   liquid light shows, and only liquid footage gets one. It graded the frozen test take
   exactly as it graded the same take unbroken. Quote it as "the card, calibrated on two
   shows, says …", never as a verdict, unless the person's own eval set agrees with it
   ([evals.md](evals.md)).
6. **Spend images where they count.** The timeline first, then each sheet, then `--at` stills
   only where the sheets point. For several videos, or a long one, hand the watching to the
   helper ([agents/video-watcher.md](agents/video-watcher.md)) so the images stay out of the
   main conversation.
7. **Say the limits of the content read.** The sheets sample the clip (24 frames by default,
   plus one at every cut): name the sampling, and say a shot shorter than the gap could be
   missed. There is no speech or music read beyond loudness, so never report dialogue or
   lyrics, unless a subtitle file gave the run a transcript (story.md's Transcript): then
   quote only from it. Read on-screen text only from a still sharp enough to read. Never name a real
   person from a face.
8. **Liquid or general is a measurement, not a fact.** The **Read as** line says which read
   the clip got and the numbers that chose it. When your eyes disagree, re-run with
   `--liquid` or `--general` and say so: a show edited like a film, or a take that drains to
   black, reads general, and a neon street filmed on a tripod can read liquid (the line warns
   when most of the frame never moves).
9. **Rights and fetching.** Analyse only videos the person has the right to: their own
   footage, films they licensed or were sent, Creative Commons or public domain. YouTube
   serves the video only to a home connection; from a cloud machine the tool saves four
   stills and prints a one-line fetch to run at home. When a fetch fails, pass on the reason
   and the fix it prints; after a bot check, stop fetching from YouTube for an hour or more.
   Several links: `reelreader fetch list.txt --out DIR`. Never ask for cookies (they are a
   login). Vimeo cannot be fetched: ask for a screen recording or the file.

## Run it

```sh
reelreader <file or URL> --out <dir>                    # the read; summary.md, sheets, timeline
reelreader clip.mp4 --out <dir> --from 30 --to 90 --frames 36 --at 41.5,62
reelreader room.mkv --out <dir> --crop 0.52,0.10,0.22,0.40   # only the screen (fractions x,y,w,h)
reelreader clip.mp4 --out <dir> --liquid                # or --general: choose the read yourself
reelreader ours.mp4 --out <dir> --vs <reference dir or kept name>   # gaps, biggest first
reelreader --before A.mp4 --after B.mp4 --out <dir>     # what changed: diff.md, pairs.png
reelreader clip.mp4 --out <dir> --keep <name> --note "why"   # into your reference library
reelreader --batch <folder | playlist | list.txt> --out <dir> [--group take]   # one ranked table, rate.html
reelreader --refit ratings.json                         # fit the card to the person's ratings
reelreader --notes ratings.json                         # what their notes keep saying
reelreader --refs                                       # the library
reelreader --critique critique.md --out <dir>          # check your critique, put it in that run's report
reelreader clip.mp4 --out <dir> --subs clip.srt         # a transcript for the story brief (clip.srt beside it is found)
reelreader --selftest                                   # synthetic clips with known answers
reelreader clip.mp4 --out <dir> --advanced              # plus what is heard and said: describe.json
```

It needs Node 20 and ffmpeg (with ffprobe); yt-dlp only for links. Where it keeps things (the
reference library, where to fetch a refused link, a settings map) is its config file,
`reelreader.config.json`; every field is optional.

## Read it in this order

1. **`timeline.png`**: the centre column of every sample side by side, time running right,
   with a motion strip, a loudness strip and red lines at cuts (a dim band under a
   dissolve). A streak's slope is a speed; a flat stretch of the motion strip is a stillness.
   The shape of the whole clip in one picture.
2. **`sheet-N.png`**: frames at even times plus every cut, stamped with the time.
3. **`summary.md`**, top down: the header (size, length, cuts, motion, sound), **Footage**,
   **Read as**, **Overall** (the whole film's arc and feel in one paragraph), **In words**
   (each word with the number that chose it and its source in
   [watch-words.md](watch-words.md)), **Design** (palette, colourfulness, hues and harmony,
   light, edges, scale, flow lines, forms, symmetry, composition), **Structure and light**
   (what each frame is made of and where its light sits: cells and borders, edge profiles,
   colour by structure, specks, focus and motion layers, the illustrated index; check its
   overlay `structure.png` before you trust a cell count), then **Motion** for general
   footage or **Physics**, **Techniques** and the **Report card** for liquid footage.
   For a still, or a second look at a clip: `node scripts/watchstructure.mjs <file>`, and
   `--vs` against an earlier `structure.json`. When something you can see in a frame (layers,
   rims, specks, glints) has no number in this section, say so: that is a gap in the tool.
4. **Stills** (`--at`) where the sheets say something happens.
5. `stats.tsv` (every sample: brightness, near black, blown, saturation, motion, loudness) and
   `design.json` when a number needs checking against a moment.
6. With `--advanced`, **Advanced reads** in the summary and `describe.json`: what a sound
   model hears (by time, with its score) and what whisper.cpp heard said (word by word). You
   cannot hear; this is the only sound evidence beyond loudness. It is a model's say, not a
   measure: write "the sound model hears music from 0:06" or "the transcript has", never
   "there is music", and check a word that matters against its confidence. A describer
   listed as not connected read nothing: say the sound or speech was not read, not that there
   was none.

For the person, not for you: `report.html` is all of it on one self-contained page (best
moment first, then the timeline, the read, the words, the numbers and every sheet) that opens
on a phone and can be sent as it is, and `best.mp4` / `best.png` are the clip's strongest 12 s
and frame (most motion, colour, lit area and loudness, never a title card). Hand the person
the page; read the files above yourself. `--no-report` skips the three.

## What is in it: the content read

The tool cannot see content; you can. The one thing it sees of what is in frame is a face's
size: the **shot scale** line and `shots.csv` grade each shot from the height of its largest
face (a small detector; it finds that a face is there, never whose). The **faces** line beside
it says how long a face is on screen, how often the largest one is turned to the camera (the
head, not the eyes), and, only with `--expressions`, what it shows (one of seven expressions,
with the model's probability): take a low probability or a small face count as a hint, never
as what a person feels. From the sheets and stills, write:

- **The shots**, one line each, from the cut list in the header: time in and out, shot size
  (wide, medium, close), angle (eye level, low, high, overhead), what is in frame and what
  happens. Take the size from `shots.csv`'s `scale` where it found a face and check it against
  the sheet: the detector is trained on people, so an animal's or a drawn face can read as a
  face, and a drawn face or an extreme close-up cut by the frame can read "no face". "No face"
  is not a size, and those shots are in none of the close, medium and wide shares: grade them
  yourself. A shot that moves in or out is counted by the time at each size. "From a body, no face showing" is someone turned
  away, sized by their body, which is rougher. Cross-check camera moves against the Motion section
  (camera share, zoom, roll).
- **Subjects and setting**: who or what (described, never identified from a face), where,
  day or night, real or animated, graphics or text on screen.
- **Continuity and style**: what repeats across shots, what each cut joins (action,
  reaction, a match on shape or motion), anything that breaks (a jump, a flash frame).

Keep it to what the frames show. "A large white rabbit sniffs a flower" is seen; "the rabbit
is happy" is a reading, and is marked as one.

## Story and critique: what happens, to whom, and what it amounts to

Every run writes story sheets, `story-N.png` (each shot's first, middle and last frame, one row
a shot, five shots a sheet: no shot skipped however short, the frame count growing with the
shots), `story.md` (a brief and the evidence: each shot's times, scale and camera,
the pace sections, the chapters by look, the intensity peak and the calmest stretch, the best moment, and a
transcript when there is a subtitle file) and `story.json`. Whenever the clip tells a story, has
characters or is a piece of film or art the person wants judged (and always for the Anyone
lens on narrative footage), read the story sheets, take the brief's **Look closer** stills
(`--at`: a jump after a still stretch, the longest shots, the intensity peak, the best frame), and write `critique.md` from
them and the brief, then
run `reelreader --critique critique.md --out <the run's folder>`. It checks the critique
against the clip and puts it in report.html as **Story and critique**; it exits 1 and lists
the problems (in the report too) until they are fixed. The method is the one film and art
critics are taught ([docs/critique.md](https://github.com/jstevoh/reelreader/blob/main/docs/critique.md)):
Feldman's describe, analyse, interpret, judge, with Bordwell and Thompson's film form inside it.
Seven `##` sections, in this order:

1. **Synopsis** (describe): the plot as shown, one beat a line, each line opening with its time,
   `- [0:03.8] …`, in time order, from the first shot to the last. Only what is seen (and heard
   in a transcript). No judging words (beautiful, boring, represents …) outside a `Reading:`.
2. **Characters** (describe): who or what, as seen (never named from a face, never a film's
   character name the frames do not show), with a time where each is seen; then, after
   `Reading:`, what they want, what stands in the way, whether they change. No arc is a finding.
3. **Structure** (analyse): set-up, turns, climax, resolution, each with its time, held
   against the pace sections and the intensity peak (say where they agree and where not); and
   story against plot: what the story implies that the plot does not show.
4. **Form and style** (analyse): setting, light, colour, performance; framing and camera;
   editing; sound. Tie each to a time or one of the reads' numbers, and say what it does for
   the story. A camera move the camera lines read while a subject fills the frame is checked
   on the sheets first.
5. **Theme** and 6. **Tone and genre** (interpret): argued from cited moments, marked `Reading:`.
7. **Judgment** (judge): what works and what does not, each by a named criterion (clarity of
   story, economy, performance, craft, originality, fit to its aim), each citing its moment.
   Judge an excerpt as an excerpt. Every change you suggest says why, not only what: what it
   would do for the viewer the piece is aimed at, what it costs (a trim that tightens the middle
   also loses its breath), and what kind of claim it is: **measured** (a read's number),
   **seen** (on the sheets or a still) or **a hypothesis to test** (an editor's hunch: say how
   to try it).

**Generated footage.** When the clip may be made by an image-to-video model, read each row of
the story sheets across, first frame to middle to last, for what a camera cannot do: a
background fixture that bends, slides or changes count (a window, a railing, a lamp); a figure
that splits, merges or gains a limb; a face, a hand or lettering that changes shape inside one
shot. Name each with its shot and times in Form and style, take a `--at` still to be sure, and
say only what the frames show: a soft or blurred frame is not a morph.

Cite every moment as `[m:ss.s]`, `[m:ss.s–m:ss.s]` or `[0:15.1, 0:19.7]`, inside the span
watched. The check holds what can be counted (sections, times inside the clip, order, reach,
citations, the judging-word screen); whether a line is true to the frames is yours.
[testset/general-film-critique.md](testset/general-film-critique.md) is a worked critique
that passes.

## Lenses: judge for the person asking

Pick the lens from who is asking and what for; say which you used. Each lens reads the same
outputs and leads with different ones.

**Anyone (the general read).** What happens, in time order, with the content read (and, for
a story, the Story and critique above); how it
feels from the Overall paragraph (does it build, settle, swell or hold; where its strongest
moment and longest rest fall); the look in one line; one or two things worth changing.

**Editor.** The cut list and cuts a minute; each shot's length and the spread of lengths;
dissolves and how long each runs; where the pace rises and rests (the swells and rests in
Overall, hedged as one take's); whether cuts land on motion peaks or loudness (motion vs
loudness in the header); what each cut joins (the content read). The shot list (summary,
report, shots.csv) gives each cut to the frame, each shot's length and palette, and how many
cuts landed on a beat against what chance gives: quote both, since 3 of 10 on a beat at 120
bpm is chance (28%), not cutting to the music. A batch run puts every clip's in one table.
The pace lines (summary, report's Pace and structure) say how the opening's first 3 s compare
with the rest (first cut, cuts, motion, loudness), the rhythm of the shot lengths (average and
median, spread, whether neighbouring shots are alike, and from 64 shots the 1/f slope), the
sections the cutting falls into by pace, and where cuts, motion and loudness peak together.
They say what the cutting does, never whether it holds an audience: no measure here has been
held against real retention, so do not promise a hook "works".
The hook line (summary, report's Hook section, design.json `hook`) scores the first 3 s out
of 100 from face, motion and cuts, on-screen text and when the sound starts, and names any
part it could not read. Quote the parts with the score; it says what the opening has, not
whether anyone stayed.
The slow-change lines (summary, report's Slow changes and chapters, design.json `slow`) say
what moves over seconds and minutes, which two frames side by side never show. Speeds of
change: which measures move fast and which slowly. Slow cycles: a light, colour, hue, motion or
sound that swings round and round at an even period, as under a synthesiser's LFO, with the
period and how regular it is. Drifts: what goes one way. Chapters: where the look changes and
stays changed, each with a letter; A B A is a look that comes home. Plays again: the same footage run twice. Tell the piece at three
scales with them: the moments, the swings, and the chapters. For a film with no cuts and no
words the chapters are the nearest thing to its story, but they are changes of light, colour,
motion and sound, not of meaning: open the sheets on both sides of each and say what it is for.
The movement lines (summary, report's Movement, design.json `movement`) say how it moves: how
much of the frame, how fast, swirling or not, one way or many, a standing current or one that
keeps changing, an even pace or one that surges and rests; then whether the whole picture glides
(a camera, or a plate moved by hand) or the liquid does it; then when something new appears
inside a shot, and the longest wait for it. The kinds line says how many sorts of movement
share the frame at once (sliding, turning, spreading, stretching, breaking up, still). The waves line says whether places
in the frame speed up and slow down as they move, as water does, or stream at one speed. Where the line says little of the frame could be
followed, watch the clip before saying how it flows. None of it says the movement is good.
The texture line says how much of the lit picture has fine detail that stays from one frame to
the next (so not noise), whether that is lines (rims, threads, combed streaks) or grain (beads,
foam, glitter, pigment), and how fine it is for its size. A smooth render reads as lines, soft for
its size; close footage of real paint as grain, or fine. Whether it suits the piece is yours to say.
A colour range line appears only when the file's range label and its picture disagree, or picture
is cut below black or above white (`range` in design.json). When it says the label looks wrong,
tell the person first: contrast, colour and crushed blacks are off by it, so do not judge the
grade until the label is corrected and the clip read again. No line does not prove the label right.
The blinking detail line (summary, design.json `blink`; a report section when something blinks)
says whether rims, thin lines or small spots go light and dark in step at an even rate while the
picture's own light holds. In a render it is nearly always a fault, a setting driven by the beat,
and people find it distracting; in a film it can be meant. Spots that each blink in their own
time are not seen, so look for those yourself.
The line on the sound's hits (summary, design.json `hits`; a report section when the sound has
hits to count) says whether the picture does something in the tenth of a second after a drum, a
clap or any sharp rise in the sound that it was not doing in the tenth before: how many hits it
answered against the half that chance gives, how many times as much it changed (`lift`), and
how much of its light that was (`size`). Quote the count with its chance, as with cuts on a
beat. It answers "does it react to the music" for music with hits, and only that: a small
thing twitching on every beat reads strongly with a tiny size, so say both; a lamp flashing
in time is named as the light's answer, not movement; a swell that builds over half a second
after a note is not seen, and a song without drums has too few hits to say, which is not a
verdict on whether calm pictures fit it. Where the line splits bass hits from bright ones
(claps, snares), a look can answer one and not the other.
The bubbles and drops of a liquid clip have a read of their own, run by itself:
`reelreader bubbles <clip> [<real show> …] --out <folder>`. It measures each body with a closed
round outline (width, rim, middle, speed), how much of the dish they cover, how many appear, join
and pop, and how much of the picture's contrast they hold for their size (`pull`: 1 is no more
than their size, and seven real dishes read 1.0 to 1.5). Open the picture it writes before quoting
it, since it shows what was counted: it does not know air from oil, and torn or speckled texture
can hold round bits. A counted join or pop is a time and a place to look at, not a
finding (on real dishes most joins between clear drops held and no pop did): look before quoting
one, say how many it could not tell, and give no rate from under twenty seconds.
The camera lines (summary, report's Camera moves) say what the camera does in each shot:
static, pan, tilt, push in or pull out, roll, handheld, and when a move starts and stops
("still, then pan left, then still"), with how fast. From one viewpoint a pan looks like a
truck and a zoom like a dolly, so say pan and push, not which rig; and where a subject fills
the frame and moves, the read follows the subject, so check the sheets before calling it a
camera move. Whip pans are not read yet (they smear and read as "not read").

**Colourist.** The palette and each colour's share; colourfulness on the Hasler–Süsstrunk
scale; the two strongest hues' angle (analogous, complementary) and the warm share; luminance
percentiles, near black and blown (crushed blacks and clipped highlights); RMS contrast; how
the light and colour drift across the film (Overall); whether shots match each other (the
batch's per-shot palettes, or `--before/--after` on two grades). Check skin and memory
colours on stills, never from the palette alone, and say when compression flags the detail.

**VJ or liquid light artist.** Use the liquid read (`--liquid` if the Read as line said
general). The fluid's own flow speed, the share of change that is material carried rather
than fading in place, turnover and lifetime, each against the range real shows read (the
summary prints it); edges and form scale (cells, threads, a combed field); motion vs loudness
(real shows do not follow the beat: a high number is a style, not a merit); then the faults
of rule 4, which a performer's audience sees first. The report card comes last, under rule 5.
For video QA of any rendered output the same fault list applies.

## Comparing two films

- **Reference against yours**: run both with the same `--frames` and windows of the same
  length, yours with `--vs` pointing at the reference's out folder or kept name. The gaps come
  ranked in just-noticeable steps, biggest first; name the two or three that matter and the
  frames that show them.
- **Before and after**: `--before A --after B` writes `diff.md` (changes ranked, what held,
  words near an edge, how each felt), `diff-timeline.png` and `pairs.png`. The sound is
  compared too (loudness, its spread, tempo, cuts on the beat, picture and sound together), and
  the diff says when only the sound changed: two mixes over one picture. Two takes of one
  look also differ: a change counts when it is bigger than the take-to-take spread (rule 3).

## The helper and the words guide

- [agents/video-watcher.md](agents/video-watcher.md) watches one or more videos in its own
  context and returns a written account with numbers. Install it as an agent, or hand its
  text to a subagent as the prompt, with the videos and the lens.
- [watch-words.md](watch-words.md) is where every word comes from (Laban's Effort factors for
  motion, Itten's contrasts for colour, Ching, Greenberg and Arnheim for form and composition,
  the wet show's own words for liquid footage) and which measure decides it.

## Check yourself: the test set and your own eval set

- [testset/README.md](testset/README.md) holds four short clips with known answers (an edited
  cartoon, a good liquid take, the same take frozen, the same take turned as a whole) and a
  linked real show. Watch each with this skill and hold your account to the answer key before
  you trust the routine on someone's footage.
- [evals.md](evals.md) walks a person through building an eval set from their own clips: the
  rating page a batch run writes, `ratings.json`, the agreement every later run prints, and
  when a verdict can be trusted.
- [example.md](example.md) is one worked account, with the lens, the content read and the
  honesty notes in place.

## Writing the account

Lead with what the person asked. Then: what happens (the content read, in time order); how it
moves and feels; the look; the lens's points, each with its number or its frame; the faults
found or the faults checked for and not found; and what you could not see (no audio, a clip
too short for motion, the camera's share, compression). Keep it under about 500 words a video
unless asked for more. Give the paths of the sheets and stills you relied on, so they can be
shown.
