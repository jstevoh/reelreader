/**
 * Known answers for small colour arrivals (scripts/watcharrive.mjs, PLAN R-283).
 *
 *   (a) Positive arrivals on made series (multiple seeds per case):
 *       - blue dye arriving at 0.5% of the frame in a moving red take (3 seeds,
 *         3 corners), staying to the end -> found with time within 1 s, colour
 *         blue, place words and fractions right, left null;
 *       - dye arriving at 2% of the frame (3 seeds, blue / green / yellow) and
 *         leaving before the end -> from and left within 1 s, colour, place
 *         and peak share right;
 *       - tiny 0.35% arrival -> still found;
 *       - gradual ramp from 0% to 2% over 3 s -> found within 1 s;
 *       - two different colours arriving at separate times -> both found;
 *       - real dye drop landing in fast-moving liquid (4 seeds, cuts: []) ->
 *         still found;
 *       - real gold dye arriving while dim purple haze carries on (3 seeds) ->
 *         still found (positive control beside the dim-cut rejection);
 *       - arrive.minSec weight moves the duration bar.
 *   (b) Every "not arrivals" case (3–4 seeds each -> nothing said):
 *       - a hard cut's new scene (with cuts, standalone, AND a dim-to-dim
 *         macro cut — purple haze left / black right to blue and gold streaks
 *         left / black right — with cuts passed as empty []);
 *       - a lamp's colour wash over the whole frame (full frame AND over a
 *         dense 85% red scene where only 15% dark pockets turn blue);
 *       - grain and blocky codec colour noise in the dark;
 *       - a small thing merely drifting in hue across a family's border
 *         (stationary cyan->blue AND moving red->orange);
 *       - a thing already present moving around the frame;
 *       - brief flashes (0.5 s, 1.0 s, 1.75 s, all under 2 s).
 *   (c) End to end through watchVideo on an ffmpeg-encoded clip: a 36 s moving
 *       red take with blue dye arriving at 12 s in the bottom right, growing
 *       from ~0.5% to ~2% of the frame and leaving at 28 s -> found in
 *       r.arrivals, summary.md, design.json and report.html's slow section.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { watchVideo, findFfmpeg } from './watch.mjs';
import { arriveAcc, arriveFrame, arriveRead } from './watcharrive.mjs';
import { blobTake } from './watchreadtest.mjs';
import { useWeights } from './watchweights.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
const lcg = s => { let x = s; return () => ((x = (x * 16807) % 2147483647) / 2147483647); };

const W = 320, H = 180;

/** HSV (h in 0..360, s/v in 0..1) to 8-bit [r, g, b]. */
function hsvRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const hh = ((h % 360) + 360) % 360;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/**
 * Moving red take on a dark ground (keeping `clear` corner dark when given so
 * a test's dye drop enters clean black), fast to draw at 320x180.
 */
function redTake(seed, { dense = false } = {}) {
  const rnd = lcg(seed * 6133 + 19);
  const count = dense ? 18 : 5;
  const blobs = Array.from({ length: count }, () => {
    const a = rnd() * 2 * Math.PI;
    return {
      x: (dense ? 0.05 + 0.9 * rnd() : 0.25 + 0.5 * rnd()) * W,
      y: (dense ? 0.05 + 0.9 * rnd() : 0.25 + 0.5 * rnd()) * H,
      r: dense ? 36 + rnd() * 24 : 20 + rnd() * 14,
      vx: 0.35 * Math.cos(a), vy: 0.25 * Math.sin(a),
      c: [215 + Math.round(rnd() * 30), 22 + Math.round(rnd() * 25), 18 + Math.round(rnd() * 15)],
    };
  });
  return (f, overlay = null) => {
    const img = Buffer.alloc(W * H * 3);
    const at = blobs.map(b => [b.x + 12 * Math.sin(f * 0.06 + b.vx * 5), b.y + 8 * Math.cos(f * 0.05 + b.vy * 5), b.r * b.r, b.c]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 10, g = 10, bl = 12;
      for (let i = 0; i < at.length; i++) {
        const dx = x - at[i][0], dy = y - at[i][1], d2 = dx * dx + dy * dy;
        if (d2 < at[i][2]) {
          const w = 1 - (d2 / at[i][2]) * 0.45;
          r = Math.max(r, at[i][3][0] * w); g = Math.max(g, at[i][3][1] * w); bl = Math.max(bl, at[i][3][2] * w);
        }
      }
      const p = (y * W + x) * 3;
      img[p] = r; img[p + 1] = g; img[p + 2] = bl;
    }
    if (overlay) overlay(img, f);
    return img;
  };
}

