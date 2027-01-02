/**
 * Advanced mode: the describers (PLAN R-62), the reads reelreader cannot make
 * from pixels and loudness alone, each one optional, all of them writing to
 * one evidence file, `describe.json`, beside the watch's other files.
 *
 * Who asked: the owner (2026-11-29) wanted "an advanced mode that can do
 * deeper analysis if the user connects their own model locally or on" a cloud
 * account of their own, and "so we never pay for other people's work". The
 * plain watch stays what it was, needs nothing installed and costs nothing.
 * `reelreader --advanced <clip>` runs the watch, then every describer that is
 * connected on this machine; `reelreader advanced --check` lists them, what is
 * connected and how to connect the rest.
 *
 * A describer is a plain object:
 *
 *   name       'sound', 'speech', ...
 *   version    a whole number, raised when what it writes changes (the cache
 *              keys on it, so old answers are not served for new code)
 *   where      'local' (nothing leaves the machine), 'cloud' (the footage or a
 *              part of it is sent to a provider, on the user's own account),
 *              'agent' (notes an agent wrote)
 *   aspects    what it reads ('sound', 'speech', ...)
 *   hears      true when it reads the sound: a clip with no sound track, or a
 *              silent one, is then answered "no sound" without running it
 *              (whisper writes words nobody said into silence)
 *   unit       'shot' (run once a shot, each shot cached on its own) or 'clip'
 *              (once over the whole span: speech, where a word runs over a cut)
 *   model      a string, or a function of the environment giving one: which
 *              weights answered (the cache keys on it)
 *   prompt     optional: what it was asked (the cache keys on it)
 *   connected(env)  { ok, what } when it can run here, { ok: false, how } when
 *              not, `how` saying what to install or set
 *   estimate(job)   { seconds, usd } before it runs
 *   run(job)        its evidence: [{ t0, t1, aspect, value, confidence, ... }]
 *
 * and a job is { file, ff, t0, t1, shot, env, audio() }, where audio() is the
 * span's sound as 16 kHz mono float samples. The sound is decoded a stretch
 * at a time (WINDOW seconds) and shared by the units inside it: whole, it was
 * 230 MB for an hour of film, held to the end of the run (PLAN R-63c), and one
 * decode a shot would start ffmpeg a thousand times for a feature.
 *
 * The evidence. describe.json holds which describers ran (with their model,
 * where they ran, how many calls they made and how many answers came from the
 * cache), which were missing and why, what left the machine (nothing, for
 * every describer here), and the items, each with its shot (the shot its
 * middle falls in, from the watch's shot list) and the describer that said
 * it. An item is evidence with a source, not a measure: "the sound model
 * hears music here at 0.81" is what a reader may say, and the skill's words
 * guide keeps it that way.
 *
 * The cache. A model run is the slow part (a second of sound in about 0.1 s
 * for the sound model; whisper about a tenth of the span), and the same clip
 * is read more than once. Each answer is kept under the cache folder's
 * describe/, keyed by the SHA-256 of the clip's bytes, the unit's span, the
 * describer's name, version, model and prompt; a second run of the same clip
 * makes no describer calls (the test holds it at zero). A changed file, a new
 * model or a new version is a new key.
 *
 * Keys. A describer that runs on someone's account reads its key with
 * userKey(): from the environment, or on a Mac from the login Keychain
 * (`security add-generic-password -s reelreader -a NAME -w`), and from
 * nowhere else. Not from reelreader.config.json, which people commit and
 * share; never written to the evidence or a log; and reelreader ships no key
 * and calls no service of its own for anyone. There is no cloud describer
 * yet (R-66); the rule is here first so the first one cannot be written
 * without it.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { cacheDir } from './watchscale.mjs';
import { loadSound, soundModelHere, yamnetScores, soundSpans, NO_STREAM, RATE, SOUND_MODEL } from './watchsound.mjs';
import { speechDescriber } from './watchspeech.mjs';

export const DESCRIBE_VERSION = 1;
/** Seconds of sound decoded at once; only a single shot longer than this asks for more. */
export const WINDOW = 600;

