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
- **Sound.** Two films on two songs are partly a duel of songs. `--mute` asks about the picture
  alone; leave the sound in when both sides play the same music or the fit to it is the question.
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

## A model as a judge

`judge/` beside the page holds each pair as pictures and a brief. A model that answers it gets
one line in the standing: how often it picked what people picked. It may sort versions before a
person sees them once the low end of that agreement is over a half across 20 pairs or more. Its
picks never enter the standing, because a hill climbed on a model's taste is the model's hill.
Published figures are a reason for care: a general vision-language model matched experts on video
aesthetics about 60% of the time, where a coin gives 50 (arXiv 2604.28078).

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
