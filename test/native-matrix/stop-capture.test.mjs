// The device side of a stopped lane's capture (ruling 1282 (2), the review's Critical and Important 1, 3 and 4;
// scripts/native-matrix/stop-capture.mjs): only on a GitHub-hosted runner whose own record attests this run on this VM,
// decided before any path is taken; the run's own processes found by its journal and their exact executables, each
// started inside the run and read again before it is sampled, the serve, host and engine before any descendant; the
// samplers' reports written outside the run's tree, parsed and removed; every command in a process group killed whole
// at its bound; the reports read only by a known name, never through a symlink, never past the size cap.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EVIDENCE} from '../../scripts/native-matrix/stop-capture-parse.mjs';
import {CAPTURE_BOUND_MS, MAX_PROCESSES, boundedFiles, captureRefusal, captureTargets, identityOf, logPredicate, processesOf, runBounded, stopCapture, stopCaptureVerb}
  from '../../scripts/native-matrix/stop-capture.mjs';
import {PASTED} from '../../scripts/native-matrix/plan.mjs';

const T = 'Fri Nov 28 21:10:00 2026', OLD = 'Fri Nov 28 20:00:00 2026', SINCE = Date.parse('Fri Nov 28 21:05:00 2026');
const ENGINE = '/Users/runner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine';
const HELPER = '/Users/runner/.cua/runtime/release/SkyComputerUseService.app/Contents/MacOS/SkyComputerUseService';
const PS = [
  `  100     1   501 ${T} S    node`,
  `  101   100   501 ${T} S    node`,
  `  102   101   501 ${T} S    /bin/sh`,
  `  200     1   501 ${T} U    ${ENGINE}`,
  `  201     1   501 ${T} S    ${ENGINE}`,
  `  202     1   501 ${T} S    /Applications/Other.app/Contents/MacOS/cua-engine`,
  `  203     1   501 ${OLD} S    ${ENGINE}`,
  `  300     1   501 ${T} S    node`,
  `  400     1   501 ${T} S    ${HELPER}`,
].join('\n');
const ARGS = ['  100 node /Users/runner/work/cua/cua/scripts/native-baseline/serve.mjs', '  101 node /Users/runner/.cua/runtime/repl/host.mjs', '  102 /bin/sh -c x', `  200 ${ENGINE}`,
  `  201 ${ENGINE} --probe watch-activations`, '  202 x', `  203 ${ENGINE}`, '  300 node /some/other/serve.mjs', `  400 ${HELPER}`].join('\n');
const JOURNAL = [{kind: 'cli', pid: 100, start: T, label: 'vendor serve'}, {kind: 'cli', pid: 300, start: OLD, label: 'vendor serve'}, {kind: 'cli', pid: 999, start: T, label: 'live-device.mjs begin'}];

test('the targets: the journaled serve whose start matches, its hosts, the lane\'s engine by its exact executable and started inside the run', () => {
  const table = processesOf(PS, ARGS);
  assert.deepEqual(table.find(p => p.pid === 200), {pid: 200, ppid: 1, uid: 501, start: T, startMs: Date.parse(T), stat: 'U', comm: ENGINE, args: ENGINE});
  const targets = captureTargets(JOURNAL, table, {engineExec: ENGINE}, SINCE);
  assert.deepEqual(targets.map(t => [t.role, t.pid]), [['serve', 100], ['engine', 200], ['host', 101], ['descendant', 102]]);
  assert.deepEqual(targets.find(t => t.pid === 200).evidence, EVIDENCE.engine, 'the evidence it was taken on');
  // The vendor's lane: its helper under the pinned runtime, by its executable's own name; no cua-engine.
  assert.deepEqual(captureTargets(JOURNAL, table, {helperRoot: '/Users/runner/.cua/runtime'}, SINCE).filter(t => t.role === 'engine').map(t => t.pid), [400]);
  // A serve whose pid was reused (the start differs), the probe, another bundle's cua-engine and one from before the run
  // are not the run's.
  const pids = captureTargets(JOURNAL, table, {engineExec: ENGINE}, SINCE).map(t => t.pid);
  for (const pid of [300, 201, 202, 203]) assert.ok(!pids.includes(pid), pid);
  assert.deepEqual(identityOf(`${T} U    ${ENGINE}\n`), {start: T, stat: 'U', comm: ENGINE});
});

