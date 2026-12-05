# Test pictures

`portrait.jpg` is the head and shoulders of a NASA crew portrait, cropped (260 by 330 px from
the top of the 512 by 512 original) so no name badge is in it. Works of the United States
government are in the public domain; this copy comes from the test images scikit-image ships
(`skimage.data`). `scripts/watchscaletest.mjs` uses it to hold the face detector to known
places and sizes. It is not packed: nothing in `scripts/testdata/` ships.

`text/*.png` are lines of words for `scripts/watchtexttest.mjs`, each white with a black
outline on a transparent strip 640 px wide, drawn once with ffmpeg's drawtext in DejaVu Sans
Bold (the DejaVu fonts' licence lets their glyphs be rendered and shared freely). They are laid
on made grounds with overlay, because not every ffmpeg has drawtext (Homebrew's ffmpeg 8 has
no freetype).
