#!/usr/bin/env node
// Scoped observation views (#658) on a GitHub-hosted macOS runner: ci-kit gate `views` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here. The
// Electron fixture loads the busy chat page (./fixtures/chat-page.mjs) from a loopback server, behind the person's
// TextEdit. Every read goes the way a cell's does: cua's facade (src/cua-api/create-tinysky-alt.mjs, its Sky proxy and
// the macOS binder) over cua's engine service (src/services/engine/service.mjs, its approvals accepted) over the
// engine's own client in shared mode. The page beacons every press of a row's button.
//
//   plain        getApp(fixture): the written state is the outline with its hint line, under the outline budget.
//   plainState   getAXState({disableDiffing: true}): writes the outline, returns the whole tree, past the cap.
//   depth4       getAXState({depth: 4}): the window's top four levels, a line at the cut ending (+k).
//   rows         getAXState({root: <the message list>, depth: 1}): about one line per row, each with its label.
//   clickView    a row's Reply, its index read from a view of that row (no full read since), clicked: the page saw that
//                row's Reply and nothing else.
//   kept         after the views, the list's index names the list again, and a button whose index came from the whole
//                tree read before the views presses that row's More.
//   emitFalse    getApp(fixture, {emit: false}) writes nothing.
//   finder       getApp("Finder", {depth: 0}): the "titles only" read, a Finder window open.
// Every read's characters and lines are reported. Informational, not judged: a click by index on the first row, which
// the list has scrolled out of view.
//
//   node scripts/native-matrix/views-hosted.mjs --out <dir> [--rows <n>]
// Writes <dir>/report.json, report.md and events.jsonl. Exit 0 PASS, 1 FAIL, 2 when the stage failed.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {createService} from '../../src/services/engine/service.mjs';
import {OUTLINE_BUDGET, OUTLINE_CAP, VIEW_LINE_CAP} from '../../src/services/engine/view.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {LIST_LABEL, ROWS, chatPage, row} from './fixtures/chat-page.mjs';
import {FIXTURE_BUNDLE_ID, FOCUS_SWITCH, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {stopEngine, typingAidsOff} from './focus-space-stage.mjs';
import {engineNodeRepl} from './goldens-device.mjs';

const BOUNDS = Object.freeze({x: 60, y: 110, width: 760, height: 620});
const FINDER = 'com.apple.finder';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(200);
  }
}

const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The index of the first line of `text` whose element text matches `pattern` (after the index), or null.
export function indexOf(text, pattern) {
  for (const line of String(text ?? '').split('\n')) {
    const m = /^\t*(\d+) (.*)$/.exec(line);
    if (m && pattern.test(m[2])) return Number(m[1]);
  }
  return null;
}
// Chromium names a role=list "content list" (run 48653408564).
export const listPattern = new RegExp(`^(content )?list ${escapeRe(LIST_LABEL)}( |$)`);
export const rowPattern = i => new RegExp(`^container ${escapeRe(row(i).label)}( |$)`);
export const buttonPattern = action => new RegExp(`^button ${escapeRe(action)}( |$)`);
// The lines of a read that are elements, and those of them that are rows (a row's label).
export const elementLines = text => String(text ?? '').split('\n').filter(line => /^\t*\d+ /.test(line));
export const rowLines = text => elementLines(text).filter(line => /^\t*\d+ container \S.* , Message \d+: .* , \d\d:\d\d( |$)/.test(line));
const sizeOf = text => ({chars: String(text ?? '').length, lines: String(text ?? '').split('\n').length});

