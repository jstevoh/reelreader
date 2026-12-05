#!/usr/bin/env node
/**
 * The Hugging Face dataset tool (scripts/hfdataset.mjs, PLAN R-90).
 *
 *   (a) the card is a table of the grader's output: its counts, a row for
 *       every clip, every miss with its PLAN id, the licence in the front
 *       matter the Hub reads; an unknown licence is refused; and the card
 *       holds nothing repotest (c) bans (it is published, so the public
 *       repository's rule holds for it too);
 *   (b) a built folder (one clip with a cut key, to keep this under a
 *       minute) lists every file in SHA256SUMS, and `verify` rebuilds the
 *       clip to the same bytes;
 *   (c) `verify` catches a file changed after the sums were written, and a
 *       clip that is not what the code makes even when its sum was rewritten
 *       to match (an edited copy passed off as the reel);
 *   (d) a copy downloaded from the Hub, which adds its own .gitattributes,
 *       still verifies.
 *
 * Why only one clip: hfdataset makes clips with makeKnownReel, which
 * watchknowntest already runs on all 18; what is new here is the folder,
 * the sums and the rebuild, and one clip exercises all three.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KNOWN_CLIPS } from './watchknown.mjs';
import { datasetCard, buildDataset, verifyDataset, readSums, writeSums, LICENSES } from './hfdataset.mjs';
import { scanText } from './repotest.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

// (a) a made grade file: every clip answers once, two of them missed.
const lines = KNOWN_CLIPS.map((c, i) => ({ clip: c.name, aspect: 'shots', truth: 1, got: i === 3 ? 2 : 1, tol: 'exact', ok: i !== 3 && i !== 5, open: i === 5 ? 'R-999' : undefined }));
const grades = { clips: lines.length, answers: lines.length, right: lines.length - 2, open: 1, wrong: 1, lines };
for (const license of Object.keys(LICENSES)) {
  const card = datasetCard(grades, { license, version: '9.9.9', commit: 'abc1234', ffmpeg: 'ffmpeg version 0' });
  check(`(a) the ${license} card names its licence in the front matter`, card.startsWith(`---\nlicense: ${license}\n`));
  check(`(a) the ${license} card prints the grader's counts`, card.includes(`${grades.right} of ${grades.answers} answers right, 1 known misses, 1 wrong (reelreader at abc1234 (package 9.9.9)`));
  check(`(a) the ${license} card has a row for every clip`, KNOWN_CLIPS.every(c => card.includes(`| \`${c.name}\` | ${c.about.replace(/\|/g, '/')} |`)));
  check(`(a) the ${license} card lists the open miss with its PLAN id and the wrong one`, card.includes('(PLAN R-999)') && card.includes('| WRONG |'));
  const hits = scanText('README.md', card);
  check(`(a) the ${license} card holds nothing repotest (c) bans`, hits.length === 0, hits.join(', '));
}
let refused = false;
try { datasetCard(grades, { license: 'cc-by-nc-4.0', version: '0' }); } catch { refused = true; }
check('(a) a licence outside the list is refused', refused);

// (b) one clip built and rebuilt.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hfdatasettest-'));
try {
  await buildDataset(dir, { grades, only: ['cuts'] });
  const files = fs.readdirSync(dir).filter(f => f !== 'SHA256SUMS').sort();
  const sums = readSums(dir);
  check('(b) the folder holds the clip, its key, answers, metadata, licence and card', ['LICENSE', 'README.md', 'answers.json', 'cuts.key.json', 'cuts.mp4', 'metadata.csv'].every(f => files.includes(f)), files.join(' '));
  check('(b) SHA256SUMS lists every file', files.every(f => /^[0-9a-f]{64}$/.test(sums.get(f) || '')) && sums.size === files.length, `${sums.size} sums, ${files.length} files`);
  let v = await verifyDataset(dir);
  check('(b) verify rebuilds the clip to the published bytes', v.ok && v.clips === 1, v.problems.join('; '));

  // (d) the Hub's own .gitattributes beside the dataset.
  fs.writeFileSync(path.join(dir, '.gitattributes'), '*.mp4 filter=lfs diff=lfs merge=lfs -text\n');
  v = await verifyDataset(dir);
  check('(d) a copy with the Hub\'s .gitattributes still verifies', v.ok, v.problems.join('; '));

  // (c) a changed byte, first with the old sums, then with sums rewritten to match.
  const mp4 = path.join(dir, 'cuts.mp4'), buf = fs.readFileSync(mp4);
  buf[buf.length - 100] ^= 0xff;
  fs.writeFileSync(mp4, buf);
  v = await verifyDataset(dir);
  check('(c) verify catches a file changed after the sums', !v.ok && v.problems.some(p => p.startsWith('cuts.mp4: not what SHA256SUMS')), v.problems.join('; '));
  writeSums(dir);
  v = await verifyDataset(dir);
  check('(c) verify catches an edited clip whose sum was rewritten to match', !v.ok && v.problems.some(p => p.startsWith('cuts.mp4: rebuilt to different bytes')), v.problems.join('; '));
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(`${total - failed}/${total} ok`);
process.exit(failed ? 1 : 0);
