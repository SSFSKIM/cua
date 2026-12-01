// The kernel child's plumbing: real pipes for its stdio (the Linux sandbox blocks Unix socket pairs), the stderr tail
// and exit status as the vendor's diagnostic words them (observed on the pinned node_repl, 2026-10-14).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ENGINE_EXIT_WAIT_MS, LAUNCHER_SHIM, servesAsShim, exitDiagnostic, exitStatus, kernelPipes, killProcessTree, ownedGroupReaper, processExited, runsExecutable, startKernelChild, stderrTail, stopProcessTree} from '../../src/repl-host/kernel-child.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// python3's real path, or null where there is none.
function pythonPath() {
  try { return realpathSync(execFileSync('sh', ['-c', 'command -v python3'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim()); } catch { return null; }
}

test('the stderr tail keeps the last 20 non-empty lines, each cut to 512 characters, a trailing CR dropped', () => {
  const tail = stderrTail();
  for (let i = 0; i < 60; i++) tail.write(`line-${i}\n`);
  tail.write('\n\n  \n');
  tail.write(`${'z'.repeat(600)}\r\n  padded\tline  \r\npart`);
  const lines = tail.text().split(' | ');
  assert.equal(lines.length, 20);
  assert.deepEqual(lines.slice(-4), ['  ', 'z'.repeat(512), '  padded\tline  ', 'part']);
  assert.equal(lines[0], 'line-44');
  assert.equal(stderrTail().text(), '');
});

test('exit status and diagnostic in the vendor\'s words and key order', () => {
  assert.equal(exitStatus({code: 137, signal: null}), 'exited(code=137)');
  assert.equal(exitStatus({code: null, signal: 'SIGKILL'}), 'exited(signal=9)');
  assert.equal(exitStatus({code: null, signal: 'SIGTERM'}), 'exited(signal=15)');
  assert.equal(exitDiagnostic({pid: 5841, status: 'exited(code=73)', tail: 'fixture sandbox launcher refused'}),
    'node_repl kernel exited unexpectedly\n\nnode_repl diagnostics: {"kernel_pid":5841,"kernel_status":"exited(code=73)","kernel_stderr_tail":"fixture sandbox launcher refused","reason":"stdout_eof","stream_error":null}');
});

// The child's view of its stdio and one JSON line each way, with `options` for startKernelChild.
async function stdioSeen(options = {}) {
  const messages = [];
  let ended;
  const done = new Promise(resolve => { ended = resolve; });
  const script = 'const fs=require("fs");const kinds=[0,1,2].map(fd=>fs.fstatSync(fd).isFIFO()?"fifo":fs.fstatSync(fd).isSocket()?"socket":"other");'
    + 'process.stdin.once("data",d=>{process.stdout.write(JSON.stringify({kinds,echo:JSON.parse(String(d))})+"\\n");process.stderr.write("bye\\n");process.exit(3);});';
  const child = startKernelChild({command: process.execPath, args: ['-e', script], env: {PATH: '/usr/bin:/bin'}, cwd: process.cwd()},
    {onMessage: m => messages.push(m), onEnd: ended, ...options});
  assert.equal(child.send({ping: 1}), true);
  return {messages, ...await done};
}

test('real pipes (FIFOs) carry the kernel\'s JSON lines and stderr both ways', async () => {
  const {messages, expected, diagnostic} = await stdioSeen({pipes: kernelPipes});
  assert.deepEqual(messages, [{kinds: ['fifo', 'fifo', 'fifo'], echo: {ping: 1}}]);
  assert.equal(expected, false);
  assert.match(diagnostic, /"kernel_status":"exited\(code=3\)","kernel_stderr_tail":"bye"/);
});

test('the kernel gets real pipes on Linux, whose sandbox blocks socket pairs, and Node\'s own pipes on macOS', async () => {
  const {messages} = await stdioSeen();
  const kind = process.platform === 'linux' ? 'fifo' : 'socket';
  assert.deepEqual(messages[0].kinds, [kind, kind, kind]);
});

test('a process tree is frozen before it is killed, so a child started meanwhile is killed too', () => {
  const tree = {10: [11], 11: [12]};
  const signals = [];
  let listings = 0;
  const list = root => {
    listings++;
    const out = [];
    const walk = pid => { for (const c of tree[pid] ?? []) { out.push(c); walk(c); } };
    walk(root);
    if (listings === 1) tree[12] = [13];   // a fork lands after the first listing
    return out;
  };
  const killed = killProcessTree(10, {list, signal: (pid, name) => { signals.push([pid, name]); return true; }});
  assert.deepEqual(killed.sort(), [10, 11, 12, 13]);
  assert.deepEqual(signals.slice(0, 1), [[10, 'SIGSTOP']], 'the root is frozen before anything is listed');
  const kills = signals.filter(([, name]) => name === 'SIGKILL').map(([pid]) => pid);
  assert.deepEqual(kills.sort(), [10, 11, 12, 13]);
  assert.ok(signals.findIndex(([, n]) => n === 'SIGKILL') > signals.findLastIndex(([, n]) => n === 'SIGSTOP'), 'nothing is killed until the whole tree is frozen');
});

// A tree for stopProcessTree: 10 the sandbox launcher, 11 the trusted worker, 12 cua-engine, 13 a process the worker named
// cua-engine (another executable), 14 a program the engine started.
function engineTree() {
  const tree = {10: [11], 11: [12, 13], 12: [14]};
  const signals = [];
  let listings = 0;
  let exitPolls = 0;
  const list = root => {
    listings++;
    signals.push([root, 'list']);
    const out = [];
    const walk = pid => { for (const c of tree[pid] ?? []) { out.push(c); walk(c); } };
    walk(root);
    return out;
  };
  const signal = (pid, name) => { signals.push([pid, name]); return true; };
  return {signals, list, signal, isEngine: (pid, path) => pid === 12 && path === '/opt/cua/engine/linux/cua-engine', get listings() { return listings; }, get exitPolls() { return exitPolls; },
    exitedAfter: polls => pid => { assert.equal(pid, 12, 'only the engine is waited for'); return ++exitPolls > polls; }};
}

test('a stop lets the engine alone drain: the tree frozen, then SIGTERM and SIGCONT to the engine only, then SIGKILL to every process frozen at the start once it exited', async () => {
  const t = engineTree();
  const killed = await stopProcessTree(10, {engine: '/opt/cua/engine/linux/cua-engine', list: t.list, signal: t.signal, isEngine: t.isEngine, exited: t.exitedAfter(3), wait: async () => {}});
  assert.deepEqual(killed.sort(), [10, 11, 12, 13, 14]);
  const named = name => t.signals.filter(([, n]) => n === name).map(([pid]) => pid);
  assert.deepEqual(named('SIGTERM'), [12], 'the engine, found by its executable, never the process merely named for it');
  assert.deepEqual(named('SIGCONT'), [12], 'nothing else is thawed');
  const at = (pid, name) => t.signals.findIndex(([p, n]) => p === pid && n === name);
  assert.ok(at(12, 'SIGTERM') > t.signals.findLastIndex(([, n]) => n === 'SIGSTOP'), 'the engine is told only once the whole tree is frozen');
  assert.ok(at(12, 'SIGTERM') < at(12, 'SIGCONT'), 'SIGTERM first, so it is pending when the engine runs again');
  assert.ok(t.signals.findLastIndex(([, n]) => n === 'list') < at(12, 'SIGTERM'), 'nothing is listed after the freeze');
  assert.equal(t.exitPolls, 4, 'the kill waited for the engine\'s exit');
  assert.deepEqual(named('SIGKILL')[0], 12, 'the engine first, while its frozen parent still holds its pid');
  assert.deepEqual(named('SIGKILL').sort(), [10, 11, 12, 13, 14], 'what the engine started is killed too, though it was reparented when the engine exited');
});

test('a stop of a child started through the launcher\'s shim spares the shim, though it runs the engine\'s executable too: what it started is frozen, drained and killed', async () => {
  // the shim (10) stays the launcher's parent and releases what the engine held once the launcher is gone: never frozen,
  // never told to drain, never killed by the stop (the design session's ruling, M4 T7b fix 4)
  const t = engineTree();
  const killed = await stopProcessTree(10, {engine: '/opt/cua/engine/linux/cua-engine', shim: true, list: t.list, signal: t.signal,
    isEngine: pid => pid === 10 || pid === 12, exited: t.exitedAfter(1), wait: async () => {}});
  assert.deepEqual(t.signals.filter(([pid, n]) => pid === 10 && n !== 'list'), [], 'nothing sent to the shim');
  assert.deepEqual(killed.sort(), [11, 12, 13, 14]);
  const named = name => t.signals.filter(([, n]) => n === name).map(([pid]) => pid);
  assert.deepEqual(named('SIGSTOP'), [11, 12, 14, 13], 'the launcher first, then what it runs, as listed');
  assert.deepEqual(named('SIGTERM'), [12], 'the engine alone drains');
  assert.deepEqual(named('SIGKILL').sort(), [11, 12, 13, 14]);
});

test('an engine that does not exit within the wait is killed with the rest', async () => {
  const t = engineTree();
  const started = Date.now();
  const killed = await stopProcessTree(10, {engine: '/opt/cua/engine/linux/cua-engine', list: t.list, signal: t.signal, isEngine: t.isEngine, exited: () => false, waitMs: 60});
  assert.ok(Date.now() - started >= 60);
  assert.deepEqual(killed.sort(), [10, 11, 12, 13, 14]);
  assert.deepEqual(t.signals.filter(([, n]) => n === 'SIGKILL').map(([pid]) => pid).sort(), [10, 11, 12, 13, 14]);
});

test('a tree with no engine in it is killed at once, with nothing thawed', async () => {
  const t = engineTree();
  const started = Date.now();
  await stopProcessTree(10, {engine: '/opt/cua/engine/linux/cua-engine', list: t.list, signal: t.signal, isEngine: () => false, exited: () => assert.fail('nothing to wait for'), waitMs: 5000});
  assert.ok(Date.now() - started < 1000);
  assert.deepEqual(t.signals.filter(([, n]) => n === 'SIGTERM' || n === 'SIGCONT'), []);
  assert.deepEqual(t.signals.filter(([, n]) => n === 'SIGKILL').map(([pid]) => pid).sort(), [10, 11, 12, 13, 14]);
});

const linuxOnly = {skip: process.platform !== 'linux' && 'Linux only: the engine\'s identity and process tree are read from /proc'};

test('the engine is the process running its executable, not one that only carries its name', linuxOnly, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cua-engine-exe-'));
  const sleep = realpathSync(execFileSync('sh', ['-c', 'command -v sleep'], {encoding: 'utf8'}).trim());
  const decoyPath = join(dir, 'cua-engine');
  copyFileSync(sleep, decoyPath);
  chmodSync(decoyPath, 0o755);
  const linked = join(dir, 'linked');
  symlinkSync(sleep, linked);
  const real = spawn(linked, ['30'], {stdio: 'ignore'});
  const decoy = spawn(decoyPath, ['30'], {stdio: 'ignore'});
  t.after(() => { real.kill('SIGKILL'); decoy.kill('SIGKILL'); rmSync(dir, {recursive: true, force: true}); });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(readFileSync(`/proc/${decoy.pid}/comm`, 'utf8').trim(), 'cua-engine');
  assert.equal(runsExecutable(real.pid, sleep), true, 'started through a link, it runs the file itself');
  assert.equal(runsExecutable(decoy.pid, sleep), false, 'a copy is another executable');
  assert.equal(runsExecutable(decoy.pid, decoyPath), true);
  assert.equal(runsExecutable(real.pid, decoyPath), false);
  assert.equal(processExited(real.pid), false);
  real.kill('SIGKILL');
  await new Promise(resolve => real.once('exit', resolve));
  assert.equal(processExited(real.pid), true, 'reaped');
});

// The worker double: starts the engine double (python3, which takes SIGTERM and drains for 300 ms before it exits),
// never reads its output, and notes if it ever sees the engine's exit; beside it, a process named cua-engine.
const WORKER = `import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [dir, python, decoy] = process.argv.slice(2);
const engine = spawn(python, [join(dir, 'engine.py'), dir], {stdio: ['pipe', 'pipe', 'ignore']});
engine.on('exit', () => writeFileSync(join(dir, 'worker-saw-exit'), ''));
const named = spawn(decoy, ['30'], {stdio: 'ignore'});
writeFileSync(join(dir, 'pids.json'), JSON.stringify({engine: engine.pid, decoy: named.pid}));
setInterval(() => {}, 1000);
`;
const ENGINE = `import os, signal, subprocess, sys, time
d = sys.argv[1]
child = subprocess.Popen(['sleep', '30'])
def stop(sig, frame):
    time.sleep(0.3)
    open(os.path.join(d, 'drained'), 'w').write('')
    os._exit(143)
signal.signal(signal.SIGTERM, stop)
open(os.path.join(d, 'engine.json'), 'w').write(str(child.pid))
while True:
    signal.pause()
`;

test('a stop of a real tree lets its engine drain while the worker stays frozen, then kills everything it froze', {skip: linuxOnly.skip || (!pythonPath() && 'needs python3')}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cua-engine-stop-'));
  writeFileSync(join(dir, 'worker.mjs'), WORKER);
  writeFileSync(join(dir, 'engine.py'), ENGINE);
  const decoy = join(dir, 'cua-engine');
  copyFileSync(realpathSync(execFileSync('sh', ['-c', 'command -v sleep'], {encoding: 'utf8'}).trim()), decoy);
  chmodSync(decoy, 0o755);
  const python = pythonPath();
  let ended = null;
  const child = startKernelChild({command: process.execPath, args: [join(dir, 'worker.mjs'), dir, python, decoy], env: {PATH: process.env.PATH}, cwd: dir},
    {onMessage: () => {}, onEnd: e => { ended = e; }, lifelines: null, engine: python});
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  for (let i = 0; i < 200 && !(existsSync(join(dir, 'pids.json')) && existsSync(join(dir, 'engine.json'))); i++) await new Promise(resolve => setTimeout(resolve, 25));
  const {engine, decoy: named} = JSON.parse(readFileSync(join(dir, 'pids.json'), 'utf8'));
  const engineChild = Number(readFileSync(join(dir, 'engine.json'), 'utf8'));
  const started = Date.now();
  await child.stop();
  const took = Date.now() - started;
  assert.ok(existsSync(join(dir, 'drained')), 'the engine ran its orderly exit');
  assert.ok(took >= 300, `the stop waited for it: ${took} ms`);
  assert.ok(took < ENGINE_EXIT_WAIT_MS, `and no longer than it took: ${took} ms`);
  assert.ok(!existsSync(join(dir, 'worker-saw-exit')), 'the worker never ran again: frozen through the drain, then killed');
  assert.equal(ended?.expected, true);
  for (let i = 0; i < 100 && ![child.pid, engine, named, engineChild].every(processExited); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual([child.pid, engine, named, engineChild].map(processExited), [true, true, true, true], 'the worker, the engine, the process named for it and what the engine started');
});

// Its tree stop is the test's own (stopTree), so it reads no /proc: it runs on every host.
test('a second stop while the engine drains waits for the first, and the tree is stopped once', async () => {
  let calls = 0;
  let release;
  const stopTree = root => { calls++; return new Promise(resolve => { release = () => resolve(killProcessTree(root)); }); };
  const child = startKernelChild({command: process.execPath, args: ['-e', 'setInterval(() => {}, 1000)'], env: {}, cwd: process.cwd()},
    {onMessage: () => {}, onEnd: () => {}, lifelines: null, engine: '/opt/cua/engine/linux/cua-engine', stopTree});
  await new Promise(resolve => setTimeout(resolve, 100));
  const first = child.stop();
  const second = child.stop();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(calls, 1);
  release();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(child.ended, true);
});

test('without an engine (a kernel, and every child on macOS) a stop kills the tree at once, as before', async () => {
  const child = startKernelChild({command: process.execPath, args: ['-e', 'setInterval(() => {}, 1000)'], env: {}, cwd: process.cwd()},
    {onMessage: () => {}, onEnd: () => {}, lifelines: null, stopTree: () => assert.fail('no engine: nothing waits for a drain')});
  await new Promise(resolve => setTimeout(resolve, 100));
  const started = Date.now();
  await child.stop();
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
  assert.equal(child.ended, true);
  assert.equal(processExited(child.pid), true);
});

test('a launcher that cannot start is reported as the vendor reports a Node runtime that cannot start', async () => {
  let ended;
  const done = new Promise(resolve => { ended = resolve; });
  startKernelChild({command: '/nonexistent/launcher', args: [], env: {}, cwd: process.cwd()}, {onMessage: () => {}, onEnd: ended});
  assert.match((await done).diagnostic, /^failed to start Node runtime: spawn \/nonexistent\/launcher ENOENT/);
});

test('the owned-group reaper works only in a group an ancestor leads, takes every stray there and spares the host, the anchor, its own listing and every protected subtree', async () => {
  // [pid, ppid, pgid, comm]: 100 anchor (leader), 200 supervisor, 210 its `ps` listing, 300 a stopped kernel launcher,
  // 400 a stray a dead kernel left (reparented to 1), 500 its child, 600 another group's process, 700 a worker the host
  // owns, 710 a helper it started, 720 that helper's child.
  const rows = [[100, 1, 100, 'node'], [200, 100, 100, 'node'], [210, 200, 100, '/bin/ps'], [300, 200, 100, 'codex'], [400, 1, 100, 'sh'], [500, 400, 100, 'sleep'],
    [600, 1, 600, 'other'], [700, 200, 100, 'node'], [710, 700, 100, 'sky_linux'], [720, 710, 100, 'helper']];
  const table = () => rows;
  assert.equal(ownedGroupReaper({self: 200, table: () => [[100, 1, 100, 'node'], [200, 100, 200, 'node']]}), null, 'leading its own group: never reaps');
  assert.equal(ownedGroupReaper({self: 200, table: () => [[50, 1, 50, 'other'], [100, 1, 100, 'node'], [200, 100, 50, 'node']]}), null, 'a group no ancestor leads: never reaps');
  assert.equal(ownedGroupReaper({self: 200, table: () => [[200, 100, 50, 'node']]}), null);
  const signals = [];
  const {reap, own} = ownedGroupReaper({self: 200, table, signal: (pid, name) => { signals.push([pid, name]); return true; }});
  const release = own(700);
  assert.deepEqual((await reap()).sort(), [300, 400, 500], 'the worker, its helper and the helper\'s child are spared');
  assert.deepEqual(signals.map(([, n]) => n), ['SIGSTOP', 'SIGSTOP', 'SIGSTOP', 'SIGKILL', 'SIGKILL', 'SIGKILL'], 'frozen before killed');
  release();
  assert.deepEqual((await reap()).sort(), [300, 400, 500, 700, 710, 720], 'released, the subtree is a stray like any other');
});

test('a reap after the trusted worker\'s own end lets the engine it left drain first, as a stop does, and thaws nothing else', async () => {
  // [pid, ppid, pgid, comm]: 100 anchor, 200 supervisor, 400 the engine a worker that exited left (reparented to 1, with
  // the sandbox disabled it stays in the owned group), 410 a program the engine started, 500 another stray
  const rows = [[100, 1, 100, 'node'], [200, 100, 100, 'node'], [400, 1, 100, 'cua-engine'], [410, 400, 100, 'yad'], [500, 1, 100, 'sleep']];
  const signals = [];
  let polls = 0;
  const reaper = ownedGroupReaper({self: 200, table: () => rows, signal: (pid, name) => { signals.push([pid, name]); return true; }, engine: '/opt/cua/engine/linux/cua-engine',
    isEngine: (pid, path) => pid === 400 && path === '/opt/cua/engine/linux/cua-engine', exited: pid => { assert.equal(pid, 400); return ++polls > 2; }, wait: async () => {}});
  assert.deepEqual((await reaper.reap()).sort(), [400, 410, 500]);
  const named = name => signals.filter(([, n]) => n === name).map(([pid]) => pid);
  assert.deepEqual(named('SIGTERM'), [400], 'only the engine, found by its executable, is told to stop');
  assert.deepEqual(named('SIGCONT'), [400], 'and only it is thawed');
  assert.ok(signals.findIndex(([, n]) => n === 'SIGTERM') > signals.findLastIndex(([, n]) => n === 'SIGSTOP'), 'once every stray is frozen');
  assert.equal(polls, 3, 'the kill waited for its exit');
  assert.deepEqual(named('SIGKILL').sort(), [400, 410, 500], 'then every stray it froze, what the engine started included');
  signals.length = 0;
  polls = 0;
  assert.deepEqual((await reaper.reap()).sort(), [400, 410, 500]);
  assert.deepEqual(named('SIGTERM'), [400], 'every reap knows the engine, a kernel\'s too: the reaper does, not its caller');
  const plain = ownedGroupReaper({self: 200, table: () => rows, signal: (pid, name) => { signals.push([pid, name]); return true; },
    isEngine: () => assert.fail('no engine: nothing is looked for'), exited: () => assert.fail('nothing waits')});
  signals.length = 0;
  assert.deepEqual((await plain.reap()).sort(), [400, 410, 500]);
  assert.deepEqual(named('SIGTERM'), [], 'without one (macOS) a reap kills at once');
});

test('overlapping reaps never stop or kill the engine one of them drains: each reap waits for the one before', async () => {
  // the re-review's interleaving: the worker's reap drains the engine its worker left while a kernel's reap begins
  // [pid, ppid, pgid, comm]: 100 anchor, 200 supervisor, 400 the stray engine, 500 another stray
  const engine = '/opt/cua/engine/linux/cua-engine';
  const alive = new Set([400, 500]);
  const table = () => [[100, 1, 100, 'node'], [200, 100, 100, 'node'], [400, 1, 100, 'cua-engine'], [500, 1, 100, 'sleep']].filter(([pid]) => pid < 300 || alive.has(pid));
  const signals = [];
  let drained = false;
  const reaper = ownedGroupReaper({self: 200, table, engine, signal: (pid, name) => { signals.push(`${name.slice(3)} ${pid}`); if (name === 'SIGKILL') alive.delete(pid); return true; },
    isEngine: (pid, path) => pid === 400 && path === engine, exited: () => drained, wait: () => delay(2)});
  const first = reaper.reap();
  await delay(30);
  const second = reaper.reap();
  await delay(30);
  assert.deepEqual(signals.filter(s => s.endsWith(' 400')), ['STOP 400', 'TERM 400', 'CONT 400'], 'the second reap leaves the draining engine alone');
  drained = true;
  alive.delete(400);
  assert.deepEqual((await first).sort(), [400, 500]);
  assert.deepEqual(await second, [], 'then finds nothing left');
  assert.deepEqual(signals, ['STOP 400', 'STOP 500', 'TERM 400', 'CONT 400', 'KILL 400', 'KILL 500']);
});

// A process's state letter ('T' stopped, 'Z' a zombie, 'S' or 'R' running), or 'gone': the tests' own observer, from
// /proc on Linux and through ps elsewhere, so the launcher tests that only watch a state run on macOS too.
const stateOf = pid => {
  if (process.platform === 'linux') { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '')[0]; } catch { return 'gone'; } }
  const ps = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], {encoding: 'utf8'});
  return ps.status === 0 && ps.stdout.trim() ? ps.stdout.trim()[0] : 'gone';
};
// Whether a process has exited (gone, or a zombie), by the same observer: processExited reads /proc, so off Linux it
// would report every process exited.
const exitedNow = pid => ['Z', 'X', 'gone'].includes(stateOf(pid));

