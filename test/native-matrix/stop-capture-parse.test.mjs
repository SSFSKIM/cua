// What a stopped lane's capture publishes (ruling 1282 (2), the review's Critical; scripts/native-matrix/stop-capture-
// parse.mjs): parsed, allowlisted fields only, never the samplers', the log's or a report's text. A stack is its frames
// (symbol, binary basename, offset), the innermost STACK_FRAMES of each thread's heaviest path; the log is counts by
// process, subsystem and level, and for cua's engine subsystem its format strings; a report is its kind, process,
// exception and termination codes and the crashed thread's frames. What does not parse, or fails the text gate, is
// counted `unparsed`, never kept.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gate, logCounts, parseReport, parseSample, parseSpindump, REPORT_NAME, STACK_FRAMES} from '../../scripts/native-matrix/stop-capture-parse.mjs';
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

test('the log is counts by process, subsystem and level, first and last times; cua\'s engine subsystem by its format strings; never a message', () => {
  const line = o => JSON.stringify(o);
  const text = [
    line({timestamp: '2026-11-28 21:15:04.000000+0000', messageType: 'Default', processImagePath: '/System/Applications/TextEdit.app/Contents/MacOS/TextEdit', subsystem: 'com.apple.AppKit', category: 'Window', formatString: '%{public}@', eventMessage: 'window title My private document'}),
    line({timestamp: '2026-11-28 21:15:09.000000+0000', messageType: 'Error', processImagePath: '/System/Applications/TextEdit.app/Contents/MacOS/TextEdit', subsystem: '', eventMessage: PASTED}),
    line({timestamp: '2026-11-28 21:15:05.000000+0000', messageType: 'Info', processImagePath: '/Users/runner/Library/Application Support/cua/engine/cua Engine.app/Contents/MacOS/cua-engine', subsystem: 'io.github.ssfskim.cua.engine', category: 'request', formatString: 'request %{public}s answered after %d ms', eventMessage: 'request observe answered after 118000 ms'}),
    'not json at all', '{"timestamp": "2026-11-28 21:15:06', ''].join('\n');
  const counts = {};
  const out = logCounts(text, counts);
  assert.deepEqual(out.processes, {
    TextEdit: {count: 2, first: '2026-11-28 21:15:04.000000+0000', last: '2026-11-28 21:15:09.000000+0000', levels: {Default: 1, Error: 1}},
    'cua-engine': {count: 1, first: '2026-11-28 21:15:05.000000+0000', last: '2026-11-28 21:15:05.000000+0000', levels: {Info: 1}}});
  assert.deepEqual(out.subsystems, {'com.apple.AppKit': 1, '(none)': 1, 'io.github.ssfskim.cua.engine': 1});
  assert.deepEqual(out.engineFormats, {'request: request %{public}s answered after %d ms': 1});
  assert.equal(out.unparsed, 2);
  const published = JSON.stringify(out);
  for (const leaked of ['My private document', PASTED, '118000', '/Users/runner']) assert.ok(!published.includes(leaked), leaked);
});

test('a report: its kind, process, exception and termination codes, the crashed thread\'s frames; only a known report name', () => {
  const ips = `${JSON.stringify({app_name: 'TextEdit', bug_type: '309', name: 'TextEdit'})}\n${JSON.stringify({procName: 'TextEdit', procPath: '/Users/owner/x', exception: {type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV', subtype: `KERN_INVALID_ADDRESS at ${PASTED}`},
    termination: {namespace: 'SIGNAL', code: 11, indicator: 'Segmentation fault: 11'},
    usedImages: [{name: 'TextEdit', path: '/System/x'}, {name: 'libsystem_kernel.dylib', path: '/usr/lib/x'}],
    threads: [{frames: [{imageIndex: 1, symbol: 'mach_msg2_trap', symbolLocation: 8}]}, {triggered: true, frames: [{imageIndex: 1, symbol: '__pthread_kill', symbolLocation: 8}, {imageIndex: 0, symbolLocation: 4096}]}]})}`;
  assert.deepEqual(parseReport('TextEdit-2026-11-28-211504.ips', ips, {}), {kind: 'crash', process: 'TextEdit', exception: {type: 'EXC_BAD_ACCESS', signal: 'SIGSEGV'},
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
