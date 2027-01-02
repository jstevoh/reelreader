/**
 * What is said, word by word with its times (PLAN R-63): the `speech`
 * describer of advanced mode (scripts/watchdescribe.mjs), read by whisper.cpp
 * when the user has it.
 *
 * Who asked: the agent that judges a watch cannot hear, and the sound read
 * (scripts/watchsound.mjs) says that someone speaks, never what. A talk, an
 * interview, a short with a voice-over: what is said is most of what it is,
 * and a cut that lands on the end of a sentence reads differently from one
 * that clips a word.
 *
 * Why whisper.cpp. Whisper (Radford et al. 2022, OpenAI, MIT licence for the
 * code and the weights) is the open speech reader in common use, and
 * whisper.cpp (ggml-org, MIT) runs it on a laptop's processor with no
 * Python: `brew install whisper-cpp` on a Mac, a build from source elsewhere.
 * It is not fetched for the user: a model worth reading speech with is
 * 140 MB (base.en) to 1.6 GB (large-v3-turbo), a size nobody should get
 * without asking for it. So the describer is connected when both are here:
 * the program (REELREADER_WHISPER, else `whisper-cli` or `whisper-cpp` on the
 * PATH, the names Homebrew and the project's own build give it) and a model
 * (REELREADER_WHISPER_MODEL, else the best `ggml-*.bin` in the cache folder's
 * whisper/ beside the other models). `reelreader advanced --check` says which
 * is missing and how to get it.
 *
 * How it is run. The clip's sound to a 16 kHz mono WAV (what whisper wants),
 * then `whisper-cli -ml 1 -sow -ojf`: a segment a word (max length 1, split
 * on word), written as JSON with each token's probability. The word's times
 * are whisper's, to its 10 ms steps; its confidence the mean probability of
 * its text tokens. `-l auto` lets a multilingual model find the language; an
 * English-only model (.en) reads English whatever it is told.
 *
 * What it says, and what it does not. Whisper is strong on clear speech and
 * weak on speech under music, on overlapping voices and on names; it can
 * also write words into silence or music that nobody said (its known
 * hallucination), most often a closing line like "Thank you." The evidence
 * keeps each word's confidence so a reader can see the weak ones, and the
 * sound read beside it says whether anyone was speaking there.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cacheDir } from './watchscale.mjs';
import { NO_STREAM } from './watchsound.mjs';
import { whichBin, runBin } from './watchtools.mjs';

/** Models in the order they are preferred when more than one is in the cache folder. */
export const WHISPER_MODELS = ['large-v3-turbo', 'large-v3', 'medium.en', 'medium', 'small.en', 'small', 'base.en', 'base', 'tiny.en', 'tiny'];

/** The whisper.cpp program, or null. */
export function findWhisper(env = process.env) {
  if (env.REELREADER_WHISPER) return fs.existsSync(env.REELREADER_WHISPER) ? env.REELREADER_WHISPER : null;
  for (const b of ['whisper-cli', 'whisper-cpp']) { const p = whichBin(b, env); if (p) return p; }
  return null;
}

/** The model file to read with, or null: REELREADER_WHISPER_MODEL, else the best in the cache folder. */
export function findWhisperModel(env = process.env) {
  if (env.REELREADER_WHISPER_MODEL) return fs.existsSync(env.REELREADER_WHISPER_MODEL) ? env.REELREADER_WHISPER_MODEL : null;
  const dir = path.join(cacheDir(env), 'whisper');
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /^ggml-.*\.bin$/.test(f)); } catch { return null; }
  const rank = f => { const i = WHISPER_MODELS.findIndex(m => f === `ggml-${m}.bin`); return i < 0 ? WHISPER_MODELS.length : i; };
  files.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return files.length ? path.join(dir, files[0]) : null;
}

/** The words of whisper.cpp's JSON (-ojf), times in seconds from the WAV's start (its offsets, in ms; the "00:00:01,230" stamps beside them say the same). */
export function whisperWords(doc) {
  const out = [];
  for (const s of doc.transcription ?? []) {
    const text = (s.text ?? '').trim();
    if (!text || /^\[.*\]$|^\(.*\)$/.test(text)) continue; // [BLANK_AUDIO], (music) and the like
    const toks = (s.tokens ?? []).filter(t => !/^\[_|^\[[A-Z_]+\]$/.test(t.text ?? '') && typeof t.p === 'number');
    const p = toks.length ? toks.reduce((a, t) => a + t.p, 0) / toks.length : null;
    out.push({ t0: s.offsets.from / 1000, t1: s.offsets.to / 1000, value: text, confidence: p == null ? null : +p.toFixed(3) });
  }
  return out;
}

/** The describer (see scripts/watchdescribe.mjs for the shape). */
export const speechDescriber = {
  name: 'speech',
  version: 1,
  where: 'local',
  aspects: ['speech'],
  hears: true,
  unit: 'clip',
  model: (env = process.env) => path.basename(findWhisperModel(env) ?? 'none'),
  connected(env = process.env) {
    const bin = findWhisper(env), model = findWhisperModel(env);
    if (bin && model) return { ok: true, what: `whisper.cpp (${path.basename(bin)}) with ${path.basename(model)}` };
    const missing = [
      ...(bin ? [] : [`whisper.cpp (${process.platform === 'darwin' ? '`brew install whisper-cpp`' : 'build it from github.com/ggml-org/whisper.cpp'}, or set REELREADER_WHISPER to its whisper-cli)`]),
      ...(model ? [] : [`a model: put ggml-base.en.bin (140 MB) or ggml-large-v3-turbo.bin (1.6 GB) from whisper.cpp's model list in ${path.join(cacheDir(env), 'whisper')}, or set REELREADER_WHISPER_MODEL`]),
    ];
    return { ok: false, how: `needs ${missing.join(' and ')}` };
  },
  estimate: job => ({ seconds: (job.t1 - job.t0) / 10, usd: 0 }),
  async run(job) {
    const env = job.env ?? process.env;
    const bin = findWhisper(env), model = findWhisperModel(env);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reelreader-speech-'));
    try {
      const wav = path.join(dir, 'sound.wav');
      const ff = spawnSync(job.ff, ['-v', 'error', '-y', '-ss', String(job.t0), '-t', String(job.t1 - job.t0), '-i', job.file, '-vn', '-ac', '1', '-af', 'aresample=16000:first_pts=0', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { encoding: 'utf8', windowsHide: true });
      if (ff.status !== 0 && NO_STREAM.test(ff.stderr ?? '')) return []; // no sound track is nothing said, not a failure
      if (ff.status !== 0 || !fs.existsSync(wav)) throw new Error(`ffmpeg could not take the sound out: ${(ff.stderr ?? '').trim().split('\n').pop()}`);
      const base = path.join(dir, 'words');
      const r = runBin(bin, ['-m', model, '-f', wav, '-l', 'auto', '-ml', '1', '-sow', '-ojf', '-of', base, '-np', '-t', String(Math.max(1, Math.min(8, os.cpus().length)))], { encoding: 'utf8', maxBuffer: 64 << 20 });
      if (r.status !== 0 || !fs.existsSync(base + '.json')) throw new Error(`whisper.cpp failed: ${((r.stderr ?? '') + (r.error?.message ?? '')).trim().split('\n').pop()}`);
      return whisperWords(JSON.parse(fs.readFileSync(base + '.json', 'utf8'))).map(w => ({ ...w, t0: +(w.t0 + job.t0).toFixed(2), t1: +(w.t1 + job.t0).toFixed(2), aspect: 'speech' }));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  },
};
