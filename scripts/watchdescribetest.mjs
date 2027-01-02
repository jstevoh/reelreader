#!/usr/bin/env node
/**
 * Known answers for advanced mode (scripts/watchdescribe.mjs, watchsound.mjs,
 * watchspeech.mjs; PLAN R-62 and R-63).
 *
 *   (a) the .h5 reader: YAMNet's weights file reads as its 110 arrays, the
 *       first layer's kernel 3x3x1x32, the classifier 1024x521;
 *   (b) the sound model against TensorFlow: a made 12 s waveform (made here,
 *       in JavaScript, so every machine makes the same samples: 3 s of a
 *       440 Hz sine, 3 s of white noise, 3 s of a C major arpeggio with three
 *       harmonics, 3 s of silence) was run once through the authors' own
 *       yamnet.py on TensorFlow 2 while this was written; its top class and
 *       score for each of the 24 patches are kept below. This network must
 *       name the same top class in every patch and score it within 0.001;
 *   (c) the same waveform by seconds: the patches wholly inside each part
 *       read a tone (Telephone, Dial tone, Sine wave, Beep, ...), noise,
 *       music, silence; the spans join neighbours of one class and are timed
 *       on the clip's clock;
 *   (d) the describer layer with a stand-in describer (CI has no models but
 *       the sound one): describe.json is written with the describers that
 *       ran, those missing and how to connect them, and every item with its
 *       shot; a second run makes zero describer calls and the same items; a
 *       new describer version makes the calls again;
 *   (e) nothing installed: with no describer connected the run passes and
 *       describe.json names each one missing;
 *   (f) keys: a key is read from the environment (or the Keychain on a Mac),
 *       never from reelreader.config.json, and never appears in describe.json
 *       or the summary's lines;
 *   (g) the speech describer through a stand-in whisper.cpp (a script that
 *       answers as whisper-cli does): the words, their clip times and
 *       confidences; [BLANK_AUDIO] dropped; no program or no model is "not
 *       connected" with what to do;
 *   (h) a made video of two shots (a 440 Hz tone over red, then noise over
 *       blue) watched with --advanced: shot 1's sound is a tone, shot 2's
 *       noise, in describe.json and the summary's "Advanced reads";
 *       `reelreader advanced --check` lists both describers;
 *   (j) the sound's clock and its absence: a track that starts 2 s after the
 *       picture is heard 2 s in, by both describers' decodes; a long clip is
 *       decoded a stretch at a time and each unit gets its own samples; a clip
 *       with no sound track, or a silent one, runs no model and says so, and
 *       --from keeps the clip's clock;
 *   (i) real speech, where whisper.cpp, a model and a text-to-speech program
 *       (`say` on a Mac, espeak-ng elsewhere) are installed: a known script
 *       spoken and read back at under 15% word error. Where they are not, it
 *       prints what was missing; the owner's Mac runs it (the PR says the
 *       number it gave).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findFfmpeg } from './watch.mjs';
import { readH5, yamnetNet, yamnetScores, soundSpans, loadSound, SOUND_MODEL } from './watchsound.mjs';
import { describe, describeLines, decodeSound, soundWindow, userKey, checkCommand, DESCRIBERS, soundDescriber } from './watchdescribe.mjs';
import { speechDescriber, whisperWords, dtwPreset, findWhisper, findWhisperModel } from './watchspeech.mjs';
import { cacheDir } from './watchscale.mjs';
import { whichBin, WINDOWS } from './watchtools.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'describetest-'));
const FF = findFfmpeg();

/** The made waveform of (b): sine, noise, arpeggio, silence, 3 s each at 16 kHz. */
function madeWave() {
  const R = 16000, n = 3 * R, out = new Float32Array(4 * n);
  // mulberry32, seed 1: the same noise on every machine
  let a = 1; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < n; i++) {
    const t = i / R;
    out[i] = 0.5 * Math.sin(2 * Math.PI * 440 * t);
    out[n + i] = 0.3 * (rnd() * 2 - 1);
    const k = Math.floor((t * 4) % 4), F = 261.63 * Math.pow(2, [0, 4, 7, 12][k] / 12);
    out[2 * n + i] = 0.3 * Math.exp(-6 * (t % 0.25)) * (Math.sin(2 * Math.PI * F * t) + 0.5 * Math.sin(4 * Math.PI * F * t) + 0.25 * Math.sin(6 * Math.PI * F * t));
  }
  return out;
}