test('the serve, its host and the engine are reserved before descendants fill the slots', () => {
  const many = Array.from({length: 20}, (_, i) => `  ${600 + i}   ${i ? 600 + i - 1 : 101}   501 ${T} S    /bin/sh`);
  const table = processesOf([PS, ...many].join('\n'), ARGS);
  const targets = captureTargets(JOURNAL, table, {engineExec: ENGINE}, SINCE);
  assert.equal(targets.length, MAX_PROCESSES);
  assert.deepEqual(targets.slice(0, 3).map(t => t.role), ['serve', 'engine', 'host']);
});

// The review's last round, item 4: the engine only on positive evidence that it is the lane's, the probe exclusion
// failing closed.
test('an engine is taken only when it started after the lane\'s serve and its arguments were read; no serve, no engine', () => {
  const EARLY = 'Fri Nov 28 21:09:00 2026';
  const early = processesOf(PS.replace(`  200     1   501 ${T} U    ${ENGINE}`, `  200     1   501 ${EARLY} U    ${ENGINE}`), ARGS);
  assert.ok(!captureTargets(JOURNAL, early, {engineExec: ENGINE}, SINCE).some(t => t.role === 'engine'), 'started before the lane\'s serve');
  assert.ok(!captureTargets(JOURNAL, processesOf(PS, null), {engineExec: ENGINE}, SINCE).some(t => t.role === 'engine'), 'arguments unread: not an engine');
  assert.ok(!captureTargets(JOURNAL, processesOf(PS, ARGS.split('\n').filter(l => !l.startsWith('  200')).join('\n')), {engineExec: ENGINE}, SINCE).some(t => t.pid === 200), 'its own arguments missing');
  assert.ok(!captureTargets([], processesOf(PS, ARGS), {engineExec: ENGINE}, SINCE).some(t => t.role === 'engine'), 'no serve: no evidence');
});

test('the log predicate names the scene apps, the engines, cua\'s engine subsystem and the run\'s own pids, never node by name', () => {
  const p = logPredicate([{role: 'serve', pid: 100, comm: 'node'}, {role: 'engine', pid: 200, comm: ENGINE}]);
  for (const part of ['process == "TextEdit"', 'process == "WindowServer"', 'process == "cua-engine"', 'subsystem == "io.github.ssfskim.cua.engine"', 'processIdentifier == 100', 'processIdentifier == 200']) assert.ok(p.includes(part), part);
  assert.ok(!p.includes('process == "node"'));
});

test('a wedged command\'s whole process group is killed at its bound and seen gone, its child too', async () => {
  const script = 'const c = require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], {stdio: "ignore"}); process.stdout.write(String(c.pid)); setTimeout(() => {}, 60000)';
  const r = await runBounded(process.execPath, ['-e', script], {timeoutMs: 500});
  assert.deepEqual([r.timedOut, r.signal, r.groupGone], [true, 'SIGKILL', true]);
  assert.ok(r.ms < 5_000, `${r.ms} ms`);
  assert.throws(() => process.kill(Number(r.stdout), 0), {code: 'ESRCH'}, 'the grandchild is gone with its group');
  const tail = await runBounded(process.execPath, ['-e', 'process.stdout.write("x".repeat(5000) + "END")'], {timeoutMs: 5_000, maxBytes: 100});
  assert.deepEqual([tail.truncated, tail.stdout.endsWith('END'), tail.stdout.length, tail.groupGone], [true, true, 100, true]);
});

