/**
 * Speech, music and silence from the sound alone (PLAN R-122, item 4 of a
 * user's v0.3.0 brief, 2026-12-05).
 *
 * What was reported: run over a few hundred short vertical clips and 5 to 20
 * minute videos, reelreader could not tell a person talking from music under
 * the picture or from nothing at all, unless the clip came with subtitles. The
 * opening read's "sound from 0.0 s" (watchpace.mjs hookRead) fires on the
 * first loud sample, so a clip that opens on ten seconds of music before
 * anyone speaks read as one that talks from its first frame. The loudness
 * column was the only thing the sound gave.
 *
 * What this is: a few classic measures on the mono 8 kHz samples watch.mjs
 * already decodes for the loudness column (no second decode, no model, no
 * dependency), in 256-sample frames (32 ms) a hop of 128 apart, each
 * Hann-windowed into a 256-point FFT (31.25 Hz a bin, 0 to 4 kHz):
 *
 *   speechBandRatio  the share of a frame's energy between 300 and 3400 Hz,
 *                    the telephone band, which carries almost all of what
 *                    makes speech intelligible. The DC bin is left out of
 *                    the total, so a recording with an offset is not read
 *                    as all bass.
 *   spectralFlatness the geometric over the arithmetic mean of the
 *                    magnitudes: near 0 for a voice or an instrument (energy
 *                    in harmonics, quiet between them), about 0.85 for white
 *                    noise (the ratio for Rayleigh-distributed magnitudes).
 *   zcr              zero crossings per sample pair: low for voiced sound,
 *                    about 0.5 for white noise.
 *
 * each the median over the frames louder than -45 dBFS. And four shares and
 * times:
 *
 *   speechActiveShare, firstSpeechSec  the frames read as a voice, and when
 *                    the first quarter second of voice starts (seconds from
 *                    the watched start). A frame is voice when it is loud
 *                    enough, mostly in the speech band, harmonic (not noise),
 *                    not hissing, AND the second around it rise and fall
 *                    the way talk does: the speech band's level, in dB,
 *                    swings by more than 6 dB, with most of its swing at 3
 *                    to 8 a second, the rate syllables come at in every
 *                    language measured (Ding et al. 2017, "Temporal
 *                    modulations in speech and music"). That last test is
 *                    what tells talk from music: a sung line or a pad held
 *                    under a video is as harmonic and as much in the band as
 *                    a voice, but it does not open and close four or five
 *                    times a second; the same paper finds music's
 *                    modulation peaking near 2 a second. Music can still
 *                    move at a syllable's rate (a strum, a tremolo, eighths
 *                    on a hi-hat), but it repeats where talk does not: an
 *                    envelope that matches itself shifted by 0.2 to 1 s over
 *                    the three seconds around is read as music (this test
 *                    is from a sibling draft of this read, 2026-12-05). Gaps under 0.2 s
 *                    between voice frames (a stop consonant, a breath) are
 *                    closed, as voice detectors do.
 *   loudnessRangeDb  the 90th less the 10th percentile of the per-sample
 *                    loudness (stats.tsv's loud_db) over the samples louder
 *                    than -45 dB: a compressed music bed reads a few dB, a
 *                    talk with pauses and emphasis reads more.
 *   silenceShare     the share of frames quieter than -45 dBFS.
 *   clippingShare    the share of samples at or past 32700 of 32767: sound
 *                    recorded too hot, flattened at the top.
 *
 * Every threshold here is a rule of thumb, chosen from the literature and
 * checked on signals made in scripts/watchaudiotest.mjs (silence, a steady
 * tone, a chord held as a music bed, syllable-paced harmonic "speech", noise,
 * a clipped tone, and music that gives way to speech at 5 s). Not yet held
 * to real speech with known times: PLAN R-122 names that as the next check.
 * A singer phrasing in quick syllables can read as voice; rap will.
 */

import { defineWeights } from './watchweights.mjs';

const SR = 8000, N = 256, HOP = 128;
const BIN = SR / N;                                  // 31.25 Hz
const MOD_N = 64;                                    // 1.024 s of frames at 62.5 a second
const MOD_STEP = 8;                                  // the modulation window moves 0.128 s at a time
const PER_N = 192, PER_LAG = [12, 64];               // 3 s around; lags 0.2 to 1 s

