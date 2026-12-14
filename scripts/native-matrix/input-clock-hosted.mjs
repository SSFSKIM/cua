#!/usr/bin/env node
// #695's cells on a GitHub-hosted macOS runner: ci-kit gate `input-clock-diagnose` (dispatch only, .github/ci-kit.yml,
// through ./input-clock-gate.sh), after an engine is built and approved in a disposable home that is $HOME here.
//
// Route 3's delivery guard, the after-action watch and #458/#463's pop-up signals read the person's input from the HID
// system state's any-event clock (`CGEventSource.secondsSinceLastEventType(.hidSystemState, ~0)`), and #470's gate saw
// that clock move during the engine's own click. The diagnosis finds which of the engine's own actions move it, and by
// which event type: the side tool (./input-clock-tool.swift) samples every type's clock, 0 to 40 and the any-type, on the
// HID system state and the combined session state every 2 ms, and each row's movements are read back for the window from
// the action's request to `SETTLE_MS` after its answer (the after-action watch's 1 s included).
//
// The stage: the person's TextEdit in front at the left of the screen, the AppKit fixture (./fixtures/input-clock-fixture.swift)
// behind it to its right, and for route 4 the pinned Chrome for Testing on the loopback page route4-auto uses
// (./route4-auto-hosted.mjs PAGE), behind TextEdit too. Actions, `REPS` each (`PERSON_REPS` for the kit's own posts):
//   idle          nothing (the runner's own movements over the same window)
//   person-key    the kit's "x" down and up at the HID event tap (into TextEdit), as the gates stand in for the person
//   person-click  the kit's left click at the HID tap on TextEdit's window
//   person-move   the kit's mouse move at the HID tap
//   r3-shared     the engine's coordinate click on the fixture's target, shared mode (route 3, its fake activation)
//   r3-dedicated  the same in dedicated mode
//   r3-raise      the same, shared, on the fixture that keeps raising its window for 1.5 s (the guard's and the watch's
//                 repairs: AXRaise of TextEdit's window, its re-activation)
//   type-text     the engine's keyed type_text into the fixture's field
//   press-key     the engine's press_key Right into the fixture's field
//   ax-press      the engine's element click (AXPress) on the fixture's Press button
//   popup         the engine's coordinate click on the fixture's pop-up button (#458's press, its signals and restore)
//   popup-raise   the same on the fixture that raises its window once the menu is open (the restore runs)
//   route4        the engine's coordinate click on Chrome for Testing's page, which route 3 refuses: route 4, automatic
//
//   node scripts/native-matrix/input-clock-hosted.mjs diagnose --out <dir> [--only <name,name>]
// Writes <dir>/report.json and report.md; every row is one `ROW {json}` line in the log (a passing gate uploads no
// artifact). Exit 0 when it ran (a diagnosis has no verdict), 2 when the stage failed.
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createEngineClient} from '../../src/services/engine/client.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} from './focus-space-stage.mjs';
import {engineNodeRepl} from './goldens-device.mjs';
import {pageTarget} from './residue-checks.mjs';
import {pageServer} from './route4-auto-hosted.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/input-clock-fixture.swift', import.meta.url));
const TOOL = fileURLToPath(new URL('./input-clock-tool.swift', import.meta.url));
export const BUNDLE_ID = 'dev.cua.input-clock-fixture';
// The person's TextEdit window at the left; the fixture's window (x 220-800) to its right, its controls clear of it; the
// kit's person click lands in TextEdit's part no other window covers. All inside x 0-822 (clear of replayd's alerts).
export const PERSON_FRAME = Object.freeze([0, 40, 360, 360]);
export const PERSON_CLICK = Object.freeze({x: 110, y: 220});
const FIXTURE_AT = Object.freeze({x: 220, y: 120});
const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 800, height: 600});
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--disable-search-engine-choice-screen']);
export const REPS = 10, PERSON_REPS = 5;
// Quiet before each action (route 4's idle check needs a second with no press), and the window read after its answer.
const QUIET_MS = 1_200, SETTLE_MS = 1_300;
export const ACTIONS = Object.freeze(['idle', 'person-key', 'person-click', 'person-move', 'r3-shared', 'r3-dedicated', 'r3-raise', 'type-text',
  'press-key', 'ax-press', 'popup', 'popup-raise', 'route4']);
const FIXTURE_MODE = Object.freeze({'r3-raise': 'raise-hold', 'popup-raise': 'popup-raise'});
/// The input types #683's menu-press watch reads (native/engine Activation.swift `menuPressInputTypes`).
export const MENU_PRESS_TYPES = Object.freeze([10, 11, 12, 1, 2, 3, 4, 25, 26, 22, 18, 19, 20, 29, 30, 31]);