/** Paint a soft-edged disc of exact area `share` (fraction of W*H) at (fx, fy) in RGB `col`. */
function paintDisc(img, fx, fy, share, col, alpha = 1) {
  if (share <= 0 || alpha <= 0) return;
  const cx = fx * W, cy = fy * H, r = Math.sqrt((share * W * H) / Math.PI), rOut = r + 1.5;
  const x0 = Math.max(0, Math.floor(cx - rOut)), x1 = Math.min(W - 1, Math.ceil(cx + rOut));
  const y0 = Math.max(0, Math.floor(cy - rOut)), y1 = Math.min(H - 1, Math.ceil(cy + rOut));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > rOut) continue;
    const w = alpha * Math.max(0, Math.min(1, (rOut - d) / 2));
    const p = (y * W + x) * 3;
    img[p] = Math.round(img[p] * (1 - w) + col[0] * w);
    img[p + 1] = Math.round(img[p + 1] * (1 - w) + col[1] * w);
    img[p + 2] = Math.round(img[p + 2] * (1 - w) + col[2] * w);
  }
}

/** Run `arriveFrame` + `arriveRead` on `sec` seconds at `rate` fps. */
function runSeries(sec, rate, render, opts = {}) {
  const acc = arriveAcc(), n = Math.round(sec * rate);
  for (let k = 0; k < n; k++) arriveFrame(render(k, k / rate), W, H, acc, { t: k / rate });
  return arriveRead(acc, { rate, ...opts });
}

const fmtArr = r => (r?.arrivals?.length ? r.arrivals.map(a => `${a.colour}@${a.from}–${a.left ?? 'end'} ${(a.peakShare * 100).toFixed(2)}% ${a.where.place}(${a.where.x},${a.where.y})`).join('; ') : 'none');

