# Varied footage: 0.3.5 against what is on screen (2026-12-06)

The NASA countdown sample showed three misses the made clips had never shown (a burnt-in clock
not read, tape dropouts counted as cuts, a table too wide for its card). This round ran reelreader
on twenty-three clips chosen to be unlike each other and unlike the made clips, with every read on,
and checked each claim against frames pulled at the times it names. The gaps it found are PLAN.md
R-170 to R-184, ranked there by how far each would mislead someone acting on the report.

## The clips

All licence-clean; none is kept in this repository.

| Clip | What it is | Source |
|---|---|---|
| LyricVideo_720P-1c89, LyricVideo_720P-068d | lyric cards fading in and out; a full lyric sheet | YouTube-UGC (CC-BY), `original_videos_h264/` |
| VerticalVideo_720P-0f61, VerticalVideo_720P-456c | a phone screen recording; a phone selfie | YouTube-UGC |
| HowTo_720P-06eb, Lecture_720P-07e0 | a terminal screen recording; a lecturer at a board | YouTube-UGC |
| NewsClip_720P-4e87, TelevisionClip_720P-3f4c, TelevisionClip_720P-1b61 | news intro and anchor; a dark stage with burnt-in captions; a studio interview | YouTube-UGC |
| Sports_720P-2191, Sports_720P-00a1 | wide ice hockey; a POV bike ride | YouTube-UGC |
| MusicVideo_720P-44c1, Animation_720P-2abf, Animation_720P-13b7, Gaming_720P-2dbe | a cut music video; a sketch cartoon; a flat infographic cartoon; Minecraft with its HUD | YouTube-UGC |
| sintel-trailer, spring-90s (60–150 s), bbb-60s (60–120 s) | Blender open movies, with sound | Blender Foundation (CC-BY) |
| chromaglass-standby | the ChromaGlass stand-by card (a drawn card, glitch bars, a ticker) | ChromaGlass |

The YouTube-UGC clips have no sound track, so every sound read on them is "no sound" by design.

## Edits made with known answers

Made with ffmpeg from the clips above, so the answer is exact:

- **tos-captions**: Tears of Steel 0:30–1:20 at 1280 wide, with six captions burnt in by the
  `subtitles` filter: 2.0–6.0 "WE NEVER FINISHED WHAT WE STARTED", 8.0–12.5 "You left before the
  end of the story", 15.0–19.0 "Meet me on the bridge at noon", 22.0–27.0 "Some things cannot be
  undone", 31.0–36.0 "I came back to say I am sorry", 40.0–46.0 "THE END OF THE ROBOT AGE"
  (up 57% of the 50 s).
- **tos-vertical**: the same, centre-cropped to 9:16 (720x1280), the same captions and times.
- **dissolves**: six 5 s Spring shots joined by five 1 s `xfade` dissolves centred at 4.5, 8.5,
  12.5, 16.5 and 20.5 s (each shot rendered to exactly 120 frames first, so the key does not drift).
- **beatcuts**: twenty 24-frame Big Buck Bunny shots, hard cuts at 1, 2, ... 19 s, over a
  synthetic kick at 120 bpm (`aevalsrc`, a kick every 0.5 s from 0). Every made cut is on a kick.
  The source shots carry six cuts of their own (1.54, 2.88, 3.83, 5.75, 9.42, 11.17 s,
  confirmed by ffmpeg's scene score), which reelreader also found.

Command: `reelreader CLIP --out DIR --cuts transnet --expressions`, on 4 cloud cores with
Tesseract 5.3.4 as the word reader.

## What it got right

Hard cuts on real footage: Big Buck Bunny 13 of 13 within 0.1 s of ffmpeg's scene times, Spring
15 of 15 (ffmpeg found 1 at 0.3 on the dark film), the sketch cartoon 3 of 3, the studio interview,
the music video's cuts. Beat sync on the made reel: 120 bpm, all 19 made cuts on a kick, "not
luck (p < 0.001)". Platform fit on vertical (720x1280: only resolution to fix) and letterboxed
(2.35:1 fills 76% of a 16:9 screen) frames; side bars cropped at 13% each side. Lyric-sheet words
mostly exact (48% of the frame, up 100%). Caption times on the vertical clip (22–26.75, 31–36,
40–46 s). Black and white, still cameras, one-take clips.

## What it got wrong

See PLAN.md R-170 to R-184. In short: a still, dark shot with a small moving figure called a
frozen picture; a phone selfie and a drawn stand-by card read as liquid; faces looked for in three
frames a shot; moving, fading, large and non-Latin text missed (and the hook scoring text 0 over
it); camera moves read from game mouse-look, screen scrolling, motion graphics and text growth;
deliberate stills called a freeze while Footage says clean; a fade to black read as a freeze and an
end card; game menus counted as cuts and tooltips as captions; speech under a score missed; tape
lines and strobe flicker left out of Footage; a best moment chosen from dark fog; dissolves on dark
animation 2 of 5; Tesseract 60 times slow on a busy machine.

## Running it again

The UGC clips: `gsutil cp gs://ugc-dataset/original_videos_h264/<NAME>_crf_10_ss_00_t_20.0.mp4 .`
(reachable from a cloud session). The Blender films come from the Blender Foundation (CC-BY); the
copies used here were archive.org mirrors, fetched on the owner's Mac, since cloud sessions cannot
reach either host.
