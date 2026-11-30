// The acceptance runner's own rules (scripts/accept/lib.mjs): a status roll-up that never turns a skipped check into
// a pass, the suite summary it reads, the live TextEdit fixture's single permitted approval, the snapshot that proves
// a reinstall changed nothing, and the packaging/tracking policies.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  approvalObservation, doctorHealth, inventoryCheck, PROBE_SECRETS_PHASES, probePhasesFor, scenarioVerdict,
  diffSnapshots, forbiddenPaths, isTextEditApproval, missingFromPackage, PACKAGE_REQUIRED, rollup, snapshotTree, suiteVerdict, testReporterEnv, testSummary, tokenLike, MINI_LAYOUT_FILES, DECLARED_SKIPS, judgeSkips, skipReasons, personalText, researchTreeLines,
} from '../scripts/accept/lib.mjs';
import {scratch} from './fixtures/runtime-fixture.mjs';
import {HOST_CHECKS, missingTools, proofShellUsable} from '../scripts/accept/host-tools.mjs';
import {agentChecks} from '../src/runtime/doctor.mjs';
import {enrollDevice} from '../src/remote/device.mjs';
import {UID, fakeLaunchctl} from './fixtures/fake-launchctl.mjs';

test('an item passes only when every check passed; nothing evaluated is blocked, never a pass', () => {
  assert.equal(rollup([]), 'BLOCKED');
  assert.equal(rollup(['PASS', 'PASS']), 'PASS');
  assert.equal(rollup(['PASS', 'BLOCKED']), 'BLOCKED');
  assert.equal(rollup(['BLOCKED', 'FAIL', 'PASS']), 'FAIL');
});

test('an informational row is neutral: it never fails or blocks an item, and alone it stays informational', () => {
  assert.equal(rollup(['PASS', 'INFO']), 'PASS');
  assert.equal(rollup(['INFO', 'BLOCKED']), 'BLOCKED');
  assert.equal(rollup(['INFO', 'FAIL']), 'FAIL');
  assert.equal(rollup(['INFO']), 'INFO');
  assert.equal(rollup(['INFO', 'INFO']), 'INFO');
});

const totalsOf = text => testSummary(text).totals;
const verdictOf = text => suiteVerdict({code: 0, ...testSummary(text)});
const tapBlock = ({tests = 2, pass = 2, skipped = 0} = {}) => `# tests ${tests}\n# suites 0\n# pass ${pass}\n# fail 0\n# cancelled 0\n# skipped ${skipped}\n# todo 0\n# duration_ms 5\n`;
const specBlock = ({tests = 2, pass = 2, skipped = 0} = {}) => tapBlock({tests, pass, skipped}).replaceAll('# ', 'ℹ ');

test('the node:test summary is read whole or not at all', () => {
  const summary = '1..3\n# tests 3\n# suites 0\n# pass 2\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 5\n';
  assert.deepEqual(totalsOf(`ok 1 - a\n${summary}`), {tests: 3, pass: 2, fail: 1, cancelled: 0, skipped: 0, todo: 0});
  assert.deepEqual(testSummary('ok 1 - a\n# tests 3\n'), {totals: null, problem: 'incomplete test summary'});
  assert.deepEqual(testSummary(''), {totals: null, problem: 'no test summary'});
});

// Node 26.7.0's spec-reporter output with stdout piped (not a terminal), as `npm test` printed it on the second Mac.
const NODE26_SPEC = '✔ first (0.406334ms)\n﹣ second (0.060667ms) # SKIP\nℹ tests 2\nℹ suites 0\nℹ pass 1\n'
  + 'ℹ fail 0\nℹ cancelled 0\nℹ skipped 1\nℹ todo 0\nℹ duration_ms 58.145083\n';
const SUMMARY_SUITE = fileURLToPath(new URL('./fixtures/summary-suite.mjs', import.meta.url));
const SUITE_REPORTER = fileURLToPath(new URL('../scripts/accept/suite-reporter.mjs', import.meta.url));
// A child `node --test` must not see this runner's NODE_TEST_CONTEXT, or it reports to this runner instead of stdout.
const outsideRunner = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_OPTIONS' && key !== 'NODE_TEST_CONTEXT'));

test('the spec reporter\'s summary is read too, coloured or not, with the same coverage rule', () => {
  assert.deepEqual(totalsOf(NODE26_SPEC), {tests: 2, pass: 1, fail: 0, cancelled: 0, skipped: 1, todo: 0});
  assert.equal(verdictOf(NODE26_SPEC).status, 'BLOCKED', 'a skipped test is not coverage');
  const coloured = NODE26_SPEC.replace('pass 1', 'pass 2').replace('skipped 1', 'skipped 0').split('\n').map(line => line && `\x1b[34m${line}\x1b[39m`).join('\n');
  assert.equal(verdictOf(coloured).status, 'PASS');
});

test('only coherent summary blocks count: a partial, mixed or contradictory summary is no evidence', () => {
  // Half a TAP summary and half a spec one: two incomplete blocks.
  assert.deepEqual(verdictOf('# tests 2\n# suites 0\n# pass 2\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\n'), {status: 'FAIL', reason: 'incomplete test summary'});
  // A complete passing spec summary followed by a partial TAP one that shows a skip.
  assert.deepEqual(verdictOf(`${specBlock()}# tests 2\n# pass 1\n# skipped 1\n`), {status: 'FAIL', reason: 'incomplete test summary'});
  // Counters are never combined across blocks: a truncated passing block, then a complete one with a skip.
  assert.deepEqual(verdictOf(`ℹ tests 2\nℹ pass 2\nℹ fail 0\nsomething else\n${specBlock({pass: 1, skipped: 1})}`), {status: 'FAIL', reason: 'incomplete test summary'});
  // Two complete blocks that disagree.
  assert.deepEqual(verdictOf(`${specBlock()}${tapBlock({pass: 1, skipped: 1})}`), {status: 'FAIL', reason: 'conflicting test summaries'});
  assert.deepEqual(verdictOf(`${tapBlock({pass: 1, skipped: 1})}\n${tapBlock()}`), {status: 'FAIL', reason: 'conflicting test summaries'});
  // Agreeing blocks are one summary; the last is the run's.
  assert.deepEqual(verdictOf(`${tapBlock()}ok\n${specBlock()}`), {status: 'PASS', reason: '2/2 passed'});
  assert.equal(verdictOf('# tests 2\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo x\n').reason, 'incomplete test summary');
});