/** A user's key for a provider: the environment, else (macOS) the login Keychain's `reelreader` item of that name. Never a config file. */
export function userKey(name, { env = process.env, platform = process.platform, keychain = defaultKeychain } = {}) {
  if (env[name]) return env[name];
  if (platform === 'darwin') return keychain(name) || null;
  return null;
}
function defaultKeychain(name) {
  const r = spawnSync('security', ['find-generic-password', '-s', 'reelreader', '-a', name, '-w'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
}

/** The sound describer: YAMNet over each shot's sound (scripts/watchsound.mjs). */
export const soundDescriber = {
  name: 'sound',
  version: 1,
  where: 'local',
  aspects: ['sound'],
  hears: true,
  unit: 'shot',
  model: () => `yamnet-${SOUND_MODEL.sha256.slice(0, 12)}`,
  connected(env = process.env) {
    return { ok: true, what: soundModelHere(env) ? `YAMNet (${SOUND_MODEL.file}, in the cache)` : `YAMNet (${SOUND_MODEL.file}, ${(SOUND_MODEL.bytes / 1e6).toFixed(1)} MB, fetched once on first use)` };
  },
  estimate: job => ({ seconds: (job.t1 - job.t0) * 0.15, usd: 0 }),
  async run(job) {
    const { net, names } = await loadSound({ env: job.env });
    const wave = await job.audio();
    if (!wave.length) return [];
    return soundSpans(yamnetScores(net, wave), names, { t0: job.t0, end: job.t1 })
      .map(s => ({ t0: +s.t0.toFixed(2), t1: +s.t1.toFixed(2), aspect: 'sound', value: s.value, confidence: s.confidence }));
  },
};

/** Every describer reelreader has, in the order they run. */
export const DESCRIBERS = Object.freeze([soundDescriber, speechDescriber]);

const sha = x => crypto.createHash('sha256').update(x).digest('hex');

/** The SHA-256 of a file's bytes, streamed. */
export function fileHash(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/**
 * The clip's sound, 16 kHz mono float32, from t0 to t1 (whole clip when t1 is
 * Infinity). first_pts=0, as the watch's own decode has it: a track that
 * starts after the picture is padded with silence up to its start. Without it
 * the samples are simply handed over from the first one, and everything heard
 * is placed early by the gap.
 */
export function decodeSound(ff, file, t0 = 0, t1 = Infinity) {
  return new Promise((resolve, reject) => {
    const args = ['-v', 'error', ...(t0 > 0 ? ['-ss', String(t0)] : []), ...(Number.isFinite(t1) ? ['-t', String(t1 - t0)] : []), '-i', file, '-vn', '-ac', '1', '-af', `aresample=${RATE}:first_pts=0`, '-ar', String(RATE), '-f', 'f32le', 'pipe:1'];
    const p = spawn(ff, args, { windowsHide: true });
    const parts = []; let err = '';
    p.stdout.on('data', d => parts.push(d));
    p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0 && !parts.length) {
        // no sound track is no sound, not a failure
        if (NO_STREAM.test(err)) return resolve(new Float32Array(0));
        return reject(new Error(`ffmpeg could not decode the sound: ${err.trim().split('\n').pop()}`));
      }
      const b = Buffer.concat(parts);
      const f = new Float32Array(b.byteLength >> 2);
      for (let i = 0; i < f.length; i++) f[i] = b.readFloatLE(i * 4);
      resolve(f);
    });
  });
}

/**
 * A reader of spans that keeps one stretch of decoded sound: a span inside it
 * is a view of it, one outside drops it and decodes from there. `decode` is a
 * parameter so the test can count what was asked for.
 */
export function soundWindow(decode, window = WINDOW) {
  let at = 0, to = -1, wave = null;
  return async (t0, t1) => {
    if (!wave || t0 < at || t1 > to) {
      wave = null; // let go of the last stretch before the next is decoded
      const end = Math.max(t1, t0 + window);
      wave = await decode(t0, end);
      at = t0; to = end;
    }
    const i = Math.round((t0 - at) * RATE);
    return wave.subarray(Math.min(i, wave.length), Number.isFinite(t1) ? Math.min(wave.length, i + Math.round((t1 - t0) * RATE)) : wave.length);
  };
}

const modelOf = (d, env) => (typeof d.model === 'function' ? d.model(env) : d.model ?? '');

/**
 * Run every connected describer on a clip and write describe.json in `out`.
 *
 *   file, ff      the clip and the ffmpeg to decode it with
 *   shots         the watch's shots ([{ n, start, length }]), or none: one unit, the span
 *   from, end     the span watched (seconds)
 *   list          the describers (DESCRIBERS)
 *   env           where keys and folders are read from
 *   heard         false when the watch found no sound track, or a silent one
 *   cache         false to neither read nor write the cache
 *
 * Returns { doc, lines }: the evidence as written and the summary's lines.
 */
