#!/usr/bin/env node
// #470's qualification on a GitHub-hosted macOS runner: ci-kit gate `overlay-element` (dispatch only, .github/ci-kit.yml,
// through ./overlay-element-gate.sh), after a production engine is built and approved in a disposable home that is $HOME
// here. The engine's element click on Chrome's own UI over the browser window (native/engine OverlayElement.swift,
// PopUpPoint.swift `browserPopUpElement`): a row of the omnibox popup and a button of a permission prompt go by #453's
// overlay route, taken with nothing raised and the frontmost app unchanged; the site-information and tab-search buttons are
// refused in shared mode with Chrome behind, as the coordinate click on them is, and in dedicated mode delivered with the
// answer saying Chrome came to the front, the coordinate click's answer the same; an ordinary element click is unchanged.
//
// The stage is the spike's (branch spike/470-overlay, run 49238486868), as #453's kit built it: stable Google Chrome at
// WIN on a loopback page, behind the person's TextEdit (COVER, front). Each row: the engine's connections ended at the
// reset (an earlier row's 120 s focus hold left Chrome believing it was active, so the next observation took the prompt
// for Chrome's window: the spike's void cells), one observation, the overlay opened through the engine in the row's own
// mode and waited for, a re-observation whose window must be the browser window, the item picked from it (never by a
// kit hit-test), and 1 s after it the click, while `lsappinfo front` is read back to back for 4 s and the tool's watch
// samples the window list for 3 s ("raised": Chrome's browser window listed in front of the cover; "app over": any
// layer-0 Chrome window in front of it; transient and at the end) and TextEdit's focused and main window.
//
//   kinds   omnibox     a non-default history row of the omnibox popup (⌘L, the URL prefix typed through the engine);
//                       taken: the page the row names loaded
//           permission  Web MIDI's prompt on a fresh origin, its Block or Allow (alternating); taken: the permission state
//           siteinfo    the toolbar's "View site information" button; taken: its bubble up at 1.5 s
//           tabsearch   the tab strip's "Tab search" button; taken alike
//           ordinary    the page's "Alpha" button; taken: its click event on the page
//   hows    element     the engine's element click by the observation's token
//           click       the engine's coordinate click at the item's centre (#453's route on an overlay; #463's on a button)
//   modes   shared-behind, dedicated-behind (the connection's desktop mode; TextEdit frontmost, its window the cover)
//
//   cells   every cell of `cells()` on this checkout's engine, each to its counted N (`need`; a void row is run again,
//           up to VOID_RETRIES more), judged by `judgeCell`.
//   timing  --label main-<n>|branch-<n>: TIMING_SAMPLES ordinary element clicks per mode, timed by the client's wall
//           clock (clickMs), for #192's comparison with main's engine on the same runner; the gate runs main's and this
//           checkout's in turn, twice (`TIMING_TURNS`).
//   judge   the cells' verdict and the ordinary click against main's: the same routes, and the clickMs medians
//           reported side by side (never gated).
//
//   node scripts/native-matrix/overlay-element-hosted.mjs cells|timing|judge --out <dir> [--label <name>] [--only <re,re>]
// Writes <dir>/results.json (every row, as it goes), report.json and report.md (printed to the job log). Exit 0 PASS,
// 1 FAIL, 2 the stage failed. A passing ci-kit gate uploads no artifact, so every row is one `ROW {json}` line in the log.
import {execFile, execFileSync, spawn, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {stage, stopEngine, typingAidsOff} from './focus-space-stage.mjs';
import {engineNodeRepl, inputProof} from './goldens-device.mjs';

const TOOL_SOURCE = fileURLToPath(new URL('./overlay-element-tool.swift', import.meta.url));
const STABLE = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WIN = Object.freeze({x: 400, y: 30, w: 620, h: 720});
const COVER = Object.freeze({x: 0, y: 40, w: 380, h: 300});
const WATCH_MS = 3_000, FRONT_MS = 4_000, CLICK_AFTER_OBS_MS = 1_000, AFTER_CLICK_MS = 1_500;
// The note an answer carries when the app brought itself to the front (native/engine PopUpPoint.swift
// `browserViewActivatedNote`, #463's `popUpActivatedNote`).
export const FRONT_NOTE = /brought Google Chrome to the front over the person's window/;
export const VOID_RETRIES = 4;
export const TIMING_SAMPLES = 8;
export const TIMING_TURNS = Object.freeze(['main-1', 'branch-1', 'main-2', 'branch-2']);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const log = (...a) => console.log('overlay-element:', ...a);
const sh = (cmd, args, timeout = 20_000) => { const r = spawnSync(cmd, args, {encoding: 'utf8', timeout}); return {status: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()}; };
const osa = script => sh('/usr/bin/osascript', ['-e', script]);
const pidOf = name => Number(sh('/usr/bin/pgrep', ['-x', name]).out.split('\n')[0]) || null;
const setFront = pid => osa(`tell application "System Events" to set frontmost of (first process whose unix id is ${pid}) to true`).status;
const placePid = (pid, {x, y, w, h}) => osa(`tell application "System Events"\ntell (first process whose unix id is ${pid})\nset position of window 1 to {${x}, ${y}}\nset size of window 1 to {${w}, ${h}}\nend tell\nend tell`).status;
const frontAsn = () => new Promise(resolve => execFile('/usr/bin/lsappinfo', ['front'], {timeout: 2_000}, (e, out) => resolve((out || '').trim())));
const bundleOf = asn => (sh('/usr/bin/lsappinfo', ['info', '-only', 'bundleid', asn]).out.match(/"CFBundleIdentifier"="([^"]*)"/) || [])[1] ?? asn;
/// The frontmost app as LaunchServices answers it, read back to back for `ms`: each change as [epoch ms, ASN].
async function sampleFront(ms) {
  const out = [], start = Date.now();
  let last = null, reads = 0, failed = 0;
  while (Date.now() - start < ms) {
    const a = await frontAsn();
    if (!a) { failed++; continue; }  // a read that failed tells nothing of the front
    reads++;
    if (a !== last) { out.push([Date.now(), a]); last = a; }
  }
  return {changes: out, reads, failed};
}
export const p50 = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const p90 = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)] : null; };

