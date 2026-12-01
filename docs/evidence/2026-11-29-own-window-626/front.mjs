#!/usr/bin/env node
// #626 (probe branch only): where cua's window lands when the session's first tab opens while (1) another application
// is frontmost, the person working in its window, and (2) Chrome is the active application but every window of the
// person's is minimized, so no Chrome window shows. hosted-front.sh starts it; the setup is probe.mjs's.
//   node front.mjs --tree <cua checkout> --socket <host socket> --udd <user-data-dir> --chrome <binary>
//        --winlist-bin <mac-windows> --app <the fixture app bundle> --out <rows.jsonl>
// For each case: the frontmost application, Chrome's focused window, the fixture app's own report of its window's key
// and main state, and the window server's full stacking order (every ordinary and floating window, on screen or not,
// front to back), before the session's createTab, right after it answers, and 1.5 s later. It records; it judges
// nothing. Exit 0 when both cases ran.
import {appendFileSync, readFileSync, existsSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), SOCKET = need('socket'), UDD = need('udd'), CHROME = need('chrome'), OUT = need('out');
const WINLIST = need('winlist-bin'), APP = need('app');
const EXTENSION_ID = 'jkejaaijdfpohkdhankllbekkhmnippb';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({at: new Date().toISOString(), ...row}) + '\n');
const say = line => process.stdout.write(`front-626: ${line}\n`);

const server = await new Promise(resolve => {
  const s = createServer((req, res) => {
    const role = (new URL(req.url, 'http://x').searchParams.get('role') ?? 'none').replace(/[^a-z0-9-]/g, '');
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
    res.end(`<!doctype html><title>cua626-${role}</title><p>${role}</p>`);
  });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const urlOf = role => `http://${role}.localhost:${server.address().port}/p?role=${role}`;

const {createPeer, frameDecoder} = await import(pathToFileURL(join(TREE, 'src/chrome/protocol.mjs')).href);
const socket = connect(SOCKET);
await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
const decode = frameDecoder();
const peer = createPeer({send: bytes => socket.write(bytes), handlers: {ping: () => 'pong', onCDPEvent: () => {}, onCDPDetach: () => {}, onDownloadChange: () => {}}});
socket.on('data', chunk => { for (const m of decode(chunk)) peer.receive(m); });
const sessionOf = (session_id, turn_id) => ({
  call: (method, params = {}) => peer.request(method, {session_id, turn_id, session_context: 'live', ...params}),
  end: () => peer.request('turnEnded', {session_id, turn_id}),
});

const [dtPort, dtPath] = readFileSync(join(UDD, 'DevToolsActivePort'), 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${dtPort}${dtPath}`);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, {once: true}); ws.addEventListener('error', () => reject(new Error('no DevTools socket')), {once: true}); });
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
let workerSession = null;
async function inWorker(expression) {
  if (!workerSession) {
    const worker = (await targets()).find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${EXTENSION_ID}/`));
    workerSession = (await dt('Target.attachToTarget', {targetId: worker.targetId, flatten: true})).sessionId;
  }
  const r = await dt('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}, workerSession);
  if (r.exceptionDetails) throw new Error(`worker: ${r.exceptionDetails.text}`);
  return r.result.value;
}
const chromeWindows = () => inWorker('chrome.windows.getAll({populate: true}).then(ws => ws.map(w => ({id: w.id, focused: w.focused, state: w.state, left: w.left, top: w.top, width: w.width, height: w.height, tabs: w.tabs.map(t => t.id)})))');
function macState() {
  const out = spawnSync(WINLIST, [], {encoding: 'utf8'});
  if (out.status !== 0) throw new Error(`mac-windows exited ${out.status}`);
  const state = JSON.parse(out.stdout);
  state.windows = state.windows.filter(w => w.layer >= 0 && w.layer <= 3 && w.w >= 100 && w.h >= 100);
  return state;
}

