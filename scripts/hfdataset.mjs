#!/usr/bin/env node
/**
 * The known-answer reel as a Hugging Face dataset (PLAN R-90). A tool for
 * this repository only, never packed (repotest's DEV list).
 *
 *   node scripts/watchknowntest.mjs --json grades.json
 *   node scripts/hfdataset.mjs build out/ --grades grades.json [--license cc0-1.0|mit]
 *   node scripts/hfdataset.mjs verify out/
 *   node scripts/hfdataset.mjs build out/ ... [--repo <owner>/<name>]   (default HF_REPO)
 *   hf upload omnibrains/reelreader-known-answers out/ . --repo-type dataset
 *
 * `build` makes the 18 clips of scripts/watchknown.mjs into a folder, with
 * each clip's cut key (<clip>.key.json, what `reelreader agree cuts --truth`
 * reads), answers.json (every planned answer), metadata.csv (one row a clip,
 * the form Hugging Face's video folder loader reads, so the viewer shows the
 * clips with their answers), the licence, SHA256SUMS, and README.md: the
 * dataset card.
 *
 * Why the scores on the card come from a file and not from this script: the
 * card says how reelreader does on the reel (right, open, wrong, per clip),
 * and a number typed into a card goes stale the first time a read improves.
 * watchknowntest grades the reel the same way `npm test` does and writes
 * every graded line with --json; the card is a table of that file, so the
 * card is exactly what the test measured at the version it names.
 *
 * Why SHA256SUMS, and `verify`: the clips are drawn by a seeded generator and
 * encoded by libx264, so anyone with the repository at the named version and
 * the same ffmpeg build can make the same bytes again. `verify` rebuilds every
 * clip in a temporary folder and compares, which proves the published files
 * are what this code makes, not an edited copy. Two runs on one machine made
 * identical bytes (2026-12-05, ffmpeg 6.1.1, three clips, every file equal);
 * a different x264 build can encode differently, so the card names the build
 * the files were made with, and a mismatch on another build says "rebuild
 * with that ffmpeg", not "the data is wrong".
 *
 * Why only the 18 made clips and not R-78's made reels (reel-a, reel-b):
 * those are cut together from YouTube-UGC windows, other people's footage
 * under CC BY, and this dataset holds only content made here from nothing.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { KNOWN_CLIPS, KNOWN_W, KNOWN_H, KNOWN_FPS, makeKnownReel } from './watchknown.mjs';
import { findFfmpeg } from './watch.mjs';
import { isMainModule } from './watchtools.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LICENSES = {
  'cc0-1.0': {
    name: 'CC0 1.0 Universal (public domain dedication)',
    text: 'The reelreader authors dedicate the clips, keys and answers in this dataset to the public domain\nunder CC0 1.0 Universal: copy, change and use them for any purpose, without asking and without\ncredit. The full legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode\n\nThe code that makes them (reelreader, https://github.com/jstevoh/reelreader) is MIT.\n',
  },
  mit: { name: 'MIT', text: null }, // the repository's own LICENSE, copied
};

// Where it is published: the owner's OmniBrains organisation on Hugging Face.
export const HF_REPO = 'omnibrains/reelreader-known-answers';

export const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ffmpegVersion = ff => (spawnSync(ff, ['-version'], { encoding: 'utf8' }).stdout || '').split('\n')[0].replace(/ Copyright.*/, '').trim();
const csvCell = v => `"${String(v).replace(/"/g, '""')}"`;

