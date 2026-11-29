/**
 * Story and critique: the plot, the characters, the structure, the theme and a
 * judgment, written by the agent that runs the skill, from evidence reelreader
 * gathers and checks (PLAN R-58; the research is docs/critique.md).
 *
 * Why the split falls here. The owner looked at the omnibrains.org sample
 * (2026-11-28) and found what every report so far lacks: what happens, who it
 * happens to, and what it amounts to. reelreader reads how a video looks and
 * moves; it does not see a rabbit or a butterfly, and no measure it takes can
 * say that a character wants something. The agent running the skill can: it
 * sees the contact sheets and stills, and reads a transcript when there is one.
 * What an agent does badly, unprompted, is what critics are trained out of:
 * judging before describing, telling the plot out of order, claiming a moment
 * that is not in the clip, and passing an interpretation off as something
 * seen. So the work is shared the way a film-studies seminar shares it between
 * a student and the frames on the screen:
 *
 *   reelreader  gathers the evidence (each shot's times, scale and camera move,
 *               the pace sections, the intensity peak and the calmest stretch,
 *               the opening, the best moment, and the words when a subtitle
 *               file is beside the clip or given with --subs) and writes it
 *               with the brief into story.md and story.json;
 *   the agent   watches (sheets, stills, the brief) and writes critique.md in
 *               the shape the brief sets: seven sections in the order of
 *               Feldman's four stages of art criticism, describe, analyse,
 *               interpret, judge (Feldman 1967, 1994), each moment it speaks
 *               of cited by its time in square brackets;
 *   reelreader  checks critique.md against the clip (checkCritique below) and
 *               puts it in the report as "Story and critique", with every
 *               problem it found shown above it, not hidden.
 *
 * The seven sections, and why these. Bordwell and Thompson's Film Art (12th
 * ed., 2019) reads a film first as form (what the parts do for the whole),
 * then as narrative (story, everything the viewer infers, against plot,
 * everything shown; causes, time and space; the range and depth of what we are
 * let know), then as style (mise-en-scène, cinematography, editing, sound).
 * Character criticism asks what a character wants, what stands in the way, and
 * whether they change (Egri 1946; McKee 1997; the arc). Structure is read as
 * set-up, turns, climax and resolution (Aristotle's beginning, middle and end;
 * Freytag's pyramid, 1863; Field's three acts, 1979). Theme, tone and genre are
 * interpretation, and Barrett's principles for interpreting art hold it to
 * evidence: an interpretation is an argument, judged by how well it accounts
 * for what is there (Barrett 1994, 2003). Feldman orders all of it so that
 * judgment comes last, after the evidence it rests on.
 *
 *   Synopsis         describe   the plot as shown, in time order, one cited beat a line
 *   Characters       describe   who is on screen as seen; then goal, obstacle, change
 *   Structure        analyse    set-up, turns, climax, resolution against the pace read; story vs plot
 *   Form and style   analyse    mise-en-scène, framing, camera, editing, sound, with reelreader's numbers
 *   Theme            interpret  what it is about, argued from cited moments
 *   Tone and genre   interpret  the feel and the kind of film, argued the same way
 *   Judgment         judge      what works and what does not, by named criteria, cited
 *
 * What the check holds, and what it cannot. It holds what can be counted:
 * every section is there and not empty; every cited time lies inside the
 * clip that was watched (a time a quarter second past either end is allowed:
 * the sheets' stamps round to a tenth); a range runs forward; every Synopsis
 * line cites a time, and the Synopsis runs in time order (a plot summary out of
 * order is the commonest way to misreport a cut film); it reaches from the
 * first shot to the last; every character is cited at least once; Structure
 * cites at least two moments (a structure is a relation between times); each
 * interpretation and the judgment cite at least one moment each (Barrett: an
 * interpretation that points at nothing cannot be weighed). It screens the
 * describing sections for words of judgment or meaning (beautiful, boring,
 * symbolises, represents …) outside a line marked "Reading:": a coarse screen,
 * a short list on purpose, that catches the usual slip and lets a careful
 * writer through. It cannot tell whether a description is true to the
 * frames; that is the agent's honesty rule (SKILL.md) and the person's eyes.
 * Each rule was broken by hand once and turned watchstorytest red.
 */
