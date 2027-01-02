# Colour range: when a clip's label and its picture disagree

What the line "colour range" in `summary.md` measures (`design.json` `range`,
`scripts/watchrange.mjs`, PLAN R-425), what it was checked on, and what it cannot tell you.
Written 2026-12-27.

## Why

Video keeps brightness on one of two scales: limited, black at 16 and white at 235, or full, 0
to 255. A label in the file says which, and a file with no label is played as limited. When the
label is wrong or lost, nothing fails and everything is off:

- **a full picture played as limited** loses everything under 16 and over 235. Dark parts are
  crushed, contrast and colour are too strong. Screen recorders and phones make full files, and
  a re-encode can drop the label.
- **a limited picture played as full** never reaches black or white: a grey veil.

Every other figure reelreader gives is measured after that step, as a player shows it. Three real clips,
each stored on both scales, then given the wrong label with no pixel changed:

| Clip | Read | Right label | Full, labelled limited | Limited, labelled full |
|---|---|---|---|---|
| a vlog | contrast range (levels) | 177 | 205 | 151 |
| | colourfulness | 35.8 | 40.0 | 31.3 |
| live music, dark | contrast range | 238 | 255 | 205 |
| | colourfulness | 16.0 | 17.7 | 14.2 |
| | share crushed to black | 1.2 to 1.7% | 18.9% | 0% |
| sport | contrast range | 200 to 205 | 229 | 177 |
| | colourfulness | 25.0 | 27.6 | 22.5 |

So contrast and colour move by 7 to 16%, and crushed blacks by ten times and more in a dark clip. On the
vlog a small arrival was lost and a still camera was read as moving.

## What it says

It reads up to twelve frames' brightness as stored, before any conversion, and says one of:

| `verdict` | What was found |
|---|---|
| `full` | labelled limited or not at all, but over 0.6% of the picture lies at levels 4 to 12 and nothing marks 16 as black |
| `limited` | labelled full, but the darkest and the brightest sit on 16 and 235, both |
| `shadows` | picture under 16 is cut, though most of its black is at 16: the label is probably right |
| `highlights` | over 2% of the picture is past 239 and is cut; cameras do this on purpose, so it says nothing of the label |
| `agrees` | nothing to say, and no line |

It changes no other number. A player goes by the same label, so the figures are what a viewer
gets; the line says they may not be what the maker saw.

## Correcting the label

This rewrites the label and copies the picture untouched (H.264; `1` for full, `0` for limited):

    ffmpeg -i in.mp4 -c copy -bsf:v h264_metadata=video_full_range_flag=1 out.mp4

For HEVC use `hevc_metadata` in its place. The line in `summary.md` gives the command with the
right flag. Other codecs are not covered: VP9's filter left the old label on a WebM with ffmpeg 9. Look at both files before keeping one, then run reelreader on the one that is right.

## What it was checked on

327 clips of YouTube's public UGC set (CC-BY), as H.264 copies whose label was lost in the
re-encode. The originals still say what they were: 12 full, 129 limited, 186 nothing (one of
those could not be read).

- Of the 12 whose original says full, 7 are called `full`. The other 5 have next to nothing near
  black, so there is nothing to see it by.
- Of the 129 whose original says limited, 3 are called `full`. All three run on evenly
  below 16, one with a fifth of its picture there, so the original label looks wrong; nobody
  can ask their makers.
- 19 of the 327 (6%) in all are called `full`, 4 `shadows`, 14 `highlights`.
- The other way round could only be tried on made labels, since no clip here had it: of 287
  clips with nothing outside the limited range, 86 (30%) would be caught if labelled full. The
  same pictures stretched to full range set it off twice, and the 12 originals really
  labelled full, never.

So a line is worth acting on, and no line proves nothing.

**Why not ffmpeg's own filter.** ffmpeg 8 has `colordetect`, which goes by single pixels: one
outside 16 to 235 is full range. It called the vlog above, stored and labelled limited, full. By
that rule 318 of these 327 clips are full, with 127 of the 129 limited ones, because a codec
rings a little past black and white at every hard edge. reelreader counts means of 4 by 4 pixels
instead, which works the same on ffmpeg 6 and 9.

The bars are weights: `range` in [weights.md](weights.md). Known answers:
`scripts/watchrangetest.mjs`.
