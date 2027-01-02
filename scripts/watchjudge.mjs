/**
 * The autorater: a model answers a round of duels, so versions can be rated
 * between the rounds a person has time for (PLAN R-290, after R-270).
 *
 *   reelreader duel <contenders> --bar <clips> --judge claude
 *   reelreader duel <a round's folder> --judge ollama:qwen2.5vl
 *   reelreader duel <contenders> --bar <clips> --judge "my-command --flag"
 *
 * Whose model. The reader's own, always: `claude` is the Claude Code already
 * signed in on this computer, `ollama:<model>` a model running on it, and
 * anything else is a command of theirs. reelreader holds no key and calls no
 * service by itself, and nothing is judged unless `--judge` names who by,
 * because the pictures of somebody's film go wherever that command sends them.
 *
 * What it is asked. The same thing a person is, on pictures: twelve frames
 * across each clip and eight an eighth of a second apart. A pair, not a mark:
 * a model asked for marks out of ten gives nearly everything a seven, as
 * people give threes (watchduel.mjs), and a pick has no middle.
 *
 * Asked twice. Each pair goes out twice with the sides swapped, and the clip
 * has to win both ways round. A model that likes whichever came first would
 * otherwise hand out picks that look like taste; here it hands out ties, and
 * the share that flipped is printed. The two asks are separate calls that do
 * not see each other's answer.
 *
 * Blind. The command runs in an empty folder holding only the pair's four
 * pictures under plain names. In the round's own folder `duels.json` sits one
 * step up with every clip's name in it, and a model able to open files would
 * be right to look.
 *
 * Whose taste (`--taste`). Asked cold, a model picks what models like. On the
 * first set there was to check it with (ChromaGlass's marks of 2026-11-28, 48
 * pairs of clips with different marks) it matched the person on 19 of the 46
 * it decided, no better than a coin: it kept taking the busiest, brightest
 * clip, and they had not. Shown four frames each of clips that person had
 * thought most and least of, never either clip of the pair, and asked what
 * THIS person would pick, the same model matched them on 35 of 46, and on 16
 * of 22 where both clips were takes of one app (11 of 24 cold). A round of new
 * clips a month later was sobering: it took the bar's clip in all 16 bar pairs,
 * which matches the person only as often as that rule would. So the figure to
 * act on is the one the next round prints for pairs of two versions, and a
 * judge without `--taste` should be expected to know nothing about its reader.
 *
 * What it says of a loss. The pick alone moves nothing. With it the judge
 * names what the winner has that the loser lacks, what is weakest in the
 * loser, and the frame where that shows; the frame becomes a time in the
 * clip, so the claim can be opened and checked. It is an account by something
 * that has not felt anything: useful for where to look, and no more trusted
 * than its picks are (`models` in the standing).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { tonePre, toneKind, late } from './watchhdr.mjs';

/** Claude Code with nothing but the Read tool: no project's instructions, no servers, no session kept. */
const CLAUDE = ['claude', '-p', '--tools', 'Read', '--allowedTools', 'Read', '--strict-mcp-config', '--no-session-persistence', '--setting-sources', '', '--system-prompt', 'You judge pairs of short films from pictures of them. You look at every picture before answering, and answer with JSON only.'];

const PICTURES = ['first.png', 'first-motion.png', 'second.png', 'second-motion.png'];

const TASTE = ['liked.png', 'passed-over.png'];
const TASTE_ASK = `First, this person's taste, in ${TASTE.join(' and ')}. In each, every row is four frames of one film this person has watched: liked.png holds those they thought most of, passed-over.png those they thought least of. Work out what they respond to, which may not be what you respond to. Then predict which of the two new films THIS person would think more of.

`;
/** The pictures a judge gets in `dir`, in the order they are named to it. */
const picturesIn = dir => [...(fs.existsSync(path.join(dir, TASTE[0])) ? TASTE : []), ...PICTURES];

