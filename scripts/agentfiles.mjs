#!/usr/bin/env node
/**
 * `node scripts/agentfiles.mjs`: write the Codex and Antigravity plugin files
 * (`.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json` and the Codex
 * marketplace, `.agents/plugins/marketplace.json`) from package.json and the
 * Claude Code plugin's file, through `agentManifests` in
 * scripts/watchinstall.mjs. They are made, never edited by hand: one version
 * and one description for every plugin. Run it after raising the version;
 * scripts/repotest.mjs (b) fails while what is on disk differs from what this
 * writes, and says to run it. `--check` only compares, and exits 1 on a
 * difference.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentManifests, json } from './watchinstall.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** [{ file, want, have }] for each made file under `root`. */
export function agentFiles(root = ROOT) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const claude = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
  return Object.entries(agentManifests(pkg, claude)).map(([file, o]) => {
    const p = path.join(root, file);
    return { file, want: json(o), have: fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null };
  });
}

const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const files = agentFiles();
  const stale = files.filter(f => f.want !== f.have);
  if (process.argv.includes('--check')) {
    for (const f of stale) console.log(`${f.file} differs from what scripts/agentfiles.mjs makes`);
    process.exit(stale.length ? 1 : 0);
  }
  for (const f of stale) {
    fs.mkdirSync(path.dirname(path.join(ROOT, f.file)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, f.file), f.want);
    console.log(`wrote ${f.file}`);
  }
  if (!stale.length) console.log('the plugin files are current');
}
