# Reading narrative video: what the research measures, and what reelreader can

The owner asked for reelreader to read narrative footage (films, episodes, short videos with a
story or a speaker) the way the people who study and make it do: cuts and transitions, shot
types and camera moves, structure and pacing, and what is said, and to ground it in what is
known about why some films, shows and viral videos hold an audience. This is that research,
how strong each part of it is, and how it becomes reads with checks (PLAN R-8 to R-15).

The rule this note keeps: reelreader measures what a video does. None of what follows predicts
views, and no measure here has yet been held against a real audience's retention (R-14 is the
set that would). Where a finding is from a practitioner's blog rather than a study, it says so.

## 1. Films and television: cinemetrics

The best-measured body of work is the cinemetrics literature, which treats a film as a sequence
of shots and measures them.

- **Shots have got shorter, steadily.** Over 160 English-language films from 1935 to 2010, the
  average shot length (ASL), on a log scale, falls linearly with release year (r = −.75): about
  10 s in the 1930s and 1940s, under 4 s after 2000; *The Seven Year Itch* 26.2 s, *Rocky IV*
  2.2 s. In the same films motion within shots rose (r = .58), shorter shots carried more motion
  (r = −.46, no relation in the studio era), the pictures got darker (median luminance r =
  −.39), moving-camera shots fell from 16% (1959) to 6% (1999), and hard cuts are almost 99% of
  all transitions in contemporary film. Cutting, Brunick, DeLong, Iricinschi and Candan 2011,
  "Quicker, faster, darker", *i-Perception*
  ([PMC3485803](https://pmc.ncbi.nlm.nih.gov/articles/PMC3485803)).
- **Shot lengths come in waves, near 1/f.** Taken as a sequence, the shot lengths of later
  Hollywood films have a power spectrum that approaches 1/f: long runs of quick and slow cutting
  over the whole runtime, the pattern of fluctuating human attention (Cutting, DeLong and
  Nothelfer 2010, *Psychological Science*; a summary with method at
  [Yale's fractals pages](https://gauss.math.yale.edu/fractals/Panorama/Literature/Film/Cutting.html)).
  The later, larger study measured 263 films: slope 0.55 on average (SD 0.25, range 0 to 1.54),
  and found it tracks the number of shots (Cutting, DeLong and Brunick 2018, "Temporal fractals
  in movies and mind", [PMC5849648](https://pmc.ncbi.nlm.nih.gov/articles/PMC5849648)).
- **Shot scale is a scale.** Film studies grade a shot by the apparent distance of the camera
  from its subject: extreme long, long, medium long, medium, medium close-up, close-up, extreme
  close-up (the 2018 study's 7 points; the CineScale set adds foreground and insert shots,
  [cinescale.github.io](https://cinescale.github.io/shotscale), 792 000 frames of 124 films,
  annotators agreeing at Fleiss' κ 0.64). Closer framings grew more common with the shorter
  shots of later decades.
- **Pace follows the story.** Cutting's later work on act structure (2016, *Psychonomic Bulletin
  & Review*, "Narrative theory and the dynamics of popular movies") reports that shots shorten
  and motion rises toward act ends and the climax. Not read in full here; R-8's intensity peak
  is the measure that would test it on a film.
- **Measure the median too.** Shot lengths are skewed (many short, a few very long), so the
  cinemetrics literature (Salt; Redfern) argues for the median shot length beside the mean.

## 2. Story structure

- **Acts and turning points.** Screenwriting manuals put a feature in three or four acts with
  turning points about a quarter, a half and three quarters through, and a climax late. This
  is craft, not measurement; what can be measured is whether the cutting, motion and sound
  change pace at those points (R-8 sections and peak) and whether what is said turns (R-12).
- **Emotional arcs.** Over 1 327 works of fiction, sentiment read in sliding windows of 10 000
  words falls into six shapes: rags to riches (rise), tragedy (fall), man in a hole (fall then
  rise), Icarus (rise then fall), Cinderella (rise, fall, rise) and Oedipus (fall, rise, fall)
  (Reagan, Mitchell, Kiley, Danforth and Dodds 2016, *EPJ Data Science*,
  [arXiv 1606.07772](https://arxiv.org/abs/1606.07772)). The same method runs on a transcript,
  and the picture has an arc of its own in brightness, colour and motion (reelreader's Overall
  read already gives that one).
- **What gets shared.** Over news articles, content that stirs high-arousal feelings (awe,
  anger, anxiety) was shared more than low-arousal content (Berger and Milkman 2012, "What makes
  online content viral?", *Journal of Marketing Research*; not read in full here). Arousal can
  be estimated from the picture and sound (pace, motion, loudness, R-8's intensity) and from
  the words (R-12); the content itself reelreader does not read.

## 3. Short-form and viral video

This is where the evidence is weakest: platforms keep their retention data, and most of what is
written is practitioners' rules of thumb from their own channels. Treat it as practice to
measure, not as findings.

- **The first seconds.** Practitioners report most drop-off in the first two or three seconds,
  and open on change: motion, a face, a cut, a question or promise in the first line, on-screen
  text ([dev.to](https://dev.to/bulkdl/hook-engineering-the-science-of-the-first-3-seconds-in-short-form-video-2026-2jp9)). Measurable: when the
  first cut comes, the opening's cuts, motion and loudness against the rest, when sound starts
  (R-8), and the first spoken line (R-12).
- **Pattern interrupts.** The same sources cut, zoom or change the picture every few seconds to
  reset attention. Measurable as the gaps between changes (cuts, punch-ins, a camera move
  starting): R-8's rhythm and R-9's moves.
- **Loops and payoff.** A short that ends where it began replays; a payoff held to the end keeps
  people watching. Measurable: how alike the last and first seconds are (R-13), and where the
  intensity peak falls (R-8).
- **Speech pace.** Conversational English runs about 150 words a minute, popular talks a little
  faster ([virtualspeech](https://virtualspeech.com/?p=644),
  a practitioner summary). Measurable from a transcript (R-12), and roughly from the sound alone
  as syllables a second.

## 4. From research to reads

| What | How it is read | Item |
|---|---|---|
| hard cuts, dissolves, fades, cuts on a beat, shot lengths | already shipped (`watch.mjs`, `watchcuts.mjs`, `watchshots.mjs`) | 47w-2, 47p-5 |
| the opening against the rest; ASL, median, spread, neighbours alike, 1/f slope; sections by pace; intensity peak | `scripts/watchpace.mjs` | R-8 (shipped) |
| camera moves per shot: static, pan, tilt, push in, pull out, roll, handheld shake, when each starts and stops | `scripts/watchcamera.mjs`: a similarity fit (slide, growth, turn) to the flow field between samples a quarter second apart, per shot | R-9 (shipped) |
| other transitions: wipes, whip pans, match cuts, jump cuts, flash frames | the 32×18 thumbnails the cut finder keeps | R-10 |
| shot scale (extreme close-up to long; close, medium, wide) | the largest face's height in each shot, by a small face detector fetched on first use (`scripts/watchscale.mjs`) | R-11 (shipped) |
| speech: where people talk, talk share, pauses, then the words: words a minute, the first line, the arc of what is said | sound alone first, then a transcript from subtitles or an optional speech-to-text tool | R-12 |
| scenes (shots grouped by place), shot/reverse-shot, loops | shot palettes and thumbnails compared across shots | R-13 |
| a known-answer set of real narrative footage | public-domain films with published shot counts | R-14 |