/**
 * The voice gates and bars (see the comment above for each one's reason),
 * adjustable through the config's `weights.audio` (scripts/watchweights.mjs,
 * docs/weights.md). The sample rate, frame and window sizes are how the read
 * is computed and stay constants. The speech band defaults to bins 10..108.
 */
export const audioWeights = defineWeights('audio', {
  silentDb: -45, clip: 32700, bandLoHz: 300, bandHiHz: 3400,
  minBand: 0.5, maxFlat: 0.5, maxZcr: 0.45,
  modMinDepth: 6, modMinRatio: 0.5, syllableLoHz: 3, syllableHiHz: 8, modTopHz: 15, periodicMax: 0.6,
  fillGapSec: 0.2, minSpeechSec: 0.25, holdSec: 1.5,
  voiceShareMin: 0.02, clippedShareMin: 0.001,
  shockDb: 10, heardDb: -50, heardSec: 0.5, joltOverDb: 6, lraWide: 20, peakDbtp: -1,
}, 'voice and music from the sound alone (watchaudio.mjs)');

const hann = n => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
const WIN = hann(N), MOD_WIN = hann(MOD_N);

/** In-place radix-2 FFT of a real or complex signal; n a power of two. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const quant = (xs, p) => { if (!xs.length) return null; const s = Float64Array.from(xs).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const r3 = x => (x == null ? null : Math.round(x * 1000) / 1000);

/**
 * The audio read. `pcm`: mono 8 kHz Int16Array starting at the watched start
 * (as watch.mjs's decodeAudio gives it); `loud`: the per-sample loudness in
 * dB (stats.tsv's loud_db), for the loudness range, else the frames' own
 * levels are used. Null with no samples.
 */
