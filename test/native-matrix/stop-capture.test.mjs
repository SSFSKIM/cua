// The device side of a stopped lane's capture (ruling 1282 (2); scripts/native-matrix/stop-capture.mjs): the run's own
// processes found by its journal and their exact executables, never by a name across the system; every step bounded and
// the whole within CAPTURE_BOUND_MS, a wedged step cut off and recorded; nothing at all off a GitHub-hosted runner.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CAPTURE_BOUND_MS, OFF_HOSTED, captureTargets, logPredicate, runBounded, stopCapture} from '../../scripts/native-matrix/stop-capture.mjs';

const T = 'Fri Nov 28 21:10:00 2026', OLD = 'Fri Nov 28 20:00:00 2026';
const ENGINE = '/Users/runner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine';
const TABLE = [
  {pid: 100, ppid: 1, uid: 501, start: T, command: 'node /Users/runner/work/cua/cua/scripts/native-baseline/serve.mjs'},
  {pid: 101, ppid: 100, uid: 501, start: T, command: 'node /Users/runner/.cua/runtime/repl/host.mjs'},
  {pid: 102, ppid: 101, uid: 501, start: T, command: '/bin/sh -c something'},
  {pid: 200, ppid: 1, uid: 501, start: T, command: ENGINE},
  {pid: 201, ppid: 1, uid: 501, start: T, command: `${ENGINE} --probe watch-activations`},
  {pid: 202, ppid: 1, uid: 501, start: T, command: '/Applications/Other.app/Contents/MacOS/cua-engine'},
  {pid: 300, ppid: 1, uid: 501, start: T, command: 'node /some/other/serve.mjs'},
  {pid: 400, ppid: 1, uid: 501, start: T, command: '/Users/runner/.cua/runtime/release/SkyComputerUseService.app/Contents/MacOS/SkyComputerUseService'},
];
const JOURNAL = [{kind: 'cli', pid: 100, start: T, label: 'vendor serve'}, {kind: 'cli', pid: 300, start: OLD, label: 'vendor serve'}, {kind: 'cli', pid: 999, start: T, label: 'live-device.mjs begin'}];

test('the targets: the journaled serve whose start matches, its descendants, and the lane\'s engine by its exact executable', () => {
  assert.deepEqual(captureTargets(JOURNAL, TABLE, {engineExec: ENGINE}), [
    {role: 'serve', pid: 100, name: 'node'}, {role: 'host', pid: 101, name: 'node'}, {role: 'host', pid: 102, name: 'sh'}, {role: 'engine', pid: 200, name: 'cua-engine'}]);
  // The vendor's lane: its helper under the pinned runtime; no cua-engine.
  assert.deepEqual(captureTargets(JOURNAL, TABLE, {helperRoot: '/Users/runner/.cua/runtime'}).filter(t => t.role === 'engine'), [{role: 'engine', pid: 400, name: 'SkyComputerUseService'}]);
  // A serve whose pid was reused (the start differs) is not the run's.
  assert.ok(!captureTargets(JOURNAL, TABLE, {engineExec: ENGINE}).some(t => t.pid === 300));
});

test('the log predicate names the scene apps, the engines, cua\'s engine subsystem and the run\'s own pids, never node by name', () => {
  const p = logPredicate([{role: 'serve', pid: 100, name: 'node'}, {role: 'engine', pid: 200, name: 'cua-engine'}]);
  for (const part of ['process == "TextEdit"', 'process == "WindowServer"', 'process == "cua-engine"', 'subsystem == "io.github.ssfskim.cua.engine"', 'processIdentifier == 100', 'processIdentifier == 200']) assert.ok(p.includes(part), part);
  assert.ok(!p.includes('process == "node"'));
});

test('a wedged command is cut off at its bound and recorded as such', async () => {
  const r = await runBounded(process.execPath, ['-e', 'process.stdout.write("started"); setTimeout(() => {}, 60000)'], {timeoutMs: 300});
  assert.equal(r.timedOut, true);
  assert.equal(r.signal, 'SIGKILL');
  assert.ok(r.ms < 5_000, `${r.ms} ms`);
  assert.equal(r.stdout, 'started', 'what it wrote before it was cut off is kept');
  const tail = await runBounded(process.execPath, ['-e', 'process.stdout.write("x".repeat(5000) + "END")'], {timeoutMs: 5_000, maxBytes: 100});
  assert.deepEqual([tail.truncated, tail.stdout.endsWith('END'), tail.stdout.length], [true, true, 100]);
});

// The device's io: commands answered by `answer(command, args)`, a clock moved by each command's own `ms`.
function captureIo({env = {RUNNER_ENVIRONMENT: 'github-hosted'}, answer = () => ({stdout: '', exit: 0, ms: 10}), reports = {}} = {}) {
  let t = 1_000_000;
  const ran = [];
  const io = {env, home: '/Users/runner', journal: () => JOURNAL, processes: () => TABLE, now: () => t, exists: path => path === '/usr/bin/sample',
    run: async (command, args, options) => { ran.push({command, args, timeoutMs: options.timeoutMs}); const r = answer(command, args, options); t += r.ms; return {timedOut: false, truncated: false, ...r}; },
    list: dir => Object.keys(reports).filter(p => p.startsWith(`${dir}/`)).map(p => p.slice(dir.length + 1)),
    mtimeMs: path => reports[path].mtime, read: path => ({text: reports[path].text, truncated: false})};
  return {io, ran};
}
const SCENES = {textedit: 'com.apple.TextEdit', chrome: 'com.google.chrome.for.testing'};

