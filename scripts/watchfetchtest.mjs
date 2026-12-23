/**
 * `node scripts/watchfetchtest.mjs`: fetching a video, and what is said when it fails (PLAN R-312).
 *
 *   (a) each failure yt-dlp prints is named for what it is, from its own words. The case this was
 *       built for: "Requested format is not available" under a solver warning is a stale yt-dlp.
 *   (b) the setup is read from yt-dlp's `-v` header, and the fix is the command for how it was
 *       installed.
 *   (c) what is tried again is what can pass; YouTube asking this machine to stop is never asked
 *       again, and the rest of the run's YouTube links are left alone. The stand-in counts.
 *   (d) `reelreader fetch` over a list: keeps what came, skips it next time, and exits 1 when a
 *       link failed.
 *   (e) the whole of it through reelreader itself with a stand-in yt-dlp on the PATH. (Skipped on
 *       Windows, where the stand-in is not a program.)
 * No check here touches the network.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { command, courtesy, diagnose, failureLines, fileName, isList, isYoutube, readSetup, runFetch, setupProblems, updateCommand } from './watchfetch.mjs';
import { WINDOWS } from './watchtools.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-fetch-'));
const YT = 'https://www.youtube.com/watch?v=', E = 'ERROR: [youtube] abc: ';

// ─── (a) naming the failure ──────────────────────────────────────────────────
const NO_FORMAT = `${E}Requested format is not available. Use --list-formats for a list of available formats`;
const N_FAIL = 'WARNING: [youtube] abc: n challenge solving failed: Some (or all) formats may be missing. Ensure you have a supported JavaScript runtime and challenge solver script distribution installed.';
const WALL = `${E}Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.`;
const CASES = [
  ['solver', `${N_FAIL}\n${NO_FORMAT}`],
  ['solver', `WARNING: [youtube] abc: Signature solving failed: Some (or all) formats may be missing.\n${NO_FORMAT}`],
  ['runtime', `WARNING: [youtube] No supported JavaScript runtime could be found. Only deno is enabled by default\n${NO_FORMAT}`],
  ['formats', NO_FORMAT],
  ['wall', WALL], ['wall', `${N_FAIL}\n${WALL}`],
  ['wall', `${E}YouTube is requiring a captcha challenge before playback`],
  ['limit', `${E}Video unavailable. This content isn't available, try again later. The current session has been rate-limited by YouTube for up to an hour.`],
  ['limit', 'ERROR: [vimeo] 1: Unable to download webpage: HTTP Error 429: Too Many Requests'],
  ['refused', 'ERROR: unable to download video data: HTTP Error 403: Forbidden'],
  ['signin', `${E}Private video. Sign in if you've been granted access to this video`],
  ['signin', `${E}Sign in to confirm your age. This video may be inappropriate for some users.`],
  ['signin', `${E}Join this channel to get access to members-only content like this video`],
  ['region', `${E}Video unavailable. The uploader has not made this video available in your country`],
  ['region', 'ERROR: [x] 1: This video is not available from your location due to geo restriction'],
  ['later', `${E}Premieres in 3 hours`], ['later', `${E}This live event will begin in 2 days.`],
  ['drm', `${E}This video is DRM protected`],
  ['gone', `${E}Video unavailable`], ['gone', `${E}Video unavailable. This video is no longer available because the YouTube account associated with this video has been terminated.`],
  ['disk', 'ERROR: unable to write data: [Errno 28] No space left on device'],
  ['network', 'ERROR: Unable to download video: <urlopen error [Errno 8] nodename nor servname provided, or not known>'],
  ['network', 'ERROR: unable to download video data: HTTP Error 503: Service Unavailable'],
  ['network', 'ERROR: Did not get any data blocks'],
  ['unsupported', 'ERROR: Unsupported URL: https://example.com/'],
];
const wrong = CASES.filter(([kind, text]) => diagnose(text).kind !== kind);
check(`(a) ${CASES.length} of yt-dlp's failures are each named for what they are`, !wrong.length, wrong.map(([k, t]) => `${k} read as ${diagnose(t).kind}: ${t.slice(0, 60)}`).join('; '));
check('(a) every one keeps yt-dlp\'s own words beside the explanation', CASES.every(([, t]) => diagnose(t).error.includes('ERROR') && diagnose(t).why));
check('(a) a failure it does not know keeps its words and claims nothing', (d => d.kind === 'other' && d.error.includes('flux') && !d.why && !d.again)(diagnose('ERROR: flux capacitor')));
check('(a) a download stopped at the time limit says so, though yt-dlp printed nothing', diagnose('', { timedOut: true }).why.includes('15 minutes'));
check('(a) a warning on its own is not read as the failure', diagnose(`${N_FAIL}\nERROR: [Errno 28] No space left on device`).kind === 'disk');

// ─── (b) the setup ───────────────────────────────────────────────────────────
const head = ({ v = '2026.12.12', ejs = ', yt_dlp_ejs-0.9.0', js = 'deno-2.9.10, node-25.8.2', how = 'pip' } = {}) => `[debug] yt-dlp version stable@${v} from yt-dlp/yt-dlp [0a0467] (${how})
[debug] exe versions: ffmpeg 9.0.2 (setts), ffprobe 9.0.2
[debug] Optional libraries: certifi-2026.11.20${ejs}
${js == null ? '' : `[debug] JS runtimes: ${js}`}`;
const now = Date.UTC(2026, 11, 22), at = o => readSetup(head(o), { now }), bad = o => setupProblems(at(o), 'UPDATE');
check('(b) a current, complete yt-dlp has nothing to fix', bad({}).length === 0 && at({}).days === 10 && at({}).solver === '0.9.0', JSON.stringify(at({})));
check('(b) one 57 days old, as failed in use, is called old and given the update', (p => p.length === 1 && !p[0].bad && /57 days/.test(p[0].text) && p[0].fix === 'UPDATE')(bad({ v: '2026.10.26' })));
check('(b) no solver is a stop', bad({ ejs: '' }).some(p => p.bad && /solver/.test(p.text)));
check('(b) no runtime, or only one too old to use, is a stop', [bad({ js: 'none' }), bad({ js: 'node-20.1.0 (unsupported)' })].every(p => p.some(x => x.bad && /JavaScript/.test(x.text))));
check('(b) a yt-dlp from before the solver is told to update, not to install one', (p => p.length === 1 && p[0].fix === 'UPDATE')(bad({ js: null, ejs: '' })));
check('(b) the update is the one for how it was installed',
  ['/opt/homebrew', '/usr/local', '/opt/linuxbrew/.linuxbrew'].every(d => updateCommand(['yt-dlp'], 'pip', `${d}/Cellar/yt-dlp/2026.12.12/bin/yt-dlp`) === 'brew upgrade yt-dlp')
  && updateCommand(['yt-dlp'], 'win_exe', 'C:\\Apps\\WinGet\\Links\\yt-dlp.exe') === 'winget upgrade yt-dlp.yt-dlp'
  && updateCommand(['yt-dlp'], 'darwin_exe', '/opt/tools/yt-dlp') === 'yt-dlp -U'
  && updateCommand(['python3', '-m', 'yt_dlp'], 'pip', null) === 'python3 -m pip install -U "yt-dlp[default]"'
  && updateCommand(['yt-dlp'], 'zip', '/usr/bin/yt-dlp').startsWith('pipx'));

// ─── (c) again, or not ───────────────────────────────────────────────────────
/** A stand-in for spawnSync: each answer is the stderr of one failed run, or 'ok'. */
const stand = (...answers) => {
  const calls = [];
  return { calls, run: (file, args) => {
    const dir = path.dirname(args[args.indexOf('-o') + 1]), a = answers[Math.min(calls.length, answers.length - 1)];
    calls.push({ url: args.at(-1), had: fs.readdirSync(dir) });
    if (a === 'ok') { fs.writeFileSync(path.join(dir, 'source.mkv'), 'x'); return { status: 0, stderr: '' }; }
    fs.writeFileSync(path.join(dir, 'source.mkv.part'), 'x');
    return { status: 1, stderr: a };
  } };
};
let n = 0;
const go = (s, polite, url = `${YT}a`) => { const dir = path.join(root, `c${n++}`); fs.mkdirSync(dir); return runFetch(['yt-dlp'], ['-o', path.join(dir, 'source.%(ext)s')], url, dir, { run: s.run, sleep: () => {}, say: () => {}, polite }); };
const free = () => courtesy({ sleep: () => {} });
const text = k => CASES.find(c => c[0] === k)[1];
{ const s = stand(text('network'), 'ok'), r = go(s, free());
  check('(c) a dropped connection is tried again, and carries on from what had come', r.files?.[0] === 'source.mkv' && s.calls.length === 2 && s.calls[1].had.includes('source.mkv.part')); }
{ const s = stand(text('refused'), 'ok'), r = go(s, free());
  check('(c) a 403 is tried again from nothing', !!r.files && s.calls.length === 2 && s.calls[1].had.length === 0); }
{ const s = stand(text('refused')), r = go(s, free());
  check('(c) twice is the most it tries', r.failed.kind === 'refused' && r.tries === 2 && s.calls.length === 2); }
{ const once = ['wall', 'limit', 'solver', 'runtime', 'formats', 'signin', 'gone', 'drm', 'region', 'later', 'disk'].filter(k => { const s = stand(text(k)); go(s, free()); return s.calls.length !== 1; });
  check('(c) the bot check, the rate limit and whatever is about the video or the setup are asked once', !once.length, once.join(', ')); }
