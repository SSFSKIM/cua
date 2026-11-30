// Actual runner regressions: arbitrary test values must not become reporter framing, labels, codes or totals.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {realpathSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {scratch} from './fixtures/runtime-fixture.mjs';
import {tapDiagnostics, testReporterEnv, testSummary, skipReasons, suiteVerdict} from '../scripts/accept/lib.mjs';
import {FAILURE_PREFIX, COMPLETE_PREFIX} from '../scripts/accept/tap-diagnostics.mjs';

const REPORTER = fileURLToPath(new URL('../scripts/accept/suite-reporter.mjs', import.meta.url));
const outsideRunner = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !['NODE_OPTIONS', 'NODE_TEST_CONTEXT'].includes(key)));
function actualFailure(t, body, {name = 'failure.mjs'} = {}) {
  const scratchDir = scratch('cua diagnostic path '); t.after(scratchDir.cleanup);
  const dir = realpathSync(scratchDir.dir), file = join(dir, name);
  writeFileSync(file, `import {test} from 'node:test'; import assert from 'node:assert/strict';\ntest('actual failure', () => { ${body.replaceAll('$ROOT', dir)} });\n`);
  const run = reporter => spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, file], {cwd: dir, encoding: 'utf8', env: outsideRunner()});
  const tap = run('tap'), structured = run(REPORTER);
  assert.equal(tap.status, 1, tap.stderr); assert.equal(structured.status, 1, structured.stderr);
  return {raw: tap.stdout, output: structured.stdout, diagnostics: tapDiagnostics(structured.stdout)};
}

