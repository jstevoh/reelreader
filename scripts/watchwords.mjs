/**
 * Watching in words, and what changed between two films (PLAN 47x-1, 47x-2).
 *
 * Vocabulary, sources and the three rules: `skills/reelreader/watch-words.md`.
 * Every word lives in BANDS below with its area, bold term, source, measure,
 * edge, and why that edge was chosen. No word is said from a NaN or null
 * measure, every text prints its deciding number to at least two significant
 * figures, and unsteady measures (swells, calm, half-life) carry
 * `steady: false` and end with "(may vary from take to take)".
 */

import { defineWeights, hasWeights, weightsFor } from './watchweights.mjs';
import { ownHeld, turnoverHeld } from './watchphysics.mjs';

const UNSTEADY_NOTE = '(may vary from take to take)';

/** Format a number to at least two significant figures (or exact integer), never scientific notation. */
export function fmtNum(v) {
  if (!Number.isFinite(v)) return '';
  if (Number.isInteger(v)) return String(v);
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  const d = Math.min(20, Math.max(2, 1 - Math.floor(Math.log10(a))));
  return v.toFixed(d);
}

/** Format a fraction [0, 1] as a percentage with at least two significant figures when non-integer. */
export function fmtPct(v) {
  if (!Number.isFinite(v)) return '';
  const p = v * 100;
  if (Number.isInteger(p)) return `${p}%`;
  const a = Math.abs(p);
  if (a >= 10) return `${p.toFixed(0)}%`;
  if (a >= 1) return `${p.toFixed(1)}%`;
  const d = Math.min(12, Math.max(2, 1 - Math.floor(Math.log10(Math.max(a, 1e-12)))));
  return `${p.toFixed(d)}%`;
}

const finite = x => (x != null && Number.isFinite(x) ? x : null);

/** Extract every single-number measure once so describe() and compareReads() read identical values. */
function extract(read) {
  const sh = read?.shape ?? {};
  const ds = read?.design ?? {};
  const ps = ds.physics ?? read?.physics ?? {};
  const rows = Array.isArray(read?.rows) ? read.rows : [];

  let motionP50 = null;
  let motionP90 = null;
  let motionRatio = null;
  if (rows.length > 1) {
    const ms = rows.slice(1).map(r => r.motion).filter(Number.isFinite).sort((a, b) => a - b);
    if (ms.length) {
      motionP50 = ms[Math.min(ms.length - 1, Math.floor(0.5 * ms.length))];
      motionP90 = ms[Math.min(ms.length - 1, Math.floor(0.9 * ms.length))];
      // A completely frozen clip (p90 < 0.05%) has no timing ratio to judge.
      if (motionP90 >= 0.05) {
        motionRatio = motionP90 / Math.max(motionP50, 0.005);
      }
    }
  }

  // Hues a frame as the mean over the samples, not shape()'s median integer (PLAN 47x-7):
  // the cell bloom's before and after read 3 and 2 by the median, a whole step, when the
  // frames were holding about two and a half hues in both. The rule per frame is shape()'s
  // own (a hue counts at 8% of the coloured pixels; a frame under 5% coloured has none), so
  // a film whose every frame holds the same count reads the same number as before.
  let huesMean = null;
  const hueRows = rows.filter(r => r && r.hue12 && Number.isFinite(r.colour) && Number.isFinite(r.coloured));
  if (hueRows.length) {
    // shape()'s rule with its weights (`weights.shape`, watch.mjs), when watch.mjs is loaded.
    const { hueColour, hueShare } = hasWeights('shape') ? weightsFor('shape') : { hueColour: 0.05, hueShare: 0.08 };
    huesMean = hueRows.reduce((s, r) => s + (r.colour < hueColour ? 0 : [...r.hue12].filter(c => c / r.coloured >= hueShare).length), 0) / hueRows.length;
  }

  const p5 = finite(ds.p5?.med);
  const p95 = finite(ds.p95?.med);
  const lumSpread = p5 != null && p95 != null ? p95 - p5 : null;
  const cx = ds.centroid?.[0];
  const cy = ds.centroid?.[1];
  const centroidOffset = finite(cx) != null && finite(cy) != null ? Math.hypot(cx - 0.5, cy - 0.5) : null;
  const horiz = finite(ps.horizontal);
  const vert = finite(ps.vertical);
  const driftSpeed = horiz != null && vert != null ? Math.hypot(horiz, vert) : null;
  const domHue = Array.isArray(ds.hues) && ds.hues.length >= 2 ? finite(ds.hues[0]?.[1]) : null;
  const minHue = Array.isArray(ds.hues) && ds.hues.length >= 2 ? finite(ds.hues.at(-1)?.[1]) : null;
  const mirror = finite(ds.mirror?.med);
  const halfTurn = finite(ds.halfTurn?.med);
  const symMax = mirror != null || halfTurn != null ? Math.max(mirror ?? -Infinity, halfTurn ?? -Infinity) : null;
  const symMeasure = (halfTurn ?? -Infinity) > (mirror ?? -Infinity) ? 'half-turn symmetry' : 'mirror symmetry';

  // Sound (PLAN R-114, from a user's review): two clips with the same picture and different
  // music read "no measure moved", because nothing here listened. The loudness is each
  // sample's RMS in dB (watch.mjs, -80 for silence); its median is the level, and the spread
  // from the 10th to the 90th percentile is how much it moves (a heavily compressed track
  // holds within a few dB, a dynamic one swings 15 or more). Only read when the clip has a
  // track: a silent clip's rows carry no loudness, and nothing is compared.
  const louds = rows.map(r => r?.loud).filter(Number.isFinite).sort((a, b) => a - b);
  const q = f => louds[Math.min(louds.length - 1, Math.floor(f * louds.length))];
  const audible = louds.length >= 10 && q(0.9) > -70;
  const beat = read?.shots?.beat, onBeat = read?.shots?.onBeat;

  return {
    // Sound
    loudMed: audible ? q(0.5) : null,
    loudSpread: audible ? q(0.9) - q(0.1) : null,
    bpm: audible ? finite(beat?.bpm) : null,
    onBeatShare: audible && onBeat?.of >= 4 ? onBeat.on / onBeat.of : null,
    sync1: audible ? finite(sh.sections?.[1]?.r) : null,
    hasSound: !!read?.pr?.audio,
    // Motion (Laban)
    motionRatio,
    motionP90,
    curl: finite(ps.curl?.med),
    driftSpeed,
    carried: finite(ps.carried?.med),
    // Build (Laban / Ching, unsteady)
    swellsPerMin: finite(sh.swells?.perMin),
    calm: finite(sh.calm),
    halfLife: finite(sh.halfLife),
    reorgPerMin: finite(sh.reorgPerMin),
    swellsAt: Array.isArray(sh.swells?.at) ? sh.swells.at.length : 0,
    // Colour (Itten)
    colourfulness: finite(ds.colourfulness?.med),
    coloured: finite(ds.coloured?.med),
    huesCount: huesMean ?? finite(sh.hues),
    hueGap: finite(ds.hueGap?.med),
    hueSpread: finite(ds.hueSpread?.med),
    warm: finite(ds.warm?.med),
    lumSpread,
    domHue,
    minHue,
    // Light
    blackMean: finite(sh.black?.mean),
    lumMean: finite(ds.lumMean?.med),
    rms: finite(ds.rms?.med),
    p95,
    // Edges (Greenberg)
    edgeWidth: ds.edgeWidth?.reliable === false ? null : finite(ds.edgeWidth?.med),
    // Form (wet show / Greenberg)
    scaleX: ds.scaleX?.reliable === false ? null : finite(ds.scaleX?.med),
    coherence: finite(ds.coherence?.med),
    forms: ds.forms?.reliable === false ? null : finite(ds.forms?.med),
    formArea: ds.forms?.reliable === false ? null : finite(ds.formArea?.med),
    elongation: ds.forms?.reliable === false ? null : finite(ds.elongation?.med),
    spectrum: ps.spectrum?.reliable === false ? null : finite(ps.spectrum?.med),
    // Composition (Arnheim / Greenberg / Ching)
    spread: finite(ds.spread?.med),
    centroidOffset,
    mirror,
    halfTurn,
    symMax,
    symMeasure,
    lineAngle: finite(ds.lineAngle),
    // Show / Physics (wet show)
    ownSpeed: finite(ps.own?.med),
    wholeShare: finite(ps.wholeShare),
    div: finite(ps.div?.med),
    vert,
    turnover: finite(ps.turnover),
    lifetime: finite(ps.lifetime),
  };
}

