#!/usr/bin/env node
// #626 (probe branch only): does a window opened with explicit bounds open at the back, without a pop-over, and does its
// tab stay fast while hidden? hosted-macos.sh back.
//   node back.mjs --tree <checkout> --socket <host socket> --udd <user-data-dir> --winlist-bin <mac-windows>
//        --screen-bin <mac-screen> --app <fixture app bundle> --out <rows.jsonl> --shots <prefix>
// The window is opened as the product opens it (chrome.windows.create {url, focused: false[, left, top, width,
// height]} from the extension's worker); its only tab is claimed by a session and driven through the host. Under one
// CPU burner per core, for each trial, with explicit bounds (980x630 at the work area's top left) or without:
//   1. hidden: the person's app (a window filling the work area) frontmost; cua's window opened; its order, a
//      screenshot, 100 commands;
//   2. shown: cua's window brought forward and focused (chrome.windows.update {focused: true}, standing in for the
//      person clicking it); 50 commands; then covered: the person clicks their app again (its window over cua's,
//      fully); 100 commands;
// Trials: bounds, none, bounds. Then the hold (ruling 1343), three times: a window opened hidden with explicit bounds,
// its tab driven steadily for 5 minutes WITHOUT focus emulation, so each round's document.visibilityState is Chrome's
// own account of the window (occlusion); during it, one at a time and timestamped: another app activated with a window
// over the area (60 s), that window closed (120 s), one of the person's Chrome windows minimized and restored (180 s),
// Chrome's front window changed (240 s), the person's app clicked again (270 s). Per 15 s interval: the speed and the
// visibility. Then 3. Chrome frontmost, no other app (the person's app quit, their Chrome window B focused): cua's
// window opened with bounds, then without; order, screenshot, 100 commands each.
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
const CHROME = args.chrome;
const EXTENSION_ID = 'jkejaaijdfpohkdhankllbekkhmnippb';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({at: new Date().toISOString(), ...row}) + '\n');
const say = line => process.stdout.write(`back-626: ${line}\n`);