// TensorFlow 2 running tensorflow/models' research/audioset/yamnet/yamnet.py
// (yamnet_frames_model, the weights in yamnet.h5) on madeWave(): each patch's
// top class and its score. The largest difference over all 24 x 521 scores
// from this file's network was 0.00021 when it was written.
const TF = [['Telephone', 0.99657], ['Telephone', 0.99637], ['Telephone', 0.99654], ['Telephone', 0.9965], ['Telephone', 0.99646], ['Sidetone', 0.72062], ['Noise', 0.43962], ['White noise', 0.65185], ['White noise', 0.45763], ['White noise', 0.41558], ['White noise', 0.50466], ['Noise', 0.23621], ['Music', 0.44818], ['Music', 0.63143], ['Music', 0.81006], ['Synthesizer', 0.62361], ['Music', 0.99035], ['Synthesizer', 0.26368], ['Beep, bleep', 0.29738], ['Silence', 1.0], ['Silence', 1.0], ['Silence', 1.0], ['Silence', 1.0], ['Silence', 1.0]];
const TONE = /^(Telephone|Dial tone|Busy signal|Sine wave|Beep, bleep|Sidetone|Tuning fork|Ringtone|Chirp tone|Hum)$/;
const NOISE = /^(White noise|Noise|Pink noise|Static|Waterfall|Water|Environmental noise)$/;
const MUSIC = /^(Music|Synthesizer|Electronic music|Musical instrument|Keyboard \(musical\)|Piano|Electronic organ|Organ)$/;

// ─── (a), (b), (c) the sound model ──────────────────────────────────────────
let sound = null;
try { sound = await loadSound(); } catch (e) { check('the sound model is fetched (or named by REELREADER_SOUND_MODEL)', false, e.message); }
if (sound) {
  const h5 = readH5(fs.readFileSync(path.join(cacheDir(), SOUND_MODEL.file)));
  check('(a) the .h5 reads as 110 arrays', h5.size === 110, `${h5.size}`);
  check('(a) layer1 kernel 3x3x1x32, classifier 1024x521', h5.get('layer1/conv/layer1/conv/kernel:0')?.shape.join('x') === '3x3x1x32' && h5.get('logits/logits/kernel:0')?.shape.join('x') === '1024x521');

  const t = Date.now();
  const rows = yamnetScores(sound.net, madeWave());
  const ms = Date.now() - t;
  check('(b) 24 patches from 12 s, as TensorFlow made', rows.length === 24, `${rows.length}`);
  const top = rows.map(s => { let k = 0; for (let j = 1; j < s.length; j++) if (s[j] > s[k]) k = j; return [sound.names[k], s[k]]; });
  const same = top.filter((x, i) => x[0] === TF[i]?.[0]).length;
  const worst = Math.max(...top.map((x, i) => Math.abs(x[1] - (TF[i]?.[1] ?? 9))));
  check('(b) the top class in every patch is TensorFlow\'s', same === 24, `${same}/24`);
  check('(b) its score within 0.001 of TensorFlow\'s', worst < 0.001, `largest difference ${worst.toFixed(5)}`);
  console.log(`     (12 s of sound in ${ms} ms)`);

  const inside = (a, b) => top.filter((_, i) => i * 0.48 >= a && i * 0.48 + 0.96 <= b).map(x => x[0]);
  const parts = [['tone', 0, 3, TONE], ['noise', 3, 6, NOISE], ['music', 6, 9, MUSIC], ['silence', 9, 12, /^Silence$/]];
  for (const [what, a, b, re] of parts) {
    const got = inside(a, b);
    check(`(c) ${a} to ${b} s reads ${what}`, got.length >= 3 && got.every(n => re.test(n)), got.join(', '));
  }
  const spans = soundSpans(rows, sound.names, { t0: 100, end: 112 });
  check('(c) spans tile the clip on its clock: the first from 100, Silence to the end', spans[0].t0 === 100 && spans.at(-1).value === 'Silence' && Math.abs(spans.at(-1).t1 - 112) < 1e-6, spans.map(s => `${s.value} ${s.t0.toFixed(2)}-${s.t1.toFixed(2)}`).join('; '));
  check('(c) neighbours of one class join: one Telephone span 100 to about 102.6', spans.filter(s => s.value === 'Telephone').length === 1 && Math.abs(spans[0].t1 - 102.64) < 0.01, `${spans[0].value} to ${spans[0].t1.toFixed(2)}`);
}

