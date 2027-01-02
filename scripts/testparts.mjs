#!/usr/bin/env node
/**
 * `node scripts/testparts.mjs <k>/<n>`: run the k-th of n parts of `npm test`,
 * so CI can run the parts side by side (a repository tool, never packed).
 *
 * Why: `npm test` runs its files one after another, and by 2026-12-05 that was
 * 21 to 32 minutes on each of GitHub's runners (Linux on Node 20 and 22,
 * Windows on 22), and 35 to 55 minutes from push to green once the queue was
 * counted, over that day's fifteen runs. The same files on the owner's M4 took
 * 728 seconds in a row, and the five longest (watchknowntest, watchwordstest,
 * watchstructuretest, watchscaletest and the self-test) were 418 of them. Run
 * as four parts side by side, a run takes about as long as its longest part.
 * The owner chose this over gating pull requests on the Mac alone (2026-12-05):
 * every check still runs on Linux and Windows before a merge, only sooner.
 *
 * The parts are read from package.json's `test` script, not kept in a list of
 * their own, so a test added to `npm test` (which repotest (a) demands of every
 * test) lands in a part with nothing else to edit, and repotest (h) holds that
 * the parts together run each command of `npm test` exactly once.
 *
 * Commands are dealt to parts by their seconds on the owner's Mac (SECONDS,
 * measured 2026-12-05; GitHub's runners are about twice as slow, evenly enough
 * that the balance holds), longest first, each to the part with the fewest
 * seconds so far. A command with no measure counts as 30 seconds. Within a part
 * the commands keep `npm test`'s order, so the self-test still goes first and
 * repotest last.
 *
 * A test that could not run here (watchpagetest.mjs with no browser) exits 0,
 * so that `npm test` can go on, and writes its name to the file
 * REELREADER_SKIPPED names; the part's list then says SKIP for it, never ok.
 *
 *   node scripts/testparts.mjs 2/4        run part 2 of 4
 *   node scripts/testparts.mjs --list 4   print the parts and their seconds
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './watchtools.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Seconds per command on the owner's M4, one after another, 2026-12-05 (main
// at eae700e). Only the balance depends on these; a stale figure makes a part
// longer, never a test skipped.
export const SECONDS = {
  'watch.mjs --selftest': 66, 'watchwordstest.mjs': 81, 'watchreporttest.mjs': 24, 'watchshotstest.mjs': 29,
  'watchpacetest.mjs': 17, 'watchslowtest.mjs': 35, 'watchformtest.mjs': 20, 'watcharrivetest.mjs': 22, 'watchmovementtest.mjs': 35, 'watchhandtest.mjs': 45, 'watchblinktest.mjs': 25, 'watchhitstest.mjs': 70, 'watchbubblestest.mjs': 70, 'watchkindstest.mjs': 20, 'watchtexturetest.mjs': 20, 'watchrangetest.mjs': 20, 'watchbesidetest.mjs': 25, 'watchwavestest.mjs': 20, 'watchtastetest.mjs': 4, 'watchscaletest.mjs': 70, 'watchcameratest.mjs': 13, 'watchbatchtest.mjs': 14,
  'watchfaulttest.mjs': 51, 'watchplatetest.mjs': 49, 'watchfittest.mjs': 1, 'watchdepthtest.mjs': 13, 'watchstructuretest.mjs': 84, 'watchqualitytest.mjs': 31,
  'watchstorytest.mjs': 5, 'reelsettest.mjs': 55, 'watchknowntest.mjs': 122, 'watchinstalltest.mjs': 1,
  'watchagreetest.mjs': 3, 'watchfetchtest.mjs': 5, 'watchcomparetest.mjs': 50, 'watchdueltest.mjs': 11, 'watchjudgetest.mjs': 24, 'hfdatasettest.mjs': 48, 'watchconfigtest.mjs': 1, 'watchweightstest.mjs': 6, 'watchmodetest.mjs': 1, 'watchtoolstest.mjs': 1, 'watchplatformtest.mjs': 72, 'macrunnertest.mjs': 1, 'watchpagetest.mjs': 25, 'watchdescribetest.mjs': 15, 'loadclocktest.mjs': 6,
  'repotest.mjs': 19,
  // Not measured on the Mac yet: 455 s on four cloud cores, which run about
  // half as fast as the Mac's (PLAN R-124 asks for its Mac figure).
  'watchtransnettest.mjs': 230,
};
const UNMEASURED = 30;

// Every command of `npm test`, in order: `node scripts/x.mjs [args]` joined by &&.
export const commands = (script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test) =>
  script.split('&&').map(s => s.trim()).filter(Boolean);

const weight = cmd => SECONDS[cmd.replace(/^node\s+scripts\//, '')] ?? UNMEASURED;

// n parts, each a list of commands in npm test's order.
export function parts(n, list = commands()) {
  const load = Array(n).fill(0);
  const home = new Map();
  const byWeight = list.map((cmd, i) => ({ cmd, i, w: weight(cmd) })).sort((a, b) => b.w - a.w || a.i - b.i);
  for (const { i, w } of byWeight) {
    const k = load.indexOf(Math.min(...load));
    home.set(i, k);
    load[k] += w;
  }
  return Array.from({ length: n }, (_, k) => list.filter((_, i) => home.get(i) === k));
}

const isMain = isMainModule(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === '--list') {
    const n = Number(args[1] || 4);
    parts(n).forEach((p, k) => console.log(`part ${k + 1}/${n}, ${p.reduce((s, c) => s + weight(c), 0)} s: ${p.map(c => c.replace(/^node scripts\//, '')).join(', ')}`));
    process.exit(0);
  }
  const m = /^(\d+)\/(\d+)$/.exec(args[0] || '');
  if (!m || +m[1] < 1 || +m[1] > +m[2]) { console.error('usage: node scripts/testparts.mjs <k>/<n> | --list <n>'); process.exit(2); }
  const mine = parts(+m[2])[+m[1] - 1];
  const times = [];
  const skips = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'testparts-')), 'skipped');
  const skipped = cmd => fs.existsSync(skips) && fs.readFileSync(skips, 'utf8').split('\n').some(f => f && cmd.endsWith(`/${f}`));
  for (const cmd of mine) {
    const [bin, ...rest] = cmd.split(/\s+/);
    console.log(`\n=== ${cmd}`);
    const t0 = Date.now();
    // node is this node, so a part runs on the version CI set up, as npm test does.
    const r = spawnSync(bin === 'node' ? process.execPath : bin, rest, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, REELREADER_SKIPPED: skips } });
    times.push([cmd, Math.round((Date.now() - t0) / 1000), r.status]);
    if (r.status !== 0) {
      console.error(`\nFAIL ${cmd} (exit ${r.status ?? r.signal})`);
      break;
    }
  }
  console.log(`\npart ${m[1]}/${m[2]}:`);
  for (const [cmd, s, status] of times) console.log(`  ${status !== 0 ? 'FAIL' : skipped(cmd) ? 'SKIP' : 'ok  '} ${String(s).padStart(4)} s  ${cmd}`);
  fs.rmSync(path.dirname(skips), { recursive: true, force: true });
  process.exit(times.every(t => t[2] === 0) && times.length === mine.length ? 0 : 1);
}
