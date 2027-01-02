// The physics read of a watched video: how the material on screen moves and
// mixes, measured from the frames (`reelreader`).
//
// Asked for by the owner (2026-11-12), beside the design read: when Claude
// watches a reference, say what is physically happening, not only what it
// looks like. The project's standing rule is that the plate simulates the
// phenomenon (flow, surface tension, diffusion, immiscibility) rather than
// imitating the look, so a reference is only useful to the solver once it is
// read in the solver's terms: how fast the stuff moves, whether it is carried
// (advected) or fades in place, whether the dish turns, whether it spreads
// from a source, how long a form lives, and what the size spectrum of its
// detail says about the mixing. These are those, from pixels:
//
//   flow           block matching between samples a second apart (and one
//                  sample apart where a second is too far for the search),
//                  coarse to fine over three sizes with a sub-pixel finish:
//                  a displacement for each 16-pixel block (at 320 wide) with
//                  enough texture to match. Speeds in % of the frame's width
//                  per second, so a phone video and the app read alike, and in
//                  cm/s once the width of the glass is known (an overhead
//                  projector's stage is about 25 cm across).
//   whole-field    an affine fit to every block's vector: the part of the
//                  motion that is the whole picture moving together (the
//                  camera panning, the dish being slid, turned or zoomed), and
//                  its rotation (from the fit's antisymmetric part, a period in
//                  seconds: a turning dish or a vortex filling the view) and
//                  its divergence (positive: spreading out from a pour or a
//                  press; negative: drawing in). What is left over is the
//                  fluid's own flow, its speed the RMS of the residual.
//   carried        how much of the change from one sample to the next the flow
//                  explains: the previous sample moved by the measured flow,
//                  compared with the next. Near 1, the material is transported
//                  (oil and dye pushed around); near 0, the picture changes in
//                  place (colours fading, light changing, a dissolve, dye
//                  diffusing faster than it moves). This is the number for
//                  "physics writes, rendering reads": a plate that shimmers in
//                  place reads low.
//   turnover       form size (the correlation length, from the design read)
//                  over the fluid's own speed: the seconds it takes the flow to
//                  carry a form across its own size. Large: stately, viscous;
//                  small: churning.
//   lifetime       how long a picture stays like itself: the lag at which the
//                  correlation between a sample and a later one (inside one
//                  shot) falls to a half. Unlike motion, it counts a form that
//                  slowly reshapes in place.
//   spectrum       the slope of the luminance power spectrum over a centre
//                  square, from 4 to 42 cycles across it (a Hann window
//                  first), as power per wavenumber band. Shallower than −1.8
//                  is fine filamentary detail all the way down (a slowly
//                  diffusing dye stretched by flow); −1.8 to −2.8 a cascade
//                  of detail at every scale; steeper is smooth blobs with soft
//                  edges (a defocused or under-resolved plate). The steep end
//                  saturates near −3 on 8-bit video: the codec's quantisation
//                  is white noise, and a field built at −4 falls under it
//                  within the band (it reads about −3.0; without the window,
//                  −1.9).
//   drift          the median direction of the whole-field motion's vertical
//                  part over the clip: things falling or rising (a pour from
//                  above, bubbles, a tilted plate).
//
// What these cannot know: viscosity, density or the real size of the glass.
// The speeds and times are what the camera saw; a Reynolds number needs a
// viscosity the frames do not carry. And a camera that moves makes its own
// whole-field motion, which is why that part is measured and set apart.

import { defineWeights } from './watchweights.mjs';

/** Average-pool an RGB24 frame to a luminance image k times smaller, as bytes. */
function poolLum(px, W, H, k) {
  const w = Math.floor(W / k), h = Math.floor(H / k), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const p = ((y * k + j) * W + x * k + i) * 3;
      s += 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2];
    }
    out[y * w + x] = Math.round(s / (k * k));
  }
  return { w, h, d: out };
}

function halve(img) {
  const w = img.w >> 1, h = img.h >> 1, d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = 2 * y * img.w + 2 * x;
    d[y * w + x] = (img.d[p] + img.d[p + 1] + img.d[p + img.w] + img.d[p + img.w + 1] + 2) >> 2;
  }
  return { w, h, d };
}

/**
 * Normalised sum of absolute differences between the bs×bs block of `a`
 * whose top left is (x, y) and the block of `b` at (x+dx, y+dy): each block
 * less its mean and over its own spread, then scaled back by a's spread, so
 * the result is in a's grey levels. Infinity where either leaves its image.
 * Normalised, so a block that brightens, dims or loses contrast as it moves
 * (the light pulsing, a colour wheel turning, dye thinning) still matches
 * where it went: with the mean alone taken out, a texture whose light
 * pulsed in place read a fluid speed of 1.2% of the width a second.
 */
function zsad(a, b, x, y, bs, dx, dy) {
  if (x < 0 || y < 0 || x + bs > a.w || y + bs > a.h) return Infinity;
  if (x + dx < 0 || y + dy < 0 || x + dx + bs > b.w || y + dy + bs > b.h) return Infinity;
  let ma = 0, mb = 0, qa = 0, qb = 0;
  for (let j = 0; j < bs; j++) {
    const ra = (y + j) * a.w + x, rb = (y + j + dy) * b.w + x + dx;
    for (let i = 0; i < bs; i++) { const u = a.d[ra + i], v = b.d[rb + i]; ma += u; mb += v; qa += u * u; qb += v * v; }
  }
  const N = bs * bs;
  ma /= N; mb /= N;
  const sa = Math.sqrt(Math.max(1e-6, qa / N - ma * ma)), sb = Math.sqrt(Math.max(1e-6, qb / N - mb * mb));
  const k = sa / Math.max(0.5, sb);
  let s = 0;
  for (let j = 0; j < bs; j++) {
    const ra = (y + j) * a.w + x, rb = (y + j + dy) * b.w + x + dx;
    for (let i = 0; i < bs; i++) s += Math.abs(a.d[ra + i] - ma - k * (b.d[rb + i] - mb));
  }
  return s;
}

/** The best offset within ±r of (cx, cy) for the block of size bs centred at (px, py). */
function search(a, b, px, py, bs, cx, cy, r) {
  // Held inside the image: a block by the edge measures from the nearest
  // window that fits, not from none (the self-test's left-hand column read
  // half its speed while its coarse windows fell off the image).
  const x = Math.max(0, Math.min(a.w - bs, Math.round(px - bs / 2))), y = Math.max(0, Math.min(a.h - bs, Math.round(py - bs / 2)));
  let best = Infinity, bx = cx, by = cy;
  for (let dy = cy - r; dy <= cy + r; dy++) for (let dx = cx - r; dx <= cx + r; dx++) {
    const s = zsad(a, b, x, y, bs, dx, dy);
    if (s < best || (s === best && Math.abs(dx) + Math.abs(dy) < Math.abs(bx) + Math.abs(by))) { best = s; bx = dx; by = dy; }
  }
  return { dx: bx, dy: by, s: best, x, y };
}

/** How much worse a seeded match may be than the unseeded one and still win (see flowField). */
const SEED_SLACK = 1.25;

/**
 * How weak a block's texture may be along its weaker direction, against its
 * stronger, before it counts as running one way only (see seen). Measured
 * 2026-11-28: the words check's stripes, through the codec, under 0.01 on
 * every one of 71,280 blocks. An 8-pixel block on the soft rim of a round
 * form (half-size pixels; a 1.5-pixel edge): 0.35 to 0.38 on a form 10
 * across, 0.06 to 0.08 at 20, 0.014 to 0.018 at 40 (a quarter of the
 * width), 0.003 to 0.004 at 80. So 0.02 lets the rim of a form up to about
 * a quarter of the picture across be matched both ways, and takes a
 * straighter edge than that for what it is, an edge whose slide along
 * itself an 8-pixel block cannot see.
 */
const APERTURE = 0.02;

/**
 * The displacement field from half-size image A to B: a vector per 8×8 block
 * (16 pixels at 320), in half-size pixels, or null where the block has too
 * little texture to match. Coarse to fine: at an eighth of the sample's size
 * a 6-pixel block (48 at 320) searched ±6 (±48 at 320), at a quarter an
 * 8-pixel block ±2 about twice that, then the 8-pixel block at half size ±2,
 * then a parabola through the match either side for the sub-pixel part. The
 * coarse blocks are bigger than the fine one on purpose: a block of 2 pixels
 * at an eighth matches noise (the first version did, and read a slid texture
 * at 0.4 of its true whole-field share).
 *
 * With `seed` (the field from A to an earlier sample) and `ratio` (this
 * lag over the seed's), a block whose seed vector matched cleanly is also
 * searched about that vector times the ratio, ±(1 + ceil(ratio)). The words
 * check's drifting stripes found why (47x-10): a 64-pixel sine moving a pixel
 * a frame moves 15 half-size pixels in the second, almost half its period of
 * 32, so over the second the true shift and the one the other way (17 back)
 * match the stripes about equally, and which one the coarse search took came
 * down to the codec's noise. On one ffmpeg both takes of the same look took
 * the alias and read the drift backwards, 7.1 and 6.9 % a second the wrong
 * way; on Ubuntu's they split, two steps apart; the truth is 9.4 forwards.
 *
 * So physicsSummary follows the motion through time rather than guessing it
 * between two far-apart frames: the one-sample field first (1.5 pixels, a
 * twentieth of the period, which cannot alias), then lags of about 2.5 times
 * the last (1, 3, 8, 10 samples), each seeded from the one before. Any
 * repeating texture moving near half its period in a second (ripples,
 * stripes, a lattice of cells) aliased the same way. The chain is short
 * steps on purpose: a first version scaled the one-sample vector straight up
 * to the second, and under the self-test's grain a one-sample vector is
 * mostly noise, so ten times it landed nowhere (the carried share fell from
 * 0.94 to 0.80); one seeded from it at three samples is already good to a
 * pixel. The unseeded search still runs, and the seeded match wins unless it
 * is worse than the unseeded one by more than SEED_SLACK: an alias matches
 * about as well as the truth (that is what makes it an alias), so the seed
 * decides between them, and a seed thrown off by grain lands far from any
 * match and loses to the search.
 */
export function flowField(A, B, seed = null, ratio = 1, mask2 = null) {
  const qa = halve(A), qb = halve(B), ea = halve(qa), eb = halve(qb);
  const BS = 8, nx = Math.floor(A.w / BS), ny = Math.floor(A.h / BS), blocks = [];
  // Every block's own search first, then the seeds: the seeded match is held
  // against the grain of the whole pair (`floor` below), which is known only
  // once every block has been searched.
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    // Not the outer ring of blocks: what they hold can leave the frame
    // before the next sample, and then the best match is a wrong one (on the
    // self-test's slid texture they were most of the 14% of motion the fit
    // could not explain).
    if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) { blocks.push(null); continue; }
    const x = i * BS, y = j * BS, cx = x + BS / 2, cy = y + BS / 2;
    if (mask2) {
      let mc = 0;
      for (let yy = 0; yy < BS; yy++) for (let xx = 0; xx < BS; xx++) if (mask2[(y + yy) * A.w + x + xx]) mc++;
      if (mc > (BS * BS) >> 2) { blocks.push(null); continue; }
    }
    // Texture: a block flat to within a few levels cannot be matched (the
    // aperture problem), so it carries no vector.
    let m = 0, v = 0;
    for (let yy = 0; yy < BS; yy++) for (let xx = 0; xx < BS; xx++) m += A.d[(y + yy) * A.w + x + xx];
    m /= BS * BS;
    for (let yy = 0; yy < BS; yy++) for (let xx = 0; xx < BS; xx++) v += (A.d[(y + yy) * A.w + x + xx] - m) ** 2;
    const sd = Math.sqrt(v / (BS * BS));
    if (sd < 3) { blocks.push(null); continue; }
    // Coarse to fine, each level's answer kept to what that level's block
    // can see (oneWay, 47x-11) before it seeds the next.
    const e = search(ea, eb, cx / 4, cy / 4, 6, 0, 0, 6);
    const pe = Number.isFinite(e.s) ? seen(ea, e, [e.dx, e.dy], [0, 0], 6) : [0, 0];
    const q = search(qa, qb, cx / 2, cy / 2, 8, Math.round(2 * pe[0]), Math.round(2 * pe[1]), 2);
    const pq = Number.isFinite(q.s) ? seen(qa, q, [q.dx, q.dy], [2 * pe[0], 2 * pe[1]], 8) : [2 * pe[0], 2 * pe[1]];
    const h = search(A, B, cx, cy, BS, Math.round(2 * pq[0]), Math.round(2 * pq[1]), 2);
    blocks.push({ i, j, cx, cy, sd, h, pred: [2 * pq[0], 2 * pq[1]], edge: Math.abs(e.dx) === 6 || Math.abs(e.dy) === 6 });
  }
  // The pair's grain, as a SAD: the median of every block's best match. Most
  // blocks match truly, and what a true match still leaves is the codec's
  // grain, its blocking and the part-pixel the integer search cannot reach;
  // two matches nearer each other than that are both as good as a match gets.
  const found = blocks.filter(bk => bk && Number.isFinite(bk.h.s)).map(bk => bk.h.s).sort((p, q) => p - q);
  const floor = found.length ? found[found.length >> 1] : 0;
  const out = [];
  for (const bk of blocks) {
    if (!bk) { out.push(null); continue; }
    const { i, j, cx, cy, sd } = bk;
    let { h, edge, pred } = bk;
    const sv = seed ? seed.v[j * nx + i] : null;
    if (sv && !sv.edge && sv.resid <= 0.6) {
      const t = search(A, B, cx, cy, BS, Math.round(sv.dx * ratio), Math.round(sv.dy * ratio), 1 + Math.ceil(ratio));
      // The seeded match wins unless the search's own is better by more
      // than SEED_SLACK and by more than the grain (47x-11). A ratio alone
      // fails where both are at the grain's floor, which is where an alias
      // and the truth both sit: on the words check's stripes the alias 17
      // back matched at 22 grey levels and the truth at 37, on a pair whose
      // blocks' median best match was about 30, and a quarter of the blocks
      // in some pairs took the alias and dragged the fit to half the speed.
      if (Number.isFinite(t.s) && !(t.s > SEED_SLACK * h.s && t.s > h.s + floor)) { h = t; edge = false; pred = [sv.dx * ratio, sv.dy * ratio]; }
    }
    if (!Number.isFinite(h.s)) { out.push(null); continue; }
    const par = (l, c, r) => (Number.isFinite(l) && Number.isFinite(r) && l + r - 2 * c > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * (l + r - 2 * c)))) : 0);
    const fx = par(zsad(A, B, h.x, h.y, BS, h.dx - 1, h.dy), h.s, zsad(A, B, h.x, h.y, BS, h.dx + 1, h.dy));
    const fy = par(zsad(A, B, h.x, h.y, BS, h.dx, h.dy - 1), h.s, zsad(A, B, h.x, h.y, BS, h.dx, h.dy + 1));
    // Match quality: the residual a pixel against the block's own contrast.
    const resid = h.s / (BS * BS) / sd;
    const [dx, dy] = seen(A, h, [h.dx + fx, h.dy + fy], pred, BS);
    out.push({ x: cx, y: cy, dx, dy, resid, edge });
  }
  return { nx, ny, v: out };
}

