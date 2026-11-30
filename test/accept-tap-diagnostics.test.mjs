// Actual runner regressions: arbitrary test values must not become reporter framing, labels, codes or totals.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {scratch} from './fixtures/runtime-fixture.mjs';
import {tapDiagnostics, testReporterEnv, testSummary, skipReasons, suiteVerdict} from '../scripts/accept/lib.mjs';
import {FAILURE_PREFIX, COMPLETE_PREFIX} from '../scripts/accept/tap-diagnostics.mjs';
import {ruleHits} from '../scripts/accept/privacy.mjs';
import {projectSlug} from '../src/secrets/store.mjs';

const REPORTER = fileURLToPath(new URL('../scripts/accept/suite-reporter.mjs', import.meta.url));
const outsideRunner = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !['NODE_OPTIONS', 'NODE_TEST_CONTEXT'].includes(key)));
// One failing test in a scratch checkout: `name` its path there, `head` lines before it (imports), `files` other files
// beside it ({path: text}); `$ROOT_URL` in `head` is the checkout's file URL.
function actualFailure(t, body, {name = 'failure.mjs', env = {}, testName = 'actual failure', head = '', files = {}} = {}) {
  const scratchDir = scratch('cua diagnostic path '); t.after(scratchDir.cleanup);
  const dir = realpathSync(scratchDir.dir), file = join(dir, name);
  for (const [path, text] of Object.entries({...files, [name]: ''})) { mkdirSync(dirname(join(dir, path)), {recursive: true}); writeFileSync(join(dir, path), text); }
  writeFileSync(file, `import {test} from 'node:test'; import assert from 'node:assert/strict';${head.replaceAll('$ROOT_URL', pathToFileURL(dir).href)}\ntest(${JSON.stringify(testName)}, () => { ${body.replaceAll('$ROOT', dir)} });\n`);
  const run = reporter => spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, file], {cwd: dir, encoding: 'utf8', env: {...outsideRunner(), ...env}});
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
  // Node's own message is none of its text: a summary from the operator, the operands recorded on their own.
  assert.equal(failure.error, 'assertion failed (deepStrictEqual)');
  assert.deepEqual(actualFailure(t, "assert.equal('a string', 'b');").diagnostics.failures[0].actual, {type: 'string', inspect: "'a string'"});
});