test('holding a launcher stops it alone, so a signal to it waits there, while what it runs goes on', async t => {
  // the launcher double does what codex-linux-sandbox does with SIGTERM: it ends what it runs at once (bwrap's
  // --die-with-parent ends the PID namespace) and exits by the signal; its child stands for the worker's engine
  const launcher = `const {spawn} = require('node:child_process');
const engine = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio: 'ignore'});
require('node:fs').writeFileSync(process.argv[1], String(engine.pid));
process.on('SIGTERM', () => { engine.kill('SIGKILL'); process.kill(process.pid, 'SIGKILL'); });
setInterval(() => {}, 1000);`;
  const dir = mkdtempSync(join(tmpdir(), 'cua-hold-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const run = async hold => {
    const pidFile = join(dir, `engine-${hold}`);
    const child = startKernelChild({command: process.execPath, args: ['-e', launcher, pidFile], env: {PATH: process.env.PATH}, cwd: dir},
      {onMessage: () => {}, onEnd: () => {}, lifelines: null});
    t.after(() => child.stop());
    for (let i = 0; i < 200 && !existsSync(pidFile); i++) await new Promise(resolve => setTimeout(resolve, 25));
    const engine = Number(readFileSync(pidFile, 'utf8'));
    if (hold) child.holdLauncher();
    await new Promise(resolve => setTimeout(resolve, 50));
    process.kill(child.pid, 'SIGTERM');   // the owned group's SIGTERM at upstream's by(0.4)
    await new Promise(resolve => setTimeout(resolve, 200));
    const state = stateOf(child.pid);
    const outcome = {launcher: ['Z', 'gone'].includes(state) ? 'exited' : state, engineAlive: !exitedNow(engine)};
    await child.stop();
    for (let i = 0; i < 100 && !exitedNow(engine); i++) await delay(10);
    assert.equal(exitedNow(engine), true);
    assert.equal(exitedNow(child.pid), true, 'the stop takes the launcher, held or not, the SIGTERM it held back included');
    return outcome;
  };
  assert.deepEqual(await run(false), {launcher: 'exited', engineAlive: false}, 'the control: unheld, the launcher takes the engine down at once');
  assert.deepEqual(await run(true), {launcher: 'T', engineAlive: true}, 'held, the signal waits and the engine runs on for the stop');
});

// A launcher double: it starts a child standing for the worker's engine, writes that child's pid to `pidFile`, and does
// with SIGTERM what codex-linux-sandbox does (ends what it runs, then exits by the signal).
const LAUNCHER = `const {spawn} = require('node:child_process');
const engine = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio: 'ignore'});
require('node:fs').writeFileSync(process.argv[1], String(engine.pid));
process.on('SIGTERM', () => { engine.kill('SIGKILL'); process.kill(process.pid, 'SIGKILL'); });
setInterval(() => {}, 1000);`;
async function pidIn(file) {
  for (let i = 0; i < 200 && !existsSync(file); i++) await delay(25);
  return Number(readFileSync(file, 'utf8'));
}

test('a held launcher whose worker ends on its own waits, held, for the stop, and the stop takes it', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cua-hold-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const pidFile = join(dir, 'engine');
  const child = startKernelChild({command: process.execPath, args: ['-e', LAUNCHER, pidFile], env: {PATH: process.env.PATH}, cwd: dir}, {onMessage: () => {}, onEnd: () => {}, lifelines: null});
  t.after(() => child.stop());
  const worker = await pidIn(pidFile);
  child.holdLauncher();
  process.kill(worker, 'SIGKILL');   // the worker's own end (process.exit, a crash) under the held launcher
  await delay(300);
  assert.equal(stateOf(child.pid), 'T', 'still held: the launcher keeps the pipes, so only a stop ends it');
  assert.equal(child.ended, false);
  await child.stop();
  assert.equal(exitedNow(child.pid), true);
});