export function audioRead(pcm, { loud = null, w = audioWeights() } = {}) {
  if (!pcm || pcm.length < N) return null;
  const CLIP = w.clip, SILENT_DB = w.silentDb;
  const BAND_LO = Math.ceil(w.bandLoHz / BIN), BAND_HI = Math.floor(w.bandHiHz / BIN);
  let clipped = 0;
  for (let i = 0; i < pcm.length; i++) if (pcm[i] >= CLIP || pcm[i] <= -CLIP) clipped++;
  const F = Math.floor((pcm.length - N) / HOP) + 1;
  const db = new Float64Array(F), band = new Float64Array(F), flat = new Float64Array(F), zcr = new Float64Array(F), bandDb = new Float64Array(F);
  const NB = BAND_HI - BAND_LO + 1, bandP = new Float32Array(F * NB);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < F; f++) {
    const o = f * HOP;
    let e = 0, zc = 0;
    for (let i = 0; i < N; i++) {
      const s = pcm[o + i];
      e += s * s;
      if (i && (s >= 0) !== (pcm[o + i - 1] >= 0)) zc++;
      re[i] = (s / 32768) * WIN[i]; im[i] = 0;
    }
    db[f] = 20 * Math.log10(Math.sqrt(e / N) / 32768 + 1e-9);
    zcr[f] = zc / (N - 1);
    fft(re, im);
    let tot = 0, inBand = 0, logSum = 0, magSum = 0;
    for (let k = 1; k <= N / 2; k++) {
      const p = re[k] * re[k] + im[k] * im[k], m = Math.sqrt(p);
      tot += p; if (k >= BAND_LO && k <= BAND_HI) { inBand += p; bandP[f * NB + k - BAND_LO] = p; }
      logSum += Math.log(m + 1e-12); magSum += m;
    }
    band[f] = tot > 0 ? inBand / tot : 0;
    const M = N / 2;
    flat[f] = magSum > 0 ? Math.exp(logSum / M) / (magSum / M) : 1;
    // The speech band's level, floored 60 dB down so a pause reads as a deep
    // dip and not as minus infinity.
    bandDb[f] = Math.max(-60, 10 * Math.log10(inBand / (N * N / 4) + 1e-12));
  }

  // The speech band's level again with what holds still taken out (PLAN
  // R-178). A voice under a score: the Sintel trailer's spoken lines read
  // "no voice", and a made voice under a held, swelling chord at the
  // voice's own level read 0% voice where alone it reads 83%: the chord's
  // steady energy fills the band between syllables, so the band's level no
  // longer swings 6 dB at the syllables' pace. Each bin's power, less its
  // own minimum over the second and a half around (minimum statistics, as a
  // noise estimate is taken in speech enhancement: Martin 2001), in dB and
  // averaged over the band's bins, says how far the band stands above its
  // own floor: what comes and goes within that time, the syllables, and not
  // a held note. In dB, so a chord's slow swell (a quarter up and down every
  // two seconds) adds a dB or two and not the half again of its power that a
  // difference of powers did, which buried the syllables' rate in the
  // swell's (tried first: 0% voice still). The made voice under the chord at
  // its own level now swings 8 to 12 dB at the syllables' pace, the chord
  // alone 1 to 1.5 dB. A frame is voice when either level, the whole band's
  // or this one, swings as talk does.
  const fps = SR / HOP;
  const MINW = Math.round(w.holdSec * fps), half = MINW >> 1, bandDbR = new Float64Array(F), dq = new Int32Array(F);
  const resid = new Float64Array(F);
  for (let k = 0; k < NB; k++) {
    // A sliding minimum over ±half frames (a monotone deque, one pass).
    let h0 = 0, h1 = 0;
    for (let f = 0, add = 0; f < F; f++) {
      for (; add < F && add <= f + half; add++) { const v = bandP[add * NB + k]; while (h1 > h0 && bandP[dq[h1 - 1] * NB + k] >= v) h1--; dq[h1++] = add; }
      while (dq[h0] < f - half) h0++;
      resid[f] += Math.max(0, 10 * Math.log10((bandP[f * NB + k] + 1e-3) / (bandP[dq[h0] * NB + k] + 1e-3))) / NB;
    }
  }
  for (let f = 0; f < F; f++) bandDbR[f] = resid[f];
  // Syllable-rate modulation of the speech band's level, over 1 s windows (a 2 s window let one 0.3 s breath dominate the envelope's spectrum: on the made speech, 52% voice against 69%)
  // moved 0.128 s at a time; each frame takes the window centred nearest it.
  const modOk = new Uint8Array(F);
  const lo = Math.round(w.syllableLoHz * MOD_N / fps), hi = Math.round(w.syllableHiHz * MOD_N / fps), all = Math.round(w.modTopHz * MOD_N / fps);
  const mr = new Float64Array(MOD_N), mi = new Float64Array(MOD_N);
  for (const lev of [bandDb, bandDbR]) {
    for (let c = 0; c < F; c += MOD_STEP) {
      const s0 = Math.max(0, Math.min(F - MOD_N, c - MOD_N / 2)), len = Math.min(MOD_N, F);
      let mean = 0; for (let i = 0; i < len; i++) mean += lev[s0 + i]; mean /= len;
      let v = 0;
      for (let i = 0; i < MOD_N; i++) { const d = i < len ? lev[s0 + i] - mean : 0; v += d * d; mr[i] = d * MOD_WIN[i]; mi[i] = 0; }
      const depth = Math.sqrt(v / len) * 2;            // about the swing, peak to trough, of a sine-like envelope
      fft(mr, mi);
      let syl = 0, tot = 0;
      for (let k = 1; k <= all; k++) { const p = mr[k] * mr[k] + mi[k] * mi[k]; tot += p; if (k >= lo && k <= hi) syl += p; }
      let ok = depth > w.modMinDepth && tot > 0 && syl / tot > w.modMinRatio;
      // Syllables come at an uneven pace; a beat, a strum or a tremolo repeats.
      // An envelope that matches itself shifted by 0.2 to 1 s over the three
      // seconds around (normalised autocorrelation over periodicMax) is music,
      // however syllable-like its rate.
      if (ok) {
        const p0 = Math.max(0, c + MOD_STEP / 2 - PER_N / 2), p1 = Math.min(F, p0 + PER_N), L = p1 - p0;
        let m = 0; for (let i = p0; i < p1; i++) m += lev[i]; m /= L;
        let e = 0; for (let i = p0; i < p1; i++) e += (lev[i] - m) ** 2;
        let per = 0;
        for (let lag = PER_LAG[0]; lag <= PER_LAG[1] && lag < L / 2; lag++) {
          let cc = 0; for (let i = p0; i + lag < p1; i++) cc += (lev[i] - m) * (lev[i + lag] - m);
          per = Math.max(per, (cc / e) * (L / (L - lag)));
        }
        if (e > 0 && per > w.periodicMax) ok = false;
      }
      for (let f = c; f < Math.min(F, c + MOD_STEP); f++) if (ok) modOk[f] = 1;
    }
  }

  const voiced = new Uint8Array(F);
  for (let f = 0; f < F; f++) voiced[f] = db[f] > SILENT_DB && band[f] > w.minBand && flat[f] < w.maxFlat && zcr[f] < w.maxZcr && modOk[f] ? 1 : 0;
  // Close short gaps between voice frames.
  const gap = Math.round(w.fillGapSec * fps);
  for (let f = 0, last = -1; f < F; f++) {
    if (!voiced[f]) continue;
    if (last >= 0 && f - last > 1 && f - last - 1 <= gap) for (let g = last + 1; g < f; g++) voiced[g] = 1;
    last = f;
  }
  let active = 0, firstSpeechSec = null;
  const need = Math.ceil((w.minSpeechSec * SR - N) / HOP) + 1;
  for (let f = 0, run = 0; f < F; f++) {
    if (voiced[f]) { active++; run++; if (run >= need && firstSpeechSec == null) firstSpeechSec = ((f - run + 1) * HOP) / SR; } else run = 0;
  }

  const loudIdx = [...db.keys()].filter(f => db[f] > SILENT_DB);
  const pick = arr => loudIdx.map(f => arr[f]);
  const levels = (loud ?? [...db]).filter(x => x > SILENT_DB);
  const p10 = quant(levels, 0.1), p90 = quant(levels, 0.9);
  return {
    frames: F,
    speechBandRatio: r3(quant(pick(band), 0.5)),
    spectralFlatness: r3(quant(pick(flat), 0.5)),
    zcr: r3(quant(pick(zcr), 0.5)),
    speechActiveShare: r3(active / F),
    firstSpeechSec: firstSpeechSec == null ? null : Math.round(firstSpeechSec * 100) / 100,
    loudnessRangeDb: p10 == null ? null : Math.round((p90 - p10) * 10) / 10,
    silenceShare: r3((F - loudIdx.length) / F),
    clippingShare: Math.round((clipped / pcm.length) * 1e5) / 1e5,
  };
}

