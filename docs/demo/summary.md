# general-film.mp4

- file: skills/reelreader/testset/general-film.mp4
- 320x180 as decoded (stored 480x270), 30 fps, 22.0 s; watched 0:00.0 to 0:22.0 at 10 samples/s (220 samples)
- brightness 0.51; near black 2% of the frame; blown 6%; saturation 0.33
- colour: 62% of pixels are coloured; of those green 41%, blue 37%, cyan 14%
- motion (mean % change between samples): median 2.06, 90th 6.26, max 36.14
- cuts: 0:00.7, 0:03.8, 0:09.5, 0:11.3, 0:13.5, 0:15.6, 0:20.0
- shots: 8 shots, average 2.8 s (shortest 0.7 s, longest 5.6 s); no sound, so no beat to cut on
- shape: 5.5 swells a minute (median gap 8.1 s, rise 1.0 s, decay 5.3 s, peak 2.6× the median); calm 47% of the time; motion half-life 0.6 s
- near black 0% to 17% (5th to 95th percentile); 3 hues a frame; 10.9 composition changes and 19.1 cuts a minute
- sound: no audio track
- best moment: 0:08.0 to 0:20.0 (motion 1.4× the clip's median, colour over 68% of the frame (the clip's mean 62%), 4 cuts inside); its frame at 0:17.9

## Footage

- camera motion: 16% of total motion (global translation subtracted)

## Read as

Read as general footage, not a liquid light show: 19.1 hard cuts a minute (a show is one take, at most 2); 2% of the frame near black (a projected show sits on a dark ground, at least 10%). So no physics read, report card, technique guesses or liquid words; `--liquid` reads it as liquid footage.

## Overall

Across the film it builds, starting quiet and gathering toward the end, in surges. Its strongest moment comes about a third of the way in, at 0:06, about three times the usual motion. It rests longest at 0:09, for 4 s. From start to end it darkens and fills with more colour. The picture reorganises 4 times, first at 0:03. The look: several hues set against each other, neighbouring hues, warm against cold, light against dark and filling the frame.

The swells, rests and peak come from one take and may vary from take to take; the look and the light's drift hold.

## In words

- **build**: rhythm (5.45 swells/min) (may vary from take to take) — Francis D. K. Ching
- **colour**: contrast of hue (2.79 hues a frame) — Johannes Itten
- **colour**: analogous hues (hue gap 30°) — Johannes Itten
- **colour**: cold-warm contrast (7.3% warm) — Johannes Itten
- **colour**: light-dark contrast (luminance spread 0.73) — Johannes Itten
- **composition**: all-over composition (spread 0.27) — Clement Greenberg

Read first: the timeline (how it moves over the whole clip), then the sheets.
- timeline.png
- sheet-1.png (10 frames, 0:00.4 to 0:06.8, 1104x1566)
- sheet-2.png (10 frames, 0:07.7 to 0:15.1, 1104x1566)
- sheet-3.png (9 frames, 0:15.6 to 0:21.5, 1104x1566)
- palette.png (the palette, each colour as wide as its share)
- report.html (all of it on one page, for a person)
- best.mp4 (the best moment)
- best.png (the best moment)
- stats.tsv (every sample)

## Design

Medians over 220 samples, with the 10th to 90th percentile in brackets. Definitions: `scripts/watchdesign.mjs`.

- **palette** (share of the whole clip): dark spring green #354e3e 28%, deep spring green #617967 20%, pale azure #97c2e6 16%, white #e5e5e2 15%, light grey #a2aaa0 12%, dark spring green #18261c 8%
- **colourfulness** 51 (35 to 58): averagely colourful (Hasler–Süsstrunk: 33 moderate, 59 quite, 82 highly, 109 extremely)
- **hues**: azure 38%, chartreuse 18%, green 13%, spring green 11%, cyan 10%; coloured 65% (39% to 73%) of the frame; the two strongest 30° apart, analogous; spread 0.23 (0.07 to 0.37) (0 one hue, 1 all); warm 7% (0% to 32%) of the colour
- **light**: mean luminance 0.52 (0.37 to 0.69); 5th to 95th percentile 0.18 to 0.92; RMS contrast 0.23 (0.18 to 0.26)
- **edges**: 1.82% (1.67% to 3.00%) of the frame's width, soft; 18% (11% to 23%) of the frame on an edge
- **scale**: forms hold together over 8.0% of the width across and 6.3% down (about even); 10th to 90th across 5.0 to 15.7%
- **flow lines**: coherence 0.45 (0.36 to 0.58), some lines in one direction
- **forms**: 16 (4 to 27) bright forms a frame, median size 0.11% (0.06% to 0.30%) of the frame; elongation 0.51 (0.39 to 0.71), elongated shapes
- **symmetry**: mirror 0.16 (-0.09 to 0.50), half-turn -0.03 (-0.61 to 0.35): free, asymmetric
- **composition**: light centred at 0.46 across, 0.49 down, spread 0.27 (0.23 to 0.28) (0 a point, about 0.4 even); most light in the centre third (15%)

