// EngineInstall (src/runtime/engine.mjs; docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Interfaces
// "EngineInstall", "Install, signing and permissions", the Decision Log's "M1b pre-flight" items 1-3): buildEngine's
// staged build, its stop-then-two-renames move into the approved location and pending.json; the approve loop with the
// by-hand grant steps, the relaunch, the capture and its confirmation watch, then approved.json; status, stop and the
// approved bundle. The engine directory is a temp directory, the engine a fake on its socket, and swift, codesign, open,
// launchctl and replayd's log are fakes: nothing is built, signed, launched or prompted here.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs, {existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync} from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {PassThrough} from 'node:stream';
import {shortScratch} from './fixtures/runtime-fixture.mjs';
import {EngineFailure, startFakeEngine} from './helpers/fake-engine.mjs';
import {CERT_SHA1, CODESIGN_TIMED_OUT, NAME, fakeCodesignRead, markSigned} from './helpers/fake-codesign.mjs';
const CODESIGN_TIMED_OUT_READ = () => CODESIGN_TIMED_OUT;
import {BUNDLE_NAME, engineBuild, infoPlist} from '../src/runtime/engine-bundle.mjs';
import {missingEngine, staleSlotIn} from '../src/runtime/engine-notice.mjs';
import {readBuildFailure} from '../src/runtime/engine-build-failure.mjs';
import {approveCandidate, approveEngine, buildEngine, buildFailureDetail, CAPTURE_ALERT_PREDICATE, engineRecords, engineStatus, inspectEngine, installedEngine, installedFrom, readApprovedLocation, lineReader, rpc, stopEngine, watchCaptureAlerts} from '../src/runtime/engine.mjs';
import {main} from '../src/cli.mjs';
import {installMacosEngine} from '../src/runtime/install.mjs';

const OLD_BUILD = 'b'.repeat(64);
const NEW_BUILD = 'c'.repeat(64);

// A fake native/engine tree (so `build` is computed from it) and a home whose engine.json names the identity.
function world(t, {identity = CERT_SHA1, engineAnswers = {}} = {}) {
  const s = shortScratch('cua-eng-');
  t.after(s.cleanup);
  const home = s.dir;
  const dir = join(home, 'engine');
  const source = join(home, 'src');
  mkdirSync(join(source, 'Sources', 'Engine'), {recursive: true});
  writeFileSync(join(source, 'Package.swift'), '// swift-tools-version:6.0\n');
  writeFileSync(join(source, 'Sources', 'Engine', 'Version.swift'), 'let engineVersion = "9.9.9"\n');
  if (identity) {
    mkdirSync(join(home, '.config', 'cua'), {recursive: true});
    writeFileSync(join(home, '.config', 'cua', 'engine.json'), JSON.stringify({signingIdentity: identity}));
  }
  const bundle = join(dir, BUNDLE_NAME);
  const socket = join(dir, 'engine.sock');
  const calls = [];
  const logs = [];
  const engines = [];
  let nextPid = 100;
  let clock = 0;
  // The engine's grants and connections as the fakes answer them; `onApprove` and `onStatus` may change them.
  const state = {accessibility: true, screenRecording: true, inputMonitoring: true, connections: 0, captured: true, busyOnShutdown: false, ...engineAnswers};

  async function startEngine() {
    const pid = nextPid++;
    const plist = readFileSync(join(bundle, 'Contents', 'Info.plist'), 'utf8');
    const build = /<key>CUAEngineBuild<\/key>\s*<string>([^<]*)</.exec(plist)[1];
    const engine = {pid, received: [], stopped: false};
    const fake = await startFakeEngine(t, socket, {identity: {engineVersion: '9.9.9', build}, handlers: {
      status: () => { state.onStatus?.(state); return {engineVersion: '9.9.9', build, accessibility: state.accessibility, screenRecording: state.screenRecording,
        inputMonitoring: state.inputMonitoring, canPostHid: true, socket, pid: state.statusPid ?? pid, bundlePath: state.bundlePath ?? bundle, connections: state.connections,
        ...(state.holders ? {holders: state.holders} : {}), ...(state.statusBuild ? {build: state.statusBuild} : {})}; },
      approve: () => { order.push('approve'); state.onApprove?.(state, engine); return {accessibility: state.accessibility, screenRecording: state.screenRecording, captured: state.accessibility && state.screenRecording && state.captured}; },
      shutdown: () => {
        if (state.connections > 0 || state.busyOnShutdown) throw new EngineFailure(-10005, 'busy', 'busy', {connections: state.connections || 1, ...(state.holders ? {holders: state.holders} : {})});
        setImmediate(() => { engine.stopped = true; fake.stop(); });
        return {};
      },
    }});
    engine.received = fake.received;
    engines.push(engine);
    return engine;
  }

  const run = async (file, args) => {
    calls.push([file, ...args]);
    if (file === 'swift') {
      if (state.swift) return state.swift(args);
      const scratchPath = args[args.indexOf('--scratch-path') + 1];
      mkdirSync(join(scratchPath, 'release'), {recursive: true});
      writeFileSync(join(scratchPath, 'release', 'cua-engine'), '#!/bin/sh\n');
      return {code: 0, stdout: 'Build complete!\n', stderr: ''};
    }
    if (file === '/bin/launchctl' && args[0] === 'managername') return {code: 0, stdout: 'Aqua\n', stderr: ''};
    if (file === '/usr/bin/codesign' && args[0] === '--force') { markSigned(args.at(-1), args[2] === '-' ? 'adhoc' : 'identity'); return {code: 0, stdout: '', stderr: ''}; }
    if (file === '/usr/bin/codesign' && args[0] === '--verify') return {code: 0, stdout: '', stderr: ''};
    if (file === '/usr/bin/open') {
      assert.ok(args.length === 4 ? args.join(' ') === `-n -g -a ${bundle}` : args.join(' ') === `-n -a ${bundle}`, `open ${args.join(' ')}`);
      if (state.open) return state.open(args);
      await startEngine();
      return {code: 0, stdout: '', stderr: ''};
    }
    throw new Error(`unexpected ${file} ${args.join(' ')}`);
  };

  // The operator at the terminal: answers from `state.lines` (a line, or null for no terminal), counting the questions.
  const operator = {asked: 0, next() { operator.asked++; const lines = state.lines ?? []; return Promise.resolve(lines.length ? lines.shift() : null); }};
  // The capture watch: `alerts` lists, per watch in order, the SCAlert lines it sees; `order` records every watch start
  // and stop and every approve the engine answers, so a test can check that each approve falls inside a watch.
  const order = [];
  const watcher = {started: 0, alerts: [], ready: true, intact: true};
  const watchCaptureAlerts = () => {
    const index = watcher.started++;
    order.push('watch');
    return {ready: Promise.resolve(watcher.ready), stop: async () => { order.push('stop'); return {alerts: watcher.alerts[index] ?? 0, intact: watcher.intact}; }};
  };

  const deps = {dir, env: {HOME: home}, sourceRoot: source, run, runSync: fakeCodesignRead, log: line => logs.push(line), operator, watchCaptureAlerts,
    sleep: async ms => { clock += ms; await new Promise(resolve => setImmediate(resolve)); }, now: () => clock};

  // A bundle at the approved location, signed (`kind`), with the given build, optionally approved.
  function placeBundle({build = OLD_BUILD, kind = 'identity', approved = false} = {}) {
    mkdirSync(join(bundle, 'Contents', 'MacOS'), {recursive: true});
    writeFileSync(join(bundle, 'Contents', 'Info.plist'), infoPlist({version: '9.9.9', build}));
    if (kind) markSigned(bundle, kind);
    if (approved) writeFileSync(join(dir, 'approved.json'), JSON.stringify({build, identity: kind === 'adhoc' ? 'adhoc' : CERT_SHA1, approvedAt: '2026-10-20T00:00:00.000Z'}));
  }
  // A build in the pending slot beside the approved path (design ruling 1118), with pending.json naming it.
  const pendingBundle = join(dir, 'pending', BUNDLE_NAME);
  function placePending({build = NEW_BUILD, kind = 'identity'} = {}) {
    mkdirSync(join(pendingBundle, 'Contents', 'MacOS'), {recursive: true});
    writeFileSync(join(pendingBundle, 'Contents', 'Info.plist'), infoPlist({version: '9.9.9', build}));
    if (kind) markSigned(pendingBundle, kind);
    writeFileSync(join(dir, 'pending.json'), JSON.stringify({build, identity: kind === 'adhoc' ? 'adhoc' : CERT_SHA1, builtAt: '2026-11-23T00:00:00.000Z'}));
  }
  const checkoutBuild = () => engineBuild({sourceRoot: source});
  const json = name => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const text = name => readFileSync(join(dir, name), 'utf8');
  const buildAt = path => /<key>CUAEngineBuild<\/key>\s*<string>([^<]*)</.exec(readFileSync(join(path, 'Contents', 'Info.plist'), 'utf8'))[1];
  const plistBuild = () => buildAt(bundle);
  const pendingBuild = () => (existsSync(pendingBundle) ? buildAt(pendingBundle) : null);
  return {home, dir, bundle, pendingBundle, socket, deps, state, calls, logs, engines, operator, watcher, order, startEngine, placeBundle, placePending, checkoutBuild, json, text, plistBuild, pendingBuild};
}

const noIdentity = (value, label) => {
  const text = JSON.stringify(value);
  assert.ok(!text.includes(CERT_SHA1) && !text.includes(NAME), `${label} carries no identity`);
};

// ---- buildEngine ----

test('buildEngine refuses without a configured identity before building anything', async t => {
  const w = world(t, {identity: null});
  await assert.rejects(buildEngine(w.deps), {code: 'engine_identity_missing'});
  assert.deepEqual(w.calls, []);
  assert.ok(!existsSync(w.bundle));
});

test('a first build compiles into the engine directory\'s scratch, assembles and signs in staging, moves the bundle into the pending slot and writes pending.json', async t => {
  const w = world(t);
  const result = await buildEngine(w.deps);
  const build = w.checkoutBuild();
  assert.deepEqual(w.calls[0], ['swift', 'build', '-c', 'release', '--package-path', join(w.home, 'src'), '--scratch-path', join(w.dir, 'build')]);
  const sign = w.calls.find(c => c[0] === '/usr/bin/codesign' && c[1] === '--force');
  assert.equal(sign.at(-1), join(w.dir, 'staging', BUNDLE_NAME), 'signed in staging, before the move');
  assert.equal(w.pendingBuild(), build);
  assert.ok(!existsSync(w.bundle), 'nothing at the approved path until cua engine approve promotes it');
  assert.ok(!existsSync(join(w.dir, 'staging', BUNDLE_NAME)));
  assert.equal(statSync(w.dir).mode & 0o777, 0o700);
  const pending = w.json('pending.json');
  assert.deepEqual(Object.keys(pending).sort(), ['build', 'builtAt', 'identity']);
  assert.equal(pending.build, build);
  assert.equal(pending.identity, CERT_SHA1, 'the device state records the leaf\'s SHA-1');
  assert.equal(statSync(join(w.dir, 'pending.json')).mode & 0o777, 0o600);
  assert.ok(!existsSync(join(w.dir, 'approved.json')));
  assert.deepEqual(result, {bundlePath: w.pendingBundle, engineVersion: '9.9.9', build, signature: {kind: 'identity', identityMatches: true}, changed: true, pending: true});
  assert.match(w.logs.join('\n'), /a new build is pending; cua engine approve to use it/);
  noIdentity(result, 'the result');
  noIdentity(w.logs, 'the log');
});

