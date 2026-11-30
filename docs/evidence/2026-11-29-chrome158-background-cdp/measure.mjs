#!/usr/bin/env node
// #610: latency of single CDP commands sent through cua's extension route to tabs the person is not looking at.
// run.sh starts it on Linux; hosted-macos.sh on a hosted macOS runner (with --windows none).
//   node measure.mjs --tree <cua checkout> --socket <host socket> --chrome <binary> --udd <user-data-dir>
//        --chrome-pid <pid> --out <samples.jsonl> --label <label>
//        [--setup product|bare] [--windows x11|none|second] [--rounds 60] [--quiet <seconds>] [--dwell <seconds>]
//        [--frame-rounds <n>] [--churn <n>] [--hunt 1] [--fixes 1] [--settle <seconds>]
//        [--arrange none|covered|covered-chrome|minimized --winlist-bin <mac-windows> --cover-bin <mac-cover>]
//        [--no-press 1] [--press-test 1]
//        [--capture <cells> [--capture-popup 1] [--capture-required 1] [--shot <path prefix>]]
//        [--extra hang,other] [--map-cells 1] [--policy-read 1]
//
// It is the client of the host's backend socket, where the product has its browser service (src/browser-service):
// createTab, claimUserTab, attach and executeCdp are the service's own requests (src/chrome/host.mjs), and every CDP
// command reaches Chrome as chrome.debugger.sendCommand from extension/background.js. Where it differs from the
// product is stated in README.md beside it.
//
// Tab states (cells), all held at once so that the rounds interleave them:
//   active             the first window's own tab, claimed (claimUserTab): active tab of the focused window
//   inactive           a tab the host created there (createTab: chrome.tabs.create {active: false}): the product's default
//   win2               a second window's own tab, claimed; the window unfocused and fully covered by the first
//   win2-inactive      a tab the host created in that second window
//   minimized          a third window's own tab, claimed; the window minimized
//   minimized-inactive a tab the host created in that third window
// --extra adds tabs the host created, each on a site of its own and measured in the rounds like the rest:
//   hang               a page whose load never ends (an image the fixture never answers): Chrome keeps counting it
//                      as loading, which is the one state in which a background tab can hold a priority vote of its
//                      own without being seen or heard (LoadingPageVoter, where that feature is on)
//   other              a second plain one
// --windows none (no window manager to arrange windows with): the first two only. --windows second (also without a
// window manager): a second window opened in front of the first; `active` is its own tab, `inactive` a tab the host
// created, and `win2` the first window's own tab, now the active tab of a window behind the one in use (how far it is
// covered is the window system's cascade, not arranged).
// Setup after attach: `product` sends what the service sends (src/browser-service/cdp.mjs ensureAttachedTab:
// Emulation.setFocusEmulationEnabled, Page.enable, Target.setAutoAttach); `bare` sends nothing.
//
// Phases, in order:
//   quiet   each page's own account of its state every 10 s for --quiet seconds, nothing else sent: visibility, focus,
//           and over 2 s how many animation frames and 50 ms timer ticks it got (120 and 40 when nothing is throttled).
//   hunt    (--hunt 1) on a created tab of its own: one command at a time, the page's state after each, to find the
//           command that changes how often the tab draws.
//   rounds  to each cell in turn, each command timed on its own: Runtime.evaluate; DOM.getDocument; DOM.querySelector
//           and DOM.getAttributes (a locator's read); Input.dispatchMouseEvent moved, pressed and released (a click, as
//           src/browser-service/input.mjs sends it), then a Runtime.evaluate that reads whether the page saw the click.
//           The idle gap before a round cycles 0, 50, 250, 1000 and 3000 ms. With windows, each command of the first
//           two rounds, and each cell's turn after, is followed by a check that the first window is still the active
//           one and the third still minimized; a change is recorded with the command and the arrangement restored.
//   dwell   every tab left alone for 1, 2, 5, 10 and 20 s in turn, then one Runtime.evaluate and one mouseMoved to
//           each, for --dwell seconds: effects that begin a minute or five into a tab's time in the background.
//   frames  (--frame-rounds n) what needs the tab to draw, apart from the rounds because a screencast changes how often
//           a tab draws: a Runtime.evaluate that awaits two animation frames (capped at 5 s in the page), a mouse
//           wheel (the service's scroll), then a viewport screenshot as the service takes it (a screencast's first
//           fresh frame, else Page.captureScreenshot).
//   churn   (--churn n) n times: a tab created, attached, navigated, sent the rounds' commands three times at once,
//           and closed with its turn, as a parity case and a short agent task do: a tab's first seconds.
//   fixes   (--fixes 1) on a created tab of its own: candidate remedies one at a time, each applied, followed by four
//           clicks, the page's state, this run's processes, and 10 timed samples of what was slow: a Runtime.evaluate,
//           the mouseMoved after a click, two animation frames, and the click's three events sent with nothing
//           awaited between them.
// Every command has a 30 s limit and keeps the debugger on timeout, so a stall is measured, not cut at the host's 10 s.
import {appendFileSync, readFileSync, readdirSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {loadavg as osLoad, platform} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), SOCKET = need('socket'), CHROME = need('chrome'), UDD = need('udd'), OUT = need('out'), LABEL = need('label');
const CHROME_PID = Number(need('chrome-pid'));
const SETUP = args.setup ?? 'product';
const WINDOWS = args.windows ?? 'x11';
const ROUNDS = Number(args.rounds ?? 60), DWELL_S = Number(args.dwell ?? 0), SETTLE_S = Number(args.settle ?? 3), QUIET_S = Number(args.quiet ?? 30);
const FRAME_ROUNDS = Number(args['frame-rounds'] ?? 0), CHURN = Number(args.churn ?? 0);
const ARRANGE = args.arrange ?? null, NO_PRESS = args['no-press'] === '1', PRESS_TEST = args['press-test'] === '1';
if (ARRANGE && !['none', 'covered', 'covered-chrome', 'minimized'].includes(ARRANGE)) throw new Error('--arrange must be none, covered, covered-chrome or minimized');
const cleanups = [];                               // run at the end, whatever happened
const CAPTURE = args.capture ? args.capture.split(',') : [];
const EXTRA = args.extra ? args.extra.split(',') : [];
if (EXTRA.some(cell => !['hang', 'other'].includes(cell))) throw new Error('--extra takes hang and other');
const MAP_CELLS = args['map-cells'] === '1', POLICY_READ = args['policy-read'] === '1';
const GAPS = [0, 50, 250, 1000, 3000];
const DWELL_WAITS = [1000, 2000, 5000, 10000, 20000];
const LIMIT_MS = 30_000;
if (!['product', 'bare'].includes(SETUP)) throw new Error('--setup must be product or bare');
if (!['x11', 'none', 'second'].includes(WINDOWS)) throw new Error('--windows must be x11, none or second');
const X11 = WINDOWS === 'x11', SECOND = WINDOWS === 'second';
const CELLS = [...(X11 ? ['active', 'inactive', 'win2', 'win2-inactive', 'minimized', 'minimized-inactive'] : SECOND ? ['active', 'inactive', 'win2'] : ['active', 'inactive']), ...EXTRA];

