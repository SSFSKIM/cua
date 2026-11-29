#!/usr/bin/env node
// #620: input to tabs cua's browser service drives, through the product's own command path, with the browser service
// of the tree named by --tree (origin/main's, or the fix's that readies each target with DOM.enable and Overlay.enable
// on Linux). run.sh starts it on a private display, beside a run-owned Chrome for Testing with cua's extension.
//   node measure.mjs --mode hidden|show|frame --tree <cua checkout> --socket <host socket> --url <fixture page base>
//        --out <samples.jsonl> --shots <dir> --label <label> [--clicks 12]
// It is the browser service, not a stand-in: a BrowserSession (src/browser-service/session.mjs) over the host's
// backend socket, its controller's attach and readying, and the input commands of input.mjs (cua_click, cua_scroll,
// cua_drag) with the product's budgets.
//
// hidden: a tab the host creates (the product's default: inactive, in the person's window), on a page that changes its
//   DOM every 100 ms. Frames the page got in 2 s, then clicks with idle gaps cycling 0, 250, 1000 and 3000 ms (each
//   click's wall time, its Input events' times, whether the page counted it and the pointer events it saw), one wheel
//   scroll and one drag (wall time and their Input events), frames again, the DOM events the service received from the
//   tab, and the person's window (the active window's id, title and focus) before and after. Then the host's own
//   detach: a command it times out (the host detaches the tab, as for any command past its limit), and three clicks,
//   recording every CDP command the service sent before the first click's events.
// show: the person's own tab, the front tab of the focused window, which run.sh opened on the page before any session
//   existed. A window screenshot before the service touches the tab; the tab claimed and attached (the fix readies
//   it) and a screenshot with the enables on; Overlay and DOM disabled on the same session and a screenshot; both
//   enabled again and a screenshot; frames in 2 s with the enables on and off, interleaved three times; a click and a
//   screenshot; a wheel scroll and a screenshot. Each screenshot is compared with the one before it, pixel by pixel,
//   in the page's viewport: the click's own change (the button) and the scroll's (the scroll box, and the button the
//   pointer left) are expected; anything else, an overlay drawn by the enables above all, is not.
// frame: a tab the host creates, on a page whose content is a cross-origin iframe (out of process). Once the frame's
//   target has auto-attached, coordinate clicks on the iframe's button, the first of them the first action on the
//   tab after its load: no DOM, locator or frame lookup before it. Each click's times, and whether the iframe's page
//   counted it and saw its pointer events in order (it tells the host page, which is read). Also the commands the
//   service sent to the frame's session before the first click, and during each click.
import {appendFileSync, readFileSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const MODE = need('mode'), TREE = need('tree'), SOCKET = need('socket'), URL_BASE = need('url'), OUT = need('out'), LABEL = need('label');
const SHOTS = args.shots;
const CLICKS = Number(args.clicks ?? 12);
const GAPS = [0, 250, 1000, 3000];
const from = path => import(pathToFileURL(join(TREE, path)).href);
const {BackendApi, connect} = await from('src/browser-service/backend.mjs');
const {BrowserSession} = await from('src/browser-service/session.mjs');
const {INPUT_HANDLERS} = await from('src/browser-service/input.mjs');
const {nativePipeConnect} = await from('test/fixtures/native-pipe.mjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const r3 = ms => Math.round(ms * 1000) / 1000;
const record = row => appendFileSync(OUT, JSON.stringify({label: LABEL, mode: MODE, at: new Date().toISOString(), ...row}) + '\n');
const step = what => process.stderr.write(`${new Date().toISOString()} ${LABEL}: ${what}\n`);

// --- the person's window, on this run's private display
const x = (...argv) => spawnSync('xdotool', argv, {encoding: 'utf8'}).stdout.trim();
const personWindow = () => {
  const id = x('getactivewindow');
  return {id, title: id ? x('getwindowname', id) : null};
};
// A window screenshot (xwd, ZPixmap at 32 bits per pixel): {width, height, data, stride}.
function screenshot(windowId, name) {
  const out = spawnSync('xwd', ['-silent', '-id', windowId], {maxBuffer: 64 << 20});
  const b = out.stdout;
  const u = i => b.readUInt32BE(i * 4);
  const headerSize = u(0), width = u(4), height = u(5), bpp = u(11), stride = u(12), ncolors = u(19);
  if (bpp !== 32) throw new Error(`xwd: ${bpp} bits per pixel`);
  if (SHOTS) writeFileSync(join(SHOTS, `${LABEL}-${name}.xwd`), b);
  return {width, height, stride, data: b.subarray(headerSize + ncolors * 12)};
}
// Pixels that differ between two shots, within `area` ({top}: the content area starts there): count and bounding box.
function diff(a, b, area) {
  let count = 0, left = Infinity, top = Infinity, right = -1, bottom = -1;
  for (let y = area.top; y < Math.min(a.height, b.height); y++) {
    for (let xx = 0; xx < Math.min(a.width, b.width); xx++) {
      const i = y * a.stride + xx * 4;
      if ((a.data.readUInt32LE(i) & 0xffffff) !== (b.data.readUInt32LE(i) & 0xffffff)) {
        count++;
        left = Math.min(left, xx); right = Math.max(right, xx); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
  }
  return count === 0 ? {count} : {count, box: {left, top: top - area.top, right, bottom: bottom - area.top}};
}

const meta = {session_id: `cua620-${LABEL}-${process.pid}`, turn_id: 'turn-1'};
step('connecting');
const api = new BackendApi(await connect(SOCKET, {nativePipe: {createConnection: nativePipeConnect}}), {getTurnMetadata: () => meta});
const session = new BrowserSession(api, 'b-620', await api.getInfo(), {platform: 'linux'});
const value = async (tabId, expression, extra = {}) =>
  (await session.cdp.call(tabId, 'Runtime.evaluate', {expression, returnByValue: true, ...extra})).result?.value;
const FRAMES = `new Promise(resolve => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f);
  setTimeout(() => resolve({raf: n, vis: document.visibilityState, focus: document.hasFocus()}), 2000); })`;
const frames = async (tabId, when) => record({kind: 'frames', when, ...await value(tabId, FRAMES, {awaitPromise: true})});

// Every CDP command the service sends, and its debugger attaches as `(attach)`; each Input event's time at the controller.
const sent = [];
const executeCdp = api.executeCdp.bind(api);
api.executeCdp = (params, options) => {
  sent.push(`${params.method}${params.target?.sessionId != null ? '@frame' : ''}${params.preserveDebuggerOnTimeout ? ' (kept on timeout)' : ''}`);
  return executeCdp(params, options);
};
const attach = api.attach.bind(api);
api.attach = (...a) => { sent.push('(attach)'); return attach(...a); };
const inputs = [];
const callTarget = session.cdp.callTarget.bind(session.cdp);
session.cdp.callTarget = async (target, method, params, options) => {
  if (method !== 'Input.dispatchMouseEvent') return await callTarget(target, method, params, options);
  const row = {type: params.type, start: performance.now()};
  inputs.push(row);
  try { return await callTarget(target, method, params, options); } finally { row.end = performance.now(); }
};
const timed = async run => {
  inputs.length = 0;
  const started = performance.now();
  let ok = true, error;
  try { await run(); } catch (e) { ok = false; error = String(e?.message ?? e).slice(0, 200); }
  const ms = r3(performance.now() - started);
  const events = inputs.map(r => ({type: r.type, ms: r3(r.end - r.start)}));
  return {ok, ...(error ? {error} : {}), ms, events, move: events.find(e => e.type === 'mouseMoved')?.ms ?? null};
};
const click = tabId => timed(() => INPUT_HANDLERS.cua_click({tab_id: String(tabId), x: 140, y: 80}, session));
const scroll = tabId => timed(() => INPUT_HANDLERS.cua_scroll({tab_id: String(tabId), x: 450, y: 140, scroll_x: 0, scroll_y: 200}, session));
const drag = tabId => timed(() => INPUT_HANDLERS.cua_drag({tab_id: String(tabId), path: [{x: 100, y: 340}, {x: 200, y: 340}, {x: 300, y: 340}, {x: 400, y: 340}]}, session));

async function hidden() {
  const dom = {count: 0, methods: {}};
  const person = {before: personWindow()};
  const tab = await session.tabs.create();
  const tabId = tab.id;
  session.cdp.on('event', event => {
    if (event.source.tabId !== tabId || !event.method.startsWith('DOM.')) return;
    dom.count++;
    dom.methods[event.method] = (dom.methods[event.method] ?? 0) + 1;
  });
  sent.length = 0;
  await session.cdp.call(tabId, 'Page.navigate', {url: `${URL_BASE}?cell=${LABEL}&mutate=1`});
  record({kind: 'attach', tabId, sent: sent.slice(0, -1)});
  for (let i = 0; i < 100 && await value(tabId, 'document.readyState').catch(() => null) !== 'complete'; i++) await sleep(100);
  step(`tab ${tabId} loaded`);
  await frames(tabId, 'before');
  let counted = 0;
  const clicks = async (n, phase) => {
    for (let i = 0; i < n; i++) {
      const gap = GAPS[i % GAPS.length];
      await sleep(gap);
      const before = await value(tabId, 'window.__events.length');
      const result = await click(tabId);
      const page = await value(tabId, '({clicks: window.__clicks, events: window.__events})');
      record({kind: 'click', phase, i, gap, ...result, reached: page.clicks === counted + 1, page: page.events.slice(before)});
      counted = page.clicks;
    }
  };
  await clicks(CLICKS, 'clicks');
  const top = await value(tabId, 'document.getElementById("box").scrollTop');
  record({kind: 'scroll', ...await scroll(tabId), moved: await value(tabId, 'document.getElementById("box").scrollTop') - top});
  record({kind: 'drag', ...await drag(tabId), dragMoves: await value(tabId, 'window.__dragMoves')});
  await frames(tabId, 'after');
  record({kind: 'dom-events', ...dom});
  // The host's own detach: a command past its limit (no preserveOnTimeout), as the host does for any command.
  const detach = await session.cdp.call(tabId, 'Runtime.evaluate', {expression: 'new Promise(() => {})', awaitPromise: true}, {timeoutMs: 300})
    .then(() => 'answered', e => String(e?.message ?? e).slice(0, 120));
  record({kind: 'host-detach', error: detach});
  sent.length = 0;
  await clicks(3, 'after-reattach');
  // The first command after the detach is the click loop's read of the page's event log: the host refuses it
  // ("Debugger unattached"), and the controller attaches, readies the tab and sends it again.
  const first = sent.indexOf('Input.dispatchMouseEvent');
  record({kind: 'reattach', sentBeforeFirstEvent: sent.slice(0, first)});
  person.after = personWindow();
  record({kind: 'person', ...person});
}

async function show() {
  const person = personWindow();
  const tabs = await session.tabs.openUserTabs();
  const own = tabs.find(t => t.title?.startsWith('cua620-person'));
  if (!own) throw new Error(`no person tab: ${JSON.stringify(tabs)}`);
  const a = screenshot(person.id, 'a-untouched');
  await session.tabs.claim(own.id);
  sent.length = 0;
  await value(own.id, '1');
  record({kind: 'attach', tabId: own.id, sent: sent.slice(0, -1)});
  // Chrome shows its "started debugging this browser" bar once the debugger attaches, which moves the page down; the
  // comparisons are of the viewport, located once the bar is up: below the window's top by its height less the
  // viewport's and the bottom border.
  await sleep(1500);
  const g = await value(own.id, '({outer: [outerWidth, outerHeight], inner: [innerWidth, innerHeight]})');
  const area = {top: g.outer[1] - g.inner[1] - (g.outer[0] - g.inner[0]) / 2};
  const on = screenshot(person.id, 'b-enables-on');
  record({kind: 'shot', step: 'attached, enables on', vs: 'untouched', geometry: g, viewportTop: area.top, note: 'the debugging bar moves the page', ...diff(a, on, {top: 0})});
  // The frame rate in each state, interleaved three times so a drift of the machine's load shows in both.
  const disable = async () => { await session.cdp.call(own.id, 'Overlay.disable'); await session.cdp.call(own.id, 'DOM.disable'); };
  const enable = async () => { await session.cdp.call(own.id, 'DOM.enable'); await session.cdp.call(own.id, 'Overlay.enable'); };
  for (let i = 0; i < 3; i++) {
    await frames(own.id, 'enables on');
    await disable();
    await frames(own.id, 'enables off');
    await enable();
  }
  await disable();
  await sleep(500);
  const off = screenshot(person.id, 'b-enables-off');
  record({kind: 'shot', step: 'Overlay and DOM disabled', vs: 'enables on', ...diff(on, off, area)});
  await enable();
  await sleep(500);
  const again = screenshot(person.id, 'b-enables-on-again');
  record({kind: 'shot', step: 'DOM and Overlay enabled again', vs: 'enables off', ...diff(off, again, area)});
  record({kind: 'click', ...await click(own.id), clicks: await value(own.id, 'window.__clicks')});
  await sleep(500);
  const c = screenshot(person.id, 'c-clicked');
  record({kind: 'shot', step: 'clicked', vs: 'enables on again', expected: 'the button, left 40..240, top 40..120 (its label and its pressed and focused look)', ...diff(again, c, area)});
  record({kind: 'scroll', ...await scroll(own.id), scrollTop: await value(own.id, 'document.getElementById("box").scrollTop')});
  await sleep(500);
  const d = screenshot(person.id, 'd-scrolled');
  record({kind: 'shot', step: 'scrolled', vs: 'clicked', expected: 'the scroll box, left 300..602, top 40..242, and the button the pointer left (its hover look)', ...diff(c, d, area)});
  record({kind: 'person', before: person, after: personWindow()});
}

async function frame() {
  const person = {before: personWindow()};
  const tab = await session.tabs.create();
  const tabId = tab.id;
  // The frame's target as Chrome reports it to the service, passively: its auto-attach, and any detach.
  const targets = [];
  session.cdp.on('event', event => {
    if (event.source.tabId !== tabId) return;
    if (event.method === 'Target.attachedToTarget') targets.push({event: 'attached', type: event.params.targetInfo.type, url: event.params.targetInfo.url});
    if (event.method === 'Target.detachedFromTarget') targets.push({event: 'detached'});
    if (event.method === 'Page.frameDetached') targets.push({event: 'frameDetached', reason: event.params.reason});
  });
  await session.cdp.call(tabId, 'Page.navigate', {url: `${URL_BASE.replace(/\/page$/, '/frame-host')}?cell=${LABEL}`});
  for (let i = 0; i < 100 && await value(tabId, 'document.readyState').catch(() => null) !== 'complete'; i++) await sleep(100);
  for (let i = 0; i < 50 && !targets.some(t => t.event === 'attached'); i++) await sleep(100);
  await sleep(500);
  const oopif = targets.some(t => t.event === 'attached' && t.type === 'iframe');
  record({kind: 'frame', tabId, outOfProcess: oopif, targets, sentToFrame: sent.filter(m => m.includes('@frame'))});
  step(`tab ${tabId} loaded; out-of-process frame: ${oopif}`);
  let counted = 0;
  for (let i = 0; i < CLICKS; i++) {
    const gap = i === 0 ? 0 : GAPS[i % GAPS.length];
    await sleep(gap);
    const before = await value(tabId, 'window.__frameEvents.length');
    const mark = sent.length;
    const result = await timed(() => INPUT_HANDLERS.cua_click({tab_id: String(tabId), x: 160, y: 100}, session));
    const toFrame = sent.slice(mark).filter(m => m.includes('@frame'));
    await sleep(50);   // the iframe's postMessage to the host page
    const page = await value(tabId, '({clicks: window.__frameClicks, events: window.__frameEvents})');
    record({kind: 'click', phase: 'frame', i, gap, ...result, toFrame, reached: page.clicks === counted + 1, page: page.events.slice(before)});
    counted = page.clicks;
  }
  person.after = personWindow();
  record({kind: 'person', ...person});
}

try {
  await (MODE === 'show' ? show() : MODE === 'frame' ? frame() : hidden());
} catch (error) {
  record({kind: 'error', error: String(error?.stack ?? error).slice(0, 400)});
  process.exitCode = 1;
} finally {
  step('closing');
  await api.close();
}
// The backend pipe's half-close keeps the loop alive for minutes after the close: nothing is left to wait for.
process.exit(process.exitCode ?? 0);
