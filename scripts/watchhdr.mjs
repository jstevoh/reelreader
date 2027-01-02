/**
 * HDR video, read as the standard picture it stands for (PLAN R-431).
 *
 * What was reported. A phone films in HDR unless told not to, and its
 * originals came out pale here: saturation 0.20 on one 4K film where the
 * standard copies of the same take read 0.30. An HDR file keeps brightness on
 * another curve (HLG or PQ) and colour on wider primaries (BT.2020), and
 * ffmpeg hands both over as they are when asked for RGB or grey. So every
 * number of colour, light and contrast was taken from a picture no screen
 * shows, and so were the sheets and stills a person or Claude judges from.
 *
 * What it does. When, and only when, the file's label says HLG or PQ, every
 * decode passes through one table that turns the picture into BT.709, and
 * from there on it is a standard clip. The steps, all published ones:
 *
 *   1. the signal to light. PQ says its light outright (SMPTE ST 2084). HLG
 *      does not: it is made to be shown at whatever a screen can do, by a
 *      gamma BT.2100 gives for the screen's peak, so it is shown here on a
 *      screen whose peak is standard white, where that gamma is 0.91;
 *   2. 203 nits, where BT.2408 puts an HDR picture's white, is standard white;
 *   3. BT.2020 to BT.709 primaries, what falls outside BT.709 cut at its edge;
 *   4. PQ only: highlights from 1000 nits down are folded in under white by
 *      the BT.2390 curve, each channel by itself, so that a light too bright
 *      for the screen pales toward white. Under about 94 nits it changes
 *      nothing. HLG needs none, its top being the screen's;
 *   5. light to signal by a gamma of 2.3, between a monitor's 2.2 and the 2.4
 *      of a television in the dark.
 *
 * How they were chosen. The first version read HLG as broadcasters set it up,
 * for a 1000 nit screen with standard white at 75% signal, and folded it as
 * PQ. Made clips came back right and a real phone film did not: its mean
 * light read 155 of 255 against 111 in the system's own standard copy, worse
 * than the 137 of no conversion at all. Phones put far more of a picture over
 * 75% than broadcasters do. So a chart of greys and colours was put through
 * macOS's converter, which a phone film's owner sees the result of, and the
 * steps above are the published ones that come closest to it (docs/hdr.md).
 * Paling a colour that does not fit BT.709, which is kinder to the eye, was twice as far off.
 *
 * Why a table. ffmpeg can do this with zscale and tonemap, or with libplacebo,
 * and Homebrew's 9.0.2 on one of the owner's Macs has none of the three;
 * neither do many static builds. lut3d has no outside library and is in every
 * build tried, and one table means every machine reads the same numbers.
 *
 * Where it goes. At 4K the table costs more than the decode does (four
 * seconds of HEVC on four cores: 2.8 s to a 640 wide picture without it, 9.9
 * with it first, 2.9 with it after the scaling). So a read puts it with its
 * crop, in front, where it is right whatever follows, and `late` moves it
 * behind the first scale. A read that forgets `late` is slow and not wrong.
 * Shrinking before converting is not quite shrinking after it, at hard edges
 * between very bright and dark; the test holds the two together.
 *
 * What it does not do. A file with no label, or a wrong one, is taken at its
 * word. Dolby Vision's own per-shot instructions are not read: a phone's
 * (profile 8.4) has a plain HLG picture under them, which is what is
 * converted, but profile 5 has no such picture. An HLG programme made to
 * broadcast levels comes out darker than its makers' own standard version.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** 'HLG', 'PQ' or null, from ffmpeg's `-i` text: the first picture stream's own line, so a cover picture or a title that says so does not count. */
export function hdrOf(probeText) {
  const v = /Stream #[^\n]*Video: ([^\n]*)/.exec(probeText ?? '')?.[1] ?? /Video: ([^\n]*)/.exec(probeText ?? '')?.[1] ?? '';
  return /\bsmpte2084\b/.test(v) ? 'PQ' : /\barib-std-b67\b/.test(v) ? 'HLG' : null;
}

