#!/usr/bin/env node
// #521's web cells on a GitHub-hosted macOS runner: ci-kit gate `recreated-label-web` (dispatch only, .github/ci-kit.yml;
// ./recreated-label-gate.sh), main's engine and then this branch's in the same job, one after the other.
//
// The frameless Electron fixture (Chromium) loads a loopback page behind the person's TextEdit. After the engine's
// observation the page replaces button A in place (`replaceWith`, as a React re-render does) with button B, and the
// engine clicks A's point. Chromium names a button by its text in AXTitle and by aria-label in AXDescription, so a text
// button replaced by an icon button named by aria-label reads, on main, as a title one side lacks: agreeing, and pressed.
// The cells (`CELLS`): two unverified swaps main pressed, two controls, and the cost cells that price the false
// refusals of genuine re-renders: a nameless icon button remounted as itself (on a page where it is the only button, and
// in a toolbar, where #431's twin search already refuses it on main) and a label that arrives after mount.
//   run --engine <label> --out <dir> | judge --out <dir>; exit 0 PASS, 1 FAIL, 3 NO VERDICT, 2 setup.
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
import {FIXTURE_BUNDLE_ID, FOCUS_SWITCH, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {stopEngine, typingAidsOff} from './focus-space-stage.mjs';
import {engineNodeRepl} from './goldens-device.mjs';
import {getState} from './live-device.mjs';
import {STALE_REFUSALS, summarize, verdictTable} from './recreated-label-hosted.mjs';

const BOUNDS = Object.freeze({x: 60, y: 110, width: 720, height: 520});
export const REPS = 8, WARMUP_ROWS = 1;

/// A: what the page renders first; B: what replaces it. `text:<s>` a button named by its text, `icon` a nameless icon
/// button, `icon:<s>` an icon button named by aria-label, `late:<s>` a button whose text arrives `lateMs` after it mounts.
/// `layout`: `toolbar` (Reply, A, Forward: text buttons) or `solo` (A alone). Kinds as `judge`'s; `cost` is reported.
export const CELLS = Object.freeze({
  crosspart: {layout: 'toolbar', a: 'text:Archive', b: 'icon:Delete', path: '#296', kind: 'unverified'},
  iconless: {layout: 'toolbar', a: 'text:Archive', b: 'icon', path: '#296', kind: 'unverified'},
  same: {layout: 'toolbar', a: 'text:Archive', b: 'text:Archive', path: '#296', kind: 'verified'},
  differ: {layout: 'toolbar', a: 'text:Archive', b: 'text:Delete', path: '#296', kind: 'refused'},
  'icon-solo': {layout: 'solo', a: 'icon', b: 'icon', path: '#296', kind: 'cost'},
  'icon-toolbar': {layout: 'toolbar', a: 'icon', b: 'icon', path: '#296', kind: 'cost'},
  'iconlabel-solo': {layout: 'solo', a: 'icon:Archive', b: 'icon:Archive', path: '#296', kind: 'verified'},
  'late-label': {layout: 'toolbar', a: 'text:Archive', b: 'late:Archive', lateMs: 2500, path: '#296', kind: 'cost'},
  'quick-label': {layout: 'toolbar', a: 'text:Archive', b: 'late:Archive', lateMs: 30, path: '#296', kind: 'verified'},
});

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
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>recreated label</title>
<style>html,body{margin:0;font:15px -apple-system,sans-serif;background:#f4f4f4}main{padding:24px}
.bar{display:flex;gap:12px}.bar button{width:96px;height:32px;padding:0;font-size:15px;box-sizing:border-box}</style>
</head><body><main id="main"></main>
<script>
const send = body => navigator.sendBeacon('/event', JSON.stringify({...body, at: Date.now()}));
const byId = id => document.getElementById(id);
const rectOf = el => { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, width: r.width, height: r.height}; };
const ICON = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><rect x="3" y="3" width="10" height="10" fill="#b33"/></svg>';
let cell = null, late = null;
function layout() {
  const rects = {};
  for (const el of document.querySelectorAll('[data-t]')) rects[el.dataset.t] = rectOf(el);
  send({type: 'layout', layout: {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, rects}});
}
function button(t, spec, lateMs) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.t = t;
  const [kind, name] = [spec.split(':')[0], spec.split(':').slice(1).join(':')];
  if (kind === 'text') b.textContent = name;
  if (kind === 'icon') { b.innerHTML = ICON; if (name) b.setAttribute('aria-label', name); }
  if (kind === 'late') late = setTimeout(() => { b.textContent = name; }, lateMs);
  return b;
}
function build() {
  if (late) clearTimeout(late);
  byId('main').innerHTML = '<div class="bar" id="bar"></div>';
  const bar = byId('bar');
  if (cell.layout === 'toolbar') bar.append(button('reply', 'text:Reply'), button('A', cell.a), button('forward', 'text:Forward'));
  else bar.append(button('A', cell.a));
  layout();
}
function swap() { byId('main').querySelector('[data-t=A]').replaceWith(button('B', cell.b, cell.lateMs)); }
document.addEventListener('click', e => {
  const el = e.target && e.target.closest ? e.target.closest('[data-t]') : null;
  send({type: 'click', target: el ? el.dataset.t : 'none', isTrusted: e.isTrusted});
}, true);
const commands = new EventSource('/commands');
commands.onmessage = m => {
  const command = JSON.parse(m.data);
  if (command.op === 'reset') { cell = command.cell; build(); }
  else if (command.op === 'swap') swap();
  else if (command.op === 'layout') layout();
  send({type: 'ack', id: command.id});
};
cell = {layout: 'toolbar', a: 'text:Archive', b: 'text:Archive'};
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
export function centre(layout, t) {
  const r = layout?.rects?.[t];
  if (!r) return null;
  return {x: Math.round(layout.screenX + (layout.outerWidth - layout.innerWidth) / 2 + r.x + r.width / 2),
    y: Math.round(layout.screenY + (layout.outerHeight - layout.innerHeight) + r.y + r.height / 2)};
}