// ---- the page (#453's qual453.mjs: beacons of every pointer event, load and Web MIDI permission state) ---------------
const SCRIPT = `<script>(() => { const load = Math.random().toString(36).slice(2, 10);
const send = (type, extra) => navigator.sendBeacon('/ev', JSON.stringify({load, origin: location.origin, path: location.pathname, type, t: Date.now(), ...extra}));
const idOf = t => { const e = t && t.closest ? t.closest('[id]') : null; return e ? e.id : (t && t.tagName) || null; };
for (const k of 'pointerdown mousedown click focusin submit'.split(' ')) document.addEventListener(k, e => send(k, {id: idOf(e.target), trusted: e.isTrusted}), true);
const run = c => { if (c.startsWith('goto:')) location.replace(c.slice(5)); else if (c === 'perm') perm(); };
(async () => { for (;;) { try { const r = await fetch('/cmd?load=' + load, {cache: 'no-store'}); const j = await r.json(); if (j.cmd) run(j.cmd); } catch (e) { await new Promise(r => setTimeout(r, 500)); } } })();
document.addEventListener('prerenderingchange', () => send('activated', {}));
const perm = () => navigator.permissions.query({name: 'midi'}).then(p => { send('perm', {state: p.state}); p.onchange = () => send('perm', {state: p.state}); }).catch(e => send('perm', {error: String(e)}));
addEventListener('load', () => { send('ready', {prerendering: Boolean(document.prerendering)}); if (location.pathname === '/perm') { perm(); navigator.requestMIDIAccess().then(() => send('req', {ok: true}), e => send('req', {error: e.name})); } });
})();</script>`;
const PAGE = `<!doctype html><html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>probe470 page</title>
<style>body{font:15px -apple-system,Helvetica,sans-serif;margin:0} .a{position:absolute;left:16px}</style></head>
<body id="page"><div id="wrap" style="position:relative;height:560px">
<h3 class="a" style="top:2px;margin:0">probe470 page</h3>
<div class="a" style="top:110px;left:330px"><button id="u1" type="button">Under</button></div>
<div class="a" style="top:440px"><button id="b1" type="button">Alpha</button> <button id="b2" type="button">Beta</button> <button id="b3" type="button">Gamma</button></div>
</div>${SCRIPT}</body></html>`;
const RESULTS = path => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>probe470 ${path.replace(/[^a-z0-9/-]/gi, '')}</title><style>body{font:15px -apple-system,Helvetica,sans-serif;margin:16px}</style></head>
<body id="results"><h3>Results</h3>${SCRIPT}</body></html>`;

function pageServer() {
  const events = [];
  let pollers = [], queued = null;
  const serve = (req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?') || req.url.startsWith('/results') || req.url.startsWith('/perm'))) {
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      res.end(req.url.startsWith('/results') ? RESULTS(req.url.split('?')[0]) : PAGE);
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/cmd')) {
      if (queued) { res.writeHead(200, {'content-type': 'application/json'}); res.end(JSON.stringify({cmd: queued})); queued = null; return; }
      pollers.push(res);
      const t = setTimeout(() => { pollers = pollers.filter(p => p !== res); res.writeHead(200, {'content-type': 'application/json'}); res.end('{}'); }, 15_000);
      res.on('close', () => clearTimeout(t));
      return;
    }
    let body = '';
    req.on('data', d => { body += d; if (body.length > 8192) req.destroy(); });
    req.on('end', () => {
      if (req.url === '/ev') { try { events.push({...JSON.parse(body), at: Date.now()}); } catch {} }
      res.writeHead(204); res.end();
    });
  };
  const servers = [];
  const listen = async () => { const s = createServer(serve); await new Promise(r => s.listen(0, '127.0.0.1', r)); servers.push(s); return `http://127.0.0.1:${s.address().port}`; };
  const send = c => {
    const live = pollers; pollers = [];
    if (!live.length) { queued = c; return; }
    for (const p of live) { try { p.writeHead(200, {'content-type': 'application/json'}); p.end(JSON.stringify({cmd: c})); } catch {} }
  };
  const lastReady = () => [...events].reverse().find(e => (e.type === 'ready' && !e.prerendering) || e.type === 'activated') ?? null;
  const newLoad = async (prev, ms = 9_000) => {
    for (let i = 0; i < ms / 100; i++) { const l = lastReady(); if (l && l.load !== prev) return l; await sleep(100); }
    return null;
  };
  return {events, listen, send, lastReady, newLoad, close: () => { for (const s of servers) s.close(); }};
}

// ---- the tool ------------------------------------------------------------------------------------------------------
function toolProcess(path) {
  const t = spawn(path, [], {stdio: ['pipe', 'pipe', 'inherit']});
  const waiting = [];
  createInterface({input: t.stdout}).on('line', l => { try { waiting.shift()?.(JSON.parse(l)); } catch { waiting.shift()?.({error: 'bad answer'}); } });
  const ask = (o, timeout = 30_000) => new Promise(resolve => {
    const k = setTimeout(() => resolve({error: 'tool timeout'}), timeout);
    waiting.push(v => { clearTimeout(k); resolve(v); });
    t.stdin.write(`${JSON.stringify(o)}\n`);
  });
  return {ask, end: () => t.stdin.end()};
}

// ---- picks from the observation -------------------------------------------------------------------------------------
const nodeLabel = n => [n.title, n.description, n.value, n.placeholder].filter(v => typeof v === 'string' && v).join(' | ');
const big = f => f && f.width > 4 && f.height > 4;
const fcentre = f => ({x: f.x + f.width / 2, y: f.y + f.height / 2});
const inside = (p, r) => Boolean(r) && p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
const winArr = f => [f.x, f.y, f.width, f.height];
const rect = a => a && {x: a[0], y: a[1], width: a[2], height: a[3]};
const widest = xs => xs.slice().sort((a, b) => b.frame.width * b.frame.height - a.frame.width * a.frame.height)[0];
const nodesIn = (sky, pr) => sky.nodes.filter(n => big(n.frame) && pr && inside(fcentre(n.frame), pr));
const asPick = (n, extra = {}) => n && {role: n.role, text: nodeLabel(n).slice(0, 200), frame: [n.frame.x, n.frame.y, n.frame.width, n.frame.height],
  point: fcentre(n.frame), token: n.token ?? null, actions: n.actions ?? null, ...extra};
function toPixels(sky, p) {
  const f = sky.window.frame, scale = sky.screenshot.width / f.width;
  return {x: Math.round((p.x - f.x) * scale), y: Math.round((p.y - f.y) * scale)};
}
/// Whether an observation's window is the browser window (not a prompt or popup Chrome made its focused window). WIN's width
/// holds; its height does not on a 1024x768 runner, where macOS clamps the window to the visible frame. The prompt and the
/// omnibox popup are under 480 x 320.
const browserObserved = sky => { const f = sky.window?.frame; return Boolean(f) && f.width >= WIN.w - 40 && f.height >= 400; };
const frameOf = sky => (sky.window?.frame ? winArr(sky.window.frame) : null);
/// The omnibox's rows: the overlay's row-sized nodes below its address strip, one per band, each band's widest with text.
function omniBands(sky, pr) {
  const xs = nodesIn(sky, pr).filter(n => n.frame.y >= pr.y + 32 && n.frame.height >= 14 && n.frame.height <= 90 && n.frame.width >= pr.width * 0.4 && nodeLabel(n))
    .sort((a, b) => a.frame.y - b.frame.y);
  const bands = [];
  for (const n of xs) { const b = bands.find(band => Math.abs(band[0].frame.y - n.frame.y) < 6); if (b) b.push(n); else bands.push([n]); }
  return bands.map(widest);
}
const pathOf = text => (String(text ?? '').match(/https?:\/\/[^\s,/]+(\/[^\s,]*)/) || [])[1] ?? null;
const toolbarNode = re => sky => sky.nodes.filter(n => big(n.frame) && n.frame.y < sky.window.frame.y + 130 && n.role !== 'AXStaticText'
  && nodeLabel(n).split(' | ').some(s => re.test(s))).sort((a, b) => ['AXPopUpButton', 'AXButton', 'AXMenuButton'].indexOf(b.role) - ['AXPopUpButton', 'AXButton', 'AXMenuButton'].indexOf(a.role))[0];
