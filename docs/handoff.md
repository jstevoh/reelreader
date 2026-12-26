# Two tools on one repository

Work here comes from Claude Code (branches `claude/…`) and from Antigravity (branches
`antigravity/…`), as it does in ChromaGlass, whose arrangement this is, cut down to what
reelreader needs (the owner, 2026-12-26). Neither tool can see the other's conversation, so
what is not in a branch, a pull request or `PLAN.md` never happened.

## Who takes what

**Antigravity builds everything that has a number to hit**, and finds more of it: a read that is
wrong on a made clip, a time that drifts, a new measure with a known answer, a slow read to make
quicker with the same output, a crash on an odd file, check lines for a rule no test holds, and
the docs that go with any of these. New gaps take their item's id and a letter (`R-385a`), and
a scout's own finds `AG-<month, day and run><letter>`, so jobs side by side never take one number.

**Claude Code keeps** the briefs; anything open-ended (what to measure when a person says one
clip is better); fits, ratings and bars set from real footage; a line already in a test; the
skill, the agent and the commands people install; CI, versions and releases; and reviews.

## How a job runs

1. A brief names the item, the branch, the files it may touch, the fault, and the number to hit.
   A Claude session writes it from an open `PLAN.md` item, or a **scout** does: an Antigravity job
   that writes no code and looks, in turn, at the open plan items, at what the tool misreads on
   made clips, and at rules no test holds. Scouts run when fewer than four briefs wait, so the
   queue fills itself. A scout's brief may name only the reads (`scripts/watch*.mjs`), their
   tests, `docs/*.md` and the lists in `package.json`.
2. The queue, on the owner's Mac, gives Antigravity a fresh clone on its branch: up to three jobs
   at once, fewer while ChromaGlass is using the machine. It holds while six of its pull requests
   are open, and never has two jobs in one source file.
3. Antigravity opens a draft pull request and stops. A script on the Mac, with no model in it,
   watches CI. A red goes back to Antigravity twice, then once to a second model; if it is
   still red the pull request is labelled `owed-claude`.
4. A green one is merged by that script, except where the next section says it waits.

## What waits for a Claude session

A green pull request gets the label `review-owed`, and is not merged, when it changes, moves
or deletes a line already in a test or its data; touches `.github/`, a repository tool
(`repotest`, `agentfiles`, `skillzip`, `releasewait`, the Mac runner's), a plugin file, the
skill, the agent, a command, `bin/` or `directory/`; changes `package.json` beyond `files` and
the test list; or touches `CLAUDE.md` or `AGENTS.md`. One outside its brief's files, or over
1,200 lines, waits too. Lines added to a test do not: a new measure needs its check.

At the start of a session, look for both labels among the open pull requests. For
`review-owed`, read the diff, run the test it names, and either squash-merge it pinned to the
head you read, or say what to change. For `owed-claude`, finish it on its own branch, or close
it and write what is left into its plan item. Take the label off when you are done.

## What a pull request's body says

```
Plan item: R-385
Done: a sentence or two
Measured: each command and, in backticks beside it, the line it printed, before and after
Left: the next step, or none
Failed: what was tried and did not work, and why, or none
```
