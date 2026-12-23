#!/usr/bin/env node
/**
 * Known answers for the people (body) detector (scripts/watchpeople.mjs,
 * PLAN R-160).
 *
 *   (a) the new ONNX operators added to watchscale.mjs's runner (no model
 *       needed): LeakyRelu, multi-output Split, padded MaxPool (with negative
 *       values so missing padding behaves as -Infinity), bilinear Resize with
 *       pytorch_half_pixel and explicit sizes, and the contiguous block-copy
 *       Transpose fast path ([0, 2, 1, 3, 4]);
 *   (b) hand-worked distribution-focal decode (dflDecode), NMS (nms), and
 *       full tensor decode (decodeNanodet) with no model needed;
 *   (c) shot/clip people summary, body-derived shot scale (including aspect
 *       ratio capping for tall narrow bodies), wording across
 *       scaleSummary/scaleLines ("an extreme close-up", "a full shot",
 *       "a long shot"), persistence bar (at least half the frames, at least
 *       two where there are two), mixed face+body single summary line,
 *       skipped liquid wording, hookRead (score unchanged at 0), and
 *       storyBrief;
 *   (d) the model file rules: pinned SHA-256 and fixed commit, bad override
 *       refused, offline error says why and what to do;
 *   (e) when the model can be had (REELREADER_PEOPLE_MODEL or cache):
 *       scripts/testdata/portrait.jpg and profile.jpg find a person; made
 *       known-answer pictures and made liquid-like textures find none; reports
 *       each liquid-like texture's best score and the added time per frame;
 *       talking-head shot skips body detector (0 runs); end-to-end liquid
 *       mode check on the three testset takes (good-take, frozen-take,
 *       turned-take with --liquid): body detector never runs, summary says
 *       nothing of people, design.json says why it was not read. Where the
 *       model cannot be had, prints a plain "not run" line and still passes.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findFfmpeg, watchVideo } from './watch.mjs';
import { INPUT_H, loadDetector, modelBytes, runOnnx, scaleRead, scaleSummary } from './watchscale.mjs';
import {
  INPUT_SIZE,
  NUM_CLASSES,
  PEOPLE_MODEL,
  REG_MAX,
  bodyScaleOf,
  decodeNanodet,
  detectPeople,
  dflDecode,
  loadPeople,
  nms,
  peopleLines,
  peopleRead,
} from './watchpeople.mjs';
import { hookRead } from './watchhook.mjs';
import { storyBrief } from './watchstory.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const near = (a, b, tol = 1e-5) => a != null && Math.abs(a - b) <= tol;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORTRAIT = path.join(HERE, 'testdata', 'portrait.jpg');
const PROFILE = path.join(HERE, 'testdata', 'profile.jpg');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-people-'));

// ─── (a) hand-worked ONNX operators ─────────────────────────────────────────
{
  const graph = (nodes, init = [], outputs = ['out']) => ({
    nodes,
    init: new Map(init.map(t => [t.name, t])),
    inputs: ['x'],
    outputs,
  });

  // LeakyRelu with alpha 0.1
  const lr = runOnnx(
    graph([{ op: 'LeakyRelu', inputs: ['x'], outputs: ['out'], attrs: { alpha: 0.1 } }]),
    { shape: [1, 4], data: new Float32Array([-10, -0.5, 0, 3]) },
  ).out;
  check('(a) LeakyRelu handles negative, zero and positive values',
    near(lr.data[0], -1) && near(lr.data[1], -0.05) && near(lr.data[2], 0) && near(lr.data[3], 3),
    Array.from(lr.data).join(', '));

  // Split along axis 1 with unequal lengths [2, 1]
  const sp = runOnnx(
    graph([{ op: 'Split', inputs: ['x'], outputs: ['a', 'b'], attrs: { axis: 1, split: [2, 1] } }], [], ['a', 'b']),
    { shape: [1, 3, 2], data: new Float32Array([1, 2, 3, 4, 5, 6]) },
  );
  check('(a) Split writes both outputs with exact shapes and values',
    sp.a.shape.join('x') === '1x2x2' && sp.b.shape.join('x') === '1x1x2'
    && Array.from(sp.a.data).join(',') === '1,2,3,4'
    && Array.from(sp.b.data).join(',') === '5,6',
    `a=${Array.from(sp.a.data)} b=${Array.from(sp.b.data)}`);

  // Padded MaxPool 3x3 stride 2 pad 1 on a 3x3 all-negative plane:
  // padding must act as -Infinity, not 0.
  const mp = runOnnx(
    graph([{ op: 'MaxPool', inputs: ['x'], outputs: ['out'], attrs: { kernel_shape: [3, 3], strides: [2, 2], pads: [1, 1, 1, 1], ceil_mode: 0 } }]),
    { shape: [1, 1, 3, 3], data: new Float32Array([-9, -8, -7, -6, -5, -4, -3, -2, -1]) },
  ).out;
  check('(a) padded MaxPool ignores out-of-bounds taps (-Infinity pad)',
    mp.shape.join('x') === '1x1x2x2' && Array.from(mp.data).join(',') === '-5,-4,-2,-1',
    Array.from(mp.data).join(', '));

  // Bilinear Resize (pytorch_half_pixel) from 1x1x2x2 to 1x1x4x4 with explicit sizes
  // [1, 2; 3, 4] -> o=0..3 map to in=[0, 0.25, 0.75, 1]
  const rs = runOnnx(
    graph(
      [{ op: 'Resize', inputs: ['x', 'roi', 'scales', 'sizes'], outputs: ['out'], attrs: { mode: 'linear', coordinate_transformation_mode: 'pytorch_half_pixel' } }],
      [
        { name: 'roi', dims: [0], data: new Float32Array(0) },
        { name: 'scales', dims: [0], data: new Float32Array(0) },
        { name: 'sizes', dims: [4], data: [1, 1, 4, 4] },
      ],
    ),
    { shape: [1, 1, 2, 2], data: new Float32Array([1, 2, 3, 4]) },
  ).out;
  const wantRow0 = [1, 1.25, 1.75, 2], wantRow1 = [1.5, 1.75, 2.25, 2.5];
  check('(a) bilinear Resize pytorch_half_pixel matches hand-worked values',
    rs.shape.join('x') === '1x1x4x4'
    && wantRow0.every((v, i) => near(rs.data[i], v))
    && wantRow1.every((v, i) => near(rs.data[4 + i], v))
    && near(rs.data[15], 4),
    Array.from(rs.data.slice(0, 8)).join(', '));

  // 5D Transpose block-copy fast path (channel shuffle [0, 2, 1, 3, 4])
  const tr = runOnnx(
    graph([{ op: 'Transpose', inputs: ['x'], outputs: ['out'], attrs: { perm: [0, 2, 1, 3, 4] } }]),
    { shape: [1, 2, 2, 1, 2], data: new Float32Array([10, 11, 20, 21, 30, 31, 40, 41]) },
  ).out;
  check('(a) 5D channel-shuffle Transpose copies contiguous blocks correctly',
    tr.shape.join('x') === '1x2x2x1x2' && Array.from(tr.data).join(',') === '10,11,30,31,20,21,40,41',
    Array.from(tr.data).join(', '));
}

// ─── (b) hand-worked dflDecode, nms, decodeNanodet ──────────────────────────
{
  // Uniform logits -> expectation over 0..7 is 3.5 for each side
  const uniform = new Float32Array(32).fill(0);
  const ud = dflDecode(uniform, 0, 7);
  check('(b) dflDecode uniform logits give 3.5 per side', ud.every(v => near(v, 3.5)), ud.join(', '));

  // Peaked logits at bins [2, 5, 1, 6]
  const peaked = new Float32Array(32).fill(-20);
  [2, 5, 1, 6].forEach((bin, side) => { peaked[side * 8 + bin] = 20; });
  const pd = dflDecode(peaked, 0, 7);
  check('(b) dflDecode peaked logits match target bins',
    near(pd[0], 2) && near(pd[1], 5) && near(pd[2], 1) && near(pd[3], 6),
    pd.map(v => v.toFixed(3)).join(', '));

  // NMS: high-overlap box dropped, distinct box kept, sorted best first
  const kept = nms([
    { x: 10, y: 10, w: 50, h: 100, score: 0.7 },
    { x: 12, y: 12, w: 50, h: 100, score: 0.9 },
    { x: 120, y: 10, w: 40, h: 90, score: 0.8 },
  ], 0.45);
  check('(b) NMS keeps best and suppresses overlapping box',
    kept.length === 2 && kept[0].score === 0.9 && kept[1].score === 0.8,
    kept.map(b => `${b.score}@${b.x}`).join(', '));

  // Full decodeNanodet on hand-worked stride-32 tensors (13x13 = 169 cells)
  const cells = 13 * 13;
  const cls = { shape: [1, cells, NUM_CLASSES], data: new Float32Array(cells * NUM_CLASSES) };
  const reg = { shape: [1, cells, 4 * (REG_MAX + 1)], data: new Float32Array(cells * 32).fill(-20) };
  // Put a person (class 0) at row=6, col=6 (cell 84) -> cx=208, cy=208
  const idx = 6 * 13 + 6;
  cls.data[idx * NUM_CLASSES + 0] = 0.85;
  // Neighbouring duplicate box at row=6, col=7 -> suppressed by NMS
  const dup = 6 * 13 + 7;
  cls.data[dup * NUM_CLASSES + 0] = 0.65;
  // Put a non-person (class 1) at row=2, col=2 with score 0.99 -> ignored
  cls.data[(2 * 13 + 2) * NUM_CLASSES + 1] = 0.99;
  for (const c of [idx, dup]) {
    // Bins [2, 2, 2, 3] -> dl=64, dt=64, dr=64, db=96 (w=128, h=160)
    // Duplicate shifted by 32 px has IoU = 96 / 160 = 0.60 > 0.45, so NMS drops it.
    [2, 2, 2, 3].forEach((bin, side) => { reg.data[c * 32 + side * 8 + bin] = 20; });
  }
  // Pretend frame is 416x208, centred letterbox scale=1, ox=0, oy=104
  const boxes = decodeNanodet({ cls, reg }, { scale: 1, ox: 0, oy: 104, W: 416, H: 208, minScore: 0.55, nmsIou: 0.45 });
  check('(b) decodeNanodet decodes class 0, un-letterboxes, clips and runs NMS',
    boxes.length === 1 && near(boxes[0].x, 144, 1e-2) && near(boxes[0].y, 40, 1e-2)
    && near(boxes[0].w, 128, 1e-2) && near(boxes[0].h, 160, 1e-2) && near(boxes[0].score, 0.85),
    JSON.stringify(boxes));
}

// ─── (c) summary, body-derived shot scale, and wording ──────────────────────
{
  const named = [[0.98, 'extreme close-up'], [0.92, 'close-up'], [0.75, 'medium close-up'], [0.5, 'medium'], [0.25, 'full'], [0.1, 'long'], [null, 'no person']];
  check('(c) bodyScaleOf names every scale band',
    named.every(([v, n]) => bodyScaleOf(v).name === n),
    named.map(([v]) => bodyScaleOf(v).name).join(', '));

  // Hand-worked box width-to-height ratios: a standing body fills height
  // narrowly (0.3 to 0.45 wide for its height), while head and shoulders are
  // near 1 or wider.
  const ratioCases = [
    ['standing man 99% height (w/h 0.35)', 0.99, 112 / 317, 'full', 'wide'],
    ['standing figure 99% height (w/h 0.45)', 0.99, 0.45, 'full', 'wide'],
    ['standing figure 85% height (w/h 0.38)', 0.85, 0.38, 'full', 'wide'],
    ['distant standing figure 15% height (w/h 0.35)', 0.15, 0.35, 'long', 'wide'],
    ['cropped torso 99% height (w/h 0.65)', 0.99, 0.65, 'medium close-up', 'medium'],
    ['head and shoulders 99% height (w/h 1.05)', 0.99, 1.05, 'extreme close-up', 'close'],
    ['pasted 0.45 close-up (w/h 0.924)', 0.988, 0.924, 'extreme close-up', 'close'],
    ['portrait-proportioned 43.8% (w/h 0.772)', 0.438, 0.772, 'medium', 'medium'],
    ['portrait-proportioned 25% (w/h 0.754)', 0.25, 0.754, 'full', 'wide'],
  ];
  check('(c) bodyScaleOf caps narrow tall boxes by width-to-height ratio',
    ratioCases.every(([, share, ratio, name, coarse]) => {
      const got = bodyScaleOf(share, ratio);
      return got.name === name && got.coarse === coarse;
    }),
    ratioCases.map(([label, share, ratio]) => `${label}->${bodyScaleOf(share, ratio).name}`).join('; '));

  // Wording: "an extreme close-up", "a full shot", "a long shot" (for faces and bodies)
  const wordingCases = [
    [{ n: 1, start: 0, length: 3, scale: 'extreme close-up', coarse: 'close', face: 0.7 }, /an extreme close-up \(/],
    [{ n: 1, start: 0, length: 3, scale: 'extreme close-up, from a body, no face showing', coarse: 'close', scaleFrom: 'body', face: null, body: 0.98 }, /an extreme close-up, from a body, no face showing/],
    [{ n: 1, start: 0, length: 3, scale: 'full', coarse: 'wide', face: 0.08 }, /a full shot \(/],
    [{ n: 1, start: 0, length: 3, scale: 'full, from a body, no face showing', coarse: 'wide', scaleFrom: 'body', face: null, body: 0.99 }, /a full shot, from a body, no face showing/],
    [{ n: 1, start: 0, length: 3, scale: 'long', coarse: 'wide', face: 0.03 }, /a long shot \(/],
    [{ n: 1, start: 0, length: 3, scale: 'long, from a body, no face showing', coarse: 'wide', scaleFrom: 'body', face: null, body: 0.15 }, /a long shot, from a body, no face showing/],
  ];
  check('(c) scaleLines uses "an extreme close-up", "a full shot", "a long shot"',
    wordingCases.every(([shot, re]) => re.test(scaleSummary([shot]).lines[0])),
    wordingCases.map(([shot]) => scaleSummary([shot]).lines[0]).join(' | '));

  // Persistence bar: at least half the frames looked at, and at least two where there are two
  const singleShot = [{ n: 1, start: 0, length: 4 }];
  const twoFrOneBody = peopleRead(singleShot, [[{ H: 320, faces: [], people: [{ w: 120, h: 200 }] }, { H: 320, faces: [], people: [] }]]);
  const twoFrTwoBodies = peopleRead(singleShot, [[{ H: 320, faces: [], people: [{ w: 120, h: 200 }] }, { H: 320, faces: [], people: [{ w: 120, h: 210 }] }]]);
  const threeFrOneBody = peopleRead(singleShot, [[{ H: 320, faces: [], people: [{ w: 120, h: 200 }] }, { H: 320, faces: [], people: [] }, { H: 320, faces: [], people: [] }]]);
  const threeFrTwoBodies = peopleRead(singleShot, [[{ H: 320, faces: [], people: [{ w: 120, h: 200 }] }, { H: 320, faces: [], people: [{ w: 120, h: 210 }] }, { H: 320, faces: [], people: [] }]]);
  const fourFrOneBody = peopleRead(singleShot, [[{ H: 320, faces: [], people: [{ w: 120, h: 200 }] }, { H: 320, faces: [], people: [] }, { H: 320, faces: [], people: [] }, { H: 320, faces: [], people: [] }]]);
  check('(c) persistence bar drops 1-of-2, 1-of-3 and 1-of-4 body hits, keeps 2-of-2 and 2-of-3',
    twoFrOneBody.framesWithPerson === 0 && twoFrOneBody.seenFromBehindFrames === 0 && twoFrOneBody.perShot[0].body === null && twoFrOneBody.mostPeople === 0
    && twoFrTwoBodies.framesWithPerson === 2 && twoFrTwoBodies.seenFromBehindFrames === 2 && twoFrTwoBodies.perShot[0].seenFromBehind === true
    && threeFrOneBody.framesWithPerson === 0 && threeFrOneBody.perShot[0].body === null
    && threeFrTwoBodies.framesWithPerson === 2 && threeFrTwoBodies.perShot[0].seenFromBehind === true
    && fourFrOneBody.framesWithPerson === 0 && fourFrOneBody.perShot[0].body === null,
    `1/2=${twoFrOneBody.framesWithPerson} 2/2=${twoFrTwoBodies.framesWithPerson} 1/3=${threeFrOneBody.framesWithPerson} 2/3=${threeFrTwoBodies.framesWithPerson} 1/4=${fourFrOneBody.framesWithPerson}`);

  // Shot 1: 2 body-only frames (passes persistence). Shot 2: 1 empty + 1 face+body (body fails 2-of-2, face still counts).
  const shots = [{ n: 1, start: 0, length: 4 }, { n: 2, start: 4, length: 4 }];
  const per = [
    [
      { H: 320, faces: [], people: [{ w: 112, h: 160 }, { w: 100, h: 100 }] },
      { H: 320, faces: [], people: [{ w: 134, h: 192 }] },
    ],
    [
      { H: 320, faces: [], people: [] },
      { H: 320, faces: [{ h: 90 }], people: [{ w: 150, h: 240 }] },
    ],
  ];
  const pr = peopleRead(shots, per);
  check('(c) peopleRead computes count, median body share, aspect, behind flag and clip share',
    pr.frames === 4 && pr.framesWithPerson === 3 && pr.framesWithFace === 1 && pr.seenFromBehindFrames === 2
    && pr.mostPeople === 2 && near(pr.timeShare, 0.75) && pr.perShot[0].seenFromBehind === true
    && pr.perShot[1].seenFromBehind === false && near(pr.perShot[0].body, 0.55) && near(pr.perShot[0].bodyAspect, 0.699, 1e-2)
    && pr.perShot[1].body === null,
    JSON.stringify(pr));
  const prLines = peopleLines(pr);
  check('(c) mixed face+body scene gives one accurate summary line',
    prLines.length === 1 && /3 of 4 frames looked at have a person/.test(prLines[0])
    && /1 by face and 2 by body with no face showing/.test(prLines[0])
    && !/have a body/.test(prLines[0]) && /up to 2 in a frame/.test(prLines[0]),
    prLines[0]);

  const mixed = peopleRead([{ n: 1, start: 0, length: 4 }], [[
    { H: 320, faces: [{ h: 90 }] },
    { H: 320, faces: [{ h: 95 }] },
    { H: 320, faces: [], people: [{ w: 112, h: 315 }] },
    { H: 320, faces: [], people: [{ w: 115, h: 310 }] },
  ]]);
  const mixedLines = peopleLines(mixed);
  check('(c) same shot with faces in 2 frames and bodies in 2 frames gives one right line',
    mixedLines.length === 1 && /100%/.test(mixedLines[0])
    && /4 of 4 frames looked at have a person, 2 by face and 2 by body with no face showing/.test(mixedLines[0])
    && mixed.perShot[0].seenFromBehind === false
    && bodyScaleOf(mixed.perShot[0].body, mixed.perShot[0].bodyAspect).name === 'full',
    mixedLines[0]);

  const talkOnly = peopleRead([{ n: 1, start: 0, length: 3 }], [[
    { H: 320, faces: [{ h: 90 }] },
    { H: 320, faces: [{ h: 95 }] },
    { H: 320, faces: [{ h: 92 }] },
  ]]);
  const talkLines = peopleLines(talkOnly);
  check('(c) talking-head frames count as people by face on one line',
    talkOnly.framesWithPerson === 3 && talkOnly.framesWithFace === 3 && talkOnly.seenFromBehindFrames === 0
    && talkLines.length === 1 && /all by face/.test(talkLines[0]) && !/have a body/.test(talkLines[0]),
    talkLines[0]);

  const bodyOnlyPr = peopleRead([{ n: 1, start: 0, length: 4 }], [[
    { H: 320, faces: [], people: [{ w: 160, h: 160 }, { w: 100, h: 120 }] },
    { H: 320, faces: [], people: [{ w: 160, h: 192 }] },
  ]]);
  const bodyOnlyLines = peopleLines(bodyOnlyPr);
  check('(c) body-only peopleLines mentions seen from behind or turned away and max count',
    bodyOnlyLines.length === 1 && /seen from behind or turned away/.test(bodyOnlyLines[0]) && /up to 2 in a frame/.test(bodyOnlyLines[0]),
    bodyOnlyLines[0]);

  check('(c) skipped (liquid) peopleLines says nothing of people',
    peopleLines({ skipped: 'liquid footage: not run' }).length === 0);

  const noFaceNoBody = scaleSummary([{ n: 1, start: 0, length: 3, scale: 'no face', coarse: 'wide', face: null }]);
  check('(c) with no face and no body, wording stays unchanged',
    /shot scale \(from faces\)/.test(noFaceNoBody.lines[0]) && /no one in it/.test(noFaceNoBody.lines[0]),
    noFaceNoBody.lines[0]);

  const bodyOnly = scaleSummary([{
    n: 1, start: 0, length: 3,
    scale: 'medium, from a body, no face showing', coarse: 'medium', scaleFrom: 'body',
    face: null, body: 0.55,
  }]);
  check('(c) with body and no face, wording reports body scale and drops "no one in it"',
    /from a body, no face showing/.test(bodyOnly.lines[0]) && !/no one in it/.test(bodyOnly.lines[0])
    && !/no face found/.test(bodyOnly.lines[0]) && /body 55%/.test(bodyOnly.lines[0]),
    bodyOnly.lines[0]);

  // Hook: score stays 0 when no face, wording notes person seen from behind
  const hNoPerson = hookRead({ opening: { frames: 3, hasFace: false, maxFaceHeight: null, hasPerson: false } });
  const hBehind = hookRead({ opening: { frames: 3, hasFace: false, maxFaceHeight: null, hasPerson: true } });
  check('(c) hook keeps face score 0 and only changes wording when a person is found',
    hNoPerson.components.face.score === 0 && hNoPerson.components.face.why === 'no face in the first three seconds'
    && hBehind.components.face.score === 0 && /seen from behind or turned away/.test(hBehind.components.face.why),
    `${hNoPerson.components.face.why} | ${hBehind.components.face.why}`);

  // Story brief table header changes only when a shot is scaled from a body
  const bFace = storyBrief({ from: 0, end: 4, hasSound: false, sections: [], shots: [{ n: 1, start: 0, end: 4, length: 4, after: 'start', scale: 'no face' }] });
  const bBody = storyBrief({ from: 0, end: 4, hasSound: false, sections: [], shots: [{ n: 1, start: 0, end: 4, length: 4, after: 'start', scale: 'medium, from a body, no face showing' }] });
  check('(c) storyBrief header says "from faces" unless a body scaled a shot',
    bFace.includes('| scale (from faces) |') && bBody.includes('| scale (from faces or body) |'));
}

// ─── (d) model file rules ───────────────────────────────────────────────────
{
  check('(d) pinned model is 3.8 MB, at a fixed commit',
    PEOPLE_MODEL.bytes === 3800954 && /\/[0-9a-f]{40}\//.test(PEOPLE_MODEL.url));
  const bad = path.join(tmp, 'bad.onnx');
  fs.writeFileSync(bad, 'not nanodet');
  let e1 = '';
  try {
    await modelBytes({ env: { REELREADER_PEOPLE_MODEL: bad }, model: PEOPLE_MODEL, envKey: 'REELREADER_PEOPLE_MODEL', what: 'the people model', off: 'set weights.people.on to false' });
  } catch (e) { e1 = e.message; }
  check('(d) REELREADER_PEOPLE_MODEL with wrong SHA-256 is refused', /REELREADER_PEOPLE_MODEL/.test(e1) && /SHA-256/.test(e1), e1);

  const offline = async () => { const e = new Error('fetch failed'); e.cause = { code: 'ENOTFOUND' }; throw e; };
  let e2 = '';
  try {
    await modelBytes({ env: { REELREADER_CACHE: path.join(tmp, 'empty') }, fetcher: offline, model: PEOPLE_MODEL, envKey: 'REELREADER_PEOPLE_MODEL', what: 'the people model', off: 'set weights.people.on to false' });
  } catch (e) { e2 = e.message; }
  check('(d) offline error says why and what to do', /ENOTFOUND/.test(e2) && /REELREADER_PEOPLE_MODEL/.test(e2) && /weights\.people\.on/.test(e2), e2);
}

// ─── (e) model checks (skipped cleanly when unavailable) ────────────────────
let model = null;
try { model = await loadPeople(); } catch (e) {
  console.log(`not run: model checks skipped (${e.message})`);
}
if (model) {
  const ff = findFfmpeg();
  const rgb = (args, W, H) => {
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', ...args, '-vf', `scale=${W}:${H}:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(String(r.stderr));
    return r.stdout;
  };

  const t0 = performance.now();
  const pPort = detectPeople(model, rgb(['-i', PORTRAIT], 260, 330), 260, 330, { best: true });
  const tPort = performance.now() - t0;
  check('(e) portrait.jpg finds a person', pPort.people.length === 1 && pPort.people[0].score >= 0.55,
    `count ${pPort.people.length}, top ${pPort.top.toFixed(3)}, ${tPort.toFixed(0)} ms`);

  const t1 = performance.now();
  const pProf = detectPeople(model, rgb(['-i', PROFILE], 180, INPUT_H), 180, INPUT_H, { best: true });
  const tProf = performance.now() - t1;
  check('(e) profile.jpg finds a person', pProf.people.length === 1 && pProf.people[0].score >= 0.55,
    `count ${pProf.people.length}, top ${pProf.top.toFixed(3)}, ${tProf.toFixed(0)} ms`);

  const dist = (x0, y0) => `sqrt((X-${x0})*(X-${x0})+(Y-${y0})*(Y-${y0}))`;
  const negatives = [
    ['test card', 'testsrc2=s=640x360'],
    ['noise', 'color=c=gray:s=640x360,noise=alls=80:allf=t'],
    ['flat grey', 'color=c=0x808080:s=640x360'],
    ['mandelbrot', 'mandelbrot=s=640x360'],
    ['life', 'life=s=640x360'],
    ['radial gradients', 'gradients=s=640x360:type=radial'],
    ['liquid swirl', 'nullsrc=s=640x360,geq=r=128+127*sin(0.03*X+2*sin(0.02*Y)):g=128+127*sin(0.025*Y+2*cos(0.03*X)):b=128+127*cos(0.02*(X+Y))'],
    ['liquid blobs', `nullsrc=s=640x360,geq=r=128+120*sin(${dist(200, 160)}*0.04)*cos(${dist(440, 200)}*0.035):g=80+100*sin(${dist(320, 180)}*0.05):b=140+110*cos(${dist(260, 120)}*0.045)`],
    ['liquid dark', `nullsrc=s=640x360,geq=r=40+160*sin(${dist(320, 180)}*0.025)*cos(0.02*X)*cos(0.02*X):g=10+90*cos(${dist(260, 160)}*0.03)*cos(${dist(260, 160)}*0.03):b=50+180*sin(${dist(380, 200)}*0.022)*sin(${dist(380, 200)}*0.022)`],
    ['liquid marble', 'nullsrc=s=640x360,geq=r=128+120*sin(0.04*X+3*sin(0.015*Y+sin(0.02*X))):g=60+100*cos(0.03*Y+2*sin(0.02*X)):b=160+90*sin(0.025*X-0.025*Y+2*cos(0.015*Y))'],
    ['liquid rings', `nullsrc=s=640x360,geq=r=128+127*sin(${dist(320, 180)}*0.08):g=128+127*cos(${dist(320, 180)}*0.08):b=200*sin(${dist(320, 180)}*0.04)*sin(${dist(320, 180)}*0.04)`],
  ];
  const msList = [tPort, tProf];
  for (const [name, src] of negatives) {
    const px = rgb(['-f', 'lavfi', '-i', src], 568, INPUT_H);
    const ts = performance.now();
    const r = detectPeople(model, px, 568, INPUT_H, { best: true });
    const ms = performance.now() - ts;
    msList.push(ms);
    check(`(e) ${name} finds no person`, r.people.length === 0, `${r.people.length} found, top ${r.top.toFixed(3)}, ${ms.toFixed(0)} ms`);
  }
  const meanMs = msList.reduce((a, b) => a + b, 0) / msList.length;
  console.log(`timing: mean ${meanMs.toFixed(0)} ms/frame over ${msList.length} frames (input ${INPUT_SIZE}x${INPUT_SIZE})`);

  // Talking-head shot: body detector is skipped on every frame where a face is found.
  let faceDet = null;
  try { faceDet = await loadDetector(); } catch { /* offline */ }
  if (faceDet) {
    const talkClip = path.join(tmp, 'talk.mp4');
    const mk = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-framerate', '25', '-t', '2', '-i', PORTRAIT, '-vf', 'scale=320:320,format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', talkClip]);
    if (mk.status !== 0) throw new Error(String(mk.stderr));
    const sr = await scaleRead({ shots: { shots: [{ n: 1, start: 0, length: 2 }] }, ff, seek: ['-i', talkClip], from: 0, detector: faceDet, people: model });
    check('(e) talking-head shot skips body detector (0 runs) and still counts people by face',
      sr.people?.runs === 0 && sr.people.framesWithPerson === sr.people.frames && sr.people.framesWithFace === sr.people.frames && sr.people.seenFromBehindFrames === 0,
      `runs=${sr.people?.runs} frames=${sr.people?.framesWithPerson}/${sr.people?.frames}`);
  }

  // End-to-end on the three real liquid testset takes (good-take, frozen-take,
  // and turned-take with --liquid as answers.json specifies): liquid mode skips
  // the body detector, summary says nothing of people, design.json says why.
  const TESTSET = path.join(HERE, '..', 'skills', 'reelreader', 'testset');
  const liquidTakes = [
    ['good-take.mp4', {}],
    ['frozen-take.mp4', {}],
    ['turned-take.mp4', { liquid: true }],
  ];
  for (const [name, opts] of liquidTakes) {
    const takeOut = path.join(tmp, `take-${name}`);
    const r = await watchVideo(path.join(TESTSET, name), { out: takeOut, rate: 4, frames: 8, quiet: true, report: false, ...opts });
    const summary = fs.readFileSync(path.join(takeOut, 'summary.md'), 'utf8');
    const dj = JSON.parse(fs.readFileSync(path.join(takeOut, 'design.json'), 'utf8'));
    check(`(e) ${name} (liquid) skips body detector and says nothing of people`,
      r.mode.liquid === true && typeof dj.scale?.people?.skipped === 'string' && /liquid/.test(dj.scale.people.skipped)
      && dj.scale.people.runs === undefined && !/^- people:/m.test(summary) && !/from a body/.test(summary),
      `liquid=${r.mode.liquid} people=${JSON.stringify(dj.scale?.people)}`);
  }
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