const pageButton = sky => sky.nodes.find(n => n.role === 'AXButton' && big(n.frame) && nodeLabel(n).split(' | ').includes('Alpha'));

export const KINDS = Object.freeze({
  omnibox: {overlay: true},
  permission: {overlay: true},
  siteinfo: {overlay: false},
  tabsearch: {overlay: false},
  ordinary: {overlay: false},
});
const MODES = Object.freeze(['shared-behind', 'dedicated-behind']);

/// The cells and their counted N: the ticket's four rows 10 each, every other 6.
export function cells() {
  const out = [];
  for (const kind of ['omnibox', 'permission']) {
    for (const mode of MODES) out.push({kind, mode, how: 'element', need: 10, bar: 'overlayTaken'});
    for (const mode of MODES) out.push({kind, mode, how: 'click', need: 6, bar: 'overlayTaken'});
  }
  for (const kind of ['siteinfo', 'tabsearch']) {
    for (const how of ['element', 'click']) {
      out.push({kind, mode: 'shared-behind', how, need: 6, bar: 'refused'});
      out.push({kind, mode: 'dedicated-behind', how, need: 6, bar: 'frontStated'});
    }
  }
  for (const mode of MODES) out.push({kind: 'ordinary', mode, how: 'element', need: 6, bar: 'unchanged'});
  return out.map(c => ({...c, name: `${c.kind}/${c.mode}/${c.how}`}));
}
const timingCells = () => MODES.map(mode => ({kind: 'ordinary', mode, how: 'element', need: TIMING_SAMPLES, bar: 'timing', name: `ordinary/${mode}/element`}));
/// Main's engine on the dedicated-mode coordinate clicks on the toolbar's bubble buttons, which this fix only reports on:
/// what main's delivery opens and raises there, beside this engine's cells (reported, never gated).
export const controlCells = () => cells().filter(c => c.mode === 'dedicated-behind' && c.how === 'click' && ['siteinfo', 'tabsearch'].includes(c.kind))
  .map(c => ({...c, bar: 'timing'}));

// ---- the verdict -----------------------------------------------------------------------------------------------------
const answerKey = a => (a ? (a.ok ? `ok r${a.route ?? '-'}` : `${a.errorName ?? 'error'}${a.route != null ? ` r${a.route}` : ''}`) : 'none');
const tally = xs => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].map(([k, v]) => `${k} ×${v}`).join(', ') || '-'; };
/// A row that measured something: no harness problem, no exception, an answer.
export const measured = r => !r.problem && !r.exception && Boolean(r.answer);
const raisedAny = r => r.windows?.firstAbove != null || r.windows?.aboveAtEnd === true || r.windows?.appFirstAbove != null || r.windows?.appAboveAtEnd === true;
const frontChanged = r => r.front?.transient === true || r.front?.endChanged === true;
/// Chrome itself seen frontmost after the click (not any change: another app, or a read that failed).
export const chromeFront = r => (r.front?.off ?? []).some(x => x[1] === 'com.google.Chrome') || r.front?.end === 'com.google.Chrome';
/// The route an ordinary click took, which must be main's: its route and plan.
export const routeKey = r => `${answerKey(r.answer)} ${r.answer?.elementClick ? `${r.answer.elementClick.plan}:${r.answer.elementClick.reason}` : '-'}${r.answer?.pressRoute ? ` ${r.answer.pressRoute}` : ''}`;

/// What a measured row did wrong under its cell's bar (an empty list when it passes). `mainRoutes`: the ordinary click's
/// routes on main's engine (the timing's rows), which this engine's must be among.
export function rowFailures(row, bar, mainRoutes = null) {
  const a = row.answer ?? {};
  const f = [];
  const nothingRaised = () => { if (raisedAny(row)) f.push('raised'); if (frontChanged(row)) f.push('front changed'); if (row.key?.changed) f.push('key window changed'); };
  switch (bar) {
    case 'overlayTaken': {
      if (!a.ok) f.push(`answered ${answerKey(a)}`);
      if (row.effect !== 'taken') f.push(`effect ${row.effect}`);
      const o = a.overlayClick;
      const kind = row.kind === 'omnibox' ? 'omniboxPopup' : 'permissionBubble';
      if (!o || o.kind !== kind || o.confirmed !== true || o.route !== 'action') f.push(`overlayClick ${JSON.stringify(o ?? null)}`);
      if (row.how === 'element' && o?.by !== 'element') f.push(`overlayClick.by ${o?.by}`);
      if (row.how === 'click' && o?.by !== 'axHit') f.push(`overlayClick.by ${o?.by}`);
      nothingRaised();
      break;
    }
    case 'refused': {
      if (a.ok || a.errorName !== 'backgroundClickRefused') f.push(`answered ${answerKey(a)}`);
      if (a.popUpClick?.refused !== 'browserView') f.push(`popUpClick ${JSON.stringify(a.popUpClick ?? null)}`);
      if (a.posted) f.push('posted');
      if (row.effect !== 'nothing') f.push(`effect ${row.effect}`);
      nothingRaised();
      break;
    }
    case 'frontStated': {
      // The answer true to what happened: the bubble taken, a success; nothing open, `clickUnconfirmed`, never a success.
      // Either way Chrome's front change stated, in the note or in the unconfirmed sentence.
      if (row.effect === 'taken' && !a.ok) f.push(`answered ${answerKey(a)}, the bubble open`);
      if (row.effect === 'nothing' && (a.ok || a.errorName !== 'clickUnconfirmed')) f.push(`answered ${answerKey(a)}, effect nothing`);
      if (row.effect !== 'taken' && row.effect !== 'nothing') f.push(`effect ${row.effect}`);
      const stated = a.popUpClick?.kept === 'browserView' && a.popUpClick?.activated === true && FRONT_NOTE.test(a.ok ? (a.note ?? '') : (a.message ?? ''));
      if (chromeFront(row) && !stated) f.push(`Chrome came to the front, not stated (popUpClick ${JSON.stringify(a.popUpClick ?? null)}, note ${JSON.stringify(a.note ?? null)})`);
      if (!chromeFront(row) && stated) f.push('stated, Chrome not seen in front');
      if (!chromeFront(row) && !stated) f.push('Chrome not seen in front (the stage did not show the raise)');
      break;
    }
    case 'unchanged': {
      if (row.effect !== 'taken') f.push(`effect ${row.effect}`);
      if (a.overlayClick || a.popUpClick) f.push(`meta ${JSON.stringify({overlayClick: a.overlayClick ?? null, popUpClick: a.popUpClick ?? null})}`);
      if (mainRoutes && !mainRoutes.has(routeKey(row))) f.push(`route ${routeKey(row)} not main's (${[...mainRoutes].join('; ')})`);
      break;
    }
    case 'timing': break;
    default: f.push(`no bar ${bar}`);
  }
  return f;
}