/**
 * What a block can see of its own motion. The structure tensor of the
 * block's gradients (the sums of gx², gy², gx·gy) has two eigenvalues, the
 * texture's strength across its strongest direction and across the one at
 * right angles. Where the second is under APERTURE of the first the block's
 * texture runs one way only (a stripe, the side of a long thread or of a
 * large blob, a wave front) and its match along that way is decided by the
 * grain alone: the aperture problem. Its measured offset `d` then keeps
 * only its part across the texture, and along it takes `pred`, the motion
 * the level above or the seed predicted for it (normal flow on top of the
 * coarser read, which saw more of the picture).
 *
 * Found on the words check's two takes of one look (47x-11): vertical
 * stripes have no texture up and down, so every level of the search picked
 * a vertical shift of up to its whole reach at random, the chain through
 * time scaled each one by its ratio, and by the second a seed pointed 18 to
 * 30 pixels up or down, off the picture or onto nothing, and lost to the
 * stripes' alias. What was left read as the fluid's own flow: 0.75 % of the
 * width a second on one take and 1.26 on the other, 1.3 steps apart, for a
 * picture that only slid. On a block textured both ways nothing changes.
 * `b` is the search's result (its block's top left in `img`), `n` its size.
 */
function seen(img, b, d, pred, n) {
  let gxx = 0, gyy = 0, gxy = 0;
  for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) {
    const X = b.x + xx, Y = b.y + yy, q = Y * img.w + X;
    const gx = (img.d[X + 1 < img.w ? q + 1 : q] - img.d[X > 0 ? q - 1 : q]) / 2;
    const gy = (img.d[Y + 1 < img.h ? q + img.w : q] - img.d[Y > 0 ? q - img.w : q]) / 2;
    gxx += gx * gx; gyy += gy * gy; gxy += gx * gy;
  }
  const half = (gxx + gyy) / 2, r = Math.sqrt(((gxx - gyy) / 2) ** 2 + gxy * gxy), l1 = half + r, l2 = half - r;
  if (!(l1 > 0) || l2 >= APERTURE * l1) return d;
  // The strongest direction: across the texture.
  const a = 0.5 * Math.atan2(2 * gxy, gxx - gyy), nx = Math.cos(a), ny = Math.sin(a);
  const k = (d[0] - pred[0]) * nx + (d[1] - pred[1]) * ny;
  return [pred[0] + k * nx, pred[1] + k * ny];
}

/**
 * How much of the change from A to B the field explains. Each pixel of B is
 * compared with A where the flow says it came from (bilinear, so a move of a
 * fraction of a pixel counts) and with A where it is: `res` and `raw`.
 */
function carried(A, B, field) {
  const BS = 8, W = A.w, H = A.h;
  const samp = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    if (x0 < 0 || y0 < 0 || x0 + 1 >= W || y0 + 1 >= H) return null;
    return A.d[y0 * W + x0] * (1 - fx) * (1 - fy) + A.d[y0 * W + x0 + 1] * fx * (1 - fy) + A.d[(y0 + 1) * W + x0] * (1 - fx) * fy + A.d[(y0 + 1) * W + x0 + 1] * fx * fy;
  };
  let raw = 0, res = 0, n = 0;
  for (let j = 0; j < field.ny; j++) for (let i = 0; i < field.nx; i++) {
    const f = field.v[j * field.nx + i];
    if (!f || f.edge) continue;
    for (let yy = 0; yy < BS; yy++) for (let xx = 0; xx < BS; xx++) {
      const x = i * BS + xx + f.dx, y = j * BS + yy + f.dy;
      const xi = Math.round(x), yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= W || yi >= H) continue;
      const from = samp(xi - f.dx, yi - f.dy);
      if (from == null) continue;
      raw += Math.abs(B.d[yi * W + xi] - A.d[yi * W + xi]);
      res += Math.abs(B.d[yi * W + xi] - from);
      n++;
    }
  }
  if (!n) return null;
  return { raw: raw / n, res: res / n, floor: Math.min(noiseSigma(A, B) * 1.128, quietestBlock(A, B, field)) };
}

/**
 * The pixel noise of a pair, as the standard deviation of one sample's
 * pixels (47v-5): Immerkaer's estimate, the response to the mask
 * [1 −2 1; −2 4 −2; 1 −2 1], which has no response to a ramp or a smooth
 * blob (a plane's second differences cancel) and answers to white noise
 * alone: its mean absolute value × √(π/2) / 6 is the noise sd. Detail as
 * fine as the grain adds to it, so it is an upper bound, and the quietest
 * blocks below keep it honest. 1.128 σ is the mean absolute difference of
 * two independent samples of that noise, which is what the grain adds to
 * the change between a pair.
 */
function noiseSigma(A, B) {
  let t = 0, c = 0;
  for (const I of [A, B]) {
    const w = I.w, d = I.d;
    for (let y = 1; y < I.h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const q = y * w + x;
      t += Math.abs(4 * d[q] - 2 * (d[q - 1] + d[q + 1] + d[q - w] + d[q + w]) + d[q - w - 1] + d[q - w + 1] + d[q + w - 1] + d[q + w + 1]);
      c++;
    }
  }
  return c ? (t / c) * Math.sqrt(Math.PI / 2) / 6 : 0;
}

/**
 * The change of the quietest tenth of the picture's blocks. Whatever moves
 * adds to a block's change, so the quietest are where grain is most of what
 * changed. On a plate textured everywhere and all moving this is the motion,
 * not the grain, which is why it only caps the estimate above and never
 * stands for it.
 */
function quietestBlock(A, B, field) {
  const BS = 8, W = A.w, bm = [];
  for (let j = 1; j < field.ny - 1; j++) for (let i = 1; i < field.nx - 1; i++) {
    let t = 0;
    for (let yy = 0; yy < BS; yy++) for (let xx = 0; xx < BS; xx++) { const q = (j * BS + yy) * W + i * BS + xx; t += Math.abs(B.d[q] - A.d[q]); }
    bm.push(t / (BS * BS));
  }
  bm.sort((a, b) => a - b);
  return bm.length ? bm[Math.floor(0.1 * (bm.length - 1))] : 0;
}

/**
 * Clip grain (grey levels at half size, the same floor carried uses in 47v-5)
 * above which the flow read denoises a copy of the frames before matching and
 * takes uncorrelated matching noise out of the own-flow residual (R-384).
 *
 * Clean footage sits well under this: the real testset clips read 0.00 to
 * 0.02, sharp specks 0.00, dim blobs 0.34, full-contrast blobs 0.79 to 1.07.
 * Grain of ±4 to sd 12 grey levels reads 1.35 to 6.74.
 */
const GRAIN_OWN_FLOOR = 1.2;

/**
 * Grain floor above which block matching runs on 3×3-blurred copies (R-384).
 * Under moderate grain (1.2 to 3.5) the raw frames still match cleanly, and
 * blurring them slightly shifted a few rim blocks of the good take's still
 * slid through H.264 with uniform ±12 noise (own 0.48 with blur, 0.00 raw).
 * Above 3.5 (Gaussian sd 7+ or ±12 noise before pooling) raw matching loses
 * most dim blocks, and the 3×3 blur restores them.
 */
const GRAIN_BLUR_FLOOR = 3.5;

/**
 * 3×3 binomial blur ([1 2 1; 2 4 2; 1 2 1] / 16) on a copy of a half-size
 * luminance image, leaving the raw frame untouched for carried and noiseFloor.
 * Applied only above GRAIN_BLUR_FLOOR before block matching: it cuts pixel noise
 * enough to recover smooth dim blocks (matched share on dim blobs at sd 12
 * rises from 0.38 to 0.88, and smooth dark noise slides recover a field at all)
 * without a wider 5×5 kernel's border overlap correlating blocks along a
 * dish's rim (a 5×5 blur put 4 of 12 seeds of the good take's still slid with
 * ±12 noise over the coherence bar; 3×3 put 0 of 12).
 */
function blur3(img) {
  const { w, h, d } = img;
  if (w < 3 || h < 3) return img;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y + 1 < h ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x + 1 < w ? x + 1 : w - 1;
      const s = 4 * d[y * w + x] + 2 * (d[y * w + xm] + d[y * w + xp] + d[ym * w + x] + d[yp * w + x]) + d[ym * w + xm] + d[ym * w + xp] + d[yp * w + xm] + d[yp * w + xp];
      out[y * w + x] = (s + 8) >> 4;
    }
  }
  return { w, h, d: out };
}

/** Median 47v-5 grain floor over up to 16 evenly spaced flow pairs. */
function clipGrain(F, { title, shotOf, useLong, long, stride }) {
  const n = F.length;
  if (n < 2) return 0;
  const nx = Math.floor(F[0].w / 8), ny = Math.floor(F[0].h / 8);
  if (nx < 3 || ny < 3) return 0;
  const cands = [];
  for (let k = 0; k + 1 < n; k += stride) {
    if (title[k]) continue;
    const L = useLong ? (k + long < n && !title[k + long] && shotOf[k + long] === shotOf[k] ? long : 0) : (!title[k + 1] && shotOf[k + 1] === shotOf[k] ? 1 : 0);
    if (L) cands.push([k, L]);
  }
  if (!cands.length) return 0;
  const step = Math.max(1, Math.floor(cands.length / 16)), floors = [];
  for (let i = 0; i < cands.length; i += step) {
    const [k, L] = cands[i];
    floors.push(Math.min(noiseSigma(F[k], F[k + L]) * 1.128, quietestBlock(F[k], F[k + L], { nx, ny })));
  }
  return quant(floors, 0.5) ?? 0;
}

/**
 * Pooled spatial coherence bars for taking grain out of own flow (R-384).
 *
 * Neighbour dot products E[r(p)·r(q)] are pooled across every pair of a clip
 * before any bar is applied, so short-range liquid flow (whose single-pair
 * counts were too small to clear 3.5 standard errors) still stands clearly
 * above grain. Both `COH_T_MIN` and `COH_FRAC_MIN` must pass to call a clip
 * flowing: `t` checks statistical significance above uncorrelated noise, and
 * `frac` (mean dot product over mean squared residual) is dimensionless so a
 * long grainy slide with a tiny rounding bias (dim blobs with ±6 noise read
 * `t` up to 3.5 on 14 pairs yet `frac` only 0.03) never flips to flow. Real
 * liquid (`good-take` at alls=12/20, `turned-take` at alls=12) reads `t`
 * 10.2 to 13.1 and `frac` 0.18 to 0.22; smooth bands read `frac` 0.79 to 0.93;
 * grainy slides read `frac` 0.01 to 0.04. Below `COH_MIN_PAIRS` pooled
 * neighbour pairs, the evidence cannot tell flow from grain, so the raw
 * reading is kept with a note that grain may be part of it. Above
 * `COH_SMOOTH_FRAC`, smooth flow dominates and scaling by √frac removes the
 * additive grain variance; between `COH_FRAC_MIN` and `COH_SMOOTH_FRAC`,
 * short-range flow is real but neighbour correlation misses most of it, so
 * the raw reading is kept and flagged.
 */
const COH_DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const COH_MIN_PAIRS = 100;
const COH_T_MIN = 4;
const COH_FRAC_MIN = 0.08;
const COH_SMOOTH_FRAC = 0.5;

/** Per-pair neighbour dot-product sums of post-affine residual vectors (R-384). */
function pairCov(vs, af, W) {
  const BS = 8, grid = new Map(), r2 = af.rmsOwn ** 2;
  if (!(r2 > 0)) return { r2: 0, dirs: COH_DIRS.map(() => [0, 0]) };
  for (const v of vs) {
    const i = Math.round((v.x * W) / 200 - BS / 2) / BS;
    const j = Math.round((v.y * W) / 200 - BS / 2) / BS;
    const x = v.x - af.cx, y = v.y - af.cy;
    grid.set(`${Math.round(i)},${Math.round(j)}`, [v.u - (af.u + af.a * x + af.b * y), v.w - (af.v + af.c * x + af.d * y)]);
  }
  const dirs = COH_DIRS.map(([dx, dy]) => {
    let cs = 0, cn = 0;
    for (const [key, a] of grid) {
      const [i, j] = key.split(',').map(Number);
      const b = grid.get(`${i + dx},${j + dy}`);
      if (b) { cs += a[0] * b[0] + a[1] * b[1]; cn++; }
    }
    return [cs, cn];
  });
  return { r2, dirs };
}