// ─── (a) positive arrivals, multi-seed ──────────────────────────────────────
{
  const rate = 4;

  // 0.5% blue dye arriving at 7 s and staying to 16 s, 3 seeds / 3 corners.
  const corners = [
    [1, 0.84, 0.18, 'top right'],
    [2, 0.16, 0.82, 'bottom left'],
    [3, 0.14, 0.20, 'top left'],
  ];
  const r05 = corners.map(([seed, fx, fy]) => {
    const bg = redTake(seed);
    return runSeries(16, rate, (k, t) => bg(k, img => { if (t >= 7) paintDisc(img, fx, fy, 0.005, [25, 65, 225]); }));
  });
  const ok05 = r05.every((r, i) => {
    const [, fx, fy, place] = corners[i];
    const a = r.arrivals[0];
    return r.arrivals.length === 1 && a.colour === 'blue' && near(a.from, 7, 1) && a.left === null
      && a.where.place === place && near(a.where.x, fx, 0.06) && near(a.where.y, fy, 0.06)
      && a.peakShare >= 0.003 && a.peakShare <= 0.01;
  });
  check('(a) 0.5% blue dye arriving in dark corner and staying (3 seeds, 3 places)',
    ok05, r05.map(fmtArr).join(' | '));

  // 2% dye arriving at 6 s and leaving at 13 s in 18 s clip (3 seeds, 3 colours).
  const cases2 = [
    [11, 0.82, 0.80, 'bottom right', 'blue', [20, 60, 230]],
    [12, 0.18, 0.20, 'top left', 'green', [30, 210, 50]],
    [13, 0.82, 0.20, 'top right', 'yellow', [235, 225, 25]],
  ];
  const r2 = cases2.map(([seed, fx, fy, , , col]) => {
    const bg = redTake(seed);
    return runSeries(18, rate, (k, t) => bg(k, img => { if (t >= 6 && t < 13) paintDisc(img, fx, fy, 0.02, col); }));
  });
  const ok2 = r2.every((r, i) => {
    const [, fx, fy, place, colour] = cases2[i];
    const a = r.arrivals[0];
    return r.arrivals.length === 1 && a.colour === colour && near(a.from, 6, 1) && near(a.left, 13, 1)
      && a.where.place === place && near(a.where.x, fx, 0.06) && near(a.where.y, fy, 0.06)
      && a.peakShare >= 0.015 && a.peakShare <= 0.03;
  });
  check('(a) 2% dye arriving and leaving: time, leave, colour, place and size right (3 seeds, 3 colours)',
    ok2, r2.map(fmtArr).join(' | '));

  // Tiny 0.35% arrival (right near the ~0.3% floor).
  const bgTiny = redTake(21);
  const rTiny = runSeries(15, rate, (k, t) => bgTiny(k, img => { if (t >= 6) paintDisc(img, 0.85, 0.80, 0.0035, [25, 70, 225]); }));
  check('(a) tiny 0.35% blue arrival still found with time, colour and place right',
    rTiny.arrivals.length === 1 && rTiny.arrivals[0].colour === 'blue' && near(rTiny.arrivals[0].from, 6, 1) && rTiny.arrivals[0].where.place === 'bottom right',
    fmtArr(rTiny));

  // Gradual ramp from 0% to 2% over 6..9 s, staying to 16 s.
  const bgGrad = redTake(22);
  const rGrad = runSeries(16, rate, (k, t) => bgGrad(k, img => {
    if (t >= 6) {
      const u = Math.min(1, (t - 6) / 3);
      paintDisc(img, 0.16, 0.80, 0.02 * u, [25, 70, 225], Math.min(1, u * 1.5));
    }
  }));
  check('(a) gradual dye growth 0% -> 2% over 3 s: found within 1 s, peak near 2%',
    rGrad.arrivals.length === 1 && rGrad.arrivals[0].colour === 'blue' && near(rGrad.arrivals[0].from, 6.5, 1) && rGrad.arrivals[0].peakShare >= 0.015,
    fmtArr(rGrad));

  // Two distinct colours arriving at separate times in one take.
  const bgTwo = redTake(23);
  const rTwo = runSeries(20, rate, (k, t) => bgTwo(k, img => {
    if (t >= 5) paintDisc(img, 0.85, 0.20, 0.01, [20, 65, 225]);
    if (t >= 12) paintDisc(img, 0.15, 0.80, 0.012, [30, 205, 55]);
  }));
  check('(a) two colours arriving at 5 s and 12 s: both found in order',
    rTwo.arrivals.length === 2 && rTwo.arrivals[0].colour === 'blue' && near(rTwo.arrivals[0].from, 5, 1)
      && rTwo.arrivals[1].colour === 'green' && near(rTwo.arrivals[1].from, 12, 1),
    fmtArr(rTwo));

  // Weight tuning: raising arrive.minSec from 2.5 to 10 drops a 6 s arrival.
  const accW = arriveAcc();
  const bgW = redTake(24);
  for (let k = 0; k < 16 * rate; k++) {
    const t = k / rate;
    arriveFrame(bgW(k, img => { if (t >= 6 && t < 12) paintDisc(img, 0.84, 0.20, 0.015, [25, 70, 225]); }), W, H, accW, { t });
  }
  const w0 = arriveRead(accW, { rate });
  useWeights({ arrive: { minSec: 10 } });
  const w1 = arriveRead(accW, { rate });
  useWeights(null);
  check('(a) arrive.minSec weight moves the duration bar (6 s arrival: found at 2.5 s, dropped at 10 s)',
    w0.arrivals.length === 1 && w1.arrivals.length === 0, `default ${w0.arrivals.length}, tuned ${w1.arrivals.length}`);

  // Fast-moving liquid: churning red/orange blobs (~30% of width/s) + real dye
  // drop landing at 7 s (4 seeds, cuts: [] passed explicitly) -> still found!
  const fastSeeds = [31, 32, 33, 34];
  const fastRes = fastSeeds.map((seed, idx) => {
    const rnd = lcg(seed * 7331 + 5);
    const blobs = Array.from({ length: 12 }, () => {
      const ang = rnd() * 2 * Math.PI, spd = 18 + rnd() * 14; // ~20-32 px per 0.25s (~25-40% width/s)
      return {
        x: rnd() * W, y: rnd() * H, r: 16 + rnd() * 16,
        vx: spd * Math.cos(ang), vy: spd * Math.sin(ang),
        c: [210 + Math.round(rnd() * 40), 25 + Math.round(rnd() * 30), 15 + Math.round(rnd() * 15)],
      };
    });
    const fx = idx % 2 ? 0.80 : 0.20, fy = idx < 2 ? 0.22 : 0.78;
    const col = idx % 2 ? [20, 65, 235] : [25, 210, 55];
    const render = (k, t) => {
      const img = Buffer.alloc(W * H * 3);
      const at = blobs.map(b => [((b.x + b.vx * k) % W + W) % W, ((b.y + b.vy * k) % H + H) % H, b.r * b.r, b.c]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let r = 10, g = 10, bl = 12;
        for (let i = 0; i < at.length; i++) {
          let dx = Math.abs(x - at[i][0]); if (dx > W / 2) dx = W - dx;
          let dy = Math.abs(y - at[i][1]); if (dy > H / 2) dy = H - dy;
          const d2 = dx * dx + dy * dy;
          if (d2 < at[i][2]) {
            const w = 1 - (d2 / at[i][2]) * 0.4;
            r = Math.max(r, at[i][3][0] * w); g = Math.max(g, at[i][3][1] * w); bl = Math.max(bl, at[i][3][2] * w);
          }
        }
        const p = (y * W + x) * 3;
        img[p] = r; img[p + 1] = g; img[p + 2] = bl;
      }
      if (t >= 7) paintDisc(img, fx, fy, idx % 2 ? 0.02 : 0.008, col);
      return img;
    };
    return runSeries(15, rate, render, { cuts: [] });
  });
  const fastOk = fastRes.every((r, idx) => {
    const wantCol = idx % 2 ? 'blue' : 'green';
    const fx = idx % 2 ? 0.80 : 0.20, fy = idx < 2 ? 0.22 : 0.78;
    const a = r.arrivals[0];
    return r.arrivals.length === 1 && a.colour === wantCol && near(a.from, 7, 1) && near(a.where.x, fx, 0.08) && near(a.where.y, fy, 0.08);
  });
  check('(a) real dye drop landing in fast-moving liquid (4 seeds, cuts: []): still found',
    fastOk, fastRes.map(fmtArr).join(' | '));

  // Positive control for the dim-cut test: dim purple haze on the left, black
  // right carries on while real gold dye arrives at 7 s (3 seeds, cuts: []).
  const dimControl = [41, 42, 43].map(seed => {
    const rnd = lcg(seed * 4127 + 9);
    const blobs = Array.from({ length: 6 }, () => ({
      x: (0.08 + 0.36 * rnd()) * W, y: (0.12 + 0.76 * rnd()) * H,
      r: 22 + rnd() * 20, ph: rnd() * 6,
      c: [65 + Math.round(rnd() * 20), 22 + Math.round(rnd() * 14), 78 + Math.round(rnd() * 22)],
    }));
    return runSeries(15, rate, (k, t) => {
      const img = Buffer.alloc(W * H * 3);
      const at = blobs.map(b => [b.x + 5 * Math.sin(t * 0.4 + b.ph), b.y + 4 * Math.cos(t * 0.35 + b.ph), b.r * b.r, b.c]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let r = 8, g = 8, bl = 10;
        if (x < W * 0.56) {
          for (let i = 0; i < at.length; i++) {
            const dx = x - at[i][0], dy = y - at[i][1], d2 = dx * dx + dy * dy;
            if (d2 < at[i][2]) {
              const w = 1 - (d2 / at[i][2]) * 0.5;
              r = Math.max(r, at[i][3][0] * w); g = Math.max(g, at[i][3][1] * w); bl = Math.max(bl, at[i][3][2] * w);
            }
          }
        }
        const p = (y * W + x) * 3;
        img[p] = r; img[p + 1] = g; img[p + 2] = bl;
      }
      if (t >= 7) paintDisc(img, 0.78, 0.30, 0.02, [130, 105, 20]);
      return img;
    }, { cuts: [] });
  });
  check('(a) real dim gold dye arriving while dim purple haze carries on (3 seeds, cuts: []): still found',
    dimControl.every(r => r.arrivals.length === 1 && (r.arrivals[0].colour === 'yellow' || r.arrivals[0].colour === 'orange') && near(r.arrivals[0].from, 7, 1)),
    dimControl.map(fmtArr).join(' | '));
}

