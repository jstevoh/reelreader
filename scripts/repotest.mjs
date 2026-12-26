#!/usr/bin/env node
/**
 * `node scripts/repotest.mjs`: what this repository ships is whole, runs, and
 * says nothing a public repository must not.
 *
 * Until 0.2.0 this repository was a build: the project reelreader grew in made
 * it from its own source with a pack script, and that project's test of the
 * build held these points. Now this repository is where reelreader is made, so
 * the same points are held here, on the repository itself, on every pull
 * request. The ways a release goes wrong quietly are a module left out of
 * package.json's `files` (the package installs, then the first watch dies on an
 * import), a test shipped to npm or a test that never runs, a version that
 * differs between the package and the plugin, a skill the plugin cannot find, a
 * command that does nothing under npx because watch.mjs does not think it was
 * the file node was handed, and a line that should never be public: a home or
 * machine folder, an email address, a model's name. Each has a check below, and
 * the ones that could pass by measuring nothing are shown failing on a copy
 * made wrong on purpose. The copy runs from folders with a space in their
 * names, where a URL's path and a file's path differ.
 *
 *   (a) every relative import of every shipped module, test and the bin
 *       resolves; `files` lists every module in scripts/ and no test (bar one a
 *       module imports), and every other test is in `npm test`;
 *   (b) one version in package.json, plugin.json and marketplace.json; the
 *       plugin finds its skill, its agent and its command; the directory
 *       edition (directory/) matches them and holds only text and pictures; the
 *       Codex and Antigravity plugin files are what scripts/agentfiles.mjs makes
 *       from those (so they carry the same version), shown failing on a copy
 *       whose version was raised without making them again;
 *   (c) the scan reads 30 files or more and finds nothing, and reports a line
 *       planted in a module, a test, the skill and the agent at its place;
 *   (d) `npm pack --dry-run` packs the bin, every module and the skill, and no
 *       test, no clip of the test set and no demo;
 *   (e) the command runs as npx runs it, through a link in a bin folder: a
 *       watch of the test set's animated short finds its seven cuts and reads
 *       it as general footage;
 *       A module run under another file name, as inside a bundle, does not
 *       start its command line.
 *   (f) the skill zip (scripts/skillzip.mjs, what the release uploads) holds
 *       SKILL.md and every module beside it, and a watch run from the unzipped
 *       folder starts;
 *   (g) the release publishes to npm by trusted publishing: release.yml asks
 *       for an OIDC token, updates npm to 11.5.1+, publishes with provenance,
 *       and names no secret (a copy with the old token line put back fails);
 *       and with reuse_ci it waits out a queue of any length, stops at the
 *       first red job, and does not wait for a run that never started (R-250);
 *   (h) CI runs all of `npm test`: the parts scripts/testparts.mjs deals out
 *       hold each command of `npm test` exactly once, for any count of parts,
 *       and test.yml runs every part of its count on Linux, Windows and macOS (a
 *       test.yml that drops a part, and a dealer that drops a command, fail).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { skillZip } from './skillzip.mjs';
import { agentFiles } from './agentfiles.mjs';
import { cmdLine, isMainModule } from './watchtools.mjs';
import { commands, parts } from './testparts.mjs';
import { ciWait } from './releasewait.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Tools for working on reelreader that a user never runs: kept out of the
// package without being tests.
export const DEV = ['skillzip.mjs', 'repotest.mjs', 'agentfiles.mjs', 'hfdataset.mjs', 'testparts.mjs', 'releasewait.mjs', 'macrunner.mjs', 'loadclock.mjs'];
const isTest = f => /test\.mjs$/.test(f);

// What no shipped text may hold. Two kinds of line are let through, both in
// tests: a regex literal in a list like the one below, and the line that plants
// what the scan must catch (reelsettest keeps one).
export const BANNED = [
  [/\/Users\/[a-z]|\/home\/[a-z]|\/root\/|\/mnt\/[a-z]|\b[a-z]:\\{1,2}Users\\{1,2}[a-z]/i, 'a home or machine folder'],
  [/[A-Za-z0-9._%+-]+@(?!anthropic\.com)[A-Za-z0-9.-]+\.[a-z]{2,}/, 'an address'],
  [/\b(opus|sonnet|haiku|fable|gpt-?\d|gemini|hydrogen|carbon)(?![a-z])/i, 'a model'],
  [/(?<![A-Za-z0-9+/_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9+/_-])|\bsk-(ant-)?[A-Za-z0-9_-]{32,}|\br8_[A-Za-z0-9]{30,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a key'],
  [/https?:\/\/[^\s'"`]*\.(workers\.dev|cloudfunctions\.net|run\.app|vercel\.app|netlify\.app|herokuapp\.com)|https?:\/\/[^\s'"`]*(omnibrains\.org|chromaglass\.art)\/(api|proxy|v\d)\b/i, 'a hosted proxy'],
];
// Why the last two: the owner's rule (2026-11-29) is that reelreader never
// pays for anyone's reads. Every paid or cloud describer runs on the user's
// own key or account, read from their environment or their own config; the
// repository ships no key of ours and no endpoint of ours that would call a
// provider for them. A key in any text file, or a URL to a function host or
// to our own sites' api paths, fails the build.
// "libopus" and "the Opus ones" are the sound codec, not a model.
const CODEC = /libopus|Opus ones/g;
const PATTERN_LINE = /^\s*\[\/.*\/[a-z]*,\s*['"][^'"]+['"]\],?\s*$|^const PLANTED = /;
export const scanText = (name, src, { test = false } = {}) => {
  const hits = [];
  src.split('\n').forEach((line, i) => {
    if (test && PATTERN_LINE.test(line)) return;
    const l = line.replace(CODEC, '');
    for (const [re, what] of BANNED) if (re.test(l)) hits.push(`${name}:${i + 1} ${what}`);
  });
  return hits;
};
const SKIP = new Set(['.git', 'node_modules', 'dist']);
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (SKIP.has(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const TEXT = /\.(md|json|mjs|js|yml|txt|html|csv)$|(^|[\\/])(LICENSE|\.gitignore|\.npmignore|\.gitattributes)$/;
// Every text file, the demo's too (its page with the pictures inside it taken
// out, since a data: URI is base64, not words). Returns the hits and how many
// files it read, so a scan that read nothing cannot pass as clean.
export function scan(root) {
  const files = walk(root).filter(f => TEXT.test(f));
  const hits = files.flatMap(f => {
    const src = fs.readFileSync(f, 'utf8').replace(/data:[a-z/+-]+;base64,[A-Za-z0-9+/=]+/g, 'data:');
    return scanText(path.relative(root, f), src, { test: isTest(path.basename(f)) });
  });
  return Object.assign(hits, { files: files.length });
}

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const run = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 }); return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` }; };
// A .cmd on Windows (npm, and the shim npm writes for a package's bin) runs
// only through cmd.exe: Node refuses to start one without a shell (since the
// fix for CVE-2024-27980). So it gets one, with a word quoted only when it
// must be (the folders here have spaces in their names on purpose): a batch
// file started by a quoted name without its extension, `"npm"`, finds its own
// folder (%~dp0) wrong, and npm.cmd then looks for npm-cli.js in the working
// folder (MODULE_NOT_FOUND, the first Windows run of this check).
const WIN = process.platform === 'win32';
const runCmd = (cmd, args, cwd) => {
  if (!WIN) return run(cmd, args, cwd);
  const r = spawnSync(cmdLine([cmd, ...args]), { cwd, encoding: 'utf8', maxBuffer: 1 << 28, shell: true, windowsHide: true });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
// A path as the repository writes it, with forward slashes, on any system.
const posix = p => p.split(path.sep).join('/');

const isMain = isMainModule(import.meta.url);
if (isMain) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'repotest-'));
  const out = path.join(tmp, 'reel reader');
  try {
    fs.cpSync(ROOT, out, { recursive: true, filter: src => !SKIP.has(path.basename(src)) });
    const pkg = JSON.parse(fs.readFileSync(path.join(out, 'package.json'), 'utf8'));
    const listed = new Set(pkg.files);
    const mods = pkg.files.filter(f => f.startsWith('scripts/')).map(f => path.basename(f));
    const onDisk = fs.readdirSync(path.join(out, 'scripts')).filter(f => f.endsWith('.mjs'));

    // (a) imports, the files list, and every test run.
    const resolves = file => [...fs.readFileSync(path.join(out, file), 'utf8').matchAll(/(?:from|import\()\s*['"`](\.\.?\/[^'"`]+)['"`]/g)]
      .map(m => m[1]).filter(rel => !fs.existsSync(path.join(out, path.dirname(file), rel)));
    const js = [...onDisk.map(f => path.join('scripts', f)), path.join('bin', 'reelreader.mjs')];
    const broken = js.flatMap(f => resolves(f).map(r => `${f} -> ${r}`));
    check('(a) every relative import of every module, test and the bin resolves', mods.length >= 15 && !broken.length, `${js.length} files; ${broken.join(', ')}`);
    const unlisted = onDisk.filter(f => !isTest(f) && !DEV.includes(f) && !listed.has(`scripts/${f}`));
    const missing = pkg.files.filter(f => !fs.existsSync(path.join(out, f)));
    const importedTests = new Set(mods.flatMap(m => [...fs.readFileSync(path.join(out, 'scripts', m), 'utf8').matchAll(/(?:from|import\()\s*['"`]\.\/([a-z]+test\.mjs)['"`]/g)].map(x => x[1])));
    const packedTests = mods.filter(m => isTest(m) && !importedTests.has(m));
    const unrun = onDisk.filter(f => isTest(f) && !importedTests.has(f) && !pkg.scripts.test.includes(`scripts/${f}`));
    check('(a) files lists every module and no test, every entry exists, and every test runs in npm test',
      !unlisted.length && !missing.length && !packedTests.length && !unrun.length && !DEV.some(f => listed.has(`scripts/${f}`)),
      `${onDisk.length} scripts; unlisted ${unlisted.join(',')}; missing ${missing.join(',')}; tests packed ${packedTests.join(',')}; tests not run ${unrun.join(',')}`);
    // Shown to fail: watchreadtest.mjs (imported by watch.mjs) taken out.
    const gone = path.join(out, 'scripts', 'watchreadtest.mjs');
    const keep = fs.readFileSync(gone);
    fs.rmSync(gone);
    check('(a) a module watch.mjs imports, taken out, is caught', resolves(path.join('scripts', 'watch.mjs')).includes('./watchreadtest.mjs'));
    fs.writeFileSync(gone, keep);

    // (b) one version; the plugin's parts where a plugin looks.
    const plugin = JSON.parse(fs.readFileSync(path.join(out, '.claude-plugin', 'plugin.json'), 'utf8'));
    const market = JSON.parse(fs.readFileSync(path.join(out, '.claude-plugin', 'marketplace.json'), 'utf8'));
    const versions = [pkg.version, plugin.version, market.metadata?.version, ...market.plugins.map(p => p.version)];
    check('(b) one version in package.json, plugin.json and marketplace.json', /^\d+\.\d+\.\d+$/.test(pkg.version) && new Set(versions).size === 1, versions.join(', '));
    const skillMd = fs.readFileSync(path.join(out, 'skills', 'reelreader', 'SKILL.md'), 'utf8');
    check('(b) the plugin finds its skill named reelreader, led by "Analyse any video link or file", its agent and its command',
      /^---\nname: reelreader\ndescription: Analyse any video link or file/.test(skillMd)
        && fs.existsSync(path.join(out, 'agents', 'video-watcher.md')) && fs.existsSync(path.join(out, 'commands', 'reelreader.md'))
        && plugin.name === 'reelreader' && market.plugins[0]?.source === './');
    const made = agentFiles(out);
    const stale = made.filter(f => f.want !== f.have).map(f => f.file);
    check('(b) the Codex and Antigravity plugin files are what scripts/agentfiles.mjs makes (run it after raising the version)',
      made.length === 3 && !stale.length, stale.join(', '));
    const pkgSrc = fs.readFileSync(path.join(out, 'package.json'), 'utf8');
    fs.writeFileSync(path.join(out, 'package.json'), pkgSrc.replace(`"version": "${pkg.version}"`, '"version": "9.9.9"'));
    check('(b) a version raised without making them again is caught', agentFiles(out).filter(f => f.want !== f.have).map(f => f.file).join() === '.codex-plugin/plugin.json,.antigravity-plugin/plugin.json');
    fs.writeFileSync(path.join(out, 'package.json'), pkgSrc);
    // The directory edition (directory/, PLAN 47p-6c): Anthropic's plugin
    // directory takes from an organization it has not verified only text and
    // pictures (Markdown, JSON, YAML, PNG and the like), no scripts, no bin/
    // and no CLAUDE.md, so the listing is the skill, the agent and a command
    // that calls the npm package. It must say what the plugin says: the same
    // version, the same skill and agent byte for byte, and nothing in it the
    // directory refuses. Each file is compared, so an empty folder fails.
    const DIR = path.join(out, 'directory');
    const dirPlugin = JSON.parse(fs.readFileSync(path.join(DIR, '.claude-plugin', 'plugin.json'), 'utf8'));
    const same = ['SKILL.md', 'watch-words.md', 'example.md', 'evals.md', 'testset/README.md', 'testset/answers.json', 'testset/general-film-critique.md']
      .map(f => [path.join('skills', 'reelreader', f), path.join('skills', 'reelreader', f)]).concat([[path.join('agents', 'video-watcher.md'), path.join('agents', 'video-watcher.md')]]);
    const drift = same.filter(([a, b]) => !fs.existsSync(path.join(DIR, b)) || !fs.readFileSync(path.join(out, a)).equals(fs.readFileSync(path.join(DIR, b)))).map(([, b]) => b);
    const refused = walk(DIR).map(f => posix(path.relative(DIR, f))).filter(f => !/\.(md|json|ya?ml|png|jpe?g|gif|webp)$|^LICENSE$/.test(f) || /(^|\/)(claude|agents)\.md$/i.test(f) || f.startsWith('bin'));
    check('(b) the directory edition has this version, the plugin\'s skill and agent unchanged, and only text and pictures',
      dirPlugin.name === 'reelreader' && dirPlugin.version === pkg.version && !drift.length && !refused.length && fs.existsSync(path.join(DIR, 'commands', 'reelreader.md')),
      `version ${dirPlugin.version}; differs ${drift.join(',')}; refused ${refused.join(',')}`);
    const changelog = fs.readFileSync(path.join(out, 'CHANGELOG.md'), 'utf8');
    check('(b) the changelog has a section for this version (the release notes come from it)', changelog.includes(`\n## ${pkg.version} `));

    // (g) npm by OIDC only: a stored npm token would be a long-lived key to the
    // package, and npm stops honouring such tokens' 2FA bypass anyway.
    const oidcOnly = y => /\n\s+id-token: write\n/.test(y) && /npm install -g npm@\^11\.(5\.[1-9]|[6-9]|\d{2})/.test(y)
      && /npm publish --provenance/.test(y) && !/secrets\.|NODE_AUTH_TOKEN/.test(y);
    const releaseYml = fs.readFileSync(path.join(out, '.github', 'workflows', 'release.yml'), 'utf8');
    check('(g) release.yml publishes to npm by OIDC with provenance and names no secret', oidcOnly(releaseYml));
    check('(g) the old token line put back is caught',
      !oidcOnly(releaseYml.replace('        run: |\n          npm install', '        env:\n          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}\n        run: |\n          npm install')));

    // (g) The wait on main's own CI run, GitHub played by a list of answers a
    // half minute apart, so hours pass in no time.
    {
      const play = async at => { let t = 0; const r = await ciWait({ repo: 'o/r', sha: 'abc', now: () => t, sleep: async ms => { t += ms; }, api: async p => { const a = at(t / 60_000); if (a instanceof Error) throw a; return /\/jobs/.test(p) ? { jobs: a.jobs ?? [] } : { workflow_runs: a.status ? [{ id: 1, html_url: 'u', ...a }] : [] }; } }); return { ...r, min: t / 60_000 }; };
      const done = conclusion => ({ status: 'completed', conclusion });
      const long = await play(m => (m < 100 ? { status: 'queued' } : m < 130 ? { status: 'in_progress', jobs: [{ name: 'part 1', conclusion: 'success' }, { name: 'part 2', conclusion: null }] } : done('success')));
      check('(g) reuse_ci: a run queued for 100 minutes and running for 30 is waited for (45 minutes used to be the end)', long.ok && long.min === 130, `${long.min} min: ${long.line}`);
      const red = await play(m => (m < 20 ? { status: 'in_progress', jobs: m < 5 ? [] : [{ name: 'part 3', conclusion: 'failure' }] } : done('failure')));
      const over = await play(() => done('cancelled'));
      check('(g) …a failed job ends it at once, and so does a run that ended any way but well', !red.ok && red.min === 5 && /part 3/.test(red.line) && !over.ok && over.min === 0 && /cancelled/.test(over.line), `${red.min} min: ${red.line}; ${over.line}`);
      const none = await play(() => ({})), deaf = await play(m => (m > 2 && m < 8 ? new Error('HTTP 502') : m < 60 ? { status: 'queued' } : done('success'))), lost = await play(() => ({ status: 'queued' }));
      check('(g) …no run at all ends it in ten minutes, GitHub not answering for six does not, and a lost run ends it before the job\'s six hours do', !none.ok && none.min === 10 && deaf.ok && !lost.ok && lost.min === 300, `${none.min}, ${deaf.min}, ${lost.min} min`);
      check('(g) …and release.yml is what runs it', /if: \$\{\{ inputs\.reuse_ci \}\}[\s\S]{0,120}run: node scripts\/releasewait\.mjs\n/.test(releaseYml) && /actions: read/.test(releaseYml));
    }
    // (h) CI in parts runs what npm test runs, no more and no less. The
    // dealer reads npm test itself; what could still go wrong is a part
    // that loses or repeats a command, or test.yml running fewer parts than
    // it deals (a part left out of a matrix is a quarter of the tests never
    // run, with every job green).
    const whole = commands(pkg.scripts.test);
    const exact = (n, deal = parts) => { const got = deal(n, whole).flat(); return got.length === whole.length && whole.every(c => got.filter(g => g === c).length === 1); };
    check('(h) the parts hold each command of npm test exactly once, for 1 to 8 parts', whole.length >= 15 && [1, 2, 3, 4, 5, 6, 7, 8].every(n => exact(n)), `${whole.length} commands`);
    check('(h) a dealer that drops a command is caught', !exact(4, (n, l) => parts(n, l).map((p, k) => k ? p : p.slice(1))));
    const partsRun = y => {
      const jobs = y.split(/\n  (?=[a-z-]+:\n)/).filter(j => /testparts\.mjs \$\{\{ matrix\.part \}\}\/(\d+)/.test(j));
      return jobs.length >= 2 && jobs.every(j => {
        const n = Number(/testparts\.mjs \$\{\{ matrix\.part \}\}\/(\d+)/.exec(j)[1]);
        const m = /\n\s+part: \[([\d, ]+)\]/.exec(j);
        return m && m[1].split(',').map(Number).join() === Array.from({ length: n }, (_, k) => k + 1).join();
      }) && /\n  test:\n[\s\S]*testparts/.test(y) && /\n  test-windows:\n[\s\S]*testparts/.test(y) && jobs.some(j => j.startsWith('test-macos:') && /\n    runs-on: macos-/.test(j)) && !/npm test\n/.test(y.replace(/^#.*$/gm, ''));
    };
    const testYml = fs.readFileSync(path.join(out, '.github', 'workflows', 'test.yml'), 'utf8');
    check('(h) test.yml runs every part of its count on Linux, Windows and macOS', partsRun(testYml));
    check('(h) a test.yml that drops a part is caught', !partsRun(testYml.replace('part: [1, 2, 3, 4]', 'part: [1, 2, 3]')));
    check('(h) …and so is one that drops a macOS part, or macOS', !partsRun(testYml.replace('part: [1, 2, 3]\n', 'part: [1, 2]\n')) && !partsRun(testYml.replace('runs-on: macos-latest', 'runs-on: ubuntu-latest')));

    // (c) the scan, over every text file in the repository.
    const hits = scan(out);
    check('(c) no home or machine folder, address, model name, key or hosted proxy, over 30 files or more', hits.files >= 30 && !hits.length, `${hits.files} files; ${hits.slice(0, 6).join('; ')}`);
    // Shown to fail: one line planted in a module, a test, the skill and the
    // agent, each reported at its place. The planted words are put together
    // here so this file's own text holds none of them.
    const plants = [[path.join('scripts', 'watch.mjs'), `// fetched to /ho${'me'}/someone/x`], [path.join('scripts', 'reelsettest.mjs'), `// written by Son${'net'} 4`],
      [path.join('skills', 'reelreader', 'example.md'), `mail someone${'@'}example.org`], [path.join('agents', 'video-watcher.md'), `see /Us${'ers'}/someone/films`],
      [path.join('scripts', 'watchbatch.mjs'), `// a folder like C:\\Us${'ers'}\\someone\\clips`],
      [path.join('scripts', 'watchconfig.mjs'), `const key = 'AI${'za'}${'Sy'.repeat(17)}x';`], [path.join('scripts', 'watchshotstest.mjs'), `// key sk-${'ant'}-${'a1'.repeat(20)}`],
      [path.join('scripts', 'watchquality.mjs'), `// fetch('https://reel-proxy.work${'ers'}.dev/describe')`], [path.join('skills', 'reelreader', 'example.md'), `post it to https://omnibrains.org/a${'pi'}/describe`]];
    const saved = plants.map(([f]) => [f, fs.readFileSync(path.join(out, f), 'utf8')]);
    for (const [f, line] of plants) fs.writeFileSync(path.join(out, f), `${fs.readFileSync(path.join(out, f), 'utf8')}\n${line}\n`);
    const planted = scan(out);
    const caught = plants.filter(([f, line]) => {
      const n = fs.readFileSync(path.join(out, f), 'utf8').split('\n').indexOf(line) + 1;
      return planted.some(h => h.startsWith(`${f}:${n} `));
    });
    check('(c) a line planted in a module, a test, the skill and the agent is each reported at its file and line', caught.length === plants.length, `${caught.length}/${plants.length}: ${planted.join('; ')}`);
    for (const [f, src] of saved) fs.writeFileSync(path.join(out, f), src);
    check('(c) the codec is not a model', !scanText('codec', "['-c:a', 'libopus'] and the Opus ones").length);

    // (d) what npm would pack.
    const packed = runCmd('npm', ['pack', '--dry-run', '--json'], out);
    let names = [];
    try { names = JSON.parse(packed.out.slice(packed.out.indexOf('['))).at(0).files.map(f => f.path); } catch { /* checked below */ }
    check('(d) npm packs the bin, every module, the skill, the plugin files and the licence',
      names.includes('bin/reelreader.mjs') && mods.every(m => names.includes(`scripts/${m}`)) && names.includes('skills/reelreader/SKILL.md')
        && names.includes('.claude-plugin/plugin.json') && names.includes('LICENSE') && names.includes('README.md'),
      `${names.length} files`);
    check('(d) and no test, no dev tool, no test clip and no demo',
      names.length > 0 && !names.some(n => (n.startsWith('scripts/') && (DEV.includes(path.basename(n)) || (isTest(n) && !importedTests.has(path.basename(n))))) || n.endsWith('.mp4') || n.startsWith('docs/')),
      names.filter(n => n.endsWith('.mp4') || n.startsWith('docs/')).slice(0, 4).join(', '));

    // (e) the command, through a link, the way npx and a global install run it.
    // Windows has no runnable link to a .mjs: npm writes a reelreader.cmd shim
    // that hands the file to node. So there the package is packed and
    // installed globally into a folder of its own, and the shim npm wrote is
    // what runs, the way a Windows user's `reelreader` and `npx reelreader` do.
    const binDir = path.join(tmp, 'b in');
    fs.mkdirSync(binDir);
    let reel = path.join(binDir, 'reelreader');
    if (WIN) {
      const tgz = runCmd('npm', ['pack', '--json', '--pack-destination', tmp], out);
      let tar = '';
      try { tar = path.join(tmp, JSON.parse(tgz.out.slice(tgz.out.indexOf('['))).at(0).filename); } catch { /* checked below */ }
      const inst = runCmd('npm', ['install', '--global', '--prefix', binDir, '--no-audit', '--no-fund', tar], tmp);
      reel = path.join(binDir, 'reelreader.cmd');
      check('(e) npm installs the packed package and writes its reelreader.cmd', inst.code === 0 && fs.existsSync(reel), inst.out.slice(-300));
    } else fs.symlinkSync(path.join(out, 'bin', 'reelreader.mjs'), reel);
    const clip = path.join(out, 'skills', 'reelreader', 'testset', 'general-film.mp4');
    const w = runCmd(reel, [clip, '--out', path.join(tmp, 'w'), '--no-report', '--quiet'], tmp);
    const sum = fs.existsSync(path.join(tmp, 'w', 'summary.md')) ? fs.readFileSync(path.join(tmp, 'w', 'summary.md'), 'utf8') : '';
    check('(e) `reelreader <clip>` through a bin link watches it: seven cuts, read as general footage',
      w.code === 0 && /cuts: 0:00\.7, 0:03\.8, 0:09\.5, 0:11\.3, 0:13\.5, 0:15\.6, 0:20\.0/.test(sum) && /Read as general footage/.test(sum),
      w.code === 0 ? sum.split('\n').find(l => l.startsWith('- cuts')) : w.out.slice(-300));
    const help = runCmd(reel, [], tmp);
    check('(e) with nothing to watch it prints help naming the command, not a run script',
      help.code === 2 && /reelreader <file or URL>/.test(help.out) && !/npm run/.test(help.out), help.out.split('\n')[2]);

    // A program that bundles a script importing reelreader runs these modules
    // inside one file whose own path is argv[1]: each module's command line must
    // start only under its own name (watchstructure.mjs did not, 0.2.0, and
    // exited 2 inside ChromaGlass's film run). Each copy below is the module
    // under another name, as a bundle is; none may print its usage line.
    const bundled = ['watch.mjs', 'watchstructure.mjs'].map(m => {
      const as = path.join(out, 'scripts', `bundle-of-${m}`);
      fs.copyFileSync(path.join(out, 'scripts', m), as);
      const r = run(process.execPath, [as], tmp);
      fs.rmSync(as);
      return `${m}:${r.code}${/usage|reelreader <file or URL>/i.test(r.out) ? ' usage' : ''}`;
    });
    check('(e) a module run inside a bundle (another file name) does not start its command line', bundled.every(b => /:0$/.test(b)), bundled.join(', '));

    // (f) the zip the release uploads.
    const { file } = skillZip(out);
    const unz = path.join(tmp, 'un zip');
    // Windows has no unzip; its bsdtar reads a zip.
    if (WIN) fs.mkdirSync(unz);
    const u = WIN ? run('tar', ['-x', '-f', file, '-C', unz], tmp) : run('unzip', ['-q', file, '-d', unz], tmp);
    const top = path.join(unz, 'reelreader');
    check('(f) the skill zip holds SKILL.md, the words guide, the test set and every module beside it',
      u.code === 0 && fs.existsSync(path.join(top, 'SKILL.md')) && fs.existsSync(path.join(top, 'watch-words.md'))
        && fs.existsSync(path.join(top, 'testset', 'answers.json')) && mods.every(m => fs.existsSync(path.join(top, 'scripts', m))),
      u.code === 0 ? `${(fs.statSync(file).size / 1e6).toFixed(1)} MB` : u.out);
    const zh = run(process.execPath, [path.join('scripts', 'watch.mjs')], top);
    check('(f) node scripts/watch.mjs runs from the unzipped skill folder', zh.code === 2 && /reelreader <file or URL>/.test(zh.out), zh.out.slice(0, 120));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n${total - failed}/${total} repo checks passed`);
  process.exit(failed ? 1 : 0);
}
