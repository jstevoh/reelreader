/**
 * Loops and endings, for the watch tool (scripts/watch.mjs, PLAN R-156).
 *
 * What was asked: for a short that plays on repeat, does the end run back
 * into the start without a visible or audible jump; and for any video, how
 * does it end: cut off mid-motion, faded out, or closed on an end card, and
 * is the last stretch as lively as the rest or does it trail off. The
 * repetition read (scripts/watchrepeat.mjs, R-123) finds a loop inside a
 * clip (the same seconds played twice); this read asks the other question,
 * whether the clip itself is one turn of a loop, which is what a ChromaGlass
 * liquid loop exported for a feed has to be. It reads from the same 32×18
 * brightness thumbnails, the rows' brightness, motion, cut and title flags,
 * and the 8 kHz sound watch.mjs already decoded, so it costs almost nothing.
 *
 * The seam (`seam`):
 *
 *   jump     the thumbnail difference between the last usable sample and the
 *            first, in percent of full brightness, as watchcuts.mjs's.
 *   step     the clip's own change from one sample to the next near its two
 *            ends: the median of the steps inside one shot within END_WIN
 *            (1 s) of the start and of the end. The obvious rule, a fixed
 *            distance, fails the same way it failed the repetition read: a
 *            slow loop's seam jump is smaller than a fast clip's ordinary
 *            step. A seamless loop's last sample is one sample period before
 *            its first, so the seam should look like one more step; a clip
 *            that was simply trimmed jumps by many steps. The step is taken
 *            at the ends, not over the whole clip, because a loop has to
 *            match where it joins, and a clip that slows or speeds up in the
 *            middle says nothing about that.
 *            When the last second holds a dissolve (a crossfade loop, the
 *            last second mixed into the opening picture), the end's step is
 *            the dissolve's own; `crossfade` says so.
 *   ratio    jump / step (step floored at HOLD, 0.1%, the repetition read's
 *            still: a held frame's codec flicker is not a step).
 *            `seamless` when the ratio is at most SEAM_RATIO, 2: one step
 *            plus the slack of a sample that does not fall exactly one
 *            period before the start (the clip's length is rarely a whole
 *            number of samples) and of the codec. On the made clips a
 *            seamless loop reads 0.9 to 1.3 and a trimmed drift 6 to 12,
 *            so the line has room on both sides.
 *
 *   The sound's seam is read the same way, on 50 ms windows of the decoded
 *   sound: `audioJumpDb`, the loudness difference between the last window
 *   and the first, against `audioStepDb`, the median difference between
 *   neighbouring windows over the whole clip (a tone's windows differ by a
 *   fraction of a decibel, speech's by several). `audioSeamless` when the
 *   jump is at most twice the step or AUDIO_FLOOR (3 dB, about the smallest
 *   step in level a listener notices), or both ends are silence (under
 *   SILENT, −55 dB). Null without sound. This hears a level jump (a music
 *   bed that cuts from loud to quiet at the seam), not a click from a
 *   waveform cut mid-cycle: a click lasts a millisecond and is not a
 *   loudness, and listening for it would need the full-rate sound.
 *
 * The ending (`ending`):
 *
 *   kind     one of
 *              loop      the picture seam is seamless (and the sound's, when
 *                        there is sound) and the clip moves at its ends: it
 *                        ends by starting again;
 *              end card  the last END_CARD seconds (1 s or more) are a title
 *                        card (footage.isTitle) or one held frame (every step
 *                        under HOLD) after motion: the clip stops on a card
 *                        or a freeze;
 *              fade      the last FADE seconds (2 s) dim to under DARK (6%
 *                        brightness) from twice that or more without a cut
 *                        among them, or brighten to over 0.9 the same way: a
 *                        fade to black or to white. Dark after a cut inside
 *                        those seconds is a cut to black, `kind` "cut to
 *                        black";
 *              still     nothing moves at either end (both ends' step under
 *                        HOLD): a still or a slideshow, whose ending is
 *                        whatever its last picture is;
 *              abrupt    none of these: the picture is still moving at its
 *                        last sample and the clip stops there.
 *   audio    the sound's ending: "fade" (the last FADE seconds fall by 10 dB
 *            or more from the clip's median loudness and end at least that
 *            far under it), "silent" (the last 0.5 s under SILENT), "cut
 *            off" (the last 0.25 s within 6 dB of the median: the sound is
 *            still going when the picture stops), or "settles" (quieter but
 *            not faded). Null without sound.
 *   energy   the last stretch against the whole clip: tail is the last 15%
 *            of the clip, clamped to 1 to 3 seconds (long enough to hold a
 *            few samples, short enough to be the ending, not the last act).
 *            `motionRatio` is the tail's median motion over the clip's
 *            (samples inside one shot, titles, cuts and fades left out),
 *            `loudnessDeltaDb` the tail's median loudness minus the clip's,
 *            `cutRatio` the tail's cuts a second over the clip's (null with
 *            no cuts anywhere). `verdict` from the motion ratio: "builds"
 *            over 1.3, "trails off" under 0.7, else "holds". A ratio, not a
 *            motion level, so it does not depend on the sampling rate or on
 *            the kind of footage: a calm plate that stays calm holds.
 *
 * Every threshold above is a key of ENDING, endingRead's second argument,
 * so whoever runs the read can pass their own; the defaults are the ones the
 * known-answer clips hold (scripts/watchendingtest.mjs).
 *
 * The read is of the window watch.mjs read (--from, --to): when that is not
 * the whole file, the seam is the seam of that window. Null when there are
 * under four usable samples.
 */

