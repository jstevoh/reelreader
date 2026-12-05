/**
 * The hook: one number for the first three seconds (R-124).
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
 *           at 0.5, 1.5 and 2.5 s. Any face scores half; the rest grows with
 *           its height until a face a quarter of the frame tall (a close-up
 *           on a phone held upright) scores full. A face, not a body: the
 *           detector reads faces, and a face is what the guides mean.
 *   motion  the picture changes. The mean motion of the opening's samples
 *           against MOTION_FULL, plus a quarter for every cut inside it: a
 *           cut is new information however still the shots on either side.
 *           Motion here is the run's own measure (% change between samples),
 *           which grows with the gap between samples; at the default rates
 *           MOTION_FULL is a lively pour or a walking camera, checked on the
 *           made clips in watchhooktest.mjs, not fitted to anyone's taste.
 *   text    words on screen early. Most short video is watched with the sound
 *           off, so a title or a caption is how the opening speaks then. Full
 *           for text by 1.5 s, 0.6 by 3 s, none after. reelreader reads no
 *           text from pixels yet: the on-screen text reader is its own piece
 *           of work, and `text` here takes its finds ([{ t }], seconds) when
 *           it lands. Until then the component is "not read" and left out.
 *   sound   the sound starts at once, and a voice soon. Onset scores full by
 *           0.5 s and falls to nothing at 3 s; "sound" is the first sample
 *           louder than SOUND_FLOOR dB, "voice" the voice read's
 *           firstSpeechSec (watchaudio.mjs, R-122) where that read ran. With
 *           both, half each; with only loudness, loudness alone. A clip with
 *           no audio track leaves the component out, so a silent artwork is
 *           not marked down for a sound it never had.
 *
 * The weights (WEIGHTS) are a rule of thumb: face and motion carry most,
 * since every viewer sees them, text and sound less, since some viewers have
 * the sound off and many good openings carry no words. A component not read
 * is left out and the rest are scaled up to fill, and the report names which
 * were left out: a score from two components is said to be from two. There
 * is no audience data behind any of this (the owner chose, 2026-12-05, not to
 * line up retention curves), so the score says what the opening has, not how
 * many people stayed. Bands: 70 and up strong, 40 to 70 middling, under 40
 * weak.
 */

export const HOOK = Object.freeze({
  seconds: 3,
  WEIGHTS: Object.freeze({ face: 0.3, motion: 0.3, text: 0.2, sound: 0.2 }),
  MOTION_FULL: 3, // mean % change between samples that scores full
  CUT_BONUS: 0.25, // each cut inside the opening
  FACE_FULL: 0.25, // face height, share of the frame, that scores full
  SOUND_FLOOR: -45, // dB, the first sample louder than this is the sound starting
  ONSET_FULL: 0.5, // seconds: an onset by then scores full, at `seconds` nothing
  TEXT_FULL: 1.5, // seconds: text by then scores full
  TEXT_LATE: 0.6, // text after TEXT_FULL but inside the opening
});

const clamp01 = v => Math.max(0, Math.min(1, v));
const r2 = v => Math.round(v * 100) / 100;

