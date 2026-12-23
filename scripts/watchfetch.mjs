/**
 * Fetching a video so that it arrives, and saying truly why when it does not (PLAN R-312).
 *
 *   reelreader fetch <link> [<link>…] [--out DIR] [--wait 20]
 *   reelreader fetch links.txt        (one link a line; # comments), or a playlist's link
 *   reelreader fetch --check          (is this machine set up for YouTube? asks no site)
 *
 * Why. yt-dlp does the fetching, and most failures are not the video's fault: the program is a
 * few weeks behind YouTube's page, or lacks the solver YouTube's links need. It says so in a
 * WARNING and then fails with "Requested format is not available", which reads as if the video
 * were the trouble; reelreader kept only the ERROR line and threw the reason away. (Two films
 * failed that way on one Mac whose yt-dlp was eight weeks old; `brew upgrade yt-dlp` was the whole
 * fix.) So a failure here is named from everything yt-dlp said (`diagnose`), the setup is read
 * from yt-dlp's own `-v` header (`readSetup`), and the fix is printed as the command for the way
 * this yt-dlp was installed. It is printed and not run: updating a person's tools is theirs.
 *
 * What is tried again: a dropped connection, a server error, and a 403 on the file, once each
 * with fresh links, because those pass. What is not: anything about the video itself, and above
 * all YouTube's "confirm you're not a bot" and its rate limit. Those are YouTube asking this
 * machine to stop, and asking again makes it last longer, so after one the rest of the run's
 * YouTube links are left alone (`courtesy`) and said to be. Nothing here gets round that wall, and no
 * cookies are asked for: they are a login. YouTube links are also spaced out, 20 seconds apart,
 * the top of the range yt-dlp's own `-t sleep` preset uses. That makes the wall less likely; it
 * is no promise.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { WINDOWS, whichBin } from './watchtools.mjs';

export const isYoutube = url => /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be|youtube-nocookie\.com)([/:?#]|$)/i.test(url);

/**
 * A link to many videos. Only these are listed first: listing asks the site once more, which a
 * plain video link has no need of. A video opened from a playlist is that video.
 */
