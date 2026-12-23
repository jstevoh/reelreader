# The arc probe: three windows across a long file

`scripts/watcharc.mjs`, PLAN R-198. Added for 0.4.0 from an emailed review of 0.3.9.

## Why

People watching 5 to 25 minute videos pass `--to 120` so the decode stays quick, and then
nothing after minute two reaches `design.json`: a middle that sags, a last third of dead air, a
film that goes dark, a mix that drops ten dB. Watching the whole file at the usual rate costs
what `--to` was there to save. The probe decodes about 55 seconds of the file, in three windows
run side by side, and reports how the middle and the late stretch differ from the opening.

## What it reads

| Window | Where |
|---|---|
| `open` | 0 s to min(25 s, the file) |
| `mid` | 15 s from 48% of the file (just past the middle, not on a seam between halves) |
| `late` | 15 s from 85% of the file (the body of the last stretch, not the final card) |

Each window is one ffmpeg run, seeking before `-i` so only its own seconds are decoded, pictured
at 1.5 frames a second, 320 wide:

```
-ss <from> -t <len> -i <file>
-vf fps=1.5,scale=320:-2,format=yuv420p,scdet=t=12,signalstats,metadata=mode=print:file=-
-af ebur128=peak=true,silencedetect=noise=-35dB:d=0.6
-f null -
```

Per window: `lufs`, `lraLu`, `truePeakDbfs` (ebur128's summary), `silenceShare`, `cutsPerMin`
(scdet frames over 12), `motionMean` (signalstats YDIF, % of full scale, over two thirds of a
second), `lumaMed` (median YAVG, 0-255 code values), `darkCrushShare` (frames with YAVG under
35). Then the drift from the opening: `midVsOpenLufsDb`, `lateVsOpenLufsDb` (dB),
`midVsOpenMotionRatio`, `lateVsOpenMotionRatio`, `midVsOpenCutsRatio`, `lateVsOpenCutsRatio`,
`midVsOpenLumaRatio`, `lateVsOpenLumaRatio` (ratios, null over an opening of zero),
`midVsOpenSilenceDelta`, `lateVsOpenSilenceDelta` (difference of shares). `flags` names a
window that is 6 dB quieter, has half the motion or cut rate, 30 points more silence or 60% of
the brightness; every bar is a weight (`weights.arc`, [weights.md](weights.md)).

The review suggested `astats` beside `ebur128`; it prints a line for every 1024 samples and
nothing here needs it, so it was left out.

## When it runs

By itself when the file's length is known and it is longer than 150 s (`arc.autoSec`) or the
watch stops short of the end (or starts after the start). `--probe-arc` asks for it on anything
with a known length; `--no-probe-arc` never. A file with no length in its header (a WebM from
MediaRecorder) is not probed. A short clip watched whole is not probed, so its `design.json`
keeps exactly its old keys. In a program: `watchVideo(file, { probeArc: true | false })`, or
`arcProbe({ ff, file, duration })` on its own.

## Timings and readings on real films (2026-12-06, four cloud cores, ffmpeg 6.1)

| Film | Length | Probe wall time | What it said |
|---|---|---|---|
| Tears of Steel (1080p) | 12:14 | 1.6-1.7 s | middle 11.6 dB quieter; late stretch 8 dB quieter, no cuts, 34% of the brightness |
| Big Buck Bunny | 9:56 | 0.56 s | middle 55% of the brightness; late stretch 32% of the motion, no cuts |
| Spring | 7:44 | 0.62 s | nothing named (middle and late louder, brighter and busier than its quiet opening) |
| Apollo 11 countdown (320x180) | 3:30 | 0.60 s | middle 28% of the motion, no cuts; late stretch no cuts, 32 points more silence |
| Made clip in three acts (`watcharctest`) | 3:20 | 0.28 s | every known answer, within 1 dB and the exact cut count |

A whole watch of Tears of Steel to 20 s with `--metrics-only` spent 1.7 s of its time in the probe.

## Known gaps

- End credits that roll are found and the late window is taken before them (`roll` in design.json,
  `movedFrom` on the window). Credits shown as cards, or beside a moving picture, are not, so
  "dark, no cuts" can still be true and not a sag there (PLAN R-375).
- At 1.5 frames a second two cuts under a second apart count once, and a whip pan can count as a
  cut; the same reader on all three windows keeps the drift fair.
- A window that is silent integrates to ebur128's floor (-70 LUFS), so its drift reads as a
  60 dB drop; `silenceShare` says what it is.
