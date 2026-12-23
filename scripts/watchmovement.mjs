/**
 * The movement read: how the liquid moves, whether the camera or the liquid is
 * doing it, and how often something new appears (PLAN R-300).
 *
 * Why. In the first round of blind duels (watchduel.mjs, 2026-12-22) movement
 * was the reason given for every one of the nine picks a real light show took
 * from ours, and nothing here could say what about it. The physics read has a
 * speed, a turn and a spread, each one median over the whole clip; two clips
 * with the same median can be a plate sliding under a lens and a plate boiling.
 * A model shown the losing clips kept saying the same thing in words: one
 * composition, hardly changing, nothing new ever arriving. So, three questions.
 *
 * 1. How does the liquid flow? On the fields the physics read has already
 *    matched (`onField`, one second apart), less the camera:
 *      speed      median and 90th percentile over the frame's blocks, % of the
 *                 width a second
 *      alive      the share of the whole frame seen to move: a black border is
 *                 not alive, nor is what could not be followed
 *      followed   the share of the frame whose motion could be followed at all.
 *                 A quick boil or a pumping lamp cannot be, and then the rest
 *                 of this list describes only what was slow enough to see.
 *      swirl      the turning part of the field's own gradients, as a share of
 *                 all of them (turning, spreading and stretching). A vortex is
 *                 1, a sliding shear 0.5, a pure stretch 0, and grain about
 *                 0.25, which is therefore the floor and not zero.
 *      oneWay     1 when every part goes the same way, near 0 when they go all
 *                 ways: a river against a boil
 *      steady     how like itself the field is two seconds later (a cosine):
 *                 1 a standing current, 0 a flow that keeps changing its mind
 *      breath     how far the speed itself rises and falls, in doublings,
 *                 between its 10th and 90th percentile. Even motion is 0.
 *
 * 2. Camera or liquid? A camera moves every block by one rule (slide, grow,
 *    turn: camera's similarityFit); liquid does not. The camera is given the
 *    motion only when most of the blocks obey that rule (`rigid`), because a
 *    wide current across half the frame also has a best fit, and taking it out
 *    would credit the liquid's best moment to a tripod. What it cannot tell:
 *    a whole plate sliding, or a dish turned by hand, is one rigid motion on
 *    film and reads as a glide. The line says "the whole picture".
 *
 * 3. How often does something new appear? The frame is kept as a coarse grid
 *    of colour and roughness. A cell is new when nothing like it was near it
 *    at any time in the ten seconds before the last two. Both ends matter: the
 *    last two seconds are left out so a bloom that takes a second to open is
 *    not explained by its own first frame, and ten back, not one, so a swirl
 *    coming round again is not news. "Near", because material that has only
 *    moved is not new. Brightness is taken against the frame's own, so a lamp
 *    pumping is not an arrival. An arrival is a moment when enough of the
 *    frame is new at once; those that come with a cut are counted apart, since
 *    an edited film gets its new things for nothing.
 */
import { similarityFit } from './watchcamera.mjs';
import { handRead, handClause } from './watchhand.mjs';
import { esc } from './watchreport.mjs';
import { kindsLine, kindsRead } from './watchkinds.mjs';
import { defineWeights } from './watchweights.mjs';

export const movementWeights = defineWeights('movement', {
  followMin: 0.3, moving: 0.5, rigid: 0.6, glideMin: 1, near: 0.2,
  steadySec: 2, words: { speed: [0.5, 2, 6, 15], alive: [0.15, 0.4, 0.75], swirl: 0.35, oneWay: 0.6, steady: [0.35, 0.7], breath: [0.5, 1.2] },
  arrive: { cols: 24, everySec: 0.5, skipSec: 2, backSec: 10, reach: 0.15, differ: 0.1, share: 0.04, gapSec: 1.5 },
}, 'the movement read: camera against liquid, how the liquid flows, arrivals (watchmovement.mjs)');

const quant = (a, p) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))] : null; };
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/** A running read: the coarse grids by sample, the fields a second apart, and the camera read's a quarter second apart. */
export function movementAcc() { return { grids: [], fields: [], quick: [] }; }