/** The question, the same words both ways round. `reasons` is the page's own list. */
export function judgePrompt(reasons, { files = true, taste = false } = {}) {
  return `${taste ? TASTE_ASK : ''}${taste && !files ? `Those two pictures come first. ` : ''}Two short silent films, FIRST and SECOND, as pictures.${files ? ` Open all four files in this folder: ${PICTURES.join(', ')}.` : ` ${taste ? 'Then four' : 'Four'} pictures follow in this order: ${PICTURES.join(', ')}.`}
A plain picture is twelve frames across the film, left to right, top to bottom. A "motion" picture is eight frames an eighth of a second apart: compare neighbours to see how it moves.

Which would a person stop and watch? Not which is tidier, more correct or more like the other. Then, for each on its own: would it make them say wow? Say yes rarely.

Then account for the loser. Name only what can be seen in the pictures.

Answer with this JSON and nothing else:
{"win": "first" or "second" or "tie" (rarely), "wow": [any of "first", "second"], "why": [one or two of ${reasons.map(r => `"${r}"`).join(', ')}], "has": "what the winner has that the loser lacks, under 20 words", "weakest": "the weakest thing in the loser, under 20 words", "frame": the number, 1 to 12, of the loser's frame that shows it best}`;
}

/** The last JSON object in a reply that names a win: models put words, fences or thoughts around it. */
export function parseAnswer(text, reasons) {
  const s = String(text ?? '');
  for (let end = s.lastIndexOf('}'); end >= 0; end = s.lastIndexOf('}', end - 1)) {
    for (let start = s.lastIndexOf('{', end); start >= 0; start = start ? s.lastIndexOf('{', start - 1) : -1) {
      let j;
      try { j = JSON.parse(s.slice(start, end + 1)); } catch { continue; }
      const win = String(j?.win ?? '').toLowerCase();
      if (!['first', 'second', 'tie'].includes(win)) continue;
      const list = (x, from) => [...new Set([x ?? []].flat().map(v => String(v).toLowerCase()).filter(v => from.includes(v)))];
      const words = x => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 240) : '');
      const frame = Math.round(Number(j.frame));
      return { win, wow: list(j.wow, ['first', 'second']), why: list(j.why, reasons).slice(0, 2), has: words(j.has), weakest: words(j.weakest), frame: frame >= 1 && frame <= 12 ? frame : null };
    }
  }
  return null;
}

/** One picture of the two answers: `one` saw a first, `two` saw b first. A clip must win both ways. */
export function joinAnswers(one, two) {
  const side = (ans, first, second) => (ans.win === 'first' ? first : ans.win === 'second' ? second : 'tie');
  const x = side(one, 'a', 'b'), y = side(two, 'b', 'a');
  const wowed = (ans, s, first) => ans.wow.includes(s === first ? 'first' : 'second');
  const wow = ['a', 'b'].filter(s => wowed(one, s, 'a') && wowed(two, s, 'b'));
  const asks = [one.win, two.win];
  if (x !== y) return { win: 'tie', wow, why: [], flipped: x !== 'tie' && y !== 'tie', asks };
  if (x === 'tie') return { win: 'tie', wow, why: [], asks };
  // A reason given both ways round first; then the first ask's own.
  const why = [...one.why.filter(r => two.why.includes(r)), ...one.why, ...two.why].filter((r, i, all) => all.indexOf(r) === i).slice(0, 2);
  const say = one.weakest ? one : two;
  return { win: x, wow, why, asks, ...(say.has ? { has: say.has } : {}), ...(say.weakest ? { weakest: say.weakest } : {}), ...(say.frame ? { frame: say.frame } : {}) };
}

/** Run a command with `input` on its stdin and give back its stdout; a command that hangs is stopped. */
function run(cmd, args, { cwd, input, timeout, shell = false, env }) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, shell, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '', late = false;
    const t = setTimeout(() => { late = true; p.kill('SIGKILL'); }, timeout);
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.stdin.on('error', () => {}); // a command that never reads its input closes the pipe on us
    p.on('error', e => { clearTimeout(t); reject(new Error(e.code === 'ENOENT' ? `${cmd} is not installed here` : e.message)); });
    p.on('close', code => {
      clearTimeout(t);
      if (late) reject(new Error(`no answer in ${Math.round(timeout / 1000)} s`));
      else if (code) reject(new Error((err.trim() || out.trim() || `exit ${code}`).split('\n').pop().slice(0, 300)));
      else resolve(out);
    });
    p.stdin.end(input);
  });
}