// Design ruling 1118: a build never takes away a working engine.
test('a build with an approved engine present leaves it serving: the same bundle, the same approved.json, the engine not stopped or even asked, and a pending build beside it', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const approved = w.text('approved.json');
  const engine = await w.startEngine();
  const result = await buildEngine(w.deps);
  assert.equal(result.changed, true);
  assert.equal(result.pending, true);
  assert.equal(engine.stopped, false);
  assert.deepEqual(engine.received, [], 'no status, no shutdown');
  assert.equal(w.plistBuild(), OLD_BUILD, 'the approved bundle is untouched');
  assert.equal(w.text('approved.json'), approved, 'approved.json byte for byte');
  assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, OLD_BUILD, 'the approved engine is still the installed one');
  assert.equal(w.pendingBuild(), w.checkoutBuild());
  assert.equal(w.json('pending.json').build, w.checkoutBuild());
  assert.ok(!existsSync(join(w.dir, 'previous')), 'nothing moved aside');
});

test('a busy engine no longer blocks a build, which never stops it', async t => {
  const w = world(t, {engineAnswers: {connections: 1, holders: [{pid: 42091, label: 'MAWS'}]}});
  w.placeBundle({approved: true});
  const engine = await w.startEngine();
  const result = await buildEngine(w.deps);
  assert.equal(result.changed, true);
  assert.equal(w.pendingBuild(), w.checkoutBuild());
  assert.equal(engine.stopped, false);
  assert.deepEqual(engine.received, []);
});

test('a build that is already the approved bundle is a no-op that keeps a different build pending beside it', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild(), approved: true});
  w.placePending({build: NEW_BUILD});
  const pending = w.text('pending.json');
  const engine = await w.startEngine();
  const result = await buildEngine(w.deps);
  assert.equal(result.changed, false);
  assert.equal(result.pending, false);
  assert.equal(result.bundlePath, w.bundle);
  assert.deepEqual(result.signature, {kind: 'identity', identityMatches: true});
  assert.ok(!w.calls.some(c => c[0] === 'swift'));
  assert.deepEqual(engine.received, []);
  assert.equal(w.pendingBuild(), NEW_BUILD, 'reinstalling the approved build does not delete the candidate beside it');
  assert.equal(w.text('pending.json'), pending);
});

test('a build that is already the approved bundle discards a pending copy of that same build and signature, which is redundant', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild(), approved: true});
  w.placePending({build: w.checkoutBuild()});
  const result = await buildEngine(w.deps);
  assert.equal(result.changed, false);
  assert.equal(w.pendingBuild(), null);
  assert.ok(!existsSync(join(w.dir, 'pending.json')));
});

test('a build that is already the pending one is a no-op', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  await buildEngine(w.deps);
  const builtAt = w.json('pending.json').builtAt;
  const calls = w.calls.length;
  const again = await buildEngine(w.deps);
  assert.equal(again.changed, false);
  assert.equal(again.pending, true);
  assert.equal(again.bundlePath, w.pendingBundle);
  assert.equal(w.calls.length, calls, 'nothing built or signed again');
  assert.equal(w.json('pending.json').builtAt, builtAt);
});

test('the same build under a signature that is not the configured identity is rebuilt beside it (the second reinstall trigger)', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild(), kind: 'adhoc'});
  const result = await buildEngine(w.deps);
  assert.equal(result.changed, true);
  assert.equal(result.bundlePath, w.pendingBundle);
  assert.deepEqual(result.signature, {kind: 'identity', identityMatches: true});
});

test('a signature codesign cannot read fails closed in build: the same build is rebuilt beside it, and an unreadable staged signature fails before the move', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild(), approved: true});
  const result = await buildEngine({...w.deps, runSync: (file, args) => (args.at(-1) === w.bundle ? CODESIGN_TIMED_OUT : fakeCodesignRead(file, args))});
  assert.equal(result.changed, true, 'an installed bundle whose signature cannot be read is not taken as signed as asked');
  assert.equal(w.plistBuild(), w.checkoutBuild(), 'the approved bundle is untouched');

  const fresh = world(t);
  fresh.placeBundle({approved: true});
  await assert.rejects(buildEngine({...fresh.deps, runSync: () => CODESIGN_TIMED_OUT}), error => {
    assert.equal(error.code, 'engine_sign_failed');
    assert.match(error.message, /could not be read after signing \(codesign did not finish within 60 s/);
    return true;
  });
  assert.equal(fresh.plistBuild(), OLD_BUILD, 'the approved bundle is untouched');
  assert.equal(fresh.pendingBuild(), null);
  assert.ok(!existsSync(join(fresh.dir, 'pending.json')));
  assert.ok(!existsSync(join(fresh.dir, 'staging', BUNDLE_NAME)));
});

test('cua engine build waits for the GUI-session sign as long as --sign-wait or CUA_SIGN_WAIT_MS says (the flag first), 45 s by default', {skip: process.platform !== 'darwin' && 'the engine commands are macOS only'}, async t => {
  // Over SSH (launchd's manager is not Aqua) with a job that never answers: the refusal names the bound the wait used.
  const waited = async (args, env = {}) => {
    const w = world(t);
    const run = async (file, rest) => {
      if (file !== '/bin/launchctl') return w.deps.run(file, rest);
      w.calls.push([file, ...rest]);
      return {code: 0, stdout: rest[0] === 'managername' ? 'Background\n' : '', stderr: ''};
    };
    // The command's own lines are strings; the test runner's reports, which share these streams, pass through.
    const out = [];
    const keep = (stream, into) => { const write = stream.write.bind(stream); t.mock.method(stream, 'write', (chunk, ...rest) => (typeof chunk === 'string' ? (into?.push(chunk), true) : write(chunk, ...rest))); };
    keep(process.stdout, out);
    keep(process.stderr);
    const code = await main(['engine', 'build', ...args, '--json'], {...w.deps, run, env: {...w.deps.env, ...env}, signOptions: {tmp: w.home}});
    t.mock.restoreAll();
    assert.equal(code, 1);
    const {error} = JSON.parse(out.join(''));
    assert.equal(error.code, 'engine_sign_prompt_waiting');
    assert.ok(w.calls.some(c => c[0] === '/bin/launchctl' && c[1] === 'bootout'), 'the job is booted out');
    return /within (\d+) s/.exec(error.message)[1];
  };
  assert.equal(await waited([]), '45');
  assert.equal(await waited([], {CUA_SIGN_WAIT_MS: '90000'}), '90');
  assert.equal(await waited(['--sign-wait', '120000'], {CUA_SIGN_WAIT_MS: '90000'}), '120');
});

test('--sign adhoc needs no identity, signs with "-", and records adhoc', async t => {
  const w = world(t, {identity: null});
  const result = await buildEngine({...w.deps, identity: 'adhoc'});
  assert.equal(w.calls.find(c => c[1] === '--force')[3], '-');
  assert.deepEqual(result.signature, {kind: 'adhoc', identityMatches: null});
  assert.equal(w.json('pending.json').identity, 'adhoc');
  assert.ok(!w.calls.some(c => c[0] === '/bin/launchctl'), 'ad hoc never asks for the GUI session');
});

test('a failed swift build, or no swift at all, fails visibly and changes nothing at the location', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.state.swift = () => ({code: 1, stdout: 'Compiling\n', stderr: 'error: cannot find type Foo\n'});
  await assert.rejects(buildEngine(w.deps), error => (assert.equal(error.code, 'engine_build_failed'), assert.match(error.message, /cannot find type Foo/), true));
  assert.equal(w.plistBuild(), OLD_BUILD);
  w.state.swift = () => ({code: -1, stdout: '', stderr: 'spawn swift ENOENT', error: 'ENOENT'});
  await assert.rejects(buildEngine(w.deps), error => (assert.equal(error.code, 'engine_build_failed'), assert.match(error.hint, /Xcode/), true));
  assert.ok(!existsSync(join(w.dir, 'pending.json')));
});

// Design ruling 1148: a failed build is recorded beside approved.json (build-failed.json, engine-build-failure.mjs) so a
// session and doctor can say why nothing awaits approve; a build that succeeds, or an approve, removes the record.
test('a failed build records its cause beside approved.json, with no identity; the next build that succeeds removes it', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.state.swift = () => ({code: -1, stdout: '', stderr: 'spawn swift ENOENT', error: 'ENOENT'});
  await assert.rejects(buildEngine(w.deps), {code: 'engine_build_failed'});
  assert.deepEqual(w.json('build-failed.json'), {code: 'engine_build_failed', cause: 'Xcode is not installed (no swift)', failedAt: new Date(0).toISOString()});
  w.state.swift = () => ({code: 1, stdout: '', stderr: `${join(w.home, 'src', 'Foo.swift')}:1:1: error: cannot find type 'Bar' in scope\n`});
  await assert.rejects(buildEngine(w.deps), {code: 'engine_build_failed'});
  assert.equal(w.json('build-failed.json').cause, 'compile error (swift build exit 1)', 'swift\'s exit status alone: the compiler\'s lines stay in install\'s output');
  noIdentity(w.text('build-failed.json'), 'the record');
  assert.equal(w.plistBuild(), OLD_BUILD, 'the approved bundle keeps serving');
  // A swift shim with no active developer directory: the toolchain is missing, not the source broken.
  w.state.swift = () => ({code: 1, stdout: '', stderr: 'xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools), missing xcrun at: /Library/Developer/CommandLineTools/usr/bin/xcrun\n'});
  await assert.rejects(buildEngine(w.deps), error => (assert.match(error.message, /^Xcode is not installed or not selected, so swift cannot run \(exit 1\):\nxcrun: error: invalid active developer path/),
    assert.match(error.hint, /xcode-select --install/), true));
  assert.equal(w.json('build-failed.json').cause, 'Xcode is not installed or not selected');
  delete w.state.swift;
  await buildEngine(w.deps);
  assert.ok(!existsSync(join(w.dir, 'build-failed.json')), 'a successful build supersedes the failure');
  const missing = world(t, {identity: null});
  await assert.rejects(buildEngine(missing.deps), {code: 'engine_identity_missing'});
  assert.equal(missing.json('build-failed.json').cause, 'no signing identity is configured');
});

