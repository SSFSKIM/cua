// Sitting D's neutral front (scripts/hosted-sittings/neutral-front.mjs; ruling 1141): after the scratch warm-up's
// watch-only wait, Finder activated by its bundle's running process, so the TextEdit fixture does not start with
// replayd's alert in front (its hand-back step is BLOCKED by design when it does). Nothing touches an alert window: the
// alert windows are read before and after, and any change fails the step closed. All with doubles.
import assert from 'node:assert/strict';
import test from 'node:test';
import {decodeRawWindows, FINDER_BUNDLE, frontToFinder} from '../../scripts/hosted-sittings/neutral-front.mjs';

const HOSTED = {RUNNER_ENVIRONMENT: 'github-hosted'};
const UNC = {pid: 2377, bundleId: 'com.apple.UserNotificationCenter'};
const FINDER = {pid: 424, bundleId: FINDER_BUNDLE};
const alert = (number, x, y = 244) => ({ownerPid: 2377, ownerBundleId: UNC.bundleId, layer: 8, number, name: null, bounds: {x, y, width: 260, height: 364}});
const ALERTS = [alert(60, 893), alert(33, 830), alert(105, 440, 488)];

function deps({fronts = [UNC, UNC, FINDER], lists = [ALERTS, ALERTS], activated = true} = {}) {
  const calls = [];
  let t = 0;
  return {calls, deps: {env: HOSTED, platform: 'darwin', binding: () => ({record: {kind: 'github-hosted'}, why: null, present: true}), now: () => t, sleep: async ms => { t += ms; }, waitMs: 1000, pollMs: 100,
    frontmost: () => fronts.length > 1 ? fronts.shift() : fronts[0], windows: () => { calls.push('windows'); return lists.shift(); },
    finderPid: () => 424, activate: pid => { calls.push(`activate ${pid}`); return activated ? {activated: true} : {activated: false, reason: 'the activation was refused'}; }}};
}

test('the alert in front: Finder activated once by its pid, takes the front, the alert windows unchanged: ok', async () => {
  const {calls, deps: d} = deps();
  const out = await frontToFinder(d);
  assert.deepEqual(calls, ['windows', 'activate 424', 'windows']);
  assert.deepEqual([out.ok, out.tookFront, out.front.before, out.front.after], [true, true, UNC, FINDER]);
  assert.deepEqual(out.alerts.before.map(w => w.number), [60, 33, 105]);
  assert.equal(out.alerts.unchanged, true);
  assert.match(out.detail, /Finder took the front.*3 alert windows unchanged/);
});