/**
 * Whether a track holds anything to hear. `loud` is the track's level in dB of
 * full scale, one value a sample, `rate` samples a second. Null when it does;
 * else { medianDb, peakDb }: a silent track, which every read then treats as
 * no sound at all (PLAN R-73). The Apollo 11 launch reel's transfer carries a
 * track of nothing but its own noise (median -64 dB over 210 s) and read "the
 * motion keeps its own time, apart from the music"; a phone or an editor
 * writes a track of digital silence and got a hook score of 0 for sound, a
 * beat looked for and a loudness to fix.
 *
 * Why time over a level and not the median: a mostly quiet film with one
 * spoken line has a silent median and is not a silent film. `heardDb` is the
 * level the dead-stretch read calls silent; `heardSec` in all over it is
 * enough to be a sound, so a splice's click or a plug's pop is not.
 */
export function silentTrack(loud, rate, w = audioWeights()) {
  if (!loud?.length) return null;
  if (loud.filter(x => x > w.heardDb).length / rate >= w.heardSec) return null;
  const s = [...loud].sort((a, b) => a - b);
  return { medianDb: s[s.length >> 1], peakDb: s.at(-1) };
}

/** One line for summary.md, or none without a read. */
export function audioLines(a, w = audioWeights()) {
  if (!a) return [];
  const pct = x => `${Math.round(x * 100)}%`;
  const voice = a.speechActiveShare >= w.voiceShareMin
    ? `a voice in about ${pct(a.speechActiveShare)} of it, first at ${a.firstSpeechSec != null ? `${a.firstSpeechSec.toFixed(1)} s` : 'no steady stretch'}`
    : 'no voice heard';
  const parts = [voice, `silent ${pct(a.silenceShare)}`];
  if (a.loudnessRangeDb != null) parts.push(`loudness range ${a.loudnessRangeDb.toFixed(0)} dB`);
  if (a.clippingShare >= w.clippedShareMin) parts.push(`clipped on ${(a.clippingShare * 100).toFixed(1)}% of samples`);
  return [`- voice and music (from the sound alone, a rule of thumb): ${parts.join('; ')}; speech band ${pct(a.speechBandRatio ?? 0)} of the energy, flatness ${a.spectralFlatness?.toFixed(2) ?? '?'}`];
}

