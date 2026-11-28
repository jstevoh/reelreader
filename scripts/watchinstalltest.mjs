#!/usr/bin/env node
/**
 * The skill installed for Codex, Antigravity and Claude Code, and kept current
 * (scripts/watchinstall.mjs, PLAN R-30).
 *
 *   node scripts/watchinstalltest.mjs
 *
 * Every install is a copy of one folder, so what can go wrong is a copy that
 * is not the source (a SKILL.md edited for one agent, a module left behind,
 * a stale file from an older version lingering beside the new ones), an
 * install in a place the agent does not read, an update that misses a copy
 * or writes over someone else's skill, and a command that says it worked
 * when it did not. Each has a check here, run in a made-up home folder with
 * a space in its name, with `agy` played by a stand-in script that records
 * what it was asked and copies the plugin where a real one would:
 *
 *   (a) `install --agent codex` writes ~/.agents/skills/reelreader: SKILL.md
 *       byte for byte the source's, every packed module in scripts/, the
 *       licence, and a stamp with the package's version; `node
 *       scripts/watch.mjs` run from there starts and prints its usage, and
 *       `--version` from there says the version;
 *   (b) a project install for Codex and Antigravity writes one folder,
 *       <project>/.agents/skills/reelreader, which both read; Claude Code's
 *       goes to .claude/skills/reelreader;
 *   (c) user-wide Antigravity hands `agy plugin install` a folder holding
 *       .antigravity-plugin/plugin.json (name, version) and
 *       skills/reelreader/SKILL.md equal to the source's; with no agy on the
 *       PATH it fails (exit 1) and names the repository's plugin command;
 *   (d) a folder named reelreader with no stamp (someone's own skill) is not
 *       written over without --force, and is with it;
 *   (e) `update` finds every stamped copy (codex user, claude user, a
 *       project's, the agy plugin), writes each at this version, takes away
 *       a file the old version had and this one does not, puts back a module
 *       deleted from the copy, and leaves an unstamped folder alone;
 *   (f) with no --agent, a home with ~/.codex gets Codex, and a home with
 *       neither Codex nor agy gets the shared ~/.agents/skills folder;
 *   (g) the versions compare as numbers (0.10.0 after 0.9.0), and an update
 *       run from an old copy says to run `npx reelreader@latest update`;
 *   (h) the skill zip's folder is the installed folder: the same files.
 *
 * Mutants (each tried by hand on 2026-11-28 and each turned this red): the
 * old folder not taken away before a write (e: the stale file stayed), the
 * stamp check in install dropped (d), project Antigravity written to a folder
 * of its own (b), versions compared as strings (g), the stamp left out of
 * the stamp-path list update searches for the agy plugin (e). Takes a second.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { command, compareVersions, source, stageSkill, STAMP } from './watchinstall.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'install test-'));
const src = source(ROOT);
const skillMd = fs.readFileSync(path.join(ROOT, 'skills', 'reelreader', 'SKILL.md'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const mods = pkg.files.filter(f => f.startsWith('scripts/')).map(f => path.basename(f));
const read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const stampOf = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, STAMP), 'utf8')); } catch { return null; } };
const whole = dir => read(path.join(dir, 'SKILL.md')) === skillMd && mods.every(m => fs.existsSync(path.join(dir, 'scripts', m))) && fs.existsSync(path.join(dir, 'LICENSE'));

// A PATH with node and sh but no codex or agy, and a stand-in agy for (c, e).
// On Windows (PLAN 47p-6d) the stand-in is agy.cmd, as a Windows install of a
// command line most often is, and the system's own folder stands for
// /usr/bin and /bin (cmd.exe's xcopy is there; codex and agy are not).
const WIN = process.platform === 'win32';
const bare = path.join(tmp, 'bare bin');
fs.mkdirSync(bare);
fs.symlinkSync(process.execPath, path.join(bare, WIN ? 'node.exe' : 'node'));
const agyBin = path.join(tmp, 'agy bin');
fs.mkdirSync(agyBin);
const agyLog = path.join(tmp, 'agy.log');
if (WIN) {
  fs.writeFileSync(path.join(agyBin, 'agy.cmd'), [
    '@echo off',
    `>>"${agyLog}" echo %1 %2 %~3`,
    'if not exist "%HOME%\\agy-plugins" mkdir "%HOME%\\agy-plugins"',
    'if exist "%HOME%\\agy-plugins\\reelreader" rmdir /s /q "%HOME%\\agy-plugins\\reelreader"',
    'xcopy /e /i /q /h "%~3" "%HOME%\\agy-plugins\\reelreader" >nul',
    '',
  ].join('\r\n'));
} else {
  fs.writeFileSync(path.join(agyBin, 'agy'), `#!/bin/sh\necho "$@" >> "${agyLog}"\nmkdir -p "$HOME/agy-plugins" && rm -rf "$HOME/agy-plugins/reelreader" && cp -R "$3" "$HOME/agy-plugins/reelreader"\n`);
  fs.chmodSync(path.join(agyBin, 'agy'), 0o755);
}
const SYSTEM = WIN ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')] : ['/usr/bin', '/bin'];
// Windows keeps the variable as Path; a second key PATH beside it would leave
// the child to pick either, so every spelling of it is taken out first.
const noPath = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH'));
const envFor = (home, withAgy) => ({ ...noPath, HOME: home, USERPROFILE: home, XDG_CACHE_HOME: '', REELREADER_NO_UPDATE_CHECK: '1',
  PATH: [withAgy ? agyBin : null, bare, ...SYSTEM].filter(Boolean).join(path.delimiter) });

async function run(args, { home, cwd = home, withAgy = false, from = src, env } = {}) {
  const out = [], err = [];
  const code = await command(args, { src: from, home, cwd, env: env ?? envFor(home, withAgy), log: s => out.push(s), err: s => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const newHome = name => { const h = path.join(tmp, name); fs.mkdirSync(h, { recursive: true }); return h; };

try {
  // (a) Codex, user-wide.
  const h1 = newHome('home one');
  const r1 = await run(['install', '--agent', 'codex'], { home: h1 });
  const codexDir = path.join(h1, '.agents', 'skills', 'reelreader');
  check('(a) install --agent codex writes ~/.agents/skills/reelreader, whole, stamped with the version',
    r1.code === 0 && whole(codexDir) && stampOf(codexDir)?.version === pkg.version && stampOf(codexDir)?.agent === 'codex', r1.out + r1.err);
  const w = spawnSync(process.execPath, [path.join('scripts', 'watch.mjs')], { cwd: codexDir, encoding: 'utf8', env: envFor(h1) });
  check('(a) node scripts/watch.mjs runs from the installed folder', w.status === 2 && /reelreader <file or URL>/.test(`${w.stdout}${w.stderr}`), `${w.status} ${(w.stderr || '').slice(0, 200)}`);
  const v = spawnSync(process.execPath, [path.join('scripts', 'watch.mjs'), '--version'], { cwd: codexDir, encoding: 'utf8', env: envFor(h1) });
  check('(a) --version from the installed folder says the package version', v.status === 0 && v.stdout.trim() === pkg.version, `${v.stdout}${v.stderr}`);

  // (b) A project, for Codex and Antigravity at once, then Claude Code.
  const h2 = newHome('home two');
  const proj = newHome('a project');
  const r2 = await run(['install', '--agent', 'codex,antigravity', '--project'], { home: h2, cwd: proj });
  const shared = path.join(proj, '.agents', 'skills', 'reelreader');
  const others = fs.readdirSync(path.join(proj, '.agents', 'skills'));
  check('(b) a project install for Codex and Antigravity writes one folder, .agents/skills/reelreader',
    r2.code === 0 && whole(shared) && others.length === 1 && !fs.existsSync(path.join(h2, '.agents')), `${others.join(',')} ${r2.err}`);
  const projAg = newHome('a project for antigravity');
  const r2a = await run(['install', '--agent', 'antigravity', '--project'], { home: h2, cwd: projAg });
  check('(b) Antigravity alone in a project writes .agents/skills/reelreader too', r2a.code === 0 && whole(path.join(projAg, '.agents', 'skills', 'reelreader')), r2a.err);
  const r2c = await run(['install', '--agent', 'claude', '--project', proj], { home: h2 });
  check('(b) Claude Code in a project goes to .claude/skills/reelreader', r2c.code === 0 && whole(path.join(proj, '.claude', 'skills', 'reelreader')), r2c.err);

  // (c) Antigravity user-wide: through agy, or a clear refusal without it.
  const h3 = newHome('home three');
  const r3 = await run(['install', '--agent', 'antigravity'], { home: h3, withAgy: true });
  const handed = (read(agyLog) ?? '').trim().split(/\r?\n/).at(-1)?.trim() ?? '';
  const plug = path.join(h3, 'agy-plugins', 'reelreader');
  let man = {};
  try { man = JSON.parse(read(path.join(plug, '.antigravity-plugin', 'plugin.json'))); } catch { /* checked below */ }
  check('(c) user-wide Antigravity runs `agy plugin install <folder>` with a manifest, its logo and the skill, equal to the source',
    r3.code === 0 && /^plugin install .*antigravity-plugin$/.test(handed) && man.name === 'reelreader' && man.version === pkg.version && fs.existsSync(path.join(plug, man.logo ?? 'no logo')) && whole(path.join(plug, 'skills', 'reelreader')),
    `${handed} ${r3.err}`);
  const r3b = await run(['install', '--agent', 'antigravity'], { home: newHome('home three b') });
  check('(c) with no agy it fails and names `agy plugin install` with the repository', r3b.code === 1 && /agy plugin install https:\/\/github\.com\/jstevoh\/reelreader/.test(r3b.err), r3b.err);

  // (d) Someone's own skill named reelreader.
  const h4 = newHome('home four');
  const theirs = path.join(h4, '.agents', 'skills', 'reelreader');
  fs.mkdirSync(theirs, { recursive: true });
  fs.writeFileSync(path.join(theirs, 'SKILL.md'), '---\nname: reelreader\ndescription: mine\n---\n');
  const r4 = await run(['install', '--agent', 'codex'], { home: h4 });
  check('(d) an unstamped folder is not written over', r4.code === 1 && /--force/.test(r4.err) && read(path.join(theirs, 'SKILL.md')).includes('description: mine'), r4.err);
  const r4f = await run(['install', '--agent', 'codex', '--force'], { home: h4 });
  check('(d) and is with --force', r4f.code === 0 && whole(theirs), r4f.err);

  // (e) Update: an old copy of each kind, one with a file the new one lacks.
  const h5 = newHome('home five');
  const proj5 = newHome('project five');
  await run(['install', '--agent', 'codex'], { home: h5 });
  await run(['install', '--agent', 'claude'], { home: h5 });
  await run(['install', '--agent', 'codex', '--project'], { home: h5, cwd: proj5 });
  await run(['install', '--agent', 'antigravity'], { home: h5, withAgy: true });
  const dirs = [path.join(h5, '.agents', 'skills', 'reelreader'), path.join(h5, '.claude', 'skills', 'reelreader'),
    path.join(proj5, '.agents', 'skills', 'reelreader'), path.join(h5, '.cache', 'reelreader', 'antigravity-plugin', 'skills', 'reelreader')];
  for (const d of dirs) {
    const st = stampOf(d);
    fs.writeFileSync(path.join(d, STAMP), JSON.stringify({ ...st, version: '0.0.1' }));
    fs.writeFileSync(path.join(d, 'old-only.md'), 'from an old version');
  }
  fs.rmSync(path.join(dirs[0], 'scripts', 'watch.mjs'));
  const foreign = path.join(proj5, '.claude', 'skills', 'reelreader');
  fs.mkdirSync(foreign, { recursive: true });
  fs.writeFileSync(path.join(foreign, 'SKILL.md'), 'mine');
  fs.rmSync(agyLog, { force: true });
  const r5 = await run(['update'], { home: h5, cwd: proj5, withAgy: true });
  const current = dirs.map(d => stampOf(d)?.version === pkg.version && whole(d) && !fs.existsSync(path.join(d, 'old-only.md')));
  check('(e) update rewrites all four copies at this version, whole, with the old version\'s stray file gone',
    r5.code === 0 && current.every(Boolean), `${current.join(',')} ${r5.err}`);
  check('(e) and hands the Antigravity plugin to agy again', /plugin install/.test(read(agyLog) ?? ''));
  check('(e) and leaves an unstamped folder alone', read(path.join(foreign, 'SKILL.md')) === 'mine');
  const r5n = await run(['update'], { home: newHome('home empty'), cwd: newHome('project empty') });
  check('(e) with nothing installed it says so and how to install', r5n.code === 0 && /npx reelreader install/.test(r5n.out), r5n.out);

  // (f) The agents this machine has, when none is named.
  const h6 = newHome('home six');
  fs.mkdirSync(path.join(h6, '.codex'));
  const r6 = await run(['install'], { home: h6 });
  check('(f) a home with ~/.codex gets Codex', r6.code === 0 && whole(path.join(h6, '.agents', 'skills', 'reelreader')) && /^codex:/m.test(r6.out), r6.out + r6.err);
  const h7 = newHome('home seven');
  const r7 = await run(['install'], { home: h7 });
  check('(f) a home with neither gets the shared ~/.agents/skills folder and is told so',
    r7.code === 0 && whole(path.join(h7, '.agents', 'skills', 'reelreader')) && /shared skills folder/.test(r7.out), r7.out);
  const r7b = await run(['install', '--agent', 'cursor'], { home: h7 });
  check('(f) an agent it does not know is refused with the list', r7b.code === 2 && /codex, antigravity, claude/.test(r7b.err), r7b.err);

  // (g) Versions, and an update from an old copy.
  check('(g) versions compare as numbers', compareVersions('0.9.0', '0.10.0') === -1 && compareVersions('1.0.0', '0.99.9') === 1 && compareVersions('0.2.0', '0.2.0') === 0);
  const fakeLatest = { ...envFor(h7), REELREADER_NO_UPDATE_CHECK: '' };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ version: '99.0.0' }) });
  const r8 = await run(['update'], { home: h7, env: fakeLatest });
  globalThis.fetch = realFetch;
  check('(g) an update from an older copy than npm\'s says to run npx reelreader@latest update',
    /reelreader 99\.0\.0 is out; this is .*npx reelreader@latest update/.test(r8.out), r8.out.split('\n').at(-1));

  // (h) The zip's folder is the install's.
  const z = stageSkill(src, path.join(tmp, 'zip stage', 'reelreader'), { scope: 'zip' });
  const list = d => fs.readdirSync(d, { recursive: true }).filter(f => path.basename(f) !== STAMP).sort().join('\n');
  check('(h) the skill zip\'s folder and an installed folder hold the same files', list(z) === list(path.join(h1, '.agents', 'skills', 'reelreader')));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${total - failed}/${total} install checks passed`);
process.exit(failed ? 1 : 0);