const WHITE = 203, PEAK = 1000;
const m1 = 2610 / 16384, m2 = (2523 / 4096) * 128, c1 = 3424 / 4096, c2 = (2413 / 4096) * 32, c3 = (2392 / 4096) * 32;
const fromPq = v => { const p = Math.max(v, 0) ** (1 / m2); return 10000 * (Math.max(p - c1, 0) / (c2 - c3 * p)) ** (1 / m1); };
const toPq = nits => { const y = (Math.max(nits, 0) / 10000) ** m1; return ((c1 + c2 * y) / (1 + c3 * y)) ** m2; };
const A = 0.17883277, B = 1 - 4 * A, C = 0.5 - A * Math.log(4 * A);
const fromHlg = v => (v <= 0.5 ? (v * v) / 3 : (Math.exp((v - C) / A) + B) / 12);

/** BT.2390's curve: nits of a 1000 nit picture to nits under standard white. */
function fold(nits) {
  const top = toPq(PEAK), max = toPq(WHITE) / top, ks = 1.5 * max - 0.5, e = Math.min(1, toPq(nits) / top);
  if (e <= ks) return nits;
  const t = (e - ks) / (1 - ks), t2 = t * t, t3 = t2 * t;
  return fromPq(top * ((2 * t3 - 3 * t2 + 1) * ks + (t3 - 2 * t2 + t) * (1 - ks) + (3 * t2 - 2 * t3) * max));
}

/** BT.2100's system gamma for HLG on a screen of standard white's brightness. */
const SYSTEM = 1.2 + 0.42 * Math.log10(WHITE / 1000), GAMMA = 2.3;

/** One HDR signal colour (three 0 to 1) as a BT.709 one. */
export function toStandard(kind, rgb) {
  let l;
  if (kind === 'PQ') l = rgb.map(fromPq);
  else {
    const s = rgb.map(fromHlg), y = 0.2627 * s[0] + 0.678 * s[1] + 0.0593 * s[2], k = y > 0 ? WHITE * y ** (SYSTEM - 1) : 0;
    l = s.map(v => v * k);
  }
  const [r, g, b] = l;
  const o = [1.660491 * r - 0.587641 * g - 0.07285 * b, -0.12455 * r + 1.1329 * g - 0.008349 * b, -0.018151 * r - 0.100579 * g + 1.11873 * b].map(v => Math.max(0, v));
  return o.map(v => Math.min(1, (kind === 'PQ' ? fold(v) : v) / WHITE) ** (1 / GAMMA));
}

/**
 * Points a side. Between them ffmpeg draws straight lines, and on 5,000 colours
 * of up to 70% the mean error was 2 levels of 255 at 33 points and 1 at 65,
 * for a tenth of a second more a decode. PQ keeps everything over 1000 nits in
 * the top quarter of its signal, where it is all white here, so its signal is
 * stretched over the table first and the points go to what lies below. (The
 * table's own DOMAIN_MAX would say that, but ffmpeg holds its scale to 1.)
 */
