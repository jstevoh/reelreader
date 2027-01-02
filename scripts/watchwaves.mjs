/**
 * Waves: movement that speeds up and slows down in place (PLAN R-317), for the
 * watch tool (scripts/watch.mjs).
 *
 * What was asked: "I feel like I can really see the impact of water waves on
 * A. B is too smooth. A has acceleration and deceleration of the waves", from
 * the person judging a round of blind duels; another film won "because the
 * waves are more realistic". The movement read's rise and fall is one speed for
 * the whole frame, seen a second at a time: a wave that crosses the plate
 * keeps that level, since one part quickens as another slows, and a second is
 * as long as the wave.
 *
 * What it does. In up to three stretches of 8 s, each inside one shot (the
 * blink read's), the flow is followed over a quarter of a second twelve times
 * a second, at 320 wide. In each of 8 by 5 places the vectors that agree are
 * averaged, which gives that place's speed over time. Then, for the places
 * that move:
 *
 *   swell     how far the speed there goes up and down inside a few seconds
 *             (its slower drift taken off): the doublings between its slow
 *             and its quick moments. 0 is a steady current.
 *   turnback  how much of the way it goes it comes back within two seconds:
 *             0 for a stream, 1 for a rock to and fro.
 *
 * On the clips of that round (those edited too fast, or lying too still to
 * follow, say nothing) the wide versions of one look read 0.5 to 1.1 and real
 * shows 0.6 to 4.3; the clip the first note praised read 4.3 against 0.7 for
 * the one that was "too smooth". The second note is not explained: its film streams
 * steadily (0.6) and is only much faster. Of the versions the one that won all its pairs swells the
 * most (1.0 and 1.1). Over all the pairs the winner had more in 5 of 10 of the
 * versions and 6 of 9 with a show, so it says what is there and is no score.
 *
 * What it does not see: a wave of light alone, with nothing in it to follow.
 */
import { spawn } from 'node:child_process';
import { blinkWindows } from './watchblink.mjs';
import { flowField } from './watchphysics.mjs';
import { defineWeights } from './watchweights.mjs';
import { late } from './watchhdr.mjs';

const W0 = 320, FPS = 12, LAG = 3, TX = 8, TY = 5;
export const wavesWeights = defineWeights('waves', { moving: 0.9, seen: 0.6, places: 4, words: { swell: [0.6, 1.1, 2], turnback: 0.2 } });

const med = v => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const quant = (v, q) => { const s = [...v].sort((a, b) => a - b), p = q * (s.length - 1), i = Math.floor(p); return s[i] + (p - i) * ((s[i + 1] ?? s[i]) - s[i]); };
/** A Gaussian average over time, the ends mirrored. */
function soften(s, sd) {
  const r = Math.min(s.length - 1, Math.ceil(4 * sd)), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sd * sd))), n = s.length;
  const at = i => s[i < 0 ? -i - 1 : i >= n ? 2 * n - 1 - i : i];
  return s.map((_, i) => { let v = 0, t = 0; for (let j = -r; j <= r; j++) { v += k[j + r] * at(i + j); t += k[j + r]; } return v / t; });
}

/** One place's flow at one moment: the mean of the vectors that agree, or null. */
export function placeFlow(q) {
  if (q.length < 6) return null;
  const mu = med(q.map(v => v[0])), mw = med(q.map(v => v[1])), off = q.map(v => Math.hypot(v[0] - mu, v[1] - mw)), m = med(off);
  if (m >= Math.max(1.5, 0.6 * Math.hypot(mu, mw))) return null;
  const ok = q.filter((_, i) => off[i] <= 2 * m + 0.5);
  return [ok.reduce((p, v) => p + v[0], 0) / ok.length, ok.reduce((p, v) => p + v[1], 0) / ok.length];
}

