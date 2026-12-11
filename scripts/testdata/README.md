# Test pictures

`portrait.jpg` is the head and shoulders of a NASA crew portrait, cropped (260 by 330 px from
the top of the 512 by 512 original) so no name badge is in it. Works of the United States
government are in the public domain; this copy comes from the test images scikit-image ships
(`skimage.data`). `scripts/watchscaletest.mjs` uses it to hold the face detector to known
places and sizes. It is not packed: nothing in `scripts/testdata/` ships.

`profile.jpg` is one frame (11.5 s) of YouTube-UGC `VerticalVideo_720P-456c`, an audio-removed
excerpt from '💖vlog part 2💖' by 'Chaz&Finn Advice4All', licensed under CC BY 4.0 (the
dataset's ATTRIBUTION file), scaled to 400 px high. A face in profile, which YuNet scores under
its bar; `scripts/watchprofiletest.mjs` holds the profile model to it.

`text/*.png` are lines of words for `scripts/watchtexttest.mjs`, each white with a black
outline on a transparent strip 640 px wide, drawn once with ffmpeg's drawtext in DejaVu Sans
Bold (the DejaVu fonts' licence lets their glyphs be rendered and shared freely). They are laid
on made grounds with overlay, because not every ffmpeg has drawtext (Homebrew's ffmpeg 8 has
no freetype).

`script/tears-of-steel.srt` and `script/tears-of-steel-loop.srt` are transcripts of the
dialogue of Blender Foundation's short film "Tears of Steel" (2012, mango.blender.org), licensed
CC-BY 3.0, from its first title to the last shot before the credits (0:00 to 9:48). Both were
made by whisper.cpp for the omnibrains.org sample (PLAN R-193): the first with its loop stopped
(`-mc 0`) and one name corrected by hand, the second its first try, which repeats "I heard you."
eleven times over a stretch with no speech (PLAN R-191). `scripts/watchscripttest.mjs` reads the
script arc from both.
