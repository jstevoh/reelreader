# Taste: a small model of one person's picks

[Duels](duels.md) say which of two clips a person takes. `reelreader taste` learns from those
picks which way that person leans, to do two jobs: guess a round before they see it, and choose
the pairs whose answers would teach it the most.

```sh
reelreader --batch clips/ --out reads/                                     # the movement of every clip
python docs/fingerprint.py fingerprints.json clips/*.mp4                   # optional: a video model's view
reelreader taste --evidence reads/ --evidence fingerprints.json picks.json # how well does it guess?
reelreader taste --evidence … picks.json --next 16                         # what to ask next
reelreader duel clips/ --plan pairs.json --mute                            # ask it
reelreader taste --evidence … picks.json --guess round-2/duels.json        # guess before they pick
reelreader duel --score picks-2.json taste-picks.json                      # and see who was right
```

## What it learns from

- **Picks**, from any number of rounds, or marks: `{ "marks": { "CLIP": 4 } }`, one file for each
  sitting. Marks from two sittings are not compared with each other.
- **Evidence** about each clip, by name: `{ "clips": { "glow--1": { "entry": "glow", "movement":
  { "speed": 2.1 }, "fingerprint": [0.1, …] } } }`. Named numbers are measures, a list is a
  fingerprint, and each kind has one vote however many numbers it holds. A batch's folder gives
  the [movement read](weights.md) by itself.

`docs/fingerprint.py` makes fingerprints with two published models on your own machine: V-JEPA 2
(ViT-L, MIT), which was trained on video and sees movement, and DINOv2 (base, Apache 2.0), which
sees single frames. It needs Python with `torch`, `transformers`, `numpy` and ffmpeg, and fetches
about 1.6 GB the first time.

## How far to trust it

Every run prints how it did on pairs whose two entries it had never seen judged, in pairs right
and in bits a pair, where a coin scores 1.00. **At 0.95 bits or over it says it is no better than
a coin, and it means it.** Three warnings from the first person it was tried on:

- It guessed 56 of 68 pairs right within one sitting. Marks shuffled among the shows and among the
  takes still gave 45, because "the real shows are liked more" is easy to learn, and did as well
  as the real ones 5 times in 60.
- On duels a month later it was at a coin. Sixteen decided pairs cannot teach a taste.
- Asked about the 14 pairs it was least sure of, its guesses from the picks before them were right
  on 8 of the 13 the person decided (0.95 bits). Pairs chosen that way are the hardest it could be
  given, so this is a floor and not a fair test, but it is still a coin's score. It gave the one
  film that won every pair, with a wow each time, less than even odds each time.

- A page of 31 more pairs made it no better: 9 of the 24 decided, guessed beforehand, and 27 of 53
  over all three pages with each pair's entries held out.

## Clips that should not be compared

Then the person said why it might be: "We shouldn't compare macro to non macro views, they are too
different." Of 70 pairs so far, 19 had set a close-up through a macro lens against a whole plate,
and the macro film had won 87% of them. With those left out the same model, on the same evidence,
guessed 26 of 37 (0.95 bits). Answers flipped at random did as well 8 times in 300, and 47 pairs
drawn at random from all of them never did as well in 100 tries, so it was the mixing and not the
smaller number. It is one person and looked at afterwards: its guesses made beforehand were 7 of 15
on the pairs that did not mix. The person then set films with a band or the room in the shot apart
too, which leaves 39 pairs and a weaker answer, 20 of 30 decided (0.97 bits). So it is a lead, not
a result. The next round is the test.

`--views views.json` gives each clip or entry a view, any word: `{ "glow": "macro", "embers--1":
"wide" }`. Picks across two views then teach it nothing, `--next` never asks for one, and the
report says how many were left out. `unsure` is kept from everything. A round made with
`duel --views` carries its views, so they need giving only once.

## The test, and its answer

It was promised that the model would be dropped unless it beat the autorater (docs/duels.md) on a
round neither had seen. Both wrote their guesses down, then the person judged 39 pairs. Of the 33
decided the taste model had 23, the autorater 24 and 3 ties; against real shows both did worse than
saying "always the show" (8 and 9 of 13, against 10). So the model stays as it is, a way to choose
pairs, and is not to be used for sorting. Where both agreed on two versions of one look they were
right 17 of 19 times, which was noticed afterwards and needs a round of its own.

What the round did give was the person's notes on what they saw. Those became reads: rims that blink
(PLAN R-318), more than one kind of movement at once, texture.

If you try it on your own picks, write its guesses down **before** the person picks, and score them. Its picks are a model's:
`duel --score` prints them beside the person's and never adds them to the standing.

## Choosing the next pairs

`--next` picks the pairs whose answer it expects to learn most from: clips it knows nothing
about, not two it has learned are level. Each pair is chosen as if those before it were
answered, no clip is used more than twice, and `--without glow,embers` holds entries back, which
you want for anything the next test round will use.
