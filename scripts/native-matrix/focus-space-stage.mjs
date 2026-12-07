// The stage #663 and #664's hosted cells share (./focus-anchor-hosted.mjs, ./space-minimized-hosted.mjs), on a
// GitHub-hosted macOS runner after the run's own engine is built and approved in a disposable home that is $HOME here (as
// route4-idle's gate does): the Electron fixture on its key-log page (./fixtures/electron-fixture.mjs KEYLOG_SWITCH) with
// its log and control file, the harness's window tool (./window-tool.swift) and the AppKit checkbox fixture
// (./fixtures/appkit-check-fixture.swift) compiled into the run's scratch, and the engine client and report plumbing.
import {execFile, execFileSync, spawn, spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {FIXTURE_BUNDLE_ID, FIXTURE_CONTROL_FILE, FIXTURE_KEYLOG_FILE, FOCUS_SWITCH, KEYLOG_SWITCH, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {engineClientFor} from './goldens-device.mjs';

const CUA = fileURLToPath(new URL('../../bin/cua.mjs', import.meta.url));
const WINDOW_TOOL = fileURLToPath(new URL('./window-tool.swift', import.meta.url));
const APPKIT_FIXTURE = fileURLToPath(new URL('./fixtures/appkit-check-fixture.swift', import.meta.url));
export const APPKIT_BUNDLE_ID = 'dev.cua.appkit-check-fixture';
// The fixture's frame: inside x 0-822 (the strip replayd's capture alerts leave clear at 1920x1080) and a 1024x768 display.
export const KEYLOG_BOUNDS = Object.freeze({x: 0, y: 60, width: 760, height: 640});
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const run = promisify(execFile);

export async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(250);
  }
}
export async function until(test, boundMs) {
  for (const t0 = Date.now(); ;) {
    if (await test()) return true;
    if (Date.now() - t0 >= boundMs) return false;
    await sleep(200);
  }
}

export const stopEngine = () => spawnSync(process.execPath, [CUA, 'engine', 'stop', '--json'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000});

// The run's scratch, out directory and report writer. -> {out, scratch, home, report, finish(code, render)}.
export function stage({name, issue, out}) {
  const home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, name);
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: name, issue, home, result: null};
  const finish = (code, render) => {
    report.result = {0: 'PASS', 1: 'FAIL', 3: 'NO VERDICT'}[code] ?? 'SETUP FAILED';
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
    process.stdout.write(render(report));
    return code;
  };
  return {out, scratch, home, report, finish};
}

// The approved engine and a client whose first request starts it under the home (`open --env HOME=<home>`), the
// approval's engine stopped first so the run's starts clean. -> {installed, bundle, client, newClient, underHome}.
export function engineFor(home) {
  const installed = installedEngine();
  if (!installed) throw new Error(`no approved engine under ${home}`);
  const underHome = args => ['-n', '-g', '--env', `HOME=${home}`, ...args];
  stopEngine();
  // Each client is its own connection to the one engine (a second session's, for #663's two-connection row).
  const newClient = () => engineClientFor(installed.bundlePath, {open: app => execFileSync('/usr/bin/open', underHome(['-a', app]), {stdio: 'ignore', timeout: 15_000})});
  return {installed, bundle: fs.realpathSync(installed.bundlePath), client: newClient(), newClient, underHome};
}

// The system's typing aids off on this throwaway VM (inline prediction, completion, autocorrection, the input-source
// indicator): their small windows take the front from a keystroke probe's named window (route4-idle, run 47628514773).
export function typingAidsOff() {
  for (const [domain, key] of [['-g', 'NSAutomaticInlinePredictionEnabled'], ['-g', 'NSAutomaticTextCompletionEnabled'], ['-g', 'NSAutomaticSpellingCorrectionEnabled'],
    ['kCFPreferencesAnyApplication', 'TSMLanguageIndicatorEnabled']]) execFileSync('/usr/bin/defaults', ['write', domain, key, '-bool', 'false'], {stdio: 'ignore', timeout: 15_000});
}