import fs from 'node:fs';
import path from 'node:path';

/** The critique's sections, in Feldman's order of stages. */
export const CRITIQUE_SECTIONS = Object.freeze([
  { id: 'synopsis', title: 'Synopsis', stage: 'describe', ask: 'The plot as shown, in time order: one beat a line, each line starting with the time it happens, e.g. "- [0:03.8] …". Only what the frames (and the words, if there is a transcript) show.' },
  { id: 'characters', title: 'Characters', stage: 'describe', ask: 'One line each: who or what, described as seen (never named from a face), where first seen [time]; then, marked as reading, what they want, what stands in the way, and whether they change.' },
  { id: 'structure', title: 'Structure', stage: 'analyse', ask: 'Set-up, turns, climax and resolution, each with its time, held against the pace sections and the intensity peak below; what the story implies that the plot does not show (before it starts, between cuts).' },
  { id: 'form', title: 'Form and style', stage: 'analyse', ask: 'Mise-en-scène (setting, light, colour, performance), framing and camera, editing and sound, each tied to a time or to one of reelreader\'s numbers, and what each does for the story.' },
  { id: 'theme', title: 'Theme', stage: 'interpret', ask: 'What it is about, argued from cited moments. Mark it "Reading:".' },
  { id: 'tone', title: 'Tone and genre', stage: 'interpret', ask: 'Its tone (comic, tender, tense …) and the kind of film it is, argued from cited moments.' },
  { id: 'judgment', title: 'Judgment', stage: 'judge', ask: 'What works and what does not, each by a named criterion (clarity of story, economy, performance, craft, originality, fit to its aim), each citing the moment that shows it.' },
]);

/** How far past either end of the watched span a cited time may sit (the sheets' stamps round to a tenth). */
export const CITE_SLACK = 0.25;
/** The Synopsis must reach this close (a share of the span) to each end, when the clip has only one shot. */
export const REACH = 0.2;
/**
 * Words of judgment or meaning that do not belong in a describing section
 * unless the line says it is a reading. Short on purpose: each is one a
 * description slips into, none is a word a plain description needs.
 */
export const JUDGING_WORDS = Object.freeze(['beautiful', 'beautifully', 'stunning', 'brilliant', 'masterful', 'masterfully', 'boring', 'dull', 'gorgeous',
  'perfect', 'perfectly', 'amazing', 'awful', 'terrible', 'wonderful', 'symbolises', 'symbolizes', 'symbolising', 'symbolizing', 'symbol of', 'represents', 'metaphor', 'stands for']);

const stamp = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** "1:02.5", "62.5", "1:02:03" or "0:03" as seconds; null when it is not a time. */
export function parseStamp(s) {
  const m = /^\s*(?:(\d+):)?(?:(\d{1,2}):)?(\d+(?:\.\d+)?)\s*$/.exec(String(s));
  if (!m) return null;
  const [, a, b, c] = m;
  if (a != null && b != null) return Number(a) * 3600 + Number(b) * 60 + Number(c);
  if (a != null) return Number(a) * 60 + Number(c);
  return Number(c);
}

/**
 * The cited times in one line: "[0:03.8]", "[0:03.8–0:09.5]" (an en dash, a
 * hyphen or "to"), or several in one bracket, "[0:15.1, 0:19.7]". Square
 * brackets holding anything else (a link's text) are not times and are left
 * alone. Each part: { from, to, text, range }.
 */