/**
 * Resolve the clip-level own-flow noise rule from pooled `pairCov` sums.
 * Returns `{ mode: 'zero' | 'smooth' | 'uncertain', frac }`.
 */
function pooledOwnRule(pairs) {
  const sums = COH_DIRS.map(() => ({ cs: 0, cn: 0, r2sum: 0, r4sum: 0 }));
  for (const p of pairs) {
    if (!p.cov) continue;
    const { r2, dirs } = p.cov;
    for (let di = 0; di < COH_DIRS.length; di++) {
      const [cs, cn] = dirs[di];
      if (!cn) continue;
      sums[di].cs += cs; sums[di].cn += cn; sums[di].r2sum += cn * r2; sums[di].r4sum += cn * r2 * r2;
    }
  }
  let best = null;
  for (const d of sums) {
    if (d.cn < 8) continue;
    const m = d.cs / d.cn;
    if (!best || m > best.m) best = { ...d, m };
  }
  if (!best || best.cn < COH_MIN_PAIRS) return { mode: 'uncertain', frac: 0 };
  const se = Math.sqrt(best.r4sum / 2) / best.cn;
  const t = best.m / Math.max(1e-9, se);
  const avgR2 = best.r2sum / best.cn;
  const frac = avgR2 > 0 ? Math.max(0, Math.min(1, best.m / avgR2)) : 0;
  if (t <= COH_T_MIN || frac < COH_FRAC_MIN) return { mode: 'zero', frac: 0 };
  if (frac >= COH_SMOOTH_FRAC) return { mode: 'smooth', frac };
  return { mode: 'uncertain', frac };
}

/**
 * One pair's carried share with the grain taken out of both sides. Grain
 * adds to the change with and without the flow's correction alike, so a
 * plate the flow carries perfectly still read most of its change as
 * uncarried. The mean absolute change of motion c plus noise is about
 * √(c² + floor²) (all noise when c is nothing, all motion when it is large),
 * so each side is taken as √(x² − floor²). Null where less than 1.5 grey
 * levels of change are left (the bar the raw change was held to before this,
 * now on what the grain has not already explained).
 */
export function carriedShare(c) {
  if (!c) return null;
  const fl = (c.floor ?? 0) ** 2, raw = Math.sqrt(Math.max(0, c.raw ** 2 - fl)), res = Math.sqrt(Math.max(0, c.res ** 2 - fl));
  return raw > 1.5 ? Math.max(0, Math.min(1, 1 - res / raw)) : null;
}

/**
 * Robust global camera translation `(cu, cv)` via Tukey biweight IRLS over
 * matched block vectors `vs`, initialized at the component-wise median so an
 * internal fluid drift does not pull the camera estimate. Returns `{ cu, cv,
 * speed, share }` where `share` (`cameraShare`) is the share of total motion
 * energy explained by global camera translation alone.
 *
 * How `cameraShare` and `wholeShare` relate: `wholeShare` is the share
 * explained by the full affine fit `v = v0 + M(p - c)`, which includes dish
 * rotation (`curl`) and uniform spread (`div`) as well as translation.
 * `cameraShare` isolates rigid camera pan/tilt (`(cu, cv)`), so a turned
 * dish reads high `wholeShare` and near-zero `cameraShare`, while a panned
 * frame reads high on both.
 */
function estimateCamera(vs) {
  const n = vs.length;
  if (n < 4) return null;
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  let cu = med(vs.map(v => v.u)), cv = med(vs.map(v => v.w));
  for (let it = 0; it < 6; it++) {
    const res = vs.map(v => Math.hypot(v.u - cu, v.w - cv));
    const mad = med(res);
    const scale = Math.max(0.5, 1.4826 * mad);
    const c = 4.685 * scale;
    let wu = 0, wv = 0, ws = 0;
    for (let i = 0; i < n; i++) {
      const r = res[i];
      const w = r < c ? (1 - (r / c) ** 2) ** 2 : 0;
      wu += w * vs[i].u; wv += w * vs[i].w; ws += w;
    }
    if (ws > 0) { cu = wu / ws; cv = wv / ws; }
  }
  let tot = 0, rem = 0;
  for (const v of vs) {
    tot += v.u * v.u + v.w * v.w;
    rem += (v.u - cu) ** 2 + (v.w - cv) ** 2;
  }
  const share = tot > 0 ? Math.max(0, 1 - rem / tot) : 0;
  return { cu, cv, speed: Math.hypot(cu, cv), share, rmsFluid: Math.sqrt(rem / n) };
}

/** Least-squares affine fit v = v0 + M (p − c) to the vectors, in units per second. */
function affine(vs) {
  const n = vs.length;
  if (n < 6) return null;
  let cx = 0, cy = 0; for (const v of vs) { cx += v.x; cy += v.y; } cx /= n; cy /= n;
  let sxx = 0, syy = 0, sxy = 0, mu = 0, mv = 0;
  for (const v of vs) { const x = v.x - cx, y = v.y - cy; sxx += x * x; syy += y * y; sxy += x * y; mu += v.u; mv += v.w; }
  mu /= n; mv /= n;
  const det = sxx * syy - sxy * sxy;
  if (det <= 1e-9) return null;
  const fit = key => {
    let sx = 0, sy = 0; for (const v of vs) { const x = v.x - cx, y = v.y - cy; sx += x * v[key]; sy += y * v[key]; }
    return [(syy * sx - sxy * sy) / det, (sxx * sy - sxy * sx) / det];
  };
  const [a, b] = fit('u'), [c, d] = fit('w');
  let tot = 0, res = 0;
  for (const v of vs) {
    const x = v.x - cx, y = v.y - cy;
    const pu = mu + a * x + b * y, pv = mv + c * x + d * y;
    tot += v.u * v.u + v.w * v.w; res += (v.u - pu) ** 2 + (v.w - pv) ** 2;
  }
  // Image y runs down, so a turn anticlockwise on screen is a negative curl here.
  return { u: mu, v: mv, a, b, c, d, cx, cy, curl: c - b, div: a + d, rmsAll: Math.sqrt(tot / n), rmsOwn: Math.sqrt(res / n), share: tot > 0 ? 1 - res / tot : 0 };
}

// A small radix-2 FFT, in place, for the spectrum.
export function fft(re, im, inv = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((inv ? 2 : -2) * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j], k = i + j + len / 2;
        const vr = re[k] * cr - im[k] * ci, vi = re[k] * ci + im[k] * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi; re[k] = ur - vr; im[k] = ui - vi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

/**
 * The slope of the radially averaged power spectrum of the frame's luminance
 * over a centre square of S pixels (S a power of two no bigger than the
 * frame's shorter side, at most 128), from 4 to 42 cycles across it.
 */
export function spectrumSlope(px, W, H, { hann = true, mask = null } = {}) {
  let S = 128; while (S > Math.min(W, H)) S >>= 1;
  if (S < 32) return null;
  const x0 = (W - S) >> 1, y0 = (H - S) >> 1;
  const re = Array.from({ length: S }, () => new Float64Array(S)), im = Array.from({ length: S }, () => new Float64Array(S));
  let mean = 0, cntMean = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const idx = (y0 + y) * W + x0 + x;
    if (mask?.[idx]) continue;
    const p = idx * 3;
    re[y][x] = 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2];
    mean += re[y][x]; cntMean++;
  }
  mean /= Math.max(1, cntMean);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const idx = (y0 + y) * W + x0 + x;
    if (mask?.[idx]) re[y][x] = mean;
    // The window, so the square's hard edges do not leak power into every
    // band and flatten a steep spectrum (the self-test turns it off to show it).
    const wgt = hann ? (0.5 - 0.5 * Math.cos((2 * Math.PI * x) / (S - 1))) * (0.5 - 0.5 * Math.cos((2 * Math.PI * y) / (S - 1))) : 1;
    re[y][x] = (re[y][x] - mean) * wgt;
  }
  for (let y = 0; y < S; y++) fft(re[y], im[y]);
  const cr = new Float64Array(S), ci = new Float64Array(S);
  for (let x = 0; x < S; x++) {
    for (let y = 0; y < S; y++) { cr[y] = re[y][x]; ci[y] = im[y][x]; }
    fft(cr, ci);
    for (let y = 0; y < S; y++) { re[y][x] = cr[y]; im[y][x] = ci[y]; }
  }
  const kmax = Math.min(42, S / 3), bins = new Float64Array(kmax + 1), cnt = new Float64Array(kmax + 1);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const ky = y <= S / 2 ? y : y - S, kx = x <= S / 2 ? x : x - S, k = Math.round(Math.hypot(kx, ky));
    if (k >= 4 && k <= kmax) { bins[k] += re[y][x] ** 2 + im[y][x] ** 2; cnt[k]++; }
  }
  // Power per wavenumber band (the ring's sum, not its mean): the 2D form of
  // the 1D spectra the literature quotes.
  const xs = [], ys = [];
  for (let k = 4; k <= kmax; k++) if (cnt[k] && bins[k] > 0) { xs.push(Math.log(k)); ys.push(Math.log(bins[k])); }
  if (xs.length < 5) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  return sxy / sxx;
}

/** Fewest rows of a 320-wide sample the flow read is trusted on (PLAN 47v-6). */
export const MIN_ROWS = 64;

/** A running physics read: half-size luminance of every sample, and the spectra. */
/** A place that moves under this (% of the width a second, about a quarter pixel) stood still over the second. */
const STANDS = 0.2;

export function physicsAcc() { return { frames: [], spectra: [], title: [] }; }

/** Add one sample (RGB24, W×H). The spectrum is taken on at most 400 samples, spread evenly by the caller's index. */
export function physicsFrame(px, W, H, acc, k, opts = {}) {
  const skip = !!opts.skip;
  acc.title ??= [];
  acc.title.push(skip);
  acc.frames.push(poolLum(px, W, H, 2));
  if (!skip && k % (acc.spectrumEvery ?? 1) === 0) { const s = spectrumSlope(px, W, H, { mask: opts.mask ?? null }); if (s != null) acc.spectra.push(s); }
}

const quant = (a, p) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))] : null; };

// ─── a rigid turn: the whole picture turning as one body (PLAN 47p-5d, R-4) ──

/**
 * `img` turned by `th` radians clockwise on screen about (cx, cy), in its own
 * pixels, sampled bilinearly; where the turned picture has nothing (outside
 * the source), black. Image y runs down, so clockwise on screen carries a
 * point to the right of the centre downward.
 */
function turnImg(img, th, cx, cy) {
  const { w, h, d } = img, out = new Uint8Array(w * h), c = Math.cos(th), s = Math.sin(th);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x - cx, Y = y - cy, sx = cx + c * X + s * Y, sy = cy - s * X + c * Y;
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) continue;
    const fx = sx - x0, fy = sy - y0, p = y0 * w + x0;
    out[y * w + x] = Math.round(d[p] * (1 - fx) * (1 - fy) + d[p + 1] * fx * (1 - fy) + d[p + w] * (1 - fx) * fy + d[p + w + 1] * fx * fy);
  }
  return { w, h, d: out };
}

/**
 * Mean |A turned − B| (grey levels) over B's pixels whose source in A lies
 * inside it and outside the mask: how well turning A by `th` about (cx, cy)
 * explains B. `sh` instead shifts A by whole pixels (no turn), for the
 * translation it is held against.
 */
/**
 * An image's mean and spread (grey levels), kept on the image: turnResid holds A's levels to B's mean and spread, so a pair
 * whose light pumps (an encoder's key frame, a lamp) is judged on its shapes.
 * On the turned take, a key frame every 3 s raised the change between two
 * samples from about 4.5 grey levels to 8.7, and a turn could explain none
 * of it.
 */
function stats(img) {
  if (img.st) return img.st;
  let m = 0; for (const v of img.d) m += v; m /= img.d.length;
  let q = 0; for (const v of img.d) q += (v - m) ** 2;
  return (img.st = [m, Math.sqrt(q / img.d.length)]);
}

function turnResid(A, B, th, cx, cy, m = null, sh = null) {
  const { w, h } = A, c = Math.cos(th), s = Math.sin(th);
  const [ma, sa] = stats(A), [mb, sb] = stats(B), ga = sa > 0 ? sb / sa : 1;
  let t = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (m && m[y * w + x]) continue;
    let sx, sy;
    if (sh) { sx = x - sh[0]; sy = y - sh[1]; } else { const X = x - cx, Y = y - cy; sx = cx + c * X + s * Y; sy = cy - s * X + c * Y; }
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) continue;
    const fx = sx - x0, fy = sy - y0, p = y0 * w + x0;
    t += Math.abs((A.d[p] * (1 - fx) * (1 - fy) + A.d[p + 1] * fx * (1 - fy) + A.d[p + w] * (1 - fx) * fy + A.d[p + w + 1] * fx * fy - ma) * ga - (B.d[y * w + x] - mb));
    n++;
  }
  return n > (m?.free ?? w * h) / 4 ? t / n : Infinity;
}

