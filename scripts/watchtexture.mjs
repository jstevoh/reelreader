/**
 * Texture: how much of the picture has fine detail that belongs to it, whether
 * that detail is lines or grain, and how fine it is (PLAN R-315).
 *
 * What was asked: "texture is really important", from the person judging a
 * round of blind duels, about a close-up of paint that beat a smooth render
 * with a wow. The reads had pieces of it: the spectrum's slope is one figure for
 * the whole frame, the design read's flow lines are measured at 320 wide,
 * where the finest detail is already gone, and neither knows a texture from
 * the noise of a camera or a codec.
 *
 * What it does. Up to `stills` moments, each with the frame after it, 640
 * wide. Each frame is taken apart by size: detail about 4 to 8, 8 to 16 and 16
 * to 32 pixels across. In tiles a twentieth of the width, for the lit ones:
 *
 *   amount   the contrast of the 4 to 16 pixel detail against the tile's own
 *            light, counting only what the next frame has too. Noise is new in
 *            every frame, a texture is still there, perhaps a few pixels on: the
 *            two frames' detail is correlated at the best small shift, and the
 *            share they do not have in common is taken off.
 *   lines or grain  whether the gradients in the tile run one way (rims,
 *            threads, combed streaks) or every way (beads, foam, glitter,
 *            pigment), by the structure tensor's coherence.
 *   fine     the 4 to 8 pixel detail over the 16 to 32: a smooth shape with a
 *            hard edge has little of the first for what it has of the second.
 *
 * A tile under `smooth` contrast is smooth. The read says the shares of the
 * three, and the fineness of the ones that are not smooth.
 *
 * On 28 clips of that round our renders read 0.27 to 0.41 fine and 17 to 33%
 * grain; twelve clips of real shows 0.38 to 0.63 and, but for the two whose edits blur every
 * frame, mostly 31 to 73%. The winner was the finer in 7 of 10 pairs of
 * versions and 10 of 13 with a real show, and the grainier in 7 and 10. The version that lost
 * every pair is left out of those: it was as fine as the rest, and lost on
 * other grounds (2 of 10). One person's picks, looked at afterwards: a lead.
 *
 * What it does not see: relief (a surface that looks raised), and whether the
 * texture is any good. A film's grain, held for two frames by the codec, can count as texture.
 */
import { spawn } from 'node:child_process';
import { defineWeights } from './watchweights.mjs';
import { late } from './watchhdr.mjs';

export const TEXTURE_W = 640;
const COLS = 20;
export const textureWeights = defineWeights('texture', { stills: 12, smooth: 0.02, lines: 0.6, lit: 0.12, words: { cover: [0.25, 0.6, 0.85], fine: [0.34, 0.45] } });

const kernels = new Map();
function blur(src, W, H, s) {
  if (!kernels.has(s)) { const r = Math.ceil(3 * s), k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))); const t = k.reduce((a, b) => a + b); kernels.set(s, k.map(v => v / t)); }
  const k = kernels.get(s), r = k.length >> 1, a = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let i = -r; i <= r; i++) { const p = x + i; v += k[i + r] * src[y * W + (p < 0 ? 0 : p >= W ? W - 1 : p)]; } a[y * W + x] = v; }
  for (let i = -r; i <= r; i++) { const f = k[i + r]; for (let y = 0; y < H; y++) { const p = Math.min(H - 1, Math.max(0, y + i)) * W, o = y * W; for (let x = 0; x < W; x++) b[o + x] += f * a[p + x]; } }
  return b;
}

// How far a texture may travel to the next frame (pixels each way: 25% of the width a second at 30 frames), and
// how alike noise comes out at the best of that many tries.
const SHIFT = 5, CHANCE = 0.3;
/** The best correlation of a tile's fine detail with the next frame's, over small shifts. */
function likeness(A, B, W, H, x0, y0, x1, y1) {
  let best = 0;
  for (let dy = -SHIFT; dy <= SHIFT; dy++) for (let dx = -SHIFT; dx <= SHIFT; dx++) {
    let ab = 0, aa = 0, bb = 0;
    // Every second pixel each way: the detail is 4 pixels across and more.
    for (let y = Math.max(y0, -dy); y < Math.min(y1, H - dy); y += 2) for (let x = Math.max(x0, -dx); x < Math.min(x1, W - dx); x += 2) {
      const i = y * W + x, j = i + dy * W + dx, f = A.small[i] + A.mid[i], h = B.small[j] + B.mid[j];
      ab += f * h; aa += f * f; bb += h * h;
    }
    const c = ab / Math.sqrt(aa * bb + 1e-9); if (c > best) best = c;
  }
  return best;
}