export const CITE_RE = /\[([0-9:.\s,;–—to-]+)\]/g;
export function citeParts(inner) {
  const parts = inner.split(/[,;]/).map(p => p.trim());
  const out = [];
  for (const p of parts) {
    const m = /^([0-9:.]+)\s*(?:(?:–|—|-|to)\s*([0-9:.]+))?$/.exec(p);
    if (!m) return null;
    const from = parseStamp(m[1]), to = m[2] != null ? parseStamp(m[2]) : from;
    if (from == null || to == null) return null;
    out.push({ from, to, text: `[${p}]`, range: m[2] != null, a: m[1], b: m[2] ?? null });
  }
  return out.length ? out : null;
}
export function citesIn(line) {
  const out = [];
  for (const m of String(line).matchAll(CITE_RE)) out.push(...(citeParts(m[1]) ?? []));
  return out;
}

/**
 * critique.md split into its sections: { title, sections: [{ id, title,
 * heading, items: [{ text, cites }] }], unknown: [headings that are not one of
 * the seven] }. An item is a bullet or a paragraph; a heading matches a
 * section by its title, case and the word "and"/"&" aside.
 */
export function parseCritique(text) {
  const key = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]+/g, ' ').trim();
  const byKey = new Map(CRITIQUE_SECTIONS.map(s => [key(s.title), s]));
  const res = { title: null, sections: [], unknown: [] };
  let cur = null, para = [];
  const flush = () => { if (cur && para.length) cur.items.push(item(para.join(' '))); para = []; };
  const item = t => ({ text: t.trim(), cites: citesIn(t) });
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    const h1 = /^#\s+(.*)$/.exec(line), h = /^#{2,3}\s+(.*)$/.exec(line), li = /^\s*[-*]\s+(.*)$/.exec(line);
    if (h1 && !res.title) { flush(); res.title = h1[1].trim(); continue; }
    if (h) {
      flush();
      const s = byKey.get(key(h[1]));
      if (s) { cur = { ...s, heading: h[1].trim(), items: [] }; res.sections.push(cur); } else { res.unknown.push(h[1].trim()); cur = null; }
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    if (!cur) continue;
    if (li) { flush(); cur.items.push(item(li[1])); } else if (/^\s{2,}\S/.test(line) && !para.length && cur.items.length) {
      const last = cur.items[cur.items.length - 1];
      last.text += ` ${line.trim()}`; last.cites = citesIn(last.text);
    } else para.push(line.trim());
  }
  flush();
  return res;
}

/** The shot a time falls in (the last one starting at or before it). */
export function shotAt(shots, t) {
  let hit = null;
  for (const s of shots ?? []) if (s.start <= t + 1e-6) hit = s;
  return hit;
}

/**
 * Hold critique.md to the clip. `evidence` is story.json (storyEvidence):
 * its `from`, `end` and `shots` are what the times are checked against.
 * Returns { ok, problems: [string], cites: [{ section, from, to, shot }],
 * parsed }. Each problem names the section and the line it is about.
 */
