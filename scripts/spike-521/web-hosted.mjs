#!/usr/bin/env node
// Spike #521 (not for merge): the web cell. The frameless Electron fixture (Chromium; a background click takes #282's
// element route, whose press gate is `stalePointPressVerdict`) loads a loopback page behind the person's TextEdit: a
// toolbar of fixed-size text buttons, Reply, A and Forward. After the engine's observation the page replaces A in place
// (`replaceWith`, as a React re-render does) with B; the engine then clicks A's point. Variants by what A and B carry:
//   crosspart   A "Archive" by its text (AXTitle); B an icon button named "Delete" by aria-label (AXDescription)
//   iconless    A "Archive"; B an icon button with no name at all
//   same        A "Archive"; B "Archive" (a genuine re-render: the label verifies)
//   differ      A "Archive"; B "Delete" by its text (the label verifies a difference: main refuses)
//   node scripts/spike-521/web-hosted.mjs --out <dir>   (HOME the disposable home holding the approved engine)
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {FIXTURE_BUNDLE_ID, FOCUS_SWITCH, buildElectronFixture} from '../native-matrix/fixtures/electron-fixture.mjs';
import {stopEngine, typingAidsOff} from '../native-matrix/focus-space-stage.mjs';
import {engineNodeRepl} from '../native-matrix/goldens-device.mjs';
import {getState} from '../native-matrix/live-device.mjs';

const BOUNDS = Object.freeze({x: 60, y: 110, width: 720, height: 520});
const REPS = Number(process.env.SPIKE521_REPS ?? 5);
export const VARIANTS = {
  crosspart: {expect: 'replacement pressed (title one side, description the other)'},
  iconless: {expect: 'replacement pressed (title one side, none the other)'},
  same: {expect: 'kept, B pressed (the label verifies)'},
  differ: {expect: 'refused nodeGone'},
};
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
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>spike 521</title>
<style>html,body{margin:0;font:15px -apple-system,sans-serif;background:#f4f4f4}main{padding:24px}
.bar{display:flex;gap:12px}.bar button{width:96px;height:32px;padding:0;font-size:15px;box-sizing:border-box}</style>
</head><body><main id="main"></main>
<script>
const send = body => navigator.sendBeacon('/event', JSON.stringify({...body, at: Date.now()}));
const byId = id => document.getElementById(id);
const rectOf = el => { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, width: r.width, height: r.height}; };
let variant = 'crosspart';
function layout() {
  const rects = {};
  for (const el of document.querySelectorAll('[data-t]')) rects[el.dataset.t] = rectOf(el);
  send({type: 'layout', layout: {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, rects}});
}
function button(t, html, label) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.t = t;
  b.innerHTML = html;
  if (label) b.setAttribute('aria-label', label);
  return b;
}
function build() {
  byId('main').innerHTML = '<div class="bar" id="bar"></div>';
  const bar = byId('bar');
  bar.append(button('reply', 'Reply'), button('A', 'Archive'), button('forward', 'Forward'));
  layout();
}
function swap() {
  const icon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><rect x="3" y="3" width="10" height="10" fill="#b33"/></svg>';
  const b = variant === 'crosspart' ? button('B', icon, 'Delete') : variant === 'iconless' ? button('B', icon)
    : variant === 'same' ? button('B', 'Archive') : button('B', 'Delete');
  byId('main').querySelector('[data-t=A]').replaceWith(b);
  layout();
}
document.addEventListener('click', e => {
  const el = e.target && e.target.closest ? e.target.closest('[data-t]') : null;
  send({type: 'click', target: el ? el.dataset.t : 'none', isTrusted: e.isTrusted});
}, true);
const commands = new EventSource('/commands');
commands.onmessage = m => {
  const command = JSON.parse(m.data);
  if (command.op === 'reset') { variant = command.variant; build(); }
  else if (command.op === 'swap') swap();
  else if (command.op === 'layout') layout();
  send({type: 'ack', id: command.id, present: [...document.querySelectorAll('[data-t]')].map(el => el.dataset.t)});
};
build();
addEventListener('load', () => setTimeout(() => send({type: 'load'}), 300));
addEventListener('resize', layout);
</script></body></html>
`;

async function pageServer() {
  const events = [];
  let stream = null;
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(PAGE);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/commands') {
      response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive'});
      response.write(': open\n\n');
      stream = response;
      request.on('close', () => { if (stream === response) stream = null; });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/event') {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 65_536) body += chunk; });
      request.on('end', () => {
        try { events.push({...JSON.parse(body), receivedAt: Date.now()}); } catch {}
        response.writeHead(204);
        response.end();
      });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const command = async (op, extra = {}) => {
    const id = randomBytes(6).toString('hex');
    await waitFor(() => stream, 'the page holds no command stream', 10_000);
    stream.write(`data: ${JSON.stringify({id, op, ...extra})}\n\n`);
    return waitFor(() => events.find(e => e.type === 'ack' && e.id === id), `the page did not answer ${op}`, 10_000);
  };
  const latestLayout = () => events.filter(e => e.type === 'layout').at(-1)?.layout ?? null;
  return {url: `http://127.0.0.1:${server.address().port}/`, events, command, latestLayout,
    close: () => new Promise(resolve => { stream?.end(); server.close(resolve); server.closeAllConnections(); })};
}

