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
 *                    the watched start). Two ways a frame can read as voice:
 *                    (1) the whole-band way: loud enough, mostly in the
 *                    speech band, harmonic (not noise), not hissing, AND the
 *                    second around it rises and falls the way talk does:
 *                    the speech band's level, in dB (either the whole band's
 *                    or above each bin's 1.5 s floor), swings by more than
 *                    6 dB, with most of its swing at 3 to 8 a second, the
 *                    rate syllables come at in every language measured (Ding
 *                    et al. 2017, "Temporal modulations in speech and
 *                    music"). Music can still move at a syllable's rate (a
 *                    strum, a tremolo, eighths on a hi-hat), but it repeats
 *                    where talk does not: an envelope that matches itself
 *                    shifted by 0.2 to 1 s over the three seconds around
 *                    (bandPerMaxSec, bandPerWinSec — kept separate from the
 *                    comb path's 1.6 s span so a slow repeating bass or drum
 *                    loop under a clear voice does not refuse it) is read as
 *                    music (this test is from a sibling draft of this read,
 *                    2026-12-05). To keep high-pitched melodies (above 300 Hz)
 *                    and low solo instruments out without losing clear voices
 *                    over noisy music, the window also needs a voice-range
 *                    comb above bandCombMinDb (5 dB, lower than the comb
 *                    path's 8 dB, which refused noisy-mix voice windows that
 *                    the whole-band path previously heard) and either moving
 *                    formants independent of pitch (below) or dominant,
 *                    broadband speech-band energy (over bandFallbackMin of
 *                    frame energy and flatness above bandFallbackFlat —
 *                    covering flat-spectrum synthetic speech and very clear
 *                    telephone-band talk where formants barely shift).
 *                    (2) the moving harmonic comb (PLAN R-178): a voice
 *                    under a bass-heavy or orchestral score can hold only
 *                    0.15 to 0.25 of the frame's energy in the speech band
 *                    and swing under 6 dB overall, so the whole-band gates
 *                    miss it even when the voice is clearly audible between
 *                    the score's notes. A 512-sample (64 ms) Hann window
 *                    zero-padded to a 1024-point FFT (7.8125 Hz a bin)
 *                    resolves harmonics down to 80 Hz. Each bin's log power
 *                    has its own sliding minimum over holdSec subtracted,
 *                    so steady chords and bass drones drop near zero while
 *                    a voice's moving harmonics stand out in the gaps
 *                    between them. For each candidate pitch f0 from 80 to
 *                    300 Hz (24 steps an octave, refined by parabolic
 *                    interpolation across log-f0), the comb contrast is the
 *                    40th percentile of the local-peak residuals at the
 *                    harmonics h*f0 in 280-3050 Hz less the median of the
 *                    local-peak residuals halfway between them. Using the
 *                    same peak width on both sides removes noise bias, and
 *                    using the 40th percentile kills subharmonics: a note at
 *                    2*f0, 3*f0 or higher leaves at least half of f0's
 *                    harmonics empty, so the 40th percentile collapses to
 *                    the trough, whereas a real voice keeps most of its
 *                    harmonics lit. A frame is voice when its comb contrast
 *                    exceeds combFrameMinDb inside a 1 s window whose comb
 *                    p90 exceeds combMinDb, swings by combModMinDepth at
 *                    syllable rates (combModMinRatio), does not repeat
 *                    (over lags from 1/syllableHiHz to perMaxSec on the
 *                    comb contrast itself, so a repeating drum beat behind
 *                    the voice does not mask the check while arpeggios and
 *                    repeating harmonic loops past 1 s are still caught),
 *                    keeps the three formant regions moving together
 *                    (formantCohMin), moves its spectral shape independently
 *                    of pitch (fmtIndMinDb: RMS residual spread of the
 *                    mean-centered 6-band harmonic-peak residual envelope
 *                    after linearly regressing out log-f0; and when at least
 *                    fmtVelMinPairs voiced pairs 96 ms apart stayed within
 *                    1.5 semitones, their median shape step must exceed
 *                    fmtVelMinDb so octave/note jumps in a legato instrument
 *                    cannot inflate the window-wide spread), and does not
 *                    lock flat onto discrete notes (pitchStayMax: share of
 *                    consecutive voiced pairs moving under 0.12 semitones;
 *                    pitchDwellMax: share of voiced frames in a single
 *                    1-semitone bin). Gaps under 0.2 s between voice frames
 *                    (a stop consonant, a breath) are closed, as voice
 *                    detectors do. Finally, either path refuses a passing
 *                    1 s window when at least repeatMinCount distinct
 *                    non-overlapping copies within repeatSearchSec either
 *                    side (at least repeatMinLagSec apart, longer than
 *                    bandPerMaxSec so 1.5, 2.0 and 2.4 s bars and multi-bar
 *                    phrases are caught) match its speech-band level
 *                    envelope above repeatCorrMin and its 12-subband
 *                    log-spectrum above repeatSpecMin: a drum-and-stab loop
 *                    repeats its groove and spectrum bar after bar, chopping
 *                    a steady chord at syllable rates and shifting the shape
 *                    on each hit, whereas a voice (even over that same loop)
 *                    breaks the match.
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
 * a clipped tone, music giving way to speech at 5 s, and gliding formant
 * speech with consonant bursts and pauses mixed at +6, 0, -3, -6 and -10 dB
 * under a held chord, a bass-heavy score, a moving melody with vibrato, and
 * drums with a strum, against those beds alone, a solo violin with vibrato
 * and slides, a tremolo pad, hi-hat eighths, applause/noise, a synth
 * arpeggio and a siren).
 *
 * Limits: against tonal or musical beds (even bass-heavy scores with a
 * continuous bow/air noise floor) the harmonic comb hears the made speech
 * down to -10 dB speech-to-music (and lower on sparse synthetic beds);
 * against dense broadband noise (pink/white noise filling every bin at
 * once) the contrast collapses near 0 dB (heard at +6 dB, missed at 0 dB).
 * A bowed solo cello with legato slides and vibrato and a non-repeating low
 * arpeggio (including with a slow filter sweep) are now kept under 0.05 by
 * the pitch-independent formant motion and note-lock checks; a heavily
 * high-passed formant-less instrument line whose energy sits almost wholly
 * in 300-3400 Hz with broad flat harmonics can still pass the whole-band
 * fallback. A singer phrasing in quick syllables with changing vowels can
 * read as voice; rap will. A whisper, being noise, is missed. Tested on
 * a small set of real synthesised speech mixed into electronic film music;
 * broader film-mix dialogue evaluation remains open (PLAN R-122).
 */

