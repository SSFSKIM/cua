#!/usr/bin/env node
// #654 phase 2(b), spike only (branch probe/654-noraise, never for merge): can a plain left click reach a background
// Chromium or Electron web page with the person's app kept frontmost and the window order unchanged? One pass on a
// GitHub-hosted macOS runner (ci-kit gate `probe-654-noraise`, dispatch only), after the run's own engine is built and
// approved in a disposable home that is $HOME here and the vendor's pinned runtime is installed into the same home.
//
// Stage: a loopback page with three targets (a link, a button, a div with a click listener), every pointerdown,
// pointerup, mousedown, mouseup and click on it beaconed with its target and isTrusted; Chrome for Testing and the
// Electron fixture (its spike-only --cua-fixture-url switch) both on it, behind the person's TextEdit; an order sampler
// (./order-watch.swift) logging the front app and the three apps' window order every 2 ms for the whole run.
//
// Candidates, per app, each on link, button and div, REPS clicks each, the app first made inactive by a real activation
// of it and then of TextEdit (the state of an app the person used and left):
//   cua-shared            the engine as it ships (shared mode: route 3, else route 4's automatic bring-forward)
//   cua-dedicated         the engine in dedicated mode (subtype 1, the inert click outside the frame, the pointer; no guard)
//   first-native-raw|guarded   --probe noraise first-native (an in-frame native activation click, then the page click)
//   ax-point-raw|guarded  --probe noraise ax-point (the vendor's recipe: the activation click at AXActivationPoint)
//   axpress               --probe noraise axpress (complete accessibility mode, AXPress on the hit's pressable ancestor)
//   vendor                the vendor's own engine through `cua serve` (CUA_NATIVE_ENGINE=vendor): getApp, a screenshot,
//                         click([x, y]) in the screenshot's coordinates
//
//   node scripts/probe-654/noraise-hosted.mjs --out <dir>
// Writes <dir>/report.json, report.md, events.jsonl and order.jsonl. Exit 0 when the pass ran, 2 when the stage failed.
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {homedir, userInfo} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {locateRuntime} from '../../src/runtime/manifest.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {openSession} from '../accept/mcp-session.mjs';
import {CLIENTS, grantRows} from '../hosted-sittings/tcc.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {cell, parseCell} from '../native-baseline/cells.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {appWindows, frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from '../native-matrix/fixtures/chrome-for-testing.mjs';
import {FIXTURE_BUNDLE_ID, FOCUS_SWITCH, buildElectronFixture} from '../native-matrix/fixtures/electron-fixture.mjs';
import {engineNodeRepl} from '../native-matrix/goldens-device.mjs';
import {getState} from '../native-matrix/live-device.mjs';
import {stopEngine, typingAidsOff} from '../native-matrix/focus-space-stage.mjs';

const CUA = fileURLToPath(new URL('../../bin/cua.mjs', import.meta.url));
const ORDER_WATCH = fileURLToPath(new URL('./order-watch.swift', import.meta.url));
const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 800, height: 600});
const ELECTRON_BOUNDS = Object.freeze({x: 60, y: 110, width: 720, height: 560});
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-search-engine-choice-screen']);
const CELLS = Object.freeze(['link', 'button', 'div']);
const REPS = 2;
const QUIET_MS = 1_500, SETTLE_MS = 1_000, AFTER_MS = 1_000;
const CANDIDATES = Object.freeze([
  {id: 'cua-shared', kind: 'engine', desktop: null},
  {id: 'cua-dedicated', kind: 'engine', desktop: 'dedicated'},
  {id: 'first-native-raw', kind: 'probe', mode: 'first-native', guard: 'off'},
  {id: 'first-native-guarded', kind: 'probe', mode: 'first-native', guard: 'on'},
  {id: 'ax-point-raw', kind: 'probe', mode: 'ax-point', guard: 'off'},
  {id: 'ax-point-guarded', kind: 'probe', mode: 'ax-point', guard: 'on'},
  {id: 'axpress', kind: 'probe', mode: 'axpress'},
]);
// The second pass (React, roles, the fresh-AX bound): the strict AXPress cells and the ladder's steps (ms after the
// enablement write; `signal`: press as soon as the target advertises AXPress).
const PASS2_CELLS = Object.freeze(['link', 'button', 'div', 'plain', 'ptree', 'plist', 'rdiv', 'rbutton', 'rlink', 'rtree', 'rlist']);
const LADDER = Object.freeze([100, 200, 400, 800, 1600, 3200, 'signal']);
const LADDER_SAMPLES = 4;
const LADDER_TARGETS = Object.freeze(['link', 'button', 'div']);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(250);
  }
}