/** The angle in [lo, hi] by `step` whose turn best explains B, about (cx, cy). */
function bestAngle(A, B, cx, cy, lo, hi, step, m) {
  let best = { th: 0, r: Infinity };
  for (let th = lo; th <= hi + 1e-12; th += step) { const r = turnResid(A, B, th, cx, cy, m); if (r < best.r) best = { th, r }; }
  return best;
}

/**
 * How much a turn must explain, against no move and against the best shift,
 * for a pair of samples to count as turning (TURN_RATIO), and the share of
 * pairs that must (TURN_PAIRS) with one sense of turn (TURN_SENSE), for the
 * clip to read as a rigid turn.
 *
 * Why a turn has its own read. The flow is block matching: an 8-pixel block
 * found again by sliding, not turning. Over the second each flow pair spans,
 * a picture turning 45° a second has turned 45°, and no block matches by a
 * slide; the test set's turned take (the good take turned clockwise once
 * every 8 s inside a fixed rim) read own flow 17.2% of the width a second,
 * "fast, churning", whole-field only 31%, and a curl of 0.56/s, "one turn in
 * 22 s". A turn found by turning the picture itself, between samples one
 * apart (4.5° at 10 a second), has no such limit; with it taken out of every
 * flow pair, the blocks match the liquid's own motion, and the turn is added
 * back to each vector so the whole-field fit, the curl and the share read
 * the motion the camera saw.
 *
 * Measured (one sample apart, quarter size, 27 pairs a clip): the turned
 * take's turn leaves 0.25 to 0.63 of the residual of no move or the best
 * shift on 22 pairs, 0.85 to 0.90 on the other 5; the good take's liquid
 * 0.92 to 1.00 on every pair; a made texture turned once a minute 0.41; one
 * slid, sinking or rising 1.00 (the shift explains it, the turn adds
 * nothing). The bar sits at 0.75, under the good take's least; a clip turns
 * when 60% of its pairs do (the turned take's 81%), 80% of them one way.
 */
const TURN_D = Object.freeze({ ratio: 0.75, pairs: 0.6, sense: 0.8, minDeg: 30, minSec: 1, change: 1.3 });

/**
 * The physics read's bars, adjustable through the config's `weights.physics`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): the rigid turn's
 * three bars above (`turn`), the words' bands (`words.<measure>`: the upper
 * edges of each word but the last), the steady-turn and drift bars, and the
 * gap steps between two clips. The block match's own bars (SEED_SLACK,
 * APERTURE, MIN_ROWS) are how the flow is measured and stay constants; the
 * real shows are measurements, not settings (the card's bands take their place
 * in a config: `weights.card.bands`). `techniques` holds the bars at which
 * guessTechniques names a way the footage was made (PLAN R-150d): each is the
 * literal it replaced, so a run with no config guesses exactly as before. The
 * carried bar is not here: it is the lowest real show (REAL_SHOWS), a
 * measurement.
 */
export const physicsWeights = defineWeights('physics', {
  turn: { ...TURN_D },
  words: { own: [0.5, 2, 6, 15], div: [-0.02, 0.02], carried: [0.2, 0.5, 0.75], spectrum: [-2.8, -1.8], turnover: [0.5, 2, 6] },
  curlMin: 0.01, turnPeriodMax: 120, driftMin: 0.3,
  steps: { carried: 0.15, spectrum: 0.4, wholeShare: 0.2, curl: 0.05 },
  ratioStep: 1.5, ownFloor: 0.25,
  techniques: { turnWhole: 0.5, turnPeriod: 90, panWhole: 0.5, panSpeed: 2, spread: 0.03, gravity: 0.5, viscousOwn: 1.5, viscousLife: 8, fastOwn: 12, filamentEl: 0.35, filamentCoh: 0.5, cellsEl: 0.75, cellsForms: 8, mirror: 0.85, softEdge: 2.5, sharpEdge: 0.5, sharpSlope: -2.2, darkP5: 0.05, darkColour: 45, montageCuts: 6 },
}, 'the physics read: the rigid turn, the flow words, the gap steps, the technique guesses (watchphysics.mjs)', (v, where) => {
  for (const [k, list] of Object.entries(v.words)) {
    if (list.length !== physicsWeights.defaults.words[k].length || list.some((x, i) => i && x <= list[i - 1])) throw new Error(`${where}.words.${k} should be ${physicsWeights.defaults.words[k].length} rising numbers, got ${JSON.stringify(list)}`);
  }
});
/** A band()'s cuts from its upper edges and its words, the last open. */
const cutsOf = (edges, words) => words.map((w, i) => [i < edges.length ? edges[i] : Infinity, w]);

/**
 * Find a rigid turn: the whole picture (a dish, a glass, a rolling camera)
 * turning as one body at a steady rate. Returns null, or { omega (radians a
 * second, clockwise on screen positive), period (s), cx, cy (half-size
 * pixels), share (of the pairs that turned), ratio (their median residual
 * against no move or the best shift) }.
 */
export function findTurn(F, opts) {
  const R = turnReader(F, opts);
  return R ? steadyTurn(R, R.anchors(24).map(k => R.pair(k))) : null;
}

/**
 * The turn as it goes (PLAN R-22): `{ turn, turns, round, ground }`, `turn` findTurn's one
 * steady turn or null, `turns` its parts in order, or null with no turn at
 * all, `round` what stands still about it (turnRound), and `ground` the pixels
 * left out as a standing ground, where that is what found it.
 *
 * Why. One rate over the clip is one answer to a question that often has
 * three: a dish spun by hand speeds up, stops, and is turned back; an edit
 * joins two turned takes. Each of those read as the middle rate or, once a
 * third of the pairs were out of the turn, as no turn, and then the blocks
 * of the flow read were matched on a picture nothing had turned back, which
 * reads a rigid turn as churning liquid. The good take turned by the rotate
 * filter: there and back, own flow 10.9% of the width a second for the
 * unturned take's 1.4, now 2.0; stopping halfway, 5.7, now 1.8; speeding up,
 * one turn in 6.2 s and 4.2, now 25 to 71 degrees a second and 2.0
 * (watchturntest.mjs). Of 189 everyday clips it first named two, and `minSec`
 * and `minDeg` were set over them: a spin of 0.7 s in an animation, and a
 * skier's camera leaning 18 to 20 degrees four times.
 *
 * How. The same measure of the same pair of samples (`pair`), closer
 * together, about four a second, and only when the first 24 looks saw a turn
 * at all, so a clip with none costs what it did. Each look is a turn one way,
 * the other, or none. One sample apart a slow turn moves the picture less
 * than the liquid in it does, so a look that found none is taken again over
 * half a second. A look that failed the bar but whose best angle agrees with a
 * neighbouring turn is that turn seen badly (the turned take has five such in
 * 27). A run of one sense inside one shot is a part. A part has to last
 * `minSec` and turn `minDeg` in all: a phone held in a hand rolls a few
 * degrees each way all the time, and that is not a turn. Its rate is read over a second about
 * each look, as the steady turn's is; first third against last, a change past
 * `change` times is speeding up or slowing down.
 *
 * What ends a part is said only where it was seen: `then` is `stops` when the
 * looks after it found the picture standing (their best angle under a fifth
 * of its rate), `turns back` when the next part goes the other way, and null
 * when the turn only grew too slow, or the picture too different, to tell.
 * `before` is `stands` where a part began from a standing picture.
 */
export function readTurns(F, opts) {
  const R = turnReader(F, opts);
  if (!R) return { turn: null, turns: null, round: null, ground: null };
  const whole = turnsOf(R);
  if (whole.turns) return { ...whole, ground: null };
  // A dish on a table fills half the frame, and the table standing still
  // spoils the match of a turn over the whole of it: a made disc turning once
  // every 8 s on a still textured ground read "no turn". So where part of the
  // picture never changes, look again at the rest.
  const ground = standing(R), R2 = ground ? turnReader(F, opts, ground) : null, part = R2 ? turnsOf(R2) : null;
  return part?.turns ? { ...part, ground } : { ...whole, ground: null };
}

/** The quarter-size pixels that never change over the clip, or null when they are too few or too many to matter. */
function standing(R) {
  const { Q, w, h, n } = R, lag = Math.max(1, Math.round(R.rate / 2)), sum = new Float64Array(w * h), step = Math.max(1, Math.floor((n - lag) / 24));
  let looks = 0;
  for (let k = 0; k + lag < n; k += step) {
    if (R.title[k] || R.title[k + lag] || R.shotOf[k] !== R.shotOf[k + lag]) continue;
    const a = Q[k].d, b = Q[k + lag].d; looks++;
    for (let i = 0; i < sum.length; i++) sum[i] += Math.abs(a[i] - b[i]);
  }
  if (looks < 3) return null;
  const g = new Uint8Array(w * h); let still = 0;
  for (let i = 0; i < g.length; i++) if (sum[i] / looks < 2) { g[i] = 1; still++; }
  return still > 0.15 * g.length && still < 0.92 * g.length ? g : null;
}

function turnsOf(R) {
  const T = physicsWeights().turn, first = R.anchors(24).map(k => R.pair(k)), turn = steadyTurn(R, first);
  const isTurn = p => !p.still && p.ratio < T.ratio && p.th !== 0;
  const done = (one, parts) => ({ turn: one, turns: parts, round: parts ? turnRound(R, parts.reduce((a, t) => (t.k1 - t.k0 > a.k1 - a.k0 ? t : a))) : null });
  if (first.filter(isTurn).length < 3) return done(turn, turn ? [wholeTurn(R, turn)] : null);
  const every = Math.max(1, Math.round(R.rate / 4), Math.ceil(R.n / 240)), half = Math.max(1, Math.round(R.rate / 2));
  const seen = new Map(first.map(p => [p.k, p]));
  const looks = R.anchors((R.n - 1) / every).map(k => {
    const p = seen.get(k) ?? R.pair(k);
    if (isTurn(p) || p.still || half < 2 || k + half >= R.n || R.title[k + half] || R.shotOf[k + half] !== R.shotOf[k]) return p;
    return R.pair(k, half);
  });
  // The sense of each look: +1 clockwise, −1 anticlockwise, 0 none.
  const sense = looks.map(p => (isTurn(p) ? Math.sign(p.th) : 0));
  looks.forEach((p, i) => {
    if (sense[i] || p.still || !p.th) return;
    for (const j of [i - 1, i - 2, i + 1, i + 2]) {
      const q = looks[j];
      if (q && isTurn(q) && R.shotOf[q.k] === R.shotOf[p.k] && Math.abs(p.th - q.th) < 0.35 * Math.abs(q.th)) { sense[i] = Math.sign(q.th); return; }
    }
  });
  // One look alone against both its neighbours is the look, not the dish.
  for (let i = 1; i + 1 < looks.length; i++) if (sense[i - 1] === sense[i + 1] && sense[i] !== sense[i - 1] && R.shotOf[looks[i - 1].k] === R.shotOf[looks[i + 1].k]) sense[i] = sense[i - 1];
  const runs = [];
  looks.forEach((p, i) => {
    const r = runs.at(-1);
    if (r && r.sense === sense[i] && r.shot === R.shotOf[p.k]) r.looks.push(p);
    else runs.push({ sense: sense[i], shot: R.shotOf[p.k], looks: [p] });
  });
  const L = Math.max(1, Math.round(R.rate)), turns = [];
  // Standing: at least three looks running that found no turn, half of them
  // with a best angle that says none (a look the liquid spoiled has any angle).
  const stands = (r, omega) => !!r && !r.sense && r.looks.length >= 3 && r.looks.filter(p => p.still || Math.abs(p.th * R.rate) < 0.2 * Math.abs(omega)).length >= 0.5 * r.looks.length;
  for (const [i, r] of runs.entries()) {
    if (!r.sense || r.looks.length < 3) continue;
    const good = r.looks.filter(p => isTurn(p) && Math.sign(p.th) === r.sense);
    if (good.length < 3) continue;
    const cx = medOf(good.map(p => p.cx)), cy = medOf(good.map(p => p.cy)), end = r.looks.at(-1).k + 1;
    // Each look's rate (radians a second), over the second that starts at it
    // where the part lasts that long, and that second's own middle.
    const rates = good.map(p => {
      const o = p.k + L <= end ? turnOver(R, p.k, L, medOf(good.filter(q => q.k >= p.k && q.k <= p.k + L).map(q => q.th)) * L, cx, cy) : null;
      return o != null ? { k: p.k + L / 2, w: o * R.rate / L } : { k: p.k + 0.5, w: p.th * R.rate };
    }).sort((a, b) => a.k - b.k);
    const from = r.looks[0].k, third = Math.max(1, Math.round(rates.length / 3));
    const start = medOf(rates.slice(0, third).map(x => x.w)), stop = medOf(rates.slice(-third).map(x => x.w)), omega = medOf(rates.map(x => x.w));
    let deg = 0;
    for (let k = from; k < end; k++) deg += Math.abs(rateAt(rates, k + 0.5)) / R.rate / DEG;
    if (deg < T.minDeg || end - from < T.minSec * R.rate) continue;
    const g = Math.abs(stop / start);
    const next = runs[i + 1]?.shot === r.shot ? runs[i + 1] : null, prev = runs[i - 1]?.shot === r.shot ? runs[i - 1] : null;
    turns.push({ looks: r.looks.length, then: stands(next, omega) ? 'stops' : null, before: stands(prev, omega) ? 'stands' : null, from: from / R.rate, to: end / R.rate, k0: from, k1: end, shot: r.shot, omega, omegaFrom: start, omegaTo: stop, deg, how: g >= T.change ? 'speeds up' : g <= 1 / T.change ? 'slows down' : 'steady',
      cx: 2 * cx + 0.5, cy: 2 * cy + 0.5, ratio: medOf(good.map(p => p.ratio)), rates });
  }
  if (!turns.length) return done(turn, turn ? [wholeTurn(R, turn)] : null);
  // Two parts one after the other in a shot, the second the other way.
  turns.forEach((t, i) => { const o = turns[i + 1]; if (o && o.shot === t.shot && o.omega * t.omega < 0 && (t.then || o.k0 - t.k1 <= R.rate)) t.then = t.then === 'stops' ? 'stops, then turns back' : 'turns back'; });
  // The steady turn's own answer, to the digit, where the parts only repeat
  // it: every one steady, one sense, one rate, over four fifths of the clip.
  // So nothing that read well before reads differently (one dish turning
  // under a dozen cuts is still one turn).
  const agrees = t => t.how === 'steady' && t.omega * turn.omega > 0 && Math.max(t.omega / turn.omega, turn.omega / t.omega) < T.change;
  if (turn && turns.every(agrees) && turns.reduce((a, t) => a + t.looks, 0) > 0.8 * looks.length) return done(turn, [wholeTurn(R, turn)]);
  // Not one turn, whatever the middle rate says: two parts, a change of pace,
  // or a part that starts late or ends early. `turn` is the API's one steady
  // turn, so it is withdrawn and the parts speak.
  return done(null, turns);
}
const wholeTurn = (R, t) => ({ from: 0, to: (R.n - 1) / R.rate, k0: 0, k1: R.n - 1, shot: null, omega: t.omega, omegaFrom: t.omega, omegaTo: t.omega, deg: Math.abs(t.omega) * (R.n - 1) / R.rate / DEG, how: 'steady', then: null, before: null, cx: t.cx, cy: t.cy, ratio: t.ratio, rates: [{ k: 0, w: t.omega }] });

