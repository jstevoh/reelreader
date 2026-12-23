/**
 * Liquid or general: which read a film gets (PLAN 47p-3, the owner's pick, 2026-11-28).
 *
 * The watch tool was built to judge ChromaGlass's plate against real liquid
 * light shows, and most of what it says is calibrated on them: the physics
 * read's words and its "real shows a to b" ranges, the report card's bands
 * (`REAL_SHOW_CARDS`), the technique guesses (oils, dyes, a turned dish), the
 * wet show's words (cells, marbling, a pour) and the app's "Settings to try".
 * Packaged for anyone (reelreader, PLAN 47p), it will be handed cartoons,
 * interviews and street films, and on those every one of these reads is a
 * wrong verdict said with confidence. Measured before this file, with this
 * version of the tool: Big Buck Bunny (an edited cartoon, 14 cuts a minute)
 * graded Arc 9.0/10 and Unity 8.5/10 "against the real-show calibration",
 * and a 1950s film of New York streets read as "carried: the material is
 * transported" by a flow.
 *
 * So the default is a general read in general words, and the liquid read
 * switches on only when the footage shows a liquid light show (or the page
 * says so and the footage nearly does), or when asked: `--liquid` (or
 * `--general` the other way), `{ liquid: true }` to `watchVideo`, or the
 * config's `mode`. The summary always says which it chose and the numbers
 * that chose it, so a wrong choice is visible and one flag away from fixed.
 *
 * What a liquid light show looks like in these numbers, three cues:
 *
 *   1. One take: at most 2 hard cuts a minute (dissolves do not count; the
 *      Joshua Light Show's Liquid Loops film dissolves between loops), or up
 *      to 4, a show's splices, where the other two hold on a dark ground
 *      (47p-3b).
 *   2. The motion is the picture's own: the whole-field fit explains under
 *      half of it (a pan or a zoom moves the whole picture as one) and the
 *      picture's own flow is at least 0.3% of the width a second (a still
 *      frame, or a camera on a tripod over a quiet room, is not flowing).
 *   3. Coloured light: at least 10% of the frame near black on average and
 *      colourfulness at least 30 (light on a dark ground), or, in one take
 *      only, colourfulness at least 68 whatever the black (strong colour
 *      filling the frame). A show is coloured light projected in a dark room;
 *      daylight, a lit set or a cartoon sky is not. The second way is
 *      47x-16e's, below.
 *
 * All three, or a page naming a liquid technique (an overhead projector,
 * mineral oil, food dye, ferrofluid: `scanTechniques` in watchphysics.mjs)
 * and two of them.
 *
 * Where the bars sit, measured 2026-11-28 (4 to 10 samples a second, 15 to
 * 60 s each; `npm run watchmode` holds these rows):
 *
 *   liquid            hard cuts/min  whole  own   near black  colourfulness
 *   JLS Liquid Loops  0, 0           .14    8.4, 3.8  .14, .41   98, 85
 *   glow ink in water 0              .41    3.0   .58         109
 *   the app, 2 takes  0, 0           .21-.23 4.0, .65 .50, .41  106, 124
 *   Bill Ham (card)   –              –      –     .14         136
 *   JLS Fillmore (card) –            –      –     .35         35
 *
 *   general
 *   Big Buck Bunny    14, 14         .21    .95, 1.1  .02, .07   59, 51
 *   Sintel trailer    10             .53    3.5   .42          9
 *   New York streets  0, 0           .91, .98 2.5, .43 .00     5, 4
 *   an interview      6              .89    .43   .04          37
 *
 * Each general film fails at least two cues; each liquid one passes all
 * three. The near-black bar is the tightest: the real shows' lowest is 0.14
 * (Bill Ham, Liquid Loops' first minute), the general films' highest that
 * also has colour is 0.07. The colourfulness bar sits under the Fillmore
 * film's 35 (an old print, washed) and over the interview's and the street
 * film's; Sintel's dark frames pass the near-black cue and fail this one.
 * Black-and-white ink in water (cut, 8 a minute, colourfulness 0) reads
 * general: it is a liquid, but not a light show, and the card's bands are a
 * light show's. `--liquid` reads it as one.
 *
 * The second way into the light cue (PLAN 47x-16e, 2026-12-21). Read with
 * 0.4.1, seven of the thirteen real shows on ChromaGlass's report card sit
 * under 10% near black: a projection filmed close or a dish over the whole
 * screen, where the dark room is out of shot. Their cue numbers:
 *
 *   dim real show        hard cuts/min  near black  colourfulness
 *   liquid-dot lighting  0              .098        78
 *   Ed's Voyage          0              .071        76
 *   Optikinetics wheel   0              .004        112
 *   Mountaintop          0              .013        71
 *   sixties recreated    0              .084        132
 *   UK-style 60s         0              .069        70
 *   Analog Visuals       2.2            .020        54
 *
 * No floor on near black passes them and still fails Big Buck Bunny (.02,
 * .07). Nothing else in a frame's colour told them apart either, tried on
 * the same clips: the share of neutral or grey pixels, a tint, saturation
 * gaps, hue spread, a joint hue-lightness histogram, and a chromatic-edge
 * read after Beer-Lambert (log RGB, where a dye's absorption is a straight
 * line): Ed's Voyage and Analog Visuals land inside Big Buck Bunny's range
 * on every one. What does tell them apart is the take: every dim show but
 * Analog Visuals is uncut, and Big Buck Bunny cuts 14 times a minute. So
 * one take earns a second way in, on stronger colour than the dark-ground
 * way asks for: 68 sits over Big Buck Bunny's 59 (so even an uncut cartoon
 * at its colour fails) and under the dim shows' lowest, 70. A cut film
 * never takes this way, however colourful; Analog Visuals still fails it
 * (cut, and 54). `mode.minFilledColourfulness` moves the bar;
 * scripts/watchmodetest.mjs holds all of
 * these.
 *
 * Why 68 and not 65, the first bar tried: on 195 clips of everyday footage
 * (YouTube UGC, 20 s each: animation, cover songs, gaming, how-to, news,
 * vertical phone video, vlogs and more) the second way at 65 let six more
 * clips pass light, and four of those passed all three cues. Three were
 * still read as general footage by the vetoes (words on screen 61% and 53%
 * of the time, a face in every frame); the fourth, hands making a bracelet
 * at a table, filmed in one take at colourfulness 67.1 with 4% near black,
 * read as liquid. The bar between that clip and the dim shows' lowest (70)
 * is narrow; 68 sits in it, and no UGC clip reads liquid at 68 (the clips
 * between 65 and 70 that pass the other two cues are 67.1 and none else).
 *
 * What this does not do: tell a liquid show from any other continuous,
 * colourful, dark-ground footage with its own motion (a night street with
 * neon on a tripod, a VJ loop, a fish tank). Those read liquid. The summary
 * says why, and `--general` reads them as general.
 *
 * A fourth cue was tried for them, rigid motion (47p-3c, 2026-12-22), and not
 * shipped. The share of neighbouring moving blocks that go exactly the same way
 * reads 0.88 on a made street (textured cars on a still ground), 0.79 on a
 * made fish tank, 0.02 to 0.25 on seven takes of the app's liquid; but beads
 * of oil drifting on black, the commonest light show there is, are solid
 * pieces too and read 0.59, and a turning and zooming loop reads 0.00. The
 * share of places that never move separates the first two (0.68 and 0.51,
 * liquid 0 to 0.16, the beads 0) and says nothing of the loop. It is printed as
 * a warning, not used as a cue: ten of the thirteen real shows could not be
 * fetched to hold it against, and a show filmed with its room in the frame would
 * fail it.
 */

