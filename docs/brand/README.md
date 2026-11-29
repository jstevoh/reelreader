# reelreader's icon

The icon is a film reel made the way the OmniBrains logo is made: the reel's disc is split down
a wavy midline into two liquid halves, rose-pink on the left and violet to cyan on the right,
and its holes are drawn as the outlined bubbles the logo carries (ChromaGlass's bubbles). Same
gradients (#fb7185 to #f472b6, #a78bfa to #22d3ee), same 32-unit grid and the same 1-unit
dark (#0a0a0f) bubble strokes, so it sits beside the site's logo as one family. It replaced
the film strip with a slit-scan (R-5) on 2026-11-29, at the owner's ask.

- `favicon.svg` is the mark on its own, transparent, for browser tabs and anywhere the ground
  is already dark. `favicon-16.png`, `favicon-32.png` and `favicon.ico` (16, 32, 48) are
  rendered from it.
- `icon.svg` is the mark at 70 % on the site's near-black ground (#121214), square, for app
  and listing tiles. `../../.claude-plugin/icon.png` (1024 px: the Claude plugin, and the Codex
  and Antigravity plugin files, R-30), `icon-512.png`, `icon-192.png` (web app manifests) and
  `icon-180.png` (Apple touch icon) are rendered from it.
- `social-preview.png` (1280 x 640) is the GitHub social preview (Settings, General, Social
  preview; GitHub has no API for it) and omnibrains.org's share image for the reelreader page.

The Anthropic directory listing took its icon at first save and keeps it: it still shows the
film strip until it is changed in the directory's portal.

Rendered with cairosvg; `favicon.ico` packed with ImageMagick. None of this is packed into the
npm package.
