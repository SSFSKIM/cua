#!/usr/bin/env node
// The focus-anchor cells (#663) on a GitHub-hosted macOS runner: ci-kit gate `focus-anchor` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here. This sets
// the stage (./focus-space-stage.mjs) and hands the cells (the palette race, its route-3 and autofocus controls; the
// click-armed settle's late move, its two no-arm controls and the Bold click measured) to
// ./focus-space-device.mjs focusAnchorCheck, judged by ./focus-space-checks.mjs focusAnchorVerdict: the Electron fixture
// on its key-log page, launched first; then the person's TextEdit, on an empty document of the run's, opened in front
// with the system's typing aids off, the fixture behind it as MAWS was behind the owner's app.
//
//   node scripts/native-matrix/focus-anchor-hosted.mjs --out <dir>
//
// Writes <dir>/report.json, <dir>/report.md and <dir>/keylog.jsonl (the fixture's whole key log). Exit 0 PASS, 1 FAIL,
// 3 NO VERDICT (a row without a valid sample), 2 refused or a setup step failed.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess} from '../repl-parity/scenes-mac-device.mjs';
import {focusAnchorVerdict} from './focus-space-checks.mjs';
import {focusAnchorCheck} from './focus-space-device.mjs';
import {engineFor, launchKeylogFixture, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';

// The report keeps the judged rows and each step without its key-log lines (kept whole in keylog.jsonl).
export const slim = steps => JSON.parse(JSON.stringify(steps, (key, value) => (key === 'lines' && Array.isArray(value) ? `${value.length} lines` : value)));

export function render(report) {
  const v = report.verdict;
  const lines = [`# focus-anchor (#663): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.fixture) lines.push(`- Electron fixture ${report.fixture.electronVersion} (source ${report.fixture.sourceHash})`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [name, step] of Object.entries(report.steps ?? {})) if (step?.problem) lines.push(`- ${name} stopped: ${step.problem}`);
  if (v) {
    for (const [name, row] of Object.entries(v.rows)) lines.push(`- ${name}: ${row.result}${row.why ? ` (${row.why})` : ''} ${JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => !['result', 'why'].includes(k))))}`);
    for (const [name, attempts] of Object.entries(v.detail)) attempts.forEach((a, i) => lines.push(`  - ${name} ${i + 1}: ${a.valid ? (a.held ? 'held' : 'FAILED') : `no verdict (${a.invalid})`} ${JSON.stringify(Object.fromEntries(Object.entries(a).filter(([k]) => !['valid', 'held', 'invalid'].includes(k))))}`));
    // D1's click-plus-keys times, measured for the PR body, not judged.
    if (v.measured) {
      lines.push('', '## Measured: a click, then type_text at once (ms from the click\'s arrival; median / max of n)');
      for (const [name, m] of Object.entries(v.measured)) {
        const s = x => (x ? `${x.median} / ${x.max} (n ${x.n})` : 'none');
        lines.push(`- ${name}: click plus keys ${s(m.clickPlusKeysMs)}; first key ${s(m.firstKeyMs)}; settle ${s(m.settleMs)}${m.totals ? `; held ${m.held}/${m.of}, totals ${m.totals.join(', ')}` : ''}${m.problem ? ` (stopped: ${m.problem})` : ''}`);
      }
      (v.measured.bold?.attempts ?? []).forEach((a, i) => lines.push(`  - bold ${i + 1}: ${JSON.stringify(a)}`));
    }
  }
  // Each click attempt's phases on the engine's clock (ms), in the log as well as the report: ci-kit uploads a gate's
  // artifacts only when it fails.
  const clicks = ['clickReply', 'clickField', 'clickEditor', 'clickBold', 'fieldTiming'].flatMap(name => (report.steps?.[name]?.attempts ?? []).map((a, i) => [name, i, a]));
  if (clicks.length) lines.push('', '## Phases (ms)');
  for (const [name, i, a] of clicks) {
    const c = a.click?.meta ?? {}, t = a.type?.meta ?? {}, d = (x, y) => (Number.isFinite(x) && Number.isFinite(y) ? Math.round(x - y) : null);
    lines.push(`- ${name} ${i + 1} ${a.by}: clickToFirstPost ${d(c.startedAt, c.receivedAt)} clickToLastPost ${d(c.endedAt, c.receivedAt)} lastPostToAnswer ${d(a.clickAnsweredAt, c.endedAt)}`
      + ` answerToType ${d(t.receivedAt, a.clickAnsweredAt)} typeToFirstKey ${d(t.startedAt, t.receivedAt)} keys ${d(t.endedAt, t.startedAt)} total ${d(t.endedAt, c.receivedAt)}`
      + ` plan ${c.elementClick?.plan ?? '-'} settle ${JSON.stringify(t.focusSettle ?? null)}`);
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: focus-anchor-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the focus-anchor cells');
  const {out, scratch, home, report, finish} = stage({name: 'focus-anchor', issue: 663, out: values.out});
  let engine = null, fixture = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    fixture = await launchKeylogFixture(scratch);
    report.fixture = {electronVersion: fixture.electronVersion, sourceHash: fixture.sourceHash, pid: fixture.pid};
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(1_500);  // its document window drawn and key
    const textEditInFront = () => frontmostProcess()?.pid === textEditPid;
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true, mode: 0o700});
    const io = {
      client: engine.client, now: Date.now, sleep, control: fixture.control, keylog: fixture.keylog, textEditInFront, screenshots,
      frontTextEdit: async () => { execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000}); await waitFor(textEditInFront, 'TextEdit did not come to the front', 10_000); await sleep(500); },
    };
    const check = await focusAnchorCheck({record: {fixture: {app: fixture.app, pid: fixture.pid}}, io});
    report.verdict = focusAnchorVerdict(check.steps);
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
