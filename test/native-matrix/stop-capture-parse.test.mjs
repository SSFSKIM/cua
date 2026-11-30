// What a stopped lane's capture publishes (ruling 1282 (2), the review's Critical; scripts/native-matrix/stop-capture-
// parse.mjs): parsed, allowlisted fields only, never the samplers', the log's or a report's text. A stack is its frames
// (symbol, binary basename, offset), the innermost STACK_FRAMES of each thread's heaviest path; the log is counts by
// process, subsystem and level, and for cua's engine subsystem its format strings; a report is its kind, process,
// exception and termination codes and the crashed thread's frames. What does not parse, or fails the text gate, is
// counted `unparsed`, never kept.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {hostname} from 'node:os';
import {ENGINE_LOG_CATEGORIES, gate, logCounts, parseReport, parseSample, parseSpindump, projectCapture, REPORT_NAME, reportName, STACK_FRAMES} from '../../scripts/native-matrix/stop-capture-parse.mjs';
import {PASTED} from '../../scripts/native-matrix/plan.mjs';

const SAMPLE = `Analysis of sampling cua-engine (pid 200) every 1 millisecond
Process:         cua-engine [200]
Path:            /Users/owner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine
Parent Process:  launchd [1]

Call graph:
    2611 Thread_1234567   DispatchQueue_1: com.apple.main-thread  (serial)
    + 2611 start  (in dyld) + 1942  [0x18a2b0274]
    +   2611 main  (in cua-engine) + 120  [0x100abc000]
    +     2600 $s6Engine11ObservationC6settleyyF  (in cua-engine) + 52  [0x1000a3f40]
    +     ! 2600 __psynch_cvwait  (in libsystem_kernel.dylib) + 8  [0x18a5f0e2c]
    +     11 other  (in cua-engine) + 4  [0x1000a4000]
    2611 Thread_1234568: owner-named-thread ${PASTED}
    + 2611 thread_start  (in libsystem_pthread.dylib) + 8  [0x18a3a3b80]
    +   2611 ???  (in <unknown binary>)  [0x600000000000]

Total number in stack (recursive counted multiple times):
        2611 start  (in dyld) + 1942  [0x18a2b0274]

Binary Images:
       0x100000000 -        0x100ffffff +cua-engine (0.3.0) <UUID> /Users/owner/x/cua-engine
`;

test('a sample is each thread\'s heaviest path, innermost frames last, as symbol, binary basename and offset; no path, no address, no thread name', () => {
  const counts = {};
  const out = parseSample(SAMPLE, counts);
  assert.deepEqual(out.threads, [
    {samples: 2611, main: true, frames: [{symbol: 'start', binary: 'dyld', offset: 1942}, {symbol: 'main', binary: 'cua-engine', offset: 120},
      {symbol: '$s6Engine11ObservationC6settleyyF', binary: 'cua-engine', offset: 52}, {symbol: '__psynch_cvwait', binary: 'libsystem_kernel.dylib', offset: 8}]},
    {samples: 2611, main: false, frames: [{symbol: 'thread_start', binary: 'libsystem_pthread.dylib', offset: 8}, {symbol: '???', binary: '<unknown binary>', offset: null}]}]);
  const text = JSON.stringify(out);
  for (const leaked of ['/Users/owner', '0x18a2b0274', 'owner-named-thread', PASTED, 'Application Support']) assert.ok(!text.includes(leaked), leaked);
  assert.ok(STACK_FRAMES >= 4);
});

test('a thread deeper than STACK_FRAMES keeps its innermost frames; text that is no call graph is unparsed, by count', () => {
  const deep = ['Call graph:', '    10 Thread_1', ...Array.from({length: STACK_FRAMES + 5}, (_, i) => `    ${'  '.repeat(i + 1)}+ 10 f${i}  (in lib) + ${i}  [0x1]`), ''].join('\n');
  const counts = {};
  const out = parseSample(deep, counts);
  assert.equal(out.threads[0].frames.length, STACK_FRAMES);
  assert.equal(out.threads[0].frames.at(-1).symbol, `f${STACK_FRAMES + 4}`);
  assert.deepEqual(parseSample('nothing here', counts), {threads: []});
  assert.equal(counts['sample: no call graph'], 1);
});

