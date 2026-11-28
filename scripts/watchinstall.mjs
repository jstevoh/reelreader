/**
 * `reelreader install`, `reelreader update` and `reelreader --version`: the
 * judging skill put where another coding agent looks for skills, and kept
 * current there.
 *
 * The skill (skills/reelreader/SKILL.md) is written to the open Agent Skills
 * form: a folder named for the skill with a SKILL.md whose front matter holds
 * a name and a description, and anything else it needs beside it. Claude Code,
 * Codex and Antigravity all read that form, so nothing here rewrites the
 * skill for one agent: each gets the same folder, byte for byte, with the
 * shipped modules copied into a `scripts/` folder inside it (as the skill zip
 * for the Claude apps does, scripts/skillzip.mjs), so `node scripts/watch.mjs`
 * run from the installed folder finds everything it imports, with or without
 * npm on that machine. One source, many places; the test
 * (scripts/watchinstalltest.mjs) holds each installed SKILL.md equal to the
 * source's.
 *
 * Where each agent looks, as its own pages said on 2026-11-28:
 *
 *   - Codex reads skills from `~/.agents/skills/` for the user and from
 *     `.agents/skills/` in the working folder and each folder above it up to
 *     the repository's root. Its older `~/.codex/skills/` is deprecated.
 *   - Antigravity reads `.agents/skills/` in the workspace (the same folder
 *     as Codex, so one project install serves both). Its global folder sits
 *     inside its own config folder, which this file does not write into by
 *     hand: its CLI, `agy`, installs a plugin from a local folder
 *     (`agy plugin install <folder>`), and a plugin's `skills/` are loaded
 *     like global skills. So the user-wide Antigravity install builds a small
 *     plugin folder (a manifest and the skill) and hands it to `agy`, which
 *     puts it where Antigravity wants it and owns that place. With no `agy`
 *     on the PATH the install says how to add the plugin from the repository
 *     instead, or to install into the project.
 *   - Claude Code reads `~/.claude/skills/` and `.claude/skills/`. The
 *     plugin (`/plugin install reelreader@reelreader`) is the better route
 *     there, since it brings the helper agent and the command too, so Claude
 *     Code is installed only when asked for by name.
 *
 * Every folder this writes carries `.reelreader.json` (the version, the
 * agent, user or project), and that file is what `update` looks for: it
 * rewrites every reelreader folder it finds in the places above with this
 * copy's version, and never touches a folder without one. `install` will not
 * write over a folder named reelreader that lacks it (someone's own skill of
 * that name) unless given `--force`. A write takes the old folder away first,
 * so a file a newer version dropped does not linger beside the new ones.
 *
 * `update` and `--version` also ask npm for the latest version (one request,
 * three seconds at most, and silent when offline or when
 * REELREADER_NO_UPDATE_CHECK is set): an update run from an old copy would
 * only write the old copy again, so it says to run it as
 * `npx reelreader@latest update`, which installs the newest.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runBin, whichBin } from './watchtools.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = 'https://github.com/jstevoh/reelreader';
export const STAMP = '.reelreader.json';
// The plugin icon (a film strip with a slit-scan and two cuts), shared by every plugin.
export const ICON = '.claude-plugin/icon.png';
export const AGENTS = ['codex', 'antigravity', 'claude'];

// One line for the plugin pages, short enough for a marketplace card (160
// characters is Antigravity's limit for one).
export const SHORT = 'Read how any video looks and moves: contact sheets, a slit-scan timeline, a shot list, and numbers for motion, colour, light, cuts and sound.';

/**
 * What this copy of reelreader is installed from. Run from the package (npm,
 * a clone, a plugin install of the repository) the skill is skills/reelreader
 * and the modules are package.json's `files`; run from a skill folder this
 * wrote, or the unzipped skill zip, the folder is the skill and its own
 * `scripts/` are the modules, and the version is in its stamp.
 */