/** The dataset card (README.md) from watchknowntest's --json output. */
export function datasetCard(grades, { license = 'cc0-1.0', version, commit = null, ffmpeg, repo = HF_REPO, clips = KNOWN_CLIPS } = {}) {
  // The commit, not only the version: the reel can change between releases,
  // and the card must name the code that made and graded these bytes.
  const at = commit ? `${commit} (package ${version})` : version;
  const lic = LICENSES[license];
  if (!lic) throw new Error(`license is one of ${Object.keys(LICENSES).join(', ')}`);
  const byClip = new Map(clips.map(c => [c.name, []]));
  for (const l of grades.lines) byClip.get(l.clip)?.push(l);
  const verdict = l => (l.ok ? 'right' : l.open ? `missed (known, PLAN ${l.open})` : 'WRONG');
  const cell = v => String(v ?? '—').replace(/\|/g, '/');
  const rows = clips.map(c => {
    const ls = byClip.get(c.name);
    return `| \`${c.name}\` | ${cell(c.about)} | ${ls.map(l => l.aspect).join(', ')} | ${ls.filter(l => l.ok).length} of ${ls.length} |`;
  });
  const lines = grades.lines.map(l => `| \`${l.clip}\` | ${cell(l.aspect)} | ${cell(l.truth)} | ${cell(l.got)} | ${cell(l.tol)} | ${verdict(l)} |`);
  const misses = grades.lines.filter(l => !l.ok);
  return `---
license: ${license}
pretty_name: reelreader known-answer clips
language:
- en
size_categories:
- n<1K
task_categories:
- video-classification
tags:
- video
- synthetic
- benchmark
- shot-boundary-detection
- camera-motion
- known-answer
---

# reelreader known-answer clips

${clips.length} short clips made from nothing (no camera, no one else's footage), each drawn to a plan
written before it was made: a pan at 10% of the frame width a second, cuts at set frames, a 1 s
dissolve centred on 4 s, a freeze from 2.5 to 5.5 s, a focus pull, an exposure ramp, a 2 Hz
flicker, a click track at 120 bpm with a cut on every second beat, and more. The plan is the
answer, so a video reader can be graded against it exactly, not against someone's opinion of
what the clip shows.

They are the known-answer reel of [reelreader](https://github.com/jstevoh/reelreader), an open
source video reader, which grades itself against them on every change. They are shared here so
any shot-boundary detector, camera-motion estimator or video model can be graded the same way.

## What is in it

- \`<clip>.mp4\`: ${KNOWN_W} x ${KNOWN_H}, ${KNOWN_FPS} frames a second, H.264 (libx264, CRF 18, a key frame every
  2 s, as a phone or an editor would write it), 6 to 10 s each. Two carry sound made by ffmpeg
  (\`beat\`: a click on every beat; \`silent\`: digital silence); the rest have no audio stream.
- \`answers.json\`: every clip's planned answer (shot count, cut times, dissolve spans, camera
  move and rate, handheld or not, freeze span, focus layers, brightness ratio, flicker, hue,
  tempo) and one line on what it is.
- \`<clip>.key.json\`: for the clips with joins, the cut key: \`{"cuts": [t, ..., {"from", "to"}]}\`,
  hard cuts as times in seconds and dissolves as spans.
- \`metadata.csv\`: one row a clip (\`file_name\`, \`about\`, \`seconds\`, \`answer\` as JSON), for the
  viewer and \`load_dataset\`.
- \`SHA256SUMS\`: a checksum for every file.

## The clips

| Clip | What it is | Answers graded | reelreader right |
|---|---|---|---|
${rows.join('\n')}

## How the answers were planned

Every clip is drawn by \`scripts/watchknown.mjs\` in the reelreader repository: a colour world of
large soft forms, surface texture at 4 to 16 px, 1600 soft discs and 1500 one- and two-pixel
strokes, sensor grain on every frame, and a camera over it set for every frame (centre, zoom,
roll). The frame is then blurred, tinted, brightened, cut or dissolved as planned and piped to
libx264. Because the camera's path and every edit are numbers in the code, the answer is known
to the frame. A seeded generator draws the same clip on every machine.

What made clips cannot test is whether a read means anything on real scenes: there is no
parallax (the world is flat), no lens breathing, no motion blur or rolling shutter, no real
sensor noise. Use them as a floor: a reader that misses a planned cut here will miss it in the
wild too, but passing here does not prove it reads real footage well.

## How reelreader scores on it

${grades.right} of ${grades.answers} answers right, ${grades.open} known misses, ${grades.wrong} wrong (reelreader at ${at}, read by
\`node scripts/watchknowntest.mjs --json\`, the same grading \`npm test\` runs; this table is that
output, not typed).${misses.length ? ` The misses, each an open item in reelreader's plan:\n\n${misses.map(l => `- \`${l.clip}\`, ${l.aspect}: truth ${cell(l.truth)}, read ${cell(l.got)}${l.open ? ` (PLAN ${l.open})` : ''}`).join('\n')}` : ''}

Tolerances, each with its reason in \`gradeKnown\` (\`scripts/watchknown.mjs\`): cut times within
0.1 s, dissolve ends within 0.3 s, camera rates within 15%, freeze ends within 0.35 s, the
brightness ratio within 15%, tempo within 2 bpm; counts and names exact.

<details><summary>Every graded answer</summary>

| Clip | Read | Truth | Measured | Tolerance | Verdict |
|---|---|---|---|---|---|
${lines.join('\n')}

</details>

## Grading any tool against it

The cut keys are in the form reelreader's grader reads. With another tool's cuts in a CSV or
JSON (PySceneDetect's and TransNet V2's outputs are read as they are written):

\`\`\`
npx reelreader agree cuts --truth cuts.key.json --tol 0.25 their-cuts.csv
\`\`\`

It prints precision, recall and F1 against the key. For the other answers, \`answers.json\` holds
the planned values; compare your tool's camera rates, freeze spans or tempo to them with the
tolerances above.

\`\`\`python
from datasets import load_dataset
ds = load_dataset("${repo}")
\`\`\`

## Making the files again

The clips are what the code makes, byte for byte. With the reelreader repository at ${at} and
the same ffmpeg build (these files: ${ffmpeg}):

\`\`\`
node scripts/hfdataset.mjs verify <this folder>
\`\`\`

rebuilds every clip and compares it with \`SHA256SUMS\`. Another x264 build can encode the same
frames to different bytes; the answers do not change.

## Licence

${lic.name}. ${license === 'cc0-1.0' ? 'Every clip, key and answer here was made by reelreader\'s own code from nothing, so there is no\none else\'s right in it to clear.' : 'The same licence as reelreader itself. Every clip, key and answer here was made by reelreader\'s own\ncode from nothing.'} See \`LICENSE\`.
`;
}