// The window tool compiled into `dir`. -> {path, call(args) -> JSON, watch(pid, intervalMs, durationMs) -> {ready, done}}.
export function windowTool(dir) {
  const path = join(dir, 'window-tool');
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', path, WINDOW_TOOL], {stdio: 'inherit', timeout: 300_000});
  const call = args => JSON.parse(execFileSync(path, args.map(String), {encoding: 'utf8', timeout: 15_000}));
  const watch = (pid, intervalMs, durationMs) => {
    const child = spawn(path, ['watch', String(pid), String(intervalMs), String(durationMs)], {stdio: ['ignore', 'pipe', 'ignore']});
    const rows = [];
    let buffer = '', signalReady;
    const ready = new Promise(resolve => { signalReady = resolve; setTimeout(resolve, 3_000); });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      for (let i; (i = buffer.indexOf('\n')) >= 0;) {
        const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
        let row; try { row = JSON.parse(line); } catch { continue; }
        if (row.ready) signalReady(); else if (!row.done) rows.push(row); else rows.summary = row;
      }
    });
    const done = new Promise(resolve => child.on('close', () => resolve(rows)));
    return {ready, done};
  };
  return {path, call, watch};
}

// The AppKit checkbox fixture built, signed ad hoc and launched in the background. -> {app, pid, state() -> '0'|'1'|null}.
export async function launchAppKitFixture(dir) {
  const app = join(dir, 'AppKitCheckFixture.app'), macos = join(app, 'Contents/MacOS'), stateFile = join(dir, 'appkit-check.txt');
  fs.mkdirSync(macos, {recursive: true});
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'appkit-check-fixture'), APPKIT_FIXTURE], {stdio: 'inherit', timeout: 300_000});
  fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${APPKIT_BUNDLE_ID}</string>
<key>CFBundleName</key><string>AppKitCheckFixture</string>
<key>CFBundleExecutable</key><string>appkit-check-fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'inherit'});
  fs.rmSync(stateFile, {force: true});
  execFileSync('/usr/bin/open', ['-n', '-g', '-a', app, '--args', stateFile], {stdio: 'ignore', timeout: 15_000});
  const pid = await waitFor(() => fs.existsSync(stateFile) && runningApps(APPKIT_BUNDLE_ID)[0]?.pid, 'the AppKit fixture did not start');
  const state = () => { try { return fs.readFileSync(stateFile, 'utf8').trim(); } catch { return null; } };
  return {app, pid, state};
}

// The Electron fixture built (its cache in the run's scratch) and launched on its key-log page, its window made its
// app's key window (FOCUS_SWITCH), the page's `ready` line awaited. -> {app, pid, userData, keylog() -> every line so
// far, control(op, args) -> the page's `control` line, activate() -> the time `open -a` was called}.
export async function launchKeylogFixture(dir) {
  const built = buildElectronFixture({cacheRoot: join(dir, 'electron-fixture-cache')});
  const userData = join(dir, 'electron-user-data');
  fs.mkdirSync(userData, {recursive: true, mode: 0o700});
  const b = KEYLOG_BOUNDS, logFile = join(userData, FIXTURE_KEYLOG_FILE), controlFile = join(userData, FIXTURE_CONTROL_FILE);
  execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${userData}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
    FOCUS_SWITCH, KEYLOG_SWITCH], {stdio: 'ignore', timeout: 30_000});
  const lines = [];
  let offset = 0, partial = '';
  const keylog = () => {
    let text = '';
    try {
      const fd = fs.openSync(logFile, 'r');
      try {
        const size = fs.fstatSync(fd).size;
        if (size > offset) { const buffer = Buffer.alloc(size - offset); fs.readSync(fd, buffer, 0, buffer.length, offset); offset = size; text = buffer.toString('utf8'); }
      } finally { fs.closeSync(fd); }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    partial += text;
    for (let i; (i = partial.indexOf('\n')) >= 0;) {
      const line = partial.slice(0, i); partial = partial.slice(i + 1);
      try { lines.push(JSON.parse(line)); } catch {}
    }
    return lines;
  };
  await waitFor(() => keylog().some(l => l.kind === 'ready'), 'the fixture\'s key-log page did not report ready', 120_000);
  const pid = await waitFor(() => runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the fixture did not register with LaunchServices');
  const control = async (op, args = {}) => {
    const id = randomBytes(6).toString('hex'), temporary = `${controlFile}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify({id, op, ...args}), {mode: 0o600});
    fs.renameSync(temporary, controlFile);
    return waitFor(() => keylog().find(l => l.kind === 'control' && l.id === id), `the page did not answer control ${op}`, 5_000);
  };
  const activate = async () => { const at = Date.now(); await run('/usr/bin/open', ['-a', built.appPath], {timeout: 15_000}); return at; };
  return {app: built.appPath, pid, userData, logFile, keylog, control, activate, electronVersion: built.electronVersion, sourceHash: built.sourceHash};
}