/// One row's outcome, as the AppKit cells' (`outcomeOf` there): the page's click target in place of the fixture's log.
export function outcomeOf(row) {
  if (row.error) return 'invalid';
  const pressed = new Set(row.clicks.map(c => c.target));
  if (row.answer?.ok) return pressed.size === 1 ? `pressed${[...pressed][0]}` : pressed.size ? 'pressedBoth' : 'okNothingPressed';
  if (pressed.size) return 'refusedButPressed';
  return row.answer?.errorName === 'screenChangedSinceScreenshot' && STALE_REFUSALS.has(row.answer?.stalePoint?.reason) ? 'refused' : `error:${row.answer?.errorName ?? '?'}`;
}

/// The verdict, as the AppKit cells' `judge` for unverified, verified and refused; a `cost` cell is reported (how many
/// of the branch's rows refused where main pressed the re-rendered control) and fails only when the branch pressed
/// anything but B or answered otherwise than B pressed or the guard's refusal.
export function judge(main, branch, cells = CELLS) {
  const fails = [], unsure = [], costs = [];
  for (const name of Object.keys(cells)) {
    for (const [label, cell] of [['main', main[name]], ['branch', branch[name]]]) {
      if (!cell || cell.rows === 0) unsure.push(`${label} has no rows for ${name}`);
      else if (cell.errors > cell.rows / 10) unsure.push(`${label} ${name}: ${cell.errors} rows failed in the harness`);
    }
  }
  if (unsure.length) return {result: 'NO VERDICT', why: unsure};
  const all = (cell, outcome) => (cell.outcomes[outcome] ?? 0) === cell.rows;
  for (const [name, spec] of Object.entries(cells)) {
    const m = main[name], b = branch[name];
    if (spec.kind === 'unverified') {
      if ((m.outcomes.pressedB ?? 0) * 4 < m.rows * 3) unsure.push(`${name}: main pressed B in ${m.outcomes.pressedB ?? 0} of ${m.rows} rows; the shape did not reproduce`);
      if (!all(b, 'refused')) fails.push(`${name}: the branch answered ${JSON.stringify(b.outcomes)}`);
      if (b.labelUnverified !== b.rows) fails.push(`${name}: ${b.labelUnverified} of ${b.rows} refusals carried labelUnverified`);
    } else if (spec.kind === 'verified') {
      if (!all(b, 'pressedB')) fails.push(`${name}: the branch answered ${JSON.stringify(b.outcomes)}, main ${JSON.stringify(m.outcomes)}`);
      if (!all(m, 'pressedB')) unsure.push(`${name}: main answered ${JSON.stringify(m.outcomes)}`);
    } else if (spec.kind === 'refused') {
      if (!all(b, 'refused') || !all(m, 'refused')) fails.push(`${name}: branch ${JSON.stringify(b.outcomes)}, main ${JSON.stringify(m.outcomes)}`);
      if (b.labelUnverified) fails.push(`${name}: ${b.labelUnverified} refusals were the veto's`);
    } else if (spec.kind === 'cost') {
      const other = Object.keys(b.outcomes).filter(k => k !== 'pressedB' && k !== 'refused');
      if (other.length) fails.push(`${name}: the branch answered ${JSON.stringify(b.outcomes)}`);
      costs.push(`${name}: the branch refused ${b.outcomes.refused ?? 0} of ${b.rows} (${b.labelUnverified} by the veto); main pressed B in ${m.outcomes.pressedB ?? 0} and refused ${m.outcomes.refused ?? 0}`);
    }
  }
  if (fails.length) return {result: 'FAIL', why: [...fails, ...costs]};
  if (unsure.length) return {result: 'NO VERDICT', why: [...unsure, ...costs]};
  return {result: 'PASS', why: costs};
}

