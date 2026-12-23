/**
 * Finding the programs reelreader runs (python, and any tool by name on
 * PATH) the same way on macOS, Linux and Windows (PLAN 47p-6d).
 *
 * Why a module of its own. Until 0.3.0 every caller asked `sh -c 'command -v
 * ffmpeg'` where a tool was, and ran `python3` for yt-dlp's and
 * imageio-ffmpeg's fallbacks. Native Windows has neither: there is no `sh`,
 * and Python installs as `python` (python.org's installer) or `py` (its
 * launcher); a `python3` there is, more often than not, the Microsoft Store's
 * stand-in, which prints an advert and exits 9009. So a Windows user with
 * ffmpeg and yt-dlp installed by winget got a merge that left the picture and
 * the sound as two files (yt-dlp handed no ffmpeg-location, PLAN 47w), and one
 * with only `pip install yt-dlp` was told yt-dlp was missing. These two
 * functions are the one place the difference lives, and watchtoolstest.mjs
 * holds them on every system CI runs (Linux and Windows).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WINDOWS = process.platform === 'win32';

/**
 * The absolute path of `bin` as the shell would find it on PATH, or null.
 * Windows: `where`, which also tries PATHEXT (ffmpeg finds ffmpeg.exe) and
 * prints every match, one a line, in PATH order, of which the first is the
 * one a command would run. Elsewhere: POSIX `command -v`, which prints a bare
 * word for a shell builtin or alias, so only an absolute answer counts.
 */
export function whichBin(bin, env = process.env) {
  if (!bin) return null;
  if (path.isAbsolute(bin)) return fs.existsSync(bin) ? bin : null;
  // `where` itself by its full path: the PATH it searches is the env's, which
  // a caller (a test's bare PATH) may have left without System32.
  const r = WINDOWS
    ? spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'where.exe'), [bin], { encoding: 'utf8', env, windowsHide: true })
    : spawnSync('sh', ['-c', 'command -v "$0"', bin], { encoding: 'utf8', env });
  const found = r.status === 0 ? (r.stdout ?? '').split(/\r?\n/).map(l => l.trim()).find(Boolean) ?? '' : '';
  return found && path.isAbsolute(found) && fs.existsSync(found) ? found : null;
}

/**
 * The Python to run modules with (`-m yt_dlp`, `import imageio_ffmpeg`), or
 * null. Windows tries `python`, then the `py` launcher, then `python3`;
 * elsewhere `python3` first, as macOS and most Linux name it, then `python`.
 * Each must answer `--version`, which the Store's stand-in does not.
 */
let PY_;
export function findPython() {
  if (PY_ !== undefined) return PY_;
  const names = WINDOWS ? ['python', 'py', 'python3'] : ['python3', 'python'];
  PY_ = names.find(p => spawnSync(p, ['--version'], { stdio: 'ignore', windowsHide: true }).status === 0) ?? null;
  return PY_;
}

/** yt-dlp as a command and its first arguments, or null: on PATH, then as a Python module. */
export function findYtDlp() {
  if (spawnSync('yt-dlp', ['--version'], { stdio: 'ignore', windowsHide: true }).status === 0) return ['yt-dlp'];
  const py = findPython();
  if (py && spawnSync(py, ['-m', 'yt_dlp', '--version'], { stdio: 'ignore', windowsHide: true }).status === 0) return [py, '-m', 'yt_dlp'];
  return null;
}

/**
 * Whether the module at `url` (its import.meta.url) is the file node was
 * handed, so that it runs as a command and not when imported. The two are
 * compared as real paths: a URL's pathname keeps a space as %20 (why a plain
 * comparison did nothing in a folder with a space, 0.1.0), and on Windows the
 * same file can be spelled with a drive letter of either case, or through a
 * short 8.3 name (GitHub's runners give their temp folder's path through the
 * account's short name, RUNNER~1), which realpath's native form spells out.
 * Windows compares without case, as its file system does.
 */
export function isMainModule(url, argv1 = process.argv[1]) {
  if (!argv1) return false;
  const real = p => { let r; try { r = fs.realpathSync.native(p); } catch { r = path.resolve(p); } return WINDOWS ? r.toLowerCase() : r; };
  return real(argv1) === real(fileURLToPath(url));
}

/**
 * Run a program found by whichBin. A .cmd or .bat (how npm, and often agy,
 * install a command on Windows) starts only through cmd.exe: Node refuses to
 * spawn one without a shell since the fix for CVE-2024-27980. So it gets one,
 * with a word quoted only where it must be: a batch file started by a quoted
 * name without its extension finds its own folder (%~dp0) wrong.
 */
export function runBin(file, args, opts = {}) {
  if (!(WINDOWS && /\.(cmd|bat)$/i.test(file))) return spawnSync(file, args, { windowsHide: true, ...opts });
  return spawnSync(cmdLine([file, ...args]), { windowsHide: true, ...opts, shell: true });
}

/**
 * The words of a command as one cmd.exe line, each quoted only where it must be. Some
 * characters no quoting makes safe there: `"` ends the quotes early, `%` expands a variable
 * even inside them, and a line break ends the command. A word with one is refused rather than
 * passed on (a user's review: today every word is reelreader's own, but a folder or a file
 * name may one day come from somewhere else, and then cmd.exe would read it as commands).
 */
export function cmdLine(words) {
  const bad = words.find(a => /["%\r\n]/.test(String(a)));
  if (bad != null) throw new Error(`refusing to pass ${JSON.stringify(bad)} through cmd.exe: a " % or line break in it cannot be quoted safely there`);
  return words.map(a => (/[\s&()^!<>|,;=]/.test(a) ? `"${a}"` : a)).join(' ');
}

/** What to install, said for the system it runs on. */
export const INSTALL = WINDOWS
  ? 'Install: `winget install Gyan.FFmpeg yt-dlp.yt-dlp`, then open a new terminal; or `python -m pip install "yt-dlp[default]" imageio-ffmpeg`.'
  : 'Install: `brew install ffmpeg yt-dlp` on a Mac; `sudo apt-get install ffmpeg` on Debian or Ubuntu; in a cloud session `python3 -m pip install "yt-dlp[default]" imageio-ffmpeg`.';