// ─── (b) every "not arrivals" case (3 seeds each -> nothing said) ───────────
{
  const rate = 4;
  const SEEDS = [1, 2, 3];

  // 1. Hard cut's new scene (both with cuts passed AND standalone without cuts).
  const cutRes = SEEDS.map(seed => {
    const s1 = redTake(seed), s2 = redTake(seed + 50, { dense: true });
    const render = (k, t) => {
      if (t < 8) return s1(k);
      // New scene: bright warm-yellow/green ground with a small 2% blue object present from the cut.
      const img = s2(k);
      for (let i = 0; i < img.length; i += 3) { img[i] = Math.min(255, img[i] * 0.5 + 80); img[i + 1] = Math.min(255, img[i + 1] + 90); }
      paintDisc(img, 0.80, 0.25, 0.02, [20, 60, 230]);
      return img;
    };
    return [
      runSeries(16, rate, render, { cuts: [8 * rate] }),
      runSeries(16, rate, render), // standalone fallback cut detector
    ];
  });
  check('(b) hard cut\'s new scene: nothing said (with cuts AND standalone, 3 seeds)',
    cutRes.every(([a, b]) => a.arrivals.length === 0 && b.arrivals.length === 0),
    cutRes.map(([a, b]) => `${a.arrivals.length}/${b.arrivals.length}`).join(', '));

  // 1b. Missed dim-to-dim cut (as on a real macro film): dim purple haze on
  //     the left, black right cuts to dim blue and gold streaks (~17% gold) on
  //     the left, black right, with cuts explicitly passed as [] (crisp cut
  //     AND 2-sample blend, 4 seeds).
  const dimCutRes = [51, 52, 53, 54].map(seed => {
    const rnd = lcg(seed * 5381 + 13);
    const haze = Array.from({ length: 6 }, () => ({
      x: (0.08 + 0.36 * rnd()) * W, y: (0.12 + 0.76 * rnd()) * H,
      r: 24 + rnd() * 22, ph: rnd() * 6,
      c: [62 + Math.round(rnd() * 20), 22 + Math.round(rnd() * 14), 76 + Math.round(rnd() * 22)],
    }));
    const blueStreaks = Array.from({ length: 5 }, () => ({
      x: (0.06 + 0.36 * rnd()) * W, y: (0.12 + 0.76 * rnd()) * H,
      rx: 12 + rnd() * 14, ry: 22 + rnd() * 18, ph: rnd() * 6,
      c: [18 + Math.round(rnd() * 15), 44 + Math.round(rnd() * 18), 88 + Math.round(rnd() * 24)],
    }));
    // Gold streaks covering ~15–18% of the frame on the left beside/interleaved with blue.
    const goldStreaks = Array.from({ length: 3 }, (_, i) => ({
      x: (0.10 + 0.11 * i + (rnd() - 0.5) * 0.04) * W, y: (0.28 + 0.22 * i + (rnd() - 0.5) * 0.06) * H,
      rx: 26 + rnd() * 10, ry: 32 + rnd() * 12, ph: rnd() * 6,
      c: [118 + Math.round(rnd() * 22), 92 + Math.round(rnd() * 18), 18 + Math.round(rnd() * 10)],
    }));
    const sceneA = t => {
      const img = Buffer.alloc(W * H * 3);
      const at = haze.map(b => [b.x + 5 * Math.sin(t * 0.4 + b.ph), b.y + 4 * Math.cos(t * 0.35 + b.ph), b.r * b.r, b.c]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let r = 8, g = 8, bl = 10;
        if (x < W * 0.55) for (let i = 0; i < at.length; i++) {
          const dx = x - at[i][0], dy = y - at[i][1], d2 = dx * dx + dy * dy;
          if (d2 < at[i][2]) { const w = 1 - (d2 / at[i][2]) * 0.5; r = Math.max(r, at[i][3][0] * w); g = Math.max(g, at[i][3][1] * w); bl = Math.max(bl, at[i][3][2] * w); }
        }
        const p = (y * W + x) * 3;
        img[p] = r; img[p + 1] = g; img[p + 2] = bl;
      }
      return img;
    };
    const sceneB = t => {
      const img = Buffer.alloc(W * H * 3);
      const ba = blueStreaks.map(b => [b.x + 5 * Math.sin(t * 0.4 + b.ph), b.y + 4 * Math.cos(t * 0.35 + b.ph), b.rx, b.ry, b.c]);
      const ga = goldStreaks.map(b => [b.x + 4 * Math.sin(t * 0.35 + b.ph), b.y + 4 * Math.cos(t * 0.3 + b.ph), b.rx, b.ry, b.c]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let r = 8, g = 8, bl = 10;
        if (x < W * 0.55) {
          for (let i = 0; i < ba.length; i++) {
            const u = ((x - ba[i][0]) / ba[i][2]) ** 2 + ((y - ba[i][1]) / ba[i][3]) ** 2;
            if (u < 1) { const w = 1 - u * 0.45; r = Math.max(r, ba[i][4][0] * w); g = Math.max(g, ba[i][4][1] * w); bl = Math.max(bl, ba[i][4][2] * w); }
          }
          for (let i = 0; i < ga.length; i++) {
            const u = ((x - ga[i][0]) / ga[i][2]) ** 2 + ((y - ga[i][1]) / ga[i][3]) ** 2;
            if (u < 1) { const w = 1 - u * 0.4; r = Math.max(r, ga[i][4][0] * w); g = Math.max(g, ga[i][4][1] * w); bl = Math.max(bl, ga[i][4][2] * w); }
          }
        }
        const p = (y * W + x) * 3;
        img[p] = r; img[p + 1] = g; img[p + 2] = bl;
      }
      return img;
    };
    const accCrisp = arriveAcc(), n = Math.round(16 * rate);
    for (let k = 0; k < n; k++) { const t = k / rate; arriveFrame(t < 8 ? sceneA(t) : sceneB(t), W, H, accCrisp, { t }); }
    const crisp = arriveRead(accCrisp, { rate, cuts: [] });
    let unguarded = 0;
    if (seed === 51) {
      useWeights({ arrive: { cutOver: 1e9 } });
      unguarded = arriveRead(accCrisp, { rate, cuts: [] }).arrivals.length;
      useWeights(null);
    }
    const blend = runSeries(16, rate, (_, t) => {
      if (t < 7.75) return sceneA(t);
      if (t >= 8.25) return sceneB(t);
      const a = sceneA(t), b = sceneB(t), u = (t - 7.75) / 0.5, out = Buffer.alloc(a.length);
      for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i] * (1 - u) + b[i] * u);
      return out;
    }, { cuts: [] });
    return [crisp, blend, unguarded];
  });
  check('(b) missed dim-to-dim cut (purple left -> blue+gold left, black right, cuts: [], crisp AND blend, 4 seeds): nothing said',
    dimCutRes.every(([a, b]) => a.arrivals.length === 0 && b.arrivals.length === 0) && dimCutRes[0][2] >= 1,
    `unguarded ${dimCutRes[0][2]}; guarded ${dimCutRes.map(([a, b]) => `${fmtArr(a)} / ${fmtArr(b)}`).join(' | ')}`);

  // 2. Lamp's colour wash over the whole frame:
  //    (i) uniform blue wash on a normal red take;
  //    (ii) blue wash on a dense 85% red take where only ~15% dark pockets turn blue.
  const washRes = SEEDS.map(seed => {
    const bg1 = redTake(seed), bg2 = redTake(seed + 10, { dense: true });
    const full = runSeries(16, rate, (k, t) => bg1(k, img => {
      const w = t >= 7 ? Math.min(1, (t - 7) / 1.5) : 0;
      if (w > 0) for (let i = 0; i < img.length; i += 3) img[i + 2] = Math.min(255, Math.round(img[i + 2] + 90 * w));
    }));
    const dense = runSeries(16, rate, (k, t) => bg2(k, img => {
      const w = t >= 7 ? Math.min(1, (t - 7) / 1.5) : 0;
      if (w > 0) for (let i = 0; i < img.length; i += 3) img[i + 2] = Math.min(255, Math.round(img[i + 2] + 75 * w));
    }));
    return [full, dense];
  });
  check('(b) lamp\'s colour wash over whole frame (normal AND dense red take): nothing said (3 seeds)',
    washRes.every(([a, b]) => a.arrivals.length === 0 && b.arrivals.length === 0),
    washRes.map(([a, b]) => `${fmtArr(a)} / ${fmtArr(b)}`).join(' | '));

  // 3. Grain and codec colour noise in the dark (pixel grain ±35 AND 4x4/8x8 blocky colour noise ±22).
  const noiseRes = SEEDS.map(seed => {
    const rnd1 = lcg(seed * 919 + 3), rnd2 = lcg(seed * 919 + 17);
    const grain = runSeries(15, rate, () => {
      const img = Buffer.alloc(W * H * 3);
      for (let i = 0; i < img.length; i += 3) {
        img[i] = Math.max(0, Math.min(255, Math.round(12 + 35 * (rnd1() * 2 - 1))));
        img[i + 1] = Math.max(0, Math.min(255, Math.round(12 + 35 * (rnd1() * 2 - 1))));
        img[i + 2] = Math.max(0, Math.min(255, Math.round(16 + 35 * (rnd1() * 2 - 1))));
      }
      return img;
    });
    const blocky = runSeries(15, rate, (k, t) => {
      const img = Buffer.alloc(W * H * 3);
      const amp = t >= 6 ? 22 : 6;
      for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) {
        const dr = 10 + amp * rnd2(), dg = 10 + amp * rnd2(), db = 12 + amp * 1.1 * rnd2();
        for (let dy = 0; dy < 8 && y + dy < H; dy++) for (let dx = 0; dx < 8 && x + dx < W; dx++) {
          const p = ((y + dy) * W + (x + dx)) * 3;
          img[p] = dr; img[p + 1] = dg; img[p + 2] = db;
        }
      }
      return img;
    });
    return [grain, blocky];
  });
  check('(b) grain and blocky codec colour noise in the dark: nothing said (3 seeds)',
    noiseRes.every(([a, b]) => a.arrivals.length === 0 && b.arrivals.length === 0),
    noiseRes.map(([a, b]) => `${fmtArr(a)} / ${fmtArr(b)}`).join(' | '));

  // 4. Small thing merely drifting in hue across a family's border:
  //    (i) stationary cyan (185°) drifting into blue (220°) across 200°;
  //    (ii) moving red (8°) drifting into orange (34°) across 20°.
  const driftRes = SEEDS.map(seed => {
    const bg1 = redTake(seed), bg2 = redTake(seed + 30);
    const stat = runSeries(18, rate, (k, t) => bg1(k, img => {
      const h = 185 + 35 * Math.max(0, Math.min(1, (t - 4) / 8));
      paintDisc(img, 0.82, 0.22, 0.015, hsvRgb(h, 0.85, 0.85));
    }));
    const mov = runSeries(18, rate, (k, t) => bg2(k, img => {
      const h = 8 + 26 * Math.max(0, Math.min(1, (t - 4) / 8));
      paintDisc(img, 0.15 + 0.03 * t, 0.80 - 0.01 * t, 0.015, hsvRgb(h, 0.85, 0.88));
    }));
    return [stat, mov];
  });
  check('(b) small thing drifting in hue across a family border (stationary AND moving): nothing said (3 seeds)',
    driftRes.every(([a, b]) => a.arrivals.length === 0 && b.arrivals.length === 0),
    driftRes.map(([a, b]) => `${fmtArr(a)} / ${fmtArr(b)}`).join(' | '));

  // 5. Thing already present moving around the frame.
  const moveRes = SEEDS.map(seed => {
    const bg = redTake(seed);
    return runSeries(16, rate, (k, t) => bg(k, img => {
      const fx = 0.5 + 0.35 * Math.cos(t * 0.45 + seed), fy = 0.5 + 0.32 * Math.sin(t * 0.35 + seed);
      paintDisc(img, fx, fy, 0.015, [25, 65, 225]);
    }));
  });
  check('(b) thing already present moving around: nothing said (3 seeds)',
    moveRes.every(r => r.arrivals.length === 0), moveRes.map(fmtArr).join(' | '));

  // 6. Brief flashes (0.5 s, 1.0 s, 1.75 s — all under ~2 s).
  const flashRes = SEEDS.map(seed => {
    const bg = redTake(seed);
    return runSeries(24, rate, (k, t) => bg(k, img => {
      const on = (t >= 5 && t < 5.5) || (t >= 11 && t < 12.0) || (t >= 17 && t < 18.75);
      if (on) paintDisc(img, 0.82, 0.22, 0.02, [25, 65, 225]);
    }));
  });
  check('(b) brief flashes (0.5 s, 1.0 s, 1.75 s): nothing said (3 seeds)',
    flashRes.every(r => r.arrivals.length === 0), flashRes.map(fmtArr).join(' | '));
}

