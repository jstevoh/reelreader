/**
 * Blinking detail: rims, spots and lines that go light and dark in step while
 * the picture's own light holds steady (PLAN R-318, scripts/watch.mjs).
 *
 * What was asked: the person judging blind duels of liquid light clips wrote,
 * three times in one round, that bubble rims "go light and dark constantly"
 * and that it is distracting. Nothing here could see it. The flicker measure
 * (watchquality.mjs) and the slow read (watchslow.mjs) follow the light of the
 * whole picture, which stood still in those clips (0.2 to 0.3%), and every
 * other read takes 4 to 10 pictures a second, too few for a blink of 2 a second
 * to be told from motion.
 *
 * What it measures. The thin dark detail of a frame is what a small closing
 * fills in (the picture's local max, then min, over `size` pixels at 480 wide,
 * less the picture): rims, outlines, small spots, and not the big shapes. The
 * thin bright detail is the same the other way up. Each is summed over the
 * frame, 30 times a second, and divided by the frame's own light, so a lamp
 * that pumps the whole picture leaves it where it was. What is left, in logs
 * and less its own slow drift, is a line that wobbles as things move and
 * repeats as things blink. The two are told apart by the spectrum: movement
 * spreads over many rates, a blink stands on one. `regular` is the share of
 * the line's power that stands on its strongest rate, `depth` how far the
 * detail goes up and down there (peak to trough, % of itself).
 *
 * Regular is not enough: a slow wave crossing the frame also has a strongest
 * rate. So the same rate is read in each tile of a grid, and `together` is how
 * far the tiles keep one moment (1 all at once, 0 any time). On the round the
 * notes were written about, the fourteen wide clips that share one blinking
 * setting stand at 2.0 a second with regular 0.27 to 0.48 and together 0.67 to
 * 0.96; two clips whose rims swell as waves pass are as regular (0.40, 0.44) but
 * not together (0.26, 0.31); of ten real shows none passes both bars with a
 * steady light, and the two that pass both are edited films whose whole
 * picture pulses. That last is `lamp`: the picture's own light swings at the
 * rate too, by over 5% or by more than a share of what the detail does, and the line says pulse.
 *
 * Rates over 5 a second are left out: a video encoder spends its bits in a
 * pattern of three or four frames, and on a made clip of rings that only moved
 * its fine detail pulsed 7.5 times a second at 30 frames a second, by 5%, all
 * at once. Nobody sees that, and nothing in the picture tells it from a blink.
 *
 * Key frames do the same at rates a blink could have: the made rings, pressed
 * hard with a key frame twice a second, pulsed 2.0 a second by 4%. So the key
 * frames' times are read with the pictures, and a rate that is theirs has to be
 * `keyDepth` deep to count.
 *
 * What it does not see: spots that blink out of step with one another. They
 * cancel in the whole frame, and in a tile a blinking bubble could not be told
 * from one passing by (PLAN R-319).
 *
 * It is a fault finder, not a taste: a blink can be meant. The line says so
 * with its rate, which is what finds the cause (2 a second is a 120 BPM beat).
 */
import { spawn } from 'node:child_process';
import { defineWeights } from './watchweights.mjs';
import { TIMES } from './watchffmpeg.mjs';
import { late } from './watchhdr.mjs';

/** The decode's size and rate, and the tiles: how it is read, not a judgement, so not weights. */
export const BLINK_W = 480, BLINK_FPS = 30;
const COLS = 12;

export const blinkWeights = defineWeights('blink', {
  size: 7, windowSec: 8, windows: 3, minSec: 4,
  loHz: 1, hiHz: 5, regular: 0.25, depth: 3, keyDepth: 10, together: 0.6, lamp: 0.25, lampPct: 5, agree: 0.3, where: 2, floor: 0.3,
});

// A running max (sign 1) or min (sign -1) over `n` pixels, along rows then columns.
function runExt(src, W, H, n, sign, a, b) {
  const r = n >> 1, N = W * H;
  const pass = (s, d, step, along) => {
    d.set(s);
    for (let q = 1; q <= r; q++) for (const j of [q * step, -q * step]) {
      // Rows: a neighbour off the end of its row is not one. Columns: off the picture.
      for (let y = 0; y < (along ? H : 1); y++) {
        const lo = (along ? y * W : 0) + Math.max(0, -j), hi = (along ? (y + 1) * W : N) - Math.max(0, j);
        if (sign > 0) { for (let i = lo; i < hi; i++) if (s[i + j] > d[i]) d[i] = s[i + j]; }
        else for (let i = lo; i < hi; i++) if (s[i + j] < d[i]) d[i] = s[i + j];
      }
    }
  };
  pass(src, a, 1, true);
  pass(a, b, W, false);
  return b;
}

