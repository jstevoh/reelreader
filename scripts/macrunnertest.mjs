#!/usr/bin/env node
/**
 * `node scripts/macrunnertest.mjs`: the probe that decides whether a CI run
 * sends parts to the owner's Mac (scripts/macrunner.mjs, docs/mac-runner.md)
 * says yes only when the Mac is awake and has room.
 *
 * Known answers, from what went wrong on 2026-12-05: a heartbeat measured
 * against the wrong clock skipped an awake Mac (PR #52), and a Mac that every
 * run sent its parts to piled up two hours of queue (PR #63). The second is
 * held here on the counting itself: other runs' Mac jobs waiting, or every
 * runner busy, is "no"; this run's own jobs, and jobs on GitHub's machines,
 * do not count. The command's own answers (no heartbeat, a stale one, set
 * aside) are run as CI runs it, with no network and no token.
 *
 * And the workflow's two clocks (R-406): a part that waits for a film on the
 * Mac must not spend the tests' time doing it. #122's eight parts were
 * cancelled at 30 minutes with no test failed, some before a test began.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { macLoad, hasRoom, LABEL } from './macrunner.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

const mac = status => ({ status, labels: ['self-hosted', LABEL] });
const hosted = status => ({ status, labels: ['ubuntu-latest'] });
const idle = macLoad([[1, [hosted('in_progress'), mac('completed')]]], 9);
check('an idle Mac has room', hasRoom(idle), JSON.stringify(idle));
const queued = macLoad([[1, [mac('in_progress')]], [2, [mac('queued')]]], 9);
check('a Mac job of another run waiting for a runner: no room', !hasRoom(queued), JSON.stringify(queued));
const full = macLoad([[1, [mac('in_progress'), mac('in_progress')]], [2, [mac('in_progress')]]], 9);
check('three running on three runners: no room', !hasRoom(full, 3) && hasRoom(full, 4), JSON.stringify(full));
const self = macLoad([[9, [mac('queued'), mac('queued')]], [1, [mac('in_progress')]]], 9);
check("this run's own Mac jobs do not count against it", hasRoom(self) && self.waiting === 0 && self.running === 1, JSON.stringify(self));
const busyGitHub = macLoad([[1, Array(12).fill(hosted('queued'))]], 9);
check("jobs queued for GitHub's machines do not count", hasRoom(busyGitHub), JSON.stringify(busyGitHub));

const run = env => spawnSync(process.execPath, [path.join(HERE, 'macrunner.mjs')], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' }).stdout;
const now = Math.round(Date.now() / 1000);
check('no heartbeat: mac=false', /mac=false/.test(run({})));
check('a heartbeat 15 minutes old: mac=false', /mac=false[\s\S]*$/.test(run({ MAC_RUNNER_SEEN: String(now - 900) })) && /min before now/.test(run({ MAC_RUNNER_SEEN: String(now - 900) })));
check('set aside by MAC_RUNNER_OFF=1: mac=false', /MAC_RUNNER_OFF[\s\S]*mac=false/.test(run({ MAC_RUNNER_SEEN: String(now), MAC_RUNNER_OFF: '1' })));
check('awake but no token to count the queue: mac=false, never a guess', /no token[\s\S]*mac=false/.test(run({ MAC_RUNNER_SEEN: String(now - 30) })));
check('not a time: mac=false', /not a time[\s\S]*mac=false/.test(run({ MAC_RUNNER_SEEN: 'soon' })));

// The Mac job in test.yml: the job's limit holds the longest wait (two hours) and the tests' own limit, which stays 30.
const yml = fs.readFileSync(path.join(HERE, '..', '.github', 'workflows', 'test.yml'), 'utf8').replace(/\r/g, ''), macJob = /\n  test-mac:\n([\s\S]*?)(?=\n  [\w-]+:\n|$)/.exec(yml)?.[1] ?? '';
const job = +(/^    timeout-minutes: (\d+)/m.exec(macJob)?.[1] ?? NaN), tests = +(/testparts\.mjs[^\n]*\n        timeout-minutes: (\d+)/.exec(macJob)?.[1] ?? NaN);
check('a wait for a film does not spend the tests\' time: the job holds two hours more than the tests', tests === 30 && job >= 120 + tests, `job ${job} min, tests ${tests} min`);

console.log(`\n${total - failed}/${total} probe checks passed`);
process.exit(failed ? 1 : 0);
