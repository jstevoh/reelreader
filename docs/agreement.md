# How reelreader agrees with reference tools

ChromaGlass checks its fluid against exact references and prints how far it is from them.
This is the same idea for reelreader: each read it makes is set beside an established tool
that makes the same read, on footage whose answer is known where we can make one, and the
agreement is printed with the numbers those tools' own papers use. The grader is
`reelreader agree` (`scripts/watchagree.mjs`, PLAN R-78); its arithmetic is held to hand-worked
answers in `scripts/watchagreetest.mjs`.

Measured 2026-11-29 with reelreader 0.2.4 (the main branch after #33), PySceneDetect 0.7.3,
TransNet V2 through the `transnetv2-pytorch` 1.0.5 port (MIT, its bundled weights), Netflix's
`vmaf` built from its repository (model vmaf_v0.6.1) and DOVER (its v0.1.0 weights, run on
CPU). Every number below is **measured** on the footage named; none is taken from a paper.
Where a paper's figure is quoted for comparison it says so.

## The short of it

| Read | Reference | Agreement | Verdict |
|---|---|---|---|
| hard cuts | a key exact to the frame (33 cuts in two made reels) | reelreader recall 28/33, no false alarms; PySceneDetect 33/33, TransNet V2 33/33 | **behind**: misses a cut into a fast shot and a cut to black (R-82) |
| dissolves | the same key (13 dissolves of 0.5 to 1.5 s) | reelreader 6/13, PySceneDetect 3 to 5/13, TransNet V2 12/13 | ahead of PySceneDetect, well behind TransNet V2 |
| all boundaries | the same key (46) | F1: reelreader 0.85, PySceneDetect 0.88 to 0.89, TransNet V2 0.99 | |
| all boundaries, `--cuts transnet` | the same key, reels rebuilt from it (2026-12-05) | F1 0.98 (44 of 46, no false alarm) against the rules' 0.85 (34 of 46); the same 44 as the PyTorch port | **caught up** when asked for (R-89) |
| compression (blockiness) | YouTube-UGC opinion scores (36 clips) | rho -0.55 (95% -0.74 to -0.27) | the one quality measure that follows people; DOVER, a learned model, reaches 0.64 on the same clips |
| blur, noise | the same scores | rho -0.23 and +0.18, neither past chance | not yet a quality signal on real footage |
| noise | DOVER's technical score | rho +0.50 (p 0.003) | the "noise" read follows fine detail, which DOVER scores as good: it is not reading noise on real footage |
| blur, cutoff on encodes | VMAF, within each of 12 sources (84 encodes) | blur rho -1.00 on the CRF and the scaling steps alike | **agrees**: a sound read of detail lost within a clip |
| blockiness on encodes | the same | -0.68 on CRF steps, -0.08 on scaling | does not rank encodes; it grades clips |

## Cuts

### A key exact to the frame

There is no public cut set with a clear licence and a key we can ship, so the key is made.
Two reels were cut from the 36 YouTube-UGC clips (CC BY) of the rating pilot: 24 windows each,
1.5 to 4 s long, from different clips, each window one that none of the four detectors cuts
inside (with half a second to spare), joined by hard cuts and by cross-dissolves of 0.5, 1.0 or
1.5 s chosen at random. Every window was rendered alone to an exact number of frames before
joining, so the key is exact to the frame (each reel's frame count read back equals the key's:
1,888 and 2,115 frames); with lengths rounded instead, every tool read the cuts 1 to 2 frames
"late", which was the key's error, not theirs. Reel A is 62.9 s (15 cuts, 8 dissolves), reel B
70.5 s (18 cuts, 5 dissolves). Matching is one-to-one within 0.25 s; a dissolve matches
anywhere inside its span.

| read | hard cuts | dissolves | false alarms | P | R | F1 |
|---|---|---|---|---|---|---|
| reelreader `--general` | 28 / 33 | 6 / 13 | 0 | 1.00 | 0.74 | 0.85 |
| PySceneDetect, content | 33 / 33 | 3 / 13 | 0 | 1.00 | 0.78 | 0.88 |
| PySceneDetect, adaptive | 32 / 33 | 5 / 13 | 0 | 1.00 | 0.80 | 0.89 |
| TransNet V2 | 33 / 33 | 12 / 13 | 0 | 1.00 | 0.98 | 0.99 |

Every tool placed every hard cut it found on its frame (median offset 0.000 s on both reels).
No tool raised a false alarm, but the windows were chosen so that none would, so this key tests
finding a boundary, not keeping quiet inside a shot; the real-footage section below is where
false alarms show.

**What reelreader missed and why** (reel A's `stats.tsv`, sampled 10 a second): at 7.7 s the
picture change jumps from about 1 to 30 at the cut, but the new shot moves fast (6 to 10 a
sample after it), and the detector asks for 4 times the larger side's median plus 1 (about 36 here),
so a cut into a fast shot is missed when the colour rule does not fire too (it did not here); at 22.8 s the same (34 against
about 11); at 29.1 s a cut to a black window reads motion 0 at the cut and after it, so
neither the picture rule nor the `motion > 2` gate lets it through. PySceneDetect's
content detector, which thresholds the HSV change against a fixed level, finds all three. The
fix is R-82: judge a cut into a fast shot against the old shot only, and a cut into or out of
black by its brightness. On the test set's `general-film.mp4` (seven cuts, from the README's
key) all four agree with the key exactly.

### TransNet V2 as reelreader's own cut reader (R-89, 2026-12-05)

`--cuts transnet` runs TransNet V2 inside reelreader (`scripts/watchtransnet.mjs`: plain
JavaScript and a small WebAssembly kernel, no PyTorch), so its cuts become the run's shots,
shot list and report. Both reels were rebuilt from their keys (each key records its windows and
joins; reel A read back at 1,888 frames, as before) and read three ways:

| read | boundaries found | false alarms | P | R | F1 | missed |
|---|---|---|---|---|---|---|
| reelreader `--general` (the rules) | 34 / 46 | 0 | 1.00 | 0.74 | 0.85 | 5 hard cuts (A 7.7, 22.8, 29.1, 30.8 s; B 33.9 s), 7 dissolves |
| reelreader `--general --cuts transnet` | 44 / 46 | 0 | 1.00 | 0.96 | 0.98 | A's 1.5 s dissolve at 30.9 s, B's at 43.1 s |
| the PyTorch port (`transnetv2_pytorch`) | 44 / 46 | 0 | 1.00 | 0.96 | 0.98 | the same two |

Every hard cut is on its frame (median offset 0.000 s). The port scored 45 in R-78's first run;
on the rebuilt reels it finds 44, and reelreader's copy finds the same 44 at the same frames:
its predictions match the port's to within 0.0000003 (`watchtransnettest.mjs` (b)). A's missed
dissolve starts 0.1 s after a hard cut, so the two count as one boundary. The run took 72 s for
reel A's 1,888 frames on four cloud cores (about 26 frames a second, decoding included); the
port, on the same cores, about three times as fast.

### The rules after R-82 and R-84 (2026-12-22)

R-78's reels were not at hand, so two new ones were made the same way: 47 joins each, 0.5 to 1.5 s
dissolves, hard cuts and cuts to and from black, windows from two open films and liquid films.
The rules were built with the first in sight and never the second.

| joins found by the rules | before | after |
|---|---|---|
| reel the build saw | 33 / 47 | 43 / 47 |
| reel it did not see | 32 / 47 | 41 / 47 |
| hard cuts, both | 28 / 30 | 29 / 30 |
| to or from black, both | 24 / 28 | 27 / 28 |
| dissolves, both | 13 / 36 | 28 / 36 |

The finds outside the key (4 and 7) were each looked at: all are joins inside the source films.

### Real footage, no key

On the 36 YouTube-UGC clips themselves, as they are (20 s each, mostly unedited phone footage,
some news and lectures with edits), the detectors disagree with one another more than any of
them disagrees with the made key. Found: reelreader 47 cuts in 16 clips, TransNet V2 63 in 17,
PySceneDetect 109 (content) and 102 (adaptive) in 21. Taking TransNet V2 as the reference
(the best on the key above): reelreader P 0.79, R 0.59, F1 0.67; PySceneDetect content P 0.35,
R 0.60, F1 0.44, adaptive P 0.35, R 0.57, F1 0.44. PySceneDetect's extra cuts are mostly fast
camera moves and lighting changes on phone footage; without a key this says only that
reelreader fires less often and, where it fires, agrees with the learned detector more often
than PySceneDetect does. A hand key for these clips would settle it (R-83).

## Quality against published opinion scores

The rating pilot's 36 YouTube-UGC clips (360p, MOS 1.48 to 4.52 from 100+ raters each, ten
categories; the clips and their scores are CC BY and are not in this repository). Each clip
read with `--general`; DOVER run on the same files as the reference a quality researcher would
reach for. Spearman's rho with a bootstrap 95% interval and a two-sided shuffled-scores p
(2,000 draws each), Kendall's tau-b and Pearson's r:

| measure | rho | 95% | p | tau | PLCC |
|---|---|---|---|---|---|
| DOVER overall (reference) | 0.64 | 0.35 to 0.84 | 0.0005 | 0.48 | 0.63 |
| DOVER technical (reference) | 0.62 | 0.31 to 0.81 | 0.0005 | 0.45 | 0.67 |
| DOVER aesthetic (reference) | 0.56 | 0.25 to 0.77 | 0.001 | 0.40 | 0.57 |
| reelreader blockiness | -0.55 | -0.74 to -0.27 | 0.001 | -0.38 | -0.48 |
| reelreader bits per pixel | 0.25 | -0.08 to 0.54 | 0.14 | 0.17 | 0.17 |
| reelreader blur | -0.23 | -0.54 to 0.11 | 0.18 | -0.15 | -0.14 |
| reelreader noise | 0.18 | -0.12 to 0.46 | 0.27 | 0.10 | 0.14 |
| reelreader clipping (dark, bright) | -0.16, 0.03 | | 0.33, 0.87 | | |
| reelreader flicker | 0.04 | -0.27 to 0.37 | 0.83 | 0.04 | 0.01 |

Blockiness, one plain measure, ranks these clips nearly as well as DOVER (its interval holds
DOVER's 0.64; the sign is negative because more blocking is worse). The others do not pass
chance on 36 clips. Against DOVER's technical score as the reference instead of people:
blockiness -0.56 (p 0.002), noise +0.50 (p 0.003), blur -0.31 (p 0.07). The noise read rises
with the fine detail of a sharp phone picture, which DOVER (rightly) scores as good: on real
footage the read is detail, not noise, as R-40 suspected. R-55 (noise against grain) is the fix.

For comparison only (the authors' figure, from DOVER's README): PLCC 0.883 on KoNViD-1k and
0.854 on LIVE-VQC, thousands of clips each; 0.63 here is on 36 clips, with a wide interval.
DOVER is under the S-Lab licence (non-commercial): it was run here to grade, and nothing of it
is fetched, run or shipped by reelreader.

## Quality against VMAF on encodes

VMAF needs the original, so it grades encodes of one clip, not clips against each other: the
question is whether reelreader ranks the encodes of each source the way VMAF does. Twelve of the
36 YouTube-UGC originals (every third, at their own sizes), each re-encoded with x264 at CRF 18,
28, 36, 42 and 48, and scaled down by 2 and by 4 and back up (CRF 18): 84 encodes, VMAF 22 to 98
on average from CRF 48 to CRF 18, 53 and 88 for the quarter and half sizes. Each encode read by
`watchVideo` (4 samples a second, 6 stills). rho within each source, averaged; the interval
resamples sources whole.

| measure | all 7 steps | the CRF steps | the scaling steps |
|---|---|---|---|
| blur | -0.84 (-0.88 to -0.80) | -1.00 | -1.00 |
| noise | +0.93 (0.90 to 0.97) | +1.00 | +1.00 |
| spectral cutoff | +0.84 (0.80 to 0.87) | +0.98 | +1.00 |
| bits per pixel | +0.82 (0.77 to 0.87) | +1.00 | +1.00 |
| blockiness | -0.53 (-0.72 to -0.29) | -0.68 (-0.88 to -0.43) | -0.08 (p 0.77) |

Within one source, blur ranks every CRF step and every scaling step exactly as VMAF does
(12 sources of 12), and so do noise and the spectral cutoff: as a clip loses detail, all three
move with it. Bits per pixel ranks the CRF steps perfectly too, but that is the encoder's own
setting read back, not a picture read. Pooled across sources (no groups) the same measures fall
to 0.48 to 0.74, because a sharp source and a soft one differ more than one source's encodes do:
these are reads of loss within a clip, not grades of a clip.

Blockiness, the measure that best follows people across clips, ranks the encodes worst: it is
not monotone in CRF (mean 1.16 at CRF 18, 1.08 at 28, then 1.13, 1.21, 1.31), because the
originals are themselves compressed and CRF 18 keeps their block edges where CRF 28 smooths
them, and it does not see scaling at all (a smooth upscale has no block edges). So the two
references disagree on what matters, and each measure is good against one of them: blockiness
against people across clips, blur and the cutoff against VMAF within a clip. Noise is the
warning: perfect against VMAF and +0.50 with DOVER because it is reading detail, so its name
says more than it measures (R-55).

## Running it yourself

```
pip install scenedetect opencv-python-headless transnetv2-pytorch   # the cut references
reelreader clip.mp4 --out run
reelreader agree run clip.mp4 --out refs                  # whichever tools are installed
reelreader agree cuts --truth key.json run/design.json refs/*.csv
reelreader agree run encode.mp4 --ref original.mp4 --out refs   # VMAF (Netflix's vmaf command)
reelreader agree scores table.csv --target mos [--group source]
```

A key is JSON, `{"cuts": [3.2, {"from": 8.5, "to": 9.5}, …]}` in seconds (a span for a
dissolve), or one time a line. `agree cuts` reads reelreader's `design.json`, PySceneDetect's
`list-scenes` CSV, the TransNet V2 port's CSV and the original's `.scenes.txt` (with `--fps`).
A `vmaf` built without its models takes `--vmaf-model <vmaf_v0.6.1.json>`. The scripts that
made the reels, the ladder and the tables above, and the tables themselves, are kept with the
owner's project files (the clips are CC BY but large; DOVER's outputs are for evaluation only).