test('a real spec-reporter run reaches the same verdict as a TAP run', () => {
  for (const [skip, status] of [['0', 'PASS'], ['1', 'BLOCKED']]) {
    for (const reporter of ['spec', 'tap']) {
      const r = spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, SUMMARY_SUITE], {encoding: 'utf8', env: {...outsideRunner(), SUMMARY_SUITE_SKIP: skip}});
      const summary = testSummary(r.stdout);
      assert.equal(summary.totals?.tests, 2, `${reporter}: ${r.stdout}`);
      assert.equal(suiteVerdict({code: r.status, ...summary}).status, status, `${reporter}, skip=${skip}`);
    }
  }
});

test('the runners\' reporter options replace any reporter in NODE_OPTIONS and keep everything else as written', () => {
  const rewrite = options => testReporterEnv({NODE_OPTIONS: options}).NODE_OPTIONS;
  const TAP = '--test-reporter=tap --test-reporter-destination=stdout';
  assert.equal(testReporterEnv({}).NODE_OPTIONS, TAP);
  assert.equal(rewrite('--max-old-space-size=512 --test-reporter=spec --test-reporter-destination=stderr'), `--max-old-space-size=512 ${TAP}`);
  // A separate-argument value goes with its option.
  assert.equal(rewrite('--test-reporter spec --max-old-space-size=512'), `--max-old-space-size=512 ${TAP}`);
  assert.equal(rewrite('--test-reporter-destination stderr --trace-warnings'), `--trace-warnings ${TAP}`);
  // Node accepts underscores in option names.
  assert.equal(rewrite('--test_reporter=spec --test_reporter_destination stderr'), TAP);
  // Quoted arguments stay whole, quotes included, even when they mention a reporter option.
  assert.equal(rewrite('--title="cua --test-reporter=spec" --test-reporter "my reporter" --require "./a \\"b\\".js"'), `--title="cua --test-reporter=spec" --require "./a \\"b\\".js" ${TAP}`);
  // Node itself starts with the rewritten options and a nested test run reports TAP once.
  const env = {...outsideRunner(), ...testReporterEnv({NODE_OPTIONS: '--title="cua accept" --test_reporter spec --test-reporter-destination=stderr --max-old-space-size=512'})};
  const nested = `if (process.title !== 'cua accept') process.exit(9); require('node:child_process').spawnSync(process.execPath, ['--test', ${JSON.stringify(SUMMARY_SUITE)}], {stdio: 'inherit'})`;
  const r = spawnSync(process.execPath, ['-e', nested], {encoding: 'utf8', env});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.match(/^# tests 2$/gm)?.length, 1, r.stdout);
});

test('the runners\' test environment makes nested node:test runs report TAP on stdout', () => {
  // A wrapper script would do this: a node process that starts `node --test` with the environment it inherited.
  const nested = `require('node:child_process').spawnSync(process.execPath, ['--test', ${JSON.stringify(SUMMARY_SUITE)}], {stdio: 'inherit'})`;
  const r = spawnSync(process.execPath, ['-e', nested], {encoding: 'utf8', env: {...outsideRunner(), ...testReporterEnv({}), FORCE_COLOR: '1'}});
  assert.match(r.stdout, /^# tests 2$/m);
  assert.equal(suiteVerdict({code: r.status, ...testSummary(r.stdout)}).status, 'PASS');
});

test('a required suite passes only with positive executed coverage: nothing run, skipped or TODO is never a pass', () => {
  const totals = over => ({tests: 10, pass: 10, fail: 0, cancelled: 0, skipped: 0, todo: 0, ...over});
  assert.equal(suiteVerdict({code: 0, totals: totals()}).status, 'PASS');
  assert.equal(suiteVerdict({code: 0, totals: totals({tests: 0, pass: 0})}).status, 'BLOCKED');
  assert.equal(suiteVerdict({code: 0, totals: totals({pass: 9, skipped: 1})}).status, 'BLOCKED');
  assert.equal(suiteVerdict({code: 0, totals: totals({pass: 9, todo: 1})}).status, 'BLOCKED');
  assert.equal(suiteVerdict({code: 0, totals: totals({pass: 9, fail: 1})}).status, 'FAIL');
  assert.equal(suiteVerdict({code: 0, totals: totals({pass: 9, cancelled: 1})}).status, 'FAIL');
  assert.equal(suiteVerdict({code: 1, totals: totals()}).status, 'FAIL');
  assert.equal(suiteVerdict({code: 0, totals: totals({pass: 9})}).status, 'FAIL');
  assert.equal(suiteVerdict({code: 0, totals: null}).status, 'FAIL');
});

const approval = (overrides = {}, meta = {}) => ({
  jsonrpc: '2.0', id: 0, method: 'elicitation/create',
  params: {
    message: 'Allow Computer Use to use "TextEdit"?', mode: 'form', requestedSchema: {type: 'object', properties: {}},
    _meta: {
      codex_approval_kind: 'mcp_tool_call', connector_id: 'computer-use', persist: ['session', 'always'],
      tool_name: 'get_app_state', tool_params: {app: 'com.apple.TextEdit'},
      tool_params_display: [{name: 'app', display_name: 'App', value: 'TextEdit'}], ...meta,
    },
    ...overrides,
  },
});

test('the live fixture accepts the vendor\'s TextEdit approval and nothing else', () => {
  assert.equal(isTextEditApproval(approval()), true);
  // Another app, by name or by bundle identifier, or a lookalike.
  assert.equal(isTextEditApproval(approval({message: 'Allow Computer Use to use "Notes"?'}, {tool_params: {app: 'com.apple.Notes'}})), false);
  assert.equal(isTextEditApproval(approval({}, {tool_params: {app: 'com.apple.Notes'}})), false);
  assert.equal(isTextEditApproval(approval({message: 'Allow Computer Use to use "TextEdit Pro"?'})), false);
  assert.equal(isTextEditApproval(approval({}, {tool_params: {app: 'com.apple.TextEdit.evil'}})), false);
  assert.equal(isTextEditApproval(approval({}, {tool_params: {app: 'com.apple.TextEdit', extra: 1}})), false);
  assert.equal(isTextEditApproval(approval({}, {tool_params: undefined})), false);
  // A message that merely contains the right text, a request asking for input, another connector, another method.
  assert.equal(isTextEditApproval(approval({message: 'Please: Allow Computer Use to use "TextEdit"?'})), false);
  assert.equal(isTextEditApproval(approval({requestedSchema: {type: 'object', properties: {password: {type: 'string'}}}})), false);
  assert.equal(isTextEditApproval(approval({}, {connector_id: 'something-else'})), false);
  assert.equal(isTextEditApproval({...approval(), method: 'sampling/createMessage'}), false);
  // Only the pinned form shape: not URL mode, not a missing, null or non-object schema.
  assert.equal(isTextEditApproval(approval({mode: 'url', url: 'https://example.com/approve'})), false);
  assert.equal(isTextEditApproval(approval({mode: undefined})), false);
  assert.equal(isTextEditApproval(approval({requestedSchema: null})), false);
  assert.equal(isTextEditApproval(approval({requestedSchema: undefined})), false);
  assert.equal(isTextEditApproval(approval({requestedSchema: {type: 'string', properties: {}}})), false);
  assert.equal(isTextEditApproval(approval({requestedSchema: {type: 'object'}})), false);
  // Near-miss app names and bundle identifiers.
  assert.equal(isTextEditApproval(approval({message: 'Allow Computer Use to use "Textedit"?'})), false);
  assert.equal(isTextEditApproval(approval({message: 'Allow Computer Use to use "TextEdit" ?'})), false);
  assert.equal(isTextEditApproval(approval({}, {tool_params: {app: 'com.apple.textedit'}})), false);
  assert.equal(isTextEditApproval(approval({}, {tool_params: {app: 'TextEdit'}})), false);
  assert.equal(isTextEditApproval(null), false);
});

test('a tree snapshot notices added, removed and rewritten entries, and an untouched tree compares equal', async t => {
  const s = scratch();
  t.after(s.cleanup);
  mkdirSync(join(s.dir, 'a', 'b'), {recursive: true});
  writeFileSync(join(s.dir, 'a', 'b', 'file'), 'one');
  symlinkSync('b/file', join(s.dir, 'a', 'link'));
  // ext4 stamps times from a coarse clock, so an add straight after the link can leave `a`'s mtime where it was (#595).
  utimesSync(join(s.dir, 'a'), 1, 1);
  const before = snapshotTree(s.dir);
  assert.equal(diffSnapshots(before, snapshotTree(s.dir)).same, true);
  writeFileSync(join(s.dir, 'a', 'b', 'file'), 'two');
  utimesSync(join(s.dir, 'a', 'b', 'file'), 1, 1);
  writeFileSync(join(s.dir, 'a', 'new'), '');
  const diff = diffSnapshots(before, snapshotTree(s.dir));
  assert.deepEqual(diff.changed.sort(), ['a', 'a/b/file']);
  assert.deepEqual(diff.added, ['a/new']);
  assert.deepEqual(diff.removed, []);
  assert.equal(diff.same, false);
});

test('archives, runtime trees, build output, credentials, logs, sockets and pointers are never tracked or packed', () => {
  const bad = ['ChatGPT-darwin-arm64.zip', 'runtimes/x/node', 'native/x/.build/release/x', 'node_modules/x/index.js',
    'state/codex/auth.json', '.env', 'server.log', 'run/abc.sock', 'current.json'];
  assert.equal(forbiddenPaths(bad).length, bad.length);
  assert.deepEqual(forbiddenPaths(['src/runtime/install.mjs', 'runtime/releases/26.928.40906-darwin-arm64.json', 'README.md']), []);
});

test('the package must carry what runs and diagnoses, and nothing of the removed Keychain helper is required', () => {
  const complete = [...PACKAGE_REQUIRED, 'runtime/releases/26.928.40906-darwin-arm64.json'];
  assert.deepEqual(missingFromPackage(complete), []);
  assert.deepEqual(missingFromPackage(complete.filter(p => p !== 'src/secrets/store.mjs')), ['src/secrets/store.mjs']);
  assert.ok(!PACKAGE_REQUIRED.some(p => p.startsWith('native/') || p === 'scripts/build-helper.mjs'));
  assert.deepEqual(missingFromPackage(PACKAGE_REQUIRED), ['runtime/releases/<release>.json']);
});

test('credential-looking strings are recognized, ordinary text is not', () => {
  // Assembled at run time so this file does not itself hold a token-shaped string the tracked-file scan would flag.
  const join = (...parts) => parts.join('');
  assert.equal(tokenLike(join('key = sk', '-proj-', 'abcdefghijklmnopqrstuvwxyz012345')), true);
  assert.equal(tokenLike(join('-----BEGIN OPENSSH ', 'PRIVATE KEY-----')), true);
  assert.equal(tokenLike(join('token gh', 'p_', 'abcdefghijklmnopqrstuvwxyz0123456789')), true);
  assert.equal(tokenLike('capability-token-for-test; sk-short; the sky service'), false);
});

const allProbeSteps = () => PROBE_SECRETS_PHASES.flatMap(p => p.steps).map(name => ({name, status: 'PASS', detail: ''}));

test('a live phase passes only when every expected step ran and passed; a step that never ran is blocked', () => {
  const steps = allProbeSteps();
  const phase = PROBE_SECRETS_PHASES.find(p => p.name.includes('every connection closed'));
  assert.equal(inventoryCheck(phase.name, steps, phase.steps).status, 'PASS');
  assert.equal(inventoryCheck(phase.name, steps.filter(s => s.name !== 'real serve: close'), phase.steps).status, 'BLOCKED');
  assert.match(inventoryCheck(phase.name, steps.filter(s => s.name !== 'real serve: close'), phase.steps).detail, /not executed: real serve: close/);
  assert.equal(inventoryCheck('one', [{name: 'cleanup', status: 'PASS', detail: 'removed'}], ['cleanup']).detail, 'cleanup: PASS (removed)', 'a single step keeps its own detail');
  const failed = steps.map(s => s.name === 'replaced value: close' ? {...s, status: 'FAIL'} : s);
  assert.equal(inventoryCheck(phase.name, failed, phase.steps).status, 'FAIL');
});

test('a child scenario\'s own verdict keeps every failure, even of a step no phase expects, and a missing report fails', () => {
  const expected = PROBE_SECRETS_PHASES.flatMap(p => p.steps);
  assert.equal(scenarioVerdict('v', {status: 'PASS', steps: allProbeSteps()}, expected).status, 'PASS');
  const extra = {status: 'FAIL', steps: [...allProbeSteps(), {name: 'unexpected', status: 'FAIL', detail: 'boom'}]};
  const verdict = scenarioVerdict('v', extra, expected);
  assert.equal(verdict.status, 'FAIL');
  assert.match(verdict.detail, /steps no phase expects: unexpected: FAIL/);
  assert.equal(scenarioVerdict('v', {status: 'PASS', steps: [...allProbeSteps(), {name: 'x', status: 'FAIL'}]}, expected).status, 'FAIL', 'a step failure is not hidden by a PASS status');
  assert.equal(scenarioVerdict('v', null, expected).status, 'FAIL');
  assert.equal(scenarioVerdict('v', {status: 'PASS', steps: []}, expected).status, 'FAIL');
  assert.equal(scenarioVerdict('v', {status: 'BLOCKED', steps: allProbeSteps()}, expected).status, 'BLOCKED');
});

test('the trusted-root rows: a guarantee under the scoped default and an informational row for an explicit disabled, both in item 7 only', () => {
  const on = PROBE_SECRETS_PHASES.find(p => p.name.includes('sandbox scoped (default): trusted roots unwritable'));
  const off = PROBE_SECRETS_PHASES.find(p => p.name.includes('sandbox disabled (CUA_SHIM_SANDBOX=disabled)'));
  assert.ok(on && off);
  assert.doesNotMatch(on.name, /informational/);
  assert.match(off.name, /informational/);
  assert.match(off.name, /accepted/);
  for (const phase of [on, off]) {
    assert.ok(probePhasesFor(7).includes(phase));
    assert.ok(!probePhasesFor(6).includes(phase));
  }
  assert.ok(PROBE_SECRETS_PHASES.find(p => p.name.includes('every connection closed')).steps.includes('real serve (sandbox disabled): close'));
  const steps = allProbeSteps().map(s => off.steps.includes(s.name) ? {...s, status: 'INFO', detail: 'writable: src/services'} : s);
  const row = inventoryCheck(off.name, steps, off.steps);
  assert.equal(row.status, 'INFO');
  assert.match(row.detail, /INFO \(writable: src\/services\)/);
  assert.equal(inventoryCheck(off.name, steps.filter(s => !off.steps.includes(s.name)), off.steps).status, 'BLOCKED', 'an informational step that never ran is not quietly informational');
  const verdict = scenarioVerdict('v', {status: 'PASS', steps}, PROBE_SECRETS_PHASES.flatMap(p => p.steps));
  assert.equal(verdict.status, 'PASS');
  assert.doesNotMatch(verdict.detail, /not passed/);
  assert.match(verdict.detail, /informational: sandbox disabled/);
});

test('items 6 and 7 split the probe\'s phases as before: 6 the roundtrip, 7 substitution and its boundaries', () => {
  const names = item => probePhasesFor(item).map(p => p.name);
  assert.ok(names(6).some(n => n.includes('preconditions')) && names(6).some(n => n.includes('finally cleanup')));
  assert.ok(!names(6).some(n => n.includes('ordinary input')));
  assert.deepEqual(names(7).filter(n => !/trusted roots/.test(n)).map(n => n.split(':')[1].trim().split(' ')[0]), ['first', 'ordinary', 'fail']);
  assert.ok(names(6).some(n => n.includes('first substitution')) && names(6).some(n => n.includes('fail closed')));
  for (const phase of PROBE_SECRETS_PHASES) assert.ok(probePhasesFor(6).includes(phase) || probePhasesFor(7).includes(phase), phase.name);
});

test('per-connection approval is observed by behaviour: A asks on its first bind and not its second, B asks again', () => {
  const bind = (asked = 1, over = {}) => ({asked, accepted: asked, error: false, ...over});
  const conn = (name, binds, over = {}) => ({name, bound: true, binds, declined: 0, ...over});
  const both = ({a = [bind(), bind(0)], b = [bind()], aOver = {}, bOver = {}} = {}) => [conn('connection A', a, aOver), conn('connection B', b, bOver)];
  for (const engine of ['vendor', 'cua']) assert.equal(approvalObservation(both(), {engine}).status, 'PASS', engine);
  assert.match(approvalObservation(both()).detail, /connection A: 2 binds, asked 1, 0/);
  // Not every connection ran, or bound the fixture's document: not observed.
  assert.equal(approvalObservation([conn('connection A', [bind(), bind(0)])]).status, 'BLOCKED');
  assert.equal(approvalObservation(both({bOver: {bound: false}})).status, 'BLOCKED');
  assert.equal(approvalObservation(both({a: [bind()]})).status, 'BLOCKED', 'A\'s second bind never ran');
  assert.equal(approvalObservation(undefined).status, 'BLOCKED');
  // The memory failed: a second bind in the same connection asked, or a new connection did not ask again.
  assert.equal(approvalObservation(both({a: [bind(), bind(1)]})).status, 'FAIL');
  assert.equal(approvalObservation(both({b: [bind(0)]}), {engine: 'cua'}).status, 'FAIL', 'nothing persists beyond a connection on cua\'s engine');
  assert.equal(approvalObservation(both({b: [bind(0)]}), {engine: 'vendor'}).status, 'BLOCKED', 'the vendor may hold TextEdit on its own always-allow list');
  assert.equal(approvalObservation(both({a: [bind(2), bind(0)]})).status, 'FAIL', 'a first bind asked twice');
  assert.equal(approvalObservation(both({a: [bind(1, {accepted: 0}), bind(0)]})).status, 'FAIL');
  assert.equal(approvalObservation(both({aOver: {declined: 1}})).status, 'FAIL', 'an approval outside a bind, or another request, was declined');
  assert.equal(approvalObservation(both({b: [bind(1, {error: true})]})).status, 'FAIL');
});

test('doctor health for acceptance: the remote-control rows are reported but never gate it; every other failure does (#56)', async t => {
  // The agent rows doctor really produces on an enrolled Mac with no launchd agent, whose screen is locked (temp homes,
  // a fake launchd domain and an injected console: nothing real is read).
  const s = scratch();
  t.after(s.cleanup);
  const home = join(s.dir, 'home');
  const userHome = join(s.dir, 'user');
  mkdirSync(userHome);
  enrollDevice({home});
  const agent = await agentChecks({home, env: {}, host: {platform: 'darwin', arch: 'arm64'}, launchd: {userHome, uid: UID, launchctl: fakeLaunchctl().run, settleMs: 1},
    checkConsole: async () => ({onConsole: true, locked: true})});
  assert.equal(agent.find(c => c.name === 'agent.console').status, 'fail', 'the fixture reproduces the locked console');
  const runtime = ['platform', 'runtime.installed', 'runtime.files', 'sandbox', 'helper.live', 'secrets.store'].map(name => ({name, status: name === 'helper.live' ? 'blocked' : 'pass', detail: ''}));
  const report = (rows, ok = !rows.some(c => c.status === 'fail')) => ({ok, checks: rows});

  const locked = doctorHealth({code: 1, doctor: report([...runtime, ...agent])});
  assert.equal(locked.healthy, true, locked.detail);
  assert.match(locked.detail, /^exit 1; ok false; informational, not gating: .*agent\.console fail/);
  assert.doesNotMatch(locked.detail, /failing:/);

  const plain = doctorHealth({code: 0, doctor: report(runtime)});
  assert.deepEqual(plain, {healthy: true, detail: 'exit 0; ok true; informational, not gating: secrets.store pass'}, 'only the store row is informational when no agent row applies');

  const broken = runtime.map(c => (c.name === 'runtime.files' ? {...c, status: 'fail'} : c));
  const both = doctorHealth({code: 1, doctor: report([...broken, ...agent])});
  assert.equal(both.healthy, false);
  assert.match(both.detail, /failing: runtime\.files;/);

  assert.equal(doctorHealth({code: 0, doctor: report([...runtime, ...agent], true)}).healthy, false, 'ok that contradicts its rows');
  assert.equal(doctorHealth({code: 0, doctor: report([...runtime, ...agent])}).healthy, false, 'an exit code that contradicts ok');
  assert.equal(doctorHealth({code: 1, doctor: report(runtime)}).healthy, false, 'nonzero exit from a healthy report');
  assert.deepEqual(doctorHealth({code: 1, doctor: null}), {healthy: false, detail: 'exit 1; no report'});
});

test('the account\'s own secret store is informational by default: a failing secrets.store row never gates runtime health', () => {
  const rows = [{name: 'runtime.files', status: 'pass', detail: ''}, {name: 'secrets.store', status: 'fail', detail: ''}];
  assert.deepEqual(doctorHealth({code: 1, doctor: {ok: false, checks: rows}}),
    {healthy: true, detail: 'exit 1; ok false; informational, not gating: secrets.store fail'});
  assert.equal(doctorHealth({code: 0, doctor: {ok: true, checks: rows}}).healthy, false, 'ok that contradicts its rows');
  // So is the project tier of the directory the runner was started in (#99).
  const tiered = [...rows, {name: 'secrets.project', status: 'fail', detail: ''}];
  assert.deepEqual(doctorHealth({code: 1, doctor: {ok: false, checks: tiered}}),
    {healthy: true, detail: 'exit 1; ok false; informational, not gating: secrets.store fail, secrets.project fail'});
});

test('a caller may make more doctor rows informational: reported, never gating, and the report must still agree with itself', () => {
  const rows = [{name: 'runtime.files', status: 'pass', detail: ''}, {name: 'helper.live', status: 'fail', detail: ''}];
  const helper = row => row.name === 'helper.live';
  assert.equal(doctorHealth({code: 1, doctor: {ok: false, checks: rows}}).healthy, false);
  assert.deepEqual(doctorHealth({code: 1, doctor: {ok: false, checks: rows}, informational: helper}),
    {healthy: true, detail: 'exit 1; ok false; informational, not gating: helper.live fail'});
  assert.equal(doctorHealth({code: 0, doctor: {ok: true, checks: rows}, informational: helper}).healthy, false, 'ok that contradicts its rows');
});

// #115 M1: an unreadable store refuses the confined launch, so probe-secrets records `store unreadable: the launch is
// refused` in place of that connection's substitution failures and close. The steps here are made by the functions
// probe-secrets records them with (scripts/probe/fail-closed.mjs), from a passing observation, and probe-secrets' own
// source is checked to record through them.
test('the fail-closed phase passes on the steps probe-secrets now records, and stays BLOCKED on the old inventory alone', async () => {
  const {SECRETS_OFF, STORE_UNREADABLE, closeStep, failClosedSteps, refusedLaunchResult} = await import('../scripts/probe/fail-closed.mjs');
  const {closeSecretSession} = await import('../scripts/probe/secrets-session.mjs');
  const source = readFileSync(new URL('../scripts/probe-secrets.mjs', import.meta.url), 'utf8');
  for (const call of ['record(failClosedStep(tag, method)', 'refusedLaunchResult(tag, {', 'failClosedConnection(SECRETS_OFF,', 'refusedConnection(STORE_UNREADABLE,'])
    assert.ok(source.includes(call), `probe-secrets records through ${call}`);
  const phase = PROBE_SECRETS_PHASES.find(p => p.name.startsWith('live: fail closed before any input'));
  assert.deepEqual(phase.items, [6, 7]);
  const refused = refusedLaunchResult(STORE_UNREADABLE, {answered: false, exit: {code: 1}, stderr: 'cua: the secret store (secret store /h/s) could not be read (EACCES), ... [sandbox_state_invalid]\n',
    delivered: 0, expected: 'sandbox_state_invalid', names: ['the secret store', '/h/s']});
  assert.equal(refused.status, 'PASS', refused.detail);
  const substitutions = failClosedSteps(SECRETS_OFF).filter(name => name !== closeStep(SECRETS_OFF))
    .map(name => ({name, status: 'PASS', detail: ''}));
  const closed = await closeSecretSession({close: async () => ({code: 0})}, closeStep(SECRETS_OFF));
  const emitted = [...substitutions, closed, refused];
  assert.equal(inventoryCheck(phase.name, emitted, phase.steps).status, 'PASS');
  const forced = await closeSecretSession({close: async () => ({code: 0, forced: true})}, closeStep(SECRETS_OFF));
  assert.equal(inventoryCheck(phase.name, [...substitutions, forced, refused], phase.steps).status, 'FAIL');
  // The pre-M1 steps for the unreadable store no longer satisfy the phase.
  const old = [...failClosedSteps(SECRETS_OFF), ...failClosedSteps(STORE_UNREADABLE)].map(name => ({name, status: 'PASS', detail: ''}));
  assert.equal(inventoryCheck(phase.name, old, phase.steps).status, 'BLOCKED');
  // A launch that was not refused as declared fails the phase.
  const answered = refusedLaunchResult(STORE_UNREADABLE, {answered: true, exit: {code: 0}, stderr: '', delivered: 0, expected: 'sandbox_state_invalid', names: []});
  assert.equal(inventoryCheck(phase.name, [...emitted.slice(0, -1), answered], phase.steps).status, 'FAIL');
});

test('tracked-file rules (#157): the home rule spares only the declared mini-layout files; tokens are never spared', () => {
  const home = '/Users/someone';
  assert.deepEqual(personalText('test/secrets-project.test.mjs', "projectSlug('/Users/someone/x')", home), {home: true, token: false});
  assert.deepEqual(personalText('test/secrets-project.test.mjs', "projectSlug('/Users/example/x')", home), {home: false, token: false});
  for (const path of MINI_LAYOUT_FILES) assert.equal(personalText(path, '/Users/someone/actions-runner-maws', home).home, false, path);
  assert.equal(personalText('scripts/mini-rules.mjs', ['x = sk', '-proj-', 'abcdefghijklmnopqrstuvwxyz012345'].join(''), home).token, true);
});

test('research-tree references: code lines count, citations in comments do not', () => {
  const tree = ['codex', 'app', 'src'].join('-');  // assembled: this file is itself in the scan
  const text = [`// see ~/${tree}/readable/x`, ` * in /Users/x/${tree}/y`, `# ${tree}`, `const dir = '/Users/x/${tree}';`, `read(p); // ${tree} cited`, `run('${tree}') // here`].join('\n');
  assert.deepEqual(researchTreeLines(text, tree), [4, 6]);
});

test('the prompting Accessibility skip is accepted off hosted runners, never where its test should run', () => {
  // services-engine-real.test.mjs deliberately avoids prompting on an owner's console, including the self-hosted mini.
  const reason = 'calls the prompting Accessibility request: GitHub-hosted runners only (RUNNER_ENVIRONMENT=github-hosted)';
  const tally = skipReasons(`ok 1 - safe coverage\nok 2 - untrusted engine # SKIP ${reason}\n`);
  const totals = {tests: 2, pass: 1, fail: 0, cancelled: 0, skipped: 1, todo: 0};
  for (const env of [{}, {GITHUB_ACTIONS: 'true'}, {GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted'}]) {
    const skips = judgeSkips(tally, {env, platform: 'darwin'});
    assert.deepEqual(skips, {accepted: [{reason, count: 1}], acceptedSuites: [], other: []});
    assert.deepEqual(suiteVerdict({code: 0, totals, skips}), {
      status: 'PASS', reason: `1/2 passed; declared skips not applicable on this host: 1 × "${reason}"`,
    });
    assert.equal(suiteVerdict({code: 0, totals: {...totals, tests: 1, pass: 0}, skips}).status, 'BLOCKED', 'a declared skip alone is not executed coverage');
  }
  const hosted = judgeSkips(tally, {env: {GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin'});
  assert.deepEqual(hosted, {accepted: [], acceptedSuites: [], other: [{reason, count: 1}]});
  assert.equal(suiteVerdict({code: 0, totals, skips: hosted}).status, 'BLOCKED');
  for (const unknownReason of [reason + ' changed', 'this runner grants the engine Accessibility, so the untrusted path cannot be reached here']) {
    const skips = judgeSkips(skipReasons(`ok 1 - untrusted engine # SKIP ${unknownReason}`), {env: {}, platform: 'darwin'});
    assert.equal(suiteVerdict({code: 0, totals, skips}).status, 'BLOCKED', 'no broader Accessibility exemption');
  }
});

// D's attempt 2 (46329433396), ruling 1316 (1): every skip npm test showed on the hosted macOS runner, declared by its
// exact reason where it cannot run on macOS, each gated by what keeps it from running there.
const oneSkip = (reason, opts) => suiteVerdict({code: 0, totals: {tests: 2, pass: 1, fail: 0, cancelled: 0, skipped: 1, todo: 0},
  skips: judgeSkips(skipReasons(`ok 1 - a\nok 2 - b # SKIP ${reason}\n`), opts)}).status;
const LINUX_ONLY = DECLARED_SKIPS.filter(d => d.onlyOn === 'linux' && d.kind === undefined).map(d => d.reason);
test('Linux-only skips are declared on every other host, by their exact reason, each naming its own prerequisite; on Linux each is missing coverage', () => {
  for (const reason of LINUX_ONLY) {
    assert.equal(oneSkip(reason, {env: {}, platform: 'darwin'}), 'PASS', reason);
    assert.equal(oneSkip(reason, {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin'}), 'PASS', reason);
    assert.equal(oneSkip(reason, {env: {}, platform: 'linux'}), 'BLOCKED', reason);
  }
  // No bare platform word a runnable test could borrow (the review of 3a6d41f5c..acd00f8a8: wrap71's scripted reads hid
  // behind "Linux only"), and no two declarations alike.
  for (const generic of ['Linux only', 'Linux only: /proc', 'no /proc here', 'reads /proc', 'Linux only (/proc)', 'Linux only (/proc, the subreaper)'])
    assert.equal(LINUX_ONLY.includes(generic), false, generic);
  assert.equal(new Set(DECLARED_SKIPS.map(d => d.reason)).size, DECLARED_SKIPS.length);
  for (const near of ['Linux only: the fixture scope reads the real /proc.', 'linux only', 'the real installers run here', '']) assert.equal(oneSkip(near, {env: {}, platform: 'darwin'}), 'BLOCKED', JSON.stringify(near));
});

test('a skip for a missing tool is declared only while the shared lookup misses a tool it needs; with every tool there it is missing coverage', () => {
  const calls = [];
  const lookup = (...present) => ({missingTools: (tools, env) => { calls.push([tools, env.PATH]); return tools.filter(t => !present.includes(t)); }, HOST_CHECKS: {}});
  const ffmpeg = 'needs ffmpeg and ffprobe on PATH';
  assert.equal(oneSkip(ffmpeg, {env: {PATH: '/a'}, platform: 'darwin', tools: lookup()}), 'PASS');
  assert.equal(oneSkip(ffmpeg, {env: {PATH: '/a'}, platform: 'darwin', tools: lookup('ffmpeg')}), 'PASS', 'ffprobe missing: the test needs both');
  assert.equal(oneSkip(ffmpeg, {env: {PATH: '/a'}, platform: 'darwin', tools: lookup('ffmpeg', 'ffprobe')}), 'BLOCKED');
  assert.deepEqual(calls.at(-1), [['ffmpeg', 'ffprobe'], '/a'], 'looked up with the suite\'s environment');
  const bus = 'needs dbus-daemon, busctl, dbus-send and dbus-monitor on PATH (ci-kit\'s harness-dbus gate runs these on Linux, where they are required)';
  assert.equal(oneSkip(bus, {env: {}, platform: 'darwin', tools: lookup('dbus-daemon', 'dbus-send', 'dbus-monitor')}), 'PASS', 'no busctl (systemd\'s)');
  assert.equal(oneSkip(bus, {env: {}, platform: 'linux', tools: lookup('dbus-daemon', 'busctl', 'dbus-send', 'dbus-monitor')}), 'BLOCKED');
  for (const pair of ['needs dbus-daemon and busctl on PATH for a real session bus', 'needs dbus-daemon and busctl on PATH (ci-kit\'s harness-dbus gate runs this on Linux, where it is required)']) {
    assert.equal(oneSkip(pair, {env: {}, platform: 'darwin', tools: lookup('dbus-daemon')}), 'PASS', pair);
    assert.equal(oneSkip(pair, {env: {}, platform: 'linux', tools: lookup('dbus-daemon', 'busctl')}), 'BLOCKED', pair);
  }
  // The real lookup is `command -v`: a shell builtin's name is found, a made-up tool is not.
  assert.deepEqual(missingTools(['sh', 'cua-no-such-tool-1316']), ['cua-no-such-tool-1316']);
});

test('a skip whose test makes a host check is declared only while the same check fails here, with the suite\'s environment', () => {
  const proof = 'needs bash 4.4 or later and timeout on PATH';
  const seen = [];
  const check = ok => ({missingTools: () => [], HOST_CHECKS: {proofShell: env => { seen.push(env.PATH); return ok; }}});
  assert.equal(oneSkip(proof, {env: {PATH: '/bin:/usr/bin'}, platform: 'darwin', tools: check(false)}), 'PASS', 'macOS\'s bash 3.2 first on PATH');
  assert.deepEqual(seen, ['/bin:/usr/bin']);
  assert.equal(oneSkip(proof, {env: {PATH: '/opt/homebrew/bin:/usr/bin'}, platform: 'darwin', tools: check(true)}), 'BLOCKED', 'a bash 5 and a timeout here: missing coverage');
  assert.equal(HOST_CHECKS.proofShell, proofShellUsable, 'the test\'s own check');
  // The real check: macOS's own bash 3.2 refuses the empty array under set -u.
  if (process.platform === 'darwin') {
    assert.equal(proofShellUsable({PATH: '/bin:/usr/bin'}), false);
    assert.equal(oneSkip(proof, {env: {PATH: '/bin:/usr/bin'}, platform: 'darwin'}), 'PASS');
  }
});

test('the untrusted engine\'s skip is declared only on a GitHub-hosted macOS runner, whose grants make that path unreachable; anywhere else it is missing coverage', () => {
  const granted = 'this runner grants the engine Accessibility, so the untrusted path cannot be reached here';
  assert.equal(oneSkip(granted, {env: {RUNNER_ENVIRONMENT: 'github-hosted'}, platform: 'darwin'}), 'PASS');
  for (const [env, platform] of [[{}, 'darwin'], [{RUNNER_ENVIRONMENT: 'self-hosted'}, 'darwin'], [{RUNNER_ENVIRONMENT: 'github-hosted'}, 'linux']])
    assert.equal(oneSkip(granted, {env, platform}), 'BLOCKED', `${JSON.stringify(env)} ${platform}`);
});

// A skipped describe is reported, but node:test counts only tests among the skipped (Node 22 and 26 alike): the review
// of 3a6d41f5c..acd00f8a8 saw declared skipped suites read BLOCKED.
test('skipped suites under the acceptance reporter: each needs a declaration, none counts against the skipped tests, an undeclared one blocks', t => {
  const {dir, cleanup} = scratch('cua-suites-');
  t.after(cleanup);
  const fixture = join(dir, 'suites.test.mjs');
  writeFileSync(fixture, [
    "import {describe, it, test} from 'node:test';",
    "test('runs', () => {});",
    "test('a skipped test', {skip: process.env.TEST_REASON}, () => {});",
    "describe('a wrapper', {skip: 'declared suite reason'}, () => { it('one', () => {}); it('two', () => {}); });",
    "describe('outer', () => { describe('inner', {skip: process.env.SUITE_REASON}, () => { it('x', () => {}); }); });",
  ].join('\n'));
  const declared = [{reason: 'declared test reason', onlyOn: 'linux'}, {reason: 'declared suite reason', kind: 'suite', onlyOn: 'linux'}, {reason: 'declared inner reason', kind: 'suite', onlyOn: 'linux'}];
  const verdict = (innerReason, testReason = 'declared test reason') => {
    const r = spawnSync(process.execPath, ['--test', `--test-reporter=${SUITE_REPORTER}`, fixture], {encoding: 'utf8', cwd: dir, env: {...outsideRunner(), SUITE_REASON: innerReason, TEST_REASON: testReason}});
    const summary = testSummary(r.stdout);
    const skips = judgeSkips(skipReasons(r.stdout), {suites: skipReasons(r.stdout, {suites: true}), env: {}, platform: 'darwin', declared});
    return {totals: summary.totals, skips, ...suiteVerdict({code: r.status, ...summary, skips})};
  };
  const ok = verdict('declared inner reason');
  assert.equal(ok.totals.skipped, 1, 'node:test counts the skipped test alone');
  assert.deepEqual(ok.skips.acceptedSuites, [{reason: 'declared suite reason', count: 1}, {reason: 'declared inner reason', count: 1}]);
  assert.equal(ok.status, 'PASS', ok.reason);
  assert.match(ok.reason, /declared skipped suites: 1 × "declared suite reason"; 1 × "declared inner reason"/);
  const bad = verdict('an undeclared suite reason');
  assert.equal(bad.status, 'BLOCKED');
  assert.match(bad.reason, /not declared: 1 × "an undeclared suite reason" \(a suite\)/);
  // A declaration excuses its own kind alone (review round 2): a test borrowing a suite's reason, or a suite a test's,
  // is not declared.
  const testBorrows = verdict('declared inner reason', 'declared suite reason');
  assert.equal(testBorrows.status, 'BLOCKED');
  assert.match(testBorrows.reason, /not declared: 1 × "declared suite reason"(?! \(a suite\))/);
  const suiteBorrows = verdict('declared test reason');
  assert.equal(suiteBorrows.status, 'BLOCKED');
  assert.match(suiteBorrows.reason, /not declared: 1 × "declared test reason" \(a suite\)/);
  assert.deepEqual(DECLARED_SKIPS.filter(d => d.kind === 'suite').map(d => d.reason).length, 3, 'the three wrap71 subreaper groups');
  assert.ok(DECLARED_SKIPS.every(d => d.kind === undefined || d.kind === 'suite'));
  // With no test skipped at all, an undeclared suite still blocks.
  const onlySuite = judgeSkips(new Map(), {suites: new Map([['nothing declares this', 1]]), env: {}, platform: 'darwin', declared});
  assert.equal(suiteVerdict({code: 0, totals: {tests: 1, pass: 1, fail: 0, cancelled: 0, skipped: 0, todo: 0}, skips: onlySuite}).status, 'BLOCKED');
});

test('declared skips (#157): exact reasons, only while their gate is absent, listed with counts; any other skip blocks', () => {
  const tap = [
    'ok 1 - a', 'ok 2 - vendor differential: x # SKIP set CUA_VENDOR_CUA to the readable @oai/cua directory to compare with the vendor facade',
    '    ok 1 - nested # SKIP set CUA_VENDOR_CUA to the readable @oai/cua directory to compare with the vendor facade',
    'ok 3 - linux thing # SKIP non-UTF-8 file names exist only on Linux (APFS refuses them with EILSEQ)',
  ].join('\n');
  const tally = skipReasons(tap);
  assert.deepEqual([...tally.values()], [2, 1]);
  const totals = {tests: 5, pass: 2, fail: 0, cancelled: 0, skipped: 3, todo: 0};
  const onMac = judgeSkips(tally, {env: {}, platform: 'darwin'});
  assert.equal(onMac.other.length, 0);
  const verdict = suiteVerdict({code: 0, totals, skips: onMac});
  assert.equal(verdict.status, 'PASS');
  assert.match(verdict.reason, /2 × "set CUA_VENDOR_CUA[^"]*"; 1 × "non-UTF-8/);
  // The research tree present (its path exists): the differential should have run, so its skip blocks.
  const treePresent = judgeSkips(tally, {env: {CUA_VENDOR_CUA: '/tree'}, platform: 'darwin', exists: path => path === '/tree'});
  assert.equal(suiteVerdict({code: 0, totals, skips: treePresent}).status, 'BLOCKED');
  // Named but missing: still absent.
  assert.equal(judgeSkips(tally, {env: {CUA_VENDOR_CUA: '/nowhere'}, platform: 'darwin', exists: () => false}).other.length, 0);
  // On the platform a platform-only skip names, it blocks.
  assert.equal(suiteVerdict({code: 0, totals, skips: judgeSkips(tally, {env: {}, platform: 'linux'})}).status, 'BLOCKED');
  // An undeclared reason, a skip count the reasons do not account for, or a TODO blocks.
  const other = skipReasons('ok 1 - a # SKIP the own kernel needs Node 24 or later; set CUA_NODE (repl_host_node)');
  const blocked = suiteVerdict({code: 0, totals: {...totals, skipped: 1, pass: 4}, skips: judgeSkips(other, {env: {}})});
  assert.equal(blocked.status, 'BLOCKED');
  assert.match(blocked.reason, /not declared: 1 × "the own kernel needs Node 24/);
  assert.equal(suiteVerdict({code: 0, totals: {...totals, skipped: 4, pass: 1}, skips: onMac}).status, 'BLOCKED');
  assert.equal(suiteVerdict({code: 0, totals: {...totals, todo: 1, pass: 1}, skips: onMac}).status, 'BLOCKED');
  assert.ok(DECLARED_SKIPS.every(d => [d.researchTree, d.onlyOn, d.dependency, d.onlyRunnerEnvironment, d.toolsAbsent, d.hostLacks, d.unreachableOn].filter(Boolean).length === 1));
  // A package-gated skip: accepted only in a checkout without that package.
  const ws = skipReasons('ok 1 - relay # SKIP needs the ws package: run npm ci');
  const wsTotals = {tests: 2, pass: 1, fail: 0, cancelled: 0, skipped: 1, todo: 0};
  assert.equal(suiteVerdict({code: 0, totals: wsTotals, skips: judgeSkips(ws, {env: {}, root: '/clone', exists: () => false})}).status, 'PASS');
  assert.equal(suiteVerdict({code: 0, totals: wsTotals, skips: judgeSkips(ws, {env: {}, root: '/repo', exists: path => path === '/repo/node_modules/ws/package.json'})}).status, 'BLOCKED');
  assert.equal(suiteVerdict({code: 0, totals: wsTotals, skips: judgeSkips(ws, {env: {}})}).status, 'BLOCKED');
});
