// The hosted kit's TextEdit identity (scripts/hosted-sittings/textedit-process.mjs): a pid is TextEdit by the bundle id
// LaunchServices reads from the running process, and the same process by its launch time. Doubles only.
import assert from 'node:assert/strict';
import test from 'node:test';
import {processIdentity, signalRefusal} from '../../scripts/hosted-sittings/textedit-process.mjs';

test('a pid\'s identity: the bundle id from lsappinfo (either spelling) and the launch time; a gone pid has none', () => {
  const asked = [];
  const exec = (cmd, args) => { asked.push([cmd, ...args]); return '[ NULL ]  ASN:0x0-0x42042:\n    bundleID="com.apple.TextEdit"\n'; };
  assert.deepEqual(processIdentity(600, {exec, launch: () => 1000}), {bundleId: 'com.apple.TextEdit', launchedAt: 1000});
  assert.deepEqual(asked, [['/usr/bin/lsappinfo', 'info', '-only', 'bundleid', '600']]);
  assert.deepEqual(processIdentity(600, {exec: () => '"CFBundleIdentifier"="com.apple.TextEdit"', launch: () => 1000}).bundleId, 'com.apple.TextEdit');
  assert.deepEqual(processIdentity(600, {exec: () => '', launch: () => 1000}), {bundleId: null, launchedAt: 1000}, 'a process LaunchServices does not know as an app');
  assert.equal(processIdentity(600, {exec: () => assert.fail('not asked'), launch: () => null}), null);
});

test('a signal goes only to TextEdit by bundle id, still the process first read', () => {
  const te = at => () => ({bundleId: 'com.apple.TextEdit', launchedAt: at});
  assert.equal(signalRefusal(600, {launchedAt: 1000}, {identity: te(1000)}), null);
  assert.equal(signalRefusal(600, null, {identity: te(1000)}), 'its first reading was unreadable', 'only the same process first observed: none observed, no signal');
  assert.equal(signalRefusal(600, {launchedAt: 1000}, {identity: te(2000)}), 'not the process first read (its launch time changed)');
  assert.equal(signalRefusal(600, {launchedAt: 1}, {identity: () => ({bundleId: 'com.apple.UserNotificationCenter', launchedAt: 1})}), 'not TextEdit (com.apple.UserNotificationCenter)');
  assert.equal(signalRefusal(600, {launchedAt: 1}, {identity: () => null}), 'gone or unreadable');
});
