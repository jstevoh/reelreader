/**
 * Where each claim in the report comes from (PLAN R-79, the owner's pick,
 * 2026-11-29).
 *
 * A report says many kinds of thing in one voice. "Motion median 2.06" is a
 * count anyone can repeat on the same file. "Averagely colourful" is that
 * count placed in Hasler and Süsstrunk's published bands. "Best moment 0:08
 * to 0:20" is our own weighting of four counts (0.4 motion, 0.3 colour...),
 * chosen by hand and checked on made clips and a small test set. "Medium close-up" is what a
 * face detector trained on other people's photographs found. And the critique
 * is an AI agent's prose, held to the clip's times but not to the frames.
 * Read in one voice, the guesses borrow the counts' authority. ChromaGlass's
 * research page solved the same problem by tagging every figure as measured,
 * a paper's figure, a vendor's claim or its own guess; this is that idea for
 * reelreader's report. Every section of report.html opens with a line naming
 * the kinds of claim in it and what each rests on, with how far it can be
 * trusted where the run knows (the face detector's bar, the refit's agreement
 * on clips it did not see, the critique check's result), and the page ends
 * with a key.
 *
 * Six kinds, from firmest to softest:
 *
 *   measured   counted or computed from the pixels or the sound;
 *   published  a band, scale or term from a paper or book, applied to a measure;
 *   fitted     bands or weights fitted to clips people rated;
 *   model      the output of a trained model (YuNet for shot scale; TransNet V2 for cuts with --cuts transnet);
 *   rule       our rule of thumb: a threshold, weight or name we chose;
 *   agent      written by the AI agent running the skill.
 *
 * Why per section and not per line: a section is one read made one way (the
 * shot list is cut times plus, when there are faces, the detector's scale),
 * and the lines inside it are built by many functions across the package. A
 * label per line would have to be threaded through every one of them and
 * would drift from them; a label per section is declared here, in one table,
 * and `scripts/watchreporttest.mjs` (i) fails when a run's report has a
 * section this table does not label, so a new read cannot ship unlabelled.
 * Where a section mixes kinds (the read: a rule-made "read as", a rule-made
 * overall, a card graded against real shows or fitted to ratings), each part
 * gets its own phrase in the one line.
 */

import { MIN_SCORE } from './watchscale.mjs';

export const KINDS = {
  measured: { label: 'measured', means: 'Counted or computed from the clip\'s pixels or sound. The same file gives the same number on every run.' },
  published: { label: 'published', means: 'A band, scale or term from a paper or book, applied to our measures. The figure is theirs; where it is placed is ours.' },
  fitted: { label: 'fitted', means: 'Bands or weights fitted to clips people rated, with how well the fit agreed on rated clips it did not see.' },
  model: { label: 'model', means: 'The output of a trained model. It can miss or invent where its training did not reach.' },
  rule: { label: 'rule of thumb', means: 'A threshold, weighting or name we chose and checked on made clips and a small test set, not fitted to anyone\'s judgment. A guess with reasons.' },
  agent: { label: 'agent', means: 'Written by the AI agent running the reelreader skill, from the contact sheets and the reads. reelreader checks its times and citations against the clip, not its judgments.' },
};

/**
 * The sources of one report section, as [{ kind, what }], from the section's
 * id and the run (`doc`: watch.mjs's report doc; `ctx`: { scaled, cutModel, critique,
 * fit } for the parts the doc does not carry). Null for an id this table does
 * not know: the report shows such a section unlabelled and the test fails.
 */
