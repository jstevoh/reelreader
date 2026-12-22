# Build your own eval set

The test set says whether the routine works on four clips someone else chose. Whether its
verdicts mean anything for *your* footage is a different question, and only your own ratings
can answer it. This page is how to walk a person through making that eval set, and when its
answers let a verdict be trusted.

## Why it matters

The report card's bands were set on two real liquid light shows. On anything else, a canon's
score is a distance from those two films, not a measure of what this person likes. The tool
prints how far its scores agree with a person's own ratings (Spearman's rank correlation, per
canon); until that agreement is there, report the measures and leave the verdicts out.

## 1. Pick the clips (with the person)

- **10 to 20 clips** of the kind they judge: their own takes, references they admire, and
  some they dislike. A set of only good clips cannot show that a score tells good from bad.
- **Spread them**: calm and busy, dark and bright, short and long, early and recent work.
- **Put known faults in**: a frozen take, a drained one, one with a seam or a halo, a whole
  picture that turns. The test set's ffmpeg lines make a freeze and a turn from any good take.
- **Keep three or four aside**: rate them like the rest and tick "keep aside" on the rating
  page. A refit never fits on them, so they are the check that agreement was not fitted to the
  clips it was measured on.
- Same window length for each (30 to 60 s), same frame count, and crop each to the picture
  if the camera shows a room.

## 2. Watch them as a batch and rate them

Put the clips in one folder (or a playlist, or a text file with one path or link a line) and
run `reelreader --batch <folder> --out <dir>`. Every clip is watched as a single run would
watch it, into its own folder, and the batch writes a ranked table (`batch.md`, `index.html`)
and a **rating page**, `rate.html`: one file, no server and no account, that plays each clip
above its timeline and contact sheet. It works from the disk on a laptop or a phone.

For each clip the person gives:

- **a mark, 1 to 5** (and, if they have a view, one per canon under "a mark per canon");
- **a note**: what decided the mark ("too even, no build", "lovely slow cells");
- **notes pinned to moments**: tap the timeline under the clip (or pause it), type what
  happens there ("froze", "the colour goes muddy") and press Pin. Each is kept with its time
  on the source's clock, the one the report and the shot list use;
- **keep aside** on three or four clips: rated, but never fitted on (step 5).

Ask them to rate from the clip, not from the numbers in the table, and to say in the notes
what decided the mark. The notes are what you read when a score and a rating disagree, and
across a whole round they show what the tool does not measure yet (step 4).

Everything is kept in the browser as they go. **Save ratings.json** downloads the file;
**Load** takes one back in and merges it, so a round can be finished on another device.

## 3. Where ratings.json goes, and what is in it

`reelreader --refit ratings.json` merges the file into the one in the first folder of the
reference library (`$REELREADER_REFERENCES`, else the config's `references`, else
`~/reelreader-references`), keeping the newest mark for each clip and every moment note from
both. Each clip is a key: the name of its folder in the batch, or the name it was kept under
with `--keep`. The rating page stores each clip's measures under `read`, so the file can be
refitted anywhere without the batch's folders.

```json
{
  "dawn-pour-take3": { "overall": 3, "arc": 2, "note": "too even, no build",
                       "moments": [{ "t": 41.5, "note": "the bloom fades too soon" }], "read": { "…": "…" } },
  "frozen-at-12s":   { "overall": 1, "note": "froze", "moments": [{ "t": 12.0, "note": "froze" }], "heldOut": true }
}
```

`overall` is the mark. The canon keys are `unity`, `complexity`, `intensity`, `arc`,
`surprise`, `musicFit` and `restraint` (the canon names themselves work too). The scale does
not matter for agreement, which compares ranks. `group` names where a clip comes from ("take",
"real show"): a batch run with `--group NAME` writes it on every clip it rates, and the refit
reads within groups (step 5). Other keys (`title`, `updatedAt`, a page's own) are kept and
ignored. A list of rows, `[{ "key": "dawn-pour-take3", "overall": 3, … }]`, as a database or a
sheet exports it, is read the same way.

## 4. Read the agreement, and the notes

Every later run's report card ends with **Agreement with your ratings (Spearman's rho)**: one
figure for the overall mark against the card's mean score, and one per canon the person
marked, each with at least three rated clips and how many. Read it like this:

- **rho 0.6 or more over 8 clips or more**: that canon ranks clips the way this person does.
  Its verdicts can be quoted, saying so ("Arc agrees with your ratings, rho 0.71 over 12").
- **rho between 0 and 0.6, or fewer than 8 clips**: give the canon's measures, not its score.
- **rho below 0**: the canon ranks clips against this person's taste. Say so plainly and leave
  it out.