/**
 * One frame's thin dark and thin bright detail, whole and per tile, and its
 * light. `closed` and `opened` are the frame's closing and opening where
 * someone has made them: blinkDecode has ffmpeg do it, in a third of the time all told (1.6 s for an 8 s stretch, from 4.5).
 */
export function blinkFrame(px, W, H, o = blinkWeights(), closed = null, opened = null) {
  const N = W * H, t = blinkFrame.t?.n === N ? blinkFrame.t : (blinkFrame.t = { n: N, a: new Uint8Array(N), b: new Uint8Array(N), c: new Uint8Array(N), d: new Uint8Array(N) });
  const rows = Math.max(1, Math.round((COLS * H) / W)), T = COLS * rows;
  const dark = new Float64Array(T), bright = new Float64Array(T), light = new Float64Array(T), n = new Float64Array(T);
  const sum = (big, first) => {
    for (let y = 0; y < H; y++) {
      const ty = Math.min(rows - 1, Math.floor((y * rows) / H)) * COLS;
      for (let x = 0; x < W; x++) {
        const k = ty + ((x * COLS) / W | 0), i = y * W + x;
        if (first) { dark[k] += big[i] - px[i]; light[k] += px[i]; n[k]++; } else bright[k] += px[i] - big[i];
      }
    }
  };
  sum(closed ?? runExt(runExt(px, W, H, o.size, 1, t.a, t.b), W, H, o.size, -1, t.c, t.d), true);
  sum(opened ?? runExt(runExt(px, W, H, o.size, -1, t.a, t.b), W, H, o.size, 1, t.c, t.d), false);
  const all = a => a.reduce((p, q) => p + q, 0) / N;
  const out = { dark: all(dark), bright: all(bright), light: all(light), tiles: { dark, bright, light } };
  for (let k = 0; k < T; k++) { dark[k] /= n[k]; bright[k] /= n[k]; light[k] /= n[k]; }
  return out;
}

// A series less its slow part: a moving average a little over one slowest blink long, taken twice.
function steady(s, half) {
  let slow = s;
  for (let r = 0; r < 2; r++) {
    const c = [0]; for (const v of slow) c.push(c.at(-1) + v);
    slow = slow.map((_, i) => { const h = Math.min(half, i, s.length - 1 - i); return (c[i + h + 1] - c[i - h]) / (2 * h + 1); });
  }
  return s.map((v, i) => v - slow[i]);
}

// One turn in n steps, kept: a window asks for the same n some hundred times.
const turns = new Map();
const circle = n => { if (!turns.has(n)) turns.set(n, { cos: Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * i) / n)), sin: Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * i) / n)) }); return turns.get(n); };

/**
 * A series' strongest rate between loHz and hiHz: { hz, regular, depth, phase }.
 * The spectrum is under a Hann window and the peak's power is it and its two
 * neighbours, which is all of a pure tone's; `depth` is the tone's peak to
 * trough in % (the series is in logs).
 */
export function tone(series, fps, o = blinkWeights(), at = null) {
  const s = steady(series, Math.round(fps / o.loHz / 2)), n = s.length, K = Math.floor(n / 2);
  const re = new Float64Array(K + 1), im = new Float64Array(K + 1), p = new Float64Array(K + 1);
  const { cos, sin } = circle(n), v = s.map((x, i) => x * (0.5 - 0.5 * cos[i]));
  let total = 0;
  const top = Math.min(K, Math.ceil((Math.min(fps / 2, 2 * o.hiHz) * n) / fps));
  for (let k = 1; k <= top; k++) {
    let a = 0, b = 0;
    for (let i = 0, j = 0; i < n; i++, j = (j + k) % n) { a += v[i] * cos[j]; b -= v[i] * sin[j]; }
    re[k] = a; im[k] = b; p[k] = a * a + b * b; total += p[k];
  }
  const lo = Math.max(2, Math.ceil((o.loHz * n) / fps)), hi = Math.min(top - 1, Math.floor((o.hiHz * n) / fps));
  let best = at ?? lo;
  if (at == null) for (let k = lo; k <= hi; k++) if (p[k] > p[best]) best = k;
  if (!(total > 1e-12) || hi < lo) return { k: best, hz: 0, regular: 0, depth: 0, phase: 0, even: 1 };
  const three = p[best - 1] + p[best] + p[best + 1];
  // The rate between bins, by the three bins' weight.
  const hz = (((best - 1) * p[best - 1] + best * p[best] + (best + 1) * p[best + 1]) / three) * fps / n;
  // A tone of amplitude A puts (A n)²·(1/16 + 2/64) under a Hann window across those three.
  const A = Math.sqrt(three / (3 / 32)) / n;
  return { k: best, hz, regular: three / total, depth: 100 * (Math.exp(2 * A) - 1), phase: Math.atan2(im[best], re[best]), even: 3 / top };
}