for (const k of ['wall', 'limit']) {
  let t = 0; const polite = courtesy({ now: () => t, sleep: () => {} }), s = stand(text(k), 'ok');
  go(s, polite); const b = go(s, polite, 'https://youtu.be/b'), v = go(s, polite, 'https://vimeo.com/1');
  check(`(c) after the ${k}, YouTube is not asked again and other sites are`, b.failed?.kind === 'held' && !!v.files && s.calls.map(c => c.url).join() === `${YT}a,https://vimeo.com/1`);
  t = 3601_000;
  check(`(c) an hour after the ${k}, it is`, !!go(s, polite).files);
}
{ let t = 0; const slept = [], polite = courtesy({ now: () => t, sleep: ms => { if (ms > 0) { slept.push(ms); t += ms; } } }), s = stand('ok');
  go(s, polite); t += 5000; go(s, polite); go(s, polite, 'https://vimeo.com/1'); go(s, polite, 'https://vimeo.com/2');
  check('(c) YouTube links are 20 s apart, counting the time already gone; others do not wait', slept.join() === '15000', slept.join()); }
check('(c) YouTube is known by its host, not by a word in the link', isYoutube('https://youtu.be/a') && isYoutube('https://m.youtube.com/watch?v=a') && !isYoutube('https://notyoutube.com/a') && !isYoutube('https://example.com/youtube.com/a'));
{ const l = failureLines(`${YT}a`, diagnose(text('solver')), { problems: bad({ v: '2026.10.26' }), update: 'UPDATE' }).join('\n');
  check('(c) the message has yt-dlp\'s words, the reason and the command', /Requested format/.test(l) && /The video itself is fine/.test(l) && /57 days/.test(l) && /UPDATE/.test(l)); }

