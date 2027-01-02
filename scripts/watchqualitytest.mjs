#!/usr/bin/env node
/**
 * `node scripts/watchqualitytest.mjs`: the technical-quality read
 * (watchquality.mjs, PLAN R-40) held to pictures whose answers are known by
 * construction.
 *
 * Why this exists: the read is meant to be fitted against public quality
 * scores (YouTube-UGC, LIVE), and a fit can make any number look useful, so
 * each measure is first held to a made answer, chosen so the obvious wrong
 * measure fails it:
 *
 * - blur: one texture (blobs at three scales under hard-edged shapes) blurred by a Gaussian of 0, 1, 2 and 4 pixels must
 *   read in that order, and the sharp one sharp; a measure of contrast alone
 *   would not move, since blurring a texture keeps its mean and most of its
 *   spread at the scale of the blobs.
 * - noise: Gaussian noise of 0, 2, 5 and 10 grey levels on a smooth ramp
 *   must read within a fifth of its sigma, and noise on a busy texture
 *   within two fifths (edges answer the mask too; the flattest 80% is what
 *   keeps them out). The noise-free texture must read low, or the measure
 *   is reading detail.
 * - clipping: a picture with known blown and crushed shares.
 * - flicker: a steady picture, a slow fade (no flicker: a fade is not a
 *   pulse) and lights pulsing at 2 Hz sampled 10 a second, whose answer is
 *   arithmetic: amplitude 10 grey levels gives an RMS second difference of
 *   10 / sqrt 2 times 4 sin^2(pi / 5), 9.77; and a cut left out.
 * - comfort (v0.4.0 item 3): a flat grey frame has no spread whatever its
 *   level; a ramp from 64 to 191 spreads 125 with 1% cut from each end (127
 *   end to end); one white and one black pixel on flat grey do not move it
 *   (the bare max less min would read 255); of four samples at 20, 34, 36
 *   and 240 of 255, two are crushed (under 35) and one blown (over 235).
 *   Through watchVideo, a clip half at 20 and half at 245 reads about half
 *   crushed and half blown.
 * - tape lines (R-179): 1 px dashes 8 to 20 px long, new in every frame over a
 *   still texture, are counted near the number drawn (fewer over a drifting
 *   one, where before and after disagree at its edges); the drift alone,
 *   sensor noise of 4 levels, rain (the same dashes upright), blinds that move
 *   by half their pitch a frame, and one flashing sign are not a fault.
 *   Through a codec and `dropoutRead`, at 30 frames a second and with every
 *   frame stored twice, the dashed clip is and the clean one is not; the
 *   Footage section says it only then.
 * - the watch itself: a drifting texture encoded clean, blurred and noisy
 *   through `watchVideo`, each read in design.json and summary.md, the soft
 *   one softer and the noisy one noisier, and cardMetrics carrying them.
 *
 * Nothing but node and ffmpeg (for the last). About half a minute.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { blurRatio, noiseSigma, qualityFrame, flicker, qualityRead, comfortRead, comfortLine, lumaSpread, thinLines, dropoutRead } from './watchquality.mjs';
import { toWork, blur } from './watchimage.mjs';
import { cardMetrics } from './watchcard.mjs';

let fails = 0, oks = 0;
const ok = (cond, msg) => { if (cond) { oks++; console.log(`ok    ${msg}`); } else { fails++; console.log(`FAIL  ${msg}`); } };
const f2 = x => (x == null ? '–' : Number(x).toFixed(2));

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = r => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const W = 480, H = 320;
/** A texture: blobs at three scales, as luminance 0 to 1. */
function texture(seed = 3) {
  const r = rng(seed), out = new Float32Array(W * H);
  for (const [sig, amp] of [[1.5, 0.5], [4, 0.8], [12, 1]]) {
    const n = Float32Array.from({ length: W * H }, () => r() - 0.5), b = blur(n, W, H, sig);
    let sd = 0; for (const v of b) sd += v * v; sd = Math.sqrt(sd / b.length);
    for (let i = 0; i < out.length; i++) out[i] += amp * b[i] / sd;
  }
  let lo = Infinity, hi = -Infinity; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let i = 0; i < out.length; i++) out[i] = 0.1 + 0.6 * (out[i] - lo) / (hi - lo);
  // Hard-edged shapes over the blobs: what a sharp photograph has and a
  // soft one loses. Blobs alone are soft already at their finest scale.
  for (let k = 0; k < 60; k++) {
    const x0 = Math.floor(r() * W), y0 = Math.floor(r() * H), w = 8 + Math.floor(r() * 60), h = 8 + Math.floor(r() * 60), v = 0.1 + 0.8 * r();
    for (let y = y0; y < Math.min(H, y0 + h); y++) for (let x = x0; x < Math.min(W, x0 + w); x++) out[y * W + x] = 0.5 * out[y * W + x] + 0.5 * v;
  }
  return out;
}
const quant = L => Float32Array.from(L, v => Math.round(Math.max(0, Math.min(1, v)) * 255) / 255);
const withNoise = (L, sigma, seed) => { const g = gauss(rng(seed)); return quant(Float32Array.from(L, v => v + (sigma / 255) * g())); };

