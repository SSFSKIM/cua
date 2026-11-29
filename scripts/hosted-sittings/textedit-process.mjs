// The hosted kit's signals to TextEdit (#117 M5: setup's and sitting D's warm-ups, D's `textedit up`): a pid is signalled
// only while it is still the process first read, and that process is TextEdit by its bundle id. A pid read by name
// (pgrep -x) may be another app's, or reused by the time the signal goes, so each signal re-reads the pid's identity:
// its bundle id from LaunchServices (lsappinfo, the running process's own, never its name) and its launch time (ps
// lstart, to the second), and goes only when both still match. Callers keep their own GitHub-hosted refusal.
import {spawnSync} from 'node:child_process';
import {launchOf} from '../accept/fixture-app.mjs';
import {parseFrontmost} from '../accept/key-guard.mjs';

export const TEXTEDIT_BUNDLE = 'com.apple.TextEdit';

export const textEditPids = () => String(spawnSync('/usr/bin/pgrep', ['-x', 'TextEdit'], {encoding: 'utf8'}).stdout ?? '').split('\n').filter(Boolean).map(Number);

// A pid's identity: {bundleId (null for a process LaunchServices does not know as an app), launchedAt (epoch ms, to the
// second)}, or null when it is gone or unreadable.
export function processIdentity(pid, {exec = (cmd, args) => spawnSync(cmd, args, {encoding: 'utf8', timeout: 10_000}).stdout ?? '', launch = launchOf} = {}) {
  const launchedAt = launch(pid);
  if (launchedAt === null) return null;
  return {bundleId: parseFrontmost(exec('/usr/bin/lsappinfo', ['info', '-only', 'bundleid', String(pid)])), launchedAt};
}

// Whether `pid` may be signalled now: only the same process first observed, so `seen` (the identity first read) must
// have been read, and the identity read again must be TextEdit's with the same launch time. -> null when it may, else
// why not.
export function signalRefusal(pid, seen, {identity = processIdentity} = {}) {
  if (!seen) return 'its first reading was unreadable';
  const now = identity(pid);
  if (!now) return 'gone or unreadable';
  if (now.bundleId !== TEXTEDIT_BUNDLE) return `not TextEdit (${now.bundleId ?? 'no bundle id'})`;
  if (now.launchedAt !== seen.launchedAt) return 'not the process first read (its launch time changed)';
  return null;
}
