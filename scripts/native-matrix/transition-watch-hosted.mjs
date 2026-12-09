#!/usr/bin/env node
// probe/654-transition-watch (#654 phase 2(b); dispatch-only gate `probe-654-transition-watch`, not for merge): can the
// page press's 250 ms watch be armed only where a swallow can happen? A measurement, not a verdict: exit 0 whenever the
// stage ran. Three phases on Chrome for Testing and the frameless Electron fixture, each behind the person's TextEdit,
// every press made with NO watch by a resident `--probe page-watch` (native/engine/Sources/Engine/PageWatchProbe.swift),
// which keeps an AXObserver on the app and reports every notification around each press with its relation to the
// pressed node. Every press is judged by the page's own event log: delivered (a trusted click on the pressed node),
// wrong (a click elsewhere), swallow (AXError 0 and no click at all), declined (the page press's choice refused).
//
//   settled     SETTLED_REPS presses per target on a document past the 3.5 s freshness gate with no navigation or
//               remount for minutes: React 18 (div, tree item, list item, sidebar rows, toolbar button, a message row)
//               and plain DOM (div, tree item, list item).
//   churn       React re-renders the message list every 200-500 ms (random): 60 % a message appended and the oldest
//               dropped (every row shifts a row up), 25 % one row's text edited, 15 % the list re-keyed (every row
//               replaced); presses alternate between rows inside the list and stable controls beside it.
//   transition  a navigation, a new tab (Electron: a new window) and a full React remount, each triggered by the harness
//               (the page's server-sent command), the press DELAYS ms after the trigger's answer, REPS each.
//
//   node scripts/native-matrix/transition-watch-hosted.mjs --out <dir> [--phases settled,churn,transition]
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {FIXTURE_BUNDLE_ID, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {stopEngine, typingAidsOff} from './focus-space-stage.mjs';
import {engineNodeRepl} from './goldens-device.mjs';
import {getState} from './live-device.mjs';

const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 800, height: 600});
const ELECTRON_BOUNDS = Object.freeze({x: 60, y: 110, width: 720, height: 560});
const KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']);
const SETTLED_TARGETS = Object.freeze(['rdiv', 'rtree', 'rlist', 'rside0', 'rside1', 'rtool', 'div', 'ptree', 'plist', 'row:5']);
const SETTLED_REPS = Number(process.env.TW_SETTLED_REPS ?? 32);
const CHURN_PRESSES = Number(process.env.TW_CHURN_PRESSES ?? 300);  // per area per app
const CHURN_ROWS = Object.freeze(['row:2', 'row:6', 'row:10']);
const STABLE_TARGETS = Object.freeze(['rside0', 'rtool', 'rside1', 'rdiv']);
const KINDS = Object.freeze((process.env.TW_KINDS ?? 'nav,tab,remount').split(','));
// The watch's reads every SAMPLE_MS after each press (0: none), so a watch of any length can be judged afterwards.
const SAMPLE_MS = Number(process.env.TW_SAMPLE_MS ?? 0);
const DELAYS = Object.freeze((process.env.TW_DELAYS ?? '0,25,50,75,100,150,250,500').split(',').map(Number));
const REPS = Number(process.env.TW_REPS ?? 3);
const ROW_H = 28;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(100);
  }
}