// ─── blur ─────────────────────────────────────────────────────────────────────
const tex = texture();
const blurs = [0, 1, 2, 4].map(s => blurRatio(quant(blur(tex, W, H, s)), W, H));
ok(blurs.every((b, i) => i === 0 || b > blurs[i - 1] + 0.03), `blur rises with the Gaussian: sigma 0, 1, 2, 4 px read ${blurs.map(f2).join(', ')}`);
ok(blurs[0] < 0.4 && blurs[3] > 0.6, `the sharp texture reads sharp (${f2(blurs[0])} under 0.4) and the 4 px blur soft (${f2(blurs[3])} over 0.6)`);
const flatBlur = blurRatio(new Float32Array(W * H).fill(0.5), W, H);
ok(flatBlur == null, 'a flat grey has no blur to read (null, not 0 or 1)');

// ─── noise ────────────────────────────────────────────────────────────────────
const ramp = Float32Array.from({ length: W * H }, (_, i) => 0.2 + 0.6 * ((i % W) / W) * 0.5 + 0.3 * (Math.floor(i / W) / H));
const nRamp = [0, 2, 5, 10].map((s, i) => noiseSigma(withNoise(ramp, s, 10 + i), W, H));
ok(nRamp[0] < 0.6, `a clean ramp reads almost no noise: ${f2(nRamp[0])} grey levels (8-bit rounding alone is 0.29)`);
ok([2, 5, 10].every((s, i) => Math.abs(nRamp[i + 1] - s) <= 0.2 * s), `noise of 2, 5 and 10 grey levels on a ramp reads ${nRamp.slice(1).map(f2).join(', ')} (each within a fifth)`);
const nTex0 = noiseSigma(quant(tex), W, H), nTex5 = noiseSigma(withNoise(tex, 5, 20), W, H);
ok(nTex0 < 1.5, `the noise-free texture reads ${f2(nTex0)} grey levels: detail is not taken for noise`);
ok(Math.abs(nTex5 - 5) <= 2, `noise of 5 on the texture reads ${f2(nTex5)} (within two fifths)`);

// ─── clipping ─────────────────────────────────────────────────────────────────
{
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = x < 0.3 * W ? 255 : x < 0.4 * W ? 0 : 128; px.fill(v, (y * W + x) * 3, (y * W + x) * 3 + 3); }
  const q = qualityFrame(toWork(px, W, H));
  ok(Math.abs(q.clipHigh - 0.3) < 0.01 && Math.abs(q.clipLow - 0.1) < 0.01, `a picture 30% white and 10% black reads ${(100 * q.clipHigh).toFixed(1)}% blown and ${(100 * q.clipLow).toFixed(1)}% crushed`);
}

// ─── flicker ──────────────────────────────────────────────────────────────────
{
  const N = 100, still = Array(N).fill(0.5), fade = Array.from({ length: N }, (_, k) => 0.2 + 0.6 * k / N);
  const pulse = Array.from({ length: N }, (_, k) => 0.5 + (10 / 255) * Math.sin(2 * Math.PI * 2 * k / 10));
  const fs_ = flicker(still), ff = flicker(fade), fp = flicker(pulse), want = (10 / Math.SQRT2) * 4 * Math.sin(Math.PI / 5) ** 2;
  ok(fs_ < 0.01 && ff < 0.01, `a steady picture and a slow fade read no flicker (${f2(fs_)}, ${f2(ff)})`);
  ok(Math.abs(fp - want) < 0.5, `lights pulsing 10 grey levels at 2 Hz read ${f2(fp)} (${f2(want)} by arithmetic)`);
  const cut = still.map((v, k) => (k < 50 ? 0.2 : 0.8)), skip = cut.map((_, k) => k === 50);
  ok(flicker(cut, skip) < 0.01 && flicker(cut) > 5, `a cut is left out when marked (${f2(flicker(cut, skip))}) and counted when not (${f2(flicker(cut))})`);
}