// #560 (the whole-branch review's scalpel-2#5): the activation is a write after setup, bound to the machine and the boot
// the device's record names; a record of another VM or boot, or none, activates nothing and reads nothing, failed closed.
test('#560: with the runner record not this machine\'s and this boot\'s, nothing is read or activated, failed closed', async () => {
  for (const why of ['written on another VM or in another boot', 'no runner record on this machine']) {
    const {calls, deps: d} = deps();
    const out = await frontToFinder({...d, binding: () => ({record: null, why, present: why !== 'no runner record on this machine'}), frontmost: () => assert.fail('the front is not read')});
    assert.deepEqual(calls, [], 'no window list read, no activation');
    assert.deepEqual([out.ok, out.activation], [false, {asked: false, reason: `the runner record is not this machine's and this boot's (#560): ${why}`}]);
    assert.match(out.detail, /^the runner record is not this machine's and this boot's \(#560\): .*: nothing was activated, failed closed$/);
  }
});

test('Finder not taking the front is recorded and the step goes on: one activation, no retry', async () => {
  const {calls, deps: d} = deps({fronts: [UNC], activated: false});
  const out = await frontToFinder(d);
  assert.deepEqual(calls.filter(c => c.startsWith('activate')), ['activate 424']);
  assert.deepEqual([out.ok, out.tookFront, out.activation.activated], [true, false, false]);
  assert.match(out.detail, /Finder did not take the front/);
});

test('an alert window that appeared, vanished or moved fails the step closed, naming it', async () => {
  for (const [after, why] of [[[...ALERTS, alert(120, 469, 517)], /120 appeared/], [ALERTS.slice(1), /60 vanished/], [[alert(60, 900), ...ALERTS.slice(1)], /60 moved/]]) {
    const out = await frontToFinder(deps({lists: [ALERTS, after]}).deps);
    assert.equal(out.ok, false);
    assert.equal(out.alerts.unchanged, false);
    assert.match(out.detail, why);
  }
  const unread = await frontToFinder(deps({lists: [ALERTS, null]}).deps);
  assert.deepEqual([unread.ok, unread.alerts.unchanged], [false, null]);
  assert.match(unread.detail, /unread/);
  // A frame unread after is unread, never unchanged.
  const frameless = await frontToFinder(deps({lists: [ALERTS, [{...alert(60, 893), bounds: null}, ...ALERTS.slice(1)]]}).deps);
  assert.deepEqual([frameless.ok, frameless.alerts.unchanged], [false, null]);
});

test('the alert windows unread before: refused with no activation, failed closed (the list, or any frame in it)', async () => {
  for (const before of [null, [{...alert(60, 893), bounds: null}, ...ALERTS.slice(1)]]) {
    const {calls, deps: d} = deps({lists: [before, ALERTS]});
    const out = await frontToFinder(d);
    assert.deepEqual(calls, ['windows'], 'nothing activated, nothing read after');
    assert.deepEqual([out.ok, out.activation.asked, out.alerts.unchanged], [false, false, null]);
    assert.match(out.detail, /unread before the activation.*nothing was activated, failed closed/);
  }
});

test('Finder already in front: nothing is activated', async () => {
  const {calls, deps: d} = deps({fronts: [FINDER]});
  const out = await frontToFinder(d);
  assert.deepEqual(calls, ['windows', 'windows']);
  assert.deepEqual([out.ok, out.tookFront, out.activation], [true, true, {asked: false, reason: 'Finder was already in front'}]);
});

test('refused off a GitHub-hosted runner before any reading or activation', async () => {
  for (const [env, platform] of [[{}, 'darwin'], [HOSTED, 'linux']]) {
    const {calls, deps: d} = deps();
    await assert.rejects(frontToFinder({...d, env, platform}), /refused/);
    assert.deepEqual(calls, []);
  }
});

// The layer that used to discard (system-windows.swift dropped an entry whose bounds it could not decode): the Finder
// step reads the list raw and decodes it here, so such an alert reaches it with its frame unread, and it refuses.
const rawEntry = (number, bounds, extra = {}) => ({ownerPid: 2377, ownerName: 'UserNotificationCenter', ownerBundleId: UNC.bundleId, layer: 8, number, name: null, alpha: 1,
  rawBounds: bounds && {X: bounds.x, Y: bounds.y, Width: bounds.width, Height: bounds.height}, ...extra});
const RAW = (...windows) => ({at: 1, raw: true, displays: [], windows});

test('a raw reading with one undecodable alert bound reaches the Finder step as unread, and it refuses with nothing activated', async () => {
  const reading = RAW(rawEntry(60, {x: 893, y: 244, width: 260, height: 364}), rawEntry(105, null), rawEntry(33, {x: 830, y: 188, width: 260, height: 348}));
  const decoded = decodeRawWindows(reading);
  assert.deepEqual(decoded.map(w => [w.number, w.bounds === null]), [[60, false], [105, true], [33, false]]);
  const {calls, deps: d} = deps();
  const out = await frontToFinder({...d, windows: () => { calls.push('windows'); return decodeRawWindows(reading); }});
  assert.deepEqual(calls, ['windows']);
  assert.deepEqual([out.ok, out.activation.asked], [false, false]);
  assert.match(out.detail, /unread before the activation \(a frame\)/);
  // A half-read bounds dictionary is unread too.
  assert.equal(decodeRawWindows(RAW(rawEntry(105, null, {rawBounds: {X: 440, Y: 488, Width: null, Height: 364}})))[0].bounds, null);
});

test('the raw decoding keeps the default reading\'s filters and says unread for an entry it cannot identify', () => {
  const full = rawEntry(60, {x: 893, y: 244, width: 260, height: 364});
  assert.deepEqual(decodeRawWindows(RAW(full)), [{ownerPid: 2377, ownerName: 'UserNotificationCenter', ownerBundleId: UNC.bundleId, layer: 8, number: 60, name: null, bounds: {x: 893, y: 244, width: 260, height: 364}}]);
  assert.deepEqual(decodeRawWindows(RAW(full, rawEntry(61, {x: 0, y: 0, width: 1, height: 30}), rawEntry(62, {x: 0, y: 0, width: 50, height: 50}, {alpha: 0}))).map(w => w.number), [60], 'a 1-point or transparent window dropped, as before');
  assert.equal(decodeRawWindows(RAW(full, rawEntry(null, null))), null, 'an entry with no number: the whole list unread');
  assert.equal(decodeRawWindows(RAW(full, {...full, ownerPid: null})), null);
  assert.equal(decodeRawWindows({windows: [full]}), null, 'a reading not taken raw is not decoded as one');
  assert.equal(decodeRawWindows({raw: true, windows: null}), null);
});
