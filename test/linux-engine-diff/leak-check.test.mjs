// The suite's cleanup check (#171 M4, task 45; suite-check.mjs): a process the suite started that still runs naming a
// run's scratch directory or profile, or a scratch directory it left, fails the suite. Its own proof: a nested suite whose
// one test leaves a stand-in, or a directory, behind fails, naming it, and ends or removes it; one that leaves nothing
// passes. The check is a wrapper that runs `node --test` and then looks at what remains (task 45's review: the global
// setup it replaced needed Node 24's --test-global-setup, where package.json declares ^22.14 and >=23.7), so the nested
// suites run it as `npm run test:linux-engine-diff` does. Display-free: the stand-ins are node processes that only
// wait, each ended by this test whatever happens.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { missingTools } from '../../scripts/accept/host-tools.mjs';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';

import { SUITE_MARK, findLeaks, leftDirectories, listProcesses, scratchPrefixes } from './suite-check.mjs';
import { SUITE_ROOT_PREFIX } from './test-root.mjs';

const HAS_PROC = existsSync('/proc/self/cmdline');
const CHECK = join(import.meta.dirname, 'suite-check.mjs');
const REPO = join(import.meta.dirname, '..', '..');
const FIXTURE = join(import.meta.dirname, 'leak-fixture', 'leaks.mjs');
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return (readFileSync(`/proc/${pid}/cmdline`, 'utf8') ?? '').length > 0;
  } catch {
    return false;
  }
};

test("a leak is a process naming the suite's directory, or one of the suite's naming a run's scratch or profile", () => {
  assert.ok(scratchPrefixes('/tmp').includes('/tmp/cua171-'));
  const suiteDir = '/tmp/cua171-s-abc';
  const processes = [
    { pid: 10, argv: ['node', '-e', 'x', '--user-data-dir=/tmp/cua171-s-abc/cua171-chrome-scratch-1/chrome-profile'], marked: false, linux: true },
    { pid: 11, argv: ['google-chrome', '--user-data-dir=/tmp/cua171-diff-run-x/chrome-profile'], marked: true, linux: true },
    // another checkout's live run: its scratch, not carrying the suite's mark
    { pid: 12, argv: ['google-chrome', '--user-data-dir=/tmp/cua171-diff-live-y/chrome-profile'], marked: false, linux: true },
    { pid: 13, argv: ['node', 'something-else'], marked: true, linux: true },
    // an exited child not yet reaped
    { pid: 14, argv: [], marked: true, linux: true },
    // this process
    { pid: process.pid, argv: ['node', '/tmp/cua171-s-abc/x'], marked: true, linux: true },
    // where no environment can be read (off Linux), only the suite's own directory counts
    { pid: 15, argv: ['node /tmp/cua171-diff-z/x'], marked: null, linux: false },
    { pid: 16, argv: ['node /tmp/cua171-s-abc/cua171-diff-z/x'], marked: null, linux: false },
  ];
  assert.deepEqual(findLeaks({ processes, suiteDir, prefixes: scratchPrefixes('/tmp') }).map((p) => p.pid), [10, 11, 16]);
});