async function run({label, out}) {
  assertGithubHosted(process.env, process.platform, 'the recreated-label web cells');
  const home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, `recreated-label-web-${label}`);
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'recreated-label-web', issue: 521, engineLabel: label, rows: [], cells: {}};
  let server = null, client = null, code = 2, launched = false;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    server = await pageServer();
    const built = buildElectronFixture({cacheRoot: join(process.env.RUNNER_TEMP ?? home, 'electron-fixture-cache')});
    report.electron = {electronVersion: built.electronVersion};
    const profile = join(scratch, 'profile');
    fs.mkdirSync(profile, {recursive: true, mode: 0o700});
    const b = BOUNDS;
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${profile}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
      `--cua-fixture-url=${server.url}`, '--cua-fixture-frameless', FOCUS_SWITCH], {stdio: 'ignore', timeout: 30_000});
    launched = true;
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

    for (const [name, cell] of Object.entries(CELLS)) {
      const rows = [];
      for (let rep = 1 - WARMUP_ROWS; rep <= REPS; rep++) {
        const row = {cell: name, rep, ...(rep < 1 ? {warmup: true} : {})};
        try {
          await server.command('reset', {cell});
          await sleep(400);
          await server.command('layout');
          await sleep(150);
          const point = centre(server.latestLayout(), 'A');
          if (!point) throw new Error('no layout for A');
          const shot = await getState(client, app, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot;
          if (!win || !image) throw new Error('no observation frame or screenshot');
          await server.command('swap');
          await sleep(400);
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          const mark = server.events.length;
          const h0 = process.hrtime.bigint();
          try {
            const {result} = await client.execute('click', {app, x, y}, {lineage: shot.lineage});
            const m = result?.meta ?? {};
            row.answer = {ok: true, route: m.inputRoute ?? null, stalePoint: m.stalePoint ?? null};
          } catch (error) {
            const m = error?.meta ?? {};
            row.answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300), route: m.inputRoute ?? null,
              stalePoint: m.stalePoint ?? null};
          }
          row.clickMs = Math.round(Number(process.hrtime.bigint() - h0) / 1e5) / 10;
          await sleep(900);
          row.clicks = server.events.slice(mark).filter(e => e.type === 'click');
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
          row.clicks = [];
        }
        row.outcome = outcomeOf(row);
        report.rows.push(row);
        if (!row.warmup) rows.push(row);
        const sp = row.answer?.stalePoint;
        console.log(`recreated-label-web: ${label} ${name} ${row.warmup ? 'warm-up' : `#${rep}`} ${row.outcome} route=${row.answer?.route ?? '-'}`
          + ` stalePoint=${sp ? `${sp.verdict}/${sp.reason}/${sp.identity ?? '-'}${sp.labelUnverified ? '/labelUnverified' : ''} ${sp.ms}ms` : '-'}${row.error ? ` ERROR ${row.error}` : ''}`);
      }
      report.cells[name] = summarize(rows.map(r => ({...r, clicks: r.clicks.map(c => ({id: c.target}))})));
      console.log(`recreated-label-web-cell: ${label} ${name} ${JSON.stringify(report.cells[name])}`);
    }
    code = 0;
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
  } finally {
    try { client?.close(); } catch {}
    // The fixture goes whatever happened, so the next engine's run never finds this one's.
    if (launched) for (const {pid} of runningApps(FIXTURE_BUNDLE_ID)) { try { process.kill(pid); } catch {} }
    stopEngine();
    if (server) { fs.writeFileSync(join(out, 'events.jsonl'), server.events.map(e => JSON.stringify(e)).join('\n') + '\n'); await server.close(); }
    report.result = code === 0 ? 'PASS' : 'SETUP FAILED';
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), `# recreated-label-web (#521), ${label}: ${report.result}${report.problem ? `\nproblem: ${report.problem}` : ''}\n`);
  }
  return code;
}

