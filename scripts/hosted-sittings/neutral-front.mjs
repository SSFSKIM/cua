// Sitting D's neutral front (#117 M5; ruling 1141): a step after the scratch warm-up's watch-only wait that activates
// Finder, a neutral app, so the TextEdit fixture does not start with replayd's capture alert in front. Setup's vendor
// warm-up leaves UserNotificationCenter in front, and D's scratch warm-up raises one more alert; the fixture's hand-back
// step is BLOCKED by design when the alert was in front before its run (../accept/textedit.mjs frontStep, rulings 1136
// and 1141), which fails D's acceptance check. An activation takes the front from an alert already up (H0 (ii)).
//
// Under ruling 1141 the step activates a neutral app and leaves every alert as it is: Finder's running process is
// activated by its pid (../repl-parity/activate-process.swift, NSRunningApplication's activate, after checking its
// bundle id; never a click, a key or an Accessibility action, and never aimed at an alert window). Nothing answers,
// dismisses or moves an alert. The alert windows are read before and after, and any change (one appeared, vanished or
// moved) fails the step closed, saying so: it would mean something touched an alert. An unread list, or an alert whose
// frame went unread, is a change not ruled out, so it fails closed too; read so before the activation, nothing is
// activated. Finder not taking the front is recorded and the step goes on (it passes), with one activation and no
// retry: the fixture then reads as it reads. Hosted only, checked before anything is read or activated, and only on the
// machine and in the boot the device's runner record names (#560, ./runner.mjs deviceRecord), else failed closed. D's
// plan makes accept-native and textedit up need this step's PASS, so a fail-closed step stops the work after it. The
// window list is read raw (system-windows.swift --raw, decodeRawWindows), so an alert whose bounds cannot be decoded is kept with
// its frame unread rather than dropped, and refuses.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {FRONTMOST_PROCESS_SCRIPT, parseFrontmostProcess} from '../accept/key-guard.mjs';
import {assertGithubHosted, deviceRecord} from './runner.mjs';
import {alertWindows} from './warm-up.mjs';

export const FINDER_BUNDLE = 'com.apple.finder';
const ACTIVATE_SCRIPT = fileURLToPath(new URL('../repl-parity/activate-process.swift', import.meta.url));
const SYSTEM_WINDOWS_SCRIPT = fileURLToPath(new URL('../native-matrix/system-windows.swift', import.meta.url));
// The bounded read of the front after the activation, which completes asynchronously.
export const FRONT_WAIT_MS = 3_000, FRONT_POLL_MS = 100;

const tryRead = read => { try { return read() ?? null; } catch { return null; } };
const sleepFor = ms => new Promise(resolve => setTimeout(resolve, ms));
const rectText = b => (b ? `${b.x},${b.y} ${b.width}x${b.height}` : 'unbounded');
const sameRect = (a, b) => ['x', 'y', 'width', 'height'].every(k => a?.[k] === b?.[k]);
const isRect = b => Boolean(b) && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(b[k]));
// A reading of the alert windows that can be compared: a list, every frame in it read.
const readWhole = list => Array.isArray(list) && list.every(w => isRect(w.bounds));

// The alert windows' changes between two readings (alertWindows' entries). -> [change] (empty: unchanged), or null when
// either went unread, the list or any frame in it.
export function alertChanges(before, after) {
  if (!readWhole(before) || !readWhole(after)) return null;
  const byNumber = new Map(after.map(w => [w.number, w]));
  const changes = before.flatMap(w => {
    const now = byNumber.get(w.number);
    if (!now) return [`alert ${w.number} vanished`];
    return sameRect(w.bounds, now.bounds) ? [] : [`alert ${w.number} moved (${rectText(w.bounds)} -> ${rectText(now.bounds)})`];
  });
  const known = new Set(before.map(w => w.number));
  return [...changes, ...after.filter(w => !known.has(w.number)).map(w => `alert ${w.number} appeared (${rectText(w.bounds)})`)];
}

// system-windows.swift --raw's reading -> the window list as the default reading gives it, decoded here so nothing is
// lost: an entry with no pid or number cannot be identified, so the whole list is unread (null); one with alpha 0, or
// bounds decoded at 1 point or less, is dropped as the default reading drops it; one whose bounds cannot be decoded is
// kept with `bounds` null, unread. -> [window] | null.
const finite = v => typeof v === 'number' && Number.isFinite(v);
export function decodeRawWindows(reading) {
  if (reading?.raw !== true || !Array.isArray(reading.windows)) return null;
  const out = [];
  for (const w of reading.windows) {
    if (!Number.isInteger(w?.ownerPid) || !Number.isInteger(w?.number)) return null;
    if (finite(w.alpha) && w.alpha <= 0) continue;
    const b = w.rawBounds;
    const decoded = b && finite(b.X) && finite(b.Y) && finite(b.Width) && finite(b.Height) ? {x: b.X, y: b.Y, width: b.Width, height: b.Height} : null;
    if (decoded && (decoded.width <= 1 || decoded.height <= 1)) continue;
    out.push({ownerPid: w.ownerPid, ownerName: w.ownerName ?? null, ownerBundleId: w.ownerBundleId ?? null, layer: w.layer ?? 0, number: w.number, name: w.name ?? null, bounds: decoded});
  }
  return out;
}