test('a failed swift build keeps the first error block as well as the tail, so a compiler crash\'s assertion survives a long stack dump', async t => {
  const w = world(t);
  const stack = Array.from({length: 200}, (_, i) => `${i}  swift-frontend  0x${i.toString(16).padStart(8, '0')} frame ${i}`);
  w.state.swift = () => ({code: 1, stdout: Array.from({length: 40}, (_, i) => `[${i}/40] Compiling Engine File${i}.swift`).join('\n'),
    stderr: ['Assertion failed: (isa<X>(Val) && "cast<Ty>() argument of incompatible type!"), function cast, file Casting.h, line 578.',
      'Stack dump:', ...stack, 'error: compile command failed due to signal 6 (use -v to see invocation)'].join('\n')});
  const error = await buildEngine(w.deps).then(() => assert.fail('the build should fail'), e => e);
  assert.equal(error.code, 'engine_build_failed');
  assert.match(error.message, /Assertion failed: \(isa<X>\(Val\)/, 'the first error block');
  assert.match(error.message, /error: compile command failed due to signal 6/, 'the tail');
  assert.match(error.message, /lines omitted/, 'the gap is marked');
  assert.doesNotMatch(error.message, /frame 100\b/, 'the middle of the dump is left out');
  assert.ok(error.message.split('\n').length <= 40, `bounded: ${error.message.split('\n').length} lines`);
});

test('the build failure detail: the first error block, a marked gap and the tail, each line bounded, with no line twice', () => {
  const lines = n => Array.from({length: n}, (_, i) => `line ${i}`);
  assert.equal(buildFailureDetail(''), 'no detail');
  assert.equal(buildFailureDetail(lines(30).join('\n')), lines(30).slice(-12).join('\n'), 'no error line: the tail alone');
  const near = [...lines(20), 'Sources/Engine/A.swift:3:1: error: cannot find type Foo', ...lines(5)].join('\n');
  assert.equal(buildFailureDetail(near), near.split('\n').slice(-12).join('\n'), 'an error inside the tail: the tail alone');
  const overlap = [...lines(20), 'fatal error: module map file not found', ...lines(15)].join('\n').split('\n');
  assert.equal(buildFailureDetail(overlap.join('\n')), overlap.slice(20).join('\n'), 'a block running into the tail: one contiguous run');
  const far = [...lines(5), 'x.swift:1:1: error: first', ...lines(100), 'error: last'];
  const detail = buildFailureDetail(far.join('\n')).split('\n');
  assert.deepEqual(detail.slice(0, 20), far.slice(5, 25));
  assert.equal(detail[20], '… (70 lines omitted)');
  assert.deepEqual(detail.slice(21), far.slice(-12));
  const wide = buildFailureDetail(`error: ${'x'.repeat(5000)}`);
  assert.ok(wide.length < 400 && wide.endsWith('…'), `one line is bounded: ${wide.length}`);
});

// ---- stopEngine ----

test('stopEngine sends shutdown and waits for the engine to go; with nothing running it says so; another connection refuses, never a signal', async t => {
  const w = world(t);
  assert.deepEqual(await stopEngine(w.deps), {wasRunning: false});
  w.placeBundle();
  const engine = await w.startEngine();
  assert.deepEqual(await stopEngine(w.deps), {wasRunning: true, pid: engine.pid});
  assert.equal(engine.stopped, true);
  const busy = await w.startEngine();
  w.state.connections = 2;
  await assert.rejects(stopEngine(w.deps), error => (assert.equal(error.code, 'engine_busy'), assert.match(error.message, /has 2 other connections open$/), true));
  assert.ok(!busy.received.some(r => r.method === 'shutdown'));
});

// #237: an engine that names its holders has them named in the refusal, so whoever is blocked knows whom to ask.
test('engine_busy names the holders the engine gives: pid and session label each, from status or from shutdown\'s own refusal', async t => {
  const w = world(t);
  w.placeBundle();
  const engine = await w.startEngine();
  w.state.connections = 2;
  w.state.holders = [{pid: 42091, label: 'MAWS'}, {pid: null, label: null}];
  await assert.rejects(stopEngine(w.deps), error => {
    assert.equal(error.code, 'engine_busy');
    assert.equal(error.message, `the engine (pid ${engine.pid}) has 2 other connections open: pid 42091 (MAWS), a client of unknown pid`);
    return true;
  });
  w.state.connections = 0;
  w.state.busyOnShutdown = true;
  w.state.holders = [{pid: 42091, label: 'cua_repl'}];
  await assert.rejects(stopEngine(w.deps), error => (assert.match(error.message, /has 1 other connection open: pid 42091 \(cua_repl\)$/), true));
});

// ---- engineStatus and installedEngine ----

test('engineStatus reports the bundle, the signature as a match, the engine\'s status and approval, never the identity', async t => {
  const w = world(t);
  const empty = await engineStatus(w.deps);
  assert.equal(empty.exists, false);
  assert.equal(empty.approved, false);
  assert.equal(empty.running, false);
  w.placeBundle({approved: true});
  await w.startEngine();
  const status = await engineStatus(w.deps);
  assert.equal(status.bundlePath, w.bundle);
  assert.equal(status.build, OLD_BUILD);
  assert.deepEqual(status.signature, {kind: 'identity', identityMatches: true});
  assert.equal(status.approved, true);
  assert.equal(status.approvedAt, '2026-10-20T00:00:00.000Z');
  assert.equal(status.running, true);
  assert.equal(status.status.accessibility, true);
  assert.equal(status.status.screenRecording, true);
  assert.equal(status.status.inputMonitoring, true);
  noIdentity(status, 'status');
  writeFileSync(join(w.dir, 'pending.json'), JSON.stringify({build: 'c'.repeat(64), identity: CERT_SHA1, builtAt: 'x'}));
  noIdentity((await engineStatus(w.deps)).pending, 'pending');
});

// The agent cursor's device switch (#235's spec, "Settings"): the running engine's, else engine.json's.
test('engineStatus reports the cursor switch: the running engine\'s, else engine.json\'s', async t => {
  const w = world(t, {engineAnswers: {}});
  w.placeBundle({approved: true});
  assert.equal((await engineStatus(w.deps)).cursor, 'on', 'no engine.json: on');
  mkdirSync(join(w.deps.env.HOME, '.config', 'cua'), {recursive: true});
  writeFileSync(join(w.deps.env.HOME, '.config', 'cua', 'engine.json'), JSON.stringify({cursor: false}));
  assert.equal((await engineStatus(w.deps)).cursor, 'off', 'not running: the file\'s');
  writeFileSync(join(w.deps.env.HOME, '.config', 'cua', 'engine.json'), '[]');
  assert.equal((await engineStatus(w.deps)).cursor, null, 'a file the engine cannot start with says nothing of the cursor');
  await w.startEngine();
  assert.equal((await engineStatus(w.deps)).cursor, null, 'an engine whose status names no cursor has none');
});

test('a signature codesign cannot read reports approval as unknown, never as no; installedEngine and approve still refuse it', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const deps = {...w.deps, runSync: CODESIGN_TIMED_OUT_READ};
  const status = await engineStatus(deps);
  assert.equal(status.signature.kind, 'unreadable');
  assert.equal(status.signature.identityMatches, null);
  assert.match(status.signature.reason, /codesign did not finish within 60 s/);
  assert.equal(status.approved, null, 'unknown: the build is approved.json\'s and the signature could not be read');
  assert.equal(status.approvedBuild, OLD_BUILD);
  noIdentity(status, 'status');
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: 'c'.repeat(64), identity: CERT_SHA1, approvedAt: 'when'}));
  assert.equal((await engineStatus(deps)).approved, false, 'another build is approved: no, whatever the signature');
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: OLD_BUILD, identity: CERT_SHA1, approvedAt: 'when'}));
  assert.equal(installedEngine({dir: w.dir, runSync: CODESIGN_TIMED_OUT_READ}), null, 'gating: an unverified bundle is not the approved engine');
  await assert.rejects(approveEngine(deps), error => {
    assert.equal(error.code, 'engine_signature_unreadable');
    assert.match(error.message, /could not be read \(codesign did not finish within 60 s/);
    return true;
  });
  assert.equal(w.engines.length, 0, 'nothing launched');
  assert.equal(w.json('approved.json').identity, CERT_SHA1, 'approved.json untouched');
});

test('installedEngine is the bundle only when its build and signature are approved.json\'s', t => {
  const w = world(t);
  const installed = () => installedEngine({dir: w.dir, runSync: fakeCodesignRead});
  assert.equal(installed(), null, 'no bundle');
  w.placeBundle();
  assert.equal(installed(), null, 'no approved.json');
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: OLD_BUILD, identity: CERT_SHA1, approvedAt: 'when'}));
  assert.deepEqual(installed(), {bundlePath: w.bundle, engineVersion: '9.9.9', build: OLD_BUILD, approvedAt: 'when'});
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: 'c'.repeat(64), identity: CERT_SHA1, approvedAt: 'when'}));
  assert.equal(installed(), null, 'another build is pending');
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: OLD_BUILD, identity: 'adhoc', approvedAt: 'when'}));
  assert.equal(installed(), null, 'another signature');
  writeFileSync(join(w.dir, 'approved.json'), '{broken');
  assert.equal(installed(), null, 'an unreadable approval is no approval');
});

// ---- inspectEngine and engineRecords (cua doctor's engine row; the Decision Log's "M3 pre-flight" item 1) ----

const methods = engine => engine.received.map(r => r.method);
const opened = w => w.calls.filter(call => call[0] === '/usr/bin/open');

test('inspectEngine reads an engine already running and leaves it alone', async t => {
  const w = world(t, {engineAnswers: {inputMonitoring: false}});
  w.placeBundle({approved: true});
  const engine = await w.startEngine();
  const read = await inspectEngine(w.deps);
  assert.equal(read.running, true);
  assert.equal(read.launch, null);
  assert.equal(read.approved, true);
  assert.equal(read.status.pid, engine.pid);
  assert.equal(read.status.inputMonitoring, false);
  assert.deepEqual(opened(w), []);
  assert.ok(!methods(engine).includes('shutdown'), 'never stopped');
  assert.equal(engine.stopped, false);
  noIdentity(read, 'inspectEngine');
});

test('with none running, inspectEngine launches the approved bundle as the launcher does, reads its status and stops the engine it started', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const read = await inspectEngine(w.deps);
  assert.equal(read.running, false, 'nothing answered before doctor');
  assert.deepEqual(opened(w), [['/usr/bin/open', '-n', '-g', '-a', w.bundle]]);
  assert.equal(w.engines.length, 1);
  assert.deepEqual(read.launch, {pid: w.engines[0].pid, stopped: true});
  assert.equal(read.status.accessibility, true);
  assert.equal(read.status.screenRecording, true);
  assert.equal(read.status.inputMonitoring, true);
  assert.equal(w.engines[0].stopped, true);
  assert.ok(!methods(w.engines[0]).some(method => method === 'approve' || method === 'execute'), 'nothing that prompts or captures');
  noIdentity(read, 'inspectEngine');
});

test('a session that connects before inspectEngine stops the engine it launched keeps that engine running', async t => {
  for (const busyOnShutdown of [false, true]) {
    const w = world(t);
    w.placeBundle({approved: true});
    let reads = 0;
    // The launch's first status read sees no other connection; the stop's sees one (or shutdown itself answers busy).
    w.state.onStatus = state => { if (++reads >= 2 && !busyOnShutdown) state.connections = 1; };
    w.state.busyOnShutdown = busyOnShutdown;
    const read = await inspectEngine(w.deps);
    assert.equal(read.launch.stopped, false, `busyOnShutdown ${busyOnShutdown}`);
    assert.equal(read.launch.leftRunning, true);
    assert.equal(read.launch.pid, w.engines[0].pid);
    assert.match(read.launch.detail, /other connection/);
    assert.equal(w.engines[0].stopped, false, 'left for the session');
    assert.equal(read.status.connections, 0, 'the status read is the launch\'s');
  }
});

test('after its launch, inspectEngine stops only the engine of this bundle and build it launched: another responder gets no shutdown', async t => {
  // Another copy or another build answering at the socket after the launch (an engine racing in) is not doctor's.
  for (const [other, field] of [[{bundlePath: '/elsewhere/cua Engine.app'}, 'bundlePath'], [{statusBuild: 'c'.repeat(64)}, 'build']]) {
    const w = world(t);
    w.placeBundle({approved: true});
    Object.assign(w.state, other);
    const read = await inspectEngine(w.deps);
    assert.equal(read.launch.stopped, false, field);
    assert.deepEqual(read.launch.mismatch, {bundlePath: w.state.bundlePath ?? w.bundle, build: w.state.statusBuild ?? OLD_BUILD});
    assert.ok(!methods(w.engines[0]).includes('shutdown'), `${field}: no shutdown`);
    assert.equal(w.engines[0].stopped, false);
  }
  // The right engine answered the launch, but another pid answers by the time of the stop: left alone.
  const w = world(t);
  w.placeBundle({approved: true});
  let reads = 0;
  w.state.onStatus = state => { if (++reads >= 2) state.statusPid = 999; };
  const read = await inspectEngine(w.deps);
  assert.equal(read.launch.pid, w.engines[0].pid);
  assert.equal(read.launch.stopped, false);
  assert.equal(read.launch.replaced, true);
  assert.match(read.launch.detail, /another engine \(pid 999\) answers at .* now, not pid 100; it was left alone/);
  assert.ok(!methods(w.engines[0]).includes('shutdown'));
});

test('inspectEngine with mayLaunch false reads only; with a location already read it runs no second codesign', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const quiet = await inspectEngine({...w.deps, mayLaunch: false});
  assert.equal(quiet.launch, null);
  assert.equal(quiet.approved, true);
  assert.deepEqual(opened(w), []);
  let codesigns = 0;
  const counting = (...args) => { codesigns++; return fakeCodesignRead(...args); };
  const location = readApprovedLocation({dir: w.dir, runSync: counting});
  assert.equal(codesigns, 1);
  assert.deepEqual(installedFrom(location), {bundlePath: w.bundle, engineVersion: '9.9.9', build: OLD_BUILD, approvedAt: '2026-10-20T00:00:00.000Z'});
  const read = await inspectEngine({...w.deps, runSync: counting, location});
  assert.equal(codesigns, 1, 'inspection reused the location\'s read');
  assert.deepEqual(read.launch, {pid: w.engines[0].pid, stopped: true});
  assert.deepEqual(read.signature, {kind: 'identity', identityMatches: true});
});

