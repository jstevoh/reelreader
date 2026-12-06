/**
 * The hook: one number for the first three seconds (R-141).
 *
 * Asked for by the owner (2026-12-05) alongside a dead-stretch finder and an
 * on-screen text reader, from a list of what decides whether people keep
 * watching a short video. The first three seconds are where a feed decides:
 * the viewer has not chosen this clip, it was put in front of them, and they
 * swipe or stay. What the platforms' own creator guides and the short-video
 * studies agree a strong opening has is four things, and reelreader already
 * measures each of them, so the hook is a sum of reads it makes anyway:
 *
 *   face    a person on screen at once, and how big. Read from the shot
 *           scale read's opening (watchscale.mjs openingFrom, R-119): faces
 *           every half second from 0.25 s (R-172). Any face scores half; the rest grows with
 *           its height until a face a quarter of the frame tall (a close-up
 *           on a phone held upright) scores full. A face, not a body: the
 *           detector reads faces, and a face is what the guides mean.
 *   motion  the picture changes. The mean motion of the opening's samples
 *           against motionFull, plus a quarter for every cut inside it: a
 *           cut is new information however still the shots on either side.
 *           Motion here is the run's own measure (% change between samples),
 *           which grows with the gap between samples; at the default rates
 *           motionFull is a lively pour or a walking camera, checked on the
 *           made clips in watchhooktest.mjs, not fitted to anyone's taste.
 *   text    words on screen early. Most short video is watched with the sound
 *           off, so a title or a caption is how the opening speaks then. Full
 *           for text by 1.5 s, 0.6 by 3 s, none after. `text` takes the
 *           on-screen text read (watchtext.mjs, R-64: its opening.firstAt) or
 *           bare finds ([{ t }], seconds). With the text read off (--no-text)
 *           or failed, the component is "not read" and left out.
 *   sound   the sound starts at once, and a voice soon. Onset scores full by
 *           0.5 s and falls to nothing at 3 s; "sound" is the first sample
 *           louder than soundFloor dB, "voice" the voice read's
 *           firstSpeechSec (watchaudio.mjs, R-122) where that read ran. With
 *           both, half each; with only loudness, loudness alone. A clip with
 *           no audio track leaves the component out, so a silent artwork is
 *           not marked down for a sound it never had.
 *
 * Everything in HOOK can be set by whoever runs reelreader, in the config's
 * `weights.hook` or a library call's `weights` (scripts/watchweights.mjs,
 * docs/weights.md; every number 0 or more, the four weights not all 0), so
 * someone with their own audience data can fit them to it; the summary and
 * the report then name the keys that were set. The defaults (weights) are a rule of thumb: face and motion carry most,
 * since every viewer sees them, text and sound less, since some viewers have
 * the sound off and many good openings carry no words. A component not read
 * is left out and the rest are scaled up to fill, and the report names which
 * were left out: a score from two components is said to be from two. There
 * is no audience data behind any of this (the owner chose, 2026-12-05, not to
 * line up retention curves), so the score says what the opening has, not how
 * many people stayed. Bands: 70 and up strong, 40 to 70 middling, under 40
 * weak.
 */

import { defineWeights } from './watchweights.mjs';

export const hookWeights = defineWeights('hook', {
  seconds: 3,
  weights: { face: 0.3, motion: 0.3, text: 0.2, sound: 0.2 },
  motionFull: 3, // mean % change between samples that scores full
  cutBonus: 0.25, // each cut inside the opening
  faceFull: 0.25, // face height, share of the frame, that scores full
  soundFloor: -45, // dB, the first sample louder than this is the sound starting
  onsetFull: 0.5, // seconds: an onset by then scores full, at `seconds` nothing
  textFull: 1.5, // seconds: text by then scores full
  textLate: 0.6, // text after textFull but inside the opening
}, 'the hook: one score for the opening (watchhook.mjs)', (v, where) => {
  // soundFloor is a level in dB, below 0 by nature; every other number is a time, a share or a weight.
  const nums = [...Object.entries(v).filter(([k, x]) => typeof x === 'number' && k !== 'soundFloor'), ...Object.entries(v.weights).map(([k, x]) => [`weights.${k}`, x])];
  for (const [k, x] of nums) if (x < 0) throw new Error(`${where}.${k} wants a number of 0 or more, not ${x}`);
  if (!(Object.values(v.weights).reduce((a, b) => a + b, 0) > 0)) throw new Error(`${where}.weights add to 0`);
});
/** The defaults, the package's API since 0.3.2; a run reads hookWeights(). */
export const HOOK = hookWeights.defaults;