// ─── qualityRead on stills ────────────────────────────────────────────────────
{
  const toPx = L => { const px = Buffer.alloc(W * H * 3); for (let i = 0; i < L.length; i++) px.fill(Math.round(L[i] * 255), i * 3, i * 3 + 3); return { px, W, H }; };
  const q = qualityRead([toPx(quant(tex)), toPx(quant(blur(tex, W, H, 2))), toPx(quant(blur(tex, W, H, 4)))]);
  ok(q.stills === 3 && Math.abs(q.blur.med - blurs[2]) < 0.02 && q.blur.p10 <= q.blur.med && q.blur.p90 >= q.blur.med, `three stills: the median blur is the middle one's (${f2(q.blur.med)}), with ${f2(q.blur.p10)} to ${f2(q.blur.p90)} round it`);
}

// ─── comfort on a big screen ─────────────────────────────────────────────────
{
  const n = 10000, flat = new Float32Array(n).fill(0.5), ramp = Float32Array.from({ length: n }, (_, i) => (64 + (127 * (i % 128)) / 127) / 255);
  const hot = Float32Array.from(flat); hot[0] = 1; hot[1] = 0;
  ok(lumaSpread(flat) === 0 && lumaSpread(Float32Array.from(flat).fill(0.1)) === 0, 'a flat frame has no spread of luminance, light or dark');
  ok(Math.abs(lumaSpread(ramp) - 125) <= 1 && lumaSpread(ramp, 0) === 127, `a ramp 64 to 191 spreads ${lumaSpread(ramp)} with 1% cut each end, ${lumaSpread(ramp, 0)} end to end`);
  ok(lumaSpread(hot) === 0, `one white and one black pixel on grey do not make it contrasty (${lumaSpread(hot)})`);
  const c = comfortRead([20, 34, 36, 240].map(v => v / 255), [0, 100, 200, 50]);
  ok(c.darkCrushShare === 0.5 && c.highlightBlowoutShare === 0.25 && c.contrastRangeMed === 75, `20, 34, 36, 240: half crushed, a quarter blown, spread median 75 (${JSON.stringify(c)})`);
  ok(comfortRead([], []).darkCrushShare === null, 'no samples: null');
  // R-212: the line, and what it names.
  const some = comfortLine({ darkCrushShare: 0.1, highlightBlowoutShare: 0.05, contrastRangeMed: 180 })[0], much = comfortLine(c)[0], dye = comfortLine(c, { darkGround: true })[0];
  ok(/10\.0% of samples very dark/.test(some) && !/hard to follow|near-white screen/.test(some), `a tenth dark, a twentieth white: numbers, nothing named (${some})`);
  ok(/hard to follow/.test(much) && /near-white screen/.test(much) && !/hard to follow/.test(dye) && comfortLine(comfortRead([], [])).length === 0, `half dark and a quarter white: both named; on a liquid show's black ground the dark is not (${much})`);
}

