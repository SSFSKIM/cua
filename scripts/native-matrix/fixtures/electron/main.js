// The Electron fixture app's main process (the own native engine spec, Verification system part 2): one window with a
// text field, a list and a button, its own user-data directory, its own bundle id (the builder's rewrite), and nothing
// that turns accessibility on (no setAccessibilitySupportEnabled, no --force-renderer-accessibility): the engine's
// AXManualAccessibility is what the scene proves.
//
// Arguments (through `open -n -g -a <app> --args ...`):
//   --cua-fixture-user-data=<dir>   the user-data directory; without it the app makes a scratch one itself under the
//                                   temporary directory, so a launch by the engine (no arguments) is in its fixed state
//   --cua-fixture-bounds=x,y,w,h    the window's frame in points; else the default below
//   --cua-fixture-page=pointerdown  the page loaded with ?page=pointerdown, under which the renderer adds the
//                                   pointerdown-only button (ruling 1168; the native matrix's run alone passes it)
//   --cua-fixture-focus             once shown, the window made the app's key window (the harness's `up` passes it)
//   --cua-fixture-page=keylog       the page loaded with ?page=keylog, under which the renderer adds ./keylog.js's fields,
//                                   palette and tabs, and the key log and its control file below are kept (#663, #664's
//                                   hosted cells alone pass it)
//   --cua-fixture-maws              MAWS's window chrome (its src/main/window.ts: the title bar hidden inset, the traffic
//                                   lights placed), the nonbmp-keys gate's MAWS-parity lane (#420)
//
// The side-effect counters (./counters.js) live in the user-data directory as cua-fixture-counters.json: the app's
// activation events and the window's focus events counted here, the page's and the text field's reported by the
// renderer through the preload bridge.
//
// The key log (cua-fixture-keylog.jsonl, beside the counters; the keylog page only): the page's lines (./keylog.js) as
// it sends them, each stamped with the main process's time (`mainAt`), and this app's did-become-active and
// did-resign-active and the window's focus and blur, in the order they reach the main process. The harness's control
// requests come through cua-fixture-control.json ({id, op, ...}, replaced whole): read every 20 ms, each new id sent to
// the page once, which answers it in the log.
//
// The accessibility record (cua-fixture-accessibility.jsonl, beside the counters): Chromium's own accessibility mode as
// this app sees it, one JSON line per reading {at, enabled, source}: once at ready ("start"), on every
// `accessibility-support-changed` ("event"), and from a poll of app.isAccessibilitySupportEnabled() every 100 ms that
// writes a line only when the answer changes ("poll"). Both are reads (the getter and the event): nothing here turns
// accessibility on. The harness's enablement cell judges the engine's release by it, never by the attribute's readback.
const {app, BrowserWindow, ipcMain} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {PAGE_EVENTS, createCounters} = require('./counters.js');

const argument = name => {
  const prefix = `--${name}=`;
  return process.argv.find(value => value.startsWith(prefix))?.slice(prefix.length);
};
const DEFAULT_BOUNDS = {x: 160, y: 140, width: 640, height: 480};
function bounds() {
  const parts = (argument('cua-fixture-bounds') ?? '').split(',').map(Number);
  if (parts.length !== 4 || !parts.every(Number.isInteger) || parts[2] < 200 || parts[3] < 200) return DEFAULT_BOUNDS;
  const [x, y, width, height] = parts;
  return {x, y, width, height};
}

const given = argument('cua-fixture-user-data');
const userData = given && path.isAbsolute(given) ? given : fs.mkdtempSync(path.join(os.tmpdir(), 'cua-electron-fixture-'));
fs.mkdirSync(userData, {recursive: true, mode: 0o700});
app.setPath('userData', userData);
const counters = createCounters(path.join(userData, 'cua-fixture-counters.json'));
app.on('did-become-active', () => counters.bump('appDidBecomeActive'));
app.on('did-resign-active', () => counters.bump('appDidResignActive'));
ipcMain.on('cua-fixture:count', (_event, name) => { if (Object.hasOwn(PAGE_EVENTS, name)) counters.bump(PAGE_EVENTS[name]); });

