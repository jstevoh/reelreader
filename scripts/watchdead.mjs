/**
 * Dead stretches, for the watch tool (scripts/watch.mjs, PLAN R-151).
 *
 * What was asked: the owner wanted reelreader to point at the places where a
 * viewer is most likely to leave, without any audience data (retention
 * curves were ruled out): windows where nothing changes in the picture,
 * nobody speaks and nothing new arrives in the sound. Each of those alone is
 * fine, often good: a held shot under a voice is how most interviews work, a
 * silent moving shot is how most liquid footage works. All three at once,
 * for seconds on end, is the stretch where nothing is being given to the
 * viewer, and that is what this read lists.
 *
 * Three questions are asked of every sample, and a sample is dead only when
 * all three come back no:
 *
 *   Is the picture new?  The sample's 32×18 brightness thumbnail (the one
 *                    watch.mjs already keeps for the dissolve and repetition
 *                    reads) against every thumbnail between NEAR (0.5 s) and
 *                    FAR (2 s) before it; the nearest of those is its
 *                    novelty, in percent of full brightness, and over NEW
 *                    (0.8%) the picture is new. Not the change from the
 *                    previous sample, which is watch.mjs's motion: a slow
 *                    drift changes little from one sample to the next but
 *                    a lot over half a second, and is new; a shot that sways
 *                    or flickers back and forth changes a lot from sample to
 *                    sample but comes back to where it was within two
 *                    seconds, and is not. Skipping the last half second is
 *                    what makes the drift count: against the frame just
 *                    before, every drift is near zero. NEW sits between the
 *                    made clips in watchdeadtest.mjs: a held frame through
 *                    libvpx reads 0.0, a frame swaying on a one-second cycle
 *                    under 0.6, while dye drifting at a third of the
 *                    known-answer clips' speed reads 1.1 to 1.3 (and at
 *                    their speed 2 to 3.7). A cut or a
 *                    dissolve is new by definition, and so is a title card
 *                    (text on screen is information, and the eye needs the
 *                    seconds to read it). The first NEAR of the clip has
 *                    nothing to compare with and counts as new: an opening
 *                    is information.
 *
 *   Is there a new sound? The 8 kHz sound watch.mjs already decodes, in
 *                    frames of 32 ms every 16 ms, read twice: as it is, and
 *                    pre-emphasised (each sample less 0.95 of the one before,
 *                    which lifts consonants, clicks and higher notes over a
 *                    bass bed). An onset is a frame louder than SOUND_FLOOR
 *                    (-45 dBFS) that has risen by RISE (6 dB) or more over the
 *                    quietest of the 128 ms before it, in either reading,
 *                    and has dipped 3 dB since the last onset. A
 *                    syllable, a word, a drum hit, a new note, a door all
 *                    make one; silence, room tone, a hum, a drone and a
 *                    held chord make none, which is the point: they are
 *                    sound, but nothing new is in them. Any sample within
 *                    HOLD (0.6 s) of an onset has new sound, so a sentence
 *                    with ordinary pauses between words is one block of
 *                    sound, and a pause between sentences of under about
 *                    1.2 s never opens a gap. No track: there is never a new
 *                    sound.
 *
 *   Is it long enough to matter? A dead stretch is a run of dead samples
 *                    lasting MIN_SEC (2 s) or more (and at least three
 *                    samples). Under two seconds is a beat, a breath, a held
 *                    look, which editors use on purpose; past two seconds of
 *                    nothing is where short-form editors cut. This is a rule
 *                    of thumb, not a trained threshold: with no retention
 *                    data, nothing here says that a viewer did leave, only
 *                    where nothing was given to them.
 *
 * Reported: every stretch with its start, end, length and its sound
 * ("silent" under -50 dB median loudness or no track, else "steady": sound
 * that carries on without anything new in it); the count, total and share
 * of the watched time; the longest; and when the first starts. Beside them,
 * pictureHoldShare: the share of the time inside a held picture of MIN_SEC
 * or more whatever the sound does, so a talking head held for a minute
 * reads as held picture but not as dead (the voice carries it).
 *
 * What it cannot see (PLAN R-151 gaps): a voice that says nothing new (a
 * repeated phrase) is new sound to it; a legato melody with no attacks and
 * no level change reads as no new sound; text that changes on a still
 * background reads as new picture only once the change moves the 32×18
 * thumbnail by NEW, which small captions do not.
 */