/** A band's key in `weights.words.bands`: its area and term in camelCase (colour, of hue: colourOfHue). */
export const bandKey = b => `${b.area} ${b.term}`.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join('');

/**
 * The bands table: one entry per word in `skills/reelreader/watch-words.md`.
 * Every edge states in a comment what set it (test clips, REAL_SHOWS, or design/physics bands).
 */
export const BANDS = [
  // ── Time (Laban) ──
  // Steady drift clips (`drift`, `crisp`) read motion p90/p50 = 1.02–1.04; jumping (`jumps`)
  // reads 508; real shows with swells sit around 2.2–4.5.
  {
    area: 'time', term: 'sustained', source: 'Laban Movement Analysis',
    measure: 'motion p90/p50', steady: true,
    read: m => m.motionRatio,
    test: (v, m, e) => v < e.below,
    say: v => `sustained (motion p90/p50 ${fmtNum(v)})`,
  },
  {
    area: 'time', term: 'sudden', source: 'Laban Movement Analysis',
    measure: 'motion p90/p50', steady: true,
    read: m => m.motionRatio,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `sudden (motion p90/p50 ${fmtNum(v)})`,
  },

  // ── Weight (Laban) ──
  // Detail drifting inside a small disc (`crisp`, `soft`) reads motion p90 = 0.28;
  // full-frame drift reads 3.01; whole-frame jumps (`jumps`) read 12.4.
  {
    area: 'weight', term: 'light', source: 'Laban Movement Analysis',
    measure: 'motion p90', steady: true,
    read: m => m.motionP90,
    test: (v, m, e) => v < e.below,
    say: v => `light (motion 90th ${fmtNum(v)})`,
  },
  {
    area: 'weight', term: 'strong', source: 'Laban Movement Analysis',
    measure: 'motion p90', steady: true,
    read: m => m.motionP90,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `strong (motion 90th ${fmtNum(v)})`,
  },

  // ── Space (Laban) ──
  // A turned dish (`watchreadtest` `turned`) reads |curl| = 0.20/s; a steady linear drift
  // (`drift`) reads drift speed 7.1%/s with |curl| < 0.03/s; stationary discs read < 1%/s.
  {
    area: 'space', term: 'indirect', source: 'Laban Movement Analysis',
    measure: 'curl', steady: true,
    read: m => m.curl,
    test: (v, m, e) => Math.abs(v) >= e.atLeast,
    say: v => `indirect, turning flow (curl ${fmtNum(v)}/s)`,
  },
  {
    area: 'space', term: 'direct', source: 'Laban Movement Analysis',
    measure: 'drift speed', steady: true,
    read: m => m.driftSpeed,
    test: (v, m, e) => v >= e.atLeast && (m.curl == null || Math.abs(m.curl) < 0.03),
    say: v => `direct, steady heading (drift speed ${fmtNum(v)} per cent of the width a second)`,
  },

  // ── Flow (Laban) ──
  // Weakest on footage: said only when both carried share and calm share agree.
  // `drift` reads carried 0.98 and calm 0 (free); a paused/holding plate has calm >= 0.45 and carried < 0.25 (bound).
  // `REAL_SHOWS` read carried 0.13–0.23 and calm 0.20–0.42 (so neither triggers falsely).
  {
    area: 'flow', term: 'free', source: 'Laban Movement Analysis',
    measure: 'carried share', steady: true,
    read: m => m.carried,
    test: (v, m, e) => m.calm != null && v >= e.atLeast && m.calm < 0.15,
    say: v => `free flow (carried ${fmtPct(v)})`,
  },
  {
    area: 'flow', term: 'bound', source: 'Laban Movement Analysis',
    measure: 'carried share', steady: true,
    read: m => m.carried,
    test: (v, m, e) => m.calm != null && v < e.below && m.calm >= 0.45,
    say: v => `bound flow (carried ${fmtPct(v)})`,
  },

  // ── Build (Ching / Laban, unsteady) ──
  // Swells a minute in `REAL_SHOWS` are 2.0–3.1/min (selftest D: 3.0/min with 1.0 reorg/min).
  // Unsteady across takes of the same look, so always flagged "(may vary from take to take)".
  {
    area: 'build', term: 'rhythm', source: 'Francis D. K. Ching',
    measure: 'swells a minute', steady: false,
    read: m => m.swellsPerMin,
    test: (v, m, e) => v >= e.atLeast && m.swellsAt >= 2 && (m.reorgPerMin == null || m.reorgPerMin > 0),
    say: v => `rhythm (${fmtNum(v)} swells/min) ${UNSTEADY_NOTE}`,
  },
  {
    area: 'build', term: 'repetition', source: 'Francis D. K. Ching',
    measure: 'swells a minute', steady: false,
    read: m => m.swellsPerMin,
    test: (v, m, e) => v >= e.atLeast && m.swellsAt >= 2 && m.reorgPerMin === 0,
    say: v => `repetition (${fmtNum(v)} swells/min) ${UNSTEADY_NOTE}`,
  },

  // ── Colour (Itten) ──
  // Hasler–Süsstrunk band in `watchdesign.mjs` (< 15 not colourful); grey frames read < 1.
  {
    area: 'colour', term: 'greyed', source: 'Johannes Itten',
    measure: 'colourfulness', steady: true,
    read: m => m.colourfulness,
    test: (v, m, e) => v < e.below || (m.coloured != null && m.coloured < 0.05),
    say: v => `greyed, little colour (colourfulness ${fmtNum(v)})`,
  },
  {
    area: 'colour', term: 'muted', source: 'Johannes Itten',
    measure: 'colourfulness', steady: true,
    read: m => m.colourfulness,
    test: (v, m, e) => v >= e.atLeast && v < e.below && (m.coloured == null || m.coloured >= 0.05),
    say: v => `muted colour (colourfulness ${fmtNum(v)})`,
  },
  // `REAL_SHOWS` / multi-hue shows have >= 3 hues by the median; `drift`/`jumps` have 2, `crisp`/`soft` have 1.
  // The measure is now the mean over the samples (47x-7), so the edge sits at 2.5: the median's 3
  // is any film holding three hues in more than half its frames, which is a mean above about 2.5.
  {
    area: 'colour', term: 'of hue', source: 'Johannes Itten',
    measure: 'hues a frame', steady: true,
    read: m => m.huesCount,
    test: (v, m, e) => v >= e.atLeast && (m.colourfulness == null || m.colourfulness >= 15) && (m.coloured == null || m.coloured >= 0.05),
    say: v => `contrast of hue (${fmtNum(v)} hues a frame)`,
  },
  // `jumps` reads hueGap = 180° (opposite); `drift` reads 30° (under 45° in `watchdesign.mjs`).
  {
    area: 'colour', term: 'complementary', source: 'Johannes Itten',
    measure: 'hue gap', steady: true,
    read: m => m.hueGap,
    test: (v, m, e) => v >= e.atLeast && (m.colourfulness == null || m.colourfulness >= 15),
    say: v => `complementary hues (hue gap ${fmtNum(v)}°)`,
  },
  {
    area: 'colour', term: 'analogous', source: 'Johannes Itten',
    measure: 'hue gap', steady: true,
    read: m => m.hueGap,
    test: (v, m, e) => v < e.below && (m.colourfulness == null || m.colourfulness >= 15),
    say: v => `analogous hues (hue gap ${fmtNum(v)}°)`,
  },
  // `drift` has warm = 0% (all cool), `crisp`/`soft` have warm = 100% (all warm), `jumps` is 50% (balanced).
  {
    area: 'colour', term: 'cold-warm', source: 'Johannes Itten',
    measure: 'warm share', steady: true,
    read: m => m.warm,
    test: (v, m, e) => Math.abs(v - 0.5) >= e.atLeast && (m.colourfulness == null || m.colourfulness >= 15) && (m.coloured == null || m.coloured >= 0.05),
    say: v => `cold-warm contrast (${fmtPct(v)} warm)`,
  },
  // Wide luminance spread (p95 - p5 >= 0.55): `crisp` reads 0.58, `drift` reads 0.31.
  {
    area: 'colour', term: 'light-dark', source: 'Johannes Itten',
    measure: 'luminance spread', steady: true,
    read: m => m.lumSpread,
    test: (v, m, e) => v >= e.atLeast && (m.colourfulness == null || m.colourfulness >= 15),
    say: v => `light-dark contrast (luminance spread ${fmtNum(v)})`,
  },
  // Vivid colour on a minority of the frame beside dark/grey (`crisp` 11.3% coloured at colourfulness 68).
  {
    area: 'colour', term: 'of saturation', source: 'Johannes Itten',
    measure: 'coloured share', steady: true,
    read: m => m.coloured,
    test: (v, m, e) => v >= e.atLeast && v < e.below && m.colourfulness != null && m.colourfulness >= 45,
    say: v => `contrast of saturation (${fmtPct(v)} vivid colour against dark/grey)`,
  },
  // One hue takes most of the coloured area and another a small part (`drift` 53% vs 7%).
  {
    area: 'colour', term: 'of extension', source: 'Johannes Itten',
    measure: 'dominant hue share', steady: true,
    read: m => m.domHue,
    test: (v, m, e) => v >= e.atLeast && m.minHue != null && m.minHue <= 0.15 && v / Math.max(m.minHue, 0.01) >= 4,
    say: v => `contrast of extension (dominant hue ${fmtPct(v)})`,
  },

  // ── Light (the wet show / Itten / Arnheim) ──
  // `crisp` and `soft` read near-black 89%/87%; `drift` and `jumps` read 0%.
  {
    area: 'light', term: 'dark-ground', source: 'the wet show',
    measure: 'near-black share', steady: true,
    read: m => m.blackMean,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `dark-ground (${fmtPct(v)} near black)`,
    general: { term: 'low-key', source: 'film and photography lighting', say: v => `low-key, a dark frame (${fmtPct(v)} near black)` },
  },
  // Bright colour over a dark ground (`crisp`/`soft` p95 0.58/0.55, black 0.89/0.87, colourfulness 68/66).
  {
    area: 'light', term: 'luminous', source: 'the wet show',
    measure: '95th luminance', steady: true,
    read: m => m.p95,
    test: (v, m, e) => v >= e.atLeast && m.blackMean != null && m.blackMean >= 0.45 && m.colourfulness != null && m.colourfulness >= 45,
    say: v => `luminous (95th luminance ${fmtNum(v)} over dark ground)`,
    general: { source: 'Rudolf Arnheim', say: v => `luminous, bright colour glowing out of the dark (95th luminance ${fmtNum(v)})` },
  },
  // Bright everywhere with little dark (e.g. an over-lit white plate: Poster 1969 read lumMean 0.63).
  {
    area: 'light', term: 'washed', source: 'the wet show',
    measure: 'mean luminance', steady: true,
    read: m => m.lumMean,
    test: (v, m, e) => v >= e.atLeast && (m.blackMean == null || m.blackMean <= 0.1),
    say: v => `washed, bright ground (mean luminance ${fmtNum(v)})`,
    general: { term: 'high-key', source: 'film and photography lighting', say: v => `high-key, bright all over (mean luminance ${fmtNum(v)})` },
  },
  // Strong light-dark contrast with large areas of both dark and bright.
  {
    area: 'light', term: 'chiaroscuro', source: 'Johannes Itten',
    measure: 'RMS contrast', steady: true,
    read: m => m.rms,
    test: (v, m, e) => v >= e.atLeast && m.blackMean != null && m.blackMean >= 0.25 && m.blackMean <= 0.85 && m.p95 != null && m.p95 >= 0.65,
    say: v => `chiaroscuro (RMS contrast ${fmtNum(v)})`,
  },

  // ── Edges (Greenberg) ──
  // `crisp` (1 px disc edge) reads edge width 0.62% of width; `soft` (14 px edge) reads 2.67%;
  // smooth sine stripes (`drift`, `jumps`) read ~6%. Both poles share the one `edge width` measure.
  {
    area: 'edges', term: 'hard-edged', source: 'Clement Greenberg',
    measure: 'edge width (% of width)', steady: true,
    read: m => m.edgeWidth,
    test: (v, m, e) => v < e.below,
    say: v => `hard-edged (edge width ${fmtNum(v)} per cent of the width)`,
  },
  {
    area: 'edges', term: 'soft', source: 'Clement Greenberg',
    measure: 'edge width (% of width)', steady: true,
    read: m => m.edgeWidth,
    test: (v, m, e) => v >= e.atLeast && v < e.below,
    say: v => `soft edges (edge width ${fmtNum(v)} per cent of the width)`,
  },
  {
    area: 'edges', term: 'painterly', source: 'Clement Greenberg',
    measure: 'edge width (% of width)', steady: true,
    read: m => m.edgeWidth,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `painterly, graded edges (edge width ${fmtNum(v)} per cent of the width)`,
  },

  // ── Form (the wet show / Greenberg) ──
  // `watchdesign.mjs` bands: elongation < 0.35 threads/marbling, 0.35–0.65 lobes, >= 0.75 round cells/beads.
  {
    area: 'form', term: 'marbling', source: 'the wet show',
    measure: 'elongation', steady: true,
    read: m => m.elongation,
    test: (v, m, e) => v < e.below && m.coherence != null && m.coherence >= 0.6 && (m.forms == null || m.forms >= 1),
    say: v => `marbling, aligned filaments (elongation ${fmtNum(v)})`,
    general: { term: 'linear', source: 'Francis D. K. Ching', say: v => `linear forms laid one way (elongation ${fmtNum(v)})` },
  },
  {
    area: 'form', term: 'threads', source: 'the wet show',
    measure: 'elongation', steady: true,
    read: m => m.elongation,
    test: (v, m, e) => v < e.below && (m.coherence == null || m.coherence < 0.6) && (m.forms == null || m.forms >= 1),
    say: v => `threads (elongation ${fmtNum(v)})`,
    general: { term: 'linear', source: 'Francis D. K. Ching', say: v => `linear forms (elongation ${fmtNum(v)})` },
  },
  {
    area: 'form', term: 'lobes', source: 'the wet show',
    measure: 'elongation', steady: true,
    read: m => m.elongation,
    test: (v, m, e) => v >= e.atLeast && v < e.below && (m.forms == null || m.forms >= 1),
    say: v => `lobes (elongation ${fmtNum(v)})`,
  },
  {
    area: 'form', term: 'beads', source: 'the wet show',
    measure: 'elongation', steady: true,
    read: m => m.elongation,
    test: (v, m, e) => v >= e.atLeast && m.forms != null && m.forms >= 12,
    say: v => `beads (elongation ${fmtNum(v)})`,
    general: { term: 'clustered', source: 'Francis D. K. Ching', say: v => `clustered forms, many small rounded shapes (elongation ${fmtNum(v)})` },
  },
  {
    area: 'form', term: 'cells', source: 'the wet show',
    measure: 'elongation', steady: true,
    read: m => m.elongation,
    test: (v, m, e) => v >= e.atLeast && m.forms != null && m.forms >= 3 && m.forms < 12,
    say: v => `cells (elongation ${fmtNum(v)})`,
  },
  // Broad even areas with few forms and little line grain (Greenberg's colour field wash).
  {
    area: 'form', term: 'wash', source: 'the wet show',
    measure: 'forms a frame', steady: true,
    read: m => m.forms,
    test: (v, m, e) => v <= e.atMost && m.coherence != null && m.coherence < 0.35 && ((m.scaleX != null && m.scaleX >= 15) || (m.formArea != null && m.formArea >= 0.25)),
    say: v => `wash (${fmtNum(v)} broad forms a frame)`,
    general: { term: 'colour field', source: 'Clement Greenberg', say: v => `colour field, broad even areas (${fmtNum(v)} broad forms a frame)` },
  },
  // Scale: `drift` reads scaleX 3.3% (fine); `crisp`/`soft` read 10.7%–11.3% (broad).
  {
    area: 'form', term: 'fine', source: 'the wet show',
    measure: 'form scale across (% of width)', steady: true,
    read: m => m.scaleX,
    test: (v, m, e) => v < e.below,
    say: v => `fine form scale (${fmtNum(v)} per cent of the width)`,
    general: { source: 'Clement Greenberg', say: v => `fine form scale (${fmtNum(v)} per cent of the width)` },
  },
  {
    area: 'form', term: 'broad', source: 'Clement Greenberg',
    measure: 'form scale across (% of width)', steady: true,
    read: m => m.scaleX,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `broad form scale (${fmtNum(v)} per cent of the width)`,
  },

  // ── Composition (Arnheim / Greenberg / Ching) ──
  // `drift` and `jumps` spread light across the whole frame (spread = 0.29 -> all-over);
  // `crisp` and `soft` concentrate one disc at the centre (spread = 0.09 -> centred).
  {
    area: 'composition', term: 'all-over', source: 'Clement Greenberg',
    measure: 'spread of the light', steady: true,
    read: m => m.spread,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `all-over composition (spread ${fmtNum(v)})`,
  },
  {
    area: 'composition', term: 'centred', source: 'Rudolf Arnheim',
    measure: 'spread of the light', steady: true,
    read: m => m.spread,
    test: (v, m, e) => v <= e.atMost && (m.centroidOffset == null || m.centroidOffset <= 0.12),
    say: v => `centred composition (spread ${fmtNum(v)})`,
  },
  {
    area: 'composition', term: 'off-centre', source: 'Rudolf Arnheim',
    measure: 'centroid offset', steady: true,
    read: m => m.centroidOffset,
    test: (v, m, e) => v > e.above && (m.spread == null || m.spread <= 0.20),
    say: v => `off-centre weight (centroid offset ${fmtNum(v)})`,
  },
  // Ching's symmetry (`watchdesign.mjs` bands: >= 0.85 kaleidoscopic, >= 0.65 symmetric).
  {
    area: 'composition', term: 'kaleidoscopic', source: 'Francis D. K. Ching',
    measure: 'mirror symmetry', steady: true,
    read: m => m.mirror,
    test: (v, m, e) => v >= e.atLeast && m.halfTurn != null && m.halfTurn >= 0.85,
    say: v => `kaleidoscopic symmetry (mirror ${fmtNum(v)})`,
  },
  {
    area: 'composition', term: 'symmetric', source: 'Francis D. K. Ching',
    measure: 'mirror symmetry', steady: true,
    read: m => m.mirror,
    test: (v, m, e) => v >= e.atLeast && !(v >= e.notAtLeast && m.halfTurn != null && m.halfTurn >= 0.85),
    say: v => `symmetric (mirror ${fmtNum(v)})`,
  },
  // Dominant heading of flow lines (`coherence >= 0.85`).
  {
    area: 'composition', term: 'axis', source: 'Francis D. K. Ching',
    measure: 'flow-line coherence', steady: true,
    read: m => m.coherence,
    test: (v, m, e) => v >= e.atLeast && m.lineAngle != null,
    say: (v, m) => `dominant axis near ${fmtNum(Math.round(m.lineAngle))}° (flow-line coherence ${fmtNum(v)})`,
  },

  // ── The show's own moves (the wet show) ──
  // Matches `guessTechniques()` in `watchphysics.mjs`.
  {
    area: 'show', term: 'bloom', source: 'the wet show',
    measure: 'divergence', steady: true,
    read: m => m.div,
    test: (v, m, e) => v >= e.atLeast,
    say: v => `bloom spreading outwards (divergence ${fmtNum(v)}/s)`,
  },
  {
    area: 'show', term: 'turned dish', source: 'the wet show',
    measure: 'curl', steady: true,
    read: m => m.curl,
    test: (v, m, e) => m.wholeShare != null && m.wholeShare >= 0.5 && Math.abs(v) > e.above,
    say: v => `turned dish (curl ${fmtNum(v)}/s)`,
  },
  {
    area: 'show', term: 'pour', source: 'the wet show',
    measure: 'divergence', steady: true,
    read: m => m.div,
    test: (v, m, e) => v >= e.atLeast && m.reorgPerMin != null && m.reorgPerMin >= 1.0,
    say: v => `pour arriving (divergence ${fmtNum(v)}/s)`,
  },
  {
    area: 'show', term: 'marbling', source: 'the wet show',
    measure: 'own flow speed (% width/s)', steady: true,
    read: m => m.ownSpeed,
    test: (v, m, e) => v >= e.atLeast && m.wholeShare != null && m.wholeShare < 0.5 && m.elongation != null && m.elongation < 0.35 && m.coherence != null && m.coherence >= 0.6,
    say: v => `marbling sheared by flow (own speed ${fmtNum(v)} per cent of the width a second)`,
  },
  {
    area: 'show', term: 'cells', source: 'the wet show',
    measure: 'own flow speed (% width/s)', steady: true,
    read: m => m.ownSpeed,
    test: (v, m, e) => v >= e.atLeast && m.elongation != null && m.elongation >= 0.75 && m.forms != null && m.forms >= 6,
    say: v => `cells moving in the flow (own speed ${fmtNum(v)} per cent of the width a second)`,
  },
];