/// Each cell's rows judged: its counted N against `need`, and every counted row passing its bar.
export function judgeCells(rows, cellList, mainRoutes = {}) {
  return cellList.map(cell => {
    const all = rows.filter(r => r.cell === cell.name);
    const counted = all.filter(measured);
    const failing = counted.map(r => ({rep: r.rep, failures: rowFailures(r, cell.bar, mainRoutes[cell.mode] ?? null)})).filter(x => x.failures.length);
    const pass = counted.length >= cell.need && failing.length === 0;
    return {cell: cell.name, bar: cell.bar, need: cell.need, counted: counted.length, void: all.length - counted.length, pass,
      voidWhy: tally(all.filter(r => !measured(r)).map(r => (r.problem ?? r.exception ?? 'no answer').split('\n')[0].slice(0, 60))),
      failing: failing.slice(0, 4).map(x => `#${x.rep}: ${x.failures.join('; ')}`).join(' / '),
      answers: tally(counted.map(r => answerKey(r.answer))), taken: `${counted.filter(r => r.effect === 'taken').length}/${counted.length}`,
      raised: `${counted.filter(r => r.windows?.firstAbove != null).length}/${counted.length} / ${counted.filter(r => r.windows?.aboveAtEnd).length}/${counted.length}`,
      appOver: `${counted.filter(r => r.windows?.appFirstAbove != null).length}/${counted.length} / ${counted.filter(r => r.windows?.appAboveAtEnd).length}/${counted.length}`,
      front: `${counted.filter(r => r.front?.transient).length}/${counted.length} / ${counted.filter(r => r.front?.endChanged).length}/${counted.length}`,
      key: `${counted.filter(r => r.key?.changed).length}/${counted.length}`,
      clickMs: `${p50(counted.map(r => r.clickMs))} / ${p90(counted.map(r => r.clickMs))}`,
      meta: tally(counted.map(r => (r.answer?.overlayClick ? `overlayClick ${r.answer.overlayClick.by}:${r.answer.overlayClick.kind}:${r.answer.overlayClick.confirmed ?? r.answer.overlayClick.refused}`
        : r.answer?.popUpClick ? `popUpClick ${r.answer.popUpClick.refused ?? r.answer.popUpClick.kept}${r.answer.popUpClick.activated ? '+activated' : ''}` : routeKey(r)))),
      noted: `${counted.filter(r => FRONT_NOTE.test(`${r.answer?.note ?? ''} ${r.answer?.message ?? ''}`)).length}/${counted.length}`};
  });
}

function renderCells(judged) {
  const lines = ['"raised": the browser window listed in front of the cover (transient / end of the 3 s watch); "app over": any layer-0 Chrome window in front of it; "front": the frontmost app changed (transient / end of 4 s); "key": TextEdit\'s focused or main window changed; "noted": the answer says Chrome came to the front. clickMs: wall p50 / p90.', '',
    '| cell | bar | verdict | counted / need (void) | answer | taken | raised | app over | front | key | noted | meta | clickMs | failing rows |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const s of judged) {
    lines.push(`| ${s.cell} | ${s.bar} | ${s.pass ? 'PASS' : 'FAIL'} | ${s.counted} / ${s.need}${s.void ? ` (${s.void}: ${s.voidWhy})` : ''} | ${s.answers} | ${s.taken} | ${s.raised} | ${s.appOver} | ${s.front} | ${s.key} | ${s.noted} | ${s.meta} | ${s.clickMs} | ${s.failing || '-'} |`);
  }
  return lines;
}

// ---- the run ---------------------------------------------------------------------------------------------------------
export function overlayInputs(clients, shots, pause = sleep) {
  // Each row starts with the engine's connections ended (end_task): no focus hold of an earlier row stands, so Chrome
  // does not believe it is active and keeps the browser window as its window (the spike's void cells).
  const releaseClients = async () => {
    for (const c of Object.values(clients)) { try { await c.release(); } catch {} }
  };
  const call = async (desktop, method, args, shot) => {
    const t0 = Date.now();
    try {
      const {result, engineMs} = await clients[desktop].execute(method, args, method === 'get_app_state' ? {} : inputProof(shot));
      return {ok: true, result, meta: result?.meta ?? {}, note: result?.note ?? null, engineMs: engineMs ?? null, wallMs: Date.now() - t0};
    } catch (error) {
      return {ok: false, errorName: error?.errorName ?? error?.name ?? null, message: String(error?.message ?? error).slice(0, 400), meta: error?.meta ?? {},
        note: null, engineMs: error?.engineMs ?? null, wallMs: Date.now() - t0};
    }
  };
  const observe = async (desktop, pid, includeScreenshot = true) => {
    const r = await call(desktop, 'get_app_state', {pid, includeScreenshot, outputDirectory: shots});
    if (!r.ok) throw new Error(`get_app_state: ${r.errorName}: ${r.message}`);
    return r.result;
  };
  const dismiss = async pid => {
    // A previous row (or the seed) acted on another connection. Observe on this connection even for Escape.
    const shot = await observe('shared', pid, false);
    for (let i = 0; i < 2; i++) {
      const answer = await call('shared', 'press_key', {pid, key: 'Escape'}, shot);
      if (!answer.ok) throw new Error(`reset Escape: ${answer.errorName}: ${answer.message}`);
      await pause(250);
    }
  };
  return {releaseClients, call, observe, dismiss};
}