export function sectionSources(id, doc = {}, ctx = {}) {
  const S = (kind, what) => ({ kind, what });
  switch (id) {
    case 'best': return [S('measured', 'motion, colour, light and loudness in every sample'), S('rule', 'the weights that add them up (0.4, 0.3, 0.15, 0.15) and what a cut inside costs')];
    case 'story': {
      const c = ctx.critique;
      if (!c) return [S('measured', 'the shots, pace and peak the brief is built from')];
      const n = c.problems?.length ?? 0;
      return [S('agent', `the critique; the check ${n ? `found ${n} problem${n === 1 ? '' : 's'}` : `passed, ${c.cites?.length ?? 0} cited times inside the clip`}`), S('measured', 'the shots its times are matched to')];
    }
    case 'timeline': return [S('measured', 'the frames and the motion, loudness and cuts under them')];
    case 'shots': return [...(ctx.cutModel ? [S('model', `cut times and transitions, from ${ctx.cutModel} (--cuts transnet: a frame over 0.5 is inside a transition)`), S('measured', 'lengths, palettes, beat offsets and motion hits on the beat')] : [S('measured', 'cut times, lengths, palettes, beat offsets and motion hits on the beat')]),
      ...(ctx.scaled ? [S('model', `shot scale, from the YuNet face detector (a find counts at score ${MIN_SCORE} or over, and a shot needs faces in half its frames)`)] : [])];
    case 'hook': return [S('measured', 'motion, cuts and loudness in the first three seconds'),
      ...(ctx.hookFace ? [S('model', 'the faces, from the YuNet face detector')] : []),
      ctx.hookTuned?.length ? S('rule', `the weights and full marks, ${ctx.hookTuned.join(', ')} set by whoever ran it (reelreader's own defaults are a rule of thumb)`)
        : S('rule', 'the weights (face 0.3, motion 0.3, text 0.2, sound 0.2) and where each part scores full; no audience data')];
    case 'pace': return [S('measured', 'shot lengths and their statistics'), S('published', 'the feature-film figures they are set beside (Cutting and others)'), S('rule', 'where one section ends and the next begins')];
    case 'slow': return [S('measured', 'light, colour, hue, motion and loudness in every sample, smoothed'), S('rule', 'what counts as a noticeable step, how regular a swing must be to be a cycle, and where one chapter ends and the next begins')];
    case 'camera': return [S('measured', 'a similarity fit to the flow a quarter second apart'), S('rule', 'the speeds that name a move a pan, a push or a hold')];
    case 'blink': return [S('measured', 'the thin dark and thin bright detail of the frame against its own light, 30 times a second in up to three short stretches, and its strongest rate'), S('rule', 'how regular, how deep and how much in step it must be to be called a blink')];
    case 'hits': return [S('measured', 'every frame\'s change from the one before, small and grey, in the tenth of a second after each sharp rise in the sound and in the tenth before it'), S('rule', 'how sharp a rise is a hit, how sure the count must be, and the words for how strongly the picture answers')];
    case 'movement': return [S('measured', 'the flow a second apart, less the vectors their neighbours contradict, and a coarse grid of colour compared with the ten seconds before'), S('rule', 'when a motion is the camera\'s, how different a patch must be to be new, and the words')];
    case 'platform': return [S('measured', 'the shape, size, length, loudness and where the picture\'s detail and words sit'), S('published', 'each platform\'s limits and sizes and the ad templates\' safe zones (docs/platforms.md)'), ...(ctx.scaled ? [S('model', 'the faces, from the YuNet face detector')] : []), S('rule', 'the -14 LUFS target, which no platform publishes, and how much under the app is too much')];
    case 'cadence': return [S('measured', 'every frame\'s time and its change from the one before'), S('rule', 'how small a step is a repeat and how large a skip')];
    case 'read': return [S('rule', `"read as" and the overall read, from thresholds on the measures${doc.overall?.some(l => /vary from take to take/.test(l)) ? ' (the swells, rests and peak are one take\'s)' : ''}`),
      ...(doc.card?.length ? [ctx.fit ? S('fitted', `the report card: ${ctx.fit}`) : S('rule', 'the report card, graded in just-noticeable steps against real liquid shows this tool measured')] : [])];
    case 'words': return [S('published', 'the terms and whose they are (Itten, Ching, Greenberg and others)'), S('rule', 'which measure stands for which term, and where its line falls')];
    case 'numbers': return [S('measured', 'every figure')];
    case 'sheets': return [S('measured', 'the frames, as decoded')];
    case 'detail': return [S('measured', 'every figure'), S('published', 'the bands some are placed in (colourfulness: Hasler and Süsstrunk)'), S('rule', 'the words for the other bands')];
    default: return null;
  }
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The line under a section's heading. */
export function sourceLine(sources) {
  if (!sources?.length) return '';
  return `<p class="src" data-sources="${esc(sources.map(s => s.kind).join(' '))}">${sources.map(s => `<span class="tag tag-${esc(s.kind)}" title="${esc(KINDS[s.kind]?.means)}">${esc(KINDS[s.kind]?.label ?? s.kind)}</span> ${esc(s.what)}`).join(' · ')}</p>`;
}

/** The key at the page's end: the kinds this page uses, what each means. */
export function sourceKey(kindsUsed) {
  const used = Object.keys(KINDS).filter(k => kindsUsed.has(k));
  return { id: 'sources', title: 'Where each claim comes from',
    html: `<p>Every section opens with the kinds of claim in it. Firmest first:</p><ul>${used.map(k => `<li><span class="tag tag-${k}">${esc(KINDS[k].label)}</span> ${esc(KINDS[k].means)}</li>`).join('')}</ul>` };
}

/**
 * Where each finding line in story.md comes from (PLAN R-80), using the same
 * six kinds in KINDS as report.html. A section-level label is too coarse for
 * the brief the critique agent reads: one line quotes a count ("watched 0:00.0
 * to 0:22.0; 8 shots"), the next quotes a detector's guess (shot scale), and
 * the next mixes a count with our name for it ("intensity peak", "best moment",
 * camera moves). Keyed by finding id; null for an id this table does not know,
 * so a new finding added without an entry shows unlabelled and fails the test
 * rather than being let through.
 *
 * `ctx.cutModel` mirrors sectionSources('shots'): when a cut model such as
 * TransNet V2 found the cuts, shot boundaries carry both model and measured.
 */
export const STORY_LINE_IDS = Object.freeze([
  'watched', 'opening', 'sections', 'sections-one',
  'chapters', 'chapters-one', 'chapter',
  'slow-speeds', 'slow-cycles', 'slow-drifts', 'slow-replays',
  'peak', 'best',
  'shot', 'scale', 'camera', 'lurch',
  'closer-lurch', 'closer-long', 'closer-peak', 'closer-best',
  'transcript-doubt',
]);

export function storyLineSources(id, ctx = {}) {
  switch (id) {
    case 'watched':
    case 'opening':
    case 'shot': return ctx.cutModel ? ['model', 'measured'] : ['measured'];
    case 'sections': return ['measured', 'rule'];
    case 'sections-one':
    case 'chapters':
    case 'chapters-one': return ['rule'];
    case 'chapter':
    case 'slow-speeds':
    case 'slow-cycles':
    case 'slow-drifts':
    case 'slow-replays':
    case 'peak':
    case 'best':
    case 'camera':
    case 'lurch':
    case 'closer-lurch':
    case 'closer-long':
    case 'closer-peak':
    case 'closer-best':
    case 'transcript-doubt': return ['measured', 'rule'];
    case 'scale': return ['model'];
    default: return null;
  }
}

/**
 * Inline source tag for one line of story.md (PLAN R-80), using KINDS's exact
 * labels so the brief and report.html speak the same words. Empty when no kinds
 * are given or any kind is unknown, so a typo or missing entry fails loudly.
 */
export function sourceTag(kinds) {
  if (!kinds?.length || kinds.some(k => !KINDS[k])) return '';
  return `[${kinds.map(k => KINDS[k].label).join(', ')}]`;
}

/** Markdown key for the kinds used in story.md (PLAN R-80), firmest first. */
export function storySourceKey(kindsUsed) {
  const used = Object.keys(KINDS).filter(k => kindsUsed.has(k));
  if (!used.length) return [];
  return ['## Sources', '', ...used.map(k => `- ${KINDS[k].label}: ${KINDS[k].means}`)];
}

export const SOURCE_CSS = `.src{font-size:.85rem;color:var(--dim);margin:-4px 0 10px}.tag{display:inline-block;font:600 .75rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;border-radius:4px;padding:0 5px;border:1px solid currentColor;white-space:nowrap}
.tag-measured{color:#7fd18b}.tag-published{color:#7fb8f0}.tag-fitted{color:#c9a7f5}.tag-model{color:#f0b35a}.tag-rule{color:#e8907a}.tag-agent{color:#e7d36b}`;