## Motion

From 143 sample pairs; speeds in % of the frame's width a second. Definitions: `scripts/watchphysics.mjs`.

- **on-screen speed**: median 0.9, 90th 5.7: slow
- **the whole picture moving** (a camera pan, tilt, zoom or roll): 33% of the motion, a straight pan 16%: part camera, part things moving
- **roll**: no steady turn
- **zoom**: none steady
- **drift**: no steady drift up or down
- **how long a view holds**: about 3.1 s before the picture is half unlike itself
- **detail**: spectrum slope -2.81: soft: smooth areas, little fine detail

| time | luma | dark | sat | motion | loud dB |
|---|---|---|---|---|---|
| 0:00.0 | 0.68 | 0% | 0.25 | 0.20 | – |
| 0:00.5 | 0.69 | 0% | 0.24 | 4.32 cut | – |
| 0:01.1 | 0.69 | 0% | 0.24 | 1.21 | – |
| 0:01.6 | 0.69 | 0% | 0.24 | 1.00 | – |
| 0:02.2 | 0.69 | 0% | 0.24 | 0.64 | – |
| 0:02.7 | 0.69 | 0% | 0.24 | 2.72 | – |
| 0:03.3 | 0.69 | 0% | 0.24 | 0.89 | – |
| 0:03.8 | 0.52 | 2% | 0.37 | 5.09 cut | – |
| 0:04.4 | 0.52 | 2% | 0.37 | 0.57 | – |
| 0:04.9 | 0.52 | 2% | 0.37 | 1.19 | – |
| 0:05.5 | 0.53 | 2% | 0.36 | 1.93 | – |
| 0:06.0 | 0.55 | 1% | 0.34 | 4.22 | – |
| 0:06.6 | 0.57 | 1% | 0.27 | 6.07 | – |
| 0:07.1 | 0.48 | 1% | 0.29 | 5.81 | – |
| 0:07.7 | 0.47 | 1% | 0.32 | 2.06 | – |
| 0:08.2 | 0.47 | 1% | 0.31 | 4.24 | – |
| 0:08.8 | 0.43 | 1% | 0.34 | 7.10 | – |
| 0:09.3 | 0.55 | 0% | 0.33 | 5.93 cut | – |
| 0:09.9 | 0.62 | 0% | 0.32 | 0.08 | – |
| 0:10.4 | 0.62 | 0% | 0.32 | 0.09 | – |
| 0:11.0 | 0.50 | 7% | 0.38 | 7.26 cut | – |
| 0:11.5 | 0.32 | 17% | 0.47 | 0.09 | – |
| 0:12.1 | 0.32 | 17% | 0.47 | 0.25 | – |
| 0:12.6 | 0.31 | 17% | 0.47 | 0.19 | – |
| 0:13.2 | 0.36 | 10% | 0.42 | 5.53 cut | – |
| 0:13.7 | 0.44 | 0% | 0.34 | 1.33 | – |
| 0:14.3 | 0.43 | 1% | 0.35 | 5.19 | – |
| 0:14.8 | 0.46 | 1% | 0.33 | 5.92 | – |
| 0:15.4 | 0.42 | 1% | 0.31 | 7.25 cut | – |
| 0:15.9 | 0.38 | 0% | 0.31 | 2.77 | – |
| 0:16.5 | 0.38 | 0% | 0.31 | 3.20 | – |
| 0:17.0 | 0.40 | 0% | 0.31 | 4.21 | – |
| 0:17.6 | 0.39 | 0% | 0.33 | 3.81 | – |
| 0:18.1 | 0.39 | 0% | 0.34 | 3.21 | – |
| 0:18.7 | 0.41 | 0% | 0.33 | 4.30 | – |
| 0:19.2 | 0.43 | 0% | 0.32 | 4.13 | – |
| 0:19.8 | 0.56 | 0% | 0.35 | 7.78 cut | – |
| 0:20.3 | 0.65 | 0% | 0.37 | 2.33 | – |
| 0:20.9 | 0.64 | 0% | 0.37 | 2.63 | – |
| 0:21.4 | 0.64 | 0% | 0.38 | 1.19 | – |