// ─── (d) the layer, with a stand-in ─────────────────────────────────────────
// A clip to hash (its bytes key the cache) and two shots of it.
const clip = path.join(tmp, 'still.mkv');
spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=gray:s=160x90:d=4:r=10', '-f', 'lavfi', '-i', 'sine=f=300:d=4:sample_rate=16000', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', clip]);
let calls = 0;
const standin = (version = 1) => ({
  name: 'standin', version, where: 'local', aspects: ['test'], unit: 'shot', model: 'standin-1',
  connected: () => ({ ok: true, what: 'a stand-in' }),
  estimate: () => ({ seconds: 0, usd: 0 }),
  async run(job) { calls++; const w = await job.audio(); return [{ t0: job.t0, t1: job.t1, aspect: 'test', value: `shot ${job.shot}: ${w.length} samples`, confidence: 1 }]; },
});
const missingOne = { name: 'absent', version: 1, where: 'local', aspects: ['test'], unit: 'clip', model: 'none', connected: () => ({ ok: false, how: 'needs a thing that is not here' }), estimate: () => ({}), run: async () => { throw new Error('must not run'); } };
// The user's own whisper settings must not reach the cases built to have none
// (the owner's Mac ran this with REELREADER_WHISPER_MODEL set, and two of (g)
// saw that model); only (i), the real speech, reads them.
const env = { ...process.env, REELREADER_CACHE: path.join(tmp, 'cache') };
delete env.REELREADER_WHISPER; delete env.REELREADER_WHISPER_MODEL;
const shots = [{ n: 1, start: 0, length: 1.5 }, { n: 2, start: 1.5, length: 2.5 }];
const out1 = fs.mkdtempSync(path.join(tmp, 'o1-'));
const r1 = await describe({ file: clip, ff: FF, shots, from: 0, end: 4, out: out1, list: [standin(), missingOne], env });
const doc1 = JSON.parse(fs.readFileSync(path.join(out1, 'describe.json'), 'utf8'));
check('(d) describe.json written: one ran, one missing with how to connect it', doc1.ran.length === 1 && doc1.missing[0]?.name === 'absent' && /not here/.test(doc1.missing[0].how));
check('(d) one call a shot, nothing from the cache, nothing sent', calls === 2 && doc1.ran[0].calls === 2 && doc1.ran[0].cached === 0 && doc1.sent.length === 0, `${calls} calls`);
check('(d) each item has its shot and its describer, and the shot\'s own sound (24000 samples in 1.5 s)', doc1.items.length === 2 && doc1.items[0].shot === 1 && doc1.items[1].shot === 2 && doc1.items.every(i => i.describer === 'standin') && /24000 samples/.test(doc1.items[0].value), doc1.items.map(i => i.value).join('; '));
calls = 0;
const r2 = await describe({ file: clip, ff: FF, shots, from: 0, end: 4, out: out1, list: [standin(), missingOne], env });
check('(d) a second run makes zero describer calls and gives the same items', calls === 0 && r2.doc.ran[0].cached === 2 && JSON.stringify(r2.doc.items) === JSON.stringify(r1.doc.items), `${calls} calls, ${r2.doc.ran[0].cached} cached`);
await describe({ file: clip, ff: FF, shots, from: 0, end: 4, list: [standin(2)], env });
check('(d) a new describer version runs again', calls === 2, `${calls} calls`);
check('(d) the summary lines say runs, cache and what was missing', describeLines(r2.doc).some(l => /0 runs, 2 from the cache/.test(l)) && describeLines(r2.doc).some(l => /absent: not connected; needs/.test(l)));