/** Keep one sample (RGB24) as a grid of mean colour and roughness (the spread of brightness inside the cell). */
export function movementFrame(px, W, H, acc, { mask = null, cols = movementWeights().arrive.cols } = {}) {
  const rows = Math.max(1, Math.round((H / W) * cols)), n = cols * rows;
  const s = new Float64Array(n * 5), c = new Uint32Array(n);
  for (let y = 0; y < H; y++) {
    const j = Math.min(rows - 1, Math.floor((y * rows) / H)) * cols;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (mask?.[p]) continue;
      const i = j + Math.min(cols - 1, Math.floor((x * cols) / W)), q = p * 3;
      const r = px[q] / 255, g = px[q + 1] / 255, b = px[q + 2] / 255, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      s[i * 5] += r; s[i * 5 + 1] += g; s[i * 5 + 2] += b; s[i * 5 + 3] += Y; s[i * 5 + 4] += Y * Y; c[i]++;
    }
  }
  const d = new Float32Array(n * 4);
  let lum = 0, live = 0;
  for (let i = 0; i < n; i++) {
    if (!c[i]) { d[i * 4] = NaN; continue; }
    const m = s[i * 5 + 3] / c[i];
    for (let k = 0; k < 3; k++) d[i * 4 + k] = s[i * 5 + k] / c[i];
    d[i * 4 + 3] = Math.sqrt(Math.max(0, s[i * 5 + 4] / c[i] - m * m));
    lum += m; live++;
  }
  acc.grids.push({ cols, rows, d, lum: live ? lum / live : 0 });
}

/**
 * The vectors that agree with their neighbours. Block matching always answers,
 * and on a lamp that flickers or a boil too quick to follow the answers are
 * the nearest lookalike anywhere in reach: a real show pulsing in place read
 * quick parts of 80% of the width a second, which nothing on the screen did.
 * This is the test particle velocimetry uses for the same fault (the
 * normalised median test, Westerweel and Scarano 2005): a vector is dropped
 * when it lies further from the median of its eight neighbours than twice their
 * own spread about it. `EPS`, a tenth of a pixel of match error over the
 * second, keeps a still field from throwing out its own grain. Where every
 * neighbour is wrong too the median says nothing, so a second test: neighbours
 * that differ among themselves by over half a block between the two frames, and by over half
 * of what they agree on, are no flow a block could have been followed through
 * (it would have been torn apart). With the first test alone 135 of 162
 * vectors drawn at random were believed.
 */
const EPS = 0.12;
// Whole blocks counted from the first vector: positions sit on a grid whose
// offset depends on the picture's shape, and rounding them from zero split a
// row in two where the offset fell on a half.
function byBlock(vs, step) {
  const o = vs[0], ij = v => [Math.round((v.x - o.x) / step), Math.round((v.y - o.y) / step)], key = (i, j) => i * 4096 + j;
  return { key, ij, at: new Map(vs.map(v => [key(...ij(v)), v])) };
}
export function believable(vs, step, dt = 1) {
  const { key, at, ij } = byBlock(vs, step);
  const med = a => { a.sort((x, y) => x - y); return a.length % 2 ? a[a.length >> 1] : (a[(a.length >> 1) - 1] + a[a.length >> 1]) / 2; };
  return vs.filter(v => {
    const [i, j] = ij(v), near = [];
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) if (p || q) { const o = at.get(key(i + p, j + q)); if (o) near.push(o); }
    if (near.length < 3) return false;
    const mu = med(near.map(o => o.u)), mw = med(near.map(o => o.w)), r = med(near.map(o => Math.hypot(o.u - mu, o.w - mw)));
    if (r > Math.max(step / 2 / dt, Math.hypot(mu, mw) / 2)) return false;
    return Math.hypot(v.u - mu, v.w - mw) <= 2 * (r + EPS / dt);
  });
}

/**
 * One field split into the camera's part and the liquid's. `vs` as
 * physicsSummary gives them: x, y in % of the width from the top left, u, w in
 * % of the width a second. `blocks` is how many the frame has, followed or not.
 */
