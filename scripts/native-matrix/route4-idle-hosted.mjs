#!/usr/bin/env node
// The route4-idle cell (#655) on a GitHub-hosted macOS runner: ci-kit gate `route4-idle` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here (as
// sitting E's approved lane does, scripts/accept/macos-default-selection-hosted.sh). This sets the stage and hands the
// cell to ./residue-device.mjs route4IdleCheck, judged by ./residue-checks.mjs route4IdleVerdict:
//   - engine.json in the home gives the fixture's bundle id route 4; the approval's engine is stopped, so the next
//     launch (`open --env HOME=<home>`, the route4 cell's way) reads it;
//   - the runner record the keystroke probe requires (ruling 1392) is written where the probe reads it, the runner
//     user's own home (NSHomeDirectory ignores HOME; the first dispatch's probes all refused on the venue), which only
//     a GitHub-hosted VM reaches;
//   - the fixture (./fixtures/route4-idle-fixture.swift) built into a bundle, signed ad hoc and launched in the
//     background; then the person's TextEdit, on an empty document of the run's, opened in front, with the system's
//     typing aids off on this throwaway VM (inline prediction, completion, the input-source indicator, autocorrection):
//     their small windows over the document take the front from the keystroke probe's named window (run 47628514773).
//
//   node scripts/native-matrix/route4-idle-hosted.mjs --out <dir>
//
// Writes <dir>/report.json and <dir>/report.md. Exit 0 PASS, 1 FAIL, 3 NO VERDICT (the cell did not run as planned),
// 2 refused or a setup step failed.
import {execFileSync, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {homedir, userInfo} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {assertGithubHosted, runnerRecord, runnerRecordPath, vmIdentity} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {enginePids, frontWindow, frontmostProcess, runningApps, windowOrder} from '../repl-parity/scenes-mac-device.mjs';
import {engineClientFor} from './goldens-device.mjs';
import {awaitProbe, launchProbe} from './live-device.mjs';
import {route4IdleVerdict} from './residue-checks.mjs';
import {route4IdleCheck} from './residue-device.mjs';

export const FIXTURE_BUNDLE_ID = 'dev.cua.route4-idle-fixture';
const FIXTURE_SOURCE = fileURLToPath(new URL('./fixtures/route4-idle-fixture.swift', import.meta.url));
const CUA = fileURLToPath(new URL('../../bin/cua.mjs', import.meta.url));
const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(250);
  }
}

// The fixture's bundle under `dir`: compiled, its Info.plist naming FIXTURE_BUNDLE_ID, signed ad hoc. -> its path.
function buildFixture(dir) {
  const app = join(dir, 'Route4IdleFixture.app'), macos = join(app, 'Contents/MacOS');
  fs.mkdirSync(macos, {recursive: true});
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'route4-idle-fixture'), FIXTURE_SOURCE], {stdio: 'inherit', timeout: 300_000});
  fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${FIXTURE_BUNDLE_ID}</string>
<key>CFBundleName</key><string>Route4IdleFixture</string>
<key>CFBundleExecutable</key><string>route4-idle-fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'inherit'});
  return app;
}

const stopEngine = () => spawnSync(process.execPath, [CUA, 'engine', 'stop', '--json'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000});