const {createPeer, frameDecoder} = await import(pathToFileURL(join(TREE, 'src/chrome/protocol.mjs')).href);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({label: LABEL, setup: SETUP, at: new Date().toISOString(), ...row}) + '\n');
const loadavg = () => osLoad().map(v => Math.round(v * 100) / 100);
const round3 = ms => Math.round(ms * 1000) / 1000;

// --- the fixture: one quiet page per cell, each on its own site (<cell>.localhost), so no two cells share a renderer
const page = cell => `<!doctype html><meta charset="utf-8"><title>cua610-${cell}</title>
<body style="margin:0;font:16px sans-serif">
<button id="go" data-probe="p610-${cell}" style="position:absolute;left:40px;top:40px;width:200px;height:80px">go</button>
<ul id="list" style="position:absolute;top:160px">${Array.from({length: 20}, (_, i) => `<li class="row" data-i="${i}">row ${i}</li>`).join('')}</ul>
<script>
window.__clicks = 0;
document.getElementById('go').addEventListener('click', () => { window.__clicks++; });
window.__vis = [[Math.round(performance.now()), document.visibilityState]];
document.addEventListener('visibilitychange', () => window.__vis.push([Math.round(performance.now()), document.visibilityState]));
window.__life = [];
for (const type of ['freeze', 'resume']) document.addEventListener(type, () => window.__life.push([Math.round(performance.now()), type]));
</script>${cell === 'hang' ? '\n<img src="/never" alt="" width="1" height="1">' : ''}`;
const hung = [];                                   // responses never given: the image that keeps cell hang loading
const serve = (req, res) => {
  const asked = new URL(req.url, 'http://x');
  if (asked.pathname === '/never') { hung.push(res); return; }
  const cell = asked.searchParams.get('cell') ?? 'none';
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
  res.end(page(cell.replace(/[^a-z0-9-]/g, '')));
};
const listen = (host, port) => new Promise((resolve, reject) => {
  const server = createServer(serve);
  server.once('error', reject);
  server.listen(port, host, () => resolve(server));
});
const server4 = await listen('127.0.0.1', 0);
const PORT = server4.address().port;
const server6 = await listen('::1', PORT).catch(() => null);
const urlOf = cell => `http://${cell}.localhost:${PORT}/quiet?cell=${cell}`;

// --- the host socket: the backend protocol, as the browser service speaks it
const socket = connect(SOCKET);
await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
const decode = frameDecoder();
const SESSION = {session_id: `cua610-${LABEL}-${process.pid}`, turn_id: 'turn-1'};
let screencastFrames = 0;                          // screencast frames received so far
const frameWaiters = new Map();                    // tabId -> {since, resolve}: a screenshot waiting for a fresh frame
const peer = createPeer({
  send: bytes => socket.write(bytes),
  handlers: {
    ping: () => 'pong',
    // A screencast frame is acknowledged, as its consumer must, or Chrome sends no further one.
    onCDPEvent: params => {
      if (params?.method !== 'Page.screencastFrame') return;
      screencastFrames++;
      const tabId = params.source?.tabId, waiter = frameWaiters.get(tabId);
      if (waiter && params.params?.metadata?.timestamp >= waiter.since) { frameWaiters.delete(tabId); waiter.resolve(true); }
      if (tabId != null && params.params?.sessionId != null) cdp(tabId, 'Page.screencastFrameAck', {sessionId: params.params.sessionId});
    },
    onCDPDetach: params => record({kind: 'detach', ...params}),
    onDownloadChange: () => {},
  },
});
socket.on('data', chunk => { for (const message of decode(chunk)) peer.receive(message); });
const call = (method, params = {}) => peer.request(method, {...SESSION, ...params});
// One CDP command through executeCdp, timed at this client.
async function cdp(tabId, method, commandParams = {}, limit = LIMIT_MS) {
  const started = performance.now();
  try {
    const result = await call('executeCdp', {target: {tabId}, method, commandParams, timeoutMs: limit, preserveDebuggerOnTimeout: true});
    return {ok: true, ms: performance.now() - started, result};
  } catch (error) {
    return {ok: false, ms: performance.now() - started, error: String(error?.message ?? error).slice(0, 200)};
  }
}
const evaluate = async (tabId, expression, extra = {}) => {
  const r = await cdp(tabId, 'Runtime.evaluate', {expression, returnByValue: true, ...extra});
  return r.ok && !r.result?.exceptionDetails ? {...r, value: r.result?.result?.value} : {...r, ok: false, error: r.error ?? 'exception'};
};

// --- the private display: this run's Chrome windows only (DISPLAY is the run's Xvfb)
const x = (...argv) => spawnSync('xdotool', argv, {encoding: 'utf8'}).stdout.trim();
const windowsNow = () => x('search', '--onlyvisible', '--class', 'chrom').split('\n').filter(Boolean)
  .map(id => ({id, name: x('getwindowname', id)})).filter(w => / - Google Chrome for Testing$/.test(w.name) || w.name === 'Google Chrome for Testing');
async function waitWindow(test, what) {
  for (let i = 0; i < 150; i++) {
    const found = windowsNow().find(w => test(w.name));
    if (found) return found.id;
    await sleep(200);
  }
  throw new Error(`no window for ${what}: ${JSON.stringify(windowsNow())}`);
}
const geometry = id => {
  const out = spawnSync('xwininfo', ['-id', id], {encoding: 'utf8'}).stdout;
  const n = key => Number(new RegExp(`${key}:\\s+(-?\\d+)`).exec(out)?.[1]);
  return {x: n('Absolute upper-left X'), y: n('Absolute upper-left Y'), width: n('Width'), height: n('Height'), map: /Map State: (\w+)/.exec(out)?.[1]};
};
const wmState = id => spawnSync('xprop', ['-id', id, '_NET_WM_STATE', 'WM_STATE'], {encoding: 'utf8'}).stdout.replace(/\s+/g, ' ').trim();
const place = (id, left, top, width, height) => { x('windowsize', '--sync', id, String(width), String(height)); x('windowmove', '--sync', id, String(left), String(top)); };
const activate = id => { x('windowactivate', '--sync', id); x('windowraise', id); };
// A second window, as a person opens one: this run's own Chrome asked for it through its own user-data directory.
async function openWindow(cell) {
  spawn(CHROME, [`--user-data-dir=${UDD}`, '--profile-directory=Default', '--new-window', urlOf(cell)], {stdio: 'ignore', detached: true}).unref();
  return await waitWindow(name => name.startsWith(`cua610-${cell} `), `cell ${cell}`);
}

// --- this run's Chrome processes with their priorities (whether Chrome lowered a background renderer): the nice value
// and the scheduler's priority as ps reports them, and on Linux each thread's nice value (Chrome lowers threads there).
function processes() {
  const rows = spawnSync('ps', ['-axo', 'pid=,ppid=,pgid=,nice=,pri=,pcpu=,args='], {encoding: 'utf8'}).stdout.split('\n')
    .map(line => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+([\d.]+)\s+(.*)$/.exec(line)).filter(Boolean)
    .map(m => ({pid: +m[1], ppid: +m[2], pgid: +m[3], ni: +m[4], pri: +m[5], pcpu: +m[6], args: m[7]}));
  return rows.filter(p => p.pgid === CHROME_PID && /chrome/i.test(p.args)).map(p => {
    let threadNice = [];
    if (platform() === 'linux') {
      try {
        threadNice = [...new Set(readdirSync(`/proc/${p.pid}/task`).map(tid => {
          try { return Number(readFileSync(`/proc/${p.pid}/task/${tid}/stat`, 'utf8').split(') ').at(-1).split(' ')[16]); } catch { return null; }
        }).filter(v => v !== null))].sort((a, b) => a - b);
      } catch {}
    }
    return {pid: p.pid, ni: p.ni, pri: p.pri, pcpu: p.pcpu, threadNice, type: /--type=([\w-]+)/.exec(p.args)?.[1] ?? 'browser',
      extension: /--extension-process/.test(p.args)};
  });
}