/**
 * Clips a person has already judged, best liked first, from folders: a finished
 * round with their `picks.json` saved in it, or a folder of clips with the
 * `ratings.json` a rating page made (`ratedClips` in watchduel.mjs reads both).
 * Here, the two pictures made of them for one pair.
 */
export function tasteSheets(rated, { a, b }, dir, ff, { most = 6 } = {}) {
  // Neither clip of the pair, nor another take of either: that would be telling, not teaching.
  const rest = rated.filter(c => c.entry !== a && c.entry !== b).sort((x, y) => y.liking - x.liking || x.file.localeCompare(y.file));
  const n = Math.min(most, Math.floor(rest.length / 2));
  if (n < 3) throw new Error(`duel: --taste needs at least six judged clips besides the pair's own (${rest.length} here)`);
  const strip = c => {
    if (c.strip && fs.existsSync(c.strip)) return c.strip;
    c.strip = path.join(dir.strips, `${rated.indexOf(c)}.png`);
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', c.file, '-vf', late(`${tonePre(toneKind(ff, c.file))}fps=${(4 / c.seconds).toFixed(5)},scale=288:162:force_original_aspect_ratio=decrease,pad=288:162:-1:-1,setsar=1,tile=4x1`), '-frames:v', '1', c.strip], { encoding: 'utf8' });
    if (r.status) throw new Error(`duel: no pictures of ${path.basename(c.file)} for --taste: ${(r.stderr || '').trim().split('\n').pop()}`);
    return c.strip;
  };
  [rest.slice(0, n), rest.slice(-n)].forEach((set, i) => {
    const r = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', ...set.flatMap(c => ['-i', strip(c)]), '-filter_complex', `vstack=inputs=${n}`, '-frames:v', '1', path.join(dir.to, TASTE[i])], { encoding: 'utf8' });
    if (r.status) throw new Error(`duel: the taste pictures could not be made: ${(r.stderr || '').trim().split('\n').pop()}`);
  });
}

/** `--judge`'s value as `{ name, ask(folder) }`; `ask` gives back the model's reply as text. */
export function judgeFrom(spec, reasons, { timeout = 240000 } = {}) {
  const s = String(spec).trim();
  if (s === 'claude') return { name: 'claude', ask: cwd => run(CLAUDE[0], CLAUDE.slice(1), { cwd, input: judgePrompt(reasons, { taste: picturesIn(cwd).length > 4 }), timeout }) };
  if (s.startsWith('ollama:')) {
    const model = s.slice(7), at = process.env.OLLAMA_HOST || '127.0.0.1:11434', url = `${/^https?:/.test(at) ? at : `http://${at}`}/api/chat`;
    if (!model) throw new Error('duel: --judge ollama:<model> needs the model\'s name');
    return { name: s, ask: async cwd => {
      const names = picturesIn(cwd), images = names.map(f => fs.readFileSync(path.join(cwd, f)).toString('base64'));
      let r;
      try { r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(timeout), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: false, format: 'json', messages: [{ role: 'user', content: judgePrompt(reasons, { files: false, taste: names.length > 4 }), images }] }) }); }
      catch (e) { throw new Error(e.name === 'TimeoutError' ? `no answer in ${Math.round(timeout / 1000)} s` : `Ollama is not answering at ${url}`); }
      if (!r.ok) throw new Error(`Ollama: ${(await r.text()).slice(0, 200)}`);
      return (await r.json()).message?.content ?? '';
    } };
  }
  // Their own command: the question on its stdin, the four pictures in its folder and named in REELREADER_PICTURES.
  return { name: path.basename((/^"([^"]+)"|^(\S+)/.exec(s) ?? []).slice(1).find(Boolean) ?? 'command'), ask: cwd => run(s, [], { cwd, shell: true, input: judgePrompt(reasons, { taste: picturesIn(cwd).length > 4 }), timeout, env: { ...process.env, REELREADER_PICTURES: picturesIn(cwd).map(f => path.join(cwd, f)).join('\n') } }) };
}