const SIDE = 65, END = { HLG: 1, PQ: 0.7519 };
export function cubeText(kind, n = SIDE) {
  const end = END[kind], s = [`LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) s.push(toStandard(kind, [r, g, b].map(v => (end * v) / (n - 1))).map(v => v.toFixed(6)).join(' '));
  return s.join('\n') + '\n';
}

// A path inside a filter is unescaped twice, as the option's value and as the
// graph's text. Windows' drive colon needs both; its backslashes become slashes.
const inFilter = f => f.replace(/\\/g, '/').replace(/[:']/g, '\\$&').replace(/[\\'[\],;]/g, '\\$&');

let dir = null;
const made = new Map();
function table(kind) {
  if (!made.has(kind)) {
    if (!dir) { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reelreader-hdr-')); process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true })); }
    const f = path.join(dir, `${kind.toLowerCase()}.cube`);
    fs.writeFileSync(f, cubeText(kind));
    made.set(kind, f);
  }
  return made.get(kind);
}

// After the table the frames are RGB still carrying the HDR label. They go
// back to brightness and colour by BT.709's weights, and are labelled so,
// because that is what a standard clip is at this point: the reads' own
// format=gray and rgb24 then do to it exactly what they do to one. Ten bits
// and full colour, so the step itself bands nothing.
const HEAD = 'format=gbrp16le,', STRETCH = `lutrgb=${['r', 'g', 'b'].map(c => `${c}=val/${END.PQ}`).join(':')},`;
const TAIL = ':interp=trilinear,scale=out_color_matrix=bt709:out_range=tv,format=yuv444p10le,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';

/** The filters that convert, with no comma at either end; '' for a clip that needs none. */
export const toneFilter = kind => (kind ? `${HEAD}${kind === 'PQ' ? STRETCH : ''}lut3d=file=${inFilter(table(kind))}${TAIL}` : '');
/** The same as the front of a chain, as the reads' `pre` is: 'filters,' or ''. */
export const tonePre = kind => (kind ? `${toneFilter(kind)},` : '');

/**
 * A filter chain with its conversion moved behind the first scale after it, or,
 * with no scale, behind what only chooses frames: the full-size frames the
 * blockiness check takes came after an fps filter, and with the conversion
 * before it all 360 frames of six seconds were converted for the six it kept.
 * Where a split comes first, each branch gets it behind its own scale.
 * A chain without a conversion comes back as it was.
 */
export function late(vf) {
  const at = vf.indexOf(HEAD), end = at < 0 ? -1 : vf.indexOf(TAIL, at);
  if (end < 0) return vf;
  const tone = vf.slice(at, end + TAIL.length), rest = vf.slice(end + TAIL.length).replace(/^,/, '');
  // One decode split for several reads (cadence and hits): each branch scales
  // for itself, so each converts for itself, behind its own scale.
  const split = /(?:^|,)split=(\d+)((?:\[\w+\])+);/.exec(rest), names = split?.[2].match(/\w+/g);
  if (split && !/scale=/.test(rest.slice(0, split.index)) && names.every(n => rest.includes(`;[${n}]scale=`))) {
    return vf.slice(0, at) + names.reduce((r, n) => r.replace(new RegExp(`;\\[${n}\\]scale=(?:'[^']*'|\\\\.|[^,'\\\\;[])*`), x => `${x},${tone}`), rest);
  }
  const m = /(?:^|,)scale=(?:'[^']*'|\\.|[^,'\\;[])*/.exec(rest);
  // Past a split or a second input the first scale is one branch's only.
  const behind = m && !/[;[]/.test(rest.slice(0, m.index)) ? m.index + m[0].length : /^(?:(?:fps|select|setpts|trim|showinfo)(?:=(?:'[^']*'|\\.|[^,'\\;[])*)?(?:,|$))*/.exec(rest)[0].replace(/,$/, '').length;
  return vf.slice(0, at) + [rest.slice(0, behind), tone, rest.slice(behind).replace(/^,/, '')].filter(Boolean).join(',');
}

/**
 * What to do with a file: { transfer, converted, kind, why }, or null for a
 * standard one. `kind` is what goes to toneFilter, null when it is not to be
 * converted (asked not to, or an ffmpeg without lut3d).
 */
export function hdrPlan(ff, probeText, { toneMap = true } = {}) {
  const transfer = hdrOf(probeText);
  if (!transfer) return null;
  const why = !toneMap ? 'asked not to (--no-tone-map)'
    : /^\s*\S+\s+lut3d\s/m.test(spawnSync(ff, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? '') ? null : 'this ffmpeg has no lut3d filter';
  return { transfer, converted: !why, kind: why ? null : transfer, ...(why ? { why } : {}) };
}

/** hdrPlan's kind for a command that only has the file's path. */
export const toneKind = (ff, file) => hdrPlan(ff, spawnSync(ff, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr ?? '')?.kind ?? null;

/** The summary's line, only for an HDR file. */
export const hdrLines = h => (!h ? [] : [h.converted
  ? `- HDR: the file is ${h.transfer}, converted to standard colour (BT.709) before every read and picture here. A phone's or a site's own standard copy may be graded a little differently`
  : `- HDR: the file is ${h.transfer} and was NOT converted, ${h.why}: it looks pale here, and every colour, light and contrast figure is wrong for what a viewer sees`]);