import { TW, TH } from './watchcuts.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The read's numbers, adjustable through the config's `weights.deadStretches`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150). DEAD is the
 * defaults, kept as the package's API since 0.3.2; a run reads deadWeights().
 * The frame and hop of the onset detector (N, HOP) and its 3 dB re-arm are how
 * an onset is found, not where a bar sits, so they stay constants.
 */
export const deadWeights = defineWeights('deadStretches', { near: 0.5, far: 2.0, newPct: 0.8, soundFloor: -45, rise: 6, riseWin: 0.128, hold: 0.6, minSec: 2.0, minSamples: 3, silentDb: -50 },
  'stretches with nothing new in the picture or the sound (watchdead.mjs)');
export const DEAD = deadWeights.defaults;

const SR = 8000, N = 256, HOP = 128;
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return (s / a.length) * 100; };
const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;

/**
 * The times (seconds from the sound's start) of every onset in 8 kHz int16
 * `pcm`: a frame over the floor that rose by `rise` dB over the quietest of
 * the frames in the `riseWin` before it, in the plain or the pre-emphasised
 * reading. After an onset, the next waits for a 3 dB dip and 144 ms.
 */
export function soundOnsets(pcm, o = deadWeights()) {
  if (!pcm || pcm.length < N) return [];
  const F = Math.floor((pcm.length - N) / HOP) + 1;
  const plain = new Float64Array(F), emph = new Float64Array(F);
  for (let f = 0; f < F; f++) {
    const s0 = f * HOP;
    let e = 0, ep = 0;
    for (let i = s0; i < s0 + N; i++) {
      const x = pcm[i] / 32768, y = x - 0.95 * (i ? pcm[i - 1] / 32768 : 0);
      e += x * x; ep += y * y;
    }
    plain[f] = 10 * Math.log10(e / N + 1e-12);
    emph[f] = 10 * Math.log10(ep / N + 1e-12);
  }
  // One onset, then none until the sound has dipped 3 dB under its peak
  // since (in either reading) and the frames it rose from have left the
  // window. Without the dip a syllable's slow swell rose 6 dB again against
  // its own first frames: the made voice read 62 onsets, then 49 with the
  // wait alone, for 31 syllables. Without the wait a sound that starts
  // mid-frame rose twice against the same silence (6.00 and 6.10 s).
  const back = Math.max(1, Math.round((o.riseWin * SR) / HOP)), wait = back + 1;
  const out = [];
  let last = -Infinity, armed = true, pk = [-Infinity, -Infinity];
  for (let f = 1; f < F; f++) {
    if (!armed) {
      pk = [Math.max(pk[0], plain[f]), Math.max(pk[1], emph[f])];
      if (plain[f] < pk[0] - 3 || emph[f] < pk[1] - 3) armed = true;
    }
    if (!armed || f - last < wait || plain[f] <= o.soundFloor) continue;   // the floor is on the plain level: emphasis alone lifts hiss
    let hit = false;
    for (const d of [plain, emph]) {
      let lo = Infinity;
      for (let j = Math.max(0, f - back); j < f; j++) lo = Math.min(lo, d[j]);
      if (d[f] - lo >= o.rise) { hit = true; break; }
    }
    if (hit) { out.push(((f * HOP) + N / 2) / SR); last = f; armed = false; pk = [plain[f], emph[f]]; }
  }
  return out;
}

/**
 * `thumbs[k]` is sample k's TW×TH thumbnail, `rows[k]` its row (t, and the
 * flags title, cut, fade; loud in dB when there is sound), `rate` samples a
 * second, `pcm` the 8 kHz sound from the watched start or null, `from` the
 * watched start in seconds. Returns { minSec, hasSound, stretches: [{ from,
 * to, sec, sound }], count, deadSec, deadShare, longestSec, firstAt,
 * pictureHoldShare } or null with under four samples.
 */
