# Known-answer footage

reelreader's reads are graded against clips whose answer is known before they are read. This
note says why, what the reel holds, what it found, and how another project can use it. It is
written to be read from outside this repository too (ChromaGlass, the omnibrains.org pages).

## Why made footage

The idea comes from ChromaGlass, which grades its renderer against reference renderers instead
of trusting how a picture looks. For a video reader the reference is the plan itself: a pan
that moves a set number of pixels a frame, a dissolve of a set length, a focus pull of a set
radius, a click track at a set tempo. A pan shot by hand has whatever speed the operator gave it,
known to "about right" at best, so a read of it can only be checked to "about right".

Made footage costs nothing to shoot, needs no licence, is the same on every machine (a seeded
generator), and can be made to sit on the edge of a read's bars on purpose. What it cannot check
is whether a read means anything on real scenes: whether a measured pan is the pan a viewer saw.
That is the job of the test set (`skills/reelreader/testset/`, clips with answers counted by eye)
and of the rated sets (published scores from many viewers).

## The reel

`scripts/watchknown.mjs` draws every clip: a colour world of large soft forms, surface texture
at 4 to 16 px, 1600 soft discs and 1500 one- and two-pixel strokes, with sensor grain on every
frame; a camera over it set for every frame (centre, zoom, roll); the frame at 480 by 270, 30
frames a second, then blurred, tinted, brightened, cut or dissolved as planned, and encoded with
libx264 at CRF 18 with a key frame every 2 s, as a phone or an editor would. Sound, where a clip
has it, is made by ffmpeg: a click on every beat, or digital silence.

`scripts/watchknowntest.mjs` makes the 18 clips, reads each with `watchVideo` exactly as a user's
file is read (no flag), and grades every answer. It runs in `npm test` (about three and a half
minutes on four cores; the clips are read in child processes, four at once).

```
node scripts/watchknowntest.mjs --table            # the scorecard below
node scripts/watchknowntest.mjs --only freeze,beat # some clips
```

From another program:

```js
import { makeKnownReel, gradeKnown, knownTable } from 'reelreader/scripts/watchknown.mjs';
const clips = await makeKnownReel('reel/');   // the .mp4s, answers.json, and a <clip>.key.json of cuts
```

Each `<clip>.key.json` is `{"cuts": [time, ..., {"from", "to"}]}`, hard cuts as times and
dissolves as spans, the key `reelreader agree cuts --truth` grades another tool's cuts with.

## As a Hugging Face dataset (PLAN R-90)