test('a missing, pending or unapproved bundle, or one whose signature cannot be read, is never launched', async t => {
  const w = world(t);
  const missing = await inspectEngine(w.deps);
  assert.equal(missing.exists, false);
  assert.equal(missing.launch, null);
  w.placeBundle();
  w.placePending();
  const pending = await inspectEngine(w.deps);
  assert.equal(pending.approved, false);
  assert.deepEqual(pending.pending, {build: NEW_BUILD, builtAt: '2026-11-23T00:00:00.000Z', bundlePath: w.pendingBundle});
  assert.equal(pending.launch, null);
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: 'c'.repeat(64), identity: CERT_SHA1, approvedAt: 'when'}));
  assert.equal((await inspectEngine(w.deps)).launch, null, 'another build is approved');
  writeFileSync(join(w.dir, 'approved.json'), JSON.stringify({build: OLD_BUILD, identity: CERT_SHA1, approvedAt: 'when'}));
  const unreadable = await inspectEngine({...w.deps, runSync: CODESIGN_TIMED_OUT_READ});
  assert.equal(unreadable.approved, null);
  assert.equal(unreadable.launch, null);
  assert.deepEqual(opened(w), []);
  assert.equal(w.engines.length, 0);
});

test('a bundle at the approved location that is not cua\'s engine is never launched, approved or not', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const plist = join(w.bundle, 'Contents', 'Info.plist');
  writeFileSync(plist, readFileSync(plist, 'utf8').replace('io.github.ssfskim.cua.engine', 'io.github.ssfskim.cua.fixture-engine'));
  const read = await inspectEngine(w.deps);
  assert.equal(read.approved, true);
  assert.equal(read.bundleId, 'io.github.ssfskim.cua.fixture-engine');
  assert.equal(read.launch, null);
  assert.deepEqual(opened(w), []);
});

test('a launch that fails, or an engine that never answers after it, is reported and never thrown', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.state.open = () => ({code: 1, stdout: '', stderr: 'LSOpenURLsWithRole() failed with error -10810'});
  const refused = await inspectEngine(w.deps);
  assert.equal(refused.status, null);
  assert.equal(refused.launch.stopped, undefined);
  assert.match(refused.launch.error, /^open -n -g -a .* failed \(exit 1\): LSOpenURLsWithRole/);
  w.state.open = () => ({code: 0, stdout: '', stderr: ''});
  const silent = await inspectEngine(w.deps);
  assert.match(silent.launch.error, /did not answer within 15 s/);
  assert.equal(w.engines.length, 0);
});

test('a status read that fails is reported, and nothing is launched or stopped', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.state.onStatus = () => { throw new EngineFailure(-32603, 'internal error', 'internal'); };
  const engine = await w.startEngine();
  const read = await inspectEngine(w.deps);
  assert.equal(read.status, null);
  assert.match(read.statusError, /did not answer status: internal error/);
  assert.equal(read.launch, null);
  assert.deepEqual(opened(w), []);
  assert.ok(!methods(engine).includes('shutdown'));
});

test('engineRecords reads the bundle\'s presence, approved.json\'s build and the build pending beside it, never codesign or the identity', t => {
  const w = world(t);
  assert.deepEqual(engineRecords({dir: w.dir}), {bundlePath: w.bundle, exists: false, approved: null, pending: null});
  w.placeBundle({approved: true});
  writeFileSync(join(w.dir, 'pending.json'), JSON.stringify({build: NEW_BUILD, identity: CERT_SHA1, builtAt: 'then'}));
  assert.equal(engineRecords({dir: w.dir}).pending, null, 'pending.json alone (an in-place build of before ruling 1118) is no pending build');
  w.placePending();
  const records = engineRecords({dir: w.dir});
  assert.deepEqual(records, {bundlePath: w.bundle, exists: true, approved: {build: OLD_BUILD, approvedAt: '2026-10-20T00:00:00.000Z'},
    pending: {build: NEW_BUILD, builtAt: '2026-11-23T00:00:00.000Z', bundlePath: w.pendingBundle}});
  noIdentity(records, 'engineRecords');
});

// ---- approveEngine ----

const approves = engine => engine.received.filter(r => r.method === 'approve').length;

test('the ordinary approve after a same-identity rebuild needs no one: grants read true, relaunch, the capture with no confirmation, approved.json', async t => {
  const w = world(t);
  w.placeBundle();
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(w.engines.length, 2, 'launched (it was not running), then relaunched');
  assert.deepEqual(opened(w), Array.from({length: 2}, () => ['/usr/bin/open', '-n', '-g', '-a', w.bundle]), 'an ordinary approve launches in the background both times');
  assert.equal(approves(w.engines[0]), 1);
  assert.equal(w.engines[0].stopped, true, 'stopped with shutdown before the relaunch');
  assert.equal(approves(w.engines[1]), 1, 'the capture on the relaunched engine');
  assert.deepEqual(w.order, ['watch', 'approve', 'stop', 'watch', 'approve', 'stop'], 'each approve, the first one\'s capture too, inside a watch');
  assert.equal(w.operator.asked, 0, 'no question for the operator');
  const approved = w.json('approved.json');
  assert.deepEqual(Object.keys(approved).sort(), ['approvedAt', 'build', 'identity']);
  assert.equal(approved.build, OLD_BUILD);
  assert.equal(approved.identity, CERT_SHA1);
  assert.equal(statSync(join(w.dir, 'approved.json')).mode & 0o777, 0o600);
  noIdentity(result, 'the result');
  noIdentity(w.logs, 'the log');
  assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, OLD_BUILD);
});

test('the foreground approve launches only the first approve\'s engine in the foreground, replacing an idle one; the relaunch after the grants stays background', async t => {
  for (const alreadyRunning of [false, true]) {
    const w = world(t);
    w.placeBundle();
    const previous = alreadyRunning ? await w.startEngine() : null;
    const result = await approveEngine({...w.deps, foreground: true});
    assert.equal(result.approved, true);
    assert.deepEqual(opened(w), [['/usr/bin/open', '-n', '-a', w.bundle], ['/usr/bin/open', '-n', '-g', '-a', w.bundle]]);
    if (previous) {
      assert.equal(previous.stopped, true, 'the idle background engine is replaced by a foreground launch');
      assert.equal(approves(previous), 0, 'the prompting requests never go to the background engine');
    }
    assert.equal(approves(w.engines.at(-2)), 1, 'the first approve goes to the foreground engine');
    assert.equal(approves(w.engines.at(-1)), 1, 'the capture, on the background relaunch');
  }
});

test('the foreground approve refuses a busy engine or another copy\'s before stopping or launching anything', async t => {
  for (const engineAnswers of [{connections: 1}, {busyOnShutdown: true}, {bundlePath: '/another/cua Engine.app'}]) {
    const w = world(t, {engineAnswers});
    w.placeBundle();
    const previous = await w.startEngine();
    await assert.rejects(approveEngine({...w.deps, foreground: true}), {code: engineAnswers.bundlePath ? 'engine_mismatch' : 'engine_busy'});
    assert.equal(previous.stopped, false);
    assert.equal(approves(previous), 0);
    assert.deepEqual(opened(w), []);
    assert.ok(!existsSync(join(w.dir, 'approved.json')));
  }
});

test('approve refuses with no bundle, with another connection open, and against an engine from another copy or build', async t => {
  const w = world(t);
  await assert.rejects(approveEngine(w.deps), {code: 'engine_not_built'});
  w.placeBundle();
  w.state.connections = 1;
  await w.startEngine();
  await assert.rejects(approveEngine(w.deps), error => (assert.equal(error.code, 'engine_busy'), assert.match(error.message, /1 other connection open; approve/), true));
  w.state.holders = [{pid: 42091, label: 'MAWS'}];
  await assert.rejects(approveEngine(w.deps), error => (assert.match(error.message, /1 other connection open: pid 42091 \(MAWS\); approve runs with no other client/), true));
  delete w.state.holders;
  assert.equal(approves(w.engines[0]), 0);
  w.state.connections = 0;
  w.state.bundlePath = '/elsewhere/cua Engine.app';
  await assert.rejects(approveEngine(w.deps), error => (assert.equal(error.code, 'engine_mismatch'), assert.match(error.hint, /cua engine stop/), true));
  assert.ok(!existsSync(join(w.dir, 'approved.json')));
});

test('a grant that reads false gets its by-hand steps, and the loop goes on once status reads it true', async t => {
  const w = world(t, {engineAnswers: {screenRecording: false, inputMonitoring: false}});
  let polls = 0;
  w.state.onStatus = state => { if (++polls === 4) { state.screenRecording = true; state.inputMonitoring = true; } };
  w.state.lines = [];
  w.operator.next = () => { w.operator.asked++; return new Promise(() => {}); };  // a terminal where no one types
  w.placeBundle();
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  const text = w.logs.join('\n');
  assert.match(text, /Privacy & Security → Screen & System Audio Recording/);
  assert.match(text, /Privacy & Security → Input Monitoring/);
  assert.doesNotMatch(text, /→ Accessibility/, 'only the grants that read false');
  assert.match(text, /"\+"/);
  assert.ok(text.includes(w.bundle), 'the bundle\'s path');
  assert.match(text, /intervention detection off/);
});

test('the operator\'s Enter confirms a grant the running engine cannot see, "n" aborts, and no terminal at all fails naming the console', async t => {
  const w = world(t, {engineAnswers: {screenRecording: false}});
  w.state.onApprove = (state, engine) => { if (engine.pid !== 100) state.screenRecording = true; };  // seen only after the relaunch
  w.state.lines = [''];
  w.placeBundle();
  assert.equal((await approveEngine(w.deps)).approved, true);

  const n = world(t, {engineAnswers: {accessibility: false}});
  n.state.lines = ['n'];
  n.placeBundle();
  const aborted = await approveEngine(n.deps);
  assert.equal(aborted.approved, false);
  assert.equal(n.engines[0].stopped, false);
  assert.ok(!existsSync(join(n.dir, 'approved.json')));

  const gone = world(t, {engineAnswers: {accessibility: false}});
  gone.state.lines = [null];
  gone.placeBundle();
  await assert.rejects(approveEngine(gone.deps), error => (assert.equal(error.code, 'engine_grant_pending'), assert.match(error.message, /Accessibility/), assert.match(error.hint, /console/), true));
  assert.ok(gone.deps.now() < 60_000, 'at once, not after the 15-minute bound');
  assert.ok(!existsSync(join(gone.dir, 'approved.json')));
});

test('a capture that reports false after the relaunch is no approval', async t => {
  const w = world(t, {engineAnswers: {captured: false}});
  w.placeBundle();
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, false);
  assert.match(result.reason, /captured/);
  assert.ok(!existsSync(join(w.dir, 'approved.json')));
});

test('a capture confirmation seen in replayd\'s log waits for the operator\'s word; with no terminal the approve fails naming the console', async t => {
  const w = world(t);
  w.watcher.alerts = [0, 1];
  w.state.lines = [''];
  w.placeBundle();
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(result.captureConfirmation, 'answered');
  assert.equal(w.operator.asked, 1);
  assert.match(w.logs.join('\n'), /capture confirmation/);

  const none = world(t);
  none.watcher.alerts = [0, 2];
  none.state.lines = [null];
  none.placeBundle();
  await assert.rejects(approveEngine(none.deps), error => (assert.equal(error.code, 'engine_capture_confirmation'), assert.match(error.message, /console/), true));
  assert.ok(!existsSync(join(none.dir, 'approved.json')));
});