export function splitField(all, { blocks, aspect, step, dt = 1 }, w = movementWeights()) {
  const vs = believable(all, step, dt);
  const c = vs.map(v => ({ ...v, x: v.x - 50, y: v.y - 50 * aspect })), fit = similarityFit(c);
  const at = v => (fit ? [fit.tx + fit.s * v.x - fit.r * v.y, fit.ty + fit.r * v.x + fit.s * v.y] : [0, 0]);
  let glide = 0, rigid = null;
  if (fit) {
    glide = Math.sqrt(mean(c.map(v => { const [a, b] = at(v); return a * a + b * b; })));
    const tol = Math.max(0.35 / dt, w.near * glide);
    rigid = c.filter(v => { const [a, b] = at(v); return Math.hypot(v.u - a, v.w - b) <= tol; }).length / c.length;
  }
  const isCamera = glide >= w.glideMin && rigid >= w.rigid;
  const own = c.map(v => { const [a, b] = isCamera ? at(v) : [0, 0]; return { x: v.x, y: v.y, u: v.u - a, w: v.w - b }; });
  const sp = own.map(v => Math.hypot(v.u, v.w));
  let su = 0, sw = 0, sum = 0;
  own.forEach((v, i) => { su += v.u; sw += v.w; sum += sp[i]; });
  return { glide: isCamera ? glide : 0, rigid, fit: isCamera ? fit : null, dt, own, speed: quant(sp, 0.5) ?? 0, fast: quant(sp, 0.9) ?? 0, alive: sp.filter(x => x >= w.moving).length / Math.max(1, blocks),
    oneWay: sum > 0 ? Math.hypot(su, sw) / sum : null, followed: vs.length / Math.max(1, blocks) };
}

/** The turning share of a field's gradients, over blocks whose four neighbours were all followed. `step` is a block's size in % of the width. */
export function swirlShare(own, step) {
  const { key, at, ij } = byBlock(own, step);
  let curl = 0, all = 0, n = 0;
  for (const v of own) {
    const [i, j] = ij(v), l = at.get(key(i - 1, j)), r = at.get(key(i + 1, j)), t = at.get(key(i, j - 1)), b = at.get(key(i, j + 1));
    if (!l || !r || !t || !b) continue;
    const ux = r.u - l.u, uy = b.u - t.u, vx = r.w - l.w, vy = b.w - t.w;
    curl += (vx - uy) ** 2; all += (vx - uy) ** 2 + (ux + vy) ** 2 + (ux - vy) ** 2 + (vx + uy) ** 2; n++;
  }
  return n >= 6 && all > 0 ? { share: curl / all, n } : null;
}

/** How alike two fields are: the cosine over the blocks both have. */
function alike(a, b) {
  const at = new Map(b.map(v => [`${v.x.toFixed(1)},${v.y.toFixed(1)}`, v]));
  let ab = 0, aa = 0, bb = 0, n = 0;
  for (const v of a) { const o = at.get(`${v.x.toFixed(1)},${v.y.toFixed(1)}`); if (!o) continue; ab += v.u * o.u + v.w * o.w; aa += v.u ** 2 + v.w ** 2; bb += o.u ** 2 + o.w ** 2; n++; }
  return n >= 6 && aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : null;
}

/**
 * Arrivals over the kept grids. Returns the share of the frame that is new at
 * each step looked at, and the moments when enough of it is at once.
 */
