#!/usr/bin/env node
// #626 (probe branch only, ruling 1337): whether a window of cua's own can sit mostly off-screen in a corner, as a strip,
// and still keep its tab fast. hosted-corner via hosted-macos.sh corner.
//   node corner.mjs --tree <checkout> --socket <host socket> --udd <user-data-dir> --chrome <binary>
//        --winlist-bin <mac-windows> --screen-bin <mac-screen> --app <fixture app bundle> --out <rows.jsonl> --shots <prefix>
// 1. limits: chrome.windows.create {url, focused: false, left, top, width, height} from the extension's worker (the call
//    the product would make), for several placements; the bounds Chrome reports and the window server's, 1 s later and
//    3 s later (whether macOS moves it back), the frontmost app before and after; then the window is closed.
// 2. the person works in another app whose window fills the work area (the fixture, frontmost, key). A window opened at
//    the chosen corner placement; its only tab claimed by a session and driven through the host: under one burner per
//    core, 40 rounds of five commands (a) as opened, (b) after the person clicks their app (SIGUSR1 to the fixture,
//    which orders its window front and activates). Each state: the stacking order, the overlap of cua's window with
//    the fixture's window and the part of cua's window on screen and not under another window, in points.
// 3. a screenshot of the screen (screencapture -x) before, after opening, and after the click.
import {appendFileSync, readFileSync, existsSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {cpus, loadavg} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), SOCKET = need('socket'), UDD = need('udd'), OUT = need('out'), WINLIST = need('winlist-bin');
const SCREEN = need('screen-bin'), APP = need('app'), SHOTS = need('shots');
const EXTENSION_ID = 'jkejaaijdfpohkdhankllbekkhmnippb';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({at: new Date().toISOString(), ...row}) + '\n');
const say = line => process.stdout.write(`corner-626: ${line}\n`);

