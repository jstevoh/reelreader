/**
 * How many kinds of movement run at once (PLAN R-314), for the movement read
 * (scripts/watchmovement.mjs), which feeds it its own cleaned fields.
 *
 * What was asked: the notes from a round of blind duels of liquid light clips
 * praised "two different types of movement", "dynamic movement that is not
 * just flow", "lots of additional diversity of movements". The movement read
 * could not say it: its figures are medians over the frame (how fast, how much
 * swirl, how one-way), so a plate that slides on the left and turns on the
 * right reads the same as one that does half of each everywhere.
 *
 * What it does. The field is cut into overlapping regions of 5 by 5 blocks (a
 * quarter of the width), and in each the vectors are fitted with one slide and
 * one 2 by 2 matrix. The energy of the region's motion then falls into five
 * parts that add up to all of it:
 *
 *   sliding      the region goes somewhere as one piece
 *   turning      it goes round
 *   spreading    it opens or closes, a drop landing or draining
 *   stretching   it is pulled out one way and pressed the other
 *   breaking up  what no slide, turn, spread or stretch explains: many small
 *                motions inside one region
 *
 * A region's kind is its largest part (`still` when it hardly moves), with one
 * allowance. Away from the middle of a whirl a region mostly travels, and by
 * energy alone a frame half taken by one whirl read a tenth turning. So a
 * region turns when the point it turns about is within `reach` of it, and
 * spreads or stretches likewise: those three are weighed as if the region were
 * that wide. `kinds` is how many kinds
 * share the frame at a moment, as an effective number (the exponential of the
 * entropy: 1 when every region does the same, 2 for half and half, 1.4 for one
 * in eight apart), averaged over the clip. `slide` is the share of all motion that is
 * plain sliding. `ways` is how far the regions head different ways (0 all one
 * way, 1 no way in common), and `pace` how many doublings apart the quick and
 * slow regions are.
 *
 * Block matches wander by about a third of a percent of the width on a slow,
 * compressed plate, and that wander is no slide, turn or stretch: before `grain`
 * was taken off, a slow show read 66% breaking up, after it 41% (32% once `reach` was in).
 *
 * On 25 clips of that round (three edited films move too fast to follow) the
 * range is 1.1 to 3.2. The version that won every pair it was in had the
 * most of the versions, 2.8 and 3.0; a real show seen as "two different types of movement" had
 * 3.2 against 1.7. But the version that lost every pair had 2.2 and 2.9, and
 * with it in, the winner had more kinds in 10 of 20 pairs of versions (8 of 10
 * without it) and in 6 of 10 against real shows. So it says what is there, and does not say
 * that more is better.
 *
 * What it does not see: two layers moving through each other in one place. A
 * block has one vector, so the stronger layer has it (PLAN, layers).
 */
import { defineWeights } from './watchweights.mjs';

export const KINDS = ['sliding', 'turning', 'spreading', 'stretching', 'breaking up', 'still'];
export const kindsWeights = defineWeights('kinds', { still: 0.5, grain: 0.35, reach: 20, minBlocks: 15, minRegions: 4, words: { kinds: [1.4, 2.1, 2.8], ways: 0.35, pace: 1 } });

/** One region's vectors ({ x, y, u, w }, % of the width a second): its speed, its slide and the five parts' energy. */
export function regionParts(q, grain = 0, reach = 0) {
  const n = q.length; let mx = 0, my = 0, mu = 0, mw = 0;
  for (const v of q) { mx += v.x / n; my += v.y / n; mu += v.u / n; mw += v.w / n; }
  let xx = 0, xy = 0, yy = 0, ux = 0, uy = 0, wx = 0, wy = 0, all = 0;
  for (const v of q) { const x = v.x - mx, y = v.y - my, u = v.u - mu, w = v.w - mw; xx += x * x; xy += x * y; yy += y * y; ux += u * x; uy += u * y; wx += w * x; wy += w * y; all += u * u + w * w; }
  const d = xx * yy - xy * xy; if (!(d > 1e-9)) return null;
  const a = (ux * yy - uy * xy) / d, b = (uy * xx - ux * xy) / d, c = (wx * yy - wy * xy) / d, e = (wy * xx - wx * xy) / d;
  let rest = 0; for (const v of q) { const x = v.x - mx, y = v.y - my; rest += (v.u - mu - a * x - b * y) ** 2 + (v.w - mw - c * x - e * y) ** 2; }
  // The matrix's part is what the fit explains; it is shared by how much of the matrix each kind is.
  const turn = (c - b) ** 2, spread = (a + e) ** 2, pull = (a - e) ** 2 + (b + c) ** 2, m = turn + spread + pull, fit = Math.max(0, all - rest) / n;
  const part = k => (m > 0 ? (fit * k) / m : 0), parts = [mu * mu + mw * mw, part(turn), part(spread), part(pull), Math.max(0, rest / n - grain * grain)];
  const far = Math.max(1, (reach * reach * n) / (xx + yy)), by = [parts[0], parts[1] * far, parts[2] * far, parts[3] * far, parts[4]];
  return { speed: Math.sqrt(parts.reduce((p, k) => p + k, 0)), u: mu, w: mw, parts, kind: by.indexOf(Math.max(...by)) };
}