export async function describe({ file, ff, shots = null, from = 0, end = null, out = null, list = DESCRIBERS, env = process.env, heard = true, cache = true, log = () => {} } = {}) {
  const clip = await fileHash(file);
  const dir = path.join(cacheDir(env), 'describe');
  const spanEnd = end ?? Infinity;
  const units = (shots?.length ? shots.map(s => ({ shot: s.n, t0: s.start, t1: s.start + s.length })) : [{ shot: 1, t0: from, t1: spanEnd }]);
  const slice = soundWindow((a, b) => decodeSound(ff, file, a, b));
  const ran = [], missing = [], items = [];
  for (const d of list) {
    const c = d.connected(env);
    if (!c.ok) { missing.push({ name: d.name, where: d.where, aspects: d.aspects, how: c.how }); continue; }
    const model = modelOf(d, env);
    const row = { name: d.name, version: d.version, where: d.where, aspects: d.aspects, model, what: c.what, calls: 0, cached: 0, seconds: 0, usd: 0, error: null };
    if (d.hears && !heard) { ran.push({ ...row, silent: true }); continue; }
    const jobs = d.unit === 'clip' ? [{ shot: null, t0: from, t1: Number.isFinite(spanEnd) ? spanEnd : units.at(-1).t1 }] : units;
    const t = Date.now();
    for (const u of jobs) {
      const t1 = Number.isFinite(u.t1) ? u.t1 : u.t0 + (await slice(u.t0, Infinity)).length / RATE;
      const key = sha(JSON.stringify([clip, +u.t0.toFixed(3), +t1.toFixed(3), d.name, d.version, model, d.prompt ?? '']));
      const kept = path.join(dir, `${key}.json`);
      let got = null;
      if (cache) try { got = JSON.parse(fs.readFileSync(kept, 'utf8')); row.cached++; } catch { /* not cached */ }
      if (!got) {
        const job = { file, ff, t0: u.t0, t1, shot: u.shot, env, audio: () => slice(u.t0, t1) };
        const est = d.estimate?.(job) ?? { usd: 0 };
        row.usd += est.usd ?? 0;
        try { got = await d.run(job); row.calls++; } catch (e) { row.error = e.message; log(`${d.name}: ${e.message}`); break; }
        if (cache) try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(kept + '.part', JSON.stringify(got)); fs.renameSync(kept + '.part', kept); } catch { /* an unwritable cache costs a run next time */ }
      }
      for (const it of got) items.push({ shot: shotAt(units, (it.t0 + it.t1) / 2), ...it, describer: d.name });
    }
    row.seconds = +((Date.now() - t) / 1000).toFixed(1);
    row.what = d.connected(env).what ?? row.what; // as it stands after the run (a model fetched on first use is now in the cache)
    ran.push(row);
  }
  items.sort((a, b) => a.t0 - b.t0 || a.describer.localeCompare(b.describer));
  const doc = {
    describe: DESCRIBE_VERSION,
    file: path.basename(file),
    clip: clip.slice(0, 16),
    span: { from, end: Number.isFinite(spanEnd) ? spanEnd : null },
    ran,
    missing,
    sent: ran.filter(r => r.where === 'cloud').map(r => ({ describer: r.name, model: r.model })),
    items,
  };
  if (out) fs.writeFileSync(path.join(out, 'describe.json'), JSON.stringify(doc, null, 1) + '\n');
  return { doc, lines: describeLines(doc) };
}

/** The shot whose span holds time t (the last one at or before it). */
function shotAt(units, t) {
  let n = units[0]?.shot ?? null;
  for (const u of units) if (u.t0 <= t + 1e-9) n = u.shot;
  return n;
}

const s1 = v => `${v.toFixed(1)} s`;

/** The summary's lines: what each describer found, in a sentence or two, and what was missing. */
export function describeLines(doc) {
  const lines = [];
  for (const r of doc.ran) {
    const mine = doc.items.filter(i => i.describer === r.name);
    const head = `- ${r.name} (${r.what}; ${r.calls} run${r.calls === 1 ? '' : 's'}, ${r.cached} from the cache${r.where === 'local' ? ', nothing left this machine' : ''})`;
    if (r.error) { lines.push(`${head}: failed: ${r.error}`); continue; }
    if (r.silent) { lines.push(`- ${r.name}: not run, the clip has no sound`); continue; }
    if (r.name === 'sound') {
      const by = new Map();
      for (const i of mine) by.set(i.value, (by.get(i.value) ?? 0) + (i.t1 - i.t0));
      const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 6);
      lines.push(`${head}: ${top.length ? top.map(([v, s]) => `${v} ${s1(s)}`).join(', ') : 'nothing heard over the bar'}`);
      continue;
    }
    if (r.name === 'speech') {
      const words = mine.map(i => i.value);
      lines.push(`${head}: ${words.length ? `${words.length} words, from ${s1(mine[0].t0)}: "${words.slice(0, 40).join(' ')}${words.length > 40 ? ' ...' : ''}"` : 'no speech'}`);
      continue;
    }
    lines.push(`${head}: ${mine.length} item${mine.length === 1 ? '' : 's'}`);
  }
  for (const m of doc.missing) lines.push(`- ${m.name}: not connected; ${m.how}`);
  return lines;
}

/** `reelreader advanced --check`: each describer, connected or how to connect it. Returns the exit code. */
export function checkCommand({ list = DESCRIBERS, env = process.env, print = console.log } = {}) {
  print('reelreader advanced mode: the describers on this machine');
  for (const d of list) {
    const c = d.connected(env);
    print(`- ${d.name} (${d.aspects.join(', ')}; ${d.where}${d.where === 'local' ? ', nothing leaves this machine' : ''}): ${c.ok ? `connected: ${c.what}` : `not connected; ${c.how}`}`);
  }
  print('Run `reelreader --advanced <clip>` to read a clip with every connected describer; the evidence goes to describe.json beside the watch.');
  print('Cloud describers, when there are any, run only on your own account: a key from your environment or your Keychain, never one of ours.');
  return 0;
}

/** The `advanced` verb. */
export async function command(argv, { env = process.env, print = console.log } = {}) {
  if (argv.includes('--check') || argv.length === 0) return checkCommand({ env, print });
  print('usage: reelreader advanced --check   (to read a clip: reelreader --advanced <clip>)');
  return 2;
}
