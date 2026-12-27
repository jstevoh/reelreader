/**
 * Every weight and threshold a read scores with, adjustable by whoever runs
 * reelreader (PLAN R-150).
 *
 * Why. Each read's numbers (the report card's bands and steps, how far apart
 * two cuts must be, what level counts as voice, the hook's four weights) were
 * set on the footage this project had: a few real light shows, made clips,
 * the public rated sets in docs/agreement.md. The owner asked (2026-12-05)
 * that anyone running the code can move them, "so companies with internal
 * secret data can adjust things as needed": a studio that has its own rated
 * footage, which it will never publish, can fit the numbers to it and run
 * reelreader with the result, without forking the code. So the numbers are
 * data now, one mechanism for every read, and the code holds only defaults.
 *
 * Where they go. A `weights` section in the config file reelreader already
 * reads (scripts/watchconfig.mjs: `--config`, `$REELREADER_CONFIG`, or
 * `useConfig()` / `watchVideo(input, { config })` in a program), one block
 * per read, keys in camelCase:
 *
 *   { "weights": { "card": { "bandScore": 8.5 },
 *                  "cuts": { "sameSec": 0.25 } } }
 *
 * A program can also pass them directly, `watchVideo(input, { weights })` or
 * `useWeights({...})`, merged over the config's. `reelreader weights` prints
 * every section with its defaults as a ready config to edit, and
 * docs/weights.md says what each key does (watchweightstest holds the two
 * to each other, so a key cannot be added without its line).
 *
 * The rules, and why each:
 * - Objects merge deep, so a config names only what it changes. Arrays and
 *   plain values replace whole.
 * - A value keeps its default's kind: a number stays a finite number, an object an object, an array
 *   an array. A string where a number goes is an error, not a NaN that turns
 *   every score into "–". A default of null (a band no real show has) takes
 *   a number, a list of numbers or null.
 * - An unknown section or key is an error naming the file and the path. A
 *   typo ("bandScroe") that silently did nothing would leave a company
 *   believing its fit was in use while every report scored with ours.
 * - A config only merely found in the folder the command runs in (not named
 *   with --config or $REELREADER_CONFIG) keeps its places but not its
 *   weights, for the reason it does not keep its settings map
 *   (watchconfig.mjs, R-113): watching a clip inside a downloaded folder
 *   must not quietly rescore it with whatever that folder says. The run says
 *   how to trust it.
 * - A run whose weights differ from the defaults says so: design.json gets
 *   `weights` (the file and every changed path with its default and value)
 *   and the summary prints a line. A report scored with private numbers must
 *   never pass for one scored with the published ones. With no change,
 *   nothing is added, so every output stays byte for byte what it was.
 *
 * In a module. `const cutWeights = defineWeights('cuts', { ... })` at the top
 * level registers the section and returns a function; call it where the
 * numbers are used (`cutWeights().sameSec`), never at import, because
 * `--config` is read after the modules have loaded. The merged object is
 * frozen and cached per config, so a call in a loop costs a map lookup.
 * A module that defines weights is listed in WEIGHTED, so `reelreader
 * weights` and the check of a config's sections see every one of them.
 *
 * What is not here. Things that are how a read is computed rather than a
 * judgement a fit could move: sample rates, FFT and thumbnail sizes, model
 * input sizes and their file hashes, word lists and patterns. Changing those
 * changes what a measure means, not where its bar sits.
 */

import { loadConfig } from './watchconfig.mjs';

/** Every module that defines weights, imported by `allWeights()` (watchweightstest checks the list). */
export const WEIGHTED = Object.freeze([
  './watch.mjs', './watcharc.mjs', './watcharrive.mjs', './watchaudio.mjs', './watchbeside.mjs', './watchblink.mjs', './watchbubbles.mjs', './watchcadence.mjs', './watchcamera.mjs', './watchcard.mjs', './watchcompare.mjs', './watchcuts.mjs', './watchdead.mjs', './watchdesign.mjs', './watchduel.mjs', './watchending.mjs', './watchfaces.mjs', './watchfocus.mjs', './watchfootage.mjs', './watchhand.mjs', './watchhits.mjs', './watchhook.mjs', './watchkinds.mjs', './watchmode.mjs', './watchmovement.mjs', './watchoverall.mjs', './watchpace.mjs', './watchpeople.mjs', './watchphysics.mjs', './watchplate.mjs', './watchplatform.mjs', './watchprofile.mjs', './watchquality.mjs', './watchrange.mjs', './watchrepeat.mjs', './watchscale.mjs', './watchscript.mjs', './watchshots.mjs', './watchslow.mjs', './watchstory.mjs', './watchstructure.mjs', './watchtaste.mjs', './watchtext.mjs', './watchtexture.mjs', './watchtransnet.mjs', './watchwaves.mjs', './watchwords.mjs',
]);

