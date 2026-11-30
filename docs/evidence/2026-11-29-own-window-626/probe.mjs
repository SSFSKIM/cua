#!/usr/bin/env node
// #626 on GitHub's hosted macOS runner: the window of cua's own, through the product. hosted-macos.sh starts it.
//   node probe.mjs --tree <cua checkout> --socket <host socket> --udd <user-data-dir> --chrome <binary>
//        --winlist-bin <mac-windows> --cover-bin <mac-cover> --out <rows.jsonl> [--rounds 40] [--burn 1]
//
// It is the client of the host's backend socket, where the product has its browser service: createTab, attach,
// executeCdp, claimUserTab, getUserTabs and turnEnded are the service's own requests to the real host
// (src/chrome/host.mjs), which drives the real extension (extension/, 0.4.0, loaded unpacked). After each attach it
// sends what the service sends (src/browser-service/cdp.mjs: Emulation.setFocusEmulationEnabled, Page.enable,
// Target.setAutoAttach). What it reads, it reads apart from the route under test: the window server (mac-windows:
// the frontmost application and every window, front to back, with bounds and whether on screen), Chrome's own view of
// its windows and tabs (chrome.windows.getAll {populate} evaluated in the extension's service worker through Chrome's
// DevTools port, read only), and document.hasFocus() in the person's pages (DevTools). The person's windows are
// arranged, and their own tab opened in cua's window, through the DevTools port too; the product never sees that.
//
// The person: window A (the launch window), window B (opened as a person opens one, then made the window in use) and
// window C (minimized), and a background tab of theirs (cell `control`, claimed: today's starved tab).
//   1. open    the session's first tab: cua's window opens. Before, right after and 1.5 s after: the frontmost
//              application, Chrome's focused window, every person's window (id, bounds, state, tabs, active tab),
//              every window the window server lists (bounds, on screen, order) and the person's pages' focus.
//   3. switch  a second tab, then the driven tab switched four times: each switch makes it the active tab of cua's
//              window (Chrome's own account) and changes nothing else, cua's window included.
//   2. benefit under `--burn` CPU burners per core: commands to the driven tab and to the control tab, interleaved,
//              with cua's window (a) covered by another application's window but for a strip of it, (b) fully covered by another
//              application's window (mac-cover), (c) minimized. Each arrangement read back from the window server
//              before and after its rounds.
//   4. close   the turn's end closes the session's tabs, and with them cua's window; a second session's window with a
//              tab of the person's in it (opened there through the DevTools port, as the person's Cmd-T would) stays
//              open with that tab alone when the session's tab closes.
// Exit 0 when every check of 1, 3 and 4 held and 2 ran with its arrangements held; 1 otherwise.
import {appendFileSync, existsSync, readFileSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {cpus, loadavg} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), SOCKET = need('socket'), UDD = need('udd'), CHROME = need('chrome'), OUT = need('out');
const WINLIST = need('winlist-bin'), COVER = need('cover-bin');
const ROUNDS = Number(args.rounds ?? 40), BURN = Number(args.burn ?? 1);
// The panel run (ruling 1340): the person works in another app whose window fills the work area (--app, a bundle
// opened with `open`), cua's window opens as the panel over it; --screen-bin reads the display, --shots takes
// screenshots (screencapture) after the panel opens and after the person clicks their app.
const APP = args.app ?? null, SCREEN = args['screen-bin'] ?? null, SHOTS = args.shots ?? null;
const EXTENSION_ID = 'jkejaaijdfpohkdhankllbekkhmnippb';
const LIMIT_MS = 30_000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({at: new Date().toISOString(), ...row}) + '\n');
const say = line => process.stdout.write(`probe-626: ${line}\n`);
const checks = [];                       // {proof, name, ok, detail}
const check = (proof, name, ok, detail = '') => {
  checks.push({proof, name, ok: !!ok, detail});
  record({kind: 'check', proof, name, ok: !!ok, detail});
  say(`${ok ? 'PASS' : 'FAIL'} [${proof}] ${name}${detail ? `: ${detail}` : ''}`);
};
const cleanups = [];