export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>noraise page</title>
<style>html,body{margin:0;height:100%;overflow:hidden;font:18px -apple-system,sans-serif;background:#f4f4f4}
[data-t]{position:absolute;left:40px;width:300px;height:60px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;cursor:default}
ul{margin:0;padding:0;list-style:none}
#link{top:20px;background:#e3ecff;color:#123}#button{top:90px;font-size:18px}#div{top:160px;background:#dff3e3}#plain{top:230px;background:#eee}
#ptree{top:300px;background:#f3e9dc}#plist{top:370px;background:#ece0f3}
#rroot [data-t]{left:380px}#rdiv{top:20px;background:#dff3e3}#rbutton{top:90px;font-size:18px}#rlink{top:160px;background:#e3ecff;color:#123}
#rtree{top:230px;background:#f3e9dc}#rlist{top:300px;background:#ece0f3}</style>
</head><body>
<a id="link" data-t="link" href="#l">Link target</a>
<button id="button" data-t="button" type="button">Button target</button>
<div id="div" data-t="div">Div target</div>
<div id="plain" data-t="plain">Plain div, no handler</div>
<ul role="tree" aria-label="Plain tree"><li id="ptree" data-t="ptree" role="treeitem">Tree item</li></ul>
<ul aria-label="Plain list"><li id="plist" data-t="plist">List item</li></ul>
<div id="rroot"></div>
<script src="/react.js"></script><script src="/react-dom.js"></script>
<script>
const app = new URLSearchParams(location.search).get('app') || '?';
const send = (path, body) => navigator.sendBeacon(path, JSON.stringify({app, ...body}));
for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) document.addEventListener(type, e => {
  const el = e.target && e.target.closest ? e.target.closest('[data-t]') : null;
  send('/event', {type, target: el ? el.dataset.t : 'none', isTrusted: e.isTrusted, button: e.button, detail: e.detail, at: Date.now()});
  if (type === 'click' && el && el.tagName === 'A') e.preventDefault();
}, true);
document.getElementById('div').addEventListener('click', () => {});
document.getElementById('ptree').addEventListener('click', () => {});
document.getElementById('plist').addEventListener('click', () => {});
// React 18 mounted with createRoot: onClick handlers live on the root container (React's delegation), none on the elements.
if (window.React && window.ReactDOM && ReactDOM.createRoot) {
  const e = React.createElement, noop = () => {};
  const App = () => e(React.Fragment, null,
    e('div', {id: 'rdiv', 'data-t': 'rdiv', onClick: noop}, 'React div'),
    e('button', {id: 'rbutton', 'data-t': 'rbutton', type: 'button', onClick: noop}, 'React button'),
    e('a', {id: 'rlink', 'data-t': 'rlink', href: '#r', onClick: ev => ev.preventDefault()}, 'React link'),
    e('ul', {role: 'tree', 'aria-label': 'React tree'}, e('li', {id: 'rtree', 'data-t': 'rtree', role: 'treeitem', onClick: noop}, 'React tree item')),
    e('ul', {'aria-label': 'React list'}, e('li', {id: 'rlist', 'data-t': 'rlist', onClick: noop}, 'React list item')));
  ReactDOM.createRoot(document.getElementById('rroot')).render(e(App));
  window.__react = React.version;
}
const layout = () => {
  const rects = {};
  for (const el of document.querySelectorAll('[data-t]')) { const r = el.getBoundingClientRect(); rects[el.dataset.t] = {x: r.left, y: r.top, width: r.width, height: r.height}; }
  send('/layout', {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, rects, at: Date.now()});
};
addEventListener('load', () => setTimeout(() => {
  layout();
  const el = document.getElementById('rdiv');
  const ownHandler = el ? {onclick: typeof el.onclick, keys: Object.keys(el).filter(k => k.startsWith('__react')).length} : null;
  send('/event', {type: 'load', target: 'none', isTrusted: true, at: Date.now(), react: window.__react ?? null, rdiv: ownHandler});
}, 300));
addEventListener('resize', layout);
setInterval(layout, 3000);
</script></body></html>
`;

async function pageServer() {
  const events = [], layouts = {};
  const server = createServer((request, response) => {
    if (request.method === 'GET' && (request.url === '/react.js' || request.url === '/react-dom.js')) {
      const dir = process.env.NORAISE_REACT;
      const file = dir && join(dir, request.url === '/react.js' ? 'react/umd/react.production.min.js' : 'react-dom/umd/react-dom.production.min.js');
      if (file && fs.existsSync(file)) { response.writeHead(200, {'content-type': 'text/javascript'}); response.end(fs.readFileSync(file)); }
      else { response.writeHead(404); response.end(); }
      return;
    }
    if (request.method === 'GET' && (request.url === '/' || request.url.startsWith('/?'))) {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(PAGE);
      return;
    }
    if (request.method === 'POST' && (request.url === '/event' || request.url === '/layout')) {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 8_192) body += chunk; });
      request.on('end', () => {
        try {
          const e = JSON.parse(body);
          if (request.url === '/event') events.push({...e, receivedAt: Date.now()});
          else layouts[e.app] = e;
        } catch {}
        response.writeHead(204);
        response.end();
      });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return {url: `http://127.0.0.1:${server.address().port}/`, events, layouts, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); })};
}

