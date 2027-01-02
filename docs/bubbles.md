# Bubbles and drops, one by one

What `reelreader bubbles` measures (`scripts/watchbubbles.mjs`, PLAN R-410), what it was checked
against, and what it cannot tell you. Written 2026-12-26.

```
reelreader bubbles mine.mp4                                  # one clip
reelreader bubbles mine.mp4 show1.mp4 show2.mp4 --out look   # beside real shows, with pictures and JSON
```

A clip of 5 to 10 seconds takes about half a minute on one core; `--no-track` (sizes, rims and
the eye, no movement) a few seconds. For the finest rims give it the largest file you have.

## Why

The bubbles of a drawn liquid light show were called too distracting, and the question was what a
real dish's bubbles do that these do not. A first measure by hand gave sizes and rims. This makes
it a command that anyone can run on two films.

## What it measures

A **body** is anything with a closed round outline that stands off its surroundings in light or in
colour: a bubble, a drop of oil or dye, a round hole between drops.

| In `bubbles.json` | |
|---|---|
| `count`, `cut`, `cover`, `walls` | whole bodies at a moment, bodies cut by the frame, the share of the dish both cover, and `'bright'` or `'dark'` when cells were traced between thin shared walls (else `null`) |
| `small`, `middle`, `large`, `largest` | widths as shares of the dish's width (a tenth are smaller, half are, nine tenths are, the largest of a moment including cut bodies whose visible arc spans 120° or more with a tight circle fit) |
| `rimmed`, `rimWidth`, `rimLight` | the share with a dark rim, its width in shares of the radius, its light over the light round the body |
| `centre`, `rimmedCentre` | the light of the middle over the light round the body, for all and for those with a dark rim |
| `whiteDiscs`, `blownIn` | the share holding a flat white disc at the centre, and how much of all the picture's blown white is in bodies |
| `eye`, `pull` | the share of the picture's contrast the bodies hold, and that over the share of it they cover: 1 is no more than their size |
| `light`, `restLight` | how much of that contrast is light and dark and not colour, in the bodies and in the rest |
| `speed`, `own`, `slow`, `fast` | widths a second: the middle body's, and with the whole picture's drift taken out |
| `kicks`, `kick` | how many times a second most bodies are thrown at once, and how fast |
| `appear`, `merge` (a join), `pop`, `unsure`, `seconds` | what came and went, what could not be told, and in how long |

`clip.at` holds every body of every moment (place, width, rim, middle, white, `whiteOff`: how far
off centre its white sits), plus `cutBodies` (bodies cut by the frame, kept out of rims, middles,
white discs, width percentiles, pull and tracking; `width` is `null` when too little of the arc shows
to trust a circle fit, calibrated at 120° / a third of a circle with radial residual under 1.5% of
the radius), `clip.runs` every body followed and every event with its time and place.
Sizes are shares of the dish when a round dish stands in a dark frame, else of the frame (`across`
says which). With shows, a measure is named when it is one and a half times theirs or more and
outside all of theirs.

## What it reads

Seven clips of real dishes, 1 to 10 seconds each, and seven of a drawn show. The films are other
people's, so only the numbers are here.

| Real | bodies | cover | middle, largest | dark rim | rim: width, light | pull | thrown |
|---|---|---|---|---|---|---|---|
| dish of drops in drops, 1969 | 85 | 28% | 3.5%, 23% | 0% | – | 1.2 | 0.3 a second |
| dish of orange drops | 350 | 34% | 1.9%, 14% | 6% | 24%, 63% | 1.0 | no |
| raft, 1969 | 333 | 12% | 1.4%, 8% | 0% | – | 1.4 | no |
| the same raft, later | 465 | 15% | 1.3%, 9% | 2% | 29%, 64% | 1.5 | no |
| two domes among beads | 1600 | 21% | 1.0%, 28% | 21% | 45%, 43% | 1.1 | no |
| foam, close | 238 | 9% | 1.6%, 17% | 15% | 81%, 33% | 1.4 | no |
| one bubble, close | 83 | 3% | 1.3%, 11% | 3% | 54%, 21% | 1.4 | no |