export function checkCritique(text, evidence) {
  const parsed = parseCritique(text);
  const problems = [];
  const from = evidence?.from ?? 0, end = evidence?.end ?? Infinity, shots = evidence?.shots ?? [];
  const short = t => (t.length > 70 ? `${t.slice(0, 67)}…` : t);
  const sec = id => parsed.sections.find(s => s.id === id);
  for (const s of CRITIQUE_SECTIONS) {
    const got = sec(s.id);
    if (!got) problems.push(`${s.title}: missing (a "## ${s.title}" heading)`);
    else if (!got.items.length) problems.push(`${s.title}: empty`);
  }
  if (parsed.sections.length !== new Set(parsed.sections.map(s => s.id)).size) problems.push('a section appears twice');
  const cites = [];
  for (const s of parsed.sections) for (const it of s.items) for (const c of it.cites) {
    if (c.from < from - CITE_SLACK || c.to > end + CITE_SLACK) problems.push(`${s.title}: ${c.text} is outside the clip (${stamp(from)} to ${stamp(end)}) in "${short(it.text)}"`);
    else if (c.range && c.to < c.from) problems.push(`${s.title}: ${c.text} runs backwards`);
    const sh = shotAt(shots, c.from);
    cites.push({ section: s.id, from: c.from, to: c.to, shot: sh?.n ?? null });
  }
  const syn = sec('synopsis');
  if (syn) {
    let last = -Infinity;
    for (const it of syn.items) {
      if (!it.cites.length) { problems.push(`Synopsis: a beat with no time: "${short(it.text)}"`); continue; }
      const t = it.cites[0].from;
      if (t < last - 1e-6) problems.push(`Synopsis: out of time order at ${it.cites[0].text} (after ${stamp(last)}): "${short(it.text)}"`);
      last = Math.max(last, t);
    }
    const ts = syn.items.flatMap(it => it.cites.flatMap(c => [c.from, c.to]));
    if (ts.length) {
      const span = Math.max(1e-6, end - from);
      const first = shots[0], lastShot = shots[shots.length - 1];
      const reachStart = shots.length > 1 ? Math.min(...ts) < first.end - 1e-6 : Math.min(...ts) <= from + REACH * span;
      const reachEnd = shots.length > 1 ? Math.max(...ts) >= lastShot.start - 1e-6 : Math.max(...ts) >= end - REACH * span;
      if (!reachStart) problems.push(`Synopsis: starts late, at ${stamp(Math.min(...ts))}; the first shot runs ${stamp(from)} to ${stamp(first?.end ?? from)}`);
      if (Number.isFinite(end) && !reachEnd) problems.push(`Synopsis: stops early, at ${stamp(Math.max(...ts))}; the last shot starts at ${stamp(lastShot?.start ?? end)}`);
    }
  }
  const chars = sec('characters');
  if (chars) for (const it of chars.items) if (!it.cites.length) problems.push(`Characters: no time where this one is seen: "${short(it.text)}"`);
  const st = sec('structure');
  if (st && st.items.flatMap(it => it.cites).length < 2) problems.push('Structure: cites fewer than two moments (a structure is a relation between times)');
  for (const id of ['theme', 'tone', 'judgment']) {
    const s = sec(id);
    if (s && s.items.length && !s.items.some(it => it.cites.length)) problems.push(`${s.title}: argued from no cited moment`);
  }
  for (const id of ['synopsis', 'characters']) {
    const s = sec(id);
    if (!s) continue;
    for (const it of s.items) {
      // A line's own "Reading:" part may judge; the description before it may not.
      const desc = it.text.split(/\b(?:reading|interpretation)\s*:/i)[0];
      const hit = JUDGING_WORDS.find(w => new RegExp(`\\b${w}\\b`, 'i').test(desc));
      if (hit) problems.push(`${s.title}: "${hit}" is a judgment or a reading in a describing section; mark the line "Reading:" or move it to Theme or Judgment: "${short(it.text)}"`);
    }
  }
  return { ok: problems.length === 0, problems, cites, parsed };
}

// ─── subtitles ────────────────────────────────────────────────────────────────

/**
 * An SRT or WebVTT file's cues: [{ from, to, text }] in seconds, tags and
 * cue settings stripped, in time order. A cue that cannot be read is skipped,
 * not guessed at.
 */
