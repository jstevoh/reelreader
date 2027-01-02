# HDR video: converted to standard colour before it is read

What the HDR line in `summary.md` means (`design.json` `hdr`, `scripts/watchhdr.mjs`, PLAN
R-431), what the conversion was checked on, and what it cannot do. Written 2027-01-01.

## Why

Phones film in HDR by default. An HDR file keeps brightness on another curve (HLG on phones, PQ
on most masters) and colour on wider primaries (BT.2020). ffmpeg hands both over unconverted, so
the picture comes out pale, and every colour, light and contrast figure was taken from a picture
no screen shows.

When the file's label says HLG or PQ, every decode now goes through one table that makes it
BT.709: the reads, the sheets, the stills, the best moment, `beside`, `bubbles`, `duel` and the
rating clips. A file with no such label is not touched. `--no-tone-map` turns it off.

## What the conversion is

| | HLG | PQ |
|---|---|---|
| signal to light | BT.2100, for a screen whose peak is standard white (system gamma 0.91) | SMPTE ST 2084 |
| standard white | the top of the signal | 203 nits (BT.2408) |
| highlights | none over white to fold | 1000 nits and down folded under white (BT.2390) |
| colours outside BT.709 | cut at its edge | the same |
| light to signal | gamma 2.3 | the same |

## How it was chosen

The first version took HLG as broadcasters set it up: a 1000 nit screen, standard white at 75%
signal. Made clips came back right, and a phone's 4K film did not. Against the standard copy
macOS makes of the same film (its first 6 s, eleven moments, 180 by 320):

| | No conversion | Broadcast levels | As shipped | macOS's copy |
|---|---|---|---|---|
| mean difference from macOS's, of 255 | 25.4 | 43.7 | 2.7 | 0 |
| mean light, of 255 | 136.5 | 154.8 | 111.5 | 110.6 |
| saturation | 0.173 | 0.222 | 0.230 | 0.276 |

The median levels agree within 1 from signal 95 of 255 up. Under that the film comes out lighter than
macOS's (11 against 2 at the darkest), and that is where the missing saturation is. In a whole run
over those seconds the median light was 0.461 against 0.459, colourfulness 28.6 against 30.7 (19.7
unconverted), and a face was found in the frame where macOS's copy has one, which the unconverted
film missed.

A phone puts far more of its picture above 75% than a broadcaster does. So a made chart of 32 greys
and 64 colours was put through the same converter. The published steps above come within 2.4 levels
of it on the HLG greys (9 at most, in the darkest), 2.1 on the PQ greys (3 at most) and 3.3 on the HLG
colours (17 at most). Paling a colour to fit BT.709 rather than cutting it was 7.1.

## What it costs

On 2 s of made 4K HEVC, four cores: 33.3 s with and 33.2 s without, 88 against 83 s of processor
time. On a busy 10-core Mac the first 6 s of the 4K60 film took about 325 s of processor time
against 235; other work on it made the wall times useless.

## What it does not do

- The darkest parts come out a few levels lighter than macOS makes them (PLAN R-434).
- It is not the film maker's own grade. A phone's or a site's standard copy can differ a little.
- HLG made to broadcast levels comes out darker than the broadcaster's own standard version.
- Dolby Vision's per-shot instructions are not read. A phone's (profile 8.4) has plain HLG under
  them, which is what is converted; profile 5 has no such picture.
- A missing or wrong label is taken at its word.
- The table has 65 points a side, and between them a strong colour can be a few levels off: made
  clips come back within 0.4 levels on average and 7 at most.

Checked by `scripts/watchhdrtest.mjs`.