export function arrivals(grids, { rate, cut = [], skip = [], from = 0 }, a = movementWeights().arrive) {
  const n = grids.length, step = Math.max(1, Math.round(rate * a.everySec)), lead = Math.max(1, Math.round(rate * a.skipSec)), back = Math.round(rate * a.backSec);
  // A look back shorter than half the memory calls old things new: the first seconds are not judged.
  const start = lead + Math.ceil(back / 2), share = [];
  if (n <= start + step) return null;
  const { cols, rows } = grids[0], R = Math.max(1, Math.round(a.reach * cols));
  // Each frame against its own light, half way: a lamp's pump is taken out, a scene that is truly darker still differs.
  const gain = grids.map(g => 1 / Math.sqrt(Math.max(0.05, g.lum) / 0.35)), D2 = a.differ * a.differ;
  for (let k = start; k < n; k += step) {
    if (skip[k]) { share.push({ k, t: from + k / rate, v: 0 }); continue; }
    const past = []; for (let j = k - lead; j >= Math.max(0, k - lead - back); j -= step) if (!skip[j]) past.push(j);
    let fresh = 0, seen = 0;
    const g = grids[k].d, gk = gain[k];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const p = (y * cols + x) * 4;
      if (Number.isNaN(g[p])) continue;
      seen++;
      let known = false;
      for (const j of past) {
        const h = grids[j].d, gj = gain[j];
        for (let yy = Math.max(0, y - R); yy <= Math.min(rows - 1, y + R) && !known; yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(cols - 1, x + R); xx++) {
          const q = (yy * cols + xx) * 4;
          const d = (g[p] * gk - h[q] * gj) ** 2 + (g[p + 1] * gk - h[q + 1] * gj) ** 2 + (g[p + 2] * gk - h[q + 2] * gj) ** 2 + (g[p + 3] * gk - h[q + 3] * gj) ** 2;
          if (d < D2) { known = true; break; }
        }
        if (known) break;
      }
      if (!known) fresh++;
    }
    share.push({ k, t: from + k / rate, v: seen ? fresh / seen : 0 });
  }
  const events = [];
  let run = null;
  for (const s of share) {
    if (s.v >= a.share) {
      if (run && s.t - run.to <= a.gapSec) { run.to = s.t; run.lastK = s.k; if (s.v > run.size) { run.size = s.v; run.at = s.t; } }
      else { run = { from: s.t, to: s.t, at: s.t, size: s.v, k: s.k, lastK: s.k }; events.push(run); }
    }
  }
  // A cut's new scene stays new until it is old enough to be remembered, so the cut can be up to that far before the first look that sees it.
  for (const e of events) { e.cut = false; for (let k = Math.max(0, e.k - step); k <= e.lastK; k++) if (cut[k]) e.cut = true; }
  // How fresh the picture is where no cut can be the reason: none inside the seconds a cut's scene takes to be remembered.
  const uncut = share.filter(s => { for (let k = Math.max(1, s.k - lead - step); k <= s.k; k++) if (cut[k]) return false; return true; });
  const span = (n - start) / rate, own = events.filter(e => !e.cut);
  return { perMin: (own.length * 60) / span, withCuts: events.length - own.length, fresh: mean(share.map(s => s.v)), freshUncut: uncut.length >= 4 ? mean(uncut.map(s => s.v)) : null, looked: span, longestWait: longest(events, from + start / rate, from + n / rate),
    events: events.map(({ k, lastK, ...e }) => e), share };
}
const longest = (events, from, to) => { let at = from, best = 0; for (const e of events) { best = Math.max(best, e.from - at); at = Math.max(at, e.to); } return Math.max(best, to - at); };

