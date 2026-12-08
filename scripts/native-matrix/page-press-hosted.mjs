#!/usr/bin/env node
// The page-press cell (#654 phase 2(b)) on a GitHub-hosted macOS runner: ci-kit gate `page-press` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here. A
// plain left click into a background Chromium or Electron page that no allowlisted control carries goes by Chromium's
// own AXPress on the element its handler sits on (native/engine/Sources/Engine/PagePress.swift), with no window raised
// and the person's app kept in front; what it must not press goes to phase 1's automatic route 4.
//
// Stage: a loopback page (PAGE) with a plain link, button, div with a click listener, a div with none, a tree item and a
// list item with their own listeners, a range input and a canvas with listeners, and a React 18 app mounted with
// createRoot (div, button, link, tree item, list item, each with `onClick`, and a long list of handlers that keeps the
// root's empty strip a container of handlers). Every pointer and mouse event is beaconed with its target, isTrusted,
// clientX/Y and the target's rect, and the page takes commands by server-sent events (a navigation, a new tab, a full
// React remount, a close). Chrome for Testing and the Electron fixture (its --cua-fixture-url switch) both show it
// behind the person's TextEdit, a 2 ms sampler (./order-watch.swift) logging the front app and the window order.
//
// Phases:
//   engine   the engine in shared mode, getApp's screenshot then click([x, y]) per cell, REPS each, every cell judged:
//            exactly one trusted mousedown, mouseup and click on the target; TextEdit frontmost; the window order
//            unchanged (route-4 cells: TextEdit frontmost again after); the answer matching what the page saw, and the
//            route the cell expects (`expectFor`: the titled Electron fixture keeps today's route 3). Where AXPress
//            played its event (clientX/Y) is recorded.
//   document the coordinator's ruling 1647: `--probe page-press` presses what the engine would at a target DELAYS ms
//            after the page navigates, opens a new tab (a new window in Electron) or remounts its React tree, each
//            recorded against the page's log with the document's state after the press; a cell the engine would answer
//            success for with nothing on its target (`misreport`) fails the run.
//   fresh    Chrome relaunched, and the Electron fixture relaunched frameless, each on a new profile, observed under a
//            short deadline and clicked at once (the press within 3.5 s of the engine's enablement write: route 4,
//            `pressRouteDeclined: "fresh"`), then again after 4.5 s (AXPress); then the frameless fixture's engine cells.
//
//   node scripts/native-matrix/page-press-hosted.mjs --out <dir> [--phases engine,fresh,document]
// Writes <dir>/report.json and report.md. Exit 0 PASS, 1 FAIL, 2 when the stage failed.
import {execFileSync, spawn} from 'node:child_process';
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