/** One window of frames (blinkFrame's), read. */
export function blinkWindow(F, fps, o = blinkWeights()) {
  if (F.length < o.minSec * fps * 0.9) return null;
  const line = (what, get) => F.map(f => Math.log((get(f, what) + o.floor) / (get(f, 'light') + 8)));
  const whole = {}; for (const w of ['dark', 'bright']) whole[w] = tone(line(w, (f, k) => f[k]), fps, o);
  const which = whole.dark.regular * whole.dark.depth >= whole.bright.regular * whole.bright.depth ? 'dark' : 'bright';
  // Where in the frame: the same rate, tile by tile, and whether they keep one moment.
  const T = F[0].tiles.dark.length, w = whole[which], floor = o.floor;
  let detailed = 0, on = 0, c = 0, s = 0, m = 0;
  for (let k = 0; k < T; k++) {
    let sum = 0; for (const f of F) sum += f.tiles[which][k];
    if (sum / F.length < floor) continue;                                       // no detail there to blink
    detailed++;
    const t = tone(line(which, (f, x) => f.tiles[x][k]), fps, o, w.k);
    // Three bins of `top` hold their even share of the power by chance; `where` times that is a tile that blinks.
    if (t.regular < o.where * t.even) continue;
    on++; c += Math.cos(t.phase) * t.depth; s += Math.sin(t.phase) * t.depth; m += t.depth;
  }
  const lamp = tone(F.map(f => Math.log(f.light + 1)), fps, o, w.k);
  return { which, hz: w.hz, regular: w.regular, depth: w.depth, lamp: lamp.depth, spread: detailed ? on / detailed : 0, together: on > 1 ? Math.hypot(c, s) / m : 0 };
}

/**
 * Where to look: windows of windowSec in the middle of the longest shots, up to
 * `windows` of them, or spread along one long shot. A cut is a step in the
 * detail, so no window crosses one; shots under minSec have too few blinks to call regular.
 */
export function blinkWindows({ from = 0, end, cuts = [] }, o = blinkWeights()) {
  const edge = [from, ...cuts.filter(t => t > from && t < end).sort((a, b) => a - b), end], out = [];
  const shots = edge.slice(1).map((e, i) => ({ a: edge[i] + (i ? 0.1 : 0), b: e - (e < end ? 0.1 : 0) })).filter(s => s.b - s.a >= o.minSec).sort((p, q) => (q.b - q.a) - (p.b - p.a));
  // Each window goes to the shot with the most seconds for each window it would then have.
  const n = shots.map(() => 0);
  for (let i = 0; i < o.windows; i++) {
    let best = -1, most = 0;
    shots.forEach((s, j) => { const each = (s.b - s.a) / (n[j] + 1); if ((n[j] === 0 || each >= o.windowSec) && each > most) { most = each; best = j; } });
    if (best < 0) break;
    n[best]++;
  }
  shots.forEach((s, j) => { for (let i = 0; i < n[j]; i++) { const part = (s.b - s.a) / n[j], sec = Math.min(o.windowSec, part); out.push({ at: s.a + part * (i + 0.5) - sec / 2, sec }); } });
  return out.sort((p, q) => p.at - q.at);
}

/** The windows' verdict: blinking when at least half of them blink, at one rate. */
export function blinkVerdict(list, o = blinkWeights()) {
  const W = list.filter(Boolean);
  if (!W.length) return null;
  const yes = W.filter(w => w.regular >= o.regular && w.depth >= (w.keyed ? o.keyDepth : o.depth) && w.together >= o.together);
  const mid = (A, k) => { const v = A.map(w => w[k]).sort((a, b) => a - b); return v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; };
  const hz = yes.length ? mid(yes, 'hz') : 0, one = yes.filter(w => Math.abs(w.hz - hz) <= o.agree);
  const found = one.length > 0 && one.length >= W.length / 2, A = found ? one : W;
  const out = { found, hz: mid(A, 'hz'), regular: mid(A, 'regular'), depth: mid(A, 'depth'), together: mid(A, 'together'), lamp: mid(A, 'lamp'), spread: mid(A, 'spread'), which: A.filter(w => w.which === 'dark').length * 2 >= A.length ? 'dark' : 'bright', windows: W.length, blinking: one.length };
  out.pulse = found && (out.lamp > o.lamp * out.depth || out.lamp > o.lampPct);
  return out;
}

