# Duels: climbing toward amazing

The reads in this tool find faults and describe films. They cannot say a film is amazing, and
they should not be asked to: on public footage the report card followed viewers' marks at a rank
correlation of 0.02. This page is how to get that answer from people, in a form a team can climb.

## The figures

| Figure | What it says | Where it lies |
|---|---|---|
| **Bar win rate** | How often a contender is picked over a clip from the bar. 50% is a draw with the best you know. The one figure to move. | It is only as high as the bar. A bar of middling films is easy. |
| **Wow rate** | How often a contender earned a Wow on its own. | A person's threshold drifts over months. Read it beside the bar's own wow rate from the same round. |
| **What the bar wins on** | Where to work next. | A reason is a guess about oneself. It points; the next round tests. |
| **Champion or challenger** | Whether a new version has earned the old one's place. | At 90%, one replacement in ten is luck when nothing changed. Bring old champions back now and then. |

## A round

```sh
reelreader duel looks/ --bar bar/ --out round-1          # makes round-1/duels.html
reelreader duel --score picks.json                       # the standing
reelreader duel looks/ --bar bar/ --champion glow --picks picks.json --out round-2
```

- **Entries and takes.** `glow--1.mp4` and `glow--2.mp4` are two takes of the entry `glow`. Use
  at least two: picks on one file say that file is better, not that the version is.
- **The bar** is a folder of clips that make the person say wow. Six to ten, of more than one
  kind. Change at most two between rounds, or the figure moves because the bar did.
- **Fair clips.** The page cuts the same length from the middle of each and sets the same
  loudness. Give versions of one thing the same music and start.
- **Matched size, rate and bitrate.** `--match` cuts the larger side of each pair down to the
  smaller's box (never scaling up) and matches video bitrate in two passes. For frame rate it
  halves or divides by a whole number where that lands within 20% of the other clip's (60 to 30
  against 25); otherwise it leaves the rate alone so it does not add uneven frame drops, and
  records what it did and why in `duels.json`. When one clip meets opponents of different sizes,
  it gets a separate cut per target and each pair records its own files under `videos`.
- **Like with like.** A close-up through a macro lens and a whole projected plate are not two
  answers to one question. `--views views.json`, `{ "glow": "wide", "ember--1": "macro" }`, names
  each entry's or clip's view with any word; two views never meet, and `unsure` meets nothing.
- **Sound.** Two films on two songs are partly a duel of songs. `--mute` asks about the picture
  alone; leave the sound in when both sides play the same music or the fit to it is the question.
- **Five answers.** From 1, A by a lot, through 3, no preference, to 5, B by a lot. A landslide and
  a near miss are different news to a [model of your taste](taste.md): made people answering 40
  pairs this way taught it enough for 91.0% of unseen pairs, against 88.7% from plain wins. The
  file keeps `strength` beside the `win` it amounts to, so older rounds still score, and in the
  standing a strong pick is still one win.
- **One reason.** "What decided it?" takes one answer. When it took several, the first person to
  use it tapped detail, movement and shapes on nearly every winner, which says "I liked it".
  "Other" opens a box for their own words, kept as `note` and printed in the standing with its pair.
- **How many picks.** Ten to sixteen a sitting. Over 16 direct picks a version chosen three times
  in four replaces the champion 80% of the time, and one no better slips in 10% of the time.
- **Say nothing first.** The page hides names until the picks are saved. So should you.

## The climb

1. **Aim** at the first reason the bar wins.
2. **Make** four to eight versions: most of them one change from the champion, one of them wild.
   Small changes only ever reach the top of the hill you are on.
3. **Gate** them with whatever says a version is broken. A gate never ranks.
4. **Duel** the ones that pass against the champion and the bar.
5. **Keep or drop** by the score, and write the losses down: they are what stops the same idea
   being tried again in a month.

## The autorater

```sh
reelreader duel looks/ --bar bar/ --judge claude --taste rated/ --reads    # make a round and rate it
reelreader duel round-1 --judge claude --taste rated/ --reads              # or rate one already made
reelreader duel --score picks.json round-1/judge/picks.json                # does it agree with you?
```

A model answers every pair, from the pictures and with no names, and you get a standing without
waiting for a person. Each pair is asked twice with the sides swapped: a clip has to win both
ways, or it is a tie. It stops and starts again where it left off.

- **Who judges.** `claude` is the Claude Code command signed in on your machine, `ollama:MODEL` a
  local model that can see, and anything else is a command of yours that is given the question
  on its input and the pictures in its folder (their paths in `REELREADER_PICTURES`). It runs on
  your account or your machine; reelreader has no key and sends nothing itself.
- **`--taste` is what makes it yours.** It names a folder you have already judged: a round with
  your `picks.json` saved in it, or clips with the `ratings.json` a rating page made. For each
  pair the judge first sees four frames each of clips you thought most and least of (never
  either entry of that pair) and is asked what *you* would pick.
- **What it is worth so far.** One person, two sets: 48 pairs of 15 light-show clips they had
  marked, then a round of new clips they duelled a month later, with the judge taught only from
  the first set. Ties are left out:

| Judge | Two versions, first set | A real show in the pair, first set | Two versions, new round | Version against the bar, new round |
|---|---|---|---|---|
| Asked cold | 11 of 24 | 8 of 22 | 1 of 3 | 8 of 13 |
| Shown that person's taste | 16 of 22 | 19 of 24 | 2 of 2 | 9 of 13 |

  Teaching it helped between versions on the first set (16 of 22, range about 52% to 87%). On the
  new round it took the bar's clip in all 16 bar pairs and missed all four that the person gave
  to a version. "Always the bar" also scores 9 of 13, so that round shows no taste at all.
- **When to trust it.** Score its picks beside yours. Only pairs of **two versions** can earn it
  the job of sorting versions: 20 or more, with the low end of its agreement over a half. The
  score prints the bar pairs apart, beside what always taking the bar would have matched. Its
  bar win rate is not yours: on that round it said 6% where the person's picks said 40%.
- **Its picks never enter your standing**: a hill climbed on a model's taste is the model's hill.
  Check it again every round, since what you like moves.
- **What it cannot see.** Eighteen stills and a one-second burst: no sound, and motion only as
  far as six frames show it.

## Why a clip lost

Every standing, yours or the autorater's, lists its losses. Each says what it lost to, the reason
given, the autorater's own account with a time to look at, and (after `--reads`, which measures
the round's clips) where the winner measured clearly differently. Below them, **what winners have
more of** ranks the measures across all the pairs, each with how often shuffled picks do as well.

Take the reason that repeats, not the one that reads best. An account written by a model is a
description to check against the clip, and a measured difference is something the two clips
differ in, which is not the same as why one lost. The next round, made to test it, decides.

## One person or many

Taste in pictures that people made, unlike taste in faces and landscapes, is mostly each
person's own. One person's picks are the right guide to one person's work and a poor guide to a
crowd's. Before saying "people think", ask ten who have never seen it, and give `--score` all
their files: it prints how often two people agree on the same pair.

## Limits

- Twenty seconds says nothing about how a film builds or whether it can hold a room (PLAN R-272).
- The measures that "follow the picks" are leads. With twenty tried, one will look good by
  chance. Do not tune a film toward one until a second round, made to test it, agrees.
- Clips of other people's films are for judging in private. Do not put them on a public page.