/** One field's regions, read: { shares (of the regions, by KINDS), kinds, slide, ways, pace }, or null when too little of it could be followed. */
export function kindsOf(own, step, o = kindsWeights()) {
  if (own.length < o.minBlocks) return null;
  const x0 = Math.min(...own.map(v => v.x)), y0 = Math.min(...own.map(v => v.y));
  const at = own.map(v => ({ v, i: Math.round((v.x - x0) / step), j: Math.round((v.y - y0) / step) }));
  const I = Math.max(...at.map(p => p.i)), J = Math.max(...at.map(p => p.j)), R = [];
  // Every third block is a region's middle, the outermost ones two blocks in.
  for (let i = 2; i <= Math.max(2, I - 2); i += 3) for (let j = 2; j <= Math.max(2, J - 2); j += 3) {
    const q = at.filter(p => Math.abs(p.i - i) <= 2 && Math.abs(p.j - j) <= 2).map(p => p.v);
    const r = q.length >= o.minBlocks ? regionParts(q, o.grain, o.reach) : null; if (r) R.push(r);
  }
  if (R.length < o.minRegions) return null;
  const shares = KINDS.map(() => 0); let slide = 0, moving = 0, su = 0, sw = 0, s = 0;
  for (const r of R) {
    if (r.speed < o.still) { shares[5] += 1 / R.length; continue; }
    shares[r.kind] += 1 / R.length; slide += r.parts[0] / r.speed ** 2; moving++;
    const g = Math.hypot(r.u, r.w); if (g > 0) { su += r.u; sw += r.w; s += g; }
  }
  const sp = R.filter(r => r.speed >= o.still).map(r => Math.log2(r.speed + 0.25)).sort((a, b) => a - b), q = p => sp[Math.round(p * (sp.length - 1))];
  return { shares, kinds: Math.exp(-shares.reduce((p, k) => p + (k > 0 ? k * Math.log(k) : 0), 0)), slide: moving ? slide / moving : null, ways: s > 0 ? 1 - Math.hypot(su, sw) / s : null, pace: moving ? q(0.9) - q(0.1) : null };
}

/** A clip's fields (the movement read's, each with its `own` vectors), averaged. */
export function kindsRead(F, step, o = kindsWeights()) {
  const K = F.map(f => kindsOf(f.own, step, o)).filter(Boolean);
  if (K.length < 3) return null;
  const mean = f => { const v = K.map(f).filter(x => x != null); return v.length ? v.reduce((p, x) => p + x, 0) / v.length : null; };
  return { kinds: mean(k => k.kinds), slide: mean(k => k.slide), ways: mean(k => k.ways), pace: mean(k => k.pace), shares: Object.fromEntries(KINDS.map((n, i) => [n, mean(k => k.shares[i])])), read: K.length / F.length };
}

export function kindsLine(r, o = kindsWeights()) {
  if (!r) return null;
  const W = o.words, pct = v => `${Math.round(100 * v)}%`, n = W.kinds.filter(b => r.kinds >= b).length;
  const parts = Object.entries(r.shares).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v)}`).join(', ');
  return `- kinds of movement at once: ${['one, the same all over', 'mostly one', 'about two', 'three or more'][n]} (${r.kinds.toFixed(1)}): ${parts} of the frame's regions`
    + (r.slide == null ? '' : `; ${pct(r.slide)} of the motion is plain sliding; the regions ${r.ways >= W.ways ? 'head different ways' : 'head much the same way'} (${r.ways.toFixed(2)}) ${r.pace >= W.pace ? 'at different speeds' : 'at much the same speed'} (${r.pace.toFixed(1)} doublings apart)`);
}