const defaults = () => ({
  binding: () => deviceRecord(),
  frontmost: () => parseFrontmostProcess(spawnSync('/bin/sh', ['-c', FRONTMOST_PROCESS_SCRIPT], {encoding: 'utf8', timeout: 10_000}).stdout ?? ''),
  windows: () => decodeRawWindows(JSON.parse(spawnSync('swift', [SYSTEM_WINDOWS_SCRIPT, '--raw'], {encoding: 'utf8', timeout: 120_000}).stdout)),
  finderPid: () => Number(String(spawnSync('/usr/bin/pgrep', ['-x', 'Finder'], {encoding: 'utf8'}).stdout ?? '').split('\n').find(Boolean)) || null,
  activate: pid => JSON.parse(spawnSync('swift', [ACTIVATE_SCRIPT, String(pid), FINDER_BUNDLE], {encoding: 'utf8', timeout: 120_000}).stdout),
});

// See the header. deps: {env, platform, frontmost(), windows() (the window server's list), finderPid(), activate(pid),
// sleep, now, waitMs, pollMs}. -> {ok, tookFront, front: {before, after}, activation, alerts: {before, after, unchanged,
// changes}, detail}.
export async function frontToFinder({env = process.env, platform = process.platform, sleep = sleepFor, now = () => performance.now(),
  waitMs = FRONT_WAIT_MS, pollMs = FRONT_POLL_MS, ...io} = {}) {
  assertGithubHosted(env, platform, 'the Finder activation');
  const {frontmost, windows, finderPid, activate, binding} = {...defaults(), ...io};
  // A write after setup, made only on the machine and in the boot the device's record names (#560): else nothing is read
  // or activated, failed closed.
  const {record, why} = binding();
  if (!record) {
    const refused = `the runner record is not this machine's and this boot's (#560): ${why}`;
    return {ok: false, tookFront: null, front: {before: null, after: null}, activation: {asked: false, reason: refused},
      alerts: {before: null, after: null, unchanged: null, changes: null}, detail: `${refused}: nothing was activated, failed closed`};
  }
  const alertsBefore = alertWindows(tryRead(windows)), frontBefore = tryRead(frontmost);
  if (!readWhole(alertsBefore)) {
    return {ok: false, tookFront: frontBefore?.bundleId === FINDER_BUNDLE, front: {before: frontBefore, after: frontBefore},
      activation: {asked: false, reason: 'the alert windows were unread before it'}, alerts: {before: alertsBefore, after: null, unchanged: null, changes: null},
      detail: `the alert windows were unread before the activation (${alertsBefore === null ? 'the list' : 'a frame'}), so a change could not be ruled out: nothing was activated, failed closed`};
  }
  let activation, frontAfter = frontBefore;
  if (frontBefore?.bundleId === FINDER_BUNDLE) activation = {asked: false, reason: 'Finder was already in front'};
  else {
    const pid = tryRead(finderPid);
    const answer = pid ? tryRead(() => activate(pid)) : null;
    activation = {asked: Boolean(pid), activated: answer?.activated === true, ...(answer?.activated === true ? {} : {reason: pid ? answer?.reason ?? 'the activator gave no answer' : 'Finder is not running'})};
    for (const started = now(); ;) {
      frontAfter = tryRead(frontmost);
      if (frontAfter?.bundleId === FINDER_BUNDLE || now() - started >= waitMs) break;
      await sleep(pollMs);
    }
  }
  const alertsAfter = alertWindows(tryRead(windows));
  const changes = alertChanges(alertsBefore, alertsAfter);
  const unchanged = changes === null ? null : changes.length === 0;
  const tookFront = frontAfter?.bundleId === FINDER_BUNDLE;
  const frontText = tookFront ? `Finder took the front from ${frontBefore?.bundleId ?? 'an unread front'}`
    : `Finder did not take the front (${activation.reason ?? 'activated'}; ${frontAfter?.bundleId ?? 'an unread front'} in front); the sitting goes on`;
  const alertText = unchanged === true ? `${alertsBefore.length} alert windows unchanged`
    : unchanged === null ? 'the alert windows were unread before or after, so a change is not ruled out: failed closed'
      : `the alert windows changed (${changes.join('; ')}): something touched an alert, failed closed`;
  return {ok: unchanged === true, tookFront, front: {before: frontBefore, after: frontAfter}, activation,
    alerts: {before: alertsBefore, after: alertsAfter, unchanged, changes}, detail: `${frontText}; ${alertText}`};
}