// ─── (c) end to end through watchVideo on an ffmpeg clip ────────────────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watcharrive-'));
try {
  const FPS = 4, SEC = 36, file = path.join(dir, 'dye-arrive.webm');
  const warm = blobTake(5, [[230, 50, 20], [215, 30, 25], [240, 75, 25]], 0.35, W, H);
  const p = spawn(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '3M', '-an', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = new Promise((res, rej) => p.on('close', c => (c ? rej(new Error(`ffmpeg ${c}`)) : res())));
  for (let f = 0; f < FPS * SEC; f++) {
    const t = f / FPS;
    // Keep the blobs gently drifting near the left/centre so bottom right stays dark.
    const img = warm(14 * Math.sin(t / 6));
    if (t >= 12 && t < 28) {
      const grow = Math.min(1, (t - 12) / 3);
      const fadeOut = t > 27 ? Math.max(0, 28 - t) : 1;
      paintDisc(img, 0.82, 0.78, 0.005 + 0.015 * grow, [20, 65, 235], Math.min(1, grow * 2) * fadeOut);
    }
    if (!p.stdin.write(img)) await new Promise(r => p.stdin.once('drain', r));
  }
  p.stdin.end();
  await done;

  const out = path.join(dir, 'out');
  const r = await watchVideo(file, { out, rate: 4, frames: 8, quiet: true, liquid: false, faces: false, text: false, cadence: false });
  const arr = r.arrivals?.arrivals ?? [];
  const a0 = arr[0];
  check('(c) ffmpeg end to end: blue dye at 12–28 s in bottom right (~2%) found accurately',
    arr.length === 1 && a0.colour === 'blue' && near(a0.from, 12, 1) && near(a0.left, 28, 1)
      && a0.where.place === 'bottom right' && near(a0.where.x, 0.82, 0.06) && near(a0.where.y, 0.78, 0.06)
      && a0.peakShare >= 0.014 && a0.peakShare <= 0.032,
    fmtArr(r.arrivals));
  const sum = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
  const dj = JSON.parse(fs.readFileSync(path.join(out, 'design.json'), 'utf8'));
  const html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
  check('(c) summary.md prints small arrivals in the slow-changes lines',
    /- small arrivals /.test(sum) && /blue, grew to \d+\.\d+% of the frame, bottom right \(0\.8\d across, 0\.7\d down\), left at 0:2[78]\./.test(sum),
    sum.split('\n').filter(l => /small arrivals|bottom right/.test(l)).join(' | '));
  check('(c) design.json carries arrivals without lines',
    dj.arrivals?.arrivals?.length === 1 && dj.arrivals.arrivals[0].colour === 'blue' && !('lines' in dj.arrivals),
    JSON.stringify(dj.arrivals));
  const slowHtml = /<section id="slow">[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
  check('(c) report.html slow section carries the small arrival',
    /small arrivals/.test(slowHtml) && /blue, grew to/.test(slowHtml) && /bottom right/.test(slowHtml),
    slowHtml.includes('bottom right') ? 'present in #slow' : 'missing from #slow');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