const EFFORT_TABLE = {
  'sustained|light|indirect': 'float',
  'sustained|light|direct': 'glide',
  'sustained|strong|indirect': 'wring',
  'sustained|strong|direct': 'press',
  'sudden|light|indirect': 'flick',
  'sudden|light|direct': 'dab',
  'sudden|strong|indirect': 'slash',
  'sudden|strong|direct': 'punch',
};

/**
 * Describe a watched video (`watchVideo`'s return object) in the vocabulary of
 * `skills/reelreader/watch-words.md`. Returns `{ lines, words }`.
 *
 * `liquid: false` (general footage, scripts/watchmode.mjs, PLAN 47p-3): the
 * wet show's words name what a liquid does (cells, marbling, a pour, a turned
 * dish), and said of a cartoon or a street they are wrong, so each is said in
 * its `general` form, a film or design word for the same measure and edge
 * (low-key for dark-ground, linear forms for threads), or not at all when no
 * such word says the same thing (lobes, cells, and the show's own moves).
 * Default: the read's own mode, else liquid, the vocabulary as it was.
 */
export function describe(read, { liquid = read?.mode?.liquid ?? true } = {}) {
  const m = extract(read ?? {});
  const words = [];
  // Each band's edges come from the config's `weights.words.bands`, keyed by
  // its area and term in camelCase (bandKey). Bound once here, never per
  // band: a weights call costs a lookup of the config, and there are 45.
  const E = wordsWeights().bands;
  for (const b0 of BANDS) {
    const wet = b0.source === 'the wet show';
    if (!liquid && wet && !b0.general) continue;
    const b = !liquid && wet ? { ...b0, ...b0.general } : b0;
    const v = b.read(m);
    if (v == null || !Number.isFinite(v)) continue;
    if (!b.test(v, m, E[bandKey(b0)])) continue;
    words.push({
      area: b.area,
      term: b.term,
      value: v,
      measure: b.measure,
      steady: b.steady,
      source: b.source,
      text: b.say(v, m),
    });
  }

  // Laban's basic effort is named only when all three of Time, Weight and Space are clear.
  const tW = words.find(w => w.area === 'time');
  const wW = words.find(w => w.area === 'weight');
  const sW = words.find(w => w.area === 'space');
  if (tW && wW && sW) {
    const effort = EFFORT_TABLE[`${tW.term}|${wW.term}|${sW.term}`];
    if (effort) {
      words.push({
        area: 'effort',
        term: effort,
        value: tW.value,
        measure: tW.measure,
        steady: true,
        source: 'Laban Movement Analysis',
        text: `${effort}: ${tW.term}, ${wW.term} and ${sW.term} (motion p90/p50 ${fmtNum(tW.value)})`,
      });
    }
  }

  const lines = words.map(w => `- **${w.area}**: ${w.text} — ${w.source}`);
  return { lines, words };
}