const ORDER_WATCH = fileURLToPath(new URL('./order-watch.swift', import.meta.url));
const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 800, height: 600});
const ELECTRON_BOUNDS = Object.freeze({x: 60, y: 110, width: 720, height: 560});
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-search-engine-choice-screen']);
const REPS = 2;
const QUIET_MS = 1_200, SETTLE_MS = 1_200, AFTER_MS = 1_000;
// What each engine cell must answer: `allowlisted` #282's element route (no page press), `axpress` the page press,
// `route4` the automatic route 4 after the page press declined for `declined`.
export const EXPECT = Object.freeze({
  link: {route: 'allowlisted'}, button: {route: 'allowlisted'}, rbutton: {route: 'allowlisted'}, rlink: {route: 'allowlisted'},
  div: {route: 'axpress'}, ptree: {route: 'axpress'}, plist: {route: 'axpress'}, rdiv: {route: 'axpress'}, rtree: {route: 'axpress'}, rlist: {route: 'axpress'},
  plain: {route: 'route4', declined: 'noPress'}, rroot: {route: 'route4', declined: 'pressableContainer'},
  slider: {route: 'route4', declined: 'positional'}, canvas: {route: 'route4', declined: 'positional'},
  // The high review's finding 4: an image inside a plain group whose listener reads which image was clicked goes to
  // route 4 (the click posted on the image); an icon inside a tree item presses the item. `point` names the node the
  // agent's point is on, `target` the element the page's events are counted on.
  // `picked`: the image the gallery's delegated listener must read as `event.target` (the click on the image itself).
  gallery: {route: 'route4', declined: 'imageDelegated', point: 'gimg', picked: 'gimg'}, iconitem: {route: 'axpress', point: 'iicon'},
  lgallery: {route: 'route4', declined: 'imageDelegated', point: 'limg', picked: 'limg'},
});
// The Electron fixture with its title bar keeps today's path, outside the page press's scope: its AXActivationPoint lies
// in its frame, so route 3's activation click makes the window key and the click is posted and delivered (`route3`;
// the spike's cua-shared row, and run 47997483883). The frameless one (as Discord draws its own title bar) is judged
// as Chrome is.
export const expectFor = (app, target) => (app === 'electron' ? {route: 'route3', point: EXPECT[target].point, picked: EXPECT[target].picked} : EXPECT[target]);
const DOCUMENT_KINDS = Object.freeze(['nav', 'tab', 'remount']);
const DELAYS = Object.freeze([50, 100, 250, 500, 1000, 2000]);
// More samples where a document change meets the press (ruling 1647's 100 ms).
const samplesAt = delay => (delay <= 100 ? 4 : 2);
const DOCUMENT_TARGETS = Object.freeze(['rdiv', 'div']);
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
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>page press</title>
<style>html,body{margin:0;height:100%;overflow:hidden;font:16px -apple-system,sans-serif;background:#f4f4f4}
[data-t]{position:absolute;left:20px;width:300px;height:44px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;cursor:default;margin:0}
ul{margin:0;padding:0;list-style:none}
#link{top:8px;background:#e3ecff;color:#123}#button{top:60px;font-size:16px}#div{top:112px;background:#dff3e3}#plain{top:164px;background:#eee}
#ptree{top:216px;background:#f3e9dc}#plist{top:268px;background:#ece0f3}#slider{top:320px;padding:0}#canvas{top:372px;width:140px;background:#fff}
#lgallery{left:180px;top:372px;width:140px;background:#e8f0e8;justify-content:flex-start}#limg{width:32px;height:32px;margin-left:6px}
#gallery{left:80px;top:424px;width:110px;height:40px;background:#e8e8f8;justify-content:flex-start}#iconitem{left:200px;top:424px;width:120px;height:40px;background:#f3e9dc}
#gimg,#iicon{width:32px;height:32px;margin-left:6px}
#rroot{position:absolute;left:340px;top:0;width:340px;height:470px;display:block;background:#fafafa}
#rroot [data-t]{left:10px}#rdiv{top:8px;background:#dff3e3}#rbutton{top:60px;font-size:16px}#rlink{top:112px;background:#e3ecff;color:#123}
#rtree{top:164px;background:#f3e9dc}#rlist{top:216px;background:#ece0f3}
#rmany{position:absolute;left:10px;top:268px;width:300px;height:100px;overflow:hidden}</style>
</head><body>
<a id="link" data-t="link" href="#l">Link target</a>
<button id="button" data-t="button" type="button">Button target</button>
<div id="div" data-t="div">Div target</div>
<div id="plain" data-t="plain">Plain div, no handler</div>
<ul role="tree" aria-label="Plain tree"><li id="ptree" data-t="ptree" role="treeitem">Tree item</li></ul>
<ul aria-label="Plain list"><li id="plist" data-t="plist">List item</li></ul>
<input id="slider" data-t="slider" type="range" min="0" max="100" value="50" aria-label="Slider">
<canvas id="canvas" data-t="canvas" width="140" height="44"></canvas>
<ul aria-label="List gallery"><li id="lgallery" data-t="lgallery"><img id="limg" data-p="limg" alt="Thumbnail" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></li></ul>
<div id="gallery" data-t="gallery"><img id="gimg" data-p="gimg" alt="Photo" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></div>
<ul role="tree" aria-label="Icon tree"><li id="iconitem" data-t="iconitem" role="treeitem"><img id="iicon" data-p="iicon" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="> Item</li></ul>
<img id="img" data-t="img" alt="probe image" style="top:424px;width:40px;height:40px" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
<div id="rroot" data-t="rroot"></div>
<script src="/react.js"></script><script src="/react-dom.js"></script>
<script>
const params = new URLSearchParams(location.search);
const app = params.get('app') || '?';
const gen = Number(params.get('gen') || 0);
let mount = 0;
const send = (path, body) => navigator.sendBeacon(path, JSON.stringify({app, gen: gen + '.' + mount, ...body}));
const rectOf = el => { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, width: r.width, height: r.height}; };
for (const type of 'pointerdown pointerup mousedown mouseup click'.split(' ')) document.addEventListener(type, e => {
  const el = e.target && e.target.closest ? e.target.closest('[data-t]') : null;
  send('/event', {type, target: el ? el.dataset.t : 'none', isTrusted: e.isTrusted, button: e.button, detail: e.detail, clientX: e.clientX, clientY: e.clientY,
    rect: el ? rectOf(el) : null, at: Date.now()});
  if (type === 'click' && el && el.tagName === 'A') e.preventDefault();
}, true);
for (const id of ['div', 'ptree', 'plist', 'slider', 'canvas', 'iconitem']) document.getElementById(id).addEventListener('click', () => {});
// Galleries' delegated listeners, which read which image was clicked; the image is beaconed (\`picked\`).
for (const id of ['gallery', 'lgallery']) document.getElementById(id).addEventListener('click', e => send('/event', {type: 'picked', target: (e.target && e.target.id) || 'none', isTrusted: e.isTrusted, at: Date.now()}));
const e = window.React && React.createElement, noop = () => {};
const many = Array.from({length: 600}, (_, i) => i);
const App = () => (React.useEffect(() => { send('/event', {type: 'mounted', target: String(mount), isTrusted: true, at: Date.now()}); }, []), e(React.Fragment, null,
  e('div', {id: 'rdiv', 'data-t': 'rdiv', onClick: noop}, 'React div'),
  e('button', {id: 'rbutton', 'data-t': 'rbutton', type: 'button', onClick: noop}, 'React button'),
  e('a', {id: 'rlink', 'data-t': 'rlink', href: '#r', onClick: ev => ev.preventDefault()}, 'React link'),
  e('ul', {role: 'tree', 'aria-label': 'React tree'}, e('li', {id: 'rtree', 'data-t': 'rtree', role: 'treeitem', onClick: noop}, 'React tree item')),
  e('ul', {'aria-label': 'React list'}, e('li', {id: 'rlist', 'data-t': 'rlist', onClick: noop}, 'React list item')),
  e('ul', {id: 'rmany', 'aria-label': 'Many'}, many.map(i => e('li', {key: i, onClick: noop}, 'Row ' + i + ' of mount ' + mount)))));