const server = await new Promise(resolve => {
  const s = createServer((req, res) => { res.writeHead(200, {'content-type': 'text/html'}); res.end('<!doctype html><title>cua626-corner</title><button id="go">go</button><ul>' + '<li class="row">r</li>'.repeat(20) + '</ul>'); });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const PAGE = `http://corner.localhost:${server.address().port}/p`;

const {createPeer, frameDecoder} = await import(pathToFileURL(join(TREE, 'src/chrome/protocol.mjs')).href);
const socket = connect(SOCKET);
await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
const decode = frameDecoder();
const peer = createPeer({send: bytes => socket.write(bytes), handlers: {ping: () => 'pong', onCDPEvent: () => {}, onCDPDetach: () => {}, onDownloadChange: () => {}}});
socket.on('data', chunk => { for (const m of decode(chunk)) peer.receive(m); });
const S = {session_id: 'cua626-corner', turn_id: 't1', session_context: 'live'};
const call = (method, params = {}) => peer.request(method, {...S, ...params});
async function cdp(tabId, method, commandParams = {}) {
  const started = performance.now();
  try {
    const result = await call('executeCdp', {target: {tabId}, method, commandParams, timeoutMs: 30_000, preserveDebuggerOnTimeout: true});
    return {ok: true, ms: performance.now() - started, result};
  } catch (error) { return {ok: false, ms: performance.now() - started, error: String(error?.message ?? error).slice(0, 160)}; }
}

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
let workerSession = null;
async function inWorker(expression) {
  if (!workerSession) {
    const worker = (await dt('Target.getTargets')).targetInfos.find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${EXTENSION_ID}/`));
    workerSession = (await dt('Target.attachToTarget', {targetId: worker.targetId, flatten: true})).sessionId;
  }
  const r = await dt('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}, workerSession);
  if (r.exceptionDetails) return {error: String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0]};
  return r.result.value;
}
const json = (bin, a = []) => { const o = spawnSync(bin, a, {encoding: 'utf8'}); if (o.status !== 0) throw new Error(`${bin} exited ${o.status}`); return JSON.parse(o.stdout); };
const macState = () => { const s = json(WINLIST); s.windows = s.windows.filter(w => w.layer >= 0 && w.layer <= 3 && w.w >= 1 && w.h >= 1); return s; };
const box = w => ({x: w.x ?? w.left, y: w.y ?? w.top, w: w.w ?? w.width, h: w.h ?? w.height});
const fmt = b => `${b.x},${b.y} ${b.w}x${b.h}`;
const inter = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); const r = Math.min(a.x + a.w, b.x + b.w), t = Math.min(a.y + a.h, b.y + b.h); return r > x && t > y ? {x, y, w: r - x, h: t - y} : null; };
const area = b => (b ? b.w * b.h : 0);
// the part of `target` on the display and under no window in front of it (a grid of 2-point cells: exact enough)
function visibleArea(target, inFront, display) {
  const on = inter(target, display);
  if (!on) return 0;
  let n = 0;
  for (let x = on.x; x < on.x + on.w; x += 2) for (let y = on.y; y < on.y + on.h; y += 2) {
    if (!inFront.some(w => x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h)) n += Math.min(2, on.x + on.w - x) * Math.min(2, on.y + on.h - y);
  }
  return n;
}
function shot(name) {
  const path = `${SHOTS}-${name}.png`;
  const r = spawnSync('screencapture', ['-x', path], {encoding: 'utf8'});
  say(`screenshot ${name}: exit ${r.status}${existsSync(path) ? '' : ' (no file)'}`);
  record({kind: 'shot', name, status: r.status, file: existsSync(path)});
}

let code = 0, appPid = null;
try {
  const scr = json(SCREEN);
  const D = scr.frame, Wk = scr.work;
  say(`display ${fmt(D)}, work area ${fmt(Wk)}, scale ${scr.scale}`);
  record({kind: 'screen', ...scr});

  // --- the person: their Chrome window behind, their app in front filling the work area, frontmost
  const appOut = `${OUT}.app.txt`;
  if (spawnSync('open', ['-n', APP, '--stdout', appOut, '--args', String(Wk.x), String(Wk.y), String(Wk.w), String(Wk.h)]).status !== 0) throw new Error('open the fixture app');
  const lines = () => (existsSync(appOut) ? readFileSync(appOut, 'utf8').trim().split('\n') : []);
  for (let i = 0; i < 100 && !lines().some(l => / ready /.test(l)); i++) await sleep(100);
  appPid = Number(/ ready (\d+)/.exec(lines().find(l => / ready /.test(l)) ?? '')?.[1]);
  for (let i = 0; i < 50 && macState().frontmost?.pid !== appPid; i++) await sleep(200);
  await sleep(1000);
  const fixtureWin = () => macState().windows.find(w => w.pid === appPid && w.onScreen);
  say(`the fixture app ${appPid}: frontmost ${macState().frontmost?.bundleId}; its window ${fixtureWin() ? fmt(box(fixtureWin())) : 'not on screen'}`);
  shot('0-before');

  // --- 1. limits
  const R = D.x + D.w, B = D.y + D.h;
  const trials = [
    ['corner-br-60', {left: R - 60, top: B - 60, width: 480, height: 360}],
    ['corner-br-30', {left: R - 30, top: B - 30, width: 480, height: 360}],
    ['corner-br-min', {left: R - 60, top: B - 60, width: 1, height: 1}],
    ['corner-tr-60', {left: R - 60, top: Wk.y, width: 480, height: 360}],
    ['corner-bl-60', {left: D.x - 420, top: B - 60, width: 480, height: 360}],
    ['edge-right-60', {left: R - 60, top: Wk.y + 100, width: 800, height: 600}],
    ['edge-bottom-60', {left: D.x + 200, top: B - 60, width: 800, height: 600}],
    ['off-screen', {left: R + 50, top: Wk.y + 100, width: 400, height: 300}],
    ['above-top', {left: D.x + 200, top: D.y - 300, width: 480, height: 360}],
  ];
  for (const [name, bounds] of trials) {
    const before = macState();
    const made = await inWorker(`chrome.windows.create(${JSON.stringify({url: 'about:blank', focused: false, ...bounds})}).then(w => ({id: w.id, left: w.left, top: w.top, width: w.width, height: w.height, state: w.state, focused: w.focused}))`);
    if (made.error) { say(`${name} ${JSON.stringify(bounds)}: refused: ${made.error}`); record({kind: 'limit', name, asked: bounds, error: made.error}); continue; }
    const read = async when => {
      const c = await inWorker(`chrome.windows.get(${made.id}).then(w => ({left: w.left, top: w.top, width: w.width, height: w.height, focused: w.focused, state: w.state}))`);
      const m = macState();
      const mine = m.windows.find(w => w.pid !== appPid && /Chrome/.test(w.owner) && !before.windows.some(x => x.number === w.number));
      const b = mine ? box(mine) : null;
      const onDisplay = b ? area(inter(b, D)) : 0;
      return {when, chrome: c, server: b ? {...b, onScreen: mine.onScreen, position: m.windows.filter(w => w.onScreen).indexOf(mine)} : null, onDisplay, frontmost: m.frontmost?.bundleId};
    };
    const r1 = await (async () => { await sleep(1000); return read('1s'); })();
    const r3 = await (async () => { await sleep(2000); return read('3s'); })();
    record({kind: 'limit', name, asked: bounds, returned: made, r1, r3});
    say(`${name} asked ${fmt(box(bounds))}: create answered ${fmt(box(made))}; Chrome after 3 s ${fmt(box(r3.chrome))}, focused ${r3.chrome.focused}; window server ${r3.server ? `${fmt(r3.server)} on screen ${r3.server.onScreen}, position ${r3.server.position}` : 'none'}; ${r3.onDisplay} square points on the display; moved between 1 s and 3 s: ${JSON.stringify(r1.server) !== JSON.stringify(r3.server)}; frontmost ${r3.frontmost}`);
    await inWorker(`chrome.windows.remove(${made.id})`);
    await sleep(500);
  }

  // --- 2. the corner strip in use: chosen as the bottom-right 60-point strip
  const corner = {left: R - 60, top: B - 60, width: 480, height: 360};
  const before = macState();
  const made = await inWorker(`chrome.windows.create(${JSON.stringify({url: PAGE, focused: false, ...corner})}).then(w => ({id: w.id, tabId: w.tabs[0].id}))`);
  await sleep(1500);
  shot('1-opened');
  const user = (await call('getUserTabs')).find(t => t.id === made.tabId);
  await call('claimUserTab', {tabId: user.id});
  await call('attach', {tabId: user.id});
  for (const [m, p] of [['Emulation.setFocusEmulationEnabled', {enabled: true}], ['Page.enable', {}]]) await cdp(user.id, m, p);
  const state = when => {
    const m = macState();
    const on = m.windows.filter(w => w.onScreen);
    const mine = m.windows.find(w => /Chrome/.test(w.owner) && !before.windows.some(x => x.number === w.number));
    const fx = on.find(w => w.pid === appPid);
    const at = on.indexOf(mine), fxAt = on.indexOf(fx);
    const cuaBox = box(mine), fxBox = fx ? box(fx) : null;
    const overlap = fxBox ? inter(cuaBox, fxBox) : null;
    const visible = visibleArea(cuaBox, on.slice(0, Math.max(0, at)).map(box), D);
    const row = {kind: 'corner-state', when, frontmost: m.frontmost?.bundleId, cua: {...cuaBox, position: at}, fixture: fxBox ? {...fxBox, position: fxAt} : null,
      overlapPoints: area(overlap), overlapOfFixturePct: fxBox ? Math.round(10000 * area(overlap) / area(fxBox)) / 100 : null,
      coversFixture: at >= 0 && fxAt >= 0 && at < fxAt, visiblePoints: visible, fixtureSays: lines().at(-1)};
    record(row);
    say(`${when}: frontmost ${row.frontmost}; cua's window ${fmt(cuaBox)} at position ${at}, the fixture's ${fxBox ? fmt(fxBox) : '-'} at ${fxAt}; cua's over the fixture: ${row.coversFixture}; overlap ${row.overlapPoints} square points (${row.overlapOfFixturePct}% of the fixture's window); cua's window visible: ${visible} square points; the fixture says "${row.fixtureSays}"`);
    return row;
  };
  state('opened');
  for (let i = 0; i < 72 && loadavg()[0] >= 4; i++) await sleep(5000);
  const burners = Array.from({length: cpus().length}, () => spawn('yes', [], {stdio: 'ignore'}));
  const measure = async (label, tabId = user.id) => {
    const ms = [];
    for (let r = 0; r < 40; r++) {
      await sleep([0, 50, 250][r % 3]);
      for (const [m, p] of [['Runtime.evaluate', {expression: '1+1', returnByValue: true}], ['DOM.getDocument', {depth: 1}], ['Runtime.evaluate', {expression: 'document.title', returnByValue: true}],
        ['Input.dispatchMouseEvent', {type: 'mouseMoved', x: 20, y: 20, button: 'none', buttons: 0, modifiers: 0}], ['Runtime.evaluate', {expression: 'document.visibilityState', returnByValue: true}]]) {
        const x = await cdp(tabId, m, p);
        ms.push(x.ok ? x.ms : Infinity);
        record({kind: 'sample', label, method: m, ok: x.ok, ms: Math.round(x.ms * 1000) / 1000});
      }
    }
    const s = ms.filter(Number.isFinite).sort((a, b) => a - b);
    const st = {label, n: ms.length, failed: ms.length - s.length, median: s[Math.floor(s.length / 2)], max: s.at(-1), slow250: s.filter(v => v >= 250).length, slow1000: s.filter(v => v >= 1000).length};
    record({kind: 'stats', ...st});
    say(`speed ${label}: ${st.n} commands, ${st.failed} failed, median ${st.median?.toFixed(2)} ms, max ${st.max?.toFixed(1)} ms, ${st.slow250} at 250 ms or more, ${st.slow1000} at 1 s or more`);
  };
  await measure('as-opened');
  state('after-rounds-as-opened');
  process.kill(appPid, 'SIGUSR1');                   // the person clicks their app's window
  await sleep(1500);
  shot('2-after-click');
  state('after-click');
  await measure('after-click');
  state('after-rounds-after-click');
  // narrower strips, each a fresh window at the corner, opened over the person's app (which has the focus)
  await inWorker(`chrome.windows.remove(${made.id})`);
  for (const strip of [30, 10]) {
    await sleep(1000);
    const b0 = macState();
    const w = await inWorker(`chrome.windows.create(${JSON.stringify({url: PAGE, focused: false, left: R - strip, top: B - strip, width: 480, height: 360})}).then(w => ({id: w.id, tabId: w.tabs[0].id, left: w.left, top: w.top, width: w.width, height: w.height}))`);
    await sleep(1500);
    const m = macState();
    const mine = m.windows.find(x => /Chrome/.test(x.owner) && !b0.windows.some(y => y.number === x.number));
    const on = m.windows.filter(x => x.onScreen);
    const vis = mine ? visibleArea(box(mine), on.slice(0, Math.max(0, on.indexOf(mine))).map(box), D) : 0;
    say(`strip ${strip}: Chrome ${fmt(box(w))}; window server ${mine ? fmt(box(mine)) : 'none'} at position ${on.indexOf(mine)}; visible ${vis} square points`);
    record({kind: 'strip', strip, chrome: w, server: mine ? box(mine) : null, position: on.indexOf(mine), visible: vis});
    await call('claimUserTab', {tabId: w.tabId});
    await call('attach', {tabId: w.tabId});
    for (const [mm, pp] of [['Emulation.setFocusEmulationEnabled', {enabled: true}], ['Page.enable', {}]]) await cdp(w.tabId, mm, pp);
    await measure(`strip-${strip}`, w.tabId);
    await inWorker(`chrome.windows.remove(${w.id})`);
  }
  for (const b of burners) b.kill('SIGKILL');
} catch (error) {
  say(`ERROR ${error?.stack ?? error}`);
  record({kind: 'error', error: String(error?.stack ?? error)});
  code = 1;
} finally {
  if (appPid) { try { process.kill(appPid, 'SIGKILL'); } catch {} }
  spawnSync('pkill', ['-KILL', '-x', 'yes']);
  ws.close();
  socket.destroy();
  server.close();
}
process.exit(code);
