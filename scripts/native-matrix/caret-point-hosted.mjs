#!/usr/bin/env node
// #259's reproduction spike (probe/259-*, ci-kit gate `caret-point`, dispatch only): do the engine's coordinate clicks
// into a multi-line text field land on the aimed line and column? On a GitHub-hosted runner after the run's own engine
// is built and approved in a disposable home that is $HOME here (as screenshot-cap's gate does).
//
// Apps: the Electron fixture and Chrome for Testing on a loopback page (one multi-line textarea, 14px -apple-system as
// the fixture's own field, no wrapping), and TextEdit on a plain-text document of the same lines. For each app, with the
// app frontmost (`front`) and behind the person's app (`back`: TextEdit, or for TextEdit the AppKit check fixture), each
// of CELLS (line, column) is aimed at: the caret first put at the value's end, get_app_state, the aimed character's box
// (the page's own layout for a page, the harness's AXBoundsForRange for TextEdit) converted to screenshot pixels by the
// observation's window frame and image size, click([x, y]), then the caret read back (the page's selectionStart; the
// harness's AXSelectedTextRange for TextEdit). The aim is 30% into the character's box, mid-line, so the caret belongs
// at the character's own offset. Every row keeps the meta's route, pressRoute, elementClick and coordinateClick, and for a
// page the trusted mousedown's clientX/Y beside the aimed client point. At 1920x1080 1x, then, if the display offers one,
// a HiDPI mode (the 2026-11-01 miss was at scale 2).
//
//   node scripts/native-matrix/caret-point-hosted.mjs --out <dir>
// Exit 0 when every row landed, 1 when any missed (so ci-kit keeps the artifact), 2 when the stage failed.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {lineColumn} from './caret.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {FIXTURE_BUNDLE_ID, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {APPKIT_BUNDLE_ID, engineFor, launchAppKitFixture, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';
import {getState} from './live-device.mjs';

const TOOL = fileURLToPath(new URL('./caret-point-tool.swift', import.meta.url));
const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
export const LINES = Object.freeze([
  'alpha bravo charlie delta echo foxtrot',
  'golf hotel india juliet kilo lima mike',
  'november oscar papa quebec romeo',
  'sierra tango uniform victor whiskey xray',
  'yankee zulu one two three four five six',
  'seven eight nine ten eleven twelve',
  'thirteen fourteen fifteen sixteen',
  'seventeen eighteen nineteen twenty',
]);
export const TEXT = LINES.join('\n');
// (line, column) aimed at; `end`: past the line's last character (the caret belongs at the line's end).
export const CELLS = Object.freeze([[0, 2], [0, 20], [1, 5], [1, 15], [1, 30], [2, 0], [2, 14], [3, 1], [3, 9], [3, 25], [4, 3], [4, 33],
  [5, 12], [5, 22], [5, 31], [6, 1], [6, 17], [6, 28], [7, 6], [7, 19], [2, 'end'], [5, 'end']]);
const lineStart = line => LINES.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
export const expectedOffset = ([line, col]) => lineStart(line) + (col === 'end' ? LINES[line].length : col);
// Target and parking slots (points): the target's window alone in its slot, every other app's in the parking slot, the
// person's app in front there; both fit 960x540 (a HiDPI mode) and lie clear of x 822+ only for the target.
const TARGET = Object.freeze({x: 20, y: 60, width: 560, height: 360});
const PARK = Object.freeze({x: 620, y: 60, width: 320, height: 300});
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-search-engine-choice-screen']);