/**
 * Dish or camera (PLAN 47q-4). A picture that turns as one body says nothing
 * of which turned; what does is anything in the frame that did not. The table
 * the dish stands on, the rim's own scratches, the edge of the projector's
 * stage: textured picture standing still all round what turns means the dish
 * was turned, since a rolling camera would have rolled them too.
 *
 * Each cell of the picture is asked which explains it better over a tenth of
 * a turn or so: the turn, or standing. Only cells with something in them are
 * asked, so black round a dish is no witness either way. A channel's logo
 * stands still under a rolling camera as well, so the still cells have to lie
 * on at least three of the four sides and farther out than what turns; and
 * the turn has to pass a quarter, since a camera fixed to a bike or in a
 * cockpit holds its surround still too while the world outside it leans.
 * Returns `{ still, sides, dish }`: the share of textured cells that stand,
 * how many sides they lie on, and whether that says a dish. `dish` false is
 * "nothing says so", never "it is the camera": a dish that fills the frame, or
 * stands on black, turns exactly as a rolled camera's picture does.
 */
function turnRound(R, part) {
  const { Q, w, h } = R, S = 5, nx = Math.floor(w / S), ny = Math.floor(h / S), cx = (part.cx - 0.5) / 2, cy = (part.cy - 0.5) / 2;
  const stand = new Float64Array(nx * ny), turn = new Float64Array(nx * ny), tex = new Float64Array(nx * ny);
  const lag = Math.max(1, Math.min(part.k1 - part.k0, Math.round((36 * DEG * R.rate) / Math.max(1e-6, Math.abs(part.omega))))), room = part.k1 - part.k0 - lag;
  let looks = 0;
  for (let i = 0; i < 8; i++) {
    const k = part.k0 + Math.round((room * i) / 7);
    if (R.shotOf[k] !== R.shotOf[k + lag] || R.title[k] || R.title[k + lag]) continue;
    let th = 0; for (let j = 0; j < lag; j++) th += rateAt(part.rates, k + j + 0.5) / R.rate;
    const A = Q[k], B = Q[k + lag], T = turnImg(A, th, cx, cy);
    looks++;
    for (let j = 0; j < ny; j++) for (let i2 = 0; i2 < nx; i2++) {
      let m = 0, s = 0, t = 0, d = 0, n = 0;
      for (let y = j * S; y < (j + 1) * S; y++) for (let x = i2 * S; x < (i2 + 1) * S; x++) m += B.d[y * w + x];
      m /= S * S;
      for (let y = j * S; y < (j + 1) * S; y++) for (let x = i2 * S; x < (i2 + 1) * S; x++) { const q = y * w + x, b = B.d[q]; d += Math.abs(b - m); s += Math.abs(A.d[q] - b); t += Math.abs(T.d[q] - b); n++; }
      const c = j * nx + i2; stand[c] += s / n; turn[c] += t / n; tex[c] += d / n;
    }
  }
  if (!looks) return null;
  let textured = 0, rStill = [], rTurn = [], side = [0, 0, 0, 0];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = j * nx + i, x = (i + 0.5) * S - cx, y = (j + 0.5) * S - cy;
    if (tex[c] / looks < 3) continue;
    textured++;
    if (stand[c] < 0.5 * turn[c]) { rStill.push(Math.hypot(x, y)); side[Math.abs(x) * h > Math.abs(y) * w ? (x > 0 ? 0 : 1) : (y > 0 ? 2 : 3)]++; }
    else if (turn[c] < 0.7 * stand[c]) rTurn.push(Math.hypot(x, y));
  }
  const still = textured ? rStill.length / textured : 0, sides = side.filter(n => n >= 2).length;
  return { still, sides, dish: part.deg >= 90 && still >= 0.08 && sides >= 3 && rTurn.length >= 6 && medOf(rStill) > medOf(rTurn) };
}

const stampT = s => { const t = Math.round(s * 10) / 10; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };
const senseOf = w => (w > 0 ? 'clockwise' : 'anticlockwise');
const everyS = deg => `once every ${(360 / Math.abs(deg)).toFixed(1)} s`;
/** What turned: the picture, or, on a ground that stands still, what moves on it. */
export function turnSubject(p) { return p?.turnGround ? 'what moves in the picture' : 'the whole picture'; }
/** Who turned it, as far as the picture says (turnRound). */
export function turnedBy(p) { return p?.turnRound?.dish ? 'the dish is turned (what lies round it stands still), not the camera' : 'a turned dish or a rolling camera'; }
/**
 * The turn in words, for the summary, the Overall and the physics read alike:
 * "turns clockwise as one body, once every 8.0 s", or, where it changes, its
 * parts with their times. '' with no turn.
 */
export function turnWords(p) {
  if (p?.turn) return `turns ${senseOf(p.turn.omega)} as one body, once every ${p.turn.period.toFixed(1)} s`;
  if (!p?.turns?.length) return '';
  const part = t => {
    const pace = t.how === 'steady' ? everyS(t.degPerSec) : `${t.how === 'speeds up' ? 'speeding up' : 'slowing down'} from ${everyS(t.degFrom)} to ${everyS(t.degTo)}`;
    return `${senseOf(t.degPerSec)} from ${stampT(t.from)} to ${stampT(t.to)}, ${pace}${t.before === 'stands' ? ', from standing' : ''}${t.then ? `, then ${t.then}` : ''}`;
  };
  const max = 6, ts = p.turns;
  return `turns as one body, ${ts.slice(0, max).map(part).join('; ')}${ts.length > max ? `; and ${ts.length - max} more turns` : ''}`;
}
/** A rate between two looks, on the line between them; held at the ends. */
function rateAt(rates, k) {
  if (k <= rates[0].k) return rates[0].w;
  for (let i = 1; i < rates.length; i++) if (k <= rates[i].k) { const a = rates[i - 1], b = rates[i]; return b.k > a.k ? a.w + (b.w - a.w) * (k - a.k) / (b.k - a.k) : b.w; }
  return rates.at(-1).w;
}

const DEG = Math.PI / 180;

/** The quarter-size frames, the mask on them, and the turn between a sample and the next (`pair`). */
function turnReader(F, { rate, title = [], shotOf, mask2 = null }, ground = null) {
  const n = F.length;
  if (n < 4) return null;
  const Q = F.map(halve), w = Q[0].w, h = Q[0].h;
  if (w < 24 || h < 24) return null;
  let m = null;
  if (mask2) { m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = mask2[2 * y * F[0].w + 2 * x]; }
  // The search's first centre is the frame's middle, or the middle of what
  // moves where the ground is left out.
  let mx = (w - 1) / 2, my = (h - 1) / 2;
  if (ground) {
    m = m ? m.map((v, i) => v | ground[i]) : ground;
    let sx = 0, sy = 0, n2 = 0;
    for (let i = 0; i < m.length; i++) if (!m[i]) { sx += i % w; sy += Math.floor(i / w); n2++; }
    if (n2 < 0.08 * m.length) return null;
    m.free = n2; mx = sx / n2; my = sy / n2;
  }
  const anchors = want => {
    const out = [], step = Math.max(1, Math.floor((n - 1) / want));
    for (let k = 0; k + 1 < n; k += step) if (!title[k] && !title[k + 1] && shotOf[k + 1] === shotOf[k]) out.push(k);
    return out;
  };
  const span = Math.min(60, Math.max(20, 240 / rate)) * DEG;
  // One pair, a sample and the one `lag` after it: `still` when nothing
  // changed between the two (`r0` under half a grey level), else the turn a
  // sample that best explains the second from the first.
  const pair = (k, lag = 1) => {
    const A = Q[k], B = Q[k + lag];
    const r0 = turnResid(A, B, 0, 0, 0, m, [0, 0]);
    if (!(r0 > 0.5)) return { k, still: true, th: 0, ratio: 1, lag }; // nothing changed: no turn to find
    let rT = r0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx || dy) rT = Math.min(rT, turnResid(A, B, 0, 0, 0, m, [dx, dy]));
    // The angle about the middle, coarse then to a twentieth of a degree;
    // then the centre over the middle 40% of the width, the angle again,
    // the centre finer, and the angle to a hundredth.
    let cx = mx, cy = my;
    let b = bestAngle(A, B, cx, cy, -span, span, DEG, m);
    const grid = (rad, st) => {
      let best = { cx, cy, r: Infinity };
      for (let y = cy - rad; y <= cy + rad + 1e-9; y += st) for (let x = cx - rad; x <= cx + rad + 1e-9; x += st) { const r = turnResid(A, B, b.th, x, y, m); if (r < best.r) best = { cx: x, cy: y, r }; }
      cx = best.cx; cy = best.cy;
    };
    b = bestAngle(A, B, cx, cy, b.th - DEG, b.th + DEG, 0.05 * DEG, m);
    if (b.th !== 0) {
      grid(0.2 * w, 0.025 * w);
      b = bestAngle(A, B, cx, cy, b.th - 0.5 * DEG, b.th + 0.5 * DEG, 0.05 * DEG, m);
      grid(0.025 * w, 0.005 * w);
      b = bestAngle(A, B, cx, cy, b.th - 0.1 * DEG, b.th + 0.1 * DEG, 0.01 * DEG, m);
    }
    return { k, th: b.th / lag, ratio: b.r / Math.max(1e-9, Math.min(r0, rT)), cx, cy, lag };
  };
  return { Q, m, w, h, n, rate, title, shotOf, anchors, pair };
}

const medOf = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** The turn over the `L` samples from `k`, searched near `guess`, or null where no turn explains them. */
function turnOver(R, k, L, guess, cx, cy) {
  if (k + L >= R.n || R.title[k + L] || R.shotOf[k + L] !== R.shotOf[k]) return null;
  const A = R.Q[k], B = R.Q[k + L], wid = Math.max(3 * DEG, 0.2 * Math.abs(guess));
  let b = bestAngle(A, B, cx, cy, guess - wid, guess + wid, 0.25 * DEG, R.m);
  b = bestAngle(A, B, cx, cy, b.th - 0.25 * DEG, b.th + 0.25 * DEG, 0.02 * DEG, R.m);
  return b.r < physicsWeights().turn.ratio * turnResid(A, B, 0, 0, 0, R.m, [0, 0]) ? b.th : null;
}

/** One steady turn over the whole clip, from its pairs, or null (findTurn's words above). */
function steadyTurn(R, pairs) {
  const { ratio: TURN_RATIO, pairs: TURN_PAIRS, sense: TURN_SENSE } = physicsWeights().turn;
  const { rate } = R, found = pairs.filter(f => !f.still);
  if (found.length < 3) return null;
  const turning = found.filter(f => f.ratio < TURN_RATIO && f.th !== 0);
  if (turning.length < TURN_PAIRS * found.length) return null;
  const cw = turning.filter(f => f.th > 0).length;
  if (Math.max(cw, turning.length - cw) < TURN_SENSE * turning.length) return null;
  const med = medOf;
  const th1 = med(turning.map(f => f.th)), cx = med(turning.map(f => f.cx)), cy = med(turning.map(f => f.cy));
  // The rate over about a second, from the turn one sample apart: a turn of
  // a few degrees read to a hundredth of one is a rate to a few per cent;
  // over ten samples the same precision is ten times finer.
  const L = Math.max(1, Math.round(rate));
  const longs = turning.map(f => turnOver(R, f.k, L, th1 * L, cx, cy)).filter(x => x != null).map(x => x / L);
  const perSample = longs.length >= 3 ? med(longs) : th1;
  const omega = perSample * rate;
  return { omega, period: (2 * Math.PI) / Math.abs(omega), cx: 2 * cx + 0.5, cy: 2 * cy + 0.5, share: turning.length / found.length, ratio: med(turning.map(f => f.ratio)), pairs: found.length };
}

