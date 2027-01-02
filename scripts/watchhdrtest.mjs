/**
 * Known answers for reading HDR video as standard (scripts/watchhdr.mjs, PLAN R-431).
 *
 *   (a) the label, from the lines ffmpeg prints, and the plan made from it.
 *   (b) the conversion against somebody else's: a chart of 32 greys and 64
 *       colours that macOS's converter turned to standard, its levels kept
 *       here. Greys stay grey and brighter stays brighter.
 *   (c) `late`: where the conversion lands in the chains the reads use, and
 *       that a temp folder with awkward characters in its name still works.
 *   (d) the same known colours written as BT.709, HLG and PQ, through the real
 *       ffmpeg, as RGB and as grey, converted before the scale and after it.
 *       The HDR signals are made here by the published formulas run the other
 *       way, not by the module's own code.
 *   (e) end to end: one moving picture written the three ways. The HDR two must
 *       read like the standard one and say so, must not with --no-tone-map,
 *       and the standard one's answers must carry nothing new.
 *   (f) every ffmpeg call such a run makes, logged: each one that decodes the
 *       film's picture converts it, but the range read, which wants it as stored.
 *   (g) the commands beside the watch: beside, structure, the rating clip, the
 *       best moment's files, TransNet's frames, a duel's cut.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { hdrOf, hdrPlan, late, toneFilter, toneKind, tonePre, toStandard } from './watchhdr.mjs';
import { containerFacts } from './watchcontainer.mjs';
import { besideRead } from './watchbeside.mjs';
import { rateClip } from './watchbatch.mjs';
import { exportBest } from './watchreport.mjs';
import { decodeSmall } from './watchtransnet.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const ff = findFfmpeg(), HERE = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hdrtest-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

// ─── (a) the label ───
{
  const l = (s, before = '') => hdrOf(`${before}  Stream #0:0[0x1](und): Video: ${s}, 3840x2160, 98271 kb/s, 59.97 fps`);
  check('(a) HLG, PQ and neither', l('hevc (Main 10) (hvc1 / 0x31637668), yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67)') === 'HLG' && l('av1 (Main), yuv420p10le(tv, bt2020nc/bt2020/smpte2084)') === 'PQ'
    && l('h264 (High), yuv420p(tv, bt709, progressive)') === null && l('hevc (Main 10), yuv420p10le(tv, bt2020nc/bt2020/bt709)') === null && hdrOf('') === null);
  check('(a) a title that says so is not a label', l('h264 (High), yuv420p(tv, bt709)', '    title           : Video: smpte2084 explained\n') === null);
  const line = 'Stream #0:0: Video: vp9 (Profile 2), yuv420p10le(tv, bt2020nc/bt2020/smpte2084), 8x8';
  check('(a) the container read agrees', containerFacts(null, line).transfer === hdrOf(line));
  const on = hdrPlan(ff, line), off = hdrPlan(ff, line, { toneMap: false });
  check('(a) converted by default, not when asked not to, nothing for a standard file', on.converted && on.kind === 'PQ' && !off.converted && off.kind === null && /--no-tone-map/.test(off.why) && hdrPlan(ff, 'Stream #0:0: Video: h264, yuv420p(tv, bt709), 8x8') === null);
}

// ─── the published formulas, standard to HDR ───
const m1 = 2610 / 16384, m2 = 2523 / 32, c1 = 3424 / 4096, c2 = 2413 / 128, c3 = 2392 / 128;
const pq = nits => { const y = (nits / 10000) ** m1; return ((c1 + c2 * y) / (1 + c3 * y)) ** m2; };
const a = 0.17883277, b = 1 - 4 * a, c = 0.5 - a * Math.log(4 * a), hlg = e => (e <= 1 / 12 ? Math.sqrt(3 * e) : a * Math.log(12 * e - b) + c);
const up = (kind, rgb) => {
  const [R, G, B] = rgb.map(v => 203 * v ** 2.3), o = [0.627404 * R + 0.329283 * G + 0.043313 * B, 0.069097 * R + 0.91954 * G + 0.011362 * B, 0.016391 * R + 0.088013 * G + 0.895595 * B];
  if (kind === 'PQ') return o.map(pq);
  const y = 0.2627 * o[0] + 0.678 * o[1] + 0.0593 * o[2];
  const g = 1.2 + 0.42 * Math.log10(0.203); // BT.2100's gamma for a 203 nit screen
  return y ? o.map(v => hlg((v / 203) * ((y / 203) ** (1 / g)) ** (1 - g))) : [0, 0, 0];
};

// ─── (b) another converter's answers ───
{
  // avconvert, macOS, 2027-01-01, Preset1280x720: signal i / 31 as grey, then every mix of 0.2, 0.4, 0.6 and 0.8.
  const GREY = { HLG: [0, 2, 11, 19, 27, 34, 41, 48, 54, 60, 67, 72, 77, 83, 88, 94, 98, 104, 111, 117, 125, 133, 141, 151, 161, 172, 183, 195, 209, 223, 238, 252],
    PQ: [0, 4, 10, 15, 22, 28, 37, 46, 56, 68, 81, 95, 110, 129, 148, 172, 194, 214, 229, 239, 246, 250, 252, 252, 252, 252, 252, 252, 252, 252, 252, 252] };
  const MIX = '42,42,42 33,39,86 19,34,124 0,30,186 0,84,31 0,84,80 0,80,123 0,74,183 0,123,5 0,123,72 0,122,116 0,116,181 0,180,0 0,181,45 0,180,100 0,180,172 100,30,38 97,28,84 89,25,124 73,19,186 82,81,28 80,80,80 73,75,120 55,70,182 34,120,3 26,119,68 13,118,115 0,113,180 0,179,0 0,180,44 0,180,100 0,179,172 146,0,32 146,0,80 143,0,122 130,0,186 138,69,24 134,69,74 133,68,119 122,62,183 118,116,0 117,116,68 115,115,115 103,108,180 26,178,0 22,178,44 0,176,97 0,176,172 218,0,24 217,0,72 216,0,113 214,0,182 214,38,12 211,39,67 212,37,111 207,35,179 202,97,0 202,97,62 202,97,108 198,96,176 174,171,0 173,171,38 172,169,95 169,169,169'.split(' ').map(t => t.split(',').map(Number));
  const say = e => `mean ${(e.reduce((p, v) => p + v, 0) / e.length).toFixed(1)}, most ${Math.max(...e).toFixed(0)} of 255`, under = (e, m, x) => e.reduce((p, v) => p + v, 0) / e.length < m && Math.max(...e) <= x;
  for (const [k, x] of [['HLG', 10], ['PQ', 5]]) { const e = GREY[k].map((v, i) => Math.abs(255 * toStandard(k, [i / 31, i / 31, i / 31])[0] - v)); check(`(b) ${k} greys land where macOS puts them`, under(e, 3, x), say(e)); }
  const e = MIX.flatMap((v, i) => toStandard('HLG', [i >> 4, (i >> 2) & 3, i & 3].map(n => 0.2 + 0.2 * n)).map((c_, j) => Math.abs(255 * c_ - v[j])));
  check('(b) and 64 HLG colours', under(e, 4, 18), say(e));
  let grey = 0, back = 0;
  for (const k of ['HLG', 'PQ']) for (let i = 0, last = -1; i <= 100; i++) { const t = toStandard(k, [i / 100, i / 100, i / 100]); grey = Math.max(grey, Math.max(...t) - Math.min(...t)); if (t[0] < last - 1e-9) back++; last = t[0]; }
  check('(b) greys stay grey, and brighter never comes out darker', grey < 1e-4 && back === 0 && toStandard('HLG', [0, 0, 0])[0] === 0 && toStandard('HLG', [1, 1, 1])[0] > 0.999, `${grey.toExponential(1)}, ${back} back`);
}

// ─── (c) where it goes ───
{
  const T = tonePre('HLG'), t = toneFilter('HLG');
  check('(c) behind the first scale, with what came before it still before', late(`crop=1:2:3:4,${T}fps=4,scale=640:-2:flags=area,format=gray`) === `crop=1:2:3:4,fps=4,scale=640:-2:flags=area,${t},format=gray`);
  check('(c) a comma in quotes or escaped does not end the scale', late(`${T}select='eq(n,1)',scale='trunc(min(640,iw)/2)*2':-2:flags=area,format=gray`) === `select='eq(n,1)',scale='trunc(min(640,iw)/2)*2':-2:flags=area,${t},format=gray`
    && late(`${T}scale=min(640\\,iw):-2,format=gray`) === `scale=min(640\\,iw):-2,${t},format=gray`);
  check('(c) no scale, or one in a branch only: it stays in front', late(T.slice(0, -1)) === t && late(`${T}format=rgb24`) === `${T}format=rgb24` && late(`${T}split[a][b];[a]scale=8:8[c];[b][c]vstack`) === `${T}split[a][b];[a]scale=8:8[c];[b][c]vstack`);
  check('(c) one decode split for two reads: behind the scale of each', late(`${T}showinfo,split=2[h][c];[h]scale=480:270:flags=area,format=gray16le[a];[c]scale=64:36:flags=area,format=gray[b];[a][b]vstack=inputs=2`) === `showinfo,split=2[h][c];[h]scale=480:270:flags=area,${t},format=gray16le[a];[c]scale=64:36:flags=area,${t},format=gray[b];[a][b]vstack=inputs=2`);
  check('(c) no scale: behind what only picks frames, so the rest are not converted for nothing', late(`crop=2:2:0:0,${T}fps=2`) === `crop=2:2:0:0,fps=2,${t}` && late(`${T}setpts=PTS-STARTPTS,select='eq(n,1)',format=gray`) === `setpts=PTS-STARTPTS,select='eq(n,1)',${t},format=gray`);
  check('(c) a standard clip\'s chain is not touched', tonePre(null) === '' && toneFilter(null) === '' && late('fps=4,scale=640:-2') === 'fps=4,scale=640:-2');
  // Windows allows no colon in a folder's name, and has one in every path already.
  const odd = path.join(dir, process.platform === 'win32' ? "it's [a], b; c" : "it's [a], b; c: d"); fs.mkdirSync(odd);
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { toneFilter } from ${JSON.stringify(new URL('./watchhdr.mjs', import.meta.url).href)}; import { spawnSync } from 'node:child_process';
    const r = spawnSync(${JSON.stringify(ff)}, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=16x16:d=0.1', '-vf', toneFilter('PQ'), '-f', 'null', '-'], { encoding: 'utf8' }); console.log(r.status, r.stderr);`], { encoding: 'utf8', env: { ...process.env, TMPDIR: odd, TEMP: odd, TMP: odd } });
  check('(c) a temp folder with quotes, commas and brackets in its name', r.stdout.trim() === '0', (r.stdout + r.stderr).trim().slice(0, 200));
  check('(c) the table is gone when the run ends', fs.readdirSync(odd).length === 0, fs.readdirSync(odd).join());
}

// ─── made clips: the same picture three ways ───
const KINDS = ['sdr', 'HLG', 'PQ'];
const write = (name, kind, W, H, frames, fps, f) => {
  const px = Buffer.alloc(W * H * 6 * frames), seen = new Map();
  for (let t = 0, o = 0; t < frames; t++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Colours to 64 steps a channel, each converted once.
    const s = f(x, y, t).map(v => Math.round(Math.max(0, Math.min(1, v)) * 64)), key = s[0] * 4225 + s[1] * 65 + s[2];
    let e = seen.get(key); if (!e) { e = (kind === 'sdr' ? s.map(v => v / 64) : up(kind, s.map(v => v / 64))).map(v => Math.round(65535 * Math.min(1, v))); seen.set(key, e); }
    for (let j = 0; j < 3; j++, o += 2) px.writeUInt16LE(e[j], o);
  }
  const file = path.join(dir, `${name}-${kind}.mkv`), [sp, trc, prim, mat] = kind === 'sdr' ? ['bt709', 'bt709', 'bt709', 'bt709'] : ['bt2020', kind === 'PQ' ? 'smpte2084' : 'arib-std-b67', 'bt2020', 'bt2020nc'];
  const r = spawnSync(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-vf', `scale=out_color_matrix=${sp}:out_range=tv,format=yuv444p10le,setparams=range=tv:color_primaries=${prim}:color_trc=${trc}:colorspace=${mat}`,
    '-color_primaries', prim, '-color_trc', trc, '-colorspace', mat, '-c:v', 'ffv1', file], { input: px, maxBuffer: 1 << 30 });
  if (r.status) throw new Error(String(r.stderr));
  return file;
};
const grab = (file, vf, n = 1) => { const r = spawnSync(ff, ['-v', 'error', '-i', file, '-vf', vf, '-frames:v', String(n), '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 30 }); if (r.status) throw new Error(String(r.stderr)); return r.stdout; };

// ─── (d) known colours ───
{
  // Six greys from black to 70%, then eighteen colours, pale to strong.
  const cols = Array.from({ length: 24 }, (_, i) => (i < 6 ? [i * 0.14, i * 0.14, i * 0.14] : [0.05 + 0.1625 * ((i * 7) % 5), 0.05 + 0.1083 * ((i * 3) % 7), 0.05 + 0.2166 * ((i * 5) % 4)]));
  const files = Object.fromEntries(KINDS.map(k => [k, write('patches', k, 96, 64, 1, 10, (x, y) => cols[(y >> 4) * 6 + (x >> 4)])]));
  const off = (buf, want) => { const e = want.map((v, i) => Math.abs(buf[i] - v)); return { mean: e.reduce((p, v) => p + v, 0) / e.length, max: Math.max(...e) }; };
  const sdr = { rgb: grab(files.sdr, 'scale=6:4:flags=area,format=rgb24'), grey: grab(files.sdr, 'scale=6:4:flags=area,format=yuv444p,extractplanes=y') };
  const say = e => `mean ${e.mean.toFixed(1)}, most ${e.max.toFixed(0)} of 255`;
  for (const k of ['HLG', 'PQ']) {
    check(`(d) ${k}: the file is known for what it is`, toneKind(ff, files[k]) === k);
    const pre = tonePre(k), front = off(grab(files[k], `${pre}scale=6:4:flags=area,format=rgb24`), [...sdr.rgb]), back = off(grab(files[k], late(`${pre}scale=6:4:flags=area,format=rgb24`)), [...sdr.rgb]);
    const grey = off(grab(files[k], late(`${pre}scale=6:4:flags=area,format=yuv444p,extractplanes=y`)), [...sdr.grey]), none = off(grab(files[k], 'scale=6:4:flags=area,format=rgb24'), [...sdr.rgb]);
    check(`(d) ${k}: 24 colours come back within 1.5 levels on average and 10 at most`, back.mean < 1.5 && back.max <= 10, say(back));
    check(`(d) ${k}: the same before the scale as after it`, Math.abs(front.mean - back.mean) < 0.5 && front.max <= 10, say(front));
    check(`(d) ${k}: their brightness too`, grey.mean < 1.5 && grey.max <= 4, say(grey));
    check(`(d) ${k}: without the conversion they are far off`, none.mean > 10, say(none));
  }
  check('(d) the standard file is not taken for HDR', toneKind(ff, files.sdr) === null);
}

// ─── (e) a watch of each ───
const W = 320, H = 180, FPS = 12, N = 36;
const scene = (x, y, t) => {
  const u = x / W, v = y / H, r = Math.hypot(x - 90 - 3 * t, (y - 90) * 1.0), ring = r < 34;
  if (ring) return [0.7, 0.35 + 0.1 * Math.sin(r / 4), 0.12];
  const s = 0.5 + 0.5 * Math.sin(9 * u + 4 * v + t / 7);
  return [0.08 + 0.25 * s, 0.14 + 0.4 * v * s, 0.3 + 0.35 * (1 - v)];
};
const film = Object.fromEntries(KINDS.map(k => [k, write('film', k, W, H, N, FPS, scene)]));
const json = o => JSON.parse(fs.readFileSync(path.join(o, 'design.json'), 'utf8'));
const run = async (k, more = {}, name = k) => { const out = path.join(dir, `out-${name}`); const r = await watchVideo(film[k], { out, quiet: true, report: false, faces: false, text: false, ...more }); return { r, d: json(out), md: fs.readFileSync(path.join(out, 'summary.md'), 'utf8') }; };
const mean = (rows, key) => rows.reduce((s, r) => s + r[key], 0) / rows.length;
{
  const base = await run('sdr'), nums = x => ({ light: mean(x.r.rows, 'lum'), saturation: mean(x.r.rows, 'sat'), colourful: x.d.colour?.colourfulness ?? x.d.colourfulness, motion: mean(x.r.rows, 'motion') });
  const b0 = nums(base), far = x => { const n = nums(x); return Object.fromEntries(Object.keys(b0).filter(k => Number.isFinite(b0[k])).map(k => [k, Math.abs(n[k] - b0[k]) / Math.abs(b0[k])])); };
  const say = f => Object.entries(f).map(([k, v]) => `${k} ${(100 * v).toFixed(1)}% off`).join(', ');
  check('(e) the standard film has nothing about HDR anywhere', !('hdr' in base.d) && !/HDR/.test(base.md));
  for (const k of ['HLG', 'PQ']) {
    const on = await run(k), raw = await run(k, { toneMap: false }, `${k}-off`), f = far(on), g = far(raw);
    check(`(e) ${k} reads like the standard film, every number within 3%`, Object.values(f).every(v => v < 0.03), say(f));
    check(`(e) ${k} with --no-tone-map does not: something is over 10% off`, Object.values(g).some(v => v > 0.1), say(g));
    check(`(e) ${k}: design.json and the summary say what was done`, on.d.hdr?.transfer === k && on.d.hdr.converted === true && new RegExp(`HDR: the file is ${k}, converted`).test(on.md) && raw.d.hdr?.converted === false && /NOT converted/.test(raw.md));
  }
}

// ─── (f) every decode of a run ───
if (process.platform === 'win32') console.log('     (f) not run: the log needs a shell script in ffmpeg\'s place');
else {
    const calls = async k => {
    const log = path.join(dir, `calls-${k}.txt`), wrap = path.join(dir, `ff-${k}.sh`);
    fs.writeFileSync(wrap, `#!/bin/sh\n(IFS=$(printf '\\037'); printf '%s\\n' "$*" >> "${log}")\nexec "${ff}" "$@"\n`, { mode: 0o755 });
    const r = await new Promise(done => { let stderr = ''; const p = spawn(process.execPath, [path.join(HERE, 'watch.mjs'), film[k], '--out', path.join(dir, `calls-${k}`), '--waves', '--probe-arc', '--at', '1', '--structure', '--expressions', '--cuts', 'transnet'], { env: { ...process.env, FFMPEG: wrap }, stdio: ['ignore', 'ignore', 'pipe'] });
      p.stderr.on('data', d => { stderr += d; }); p.on('close', status => done({ status, stderr })); });
    const all = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => l.split('\x1f'));
    // The film's picture decoded to something: not a look at the header (-i and nothing after), nor sound alone, nor showinfo's look at the clock.
    return { status: r.status, err: r.stderr, all: all.filter(c => { const i = c.indexOf('-i'); return c[i + 1] === film[k] && c.length > i + 3 && !c.includes('-vn') && !(c[c.indexOf('-vf') + 1] === 'showinfo') && !/ebur128/.test(c.join(' ').replace(/signalstats.*/, '')); }) };
  };
  const [h, s] = await Promise.all(['HLG', 'sdr'].map(calls)), toned = c => c.some(x => x.includes('lut3d=')), stored = c => c.some(x => x.includes('extractplanes'));
  const bare = h.all.filter(c => !toned(c) && !stored(c)), first = h.all.filter(c => { const f = c.find(x => x.includes('lut3d=')) ?? '', at = f.indexOf('lut3d='), sc = f.search(/(^|,)scale=(?!out_color)/); return sc > at; });
  check('(f) every decode of an HDR film converts it', h.status === 0 && h.all.length >= 12 && bare.length === 0, `${h.all.length} decodes; ${bare.map(c => c.slice(c.indexOf('-i') + 2).join(' ').slice(0, 120)).join(' | ') || h.err.slice(-200)}`);
  check('(f) and after its scale, where there is one', first.length === 0, first.map(c => c.join(' ').slice(-160)).join(' | '));
  // The model is fetched once; without it there is no such decode, and this says so.
  check('(f) TransNet\'s frames among them, when it reads the cuts', h.all.some(c => c.includes('48x27') && toned(c)), h.err.slice(-200));
  check('(f) the range read takes it as stored', h.all.filter(stored).length > 0 && !h.all.filter(stored).some(toned));
  check('(f) no decode of a standard film does', s.status === 0 && s.all.length === h.all.length && !s.all.some(toned), `${s.all.length} decodes`);
}