test('the first approve\'s capture after a same-identity rebuild is watched: a confirmation it raises waits for the operator', async t => {
  const w = world(t);
  w.watcher.alerts = [1, 0];
  w.placeBundle();
  w.state.lines = [null];
  await assert.rejects(approveEngine(w.deps), {code: 'engine_capture_confirmation'});
  assert.ok(!existsSync(join(w.dir, 'approved.json')));
});

for (const [why, set] of [['cannot start', watcher => { watcher.ready = false; }], ['ends on its own after starting', watcher => { watcher.intact = false; }]]) {
  test(`when replayd's log stream ${why}, the approve asks the operator as if a confirmation had appeared`, async t => {
    const w = world(t);
    set(w.watcher);
    w.state.lines = [''];
    w.placeBundle();
    const result = await approveEngine(w.deps);
    assert.equal(result.approved, true);
    assert.equal(result.captureConfirmation, 'unwatched');
    assert.equal(w.operator.asked, 1);
  });
}

// ---- approve promotes a pending build (design ruling 1118) ----

const previousBuild = w => /<key>CUAEngineBuild<\/key>\s*<string>([^<]*)</.exec(readFileSync(join(w.dir, 'previous', 'Contents', 'Info.plist'), 'utf8'))[1];

test('approve promotes the pending build: the engine stopped, the approved bundle moved aside and the pending one in, relaunched and approved; the pending slot and pending.json gone', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  const serving = await w.startEngine();
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(result.build, NEW_BUILD);
  assert.equal(serving.stopped, true, 'the serving engine was stopped for the promote');
  assert.equal(approves(serving), 0, 'the old engine is not the one approved');
  assert.equal(w.plistBuild(), NEW_BUILD);
  assert.equal(previousBuild(w), OLD_BUILD, 'the old approved bundle is kept aside');
  assert.equal(w.json('approved.json').build, NEW_BUILD);
  assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, NEW_BUILD);
  assert.equal(w.pendingBuild(), null);
  assert.ok(!existsSync(join(w.dir, 'pending.json')));
  assert.equal(opened(w).length, 2, 'launched after the promote, then relaunched for the capture');
  assert.match(w.logs.join('\n'), /promoted/);
});

test('approve with a pending build and no approved bundle promotes it into the empty approved path', async t => {
  const w = world(t);
  w.placePending();
  writeFileSync(join(w.dir, 'build-failed.json'), JSON.stringify({code: 'engine_build_failed', cause: 'an older failure', failedAt: '2026-11-22T00:00:00.000Z'}));
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(w.plistBuild(), NEW_BUILD);
  assert.ok(!existsSync(join(w.dir, 'previous')));
  assert.ok(!existsSync(join(w.dir, 'build-failed.json')), 'an approve supersedes a failed build\'s record (ruling 1148)');
});

// A grant that stays false with no one at the terminal (thrown), the operator's "n" (returned), and a capture that
// reports false after the relaunch (returned): each after the promote.
for (const [why, setup] of [
  ['a grant pending with no terminal', w => { w.state.accessibility = false; w.state.lines = [null]; }],
  ['the operator aborts', w => { w.state.accessibility = false; w.state.lines = ['n']; }],
  ['no capture after the relaunch', w => { w.state.captured = false; }],
]) {
  test(`a failed approve after the promote (${why}) restores the previous bundle: the previous approved engine keeps serving, approved.json unchanged, the build pending again`, async t => {
    const w = world(t);
    w.placeBundle({approved: true});
    w.placePending();
    const approved = w.text('approved.json');
    setup(w);
    let result = null;
    try { result = await approveEngine(w.deps); } catch (error) { assert.equal(error.code, 'engine_grant_pending'); }
    if (result) assert.equal(result.approved, false);
    assert.equal(w.plistBuild(), OLD_BUILD, 'the previous bundle is back at the approved path');
    assert.equal(w.text('approved.json'), approved);
    assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, OLD_BUILD, 'the previous approved engine is the installed one again');
    assert.equal(w.pendingBuild(), NEW_BUILD, 'the new build is pending again, for the next approve');
    assert.equal(w.json('pending.json').build, NEW_BUILD);
    assert.ok(w.engines.every(engine => engine.stopped), 'the promoted engine is not left running from a bundle that moved');
    assert.match(w.logs.join('\n'), /rolled the promote back: the approved build bbbbbbbbbbbb is back/);
    assert.ok(!existsSync(join(w.dir, 'promoting.json')));
  });
}

// `promote: false` (acceptance item 14, which must approve the build it tested): decided under the approve lock, so a
// build published before it cannot be promoted, and `expectedBuild` is checked before anything prompts.
test('approve with promote: false refuses a pending build under its lock, moving and launching nothing', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  const approved = w.text('approved.json');
  await assert.rejects(approveEngine({...w.deps, promote: false, expectedBuild: OLD_BUILD}), {code: 'engine_pending_build'});
  assert.equal(w.plistBuild(), OLD_BUILD);
  assert.equal(w.pendingBuild(), NEW_BUILD, 'the pending build stays where it was');
  assert.equal(w.text('approved.json'), approved);
  assert.deepEqual(opened(w), []);
  assert.ok(!existsSync(join(w.dir, 'promoting.json')), 'the lock is released');
});

test('approve with promote: false approves the bundle at the approved path when nothing is pending, and only the expected build', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const result = await approveEngine({...w.deps, promote: false, expectedBuild: OLD_BUILD});
  assert.equal(result.approved, true);
  assert.equal(result.build, OLD_BUILD);
  const other = world(t);
  other.placeBundle({approved: true});
  await assert.rejects(approveEngine({...other.deps, promote: false, expectedBuild: NEW_BUILD}), {code: 'engine_unexpected_build'});
  assert.deepEqual(opened(other), [], 'refused before launching or prompting');
  assert.equal(other.engines.length, 0);
});

test('approve with a pending build refuses while another connection is open, before moving anything', async t => {
  const w = world(t, {engineAnswers: {connections: 1}});
  w.placeBundle({approved: true});
  w.placePending();
  const serving = await w.startEngine();
  await assert.rejects(approveEngine(w.deps), {code: 'engine_busy'});
  assert.equal(serving.stopped, false);
  assert.equal(w.plistBuild(), OLD_BUILD);
  assert.equal(w.pendingBuild(), NEW_BUILD);
  assert.deepEqual(opened(w), []);
});

// Approve reads the pending build's signature where it has claimed it (out of the slot), so every read but the approved
// bundle's is the pending build's here.
test('approve refuses a pending build whose signature cannot be read, or that is unsigned, before stopping or launching anything, and gives it back to the slot', async t => {
  for (const kind of [null, 'unreadable']) {
    const w = world(t);
    w.placeBundle({approved: true});
    w.placePending({kind: kind === 'unreadable' ? 'identity' : null});
    const serving = await w.startEngine();
    const runSync = (file, args) => (kind === 'unreadable' && args.at(-1) !== w.bundle ? CODESIGN_TIMED_OUT : fakeCodesignRead(file, args));
    await assert.rejects(approveEngine({...w.deps, runSync}), {code: kind ? 'engine_signature_unreadable' : 'engine_not_built'});
    assert.equal(w.plistBuild(), OLD_BUILD);
    assert.equal(w.pendingBuild(), NEW_BUILD);
    assert.equal(w.json('pending.json').build, NEW_BUILD);
    assert.equal(serving.stopped, false);
    assert.deepEqual(opened(w), []);
    assert.ok(!existsSync(join(w.dir, 'claimed')), 'nothing is left claimed');
  }
});

test('the foreground approve of a pending build launches the promoted engine in the foreground; the relaunch stays background', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  await w.startEngine();
  const result = await approveEngine({...w.deps, foreground: true});
  assert.equal(result.approved, true);
  assert.equal(result.build, NEW_BUILD, 'the promoted build is the one approved');
  assert.deepEqual(opened(w), [['/usr/bin/open', '-n', '-a', w.bundle], ['/usr/bin/open', '-n', '-g', '-a', w.bundle]]);
});

// An install from another checkout publishes build C into the slot while approve waits for the owner with B promoted.
test('a build published while a promoted approve waits, then a failed approve: the previous bundle comes back first, and the newer build keeps the slot', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  const approved = w.text('approved.json');
  w.state.accessibility = false;
  w.operator.next = async () => { await buildEngine(w.deps); return 'n'; };
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, false);
  assert.equal(w.plistBuild(), OLD_BUILD, 'the previous approved bundle is back');
  assert.equal(w.text('approved.json'), approved);
  assert.equal(w.pendingBuild(), w.checkoutBuild(), 'the build made meanwhile keeps the slot');
  assert.equal(w.json('pending.json').build, w.checkoutBuild());
  assert.equal(result.rollback.pendingAgain, false, 'the promoted build gave way to the newer one');
  assert.ok(!existsSync(join(w.dir, 'previous')));
});

test('a build published while a promoted approve waits, then a successful approve: the newer build and its pending.json stay', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  w.watcher.alerts = [1];
  w.operator.next = async () => { await buildEngine(w.deps); return ''; };
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(w.json('approved.json').build, NEW_BUILD);
  assert.equal(w.plistBuild(), NEW_BUILD, 'the build published meanwhile did not undo the live promote');
  assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, NEW_BUILD);
  assert.ok(!existsSync(join(w.dir, 'promoting.json')));
  assert.equal(w.pendingBuild(), w.checkoutBuild(), 'never the slot\'s new occupant');
  assert.equal(w.json('pending.json').build, w.checkoutBuild());
});

// Approve inspects the pending build B, then waits for the running engine to stop; an install publishing C in that wait
// must not have C promoted and approved in B's place: B is claimed before the wait, and C stays pending for its own approve.
test('a build published while approve waits for the running engine to stop is not promoted: the build approve inspected is the one approved, and the newer stays pending', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  const serving = await w.startEngine();
  let published = null;
  const request = async (socket, method, params) => {
    const answer = await rpc(socket, method, params);
    if (method === 'shutdown' && !published) published = await buildEngine(w.deps);
    return answer;
  };
  const result = await approveEngine({...w.deps, request});
  assert.equal(published?.pending, true, 'the build published during the stop\'s wait');
  assert.equal(serving.stopped, true);
  assert.equal(result.approved, true);
  assert.equal(result.build, NEW_BUILD, 'the inspected build is the approved one');
  assert.equal(w.plistBuild(), NEW_BUILD);
  assert.equal(w.json('approved.json').build, NEW_BUILD);
  assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, NEW_BUILD);
  assert.equal(w.pendingBuild(), w.checkoutBuild(), 'the build published meanwhile waits for its own approval');
  assert.equal(w.json('pending.json').build, w.checkoutBuild());
  assert.ok(!existsSync(join(w.dir, 'promoting.json')));
});

// The same source built ad hoc while approve waits for the owner with the identity-signed build of that source promoted
// lands in the slot the promote vacated: a pending build of the approved build, with a record of its own, which
// approve's success must not delete.
test('a same-build publication made during a successful approve keeps its pending.json: only the claimed publication\'s record is removed', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending({build: w.checkoutBuild()});
  const claimed = w.json('pending.json');
  w.watcher.alerts = [1];
  w.operator.next = async () => { await buildEngine({...w.deps, identity: 'adhoc'}); return ''; };
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(result.build, w.checkoutBuild());
  assert.equal(w.pendingBuild(), w.checkoutBuild(), 'the same-source build published meanwhile stays in the slot');
  const record = w.json('pending.json');
  assert.equal(record.build, w.checkoutBuild(), 'its record is kept');
  assert.notEqual(record.builtAt, claimed.builtAt, 'it is the new publication\'s record, not the claimed one\'s');
});