import { scanTechniques, turnWords, turnSubject, turnedBy } from './watchphysics.mjs';
import { defineWeights } from './watchweights.mjs';

/**
 * The three cues' bars, adjustable through the config's `weights.mode`
 * (scripts/watchweights.mjs, docs/weights.md, PLAN R-150), and how many cues
 * a page that names a liquid technique may make up for (`pageCovers`). The
 * exported names are the defaults, the package's API.
 */
export const modeWeights = defineWeights('mode', {
  maxCutsPerMin: 2, maxSplicesPerMin: 4, spliceSec: 40, maxWholeShare: 0.5, minOwnFlow: 0.3, minNearBlack: 0.1, minColourfulness: 30, minFilledColourfulness: 68, pageCovers: 1, maxFaceShare: 0.25, maxTextShare: 0.5, stillScene: 0.45,
}, 'liquid or general: the three cues from the footage (watchmode.mjs)');
const MD = modeWeights.defaults;
export const MAX_CUTS_PER_MIN = MD.maxCutsPerMin;
export const MAX_WHOLE_SHARE = MD.maxWholeShare;
export const MIN_OWN_FLOW = MD.minOwnFlow;
export const MIN_NEAR_BLACK = MD.minNearBlack;
export const MIN_COLOURFULNESS = MD.minColourfulness;
export const MIN_FILLED_COLOURFULNESS = MD.minFilledColourfulness;
/** The technique families in a page that say liquid (not "heat", "milk" or "bubbles": a cooking video). */
export const LIQUID_FAMILIES = ['liquid light rig', 'oils and water', 'dyes and inks', 'magnetism'];