/**
 * Loudness comfort on a big screen (item 3 of a user's v0.4.0 brief,
 * 2026-12-06): what a living-room viewer reaches for the remote over.
 *
 * What was reported: loudnessRangeDb above is the spread of unweighted 8 kHz
 * levels, which is not what a television, a broadcaster or a platform's
 * levelling measures, and nothing said whether the sound jumps. Two kinds of
 * number here:
 *
 *   ebur128Lufs, ebur128LraLu, truePeakDbfs  ffmpeg's own EBU R128 meter
 *                    (the K-weighted, gated loudness every broadcaster and
 *                    platform levels by; LRA, its loudness range in LU; the
 *                    4x oversampled true peak), from the one ebur128 pass
 *                    the platform read already made (watchplatform.mjs
 *                    measureLoudness), over the watched span. Not computed
 *                    here from the 8 kHz samples: K-weighting is defined at
 *                    48 kHz and the true peak needs the samples between the
 *                    stored ones, which 8 kHz has thrown away.
 *   audioShockRatePm, rmsStdDb  from the 8 kHz samples, RMS levels of one
 *                    second, each floored at silentDb so a pause is a
 *                    level and not minus infinity. A shock is a second
 *                    louder than the one before by shockDb (10 dB, about
 *                    twice as loud to the ear) or more: a cut from a quiet
 *                    line to a stinger, a clip that opens silent and slams
 *                    in. Rises only: a drop by 10 dB is a scene going quiet,
 *                    which no one jumps at. Per minute of the watched span.
 *                    rmsStdDb is the standard deviation of the seconds'
 *                    levels over the seconds louder than silentDb: a
 *                    levelled master a dB or two, a talk with music stings
 *                    several. A second long because the brief asks for
 *                    second-to-second jumps, and because a syllable's own
 *                    rise and fall in 32 ms frames swings 20 dB in every
 *                    voice. Null under two whole seconds.
 *
 *                    The pair of seconds slides by a tenth (R-213). It was
 *                    first taken on whole seconds of the file, and a jump
 *                    that landed mid-second was split across two of them: a
 *                    12 dB step at 5.5 s read 9.3 dB and then 2.7, no
 *                    shock, while the same step at 5.0 s was one. Now both
 *                    are one, at the tenth it lands on. Rises within a second
 *                    of a larger one are that one. rmsStdDb keeps whole
 *                    seconds: a spread has no edge to straddle.
 *
 *   audioJolts       the shocks worth naming, [{ t, db }]: those that land
 *                    joltOverDb (6 dB) or more over the clip's own usual
 *                    second (the median of the seconds that are not silent).
 *                    A talker who stops for a second and goes on is a rise of
 *                    20 dB and nobody's jump; a sting over the talk is.
 *
 * `ebu` is measureLoudness's answer ({ integrated, truePeak, lra }) or null.
 * Checked on made sound in watchaudiotest.mjs (j).
 */