export function deadStretchRead({ thumbs, rows, rate, pcm = null, from = 0 }, o = deadWeights()) {
  const n = Math.min(thumbs.length, rows.length);
  if (n < 4 || !(rate > 0)) return null;
  const near = Math.max(1, Math.round(o.near * rate)), far = Math.max(near, Math.round(o.far * rate));

  // The picture: new against everything NEAR to FAR before it, inside the shot.
  const newPic = new Uint8Array(n);
  let shotStart = 0;
  for (let k = 0; k < n; k++) {
    const r = rows[k];
    if (r.cut || r.fade) shotStart = k;
    if (r.cut || r.fade || r.title || k - near < shotStart || thumbs[k]?.length !== TW * TH) { newPic[k] = 1; continue; }
    let nov = Infinity;
    for (let j = k - near; j >= Math.max(shotStart, k - far) && nov > o.newPct; j--) {
      if (thumbs[j]?.length === TW * TH && !rows[j].title) nov = Math.min(nov, diff(thumbs[k], thumbs[j]));
    }
    newPic[k] = nov > o.newPct ? 1 : 0;
  }

  // The sound: a sample is covered when an onset falls within HOLD of its time.
  const hasSound = !!(pcm && pcm.length >= N);
  const newSound = new Uint8Array(n);
  if (hasSound) {
    const on = soundOnsets(pcm, o);
    let i = 0;
    for (let k = 0; k < n; k++) {
      const t = rows[k].t - from;
      while (i < on.length && on[i] < t - o.hold) i++;
      if (i < on.length && on[i] <= t + o.hold) newSound[k] = 1;
    }
  }

  const runs = (dead) => {
    const out = [];
    for (let k = 0; k < n;) {
      if (!dead(k)) { k++; continue; }
      let e = k; while (e + 1 < n && dead(e + 1)) e++;
      const sec = (e - k + 1) / rate;
      if (sec >= o.minSec - 1e-9 && e - k + 1 >= o.minSamples) out.push([k, e, sec]);
      k = e + 1;
    }
    return out;
  };
  const span = n / rate;
  const holds = runs(k => !newPic[k]);
  const dead = runs(k => !newPic[k] && !newSound[k]);
  const med = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : -Infinity; };
  const stretches = dead.map(([a, b, sec]) => ({
    from: r2(rows[a].t), to: r2(rows[b].t + 1 / rate), sec: r2(sec),
    sound: hasSound && med(rows.slice(a, b + 1).map(r => r.loud)) > o.silentDb ? 'steady' : 'silent',
  }));
  const deadSec = dead.reduce((s, x) => s + x[2], 0);
  return {
    minSec: o.minSec,
    hasSound,
    stretches,
    count: stretches.length,
    deadSec: r2(deadSec),
    deadShare: r3(deadSec / span),
    longestSec: stretches.length ? Math.max(...stretches.map(s => s.sec)) : 0,
    firstAt: stretches.length ? stretches[0].from : null,
    pictureHoldShare: r3(holds.reduce((s, x) => s + x[2], 0) / span),
  };
}

/** The summary.md line. `stamp` formats seconds as m:ss. */
export function deadLines(d, stamp = s => `${s.toFixed(1)} s`) {
  if (!d) return [];
  const pct = v => `${Math.round(v * 100)}%`;
  if (!d.count) return [`- dead stretches (no new picture and no new sound for ${d.minSec} s or more): none; held picture ${pct(d.pictureHoldShare)} of the time${d.hasSound ? '' : ' (no sound track: judged on the picture alone)'}`];
  const shown = d.stretches.slice(0, 6).map(s => `${stamp(s.from)} to ${stamp(s.to)} (${s.sec.toFixed(1)} s, ${s.sound})`);
  return [`- dead stretches (no new picture and no new sound for ${d.minSec} s or more): ${d.count}, ${d.deadSec.toFixed(1)} s in all (${pct(d.deadShare)}), the longest ${d.longestSec.toFixed(1)} s: ${shown.join(', ')}${d.count > 6 ? `, and ${d.count - 6} more` : ''}; held picture ${pct(d.pictureHoldShare)} of the time${d.hasSound ? '' : ' (no sound track: judged on the picture alone)'}`];
}