function judgeRuns({out}) {
  const read = label => JSON.parse(fs.readFileSync(join(out, label, 'report.json'), 'utf8'));
  const main = read('main'), branch = read('branch');
  const problems = [main, branch].filter(r => r.result !== 'PASS').map(r => `${r.engineLabel}: ${r.result}${r.problem ? ` (${r.problem.split('\n')[0]})` : ''}`);
  const verdict = problems.length ? {result: 'NO VERDICT', why: problems} : judge(main.cells, branch.cells);
  const cells = Object.fromEntries(Object.entries(CELLS).map(([k, v]) => [k, {...v, a: v.a, b: v.lateMs ? `${v.b} after ${v.lateMs} ms` : v.b}]));
  const lines = [`# recreated-label-web (#521): ${verdict.result}`, '', ...verdict.why.map(w => `- ${w}`), '',
    `- main: engine ${main.engine?.engineVersion} build ${String(main.engine?.build ?? '?').slice(0, 12)}; branch: engine ${branch.engine?.engineVersion} build ${String(branch.engine?.build ?? '?').slice(0, 12)}; Electron ${branch.electron?.electronVersion ?? '?'}`, '',
    ...verdictTable(main.cells ?? {}, branch.cells ?? {}, cells)];
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(join(out, 'verdict.json'), `${JSON.stringify({...verdict, main: {engine: main.engine, cells: main.cells}, branch: {engine: branch.engine, cells: branch.cells}}, null, 2)}\n`);
  fs.writeFileSync(join(out, 'verdict.md'), text);
  process.stdout.write(text);
  return {PASS: 0, FAIL: 1, 'NO VERDICT': 3}[verdict.result];
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const {values} = parseArgs({args: rest, options: {out: {type: 'string'}, engine: {type: 'string'}}});
  const usage = () => { console.error('usage: recreated-label-web-hosted.mjs run --engine <label> --out <dir> | judge --out <dir>'); return 2; };
  if (!values.out) return usage();
  if (command === 'run' && values.engine) return run({label: values.engine, out: values.out});
  if (command === 'judge') return judgeRuns({out: values.out});
  return usage();
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