/** One moment: a frame and the one after it (grey, 0 to 255; `next` may be null). */
export function textureFrame(px, next, W, H, o = textureWeights()) {
  const split = f => { const g = [1, 2, 4, 8].map(s => blur(f, W, H, s)); return { g, small: g[0].map((v, i) => v - g[1][i]), mid: g[1].map((v, i) => v - g[2][i]), big: g[2].map((v, i) => v - g[3][i]) }; };
  const A = split(px), B = next ? split(next) : null, T = W / COLS, rows = Math.max(1, Math.round(H / T)), tiles = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    let n = 0, light = 0, ss = 0, mm = 0, bb = 0, xx = 0, yy = 0, xy = 0;
    const x0 = Math.max(1, Math.floor(c * T)), x1 = Math.min(W - 1, Math.floor((c + 1) * T)), y0 = Math.max(1, Math.floor((r * H) / rows)), y1 = Math.min(H - 1, Math.floor(((r + 1) * H) / rows));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + x, s = A.small[i], m = A.mid[i], G = A.g[0];
      n++; light += px[i]; ss += s * s; mm += m * m; bb += A.big[i] ** 2;
      const gx = G[i + 1] - G[i - 1], gy = G[i + W] - G[i - W]; xx += gx * gx; yy += gy * gy; xy += gx * gy;
    }
    light /= n; if (light / 255 < o.lit) continue;
    const held = B ? Math.max(0, (likeness(A, B, W, H, x0, y0, x1, y1) - CHANCE) / (1 - CHANCE)) : 1;
    tiles.push({ amount: Math.sqrt(((ss + mm) / n) * held) / light, coherence: Math.hypot(xx - yy, 2 * xy) / (xx + yy + 1e-9), fine: Math.sqrt(ss / (bb + 1e-9)), held });
  }
  return { tiles, lit: tiles.length / (rows * COLS) };
}

/** The moments together. */
export function textureOf(list, o = textureWeights()) {
  const all = list.flatMap(f => f.tiles); if (!all.length) return null;
  const rough = all.filter(t => t.amount >= o.smooth), med = v => v.sort((a, b) => a - b)[v.length >> 1] ?? null;
  const lines = rough.filter(t => t.coherence >= o.lines).length;
  return { cover: rough.length / all.length, lines: lines / all.length, grain: (rough.length - lines) / all.length, amount: med(all.map(t => t.amount)), fine: med(rough.map(t => t.fine)), held: med(all.map(t => t.held)), stills: list.length };
}

export function textureLines(r, o = textureWeights()) {
  if (!r) return [];
  if (r.error) return [`- texture: not read, ${r.error}`];
  const pct = v => `${Math.round(100 * v)}%`, W = o.words, band = (v, b, w) => w[b.filter(x => v >= x).length];
  const kind = r.cover < W.cover[0] ? '' : r.grain >= 2 * r.lines ? ', grain, beads and spots more than lines' : r.lines >= 2 * r.grain ? ', lines and edges more than grain' : ', lines and grain both';
  return [`- texture: ${band(r.cover, W.cover, ['mostly smooth', 'some texture', 'textured in most places', 'textured all over'])}${kind}: ${pct(r.cover)} of the lit picture has fine detail (${pct(r.lines)} lines, ${pct(r.grain)} grain)${r.fine == null ? '' : `, ${band(r.fine, W.fine, ['soft for its size', 'fairly fine', 'very fine'])} (${r.fine.toFixed(2)})`}`];
}

/** Two frames at a time of a file, grey, `at` seconds in. */
const pair = ({ ff, input, at, pre, W, H, threads }) => new Promise((resolve, reject) => {
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', ...threads, '-ss', at.toFixed(3), '-i', input, '-an', '-sn', '-dn', '-frames:v', '2', '-vf', late(`${pre}scale=${W}:${H}:flags=area,format=gray`), '-f', 'rawvideo', 'pipe:1']);
  const parts = []; let err = '';
  p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', d => { err = (err + d).slice(-400); });
  p.on('error', reject); p.on('close', c => (c ? reject(new Error(`ffmpeg exited ${c}: ${err}`)) : resolve(Buffer.concat(parts))));
});

export async function textureRead({ ff, input, pre = '', from = 0, end, aspect, threads = [] }, o = textureWeights()) {
  const W = TEXTURE_W, H = Math.max(32, 2 * Math.round((W * aspect) / 2)), N = W * H, n = Math.max(1, Math.min(o.stills, Math.floor((end - from) * 2))), list = [];
  for (let i = 0; i < n; i++) {
    const b = await pair({ ff, input, at: from + ((i + 0.5) * (end - from)) / n, pre, W, H, threads });
    if (b.length >= N) list.push(textureFrame(b.subarray(0, N), b.length >= 2 * N ? b.subarray(N, 2 * N) : null, W, H, o));
  }
  return textureOf(list, o);
}
