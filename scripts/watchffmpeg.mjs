/**
 * The ffmpeg a self-test makes its clips with (PLAN 47x-6): which sound
 * encoder the build has, and its version for a message that says which build
 * it was. Beside watch.mjs (its self-test) and used by watchcardtest.mjs.
 */
import { spawnSync } from 'node:child_process';

/**
 * The sound encoder the self-tests' clips are made with, as ffmpeg arguments
 * (47x-6). libvorbis first, which every clip was made and measured with
 * until now; then libopus, what Chrome's MediaRecorder itself writes into a
 * WebM, and what Homebrew's default ffmpeg has when it has no libvorbis (the
 * owner's Mac, 2026-11-22: the self-test could not make one clip). Null when
 * the build has neither, and the caller says so with the version it found.
 */
export function clipAudio(ffPath) {
  const r = spawnSync(ffPath, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  const has = name => new RegExp(`^\\s*A\\S*\\s+${name}\\s`, 'm').test(r.stdout ?? '');
  for (const enc of ['libvorbis', 'libopus']) if (has(enc)) return ['-c:a', enc];
  return null;
}

/** The first line of `ffmpeg -version`, for a self-test to say which build it ran on. */
export function ffmpegVersion(ffPath) {
  return (spawnSync(ffPath, ['-version'], { encoding: 'utf8' }).stdout ?? '').split('\n')[0].trim() || 'unknown ffmpeg';
}

/**
 * The filter that prints each frame's time and key-frame flag, for a read
 * that needs them at the picture's full size (PLAN R-422).
 *
 * showinfo also prints a checksum, a mean and a spread for every plane of
 * every frame, which nothing here reads, and by default it works them out.
 * On a small grey copy that is nothing. Set before the scale it runs over
 * every pixel of the source: on a 4 s 4K 10-bit HEVC clip (four cloud cores)
 * the cadence read's decode took 5.2 s with it and 3.2 s without, against
 * 3.3 s for the decode with no showinfo at all. The times, the flags and the
 * pictures are the same (watchcadencetest.mjs holds them to it). The option
 * is older than -fps_mode, which every read here already asks for.
 */
export const TIMES = 'showinfo=checksum=0';

/**
 * How deep an expression tree ffmpeg will build (libavutil/eval.c,
 * MAX_DEPTH): past it the parser's node maker returns nothing and the filter
 * fails with "Cannot allocate memory", whatever memory is free.
 */
export const EXPR_DEPTH = 100;

/**
 * Join `terms` with `+` for a select filter, nested so ffmpeg can parse it.
 *
 * What was reported (a user's batch run on 0.2.4, 2026-12): the shot scale
 * read failed on every video with more than about thirty shots, ffmpeg
 * printing "Cannot allocate memory" and the whole watch stopping with it,
 * and the story sheets were silently missing on long videos. Both built one
 * select expression that summed a term per wanted frame, a+b+c+...: ffmpeg
 * parses a chain of `+` left to right into a tree one level deeper per
 * term, and since ffmpeg 7.1 a tree deeper than 100 levels is refused (the
 * Ubuntu 6.1 that CI runs has no limit, which is why no test saw it). Three
 * frames a shot, a term three levels deep each: 98 frames, 33 shots, is the
 * last that parses, which is the user's "30+ shots".
 *
 * The obvious fix, one ffmpeg run per twenty frames, decodes the whole video
 * again for every twenty: fifteen decodes for a hundred shots. Brackets do
 * the same job in the one decode: sixteen terms to a bracket, sixteen
 * brackets to the next, so 4096 frames nest 48 levels deep, and the sum and
 * so the frames kept are the same as the flat chain's.
 */
export function anyOf(terms, group = 16) {
  if (terms.length <= group) return terms.join('+');
  const parts = [];
  for (let i = 0; i < terms.length; i += group) parts.push(`(${terms.slice(i, i + group).join('+')})`);
  return anyOf(parts, group);
}

/**
 * The depth of the tree ffmpeg's parser builds for `expr`, counted as
 * libavutil/eval.c counts it (a leaf 0; `+ - * / ^` one above the deeper
 * side; a function one above its deepest argument; brackets add nothing), so
 * a test can hold an expression under EXPR_DEPTH on an ffmpeg that has no
 * limit of its own.
 */
export function exprDepth(expr) {
  let i = 0;
  const s = expr.replace(/\s+/g, '');
  const chain = (next, ops) => {
    let d = next();
    while (i < s.length && ops.includes(s[i])) { i++; d = Math.max(d, next()) + 1; }
    return d;
  };
  const primary = () => {
    if (s[i] === '+' || s[i] === '-') i++;
    if (s[i] === '(') { i++; const d = expr_(); i++; return d; }
    const m = /^[A-Za-z_][\w]*/.exec(s.slice(i));
    if (m && s[i + m[0].length] === '(') {
      i += m[0].length + 1;
      let d = expr_();
      while (s[i] === ',') { i++; d = Math.max(d, expr_()); }
      i++;
      return d + 1;
    }
    const n = /^[\w.]+/.exec(s.slice(i));
    i += n ? n[0].length : 1;
    return 0;
  };
  const pow = () => chain(primary, '^');
  const term = () => chain(pow, '*/');
  const expr_ = () => chain(term, '+-');
  return expr_();
}

/**
 * `--ffmpeg-threads N` as ffmpeg arguments, for before the `-i` of a decode:
 * `-threads` (the decoder's own threads, as an input option) and
 * `-filter_threads` (the scale and select filters). Without them each ffmpeg
 * takes a thread a core, and a batch running three or four watches side by
 * side on a 4 to 8 core machine starts several times as many threads as it
 * has cores, each decode then slower than it would be alone (from the same
 * emailed review of 0.3.9 as the structure fix). Nothing (ffmpeg's own
 * choice) when N is not a whole number above 0.
 */
export function threadArgs(n) {
  return Number.isInteger(n) && n > 0 ? ['-threads', String(n), '-filter_threads', String(n)] : [];
}

/**
 * `-hwaccel videotoolbox`, for before the `-i` of a full decode, when this is
 * a Mac and the film is one its video chip is worth using on; otherwise [].
 * `said` is what ffmpeg printed for the file (watch.mjs probe).
 *
 * Only 4K 10-bit HEVC, which is what a phone films in HDR (PLAN R-423). The
 * chip was slower than the processor at 1080p H.264, at VP9 3024 wide and at
 * a small HEVC, so the size matters; and on a 4K AV1 and a 4K H.264 it handed
 * back different pictures or times and moved a tenth of design.json, so the
 * codec does. On a 14 s phone film at 4K60 (98 Mb/s) a whole run on a loaded
 * 10-core Mac went from 266 and 228 s to 178 and 152, and on a busy 18-core
 * one from 183 and 123 to 106 and 95, every reading the same.
 *
 * And only a heavy one: the processor's work grows with the bits and the
 * chip's hardly does. A 4K60 10-bit HEVC of 39 Mb/s from the web took the
 * 18-core Mac 85 and 120 s on the chip against 79 and 111.
 *
 * An ffmpeg without the chip built in refuses the option and stops, so it is
 * asked first. One that has it and cannot use it goes back to the processor
 * by itself.
 */
export function chipArgs(ffPath, said, platform = process.platform, lists = null) {
  const v = /Video: hevc[^\n]*?, yuv420p10[^\n]*?, (\d{3,5})x(\d{3,5})[^\n]*?, (\d+) kb\/s/.exec(said ?? '');
  if (platform !== 'darwin' || !v || v[1] * v[2] < CHIP_PIXELS || v[3] < CHIP_KBPS) return [];
  const has = lists ?? spawnSync(ffPath, ['-hide_banner', '-hwaccels'], { encoding: 'utf8' }).stdout ?? '';
  return /^videotoolbox\s*$/m.test(has) ? ['-hwaccel', 'videotoolbox'] : [];
}
/** 4K UHD. Nothing between it and 1080p was timed. */
const CHIP_PIXELS = 3840 * 2160;
/** 50 Mb/s: a made film of 52 gained on the 10-core Mac, and nothing between it and the 39 above was timed. */
const CHIP_KBPS = 50000;