/**
 * The summary: `rate` samples a second, `cut[k]` true where sample k starts a
 * new shot, `W` the sample width (320), `scale` the design read's median
 * correlation length across (% of width) for the turnover time. `onField(k,
 * vs)` is given every pair's vectors before any is dropped: the movement read
 * (watchflow.mjs) works on the same fields, and matching the blocks is most of
 * what a watch costs, so they are not matched twice.
 */
export function physicsSummary(acc, { rate, cut, W, scale, mask = null, still = null, onField = null, from = 0 }) {
  const F = acc.frames, n = F.length;
  // `still[k]`: sample k inside a freeze (watch.mjs, freezes()). Left out
  // like a title card's samples: a picture stopped dead has no flow, and its
  // pairs would pull every flow measure toward zero.
  const title = still ? F.map((_, k) => !!(acc.title?.[k] || still[k])) : (acc.title ?? []);
  let mask2 = null;
  if (mask && F.length) {
    const hw = F[0].w, hh = F[0].h;
    mask2 = new Uint8Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      if (mask[2 * y * W + 2 * x] || mask[2 * y * W + 2 * x + 1] || mask[(2 * y + 1) * W + 2 * x] || mask[(2 * y + 1) * W + 2 * x + 1]) mask2[y * hw + x] = 1;
    }
  }
  const shotOf = new Int32Array(n);
  for (let k = 1; k < n; k++) shotOf[k] = shotOf[k - 1] + (cut[k] || title[k] || title[k - 1] ? 1 : 0);
  const long = Math.max(1, Math.round(rate)); // about a second
  const pairs = [];
  // How often each place in the frame was followed, and found standing: the
  // share of places that never move while the rest does (`stillShare`, 47p-3c).
  const places = new Map();
  const stride = Math.max(1, Math.ceil(n / 300));
  // Anchors a second from the end of their shot, so every pair spans the
  // second: a pair one sample apart sees a slow flow move a fraction of a
  // pixel, under the codec's noise, and the self-test's slid texture read
  // half its speed while those pairs were let in. Only a clip shorter than
  // two seconds, or a shot that is, falls back to single samples.
  const useLong = n > 2 * long;
  // A rigid turn, found first and taken out of every pair (findTurn): frame
  // k + j turned back by the turn's j samples, about its centre, so the
  // blocks match the liquid's own motion and positions stay in frame k's.
  // A turn that changes (readTurns) is taken out part by part: `angle[k]` is
  // how far the picture has turned by sample k, all parts together, and a
  // pair is turned back by the difference about its own part's centre.
  const { turn, turns, round, ground } = readTurns(F, { rate, title, shotOf, mask2 });
  // The ground a dish turns on is left out of the flow, as an overlay is:
  // turned back with the dish, it would be the only thing moving.
  if (ground) {
    const hw = F[0].w, hh = F[0].h, gw = hw >> 1, gh = hh >> 1;
    mask2 = mask2 ? mask2.slice() : new Uint8Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) if (ground[Math.min(gh - 1, y >> 1) * gw + Math.min(gw - 1, x >> 1)]) mask2[y * hw + x] = 1;
  }
  const angle = new Float64Array(n + 1), partOf = (k, j) => (turns ?? []).find(t => k < t.k1 && k + j > t.k0) ?? null;
  for (let k = 0; k < n; k++) { const t = partOf(k, 1); angle[k + 1] = angle[k] + (t ? rateAt(t.rates, k + 0.5) / rate : 0); }
  const grain = clipGrain(F, { title, shotOf, useLong, long, stride });
  const denoise = grain > GRAIN_OWN_FLOOR;
  const back = (k, j, src = F) => { const t = j ? partOf(k, j) : null; return t ? turnImg(src[k + j], angle[k] - angle[k + j], t.cx, t.cy) : src[k + j]; };
  const readPairs = src => {
    const out = [], pl = new Map();
    for (let k = 0; k + 1 < n; k += stride) {
      if (title[k]) continue;
      const L = useLong ? (k + long < n && !title[k + long] && shotOf[k + long] === shotOf[k] ? long : 0) : (!title[k + 1] && shotOf[k + 1] === shotOf[k] ? 1 : 0);
      if (!L) continue;
      // Followed through time (47x-10, see flowField): the one-sample field,
      // then each lag seeded from the one before, about 2.5 times shorter.
      // On heavily grainy clips the match runs on 3×3-blurred copies (src)
      // while carried and its noise floor stay on the raw frames (R-384).
      const FL = back(k, L, src);
      const fs = L > 1 ? flowField(src[k], back(k, 1, src), null, 1, mask2) : null;
      let fl = fs, at = 1;
      while (at < L) { const next = Math.min(L, Math.round(at * 2.5)); fl = flowField(src[k], next === L ? FL : back(k, next, src), fl, next / at, mask2); at = next; }
      if (!fl) fl = flowField(src[k], FL, null, 1, mask2);
      // The turn's own velocity at a block (% of the width a second), added back
      // to each vector: positions are % of the width, so ω in radians a second.
      const part = partOf(k, L), tcx = part ? (part.cx * 2 / W) * 100 : 0, tcy = part ? (part.cy * 2 / W) * 100 : 0;
      const vs = [];
      fl.v.forEach((f, i) => {
        let g = f, lag = L;
        // Only where the second outran the search (its coarse match hit the
        // edge): a slow block measured over one sample is mostly the parabola's
        // pull toward a whole pixel, and pulled the slid texture's speed down.
        if (fs && f && f.edge && fs.v[i] && !fs.v[i].edge && fs.v[i].resid <= 0.6) { g = fs.v[i]; lag = 1; }
        if (!g || g.edge || g.resid > 0.6) return;
        // Half-size pixels over `lag` samples → % of the width per second.
        const s = (2 / W) * 100 * (rate / lag);
        const x = (g.x * 2 / W) * 100, y = (g.y * 2 / W) * 100;
        const om = part ? ((angle[k + lag] - angle[k]) * rate) / lag : 0;
        vs.push(part ? { x, y, u: g.dx * s - om * (y - tcy), w: g.dy * s + om * (x - tcx) } : { x, y, u: g.dx * s, w: g.dy * s });
      });
      const rawVs = vs.slice();
      for (const v of vs) { const at = `${v.x.toFixed(1)},${v.y.toFixed(1)}`, e = pl.get(at) ?? [0, 0]; e[1]++; if (Math.hypot(v.u, v.w) < STANDS) e[0]++; pl.set(at, e); }
      const valid = fl.v.filter(Boolean).length;
      // Carried over the second when the long field held for most blocks
      // (a move of a fraction of a pixel a sample is lost in the codec's noise
      // over one sample), over one sample when the second outran it.
      const longOk = fl.v.filter(x => x && !x.edge && x.resid <= 0.6).length >= 0.5 * Math.max(1, valid);
      const c1 = longOk || !fs ? carried(F[k], back(k, L, F), fl) : carried(F[k], back(k, 1, F), fs);
      // Fit, drop the vectors far off the fit (a block that matched the wrong
      // blob, or one by the edge whose content left the frame), fit again.
      let af = affine(vs);
      if (af) {
        const off = v => Math.hypot(v.u - (af.u + af.a * (v.x - af.cx) + af.b * (v.y - af.cy)), v.w - (af.v + af.c * (v.x - af.cx) + af.d * (v.y - af.cy)));
        const offs = vs.map(off).sort((a, b) => a - b), mad = offs[offs.length >> 1];
        const keep = vs.filter(v => off(v) <= 3 * mad + 0.05 * (Math.abs(af.u) + Math.abs(af.v) + 0.1));
        if (keep.length >= 6 && keep.length < vs.length) { vs.length = 0; vs.push(...keep); af = affine(vs); }
      }
      const cov = af && denoise ? pairCov(vs, af, W) : null;
      // The whole-field share with the turn taken out, for the liquid-or-general
      // cue (watchmode.mjs): the fit's residual is the same with or without a
      // rigid turn, so only what it is a share of changes.
      let shareLess = null;
      if (part && af) {
        const om = ((angle[k + L] - angle[k]) * rate) / L, tot = vs.reduce((a, v) => a + (v.u + om * (v.y - tcy)) ** 2 + (v.w - om * (v.x - tcx)) ** 2, 0) / vs.length;
        shareLess = tot > 0 ? Math.max(0, 1 - af.rmsOwn ** 2 / tot) : 0;
      }
      const cam = estimateCamera(vs);
      let flDrift = null;
      if (cam && vs.length >= 4) {
        const moving = vs.map(v => ({ u: v.u - cam.cu, w: v.w - cam.cv })).filter(v => Math.hypot(v.u, v.w) > 0.35);
        if (moving.length >= Math.max(4, 0.12 * vs.length)) {
          const medA = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
          const fu = medA(moving.map(v => v.u)), fw = medA(moving.map(v => v.w));
          flDrift = { u: fu, v: fw, speed: Math.hypot(fu, fw) };
        } else {
          flDrift = { u: 0, v: 0, speed: 0 };
        }
      }
      out.push({ k, vs, rawVs, af, cov, shareLess: shareLess ?? af?.share, cam, flDrift, matched: valid ? vs.length / valid : 0, c1 });
    }
    return { out, pl };
  };
  let run = readPairs(grain > GRAIN_BLUR_FLOOR ? F.map(blur3) : F);
  let ownRule = denoise ? pooledOwnRule(run.out) : null;
  // Moderate grain (1.2 to 3.5) runs raw first so dish-rim slides stay at 0;
  // when pooled coherence confirms real flow yet raw matching dropped over 40%
  // of textured blocks (turned-take alls=12: match 0.47, own 3.75), re-match on
  // 3×3-blurred copies to recover the lost blocks (match 0.96, own 3.26).
  if (denoise && grain <= GRAIN_BLUR_FLOOR && ownRule.mode !== 'zero' && (quant(run.out.map(p => p.matched), 0.5) ?? 1) < 0.6) {
    run = readPairs(F.map(blur3));
    ownRule = pooledOwnRule(run.out);
  }
  pairs.push(...run.out);
  for (const [k, v] of run.pl) places.set(k, v);
  if (onField) for (const p of pairs) onField(p.k, p.rawVs);
  const speeds = pairs.flatMap(p => p.vs.map(v => Math.hypot(v.u, v.w)));
  const rawOwn = pairs.map(p => p.af?.rmsOwn).filter(x => x != null);
  const own = !denoise || ownRule.mode === 'uncertain' ? rawOwn
    : ownRule.mode === 'zero' ? rawOwn.map(() => 0)
    : rawOwn.map(r => r * Math.sqrt(ownRule.frac));
  const ownNoiseFloor = !denoise || ownRule.mode === 'uncertain' ? 0
    : ownRule.mode === 'zero' ? quant(rawOwn, 0.5)
    : quant(rawOwn.map(r => r * Math.sqrt(1 - ownRule.frac)), 0.5);
  const ownGrainNote = denoise ? (ownRule.mode === 'uncertain' ? 'uncertain' : 'removed') : null;
  const whole = pairs.map(p => (p.af ? Math.hypot(p.af.u, p.af.v) : null)).filter(x => x != null);
  const share = pairs.map(p => p.af?.share).filter(x => x != null);
  const camSpeeds = pairs.map(p => p.cam?.speed).filter(x => x != null);
  const camShares = pairs.map(p => p.cam?.share).filter(x => x != null);
  const camU = pairs.map(p => p.cam?.cu).filter(x => x != null);
  const camV = pairs.map(p => p.cam?.cv).filter(x => x != null);
  const flSpeed = pairs.map(p => p.flDrift?.speed).filter(x => x != null);
  const flU = pairs.map(p => p.flDrift?.u).filter(x => x != null);
  const flV = pairs.map(p => p.flDrift?.v).filter(x => x != null);
  // Curl and divergence in 1/s: the fit's velocities are % of width per
  // second over positions in % of width, so the ratio is per second.
  const curl = pairs.map(p => p.af?.curl).filter(x => x != null);
  const div = pairs.map(p => p.af?.div).filter(x => x != null);
  const vert = pairs.map(p => p.af?.v).filter(x => x != null);
  const horiz = pairs.map(p => p.af?.u).filter(x => x != null);
  // Carried: only where the picture changed by more than its own grain (carriedShare).
  const carr = pairs.map(p => carriedShare(p.c1)).filter(x => x != null);
  const noiseFloor = quant(pairs.map(p => p.c1?.floor), 0.5);

  // Lifetime: the correlation of a sample with one τ later, inside a shot,
  // averaged over anchors, until it falls under a half.
  const qs = F.map(halve);
  const corr = (a, b) => {
    let ma = 0, mb = 0; const N = a.d.length;
    for (let i = 0; i < N; i++) { ma += a.d[i]; mb += b.d[i]; }
    ma /= N; mb /= N;
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < N; i++) { const x = a.d[i] - ma, y = b.d[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
    return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
  };
  let lifetime = null, lifeCapped = false;
  const maxLag = Math.min(n - 1, Math.round(rate * 120));
  let prevC = 1, lagS = [];
  for (let s = 1; s <= maxLag; s = Math.max(s + 1, Math.round(s * 1.25))) lagS.push(s);
  for (const L of lagS) {
    const cs = [];
    for (let k = 0; k + L < n; k += Math.max(1, Math.ceil((n - L) / 60))) if (!title[k] && !title[k + L] && shotOf[k + L] === shotOf[k]) { const c = corr(qs[k], turns ? halve(back(k, L)) : qs[k + L]); if (c != null) cs.push(c); }
    if (cs.length < 3) { lifeCapped = true; break; }
    const c = cs.reduce((a, b) => a + b, 0) / cs.length;
    if (c < 0.5) { const prevL = lagS[lagS.indexOf(L) - 1] ?? 0; lifetime = (prevL + ((prevC - 0.5) / Math.max(1e-6, prevC - c)) * (L - prevL)) / rate; break; }
    prevC = c;
  }
  if (lifetime == null) lifeCapped = true;
  const longestShot = (() => {
    let best = 0, run = 0;
    for (let k = 0; k < n; k++) {
      if (title[k]) { run = 0; continue; }
      if (k > 0 && !title[k - 1] && shotOf[k] === shotOf[k - 1]) run++;
      else run = 1;
      best = Math.max(best, run);
    }
    return best / rate;
  })();

  const seenPlaces = [...places.values()].filter(e => e[1] >= Math.max(4, 0.2 * pairs.length));
  const stillShare = seenPlaces.length >= 20 ? seenPlaces.filter(e => e[0] >= 0.8 * e[1]).length / seenPlaces.length : null;
  const ownMed = quant(own, 0.5);
  // The decoded sample's height (the frames are pooled to half size). The
  // flow is read in 8-pixel blocks at half size, the outer ring left out, so
  // a strip under MIN_ROWS rows has one row of blocks or none and every
  // flow measure comes out as dashes (47v-6).
  const rows = F.length ? F[0].h * 2 : null;
  return {
    rows, tooShort: rows != null && rows < MIN_ROWS,
    noiseFloor,
    ownNoiseFloor,
    ...(ownGrainNote ? { ownGrainNote } : {}),
    pairs: pairs.length,
    matched: quant(pairs.map(p => p.matched), 0.5),
    speed: { med: quant(speeds, 0.5), p90: quant(speeds, 0.9) },
    own: { med: ownMed, p90: quant(own, 0.9) },
    whole: { med: quant(whole, 0.5), p90: quant(whole, 0.9) },
    wholeShare: quant(share, 0.5), stillShare,
    ...(turns ? { wholeShareLessTurn: quant(pairs.map(p => p.shareLess), 0.5) } : {}),
    camera: { med: quant(camSpeeds, 0.5), p90: quant(camSpeeds, 0.9), u: quant(camU, 0.5), v: quant(camV, 0.5) },
    cameraShare: quant(camShares, 0.5),
    fluid: { speed: quant(flSpeed, 0.5), horizontal: quant(flU, 0.5), vertical: quant(flV, 0.5) },
    curl: { med: quant(curl, 0.5), p10: quant(curl, 0.1), p90: quant(curl, 0.9) },
    div: { med: quant(div, 0.5), p10: quant(div, 0.1), p90: quant(div, 0.9) },
    vertical: quant(vert, 0.5),
    horizontal: quant(horiz, 0.5),
    carried: { med: quant(carr, 0.5), p10: quant(carr, 0.1), p90: quant(carr, 0.9), n: carr.length },
    turnover: scale != null && ownMed ? scale / ownMed : null,
    lifetime, lifeCapped, longestShot,
    spectrum: { med: quant(acc.spectra, 0.5), p10: quant(acc.spectra, 0.1), p90: quant(acc.spectra, 0.9) },
    // Centre as a share of the sample's width and height.
    turn: turn ? { omega: turn.omega, degPerSec: turn.omega * 180 / Math.PI, period: turn.period, x: turn.cx / F[0].w, y: turn.cy / F[0].h, share: turn.share, ratio: turn.ratio } : null,
    // The same turn as it goes, part by part (R-22): null with no turn at all,
    // one part over the clip for a steady one.
    turnRound: round, turnGround: !!ground,
    turns: turns ? turns.map(t => ({ from: from + t.from, to: from + t.to, degPerSec: t.omega / DEG, degFrom: t.omegaFrom / DEG, degTo: t.omegaTo / DEG, how: t.how, then: t.then, before: t.before, deg: t.deg, x: t.cx / F[0].w, y: t.cy / F[0].h, shot: t.shot })) : null,
  };
}