function render(report) {
  const v = report.verdict;
  const lines = [`# route4-idle (#655): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  if (v) {
    if (v.invalid) lines.push(`- no verdict: ${v.invalid}`);
    for (const [name, held] of Object.entries(v.outcome.checks)) lines.push(`- ${name}: ${held ? 'held' : 'FAILED'}`);
    lines.push(`- refusal's reading: ${JSON.stringify(v.outcome.refusalReading)} (the click ${v.outcome.clickIntoTypingMs} ms after the first piece was posted)`);
    lines.push(`- control readings: ${JSON.stringify(v.outcome.controlReadings)}; each click's events ${JSON.stringify(v.outcome.controlWindowsMs)} ms after the engine's previous posting`);
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: route4-idle-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the route4-idle cell');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'route4-idle');
  fs.mkdirSync(out, {recursive: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'route4-idle', issue: 655, home, result: null};
  const finish = code => {
    report.result = {0: 'PASS', 1: 'FAIL', 3: 'NO VERDICT'}[code] ?? 'SETUP FAILED';
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
    process.stdout.write(render(report));
    return code;
  };
  let client = null;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    const bundle = fs.realpathSync(installed.bundlePath);
    const underHome = args => ['-n', '-g', '--env', `HOME=${home}`, ...args];
    // The probe's venue (ruling 1392): this VM in this boot, recorded in the runner user's home, where it reads it.
    const vm = vmIdentity();
    if (!vm) throw new Error('this VM\'s identity could not be read');
    const record = runnerRecord(process.env, {install: {home, release: 'none (the route4-idle cell installs no runtime)'}, engine: {bundle, build: installed.build, engineVersion: installed.engineVersion},
      vm: {id: `route4-idle-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`, ...vm}});
    const recordPath = runnerRecordPath(userInfo().homedir);
    fs.mkdirSync(join(recordPath, '..'), {recursive: true});
    fs.writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    fs.mkdirSync(join(home, '.config/cua'), {recursive: true, mode: 0o700});
    fs.writeFileSync(join(home, '.config/cua/engine.json'), `${JSON.stringify({routes: {[FIXTURE_BUNDLE_ID]: 4}})}\n`, {mode: 0o600});
    report.engineStopBefore = stopEngine().status;
    const fixtureApp = buildFixture(scratch), fixtureText = join(scratch, 'fixture.txt');
    fs.rmSync(fixtureText, {force: true});
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', fixtureApp, '--args', fixtureText], {stdio: 'ignore', timeout: 15_000});
    const fixturePid = await waitFor(() => fs.existsSync(fixtureText) && runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the fixture did not start');
    for (const [domain, key] of [['-g', 'NSAutomaticInlinePredictionEnabled'], ['-g', 'NSAutomaticTextCompletionEnabled'], ['-g', 'NSAutomaticSpellingCorrectionEnabled'],
      ['kCFPreferencesAnyApplication', 'TSMLanguageIndicatorEnabled']]) execFileSync('/usr/bin/defaults', ['write', domain, key, '-bool', 'false'], {stdio: 'ignore', timeout: 15_000});
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(1_500);  // its document window drawn and key
    client = engineClientFor(installed.bundlePath, {open: app => execFileSync('/usr/bin/open', underHome(['-a', app]), {stdio: 'ignore', timeout: 15_000})});
    const io = {
      client, now: Date.now, sleep,
      frontmost: () => frontmostProcess(),
      frontWindow: () => frontWindow({skipPids: enginePids()}),
      windowOrder: () => windowOrder(),
      // launchProbe's own `open -n -g …`, the disposable home passed to the probe as its HOME.
      probeLaunch: args => launchProbe(bundle, args, {exec: (command, given, options) => {
        if (command !== '/usr/bin/open' || given[0] !== '-n' || given[1] !== '-g') throw new Error('an unexpected probe launch');
        return execFileSync(command, underHome(given.slice(2)), options);
      }}),
      probeAwait: handle => awaitProbe(handle),
      fixtureText: () => fs.readFileSync(fixtureText, 'utf8'),
    };
    const check = await route4IdleCheck({record: {fixture: {app: fixtureApp, bundleId: FIXTURE_BUNDLE_ID, pid: fixturePid}, textEdit: {app: TEXTEDIT_APP, pid: textEditPid}}, io});
    report.steps = check.steps;
    if (check.problem) { report.problem = check.problem; return finish(3); }
    report.verdict = route4IdleVerdict(check.steps);
    return finish(!report.verdict.valid ? 3 : report.verdict.ok ? 0 : 1);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    return finish(2);
  } finally {
    try { await client?.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