Published 2026-12-05, MIT: [omnibrains/reelreader-known-answers](https://huggingface.co/datasets/omnibrains/reelreader-known-answers).
It was built and verified on the owner's Mac (ffmpeg 9.0.2), uploaded, downloaded again, and every
file matched its SHA-256.

`scripts/hfdataset.mjs` (a repository tool, not in the package) puts the reel in a folder ready
for the Hugging Face Hub: the clips, their cut keys, answers.json, a metadata.csv the Hub's
viewer reads, a licence, SHA256SUMS and a dataset card whose scorecard is the grader's own output.

```
node scripts/watchknowntest.mjs --json grades.json
node scripts/hfdataset.mjs build out/ --grades grades.json      # --license cc0-1.0 (default) or mit
node scripts/hfdataset.mjs verify out/                          # rebuilds every clip, compares bytes
```

The same code and the same ffmpeg build make the same bytes (all 18 clips matched on a second
build); another x264 build may encode differently, so the card names the build it used.
`verify` on a copy downloaded from the Hub skips `.gitattributes`, which the Hub adds to every
repository and which is not part of the dataset.

## The scorecard (2026-11-29)

39 of 41 answers right; the two misses are known and planned. A miss marked open in the reel
is still graded: the test fails the day it starts reading right, so its plan item is closed then.

| Clip | What it is | Read | Truth | Measured | Verdict |
|---|---|---|---|---|---|
| held | tripod, grain, a slow light drift, 6 s | shots, move, handheld, freezes | 1, static, no, none | 1, static, no, none | right |
| pan-right | pan right at 10% of the width a second | move, pan | pan right, 10%/s | pan right, 10.2%/s | right |
| tilt-up | tilt up at 6%/s | move, tilt | tilt up, 6%/s | tilt up, 6.13%/s | right |
| push-in | the picture growing 8% a second | move, zoom | push in, 0.08/s | push in, 0.08/s | right |
| handheld | a hand aimed still (about 1.5% wander, 0.8 to 2.2 Hz) | move, handheld | handheld, no move; yes | the same | right |
| cuts | five shots, cuts at 1.5, 3, 5, 6.5 s | shots, cut times | 5; 1.5, 3, 5, 6.5 | 5; 1.50, 3.00, 5.00, 6.50 | right |
| cuts-low | four shots at 40% contrast in like colours | shots, cut times | 4; 1.5, 3, 4.5 | the same | right |
| cuts-alike | three busy shots in near colours | shots, cut times | 3; 2, 4 | the same | right |
| dissolve | a 1 s dissolve centred on 4 s, a cut at 6.5 s | dissolve, cut | 3.5 to 4.5; 6.5 | 3.50 to 4.50; 6.50 | right |
| freeze | a pan frozen from 2.5 to 5.5 s | freezes | 2.5 to 5.5 | none | open, PLAN R-86 |
| two-depths | left half sharp, right half 3 px out of focus | focus layers | 2 | 2 | right |
| one-plane | both halves sharp | focus layers | 1 | 1 | right |
| focus-pull | blur growing evenly 0 to 4 px over 6 s | a read of blur over time | rises | rises | right |
| exposure | exposure rising 40% to 130% over 6 s | last second over first | ×2.58 | ×2.67 | right |
| flicker | light pulsing ±12% at 2 Hz | flicker | over 3× the held shot's | 10.4 against 0.13 | right |
| orange | a grey picture tinted orange | strongest hue | orange | orange | right |
| beat | clicks at 120 bpm, a cut every second beat | shots, tempo, cuts on the beat | 10; 120; every cut | 10; 120.0; 9 of 9 | right |
| silent | a pan with a track of digital silence | sound sentences | none | "motion vs loudness by window" | open, PLAN R-73 |

Tolerances, each with its reason in `gradeKnown`: cut times within 0.1 s (the cut finder
refines to the frame), dissolve ends within 0.3 s, camera rates within 15% (the camera module's
own test holds 10% without a codec), freeze ends within 0.35 s, the brightness ratio within 15%,
tempo within 2 bpm; counts and names exact.

## What it found

- **A freeze across a key frame is missed** (R-86). The held frame is re-sent at the key frame,
  the change there (0.32%) is over the still bar (0.005%), and the stillness splits into two
  halves under the 2 s a freeze needs. Any freeze of 2 s or more in footage with a 2 s group of
  pictures holds a key frame, so this is the common case, not an edge.
- **A focus pull was not read at all** (R-85): blur was kept as one median over the stills. Read
  since, by `scripts/watchfocus.mjs`.
- **Focus layers used to count soft things as far things** (47q-3, fixed): the block-based read
  took soft forms in focus for a second or third plane (`one-plane` read 2, `two-depths` read 3).
  Reading blur per edge pixel with a blur-floor peak test separates real focus planes (`two-depths`
  reads 2, `one-plane` reads 1).
- **A silent track still gets sound sentences** (R-73, first seen on the Apollo 11 reel).
- **Right on the first try**: every camera move and its rate (pan 10.2 for 10, tilt 6.13 for 6,
  zoom 0.08 for 0.08), every hard cut to the frame, the dissolve to the sample, the exposure
  ramp, the flicker, the hue, and the tempo of a click track with every cut on its beat.

Building the reel taught as much about made footage as about the reads (PLAN, Failed): a world
of soft discs alone has no sharp edge, so a focus pull's blur measure fell as the blur grew; a
world with no large forms makes two shots alike in a thumbnail, so a dissolve between them is
not seen; and a renderer bug (one frame buffer reused while ffmpeg's pipe still held it) made a
held shot read as a title card. The test checks the encoded footage itself (the freeze's frames
repeat, the focus pull's blur rises) so a miss is the read's, not the reel's.

## What made footage cannot stand in for

A short list, for the day a read needs real camera footage. None is needed yet.

1. A pan across a near and a far subject (a fence before trees): parallax, which a camera over a
   flat world has none of.
2. A real focus pull from a near face to a far wall, on a lens that breathes (the frame grows as
   focus moves): a push in and a focus pull at once.
3. A fast whip pan: motion blur and rolling-shutter skew.
4. A held shot in low light on a phone: real sensor noise and its denoising, which smears detail.

Each would be shot on a tripod or a slider with its plan written down first (speed, start, end),
so it still has a known answer, only a looser one.