// Ruling 1326 (a): what is recorded passes the same rules as a name (diagnosticName's token shapes) and the privacy
// scan's home-path rule (privacy.mjs); each field is capped, and a cut is marked.
test('a message and operands are recorded scrubbed of home paths and token-shaped values, each capped', t => {
  const token = ['gh', 'p_', 'B'.repeat(36)].join('');
  const {output, diagnostics} = actualFailure(t, `assert.deepStrictEqual({home: '/Users/alice/Library/x', linux: '/home/bob/.config', token: ${JSON.stringify(token)}}, {}, ${JSON.stringify(`read /Users/alice/Developer/y with ${token}`)});`);
  const [failure] = diagnostics.failures;
  for (const value of ['alice', 'bob', token]) assert.ok(!output.includes(value), value);
  // A message the test gave is kept, scrubbed, and the diff Node appends to it is not (the operands carry it).
  assert.equal(failure.error, 'read ~/Developer/y with <withheld>');
  assert.match(failure.actual.inspect, /home: '~\/Library\/x'.*linux: '~\/\.config'.*token: '<withheld>'/s);
  const long = actualFailure(t, "assert.deepStrictEqual(['x'.repeat(10000)], []);").diagnostics.failures[0];
  assert.ok(long.actual.inspect.length <= 4096 + 40, `${long.actual.inspect.length} characters`);
  assert.match(long.actual.inspect, /… \(\d+ more characters\)$/);
  const longThrown = actualFailure(t, "throw new Error('z'.repeat(10000));").diagnostics.failures[0];
  assert.ok(longThrown.error.length <= 4096 + 40, `${longThrown.error.length} characters`);
  assert.match(longThrown.error, /… \(\d+ more characters\)$/);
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

// Whole-branch review, scalpel-1#2 (ruling 1335): a test is secret-bearing by what it exercises, not only by its name.
// One that imports a secrets module or writes a secret reference, itself or through a helper of the test tree, records
// no message and no operand
// (services-sky.test.mjs puts its password-shaped fixtures in its failure messages); a withheld field records no length;
// the content rules still run on every field a secret-bearing test records (its name here).
test('a test that imports a secrets module, directly or through a test helper, is secret-bearing; a withheld field records no length', t => {
  const store = JSON.stringify(new URL('../src/secrets/store.mjs', import.meta.url).href);
  const body = "assert.equal('Fixture-Passw0rd!', 'other', 'exposed Fixture-Passw0rd!');";
  for (const [how, options] of [
    ['a direct import', {name: 'test/sky.test.mjs', head: ` import {projectSlug} from ${store};`}],
    ['a helper of the test tree', {name: 'test/sky.test.mjs', head: " import './fixtures/harness.mjs';", files: {'test/fixtures/harness.mjs': `export {projectSlug} from ${store};\n`}}],
    // HIGH re-review E: a helper is followed as Node resolves it (a query or hash is no part of its file, a file: URL is
    // its path), and one that cannot be read cannot be shown free of the store.
    ['a helper imported with a query', {name: 'test/sky.test.mjs', head: " import './fixtures/harness.mjs?v=1';", files: {'test/fixtures/harness.mjs': `export {projectSlug} from ${store};\n`}}],
    ['a helper imported with a hash', {name: 'test/sky.test.mjs', head: " import './fixtures/harness.mjs#v1';", files: {'test/fixtures/harness.mjs': `export {projectSlug} from ${store};\n`}}],
    ['a helper by file URL', {name: 'test/sky.test.mjs', head: " import '$ROOT_URL/test/fixtures/harness.mjs';", files: {'test/fixtures/harness.mjs': `export {projectSlug} from ${store};\n`}}],
    ['a helper it cannot read', {name: 'test/sky.test.mjs', head: " const later = () => import('./fixtures/gone.mjs');"}],
    ['a helper\'s own unreadable helper', {name: 'test/sky.test.mjs', head: " import './fixtures/harness.mjs';", files: {'test/fixtures/harness.mjs': "export const later = () => import('./gone.mjs');\n"}}],
    ['a helper path computed at run time', {name: 'test/sky.test.mjs', head: " const later = name => import(`./fixtures/${name}.mjs`);"}],
    ['a relative secrets module', {name: 'test/sky.test.mjs', head: " import './fixtures/secret-cases.mjs';", files: {'test/fixtures/secret-cases.mjs': 'export const x = 1;\n'}}],
    ['a secret reference it substitutes', {name: 'test/sky.test.mjs', head: " const reference = '{{secret:WORK_PASSWORD}}';"}],
    ['its name', {name: 'secrets-store.test.mjs', testName: 'reaches janes-mini.local'}],
  ]) {
    const {output, diagnostics} = actualFailure(t, body, options);
    const [failure] = diagnostics.failures;
    assert.deepEqual([failure.actual.withheld, failure.expected.withheld, failure.error.withheld], [true, true, true], how);
    assert.ok(!output.includes('Passw0rd'), how);
    for (const field of ['actual', 'expected', 'error']) assert.deepEqual(Object.keys(failure[field]).sort(), ['type', 'withheld'], `${how}: ${field} records no length`);
    assert.deepEqual(ruleHits(failure.name), {}, `${how}: the name passes the content rules`);
  }
  // A product module that imports the store is not followed: the test exercises that module, and its failures are read.
  const product = actualFailure(t, body, {name: 'test/thing.test.mjs', head: " import '../src/thing.mjs';", files: {'src/thing.mjs': `export {projectSlug} from ${store};\n`}});
  assert.deepEqual(product.diagnostics.failures[0].actual, {type: 'string', inspect: "'Fixture-Passw0rd!'"});
  // Nor is one imported afresh by a computed query (a fresh module instance): only its path names the file.
  const fresh = actualFailure(t, body, {name: 'test/thing.test.mjs', head: " const fresh = n => import(`../src/thing.mjs?n=${n}`);", files: {'src/thing.mjs': `export {projectSlug} from ${store};\n`}});
  assert.deepEqual(fresh.diagnostics.failures[0].actual, {type: 'string', inspect: "'Fixture-Passw0rd!'"});
  // A helper read whole through its query that touches no store leaves the test's failures read.
  const plain = actualFailure(t, body, {name: 'test/thing.test.mjs', head: " import './fixtures/plain.mjs?v=1';", files: {'test/fixtures/plain.mjs': 'export const x = 1;\n'}});
  assert.deepEqual(plain.diagnostics.failures[0].actual, {type: 'string', inspect: "'Fixture-Passw0rd!'"});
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
  const token = 'ghp_' + 'A'.repeat(36);
  for (const pad of [4090, 8190]) {
    const value = 'x'.repeat(pad) + ' ' + token + ' tail';
    const [failure] = actualFailure(t, `assert.equal(${JSON.stringify(value)}, 'other', ${JSON.stringify(value)});`).diagnostics.failures;
    assert.ok(!failure.actual.inspect.includes('ghp_'), `actual at ${pad}: no prefix of the token survives`);
    assert.ok(!failure.error.includes('ghp_'), `message at ${pad}: no prefix of the token survives`);
    assert.match(failure.actual.inspect, /… \(\d+ more characters\)$/, 'the operand was cut after the scrub');
  }
  // An earlier redaction shortens the text: a token past where any rendering might once have cut moves inside the field.
  const early = 'sk-' + 'b'.repeat(4400);
  const shortened = early + ' ' + 'x'.repeat(3785) + ' ' + token + ' tail';
  const [moved] = actualFailure(t, `assert.equal(${JSON.stringify(shortened)}, 'other', ${JSON.stringify(shortened)});`).diagnostics.failures;
  for (const field of [moved.actual.inspect, moved.error]) {
    assert.ok(!field.includes('ghp_') && !field.includes('sk-'), 'no prefix of either token survives');
    assert.match(field, /<withheld> x+ <withheld> tail/, 'both withheld, the rest kept');
  }
  const [thrown] = actualFailure(t, `throw new Error(${JSON.stringify('y'.repeat(4092) + ' ' + token)});`).diagnostics.failures;
  assert.ok(!thrown.error.includes('ghp_'), 'a thrown message straddling the cut');
});

// Review of efe74846e, finding 2: the credential rules are the privacy scan's (privacy.mjs, lib.mjs TOKEN_PATTERNS
// with its additions), the longest overlapping match withheld whole, and a private key withholds the whole field.
test('the scrub withholds every credential shape the privacy scan knows, whole; a private key withholds the field', t => {
  const fine = 'github_pat_' + 'C'.repeat(30), slack = 'xoxe-' + '1'.repeat(20);
  const jwt = 'eyJ' + 'h'.repeat(20) + '.' + 'p'.repeat(20) + '.' + 'SIGNATUREsignature0123';
  const value = `fine ${fine} slack ${slack} jwt ${jwt} end`;
  const [failure] = actualFailure(t, `throw new Error(${JSON.stringify(value)});`).diagnostics.failures;
  assert.equal(failure.error, 'fine <withheld> slack <withheld> jwt <withheld> end');
  const [operand] = actualFailure(t, `assert.equal(${JSON.stringify(value)}, 'other');`).diagnostics.failures;
  assert.equal(operand.actual.inspect, "'fine <withheld> slack <withheld> jwt <withheld> end'");
  const key = '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----';
  const [keyed] = actualFailure(t, `assert.equal(${JSON.stringify('key: ' + key)}, 'other', ${JSON.stringify('read ' + key)});`).diagnostics.failures;
  assert.deepEqual([keyed.actual.withheld, keyed.actual.why, keyed.error.withheld, keyed.error.why], [true, 'private key', true, 'private key']);
  assert.deepEqual(keyed.expected, {type: 'string', inspect: "'other'"});
  for (const part of ['b3BlbnNzaC1rZXktdjEAAAAA', 'BEGIN']) assert.ok(!JSON.stringify(keyed).includes(part), part);
});

// Review of efe74846e, finding 4: the reporter's own home, whatever its spelling (a space in it), and its slug (the home
// with every "/" a "-", as a project store's directory names a checkout) are `~` before the generic home rule.
test('the reporter\'s home and its slug are withheld, a home with a space in it whole', t => {
  for (const home of ['/Users/Jane Doe', '/home/jdoe', '/Users/j.doe_x']) {
    // The slug as the secret store names a project's folder (src/secrets/store.mjs projectSlug): `-Users-Jane-Doe`.
    const slug = projectSlug(home);
    const value = `at ${home}/Library/x and ${slug}-Developer-cua and ${home}`;
    const [failure] = actualFailure(t, `throw new Error(${JSON.stringify(value)});`, {env: {HOME: home}}).diagnostics.failures;
    assert.equal(failure.error, 'at ~/Library/x and ~-Developer-cua and ~', home);
    for (const name of ['Jane', 'Doe', 'jdoe', 'j-doe']) assert.ok(!failure.error.includes(name), name);
  }
});

// Review round 2 of efe74846e, finding 1: Node's text can hold a value it cut before any scrub saw it whole. Its own
// message (generatedMessage) is never recorded: a summary from the operator stands in. A caller's message is kept only
// as far as it can be told from what Node appended (ANSI escapes stripped first, so a colored diff heading is found);
// an assertion that appends a diff whose boundary is not found is withheld.
test('Node\'s generated message is a summary from the operator; a caller\'s message is kept up to Node\'s appended diff, or withheld', t => {
  const token = 'ghp_' + 'A'.repeat(36);
  // A loose equal's generated message: Node cut the long operand, a token's head left on its first line.
  const loose = actualFailure(t, `process.getBuiltinModule('node:assert').equal(${JSON.stringify('x'.repeat(600) + ' ' + token)}, 'b');`);
  assert.equal(loose.diagnostics.failures[0].error, 'assertion failed (==)');
  assert.ok(!loose.output.includes('ghp_'), 'no head of the token anywhere');
  // A caller's message on a colored partialDeepStrictEqual: its heading in ANSI colors, without the "+".
  const colored = actualFailure(t, `assert.partialDeepStrictEqual({a: ${JSON.stringify(token)}, b: 2}, {a: 2}, 'the caller says why');`, {env: {FORCE_COLOR: '1'}});
  assert.match(colored.raw, /\u001b\[/, 'the diff was colored');
  assert.equal(colored.diagnostics.failures[0].error, 'the caller says why');
  assert.ok(!colored.output.includes('ghp_') && !colored.output.includes('\\u001b'), 'no token, no escape');
  // strictEqual on primitives appends its values with no heading: one line, "<actual> !== <expected>".
  assert.equal(actualFailure(t, `assert.equal('a', 'b', 'equal because');`).diagnostics.failures[0].error, 'equal because');
  assert.equal(actualFailure(t, `assert.deepStrictEqual({a: 1}, {a: 2}, 'deep because');`).diagnostics.failures[0].error, 'deep because');
  // A message no diff is appended to stays whole.
  assert.equal(actualFailure(t, `assert.ok(false, 'ok because');`).diagnostics.failures[0].error, 'ok because');
  // An assertion of a kind that appends a diff, its boundary not found: withheld.
  const unbounded = actualFailure(t, `throw new assert.AssertionError({message: 'no heading here ${token}', actual: 1, expected: 2, operator: 'deepStrictEqual'});`).diagnostics.failures[0];
  assert.deepEqual([unbounded.error.withheld, unbounded.error.why], [true, 'the diff Node appends could not be told from the message']);
});

// A colour reset right after a token is its word boundary; stripping escapes first would join it to the next word and
// hide the token from its shape. Redacted on the raw text as well, it is withheld either way.
test('a token whose boundary is an ANSI escape is withheld, not joined to the next word', t => {
  const key = 'AKIA' + 'ABCDEFGHIJKLMNOP';
  const [failure] = actualFailure(t, `assert.equal(1, 2, ${JSON.stringify(`key ${key}\u001b[0mword`)});`).diagnostics.failures;
  assert.ok(!failure.error.includes(key), failure.error);
  assert.match(failure.error, /<withheld>/);
});

// Whole-branch review, scalpel-1#3 (ruling 1335): recorded failure text passes the same privacy rules as committed
// evidence (privacy.mjs, all eight), not only its token and home rules: a connection error naming a machine, an address
// or a person is recorded with each withheld, in the message, in an operand and in a name. A field the cut itself would
// leave a hit in (an address cut to a shorter, reportable one) passes too.
test('recorded failure text passes every evidence privacy rule: emails, machine names, tailnet names and addresses are withheld', t => {
  const at = ['someone', '@', 'corp-mail.com'].join('');
  const value = `connect ECONNREFUSED janes-mini.local:22 as ${at} via box.tail1234.ts.net 100.101.102.103 and 2606:4700::1111; ok 127.0.0.1 host.local`;
  const {output, diagnostics} = actualFailure(t, `assert.equal(${JSON.stringify(value)}, 'other', ${JSON.stringify(value)});`);
  const [failure] = diagnostics.failures;
  for (const field of [failure.error, failure.actual.inspect]) {
    assert.deepEqual(ruleHits(field), {}, 'no rule hits');
    assert.match(field, /connect ECONNREFUSED <withheld>:22 as <withheld> via <withheld> <withheld> and <withheld>; ok 127\.0\.0\.1 host\.local/);
  }
  for (const part of ['janes-mini', 'corp-mail', 'tail1234', '100.101', '2606:']) assert.ok(!output.includes(part), part);
  const named = actualFailure(t, 'throw new Error("x");', {testName: `reaches ${at}`}).diagnostics.failures[0];
  assert.deepEqual(ruleHits(named.name), {});
  // The cut leaves `1.2.3.4` of `1.2.3.456`, a reportable address: it is withheld too.
  const [cut] = actualFailure(t, `throw new Error(${JSON.stringify('x'.repeat(4089) + ' 1.2.3.456')});`).diagnostics.failures;
  assert.deepEqual(ruleHits(cut.error), {}, 'the cut field passes');
});

// Whole-branch review, scalpel-1#1: an operand is scrubbed before util.inspect renders it. Rendered first, a string's
// escapes (`\n`, `\t`) erase the word boundary a token's shape needs, and binary data becomes numbers no rule reads as
// text. Every string in it, a key's included, is scrubbed as itself; binary data is withheld, with no length.
test('an operand is scrubbed before it is rendered: a token after an escaped line break, and in binary data, is never recorded', t => {
  const token = 'ghp_' + 'A'.repeat(36);
  const bytes = [...Buffer.from(token)];
  const hex = bytes.map(b => b.toString(16)).join(' '), decimal = bytes.join(', ');
  const {output, diagnostics} = actualFailure(t, `assert.deepStrictEqual({list: ['line\\n${token}', 'tab\\t${token}'], ['key\\n${token}']: 1}, {});`);
  const [escaped] = diagnostics.failures;
  assert.ok(!output.includes('ghp_') && !output.includes('AAAAAAAA'), 'no part of the token');
  assert.match(escaped.actual.inspect, /'line\\n<withheld>', 'tab\\t<withheld>'/, 'each string scrubbed as itself, then rendered');
  assert.match(escaped.actual.inspect, /'key\\n<withheld>': 1/, 'a key too');
  for (const make of [`Buffer.from(${JSON.stringify(token)})`, `new Uint8Array(Buffer.from(${JSON.stringify(token)}))`, `{nested: [Buffer.from(${JSON.stringify(token)})]}`]) {
    const binary = actualFailure(t, `assert.deepStrictEqual(${make}, {});`);
    const [failure] = binary.diagnostics.failures;
    for (const shape of [hex, decimal, bytes.slice(0, 8).map(b => b.toString(16)).join(' ')]) assert.ok(!binary.output.includes(shape), `${make}: no rendering of its bytes`);
    assert.match(failure.actual.inspect, /binary data withheld/, make);
    assert.doesNotMatch(failure.actual.inspect, /\d{2}/, `${make}: no length or byte`);
  }
});