const root = window.ReactDOM && ReactDOM.createRoot(document.getElementById('rroot'));
const render = () => root && root.render(e('div', {key: mount}, e(App)));
render();
const layout = () => {
  const rects = {};
  for (const el of document.querySelectorAll('[data-t], [data-p]')) rects[el.dataset.t || el.dataset.p] = rectOf(el);
  send('/layout', {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, rects, at: Date.now()});
};
const commands = new EventSource('/commands?app=' + encodeURIComponent(app));
commands.onmessage = m => {
  const next = '/?app=' + encodeURIComponent(app) + '&gen=' + (gen + 1);
  send('/event', {type: 'command', target: m.data, isTrusted: true, at: Date.now()});
  if (m.data === 'nav') location.href = next;
  else if (m.data === 'tab') window.open(next + '&tab=1', '_blank');
  else if (m.data === 'remount') { mount += 1; render(); }
  else if (m.data === 'close') window.close();
};
addEventListener('load', () => setTimeout(() => {
  layout();
  send('/event', {type: 'load', target: 'none', isTrusted: true, at: Date.now(), react: window.React ? React.version : null});
}, 300));
addEventListener('resize', layout);
setInterval(layout, 3000);
</script></body></html>
`;

// The loopback server: the page, React's UMD builds, the beacons, and the command streams (one per live document, the
// latest an app opened taking the app's commands; GET /trigger?app=&cmd= sends one and answers once it is written).
async function pageServer() {
  const events = [], layouts = {}, streams = {};
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && (url.pathname === '/react.js' || url.pathname === '/react-dom.js')) {
      const dir = process.env.PAGE_PRESS_REACT;
      const file = dir && join(dir, url.pathname === '/react.js' ? 'react/umd/react.production.min.js' : 'react-dom/umd/react-dom.production.min.js');
      if (file && fs.existsSync(file)) { response.writeHead(200, {'content-type': 'text/javascript'}); response.end(fs.readFileSync(file)); }
      else { response.writeHead(404); response.end(); }
      return;
    }
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(PAGE);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/commands') {
      const app = url.searchParams.get('app');
      response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive'});
      response.write(': open\n\n');
      (streams[app] ??= []).push(response);
      request.on('close', () => { streams[app] = (streams[app] ?? []).filter(r => r !== response); });
      return;
    }
    if (request.method === 'GET' && url.pathname === '/trigger') {
      const live = streams[url.searchParams.get('app')] ?? [];
      const to = live.at(-1);
      if (!to) { response.writeHead(409); response.end(); return; }
      to.write(`data: ${url.searchParams.get('cmd')}\n\n`, () => { response.writeHead(200); response.end(); });
      return;
    }
    if (request.method === 'POST' && (url.pathname === '/event' || url.pathname === '/layout')) {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 16_384) body += chunk; });
      request.on('end', () => {
        try {
          const e = JSON.parse(body);
          if (url.pathname === '/event') events.push({...e, receivedAt: Date.now()});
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
  const base = `http://127.0.0.1:${server.address().port}/`;
  return {url: base, events, layouts, streams, trigger: (app, cmd) => `${base}trigger?app=${encodeURIComponent(app)}&cmd=${cmd}`,
    close: () => new Promise(resolve => { for (const list of Object.values(streams)) for (const r of list) r.end(); server.close(resolve); server.closeAllConnections(); })};
}

// The agent's point on a target in global points from the page's latest layout, off its centre (a fifth of the way in,
// a third down) so the page's clientX/Y tells the agent's point from Chromium's own; the React root's in its empty
// strip. And a global point in the page's client space.
export function targetPoint(layout, target) {
  const r = layout?.rects?.[target];
  if (!r) return null;
  const at = target === 'rroot' ? {x: r.x + r.width / 2, y: r.y + r.height - 30} : {x: r.x + r.width / 5, y: r.y + r.height / 3};
  return {x: Math.round(layout.screenX + (layout.outerWidth - layout.innerWidth) / 2 + at.x), y: Math.round(layout.screenY + (layout.outerHeight - layout.innerHeight) + at.y)};
}
export const clientPoint = (layout, point) => ({x: point.x - layout.screenX - (layout.outerWidth - layout.innerWidth) / 2, y: point.y - layout.screenY - (layout.outerHeight - layout.innerHeight)});

// The order sampler's lines.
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
const frontOf = row => (row.cps > 0 ? row.cps : row.front);
const above = (row, target, person) => {
  const i = row.order.findIndex(e => e.startsWith(`${target}:`)), j = row.order.findIndex(e => e.startsWith(`${person}:`));
  return i >= 0 && (j < 0 || i < j);
};
// What the sampler saw from a click's start to a second after its end: the fronts, whether the target's window was
// above the person's at any point, and the state after. `kept`: the person's app front throughout and the order unchanged.
export function windowReadings(lines, {start, end, target, person}) {
  const stateAt = t => { let s = null; for (const l of lines) { if (l.t <= t) s = l; else break; } return s; };
  const before = stateAt(start - 1), last = stateAt(end + AFTER_MS);
  const changes = lines.filter(l => l.t >= start && l.t <= end + AFTER_MS);
  const seq = [before, ...changes].filter(Boolean);
  const fronts = [...new Set(seq.map(frontOf))];
  const orderMoved = seq.some(s => above(s, target, person)) || new Set(seq.map(s => s.order.join(','))).size > 1;
  return {fronts, orderMoved, frontAfter: last ? frontOf(last) : null, kept: fronts.every(f => f === person) && !orderMoved && last && frontOf(last) === person};
}