// A built cua-engine, the launcher shim's binary (native/linux-engine), or null where none is built.
function builtEngine() {
  for (const dir of ['target/release', 'target/x86_64-unknown-linux-musl/release']) {
    const path = fileURLToPath(new URL(`../../native/linux-engine/${dir}/cua-engine`, import.meta.url));
    if (existsSync(path)) return path;
  }
  return null;
}
const shimmed = {skip: linuxOnly.skip || (!builtEngine() && 'needs a built cua-engine (native/linux-engine)')};

test('with a shim (Linux, the trusted worker\'s engine) the child starts through it under this process\'s pid; without one, as it is', async () => {
  const spawned = [];
  const spawnProcess = (command, args) => { spawned.push([command, ...args]); throw new Error('not started'); };
  const ended = [];
  startKernelChild({command: '/opt/sandbox/codex-linux-sandbox', args: ['--', 'node', 'worker.mjs'], env: {}, cwd: '/'},
    {onMessage: () => {}, onEnd: e => ended.push(e), spawnProcess, pipes: null, lifelines: null, engine: '/opt/cua/engine/linux/cua-engine', shim: '/opt/cua/engine/linux/cua-engine'});
  startKernelChild({command: '/opt/sandbox/codex-linux-sandbox', args: ['--', 'node', 'kernel.mjs'], env: {}, cwd: '/'},
    {onMessage: () => {}, onEnd: e => ended.push(e), spawnProcess, pipes: null, lifelines: null});
  assert.deepEqual(spawned, [
    ['/opt/cua/engine/linux/cua-engine', LAUNCHER_SHIM, String(process.pid), '/opt/sandbox/codex-linux-sandbox', '--', 'node', 'worker.mjs'],
    ['/opt/sandbox/codex-linux-sandbox', '--', 'node', 'kernel.mjs'],
  ]);
  await delay(10);
  assert.equal(ended.length, 2);
});