import { defineWeights } from './watchweights.mjs';

const SR = 8000, N = 256, HOP = 128;
const BIN = SR / N;                                  // 31.25 Hz
const MOD_N = 64;                                    // 1.024 s of frames at 62.5 a second
const MOD_STEP = 8;                                  // the modulation window moves 0.128 s at a time
const COMB_W = 512, COMB_FFT = 1024;                 // 64 ms window, zero-padded to 7.8125 Hz/bin
const COMB_CHUNK = 4096;                              // about a minute of frames
const COMB_BIN = SR / COMB_FFT;                      // 7.8125 Hz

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
  combLoHz: 80, combHiHz: 300, combBandLoHz: 280, combBandHiHz: 3050,
  combQuantile: 0.4, combMinDb: 8, combFrameMinDb: 5, bandCombMinDb: 5,
  bandFallbackMin: 0.7, bandFallbackFlat: 0.14,
  bandPerLoSec: 0.2, bandPerMaxSec: 1.0, bandPerWinSec: 3.0,
  combModMinDepth: 4.5, combModMinRatio: 0.38, formantCohMin: 0.4,
  fmtIndMinDb: 2.8, fmtVelMinDb: 2.8, fmtVelMinPairs: 4,
  pitchStayMax: 0.88, pitchDwellMax: 0.72,
  perMaxSec: 1.6, perWinSec: 3.5, combFloor: 1e-4,
  repeatMinLagSec: 1.0, repeatSearchSec: 16, repeatCorrMin: 0.9, repeatSpecMin: 0.76, repeatMinCount: 2,
  voiceShareMin: 0.02, clippedShareMin: 0.001,
  shockDb: 10, heardDb: -50, heardSec: 0.5, joltOverDb: 6, lraWide: 20, peakDbtp: -1,
}, 'voice and music from the sound alone (watchaudio.mjs)');

