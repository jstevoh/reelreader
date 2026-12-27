/**
 * Known answers for the colour range read (scripts/watchrange.mjs, PLAN R-425).
 *
 *   (a) the label, from the lines ffmpeg 6 and 9 print for real files.
 *   (b) made brightness planes, one rule each: a full picture under a limited
 *       label or none; a correct limited one; codec ringing at hard edges; a
 *       border of zeros; black at 16 with something under it; a camera's
 *       highlights; a limited picture under a full label; low contrast under
 *       a full label, and one end alone on its mark; ten bits.
 *   (c) end to end on made clips: the same picture stored both ways, each with
 *       the right label and the wrong one (only the label changed, not a
 *       pixel): the two right ones say nothing and agree on contrast, the two
 *       wrong ones say so in summary.md, design.json and the report, and
 *       their contrast is off in the direction the line gives. The command
 *       the line gives is what sets the labels here.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { addLevels, rangeLabel, rangeLines, rangeOf } from './watchrange.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };

// ─── (a) the label ───
{
  const l = s => rangeLabel(`  Stream #0:0[0x1](und): Video: ${s}, 640x360 [SAR 1:1 DAR 16:9], 2150 kb/s, 30 fps`);
  check('(a) labels as ffmpeg prints them', l('h264 (High) (avc1 / 0x31637661), yuvj420p(pc, progressive)') === 'full' && l('h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive)') === 'limited'
    && l('h264 (High) (avc1 / 0x31637661), yuv420p(progressive)') === 'none' && l('vp9 (Profile 0), yuv420p') === 'none' && l('hevc (Main 10), yuv420p10le(pc, bt2020nc/bt2020/smpte2084)') === 'full');
  check('(a) an RGB picture has no range to ask about', l('png, rgb24(pc, gbr/unknown/unknown)') === null && rangeOf(new Array(256).fill(1), null) === null);
}

// ─── (b) made planes ───
const W = 640, H = 360, clamp = v => Math.max(0, Math.min(255, Math.round(v)));
const pic = f => { const b = Buffer.alloc(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[y * W + x] = clamp(f(x, y)); return b; };
// Light from 0 to 1 with real blacks and whites in it, and how each scale stores it.
const light = (x, y, t = 0) => Math.max(0, Math.min(1, 0.5 + 0.58 * Math.sin((x + 40 * t) / 70) * Math.cos(y / 60)));
const full = v => 255 * v, limited = v => 16 + 219 * v;
const read = (f, label) => rangeOf(addLevels(new Array(256).fill(0), pic(f), W, H), label);
const say = r => `${r.verdict}, below ${r.below}, above ${r.above}, ${r.darkest} to ${r.brightest}`;
const is = (name, f, label, want) => { const r = read(f, label); check(`(b) ${name}: ${want}`, r.verdict === want && (rangeLines(r).length === 0) === (want === 'agrees'), say(r)); };
is('full picture, no label', (x, y) => full(0.02 + 0.98 * light(x, y)), 'none', 'full');
is('full picture labelled limited', (x, y) => full(0.02 + 0.98 * light(x, y)), 'limited', 'full');
is('full picture labelled full', (x, y) => full(light(x, y)), 'full', 'agrees');
is('limited picture, no label', (x, y) => limited(light(x, y)), 'none', 'agrees');
// One pixel in eight along hard edges thrown 12 levels past black and white: more than one in a hundred of them all.
is('ringing at hard edges', (x, y) => { const on = (x >> 4) & 1, edge = x % 16 === 0; return on ? 235 + (edge ? 12 : 0) : 16 - (edge ? 12 : 0); }, 'none', 'agrees');
is('a border of zeros', (x, y) => (x < 80 || x >= 560 ? 0 : limited(light(x, y))), 'none', 'agrees');
is('black at 16 with an insert under it', (x, y) => (y < 180 ? 16 : x < 60 ? 6 + (x % 12 < 6 ? 0 : 4) : limited(0.1 + 0.8 * light(x, y))), 'none', 'shadows');
is("a camera's highlights", (x, y) => (x < 60 ? 250 : limited(0.1 + 0.8 * light(x, y))), 'limited', 'highlights');
is('limited picture labelled full', (x, y) => limited(light(x, y)), 'full', 'limited');
is('low contrast labelled full', (x, y) => 60 + 100 * light(x, y), 'full', 'agrees');
is('black on 16 alone, labelled full', (x, y) => 16 + 150 * light(x, y), 'full', 'agrees');
is('white on 235 alone, labelled full', (x, y) => 80 + 155 * light(x, y), 'full', 'agrees');
{
  const f = (x, y) => full(0.02 + 0.98 * light(x, y)), a = pic(f), d = Buffer.alloc(2 * W * H); a.forEach((v, i) => d.writeUInt16LE(v * 4, 2 * i));
  const h8 = addLevels(new Array(256).fill(0), a, W, H), h10 = addLevels(new Array(256).fill(0), d, W, H, 2);
  check('(b) ten bits count the same as eight', h8.every((v, i) => v === h10[i]));
}

// ─── (c) end to end ───
const ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'range-')), FPS = 24;
// Planes go in as yuv420p and come out as yuv420p, so ffmpeg converts nothing and the levels are the ones drawn.
const clip = (name, scale) => new Promise((ok, no) => {
  const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', file]);
  // Warm on the left, cool on the right, stronger on the full scale as brightness is.
  const uv = Buffer.alloc(W * H / 2); const k = scale === full ? 1 : 224 / 255;
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) { const c = 40 * k * Math.cos(x / 60); uv[y * W / 2 + x] = clamp(128 - c); uv[W * H / 4 + y * W / 2 + x] = clamp(128 + c); }
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { for (let i = 0; i < 3 * FPS; i++) if (!p.stdin.write(Buffer.concat([pic((x, y) => scale(light(x, y, i / FPS))), uv]))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
const relabel = (file, flag) => { const out = file.replace('.mp4', `-${flag ? 'full' : 'limited'}.mp4`), r = spawnSync(ff, ['-v', 'error', '-y', '-i', file, '-c', 'copy', '-bsf:v', `h264_metadata=video_full_range_flag=${flag}`, out], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return out; };
const watch = async file => {
  const out = `${file}-out`; await watchVideo(file, { out, quiet: true, faces: false, text: false, structure: false, probeArc: false, cadence: false, texture: false, blink: false });
  const text = n => fs.readFileSync(path.join(out, n), 'utf8'), design = JSON.parse(text('design.json'));
  return { line: text('summary.md').split('\n').find(l => /^- colour range:/.test(l)) ?? 'no line', range: design.range, contrast: design.quality.contrastRangeMed, colour: design.colourfulness.med, report: /colour range/.test(text('report.html')) };
};
try {
  const [f, l] = await Promise.all([clip('f.mp4', full), clip('l.mp4', limited)]);
  // One at a time: watchVideo keeps its options in one place.
  const got = []; for (const c of [relabel(f, 1), relabel(f, 0), relabel(l, 0), relabel(l, 1)]) got.push(await watch(c));
  const [ff_, fl, ll, lf] = got;
  const nums = `contrast ${ff_.contrast} and ${ll.contrast} right, ${fl.contrast} crushed, ${lf.contrast} washed out; colour ${ff_.colour.toFixed(1)} and ${ll.colour.toFixed(1)}, ${fl.colour.toFixed(1)}, ${lf.colour.toFixed(1)}`;
  check('(c) both right labels: no line, and the same contrast', ff_.line === 'no line' && ll.line === 'no line' && ff_.range.verdict === 'agrees' && ff_.range.label === 'full' && ll.range.label === 'limited' && Math.abs(ff_.contrast - ll.contrast) <= 4, nums);
  check('(c) full labelled limited is named', fl.range.verdict === 'full' && /looks full/.test(fl.line) && /h264_metadata=video_full_range_flag=1 /.test(fl.line) && fl.report, fl.line);
  check('(c) limited labelled full is named', lf.range.verdict === 'limited' && /washed out/.test(lf.line) && /h264_metadata=video_full_range_flag=0 /.test(lf.line) && lf.report, lf.line);
  check('(c) the wrong labels move contrast and colour the way the lines say', lf.contrast < ll.contrast - 20 && lf.colour < 0.95 * ll.colour && fl.colour > 1.03 * ff_.colour && fl.contrast >= ff_.contrast, nums);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(`${total - failed}/${total} colour range checks passed`);
process.exit(failed ? 1 : 0);