test('spindump\'s stacks parse the same way, its target alone', () => {
  const text = ['Process:          cua-engine [200]', '', '  Thread 0x8a5c    DispatchQueue "com.apple.main-thread"(1)    1001 samples (1-1001)    priority 31',
    '  1001  start + 1942 (dyld + 26740) [0x18a2b0274]', '    1001  main + 120 (cua-engine + 4096) [0x100abc000]', '      1001  __psynch_cvwait + 8 (libsystem_kernel.dylib + 3628) [0x18a5f0e2c]', ''].join('\n');
  assert.deepEqual(parseSpindump(text, {}).threads, [{samples: 1001, main: true, frames: [{symbol: 'start', binary: 'dyld', offset: 1942},
    {symbol: 'main', binary: 'cua-engine', offset: 120}, {symbol: '__psynch_cvwait', binary: 'libsystem_kernel.dylib', offset: 8}]}]);
});

test('the log is counts by process, subsystem and level, first and last times; cua\'s engine subsystem by its own categories; never a message or a format string', () => {
  const line = o => JSON.stringify(o);
  const text = [
    line({timestamp: '2026-11-28 21:15:04.000000+0000', messageType: 'Default', processImagePath: '/System/Applications/TextEdit.app/Contents/MacOS/TextEdit', subsystem: 'com.apple.AppKit', category: 'Window', formatString: '%{public}@', eventMessage: 'window title My private document'}),
    line({timestamp: '2026-11-28 21:15:09.000000+0000', messageType: 'Error', processImagePath: '/System/Applications/TextEdit.app/Contents/MacOS/TextEdit', subsystem: '', eventMessage: PASTED}),
    line({timestamp: '2026-11-28 21:15:05.000000+0000', messageType: 'Info', processImagePath: '/Users/runner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine', subsystem: 'io.github.ssfskim.cua.engine', category: 'lifecycle', formatString: 'request %{public}s answered after %d ms', eventMessage: 'request observe answered after 118000 ms'}),
    line({timestamp: '2026-11-28 21:15:05.500000+0000', messageType: 'Info', processImagePath: '/Users/runner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine', subsystem: 'io.github.ssfskim.cua.engine', category: '/Volumes/x', formatString: '%s'}),
    'not json at all', '{"timestamp": "2026-11-28 21:15:06', line({finished: 1}), ''].join('\n');
  const counts = {};
  const out = logCounts(text, counts);
  assert.deepEqual(out.processes, {
    TextEdit: {count: 2, first: '2026-11-28 21:15:04.000000+0000', last: '2026-11-28 21:15:09.000000+0000', levels: {Default: 1, Error: 1}},
    'cua-engine': {count: 2, first: '2026-11-28 21:15:05.000000+0000', last: '2026-11-28 21:15:05.500000+0000', levels: {Info: 2}}});
  assert.deepEqual(out.subsystems, {'com.apple.AppKit': 1, '(none)': 1, 'io.github.ssfskim.cua.engine': 2});
  assert.deepEqual(out.engine, {lifecycle: 1, other: 1});
  assert.equal(out.unparsed, 2, 'the stream\'s finished trailer is no unparsed line');
  const published = JSON.stringify(out);
  for (const leaked of ['My private document', PASTED, '118000', '/Users/runner', '%{public}', '/Volumes']) assert.ok(!published.includes(leaked), leaked);
});