// --- (--map-cells 1) which renderer each cell's tab runs in, and what the system says of that process's standing.
// A renderer is told from the others by CPU time: the tab spins for 400 ms, and the renderer whose CPU time grew most
// meanwhile is its own. Before any spin every renderer's standing is read: ps's priority and nice value, and on macOS
// taskinfo's policy lines (the task role, and whether the suppression policy is active: how Chrome sets kBestEffort,
// kUserVisible and kUserBlocking there, base/process/process_mac.cc), asked plainly and then with `sudo -n` where
// the plain call gives nothing; a hosted runner has that, and nothing is ever asked of a person.
function cpuSeconds(pids) {
  const out = new Map();
  if (platform() === 'linux') {
    for (const pid of pids) {
      try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8'), f = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');
        out.set(pid, (Number(f[11]) + Number(f[12])) / 100);
      } catch {}
    }
    return out;
  }
  for (const line of spawnSync('ps', ['-axo', 'pid=,time='], {encoding: 'utf8'}).stdout.split('\n')) {
    const m = /^\s*(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\s*$/.exec(line);
    if (m && pids.includes(Number(m[1]))) out.set(Number(m[1]), (Number(m[2] ?? 0) * 24 + Number(m[3] ?? 0)) * 3600 + Number(m[4]) * 60 + Number(m[5]));
  }
  return out;
}
let taskVia;                                       // which way taskinfo answered the first time: 'taskinfo', 'sudo' or 'none'
function taskPolicy(pid) {
  if (platform() !== 'darwin') return null;
  if (taskVia === 'none') return {via: 'none'};
  for (const argv of [['taskinfo', String(pid)], ['sudo', '-n', 'taskinfo', String(pid)]]) {
    if (taskVia && taskVia !== argv[0]) continue;
    const r = spawnSync(argv[0], argv.slice(1), {encoding: 'utf8', timeout: 5000});
    const lines = (r.stdout ?? '').split('\n').map(l => l.trim().replace(/\s+/g, ' '))
      .filter(l => /role|qos|darwin|suppress|\bsup\b|\bbg\b|tier|latency|throughput|apptype|lowpri|priority/i.test(l) && !l.includes('/'));
    if (r.status === 0 && lines.length) { taskVia = argv[0]; return {via: argv[0], lines: lines.slice(0, 60).map(l => l.slice(0, 110))}; }
  }
  taskVia ??= 'none';
  return {via: 'none'};
}
async function mapCells(list, when) {
  const renderers = processes().filter(p => p.type === 'renderer');
  const pids = renderers.map(p => p.pid);
  const policy = new Map(pids.map(pid => [pid, taskPolicy(pid)]));
  for (const tab of list) {
    const before = cpuSeconds(pids);
    const spun = await evaluate(tab.id, '(() => { const t = performance.now(); while (performance.now() - t < 400) {} return 1; })()');
    const after = cpuSeconds(pids);
    let pid = null, most = 0;
    for (const p of pids) { const used = (after.get(p) ?? 0) - (before.get(p) ?? 0); if (used > most) { most = used; pid = p; } }
    const was = renderers.find(p => p.pid === pid), now = processes().find(p => p.pid === pid);
    record({kind: 'cellproc', when, cell: tab.cell, ok: spun.ok, spinMs: Math.round(spun.ms), pid, cpuSeconds: Math.round(most * 100) / 100,
      pri: was?.pri ?? null, ni: was?.ni ?? null, threadNice: was?.threadNice ?? [], priAfterSpin: now?.pri ?? null, niAfterSpin: now?.ni ?? null,
      task: policy.get(pid) ?? null, renderers: renderers.length});
  }
}

// --- (--policy-read 1) what Chrome itself shows of the two force-foreground policies, read at a pass's end through
// its DevTools port: chrome://policy's rows for them (value, source, scope, level and status as the page words them),
// and the profile pref the list maps to as chrome://prefs-internals prints it, with where its value comes from.
// (The other policy's pref is in the local state, whose page a browser shows only with its debugging pages turned
// on.) And the first words of chrome://management: whether Chrome now tells the person their browser is managed.
// Nothing else of those pages is kept.
const POLICY_NAMES = ['ForceForegroundPriorityForUrls', 'ForceForegroundPriorityForAllTabs'];
const POLICY_ROWS = `(() => {
  const NAMES = ${JSON.stringify(POLICY_NAMES)};
  const tokensOf = root => {
    const out = [];
    const walk = node => {
      if (node.shadowRoot) walk(node.shadowRoot);
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { const t = c.textContent.trim(); if (t) out.push(t.slice(0, 120)); }
        else if (c.nodeType === 1 && !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(c.tagName)) walk(c);
      }
    };
    walk(root);
    return out;
  };
  const rows = [];
  let policyRows = 0;
  const find = node => {
    if (node.tagName === 'POLICY-ROW') {
      policyRows++;
      const t = tokensOf(node);
      if (NAMES.some(n => t.includes(n))) rows.push(t.slice(0, 24));
    }
    if (node.shadowRoot) find(node.shadowRoot);
    for (const c of node.children ?? []) find(c);
  };
  find(document.documentElement);
  const flat = tokensOf(document.documentElement);
  return {rows, policyRows, windows: NAMES.map(n => { const i = flat.indexOf(n); return i < 0 ? null : flat.slice(i, i + 14); }), tokens: flat.length};
})()`;
const PREF_VALUES = `(() => {
  const text = document.getElementById('content')?.textContent || document.body.innerText;
  try {
    const p = JSON.parse(text).performance_tuning ?? {};
    return {allTabs: p.force_foreground_priority_for_all_tabs ?? null, urls: p.force_foreground_priority_for_urls ?? null};
  } catch (error) { return {error: String(error).slice(0, 100), length: text.length}; }
})()`;
const FIRST_WORDS = `(() => {
  const out = [];
  const walk = node => {
    if (node.shadowRoot) walk(node.shadowRoot);
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { const t = c.textContent.trim(); if (t) out.push(t.slice(0, 160)); }
      else if (c.nodeType === 1 && !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(c.tagName) && getComputedStyle(c).display !== 'none') walk(c);
    }
  };
  walk(document.body);
  return out.slice(0, 4);
})()`;
async function onPage(browser, url, expression, waitMs = 2500) {
  const {targetId} = await browser('Target.createTarget', {url});
  try {
    const {sessionId} = await browser('Target.attachToTarget', {targetId, flatten: true});
    await sleep(waitMs);
    const r = await browser('Runtime.evaluate', {expression, returnByValue: true}, sessionId);
    return r.exceptionDetails ? {error: String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 200)} : r.result.value;
  } finally {
    await browser('Target.closeTarget', {targetId}).catch(() => {});
  }
}
async function policyRead(browser) {
  const row = {kind: 'policy'};
  for (const [key, url, expression] of [['policyPage', 'chrome://policy/', POLICY_ROWS], ['profilePrefs', 'chrome://prefs-internals/', PREF_VALUES],
    ['management', 'chrome://management/', FIRST_WORDS]]) {
    try { row[key] = await onPage(browser, url, expression); } catch (error) { row[key] = {error: String(error?.message ?? error).slice(0, 200)}; }
  }
  record(row);
}