const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const readLines = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
export const typeName = (state, type) => `${state === 'hid' ? 'hid' : 'ses'}:${type < 0 ? 'any' : type}`;

/// One row's movements reduced: per clock (`typeName`), the offsets (ms) of its events from the action's request.
export function movementsOf(events, startedAt) {
  const by = {};
  for (const e of events) (by[typeName(e.state, e.type)] ??= []).push(r1(e.at - startedAt));
  return by;
}

/// The diagnosis table: per action, how many rows moved each clock (the any-type's and each type's), and how many rows
/// moved the HID any-type clock with no HID type 0-40 moving, or any of #683's typed list.
export function summarize(rows) {
  const actions = {};
  for (const row of rows.filter(r => !r.error)) {
    const a = actions[row.action] ??= {rows: 0, clocks: {}, anyOnly: 0, menuPressTypes: 0};
    a.rows++;
    const clocks = Object.keys(row.moved ?? {});
    for (const clock of clocks) a.clocks[clock] = (a.clocks[clock] ?? 0) + 1;
    const hidTyped = clocks.filter(c => c.startsWith('hid:') && c !== 'hid:any');
    if (clocks.includes('hid:any') && hidTyped.length === 0) a.anyOnly++;
    if (hidTyped.some(c => MENU_PRESS_TYPES.includes(Number(c.slice(4))))) a.menuPressTypes++;
  }
  return actions;
}

export function render(report) {
  const lines = [`# input-clock (#695) diagnosis: ${report.result}`, '',
    `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}; macOS ${report.os ?? '?'}${report.chrome ? `; Chrome for Testing ${report.chrome}` : ''}`,
    `- sampler: ${JSON.stringify(report.sampler ?? {})}`];
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  const summary = report.summary ?? {};
  const clocks = [...new Set(Object.values(summary).flatMap(a => Object.keys(a.clocks)))].sort((a, b) => {
    const k = c => [c.startsWith('hid') ? 0 : 1, c.endsWith('any') ? -1 : Number(c.slice(4))];
    const [x, y] = [k(a), k(b)];
    return x[0] - y[0] || x[1] - y[1];
  });
  lines.push('', `Rows in which each clock moved (hid: the HID system state, ses: the combined session state; any: the any-type reading). anyOnly: the HID any-type moved with no HID type 0-40; menuPress: a type of #683's list moved.`, '',
    `| action | rows | anyOnly | menuPress | ${clocks.join(' | ')} |`, `|---|---|---|---|${clocks.map(() => '---').join('|')}|`);
  for (const [action, a] of Object.entries(summary)) {
    lines.push(`| ${action} | ${a.rows} | ${a.anyOnly} | ${a.menuPressTypes} | ${clocks.map(c => a.clocks[c] ?? 0).join(' | ')} |`);
  }
  return `${lines.join('\n')}\n`;
}

/// The side tool as a child: `ask(op)` answers its one JSON line.
function startTool(path) {
  const child = spawn(path, [], {stdio: ['pipe', 'pipe', 'inherit']});
  const waiting = [];
  createInterface({input: child.stdout}).on('line', line => {
    const next = waiting.shift();
    if (next) { try { next(JSON.parse(line)); } catch { next({error: 'bad answer'}); } }
  });
  const ask = q => new Promise(resolve => { waiting.push(resolve); child.stdin.write(`${JSON.stringify(q)}\n`); });
  return {ask, stop: () => { try { child.stdin.end(); child.kill(); } catch {} }};
}

function buildApp({scratch, source, name, bundleId, executable}) {
  const app = join(scratch, `${name}.app`), macos = join(app, 'Contents/MacOS');
  fs.mkdirSync(macos, {recursive: true});
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, executable), source], {stdio: 'inherit', timeout: 300_000});
  fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${bundleId}</string>
<key>CFBundleName</key><string>${name}</string>
<key>CFBundleExecutable</key><string>${executable}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'inherit'});
  return app;
}

/// What a row keeps of an answer: ok or its error, the route, and the watches' readings from the meta.
export function answerOf(result, error) {
  const meta = (error ? error.meta : result?.meta) ?? {};
  const d = meta.delivery, p = meta.popUpClick;
  return {
    ok: !error, ...(error ? {errorName: error.errorName ?? null, message: String(error.message ?? error).slice(0, 160)} : {}),
    route: meta.inputRoute ?? null,
    ...(d ? {delivery: {postedAt: d.postedAt, holdStartedAt: d.holdStartedAt, releasedAt: d.releasedAt, personInput: d.personInput, restores: d.restores,
      repairedAfterRelease: d.repairedAfterRelease, raiseLeft: d.raiseLeft, guardMs: d.guardMs, capped: d.capped}} : {}),
    ...(p ? {popUp: {kind: p.kind ?? null, effect: p.effect ?? null, activated: p.activated ?? false, restored: p.restored ?? null, kept: p.kept ?? null}} : {}),
    ...(meta.foregroundIdle ? {foregroundIdle: meta.foregroundIdle} : {}),
    ...(meta.afterActionRepairs ? {afterActionRepairs: meta.afterActionRepairs.repairs} : {}),
  };
}