/// The centre of control `t` in global screen points (the frameless window's page starts at its top-left).
function centre(layout, t) {
  const r = layout?.rects?.[t];
  if (!r) return null;
  return {x: Math.round(layout.screenX + (layout.outerWidth - layout.innerWidth) / 2 + r.x + r.width / 2),
    y: Math.round(layout.screenY + (layout.outerHeight - layout.innerHeight) + r.y + r.height / 2)};
}
const compact = n => (n ? {role: n.role ?? null, title: n.title ?? null, description: n.description ?? null, frame: n.frame ?? null} : null);

function verdictOf(row) {
  if (row.error) return 'invalid';
  const clicked = new Set(row.clicks.map(c => c.target));
  if (row.answer?.ok) return clicked.has('B') ? 'replacement-pressed' : clicked.size ? `ok-clicked-${[...clicked].join('+')}` : 'ok-nothing-clicked';
  return clicked.size ? 'refused-but-clicked' : `refused ${row.answer?.stalePoint?.reason ?? row.answer?.errorName ?? '?'}`;
}

async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: web-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'spike 521 web');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'spike-521-web');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'spike-521-web', issue: 521, rows: [], variants: {}};
  let server = null, client = null, code = 2;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    server = await pageServer();
    const built = buildElectronFixture({cacheRoot: join(scratch, 'electron-fixture-cache')});
    report.electron = {electronVersion: built.electronVersion};
    const profile = join(scratch, 'profile');
    fs.mkdirSync(profile, {recursive: true, mode: 0o700});
    const b = BOUNDS;
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${profile}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
      `--cua-fixture-url=${server.url}`, '--cua-fixture-frameless', FOCUS_SWITCH], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => server.events.some(e => e.type === 'load'), 'the page did not load in the fixture', 180_000);
    await waitFor(() => runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the fixture did not register');
    const app = built.appPath;
    typingAidsOff();
    const person = join(scratch, 'person.txt');
    fs.writeFileSync(person, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', person], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come to the front');
    await sleep(2_000);
    stopEngine();
    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    client = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath});
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    await getState(client, app, screenshots);  // the enablement, outside every row
    await sleep(4_500);

    for (const variant of Object.keys(VARIANTS)) {
      const rows = [];
      for (let rep = 0; rep <= REPS; rep++) {  // rep 0: a warm-up row, never scored
        const row = {variant, rep, ...(rep === 0 ? {warmup: true} : {})};
        try {
          await server.command('reset', {variant});
          await sleep(400);
          await server.command('layout');
          await sleep(150);
          const point = centre(server.latestLayout(), 'A');
          if (!point) throw new Error('no layout for A');
          const shot = await getState(client, app, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot;
          if (!win || !image) throw new Error('no observation frame or screenshot');
          if (rep === 1) {
            const nodes = Array.isArray(shot.nodes) ? shot.nodes : [];
            row.observed = {nodeCount: nodes.length, buttons: nodes.filter(n => n.role === 'AXButton').map(compact)};
          }
          await server.command('swap');
          await sleep(400);
          if (rep === 1) {
            const after = (await client.execute('get_app_state', {app, includeScreenshot: false})).result;
            row.observedAfter = {buttons: (Array.isArray(after?.nodes) ? after.nodes : []).filter(n => n.role === 'AXButton').map(compact)};
          }
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          const mark = server.events.length;
          try {
            const {result} = await client.execute('click', {app, x, y}, {lineage: shot.lineage});
            const m = result?.meta ?? {};
            row.answer = {ok: true, route: m.inputRoute ?? null, pressRoute: m.pressRoute ?? null, elementClick: m.elementClick ?? null, stalePoint: m.stalePoint ?? null};
          } catch (error) {
            const m = error?.meta ?? {};
            row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300), route: m.inputRoute ?? null,
              stalePoint: m.stalePoint ?? null};
          }
          await sleep(900);
          row.clicks = server.events.slice(mark).filter(e => e.type === 'click');
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
          row.clicks = [];
        }
        row.verdict = verdictOf(row);
        report.rows.push(row);
        if (!row.warmup) rows.push(row);
        const sp = row.answer?.stalePoint;
        console.log(`spike521-web: ${variant} ${row.warmup ? 'warm-up' : `#${rep}`} ${row.verdict} ok=${row.answer?.ok} route=${row.answer?.route ?? '-'}`
          + ` stalePoint=${sp ? `${sp.verdict}/${sp.reason}/${sp.identity ?? '-'}/${sp.recordedRole ?? '-'}/${sp.hitRole ?? '-'}` : '-'}`
          + ` clicks=${row.clicks.map(c => c.target).join(',') || '-'}${row.error ? ` ERROR ${row.error}` : ''}`);
        if (row.observed) console.log(`spike521-web: ${variant} observed ${JSON.stringify(row.observed)}`);
        if (row.observedAfter) console.log(`spike521-web: ${variant} observed after the swap ${JSON.stringify(row.observedAfter)}`);
      }
      const tally = {}, reasons = {};
      for (const r of rows) {
        tally[r.verdict] = (tally[r.verdict] ?? 0) + 1;
        const sp = r.answer?.stalePoint;
        const k = sp ? `${sp.verdict}/${sp.reason}/${sp.identity ?? '-'}` : 'none';
        reasons[k] = (reasons[k] ?? 0) + 1;
      }
      report.variants[variant] = {...VARIANTS[variant], tally, reasons};
      console.log(`spike521-web-variant: ${variant} ${JSON.stringify(report.variants[variant])}`);
    }
    code = 0;
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
  } finally {
    try { client?.close(); } catch {}
    stopEngine();
    if (server) { fs.writeFileSync(join(out, 'events.jsonl'), server.events.map(e => JSON.stringify(e)).join('\n') + '\n'); await server.close(); }
    report.result = code === 0 ? 'DONE' : 'SETUP FAILED';
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    const md = [`# spike 521 web: ${report.result}; engine ${report.engine?.engineVersion ?? '?'}; Electron ${report.electron?.electronVersion ?? '?'}`,
      ...(report.problem ? [`problem: ${report.problem}`] : []), '', '| variant | predicted on main | rows | guard verdicts |', '|---|---|---|---|',
      ...Object.entries(report.variants).map(([k, v]) => `| ${k} | ${v.expect} | ${Object.entries(v.tally).map(([a, n]) => `${a} ${n}`).join(', ')} | ${Object.entries(v.reasons).map(([a, n]) => `${a} ${n}`).join(', ')} |`), ''].join('\n');
    fs.writeFileSync(join(out, 'report.md'), md);
    process.stdout.write(md);
  }
  return code;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