const hann = n => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
const WIN = hann(N), MOD_WIN = hann(MOD_N), COMB_WIN = hann(COMB_W);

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
const SHAPE_BANDS = [[300, 550], [550, 850], [850, 1250], [1250, 1750], [1750, 2350], [2350, 3050]];
const residRms = (ys, xs) => {
  const n = ys.length; if (n < 4) return 0;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; } mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const r2 = sxx > 1e-9 && syy > 1e-9 ? (sxy * sxy) / (sxx * syy) : 0;
  return Math.sqrt(Math.max(0, syy * (1 - r2)) / n);
};

const pearson = (a, b, s0, len) => {
  let ma = 0, mb = 0;
  for (let i = s0; i < s0 + len; i++) { ma += a[i]; mb += b[i]; }
  ma /= len; mb /= len;
  let num = 0, da = 0, db = 0;
  for (let i = s0; i < s0 + len; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    num += x * y; da += x * x; db += y * y;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
};

let combCacheKey = '', combCache = null;
function combTemplates(w) {
  const key = `${w.combLoHz},${w.combHiHz},${w.combBandLoHz},${w.combBandHiHz}`;
  if (key === combCacheKey && combCache) return combCache;
  const kLo = Math.max(1, Math.floor((w.combBandLoHz - 20) / COMB_BIN));
  const kHi = Math.min(COMB_FFT / 2, Math.ceil((w.combBandHiHz + 50) / COMB_BIN));
  const list = [];
  for (let f0 = w.combLoHz; f0 <= w.combHiHz + 1; f0 *= Math.pow(2, 1 / 24)) {
    const harm = [], mid = [];
    for (let h = 1; h * f0 <= w.combBandHiHz; h++) {
      const fh = h * f0, fm = (h + 0.5) * f0;
      if (fh >= w.combBandLoHz) harm.push(Math.round(fh / COMB_BIN) - kLo);
      if (fm >= w.combBandLoHz && fm <= w.combBandHiHz) mid.push(Math.round(fm / COMB_BIN) - kLo);
    }
    if (harm.length >= 5 && mid.length >= 4) list.push({ f0, harm, mid });
  }
  combCacheKey = key;
  combCache = { kLo, kHi, nk: kHi - kLo + 1, list };
  return combCache;
}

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
  // R-178). Each bin's power, less its own minimum over the second and a
  // half around (minimum statistics: Martin 2001), in dB and averaged over
  // the band's bins, says how far the band stands above its own floor: what
  // comes and goes within that time, the syllables, and not a held note.
  const fps = SR / HOP;
  const MINW = Math.round(w.holdSec * fps), half = MINW >> 1, bandDbR = new Float64Array(F), dq = new Int32Array(F);
  for (let k = 0; k < NB; k++) {
    let h0 = 0, h1 = 0;
    for (let f = 0, add = 0; f < F; f++) {
      for (; add < F && add <= f + half; add++) { const v = bandP[add * NB + k]; while (h1 > h0 && bandP[dq[h1 - 1] * NB + k] >= v) h1--; dq[h1++] = add; }
      while (dq[h0] < f - half) h0++;
      bandDbR[f] += Math.max(0, 10 * Math.log10((bandP[f * NB + k] + 1e-3) / (bandP[dq[h0] * NB + k] + 1e-3))) / NB;
    }
  }

  // The moving harmonic comb, the three formant-region envelopes (PLAN R-178),
  // and the pitch-refined harmonic-peak spectral shape (six log-spaced bands).
  // A 512-sample (64 ms) Hann window zero-padded to 1024 points (7.8125 Hz a
  // bin) resolves harmonics down to 80 Hz. Center of frame g (g * HOP + 256)
  // aligns to the sample with frame f = g + 1 of the 256-sample pass (f * HOP
  // + 128).
  const hasComb = pcm.length >= COMB_W;
  const combScore = new Float64Array(F), combF0 = new Float64Array(F);
  const fEnv = [new Float64Array(F), new Float64Array(F), new Float64Array(F)];
  const nShape = SHAPE_BANDS.length;
  const shapeEnv = Array.from({ length: nShape }, () => new Float64Array(F));
  if (hasComb) {
    const { kLo, kHi, nk, list: combs } = combTemplates(w);
    const FC = Math.floor((pcm.length - COMB_W) / HOP) + 1;
    // The spectra are worked in stretches of COMB_CHUNK frames, each with the
    // half window either side its floor needs, so a long film's memory does
    // not grow with them (an hour of sound held 640 MB at once).
    const cre = new Float64Array(COMB_FFT), cim = new Float64Array(COMB_FFT);
    const chunk = Math.min(FC, COMB_CHUNK), cSpec = new Float32Array((chunk + 2 * half) * nk);
    const cResid = new Float32Array(chunk * nk), cdq = new Int32Array(chunk + 2 * half);
    const residOf = (c0, c1) => {
      const a0 = Math.max(0, c0 - half), a1 = Math.min(FC, c1 + half);
      for (let g = a0; g < a1; g++) {
        const o = g * HOP;
        for (let i = 0; i < COMB_W; i++) { cre[i] = (pcm[o + i] / 32768) * COMB_WIN[i]; cim[i] = 0; }
        for (let i = COMB_W; i < COMB_FFT; i++) { cre[i] = 0; cim[i] = 0; }
        fft(cre, cim);
        const base = (g - a0) * nk;
        for (let k = kLo; k <= kHi; k++) cSpec[base + k - kLo] = 10 * Math.log10(cre[k] * cre[k] + cim[k] * cim[k] + w.combFloor);
      }
      for (let k = 0; k < nk; k++) {
        let h0 = 0, h1 = 0;
        for (let g = c0, add = a0; g < c1; g++) {
          for (; add < a1 && add <= g + half; add++) { const v = cSpec[(add - a0) * nk + k]; while (h1 > h0 && cSpec[(cdq[h1 - 1] - a0) * nk + k] >= v) h1--; cdq[h1++] = add; }
          while (cdq[h0] < g - half) h0++;
          cResid[(g - c0) * nk + k] = Math.max(0, cSpec[(g - a0) * nk + k] - cSpec[(cdq[h0] - a0) * nk + k]);
        }
      }
    };
    const formants = [[300, 800], [800, 2000], [2000, w.combBandHiHz]].map(([a, b]) => [
      Math.max(0, Math.round(a / COMB_BIN) - kLo),
      Math.min(nk - 1, Math.round(b / COMB_BIN) - kLo),
    ]);
    const shapeBins = SHAPE_BANDS.map(([a, b]) => [
      Math.max(0, Math.round(a / COMB_BIN) - kLo),
      Math.min(nk - 1, Math.round(b / COMB_BIN) - kLo),
    ]);
    const rawComb = new Float64Array(FC), rawF0 = new Float64Array(FC);
    const rawF = [new Float64Array(FC), new Float64Array(FC), new Float64Array(FC)];
    const rawSh = Array.from({ length: nShape }, () => new Float64Array(FC));
    const peak = (row, idx) => {
      let m = row[idx];
      if (idx > 0 && row[idx - 1] > m) m = row[idx - 1];
      if (idx + 1 < nk && row[idx + 1] > m) m = row[idx + 1];
      return m;
    };
    let maxH = 0, maxM = 0;
    for (const c of combs) { if (c.harm.length > maxH) maxH = c.harm.length; if (c.mid.length > maxM) maxM = c.mid.length; }
    const hBuf = new Float64Array(maxH), mBuf = new Float64Array(maxM);
    const scs = new Float64Array(combs.length), sBuf = new Float64Array(nk), bVals = new Float64Array(nShape);
    for (let g = 0; g < FC; g++) {
      const at = g % chunk;
      if (at === 0) residOf(g, Math.min(FC, g + chunk));
      const row = cResid.subarray(at * nk, (at + 1) * nk);
      for (let bi = 0; bi < 3; bi++) {
        const [a, b] = formants[bi];
        let s = 0; for (let i = a; i <= b; i++) s += row[i];
        rawF[bi][g] = b >= a ? s / (b - a + 1) : 0;
      }
      // Mean-centered 90th-percentile residual level in six log-spaced bands:
      // taking a high quantile tracks the harmonic envelope without counting
      // how many harmonics fit in the band, and subtracting the frame's mean
      // removes overall loudness, bow swells and pluck decays.
      let mB = 0;
      for (let bi = 0; bi < nShape; bi++) {
        const [a, b] = shapeBins[bi], len = b - a + 1;
        for (let i = 0; i < len; i++) sBuf[i] = row[a + i];
        sBuf.subarray(0, len).sort();
        const v = len > 0 ? sBuf[Math.floor(0.9 * (len - 1))] : 0;
        bVals[bi] = v; mB += v;
      }
      mB /= nShape;
      for (let bi = 0; bi < nShape; bi++) rawSh[bi][g] = bVals[bi] - mB;
      const fIdx = Math.min(F - 1, g + 1);
      if (db[fIdx] <= SILENT_DB) continue;
      let best = 0, bestCi = 0;
      for (let ci = 0; ci < combs.length; ci++) {
        const { harm, mid } = combs[ci];
        const nh = harm.length, nm = mid.length;
        for (let j = 0; j < nh; j++) hBuf[j] = peak(row, harm[j]);
        for (let j = 0; j < nm; j++) mBuf[j] = peak(row, mid[j]);
        hBuf.subarray(0, nh).sort();
        mBuf.subarray(0, nm).sort();
        // The 40th percentile of harmonic peaks less the median midpoint
        // peak: symmetric peak width avoids noise bias, and a subharmonic
        // note/k (k >= 2) has at least half its harmonics empty, so its
        // 40th percentile drops to the trough.
        const sc = hBuf[Math.floor(w.combQuantile * (nh - 1))] - mBuf[Math.floor(0.5 * (nm - 1))];
        scs[ci] = sc;
        if (sc > best) { best = sc; bestCi = ci; }
      }
      // Refine the winning pitch index by parabolic interpolation on log-f0
      // so smooth vocal glides resolve well below the 0.5-semitone grid.
      let ciInterp = bestCi;
      if (bestCi > 0 && bestCi + 1 < combs.length) {
        const a = scs[bestCi - 1], b = scs[bestCi], c = scs[bestCi + 1], d = a - 2 * b + c;
        if (d < 0) ciInterp = bestCi + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d));
      }
      rawComb[g] = best;
      rawF0[g] = w.combLoHz * Math.pow(2, ciInterp / 24);
    }
    for (let f = 0; f < F; f++) {
      const g = Math.max(0, Math.min(FC - 1, f - 1));
      combScore[f] = rawComb[g];
      combF0[f] = rawF0[g];
      fEnv[0][f] = rawF[0][g];
      fEnv[1][f] = rawF[1][g];
      fEnv[2][f] = rawF[2][g];
      for (let bi = 0; bi < nShape; bi++) shapeEnv[bi][f] = rawSh[bi][g];
    }
  }

  // Normalized autocorrelation maximum over lags [loSec .. hiSec] in a clamped
  // window of winSec centered on `center`. Shifting the window back at the
  // clip's end ensures repeating loops near the start or finish are still seen
  // over the full span.
  const maxPer = (arr, center, loSec, hiSec, winSec) => {
    const perLo = Math.max(1, Math.round(loSec * fps));
    const perHi = Math.max(perLo, Math.round(hiSec * fps));
    const perN = Math.round(winSec * fps);
    const p0 = Math.max(0, Math.min(F - perN, center - (perN >> 1)));
    const p1 = Math.min(F, p0 + perN), L = p1 - p0;
    if (L < perLo * 2) return 0;
    let m = 0; for (let i = p0; i < p1; i++) m += arr[i]; m /= L;
    let e = 0; for (let i = p0; i < p1; i++) e += (arr[i] - m) ** 2;
    if (e <= 0) return 0;
    let per = 0;
    for (let lag = perLo; lag <= perHi && lag < L / 2; lag++) {
      let cc = 0; for (let i = p0; i + lag < p1; i++) cc += (arr[i] - m) * (arr[i + lag] - m);
      per = Math.max(per, (cc / e) * (L / (L - lag)));
    }
    return per;
  };

  // Syllable-rate modulation over 1 s windows moved 0.128 s at a time; each
  // frame takes the window centred nearest it. Per window, the comb path checks
  // formant coherence, pitch-independent formant movement (6-band residual
  // shape spread after removing linear dependence on log-f0, plus 96 ms shape
  // velocity on smooth-pitch pairs when enough pairs exist), and note-lock
  // (pitch stay and dwell). The whole-band path keeps its original 0.2-1.0 s
  // / 3 s repetition span so a slow repeating loop behind a clear voice does
  // not refuse it, needs only bandCombMinDb (5 dB) to stop high melodies, and
  // accepts either moving formants or dominant broadband speech-band energy.
  // Both paths then refuse a passing 1 s window when at least repeatMinCount
  // distinct non-overlapping copies within repeatSearchSec either side match
  // both its speech-band level envelope (repeatCorrMin) and its 12-subband
  // log-spectrum (repeatSpecMin). Checking window-to-window copies directly
  // avoids assuming a fixed integer bar period (tempo drift, non-integer
  // frame periods, and alternating ABBA phrases all match) and skips bars
  // that have a voice speaking over them.
  const modOk = new Uint8Array(F), combOk = new Uint8Array(F);
  const lo = Math.round(w.syllableLoHz * MOD_N / fps), hi = Math.round(w.syllableHiHz * MOD_N / fps), all = Math.round(w.modTopHz * MOD_N / fps);
  const mr = new Float64Array(MOD_N), mi = new Float64Array(MOD_N);
  const nWin = Math.ceil(F / MOD_STEP);
  const winCoh = new Float64Array(nWin), winCombP90 = new Float64Array(nWin);
  const winFmtOk = new Uint8Array(nWin), winPitchOk = new Uint8Array(nWin), winFallback = new Uint8Array(nWin);
  const bMean = new Float64Array(F), bNorm = new Float64Array(F);
  for (let s = 0; s + MOD_N <= F; s++) {
    let m = 0; for (let i = 0; i < MOD_N; i++) m += bandDb[s + i]; m /= MOD_N; bMean[s] = m;
    let e = 0; for (let i = 0; i < MOD_N; i++) e += (bandDb[s + i] - m) ** 2; bNorm[s] = Math.sqrt(e);
  }
  const SB = Math.min(12, NB), subDb = new Float32Array(F * SB);
  if (SB > 0) {
    for (let f = 0; f < F; f++) {
      for (let b = 0; b < SB; b++) {
        const a = Math.floor((b * NB) / SB), e = Math.floor(((b + 1) * NB) / SB);
        let s = 0; for (let k = a; k < e; k++) s += bandP[f * NB + k];
        subDb[f * SB + b] = e > a ? Math.max(-60, 10 * Math.log10(s / ((e - a) * N * N / 4) + 1e-12)) : -60;
      }
    }
  }
  const subCorr = (s0, h) => {
    let num = 0, da = 0, db2 = 0;
    for (let b = 0; b < SB; b++) {
      let ma = 0, mb = 0;
      for (let i = 0; i < MOD_N; i++) { ma += subDb[(s0 + i) * SB + b]; mb += subDb[(h + i) * SB + b]; }
      ma /= MOD_N; mb /= MOD_N;
      for (let i = 0; i < MOD_N; i++) {
        const va = subDb[(s0 + i) * SB + b] - ma, vb = subDb[(h + i) * SB + b] - mb;
        num += va * vb; da += va * va; db2 += vb * vb;
      }
    }
    return da > 0 && db2 > 0 ? num / Math.sqrt(da * db2) : 0;
  };
  const repMinLag = Math.max(MOD_N, Math.round(w.repeatMinLagSec * fps));
  const repSearch = Math.round(w.repeatSearchSec * fps);
  const repCache = new Map();
  const isBarRepeat = s0 => {
    if (w.repeatMinCount <= 0 || s0 + MOD_N > F || bNorm[s0] <= 0 || F < MOD_N + w.repeatMinCount * repMinLag) return false;
    if (repCache.has(s0)) return repCache.get(s0);
    const hLo = Math.max(0, s0 - repSearch), hHi = Math.min(F - MOD_N, s0 + repSearch);
    const hits = [];
    for (let h = hLo; h <= hHi; h++) {
      if (Math.abs(h - s0) < repMinLag || bNorm[h] <= 0) continue;
      let cc = 0; for (let i = 0; i < MOD_N; i++) cc += (bandDb[s0 + i] - bMean[s0]) * (bandDb[h + i] - bMean[h]);
      const r = cc / (bNorm[s0] * bNorm[h]);
      if (r > w.repeatCorrMin) hits.push({ h, r });
    }
    let found = false;
    if (hits.length >= w.repeatMinCount) {
      hits.sort((a, b) => b.r - a.r);
      const picked = [];
      for (const x of hits) {
        if (picked.every(p => Math.abs(p - x.h) >= repMinLag)) {
          if (w.repeatSpecMin <= 0 || subCorr(s0, x.h) > w.repeatSpecMin) {
            picked.push(x.h);
            if (picked.length >= w.repeatMinCount) { found = true; break; }
          }
        }
      }
    }
    repCache.set(s0, found);
    return found;
  };
  for (let c = 0, wi = 0; c < F; c += MOD_STEP, wi++) {
    const s0 = Math.max(0, Math.min(F - MOD_N, c - MOD_N / 2)), len = Math.min(MOD_N, F);
    winCoh[wi] = hasComb && len >= 4
      ? (pearson(fEnv[0], fEnv[1], s0, len) + pearson(fEnv[1], fEnv[2], s0, len) + pearson(fEnv[0], fEnv[2], s0, len)) / 3
      : 1;
    winCombP90[wi] = hasComb ? (quant(combScore.subarray(s0, s0 + len), 0.9) ?? 0) : Infinity;
    if (!hasComb) { winFmtOk[wi] = 1; winPitchOk[wi] = 1; continue; }
    const f0s = [], shapes = Array.from({ length: nShape }, () => []), d6s = [], bL = [], flL = [];
    const hist = new Map();
    let nP = 0, nFl = 0, prevF = -99, prevSt = 0;
    for (let i = s0; i < s0 + len; i++) {
      if (db[i] > SILENT_DB) { bL.push(band[i]); flL.push(flat[i]); }
      if (combScore[i] > w.combFrameMinDb && combF0[i] > 0) {
        const st = 12 * Math.log2(combF0[i] / 100);
        f0s.push(st);
        const b = Math.round(st); hist.set(b, (hist.get(b) || 0) + 1);
        for (let bi = 0; bi < nShape; bi++) shapes[bi].push(shapeEnv[bi][i]);
        if (i - prevF <= 2) {
          let d = Math.abs(st - prevSt);
          if (d > 8) d = Math.abs(d - Math.round(d / 12) * 12);
          nP++;
          if (d < 0.12) nFl++;
        }
        prevF = i; prevSt = st;
      }
      if (i >= s0 + 6 && combScore[i] > w.combFrameMinDb && combScore[i - 6] > w.combFrameMinDb && combF0[i] > 0 && combF0[i - 6] > 0) {
        if (Math.abs(12 * Math.log2(combF0[i] / combF0[i - 6])) < 1.5) {
          let e = 0; for (let bi = 0; bi < nShape; bi++) e += (shapeEnv[bi][i] - shapeEnv[bi][i - 6]) ** 2;
          d6s.push(Math.sqrt(e / nShape));
        }
      }
    }
    let varInd = 0;
    for (let bi = 0; bi < nShape; bi++) { const r = residRms(shapes[bi], f0s); varInd += r * r; }
    const fmtInd = Math.sqrt(varInd / nShape);
    const velOk = !(d6s.length >= w.fmtVelMinPairs && (quant(d6s, 0.5) ?? 0) <= w.fmtVelMinDb);
    winFmtOk[wi] = fmtInd > w.fmtIndMinDb && velOk ? 1 : 0;
    const stay = nP ? nFl / nP : 1;
    const dwell = f0s.length ? Math.max(...hist.values()) / f0s.length : 1;
    winPitchOk[wi] = stay < w.pitchStayMax && dwell < w.pitchDwellMax ? 1 : 0;
    const medBand = bL.length ? (quant(bL, 0.5) ?? 0) : 0;
    const medFlat = flL.length ? (quant(flL, 0.5) ?? 0) : 0;
    winFallback[wi] = medBand > w.bandFallbackMin && medFlat > w.bandFallbackFlat ? 1 : 0;
  }
  const modStats = (lev, s0, len) => {
    let mean = 0; for (let i = 0; i < len; i++) mean += lev[s0 + i]; mean /= len;
    let v = 0;
    for (let i = 0; i < MOD_N; i++) { const d = i < len ? lev[s0 + i] - mean : 0; v += d * d; mr[i] = d * MOD_WIN[i]; mi[i] = 0; }
    const depth = Math.sqrt(v / len) * 2;              // about the swing, peak to trough, of a sine-like envelope
    fft(mr, mi);
    let syl = 0, tot = 0;
    for (let k = 1; k <= all; k++) { const p = mr[k] * mr[k] + mi[k] * mi[k]; tot += p; if (k >= lo && k <= hi) syl += p; }
    return { depth, ratio: tot > 0 ? syl / tot : 0 };
  };
  for (const lev of [bandDb, bandDbR]) {
    for (let c = 0, wi = 0; c < F; c += MOD_STEP, wi++) {
      const s0 = Math.max(0, Math.min(F - MOD_N, c - MOD_N / 2)), len = Math.min(MOD_N, F);
      const { depth, ratio } = modStats(lev, s0, len);
      let ok = depth > w.modMinDepth && ratio > w.modMinRatio
        && winCombP90[wi] > w.bandCombMinDb
        && (winFmtOk[wi] || winFallback[wi]);
      if (ok && maxPer(lev, c + MOD_STEP / 2, w.bandPerLoSec, w.bandPerMaxSec, w.bandPerWinSec) > w.periodicMax) ok = false;
      if (ok && isBarRepeat(s0)) ok = false;
      for (let f = c; f < Math.min(F, c + MOD_STEP); f++) if (ok) modOk[f] = 1;
    }
  }
  if (hasComb) {
    for (let c = 0, wi = 0; c < F; c += MOD_STEP, wi++) {
      const s0 = Math.max(0, Math.min(F - MOD_N, c - MOD_N / 2)), len = Math.min(MOD_N, F);
      const { depth, ratio } = modStats(combScore, s0, len);
      let ok = winCombP90[wi] > w.combMinDb && depth > w.combModMinDepth && ratio > w.combModMinRatio
        && winCoh[wi] > w.formantCohMin && winFmtOk[wi] && winPitchOk[wi];
      if (ok && maxPer(combScore, c + MOD_STEP / 2, 1 / w.syllableHiHz, w.perMaxSec, w.perWinSec) > w.periodicMax) ok = false;
      if (ok && isBarRepeat(s0)) ok = false;
      for (let f = c; f < Math.min(F, c + MOD_STEP); f++) if (ok) combOk[f] = 1;
    }
  }

  const voiced = new Uint8Array(F);
  for (let f = 0; f < F; f++) {
    const bandVoice = db[f] > SILENT_DB && band[f] > w.minBand && flat[f] < w.maxFlat && zcr[f] < w.maxZcr && modOk[f];
    const combVoice = db[f] > SILENT_DB && combOk[f] && combScore[f] > w.combFrameMinDb;
    voiced[f] = bandVoice || combVoice ? 1 : 0;
  }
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