export function source(root = ROOT) {
  const pkgFile = path.join(root, 'package.json');
  if (fs.existsSync(path.join(root, 'skills', 'reelreader', 'SKILL.md')) && fs.existsSync(pkgFile)) {
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    return { root, skill: path.join(root, 'skills', 'reelreader'), version: pkg.version,
      modules: pkg.files.filter(f => f.startsWith('scripts/')).map(f => path.join(root, f)), licence: path.join(root, 'LICENSE') };
  }
  if (fs.existsSync(path.join(root, 'SKILL.md'))) {
    let version = '0.0.0';
    try { version = JSON.parse(fs.readFileSync(path.join(root, STAMP), 'utf8')).version ?? version; } catch { /* the zip of an old release has no stamp */ }
    const dir = path.join(root, 'scripts');
    return { root, skill: root, version, licence: path.join(root, 'LICENSE'),
      modules: fs.readdirSync(dir).filter(f => f.endsWith('.mjs')).map(f => path.join(dir, f)) };
  }
  throw new Error(`no skill found at ${root}`);
}

/**
 * The skill folder, whole, at `dest`: the skill's files, every module in
 * `scripts/`, the licence and the stamp. The skill zip is this folder zipped.
 */
export function stageSkill(src, dest, stamp = {}) {
  if (path.resolve(src.skill) === path.resolve(dest)) throw new Error(`${dest} is the copy running now; run the update from another copy (npx reelreader@latest update)`);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src.skill, dest, { recursive: true, filter: f => path.basename(f) !== STAMP });
  fs.mkdirSync(path.join(dest, 'scripts'), { recursive: true });
  for (const m of src.modules) fs.copyFileSync(m, path.join(dest, 'scripts', path.basename(m)));
  if (fs.existsSync(src.licence)) fs.copyFileSync(src.licence, path.join(dest, 'LICENSE'));
  fs.writeFileSync(path.join(dest, STAMP), `${JSON.stringify({ name: 'reelreader', version: src.version, ...stamp }, null, 2)}\n`);
  return dest;
}

/**
 * The plugin files for Codex and Antigravity, made from package.json and the
 * Claude Code plugin's own file, so the three plugins cannot say different
 * versions or descriptions. scripts/agentfiles.mjs writes them into the
 * repository (where `codex plugin marketplace add` and `agy plugin install`
 * read them) and scripts/repotest.mjs (b) holds what is there equal to what
 * this returns. The Antigravity manifest is also what the user-wide install
 * hands to `agy`.
 */
export function agentManifests(pkg, claude) {
  const author = { name: claude.author.name, url: claude.author.url };
  const prompts = ['What is in this video, and how is it cut?', 'Compare these two takes and say what changed'];
  return {
    '.codex-plugin/plugin.json': {
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'reelreader', version: pkg.version, description: pkg.description,
      author, homepage: claude.homepage, repository: claude.repository, license: pkg.license, keywords: claude.keywords,
      skills: './skills/',
      interface: {
        displayName: 'reelreader', shortDescription: SHORT, longDescription: pkg.description,
        developerName: author.name, category: 'Productivity', capabilities: ['Read', 'Write'],
        defaultPrompt: prompts, websiteURL: author.url, logo: `./${ICON}`, composerIcon: `./${ICON}`,
      },
    },
    '.antigravity-plugin/plugin.json': {
      $schema: 'https://antigravity.google/schemas/v1/plugin.json',
      name: 'reelreader', displayName: 'reelreader', version: pkg.version, description: SHORT, logo: ICON,
      suggestedPrompts: prompts, author, homepage: claude.homepage, repository: claude.repository,
      license: pkg.license, keywords: claude.keywords,
    },
    '.agents/plugins/marketplace.json': {
      name: 'reelreader',
      interface: { displayName: 'reelreader' },
      plugins: [{
        name: 'reelreader', source: { source: 'local', path: './' },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity',
      }],
    },
  };
}
export const json = o => `${JSON.stringify(o, null, 2)}\n`;

// package.json and the Claude Code plugin's file when this copy is the
// package; from a skill folder (no package.json beside it), the same fields
// as the release wrote them.
function manifestSources(src) {
  try {
    return [JSON.parse(fs.readFileSync(path.join(src.root, 'package.json'), 'utf8')),
      JSON.parse(fs.readFileSync(path.join(src.root, '.claude-plugin', 'plugin.json'), 'utf8'))];
  } catch {
    return [{ version: src.version, description: SHORT, license: 'MIT' },
      { author: { name: 'OmniBrains', url: 'https://omnibrains.org' }, homepage: `${REPO}#readme`, repository: REPO, keywords: ['video', 'video-analysis', 'ffmpeg'] }];
  }
}