const clamp01 = v => Math.max(0, Math.min(1, v));
const r2 = v => Math.round(v * 100) / 100;

/** 1 by onsetFull, falling straight to 0 at the opening's end; 0 for none. */
export function onsetScore(sec, o = HOOK) {
  if (sec == null || sec >= o.seconds) return 0;
  if (sec <= o.onsetFull) return 1; // also when onsetFull is set to the whole opening
  return r2(clamp01(1 - (sec - o.onsetFull) / (o.seconds - o.onsetFull)));
}

/**
 * The hook from what the run read. Every input is optional:
 *   rows     the samples ({ t, motion, loud?, title? }), t in the file's seconds
 *   from     where the watched window starts (the opening is [from, from + 3))
 *   cutTimes the cut times, in the file's seconds
 *   opening  the scale read's opening ({ hasFace, maxFaceHeight }) or null
 *   audio    the voice read ({ firstSpeechSec }, seconds from the window's start) or null
 *   hasAudio whether the clip has a sound track at all
 *   text     on-screen text finds ([{ t }], seconds from the window's start) or null when no reader ran
 * Returns { score (0-100), band, components: { name: { score, weight, why } | { score: null, why } }, used, lines }.
 */
export function hookRead({ rows = [], from = 0, cutTimes = [], opening = null, audio = null, hasAudio = false, text = null } = {}, o = HOOK) {
  const end = from + o.seconds;
  const open = rows.filter(r => r.t >= from && r.t < end);
  const c = {};

  if (opening && opening.frames !== 0) {
    const h = opening.maxFaceHeight ?? 0;
    const s = opening.hasFace ? r2(0.5 + 0.5 * clamp01(h / o.faceFull)) : 0;
    c.face = { score: s, why: opening.hasFace ? `a face ${Math.round(h * 100)}% of the frame tall${opening.faceCount > 1 ? `, ${opening.faceCount} at once` : ''}` : 'no face in the first three seconds' };
  } else c.face = { score: null, why: 'not read (no face detector ran)' };

  const moving = open.filter(r => !r.title);
  if (moving.length >= 2) {
    const mean = moving.slice(1).reduce((a, r) => a + r.motion, 0) / (moving.length - 1);
    const cuts = cutTimes.filter(t => t > from && t < end).length;
    const s = r2(clamp01(mean / o.motionFull + cuts * o.cutBonus));
    c.motion = { score: s, mean: r2(mean), cuts, why: `mean change ${mean.toFixed(1)}% a sample${cuts ? `, ${cuts} cut${cuts > 1 ? 's' : ''}` : ', no cut'}` };
  } else c.motion = { score: null, why: open.length >= 2 ? 'not read (the opening is a title card, which carries no motion of its own)' : 'not read (fewer than two samples in the opening)' };

  // `text` is either finds ([{ t }]) or the on-screen text read itself
  // (watchtext.mjs: its `opening.firstAt`, seconds from the window's
  // start, corner logos already left out). A read that failed ({ error })
  // counts as not read.
  const finds = Array.isArray(text) ? text : text && !text.error && text.opening ? (text.opening.firstAt != null ? [{ t: text.opening.firstAt }] : []) : null;
  if (finds) {
    const first = finds.map(x => x.t).filter(t => t >= 0 && t < o.seconds).sort((a, b) => a - b)[0];
    const s = first == null ? 0 : first <= o.textFull ? 1 : o.textLate;
    c.text = { score: s, firstSec: first ?? null, why: first == null ? 'no words on screen' : `words on screen at ${first.toFixed(1)} s` };
  } else c.text = { score: null, why: text?.error ? 'not read (the text read failed)' : 'not read (the text read was off)' };

  if (hasAudio && open.some(r => r.loud != null)) {
    // A sample's loudness covers the gap since the sample before it (watch.mjs:
    // "its sound is [t(k-1), t(k))"), so the sound starts at that gap's start.
    const dt = rows.length > 1 ? rows[1].t - rows[0].t : 0;
    const loudAt = open.find(r => r.loud > o.soundFloor);
    const soundSec = loudAt ? r2(Math.max(0, loudAt.t - dt - from)) : null;
    const voiceRead = audio && 'firstSpeechSec' in audio;
    const voiceSec = voiceRead ? audio.firstSpeechSec : null;
    const s = voiceRead ? r2((onsetScore(soundSec, o) + onsetScore(voiceSec, o)) / 2) : onsetScore(soundSec, o);
    const parts = [soundSec == null ? 'quiet the whole opening' : `sound from ${soundSec.toFixed(1)} s`];
    if (voiceRead) parts.push(voiceSec != null && voiceSec < o.seconds ? `a voice at ${voiceSec.toFixed(1)} s` : 'no voice in it');
    c.sound = { score: s, soundSec, voiceSec, why: parts.join(', ') };
  } else c.sound = { score: null, why: hasAudio ? 'not read' : 'not read (no sound track)' };

  const used = Object.keys(o.weights).filter(k => c[k].score != null && o.weights[k] > 0);
  const wsum = used.reduce((a, k) => a + o.weights[k], 0);
  for (const k of used) c[k].weight = r2(o.weights[k] / wsum);
  const score = used.length ? Math.round(100 * used.reduce((a, k) => a + c[k].score * c[k].weight, 0)) : null;
  const band = score == null ? null : score >= 70 ? 'strong' : score >= 40 ? 'middling' : 'weak';
  const res = { seconds: o.seconds, score, band, used, components: c, settings: { ...o, weights: { ...o.weights } } };
  res.lines = hookLines(res);
  return res;
}

