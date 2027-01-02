#!/usr/bin/env node
/**
 * A still picture is not a title card (PLAN 47p-5c, 47p-5e, R-4).
 *
 *   node scripts/watchfaulttest.mjs
 *
 * The Footage read (scripts/watchfootage.mjs) drops title cards from every
 * read: spans that are still, mostly flat ground, with sharp edges crossing
 * the scanlines like letters, then gone. A liquid show on black passes every
 * one of those tests whenever it is still: the test set's frozen take lost
 * its whole five-second freeze as a "title span" (0:04.8 to 0:10.2), so the
 * motion reads never met it and the summary said "one steady pace"; the good
 * take lost three slow 0.4 s moments. The fix holds a card to being set
 * apart from the footage: its middle frame against the footage a second
 * outside it differs by far more than the footage changes in a second of
 * its own. This holds both sides of that line, on clips made here from the
 * test set's good take:
 *
 *   (a) a card (bars on black, letters as an 8-bit text detector sees them)
 *       spliced in from 4 to 7 s is still found and dropped, as one span
 *       from about 4 to 7 s; the slow moments beside it are not;
 *   (b) the same card faded in and out over a second each way is found too;
 *   (c) neither clip has a freeze or a turn: the card's three still seconds
 *       are a title, not a frozen picture (a dropped span reads no motion
 *       and freezes() must not take it for one), and nothing turns;
 *   (d) the test set's frozen and good takes keep every sample: no title
 *       span (before this fix, 3 spans each: 0:03.8–4.2, 0:04.8–10.2,
 *       0:15.3–15.7 on the frozen take; 0:03.8–4.2, 0:04.8–5.2, 0:10.3–10.7
 *       on the good one), and the frozen take's summary says its freeze;
 *   (e) a card at the start of a clip, cut to footage that changes fast
 *       (dark gradients sweeping 0.20 mean |dY| a second, more than the
 *       card differs from them over four), is still a card: one span, 0 to
 *       2 s, and no freeze. 0.2.1 read it as a two-second freeze (span none)
 *       because the bar a second away stood above any difference a card
 *       could make; it is now also set apart from every footage sample.
 *   (f) a film that opens on its own raised black (video level 24, not 16)
 *       for 2.4 s, then cuts to footage, has no freeze: nothing is shown, so
 *       nothing stopped (R-176; before, a freeze from 0:00.0 to 0:02.4).
 *   (g) a held picture weighs once in the design read (R-23): 2 s of a moving
 *       orange picture, its last frame held for 6 s more, then 2 s of a
 *       moving blue one, reads about half orange to red, as the moving picture is
 *       (before, 80%; after, 51%).
 *   (h) what is a still overlay and what is not (PLAN 47p-5e), on made
 *       frames: the rim of a round dish on a plain table is the picture's
 *       own edge (before, reelreader masked four pieces of the good take's); a logo over
 *       a moving picture is one, and so is one printed on the dish's table;
 *       a stretch where nothing moves is no evidence of one. The good take
 *       itself, read above, has none.
 *
 * Mutants (each tried, 2026-11-28, and each turned this red): the apart
 * test removed (d), the bar at 15 times the footage's own change (a, b), the
 * span's end frames compared in place of its middle (a: the card's span
 * began and ended on a slow sample of the take, and read as footage), apart
 * on either side in place of both (b: a slow moment after the fade-out read
 * as a card, 7.3 to 7.7 s), and freezes() running through a title's samples
 * (c: the spliced card read as a 3.3 s freeze). The nearest-sample test
 * removed turns (e) red (span none, a 0-2 s freeze); its bar at 10 times
 * does too (the card stands 9.3 times apart). About a minute and a half.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchVideo, findFfmpeg, FREEZE_READ, freezes } from './watch.mjs';
import { detectOverlays } from './watchfootage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SET = path.join(HERE, '..', 'skills', 'reelreader', 'testset');
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const within = (x, [a, b]) => Number.isFinite(x) && x >= a && x <= b;
const spans = r => (r.footage?.titleSpans ?? []).map(s => `${s.from.toFixed(1)}–${s.to.toFixed(1)}`).join(', ') || 'none';

const ff = findFfmpeg();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watchfault-'));
const good = path.join(SET, 'good-take.mp4');

// The card: three lines of "words", each five 3-pixel bars 7 apart, on black.
const bars = [];
for (const y of [110, 140, 170]) for (let x = 100; x < 380; x += 12) for (let i = 0; i < 5; i++, x += 7) bars.push(`drawbox=x=${x}:y=${y}:w=3:h=16:color=white:t=fill`);
const make = (file, args) => {
  const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-c:v', 'libvpx', '-b:v', '3M', '-an', file], { encoding: 'utf8' });
  if (r.status !== 0) { console.log(`FAIL could not make ${path.basename(file)}: ${r.stderr}`); process.exit(1); }
  return file;
};
const card = make(path.join(dir, 'card.webm'), ['-f', 'lavfi', '-i', `color=c=black:s=480x300:r=30:d=3,${bars.join(',')},format=yuv420p`]);
const fit = 'scale=480:300,setsar=1,fps=30,format=yuv420p';
const spliced = make(path.join(dir, 'spliced.webm'), ['-i', good, '-i', card, '-filter_complex',
  `[0:v]trim=0:4,setpts=PTS-STARTPTS,${fit}[a];[1:v]${fit}[b];[0:v]trim=4:9,setpts=PTS-STARTPTS,${fit}[c];[a][b][c]concat=n=3:v=1[o]`, '-map', '[o]']);
const faded = make(path.join(dir, 'faded.webm'), ['-i', good, '-i', card, '-filter_complex',
  `[0:v]trim=0:5,setpts=PTS-STARTPTS,${fit}[a];[1:v]${fit}[b];[0:v]trim=5:10,setpts=PTS-STARTPTS,${fit}[c];[a][b]xfade=transition=fade:duration=1:offset=4[ab];[ab][c]xfade=transition=fade:duration=1:offset=6[o]`, '-map', '[o]']);

const opening = make(path.join(dir, 'opening.webm'), ['-f', 'lavfi', '-i', `color=c=black:s=480x300:r=30:d=2,${bars.join(',')},format=yuv420p`,
  '-f', 'lavfi', '-i', 'gradients=s=480x300:r=30:d=4:speed=0.1:n=4:c0=0x101010:c1=0x705030:c2=0x203040:c3=0x907060',
  '-filter_complex', `[0:v]${fit}[a];[1:v]${fit}[b];[a][b]concat=n=2:v=1[o]`, '-map', '[o]']);

const watch = (file, name, liquid = null) => watchVideo(file, { out: path.join(dir, name), quiet: true, report: false, liquid });

// (a) and (c): the spliced card.
const s = await watch(spliced, 'spliced');
const ss = s.footage?.titleSpans ?? [];
check('(a) a card spliced in from 4 to 7 s is one title span, about 4 to 7 s', ss.length === 1 && within(ss[0].from, [3.6, 4.3]) && within(ss[0].to, [6.8, 7.4]), spans(s));
check('(c) the spliced card is no freeze and no turn', !s.freezes?.length && !s.design.physics?.turn, `freezes ${JSON.stringify(s.freezes)}, turn ${!!s.design.physics?.turn}`);

// (b) and (c): the faded card. The fades are dissolves; the card fully up
// runs 5 to 6 s.
const f = await watch(faded, 'faded');
const fs2 = f.footage?.titleSpans ?? [];
check('(b) a card faded in and out is one title span, inside 4.5 to 6.5 s', fs2.length === 1 && within(fs2[0].from, [4.5, 5.5]) && within(fs2[0].to, [5.5, 6.5]), spans(f));
check('(c) the faded card is no freeze and no turn', !f.freezes?.length && !f.design.physics?.turn, `freezes ${JSON.stringify(f.freezes)}, turn ${!!f.design.physics?.turn}`);

// (d): the test set's takes keep every sample.
const fz = await watch(path.join(SET, 'frozen-take.mp4'), 'frozen', true);
const gd = await watch(good, 'good', true);
check('(d) the frozen take keeps its freeze: no title span (was 3)', !(fz.footage?.titleSpans ?? []).length, spans(fz));
check('(d) the good take keeps its slow moments: no title span (was 3)', !(gd.footage?.titleSpans ?? []).length, spans(gd));
const sum = fs.readFileSync(path.join(fz.out, 'summary.md'), 'utf8');
const z = freezes(fz, FREEZE_READ);
check('(d) the frozen take\'s summary names its freeze, 5.0 to 10.1 s, and its Overall does not say "one steady pace from start to end"',
  z.length === 1 && within(z[0].from, [4.8, 5.3]) && within(z[0].to, [9.8, 10.3]) && /^- freezes: the picture stands still 0:05/m.test(sum) && /It freezes from 0:05/.test(sum) && !/steady pace from start to end/.test(sum),
  `${z.map(q => `${q.from.toFixed(1)}–${q.to.toFixed(1)}`).join(', ')}; ${(/^- freezes: .*/m.exec(sum) ?? ['no freezes line'])[0]}`);

// (e): a card at the start, cut to fast footage.
const op = await watch(opening, 'opening');
const os2 = op.footage?.titleSpans ?? [];
check('(e) a card at the start cut to fast footage is one title span, 0 to 2 s, and no freeze (0.2.1: none, a 0–2 s freeze)',
  os2.length === 1 && within(os2[0].from, [0, 0.3]) && within(os2[0].to, [1.7, 2.3]) && !op.freezes?.length,
  `${spans(op)}; freezes ${JSON.stringify(op.freezes)}`);

// (f): a raised black before the picture.
const raised = path.join(dir, 'raised.mp4');
spawnSync(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.4', '-i', path.join(SET, 'general-film.mp4'), '-filter_complex',
  '[0:v]format=yuv420p,geq=lum=24:cb=128:cr=128[a];[1:v]scale=480:270,setsar=1,fps=30,format=yuv420p[b];[a][b]concat=n=2:v=1:a=0', '-t', '8', '-c:v', 'libx264', '-crf', '20', raised], { stdio: 'inherit' });
const rb = await watch(raised, 'raised');
check('(f) a film opening on 2.4 s of raised black: brightness 0.03 and no freeze (before, 0.0–2.4 s)', within(rb.rows[10]?.lum, [0.025, 0.04]) && !rb.freezes?.length, `brightness ${rb.rows[10]?.lum.toFixed(3)}, freezes ${JSON.stringify(rb.freezes)}`);

// (g): a long freeze between two colours.
const twoHue = path.join(dir, 'twohue.mp4');
spawnSync(findFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=30:duration=2', '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=30:duration=2', '-filter_complex',
  '[0:v]colorize=hue=30:saturation=0.7:lightness=0.5,tpad=stop_mode=clone:stop_duration=6[a];[1:v]colorize=hue=220:saturation=0.7:lightness=0.5[b];[a][b]concat=n=2:v=1:a=0,format=yuv420p', '-c:v', 'libx264', '-crf', '20', twoHue], { stdio: 'inherit' });
const th = await watch(twoHue, 'twohue');
const orange = th.design.hues.filter(([n]) => ['red', 'orange', 'yellow'].includes(n)).reduce((s, [, v]) => s + v, 0);
check('(g) orange to red held for 6 of 10 s, moving for 2 as blue does: the freeze is named and the hues read about half orange, not four fifths (R-23)', th.freezes?.length === 1 && within(th.freezes[0].seconds, [5.7, 6.4]) && within(orange, [0.42, 0.58]), `freeze ${th.freezes?.[0]?.seconds.toFixed(1)} s, orange ${orange.toFixed(2)}, over ${th.design.samples} samples`);

// (h): overlays, on made frames.
{
  const W = 160, H = 90, MARK = 'x.xx.x.xx.xxx.x';
  const make = (n, colour) => Array.from({ length: n }, (_, k) => {
    const px = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = colour(x, y, k); px[(y * W + x) * 3] = px[(y * W + x) * 3 + 1] = px[(y * W + x) * 3 + 2] = v; }
    return px;
  });
  const liquid = (x, y, k) => 120 + 70 * Math.sin((x + 3 * k) / 7) * Math.cos((y - 2 * k) / 9);
  const mark = (x0, y0) => (x, y) => (x >= x0 && x < x0 + MARK.length && y >= y0 && y < y0 + 8 && MARK[x - x0] === 'x');
  const dish = (x, y, k) => { const r = Math.hypot(x - 80, y - 45); return r > 40 ? 14 : r > 38 ? 170 : liquid(x, y, k); };
  const boxes = fr => detectOverlays(fr, null, new Array(fr.length).fill(false), W, H).boxes;
  const say = b => b.map(v => [v.x, v.y, v.w, v.h].map(q => q.toFixed(2)).join(' ')).join('; ') || 'none';
  const rim = boxes(make(40, dish));
  check('(h) a dish on a plain table: its rim is no overlay', rim.length === 0, say(rim));
  const over = mark(120, 70), badge = (x, y) => x >= 116 && x < 139 && y >= 67 && y < 81;
  const logo = boxes(make(40, (x, y, k) => (over(x, y) ? 250 : badge(x, y) ? 60 : liquid(x, y, k))));
  check('(h) a logo over a moving picture is one, where it is', logo.length === 1 && within(logo[0].x, [0.7, 0.77]) && within(logo[0].y, [0.72, 0.8]), say(logo));
  const beside = mark(8, 6), printed = boxes(make(40, (x, y, k) => (beside(x, y) ? 250 : dish(x, y, k))));
  check('(h) a logo printed on the dish\'s table is one, and still not the rim', printed.length === 1 && printed[0].x < 0.1 && printed[0].w < 0.15, say(printed));
  // 75 samples held, then 25 moving; the right quarter, hard-edged,
  // steps along every other one, so each of its pixels stands still in three
  // moving samples of four, and with the held ones counted in 94 of 100.
  const hold = boxes(make(100, (x, y, k) => { const j = Math.max(0, k - 75); return x < 120 ? liquid(x, y, 3 * j) : ((x + 4 * (j >> 1)) >> 3) % 2 ? 90 : 122; }));
  check('(h) a picture held for three quarters of the clip gives its slow part no overlay', hold.length === 0, say(hold));
}
const still2 = r => (r.footage?.overlays ?? []).map(b => [b.x, b.y, b.w, b.h].map(v => v.toFixed(2)).join(' ')).join(', ') || 'none';
check('(h) the good take and the frozen take have no still overlay (before, 4 each)', !gd.footage?.overlays?.length && !fz.footage?.overlays?.length, `${still2(gd)}; ${still2(fz)}`);

// (i): a title card that comes up out of its own black (R-360). White letters
// on raised black (video level 24) and on true black, held 2.8 to 5.4 s:
// blank black is no picture, so comparing the card to it hid the card from
// detectTitleSpans() and left the raised-black card as a freeze. A dark
// picture with no letters held for the same span stays a freeze.
{
  const hello = path.join(HERE, 'testdata', 'text', 'hello.png');
  const film = path.join(SET, 'general-film.mp4');
  const enc = (name, args) => {
    const out = path.join(dir, name);
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-t', '8', '-c:v', 'libx264', '-crf', '20', out], { encoding: 'utf8' });
    if (r.status !== 0) { console.log(`FAIL could not make ${name}: ${r.stderr}`); process.exit(1); }
    return out;
  };
  const cardRaised = enc('card-raised.mp4', ['-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.8', '-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.6', '-i', hello, '-i', film,
    '-filter_complex', '[0:v]format=yuv420p,geq=lum=24:cb=128:cr=128[a];[1:v]format=yuv420p,geq=lum=24:cb=128:cr=128[b0];[2:v]scale=480:-1[ov];[b0][ov]overlay=x=(W-w)/2:y=(H-h)/2:format=auto,format=yuv420p[b];[3:v]scale=480:270,setsar=1,fps=30,format=yuv420p[c];[a][b][c]concat=n=3:v=1:a=0']);
  const cardBlack = enc('card-black.mp4', ['-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.8', '-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.6', '-i', hello, '-i', film,
    '-filter_complex', '[0:v]format=yuv420p[a];[1:v]format=yuv420p[b0];[2:v]scale=480:-1[ov];[b0][ov]overlay=x=(W-w)/2:y=(H-h)/2:format=auto,format=yuv420p[b];[3:v]scale=480:270,setsar=1,fps=30,format=yuv420p[c];[a][b][c]concat=n=3:v=1:a=0']);
  const cardRaisedOnly = enc('card-raised-only.mp4', ['-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.8', '-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.6', '-i', hello, '-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.6',
    '-filter_complex', '[0:v]format=yuv420p,geq=lum=24:cb=128:cr=128[a];[1:v]format=yuv420p,geq=lum=24:cb=128:cr=128[b0];[2:v]scale=480:-1[ov];[b0][ov]overlay=x=(W-w)/2:y=(H-h)/2:format=auto,format=yuv420p[b];[3:v]format=yuv420p,geq=lum=24:cb=128:cr=128[c];[a][b][c]concat=n=3:v=1:a=0']);
  const darkBox = enc('dark-box.mp4', ['-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.8', '-f', 'lavfi', '-i', 'color=c=black:s=480x270:r=30:d=2.6', '-i', film,
    '-filter_complex', '[0:v]format=yuv420p,geq=lum=24:cb=128:cr=128[a];[1:v]format=yuv420p,geq=lum=24:cb=128:cr=128,drawbox=x=180:y=100:w=120:h=70:color=0x505050:t=fill[b];[2:v]scale=480:270,setsar=1,fps=30,format=yuv420p[c];[a][b][c]concat=n=3:v=1:a=0']);
  const cr = await watch(cardRaised, 'card-raised');
  const cb = await watch(cardBlack, 'card-black');
  const co = await watch(cardRaisedOnly, 'card-raised-only');
  const db = await watch(darkBox, 'dark-box');
  const oneCard = r => { const ts = r.footage?.titleSpans ?? []; return ts.length === 1 && within(ts[0].from, [2.6, 3.0]) && within(ts[0].to, [5.2, 5.6]) && !r.freezes?.length; };
  check('(i) white letters on raised black (2.8 to 5.4 s) read as one title span and no freeze (R-360)', oneCard(cr), `${spans(cr)}; freezes ${JSON.stringify(cr.freezes)}`);
  check('(i) white letters on true black (2.8 to 5.4 s) read as one title span and no freeze (R-360)', oneCard(cb), `${spans(cb)}; freezes ${JSON.stringify(cb.freezes)}`);
  check('(i) white letters between raised black and raised black (2.8 to 5.4 s) read as one title span and no freeze (R-360)', oneCard(co), `${spans(co)}; freezes ${JSON.stringify(co.freezes)}`);
  check('(i) a dark picture with no letters held after raised black (2.8 to 5.4 s) is still a freeze (R-360)',
    !(db.footage?.titleSpans ?? []).length && db.freezes?.length === 1 && within(db.freezes[0].from, [2.6, 3.0]) && within(db.freezes[0].to, [5.2, 5.6]),
    `${spans(db)}; freezes ${JSON.stringify(db.freezes)}`);
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} ${failed ? 'FAIL' : 'ok'}`);
process.exit(failed ? 1 : 0);