const cacheDir = (home, env = process.env) => path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'reelreader');

/** Where each agent's reelreader folder goes, user-wide or in a project. */
export function places(home, project, env = process.env) {
  return {
    codex: project ? path.join(project, '.agents', 'skills', 'reelreader') : path.join(home, '.agents', 'skills', 'reelreader'),
    // In a project, Antigravity reads the same folder Codex does. User-wide,
    // this is the plugin folder handed to agy, not where Antigravity keeps it.
    antigravity: project ? path.join(project, '.agents', 'skills', 'reelreader') : path.join(cacheDir(home, env), 'antigravity-plugin'),
    claude: project ? path.join(project, '.claude', 'skills', 'reelreader') : path.join(home, '.claude', 'skills', 'reelreader'),
  };
}

// On PATH as the shell sees it, on any system (`where` on Windows: watchtools.mjs).
const onPath = (bin, env) => whichBin(bin, env) !== null;
const readStamp = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, STAMP), 'utf8')); } catch { return null; } };

/**
 * One agent's install. Returns a line to print, or throws. `agy` is run with
 * the environment given, so a test can put a stand-in first on the PATH.
 */
export function installOne(agent, { src = source(), home = os.homedir(), project = null, force = false, env = process.env } = {}) {
  const where = places(home, project, env)[agent];
  if (agent === 'antigravity' && !project) {
    if (!onPath('agy', env)) {
      throw new Error(`Antigravity's command line, agy, is not on the PATH. Add the plugin from the repository with \`agy plugin install ${REPO}\`, or install into a project with \`reelreader install --agent antigravity --project\` (its .agents/skills folder)`);
    }
    fs.rmSync(where, { recursive: true, force: true });
    stageSkill(src, path.join(where, 'skills', 'reelreader'), { agent, scope: 'user' });
    const manifest = agentManifests(...manifestSources(src))['.antigravity-plugin/plugin.json'];
    fs.mkdirSync(path.join(where, '.antigravity-plugin'), { recursive: true });
    fs.writeFileSync(path.join(where, '.antigravity-plugin', 'plugin.json'), json(manifest));
    if (fs.existsSync(src.licence)) fs.copyFileSync(src.licence, path.join(where, 'LICENSE'));
    const icon = path.join(src.root, ICON);
    if (fs.existsSync(icon)) { fs.mkdirSync(path.join(where, path.dirname(ICON)), { recursive: true }); fs.copyFileSync(icon, path.join(where, ICON)); }
    else delete manifest.logo;
    const r = runBin(whichBin('agy', env), ['plugin', 'install', where], { encoding: 'utf8', env });
    if (r.status !== 0) throw new Error(`agy plugin install ${where} failed: ${(r.stderr || r.stdout || '').trim().slice(0, 400)}`);
    return `antigravity: reelreader ${src.version} installed as a plugin by agy (from ${where})`;
  }
  const stamp = readStamp(where);
  if (fs.existsSync(where) && !stamp && !force) throw new Error(`${where} holds a skill reelreader did not put there; pass --force to replace it`);
  stageSkill(src, where, { agent, scope: project ? 'project' : 'user' });
  const was = stamp?.version && stamp.version !== src.version ? ` (was ${stamp.version})` : '';
  return `${agent}: reelreader ${src.version} at ${where}${was}`;
}

/**
 * Every reelreader folder this machine holds where an install puts one, for
 * the user and for the project folder given: [{ agent, scope, dir, version }].
 */
export function findInstalls({ home = os.homedir(), project = process.cwd(), env = process.env } = {}) {
  const found = [], seen = new Set();
  for (const [scope, p] of [['user', null], ['project', project]]) {
    for (const [agent, dir] of Object.entries(places(home, p, env))) {
      const stampDir = agent === 'antigravity' && scope === 'user' ? path.join(dir, 'skills', 'reelreader') : dir;
      const st = readStamp(stampDir);
      if (!st || seen.has(stampDir)) continue;
      seen.add(stampDir);
      found.push({ agent: st.agent && AGENTS.includes(st.agent) ? st.agent : agent, scope, dir: stampDir, version: st.version });
    }
  }
  return found;
}