export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>transition watch</title>
<style>html,body{margin:0;height:100%;overflow:hidden;font:14px -apple-system,sans-serif;background:#f4f4f4}
.t{position:absolute;box-sizing:border-box;display:flex;align-items:center;padding-left:8px;margin:0;cursor:default;height:36px}
ul{margin:0;padding:0;list-style:none}
#div{left:10px;top:8px;width:230px;background:#dff3e3}#ptree{left:10px;top:52px;width:230px;background:#f3e9dc}#plist{left:10px;top:96px;width:230px;background:#ece0f3}
#rroot{position:absolute;left:250px;top:0;width:450px;height:480px;background:#fafafa}
.side{left:0;width:140px;background:#e3ecff}#rside0{top:8px}#rside1{top:52px}#rside2{top:96px}#rtree{top:140px;background:#f3e9dc}#rlist{top:184px;background:#ece0f3}
#rtool{left:150px;top:8px;width:130px;font-size:14px}#rdiv{left:290px;top:8px;width:150px;background:#dff3e3}
#churn{position:absolute;left:150px;top:52px;width:290px;height:${12 * ROW_H}px;overflow:hidden;background:#fff}
#churn li{height:${ROW_H}px;line-height:${ROW_H}px;padding-left:6px;box-sizing:border-box;border-bottom:1px solid #eee;white-space:nowrap}
#rmany{position:absolute;left:0;top:400px;width:440px;height:70px;overflow:hidden}</style>
</head><body>
<div id="div" class="t" data-t="div">Div target</div>
<ul role="tree" aria-label="Plain tree"><li id="ptree" class="t" data-t="ptree" role="treeitem">Tree item</li></ul>
<ul aria-label="Plain list"><li id="plist" class="t" data-t="plist">List item</li></ul>
<div id="rroot"></div>
<script src="/react.js"></script><script src="/react-dom.js"></script>
<script>
const params = new URLSearchParams(location.search);
const app = params.get('app') || '?';
const gen = Number(params.get('gen') || 0);
let mount = 0;
const send = (path, body) => navigator.sendBeacon(path, JSON.stringify({app, gen: gen + '.' + mount, ...body}));
send('/event', {type: 'boot', target: 'none', isTrusted: true, at: Date.now()});
const rectOf = el => { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, width: r.width, height: r.height}; };
for (const type of 'pointerdown mousedown mouseup click'.split(' ')) document.addEventListener(type, ev => {
  const el = ev.target && ev.target.closest ? ev.target.closest('[data-t]') : null;
  send('/event', {type, target: el ? el.dataset.t : 'none', isTrusted: ev.isTrusted, at: Date.now()});
}, true);
for (const id of ['div', 'ptree', 'plist']) document.getElementById(id).addEventListener('click', () => {});
const e = React.createElement, noop = () => {};
let churnApi = null, nextKey = 12, churnTimer = null;
const fresh = () => Array.from({length: 12}, () => { const k = nextKey++; return {key: k, text: 'Message ' + k}; });
const Churn = () => {
  const [state, setState] = React.useState(() => ({rows: Array.from({length: 12}, (_, i) => ({key: i, text: 'Message ' + i})), kind: 'init'}));
  React.useLayoutEffect(() => { if (state.kind !== 'init') send('/event', {type: 'churn', target: state.kind, isTrusted: true, at: Date.now()}); }, [state]);
  React.useEffect(() => {
    churnApi = kind => setState(prev => {
      let rows = prev.rows;
      if (kind === 'append') { const k = nextKey++; rows = [...rows.slice(1), {key: k, text: 'Message ' + k}]; }
      else if (kind === 'edit') { const j = Math.floor(Math.random() * rows.length); rows = rows.map((r, i) => (i === j ? {...r, text: 'Message ' + r.key + ' edited ' + (Date.now() % 1000)} : r)); }
      else rows = fresh();
      return {rows, kind};
    });
    return () => { churnApi = null; };
  }, []);
  return e('ul', {id: 'churn', 'data-p': 'churnbox', 'aria-label': 'Messages'}, state.rows.map(r => e('li', {key: r.key, id: 'c' + r.key, 'data-t': 'c' + r.key, onClick: noop}, r.text)));
};
const Side = React.memo(() => e(React.Fragment, null,
  e('ul', {role: 'tree', 'aria-label': 'Servers'}, [0, 1, 2].map(i => e('li', {key: i, id: 'rside' + i, 'data-t': 'rside' + i, className: 't side', role: 'treeitem', onClick: noop}, 'Server ' + i))),
  e('ul', {role: 'tree', 'aria-label': 'React tree'}, e('li', {id: 'rtree', 'data-t': 'rtree', className: 't side', role: 'treeitem', onClick: noop}, 'React tree item')),
  e('ul', {'aria-label': 'React list'}, e('li', {id: 'rlist', 'data-t': 'rlist', className: 't side', onClick: noop}, 'React list item'))));
const Toolbar = React.memo(() => e(React.Fragment, null,
  e('button', {id: 'rtool', 'data-t': 'rtool', className: 't', type: 'button', onClick: noop}, 'Toolbar button'),
  e('div', {id: 'rdiv', 'data-t': 'rdiv', className: 't', onClick: noop}, 'React div')));
const many = Array.from({length: 600}, (_, i) => i);
const Many = React.memo(() => e('ul', {id: 'rmany', 'aria-label': 'Many'}, many.map(i => e('li', {key: i, onClick: noop}, 'Row ' + i + ' of mount ' + mount))));
const App = () => (React.useEffect(() => { send('/event', {type: 'mounted', target: String(mount), isTrusted: true, at: Date.now()}); }, []),
  e(React.Fragment, null, e(Side), e(Toolbar), e(Churn), e(Many)));
const root = ReactDOM.createRoot(document.getElementById('rroot'));
const render = () => root.render(e('div', {key: mount}, e(App)));
render();
const layout = () => {
  const rects = {};
  for (const el of document.querySelectorAll('[data-t], [data-p]')) rects[el.dataset.p || el.dataset.t] = rectOf(el);
  send('/layout', {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, rects, at: Date.now()});
};
const tick = () => {
  const r = Math.random();
  if (churnApi) churnApi(r < 0.6 ? 'append' : r < 0.85 ? 'edit' : 'rekey');
  churnTimer = setTimeout(tick, 200 + Math.random() * 300);
};
const commands = new EventSource('/commands?app=' + encodeURIComponent(app));
commands.onmessage = m => {
  const next = '/?app=' + encodeURIComponent(app) + '&gen=' + (gen + 1);
  send('/event', {type: 'command', target: m.data, isTrusted: true, at: Date.now()});
  if (m.data === 'nav') location.href = next;
  else if (m.data === 'tab') window.open(next + '&tab=1', '_blank');
  else if (m.data === 'remount') { mount += 1; render(); }
  else if (m.data === 'close') window.close();
  else if (m.data === 'churn-on') { if (!churnTimer) tick(); }
  else if (m.data === 'churn-off') { clearTimeout(churnTimer); churnTimer = null; }
};
addEventListener('load', () => { send('/event', {type: 'loaded', target: 'none', isTrusted: true, at: Date.now()}); setTimeout(() => {
  layout();
  send('/event', {type: 'load', target: 'none', isTrusted: true, at: Date.now(), react: React.version});
}, 300); });
addEventListener('resize', layout);
setInterval(layout, 3000);
</script></body></html>
`;

// The loopback server: the page, React, the beacons, the command streams, and each app's resident probe's command queue.
async function pageServer() {
  const events = [], layouts = {}, streams = {}, probes = {};
  const probeOf = label => (probes[label] ??= {queue: [], waiting: null, pending: new Map(), hello: null});
  const readBody = request => new Promise(resolve => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => resolve(body));
  });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const path = url.pathname;
    if (request.method === 'GET' && (path === '/react.js' || path === '/react-dom.js')) {
      const dir = process.env.PAGE_PRESS_REACT;
      const file = dir && join(dir, path === '/react.js' ? 'react/umd/react.production.min.js' : 'react-dom/umd/react-dom.production.min.js');
      if (file && fs.existsSync(file)) { response.writeHead(200, {'content-type': 'text/javascript'}); response.end(fs.readFileSync(file)); } else { response.writeHead(404); response.end(); }
      return;
    }
    if (request.method === 'GET' && path === '/') { response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}); response.end(PAGE); return; }
    if (request.method === 'GET' && path === '/commands') {
      const app = url.searchParams.get('app');
      response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive'});
      response.write(': open\n\n');
      (streams[app] ??= []).push(response);
      request.on('close', () => { streams[app] = (streams[app] ?? []).filter(r => r !== response); });
      return;
    }
    if (request.method === 'GET' && path === '/trigger') {
      const to = (streams[url.searchParams.get('app')] ?? []).at(-1);
      if (!to) { response.writeHead(409); response.end(); return; }
      to.write(`data: ${url.searchParams.get('cmd')}\n\n`, () => { response.writeHead(200); response.end(); });
      return;
    }
    if (path.startsWith('/probe/')) {
      const p = probeOf(url.searchParams.get('app'));
      if (path === '/probe/next') {
        if (p.queue.length) { response.writeHead(200, {'content-type': 'application/json'}); response.end(JSON.stringify(p.queue.shift())); } else p.waiting = response;
        return;
      }
      const body = await readBody(request);
      try {
        const value = JSON.parse(body);
        if (path === '/probe/hello') p.hello = value;
        else if (path === '/probe/result') { const resolve = p.pending.get(value.seq); p.pending.delete(value.seq); resolve?.(value); }
      } catch {}
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method === 'POST' && (path === '/event' || path === '/layout')) {
      const body = await readBody(request);
      try { const e = JSON.parse(body); if (path === '/event') events.push({...e, receivedAt: Date.now()}); else layouts[e.app] = e; } catch {}
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(404);
    response.end();
  });
  server.keepAliveTimeout = 1_000;
  server.requestTimeout = 0;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}/`;
  let seq = 0;
  // A command to a label's probe; resolves with its result (or rejects after `boundMs`).
  const command = (label, cmd, boundMs = 30_000) => new Promise((resolve, reject) => {
    const p = probeOf(label);
    const full = {...cmd, seq: ++seq};
    const timer = setTimeout(() => { p.pending.delete(full.seq); reject(new Error(`probe ${label} gave no result for ${full.seq}`)); }, boundMs);
    p.pending.set(full.seq, value => { clearTimeout(timer); resolve(value); });
    if (p.waiting) { const w = p.waiting; p.waiting = null; w.writeHead(200, {'content-type': 'application/json'}); w.end(JSON.stringify(full)); } else p.queue.push(full);
  });
  return {url: base, events, layouts, streams, probes: probeOf, command, trigger: (app, cmd) => `${base}trigger?app=${encodeURIComponent(app)}&cmd=${cmd}`,
    close: () => new Promise(resolve => {
      for (const p of Object.values(probes)) if (p.waiting) { p.waiting.writeHead(200); p.waiting.end(JSON.stringify({op: 'quit'})); p.waiting = null; }
      for (const list of Object.values(streams)) for (const r of list) r.end();
      server.close(resolve); server.closeAllConnections();
    })};
}