const ACCESSIBILITY_POLL_MS = 100;
function recordAccessibility(file) {
  let last = null;
  const write = (enabled, source) => {
    last = enabled;
    fs.appendFileSync(file, `${JSON.stringify({at: Date.now(), enabled, source})}\n`, {mode: 0o600});
  };
  write(app.isAccessibilitySupportEnabled(), 'start');
  app.on('accessibility-support-changed', (_event, enabled) => write(enabled, 'event'));
  setInterval(() => { const now = app.isAccessibilitySupportEnabled(); if (now !== last) write(now, 'poll'); }, ACCESSIBILITY_POLL_MS).unref();
}

const KEYLOG_CONTROL_POLL_MS = 20;
function recordKeys(file, controlFile, window) {
  const write = line => fs.appendFileSync(file, `${JSON.stringify({...line, mainAt: Date.now()})}\n`, {mode: 0o600});
  write({kind: 'start', at: Date.now()});
  app.on('did-become-active', () => write({kind: 'app-active', at: Date.now()}));
  app.on('did-resign-active', () => write({kind: 'app-resign', at: Date.now()}));
  window.on('focus', () => write({kind: 'window-focus', at: Date.now()}));
  window.on('blur', () => write({kind: 'window-blur', at: Date.now()}));
  ipcMain.on('cua-fixture:keylog', (_event, text) => {
    let line = null;
    try { line = JSON.parse(String(text)); } catch {}
    if (line && typeof line === 'object' && !Array.isArray(line)) write(line);
  });
  let last = null;
  setInterval(() => {
    let request = null;
    try { request = JSON.parse(fs.readFileSync(controlFile, 'utf8')); } catch { return; }
    if (typeof request?.id !== 'string' || request.id === last) return;
    last = request.id;
    write({kind: 'control-received', id: request.id});
    window.webContents.send('cua-fixture:control', request);
  }, KEYLOG_CONTROL_POLL_MS).unref();
}

app.whenReady().then(() => {
  recordAccessibility(path.join(userData, 'cua-fixture-accessibility.jsonl'));
  // Shown inactive (the harness activates it when a cell needs it). With --cua-fixture-focus, the harness's `up` on
  // both sides alike, it is then made the app's key window (focus: AppKit's makeKeyAndOrderFront, with the activation
  // it asks the system for), so the app holds its one window as its key window whenever it is activated: the key-window
  // requirement before a click or key cell (ruling 1169's addition; pilot B read the fixture frontmost with no key
  // window). A launch without it (the matrix's launch row, mid-run) takes nothing.
  const window = new BrowserWindow({
    // --cua-fixture-frameless (#654 phase 2(b)'s page-press gate): a window with no title bar, as Discord draws its own.
    ...bounds(), title: 'cua Electron fixture', show: false, ...(process.argv.includes('--cua-fixture-frameless') ? {frame: false} : {}),
    ...(process.argv.includes('--cua-fixture-maws') ? {titleBarStyle: 'hiddenInset', trafficLightPosition: {x: 16, y: 15}} : {}),
    webPreferences: {contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js')},
  });
  window.on('focus', () => counters.bump('windowFocus'));
  window.on('blur', () => counters.bump('windowBlur'));
  const focus = process.argv.includes('--cua-fixture-focus');
  window.once('ready-to-show', () => { window.showInactive(); if (focus) window.focus(); });
  const pointerdown = argument('cua-fixture-page') === 'pointerdown';
  const keylog = argument('cua-fixture-page') === 'keylog';
  if (keylog) recordKeys(path.join(userData, 'cua-fixture-keylog.jsonl'), path.join(userData, 'cua-fixture-control.json'), window);
  // #654 phase 2(b) (the page-press gate, ../../page-press-hosted.mjs): --cua-fixture-url=http://127.0.0.1:<port>/... loads
  // the gate's loopback page; a window it opens (its new-tab cell) lies over this one, shown inactive like it.
  const url = argument('cua-fixture-url');
  if (url && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)) {
    window.webContents.setWindowOpenHandler(() => ({action: 'allow', overrideBrowserWindowOptions: {...bounds(), show: false,
      ...(process.argv.includes('--cua-fixture-frameless') ? {frame: false} : {})}}));
    window.webContents.on('did-create-window', child => child.once('ready-to-show', () => child.showInactive()));
    window.loadURL(url);
  } else window.loadFile(path.join(__dirname, 'index.html'), pointerdown ? {query: {page: 'pointerdown'}} : keylog ? {query: {page: 'keylog'}} : {});
});
app.on('window-all-closed', () => app.quit());
