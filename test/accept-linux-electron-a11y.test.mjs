// The pure pieces of #228's acceptance driver (scripts/accept/linux-electron-a11y.mjs): how it reads the bus monitor,
// tells its own markers from an application's requests, and reads gdbus's replies. A count of zero between two
// markers is the evidence of a screenshot that asked nothing, so a misread here would pass that check silently.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {boolOf, execField, foldMonitorLine, isMarker, offTheBusSentence, registryNames, requestsBetween, restoreProblems, runProof, switchProblems, uintOf}
  from '../scripts/accept/linux-electron-a11y.mjs';

const DRIVER = fileURLToPath(new URL('../scripts/accept/linux-electron-a11y.mjs', import.meta.url));

const call = (sender, destination, path, iface, member) =>
  `method call time=1764358000.123456 sender=${sender} -> destination=${destination} serial=7 path=${path}; interface=${iface}; member=${member}`;
const MARK = call(':1.40', 'org.a11y.atspi.Registry', '/org/a11y/atspi/accessible/root', 'org.a11y.atspi.Accessible', 'GetAttributes');

function fold(lines) {
  const messages = [];
  for (const line of lines) foldMonitorLine(messages, line);
  return messages;
}

test('a monitor line becomes a message with its fields, and its string arguments join it', () => {
  const [get] = fold([call(':1.9', ':1.5', '/org/a11y/atspi/accessible/root', 'org.freedesktop.DBus.Properties', 'Get'),
    '   string "org.a11y.atspi.Application"', '   string "ToolkitName"', 'method return time=1.0 sender=:1.5 -> destination=:1.9 serial=8 reply_serial=7']);
  assert.deepEqual(get, {type: 'method call', sender: ':1.9', destination: ':1.5', path: '/org/a11y/atspi/accessible/root',
    interface: 'org.freedesktop.DBus.Properties', member: 'Get', args: ['org.a11y.atspi.Application', 'ToolkitName']});
});

test('only a GetAttributes to the registry\'s own object is a marker; the same call to an application is a request', () => {
  const [mark, ask] = fold([MARK, call(':1.9', ':1.5', '/org/a11y/atspi/accessible/root', 'org.a11y.atspi.Accessible', 'GetAttributes')]);
  assert.equal(isMarker(mark), true);
  assert.equal(isMarker(ask), false);
});

test('between two markers: every GetAttributes and GetRelationSet that is not a marker, and nothing else', () => {
  const messages = fold([MARK,
    call(':1.9', ':1.5', '/org/a11y/atspi/accessible/root', 'org.freedesktop.DBus.Properties', 'Get'),
    call(':1.9', ':1.5', '/org/a11y/atspi/accessible/root', 'org.a11y.atspi.Accessible', 'GetAttributes'),
    'method return time=1.0 sender=:1.5 -> destination=:1.9 serial=9 reply_serial=8',
    call(':1.9', ':1.5', '/org/a11y/atspi/accessible/2', 'org.a11y.atspi.Accessible', 'GetRelationSet'),
    MARK,
    call(':1.9', ':1.5', '/org/a11y/atspi/accessible/root', 'org.a11y.atspi.Accessible', 'GetAttributes')]);
  const marks = messages.flatMap((m, i) => (isMarker(m) ? [i] : []));
  assert.deepEqual(marks, [0, 5]);
  assert.deepEqual(requestsBetween(messages, marks[0], marks[1]), [
    {sender: ':1.9', destination: ':1.5', path: '/org/a11y/atspi/accessible/root', member: 'GetAttributes'},
    {sender: ':1.9', destination: ':1.5', path: '/org/a11y/atspi/accessible/2', member: 'GetRelationSet'}]);
  assert.deepEqual(requestsBetween(messages, 0, 0), [], 'nothing between a marker and itself');
});

test('gdbus replies: the registry\'s children, a process id and a switch', () => {
  assert.deepEqual(registryNames("([(':1.5', objectpath '/org/a11y/atspi/accessible/root'), (':1.12', '/org/a11y/atspi/accessible/root')],)"), [':1.5', ':1.12']);
  assert.deepEqual(registryNames("([(':1.5', '/org/a11y/atspi/accessible/root')],)"), [':1.5']);
  assert.deepEqual(registryNames('([],)'), []);
  assert.deepEqual(registryNames('(@a(so) [],)'), [], 'an empty listing, as gdbus types it');
  // A reply it cannot read whole is no listing, never an empty one: "not on the bus" must not pass on a misread.
  for (const reply of ['', 'Error: GDBus.Error:org.freedesktop.DBus.Error.ServiceUnknown', "([(':1.5', objectpath '/a'), (':1.6', 7)],)"])
    assert.equal(registryNames(reply), null, reply);
  assert.equal(uintOf('(uint32 4242,)'), 4242);
  assert.equal(uintOf(''), null);
  assert.deepEqual([boolOf('(<true>,)'), boolOf('(<false>,)'), boolOf('')], [true, false, null]);
});