test('a report: its kind, process, exception and termination codes, the crashed thread\'s frames; only a known report name', () => {
  const ips = `${JSON.stringify({app_name: 'TextEdit', bug_type: '309', name: 'TextEdit'})}\n${JSON.stringify({procName: 'TextEdit', procPath: '/Users/owner/x', exception: {type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV', subtype: `KERN_INVALID_ADDRESS at ${PASTED}`},
    termination: {namespace: 'SIGNAL', code: 11, indicator: 'Segmentation fault: 11'},
    usedImages: [{name: 'TextEdit', path: '/System/x'}, {name: 'libsystem_kernel.dylib', path: '/usr/lib/x'}],
    threads: [{frames: [{imageIndex: 1, symbol: 'mach_msg2_trap', symbolLocation: 8}]}, {triggered: true, frames: [{imageIndex: 1, symbol: '__pthread_kill', symbolLocation: 8}, {imageIndex: 0, symbolLocation: 4096}]}]})}`;
  assert.deepEqual(parseReport('TextEdit-2026-11-28-211504.ips', ips, {}), {kind: 'crash', bugType: 309, process: 'TextEdit', exception: {type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV'},
    termination: {namespace: 'SIGNAL', code: 11}, frames: [{symbol: '__pthread_kill', binary: 'libsystem_kernel.dylib', offset: 8}, {symbol: '???', binary: 'TextEdit', offset: 4096}]});
  const hang = ['Process:          TextEdit [500]', 'Termination Reason: Namespace SPRINGBOARD, Code 0x8badf00d', '', '  Thread 0x1 1001 samples (1-1001)', '  1001  start + 1942 (dyld + 26740) [0x18a2b0274]', ''].join('\n');
  const parsed = parseReport('TextEdit_2026-11-28-211504_runner.hang', hang, {});
  assert.deepEqual([parsed.kind, parsed.process, parsed.frames[0].symbol], ['hang', 'TextEdit', 'start']);
  assert.ok(REPORT_NAME.test('JetsamEvent-2026-11-28-211504.ips') && REPORT_NAME.test('cua-engine-2026-11-28-211504.spin'));
  assert.ok(!REPORT_NAME.test('notes.txt') && !REPORT_NAME.test('../escape-2026-11-28-211504.ips'));
  const counts = {};
  assert.deepEqual(parseReport('x-2026-11-28-211504.ips', 'garbage', counts), {kind: 'ips', process: null, unparsed: true});
  assert.equal(counts['report: unparsed'], 1);
});

test('the gate: only short printable text with nothing personal or the matrix\'s own; anything else is unparsed', () => {
  const counts = {};
  assert.equal(gate('__psynch_cvwait', counts), '__psynch_cvwait');
  for (const bad of ['/Users/owner/x', 'someone@example.com', PASTED, `ghp_${'a1B2'.repeat(9)}`, '10.1.2.3', 'x'.repeat(400), '가']) assert.equal(gate(bad, counts), null, bad);
  assert.equal(counts['gate: refused'], 7);
});

// Whole-branch review scalpel-1#5 (ruling 1335): the gate refuses a machine's identifiers, which short printable text
// can be: a .local or a hosted runner's hostname, a routable IPv6 address, a UUID (a platform UUID's shape), a serial
// number's shape, a MAC address, this machine's own host name, and whatever else the evidence privacy rules report
// (privacy.mjs). A log subsystem or a report name holding one is never a key or a name of the capture, on either side.
// A report name keeps its process, date and kind without the host part it carried. Made-up values.
test('the gate refuses machine identifiers; a subsystem holding one is no key, a report name drops its host part', () => {
  const runnerHost = ['zz00', 'qq111', '0123abcd', '4567', '89ab', 'cdef', '0123456789ab', 'ba9876543210'].join('-');
  const counts = {};
  for (const bad of ['janes-mini.local', 'io.x.janes-mini.local', '2606:4700::1111', runnerHost, 'uuid 0123ABCD-4567-89AB-CDEF-0123456789AB',
    'serial C02ZK1ABMD6T', 'en0 a4:83:e7:12:34:56', 'box.tail1234.ts.net', '100.101.102.103']) assert.equal(gate(bad, counts), null, bad);
  assert.equal(counts['gate: refused'], 9);
  // This machine's own host name, whatever its shape (its value never printed).
  const own = hostname().split('.')[0];
  if (own.length >= 3 && own !== 'localhost') assert.ok(gate(`io.x.${own}.agent`, {}) === null, 'this machine\'s host name is refused');
  for (const fine of ['__CFRUNLOOP_IS_CALLING_OUT_TO_A_SOURCE1_PERFORM_FUNCTION__', 'com.apple.TextEdit', 'cua-engine', 'EXC_BAD_ACCESS', 'mds_stores', 'fe80::1'])
    assert.equal(gate(fine, {}), fine, fine);
  const log = [{timestamp: '2026-11-29 00:49:45.000000+0000', processImagePath: '/usr/libexec/x', subsystem: 'io.x.janes-mini.local', messageType: 'Default'},
    {timestamp: '2026-11-29 00:49:46.000000+0000', processImagePath: '/usr/libexec/x', subsystem: `com.apple.${runnerHost}`, messageType: 'Default'}].map(e => JSON.stringify(e)).join('\n');
  const parsed = logCounts(log, {});
  assert.deepEqual(parsed.subsystems, {unparsed: 2});
  const projected = projectCapture({log: {subsystems: {'io.x.janes-mini.local': 1, [`com.apple.${runnerHost}`]: 1, 'com.apple.ok': 3}}}, {});
  assert.deepEqual(projected.log.subsystems, {'com.apple.ok': 3});
  const name = `mds_stores_mds_stores_2026-11-29-004945_${runnerHost}.diag`;
  assert.equal(reportName(name, {}), 'mds_stores_mds_stores_2026-11-29-004945.diag');
  assert.equal(reportName('cua-engine-2026-11-28-211504.ips', {}), 'cua-engine-2026-11-28-211504.ips');
  assert.equal(reportName('cua-engine-2026-11-28-211504.cpu_resource.diag', {}), 'cua-engine-2026-11-28-211504.cpu_resource.diag');
  assert.equal(reportName('notes.txt', {}), null);
});

// The review's last round, item 6: only an ordinary JSON crash (309) has its body read; a stackshot (288), a watchdog
// (409), a legacy 109 or any type not known keeps its numeric bug_type and process name, its body unsupported.
test('an .ips that is not an ordinary crash: its bug_type number and process name, its body not read', () => {
  for (const bugType of ['288', '409', '109', '999']) {
    const text = `${JSON.stringify({app_name: 'cua-engine', bug_type: bugType})}\n${JSON.stringify({procName: PASTED, threads: [{triggered: true, frames: [{symbol: 'x'}]}]})}`;
    assert.deepEqual(parseReport('cua-engine-2026-11-28-211504.ips', text, {}), {kind: 'ips', bugType: Number(bugType), process: 'cua-engine', body: 'unsupported'}, bugType);
  }
  assert.deepEqual(parseReport('cua-engine-2026-11-28-211504.ips', `${JSON.stringify({app_name: 'cua-engine', bug_type: '288'})}\nnot json`, {}).body, 'unsupported');
});

test('the engine\'s log categories are the ones its source declares', () => {
  const declared = new Set();
  const walk = dir => {
    for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.swift')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/category: "([^"]+)"/g)) declared.add(m[1]);
    }
  };
  walk(new URL('../../native/engine/Sources', import.meta.url).pathname);
  assert.deepEqual([...declared].sort(), [...ENGINE_LOG_CATEGORIES].sort());
});