test('the files: a symlink is never followed, a file past the cap is refused before it is read, a listing is capped', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'stop-capture-files-'));
  try {
    fs.writeFileSync(join(dir, 'big.ips'), 'x'.repeat(2048));
    fs.writeFileSync(join(dir, 'small.ips'), 'ok');
    fs.symlinkSync(join(dir, 'small.ips'), join(dir, 'link.ips'));
    assert.equal(await boundedFiles.read(join(dir, 'small.ips'), 1024, 1_000), 'ok');
    await assert.rejects(boundedFiles.read(join(dir, 'big.ips'), 1024, 1_000), {code: 'EFBIG'});
    await assert.rejects(boundedFiles.read(join(dir, 'link.ips'), 1024, 1_000), {code: 'ELOOP'});
    assert.deepEqual(await boundedFiles.lstat(join(dir, 'link.ips'), 1_000).then(s => [s.file, s.symlink]), [false, true]);
    assert.deepEqual((await boundedFiles.list(dir, 1_000)).sort(), ['big.ips', 'link.ips', 'small.ips']);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

const RECORD = {kind: 'github-hosted', image: {name: 'macos-15', version: '1'}, run: {id: '7', attempt: '1'}, vm: {id: 'vm', platformUuid: 'P', bootedAt: 'B'},
  install: {home: '/Users/runner/cua-home', release: 'r'}, engine: {bundle: '/Users/runner/e.app', build: 'b', engineVersion: '0'}};
const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted'};
test('admission: a GitHub-hosted macOS runner whose record attests this run on this VM; the environment alone is never enough', () => {
  const ok = {env: HOSTED, platform: 'darwin', record: RECORD, vm: {platformUuid: 'P', bootedAt: 'B'}, runFlag: '7:1'};
  assert.equal(captureRefusal(ok), null);
  for (const [why, change] of [['off', {env: {}}], ['linux', {platform: 'linux'}], ['no record', {record: null}], ['unattested', {record: {...RECORD, kind: 'x'}}],
    ['another run', {runFlag: '7:2'}], ['no flag', {runFlag: undefined}], ['another VM', {vm: {platformUuid: 'Q', bootedAt: 'B'}}], ['no VM', {vm: null}]]) assert.ok(captureRefusal({...ok, ...change}), why);
});

const SAMPLE = `Process: cua-engine [200]\nPath: ${ENGINE}\n\nCall graph:\n    2611 Thread_1   DispatchQueue_1: com.apple.main-thread  (serial)\n    + 2611 start  (in dyld) + 1942  [0x18a2b0274]\n`
  + `    +   2611 __psynch_cvwait  (in libsystem_kernel.dylib) + 8  [0x18a5f0e2c]\n    2611 Thread_2: ${PASTED}\n    + 2611 thread_start  (in libsystem_pthread.dylib) + 8  [0x1]\n\nTotal number in stack\n`;
const IPS = `${JSON.stringify({app_name: 'TextEdit', bug_type: '309'})}\n${JSON.stringify({procName: 'TextEdit', procPath: '/Users/runner/x', exception: {type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV'}, usedImages: [{name: 'TextEdit'}], threads: [{triggered: true, frames: [{imageIndex: 0, symbol: 'main', symbolLocation: 4}]}]})}`;
// A device on a temporary home: the run's journal, the user's reports, the samplers' files written where they are told.
function device({answer = () => null, identity = pid => `${T} ${pid === 200 ? 'U' : 'S'}    ${pid === 200 ? ENGINE : pid === 102 ? '/bin/sh' : 'node'}`} = {}) {
  const root = fs.mkdtempSync(join(tmpdir(), 'stop-capture-device-')), home = join(root, 'home'), dir = join(root, 'run'), tmpRoot = join(root, 'tmp');
  const reports = join(home, 'Library/Logs/DiagnosticReports');
  fs.mkdirSync(reports, {recursive: true});
  fs.mkdirSync(dir);
  fs.mkdirSync(tmpRoot);
  fs.writeFileSync(join(dir, 'live-journal.tsv'), `cli\t100\t${T}\tvendor serve\n`);
  const at = (name, text, when) => { fs.writeFileSync(join(reports, name), text); fs.utimesSync(join(reports, name), when / 1000, when / 1000); };
  at('TextEdit-2026-11-28-211504.ips', IPS, SINCE + 60_000);
  at('Old-2026-11-28-200000.ips', IPS, SINCE - 60_000);
  at('notes.txt', PASTED, SINCE + 60_000);
  at('Big-2026-11-28-211600.hang', 'x'.repeat(3 * 1024 * 1024), SINCE + 120_000);
  fs.symlinkSync(join(dir, 'live-journal.tsv'), join(reports, 'Link-2026-11-28-211700.ips'));
  let t = 1_000_000;
  const ran = [];
  const exec = async (command, args, options) => {
    ran.push({command, args, timeoutMs: options.timeoutMs});
    const own = answer(command, args, options);
    if (own) { t += own.ms; return {timedOut: false, truncated: false, groupGone: true, ...own}; }
    t += 20;
    if (command === '/bin/ps' && args.includes('-p')) return {stdout: identity(Number(args.at(-1))), exit: 0};
    if (command === '/bin/ps') return {stdout: args[1].includes('args') ? ARGS : PS, exit: 0};
    if (command === '/usr/bin/sample') { t += 3_200; fs.writeFileSync(args[3], SAMPLE); return {stdout: '', exit: 0}; }
    if (command === '/usr/bin/log') return {stdout: JSON.stringify({timestamp: '2026-11-28 21:15:04.000000+0000', messageType: 'Error', processImagePath: ENGINE, subsystem: 'io.github.ssfskim.cua.engine', category: 'request', formatString: 'stalled', eventMessage: PASTED}), exit: 0};
    if (args[0] === 'front') return {stdout: 'ASN:0x0-0x1d01d:', exit: 0};
    if (args.includes('bundleid')) return {stdout: '"CFBundleIdentifier"="com.apple.TextEdit"', exit: 0};
    if (args.includes('com.apple.TextEdit')) return {stdout: '"pid"=500', exit: 0};
    return {stdout: '', exit: 0};
  };
  // The system's reports are this Mac's own: never listed by a test.
  const files = {...boundedFiles, list: (d, ms) => (d.startsWith(root) ? boundedFiles.list(d, ms) : Promise.resolve([]))};
  const io = {now: () => t, exec, files, dir, home, tmpRoot, exists: path => path === '/usr/bin/sample', mkdtemp: prefix => fs.promises.mkdtemp(prefix), rm: d => fs.promises.rm(d, {recursive: true, force: true})};
  return {io, ran, tmpRoot, cleanup: () => fs.rmSync(root, {recursive: true, force: true})};
}
const SCENES = {textedit: 'com.apple.TextEdit', chrome: 'com.google.chrome.for.testing'};

test('the capture: each target read again and sampled 3 s into the capture\'s own directory, parsed and removed; the log counted; the reports by name, under the cap, never a symlink', async () => {
  const d = device();
  try {
    const out = await stopCapture({since: SINCE, lane: {engineExec: ENGINE}, scenes: SCENES}, d.io);
    assert.equal(out.hosted, true);
    const samples = d.ran.filter(r => r.command === '/usr/bin/sample');
    assert.deepEqual(samples.map(r => r.args.slice(0, 3)), [['100', '3', '-file'], ['200', '3', '-file'], ['101', '3', '-file'], ['102', '3', '-file']]);
    assert.ok(samples.every(r => r.args[3].startsWith(`${d.tmpRoot}/cua-stop-capture-`)), 'the samplers write outside the run\'s tree');
    assert.deepEqual(fs.readdirSync(d.tmpRoot), [], 'and their directory is removed');
    assert.deepEqual(out.processes.find(p => p.pid === 200), {role: 'engine', pid: 200, name: 'cua-engine', state: 'U', evidence: EVIDENCE.engine});
    const engine = out.stacks.find(s => s.pid === 200);
    assert.deepEqual(engine.threads[0].frames.map(f => f.symbol), ['start', '__psynch_cvwait']);
    assert.deepEqual(out.log.engine, {other: 1}, 'counted by the engine\'s own categories, never a format string');
    assert.deepEqual(out.apps, {front: 'com.apple.TextEdit', running: {textedit: true, chrome: false}});
    assert.deepEqual(out.reports.map(r => [r.name, r.kind, r.process ?? null, r.skipped ?? null]),
      [['Big-2026-11-28-211600.hang', 'hang', null, 'larger than the read cap'], ['TextEdit-2026-11-28-211504.ips', 'crash', 'TextEdit', null]]);
    assert.ok(out.steps.every(s => s.groupGone !== false));
    const published = JSON.stringify(out);
    for (const leaked of [PASTED, '/Users/runner', 'Application Support', '0x18a2b0274']) assert.ok(!published.includes(leaked), leaked);
  } finally { d.cleanup(); }
});

test('a pid whose start or executable changed by the time it is sampled is skipped, never sampled', async () => {
  const d = device({identity: pid => (pid === 200 ? `${T} S    /usr/bin/other` : `${T} S    ${pid === 102 ? '/bin/sh' : 'node'}`)});
  try {
    const out = await stopCapture({since: SINCE, lane: {engineExec: ENGINE}, scenes: SCENES}, d.io);
    assert.match(out.stacks.find(s => s.pid === 200).skipped, /^identity changed/);
    assert.ok(!d.ran.some(r => r.command === '/usr/bin/sample' && r.args[0] === '200'));
  } finally { d.cleanup(); }
});

test('the whole capture is bounded: a step the bound leaves no time for is recorded skipped, never run', async () => {
  const d = device({answer: command => (command === '/usr/bin/sample' ? {stdout: '', exit: null, timedOut: true, ms: CAPTURE_BOUND_MS} : null)});
  try {
    const out = await stopCapture({since: SINCE, lane: {engineExec: ENGINE}, scenes: SCENES}, d.io);
    assert.ok(out.steps.some(s => s.skipped === 'the capture\'s bound was spent'), JSON.stringify(out.steps));
    assert.ok(d.ran.every(r => r.timeoutMs <= CAPTURE_BOUND_MS));
    // A shorter bound from the controller's budget is the capture's.
    const other = device();
    try { assert.equal((await stopCapture({since: SINCE, lane: {engineExec: ENGINE}, scenes: SCENES, boundMs: 20_000}, other.io)).boundMs, 20_000); } finally { other.cleanup(); }
  } finally { d.cleanup(); }
});

test('a process table whose arguments came back cut off takes no engine', async () => {
  const d = device({answer: (command, args) => (command === '/bin/ps' && args[1] === 'pid=,args=' ? {stdout: ARGS, exit: 0, truncated: true, ms: 20} : null)});
  try {
    const out = await stopCapture({since: SINCE, lane: {engineExec: ENGINE}, scenes: SCENES}, d.io);
    assert.ok(!out.processes.some(p => p.role === 'engine'));
  } finally { d.cleanup(); }
});

// The review's last round, item 2: the bound counts from the process's start, before its admission and any file.
test('the device\'s bound counts from its own start: a process that started near its bound captures nothing past it', async () => {
  const d = device();
  try {
    const admitted = {env: HOSTED, platform: 'darwin', record: () => RECORD, vm: () => ({platformUuid: 'P', bootedAt: 'B'}), runDir: () => d.io.dir, scenes: SCENES, answer: () => {}};
    const now = d.io.now();
    const out = await stopCaptureVerb({run: d.io.dir, since: String(SINCE), 'runner-run': '7:1', 'engine-exec': ENGINE}, {...d.io, ...admitted, entryMs: now - CAPTURE_BOUND_MS + 500});
    assert.deepEqual([out.at, out.boundMs], [new Date(now - CAPTURE_BOUND_MS + 500).toISOString(), CAPTURE_BOUND_MS]);
    assert.ok(out.steps.length > 0 && out.steps.every(s => s.skipped === 'the capture\'s bound was spent'), JSON.stringify(out.steps));
    assert.deepEqual(d.ran, [], 'nothing ran past the bound');
  } finally { d.cleanup(); }
});

test('the device verb: refused before any path is taken; it needs --since and the lane\'s engine', async () => {
  let taken = 0;
  const io = {env: {}, platform: 'darwin', record: () => RECORD, vm: () => ({platformUuid: 'P', bootedAt: 'B'}), runDir: () => { taken += 1; return '/r'; }};
  const out = await stopCaptureVerb({run: '/r', since: '0', 'runner-run': '7:1', 'engine-exec': ENGINE}, io);
  assert.deepEqual([out.hosted, /off a GitHub-hosted runner/.test(out.skipped), taken], [false, true, 0]);
  assert.equal(await stopCaptureVerb({run: '/r', since: '0', 'runner-run': '7:1'}, {...io, env: HOSTED}), null, 'no engine: the usage');
  assert.equal(taken, 0);
  const {main} = await import('../../scripts/native-matrix/live-device.mjs');
  assert.match((await main(['stop-capture', '--run', '/nonexistent/x', '--since', '0', '--runner-run', '7:1', '--engine-exec', ENGINE], {io: {env: {}}})).skipped, /off a GitHub-hosted runner/);
});
