/**
 * Known answers for a clip's colour and detail set beside a show's
 * (scripts/watchbeside.mjs, PLAN R-394).
 *
 *   (a) pictures made here, each a known change to one made "show" (forty hard
 *       patches of six hues, some black, some bright, speckle in half of them):
 *       beside itself it holds; washed toward grey it is washed out; in one hue
 *       it has fewer hues; blurred it has softer edges and less fine detail;
 *       drained of colour it is weaker and greyed; mostly black, less of it is
 *       coloured; speckle that is new in every frame is not detail. A change of
 *       colour alone leaves the edges as sharp as they were.
 *   (b) the measures themselves: a blurred step's edge width follows its blur;
 *       bands of k hues count k; a grey ramp has no hues to count and a flat
 *       picture no edge; a small change is not called, a large one is; the
 *       verdict turns round when the two change places.
 *   (c) end to end on made clips, through the command: the words, the JSON,
 *       black bars left out, a note when the files differ in size, several
 *       shows at once, and the exit codes.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findFfmpeg } from './watch.mjs';
import { besideFrame, besideOf, besideCompare, besideRead, besideWeights } from './watchbeside.mjs';

let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const W = 480, H = 270;
// A value for a cell of a lattice, the same every time it is asked.
const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const hsv = (h, s, v) => { const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5) * 255, f(3) * 255, f(1) * 255]; };
const pic = (f, w = W, h = H) => { const b = Buffer.alloc(3 * w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); for (let k = 0; k < 3; k++) b[3 * (y * w + x) + k] = Math.max(0, Math.min(255, Math.round(c[k]))); } return b; };
// The show: forty patches of six hues, a fifth of them black, a tenth pale, hard edges, speckle in every other one.
const show = (o = {}) => (x, y) => {
  const cx = Math.floor(x / 60), cy = Math.floor(y / 54), id = cx + 8 * cy, r = hash(cx, cy, 7);
  let v = r < 0.2 ? 0 : 0.45 + 0.55 * hash(cx, cy, 3);
  if (id % 2 === 0 && v > 0) v *= 0.75 + 0.25 * (hash(Math.floor(x / 3), Math.floor(y / 3), 11) > 0.5 ? 1 : 0.3);
  return hsv(o.hue ?? (id % 6) / 6, r > 0.9 ? 0.15 : 0.9, v);
};
const blurPic = (b, s) => {
  const r = Math.ceil(3 * s), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))), t = k.reduce((a, c) => a + c), tmp = new Float32Array(3 * W * H), out = Buffer.alloc(3 * W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * b[3 * (y * W + Math.min(W - 1, Math.max(0, x + i))) + c]; tmp[3 * (y * W + x) + c] = v / t; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * tmp[3 * (Math.min(H - 1, Math.max(0, y + i)) * W + x) + c]; out[3 * (y * W + x) + c] = Math.round(v / t); }
  return out;
};
const map = (b, f) => { const o = Buffer.alloc(b.length); for (let i = 0; i < b.length; i += 3) { const c = f([b[i], b[i + 1], b[i + 2]], (i / 3) % W, Math.floor(i / 3 / W)); for (let k = 0; k < 3; k++) o[i + k] = Math.max(0, Math.min(255, Math.round(c[k]))); } return o; };
const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const drained = k => c => { const l = luma(c); return c.map(v => l + (v - l) * k); };
const washed = c => c.map(v => 120 + (v - 128) * 0.3);
const read = (a, b = a) => besideOf([besideFrame(a, b, W, H)]);
const n3 = v => (v == null ? 'none' : v.toFixed(3));
const say = c => `colour ${c.colour.verdict} ${c.colour.behind}/${c.colour.of}, detail ${c.detail.verdict} ${c.detail.behind}/${c.detail.of}`;
const of = (c, dim, key) => c[dim].measures.find(m => m.key === key);

// ─── (a) one show, changed in known ways ───
const base = pic(show()), B = read(base);
{
  const c = besideCompare(B, B);
  check('(a) a picture beside itself holds on both', c.colour.verdict === 'holds' && c.detail.verdict === 'holds' && c.colour.of === 5 && c.detail.of === 3 && c.colour.behind + c.colour.ahead + c.detail.behind + c.detail.ahead === 0, say(c));
  check('(a) and its two lines say so', c.lines.length === 2 && /^- colour holds/.test(c.lines[0]) && /^- detail holds/.test(c.lines[1]), c.lines[0]);
}
{
  const r = read(map(base, washed)), c = besideCompare(r, B);
  check('(a) washed toward grey: a short range that never reaches black', r.range < 0.3 && r.dark > 0.35 && B.range > 0.85 && B.dark < 0.05, `range ${n3(r.range)} from ${n3(r.dark)}, the show ${n3(B.range)} from ${n3(B.dark)}`);
  check('(a) washed: colour falls short, in those words', c.colour.verdict === 'short' && of(c, 'colour', 'range').clear === 'behind' && /Washed out beside it: tones from 0\.\d\d to 0\.\d\d of full against 0\.00 to 0\.\d\d/.test(c.lines[0]), c.lines[0].slice(0, 150));
}
{
  const r = read(pic(show({ hue: 0.02 }))), c = besideCompare(r, B);
  check('(a) the show in one hue counts one hue, the show about six', Math.abs(r.hues - 1) < 0.1 && B.hues > 5 && B.hues < 6.5, `${n3(r.hues)} and ${n3(B.hues)}`);
  check('(a) one hue: colour falls short on hues alone, strength the same', c.colour.verdict === 'short' && of(c, 'colour', 'hues').clear === 'behind' && of(c, 'colour', 'chroma').clear === null && /Fewer hues: 1\.00 against 5\.\d\d/.test(c.lines[0]), c.lines[0].slice(0, 120));
  check('(a) one hue: its edges and how much of the frame has detail are not called', of(c, 'detail', 'edge').clear === null && of(c, 'detail', 'cover').clear === null, say(c));
}
{
  const r = read(blurPic(base, 3)), c = besideCompare(r, B);
  check('(a) blurred by 3 px: edges read wide, the show\'s under a pixel', r.edge > 2 && r.edge < 4 && B.edge < 1, `${n3(r.edge)} px and ${n3(B.edge)} px`);
  check('(a) blurred: detail falls short on all three', c.detail.verdict === 'short' && c.detail.behind === 3 && /Softer edges: \d\.\d\d px against 0\.\d+ px/.test(c.lines[1]) && /Less fine detail/.test(c.lines[1]) && /Fine detail in less of the frame/.test(c.lines[1]), c.lines[1].slice(0, 170));
  check('(a) blurred: its tones and strength of colour are not called', of(c, 'colour', 'range').clear === null && of(c, 'colour', 'chroma').clear === null, say(c));
}
{
  const r = read(map(base, drained(0.2))), c = besideCompare(r, B);
  check('(a) drained of colour: weaker colour, less of the frame coloured', c.colour.verdict === 'short' && of(c, 'colour', 'chroma').clear === 'behind' && of(c, 'colour', 'coloured').clear === 'behind', c.lines[0].slice(0, 130));
  check('(a) drained: hues are not compared, and it is said greyed', r.hues === null && c.colour.of === 4 && /Hues not compared: the clip has almost no strong colour/.test(c.lines[0]) && /More of it greyed: \d+% of the lit picture is nearly colourless against \d+%/.test(c.lines[0]), c.colour.notes.join(' | '));
  check('(a) drained: its edges and how much of the frame has detail are not called', of(c, 'detail', 'edge').clear === null && of(c, 'detail', 'cover').clear === null, say(c));
}
{
  const r = read(map(base, (c, x, y) => (x > 150 && x < 330 && y > 80 && y < 190 ? c : [0, 0, 0]))), c = besideCompare(r, B);
  check('(a) mostly black: less of the frame strongly coloured', c.colour.verdict === 'short' && of(c, 'colour', 'coloured').clear === 'behind' && /Less of the frame strongly coloured: \d+% against \d+%/.test(c.lines[0]), c.lines[0].slice(0, 130));
  check('(a) mostly black: what is lit is as strong and its edges as sharp', of(c, 'colour', 'chroma').clear === null && of(c, 'detail', 'edge').clear === null, `chroma ${n3(r.chroma)} and ${n3(B.chroma)}, edge ${n3(r.edge)} and ${n3(B.edge)}`);
}
{
  const noise = s => map(base, (c, x, y) => c.map(v => v + 80 * (hash(x, y, s) - 0.5)));
  const r = read(noise(21), noise(22)), same = read(noise(21), noise(21)), c = besideCompare(r, B);
  check('(a) speckle new in every frame is not held, the same speckle twice is', r.held < 0.3 && same.held > 0.9, `held ${n3(r.held)} and ${n3(same.held)}`);
  check('(a) and it is not more detail than the clean picture', of(c, 'detail', 'amount').clear !== 'ahead' && of(c, 'detail', 'cover').clear !== 'ahead' && c.detail.verdict !== 'ahead' && same.amount > 2 * r.amount, `amount ${n3(r.amount)} (kept: ${n3(same.amount)}) against ${n3(B.amount)}`);
  // R-395: heavy speckle new in every frame must neither hide the picture's fine detail nor read as 0 px edges.
  check('(a) heavy new speckle keeps edges and amount within 30% of the clean picture',
    r.edge != null && Math.abs(r.edge - B.edge) <= 0.3 * B.edge && Math.abs(r.amount - B.amount) <= 0.3 * B.amount,
    `edge ${n3(r.edge)} against ${n3(B.edge)}, amount ${n3(r.amount)} against ${n3(B.amount)}`);
  const speckleOn = (img, s) => map(img, (c, x, y) => c.map(v => v + 80 * (hash(x, y, s) - 0.5)));
  const soft = blurPic(base, 3), softC = read(soft), softN = read(speckleOn(soft, 21), speckleOn(soft, 22));
  const flatN = read(speckleOn(pic(() => [120, 120, 120]), 21), speckleOn(pic(() => [120, 120, 120]), 22));
  check('(a) heavy new speckle leaves a blurred picture soft and a flat picture with no edge',
    softN.edge != null && Math.abs(softN.edge - softC.edge) <= 0.3 * softC.edge && flatN.edge === null && flatN.amount === 0,
    `blurred ${n3(softN.edge)} against ${n3(softC.edge)}, flat edge ${flatN.edge} amount ${n3(flatN.amount)}`);
}

// ─── (b) the measures ───
{
  const step = s => read(blurPic(pic(x => (x < 240 ? [30, 30, 200] : [230, 200, 40])), s)).edge;
  const e = [0.5, 1, 2, 3, 4, 6].map(step);
  check('(b) a blurred step: the wider the blur, the wider the edge', e.every((v, i) => i === 0 || v > e[i - 1] + 0.2), e.map(v => v.toFixed(2)).join(' '));
  check('(b) and near its blur: 1 px within 0.3, 2 px within 0.5, 4 px over 2.8', Math.abs(e[1] - 1) < 0.3 && Math.abs(e[2] - 2) < 0.5 && e[4] > 2.8 && e[4] < 4.5 && e[0] < 0.8, e.map(v => v.toFixed(2)).join(' '));
  const hues = k => read(pic(x => hsv((Math.floor(x / (W / k)) % k) / k, 0.9, 0.9))).hues, h = [1, 2, 3, 6, 12].map(hues);
  check('(b) bands of 1, 2, 3 and 6 hues count 1, 2, 3 and 6', Math.abs(h[0] - 1) < 0.1 && Math.abs(h[1] - 2) < 0.2 && Math.abs(h[2] - 3) < 0.2 && Math.abs(h[3] - 6) < 0.5, h.map(v => v.toFixed(2)).join(' '));
  check('(b) twelve hues count more than six', h[4] > 8.5 && h[4] <= 12, h[4].toFixed(2));
  const ramp = read(pic(x => [x / 2, x / 2, x / 2])), flat = read(pic(() => [90, 90, 90]));
  check('(b) a grey ramp has no hues to count, a flat picture no edge', ramp.hues === null && ramp.coloured === 0 && flat.edge === null && flat.cover === 0, `hues ${ramp.hues}, edge ${flat.edge}`);
  const flatC = besideCompare(flat, B);
  check('(b) no edge: said, and left out of the count', flatC.detail.of === 2 && /Edges not compared: the clip has no edge to measure/.test(flatC.lines[1]), flatC.lines[1].slice(0, 160));
  // The step: a measure is called only from a quarter more or less.
  const a = besideCompare(read(map(base, drained(0.9))), B), b = besideCompare(read(map(base, drained(0.6))), B);
  check('(b) a tenth less colour is not called, four tenths less is', of(a, 'colour', 'chroma').clear === null && a.colour.verdict === 'holds' && of(b, 'colour', 'chroma').clear === 'behind' && b.colour.verdict === 'short', `ratios ${of(a, 'colour', 'chroma').ratio.toFixed(2)} and ${of(b, 'colour', 'chroma').ratio.toFixed(2)}`);
  const wide = besideCompare(read(map(base, drained(0.6))), B, { ...besideWeights(), step: 3 });
  check('(b) with the step set to three times, the same picture holds', wide.colour.verdict === 'holds', say(wide));
  // Changing places turns every call round.
  const soft = read(blurPic(base, 3)), x = besideCompare(soft, B), y = besideCompare(B, soft);
  check('(b) changing places turns the verdict round', x.detail.verdict === 'short' && y.detail.verdict === 'ahead' && y.detail.ahead === x.detail.behind && x.detail.measures.every((m, i) => Math.abs(m.steps + y.detail.measures[i].steps) < 1e-9) && /Ahead: /.test(y.lines[1]), y.lines[1].slice(0, 120));
  const mixed = besideCompare({ ...B, hues: 2, contrast: B.contrast * 2 }, B);
  check('(b) behind on one and ahead on another is mixed', mixed.colour.verdict === 'mixed' && /colour is mixed \(behind on 1 of 5, ahead on 1\)/.test(mixed.lines[0]), mixed.lines[0].slice(0, 110));
  // R-399: hues per moment beside pooled hues, comparing like with like.
  const fourRgb = [[216, 109, 56], [101, 163, 60], [73, 144, 232], [205, 101, 164]];
  const shotFrames = fourRgb.map(c => { const p = pic(() => c); return besideFrame(p, p, W, H); });
  const allFourPic = pic(x => fourRgb[Math.floor((x * 4) / W)]);
  const allFourFrame = besideFrame(allFourPic, allFourPic, W, H);
  const shots4 = besideOf(shotFrames), take4 = besideOf([allFourFrame, allFourFrame, allFourFrame, allFourFrame]), take1 = besideOf([shotFrames[0], shotFrames[0], shotFrames[0], shotFrames[0]]);
  check('(b) four single-hue shots read 4 pooled and 1 a moment; a four-hue take reads 4 and 4',
    Math.abs(shots4.hues - 4) < 0.1 && Math.abs(shots4.huesMoment - 1) < 0.1 && Math.abs(take4.hues - 4) < 0.1 && Math.abs(take4.huesMoment - 4) < 0.1,
    `shots ${n3(shots4.hues)} pooled / ${n3(shots4.huesMoment)} a moment; take ${n3(take4.hues)} pooled / ${n3(take4.huesMoment)} a moment`);
  const sVsT = besideCompare(shots4, take4), tVsS = besideCompare(take1, shots4);
  check('(b) comparing multi-moment reads uses hues per moment, says why, and keeps pooled beside it',
    sVsT.colour.verdict === 'short' && of(sVsT, 'colour', 'hues')?.clear === 'behind' && sVsT.colour.hues?.used === 'huesMoment'
    && /per moment/.test(sVsT.lines[0]) && /pooled 4\.00 against 4\.00/.test(sVsT.lines[0]) && /cuts/.test(sVsT.lines[0])
    && tVsS.colour.verdict === 'holds' && of(tVsS, 'colour', 'hues')?.clear === null && /pooled 1\.00 against 4\.00/.test(tVsS.lines[0]),
    `${say(sVsT)} | ${sVsT.lines[0].slice(0, 180)} | ${tVsS.lines[0].slice(0, 180)}`);
  const legacyC = besideCompare({ ...shots4, hues: 2, huesMoment: undefined }, { ...take4, hues: 4, huesMoment: undefined });
  check('(b) without per-moment counts, comparison falls back to pooled hues and says why',
    legacyC.colour.hues?.used === 'hues' && of(legacyC, 'colour', 'hues')?.ours === 2 && /pooled/.test(legacyC.lines[0]) && /not given/.test(legacyC.lines[0]),
    legacyC.lines[0].slice(0, 160));
  const darkFrame = besideFrame(pic(() => [0, 0, 0]), pic(() => [0, 0, 0]), W, H);
  const withDark = besideOf([...shotFrames, darkFrame]), allDark = besideOf([darkFrame, darkFrame]);
  check('(b) colourless moments do not skew huesMoment, and a colourless clip leaves both null',
    Math.abs(withDark.hues - 4) < 0.1 && Math.abs(withDark.huesMoment - 1) < 0.1 && allDark.hues === null && allDark.huesMoment === null,
    `withDark ${n3(withDark.hues)} / ${n3(withDark.huesMoment)}, allDark ${allDark.hues} / ${allDark.huesMoment}`);
}

// ─── (c) end to end ───
const FPS = 12, ff = findFfmpeg(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beside-')), cli = path.join(path.dirname(fileURLToPath(import.meta.url)), 'watch.mjs');
// Two seconds of a picture drifting 2 px a frame; `vf` is ffmpeg's own filter over it (bars, size).
const clip = (name, frame, vf = null) => new Promise((ok, no) => {
  const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', ...(vf ? ['-vf', vf] : []), '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', file]);
  p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
  (async () => { for (let i = 0; i < 2 * FPS; i++) if (!p.stdin.write(frame(i))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
});
const run = (...args) => { const r = spawnSync(process.execPath, [cli, 'beside', ...args], { encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
try {
  const drift = i => pic((x, y) => show()(x + 2 * i, y));
  const [S, Wd, So, Bar, Big] = await Promise.all([
    clip('show.mp4', drift), clip('washed.mp4', i => map(drift(i), washed)), clip('soft.mp4', i => blurPic(drift(i), 3)),
    clip('barred.mp4', drift, 'pad=480:360:0:45:black'), clip('big.mp4', drift, 'scale=960:540:flags=neighbor'),
  ]);
  const a = run(Wd, S), la = a.out.trim().split('\n');
  check('(c) a washed clip beside the show: the heading and two lines', a.code === 0 && la.length === 3 && la[0] === 'washed.mp4 beside show.mp4' && /^- colour falls short \(behind on \d of \d, ahead on 0\)\..* Washed out beside it: tones from/.test(la[1]) && /^- detail /.test(la[2]), la.slice(0, 2).join(' / ').slice(0, 170));
  const b = run(So, S, '--json'), jb = b.code === 0 ? JSON.parse(b.out) : null, pb = jb?.pairs?.[0];
  check('(c) a soft clip: detail short in --json, with its numbers', jb?.reelreader === 'beside' && jb.clip.file === 'soft.mp4' && pb.show.file === 'show.mp4' && pb.detail.verdict === 'short' && pb.detail.behind === 3 && jb.clip.edge > 2 && pb.show.edge < 1.2 && jb.clip.size === '480x270' && jb.clip.fps === 12 && pb.lines.length === 2, pb ? `edge ${n3(jb.clip.edge)} against ${n3(pb.show.edge)}, ${pb.detail.behind} of ${pb.detail.of}` : b.err);
  const sOut = path.join(dir, 'same.json'), s = run(S, S, '--out', sOut), js = fs.existsSync(sOut) ? JSON.parse(fs.readFileSync(sOut, 'utf8')) : null;
  check('(c) the show beside itself holds, and --out writes the same read', s.code === 0 && /- colour holds/.test(s.out) && /- detail holds/.test(s.out) && js?.pairs?.[0]?.colour.verdict === 'holds' && js.pairs[0].notes.length === 0, s.out.split('\n')[1]);
  const bars = await besideRead({ ff, input: Bar }), plain = await besideRead({ ff, input: S }), cb = besideCompare(bars, plain);
  check('(c) black bars are found and left out: the barred show holds beside the show', bars.bars && Math.abs(bars.bars.top - 0.125) < 0.02 && Math.abs(bars.bars.bottom - 0.125) < 0.02 && plain.bars === null && cb.colour.verdict === 'holds' && cb.detail.verdict === 'holds' && Math.abs(bars.coloured - plain.coloured) < 0.05, `bars ${bars.bars ? `${bars.bars.top.toFixed(3)} top, ${bars.bars.bottom.toFixed(3)} bottom` : 'none'}; coloured ${n3(bars.coloured)} and ${n3(plain.coloured)}; ${say(cb)}`);
  const g = run(S, Big);
  check('(c) files of different sizes get a note', g.code === 0 && /- note: the files are not the same size \(480x270 against 960x540\)/.test(g.out), g.out.split('\n').find(l => /note/.test(l))?.slice(0, 110) ?? g.out);
  const m = run(Wd, S, So);
  check('(c) several shows: one block each and a count', m.code === 0 && /washed\.mp4 beside show\.mp4/.test(m.out) && /washed\.mp4 beside soft\.mp4/.test(m.out) && /^colour: falls short beside 2 of 2 shows$/m.test(m.out) && /^detail: falls short beside \d of 2 shows$/m.test(m.out), m.out.trim().split('\n').slice(-2).join(' / '));
  const txt = path.join(dir, 'not-a-clip.mp4'); fs.writeFileSync(txt, 'not a film');
  const e = [run(S), run(S, path.join(dir, 'nowhere.mp4')), run(S, S, '--nope'), run(S, S, '--out'), run(S, txt)];
  check('(c) a bad call exits 2 and says why', e.every(r => r.code === 2 && r.out === '') && /usage: reelreader beside/.test(e[0].err) && /no such file/.test(e[1].err) && /unknown option --nope/.test(e[2].err) && /--out needs a file/.test(e[3].err) && /^beside: /.test(e[4].err), e.map(r => r.code).join(' '));
  // R-399 end to end: 4 one-second single-hue shots vs a 4-second single take showing all 4 hues throughout.
  const clipSecs = (name, frame, secs) => new Promise((ok, no) => {
    const file = path.join(dir, name), p = spawn(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', file]);
    p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg ${c}`)) : ok(file)));
    (async () => { for (let i = 0; i < secs * FPS; i++) if (!p.stdin.write(frame(i))) await new Promise(r => p.stdin.once('drain', r)); p.stdin.end(); })();
  });
  const fourRgb = [[216, 109, 56], [101, 163, 60], [73, 144, 232], [205, 101, 164]];
  const shotPics = fourRgb.map(c => pic(() => c)), allFour = pic(x => fourRgb[Math.floor((x * 4) / W)]);
  const [FourShots, FourHues, OneHue] = await Promise.all([
    clipSecs('fourshots.mp4', i => shotPics[Math.min(3, Math.floor(i / FPS))], 4),
    clipSecs('fourhues.mp4', () => allFour, 4),
    clipSecs('onehue.mp4', () => shotPics[0], 4),
  ]);
  const fsr = await besideRead({ ff, input: FourShots }), fhr = await besideRead({ ff, input: FourHues });
  check('(c) made clip of four single-hue shots reads 4 pooled and 1 a moment; four-hue take reads 4 and 4',
    Math.abs(fsr.hues - 4) < 0.1 && Math.abs(fsr.huesMoment - 1) < 0.1 && Math.abs(fhr.hues - 4) < 0.1 && Math.abs(fhr.huesMoment - 4) < 0.1,
    `fourshots ${n3(fsr.hues)} / ${n3(fsr.huesMoment)}, fourhues ${n3(fhr.hues)} / ${n3(fhr.huesMoment)}`);
  const hDiff = run(FourShots, FourHues, '--json'), jh = hDiff.code === 0 ? JSON.parse(hDiff.out) : null;
  const hText = run(FourShots, FourHues), hLike = run(OneHue, FourShots);
  check('(c) beside tells the four-shot clip apart from the four-hue take, and holds a one-hue take beside the four-shot clip',
    jh?.pairs?.[0]?.colour.verdict === 'short' && jh.pairs[0].colour.hues?.used === 'huesMoment'
    && hText.code === 0 && /Fewer hues per moment: 1\.00 against 4\.00/.test(hText.out) && /pooled 4\.00 against 4\.00/.test(hText.out)
    && hLike.code === 0 && /- colour holds/.test(hLike.out) && /per moment \(1\.00 against 1\.00; pooled 1\.00 against 4\.00\)/.test(hLike.out),
    `${hText.out.split('\n')[1] ?? hText.err} | ${hLike.out.split('\n')[1] ?? hLike.err}`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(`\n${total - failed} of ${total} passed`);
process.exit(failed ? 1 : 0);