export function parseSubtitles(text) {
  const t = String(text ?? '').replace(/^﻿/, '').replace(/\r/g, '');
  const cues = [];
  const tm = s => { const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/.exec(s.trim()); return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000 : null; };
  for (const block of t.split(/\n{2,}/)) {
    const lines = block.split('\n').filter(l => l.trim());
    const i = lines.findIndex(l => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->');
    const from = tm(a), to = tm((b ?? '').trim().split(/\s+/)[0] ?? '');
    if (from == null || to == null) continue;
    const words = lines.slice(i + 1).join(' ').replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    if (words) cues.push({ from, to, text: words });
  }
  return cues.sort((x, y) => x.from - y.from);
}

/** A subtitle file beside a local clip: same name, .srt or .vtt, or with a language between (.en.srt); English first, then the shortest name. */
export function findSidecarSubs(file) {
  if (!file || /^https?:/.test(file)) return null;
  const dir = path.dirname(file), base = path.basename(file, path.extname(file));
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return null; }
  const ok = n => n.startsWith(`${base}.`) && /^(?:[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,4})?\.)?(?:srt|vtt)$/i.test(n.slice(base.length + 1));
  const rank = n => (/\.en(?:-[a-z0-9]+)?\.(?:srt|vtt)$/i.test(n) ? -100 : 0) + n.length;
  const hit = names.filter(ok).sort((a, b) => rank(a) - rank(b))[0];
  return hit ? path.join(dir, hit) : null;
}

// ─── the evidence and the brief ───────────────────────────────────────────────

/**
 * What the critique is written from and checked against: the watched span,
 * each shot (times, scale, camera), the pace read's sections, peak and calm,
 * the opening, the best moment, and the words when there are subtitles.
 */
export function storyEvidence({ shots, camera = null, pace = null, best = null, from = 0, end, hasSound = false, subs = null, title = null }) {
  const list = shots?.shots ?? [];
  const cam = new Map((camera?.shots ?? []).map(s => [s.n, s]));
  const r2 = x => (x == null ? null : Math.round(x * 100) / 100);
  const stop = end ?? (list.length ? list[list.length - 1].end : from);
  const cues = subs?.cues ? subs.cues.filter(c => c.to > from && c.from < stop) : null;
  return {
    title, from: r2(from), end: r2(stop), hasSound,
    shots: list.map(s => {
      const c = cam.get(s.n);
      const move = c ? (c.parts?.length > 1 ? c.parts.map(p => `${p.move} ${stamp(p.from)}–${stamp(p.to)}`).join(', then ') : c.move) : null;
      return { n: s.n, start: r2(s.start), end: r2(s.end), length: r2(s.length), after: s.startsWith, scale: s.scale ?? null, move };
    }),
    sections: (pace?.sections ?? []).map(s => ({ from: r2(s.from), to: r2(s.to), pace: s.pace, shots: s.shots })),
    peak: pace?.curve && !pace.curve.flat ? r2(pace.curve.peak.mid) : null,
    calm: pace?.curve && !pace.curve.flat ? r2(pace.curve.calm.mid) : null,
    opening: pace?.hook ? { firstCut: r2(pace.hook.firstCut), seconds: pace.hook.seconds } : null,
    best: best ? { from: r2(best.from), to: r2(best.to), at: r2(best.at) } : null,
    speech: cues ? { source: subs.source, cues: cues.map(c => ({ from: r2(c.from), to: r2(c.to), text: c.text })) } : null,
  };
}