test('approve interrupted at the owner\'s prompt rolls the promote back: the previous bundle serves again, approved.json unchanged', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  const approved = w.text('approved.json');
  w.state.accessibility = false;
  const interrupt = new AbortController();
  w.operator.next = () => { setImmediate(() => interrupt.abort()); return new Promise(() => {}); };
  await assert.rejects(approveEngine({...w.deps, signal: interrupt.signal}), {code: 'engine_approve_interrupted'});
  assert.equal(w.plistBuild(), OLD_BUILD);
  assert.equal(w.text('approved.json'), approved);
  assert.equal(w.pendingBuild(), NEW_BUILD);
  assert.ok(w.engines.every(engine => engine.stopped));
});

// `cua engine approve` through the CLI: stdout and stderr kept, `deps` the world's.
async function approveThroughCli(t, w, deps = {}) {
  const out = [];
  const err = [];
  // Strings only: the test runner's own frames on stdout are buffers, and pass through.
  const keep = (stream, into) => { const write = stream.write.bind(stream); t.mock.method(stream, 'write', (chunk, ...rest) => (typeof chunk === 'string' ? (into.push(chunk), true) : write(chunk, ...rest))); };
  keep(process.stdout, out);
  keep(process.stderr, err);
  try { return {status: await main(['engine', 'approve'], {platform: 'darwin', ...w.deps, ...deps}), out: out.join(''), err: err.join('')}; } finally { t.mock.restoreAll(); }
}

test('Ctrl-C at cua engine approve\'s prompt goes through the rollback', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  const approved = w.text('approved.json');
  w.state.accessibility = false;
  const operator = {next: () => { setImmediate(() => process.emit('SIGINT')); return new Promise(() => {}); }, close() {}};
  const {status, err} = await approveThroughCli(t, w, {operator});
  assert.equal(status, 1);
  assert.match(err, /interrupted/);
  assert.equal(w.plistBuild(), OLD_BUILD);
  assert.equal(w.text('approved.json'), approved);
  assert.equal(w.pendingBuild(), NEW_BUILD);
  assert.equal(process.listenerCount('SIGINT'), 0, 'the handler is gone once approve returns');
});

// A promote cut short (kill -9): `previous` holds the approved bundle and the approved path holds the candidate, or
// none. The candidate is a new build, or (`sameBuild`) the approved build re-signed ad hoc, which only the signature
// tells apart.
function placeInterruptedPromote(w, {candidateAtPath = true, sameBuild = false} = {}) {
  w.placeBundle({approved: true});
  renameSync(w.bundle, join(w.dir, 'previous'));
  w.placePending(sameBuild ? {build: OLD_BUILD, kind: 'adhoc'} : {});
  if (candidateAtPath) renameSync(w.pendingBundle, w.bundle);
}
const KILLED = [{candidateAtPath: true}, {candidateAtPath: false}, {candidateAtPath: true, sameBuild: true}];

test('the next approve first recovers a promote that was killed: the approved bundle back at its path, the candidate pending again', async t => {
  for (const killed of KILLED) {
    const w = world(t);
    placeInterruptedPromote(w, killed);
    writeFileSync(join(w.dir, 'promoting.json'), JSON.stringify({pid: 99_999_999}));
    const approved = w.text('approved.json');
    w.state.accessibility = false;
    w.state.lines = ['n'];
    const result = await approveEngine(w.deps);
    const label = JSON.stringify(killed);
    assert.equal(result.approved, false, label);
    assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead})?.build, OLD_BUILD, `the approved bundle, signature and all, serves again: ${label}`);
    assert.equal(w.text('approved.json'), approved);
    assert.equal(w.pendingBuild(), killed.sameBuild ? OLD_BUILD : NEW_BUILD, label);
    assert.match(w.logs.join('\n'), /interrupted/);
    assert.ok(!existsSync(join(w.dir, 'promoting.json')), 'the stale marker is replaced, then released');
  }
});

test('the next build also recovers a promote that was killed (its promoting.json naming a process that is gone) before publishing its own', async t => {
  for (const killed of KILLED.filter(k => k.candidateAtPath)) {
    const w = world(t);
    placeInterruptedPromote(w, killed);
    writeFileSync(join(w.dir, 'promoting.json'), JSON.stringify({pid: 99_999_999}));
    const result = await buildEngine(w.deps);
    const label = JSON.stringify(killed);
    assert.equal(result.pending, true, label);
    assert.equal(w.plistBuild(), OLD_BUILD, label);
    assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead})?.build, OLD_BUILD, label);
    assert.equal(w.pendingBuild(), w.checkoutBuild());
    assert.ok(!existsSync(join(w.dir, 'previous')), label);
  }
});

// An approve killed after it claimed the pending build (out of the slot) and before the claimed build reached the
// approved path: while the running engine stopped, or between its two renames.
test('a build an approve claimed before it was killed goes back to the slot at the next approve or build, unless a newer build holds it', async t => {
  for (const next of ['approve', 'build']) {
    for (const between of [false, true]) {
      for (const newer of [false, true]) {
        const w = world(t);
        w.placeBundle({approved: true});
        w.placePending();
        mkdirSync(join(w.dir, 'claimed'));
        renameSync(w.pendingBundle, join(w.dir, 'claimed', BUNDLE_NAME));
        if (between) renameSync(w.bundle, join(w.dir, 'previous'));
        if (newer) w.placePending({build: 'd'.repeat(64)});
        writeFileSync(join(w.dir, 'promoting.json'), JSON.stringify({pid: 99_999_999}));
        const label = JSON.stringify({next, between, newer});
        if (next === 'approve') await approveEngine({...w.deps, promote: false}).catch(error => assert.equal(error.code, 'engine_pending_build', label));
        else await buildEngine(w.deps);
        assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead})?.build, OLD_BUILD, label);
        assert.ok(!existsSync(join(w.dir, 'claimed')), label);
        if (next === 'approve') assert.equal(w.pendingBuild(), newer ? 'd'.repeat(64) : NEW_BUILD, label);
        assert.match(w.logs.join('\n'), newer ? /build cccccccccccc was dropped/ : /build cccccccccccc is pending again/, label);
      }
    }
  }
});

test('a claimed build of an approve that is still alive is left alone by a build', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  mkdirSync(join(w.dir, 'claimed'));
  renameSync(w.pendingBundle, join(w.dir, 'claimed', BUNDLE_NAME));
  writeFileSync(join(w.dir, 'promoting.json'), JSON.stringify({pid: process.pid}));
  await buildEngine(w.deps);
  assert.ok(existsSync(join(w.dir, 'claimed', BUNDLE_NAME)), 'the live approve keeps its claim');
  assert.equal(w.pendingBuild(), w.checkoutBuild());
});

test('a promote whose process is still alive (an approve waiting for the owner) is not mistaken for an interrupted one', async t => {
  const w = world(t);
  placeInterruptedPromote(w);
  writeFileSync(join(w.dir, 'promoting.json'), JSON.stringify({pid: process.pid}));
  await buildEngine(w.deps);
  assert.equal(w.plistBuild(), NEW_BUILD, 'the live approve\'s promoted build is left at the approved path');
  assert.equal(previousBuild(w), OLD_BUILD);
});

// A second `cua engine approve` while the first waits for the owner with its build promoted: refused before it reads
// the slot, so it can neither approve the promoted bundle in place nor promote a build published meanwhile over the
// first's `previous`; the first's rollback then stands.
test('a second approve while one is in progress is refused, naming it, and disturbs neither its promote nor its rollback', async t => {
  for (const buildMeanwhile of [false, true]) {
    const w = world(t);
    w.placeBundle({approved: true});
    w.placePending();
    const approved = w.text('approved.json');
    w.state.accessibility = false;
    let second;
    w.operator.next = async () => {
      if (buildMeanwhile) await buildEngine(w.deps);
      w.state.accessibility = true;
      second = await approveEngine({...w.deps, operator: {next: async () => ''}}).then(() => 'approved', error => error);
      w.state.accessibility = false;
      return 'n';
    };
    const result = await approveEngine(w.deps);
    const label = `a build meanwhile: ${buildMeanwhile}`;
    assert.equal(second.code, 'engine_approve_in_progress', label);
    assert.match(second.message, new RegExp(`pid ${process.pid}\\b`));
    assert.match(second.hint, /Ctrl-C/);
    assert.equal(result.approved, false);
    assert.equal(w.text('approved.json'), approved, 'approved.json byte for byte');
    assert.equal(w.plistBuild(), OLD_BUILD, label);
    assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead})?.build, OLD_BUILD);
    assert.equal(w.pendingBuild(), buildMeanwhile ? w.checkoutBuild() : NEW_BUILD, label);
    assert.ok(!existsSync(join(w.dir, 'promoting.json')), 'released once the first approve returns');
  }
});

test('approve takes its lock even with no pending build, and releases it on success and on failure', async t => {
  const w = world(t);
  w.placeBundle();
  w.watcher.alerts = [1];
  let second;
  w.operator.next = async () => { second = await approveEngine(w.deps).catch(error => error); return ''; };
  const result = await approveEngine(w.deps);
  assert.equal(result.approved, true);
  assert.equal(second.code, 'engine_approve_in_progress');
  assert.ok(!existsSync(join(w.dir, 'promoting.json')));
  await assert.rejects(approveEngine({...w.deps, dir: join(w.home, 'empty')}), {code: 'engine_not_built'});
  assert.ok(!existsSync(join(w.home, 'empty', 'promoting.json')));
});

// A second approve that starts the instant promoting.json appears: the marker must already name its holder, or the
// second reads an empty file as an approve that is gone and takes the live lock over. The name's appearance is caught
// as the kernel makes it (open for a write, link for a hard link), with the write after an open held until the second ran.
test('the approve lock appears with its holder in it: a second approve at that instant is refused, never takes it over', async t => {
  const w = world(t);
  const lock = join(w.dir, 'promoting.json');
  let second = null;
  let raced = false;
  const race = () => { if (raced) return; raced = true; second = approveEngine(w.deps).then(() => 'approved', error => error); };
  const real = {writeFileSync: fs.writeFileSync, linkSync: fs.linkSync};
  t.after(() => { Object.assign(fs, real); syncBuiltinESMExports(); });
  fs.writeFileSync = (path, data, options) => {
    if (path !== lock) return real.writeFileSync(path, data, options);
    const fd = fs.openSync(path, options?.flag ?? 'w', options?.mode);
    try { race(); fs.writeSync(fd, data); } finally { fs.closeSync(fd); }
  };
  fs.linkSync = (from, to) => { real.linkSync(from, to); if (to === lock) race(); };
  syncBuiltinESMExports();
  await assert.rejects(approveEngine(w.deps), {code: 'engine_not_built'});
  Object.assign(fs, real);
  syncBuiltinESMExports();
  assert.ok(raced, 'the second approve ran as the lock appeared');
  const refused = await second;
  assert.equal(refused?.code, 'engine_approve_in_progress');
  assert.match(refused.message, new RegExp(`pid ${process.pid}\\b`));
  assert.ok(!existsSync(lock), 'released by its holder');
});

test('a promoted engine that refuses the rollback\'s stop: the bundles go back, and the owner is told it still holds the socket', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending();
  w.state.captured = false;
  let approvesSeen = 0;
  w.state.onApprove = state => { if (++approvesSeen === 2) state.connections = 1; };
  const {status, out, err} = await approveThroughCli(t, w);
  assert.equal(status, 1);
  assert.equal(w.plistBuild(), OLD_BUILD, 'the on-disk rollback stands');
  assert.equal(w.pendingBuild(), NEW_BUILD);
  const candidate = w.engines.at(-1);
  assert.equal(candidate.stopped, false);
  assert.doesNotMatch(err + out, /keeps serving/);
  assert.match(out, new RegExp(`pid ${candidate.pid}\\b.*socket.*cua engine stop`));
});