const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));

/**
 * Real shows (PLAN 47v-3). The measures above are proved on synthetic flows
 * (scripts/watchreadtest.mjs), where every pixel is texture and nothing but
 * the flow changes the picture. Real footage is not like that: film grain or
 * a camcorder's noise in the dark, the lamp's hot spot, a hand, superimposed
 * loops, the projector re-aimed. So the bands' words, written from the
 * synthetic cases, needed the numbers real performances read, beside them:
 * without those, a real show read "carried 0.19: … a digital effect rather
 * than transport", which is the measure misreading footage, not the footage
 * being digital.
 *
 * Each film here was watched with this tool at 10 samples a second and is
 * kept in the reference library (scripts/watchrefs.mjs) under its name, so
 * `--vs <name>` compares a take with it. The numbers are each film's
 * medians, copied from its design.json; a range below is the lowest and
 * highest of them, and physicsLines prints it beside each measure, with
 * "under" or "over" when a clip falls outside every real show.
 *
 * What they say, 2026-11-12: real shows read carried 0.13 to 0.23, low by
 * the synthetic bands' words, with p90s near 0.4: on real footage this
 * measure tells a transported plate from a crossfading one only well under
 * 0.1 or well over 0.4. (0.13 to 0.19 before the grain was taken out of the
 * change, 47v-5: the film's read rose from 0.187 to 0.229 and the bar's stayed
 * at 0.125 to 0.127, so grain was a small part of why they read low; the rest
 * is the lamp, the superimposed loops and the camera, which no noise floor
 * removes.) Lifetime spans 0.9 s (an edited film of the loops,
 * superimposed) to 5 s (one projector, one take, at a bar). Every one sits
 * in the spectrum's cascade band, −2.7 to −2.8.
 */
export const REAL_SHOWS = [
  { name: 'jls-liquid-loops-1969', what: 'the Joshua Light Show, Liquid Loops 1969: 35 mm film of the loops, edited, with dissolves and superimpositions; 10 min',
    own: 8.02, carried: 0.229, turnover: 1.51, lifetime: 0.91, spectrum: -2.69, wholeShare: 0.16 },
  { name: 'bar-the-dip-2016', what: 'a liquid light show on the wall behind a band at a bar (The Dip, Redding, 2016-08-08), one camera from the floor, cropped to the wall; 10 min of the set',
    own: 1.96, carried: 0.127, turnover: 2.43, lifetime: 4.98, spectrum: -2.79, wholeShare: 0.14 },
];

/** The lowest and highest real show for a measure (a key of REAL_SHOWS' rows). */
export function realRange(key) {
  const v = REAL_SHOWS.map(r => r[key]).filter(x => x != null && Number.isFinite(x));
  return v.length ? [Math.min(...v), Math.max(...v)] : null;
}

/** "; real shows a–b" for a measure, with "under" or "over" when x is outside them. */
export function realNote(key, x, d = 1) {
  const r = realRange(key);
  if (!r || x == null || !Number.isFinite(x)) return '';
  const where = x < r[0] ? ', under every real show' : x > r[1] ? ', over every real show' : '';
  return ` (real shows ${f(r[0], d)} to ${f(r[1], d)}${where})`;
}
const band = (x, cuts) => { if (x == null || !Number.isFinite(x)) return ''; for (const [lim, w] of cuts) if (x < lim) return w; return cuts.at(-1)[1]; };

/** The physics section of summary.md. */
export function physicsLines(p) {
  const P = physicsWeights(), B = P.words;
  const own = p.own.med;
  const pace = band(own, cutsOf(B.own, ['nearly still', 'slow, viscous drift', 'flowing', 'brisk', 'fast, churning']));
  const curl = p.curl.med;
  // Rotation period of a solid turn: curl = 2Ω.
  const period = curl && Math.abs(curl) > P.curlMin ? (4 * Math.PI) / Math.abs(curl) : null;
  // The structure read's motion layers (watchdepth.mjs) say when the curl is
  // a camera glide's parallax: near and far moving at two speeds leave a
  // shear in this one affine fit, half of which is rotation by arithmetic.
  const glide = /^glide/.test(p.motionKind ?? '');
  const turn = glide ? 'no turn: the curl is a camera glide\'s parallax (see motion layers)' : period != null && period < P.turnPeriodMax ? `turning ${curl < 0 ? 'anticlockwise' : 'clockwise'} on screen, about one turn in ${f(period, 0)} s` : 'no steady turn';
  const dv = p.div.med;
  const spread = band(dv, cutsOf(B.div, ['drawing in (converging)', 'neither spreading nor drawing in', 'spreading out (diverging), as from a pour or a press']));
  const car = p.carried.med;
  // The words are the synthetic cases'; the real-show range printed beside
  // the number says where performances fall (they read low: REAL_SHOWS).
  const carriedWord = band(car, cutsOf(B.carried, ['the picture changes in place more than it moves (fading, light changes, dissolves, or diffusion outrunning flow)', 'part carried, part changing in place', 'mostly carried by the flow', 'carried: the material is transported']));
  const sl = p.spectrum.med;
  const spec = band(sl, cutsOf(B.spectrum, ['steep: smooth blobs and soft edges, little fine detail (defocus, or a coarse grid)', 'a cascade: detail at every scale, falling off like stirred turbulence', 'shallow: fine filaments and sharp detail all the way down, as a slowly diffusing dye stretched by flow']));
  const vert = p.vertical;
  const drift = vert == null || Math.abs(vert) < P.driftMin ? 'no steady drift up or down' : vert > 0 ? `drifting down (${f(vert, 1)}% of the width a second): falling, pouring or a plate tilted down` : `drifting up (${f(-vert, 1)}% a second): rising, as warm wax or bubbles`;
  const turnover = p.turnover;
  const lifeLine = `- **lifetime**: ${p.lifetime != null ? `a picture stays like itself for about ${f(p.lifetime, 1)} s (correlation with itself falls to a half)${realNote('lifetime', p.lifetime)}` : `longer than the clip shows (longest shot ${f(p.longestShot, 0)} s)`}`;
  const specLine = p.spectrum?.reliable === false
    ? '- **spectrum**: unreliable (compression)'
    : `- **spectrum**: slope ${f(sl, 2)} (${f(p.spectrum.p10, 2)} to ${f(p.spectrum.p90, 2)})${realNote('spectrum', sl, 2)} of power per wavenumber band: ${spec}`;
  // A strip too short to hold two rows of flow blocks reads nothing of the
  // flow: say so, in place of lines of dashes that look like a read that
  // found nothing moving. Lifetime and spectrum do not need the blocks.
  if (p.tooShort) return [
    '## Physics',
    '',
    `**The flow read needs a taller crop.** The decoded sample is ${p.rows} rows high (320 wide), under the ${MIN_ROWS} the flow's 8-pixel blocks need, so speed, whole-field motion, rotation, spreading, carried, turnover and drift are not read (they would only be dashes). Use a crop at least a fifth as tall as it is wide (\`--crop x,y,w,h\`), such as the projection itself, not a strip of it.`,
    '',
    lifeLine,
    specLine,
  ];
  return [
    '## Physics',
    '',
    `From ${p.pairs} sample pairs; speeds in % of the frame's width a second (×0.25 for cm/s on an overhead projector's 25 cm stage). Definitions: \`scripts/watchphysics.mjs\`.`,
    '',
    `- **flow**: the fluid's own speed (whole-field motion taken out) median ${f(own, 1)}${p.ownNoiseFloor > 0 ? ` (grain, about ${f(p.ownNoiseFloor, 1)}%/s of it, taken out)` : p.ownGrainNote === 'uncertain' ? ' (grain may be part of this)' : ''}${realNote('own', own)}, 90th ${f(p.own.p90, 1)}: ${pace}. Block speeds median ${f(p.speed.med, 1)}, 90th ${f(p.speed.p90, 1)}; ${f((p.matched ?? 0) * 100, 0)}% of textured blocks matched`,
    `- **whole-field motion** (camera, or the dish slid, turned or zoomed): median ${f(p.whole.med, 1)}, and it explains ${f((p.wholeShare ?? 0) * 100, 0)}% of the motion${p.cameraShare != null ? ` (camera pan ${f(p.cameraShare * 100, 0)}%)` : ''}`,
    p.turn
      ? `- **rotation**: ${turnSubject(p)} ${turnWords(p)} (${f(Math.abs(p.turn.degPerSec), 0)}° a second) about ${f(p.turn.x * 100, 0)}% across, ${f(p.turn.y * 100, 0)}% down: ${turnedBy(p)}, not the fluid's flow. The flow, carried, turnover and lifetime here are read with the turn taken out; curl median ${f(curl, 3)}/s (${f(p.curl.p10, 3)} to ${f(p.curl.p90, 3)}) with it`
      : p.turns
      ? `- **rotation**: ${turnSubject(p)} ${turnWords(p)}: ${turnedBy(p)}, not the fluid's flow. The flow, carried, turnover and lifetime here are read with the turn taken out, part by part; curl median ${f(curl, 3)}/s (${f(p.curl.p10, 3)} to ${f(p.curl.p90, 3)}) with it`
      : `- **rotation**: curl median ${f(curl, 3)}/s (${f(p.curl.p10, 3)} to ${f(p.curl.p90, 3)}): ${turn}`,
    `- **spreading**: divergence median ${f(dv, 3)}/s (${f(p.div.p10, 3)} to ${f(p.div.p90, 3)}): ${spread}`,
    `- **carried**: ${f(car, 2)} (${f(p.carried.p10, 2)} to ${f(p.carried.p90, 2)}, over ${p.carried.n} changing pairs)${realNote('carried', car, 2)} of the change from one sample to the next (the grain, about ${f(p.noiseFloor, 1)} grey levels of it, taken out) is the flow moving material: ${carriedWord}`,
    `- **turnover**: ${turnover != null ? `${f(turnover, 1)} s for the flow to carry a form across its own size${realNote('turnover', turnover)}` : '–'}${turnover != null ? `, ${band(turnover, cutsOf(B.turnover, ['churning', 'lively', 'unhurried', 'stately, viscous']))}` : ''}`,
    lifeLine,
    specLine,
    `- **drift**: ${drift}`,
  ];
}