// ─── (e) nothing installed ──────────────────────────────────────────────────
const out2 = fs.mkdtempSync(path.join(tmp, 'o2-'));
const nothing = DESCRIBERS.map(d => ({ ...d, connected: () => ({ ok: false, how: `${d.name} is not installed here` }) }));
let threw = null;
try { await describe({ file: clip, ff: FF, shots, from: 0, end: 4, out: out2, list: nothing, env }); } catch (e) { threw = e; }
const doc2 = threw ? null : JSON.parse(fs.readFileSync(path.join(out2, 'describe.json'), 'utf8'));
check('(e) with nothing connected the run passes and names each describer missing', !threw && doc2.ran.length === 0 && doc2.items.length === 0 && doc2.missing.map(m => m.name).join() === DESCRIBERS.map(d => d.name).join(), threw?.message ?? doc2.missing.map(m => m.name).join());

// ─── (f) keys ───────────────────────────────────────────────────────────────
const secret = 'sk-test-0123456789abcdef';
check('(f) a key comes from the environment', userKey('REELREADER_TEST_KEY', { env: { REELREADER_TEST_KEY: secret }, platform: 'linux' }) === secret);
check('(f) on a Mac, from the Keychain when the environment has none', userKey('REELREADER_TEST_KEY', { env: {}, platform: 'darwin', keychain: n => (n === 'REELREADER_TEST_KEY' ? secret : '') }) === secret);
check('(f) not from elsewhere: none on Linux without the environment', userKey('REELREADER_TEST_KEY', { env: {}, platform: 'linux', keychain: () => secret }) === null);
const cfgDir = fs.mkdtempSync(path.join(tmp, 'cfg-'));
fs.writeFileSync(path.join(cfgDir, 'reelreader.config.json'), JSON.stringify({ keys: { REELREADER_TEST_KEY: secret }, REELREADER_TEST_KEY: secret }));
const prevCwd = process.cwd(); process.chdir(cfgDir);
const fromCfg = userKey('REELREADER_TEST_KEY', { env: {}, platform: 'linux' });
process.chdir(prevCwd);
check('(f) a key written in reelreader.config.json is not read', fromCfg === null);
const keyed = { ...standin(), name: 'keyed', async run(job) { calls++; const k = userKey('REELREADER_TEST_KEY', { env: job.env }); return [{ t0: job.t0, t1: job.t1, aspect: 'test', value: k ? 'had a key' : 'no key', confidence: 1 }]; } };
const out3 = fs.mkdtempSync(path.join(tmp, 'o3-'));
const r3 = await describe({ file: clip, ff: FF, shots, from: 0, end: 4, out: out3, list: [keyed], env: { ...env, REELREADER_TEST_KEY: secret }, cache: false });
const written = fs.readFileSync(path.join(out3, 'describe.json'), 'utf8') + r3.lines.join('\n');
check('(f) a describer given a key never puts it in describe.json or the summary', r3.doc.items[0].value === 'had a key' && !written.includes(secret));