const SECTIONS = new Map(); // name -> { defaults, about }
let direct = null;          // useWeights(): a program's own, over the config's
const cache = new Map();    // name -> { key, value }

const isObj = x => x != null && typeof x === 'object' && !Array.isArray(x);

function deepFreeze(x) {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); for (const v of Object.values(x)) deepFreeze(v); }
  return x;
}

/**
 * Register a read's weights under `name` and return the function that gives
 * them, merged with the config's, at call time. `about` is one line for
 * `reelreader weights`; `check(values, where)`, if given, throws on values the
 * kinds alone allow but the read cannot use.
 */
export function defineWeights(name, defaults, about = '', check = null) {
  if (!/^[a-z][A-Za-z0-9]*$/.test(name)) throw new Error(`weights section "${name}" is not camelCase`);
  if (!isObj(defaults)) throw new Error(`weights section "${name}": defaults must be an object`);
  // The same module loaded twice (a test's `?q` cache-buster beside the plain
  // import, as ChromaGlass's mutant check does with watchcard.mjs) runs its
  // defineWeights twice with the same defaults. That is one section, not two:
  // the second gets a getter on the first's. Different defaults under a name
  // already taken are two reads claiming one name, and stay an error.
  const had = SECTIONS.get(name);
  if (had && (JSON.stringify(had.defaults) !== JSON.stringify(defaults) || had.about !== about)) throw new Error(`weights section "${name}" is defined twice`);
  if (!had) SECTIONS.set(name, { defaults: deepFreeze(defaults), about, check });
  const get = () => weightsFor(name);
  get.defaults = SECTIONS.get(name).defaults;
  get.section = name;
  return get;
}

/** Merge `over` onto `base` by the rules above; `where` names the path for errors. */
export function mergeWeights(base, over, where) {
  if (!isObj(over)) throw new Error(`${where} should be an object of keys, got ${JSON.stringify(over)}`);
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const at = `${where}.${k}`;
    if (!(k in base)) throw new Error(`${at} is not a weight (known: ${Object.keys(base).join(', ')})`);
    const d = base[k];
    if (isObj(d)) out[k] = mergeWeights(d, v, at);
    else if (Array.isArray(d)) {
      if (!Array.isArray(v)) throw new Error(`${at} should be a list, got ${JSON.stringify(v)}`);
      const kind = d.length ? typeof d[0] : null;
      if (kind && v.some(x => typeof x !== kind || (kind === 'number' && !Number.isFinite(x)))) throw new Error(`${at} should be a list of ${kind}s, got ${JSON.stringify(v)}`);
      out[k] = v.slice();
    } else if (d === null) {
      // No default (a band no real show has): a number, a list of numbers, or still none.
      const num = x => typeof x === 'number' && Number.isFinite(x);
      if (!(v === null || num(v) || (Array.isArray(v) && v.every(num)))) throw new Error(`${at} should be a number, a list of numbers or null, got ${JSON.stringify(v)}`);
      out[k] = Array.isArray(v) ? v.slice() : v;
    } else if (typeof d === 'number') {
      if (!(typeof v === 'number' && Number.isFinite(v))) throw new Error(`${at} should be a number, got ${JSON.stringify(v)}`);
      out[k] = v;
    } else if (typeof v !== typeof d) throw new Error(`${at} should be a ${typeof d}, got ${JSON.stringify(v)}`);
    else out[k] = v;
  }
  return out;
}