/** The summary's line for the hook. */
export function hookLines(h) {
  if (!h || h.score == null) return [`- hook (first ${h?.seconds ?? HOOK.seconds} s): not read`];
  const parts = Object.entries(h.components).map(([k, v]) => (v.score == null ? `${k} ${v.why}` : v.weight == null ? `${k} ${Math.round(v.score * 100)} (${v.why}; weighted 0)` : `${k} ${Math.round(v.score * 100)} (${v.why}; weight ${Math.round(v.weight * 100)}%)`));
  const left = Object.keys(h.components).length - h.used.length;
  const tuned = h.tuned?.length ? ` (weights set by the config or caller: ${h.tuned.join(', ')})` : '';
  return [`- hook (first ${h.seconds} s): ${h.score} of 100, ${h.band}${left ? `, from ${h.used.length} of ${Object.keys(h.components).length} components` : ''}${tuned}; ${parts.join('; ')}`];
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

// What each part counts, in the full marks this run used (a config can set
// them, so the words take the numbers from the read, not from HOOK).
const about = (k, o) => ({
  face: `A person on screen at once. Any face scores half; the rest grows with its size until a face ${Math.round(o.faceFull * 100)}% of the frame tall.`,
  motion: `The picture changes: the mean change between samples against ${o.motionFull}%, plus ${o.cutBonus} for every cut, since a cut is new information.`,
  text: `Words on screen early, for the many who watch with the sound off. Full by ${o.textFull} s, ${Math.round(o.textLate * 100)} by ${o.seconds} s.`,
  sound: `The sound starts at once and a voice soon. Full by ${o.onsetFull} s, nothing at ${o.seconds} s; sound and voice half each where the voice was read.`,
})[k];

/** The report's section: the score, then a table of what makes it up and why. */
export function hookSection(h) {
  if (!h || h.score == null) return null;
  const rows = Object.entries(h.components).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.score == null ? '–' : Math.round(v.score * 100)}</td><td>${v.score == null ? '–' : `${Math.round((v.weight ?? 0) * 100)}%`}</td><td class="prose">${esc(v.why)}</td><td class="prose">${esc(about(k, h.settings ?? HOOK))}</td></tr>`).join('');
  const left = Object.keys(h.components).length - h.used.length;
  return { after: 'best', id: 'hook', title: `Hook (first ${h.seconds} seconds)`,
    html: `<p><strong>${h.score} of 100, ${esc(h.band)}.</strong> What the opening has that keeps a viewer from swiping on${left ? `, from the ${h.used.length} components read (the others' weights are shared out among them)` : ''}. ${h.tuned?.length ? ` The weights are not reelreader's defaults: whoever ran it set ${esc(h.tuned.join(', '))}.` : ' It says what is there, not how many people stayed: no audience data is behind the default weights.'}</p><div class="scroll"><table><thead><tr><th>Part</th><th>Score</th><th>Weight</th><th>Here</th><th>What it counts</th></tr></thead><tbody>${rows}</tbody></table></div>` };
}

/** design.json's copy: no lines. */
export function hookOut(h) {
  if (!h) return null;
  const { lines, ...rest } = h;
  return rest;
}