// The review's last round, item 1: a hard schema at the publication boundary. Fixed fields of checked types: an
// unexpected key at any level is dropped, a path is never a key, a time that is not ISO or epoch-ms is dropped.
test('the schema: unknown keys dropped at every level, a path key dropped, a time of another format dropped', () => {
  const counts = {};
  const out = projectCapture({hosted: true, at: 'yesterday', boundMs: 80_000, spentMs: 9_000, leaked: PASTED,
    steps: [{name: 'ps', ms: 10, timedOut: false, exit: 0, groupGone: true, stdout: PASTED}],
    processes: [{role: 'engine', pid: 200, name: 'cua-engine', state: 'U', evidence: 'the lane\'s approved executable, no probe by its arguments, started after the lane\'s serve', command: '/Users/runner/x --flag'}],
    stacks: [{role: 'engine', pid: 200, name: 'cua-engine', tool: 'sample', state: 'U', threads: [{samples: 1, main: true, name: 'owner-thread', frames: [{symbol: 'main', binary: 'cua-engine', offset: 4, address: '0x1'}]}]}],
    log: {timedOut: false, exit: 0, truncated: false, processes: {TextEdit: {count: 1, first: '2026-11-28 21:15:04.000000+0000', last: 'later', levels: {Error: 1, Secret: 2}, title: 'x'}},
      subsystems: {'com.apple.AppKit': 1, '/Volumes/Owner/x': 3}, engine: {lifecycle: 2, '/Volumes/Owner/fmt %s': 1}, engineFormats: {'/Volumes/Owner/fmt %s': 1}, unparsed: 0},
    reports: [{where: 'user', name: 'TextEdit-2026-11-28-211504.ips', kind: 'crash', bugType: 309, process: 'TextEdit', path: '/Users/runner/x', frames: []}],
    apps: {front: 'com.apple.TextEdit', running: {textedit: true}, windows: ['Owner Mail']}, unparsed: {'gate: refused': 1}}, counts);
  assert.ok(!('leaked' in out));
  assert.deepEqual(Object.keys(out).sort(), ['apps', 'at', 'boundMs', 'hosted', 'log', 'processes', 'reports', 'spentMs', 'stacks', 'steps', 'unparsed']);
  assert.equal(out.at, null);
  assert.ok(!('stdout' in out.steps[0]) && !('command' in out.processes[0]) && !('name' in out.stacks[0].threads[0]) && !('address' in out.stacks[0].threads[0].frames[0]));
  assert.deepEqual(out.log.processes, {TextEdit: {count: 1, first: '2026-11-28 21:15:04.000000+0000', last: null, levels: {Error: 1}}});
  assert.deepEqual(out.log.subsystems, {'com.apple.AppKit': 1});
  assert.deepEqual(out.log.engine, {lifecycle: 2});
  assert.ok(!('engineFormats' in out.log) && !('path' in out.reports[0]) && !('windows' in out.apps));
  const text = JSON.stringify(out);
  for (const leaked of [PASTED, '/Volumes', '/Users/runner', 'Owner Mail', 'owner-thread']) assert.ok(!text.includes(leaked), leaked);
  assert.equal(projectCapture('not an object', {}), null);
});