async function diagnose({out, only}) {
  assertGithubHosted(process.env, process.platform, 'the input-clock diagnosis');
  const {scratch, home, report, finish} = stage({name: 'input-clock-diagnose', issue: 695, out});
  Object.assign(report, {rows: []});
  let engine = null, tool = null, fixture = null, server = null, chromePid = null;
  const clients = {};
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
    const app = buildApp({scratch, source: FIXTURE, name: 'InputClock', bundleId: BUNDLE_ID, executable: 'input-clock-fixture'});
    const toolPath = join(scratch, 'input-clock-tool');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', toolPath, TOOL], {stdio: 'inherit', timeout: 300_000});
    tool = startTool(toolPath);
    typingAidsOff();
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const person = await waitFor(() => { const f = frontmostProcess(); return f?.bundleId === TEXTEDIT_BUNDLE_ID && f.pid; }, 'TextEdit did not come to the front');
    await sleep(1_000);
    report.personPlaced = await tool.ask({op: 'place', pid: person, frame: PERSON_FRAME});
    const personFront = () => frontmostProcess()?.pid === person;
    const bringPerson = async () => {
      execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      await waitFor(personFront, 'TextEdit did not come back to the front', 10_000);
    };
    const open = appPath => execFileSync('/usr/bin/open', engine.underHome(['-a', appPath]), {stdio: 'ignore', timeout: 15_000});
    const client = desktop => (clients[desktop] ??= desktop === 'shared' ? engine.newClient()
      : createEngineClient({nodeRepl: engineNodeRepl({open}), appPath: engine.installed.bundlePath, desktop}));
    const resetClients = () => { for (const k of Object.keys(clients)) { try { clients[k].close(); } catch {} delete clients[k]; } };
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const observe = async (desktop, target) => {
      const {result} = await client(desktop).execute('get_app_state', {app: target, includeScreenshot: true, outputDirectory: screenshots});
      return result;
    };
    const imagePoint = (shot, p) => {
      const win = shot?.window?.frame, image = shot?.screenshot;
      if (!win || !image) throw new Error('no observation frame or screenshot');
      return {x: Math.floor((p.x - win.x) * image.width / win.width), y: Math.floor((p.y - win.y) * image.height / win.height)};
    };
    const centre = r => ({x: r.x + r.width / 2, y: r.y + r.height / 2});

    const launchFixture = async mode => {
      if (fixture) { try { process.kill(fixture.pid); } catch {} await sleep(800); }
      const log = join(scratch, `fixture-${mode}.jsonl`);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', app, '--args', '--log', log, '--mode', mode, '--x', String(FIXTURE_AT.x), '--y', String(FIXTURE_AT.y)],
        {stdio: 'ignore', timeout: 15_000});
      const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), `the ${mode} fixture did not start`);
      fixture = {mode, log, pid: ready.pid, ready};
      await sleep(500);
      if (!personFront()) await bringPerson();
      return fixture;
    };
    const menuOpen = () => { const menus = readLines(fixture.log).filter(r => r.event === 'menu'); return menus.at(-1)?.state === 'open'; };

    let chrome = null;
    const chromeStage = async () => {
      if (chrome) return chrome;
      const placed = await placeChromeForTesting();
      report.chrome = placed.version;
      server = await pageServer();
      const userDataDir = join(scratch, 'chrome-user-data');
      fs.mkdirSync(join(userDataDir, 'Default'), {recursive: true, mode: 0o700});
      fs.writeFileSync(join(userDataDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
      const args = chromeArgs({userDataDir, url: server.url, placement: CHROME_FRAME});
      args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
      await waitFor(() => server.events.some(e => e.type === 'load'), 'the page did not report its load in Chrome for Testing', 180_000);
      chromePid = await waitFor(() => runningApps(CHROME_FOR_TESTING_BUNDLE_ID)[0]?.pid, 'Chrome for Testing did not register');
      await sleep(1_000);
      if (!personFront()) await bringPerson();
      chrome = {app: placed.appPath};
      return chrome;
    };

    // One action: its observation first (outside the window), then the request; -> {result, error}.
    const act = async action => {
      const call = async (desktop, method, args, lineage) => {
        try { return {result: (await client(desktop).execute(method, args, {lineage})).result}; } catch (error) { return {error}; }
      };
      const f = fixture?.ready;
      switch (action) {
        case 'idle': return {pre: null, run: async () => ({result: null})};
        case 'person-key': return {pre: null, run: async () => { await tool.ask({op: 'post', kind: 'key', afterMs: 0}); await sleep(120); return {result: null}; }};
        case 'person-click': return {pre: null, run: async () => { await tool.ask({op: 'post', kind: 'click', afterMs: 0, ...PERSON_CLICK}); await sleep(150); return {result: null}; }};
        case 'person-move': return {pre: null, run: async () => {
          const c = await tool.ask({op: 'cursor'});
          await tool.ask({op: 'post', kind: 'move', afterMs: 0, x: c.x ?? 300, y: c.y ?? 300}); await sleep(120); return {result: null};
        }};
        case 'r3-shared': case 'r3-raise': case 'r3-dedicated': case 'popup': case 'popup-raise': {
          const desktop = action === 'r3-dedicated' ? 'dedicated' : 'shared';
          const shot = await observe(desktop, app);
          const point = imagePoint(shot, centre(action.startsWith('popup') ? f.popup : f.target));
          return {pre: shot, run: () => call(desktop, 'click', {app, ...point}, shot.lineage)};
        }
        case 'ax-press': {
          const shot = await observe('shared', app);
          const node = (shot.nodes ?? []).find(n => n?.role === 'AXButton' && /Press/.test(`${n.title ?? ''} ${n.label ?? ''} ${n.description ?? ''}`));
          if (!node?.token) throw new Error('no Press button in the observation');
          return {pre: shot, run: () => call('shared', 'click', {app, element: node.token}, shot.lineage)};
        }
        case 'type-text': {
          const shot = await observe('shared', app);
          return {pre: shot, run: () => call('shared', 'type_text', {app, text: 'abc'}, shot.lineage)};
        }
        case 'press-key': {
          const shot = await observe('shared', app);
          return {pre: shot, run: () => call('shared', 'press_key', {app, key: 'Right'}, shot.lineage)};
        }
        case 'route4': {
          const shot = await observe('shared', chrome.app);
          const target = pageTarget(shot);
          if (!target) throw new Error('the page was not found in Chrome for Testing\'s observation');
          return {pre: shot, run: () => call('shared', 'click', {app: chrome.app, ...target}, shot.lineage)};
        }
        default: throw new Error(`no action ${action}`);
      }
    };

    const actions = only ? ACTIONS.filter(a => only.includes(a)) : ACTIONS;
    for (const action of actions) {
      resetClients();
      if (action === 'route4') await chromeStage();
      else if (!fixture || fixture.mode !== (FIXTURE_MODE[action] ?? 'plain')) await launchFixture(FIXTURE_MODE[action] ?? 'plain');
      const reps = action.startsWith('person-') ? PERSON_REPS : REPS;
      for (let rep = 0; rep <= reps; rep++) {  // rep 0 warms up and is not counted
        const row = {action, rep, ...(rep === 0 ? {warmup: true} : {})};
        try {
          if (fixture && menuOpen()) await waitFor(() => !menuOpen(), 'the fixture\'s menu did not close', 5_000);
          if (!personFront()) { await bringPerson(); row.personBroughtBack = true; }
          const step = await act(action);
          await sleep(QUIET_MS);
          row.frontBefore = personFront();
          const startedAt = Date.now();
          const {result, error} = await step.run();
          const answeredAt = Date.now();
          await sleep(SETTLE_MS);
          row.ms = answeredAt - startedAt;
          if (result !== null || error) row.answer = answerOf(result, error);
          const {events} = await tool.ask({op: 'events', from: startedAt, to: answeredAt + SETTLE_MS - 20});
          row.moved = movementsOf(events ?? [], startedAt);
          if (row.answer?.delivery?.postedAt) row.postedAtMs = row.answer.delivery.postedAt - startedAt;
          row.frontAfter = personFront();
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
        }
        if (!row.warmup) report.rows.push(row);
        console.log(`ROW ${JSON.stringify(row)}`);
      }
    }
    report.sampler = await tool.ask({op: 'stats'});
    report.summary = summarize(report.rows);
    return finish(0, render);
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
    report.summary = summarize(report.rows);
    return finish(2, render);
  } finally {
    for (const c of Object.values(clients)) { try { c.close(); } catch {} }
    if (fixture) { try { process.kill(fixture.pid); } catch {} }
    if (chromePid) { try { process.kill(chromePid); } catch {} }
    tool?.stop();
    await server?.close();
    stopEngine();
  }
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const {values} = parseArgs({args: rest, options: {out: {type: 'string'}, only: {type: 'string'}}});
  if (command !== 'diagnose' || !values.out) { console.error('usage: input-clock-hosted.mjs diagnose --out <dir> [--only <action,action>]'); return 2; }
  return diagnose({out: values.out, only: values.only?.split(',')});
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