/**
 * What the clip's own sidecar says it is: `"mode": "liquid"` or `"general"` in
 * the `<clip>.info.json` beside it (the file yt-dlp writes for a page, which
 * has no `mode` of its own), or null.
 *
 * Why (PLAN 47p-3b). The cues read the footage, and a fault can knock one out:
 * a take that drains to black has no coloured light, one that freezes for most
 * of its length no motion, and an edited film of a show is not one take. A
 * program that records its own takes knows what they are. `--liquid` says so for
 * one run and the config's `mode` for every clip; in a folder of both kinds,
 * or in a compare of our take against a street film, only a word that travels with
 * the clip can. A flag still wins over it. Any other word is an error rather
 * than nothing: a typo that fell back to the footage would look like an answer.
 */
export function sidecarMode(info) {
  const m = info?.mode;
  if (m == null || m === '' || m === 'auto') return null;
  if (m !== 'liquid' && m !== 'general') throw new Error(`the clip's info.json: mode is ${JSON.stringify(m)}, not "liquid", "general" or "auto"`);
  return m;
}

const num = x => (x != null && Number.isFinite(x) ? x : null);
const f = (x, d = 1) => (x == null ? '–' : x.toFixed(d));
const pct = x => (x == null ? '–' : `${(x * 100).toFixed(0)}%`);

/**
 * The three cues from a film's numbers: `{ cutsPerMin (hard cuts only),
 * wholeShare, own, black, colourfulness }`, any of them null when not read.
 */