/** -1, 0 or 1, for two x.y.z versions. */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  return 0;
}

/** npm's latest version of reelreader, or null when it cannot be asked. */
export async function latestVersion(env = process.env) {
  if (env.REELREADER_NO_UPDATE_CHECK) return null;
  try {
    const r = await fetch('https://registry.npmjs.org/reelreader/latest', { signal: AbortSignal.timeout(3000) });
    return r.ok ? (await r.json()).version ?? null : null;
  } catch { return null; }
}

const USAGE = `reelreader install [--agent codex|antigravity|claude|all] [--project [DIR]] [--force]
reelreader update     rewrite every installed copy with this version (run it as npx reelreader@latest update)
reelreader --version`;

/**
 * The command. `args` starts with the verb. Returns the exit code; prints as
 * it goes. With no --agent, install picks the agents this machine has (a
 * ~/.codex folder or a codex command for Codex, an agy command for
 * Antigravity) and, when it finds neither, writes the shared ~/.agents/skills
 * folder, which Codex reads and other agents increasingly do.
 */
export async function command(args, { src, home = os.homedir(), cwd = process.cwd(), env = process.env, log = console.log, err = console.error } = {}) {
  let s;
  try { s = src ?? source(); } catch (e) { err(`reelreader: ${e.message}`); return 2; }
  const verb = args[0];
  const tell = async () => {
    const latest = await latestVersion(env);
    if (latest && compareVersions(s.version, latest) < 0) log(`reelreader ${latest} is out; this is ${s.version}. Run \`npx reelreader@latest update\` to put ${latest} everywhere.`);
  };
  if (verb === '--version' || verb === '-v') { log(s.version); await tell(); return 0; }
  if (verb === 'update') {
    const all = findInstalls({ home, project: cwd, env });
    if (!all.length) { log('reelreader: no installed copy found (nothing in ~/.agents/skills, ~/.claude/skills, the agy plugin folder, or this project). Run `npx reelreader install`.'); await tell(); return 0; }
    let bad = 0;
    for (const i of all) {
      try { log(installOne(i.agent, { src: s, home, project: i.scope === 'project' ? cwd : null, env })); } catch (e) { bad++; err(`${i.agent}: ${e.message}`); }
    }
    log('Plugins update themselves from the repository: `/plugin marketplace update reelreader` in Claude Code, `codex plugin marketplace upgrade reelreader`, and `agy plugin install ' + REPO + '` again for Antigravity.');
    await tell();
    return bad ? 1 : 0;
  }
  if (verb !== 'install') { err(USAGE); return 2; }
  let agents = null, project = null, force = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === '--agent') {
      const v = args[++i];
      if (v === 'all') agents = [...AGENTS];
      else if (v && v.split(',').every(x => AGENTS.includes(x))) agents = v.split(',');
      else { err(`--agent wants one of ${AGENTS.join(', ')} or all\n${USAGE}`); return 2; }
    } else if (a === '--project') project = args[i + 1] && !args[i + 1].startsWith('--') ? path.resolve(cwd, args[++i]) : cwd;
    else if (a === '--force') force = true;
    else if (a === '--help' || a === '-h') { log(USAGE); return 0; }
    else { err(`unexpected argument ${a}\n${USAGE}`); return 2; }
  }
  if (!agents) {
    agents = [];
    if (fs.existsSync(path.join(home, '.codex')) || onPath('codex', env)) agents.push('codex');
    if (onPath('agy', env)) agents.push('antigravity');
    if (!agents.length) { agents.push('codex'); log(`No Codex or Antigravity found; writing the shared skills folder (${places(home, project, env).codex}). Name one with --agent.`); }
  }
  // Codex and Antigravity share a project's folder: write it once.
  if (project && agents.includes('codex') && agents.includes('antigravity')) agents = agents.filter(a => a !== 'antigravity');
  let bad = 0;
  for (const a of agents) {
    try { log(installOne(a, { src: s, home, project, force, env })); } catch (e) { bad++; err(`${a}: ${e.message}`); }
  }
  if (!bad) log('Start a new session (or `/skills reload` in Antigravity) for the agent to see it. It needs Node 20+ and ffmpeg; `reelreader update` later keeps it current.');
  return bad ? 1 : 0;
}
