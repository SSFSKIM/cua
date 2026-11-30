// The hosted runner's attestation (scripts/hosted-sittings/runner.mjs): the record the runner's setup writes on the
// device, its checks, and what a harness concludes from it beside its controller's environment (meta.hosted).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {assertGithubHosted, deviceRecord, hostedRunOf as hostedRunOfAny, MOVE_REFUSED_OFF_HOSTED, MOVE_REFUSED_UNBOUND, moveRefusal, readRunnerRecord, runnerKey, runnerProblems, runnerRecord, runnerRecordPath, runnerText, venueFramesOf, venueTextEditViewOf, vmIdentity} from '../../scripts/hosted-sittings/runner.mjs';

const ENV = {RUNNER_ENVIRONMENT: 'github-hosted', ImageOS: 'macos26', ImageVersion: '20261117.0516.1', GITHUB_RUN_ID: '45144483807', GITHUB_RUN_ATTEMPT: '2'};
const INSTALL = {home: '/Users/runner/Library/Application Support/cua', release: '26.928.40906-darwin-arm64'};
const ENGINE = {bundle: '/Users/runner/Library/Application Support/cua/engine/cua Engine.app', build: '6f874040aa11bb22cc33dd44', engineVersion: '0.2.0'};
// The VM the setup ran on: its platform UUID and boot time, and the setup's own id.
const MACHINE = {platformUuid: '5F2C1A9E-1D2B-4C3D-8E4F-0123456789AB', bootedAt: '2026-11-23T09:58:12.000Z'};
const VM = {id: '3b1f0c8e-7d6a-4e2b-9c1d-5a4b3c2d1e0f', ...MACHINE};
// The device's venue reads, on a GitHub-hosted macOS runner (its own environment, as loopback.sh hands it the sessions),
// on the VM and boot the record names (#560).
const ON = {env: ENV, platform: 'darwin', vm: () => MACHINE};
const framesOf = (r, at = ON) => venueFramesOf(r, at), viewOf = (r, at = ON) => venueTextEditViewOf(r, at);
const record = (env = ENV, vm = VM) => runnerRecord(env, {install: INSTALL, engine: ENGINE, vm, now: () => Date.UTC(2026, 10, 23)});
// The harness reads its own VM, the controller's; here it is the setup's unless a test says otherwise.
const hostedRunOf = (r, env, options = {}) => hostedRunOfAny(r, env, {controllerVm: () => MACHINE, ...options});

test('the record names the image, the run and its attempt, the run\'s install and its engine build', () => {
  assert.deepEqual(record(), {kind: 'github-hosted', image: {name: 'macos26', version: '20261117.0516.1'}, run: {id: '45144483807', attempt: '2'},
    install: INSTALL, engine: ENGINE, vm: VM, writtenAt: '2026-11-23T00:00:00.000Z'});
  assert.deepEqual(runnerProblems(record()), []);
  assert.equal(runnerKey(record()), 'macos26 20261117.0516.1, run 45144483807 attempt 2, VM 3b1f0c8e-7d6a-4e2b-9c1d-5a4b3c2d1e0f');
  assert.equal(runnerText(record()), 'GitHub-hosted macos26 20261117.0516.1, run 45144483807 attempt 2, VM 3b1f0c8e-7d6a-4e2b-9c1d-5a4b3c2d1e0f; the run\'s install 26.928.40906-darwin-arm64 at /Users/runner/Library/Application Support/cua; its engine build 6f874040aa11 (cua 0.2.0)');
  assert.equal(runnerText(null), null);
});

test('a record is written only from a GitHub-hosted runner\'s own environment, every field present', () => {
  assert.throws(() => record({...ENV, RUNNER_ENVIRONMENT: 'self-hosted'}), /GitHub-hosted/);
  assert.throws(() => record({...ENV, GITHUB_RUN_ID: undefined}), /run\.id/);
  assert.throws(() => record({...ENV, ImageVersion: ''}), /image\.version/);
  assert.throws(() => runnerRecord(ENV, {install: {...INSTALL, home: 'relative'}, engine: ENGINE}), /install\.home/);
  assert.throws(() => runnerRecord(ENV, {install: INSTALL, engine: {...ENGINE, build: null}}), /engine\.build/);
  assert.match(runnerProblems({kind: 'github-hosted'}).join('; '), /image\.name.*run\.id.*vm\.id/);
  assert.throws(() => record(ENV, {...VM, platformUuid: null}), /vm\.platformUuid/);
});

