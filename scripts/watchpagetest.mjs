#!/usr/bin/env node
/**
 * The two pages a person rates on, driven in a real browser: rate.html
 * (scripts/watchrate.mjs, PLAN R-21 and R-25) and duels.html
 * (scripts/watchduel.mjs, R-273).
 *
 *   node scripts/watchpagetest.mjs
 *   REELREADER_CHROME=/path/to/chrome node scripts/watchpagetest.mjs
 *
 * Both pages are one file with one script, and until this test that script was
 * read as text by the other tests and tried by hand. A person's marks are the
 * one thing here that cannot be made again by running a command, so what is
 * held is that a mark given is a mark saved:
 *
 *   (a) rate.html at phone width, by touch: a mark, a note, a pinned moment,
 *       a canon and "keep aside" land in the file it saves, survive a reload,
 *       and a prior entry's own keys (`group`, `source`) come back out;
 *   (b) a mark tapped while the note is being typed lands with one tap, where
 *       a phone would spend that tap on closing the keyboard (R-21), and the
 *       note keeps the focus and its words; a tap that is not on a mark still
 *       closes the keyboard;
 *   (c) duels.html: a pick is locked until both clips have played (dragging a
 *       clip's bar along is not playing it), then lands, is kept over a
 *       reload, and the saved file has the round's shape;
 *   (d) a pick tapped while the duel's own-words box is open lands with one
 *       tap, and the words are kept (the same fault as (b));
 *   (e) neither page logs an error, asks the network for anything, or is wider
 *       than the phone.
 *
 * How R-21 is shown on Linux. On an iPhone a tap outside the box being typed
 * in closes the keyboard, and that is all it does: the click that should follow
 * is lost. Chromium by touch keeps the click (measured here: the mark landed
 * with the fault still in the page), so the test stands the phone in: a click
 * whose own tap took the focus out of a text box is swallowed. What is real is
 * the other half, whether the page keeps the focus through the tap, which is
 * all the fix does. It is a model of the fault, not an iPhone: what only a
 * phone can show is said in PLAN R-21.
 *
 * No dependency. The browser is driven over Chrome's own debugging protocol on
 * the pipe `--remote-debugging-pipe` opens (file descriptors 3 and 4, one JSON
 * message to a NUL), which needs no WebSocket client (Node 20 has none) and no
 * free port. GitHub's Ubuntu, Windows and macOS runners all carry Chrome.
 *
 * Where there is no browser the test says SKIPPED, says nothing was checked,
 * and prints no "ok"; testparts.mjs lists it as skipped. On Linux CI that is a
 * failure: the runner is known to have Chrome, so its absence means the check
 * has silently stopped running.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findFfmpeg } from './watch.mjs';
import { ratePage } from './watchrate.mjs';
import { duelPage } from './watchduel.mjs';
import { whichBin } from './watchtools.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const PHONE = { width: 390, height: 844 };

// ─── the browser ─────────────────────────────────────────────────────────────

function findChrome(env = process.env) {
  // A browser named on purpose is the one used, or an error: never quietly another.
  if (env.REELREADER_CHROME) return env.REELREADER_CHROME;
  const pf = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
  const files = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ...pf.map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    ...(env.PLAYWRIGHT_BROWSERS_PATH ? [path.join(env.PLAYWRIGHT_BROWSERS_PATH, 'chromium')] : []),
  ];
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map(b => whichBin(b)).find(Boolean) ?? files.find(f => fs.existsSync(f)) ?? null;
}

async function launch(bin, profile) {
  const p = spawn(bin, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--mute-audio', '--disable-background-networking', '--disable-component-update',
    // The page is this repository's own and the container has no user namespaces to sandbox with.
    '--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let err = '', buf = '', id = 0, gone = null;
  const waiting = new Map(), heard = [];
  p.stderr.on('data', d => { err = (err + d).slice(-4000); });
  const end = why => { gone ??= why; for (const w of waiting.values()) w.rej(new Error(gone)); waiting.clear(); };
  p.on('error', e => end(`the browser did not start: ${e.message}`));
  p.on('exit', c => end(`the browser ended (${c}): ${err.trim().split('\n').slice(-3).join(' ')}`));
  p.stdio[3].on('error', () => {}); p.stdio[4].on('error', () => {});
  p.stdio[4].setEncoding('utf8');
  p.stdio[4].on('data', d => {
    buf += d;
    for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) {
      const m = JSON.parse(buf.slice(0, i));
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.rej(new Error(`${w.method}: ${m.error.message}`)); else w?.res(m.result); } else heard.push(m);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    if (gone) return rej(new Error(gone));
    const n = ++id, t = setTimeout(() => { waiting.delete(n); rej(new Error(`${method}: no answer in 30 s`)); }, 30_000);
    waiting.set(n, { method, res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
    p.stdio[3].write(`${JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  await send('Browser.getVersion');
  return { send, heard, async close() { const done = new Promise(r => p.once('exit', r)); await send('Browser.close').catch(() => {}); await Promise.race([done, wait(5000)]); p.kill('SIGKILL'); } };
}

/** One tab at phone size with touch, and what the checks do in it. */
async function openPage(b, file, { keyboard = false } = {}) {
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => b.send(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable'); await s('Log.enable');
  await s('Emulation.setDeviceMetricsOverride', { ...PHONE, deviceScaleFactor: 2, mobile: true });
  await s('Emulation.setTouchEmulationEnabled', { enabled: true });
  // The stand-in for an iPhone's keyboard (the file's head says why).
  if (keyboard) await s('Page.addScriptToEvaluateOnNewDocument', { source: `(function(){var closed=false;
    addEventListener('pointerdown',function(){closed=false},true);
    addEventListener('focusout',function(e){if(e.target.matches('textarea,input[type=text]'))closed=true},true);
    addEventListener('click',function(e){if(closed&&e.isTrusted){closed=false;e.preventDefault();e.stopImmediatePropagation()}},true)})()` });
  const evaluate = async expr => {
    const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expr, ms = 15_000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(50)) if (await evaluate(expr)) return true; return false; };
  const go = async () => { await evaluate('window.__old=true'); await s('Page.navigate', { url: pathToFileURL(file).href }); await wait(100); if (!await until(`!window.__old&&document.readyState==='complete'`)) throw new Error('the page did not load'); };
  // A tap with one finger in the middle of the element. The browser makes the
  // click from the touch in its own time: a fixed 120 ms was enough on a quiet
  // machine and not on one running three test files at once, where the page was
  // reloaded before the pick had landed and the check blamed the page. So it
  // waits for the click itself; a locked button never clicks, hence the limit.
  const tap = async sel => {
    const at = await evaluate(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',behavior:'instant'});var r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
    if (!at) throw new Error(`nothing at ${sel}`);
    await evaluate(`(function(){window.__tapped=false;addEventListener('click',function(){window.__tapped=true},{capture:true,once:true})})()`);
    await wait(60);
    await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] });
    await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await until('window.__tapped', 2000); await wait(120);
  };
  const type = t => s('Input.insertText', { text: t });
  const heard = () => b.heard.filter(m => m.sessionId === sessionId);
  return { evaluate, until, go, tap, type, close: () => b.send('Target.closeTarget', { targetId }),
    errors: () => heard().filter(m => m.method === 'Runtime.exceptionThrown' || (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') || (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')).map(m => m.params.exceptionDetails?.exception?.description ?? m.params.entry?.text ?? 'console.error'),
    asked: () => heard().filter(m => m.method === 'Network.requestWillBeSent').map(m => m.params.request.url).filter(u => !/^(file|data|blob|about):/.test(u)) };
}