export function blinkLines(r) {
  if (!r) return [];
  if (r.error) return [`- blinking detail: not read, ${r.error}`];
  if (!r.found) return ['- blinking detail: none in step; the thin lines, rims and small spots keep their light'];
  const what = r.which === 'dark' ? 'thin dark lines and rims' : 'thin bright lines and spots', rate = `${r.hz.toFixed(1)} times a second`, how = `by ${Math.round(r.depth)}%, all at once (${r.together.toFixed(2)} together), in ${r.blinking} of ${r.windows} stretch${r.windows > 1 ? 'es' : ''} looked at`;
  return [r.pulse ? `- blinking detail: the whole picture pulses ${rate}: its light by ${Math.round(r.lamp)}%, its ${what} ${how}`
    : `- blinking detail: the ${what} ${r.which === 'dark' ? 'darken and fade' : 'light up and fade'} ${rate} ${how}, while the picture's light holds steady (${r.lamp.toFixed(1)}%); if nobody meant it, look for a setting driven at that rate (a beat of ${Math.round(r.hz * 60)} a minute)`];
}

/** The report's section, only when something blinks: a clean clip has the summary's line. */
export function blinkSection(r) {
  return r?.found ? { after: 'camera', id: 'blink', title: 'Blinking detail', html: `<ul>${blinkLines(r).map(l => `<li>${l.replace(/^- blinking detail: /, '')}</li>`).join('')}</ul>` } : null;
}

/** Read a file's blinking detail. `cuts` are the times of its cuts, `aspect` its height over its width after `pre`. */
export async function blinkRead({ ff, input, pre = '', from = 0, end, cuts = [], aspect, threads = [] }, o = blinkWeights()) {
  const list = [];
  for (const w of blinkWindows({ from, end, cuts }, o)) list.push(await blinkDecode({ ff, input, ...w, pre, aspect, threads }, o));
  return blinkVerdict(list, o);
}

// Whether the rate is the file's own key frames' (once, twice or three times as often), which refresh the fine detail together.
export function keyed(r, keys, o = blinkWeights()) {
  if (!r) return r;
  const gaps = keys.slice(1).map((t, i) => t - keys[i]).sort((a, b) => a - b), g = gaps[gaps.length >> 1];
  return { ...r, keyed: gaps.length >= 3 && [1, 2, 3].some(m => Math.abs(r.hz - m / g) <= o.agree) };
}

/** Decode one window of a file and read it. */
export function blinkDecode({ ff, input, at, sec, pre = '', aspect, threads = [] }, o = blinkWeights()) {
  const W = BLINK_W, H = Math.max(16, 2 * Math.round((W * aspect) / 2)), N = W * H, r = o.size >> 1;
  // The frame, its closing and its opening, one under the other: ffmpeg's 3 by 3 steps, r times each way.
  const up = Array(r).fill('dilation'), down = Array(r).fill('erosion');
  const vf = `${TIMES},${pre}fps=${BLINK_FPS},scale=${W}:${H}:flags=area,format=gray,split=3[p][c][o];[c]${[...up, ...down].join()}[c1];[o]${[...down, ...up].join()}[o1];[p][c1][o1]vstack=3`;
  return new Promise((resolve, reject) => {
    const p = spawn(ff, ['-hide_banner', '-nostats', ...threads, '-ss', at.toFixed(3), '-t', sec.toFixed(3), '-i', input, '-an', '-sn', '-dn', '-vf', late(vf), '-f', 'rawvideo', 'pipe:1']);
    const F = [], keys = []; let buf = Buffer.alloc(0), err = '', line = '';
    p.stdout.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; while (buf.length >= 3 * N) { F.push(blinkFrame(buf.subarray(0, N), W, H, o, buf.subarray(N, 2 * N), buf.subarray(2 * N, 3 * N))); buf = buf.subarray(3 * N); } });
    p.stderr.on('data', d => {
      line += d; const parts = line.split('\n'); line = parts.pop();
      for (const l of parts) { const m = /pts_time:\s*(-?[\d.e+-]+)/.exec(l); if (m && /\bn:\s*\d+/.test(l)) { if (/iskey:\s*1/.test(l)) keys.push(Number(m[1])); } else err = (err + l + '\n').slice(-600); }
    });
    p.on('error', reject);
    p.on('close', code => (code !== 0 ? reject(new Error(`ffmpeg exited ${code}: ${err}`)) : resolve(keyed(blinkWindow(F, BLINK_FPS, o), keys, o))));
  });
}
