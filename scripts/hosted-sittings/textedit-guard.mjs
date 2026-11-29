// Sitting D's alert guard and placement (rulings 1154, 1160, 1164; ./alert-guard.mjs, the module every sitting calls):
// D drives TextEdit only, on this runner (no loopback device), through the scratch document `textedit up` opens (verify
// --bind, #216's approval cycles and T3b's onboarding bind it) and accept-native's own TextEdit fixture document
// (scripts/accept/textedit.mjs, items 5, 6 and 8). None of D's code sends a pointer event: its cells bind, observe,
// capture by window, press keys and type. Its key cells follow the key-cell premise A and C share (./alert-guard.mjs
// keyCause): the activation click cua's route 3 may post around a keyed typeText or a paste goes to TextEdit's pid
// only, so a key cell is refused when the alert holds the key, and by the key guard when TextEdit is not in front; the
// fixture's marker cell, which captures TextEdit's window after typing, is held to the capture rule too
// (scripts/accept/textedit.mjs fixtureKeyCell, from this guard's `read`). Once a document is up, each TextEdit window
// under an alert is moved clear of every alert read fresh (placeWindows): the engine's frame probe moves Finder windows
// only, so TextEdit's go to the harness's own AX helper by their pid (./guard-device.mjs placeWindowByAx, panel-ax move,
// ruling 1195's route), read back from the window list; D's first run (46308221812) left the fixture's document and the
// scratch one under a new alert, both refused NO VERDICT. The panel's are not moved; the guard refuses what an alert
// still overlaps. A move is hosted only, refused at the write (./runner.mjs moveRefusal). The readings are this
// runner's own (./guard-device.mjs readGuard).
import {spawnSync} from 'node:child_process';
import {placeWindows} from './alert-guard.mjs';
import {defaultGuardIo, placeWindowByAx, readGuard} from './guard-device.mjs';

const runningTextEdits = () => String(spawnSync('/usr/bin/pgrep', ['-x', 'TextEdit'], {encoding: 'utf8'}).stdout ?? '').split('\n').filter(Boolean).map(Number);
const sleepFor = ms => new Promise(resolve => setTimeout(resolve, ms));

// Every running TextEdit ended by pid, before `textedit up` opens the scratch document (a step before it may leave one:
// the fixture refuses to quit a TextEdit whose windows it cannot confirm, D's first run left pid 60354's window up), so
// the scratch document is the only TextEdit window the steps after it read: SIGTERM, a bounded wait, then SIGKILL for
// any still running, read back. On a GitHub-hosted runner only (the caller's check), where every TextEdit is a step's.
// -> {pids, killed, gone}.
export async function endTextEdits({pids = runningTextEdits, signal = (pid, sig) => process.kill(pid, sig), sleep = sleepFor, waitMs = 5_000, pollMs = 250} = {}) {
  const found = pids();
  const send = (list, sig) => { for (const pid of list) { try { signal(pid, sig); } catch { /* gone already */ } } };
  send(found, 'SIGTERM');
  let left = found.length ? pids() : [];
  for (let waited = 0; left.length && waited < waitMs; waited += pollMs) { await sleep(pollMs); left = pids(); }
  const killed = [...left];
  if (killed.length) { send(killed, 'SIGKILL'); await sleep(pollMs); left = pids(); }
  return {pids: found, killed, gone: left.length === 0};
}

// deps: {pids() (TextEdit's running processes), io (./guard-device.mjs's)}. -> {read({key, keyWindow}) (readGuard's
// reading of TextEdit's windows, with the key and TextEdit's own key window when asked), place() -> placeWindows' record}.
export function textEditGuard({pids = runningTextEdits, io = defaultGuardIo()} = {}) {
  const targets = () => pids().map(pid => ({scene: 'textedit', pid}));
  const read = ({key = false, keyWindow = false} = {}) => readGuard({targets: targets(), key, keyWindow}, io);
  return {
    read,
    // Each TextEdit window under an alert moved clear by the AX helper, by the pid that shows it; the others recorded
    // where they stand.
    place: () => placeWindows(read().bounds, {movable: ['textedit'], move: ({number, frame}) => {
      let last = null;
      for (const pid of pids()) {
        try { return placeWindowByAx({pid, window: number, frame: [frame.x, frame.y, frame.width, frame.height].join(',')}, io); } catch (error) { last = error; }
      }
      return {error: last?.message ?? 'no TextEdit process to place it by'};
    }}),
  };
}
