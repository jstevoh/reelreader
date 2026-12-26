# Beside: do a clip's colour and detail hold up next to a real show?

[Duels](duels.md) say which of two clips a person takes, and one tap says why. In a round of six
silent pairs, one of the owner's looks against a real light show of the same kind, colour and detail
were the reasons in four of the five pairs a look lost, and the notes said how: "A has a lot more
contrast and interesting shapes. B is a bit washed out and muddy", and of a close-up, "needs more
defined details - it's blurry". No read said either. The design read called the washed-out look
very colourful (86 against the show's 84), because a pastel is colourful by that measure.

`reelreader beside` is the read for that question. It is a plain measured read: eight properties
of a picture, each set beside the other clip's. Nothing in it is fitted to anyone's picks. (A model
of one person's picks was tried and stopped: it guessed the next round no better than a coin,
[taste.md](taste.md).) It is for checking a fix before a person rates it again: after a change to a
look that was called washed out, does its tonal range now reach the show's?

```
reelreader beside mine.mp4 show.mp4                 # two lines: colour, detail
reelreader beside mine.mp4 show1.mp4 show2.mp4      # beside each, and a count
reelreader beside mine.mp4 show.mp4 --json          # every number
reelreader beside mine.mp4 show.mp4 --out read.json
```

```
soap-film.mp4 beside show.mp4
- colour falls short (behind on 3 of 5, ahead on 1). Washed out beside it: tones from 0.44 to 0.73 of
  full against 0.15 to 0.89. Fewer hues: 2.87 against 6.18. Less contrast between neighbouring areas:
  0.028 against 0.057. Ahead: more of the frame strongly coloured: 49% against 30%.
- detail falls short (behind on 3 of 3, ahead on 0). Fine detail in less of the frame: 22% against 58%.
  Less fine detail: 0.006 against 0.014. Softer edges: 1.20 px against 0.48 px.
```

It exits 0 when it has read both, 2 on a bad call. The verdict is in the words and in the JSON
(`pairs[].colour.verdict`: `short`, `ahead`, `mixed` or `holds`), not in the exit code: a look that
falls short of one show is not a failed run.

## What is measured

Ten moments of each clip, two frames each, 480 wide, black bars left out, in Oklab (lightness and
two colour axes in which equal steps look about equal). Each figure is the median over the moments.

| Measure | What it is | Behind is said as |
|---|---|---|
| `range` | From the darkest tone to the lightest (2nd to 98th percentile of lightness, 0 to 1). | "washed out beside it" when the blacks are raised too, else "a shorter tonal range", with where the tones run |
| `chroma` | How strong the colour is where the picture is lit. | weaker colour |
| `hues` | How many hues the clip has, as an effective number over twelve bands: twelve equal hues count 12, one hue with a trace of another barely over 1. Not counted for a clip with under 5% of its frame strongly coloured. Reported both pooled over the whole clip (`hues`) and as the median per moment (`huesMoment`); comparisons use `huesMoment` whenever more than one moment was read (and fall back to `hues` when each clip has one moment or per-moment counts were not given), saying which one was used and why. | fewer hues (or fewer hues per moment) |
| `contrast` | How far each place differs from its surroundings, a fiftieth of the width around, in colour and light together: areas that stand apart against areas that melt into each other. | less contrast between neighbouring areas |
| `coloured` | The share of the whole frame that is strongly coloured. A mostly black picture has little, however strong its colours. | less of the frame strongly coloured |
| `amount` | Fine detail, about a hundredth of the width across and less, in colour as well as light, counted only as far as the next frame has it too: grain and codec noise are new in every frame. | less fine detail |
| `cover` | The share of the frame, in tiles a twentieth of the width, that holds such detail. | fine detail in less of the frame |
| `edge` | How wide the picture's edges are, in pixels at 480 wide. | softer edges |

Also given, and not counted: `dark` and `light` (the two ends of the range), `grey` (how much of the
lit picture is nearly colourless, said as "more of it greyed" when the clip has 8 points more of it
than the show), `lit` and `held` (how much of the fine detail is still there in the next frame).

A measure is **clearly** behind or ahead when it differs by a quarter (`step`, 1.25 times). That is
a rule of thumb, not a fitted threshold. Colour, and detail, **falls short** when more of its
measures are clearly behind than ahead, is **ahead** the other way round, **mixed** when they
balance, and **holds** when none differs clearly. Every number that decides this can be changed in
a config's `weights.beside` ([weights.md](weights.md)).

## Against two people's picks

The six pairs of that round, each look cut to its show's own size and frame rate, silent, 20 s.
The owner and a second judge each said which was the better light show and ticked the reasons.
"Short" is what `beside` says of the look.

| Pair | Who took the show, and the reasons they gave | Colour | Detail |
|---|---|---|---|
| A thin film, wide, against a projected show | both, clearly: colour and detail from both ("washed out and muddy") | **short**: tones 0.44 to 0.73 against 0.15 to 0.89; hues 2.9 against 6.2; contrast 0.028 against 0.057 | **short** on all three: cover 22% against 58%, edges 1.2 px against 0.5 |
| A close-up of beads against a close-up film | both: detail ("it's blurry"); colour and detail from the second judge | **short**: hues 4.4 against 8.9; tones 0.14 to 0.75 against 0.00 to 0.96; 22% greyed against 6% | **short** on all three: amount 0.007 against 0.026, edges 1.7 px against 0.8 |
| A dark paint look against a 1960s show | both, slightly: colour from both | **short**: hues 1.6 against 7.9 | ahead |
| A poster-coloured pour against a lab's show | level for the owner, the look for the second judge (movement) | mixed: hues 4.7 against 8.1, contrast ahead | ahead |
| A soapy pour against a projected show | the owner took the look (colour and detail among the reasons); the second judge the show (colour) | ahead on range and contrast; behind on how much of the frame is coloured, 16% against 76% | ahead |
| A chemical clock against a 1969 film | neither: both took the look (colour and detail from both) | ahead | **short**: amount 0.009 against 0.018, edges 1.6 px against 0.9 |

- In the three pairs both gave to the show, **colour** was a reason each time (from both in two, from
  the second judge in the third), and colour falls short in all three.
- In the pair they split on, the second judge took the show for its colour and the read says ahead,
  with one measure behind: how much of the frame is coloured, 16% against 76%. That may be what the
  second judge saw; it is a guess.
- Where a judge gave **detail** as a reason for the show (two pairs), detail falls short in both.
- Where the look won or drew, colour is never short.
- **One miss.** The chemical clock won on detail with both judges, and measures less of it than the
  1969 film it beat. That film is fine bubbles in black and white, sharp and all over the frame; the
  look is broad bands with soft fronts. What the judges called detail there is not what these three
  measures hold (PLAN R-396).

Six pairs are six pairs. This is a check that the read says what two people said in words, in the
pairs where they said it; it is not a rate of agreement, and the read is not a judge.

## Limits

- **A fair pair is the caller's to make.** Cut the clip to the show's own size and frame rate, silent,
  and about its bitrate. Both are read 480 wide, where a larger or better-kept file can still be the
  sharper; the read notes when the two files differ in width by more than a tenth.
- **Detail is contrast.** `amount` and `cover` fall when a picture is washed out or drained of
  colour, since fine detail is measured as contrast; `edge` does not move with colour.
- **Hues pooled against per moment.** The pooled count (`hues`) sums hues over the whole clip, so a
  show edited from four single-hue shots reads 4 pooled beside a four-hue single take's 4. The
  per-moment count (`huesMoment`, median over moments with enough strong colour) reads 1 against 4,
  and comparisons use `huesMoment` whenever more than one moment was read, saying so and keeping
  the pooled count beside it. The six judged pairs above still show the pooled hue counts from
  R-394 (PLAN R-399a).
- **Heavy grain.** Speckle that is new in every frame hides the detail under it and reads as sharp
  edges (PLAN R-395). Film grain and codec noise at the level of the six shows above did not.
- **A close-up beside a wide view** is not a pair: the sizes of things differ by the lens, not the look.
- It says nothing of movement, shapes or whether a look answers its music. Those are other reads'.