// The verdict of every cell from what the run recorded. -> {cells: {name: {pass, problems}}, pass}.
export function judge(run, rows = ROWS) {
  const cells = {}, check = (name, problems) => { cells[name] = {pass: problems.length === 0, problems}; };
  const hint = /\n\[outline: this observation is (\d+) characters, past the 30000 one read prints, so /;
  const p = run.plain ?? {};
  check('plain', [
    ...(p.written?.length === 1 ? [] : [`wrote ${p.written?.length ?? 0} states`]),
    ...(hint.test(p.written?.[0] ?? '') ? [] : ['no outline hint line']),
    ...((p.written?.[0]?.length ?? Infinity) <= OUTLINE_BUDGET ? [] : [`the outline is ${p.written?.[0]?.length} characters`]),
    ...(Number(hint.exec(p.written?.[0] ?? '')?.[1]) > OUTLINE_CAP ? [] : ['the hint does not name a text past the cap']),
  ]);
  const s = run.plainState ?? {};
  check('plainState', [
    ...((s.returned?.length ?? 0) > OUTLINE_CAP ? [] : [`returned ${s.returned?.length ?? 0} characters`]),
    ...(s.returned?.includes('[outline:') ? ['the returned text is the outline'] : []),
    ...(hint.test(s.written?.[0] ?? '') ? [] : ['the written state is not the outline']),
    ...(s.listIndex != null ? [] : ['the whole tree shows no message list']),
  ]);
  const d = run.depth4 ?? {};
  check('depth4', [
    ...(/^Window: /.test(d.text ?? '') ? [] : ['not a view (no header)']),
    ...(elementLines(d.text).every(line => /^\t{0,4}\d+ /.test(line)) ? [] : ['a line below depth 4']),
    ...(/ \(\+\d+\)$/m.test(d.text ?? '') ? [] : ['no line at the cut']),
  ]);
  const r = run.rows ?? {};
  const expected = r.rowsRead ?? rows;
  check('rows', [
    ...(run.plainState?.listIndex != null && indexOf(r.text?.split('\n')[1], listPattern) === run.plainState.listIndex ? [] : ['the view does not start at the list']),
    ...((r.rowCount ?? 0) >= Math.floor(expected * 0.9) ? [] : [`${r.rowCount} row lines for ${expected} rows read`]),
    ...((r.text?.length ?? Infinity) < OUTLINE_CAP ? [] : [`${r.text?.length} characters`]),
    ...(elementLines(r.text).slice(1).every(line => line.length <= VIEW_LINE_CAP + 40) ? [] : ['a line past the cap']),
    ...(elementLines(r.text).slice(1).every(line => /^\t\d+ /.test(line)) ? [] : ['a line deeper than one level']),
  ]);
  const c = run.clickView ?? {};
  check('clickView', [
    ...(c.index != null ? [] : ['no Reply index in the row\'s view']),
    ...(c.answer?.ok ? [] : [`click answered ${c.answer?.errorName ?? 'nothing'}: ${c.answer?.message ?? ''}`]),
    ...(c.clicks?.length === 1 && c.clicks[0].row === c.row && c.clicks[0].action === 'Reply' ? [] : [`the page saw ${JSON.stringify(c.clicks ?? [])}`]),
  ]);
  const k = run.kept ?? {};
  check('kept', [
    ...(k.listAgain === run.plainState?.listIndex && k.listAgain != null ? [] : [`the list reads ${k.listAgain} after the views, ${run.plainState?.listIndex} before`]),
    ...(k.answer?.ok ? [] : [`click answered ${k.answer?.errorName ?? 'nothing'}: ${k.answer?.message ?? ''}`]),
    ...(k.clicks?.length === 1 && k.clicks[0].row === k.row && k.clicks[0].action === 'More' ? [] : [`the page saw ${JSON.stringify(k.clicks ?? [])}`]),
  ]);
  check('emitFalse', run.emitFalse?.written?.length === 0 ? [] : [`wrote ${run.emitFalse?.written?.length ?? '?'} states`]);
  const f = run.finder ?? {};
  check('finder', [
    ...(f.written?.length === 1 ? [] : [`wrote ${f.written?.length ?? 0} states`]),
    ...((f.written?.[0]?.length ?? Infinity) < 1_500 ? [] : [`${f.written?.[0]?.length} characters`]),
    ...(/\n\d+ menu bar( \(\+\d+\))?$/m.test(f.written?.[0] ?? '') ? [] : ['no menu bar line']),
    ...(elementLines(f.written?.[0]).every(line => !line.startsWith('\t')) ? [] : ['a line below the top level']),
  ]);
  return {cells, pass: Object.values(cells).every(cell => cell.pass)};
}

export function render(report) {
  const lines = [`# views (#658): ${report.result ?? '?'}`, '',
    `- engine ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; Electron ${report.electron?.electronVersion ?? '?'}; ${report.page?.rows ?? '?'} rows on the page`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  lines.push('', '| read | characters | lines |', '|---|---|---|');
  for (const read of report.reads ?? []) lines.push(`| ${read.name} | ${read.chars} | ${read.lines} |`);
  lines.push('', '| cell | verdict | problems |', '|---|---|---|');
  for (const [name, cell] of Object.entries(report.verdict?.cells ?? {})) lines.push(`| ${name} | ${cell.pass ? 'PASS' : 'FAIL'} | ${cell.problems.join('; ') || '—'} |`);
  if (report.offscreen) lines.push('', `- informational: a click by index on row 0, scrolled out of view: ${JSON.stringify(report.offscreen)}`);
  return `${lines.join('\n')}\n`;
}

// The loopback server: the page and its beacons.
async function pageServer(page) {
  const events = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(page);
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
  return {url: `http://127.0.0.1:${server.address().port}/`, events, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); })};
}