/** The read. `acc.fields` is `[{ k, vs }]`; `cut[k]` sample k starts a shot, `skip[k]` a title or a freeze. */
export function movementRead(acc, { rate, W, H, cut = [], skip = [], from = 0, what = 'the liquid', frames = null, mask = null }, w = movementWeights()) {
  const hw = W >> 1, hh = H >> 1, nx = Math.floor(hw / 8) - 2, ny = Math.floor(hh / 8) - 2, blocks = Math.max(1, nx * ny), step = 800 / hw, aspect = H / W;
  // Over a second a quick flow leaves the search or tears its blocks apart, over a
  // quarter it can be followed; a slow one needs the second, or the codec's
  // grain is as large as its step. So the second, unless too little of the frame
  // held together over it and the quarter second nearest it shows more.
  const quick = acc.quick ?? [], G = { blocks, aspect, step };
  let q = 0;
  const F = acc.fields.filter(f => !skip[f.k]).map(f => {
    const long = splitField(f.vs, G, w), at = { k: f.k, t: from + f.k / rate };
    if (long.followed >= w.followMin || !quick.length) return { ...at, ...long };
    while (q + 1 < quick.length && quick[q + 1].k <= f.k) q++;
    if (Math.abs(quick[q].k - f.k) > rate / 2) return { ...at, ...long };
    const short = splitField(quick[q].vs, { ...G, dt: quick[q].dt }, w);
    return { ...at, ...(short.followed > long.followed ? short : long) };
  });
  const a = acc.grids.length ? arrivals(acc.grids, { rate, cut, skip, from }, w.arrive) : null;
  if (F.length < 3) return a ? { liquid: null, camera: null, arrivals: a, what, lines: movementLines({ liquid: null, camera: null, arrivals: a, what }, w) } : null;
  // On a long clip the fields are a stride apart, so "two seconds on" is the nearest field to it.
  const stride = Math.max(1, F[1].k - F[0].k), lag = Math.max(1, Math.round((rate * w.steadySec) / stride)) * stride;
  const byK = new Map(F.map(f => [f.k, f])), steady = [], swirl = [];
  const shot = []; { let s = 0; for (let k = 0; k < acc.grids.length || k <= F.at(-1).k + lag; k++) { if (cut[k]) s++; shot.push(s); } }
  for (const f of F) {
    // Swirl and steadiness are of a flow; a plate standing still has neither, only grain.
    if (f.speed < w.moving && f.fast < 2 * w.moving) continue;
    const s = swirlShare(f.own, step); if (s) swirl.push(s.share);
    const o = byK.get(f.k + lag); if (o && shot[f.k] === shot[f.k + lag]) { const c = alike(f.own, o.own); if (c != null) steady.push(c); }
  }
  const sp = F.map(f => Math.log2(f.speed + 0.25)), half = Math.max(1, Math.round(1 / Math.max(1e-6, F[1].t - F[0].t) / 2));
  const soft = sp.map((_, i) => mean(sp.slice(Math.max(0, i - half), i + half + 1)));
  const gliding = F.filter(f => f.glide > 0);
  const mover = gliding.length / F.length >= 0.05 ? handRead({ fields: F, quick, frames, grids: acc.grids, mask, rate, W, H, cut, skip, what }) : null;
  const out = {
    liquid: { followed: quant(F.map(f => f.followed), 0.5), speed: quant(F.map(f => f.speed), 0.5), fast: quant(F.map(f => f.fast), 0.5), alive: quant(F.map(f => f.alive), 0.5), swirl: quant(swirl, 0.5), oneWay: quant(F.map(f => f.oneWay), 0.5), steady: quant(steady, 0.5), breath: quant(soft, 0.9) - quant(soft, 0.1) },
    camera: { glideShare: gliding.length / F.length, glide: gliding.length ? quant(gliding.map(f => f.glide), 0.5) : 0, rigid: quant(F.map(f => f.rigid), 0.5) },
    mover, arrivals: a, what, series: F.map(f => ({ t: f.t, liquid: f.speed, camera: f.glide })),
  };
  out.kinds = kindsRead(F, step);
  out.lines = movementLines(out, w);
  return out;
}

