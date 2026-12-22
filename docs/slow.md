# Slow changes and chapters

`scripts/watchslow.mjs`, PLAN R-275. Added for 0.6.0.

## Why

Some changes on screen are quick (a cut, a splash) and some take their time: a light that
breathes every ten seconds as if under a synthesiser's LFO, a colour that slides from amber to
blue over two minutes, a show that leaves a look and comes home to it. reelreader read the first
kind closely. For the second it had the pace's sections, which come from cuts, and the script's
arc, which comes from subtitles, so a film in one take with no words had no structure at all.

## What it reads

Five measures from every sample: light, amount of colour, hue, motion, sound. Each is counted in
steps, a step being a change a viewer would notice (`weights.slow.steps`). Then:

| Read | Question | How |
|---|---|---|
| Speeds | Does this measure move fast or slowly? | its variance split at 2 s and 10 s by running means |
| Drifts | Does it go one way? | a straight line that explains 80% of it and covers a step |
| Slow cycles | Does it come round at an even period? | the measure folded at each period, each turn predicted from the other turns |
| Plays again | Does a stretch come back later, even flipped or recoloured? | when light and motion change, matched at every distance |
| Chapters | Where does the look change and stay changed? | the best-fitting runs of all measures together, cycles taken out first; a look that returns keeps its letter |

`design.json` carries it as `slow`:

- `scales[measure]`: `range` (5th to 95th percentile, in steps), `fast`, `medium`, `slow` (shares
  that add to 1). Null under 20 s watched.
- `drifts[]`: `measure`, `from`, `to` (seconds), `start`, `end` (its own units; hue in degrees,
  with `degrees` travelled), `steps`, `fit`. Null under 20 s watched.
- `cycles[]`: `from`, `to`, `period`, `cycles` (turns), and `measures[]` with `depth` (trough to
  peak, in steps) and `regularity` (0 to 1).
- `replays[]`: `from`, `to`, `again` (where its second pass starts), `match` (0 to 1). `replayable` is the share of the
  film with enough stirring in light and motion for a replay to show; low, an empty list means
  "could not tell", and the summary says so.
- `chapters[]`: `letter`, `from`, `to`, `look`, and from the second on `change` (`seconds` it took,
  `cut`, `size` in steps, `what[]`). `form` is the letters in order. Null under 30 s watched.

The summary has a line for each, the report a section with the curves over the chapters, and the
story brief gives the chapters to whoever writes the critique.

## How it was checked (2026-12-22)

**Real clips with a known change put on them.** Four public clips (a pitch, a newsreader, a
studio, a singer; YouTube-UGC, CC-BY) laid end to end as 1 2 3 1 4, 20 s each, then changed with
ffmpeg's `eq` and `hue`:

| Put on | Read |
|---|---|
| nothing | A B C A D, edges within 1 s of the joins; no cycle, no drift |
| light on a 9 s sine | light every 9.1 s |
| light on a 25 s sine | light every 25.0 s |
| light on a 9 s sine from 0:50 only | light every 9.1 s, from 0:48 |
| saturation on a 12 s sine | colour every 12.0 s |
| hue turned round every 16 s | hue right round every 18 s |
| light falling steadily | light 0.77 to 0.07, no cycle |

**Not inventing cycles.** None in 112 public clips of 20 s from fourteen kinds of footage, none in
12 runs of 5 and 10 minutes made by laying those clips end to end in random order, and one in
6,000 made random wanders.

**Films and screen recordings.** The Apollo 11 countdown (3:30) reads A B C B C B C D E F G:
black-and-white cameras (B) and colour ones (C) taking turns, then the launch (E) and its climb. A recording of a water simulation
restarted by hand reads a swing in motion every 11.6 s, six times, which is where its bursts are.

**Real light shows, against their frames.** Six (Joshua Light Show, two films of 7 minutes; four
others, 200 s each) and two ChromaGlass takes, in 0.6.0. The two cycles it named were real: a stir
every 62 s and a sound every 8.6 s. Most of the chapter changes looked at were on screen. It missed a
reel that plays twice and used a letter twice too easily. Read again with 0.6.1, the reel's
second pass is found 211.5 s after the first (match 0.91, parts of it flipped or recoloured; the
best false match in any film was 0.48) and both letters are put right. It also missed
changes of form and of the lit area's size, which are below.

## What it cannot see

- What a change means. A chapter is a change of light, colour, motion or sound, and a story can
  turn with none of them moving.
- Form: fine beads giving way to one large pool in the same colours is one chapter (R-276).
- The size of the lit area, and a small new thing arriving in a corner (R-282, R-283).
- A swing in step with the cutting: a period with a cut at the same place in most turns is put
  down to the edit (R-277).
- A swing that wanders in period, as a hand on a dial does, unless its turns still line up (R-278).
- Two or three turns only. Three are needed, and at three the swing must be very even.