/**
 * Judge a finished round's pairs, `jobs` at a time. Writes `judge/picks.json`
 * after every pair, and a pair that judge has already answered is not asked
 * again: forty calls to somebody's paid account should not be spent twice
 * because the thirty-ninth failed.
 */
export async function judgeRound(dir, judge, { reasons, jobs = 4, quiet = false, taste = null, ff = '' } = {}) {
  const round = JSON.parse(fs.readFileSync(path.join(dir, 'duels.json'), 'utf8')), at = path.join(dir, 'judge'), file = path.join(at, 'picks.json');
  const pairs = round.pairs.filter(p => !p.repeat);
  // Taught and untaught are two judges: one's record says nothing of the other's.
  const name = taste ? `${judge.name}, shown your taste` : judge.name, strips = taste ? fs.mkdtempSync(path.join(os.tmpdir(), 'taste-')) : '';
  const missing = pairs.find(p => !fs.existsSync(path.join(at, `${p.pair}-A.png`)));
  if (missing) throw new Error(`duel: the round has no pictures for a judge (${missing.pair}); make it without --no-sheets`);
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const same = p => { const q = round.pairs.find(x => x.pair === p.pair); return q && q.a === p.a && q.b === p.b; };
  const picks = old?.judge === name && old.title === round.title ? old.picks.filter(same) : [], failed = [];
  const save = () => fs.writeFileSync(file, JSON.stringify({ reelreader: 'duels', title: round.title, judge: name, kind: 'model', ...(round.champion ? { champion: round.champion } : {}), clips: round.clips, pairs: round.pairs, picks: [...picks].sort((x, y) => x.pair.localeCompare(y.pair)) }, null, 1) + '\n');
  const askOnce = async (p, first, second) => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pair-'));
    try {
      [`${first}.png`, `${first}-motion.png`, `${second}.png`, `${second}-motion.png`].forEach((n, i) => fs.copyFileSync(path.join(at, `${p.pair}-${n}`), path.join(cwd, PICTURES[i])));
      if (taste) tasteSheets(taste, { a: round.clips[p.a].entry, b: round.clips[p.b].entry }, { strips, to: cwd }, ff);
      let why = '';
      for (let go = 0; go < 2; go++) {
        try { const got = parseAnswer(await judge.ask(cwd), reasons); if (got) return got; why = 'its answer was not the JSON asked for'; }
        catch (e) { why = e.message; if (/not installed|not answering/.test(why)) break; }
      }
      throw new Error(why);
    } finally { fs.rmSync(cwd, { recursive: true, force: true }); }
  };
  const todo = pairs.filter(p => !picks.some(x => x.pair === p.pair));
  let stop = false;
  const worker = async () => {
    for (let p = todo.shift(); p && !stop; p = todo.shift()) {
      try {
        const got = joinAnswers(...await Promise.all([askOnce(p, 'A', 'B'), askOnce(p, 'B', 'A')]));
        const loser = got.win === 'tie' ? null : round.clips[got.win === 'a' ? p.b : p.a];
        // Frame n of twelve sits n-1 twelfths into the clip the judge saw.
        picks.push({ pair: p.pair, a: p.a, b: p.b, ...got, ...(got.frame && loser?.seconds ? { at: +((got.frame - 1) * loser.seconds / 12).toFixed(1) } : {}) });
        save();
        if (!quiet) console.log(`[${picks.length}/${pairs.length}] ${p.pair}: ${got.flipped ? 'picked by side, so a tie' : got.win === 'tie' ? 'a tie' : `${got.win.toUpperCase()}${got.why.length ? `, ${got.why.join(' and ')}` : ''}`}`);
      } catch (e) {
        failed.push({ pair: p.pair, why: e.message });
        // Three in a row with nothing right is a judge that is not there, not three hard pairs.
        if (failed.length >= 3 && !picks.length) stop = true;
      }
    }
  };
  try { await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, todo.length)) }, worker)); }
  finally { if (strips) fs.rmSync(strips, { recursive: true, force: true }); }
  if (!picks.length) throw new Error(`duel: the judge ${judge.name} answered nothing: ${failed[0]?.why ?? 'no pairs'}`);
  save();
  return { file, picks, failed, of: pairs.length };
}