/** 1 by ONSET_FULL, falling straight to 0 at the opening's end; 0 for none. */
export function onsetScore(sec, o = HOOK) {
  if (sec == null || sec >= o.seconds) return 0;
  return r2(clamp01(1 - (sec - o.ONSET_FULL) / (o.seconds - o.ONSET_FULL)));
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
    const s = opening.hasFace ? r2(0.5 + 0.5 * clamp01(h / o.FACE_FULL)) : 0;
    c.face = { score: s, why: opening.hasFace ? `a face ${Math.round(h * 100)}% of the frame tall${opening.faceCount > 1 ? `, ${opening.faceCount} at once` : ''}` : 'no face in the first three seconds' };
  } else c.face = { score: null, why: 'not read (no face detector ran)' };

  const moving = open.filter(r => !r.title);
  if (moving.length >= 2) {
    const mean = moving.slice(1).reduce((a, r) => a + r.motion, 0) / (moving.length - 1);
    const cuts = cutTimes.filter(t => t > from && t < end).length;
    const s = r2(clamp01(mean / o.MOTION_FULL + cuts * o.CUT_BONUS));
    c.motion = { score: s, mean: r2(mean), cuts, why: `mean change ${mean.toFixed(1)}% a sample${cuts ? `, ${cuts} cut${cuts > 1 ? 's' : ''}` : ', no cut'}` };
  } else c.motion = { score: null, why: 'not read (fewer than two samples in the opening)' };

  // `text` is either finds ([{ t }]) or the on-screen text read itself
  // (watchtext.mjs: its `opening.firstAt`, seconds from the window's
  // start, corner logos already left out). A read that failed ({ error })
  // counts as not read.
  const finds = Array.isArray(text) ? text : text && !text.error && text.opening ? (text.opening.firstAt != null ? [{ t: text.opening.firstAt }] : []) : null;
  if (finds) {
    const first = finds.map(x => x.t).filter(t => t >= 0 && t < o.seconds).sort((a, b) => a - b)[0];
    const s = first == null ? 0 : first <= o.TEXT_FULL ? 1 : o.TEXT_LATE;
    c.text = { score: s, firstSec: first ?? null, why: first == null ? 'no words on screen' : `words on screen at ${first.toFixed(1)} s` };
  } else c.text = { score: null, why: 'not read (no on-screen text reader yet)' };

  if (hasAudio && open.some(r => r.loud != null)) {
    // A sample's loudness covers the gap since the sample before it (watch.mjs:
    // "its sound is [t(k-1), t(k))"), so the sound starts at that gap's start.
    const dt = rows.length > 1 ? rows[1].t - rows[0].t : 0;
    const loudAt = open.find(r => r.loud > o.SOUND_FLOOR);
    const soundSec = loudAt ? r2(Math.max(0, loudAt.t - dt - from)) : null;
    const voiceRead = audio && 'firstSpeechSec' in audio;
    const voiceSec = voiceRead ? audio.firstSpeechSec : null;
    const s = voiceRead ? r2((onsetScore(soundSec, o) + onsetScore(voiceSec, o)) / 2) : onsetScore(soundSec, o);
    const parts = [soundSec == null ? 'quiet the whole opening' : `sound from ${soundSec.toFixed(1)} s`];
    if (voiceRead) parts.push(voiceSec != null && voiceSec < o.seconds ? `a voice at ${voiceSec.toFixed(1)} s` : 'no voice in it');
    c.sound = { score: s, soundSec, voiceSec, why: parts.join(', ') };
  } else c.sound = { score: null, why: hasAudio ? 'not read' : 'not read (no sound track)' };

  const used = Object.keys(o.WEIGHTS).filter(k => c[k].score != null);
  const wsum = used.reduce((a, k) => a + o.WEIGHTS[k], 0);
  for (const k of used) c[k].weight = r2(o.WEIGHTS[k] / wsum);
  const score = used.length ? Math.round(100 * used.reduce((a, k) => a + c[k].score * c[k].weight, 0)) : null;
  const band = score == null ? null : score >= 70 ? 'strong' : score >= 40 ? 'middling' : 'weak';
  const res = { seconds: o.seconds, score, band, used, components: c };
  res.lines = hookLines(res);
  return res;
}

/** The summary's line for the hook. */
export function hookLines(h) {
  if (!h || h.score == null) return ['- hook (first 3 s): not read'];
  const parts = Object.entries(h.components).map(([k, v]) => (v.score == null ? `${k} ${v.why}` : `${k} ${Math.round(v.score * 100)} (${v.why}; weight ${Math.round(v.weight * 100)}%)`));
  const left = Object.keys(h.components).length - h.used.length;
  return [`- hook (first 3 s): ${h.score} of 100, ${h.band}${left ? `, from ${h.used.length} of ${Object.keys(h.components).length} components` : ''}; ${parts.join('; ')}`];
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const ABOUT = {
  face: 'A person on screen at once. Any face scores half; the rest grows with its size until a face a quarter of the frame tall.',
  motion: 'The picture changes: the mean change between samples, plus a quarter for every cut, since a cut is new information.',
  text: 'Words on screen early, for the many who watch with the sound off. Full by 1.5 s, 60 by 3 s.',
  sound: 'The sound starts at once and a voice soon. Full by 0.5 s, nothing at 3 s; sound and voice half each where the voice was read.',
};

/** The report's section: the score, then a table of what makes it up and why. */
export function hookSection(h) {
  if (!h || h.score == null) return null;
  const rows = Object.entries(h.components).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.score == null ? '–' : Math.round(v.score * 100)}</td><td>${v.score == null ? '–' : `${Math.round(v.weight * 100)}%`}</td><td>${esc(v.why)}</td><td>${esc(ABOUT[k])}</td></tr>`).join('');
  const left = Object.keys(h.components).length - h.used.length;
  return { after: 'timeline', id: 'hook', title: 'Hook (first 3 seconds)',
    html: `<p><strong>${h.score} of 100, ${esc(h.band)}.</strong> What the opening has that keeps a viewer from swiping on${left ? `, from the ${h.used.length} components read (the others' weights are shared out among them)` : ''}. It says what is there, not how many people stayed: no audience data is behind it.</p><table><thead><tr><th>Part</th><th>Score</th><th>Weight</th><th>Here</th><th>What it counts</th></tr></thead><tbody>${rows}</tbody></table>` };
}

/** design.json's copy: no lines. */
export function hookOut(h) {
  if (!h) return null;
  const { lines, ...rest } = h;
  return rest;
}
