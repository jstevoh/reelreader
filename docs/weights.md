# Weights: every number a read scores with, yours to change

reelreader's reads judge footage with numbers: the report card's bands and
steps, how far apart two cuts must be, what level counts as a voice, when a
picture is frozen. Each was set on the footage this project had (a few real
light shows, made clips with known answers, the public rated sets in
[agreement.md](agreement.md)). If you have footage of your own with ratings
you trust, and especially footage you cannot publish, you can move any of
them without forking the code. The code holds only the defaults.

The mechanism is `scripts/watchweights.mjs`; this page lists every key.

## How to set them

In the config file reelreader already reads, under `weights`, one block per
read. Name only what you change:

```json
{
  "weights": {
    "card": { "bandScore": 8.5, "steps": { "intensity": { "colourfulness": 20 } } },
    "cuts": { "hard": { "sameSec": 0.25 } }
  }
}
```

Then run with that file named:

```sh
reelreader clip.mp4 --config my.config.json
REELREADER_CONFIG=my.config.json reelreader clip.mp4
```

From a program, either name the config or pass the weights directly (they go
over the config's, key by key):

```js
import { watchVideo } from 'reelreader/scripts/watch.mjs';
await watchVideo('clip.mp4', { config: 'my.config.json' });
await watchVideo('clip.mp4', { weights: { cuts: { hard: { sameSec: 0.25 } } } });

// Calling one read's function directly: set them for the process.
import { useWeights } from 'reelreader/scripts/watchweights.mjs';
useWeights({ repetition: { hold: 0.05 } });
```

To see them:

- `reelreader weights` prints every section with its defaults, as a config
  block ready to copy and edit.
- `reelreader weights --config my.config.json` prints the values that file
  puts in force, and lists what it changed: a quick check that a file does
  what you meant.
- `reelreader weights --about` prints one line per section.

## The rules

- **Objects merge deep**, so a config names only what it changes. Lists and
  plain values replace whole.
- **A value keeps its default's kind.** A number must be a finite number, an
  object an object, a list a list. A default of `null` (a card band no real
  show has) takes a number, a list of numbers, or `null`.
- **A typo is an error.** An unknown section or key, or the wrong kind, stops
  the run at once and names the file and the full path
  (`weights.card (my.config.json).bandScroe is not a weight (known: ...)`).
  A misspelt key that silently did nothing would leave you believing your
  numbers were in use.
- **Only a named config's weights are used.** A `reelreader.config.json`
  merely found in the folder the command runs in keeps its places but not its
  weights (nor its settings map): watching a clip inside a downloaded folder
  must not rescore it with whatever that folder says. The run prints how to
  trust it (`--config` or `REELREADER_CONFIG`).
- **A run with changed weights says so.** design.json gets `weights`: the
  config file (or `program: true` for weights passed in code) and every
  changed path with its default and its value. The summary prints a line
  naming them. With nothing changed nothing is added, so every output is byte
  for byte what it was.

## What is not here, and why

Things that define how a measure is computed rather than where its bar sits:
sample rates, FFT and thumbnail sizes, model input sizes and file hashes,
word lists and patterns, the 1/f slope's segment length. Changing those
changes what a number means, so they stay in the code.

## Sections

Every key, its default and what it does. Defaults are as of this release;
`reelreader weights` is always current.

### `arrive`: small colour arrivals (`watcharrive.mjs`)

A hue family that held almost none of the picture inside the same shot, then forms a small connected area and stays.

| Key | Default | What it does |
|---|---|---|
| `arrive.minSat`, `arrive.minVal`, `arrive.minChroma` | 0.28, 0.15, 0.10 | Minimum HSV saturation, HSV value and RGB chroma (`max - min`, 0 to 1) for a smoothed cell to count as coloured; `minChroma` keeps dark grain and codec noise out. |
| `arrive.beforeSec`, `arrive.beforeMax` | 3.0, 0.001 | Clean seconds inside the same shot before onset during which the hue family's median share stays at or under `beforeMax` (0.1% of the frame). |
| `arrive.minArea`, `arrive.maxShare` | 0.0025, 0.25 | Smallest connected area (fraction of the frame, ~0.3%) that counts as an arrival, and largest peak share before it is treated as a whole-frame wash or change. |
| `arrive.minSec`, `arrive.maxGapSec` | 2.5, 0.6 | Shortest duration (s) an arrival must last (rejecting flashes under ~2 s), and the longest brief dip (s) bridged inside one run. |
| `arrive.driftDeg`, `arrive.driftSec` | 50, 1.5 | Hue margin (degrees) around the arriving blob tracked backwards into the before-window; a matching blob already there in an adjacent hue for `driftSec` seconds is a hue drift across a border, not an arrival. |
| `arrive.washShift`, `arrive.washBlocks` | 0.04, 0.6 | A whole-frame colour wash: at least `washBlocks` of the outside grid blocks shifting by `washShift` (0 to 1) in both the arriving hue's chroma direction and its light channels. |
| `arrive.minLocalShare` | 0.35 | Least share of the arriving family's pixels the largest connected component must hold (rejects diffuse scatter). |
| `arrive.cutRelLight`, `arrive.cutOver` | 0.22, 3.0 | Missed-cut guard at onset: rejects a candidate when the rest of the picture outside the blob jumps by at least `cutRelLight` of its own above-black light and at least `cutOver ×` its normal change over the same interval. |

### `arc`: the sparse three-window probe of a long file (`watcharc.mjs`)

Three windows (0 to 25 s, 15 s from 48% of the file, 15 s from 85%) pictured at 1.5 frames a second; see [arc.md](arc.md).

| Key | Default | What it does |
|---|---|---|
| `arc.autoSec` | 150 | A file longer than this (seconds) is probed by itself, even when watched whole. |
| `arc.cutScore` | 12 | ffmpeg's `scdet` score (0 to 100) over which a frame is a cut. |
| `arc.silenceDb`, `arc.silenceSec` | -35, 0.6 | `silencedetect`: quieter than this level for at least this long is silence. |
| `arc.darkLuma` | 35 | A frame whose mean luma (0-255 code values) is under this counts toward `darkCrushShare`. |
| `arc.dropDb` | 6 | A window this many dB quieter than the opening is named in the summary. |
| `arc.motionDrop`, `arc.cutsDrop` | 0.5, 0.5 | A window with this share of the opening's motion, or of its cut rate, or less, is named. |
| `arc.silenceRise` | 0.3 | A window whose silent share is this much (0 to 1) above the opening's is named. |
| `arc.darker` | 0.6 | A window with this share of the opening's median brightness, or less, is named. |
| `arc.rollGround`, `arc.rollMatch` | 0.6, 0.75 | A late window is an end-credit roll only with this share of the picture one flat ground, and its words matching half a second later, moved up, at this correlation. |

### `audio`: voice and music from the sound alone (`watchaudio.mjs`)

A frame of sound (32 ms) is voiced when it passes every gate below; voiced
frames are joined across short gaps, and speech starts at the first run long
enough.

| Key | Default | What it does |
|---|---|---|
| `audio.heardDb`, `audio.heardSec` | -50, 0.5 | A track with less than `heardSec` seconds in all over `heardDb` is silent: the summary says "no sound" once and reads nothing from it (R-73). |
| `audio.silentDb` | -45 | A frame quieter than this (dB of full scale) is silence: not voiced, and left out of the loudness range and the medians. |
| `audio.clip` | 32700 | A sample at or past this (of 32767) counts as clipped. |
| `audio.bandLoHz`, `audio.bandHiHz` | 300, 3400 | The speech band, the telephone band. |
| `audio.minBand` | 0.5 | Least share of a frame's energy inside the speech band. |
| `audio.maxFlat` | 0.5 | Most spectral flatness: above it the frame is noise-like. |
| `audio.maxZcr` | 0.45 | Most zero-crossing rate: above it, hiss or fricative noise. |
| `audio.modMinDepth` | 6 | Least swing (dB) of the speech band's level over a second: speech rises and falls with syllables, a held chord does not. |
| `audio.modMinRatio` | 0.5 | Least share of that swing's spectrum at syllable rates. |
| `audio.syllableLoHz`, `audio.syllableHiHz` | 3, 8 | The syllable rates. |
| `audio.modTopHz` | 15 | The top of the modulation spectrum the share is taken over. |
| `audio.periodicMax` | 0.6 | Most self-similarity of the level over 3 s at lags of 0.2 to 1 s: above it the pulse is a beat, music, not speech. |
| `audio.fillGapSec` | 0.2 | Gaps between voiced frames up to this long are filled. |
| `audio.minSpeechSec` | 0.25 | The first voiced run at least this long is where speech starts (`firstSpeechSec`). |
| `audio.holdSec` | 1.5 | The window over which each speech-band bin's floor (its minimum) is taken; the band's level above that floor is tested for the syllable swing as well as the band's own level, so a voice under a held score is heard. |
| `audio.combLoHz`, `audio.combHiHz` | 80, 300 | Fundamental pitch range searched for a voice's moving harmonic comb (24 steps an octave). |
| `audio.combBandLoHz`, `audio.combBandHiHz` | 280, 3050 | Frequency range over which the harmonic comb's peaks and midpoints are scored. |
| `audio.combQuantile` | 0.4 | Quantile of harmonic peaks compared against the median midpoint peak; below 0.5 so any subharmonic (`note / k`, `k >= 2`) collapses to the trough. |
| `audio.combMinDb` | 8 | Least 90th-percentile comb contrast (dB above the trough) in a 1 s window for the comb path to fire. |
| `audio.combFrameMinDb` | 5 | Least comb contrast on a single frame inside a passing window (keeps inter-phrase pauses out). |
| `audio.bandCombMinDb` | 5 | Least 90th-percentile comb contrast (dB) on the whole-band path: keeps higher-pitched melodies out without refusing noisy-mix voices the whole-band path already hears. |
| `audio.bandFallbackMin`, `audio.bandFallbackFlat` | 0.7, 0.14 | On the whole-band path, a window without measurable formant movement still passes when its median speech-band share and flatness exceed these (dominant broadband speech-band energy). |
| `audio.bandPerLoSec`, `audio.bandPerMaxSec`, `audio.bandPerWinSec` | 0.2, 1.0, 3.0 | Autocorrelation lag range and window for the repetition test on the whole-band path, kept separate from the comb path's longer span so a slow repeating loop under a clear voice does not refuse it. |
| `audio.combModMinDepth` | 4.5 | Least swing (dB) of the comb contrast over a 1 s window. |
| `audio.combModMinRatio` | 0.38 | Least share of the comb swing's spectrum at syllable rates (`syllableLoHz` to `syllableHiHz`). |
| `audio.formantCohMin` | 0.4 | Least mean pairwise correlation of the three formant-region residual envelopes (300–800, 800–2000, 2000–3050 Hz) over 1 s. |
| `audio.fmtIndMinDb` | 2.8 | Least RMS residual spread (dB) of the mean-centered 6-band harmonic-peak residual envelope across voiced frames in a 1 s window after linearly regressing out log-pitch (formants moving independently of pitch). |
| `audio.fmtVelMinDb`, `audio.fmtVelMinPairs` | 2.8, 4 | When a window has at least `fmtVelMinPairs` voiced frame pairs 96 ms apart whose pitch stayed within 1.5 semitones, their median spectral-shape step (dB) must exceed `fmtVelMinDb` (stops legato instruments whose note jumps inflate the window spread). |
| `audio.pitchStayMax` | 0.88 | Most share of consecutive voiced pairs whose pitch moves under 0.12 semitones (discrete-note plateaus sit higher than gliding speech). |
| `audio.pitchDwellMax` | 0.72 | Most share of voiced frames in a single 1-semitone bin (stops repeating single-note synths and pads). |
| `audio.perMaxSec`, `audio.perWinSec` | 1.6, 3.5 | Longest autocorrelation lag and window for the repetition test (catches repeating bars and arpeggio loops past 1 s; shortest lag is `1 / syllableHiHz`). |
| `audio.combFloor` | 0.0001 | Floor added to the 1024-point FFT power before taking dB, keeping quiet recordings above the floor without letting silence spike. |
| `audio.repeatMinLagSec`, `audio.repeatSearchSec` | 1.0, 16 | Minimum spacing between a passing 1 s window and each repeating copy (and between copies), and search radius either side (seconds) for catching repeating bars and multi-bar phrases longer than `bandPerMaxSec`. |
| `audio.repeatCorrMin`, `audio.repeatSpecMin` | 0.9, 0.76 | Least speech-band level correlation and 12-subband log-spectrum correlation between a passing 1 s window and each repeating copy (rules out accidental cadence matches with different vowels or notes). |
| `audio.repeatMinCount` | 2 | Distinct non-overlapping repeating copies required before refusing a passing 1 s window as a repeating loop. |
| `audio.voiceShareMin` | 0.02 | Under this share of voiced frames the summary says "no voice heard". |
| `audio.clippedShareMin` | 0.001 | From this share of clipped samples the summary names the clipping. |
| `audio.shockDb` | 10 | A second louder than the second before it by this many dB or more, wherever the pair falls, is a shock (`audioShockRatePm`, rises only). |
| `audio.joltOverDb` | 6 | A shock that lands this many dB over the clip's usual second is a jolt, named with its time in the comfort line. |
| `audio.lraWide`, `audio.peakDbtp` | 20, -1 | The comfort line names a loudness range over `lraWide` LU and a true peak over `peakDbtp` dBTP. |

### `cadence`: repeated, skipped and missing frames at the full frame rate (`watchcadence.mjs`)

Every frame is decoded at 64×36 grey; a hitch is one frame that breaks the film's own rhythm.

| Key | Default | What it does |
|---|---|---|
| `cadence.gapRatio` | 1.5 | An interval between timestamps of this many periods or more is a gap (frames missing from the timeline). |
| `cadence.uneven`, `cadence.unevenCV` | 0.25, 0.05 | An interval more than `uneven` of a period off is uneven; the clip's intervals are even while their CV is under `unevenCV`. |
| `cadence.repeatPct`, `cadence.repeatFrac` | 0.02, 0.2 | A frame repeats when its step is under the larger of `repeatPct` % and `repeatFrac ×` the local step. |
| `cadence.movePct` | 0.05 | Frames are judged only where the local step is at least this % of full brightness. |
| `cadence.coherence` | 0.4 | ...and where each change lines up with its neighbours' at least this much (1 for steady motion, 0 for grain). |
| `cadence.skipRatio` | 1.6 | A skip is a change this many times the local one, along the same path. |
| `cadence.calm` | 0.4 | Around a skip, and around a run of repeats, the steps must be within this share of the local step (a burst that decays is an event, not a skip). |
| `cadence.cutRatio`, `cadence.cutPct` | 6, 8 | A step over `cutRatio ×` the local one and over `cutPct` % is a cut, not a skip. |
| `cadence.window` | 7 | The local step is the median over this many frames either side. |
| `cadence.patternShare` | 0.2 | When repeats are this share of the judged frames, held pictures are the film's rhythm (30 fps in a 60 fps file), and only longer runs count. |
| `cadence.holdSec`, `cadence.holdMaxSec` | 0.2, 1 | In a picture too slow to judge frame by frame, a stop of at least `holdSec` s and at most `holdMaxSec` s is a hold (longer is a freeze). |
| `cadence.holdLow`, `cadence.holdSteady` | 0.25, 0.5 | ...where the change over `holdSec` falls under `holdLow ×` its usual, while each stretch either side keeps at least `holdSteady ×` it. |

### `camera`: camera moves (`watchcamera.mjs`)

How far apart a pair's two frames are (0.25 s) and the cap on pairs are how
the track is taken and stay in the code.

| Key | Default | What it does |
|---|---|---|
| `camera.panMin` | 2 | A pan or tilt moves at least this % of the width a second. |
| `camera.zoomMin` | 0.02 | A push or pull grows or shrinks the picture by at least this share a second. |
| `camera.rollMin` | 2 | A roll turns at least this many degrees a second. |
| `camera.shakeMin` | 0.25 | Handheld from this RMS wander of the path (% of the width) about its running median. |
| `camera.smoothSec` | 1 | The pairs' motion is smoothed over this many seconds before it is named. |
| `camera.minRunSec` | 0.75 | A run of one move shorter than this joins its longer neighbour. |
| `camera.shakeWinSec` | 1 | The running median the wander is taken about, in seconds. |
| `camera.residMax` | 0.6 | A tracked point whose block match left more than this residual is not used. |
| `camera.readMin` | 0.5 | A shot is "not read" when under this share of its pairs gave a fit. |
| `camera.squeezeMin`, `camera.squeezeOff`, `camera.squeezeShare` | 0.2, 0.6, 0.6 | A squeeze (a picture shrunk into a box or grown out of one, an editor's move, not the camera's): pairs growing or shrinking `squeezeMin` a second or more about a point `squeezeOff` of the way from the centre to the edge, fitted on `squeezeShare` of their blocks, barely turning; two in a row about the same place, or one at twice the growth and four fifths fitted. |
| `camera.borderRing` | 2 | Blocks inward from the outer valid ring counted as border on wide sides (narrow sides use 1). |
| `camera.fitTolPct`, `camera.fitTolFloor` | 0.35, 0.8 | Residual allowance as a share of predicted speed and floor (% of width/s) for an inlier block. |
| `camera.stillSpeedMax`, `camera.stillPredMin` | 0.4, 1.0 | Speed (% of width/s) below which a block is still, and minimum predicted speed before a still border block argues against the fit. |
| `camera.bgStillMin`, `camera.bgAgreeMin` | 0.45, 0.40 | Share of predicted-moving border blocks sitting still that marks subject motion, and minimum agreeing share on border blocks. |
| `camera.subjectPairShare`, `camera.inlierCompMin` | 0.40, 0.70 | Share of moving pairs failing background support to call subject motion, and connected-component share of moving inliers when the border moves otherwise. |
| `camera.flatGradMax`, `camera.flatGroundMin` | 0, 0.70 | Floor gradient grey levels for flat synthetic ground (raised from the pair's still-part codec noise), and share of flat pixels for synthetic cards/feeds. |
| `camera.exactDiffMax`, `camera.exactStillFrac` | 2, 0.97 | Floor pixel difference grey levels for unchanged / exact-still pixels (raised from still-part codec noise), and unchanged share for a pause of exact stillness. |
| `camera.codecDiffCap`, `camera.quietRowFrac`, `camera.quietRowZero` | 6, 0.90, 0.65 | Upper bound on measured still-part codec noise floor, quiet-pixel share, and strictly unchanged share for a row to count in noise estimation. |
| `camera.localPauseStillFrac`, `camera.localPauseBoxMax` | 0.70, 0.35 | Unchanged share and maximum changing-patch bounding-box area share for a pause while a small video plays inside a feed. |
| `camera.scrollAxisRatio`, `camera.scrollRigidMin`, `camera.scrollPairShare` | 0.15, 0.75, 0.60 | Off-axis ratio, rigid block share, and moving-pair share for a strictly vertical or horizontal scrolling screen. |
| `camera.scrollProfileInlier`, `camera.scrollProfileErrMax` | 0.70, 0.30 | Share of moving interior pixels matching a whole-row/column scroll shift, and maximum shifted-to-zero-shift error ratio. |
| `camera.barDiffMax`, `camera.barRowSpan`, `camera.barMinShare`, `camera.barMaxShare`, `camera.barEdgeMin`, `camera.barBleedFrac` | 1.5, 0.80, 0.04, 0.35, 0.02, 0.015 | Fixed header/footer/side bar limits: floor mean diff, still span across a line, thickness range, minimum sharp edge share, and seam padding so bar borders are not HUD widgets. |
| `camera.wipeChangeMin`, `camera.wipeChangeMax`, `camera.wipeStillFrac`, `camera.wipeMoveFrac`, `camera.wipeSideMin` | 0.02, 0.60, 0.90, 0.50, 0.12 | Wipe front limits: frame change range, still-side textured share, moving-side line threshold, and minimum still-side share. |
| `camera.gfxTextEdgeMin`, `camera.gfxPairShare` | 0.08, 0.35 | Sharp edge share inside changing pixels for growing text on a card, and moving-pair share for graphics moving. |
| `camera.hudMinBoxes`, `camera.hudMaxBoxShare`, `camera.hudEdgeMin`, `camera.hudStillFrac`, `camera.hudMoveMin`, `camera.hudTrust` | 2, 0.12, 0.08, 0.85, 0.45, 0.40 | Game HUD limits: distinct small sharp still regions (excluding captions/marks), max box area, edge share, still-pair share, textured moving share, and lowered trust for unsure views. |

### `card`: the report card (`watchcard.mjs`)

Each canon scores its measures by how many just-noticeable steps each lies
outside its band (the range over real shows), then
`bandScore − stepDrop × mean steps`, clamped to 0 to 10.

| Key | Default | What it does |
|---|---|---|
| `card.bandScore` | 9.0 | A canon whose measures all sit inside their bands. |
| `card.stepDrop` | 2.2 | Points lost per mean step outside. |
| `card.holdMax` | 6.5 | Arc's highest score when the motion arc holds flat. |
| `card.pastHighShare` | 0.35 | For measures where only too little is bad (dark space, rests, calm), a step past the high end counts this much of a step. |
| `card.stillScore` | 0.5 | Arc and Surprise for a still picture. |
| `card.steps.unity.*` | hues 1, hueSpread 0.2, hueGap 45, lifetime 1.5, reorgPerMin 1.5 | Unity's steps. |
| `card.steps.complexity.*` | spectrum 0.4, forms 1.5, scaleX 1.5 | Complexity's steps (forms and scale are ratios: a step of 1.5 is ×1.5). |
| `card.steps.intensity.*` | rms 0.05, colourfulness 15, blackMean 0.15, p5 0.1 | Intensity's steps. |
| `card.steps.arc.*` | thirdsSpread 0.25, peakOver 1.0, surge 0.2 | Arc's steps. |
| `card.steps.surprise.*` | reorgPerMin 1.5, swellsPerMin 1.0 | Surprise's steps. |
| `card.steps.musicFit.*` | sync 0.2, lag 0.5 | Music fit's steps; also the steps of its own score below. |
| `card.steps.restraint.*` | blackMean 0.15, longestRest 3.0, calm 0.15 | Restraint's steps. |
| `card.bands.*` | each measure's range over the real shows (`reelreader weights` lists them) | The band each measure is scored against, `[low, high]`, for hues, hueSpread, hueGap, lifetime, reorgPerMin, spectrum, forms, scaleX, rms, colourfulness, blackMean, p5, thirdsSpread, peakOver, surge, swellsPerMin, sync, lag, longestRest and calm. Your own bands from your own best footage go here. A fit in use (`card-fit.json`, from `--refit`) takes their place. |
| `card.mud.minHues`, `card.mud.colourfulness`, `card.mud.step`, `card.mud.drop` | 4, 30, 15, 1.5 | Complexity's mud penalty: with at least `minHues` hues and colourfulness under `colourfulness`, it loses `drop` points per `step` of colourfulness below. |
| `card.music.lagFloor` | 0.5 | The sound lag (s) always allowed, whatever the band. |
| `card.music.strongSync`, `card.music.strongBase`, `card.music.strongSlope`, `card.music.strongMax` | 0.4, 8.8, 1.2, 9.5 | From a motion-sound correlation of `strongSync`, Music fit is `strongBase + (r − strongSync) × strongSlope`, at most `strongMax`. |
| `card.music.weakBase`, `card.music.weakDrop`, `card.music.lagDrop` | 8.5, 2.2, 1.5 | Under it, `weakBase − steps below the band × weakDrop`; then `lagDrop` points per step of lag past the allowed. |
| `card.weakTie` | 0.6 | The verdict names a second weakest canon when it is within this many points of the weakest. |

### `compare`: a clip among reference clips (`watchcompare.mjs`)

`reelreader compare` and `benchmark`. The table's p10 and p90 columns stay the
10th and 90th percentiles: they describe the reference set.

| Key | Default | What it does |
|---|---|---|
| `compare.minRef` | 5 | Reference clips with a measure needed before a percentile is given (fewer get only a rank). |
| `compare.lowPct`, `compare.highPct` | 10, 90 | A percentile under `lowPct` or over `highPct` is called out, and the sentence after the table names the middle between them. |

### `cuts`: hard cuts and dissolves (`watchcuts.mjs`)

`hard` reads each sample's colour histogram and motion against the medians
of the samples around it; `dissolve` reads 32×18 thumbnails for a run of
raised change that is a mix of its two ends.

| Key | Default | What it does |
|---|---|---|
| `cuts.hard.winSec` | 0.6 | The window either side (s) the medians are taken over (3 samples at least). |
| `cuts.hard.colourMin`, `cuts.hard.colourOver`, `cuts.hard.colourPlus` | 0.25, 3, 0.05 | A colour cut: histogram change over `colourMin` and over `colourOver ×` the neighbours' median `+ colourPlus`. |
| `cuts.hard.motionMin`, `cuts.hard.motionOver`, `cuts.hard.motionPlus` | 8, 4, 1 | A picture cut: motion over `motionMin` % and over `motionOver ×` the neighbours' median `+ motionPlus`. |
| `cuts.hard.motionFloor` | 2 | Either kind needs at least this much motion (%). |
| `cuts.hard.fastOver`, `cuts.hard.fastThumbMin`, `cuts.hard.fastThumbOver` | 2, 6, 1.6 | Into or out of a fast shot: motion over `fastOver ×` the fast side's median, thumbnail step over `fastThumbMin` % and over `fastThumbOver ×` the fast side's median, and unlike every picture on the calm side. |
| `cuts.hard.blackLum`, `cuts.hard.blackTitleLum`, `cuts.hard.blackTitleDark`, `cuts.hard.blackJump`, `cuts.hard.blackOver`, `cuts.hard.blackPlus` | 0.03, 0.08, 0.85, 0.025, 3, 0.01 | A cut to or from black: one side dark (`lum <= blackLum`, or a dark title card with `dark >= blackTitleDark` and `lum <= blackTitleLum`), the other not, and the brightness jump over `blackJump` and over `blackOver ×` the neighbours' median `+ blackPlus` (so a fade to black is not a hard cut). |
| `cuts.hard.rampShare` | 0.35 | Inside a smooth multi-sample linear colour ramp (a dissolve), neighbours carry at least this share of the step; suppresses hard-cut fires inside dissolves. |
| `cuts.hard.flashReturn` | 0.25 | A cut whose picture returns within `sameSec` to within this share of the step from the sample before is a strobe or flash, not a cut. |
| `cuts.hard.sameSec` | 0.33 | A cut closer than this (s) to the last is the same cut. |
| `cuts.hard.blend` | 0.8 | A cut on the very next sample is the same cut (a two-sample blend) when the change across both is over this share of their sum. |
| `cuts.dissolve.baseSec` | 3 | The window either side (s) for the baseline change. |
| `cuts.dissolve.raisedOver`, `cuts.dissolve.raisedPlus` | 1.6, 0.3 | A sample is raised over `raisedOver ×` baseline `+ raisedPlus`. |
| `cuts.dissolve.cutGuardDiv` | 3 | A run within `rate / cutGuardDiv` samples of a hard cut is that cut's. |
| `cuts.dissolve.gapMin`, `cuts.dissolve.gapOver` | 4, 2.5 | The run's ends must differ by over `gapMin` % and over `gapOver ×` what each take changes by itself. |
| `cuts.dissolve.leftMax` | 0.1 | Most share the mix of the two ends leaves unexplained in the frames between. |
| `cuts.dissolve.revisitSec`, `cuts.dissolve.revisitShare` | 3, 0.5 | Neither end may come back within `revisitSec` s nearer than `revisitShare ×` the gap (a light that dims and returns is not a dissolve). |
| `cuts.dissolve.histOver`, `cuts.dissolve.histPlus`, `cuts.dissolve.histGapMin`, `cuts.dissolve.histLineMin` | 3, 0.01, 0.25, 0.45 | Moving-shot colour-histogram dissolve path: histogram change raised over `histOver ×` baseline `+ histPlus`, ends differing by over `histGapMin`, moving straight (`hGap / Σ hd > histLineMin`). |
| `cuts.dissolve.corrMax`, `cuts.dissolve.gradCorrMin` | 0.75, 0.6 | Maximum active-picture correlation and spatial gradient correlation between the ends (skipping dark letterbox/pillarbox rows and columns) when neither is flat black/white; rejects exposure ramps, lamp dims and global tint shifts while allowing letterboxed or similarly framed dissolves whose edges change. |
| `cuts.dissolve.projMinSec`, `cuts.dissolve.projMaxSec`, `cuts.dissolve.projEndSec` | 0.4, 2.0, 0.45 | Projection span finder (moving shots with missing or fragment runs): span lengths tried (s) and outside averaging window (s) on each side inside its take. |
| `cuts.dissolve.projEndMax`, `cuts.dissolve.projSlopeMax`, `cuts.dissolve.projLeftMax`, `cuts.dissolve.projLinR2Min`, `cuts.dissolve.projHistStepOver` | 0.18, 0.4, 0.1, 0.9, 2.0 | Projection span finder gates: flat ends within `projEndMax` of 0 and 1, outside slope at most `projSlopeMax ×` inside slope, mean residual under `projLeftMax`, linear rise R² at least `projLinR2Min`, and median colour-histogram step inside at least `projHistStepOver ×` outside. |

### `deadStretches`: nothing new in the picture or the sound (`watchdead.mjs`)

A sample is dead when its picture is not new, no new sound is near it, and
it sits in a long enough run of such samples.

| Key | Default | What it does |
|---|---|---|
| `deadStretches.near`, `deadStretches.far` | 0.5, 2.0 | A sample's thumbnail is held against every one from `near` to `far` seconds before it, inside its shot. |
| `deadStretches.newPct` | 0.8 | The picture is new when the nearest of those differs by more than this % of full brightness. |
| `deadStretches.soundFloor` | -45 | A sound onset must be louder than this (dBFS). |
| `deadStretches.rise`, `deadStretches.riseWin` | 6, 0.128 | An onset has risen by `rise` dB over the quietest of the `riseWin` seconds before it. |
| `deadStretches.hold` | 0.6 | A sample within this many seconds of an onset has new sound. |
| `deadStretches.minSec`, `deadStretches.minSamples` | 2.0, 3 | A dead stretch lasts at least `minSec` seconds and `minSamples` samples; so does a held picture for `pictureHoldShare`. |
| `deadStretches.silentDb` | -50 | A stretch whose median loudness is under this is "silent", else "steady". |

### `design`: the design words and gaps (`watchdesign.mjs`)

A word list gives the upper edge of each word but the last, so it keeps its
length and rises (a config that breaks either is an error).

| Key | Default | What it does |
|---|---|---|
| `design.words.colourfulness` | 15, 33, 45, 59, 82, 109 | not, slightly, moderately, averagely, quite, highly, extremely colourful (Hasler and Süsstrunk's steps). |
| `design.words.hueGap` | 45, 90, 150 | analogous, near-analogous, triadic, complementary (degrees between the two strongest hues). |
| `design.words.edgeWidth` | 0.4, 1, 2.5 | crisp, clean, soft, very soft (% of the width). |
| `design.words.coherence` | 0.3, 0.5, 0.7 | no grain, some flow lines, flow lines, strongly linear. |
| `design.words.elongation` | 0.3, 0.55, 0.8 | threads, elongated lobes, rounded forms, round cells (general footage: lines to round shapes). |
| `design.words.symmetry` | 0.3, 0.6, 0.85 | free, loosely balanced, clearly symmetric, kaleidoscopic. |
| `design.stretched` | 1.4 | Forms are stretched across or down past this ratio of their two scales. |
| `design.linesFrom` | 0.5 | From this coherence the lines' angle is said. |
| `design.steps.*` | colourfulness 15, coloured 0.15, hueSpread 0.2, warm 0.2, lumMean 0.08, rms 0.05, coherence 0.12, elongation 0.15, mirror 0.2, spread 0.06 | A design gap's just-noticeable step. |
| `design.ratioStep` | 1.5 | The step of the scales (edge width, form scale, forms a frame), as a ratio. |

### `duel`: blind side-by-side duels (`watchduel.mjs`)

`reelreader duel` and `duel --score`.

| Key | Default | What it does |
|---|---|---|
| `duel.priorSd` | 1.5 | How far apart entries of one set are expected to be, in log-odds. Smaller pulls an entry with few picks harder toward its set's level. |
| `duel.keepP` | 0.9 | How likely a challenger must be the stronger before it replaces the champion (and under `1 - keepP` it is dropped). |
| `duel.trustPairs` | 20 | Pairs of two versions (not a version and the bar) a model judge must share with people before it may sort versions; the low end of its agreement on them must also be over a half. |
| `duel.repeatEvery` | 8 | One pair in this many comes back with its sides swapped. |

### `ending`: the loop seam and how a clip ends (`watchending.mjs`)

| Key | Default | What it does |
|---|---|---|
| `ending.hold` | 0.1 | A step (thumbnail change, %) under this is held; also the floor of the seam's step. |
| `ending.seamRatio` | 2 | The picture seam is seamless when its jump is at most this many of the ends' own steps. |
| `ending.endWin` | 1 | The seconds at each end the step is taken over. |
| `ending.audioWin` | 0.05 | The sound's windows (s) for its seam and ending. |
| `ending.audioFloor`, `ending.audioSteps` | 3, 2 | The sound seam is seamless when its jump is at most `audioFloor` dB or `audioSteps` of its median step. |
| `ending.silent` | -55 | Sound under this (dB) is silence. |
| `ending.silentTail` | 0.5 | The sound ends "silent" when its last `silentTail` seconds are under `silent`. |
| `ending.cutOffTail`, `ending.cutOffDb` | 0.25, 6 | The sound is "cut off" when its last `cutOffTail` seconds are within `cutOffDb` dB of its median. |
| `ending.fadeDb` | 10 | A sound fade falls this many dB from the median and ends at least that far under it. |
| `ending.endCard` | 1 | The last seconds read for an end card (a title or a held frame). |
| `ending.fade` | 2 | The last seconds read for a fade, of the picture or the sound. |
| `ending.dark`, `ending.darkFrom` | 0.06, 2 | A fade to black ends under `dark` brightness from at least `darkFrom ×` that. |
| `ending.white`, `ending.whiteDrop` | 0.9, 0.2 | A fade to white ends over `white` from at most `white − whiteDrop`. |
| `ending.tailShare`, `ending.tailMin`, `ending.tailMax` | 0.15, 1, 3 | The tail whose energy is read: this share of the clip, clamped to these seconds. |
| `ending.builds`, `ending.trails` | 1.3, 0.7 | The tail's motion over the clip's: over `builds` it builds, under `trails` it trails off. |

### `faces`: faces turned to the camera, and expressions (`watchfaces.mjs`)

| Key | Default | What it does |
|---|---|---|
| `faces.yaw` | 0.2 | Nose across from the eyes' middle, in eye distances, within which a face is turned to the camera (about 18 degrees). |
| `faces.pitchFront`, `faces.pitch` | 0.49, 0.17 | Nose down from the eye line, as a share of the eye-to-mouth drop, for a frontal face, and the room either side. |
| `faces.exprMinPx` | 32 | The smallest face (box height in pixels at 320 high) whose expression is read. |
| `faces.exprMax` | 60 | At most this many faces go to the expression model, spread over the frames. |

### `focus`: focus pulls and racks over time (`watchfocus.mjs`)

The 8×6 block grid and the 9-pixel Crete box are how the measure is defined
and stay in the code.

| Key | Default | What it does |
|---|---|---|
| `focus.smoothSec` | 0.5 | Moving-average smoothing window (s) after a 3-sample median spike filter. |
| `focus.reversal` | 0.025 | Minimum turn-back (re-blur ratio) to reverse a leg in the zig-zag rule. |
| `focus.minRise` | 0.08 | Minimum change in whole-frame blur ratio for a focus pull event. |
| `focus.minSec` | 0.5 | Minimum duration (s) of a focus pull or rack leg. |
| `focus.minDirRise` | 0.04 | Minimum change in the smaller of the horizontal and vertical blur ratios. |
| `focus.dirBalance` | 0.35 | Minimum ratio of the smaller directional change to the larger (rejects directional motion blur while allowing pulls on anisotropic detail such as text). |
| `focus.minBlockTex` | 0.008 | Upper cap for the mean neighbour luminance difference (0 to 1) required for a block to count as textured. |
| `focus.minTexFloor` | 0.002 | Lower floor for the noise-relative block texture bar on very clean dark or low-contrast frames. |
| `focus.noiseTexMult` | 2 | Multiplier on the frame's median Immerkaer noise estimate for the block texture bar (clamped to `minTexFloor`–`minBlockTex`). |
| `focus.blockMinRise` | 0.03 | Minimum change in both directions inside a block to vote for a whole-frame pull. |
| `focus.minAgreeShare` | 0.6 | Minimum share of textured blocks agreeing in both directions for a whole-frame pull. |
| `focus.contSec` | 0.3 | Spacing (s) between neighbouring samples checked for coarse luminance continuity all through a leg. |
| `focus.minContCorr` | 0.8 | Minimum Pearson correlation of coarse 8×6 block luminances between samples `contSec` apart all through a leg. |
| `focus.minCoarseStd` | 0.015 | Below this spatial std of coarse block luminances, there is no layout to correlate. |
| `focus.minHalfRatio` | 0.3 | Minimum change in the half-size re-blur ratio as a fraction of the whole-frame blur change, in the same direction (rejects enlargement of sharp texture). |
| `focus.maxZoomGain` | 0.06 | Maximum correlation gain from radially scaling the start frame's 8×6 coarse grid to match the end frame (rejects push-ins and pull-outs even without a camera track). |
| `focus.minZoomCorr` | 0.85 | Minimum scaled-grid correlation required before `maxZoomGain` rejects a leg as a zoom (avoids false hits on rearranging footage). |
| `focus.maxLogZoom` | 0.2 | Maximum absolute cumulative log-scale (`|ln(zoom)|`) from the camera track over a leg (rejects push-ins even on soft footage). |
| `focus.maxWrongGradLog` | 0.15 | Maximum log change in mean gradient strength allowed in the wrong optical direction (rejects darkening with clipping that mimics sharpening). |
| `focus.minRackBlocks` | 4 | Minimum textured blocks in each trading group (softening and sharpening) for a rack. |
| `focus.minRackShare` | 0.15 | Minimum share of textured blocks in each trading group for a rack. |
| `focus.minRackActiveShare` | 0.55 | Minimum combined share of textured blocks softening or sharpening during a rack (rejects rearranging scenes where only a scattering of blocks drift). |
| `focus.rackBlockRise` | 0.045 | Minimum change in both directions inside a block to join a rack's softening or sharpening group. |
| `focus.rackMinSwing` | 0.08 | Minimum swing between the softening and sharpening groups' mean blur across a rack leg. |
| `focus.minBlockPx` | 64 | Minimum unmasked pixels in a block for it to be used. |

### `footage`: black bars, title cards, still overlays (`watchfootage.mjs`)

| Key | Default | What it does |
|---|---|---|
| `footage.bars.lumaMax`, `footage.bars.brightShare`, `footage.bars.spatialStdMax` | 0.035, 0.02, 0.009 | A bar row or column: mean luminance under `lumaMax`, under `brightShare` of it bright, flat across. |
| `footage.bars.diffMax`, `footage.bars.holdFrac` | 0.004, 0.95 | ...and unchanged (under `diffMax`) in at least `holdFrac` of the sample pairs. |
| `footage.bars.minShare`, `footage.bars.minRemaining` | 0.02, 0.25 | A bar is at least this share of the frame; a crop leaving under `minRemaining` of either side is refused. |
| `footage.title.diffMax`, `footage.title.movedFracMax` | 0.008, 0.02 | A title card holds still against its neighbours. |
| `footage.title.groundShareMin`, `footage.title.flatFracMin` | 0.6, 0.65 | ...on one flat ground over this share of the frame, with this share of its inside flat... |
| `footage.title.edgeMin`, `footage.title.edgeMax` | 0.004, 0.35 | ...and between these shares of sharp edges (letters). |
| `footage.title.apart`, `footage.title.apartMin` | 4, 0.03 | A card differs from the footage a second away by `apart ×` its own one-second change, and by at least `apartMin`. |
| `footage.title.nearest` | 3 | Or from the nearest footage sample anywhere by this × the footage's one-sample change. |
| `footage.overlay.stillFrac`, `footage.overlay.diffMax` | 0.9, 0.015 | A still overlay's pixels hold still in `stillFrac` of the samples, changing under `diffMax`... |
| `footage.overlay.edgeMin`, `footage.overlay.maxShare` | 0.08, 0.35 | ...seeded where their still edge is over `edgeMin`; past `maxShare` of the frame it is the picture, not an overlay. |
| `footage.overlay.pairMoves` | 0.00025 | Two samples whose mean change is under this (0 to 1) are a held picture and say nothing about an overlay. |
| `footage.overlay.surroundSide`, `footage.overlay.surroundStep`, `footage.overlay.surroundEdge` | 0.2, 0.03, 0.95 | A plain still ground (no step over `surroundStep`) reaching `surroundSide` of all four sides of the frame goes round the picture; a still edge with `surroundEdge` of its points beside it is the picture's rim, not an overlay. |

### `freeze`: when the picture stands still (`watch.mjs`)

| Key | Default | What it does |
|---|---|---|
| `freeze.read.below` | 0.025 | Under this % change a sample, the picture stands still. |
| `freeze.read.minSeconds` | 2 | A stillness this long or longer is a freeze. |
| `freeze.read.blipSeconds`, `freeze.read.blipBelow`, `freeze.read.blipShare` | 0.5, 0.3, 0.25 | A change up to `blipSeconds` long, every sample under `blipBelow` %, and at most `blipShare` of the stillness so far, does not end it (an encoder re-sending a held frame). |
| `freeze.read.changedBelow` | 0.0001 | The share of pixels that changed by more than 8 levels in a sample must be under this too: a small figure moving in a locked, dark shot is not a freeze (R-170). |
| `freeze.read.blackBelow` | 0.02 | A sample darker than this on average is black, not a held picture: a fade held black under the sound is not a freeze (R-176). |
| `freeze.read.blackShare` | 0.9999 | So is a sample with at least this share of its pixels under a tenth of full brightness: a film's raised black before its first title (R-176). |
| `freeze.read.resendBelow`, `freeze.read.resendMoved` | 1.5, 2 | One sample changing by less than this %, with no part of the picture (16 by 9 cells) lighter or darker by `resendMoved` grey levels, and still again straight after, is a key frame sending the held picture again and does not end a freeze (R-86). |
| `freeze.still` | 0.1 | Under this median % change a sample, the whole take is a still: no swells, calm or arc are read from it. |

### `hand`: plate moved by hand against a camera glide (`watchhand.mjs`)

Over spans where the picture glides or turns rigidly, asks what stays fixed to
the frame and what travels with the picture.

| Key | Default | What it does |
|---|---|---|
| `hand.minShift`, `hand.spanSec`, `hand.targetShift` | 2.5, 3, 8 | Least rigid shift (% of width) for a pair to be judged, longest chained span (s) built for slow glides, and the shift (% of width) a chained span aims for. |
| `hand.overlay.gradMin`, `hand.overlay.staticRatio`, `hand.overlay.maxShare` | 7, 0.55, 0.25 | Internal burnt-in overlay guard: temporal-mean gradient (grey levels/px) and ratio of mean-image gradient to mean per-frame gradient above which an edge is masked; past `maxShare` of the frame it is the scene, not an overlay. |
| `hand.light.fixedAmp`, `hand.light.fixedTrackRms`, `hand.light.fixedR2`, `hand.light.fixedAsymR2` | 0.12, 0.02, 0.45, 0.1 | Fixed off-centre lamp (`plate`): least spatial spread of the fixed 2D quadratic illumination field reconstructed from tracked brightness shifts, least predicted tracked brightness change (log units), least R² of that fixed field across all gliding pairs, and least extra R² over a centred concave-down symmetric dome (separates an off-centre lamp from lens vignetting or an on-camera lamp). |
| `hand.light.litMin`, `hand.light.minPatches`, `hand.light.lampAmp`, `hand.light.lampR2`, `hand.light.meanR2`, `hand.light.lampCorrMS`, `hand.light.chromaMax`, `hand.light.minStay`, `hand.light.moveScore`, `hand.light.maxFixedR2` | 12, 26, 0.25, 0.34, 0.28, 0.5, 0.5, 0.03, 0.7, 0.3 | Travelling smooth neutral light (`light.travels` fact, never a vote): luminance floor for lit pixels, least of the 40 macro-patches that must be lit, least smooth spread of lit p90, least adjusted quadratic R² on lit p90 and mean, least mean-vs-spread correlation, maximum pairwise RMS spread difference between the zero-mean log-R, log-G and log-B domes relative to their mean spread (rejects coloured dye gradients), least stay-put residual, least normalised move advantage, and maximum fixed-lamp R². |
| `hand.border.darkMax`, `hand.border.litMin`, `hand.border.minShare`, `hand.border.maxShare`, `hand.border.minPred`, `hand.border.minActive`, `hand.border.occMin` | 14, 25, 0.06, 0.8, 0.015, 0.004, 0.7 | Fixed dark-surround border or lit disc (`plate` only): 0-255 grey ceiling for a dark neighbourhood, lit-pixel floor for active boundary crossings, min/max temporal-mean dark share of the frame, least swept boundary share, least active lit-crossing share, and least share of crossings clipped to dark behind the fixed border. |
| `hand.slosh.pushMin`, `hand.slosh.winSec`, `hand.slosh.maxRigid`, `hand.slosh.minSpeed`, `hand.slosh.minAlign`, `hand.slosh.minShare` | 2.5, 1.5, 0.55, 0.8, 0.5, 0.45 | Liquid slosh after a push stops (`plate`): least glide speed before the stop (% width/s), seconds watched after the stop, maximum rigidity of the post-stop flow (rules out a camera easing to a halt), least forward flow surge (% width/s), least directional alignment, and least share of blocks moving forward (bulk liquid, not one small object). |
| `hand.path.revDot` | -0.5 | Supporting path read (never decides alone): cosine under which two glides count as a reversal. |

### `hook`: one score for the opening (`watchhook.mjs`)

Four parts, each scored 0 to 1, weighted and summed to a score out of 100.
A part not read is left out and the others share its weight. Every number
but `hook.soundFloor` and `hook.sharpOnsetDb` must be 0 or more, and the four weights must not all be 0. A run with
changed hook weights also says so on the hook's own line and in its report
section.

| Key | Default | What it does |
|---|---|---|
| `hook.seconds` | 3 | The opening's length (s). |
| `hook.weights.face`, `hook.weights.motion`, `hook.weights.text`, `hook.weights.sound` | 0.3, 0.3, 0.2, 0.2 | Each part's weight. 0 drops a part. |
| `hook.motionFull` | 3 | Mean % change between samples that scores motion full. |
| `hook.cutBonus` | 0.25 | Added to motion for each cut inside the opening. |
| `hook.faceFull` | 0.25 | Face height, as a share of the frame, that scores full (any face scores half). |
| `hook.soundFloor` | -45 | Sound starts at the first sample louder than this (dB). |
| `hook.onsetFull` | 0.5 | A sound or voice onset by this many seconds scores full, at `seconds` nothing. |
| `hook.textFull` | 1.5 | Words on screen by this many seconds score full. |
| `hook.textLate` | 0.6 | Words after `textFull` but inside the opening. |
| `hook.sharpOnsetDb` | -35 | The telemetry's `audioOnsetSec35`: the first 100 ms louder than this (dBFS). Not in the score. |

### `mode`: liquid or general (`watchmode.mjs`)

A film reads liquid when all three cues pass, or all but `pageCovers` when its
page names a liquid technique. `--liquid` and `--general` override.

| Key | Default | What it does |
|---|---|---|
| `mode.maxCutsPerMin` | 2 | One take: at most this many hard cuts a minute. |
| `mode.maxSplicesPerMin`, `mode.spliceSec` | 4, 40 | Up to this many are a show's splices, where its own motion and a dark ground both hold, over at least this many seconds watched (47p-3b). |
| `mode.maxWholeShare`, `mode.minOwnFlow` | 0.5, 0.3 | Its own motion: under this share moving as one whole, and at least this own flow (% of the width a second). |
| `mode.minNearBlack`, `mode.minColourfulness` | 0.1, 30 | Coloured light on a dark ground: at least this share near black and this colourfulness. |
| `mode.minFilledColourfulness` | 68 | The light cue's second way, for one take only: strongly coloured light filling the frame, at least this colourfulness whatever the share near black (a projection filmed close, 47x-16e). |
| `mode.maxFaceShare` | 0.25 | A face in this share or more of eight frames spread over the clip reads it as general, whatever the cues (a light show has no people in it, R-171). |
| `mode.maxTextShare` | 0.5 | Words on screen (marks not counted) this share of the time or more read the clip as general, whatever the cues and the page say: a card, a page or a lyric video, not a light show. |
| `mode.stillScene` | 0.45 | A film read as liquid carries a warning when this share of the places that can be followed never move (a fixed camera on a street or a tank, 47p-3c). It does not change the read. |
| `mode.pageCovers` | 1 | Cues a page's technique words can make up for. |

### `overall`: the arc and character in sentences (`watchoverall.mjs`)

| Key | Default | What it does |
|---|---|---|
| `overall.still` | 0.1 | Under this median motion there is no arc. The same floor as `freeze.still`: set both together. |
| `overall.arc.holdSpread` | 0.3 | Thirds spread under this share of the mean: it holds. |
| `overall.arc.buildRatio`, `overall.arc.buildMid` | 1.4, 0.9 | Builds: the last third `buildRatio ×` the first, the middle at least `buildMid ×` it (settles is the mirror). |
| `overall.arc.settleMid` | 1.1 | Settles: the middle at most this × the first. |
| `overall.arc.swellRatio` | 1.25 | Swells: the middle this × the higher end; dips: this × under the lower. |
| `overall.surges`, `overall.steady` | 0.6, 0.25 | Smoothed motion's spread over its mean: over `surges` "in surges", under `steady` "steadily". |
| `overall.peakOver`, `overall.peakWhole` | 1.8, 0.75 | The strongest motion is named past this × the median, where at least `peakWhole` of its window is read. |
| `overall.restDiv`, `overall.restSec` | 3, 2 | The longest rest: under p90 / `restDiv`, at least `restSec` seconds. |
| `overall.lumDrift`, `overall.colourDrift` | 0.08, 0.15 | First third to last: brightens or darkens past `lumDrift`, gains or loses colour past `colourDrift`; a return by as much says it came back. |
| `overall.syncWith`, `overall.syncApart` | 0.4, 0.2 | Motion and music: "goes with" from `syncWith`, "its own time" under `syncApart`. |
| `overall.peakMoved`, `overall.syncMoved` | 0.25, 0.2 | Between two reads: the peak moved this share of the film, the sync this much. |

### `pace`: shot rhythm and sections (`watchpace.mjs`)

| Key | Default | What it does |
|---|---|---|
| `pace.hookSec` | 3 | The opening (s) held against the rest. |
| `pace.hookMinSpans` | 4 | No opening read under this many openings watched. |
| `pace.soundDb` | -45 | Sound starts at the first sample louder than this (dB). |
| `pace.minShots` | 4 | Each section by pace is at least this many shots. |
| `pace.penalty` | 5 | Each extra section costs `penalty × σ² × ln n`: higher, fewer sections. |
| `pace.sigmaFloor` | 0.15 | The least shot-to-shot spread (of log lengths) assumed. |
| `pace.splitRatio` | 1.5 | Neighbouring sections whose average lengths differ by less than this ratio are joined. |
| `pace.paceRatio` | 1.33 | A section is quick or slow when its average shot is this ratio off the clip's. |
| `pace.curve.windowDiv`, `pace.curve.windowMinSec` | 10, 5 | The intensity curve's windows: a tenth of the span, 5 s at least. |

### `people`: people (bodies) seen without a face (`watchpeople.mjs`)

| Key | Default | What it does |
|---|---|---|
| `people.on` | true | Runs the body detector on frames where no face was found (skipped in liquid mode, where liquid light shows trigger false bodies). `false` skips it. |
| `people.minScore` | 0.55 | Person-class confidence bar (calibrated above every made liquid-like texture tested, max 0.481, while keeping the test profile image at 0.571). |
| `people.nmsIou` | 0.45 | Non-maximum suppression overlap bar for person boxes. |
| `people.personShare` | 0.5 | Share of a shot's frames that must hold a body to count bodies in that shot (and at least two frames where the shot has two or more). |
| `people.from.extremeCloseUp`, `people.from.closeUp`, `people.from.mediumCloseUp`, `people.from.medium`, `people.from.full` | 0.96, 0.9, 0.7, 0.4, 0.2 | Body box height (a share of the frame's) where each shot size begins when no face is found. Under `full` is a long shot. |
| `people.fullAspect` | 0.5 | Width-to-height ratio at or below which a body box is capped at `full` (standing bodies are about 0.3 to 0.45 wide for their height; the test profile image is 0.618, the test portrait is 0.770). |
| `people.closeAspect` | 0.85 | Width-to-height ratio below which a body box is capped at `medium close-up` (head and shoulders alone are near 1 or wider; the test portrait pasted at face share 0.45 is 0.924). |

### `physics`: the rigid turn, the flow words, the gap steps, the technique guesses (`watchphysics.mjs`)

The block match's own bars are how the flow is measured and stay in the code.
Word lists as in `design`.

| Key | Default | What it does |
|---|---|---|
| `physics.turn.ratio`, `physics.turn.pairs`, `physics.turn.sense` | 0.75, 0.6, 0.8 | A pair turns when a turn leaves under `ratio` of the residual; the clip turns when `pairs` of its pairs do, `sense` of them one way. |
| `physics.words.own` | 0.5, 2, 6, 15 | nearly still, slow, flowing, brisk, fast (own flow, % of the width a second). |
| `physics.words.div` | -0.02, 0.02 | drawing in, neither, spreading out. |
| `physics.words.carried` | 0.2, 0.5, 0.75 | changes in place, part carried, mostly carried, carried. |
| `physics.words.spectrum` | -2.8, -1.8 | steep, a cascade, shallow. |
| `physics.words.turnover` | 0.5, 2, 6 | churning, lively, unhurried, stately. |
| `physics.curlMin`, `physics.turnPeriodMax` | 0.01, 120 | A steady turn is said from this curl, with a period under this many seconds. |
| `physics.driftMin` | 0.3 | A drift up or down is said from this % of the width a second. |
| `physics.steps.*` | carried 0.15, spectrum 0.4, wholeShare 0.2, curl 0.05 | A physics gap's just-noticeable step. |
| `physics.turn.minDeg`, `physics.turn.minSec`, `physics.turn.change` | 30, 1, 1.3 | A part of a turn that changes counts from this many degrees in all and this many seconds; its pace changes when the last third turns this many times faster or slower than the first (R-22). |
| `physics.ownFloor` | 0.25 | Own flow under this (% of the width a second) is the read's own floor: it compares as this, on flow speed and turnover, so two takes that only slide hold (47x-17). |
| `physics.ratioStep` | 1.5 | The step of flow speed, turnover and lifetime, as a ratio. |
| `physics.techniques.turnWhole`, `physics.techniques.turnPeriod` | 0.5, 90 | A turned glass or dish is guessed when whole-field motion is over this share and one turn takes under this many seconds. |
| `physics.techniques.panWhole`, `physics.techniques.panSpeed` | 0.5, 2 | Otherwise a pan or slid plate, from this share moving at over this % of the width a second. |
| `physics.techniques.spread` | 0.03 | Pours or presses, from divergence over this (per second). |
| `physics.techniques.gravity` | 0.5 | Gravity (drift down) or buoyancy (drift up) past this % of the width a second. |
| `physics.techniques.viscousOwn`, `physics.techniques.viscousLife` | 1.5, 8 | Viscous oils or slowed footage: own flow under this, a picture living over this many seconds. |
| `physics.techniques.fastOwn` | 12 | Thin, fast liquids or time-lapse: own flow over this. |
| `physics.techniques.filamentEl`, `physics.techniques.filamentCoh` | 0.35, 0.5 | Dye stretched by shear: elongation under the first, flow-line coherence over the second. |
| `physics.techniques.cellsEl`, `physics.techniques.cellsForms` | 0.75, 8 | Cells and droplets: elongation over the first, at least the second forms a frame. |
| `physics.techniques.mirror` | 0.85 | A kaleidoscope or mirror, from mirror or half-turn symmetry over this. |
| `physics.techniques.softEdge` | 2.5 | Soft focus: edge width over this % of the width. |
| `physics.techniques.sharpEdge`, `physics.techniques.sharpSlope` | 0.5, -2.2 | Sharp macro or a high-resolution render: edge width under the first, spectrum slope over the second. |
| `physics.techniques.darkP5`, `physics.techniques.darkColour` | 0.05, 45 | Colour on a dark ground (projected or UV): 5th luminance under the first, colourfulness over the second. |
| `physics.techniques.montageCuts` | 6 | An edited montage: over this many cuts a minute. |

### `plate`: halo, hard seam and shaking plate (`watchplate.mjs`)

Three independent fault reads for liquid renders and video; each returns null when there are too few edges, samples or pairs to judge.

| Key | Default | What it does |
|---|---|---|
| `plate.halo.minEdges` | 24 | Strong edges needed across the working stills before judging a halo (fewer gives null). |
| `plate.halo.minStep`, `plate.halo.minStepShare` | 0.08, 0.32 | Minimum brightness step between the two plateaus and minimum share of local profile range so ring-drawn bubbles and cell walls are not mistaken for step overshoots. |
| `plate.halo.minOvershoot`, `plate.halo.minRelOvershoot` | 0.025, 0.07 | Least absolute luminance overshoot and share of the edge step for one edge to carry a halo. |
| `plate.halo.minShare` | 0.55 | Share of strong edges that must carry the same-sign, consistent-width overshoot. |
| `plate.halo.maxWidthCv` | 0.55 | Most robust spread (IQR-based CV) of the overshoot widths across edges. |
| `plate.halo.minHalfShare`, `plate.halo.minHalfRatio` | 0.3, 0.45 | Least overshoot share on the weaker half of any normal-angle split, and its ratio to the stronger half (rejects directional rim light). |
| `plate.seam.minSamples` | 8 | Active samples needed before judging a seam (fewer gives null). |
| `plate.seam.minStep`, `plate.seam.flankRatio` | 0.05, 2.5 | Per-sample RGB step across a pixel and how many times above its parallel neighbours 2–3 px away it must stand. |
| `plate.seam.minPixelHold` | 0.35 | Share of lit samples a pixel must exceed the step bar to join a seam segment. |
| `plate.seam.minLengthShare`, `plate.seam.minHoldShare` | 0.3, 0.45 | Shortest contiguous share of the line's length across the frame, and median hold share along that segment. |
| `plate.seam.edge` | 0.04 | Share of the width and height next to each side of the frame where a line is taken for the picture's own border, not a seam. |
| `plate.seam.minSideStd`, `plate.seam.minSideLit` | 0.015, 0.06 | Temporal luma spread and peak brightness required on both sides of the seam (rejects black borders and still overlays). |
| `plate.seam.minLineRatio` | 2.0 | Mean step across the whole seam segment over its parallel neighbours. |
| `plate.seam.mirrorCorr`, `plate.seam.mirrorMaxRatio`, `plate.seam.mirrorHoldShare` | 0.93, 0.35, 0.65 | Mirror-join correlation across the strip, max mirrored-over-unflipped error ratio, and share of sampled frames that must hold. |
| `plate.shake.minPairs` | 12 | Textured consecutive sample pairs needed before judging shake (fewer gives null). |
| `plate.shake.minHz` | 1.0 | Lowest shake frequency (Hz); slower sway falls below the shake band. |
| `plate.shake.minSize` | 0.2 | Least high-pass RMS rigid displacement (% of width) to call a shake. |
| `plate.shake.minRigidShare` | 0.55 | Least share of rapid quadrant motion explained by one rigid translation (rejects liquid boil and beat zoom). |
| `plate.shake.maxNetRatio` | 0.45 | Most net travel over total oscillatory travel (rejects steady glides). |
| `plate.shake.nyquistShare` | 0.35 | Share of the sample rate from which the shake line warns the rate is near Nyquist. |

### `platform`: the bars a platform's numbers are checked with (`watchplatform.mjs`)

The platforms' own numbers (length limits, sizes, safe zones, loudness
targets) are not weights: they are facts with a source and a date, in
`PLATFORMS`, and [platforms.md](platforms.md) says where each came from.

| Key | Default | What it does |
|---|---|---|
| `platform.screenTol` | 0.02 | A shape within this share of the screen's fills it. |
| `platform.aspectSlack` | 0.01 | Room over a platform's widest shape (Shorts: square). |
| `platform.lengthSlack` | 0.5 | Seconds of room over a length limit. |
| `platform.loudness.turnsDownDb` | 1 | On a platform that turns loud uploads down, more than this over the target is named. |
| `platform.loudness.quietDb`, `platform.loudness.loudDb` | 3, 3 | A master this many dB under, or over, the target is named. |
| `platform.loudness.peakDbtp` | -1 | True peaks over this may clip in the platform's encode. |
| `platform.boxUnder` | 0.25 | A box (an overlay, a text) this share or more under the app's buttons or caption is named. |
| `platform.clearShare` | 0.4 | Crowded when the clear middle holds under this share of its fair share of the picture's detail. |
| `platform.textSec` | 1 | On-screen text up for less than this many seconds is not held against the safe zones. |
| `platform.faceTime` | 0.25 | The main face counts as under the app when `boxUnder` of it is, in this share of the frames with a face. |

### `quality`: picture quality (`watchquality.mjs`)

| Key | Default | What it does |
|---|---|---|
| `quality.clipHigh`, `quality.clipLow` | 250, 5 | 8-bit luminance at or over `clipHigh` is blown, at or under `clipLow` crushed. |
| `quality.blurSharp`, `quality.blurSoft` | 0.4, 0.55 | Re-blur ratio under `blurSharp` reads sharp, under `blurSoft` a little soft, else soft. |
| `quality.flickerFault` | 15 | Flicker over this many grey levels is named in `## Footage` as a fault (R-179). |
| `quality.lineLevel` | 6 | A thin line stands out from the frames before and after, and from the rows above and below, by over this many grey levels. |
| `quality.tapeLines`, `quality.tapeAcross`, `quality.tapeCells` | 300, 2.5, 0.3 | Tape lines are named in `## Footage` at this many short horizontal lines a megapixel, `tapeAcross` times as many as vertical ones, in `tapeCells` of the frame's 16 by 9 cells (R-179). |
| `quality.darkMean`, `quality.blowMean` | 35, 235 | A sample whose mean luminance (8-bit) is under `darkMean` counts toward `darkCrushShare`, over `blowMean` toward `highlightBlowoutShare`. |
| `quality.contrastTail` | 0.01 | `contrastRangeMed` takes each frame's brightest and darkest this share in from each end, so one hot pixel does not read as full contrast. |
| `quality.darkShare`, `quality.blowShare` | 0.25, 0.25 | The comfort line under Picture quality names the dark, or the near white, from this share of samples. |

### `repetition`: unique frames, loops and held stills (`watchrepeat.mjs`)

| Key | Default | What it does |
|---|---|---|
| `repetition.maxFrames` | 300 | Samples compared, evenly spaced. |
| `repetition.hold` | 0.1 | Neighbouring thumbnails differing by under this % are a held still. |
| `repetition.floor` | 0.2 | A sample is new only when farther than this % from every earlier one (and than half the local step). |
| `repetition.loopGap` | 2.0 | A return must be at least this many seconds on. |
| `repetition.loopWindow` | 1.0 | The window (s) compared for a return. |
| `repetition.loopScoreMin` | 0.5 | From this loop score a loop's period and times are named. |

### `profile`: faces turned away (`watchprofile.mjs`)

| Key | Default | What it does |
|---|---|---|
| `profile.on` | true | Look for faces turned away with the second model where YuNet finds none (R-186). `false` is YuNet alone, as before 0.3.11. |
| `profile.minScore` | 0.7 | A find of the profile model counts as a face from this score (the model's own demo's bar). |
| `profile.nmsIou` | 0.3 | Two of its finds overlapping more than this are one face. |
| `profile.scale` | 1 | The 320-high frame is scaled by this before the model sees it (1.5 lost the selfie's profiles at 9.5 and 10.5 s). |

### `scale`: shot size from faces (`watchscale.mjs`)

| Key | Default | What it does |
|---|---|---|
| `scale.minScore` | 0.75 | A detection counts as a face from this score. |
| `scale.nmsIou` | 0.3 | Two detections overlapping more than this are one face. |
| `scale.faceShare` | 0.5 | A shot has a face when at least this share of its frames do. |
| `scale.every`, `scale.maxFrames` | 1, 300 | Faces are looked for one frame every `every` seconds (at least three a shot), spread wider so a film never costs more than `maxFrames` detections (R-172). |
| `scale.from.extremeCloseUp`, `scale.from.closeUp`, `scale.from.mediumCloseUp`, `scale.from.medium`, `scale.from.full` | 0.6, 0.35, 0.22, 0.12, 0.05 | The face's height, as a share of the frame's, where each size begins (under `full` is a long shot). |
| `scale.wider` | 1.78 (16:9) | A frame wider than this shape (width over height) has its faces measured as it plays, letterboxed on a screen of this shape, not against its own shorter height (R-188). |
| `scale.moveRatio` | 1.5 | A shot is said to go from one size to another when its first and last faces are in different sizes (close, medium, wide) and differ in height by at least this ratio (R-47). |

### `script`: the script's arc from subtitles (`watchscript.mjs`)

Read only when there is a subtitle file (`--subs`, or an .srt or .vtt beside the clip). The word
lists (function words, signposts, fillers, housekeeping phrases) are part of what each measure
means and stay in the code.

| Key | Default | What it does |
|---|---|---|
| `script.minWords` | 40 | Under this many words the quarters (type-token ratios, new words, callbacks) are null. |
| `script.introShare` | 0.15 | Housekeeping phrases are counted in this first share of the words. |
| `script.repeatRun` | 3 | A run of this many identical lines in a row (a transcript's loop) keeps its first. |
| `script.heldSec`, `script.heldWordsPerSec` | 15, 1 | A line up longer than this many seconds, at fewer words a second than this, is flagged as a likely transcript error. |

### `shape`: swells, calm, hues and reorganisations (`watch.mjs`)

| Key | Default | What it does |
|---|---|---|
| `shape.swellOver` | 1.8 | A swell: smoothed motion over this × its median... |
| `shape.swellNearSec`, `shape.swellApartSec` | 2, 4 | ...the top within this many seconds either side, and at least `swellApartSec` after the last. |
| `shape.calmDiv` | 3 | Calm: motion under its 90th percentile divided by this. |
| `shape.hueColour`, `shape.hueShare` | 0.05, 0.08 | A frame's hues: on a frame at least `hueColour` coloured, each hue holding `hueShare` of the colour. |
| `shape.reorgDiff`, `shape.reorgLagSec`, `shape.reorgGapSec` | 0.5, 3, 5 | A reorganisation: the hue layout changes by over `reorgDiff` across `reorgLagSec` seconds, `reorgGapSec` after the last. |

### `shots`: the beat, motion hits, lurches (`watchshots.mjs`)

| Key | Default | What it does |
|---|---|---|
| `shots.beat.tol` | 0.07 | A cut within this many seconds of a beat is on it. |
| `shots.beat.luckP` | 0.05 | Under this chance (binomial) the count on the beat is "not luck". |
| `shots.beat.minCuts` | 3 | Cuts (or motion hits) needed before luck or off-beat is judged. |
| `shots.beat.offBeatSpread` | 0.375 | Fewer on the beat than chance and a mean offset of at least this share of the period: between the beats, on purpose. |
| `shots.tempo.onsetDb`, `shots.tempo.minOnsets`, `shots.tempo.minCorr` | 3, 8, 0.1 | A beat is looked for only with `minOnsets` rises of `onsetDb` or more, and found only when its best lag correlates at `minCorr` of the zero lag. |
| `shots.accent.ratio`, `shots.accent.min`, `shots.accent.floor` | 3, 1, 0.05 | A motion hit inside a shot is a local peak of at least `min` and `ratio ×` the median around it (floored at `floor`). |
| `shots.accent.winSec` | 2 | The seconds around a sample that median is taken over. |
| `shots.accent.maxChance` | 0.4 | Motion hits are not timed when the window would put more than this share of moments on a beat by chance. |
| `shots.lurch.stillSec`, `shots.lurch.stillMax` | 0.5, 1.0 | A still run: at least `stillSec` seconds under `stillMax` motion. |
| `shots.lurch.withinSec`, `shots.lurch.min`, `shots.lurch.ratio` | 0.3, 4, 1.5 | Then within `withinSec` a sample of at least `min` and `ratio ×` the pace before: a lurch. |
| `shots.paletteShare` | 0.08 | A colour needs this share of a shot to be in its palette. |

### `waves`: speeding up and slowing down in place (`watchwaves.mjs`)

| Key | Default | What it does |
|---|---|---|
| `waves.moving` | 0.9 | A place counts when it moves at least this fast on average (% of the width a second); under it the match's own wander is a wave. |
| `waves.seen` | 0.6 | ...and could be followed this share of the time. |
| `waves.places` | 4 | At least this many of the 40 places a stretch must count. |
| `waves.words.swell` | 0.6, 1.1, 2 | a steady flow, a little, speeds up and slows down, strong waves (doublings of speed). |
| `waves.words.turnback` | 0.2 | From here it is said to rock back. |

### `texture`: fine detail of its own, lines or grain (`watchtexture.mjs`)

| Key | Default | What it does |
|---|---|---|
| `texture.stills` | 12 | Moments looked at, two frames each (at most two a second). |
| `texture.smooth` | 0.02 | A tile is smooth when its fine detail's contrast is under this share of its light. |
| `texture.lines` | 0.6 | From this coherence a tile's detail is lines; under it, grain. |
| `texture.lit` | 0.12 | Tiles darker than this (0 to 1) are left out. |
| `texture.words.cover` | 0.25, 0.6, 0.85 | mostly smooth, some texture, textured in most places, all over. |
| `texture.words.fine` | 0.34, 0.45 | soft for its size, fairly fine, very fine. |

### `range`: the range label against the picture (`watchrange.mjs`)

| Key | Default | What it does |
|---|---|---|
| `range.stills` | 12 | Moments looked at (at most two a second). |
| `range.below` | 0.006 | Over this share of the picture at levels 4 to 12, a clip labelled limited (or not labelled) has picture under its black level. |
| `range.floor` | 10 | When levels 16 to 19 hold this many times what 9 to 12 do, black is at 16 after all and the label is probably right. |
| `range.above` | 0.02 | Over this share past level 239, the cut highlights are named. |
| `range.tail` | 0.001 | How far in from each end the darkest and brightest levels are taken. |
| `range.black`, `range.white` | 14 to 18, 232 to 238 | A clip labelled full whose darkest and brightest both fall here is limited. |

### `beside`: a clip's colour and detail beside a show's (`watchbeside.mjs`)

| Key | Default | What it does |
|---|---|---|
| `beside.moments` | 10 | Moments looked at, two frames each (at most two a second). |
| `beside.step` | 1.25 | A measure is clearly behind or ahead when it differs by this many times. |
| `beside.lit`, `beside.tinted`, `beside.coloured` | 0.2, 0.04, 0.12 | Lightness (0 to 1) over which a place is lit; chroma over which it has a hue at all, and over which it is strongly coloured. |
| `beside.grey`, `beside.bright`, `beside.greyMore` | 0.05, 0.85, 0.08 | Greyed is lit, under this lightness and under this chroma; said when the clip has this much more of it than the show. |
| `beside.detail` | 0.008 | A tile holds fine detail from this contrast. |
| `beside.shift`, `beside.chance` | 3, 0.3 | How far detail may travel to the next frame (pixels at 480 wide), and how alike noise is at the best of those tries. |
| `beside.raised` | 0.25 | Blacks are raised when the darkest tone is over this: a short range is then "washed out". |
| `beside.palette` | 0.05 | Hues are counted only in a clip with this share of its frame strongly coloured. |
| `beside.floors.range`, `beside.floors.chroma`, `beside.floors.hues`, `beside.floors.contrast`, `beside.floors.coloured`, `beside.floors.amount`, `beside.floors.cover`, `beside.floors.edge` | 0.05, 0.01, 1, 0.005, 0.02, 0.001, 0.03, 0.5 | The least each measure is compared at, so nothing is ten times more than almost nothing; no edge counts as sharper than half a pixel. |

### `kinds`: how many kinds of movement run at once (`watchkinds.mjs`)

| Key | Default | What it does |
|---|---|---|
| `kinds.still` | 0.5 | A region is still under this speed (% of the width a second). |
| `kinds.grain` | 0.35 | How far block matches wander on their own (% of the width a second), taken off what counts as breaking up. |
| `kinds.reach` | 20 | A region turns, spreads or stretches when the point it does so about is this near (% of the width). |
| `kinds.minBlocks`, `kinds.minRegions` | 15, 4 | A region needs this many of its 25 blocks followed, and a moment this many regions. |
| `kinds.words.kinds` | 1.4, 2.1, 2.8 | one, mostly one, about two, three or more kinds at once. |
| `kinds.words.ways`, `kinds.words.pace` | 0.35, 1 | From here regions head different ways, and at different speeds (doublings between the quick and the slow). |

### `movement`: how the liquid flows, camera or liquid, arrivals (`watchmovement.mjs`)

| Key | Default | What it does |
|---|---|---|
| `movement.followMin` | 0.3 | Under this share of the frame followed, the flow's lines are said to be a hint. |
| `movement.moving` | 0.5 | A block moves over this many % of the width a second. |
| `movement.rigid`, `movement.glideMin` | 0.6, 1 | The camera is given the motion when this share of the blocks obey one slide, zoom and turn, and that goes at least this fast (% of the width a second). |
| `movement.near` | 0.2 | How near a block must be to that rule to obey it, as a share of its speed (never under 0.35% a second). |
| `movement.steadySec` | 2 | How far on a field is compared with itself. |
| `movement.words.speed` | 0.5, 2, 6, 15 | nearly still, slow, flowing, brisk, fast. |
| `movement.words.alive` | 0.15, 0.4, 0.75 | hardly any, a part, much, nearly all of the frame. |
| `movement.words.swirl`, `movement.words.oneWay` | 0.35, 0.6 | From here it swirls; from here it goes mostly one way. |
| `movement.words.steady` | 0.35, 0.7 | always changing its course, changing slowly, a standing current. |
| `movement.words.breath` | 0.5, 1.2 | an even pace, some rise and fall, surges and rests (doublings of speed). |
| `movement.arrive.cols` | 24 | Cells across the grid arrivals are read on. |
| `movement.arrive.everySec`, `movement.arrive.skipSec`, `movement.arrive.backSec` | 0.5, 2, 10 | How often it looks (s), the last seconds left out, and how far back it remembers before them. |
| `movement.arrive.reach` | 0.15 | How far away a like patch still counts as the same material moved, as a share of the width. |
| `movement.arrive.differ` | 0.1 | How different in colour and roughness a patch must be to be new (a distance in 0 to 1 colour). |
| `movement.arrive.share`, `movement.arrive.gapSec` | 0.04, 1.5 | An arrival is this share of the frame new at once; two closer than this many seconds are one. |

### `blink`: rims, spots and lines that blink in step (`watchblink.mjs`)

| Key | Default | What it does |
|---|---|---|
| `blink.size` | 7 | Detail is thin when it is under this many pixels across at 480 wide. |
| `blink.windows`, `blink.windowSec`, `blink.minSec` | 3, 8, 4 | At most this many stretches of this many seconds are read, each inside one shot of at least `minSec`. |
| `blink.loHz`, `blink.hiHz` | 1, 5 | The rates that count as a blink, in times a second; slower is a swell, and faster is where a video encoder's own pattern pulses the detail. |
| `blink.regular` | 0.25 | The share of the detail's wobble that must stand on one rate. |
| `blink.depth` | 3 | How far it must go up and down at that rate (% of itself). |
| `blink.keyDepth` | 10 | ...and this far when the rate is the file's own key frames', which refresh the detail all at once. |
| `blink.together` | 0.6 | How far the parts of the frame must keep one moment (1 all at once, 0 any time). |
| `blink.lamp`, `blink.lampPct` | 0.25, 5 | When the picture's own light swings by more than this share of the detail's depth, or by more than this %, the line says the whole picture pulses. |
| `blink.agree` | 0.3 | Two stretches blink at one rate when they are this near (times a second). |
| `blink.where` | 2 | A tile blinks when the rate holds this many times its even share of the tile's wobble. |
| `blink.floor` | 0.3 | Detail under this many grey levels on average is none. |

### `hits`: the sound's hits and whether the picture answers them (`watchhits.mjs`)

| Key | Default | What it does |
|---|---|---|
| `hits.hitDb` | 10 | A hit is a peak of the sound's onset envelope at least this high (dB of rise over the three hundredths of a second before, whole band plus low band). |
| `hits.bassDb`, `hits.brightDb` | 8, 12 | A hit is bright when the band over 1 kHz rises by `brightDb` and by more than the band under 150 Hz; else bass when that band rises by `bassDb`. |
| `hits.guardSec`, `hits.winSec` | 0.02, 0.12 | The picture's biggest step in the `winSec` after a hit is set against its biggest in the `winSec` before; both windows start `guardSec` early, so a step on the hit's own frame is the hit's. |
| `hits.gapSec`, `hits.cutSec` | 0.2, 0.15 | A hit closer than `gapSec` behind another, or within `cutSec` of a cut, is not counted. |
| `hits.least`, `hits.kindLeast` | 8, 6 | Fewer counted hits than `least` is too few to say; a kind (bass, bright) is counted alone from `kindLeast`. |
| `hits.luckP`, `hits.secondP` | 0.05, 0.01 | The picture answers when chance would do as well less often than `luckP`; a second look (one kind of hit alone, the light alone, or late) must pass `secondP`. |
| `hits.lampShare` | 0.1 | When the whole light steps on the hits and the form changes by less than this share of it, the answer is called the light's: a lamp or a flash. |
| `hits.formFloor`, `hits.lightFloor` | 0.025, 0.01 | Added to both sides of the lift for each hit (% of the picture's light), so a picture dead still before a hit reads many times and not a division by nothing. |
| `hits.words.lift` | 1.25, 2 | faintly, clearly, strongly: the steps after the hits over the steps before them. |
| `hits.maxSec` | 60 | Only this many seconds of the span are read (every frame is decoded once more). |

### `bubbles`: bubbles and drops, one by one (`watchbubbles.mjs`)

| Key | Default | What it does |
|---|---|---|
| `bubbles.moments` | 8 | Stills measured, spread over the clip (three a second at most). |
| `bubbles.levels`, `bubbles.levelMost` | 14, 0.05 | How many cuts are made through the picture's range of lightness and of each colour axis, and the furthest apart they may be (Oklab). |
| `bubbles.minPx`, `bubbles.minShare`, `bubbles.maxShare` | 5, 0.006, 0.45 | The smallest body, in pixels and as a share of the width (the larger holds), and the largest. |
| `bubbles.round`, `bubbles.long` | 0.9, 2.2 | How near an ellipse a body's outline must be (1 is one), and how many times as long as wide it may be. |
| `bubbles.edge` | 0.05 | How far the colour outside an outline must stand off the colour inside for three quarters of the way round (Oklab). |
| `bubbles.same` | 0.55 | Two outlines sharing more than this of both their areas are one body. |
| `bubbles.centred`, `bubbles.echo` | 0.25, 0.7 | A smaller outline within this share of the bigger one's radius of its centre is part of it when the bigger has a rim or the smaller is over `echo` of its size. |
| `bubbles.rimPx` | 8 | Rims and middles are read on bodies of at least this radius in pixels. |
| `bubbles.rimDeep` | 0.8 | A dark rim is at most this share of the light on both sides of it (a bright one the other way up). |
| `bubbles.disc` | 0.05 | A body holds a flat white disc when blown white covers this share of it, near its centre. |
| `bubbles.windows`, `bubbles.windowSec`, `bubbles.followShare` | 2, 5, 0.012 | How many stretches are followed, how long, and the smallest body followed as a share of the width. |
| `bubbles.minSec`, `bubbles.clear` | 0.4, 0.06 | A body counts as followed when it was seen this long, with an outline this strong. |
| `bubbles.eventLong` | 1.5 | Pops, arrivals and joins are counted only for bodies under this many times as long as wide (a bit of a streak is longer). |
| `bubbles.hold`, `bubbles.gone` | 0.45, 0.3 | A body not found is held while its outline keeps this share of its strength; its place is empty when less than `gone` of it is left. |
| `bubbles.reach` | 0.02 | How far off a body is looked for from one frame to the next, as a share of the width (further for big ones and for what is left over). |
| `bubbles.joinSec`, `bubbles.grew` | 1, 0.4 | How long a lost body waits to be found in another, and how much of its area that one must have grown by. |
| `bubbles.cut` | 0.12 | A change of the whole picture over this (Oklab) is a cut: everything is let go and nothing counted. |
| `bubbles.kick` | 0.006 | While the middle body goes further than this share of the width in a thirtieth of a second, nothing is counted as coming, going or joining. |
| `bubbles.kickTimes`, `bubbles.kickLeast` | 3, 0.2 | The bodies are kicked when the middle one goes this many times its calm speed, and over this many widths a second. |
| `bubbles.step` | 1.5 | Beside shows, a measure is called when it is this many times theirs or more, and outside all of theirs. |

### `taste`: the model of one person's picks (`watchtaste.mjs`)

| Key | Default | What it does |
|---|---|---|
| `taste.spread` | 1.5 | How far likings spread before any pick is seen; higher lets few picks say more. |
| `taste.slight` | 0.75 | What "a little" on the five-point scale counts as, between 0.5 (no preference) and 1 (by a lot). |
| `taste.own` | 0.2 | The share of a liking that is the clip's own and no evidence explains. |

### `slow`: slow drifts, repeating cycles and chapters of the look (`watchslow.mjs`)

Every bar is in steps, a step being a change of that measure a viewer would notice; see [slow.md](slow.md).

| Key | Default | What it does |
|---|---|---|
| `slow.steps.light`, `slow.steps.colour`, `slow.steps.hue`, `slow.steps.motion`, `slow.steps.sound`, `slow.steps.form`, `slow.steps.lit` | 0.08, 0.15, 0.25, 1, 6, 1, 0.15 | One step: mean brightness (0 to 1), coloured share of the frame, share of the hue histogram, doublings of motion, dB, doublings of form width, lit share of the frame (`Y >= 0.1`). Raise one to make that measure count for less. |
| `slow.form.minContrast` | 0.02 | Least denoised RMS contrast (0 to 1) a frame needs for a form size to be read; under it, form is missing rather than guessed from noise. |
| `slow.scales.fastSec`, `slow.scales.slowSec` | 2, 10 | Change gone when smoothed over the first is fast; what is left after the second is slow. |
| `slow.scales.minSec` | 20 | Under this many seconds watched, no speeds or drifts. |
| `slow.drift.fit` | 0.8 | How much of the variance a straight line must explain (one jump half-way fits at 0.75). |
| `slow.drift.minSteps`, `slow.drift.hueDeg` | 1, 45 | The least a drift must cover, in steps, and in degrees of hue. |
| `slow.cycle.minSec`, `slow.cycle.minCycles` | 2, 3 | The shortest period looked for (s), and how many times it must come round. |
| `slow.cycle.barBase`, `slow.cycle.barPerCycle` | 0.3, 1.2 | The regularity a cycle needs: the first plus the second over the number of cycles. |
| `slow.cycle.minSteps` | 0.5 | The least depth, trough to peak, in steps. |
| `slow.cycle.windowSec` | 60 | The shortest passage a long clip is searched in; then twice that, and so on. |
| `slow.cycle.together` | 0.08 | Periods this close (as a ratio less one) are one cycle of several measures. |
| `slow.replay.minSec`, `slow.replay.windowSec`, `slow.replay.lengthSec` | 30, 20, 40 | How far on a replay must be, the window compared, and how long a match must last (all s). |
| `slow.replay.match`, `slow.replay.minSteps` | 0.85, 0.15 | The mean correlation of light and motion a replayed window needs, and the least either must move in it, in steps. |
| `slow.chapter.minSpanSec`, `slow.chapter.minSec`, `slow.chapter.minShare` | 30, 8, 0.05 | The shortest watch with chapters, and the shortest chapter (s, and share of the watch; the longer holds). |
| `slow.chapter.penalty` | 0.1 | What one more chapter costs: lower gives more. |
| `slow.chapter.gap`, `slow.chapter.spread` | 1, 1.4 | How far apart neighbours must be, in steps, and against their own spread. |
| `slow.chapter.back` | 0.75 | A chapter is an earlier look come back when it is this much nearer to it (as a share) than to the chapter before. |
| `slow.chapter.home` | 0.85 | And within this many steps of it. |
| `slow.chapter.soundWeight`, `slow.chapter.motionWeight`, `slow.chapter.formWeight`, `slow.chapter.litWeight` | 0.5, 0.5, 1, 1 | What sound, motion, form and lit area count for beside light, colour and hue. |
| `slow.chapter.said` | 0.75 | A measure is named in a change from this many steps. |

### `story`: the brief and the critique check (`watchstory.mjs`)

| Key | Default | What it does |
|---|---|---|
| `story.citeSlack` | 0.25 | A cited time may sit this many seconds past either end of the clip. |
| `story.reach` | 0.2 | A one-shot clip's Synopsis must reach this share of the span from each end. |
| `story.inset` | 0.1 | A story sheet's first and last frame of a shot are taken this many seconds inside it (less in a very short shot). |
| `story.closer.longShots`, `story.closer.minShot`, `story.closer.apart` | 3, 2, 1 | Look-closer stills: the middles of the `longShots` longest shots of at least `minShot` seconds, kept `apart` seconds apart. |

### `structure`: edge profiles, the illustrated index, the cells' words (`watchstructure.mjs`)

| Key | Default | What it does |
|---|---|---|
| `structure.profile.minRange` | 0.03 | An edge profile with less range than this is not read. |
| `structure.profile.prom`, `structure.profile.stepShare`, `structure.profile.haloShare` | 0.25, 0.5, 0.15 | A peak counts from `prom` of the range; with none, a step needs `stepShare` of it; a line is a halo when both flanks dip past `haloShare`. |
| `structure.illustrated.flatFrom`, `structure.illustrated.flatSpan` | 0.05, 0.5 | Flat fills score 0 at `flatFrom` and 1 at `flatFrom + flatSpan`. |
| `structure.illustrated.lineCvFull`, `structure.illustrated.diamCvFull`, `structure.illustrated.hueTvFull` | 0.5, 0.5, 0.4 | Line width spread, form size spread and the colour split at which those parts score 0. |
| `structure.illustrated.octaves`, `structure.illustrated.specksFull` | 4, 200 | Octaves of specks past one, and specks a frame, at which those parts score 0. |
| `structure.illustrated.minParts` | 3 | Parts needed for an index. |
| `structure.fringe.dark`, `structure.fringe.neutral`, `structure.fringe.hueDeg` | 0.12, 0.15, 30 | An edge is read for colour fringe when its two sides share a hue within `hueDeg` degrees or are both near neutral (chroma under `neutral` of the brightness); a side darker than `dark` goes with any. |
| `structure.fringe.shape`, `structure.fringe.maxShift` | 0.95, 1.25 | How alike (a correlation) red and blue must run across it, and the farthest shift looked for, % of the width. |
| `structure.fringe.minEdges` | 10 | Edges a still needs for a fringe. |
| `structure.fringe.lensPx`, `structure.fringe.lensAgree` | 0.3, 0.8 | A lens's: over this many pixels outward at the median, with this share of the edges moving that way. |
| `structure.words.honeycombMu2`, `structure.words.frothMu2` | 0.3, 1.8 | Cells ordered like a honeycomb under the first, a froth under the second, else disordered. |
| `structure.words.plateauDeg`, `structure.words.plateauFrom` | 12, 8 | Plateau's 120° holds within `plateauDeg`, said from `plateauFrom` junctions. |
| `structure.words.tilingShare`, `structure.words.minWholeCells` | 0.5, 3 | Cells are read when this share of the stills is a tiling with this many whole cells. |
| `structure.words.sidesFrom`, `structure.words.junctionsFrom` | 8, 4 | Sides are said from this many whole cells, junctions from this many junctions. |
| `structure.words.roundCv` | 0.032 | Regions whose outlines spread less than this about their middles are separate round forms, not cells (a hexagon spreads 0.045). |
| `structure.words.darkField` | 0.25 | Dark field past this index, bright field under its negative. |
| `structure.words.clumped`, `structure.words.even` | 0.8, 1.25 | Specks clumped under this Clark–Evans ratio, even over the second. |

### `text`: on-screen text (`watchtext.mjs`)

The decode heights and the cell size are how the read is computed and stay
in the code. Each key here is also a key of `TEXT` and of `textOptions()`.

| Key | Default | What it does |
|---|---|---|
| `text.edge`, `text.across`, `text.down`, `text.contrast` | 56, 4, 2, 100 | A cell is texty with `across` vertical and `down` horizontal edges (a step of `edge` over two pixels) and `contrast` from darkest to lightest. |
| `text.chroma` | true | Also measure edge steps and contrast in the largest RGB channel difference alongside luminance (catches low-luma-contrast coloured text, R-173). |
| `text.gap`, `text.run` | 2, 4 | Gaps up to `gap` cells are closed along a row; a run needs `run` cells. |
| `text.maxH`, `text.minH`, `text.minW`, `text.aspect`, `text.fill` | 0.2, 2, 8, 1.6, 0.4 | A line's box: under `maxH` of the frame, at least `minH` by `minW` cells, `aspect` times as wide as tall, and `fill` of its cells texty. |
| `text.busy`, `text.hardEdge`, `text.hardContrast` | 0.25, 150, 180 | A frame with more than `busy` of its cells texty is read again with these harder bars. |
| `text.coarse` | true | Look for lines again at half the size, for big letters: a line found there is kept where none was found, or where it holds the full-size lines it touches and is wider. |
| `text.calm`, `text.calmEdge`, `text.calmContrast`, `text.calmRatio`, `text.calmRingBusy`, `text.outlineMaxH` | true, 30, 55, 3, 0.08, 0.26 | On non-busy frames, look again at the lower calm bars (and reach 2 for doubled 180-line sources) and for tall outlined/3D lines up to `outlineMaxH` tall; keep a box only when its median contrast is `calmRatio` times its calm surrounding ring's (`calmRingBusy` or fewer active ring cells). |
| `text.minRowPairs`, `text.shortRowPairs`, `text.shortMaxW`, `text.shortPairBal`, `text.minStrokeInlier` | 8, 4, 24, 0.5, 0.65 | Opposite-edge pairs along a row (75th percentile) and share of the stronger polarity's stroke widths near the median width (drops bubble rings and fractal wisps); a crisp short word at most `shortMaxW` cells wide and 4 cells tall between `shortRowPairs` and `minRowPairs` passes when its weaker-to-stronger polarity pair count ratio reaches `shortPairBal`. |
| `text.uprunRows`, `text.minUprun`, `text.minGround` | 3, 0.52, 0.4 | A line's upright edges run on down: at least `minUprun` of its box's upright edge pixels are in runs of `uprunRows` rows or more, or at least `minGround` of the box is one even ground (small print, too short to have stems). Drops strips of pixel noise, such as a zooming fractal's edge (R-418). |
| `text.same` | 0.9 | Signatures this alike (Pearson's r) are the same words. |
| `text.sameCell`, `text.sameInk`, `text.sameOverlap`, `text.sameCellW` | 0.7, 0.7, 0.5, 20 | Or, where two boxes overlap by `sameOverlap` and both are `sameCellW` cells wide, signatures counted per cell column (`sameCell`) or trimmed to the ink's extent and resampled (`sameInk`, R-194) this alike: the same words grown or faded a little (R-173). |
| `text.minSeen`, `text.miss` | 2, 1 | A piece needs `minSeen` samples (or the run of pieces in its place, each following the last, does), and may be missed for `miss` and go on. |
| `text.backdateSec`, `text.backdateCorr`, `text.backdateMin` | 4, 0.5, 0.06 | Search up to `backdateSec` earlier in a streaming ring buffer when a piece is confirmed; backdate each sample whose signed gradient correlates at `backdateCorr` with at least `backdateMin` relative edge energy (R-173). |
| `text.minConf`, `text.minLine` | 20, 60 | A reader's word counts from `minConf`; a reading is words from a mean of `minLine`. |
| `text.maxRead` | 40 | Pieces read at most (the longest first). |

### `transnet`: TransNet V2's cuts on torn tape (`watchtransnet.mjs`)

The network's own threshold (0.5) and its hard-cut length (3 frames) are the
published model's and stay in the code.

| Key | Default | What it does |
|---|---|---|
| `transnet.dropout.maxSec` | 1 | A stretch between two cuts shorter than this may be torn picture. |
| `transnet.dropout.ratio`, `transnet.dropout.minStep`, `transnet.dropout.sideFrames` | 5, 6, 15 | It is torn when its median frame-to-frame step (mean absolute RGB, 0..255) is over `ratio` times the steadier neighbouring shot's (over `sideFrames` frames) and over `minStep`; its two cuts become one, at the first. |
| `transnet.dropout.sameOver`, `transnet.dropout.sameStep` | 1.5, 8 | A merged run whose two ends differ by under `sameOver` times what the steadier side changes over as many frames (never under `sameStep`) was a dropout inside one shot: no cut. |

### `words`: each word's edges, and the steps of the compare between two reads (`watchwords.mjs`)

The defaults are the edges `skills/reelreader/watch-words.md` states, so a run
without a config says the guide's words. `words.bands.<key>` (the word's area
and term in camelCase) holds the bars the word's own measure is held to:
`below` (under), `atMost`, `atLeast`, `above` (over); `notAtLeast` is the bar
above which a word gives way to a stronger one (symmetric to kaleidoscopic).
The gates a word borrows from another measure (a hue word is said only of a
coloured picture) say when the word means anything and stay in the code. A
changed edge is the run's own vocabulary, no longer the guide's: the run says
so in design.json `weights`.

| Key | Default | What it does |
|---|---|---|
| `words.steps.*` | loudMed 2, loudSpread 3, onBeatShare 0.25, sync1 0.3, curl 0.05, driftSpeed 2.0, carried 0.15, swellsPerMin 1.0, calm 0.15, colourfulness 15, coloured 0.15, hueSpread 0.2, warm 0.2, hueGap 45, huesCount 1.0, lumSpread 0.15, domHue 0.15, lumMean 0.08, rms 0.05, blackMean 0.15, p95 0.1, coherence 0.12, elongation 0.15, spectrum 0.4, mirror 0.2, spread 0.06, centroidOffset 0.12, wholeShare 0.2, div 0.1 | Each measure's just-noticeable step: a change under one step "held". |
| `words.ratioStep` | 1.5 | The step of measures compared as ratios (motion timing and weight, half-life, edge width, form scale and count, flow speed, turnover, lifetime). |
| `words.tempoStep` | 1.08 | The tempo's step (8%). |
| `words.bands.timeSustained.*` | below 2.2 | **sustained**, on motion p90/p50. |
| `words.bands.timeSudden.*` | atLeast 5 | **sudden**, on motion p90/p50. |
| `words.bands.weightLight.*` | below 1.5 | **light**, on motion p90. |
| `words.bands.weightStrong.*` | atLeast 8 | **strong**, on motion p90. |
| `words.bands.spaceIndirect.*` | atLeast 0.05 | **indirect**, on curl. |
| `words.bands.spaceDirect.*` | atLeast 2 | **direct**, on drift speed. |
| `words.bands.flowFree.*` | atLeast 0.6 | **free**, on carried share. |
| `words.bands.flowBound.*` | below 0.25 | **bound**, on carried share. |
| `words.bands.buildRhythm.*` | atLeast 1 | **rhythm**, on swells a minute. |
| `words.bands.buildRepetition.*` | atLeast 1 | **repetition**, on swells a minute. |
| `words.bands.colourGreyed.*` | below 15 | **greyed**, on colourfulness. |
| `words.bands.colourMuted.*` | atLeast 15, below 28 | **muted**, on colourfulness. |
| `words.bands.colourOfHue.*` | atLeast 2.5 | **of hue**, on hues a frame. |
| `words.bands.colourComplementary.*` | atLeast 150 | **complementary**, on hue gap. |
| `words.bands.colourAnalogous.*` | below 45 | **analogous**, on hue gap. |
| `words.bands.colourColdWarm.*` | atLeast 0.3 | **cold-warm**, on warm share. |
| `words.bands.colourLightDark.*` | atLeast 0.55 | **light-dark**, on luminance spread. |
| `words.bands.colourOfSaturation.*` | atLeast 0.05, below 0.45 | **of saturation**, on coloured share. |
| `words.bands.colourOfExtension.*` | atLeast 0.5 | **of extension**, on dominant hue share. |
| `words.bands.lightDarkGround.*` | atLeast 0.45 | **dark-ground** (general footage: low-key), on near-black share. |
| `words.bands.lightLuminous.*` | atLeast 0.45 | **luminous**, on 95th luminance. |
| `words.bands.lightWashed.*` | atLeast 0.55 | **washed** (general footage: high-key), on mean luminance. |
| `words.bands.lightChiaroscuro.*` | atLeast 0.18 | **chiaroscuro**, on RMS contrast. |
| `words.bands.edgesHardEdged.*` | below 1 | **hard-edged**, on edge width (% of width). |
| `words.bands.edgesSoft.*` | atLeast 2, below 4 | **soft**, on edge width (% of width). |
| `words.bands.edgesPainterly.*` | atLeast 4 | **painterly**, on edge width (% of width). |
| `words.bands.formMarbling.*` | below 0.35 | **marbling** (general footage: linear), on elongation. |
| `words.bands.formThreads.*` | below 0.35 | **threads** (general footage: linear), on elongation. |
| `words.bands.formLobes.*` | atLeast 0.35, below 0.65 | **lobes**, on elongation. |
| `words.bands.formBeads.*` | atLeast 0.75 | **beads** (general footage: clustered), on elongation. |
| `words.bands.formCells.*` | atLeast 0.75 | **cells**, on elongation. |
| `words.bands.formWash.*` | atMost 2 | **wash** (general footage: colour field), on forms a frame. |
| `words.bands.formFine.*` | below 4.5 | **fine**, on form scale across (% of width). |
| `words.bands.formBroad.*` | atLeast 10 | **broad**, on form scale across (% of width). |
| `words.bands.compositionAllOver.*` | atLeast 0.22 | **all-over**, on spread of the light. |
| `words.bands.compositionCentred.*` | atMost 0.16 | **centred**, on spread of the light. |
| `words.bands.compositionOffCentre.*` | above 0.15 | **off-centre**, on centroid offset. |
| `words.bands.compositionKaleidoscopic.*` | atLeast 0.85 | **kaleidoscopic**, on mirror symmetry. |
| `words.bands.compositionSymmetric.*` | atLeast 0.65, notAtLeast 0.85 | **symmetric**, on mirror symmetry. |
| `words.bands.compositionAxis.*` | atLeast 0.85 | **axis**, on flow-line coherence. |
| `words.bands.showBloom.*` | atLeast 0.03 | **bloom**, on divergence. |
| `words.bands.showTurnedDish.*` | above 0.1396 | **turned dish**, on curl. |
| `words.bands.showPour.*` | atLeast 0.03 | **pour**, on divergence. |
| `words.bands.showMarbling.*` | atLeast 1.5 | **marbling**, on own flow speed (% width/s). |
| `words.bands.showCells.*` | atLeast 1 | **cells**, on own flow speed (% width/s). |