/** Make the dataset folder: clips, keys, answers, metadata, licence, card, checksums. */
export async function buildDataset(dir, { grades, license = 'cc0-1.0', repo = HF_REPO, ff = findFfmpeg(), only = null } = {}) {
  if (!LICENSES[license]) throw new Error(`license is one of ${Object.keys(LICENSES).join(', ')}`);
  fs.mkdirSync(dir, { recursive: true });
  const made = await makeKnownReel(dir, { ff, only });
  const clips = KNOWN_CLIPS.filter(c => !only || only.includes(c.name));
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const ffmpeg = ffmpegVersion(ff);
  const commit = (spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim() || null;
  fs.writeFileSync(path.join(dir, 'metadata.csv'), `file_name,about,seconds,answer\n${made.map(c => [path.basename(c.file), c.about, c.secs, JSON.stringify(c.answer)].map(csvCell).join(',')).join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'LICENSE'), LICENSES[license].text ?? fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'));
  if (grades) fs.writeFileSync(path.join(dir, 'README.md'), datasetCard(grades, { license, version, commit, ffmpeg, repo, clips }));
  writeSums(dir);
  return { dir, version, commit, ffmpeg, clips: made.length };
}

// Files that are not the dataset's: the sums themselves, and what the Hub adds
// to every repository it holds. The first `verify` of a copy downloaded from
// the Hub (2026-12-05) failed on ".gitattributes: not in SHA256SUMS" though
// all 30 dataset files matched; that file is Hugging Face's (it marks which
// files go to large-file storage), so it is left out of the sums and the check.
const NOT_OURS = new Set(['SHA256SUMS', '.gitattributes']);
const listed = dir => fs.readdirSync(dir).filter(f => !NOT_OURS.has(f) && fs.statSync(path.join(dir, f)).isFile()).sort();
export function writeSums(dir) {
  fs.writeFileSync(path.join(dir, 'SHA256SUMS'), listed(dir).map(f => `${sha256(path.join(dir, f))}  ${f}\n`).join(''));
}
export const readSums = dir => new Map(fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split('\n').map(l => l.split(/\s+/)).map(([h, f]) => [f, h]));

/**
 * Check a published folder: every file matches SHA256SUMS, and every clip,
 * key and answers.json is what this code makes now (rebuilt in a temporary
 * folder). Returns { ok, problems }.
 */
export async function verifyDataset(dir, { ff = findFfmpeg() } = {}) {
  const sums = readSums(dir), problems = [];
  for (const [f, h] of sums) if (!fs.existsSync(path.join(dir, f)) || sha256(path.join(dir, f)) !== h) problems.push(`${f}: not what SHA256SUMS says`);
  for (const f of listed(dir)) if (!sums.has(f)) problems.push(`${f}: not in SHA256SUMS`);
  const names = KNOWN_CLIPS.map(c => c.name).filter(n => sums.has(`${n}.mp4`));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hfdataset-'));
  try {
    await makeKnownReel(tmp, { ff, only: names });
    for (const f of listed(tmp)) if (sums.get(f) !== sha256(path.join(tmp, f))) problems.push(`${f}: rebuilt to different bytes`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return { ok: problems.length === 0, problems, clips: names.length };
}

if (isMainModule(import.meta.url)) {
  const [verb, dir, ...rest] = process.argv.slice(2);
  const opt = k => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
  if (verb === 'build' && dir) {
    const g = opt('--grades');
    if (!g) { console.error('build needs --grades <file> from: node scripts/watchknowntest.mjs --json <file>'); process.exit(2); }
    const r = await buildDataset(dir, { grades: JSON.parse(fs.readFileSync(g, 'utf8')), license: opt('--license') ?? 'cc0-1.0', repo: opt('--repo') ?? HF_REPO });
    console.log(`${r.clips} clips in ${dir} (reelreader ${r.version}, ${r.ffmpeg})`);
  } else if (verb === 'verify' && dir) {
    const r = await verifyDataset(dir);
    for (const p of r.problems) console.log(`FAIL ${p}`);
    console.log(r.ok ? `ok   ${r.clips} clips rebuilt to the published bytes` : `${r.problems.length} problems`);
    process.exit(r.ok ? 0 : 1);
  } else {
    console.error('usage: hfdataset.mjs build <dir> --grades <file> [--license cc0-1.0|mit] | verify <dir>');
    process.exit(2);
  }
}