test('the off-the-bus sentence names the app, as the ticket words it', () => {
  assert.equal(offTheBusSentence('cua-electron-fixture'),
    'No accessibility tree: cua-electron-fixture, an Electron app by its window\'s role, is not on the accessibility bus, which it joins only as it starts; start it again with launch_app to get its elements.');
});

// The whole-branch review's P5: the fixture's arguments go into a desktop entry's Exec field, where a space splits an
// argument and a `%` starts a field code. Each argument is written by the Desktop Entry rules: `%` doubled, an argument
// with a reserved character double-quoted with `"`, `` ` ``, `$` and `\` escaped inside, and the value's own backslash
// escape applied over the whole.
test('a desktop entry\'s Exec field: each argument as the Desktop Entry rules spell it', () => {
  assert.equal(execField(['/usr/bin/electron', '/opt/fixture']), '/usr/bin/electron /opt/fixture');
  assert.equal(execField(['/tmp/a b/electron', '--data=/run/x 100%']), '"/tmp/a b/electron" "--data=/run/x 100%%"');
  assert.equal(execField(['/p/50%']), '/p/50%%', 'a % alone is doubled, never quoted for it');
  assert.equal(execField(['say "hi" $HOME `x` \\n']), '"say \\\\"hi\\\\" \\\\$HOME \\\\`x\\\\` \\\\\\\\n"');
  for (const bad of ['a\nb', 'a\tb', '']) assert.throws(() => execField([bad]), /cannot be written in an Exec field/, JSON.stringify(bad));
});

