/**
 * The script's arc, read from a subtitle file (scripts/watch.mjs, PLAN R-210).
 *
 * What was asked: a user's review of 0.3.9 (December 2026, the 0.4.0 brief's
 * item 6) found that with captions beside a clip (`--subs`, or an .srt or
 * .vtt found next to it) reelreader put the words into the story brief and
 * measured nothing about them. Whether a script moves on to new ideas or goes
 * round in filler, whether it opens on housekeeping ("welcome back, don't
 * forget to subscribe") or on the subject, and whether its end comes back to
 * what its start set up, are all in the words, and the words cost nothing to
 * read once the file is there: no model, no decode, no dependency. This
 * module is that read, design.json `subtitles.arc`, plain JavaScript over the
 * cues watchstory.mjs's parseSubtitles already makes.
 *
 * The whole file, not the watched span. Every other read covers the span the
 * run watched (`--from`/`--to`), because decoding pictures is what costs. A
 * transcript costs nothing, and the brief's case for this read is the long
 * video watched for its first two minutes only: the arc of a 20-minute talk
 * is in its last quarter as much as its first. So the arc reads every cue,
 * words a minute are over the file's whole duration (the header's, or the
 * last cue's end when the header has none), and `durationSec` says which
 * length was used.
 *
 * Which words. A caption file carries more than speech: sound descriptions
 * in brackets, parentheses or asterisks ("[music]", "(laughs)", "*Bell
 * rings*"), music notes, speaker names in capitals before a colon ("JOHN:"),
 * dialogue dashes. Those go before counting. A word is a run of letters or
 * digits with an apostrophe inside allowed ("don't", "Thom's"), lower-cased,
 * in any script (\p{L}), so the counts mean the same in French. The arc's
 * "content words" are words of three letters or more that are not on the
 * STOP list of English function words (the, and, you, have, ...), with a
 * possessive "'s" and a plain plural "s" taken off, so "robots" in the last
 * quarter is a callback to "robot" in the first. A transcript in another
 * language keeps its counts (words, type-token ratios) but its content-word
 * rates will include that language's function words, and the word lists
 * below are English: their rates read 0.
 *
 * Whisper's loop. A speech-to-text transcript over a stretch with no speech
 * often repeats one line (the Tears of Steel sample's first try: "I heard
 * you." eleven times over 51 s with nobody speaking, PLAN R-191). Counted as
 * it is, that is a script stuck in the same five words, which it is not. A
 * run of REPEAT_RUN (3) or more cues with the same words in a row keeps its
 * first cue; `droppedRepeats` says how many went, so a reader knows the file
 * needed it.
 *
 * That took the loop out of the counts and left it in the story brief, where
 * it reads as dialogue. transcriptDoubts says where the file itself looks
 * wrong, for the brief, the summary and design.json `subtitles.doubts`.
 *
 * Quarters by words, not by time. A type-token ratio (distinct words over
 * words) falls as the sample grows: 100 words of anything have a higher one
 * than 400 words of the same speaker. Quarters of equal time would compare a
 * slow intro's 60 words with a fast middle's 300 and call the intro richer.
 * Quarters of equal word count make the four ratios comparable with each
 * other, which is what the arc is about; `quarterStartSec` says where in
 * time each quarter begins (a word's time is spread evenly over its cue), so
 * a slow start still shows, as a long first quarter.
 *
 * The measures, all additive and all null when there are under MIN_WORDS
 * (40) words, where a quarter of ten words says nothing:
 *   totalWpm            words a minute over the duration.
 *   q1Ttr..q4Ttr        each quarter's type-token ratio, over all words.
 *   midVsEarlyTtrRatio  q2Ttr / q1Ttr.
 *   lateVsEarlyTtrRatio the mean of q3Ttr and q4Ttr / q1Ttr. The mean of
 *                       the two, not the ratio of Q3 and Q4 run together,
 *                       which is twice the words and would read lower for
 *                       that alone.
 *   q2NewVocabRate      the share of Q2's distinct content words not in Q1:
 *                       how much the second quarter brings in.
 *   lateNewVocabRate    the same for Q3 and Q4 together, against Q1 only
 *                       (the brief's definition): a late section that only
 *                       repeats the middle still reads new here.
 *   q1Q4CallbackRate    the share of Q1's distinct content words that Q4
 *                       uses again: an ending that comes back to its setup.
 *   signpostRatePer1k   structural turns ("first,", "next,", "step 2",
 *                       "in summary", "the takeaway", "finally") per 1000
 *                       words. The ordinals and "next", "then", "finally"
 *                       count only at the start of a sentence or a cue, so
 *                       "the first time" in a story is not one.
 *   fillerRatePer1k     "um", "uh", "basically", "literally", "actually",
 *                       "you know" and "I mean" after a comma or before a
 *                       comma or a stop ("You know what?" is not filler),
 *                       "kind of" and "sort of" not after "a", "the", "what"
 *                       ... ("a kind of tree" is not filler), per 1000 words.
 *                       Edited captions often leave fillers out; this reads
 *                       what the file says, and a low rate from a cleaned
 *                       transcript is not the speaker's.
 *   introFluffHits      housekeeping phrases ("welcome back", "subscribe",
 *                       "sponsor", "link in the description", "before we
 *                       get started") in the first INTRO_SHARE (15%) of the
 *                       words; `introFluff` lists the ones found.
 * Also `words`, `cues`, `firstWordSec` (when the first word is said: a long
 * silent opening is a slow intro too) and `wordsPerQuarter`.
 *
 * Where it was checked: scripts/watchscripttest.mjs, on made scripts with a
 * known arc (one that keeps bringing in new words against one that circles
 * the same ten, a housekeeping intro, a filler-heavy one), on the parser's
 * edge cases, and on the Tears of Steel transcript (Blender Foundation,
 * CC-BY 3.0; whisper.cpp's, from the omnibrains.org sample, PLAN R-193)
 * with its loop, end to end through watchVideo on a made clip.
 */

