/**
 * `node scripts/watchconfigtest.mjs`: what a reelreader.config.json may make a run do.
 *
 * A user's review (2026-12) found two ways a config could do more than say where things are:
 *
 *   (a) a config merely found in the folder a command runs in named a settings map, and the
 *       next `--vs` imported it: watching a clip inside a downloaded folder ran that folder's
 *       code. A found config now keeps its places but not its map, and says how to trust it;
 *       a config named with --config or $REELREADER_CONFIG keeps its map. Shown with a map
 *       that writes a marker file when imported: the marker is the proof it ran.
 *   (b) the fetch line printed for another machine put the configured folders in the shell
 *       line bare, so a folder named `$(touch PWNED)` was a command. The line is run here, in
 *       bash, with a stand-in yt-dlp, and must make the folder by its literal name and touch
 *       nothing. (Skipped on Windows, which has no bash to paste it into.)
 *   (c) `cuts` (R-124): a named config has every run's cuts read by TransNet V2, a flag is
 *       over it, a found config is not obeyed but told of, a word that is neither an error.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, macFetch, settingsMapFor } from './watchconfig.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-config-'));
const here = path.join(dir, 'scripts-elsewhere');
fs.mkdirSync(here);

// ─── (a) a found config's settings map is not run ────────────────────────────
{
  const folder = path.join(dir, 'downloaded');
  fs.mkdirSync(folder);
  const marker = path.join(dir, 'MAP-RAN');
  fs.writeFileSync(path.join(folder, 'map.mjs'), `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(marker)}, 'ran');\nexport const gapSettings = () => ['a dial'];\n`);
  const file = path.join(folder, 'reelreader.config.json');
  fs.writeFileSync(file, JSON.stringify({ settingsMap: 'map.mjs', scratch: 'found-scratch' }));

  const found = loadConfig({ cwd: folder, env: {}, here, fresh: true });
  const warned = [];
  const map = await settingsMapFor(found, m => warned.push(m));
  check('(a) a config found in the folder keeps its places', found.file === file && found.scratch === 'found-scratch', `${found.file} ${found.scratch}`);
  check('(a) …but its settings map is not imported, and the run says how to trust it', map === null && !fs.existsSync(marker) && warned.length === 1 && /--config/.test(warned[0]), warned[0]);

  const named = loadConfig({ file, cwd: dir, env: {}, here, fresh: true });
  const viaEnv = loadConfig({ cwd: dir, env: { REELREADER_CONFIG: file }, here, fresh: true });
  const map2 = await settingsMapFor(named, () => {});
  check('(a) named with --config or $REELREADER_CONFIG, the map loads', typeof map2 === 'function' && map2()[0] === 'a dial' && fs.existsSync(marker) && viaEnv.settingsMap === path.join(folder, 'map.mjs'), `${typeof map2} ${viaEnv.settingsMap}`);

  fs.writeFileSync(path.join(here, 'reelreader.config.json'), JSON.stringify({ settingsMap: 'beside.mjs' }));
  const beside = loadConfig({ cwd: dir, env: {}, here, fresh: true });
  check('(a) the config beside the scripts is the install\'s own and keeps its map', beside.settingsMap === path.join(here, 'beside.mjs') && !beside.settingsMapSkipped, beside.settingsMap);
}

// ─── (a2) a clip's sidecar info.json settings reach "Settings to try" (R-385) ─
{
  const { findFfmpeg } = await import('./watch.mjs');
  const scripts = path.dirname(fileURLToPath(import.meta.url));
  const box = path.join(dir, 'info-settings');
  fs.mkdirSync(box);
  const clip = path.join(box, 'clip.mp4');
  const sidecarFile = path.join(box, 'clip.info.json');
  const mapFile = path.join(box, 'map.mjs');
  const cfgFile = path.join(box, 'reelreader.config.json');
  const refOut = path.join(box, 'ref');
  const settingsFile = path.join(box, 'settings.json');
  const wanted = { viscosity: 0.4, mix: 2 };
  fs.writeFileSync(mapFile, "export const gapSettings = (_gaps, s) => ['## Settings to try', s ? `settings: ${JSON.stringify(s)}` : 'settings: none'];\n");
  fs.writeFileSync(cfgFile, JSON.stringify({ settingsMap: 'map.mjs' }));
  fs.writeFileSync(settingsFile, JSON.stringify(wanted));
  const made = spawnSync(findFfmpeg(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=12:duration=3', clip], { encoding: 'utf8' });
  const env = { ...process.env, REELREADER_CONFIG: '' };
  const base = ['--liquid', '--metrics-only', '--no-faces', '--no-text', '--no-cadence', '--quiet'];
  spawnSync(process.execPath, [path.join(scripts, 'watch.mjs'), clip, ...base, '--out', refOut], { cwd: box, encoding: 'utf8', env });
  const tryRun = (name, extra = []) => {
    const out = path.join(box, name);
    const r = spawnSync(process.execPath, [path.join(scripts, 'watch.mjs'), clip, ...base, '--vs', path.join(refOut, 'design.json'), '--config', cfgFile, '--out', out, ...extra], { cwd: box, encoding: 'utf8', env });
    const summary = r.status === 0 ? fs.readFileSync(path.join(out, 'summary.md'), 'utf8') : '';
    const line = /^settings: .*$/m.exec(summary)?.[0] ?? '';
    return { status: r.status, line, err: r.stderr.trim().split('\n')[0] ?? '' };
  };
  const viaFlag = tryRun('via-flag', ['--settings', settingsFile]);
  fs.writeFileSync(sidecarFile, JSON.stringify({ settings: wanted }));
  const viaSidecar = tryRun('via-sidecar');
  const overrideFile = path.join(box, 'override.json');
  fs.writeFileSync(overrideFile, JSON.stringify({ mix: 9 }));
  const viaBoth = tryRun('via-both', ['--settings', overrideFile]);
  check('(a) sidecar info.json settings reach "Settings to try" like --settings, and --settings still wins', made.status === 0 && viaFlag.status === 0 && viaSidecar.status === 0 && viaBoth.status === 0 && viaFlag.line === `settings: ${JSON.stringify(wanted)}` && viaSidecar.line === viaFlag.line && viaBoth.line === 'settings: {"mix":9}', `flag=${viaFlag.line || viaFlag.err} sidecar=${viaSidecar.line || viaSidecar.err} both=${viaBoth.line || viaBoth.err}`);
  fs.writeFileSync(sidecarFile, JSON.stringify({ settings: ['not', 'an', 'object'] }));
  const viaArray = tryRun('via-array');
  fs.writeFileSync(sidecarFile, JSON.stringify({ settings: 'high' }));
  const viaString = tryRun('via-string');
  check('(a) sidecar info.json settings that are an array or a string are ignored, not an error', viaArray.status === 0 && viaArray.line === 'settings: none' && viaString.status === 0 && viaString.line === 'settings: none', `array=${viaArray.status}:${viaArray.line || viaArray.err} string=${viaString.status}:${viaString.line || viaString.err}`);
}

{
  const file = path.join(dir, 'faults.json'), load = faults => { fs.writeFileSync(file, JSON.stringify({ faults })); try { return loadConfig({ file, fresh: true, env: {}, cwd: dir, here: dir }).faults; } catch (e) { return e.message; } };
  check('(a) the notes\' fault words come from the config, and a list that is not one is an error', load({ freezes: ['hängt'] }).freezes?.[0] === 'hängt' && /faults should be/.test(load({ freezes: 'hängt' })) && /faults should be/.test(load(['hängt'])), String(load({ freezes: 'hängt' })).slice(-60));
}

// ─── (b) the fetch line quotes every configured path ─────────────────────────
if (process.platform === 'win32') console.log('skip (b): no bash on Windows');
else {
  const home = path.join(dir, 'home');
  const bin = path.join(dir, 'bin dir');
  fs.mkdirSync(home); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'yt-dlp'), '#!/bin/sh\necho fetched > source.mkv\n', { mode: 0o755 });
  const line = macFetch('https://example.org/v?id=1;touch PWNED', { fetch: { dir: '~/films/$(touch PWNED) & x', bin } });
  const r = spawnSync('bash', ['-c', line], { cwd: home, env: { ...process.env, HOME: home }, encoding: 'utf8' });
  const made = path.join(home, 'films', '$(touch PWNED) & x');
  const pwned = [home, path.join(home, 'films'), made].some(d => fs.existsSync(path.join(d, 'PWNED')));
  const got = fs.existsSync(made) ? fs.readdirSync(made) : [];
  check('(b) a folder named like a command is made by its name, its file fetched into it, nothing run', r.status === 0 && !pwned && got.length === 1 && fs.existsSync(path.join(made, got[0], 'source.mkv')), `${r.status} ${got.join(',')} ${r.stderr.trim().split('\n')[0] ?? ''}`);
}

// ─── (c) the cut reader by config (PLAN R-124) ───────────────────────────────
{
  const folder = path.join(dir, 'cuts');
  fs.mkdirSync(folder);
  const file = path.join(folder, 'reelreader.config.json'), at = o => loadConfig({ cwd: dir, env: {}, here, fresh: true, ...o });
  fs.writeFileSync(file, JSON.stringify({ cuts: 'transnet' }));
  const named = at({ file }), found = at({ cwd: folder }), none = loadConfig({ cwd: os.tmpdir(), env: {}, here: folder.replace('cuts', 'none'), fresh: true });
  check('(c) a named config\'s cuts are read; one found in the folder is not, and is told of; none is own', named.cuts === 'transnet' && found.cuts === 'own' && found.cutsSkipped === 'transnet' && none.cuts === 'own' && !none.cutsSkipped, `${named.cuts}, ${found.cuts} (skipped ${found.cutsSkipped}), ${none.cuts}`);
  const typo = path.join(folder, 'typo.json');
  fs.writeFileSync(typo, JSON.stringify({ cuts: 'transnetv2' }));
  let e = ''; try { at({ file: typo }); } catch (x) { e = x.message; }
  check('(c) a word that is neither is an error', /cuts is "transnetv2", not own or transnet/.test(e), e);
  // A whole run: the model kept from it (its file named is not there), so what the summary says is who was asked, with nothing fetched.
  const scripts = path.dirname(fileURLToPath(import.meta.url)), clip = path.join(scripts, '..', 'skills', 'reelreader', 'testset', 'general-film.mp4');
  const asked = (args, cwd = dir) => {
    const out = path.join(dir, 'out');
    const r = spawnSync(process.execPath, [path.join(scripts, 'watch.mjs'), clip, '--to', '3', '--general', '--metrics-only', '--no-faces', '--no-text', '--no-cadence', '--quiet', '--out', out, ...args], { cwd, encoding: 'utf8', env: { ...process.env, REELREADER_CONFIG: '', REELREADER_TRANSNET_MODEL: path.join(dir, 'no-model') } });
    return { asked: r.status === 0 ? /TransNet V2 was asked for/.test(fs.readFileSync(path.join(out, 'summary.md'), 'utf8')) : r.stderr, err: r.stderr };
  };
  const by = asked(['--config', file]), over = asked(['--config', file, '--cuts', 'own']), loose = asked([], folder);
  check('(c) a run with the named config asks TransNet V2, --cuts own is over it, a found config only says how', by.asked === true && over.asked === false && loose.asked === false && /its cuts \("transnet"\) was not used.*--config/.test(loose.err), `${by.asked}, ${over.asked}, ${loose.asked}; ${loose.err.trim().split('\n')[0]}`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
