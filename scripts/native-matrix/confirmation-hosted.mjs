#!/usr/bin/env node
// The confirmation cells (#665) on a GitHub-hosted macOS runner: ci-kit gate `confirmation` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here. The
// Electron fixture, frameless (as MAWS and Discord draw their own title bar, so a background click takes #282's element
// route or the page press rather than route 3) and its window its app's key window, loads a loopback page (PAGE) behind
// the person's TextEdit; the engine's own client, in shared mode, drives it, and the page beacons what it saw.
//   (a) a tab that removes itself on click, and a div with a handler that does (the page press), each clicked at its
//       point: clickUnconfirmed with targetGone "removed", the click seen by the page. Controls: a tab that selects
//       itself, a plain button and a counting div, each success.
//   (b) set_value into a field the page replaces as its value arrives: valueUnconfirmed with targetGone "replaced", the
//       value in the new field. Control: a plain field, success.
//   (c) type_text into an empty contenteditable (`<p><br></p>`, read as "\n"): success, confirmed, `emptyLine`. Controls:
//       an empty contenteditable with no line, one holding text, and a textarea, each success.
// Each cell runs REPS times from a fresh page (the page's `reset`).
//
//   node scripts/native-matrix/confirmation-hosted.mjs --out <dir>
// Writes <dir>/report.json, report.md and events.jsonl. Exit 0 PASS, 1 FAIL, 2 when the stage failed.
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
import {targetPoint} from './page-press-hosted.mjs';

const BOUNDS = Object.freeze({x: 60, y: 110, width: 720, height: 620});
const REPS = 2;
export const WRITTEN = 'hello from cua', TYPED = 'hello cua', EDITOR_TEXT = 'some text';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(100);
  }
}

// Every cell: how it acts (`click` at the target's point, `set` by its token, `type` after the page focuses it), what
// the engine must answer, and what the page must hold after. `gone` names the targetGone the answer carries (none: the
// key must be absent).
export const CELLS = Object.freeze({
  tabClose: {act: 'click', answer: {errorName: 'clickUnconfirmed', targetGone: 'removed'}, page: {present: false}},
  closeDiv: {act: 'click', answer: {errorName: 'clickUnconfirmed', targetGone: 'removed'}, page: {present: false}},
  tabPlain: {act: 'click', answer: {ok: true}, page: {selected: 'tabPlain'}},
  plainButton: {act: 'click', answer: {ok: true}, page: {count: 1}},
  countDiv: {act: 'click', answer: {ok: true}, page: {count: 1}},
  composer: {act: 'set', name: 'Composer', answer: {errorName: 'valueUnconfirmed', targetGone: 'replaced'}, page: {field: 'composerNext', equals: WRITTEN}},
  plainField: {act: 'set', name: 'Plain field', answer: {ok: true}, page: {field: 'plainField', equals: WRITTEN}},
  editor: {act: 'type', name: 'Empty editor', answer: {ok: true, emptyLine: true}, before: '\n', page: {field: 'editor', equals: TYPED}},
  editorBare: {act: 'type', name: 'Bare editor', answer: {ok: true}, page: {field: 'editorBare', equals: TYPED}},
  editorText: {act: 'type', name: 'Text editor', answer: {ok: true}, page: {field: 'editorText', equals: EDITOR_TEXT + TYPED}},
  plainArea: {act: 'type', name: 'Plain area', answer: {ok: true}, page: {field: 'plainArea', equals: TYPED}},
});