// A global point from the page's client point.
const globalPoint = (layout, x, y) => ({x: Math.round(layout.screenX + (layout.outerWidth - layout.innerWidth) / 2 + x), y: Math.round(layout.screenY + (layout.outerHeight - layout.innerHeight) + y)});
// A named target's point: a fifth in, a third down; `row:k` the k-th message row's middle (rows are ROW_H tall).
export function pointOf(layout, name) {
  if (name.startsWith('row:')) {
    const r = layout?.rects?.churnbox;
    return r ? globalPoint(layout, r.x + r.width / 3, r.y + ROW_H * Number(name.slice(4)) + ROW_H / 2) : null;
  }
  const r = layout?.rects?.[name];
  return r ? globalPoint(layout, r.x + r.width / 5, r.y + r.height / 2) : null;
}

const NEAR = new Set(['self', 'desc', 'sib', 'anc']);
const STRUCTURAL = new Set(['AXUIElementDestroyed', 'AXLayoutChanged', 'AXChildrenChanged', 'AXCreated', 'AXLoadComplete', 'AXLayoutComplete', 'AXRowCountChanged']);
// One press's outcome by the page's log: `until` bounds the clicks counted (the next press's start).
export function judge(result, events, label, until) {
  if (result.error) return {outcome: 'error'};
  if (result.declined) return {outcome: 'declined'};
  if (result.axError !== 0) return {outcome: 'axError'};
  const clicks = events.filter(e => e.app === label && e.type === 'click' && e.isTrusted && e.at >= result.pressAt - 5 && e.at <= until);
  const id = result.target?.id;
  if (clicks.some(c => c.target === id)) return {outcome: 'delivered', clickMs: clicks.find(c => c.target === id).at - result.pressAt};
  return {outcome: clicks.length ? 'wrong' : 'swallow', clicks: clicks.map(c => c.target)};
}
// What the probe's tally says about notifications by name, where (rel) and when relative to the press: before it (t < 0,
// from the hit's preList) or after it (to postMs).
export function signals(result) {
  const out = {beforeNear: [], afterNear: [], beforeApp: [], afterApp: [], beforeWeb: [], afterWeb: []};
  for (const [key, v] of Object.entries(result.tally ?? {})) {
    const [name, on, rel] = key.split('|');
    if (!STRUCTURAL.has(name)) continue;
    const tag = `${name.replace(/^AX/, '')}:${rel}`;
    if (NEAR.has(rel)) { if (v.first < 0) out.beforeNear.push(tag); if (v.last >= 0) out.afterNear.push(tag); }
    if (on === 'app') { if (v.first < 0) out.beforeApp.push(name); if (v.last >= 0) out.afterApp.push(name); }
    if (rel === 'web') { if (v.first < 0) out.beforeWeb.push(name); if (v.last >= 0) out.afterWeb.push(name); }
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])].sort();
  return out;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, phases: {type: 'string'}}});
  if (!values.out) { console.error('usage: transition-watch-hosted.mjs --out <dir> [--phases settled,churn,transition]'); return 2; }
  const phases = (values.phases ?? process.env.TW_PHASES ?? 'settled,churn,transition').split(',');
  assertGithubHosted(process.env, process.platform, 'the transition-watch probe');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'transition-watch');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {probe: 'transition-watch', issue: 654, phases, started: new Date().toISOString(), hello: {}, rows: [], churnRate: {}};
  const emit = row => { report.rows.push(row); process.stdout.write(`tw-row: ${JSON.stringify(row)}\n`); };
  let server = null, client = null;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    const bundle = fs.realpathSync(installed.bundlePath);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    server = await pageServer();
    const placed = await placeChromeForTesting();
    report.chrome = {version: placed.version};
    const built = buildElectronFixture({cacheRoot: join(scratch, 'electron-fixture-cache')});
    report.electron = {electronVersion: built.electronVersion};
    const b = ELECTRON_BOUNDS;
    const launch = (kind, label) => {
      const dir = join(scratch, `profile-${label}`);
      const url = `${server.url}?app=${label}`;
      if (kind === 'chrome') {
        fs.mkdirSync(join(dir, 'Default'), {recursive: true, mode: 0o700});
        fs.writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
        const args = chromeArgs({userDataDir: dir, url, placement: CHROME_FRAME, popups: true});
        args.splice(-1, 0, ...KEEP_RUNNING, '--disable-search-engine-choice-screen');
        execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
      } else {
        fs.mkdirSync(dir, {recursive: true, mode: 0o700});
        execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${dir}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
          `--cua-fixture-url=${url}`, '--cua-fixture-frameless', ...KEEP_RUNNING], {stdio: 'ignore', timeout: 30_000});
      }
    };
    const bundleOf = kind => (kind === 'chrome' ? CHROME_FOR_TESTING_BUNDLE_ID : FIXTURE_BUNDLE_ID);
    const loaded = (label, after = 0) => server.events.some(e => e.app === label && e.type === 'load' && e.receivedAt >= after) && server.layouts[label];
    const start = async (kind, label) => {
      const before = new Set(runningApps(bundleOf(kind)).map(a => a.pid));
      launch(kind, label);
      await waitFor(() => loaded(label), `the page did not load in ${kind}`, 180_000);
      const pid = await waitFor(() => runningApps(bundleOf(kind)).map(a => a.pid).find(p => !before.has(p)), `${kind} did not register`);
      return {id: kind === 'chrome' ? 'chrome' : 'frameless', label, path: kind === 'chrome' ? placed.appPath : built.appPath, pid};
    };
    const apps = [await start('chrome', 'chrome'), await start('electron', 'electron')];
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(2_000);

    stopEngine();
    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    client = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath});
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    // The engine's enablement, kept from its grace release by an observation at least every 60 s (none inside a
    // measured window: each is followed by KEEP_QUIET_MS before the next press).
    const lastState = {};
    const keep = async (app, force = false) => {
      if (!force && Date.now() - (lastState[app.label] ?? 0) < 60_000) return;
      await getState(client, app.path, screenshots);
      lastState[app.label] = Date.now();
      await sleep(1_500);
    };
    for (const app of apps) await keep(app, true);
    await sleep(4_500);
    // Each app's resident probe.
    for (const app of apps) {
      const dir = fs.mkdtempSync(join(scratch, 'probe-'));
      execFileSync('/usr/bin/open', ['-n', '-g', '--stdout', join(dir, 'out.json'), '--stderr', join(dir, 'err.txt'), '-a', bundle, '--args', '--probe', 'page-watch',
        '--pid', String(app.pid), '--server', server.url, '--app', app.label], {stdio: 'ignore', timeout: 15_000});
      report.hello[app.id] = await waitFor(() => server.probes(app.label).hello, `the ${app.id} probe did not start`, 30_000);
      process.stdout.write(`tw-hello: ${app.id} ${JSON.stringify(report.hello[app.id])}\n`);
    }
    const press = (app, name, extra = {}) => {
      const point = pointOf(server.layouts[app.label], name);
      if (!point) throw new Error(`no point for ${name} in ${app.id}`);
      return server.command(app.label, {op: 'press', x: point.x, y: point.y, preListMs: 300, postMs: 300, sampleMs: SAMPLE_MS, ...extra});
    };
    const brief = r => ({hitToPressMs: r.pressAt && r.hitAt ? Math.round(r.pressAt - r.hitAt) : null, pressMs: r.pressDoneAt && r.pressAt ? Math.round(r.pressDoneAt - r.pressAt) : null,
      walk: r.walk ?? null, target: r.target?.id ?? null, role: r.target?.role ?? null, declined: r.declined ?? null, axError: r.axError ?? null, error: r.error ?? null,
      after: r.after ?? null, goneMs: r.goneMs ?? null, docMs: r.docMs ?? null, samples: r.samples ?? null, pre500: r.pre500 ?? null, pre2000: r.pre2000 ?? null});
    // A run of presses judged after it ends (the next press's start bounds each one's clicks).
    const judgeRun = (app, results, extra) => {
      for (let i = 0; i < results.length; i++) {
        const {r, name, area} = results[i];
        const until = results[i + 1]?.r.pressAt ? results[i + 1].r.pressAt - 1 : (r.pressDoneAt ?? r.hitAt) + 800;
        const j = judge(r, server.events, app.label, until);
        const row = {phase: extra.phase, app: app.id, area, name, ...j, ...brief(r), signals: signals(r)};
        if (extra.phase === 'churn' && r.pressAt) {
          const churns = server.events.filter(e => e.app === app.label && e.type === 'churn');
          const last = churns.filter(e => e.at <= r.pressAt).at(-1), next = churns.find(e => e.at > r.pressAt);
          row.lastChurn = last ? {kind: last.target, msBefore: Math.round(r.pressAt - last.at)} : null;
          row.nextChurn = next ? {kind: next.target, msAfter: Math.round(next.at - r.pressAt)} : null;
        }
        if (j.outcome !== 'delivered') row.events = r.events;
        emit(row);
      }
    };

    if (phases.includes('settled')) for (const app of apps) {
      await keep(app, true);
      await sleep(2_500);
      const results = [];
      for (let rep = 0; rep < SETTLED_REPS; rep++) {
        if (Date.now() - lastState[app.label] > 60_000) { await keep(app, true); await sleep(2_000); }
        for (const name of SETTLED_TARGETS) {
          try { results.push({r: await press(app, name), name, area: name.startsWith('row:') ? 'row' : name.startsWith('r') ? 'react' : 'plain'}); } catch (error) { results.push({r: {error: String(error.message)}, name, area: '?'}); }
        }
      }
      await sleep(1_500);
      judgeRun(app, results, {phase: 'settled'});
    }

    if (phases.includes('churn')) for (const app of apps) {
      await keep(app, true);
      await fetch(server.trigger(app.label, 'churn-on'));
      await sleep(2_000);
      const t0 = Date.now();
      const results = [];
      for (let i = 0; i < CHURN_PRESSES * 2; i++) {
        if (Date.now() - lastState[app.label] > 60_000) await keep(app, true);
        const churnArea = i % 2 === 0;
        const name = churnArea ? CHURN_ROWS[(i / 2) % CHURN_ROWS.length] : STABLE_TARGETS[((i - 1) / 2) % STABLE_TARGETS.length];
        try { results.push({r: await press(app, name), name, area: churnArea ? 'churn' : 'stable'}); } catch (error) { results.push({r: {error: String(error.message)}, name, area: churnArea ? 'churn' : 'stable'}); }
      }
      await fetch(server.trigger(app.label, 'churn-off'));
      const t1 = Date.now();
      await sleep(1_500);
      const ticks = server.events.filter(e => e.app === app.label && e.type === 'churn' && e.at >= t0 && e.at <= t1);
      report.churnRate[app.id] = {seconds: Math.round((t1 - t0) / 1000), ticks: ticks.length, kinds: Object.fromEntries(['append', 'edit', 'rekey'].map(k => [k, ticks.filter(t => t.target === k).length]))};
      process.stdout.write(`tw-churn-rate: ${app.id} ${JSON.stringify(report.churnRate[app.id])}\n`);
      judgeRun(app, results, {phase: 'churn'});
      await sleep(2_000);
    }

    if (phases.includes('transition')) for (const app of apps) for (const kind of KINDS) for (const delay of DELAYS) for (let k = 0; k < REPS; k++) {
      const name = k % 2 === 0 ? 'rdiv' : 'div';
      const row = {phase: 'transition', app: app.id, kind, delay, name};
      try {
        await keep(app);
        await sleep(1_000);
        const since = Date.now();
        const r = await press(app, name, {trigger: server.trigger(app.label, kind), delay, preListMs: 100, postMs: 1_200});
        await sleep(1_000);
        Object.assign(row, judge(r, server.events, app.label, Date.now()), brief(r), {signals: signals(r)});
        row.trigger = {status: r.triggerStatus ?? null, pressMsAfterTrigger: r.pressAt && r.triggeredAt ? Math.round(r.pressAt - r.triggeredAt) : null,
          hitMsAfterTrigger: r.hitAt && r.triggeredAt ? Math.round(r.hitAt - r.triggeredAt) : null};
        // The page's own transition times from the trigger: the command received, a new document's script, its load, a
        // remount's commit.
        const pageAt = type => server.events.find(e => e.app === app.label && e.type === type && e.receivedAt >= since && (type !== 'command' || e.target === kind))?.at;
        const off = at => (at && r.triggeredAt ? Math.round(at - r.triggeredAt) : null);
        row.page = {command: off(pageAt('command')), boot: off(pageAt('boot')), loaded: off(pageAt('loaded')), mounted: off(pageAt('mounted'))};
        // Each notification's first and last arrival from the trigger, by name, where and relation.
        const shift = r.pressAt && r.triggeredAt ? r.pressAt - r.triggeredAt : 0;
        row.fromTrigger = Object.fromEntries(Object.entries(r.tally ?? {}).map(([key, v]) => [key, {n: v.n, first: Math.round(v.first + shift), last: Math.round(v.last + shift)}]));
        row.events = (r.events ?? []).filter(ev => ev.rel !== 'other' || ev.n !== 'AXUIElementDestroyed').slice(0, 60).map(ev => ({...ev, t: Math.round(ev.t + shift)}));
        if (kind === 'tab') {
          await sleep(300);
          await fetch(server.trigger(app.label, 'close')).catch(() => {});
          await waitFor(() => (server.streams[app.label] ?? []).length <= 1, 'the new tab did not close', 10_000);
        }
        if (kind === 'nav') await waitFor(() => loaded(app.label, since), 'the navigated page did not load', 15_000);
        await sleep(1_500);
      } catch (error) {
        row.problem = String(error.message).slice(0, 300);
      }
      emit(row);
    }
    report.summary = summarize(report);
    process.stdout.write(`${report.summary}\n`);
    return 0;
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 1_200);
    process.stdout.write(`tw-problem: ${report.problem}\n`);
    try { report.summary = summarize(report); process.stdout.write(`${report.summary}\n`); } catch {}
    return 2;
  } finally {
    try { client?.close(); } catch {}
    stopEngine();
    if (server) { fs.writeFileSync(join(out, 'events.jsonl'), server.events.map(e => JSON.stringify(e)).join('\n') + '\n'); await server.close(); }
    report.finished = new Date().toISOString();
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  }
}