// HIGH re-review F: a field with its own grammar (a crash's exception type and signal, its termination namespace, a
// step's signal) is gated too at the publication boundary: an uppercase code can have a serial number's shape, which
// the grammar alone admits. Each refusal is counted; a real code still publishes. Made-up values.
test('a code field shaped like a serial number is refused at the boundary, counted; a real code publishes', () => {
  const serial = 'C02ZK1ABMD6T', counts = {};
  const out = projectCapture({steps: [{name: 'sample', signal: 'SIGC02ZK1AB'}, {name: 'spindump', signal: 'SIGKILL'}],
    reports: [{where: 'user', kind: 'crash', exception: {type: serial, signal: serial}, termination: {namespace: serial, code: 9}, frames: []},
      {where: 'user', kind: 'crash', exception: {type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV'}, termination: {namespace: 'SIGNAL', code: 11}, frames: []}]}, counts);
  assert.deepEqual(out.reports.map(r => [r.exception, r.termination]), [[{type: null, signal: null}, {namespace: null, code: 9}],
    [{type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV'}, {namespace: 'SIGNAL', code: 11}]]);
  assert.deepEqual(out.steps.map(s => s.signal), [null, 'SIGKILL']);
  assert.ok(!JSON.stringify(out).includes('C02ZK1AB'));
  assert.equal(counts['gate: refused'], 4);
  // The device's parse holds the same rule: a crash report's namespace of that shape is not read either.
  const text = `${JSON.stringify({app_name: 'cua-engine', bug_type: '309'})}\n${JSON.stringify({procName: 'cua-engine', exception: {type: serial, signal: 'SIGSEGV'}, termination: {namespace: serial, code: 9}, threads: []})}`;
  const parsed = parseReport('cua-engine-2026-11-28-211504.ips', text, {});
  assert.deepEqual([parsed.exception, parsed.termination], [{type: null, signal: 'SIGSEGV'}, {namespace: null, code: 9}]);
});