export function liquidCues(m) {
  const { maxCutsPerMin: MAX_CUTS_PER_MIN, maxWholeShare: MAX_WHOLE_SHARE, minOwnFlow: MIN_OWN_FLOW, minNearBlack: MIN_NEAR_BLACK, minColourfulness: MIN_COLOURFULNESS, minFilledColourfulness: MIN_FILLED_COLOURFULNESS } = modeWeights();
  const cuts = num(m.cutsPerMin), whole = num(m.wholeShare), own = num(m.own), black = num(m.black), colour = num(m.colourfulness);
  // The light cue's two ways in (PLAN 47x-16e): coloured light on a dark
  // ground, or, in one take only, strongly coloured light filling the frame.
  // The second is for a projection filmed close or a dish over the whole
  // screen, where the dark room is out of shot: seven of the thirteen real
  // shows on ChromaGlass's card sit under 10% near black, and nothing else in
  // the colour of a frame told them from Big Buck Bunny (see the header).
  const oneTake = cuts != null && cuts <= MAX_CUTS_PER_MIN;
  const ownOk = whole != null && own != null && whole < MAX_WHOLE_SHARE && own >= MIN_OWN_FLOW;
  const onDark = black != null && colour != null && black >= MIN_NEAR_BLACK && colour >= MIN_COLOURFULNESS;
  const filled = !onDark && oneTake && black != null && colour != null && colour >= MIN_FILLED_COLOURFULNESS;
  // A film of a show is spliced now and then (PLAN 47p-3b): the Fillmore film
  // has 3.7 hard cuts a minute, a minute of the 1969 loops 3. Both pass the
  // other two cues well, the light by its dark ground, so up to
  // `maxSplicesPerMin` cuts are splices where those two hold. Not where the
  // light passed by filling the frame: that way in rests on the one take.
  // And only over `spliceSec` or more: one cut in a 20 s clip is three a
  // minute by arithmetic, and says as little. Of 115 everyday clips of that
  // length three held one cut and both other cues (a computer animation of
  // beads, a fighting game, a phone selfie), and the first read liquid.
  const seconds = num(m.seconds);
  const spliced = cuts != null && !oneTake && (seconds == null || seconds >= modeWeights().spliceSec) && cuts <= modeWeights().maxSplicesPerMin && ownOk && onDark;
  return [
    { key: 'take', ok: oneTake || spliced,
      yes: spliced ? `nearly one take (${f(cuts)} hard cuts a minute, few enough for a show's splices)` : `one take (${f(cuts)} hard cuts a minute)`,
      no: cuts == null ? 'no cut count' : `${f(cuts)} hard cuts a minute (a show is one take, at most ${MAX_CUTS_PER_MIN})` },
    { key: 'own', ok: ownOk,
      yes: `the motion the picture's own (whole-field ${pct(whole)}, own flow ${f(own, 2)}% of the width a second)`,
      no: whole == null || own == null ? 'no flow read'
        : whole >= MAX_WHOLE_SHARE ? `the whole picture moving as one (${pct(whole)} of the motion: a camera pan, zoom or roll)`
          : `little motion of its own (${f(own, 2)}% of the width a second, under ${MIN_OWN_FLOW})` },
    { key: 'light', ok: onDark || filled,
      yes: filled ? `strongly coloured light filling one take (colourfulness ${f(colour, 0)}, ${pct(black)} near black)`
        : `coloured light on a dark ground (${pct(black)} near black, colourfulness ${f(colour, 0)})`,
      no: black == null || colour == null ? 'no light read'
        : black < MIN_NEAR_BLACK
          ? `${pct(black)} of the frame near black and colourfulness ${f(colour, 0)} (a projected show sits on a dark ground, at least ${pct(MIN_NEAR_BLACK)}, or fills one take with colour, at least ${MIN_FILLED_COLOURFULNESS})`
          : `colourfulness ${f(colour, 0)} (a show is coloured light, at least ${MIN_COLOURFULNESS})` },
  ];
}

/**
 * Words of those families too common outside a liquid show to count alone:
 * a bare "ink" is a squid-ink sauce or a tattoo, "dye" tie-dye, "acrylic" a
 * painting tutorial (npm run watchmode (b), the cooking page). "Food colour",
 * "alcohol ink" and "fluid art" still count.
 */
const WEAK_WORDS = new Set(['ink', 'inks', 'dye', 'dyes', 'acrylic', 'watercolor', 'watercolour']);

/** The page's liquid technique words (title, description, tags), or []. */
export function liquidPageWords(info) {
  return scanTechniques(info).filter(h => LIQUID_FAMILIES.includes(h.family)).flatMap(h => h.words).filter(w => !WEAK_WORDS.has(w));
}

/**
 * Which read a film gets. `forced` is true, false or null (the flag, the
 * option or the config's mode, in that order, already resolved by the
 * caller); `m` the cue numbers; `info` the page, if any. Returns
 * `{ liquid, how, cues, page, line }`, `line` the sentence for the summary.
 */