test('the engine serves as the shim only when its executable names the subcommand and a program run through it ran', shimmed, async t => {
  assert.equal(servesAsShim(builtEngine()), true, 'a built engine of this tree');
  const dir = mkdtempSync(join(tmpdir(), 'cua-shim-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  // an engine before the subcommand (0.3.0, or fix 3's exec-under-parent), or a stand-in: never run, so nothing it
  // would take for a server starts
  const old = join(dir, 'cua-engine');
  writeFileSync(old, `#!/bin/sh\n# exec-under-parent\ntouch ${JSON.stringify(join(dir, 'ran'))}\n`);
  chmodSync(old, 0o755);
  assert.equal(servesAsShim(old), false);
  assert.equal(existsSync(join(dir, 'ran')), false, 'not run');
  assert.equal(servesAsShim(join(dir, 'missing')), false);
  // one that names it but does not run the program
  writeFileSync(old, '#!/bin/sh\n# launcher-shim\nexit 0\n');
  assert.equal(servesAsShim(old), false);
});

// The children of `pid`, from /proc.
const childrenOf = pid => { try { return readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number); } catch { return []; } };
async function onlyChildOf(pid) {
  for (let i = 0; i < 200; i++) {
    const children = childrenOf(pid);
    if (children.length === 1) return children[0];
    await delay(10);
  }
  throw new Error(`process ${pid} started no child`);
}