/**
 * Measures compared between two reads in `compareReads(before, after)`.
 * Step sizes match `compareDesign` (`scripts/watchdesign.mjs`) and `comparePhysics`
 * (`scripts/watchphysics.mjs`) wherever those cover the measure, extended to Time
 * and Weight as log ratios against 1.5x.
 */
const COMPARE_SPECS = [
  // Sound (R-114). Steps: 2 dB of level (listeners place two programmes' loudness a decibel
  // or two apart; EBU R 128 holds a programme to its target within 1 LU, and 2 is a change
  // nobody misses); 3 dB of spread; tempo 8% (tempo discrimination runs 4 to 8%, and a beat
  // tracker's own wobble on one track is a few percent, so a smaller step would flicker;
  // a tracker that halves or doubles reads a whole octave, which the line shows by its
  // numbers); a quarter of the cuts on the beat; 0.3 of correlation between motion and
  // loudness over one-second windows.
  { area: 'sound', measure: 'loudness median (dB)', label: 'loudness', id: 'loudMed', read: m => m.loudMed, kind: 2, steady: true, up: 'the sound got louder', down: 'the sound got quieter' },
  { area: 'sound', measure: 'loudness spread p90-p10 (dB)', label: 'dynamic range', id: 'loudSpread', read: m => m.loudSpread, kind: 3, steady: true, up: 'the sound swung wider between loud and quiet', down: 'the sound got more compressed, holding nearer one level' },
  { area: 'sound', measure: 'tempo (bpm)', label: 'tempo', id: 'bpm', read: m => m.bpm, kind: 'tempo', steady: true, up: 'the beat got faster', down: 'the beat got slower' },
  { area: 'sound', measure: 'share of hard cuts on a beat', label: 'cuts on the beat', id: 'onBeatShare', read: m => m.onBeatShare, kind: 0.25, steady: true, up: 'more of the cuts landed on the beat', down: 'fewer of the cuts landed on the beat' },
  { area: 'sound', measure: 'motion-loudness correlation over 1 s', label: 'picture and sound together', id: 'sync1', read: m => m.sync1, kind: 0.3, steady: false, up: 'the picture moved more with the sound', down: 'the picture moved less with the sound' },
  // Time and Weight (log ratio against 1.5x)
  { area: 'time', measure: 'motion p90/p50', label: 'motion timing', id: 'motionRatio', read: m => m.motionRatio, kind: 'ratio', steady: true, up: 'the motion came more in jumps', down: 'the motion ran more evenly' },
  { area: 'weight', measure: 'motion p90', label: 'motion weight', id: 'motionP90', read: m => m.motionP90, kind: 'ratio', steady: true, up: 'the moves got stronger', down: 'the moves got lighter' },
  // Space and Flow
  { area: 'space', measure: 'curl', label: 'flow turning', id: 'curl', read: m => m.curl, kind: 0.05, steady: true, up: 'the flow turned more clockwise', down: 'the flow turned more anticlockwise' },
  { area: 'space', measure: 'drift speed', label: 'drift speed', id: 'driftSpeed', read: m => m.driftSpeed, kind: 2.0, steady: true, up: 'the drift got faster', down: 'the drift got slower' },
  { area: 'flow', measure: 'carried share', label: 'carried flow', id: 'carried', read: m => m.carried, kind: 0.15, steady: true, up: 'more of the change was carried by the flow', down: 'more of the change happened in place' },
  // Build (unsteady across takes)
  { area: 'build', measure: 'swells a minute', label: 'swells', id: 'swellsPerMin', read: m => m.swellsPerMin, kind: 1.0, steady: false, up: 'the swells came more often', down: 'the swells came less often' },
  { area: 'build', measure: 'calm share', label: 'calm share', id: 'calm', read: m => m.calm, kind: 0.15, steady: false, up: 'more of the film was calm', down: 'less of the film was calm' },
  { area: 'build', measure: 'motion half-life', label: 'motion half-life', id: 'halfLife', read: m => m.halfLife, kind: 'ratio', steady: false, up: 'the motion held longer', down: 'the motion faded quicker' },
  // Colour (compareDesign step sizes)
  { area: 'colour', measure: 'colourfulness', label: 'colourfulness', id: 'colourfulness', read: m => m.colourfulness, kind: 15, steady: true, up: 'the colour got more vivid', down: 'the colour got more muted' },
  { area: 'colour', measure: 'coloured share', label: 'coloured area', id: 'coloured', read: m => m.coloured, kind: 0.15, steady: true, up: 'more of the frame was coloured', down: 'less of the frame was coloured' },
  { area: 'colour', measure: 'hue spread', label: 'hue spread', id: 'hueSpread', read: m => m.hueSpread, kind: 0.2, steady: true, up: 'more hues showed at once', down: 'fewer hues showed at once' },
  { area: 'colour', measure: 'warm share', label: 'warmth', id: 'warm', read: m => m.warm, kind: 0.2, steady: true, up: 'the colour got warmer', down: 'the colour got cooler' },
  { area: 'colour', measure: 'hue gap', label: 'hue gap', id: 'hueGap', read: m => m.hueGap, kind: 45, steady: true, up: 'the main hues moved further apart', down: 'the main hues moved closer together' },
  { area: 'colour', measure: 'hues a frame', label: 'hues a frame', id: 'huesCount', read: m => m.huesCount, kind: 1.0, steady: true, up: 'more hues held a share of each frame', down: 'fewer hues held a share of each frame' },
  { area: 'colour', measure: 'luminance spread', label: 'light-dark spread', id: 'lumSpread', read: m => m.lumSpread, kind: 0.15, steady: true, up: 'the light-dark spread got wider', down: 'the light-dark spread got narrower' },
  { area: 'colour', measure: 'dominant hue share', label: 'dominant hue share', id: 'domHue', read: m => m.domHue, kind: 0.15, steady: true, up: 'one hue took more of the colour', down: "the hues' shares evened out" },
  // Light (compareDesign step sizes)
  { area: 'light', measure: 'mean luminance', label: 'mean luminance', id: 'lumMean', read: m => m.lumMean, kind: 0.08, steady: true, up: 'the picture got brighter', down: 'the picture got darker' },
  { area: 'light', measure: 'RMS contrast', label: 'contrast', id: 'rms', read: m => m.rms, kind: 0.05, steady: true, up: 'the contrast got stronger', down: 'the contrast got flatter' },
  { area: 'light', measure: 'near-black share', label: 'dark ground', id: 'blackMean', read: m => m.blackMean, kind: 0.15, steady: true, up: 'more of the frame was near black', down: 'less of the frame was near black' },
  { area: 'light', measure: '95th luminance', label: 'peak brightness', id: 'p95', read: m => m.p95, kind: 0.1, steady: true, up: 'the highlights got brighter', down: 'the highlights got dimmer' },
  // Edges (compareDesign ratio 1.5x)
  { area: 'edges', measure: 'edge width (% of width)', label: 'the edges', id: 'edgeWidth', read: m => m.edgeWidth, kind: 'ratio', steady: true, up: 'the edges got softer', down: 'the edges got crisper' },
  // Form (compareDesign + comparePhysics step sizes)
  { area: 'form', measure: 'form scale across (% of width)', label: 'form scale', id: 'scaleX', read: m => m.scaleX, kind: 'ratio', steady: true, up: 'the forms got larger', down: 'the forms got finer' },
  { area: 'form', measure: 'flow-line coherence', label: 'flow lines', id: 'coherence', read: m => m.coherence, kind: 0.12, steady: true, up: 'the forms drew out into more filaments and streaks', down: 'the forms got blobbier, with fewer flow lines' },
  { area: 'form', measure: 'forms a frame', label: 'form count', id: 'forms', read: m => m.forms, kind: 'ratio', steady: true, up: 'there were more separate forms', down: 'there were fewer separate forms' },
  { area: 'form', measure: 'elongation', label: 'form shape', id: 'elongation', read: m => m.elongation, kind: 0.15, steady: true, up: 'the forms got rounder', down: 'the forms got more stretched' },
  { area: 'form', measure: 'spectrum slope', label: 'form detail', id: 'spectrum', read: m => m.spectrum, kind: 0.4, steady: true, up: 'the detail got sharper and finer', down: 'the detail got smoother' },
  // Composition (compareDesign step sizes)
  { area: 'composition', measure: 'mirror symmetry', label: 'mirror symmetry', id: 'mirror', read: m => m.mirror, kind: 0.2, steady: true, up: 'the picture got more symmetric', down: 'the picture got less symmetric' },
  { area: 'composition', measure: 'spread of the light', label: 'composition spread', id: 'spread', read: m => m.spread, kind: 0.06, steady: true, up: 'the light spread wider across the frame', down: 'the light drew together' },
  { area: 'composition', measure: 'centroid offset', label: 'balance', id: 'centroidOffset', read: m => m.centroidOffset, kind: 0.12, steady: true, up: 'the weight moved off centre', down: 'the weight moved toward the centre' },
  // Show / physics (comparePhysics step sizes)
  { area: 'show', measure: 'own flow speed (% width/s)', label: 'fluid flow speed', id: 'ownSpeed', read: m => m.ownSpeed, kind: 'ratio', steady: true, up: "the fluid's own flow got faster", down: "the fluid's own flow got slower" },
  { area: 'show', measure: 'turnover (s)', label: 'turnover', id: 'turnover', read: m => m.turnover, kind: 'ratio', steady: true, up: 'the picture renewed itself more slowly', down: 'the picture renewed itself more quickly' },
  { area: 'show', measure: 'lifetime (s)', label: 'form lifetime', id: 'lifetime', read: m => m.lifetime, kind: 'ratio', steady: true, up: 'the forms lived longer', down: 'the forms lived shorter' },
  { area: 'show', measure: 'whole-field share', label: 'whole-field motion', id: 'wholeShare', read: m => m.wholeShare, kind: 0.2, steady: true, up: 'more of the motion moved the whole picture', down: "more of the motion was the fluid's own" },
  { area: 'show', measure: 'divergence', label: 'spreading', id: 'div', read: m => m.div, kind: 0.1, steady: true, up: 'the picture spread outwards more', down: 'the picture drew inwards more' },
];