export function readMode({ forced = null, how = null, m = {}, info = null } = {}) {
  const cues = liquidCues(m);
  const page = liquidPageWords(info);
  const passed = cues.filter(c => c.ok).length;
  // Faces say people, and a light show has none in it (PLAN R-171). A
  // vertical phone selfie (VerticalVideo_720P-456c: one handheld take, a
  // face in most of it, a lit room with dark corners) passed all three cues
  // and was read as liquid, "lobes" and all. `m.faces` is the share of a few
  // frames spread over the clip that hold a face (watch.mjs looks only when
  // the cues would say liquid); at `maxFaceShare` or more it overrules the
  // cues and the page. A face in one frame of eight (a reflection, a
  // detector's false find in a blob) does not.
  const faces = num(m.faces), people = faces != null && faces >= modeWeights().maxFaceShare;
  // Words up most of the time say a page, a card or a lyric video, not a
  // light show (PLAN R-185). The stand-by card of a show (a drawn "PLEASE
  // STAND BY" with glitch bars, text up 100% of it) read general only from
  // its cuts; a still card would have passed every cue. `m.text` is the
  // on-screen text read's share of the time with words up (marks, a
  // channel's logo in a corner, not counted); at `maxTextShare` or more it
  // overrules the cues and the page, as faces do. A title over the first
  // seconds of a show does not.
  const text = num(m.text), words = text != null && text >= modeWeights().maxTextShare;
  const reasons = [
    ...(people ? [`a face on screen in ${Math.round(faces * (m.faceFrames ?? 1))} of ${m.faceFrames ?? 1} frames looked at (a light show has no people in it)`] : []),
    ...(words ? [`words on screen ${Math.round(text * 100)}% of the time (a light show is pictures, not a page)`] : []),
  ];
  const peopleText = reasons.join(', and ');
  const vetoed = people || words;
  let liquid, by;
  if (forced === true || forced === false) { liquid = forced; by = how ?? 'flag'; }
  else if (vetoed) { liquid = false; by = 'footage'; }
  else if (passed === cues.length) { liquid = true; by = 'footage'; }
  else if (page.length && passed >= cues.length - modeWeights().pageCovers) { liquid = true; by = 'page'; }
  else { liquid = false; by = 'footage'; }
  const yes = cues.filter(c => c.ok).map(c => c.yes), no = cues.filter(c => !c.ok).map(c => c.no);
  const pageText = page.length ? `the page says ${page.slice(0, 4).map(w => `"${w}"`).join(', ')}` : '';
  // Rigid things moving on a standing scene (PLAN 47p-3c): said, not decided.
  // A street on a tripod and a fish tank pass every cue, and what tells them
  // from a plate is that most of the frame never moves (a made street 68% of
  // what can be followed, a made tank 51%; six takes of the app's liquid and
  // the good take 0 to 16%). But a real show filmed from the back of a room
  // has the room in it, and none of those films could be read from here, so
  // this warns and leaves the read alone.
  const still = num(m.still), scene = still != null && still >= modeWeights().stillScene;
  const sceneText = scene ? ` Look before trusting that: ${pct(still)} of what can be followed in the frame never moves, which is how things moving in front of a fixed camera read (a street at night, a fish tank); a show filmed with the room round it reads so too.` : '';
  let line;
  if (by !== 'footage' && by !== 'page') {
    line = liquid
      ? `Read as liquid footage, as asked (${by}). The footage itself: ${[...yes, ...no].join('; ')}.`
      : `Read as general footage, as asked (${by}): no physics read, report card, technique guesses or liquid words.`;
  } else if (liquid) {
    line = `Read as liquid footage: ${[...(by === 'page' ? [pageText] : []), ...yes].join('; ')}${no.length ? `; though ${no.join('; ')}` : ''}. \`--general\` reads it as general footage.${sceneText}`;
  } else if (vetoed) {
    line = `Read as general footage, not a liquid light show: ${peopleText}${yes.length ? `, though ${yes.join('; ')}` : ''}${no.length ? `; ${no.join('; ')}` : ''}. So no physics read, report card, technique guesses or liquid words; \`--liquid\` reads it as liquid footage.`;
  } else {
    line = `Read as general footage, not a liquid light show: ${no.join('; ')}${pageText ? `, though ${pageText}` : ''}. So no physics read, report card, technique guesses or liquid words; \`--liquid\` reads it as liquid footage.`;
  }
  return { liquid, how: by, cues: cues.map(c => ({ key: c.key, ok: c.ok })), page, ...(faces != null ? { faces: Math.round(faces * 100) / 100 } : {}), ...(text != null ? { text: Math.round(text * 100) / 100 } : {}), ...(scene ? { stillScene: Math.round(still * 100) / 100 } : {}), line };
}

/** The cue numbers from watch()'s reads. */
export function cueNumbers({ rows, cuts, span, shape, design, physics }) {
  const hard = (cuts ?? []).filter(k => !rows?.[k]?.dissolve).length;
  return {
    seconds: num(span),
    cutsPerMin: span > 0 ? hard / Math.max(1 / 60, span / 60) : null,
    // A rigid turn the turn read found and took out (watchphysics.mjs) is a
    // dish turned or a roll, and would be all of the whole-field share: the
    // good take turned once every 8 s went from 21% to 99% and read general.
    // What is asked here is what is left when the turn is out.
    wholeShare: physics?.tooShort ? null : num(physics?.wholeShareLessTurn ?? physics?.wholeShare),
    own: physics?.tooShort ? null : num(physics?.own?.med),
    still: physics?.tooShort ? null : num(physics?.stillShare),
    black: num(shape?.black?.mean),
    colourfulness: num(design?.colourfulness?.med),
  };
}