import { defineWeights } from './watchweights.mjs';

/** The bars: shares and counts a fit could move. Word lists are below, as constants (watchweights.mjs: lists change what a measure means). */
export const scriptWeights = defineWeights('script', { minWords: 40, introShare: 0.15, repeatRun: 3, heldSec: 15, heldWordsPerSec: 1 },
  'the script arc read from subtitles: the fewest words for quarters, the intro share, a repeated-line run, a line held too long');

/** English function words left out of the content-word sets (new vocabulary, callbacks). */
export const STOP = new Set(`the and you that was for are with his her they this have from one had not but what all were when there can
an your which their said will each about how out them then she many some would other into has more him two like time see way could
people than first been who its now find long down day did get come made may part over new sound take only little work know place year
live back give most very after thing our just name good sentence man think say great where help through much before line right too
mean old any same tell boy follow came want show also around form three small set put end does another well large must big even such
because turn here why ask went men read need land different home move try kind hand picture again change off play spell air away animal
house point page letter mother answer found study still learn should world high every near add food between own below country plant
last school father keep tree never start city earth eye light thought head under story saw left don't few while along might close
something seem next hard open example begin life always those both paper together got group often run important until children side
feet car mile night walk white sea began grow took river four carry state once book hear stop without second later miss idea enough
eat face watch far really almost let above girl sometimes mountain cut young talk soon list song being leave family it's i'm you're
we're they're that's there's what's let's can't won't didn't doesn't isn't aren't wasn't weren't i've you've we've i'll you'll
we'll he's she's i'd you'd yeah okay yes gonna wanna gotta going oh hey uh um hmm these doing done goes gone yet ever lot lots
maybe sure anything everything nothing someone everyone anyone thing things stuff actually basically literally really just quite
whatever whether either neither nor upon onto via per though although unless since till within during against among toward
towards across behind beyond besides`.split(/\s+/).filter(Boolean));