// ─── (d) the command ─────────────────────────────────────────────────────────
{ const out = path.join(root, 'got'), said = [], asked = [];
  let broken = true;
  const download = (url, dir) => {
    asked.push(url);
    if (url.endsWith('/bad') && broken) throw new Error('first line\nsecond line');
    fs.writeFileSync(path.join(dir, 'source.mkv'), url);
    fs.writeFileSync(path.join(dir, 'source.info.json'), JSON.stringify({ id: url.endsWith('2') ? 'two' : 'one', title: 'A / B: "C"?' }));
    return { file: path.join(dir, 'source.mkv') };
  };
  const go2 = argv => command(argv, { y: ['yt-dlp'], download, list: a => [a], say: l => said.push(l), check: () => ({ setup: at({}), problems: [] }), polite: free() });
  const urls = ['https://v.test/1', 'https://v.test/bad', 'https://v.test/2', 'https://v.test/1'];
  const code = await go2([...urls, '--out', out]), files = fs.readdirSync(out).sort();
  check('(d) one failure does not stop the rest, and the run exits 1 and says how many', code === 1 && asked.length === 3 && /2 fetched, 1 failed/.test(said.join('\n')) && /second line/.test(said.join('\n')));
  check('(d) files are named by title and id, and nothing half-done is left', files.join('|') === 'A B C [one].info.json|A B C [one].mkv|A B C [two].info.json|A B C [two].mkv|fetched.json', files.join('|'));
  asked.length = 0; broken = false;
  const again = await go2([...urls, '--out', out]);
  check('(d) run again, it asks only for what is missing, and exits 0', again === 0 && asked.join() === 'https://v.test/bad', asked.join());
  check('(d) a file with the same name already there is kept beside, not written over', fs.readFileSync(path.join(out, 'A B C [one].mkv'), 'utf8') === 'https://v.test/1' && fs.readFileSync(path.join(out, 'A B C [one] (2).mkv'), 'utf8') === 'https://v.test/bad');
  check('(d) a mistyped option or something that is no link is refused before anything is asked for', await go2(['--ou', out]) === 2 && await go2(['--out']) === 2 && await go2(['notes.txt']) === 2 && asked.length === 1);
  check('(d) a title cannot leave the folder or hide the file', !/[/\\]/.test(fileName({ title: '../../x', id: '../y' }, 'u')) && !fileName({ title: '...hidden', id: 'a' }, 'u').startsWith('.'), fileName({ title: '../../x', id: '../y' }, 'u'));
}
check('(d) a playlist or channel is listed; a video is fetched without asking twice', isList('https://www.youtube.com/playlist?list=PL1') && isList('https://www.youtube.com/@name/videos') && !isList(`${YT}a&list=PL1`) && !isList('https://youtu.be/a'));