export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>confirmation</title>
<style>html,body{margin:0;font:15px -apple-system,sans-serif;background:#f4f4f4}main{padding:10px}
[role=tablist]{display:flex;gap:8px;margin-bottom:10px}[role=tab],button{height:32px;padding:0 14px;font-size:15px}
.row{display:flex;gap:8px;margin-bottom:10px}.hit{width:150px;height:32px;display:flex;align-items:center;justify-content:center;background:#dff3e3}
input,textarea,[contenteditable]{display:block;width:420px;margin:0 0 8px;font-size:15px;box-sizing:border-box}
[contenteditable]{min-height:28px;border:1px solid #888;padding:2px 4px;background:#fff}p{margin:0}</style>
</head><body><main id="main"></main>
<script>
const params = new URLSearchParams(location.search);
const send = body => navigator.sendBeacon('/event', JSON.stringify({...body, at: Date.now()}));
const TEMPLATE = \`<div role="tablist" aria-label="Fixture tabs">
<button role="tab" id="tabKeep" data-t="tabKeep" aria-selected="true">Keep tab</button>
<button role="tab" id="tabPlain" data-t="tabPlain" aria-selected="false">Plain tab</button>
<button role="tab" id="tabClose" data-t="tabClose" aria-selected="false">Close me</button></div>
<div class="row"><button id="plainButton" data-t="plainButton" type="button">Plain button</button>
<div id="closeDiv" data-t="closeDiv" class="hit">Close div</div><div id="countDiv" data-t="countDiv" class="hit">Count div</div></div>
<div role="group" aria-label="Composer box" id="composerBox"><input id="composer" data-t="composer" aria-label="Composer" autocomplete="off" spellcheck="false"></div>
<div role="group" aria-label="Plain box"><input id="plainField" data-t="plainField" aria-label="Plain field" autocomplete="off" spellcheck="false"></div>
<div id="editor" data-t="editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Empty editor" spellcheck="false"><p><br></p></div>
<div id="editorBare" data-t="editorBare" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Bare editor" spellcheck="false"></div>
<div id="editorText" data-t="editorText" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Text editor" spellcheck="false"><p>${EDITOR_TEXT}</p></div>
<textarea id="plainArea" data-t="plainArea" aria-label="Plain area" rows="2" spellcheck="false"></textarea>\`;
const byId = id => document.getElementById(id);
let counts = {}, poll = null, generation = 0;
const rectOf = el => { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, width: r.width, height: r.height}; };
function layout() {
  const rects = {};
  for (const el of document.querySelectorAll('[data-t]')) rects[el.dataset.t] = rectOf(el);
  send({type: 'layout', layout: {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, rects}});
}
function select(id) { for (const tab of document.querySelectorAll('[role=tab]')) tab.setAttribute('aria-selected', String(tab.id === id)); }
function build() {
  generation += 1;
  if (poll) clearInterval(poll);
  byId('main').innerHTML = TEMPLATE;
  counts = {plainButton: 0, countDiv: 0};
  byId('tabClose').addEventListener('click', () => byId('tabClose').remove());
  for (const id of ['tabKeep', 'tabPlain']) byId(id).addEventListener('click', () => select(id));
  byId('plainButton').addEventListener('click', () => { counts.plainButton += 1; });
  byId('closeDiv').addEventListener('click', () => byId('closeDiv').remove());
  byId('countDiv').addEventListener('click', () => { counts.countDiv += 1; });
  // The composer is replaced as soon as its value arrives (its input event, or a value the poll finds), as an app
  // re-renders a field into a new one.
  const composer = byId('composer');
  const replace = () => {
    if (!composer.isConnected || !composer.value) return;
    const next = document.createElement('input');
    next.id = 'composerNext';
    next.setAttribute('aria-label', 'Composer, replaced');
    next.value = composer.value;
    composer.replaceWith(next);
    send({type: 'replaced', value: next.value});
  };
  composer.addEventListener('input', replace);
  poll = setInterval(replace, 5);
  layout();
}
function state() {
  const text = id => (byId(id) ? byId(id).textContent : null);
  const value = id => (byId(id) ? byId(id).value : null);
  return {generation, present: [...document.querySelectorAll('[data-t]')].map(el => el.dataset.t),
    selected: document.querySelector('[role=tab][aria-selected=true]')?.id ?? null, counts,
    composer: value('composer'), composerNext: value('composerNext'), plainField: value('plainField'),
    editor: text('editor'), editorBare: text('editorBare'), editorText: text('editorText'), plainArea: value('plainArea'),
    active: document.activeElement?.id ?? null};
}
function focusEnd(id) {
  const el = byId(id);
  el.focus();
  if (el.isContentEditable) {
    const range = document.createRange();
    range.selectNodeContents(el.lastElementChild ?? el);
    range.collapse(false);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  } else el.setSelectionRange(el.value.length, el.value.length);
}
document.addEventListener('click', e => {
  const el = e.target && e.target.closest ? e.target.closest('[data-t]') : null;
  send({type: 'click', target: el ? el.dataset.t : 'none', isTrusted: e.isTrusted});
}, true);
const commands = new EventSource('/commands');
commands.onmessage = m => {
  const command = JSON.parse(m.data);
  if (command.op === 'reset') build();
  else if (command.op === 'focus') focusEnd(command.target);
  else if (command.op === 'layout') layout();
  send({type: 'ack', id: command.id, state: state()});
};
build();
addEventListener('load', () => setTimeout(() => send({type: 'load'}), 300));
addEventListener('resize', layout);
</script></body></html>
`;

// The loopback server: the page, the beacons, and one command stream (the latest document's).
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
  // A command, answered by the page's `ack` with its state. -> the state.
  const command = async (op, extra = {}) => {
    const id = randomBytes(6).toString('hex');
    await waitFor(() => stream, 'the page holds no command stream', 10_000);
    stream.write(`data: ${JSON.stringify({id, op, ...extra})}\n\n`);
    return (await waitFor(() => events.find(e => e.type === 'ack' && e.id === id), `the page did not answer ${op}`, 10_000)).state;
  };
  const latestLayout = () => events.filter(e => e.type === 'layout').at(-1)?.layout ?? null;
  return {url: `http://127.0.0.1:${server.address().port}/`, events, command, latestLayout,
    close: () => new Promise(resolve => { stream?.end(); server.close(resolve); server.closeAllConnections(); })};
}

// One row's verdict: the answer the cell names (its code, its targetGone or none, a click's `ok`, a type_text's
// read-back), the page's state after it, the click seen on a clicked target, and an editor's value before typing.
export function judgeRow(name, {answer, state, clicked, before}) {
  const cell = CELLS[name], want = cell.answer, problems = [];
  const m = answer?.meta ?? {};
  if (want.ok) {
    if (!answer?.ok) problems.push(`answered ${answer?.errorName ?? 'an error'}: ${String(answer?.message ?? '').slice(0, 160)}`);
  } else if (answer?.ok || answer?.errorName !== want.errorName) problems.push(`answered ${answer?.ok ? 'ok' : answer?.errorName}, expected ${want.errorName}`);
  if ((m.targetGone ?? null) !== (want.targetGone ?? null)) problems.push(`targetGone ${m.targetGone ?? 'absent'}, expected ${want.targetGone ?? 'absent'}`);
  if (cell.act === 'type') {
    if (m.typeReadback?.confirmed !== true) problems.push(`typeReadback ${JSON.stringify(m.typeReadback ?? null)}`);
    if (Boolean(m.typeReadback?.emptyLine) !== Boolean(want.emptyLine)) problems.push(`emptyLine ${m.typeReadback?.emptyLine ?? 'absent'}, expected ${Boolean(want.emptyLine)}`);
  }
  if (cell.before !== undefined && before !== cell.before) problems.push(`value before typing ${JSON.stringify(before)}, expected ${JSON.stringify(cell.before)}`);
  if (cell.act === 'click' && !clicked) problems.push('the page saw no click on the target');
  const p = cell.page;
  if (!state) problems.push('no page state');
  else if (p.present === false && state.present.includes(name)) problems.push('the target is still on the page');
  else if (p.selected && state.selected !== p.selected) problems.push(`selected ${state.selected}`);
  else if (p.count !== undefined && state.counts?.[name] !== p.count) problems.push(`count ${state.counts?.[name]}`);
  else if (p.field && state[p.field] !== p.equals) problems.push(`${p.field} reads ${JSON.stringify(state[p.field])}`);
  return {pass: problems.length === 0, problems};
}

// The run's verdict: every cell ran REPS times and every row passed.
export function verdictOf(rows, reps = REPS) {
  const missing = Object.keys(CELLS).filter(name => rows.filter(r => r.cell === name).length !== reps);
  const failed = rows.filter(r => !r.pass);
  return {pass: missing.length === 0 && failed.length === 0,
    why: [...(missing.length ? [`not run ${reps} times: ${missing.join(', ')}`] : []), `${failed.length} of ${rows.length} rows failed`].join('; ')};
}

export function render(report) {
  const lines = [`# confirmation (#665): ${report.result ?? '?'}`, '', `- ${report.verdict?.why ?? ''}`,
    `- engine ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; Electron ${report.electron?.electronVersion ?? '?'}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  lines.push('', '| cell | rep | answer | targetGone | route | typeReadback | before | verdict |', '|---|---|---|---|---|---|---|---|');
  for (const r of report.rows ?? []) {
    const a = r.answer ?? {}, m = a.meta ?? {};
    lines.push(`| ${r.cell} | ${r.rep} | ${a.ok ? 'ok' : a.errorName} | ${m.targetGone ?? '—'} | ${m.inputRoute ?? '—'} ${m.pressRoute ?? ''} ${m.elementClick?.reason ?? ''} | ${m.typeReadback ? JSON.stringify(m.typeReadback) : '—'} | ${r.before === undefined ? '—' : JSON.stringify(r.before)} | ${r.pass ? 'PASS' : `FAIL ${(r.problems ?? []).join('; ')}`} |`);
  }
  for (const r of (report.rows ?? []).filter(row => row.answer && !row.answer.ok)) lines.push('', `- ${r.cell} #${r.rep}: ${r.answer.message}`);
  return `${lines.join('\n')}\n`;
}

const brief = meta => (meta ? Object.fromEntries(['inputRoute', 'targetGone', 'typeReadback', 'pressRoute', 'pressRouteDeclined', 'elementClick', 'foregroundReason', 'unfocusedValue']
  .filter(k => meta[k] !== undefined).map(k => [k, meta[k]])) : {});
async function answerOf(fn) {
  try {
    const {result} = await fn();
    return {ok: true, meta: brief(result?.meta)};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 600), meta: brief(error?.meta)};
  }
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: confirmation-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the confirmation cells');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'confirmation');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'confirmation', issue: 665, started: new Date().toISOString(), rows: []};
  const write = () => {
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
  };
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
    const pid = await waitFor(() => runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the fixture did not register');
    const app = built.appPath;
    typingAidsOff();
    const person = join(scratch, 'person.txt');
    fs.writeFileSync(person, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', person], {stdio: 'ignore', timeout: 15_000});
    await waitFor(() => frontmostProcess()?.bundleId === TEXTEDIT_BUNDLE_ID, 'TextEdit did not come to the front');
    await sleep(2_000);
    report.pids = {fixture: pid};

    stopEngine();
    const openSeam = {open: path => execFileSync('/usr/bin/open', ['-n', '-g', '--env', `HOME=${home}`, '-a', path], {stdio: 'ignore', timeout: 15_000})};
    client = createEngineClient({nodeRepl: engineNodeRepl(openSeam), appPath: installed.bundlePath});
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    // The enablement, outside every cell, then past the page press's 3.5 s settle.
    await getState(client, app, screenshots);
    await sleep(4_500);

    const nodeNamed = (shot, name) => (Array.isArray(shot?.nodes) ? shot.nodes : []).find(n => n.title === name || n.description === name) ?? null;
    const run = async (name, rep) => {
      const cell = CELLS[name], row = {cell: name, rep};
      try {
        await server.command('reset');
        const since = Date.now();
        if (cell.act === 'click') {
          await server.command('layout');
          await sleep(300);
          const shot = await getState(client, app, screenshots);
          const win = shot?.window?.frame, image = shot?.screenshot, point = targetPoint(server.latestLayout(), name);
          if (!win || !image || !point) throw new Error('no screenshot or layout to place the click');
          const x = Math.floor((point.x - win.x) * image.width / win.width), y = Math.floor((point.y - win.y) * image.height / win.height);
          row.answer = await answerOf(() => client.execute('click', {app, x, y}, {lineage: shot.lineage}));
        } else if (cell.act === 'set') {
          const shot = (await client.execute('get_app_state', {app, includeScreenshot: false})).result;
          const node = nodeNamed(shot, cell.name);
          if (!node) throw new Error(`the observation shows no ${cell.name}`);
          row.answer = await answerOf(() => client.execute('set_value', {app, element: node.token, value: WRITTEN}, {lineage: shot.lineage}));
        } else {
          await server.command('focus', {target: name});
          const shot = (await client.execute('get_app_state', {app, includeScreenshot: false})).result;
          row.before = nodeNamed(shot, cell.name)?.value ?? null;
          row.answer = await answerOf(() => client.execute('type_text', {app, text: TYPED}));
        }
        await sleep(600);
        row.state = await server.command('state');
        row.clicked = server.events.some(e => e.type === 'click' && e.target === name && e.receivedAt >= since);
        Object.assign(row, judgeRow(name, row));
      } catch (error) {
        row.pass = false;
        row.problems = [`problem: ${String(error.message).slice(0, 300)}`];
      }
      report.rows.push(row);
      process.stderr.write(`confirmation: ${name} #${rep}: ${row.pass ? 'PASS' : `FAIL ${row.problems.join('; ')}`} ${JSON.stringify(row.answer ?? {})}\n`);
      write();
    };
    for (const name of Object.keys(CELLS)) for (let rep = 1; rep <= REPS; rep++) await run(name, rep);
    report.verdict = verdictOf(report.rows);
    code = report.verdict.pass ? 0 : 1;
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
  } finally {
    try { client?.close(); } catch {}
    stopEngine();
    if (server) { fs.writeFileSync(join(out, 'events.jsonl'), server.events.map(e => JSON.stringify(e)).join('\n') + '\n'); await server.close(); }
    report.result = {0: 'PASS', 1: 'FAIL'}[code] ?? 'SETUP FAILED';
    write();
    process.stdout.write(render(report));
  }
  return code;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
