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

### `audio`: voice and music from the sound alone (`watchaudio.mjs`)

A frame of sound (32 ms) is voiced when it passes every gate below; voiced
frames are joined across short gaps, and speech starts at the first run long
enough.

| Key | Default | What it does |
|---|---|---|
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
| `audio.voiceShareMin` | 0.02 | Under this share of voiced frames the summary says "no voice heard". |
| `audio.clippedShareMin` | 0.001 | From this share of clipped samples the summary names the clipping. |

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
| `cuts.hard.sameSec` | 0.33 | A cut closer than this (s) to the last is the same cut. |
| `cuts.hard.blend` | 0.8 | A cut on the very next sample is the same cut (a two-sample blend) when the change across both is over this share of their sum. |
| `cuts.dissolve.baseSec` | 3 | The window either side (s) for the baseline change. |
| `cuts.dissolve.raisedOver`, `cuts.dissolve.raisedPlus` | 1.6, 0.3 | A sample is raised over `raisedOver ×` baseline `+ raisedPlus`. |
| `cuts.dissolve.cutGuardDiv` | 3 | A run within `rate / cutGuardDiv` samples of a hard cut is that cut's. |
| `cuts.dissolve.gapMin`, `cuts.dissolve.gapOver` | 4, 2.5 | The run's ends must differ by over `gapMin` % and over `gapOver ×` what each take changes by itself. |
| `cuts.dissolve.leftMax` | 0.1 | Most share the mix of the two ends leaves unexplained in the frames between. |
| `cuts.dissolve.revisitSec`, `cuts.dissolve.revisitShare` | 3, 0.5 | Neither end may come back within `revisitSec` s nearer than `revisitShare ×` the gap (a light that dims and returns is not a dissolve). |

### `freeze`: when the picture stands still (`watch.mjs`)

| Key | Default | What it does |
|---|---|---|
| `freeze.read.below` | 0.025 | Under this % change a sample, the picture stands still. |
| `freeze.read.minSeconds` | 2 | A stillness this long or longer is a freeze. |
| `freeze.read.blipSeconds`, `freeze.read.blipBelow`, `freeze.read.blipShare` | 0.5, 0.3, 0.25 | A change up to `blipSeconds` long, every sample under `blipBelow` %, and at most `blipShare` of the stillness so far, does not end it (an encoder re-sending a held frame). |
| `freeze.still` | 0.1 | Under this median % change a sample, the whole take is a still: no swells, calm or arc are read from it. |

### `hook`: one score for the opening (`watchhook.mjs`)

Four parts, each scored 0 to 1, weighted and summed to a score out of 100.
A part not read is left out and the others share its weight. Every number
but `hook.soundFloor` must be 0 or more, and the four weights must not all be 0. A run with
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

### `repetition`: unique frames, loops and held stills (`watchrepeat.mjs`)

| Key | Default | What it does |
|---|---|---|
| `repetition.maxFrames` | 300 | Samples compared, evenly spaced. |
| `repetition.hold` | 0.1 | Neighbouring thumbnails differing by under this % are a held still. |
| `repetition.floor` | 0.2 | A sample is new only when farther than this % from every earlier one (and than half the local step). |
| `repetition.loopGap` | 2.0 | A return must be at least this many seconds on. |
| `repetition.loopWindow` | 1.0 | The window (s) compared for a return. |
| `repetition.loopScoreMin` | 0.5 | From this loop score a loop's period and times are named. |

## Sections still to come

The reads in flight each bring their own section (dead stretches,
benchmarks, platform fit, endings, on-screen text, faces, beat sync), and the
remaining modules (physics, design, structure, footage, camera, shot scale,
overall, story) follow in a second change. PLAN R-150 tracks them.