export const isList = url => /\/playlist\b|\/(channel|c|user|showcase|album|sets)\/|youtube\.com\/@[^/?#]+(\/(videos|shorts|streams))?\/?([?#]|$)/i.test(url);

/** Past this many days yt-dlp is called old. A judgement: one failed at 57 days, and yt-dlp's own warning waits for 90. */
export const OLD_DAYS = 30;

// ─── what went wrong ─────────────────────────────────────────────────────────

const SOLVER = /challenge solving failed|signature solving failed|solving .*challenge|challenge solver|error solving/i;
const NO_RUNTIME = /No supported JavaScript runtime/i;

/**
 * The failures, most telling first: [kind, what yt-dlp prints, what it means, again?]. `again` is
 * a second try being worth it. `stop` marks YouTube asking this machine to stop; `setup` marks the
 * ones a stale or incomplete yt-dlp causes, where the setup's own problems are worth printing.
 */
const KINDS = [
  { kind: 'wall', re: /not a bot|requiring a captcha/i, stop: true,
    why: 'YouTube wants this machine to prove it is a person. It does that to cloud and datacenter addresses, and to a home connection after a run of downloads. Leave it an hour or more; asking again sooner makes it last.' },
  { kind: 'limit', re: /rate-limited by YouTube|HTTP Error 429|Too Many Requests/i, stop: true,
    why: 'the site has limited this machine for asking too often, usually for up to an hour. Leave it until then.' },
  { kind: 'signin', re: /Private video|members[- ]only|This video is private|channel's members|Join this channel|confirm your age|age[- ]restricted|inappropriate for some users|login required|only available for registered users/i,
    why: 'the video is private, for members, or behind an age check, so it needs a signed-in person. reelreader does not use logins: ask for the file.' },
  { kind: 'region', re: /not (made this video )?available (in your country|from your location)|geo[- ]restrict/i,
    why: 'the video is not offered in this country.' },
  { kind: 'later', re: /Premieres in|live event will begin|is not currently live|This live event/i,
    why: 'it is a live stream or premiere that has not finished. Fetch it once it is over.' },
  { kind: 'drm', re: /DRM protected/i, why: 'the video is copy-protected (DRM) and cannot be fetched.' },
  { kind: 'gone', re: /Video unavailable|This video is (unavailable|not available)|has been removed|no longer available|account .*terminated|HTTP Error (404|410)/i,
    why: 'the video is not there any more, or the link is wrong. archive.org keeps many YouTube uploads.' },
  { kind: 'disk', re: /No space left on device|Errno 28\b/i, why: 'the disk is full.' },
  { kind: 'unsupported', re: /Unsupported URL|is not a valid URL/i, why: 'yt-dlp finds no video at that link.' },
  { kind: 'refused', re: /HTTP Error 403/i, again: true, setup: true,
    why: 'the site gave the page but refused the file (403).' },
  { kind: 'network', re: /timed out|Connection (reset|refused|aborted)|Remote end closed|name resolution|getaddrinfo|Name or service not known|nodename nor servname|Network is unreachable|IncompleteRead|HTTP Error 5\d\d|Did not get any data blocks|SSL: UNEXPECTED_EOF/i, again: true,
    why: 'the connection failed on the way.' },
  { kind: 'formats', re: /Requested format is not available|No video formats found|Only images are available/i, setup: true,
    why: 'yt-dlp could read the page but none of its video links. On YouTube that is nearly always an out-of-date yt-dlp, not the video.' },
];

/**
 * Name a failure from all yt-dlp printed. Errors decide the kind; the warnings, which come first
 * and hold the cause, decide between "no formats" and the reason there were none.
 */
export function diagnose(stderr = '', { timedOut = false } = {}) {
  const lines = String(stderr).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const errors = lines.filter(l => /^ERROR\b|\bERROR:/.test(l)), warnings = lines.filter(l => /^WARNING\b/.test(l));
  const error = errors.join('\n') || lines.slice(-4).join('\n').slice(-600);
  if (timedOut) return { kind: 'timeout', error, why: 'the download had not finished after 15 minutes and was stopped.' };
  const hit = KINDS.find(k => k.re.test(error));
  if (!hit) return { kind: 'other', error, why: '', setup: true };
  const { re, ...d } = hit;
  if (d.setup) {
    const said = warnings.join('\n');
    if (NO_RUNTIME.test(said)) return { ...d, kind: 'runtime', again: false, error, why: 'yt-dlp has no JavaScript program to work out YouTube\'s links with, so it found no video to fetch.' };
    if (SOLVER.test(said)) return { ...d, kind: 'solver', again: false, error, why: 'yt-dlp could not work out YouTube\'s links: its solver is missing or behind YouTube\'s page. The video itself is fine.' };
  }
  return { ...d, error };
}

// ─── is this machine set up ──────────────────────────────────────────────────

/** What `yt-dlp -v` with no link prints about itself. It asks no site anything. */
export function readSetup(text, { now = Date.now() } = {}) {
  const line = re => re.exec(text)?.[1]?.trim() ?? null;
  const version = line(/yt-dlp version (?:\S+@)?(\d{4}\.\d{1,2}\.\d{1,2}[\w.]*)/);
  const day = /^(\d{4})\.(\d+)\.(\d+)/.exec(version ?? '');
  const libs = line(/Optional libraries: (.*)/), js = line(/JS runtimes: (.*)/);
  return {
    version, how: line(/yt-dlp version .*\(([\w]+)\)/),
    days: day ? Math.floor((now - Date.UTC(+day[1], day[2] - 1, +day[3])) / 86400_000) : null,
    solver: /yt_dlp_ejs-([\w.]+)/.exec(libs ?? '')?.[1] ?? null,
    // "node-20.1.0 (unsupported)" and "deno (unknown)" are runtimes yt-dlp will not use.
    runtimes: (js ?? '').split(', ').filter(r => /-\d/.test(r) && !/unsupported/.test(r)),
    ffmpeg: /exe versions: .*\bffmpeg \S/.test(text),
    knowsRuntimes: js != null,
  };
}

/** The command that updates this yt-dlp, from where it lives and what it says it is. */
export function updateCommand(y, how, file) {
  const pip = p => `${p} -m pip install -U "yt-dlp[default]"`;
  if (y.length > 1) return pip(y[0]);
  const f = String(file ?? '').replace(/\\/g, '/');
  // Every Homebrew, on either kind of Mac or on Linux, keeps what it installs in a Cellar, and
  // `file` has its links followed, so that one word is enough and no folder of one machine is named.
  if (/\/Cellar\//i.test(f)) return 'brew upgrade yt-dlp';
  if (/\/WinGet\//i.test(f)) return 'winget upgrade yt-dlp.yt-dlp';
  if (/\/pipx\//i.test(f)) return 'pipx install --force "yt-dlp[default]"';
  if (/exe|zip/.test(how ?? '') && !f.startsWith('/usr/bin/')) return 'yt-dlp -U';
  // A Linux distribution's own package runs months behind, and its python refuses pip.
  if (f.startsWith('/usr/bin/')) return 'pipx install "yt-dlp[default]"';
  return pip(WINDOWS ? 'python' : 'python3');
}

/** The setup's problems, each with its fix; `bad` ones stop YouTube, the others only risk it. */
export function setupProblems(s, update) {
  const out = [];
  if (!s.version) return [{ bad: false, text: 'yt-dlp did not say which version it is', fix: update }];
  if (!s.knowsRuntimes) out.push({ bad: true, text: `yt-dlp ${s.version} is from before YouTube needed a JavaScript solver`, fix: update });
  else {
    if (!s.solver) out.push({ bad: true, text: 'yt-dlp\'s YouTube solver (yt-dlp-ejs) is not installed', fix: update });
    if (!s.runtimes.length) out.push({ bad: true, text: 'no JavaScript program yt-dlp can use (Node 22 or later, or Deno 2.3 or later)', fix: WINDOWS ? 'winget install DenoLand.Deno' : process.platform === 'darwin' ? 'brew install deno' : 'see https://deno.com for its one-line install' });
    if (s.days > OLD_DAYS) out.push({ bad: false, text: `yt-dlp ${s.version} is ${s.days} days old, and YouTube changes faster than that`, fix: update });
  }
  return out;
}

/** Ask this machine's yt-dlp about itself. */
export function checkSetup(y, { run = spawnSync } = {}) {
  const ask = extra => { const r = run(y[0], [...y.slice(1), '-v', '--ignore-config', ...extra], { encoding: 'utf8', timeout: 60_000, windowsHide: true }); return `${r.stdout ?? ''}\n${r.stderr ?? ''}`; };
  let text = ask(['--js-runtimes', 'node']);
  if (/no such option/.test(text)) text = ask([]);
  const setup = readSetup(text);
  let file = y.length > 1 ? null : whichBin(y[0]);
  try { if (file) file = fs.realpathSync(file); } catch { /* the name it has will do */ }
  const update = updateCommand(y, setup.how, file);
  return { setup, update, problems: setupProblems(setup, update) };
}

const problemLines = problems => problems.flatMap(p => [`  ${p.text}. Fix:`, `    ${p.fix}`]);

// ─── fetching ────────────────────────────────────────────────────────────────

const sleepSync = ms => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

/**
 * One run's manners towards YouTube: links `wait` ms apart, and none for an hour after it has
 * asked this machine to stop. Kept for the process, so a batch or a harness that fetches link
 * after link has them without knowing.
 */
export function courtesy({ wait = 20_000, now = Date.now, sleep = sleepSync, hold = 3600_000 } = {}) {
  let last = -Infinity, stopped = null;
  return {
    set wait(ms) { wait = ms; },
    /** Why this link must not be asked for now, or null, having waited its turn. */
    turn(url) {
      if (!isYoutube(url)) return null;
      if (stopped && now() - stopped.at < hold) return stopped.why;
      sleep(Math.min(wait, last + wait - now()));
      return null;
    },
    done(url, d) {
      if (!isYoutube(url)) return;
      last = now();
      if (d?.stop) stopped = { at: last, why: d.why };
    },
  };
}
export const manners = courtesy();

const isVideo = f => f.startsWith('source.') && !/\.(json|part|ytdl|jpg|png|webp)$|\.part-Frag/.test(f);

/**
 * Run yt-dlp for one link into `dir`: { files } or { failed: diagnosis }. `args` is everything but
 * the link. A second try starts clean after a 403 (its links have gone bad) and carries on from the
 * half-fetched file after a dropped connection.
 */
export function runFetch(y, args, url, dir, { run = spawnSync, sleep = sleepSync, polite = manners, say = console.log, tries = 2, pause = 10_000 } = {}) {
  const clear = () => { for (const f of fs.readdirSync(dir)) if (f.startsWith('source.')) fs.rmSync(path.join(dir, f), { force: true }); };
  const held = polite.turn(url);
  if (held) return { failed: { kind: 'held', stop: true, error: '', why: `not asked for: earlier in this run, ${held}` }, tries: 0 };
  // A fetch into a folder used before must not pick last time's file.
  clear();
  for (let n = 1; ; n++) {
    const r = run(y[0], [...y.slice(1), ...args, url], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15 * 60_000, maxBuffer: 64 * 1024 * 1024 });
    const files = fs.readdirSync(dir).filter(isVideo);
    if (r.status === 0 && files.length) { polite.done(url); return { files, tries: n }; }
    const d = diagnose(r.stderr || (r.error ? `ERROR: ${r.error.message}` : 'ERROR: yt-dlp finished without leaving a video'), { timedOut: r.error?.code === 'ETIMEDOUT' });
    polite.done(url, d);
    if (!d.again || n >= tries) return { failed: d, tries: n };
    say(`${d.why} Trying once more in ${Math.round(pause / 1000)} s`);
    if (d.kind === 'refused') clear();
    sleep(pause);
  }
}

/** A failure as the lines a person reads: what happened, what it means, what to do. */
export function failureLines(url, d, { problems = [], update = null, tries = 1 } = {}) {
  // The reason first: a batch's table shows only the first line.
  const lines = [d.why, d.error && d.why ? 'What yt-dlp said:' : '', d.error, tries > 1 ? `Tried ${tries} times.` : ''].filter(Boolean);
  if (d.setup && isYoutube(url)) {
    if (problems.length) lines.push('This machine\'s setup could be the reason:', ...problemLines(problems));
    else if (update && d.kind !== 'other') lines.push('yt-dlp looks complete and recent here. If other YouTube links fail the same way, update it all the same:', `    ${update}`);
  }
  return lines;
}

// ─── the command ─────────────────────────────────────────────────────────────

const USAGE = 'usage: reelreader fetch <link, playlist or list.txt>… [--out DIR] [--wait SECONDS], or reelreader fetch --check';

/** A file name any system takes, from a title and the site's id. */
export function fileName(info, url) {
  const clean = s => String(s ?? '').replace(/[\u0000-\u001f<>:"/\\|?*%]+/g, ' ').replace(/\s+/g, ' ').trim();
  const title = Array.from(clean(info?.title) || clean(url.replace(/^https?:\/\/(www\.)?/, ''))).slice(0, 80).join('').replace(/[. ]+$/, '').replace(/^\.+/, '');
  const id = clean(info?.id).slice(0, 40);
  return `${title || 'video'}${id ? ` [${id}]` : ''}`;
}

/**
 * `reelreader fetch`. `download(url, dir)` is watch.mjs's, which throws with the reason; `list`
 * turns an argument into links. fetched.json in the folder records which link became which file,
 * so running the same list again fetches only what is missing. Exits 1 if any link failed.
 */
export async function command(argv, { download, list, y, say = console.log, check = checkSetup, polite = manners } = {}) {
  const from = []; let out = '.', wait = null, only = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') only = true;
    else if (a === '--out' && argv[i + 1]) out = argv[++i];
    else if (a === '--wait' && Number(argv[i + 1]) >= 0) wait = Number(argv[++i]);
    else if (a.startsWith('--')) { say(`fetch: ${a} is not an option, or lacks its value. ${USAGE}`); return 2; }
    else from.push(a);
  }
  if (!only && !from.length) { say(USAGE); return 2; }
  const { setup, problems } = check(y);
  if (only) {
    say(`yt-dlp ${setup.version ?? '(version unknown)'}${setup.days != null ? `, ${setup.days} days old` : ''}; solver ${setup.solver ?? 'missing'}; JavaScript: ${setup.runtimes.join(', ') || 'none it can use'}`);
    say(problems.length ? ['For YouTube:', ...problemLines(problems)].join('\n') : 'Ready for YouTube.');
    return problems.some(p => p.bad) ? 1 : 0;
  }
  if (wait != null) polite.wait = wait * 1000;
  let urls;
  try { urls = [...new Set(from.flatMap(list))]; } catch (e) { say(`fetch: ${e.message}`); return 2; }
  const notLinks = urls.filter(u => !/^https?:\/\//i.test(u));
  if (notLinks.length) { say(`fetch: not a link: ${notLinks[0]}`); return 2; }
  if (!urls.length) { say('fetch: no links in there'); return 2; }
  if (problems.length && urls.some(isYoutube)) say(['Before YouTube:', ...problemLines(problems)].join('\n'));
  const dir = path.resolve(out), log = path.join(dir, 'fetched.json');
  fs.mkdirSync(dir, { recursive: true });
  let had = {};
  try { const j = JSON.parse(fs.readFileSync(log, 'utf8')); if (j && typeof j === 'object' && !Array.isArray(j)) had = j; } catch { /* the first run here */ }
  const failed = []; let got = 0, kept = 0;
  for (const [i, url] of urls.entries()) {
    const head = `[${i + 1}/${urls.length}]`;
    if (typeof had[url] === 'string' && fs.existsSync(path.join(dir, path.basename(had[url])))) { kept++; say(`${head} already here: ${had[url]}`); continue; }
    const tmp = fs.mkdtempSync(path.join(dir, '.fetch-'));
    try {
      const { file } = download(url, tmp);
      let info = null;
      const side = fs.readdirSync(tmp).find(f => f.endsWith('.info.json'));
      try { info = JSON.parse(fs.readFileSync(path.join(tmp, side), 'utf8')); } catch { /* named by its link */ }
      const base = fileName(info, url), ext = path.extname(file);
      let name = base;
      for (let n = 2; fs.existsSync(path.join(dir, name + ext)); n++) name = `${base} (${n})`;
      fs.renameSync(file, path.join(dir, name + ext));
      if (side && info) fs.renameSync(path.join(tmp, side), path.join(dir, `${name}.info.json`));
      had[url] = name + ext; got++;
      fs.writeFileSync(log, JSON.stringify(had, null, 1) + '\n');
      say(`${head} ${name}${ext}`);
    } catch (e) {
      failed.push(url);
      say(`${head} failed: ${url}\n${String(e.message).split('\n').map(l => `  ${l}`).join('\n')}`);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  say(`${got} fetched${kept ? `, ${kept} already here` : ''}${failed.length ? `, ${failed.length} failed` : ''}, in ${dir}`);
  if (failed.length) say(`Run the same command again later: it fetches only what is missing.`);
  return failed.length ? 1 : 0;
}
