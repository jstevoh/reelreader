/**
 * Known answers for the script-arc read (scripts/watchscript.mjs, R-210).
 *
 *   (a) the words: sound descriptions, music notes, speaker labels and
 *       dialogue dashes are not words; "don't" is one word; letters in any
 *       script count.
 *   (b) content words: function words, short words and numbers are not;
 *       "robots" is "robot", "Thom's" is "thom", "class" stays "class".
 *   (c) a transcript's loop: eleven identical lines in a row keep one, two
 *       in a row keep both.
 *   (d) made scripts of 400 words with a known arc:
 *         fresh    each quarter its own 100 distinct words: every ratio 1,
 *                  new words in Q2 and late 100%, no callback;
 *         circle   the same ten words throughout: variety 0.1 in every
 *                  quarter, no new words, every Q1 word back in Q4;
 *         bookend  fresh, but Q4 says Q1's words again: callback 100%,
 *                  late new words 50% (Q3's are new, Q4's are not).
 *   (e) words a minute: 400 words over 160 s is 150; with no duration the
 *       last cue's end is used; the first word's time is the first cue's.
 *   (f) signposts: "First," "Next," "step 2" and "in summary" are four;
 *       "the first time" and "next door" are none.
 *   (g) fillers: "Um," ", I mean," "kind of big" and ", you know." are
 *       four; "You know what?" and "a kind of tree" are none.
 *   (h) intro housekeeping: three phrases in the first 15% are counted and
 *       named; the same phrases at the end are not.
 *   (i) under 40 words: counts, no quarters, a note saying why.
 *   (j) the config's `weights.script` moves the intro share.
 *   (k) the Tears of Steel transcript (CC-BY 3.0, scripts/testdata/script):
 *       340 words over 588 s; a story that keeps moving on (Q2 new words
 *       over 80%, Q1's words back in Q4 under 15%), no signposts and no
 *       housekeeping. Its loop file: the loop's lines dropped, and with
 *       them Q2's variety comes back to within half its gap to the clean
 *       transcript's.
 *   (m) where the file looks wrong (R-191): the real loop at its time and
 *       length, the lines held half a minute in the corrected file, and not a
 *       paragraph, a sound note or a line said twice;
 *   (l) end to end through watchVideo on a made 3 s clip with an .srt beside
 *       it: design.json `subtitles.arc` and the summary's "script" line;
 *       without one, no `subtitles` key at all (outputs byte for byte as
 *       before).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spokenText, wordsOf, contentKey, dropRepeats, scriptArc, transcriptDoubts, subtitlesRead, scriptLines, scriptWeights } from './watchscript.mjs';
import { parseSubtitles } from './watchstory.mjs';
import { useWeights } from './watchweights.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let failed = 0, total = 0;
const check = (name, ok, got = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== '' ? `  (${got})` : ''}`); };
const near = (a, b, tol = 0.001) => a != null && Math.abs(a - b) <= tol;

// (a) the words
const said = spokenText('JOHN: [music] I don’t know. (laughs) *Bell rings* ♪ la ♪\n- Café au lait?');
check('(a) descriptions, notes, labels and dashes are not words', JSON.stringify(wordsOf(said)) === JSON.stringify(['i', "don't", 'know', 'la', 'café', 'au', 'lait']), JSON.stringify(wordsOf(said)));

// (b) content words
check('(b) content keys', contentKey('robots') === 'robot' && contentKey("thom's") === 'thom' && contentKey('class') === 'class' && contentKey('the') === null && contentKey('42') === null && contentKey('go') === null,
  ['robots', "thom's", 'class', 'the', '42', 'go'].map(contentKey).join(','));

// (c) a loop
const cue = (from, text, len = 2) => ({ from, to: from + len, text });
const loop = dropRepeats([cue(0, 'Hello there.'), ...Array.from({ length: 11 }, (_, i) => cue(2 + i * 2, 'I heard you.')), cue(30, 'Go!'), cue(32, 'Go!'), cue(34, 'Fine.')], 3);
check('(c) eleven in a row keep one, two in a row keep both', loop.dropped === 10 && loop.cues.length === 5, `${loop.dropped} dropped, ${loop.cues.length} kept`);

// (d) made scripts. Made-up words of consonant-vowel pairs ending in q: never a plural, never a function word.
const C = 'bdfgklmnprtvz', V = 'aeiou';
const word = i => { let s = ''; let x = i + 200; do { s += C[x % C.length] + V[Math.floor(x / C.length) % V.length]; x = Math.floor(x / (C.length * V.length)); } while (x > 0); return s + 'q'; };
const vocab = (from, n) => Array.from({ length: n }, (_, i) => word(from + i));
// 400 words as 40 cues of ten words, 4 s each.
const script = ws => Array.from({ length: ws.length / 10 }, (_, i) => cue(i * 4, ws.slice(i * 10, i * 10 + 10).join(' ') + '.', 4));
const W = { ...scriptWeights.defaults };
const fresh = scriptArc(script(vocab(0, 400)), { weights: W });
check('(d) fresh: every quarter its own words', fresh.q1Ttr === 1 && fresh.q4Ttr === 1 && fresh.midVsEarlyTtrRatio === 1 && fresh.lateVsEarlyTtrRatio === 1 && fresh.q2NewVocabRate === 1 && fresh.lateNewVocabRate === 1 && fresh.q1Q4CallbackRate === 0,
  JSON.stringify([fresh.q1Ttr, fresh.q2NewVocabRate, fresh.lateNewVocabRate, fresh.q1Q4CallbackRate]));
check('(d) quarters of equal words, with their start times', JSON.stringify(fresh.wordsPerQuarter) === '[100,100,100,100]' && JSON.stringify(fresh.quarterStartSec) === '[0,40,80,120]', `${fresh.wordsPerQuarter} at ${fresh.quarterStartSec}`);
const ten = vocab(0, 10);
const circle = scriptArc(script(Array.from({ length: 400 }, (_, i) => ten[i % 10])), { weights: { ...W, repeatRun: 1000 } });
check('(d) circle: the same ten words', circle.q1Ttr === 0.1 && circle.q4Ttr === 0.1 && circle.q2NewVocabRate === 0 && circle.lateNewVocabRate === 0 && circle.q1Q4CallbackRate === 1,
  JSON.stringify([circle.q1Ttr, circle.q2NewVocabRate, circle.lateNewVocabRate, circle.q1Q4CallbackRate]));
const book = scriptArc(script([...vocab(0, 300), ...vocab(0, 100)]), { weights: W });
check('(d) bookend: the end comes back to the start', book.q1Q4CallbackRate === 1 && book.q2NewVocabRate === 1 && book.lateNewVocabRate === 0.5, JSON.stringify([book.q1Q4CallbackRate, book.q2NewVocabRate, book.lateNewVocabRate]));

// (e) words a minute
check('(e) 400 words over the 160 s the cues end at', fresh.totalWpm === 150 && fresh.durationSec === 160 && fresh.firstWordSec === 0, `${fresh.totalWpm} wpm over ${fresh.durationSec} s`);
const late = scriptArc(script(vocab(0, 400)).map(c => ({ ...c, from: c.from + 40, to: c.to + 40 })), { duration: 240, weights: W });
check('(e) over the file\'s duration when given; the first word late', late.totalWpm === 100 && late.firstWordSec === 40, `${late.totalWpm} wpm, first word at ${late.firstWordSec}`);

// (f), (g), (h) on a 400-word made script with lines put in.
const pad = n => vocab(1000, n).join(' ') + '.';
const withLines = (lines, at = 'start') => {
  const body = script(vocab(2000, 360));
  const put = lines.map((t, i) => cue(0, t, 1));
  return at === 'start' ? [...put.map((c, i) => ({ ...c, from: i, to: i + 1 })), ...body.map(c => ({ ...c, from: c.from + 10, to: c.to + 10 }))]
    : [...body, ...put.map((c, i) => ({ ...c, from: 200 + i, to: 201 + i }))];
};
const sign = scriptArc(withLines(['First, we look at it.', 'Next, the parts.', 'Then step 2 of the plan.', 'In summary, it works.', 'The first time was next door.']), { weights: W });
const nSign = Math.round(sign.signpostRatePer1k * sign.words / 1000);
check('(f) four signposts, none inside a sentence', nSign === 4, `${nSign} in ${sign.words} words, ${sign.signpostRatePer1k} per 1000`);
const fill = scriptArc(withLines(['Um, so, I mean, it is kind of big.', 'You know what? It is a kind of tree, you know.']), { weights: W });
const nFill = Math.round(fill.fillerRatePer1k * fill.words / 1000);
check('(g) four fillers, none in a question or after "a"', nFill === 4, `${nFill} in ${fill.words} words`);
const fluffLines = ['Hey guys, welcome back to the channel.', 'Do not forget to subscribe.', 'This video is brought to you by our friends.'];
const intro = scriptArc(withLines(fluffLines), { weights: W });
const outro = scriptArc(withLines(fluffLines, 'end'), { weights: W });
check('(h) housekeeping in the first 15% counted and named', intro.introFluffHits === 4 && JSON.stringify(intro.introFluff) === JSON.stringify(['hey guys', 'welcome back', 'subscribe', 'brought to you by']), `${intro.introFluffHits} ${JSON.stringify(intro.introFluff)}`);
check('(h) the same phrases at the end are not', outro.introFluffHits === 0, `${outro.introFluffHits}`);

// (i) too few words
const few = scriptArc([cue(0, 'Hello there, how are you today?')], { weights: W });
check('(i) under 40 words: counts, no quarters, a note', few.words === 6 && few.q1Ttr === null && few.q1Q4CallbackRate === null && /too few/.test(few.note) && few.totalWpm === 180, JSON.stringify(few));
check('(i) no subtitles, no read and no line', subtitlesRead(null) === null && scriptLines(null).length === 0);

// (j) the config's weights
useWeights({ script: { introShare: 0.01 } });
const tight = scriptArc(withLines(fluffLines));
useWeights(null);
const loose = scriptArc(withLines(fluffLines));
check('(j) weights.script.introShare moves the intro (1% is four words: "hey guys welcome back")', tight.introFluffHits === 2 && loose.introFluffHits === 4, `${tight.introFluffHits} at 1%, ${loose.introFluffHits} at 15%`);

// (k) a real transcript
const tos = parseSubtitles(fs.readFileSync(path.join(here, 'testdata/script/tears-of-steel.srt'), 'utf8'));
const real = subtitlesRead({ source: 'tears-of-steel.srt', cues: tos }, { duration: 588 });
const a = real.arc;
check('(k) Tears of Steel: 340 words, 34.7 a minute', a.words === 340 && a.totalWpm === 34.7 && a.droppedRepeats === 0, `${a.words} words, ${a.totalWpm} wpm, ${a.droppedRepeats} dropped`);
check('(k) a story that moves on and does not circle back', a.q2NewVocabRate > 0.8 && a.lateNewVocabRate > 0.7 && a.q1Q4CallbackRate < 0.15, JSON.stringify([a.q2NewVocabRate, a.lateNewVocabRate, a.q1Q4CallbackRate]));
check('(k) no signposts, no housekeeping in a film', a.signpostRatePer1k === 0 && a.introFluffHits === 0, `${a.signpostRatePer1k}, ${a.introFluffHits}`);
const line = scriptLines(real)[0] ?? '';
check('(k) the summary line', /^- script \(tears-of-steel\.srt\): 340 words, 34\.7 a minute/.test(line) && /no intro housekeeping/.test(line), line);
const loopCues = parseSubtitles(fs.readFileSync(path.join(here, 'testdata/script/tears-of-steel-loop.srt'), 'utf8'));
const dropped = scriptArc(loopCues, { duration: 588 });
const kept = scriptArc(loopCues, { duration: 588, weights: { ...W, repeatRun: 1000 } });
check('(k) the loop\'s lines dropped and said', dropped.droppedRepeats >= 10 && /repeated lines left out/.test(scriptLines({ source: 'x', arc: dropped })[0]), `${dropped.droppedRepeats} dropped`);
check('(k) without the loop Q2 reads like the clean transcript again', Math.abs(dropped.q2Ttr - a.q2Ttr) < Math.abs(kept.q2Ttr - a.q2Ttr) / 2, `clean ${a.q2Ttr}, loop kept ${kept.q2Ttr}, dropped ${dropped.q2Ttr}`);

// (m) where the file itself looks wrong (R-191)
const doubts = transcriptDoubts(loopCues), loopLine = scriptLines(subtitlesRead({ source: 'x', cues: loopCues }, { duration: 588 })).join('\n');
const loops = doubts.filter(d => d.kind === 'loop');
check('(m) "I heard you." 11 times, 2:27 to 3:18, is found; every dropped line is in some loop', loops.some(d => d.text === 'I heard you.' && d.times === 11 && Math.round(d.from) === 147 && Math.round(d.to) === 198) && loops.reduce((n, d) => n + d.times - 1, 0) === dropped.droppedRepeats, JSON.stringify(loops.map(d => [d.text, d.times])));
check('(m) the summary says where', /the transcript may be wrong at .*2:26 to 3:17 \(the same line 11 times in a row\)/.test(loopLine), loopLine.split('\n')[1]);
// The corrected file has no loop left, and two lines it still holds for half a minute.
check('(m) the corrected transcript: no loop, and the two short lines held 30 and 28 s', JSON.stringify((real.doubts ?? []).map(d => [d.kind, d.text, Math.round(d.to - d.from)])) === JSON.stringify([['held', 'Oh, my God.', 30], ['held', 'And action!', 28]]), JSON.stringify(real.doubts));
const D = (...cs) => transcriptDoubts(cs.map(([from, to, text]) => ({ from, to, text })), W).map(d => `${d.kind} ${d.from}-${d.to}`).join();
check('(m) "Okay." held 28 s is a doubt; held 8 s it is not', D([0, 28, 'Okay.']) === 'held 0-28' && D([0, 8, 'Okay.']) === '');
check('(m) a paragraph of 60 words over 28 s is not', D([0, 28, vocab(0, 60).join(' ')]) === '');
check('(m) a sound note held a minute, and a line said twice, are not', D([0, 60, '[music]'], [60, 62, 'No.'], [62, 64, 'No.']) === '');

// (l) end to end
const { watchVideo, findFfmpeg } = await import('./watch.mjs');
const ffmpeg = findFfmpeg();
if (!ffmpeg) check('(l) ffmpeg on PATH', false, 'no ffmpeg');
else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-script-'));
  const clip = path.join(dir, 'talk.mp4');
  const made = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=3', '-pix_fmt', 'yuv420p', clip]);
  check('(l) made the clip', made.status === 0, String(made.stderr ?? '').slice(0, 200));
  const out0 = path.join(dir, 'out0');
  await watchVideo(clip, { out: out0, quiet: true, faces: false, liquid: false, text: false, cadence: false, metricsOnly: true });
  const d0 = JSON.parse(fs.readFileSync(path.join(out0, 'design.json'), 'utf8'));
  check('(l) no subtitles, no key', !('subtitles' in d0));
  // The same 400 words as 40 cues inside the clip's 3 s, 70 ms each.
  const stamp = t => { const ms = Math.round(t * 1000); return `00:00:${String(Math.floor(ms / 1000)).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  fs.writeFileSync(path.join(dir, 'talk.srt'), script(vocab(0, 400)).map((c, i) => `${i + 1}\n${stamp(i * 0.07)} --> ${stamp(i * 0.07 + 0.07)}\n${c.text}\n`).join('\n'));
  const out1 = path.join(dir, 'out1');
  const r = await watchVideo(clip, { out: out1, quiet: true, faces: false, liquid: false, text: false, cadence: false, metricsOnly: true });
  const d1 = JSON.parse(fs.readFileSync(path.join(out1, 'design.json'), 'utf8'));
  const sum = fs.readFileSync(path.join(out1, 'summary.md'), 'utf8');
  check('(l) design.json subtitles.arc from the sidecar', d1.subtitles?.source === 'talk.srt' && d1.subtitles.arc.words === 400 && d1.subtitles.arc.q2NewVocabRate === 1 && r.subtitles?.arc?.words === 400, JSON.stringify(d1.subtitles?.arc ?? null).slice(0, 200));
  check('(l) over the clip\'s 3 s', d1.subtitles?.arc?.durationSec === 3 && d1.subtitles.arc.totalWpm === 8000, `${d1.subtitles?.arc?.durationSec} s, ${d1.subtitles?.arc?.totalWpm} wpm`);
  check('(l) the summary\'s script line', /^- script \(talk\.srt\): 400 words/m.test(sum), (sum.match(/^- script.*$/m) ?? ['none'])[0]);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${total - failed}/${total} script-arc checks passed`);
if (failed) process.exit(1);