import { TW, TH } from './watchcuts.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The read's numbers, adjustable through the config's `weights.ending`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150). ENDING is the
 * defaults, kept as the package's API; a run reads endingWeights().
 */
export const endingWeights = defineWeights('ending', { hold: 0.1, seamRatio: 2, endWin: 1, audioWin: 0.05, audioFloor: 3, silent: -55, endCard: 1, fade: 2, dark: 0.06, white: 0.9, fadeDb: 10, cutOffDb: 6, tailShare: 0.15, tailMin: 1, tailMax: 3, builds: 1.3, trails: 0.7,
  silentTail: 0.5, cutOffTail: 0.25, audioSteps: 2, darkFrom: 2, whiteDrop: 0.2 },
  'the loop seam and how a clip ends (watchending.mjs)');
export const ENDING = endingWeights.defaults;

const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return (s / a.length) * 100; };
const median = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN);
const r2 = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const r3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);

/** Loudness in dB of each `win`-second window of 8 kHz Int16 sound. */
function windowsDb(pcm, sec, win) {
  const per = Math.max(1, Math.round(8000 * win)), n = Math.floor(Math.min(pcm.length, Math.round(sec * 8000)) / per);
  return Array.from({ length: n }, (_, w) => {
    let e = 0; for (let i = w * per; i < (w + 1) * per; i++) e += pcm[i] * pcm[i];
    return Math.max(-80, 20 * Math.log10(Math.sqrt(e / per) / 32768 + 1e-9));
  });
}

/**
 * `thumbs[k]` is sample k's TW×TH thumbnail and `rows[k]` its row (t, lum,
 * motion, and the flags title, cut, fade); `pcm` the 8 kHz mono sound or
 * null; `span` the seconds read. Returns { seam, ending } or null.
 */