// ─── (g) speech through a stand-in whisper.cpp ──────────────────────────────
const fakeDir = fs.mkdtempSync(path.join(tmp, 'whisper-'));
const fakeJs = path.join(fakeDir, 'fake-whisper.mjs');
fs.writeFileSync(fakeJs, `import fs from 'node:fs';
const a = process.argv.slice(2); if (process.env.FAKE_OLD && a.includes('-dtw')) { console.error('error: unknown argument: -dtw'); process.exit(1); }
const at = f => a[a.indexOf(f) + 1];
if (!fs.existsSync(at('-f')) || !fs.existsSync(at('-m')) || !a.includes('-ojf') || at('-ml') !== '1') { console.error('bad arguments ' + a.join(' ')); process.exit(3); }
const seg = (from, to, text, p) => ({ timestamps: {}, offsets: { from, to }, text, tokens: [{ text: '[_BEG_]', p: 1 }, { text, p }] });
fs.writeFileSync(at('-of') + '.json', JSON.stringify({ transcription: [seg(0, 420, ' Hello', 0.9), seg(420, 900, ' world.', 0.7), seg(1000, 2000, ' [BLANK_AUDIO]', 0.5)] }));
`);
let fakeBin;
if (WINDOWS) { fakeBin = path.join(fakeDir, 'whisper-cli.cmd'); fs.writeFileSync(fakeBin, `@"${process.execPath}" "${fakeJs}" %*\r\n`); }
else { fakeBin = path.join(fakeDir, 'whisper-cli'); fs.writeFileSync(fakeBin, `#!/bin/sh\nexec "${process.execPath}" "${fakeJs}" "$@"\n`); fs.chmodSync(fakeBin, 0o755); }
const fakeModel = path.join(fakeDir, 'ggml-base.en.bin'); fs.writeFileSync(fakeModel, 'not a model');
const senv = { ...env, REELREADER_WHISPER: fakeBin, REELREADER_WHISPER_MODEL: fakeModel };
check('(g) connected with a program and a model', speechDescriber.connected(senv).ok && /ggml-base\.en\.bin/.test(speechDescriber.connected(senv).what));
const words = await speechDescriber.run({ file: clip, ff: FF, t0: 1.5, t1: 4, env: senv });
check('(g) the words, on the clip\'s clock, with confidences; [BLANK_AUDIO] dropped', words.length === 2 && words[0].value === 'Hello' && words[0].t0 === 1.5 && words[0].t1 === 1.92 && words[1].value === 'world.' && words[1].confidence === 0.7, JSON.stringify(words));
const five = (dtw) => ({ transcription: [[0, 590, ' The', 306], [590, 1380, ' boat', 324], [1380, 2950, ' leaves', 356], [2950, 3010, ' at', 372], [3010, 4160, ' nine.', 604]].map(([from, to, text, t]) => ({ offsets: { from, to }, text, tokens: [{ text: '[_BEG_]', p: 1, t_dtw: -1 }, { text, p: 0.9, t_dtw: dtw ? t : -1 }] })) });
const al = whisperWords(five(true)), un = whisperWords(five(false));
check('(g) words after three seconds of silence start where they are said (3.06 s), not at 0', al.map(w => w.t0).join() === '3.06,3.24,3.56,3.72,6.04' && al[0].t1 === 3.24 && al[3].t1 === 4.72 && al[4].t1 === 7.04, al.map(w => `${w.t0}-${w.t1}`).join(', '));
check('(g) without the alignment, whisper.cpp\'s own times', un[0].t0 === 0 && un[4].t0 === 3.01);
check('(g) each model\'s alignment name; none for a model of one\'s own', ['ggml-base.en.bin', 'ggml-large-v3-turbo.bin', 'ggml-large-v3-turbo-q5_0.bin', 'ggml-small.bin', 'ggml-mine.bin'].map(dtwPreset).join() === 'base.en,large.v3.turbo,large.v3.turbo,small,', ['ggml-base.en.bin', 'ggml-large-v3-turbo.bin', 'ggml-large-v3-turbo-q5_0.bin', 'ggml-small.bin', 'ggml-mine.bin'].map(dtwPreset).join());
check('(g) a segment\'s confidence leaves out the [_BEG_] marker', whisperWords({ transcription: [{ offsets: { from: 0, to: 10 }, text: ' a', tokens: [{ text: '[_BEG_]', p: 0.1 }, { text: ' a', p: 0.8 }] }] })[0].confidence === 0.8);
process.env.FAKE_OLD = '1';
const old = await speechDescriber.run({ file: clip, ff: FF, t0: 1.5, t1: 4, env: senv }).catch(e => e);
delete process.env.FAKE_OLD;
check('(g) a whisper.cpp too old for -dtw still gives its words', old.length === 2 && old[0].value === 'Hello', old.message ?? '');
const noBin = speechDescriber.connected({ ...env, REELREADER_WHISPER: path.join(tmp, 'none'), REELREADER_WHISPER_MODEL: fakeModel });
const noModel = speechDescriber.connected({ ...env, REELREADER_WHISPER: fakeBin });
check('(g) no program, or no model, is not connected and says what to get', !noBin.ok && /whisper\.cpp/.test(noBin.how) && !noModel.ok && /ggml-base\.en\.bin/.test(noModel.how) && !/whisper\.cpp \(/.test(noModel.how), `${noBin.how} | ${noModel.how}`);
fs.mkdirSync(path.join(tmp, 'cache', 'whisper'), { recursive: true });
for (const m of ['ggml-tiny.en.bin', 'ggml-large-v3-turbo.bin', 'ggml-small.bin']) fs.writeFileSync(path.join(tmp, 'cache', 'whisper', m), '');
check('(g) of the models in the cache folder the best is used', path.basename(findWhisperModel(env)) === 'ggml-large-v3-turbo.bin', findWhisperModel(env));

// ─── (h) a made video watched with --advanced ───────────────────────────────
if (sound) {
  const two = path.join(tmp, 'two.mkv');
  spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=320x180:d=3:r=25', '-f', 'lavfi', '-i', 'color=blue:s=320x180:d=3:r=25', '-f', 'lavfi', '-i', 'sine=f=440:d=3:sample_rate=16000', '-f', 'lavfi', '-i', 'anoisesrc=d=3:c=white:a=0.3:r=16000:seed=1',
    '-filter_complex', '[0][2][1][3]concat=n=2:v=1:a=1[v][a]', '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', two]);
  const out4 = path.join(tmp, 'o4');
  const run = spawnSync(process.execPath, [path.join(HERE, 'watch.mjs'), two, '--advanced', '--no-report', '--no-faces', '--quiet', '--out', out4], { encoding: 'utf8', env: { ...process.env, REELREADER_WHISPER: path.join(tmp, 'none') } });
  const doc = run.status === 0 ? JSON.parse(fs.readFileSync(path.join(out4, 'describe.json'), 'utf8')) : null;
  const of = n => (doc?.items ?? []).filter(i => i.shot === n && i.describer === 'sound');
  const longest = n => of(n).sort((a, b) => (b.t1 - b.t0) - (a.t1 - a.t0))[0]?.value ?? '';
  check('(h) --advanced writes describe.json with two shots of sound', run.status === 0 && of(1).length > 0 && of(2).length > 0, run.stderr.trim().split('\n').pop());
  check('(h) shot 1 (the tone over red) sounds a tone, shot 2 (over blue) noise', TONE.test(longest(1)) && NOISE.test(longest(2)), `${longest(1)} | ${longest(2)}`);
  const summary = doc ? fs.readFileSync(path.join(out4, 'summary.md'), 'utf8') : '';
  check('(h) the summary has the advanced reads, speech said missing', /## Advanced reads/.test(summary) && /- sound \(YAMNet/.test(summary) && /- speech: not connected/.test(summary));
}
const lines = []; checkCommand({ env: { ...env, REELREADER_WHISPER: fakeBin, REELREADER_WHISPER_MODEL: fakeModel }, print: l => lines.push(l) });
const cli = spawnSync(process.execPath, [path.join(HERE, 'watch.mjs'), 'advanced', '--check'], { encoding: 'utf8', env: { ...env, REELREADER_WHISPER: path.join(tmp, 'none') } });
check('(h) `reelreader advanced --check` lists sound and speech', cli.status === 0 && /- sound .*connected/.test(cli.stdout) && /- speech .*not connected; needs whisper\.cpp/.test(cli.stdout) && lines.some(l => /- speech .*: connected: whisper\.cpp/.test(l)), cli.stdout + cli.stderr);