/**
 * An own flow speed for a ratio: held at the read's own floor (47x-17).
 *
 * A picture that only slides has no flow of its own, yet the read never says
 * 0: the block match rounds, the codec smears, and what is left reads as a
 * little flow. Stills of the good take and an animated film slid at 1 to 5%
 * of the width a second, H.264 at two qualities, read 0.06 to 0.25. As a
 * ratio, 0.06 against 0.25 is four times faster, over three steps, between
 * two takes in which nothing flowed. So speeds under the floor compare as the
 * floor: two under it hold, and one over it is that much over the least the
 * read can tell from none. Turnover is a form's size over this speed, so it
 * takes the same floor (`turnoverHeld`). The numbers printed stay as measured.
 * On grainy clips the own-flow read now takes uncorrelated matching noise out
 * (R-384), so the floor holds clean clips' small residual motion.
 */
export function ownHeld(own) { return own == null || !Number.isFinite(own) ? own : Math.max(own, physicsWeights().ownFloor); }
export function turnoverHeld(turnover, own) { return turnover == null || !(own > 0) ? turnover : (turnover * own) / ownHeld(own); }

/** Structured physics gaps between `ref` and `cur`, biggest first. */
export function physicsGaps(ref, cur) {
  const rows = [], P = physicsWeights();
  const skipped = [];
  const add = (key, label, a, b, kind, words, reliable = true, held = x => x) => {
    if (!reliable) { skipped.push(label); return; }
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return;
    let size, say;
    if (kind === 'ratio') {
      const ha = held(a, ref), hb = held(b, cur);
      if (ha <= 0 || hb <= 0) return;
      size = Math.abs(Math.log(hb / ha)) / Math.log(P.ratioStep);
      const mul = a > 0 && b > 0 ? `${f(b > a ? b / a : a / b, 1)}× ${b > a ? words[0] : words[1]}`
        : a === b ? 'both at the floor' : `at least ${f(b > a ? hb / ha : ha / hb, 1)}× ${b > a ? words[0] : words[1]}`;
      say = `${label}: cur ${f(b, 2)} against ${f(a, 2)}, ${mul}`;
    } else {
      size = Math.abs(b - a) / P.steps[key];
      say = `${label}: cur ${f(b, 2)} against ${f(a, 2)}, ${b > a ? words[0] : words[1]}`;
    }
    rows.push({ key, label, ref: a, cur: b, size, direction: b < a ? 'raise' : 'lower', words, say });
  };
  add('own', 'own flow speed (% width/s)', ref.own?.med, cur.own?.med, 'ratio', ['faster', 'slower'], true, ownHeld);
  add('carried', 'carried share', ref.carried?.med, cur.carried?.med, 0.15, ['more transported', 'more changing in place']);
  add('turnover', 'turnover (s)', ref.turnover, cur.turnover, 'ratio', ['more stately', 'more churning'], true, (x, p) => turnoverHeld(x, p.own?.med));
  add('lifetime', 'lifetime (s)', ref.lifetime, cur.lifetime, 'ratio', ['longer-lived forms', 'shorter-lived forms']);
  add('spectrum', 'spectrum slope', ref.spectrum?.med, cur.spectrum?.med, 0.4, ['more fine detail', 'smoother, less fine detail'], ref.spectrum?.reliable !== false && cur.spectrum?.reliable !== false);
  add('wholeShare', 'whole-field share', ref.wholeShare, cur.wholeShare, 0.2, ['more of the motion is the whole picture', 'more of the motion is the fluid\'s own']);
  add('curl', 'curl (1/s)', ref.curl?.med, cur.curl?.med, 0.05, ['turning more clockwise', 'turning more anticlockwise']);
  rows.sort((u, v) => v.size - u.size);
  return { rows, skipped };
}

/** Physics gaps against a reference, biggest first, in the design read's style. */
export function comparePhysics(ref, cur, refName = 'the reference', curName = 'this') {
  const { rows, skipped } = physicsGaps(ref, cur);
  return [
    `## Physics against ${refName}`,
    '',
    ...rows.map(r => `- (${f(r.size, 1)}) ${r.say.replace(': cur ', `: ${curName} `)}`),
    ...(skipped.length ? [`- skipped (unreliable due to compression): ${skipped.join(', ')}`] : []),
  ];
}

// ─── techniques: what the page says, and guesses from the footage ───────────

/**
 * Technique words to look for in a video's page (title, description, tags,
 * chapters): what the maker says they used. Each group is a family of
 * technique the plate either models or could; a hit is a lead to follow (the
 * skill says to open the links the description gives), not a fact about
 * every frame.
 */
const TECHNIQUE_WORDS = [
  ['liquid light rig', /overhead projector|\bOHP\b|clock ?(face|glass)|watch ?glass|petri|pyrex|\bdish(es)?\b|color ?wheel|colou?r wheel|light ?show/i],
  // Not a bare "oil", "ink" or "magnet": a cooking video's olive oil, a
  // ballpoint's ink and a fridge magnet are not the technique (the check
  // skeptic's counter-example, 2026-11-12).
  ['oils and water', /mineral oil|baby oil|glycerin|glycerol|vegetable oil|castor oil|silicone oil|oil and water|oil dyes?|oil colou?rs?|oil-based|immiscib/i],
  ['dyes and inks', /food colou?r|\bdyes?\b|\binks?\b(?! ?(pen|jet|cartridge))|alcohol ink|india ink|watercolou?r|acrylic|paint pour|fluid art/i],
  ['surface tension', /dish ?soap|detergent|surfactant|marangoni|milk|soap film|bubbles?/i],
  ['heat and convection', /\bheat\b|lava|convection|hot plate|candle|warm/i],
  ['magnetism', /ferrofluid|neodymium|electromagnet|magnetic (field|fluid)/i],
  ['optics and lighting', /\bUV\b|black ?light|fluoresc|macro|polari[sz]|schlieren|shadowgraph|caustic|refract|prism|dichroic|kaleidoscope|mirror/i],
  ['camera speed', /slow[ -]?mo|high[ -]?speed camera|phantom|time[ -]?lapse|\d{3,4} ?fps|reversed footage|played backwards/i],
  ['digital', /after effects|touchdesigner|houdini|blender|cinema ?4d|\bC4D\b|unreal|shader|glsl|notch|resolume|\bVJ\b|generative|simulation|\bCGI\b|\bAI\b|stable diffusion|runway/i],
];

export function scanTechniques(info) {
  if (!info) return [];
  const text = [info.title, info.descriptionFull ?? info.description, ...(info.tags ?? []), ...(info.chapters ?? []).map(c => c.title)].filter(Boolean).join(' \n ');
  const hits = [];
  for (const [family, re] of TECHNIQUE_WORDS) {
    const g = new RegExp(re.source, 'gi'), seen = new Set();
    for (const m of text.matchAll(g)) seen.add(m[0].toLowerCase());
    if (seen.size) hits.push({ family, words: [...seen].slice(0, 8) });
  }
  return hits;
}

/**
 * Guesses at how the footage was made, each from measurements that point at
 * it, in the order of how strongly they point. A guess names its evidence so
 * it can be checked against the stills and the page; it is the start of the
 * physics read, not the end.
 */
export function guessTechniques(d, p, cutsPerMin = 0) {
  const g = [];
  const med = (o, k) => o?.[k]?.med ?? null;
  const own = p?.own?.med, curl = p?.curl?.med, div = p?.div?.med, car = p?.carried?.med, sl = p?.spectrum?.med;
  const period = curl && Math.abs(curl) > 0.01 ? (4 * Math.PI) / Math.abs(curl) : null;
  const say = (w, text, why) => g.push({ w, text, why });
  const T = physicsWeights().techniques;
  if (p?.wholeShare > T.turnWhole && period != null && period < T.turnPeriod) say(3, 'the glass or dish is turned (or the camera rotates)', `whole-field motion explains ${(p.wholeShare * 100).toFixed(0)}% of the motion, one turn in ${period.toFixed(0)} s`);
  else if (p?.wholeShare > T.panWhole && p?.whole?.med > T.panSpeed) say(2.5, 'the camera pans or the plate is slid: the picture moves as one', `whole-field share ${(p.wholeShare * 100).toFixed(0)}%, ${p.whole.med.toFixed(1)}% of the width a second`);
  if (div != null && div > T.spread) say(2, 'pours or presses: material spreading out from where it is added', `divergence ${div.toFixed(3)}/s`);
  // Real shows read carried 0.13 to 0.23 (REAL_SHOWS): noise, the lamp and
  // superimposition pull it down. So only a clip under every real show is
  // guessed to change in place rather than flow; the old bar, 0.3, called
  // both real films digital.
  const realLow = realRange('carried')?.[0] ?? 0.3;
  if (car != null && car < realLow) say(2.5, 'the picture changes in place more than it flows, more than any real show: crossfades between layers, a colour wheel or lights cycling, dye diffusing, or a digital effect rather than transport', `carried ${car.toFixed(2)}, under the real shows' ${realLow.toFixed(2)}`);
  if (p?.vertical != null && p.vertical > T.gravity) say(1.5, 'gravity: pouring, dripping, or a plate tilted toward the bottom of the frame', `drift down ${p.vertical.toFixed(1)}% of the width a second`);
  if (p?.vertical != null && p.vertical < -T.gravity) say(1.5, 'buoyancy: warm wax or oil rising, or bubbles', `drift up ${(-p.vertical).toFixed(1)}% of the width a second`);
  if (own != null && own < T.viscousOwn && (p.lifetime ?? Infinity) > T.viscousLife) say(2, 'viscous oils (mineral oil, glycerin) moved gently, by slow heat or tilting; or footage slowed down', `own flow ${own.toFixed(2)}% a second, a picture lives ${p.lifetime != null ? `${p.lifetime.toFixed(0)} s` : 'longer than the shot'}`);
  if (own != null && own > T.fastOwn) say(1.5, 'thin, fast liquids (water-based dyes, alcohol inks) stirred or blown; or time-lapse', `own flow ${own.toFixed(1)}% a second`);
  const el = med(d, 'elongation'), coh = med(d, 'coherence'), forms = med(d, 'forms');
  if (el != null && el < T.filamentEl && coh != null && coh > T.filamentCoh) say(2, 'dye stretched into filaments by shear: stirring, tilting or a drawn tool through layered liquids', `elongation ${el.toFixed(2)}, flow-line coherence ${coh.toFixed(2)}`);
  if (el != null && el > T.cellsEl && forms != null && forms >= T.cellsForms) say(2, 'cells and droplets: immiscible oil and water broken into drops, or bubbles', `${forms.toFixed(0)} forms a frame, elongation ${el.toFixed(2)}`);
  if (Math.max(med(d, 'mirror') ?? -1, med(d, 'halfTurn') ?? -1) > T.mirror) say(2.5, 'a kaleidoscope or mirror (optical, or a digital mirror effect)', `mirror ${f(med(d, 'mirror'), 2)}, half-turn ${f(med(d, 'halfTurn'), 2)}`);
  const ew = med(d, 'edgeWidth');
  if (ew != null && ew > T.softEdge) say(1.5, 'soft focus: a projection out of focus, a soft lens, or a coarse simulation scaled up', `edge width ${ew.toFixed(1)}% of the width${sl != null ? `, spectrum ${sl.toFixed(2)}` : ''}`);
  if (ew != null && ew < T.sharpEdge && sl != null && sl > T.sharpSlope) say(1.5, 'sharp, in-focus macro or a high-resolution render: detail all the way down', `edge width ${ew.toFixed(2)}%, spectrum ${sl.toFixed(2)}`);
  const dark = med(d, 'p5'), M = med(d, 'colourfulness');
  if (dark != null && dark < T.darkP5 && M != null && M > T.darkColour) say(1, 'saturated colour on a dark ground: dyes lit by transmitted light (a projector) or fluorescing under UV', `5th percentile luminance ${dark.toFixed(2)}, colourfulness ${M.toFixed(0)}`);
  if (cutsPerMin > T.montageCuts) say(1, 'an edited montage: many shots, not one continuous performance', `${cutsPerMin.toFixed(1)} cuts a minute`);
  return g.sort((a, b) => b.w - a.w);
}

export function techniqueLines(info, d, p, cutsPerMin) {
  const hits = scanTechniques(info);
  const guesses = guessTechniques(d, p, cutsPerMin);
  const links = info?.links ?? [];
  return [
    '## Techniques',
    '',
    hits.length ? 'What the page says (title, description, tags, chapters):' : (info ? 'The page names no technique words.' : 'No page: a local file. Ask where it came from, or read the techniques off the stills.'),
    ...hits.map(h => `- ${h.family}: ${h.words.join(', ')}`),
    ...(info?.chapters?.length ? [`- chapters: ${info.chapters.slice(0, 12).map(c => `${Math.floor(c.start / 60)}:${String(Math.floor(c.start % 60)).padStart(2, '0')} ${c.title}`).join('; ')}`] : []),
    ...(links.length ? ['', 'Links in the description to read for the maker\'s own account (gear lists, tutorials, the artist\'s site):', ...links.slice(0, 10).map(u => `- ${u}`)] : []),
    '',
    guesses.length ? 'Guessed from the footage (strongest first; check each against the stills):' : 'Nothing in the measurements points at a technique strongly enough to guess.',
    ...guesses.map(x => `- ${x.text} (${x.why})`),
  ];
}