const band = (x, cuts) => { if (x == null) return ''; for (const [lim, w] of cuts) if (x < lim) return w; return cuts.at(-1)[1]; };

/**
 * The motion section for general footage, in place of the physics read:
 * how fast things move on screen, how much of it the camera is, zoom, roll,
 * how long a view holds, and how fine the detail is, in words a film editor
 * or a colourist would use and with no liquid ranges beside them. The
 * numbers are the physics read's own (watchphysics.mjs), so a `--liquid`
 * read of the same film agrees with these.
 */
export function generalMotionLines(p) {
  const lines = ['## Motion', '', `From ${p.pairs ?? 0} sample pairs; speeds in % of the frame's width a second. Definitions: \`scripts/watchphysics.mjs\`.`, ''];
  if (!p.tooShort) {
    const speed = num(p.speed?.med), whole = num(p.wholeShare), cam = num(p.cameraShare), curl = num(p.curl?.med), dv = num(p.div?.med), vert = num(p.vertical);
    lines.push(`- **on-screen speed**: median ${f(speed, 1)}, 90th ${f(num(p.speed?.p90), 1)}: ${band(speed, [[0.5, 'nearly still'], [2, 'slow'], [6, 'moderate'], [15, 'quick'], [Infinity, 'fast']])}`);
    lines.push(`- **the whole picture moving** (a camera pan, tilt, zoom or roll): ${pct(whole)} of the motion${cam != null ? `, a straight pan ${pct(cam)}` : ''}: ${band(whole, [[0.25, 'mostly things moving in a still frame'], [0.5, 'part camera, part things moving'], [Infinity, 'mostly the camera moving']])}`);
    const period = curl && Math.abs(curl) > 0.01 ? (4 * Math.PI) / Math.abs(curl) : null;
    // The turn read's own words where it named one (R-22): the curl is one median
    // over the clip, and a turn that is turned back has none.
    if (p.turns) lines.push(`- **roll**: ${turnSubject(p)} ${turnWords(p)} (${turnedBy(p)})`);
    else lines.push(`- **roll**: ${period != null && period < 120 ? `the picture turns ${curl < 0 ? 'anticlockwise' : 'clockwise'}, about once in ${f(period, 0)} s (a camera roll, or something turning)` : 'no steady turn'}`);
    lines.push(`- **zoom**: ${dv == null ? '–' : dv > 0.02 ? `opening outwards (${f(dv, 3)}/s: a zoom in, a push in, or things coming closer)` : dv < -0.02 ? `drawing in (${f(dv, 3)}/s: a zoom out, a pull back, or things moving away)` : 'none steady'}`);
    lines.push(`- **drift**: ${vert == null || Math.abs(vert) < 0.3 ? 'no steady drift up or down' : `${vert > 0 ? 'down' : 'up'} ${f(Math.abs(vert), 1)}% of the width a second (a tilt, or things falling or rising)`}`);
  } else {
    lines.push(`- the crop is too short for the motion read (${p.rows} rows; use a crop at least a fifth as tall as it is wide)`);
  }
  const life = num(p.lifetime), sl = p.spectrum?.reliable === false ? null : num(p.spectrum?.med);
  lines.push(`- **how long a view holds**: ${life != null ? `about ${f(life, 1)} s before the picture is half unlike itself` : `longer than the clip (longest shot ${f(num(p.longestShot), 0)} s)`}`);
  lines.push(`- **detail**: ${p.spectrum?.reliable === false ? 'unreliable (compression)' : sl == null ? '–' : `spectrum slope ${f(sl, 2)}: ${band(sl, [[-2.8, 'soft: smooth areas, little fine detail'], [-1.8, 'detail at every scale'], [Infinity, 'crisp: fine texture and sharp detail all the way down']])}`}`);
  return lines;
}
