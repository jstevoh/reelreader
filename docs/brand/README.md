# reelreader's icon

The icon is a film strip whose picture is a slit-scan, cut twice: the three things reelreader
draws for every clip (contact sheets, the slit-scan timeline, the cuts). It sits on the same
near-black ground (#121214) as omnibrains.org, and the colours run blue to red to amber, the
way a slit-scan of a sunset or a light show does.

- `../../.claude-plugin/icon.png` (1024 px) is the shipped icon: the Claude plugin, the Codex and
  Antigravity plugin files (R-30) and the Anthropic directory listing (which took it at first
  save and keeps it). It is left as it was, so the listings and this folder never disagree.
- `icon.svg` is the same picture drawn as vectors, geometry measured off `icon.png` (strip,
  sixteen sprocket holes, the picture and the two cuts at the same pixels); the pixel-block
  gradient is smoothed. `icon-512.png`, `icon-192.png` (web app manifests) and `icon-180.png`
  (Apple touch icon) are rendered from it.
- `icon-small.svg` is a separate drawing for 16 to 48 px: at those sizes eight holes a row and
  1 px cuts turn to mush, so it has four holes a row, wider cuts and a rounded dark tile so it
  reads on light and dark tab bars. `favicon-16.png`, `favicon-32.png` and `favicon.ico`
  (16, 32 and 48) are rendered from it.
- `social-preview.png` (1280 x 640) is the GitHub social preview: Settings, General, Social
  preview (GitHub has no API for it).

Rendered with cairosvg; `favicon.ico` packed with ImageMagick. None of this is packed into the
npm package.