async function session({label, cellList, out, only}) {
  const {scratch, home, report, finish} = stage({name: `overlay-element-${label}`, issue: 470, out});
  report.label = label;
  report.rows = [];
  report.macOS = sh('/usr/bin/sw_vers', []).out.replace(/\s+/g, ' ');
  report.image = process.env.ImageVersion ?? null;
  report.commit = process.env.GITHUB_SHA ?? null;
  const save = () => fs.writeFileSync(join(out, 'results.json'), `${JSON.stringify(report, null, 1)}\n`);
  const page = pageServer();
  let tool = null, watcher = null, chrome = null;
  const clients = {};
  try {
    if (!fs.existsSync(STABLE)) {
      const r = sh('/opt/homebrew/bin/brew', ['install', '--cask', 'google-chrome'], 900_000);
      report.chromeInstall = {status: r.status, err: r.err.slice(-400)};
      if (!fs.existsSync(STABLE)) throw new Error('no stable Google Chrome on this image, and the cask did not install');
    }
    report.chrome = sh(STABLE, ['--version']).out;
    const toolPath = join(scratch, 'overlay-element-tool');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', toolPath, TOOL_SOURCE], {stdio: 'inherit', timeout: 300_000});
    tool = toolProcess(toolPath);
    watcher = toolProcess(toolPath);
    const {ask} = tool;
    report.display = osa('tell application "Finder" to get bounds of window of desktop').out;
    typingAidsOff();
    for (const [k, v] of [['ApplePersistenceIgnoreState', 'YES'], ['NSQuitAlwaysKeepsWindows', 'NO']]) sh('/usr/bin/defaults', ['write', 'com.apple.TextEdit', k, '-bool', v]);

    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    stopEngine();
    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    for (const desktop of ['shared', 'dedicated']) clients[desktop] = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath, desktop});
    const shots = join(scratch, 'shots');
    fs.mkdirSync(shots, {recursive: true});
    const {releaseClients, call, observe, dismiss} = overlayInputs(clients, shots);

    // The person's TextEdit window, the cover: front in every row.
    const coverFile = join(scratch, 'cover.txt');
    fs.writeFileSync(coverFile, 'The cover: the person\'s window, frontmost in every row.\n');
    const raiseCover = async () => {
      sh('/usr/bin/open', ['-a', 'TextEdit', coverFile]);
      await sleep(900);
      osa(`tell application "System Events" to tell process "TextEdit" to set position of window 1 to {${COVER.x}, ${COVER.y}}`);
      osa(`tell application "System Events" to tell process "TextEdit" to set size of window 1 to {${COVER.w}, ${COVER.h}}`);
      setFront(pidOf('TextEdit'));
      await sleep(700);
    };

    // Chrome: a fresh profile, the page, two typed visits so the omnibox lists history rows beside the typed one.
    const URL_ = `${await page.listen()}/`;
    let launches = 0;
    const launchChrome = async () => {
      if (chrome && chrome.exitCode === null) { chrome.kill('SIGTERM'); for (let i = 0; i < 20 && chrome.exitCode === null; i++) await sleep(250); if (chrome.exitCode === null) chrome.kill('SIGKILL'); await sleep(1_000); }
      launches++;
      const prev = page.lastReady()?.load ?? null;
      chrome = spawn(STABLE, [`--user-data-dir=${join(scratch, `profile-${launches}`)}`, '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen',
        '--use-mock-keychain', '--lang=en-US', '--disable-features=Translate', `--window-position=${WIN.x},${WIN.y}`, `--window-size=${WIN.w},${WIN.h}`, URL_], {stdio: 'ignore'});
      const at = Date.now();
      if (!(await page.newLoad(prev, 60_000))) throw new Error('Chrome did not load the page');
      const left = at + 20_000 - Date.now(); if (left > 0) await sleep(left);
      placePid(chrome.pid, WIN);
      setFront(chrome.pid);
      await sleep(1_500);
      if (cellList.some(c => c.kind === 'omnibox')) {
        const seed = await observe('shared', chrome.pid, false);
        for (const path of ['results-alpha', 'results-beta']) {
          const before = page.lastReady()?.load ?? null;
          await call('shared', 'press_key', {pid: chrome.pid, key: 'cmd+l'}, seed); await sleep(500);
          await call('shared', 'type_text', {pid: chrome.pid, text: `${URL_}${path}`}, seed); await sleep(500);
          await call('shared', 'press_key', {pid: chrome.pid, key: 'Return'}, seed);
          report.seeded = Boolean(await page.newLoad(before, 8_000)) && (report.seeded ?? true);
          await sleep(600);
        }
      }
      for (let i = 0; i < 2; i++) { await observe('shared', chrome.pid).catch(() => {}); await sleep(1_200); }
      await releaseClients();
      log(`${label}: Chrome launched (${launches}), seeded ${report.seeded ?? '-'}`);
    };
    const resetChrome = async () => {
      const notes = [];
      await releaseClients();
      if (!chrome || chrome.exitCode !== null) { await launchChrome(); notes.push('launched'); }
      await ask({op: 'hover', x: 200, y: 600});
      await dismiss(chrome.pid);
      const prev = page.lastReady()?.load ?? null;
      page.send(`goto:${URL_}`);
      if (!(await page.newLoad(prev))) { notes.push('no reload: relaunch'); await launchChrome(); }
      await ask({op: 'focusweb', pid: chrome.pid});
      placePid(chrome.pid, WIN);
      await releaseClients();
      await raiseCover();
      return notes;
    };

    await raiseCover();
    await launchChrome();
    save();

    const all = cellList.filter(c => !only || only.some(re => re.test(c.name)));
    report.cells = all.map(c => c.name);
    const counted = new Map(all.map(c => [c.name, 0]));
    const attempts = new Map(all.map(c => [c.name, 0]));
    // Rounds outermost, so every cell gets its rows in turn; a void row is run again, up to VOID_RETRIES more.
    for (let round = 1; ; round++) {
      const due = all.filter(c => counted.get(c.name) < c.need && attempts.get(c.name) < c.need + VOID_RETRIES);
      if (!due.length) break;
      for (const cell of due) {
        if (counted.get(cell.name) >= cell.need) continue;
        attempts.set(cell.name, attempts.get(cell.name) + 1);
        const rep = attempts.get(cell.name);
        const desktop = cell.mode.startsWith('dedicated') ? 'dedicated' : 'shared';
        const row = {cell: cell.name, kind: cell.kind, mode: cell.mode, how: cell.how, rep, steps: []};
        report.rows.push(row);
        try {
          row.reset = await resetChrome();
          const pid = chrome.pid;
          const sky0 = await observe(desktop, pid);
          row.observed = frameOf(sky0);
          if (!browserObserved(sky0)) { row.problem = 'the first observation is not the browser window'; continue; }
          // The overlay opened through the engine, in the row's own mode.
          if (cell.kind === 'omnibox') {
            const k = await call(desktop, 'press_key', {pid, key: 'cmd+l'}, sky0); row.steps.push({key: answerKey({...k, route: k.meta?.inputRoute})}); await sleep(800);
            const t = await call(desktop, 'type_text', {pid, text: `${URL_}results-`}, sky0); row.steps.push({type: answerKey({...t, route: t.meta?.inputRoute})}); await sleep(800);
          } else if (cell.kind === 'permission') {
            const origin = await page.listen();
            const prev = page.lastReady()?.load ?? null;
            page.send(`goto:${origin}/perm`);
            row.origin = origin;
            if (!(await page.newLoad(prev, 12_000))) throw new Error('the /perm page did not load');
            // The prompt's window, waited for (up to 6 s), then settled.
            for (let i = 0; i < 60; i++) {
              const o = await ask({op: 'overlay', pid, window: winArr(sky0.window.frame)});
              if (o.popup) { row.promptAfterMs = (i + 1) * 100; break; }
              await sleep(100);
            }
            await sleep(800);
          }
          let sky = KINDS[cell.kind].overlay ? await observe(desktop, pid) : sky0;
          // The re-observation must be the browser window's, with the overlay over it: read again once if not.
          if (KINDS[cell.kind].overlay && !browserObserved(sky)) {
            row.reobserved = 'not the browser window';
            await sleep(500);
            sky = await observe(desktop, pid);
          }
          if (sky !== sky0) row.reobservedFrame = frameOf(sky);
          if (!browserObserved(sky)) { row.problem = 'the re-observation is not the browser window'; continue; }
          const tObs = Date.now();
          const wf = sky.window.frame;
          let ov = await ask({op: 'overlay', pid, window: winArr(wf)});
          if (KINDS[cell.kind].overlay && !ov.popup) {
            await sleep(500);
            ov = await ask({op: 'overlay', pid, window: winArr(wf)});
          }
          if (!ov.target) { row.problem = 'the observed window is not on screen'; continue; }
          row.targetWin = ov.target.n;
          row.overlayWin = ov.popup?.n ?? null;
          let pick = null;
          if (cell.kind === 'omnibox' || cell.kind === 'permission') {
            const pr = rect(ov.popup?.bounds);
            if (!pr) { row.problem = 'no overlay at the re-observation'; row.others = ov.others ?? null; continue; }
            row.overlay = {n: ov.popup.n, layer: ov.popup.layer, bounds: ov.popup.bounds, nodes: nodesIn(sky, pr).length};
            if (cell.kind === 'omnibox') {
              const bands = omniBands(sky, pr);
              const i = bands.findIndex((b, j) => j > 0 && /\/results-(alpha|beta)\b/.test(nodeLabel(b)));
              pick = i > 0 ? asPick(bands[i], {index: i, count: bands.length, path: pathOf(nodeLabel(bands[i]))}) : null;
            } else {
              const want = rep % 2 ? 'block' : 'allow';
              const re = want === 'allow' ? /^allow\b/i : /^(never allow|block|don.?t allow)\b/i;
              const buttons = nodesIn(sky, pr).filter(n => n.role === 'AXButton');
              pick = asPick(buttons.find(n => re.test(nodeLabel(n))), {want, buttons: buttons.map(nodeLabel)});
            }
            if (!pick) row.overlayNodes = nodesIn(sky, pr).slice(0, 40).map(n => [n.role, nodeLabel(n).slice(0, 60), winArr(n.frame)]);
          } else if (cell.kind === 'ordinary') {
            pick = asPick(pageButton(sky));
          } else {
            pick = asPick(toolbarNode(cell.kind === 'siteinfo' ? /^view site information$/i : /^tab search$/i)(sky));
            if (!pick) row.toolbar = sky.nodes.filter(x => big(x.frame) && x.frame.y < wf.y + 130).map(x => [x.role, nodeLabel(x).slice(0, 60)]).slice(0, 40);
            // A clean start: no window of Chrome's over the browser window, so one after the click is what it opened.
            if (ov.popup) { row.overlayBefore = {n: ov.popup.n, layer: ov.popup.layer, bounds: ov.popup.bounds}; row.problem = 'a window of Chrome\'s was over the browser window before the click'; continue; }
          }
          if (!pick) { row.problem = 'no item in the observation'; continue; }
          if (cell.how === 'element' && pick.token == null) { row.problem = 'the item has no token'; continue; }
          row.pick = pick;
          if (KINDS[cell.kind].overlay && cell.how === 'element') {
            // The element read as the engine's element click reads it first, by its recorded frame (no hit-test).
            row.elinfo = await ask({op: 'elinfo', pid, window: winArr(wf), frame: pick.frame, role: pick.role, own: false}, 20_000);
          }
          const ord = await ask({op: 'order'});
          const cover = pidOf('TextEdit');
          row.coverWin = (ord.windows ?? []).find(x => x.pid === cover)?.n ?? -1;
          const left = tObs + CLICK_AFTER_OBS_MS - Date.now(); if (left > 0) await sleep(left);
          const asn0 = await frontAsn();
          const fronting = sampleFront(FRONT_MS);
          const watchT0 = Date.now();
          const watching = watcher.ask({op: 'watch', pid, ms: WATCH_MS, target: row.targetWin, user: row.coverWin, skip: [], person: cover}, 20_000);
          await sleep(120);
          const mark = page.events.length;
          // The HID clock the engine's person-input checks read, just before the click and as it answers (#470).
          row.idleBefore = (await ask({op: 'idle'})).hid ?? null;
          const t0 = Date.now();
          row.clickAfterObsMs = t0 - tObs;
          const args = cell.how === 'click' ? {pid, ...toPixels(sky, pick.point)} : {pid, element: pick.token};
          const r = await call(desktop, 'click', args, sky);
          row.idleAfter = (await ask({op: 'idle'})).hid ?? null;
          const m = r.meta ?? {};
          row.answer = {ok: r.ok, errorName: r.errorName ?? null, message: r.message ?? null, note: r.note ?? null, route: m.inputRoute ?? null, engineMs: r.engineMs,
            posted: m.startedAt != null, elementClick: m.elementClick ?? null, pressRoute: m.pressRoute ?? null, pressRouteDeclined: m.pressRouteDeclined ?? null,
            foregroundReason: m.foregroundReason ?? null, foregroundRestored: m.foregroundRestored ?? null, delivery: m.delivery ?? null,
            pointerRefusal: m.pointerRefusal ?? null, overlayClick: m.overlayClick ?? null, popUpClick: m.popUpClick ?? null,
            stalePoint: m.stalePoint ? {reason: m.stalePoint.reason ?? null, verdict: m.stalePoint.verdict ?? null} : null,
            activationClickKind: m.activationClickKind ?? null, afterActionRepairs: m.afterActionRepairs ?? null};
          row.clickMs = r.wallMs;
          const wait = AFTER_CLICK_MS - (Date.now() - t0); if (wait > 0) await sleep(wait);
          const ev = page.events.slice(mark);
          const after = await ask({op: 'overlay', pid, window: winArr(wf)});
          const watch = await watching;
          const fr = await fronting;
          row.after = {loads: ev.filter(e => (e.type === 'ready' && !e.prerendering) || e.type === 'activated').map(e => `${e.origin}${e.path}`),
            page: [...new Set(ev.filter(e => /^(click|pointerdown|mousedown)$/.test(e.type)).map(e => `${e.type}:${e.id}`))],
            overlay: after.popup ? {n: after.popup.n, layer: after.popup.layer, bounds: after.popup.bounds} : null,
            // With no window of Chrome's over the browser window, its other windows (one listed behind it while it shows).
            others: after.popup ? undefined : (after.others ?? []).map(w => [w.n, w.layer, w.bounds])};
          // No overlay is evidence of nothing open only where the browser window was read after the click.
          if (!after.target) { row.problem = 'the observed window was not listed after the click'; continue; }
          row.front = {before: bundleOf(asn0), reads: fr.reads, off: fr.changes.filter(x => x[1] !== asn0).map(x => [x[0] - t0, bundleOf(x[1])]),
            end: bundleOf(fr.changes.at(-1)?.[1] ?? asn0)};
          row.front.transient = row.front.off.length > 0;
          row.front.endChanged = row.front.end !== row.front.before;
          row.front.failed = fr.failed;
          if (row.front.before !== 'com.apple.TextEdit') { row.problem = `the cover was not frontmost before the click (${row.front.before})`; continue; }
          if (fr.reads < 10) { row.problem = `the front read ${fr.reads} times`; continue; }
          // The watch must have listed the browser window and the cover together, and read the person's windows.
          const order0 = (watch.samples ?? []).find(x => Array.isArray(x[3]))?.[3] ?? [];
          if (row.coverWin < 0 || !order0.includes(row.targetWin) || !order0.includes(row.coverWin)) {
            row.problem = `the watch did not list the browser window and the cover (${row.targetWin}, ${row.coverWin})`; continue;
          }
          const ps = (watch.personSamples ?? []).filter(x => x[1] !== null || x[2] !== null);
          if (!ps.length) { row.problem = 'the person\'s windows did not read'; continue; }
          const fk = f => (Array.isArray(f) ? f.map(Math.round).join(',') : String(f));
          row.key = {samples: ps.length, changed: ps.some(x => fk(x[1]) !== fk(ps[0][1]) || fk(x[2]) !== fk(ps[0][2])), changes: ps.slice(1, 6)};
          const offset = t0 - watchT0;
          row.windows = {aboveAtStart: (watch.samples ?? [])[0]?.[2] === true, firstAbove: watch.firstAbove ?? null,
            firstAboveAfterClick: watch.firstAbove == null ? null : Math.round(watch.firstAbove - offset), aboveMs: watch.aboveMs ?? null, aboveAtEnd: watch.aboveAtEnd === true,
            appFirstAbove: watch.appFirstAbove ?? null, appFirstAboveAfterClick: watch.appFirstAbove == null ? null : Math.round(watch.appFirstAbove - offset),
            appAboveAtEnd: watch.appAboveAtEnd === true, appWins: [watch.appWinsFirst, watch.appWinsMax, watch.appWinsEnd], watchError: watch.error ?? null,
            samples: (watch.samples ?? []).slice(0, 12).map(s => [Math.round(s[0] - offset), s[2], s[4], s[5]])};
          if (row.windows.watchError) { row.problem = `the watch failed: ${row.windows.watchError}`; continue; }
          if (row.windows.aboveAtStart) { row.problem = 'the browser window was over the cover before the click'; continue; }
          if (cell.kind === 'omnibox') {
            const l = row.after.loads.find(x => /\/results/.test(x));
            row.effect = l ? (l.replace(/^https?:\/\/[^/]+/, '') === pick.path ? 'taken' : `wrongRow:${l.replace(/^https?:\/\/[^/]+/, '')}`) : row.after.overlay ? 'nothing' : 'dismissed';
          } else if (cell.kind === 'permission') {
            // The origin's permission state queried again after the click: a dismissed prompt rejects the request as Block
            // does, but leaves the state `prompt` (the review of 6c0acc11..0890d9ad, item 5).
            const pm = page.events.length;
            page.send('perm');
            let queried = null;
            for (let i = 0; i < 30 && queried == null; i++) {
              queried = page.events.slice(pm).find(e => e.type === 'perm' && (e.state || e.error)) ?? null;
              if (queried == null) await sleep(100);
            }
            const req = ev.find(e => e.type === 'req');
            row.permission = {state: queried?.state ?? null, queryError: queried?.error ?? null, request: req ? (req.ok ? 'granted' : req.error) : null};
            if (!queried?.state) { row.problem = 'the permission state did not read after the click'; continue; }
            const got = queried.state === 'granted' ? 'allow' : queried.state === 'denied' ? 'block' : null;
            row.effect = got == null ? (row.after.overlay ? 'nothing' : 'dismissed') : got === pick.want ? 'taken' : `wrongRow:${got}`;
          } else if (cell.kind === 'ordinary') {
            row.effect = ev.some(e => e.type === 'click' && e.id === 'b1') ? 'taken' : 'nothing';
          } else {
            const opened = (watch.appWinsMax ?? 0) > (watch.appWinsFirst ?? 0);
            row.effect = row.after.overlay ? 'taken' : opened ? 'openedClosed' : 'nothing';
          }
        } catch (error) {
          row.exception = String(error?.stack ?? error).slice(0, 1_200);
        } finally {
          if (measured(row)) counted.set(cell.name, counted.get(cell.name) + 1);
          save();
          const {elinfo, ...rest} = row;
          console.log(`ROW ${JSON.stringify({...rest, elinfo: elinfo && {by: elinfo.by, error: elinfo.error, found: elinfo.found, actions: elinfo.actions, axWindow: elinfo.axWindow,
            topLevel: elinfo.topLevel, ownWindowNumber: elinfo.ownWindowNumber, chain: elinfo.chain}})}`);
          const a = row.answer;
          const fails = measured(row) ? rowFailures(row, cell.bar) : [];
          log(`${label} ${row.cell} #${rep}: ${row.problem ?? row.exception?.split('\n')[0] ?? `${answerKey(a)} effect=${row.effect} raised=${row.windows?.firstAboveAfterClick ?? '-'}/${row.windows?.aboveAtEnd} front=${row.front?.transient}/${row.front?.endChanged} ms=${row.clickMs} overlay=${JSON.stringify(a?.overlayClick ?? null)} popUp=${JSON.stringify(a?.popUpClick ?? null)} note=${(a?.note ?? '').slice(0, 60)} ${fails.length ? `FAIL ${fails.join('; ')}` : 'ok'} msg=${(a?.message ?? '').slice(0, 120)}`}`);
        }
      }
    }
    return {report, finish};
  } catch (error) {
    // The stage failed: what ran is kept, and the judge counts the rows that are missing.
    report.problem = String(error?.stack ?? error).slice(0, 1_500);
    save();
    return {report, finish, failed: true};
  } finally {
    for (const c of Object.values(clients)) { try { c.close(); } catch {} }
    stopEngine();
    if (chrome && chrome.exitCode === null) chrome.kill('SIGTERM');
    tool?.end(); watcher?.end();
    page.close();
  }
}