test('holding a launcher started through the shim stops the launcher, the shim\'s child, never the shim', shimmed, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cua-hold-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const pidFile = join(dir, 'engine');
  const engine = builtEngine();
  const child = startKernelChild({command: process.execPath, args: ['-e', LAUNCHER, pidFile], env: {PATH: process.env.PATH}, cwd: dir},
    {onMessage: () => {}, onEnd: () => {}, lifelines: null, engine, shim: engine});
  t.after(() => child.stop());
  const worker = await pidIn(pidFile);
  const launcher = await onlyChildOf(child.pid);
  child.holdLauncher();
  for (let i = 0; i < 100 && stateOf(launcher) !== 'T'; i++) await delay(10);
  const running = pid => (['S', 'R'].includes(stateOf(pid)) ? 'running' : stateOf(pid));
  assert.deepEqual([running(child.pid), stateOf(launcher), running(worker)], ['running', 'T', 'running'], 'the shim runs on, the launcher is held, what it runs goes on');
  await child.stop();
  assert.ok(processExited(child.pid) && processExited(launcher) && processExited(worker), 'the stop takes the launcher and its tree, and the shim ends after it');
});

test('a shim that outlives its stopped launcher past the stop\'s wait is SIGKILLed, so no reap ever meets it', linuxOnly, async t => {
  // a stand-in shim: it runs its program, then lingers under the same pid after the program is gone
  const dir = mkdtempSync(join(tmpdir(), 'cua-shim-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const shim = join(dir, 'shim');
  writeFileSync(shim, '#!/bin/sh\nshift 2\n"$@"\nexec sleep 30\n');
  chmodSync(shim, 0o755);
  const reaps = [];
  const child = startKernelChild({command: process.execPath, args: ['-e', 'setInterval(() => {}, 1000)'], env: {PATH: process.env.PATH}, cwd: dir},
    {onMessage: () => {}, onEnd: () => {}, lifelines: null, engine: '/opt/cua/engine/linux/cua-engine', shim, reap: () => reaps.push(stateOf(child.pid))});
  const launcher = await onlyChildOf(child.pid);
  await child.stop();
  assert.equal(processExited(launcher), true);
  assert.equal(processExited(child.pid), true, `the shim is ended: state ${stateOf(child.pid)}`);
  assert.deepEqual(reaps.length, 1);
  assert.ok(['gone', 'Z'].includes(reaps[0]), `the reap came once the shim was gone: ${reaps[0]}`);
});

// A supervisor of its own process, running startKernelChild over the launcher double with the built engine as `engine`
// (so through the shim); the double starts its "worker" through the shim too, as bwrap's --die-with-parent ties the
// sandbox to the launcher. Writes the shim's and the worker's pids; holds the launcher when `hold`.
function supervisorOf(dir, engine, hold) {
  const pidFile = join(dir, 'engine');
  const launcher = LAUNCHER.replace("spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']", `spawn(${JSON.stringify(engine)}, [${JSON.stringify(LAUNCHER_SHIM)}, String(process.pid), process.execPath, '-e', 'setInterval(() => {}, 1000)']`);
  assert.notEqual(launcher, LAUNCHER);
  const host = `import {startKernelChild} from ${JSON.stringify(new URL('../../src/repl-host/kernel-child.mjs', import.meta.url).href)};
import {writeFileSync, existsSync} from 'node:fs';
const child = startKernelChild({command: process.execPath, args: ['-e', ${JSON.stringify(launcher)}, ${JSON.stringify(pidFile)}], env: {PATH: process.env.PATH}, cwd: ${JSON.stringify(dir)}},
  {onMessage: () => {}, onEnd: () => {}, lifelines: null, engine: ${JSON.stringify(engine)}, shim: ${JSON.stringify(engine)}});
while (!existsSync(${JSON.stringify(pidFile)})) await new Promise(resolve => setTimeout(resolve, 25));
${hold ? 'child.holdLauncher();' : ''}
writeFileSync(${JSON.stringify(join(dir, 'shim'))}, String(child.pid));
setInterval(() => {}, 1000);`;
  return {pidFile, process: spawn(process.execPath, ['--input-type=module', '-e', host], {stdio: ['ignore', 'ignore', 'inherit']})};
}

for (const hold of [true, false]) {
  test(`a supervisor SIGKILLed ${hold ? 'while it holds' : 'without holding'} its launcher leaves nothing behind: the shim kills the launcher at once, the sandbox goes with the launcher, and the shim after them`, shimmed, async t => {
    // SIGKILL runs no exit listener, and with cua serve already gone no group SIGKILL is coming: the shim, which
    // watches its supervisor, is what takes the launcher, and never resumes it (the design session's ruling, M4 T7b fix 4)
    const dir = mkdtempSync(join(tmpdir(), 'cua-hold-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const {pidFile, process: supervisor} = supervisorOf(dir, builtEngine(), hold);
    const gone = new Promise(resolve => supervisor.once('exit', resolve));
    const shim = await pidIn(join(dir, 'shim'));
    const launcher = await onlyChildOf(shim);
    const worker = Number(readFileSync(pidFile, 'utf8'));
    t.after(() => { for (const pid of [launcher, worker, shim, supervisor.pid]) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } });
    for (let i = 0; hold && i < 100 && stateOf(launcher) !== 'T'; i++) await delay(10);
    assert.equal(stateOf(launcher), hold ? 'T' : 'S', hold ? 'held' : 'running');
    assert.equal(stateOf(shim), 'S', 'the shim is never held');
    assert.equal(readFileSync(`/proc/${launcher}/cmdline`, 'utf8').split('\0')[0], process.execPath, 'the shim stays, the launcher its child');
    process.kill(supervisor.pid, 'SIGKILL');
    await gone;
    for (let i = 0; i < 300 && !(processExited(launcher) && processExited(worker) && processExited(shim)); i++) await delay(10);
    // gone, or a zombie its new parent has not reaped yet: nothing left stopped or running
    assert.ok(processExited(launcher) && processExited(worker) && processExited(shim), `left: launcher ${stateOf(launcher)}, worker ${stateOf(worker)}, shim ${stateOf(shim)}`);
  });
}

test('the owned-group reaper spares every ancestor between the anchor and the host, so a wrapper in that chain is never a stray', async () => {
  // [pid, ppid, pgid, comm]: 100 anchor (leader), 150 a wrapper it started (a tap), 160 a second wrapper, 200 the
  // supervisor, 300 a stray a dead kernel left (reparented to 1), 400 the wrapper's unrelated child.
  const rows = [[100, 1, 100, 'node'], [150, 100, 100, 'node'], [160, 150, 100, 'sh'], [200, 160, 100, 'node'], [300, 1, 100, 'sleep'], [400, 150, 100, 'sleep']];
  const signals = [];
  const reaper = ownedGroupReaper({self: 200, table: () => rows, signal: (pid, name) => { signals.push([pid, name]); return true; }});
  assert.notEqual(reaper, null, 'a group led by a grandparent (through wrappers) is owned');
  assert.deepEqual((await reaper.reap()).sort(), [300, 400], 'the anchor and both wrappers are spared; strays elsewhere in the group are not');
  assert.ok(!signals.some(([pid]) => [100, 150, 160, 200].includes(pid)), 'no ancestor is ever signalled');
});