// ─── (j) the sound's clock, and no sound ────────────────────────────────────
const firstLoud = w => { let i = 0; while (i < w.length && Math.abs(w[i]) < 0.02) i++; return i / 16000; };
const late = path.join(tmp, 'late.mkv');
spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=gray:s=160x90:d=5:r=10', '-itsoffset', '2', '-f', 'lavfi', '-i', 'sine=f=440:d=3:sample_rate=16000', '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', late]);
const lateW = await decodeSound(FF, late, 0, 5), lateIn = await decodeSound(FF, late, 1, 5);
check('(j) a track that starts at 2 s is heard at 2 s, and at 1 s from 1 s in', Math.abs(firstLoud(lateW) - 2) < 0.03 && Math.abs(firstLoud(lateIn) - 1) < 0.03, `${firstLoud(lateW).toFixed(3)} s, ${firstLoud(lateIn).toFixed(3)} s`);
// the stand-in whisper copies the WAV it was given beside itself
const wavCopy = path.join(fakeDir, 'heard.wav');
fs.appendFileSync(fakeJs, `if (process.env.FAKE_COPY) fs.copyFileSync(at('-f'), process.env.FAKE_COPY);\n`);
process.env.FAKE_COPY = wavCopy;
await speechDescriber.run({ file: late, ff: FF, t0: 0, t1: 5, env: senv });
delete process.env.FAKE_COPY;
const spokenW = fs.existsSync(wavCopy) ? await decodeSound(FF, wavCopy) : new Float32Array(0);
check('(j) and whisper is handed it at 2 s too', Math.abs(firstLoud(spokenW) - 2) < 0.03, `${firstLoud(spokenW).toFixed(3)} s`);

