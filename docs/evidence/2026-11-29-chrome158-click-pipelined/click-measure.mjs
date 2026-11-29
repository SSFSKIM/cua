#!/usr/bin/env node
// #620: a click in a tab cua's browser service drives while the person is not looking at it, timed through the
// product's own command path, with the browser service of the tree named by --tree.
//   node click-measure.mjs --tree <cua checkout> --socket <host socket> --out <samples.jsonl> --label <label> [--clicks 20]
// It is the browser service, not a stand-in for it: a BrowserSession (src/browser-service/session.mjs) over the host's
// backend socket, a tab the host creates (the product's default: inactive, in the person's window), attached by the
// service's controller (focus emulation and its attach handlers), and each click is the cua_click command
// (src/browser-service/input.mjs INPUT_HANDLERS.cua_click) with the product's budget. Run it once with origin/main's
// tree and once with the fix's: only input.mjs differs between them.
// Per click: its wall time and its Input events' time; whether the page counted it; the page's own record of the pointer events it saw, in order.
// Before the first click and after the last: how many animation frames the page got in 2 s (120 when nothing is
// throttled; Linux sends a tab that is in no window's picture one a second once it has stopped being drawn).
import {appendFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), SOCKET = need('socket'), OUT = need('out'), LABEL = need('label');
const CLICKS = Number(args.clicks ?? 20);
const GAPS = [0, 250, 1000, 3000];
const from = path => import(pathToFileURL(join(TREE, path)).href);
const {BackendApi, connect} = await from('src/browser-service/backend.mjs');
const {BrowserSession} = await from('src/browser-service/session.mjs');
const {INPUT_HANDLERS} = await from('src/browser-service/input.mjs');
const {nativePipeConnect} = await from('test/fixtures/native-pipe.mjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const round3 = ms => Math.round(ms * 1000) / 1000;
const record = row => appendFileSync(OUT, JSON.stringify({label: LABEL, at: new Date().toISOString(), ...row}) + '\n');
const step = what => process.stderr.write(`${new Date().toISOString()} ${LABEL}: ${what}\n`);

// --- the fixture: a button that counts its clicks, and a log of the pointer events the page saw
const PAGE = `<!doctype html><meta charset="utf-8"><title>cua620</title>
<body style="margin:0;font:16px sans-serif">
<button id="go" style="position:absolute;left:40px;top:40px;width:200px;height:80px">go</button>
<script>
window.__clicks = 0; window.__events = [];
const go = document.getElementById('go');
go.addEventListener('click', () => { window.__clicks++; });
for (const type of ['pointermove', 'mousedown', 'mouseup', 'click']) go.addEventListener(type, () => window.__events.push(type));
</script>`;
const server = await new Promise((resolve, reject) => {
  const s = createServer((req, res) => { res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'}); res.end(PAGE); });
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const URL_ = `http://127.0.0.1:${server.address().port}/cua620`;

step('connecting');
const meta = {session_id: `cua620-${LABEL}-${process.pid}`, turn_id: 'turn-1'};
const api = new BackendApi(await connect(SOCKET, {nativePipe: {createConnection: nativePipeConnect}}), {getTurnMetadata: () => meta});
const session = new BrowserSession(api, 'b-620', await api.getInfo(), {platform: 'linux'});
const value = async (tabId, expression, extra = {}) =>
  (await session.cdp.call(tabId, 'Runtime.evaluate', {expression, returnByValue: true, ...extra})).result?.value;
const FRAMES = `new Promise(resolve => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f);
  setTimeout(() => resolve({raf: n, vis: document.visibilityState, focus: document.hasFocus()}), 2000); })`;

try {
  step('creating a tab');
  const tab = await session.tabs.create();
  const tabId = tab.id;
  await session.cdp.call(tabId, 'Page.navigate', {url: URL_});
  for (let i = 0; i < 100 && await value(tabId, 'document.readyState').catch(() => null) !== 'complete'; i++) await sleep(100);
  record({kind: 'tab', tabId});
  step(`tab ${tabId} loaded`);
  // The click's Input events, timed at the controller: from the first one's call to the last one's answer. The click's
  // own wall time also holds its wait for a page load the click may start (cdp.mjs waitForPageLoadEvent: about 250 ms
  // to see whether one starts), which runs beside the events.
  const inputs = [];
  const callTarget = session.cdp.callTarget.bind(session.cdp);
  session.cdp.callTarget = async (target, method, params, options) => {
    if (method !== 'Input.dispatchMouseEvent') return await callTarget(target, method, params, options);
    const row = {type: params.type, start: performance.now()};
    inputs.push(row);
    try { return await callTarget(target, method, params, options); } finally { row.end = performance.now(); }
  };
  record({kind: 'frames', when: 'before', ...await value(tabId, FRAMES, {awaitPromise: true})});
  let counted = 0;
  for (let i = 0; i < CLICKS; i++) {
    const gap = GAPS[i % GAPS.length];
    await sleep(gap);
    const before = await value(tabId, 'window.__events.length');
    inputs.length = 0;
    const started = performance.now();
    let ok = true, error;
    try {
      await INPUT_HANDLERS.cua_click({tab_id: String(tabId), x: 140, y: 80}, session);
    } catch (e) {
      ok = false;
      error = String(e?.message ?? e).slice(0, 200);
    }
    const ms = round3(performance.now() - started);
    const first = Math.min(...inputs.map(r => r.start));
    const input = {inputMs: round3(Math.max(...inputs.map(r => r.end)) - first),
      events: inputs.map(r => ({type: r.type, sentAt: round3(r.start - first), ms: round3(r.end - r.start)}))};
    const page = await value(tabId, '({clicks: window.__clicks, events: window.__events})');
    record({kind: 'click', i, gap, ms, ok, ...(error ? {error} : {}), reached: page.clicks === counted + 1, inputMs: input.inputMs, sent: input.events,
      page: page.events.slice(before)});
    counted = page.clicks;
  }
  record({kind: 'frames', when: 'after', ...await value(tabId, FRAMES, {awaitPromise: true})});
} finally {
  step('closing');
  await api.close();
  server.close();
  step(`closed; still open: ${process.getActiveResourcesInfo().join(', ')}`);
}
// Chrome's keep-alive connection to the fixture server and the backend pipe's half-close keep the loop alive for
// minutes after the close (a run's first try ended at its 5 min cut): nothing is left to wait for.
process.exit(0);