/** One place's velocity over time ([u, w] or null, `fps` a second, % of the width a second): { speed, swell, turnback }, or null. */
export function placeWave(line, fps, o = wavesWeights()) {
  const n = line.length, ok = line.map((v, i) => (v ? i : -1)).filter(i => i >= 0);
  if (n < 3 * fps || ok.length < o.seen * n) return null;
  // A gap is filled along a straight line between what is on either side.
  const full = c => { let j = 0; return line.map((v, i) => { if (v) return v[c]; while (j + 1 < ok.length && ok[j + 1] < i) j++; const a = ok[j], b = ok[j + 1] ?? a; return i < a || a === b ? line[a][c] : line[a][c] + ((line[b][c] - line[a][c]) * (i - a)) / (b - a); }); };
  const u = soften(full(0), 0.12 * fps), w = soften(full(1), 0.12 * fps), sp = u.map((x, i) => Math.hypot(x, w[i])), speed = sp.reduce((a, b) => a + b, 0) / n;
  if (speed < o.moving) return null;
  const L = sp.map(v => Math.log2(v + 0.25)), slow = soften(L, 2 * fps), d = L.map((v, i) => v - slow[i]);
  let net = 0, path = 0; const span = Math.round(2 * fps);
  for (let a = 0; a + span <= n; a += 2) { let x = 0, y = 0; for (let i = a; i < a + span; i++) { x += u[i]; y += w[i]; path += sp[i]; } net += Math.hypot(x, y); }
  return { speed, swell: quant(d, 0.9) - quant(d, 0.1), turnback: path > 0 ? 1 - net / path : 0 };
}

/** A stretch of frames ({ w, h, d } grey) to its places, read. */
export function wavesOf(F, fps = FPS, o = wavesWeights()) {
  const lines = Array.from({ length: TX * TY }, () => []);
  for (let a = 0; a + LAG < F.length; a++) {
    const f = flowField(F[a], F[a + LAG]), s = ((fps / LAG) * 100) / F[a].w, q = lines.map(() => []);
    f.v.forEach((v, i) => { if (v) q[Math.min(TY - 1, Math.floor((Math.floor(i / f.nx) * TY) / f.ny)) * TX + Math.min(TX - 1, Math.floor(((i % f.nx) * TX) / f.nx))].push([v.dx * s, v.dy * s]); });
    q.forEach((v, i) => lines[i].push(placeFlow(v)));
  }
  return lines.map(l => placeWave(l, fps, o)).filter(Boolean);
}

/** The stretches together: the middle place of all that moved, or null when too few did. */
export function wavesRead(list, o = wavesWeights()) {
  const P = list.flat();
  if (!list.length || P.length < o.places * list.length) return null;
  return { swell: med(P.map(p => p.swell)), turnback: med(P.map(p => p.turnback)), speed: med(P.map(p => p.speed)), places: P.length / (list.length * TX * TY), stretches: list.length };
}

export function wavesLines(r, o = wavesWeights()) {
  if (!r) return [];
  if (r.error) return [`- waves: not read, ${r.error}`];
  const n = o.words.swell.filter(b => r.swell >= b).length;
  return [`- waves: ${['a steady flow, no speeding up or slowing down in place', 'a little speeding up and slowing down', 'it speeds up and slows down in place', 'strong waves, rushing and resting'][n]} (${r.swell.toFixed(1)} doublings)${r.turnback >= o.words.turnback ? `, rocking back over ${Math.round(100 * r.turnback)}% of its way` : ''}, in ${Math.round(100 * r.places)}% of the frame's places that could be followed`];
}

const frames = ({ ff, input, at, sec, pre, aspect, threads }) => new Promise((resolve, reject) => {
  const W = W0, H = Math.max(64, 2 * Math.round((W * aspect) / 2)), N = W * H, F = [];
  const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', ...threads, '-ss', at.toFixed(3), '-t', sec.toFixed(3), '-i', input, '-an', '-sn', '-dn', '-vf', late(`${pre}fps=${FPS},scale=${W}:${H}:flags=area,format=gray`), '-f', 'rawvideo', 'pipe:1']);
  let buf = Buffer.alloc(0), err = '';
  p.stdout.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; while (buf.length >= N) { F.push({ w: W, h: H, d: Float32Array.from(buf.subarray(0, N)) }); buf = buf.subarray(N); } });
  p.stderr.on('data', d => { err = (err + d).slice(-400); });
  p.on('error', reject); p.on('close', c => (c ? reject(new Error(`ffmpeg exited ${c}: ${err}`)) : resolve(F)));
});

/** Read a file's waves. `cuts` are its cuts' times, `aspect` its height over its width after `pre`. */
export async function wavesFile({ ff, input, pre = '', from = 0, end, cuts = [], aspect, threads = [] }, o = wavesWeights()) {
  const list = [];
  for (const w of blinkWindows({ from, end, cuts })) list.push(wavesOf(await frames({ ff, input, ...w, pre, aspect, threads }), FPS, o));
  return wavesRead(list, o);
}
