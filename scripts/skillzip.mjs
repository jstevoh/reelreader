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
 * when the machine has it, then `tar -a` (the bsdtar that Windows 10 and later
 * and macOS ship writes a zip when the name ends .zip; Windows has no `zip`),
 * and Python's zipfile when neither works (a bare container).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findPython, isMainModule } from './watchtools.mjs';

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
  // GNU tar has -a but no zip writer: it would write a tar named .zip, so the
  // file is checked for a zip's first bytes (PK\x03\x04), not only the status.
  const isZip = () => { try { return fs.readFileSync(file).subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4])); } catch { return false; } };
  if (z.status !== 0) {
    fs.rmSync(file, { force: true });
    const t = spawnSync('tar', ['-a', '-c', '-f', file, 'reelreader'], { cwd: stage, encoding: 'utf8' });
    if (t.status !== 0 || !isZip()) {
      fs.rmSync(file, { force: true });
      const python = findPython();
      const py = python ? spawnSync(python, ['-c', 'import shutil,sys; shutil.make_archive(sys.argv[1][:-4], "zip", sys.argv[2], "reelreader")', file, stage], { encoding: 'utf8' }) : null;
      if (py?.status !== 0) throw new Error(`no zip, no tar that writes a zip and no Python to make ${file}: ${z.stderr ?? z.error} ${t.stderr ?? t.error} ${py?.stderr ?? py?.error ?? 'no python'}`);
    }
  }
  fs.rmSync(stage, { recursive: true, force: true });
  return { file, modules: mods.length };
}

const isMain = isMainModule(import.meta.url);
if (isMain) {
  const { file, modules } = skillZip(ROOT, process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  console.log(`${file}: the skill and ${modules} modules (${(fs.statSync(file).size / 1e6).toFixed(1)} MB)`);
}