const band = (x, edges, words) => words[edges.filter(e => x >= e).length];
const pct = x => `${Math.round(100 * x)}%`;
const f1 = x => x.toFixed(1);
const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(0).padStart(2, '0')}`;

export function movementLines(r, w = movementWeights()) {
  const out = [], L = r.liquid, C = r.camera, a = r.arrivals, W = w.words, it = r.what ?? 'the liquid';
  if (L) {
    out.push(`- movement of ${it}: ${band(L.speed, W.speed, ['nearly still', 'slow', 'flowing', 'brisk', 'fast'])}, ${f1(L.speed)}% of the width a second, its quick parts ${f1(L.fast)}; ${pct(L.alive)} of the frame moving (${band(L.alive, W.alive, ['hardly any', 'a part', 'much', 'nearly all'])})${L.followed < w.followMin ? `; only ${pct(L.followed)} of it could be followed, so take these as a hint` : ''}`);
    const how = [];
    if (L.swirl != null) how.push(`${L.swirl >= W.swirl ? 'it swirls' : 'little swirl'} (${L.swirl.toFixed(2)}; grain reads 0.25)`);
    if (L.oneWay != null) how.push(`${L.oneWay >= W.oneWay ? 'mostly one way' : 'many ways at once'} (${L.oneWay.toFixed(2)})`);
    if (L.steady != null) how.push(`${band(L.steady, W.steady, ['always changing its course', 'changing its course slowly', 'a standing current'])} (${L.steady.toFixed(2)} like itself ${w.steadySec} s on)`);
    if (L.breath != null) how.push(`${band(L.breath, W.breath, ['an even pace', 'some rise and fall', 'it surges and rests'])} (${f1(L.breath)} doublings)`);
    out.push(`- how it flows: ${how.join('; ')}`);
    const kinds = kindsLine(r.kinds); if (kinds) out.push(kinds);
    out.push(`- camera or ${it.replace(/^the /, '')}: ${C.glideShare < 0.05 ? `${it}; the whole picture does not glide` : `the whole picture glides ${pct(C.glideShare)} of the time at ${f1(C.glide)}% of the width a second (${handClause(r.mover)}), its own part ${f1(L.speed)}`}`);
  }
  if (a) {
    const own = a.events.filter(e => !e.cut);
    out.push(`- something new: ${own.length ? `${f1(a.perMin)} times a minute inside a shot (${own.slice(0, 6).map(e => `${stamp(e.at)} ${pct(e.size)} of the frame`).join(', ')}${own.length > 6 ? `, and ${own.length - 6} more` : ''})` : 'nothing arrives inside a shot'}${a.withCuts ? `; ${a.withCuts} more with a cut` : ''}; longest wait ${f1(a.longestWait)} s; ${pct(a.fresh)} of the frame is new at any moment`);
  } else out.push('- something new: too short to say (it needs the seconds before, to know what is new)');
  return out;
}

/** For design.json: the read without its lines and its long series. */
export function movementOut(r) {
  if (!r) return null;
  const { lines, series, what, arrivals: a, ...rest } = r;
  return { ...rest, arrivals: a ? (({ share, ...o }) => o)(a) : null };
}

/** The report's section: the liquid's and the picture's speed over the clip, and the arrivals on it. */
export function movementSection(r, from = 0) {
  if (!r) return null;
  const items = r.lines.map(l => `<li>${esc(l.replace(/^\s*- /, ''))}</li>`).join('');
  let svg = '';
  if (r.series?.length > 1) {
    const W = 600, H = 90, t0 = r.series[0].t, span = Math.max(1e-6, r.series.at(-1).t - t0), top = Math.max(2, ...r.series.map(s => Math.max(s.liquid, s.camera)));
    const X = t => (((t - t0) / span) * W).toFixed(1), Y = v => (H - 4 - (v / top) * (H - 20)).toFixed(1), line = (k, extra) => `<polyline points="${r.series.map(s => `${X(s.t)},${Y(s[k])}`).join(' ')}" fill="none" stroke="currentColor" ${extra}/>`;
    const marks = (r.arrivals?.events ?? []).filter(e => e.at >= t0 && e.at <= t0 + span).map(e => `<circle cx="${X(e.at)}" cy="8" r="${(2 + 6 * Math.sqrt(e.size)).toFixed(1)}" fill="${e.cut ? 'none' : 'currentColor'}" stroke="currentColor"/>`).join('');
    svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="its own speed (solid) and the whole picture's glide (dashed) over the clip, with a dot where something new appears, hollow where it comes with a cut">${line('liquid', 'stroke-width="1.5"')}${line('camera', 'stroke-width="1" stroke-dasharray="4 3" opacity="0.7"')}${marks}</svg>`;
  }
  return { after: 'camera', id: 'movement', title: 'Movement', html: `${svg}<ul>${items}</ul>` };
}