const brief = meta => (meta ? Object.fromEntries(['cua/inputRoute', 'cua/elementClick', 'cua/foregroundReason'].filter(k => meta[k] != null).map(k => [k, meta[k]])) : {});
async function answerOf(fn, meta) {
  try {
    await fn();
    return {ok: true, meta: brief(meta)};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 400), meta: brief(meta)};
  }
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}, rows: {type: 'string'}}});
  if (!values.out) { console.error('usage: views-hosted.mjs --out <dir> [--rows <n>]'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the views cells');
  const rows = values.rows ? Number(values.rows) : ROWS;
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'views');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'views', issue: 658, started: new Date().toISOString(), reads: [], run: {}};
  const write = () => {
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
  };
  let server = null, client = null, code = 2;
  const saved = globalThis.nodeRepl;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    server = await pageServer(chatPage({rows}));
    const built = buildElectronFixture({cacheRoot: join(scratch, 'electron-fixture-cache')});
    report.electron = {electronVersion: built.electronVersion};
    const profile = join(scratch, 'profile');
    fs.mkdirSync(profile, {recursive: true, mode: 0o700});
    const b = BOUNDS;
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${profile}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
      `--cua-fixture-url=${server.url}`, FOCUS_SWITCH], {stdio: 'ignore', timeout: 30_000});
    report.page = {rows: (await waitFor(() => server.events.find(e => e.type === 'load'), 'the page did not load in the fixture', 180_000)).rows};
    await waitFor(() => runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the fixture did not register');
    typingAidsOff();
    execFileSync('/usr/bin/osascript', ['-e', 'tell application "Finder" to make new Finder window'], {stdio: 'ignore', timeout: 20_000});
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
    // The page's accessibility on, and its tree filled, before any cell: the raw client, outside the service.
    const listed = shot => (shot?.nodes ?? []).some(n => n.description === LIST_LABEL || n.title === LIST_LABEL);
    await waitFor(async () => listed((await client.execute('get_app_state', {app: FIXTURE_BUNDLE_ID, includeScreenshot: false})).result), 'the fixture\'s tree never showed the message list', 60_000);
    await sleep(1_000);

    // cua's service on this client, its approvals accepted, and the facade over it as a cell has it.
    const meta = {};
    const service = createService({client, nodeRepl: {
      env: {CUA_ENGINE_SCREENSHOTS: screenshots}, requestMeta: {},
      createElicitation: async () => ({action: 'accept', content: null}),
      setResponseMeta: value => Object.assign(meta, value), emitContentItem: () => {},
      withSuspendedTimeout: fn => fn(),
    }});
    const writes = [];
    globalThis.nodeRepl = {
      rpc: async (_name, request) => { const answer = await service.handleRpc(request); return answer === undefined ? null : JSON.parse(JSON.stringify(answer)); },
      write: (text, name) => { writes.push({name, text: String(text)}); }, emitImage: async () => {}, requestMeta: {}, env: {},
    };
    const {create_tinysky_alt} = await import('../../src/cua-api/create-tinysky-alt.mjs');
    const cua = await create_tinysky_alt({browser: false});
    const states = () => writes.filter(w => w.name === 'cua.state').map(w => w.text);
    // One read: its value and the states it wrote, its sizes reported under `name`.
    const read = async (name, fn) => {
      const before = states().length;
      const value = await fn();
      const written = states().slice(before);
      const shown = typeof value === 'string' ? value : written[0];
      report.reads.push({name, ...sizeOf(shown), ...(typeof value === 'string' && written[0] !== undefined && written[0] !== value ? {written: sizeOf(written[0]).chars} : {})});
      write();
      return {value, written};
    };
    const clicksSince = since => server.events.filter(e => e.type === 'click' && e.receivedAt >= since).map(({row: r, action}) => ({row: r, action}));
    const run = report.run;
    const step = async (name, fn) => {
      try { await fn(); } catch (error) { (run[name] ??= {}).problem = String(error?.message ?? error).slice(0, 400); }
      process.stderr.write(`views: ${name}: ${JSON.stringify({...run[name], text: undefined, written: undefined, returned: undefined}).slice(0, 600)}\n`);
      write();
    };
    let chat = null;

    await step('plain', async () => {
      const {value, written} = await read('getApp(fixture), written', () => cua.getApp(FIXTURE_BUNDLE_ID));
      chat = value;
      run.plain = {written};
    });
    await step('plainState', async () => {
      const {value, written} = await read('getAXState({disableDiffing: true}), returned', () => chat.getAXState({disableDiffing: true}));
      run.plainState = {returned: value, written, listIndex: indexOf(value, listPattern), truncated: /\n\[truncated: [^\n]*/.exec(value)?.[0]?.slice(1) ?? null};
      report.reads.push({name: 'getAXState({disableDiffing: true}), written (the outline)', ...sizeOf(written[0])});
    });
    await step('depth4', async () => {
      const {value} = await read('getAXState({depth: 4})', () => chat.getAXState({depth: 4}));
      run.depth4 = {text: value};
      for (const depth of [3, 5, 6]) await read(`getAXState({depth: ${depth}})`, () => chat.getAXState({depth, emit: false}));
    });
    const last = (report.page?.rows ?? rows) - 1;
    await step('rows', async () => {
      const listIndex = run.plainState.listIndex;
      const {value} = await read('getAXState({root: <list>, depth: 1})', () => chat.getAXState({root: listIndex, depth: 1}));
      const full = run.plainState.returned;
      run.rows = {text: value, rowCount: rowLines(value).length, rowsRead: Array.from({length: rows}, (_, i) => i).filter(i => indexOf(full, rowPattern(i)) != null).length};
    });
    await step('clickView', async () => {
      const rowIndex = indexOf(run.rows.text, rowPattern(last));
      const {value} = await read('getAXState({root: <row>})', () => chat.getAXState({root: rowIndex}));
      const index = indexOf(value, buttonPattern('Reply'));
      const since = Date.now();
      const answer = await answerOf(() => chat.click(index), meta);
      await sleep(1_500);
      run.clickView = {row: last, rowIndex, index, answer, clicks: clicksSince(since), text: value};
    });
    await step('kept', async () => {
      // The whole tree read before the views gave this row's More.
      const full = run.plainState.returned, target = last - 1;
      const lines = full.split('\n'), at = lines.findIndex(line => rowPattern(target).test(line.replace(/^\t*\d+ /, '')));
      const depthOf = line => /^\t*/.exec(line)[0].length;
      let index = null;
      for (let i = at + 1; i < lines.length && depthOf(lines[i]) > depthOf(lines[at]); i++) {
        const m = /^\t*(\d+) (.*)$/.exec(lines[i]);
        if (m && buttonPattern('More').test(m[2])) { index = Number(m[1]); break; }
      }
      const {value} = await read('getAXState({root: <list>, depth: 0})', () => chat.getAXState({root: run.plainState.listIndex, depth: 0}));
      const since = Date.now();
      const answer = await answerOf(() => chat.click(index), meta);
      await sleep(1_500);
      run.kept = {row: target, index, listAgain: indexOf(value, listPattern), answer, clicks: clicksSince(since)};
    });
    await step('offscreen', async () => {
      const rowIndex = indexOf(run.rows.text, rowPattern(0));
      const {value} = await read('getAXState({root: <row 0>, depth: 1})', () => chat.getAXState({root: rowIndex, depth: 1, emit: false}));
      const index = indexOf(value, buttonPattern('Reply'));
      const since = Date.now();
      const answer = await answerOf(() => chat.click(index), meta);
      await sleep(1_500);
      report.offscreen = {index, answer, clicks: clicksSince(since)};
    });
    await step('emitFalse', async () => {
      const {written} = await read('getApp(fixture, {emit: false})', () => cua.getApp(FIXTURE_BUNDLE_ID, {emit: false}));
      run.emitFalse = {written};
    });
    await step('finder', async () => {
      const {written} = await read('getApp("Finder", {depth: 0}), written', () => cua.getApp(FINDER, {depth: 0}));
      run.finder = {written};
      const finder = await cua.getApp(FINDER, {emit: false});
      const whole = await finder.getAXState({disableDiffing: true, emit: false});
      report.reads.push({name: 'Finder, the whole tree', ...sizeOf(whole)});
    });
    report.verdict = judge(run, rows);
    code = report.verdict.pass ? 0 : 1;
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
  } finally {
    globalThis.nodeRepl = saved;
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