// The target's centre in global points from the page's latest layout: the window's screen position, its frame's left
// inset, and its top chrome (the outer height less the inner).
export function targetPoint(layout, target) {
  const r = layout?.rects?.[target];
  if (!r) return null;
  return {x: Math.round(layout.screenX + (layout.outerWidth - layout.innerWidth) / 2 + r.x + r.width / 2),
    y: Math.round(layout.screenY + (layout.outerHeight - layout.innerHeight) + r.y + r.height / 2)};
}

// The order sampler's lines and the readings a click's window takes from them.
function sampler(path, pids) {
  const child = spawn(path, ['2', pids.join(',')], {stdio: ['pipe', 'pipe', 'inherit']});
  const lines = [];
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    for (let i; (i = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
      try { const row = JSON.parse(line); if (!row.done) lines.push(row); } catch {}
    }
  });
  const stop = () => new Promise(resolve => { child.once('close', resolve); child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); });
  return {lines, stop};
}
// The front by the Process Manager when it answered, else NSWorkspace's.
const frontOf = row => (row.cps > 0 ? row.cps : row.front);
const above = (row, target, person) => {
  const i = row.order.findIndex(e => e.startsWith(`${target}:`)), j = row.order.findIndex(e => e.startsWith(`${person}:`));
  return i >= 0 && (j < 0 || i < j);
};
export function windowReadings(lines, {start, end, target, person}) {
  const stateAt = t => { let s = null; for (const l of lines) { if (l.t <= t) s = l; else break; } return s; };
  const read = s => (s ? {front: frontOf(s), workspace: s.front, targetAbove: above(s, target, person)} : null);
  const before = read(stateAt(start - 1)), after = read(stateAt(end + AFTER_MS));
  const changes = lines.filter(l => l.t >= start && l.t <= end + AFTER_MS);
  const fronts = [...new Set([before?.front, ...changes.map(frontOf)].filter(v => v !== undefined))];
  const workspaceFronts = [...new Set([before?.workspace, ...changes.map(l => l.front)].filter(v => v !== undefined))];
  let aboveMs = 0;
  const seq = [stateAt(start - 1), ...changes].filter(Boolean);
  for (let k = 0; k < seq.length; k++) {
    if (!above(seq[k], target, person)) continue;
    const from = Math.max(seq[k].t, start), to = k + 1 < seq.length ? seq[k + 1].t : end + AFTER_MS;
    aboveMs += Math.max(0, to - from);
  }
  const duringAbove = seq.some(s => above(s, target, person));
  const kept = fronts.every(f => f === person) && workspaceFronts.every(f => f === person) && !duringAbove && after?.front === person && after?.targetAbove === false;
  return {before, during: {fronts, workspaceFronts, targetAbove: duringAbove, aboveMs: Math.round(aboveMs), changes: changes.length}, after, kept};
}