// ─── the skip ────────────────────────────────────────────────────────────────

const bin = findChrome();
if (!bin) {
  const why = 'no Chrome or Chromium found (REELREADER_CHROME names one)';
  if (process.env.CI && process.platform === 'linux') { console.log(`FAIL ${why}: Linux CI has one, so this check has stopped running`); process.exit(1); }
  if (process.env.REELREADER_SKIPPED) fs.appendFileSync(process.env.REELREADER_SKIPPED, 'watchpagetest.mjs\n');
  console.log(`SKIPPED: ${why}. Nothing about the rating page or the duel page was checked.`);
  process.exit(0);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchpage-'));
let browser = null;
try {
  // Three small clips. VP8, since Chromium (unlike Chrome) carries no H.264.
  const ff = findFfmpeg();
  for (const [n, src] of [['1', 'testsrc=s=320x180:r=15:d=6'], ['2', 'testsrc2=s=320x180:r=15:d=6'], ['3', 'mandelbrot=s=320x180:r=15']]) {
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-t', '6', '-pix_fmt', 'yuv420p', '-c:v', 'libvpx', '-b:v', '300k', '-g', '15', path.join(dir, `${n}.webm`)], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  }
  browser = await launch(bin, path.join(dir, 'profile'));
  console.log(`driving ${bin}`);

  // ─── rate.html ─────────────────────────────────────────────────────────────
  const rateFile = path.join(dir, 'rate.html');
  const clip = n => ({ key: `clip-${n}`, title: `Clip ${n}`, video: `${n}.webm`, from: 10, span: 6, timeline: null, sheet: null, read: { rms: 0.1 * n } });
  fs.writeFileSync(rateFile, ratePage({ title: 'Rate', id: 'page-test', clips: [clip(1), clip(2)], prior: { 'clip-2': { overall: 2, group: 'take', source: 'phone', note: 'before' }, elsewhere: { overall: 5 } } }));
  const el = n => `.rate[data-key="clip-${n}"]`;
  const saved = p => p.evaluate(`JSON.parse(document.getElementById('dump').value)`);
  {
    const p = await openPage(browser, rateFile);
    await p.go();
    await p.tap(`${el(1)} .stars button[data-v="4"]`);
    await p.tap(`${el(1)} .note`); await p.type('lovely slow cells');
    await p.tap(`${el(1)} .strip`); await p.type('it turns'); await p.tap(`${el(1)} button.pin`);
    await p.evaluate(`document.querySelectorAll('${el(1)} details').forEach(function(d){d.open=true})`);
    await p.tap(`${el(1)} .mini[data-canon="unity"] button[data-v="3"]`);
    await p.tap(`${el(1)} .heldout`);
    const j = await saved(p), c = j['clip-1'];
    check('(a) a mark, a note, a canon and keep-aside, each by touch, are in the file', c?.overall === 4 && c.note === 'lovely slow cells' && c.unity === 3 && c.heldOut === true && c.read?.rms === 0.1, JSON.stringify(c));
    check('(a) a moment tapped half way along the timeline is pinned at its time in the source', c?.moments?.length === 1 && c.moments[0].note === 'it turns' && Math.abs(c.moments[0].t - 13) <= 0.2, JSON.stringify(c?.moments));
    check('(a) a prior entry\'s own keys come back out, and so does a clip this page does not show', j['clip-2']?.group === 'take' && j['clip-2'].source === 'phone' && j['clip-2'].overall === 2 && j.elsewhere?.overall === 5, JSON.stringify({ ...j, 'clip-1': undefined }));
    await p.go();
    const k = await saved(p);
    check('(a) all of it is there after a reload', JSON.stringify(k) === JSON.stringify(j) && await p.evaluate(`document.querySelector('${el(1)} .stars button[data-v="4"]').getAttribute('aria-pressed')==='true'&&document.querySelector('${el(1)} .note').value==='lovely slow cells'&&document.getElementById('count').textContent==='2 of 2 rated'`));
    await p.evaluate(`window.__a=null;HTMLAnchorElement.prototype.click=function(){var a=this;window.__a=fetch(a.href).then(function(r){return r.text()}).then(function(t){return{name:a.download,t:t}})}`);
    await p.tap('#save');
    const f = await p.evaluate('window.__a');
    check('(a) Save hands over ratings.json holding the same', f?.name === 'ratings.json' && JSON.stringify(JSON.parse(f.t)) === JSON.stringify(k), f?.name);
    check('(e) rate.html: no error, nothing asked of the network, no wider than the phone', !p.errors().length && !p.asked().length && await p.evaluate('document.documentElement.scrollWidth<=innerWidth'), [...p.errors(), ...p.asked()].join('; '));
    await p.evaluate('localStorage.clear()');
    await p.close();
  }
  {
    const p = await openPage(browser, rateFile, { keyboard: true });
    await p.go();
    await p.tap(`${el(1)} .note`); await p.type('froze at the end');
    const before = await p.evaluate('document.activeElement.className');
    await p.tap(`${el(1)} .stars button[data-v="2"]`);
    const c = (await saved(p))['clip-1'];
    check('(b) a mark tapped while the note is being typed lands with one tap', before === 'note' && c?.overall === 2, `typing in "${before}"; saved ${JSON.stringify(c)}`);
    check('(b) …and the note keeps the focus and its words', c?.note === 'froze at the end' && await p.evaluate(`document.activeElement.className==='note'&&document.activeElement.value==='froze at the end'`), await p.evaluate('document.activeElement.className||document.activeElement.tagName'));
    await p.type(', twice');
    await p.evaluate(`document.querySelectorAll('${el(1)} details').forEach(function(d){d.open=true})`);
    await p.tap(`${el(1)} .mini[data-canon="arc"] button[data-v="1"]`);
    const d = (await saved(p))['clip-1'];
    check('(b) …and so does a canon\'s mark, with what was typed since', d?.arc === 1 && d.note === 'froze at the end, twice', JSON.stringify(d));
    await p.tap(`${el(1)} .mnote`); await p.type('here');
    await p.tap(`${el(1)} button.pin`);
    check('(b) …and Pin, from the moment\'s own box', (await saved(p))['clip-1']?.moments?.[0]?.note === 'here', JSON.stringify((await saved(p))['clip-1']?.moments));
    await p.tap(`${el(1)} .note`);
    await p.tap(`${el(1)} p.meta`);
    check('(b) a tap that is on no button still closes the keyboard', await p.evaluate('document.activeElement===document.body'), await p.evaluate('document.activeElement.className||document.activeElement.tagName'));
    await p.close();
  }

  // ─── duels.html ────────────────────────────────────────────────────────────
  const duelFile = path.join(dir, 'duels.html');
  const clips = Object.fromEntries(['1', '2', '3'].map(n => [`c${n}`, { video: `${n}.webm` }]));
  const pairs = [{ pair: 1, a: 'c1', b: 'c2' }, { pair: 2, a: 'c3', b: 'c1' }];
  fs.writeFileSync(duelFile, duelPage({ title: 'Test', seed: 7, seconds: 2, champion: null, clips, pairs }));
  const pick = n => `[data-strength="${n}"]`, side = s => `.side[data-side="${s}"] video`;
  const locked = p => p.evaluate(`[].every.call(document.querySelectorAll('.pick'),function(b){return b.disabled})&&document.getElementById('next').disabled`);
  const stored = p => p.evaluate(`JSON.parse(localStorage.getItem('reelreader-duels:Test:7:2')||'[]')`);
  const play = async (p, s) => { await p.evaluate(`document.querySelector('${side(s)}').play()`); };
  const played = async p => { for (const s of ['a', 'b']) { await play(p, s); if (!await p.until(`document.querySelector('${side(s)}').currentTime>1.4`)) return false; } return p.until(`!document.querySelector('.pick').disabled`, 3000); };
  {
    const p = await openPage(browser, duelFile);
    await p.go();
    await p.tap(pick(4));
    check('(c) a pick is locked before either clip has played', await locked(p) && !(await stored(p)).length);
    await p.until(`document.querySelector('${side('b')}').readyState>=1`);
    await play(p, 'a'); await p.until(`document.querySelector('${side('a')}').currentTime>1.4`);
    await p.evaluate(`(function(){var v=document.querySelector('${side('b')}');v.currentTime=4})()`); await wait(400);
    check('(c) …and with one played and the other only dragged along its bar', await locked(p));
    check('(c) both played: it opens', await played(p));
    check('(c) …the one started last is the only one playing', await p.evaluate(`document.querySelector('${side('a')}').paused&&!document.querySelector('${side('b')}').paused`));
    await p.tap(pick(5)); await p.tap('.side[data-side="b"] .wow');
    await p.go();
    const one = await stored(p);
    check('(c) the pick is kept over a reload, which opens at the next pair', one.length === 1 && one[0].win === 'b' && one[0].strength === 5 && one[0].wow.join() === 'b' && await p.evaluate(`document.getElementById('count').textContent==='1 of 2'&&/3\\.webm$/.test(document.querySelector('${side('a')}').src)`), JSON.stringify(one));
    check('(c) …locked again there', await locked(p));
    await played(p);
    await p.tap(pick(3)); await p.tap('#next');
    const f = await p.evaluate(`JSON.parse(document.getElementById('dump').value)`);
    check('(c) the file at the end has both picks in the round\'s shape', f.reelreader === 'duels' && f.pairs.length === 2 && f.picks.map(x => x.win).join() === 'b,tie' && f.kind === 'person', JSON.stringify(f.picks));
    check('(e) duels.html: no error, nothing asked of the network, no wider than the phone', !p.errors().length && !p.asked().length && await p.evaluate('document.documentElement.scrollWidth<=innerWidth'), [...p.errors(), ...p.asked()].join('; '));
    await p.evaluate('localStorage.clear()');
    await p.close();
  }
  {
    const p = await openPage(browser, duelFile, { keyboard: true });
    await p.go(); await played(p);
    await p.tap('[data-why="other"]'); await p.type('the slow one');
    const typing = await p.evaluate('document.activeElement.id');
    await p.tap(pick(1));
    const d = (await stored(p))[0];
    check('(d) a pick tapped while the own-words box is open lands with one tap', typing === 'note' && d?.win === 'a' && d.strength === 1, JSON.stringify(d));
    await p.tap('#next');
    const e = (await stored(p))[0];
    check('(d) …and Next keeps the words and moves on', e?.note === 'the slow one' && await p.evaluate(`/3\\.webm$/.test(document.querySelector('${side('a')}').src)`), JSON.stringify(e));
    await p.close();
  }
} catch (e) {
  check('the pages were driven to the end', false, e.stack);
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
