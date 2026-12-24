# The sound's hits, and whether the picture answers them

What the line "picture on the sound's hits" in `summary.md` measures (`design.json` `hits`,
`scripts/watchhits.mjs`, PLAN R-400), what it was checked against, and what it cannot tell you.
Written 2026-12-24.

## Why

Blind pairs of liquid light films made to songs were judged in two rounds (2026-12-23 and
12-24). Between two of our own looks to the same song, the reason written most often for a loss
was the music: "A isn't reactive to the music", "B reacts to the music better", "kinda boring
and not reactive to the music", "there needs to be more movement on the clap", "a little more
movement on the beat". No read could say it. The sync line sets motion against loudness four
times a second: whole sections rising and falling together. The beat sync asks whether cuts and
jumps of motion sit on a steady beat's grid, ten times a second at best. What the judge saw
happens inside a tenth of a second: a drum is struck, and the picture does something on that
frame or it does not.

## What it measures

1. **The hits.** Every peak of the sound's onset envelope at least 10 dB high: a sharp rise in
   level over the three hundredths of a second before. No beat is needed, so a band that drifts
   and a syncopated clap count. Each hit is bass (the band under 150 Hz rose), bright (the band
   over 1 kHz rose, and by more: a clap, a snare, a hat clear of the bass) or neither.
2. **The picture, every frame**, small and grey at sixteen bits: its *form* change (how much of
   its light is somewhere else than in the frame before, in % of all its light, with the two
   frames levelled to one brightness) and its *light* change (how far its whole brightness
   stepped).
3. **Hit by hit**, the biggest form step in the 0.12 s after the hit against the biggest in
   the 0.12 s before. Two windows of one length side by side, so a busy film is busy on both
   sides. A picture that knows nothing of the sound is ahead after as often as before.

The numbers:

| | |
|---|---|
| `answered` of `of`, `p` | hits after which the picture changed more than before, and how likely a coin is to do as well |
| `lift` | the steps after the hits over the steps before them |
| `size` | how much more of the picture's light changed after than before, in % of its light |
| `lagMs` | when the biggest step came, after the hit |
| `verdict` | `none`; `faint`, `clear`, `strong` (lift under 1.25, under 2, over); `light` (the whole light steps and the form hardly does: a lamp, a flash); `late` (ahead after far fewer hits than a coin) |
| `on` | `all`, or `bright` or `bass` when only that kind is answered |
| `light`, `bass`, `bright` | the same count for the whole light, and for each kind of hit alone |

A hit close behind another (0.2 s) is not counted, since the one before is still in its
"before". A hit on a cut is left to the shot list.

## What it was checked against

**Made clips with known answers** (`scripts/watchhitstest.mjs`, 30 checks): shapes that jolt the
frame after every hit read strong at 33 ms; the same jolts half a beat late, or only drifting,
do not; a lamp flashing on the hit is the light's answer; with thumps and clicks in turn and
jolts on the clicks alone, the bright hits are answered and the bass hits are not.

**One build with and without the thing it should see.** A ChromaGlass look filmed to one song,
before and after a press on the glass was tied to the clap:

| | bright hits (claps) | bass hits |
|---|---|---|
| before | 4.3×, 25 of 26, 1.9% of the light | 4.8×, 23 of 24 |
| after | 21×, 26 of 26, 13% of the light | 2.2×, 18 of 24 |

A second look to a second song: 2.1× and 0.5% before, 5.1× and 2.0% after.

**The judge's own words**, on the seven pairs of rounds four and five where the music was
ticked or written about. 20 s films at 60 frames a second:

| Pair | Called more reactive, or picked for the music | The other | Right way round |
|---|---|---|---|
| Mandalas, a steady beat: "B reacts to the music better" | 1.39×, 33 of 40, 1.6% (clear) | 1.11×, 29 of 40, 0.03% (faint) | yes |
| A dark club, a drop: "A isn't reactive to the music" | 1.39×, 30 of 31 (clear) | 1.02×, 18 of 30 (none) | yes |
| A dark club, a drop: "A works better for a club and the music" | 1.41×, 23 of 28 (clear) | 1.02×, 16 of 28 (none) | yes |
| A gallery, a quiet song: "B is kinda boring and not reactive to the music" | 1.13×, 17 of 29 (none) | 0.97×, 14 of 29 (none) | yes, but neither is past luck |
| Round four, a band (fits the music ticked) | 1.21×, 29 of 41 (faint) | 1.06×, 22 of 41 (none) | yes |
| Round four, a band (fits the music ticked) | 1.24×, 33 of 41 (faint) | 1.11×, 25 of 41 (none) | yes |
| Old television looks, a quiet song (fits the music ticked) | 1.03×, 15 of 29 (none) | 1.13×, 22 of 29 (faint) | no |

Six of seven. The miss is to a song without drums (PLAN R-401).

**A second judge** ticked "fits the music" on five of twenty films. Four of the five answer
their hits; of the fifteen not ticked, seven do. Too few to say more than that an answer is
not a promise of a tick.

**Luck.** Each of 51 films' pictures against the hits of the songs it was not made to, at three
offsets: 585 reads. Nine were said to answer (1.5%). 37 were called late (6.3%): the songs
share a tempo, and a look pulsing to its own song is out of step with another the same way on
every beat.

## Reading it

- **Lift and size together.** The two looks the judge asked to move more "on the beat" and "on
  the clap" answered nearly every hit (3.0×, 39 of 46; 4.6×, 29 of 29), with 0.3% and 1.2% of
  their light. The looks called reactive on those songs moved 1.4 to 2.2%. In time, and still
  not much.
- **Size compares takes of one look**, not one look with another: a look of fine moving lines
  changes a third of its light on any frame (PLAN R-404).
- **No answer is the safer reading.** Every look said not to react reads none or faint. A look
  that answers is not thereby liked.
- **A quiet song has little to count.** Twenty soft hits in 20 s, mostly not answered by
  anything; "too few clear hits" or `none` there is not a fault.

## What it cannot see

- A slow answer: a swell that builds over half a second after a note (PLAN R-402).
- Whether the change is movement. A patch that brightens under a press and liquid pushed aside
  by it both change where the light is. ChromaGlass's own check (`npm run beatlock` there) fits
  a slide to each part of the picture and tells those apart on its own plates.
- A clap laid on a kick: at the 8 kHz the sound is read at, it counts as bass (PLAN R-403).
- Fit. Calm pictures for calm music is a judgement, not a count.
- More than the first minute of the span.

## Using it

```
npx reelreader take.mp4            # the line is in summary.md, the numbers in design.json "hits"
npx reelreader take.mp4 --no-hits  # skip it
```

It costs one more decode of every frame of the first minute (about five seconds for 40 s of
1080p60 on four cloud cores) and nothing when the sound has fewer than eight hits. For a look
meant for a room with a beat, compare a new take's `hits.lift`, `hits.size` and, for a clap,
`hits.bright` with the last take of the same look to the same song.