// --- what the page itself says of its state: visibility, focus, and whether its timers and frames run
const STATE = `(async () => { const t0 = performance.now(); let ticks = 0; const frames = []; const iv = setInterval(() => ticks++, 50);
let id; const f = t => { frames.push(Math.round(performance.now() - t0)); id = requestAnimationFrame(f); }; id = requestAnimationFrame(f);
await new Promise(r => setTimeout(r, 2000)); clearInterval(iv); cancelAnimationFrame(id);
return {vis: document.visibilityState, focus: document.hasFocus(), raf: frames.length, rafAt: frames.slice(0, 6), ticks, elapsed: Math.round(performance.now() - t0),
  outer: [screenX, screenY, outerWidth, outerHeight], inner: [innerWidth, innerHeight], visLog: window.__vis, life: window.__life,
  clicks: window.__clicks, href: location.href}; })()`;
async function stateOf(tab, when) {
  const r = await evaluate(tab.id, STATE, {awaitPromise: true});
  record({kind: 'state', when, cell: tab.cell, tabId: tab.id, ok: r.ok, ms: Math.round(r.ms), ...(r.ok ? r.value : {error: r.error})});
  return r.value;
}
const statesOf = (list, when) => Promise.all(list.map(tab => stateOf(tab, when)));
// Two animation frames, as a stability check waits for them; capped in the page so a tab that never draws answers.
const TWO_FRAMES = `new Promise(resolve => { const t0 = performance.now(); let n = 0;
const f = () => { if (++n === 2) resolve({frames: 2, ms: Math.round(performance.now() - t0)}); else requestAnimationFrame(f); };
requestAnimationFrame(f); setTimeout(() => resolve({frames: n, ms: Math.round(performance.now() - t0), capped: true}), 5000); })`;
// The click as the service sends it (src/browser-service/input.mjs clickPoint): moved, pressed, released.
const POINT = {x: 140, y: 80, modifiers: 0};
const MOVED = {type: 'mouseMoved', ...POINT, button: 'none', buttons: 0};
const PRESSED = {type: 'mousePressed', ...POINT, button: 'left', buttons: 1, clickCount: 1};
const RELEASED = {type: 'mouseReleased', ...POINT, button: 'left', buttons: 0, clickCount: 1};
const mouse = (tab, params) => cdp(tab.id, 'Input.dispatchMouseEvent', params);
// A viewport screenshot as the service takes it (src/browser-service/screenshot.mjs takeScreenshot, mode css): the
// page's scale and layout metrics, then the first frame of a screencast newer than the request, waited for at most
// 2 s; with no such frame, and only when `fallback`, Page.captureScreenshot of the viewport with the service's 5 s.
async function screenshot(tab, {fallback = true} = {}) {
  const started = performance.now();
  await evaluate(tab.id, 'window.devicePixelRatio');
  const metrics = await cdp(tab.id, 'Page.getLayoutMetrics', {});
  const view = metrics.result?.cssVisualViewport ?? {clientWidth: 800, clientHeight: 600, pageX: 0, pageY: 0};
  const fresh = new Promise(resolve => frameWaiters.set(tab.id, {since: Date.now() / 1000, resolve}));
  const start = await cdp(tab.id, 'Page.startScreencast', {everyNthFrame: 1, format: 'jpeg', quality: 80,
    maxWidth: Math.round(view.clientWidth), maxHeight: Math.round(view.clientHeight)});
  const frame = start.ok ? await Promise.race([fresh, sleep(2000).then(() => false)]) : false;
  frameWaiters.delete(tab.id);
  const frameMs = performance.now() - started;
  await cdp(tab.id, 'Page.stopScreencast', {});
  if (frame) return {ok: true, ms: performance.now() - started, via: 'screencast', frameMs};
  if (!fallback) return {ok: false, ms: performance.now() - started, via: 'none', error: 'no screencast frame in 2 s'};
  const shot = await cdp(tab.id, 'Page.captureScreenshot', {format: 'jpeg', quality: 80,
    clip: {x: view.pageX, y: view.pageY, width: view.clientWidth, height: view.clientHeight, scale: 1}}, 5000);
  return {ok: shot.ok && typeof shot.result?.data === 'string', ms: performance.now() - started, via: 'capture', ...(shot.ok ? {} : {error: shot.error})};
}

const tabs = [];
async function waitLoaded(tab) {
  for (let i = 0; i < 100; i++) {
    const r = await evaluate(tab.id, `document.readyState + '|' + document.title`);
    // cell hang never completes: its document is parsed and its image is still awaited
    if (r.ok && (r.value === `complete|cua610-${tab.cell}` || (tab.cell === 'hang' && r.value === 'interactive|cua610-hang'))) return;
    await sleep(100);
  }
  throw new Error(`cell ${tab.cell} did not load`);
}
async function attach(tab) {
  const started = performance.now();
  await call('attach', {tabId: tab.id});
  const sent = [];
  if (SETUP === 'product') {
    sent.push(['Emulation.setFocusEmulationEnabled', await cdp(tab.id, 'Emulation.setFocusEmulationEnabled', {enabled: true})]);
    sent.push(['Page.enable', await cdp(tab.id, 'Page.enable', {})]);
    sent.push(['Target.setAutoAttach', await cdp(tab.id, 'Target.setAutoAttach', {autoAttach: true, flatten: true, waitForDebuggerOnStart: false, filter: [{type: 'iframe', exclude: false}]})]);
  }
  record({kind: 'attach', cell: tab.cell, tabId: tab.id, ms: Math.round(performance.now() - started), sent: sent.map(([method, r]) => ({method, ok: r.ok, ms: Math.round(r.ms), ...(r.ok ? {} : {error: r.error})}))});
}
async function created(cell) {
  const made = await call('createTab', {});
  const tab = {cell, id: made.id, origin: 'created'};
  tabs.push(tab);
  return tab;
}
async function claimed(cell, find) {
  const user = await call('getUserTabs', {});
  const match = user.filter(find);
  if (match.length !== 1) throw new Error(`cell ${cell}: ${match.length} user tabs match: ${JSON.stringify(user)}`);
  await call('claimUserTab', {tabId: match[0].id});
  const tab = {cell, id: match[0].id, origin: 'claimed'};
  tabs.push(tab);
  return tab;
}