// The same build re-signed under another identity, busy at the rollback: the client's ping compares version and build
// only, so it keeps serving new sessions until it stops, and the owner is told so; the next build or approve stops it
// once it is idle.
test('a re-signed promoted engine of the same build that refuses the rollback\'s stop: the owner is told it keeps serving new sessions until cua engine stop', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  w.placePending({build: OLD_BUILD, kind: 'adhoc'});
  w.state.captured = false;
  let approvesSeen = 0;
  w.state.onApprove = state => { if (++approvesSeen === 2) state.connections = 1; };
  const {status, out} = await approveThroughCli(t, w);
  assert.equal(status, 1);
  assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead})?.build, OLD_BUILD, 'the approved bundle, signature and all, is back on disk');
  const candidate = w.engines.at(-1);
  assert.equal(candidate.stopped, false);
  assert.match(out, new RegExp(`pid ${candidate.pid}\\b.*keeps serving new sessions.*cua engine stop`));
  assert.doesNotMatch(out, /sessions refuse/);
  assert.match(out, /next cua engine build or approve also stops it/, 'recorded, so the automatic stop is promised');
});

// The promoted engine busy at the rollback's stop, and candidate.json not saved: the disk full when it is written, or
// the engine's pid unreadable so there is nothing to record. The previous bundle is back either way, and the owner is
// given only the remedy that will happen: cua engine stop by hand.
test('a promoted engine left running that could not be recorded: the previous bundle is back first, and only the manual cua engine stop is promised', async t => {
  for (const why of ['the record cannot be written', 'the pid is unknown']) {
    const w = world(t);
    w.placeBundle({approved: true});
    w.placePending();
    w.state.captured = false;
    let approvesSeen = 0;
    w.state.onApprove = state => {
      if (++approvesSeen !== 2) return;
      state.connections = 1;
      if (why === 'the pid is unknown') state.onStatus = () => { throw new EngineFailure(-32603, 'status unavailable', 'internalError'); };
    };
    if (why === 'the record cannot be written') {
      const real = fs.writeFileSync;
      t.after(() => { fs.writeFileSync = real; syncBuiltinESMExports(); });
      fs.writeFileSync = (path, ...rest) => {
        if (String(path).startsWith(join(w.dir, 'candidate.json'))) throw Object.assign(new Error('ENOSPC: no space left on device'), {code: 'ENOSPC'});
        return real(path, ...rest);
      };
      syncBuiltinESMExports();
    }
    const {status, out} = await approveThroughCli(t, w);
    assert.equal(status, 1, why);
    assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead})?.build, OLD_BUILD, `the previous bundle is back: ${why}`);
    assert.equal(w.pendingBuild(), NEW_BUILD, why);
    assert.ok(!existsSync(join(w.dir, 'candidate.json')), why);
    assert.equal(w.engines.at(-1).stopped, false, why);
    assert.match(out, /run cua engine stop once it is idle/, why);
    assert.doesNotMatch(out, /next cua engine build or approve/, why);
  }
});

test('the next build or approve stops a promoted engine a rollback left running, once it is idle, and leaves it while it is busy', async t => {
  for (const next of ['build', 'approve']) {
    const w = world(t);
    w.placeBundle({approved: true});
    w.placePending({build: OLD_BUILD, kind: 'adhoc'});
    w.state.captured = false;
    let approvesSeen = 0;
    w.state.onApprove = state => { if (++approvesSeen === 2) state.connections = 1; };
    const result = await approveEngine(w.deps);
    const candidate = w.engines.at(-1);
    assert.equal(result.rollback.candidateRunning.pid, candidate.pid);
    // Busy still: left running, whatever the next command does.
    const again = () => (next === 'build' ? buildEngine(w.deps) : approveEngine({...w.deps, promote: false}).catch(error => error));
    await again();
    assert.equal(candidate.stopped, false, `${next}: a busy candidate is left running`);
    w.state.connections = 0;
    w.state.onApprove = null;
    await again();
    assert.equal(candidate.stopped, true, `${next}: the idle candidate is stopped`);
    assert.match(w.logs.join('\n'), new RegExp(`stopped the promoted build's engine \\(pid ${candidate.pid}\\)`));
  }
});

test('a failed first approve says the build is pending again and claims no previous build came back', async t => {
  const w = world(t);
  w.placePending();
  w.state.captured = false;
  const {status, out} = await approveThroughCli(t, w);
  assert.equal(status, 1);
  assert.ok(!existsSync(w.bundle));
  assert.equal(w.pendingBuild(), NEW_BUILD);
  assert.match(out, /pending again/);
  assert.doesNotMatch(out, /previous build/);
});

// ---- cua install over the real build: never an approval ----

// `cua install` through the CLI's own handler: the runtime installer stubbed, the macOS engine step real, with this
// world's fakes as its engine deps; `env` the selection.
async function installThroughCli(t, w, args, env) {
  const runtimePin = {release: '0.0.1-fixture', platform: process.platform, arch: process.arch, appVersion: '0.0.1', archive: {url: 'https://example.invalid/runtime'}};
  const deps = {home: join(w.home, 'cua-home'), platform: 'darwin', env: {...w.deps.env, ...env}, pins: () => [runtimePin], nodePins: () => [], enginePin: () => null,
    installRuntime: async () => ({release: '0.0.1-fixture', root: '/fixture/runtime', changed: false, record: {source: 'archive'}}),
    installMacosEngine: options => installMacosEngine({...options, engine: w.deps})};
  const out = [];
  const keep = (stream, into) => { const write = stream.write.bind(stream); t.mock.method(stream, 'write', (chunk, ...rest) => (typeof chunk === 'string' ? (into?.push(chunk), true) : write(chunk, ...rest))); };
  keep(process.stdout, out);
  keep(process.stderr);
  try { return {status: await main(['install', '--no-node', ...args, '--json'], deps), answer: JSON.parse(out.join(''))}; } finally { t.mock.restoreAll(); }
}

for (const [label, args, env] of [['plain install, selected', [], {CUA_NATIVE_ENGINE: 'cua'}], ['install --engine', ['--engine'], {}]]) {
  test(`${label}: a fresh Mac gets a pending build and no approved.json; nothing launched, requested or asked`, async t => {
    const w = world(t);
    w.state.lines = [''];
    const {status, answer} = await installThroughCli(t, w, args, env);
    assert.equal(status, 0);
    assert.equal(answer.engine.pending, true);
    assert.equal(answer.engine.approved, false);
    assert.equal(w.pendingBuild(), w.checkoutBuild());
    assert.ok(!existsSync(join(w.dir, 'approved.json')), 'approved.json stays absent');
    assert.ok(!existsSync(w.bundle));
    assert.deepEqual(opened(w), []);
    assert.equal(w.engines.length, 0);
    assert.equal(w.operator.asked, 0);
  });

  test(`${label}: with an approved engine serving, it keeps serving (same bundle, approved.json unchanged in full, the engine not stopped) beside a pending build, and nothing is approved`, async t => {
    const w = world(t);
    w.placeBundle({approved: true});
    const approved = w.text('approved.json');
    const serving = await w.startEngine();
    w.state.lines = [''];
    const {status, answer} = await installThroughCli(t, w, args, env);
    assert.equal(status, 0);
    assert.equal(answer.engine.changed, true);
    assert.equal(answer.engine.approved, false);
    assert.equal(w.text('approved.json'), approved, 'approved.json byte for byte');
    assert.equal(w.plistBuild(), OLD_BUILD);
    assert.equal(serving.stopped, false);
    assert.deepEqual(serving.received, [], 'no status, no shutdown, no approve');
    assert.deepEqual(opened(w), []);
    assert.equal(w.engines.length, 1);
    assert.equal(w.operator.asked, 0);
    assert.equal(w.pendingBuild(), w.checkoutBuild());
    assert.equal(installedEngine({dir: w.dir, runSync: fakeCodesignRead}).build, OLD_BUILD);
    noIdentity(answer, 'the answer');
  });
}

test('install over the approved bundle already at this build builds nothing and reports it approved', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild(), approved: true});
  const {answer} = await installThroughCli(t, w, ['--engine'], {});
  assert.equal(answer.engine.changed, false);
  assert.equal(answer.engine.pending, false);
  assert.equal(answer.engine.approved, true);
  assert.deepEqual(w.calls, []);
});

// ---- the operator's lines and replayd's log ----

test('the line reader answers one question per line, discards lines typed before a question, and answers null once its input has ended', async () => {
  const input = new PassThrough();
  const reader = lineReader(input);
  input.write('typed ahead\n');
  await new Promise(resolve => setImmediate(resolve));
  const first = reader.next();
  input.write('\n');
  assert.equal(await first, '', 'the line typed before the question is not its answer');
  const abandoned = reader.next();
  const second = reader.next();
  input.write('n\n');
  assert.equal(await second, 'n', 'a new question replaces one left unanswered');
  let settled = false;
  abandoned.then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  input.end();
  assert.equal(await reader.next(), null);
  reader.close();
});

// A stand-in for `log stream --style ndjson`: its banner, then the given lines, then it waits to be killed.
const fakeLog = lines => () => spawn(process.execPath, ['-e', `process.stdout.write('Filtering the log data using ...\\n' + ${JSON.stringify(lines.map(l => JSON.stringify(l) + '\n').join(''))}); setInterval(() => {}, 1000);`], {stdio: ['ignore', 'pipe', 'ignore']});

test('the capture watch counts replayd\'s SCAlert lines once its stream is up, keeping no line', async () => {
  const watch = watchCaptureAlerts({spawnLog: fakeLog([
    {eventMessage: '+[SCAlert userAcknowledgementAlertWithBundleID:] io.github.ssfskim.cua.engine', processImagePath: '/usr/libexec/replayd'},
    {eventMessage: 'something else'},
  ])});
  assert.equal(await watch.ready, true);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(await watch.stop(), {alerts: 1, intact: true});
});

// replayd's lines at a capture stream's start with no alert shown (the mini, 2026-10-20 22:15:50Z, M1b.5).
test('the capture watch does not count SCAlertStatsManager\'s bookkeeping lines', async () => {
  const watch = watchCaptureAlerts({spawnLog: fakeLog([
    '-[SCAlertStatsManager approveOnStreamStartWithCanonicalBundleID:auditToken:streamID:methodType:]:118',
    '-[SCAlertStatsManager requireAlertWithCanonicalBundleID:auditToken:]:161',
    '-[SCAlertStatsManager updateClientWithIdentifier:lastUsedDate:lastAlertedDate:]:262',
    '-[SCAlertStatsManager requirePrivacyHintWithCanonicalBundleID:auditToken:]:205',
  ].map(eventMessage => ({eventMessage: `[INFO] ${eventMessage}`, processImagePath: '/usr/libexec/replayd'})))});
  assert.equal(await watch.ready, true);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(await watch.stop(), {alerts: 0, intact: true});
  assert.equal(CAPTURE_ALERT_PREDICATE, 'process == "replayd" AND eventMessage CONTAINS "[SCAlert "');
});

test('a capture watch whose stream ends after it started is not intact', async () => {
  const watch = watchCaptureAlerts({spawnLog: () => spawn(process.execPath, ['-e', 'process.stdout.write("Filtering the log data using ...\\n")'], {stdio: ['ignore', 'pipe', 'ignore']})});
  assert.equal(await watch.ready, true);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(await watch.stop(), {alerts: 0, intact: false});
});

test('a capture watch whose stream cannot start is not ready', async () => {
  const broken = watchCaptureAlerts({spawnLog: () => spawn(process.execPath, ['-e', 'process.exit(1)'], {stdio: ['ignore', 'pipe', 'ignore']})});
  assert.equal(await broken.ready, false);
  assert.deepEqual(await broken.stop(), {alerts: 0, intact: false});
  const missing = watchCaptureAlerts({spawnLog: () => { throw new Error('no log'); }});
  assert.equal(await missing.ready, false);
});

// ---- the remedy follows what approve would take (design ruling 1374) ----