export function endingRead({ thumbs, rows, pcm = null, span = null }, o = endingWeights()) {
  const n = Math.min(thumbs.length, rows.length);
  const ok = [];
  for (let k = 0; k < n; k++) if (thumbs[k]?.length === TW * TH) ok.push(k);
  if (ok.length < 4) return null;
  const t0 = rows[0].t, tEnd = span ? t0 + span : rows[n - 1].t + (n > 1 ? rows[n - 1].t - rows[n - 2].t : 0);
  const dt = n > 1 ? (rows[n - 1].t - rows[0].t) / (n - 1) : 1;

  // Steps inside one shot, and their median near each end.
  const step = k => (k > 0 && !rows[k].cut && !rows[k].fade && !rows[k].title && !rows[k - 1].title ? diff(thumbs[k], thumbs[k - 1]) : NaN);
  const steps = Array.from({ length: n }, (_, k) => step(k));
  const near = (from, to) => median(steps.slice(Math.max(1, from), to).filter(Number.isFinite));
  const w = Math.max(2, Math.round(o.endWin / dt));
  const sHead = near(1, 1 + w), sTail = near(n - w, n);
  const first = ok[0], last = ok.at(-1);
  // A crossfade loop: the last second dissolves into the opening picture, so
  // the seam is one more step of the dissolve, not of the slow drift before
  // it. The landing page's hero films do this (a 1 s mix from 14 s to 15 s);
  // judged against the drift's step they read 2.7 steps and "not seamless",
  // and every dissolve sample's step, left out as NaN, read as held, so the
  // first version called them an end card. When the last second holds a
  // dissolve, its step is the dissolve's own (every neighbouring pair in it).
  const tailKs = Array.from({ length: Math.min(w, n - 1) }, (_, i) => n - 1 - i);
  const crossfade = tailKs.some(k => rows[k].fade || rows[k].dissolve);
  const sTailMix = crossfade ? median(tailKs.filter(k => !rows[k].title && !rows[k - 1].title).map(k => diff(thumbs[k], thumbs[k - 1]))) : NaN;
  const endStep = median([sHead, crossfade ? sTailMix : sTail].filter(Number.isFinite));
  const jump = diff(thumbs[last], thumbs[first]);
  const still = !(sHead >= o.hold) && !((crossfade ? sTailMix : sTail) >= o.hold);
  const ratio = jump / Math.max(o.hold, Number.isFinite(endStep) ? endStep : o.hold);

  let audio = null;
  if (pcm && pcm.length) {
    const db = windowsDb(pcm, tEnd - t0, o.audioWin);
    if (db.length >= 4) {
      const aJump = Math.abs(db.at(-1) - db[0]);
      const aStep = median(db.slice(1).map((v, i) => Math.abs(v - db[i])));
      const med = median(db);
      const tailOf = s => db.slice(Math.max(0, db.length - Math.max(1, Math.round(s / o.audioWin))));
      const both = db[0] < o.silent && db.at(-1) < o.silent;
      const fadeWin = tailOf(o.fade), end = median(tailOf(o.cutOffTail));
      let kind = 'settles';
      if (Math.max(...tailOf(o.silentTail)) < o.silent && med >= o.silent) kind = 'silent';
      else if (med >= o.silent && end <= med - o.fadeDb && fadeWin[0] - end >= o.fadeDb) kind = 'fade';
      else if (end >= med - o.cutOffDb) kind = 'cut off';
      audio = { jumpDb: r2(aJump), stepDb: r2(aStep), seamless: both || aJump <= Math.max(o.audioFloor, o.audioSteps * aStep), ending: med < o.silent ? 'silent' : kind, medianDb: r2(med), endDb: r2(end) };
    }
  }

  // How it ends. The tail's own picture (rows from the end) is read here,
  // before the energy, which is measured on what comes before a fade or card.
  const lastSec = s => { const ks = []; for (let k = n - 1; k >= 0 && rows[k].t >= rows[n - 1].t - s + 1e-9; k--) ks.unshift(k); return ks; };
  const card = lastSec(o.endCard);
  const cardTitle = card.length >= 2 && card.every(k => rows[k].title);
  const cardHeld = card.length >= 2 && card.slice(1).every(k => steps[k] < o.hold) && !still;
  // A fade that holds black before the clip ends (the Sintel trailer fades
  // from 1:59.5 to 2:00.6, then stays black to 2:03.5 under the score) has
  // its last FADE seconds all black, so the dimming was never seen and the
  // held black read as an end card of one held frame (PLAN R-176). The fade
  // is looked for in the FADE seconds before the black began.
  const lumEnd = rows[n - 1].lum;
  let dk = n - 1;
  if (lumEnd < o.dark) while (dk > 0 && rows[dk - 1].lum < o.dark && !rows[dk].cut) dk--;
  const fadeKs = []; for (let k = 0; k < n; k++) if (rows[k].t >= rows[dk].t - o.fade + 1e-9) fadeKs.push(k);
  const lumFrom = rows[fadeKs[0]].lum;
  const cutIn = fadeKs.slice(1).some(k => rows[k].cut && !rows[k].dissolve);
  const toDark = lumEnd < o.dark && lumFrom >= o.darkFrom * o.dark;
  const toWhite = lumEnd > o.white && lumFrom <= o.white - o.whiteDrop;
  let kind;
  const seamless = !still && ratio <= o.seamRatio;
  if (seamless && (!audio || audio.seamless)) kind = 'loop';
  else if (still) kind = 'still';
  else if ((toDark || toWhite) && !cutIn) kind = 'fade';
  else if (toDark && cutIn) kind = 'cut to black';
  else if (cardTitle || cardHeld) kind = 'end card';
  else kind = 'abrupt';

  // The tail: the last 15% of the clip, 1 to 3 s.
  const dur = tEnd - t0;
  // The energy is of the content's own last stretch: a fade's dimming is a
  // change of every pixel and read as motion it made a fade to black "build"
  // (1.35 on the made fade), and a card's hold made every ending with a card
  // "trail off" (0). So the tail ends where the fade or the card begins.
  // Where the card or the fade begins: back from the end over held (or
  // title) samples for a card, over samples each brighter than the next (or
  // darker, to white) for a fade; a cut to black goes back to its cut.
  let from = n - 1;
  if (kind === 'end card') while (from > 1 && (cardTitle ? rows[from - 1].title : steps[from] < o.hold)) from--;
  else if (kind === 'fade') { if (toDark) from = dk; while (from > 1 && (toDark ? rows[from - 1].lum > rows[from].lum : rows[from - 1].lum < rows[from].lum)) from--; }
  else if (kind === 'cut to black') while (from > 1 && !rows[from].cut) from--;
  const stop = kind === 'end card' || kind === 'fade' || kind === 'cut to black' ? rows[from].t : tEnd;
  const tailSec = Math.min(o.tailMax, Math.max(o.tailMin, dur * o.tailShare));
  const inTail = k => rows[k].t >= stop - tailSec - 1e-9 && rows[k].t < stop - 1e-9;
  const moving = k => k > 0 && !rows[k].cut && !rows[k].fade && !rows[k].title && !rows[k - 1].title;
  const mAll = [], mTail = [];
  for (let k = 1; k < n; k++) if (moving(k) && rows[k].t < stop - 1e-9) { mAll.push(rows[k].motion); if (inTail(k)) mTail.push(rows[k].motion); }
  const motionRatio = median(mTail) / Math.max(1e-6, median(mAll));
  const louds = rows.map(r => r.loud).filter(Number.isFinite);
  const tailLouds = rows.filter((r, k) => inTail(k) && Number.isFinite(r.loud)).map(r => r.loud);
  const cutsAll = rows.filter(r => r.cut).length, cutsTail = rows.filter((r, k) => r.cut && inTail(k)).length;
  const cutRatio = cutsAll ? (cutsTail / tailSec) / (cutsAll / dur) : null;
  const verdict = !Number.isFinite(motionRatio) || still ? null : motionRatio > o.builds ? 'builds' : motionRatio < o.trails ? 'trails off' : 'holds';

  return {
    seam: { jump: r3(jump), step: r3(endStep), ratio: r2(ratio), seamless, crossfade, audioJumpDb: audio?.jumpDb ?? null, audioStepDb: audio?.stepDb ?? null, audioSeamless: audio ? audio.seamless : null },
    ending: {
      kind, audio: kind === 'loop' && audio?.ending === 'cut off' ? 'runs on' : audio?.ending ?? null, fadeTo: kind === 'fade' ? (toDark ? 'black' : 'white') : null, card: kind === 'end card' ? (cardTitle ? 'title' : 'held frame') : null,
      energy: { tailSeconds: r2(tailSec), endsAt: r2(stop), motionRatio: r2(motionRatio), loudnessDeltaDb: louds.length && tailLouds.length ? r2(median(tailLouds) - median(louds)) : null, cutRatio: r2(cutRatio), verdict },
    },
  };
}

/** One line for the report and the notes. */
export function endingLine(e) {
  if (!e) return null;
  const { seam, ending } = e;
  const what = { loop: 'loops back to its start without a jump', 'end card': `ends on ${ending.card === 'title' ? 'a title card' : 'a held frame'}`, fade: `fades to ${ending.fadeTo}`, 'cut to black': 'cuts to black', still: 'is still at both ends', abrupt: 'stops mid-motion' }[ending.kind];
  const seamTxt = ending.kind === 'loop' ? `${seam.crossfade ? 'through a crossfade, ' : ''}seam ${seam.ratio}× a normal step` : `the end jumps ${seam.ratio}× a normal step back to the start${seam.seamless ? '' : ', so it would not loop cleanly'}`;
  const snd = ending.audio ? `; sound ${ending.audio}${seam.audioSeamless === false ? ', level jumps at the seam' : ''}` : '';
  const en = ending.energy.verdict ? `; last ${ending.energy.tailSeconds} s ${ending.energy.verdict} (motion ${ending.energy.motionRatio}× the clip's)` : '';
  return `It ${what} (${seamTxt})${snd}${en}.`;
}