// The page's events of one click on one app between `from` and `to`.
export function countEvents(events, {app, from, to, target}) {
  const mine = events.filter(e => e.app === app && !['load', 'command', 'picked', 'mounted'].includes(e.type) && e.at >= from && e.at <= to);
  const counts = {};
  for (const type of 'pointerdown pointerup mousedown mouseup click'.split(' ')) counts[type] = mine.filter(e => e.type === type && e.target === target && e.isTrusted).length;
  const untrusted = mine.filter(e => e.target === target && !e.isTrusted).map(e => e.type);
  const elsewhere = mine.filter(e => e.target !== target).map(e => `${e.type}@${e.target}`);
  const click = mine.find(e => e.type === 'click' && e.target === target) ?? null;
  return {counts, untrusted, elsewhere, once: counts.mousedown === 1 && counts.mouseup === 1 && counts.click === 1 && !untrusted.length && !elsewhere.length,
    none: mine.length === 0, clicks: mine.filter(e => e.type === 'click').map(e => ({target: e.target, gen: e.gen})), click};
}

// One engine cell's verdict from its answer, the page and the windows.
export function judgeCell({expect, answer, page, windows, person, picked = []}) {
  const m = answer.meta ?? {};
  const problems = [];
  // A gallery's listener must have read the image itself as the click's target.
  if (expect.picked && !(picked.length === 1 && picked[0] === expect.picked)) problems.push(`picked ${JSON.stringify(picked)}, expected ${expect.picked}`);
  if (!answer.ok) problems.push(`answered ${answer.errorName ?? 'an error'}`);
  if (!page.once) problems.push(`page ${JSON.stringify(page.counts)}${page.elsewhere.length ? ` elsewhere ${page.elsewhere.join(',')}` : ''}`);
  if (expect.route === 'route3') {
    if (m.inputRoute !== 3 || m.pressRoute || m.elementClick) problems.push(`route ${m.inputRoute} pressRoute ${m.pressRoute ?? '-'} elementClick ${m.elementClick?.reason ?? '-'}`);
    if (windows.frontAfter !== person) problems.push(`front after ${windows.frontAfter}`);
  } else if (expect.route === 'axpress' || expect.route === 'allowlisted') {
    if (!windows.kept) problems.push(`windows fronts ${windows.fronts.join(',')} moved ${windows.orderMoved}`);
    if (expect.route === 'axpress' && m.pressRoute !== 'axpress') problems.push(`pressRoute ${m.pressRoute ?? 'none'} (declined ${m.pressRouteDeclined ?? '-'})`);
    if (expect.route === 'allowlisted' && (m.pressRoute || m.elementClick?.reason !== 'webArea')) problems.push(`route ${m.inputRoute} reason ${m.elementClick?.reason ?? '-'} pressRoute ${m.pressRoute ?? '-'}`);
  } else {
    if (m.inputRoute !== 4 || m.foregroundReason !== 'autoForeground') problems.push(`route ${m.inputRoute} reason ${m.foregroundReason ?? '-'}`);
    if (m.pressRouteDeclined !== expect.declined) problems.push(`declined ${m.pressRouteDeclined ?? 'none'}, expected ${expect.declined}`);
    if (windows.frontAfter !== person) problems.push(`front after ${windows.frontAfter}`);
  }
  return {pass: problems.length === 0, problems};
}

const FRESH_TRIES = 3;

// A fresh trial whose first decision came within 3.5 s of the write: the first click by route 4 (`fresh`), delivered
// once, the person's app front after; the second by AXPress, delivered once, nothing moved. -> [problem].
export function judgeFresh(t, person) {
  const problems = [], f = t.first.answer, s = t.second?.answer ?? {};
  if (f.pressRouteDeclined !== 'fresh' || f.inputRoute !== 4 || !f.ok) problems.push(`first: ${JSON.stringify(f)}`);
  if (!t.first.page.once) problems.push(`first page ${JSON.stringify(t.first.page.counts)}`);
  if (t.first.windows.frontAfter !== person) problems.push('first: the person\'s app not front after');
  if (s.pressRoute !== 'axpress' || !s.ok) problems.push(`second: ${JSON.stringify(s)}`);
  if (!t.second?.page.once) problems.push(`second page ${JSON.stringify(t.second?.page.counts ?? null)}`);
  if (!t.second?.windows.kept) problems.push(`second windows ${JSON.stringify(t.second?.windows ?? null)}`);
  return problems;
}

// The document phase's planned trials for `apps` apps.
export const plannedDocumentTrials = apps => apps * DOCUMENT_KINDS.length * DELAYS.reduce((n, d) => n + samplesAt(d), 0);

// Each requested phase judged on its own evidence. engine: cells ran and every one passed. fresh: one judged row per app
// and each passed. document: every planned trial completed with evidence (a press, or a decline with its reason; a
// failed trigger, a probe error or a broken cleanup is missing evidence), each app and kind pressed at least once, and
// no trial the engine would answer success for with nothing on its target (ruling 1647). -> {phase: {pass, why}}.
export function phaseVerdicts(report, phases, {documentTrials}) {
  const out = {};
  if (phases.includes('engine')) {
    const failed = report.rows.filter(r => !r.pass);
    out.engine = {pass: report.rows.length > 0 && failed.length === 0, why: report.rows.length ? `${failed.length} of ${report.rows.length} cells failed` : 'no cells ran'};
  }
  if (phases.includes('fresh')) {
    const failed = report.fresh.filter(r => !r.pass);
    out.fresh = {pass: report.fresh.length >= 2 && failed.length === 0, why: `${report.fresh.length} apps, ${failed.length} failed`};
  }
  if (phases.includes('document')) {
    const rows = report.documents, missing = rows.filter(r => r.evidence !== 'pressed' && r.evidence !== 'declined');
    const unpressed = [...new Set(rows.map(r => `${r.app} ${r.kind}`))].filter(k => !rows.some(r => `${r.app} ${r.kind}` === k && r.evidence === 'pressed'));
    const misreports = rows.filter(r => r.misreport);
    const problems = [...(rows.length !== documentTrials ? [`${rows.length} of ${documentTrials} trials ran`] : []), ...(missing.length ? [`${missing.length} without evidence`] : []),
      ...(unpressed.length ? [`never pressed: ${unpressed.join(', ')}`] : []), ...(misreports.length ? [`${misreports.length} misreported`] : [])];
    out.document = {pass: problems.length === 0, why: problems.join('; ') || `${rows.length} trials, ${rows.filter(r => r.evidence === 'pressed').length} pressed`};
  }
  return out;
}