// ─── (e) through reelreader ──────────────────────────────────────────────────
if (WINDOWS) console.log('skip (e): the stand-in yt-dlp is a shell script');
else {
  const bin = path.join(root, 'bin'), calls = path.join(root, 'calls'), watch = path.join(path.dirname(fileURLToPath(import.meta.url)), 'watch.mjs');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(root, 'head.txt'), head({ v: '2024.01.02' }));
  fs.writeFileSync(path.join(root, 'err.txt'), `${N_FAIL}\n${NO_FORMAT}\n`);
  fs.writeFileSync(path.join(bin, 'yt-dlp'), `#!/bin/sh
case "$*" in
  *--help*) echo "--js-runtimes"; exit 0;;
  *--ignore-config*) cat "${root}/head.txt" >&2; exit 2;;
  *--version*) echo 2024.01.02; exit 0;;
esac
echo x >> "${calls}"
cat "${root}/err.txt" >&2
exit 1
`, { mode: 0o755 });
  const rr = (...a) => { const r = spawnSync(process.execPath, [watch, ...a], { encoding: 'utf8', cwd: root, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } }); return { code: r.status, text: `${r.stdout}\n${r.stderr}` }; };
  const w = rr(`${YT}abc`, '--out', path.join(root, 'w'));
  check('(e) watching a link that fails on a stale solver says it is the solver, how old, and the update', w.code !== 0 && /solver is missing or behind/.test(w.text) && /days old/.test(w.text) && /"yt-dlp\[default\]"|yt-dlp -U|brew upgrade/.test(w.text), w.text.slice(0, 300));
  check('(e) and does not blame the address', !/datacenter/.test(w.text));
  const c = rr('fetch', '--check');
  check('(e) fetch --check reads the setup and fetches nothing', c.code === 0 && /days old/.test(c.text) && fs.readFileSync(calls, 'utf8').split('x').length === 2, c.text.slice(0, 200));
  const f = rr('fetch', `${YT}abc`, '--out', path.join(root, 'f'));
  check('(e) fetch exits 1 when nothing came, with the reason', f.code === 1 && /0 fetched, 1 failed/.test(f.text) && /The video itself is fine/.test(f.text), f.text.slice(0, 300));
}

fs.rmSync(root, { recursive: true, force: true });
console.log(`${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
