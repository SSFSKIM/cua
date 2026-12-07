#!/usr/bin/env node
// The space-minimized cells (#664) on a GitHub-hosted macOS runner: ci-kit gate `space-minimized` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here. This
// sets the stage (./focus-space-stage.mjs: the Electron fixture on its key-log page, whose tab row and log the rows read;
// the AppKit checkbox fixture; the window tool, which minimizes, puts a window fullscreen and switches Spaces from outside
// the engine) and hands the cells to ./focus-space-device.mjs spaceMinimizedCheck, judged by ./focus-space-checks.mjs
// spaceMinimizedVerdict.
//
//   node scripts/native-matrix/space-minimized-hosted.mjs --out <dir>
//
// Writes <dir>/report.json, <dir>/report.md and <dir>/keylog.jsonl. Exit 0 PASS, 1 FAIL, 3 NO VERDICT, 2 refused or a
// setup step failed.
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {spaceMinimizedVerdict} from './focus-space-checks.mjs';
import {spaceMinimizedCheck} from './focus-space-device.mjs';
import {engineFor, launchAppKitFixture, launchKeylogFixture, sleep, stage, stopEngine, until, windowTool} from './focus-space-stage.mjs';

export function render(report) {
  const v = report.verdict;
  const lines = [`# space-minimized (#664): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.fixture) lines.push(`- Electron fixture ${report.fixture.electronVersion} (source ${report.fixture.sourceHash})`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  if (report.steps?.tabs?.nodes) lines.push(`- tab nodes: ${JSON.stringify(report.steps.tabs.nodes)}`);
  if (v) for (const [name, row] of Object.entries(v.rows)) lines.push(`- ${name}: ${row.result}${row.why ? ` (${row.why})` : ''} ${JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => !['result', 'why'].includes(k))))}`);
  return `${lines.join('\n')}\n`;
}

// The report's steps without the window tool's whole readings (kept: the pinned window, the front, the current Space)
// or the key-log lines.
const slimInfo = info => (info && typeof info === 'object' && 'displays' in info ? {at: info.at, pinned: info.pinned, windows: info.windows, frontmost: info.frontmost,
  current: info.displays?.[0]?.current ?? null, spaces: (info.displays ?? []).flatMap(d => (d.spaces ?? []).map(s => s.id))} : info);
export const slim = steps => JSON.parse(JSON.stringify(steps, (key, value) => (key === 'lines' && Array.isArray(value) ? `${value.length} lines` : slimInfo(value))));

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: space-minimized-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the space-minimized cells');
  const {out, scratch, home, report, finish} = stage({name: 'space-minimized', issue: 664, out: values.out});
  let engine = null, fixture = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const tool = windowTool(scratch);
    const appKit = await launchAppKitFixture(scratch);
    fixture = await launchKeylogFixture(scratch);
    report.fixture = {electronVersion: fixture.electronVersion, sourceHash: fixture.sourceHash, pid: fixture.pid};
    await sleep(1_500);
    const io = {client: engine.client, control: fixture.control, keylog: fixture.keylog, tool: tool.call, appKitState: appKit.state, activateFixture: fixture.activate, until, now: Date.now, sleep};
    const check = await spaceMinimizedCheck({record: {fixture: {app: fixture.app, pid: fixture.pid}, appKit: {app: appKit.app, pid: appKit.pid}}, io});
    report.verdict = spaceMinimizedVerdict(check.steps);
    report.steps = slim(check.steps);
    return finish({PASS: 0, FAIL: 1}[report.verdict.result] ?? 3, render);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    return finish(2, render);
  } finally {
    if (fixture) try { fs.copyFileSync(fixture.logFile, join(out, 'keylog.jsonl')); } catch {}
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