// ─── (g) the other commands ───
{
  const apart = (p, q) => { let s = 0; const n = Math.min(p.length, q.length); for (let i = 0; i < n; i++) s += Math.abs(p[i] - q[i]); return n ? s / n : Infinity; };
  const still = f => grab(f, 'scale=32:18:flags=area,format=rgb24');
  const made = {};
  for (const k of ['sdr', 'HLG']) {
    const out = path.join(dir, `g-${k}`); fs.mkdirSync(out);
    const t = (await decodeSmall({ ff, file: film[k], hdr: toneKind(ff, film[k]) })).frames;
    const best = exportBest({ ff, file: film[k], out, best: { from: 0.5, to: 1.5, at: 1 }, crop: null, hasAudio: false, hdr: toneKind(ff, film[k]) });
    made[k] = { transnet: t, 'rating clip': still(rateClip({ ff, file: film[k], from: 0, span: 2, out, hasAudio: false })), 'best clip': still(best.clip), 'best still': still(best.still), beside: await besideRead({ ff, input: film[k] }) };
    made[k].bits = spawnSync(ff, ['-hide_banner', '-i', best.still], { encoding: 'utf8' }).stderr;
  }
  for (const k of ['transnet', 'rating clip', 'best clip', 'best still']) { const e = apart(made.sdr[k], made.HLG[k]); check(`(g) ${k}: an HDR film's is the standard film's`, made.sdr[k].length > 0 && made.sdr[k].length === made.HLG[k].length && e < 2.5, `${e.toFixed(1)} levels apart`); }
  check('(g) the best still is an ordinary 8-bit picture', /png, rgb24/.test(made.HLG.bits));
  const flat = (o, p = '') => Object.entries(o ?? {}).flatMap(([k, v]) => (typeof v === 'number' ? [[p + k, v]] : v && typeof v === 'object' ? flat(v, `${p}${k}.`) : []));
  const bs = new Map(flat(made.sdr.beside)), sat = [...bs.keys()].filter(k => /satur|colourful|contrast|light/i.test(k)), hb = new Map(flat(made.HLG.beside));
  const worst = sat.map(k => [k, Math.abs(hb.get(k) - bs.get(k)) / Math.max(0.05, Math.abs(bs.get(k)))]).sort((p, q) => q[1] - p[1])[0];
  check('(g) beside: its colour and light figures agree', sat.length > 0 && worst[1] < 0.06, `${sat.length} figures, worst ${worst?.[0]} ${(100 * (worst?.[1] ?? 1)).toFixed(1)}% off`);
}

console.log(`${total - failed}/${total} ok`);
process.exit(failed ? 1 : 0);