const asked = [];
const win = soundWindow(async (a, b) => { asked.push([a, b]); return Float32Array.from({ length: Math.round((Math.min(b, 40) - a) * 16000) }, (_, i) => Math.round(a * 16000) + i); }, 10);
const spansAsked = [[0, 3], [3, 9], [9, 12], [12, 18], [20, 35], [35, 40]], starts = [];
for (const [a, b] of spansAsked) { const w = await win(a, b); starts.push(w[0] === a * 16000 && w.length === (b - a) * 16000); }
check('(j) 40 s in six units at 10 s a stretch: each its own samples, four decodes, none of the whole', starts.every(Boolean) && asked.length === 4 && asked.every(([a, b]) => b - a <= 15), asked.map(x => x.join('-')).join(', '));

const mute = path.join(tmp, 'mute.mkv');
spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=gray:s=160x90:d=3:r=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mute]);
const none = await decodeSound(FF, mute, 0, 3), noneSaid = await speechDescriber.run({ file: mute, ff: FF, t0: 0, t1: 3, env: senv }).catch(e => e);
check('(j) no sound track is no sound and nothing said, not an error', none.length === 0 && Array.isArray(noneSaid) && noneSaid.length === 0, noneSaid?.message ?? '');
const hush = path.join(tmp, 'hush.mkv');
spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=gray:s=160x90:d=3:r=10', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', hush]);
const watchOf = (f, out, ...more) => {
  const r = spawnSync(process.execPath, [path.join(HERE, 'watch.mjs'), f, '--advanced', '--metrics-only', '--no-faces', '--no-text', '--quiet', '--out', out, ...more], { encoding: 'utf8', env: { ...process.env, REELREADER_WHISPER: fakeBin, REELREADER_WHISPER_MODEL: fakeModel } });
  return r.status === 0 ? { doc: JSON.parse(fs.readFileSync(path.join(out, 'describe.json'), 'utf8')), summary: fs.readFileSync(path.join(out, 'summary.md'), 'utf8') } : { err: r.stderr };
};
for (const [what, f] of [['no sound track', mute], ['a silent track', hush]]) {
  const r = watchOf(f, path.join(tmp, `o-${path.basename(f)}`));
  check(`(j) ${what}: no model runs, no words, and the summary says there is no sound`, !r.err && r.doc.items.length === 0 && r.doc.ran.length === 2 && r.doc.ran.every(x => x.silent && x.calls === 0) && /- speech: not run, the clip has no sound/.test(r.summary), r.err ?? JSON.stringify(r.doc.items));
}
const cutIn = watchOf(late, path.join(tmp, 'o-from'), '--from', '1');
const hello = cutIn.doc?.items.find(i => i.describer === 'speech');
check('(j) with --from 1 the first word is at 1 s on the clip\'s clock', hello?.t0 === 1, cutIn.err ?? JSON.stringify(hello));