test('off a GitHub-hosted runner nothing is captured, nothing is run, and the answer says so', async () => {
  const {io, ran} = captureIo({env: {}, answer: () => { throw new Error('nothing runs off a runner'); }});
  assert.deepEqual(await stopCapture({since: 0, lane: {engineExec: ENGINE}, scenes: SCENES}, io), {hosted: false, skipped: OFF_HOSTED});
  assert.deepEqual(ran, []);
});

test('the capture: each target sampled 3 s, the log, the apps, the reports since the run began; a wedged sample recorded, the rest still taken', async () => {
  const reports = {'/Users/runner/Library/Logs/DiagnosticReports/TextEdit-2026-11-28.hang': {mtime: 2_000, text: 'hang'},
    '/Users/runner/Library/Logs/DiagnosticReports/old.ips': {mtime: 500, text: 'old'}, '/Library/Logs/DiagnosticReports/cua-engine.spin': {mtime: 3_000, text: 'spin'}};
  const answer = (command, args, {timeoutMs}) => {
    if (command === '/usr/bin/sample' && args[0] === '200') return {stdout: 'partial stack', exit: null, signal: 'SIGKILL', timedOut: true, ms: timeoutMs};
    if (command === '/usr/bin/sample') return {stdout: `Analysis of sampling ${args[0]}`, exit: 0, ms: 3_200};
    if (command === '/usr/bin/log') return {stdout: '2026-11-28 21:15:04.000 Df TextEdit[500:1] something', exit: 0, ms: 4_000};
    if (args[0] === 'front') return {stdout: 'ASN:0x0-0x1d01d:', exit: 0, ms: 20};
    if (args.includes('bundleid')) return {stdout: '"CFBundleIdentifier"="com.apple.TextEdit"', exit: 0, ms: 20};
    if (args.includes('com.apple.TextEdit')) return {stdout: '"pid"=500', exit: 0, ms: 20};
    return {stdout: '', exit: 0, ms: 20};
  };
  const {io, ran} = captureIo({answer, reports});
  const out = await stopCapture({since: 1_000, lane: {engineExec: ENGINE}, scenes: SCENES}, io);
  assert.equal(out.hosted, true);
  assert.deepEqual(ran.filter(r => r.command === '/usr/bin/sample').map(r => r.args), [['100', '3'], ['101', '3'], ['102', '3'], ['200', '3']]);
  assert.ok(ran.every(r => r.timeoutMs <= CAPTURE_BOUND_MS));
  const engine = out.samples.find(s => s.pid === 200);
  assert.deepEqual([engine.timedOut, engine.text, engine.tool], [true, 'partial stack', 'sample']);
  assert.ok(out.steps.some(s => s.name === 'sample engine 200' && s.timedOut === true && s.signal === 'SIGKILL'));
  assert.match(out.log.text, /TextEdit/);
  assert.deepEqual(out.apps, {front: 'com.apple.TextEdit', running: {textedit: true, chrome: false}});
  assert.deepEqual(out.reports.map(r => [r.where, r.name]), [['system', 'cua-engine.spin'], ['user', 'TextEdit-2026-11-28.hang']]);
});

test('the whole capture is bounded: a step the bound leaves no time for is recorded skipped, never run', async () => {
  // Every sample takes the capture's whole bound: the log and the apps that start after it find none left.
  const answer = command => (command === '/usr/bin/sample' ? {stdout: '', exit: null, timedOut: true, ms: CAPTURE_BOUND_MS} : {stdout: '', exit: 0, ms: 10});
  const {io, ran} = captureIo({answer});
  const out = await stopCapture({since: 0, lane: {engineExec: ENGINE}, scenes: SCENES}, io);
  // The samples, the log and the first apps read start together, inside the bound; the reads after them find it spent.
  assert.ok(out.steps.some(s => s.skipped === 'the capture\'s bound was spent'), JSON.stringify(out.steps));
  assert.ok(ran.length < out.steps.length, 'a skipped step never ran');
});

test('the device verb: off a runner it captures nothing; it needs --since and the lane\'s engine; its ssh outwaits the capture\'s bound', async () => {
  const fs = await import('node:fs'), {tmpdir} = await import('node:os'), {join} = await import('node:path');
  const {main} = await import('../../scripts/native-matrix/live-device.mjs');
  const {stepTimeout} = await import('../../scripts/native-matrix/live.mjs');
  const run = fs.mkdtempSync(join(tmpdir(), 'stop-capture-'));
  try {
    assert.deepEqual(await main(['stop-capture', '--run', run, '--since', '0', '--engine-exec', ENGINE], {io: {env: {}}}), {hosted: false, skipped: OFF_HOSTED});
    await assert.rejects(main(['stop-capture', '--run', run, '--since', '0'], {io: {env: {}}}), /usage: .*stop-capture --run <dir> --since <ms>/);
  } finally { fs.rmSync(run, {recursive: true, force: true}); }
  assert.ok(stepTimeout(`cd /c && node scripts/native-matrix/live-device.mjs 'stop-capture' '--run' '/r'`) > CAPTURE_BOUND_MS);
});