// The whole-branch review's P1: a nonzero DISPLAY does not make the session bus or the home the run's own. The driver
// takes linux-runtime-env.sh's proof (CUA_ACCEPT_RUN, and the display and session bus it recorded there) before it
// reads or writes any setting.
test('the run\'s proof: the environment linux-runtime-env.sh made, its display, bus and homes, or the problems', () => {
  const files = {'/r/env/display': ':99\n', '/r/env/session-bus': 'unix:path=/tmp/dbus-x,guid=1\n'};
  const read = path => { if (!Object.hasOwn(files, path)) throw new Error('ENOENT'); return files[path]; };
  const env = {CUA_ACCEPT_RUN: '/r', DISPLAY: ':99', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/tmp/dbus-x,guid=1', HOME: '/r/user', XDG_RUNTIME_DIR: '/r/xdg-runtime',
    CUA_HOME: '/r/user/.local/share/cua'};
  const realpath = path => path;
  const proof = options => runProof({realpath, ...options});
  assert.deepEqual(proof({env, read}), []);
  assert.deepEqual(proof({env, read, homes: ['/r/base-home']}), []);
  assert.match(proof({env: {...env, CUA_ACCEPT_RUN: undefined}, read}).join('; '), /not inside linux-runtime-env\.sh/);
  assert.match(proof({env: {...env, DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus'}, read}).join('; '), /session bus .* is not the one linux-runtime-env\.sh started/);
  assert.match(proof({env: {...env, DISPLAY: ':0'}, read}).join('; '), /display ":0"/);
  assert.match(proof({env: {...env, HOME: '/home/someone'}, read}).join('; '), /HOME \/home\/someone is not the run's/);
  assert.match(proof({env: {...env, XDG_RUNTIME_DIR: '/run/user/1000'}, read}).join('; '), /XDG_RUNTIME_DIR/);
  assert.match(proof({env: {...env, CUA_HOME: '/home/someone/.local/share/cua'}, read}).join('; '), /CUA_HOME .* is not inside the run/);
  assert.match(proof({env, read, homes: ['/elsewhere']}).join('; '), /\/elsewhere resolves to \/elsewhere, which is not inside the run/);
  assert.match(proof({env, read: () => { throw new Error('ENOENT'); }}).join('; '), /recorded no display/);
  // #228's re-review (P2): containment by the real path, not the spelling. A home the run spells but that resolves
  // elsewhere (a link to a shared install), or that cannot be resolved, is not the run's.
  const linked = path => (path.startsWith('/r/base-home') ? path.replace('/r/base-home', '/shared/cua') : path);
  assert.match(runProof({env, read, homes: ['/r/base-home'], realpath: linked}).join('; '), /the home \/r\/base-home resolves to \/shared\/cua, which is not inside the run \/r/);
  assert.match(runProof({env, read, realpath: path => { if (path === env.CUA_HOME) throw new Error('ENOENT'); return path; }}).join('; '), /CUA_HOME .* cannot be resolved/);
});

test('the run\'s proof resolves a symlinked base home on disk: one leading out of the run is refused', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'cua-t5-homes-')));
  try {
    const run = join(root, 'run');
    for (const dir of ['env', 'user/.local/share/cua', 'xdg-runtime']) mkdirSync(join(run, dir), {recursive: true});
    mkdirSync(join(root, 'shared-install'));
    symlinkSync(join(root, 'shared-install'), join(run, 'base-home'));
    mkdirSync(join(run, 'own-base-home'));
    writeFileSync(join(run, 'env', 'display'), ':99\n');
    writeFileSync(join(run, 'env', 'session-bus'), 'unix:path=/tmp/dbus-y\n');
    const env = {CUA_ACCEPT_RUN: run, DISPLAY: ':99', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/tmp/dbus-y', HOME: join(run, 'user'), XDG_RUNTIME_DIR: join(run, 'xdg-runtime'),
      CUA_HOME: join(run, 'user', '.local', 'share', 'cua')};
    const read = path => readFileSync(path, 'utf8');
    assert.deepEqual(runProof({env, read, homes: [join(run, 'own-base-home')]}), []);
    assert.match(runProof({env, read, homes: [join(run, 'base-home')]}).join('; '), /base-home resolves to .*shared-install, which is not inside the run/);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

// #228's re-review (P2): a switch whose first value is unknown cannot be put back, so the driver changes neither; and a
// last read that failed is a failed restore, never null equal to null.
test('the switches: both first values must be booleans, and a restore holds only when both read back as found', () => {
  assert.deepEqual(switchProblems({IsEnabled: true, ScreenReaderEnabled: false}), []);
  assert.match(switchProblems({IsEnabled: null, ScreenReaderEnabled: false}).join('; '), /IsEnabled could not be read \(null\)/);
  assert.match(switchProblems({IsEnabled: true, ScreenReaderEnabled: undefined}).join('; '), /ScreenReaderEnabled could not be read/);
  assert.deepEqual(restoreProblems({IsEnabled: true, ScreenReaderEnabled: false}, {IsEnabled: true, ScreenReaderEnabled: false}), []);
  assert.match(restoreProblems({IsEnabled: true, ScreenReaderEnabled: false}, {IsEnabled: false, ScreenReaderEnabled: false}).join('; '), /IsEnabled was found true and left false/);
  assert.match(restoreProblems({IsEnabled: true, ScreenReaderEnabled: false}, {IsEnabled: null, ScreenReaderEnabled: false}).join('; '), /IsEnabled could not be read back/);
  assert.match(restoreProblems({IsEnabled: null, ScreenReaderEnabled: false}, {IsEnabled: null, ScreenReaderEnabled: false}).join('; '), /IsEnabled could not be read back/, 'null is never restored');
});

// Without the proof the driver refuses before it reads or writes a setting: no gdbus, dbus-send or dbus-monitor runs.
test('without the proof the driver refuses before any bus tool runs, and writes a failing report', () => {
  // An apostrophe in the scratch's name: the stubs take the log's path as data, from their environment, so any path works.
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), "cua-t5-proof-it's-")));
  try {
    const bin = join(scratch, 'bin');
    mkdirSync(bin);
    const log = join(scratch, 'calls.log');
    for (const tool of ['gdbus', 'dbus-send', 'dbus-monitor']) writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> "$CALLS_LOG"\nexit 0\n`, {mode: 0o755});
    const out = join(scratch, 'report.json');
    const env = {PATH: `${bin}:${process.env.PATH}`, HOME: scratch, DISPLAY: ':57', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus', CUA_T5_ELECTRON: '/bin/true', CALLS_LOG: log};
    // positive control: a stub that is called logs the call, so an empty log below means no call
    spawnSync(join(bin, 'gdbus'), ['control'], {env});
    assert.equal(readFileSync(log, 'utf8'), 'gdbus control\n');
    rmSync(log);
    const run = spawnSync(process.execPath, [DRIVER, '--out', out], {encoding: 'utf8', env, timeout: 30_000});
    assert.equal(run.status, 1, run.stderr);
    assert.equal(existsSync(log), false, existsSync(log) ? readFileSync(log, 'utf8') : '');
    const report = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(report.status, 'FAIL');
    assert.deepEqual(report.scenarios, []);
    assert.match(report.preconditions.join('; '), /not inside linux-runtime-env\.sh/);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
});