// ─── (i) real speech ────────────────────────────────────────────────────────
const SCRIPT = 'The quick brown fox jumps over the lazy dog. A film is a series of pictures shown quickly enough that the eye sees motion. Each cut joins two shots, and the editor decides where the audience looks next.';
const tts = process.platform === 'darwin' ? whichBin('say') : whichBin('espeak-ng') ?? whichBin('espeak');
const realBin = findWhisper(), realModel = findWhisperModel();
if (!tts || !realBin || !realModel) {
  console.log(`--   (i) real speech not run here: ${[!realBin && 'no whisper.cpp', !realModel && 'no whisper model', !tts && 'no text-to-speech program'].filter(Boolean).join(', ')} (the owner's Mac runs it)`);
} else {
  const spoken = path.join(tmp, process.platform === 'darwin' ? 'said.aiff' : 'said.wav');
  if (process.platform === 'darwin') spawnSync(tts, ['-o', spoken, SCRIPT]); else spawnSync(tts, ['-w', spoken, SCRIPT]);
  const said = path.join(tmp, 'said.mkv');
  spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:s=160x90:r=10', '-i', spoken, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', said]);
  const t = Date.now();
  const got = await speechDescriber.run({ file: said, ff: FF, t0: 0, t1: 30, env: process.env });
  const norm = s => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  const ref = norm(SCRIPT), hyp = norm(got.map(w => w.value).join(' '));
  const d = Array.from({ length: ref.length + 1 }, (_, i) => [i, ...Array(hyp.length).fill(0)]);
  for (let j = 1; j <= hyp.length; j++) d[0][j] = j;
  for (let i = 1; i <= ref.length; i++) for (let j = 1; j <= hyp.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1));
  const wer = d[ref.length][hyp.length] / ref.length;
  check(`(i) a spoken script reads back at under 15% word error (${path.basename(realModel)}, ${path.basename(tts)})`, wer < 0.15, `${(wer * 100).toFixed(1)}% over ${ref.length} words in ${((Date.now() - t) / 1000).toFixed(1)} s: "${hyp.join(' ')}"`);
  const timed = got.every((w, i) => w.t1 >= w.t0 && (i === 0 || w.t0 >= got[i - 1].t0 - 1e-9));
  check('(i) the words run forward in time', timed && got.length > 0);
  // Two lines with silence round them, at 4 s and 36 s (whisper reads 30 s at a
  // time, so the second is in another of its windows): the times are ours.
  const phrases = [['The boat leaves at nine.', 4], ['Please bring a warm coat.', 36]];
  const ins = phrases.flatMap(([text, at], i) => {
    const f = path.join(tmp, `p${i}.${process.platform === 'darwin' ? 'aiff' : 'wav'}`);
    spawnSync(tts, process.platform === 'darwin' ? ['-o', f, text] : ['-w', f, text]);
    return ['-i', f];
  });
  const placed = path.join(tmp, 'placed.mkv');
  spawnSync(FF, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:s=160x90:r=10:d=42', ...ins, '-filter_complex', `[1]adelay=${phrases[0][1] * 1000}:all=1[a];[2]adelay=${phrases[1][1] * 1000}:all=1[b];[a][b]amix=inputs=2:duration=longest:normalize=0,apad[o]`, '-map', '0:v', '-map', '[o]', '-t', '42', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', placed]);
  const heard = await speechDescriber.run({ file: placed, ff: FF, t0: 0, t1: 42, env: process.env });
  const atOf = re => heard.find(w => re.test(w.value))?.t0 ?? NaN;
  const off = [atOf(/^the$/i) - 4, atOf(/^please$/i) - 36];
  check('(i) lines said at 4 s and 36 s into silence start within 0.5 s of there', off.every(d => Math.abs(d) < 0.5), `${off.map(d => d.toFixed(2)).join(' s, ')} s off: ${heard.map(w => `${w.value} ${w.t0}`).join(', ')}`);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