const count = (rows, test) => rows.filter(test).length;
const pct = (n, d) => (d ? `${n}/${d} (${(100 * n / d).toFixed(1)}%)` : '0/0');
export function summarize(report) {
  const rows = report.rows;
  const lines = ['# transition-watch summary', ''];
  const outcomes = ['delivered', 'swallow', 'wrong', 'declined', 'axError', 'error'];
  lines.push('| phase | app | area | n | ' + outcomes.join(' | ') + ' | before-press near (Destroyed/LayoutChanged/ChildrenChanged on self/desc/sib/anc) | before-press app-level Destroyed or LayoutChanged (300 ms) | app-level Destroyed or LayoutChanged in the 2 s before the hit |', '|' + '---|'.repeat(7 + outcomes.length));
  for (const phase of ['settled', 'churn']) for (const app of ['chrome', 'frameless']) {
    const mine = rows.filter(r => r.phase === phase && r.app === app);
    for (const area of [...new Set(mine.map(r => r.area))]) {
      const a = mine.filter(r => r.area === area), pressed = a.filter(r => r.axError !== null && r.axError !== undefined);
      lines.push(`| ${phase} | ${app} | ${area} | ${a.length} | ${outcomes.map(o => count(a, r => r.outcome === o)).join(' | ')} | ${pct(count(pressed, r => r.signals?.beforeNear?.length), pressed.length)} | ${pct(count(pressed, r => r.signals?.beforeApp?.some(n => n === 'AXUIElementDestroyed' || n === 'AXLayoutChanged')), pressed.length)} | ${pct(count(pressed, r => (r.pre2000?.AXUIElementDestroyed ?? 0) + (r.pre2000?.AXLayoutChanged ?? 0) > 0), pressed.length)} |`);
    }
  }
  const odd = rows.filter(r => (r.phase === 'settled' || r.phase === 'churn') && (r.outcome === 'swallow' || r.outcome === 'wrong'));
  if (odd.length) {
    lines.push('', '## swallows and wrong targets (settled, churn)', '', '| phase | app | area | target | outcome | last churn | before near | after near | after app | after web |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const r of odd) lines.push(`| ${r.phase} | ${r.app} | ${r.area} | ${r.target} | ${r.outcome}${r.clicks?.length ? ` (${r.clicks.join(',')})` : ''} | ${r.lastChurn ? `${r.lastChurn.kind} ${r.lastChurn.msBefore} ms` : '—'} | ${r.signals.beforeNear.join(' ') || '—'} | ${r.signals.afterNear.join(' ') || '—'} | ${r.signals.afterApp.join(' ') || '—'} | ${r.signals.afterWeb.join(' ') || '—'} |`);
  }
  const tr = rows.filter(r => r.phase === 'transition');
  if (tr.length) {
    lines.push('', '## transitions', '', '| app | kind | delay | press ms after trigger | outcome | page: command/boot/loaded/mounted ms | first app-level notifications from the trigger (ms) |', '|---|---|---|---|---|---|---|');
    for (const r of tr) {
      const firsts = {};
      for (const [key, v] of Object.entries(r.fromTrigger ?? {})) { const [name, on] = key.split('|'); if (on === 'app' && (firsts[name] === undefined || v.first < firsts[name])) firsts[name] = v.first; }
      const p = r.page ?? {};
      lines.push(`| ${r.app} | ${r.kind} | ${r.delay} | ${r.trigger?.pressMsAfterTrigger ?? '—'} | ${r.outcome ?? r.problem}${r.declined ? ` ${r.declined}` : ''} | ${p.command ?? '—'}/${p.boot ?? '—'}/${p.loaded ?? '—'}/${p.mounted ?? '—'} | ${Object.entries(firsts).sort((a, b) => a[1] - b[1]).map(([n, t]) => `${n.replace(/^AX/, '')} ${t}`).join(', ') || '—'} |`);
    }
  }
  return lines.join('\n');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