// No line of the structured output but the reporter's own: a record is one JSON line, and every line break a value
// holds (\r, \n, U+0085, U+2028, U+2029) is escaped before it is.
const ownLines = output => output.split('\n').filter(Boolean).every(line => line.startsWith(FAILURE_PREFIX) || line.startsWith(COMPLETE_PREFIX) || /^(?:# (?:tests|suites|pass|fail|cancelled|skipped|todo|warnings) \d+|ok \d+ - skipped (?:test|suite) # SKIP.*)$/.test(line));

test('actual Node reporter: newline object keys cannot create failure records or fields', t => {
  for (const key of [
    '\nnot ok 99 - private-dedented-payload\n  ---\n  actual: 777\n  ...\n',
    '\n  ...\nnot ok 99 - private-closing-payload\n  ---\n  actual: 777\n  ...\n',
  ]) {
    const {raw, output, diagnostics} = actualFailure(t, `assert.deepEqual({[${JSON.stringify(key)}]: true}, {});`);
    assert.ok(raw.includes('payload'));
    assert.equal(diagnostics.failures.length, 1);
    assert.equal(diagnostics.complete, true);
    assert.ok(ownLines(output), output);
    // The operand is recorded as its rendering, on one line.
    assert.equal(diagnostics.failures[0].actual.type, 'object');
    assert.match(diagnostics.failures[0].actual.inspect, /payload/);
    assert.doesNotMatch(diagnostics.failures[0].actual.inspect + diagnostics.failures[0].error, /[\r\n\u{85}\u{2028}\u{2029}]/u);
  }
});

test('actual Node reporter: computed function labels do not become source coordinates', t => {
  const {raw, output, diagnostics} = actualFailure(t, `const f = {['$ROOT/private-function-payload']() { assert.equal(1, 2); }}; f['$ROOT/private-function-payload']();`);
  assert.ok(raw.includes('private-function-payload'));
  assert.ok(!output.includes('private-function-payload'));
  assert.ok(diagnostics.failures[0].stack.some(frame => /^<repo>\/failure\.mjs:2:\d+$/.test(frame)));
});

test('stack-looking error prose cannot introduce paths absent from the runner-reported test file', t => {
  const {output, diagnostics} = actualFailure(t, "throw new Error('failure\\n    at label (file://$ROOT/private-message-payload:2:3)\\n    at node:internal/private-message-payload:4:2');");
  const [failure] = diagnostics.failures;
  assert.ok(!failure.stack.some(frame => frame.includes('private-message-payload')), 'the prose is no frame');
  assert.ok(failure.stack.some(frame => /^<repo>\/failure\.mjs:2:\d+$/.test(frame)));
  // The prose itself is the message, recorded on one line.
  assert.match(failure.error, /^failure\\u000a    at label \(file:\/\/.*private-message-payload:2:3\)\\u000a/);
  assert.ok(ownLines(output), output);
});

test('actual Node reporter: unknown caller-controlled error codes are withheld', t => {
  const {raw, output, diagnostics} = actualFailure(t, `throw Object.assign(new Error('ordinary error'), {code:'ERR_PRIVATE_ERROR_PAYLOAD'});`);
  assert.ok(raw.includes('ERR_PRIVATE_ERROR_PAYLOAD'));
  assert.ok(!output.includes('ERR_PRIVATE_ERROR_PAYLOAD'));
  assert.equal(diagnostics.failures[0].code.withheld, true);
});

test('real assertions retain numbers, booleans, fixed codes, coordinates, the message and the operands\' renderings', t => {
  const counts = actualFailure(t, 'assert.equal(60, 58);').diagnostics.failures[0];
  assert.equal(counts.expected, 58); assert.equal(counts.actual, 60);
  assert.equal(counts.code, 'ERR_ASSERTION'); assert.equal(counts.operator, 'strictEqual');
  assert.match(counts.location, /^<repo>\/failure\.mjs:2:\d+$/);
  const bools = actualFailure(t, 'assert.equal(false, true);').diagnostics.failures[0];
  assert.equal(bools.expected, true); assert.equal(bools.actual, false);
  // A failure's first look (sitting D's attempt 4: a deepStrictEqual of two one-string arrays, all withheld).
  const [failure] = actualFailure(t, "assert.deepStrictEqual(['first call answered with a sentence'], ['/expected/tmp']);").diagnostics.failures;
  assert.deepEqual(failure.actual, {type: 'object', inspect: "[ 'first call answered with a sentence' ]"});
  assert.deepEqual(failure.expected, {type: 'object', inspect: "[ '/expected/tmp' ]"});
  assert.match(failure.error, /^Expected values to be strictly deep-equal:\\u000a.*first call answered with a sentence/);
  assert.deepEqual(actualFailure(t, "assert.equal('a string', 'b');").diagnostics.failures[0].actual, {type: 'string', inspect: "'a string'"});
});

// Ruling 1326 (a): what is recorded passes the same rules as a name (diagnosticName's token shapes) and the privacy
// scan's home-path rule (privacy.mjs); each field is capped, and a cut is marked.
test('a message and operands are recorded scrubbed of home paths and token-shaped values, each capped', t => {
  const token = ['gh', 'p_', 'B'.repeat(36)].join('');
  const {output, diagnostics} = actualFailure(t, `assert.deepStrictEqual({home: '/Users/alice/Library/x', linux: '/home/bob/.config', token: ${JSON.stringify(token)}}, {}, ${JSON.stringify(`read /Users/alice/Developer/y with ${token}`)});`);
  const [failure] = diagnostics.failures;
  for (const value of ['alice', 'bob', token]) assert.ok(!output.includes(value), value);
  assert.match(failure.error, /^read ~\/Developer\/y with <withheld>/);
  assert.match(failure.actual.inspect, /home: '~\/Library\/x'.*linux: '~\/\.config'.*token: '<withheld>'/s);
  const long = actualFailure(t, "assert.deepStrictEqual(['x'.repeat(10000)], []);").diagnostics.failures[0];
  for (const field of [long.actual.inspect, long.error]) {
    assert.ok(field.length <= 4096 + 40, `${field.length} characters`);
    assert.match(field, /… \(\d+ more characters\)$/);
  }
  assert.equal(long.actual.type, 'object');
  assert.deepEqual(long.expected, {type: 'object', inspect: '[]'});
});

// A secrets test's fixture values are generated to look like what the store holds, and no rule can tell them from a
// real value: a failure in a secrets test file records no message and no operand.
test('a failure in a secrets test file keeps its message and operands withheld', t => {
  const {output, diagnostics} = actualFailure(t, "assert.equal('private-secret-fixture', 'other');", {name: 'secrets-store.test.mjs'});
  const [failure] = diagnostics.failures;
  assert.deepEqual([failure.actual.withheld, failure.expected.withheld, failure.error.withheld], [true, true, true]);
  assert.equal(failure.code, 'ERR_ASSERTION');
  assert.ok(!output.includes('private-secret-fixture'));
});

test('npm and nested runners inherit the reporter, but child output and t.diagnostic cannot inject evidence or totals', t => {
  const {dir, cleanup} = scratch('cua npm reporter '); t.after(cleanup);
  writeFileSync(join(dir, 'package.json'), JSON.stringify({scripts: {test: 'node --test parent.test.mjs'}}));
  writeFileSync(join(dir, 'nested.mjs'), `import {test} from 'node:test'; test('private-nested-name', () => { throw Object.assign(new Error('private-nested-payload'), {code:'ERR_PRIVATE_ERROR_PAYLOAD'}); });\n`);
  writeFileSync(join(dir, 'parent.test.mjs'), `import {test} from 'node:test'; import assert from 'node:assert/strict'; import {spawnSync} from 'node:child_process';
test('parent', t => {
  const env = {...process.env}; delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(process.execPath, ['--test', 'nested.mjs'], {encoding:'utf8', env});
  assert.equal(child.status, 1); assert.ok(child.stdout.includes('${FAILURE_PREFIX}'));
  assert.ok(!child.stdout.includes('ERR_PRIVATE_ERROR_PAYLOAD'));
  console.log(child.stdout);
  console.log('${FAILURE_PREFIX}{"name":"private-forged-stdout"}');
  t.diagnostic('tests 99999'); t.diagnostic('private-diagnostic-payload');
});
test('real failure', () => assert.equal(64, 63));
test('skip', {skip:'declared reason'}, () => {});\n`);
  const env = testReporterEnv({...outsideRunner(), PATH: `${dirname(process.execPath)}:${process.env.PATH}`}, {reporter: REPORTER});
  const run = spawnSync('npm', ['test', '--silent'], {cwd: dir, env, encoding: 'utf8', timeout: 30_000});
  assert.equal(run.status, 1, run.stderr);
  const diagnostics = tapDiagnostics(run.stdout), summary = testSummary(run.stdout);
  assert.equal(diagnostics.complete, true);
  assert.deepEqual(diagnostics.failures.map(f => f.name), ['real failure']);
  assert.equal(diagnostics.failures[0].actual, 64);
  assert.deepEqual(summary.totals, {tests: 3, pass: 1, fail: 1, cancelled: 0, skipped: 1, todo: 0});
  assert.deepEqual([...skipReasons(run.stdout)], [['declared reason', 1]]);
  assert.equal(suiteVerdict({code: run.status, ...summary}).status, 'FAIL');
  for (const value of ['private-', '99999', 'ERR_PRIVATE_ERROR_PAYLOAD']) assert.ok(!run.stdout.includes(value), run.stdout);
});

test('names and skip reasons cannot inject lines, and token-shaped names stay redacted', t => {
  const {dir, cleanup} = scratch(); t.after(cleanup);
  const token = ['sk', '-proj-', 'a'.repeat(32)].join('');
  writeFileSync(join(dir, 'labels.mjs'), `import {test} from 'node:test';
test(${JSON.stringify(`name\n# tests 999 ${token}`)}, () => {throw new Error('fail');});
test('skip', {skip:'reason\\n# pass 999'}, () => {});\n`);
  const run = spawnSync(process.execPath, ['--test', `--test-reporter=${REPORTER}`, 'labels.mjs'], {cwd: dir, env: outsideRunner(), encoding: 'utf8'});
  assert.equal(run.status, 1, run.stderr);
  assert.ok(!run.stdout.includes(token));
  assert.equal(testSummary(run.stdout).totals.tests, 2);
  assert.equal(tapDiagnostics(run.stdout).failures[0].name.includes('\n'), false);
  assert.deepEqual([...skipReasons(run.stdout)], [['reason\\u000a# pass 999', 1]]);
});

test('raw TAP is not diagnostic evidence; missing completion, malformed records and limits are explicit', () => {
  assert.deepEqual(tapDiagnostics('not ok 99 - arbitrary operand\n  ---\n  actual: 7\n  ...\n'), {failures: [], truncated: false, complete: false});
  const record = FAILURE_PREFIX + JSON.stringify({name: 'failure', actual: false}) + '\n';
  assert.equal(tapDiagnostics(record).complete, false);
  const limited = tapDiagnostics(record + record + COMPLETE_PREFIX + 'false\n', {maxFailures: 1});
  assert.equal(limited.failures.length, 1); assert.equal(limited.truncated, true); assert.equal(limited.complete, true);
  assert.equal(tapDiagnostics(record, {maxRecordChars: 10}).truncated, true);
  assert.equal(tapDiagnostics(FAILURE_PREFIX + '{bad json}\n').truncated, true);
});

// A test process's warnings reach TAP as its stderr, which the structured reporter never forwards: it keeps only their
// count, so acceptance's "output has warnings" still sees them and no warning text crosses into the report.
test('the structured reporter counts warnings from test processes without forwarding their text', t => {
  const scratchDir = scratch('cua warning '); t.after(scratchDir.cleanup);
  const dir = realpathSync(scratchDir.dir), file = join(dir, 'warns.mjs');
  writeFileSync(file, "import {test} from 'node:test';\ntest('warns', () => { process.emitWarning('private-warning-text', 'DeprecationWarning'); });\n");
  const run = (reporter, path = file) => spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, path], {cwd: dir, encoding: 'utf8', env: outsideRunner()});
  const tap = run('tap'), structured = run(REPORTER);
  assert.match(tap.stdout + tap.stderr, /DeprecationWarning/, 'TAP shows it');
  assert.match(structured.stdout, /^# warnings 1$/m);
  assert.ok(!(structured.stdout + structured.stderr).includes('private-warning-text'));
  assert.equal(testSummary(structured.stdout).totals?.pass, 1, 'the summary still reads whole');
  const quiet = join(dir, 'quiet.mjs');
  writeFileSync(quiet, "import {test} from 'node:test';\ntest('quiet', () => {});\n");
  assert.match(run(REPORTER, quiet).stdout, /^# warnings 0$/m);
});

// Ruling 1327: the scrub comes before the cap, so a token that straddles a field's 4 KB cut is withheld whole, never cut
// to a head that no longer matches its shape. In the message (cut at 4096 by `scrub`) and in an operand's rendering
// (where util.inspect itself would otherwise cut a long string first).
test('a token straddling the 4 KB cut is withheld whole, in the message and in an operand', t => {
  const token = 'ghp_' + 'A'.repeat(36), head = token.slice(0, 10);
  for (const pad of [4090, 8190]) {
    const value = 'x'.repeat(pad) + token + ' tail';
    const [failure] = actualFailure(t, `assert.equal(${JSON.stringify(value)}, 'other');`).diagnostics.failures;
    assert.ok(!failure.actual.inspect.includes(head), `actual at ${pad}: no head of the token survives`);
    assert.ok(!failure.error.includes(head), `message at ${pad}: no head of the token survives`);
    assert.match(failure.actual.inspect, /… \(\d+ more characters\)$/, 'the operand was cut after the scrub');
  }
  const [thrown] = actualFailure(t, `throw new Error(${JSON.stringify('y'.repeat(4093) + token)});`).diagnostics.failures;
  assert.ok(!thrown.error.includes(head), 'a thrown message straddling the cut');
});
