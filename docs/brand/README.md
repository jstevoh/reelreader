# reelreader's icon

The icon is a film reel drawn in the OmniBrains icon style, the same family as the OmniBrains
logo (two liquid brain halves with bubble rings): one soft liquid blob split top to bottom by a
gentle S-shaped seam, the left half rose to pink (#fb7185 to #f472b6), the right half violet to
cyan (#a78bfa to #22d3ee), with six ring windows round a centre ring on the seam as the reel's
holes. The seam and the rings are cut out with a mask, not painted, so it works on any ground,
and there is no tile behind it. It replaced the film strip with a slit-scan (R-5) on
2026-11-29, at the owner's ask.

- `icon.svg` is the source (32-unit viewBox, the artwork about 86 % of the square). It is also
  the website favicon as it stands.
- `../../.claude-plugin/icon.png` and `../../directory/.claude-plugin/icon.png` (512 px: the
  Claude plugin, the Anthropic directory listing, and the Codex and Antigravity plugin files,
  R-30), `icon-512.png`, `icon-192.png` (web app manifests), `icon-180.png` (Apple touch icon),
  `favicon-32.png`, `favicon-16.png` and `favicon.ico` (16, 32, 48) are rendered from it with
  headless Chromium (Playwright, transparent background), the larger ones shrunk with
  `convert -strip -define png:compression-level=9`.
- `social-preview.png` (1280 x 640) is the GitHub social preview (Settings, General, Social
  preview; GitHub has no API for it) and omnibrains.org's share image for the reelreader page.

Checked at 512, 32 and 16 px on #111114 and on white: at 16 px the rings blur but the split
silhouette still reads. None of this is packed into the npm package.