test('a live stand-in of the suite is seen with its pid and command line', { skip: !HAS_PROC && 'Linux only: the suite\'s mark is read from /proc/<pid>/environ' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cua171-leakcheck-'));
  const mark = `${SUITE_MARK}=leakcheck${process.pid}`;
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', join(dir, 'profile')], { stdio: 'ignore', env: { ...process.env, [SUITE_MARK]: mark.split('=')[1] } });
  try {
    for (let i = 0; i < 100 && !alive(child.pid); i++) await new Promise((r) => setTimeout(r, 10));
    const leaks = findLeaks({ processes: listProcesses(mark) });
    const found = leaks.find((p) => p.pid === child.pid);
    assert.ok(found, 'the stand-in is a leak');
    assert.ok(found.argv.includes(join(dir, 'profile')));
    // the same process, unmarked, is another's
    assert.equal(findLeaks({ processes: listProcesses(`${SUITE_MARK}=another`) }).some((p) => p.pid === child.pid), false);
    assert.deepEqual(leftDirectories(join(dir, 'none')), []);
  } finally {
    child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});

/** The environment of a nested suite of the fixture alone (`extra`: the fixture's other variables, leak-fixture/leaks.mjs). */
function nestedEnv(leak, pidFile, extra = {}) {
  const env = { ...process.env, LEAK: leak, LEAK_PID: pidFile, ...extra };
  // a child `node --test` must not see this runner's context, or it reports to this runner instead
  delete env.NODE_TEST_CONTEXT;
  delete env[SUITE_MARK];
  return env;
}

/** A nested suite of the fixture alone, run through the suite's cleanup check as npm runs the harness suite: `{status, stderr}`. */
function nestedSuite(leak, pidFile, extra) {
  return spawnSync(process.execPath, [CHECK, FIXTURE], { env: nestedEnv(leak, pidFile, extra), encoding: 'utf8', timeout: 60000 });
}

/** The same, started and left running: its end, `{status, stderr}`. */
function startedSuite(leak, extra) {
  const child = spawn(process.execPath, [CHECK, FIXTURE], { env: nestedEnv(leak, '/nonexistent', extra), stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));
  const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
  return new Promise((resolve) => child.once('exit', (code) => (clearTimeout(timer), resolve({ status: code, stderr }))));
}

/** What a nested suite's fixture wrote to `file`, once it holds something (at most 30 s). */
async function written(file) {
  const read = () => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  for (let i = 0; i < 600 && read() === ''; i++) await new Promise((r) => setTimeout(r, 50));
  const text = read();
  assert.notEqual(text, '', `the nested suite wrote ${file}`);
  return text;
}

test('a suite that leaves a stand-in behind fails, naming its pid and command line, and the stand-in is ended', { skip: !HAS_PROC && 'Linux only: the suite\'s mark is read from /proc/<pid>/environ' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cua171-leakcheck-nested-'));
  const pidFile = join(dir, 'pid');
  let pid = null;
  try {
    const run = nestedSuite('process', pidFile);
    pid = Number(readFileSync(pidFile, 'utf8'));
    assert.equal(run.status, 1, `the suite fails: ${run.stderr}`);
    assert.match(run.stderr, new RegExp(`cua171 SUITE LEAK: .*\\n  process ${pid}: .*setInterval.*--user-data-dir=\\S*/cua171-s-\\w+/cua171-leak-fixture-\\w+/chrome-profile`));
    assert.equal(alive(pid), false, 'and the stand-in is ended');
  } finally {
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});

// The run's org.a11y.Bus stand-in (a11y-stub.mjs, task 48) ends with its bus; one that outlives it (here held stopped, so
// it cannot see the bus end) is a process of the run's left behind, which the check names and ends. It needs a
// dbus-daemon: skipped where there is none, except under CUA171_DBUS_TESTS=required (ci-kit's harness-dbus gate).
const DBUS_TOOLS = missingTools(['dbus-daemon', 'busctl']);
const onBus = { skip: (!HAS_PROC && 'Linux only: the suite\'s mark is read from /proc/<pid>/environ') || (DBUS_TOOLS.length > 0 && process.env.CUA171_DBUS_TESTS !== 'required' && 'needs dbus-daemon and busctl on PATH (ci-kit\'s harness-dbus gate runs this on Linux, where it is required)') };

test("a suite that leaves the run's org.a11y.Bus stand-in behind its bus fails, naming it, and the stand-in is ended", onBus, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cua171-leakcheck-stub-'));
  const pidFile = join(dir, 'pid');
  let pid = null;
  try {
    const run = nestedSuite('a11y-stub', pidFile);
    pid = Number(readFileSync(pidFile, 'utf8'));
    assert.equal(run.status, 1, `the suite fails: ${run.stderr}`);
    assert.match(run.stderr, new RegExp(`cua171 SUITE LEAK: .*\\n  process ${pid}: \\S+ \\S+/scripts/linux-engine-diff/a11y-stub\\.mjs --bus unix:path=\\S*/cua171-s-\\w+/cua171-leak-fixture-\\w+/bus/`));
    assert.equal(alive(pid), false, 'and the stand-in is ended');
  } finally {
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a suite that leaves a scratch directory behind fails, naming it, and the directory is removed', () => {
  const run = nestedSuite('directory', '/nonexistent');
  assert.equal(run.status, 1, `the suite fails: ${run.stderr}`);
  const [, left] = run.stderr.match(/\n {2}directory (\S+\/cua171-leak-fixture-\w+)/) ?? [];
  assert.ok(left, run.stderr);
  assert.equal(existsSync(left), false, 'and the directory is removed');
});

/** A nested suite's own root, as its fixture wrote it: a suite's test root (test-root.mjs), and gone once the suite ended. */
function assertRootGone(root) {
  assert.equal(dirname(root), '/tmp');
  assert.ok(basename(root).startsWith(SUITE_ROOT_PREFIX), root);
  assert.equal(existsSync(root), false, `the suite's own directory ${root} is gone`);
}

test('a suite that leaves nothing behind passes, and its own directory is gone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cua171-leakcheck-none-'));
  try {
    const run = nestedSuite('none', '/nonexistent', { LEAK_ROOT: join(dir, 'root') });
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stderr, /SUITE LEAK/);
    assertRootGone(readFileSync(join(dir, 'root'), 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a suite that leaves nothing behind passes while another suite starts and ends beside it, and its own directory is gone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cua171-leakcheck-beside-'));
  const file = (name) => join(dir, name);
  try {
    // its own root, not an inventory of /tmp's: another suite's comes and goes there meanwhile
    const first = startedSuite('none', { LEAK_ROOT: file('first-root'), LEAK_HOLD: file('first-go') });
    const firstRoot = await written(file('first-root'));
    // the second starts once the first runs, and is still running when the first ends
    const second = startedSuite('none', { LEAK_ROOT: file('second-root'), LEAK_HOLD: file('second-go') });
    const secondRoot = await written(file('second-root'));
    writeFileSync(file('first-go'), '');
    const run = await first;
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stderr, /SUITE LEAK/);
    assertRootGone(firstRoot);
    assert.equal(existsSync(secondRoot), true, 'the second suite still runs');
    writeFileSync(file('second-go'), '');
    const other = await second;
    assert.equal(other.status, 0, other.stderr);
    assertRootGone(secondRoot);
  } finally {
    for (const go of ['first-go', 'second-go']) writeFileSync(file(go), '');
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a suite whose tests fail fails the check too, whatever it left", () => {
  const run = nestedSuite('fail', '/nonexistent');
  assert.equal(run.status, 1, run.stderr);
  assert.doesNotMatch(run.stderr, /SUITE LEAK/);
});

// The design session's ruling (task 47, B3): the cleanup check gates CI. One of ci-kit's test shards runs the harness
// suite through it, after its share of `npm test`, whose plain `node --test "<pattern>"` form repl-parity's coverage
// check and the shards (scripts/test-shard.mjs) read.
test("a ci-kit test shard runs the harness suite through its cleanup check, and npm test keeps the form coverage.mjs reads", () => {
  const config = readFileSync(join(REPO, '.github', 'ci-kit.yml'), 'utf8');
  const gates = [...config.matchAll(/^ {2}- name: (test-\d+)\n((?: {4}.*\n)+)/gm)];
  const withHarness = gates.filter(([, , body]) => /^ {4}run: node scripts\/test-shard\.mjs \d+\/\d+ && npm run test:linux-engine-diff$/m.test(body));
  assert.equal(withHarness.length, 1, `the test shards: ${gates.map(([, name]) => name).join(', ')}`);
  const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
  // scripts/test-shard.mjs's reading of npm test, which coverage.mjs takes from it
  assert.match(pkg.scripts.test, /^node --test ["']?([^"'\s]+)["']?$/);
});

// The declared Node range (package.json `engines`) is what every test npm runs must work on: no flag of a later Node in
// the scripts that run the suites, or in a command line a test starts.
test("no test npm runs needs a flag the declared Node range lacks: the cleanup check is a wrapper, not Node 24's global setup", () => {
  const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
  assert.equal(pkg.engines.node, '^22.14 || >=23.7', 'the range this test guards');
  assert.equal(pkg.scripts['test:linux-engine-diff'], 'node test/linux-engine-diff/suite-check.mjs "test/linux-engine-diff/*.test.mjs"');
  const NODE_24_ONLY = ['--test-global-setup'];
  for (const [name, script] of Object.entries(pkg.scripts).filter(([n]) => n.startsWith('test'))) {
    for (const flag of NODE_24_ONLY) assert.ok(!script.includes(flag), `npm's ${name} uses ${flag}`);
  }
  const files = readdirSync(join(REPO, 'test'), { recursive: true }).filter((f) => /\.(mjs|js)$/.test(f));
  for (const file of files) {
    const text = readFileSync(join(REPO, 'test', file), 'utf8');
    for (const flag of NODE_24_ONLY) {
      // this file names the flag only in its own check
      if (file === join('linux-engine-diff', 'leak-check.test.mjs')) continue;
      assert.ok(!text.includes(flag), `test/${file} uses ${flag}`);
    }
  }
});

// A process listing that fails (ENOBUFS on a busy Mac, whose error carries the whole table: every process's arguments)
// is rethrown as a fresh error naming only the operation and its code: no stream, no cause, so no other process's
// arguments reach a suite's stderr, and from there an assertion message or acceptance's record.
test('a process listing that fails names only the operation and its code, never the table it read', () => {
  const table = '  4242 /usr/bin/some-tool --password hunter2-private-argument\n';
  const failing = () => { throw Object.assign(new Error(`spawnSync ps ENOBUFS`), { code: 'ENOBUFS', stdout: table, stderr: '', output: [null, table, ''] }); };
  let thrown;
  try { listProcesses('M=1', { proc: '/nonexistent', run: failing }); } catch (error) { thrown = error; }
  assert.equal(thrown?.message, 'listing processes (ps) failed: ENOBUFS');
  for (const key of ['stdout', 'stderr', 'output', 'cause']) assert.equal(key in thrown, false, key);
  assert.ok(!String(thrown.stack).includes('hunter2'));
  // and the whole table fits: the listing is read with a buffer far past execFileSync's 1 MiB default
  let options;
  listProcesses('M=1', { proc: '/nonexistent', run: (_cmd, _args, given) => { options = given; return table; } });
  assert.ok(options.maxBuffer >= 64 * 1024 * 1024, String(options.maxBuffer));
});
