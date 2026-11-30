// A scene's close signals the pid its pidfile names (gnome-terminal's program, which its terminal server owns) only while
// that pid is still the process the scene started (#171 M5, T4's second round; task 87's finding 8, ruling 725): its
// start time and executable, read when the scene opened, compared again before the signal. A pid another process now
// holds is left alone and recorded. Linux's /proc; no display.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
// its runs' start and end checks read a fixture, never the real roots or /proc (fixture-scope.mjs)
import './fixture-scope.mjs';

import { pidfileIdentity, processIdentity, signalIfSame } from '../../scripts/linux-engine-diff/pid-identity.mjs';
import { Desktop } from '../../scripts/linux-engine-diff/scenes.mjs';

// a process's start time and executable are /proc's (pid-identity.mjs): Linux only
const skip = process.platform !== 'linux' && 'Linux only: a process\'s start time and executable are read from /proc/<pid>';
const scratch = mkdtempSync(join(tmpdir(), 'cua171-pid-identity-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
// each child by its handle, never its number: a child already reaped is never signalled (its pid may be another's now)
const children = [];
const running = (child) => child.exitCode === null && child.signalCode === null;
after(() => {
  for (const c of children) if (running(c)) c.kill('SIGKILL');
});

/** A process of the test's own, as a scene's program is: `sleep`, in a group of its own. */
function sleeper() {
  const child = spawn('sleep', ['60'], { stdio: 'ignore', detached: true });
  children.push(child);
  return child;
}

const until = async (check, ms = 3000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return check();
};

test("a process's identity is its pid, its start time since boot and its executable; a gone pid has none", { skip }, async () => {
  const child = sleeper();
  await until(() => processIdentity(child.pid)?.exe === '/usr/bin/sleep');
  const id = processIdentity(child.pid);
  assert.equal(id.pid, child.pid);
  assert.match(id.start, /^\d+$/);
  assert.equal(id.exe, '/usr/bin/sleep');
  assert.deepEqual(processIdentity(child.pid), id, 'the same process reads the same');
  child.kill('SIGKILL');
  await until(() => processIdentity(child.pid) === null);
  assert.equal(processIdentity(child.pid), null);
});

test('a reused pid is never signalled: another start time or executable under the recorded pid is left alone, with the reason', { skip }, async () => {
  const child = sleeper();
  await until(() => processIdentity(child.pid)?.exe === '/usr/bin/sleep');
  const now = processIdentity(child.pid);
  const kills = [];
  const kill = (pid, signal) => kills.push([pid, signal]);
  // the scene's program ended and its pid went to this process: started later, or another program
  for (const recorded of [{ ...now, start: String(Number(now.start) - 1) }, { ...now, exe: '/usr/bin/tee' }]) {
    const result = signalIfSame(recorded, 'SIGTERM', { kill });
    assert.equal(result.signalled, false);
    assert.match(result.reason, new RegExp(`pid ${child.pid} is another process now`));
  }
  assert.deepEqual(kills, [], 'nothing signalled');
  assert.equal(running(child), true);
  assert.deepEqual(signalIfSame(null, 'SIGTERM', { kill }), { signalled: false, reason: 'no identity was recorded when the scene opened' });
  // the process itself is signalled
  assert.deepEqual(signalIfSame(now, 'SIGTERM', { kill }), { signalled: true });
  assert.deepEqual(kills, [[child.pid, 'SIGTERM']]);
});

test("a pidfile's identity is read once the scene's script has become its program, as the terminal's scripts exec it", { skip }, async () => {
  const pidfile = join(scratch, 'scene.pid');
  const child = spawn('sh', ['-c', 'echo $$ > "$1"; sleep 0.3; exec sleep 60', 'sh', pidfile], { stdio: 'ignore', detached: true });
  children.push(child);
  const id = await pidfileIdentity(pidfile, { program: 'sleep' });
  assert.equal(id.pid, child.pid);
  assert.equal(id.exe, '/usr/bin/sleep', 'after the exec, not the shell');
  assert.equal(await pidfileIdentity(join(scratch, 'none.pid'), { program: 'sleep', waitMs: 100 }), null, 'no pidfile, no identity');
});

test("a scene's close signals its pidfile's pid only while it is the scene's program; a reused one is recorded and left running", { skip }, async () => {
  const desktop = new Desktop({ cua: 'unused', run: 'pidtest', reader: { async close() {} }, startActive: 0, nonce: 'n0' });
  try {
    const program = sleeper();
    await until(() => processIdentity(program.pid)?.exe === '/usr/bin/sleep');
    const pidfile = join(scratch, 'terminal.pid');
    writeFileSync(pidfile, `${program.pid}\n`);
    // the scene recorded another process under that pid (its own program ended, and the pid was given to this one)
    const group = sleeper();
    const reused = { kind: 'family', id: 0, pid: group.pid, group: true, pidfile, pidIdentity: { ...processIdentity(program.pid), start: '1' } };
    desktop.windows.push(reused);
    await desktop.close([reused]);
    assert.equal(running(program), true, "the pid's process now is not the scene's: never signalled");
    assert.equal(desktop.skips.length, 1);
    assert.equal(desktop.skips[0].what, 'signal');
    assert.match(desktop.skips[0].reason, new RegExp(`the pid ${pidfile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} names: pid ${program.pid} is another process now`));
    // the scene's own program, still running: signalled
    const group2 = sleeper();
    const own = { kind: 'family', id: 0, pid: group2.pid, group: true, pidfile, pidIdentity: processIdentity(program.pid) };
    desktop.windows.push(own);
    await desktop.close([own]);
    assert.ok(await until(() => !running(program)), 'its own program ended');
  } finally {
    desktop.unhookStop();
    rmSync(desktop.dir, { recursive: true, force: true });
  }
});

// #171 M5, T4's arm64 round, item (c), fix wave 1: a lane's restore (run.mjs `restoreLaneScene`, the only caller of
// `closeLaneScene` and `laneSceneRunning`) closes and waits on the scene's own spawn, kept with the scene: its exit
// checked first, a live one signalled through its own child handle, never looked up by pid. Every other close is
// as it was at da306cc6.
// It needs no /proc: each spawn is closed through its own handle, and an unread start is the no-/proc case itself.
test("a lane's restore closes the scene's own spawn and never another process under its pid", async () => {
  const desktop = new Desktop({ cua: 'unused', run: 'pidtest', reader: { async close() {} }, startActive: 0, nonce: 'n1' });
  try {
    const lane = (child, record) => {
      const s = { kind: 'gedit', id: 0, pid: child.pid, label: `scene-${child.pid}` };
      desktop.windows.push(s);
      desktop.keepLaneSpawn(s, child, record);
      return s;
    };
    // the scene's own spawn, live: signalled through its handle, and running until it ends
    const own = sleeper();
    const ownRecord = { pid: own.pid, label: 'gedit', start: '1', exited: false };
    own.once('exit', () => (ownRecord.exited = true));
    const ownScene = lane(own, ownRecord);
    assert.equal(desktop.laneSceneRunning(ownScene), true);
    await desktop.closeLaneScene(ownScene);
    assert.ok(await until(() => !running(own)), 'its own process ended');
    assert.ok(await until(() => !desktop.laneSceneRunning(ownScene)), 'and the wait sees it gone');
    assert.equal(desktop.windows.includes(ownScene), false);
    // two spawn generations sharing a pid: the old scene's spawn exited, and its pid now names a later child. Its close
    // checks its own exit first and signals nothing; the later child runs on
    const later = sleeper();
    const oldHandle = { kill: () => assert.fail('an exited spawn is never signalled') };
    const oldScene = lane(later, { pid: later.pid, label: 'gedit', start: '1', exited: true });
    desktop.keepLaneSpawn(oldScene, oldHandle, { pid: later.pid, label: 'gedit', start: '1', exited: true });
    desktop.spawned.push({ pid: later.pid, label: 'gedit', start: '2', exited: false });
    assert.equal(desktop.laneSceneRunning(oldScene), false, 'an exited spawn is not waited on, whatever runs under its pid');
    await desktop.closeLaneScene(oldScene);
    assert.equal(running(later), true, 'the later child under the same pid was never signalled');
    // an unreadable start (no /proc at the spawn): still the original child, through its own handle
    const unread = sleeper();
    const unreadRecord = { pid: unread.pid, label: 'gedit', start: null, exited: false };
    unread.once('exit', () => (unreadRecord.exited = true));
    await desktop.closeLaneScene(lane(unread, unreadRecord));
    assert.ok(await until(() => !running(unread)), 'signalled through its own handle');
    // a scene with no spawn of its own (a Chrome window) is closed as `close` closes it, and only its window is waited on
    const chrome = { kind: 'chrome', id: 0, label: 'chrome-scene' };
    desktop.windows.push(chrome);
    assert.equal(desktop.laneSceneRunning(chrome), false);
    await desktop.closeLaneScene(chrome);
    assert.equal(desktop.windows.includes(chrome), false);
  } finally {
    desktop.unhookStop();
    rmSync(desktop.dir, { recursive: true, force: true });
  }
});

// Fix wave 2 (review 2's finding 3; the controller's ruling): V4's gnome-text-editor text lane is a family scene started
// as a process group of its own (families.mjs `openFamily`, `group`). Its restore binds that lane's own spawn too: the
// group is signalled only while its leader, the spawn itself, still runs (its pid then names this group and no other),
// and a restore whose ownership cannot be established (the leader gone, or no spawn bound) refuses, recorded, rather
// than signalling.

// each group ended whole by its test, through its leader while it runs (its pid then names this group alone)
const groups = [];
const endGroups = () => {
  for (const g of groups) if (running(g)) process.kill(-g.pid, 'SIGKILL');
};
/** A process group of the test's own, as a family scene's is: its leader and one member, whose pid it writes. */
async function group() {
  const file = join(scratch, `member-${children.length}`);
  const leader = spawn('sh', ['-c', `sleep 60 & echo $! > ${file}; exec sleep 60`], { stdio: 'ignore', detached: true });
  children.push(leader);
  groups.push(leader);
  await until(() => {
    try {
      return Number(readFileSync(file, 'utf8')) > 0;
    } catch {
      return false;
    }
  });
  return { leader, member: Number(readFileSync(file, 'utf8')) };
}
// A live process, never a zombie: the test's own observer, read from /proc on Linux (processIdentity) and through ps
// elsewhere, so the group test, which only watches, runs on macOS too.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform === 'linux') return processIdentity(pid) !== null;
  const ps = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
  return ps.status === 0 && ps.stdout.trim() !== '' && !ps.stdout.trim().startsWith('Z');
};

test("a group lane's restore signals the lane's own group while its leader runs, and refuses, recorded, when ownership cannot be shown", async () => {
  const desktop = new Desktop({ cua: 'unused', run: 'pidtest', reader: { async close() {} }, startActive: 0, nonce: 'n2' });
  const family = (pid, label) => {
    const s = { kind: 'family', family: 'gnome-text-editor', id: 7, pid, group: true, label };
    desktop.windows.push(s);
    return s;
  };
  try {
    // the lane's own group, its leader running: the whole group ends, through the leader's own pid
    const own = await group();
    const ownRecord = { pid: own.leader.pid, label: 'gte', start: '1', exited: false };
    own.leader.once('exit', () => (ownRecord.exited = true));
    const ownScene = family(own.leader.pid, 'gte-own');
    desktop.keepLaneSpawn(ownScene, own.leader, ownRecord);
    assert.equal(desktop.laneSceneRunning(ownScene), true);
    const closed = await desktop.closeLaneScene(ownScene);
    assert.equal(closed?.refused, undefined);
    assert.ok(await until(() => !running(own.leader) && !alive(own.member)), 'the leader and its member ended');
    assert.equal(desktop.windows.includes(ownScene), false);
    // the leader exited: the group id may name another's group now, so nothing is signalled, and the refusal recorded.
    // Its stand-in: a live group under the recorded pid, which must run on
    const foreign = await group();
    const goneScene = family(foreign.leader.pid, 'gte-gone');
    desktop.keepLaneSpawn(goneScene, { pid: foreign.leader.pid, kill: () => assert.fail('an exited leader is never signalled') }, { pid: foreign.leader.pid, label: 'gte', start: '1', exited: true });
    const refused = await desktop.closeLaneScene(goneScene);
    assert.match(refused?.refused ?? '', /exited/);
    assert.equal(running(foreign.leader), true, 'the group under the old leader pid was never signalled');
    assert.equal(alive(foreign.member), true);
    assert.equal(desktop.windows.includes(goneScene), false, "the run's end never signals it by its pid either");
    assert.deepEqual(desktop.skips.at(-1), { what: 'signal', window: '0x00000007', reason: refused.refused });
    // a process scene with no spawn bound to it: refused, recorded, nothing signalled
    const unbound = family(foreign.leader.pid, 'gte-unbound');
    const none = await desktop.closeLaneScene(unbound);
    assert.match(none?.refused ?? '', /no spawn of its own/);
    assert.equal(running(foreign.leader), true);
    assert.equal(desktop.skips.at(-1).reason, none.refused);
  } finally {
    endGroups();
    desktop.unhookStop();
    rmSync(desktop.dir, { recursive: true, force: true });
  }
});