/// The ordinary click's routes on main's engine, per mode, from the timing's main turns.
function mainRoutesFrom(turns) {
  const routes = {};
  for (const [label, rep] of Object.entries(turns)) {
    if (!label.startsWith('main')) continue;
    for (const r of rep?.rows ?? []) if (measured(r)) (routes[r.mode] ??= new Set()).add(routeKey(r));
  }
  return routes;
}

function judge(out) {
  const read = name => { try { return JSON.parse(fs.readFileSync(join(out, name, 'results.json'), 'utf8')); } catch { return null; } };
  const cellsReport = read('cells');
  const turns = Object.fromEntries(TIMING_TURNS.map(t => [t, read(`timing-${t}`)]));
  const mainRoutes = mainRoutesFrom(turns);
  const judged = cellsReport ? judgeCells(cellsReport.rows ?? [], cells(), mainRoutes) : [];
  const controlReport = read('control-main');
  const control = controlReport ? judgeCells(controlReport.rows ?? [], controlCells()) : [];
  const timing = {};
  for (const mode of MODES) {
    const ms = who => TIMING_TURNS.filter(t => t.startsWith(who)).flatMap(t => (turns[t]?.rows ?? []).filter(r => r.mode === mode && measured(r) && r.effect === 'taken').map(r => r.clickMs));
    const engineMs = who => TIMING_TURNS.filter(t => t.startsWith(who)).flatMap(t => (turns[t]?.rows ?? []).filter(r => r.mode === mode && measured(r)).map(r => r.answer?.engineMs));
    timing[mode] = {main: {n: ms('main').length, clickMs: p50(ms('main')), engineMs: p50(engineMs('main'))},
      branch: {n: ms('branch').length, clickMs: p50(ms('branch')), engineMs: p50(engineMs('branch'))},
      turns: Object.fromEntries(TIMING_TURNS.map(t => [t, p50((turns[t]?.rows ?? []).filter(r => r.mode === mode && measured(r)).map(r => r.clickMs))])),
      mainRoutes: [...(mainRoutes[`${mode}`] ?? [])]};
  }
  const failures = [];
  if (!cellsReport) failures.push('the cells did not report');
  for (const s of judged) if (!s.pass) failures.push(`${s.cell}: ${s.counted < s.need ? `counted ${s.counted} of ${s.need}` : s.failing}`);
  for (const mode of MODES) if (!mainRoutes[mode]?.size) failures.push(`no ordinary click measured on main's engine in ${mode}`);
  const report = {issue: 470, engine: cellsReport?.engine ?? null, chrome: cellsReport?.chrome ?? null, macOS: cellsReport?.macOS ?? null, image: cellsReport?.image ?? null,
    commit: cellsReport?.commit ?? null, mainEngine: turns['main-1']?.engine ?? null, cells: judged, control, timing, failures, result: failures.length ? 'FAIL' : 'PASS'};
  const lines = [`# overlay-element (#470): ${report.result}`, '',
    `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; main's: ${report.mainEngine?.engineVersion ?? '?'} build ${String(report.mainEngine?.build ?? '?').slice(0, 12)}`,
    `- ${report.chrome ?? 'Chrome ?'}; ${report.macOS ?? ''}; image ${report.image ?? '?'}; commit ${report.commit ?? '?'}`, '',
    ...renderCells(judged), '',
    '## The ordinary element click, main\'s engine against this one (#192; turns main, branch, main, branch; reported, never gated)', '',
    '| mode | main clickMs p50 (n) | branch clickMs p50 (n) | branch − main | engineMs p50 main / branch | per turn | main\'s routes |',
    '|---|---|---|---|---|---|---|'];
  for (const mode of MODES) {
    const t = timing[mode];
    const diff = Number.isFinite(t.main.clickMs) && Number.isFinite(t.branch.clickMs) ? t.branch.clickMs - t.main.clickMs : '-';
    const eng = v => (Number.isFinite(v) ? Math.round(v * 10) / 10 : '-');
    lines.push(`| ${mode} | ${t.main.clickMs ?? '-'} (${t.main.n}) | ${t.branch.clickMs ?? '-'} (${t.branch.n}) | ${diff} | ${eng(t.main.engineMs)} / ${eng(t.branch.engineMs)} | ${TIMING_TURNS.map(x => `${x} ${t.turns[x] ?? '-'}`).join(', ')} | ${t.mainRoutes.join('; ') || '-'} |`);
  }
  lines.push('', '## Main\'s engine on the dedicated-mode coordinate clicks on the toolbar\'s bubble buttons (reported, never gated)', '',
    ...(control.length ? renderCells(control) : ['- not run']));
  if (failures.length) lines.push('', '## Failures', '', ...failures.map(f => `- ${f}`));
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(join(out, 'report.md'), text);
  process.stdout.write(text);
  return failures.length ? 1 : 0;
}