/**
 * The compare's steps, adjustable through the config's `weights.words`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150): `steps.<id>` is the
 * just-noticeable step of each measure COMPARE_SPECS compares by difference,
 * `ratioStep` the step of those compared as ratios (1.5x), `tempoStep` the
 * tempo's (8%). `bands.<key>` holds each word's own edges (PLAN R-150d):
 * `below`, `atMost`, `atLeast`, `above` are the bars its own measure is held
 * to, as in its test in BANDS. The defaults are the edges
 * skills/reelreader/watch-words.md states, so a run without a config says the
 * same words as the guide; a changed edge moves only that word. The gates a
 * band borrows from another measure (a word about hue said only of a coloured
 * picture) stay in the code: they say when a word means anything at all.
 */
export const wordsWeights = defineWeights('words', {
  steps: { loudMed: 2, loudSpread: 3, onBeatShare: 0.25, sync1: 0.3, curl: 0.05, driftSpeed: 2.0, carried: 0.15, swellsPerMin: 1.0, calm: 0.15, colourfulness: 15, coloured: 0.15, hueSpread: 0.2, warm: 0.2, hueGap: 45, huesCount: 1.0, lumSpread: 0.15, domHue: 0.15, lumMean: 0.08, rms: 0.05, blackMean: 0.15, p95: 0.1, coherence: 0.12, elongation: 0.15, spectrum: 0.4, mirror: 0.2, spread: 0.06, centroidOffset: 0.12, wholeShare: 0.2, div: 0.1 },
  ratioStep: 1.5, tempoStep: 1.08,
  bands: {
    timeSustained: { below: 2.2 },
    timeSudden: { atLeast: 5.0 },
    weightLight: { below: 1.5 },
    weightStrong: { atLeast: 8.0 },
    spaceIndirect: { atLeast: 0.05 },
    spaceDirect: { atLeast: 2.0 },
    flowFree: { atLeast: 0.6 },
    flowBound: { below: 0.25 },
    buildRhythm: { atLeast: 1.0 },
    buildRepetition: { atLeast: 1.0 },
    colourGreyed: { below: 15 },
    colourMuted: { atLeast: 15, below: 28 },
    colourOfHue: { atLeast: 2.5 },
    colourComplementary: { atLeast: 150 },
    colourAnalogous: { below: 45 },
    colourColdWarm: { atLeast: 0.3 },
    colourLightDark: { atLeast: 0.55 },
    colourOfSaturation: { atLeast: 0.05, below: 0.45 },
    colourOfExtension: { atLeast: 0.5 },
    lightDarkGround: { atLeast: 0.45 },
    lightLuminous: { atLeast: 0.45 },
    lightWashed: { atLeast: 0.55 },
    lightChiaroscuro: { atLeast: 0.18 },
    edgesHardEdged: { below: 1.0 },
    edgesSoft: { atLeast: 2.0, below: 4.0 },
    edgesPainterly: { atLeast: 4.0 },
    formMarbling: { below: 0.35 },
    formThreads: { below: 0.35 },
    formLobes: { atLeast: 0.35, below: 0.65 },
    formBeads: { atLeast: 0.75 },
    formCells: { atLeast: 0.75 },
    formWash: { atMost: 2 },
    formFine: { below: 4.5 },
    formBroad: { atLeast: 10.0 },
    compositionAllOver: { atLeast: 0.22 },
    compositionCentred: { atMost: 0.16 },
    compositionOffCentre: { above: 0.15 },
    compositionKaleidoscopic: { atLeast: 0.85 },
    compositionSymmetric: { atLeast: 0.65, notAtLeast: 0.85 },
    compositionAxis: { atLeast: 0.85 },
    showBloom: { atLeast: 0.03 },
    showTurnedDish: { above: (4 * Math.PI) / 90 },
    showPour: { atLeast: 0.03 },
    showMarbling: { atLeast: 1.5 },
    showCells: { atLeast: 1.0 },
  },
}, 'the words: each band\'s edges, and the compare\'s just-noticeable steps (watchwords.mjs)');