/** Structural turns anywhere in the words. */
const SIGNPOST_ANY = /\b(?:step (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)|part (?:\d+|one|two|three|four|five)|first of all|last but not least|the (?:first|next|last|final) (?:thing|step|point|reason|tip)|(?:the |a |one |my )?(?:key )?takeaways?|key point|in summary|to summari[sz]e|to sum (?:it )?up|in conclusion|to conclude|to recap|let's recap|moving on|let's move on|next up|the bottom line|on the other hand|that brings us to)\b/g;
/** Ordinals and sequence words that are a signpost only where a sentence starts ("First, ...", "Finally ..."), not inside one ("the first time"). */
const SIGNPOST_START = /(?:^|[.!?:;]\s+|\n)(?:(?:firstly|secondly|thirdly|lastly|finally)\b|(?:first|second|third|fourth|next)(?=,))/g;
/** Fillers. "you know" and "I mean" only after a comma or before a comma or a stop ("You know what?" is a question, not filler); "kind of"/"sort of" not after an article or a determiner. */
const FILLER_WORD = /\b(?:um+|uh+|uhm+|erm+|er|hmm+|mm+|basically|literally|actually)\b/g;
const FILLER_PHRASE = /(?:,\s*(?:you know|i mean)\b|\b(?:you know|i mean)(?=\s*[,.!?\n]|\s*$))/g;
const FILLER_HEDGE = /(?<!\b(?:a|the|what|this|that|any|some|every|one|which|no|same|other|each|right|wrong|my|your|our|their|his|her|its)\s)\b(?:kind of|sort of|kinda|sorta)\b/g;
/** Housekeeping at the start: greetings to the channel, calls to subscribe, sponsors, links, "before we start". */
const INTRO_FLUFF = /\b(?:welcome back|welcome to (?:the|my|our|this) (?:channel|video|show|podcast|stream)|hey (?:guys|everyone|everybody)|hi (?:guys|everyone|everybody)|hello (?:guys|everyone|everybody)|what's up (?:guys|everyone|everybody)|like and subscribe|subscribe|subscribed|subscribing|hit the bell|(?:notification|the) bell|bell icon|smash that|sponsor(?:ed|s)?|today's sponsor|brought to you by|patreon|links? in the description|description below|down below|before we (?:get started|start|begin|dive in|jump in|get into it)|don't forget to|make sure (?:to|you) (?:like|subscribe|hit))\b/g;

const r3 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const r1 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);