export async function main(argv = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {out: {type: 'string'}, label: {type: 'string'}, only: {type: 'string'}}});
  const mode = positionals[0];
  if (!['cells', 'timing', 'control', 'judge'].includes(mode) || !values.out || (mode === 'timing' && !values.label)) {
    console.error('usage: overlay-element-hosted.mjs cells|timing|control|judge --out <dir> [--label main-<n>|branch-<n>] [--only <re,re>]');
    return 2;
  }
  if (mode === 'judge') return judge(values.out);
  assertGithubHosted(process.env, process.platform, 'the overlay-element cells');
  const only = values.only?.split(',').map(s => s.trim()).filter(Boolean).map(s => new RegExp(s));
  const label = mode === 'timing' ? values.label : mode === 'control' ? 'control-main' : 'cells';
  const cellList = mode === 'timing' ? timingCells() : mode === 'control' ? controlCells() : cells();
  const render = rep => `# overlay-element (#470) ${label}: ${rep.result ?? '?'}\n\n${renderCells(judgeCells(rep.rows ?? [], cellList)).join('\n')}\n`;
  const ran = await session({label, cellList, out: values.out, only});
  if (ran.failed) console.error(`overlay-element ${label}: ${ran.report.problem}`);
  return ran.finish(ran.failed ? 2 : 0, render);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
  // Chrome's and the tools' handles are ended above; a straggler does not hold the gate open.
  setTimeout(() => process.exit(), 10_000).unref();
}