| Drawn | bodies | cover | middle, largest | dark rim | rim: width, light | pull | thrown |
|---|---|---|---|---|---|---|---|
| one look, whole dish | 111 | 3% | 1.0%, 4% | 100% | 62%, 11% | 4.9 | 1.8 a second, at 41% |
| part of it, enlarged | 28 | 6% | 1.9%, 12% | 89% | 68%, 7% | 5.4 | 1.5 a second, at 133% |
| two drops joining | 30 | 6% | 1.3%, 15% | 54% | 51%, 8% | 3.7 | 2.0 a second, at 74% |
| the same look, another take | 72 | 6% | 1.0%, 11% | 32% | 59%, 9% | 2.7 | 2.0 a second, at 32% |
| the same look, close up | 116 | 7% | 0.8%, 13% | 30% | 27%, 37% | 2.1 | 1.8 a second, at 39% |
| a dark-field look | 112 | 2% | 0.7%, 5% | 10% | 60%, 5% | 1.6 | no |
| an oil look | 17 | 3% | 0.9%, 14% | 19% | 26%, 65% | 1.4 | 1.0 a second, at 23% |

So three things set the drawn bubbles apart. They are black and white where a real body is the
liquid's own colours: nearly all with a near-black rim, half with a flat white disc, and in that film
all of the picture's white is theirs. They hold several times their size of the picture's contrast,
where in a real dish the bodies *are* the picture. And they are thrown together about twice a second,
where a real dish drifts; the middle speed hides that. That these are why they distract is a reading
of the numbers: no one has judged a film with one of them changed.

## What it was checked against

`scripts/watchbubblestest.mjs`: discs of known width (within 5%), rims at known widths and strengths
(within 4% of the radius), a drift and an own speed, a pop, a fade, an arrival, two kinds of join, a
kicked plate, a cut, a round dish and black bars. On the real clips the outlines drawn were looked at
by eye, and so were the joins and pops counted on three of them (PLAN R-414):

| | joins that are joins | pops that are pops |
|---|---|---|
| dish of drops in drops | 4 of 5 (one is a haze at the dish's edge) | 0 of 1 (a haze) |
| dish of orange drops | 0 of 2 (drops that touch and stay two) | none counted |
| one bubble in swirls | not looked at (2) | 0 of 2 (bits of a swirl) |

A first count gave 16 joins on the orange drops, nearly all false: a red core lost inside its drop,
or a gap between drops. So a lost body found again beside where it was is not a join, a drop whose
place goes dark with it slid under the dish's edge, and bits longer than one and a half times their
width are not counted. **Joins between clear drops can be believed; on these clips not one counted pop
was sure.** Look at a pop's time and place in `bubbles.json` before quoting it.

## What it cannot tell you

- **Air from oil.** Most of the real bodies here are drops of oil or dye. They say what a dish looks
  like, not that an air bubble has no dark rim.
- **How often bubbles pop.** See above: a count to go and look at. Seconds of film give no rate either. While a plate is being thrown
  nothing is counted, and a froth that turns over within half a second is undercounted.
- **Foam.** Packed cells sharing thin bright or dark walls (a foam or a raft) are now found as the
  regions between walls (`wallCells`, PLAN R-411). A wall map is built by morphological white and
  black top-hat (radius 3 to 10 px scaled with width) followed by a 3×3 closing to seal 1–2 px
  breaks, and a frame is treated as a foam or raft only when at least six interior cells (roundness
  0.85 or more) share at least six edges and 30% of their wall perimeter across un-bridged wall
  pixels (so separate thin rings, separate discs 2 px apart, and three touching discs stay untouched,
  and a made dish of separate bubbles reads as before). Each cell claims its nearest half of the wall
  for width measurement. What is still missed: thin walls that differ only in colour and not in
  lightness, the outer ring of cells of a bright-walled raft on bright liquid (or dark-walled on
  dark liquid) where the outer wall merges into the ground, and partial foam cells cut by the frame
  border (not counted in `cut`). A regular grid of thin lines also reads as packed cells.
- **Bits of texture.** Torn or speckled liquid has round bits and they count as bodies, small ones
  mostly. Read the largest and the big ones first, and open the picture.
- **Small rims.** Under 16 pixels across a rim is not read, and blur widens and lightens the rest: a
  rim in a soft old film was darker than it reads.
- **Pull is a contrast, not where eyes went.** A plain ground gives any body more of it.
- **Cut bodies with steep ovals or short slivers.** A body cut by the frame is found by fitting a
  circle to its visible outer arc (at least 60° and residual within 2.5% of the radius, rejecting
  rectangles, stripes and wavy backgrounds); strongly oval cut drops are missed, and arcs under 120°
  count in `cut` and `cover` but not `largest`. `blownIn` and `pull` still read whole bodies only.