// ─── through watchVideo ───────────────────────────────────────────────────────
{
  const ff = process.env.FFMPEG || 'ffmpeg';
  if (spawnSync(ff, ['-version'], { stdio: 'ignore' }).status !== 0) ok(false, 'ffmpeg is needed for the watch run');
  else {
    const { watchVideo } = await import('./watch.mjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-quality-'));
    const big = texture(9), BW = W, frames = [];
    for (let k = 0; k < 40; k++) {
      const px = Buffer.alloc(W * H * 3);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.round(big[y * BW + ((x + 2 * k) % W)] * 255); px.fill(v, (y * W + x) * 3, (y * W + x) * 3 + 3); }
      frames.push(px);
    }
    const make = (name, vf) => {
      const file = path.join(dir, name);
      const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '10', '-i', 'pipe:0', ...(vf ? ['-vf', vf] : []), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '8', file], { input: Buffer.concat(frames) });
      return r.status === 0 ? file : null;
    };
    const clips = { clean: make('clean.mp4'), soft: make('soft.mp4', 'gblur=sigma=3'), noisy: make('noisy.mp4', 'noise=alls=24:allf=t'),
      // Light pumping 0.15 of full brightness either way at 2.5 Hz (PLAN R-179).
      pumping: make('pumping.mp4', "eq=brightness='0.15*sin(2*PI*2.5*t)':eval=frame") };
    if (!Object.values(clips).every(Boolean)) ok(false, 'encode the three texture clips');
    else {
      const reads = {};
      for (const [k, f] of Object.entries(clips)) {
        const out = path.join(dir, k), r = await watchVideo(f, { out, rate: 10, frames: 6, quiet: true, report: false, liquid: false });
        reads[k] = { q: r.design.quality, md: fs.readFileSync(path.join(out, 'summary.md'), 'utf8'), dj: JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8')) };
      }
      const c = reads.clean.q, s = reads.soft.q, n = reads.noisy.q;
      ok(c?.stills > 0 && reads.clean.dj.quality?.blur?.med === c.blur.med, `design.json carries the quality read (${c?.stills} stills, blur ${f2(c?.blur?.med)})`);
      ok(/## Picture quality/.test(reads.clean.md) && /\*\*blur\*\* \d\.\d\d/.test(reads.clean.md) && /\*\*compression\*\* blockiness/.test(reads.clean.md), 'summary.md carries the picture quality section, with numbers and the compression figures');
      ok(s.blur.med > c.blur.med + 0.1, `the clip blurred by 3 px reads softer: ${f2(s.blur.med)} against ${f2(c.blur.med)}`);
      ok(n.noise.med > c.noise.med + 3, `the clip with noise added reads noisier: ${f2(n.noise.med)} grey levels against ${f2(c.noise.med)}`);
      ok(c.flicker != null && c.flicker < 1, `the steady drift reads no flicker (${f2(c.flicker)})`);
      // The Footage section names flicker over quality.flickerFault and not
      // under it: a strobe-lit TV clip said "clean" at 29.6 (R-179).
      const fl = md => md.split('## Footage')[1]?.split('\n## ')[0] ?? '';
      ok(reads.pumping.q.flicker > 15 && /- flicker: the brightness pumps/.test(fl(reads.pumping.md)) && !/flicker/.test(fl(reads.clean.md)),
        `pumping light (flicker ${f2(reads.pumping.q.flicker)}) is a fault in ## Footage, the steady drift is not`);
      const dark = Buffer.alloc(W * H * 3, 20), light = Buffer.alloc(W * H * 3, 245);
      frames.splice(0, frames.length, ...Array.from({ length: 40 }, (_, k) => (k < 20 ? dark : light)));
      const dl = make('darklight.mp4');
      const dq = (await watchVideo(dl, { out: path.join(dir, 'dl'), rate: 10, frames: 6, quiet: true, report: false, liquid: false })).design.quality;
      ok(Math.abs(dq.darkCrushShare - 0.5) <= 0.1 && Math.abs(dq.highlightBlowoutShare - 0.5) <= 0.1 && dq.contrastRangeMed <= 4 && c.contrastRangeMed >= 60,
        `half at 20, half at 245: ${dq.darkCrushShare} crushed, ${dq.highlightBlowoutShare} blown, spread ${dq.contrastRangeMed}; the texture spreads ${c.contrastRangeMed}`);
      const m = cardMetrics(reads.noisy.dj);
      ok(m.noise === n.noise.med && m.blur === n.blur.med && Number.isFinite(m.blockiness), `cardMetrics carries blur, noise and blockiness for the refit (noise ${f2(m.noise)}, blockiness ${f2(m.blockiness)})`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ─── tape lines (R-179) ──────────────────────────────────────────────────────
{
  const W = 640, H = 360;
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const base = (x, y, k) => 90 + 45 * Math.sin((x + 2 * k) / 23) * Math.cos((y + k) / 17) + 12 * Math.sin((x + y + 3 * k) / 5);
  const frame = (k, draw = null, f = base) => { const L = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) L[y * W + x] = f(x, y, k); draw?.(L); return L; };
  // 160 dashes a frame: 694 a megapixel.
  const dash = upright => L => { for (let i = 0; i < 160; i++) { const n = 8 + Math.floor(rnd() * 13), x = Math.floor(rnd() * (W - 24)), y = 3 + Math.floor(rnd() * (H - 30)), v = rnd() < 0.5 ? 40 : -40; for (let j = 0; j < n; j++) { const p = upright ? (y + j) * W + x : y * W + x + j; L[p] = Math.max(0, Math.min(255, L[p] + v)); } } };
  const read = (draw, f) => { const [a, b, c] = [0, 1, 2].map(k => frame(k, draw, f)); return { x: thinLines(a, b, c, W, H), y: thinLines(a, b, c, W, H, { across: false }) }; };
  const say = r => `${r.x.perMpx.toFixed(0)} across, ${r.y.perMpx.toFixed(0)} down, ${r.x.cells.toFixed(2)} of the cells`;
  const still = (x, y) => base(x, y, 0), tape = read(dash(false), still), rain = read(dash(true), still), clean = read(null), drift = read(dash(false));
  ok(tape.x.perMpx > 590 && tape.x.perMpx < 720 && tape.y.perMpx < 20 && tape.x.cells > 0.5, `694 dashes a megapixel, new each frame: ${say(tape)}`);
  ok(drift.x.perMpx > 300 && drift.y.perMpx < 20, `the same over a drifting texture, still over the bar of 300: ${say(drift)}`);
  ok(rain.x.perMpx < 20 && rain.y.perMpx > 590, `the same dashes upright (rain) lie down, not across: ${say(rain)}`);
  ok(clean.x.perMpx < 20, `the drifting texture alone has none: ${say(clean)}`);
  const noisy = read(L => { for (let p = 0; p < L.length; p++) L[p] = Math.max(0, Math.min(255, L[p] + 4 * Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd()))); });
  ok(noisy.x.perMpx < 100, `sensor noise of 4 levels is not lines: ${say(noisy)}`);
  const blinds = read(null, (x, y, k) => (((y + 4 * k) >> 1) % 4 === 0 ? 180 : 60));
  ok(blinds.x.perMpx < 20, `blinds moving half their pitch a frame are too long to be dashes: ${say(blinds)}`);

  const { findFfmpeg, watchVideo } = await import('./watch.mjs');
  const ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-tape-'));
  const film = (name, draw, twice = 1, rate = 30) => {
    const file = path.join(dir, `${name}.mp4`), all = Array.from({ length: 60 }, (_, k) => frame(k, draw)).flatMap(L => Array(twice).fill(L));
    spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(rate), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', file], { input: Buffer.concat(all) });
    return file;
  };
  const sign = L => { for (let i = 0; i < 12; i++) if (rnd() < 0.5) L.fill(230, (20 + 6 * i) * W + 30, (20 + 6 * i) * W + 60); };
  const A = film('tape', dash(false)), B = film('twice', dash(false), 2, 60), C = film('clean', null), S = film('sign', sign);
  const rd = f => dropoutRead({ ff, file: f, from: 0, span: 2 });
  const [ra, rb, rc, rs] = [await rd(A), await rd(B), await rd(C), await rd(S)];
  ok(ra?.seen && rb?.seen, `through H.264 the dashed clip is a fault, and so with every frame stored twice: ${JSON.stringify(ra)} ${JSON.stringify(rb)}`);
  ok(rc && !rc.seen && rs && !rs.seen, `the clean clip is not, nor one flashing sign: ${JSON.stringify(rc)} ${JSON.stringify(rs)}`);
  const foot = async (f, n) => { const out = path.join(dir, n); await watchVideo(f, { out, quiet: true, metricsOnly: true, report: false, faces: false, text: false, liquid: false }); return fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('## Footage')[1].split('\n## ')[0]; };
  const fa = await foot(A, 'a'), fc = await foot(C, 'c');
  ok(/- thin lines: short horizontal lines flicker over \d+% of the picture/.test(fa) && !/thin lines/.test(fc), `## Footage names them on the dashed clip only: ${fa.trim().split('\n').at(-1).slice(0, 90)}`);
  fs.rmSync(dir, { recursive: true, force: true });
}

// ─── noise kind (R-55) ───────────────────────────────────────────────────────
{
  const ff = process.env.FFMPEG || 'ffmpeg';
  if (spawnSync(ff, ['-version'], { stdio: 'ignore' }).status !== 0) ok(false, 'ffmpeg is needed for the noise-kind run');
  else {
    const { watchVideo } = await import('./watch.mjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-r55-'));
    const mkBase = (seed = 9) => {
      const r = rng(seed), out = new Float32Array(W * H);
      for (const [sig, amp] of [[1.5, 0.5], [4, 0.8], [12, 1]]) {
        const n = Float32Array.from({ length: W * H }, () => r() - 0.5), b = blur(n, W, H, sig);
        let sd = 0; for (const v of b) sd += v * v; sd = Math.sqrt(sd / b.length);
        for (let i = 0; i < out.length; i++) out[i] += amp * b[i] / sd;
      }
      let lo = Infinity, hi = -Infinity; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      for (let i = 0; i < out.length; i++) out[i] = 0.08 + 0.82 * (out[i] - lo) / (hi - lo);
      for (let k = 0; k < 60; k++) {
        const x0 = Math.floor(r() * W), y0 = Math.floor(r() * H), w = 8 + Math.floor(r() * 60), h = 8 + Math.floor(r() * 60), v = 0.08 + 0.84 * r();
        for (let y = y0; y < Math.min(H, y0 + h); y++) for (let x = x0; x < Math.min(W, x0 + w); x++) out[y * W + x] = 0.5 * out[y * W + x] + 0.5 * v;
      }
      return out;
    };
    // Fine real-like detail (overlapping small leaves/pebbles) so noiseSigma
    // reads high on a clean moving picture with no added noise.
    const mkFoliage = (seed = 17) => {
      const r = rng(seed), o = new Float32Array(W * H).fill(0.25);
      for (let k = 0; k < 6000; k++) {
        const cx = Math.floor(r() * W), cy = Math.floor(r() * H), rw = 1 + Math.floor(r() * 4), rh = 1 + Math.floor(r() * 3), v = 0.08 + 0.84 * r();
        for (let y = Math.max(0, cy - rh); y <= Math.min(H - 1, cy + rh); y++)
          for (let x = Math.max(0, cx - rw); x <= Math.min(W - 1, cx + rw); x++)
            if (((x - cx) / (rw + 0.5)) ** 2 + ((y - cy) / (rh + 0.5)) ** 2 <= 1) o[y * W + x] = v;
      }
      return o;
    };
    const mkFine = (seed = 11) => {
      const r = rng(seed), out = new Float32Array(W * H);
      for (const [sig, amp] of [[0.6, 0.35], [1.5, 0.6], [4, 0.8], [12, 1]]) {
        const n = Float32Array.from({ length: W * H }, () => r() - 0.5), b = blur(n, W, H, sig);
        let sd = 0; for (const v of b) sd += v * v; sd = Math.sqrt(sd / b.length);
        for (let i = 0; i < out.length; i++) out[i] += amp * b[i] / sd;
      }
      let lo = Infinity, hi = -Infinity; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      for (let i = 0; i < out.length; i++) out[i] = 0.08 + 0.82 * (out[i] - lo) / (hi - lo);
      return out;
    };
    const mkLitCrisp = (seed = 13) => {
      const r = rng(seed), b = mkBase(seed), o = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = Math.max(0, Math.min(1, (0.15 + 0.85 * (x / W)) * (b[y * W + x] + (r() - 0.5) * 0.08)));
      return o;
    };
    const shiftFrame = (L, dx, dy) => {
      const o = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = L[((y + dy) % H) * W + ((x + dx) % W)];
      return o;
    };
    const toRgb = L => {
      const px = Buffer.alloc(W * H * 3);
      for (let i = 0; i < L.length; i++) { const v = Math.round(Math.max(0, Math.min(1, L[i])) * 255); px[i * 3] = px[i * 3 + 1] = px[i * 3 + 2] = v; }
      return px;
    };
    // All made clips are encoded losslessly with ffv1 (bgr0) except the real
    // lossy block-compression clips (mpeg4).
    const writeClip = (name, seq, codecArgs = ['-c:v', 'ffv1', '-pix_fmt', 'bgr0'], ext = 'mkv') => {
      const file = path.join(dir, `${name}.${ext}`);
      const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '10', '-i', 'pipe:0', ...codecArgs, file], { input: Buffer.concat(seq.map(toRgb)) });
      if (r.status !== 0) throw new Error(`encode ${name} failed: ${r.stderr?.toString()}`);
      return file;
    };
    const decodeStills = (file, count = 6) => {
      const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
      if (r.status !== 0) throw new Error(`decode ${file} failed`);
      const sz = W * H * 3, total = Math.floor(r.stdout.length / sz), out = [];
      for (let i = 0; i < count; i++) {
        const k = Math.min(total - 1, Math.round((i * (total - 1)) / Math.max(1, count - 1)));
        out.push({ px: r.stdout.subarray(k * sz, (k + 1) * sz), W, H });
      }
      return out;
    };
    const gaussSafe = r => () => Math.sqrt(-2 * Math.log(1 - Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
    const baseSrc = mkBase(9), fineSrc = mkFine(11), folSrc = mkFoliage(17), litCrispSrc = mkLitCrisp(13);
    const moving = (src, fn = L => L, frames = 20) => Array.from({ length: frames }, (_, k) => fn(shiftFrame(src, k * 7, k * 5), k));
    const shotFn = (s, seed = 100) => (L, k) => {
      let meanL = 0; for (let i = 0; i < L.length; i++) meanL += L[i]; meanL /= L.length;
      const g = gaussSafe(rng(seed + k)), o = new Float32Array(L.length);
      for (let i = 0; i < L.length; i++) o[i] = L[i] + ((s / 255) * Math.sqrt(Math.max(0, L[i]) / Math.max(1e-6, meanL))) * g();
      return o;
    };
    const fixedGrainFn = (s, seed = 200, soft = 0) => {
      const g = gaussSafe(rng(seed));
      let pat = Float32Array.from({ length: W * H }, () => g());
      if (soft > 0) pat = blur(pat, W, H, soft);
      let sd = 0; for (const v of pat) sd += v * v; sd = Math.sqrt(sd / pat.length);
      pat = pat.map(v => (v / sd) * (s / 255));
      return L => Float32Array.from(L, (v, i) => v + pat[i]);
    };
    const blockNoiseFn = (s, seed = 300) => (L, k) => {
      const g = gaussSafe(rng(seed + k)), bw = Math.ceil(W / 8), bh = Math.ceil(H / 8);
      const offs = Float32Array.from({ length: bw * bh }, () => g() * (s / 255));
      const o = new Float32Array(L.length);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = L[y * W + x] + offs[(y >> 3) * bw + (x >> 3)];
      return o;
    };
    const whiteConstFn = (s, seed = 400) => (L, k) => {
      const g = gaussSafe(rng(seed + k));
      return Float32Array.from(L, v => v + (s / 255) * g());
    };
    const readClip = (name, seq, codecArgs, ext) => {
      const file = writeClip(name, seq, codecArgs, ext);
      return { file, q: qualityRead(decodeStills(file)) };
    };
    const sayK = q => {
      const nk = q.noiseKind;
      return `noise ${f2(q.noise?.med)}, kind ${nk?.kind ?? 'missing'} (slope ${f2(nk?.shotSlope)}, r2 ${f2(nk?.shotR2)}, varR2 ${f2(nk?.shotVarR2)}, fixed ${f2(nk?.fixedCorr)}, fixSig ${f2(nk?.fixedSigma)}, blk8 ${f2(nk?.blockiness)})`;
    };

    // Clean moving picture with fine real detail: reads as heavy noise sigma
    // today, and must name none of the three kinds (lossless ffv1).
    const cleanFol = readClip('clean_foliage', moving(folSrc));
    ok(cleanFol.q.noise.med > 5 && cleanFol.q.noiseKind?.kind === 'none', `clean moving foliage (lossless ffv1) names none: ${sayK(cleanFol.q)}`);
    // Multiplicatively lit crisp detail (slope ~0.8-1.0) and a static clean
    // picture and flat white constant noise must each name none.
    const cleanLit = readClip('clean_lit_crisp', moving(litCrispSrc));
    ok(cleanLit.q.noiseKind?.kind === 'none', `clean moving lit crisp detail (lossless ffv1) names none: ${sayK(cleanLit.q)}`);
    const cleanStill = readClip('clean_still', Array.from({ length: 12 }, () => folSrc));
    ok(cleanStill.q.noiseKind?.kind === 'none', `clean static foliage (lossless ffv1) names none: ${sayK(cleanStill.q)}`);
    const whiteConst = readClip('white_8', moving(baseSrc, whiteConstFn(8)));
    ok(whiteConst.q.noiseKind?.kind === 'none', `constant white noise sigma 8 (lossless ffv1) names none: ${sayK(whiteConst.q)}`);

    // Shot noise (sigma(L) proportional to sqrt(L)), lossless ffv1, sigma 4, 8 and 12.
    const shotFiles = {};
    for (const s of [4, 8, 12]) {
      const r = readClip(`shot_${s}`, moving(baseSrc, shotFn(s, 100 + s * 10)));
      shotFiles[s] = r.file;
      ok(r.q.noiseKind?.kind === 'shot', `shot noise sigma ${s} (lossless ffv1): ${sayK(r.q)}`);
    }
    const shotFine4 = readClip('shot_4_fine', moving(fineSrc, shotFn(4, 150)));
    ok(shotFine4.q.noiseKind?.kind === 'shot', `shot noise sigma 4 on fine detail (lossless ffv1): ${sayK(shotFine4.q)}`);

    // Fixed-to-frame grain, lossless ffv1, sigma 4, 8 and 12 (plus 0.8 px soft grain).
    const grainFiles = {};
    for (const s of [4, 8, 12]) {
      const r = readClip(`grain_${s}`, moving(baseSrc, fixedGrainFn(s, 200 + s * 10)));
      grainFiles[s] = r.file;
      ok(r.q.noiseKind?.kind === 'grain', `fixed grain sigma ${s} (lossless ffv1): ${sayK(r.q)}`);
    }
    const grainSoft4 = readClip('grain_soft_4', moving(baseSrc, fixedGrainFn(4, 290, 0.8)));
    ok(grainSoft4.q.noiseKind?.kind === 'grain', `soft 0.8 px fixed grain sigma 4 (lossless ffv1): ${sayK(grainSoft4.q)}`);

    // Compression blocks: synthetic 8x8 block offsets at sigma 4, 8 and 12 (lossless ffv1)
    // and real lossy mpeg4 encodes (q=8, 15, 25; RMSE against clean printed).
    const cleanSeq = moving(baseSrc);
    for (const s of [4, 8, 12]) {
      const r = readClip(`block_syn_${s}`, moving(baseSrc, blockNoiseFn(s, 300 + s * 10)));
      ok(r.q.noiseKind?.kind === 'blocks', `8x8 block offsets sigma ${s} (lossless ffv1): ${sayK(r.q)}`);
    }
    let mpegFile = null;
    for (const qv of [8, 15, 25]) {
      const r = readClip(`mpeg4_q${qv}`, cleanSeq, ['-c:v', 'mpeg4', '-q:v', String(qv), '-pix_fmt', 'yuv420p'], 'mp4');
      if (qv === 15) mpegFile = r.file;
      const dec = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-i', r.file, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 }).stdout;
      let se = 0, cnt = 0;
      for (let k = 0; k < cleanSeq.length; k++) for (let i = 0; i < W * H; i++) { const d = dec[k * W * H + i] - cleanSeq[k][i] * 255; se += d * d; cnt++; }
      ok(r.q.noiseKind?.kind === 'blocks', `lossy mpeg4 -q:v ${qv} (RMSE ${f2(Math.sqrt(se / cnt))}): ${sayK(r.q)}`);
    }

    // End-to-end watchVideo: design.json and summary.md carry the noise kind.
    const watchKind = async (file, name) => {
      const out = path.join(dir, `w_${name}`);
      await watchVideo(file, { out, rate: 10, quiet: true, metricsOnly: true, report: false, faces: false, text: false, liquid: false });
      const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
      const noiseLine = fs.readFileSync(path.join(out, 'summary.md'), 'utf8').split('\n').find(l => l.startsWith('- **noise**')) ?? '';
      return { kind: dj.quality?.noiseKind?.kind, noise: dj.quality?.noise?.med, noiseLine };
    };
    const [wf, ws, wg, wb] = [
      await watchKind(cleanFol.file, 'fol'),
      await watchKind(shotFiles[8], 'shot8'),
      await watchKind(grainFiles[8], 'grain8'),
      await watchKind(mpegFile, 'mpeg15'),
    ];
    ok(wf.kind === 'none' && /no shot noise, fixed grain or block error seen/.test(wf.noiseLine), `watchVideo clean foliage: ${wf.noiseLine}`);
    ok(ws.kind === 'shot' && /shot noise/.test(ws.noiseLine), `watchVideo shot 8: ${ws.noiseLine}`);
    ok(wg.kind === 'grain' && /fixed grain/.test(wg.noiseLine), `watchVideo grain 8: ${wg.noiseLine}`);
    ok(wb.kind === 'blocks' && /compression blocks/.test(wb.noiseLine), `watchVideo mpeg4 blocks: ${wb.noiseLine}`);

    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\n${oks} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