const server = await new Promise(resolve => {
  const s = createServer((req, res) => { res.writeHead(200, {'content-type': 'text/html'}); res.end('<!doctype html><title>cua626-back</title><button id="go">go</button><ul>' + '<li class="row">r</li>'.repeat(20) + '</ul>'); });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const urlOf = role => `http://${role}.localhost:${server.address().port}/p?role=${role}`;

const {createPeer, frameDecoder} = await import(pathToFileURL(join(TREE, 'src/chrome/protocol.mjs')).href);
const socket = connect(SOCKET);
await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
const decode = frameDecoder();
const peer = createPeer({send: bytes => socket.write(bytes), handlers: {ping: () => 'pong', onCDPEvent: () => {}, onCDPDetach: () => {}, onDownloadChange: () => {}}});
socket.on('data', chunk => { for (const m of decode(chunk)) peer.receive(m); });
const S = {session_id: 'cua626-back', turn_id: 't1', session_context: 'live'};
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
  if (r.exceptionDetails) throw new Error(`worker: ${String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0]}`);
  return r.result.value;
}
const json = bin => { const o = spawnSync(bin, [], {encoding: 'utf8'}); if (o.status !== 0) throw new Error(`${bin} exited ${o.status}`); return JSON.parse(o.stdout); };
const macState = () => { const s = json(WINLIST); s.windows = s.windows.filter(w => w.layer >= 0 && w.layer <= 3 && w.w >= 100 && w.h >= 100); return s; };
const fmt = b => `${b.x},${b.y} ${b.w}x${b.h}`;
const inter = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), r = Math.min(a.x + a.w, b.x + b.w), t = Math.min(a.y + a.h, b.y + b.h); return r > x && t > y ? {x, y, w: r - x, h: t - y} : null; };
let D = null;
function visibleOf(target, inFront) {
  const on = inter(target, D);
  if (!on) return 0;
  let n = 0;
  for (let x = on.x; x < on.x + on.w; x += 4) for (let y = on.y; y < on.y + on.h; y += 4)
    if (!inFront.some(w => x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h)) n += Math.min(4, on.x + on.w - x) * Math.min(4, on.y + on.h - y);
  return n;
}
let appPid = null, appOut = null;
// Another instance of the fixture app, launched as a person launches an app: -> its pid
async function launchApp(outFile, x, y, w, h) {
  if (spawnSync('open', ['-n', APP, '--stdout', outFile, '--args', String(x), String(y), String(w), String(h)]).status !== 0) throw new Error('open the fixture app');
  const lines = () => (existsSync(outFile) ? readFileSync(outFile, 'utf8').trim().split('\n') : []);
  for (let i = 0; i < 100 && !lines().some(l => / ready /.test(l)); i++) await sleep(100);
  return Number(/ ready (\d+)/.exec(lines().find(l => / ready /.test(l)) ?? '')?.[1]);
}
const appLines = () => (appOut && existsSync(appOut) ? readFileSync(appOut, 'utf8').trim().split('\n') : []);
function where(label, number) {
  const m = macState();
  const on = m.windows.filter(w => w.onScreen);
  const mine = on.find(w => w.number === number);
  const at = on.indexOf(mine);
  const visible = mine ? visibleOf({x: mine.x, y: mine.y, w: mine.w, h: mine.h}, on.slice(0, Math.max(0, at)).map(w => ({x: w.x, y: w.y, w: w.w, h: w.h}))) : 0;
  const row = {kind: 'where', label, frontmost: m.frontmost?.bundleId, cua: mine ? {x: mine.x, y: mine.y, w: mine.w, h: mine.h} : null, position: at, of: on.length,
    order: on.map(w => `${/Chrome/.test(w.owner) ? (w.number === number ? 'CUA' : 'Chrome') : w.owner}#${w.number}(${fmt(w)})`), visible};
  record(row);
  say(`${label}: frontmost ${row.frontmost}; cua's window ${mine ? fmt(row.cua) : 'not on screen'} at position ${at} of ${on.length}; ${visible} square points of it show; order: ${row.order.join(' > ')}`);
  return row;
}
function shot(name) { const r = spawnSync('screencapture', ['-x', `${SHOTS}-${name}.png`]); say(`screenshot ${name}: exit ${r.status}`); }
async function measure(label, tabId, rounds) {
  const ms = [];
  for (let r = 0; r < rounds; r++) {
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
  return st;
}
const results = [];

let code = 0;
const burners = [];
try {
  const scr = json(SCREEN);
  D = scr.frame; const WK = scr.work;
  const BOUNDS = {left: WK.x, top: WK.y, width: 980, height: 630};
  say(`display ${fmt(D)}, work area ${fmt(WK)}; explicit bounds ${JSON.stringify(BOUNDS)}`);
  // the person's Chrome windows: the launch window, and B opened as a person opens one
  const launch = (await dt('Target.getTargets')).targetInfos.find(t => t.type === 'page');
  await dt('Page.navigate', {url: urlOf('person-a')}, (await dt('Target.attachToTarget', {targetId: launch.targetId, flatten: true})).sessionId);
  if (CHROME) spawn(CHROME, [`--user-data-dir=${UDD}`, '--profile-directory=Default', '--new-window', urlOf('person-b')], {stdio: 'ignore', detached: true}).unref();
  await sleep(2500);
  const personB = (await inWorker(`chrome.windows.getAll({populate: true}).then(ws => ws.find(w => w.tabs.some(t => t.url.includes('person-b')))?.id ?? null)`));
  // the person's app, filling the work area, frontmost
  appOut = `${OUT}.app.txt`;
  if (spawnSync('open', ['-n', APP, '--stdout', appOut, '--args', String(WK.x), String(WK.y), String(WK.w), String(WK.h)]).status !== 0) throw new Error('open the fixture app');
  for (let i = 0; i < 100 && !appLines().some(l => / ready /.test(l)); i++) await sleep(100);
  appPid = Number(/ ready (\d+)/.exec(appLines().find(l => / ready /.test(l)) ?? '')?.[1]);
  for (let i = 0; i < 50 && macState().frontmost?.pid !== appPid; i++) await sleep(200);
  await sleep(1000);
  for (let i = 0; i < 72 && loadavg()[0] >= 4; i++) await sleep(5000);
  for (let i = 0; i < cpus().length; i++) burners.push(spawn('yes', [], {stdio: 'ignore'}));
  say(`the person's app pid ${appPid}, frontmost ${macState().frontmost?.pid === appPid}; ${burners.length} burners`);

  const open = async (label, withBounds) => {
    const before = macState();
    const made = await inWorker(`chrome.windows.create(${JSON.stringify({url: urlOf(label), focused: false, ...(withBounds ? BOUNDS : {})})}).then(w => ({id: w.id, tabId: w.tabs[0].id, left: w.left, top: w.top, width: w.width, height: w.height}))`);
    await sleep(1500);
    const mine = macState().windows.find(w => /Chrome/.test(w.owner) && !before.windows.some(x => x.number === w.number));
    await call('claimUserTab', {tabId: made.tabId});
    await call('attach', {tabId: made.tabId});
    for (const [m, p] of [['Emulation.setFocusEmulationEnabled', {enabled: true}], ['Page.enable', {}]]) await cdp(made.tabId, m, p);
    return {...made, number: mine?.number};
  };
  const trials = ['bounds', 'none', 'bounds'];
  for (const [i, kind] of trials.entries()) {
    const t = `t${i + 1}-${kind}`;
    process.kill(appPid, 'SIGUSR1');                 // the person is in their app
    await sleep(1200);
    const w = await open(`${t}`, kind === 'bounds');
    say(`${t}: Chrome placed it at ${w.left},${w.top} ${w.width}x${w.height}`);
    const hid = where(`${t} 1-opened`, w.number);
    shot(`${t}-1-opened`);
    const s1 = await measure(`${t} 1-as-opened`, w.tabId, 20);
    await inWorker(`chrome.windows.update(${w.id}, {focused: true})`);   // the person clicks cua's window
    await sleep(1500);
    const shown = where(`${t} 2-shown`, w.number);
    const s2 = await measure(`${t} 2-shown`, w.tabId, 10);
    process.kill(appPid, 'SIGUSR1');                 // and then their app again: it covers cua's window
    await sleep(1500);
    const cov = where(`${t} 2-covered-again`, w.number);
    shot(`${t}-2-covered-again`);
    const s3 = await measure(`${t} 2-covered-again`, w.tabId, 20);
    results.push({trial: t, bounds: kind === 'bounds', opened: {position: hid.position, visible: hid.visible, ...s1}, shown: {position: shown.position, visible: shown.visible, ...s2}, coveredAgain: {position: cov.position, visible: cov.visible, ...s3}});
    await inWorker(`chrome.windows.remove(${w.id})`);
    await sleep(1000);
  }
  // the hold, three times
  const personA = await inWorker(`chrome.windows.getAll({populate: true}).then(ws => ws.find(w => w.tabs.some(t => t.url.includes('person-a')))?.id ?? null)`);
  for (const rep of [1, 2, 3]) {
    const t = `hold${rep}`;
    process.kill(appPid, 'SIGUSR1');
    await sleep(1200);
    const before = macState();
    const made = await inWorker(`chrome.windows.create(${JSON.stringify({url: urlOf(t), focused: false, ...BOUNDS})}).then(w => ({id: w.id, tabId: w.tabs[0].id}))`);
    await sleep(1500);
    const number = macState().windows.find(w => /Chrome/.test(w.owner) && !before.windows.some(x => x.number === w.number))?.number;
    await call('claimUserTab', {tabId: made.tabId});
    await call('attach', {tabId: made.tabId});
    await cdp(made.tabId, 'Page.enable', {});       // no focus emulation: visibilityState is Chrome's own
    where(`${t} opened`, number);
    const events = [
      [60, 'another app activated, its window over the area', async () => { const pid = await launchApp(`${OUT}.app2-${rep}.txt`, BOUNDS.left + 100, BOUNDS.top + 100, 400, 300); holdState.app2 = pid; return `pid ${pid}`; }],
      [120, 'that window closed (its app quit)', async () => { try { process.kill(holdState.app2, 'SIGKILL'); } catch {} return ''; }],
      [180, 'the person\'s Chrome window A minimized and restored', async () => { await inWorker(`chrome.windows.update(${personA}, {state: 'minimized'})`); await sleep(1500); await inWorker(`chrome.windows.update(${personA}, {state: 'normal'})`); return ''; }],
      [240, 'Chrome\'s front window changed (the person focuses their window B)', async () => { await inWorker(`chrome.windows.update(${personB}, {focused: true})`); return ''; }],
      [270, 'the person clicks their app again', async () => { process.kill(appPid, 'SIGUSR1'); return ''; }],
    ];
    const holdState = {};
    const started = Date.now();
    const samples = [];
    let next = 0;
    while (Date.now() - started < 300_000) {
      const at = (Date.now() - started) / 1000;
      if (next < events.length && at >= events[next][0]) {
        const [when, what, act] = events[next++];
        const detail = await act().catch(error => `failed: ${error.message}`);
        record({kind: 'event', hold: t, at: Math.round(at * 10) / 10, what, detail});
        say(`${t} +${at.toFixed(1)} s: ${what} ${detail}`);
        await sleep(300);
        where(`${t} after ${when} s event`, number);
      }
      for (const [m, p] of [['Runtime.evaluate', {expression: '1+1', returnByValue: true}], ['DOM.getDocument', {depth: 1}], ['Input.dispatchMouseEvent', {type: 'mouseMoved', x: 20, y: 20, button: 'none', buttons: 0, modifiers: 0}]]) {
        const x = await cdp(made.tabId, m, p);
        samples.push({at: (Date.now() - started) / 1000, ms: x.ok ? x.ms : Infinity});
      }
      const v = await cdp(made.tabId, 'Runtime.evaluate', {expression: 'document.visibilityState', returnByValue: true});
      samples.push({at: (Date.now() - started) / 1000, ms: v.ok ? v.ms : Infinity, vis: v.result?.result?.value ?? 'error'});
      await sleep(200);
    }
    const intervals = [];
    for (let from = 0; from < 300; from += 15) {
      const xs = samples.filter(x => x.at >= from && x.at < from + 15);
      const ms = xs.map(x => x.ms).filter(Number.isFinite).sort((a, b) => a - b);
      const vis = [...new Set(xs.filter(x => x.vis).map(x => x.vis))].join('/');
      const row = {kind: 'hold-interval', hold: t, from, n: xs.length, failed: xs.length - ms.length, median: ms[Math.floor(ms.length / 2)], max: ms.at(-1), slow250: ms.filter(v => v >= 250).length, vis};
      record(row);
      intervals.push(row);
    }
    say(`${t}: | from s | commands | median | max | ≥250 ms | visibilityState |`);
    for (const x of intervals) say(`${t}: | ${x.from} | ${x.n} | ${x.median?.toFixed(2)} ms | ${x.max?.toFixed(1)} ms | ${x.slow250} | ${x.vis} |`);
    where(`${t} end`, number);
    await inWorker(`chrome.windows.remove(${made.id})`);
    await sleep(1000);
  }

  // 3. Chrome frontmost, no other app
  process.kill(appPid, 'SIGKILL');
  appPid = null;
  await sleep(1500);
  if (personB) await inWorker(`chrome.windows.update(${personB}, {focused: true})`);   // the person in their Chrome window
  await sleep(1500);
  for (const kind of ['bounds', 'none']) {
    const t = `chrome-front-${kind}`;
    const w = await open(t, kind === 'bounds');
    const hid = where(`${t} opened`, w.number);
    shot(`${t}-opened`);
    const s = await measure(`${t} as-opened`, w.tabId, 20);
    results.push({trial: t, bounds: kind === 'bounds', opened: {position: hid.position, visible: hid.visible, frontmost: hid.frontmost, ...s}});
    await inWorker(`chrome.windows.remove(${w.id})`);
    if (personB) await inWorker(`chrome.windows.update(${personB}, {focused: true})`);
    await sleep(1500);
  }
  record({kind: 'results', results});
  say('| trial | bounds | phase | position | visible pt² | median | max | ≥250 ms |');
  say('|---|---|---|---|---|---|---|---|');
  for (const r of results) for (const ph of ['opened', 'shown', 'coveredAgain']) if (r[ph])
    say(`| ${r.trial} | ${r.bounds} | ${ph} | ${r[ph].position} | ${r[ph].visible} | ${r[ph].median?.toFixed(2)} ms | ${r[ph].max?.toFixed(1)} ms | ${r[ph].slow250}/${r[ph].n} |`);
} catch (error) {
  say(`ERROR ${error?.stack ?? error}`);
  record({kind: 'error', error: String(error?.stack ?? error)});
  code = 1;
} finally {
  for (const b of burners) b.kill('SIGKILL');
  if (appPid) { try { process.kill(appPid, 'SIGKILL'); } catch {} }
  ws.close();
  socket.destroy();
  server.close();
}
process.exit(code);