let appOut = null, appPid = null;
const appLines = () => (appOut && existsSync(appOut) ? readFileSync(appOut, 'utf8').trim().split('\n').filter(Boolean) : []);
async function snapshot(kase, when, cuaTab) {
  const mac = macState(), chrome = await chromeWindows();
  const cuaWin = cuaTab ? chrome.find(w => w.tabs.includes(cuaTab))?.id ?? null : null;
  const order = mac.windows.map(w => ({number: w.number, owner: w.owner, pid: w.pid, layer: w.layer, onScreen: w.onScreen, bounds: `${w.x},${w.y} ${w.w}x${w.h}`}));
  const row = {kind: 'front', case: kase, when, frontmost: mac.frontmost, chromeFocused: chrome.find(w => w.focused)?.id ?? null, chrome, cuaWindow: cuaWin,
    order, app: appLines().at(-1) ?? null};
  record(row);
  const onScreen = order.filter(w => w.onScreen).map(w => `${w.owner === 'Google Chrome for Testing' ? 'Chrome' : w.owner}#${w.number}(${w.bounds})`);
  say(`${kase} ${when}: frontmost ${mac.frontmost?.bundleId ?? 'none'}; Chrome's focused window ${row.chromeFocused}${cuaWin ? ` (cua's is ${cuaWin})` : ''}; the fixture app says "${row.app ?? '-'}"; on screen, front to back: ${onScreen.join(' > ')}`);
  return row;
}
async function openFirstTab(kase, sessionId) {
  const before = await snapshot(kase, 'before', null);
  const s = sessionOf(sessionId, 't1');
  const started = performance.now();
  const tab = await s.call('createTab', {});
  const ms = Math.round(performance.now() - started);
  await snapshot(kase, 'right-after', tab.id);
  await sleep(1500);
  const settled = await snapshot(kase, '1.5s-after', tab.id);
  const chromeWin = settled.chrome.find(w => w.id === settled.cuaWindow);
  // cua's window on the window server: the on-screen Chrome window that was not there before
  const cuaMac = settled.order.find(w => w.onScreen && w.owner === 'Google Chrome for Testing' && !before.order.some(x => x.number === w.number));
  const position = settled.order.filter(w => w.onScreen).findIndex(w => w === cuaMac);
  say(`${kase}: createTab answered in ${ms} ms; cua's window ${settled.cuaWindow} at ${chromeWin ? `${chromeWin.left},${chromeWin.top} ${chromeWin.width}x${chromeWin.height}` : '?'}, focused ${chromeWin?.focused}; on the window server it is #${cuaMac?.number ?? '?'} at position ${position} of ${settled.order.filter(w => w.onScreen).length} on screen (0 = front)`);
  record({kind: 'front-result', case: kase, createMs: ms, cuaWindow: settled.cuaWindow, macNumber: cuaMac?.number ?? null, position});
  return s;
}

let code = 0;
try {
  const launch = (await targets()).find(t => t.type === 'page');
  await dt('Page.navigate', {url: urlOf('person-a')}, (await dt('Target.attachToTarget', {targetId: launch.targetId, flatten: true})).sessionId);
  const personA = await targetOf(urlOf('person-a'));
  spawn(CHROME, [`--user-data-dir=${UDD}`, '--profile-directory=Default', '--new-window', urlOf('person-b')], {stdio: 'ignore', detached: true}).unref();
  const personB = await targetOf(urlOf('person-b'));
  await dt('Target.activateTarget', {targetId: personB});
  await sleep(1500);

  // --- case 1: another application frontmost, the person working in its window
  appOut = `${OUT}.app.txt`;
  const opened = spawnSync('open', ['-n', APP, '--stdout', appOut, '--args', '100', '120', '760', '480'], {encoding: 'utf8'});
  if (opened.status !== 0) throw new Error(`open the fixture app: exit ${opened.status}`);
  for (let i = 0; i < 100 && !appLines().some(l => / ready /.test(l)); i++) await sleep(100);
  appPid = Number(/ ready (\d+)/.exec(appLines().find(l => / ready /.test(l)) ?? '')?.[1]) || null;
  for (let i = 0; i < 50 && macState().frontmost?.pid !== appPid; i++) await sleep(200);
  await sleep(1000);
  say(`the fixture app is pid ${appPid}; frontmost ${JSON.stringify(macState().frontmost)}`);
  const one = await openFirstTab('other-app-frontmost', 'cua626-front-1');
  await one.end();
  await sleep(1000);

  // --- case 2: Chrome the active application, every window of the person's minimized
  if (appPid) process.kill(appPid, 'SIGTERM');
  await sleep(1500);
  await dt('Target.activateTarget', {targetId: personB});
  await sleep(1000);
  for (const t of [personA, personB]) {
    const {windowId} = await dt('Browser.getWindowForTarget', {targetId: t});
    await dt('Browser.setWindowBounds', {windowId, bounds: {windowState: 'minimized'}});
  }
  await sleep(2000);
  say(`after minimizing the person's windows: frontmost ${JSON.stringify(macState().frontmost)}`);
  const two = await openFirstTab('chrome-active-all-minimized', 'cua626-front-2');
  await two.end();
} catch (error) {
  say(`ERROR ${error?.stack ?? error}`);
  record({kind: 'error', error: String(error?.stack ?? error)});
  code = 1;
} finally {
  if (appPid) { try { process.kill(appPid, 'SIGKILL'); } catch {} }
  ws.close();
  socket.destroy();
  server.close();
}
process.exit(code);