// approveCandidate is approve's own choice (approveExclusively promotes the slot it names) and the input of every remedy
// for no usable approved engine (engine-notice.mjs missingEngine). Each case: the remedy, then what approve does when the
// owner follows it, which must put a build at or above the minimum in use.
test('the remedy for no approved engine follows what approve would take: a valid pending build, a stale one, a newer failure, no builtAt', async t => {
  const MINIMUM = '0.2.0';
  const APPROVE_ALONE = 'to use it, run `cua engine approve` with the owner at the console';
  const REMOVE_SLOT = /remove the stale pending build \(pending\/ and pending\.json in cua's engine directory\), then run `cua engine approve`/;
  // A stale build (0.1.0) in the slot, pending.json with `builtAt` (or none), and optionally a recorded failure.
  const placeStale = (w, {builtAt = '2026-11-01T00:00:00.000Z', failedAt = null} = {}) => {
    mkdirSync(join(w.pendingBundle, 'Contents', 'MacOS'), {recursive: true});
    writeFileSync(join(w.pendingBundle, 'Contents', 'Info.plist'), infoPlist({version: '0.1.0', build: NEW_BUILD}));
    markSigned(w.pendingBundle, 'identity');
    writeFileSync(join(w.dir, 'pending.json'), JSON.stringify({build: NEW_BUILD, identity: CERT_SHA1, ...(builtAt ? {builtAt} : {})}));
    if (failedAt) writeFileSync(join(w.dir, 'build-failed.json'), JSON.stringify({code: 'engine_build_failed', cause: 'the swift build failed', failedAt}));
  };
  const remedyFor = w => {
    const candidate = approveCandidate({dir: w.dir});
    const engine = {location: () => readApprovedLocation({dir: w.dir, runSync: fakeCodesignRead}), sourceBuild: w.checkoutBuild};
    return {candidate, fallback: missingEngine({pending: candidate, buildFailure: readBuildFailure({dir: w.dir}), minimum: MINIMUM,
      staleSlot: () => staleSlotIn({env: w.deps.env, engine, pending: candidate, minimum: MINIMUM})})};
  };

  // A valid pending build: approve alone, and approve promotes exactly it.
  const valid = world(t);
  valid.placePending();
  const fresh = remedyFor(valid);
  assert.equal(fresh.candidate.bundlePath, valid.pendingBundle);
  assert.equal(fresh.fallback.remedy, APPROVE_ALONE);
  assert.equal((await approveEngine(valid.deps)).build, fresh.candidate.build, 'approve promotes the build the remedy names');

  // A stale build in the slot, the bundle in place this plugin's signed source (install leaves it): approve would take
  // the stale build, so the remedy removes the slot, whatever the failure's age or the build time; then approve takes
  // the bundle in place.
  for (const [label, stale] of [['a stale pending build', {}], ['a failure newer than it', {failedAt: '2026-11-02T00:00:00.000Z'}], ['no builtAt', {builtAt: null, failedAt: '2026-11-02T00:00:00.000Z'}]]) {
    const w = world(t);
    w.placeBundle({build: w.checkoutBuild()});
    placeStale(w, stale);
    const {candidate, fallback} = remedyFor(w);
    assert.equal(candidate.bundlePath, w.pendingBundle, `${label}: approve would take the stale build`);
    assert.match(fallback.remedy, REMOVE_SLOT, label);
    assert.doesNotMatch(fallback.remedy, /run `cua install --engine`|build it with `cua install --engine`/, label);
    fs.rmSync(join(w.dir, 'pending'), {recursive: true});
    fs.rmSync(join(w.dir, 'pending.json'));
    assert.equal(approveCandidate({dir: w.dir}), null, `${label}: the slot removed, approve takes the bundle in place`);
    assert.equal((await approveEngine(w.deps)).build, w.checkoutBuild(), label);
  }

  // A stale build in the slot with no bundle in place: install replaces the slot, so install then approve; the build
  // install publishes is what approve then takes.
  const rebuild = world(t);
  placeStale(rebuild, {failedAt: '2026-11-02T00:00:00.000Z'});
  const {fallback} = remedyFor(rebuild);
  assert.match(fallback.remedy, /`cua install --engine`, then `cua engine approve`/);
  await buildEngine(rebuild.deps);
  assert.equal(approveCandidate({dir: rebuild.dir}).build, rebuild.checkoutBuild(), 'install published this plugin\'s build in the slot');
  assert.equal((await approveEngine(rebuild.deps)).build, rebuild.checkoutBuild());
});

// ---- nothing puts a build below the minimum in use (design ruling 1376) ----

// The two primitives that put a build in use refuse one older than the service's minimum (or of a version this cua cannot
// read, as approveCandidate's remedies treat it): promote, which moves a claimed build into the approved path, and
// approveAtPath, which approves the bundle there. The refusal leaves the slot where it was (approve's own claim given
// back), approved.json and the approved bundle as they were, and nothing launched; its one remedy removes the slot, then
// installs.
const BELOW_MINIMUM = {code: 'engine_below_minimum', message: /older than 0\.2\.0, the oldest this cua drives|a version this cua cannot read/};
// A signed build of `version` in the pending slot (or `at` another path), with pending.json naming it (`record`).
function placeBelowMinimum(w, {version = '0.1.0', build = NEW_BUILD, at = w.pendingBundle, record = true} = {}) {
  mkdirSync(join(at, 'Contents', 'MacOS'), {recursive: true});
  writeFileSync(join(at, 'Contents', 'Info.plist'), infoPlist({version, build}));
  markSigned(at, 'identity');
  if (record) writeFileSync(join(w.dir, 'pending.json'), JSON.stringify({build, identity: CERT_SHA1, builtAt: '2026-11-01T00:00:00.000Z'}));
}
// What a refused approve leaves as it was: approved.json, the approved bundle's Info.plist, the slot's and pending.json.
const readOr = path => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const inUse = w => ({approved: readOr(join(w.dir, 'approved.json')), bundle: readOr(join(w.bundle, 'Contents', 'Info.plist')),
  slot: readOr(join(w.pendingBundle, 'Contents', 'Info.plist')), pending: readOr(join(w.dir, 'pending.json'))});
async function assertRefused(w, deps = {}) {
  const before = inUse(w);
  const error = await approveEngine({...w.deps, ...deps}).then(() => null, error => error);
  assert.ok(error, 'approve refused');
  assert.equal(error.code, BELOW_MINIMUM.code, error.message);
  assert.match(error.message, BELOW_MINIMUM.message);
  assert.equal(error.hint, `remove ${join(w.dir, 'pending')} and ${join(w.dir, 'pending.json')}, then run cua install --engine`);
  assert.deepEqual(inUse(w), before, 'approved.json, the approved bundle and the slot as they were');
  assert.ok(!existsSync(join(w.dir, 'claimed')), 'approve\'s claim given back');
  assert.ok(!w.calls.some(c => c[0] === '/usr/bin/open'), 'nothing launched');
  return error;
}

test('(1) an approve interrupted after its claim: install recovers the stale build, then approve refuses it', async t => {
  for (const viaInstall of [true, false]) {
    const w = world(t);
    w.placeBundle({build: w.checkoutBuild()});
    placeBelowMinimum(w);
    mkdirSync(join(w.dir, 'claimed'));
    renameSync(w.pendingBundle, join(w.dir, 'claimed', BUNDLE_NAME));
    assert.equal(approveCandidate({dir: w.dir})?.bundlePath ?? null, null, 'no bundle to approve while the claim holds the build');
    if (viaInstall) {
      assert.equal((await buildEngine(w.deps)).changed, false, 'install recovers the claim, then leaves the bundle in place');
      assert.equal(w.pendingBuild(), NEW_BUILD, 'the stale build pending again');
      await assertRefused(w);
    } else {
      // approve's own recovery gives the claim back to the slot under its lock, then refuses what it would promote.
      const error = await approveEngine(w.deps).then(() => null, error => error);
      assert.equal(error?.code, BELOW_MINIMUM.code, error?.message);
      assert.ok(!w.calls.some(c => c[0] === '/usr/bin/open'), 'nothing launched');
      assert.ok(!existsSync(join(w.dir, 'claimed')));
      assert.ok(!existsSync(join(w.dir, 'approved.json')));
      assert.equal(w.plistBuild(), w.checkoutBuild());
    }
    assert.equal(w.pendingBuild(), NEW_BUILD, 'the stale build in the slot');
  }
});

test('(2) a newer failure for a missing identity: with the identity restored, install changes nothing, and approve refuses the stale build', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild()});
  placeBelowMinimum(w);
  const settings = join(w.home, '.config', 'cua', 'engine.json');
  const saved = readFileSync(settings, 'utf8');
  fs.rmSync(settings);
  await assert.rejects(buildEngine(w.deps), {code: 'engine_identity_missing'});
  assert.ok(existsSync(join(w.dir, 'build-failed.json')));
  writeFileSync(settings, saved);
  assert.equal((await buildEngine(w.deps)).changed, false);
  await assertRefused(w);
});

test('(3) the ordinary stale slot: install leaves it, and approve refuses it', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild()});
  placeBelowMinimum(w);
  await buildEngine(w.deps);
  await assertRefused(w);
});

test('(4) a build below the minimum at the approved path, named by pending.json or by no record at all, is not approved in place', async t => {
  for (const record of [true, false]) {
    const w = world(t);
    placeBelowMinimum(w, {at: w.bundle, record});
    if (record) assert.equal(approveCandidate({dir: w.dir}).bundlePath, w.bundle, 'the legacy layout: pending at the approved path');
    await assertRefused(w);
  }
});

// The callers of the primitives (engine.mjs approveExclusively): the promote of a slot candidate; approveAtPath with no
// candidate in the slot, and with promote: false (onboarding's item 14); `cua engine approve` above them.
test('the promote refuses a below-minimum claim before it stops the approved engine, and gives the claim back', async t => {
  const w = world(t);
  w.placeBundle({approved: true});
  const engine = await w.startEngine();
  placeBelowMinimum(w);
  await assertRefused(w);
  assert.equal(engine.stopped, false);
  assert.deepEqual(engine.received, [], 'the running engine not asked to stop');
  assert.equal(w.pendingBuild(), NEW_BUILD);
});

test('a pending build whose version cannot be read is refused as one below the minimum', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild()});
  placeBelowMinimum(w, {version: 'nightly'});
  assert.match((await assertRefused(w)).message, /a version this cua cannot read/);
});

test('approve with promote: false refuses a below-minimum bundle at the approved path', async t => {
  const w = world(t);
  placeBelowMinimum(w, {at: w.bundle, record: false});
  await assertRefused(w, {promote: false});
});

test('cua engine approve prints the refusal and its one remedy, and exits 1', async t => {
  const w = world(t);
  w.placeBundle({build: w.checkoutBuild()});
  placeBelowMinimum(w);
  const {status, err} = await approveThroughCli(t, w);
  assert.equal(status, 1);
  assert.match(err, /older than 0\.2\.0/);
  assert.ok(err.includes(`remove ${join(w.dir, 'pending')} and ${join(w.dir, 'pending.json')}, then run cua install --engine`), err);
  assert.equal(w.pendingBuild(), NEW_BUILD);
});

// Path (3)'s words (rulings 1376 and 1384): install leaves a stale build pending beside the bundle in place, and its line
// names the version it found ("unreadable" for one it cannot read), the minimum, and that approve refuses that build;
// never advice to approve it.
test('install\'s line for a below-minimum slot names its version, the minimum, and that approve refuses it', async t => {
  for (const [version, words] of [['0.1.0', '0.1.0'], ['nightly', 'unreadable']]) {
    const w = world(t);
    w.placeBundle({build: w.checkoutBuild()});
    placeBelowMinimum(w, {version});
    await buildEngine(w.deps);
    const line = w.logs.find(text => text.startsWith('build cccccccccccc'));
    assert.equal(line, `build cccccccccccc pending beside it is version ${words}, below the minimum 0.2.0; cua engine approve refuses it: `
      + `remove ${join(w.dir, 'pending')} and ${join(w.dir, 'pending.json')}, then cua engine approve (the owner at the console) approves the bundle at the approved path`);
    assert.doesNotMatch(w.logs.join('\n'), /still pending beside it \(cua engine approve to use it\)/);
  }
});
