#!/usr/bin/env node
/**
 * reelreader finds its programs on macOS, Linux and Windows alike (PLAN 47p-6d).
 *
 *   node scripts/watchtoolstest.mjs
 *
 * scripts/watchtools.mjs is where the systems differ: how a name on PATH
 * becomes a path (`command -v` or `where`), which Python runs a module
 * (`python3`, or `python` and `py` on Windows), and what the install line
 * says. CI runs this on Linux and on Windows, so each answer below is held on
 * both. Known answers:
 *
 *   (a) node, which is running this, is found on PATH as an absolute path
 *       that exists (on Windows that means PATHEXT was tried: the file is
 *       node.exe, the name asked for is node);
 *   (b) a name nothing has is null, not a bare word, and so is an absolute
 *       path that does not exist; one that does is handed back as it is;
 *   (c) on PATH as a shell would see it: with PATH emptied, node is not found;
 *   (d) the Python found, if any, runs code and prints 6 × 7; on CI (Linux
 *       and Windows runners both have Python) one must be found, and on
 *       Windows it is not `python3`, the Store's stand-in a runner may hold;
 *   (e) the install line names winget on Windows and brew elsewhere;
 *   (f) a module is the one node was handed when the two paths name one
 *       file: this file is, from its own URL, and from a folder with a space
 *       in its name (a copy run there); another file is not; with no argv it
 *       is not; on Windows, the same path with its letters' case changed is.
 *
 * Mutants (each tried, 2026-11-28, and each turned this red on Linux): whichBin
 * answering the bare name when the lookup fails (b), whichBin ignoring the env
 * it is handed (c), findPython trying only `py` (d, with CI
 * set, as it is on GitHub's runners). A second or two.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { INSTALL, WINDOWS, cmdLine, findPython, isMainModule, whichBin } from './watchtools.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

const node = whichBin('node');
check('(a) node is found on PATH as an absolute path that exists',
  !!node && path.isAbsolute(node) && fs.existsSync(node) && /^node(\.exe)?$/i.test(path.basename(node)), String(node));

const missing = path.join(path.dirname(process.execPath), 'no-such-reelreader-tool');
check('(b) a name nothing has is null, and so is a path that does not exist; one that does comes back',
  whichBin('no-such-reelreader-tool') === null && whichBin(missing) === null && whichBin(process.execPath) === process.execPath && whichBin('') === null);

const emptied = { ...process.env, PATH: '', Path: '' };
check('(c) with PATH emptied, node is not found', whichBin('node', emptied) === null);

const py = findPython();
const said = py ? (spawnSync(py, ['-c', 'print(6*7)'], { encoding: 'utf8' }).stdout ?? '').trim() : '';
check('(d) the Python found runs code (and on CI one is found; on Windows it is not python3)',
  (py ? said === '42' : !process.env.CI) && !(WINDOWS && py === 'python3' && process.env.CI), `${py ?? 'none'} said ${said || 'nothing'}`);

check('(e) the install line names this system\'s installer', WINDOWS ? /winget/.test(INSTALL) && !/brew/.test(INSTALL) : /brew/.test(INSTALL), INSTALL);

const me = fileURLToPath(import.meta.url);
const spaced = fs.mkdtempSync(path.join(os.tmpdir(), 'reel tools '));
const copy = path.join(spaced, 'a copy.mjs');
fs.writeFileSync(copy, '');
const flip = p => p.replace(/[a-z]/gi, c => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
check('(f) a module is the file node was handed when both name one file, and only then',
  isMainModule(import.meta.url) && isMainModule(pathToFileURL(copy).href, copy) && !isMainModule(pathToFileURL(copy).href, me)
    && !isMainModule(import.meta.url, '') && (!WINDOWS || isMainModule(import.meta.url, flip(me))),
  `${me}; ${copy}`);
fs.rmSync(spaced, { recursive: true, force: true });

// A cmd.exe line (runBin's .cmd and .bat, repotest's npm on Windows): a space or & is quoted,
// and a word quoting cannot make safe there (" % or a line break) is refused, on any system.
const refuses = w => { try { cmdLine(['npm', w]); return false; } catch { return true; } };
check('(f) cmd.exe line: spaces and & quoted, a bare word bare; " % and a line break refused',
  cmdLine(['npm.cmd', 'pack', 'C:\\a b\\x&y']) === 'npm.cmd pack "C:\\a b\\x&y"' && ['a"&calc', '%PATH%', 'a\nb'].every(refuses) && !refuses('plain'),
  cmdLine(['npm.cmd', 'pack', 'C:\\a b\\x&y']));

console.log(`\n${total - failed}/${total} ${failed ? 'FAIL' : 'ok'}`);
process.exit(failed ? 1 : 0);