/** A cue's spoken words as text: sound descriptions, music notes, speaker labels and dialogue dashes taken out, apostrophes made straight. */
export function spokenText(text) {
  return String(text ?? '')
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫♬]+/g, ' ')
    .replace(/(^|[\n.!?]\s*|-\s*)[A-Z][A-Z0-9 .'-]{0,24}:\s/g, '$1')
    .replace(/(^|\s)-+\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The words of spoken text, lower-cased: letters or digits, an apostrophe inside allowed. */
export function wordsOf(text) {
  return String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];
}

/** A content word's key ("robots" -> "robot", "thom's" -> "thom"), or null for a function word, a short word or a number. */
export function contentKey(w) {
  if (w.length < 3 || STOP.has(w) || /^\p{N}+$/u.test(w)) return null;
  let k = w.replace(/'s$/, '');
  if (k.length > 4 && k.endsWith('s') && !/(?:ss|us|is)$/.test(k)) k = k.slice(0, -1);
  return k.length >= 3 && !STOP.has(k) ? k : null;
}

/** Cues with a run of `run` or more identical lines in a row kept to the run's first. */
export function dropRepeats(cues, run) {
  const out = [];
  let dropped = 0;
  for (let i = 0; i < cues.length;) {
    const key = wordsOf(spokenText(cues[i].text)).join(' ');
    let j = i + 1;
    while (j < cues.length && key && wordsOf(spokenText(cues[j].text)).join(' ') === key) j++;
    if (key && j - i >= run) { out.push(cues[i]); dropped += j - i - 1; } else for (let k = i; k < j; k++) out.push(cues[k]);
    i = j;
  }
  return { cues: out, dropped };
}

/**
 * Where a transcript is probably not what was said (PLAN R-191): the two
 * marks speech-to-text leaves over music or silence.
 *
 *   loop   the same words in `repeatRun` (3) or more cues in a row.
 *   held   one line up for longer than `heldSec` (15 s) at under
 *          `heldWordsPerSec` (1) words a second. Speech runs at two to three,
 *          so "Okay." across 28 s was not said across 28 s. The pace is asked
 *          as well as the length because a file cut by paragraph has honest
 *          cues of half a minute, full of words.
 *
 * Cues with no spoken words ("[music]") claim nothing and are passed over. A
 * chorus can be a true loop, so every reader is told "may", never "is".
 * Returns [{ kind, from, to, text, times }] in file order; nothing is removed.
 * On Tears of Steel's first transcript: "I heard you." 11 times, 2:27 to 3:18,
 * and six more; on its corrected one, two short lines held 30 and 28 s, which
 * the correction had missed.
 */
export function transcriptDoubts(cues, w = scriptWeights()) {
  const all = (cues ?? []).filter(c => c && Number.isFinite(c.from) && Number.isFinite(c.to));
  const said = all.map(c => wordsOf(spokenText(c.text))), run = Math.max(2, w.repeatRun), out = [];
  for (let i = 0, j; i < all.length; i = j) {
    const key = said[i].join(' ');
    for (j = i + 1; key && j < all.length && said[j].join(' ') === key; j++);
    if (key && j - i >= run) { out.push({ kind: 'loop', from: all[i].from, to: all[j - 1].to, text: all[i].text, times: j - i }); continue; }
    for (let k = i; k < j; k++) {
      const len = all[k].to - all[k].from;
      if (said[k].length && len > w.heldSec && said[k].length < w.heldWordsPerSec * len) out.push({ kind: 'held', from: all[k].from, to: all[k].to, text: all[k].text, times: 1 });
    }
  }
  return out;
}

/** What a doubt is, in words: `the same line 15 times in a row`, `one line held 28 s`. */
export const doubtWords = d => (d.kind === 'loop' ? `the same line ${d.times} times in a row` : `one line held ${Math.round(d.to - d.from)} s`);

const count = (re, s) => (s.match(re) ?? []).length;
const ttr = ws => (ws.length ? new Set(ws).size / ws.length : null);
const keys = ws => new Set(ws.map(contentKey).filter(Boolean));
const newShare = (later, early) => (later.size ? [...later].filter(k => !early.has(k)).length / later.size : null);

/**
 * The arc of a script from its cues ([{ from, to, text }], seconds), over
 * `duration` seconds (the file's; the last cue's end when not given).
 * `weights` defaults to the config's `weights.script`.
 */
export function scriptArc(cues, { duration = null, weights = scriptWeights() } = {}) {
  const all = (cues ?? []).filter(c => c && Number.isFinite(c.from) && Number.isFinite(c.to));
  const { cues: kept, dropped } = dropRepeats(all, Math.max(2, weights.repeatRun));
  // Each word with its time, spread evenly over its cue; the cue's cleaned
  // text kept, lower-cased, one line a cue, for the patterns that need
  // punctuation (a sentence start, a comma beside "you know").
  const words = [], times = [], lines = [];
  for (const c of kept) {
    const t = spokenText(c.text);
    const ws = wordsOf(t);
    if (!ws.length) continue;
    lines.push(t.toLowerCase());
    ws.forEach((w, i) => { words.push(w); times.push(c.from + (c.to - c.from) * (i / ws.length)); });
  }
  const end = all.length ? Math.max(...all.map(c => c.to)) : 0;
  const dur = Number.isFinite(duration) && duration > 0 ? Math.max(duration, 0) : end;
  const n = words.length;
  const text = lines.join('\n');
  const per1k = k => (n ? r1((k * 1000) / n) : null);
  const base = {
    cues: kept.length, words: n, droppedRepeats: dropped, durationSec: r1(dur),
    firstWordSec: n ? r1(times[0]) : null,
    totalWpm: n && dur > 0 ? r1(n / (dur / 60)) : null,
    signpostRatePer1k: per1k(count(SIGNPOST_ANY, text) + count(SIGNPOST_START, text)),
    fillerRatePer1k: per1k(count(FILLER_WORD, text) + count(FILLER_PHRASE, text) + count(FILLER_HEDGE, text)),
  };
  // The intro's words, by index, joined plain: the phrases need no punctuation.
  const introN = Math.max(1, Math.ceil(n * weights.introShare));
  const intro = words.slice(0, introN).join(' ');
  const fluff = n ? intro.match(INTRO_FLUFF) ?? [] : [];
  base.introFluffHits = n ? fluff.length : null;
  base.introFluff = [...new Set(fluff)];
  if (n < weights.minWords) {
    return { ...base, q1Ttr: null, q2Ttr: null, q3Ttr: null, q4Ttr: null, midVsEarlyTtrRatio: null, lateVsEarlyTtrRatio: null,
      q2NewVocabRate: null, lateNewVocabRate: null, q1Q4CallbackRate: null, wordsPerQuarter: null, quarterStartSec: null,
      note: n ? `${n} words, under ${weights.minWords}: too few for quarters` : 'no spoken words' };
  }
  const cut = [0, 1, 2, 3, 4].map(i => Math.floor((i * n) / 4));
  const q = [0, 1, 2, 3].map(i => words.slice(cut[i], cut[i + 1]));
  const t = q.map(ttr);
  const [k1, k2, k3, k4] = q.map(keys);
  const late = new Set([...k3, ...k4]);
  const callback = k1.size ? [...k1].filter(k => k4.has(k)).length / k1.size : null;
  return {
    ...base,
    q1Ttr: r3(t[0]), q2Ttr: r3(t[1]), q3Ttr: r3(t[2]), q4Ttr: r3(t[3]),
    midVsEarlyTtrRatio: r3(t[1] / t[0]),
    lateVsEarlyTtrRatio: r3((t[2] + t[3]) / 2 / t[0]),
    q2NewVocabRate: r3(newShare(k2, k1)),
    lateNewVocabRate: r3(newShare(late, k1)),
    q1Q4CallbackRate: r3(callback),
    wordsPerQuarter: q.map(x => x.length),
    quarterStartSec: [0, 1, 2, 3].map(i => r1(times[cut[i]])),
  };
}

/** design.json's `subtitles`: where the words came from, and the arc. */
export function subtitlesRead(subs, { duration = null } = {}) {
  if (!subs?.cues) return null;
  const doubts = transcriptDoubts(subs.cues);
  return { source: subs.source ?? null, arc: scriptArc(subs.cues, { duration }), ...(doubts.length ? { doubts } : {}) };
}

const pct = x => (x == null ? '–' : `${Math.round(x * 100)}%`);

/** The summary's line for the script arc; none without subtitles. */
export function scriptLines(sub) {
  const a = sub?.arc;
  if (!a) return [];
  const at = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const ds = sub.doubts ?? [];
  const doubt = ds.length ? [`- the transcript may be wrong at ${ds.slice(0, 6).map(d => `${at(d.from)} to ${at(d.to)} (${doubtWords(d)})`).join(', ')}${ds.length > 6 ? `, and ${ds.length - 6} more` : ''}: speech-to-text does this over music or silence`] : [];
  if (!a.words) return [`- script (${sub.source ?? 'subtitles'}): no spoken words in the file`, ...doubt];
  const rep = a.droppedRepeats ? `; ${a.droppedRepeats} repeated lines left out (a transcript's loop?)` : '';
  const fluff = a.introFluffHits ? `intro housekeeping: ${a.introFluff.map(f => `"${f}"`).join(', ')}` : 'no intro housekeeping';
  if (a.q1Ttr == null) return [`- script (${sub.source ?? 'subtitles'}): ${a.words} words, ${a.totalWpm ?? '–'} a minute, too few for an arc; ${fluff}${rep}`, ...doubt];
  return [`- script (${sub.source ?? 'subtitles'}): ${a.words} words, ${a.totalWpm} a minute, first word at ${a.firstWordSec} s; new words in Q2 ${pct(a.q2NewVocabRate)}, in Q3-Q4 ${pct(a.lateNewVocabRate)}; Q1's words back in Q4 ${pct(a.q1Q4CallbackRate)}; variety Q1-Q4 ${[a.q1Ttr, a.q2Ttr, a.q3Ttr, a.q4Ttr].map(x => x.toFixed(2)).join(' ')}; signposts ${a.signpostRatePer1k}, fillers ${a.fillerRatePer1k} per 1000 words; ${fluff}${rep}`, ...doubt];
}