let failed = null;
try {
  record({kind: 'meta', chrome: spawnSync(CHROME, ['--version'], {encoding: 'utf8'}).stdout.trim(), info: await peer.request('getInfo', {}),
    rounds: ROUNDS, quietSeconds: QUIET_S, dwellSeconds: DWELL_S, frameRounds: FRAME_ROUNDS, churn: CHURN, windows: WINDOWS, cells: CELLS, limitMs: LIMIT_MS,
    node: process.version, platform: platform(), load: loadavg(), port: PORT, ipv6: server6 !== null});

  // --- the windows and their tabs
  let winA, winB, winC;
  const navigate = [];
  if (X11) {
    winA = await waitWindow(name => /^about:blank /.test(name) || name === 'Google Chrome for Testing', 'the first window');
    place(winA, 0, 0, 1280, 800);
    winB = await openWindow('win2');
    place(winB, 60, 60, 1160, 700);
    activate(winB);
    await sleep(500);
    navigate.push(await created('win2-inactive'));          // the host picks Chrome's focused window: the second
    winC = await openWindow('minimized');
    place(winC, 120, 120, 1040, 600);
    activate(winC);
    await sleep(500);
    navigate.push(await created('minimized-inactive'));     // ... the third
    activate(winA);
    await sleep(500);
  }
  if (SECOND) {
    // A second window, as a person opens one: this run's own Chrome asked for it. It comes in front of the first,
    // whose own tab is then the active tab of a window that is not the one in use (cell win2).
    spawn(CHROME, [`--user-data-dir=${UDD}`, '--profile-directory=Default', '--new-window', urlOf('active')], {stdio: 'ignore', detached: true}).unref();
    for (let i = 0; i < 150 && !(await call('getUserTabs', {})).some(t => t.url === urlOf('active')); i++) await sleep(200);
    await sleep(1000);
  }
  navigate.push(await created('inactive'));                 // ... the first: the product's default tab
  for (const cell of EXTRA) navigate.push(await created(cell));
  const hunt = args.hunt === '1' ? await created('hunt') : null;
  const fixes = args.fixes === '1' ? await created('fixes') : null;
  if (SECOND) {
    await claimed('active', t => t.url === urlOf('active'));
    navigate.push(await claimed('win2', t => t.url === 'about:blank'));
  } else navigate.push(await claimed('active', t => t.url === 'about:blank'));
  if (X11) {
    await claimed('win2', t => t.url === urlOf('win2'));
    await claimed('minimized', t => t.url === urlOf('minimized'));
  }
  for (const tab of [hunt, fixes]) if (tab) navigate.push(tab);
  for (const tab of tabs) await attach(tab);
  for (const tab of navigate) {
    const r = await cdp(tab.id, 'Page.navigate', {url: urlOf(tab.cell)});
    if (!r.ok) throw new Error(`navigate ${tab.cell}: ${r.error}`);
  }
  for (const tab of tabs) await waitLoaded(tab);
  const arrange = () => { if (X11) { x('windowminimize', '--sync', winC); activate(winA); } };
  arrange();
  // --- macOS (--arrange, with --windows second): what becomes of cell win2's window, the one that is not in use.
  //   none            left as the second window's opening left it
  //   covered         another application's opaque window over the whole screen (mac-cover.swift)
  //   covered-chrome  the Chrome window in use moved and sized to cover it
  //   minimized       minimized
  // Windows are moved and minimized through Chrome's own DevTools port (the run's Chrome is started with
  // --remote-debugging-port=0), which needs no permission of the system; the arrangement is then read back from the
  // window server (mac-windows.swift: the windows on screen, front to back) and from Chrome, and checked again after the
  // first round, after the rounds and after the frame rounds. An arrangement that does not hold fails the pass.
  let checkArrangement = async () => null, pressTest = async () => {};
  // Chrome's own DevTools port, when the run's Chrome was started with one: -> send(method, params, sessionId)
  let devtoolsSend = null;
  const devtools = async () => {
    if (devtoolsSend) return devtoolsSend;
    const [port, path] = readFileSync(join(UDD, 'DevToolsActivePort'), 'utf8').trim().split('\n');
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, {once: true});
      ws.addEventListener('error', () => reject(new Error('the DevTools socket did not open')), {once: true});
    });
    let nextId = 0;
    const waiting = new Map();
    ws.addEventListener('message', event => {
      const m = JSON.parse(event.data), w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error) w.reject(new Error(`devtools: ${m.error.message}`)); else w.resolve(m.result);
    });
    cleanups.push(() => ws.close());
    devtoolsSend = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++nextId;
      waiting.set(id, {resolve, reject});
      ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})}));
    });
    return devtoolsSend;
  };
  if (ARRANGE) {
    const browser = await devtools();
    const targets = (await browser('Target.getTargets')).targetInfos;
    const targetOf = cell => targets.find(t => t.type === 'page' && t.url === urlOf(cell))?.targetId ?? (() => { throw new Error(`arrange: no target for ${cell}`); })();
    const back = await browser('Browser.getWindowForTarget', {targetId: targetOf('win2')});
    const front = await browser('Browser.getWindowForTarget', {targetId: targetOf('active')});
    if (back.windowId === front.windowId) throw new Error('arrange: the two cells are in one window');
    const boundsOf = async id => (await browser('Browser.getWindowBounds', {windowId: id})).bounds;
    const windowList = () => {
      const out = spawnSync(need('winlist-bin'), [], {encoding: 'utf8'});
      if (out.status !== 0) throw new Error(`arrange: mac-windows exited ${out.status}: ${String(out.stderr).slice(0, 300)}`);
      return JSON.parse(out.stdout).filter(w => w.layer >= 0 && w.layer <= 3 && w.w >= 100 && w.h >= 100);   // ordinary and floating windows
    };
    const same = (a, b) => Math.abs(a.x - b.left) <= 2 && Math.abs(a.y - b.top) <= 2 && Math.abs(a.w - b.width) <= 2 && Math.abs(a.h - b.height) <= 2;
    const contains = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.w >= inner.x + inner.w && outer.y + outer.h >= inner.y + inner.h;
    let cover = null;
    const startCover = level => new Promise((resolve, reject) => {
      const child = spawn(need('cover-bin'), [level], {stdio: ['ignore', 'pipe', 'pipe']});
      let text = '', errors = '';
      child.stdout.on('data', chunk => { text += chunk; if (/^ready /m.test(text)) resolve({child, level}); });
      child.stderr.on('data', chunk => { errors += chunk; });
      child.once('exit', code => reject(new Error(`arrange: mac-cover exited ${code} before it was ready: ${errors.slice(0, 300)}`)));
      setTimeout(() => reject(new Error(`arrange: mac-cover was not ready in 15 s: ${errors.slice(0, 300)}`)), 15_000);
    });
    cleanups.push(() => cover?.child.kill('SIGKILL'));
    // -> {held, why, ...}: what the window server and Chrome say now
    checkArrangement = async when => {
      const backBounds = await boundsOf(back.windowId), frontBounds = await boundsOf(front.windowId);
      const list = windowList();
      const chrome = list.filter(w => /Chrome/.test(w.owner));
      const backOn = chrome.findIndex(w => same(w, backBounds)), frontOn = chrome.findIndex(w => same(w, frontBounds));
      let held = true, why = '';
      if (ARRANGE === 'minimized') {
        held = backBounds.windowState === 'minimized' && chrome.length === 1;
        why = `Chrome says ${backBounds.windowState}; ${chrome.length} Chrome window(s) on screen`;
      } else if (ARRANGE === 'covered') {
        const at = list.findIndex(w => w.pid === cover.child.pid);
        const firstChrome = list.findIndex(w => /Chrome/.test(w.owner));
        held = at >= 0 && chrome.length === 2 && at < firstChrome && chrome.every(w => contains(list[at], w));
        why = `the cover is window ${at + 1} of ${list.length} front to back, the first Chrome window ${firstChrome + 1}; it contains ${chrome.filter(w => at >= 0 && contains(list[at], w)).length} of ${chrome.length} Chrome windows`;
      } else if (ARRANGE === 'covered-chrome') {
        held = chrome.length === 2 && frontOn === 0 && backOn === 1 && contains(chrome[0], chrome[1]);
        why = `on screen front to back: the window in use ${frontOn + 1}, win2's ${backOn + 1}; the front one contains the back one: ${chrome.length === 2 && contains(chrome[0], chrome[1])}`;
      } else why = `on screen front to back: the window in use ${frontOn + 1}, win2's ${backOn + 1} of ${chrome.length} Chrome windows`;
      const row = {kind: 'arrange', when, arrangement: ARRANGE, held, why, cover: cover?.level ?? null, win2: backBounds, inUse: frontBounds,
        onScreen: list.map(w => ({owner: w.owner, x: w.x, y: w.y, w: w.w, h: w.h}))};
      record(row);
      return row;
    };
    if (ARRANGE === 'minimized') await browser('Browser.setWindowBounds', {windowId: back.windowId, bounds: {windowState: 'minimized'}});
    if (ARRANGE === 'covered-chrome') {
      await browser('Browser.setWindowBounds', {windowId: back.windowId, bounds: {left: 160, top: 140, width: 800, height: 560}});
      await browser('Browser.setWindowBounds', {windowId: front.windowId, bounds: {left: 80, top: 60, width: 1040, height: 760}});
      await browser('Target.activateTarget', {targetId: targetOf('active')});
    }
    if (ARRANGE === 'covered') cover = await startCover('normal');
    await sleep(2000);
    let first = await checkArrangement('after-arrange');
    if (!first.held && ARRANGE === 'covered') {
      // a window of an application that is not the active one may not come to the front at the normal level
      cover.child.removeAllListeners('exit');
      cover.child.kill('SIGKILL');
      cover = await startCover('floating');
      await sleep(2000);
      first = await checkArrangement('after-arrange-floating');
    }
    if (!first.held) throw new Error(`arrange: ${ARRANGE} did not hold: ${first.why}`);
    // One click in win2's tab, after everything else is measured: whether it changes the arrangement.
    pressTest = async () => {
      const tab = tabs.find(t => t.cell === 'win2');
      const before = (await evaluate(tab.id, 'window.__clicks')).value;
      await mouse(tab, MOVED); await mouse(tab, PRESSED); await mouse(tab, RELEASED);
      await sleep(1500);
      const after = await checkArrangement('after-press');
      record({kind: 'press-test', arrangement: ARRANGE, clickSeen: (await evaluate(tab.id, 'window.__clicks')).value === before + 1, held: after.held, why: after.why});
    };
  }
  // --- tab capture (--capture <cells>), asked of a run-owned build of the extension (capture-ext.mjs: cua's extension
  // with the tabCapture and offscreen permissions and a function to start a capture). The request is made as the
  // product would make it, from the extension's service worker with no click of the person's:
  // chrome.tabCapture.getMediaStreamId({targetTabId}), then getUserMedia in an offscreen document with the smallest
  // video asked for. Chrome's answer is recorded word for word. --capture-popup 1 then opens the extension's popup from
  // code (chrome.action.openPopup) and asks again; --capture-required 1 fails the pass when a capture does not start.
  if (CAPTURE.length) {
    const browser = await devtools();
    // the service worker of the capture build, among the browser's own extensions' workers: the one that has the probe
    const workers = (await browser('Target.getTargets')).targetInfos.filter(t => t.type === 'service_worker' && t.url.startsWith('chrome-extension://'));
    let worker = null, sessionId = null;
    for (const candidate of workers) {
      const attached = await browser('Target.attachToTarget', {targetId: candidate.targetId, flatten: true});
      const has = await browser('Runtime.evaluate', {expression: 'typeof globalThis.__cua610?.start', returnByValue: true}, attached.sessionId).catch(() => null);
      if (has?.result?.value === 'function') { worker = candidate; sessionId = attached.sessionId; break; }
    }
    if (!worker) throw new Error(`capture: no service worker has the capture build's probe (${workers.length} extension workers)`);
    const inWorker = async expression => {
      const r = await browser('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}, sessionId);
      return r.exceptionDetails ? {ok: false, step: 'evaluate', error: String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 300)} : r.result.value;
    };
    record({kind: 'capture-build', extension: worker.url.split('/')[2],
      has: await inWorker('({getMediaStreamId: typeof chrome.tabCapture?.getMediaStreamId, offscreen: typeof chrome.offscreen?.createDocument, probe: typeof globalThis.__cua610?.start})')});
    const VIDEO = {maxWidth: 16, maxHeight: 16, maxFrameRate: 1};
    const shot = name => { if (args.shot) spawnSync('screencapture', ['-x', `${args.shot}-${name}.png`]); };
    const attempt = async (cell, when) => {
      const tab = tabs.find(t => t.cell === cell);
      const result = await inWorker(`__cua610.start(${tab.id}, ${JSON.stringify(VIDEO)})`);
      record({kind: 'capture', when, cell, tabId: tab.id, ...result});
      return result;
    };
    for (const cell of CAPTURE) {
      const r = await attempt(cell, 'asked');
      if (!r?.ok && args['capture-required'] === '1') throw new Error(`capture: ${cell}: ${r?.step}: ${r?.error}`);
    }
    await sleep(1000);
    shot('asked');
    if (args['capture-popup'] === '1') {
      record({kind: 'capture-popup', ...(await inWorker('__cua610.popup()'))});
      await sleep(1500);
      shot('popup');
      for (const cell of CAPTURE) await attempt(cell, 'asked-after-openPopup');
    }
    record({kind: 'capture-list', list: await inWorker('__cua610.captured()')});
  }
  await sleep(SETTLE_S * 1000);
  const win = (id) => ({id, name: x('getwindowname', id), ...geometry(id), wm: wmState(id)});
  const xState = () => (X11 ? {active: x('getactivewindow'), A: win(winA), B: win(winB), C: win(winC)} : {windows: 'none'});
  record({kind: 'windows', when: 'before', ...xState()});
  record({kind: 'processes', when: 'before', list: processes()});
  const measured = tabs.filter(t => CELLS.includes(t.cell)).sort((a, b) => CELLS.indexOf(a.cell) - CELLS.indexOf(b.cell));
  // Whether the windows are still as arranged (the first active, the third minimized); a command that changed that is
  // recorded with what it was, and the arrangement restored before the next command.
  function watch(tab, round, cmd) {
    if (!X11) return;
    const active = x('getactivewindow'), cMap = geometry(winC).map;
    if (active === winA && cMap === 'IsUnMapped') return;
    record({kind: 'window-change', cell: tab.cell, round, cmd, activeIs: active === winA ? 'A' : active === winB ? 'B' : active === winC ? 'C' : active, cMap});
    arrange();
  }

  // --- the quiet watch
  await statesOf(measured, 'quiet-0');
  for (let t = 10; t <= QUIET_S; t += 10) {
    await sleep(8000);
    await statesOf(measured, `quiet-${t}`);
  }

  // --- the hunt
  if (hunt) {
    await stateOf(hunt, 'hunt-0');
    for (const [name, method, params] of [
      ['evaluate', 'Runtime.evaluate', {expression: 'document.title.length + 1', returnByValue: true}],
      ['dom-query', 'DOM.getDocument', {depth: 0}],
      ['moved', 'Input.dispatchMouseEvent', MOVED],
      ['pressed', 'Input.dispatchMouseEvent', PRESSED],
      ['released', 'Input.dispatchMouseEvent', RELEASED],
    ]) {
      const r = await cdp(hunt.id, method, params);
      record({kind: 'hunt', cmd: name, method, ok: r.ok, ms: round3(r.ms), ...(r.ok ? {} : {error: r.error})});
      await stateOf(hunt, `hunt-after-${name}`);
    }
    await sleep(10_000);
    await stateOf(hunt, 'hunt-10s-later');
  }

  // --- the rounds
  const sample = (tab, round, gap, cmd, method, r, extra = {}) => record({kind: 'sample', cell: tab.cell, round, gap, cmd, method, ok: r.ok,
    ms: round3(r.ms), ...(r.ok ? {} : {error: r.error}), ...extra});
  const clicks = new Map(measured.map(t => [t.id, 0]));
  for (let round = 1; round <= ROUNDS; round++) {
    const gap = GAPS[(round - 1) % GAPS.length];
    if (gap) await sleep(gap);
    for (const tab of measured) {
      const each = round <= 2;
      const step = async (cmd, method, promise, extra = () => ({})) => {
        const r = await promise;
        sample(tab, round, gap, cmd, method, r, extra(r));
        if (each) watch(tab, round, cmd);
        return r;
      };
      await step('evaluate', 'Runtime.evaluate', evaluate(tab.id, 'document.title.length + 1'));
      const doc = await step('dom-query', 'DOM.getDocument', cdp(tab.id, 'DOM.getDocument', {depth: 0}));
      const found = await step('locator-query', 'DOM.querySelector', cdp(tab.id, 'DOM.querySelector', {nodeId: doc.result?.root?.nodeId, selector: '#go'}));
      await step('locator-attr', 'DOM.getAttributes', cdp(tab.id, 'DOM.getAttributes', {nodeId: found.result?.nodeId}),
        r => ({right: r.result?.attributes?.[r.result.attributes.indexOf('data-probe') + 1] === `p610-${tab.cell}`}));
      await step('click-move', 'Input.dispatchMouseEvent', mouse(tab, MOVED));
      // --no-press 1 leaves the press out: on Linux a press raised a covered window and restored a minimized one,
      // and an arrangement under measurement must not be undone by the measurement
      if (!NO_PRESS) {
        await step('click-press', 'Input.dispatchMouseEvent', mouse(tab, PRESSED));
        await step('click-release', 'Input.dispatchMouseEvent', mouse(tab, RELEASED));
        await step('click-verify', 'Runtime.evaluate', evaluate(tab.id, 'window.__clicks'), r => {
          const landed = r.ok && r.value === clicks.get(tab.id) + 1;
          if (r.ok) clicks.set(tab.id, r.value);
          return {landed};
        });
      }
      if (!each) watch(tab, round, 'round');
    }
    if (round === 1) await checkArrangement('after-round-1');
    if (round % 10 === 0) record({kind: 'progress', round, load: loadavg()});
  }
  await checkArrangement('after-rounds');
  record({kind: 'processes', when: 'after-rounds', list: processes()});
  if (MAP_CELLS) await mapCells(measured, 'after-rounds');
  await statesOf(measured, 'after-rounds');

  // --- the dwell
  if (DWELL_S > 0) {
    const began = Date.now(), until = began + DWELL_S * 1000;
    for (let i = 0; Date.now() < until; i++) {
      const wait = DWELL_WAITS[i % DWELL_WAITS.length];
      await sleep(wait);
      const second = Math.round((Date.now() - began) / 1000);
      for (const tab of measured) {
        const r = await evaluate(tab.id, 'document.visibilityState');
        record({kind: 'dwell', cell: tab.cell, i, wait, second, cmd: 'evaluate', method: 'Runtime.evaluate', ok: r.ok, ms: round3(r.ms),
          ...(r.ok ? {vis: r.value} : {error: r.error})});
        const m = await mouse(tab, MOVED);
        record({kind: 'dwell', cell: tab.cell, i, wait, second, cmd: 'click-move', method: 'Input.dispatchMouseEvent', ok: m.ok, ms: round3(m.ms),
          ...(m.ok ? {} : {error: m.error})});
      }
      watch(measured[0], i, 'dwell');
      if (i % 10 === 9) {
        record({kind: 'progress', dwell: i + 1, second, load: loadavg()});
        await statesOf(measured, `dwell-${second}`);
      }
    }
    record({kind: 'processes', when: 'after-dwell', list: processes()});
    await statesOf(measured, 'after-dwell');
  }

  // --- the frame rounds: what needs the tab to draw, kept apart from the rounds because a screencast changes how
  // often a tab draws: two animation frames, a mouse wheel (the service's scroll, src/browser-service/wheel-scroll.mjs),
  // then the service's screenshot
  for (let round = 1; round <= FRAME_ROUNDS; round++) {
    for (const tab of measured) {
      const two = await evaluate(tab.id, TWO_FRAMES, {awaitPromise: true});
      sample(tab, round, 0, 'frames-2', 'Runtime.evaluate', two, {phase: 'frames', frames: two.value?.frames, capped: two.value?.capped === true});
      const wheel = await mouse(tab, {type: 'mouseWheel', x: 140, y: 300, deltaX: 0, deltaY: 40, modifiers: 0});
      sample(tab, round, 0, 'wheel', 'Input.dispatchMouseEvent', wheel, {phase: 'frames'});
      const shot = await screenshot(tab);
      sample(tab, round, 0, 'screenshot', 'Page.startScreencast', shot, {phase: 'frames', via: shot.via, frameMs: shot.frameMs == null ? null : round3(shot.frameMs)});
      watch(tab, round, 'frame-round');
    }
    if (round === 1 || round === FRAME_ROUNDS) await statesOf(measured, `frame-round-${round}`);
  }

  if (FRAME_ROUNDS > 0) await checkArrangement('after-frames');
  if (PRESS_TEST) await pressTest();

  // --- the churn: a tab created, attached, navigated, driven at once and closed with its turn, as a parity case
  // does it and as a short agent task does: the tab's first seconds, where the rounds measure a tab long settled
  for (let i = 1; i <= CHURN; i++) {
    const turn = `churn-${i}`;
    const open = {kind: 'churn-open', i};
    try {
      let t = performance.now();
      const lap = () => { const now = performance.now(), ms = round3(now - t); t = now; return ms; };
      const tab = {cell: 'churn', id: (await peer.request('createTab', {session_id: SESSION.session_id, turn_id: turn})).id};
      open.createMs = lap();
      await attach(tab);
      open.attachMs = lap();
      const went = await cdp(tab.id, 'Page.navigate', {url: urlOf('churn')});
      open.navigateMs = lap();
      if (!went.ok) throw new Error(`navigate: ${went.error}`);
      await waitLoaded(tab);
      open.loadMs = lap();
      for (let set = 1; set <= 3; set++) {
        const step = async (cmd, method, promise) => {
          const r = await promise;
          record({kind: 'churn', cell: 'churn', i, set, cmd, method, ok: r.ok, ms: round3(r.ms), ...(r.ok ? {} : {error: r.error})});
          return r;
        };
        await step('evaluate', 'Runtime.evaluate', evaluate(tab.id, 'document.title.length + 1'));
        const doc = await step('dom-query', 'DOM.getDocument', cdp(tab.id, 'DOM.getDocument', {depth: 0}));
        const found = await step('locator-query', 'DOM.querySelector', cdp(tab.id, 'DOM.querySelector', {nodeId: doc.result?.root?.nodeId, selector: '#go'}));
        await step('locator-attr', 'DOM.getAttributes', cdp(tab.id, 'DOM.getAttributes', {nodeId: found.result?.nodeId}));
        await step('click-move', 'Input.dispatchMouseEvent', mouse(tab, MOVED));
        await step('click-press', 'Input.dispatchMouseEvent', mouse(tab, PRESSED));
        await step('click-release', 'Input.dispatchMouseEvent', mouse(tab, RELEASED));
        await step('click-verify', 'Runtime.evaluate', evaluate(tab.id, 'window.__clicks'));
      }
      t = performance.now();
      open.ok = true;
    } catch (error) {
      open.ok = false;
      open.error = String(error?.message ?? error).slice(0, 200);
    }
    const closing = performance.now();
    await Promise.race([peer.request('turnEnded', {session_id: SESSION.session_id, turn_id: turn}).catch(() => {}), sleep(10_000)]);
    open.closeMs = round3(performance.now() - closing);
    record(open);
    if (i % 10 === 0) record({kind: 'processes', when: `churn-${i}`, list: processes()});
  }

  // --- the fixes: candidate remedies on a created tab that one click has put in the state the rounds measure
  if (fixes) {
    const N = 10;
    const trial = async (fix, apply, undo = async () => {}, {shots = true} = {}) => {
      const applied = await apply();
      // four clicks first: a remedy that only resets the count of undrawn frames is shown as that
      for (let i = 0; i < 4; i++) { await mouse(fixes, PRESSED); await mouse(fixes, RELEASED); await sleep(100); }
      const state = await stateOf(fixes, `fix-${fix}`);
      record({kind: 'processes', when: `fix-${fix}`, list: processes()});
      for (let i = 1; i <= N; i++) {
        // a command that needs no frame: what a renderer short of CPU delays
        const plain = await evaluate(fixes.id, 'document.title.length + 1');
        record({kind: 'fix', fix, i, cmd: 'evaluate', method: 'Runtime.evaluate', ok: plain.ok, ms: round3(plain.ms), ...(plain.ok ? {} : {error: plain.error})});
        // a click, then at once the move of the next click: the move that waits for a frame in the rounds
        await mouse(fixes, PRESSED);
        await mouse(fixes, RELEASED);
        const moved = await mouse(fixes, MOVED);
        record({kind: 'fix', fix, i, cmd: 'click-move', method: 'Input.dispatchMouseEvent', ok: moved.ok, ms: round3(moved.ms), ...(moved.ok ? {} : {error: moved.error})});
        const two = await evaluate(fixes.id, TWO_FRAMES, {awaitPromise: true});
        record({kind: 'fix', fix, i, cmd: 'frames-2', method: 'Runtime.evaluate', ok: two.ok, ms: round3(two.ms), frames: two.value?.frames, capped: two.value?.capped === true});
        // the same click with nothing awaited between its three events
        const started = performance.now();
        const all = await Promise.all([mouse(fixes, MOVED), mouse(fixes, PRESSED), mouse(fixes, RELEASED)]);
        record({kind: 'fix', fix, i, cmd: 'click-pipelined', method: 'Input.dispatchMouseEvent', ok: all.every(r => r.ok), ms: round3(performance.now() - started)});
        if (shots) {
          const shot = await screenshot(fixes, {fallback: false});
          record({kind: 'fix', fix, i, cmd: 'screenshot', method: 'Page.startScreencast', ok: shot.ok, ms: round3(shot.ms), via: shot.via});
        }
      }
      const seen = await evaluate(fixes.id, 'window.__clicks');
      record({kind: 'fix-summary', fix, applied, frames: state?.raf, vis: state?.vis, clicks: seen.value, ...(X11 ? {activeIsFirst: x('getactivewindow') === winA, firstWindowTitle: x('getwindowname', winA)} : {})});
      await undo();
    };
    const say = r => (r.ok ? 'ok' : r.error);
    await trial('none', async () => 'nothing', undefined, {shots: false});
    await trial('lifecycle-active', async () => say(await cdp(fixes.id, 'Page.setWebLifecycleState', {state: 'active'})), undefined, {shots: false});
    await trial('focus-emulation-off-on', async () => `${say(await cdp(fixes.id, 'Emulation.setFocusEmulationEnabled', {enabled: false}))}, ${say(await cdp(fixes.id, 'Emulation.setFocusEmulationEnabled', {enabled: true}))}`,
      undefined, {shots: false});
    // input no longer waits for a frame while the Overlay domain is on (Blink's SetNeedsUnbufferedInput)
    await trial('overlay-enable', async () => `${say(await cdp(fixes.id, 'DOM.enable', {}))}, ${say(await cdp(fixes.id, 'Overlay.enable', {}))}`,
      async () => { await cdp(fixes.id, 'Overlay.disable', {}); await cdp(fixes.id, 'DOM.disable', {}); }, {shots: false});
    // a screencast of 16 by 16 pixels kept running, one frame in sixty delivered
    const before = screencastFrames;
    await trial('screencast-kept',
      async () => say(await cdp(fixes.id, 'Page.startScreencast', {format: 'jpeg', quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 60})),
      async () => { record({kind: 'fix-note', fix: 'screencast-kept', framesSeen: screencastFrames - before}); await cdp(fixes.id, 'Page.stopScreencast', {}); }, {shots: false});
    // the service's screenshot beside each click: whether it alone changes the picture
    await trial('with-screenshots', async () => 'a screenshot after each click');
    // last, because it changes what the person sees: the tab comes to the front of its window
    await trial('bring-to-front', async () => say(await cdp(fixes.id, 'Page.bringToFront', {})));
  }
  // last, because it opens tabs in front
  if (POLICY_READ) {
    try { await policyRead(await devtools()); } catch (error) { record({kind: 'policy', error: String(error?.message ?? error).slice(0, 200)}); }
  }
  record({kind: 'windows', when: 'after', ...xState()});
} catch (error) {
  failed = error;
  record({kind: 'fatal', message: String(error?.stack ?? error).slice(0, 2000)});
} finally {
  await Promise.race([peer.request('turnEnded', SESSION).catch(() => {}), sleep(5000)]);
  for (const cleanup of cleanups) try { cleanup(); } catch {}
  socket.destroy();
  for (const res of hung) res.destroy();
  server4.close();
  server6?.close();
}
record({kind: 'end', ok: failed === null, load: loadavg()});
process.exit(failed ? 1 : 0);