/** The overrides in force: the config's `weights`, then a program's own. */
function sources() {
  const cfg = loadConfig();
  return { cfg, list: [cfg.weights ? [cfg.weights, cfg.file] : null, direct ? [direct, 'useWeights'] : null].filter(Boolean) };
}

/** One section's weights, defaults merged with every override in force. */
export function weightsFor(name) {
  const sec = SECTIONS.get(name);
  if (!sec) throw new Error(`no weights section "${name}"`);
  const { cfg, list } = sources();
  const hit = cache.get(name);
  if (hit && hit.cfg === cfg && hit.direct === direct) return hit.value;
  let value = sec.defaults;
  let from = null;
  for (const [w, file] of list) if (w[name] !== undefined) { value = mergeWeights(value, w[name], `weights.${name} (${file})`); from = file; }
  // A section's own rule beyond kinds (the hook's weights must not all be 0), on overrides only.
  if (from && sec.check) sec.check(value, `weights.${name} (${from})`);
  value = deepFreeze(value);
  cache.set(name, { cfg, direct, value });
  return value;
}

/** Whether a section is registered (its module loaded): for a read that borrows another's rule. */
export const hasWeights = name => SECTIONS.has(name);

/** A program's own weights, `{ section: { key: value } }`, over the config's; null clears them. */
export function useWeights(w) {
  if (w != null && !isObj(w)) throw new Error('useWeights wants an object of sections');
  direct = w ?? null;
  cache.clear();
  return direct;
}

/** Import every weighted module, so every section is registered; returns the sections. */
export async function allWeights() {
  for (const m of WEIGHTED) await import(m);
  return SECTIONS;
}

/**
 * Check every override in force against the registered sections and return
 * each change from the defaults as { path, default, value }, sorted by path.
 * An unknown section, key or kind throws here, at the start of a run, not
 * halfway through when the read that uses it comes up.
 */
export async function checkWeights() {
  await allWeights();
  const { list } = sources();
  const changed = new Map();
  for (const [w, file] of list) {
    if (!isObj(w)) throw new Error(`weights (${file}) should be an object of sections`);
    for (const name of Object.keys(w)) {
      if (!SECTIONS.has(name)) throw new Error(`weights.${name} (${file}) is not a section (known: ${[...SECTIONS.keys()].sort().join(', ')})`);
    }
  }
  for (const name of [...SECTIONS.keys()].sort()) diff(SECTIONS.get(name).defaults, weightsFor(name), name, changed);
  return [...changed.values()];
}

function diff(d, v, at, out) {
  if (isObj(d)) { for (const k of Object.keys(d)) diff(d[k], v[k], `${at}.${k}`, out); return; }
  if (JSON.stringify(d) !== JSON.stringify(v)) out.set(at, { path: at, default: d, value: v });
}

/** Every section's defaults as one config block: what `reelreader weights` prints. */
export async function defaultWeights() {
  const secs = await allWeights();
  return Object.fromEntries([...secs.keys()].sort().map(k => [k, secs.get(k).defaults]));
}

/**
 * `reelreader weights [--config <file>] [--about]`: print every section as a
 * config block, the defaults, or with `--config` the values that config puts
 * in force (a quick way to check a company's file does what it meant);
 * `--about` prints one line per section instead.
 */
export async function command(args = []) {
  const i = args.indexOf('--config');
  try {
    if (i >= 0) { const { useConfig } = await import('./watchconfig.mjs'); useConfig(args[i + 1]); }
    const secs = await allWeights();
    if (args.includes('--about')) {
      for (const k of [...secs.keys()].sort()) console.log(`${k.padEnd(Math.max(...[...secs.keys()].map(x => x.length)))} ${secs.get(k).about}`);
      return 0;
    }
    if (i >= 0) {
      const changed = await checkWeights();
      console.error(changed.length ? `${changed.length} changed: ${changed.map(c => c.path).join(', ')}` : 'no weight changed from the defaults');
      console.log(JSON.stringify({ weights: Object.fromEntries([...secs.keys()].sort().map(k => [k, weightsFor(k)])) }, null, 2));
    } else console.log(JSON.stringify({ weights: await defaultWeights() }, null, 2));
    return 0;
  } catch (e) { console.error(e.message); return 2; }
}