// The page's events of one click on one app, between `from` and `to` (the page's clock is this machine's).
export function countEvents(events, {app, from, to, target}) {
  const mine = events.filter(e => e.app === app && e.type !== 'load' && e.at >= from && e.at <= to);
  const on = (type, trusted) => mine.filter(e => e.type === type && e.target === target && e.isTrusted === trusted).length;
  const counts = {};
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) counts[type] = on(type, true);
  const untrusted = mine.filter(e => e.target === target && !e.isTrusted).map(e => e.type);
  const elsewhere = mine.filter(e => e.target !== target).map(e => `${e.type}@${e.target}`);
  const once = counts.mousedown === 1 && counts.mouseup === 1 && counts.click === 1 && untrusted.length === 0 && elsewhere.length === 0;
  const none = mine.length === 0;
  return {counts, untrusted, elsewhere, once, none};
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, only: {type: 'string'}, cells: {type: 'string'}, pass: {type: 'string'}}});
  const only = values.only ? values.only.split(',') : null, cells = values.cells ? values.cells.split(',') : CELLS;
  if (!values.out) { console.error('usage: noraise-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the noraise spike');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'noraise');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {spike: 'noraise', issue: 654, phase: '2b', home, started: new Date().toISOString(), rows: [], problems: []};
  const write = () => {
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
  };
  let server = null, watch = null, shared = null, dedicated = null, session = null;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    const bundle = fs.realpathSync(installed.bundlePath);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    // The vendor's helper granted before its first launch (the hosted kit's one TCC writer, under the pinned O0 entry).
    // The vendor's runtime in the runner user's own home (the hosted setup's install; a disposable HOME's install could
    // not start its native pipe, run 47988635653), its session run under that home too.
    const realHome = userInfo().homedir;
    const runtime = locateRuntime({home: join(realHome, 'Library', 'Application Support', 'cua')});
    report.vendor = {release: runtime.release};
    const rows = grantRows([{client: CLIENTS.vendor, bundle: runtime.paths.skyServiceApp}], {env: process.env, platform: process.platform, log: line => process.stderr.write(`${line}\n`)});
    report.vendor.rowsMissing = rows.missing;

    server = await pageServer();
    // Chrome for Testing, as route4-auto launches it.
    const placed = await placeChromeForTesting();
    report.chrome = {version: placed.version};
    const userDataDir = join(scratch, 'chrome-user-data');
    fs.mkdirSync(join(userDataDir, 'Default'), {recursive: true, mode: 0o700});
    fs.writeFileSync(join(userDataDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
    const args = chromeArgs({userDataDir, url: `${server.url}?app=chrome`, placement: CHROME_FRAME});
    args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => server.events.some(e => e.app === 'chrome' && e.type === 'load'), 'the page did not load in Chrome for Testing', 180_000);
    const chromePid = await waitFor(() => runningApps(CHROME_FOR_TESTING_BUNDLE_ID)[0]?.pid, 'Chrome for Testing did not register');
    // The Electron fixture on the same page (spike-only switch).
    const built = buildElectronFixture({cacheRoot: join(scratch, 'electron-fixture-cache')});
    report.electron = {electronVersion: built.electronVersion, sourceHash: built.sourceHash};
    const electronData = join(scratch, 'electron-user-data');
    fs.mkdirSync(electronData, {recursive: true, mode: 0o700});
    const b = ELECTRON_BOUNDS;
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${electronData}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
      FOCUS_SWITCH, `--cua-fixture-url=${server.url}?app=electron`], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => server.events.some(e => e.app === 'electron' && e.type === 'load'), 'the page did not load in the Electron fixture', 180_000);
    const electronPid = await waitFor(() => runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the Electron fixture did not register');
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(2_000);
    report.pids = {textEdit: textEditPid, chrome: chromePid, electron: electronPid};

    const watcher = join(scratch, 'order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    watch = sampler(watcher, [textEditPid, chromePid, electronPid]);
    await sleep(500);

    const apps = [
      {id: 'chrome', name: 'Chrome for Testing', path: placed.appPath, pid: chromePid},
      {id: 'electron', name: 'Electron fixture', path: built.appPath, pid: electronPid},
    ];
    const windowsOf = app => appWindows(app.pid).filter(w => w.onScreen !== false && w.bounds).sort((p, q) => q.bounds.width * q.bounds.height - p.bounds.width * p.bounds.height);
    for (const app of apps) report[`${app.id}Window`] = windowsOf(app)[0]?.bounds ?? null;
    const activateApp = path => execFileSync('/usr/bin/open', ['-a', path], {stdio: 'ignore', timeout: 15_000});
    const latest = () => watch.lines.at(-1);
    const personInFront = () => { const l = latest(); return l && frontOf(l) === textEditPid; };
    const reset = async app => {
      activateApp(app.path);
      await sleep(1_500);
      activateApp('TextEdit');
      await waitFor(personInFront, 'TextEdit did not come back to the front', 10_000);
      await sleep(1_500);
    };
    const repairIfNeeded = async app => {
      const l = latest();
      if (l && frontOf(l) === textEditPid && !above(l, app.pid, textEditPid)) return false;
      activateApp('TextEdit');
      await waitFor(personInFront, 'TextEdit did not come back to the front', 10_000);
      await sleep(1_000);
      return true;
    };

    // The engine's two connections, the shipped shared mode and dedicated mode. The approval's engine stopped first.
    stopEngine();
    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    shared = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath});
    dedicated = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath, desktop: 'dedicated'});
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});

    const engineClick = async (client, app, point) => {
      const shot = await getState(client, app.path, screenshots);
      const win = shot?.window?.frame, image = shot?.screenshot;
      if (!win || !image) return {start: Date.now(), end: Date.now(), answer: {ok: false, message: 'no observation frame or screenshot'}};
      const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
      const start = Date.now();
      let answer;
      try {
        const {result} = await client.execute('click', {app: app.path, x, y}, {lineage: shot.lineage});
        const m = result?.meta ?? {};
        answer = {ok: true, inputRoute: m.inputRoute ?? null, foregroundReason: m.foregroundReason ?? null, meta: m};
      } catch (error) {
        answer = {ok: false, errorName: error?.errorName ?? null, code: error?.code ?? null, message: String(error?.message ?? error).slice(0, 300), inputRoute: error?.meta?.inputRoute ?? null, meta: error?.meta ?? null};
      }
      return {start, end: Date.now(), answer, screenshotPoint: {x, y}};
    };
    const probeClick = async (candidate, app, point, target = null, extra = []) => {
      const dir = fs.mkdtempSync(join(scratch, 'probe-'));
      const file = join(dir, 'out.json');
      const probeArgs = ['--probe', 'noraise', '--mode', candidate.mode, '--pid', String(app.pid), '--x', String(point.x), '--y', String(point.y), '--user-pid', String(textEditPid),
        ...(candidate.guard ? ['--guard', candidate.guard] : []), ...(candidate.strict && target ? ['--target-id', target] : []), ...extra];
      const launchAt = Date.now();
      execFileSync('/usr/bin/open', ['-n', '-g', '--stdout', file, '--stderr', join(dir, 'err.txt'), '-a', bundle, '--args', ...probeArgs], {stdio: 'ignore', timeout: 15_000});
      const answer = await waitFor(() => {
        try { const last = fs.readFileSync(file, 'utf8').trim().split('\n').at(-1); const parsed = last ? JSON.parse(last) : null; return parsed && 'exitStatus' in parsed ? parsed : null; } catch { return null; }
      }, 'the probe printed no answer', 30_000);
      const ev = answer.events ?? {};
      const start = ev.subtype1At ?? ev.pressAt ?? answer.startedAt ?? launchAt, end = answer.guard?.doneAt ?? ev.pressDoneAt ?? answer.doneAt ?? Date.now();
      return {start, end, launchAt, answer};
    };

    const runCell = async ({app, candidate, target, rep, click}) => {
      const row = {app: app.id, candidate: candidate.id, cell: target, rep};
      try {
        row.repaired = await repairIfNeeded(app);
        const point = targetPoint(server.layouts[app.id], target);
        if (!point) throw new Error(`no layout for ${app.id}`);
        row.point = point;
        await sleep(QUIET_MS);
        const done = await click(point, target);
        await sleep(SETTLE_MS);
        Object.assign(row, {start: done.start, end: done.end, answer: done.answer, ...(done.launchAt ? {launchAt: done.launchAt} : {}), ...(done.screenshotPoint ? {screenshotPoint: done.screenshotPoint} : {})});
        row.page = countEvents(server.events, {app: app.id, from: (done.launchAt ?? done.start) - 50, to: done.end + SETTLE_MS, target});
        await sleep(Math.max(0, AFTER_MS - SETTLE_MS) + 200);
        row.windows = windowReadings(watch.lines, {start: done.start, end: done.end, target: app.pid, person: textEditPid});
        if (done.launchAt) row.launchWindow = windowReadings(watch.lines, {start: done.launchAt, end: done.start, target: app.pid, person: textEditPid}).during;
      } catch (error) {
        row.problem = String(error.message).slice(0, 300);
      }
      report.rows.push(row);
      process.stderr.write(`noraise: ${row.app} ${row.candidate} ${row.cell} #${row.rep}: ${row.problem ?? `page ${JSON.stringify(row.page?.counts)} kept ${row.windows?.kept}`}\n`);
      write();
    };

    if (values.pass === 'second') {
      report.pass = 'second';
      report.react = server.events.filter(e => e.type === 'load').map(e => ({app: e.app, react: e.react ?? null, rdiv: e.rdiv ?? null}));
      const strict = {id: 'axpress-strict', kind: 'probe', mode: 'axpress', strict: true};
      for (const app of apps) {
        try { await reset(app); } catch (error) { report.problems.push(`${app.id} strict: reset: ${error.message}`); continue; }
        // The enablement first, outside every judged cell (a press at the plain div, which nothing presses), then the tree's time.
        const warm = targetPoint(server.layouts[app.id], 'plain');
        if (warm) report[`${app.id}Warm`] = (await probeClick(strict, app, warm, 'plain')).answer;
        await sleep(4_000);
        for (const target of PASS2_CELLS) for (let rep = 1; rep <= REPS; rep++) await runCell({app, candidate: strict, target, rep, click: (point, t) => probeClick(strict, app, point, t)});
      }
      // The fresh-AX ladder: each sample a new instance (its own profile), the probe its first Accessibility client.
      report.fresh = [];
      const bundleOf = app => (app.id === 'chrome' ? CHROME_FOR_TESTING_BUNDLE_ID : FIXTURE_BUNDLE_ID);
      const freshLaunch = async (app, label) => {
        const before = new Set(runningApps(bundleOf(app)).map(a => a.pid));
        const url = `${server.url}?app=${label}`;
        const dir = join(scratch, `fresh-${label}`);
        if (app.id === 'chrome') {
          fs.mkdirSync(join(dir, 'Default'), {recursive: true, mode: 0o700});
          fs.writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
          const a = chromeArgs({userDataDir: dir, url, placement: CHROME_FRAME});
          a.splice(-1, 0, ...CHROME_KEEP_RUNNING);
          execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...a], {stdio: 'ignore', timeout: 30_000});
        } else {
          fs.mkdirSync(dir, {recursive: true, mode: 0o700});
          execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${dir}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`, `--cua-fixture-url=${url}`],
            {stdio: 'ignore', timeout: 30_000});
        }
        await waitFor(() => server.events.some(e => e.app === label && e.type === 'load'), `the fresh ${app.id} page did not load`, 90_000);
        return waitFor(() => runningApps(bundleOf(app)).map(a => a.pid).find(pid => !before.has(pid)), `the fresh ${app.id} did not register`);
      };
      const end = async pid => {
        try { process.kill(pid, 'SIGTERM'); } catch {}
        const gone = await (async () => { for (let i = 0; i < 40; i++) { try { process.kill(pid, 0); } catch { return true; } await sleep(250); } return false; })();
        if (!gone) try { process.kill(pid, 'SIGKILL'); } catch {}
      };
      let n = 0;
      for (const app of apps) for (const step of LADDER) for (let k = 0; k < LADDER_SAMPLES; k++) {
        const target = LADDER_TARGETS[k % LADDER_TARGETS.length], label = `${app.id}F${++n}`;
        const row = {app: app.id, step, k: k + 1, target, label};
        let pid = null;
        try {
          pid = await freshLaunch(app, label);
          row.pid = pid;
          await sleep(1_500);
          if (!personInFront()) { activateApp('TextEdit'); await waitFor(personInFront, 'TextEdit did not come back', 10_000); await sleep(500); }
          const point = targetPoint(server.layouts[label], target);
          if (!point) throw new Error('no layout');
          const done = await probeClick(strict, {...app, pid}, point, target, step === 'signal' ? ['--until-advertised', 'on'] : ['--delay', String(step)]);
          await sleep(SETTLE_MS);
          const a = done.answer;
          row.page = countEvents(server.events, {app: label, from: (a.enabledAt ?? done.launchAt) - 50, to: (a.doneAt ?? Date.now()) + SETTLE_MS, target});
          row.answer = {advertised: a.advertised ?? null, axError: a.axError ?? null, error: a.error ?? null, pressMsAfterEnable: a.pressMsAfterEnable ?? null, readyMs: a.readyMs ?? null,
            pressedId: a.pressedId ?? null, hit: a.pageHit?.role ?? null, walk: (a.walk ?? []).map(w => `${w.role}${w.id ? `#${w.id}` : ''}${w.press ? '*' : ''}`).join('>'), exitStatus: a.exitStatus};
          row.falseSuccess = a.axError === 0 && row.page.none;
          row.deliveredOnce = row.page.once;
        } catch (error) {
          row.problem = String(error.message).slice(0, 300);
        } finally {
          if (pid) await end(pid);
        }
        report.fresh.push(row);
        process.stderr.write(`noraise-fresh: ${JSON.stringify(row)}\n`);
        write();
      }
      return 0;
    }

    for (const app of apps) {
      for (const candidate of CANDIDATES.filter(c => !only || only.includes(c.id))) {
        try { await reset(app); } catch (error) { report.problems.push(`${app.id} ${candidate.id}: reset: ${error.message}`); continue; }
        const click = candidate.kind === 'engine'
          ? point => engineClick(candidate.desktop ? dedicated : shared, app, point)
          : point => probeClick(candidate, app, point);
        for (const target of cells) for (let rep = 1; rep <= REPS; rep++) await runCell({app, candidate, target, rep, click});
      }
    }
    try { shared.close(); dedicated.close(); } catch {}
    shared = dedicated = null;
    stopEngine();

    // The vendor's engine, last: one session, its first capture made before any judged click (replayd's alert).
    const {CUA_HOME: _ignored, ...vendorEnv} = process.env;
    session = openSession({args: [CUA, 'serve'], env: {...vendorEnv, HOME: realHome, CUA_NATIVE_ENGINE: 'vendor'}, clientName: 'cua-654-noraise', onServerRequest: msg => (msg.method === 'elicitation/create' ? {action: 'accept', content: {}} : msg.method === 'roots/list' ? {roots: []} : {})});
    await session.initialize();
    const warm = await session.js(cell(`const app = await cua.getApp(${JSON.stringify(TEXTEDIT_BUNDLE_ID)}); const shot = await app.getScreenshot({emit: false}); return {bytes: shot.length};`), 120_000);
    report.vendor.warmUp = parseCell((warm.result?.content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n')) ?? {error: warm.error?.message ?? 'no answer'};
    report.vendor.engine = warm.result?._meta?.['cua/nativeEngine'] ?? null;
    report.vendor.serveStderrTail = String(session.stderr).split('\n').filter(Boolean).slice(-15).map(l => l.slice(0, 300));
    await sleep(5_000);
    const vendorCandidate = {id: 'vendor', kind: 'vendor'};
    for (const app of (only && !only.includes('vendor')) ? [] : apps) {
      try { await reset(app); } catch (error) { report.problems.push(`${app.id} vendor: reset: ${error.message}`); continue; }
      // By path: by bundle id the vendor answered ambiguousApp for Chrome for Testing (run 47989797733).
      const bundleId = app.path;
      const click = async point => {
        const win = windowsOf(app)[0]?.bounds;
        const code = cell(`const app = await cua.getApp(${JSON.stringify(bundleId)});
const shot = await app.getScreenshot({emit: false});
const png = shot[0] === 0x89 && shot[1] === 0x50;
const be = o => ((shot[o] << 24) >>> 0) + (shot[o + 1] << 16) + (shot[o + 2] << 8) + shot[o + 3];
const w = png ? be(16) : ${win.width}, h = png ? be(20) : ${win.height};
const x = Math.round((${point.x} - ${win.x}) * w / ${win.width}), y = Math.round((${point.y} - ${win.y}) * h / ${win.height});
const t0 = Date.now(); let error = null;
try { await app.click([x, y]); } catch (e) { error = String(e?.message ?? e).slice(0, 300); }
return {png, w, h, x, y, t0, t1: Date.now(), error};`);
        const reply = await session.js(code, 120_000);
        const text = (reply.result?.content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n');
        const parsed = parseCell(text);
        const v = parsed?.value ?? {};
        return {start: v.t0 ?? Date.now(), end: v.t1 ?? Date.now(), answer: {ok: parsed?.ok === true && !v.error, error: v.error ?? parsed?.error ?? null, screenshot: {png: v.png, w: v.w, h: v.h}, at: {x: v.x, y: v.y},
          errorName: reply.result?._meta?.['cua/errorName'] ?? null, isError: reply.result?.isError ?? null, ...(parsed ? {} : {raw: text.slice(0, 600), transport: reply.error?.message ?? (reply.timedOut ? 'timed out' : null)})}};
      };
      for (const target of cells) for (let rep = 1; rep <= REPS; rep++) await runCell({app, candidate: vendorCandidate, target, rep, click});
    }
    return 0;
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 1_200);
    return 2;
  } finally {
    try { shared?.close(); dedicated?.close(); } catch {}
    try { await session?.close(); } catch {}
    stopEngine();
    if (watch) { await watch.stop(); fs.writeFileSync(join(out, 'order.jsonl'), watch.lines.map(l => JSON.stringify(l)).join('\n') + '\n'); }
    if (server) { fs.writeFileSync(join(out, 'events.jsonl'), server.events.map(e => JSON.stringify(e)).join('\n') + '\n'); report.layouts = server.layouts; await server.close(); }
    report.finished = new Date().toISOString();
    write();
    process.stdout.write(render(report));
    // The answers in the log too (ci-kit keeps a passing gate's artifacts only when they upload).
    for (const r of report.rows) process.stdout.write(`noraise-answer: ${JSON.stringify({app: r.app, candidate: r.candidate, cell: r.cell, rep: r.rep, page: r.page, windows: r.windows, answer: r.answer && {...r.answer, meta: undefined}})}\n`);
    process.stdout.write(`noraise-vendor: ${JSON.stringify(report.vendor)}\n`);
    for (const f of report.fresh ?? []) process.stdout.write(`noraise-fresh-row: ${JSON.stringify(f)}\n`);
    if (report.react) process.stdout.write(`noraise-react: ${JSON.stringify(report.react)}\n`);
    for (const k of ['chromeWarm', 'electronWarm']) if (report[k]) process.stdout.write(`noraise-${k}: ${JSON.stringify(report[k])}\n`);
  }
}

const brief = a => {
  if (!a) return '?';
  if (a.mode) {  // a probe
    if (a.mode === 'axpress') return `AXPress ${a.axError ?? a.error ?? '?'} on ${a.pressed?.role ?? '?'}${a.pressedId ? `#${a.pressedId}` : ''} (walk ${(a.walk ?? []).map(w => `${w.role}${w.id ? `#${w.id}` : ''}${w.press ? '*' : ''}`).join('>') || a.pageHit?.role || '?'}; ancestor press ${a.ancestorPress ? `${a.ancestorPress.role}#${a.ancestorPress.id}` : 'none'})`;
    return `posted; arm ${a.armHit?.role ?? 'none'}${a.activationPointInside === false ? ' (AXActivationPoint outside)' : ''}; guard ${a.guard?.raises ?? '-'} raises ${a.guard?.frontRestores ?? '-'} front restores`;
  }
  if ('inputRoute' in a || 'errorName' in a) return a.ok ? `ok route ${a.inputRoute}${a.foregroundReason ? ` (${a.foregroundReason})` : ''}` : `${a.errorName ?? 'error'} ${a.code ?? ''}`.trim();
  return a.ok ? 'ok' : `error: ${String(a.error ?? '').slice(0, 80)}`;
};
export function render(report) {
  const lines = [`# #654 phase 2(b) noraise spike`, '', `- engine ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; vendor ${report.vendor?.release ?? '?'}; Chrome for Testing ${report.chrome?.version ?? '?'}; Electron ${report.electron?.electronVersion ?? '?'}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const p of report.problems ?? []) lines.push(`- ${p}`);
  lines.push('', '| app | candidate | cell | rep | md/mu/click (trusted) | other | front before → during → after | target above person (during ms) | answer |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of report.rows ?? []) {
    if (r.problem) { lines.push(`| ${r.app} | ${r.candidate} | ${r.cell} | ${r.rep} | — | — | — | — | problem: ${r.problem} |`); continue; }
    const c = r.page?.counts ?? {}, w = r.windows ?? {};
    const other = [...(r.page?.untrusted ?? []).map(t => `untrusted ${t}`), ...(r.page?.elsewhere ?? [])].join(', ') || '—';
    lines.push(`| ${r.app} | ${r.candidate} | ${r.cell} | ${r.rep} | ${c.mousedown}/${c.mouseup}/${c.click}${r.page?.once ? ' ✓' : ''} | ${other} | ${w.before?.front} → ${(w.during?.fronts ?? []).join(',')} → ${w.after?.front}${w.kept ? ' ✓' : ''} | ${w.before?.targetAbove}/${w.during?.targetAbove} (${w.during?.aboveMs})/${w.after?.targetAbove} | ${brief(r.answer)} |`);
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
