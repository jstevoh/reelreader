# Where each claim comes from

Decided 2026-11-29 (the owner's pick, PLAN R-79). Shipped in `scripts/watchsource.mjs`.

## The problem

A reelreader report speaks in one voice about things of very different weight. "Motion median
2.06" is a count anyone can repeat on the same file. "Averagely colourful" is that count placed
in Hasler and Süsstrunk's published bands. "Best moment 0:08 to 0:20" is our own weighting of
four counts, chosen by hand. "Medium close-up" is what a face detector trained on other people's
photographs found. The critique is an AI agent's prose, checked against the clip's times but not
against the frames. Read in one voice, the guesses borrow the counts' authority.

The idea came from ChromaGlass's research page, which tags every figure it quotes as measured,
the paper's figure, the vendor's claim or our guess.

## The kinds

Firmest first. Each report section opens with the kinds in it and, for each, what it rests on.

| kind | what it means | in the report today |
|---|---|---|
| measured | counted or computed from the pixels or sound; the same file gives the same number | timeline, numbers, sheets, shot cuts and lengths, camera flow fit, pace statistics |
| published | a band, scale or term from a paper or book, applied to our measure | colourfulness bands (Hasler and Süsstrunk), the words' terms (Itten, Ching, Greenberg), feature-film shot figures (Cutting) |
| fitted | bands or weights fitted to clips people rated, with the leave-one-out agreement | the report card, after `--refit` and only when the fit is used |
| model | a trained model's output | shot scale (YuNet; a find counts at score 0.75, a shot needs faces in half its frames, and one without is no size; where it finds none, the Ultra-Light profile model at 0.7, kept only beside another face in a shot with a person); people with no face showing (NanoDet at 0.55, in half a shot's frames and at least two) |
| rule of thumb | a threshold, weight or name we chose, checked on made clips and a small test set | best-moment weights, "read as", the overall read, camera move names, pace sections, the card against real shows |
| agent | written by the agent running the skill | the critique, with the check's result |

## Why per section, not per line

A section is one read made one way, while its lines are built by many functions. A label per line
would have to be threaded through all of them and would drift; a table keyed by section id is one
place to keep true, and `scripts/watchreporttest.mjs` (i) fails when a run's report has a section
the table does not label, so a new read cannot ship unlabelled. The cost: a section that mixes
counts with our names for them (the overall read) carries one coarse label. PLAN R-80 takes labels
down to the line, starting with `story.md`, which is what the critique's agent reads; R-81 carries
the confidences the reads already compute (face scores, the cut detector's margin) into the labels.

## For other projects

Any tool that reports numbers to a person can use the same six kinds. ChromaGlass's research
page uses four (measured, paper, vendor, guess); "fitted", "model" and "agent" are the kinds a
reader of footage adds.