export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>caret point</title>
<style>html,body{margin:0;height:100%;overflow:hidden;font:14px -apple-system,sans-serif;background:#f4f4f4}
#ta{position:absolute;left:16px;top:12px;width:500px;height:170px;margin:0;font:14px -apple-system,sans-serif;white-space:pre;overflow:hidden;resize:none}</style>
</head><body>
<textarea id="ta" wrap="off" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" aria-label="Caret field"></textarea>
<script>
const params = new URLSearchParams(location.search);
const app = params.get('app') || '?';
const TEXT = ${JSON.stringify(TEXT)};
const ta = document.getElementById('ta');
ta.value = TEXT;
const send = (path, body) => fetch(path, {method: 'POST', body: JSON.stringify({app, ...body}), keepalive: true}).catch(() => {});
const rectOf = r => ({x: r.left, y: r.top, width: r.width, height: r.height});
// A mirror of the field's content box (its computed font, padding, border, line height), whose text's ranges give each
// character's box in client coordinates, less the field's own scroll.
function charRects() {
  const cs = getComputedStyle(ta), m = document.createElement('div');
  for (const p of ['font', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'paddingTop', 'paddingRight', 'paddingBottom',
    'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'boxSizing', 'tabSize', 'textIndent', 'textRendering']) m.style[p] = cs[p];
  const r = ta.getBoundingClientRect();
  Object.assign(m.style, {position: 'absolute', left: (r.left + scrollX) + 'px', top: (r.top + scrollY) + 'px', width: r.width + 'px', height: r.height + 'px',
    whiteSpace: 'pre', overflow: 'hidden', visibility: 'hidden', borderColor: 'transparent'});
  const node = document.createTextNode(ta.value);
  m.append(node);
  document.body.append(m);
  const out = [];
  for (let i = 0; i < ta.value.length; i++) {
    const range = document.createRange();
    range.setStart(node, i); range.setEnd(node, i + 1);
    const b = range.getBoundingClientRect();
    out.push([b.left - ta.scrollLeft, b.top - ta.scrollTop, b.width, b.height].map(v => Math.round(v * 100) / 100));
  }
  m.remove();
  return out;
}
const layout = () => send('/layout', {screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, dpr: devicePixelRatio, field: rectOf(ta.getBoundingClientRect()),
  scrollTop: ta.scrollTop, scrollLeft: ta.scrollLeft, chars: charRects(), at: Date.now()});
const report = kind => send('/event', {type: kind, selectionStart: ta.selectionStart, selectionEnd: ta.selectionEnd, active: document.activeElement ? document.activeElement.id || document.activeElement.tagName : null,
  hasFocus: document.hasFocus(), scrollTop: ta.scrollTop, scrollLeft: ta.scrollLeft, same: ta.value === TEXT, at: Date.now()});
for (const type of 'pointerdown mousedown mouseup click'.split(' ')) document.addEventListener(type, e => send('/event', {type, isTrusted: e.isTrusted, button: e.button,
  detail: e.detail, clientX: e.clientX, clientY: e.clientY, target: e.target && e.target.id || null, at: Date.now()}), true);
const commands = new EventSource('/commands?app=' + encodeURIComponent(app));
commands.onmessage = m => {
  if (m.data === 'reset') { ta.value = TEXT; ta.focus(); ta.setSelectionRange(TEXT.length, TEXT.length); ta.scrollTop = 0; ta.scrollLeft = 0; report('reset'); }
  else if (m.data === 'report') report('report');
  else if (m.data === 'layout') layout();
};
addEventListener('load', () => setTimeout(() => { layout(); send('/event', {type: 'load', at: Date.now()}); }, 300));
addEventListener('resize', layout);
</script></body></html>
`;

async function pageServer() {
  const events = [], layouts = {}, streams = {};
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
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
    if (request.method === 'POST' && (url.pathname === '/event' || url.pathname === '/layout')) {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 200_000) body += chunk; });
      request.on('end', () => {
        try {
          const e = JSON.parse(body);
          if (url.pathname === '/event') events.push({...e, receivedAt: Date.now()});
          else layouts[e.app] = {...e, receivedAt: Date.now()};
        } catch {}
        response.writeHead(204, {'access-control-allow-origin': '*'});
        response.end();
      });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const send = (app, cmd) => { const to = (streams[app] ?? []).at(-1); if (!to) return false; to.write(`data: ${cmd}\n\n`); return true; };
  return {url: `http://127.0.0.1:${server.address().port}/`, events, layouts, send,
    close: () => new Promise(resolve => { for (const list of Object.values(streams)) for (const r of list) r.end(); server.close(resolve); server.closeAllConnections(); })};
}

// A page's client point in global points (Chrome's and the titled Electron window's content below its toolbar or title bar).
export const globalOf = (layout, x, y) => ({x: layout.screenX + (layout.outerWidth - layout.innerWidth) / 2 + x, y: layout.screenY + (layout.outerHeight - layout.innerHeight) + y});
// The aim inside a character's box [x, y, width, height]: 30% in, mid-height; `end`: 12 points past the box's right edge.
export const aimIn = (box, end) => ({x: end ? box[0] + box[2] + 12 : box[0] + box[2] * 0.3, y: box[1] + box[3] / 2});
const toPixels = (point, win, image) => ({x: Math.round((point.x - win.x) * image.width / win.width), y: Math.round((point.y - win.y) * image.height / win.height)});
const brief = m => ({inputRoute: m.inputRoute ?? null, pressRoute: m.pressRoute ?? null, pressRouteDeclined: m.pressRouteDeclined ?? null, foregroundReason: m.foregroundReason ?? null,
  elementClick: m.elementClick ?? null, stalePoint: m.stalePoint?.reason ?? null, coordinateClick: m.coordinateClick ?? null, note: m.note ?? null});
export const routeKey = a => (a.ok ? [`route ${a.inputRoute ?? '-'}`, a.pressRoute ? `press ${a.pressRoute}` : null, a.foregroundReason, a.elementClick?.reason ? `ec ${a.elementClick.reason}` : null,
  a.elementClick?.caret ? `caret ${a.elementClick.caret}` : null].filter(Boolean).join(' / ') : `error ${a.errorName}`);

export function summarize(rows) {
  const groups = {};
  for (const r of rows) {
    const g = (groups[`${r.scale} ${r.app} ${r.mode}`] ??= {n: 0, hit: 0, lineMiss: 0, colMiss: 0, unread: 0, routes: {}, misses: []});
    g.n += 1;
    g.routes[r.route] = (g.routes[r.route] ?? 0) + 1;
    if (r.actual === null) g.unread += 1;
    else if (r.hit) g.hit += 1;
    else {
      if (r.actualLine !== r.line) g.lineMiss += 1; else g.colMiss += 1;
      g.misses.push(`L${r.line}C${r.col}->L${r.actualLine}C${r.actualCol}`);
    }
  }
  return groups;
}

export function render(report) {
  const lines = [`# caret-point (#259): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`,
    `- Chrome for Testing ${report.chrome?.version ?? '?'}, Electron ${report.electron?.electronVersion ?? '?'}; AX trusted: ${report.trusted}`,
    `- displays: ${JSON.stringify(report.displays ?? null)}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  lines.push('', '| scale app mode | n | hit | line miss | column miss | unread | routes | misses |', '|---|---|---|---|---|---|---|---|');
  for (const [k, g] of Object.entries(report.summary ?? {})) lines.push(`| ${k} | ${g.n} | ${g.hit} | ${g.lineMiss} | ${g.colMiss} | ${g.unread} | ${Object.entries(g.routes).map(([r, n]) => `${r}: ${n}`).join('; ')} | ${g.misses.join(' ')} |`);
  lines.push('', '## Rows');
  for (const r of report.rows ?? []) {
    lines.push(`- ${r.scale} ${r.app} ${r.mode} L${r.line}C${r.col} exp ${r.expected} got ${r.actual ?? '?'} (L${r.actualLine ?? '?'}C${r.actualCol ?? '?'}) ${r.hit ? 'HIT' : 'MISS'}`
      + ` | ${r.route} | aim ${JSON.stringify(r.aim)} px ${JSON.stringify(r.px)} posted ${JSON.stringify(r.answer?.coordinateClick?.postedLocation ?? null)}`
      + ` | mousedown ${JSON.stringify(r.mousedown ?? null)} aimClient ${JSON.stringify(r.aimClient ?? null)} | axBox ${JSON.stringify(r.axBox ?? null)} pageBox ${JSON.stringify(r.pageBox ?? null)}`
      + ` | front ${r.frontBefore}->${r.frontAfter} | ${r.wallMs} ms${r.problem ? ` | ${r.problem}` : ''}`);
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: caret-point-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the caret-point spike');
  const {scratch, home, report, finish} = stage({name: 'caret-point', issue: 259, out: values.out});
  report.rows = [];
  let engine = null, server = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const client = engine.client;
    typingAidsOff();
    const {switchDisplayMode} = await import('../hosted-sittings/display-mode.mjs');
    const mode = await switchDisplayMode();
    report.displays = [{switched: mode.ok !== false, detail: mode.detail ?? null, readBack: mode.record?.readBack?.bounds ?? null}];
    const toolPath = join(scratch, 'caret-point-tool');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', toolPath, TOOL], {stdio: 'inherit', timeout: 300_000});
    const tool = args => JSON.parse(execFileSync(toolPath, args.map(String), {encoding: 'utf8', timeout: 30_000}));
    report.trusted = tool(['trusted']).trusted;
    report.modes = tool(['modes']);
    console.log(`caret-point: trusted ${report.trusted}; modes ${JSON.stringify(report.modes.modes.filter(m => m.usable).map(m => `${m.width}x${m.height}@${m.pixelWidth / m.width}`))}`);

    server = await pageServer();
    const placed = await placeChromeForTesting();
    report.chrome = {version: placed.version};
    const built = buildElectronFixture({cacheRoot: join(scratch, 'electron-fixture-cache')});
    report.electron = {electronVersion: built.electronVersion};
    const loaded = label => server.events.some(e => e.app === label && e.type === 'load') && server.layouts[label];
    const chromeDir = join(scratch, 'profile-chrome');
    fs.mkdirSync(join(chromeDir, 'Default'), {recursive: true, mode: 0o700});
    fs.writeFileSync(join(chromeDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
    const cargs = chromeArgs({userDataDir: chromeDir, url: `${server.url}?app=chrome`, placement: TARGET});
    cargs.splice(-1, 0, ...CHROME_KEEP_RUNNING);
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...cargs], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => loaded('chrome'), 'the page did not load in Chrome', 180_000);
    const chromePid = await waitFor(() => runningApps(CHROME_FOR_TESTING_BUNDLE_ID)[0]?.pid, 'Chrome did not register');
    const electronDir = join(scratch, 'profile-electron');
    fs.mkdirSync(electronDir, {recursive: true, mode: 0o700});
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', built.appPath, '--args', `--cua-fixture-user-data=${electronDir}`,
      `--cua-fixture-bounds=${TARGET.x},${TARGET.y},${TARGET.width},${TARGET.height}`, `--cua-fixture-url=${server.url}?app=electron`], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => loaded('electron'), 'the page did not load in the Electron fixture', 180_000);
    const electronPid = await waitFor(() => runningApps(FIXTURE_BUNDLE_ID)[0]?.pid, 'the Electron fixture did not register');
    const appkit = await launchAppKitFixture(scratch);
    const document = join(scratch, 'caret.txt');
    fs.writeFileSync(document, TEXT);
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(1_500);

    const apps = {
      electron: {id: 'electron', path: built.appPath, pid: electronPid, bundleId: FIXTURE_BUNDLE_ID, page: true},
      chrome: {id: 'chrome', path: placed.appPath, pid: chromePid, bundleId: CHROME_FOR_TESTING_BUNDLE_ID, page: true},
      textedit: {id: 'textedit', path: TEXTEDIT_APP, pid: textEditPid, bundleId: TEXTEDIT_BUNDLE_ID, page: false},
      appkit: {id: 'appkit', path: appkit.app, pid: appkit.pid, bundleId: APPKIT_BUNDLE_ID, page: false},
    };
    report.pids = Object.fromEntries(Object.values(apps).map(a => [a.id, a.pid]));
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const activate = async app => {
      execFileSync('/usr/bin/open', ['-a', app.path], {stdio: 'ignore', timeout: 15_000});
      await waitFor(() => frontmostProcess()?.pid === app.pid, `${app.id} did not come to the front`, 10_000);
      await sleep(500);
    };
    // The block's stage: the target alone in its slot, every other app parked, the person's app (when `back`) in front.
    const arrange = async (target, person) => {
      const moved = {};
      for (const app of Object.values(apps)) {
        const s = app === target ? TARGET : PARK;
        moved[app.id] = tool(['frame', app.pid, s.x, s.y, s.width, s.height]);
      }
      await activate(person ?? target);
      await sleep(800);
      return moved;
    };
    // The page's state after `cmd` (reset, report or layout), as the page answered it.
    const pageAsk = async (app, cmd) => {
      const t = Date.now();
      if (!server.send(app.id, cmd)) throw new Error(`${app.id}: no command stream`);
      if (cmd === 'layout') return waitFor(() => (server.layouts[app.id]?.receivedAt >= t ? server.layouts[app.id] : null), `${app.id} sent no layout`, 5_000);
      return waitFor(() => server.events.find(e => e.app === app.id && e.type === cmd && e.receivedAt >= t), `${app.id} did not answer ${cmd}`, 5_000);
    };

    // The engine's enablement, outside every row: one observation of each app, then past the page press's 3.5 s settle.
    for (const app of [apps.electron, apps.chrome, apps.textedit]) await getState(client, app.path, screenshots);
    await sleep(4_500);

    const runCell = async ({app, modeName, cell, scale}) => {
      const [line, col] = cell, expected = expectedOffset(cell), end = col === 'end';
      const charIndex = end ? expected - 1 : expected;
      const row = {scale, app: app.id, mode: modeName, line, col, expected};
      try {
        // The caret at the value's end first.
        if (app.page) {
          const reset = await pageAsk(app, 'reset');
          if (reset.selectionStart !== TEXT.length) row.resetProblem = `reset read ${reset.selectionStart}`;
        } else {
          const sel = tool(['select', app.pid, TEXT.length]);
          if (sel.range?.location !== TEXT.length) row.resetProblem = `reset read ${JSON.stringify(sel)}`;
        }
        await sleep(400);
        const shot = await getState(client, app.path, screenshots);
        const win = shot?.window?.frame, image = shot?.screenshot;
        if (!win || !image) throw new Error('no observation');
        row.window = win; row.image = {width: image.width, height: image.height};
        const ax = report.trusted ? tool(['field', app.pid, String(charIndex)]) : null;
        row.axBox = ax?.bounds?.[String(charIndex)] ?? null;
        let aim;
        if (app.page) {
          const layout = await pageAsk(app, 'layout');
          const box = layout.chars[charIndex];
          row.pageBox = box;
          const inClient = aimIn(box, end);
          row.aimClient = {x: Math.round(inClient.x * 10) / 10, y: Math.round(inClient.y * 10) / 10};
          aim = globalOf(layout, inClient.x, inClient.y);
          row.dpr = layout.dpr;
          if (row.axBox) {
            const g = globalOf(layout, box[0], box[1]);
            row.axMinusPage = {x: Math.round((row.axBox.x - g.x) * 10) / 10, y: Math.round((row.axBox.y - g.y) * 10) / 10};
          }
        } else {
          if (!row.axBox) throw new Error('no AX box for the aimed character');
          const b = row.axBox;
          aim = aimIn([b.x, b.y, b.width, b.height], end);
        }
        row.aim = {x: Math.round(aim.x * 10) / 10, y: Math.round(aim.y * 10) / 10};
        row.px = toPixels(aim, win, image);
        row.frontBefore = frontmostProcess()?.bundleId ?? null;
        const t0 = Date.now();
        let answer;
        try {
          const {result} = await client.execute('click', {app: app.path, x: row.px.x, y: row.px.y}, {lineage: shot.lineage});
          answer = {ok: true, ...brief(result?.meta ?? {})};
        } catch (error) {
          answer = {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300), ...brief(error?.meta ?? {})};
        }
        row.wallMs = Date.now() - t0;
        row.answer = answer;
        row.route = routeKey(answer);
        await sleep(800);
        row.frontAfter = frontmostProcess()?.bundleId ?? null;
        if (app.page) {
          const read = await pageAsk(app, 'report');
          row.actual = Number.isInteger(read.selectionStart) ? read.selectionStart : null;
          row.selection = {start: read.selectionStart, end: read.selectionEnd, active: read.active, hasFocus: read.hasFocus, scrollTop: read.scrollTop, scrollLeft: read.scrollLeft, same: read.same};
          const down = server.events.find(e => e.app === app.id && e.type === 'mousedown' && e.receivedAt >= t0 - 50);
          row.mousedown = down ? {clientX: down.clientX, clientY: down.clientY, isTrusted: down.isTrusted, target: down.target} : null;
          row.axRangeAfter = report.trusted ? tool(['field', app.pid]).range ?? null : null;
        } else {
          const read = tool(['field', app.pid]);
          row.actual = Number.isInteger(read.range?.location) ? read.range.location : null;
          row.selection = read.range ?? null;
        }
        if (row.actual !== null) {
          const at = lineColumn(LINES, row.actual);
          row.actualLine = at?.line ?? null; row.actualCol = at?.column ?? null;
        }
        row.hit = row.actual === expected;
      } catch (error) {
        row.problem = String(error.message).slice(0, 300);
        row.actual ??= null;
        row.route ??= 'not clicked';
        row.hit = false;
      }
      report.rows.push(row);
      const r = row;
      console.log(`caret-point: ${r.scale} ${r.app} ${r.mode} L${r.line}C${r.col} exp ${r.expected} got ${r.actual} ${r.hit ? 'HIT' : 'MISS'} | ${r.route} | aim ${JSON.stringify(r.aim)} px ${JSON.stringify(r.px)}`
        + ` posted ${JSON.stringify(r.answer?.coordinateClick?.postedLocation ?? null)} md ${JSON.stringify(r.mousedown ?? null)} aimClient ${JSON.stringify(r.aimClient ?? null)}`
        + ` ax-page ${JSON.stringify(r.axMinusPage ?? null)} front ${r.frontBefore}->${r.frontAfter} ${r.wallMs ?? '-'}ms${r.problem ? ` PROBLEM ${r.problem}` : ''}${r.resetProblem ? ` RESET ${r.resetProblem}` : ''}`);
      return row;
    };

    const pass = async scale => {
      for (const target of [apps.electron, apps.chrome, apps.textedit]) {
        for (const modeName of ['front', 'back']) {
          const person = modeName === 'front' ? null : target === apps.textedit ? apps.appkit : apps.textedit;
          const moved = await arrange(target, person);
          console.log(`caret-point: ${scale} ${target.id} ${modeName}: frames ${JSON.stringify(Object.fromEntries(Object.entries(moved).map(([k, v]) => [k, v.frame])))}`);
          for (const cell of CELLS) {
            // Keep the block's front: a route that leaves the target in front is undone before the next row.
            const want = person ?? target;
            if (frontmostProcess()?.pid !== want.pid) await activate(want);
            await runCell({app: target, modeName, cell, scale});
          }
        }
      }
    };

    await pass('1x');
    const set2x = tool(['set2x']);
    report.displays.push({hidpi: set2x});
    console.log(`caret-point: HiDPI ${JSON.stringify(set2x)}`);
    if (!set2x.error) {
      await sleep(3_000);
      // The pages' layouts again at their new scale.
      for (const app of [apps.electron, apps.chrome, apps.textedit]) await getState(client, app.path, screenshots);
      await pass('2x');
    }
    report.summary = summarize(report.rows);
    const missed = report.rows.filter(r => !r.hit).length;
    return finish(missed ? 1 : 0, render);
  } catch (error) {
    report.problem = String(error.stack ?? error.message).slice(0, 1200);
    report.summary = summarize(report.rows);
    return finish(2, render);
  } finally {
    try { engine?.client.close(); } catch {}
    try { await server?.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
