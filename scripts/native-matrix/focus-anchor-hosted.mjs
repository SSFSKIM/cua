#!/usr/bin/env node
// The focus-anchor cells (#663) on a GitHub-hosted macOS runner: ci-kit gate `focus-anchor` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here. This sets
// the stage (./focus-space-stage.mjs) and hands the cells to ./focus-space-device.mjs focusAnchorCheck, judged by
// ./focus-space-checks.mjs focusAnchorVerdict:
//   - the runner record the keystroke probe requires (ruling 1392), in the runner user's own home, where it reads it;
//   - the Electron fixture on its key-log page, launched first; then the person's TextEdit, on an empty document of the
//     run's, opened in front with the system's typing aids off, the fixture behind it as MAWS was behind the owner's app;
//   - the window tool, whose poll of the fixture's focused element measures when a page's focus move reaches
//     Accessibility.
//
//   node scripts/native-matrix/focus-anchor-hosted.mjs --out <dir>
//
// Writes <dir>/report.json, <dir>/report.md and <dir>/keylog.jsonl (the fixture's whole key log). Exit 0 PASS, 1 FAIL,
// 3 NO VERDICT (a row without a valid sample), 2 refused or a setup step failed.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {userInfo} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted, runnerRecord, runnerRecordPath, vmIdentity} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {enginePids, frontWindow, frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {textArea} from './live-checks.mjs';
import {awaitProbe, launchProbe} from './live-device.mjs';
import {focusAnchorVerdict} from './focus-space-checks.mjs';
import {focusAnchorCheck} from './focus-space-device.mjs';
import {engineFor, launchKeylogFixture, sleep, stage, stopEngine, typingAidsOff, waitFor, windowTool} from './focus-space-stage.mjs';

const TEXTEDIT_APP = '/System/Applications/TextEdit.app';

// The report keeps the judged rows and each step without its key-log lines and focus polls (kept whole in keylog.jsonl).
export const slim = steps => JSON.parse(JSON.stringify(steps, (key, value) => ((key === 'lines' || key === 'watch' || key === 'after') && Array.isArray(value) ? `${value.length} lines` : value)));

export function render(report) {
  const v = report.verdict;
  const lines = [`# focus-anchor (#663): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.fixture) lines.push(`- Electron fixture ${report.fixture.electronVersion} (source ${report.fixture.sourceHash})`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [name, step] of Object.entries(report.steps ?? {})) if (step?.problem) lines.push(`- ${name} stopped: ${step.problem}`);
  if (v) {
    for (const [name, row] of Object.entries(v.rows)) lines.push(`- ${name}: ${row.result}${row.why ? ` (${row.why})` : ''} ${JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => !['result', 'why'].includes(k))))}`);
    for (const [name, attempts] of Object.entries(v.detail)) attempts.forEach((a, i) => lines.push(`  - ${name} ${i + 1}: ${a.valid ? (a.held ? 'held' : 'FAILED') : `no verdict (${a.invalid})`} ${JSON.stringify(Object.fromEntries(Object.entries(a).filter(([k]) => !['valid', 'held', 'invalid'].includes(k))))}`));
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: focus-anchor-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the focus-anchor cells');
  const {out, scratch, home, report, finish} = stage({name: 'focus-anchor', issue: 663, out: values.out});
  let engine = null, fixture = null, second = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const vm = vmIdentity();
    if (!vm) throw new Error('this VM\'s identity could not be read');
    const record = runnerRecord(process.env, {install: {home, release: 'none (the focus-anchor cells install no runtime)'}, engine: {bundle: engine.bundle, build: engine.installed.build, engineVersion: engine.installed.engineVersion},
      vm: {id: `focus-anchor-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`, ...vm}});
    const recordPath = runnerRecordPath(userInfo().homedir);
    fs.mkdirSync(join(recordPath, '..'), {recursive: true});
    fs.writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);

    const tool = windowTool(scratch);
    fixture = await launchKeylogFixture(scratch);
    report.fixture = {electronVersion: fixture.electronVersion, sourceHash: fixture.sourceHash, pid: fixture.pid};
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(1_500);  // its document window drawn and key
    const top = frontWindow({skipPids: enginePids()})?.topWindow;
    if (top?.ownerPid !== textEditPid || !top?.bounds) throw new Error('TextEdit\'s document window was not the front window');
    const textEditInFront = () => frontmostProcess()?.pid === textEditPid;
    const io = {
      client: engine.client, secondClient: () => (second ??= engine.newClient()), now: Date.now, sleep,
      control: fixture.control, keylog: fixture.keylog, activateFixture: fixture.activate,
      watchFocus: (pid, intervalMs, durationMs) => tool.watch(pid, intervalMs, durationMs),
      textEditInFront,
      frontTextEdit: async () => { execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000}); await waitFor(textEditInFront, 'TextEdit did not come to the front', 10_000); await sleep(500); },
      textEditLength: async () => {
        try { const value = textArea((await engine.client.execute('get_app_state', {app: TEXTEDIT_APP, includeScreenshot: false})).result)?.value; return typeof value === 'string' ? value.length : null; }
        catch { return null; }
      },
      // launchProbe's own `open -n -g …`, the disposable home passed to the probe as its HOME.
      probeLaunch: args => launchProbe(engine.bundle, args, {exec: (command, given, options) => {
        if (command !== '/usr/bin/open' || given[0] !== '-n' || given[1] !== '-g') throw new Error('an unexpected probe launch');
        return execFileSync(command, engine.underHome(given.slice(2)), options);
      }}),
      probeAwait: handle => awaitProbe(handle),
    };
    const check = await focusAnchorCheck({record: {fixture: {app: fixture.app, pid: fixture.pid}, textEdit: {app: TEXTEDIT_APP, pid: textEditPid, bounds: top.bounds}}, io});
    report.verdict = focusAnchorVerdict(check.steps);
    report.steps = slim(check.steps);
    return finish({PASS: 0, FAIL: 1}[report.verdict.result] ?? 3, render);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    return finish(2, render);
  } finally {
    if (fixture) try { fs.copyFileSync(fixture.logFile, join(out, 'keylog.jsonl')); } catch {}
    try { engine?.client.close(); } catch {}
    try { second?.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
