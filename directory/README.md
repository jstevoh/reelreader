# reelreader for the Claude directory

**Analyse any video link or file.** This folder is reelreader's listing in Anthropic's plugin
directory: the judging skill, the helper agent and the `/reelreader` command, as text only.
The measuring itself is the `reelreader` command from npm, which runs on your own computer
with Node 20 or later and ffmpeg (yt-dlp too, for links). See the package's page on npm and
the install notes in the repository's main README.

reelreader turns a clip into the pictures and numbers that carry how it looks and moves:
contact sheets, a slit-scan timeline of the whole clip, a shot list, and measures of motion,
colour, light, form, cuts and sound, all on one page you can open on a phone. Claude reads the
sheets for what is in it, and the skill holds it to honesty rules so every claim comes with
its evidence.

## What it does with your data

Nothing leaves your computer. The command reads the file you name, or fetches the one link
you give it (with yt-dlp), and writes its pictures and numbers to the folder you give with
`--out`, or to a folder under your system's temp folder. A clip you choose to keep with
`--keep` goes into your own reference library folder (`~/reelreader-references` unless you set
another). It has no account, no server and no telemetry, and sends nothing anywhere.

## Source

The full source, tests and the other ways to install it (npm, the Claude Code plugin from
this repository's own marketplace, a skill zip for the Claude apps) are in this repository,
[jstevoh/reelreader](https://github.com/jstevoh/reelreader). Its home on the web is
[omnibrains.org](https://omnibrains.org). MIT licence.

This folder is made from the repository's own skill, agent and command, and a check in
`npm test` holds them equal, so it never drifts from the plugin.
