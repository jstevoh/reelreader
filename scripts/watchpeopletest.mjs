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
import { INPUT_H, conv1x1Wasm, loadDetector, modelBytes, runOnnx, scaleRead, scaleSummary } from './watchscale.mjs';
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
  preprocessFrame,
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

  // Conv 1x1 SIMD kernel edge cases: M/P tails, with/without bias, none/Relu/LeakyRelu.
  const wasmBytes = conv1x1Wasm();
  let wasmOk = typeof WebAssembly === 'object' && WebAssembly.validate(wasmBytes);
  let maxSimdErr = 0;
  if (wasmOk) {
    const mem = new WebAssembly.Memory({ initial: 4 });
    const f32 = new Float32Array(mem.buffer);
    const { k } = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes), { m: { mem } }).exports;
    for (const M of [1, 3, 4, 5]) for (const C of [1, 4, 5]) for (const P of [1, 3, 4, 5, 15, 16, 17, 33]) {
      const X = Float32Array.from({ length: C * P }, (_, i) => ((i * 37) % 19 - 9) * 0.13);
      const W = Float32Array.from({ length: M * C }, (_, i) => ((i * 23) % 17 - 8) * 0.17);
      const B = Float32Array.from({ length: M }, (_, i) => (i % 5 - 2) * 0.21);
      for (const useBias of [false, true]) for (const act of [0, 1, 2]) {
        const xp = 16;
        const wp = (xp + X.length * 4 + 15) & ~15;
        const bp = useBias ? ((wp + W.length * 4 + 15) & ~15) : 0;
        const yp = ((useBias ? bp + M * 4 : wp + W.length * 4) + 15) & ~15;
        f32.set(X, xp >> 2);
        f32.set(W, wp >> 2);
        if (useBias) f32.set(B, bp >> 2);
        k(xp, wp, bp, yp, M, C, P, act, 0.1);
        for (let m = 0; m < M; m++) for (let p = 0; p < P; p++) {
          let s = useBias ? B[m] : 0;
          for (let c = 0; c < C; c++) s += W[m * C + c] * X[c * P + p];
          if (act === 1 && s < 0) s = 0;
          else if (act === 2 && s < 0) s *= 0.1;
          const err = Math.abs(f32[(yp >> 2) + m * P + p] - s);
          if (err > maxSimdErr) maxSimdErr = err;
        }
      }
    }
    check('(a) Conv 1x1 SIMD kernel matches scalar reference on M/P tails, bias and activations',
      maxSimdErr <= 1e-5, `max err ${maxSimdErr.toExponential(2)}, ${wasmBytes.length} bytes`);
  } else {
    console.log('not run: Conv 1x1 SIMD kernel check skipped (WebAssembly SIMD unavailable)');
  }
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

  // Story brief table header changes only when a shot is scaled from a body.
  // A shot with no face also has its column marked to check by eye (R-71).
  const bFace = storyBrief({ from: 0, end: 4, hasSound: false, sections: [], shots: [{ n: 1, start: 0, end: 4, length: 4, after: 'start', scale: 'no face' }] });
  const bBody = storyBrief({ from: 0, end: 4, hasSound: false, sections: [], shots: [{ n: 1, start: 0, end: 4, length: 4, after: 'start', scale: 'medium, from a body, no face showing' }] });
  check('(c) storyBrief header says "from faces" unless a body scaled a shot',
    bFace.includes('| scale (from faces; check on the sheet) |') && bBody.includes('| scale (from faces or body) |'));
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

  // Plain JavaScript reference runner (pre-optimization path) kept here so
  // every raw NanoDet output tensor is verified within 1e-4 on real photos
  // and a made noise frame, and so before/after times come from one run.
  const refT = (shape, data = new Float32Array(shape.reduce((a, b) => a * b, 1))) => ({ shape, data });
  const refAs = t => (t.shape ? t : { shape: t.dims, dims: t.dims, data: t.data });
  const refConv = (x, w, b, at) => {
    const [, C, H, W] = x.shape, [M, Cg, KH, KW] = w.dims;
    const gr = at.group ?? 1, [sh, sw] = at.strides ?? [1, 1], [pt, pl] = at.pads ?? [0, 0, 0, 0];
    const [dh, dw] = at.dilations ?? [1, 1];
    const pb = (at.pads ?? [0, 0, 0, 0])[2], pr = (at.pads ?? [0, 0, 0, 0])[3];
    const OH = Math.floor((H + pt + pb - (KH - 1) * dh - 1) / sh) + 1, OW = Math.floor((W + pl + pr - (KW - 1) * dw - 1) / sw) + 1;
    const y = refT([1, M, OH, OW]), X = x.data, Y = y.data, Wt = w.data, Mg = M / gr, plane = OH * OW;
    if (KH === 1 && KW === 1 && sh === 1 && sw === 1 && pt === 0 && pl === 0 && gr === 1) {
      const B = 512, acc = new Float32Array(4 * B);
      for (let m0 = 0; m0 < M; m0 += 4) {
        const mn = Math.min(4, M - m0);
        for (let p0 = 0; p0 < plane; p0 += B) {
          const n = Math.min(B, plane - p0);
          for (let j = 0; j < 4; j++) acc.fill(j < mn && b ? b.data[m0 + j] : 0, j * B, j * B + n);
          for (let c = 0; c < C; c++) {
            const k0 = Wt[m0 * C + c], k1 = mn > 1 ? Wt[(m0 + 1) * C + c] : 0, k2 = mn > 2 ? Wt[(m0 + 2) * C + c] : 0, k3 = mn > 3 ? Wt[(m0 + 3) * C + c] : 0;
            const xin = c * plane + p0;
            for (let p = 0; p < n; p++) {
              const v = X[xin + p];
              acc[p] += k0 * v; acc[B + p] += k1 * v; acc[2 * B + p] += k2 * v; acc[3 * B + p] += k3 * v;
            }
          }
          for (let j = 0; j < mn; j++) Y.set(acc.subarray(j * B, j * B + n), (m0 + j) * plane + p0);
        }
      }
      return y;
    }
    if (gr === C && M === C && Cg === 1 && KH === 3 && KW === 3 && dh === 1 && dw === 1 && pt === 1 && pl === 1 && pb === 1 && pr === 1) {
      const PW = W + 2, pad = new Float32Array((H + 2) * PW);
      for (let c = 0; c < C; c++) {
        for (let yy = 0; yy < H; yy++) pad.set(X.subarray((c * H + yy) * W, (c * H + yy + 1) * W), (yy + 1) * PW + 1);
        const k = Wt.subarray(c * 9, c * 9 + 9), bias = b ? b.data[c] : 0, base = c * plane;
        const [k0, k1, k2, k3, k4, k5, k6, k7, k8] = k;
        for (let oy = 0; oy < OH; oy++) {
          const r0 = oy * sh * PW, r1 = r0 + PW, r2 = r1 + PW, orow = base + oy * OW;
          for (let ox = 0; ox < OW; ox++) {
            const i = ox * sw;
            Y[orow + ox] = bias + k0 * pad[r0 + i] + k1 * pad[r0 + i + 1] + k2 * pad[r0 + i + 2]
              + k3 * pad[r1 + i] + k4 * pad[r1 + i + 1] + k5 * pad[r1 + i + 2]
              + k6 * pad[r2 + i] + k7 * pad[r2 + i + 1] + k8 * pad[r2 + i + 2];
          }
        }
      }
      return y;
    }
    for (let m = 0; m < M; m++) {
      const base = m * plane, bias = b ? b.data[m] : 0;
      Y.fill(bias, base, base + plane);
      const c0 = Math.floor(m / Mg) * Cg;
      for (let c = 0; c < Cg; c++) {
        const xin = (c0 + c) * H * W;
        for (let ky = 0; ky < KH; ky++) for (let kx = 0; kx < KW; kx++) {
          const k = Wt[((m * Cg + c) * KH + ky) * KW + kx];
          if (k === 0) continue;
          const kxd = kx * dw, kyd = ky * dh;
          const ox0 = Math.max(0, Math.ceil((pl - kxd) / sw)), ox1 = Math.min(OW, Math.floor((W - 1 + pl - kxd) / sw) + 1);
          for (let oy = 0; oy < OH; oy++) {
            const iy = oy * sh - pt + kyd;
            if (iy < 0 || iy >= H) continue;
            const row = xin + iy * W - pl + kxd, orow = base + oy * OW;
            for (let ox = ox0; ox < ox1; ox++) Y[orow + ox] += k * X[row + ox * sw];
          }
        }
      }
    }
    return y;
  };
  const refRunOnnx = (g, input) => {
    const env = new Map([[g.inputs.find(n => !g.init.has(n)), input]]);
    const get = n => env.get(n) ?? (g.init.has(n) ? refAs(g.init.get(n)) : undefined);
    for (const nd of g.nodes) {
      const [a, b, c, d] = nd.inputs.map(n => (n ? get(n) : null)), at = nd.attrs;
      let y;
      switch (nd.op) {
        case 'Conv': y = refConv(a, b, c, at); break;
        case 'LeakyRelu': { const al = at.alpha ?? 0.01; y = refT(a.shape); for (let i = 0; i < a.data.length; i++) y.data[i] = a.data[i] >= 0 ? a.data[i] : al * a.data[i]; break; }
        case 'Sigmoid': { y = refT(a.shape); for (let i = 0; i < a.data.length; i++) y.data[i] = 1 / (1 + Math.exp(-a.data[i])); break; }
        case 'Add': { y = refT(a.shape); for (let i = 0; i < y.data.length; i++) y.data[i] = a.data[i] + b.data[i]; break; }
        case 'MaxPool': {
          const [, C, H, W] = a.shape, [kh, kw] = at.kernel_shape, [sh, sw] = at.strides ?? [kh, kw], [pt, pl, pb, pr] = at.pads ?? [0, 0, 0, 0];
          const OH = Math.floor((H + pt + pb - kh) / sh) + 1, OW = Math.floor((W + pl + pr - kw) / sw) + 1;
          y = refT([1, C, OH, OW]);
          for (let ch = 0; ch < C; ch++) for (let oy = 0; oy < OH; oy++) for (let ox = 0; ox < OW; ox++) {
            let m = -Infinity;
            for (let ky = 0; ky < kh; ky++) { const iy = oy * sh - pt + ky; if (iy < 0 || iy >= H) continue; for (let kx = 0; kx < kw; kx++) { const ix = ox * sw - pl + kx; if (ix < 0 || ix >= W) continue; m = Math.max(m, a.data[(ch * H + iy) * W + ix]); } }
            y.data[(ch * OH + oy) * OW + ox] = m;
          }
          break;
        }
        case 'Resize': {
          const [, C, H, W] = a.shape, sz = Array.from(d.data), OH = sz[2], OW = sz[3];
          y = refT([1, C, OH, OW]);
          const ys = new Float32Array(OH), y0s = new Int32Array(OH), y1s = new Int32Array(OH);
          const xs = new Float32Array(OW), x0s = new Int32Array(OW), x1s = new Int32Array(OW);
          for (let oy = 0; oy < OH; oy++) { const v = OH > 1 ? Math.max(0, Math.min(H - 1, (oy + 0.5) * (H / OH) - 0.5)) : 0; const i0 = Math.floor(v); y0s[oy] = i0; y1s[oy] = Math.min(H - 1, i0 + 1); ys[oy] = v - i0; }
          for (let ox = 0; ox < OW; ox++) { const v = OW > 1 ? Math.max(0, Math.min(W - 1, (ox + 0.5) * (W / OW) - 0.5)) : 0; const i0 = Math.floor(v); x0s[ox] = i0; x1s[ox] = Math.min(W - 1, i0 + 1); xs[ox] = v - i0; }
          for (let ch = 0; ch < C; ch++) for (let oy = 0; oy < OH; oy++) {
            const r0 = (ch * H + y0s[oy]) * W, r1 = (ch * H + y1s[oy]) * W, fy = ys[oy], orow = (ch * OH + oy) * OW;
            for (let ox = 0; ox < OW; ox++) { const x0 = x0s[ox], x1 = x1s[ox], fx = xs[ox]; y.data[orow + ox] = (a.data[r0 + x0] * (1 - fx) + a.data[r0 + x1] * fx) * (1 - fy) + (a.data[r1 + x0] * (1 - fx) + a.data[r1 + x1] * fx) * fy; }
          }
          break;
        }
        case 'Split': {
          const s = a.shape, ax = at.axis < 0 ? at.axis + s.length : at.axis;
          const sizes = at.split?.length ? at.split : Array(nd.outputs.length).fill(s[ax] / nd.outputs.length);
          const outer = s.slice(0, ax).reduce((p, v) => p * v, 1), inner = s.slice(ax + 1).reduce((p, v) => p * v, 1);
          const outs = sizes.map(sz => { const ns = [...s]; ns[ax] = sz; return refT(ns); });
          let src = 0;
          for (let o = 0; o < outer; o++) for (let k = 0; k < sizes.length; k++) { const n = sizes[k] * inner; outs[k].data.set(a.data.subarray(src, src + n), o * n); src += n; }
          nd.outputs.forEach((name, k) => env.set(name, outs[k]));
          continue;
        }
        case 'Concat': {
          const xs = nd.inputs.map(get), s0 = xs[0].shape, ax = at.axis < 0 ? at.axis + s0.length : at.axis;
          const outer = s0.slice(0, ax).reduce((p, v) => p * v, 1), inner = s0.slice(ax + 1).reduce((p, v) => p * v, 1);
          const shape = [...s0]; shape[ax] = xs.reduce((p, x) => p + x.shape[ax], 0);
          y = refT(shape);
          let o = 0;
          for (let i = 0; i < outer; i++) for (const x of xs) { const n = x.shape[ax] * inner, src = i * n; for (let j = 0; j < n; j++) y.data[o++] = x.data[src + j]; }
          break;
        }
        case 'Transpose': {
          const s = a.shape, perm = at.perm, ns = perm.map(p => s[p]), n = s.length;
          y = refT(ns);
          const st = new Array(n); st[n - 1] = 1; for (let i = n - 2; i >= 0; i--) st[i] = st[i + 1] * s[i + 1];
          const idx = new Array(n).fill(0);
          for (let o = 0; o < y.data.length; o++) {
            let src = 0; for (let i = 0; i < n; i++) src += idx[i] * st[perm[i]];
            y.data[o] = a.data[src];
            for (let i = n - 1; i >= 0; i--) { if (++idx[i] < ns[i]) break; idx[i] = 0; }
          }
          break;
        }
        case 'Reshape': {
          const want = Array.from(b.data), total = a.data.length;
          const known = want.reduce((p, v, i) => p * (v === -1 ? 1 : v === 0 ? a.shape[i] : v), 1);
          y = refT(want.map((v, i) => (v === -1 ? total / known : v === 0 ? a.shape[i] : v)), a.data);
          break;
        }
        default: throw new Error(`refRunOnnx: operator ${nd.op} not covered`);
      }
      env.set(nd.outputs[0], y);
    }
    return Object.fromEntries(g.outputs.map(n => [n, env.get(n)]));
  };

  // Exact raw output parity on portrait.jpg, profile.jpg and a made noise frame
  const noisePx = rgb(['-f', 'lavfi', '-i', 'color=c=gray:s=640x360,noise=alls=80:allf=t'], 568, INPUT_H);
  const parityFrames = [
    ['portrait.jpg', rgb(['-i', PORTRAIT], 260, 330), 260, 330],
    ['profile.jpg', rgb(['-i', PROFILE], 180, INPUT_H), 180, INPUT_H],
    ['noise 568x320', noisePx, 568, INPUT_H],
  ];
  for (const [label, px, W, H] of parityFrames) {
    const pre = preprocessFrame(px, W, H, INPUT_SIZE);
    const got = runOnnx(model, pre.tensor);
    const ref = refRunOnnx(model, pre.tensor);
    let maxErr = 0, badShape = '';
    for (const name of model.outputs) {
      if (got[name].shape.join('x') !== ref[name].shape.join('x')) { badShape = `${name}: ${got[name].shape} != ${ref[name].shape}`; break; }
      const gd = got[name].data, rd = ref[name].data;
      for (let i = 0; i < gd.length; i++) {
        const e = Math.abs(gd[i] - rd[i]);
        if (e > maxErr) maxErr = e;
      }
    }
    check(`(e) raw NanoDet outputs match reference within 1e-4 on ${label}`,
      !badShape && maxErr <= 1e-4, badShape || `max abs diff ${maxErr.toExponential(2)} across ${model.outputs.length} tensors`);
  }

  // Printed before/after median of 9 on a 568x320 frame (not asserted tightly).
  const med = arr => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  detectPeople(model, noisePx, 568, INPUT_H);
  {
    const pre0 = preprocessFrame(noisePx, 568, INPUT_H, INPUT_SIZE);
    refRunOnnx(model, pre0.tensor);
  }
  const beforeMs = [], afterMs = [];
  for (let r = 0; r < 9; r++) {
    let ts = performance.now();
    const pre = preprocessFrame(noisePx, 568, INPUT_H, INPUT_SIZE);
    const out = refRunOnnx(model, pre.tensor);
    decodeNanodet(out, { scale: pre.scale, ox: pre.ox, oy: pre.oy, W: 568, H: INPUT_H });
    beforeMs.push(performance.now() - ts);

    ts = performance.now();
    detectPeople(model, noisePx, 568, INPUT_H);
    afterMs.push(performance.now() - ts);
  }
  const bMed = med(beforeMs), aMed = med(afterMs);
  console.log(`timing (568x320, median of 9): before ${bMed.toFixed(1)} ms, after ${aMed.toFixed(1)} ms (${(bMed / aMed).toFixed(2)}x faster)`);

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