/** story.md: the brief the agent writes critique.md from, then the evidence. */
export function storyBrief(ev) {
  const out = [
    `# Story and critique: the brief${ev.title ? ` (${ev.title})` : ''}`,
    '',
    'reelreader does not see what is in a video; you do. Write `critique.md` from the contact sheets, the stills and the evidence below,',
    'then check it and put it in the report with `reelreader --critique critique.md --out <this folder>`.',
    '',
    'Rules: describe before you interpret, interpret before you judge. Cite every moment you speak of by its time in square brackets,',
    `[m:ss.s] or [m:ss.s–m:ss.s], inside ${stamp(ev.from)} to ${stamp(ev.end)}. Mark an interpretation "Reading:". Never name a real person from a face.`,
    ev.speech ? 'Quote speech only from the transcript below.' : 'There is no transcript: report no dialogue or lyrics, only that people speak where the frames or the loudness show it.',
    '',
    'Write these sections, in this order:',
    '',
    ...CRITIQUE_SECTIONS.map(s => `- ## ${s.title} (${s.stage}): ${s.ask}`),
    '',
    '## Evidence',
    '',
    `- watched ${stamp(ev.from)} to ${stamp(ev.end)}; ${ev.shots.length} shot${ev.shots.length === 1 ? '' : 's'}; ${ev.hasSound ? 'with sound' : 'no sound'}`,
    ...(ev.opening ? [`- opening: ${ev.opening.firstCut == null ? 'no cut' : `first cut at ${stamp(ev.opening.firstCut)}`}`] : []),
    ...(ev.sections.length > 1 ? [`- sections by pace: ${ev.sections.map(s => `${stamp(s.from)}–${stamp(s.to)} ${s.pace}`).join('; ')}`] : ev.sections.length ? ['- sections by pace: one pace throughout'] : []),
    ...(ev.peak != null ? [`- intensity peak at ${stamp(ev.peak)}, calmest at ${stamp(ev.calm)} (cuts, motion and loudness together: a candidate climax and rest, not proof of one)`] : []),
    ...(ev.best ? [`- best moment ${stamp(ev.best.from)} to ${stamp(ev.best.to)}, its frame at ${stamp(ev.best.at)}`] : []),
    '',
    '| shot | in | out | length | after | scale (from faces) | camera |',
    '|---|---|---|---|---|---|---|',
    ...ev.shots.map(s => `| ${s.n} | ${stamp(s.start)} | ${stamp(s.end)} | ${s.length.toFixed(1)} s | ${s.after} | ${s.scale ?? ''} | ${s.move ?? ''} |`),
    '',
  ];
  if (ev.speech) out.push(`## Transcript (from ${ev.speech.source})`, '', ...ev.speech.cues.map(c => `- [${stamp(c.from)}–${stamp(c.to)}] ${c.text}`), '');
  return out.join('\n');
}

/** story.json and story.md in `out`. */
export function writeStory(ev, out) {
  fs.writeFileSync(path.join(out, 'story.json'), JSON.stringify(ev, null, 1) + '\n');
  fs.writeFileSync(path.join(out, 'story.md'), storyBrief(ev));
  return { json: path.join(out, 'story.json'), md: path.join(out, 'story.md') };
}

// ─── the report's section ─────────────────────────────────────────────────────

/** One line of the critique as HTML: escaped, **bold** and _italic_ kept, a leading "Reading:" marked, each cited time a chip naming its shot. */
function lineHtml(text, shots) {
  const lead = /^\s*(?:\*\*)?(Reading|Interpretation)\s*:\s*(?:\*\*)?\s*/i.exec(text);
  const rest = lead ? text.slice(lead[0].length) : text;
  let h = esc(rest).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|\s)_([^_]+)_(?=\s|[.,;:]|$)/g, '$1<em>$2</em>');
  h = h.replace(CITE_RE, (m, inner) => {
    const parts = citeParts(inner);
    if (!parts) return m;
    return parts.map(c => { const sh = shotAt(shots, c.from); return `<span class="cite" title="${sh ? `shot ${sh.n}` : ''}">${esc(c.a)}${c.b ? `–${esc(c.b)}` : ''}</span>`; }).join(' ');
  });
  return lead ? `<span class="reading">${esc(lead[1])}:</span> ${h}` : h;
}

/**
 * The report page's "Story and critique" section (writeReport's `extra`):
 * the agent's critique with its check, or, before there is one, what the
 * section will hold and the one line that makes it. Always present, so a
 * person sees the layer exists, and so `--critique` on a finished folder has
 * a section to replace.
 */