// The phases a run asks for: every name known, none empty, none twice. -> [phase], or throws.
export const PHASES = Object.freeze(['engine', 'fresh', 'document']);
export function parsePhases(value) {
  const phases = (value ?? PHASES.join(',')).split(',');
  const bad = phases.filter((p, i) => !PHASES.includes(p) || phases.indexOf(p) !== i);
  if (!phases.length || bad.length) throw new Error(`--phases takes ${PHASES.join(', ')}, each once; not ${JSON.stringify(bad.length ? bad : value)}`);
  return phases;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, phases: {type: 'string'}}});
  if (!values.out) { console.error('usage: page-press-hosted.mjs --out <dir> [--phases engine,fresh,document]'); return 2; }
  let phases;
  try { phases = parsePhases(values.phases); } catch (error) { console.error(error.message); return 2; }
  assertGithubHosted(process.env, process.platform, 'the page-press cell');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'page-press');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'page-press', issue: 654, phase: '2b', phases, started: new Date().toISOString(), rows: [], fresh: [], documents: [], describe: {}, problems: []};
  const write = () => {
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
  };
  let server = null, watch = null, client = null;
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
    const launch = (kind, label, frameless = false) => {
      const dir = join(scratch, `profile-${label}`);
      const url = `${server.url}?app=${label}`;
      if (kind === 'chrome') {
        fs.mkdirSync(join(dir, 'Default'), {recursive: true, mode: 0o700});
        fs.writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
        const args = chromeArgs({userDataDir: dir, url, placement: CHROME_FRAME, popups: true});
        args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
        execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
      } else {
        fs.mkdirSync(dir, {recursive: true, mode: 0o700});
        execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${dir}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
          `--cua-fixture-url=${url}`, ...(frameless ? ['--cua-fixture-frameless'] : [])], {stdio: 'ignore', timeout: 30_000});
      }
    };
    const bundleOf = kind => (kind === 'chrome' ? CHROME_FOR_TESTING_BUNDLE_ID : FIXTURE_BUNDLE_ID);
    const pathOf = kind => (kind === 'chrome' ? placed.appPath : built.appPath);
    const loaded = (label, after = 0) => server.events.some(e => e.app === label && e.type === 'load' && e.receivedAt >= after) && server.layouts[label];
    // One instance of an app at a time: the engine binds an app by its path. `frameless`: the Electron fixture with no
    // title bar, judged as Chrome is (`expectFor`).
    const start = async (kind, label, frameless = false) => {
      const before = new Set(runningApps(bundleOf(kind)).map(a => a.pid));
      launch(kind, label, frameless);
      await waitFor(() => loaded(label), `the page did not load in ${kind}`, 180_000);
      const pid = await waitFor(() => runningApps(bundleOf(kind)).map(a => a.pid).find(p => !before.has(p)), `${kind} did not register`);
      return {id: frameless ? 'frameless' : kind, label, path: pathOf(kind), pid};
    };
    const end = async pid => {
      try { process.kill(pid, 'SIGTERM'); } catch {}
      for (let i = 0; i < 40; i++) { try { process.kill(pid, 0); } catch { return; } await sleep(250); }
      try { process.kill(pid, 'SIGKILL'); } catch {}
    };
    const apps = [await start('chrome', 'chrome'), await start('electron', 'electron')];
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const person = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(2_000);
    report.pids = {person, ...Object.fromEntries(apps.map(a => [a.id, a.pid]))};
    const watcher = join(scratch, 'order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    // Every pid the run may start is watched: the sampler lists only the named ones, so it is restarted with the fresh ones.
    let watchedPids = [person, ...apps.map(a => a.pid)];
    watch = sampler(watcher, watchedPids);
    const rewatch = async pids => { const old = watch; watchedPids = pids; watch = sampler(watcher, pids); await sleep(300); const lines = old.lines; await old.stop(); report.orderLines = (report.orderLines ?? 0) + lines.length; };
    await sleep(500);
    const activate = path => execFileSync('/usr/bin/open', ['-a', path], {stdio: 'ignore', timeout: 15_000});
    const latest = () => watch.lines.at(-1);
    const personInFront = () => { const l = latest(); return l && frontOf(l) === person; };
    const repair = async app => {
      const l = latest();
      if (l && frontOf(l) === person && !above(l, app.pid, person)) return false;
      activate('TextEdit');
      await waitFor(personInFront, 'TextEdit did not come back to the front', 10_000);
      await sleep(800);
      return true;
    };

    stopEngine();
    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    client = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath});
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    // `observeDeadlineMs`: the observation's deadline, which a fresh app's readiness wait (#366, 2.5 s after the write)
    // cannot fit, so it reads at once and the click comes within the press's 3.5 s.
    const engineClick = async (app, point, observeDeadlineMs = null) => {
      let shot;
      if (observeDeadlineMs) {
        const {result} = await client.execute('get_app_state', {app: app.path, includeScreenshot: true, outputDirectory: screenshots}, {deadlineMs: observeDeadlineMs});
        shot = result;
      } else shot = await getState(client, app.path, screenshots);
      const win = shot?.window?.frame, image = shot?.screenshot;
      if (!win || !image) return {start: Date.now(), end: Date.now(), answer: {ok: false, errorName: 'noObservation'}};
      const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
      const t0 = Date.now();
      let answer;
      try {
        const {result, engineMs} = await client.execute('click', {app: app.path, x, y}, {lineage: shot.lineage});
        answer = {ok: true, meta: result?.meta ?? {}, engineMs: engineMs ?? null};
      } catch (error) {
        answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300), meta: error?.meta ?? {}};
      }
      return {start: t0, end: Date.now(), answer};
    };
    const probe = async (app, point, extra) => {
      const dir = fs.mkdtempSync(join(scratch, 'probe-'));
      const file = join(dir, 'out.json');
      execFileSync('/usr/bin/open', ['-n', '-g', '--stdout', file, '--stderr', join(dir, 'err.txt'), '-a', bundle, '--args', '--probe', 'page-press', '--pid', String(app.pid),
        '--x', String(point.x), '--y', String(point.y), ...extra], {stdio: 'ignore', timeout: 15_000});
      return waitFor(() => {
        try { const last = fs.readFileSync(file, 'utf8').trim().split('\n').at(-1); const parsed = last ? JSON.parse(last) : null; return parsed && 'exitStatus' in parsed ? parsed : null; } catch { return null; }
      }, 'the probe printed no answer', 30_000);
    };
    const brief = m => ({inputRoute: m.inputRoute ?? null, pressRoute: m.pressRoute ?? null, pressRouteDeclined: m.pressRouteDeclined ?? null,
      pressSinceEnablementMs: m.pressSinceEnablementMs ?? null, foregroundReason: m.foregroundReason ?? null, elementClick: m.elementClick ?? null,
      stalePoint: m.stalePoint?.reason ?? null});

    // The enablement, outside every judged cell: one observation of each app, then past the 3.5 s settle.
    for (const app of apps) await getState(client, app.path, screenshots);
    await sleep(4_500);
    // What a canvas and an image are, as the press reads them (the canvas rule's evidence).
    for (const app of apps) for (const t of ['canvas', 'img', 'rdiv']) {
      const p = targetPoint(server.layouts[app.label], t);
      if (p) report.describe[`${app.id}:${t}`] = await probe(app, p, ['--press', 'off', '--describe', 'on']);
    }
    write();

    const engineCells = async app => {
      for (const target of Object.keys(EXPECT)) for (let rep = 1; rep <= REPS; rep++) {
        const expect = expectFor(app.id, target);
        const row = {phase: 'engine', app: app.id, cell: target, rep, expect};
        try {
          row.repaired = await repair(app);
          const layout = server.layouts[app.label];
          const point = targetPoint(layout, expect.point ?? target);
          if (!point) throw new Error(`no layout for ${app.id}`);
          row.point = point;
          await sleep(QUIET_MS);
          const done = await engineClick(app, point);
          await sleep(SETTLE_MS);
          row.answer = {ok: done.answer.ok, errorName: done.answer.errorName ?? null, ...brief(done.answer.meta)};
          // The click's time: the client's request to its answer, and the engine's own (its receipt to its answer).
          row.timing = {wallMs: done.end - done.start, engineMs: done.answer.engineMs ?? null};
          row.page = countEvents(server.events, {app: app.label, from: done.start - 50, to: done.end + SETTLE_MS, target});
          await sleep(AFTER_MS - SETTLE_MS + 300);
          row.windows = windowReadings(watch.lines, {start: done.start, end: done.end, target: app.pid, person});
          const click = row.page.click;
          if (click) {
            const agent = clientPoint(layout, point);
            const r = click.rect;
            row.clientPoint = {clientX: click.clientX, clientY: click.clientY, agentX: Math.round(agent.x), agentY: Math.round(agent.y),
              centreX: r ? Math.round(r.x + r.width / 2) : null, centreY: r ? Math.round(r.y + r.height / 2) : null};
          }
          row.picked = server.events.filter(e => e.app === app.label && e.type === 'picked' && e.at >= done.start - 50 && e.at <= done.end + SETTLE_MS).map(e => e.target);
          Object.assign(row, judgeCell({expect, answer: done.answer, page: row.page, windows: row.windows, person, picked: row.picked}));
        } catch (error) {
          row.pass = false;
          row.problems = [`problem: ${String(error.message).slice(0, 300)}`];
        }
        report.rows.push(row);
        process.stderr.write(`page-press: ${row.app} ${row.cell} #${row.rep}: ${row.pass ? 'PASS' : `FAIL ${row.problems.join('; ')}`} ${JSON.stringify(row.answer ?? {})}\n`);
        write();
      }
    };
    if (phases.includes('engine')) for (const app of apps) await engineCells(app);

    if (phases.includes('document')) {
      // The coordinator's ruling 1647: a press DELAYS ms after a page's own new document or subtree, both apps.
      for (const app of apps) for (const kind of DOCUMENT_KINDS) for (const delay of DELAYS) for (let k = 0; k < samplesAt(delay); k++) {
        const target = DOCUMENT_TARGETS[k % DOCUMENT_TARGETS.length];
        const row = {phase: 'document', app: app.id, kind, delay, target};
        try {
          await repair(app);
          // An observation keeps the engine's enablement from its grace release (5 min after the app's last activity),
          // which would leave nothing advertising AXPress (run 47997483883's last Electron cells).
          await getState(client, app.path, screenshots);
          const point = targetPoint(server.layouts[app.label], target);
          await sleep(800);
          const since = Date.now();
          const a = await probe(app, point, ['--trigger', server.trigger(app.label, kind), '--delay', String(delay)]);
          await sleep(1_500);
          const from = (a.triggeredAt ?? since) - 50;
          row.answer = {status: a.triggerStatus ?? null, hitMs: a.hitMsAfterTrigger ?? null, pressMs: a.pressMsAfterTrigger ?? null, walk: (a.walk ?? []).join('>'),
            declined: a.declined ?? null, target: a.target ?? null, axError: a.axError ?? null, webArea: a.webArea ?? null, error: a.error ?? null,
            documentHeld: a.documentHeld ?? null, documentChangedMs: (a.documentAfter ?? []).find(d => d.element == null || d.role !== 'AXWebArea' || d.loaded !== true || d.busy === true)?.ms ?? null};
          const clicks = server.events.filter(e => e.app === app.label && e.type === 'click' && e.at >= from && e.at <= Date.now());
          row.clicks = clicks.map(e => ({target: e.target, gen: e.gen, trusted: e.isTrusted}));
          row.pressed = a.axError !== undefined;
          row.falseSuccess = a.axError === 0 && clicks.length === 0;
          // What the engine answers for it: success only when its watch saw the document hold.
          row.engineAnswer = a.axError === undefined ? 'declined' : a.axError !== 0 ? 'actionFailed' : a.documentHeld === false ? 'clickUnconfirmed' : 'success';
          // probe/654-short-watch: the same press under a 100 ms watch, and whether the page saw it on its target.
          row.engineAnswer100 = a.axError === undefined ? 'declined' : a.axError !== 0 ? 'actionFailed' : a.documentHeld100 === false ? 'clickUnconfirmed' : 'success';
          row.delivered = clicks.some(c => c.target === target);
          row.watchSamples = a.watchSamples ?? null;
          row.misreport = row.engineAnswer === 'success' && (clicks.length === 0 || !clicks.some(c => c.target === target));
          row.wrongTarget = a.axError === 0 && clicks.length > 0 && !clicks.some(c => c.target === target);
          // A trial counts only when its trigger was answered and the probe gave a decision: a press, or a decline with
          // its reason. Anything else is missing evidence, never a decline.
          // The transition itself, seen by the page after the press: a new tab's document loaded, a remount committed
          // (its new App's effect); a navigation's load is awaited below. An answered trigger alone is no evidence.
          row.transition = kind === 'nav' || server.events.some(e => e.app === app.label && e.receivedAt >= since && e.type === (kind === 'tab' ? 'load' : 'mounted'));
          row.evidence = a.triggerStatus !== 200 || a.error || !row.transition ? 'missing' : row.pressed ? 'pressed' : a.declined ? 'declined' : 'missing';
          // Back to one document of the app, loaded.
          if (kind === 'tab') {
            await sleep(500);
            await fetch(server.trigger(app.label, 'close')).catch(() => {});
            await waitFor(() => (server.streams[app.label] ?? []).length <= 1, 'the new tab did not close', 10_000);
          }
          if (kind === 'nav') await waitFor(() => loaded(app.label, since), 'the navigated page did not load', 15_000);
          await sleep(1_200);
        } catch (error) {
          row.problem = String(error.message).slice(0, 300);
          row.evidence = 'missing';
        }
        report.documents.push(row);
        process.stderr.write(`page-press-document: ${JSON.stringify(row)}\n`);
        write();
      }
    }

    if (phases.includes('fresh')) {
      // Each app relaunched on a new profile: clicked at once after an observation under a short deadline, then after
      // the settle. The first decision must come within 3.5 s of the write to judge the rule: a missing measurement fails,
      // a late one is inconclusive and the trial runs again on another fresh process, up to FRESH_TRIES.
      for (const old of [...apps]) {
        const row = {phase: 'fresh', app: old.id, tries: []};
        let current = old;
        try {
          for (let n = 1; n <= FRESH_TRIES && row.pass === undefined; n++) {
            await end(current.pid);
            const app = await start(old.id === 'chrome' ? 'chrome' : 'electron', `${old.id === 'chrome' ? 'chrome' : 'frameless'}-fresh${n}`, old.id !== 'chrome');
            current = app;
            await rewatch([person, ...apps.filter(a => a !== old).map(a => a.pid), app.pid]);
            await sleep(1_500);
            if (!personInFront()) { activate('TextEdit'); await waitFor(personInFront, 'TextEdit did not come back', 10_000); await sleep(800); }
            const point = targetPoint(server.layouts[app.label], 'rdiv');
            const observed = Date.now();
            const first = await engineClick(app, point, 1_500);
            await sleep(SETTLE_MS);
            const t = {first: {sinceObservationMs: first.start - observed, answer: {ok: first.answer.ok, errorName: first.answer.errorName ?? null, ...brief(first.answer.meta)},
              page: countEvents(server.events, {app: app.label, from: first.start - 50, to: first.end + SETTLE_MS, target: 'rdiv'})}};
            await sleep(AFTER_MS);
            t.first.windows = windowReadings(watch.lines, {start: first.start, end: first.end, target: app.pid, person});
            row.tries.push(t);
            const f = t.first.answer;
            if (f.pressSinceEnablementMs === null) { row.pass = false; row.problems = [`try ${n}: the first answer carries no pressSinceEnablementMs: ${JSON.stringify(f)}`]; break; }
            if (f.pressSinceEnablementMs >= 3_500) { t.inconclusive = `the first decision came ${f.pressSinceEnablementMs} ms after the write`; continue; }
            await repair(app);
            await sleep(Math.max(0, observed + 4_500 - Date.now()));
            const second = await engineClick(app, point);
            await sleep(SETTLE_MS);
            t.second = {answer: {ok: second.answer.ok, errorName: second.answer.errorName ?? null, ...brief(second.answer.meta)},
              page: countEvents(server.events, {app: app.label, from: second.start - 50, to: second.end + SETTLE_MS, target: 'rdiv'})};
            await sleep(AFTER_MS);
            t.second.windows = windowReadings(watch.lines, {start: second.start, end: second.end, target: app.pid, person});
            row.problems = judgeFresh(t, person);
            row.pass = row.problems.length === 0;
          }
          if (row.pass === undefined) { row.pass = false; row.problems = [`inconclusive on all ${FRESH_TRIES} fresh processes: every first decision came 3.5 s or more after the write`]; }
          apps[apps.indexOf(old)] = current;
        } catch (error) {
          row.pass = false;
          row.problems = [`problem: ${String(error.message).slice(0, 300)}`];
          apps[apps.indexOf(old)] = current;
        }
        report.fresh.push(row);
        process.stderr.write(`page-press-fresh: ${JSON.stringify(row)}\n`);
        write();
      }
      // The frameless Electron fixture's cells, judged as Chrome's, once its page has settled.
      const frameless = apps.find(a => a.id === 'frameless');
      if (frameless && phases.includes('engine')) {
        await sleep(4_000);
        await engineCells(frameless);
      }
    }
    report.verdicts = phaseVerdicts(report, phases, {documentTrials: plannedDocumentTrials(apps.length)});
    report.result = Object.values(report.verdicts).every(v => v.pass) ? 'PASS' : 'FAIL';
    return report.result === 'PASS' ? 0 : 1;
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 1_200);
    report.result = 'SETUP FAILED';
    return 2;
  } finally {
    try { client?.close(); } catch {}
    stopEngine();
    if (watch) await watch.stop();
    if (server) { fs.writeFileSync(join(out, 'events.jsonl'), server.events.map(e => JSON.stringify(e)).join('\n') + '\n'); report.layouts = server.layouts; await server.close(); }
    report.finished = new Date().toISOString();
    write();
    process.stdout.write(render(report));
    // The rows in the log too (ci-kit keeps a passing gate's artifacts only when they upload).
    for (const r of report.rows) process.stdout.write(`page-press-row: ${JSON.stringify(r)}\n`);
    for (const r of report.fresh) process.stdout.write(`page-press-fresh-row: ${JSON.stringify(r)}\n`);
    for (const r of report.documents) process.stdout.write(`page-press-document-row: ${JSON.stringify(r)}\n`);
    process.stdout.write(`page-press-describe: ${JSON.stringify(report.describe)}\n`);
  }
}