// --- the fixture: one quiet page per role, each on its own site --------------------------------------------------
const page = role => `<!doctype html><meta charset="utf-8"><title>cua626-${role}</title>
<body style="margin:0;font:16px sans-serif"><button id="go" style="position:absolute;left:40px;top:40px;width:200px;height:80px">go</button>
<ul id="list" style="position:absolute;top:160px">${Array.from({length: 20}, (_, i) => `<li class="row" data-i="${i}">row ${i}</li>`).join('')}</ul>`;
const server = await new Promise((resolve, reject) => {
  const s = createServer((req, res) => {
    const role = (new URL(req.url, 'http://x').searchParams.get('role') ?? 'none').replace(/[^a-z0-9-]/g, '');
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
    res.end(page(role));
  });
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const PORT = server.address().port;
const urlOf = role => `http://${role}.localhost:${PORT}/p?role=${role}`;

// --- the host socket: the backend protocol, as the browser service speaks it ------------------------------------
const {createPeer, frameDecoder} = await import(pathToFileURL(join(TREE, 'src/chrome/protocol.mjs')).href);
const socket = connect(SOCKET);
await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
const decode = frameDecoder();
const peer = createPeer({send: bytes => socket.write(bytes), handlers: {ping: () => 'pong', onCDPEvent: () => {}, onCDPDetach: params => record({kind: 'detach', ...params}), onDownloadChange: () => {}}});
socket.on('data', chunk => { for (const m of decode(chunk)) peer.receive(m); });
const sessionOf = (session_id, turn_id) => ({
  call: (method, params = {}) => peer.request(method, {session_id, turn_id, session_context: 'live', ...params}),
  end: () => peer.request('turnEnded', {session_id, turn_id}),
});
async function cdp(s, tabId, method, commandParams = {}) {
  const started = performance.now();
  try {
    const result = await s.call('executeCdp', {target: {tabId}, method, commandParams, timeoutMs: LIMIT_MS, preserveDebuggerOnTimeout: true});
    return {ok: true, ms: performance.now() - started, result};
  } catch (error) {
    return {ok: false, ms: performance.now() - started, error: String(error?.message ?? error).slice(0, 200)};
  }
}
// attach and the service's setup after it (src/browser-service/cdp.mjs ensureAttachedTab)
async function attach(s, tabId) {
  await s.call('attach', {tabId});
  for (const [method, params] of [['Emulation.setFocusEmulationEnabled', {enabled: true}], ['Page.enable', {}],
    ['Target.setAutoAttach', {autoAttach: true, flatten: true, waitForDebuggerOnStart: false, filter: [{type: 'iframe', exclude: false}]}]]) {
    const r = await cdp(s, tabId, method, params);
    if (!r.ok) throw new Error(`setup ${method} on tab ${tabId}: ${r.error}`);
  }
}
async function navigate(s, tabId, role) {
  const r = await cdp(s, tabId, 'Page.navigate', {url: urlOf(role)});
  if (!r.ok) throw new Error(`navigate ${role}: ${r.error}`);
  for (let i = 0; i < 100; i++) {
    const e = await cdp(s, tabId, 'Runtime.evaluate', {expression: `document.readyState + '|' + document.title`, returnByValue: true});
    if (e.ok && e.result?.result?.value === `complete|cua626-${role}`) return;
    await sleep(100);
  }
  throw new Error(`${role} did not load`);
}

// --- Chrome's DevTools port: arranging windows, the person's own actions, and reading Chrome's account ----------
const [dtPort, dtPath] = readFileSync(join(UDD, 'DevToolsActivePort'), 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${dtPort}${dtPath}`);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, {once: true});
  ws.addEventListener('error', () => reject(new Error('the DevTools socket did not open')), {once: true});
});
cleanups.push(() => ws.close());
let nextId = 0;
const waiting = new Map();
ws.addEventListener('message', event => {
  const m = JSON.parse(event.data), w = waiting.get(m.id);
  if (!w) return;
  waiting.delete(m.id);
  if (m.error) w.reject(new Error(`devtools ${w.method}: ${m.error.message}`)); else w.resolve(m.result);
});
const dt = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  waiting.set(id, {resolve, reject, method});
  ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})}));
});
const targets = async () => (await dt('Target.getTargets')).targetInfos;
async function targetOf(url) {
  for (let i = 0; i < 150; i++) {
    const t = (await targets()).find(x => x.type === 'page' && x.url === url);
    if (t) return t.targetId;
    await sleep(200);
  }
  throw new Error(`no page target for ${url}`);
}
const pageSessions = new Map();
async function evaluateIn(targetId, expression) {
  if (!pageSessions.has(targetId)) pageSessions.set(targetId, (await dt('Target.attachToTarget', {targetId, flatten: true})).sessionId);
  const r = await dt('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}, pageSessions.get(targetId));
  if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.text}`);
  return r.result.value;
}
// The extension's service worker: Chrome's own account of its windows and tabs (read only).
let workerSession = null;
async function inWorker(expression) {
  if (!workerSession) {
    const worker = (await targets()).find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${EXTENSION_ID}/`));
    if (!worker) throw new Error('the extension\'s service worker is not running');
    workerSession = (await dt('Target.attachToTarget', {targetId: worker.targetId, flatten: true})).sessionId;
  }
  const r = await dt('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}, workerSession);
  if (r.exceptionDetails) throw new Error(`worker: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
}
const chromeWindows = () => inWorker(`chrome.windows.getAll({populate: true}).then(ws => ws.map(w => ({id: w.id, focused: w.focused, state: w.state, type: w.type,
  left: w.left, top: w.top, width: w.width, height: w.height, tabs: w.tabs.map(t => ({id: t.id, active: t.active, url: t.url}))})))`);

// --- the window server ---------------------------------------------------------------------------------------------
function macState() {
  const out = spawnSync(WINLIST, [], {encoding: 'utf8'});
  if (out.status !== 0) throw new Error(`mac-windows exited ${out.status}: ${String(out.stderr).slice(0, 300)}`);
  const state = JSON.parse(out.stdout);
  // ordinary and floating windows of a visible size (the menu bar, the Dock and status items are other layers)
  state.windows = state.windows.filter(w => w.layer >= 0 && w.layer <= 3 && w.w >= 100 && w.h >= 100);
  return state;
}

// --- a snapshot, and what changed between two -------------------------------------------------------------------
const people = {};                        // role -> targetId of the person's page
async function snapshot(when) {
  const mac = macState();
  const chrome = await chromeWindows();
  const focus = {};
  for (const [role, targetId] of Object.entries(people)) focus[role] = await evaluateIn(targetId, 'document.hasFocus()').catch(e => `error: ${e.message}`);
  const snap = {when, frontmost: mac.frontmost, windows: mac.windows, chrome, focus};
  record({kind: 'snapshot', ...snap});
  return snap;
}
const boundsOf = w => `${w.x},${w.y} ${w.w}x${w.h}`;
// The differences from `a` to `b` in what `a` holds; windows of `skip` (Chrome window ids) and window-server windows not
// in `a` are new and reported apart.
function differences(a, b, {skipChrome = new Set()} = {}) {
  const diffs = [];
  if (a.frontmost?.pid !== b.frontmost?.pid || a.frontmost?.bundleId !== b.frontmost?.bundleId)
    diffs.push(`frontmost ${a.frontmost?.bundleId}(${a.frontmost?.pid}) -> ${b.frontmost?.bundleId}(${b.frontmost?.pid})`);
  const focusedOf = s => s.chrome.find(w => w.focused)?.id ?? null;
  if (focusedOf(a) !== focusedOf(b)) diffs.push(`Chrome's focused window ${focusedOf(a)} -> ${focusedOf(b)}`);
  for (const w of a.chrome) {
    if (skipChrome.has(w.id)) continue;
    const v = b.chrome.find(x => x.id === w.id);
    if (!v) { diffs.push(`Chrome window ${w.id} gone`); continue; }
    for (const k of ['state', 'left', 'top', 'width', 'height', 'focused']) if (w[k] !== v[k]) diffs.push(`Chrome window ${w.id} ${k} ${w[k]} -> ${v[k]}`);
    const tabs = x => x.tabs.map(t => `${t.id}${t.active ? '*' : ''}`).join(',');
    if (tabs(w) !== tabs(v)) diffs.push(`Chrome window ${w.id} tabs ${tabs(w)} -> ${tabs(v)}`);
  }
  for (const w of a.windows) {
    const v = b.windows.find(x => x.number === w.number);
    if (!v) { diffs.push(`window ${w.number} (${w.owner}) gone`); continue; }
    if (boundsOf(w) !== boundsOf(v)) diffs.push(`window ${w.number} (${w.owner}) bounds ${boundsOf(w)} -> ${boundsOf(v)}`);
    if (w.onScreen !== v.onScreen) diffs.push(`window ${w.number} (${w.owner}) on screen ${w.onScreen} -> ${v.onScreen}`);
  }
  const order = (s, keep) => s.windows.filter(w => w.onScreen && keep.has(w.number)).map(w => w.number).join(' ');
  const kept = new Set(a.windows.map(w => w.number));
  if (order(a, kept) !== order(b, kept)) diffs.push(`order of the windows on screen ${order(a, kept)} -> ${order(b, kept)}`);
  for (const [role, f] of Object.entries(a.focus)) if (b.focus[role] !== f) diffs.push(`page ${role} hasFocus ${f} -> ${b.focus[role]}`);
  return diffs;
}
const newWindows = (a, b) => b.windows.filter(w => !a.windows.some(x => x.number === w.number));
const positionOf = (s, number) => s.windows.filter(w => w.onScreen).findIndex(w => w.number === number);

// --- the measurement --------------------------------------------------------------------------------------------
const MOVED = {type: 'mouseMoved', x: 140, y: 80, modifiers: 0, button: 'none', buttons: 0};
const COMMANDS = [
  ['Runtime.evaluate', {expression: 'document.querySelectorAll(".row").length', returnByValue: true}],
  ['DOM.getDocument', {depth: 1}],
  ['DOM.querySelector', null],
  ['DOM.getAttributes', null],
  ['Input.dispatchMouseEvent', MOVED],
];
const GAPS = [0, 50, 250];
async function rounds(s, arrangement, cells) {
  const samples = [];
  for (let r = 0; r < ROUNDS; r++) {
    for (const cell of cells) {
      await sleep(GAPS[(r + cells.indexOf(cell)) % GAPS.length]);
      let root = null, node = null;
      for (const [method, given] of COMMANDS) {
        const params = method === 'DOM.querySelector' ? {nodeId: root ?? 1, selector: '#go'} : method === 'DOM.getAttributes' ? {nodeId: node ?? 1} : given;
        const x = await cdp(s, cell.tabId, method, params);
        if (method === 'DOM.getDocument') root = x.result?.root?.nodeId ?? null;
        if (method === 'DOM.querySelector') node = x.result?.nodeId ?? null;
        const row = {kind: 'sample', arrangement, cell: cell.name, round: r, method, ok: x.ok, ms: Math.round(x.ms * 1000) / 1000, ...(x.ok ? {} : {error: x.error})};
        record(row);
        samples.push(row);
      }
    }
  }
  return samples;
}
function stats(samples) {
  const ms = samples.filter(x => x.ok).map(x => x.ms).sort((a, b) => a - b);
  const at = q => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))];
  return {n: samples.length, failed: samples.filter(x => !x.ok).length, median: at(0.5), p90: at(0.9), max: ms.at(-1),
    slow250: ms.filter(x => x >= 250).length, slow1000: ms.filter(x => x >= 1000).length};
}
const fmt = v => (v === undefined ? '-' : v < 10 ? `${v.toFixed(2)} ms` : v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(2)} s`);

let burners = [];
const startBurners = () => { for (let i = 0; i < cpus().length * BURN; i++) burners.push(spawn('yes', [], {stdio: ['ignore', 'ignore', 'ignore']})); };
const stopBurners = () => { for (const b of burners) b.kill('SIGKILL'); burners = []; };
cleanups.push(stopBurners);
let cover = null;
const stopCover = () => { cover?.kill('SIGKILL'); cover = null; };
cleanups.push(stopCover);
const startCover = (level, width) => new Promise((resolve, reject) => {
  const child = spawn(COVER, [level, ...(width ? [String(width)] : [])], {stdio: ['ignore', 'pipe', 'pipe']});
  let text = '';
  child.stdout.on('data', chunk => { text += chunk; if (/^ready /m.test(text)) resolve(child); });
  child.once('exit', code => reject(new Error(`mac-cover exited ${code} before it was ready`)));
  setTimeout(() => reject(new Error('mac-cover was not ready in 15 s')), 15_000);
});

let code = 0;
try {
  // settle: the runner's own start over (its one-minute load under 4), at most 6 minutes (#610's hosted runs)
  for (let i = 0; i < 72 && loadavg()[0] >= 4; i++) await sleep(5000);
  say(`load ${loadavg().map(v => v.toFixed(2)).join(' ')}; ${cpus().length} cores; ${spawnSync(CHROME, ['--version'], {encoding: 'utf8'}).stdout.trim()}`);
  record({kind: 'meta', info: await peer.request('getInfo', {}), rounds: ROUNDS, burn: BURN, cores: cpus().length, node: process.version});

  // --- the person's windows
  const launch = (await targets()).find(t => t.type === 'page');
  await dt('Page.navigate', {url: urlOf('person-a')}, (await dt('Target.attachToTarget', {targetId: launch.targetId, flatten: true})).sessionId);
  people.a = await targetOf(urlOf('person-a'));
  for (const role of ['person-b', 'person-c']) {
    spawn(CHROME, [`--user-data-dir=${UDD}`, '--profile-directory=Default', '--new-window', urlOf(role)], {stdio: 'ignore', detached: true}).unref();
    people[role.slice(-1)] = await targetOf(urlOf(role));
    await sleep(800);
  }
  const winC = (await dt('Browser.getWindowForTarget', {targetId: people.c})).windowId;
  await dt('Browser.setWindowBounds', {windowId: winC, bounds: {windowState: 'minimized'}});
  delete people.c;                         // a minimized page's focus is not read
  await dt('Target.activateTarget', {targetId: people.b});
  await dt('Target.createTarget', {url: urlOf('control'), background: true});
  await targetOf(urlOf('control'));
  await sleep(1500);

  // --- the person's app, frontmost, its window filling the work area
  const scr = JSON.parse(spawnSync(SCREEN, [], {encoding: 'utf8'}).stdout);
  const D = scr.frame, WK = scr.work;
  say(`display ${D.w}x${D.h}, work area ${WK.x},${WK.y} ${WK.w}x${WK.h}`);
  const appOut = `${OUT}.app.txt`;
  if (spawnSync('open', ['-n', APP, '--stdout', appOut, '--args', String(WK.x), String(WK.y), String(WK.w), String(WK.h)]).status !== 0) throw new Error('open the fixture app');
  const appLines = () => (existsSync(appOut) ? readFileSync(appOut, 'utf8').trim().split('\n') : []);
  for (let i = 0; i < 100 && !appLines().some(l => / ready /.test(l)); i++) await sleep(100);
  const appPid = Number(/ ready (\d+)/.exec(appLines().find(l => / ready /.test(l)) ?? '')?.[1]);
  cleanups.push(() => { try { process.kill(appPid, 'SIGKILL'); } catch {} });
  for (let i = 0; i < 50 && macState().frontmost?.pid !== appPid; i++) await sleep(200);
  await sleep(1000);
  say(`the person's app (pid ${appPid}) frontmost: ${macState().frontmost?.pid === appPid}`);
  const shot = name => {
    if (!SHOTS) return;
    const r = spawnSync('screencapture', ['-x', `${SHOTS}-${name}.png`]);
    say(`screenshot ${name}: exit ${r.status}`);
  };
  // the panel against the person's app: stacking, the part of the app's window it covers, the part of it that shows
  const inter = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), rr = Math.min(a.x + a.w, b.x + b.w), t = Math.min(a.y + a.h, b.y + b.h); return rr > x && t > y ? {x, y, w: rr - x, h: t - y} : null; };
  const visibleOf = (target, inFront) => {
    const on = inter(target, {x: D.x, y: D.y, w: D.w, h: D.h});
    if (!on) return 0;
    let n = 0;
    for (let x = on.x; x < on.x + on.w; x += 2) for (let y = on.y; y < on.y + on.h; y += 2)
      if (!inFront.some(w => x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h)) n += Math.min(2, on.x + on.w - x) * Math.min(2, on.y + on.h - y);
    return n;
  };
  const panelAgainstApp = (when, number) => {
    const m = macState();
    const on = m.windows.filter(w => w.onScreen);
    const cua = on.find(w => w.number === number), app = on.find(w => w.pid === appPid);
    const at = on.indexOf(cua), appAt = on.indexOf(app);
    const cb = cua ? {x: cua.x, y: cua.y, w: cua.w, h: cua.h} : null, ab = app ? {x: app.x, y: app.y, w: app.w, h: app.h} : null;
    const covered = cb && ab && at < appAt ? inter(cb, ab) : null;
    const row = {kind: 'panel', when, frontmost: m.frontmost?.bundleId, cua: cb, position: at, app: ab, appPosition: appAt, overApp: at >= 0 && at < appAt,
      coversOfApp: covered ? covered.w * covered.h : 0, coversOfAppPct: covered && ab ? Math.round(10000 * covered.w * covered.h / (ab.w * ab.h)) / 100 : 0,
      visible: cb ? visibleOf(cb, on.slice(0, Math.max(0, at)).map(w => ({x: w.x, y: w.y, w: w.w, h: w.h}))) : 0, appSays: appLines().at(-1)};
    record(row);
    say(`${when}: frontmost ${row.frontmost}; cua's window ${cb ? `${cb.x},${cb.y} ${cb.w}x${cb.h}` : '-'} at position ${at}, the person's app at ${appAt}; over the app: ${row.overApp}; covers ${row.coversOfApp} square points of the app's window (${row.coversOfAppPct}%); ${row.visible} square points of cua's window show; the app says "${row.appSays}"`);
    return row;
  };

  // --- 1. open
  const A = sessionOf('cua626-a', 't1');
  const before = await snapshot('1-before');
  const personIds = new Set(before.chrome.map(w => w.id));
  const started = performance.now();
  const tab1 = await A.call('createTab', {});
  const createMs = performance.now() - started;
  const right = await snapshot('1-right-after');
  await sleep(1500);
  const settled = await snapshot('1-settled');
  const cuaWins = settled.chrome.filter(w => !personIds.has(w.id));
  const cuaWin = cuaWins[0];
  check('1', 'one window of cua\'s opened', cuaWins.length === 1, `createTab answered in ${Math.round(createMs)} ms; new Chrome windows ${JSON.stringify(cuaWins.map(w => w.id))}`);
  check('1', 'cua\'s window holds the session\'s tab alone, as its active tab (its New Tab page gone)',
    cuaWin && cuaWin.tabs.length === 1 && cuaWin.tabs[0].id === tab1.id && cuaWin.tabs[0].active, JSON.stringify(cuaWin?.tabs));
  check('1', 'cua\'s window is not Chrome\'s focused window, and is in the normal state', cuaWin && !cuaWin.focused && cuaWin.state === 'normal', `focused ${cuaWin?.focused}, state ${cuaWin?.state}`);
  for (const [when, snap] of [['right after', right], ['1.5 s after', settled]]) {
    const d = differences(before, snap, {skipChrome: new Set(cuaWins.map(w => w.id))});
    check('1', `${when} the window opened: the frontmost app, Chrome's focused window, every other window's bounds, state, tabs and order, and the person's focus unchanged`, d.length === 0, d.join('; ') || `frontmost ${before.frontmost?.bundleId}`);
  }
  const macNew = newWindows(before, settled);
  const usedNumber = before.windows.filter(w => w.onScreen)[0]?.number;
  say(`the window in front before cua's opened (number ${usedNumber}, ${before.windows.find(w => w.number === usedNumber)?.owner}) is at position ${positionOf(settled, usedNumber)} after it`);
  check('1', 'cua\'s window opens behind the window that was in front', macNew.length === 1 && positionOf(settled, macNew[0].number) > positionOf(settled, usedNumber),
    `cua's window at position ${macNew[0] ? positionOf(settled, macNew[0].number) : '?'}, the window that was in front at ${positionOf(settled, usedNumber)}`);
  say(`cua's window on the window server: ${JSON.stringify(macNew.map(w => ({number: w.number, owner: w.owner, bounds: boundsOf(w), onScreen: w.onScreen, position: positionOf(settled, w.number)})))} of ${settled.windows.filter(w => w.onScreen).length} on screen, front to back from 0`);
  record({kind: 'cua-window', chrome: cuaWin, mac: macNew});
  // the panel (ruling 1340): 500x375, half off the display at the top right (the runner's Dock is at the bottom)
  const want = {left: D.x + D.w - 250, top: WK.y, width: 500, height: 375};
  check('1', 'the panel is placed as asked: 500x375, half off the display, at the top right below the menu bar',
    cuaWin && ['left', 'top', 'width', 'height'].every(k => cuaWin[k] === want[k]), `Chrome says ${cuaWin?.left},${cuaWin?.top} ${cuaWin?.width}x${cuaWin?.height}; asked ${want.left},${want.top} ${want.width}x${want.height}`);
  const opened = panelAgainstApp('1-opened', macNew[0]?.number);
  check('1', 'about half the panel shows (250x375 points)', Math.abs(opened.visible - 250 * 375) <= 250 * 4, `${opened.visible} square points`);
  check('1', 'the person\'s app keeps the focus', opened.frontmost === 'io.github.ssfskim.cua626fixture' && / key true main true active true$/.test(opened.appSays ?? ''), opened.appSays);
  shot('1-opened');
  const openedAt = Date.now();

  // --- 3. switch
  const tab2 = await A.call('createTab', {});
  let now = await chromeWindows();
  const inCua = id => now.find(w => w.id === cuaWin.id)?.tabs.find(t => t.id === id);
  check('3', 'the session\'s second tab opens in the same window, inactive', inCua(tab2.id) && !inCua(tab2.id).active && inCua(tab1.id)?.active, JSON.stringify(now.find(w => w.id === cuaWin.id)?.tabs));
  await attach(A, tab1.id);
  await navigate(A, tab1.id, 'driven-1');
  await attach(A, tab2.id);
  await navigate(A, tab2.id, 'driven-2');
  const cuaMac = macNew[0]?.number;
  for (const tab of [tab1, tab2, tab1, tab2]) {
    const b = await snapshot(`3-before-${tab.id}`);
    const r = await cdp(A, tab.id, 'Runtime.evaluate', {expression: '1', returnByValue: true});
    await sleep(700);
    const a = await snapshot(`3-after-${tab.id}`);
    now = a.chrome;
    const active = inCua(tab.id)?.active === true;
    const d = differences(b, a, {skipChrome: new Set([cuaWin.id])});
    const w0 = b.chrome.find(w => w.id === cuaWin.id), w1 = a.chrome.find(w => w.id === cuaWin.id);
    for (const k of ['state', 'left', 'top', 'width', 'height', 'focused']) if (w0?.[k] !== w1?.[k]) d.push(`cua's window ${k} ${w0?.[k]} -> ${w1?.[k]}`);
    if (positionOf(b, cuaMac) !== positionOf(a, cuaMac)) d.push(`cua's window position ${positionOf(b, cuaMac)} -> ${positionOf(a, cuaMac)}`);
    check('3', `driving tab ${tab.id} makes it cua's window's active tab`, r.ok && active, `command ${fmt(r.ms)}${r.ok ? '' : ` ${r.error}`}`);
    check('3', `switching to tab ${tab.id} neither raises nor focuses cua's window, and changes nothing else`, d.length === 0, d.join('; ') || `cua's window at position ${positionOf(a, cuaMac)}, focused ${w1?.focused}`);
  }

  // --- 2. benefit
  const control = (await A.call('getUserTabs', {})).find(t => t.url === urlOf('control'));
  await A.call('claimUserTab', {tabId: control.id});
  await attach(A, control.id);
  const cells = [{name: 'driven', tabId: tab2.id}, {name: 'control', tabId: control.id}];
  const winB = (await dt('Browser.getWindowForTarget', {targetId: people.b})).windowId;
  const cdpCua = (await dt('Browser.getWindowForTarget', {targetId: await targetOf(urlOf('driven-2'))})).windowId;
  check('2', 'the DevTools port names cua\'s window by the id Chrome\'s extension API gives it', cdpCua === cuaWin.id, `${cdpCua} / ${cuaWin.id}`);
  const benefit = [];
  startBurners();
  say(`${burners.length} CPU burners started; load ${loadavg().map(v => v.toFixed(2)).join(' ')}`);
  for (const arrangement of ['panel-over-app', 'app-clicked']) {
    if (arrangement === 'app-clicked') {
      const over = panelAgainstApp('2-before-click', cuaMac);
      check('2', `the panel is still over the app ${Math.round((Date.now() - openedAt) / 1000)} s after it opened, until the person clicks their app`, over.overApp, `position ${over.position}, the app at ${over.appPosition}`);
      process.kill(appPid, 'SIGUSR1');             // the person clicks their app's window
      await sleep(1500);
      shot('2-app-clicked');
    }
    const first = panelAgainstApp(`2-${arrangement}-before`, cuaMac);
    check('2', `arrangement ${arrangement} holds before its rounds`, arrangement === 'panel-over-app' ? first.overApp && first.visible > 0 : !first.overApp, `over the app ${first.overApp}, ${first.visible} square points show`);
    const samples = await rounds(A, arrangement, cells);
    const after = panelAgainstApp(`2-${arrangement}-after`, cuaMac);
    check('2', `arrangement ${arrangement} holds after its rounds`, arrangement === 'panel-over-app' ? after.overApp && after.visible > 0 : !after.overApp, `over the app ${after.overApp}, ${after.visible} square points show`);
    now = await chromeWindows();
    check('2', `the driven tab is still cua's window's active tab (${arrangement})`, inCua(tab2.id)?.active === true);
    for (const cell of cells) {
      const st = stats(samples.filter(x => x.cell === cell.name));
      benefit.push({arrangement, cell: cell.name, ...st});
      record({kind: 'stats', arrangement, cell: cell.name, ...st});
    }
  }
  // once per session: a later tab of the session does not bring the panel back over the app
  const tab3 = await A.call('createTab', {});
  await attach(A, tab3.id);
  await cdp(A, tab3.id, 'Runtime.evaluate', {expression: '1', returnByValue: true});
  await sleep(1000);
  const later = panelAgainstApp('2-later-tab', cuaMac);
  check('2', 'a later tab of the session, created and driven, leaves the panel behind the app', !later.overApp && later.frontmost === 'io.github.ssfskim.cua626fixture', `over the app ${later.overApp}, frontmost ${later.frontmost}`);
  stopBurners();
  stopCover();
  say('| cua\'s window | tab | commands | failed | median | p90 | max | 250 ms or more | 1 s or more |');
  say('|---|---|---|---|---|---|---|---|---|');
  for (const b of benefit) say(`| ${b.arrangement} | ${b.cell} | ${b.n} | ${b.failed} | ${fmt(b.median)} | ${fmt(b.p90)} | ${fmt(b.max)} | ${b.slow250} (${(100 * b.slow250 / b.n).toFixed(1)}%) | ${b.slow1000} |`);
  check('2', 'every command answered', benefit.every(b => b.failed === 0), benefit.filter(b => b.failed).map(b => `${b.arrangement}/${b.cell}: ${b.failed}`).join('; '));

  // --- 4. close
  await sleep(1000);
  const b4 = await snapshot('4-before-end');
  await A.end();
  await sleep(1500);
  const a4 = await snapshot('4-after-end');
  check('4', 'the turn\'s end closed the session\'s tabs and cua\'s window with them', !a4.chrome.some(w => w.id === cuaWin.id) && a4.chrome.length === b4.chrome.length - 1,
    `${a4.chrome.length} Chrome windows, were ${b4.chrome.length}`);
  const d4 = differences(b4, a4, {skipChrome: new Set([cuaWin.id])}).filter(x => !x.includes(`window ${cuaMac} `) && !/^order of/.test(x));
  check('4', 'the person\'s windows and tabs unchanged by the close (bar the released claim)', d4.length === 0, d4.join('; '));
  const control4 = a4.chrome.flatMap(w => w.tabs).find(t => t.id === control.id);
  check('4', 'the claimed tab is released open where it was', !!control4);

  const Bs = sessionOf('cua626-b', 't1');
  const tabB = await Bs.call('createTab', {});
  const cuaWin2 = (await chromeWindows()).find(w => w.tabs.some(t => t.id === tabB.id));
  check('4', 'a second session opens a window of its own', cuaWin2 && !personIds.has(cuaWin2.id) && cuaWin2.id !== cuaWin.id);
  const theirs = await inWorker(`chrome.tabs.create({windowId: ${cuaWin2.id}, url: ${JSON.stringify(urlOf('theirs'))}, active: false}).then(t => t.id)`);
  await Bs.end();
  await sleep(1500);
  const left = (await chromeWindows()).find(w => w.id === cuaWin2.id);
  check('4', 'with a tab of the person\'s in it, cua\'s window stays open holding that tab alone (no New Tab page added)',
    left && left.tabs.length === 1 && left.tabs[0].id === theirs, JSON.stringify(left?.tabs ?? null));
  await inWorker(`chrome.tabs.remove(${theirs})`).catch(() => {});
} catch (error) {
  say(`ERROR ${error?.stack ?? error}`);
  record({kind: 'error', error: String(error?.stack ?? error)});
  code = 1;
} finally {
  for (const fn of cleanups) { try { fn(); } catch {} }
  socket.destroy();
  server.close();
}
const failed = checks.filter(c => !c.ok);
say(`${checks.length - failed.length} of ${checks.length} checks held`);
process.exit(code || (failed.length ? 1 : 0));