Then read what the notes keep saying: `reelreader --notes ratings.json` (and `--refit`, and a
batch run once ratings are on file) groups the notes and moment notes into themes, the words
for one fault folded together (froze, frozen, stuck: **freezes**), each with the clips it came
up on, the moments it was pinned to, and the mean mark of those clips against the rest. A
fault named on three clips or more, or any theme on three or more whose clips are rated a
mark lower, is flagged as a **candidate fault check**: something a person sees that the tool
may not measure. Before calling it a fault, watch the pinned moments yourself and say whether
a read already shows it (the Footage read's freezes, the turning read, the dark share).

## 5. Refit

`reelreader --refit` sets the card's bands from the clips this person rated highest (4 and 5
of 5, or their top third) instead of from the real shows the card was calibrated on, and
prints four figures:

- **on clips left out of the fit, one at a time**: the figure to trust;
- **on the clips kept aside**: a second, cleaner check;
- **on the clips it was fitted on**: always flatters a fit; never quote it alone;
- **the real-show card on the same clips**: what the fit has to beat.

It writes `card-fit.json` beside ratings.json. Later runs grade with it, on any footage, only
when its left-out agreement is 0.3 or more over five clips or more, and the card's first line
then says the bands are the person's. Below that the real-show card stays, and the step says
why: rate more clips, spread from bad to good, and refit.

**When the clips come from different sources, give them groups.** A person who rates their own
takes beside the films they measure them against will mark the films higher; an agreement over
all of them then mostly says the card can tell a film from a take, and a fit made from the
clips marked 4 and 5 is the films' bands again. With two groups or more the refit takes its
bands from the best of each group, prints the agreement **within each group** (a rank
correlation inside the group, with each group's own figure) next to the one over all, and
decides `used` on the within figure. Quote the within figure when the question is "which of my
takes is better".

**Measures that follow the marks.** The step then lists the five measures that follow the marks
most closely (within the groups when there are groups), each with how often marks shuffled at
random follow it as closely, and how many of the measures tried would reach p 0.05 by chance.
They are leads: name them, then rate a round on purpose (clips spread from bad to good on that
measure) before calling one a finding.

Every figure is also in `card-fit.json` (`schema` 1): `agreement.leaveOneOut`, `heldOut`,
`inSample`, `stock` (with `p`), `canons`, `within` (`leaveOneOut` and `stock`, each with
`groups`), `groups` (clips and liked clips per group) and `leads` (`measures`: `measure`,
`rho`, `n`, `p`; `tried`; `expected`), for a program that reads the refit rather than its
words.

## 6. When the question is "is it amazing?": duels

Marks are for finding faults and fitting the card. They are poor at the top: most people mark
almost everything 2, 3 or 4, so two versions of one thing tie and nothing says which to keep.
To make something better and better, ask for a choice instead:

1. Put the versions in one folder and the best things the person knows in another (the **bar**:
   films that make *them* say wow, not films that ought to). Name takes of one version
   `glow--1.mp4`, `glow--2.mp4`: two or more each, since one take can be lucky.
2. `reelreader duel versions/ --bar bar/ --out round-1` and have them open `duels.html`. Sixteen
   pairs is about ten minutes. Do not tell them which is which, or what you hope wins.
3. `reelreader duel --score picks.json`. Report the **bar win rate with its range**, the wow rate
   and what the bar won on. Never quote the middle figure without the range.
4. Change one thing, aimed at the first reason the bar wins. Next round, `--champion` the best
   so far and `--picks` the earlier picks. Replace the champion only when the score says so.

**To rate without waiting for a person**, add `--judge claude --taste <a folder they have rated>
--reads` to the command, or run it on a round already made. Say in the first line that a model
rated it, and how often it has agreed with this person on pairs of two versions (matching them
only against the bar shows no taste, since always taking the bar's clip does as well); without `--taste` say it does not know
their taste. Do not show them its picks for a round they have yet to judge.

**To say why something lost**, read "The losses" in the standing. Open the clip at the time given
before repeating an account, and lead with the reason that comes up most.

You may judge the pairs too, from `judge/` (read JUDGE.md there, before you see the person's
picks and without opening the files that name the clips). Your picks do not count; what counts is
how often you agree. Until the score says you may sort versions, do not drop a version on your
own taste, and never call a film amazing on a number from this tool.

## 7. Judge your own judging

The same set tests Claude's accounts, not only the tool's scores. Before seeing the person's
ratings, watch each clip with the skill and give it 1 to 5 with a one-line reason; then
compare ranks with theirs. Where you disagree, read their note: a fault you missed means the
fault check (honesty rule 4) needs doing more carefully; a taste you did not share means the
lens, not the eye, was off. Keep the comparison with the set, and run it again when the
routine changes.