test('one attempt\'s jobs are several VMs: the VM is the setup\'s own id, so two VMs of one attempt never share a key, and a controller on another VM refuses', () => {
  const other = record(ENV, {...VM, id: '9e8d7c6b-5a49-4382-a1b0-c9d8e7f6a5b4', platformUuid: '0F0F0F0F-1111-2222-3333-444455556666'});
  assert.notEqual(runnerKey(other), runnerKey(record()), 'sittings A and C of one dispatch share the run and its attempt');
  assert.throws(() => hostedRunOf(record(), ENV, {controllerVm: () => ({...MACHINE, platformUuid: '0F0F0F0F-1111-2222-3333-444455556666'})}), /written on another VM/);
  assert.throws(() => hostedRunOf(record(), ENV, {controllerVm: () => ({...MACHINE, bootedAt: '2026-11-23T11:00:00.000Z'})}), /written on another VM/);
  assert.throws(() => hostedRunOf(record(), ENV, {controllerVm: () => null}), /this controller's VM could not be read/);
});

test('the VM is read from the platform UUID and the boot time', () => {
  const answers = {'/usr/sbin/ioreg': '+-o J416cAP  <class IOPlatformExpertDevice>\n    "IOPlatformUUID" = "5F2C1A9E-1D2B-4C3D-8E4F-0123456789AB"\n',
    '/usr/sbin/sysctl': '{ sec = 1795427892, usec = 0 } Mon Nov 23 09:58:12 2026\n'};
  assert.deepEqual(vmIdentity({exec: cmd => answers[cmd]}), MACHINE);
  assert.equal(vmIdentity({exec: () => { throw new Error('no ioreg'); }}), null);
});

test('the guard refuses off a GitHub-hosted macOS runner, naming what it guards', () => {
  assert.throws(() => assertGithubHosted({}, 'darwin', 'the setup'), /^Error: the setup: refused: .*RUNNER_ENVIRONMENT=github-hosted/);
  assert.throws(() => assertGithubHosted(ENV, 'linux', 'the setup'), /macOS/);
  assert.doesNotThrow(() => assertGithubHosted(ENV, 'darwin', 'the setup'));
});

test('meta.hosted: a run is hosted when the device attests this very run and the controller runs on it', () => {
  assert.deepEqual(hostedRunOf(null, {}), {hosted: false, runner: null});
  assert.deepEqual(hostedRunOf(record(), ENV), {hosted: true, runner: record()});
  // The approved paths a harness was given must be the run's install, when it names them.
  assert.deepEqual(hostedRunOf(record(), ENV, {approvedRuntime: INSTALL.home, approvedEngine: ENGINE.bundle}).hosted, true);
});

test('the device reads its record: none, the record, or an unreadable one that is never "not hosted"', () => {
  const home = mkdtempSync(join(tmpdir(), 'hosted-runner-'));
  try {
    assert.equal(readRunnerRecord(home), null);
    mkdirSync(dirname(runnerRecordPath(home)), {recursive: true});
    writeFileSync(runnerRecordPath(home), JSON.stringify(record()));
    assert.deepEqual(readRunnerRecord(home), record());
    writeFileSync(runnerRecordPath(home), '{half');
    assert.deepEqual(readRunnerRecord(home), {error: 'not JSON'});
    assert.throws(() => hostedRunOf(readRunnerRecord(home), ENV), /not one: kind/);
  } finally { rmSync(home, {recursive: true, force: true}); }
});

test('meta.hosted is never guessed: every disagreement between the device and the controller refuses', () => {
  // A controller on a runner drives the runner itself: hosted, and unattested without the device's record.
  assert.deepEqual(hostedRunOf(null, ENV), {hosted: true, runner: null});
  assert.throws(() => hostedRunOf(record(), {}), /this controller is not on one/);
  assert.throws(() => hostedRunOf(record(), {...ENV, GITHUB_RUN_ID: '1'}), /run 45144483807 attempt 2, not this job's run 1 attempt 2/);
  assert.throws(() => hostedRunOf(record(), {...ENV, GITHUB_RUN_ATTEMPT: '3'}), /not this job's run 45144483807 attempt 3/);
  assert.throws(() => hostedRunOf({...record(), image: null}, ENV), /not one: image\.name/);
  assert.throws(() => hostedRunOf(record(), ENV, {approvedRuntime: '/Users/runner/other'}), /--approved-runtime \/Users\/runner\/other is not the run's install/);
  assert.throws(() => hostedRunOf(record(), ENV, {approvedEngine: '/tmp/cua Engine.app'}), /--approved-engine .* is not the run's engine/);
});

// Ruling 1169: the venue setup chose rides in the record, so the device's scenes launch at its frames and every lane
// keeps it as meta.venue, apart from the run's attestation.
test('the venue: kept in the record, handed out as its own block, its frames read by the device; none off a runner', () => {
  const venue = {frames: {chrome: {x: 22, y: 60, width: 800, height: 760}, finder: {x: 22, y: 80, width: 800, height: 520}}, differences: []};
  const withVenue = runnerRecord(ENV, {install: INSTALL, engine: ENGINE, vm: VM, venue, now: () => Date.UTC(2026, 10, 23)});
  assert.deepEqual(withVenue.venue, venue);
  assert.deepEqual(runnerProblems(withVenue), []);
  assert.deepEqual(hostedRunOf(withVenue, ENV), {hosted: true, runner: record(), venue});
  assert.deepEqual(hostedRunOf(record(), ENV), {hosted: true, runner: record()}, 'a record with no venue gives none');
  assert.deepEqual(framesOf(withVenue), venue.frames);
  // A frame that is not one is dropped (that scene keeps its own); no record, or one with no venue, is no venue.
  assert.deepEqual(framesOf({...record(), venue: {frames: {chrome: {x: 1, y: 2, width: 0, height: 600}, electron: {x: 'a'}, finder: venue.frames.finder}}}), {finder: venue.frames.finder});
  for (const none of [null, {error: 'not JSON'}, record()]) assert.equal(framesOf(none), null);
  // A record that does not attest a GitHub-hosted runner names no venue, whatever it holds: the mini's frames stay.
  for (const unattested of [{venue}, {...withVenue, kind: 'self-hosted'}, {...withVenue, run: {id: 'x', attempt: '1'}}]) assert.equal(framesOf(unattested), null);
});

// The TextEdit scene document's view size the venue declares (ruling 1169; ./venue.mjs TEXTEDIT_DOCUMENT_VIEW), which
// the device's `up textedit` writes into the run's RTF: whole positive points, or none (the mini's document).
test('the venue\'s TextEdit document view: whole positive points read by the device; anything else, or no venue, is none', () => {
  const view = {width: 480, height: 792};
  assert.deepEqual(viewOf({...record(), venue: {frames: {}, textEditDocument: {view, sha256: {}}}}), view);
  for (const bad of [{width: 0, height: 792}, {width: 480.5, height: 792}, {width: 480}, {width: '480', height: 792}, null]) {
    assert.equal(viewOf({...record(), venue: {textEditDocument: {view: bad}}}), null, JSON.stringify(bad));
  }
  for (const none of [null, {error: 'not JSON'}, record(), {...record(), venue: {frames: {}}}]) assert.equal(viewOf(none), null);
  // Unattested (no hosted attestation, as a hand-made record on the mini): none, so the mini's bytes are written.
  assert.equal(viewOf({venue: {frames: {}, textEditDocument: {view}}}), null);
  assert.equal(viewOf({...record(), kind: 'self-hosted', venue: {textEditDocument: {view}}}), null);
  // Off a GitHub-hosted runner (the mini, whose sshd hands a session no RUNNER_ENVIRONMENT), even an attested record
  // names no venue: the device checks its own environment at the point of use, not the record alone.
  const attested = {...record(), venue: {frames: {finder: {x: 22, y: 80, width: 800, height: 520}}, textEditDocument: {view}}};
  assert.deepEqual([framesOf(attested).finder, viewOf(attested)], [{x: 22, y: 80, width: 800, height: 520}, view]);
  for (const off of [{env: {}, platform: 'darwin'}, {env: {RUNNER_ENVIRONMENT: 'self-hosted'}, platform: 'darwin'}, {env: ENV, platform: 'linux'}]) {
    assert.deepEqual([framesOf(attested, off), viewOf(attested, off)], [null, null], JSON.stringify(off));
  }
});

// #560, test 5: the sitting's own reads of the record (scripts/hosted-sittings.mjs: sitting.md's venue, read-back and
// key-window rows; the scratch document's command, ./scratch-textedit.mjs) read the record under $HOME through
// deviceRecord, bound to the VM: a record from another VM or boot, or a machine unread, is no record of this machine,
// with why; no record at all is told apart (`present`); and nothing is written.
test('#560: the sitting\'s reads of the record (deviceRecord) bind it to this VM and boot, and say why one does not bind', () => {
  const home = mkdtempSync(join(tmpdir(), 'runner-home-'));
  try {
    const at = vm => ({home, env: ENV, platform: 'darwin', vm});
    assert.deepEqual(deviceRecord(at(() => MACHINE)), {record: null, why: 'no runner record on this machine', present: false});
    const venue = {frames: {finder: {x: 22, y: 80, width: 800, height: 520}}, keyWindowTrust: {trusted: true}};
    mkdirSync(dirname(runnerRecordPath(home)), {recursive: true});
    writeFileSync(runnerRecordPath(home), JSON.stringify({...record(), venue}));
    for (const [vm, why] of [[() => ({...MACHINE, platformUuid: 'another'}), /written on another VM or in another boot/], [() => ({...MACHINE, bootedAt: '2026-11-24T00:00:00.000Z'}), /written on another VM or in another boot/],
      [() => null, /this machine's identity \(its platform UUID and boot time\) could not be read/]]) {
      const read = deviceRecord(at(vm));
      assert.deepEqual([read.record, read.present], [null, true]);
      assert.match(read.why, why);
    }
    assert.match(deviceRecord({...at(() => MACHINE), env: {}}).why, /not on a GitHub-hosted macOS runner/);
    assert.deepEqual(deviceRecord(at(() => MACHINE)), {record: {...record(), venue}, why: null, present: true});
    assert.deepEqual(readdirSync(home, {recursive: true}).sort(), ['.local', '.local/share', '.local/share/cua-hosted', '.local/share/cua-hosted/runner.json'], 'nothing written');
    writeFileSync(runnerRecordPath(home), 'not json');
    assert.match(deviceRecord(at(() => MACHINE)).why, /not a hosted runner's record/);
  } finally {
    rmSync(home, {recursive: true, force: true});
  }
  // Every read of the record in the sitting's script goes through it: no raw venue read is left.
  const source = readFileSync(new URL('../../scripts/hosted-sittings.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /readRunnerRecord\([^)]*\)\?\.venue/);
  assert.match(source, /= deviceRecord\(\)/);
});

// The whole-branch review's scalpel-2#5: every write after setup (a window moved, a panel cancelled, a field emptied:
// moveRefusal's callers) is bound to the machine and the boot the device's record names (#560), not to the hosted
// marker alone; off a hosted runner it is refused before the record is asked.
test('#560: a post-setup write is refused unless the device\'s record is this VM\'s and boot\'s; off a hosted runner before the record is read', () => {
  const bound = {record: {...record()}, why: null, present: true};
  const unbound = {record: null, why: 'written on another VM or in another boot', present: true};
  const on = binding => ({env: ENV, platform: 'darwin', binding: () => binding});
  assert.equal(moveRefusal(on(bound), null), null);
  assert.deepEqual(moveRefusal(on(unbound), {x: 1, y: 2, width: 3, height: 4}),
    {requested: {x: 1, y: 2, width: 3, height: 4}, readBack: null, matched: false, exitStatus: null, refused: `${MOVE_REFUSED_UNBOUND}: written on another VM or in another boot`});
  assert.match(moveRefusal(on({record: null, why: 'no runner record on this machine', present: false}), null).refused, /\(#560\): no runner record on this machine$/);
  assert.equal(moveRefusal({env: {}, platform: 'darwin', binding: () => assert.fail('the record is not asked off a hosted runner')}, null).refused, MOVE_REFUSED_OFF_HOSTED);
  // With no binding given, the device's own record under its home is read: a home with none refuses.
  const home = mkdtempSync(join(tmpdir(), 'runner-home-'));
  try {
    assert.match(moveRefusal({env: ENV, platform: 'darwin', home, vm: () => MACHINE}, null).refused, /no runner record on this machine/);
    mkdirSync(dirname(runnerRecordPath(home)), {recursive: true});
    writeFileSync(runnerRecordPath(home), JSON.stringify(record()));
    assert.equal(moveRefusal({env: ENV, platform: 'darwin', home, vm: () => MACHINE}, null), null);
    assert.match(moveRefusal({env: ENV, platform: 'darwin', home, vm: () => ({...MACHINE, bootedAt: '2026-11-24T00:00:00.000Z'})}, null).refused, /written on another VM or in another boot/);
  } finally { rmSync(home, {recursive: true, force: true}); }
});
