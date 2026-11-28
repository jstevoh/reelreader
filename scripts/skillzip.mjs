#!/usr/bin/env node
/**
 * `node scripts/skillzip.mjs [OUT]`: the skill zip for the Claude apps.
 *
 * claude.ai takes a skill as a zip of one folder and runs it from that folder,
 * with no npm, so the skill must carry its own code: the zip is
 * skills/reelreader/ with the shipped modules copied into a `scripts/` folder
 * inside it, and the licence, so `node scripts/watch.mjs` run from the unzipped
 * folder finds everything it imports. The modules are the `scripts/` entries of
 * package.json's `files` list, the same list npm packs, so the zip and the
 * package cannot ship different code (scripts/repotest.mjs holds that list to
 * the folder on disk).
 *
 * This used to be a few lines of shell in the release workflow and a second
 * copy in the build that made this repository from the project it grew in. Now
 * this repository is where reelreader is made, so there is one copy: the
 * release runs this file and `npm test` (repotest, check f) unzips what it
 * makes and runs a watch from inside it.
 *
 * It writes `dist/reelreader-skill.zip` unless given another path, with `zip`
 * when the machine has it and Python's zipfile when not (a bare container).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function skillZip(root = ROOT, file = path.join(root, 'dist', 'reelreader-skill.zip')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const mods = pkg.files.filter(f => f.startsWith('scripts/'));
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'reelzip-'));
  const top = path.join(stage, 'reelreader');
  fs.cpSync(path.join(root, 'skills', 'reelreader'), top, { recursive: true });
  fs.mkdirSync(path.join(top, 'scripts'));
  for (const m of mods) fs.copyFileSync(path.join(root, m), path.join(top, m));
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(top, 'LICENSE'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(file, { force: true });
  const z = spawnSync('zip', ['-qr', '-X', file, 'reelreader'], { cwd: stage, encoding: 'utf8' });
  if (z.status !== 0) {
    const py = spawnSync('python3', ['-c', 'import shutil,sys; shutil.make_archive(sys.argv[1][:-4], "zip", sys.argv[2], "reelreader")', file, stage], { encoding: 'utf8' });
    if (py.status !== 0) throw new Error(`no zip and no python3 to make ${file}: ${z.stderr ?? z.error} ${py.stderr ?? py.error}`);
  }
  fs.rmSync(stage, { recursive: true, force: true });
  return { file, modules: mods.length };
}

const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { file, modules } = skillZip(ROOT, process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  console.log(`${file}: the skill and ${modules} modules (${(fs.statSync(file).size / 1e6).toFixed(1)} MB)`);
}