/**
 * Compare two `watchVideo` reads in just-noticeable steps.
 * Returns `{ changed, held, lines }`, `changed` sorted descending by `steps`.
 */
export function compareReads(before, after) {
  // General footage on either side (scripts/watchmode.mjs): the show's own
  // measures (the fluid's flow speed, turnover, form lifetime) are left out,
  // as they are from its words.
  const liquid = (before?.mode?.liquid ?? true) && (after?.mode?.liquid ?? true);
  const bWords = before?.words?.words ? before.words : describe(before, { liquid });
  const aWords = after?.words?.words ? after.words : describe(after, { liquid });
  const wordByMeasure = (ws, measure) => ws.words.find(w => w.measure === measure) ?? null;

  const bm = extract(before ?? {});
  const am = extract(after ?? {});
  const changed = [];
  const held = [];
  const edge = [];
  const W = wordsWeights();

  for (const s of COMPARE_SPECS) {
    if (!liquid && s.area === 'show') continue;
    const bw = wordByMeasure(bWords, s.measure);
    const aw = wordByMeasure(aWords, s.measure);
    const from = bw ? bw.value : s.read(bm);
    const to = aw ? aw.value : s.read(am);
    if (from == null || to == null || !Number.isFinite(from) || !Number.isFinite(to)) continue;

    let steps = 0;
    if (s.kind === 'ratio' || s.kind === 'tempo') {
      if (from <= 0 || to <= 0) continue;
      // Flow speed and turnover at the read's own floor (47x-17): two takes
      // that only slide have no flow to compare.
      const held = s.id === 'ownSpeed' ? x => ownHeld(x) : s.id === 'turnover' ? (x, m) => turnoverHeld(x, m.ownSpeed) : x => x;
      steps = Math.abs(Math.log(held(to, am) / held(from, bm))) / Math.log(s.kind === 'tempo' ? W.tempoStep : W.ratioStep);
    } else {
      steps = Math.abs(to - from) / W.steps[s.id];
    }

    const steady = bw ? bw.steady : (aw ? aw.steady : s.steady);
    if (steps < 1) {
      held.push({ area: s.area, measure: s.measure, label: s.label });
      // A word said in one read and not the other, or two different words, while its measure
      // moved under a step: the measure sits near a band's edge and the word flickered (PLAN
      // 47x-5; the cell bloom's "weight: light" and "space: indirect" showed in its after read
      // only). Named apart, so the two In words reads are not taken for a change.
      if ((bw || aw) && bw?.term !== aw?.term) edge.push(`${s.label} (${bw ? bw.term : 'no word'} before, ${aw ? aw.term : 'no word'} after)`);
      continue;
    }

    // A plain sentence: what moved, which way, the words it left or took, then the
    // numbers. "The edges got softer, from hard-edged to soft edges (edge width 0.62 to
    // 2.67% of width)". A word's name is its text before the number in brackets.
    const unit = s.measure.match(/^(.*) \((.*)\)$/);
    const nums = unit
      ? `(${unit[1]} ${fmtNum(from)} to ${fmtNum(to)}${unit[2].startsWith('%') ? '' : ' '}${unit[2]})`
      : `(${s.measure} ${fmtNum(from)} to ${fmtNum(to)})`;
    const name = w => w.text.split(' (')[0];
    const dir = to > from ? s.up : s.down;
    const Dir = dir[0].toUpperCase() + dir.slice(1);
    let phrase;
    if (bw && aw && bw.term !== aw.term) phrase = `${Dir}, from ${name(bw)} to ${name(aw)} ${nums}`;
    else if (!bw && aw) phrase = `${Dir} ${nums}, and now reads as ${name(aw)}`;
    else if (bw && !aw) phrase = `${Dir} ${nums}, and no longer reads as ${name(bw)}`;
    else phrase = `${Dir} ${nums}`;
    if (steady === false) phrase += ` ${UNSTEADY_NOTE}`;

    changed.push({
      area: s.area,
      measure: s.measure,
      from,
      to,
      steps,
      steady,
      text: phrase,
    });
  }

  changed.sort((u, v) => v.steps - u.steps);

  // When only the sound moved, say so first: an A/B of two mixes over one picture is exactly
  // the case the old diff called "nothing changed". A track on one side only is said too,
  // since no sound measure can compare against silence.
  const soundOnly = changed.length > 0 && changed.every(c => c.area === 'sound');
  const track = bm.hasSound === am.hasSound ? null : bm.hasSound ? 'The before has a sound track and the after has none, so no sound measure is compared.' : 'The after has a sound track and the before has none, so no sound measure is compared.';
  const lines = [
    changed.length ? '## Changes' : '## Changes\n\nNo measure moved by one just-noticeable step.',
    ...(soundOnly ? ['', 'The picture held: only the sound changed.', ''] : []),
    ...(track ? ['', track, ''] : []),
    ...changed.map(c => `- (${c.steps.toFixed(1)} steps, ${c.area}) ${c.text}`),
    '',
    '## Held',
    '',
    // The plain names, not the measures with their units: the list is read, not parsed.
    ...(held.length ? [held.map(h => h.label).join(', ')] : ['none']),
    ...(edge.length ? ['', '## Near an edge', '',
      `A word differs between the two reads while its measure moved under a step, so the measure sits near that word's edge and it is not a change: ${edge.join('; ')}.`] : []),
  ];
  return { changed, held, edge, lines, soundOnly };
}