export function storySection(ev, critique = null) {
  const css = '<style>.cite{font:600 .8em ui-monospace,monospace;background:var(--rule);border-radius:4px;padding:0 4px;white-space:nowrap}.reading{font-style:italic;font-weight:600}.stage{font-weight:400;font-size:.8em;opacity:.7}.problems{border-left:3px solid #c33;padding-left:10px}</style>';
  const shots = ev?.shots ?? [];
  let html;
  if (critique) {
    const { parsed, problems } = critique;
    const prob = problems.length ? `<div class="problems"><p><strong>The check found ${problems.length} problem${problems.length === 1 ? '' : 's'}</strong> (reelreader holds the critique to the clip; it cannot hold it to the frames):</p><ul>${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : '';
    const list = s => s.id === 'synopsis' || s.id === 'characters' || s.items.length > 1;
    const body = parsed.sections.map(s => `<h3>${esc(s.title)} <span class="stage">${esc(s.stage)}</span></h3>${list(s)
      ? `<ul>${s.items.map(it => `<li>${lineHtml(it.text, shots)}</li>`).join('')}</ul>`
      : s.items.map(it => `<p>${lineHtml(it.text, shots)}</p>`).join('')}`).join('\n');
    const n = critique.cites.length;
    html = `${css}<p>Written by the agent that ran the skill, from the contact sheets${ev?.speech ? ', the transcript' : ''} and the reads below; held by reelreader to the clip: ${n} cited moment${n === 1 ? '' : 's'}, each inside ${esc(stamp(ev?.from ?? 0))} to ${esc(stamp(ev?.end ?? 0))}${problems.length ? '' : ', every check passed'}. Description comes first, then analysis, interpretation (marked <span class="reading">Reading</span>) and judgment, the order art critics teach (Feldman). Hover a time to see its shot.</p>${prob}\n${body}`;
  } else {
    const speech = ev?.speech ? `<details><summary>Transcript, ${ev.speech.cues.length} lines (from ${esc(ev.speech.source)})</summary><ul>${ev.speech.cues.map(c => `<li><span class="cite">${esc(stamp(c.from))}</span> ${esc(c.text)}</li>`).join('')}</ul></details>` : '';
    html = `${css}<p>No critique yet. reelreader measures how a video looks and moves; what happens in it, who it happens to and what it amounts to are written by the agent running the reelreader skill, which sees the contact sheets. It writes the plot, the characters, the structure, the form, the theme, the tone and a judgment from story.md beside this page, and reelreader checks every time it cites against the clip: <code>reelreader --critique critique.md --out &lt;this folder&gt;</code>.</p>${speech}`;
  }
  return { after: 'best', id: 'story', title: 'Story and critique', html };
}

/**
 * Put a checked critique into a finished run's folder: read story.json,
 * check critique.md, replace the report's Story and critique section, and
 * write critique-check.txt. Returns the check. Throws when the folder holds no
 * story.json (a run from before this read, or one with --no-report).
 */
export function applyCritique(dir, critiqueFile, { renderSection = storySection } = {}) {
  const evFile = path.join(dir, 'story.json');
  if (!fs.existsSync(evFile)) throw new Error(`no story.json in ${dir}: run reelreader on the clip with --out ${dir} first`);
  const ev = JSON.parse(fs.readFileSync(evFile, 'utf8'));
  const check = checkCritique(fs.readFileSync(critiqueFile, 'utf8'), ev);
  fs.writeFileSync(path.join(dir, 'critique-check.txt'), check.ok ? `ok: ${check.cites.length} cited moments, every check passed\n` : `${check.problems.length} problems\n${check.problems.map(p => `- ${p}`).join('\n')}\n`);
  const report = path.join(dir, 'report.html');
  if (fs.existsSync(report)) {
    const sec = renderSection(ev, check);
    const html = fs.readFileSync(report, 'utf8');
    const re = /<section id="story">[\s\S]*?<\/section>/;
    const block = `<section id="story">\n<h2>${esc(sec.title)}</h2>\n${sec.html}\n</section>`;
    if (re.test(html)) fs.writeFileSync(report, html.replace(re, () => block));
  }
  return check;
}