export function audioComfort(pcm, ebu = null, w = audioWeights(), from = 0) {
  const secs = pcm ? Math.floor(pcm.length / SR) : 0;
  const lv = [];
  for (let s = 0; s < secs; s++) {
    let e = 0; for (let i = s * SR; i < (s + 1) * SR; i++) e += pcm[i] * pcm[i];
    lv.push(Math.max(w.silentDb, 20 * Math.log10(Math.sqrt(e / SR) / 32768 + 1e-9)));
  }
  // The same levels sliding by a tenth of a second: level[j] is the second
  // that starts at j tenths, so a rise is level[j + 10] against level[j].
  const hop = SR / 10, tenths = pcm ? Math.floor(pcm.length / hop) : 0, sum = new Float64Array(tenths + 1);
  for (let j = 0; j < tenths; j++) { let e = 0; for (let i = j * hop; i < (j + 1) * hop; i++) e += pcm[i] * pcm[i]; sum[j + 1] = sum[j] + e; }
  const level = [];
  for (let j = 0; j + 10 <= tenths; j++) level.push(Math.max(w.silentDb, 20 * Math.log10(Math.sqrt((sum[j + 10] - sum[j]) / SR) / 32768 + 1e-9)));
  const usual = quant(level.filter(x => x > w.silentDb), 0.5);
  const shocks = [];
  level.map((x, j) => ({ j: j + 10, db: level[j + 10] - x })).filter(x => x.db >= w.shockDb).sort((a, b) => b.db - a.db || a.j - b.j)
    .forEach(x => { if (!shocks.some(y => Math.abs(y.j - x.j) < 10)) shocks.push(x); });
  const jolts = shocks.filter(x => usual != null && level[x.j] - usual >= w.joltOverDb).sort((a, b) => a.j - b.j);
  const loudS = lv.filter(x => x > w.silentDb);
  const m = loudS.reduce((a, b) => a + b, 0) / (loudS.length || 1);
  const sd = loudS.length >= 2 ? Math.sqrt(loudS.reduce((a, b) => a + (b - m) ** 2, 0) / loudS.length) : null;
  const r1 = x => (x == null ? null : Math.round(x * 10) / 10);
  return {
    ebur128Lufs: r1(ebu?.integrated ?? null),
    ebur128LraLu: r1(ebu?.lra ?? null),
    truePeakDbfs: r1(ebu?.truePeak ?? null),
    audioShockRatePm: secs >= 2 ? Math.round((shocks.length / (pcm.length / SR / 60)) * 100) / 100 : null,
    rmsStdDb: secs >= 2 ? r1(sd) : null,
    audioJolts: secs >= 2 ? jolts.slice(0, 20).map(x => ({ t: r1(from + x.j / 10), db: r1(x.db) })) : null,
  };
}

/**
 * The comfort numbers as a summary line (R-212), or none with nothing
 * measured. The numbers are always given; what is named after them is what a
 * person at home would act on, each bar a rule of thumb with its reason:
 *
 *   range over lraWide (20 LU)   the loud passages play four times as loud to
 *                    the ear as the quiet ones, so one volume setting does not
 *                    serve both in a living room. A feature film's cinema mix
 *                    sits near there; talk and music video are far under.
 *   peak over peakDbtp (-1)      EBU R 128's own ceiling, and the platform
 *                    read's: over it a lossy encode may clip.
 *   any jolt         the times are given, so each can be listened to.
 */
export function comfortLines(a, w = audioWeights()) {
  if (a?.ebur128Lufs == null) return [];
  const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const jolts = a.audioJolts ?? [], named = [];
  if (a.ebur128LraLu > w.lraWide) named.push('a wide range: the quiet parts want the volume up and the loud ones down');
  if (a.truePeakDbfs > w.peakDbtp) named.push(`peaks over ${w.peakDbtp} dBTP, which may clip once a platform encodes it`);
  if (jolts.length) named.push(`${jolts.length} sudden jump${jolts.length > 1 ? 's' : ''} well over the usual level, at ${jolts.slice(0, 5).map(x => `${stamp(x.t)} (+${Math.round(x.db)} dB)`).join(', ')}${jolts.length > 5 ? ', …' : ''}`);
  return [`- loudness comfort: ${a.ebur128Lufs} LUFS${a.ebur128LraLu != null ? `, range ${a.ebur128LraLu} LU` : ''}${a.truePeakDbfs != null ? `, true peak ${a.truePeakDbfs} dBTP` : ''}${a.audioShockRatePm != null ? `, ${a.audioShockRatePm} rises of ${w.shockDb} dB or more a minute` : ''}${named.length ? `; ${named.join('; ')}` : '; nothing to reach for the remote over'}`];
}
