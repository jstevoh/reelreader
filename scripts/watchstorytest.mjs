#!/usr/bin/env node
/**
 * Story and critique (PLAN R-58, scripts/watchstory.mjs).
 *
 *   node scripts/watchstorytest.mjs
 *
 * The critique is written by the agent; what reelreader owns is the evidence,
 * the brief, the check and the report's section. This holds:
 *
 *   (a) times: "0:03.8", "62.5", "1:02:03.5" read as seconds; a bracket with
 *       one time, a range (en dash, hyphen or "to") or a list is a citation, a
 *       bracket with words in it is not;
 *   (b) the test set's worked critique of general-film.mp4
 *       (skills/reelreader/testset/general-film-critique.md) passes against
 *       the clip's known cuts (its README's key: 0:00.7 … 0:20.0, 22.0 s),
 *       every section present, and each cited time lands in the shot the key
 *       says (0:11.3 is shot 5, the watcher in the tree; 0:17.8 shot 7);
 *   (c) each rule, broken once in a copy of it, is caught and named: a section
 *       missing, a section empty, a time past the end, a range running
 *       backwards, a Synopsis beat with no time, a Synopsis out of time order,
 *       a Synopsis that starts late or stops early, a character never cited,
 *       a Structure of one moment, a Theme argued from nothing, a judging word
 *       in the Synopsis; and a judging word after "Reading:" is let through;
 *   (d) subtitles: SRT and WebVTT cues, tags and cue settings stripped, in
 *       time order; a sidecar beside the clip is found, English first;
 *   (e) the section: every word escaped (a critique holding markup shows it
 *       as text), each time a chip naming its shot, the problems listed above
 *       the critique, and before a critique the line that makes one;
 *   (f) end to end on a 6 s clip made here (red, a hard cut at 3 s, blue) with
 *       an .srt beside it: story.json holds both shots and the cues, story.md
 *       the seven sections and the transcript, the report a Story and critique
 *       section saying there is none yet; `--critique` on the finished folder
 *       puts a passing critique in the report and exits 0, a failing one shows
 *       its problems in the report and exits 1, and `--critique` in the run
 *       itself puts it in the first report.
 *
 * Each rule in checkCritique was broken by hand once and turned this red
 * (2026-11-29). About ten seconds.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CRITIQUE_SECTIONS, parseStamp, citesIn, checkCritique, parseSubtitles, findSidecarSubs, storySection, storyBrief, shotAt } from './watchstory.mjs';
import { watchVideo, findFfmpeg } from './watch.mjs';

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

// ─── (a) times ────────────────────────────────────────────────────────────────
check('(a) times read as seconds', parseStamp('0:03.8') === 3.8 && parseStamp('62.5') === 62.5 && parseStamp('1:02:03.5') === 3723.5 && parseStamp('a') === null);
{
  const c = citesIn('x [0:03.8] y [0:03.8–0:09.5] z [1:00 to 1:02] w [0:15.1, 0:19.7] v [a link] u [3]');
  check('(a) one time, ranges, a list and a bare second are citations; words in brackets are not', c.length === 6 && c[1].range && c[1].to === 9.5 && c[2].to === 62 && c[3].from === 15.1 && c[4].from === 19.7 && c[5].from === 3,
    JSON.stringify(c.map(x => [x.from, x.to])));
}

// ─── (b) the worked critique against the key ─────────────────────────────────
const cutsKey = [0.7, 3.8, 9.5, 11.3, 13.5, 15.6, 20.0];
const bounds = [0, ...cutsKey, 22.0];
const gfEvidence = { from: 0, end: 22.0, shots: bounds.slice(0, -1).map((t, i) => ({ n: i + 1, start: t, end: bounds[i + 1], length: bounds[i + 1] - t })) };
const gfText = fs.readFileSync(path.join(root, 'skills', 'reelreader', 'testset', 'general-film-critique.md'), 'utf8');
{
  const r = checkCritique(gfText, gfEvidence);
  check('(b) the test set\'s worked critique passes', r.ok, r.problems.join(' | '));
  check('(b) all seven sections, in Feldman\'s order', r.parsed.sections.map(s => s.id).join() === CRITIQUE_SECTIONS.map(s => s.id).join(), r.parsed.sections.map(s => s.id).join());
  const at = t => r.cites.find(c => Math.abs(c.from - t) < 1e-6)?.shot;
  check('(b) cited times land in the key\'s shots (0:00.0 shot 1, 0:11.3 shot 5, 0:17.8 shot 7, 0:20.0 shot 8)', at(0) === 1 && at(11.3) === 5 && at(17.8) === 7 && at(20) === 8, `${at(0)} ${at(11.3)} ${at(17.8)} ${at(20)}`);
  check('(b) shotAt: a time on a cut is the new shot', shotAt(gfEvidence.shots, 3.8).n === 3 && shotAt(gfEvidence.shots, 3.79).n === 2);
}

// ─── (c) each rule broken once ───────────────────────────────────────────────
const broken = (name, edit, want) => {
  const r = checkCritique(edit(gfText), gfEvidence);
  check(`(c) ${name}`, !r.ok && r.problems.some(p => want.test(p)), r.problems.join(' | ') || 'passed');
};
const cutSection = (t, title) => t.replace(new RegExp(`## ${title}\\n[\\s\\S]*?(?=\\n## |$)`), '');
broken('a section missing is named', t => cutSection(t, 'Theme'), /^Theme: missing/);
broken('an empty section is named', t => t.replace(/## Tone and genre\n\n[^\n]+\n/, '## Tone and genre\n\n'), /^Tone and genre: empty/);
broken('a time past the end is outside the clip', t => t.replace('until the clip ends [0:21.5]', 'until the clip ends [0:24.0]'), /outside the clip/);
broken('a range running backwards', t => t.replace('[0:11.3–0:13.5]', '[0:13.5–0:11.3]'), /runs backwards/);
broken('a Synopsis beat with no time', t => t.replace('- [0:09.5] From behind', '- From behind'), /Synopsis: a beat with no time/);
broken('a Synopsis out of time order', t => t.replace('- [0:09.5] From behind', '- [0:02.0] From behind'), /out of time order/);
broken('a Synopsis that starts late', t => t.replace(/- \[0:00\.0\] Seen from below[^\n]*\n- \[0:00\.7\][^\n]*\n/, ''), /Synopsis: starts late/);
broken('a Synopsis that stops early', t => t.replace(/- \[0:20\.0\] Wide:[^\n]*\n/, ''), /Synopsis: stops early/);
broken('a character never cited', t => t.replace(/- \*\*The pink butterfly\*\*[^\n]*/, '- **The pink butterfly**: small and pink.'), /Characters: no time/);
broken('a Structure of one moment', t => t.replace(/## Structure\n\n[\s\S]*?(?=\n## )/, '## Structure\n\n- Climax [0:17.5]: the butterfly.\n'), /Structure: cites fewer than two/);
broken('a Theme argued from no moment', t => t.replace(/## Theme\n\n[\s\S]*?(?=\n## )/, '## Theme\n\n- Reading: the pleasure of a slow morning.\n'), /Theme: argued from no cited moment/);
broken('a judging word in the Synopsis', t => t.replace('a large, round white rabbit stands', 'a beautifully drawn white rabbit stands'), /Synopsis: "beautifully"/);
{
  const r = checkCritique(gfText.replace('- [0:19.7] The butterfly lifts off', '- [0:19.7] Reading: a beautiful beat. The butterfly lifts off'), gfEvidence);
  check('(c) a judging word after "Reading:" is let through', r.ok, r.problems.join(' | '));
}

// ─── (d) subtitles ────────────────────────────────────────────────────────────
{
  const srt = '﻿1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Hello</i> there\r\n\r\n2\r\n00:00:00,250 --> 00:00:01,000\r\nFirst\r\nline two\r\n\r\nbroken\r\nnot a cue\r\n';
  const s = parseSubtitles(srt);
  check('(d) SRT: two cues in time order, tags stripped, lines joined', s.length === 2 && s[0].from === 0.25 && s[0].text === 'First line two' && s[1].text === 'Hello there' && s[1].to === 3, JSON.stringify(s));
  const vtt = 'WEBVTT\n\nNOTE a note\n\n00:01.000 --> 00:02.500 align:start position:10%\n<v Speaker>Who goes</v> there?\n\n1:00:00.000 --> 1:00:01.000\nAn hour in\n';
  const v = parseSubtitles(vtt);
  check('(d) WebVTT: short times, cue settings and voice tags stripped, hours read', v.length === 2 && v[0].from === 1 && v[0].to === 2.5 && v[0].text === 'Who goes there?' && v[1].from === 3600, JSON.stringify(v));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-subs-'));
  for (const f of ['clip.mp4', 'clip.fr.srt', 'clip.en.vtt', 'clipper.srt', 'clip.notes.srt']) fs.writeFileSync(path.join(d, f), '');
  check('(d) a sidecar is found, English first, never another clip\'s', path.basename(findSidecarSubs(path.join(d, 'clip.mp4')) ?? '') === 'clip.en.vtt');
  fs.rmSync(path.join(d, 'clip.en.vtt'));
  check('(d) then another language', path.basename(findSidecarSubs(path.join(d, 'clip.mp4')) ?? '') === 'clip.fr.srt');
  check('(d) no sidecar for a link', findSidecarSubs('https://example.com/clip.mp4') === null);
  fs.rmSync(d, { recursive: true, force: true });
}

// ─── (e) the section ──────────────────────────────────────────────────────────
{
  const evil = gfText.replace('a large, round white rabbit stands', 'a <script>alert(1)</script> rabbit & "friend" stands');
  const sec = storySection(gfEvidence, checkCritique(evil, gfEvidence));
  check('(e) every word is escaped', !sec.html.includes('<script>') && sec.html.includes('&lt;script&gt;') && sec.html.includes('&amp;'));
  check('(e) each time is a chip naming its shot', sec.html.includes('<span class="cite" title="shot 5">0:11.3</span>') && sec.id === 'story' && sec.after === 'best');
  check('(e) readings are marked', sec.html.includes('<span class="reading">Reading:</span>'));
  const bad = storySection(gfEvidence, checkCritique(cutSection(gfText, 'Judgment'), gfEvidence));
  check('(e) problems are listed above the critique', /The check found 1 problem<\/strong>[\s\S]*Judgment: missing[\s\S]*<h3>Synopsis/.test(bad.html));
  const none = storySection(gfEvidence, null);
  check('(e) before a critique, the line that makes one', none.html.includes('No critique yet') && none.html.includes('reelreader --critique critique.md --out'));
  const brief = storyBrief({ ...gfEvidence, hasSound: false, sections: [], peak: 17.5, calm: 5, opening: null, best: null, speech: null, shots: gfEvidence.shots.map(s => ({ ...s, after: 'cut', scale: null, move: null })) });
  check('(e) the brief asks for the seven sections in order and forbids dialogue without a transcript',
    CRITIQUE_SECTIONS.every((s, i, a) => brief.indexOf(`## ${s.title} (`) > (i ? brief.indexOf(`## ${a[i - 1].title} (`) : 0)) && /no transcript: report no dialogue/.test(brief) && brief.includes('| 8 | 0:20.0 | 0:22.0 |'));
}

// ─── (f) end to end ───────────────────────────────────────────────────────────
{
  const ffmpeg = findFfmpeg();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-story-'));
  const clip = path.join(dir, 'twoshots.mp4');
  const made = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=3', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=3',
    '-filter_complex', '[0:v]hue=h=0[a];[1:v]negate[b];[a][b]concat=n=2:v=1[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
  fs.writeFileSync(path.join(dir, 'twoshots.srt'), '1\n00:00:00,500 --> 00:00:02,000\nIs anyone there?\n\n2\n00:00:03,500 --> 00:00:05,000\nOver here.\n');
  if (made.status !== 0) check('(f) the clip is made', false, String(made.stderr));
  else {
    const out = path.join(dir, 'out');
    const r = await watchVideo(clip, { out, quiet: true, faces: false, liquid: false });
    const ev = JSON.parse(fs.readFileSync(path.join(out, 'story.json'), 'utf8'));
    check('(f) story.json: two shots split near 3 s, both cues, the span', ev.shots.length === 2 && Math.abs(ev.shots[1].start - 3) < 0.3 && ev.speech?.cues.length === 2 && ev.speech.source === 'twoshots.srt' && ev.end > 5.5,
      `${ev.shots.map(s => s.start).join(',')}; cues ${ev.speech?.cues.length}; end ${ev.end}`);
    const md = fs.readFileSync(path.join(out, 'story.md'), 'utf8');
    check('(f) story.md: the seven sections and the transcript', CRITIQUE_SECTIONS.every(s => md.includes(`## ${s.title} (`)) && md.includes('Is anyone there?') && md.includes('Quote speech only from the transcript'));
    let html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
    check('(f) the report has a Story and critique section, none yet, right after the best moment', /<section id="story">[\s\S]*No critique yet/.test(html) && html.indexOf('id="best"') < html.indexOf('id="story"') && html.indexOf('id="story"') < html.indexOf('id="timeline"'));
    const s2 = ev.shots[1].start;
    const good = ['# Story and critique', '', '## Synopsis', '', '- [0:00.0] A test pattern fills the frame; a voice asks "Is anyone there?" [0:00.5].', `- [0:0${s2.toFixed(1)}] A hard cut to a second, negated pattern; the voice answers "Over here." [0:03.5].`,
      '', '## Characters', '', '- **The voice**: heard, not seen [0:00.5]. Reading: it wants an answer, and gets one [0:03.5].',
      '', '## Structure', '', '- A question [0:00.5] and its answer [0:03.5] across one cut.', '', '## Form and style', '', '- Two shots of 3 s; one hard cut [0:03.0].',
      '', '## Theme', '', '- Reading: contact [0:03.5].', '', '## Tone and genre', '', '- A test card with a joke in it [0:00.5].', '', '## Judgment', '', '- Clarity: plain [0:03.0].', ''].join('\n');
    fs.writeFileSync(path.join(dir, 'good.md'), good);
    fs.writeFileSync(path.join(dir, 'bad.md'), good.replace('[0:03.5].\n\n## Characters', '[0:09.0].\n\n## Characters'));
    const cli = f => spawnSync(process.execPath, [path.join(here, 'watch.mjs'), '--critique', f, '--out', out], { encoding: 'utf8' });
    const g = cli(path.join(dir, 'good.md'));
    html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
    check('(f) --critique on the finished folder: passes, exits 0, in the report with its chips', g.status === 0 && /<section id="story">[\s\S]*every check passed[\s\S]*class="cite" title="shot 2"/.test(html) && !html.includes('No critique yet')
      && (html.match(/<section id="story">/g) ?? []).length === 1, `${g.status} ${g.stdout}${g.stderr}`);
    const b = cli(path.join(dir, 'bad.md'));
    html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
    check('(f) a failing critique exits 1 and its problem is in the report', b.status === 1 && /The check found 1 problem[\s\S]*outside the clip/.test(html) && fs.readFileSync(path.join(out, 'critique-check.txt'), 'utf8').startsWith('1 problems'), `${b.status} ${b.stdout}`);
    const out2 = path.join(dir, 'out2');
    const r2 = await watchVideo(clip, { out: out2, quiet: true, faces: false, liquid: false, critique: path.join(dir, 'good.md') });
    check('(f) --critique in the run itself puts it in the first report', r2.critique?.ok && /every check passed/.test(fs.readFileSync(path.join(out2, 'report.html'), 'utf8')), r2.critique?.problems.join(' | '));
    void r;
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} of ${total} FAIL` : `\nall ${total} ok`);
process.exit(failed ? 1 : 0);