export function render(report) {
  const lines = [`# page-press (#654 phase 2(b)): ${report.result ?? '?'}`, '', ...Object.entries(report.verdicts ?? {}).map(([k, v]) => `- ${k}: ${v.pass ? 'PASS' : 'FAIL'} (${v.why})`),
    `- engine ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; Chrome for Testing ${report.chrome?.version ?? '?'}; Electron ${report.electron?.electronVersion ?? '?'}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  lines.push('', '| app | cell | rep | expect | answer | md/mu/click | windows | clientX/Y (agent; centre) | verdict |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of report.rows ?? []) {
    const a = r.answer ?? {}, c = r.page?.counts ?? {}, w = r.windows ?? {}, p = r.clientPoint;
    lines.push(`| ${r.app} | ${r.cell} | ${r.rep} | ${r.expect.route}${r.expect.declined ? ` (${r.expect.declined})` : ''} | ${a.ok ? 'ok' : a.errorName} route ${a.inputRoute} ${a.pressRoute ?? ''}${a.pressRouteDeclined ? ` declined ${a.pressRouteDeclined}` : ''}${a.foregroundReason ? ` ${a.foregroundReason}` : ''} | ${c.mousedown}/${c.mouseup}/${c.click} | ${w.kept ? 'kept' : `fronts ${(w.fronts ?? []).join(',')} moved ${w.orderMoved}`} | ${p ? `${p.clientX},${p.clientY} (${p.agentX},${p.agentY}; ${p.centreX},${p.centreY})` : '—'} | ${r.pass ? 'PASS' : `FAIL ${(r.problems ?? []).join('; ')}`} |`);
  }
  if (report.fresh?.length) {
    lines.push('', '## fresh');
    for (const f of report.fresh) {
      const t = f.tries?.at(-1);
      lines.push(`- ${f.app}: ${f.pass ? 'PASS' : `FAIL ${(f.problems ?? []).join('; ')}`}; tries ${f.tries?.length ?? 0}; first ${JSON.stringify(t?.first?.answer ?? null)}; second ${JSON.stringify(t?.second?.answer ?? null)}`);
    }
  }
  if (report.documents?.length) {
    lines.push('', '## document (ruling 1647, measured)', '', '| app | kind | delay | target | hit ms | walk | declined | pressed | axError | clicks | false success | engine answer |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const d of report.documents) {
      const a = d.answer ?? {};
      lines.push(`| ${d.app} | ${d.kind} | ${d.delay} | ${d.target} | ${a.hitMs ?? '—'} | ${a.walk ?? '—'} | ${a.declined ?? '—'} | ${a.target ? `${a.target.role}#${a.target.id}` : '—'} | ${a.axError ?? '—'} | ${(d.clicks ?? []).map(c => `${c.target}@${c.gen}`).join(',') || '—'} | ${d.falseSuccess ? 'YES' : d.problem ? `problem: ${d.problem}` : 'no'} | ${d.engineAnswer ?? '—'}${d.misreport ? ' MISREPORT' : ''} |`);
    }
    const pressed = report.documents.filter(d => d.pressed), fs_ = report.documents.filter(d => d.falseSuccess);
    lines.push('', `- presses ${pressed.length}, false successes ${fs_.length}, misreports the engine would answer ${report.documents.filter(d => d.misreport).length}`);
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
