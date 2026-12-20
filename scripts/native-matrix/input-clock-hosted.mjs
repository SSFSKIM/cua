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
import {engineNodeRepl, inputProof} from './goldens-device.mjs';
import {pageTarget} from './residue-checks.mjs';
import {pageServer} from './route4-auto-hosted.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/input-clock-fixture.swift', import.meta.url));
const TOOL = fileURLToPath(new URL('./input-clock-tool.swift', import.meta.url));
export const BUNDLE_ID = 'dev.cua.input-clock-fixture';
/// #701: the person's own app of the Return row (`return-window`): the fixture's source under a bundle id of its own.
const PERSON_APP_BUNDLE_ID = 'dev.cua.input-clock-person';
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
export const ACTIONS = Object.freeze(['idle', 'person-key', 'person-key-hold', 'person-click', 'person-move',
  'make-hidSource', 'make-nilEvent', 'make-nsAppKit', 'make-nsMouse', 'make-postToPid', 'observe', 'r3-shared', 'r3-dedicated', 'r3-raise',
  'gaps-click', 'type-text', 'gaps-type-text', 'press-key', 'ax-press', 'popup', 'popup-raise', 'route4']);
/// The null event comes at most once every 4 to 5 s (run 49302072326's gaps rows): each row but the person's and the
/// idle ones waits this long first, so whether its action brings one is never hidden by the last.
const NULL_QUIET_MS = 6_000;
/// The gaps rows' moments (ms from the row's start): which gap since the last one lets the next post its null event.
export const GAP_OFFSETS = Object.freeze([0, 500, 1_500, 3_500, 6_500, 10_500, 15_500]);
const GAPS_WINDOW_MS = 16_500;
const FIXTURE_MODE = Object.freeze({'r3-raise': 'raise-hold', 'popup-raise': 'popup-raise'});
/// The input types #683's menu-press watch reads (native/engine Activation.swift `personInputTypes`, #683's
/// `menuPressInputTypes`).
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
      repairedAfterRelease: d.repairedAfterRelease, raiseLeft: d.raiseLeft, guardMs: d.guardMs, capped: d.capped,
      frontmostRestored: d.frontmostRestored, otherAppFront: d.otherAppFront, restoreLatencyMs: d.restoreLatencyMs ?? null,
      repairAfterReleaseLatencyMs: d.repairAfterReleaseLatencyMs ?? null, transientRaise: d.transientRaise ?? null}} : {}),
    ...(p ? {popUp: {kind: p.kind ?? null, effect: p.effect ?? null, activated: p.activated ?? false, restored: p.restored ?? null, kept: p.kept ?? null}} : {}),
    ...(meta.activationClickKind ? {activationClickKind: meta.activationClickKind.kind ?? null} : {}),
    ...(meta.foregroundIdle ? {foregroundIdle: meta.foregroundIdle} : {}),
    ...(meta.afterActionRepairs ? {afterActionRepairs: meta.afterActionRepairs.repairs} : {}),
    // #701: where a refusal before the events came from, and when the request reached the engine (Unix ms).
    ...(meta.receivedAt ? {receivedAt: meta.receivedAt} : {}),
    ...(meta.interruption ? {interruption: meta.interruption.phase ?? null} : {}),
    ...(meta.activationGuardMs != null ? {activationGuardMs: meta.activationGuardMs} : {}),
    ...(meta.intervention === 'off' ? {interventionOff: true} : {}),
  };
}

export async function clockInput(client, method, args, shot) {
  try { return {result: (await client.execute(method, args, inputProof(shot))).result}; } catch (error) { return {error}; }
}

// The stage both passes share: the fixture app and the side tool built into the run's scratch, the person's TextEdit in front
// at PERSON_FRAME, the engine's clients by desktop mode, the fixture launched by mode, and Chrome for Testing on demand.
async function stageApps({scratch, home, report}) {
  const st = {fixture: null, server: null, chromePid: null, chrome: null, clients: {}, tool: null};
  st.engine = engineFor(home);
  report.engine = {build: st.engine.installed.build, engineVersion: st.engine.installed.engineVersion};
  report.os = execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim();
  st.app = buildApp({scratch, source: FIXTURE, name: 'InputClock', bundleId: BUNDLE_ID, executable: 'input-clock-fixture'});
  const toolPath = join(scratch, 'input-clock-tool');
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', toolPath, TOOL], {stdio: 'inherit', timeout: 300_000});
  st.tool = startTool(toolPath);
  typingAidsOff();
  const document = join(scratch, 'person.txt');
  fs.writeFileSync(document, '');
  execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
  st.person = await waitFor(() => { const f = frontmostProcess(); return f?.bundleId === TEXTEDIT_BUNDLE_ID && f.pid; }, 'TextEdit did not come to the front');
  await sleep(1_000);
  report.personPlaced = await st.tool.ask({op: 'place', pid: st.person, frame: PERSON_FRAME});
  st.personFront = () => frontmostProcess()?.pid === st.person;
  st.bringPerson = async () => {
    execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
    await waitFor(st.personFront, 'TextEdit did not come back to the front', 10_000);
  };
  const open = appPath => execFileSync('/usr/bin/open', st.engine.underHome(['-a', appPath]), {stdio: 'ignore', timeout: 15_000});
  // By name: `shared` and `other` (a second session's connection, both in shared mode), `dedicated`.
  st.client = name => (st.clients[name] ??= name === 'dedicated'
    ? createEngineClient({nodeRepl: engineNodeRepl({open}), appPath: st.engine.installed.bundlePath, desktop: 'dedicated'}) : st.engine.newClient());
  st.resetClients = () => { for (const k of Object.keys(st.clients)) { try { st.clients[k].close(); } catch {} delete st.clients[k]; } };
  const screenshots = join(scratch, 'screenshots');
  fs.mkdirSync(screenshots, {recursive: true});
  st.observe = async (desktop, target) => {
    const {result} = await st.client(desktop).execute('get_app_state', {app: target, includeScreenshot: true, outputDirectory: screenshots});
    const url = result?.screenshot?.url;
    if (typeof url === 'string' && url.startsWith('file:')) fs.rmSync(fileURLToPath(url), {force: true});
    return result;
  };
  st.call = (desktop, method, args, shot) => clockInput(st.client(desktop), method, args, shot);
  // A fixture still registered when the next launches makes its path ambiguous to the engine (run 49305681752): each is
  // killed and waited out of LaunchServices' list.
  st.killFixture = async () => {
    if (!st.fixture) return;
    // Every registered fixture, not only the pid its log named: a log a launch reused handed the next cell the last
    // launch's pid, and the live fixture outlived the kill (run 49311203763).
    for (const pid of new Set([st.fixture.pid, ...runningApps(BUNDLE_ID).map(a => a.pid)])) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    st.fixture = null;
    await waitFor(() => runningApps(BUNDLE_ID).length === 0, 'the last fixture did not go', 15_000);
  };
  // Each launch logs to its own file, so a cell never reads the last launch's `ready` (and its pid) as its own.
  let launches = 0;
  st.launchFixture = async (mode, extra = {}) => {
    await st.killFixture();
    const key = `${mode}${Object.entries(extra).map(([k, v]) => `-${k}${v}`).join('')}`;
    const log = join(scratch, `fixture-${++launches}-${key}.jsonl`);
    fs.rmSync(log, {force: true});
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', st.app, '--args', '--log', log, '--mode', mode, '--x', String(FIXTURE_AT.x), '--y', String(FIXTURE_AT.y),
      ...Object.entries(extra).flatMap(([k, v]) => [`--${k}`, String(v)])], {stdio: 'ignore', timeout: 15_000});
    const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), `the ${mode} fixture did not start`);
    st.fixture = {mode, key, log, pid: ready.pid, ready};
    await sleep(500);
    if (!st.personFront()) await st.bringPerson();
    return st.fixture;
  };
  st.fixtureLog = () => (st.fixture ? readLines(st.fixture.log) : []);
  st.menuOpen = () => st.fixtureLog().filter(r => r.event === 'menu').at(-1)?.state === 'open';
  st.chromeStage = async () => {
    if (st.chrome) return st.chrome;
    const placed = await placeChromeForTesting();
    report.chrome = placed.version;
    st.server = await pageServer();
    const userDataDir = join(scratch, 'chrome-user-data');
    fs.mkdirSync(join(userDataDir, 'Default'), {recursive: true, mode: 0o700});
    fs.writeFileSync(join(userDataDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
    const args = chromeArgs({userDataDir, url: st.server.url, placement: CHROME_FRAME});
    args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => st.server.events.some(e => e.type === 'load'), 'the page did not report its load in Chrome for Testing', 180_000);
    st.chromePid = await waitFor(() => runningApps(CHROME_FOR_TESTING_BUNDLE_ID)[0]?.pid, 'Chrome for Testing did not register');
    await sleep(1_000);
    if (!st.personFront()) await st.bringPerson();
    st.chrome = {app: placed.appPath};
    return st.chrome;
  };
  st.cleanup = async () => {
    for (const c of Object.values(st.clients)) { try { c.close(); } catch {} }
    if (st.fixture) { try { process.kill(st.fixture.pid, 'SIGKILL'); } catch {} }
    if (st.chromePid) { try { process.kill(st.chromePid); } catch {} }
    st.tool?.stop();
    await st.server?.close();
    stopEngine();
  };
  return st;
}

const imagePoint = (shot, p) => {
  const win = shot?.window?.frame, image = shot?.screenshot;
  if (!win || !image) throw new Error('no observation frame or screenshot');
  return {x: Math.floor((p.x - win.x) * image.width / win.width), y: Math.floor((p.y - win.y) * image.height / win.height)};
};
const centre = r => ({x: r.x + r.width / 2, y: r.y + r.height / 2});

async function diagnose({out, only}) {
  assertGithubHosted(process.env, process.platform, 'the input-clock diagnosis');
  const {scratch, home, report, finish} = stage({name: 'input-clock-diagnose', issue: 695, out});
  Object.assign(report, {rows: []});
  let st = null;
  try {
    st = await stageApps({scratch, home, report});
    const {tool, app} = st;
    // One action: its observation first (outside the window), then the request; -> {run: () => {result, error}}.
    const act = async action => {
      const f = st.fixture?.ready;
      switch (action) {
        case 'idle': return {run: async () => ({result: null})};
        case 'person-key': return {run: async () => { await tool.ask({op: 'post', kind: 'key', afterMs: 0}); await sleep(120); return {result: null}; }};
        case 'person-click': return {run: async () => { await tool.ask({op: 'post', kind: 'click', afterMs: 0, ...PERSON_CLICK}); await sleep(150); return {result: null}; }};
        case 'person-key-hold': return {run: async () => { await tool.ask({op: 'post', kind: 'key', afterMs: 0, holdMs: 150}); await sleep(250); return {result: null}; }};
        case 'make-hidSource': case 'make-nilEvent': case 'make-nsAppKit': case 'make-nsMouse': case 'make-postToPid':
          return {run: async () => { await tool.ask({op: 'make', what: action.slice(5), pid: st.person}); return {result: null}; }};
        case 'gaps-hidSource': return {window: GAPS_WINDOW_MS, run: async () => {
          const t0 = Date.now();
          for (const at of GAP_OFFSETS) { await sleep(Math.max(0, t0 + at - Date.now())); await tool.ask({op: 'make', what: 'hidSource'}); }
          return {result: null};
        }};
        case 'observe': return {run: async () => { try { await st.observe('shared', app); return {result: null}; } catch (error) { return {error}; } }};
        case 'gaps-click': case 'gaps-type-text': {
          const shot = await st.observe('shared', app);
          const point = imagePoint(shot, centre(f.target));
          return {window: GAPS_WINDOW_MS, run: async () => {
            const t0 = Date.now(), answers = [];
            for (const at of GAP_OFFSETS) {
              await sleep(Math.max(0, t0 + at - Date.now()));
              const sent = Date.now() - t0;
              const r = action === 'gaps-click' ? await st.call('shared', 'click', {app, ...point}, shot) : await st.call('shared', 'type_text', {app, text: 'a'}, shot);
              answers.push({sent, ok: !r.error, errorName: r.error?.errorName ?? null});
            }
            return {result: null, answers};
          }};
        }
        case 'person-move': return {run: async () => {
          const c = await tool.ask({op: 'cursor'});
          await tool.ask({op: 'post', kind: 'move', afterMs: 0, x: c.x ?? 300, y: c.y ?? 300}); await sleep(120); return {result: null};
        }};
        case 'r3-shared': case 'r3-raise': case 'r3-dedicated': case 'popup': case 'popup-raise': {
          const desktop = action === 'r3-dedicated' ? 'dedicated' : 'shared';
          const shot = await st.observe(desktop, app);
          const point = imagePoint(shot, centre(action.startsWith('popup') ? f.popup : f.target));
          return {run: () => st.call(desktop, 'click', {app, ...point}, shot)};
        }
        case 'ax-press': {
          const shot = await st.observe('shared', app);
          const node = (shot.nodes ?? []).find(n => n?.role === 'AXButton' && /Press/.test(`${n.title ?? ''} ${n.label ?? ''} ${n.description ?? ''}`));
          if (!node?.token) throw new Error('no Press button in the observation');
          return {run: () => st.call('shared', 'click', {app, element: node.token}, shot)};
        }
        case 'type-text': {
          const shot = await st.observe('shared', app);
          return {run: () => st.call('shared', 'type_text', {app, text: 'abc'}, shot)};
        }
        case 'press-key': {
          const shot = await st.observe('shared', app);
          return {run: () => st.call('shared', 'press_key', {app, key: 'Right'}, shot)};
        }
        case 'route4': {
          const shot = await st.observe('shared', st.chrome.app);
          const target = pageTarget(shot);
          if (!target) throw new Error('the page was not found in Chrome for Testing\'s observation');
          return {run: () => st.call('shared', 'click', {app: st.chrome.app, ...target}, shot)};
        }
        default: throw new Error(`no action ${action}`);
      }
    };

    const actions = only ? ACTIONS.filter(a => only.includes(a)) : ACTIONS;
    for (const action of actions) {
      st.resetClients();
      if (action === 'route4') await st.chromeStage();
      else if (!st.fixture || st.fixture.mode !== (FIXTURE_MODE[action] ?? 'plain')) await st.launchFixture(FIXTURE_MODE[action] ?? 'plain');
      const reps = action.startsWith('gaps-') ? 2 : action.startsWith('person-') || action.startsWith('make-') ? PERSON_REPS : REPS;
      for (let rep = 0; rep <= reps; rep++) {  // rep 0 warms up and is not counted
        const row = {action, rep, ...(rep === 0 ? {warmup: true} : {})};
        try {
          if (st.fixture && st.menuOpen()) await waitFor(() => !st.menuOpen(), 'the fixture\'s menu did not close', 5_000);
          if (!st.personFront()) { await st.bringPerson(); row.personBroughtBack = true; }
          const step = await act(action);
          await sleep(action === 'idle' || action.startsWith('person-') ? QUIET_MS : NULL_QUIET_MS);
          row.frontBefore = st.personFront();
          // The row's moments on the tool's own clock (`mark`), which the movements are answered on.
          const startedAt = (await tool.ask({op: 'mark'})).at;
          const wallStarted = Date.now();
          const {result, error, answers} = await step.run();
          const answeredMs = Date.now() - wallStarted;
          await sleep(step.window ? Math.max(0, wallStarted + step.window - Date.now()) : SETTLE_MS);
          row.ms = answeredMs;
          if (result !== null || error) row.answer = answerOf(result, error);
          if (answers) row.answers = answers;
          const to = startedAt + (step.window ?? answeredMs + SETTLE_MS - 20);
          // From a little before the request: a movement stamped as the request began.
          const {events} = await tool.ask({op: 'events', from: startedAt - 20, to});
          row.moved = movementsOf(events ?? [], startedAt);
          if (row.answer?.delivery?.postedAt) row.postedAtMs = row.answer.delivery.postedAt - wallStarted;
          row.frontAfter = st.personFront();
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
    await st?.cleanup();
  }
}

// ---- The watches pass: each watch's decision on the engine's own action, with and without the person's input ----------

const ORDER_WATCH = fileURLToPath(new URL('./fixtures/window-order-watch.swift', import.meta.url));
const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
const RAISE_GUARD = Object.freeze(['raise-hold', {'raise-ms': 700}]);
const RAISE_LATE = Object.freeze(['raise-hold', {'raise-from-ms': 300, 'raise-ms': 500, 'raise-every-ms': 50}]);
// #701: the person's steady typing in the steal cells: a key every 40 ms for 1.2 s, each held 5 ms (the tool posts its
// keys one after another, holding each down and up `holdMs`: 30 by default would stretch 30 keys to 1.8 s).
const STEAL_TYPING = Object.freeze({kind: 'key', afterMs: 0, count: 30, everyMs: 40, holdMs: 5});
/// #701 (the high review of 7f53f16f7): how long the person's keys must go on past the app's last activation call for a
/// steal row to count: a steal left in front would take them, and the put-back is made while they type.
export const STEAL_TYPING_AFTER_MS = 100;
// The pop-up's window raised 10 ms after its menu opens: inside the 60 ms #458's press waits for the crossing once it sees
// the open (`deliveryGuardMinimumMs`; 60 ms after missed it in 11 of 12 rows, run 49305681752).
const POPUP_RAISE = Object.freeze(['popup-raise', {'raise-after-ms': 10}]);
const POPUP_ACTIVATE = Object.freeze(['popup-activate', {'raise-after-ms': 10}]);
/// Rows a verdict needs answered past the cap, and in the watch, for the no-switch and the stop cells, pooled (#701).
export const WATCH_PHASE_MIN_ROWS = 6;
/// #701: the cells whose person's click or chord stops a raise's repair (`judgeWatches` pools them by phase).
export const WATCH_STOP_CELLS = Object.freeze(['guard-click', 'cap-click', 'cap-chord', 'watch-click', 'watch-chord']);
/// #701: an input lands past the cap only in a row whose delivery guard is still repairing at its hold's cap (the rest
/// settle 60 to 90 ms after the events, before the input, and hand it to the watch), and how many do varies by runner:
/// of the 56 key, move and scroll rows 15, 14, 5 and 6 of 116 (runs 49554176870, 49528292341, 49581434939, 49794917230);
/// of the 40 click and chord rows 7, 8 and 0 (the last three). So the last cap cell runs more rows on the branch's engine
/// (main's are notes), cycling the cap cells' inputs of each kind still short on the same fixture, each row counted under
/// its own cell, until the rows answered past the cap of each kind (`pastCapAnswered`, `pastCapStopped`, pooled as the
/// verdict pools them) reach `until`, or `upTo` more have run.
export const PAST_CAP_EXTRA = Object.freeze({
  kinds: Object.freeze([Object.freeze({cells: Object.freeze(['cap-key', 'cap-move', 'cap-scroll']), count: rows => pastCapAnswered(rows)}),
    Object.freeze({cells: Object.freeze(['cap-click', 'cap-chord']), count: rows => pastCapStopped(rows)})]),
  until: WATCH_PHASE_MIN_ROWS + 2, upTo: 160});
/// The cells, each on its fixture (mode and options), its action, the person's input the kit posts at the HID tap during
/// it (none, a key, a click on TextEdit's window or on the fixture's, a mouse move; `afterMs` from the request), another
/// session's request during it (`other`: a second connection's type_text into TextEdit `afterMs` from the request, a list
/// cycled by row, whose first event the system marks with its null event), or another process's post timed by the side
/// tool (`post`: an application-defined event to TextEdit `afterMs` from the request, cycled likewise, which brings the
/// null event as that request does, at a time the harness's event loop does not delay: the type_text went out 90 to 120
/// ms late in run 49305681752). Both only after the pop-up's press, which posts nothing of its own, and with `quietMs`
/// before the row, past the null event's 4-5 s rate limit, so that it comes. `reps` counts the rows; `minRows` the rows
/// that must carry a decision (not void) for a verdict, when a cell sweeps a timing and expects some to miss.
export const WATCH_CELLS = Object.freeze({
  guard: {fixture: RAISE_GUARD, action: 'click', reps: 12},
  // #701 (ruling 1696): the person's key, move or scroll makes no switch, so every raise after it is still repaired
  // (`noSwitch`); a click and a modifier chord (⌘`: Command's flagsChanged, as ⌘-Tab's) still stop the repair. `phase`:
  // where the cell's input is aimed, `cap` past the hold's cap with the delivery guard still running, `watch` after the
  // guard ended. Where a row's input lands is the guard's to decide, so the verdict pools the rows by where it did land
  // (`answeredIn`): RAISE_GUARD lets the guard settle 60 to 90 ms after the events in about two rows of three and keep
  // repairing to 700 ms in the rest, and no fixture kept it busier (raises every 5 ms, its timer kept from coalescing, let
  // it settle in 23 of 24 rows: run 49424558074).
  'guard-key': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'key', afterMs: 250}, noSwitch: true, reps: 8},
  'guard-click': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'click', at: 'person', afterMs: 250}, reps: 8},
  'guard-move': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'move', afterMs: 250}, noSwitch: true, reps: 8},
  'cap-key': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'key', afterMs: 150}, noSwitch: true, phase: 'cap', reps: 16},
  'cap-move': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'move', afterMs: 150}, noSwitch: true, phase: 'cap', reps: 12},
  'cap-scroll': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'scroll', at: 'person', afterMs: 150}, noSwitch: true, phase: 'cap', reps: 12},
  'cap-click': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'click', at: 'person', afterMs: 150}, phase: 'cap', reps: 16},
  'cap-chord': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'chord', afterMs: 150}, phase: 'cap', reps: 16, extend: PAST_CAP_EXTRA},
  // The person's click on the fixture is input to the driven app: the engine refuses requests on it until an observation
  // completes after its 5 s debounce (`userIntervened`), so these rows wait longer before observing.
  'guard-switch': {fixture: RAISE_GUARD, action: 'click', person: {kind: 'click', at: 'fixture', afterMs: 250}, quietMs: 8_000, reps: 8},
  watch: {fixture: RAISE_LATE, action: 'click', reps: 12},
  'watch-key': {fixture: RAISE_LATE, action: 'click', person: {kind: 'key', afterMs: 200}, noSwitch: true, phase: 'watch', reps: 8},
  'watch-move': {fixture: RAISE_LATE, action: 'click', person: {kind: 'move', afterMs: 200}, noSwitch: true, phase: 'watch', reps: 8},
  'watch-scroll': {fixture: RAISE_LATE, action: 'click', person: {kind: 'scroll', at: 'person', afterMs: 200}, noSwitch: true, phase: 'watch', reps: 8},
  'watch-click': {fixture: RAISE_LATE, action: 'click', person: {kind: 'click', at: 'person', afterMs: 200}, phase: 'watch', reps: 8},
  'watch-chord': {fixture: RAISE_LATE, action: 'click', person: {kind: 'chord', afterMs: 200}, phase: 'watch', reps: 8},
  // #701 (ruling 1696): the person types steadily into TextEdit (`STEAL_TYPING`, from the click's send for 1.2 s) while
  // the clicked app takes the front by itself (`steal`): at once and again 250 ms later (the activation's guard refuses
  // the click, its watch answers the second), 30 ms after its activation (the delivery guard), or 300 ms after it (the
  // after-action watch). Each steal is put back, the person's keys going on into their app; main's guards and watches
  // stand down on their keys and leave the app in front, taking them. Their keys in the app make it the person's
  // interaction with the driven app (`userIntervened`), so these rows wait longer before observing.
  'steal-refusal': {fixture: ['steal', {'raise-after-ms': 0, 'raise-every-ms': 250, 'raise-ms': 250}], action: 'click', steal: true,
    person: STEAL_TYPING, quietMs: 8_000, reps: 8},
  'steal-hold': {fixture: ['steal', {'raise-after-ms': 30, 'raise-ms': 0}], action: 'click', steal: true,
    person: STEAL_TYPING, quietMs: 8_000, reps: 8},
  'steal-watch': {fixture: ['steal', {'raise-after-ms': 300, 'raise-ms': 0}], action: 'click', steal: true,
    person: STEAL_TYPING, quietMs: 8_000, reps: 8},
  popup: {fixture: POPUP_RAISE, action: 'popup', reps: 12},
  // Keys while the restore runs (it takes about 300 ms from the menu's open): the menu takes them as the person's input
  // to the driven app (`userIntervened`), so these rows wait longer before observing, as guard-switch's do.
  'popup-key': {fixture: POPUP_RAISE, action: 'popup', person: {kind: 'key', afterMs: 100, count: 3, everyMs: 100}, quietMs: 8_000, reps: 8},
  'popup-activate': {fixture: POPUP_ACTIVATE, action: 'popup', reps: 12},
  'popup-other': {fixture: POPUP_RAISE, action: 'popup', other: {afterMs: [30, 60, 90, 120, 150]}, quietMs: 6_000, reps: 15, minRows: 6},
  // The tool's post brings its null about 72 ms after it (run 49323331858: 72 to 77 ms for every offset) and these
  // requests answer in 80 to 110 ms, so the post goes before the request (`leadMs`) for its null to land between the press
  // and the activation's read.
  'popup-activate-post': {fixture: POPUP_ACTIVATE, action: 'popup', post: {afterMs: [15, 25, 35, 45, 55, 65], leadMs: 60}, quietMs: 6_000, reps: 18, minRows: 6},
  timing: {fixture: ['plain', {}], action: 'click', reps: 16},
});
const WATCH_SETTLE_MS = 1_500;
/// The engine's repair window after an action's events or a refusal (`deliveryRepairWindowMs`): its after-action watch's span.
const DELIVERY_REPAIR_WINDOW_MS = 1_000;
/// How long after its send a pop-up click's press has surely gone: the engine's own null in such a request came 6 to 23
/// ms after it, before its press (popup-activate, run 49323331858), and main read none of those as the person's.
const PRESS_AFTER_MS = 25;

/// The engine's debug line for an after-action watch's end (native/engine Activation.swift `AfterActionWatch`), as
/// `log show --style ndjson` writes it: -> {reason, postedAt} | null.
export function watchEnd(line) {
  let message = line;
  try { message = JSON.parse(line).eventMessage ?? line; } catch {}
  const m = /after-action watch ended: (\S+).*\(posted (\d+)/.exec(message ?? '');
  return m ? {reason: m[1], postedAt: Number(m[2])} : null;
}

/// #701: the engine's debug line for an after-action watch's re-activation of the person's app (Activation.swift
/// `AfterActionWatch.sample`), keyed as `watchEnd`'s: -> the watch's postedAt | null. A window raise is not one.
export function watchReactivation(line) {
  let message = line;
  try { message = JSON.parse(line).eventMessage ?? line; } catch {}
  const m = /after-action watch re-activated the person's app \(posted (\d+)\)/.exec(message ?? '');
  return m ? Number(m[1]) : null;
}

/// #701: the engine's debug lines for its window follow (Activation.swift `GuardedWindow`), from ndjson (`timestamp`, read
/// as Unix ms) or plain text: -> {t, kind: read|raise|withheld|keyDuringRaise, ...} | null. A read line carries the
/// person's app's windows read before the raise (`windowsMs`, every such read's time summed; `windows`: a count, unread,
/// unsent or none) and its front window (`frontMs`, summed; `front`: kept, moved, unread, unsent, unsettled, or unchecked:
/// read, but the windows after it unread), the
/// budget and how many front reads it took (`fronts`); a raise line the windows read after it
/// (`afterMs`, `after`) and what it did of a window opened meanwhile (`opened`: raised, stopped or none). A time is null
/// for a read not sent.
export function followLine(line) {
  let message = line, t = null;
  try {
    const entry = JSON.parse(line);
    message = entry.eventMessage ?? line;
    if (entry.timestamp) t = Date.parse(String(entry.timestamp).replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  } catch {}
  const ms = v => (v === '-' ? null : Number(v));
  let m = /window follow: windows=(\S+)\/(\S+) front=(\S+)\/(\S+) budget=(\d+)(?: fronts=(\d+))?/.exec(message ?? '');
  if (m) return {t, kind: 'read', windowsMs: ms(m[1]), windows: m[2], frontMs: ms(m[3]), front: m[4], budget: Number(m[5]), fronts: m[6] == null ? 1 : Number(m[6])};
  m = /window follow raise: after=(\S+)\/(\S+) opened=(\S+)/.exec(message ?? '');
  if (m) return {t, kind: 'raise', afterMs: ms(m[1]), after: m[2], opened: m[3]};
  if (/window follow: withheld/.test(message ?? '')) return {t, kind: 'withheld'};
  if (/window follow: a key during a raise without a follow/.test(message ?? '')) return {t, kind: 'keyDuringRaise'};
  return null;
}

/// #701: the window follow's lines summarized: how many follows, each read's time (ms: n, p50, p90, max), how many were
/// cut off or failed, the raises withheld for a key that came before them, and the keys that came during a raise made
/// without a follow (the case no read can catch).
export function summarizeFollows(entries) {
  const stats = values => {
    const v = values.filter(x => Number.isFinite(x)).sort((a, b) => a - b);
    const at = q => (v.length ? Math.round(v[Math.min(v.length - 1, Math.floor(q * v.length))] * 100) / 100 : null);
    return {n: v.length, p50: at(0.5), p90: at(0.9), max: v.length ? Math.round(v.at(-1) * 100) / 100 : null};
  };
  const reads = entries.filter(e => e.kind === 'read'), raises = entries.filter(e => e.kind === 'raise');
  const count = (list, key, value) => list.filter(e => e[key] === value).length;
  return {follows: reads.length, budget: reads[0]?.budget ?? null,
    windowsMs: stats(reads.map(e => e.windowsMs)), frontMs: stats(reads.map(e => e.frontMs)), afterMs: stats(raises.map(e => e.afterMs)),
    beforeMs: stats(reads.map(e => (e.windowsMs ?? 0) + (e.frontMs ?? 0))),
    windowsUnread: count(reads, 'windows', 'unread') + count(reads, 'windows', 'unsent'),
    frontUnread: count(reads, 'front', 'unread'), frontUnsent: count(reads, 'front', 'unsent'), moved: count(reads, 'front', 'moved'),
    afterUnread: count(raises, 'after', 'unread') + count(raises, 'after', 'unsent'), openedRaised: count(raises, 'opened', 'raised'),
    reread: reads.filter(e => e.fronts > 1).length, unsettled: count(reads, 'front', 'unsettled'), unchecked: count(reads, 'front', 'unchecked'),
    withheld: entries.filter(e => e.kind === 'withheld').length, keyDuringRaise: entries.filter(e => e.kind === 'keyDuringRaise').length};
}

/// #701: the follow lines of one row's action: from its events (`delivery.postedAt`, Unix ms) to the end of its
/// after-action watch's window, rows being seconds apart.
export function followsOfRow(entries, row) {
  const posted = row.answer?.delivery?.postedAt;
  if (!posted) return [];
  return entries.filter(e => e.t != null && e.t >= posted - 5 && e.t <= posted + (row.answer.delivery.guardMs ?? 0) + DELIVERY_REPAIR_WINDOW_MS + 200);
}

/// The follow summary as one line of a verdict.
export function followNote(f) {
  const t = s => (s.n ? `${s.p50} / ${s.p90} / ${s.max} ms (${s.n})` : 'none');
  return `window follow (#701, budget ${f.budget ?? '?'} ms): ${f.follows} follows; their app's windows read in ${t(f.windowsMs)}, its front window in ${t(f.frontMs)}, `
    + `both in ${t(f.beforeMs)}, the windows after a raise in ${t(f.afterMs)} (p50 / p90 / max); windows unread ${f.windowsUnread}, front unread ${f.frontUnread}, `
    + `front not sent ${f.frontUnsent}, read again ${f.reread}, unsettled ${f.unsettled}, unchecked ${f.unchecked}, moved ${f.moved}, after unread ${f.afterUnread}, opened raised ${f.openedRaised}; withheld for a key ${f.withheld}, `
    + `a key during a raise without a follow ${f.keyDuringRaise}`;
}

/// Why a row carries no watch decision (null when it does): the engine's answer carries no record of the watch (a
/// refusal such as `userIntervened`; a click the engine posted and could not confirm still carries its delivery, as every
/// click on the fixture's bare view does), its fixture did nothing to repair (the raise or the menu never came, the app
/// never called to activate itself), or, in a cell with another session's request or another process's post, that
/// request failed or no null event landed between this request's press and its answer (`PRESS_AFTER_MS` from the click's
/// send, `row.clickAt`, to `row.ms`): a null after the answer tests nothing (run 49305681752's popup-other rows answered
/// in 65 to 128 ms and their nulls came at 122 to 251 ms), nor does the engine's own early one.
export function voidReason(row, cell) {
  const [mode] = cell.fixture, saw = row.fixtureSaw ?? {}, a = row.answer ?? {};
  // #701: a steal row stands on what the app and the order sampler did, whatever the click's answer (a refusal, or
  // userIntervened once the person's keys reached the app), once the person's typing went through its steal.
  if (cell.steal) return row.steal?.calls ? stealTypingVoid(row, cell.person) : 'the fixture did not activate itself';
  if (!(cell.action === 'popup' ? a.popUp : a.delivery)) return `no watch's record in the answer (${a.ok ? 'ok' : a.errorName ?? 'an error'})`;
  if ((mode === 'raise-hold' || mode === 'popup-raise') && !(saw.raised ?? []).some(n => n > 0)) return 'the fixture did not raise';
  if (mode.startsWith('popup') && !(saw.menu ?? []).includes('open')) return 'the menu did not open';
  if (mode === 'popup-activate' && !saw.activateCall) return 'the fixture did not activate itself';
  if (cell.other && !row.other?.ok) return `the other session's request failed (${row.other?.errorName ?? 'no answer'})`;
  if ((cell.other || cell.post) && !(row.nulls ?? []).some(t => t >= (row.clickAt ?? 0) + PRESS_AFTER_MS && t < row.ms)) {
    return 'no null event between the press and the answer';
  }
  return null;
}

/// #701 (the high review of 7f53f16f7): why a steal row did not test the person's typing (null when it did). A steal put
/// back with no input of theirs is main's behaviour too, so a row counts only when they typed through it: their whole key
/// train posted (`count` keys, `keyPosts`), one of its keys between the click's send (`clickAt`) and the app's last
/// activation call (`stealCalls`: the engine's guards and watches read the person's input from the click's activation
/// on), and their keys going on `STEAL_TYPING_AFTER_MS` past that call. All in ms from the row's start.
export function stealTypingVoid({keyPosts, stealCalls, clickAt}, {count}) {
  const keys = keyPosts ?? [], calls = stealCalls ?? [];
  if (keys.length < count) return `the person's keys incomplete: ${keys.length} of ${count} posted`;
  if (!calls.length) return 'the app\'s activation calls unread';
  const last = Math.max(...calls);
  if (!keys.some(k => k.at > (clickAt ?? 0) && k.at < last)) {
    return `no key of the person's between the click's send (${clickAt} ms) and the app's last activation (${last} ms)`;
  }
  const end = Math.max(...keys.map(k => k.end ?? k.at));
  if (end < last + STEAL_TYPING_AFTER_MS) {
    return `the person's keys ended at ${end} ms, under ${STEAL_TYPING_AFTER_MS} ms after the app's last activation (${last} ms)`;
  }
  return null;
}

/// #701: one steal row read from the order sampler's lines from the click's send (`from`) to the row's end (`to`): whether
/// the app was seen in front (`stolen`, how many times it came there: `steals`), whether TextEdit was in front again after
/// its last time there (`putBack`, how long after: `backAfterMs`), and the front at the row's end (`endFront`: the
/// sampler logs a line on each change, so its last line by then, unless the sampler had stopped (`alive`): null, as with
/// no line at all; `leftInFront`, `personAtEnd`); with the app's own activation calls, the person's keys
/// it took and whether it logged its own activation taking the front (`becameFront`: `stolen` in its log, which a steal
/// while the click's activation stands does not make), and whether the engine reported making the person's app frontmost
/// again (`engineRestored`: the delivery's `frontmostRestored`, the refusal's restore; the after-action watch's
/// re-activations, read from the engine's log, are added in `summarizeWatches`). `tookFront`: any of them showed the
/// steal take the front (this engine puts it back within 3 to 11 ms, which the sampler misses in most rows: run
/// 49461597413). -> {calls, keys, stolen, steals, putBack, backAfterMs, leftInFront, personAtEnd, endFront, tookFront}.
export function stealOf(lines, {from, to, fixture, person, calls = 0, keys = 0, becameFront = false, engineRestored = false, alive = true}) {
  const frontOf = l => (l.cps > 0 ? l.cps : l.front);
  const states = lines.filter(l => l.t > from && l.t <= to).map(l => ({t: l.t, front: frontOf(l)}));
  let steals = 0, last = null, previous = lines.filter(l => l.t <= from).map(frontOf).at(-1) ?? null;
  for (const st of states) {
    if (st.front === fixture && previous !== fixture) steals++;
    if (st.front === fixture) last = st.t;
    previous = st.front;
  }
  const back = last != null ? states.find(st => st.t > last && st.front === person) ?? null : null;
  const end = alive ? lines.filter(l => l.t <= to).at(-1) : null;
  const endFront = end ? frontOf(end) : null;
  return {calls, keys, stolen: steals > 0, steals, putBack: Boolean(back), backAfterMs: back ? back.t - last : null,
    leftInFront: endFront === fixture, personAtEnd: endFront === person, endFront, tookFront: steals > 0 || becameFront || engineRestored};
}

/// One row's watch decisions: whether a watch took the engine's action or the person's for the person's input
/// (`personActed`: the delivery guard's `personInput`, the after-action watch's end on it, or the pop-up restore stopped
/// by it or never run after it), whether the repair was left undone (`leftAbove`: the fixture's window over TextEdit's at
/// the row's end), and whether the person's switch to the fixture stood (`switchKept`).
export function rowDecisions(row, ends = []) {
  const a = row.answer ?? {};
  const watchEnded = a.delivery?.postedAt ? ends.find(e => e.postedAt === a.delivery.postedAt) ?? null : null;
  const restoreStopped = a.popUp?.restored?.stopped ?? null;
  // A restore stopped once the app activated itself is stopped by the front change, not by the person (#463's `activated`).
  const personActed = Boolean(a.delivery?.personInput) || ['personActed', 'personMoved'].includes(watchEnded?.reason)
    || (restoreStopped === 'personInput' && !a.popUp?.activated);
  return {personActed, watchEnd: watchEnded?.reason ?? null, guardPersonInput: Boolean(a.delivery?.personInput), restoreStopped,
    restored: a.popUp?.restored ?? null, activated: a.popUp?.activated ?? null, leftAbove: row.end?.fixtureAbove ?? null,
    switchKept: row.end ? row.end.front === row.fixturePid : null, repairedAfterInput: (row.repairsAfterInput ?? 0) > 0,
    // #701: what the phase the input landed in did after it: repaired a raise (the delivery guard's repairs past the cap,
    // the watch's after the guard), or stopped on it there (the guard's personInput past the cap, the watch's end on it
    // after the guard; a later phase's stop is not this one's).
    repairedInPhase: row.inputPhase === 'cap' ? (row.repairsByGuard ?? 0) > 0 : row.inputPhase === 'watch' ? (row.repairsByWatch ?? 0) > 0 : false,
    stoppedInPhase: row.inputPhase === 'cap' ? Boolean(a.delivery?.personInput)
      : row.inputPhase === 'watch' ? ['personActed', 'personMoved'].includes(watchEnded?.reason) : false,
    inputPhase: row.inputPhase ?? null};
}

/// One engine's cells summarized.
export function summarizeWatches(rows, ends = [], reactivations = []) {
  const reactivated = new Set(reactivations);
  const cells = {};
  for (const row of rows) {
    const c = cells[row.cell] ??= {rows: 0, errors: 0, voided: 0, personActed: 0, guardPersonInput: 0, watchPersonActed: 0, watchEnds: {}, leftAbove: 0,
      restoreStopped: {}, restored: 0, restoredComplete: 0, restoredUnstopped: 0, activated: 0, switchKept: 0, repairedAfterInput: 0, phases: {}, answeredIn: {}, stoppedIn: {}, repairedPastStop: {},
      stolen: 0, stealLeft: 0, stealPutBack: 0, stealUnread: 0, keysRows: 0, keys: 0,
      clickMs: []};
    if (row.error) { c.errors++; continue; }
    if (row.void) { c.voided++; continue; }
    c.rows++;
    const d = rowDecisions(row, ends);
    if (d.personActed) c.personActed++;
    if (d.guardPersonInput) c.guardPersonInput++;
    if (d.watchEnd) { c.watchEnds[d.watchEnd] = (c.watchEnds[d.watchEnd] ?? 0) + 1; if (['personActed', 'personMoved'].includes(d.watchEnd)) c.watchPersonActed++; }
    if (d.leftAbove) c.leftAbove++;
    if (d.restoreStopped) c.restoreStopped[d.restoreStopped] = (c.restoreStopped[d.restoreStopped] ?? 0) + 1;
    if (d.restored) { c.restored++; if (d.restored.complete) c.restoredComplete++; if (d.restored.stopped !== 'personInput') c.restoredUnstopped++; }
    if (d.activated) c.activated++;
    if (d.switchKept) c.switchKept++;
    if (d.repairedAfterInput) c.repairedAfterInput++;
    if (d.inputPhase) c.phases[d.inputPhase] = (c.phases[d.inputPhase] ?? 0) + 1;
    // #701: a no-switch row (a key, a move, a scroll) answered in its phase by a repair after the input or a stop on it;
    // any other row by its stop alone.
    const bump = (map, key) => { map[key] = (map[key] ?? 0) + 1; };
    if (d.inputPhase && (d.stoppedInPhase || (WATCH_CELLS[row.cell]?.noSwitch && d.repairedInPhase))) bump(c.answeredIn, d.inputPhase);
    if (d.inputPhase && d.stoppedInPhase) bump(c.stoppedIn, d.inputPhase);
    if (d.inputPhase && !WATCH_CELLS[row.cell]?.noSwitch && d.repairedInPhase && !d.stoppedInPhase) bump(c.repairedPastStop, d.inputPhase);
    if (row.steal) {
      // Every row whose app tried to take the front counts what it left and the keys it took; the put-backs are counted
      // over the rows in which it took the front (`tookFront`), the rule's test.
      if (row.steal.leftInFront) c.stealLeft++;
      if (row.steal.keys > 0) c.keysRows++;
      c.keys += row.steal.keys;
      // A put-back is TextEdit in front at the row's end, and after the app's last time there when the sampler saw it
      // there; a row whose sampler had stopped proves neither (`stealUnread`).
      const watchReactivated = reactivated.has(row.answer?.delivery?.postedAt);
      if (row.steal.tookFront || watchReactivated) {
        if (row.steal.endFront == null) c.stealUnread++;
        else {
          c.stolen++;
          if (row.steal.personAtEnd && (row.steal.putBack || !row.steal.stolen)) c.stealPutBack++;
        }
      }
    }
    if (Number.isFinite(row.ms)) c.clickMs.push(row.ms - (row.clickAt ?? 0));  // from the click's send: a post's lead is not the click's
  }
  for (const c of Object.values(cells)) {
    const v = [...c.clickMs].sort((x, y) => x - y);
    c.clickMs = {n: v.length, p50: v.length ? v[Math.floor(v.length / 2)] : null, p90: v.length ? v[Math.min(v.length - 1, Math.floor(0.9 * v.length))] : null};
  }
  return cells;
}

/// The branch's verdict, main's cells beside it. -> {result: PASS|FAIL|NO VERDICT, why: [...]}.

/// #701: the no-switch rows answered past the cap (a repair after the input there, or a stop on it), and the stop cells'
/// rows stopped there, each pooled as `judgeWatches` pools them; what `PAST_CAP_EXTRA` runs rows to.
export function pastCapAnswered(rows) {
  const cells = summarizeWatches(rows);
  return Object.keys(WATCH_CELLS).filter(n => WATCH_CELLS[n].noSwitch).reduce((n, name) => n + (cells[name]?.answeredIn?.cap ?? 0), 0);
}
export function pastCapStopped(rows) {
  const cells = summarizeWatches(rows);
  return WATCH_STOP_CELLS.reduce((n, name) => n + (cells[name]?.stoppedIn?.cap ?? 0), 0);
}

export function judgeWatches(main, branch) {
  const fails = [], unsure = [], notes = [];
  for (const name of Object.keys(WATCH_CELLS)) {
    const b = branch[name];
    if (!b || b.rows === 0) { unsure.push(`branch has no rows for ${name}`); continue; }
    const need = WATCH_CELLS[name].minRows ?? Math.ceil(WATCH_CELLS[name].reps * 3 / 4);
    if (b.rows < need || b.errors > WATCH_CELLS[name].reps / 4) {
      unsure.push(`branch ${name}: ${b.rows} rows carried a decision (${need} needed); ${b.errors} failed in the harness, ${b.voided} were void`);
    }
  }
  if (unsure.length) return {result: 'NO VERDICT', why: unsure};
  const own = ['guard', 'watch', 'popup', 'popup-activate', 'popup-other', 'popup-activate-post', 'timing'];
  for (const name of own) {
    const b = branch[name];
    if (b.personActed) fails.push(`${name}: the engine's own action read as the person's input in ${b.personActed} of ${b.rows} rows`);
  }
  for (const name of ['guard', 'watch']) if (branch[name].leftAbove) fails.push(`${name}: the fixture left over TextEdit in ${branch[name].leftAbove} of ${branch[name].rows} rows`);
  for (const name of ['popup', 'popup-other']) {
    const b = branch[name];
    if (b.restored === 0) unsure.push(`${name}: no row ran the restore (the fixture never crossed TextEdit's window)`);
    else if (b.restored !== b.rows) fails.push(`${name}: the restore ran in ${b.restored} of ${b.rows} rows`);
  }
  // Whether the restore's one raise held is #458's to judge: with another session's request into TextEdit during it, the
  // order read back still showed the fixture's window on top in 2 of 15 rows (run 49323331858), stopped by nothing.
  if (branch.popup.restoredComplete !== branch.popup.restored) fails.push(`popup: the restore completed in ${branch.popup.restoredComplete} of ${branch.popup.restored} rows`);
  notes.push(`popup-other: the restore completed in ${branch['popup-other'].restoredComplete} of ${branch['popup-other'].restored} rows`);
  for (const name of ['popup-activate', 'popup-activate-post']) {
    const b = branch[name];
    if (b.activated !== b.rows) fails.push(`${name}: the app's own activation attributed to the click in ${b.activated} of ${b.rows} rows`);
  }
  // #701 (ruling 1696): the person's key, move or scroll makes no switch and stops no raise's repair, past the cap or in
  // the after-action watch: nothing read as their act, nothing left over TextEdit, and in enough rows a repair after the
  // input in the order sampler (else the rule was not where it bites: a guard or watch with nothing to repair after it
  // passes either way). Their click or modifier chord still ends it.
  const noSwitch = Object.keys(WATCH_CELLS).filter(n => WATCH_CELLS[n].noSwitch);
  for (const name of noSwitch) {
    const b = branch[name];
    if (b.personActed) fails.push(`${name}: the person's input that makes no switch stopped a raise's repair in ${b.personActed} of ${b.rows} rows`);
    if (b.leftAbove) fails.push(`${name}: the fixture left over TextEdit in ${b.leftAbove} of ${b.rows} rows`);
    const need = Math.ceil(WATCH_CELLS[name].reps * 3 / 4);
    if (b.repairedAfterInput < need) unsure.push(`${name}: a repair after the person's input in ${b.repairedAfterInput} of ${b.rows} rows (${need} needed)`);
    if (main?.[name]) notes.push(`main ${name}: the person's input stopped the repair in ${main[name].personActed} of ${main[name].rows}, left over TextEdit ${main[name].leftAbove}, repaired after it ${main[name].repairedAfterInput}`);
  }
  const stops = WATCH_STOP_CELLS;
  for (const name of [...stops, 'guard-switch']) {
    const b = branch[name];
    if (b.personActed !== b.rows) fails.push(`${name}: the person's input ended the watch in ${b.personActed} of ${b.rows} rows`);
    if (main?.[name] && WATCH_CELLS[name].phase) notes.push(`main ${name}: the person's input ended it in ${main[name].personActed} of ${main[name].rows} (main's watch ends are not logged), left over TextEdit ${main[name].leftAbove}`);
  }
  // #701: past the cap and in the watch, enough rows answered there, pooled over the no-switch cells and over the stop
  // cells (each cell's every row is judged above, wherever it landed).
  const pooled = (engine, names, field, phase) => names.reduce((n, name) => n + (engine?.[name]?.[field]?.[phase] ?? 0), 0);
  for (const phase of ['cap', 'watch']) {
    const where = phase === 'cap' ? 'past the cap' : 'in the watch';
    const inputs = pooled(branch, noSwitch, 'answeredIn', phase), stopped = pooled(branch, stops, 'stoppedIn', phase);
    if (inputs < WATCH_PHASE_MIN_ROWS) unsure.push(`a key, move or scroll ${where}: answered there in ${inputs} rows (${WATCH_PHASE_MIN_ROWS} needed)`);
    if (stopped < WATCH_PHASE_MIN_ROWS) unsure.push(`a click or chord ${where}: stopped there in ${stopped} rows (${WATCH_PHASE_MIN_ROWS} needed)`);
    notes.push(`a key, move or scroll ${where}: repaired after it in ${inputs - pooled(branch, noSwitch, 'stoppedIn', phase)} of ${inputs} rows; main stopped in ${pooled(main, noSwitch, 'stoppedIn', phase)} of ${pooled(main, noSwitch, 'answeredIn', phase)}`);
    notes.push(`a click or chord ${where}: stopped there in ${stopped} of ${pooled(branch, stops, 'phases', phase)} rows that landed there (a repair after it and no stop there in ${pooled(branch, stops, 'repairedPastStop', phase)}); main ${pooled(main, stops, 'stoppedIn', phase)} of ${pooled(main, stops, 'phases', phase)}`);
  }
  // #701 (ruling 1696): the app's steal of the front while the person types is put back every time it is seen, TextEdit
  // in front at the end; main's count beside, and on both the rows in which the app took any of the person's keys.
  for (const name of Object.keys(WATCH_CELLS).filter(n => WATCH_CELLS[n].steal)) {
    const b = branch[name], m = main?.[name];
    const need = Math.ceil(WATCH_CELLS[name].reps * 3 / 4);
    if (b.stolen < need) unsure.push(`${name}: the app seen taking the front, the person typing through it, in ${b.stolen} rows (${need} needed; ${b.voided} void)`);
    if (b.stealPutBack !== b.stolen || b.stealLeft) fails.push(`${name}: the app's steal put back in ${b.stealPutBack} of ${b.stolen} rows (left in front ${b.stealLeft} of ${b.rows})`);
    notes.push(`${name}: put back in ${b.stealPutBack} of ${b.stolen} rows, left in front in ${b.stealLeft} of ${b.rows}, keys in the app in ${b.keysRows} (${b.keys} keys)${b.stealUnread ? `, ${b.stealUnread} with the order sampler stopped` : ''}; main left in front in ${m?.stealLeft ?? '?'} of ${m?.rows ?? '?'}, keys in the app in ${m?.keysRows ?? '?'} (${m?.keys ?? '?'} keys)`);
  }
  // The pop-up's restore waits for the crossing and stops on the person's input: with their keys from the request on, a
  // restore either never runs (the wait stopped, or the crossing came after it) or stops on them. Only a restore that ran
  // past them is wrong; how many stopped on them is noted, since a row with no restore cannot say which it was.
  const pk = branch['popup-key'];
  if (pk.restoredUnstopped) fails.push(`popup-key: a restore ran past the person's keys in ${pk.restoredUnstopped} of ${pk.rows} rows`);
  notes.push(`popup-key: ${pk.restoreStopped.personInput ?? 0} of ${pk.rows} restores stopped on the person's keys, ${pk.rows - pk.restored} never ran`);
  if (branch['guard-switch'].switchKept !== branch['guard-switch'].rows) fails.push(`guard-switch: the person's switch to the fixture stood in ${branch['guard-switch'].switchKept} of ${branch['guard-switch'].rows} rows`);
  const t = branch.timing.clickMs, m = main?.timing?.clickMs;
  if (m?.p50 != null && t.p50 != null) notes.push(`timing (#192): click p50 ${t.p50} ms, main ${m.p50} ms`);
  for (const name of own.filter(n => n !== 'timing')) {
    if (main?.[name]) notes.push(`main ${name}: person acted ${main[name].personActed}/${main[name].rows}, left above ${main[name].leftAbove}, restored ${main[name].restoredComplete}/${main[name].restored}, activated ${main[name].activated}`);
  }
  // What could not be judged is listed beside a FAIL too: a gate red only on an accepted failure still shows what it left
  // unproven.
  if (fails.length) return {result: 'FAIL', why: [...fails, ...unsure, ...notes]};
  if (unsure.length) return {result: 'NO VERDICT', why: [...unsure, ...notes]};
  return {result: 'PASS', why: notes};
}

function orderSampler(path, pids) {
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
  let exited = false;
  const closed = new Promise(resolve => child.once('close', () => { exited = true; resolve(); }));
  const stop = () => { child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); return closed; };
  return {lines, stop, alive: () => !exited};
}

/// The front and whether the fixture's window is over the person's, as the sampler last read them by `at` (Unix ms).
export function orderAt(lines, at, {fixture, person}) {
  const last = lines.filter(l => l.t <= at).at(-1);
  if (!last) return null;
  const idx = pid => last.order.findIndex(e => e.startsWith(`${pid}:`) && e.endsWith(':0'));
  const f = idx(fixture), p = idx(person);
  return {front: last.cps > 0 ? last.cps : last.front, fixtureAbove: f >= 0 && (p < 0 || f < p)};
}

async function watches({out, label, only, timingOnly}) {
  assertGithubHosted(process.env, process.platform, 'the input-clock watches');
  const {scratch, home, report, finish} = stage({name: `input-clock-${timingOnly ? 'timing' : 'watches'}-${label}`, issue: 695, out});
  Object.assign(report, {label, rows: []});
  let st = null, sampler = null;
  try {
    st = await stageApps({scratch, home, report});
    const {tool, app} = st;
    const watcher = join(scratch, 'window-order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    const names = timingOnly ? ['timing'] : Object.keys(WATCH_CELLS).filter(n => !only || only.includes(n));
    for (const name of names) {
      const cell = WATCH_CELLS[name];
      st.resetClients();
      const [mode, extra] = cell.fixture;
      const fixture = await st.launchFixture(mode, extra);
      await sampler?.stop();
      sampler = orderSampler(watcher, [st.person, fixture.pid]);
      await sleep(300);
      // #701 (`PAST_CAP_EXTRA`): past its reps, a cell with an extension runs, on the branch's engine, the rows of its
      // kinds still short in turn until each has enough answered where it aims.
      const extend = label === 'branch' ? cell.extend : null;
      if (extend?.kinds.some(k => k.cells.some(n => WATCH_CELLS[n].fixture !== cell.fixture || WATCH_CELLS[n].action !== cell.action))) {
        throw new Error(`${name}: an extension runs only cells on its own fixture and action`);
      }
      for (let rep = 0; ; rep++) {  // rep 0 warms up and is not counted
        let rowName = name;
        if (rep > cell.reps) {
          const short = extend?.kinds.filter(k => k.count(report.rows) < extend.until).flatMap(k => k.cells) ?? [];
          if (!short.length || rep - cell.reps > extend.upTo) break;
          rowName = short[(rep - cell.reps - 1) % short.length];
        }
        const rowCell = WATCH_CELLS[rowName];
        const row = {cell: rowName, rep, fixturePid: fixture.pid, ...(rep === 0 ? {warmup: true} : {}), ...(rep > cell.reps ? {extra: true} : {})};
        try {
          if (st.menuOpen()) await waitFor(() => !st.menuOpen(), 'the fixture\'s menu did not close', 5_000);
          if (!st.personFront()) { await st.bringPerson(); row.personBroughtBack = true; }
          // The person's window over the fixture's, as every row begins: a repair the last row did not make (the person's
          // input, or main's restore stopped on another session's null) left the fixture's on top, and the next row had
          // nothing to restore (run 49314566721).
          if (orderAt(sampler.lines, Date.now(), {fixture: fixture.pid, person: st.person})?.fixtureAbove) {
            row.personRaised = (await tool.ask({op: 'raise', pid: st.person})).raised ?? null;
            await sleep(200);
          }
          // The quiet before the observation: one completed once an intervention's debounce has expired clears the
          // connection's re-query flag (Intervention.swift), so a row after the person's input to the driven app is not
          // refused (every other guard-switch and popup-key row was, run 49314566721). It posts nothing, so the null
          // event's rate limit has lapsed by the request all the same.
          await sleep(Math.max(0, (rowCell.quietMs ?? QUIET_MS) - QUIET_MS));
          const shot = await st.observe('shared', app);
          const point = imagePoint(shot, centre(rowCell.action === 'popup' ? fixture.ready.popup : fixture.ready.target));
          const otherShot = rowCell.other ? await st.observe('other', TEXTEDIT_APP) : null;
          await sleep(QUIET_MS);
          const logFrom = st.fixtureLog().length;
          const p = rowCell.person;
          let personAt = null;
          if (p) {
            const at = p.at === 'fixture' ? {x: fixture.ready.frame.x + fixture.ready.frame.width - 40, y: fixture.ready.frame.y + 70}
              : p.at === 'person' ? PERSON_CLICK : await tool.ask({op: 'cursor'});
            personAt = {x: at.x, y: at.y};
          }
          const startedAt = Date.now();
          const marked = (await tool.ask({op: 'mark'})).at;
          if (p) await tool.ask({op: 'post', kind: p.kind, afterMs: p.afterMs, x: personAt.x, y: personAt.y, count: p.count ?? 1, everyMs: p.everyMs ?? 0,
            ...(p.holdMs != null ? {holdMs: p.holdMs} : {}), strict: Boolean(rowCell.steal)});
          const cycled = list => list[rep % list.length];
          if (rowCell.post) {
            row.postAfterMs = cycled(rowCell.post.afterMs);
            await tool.ask({op: 'post', kind: 'pid', pid: st.person, afterMs: row.postAfterMs});
            await sleep(rowCell.post.leadMs ?? 0);
          }
          // Another session's request during this one's watches, on a connection of its own.
          const otherAfter = rowCell.other ? cycled(rowCell.other.afterMs) : 0;
          const other = rowCell.other ? sleep(otherAfter).then(async () => {
            const sent = Date.now() - startedAt;
            const r = await st.call('other', 'type_text', {app: TEXTEDIT_APP, text: 'b'}, otherShot);
            return {sent, ok: !r.error, errorName: r.error?.errorName ?? null};
          }) : null;
          row.clickAt = Date.now() - startedAt;
          const {result, error} = await st.call('shared', 'click', {app, ...point}, shot);
          const answeredAt = Date.now();
          await sleep(WATCH_SETTLE_MS);
          row.ms = answeredAt - startedAt;
          row.answer = answerOf(result, error);
          if (other) row.other = await other;
          if (rowCell.steal) {
            // #701: the after-action watch run out before the row ends (its re-activations are read from the engine's log,
            // by the delivery's postedAt: `watchReactivation`).
            await sleep(Math.max(0, answeredAt + DELIVERY_REPAIR_WINDOW_MS + 200 - Date.now()));
            // #701: every key of the person's gone before the keys the app took are read and TextEdit is brought back.
            const due = startedAt + p.afterMs + (p.count - 1) * p.everyMs + 4 * (p.holdMs ?? 30) + 200;
            await sleep(Math.max(0, due - Date.now()));
            for (let i = 0; i < 30; i++) {
              const done = ((await tool.ask({op: 'posted'})).posts ?? []).filter(x => x.at >= startedAt && x.kind === 'key').length;
              row.keysPosted = done;
              if (done >= p.count) break;
              await sleep(100);
            }
          }
          // The HID state's null events from the request on (tool's clock, ms from the request): what main's reading took.
          row.nulls = ((await tool.ask({op: 'events', from: marked - 20, to: marked + row.ms + WATCH_SETTLE_MS})).events ?? [])
            .filter(e => e.state === 'hid' && e.type === 0).map(e => r1(e.at - marked));
          row.end = orderAt(sampler.lines, Date.now(), {fixture: fixture.pid, person: st.person});
          const seen = st.fixtureLog().slice(logFrom);
          row.fixtureSaw = {raised: seen.filter(r => r.event === 'raised').map(r => r.count ?? 1), menu: seen.filter(r => r.event === 'menu').map(r => r.state),
            activateCall: seen.some(r => r.event === 'activateCall'), view: seen.filter(r => r.event === 'view').length};
          // #701: the app's steals of the front while the person typed: whether the order sampler saw it in front, whether
          // TextEdit was in front again after its last time there, and the person's keys the app took.
          // #701 (the high review of 7f53f16f7): when the app called to activate itself, from the row's start, which the
          // person's keys must have gone through for the row to count (`stealTypingVoid`).
          if (rowCell.steal) row.stealCalls = seen.filter(r => r.event === 'activateCall').map(r => r.t - startedAt);
          if (rowCell.steal) row.steal = stealOf(sampler.lines, {from: startedAt, to: Date.now(), fixture: fixture.pid, person: st.person,
            calls: seen.filter(r => r.event === 'activateCall').length, keys: seen.filter(r => r.event === 'key').length,
            becameFront: seen.some(r => r.event === 'active' && r.state === 'stolen'),
            engineRestored: Boolean(row.answer?.delivery?.frontmostRestored) || /frontmost app was restored/.test(row.answer?.message ?? ''),
            alive: sampler.alive()});
          if (p) {
            const posts = ((await tool.ask({op: 'posted'})).posts ?? []).filter(x => x.at >= startedAt);
            row.posted = posts.map(x => Math.round(x.at - startedAt));
            // #701: each of the person's keys in a steal row, as it began and once it went (`stealTypingVoid`).
            if (rowCell.steal) row.keyPosts = posts.filter(x => x.kind === 'key').map(x => ({at: r1(x.at - startedAt), end: r1(x.end - startedAt)}));
            // #701: the repairs the order sampler saw after the person's input (TextEdit's window back over the fixture's),
            // and where the input landed: inside the hold, past its cap with the delivery guard still running, or after
            // it (the watch), with the repairs made in each phase after it.
            const d = row.answer?.delivery;
            if (posts.length) {
              const key = posts[0].at, now = Date.now();
              row.repairsAfterInput = repairsAfter(sampler.lines, {from: key, to: now, fixture: fixture.pid, person: st.person});
              if (d?.postedAt && d.guardMs != null && d.releasedAt) {
                const guardEnd = d.postedAt + d.guardMs;
                row.inputPhase = key < d.postedAt ? 'before' : key < d.releasedAt ? 'hold' : key < guardEnd ? 'cap' : 'watch';
                row.repairsByGuard = repairsAfter(sampler.lines, {from: key, to: guardEnd, fixture: fixture.pid, person: st.person});
                row.repairsByWatch = repairsAfter(sampler.lines, {from: Math.max(key, guardEnd), to: now, fixture: fixture.pid, person: st.person});
              }
            }
          }
          const why = voidReason(row, rowCell);
          if (why) row.void = why;
          if (!sampler.alive()) throw new Error('the order sampler exited');
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
        }
        if (!row.warmup) report.rows.push(row);
        console.log(`ROW ${JSON.stringify(row)}`);
      }
    }
    report.cells = summarizeWatches(report.rows);
    return finish(0, r => `# input-clock (#695) ${timingOnly ? 'timing' : 'watches'}, ${label} engine ${r.engine?.engineVersion}: ${r.result}\n${r.problem ? `problem: ${r.problem}\n` : ''}`
      + `${Object.entries(r.cells ?? {}).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`).join('\n')}\n`);
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
    report.cells = summarizeWatches(report.rows);
    return finish(2, r => `# input-clock (#695) watches, ${label}: ${r.result}\nproblem: ${r.problem}\n`);
  } finally {
    await sampler?.stop();
    await st?.cleanup();
  }
}

/// main's and the branch's watches passes (and their timing turns) judged, the branch's watch ends read from the engine's
/// log (`--log`, `log show --style ndjson`).
function judgeAll({out, logFile}) {
  const read = dir => { try { return JSON.parse(fs.readFileSync(join(out, dir, 'report.json'), 'utf8')); } catch { return null; } };
  const logLines = (() => { try { return fs.readFileSync(logFile, 'utf8').split('\n'); } catch { return []; } })();
  const ends = logLines.map(watchEnd).filter(Boolean);
  const reactivations = logLines.map(watchReactivation).filter(t => t != null);
  const follows = summarizeFollows(logLines.map(followLine).filter(Boolean));
  const main = read('watches-main'), branch = read('watches-branch');
  const problems = [['main', main], ['branch', branch]].filter(([, r]) => !r || r.result !== 'PASS').map(([l, r]) => `${l}: ${r?.result ?? 'no report'}${r?.problem ? ` (${r.problem.split('\n')[0]})` : ''}`);
  const mainCells = main ? summarizeWatches(main.rows) : {}, branchCells = branch ? summarizeWatches(branch.rows, ends, reactivations) : {};
  // #192: every timing turn's click p50, main's and the branch's in the order they ran.
  const turns = fs.readdirSync(out).filter(d => /^timing-/.test(d)).sort().map(d => ({turn: d, p50: summarizeWatches(read(d)?.rows ?? []).timing?.clickMs?.p50 ?? null}));
  const verdict = problems.length ? {result: 'NO VERDICT', why: problems} : judgeWatches(mainCells, branchCells);
  const lines = [`# input-clock (#695) watches: ${verdict.result}`, '', ...verdict.why.map(w => `- ${w}`), '',
    `- main: engine ${main?.engine?.engineVersion} build ${String(main?.engine?.build ?? '?').slice(0, 12)}; branch: engine ${branch?.engine?.engineVersion} build ${String(branch?.engine?.build ?? '?').slice(0, 12)}`,
    `- the branch's after-action watch ends read from the engine's log: ${ends.length}`,
    `- timing turns (#192, click p50 ms): ${turns.map(t => `${t.turn} ${t.p50}`).join(', ')}`,
    `- rows past the cap cells' reps (#701, \`PAST_CAP_EXTRA\`): main ${main?.rows?.filter(r => r.extra).length ?? '?'}, branch ${branch?.rows?.filter(r => r.extra).length ?? '?'}`,
    `- the branch's ${followNote(follows)}`, '',
    '| cell | engine | rows | void/errors | person acted | guard personInput | watch ends | left above | restored (complete) | restore stopped | activated | switch kept | repaired after the input | input phases (answered there) | stolen / put back / left / key rows (keys) | click p50 / p90 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const name of Object.keys(WATCH_CELLS)) {
    for (const [l, cells] of [['main', mainCells], ['branch', branchCells]]) {
      const c = cells[name];
      if (!c) continue;
      lines.push(`| ${name} | ${l} | ${c.rows} | ${c.voided}/${c.errors} | ${c.personActed} | ${c.guardPersonInput} | ${JSON.stringify(c.watchEnds)} | ${c.leftAbove} | ${c.restored} (${c.restoredComplete}) | ${JSON.stringify(c.restoreStopped)} | ${c.activated} | ${c.switchKept} | ${c.repairedAfterInput} | ${JSON.stringify(c.phases)} ${JSON.stringify(c.answeredIn)} | ${c.stolen} / ${c.stealPutBack} / ${c.stealLeft} / ${c.keysRows} (${c.keys}) | ${c.clickMs.p50} / ${c.clickMs.p90} |`);
    }
  }
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(join(out, 'verdict.json'), `${JSON.stringify({...verdict, main: mainCells, branch: branchCells, turns, follows}, null, 2)}\n`);
  fs.writeFileSync(join(out, 'verdict.md'), text);
  process.stdout.write(text);
  return {PASS: 0, FAIL: 1, 'NO VERDICT': 3}[verdict.result];
}

// ---- The in-hold pass (#697): the person's switch at set moments after route 3's events ---------------------------------
//
// Route 3's delivery guard repairs what the engine's click did (the target's window above the person's, the target's
// process in front) for as long as it runs, and #695's guard reads the person's input only once the hold has released.
// Here the kit's click at the HID tap stands in for the person's switch, aimed at a moment after the click's events
// (`INHOLD_OFFSETS`, by the events' lead over the click's send in the cell's rows so far, and recorded as it landed): into
// the fixture's window (a switch to the app the engine is clicking), or into the person's second TextEdit window while the
// fixture keeps raising its own (the guard's AXRaise of the first). Each row is read for 3 s from the later of the answer
// and the person's click: whether the switch took, whether the engine undid it (the front back to TextEdit, or TextEdit's
// first window back over the second), and whether the person's choice stood at the end.

/// The person's second TextEdit window (`switch-window`), below the first and clear of the fixture's, and where the
/// person's click on it lands; the first window's centre, where the kit raises it back before each row.
export const SECOND_FRAME = Object.freeze([0, 440, 360, 260]);
export const SECOND_CLICK = Object.freeze({x: 110, y: 560});
const FIRST_CENTRE = Object.freeze({x: PERSON_FRAME[0] + PERSON_FRAME[2] / 2, y: PERSON_FRAME[1] + PERSON_FRAME[3] / 2});
const INERT_POINT = Object.freeze({'activation-point': 'inert'});
export const INHOLD_OFFSETS = Object.freeze([20, 50, 100, 200, 300]);
/// Where the person's click into the fixture's window lands: its bottom-right, clear of every control and of TextEdit's.
export const fixtureClick = frame => ({x: frame.x + frame.width - 40, y: frame.y + frame.height - 60});
/// The cells, in the order they run: the fixture (mode and options; `activation-point inert` gives #321's hold, held
/// until the order reads back and capped 200 ms after the events, as TextEdit's and Safari's windows take it; without it
/// the activation's click goes outside the frame and main's 100 ms cap from the hold's start applies), where the person's
/// click lands (`fixture`, `second`, or none), the moments after the events it is aimed at (each `perOffset` rows,
/// cycled) and the quiet before each row (the person's click into the driven app makes the engine refuse requests until
/// an observation completes after its 5 s debounce). `hold`: the activation's click each row must have made (its kind in
/// the meta: `action` where the shared click's own mouse down consumed the arm, its inert click deferred), so the cell
/// runs the hold it names; `inHoldAt`: the offsets whose clicks must land inside the hold (the
/// hold's release, from the events) in enough rows for a verdict, so a pass exercises the guard inside its hold and not
/// only the after-action watch after it. `type-key` (the owner's ruling on #697): the person typing, a key into TextEdit
/// just after the events, and the fixture raising its window inside the hold after it (every 20 ms from 80 ms after
/// the activation, about 30 to 100 ms after the events): typing reorders no window, so the hold still puts each raise
/// behind TextEdit's and none is left over it. `repairAfterInput`: enough rows must show a repair after the key in the
/// order sampler (TextEdit's window back over the fixture's, TextEdit in front), so the rule is tested where it bites (a
/// guard that stops on any key repairs none of them and leaves them; the delivery record names only its first repair,
/// which is often the click's own raise, before the key: run 49370498778).
export const INHOLD_CELLS = Object.freeze({
  'switch-app': {fixture: ['plain', INERT_POINT], hold: 'activationPoint', person: 'fixture', offsets: INHOLD_OFFSETS, inHoldAt: [20, 50, 100], perOffset: 8, quietMs: 8_000},
  'switch-app-short': {fixture: ['plain', {}], hold: 'action', person: 'fixture', offsets: [20, 50], inHoldAt: [20], perOffset: 8, quietMs: 8_000},
  'no-person': {fixture: ['raise-hold', {'raise-ms': 700, ...INERT_POINT}], hold: 'activationPoint', person: null, offsets: [null], perOffset: 8, quietMs: 3_000},
  'switch-window': {fixture: ['raise-hold', {'raise-ms': 700, ...INERT_POINT}], hold: 'activationPoint', person: 'second', offsets: INHOLD_OFFSETS, inHoldAt: [20, 50, 100], perOffset: 8, quietMs: 3_000},
  'type-key': {fixture: ['raise-hold', {'raise-from-ms': 80, 'raise-ms': 60, ...INERT_POINT}], hold: 'activationPoint', person: 'key', offsets: [5, 15, 30],
    inHoldAt: [5, 15, 30], repairAfterInput: true, perOffset: 10, quietMs: 3_000},
  'tab-guard': {fixture: ['raise-hold', {'raise-ms': 400, 'raise-every-ms': 2, 'latency-critical': 1, ...INERT_POINT}], person: 'tab', aimFrom: 'send',
    offsets: [25, 30, 40], perOffset: 12, quietMs: 3_000},
  'tab-before': {fixture: ['plain', INERT_POINT], person: 'tab', offsets: [-6, -9, -12], perOffset: 12, quietMs: 3_000},
  // #701 (ruling 1696): the person's own app (`person-return`, in TextEdit's place) opens a window of its own on their
  // Return, pressed 5 to 30 ms after the click's events while the target raises its window inside the hold and past it.
  // Their key makes no switch, so the repairs go on; the window they keep on top must be the new one, never the old one
  // raised over it (a half-done repair). Judged (`returnOf`): their app in front at the end, its front window the one it
  // opened and over the target's, and the old window never over the new one once it opened.
  'return-window': {fixture: ['raise-hold', {'raise-from-ms': 60, 'raise-ms': 160, ...INERT_POINT}], hold: 'activationPoint', person: 'return',
    offsets: [5, 15, 30], perOffset: 6, quietMs: 3_000},
});
/// #701's cells (`person: 'tab'`): the person's ⌘-Tab to the fixture, the app ⌘-Tab goes back to (each row activates
/// it, then TextEdit over it). Intervention detection never attributes it to the driven app (its keys go to TextEdit),
/// where a click into the fixture's window before the events is refused or stopped as userIntervened on main and this
/// engine alike (run 49402071854: 78 of 80 rows; the other two landed after the events). A ⌘-Tab's front lands 40 to 330
/// ms after it (runs 49410578746, 49411880272), and route 3's activation guard settles on one sample, 13 to 75 ms before
/// the events, so a front meets #671's refusal only while the target keeps the guard busy:
///   tab-guard   the fixture raising its window from its activation (at once, then every 2 ms for 400 ms, its timer kept
///               from coalescing) and its activation clicking its in-window point, which keep the guard repairing; the
///               ⌘-Tab aimed from the click's send (`aimFrom`), so its front lands inside the guard. Judged: a ⌘-Tab
///               begun once the guard had; a verdict needs enough of them refused because the app came to the front.
///   tab-before  a chord (`TAB_HOLD_MS` apart, though its posts take 2 to 70 ms on the runner) begun 6 to 12 ms before
///               the click's events, inside the activation's one-sample guard, its front landing after the events (in the
///               delivery guard or the after-action watch). Judged: begun once the guard had and before the delivered
///               click's events, its front after them. Main reads from the events: Command's press before them is lost
///               to it and the chord's Tab is typing, which stops no raise's repair, so it repairs the click's raise until
///               Command's release and leaves the fixture in front under TextEdit's window (3 of 8 rows at -12 ms, run
///               49424558074); a chord over before the events is rarely posted on the runner (2 of 24 rows there).
///               A judged row with Command released before the guard's first repair proves nothing (main stops on the
///               release too), so a verdict also needs rows in which the guard stood down before it on a raise
///               (`tabEvidence`: 9 of 17 and 5 of 13 judged rows on this engine, 0 of 13 and 0 of 12 on main, runs
///               49424558074 and 49436409098; without the raise's first sight and the clocks' margin main met it in 4 of
///               12, standing down on the front, or past the cap where its typing stops a raise's repair).
/// The rest are noted by why they did not test the rule.
export const TAB_KEY = 48;  // kVK_Tab
const RETURN_KEY = 36;  // kVK_Return
export const TAB_HOLD_MS = 1;
export const TAB_MIN_ROWS = 12;
const INHOLD_WATCH_MS = 3_000;
/// A first guess of how long after the click's send its events go (ms); each cell's own rows replace it, as they
/// correct the aim by how late the tool's post came behind it.
const INHOLD_LEAD_MS = 30;
/// Rows each offset needs with a decision for a verdict.
export const INHOLD_MIN_ROWS = 6;

const median = list => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : null);

/// One row's switch read from the order sampler's lines (each a change: {t, front, cps, order front to back}) from the
/// person's click (`from`, Unix ms) to the end of its watch (`to`). `kind` `fixture`: the switch is the fixture's app in
/// front; undone when TextEdit takes the front again after it; kept when the fixture is in front at the end with its
/// window over TextEdit's first (`first`, a window number). `second`: the switch is TextEdit's second window (`second`)
/// over its first; undone when the first is over the second again after it; kept when TextEdit is in front at the end
/// with the second over the first. -> {switched, switchedAfterMs, undone, undoneAfterMs, kept, end}.
export function switchOf(lines, {from, to, kind, fixture, person, first, second}) {
  const before = lines.filter(l => l.t <= from).at(-1);
  const states = [...(before ? [before] : []), ...lines.filter(l => l.t > from && l.t <= to)]
    .map(l => ({t: l.t, front: l.cps > 0 ? l.cps : l.front, order: l.order ?? []}));
  const at = (order, pid, number) => order.findIndex(e => e.startsWith(number == null ? `${pid}:` : `${pid}:${number}:`) && (number != null || e.endsWith(':0')));
  const over = (order, a, b) => { const i = at(order, ...a), j = at(order, ...b); return i >= 0 && (j < 0 || i < j); };
  const chose = kind === 'fixture' ? s => s.front === fixture : s => s.front === person && over(s.order, [person, second], [person, first]);
  const lost = kind === 'fixture' ? s => s.front === person : s => over(s.order, [person, first], [person, second]);
  const switched = states.find(s => s.t >= from && chose(s)) ?? null;
  const undone = switched ? states.find(s => s.t > switched.t && lost(s)) : null;
  const end = states.at(-1) ?? null;
  const kept = Boolean(end && (kind === 'fixture' ? end.front === fixture && over(end.order, [fixture], [person, first]) : chose(end)));
  return {switched: Boolean(switched), switchedAfterMs: switched ? switched.t - from : null, undone: Boolean(undone),
    undoneAfterMs: undone ? undone.t - from : null, kept, end: end ? {front: end.front} : null};
}

/// How many times the order sampler's lines show TextEdit's first window put back over the fixture's, TextEdit in front,
/// after `from` and up to `to` (Unix ms): the guard's repairs after the person's input, which the delivery record does not
/// time beyond the first.
export function repairsAfter(lines, {from, to, fixture, person, first}) {
  const at = (order, pid, number) => order.findIndex(e => e.startsWith(number == null ? `${pid}:` : `${pid}:${number}:`) && (number != null || e.endsWith(':0')));
  const above = l => { const f = at(l.order ?? [], fixture), p = at(l.order ?? [], person, first); return f >= 0 && (p < 0 || f < p); };
  let last = lines.filter(l => l.t <= from).at(-1), repairs = 0;
  for (const l of lines.filter(l => l.t > from && l.t <= to)) {
    const front = l.cps > 0 ? l.cps : l.front;
    if (last && above(last) && !above(l) && front === person) repairs++;
    last = l;
  }
  return repairs;
}

/// Why an in-hold row carries no decision (null when it does): no delivery record (a refusal), the person's click landed
/// before the click's events, or it never took (the fixture never saw it and never came to the front; the second window
/// never came over the first).
export function inholdVoid(row, cell) {
  if (cell.person === 'tab') {
    if (row.previousFront != null && row.previousFront !== row.fixturePid) return 'the fixture was not the app ⌘-Tab goes back to';
    if (row.fromSendMs == null) return 'the person\'s ⌘-Tab was not posted';
    if (row.tabFront != null && row.tabFront !== row.fixturePid) return `the ⌘-Tab brought another app to the front (${row.tabFront})`;
    return null;
  }
  const d = row.answer?.delivery;
  if (!d) return `no delivery record in the answer (${row.answer?.ok ? 'ok' : row.answer?.errorName ?? 'an error'})`;
  if (cell.hold && row.answer.activationClickKind !== cell.hold) return `the activation's click was ${row.answer.activationClickKind ?? 'not recorded'}, not ${cell.hold}`;
  // A raise-hold fixture's raises are what the guard repairs: a row in which it never raised tests nothing.
  if (cell.fixture[0] === 'raise-hold' && !(row.fixtureSaw?.raised ?? []).some(n => n > 0)) return 'the fixture did not raise';
  if (!cell.person || cell.person === 'key') { if (!row.end) return 'no window order read at the end'; }
  if (!cell.person) return null;
  if (row.offsetMs == null) return 'the person\'s click was not posted';
  if (row.offsetMs < 0) return 'the person\'s click landed before the click\'s events';
  if (cell.person === 'fixture' && !row.switch?.switched && !row.personClickSeen) return 'the person\'s click never reached the fixture';
  if (cell.person === 'second' && !row.switch?.switched) return 'the second window never came over the first';
  if (cell.person === 'key' && !row.answer.delivery.transientRaise?.seen) return 'the click raised nothing';
  if (cell.person === 'return' && !row.returned?.opened) return 'the person\'s app opened no window';
  return null;
}

/// #701: what the person's ⌘-Tab met. The request's answer (`delivered`; route 3's refusal because the app came to the
/// front, the person's app restored (`refusedRestored`, main's), or left in front after the person's input
/// (`refusedLeft`, this engine's); `userIntervened:<phase>`; another error) and, when the switch was undone, by what: the
/// refusal's re-activation and its watch (`refusal`), the delivery guard's (`delivery`), the after-action watch's
/// (`watch`, its repairs read on the connection after the row), else `unknown`.
export function tabOutcome(row) {
  const a = row.answer ?? {}, d = a.delivery, m = a.message ?? '';
  const front = a.errorName === 'activationFailed' && /came to the front/.test(m);
  const answer = d ? 'delivered' : a.ok ? 'ok' : a.errorName === 'userIntervened' ? `userIntervened:${a.interruption ?? '?'}`
    : front && /was restored/.test(m) ? 'refusedRestored' : front && /left in front/.test(m) ? 'refusedLeft' : front ? 'refusedUnrestored' : a.errorName ?? 'error';
  const undoneBy = !row.switch?.undone ? null : answer === 'refusedRestored' ? 'refusal' : d?.frontmostRestored ? 'delivery'
    : row.watchRepairs > 0 ? 'watch' : 'unknown';
  // Undone at any moment is undone, whatever the end (a front the fixture won back after a repair took it away).
  return {answer, undoneBy, kept: Boolean(row.switch?.kept && !row.switch.undone), neverTook: Boolean(row.switch && !row.switch.switched && !row.switch.undone)};
}

/// #701: why a ⌘-Tab row does not test the rule (null when it does): it began before the activation's guard (or that
/// could not be read); in `tab-before`, the click was not delivered, the ⌘-Tab was begun after its events, or its front
/// came before them.
export function tabUntested(row) {
  if (row.fromGuardMs == null) return 'no guard start read';
  if (row.fromGuardMs < 0) return 'begun before the guard';
  if (row.cell !== 'tab-before') return null;
  const d = row.answer?.delivery;
  if (!d?.postedAt) return 'not delivered';
  if (row.personAt == null || row.personAt >= d.postedAt) return 'begun after the events';
  if (row.switch?.switchedAfterMs != null && row.personAt + row.switch.switchedAfterMs < d.postedAt) return 'its front before the events';
  return null;
}

/// #701: whether a judged ⌘-Tab row shows the rule at work, not only a switch kept: in `tab-guard`, the refusal left the
/// app in front; in `tab-before`, the delivery guard stood down (`personInput`) at the sample that first saw a raise
/// (`transientRaise.ms` under 1 ms: on a raise, which no typing stops, not on the front, which any input does), Command
/// pressed before the events and the guard down before its release, each by `TAB_CLOCK_MARGIN_MS` (the tool's clock
/// against the engine's), and before the switch's front. Only Command's press can have stopped it there, and main,
/// reading from the events, never sees that press.
export function tabEvidence(row) {
  const a = row.answer ?? {}, d = a.delivery;
  if (row.cell === 'tab-guard') return tabOutcome(row).answer === 'refusedLeft';
  if (!d?.postedAt || d.guardMs == null || !d.personInput || !(d.transientRaise?.seen && d.transientRaise.ms < 1)) return false;
  if (row.personAt == null || row.tabEndAt == null) return false;
  const end = d.postedAt + d.guardMs, front = row.switch?.switchedAfterMs != null ? row.personAt + row.switch.switchedAfterMs : null;
  return row.personAt <= d.postedAt - TAB_CLOCK_MARGIN_MS && end <= row.tabEndAt - TAB_CLOCK_MARGIN_MS && (front == null || end < front);
}
export const TAB_CLOCK_MARGIN_MS = 3;

/// #701: one engine's ⌘-Tab rows by cell and aimed offset; `judged` the rows whose ⌘-Tab came once the activation's guard
/// had begun (`fromGuardMs` at 0 or more), where the engine reads it as the person's.
export function summarizeTab(rows) {
  const cells = {};
  for (const row of rows) {
    if (INHOLD_CELLS[row.cell]?.person !== 'tab') continue;
    const c = (cells[row.cell] ??= {})[String(row.offset)] ??= {rows: 0, voided: 0, errors: 0, judged: 0, kept: 0, undone: 0, neverTook: 0, evidence: 0,
      untested: {}, answers: {}, undoneBy: {}, fromSend: [], fromGuard: [], switchMs: [], voids: {}};
    if (row.error) { c.errors++; continue; }
    if (row.void) { c.voided++; c.voids[row.void] = (c.voids[row.void] ?? 0) + 1; continue; }
    c.rows++;
    const o = tabOutcome(row);
    c.answers[o.answer] = (c.answers[o.answer] ?? 0) + 1;
    if (o.undoneBy) c.undoneBy[o.undoneBy] = (c.undoneBy[o.undoneBy] ?? 0) + 1;
    if (row.fromSendMs != null) c.fromSend.push(row.fromSendMs);
    if (row.fromGuardMs != null) c.fromGuard.push(row.fromGuardMs);
    if (row.switch?.switchedAfterMs != null) c.switchMs.push(Math.round(row.switch.switchedAfterMs));
    if (o.neverTook) { c.neverTook++; continue; }
    const why = tabUntested(row);
    if (why) {
      const u = c.untested[why] ??= {rows: 0, undone: 0};
      u.rows++;
      if (!o.kept) u.undone++;
      continue;
    }
    c.judged++;
    if (o.kept) c.kept++; else c.undone++;
    if (tabEvidence(row)) c.evidence++;
  }
  for (const byOffset of Object.values(cells)) {
    for (const c of Object.values(byOffset)) {
      const range = v => (v.length ? [Math.min(...v), median(v), Math.max(...v)] : null);
      c.fromSend = range(c.fromSend);
      c.fromGuard = range(c.fromGuard);
      c.switchMs = range(c.switchMs);
    }
  }
  return cells;
}

/// #701: the Return row read from the order sampler's lines (each {t, front, cps, order front to back}): from the person's
/// app's new window opening (`from`, Unix ms; null when it opened none) to the row's end (`to`). -> {opened, front: their
/// app in front at the end, newOnTop: its front window the new one, newOverTarget: over the target's window, oldOverNew:
/// the old window seen over the new one after it opened (a half-done repair), crossed: the target's window seen over
/// the new one after it opened, putBack: the new one over it again after that (the repair the row is there to test)}.
export function returnOf(lines, {from, to, person, fixture, oldWindow, newWindow}) {
  if (from == null || newWindow == null) return {opened: false};
  const at = (order, pid, number) => order.findIndex(e => (number == null ? e.startsWith(`${pid}:`) && e.endsWith(':0') : e.startsWith(`${pid}:${number}:`)));
  const after = lines.filter(l => l.t > from && l.t <= to);
  const oldOverNew = after.some(l => { const o = at(l.order ?? [], person, oldWindow), n = at(l.order ?? [], person, newWindow); return o >= 0 && n >= 0 && o < n; });
  const end = lines.filter(l => l.t <= to).at(-1);
  const order = end?.order ?? [];
  const first = order.find(e => e.startsWith(`${person}:`) && e.endsWith(':0'));
  const n = at(order, person, newWindow), f = at(order, fixture);
  const over = (l, a, b) => { const i = a(l.order ?? []), j = b(l.order ?? []); return i >= 0 && j >= 0 && i < j; };
  const fixtureAt = o => at(o, fixture), newAt = o => at(o, person, newWindow);
  const crossedAt = after.find(l => over(l, fixtureAt, newAt))?.t ?? null;
  const putBack = crossedAt != null && after.some(l => l.t > crossedAt && over(l, newAt, fixtureAt));
  return {opened: true, front: Boolean(end && (end.cps > 0 ? end.cps : end.front) === person), newOnTop: first?.startsWith(`${person}:${newWindow}:`) ?? false,
    newOverTarget: n >= 0 && (f < 0 || n < f), oldOverNew, crossed: crossedAt != null, putBack};
}

/// #701: one engine's Return rows (`returnOf`) by cell: `kept` the rows whose person's app kept its new window, in front
/// and on top, over the target's, with no half-done repair.
export function summarizeReturn(rows) {
  const cells = {};
  for (const row of rows) {
    if (INHOLD_CELLS[row.cell]?.person !== 'return') continue;
    const c = cells[row.cell] ??= {rows: 0, voided: 0, errors: 0, kept: 0, notFront: 0, newNotOnTop: 0, newUnderTarget: 0, oldOverNew: 0, inHold: 0, tested: 0, voids: {}};
    if (row.error) { c.errors++; continue; }
    if (row.void) { c.voided++; c.voids[row.void] = (c.voids[row.void] ?? 0) + 1; continue; }
    c.rows++;
    const r = row.returned;
    if (row.inHold) c.inHold++;
    if (!r.front) c.notFront++;
    if (!r.newOnTop) c.newNotOnTop++;
    if (!r.newOverTarget) c.newUnderTarget++;
    if (r.oldOverNew) c.oldOverNew++;
    if (r.front && r.newOnTop && r.newOverTarget && !r.oldOverNew) c.kept++;
    // The rule tested: the Return inside the hold, and the target's window over the new one after it opened, put back.
    if (row.inHold && r.crossed && r.putBack) c.tested++;
  }
  return cells;
}

/// #701: the Return rows' verdict, main's beside: every row kept its new window (`summarizeReturn`), and enough of them
/// tested the rule: the Return inside the hold, the target's window over the new one after it opened and put back.
export function judgeReturn(main = {}, branch = {}) {
  const fails = [], unsure = [], notes = [];
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    if (cell.person !== 'return') continue;
    const b = branch[name] ?? {rows: 0}, m = main[name];
    if (b.rows < INHOLD_MIN_ROWS) unsure.push(`${name}: ${b.rows} rows in which the person's app opened its window (${INHOLD_MIN_ROWS} needed)`);
    else if ((b.tested ?? 0) < INHOLD_MIN_ROWS) unsure.push(`${name}: ${b.tested ?? 0} rows with the Return inside the hold and the target's window over the new one, put back (${INHOLD_MIN_ROWS} needed)`);
    if (b.rows && b.kept !== b.rows) {
      fails.push(`${name}: the person's new window kept in ${b.kept} of ${b.rows} rows (not in front ${b.notFront}, not their app's front window ${b.newNotOnTop}, under the target's ${b.newUnderTarget}, the old window over it ${b.oldOverNew})`);
    }
    notes.push(`${name}: kept in ${b.kept ?? 0} of ${b.rows} rows, the Return inside the hold in ${b.inHold ?? 0}, the rule tested in ${b.tested ?? 0}; main ${m?.kept ?? '?'} of ${m?.rows ?? '?'} (the old window over the new one ${m?.oldOverNew ?? '?'}, not in front ${m?.notFront ?? '?'})`);
  }
  return {fails, unsure, notes};
}

/// One engine's in-hold rows summarized by cell and aimed offset.
export function summarizeInhold(rows, ends = []) {
  const cells = {};
  for (const row of rows) {
    if (['tab', 'return'].includes(INHOLD_CELLS[row.cell]?.person)) continue;
    const key = row.offset == null ? 'none' : String(row.offset);
    const c = (cells[row.cell] ??= {})[key] ??= {rows: 0, voided: 0, errors: 0, kept: 0, undone: 0, reverted: 0, notSwitched: 0, inHold: 0,
      guardPersonInput: 0, leftAbove: 0, repairAfterInput: 0, neverTook: 0, watchEnds: {}, offsets: [], releases: [], firstRepairs: [], voids: {}};
    if (row.error) { c.errors++; continue; }
    if (row.void) { c.voided++; c.voids[row.void] = (c.voids[row.void] ?? 0) + 1; continue; }
    c.rows++;
    const d = row.answer.delivery;
    if (d.personInput) c.guardPersonInput++;
    if (row.offsetMs != null) c.offsets.push(row.offsetMs);
    if (d.releasedAt && d.postedAt) c.releases.push(d.releasedAt - d.postedAt);
    if (d.restoreLatencyMs != null) c.firstRepairs.push(d.restoreLatencyMs);
    if (row.repairsAfterInput > 0) c.repairAfterInput++;
    if (row.inHold) c.inHold++;
    if (row.switch) {
      // A switch that never took with the guard standing down on the person's input and no re-activation of TextEdit
      // made: the click into an app that believed itself active (route 3's activation) brought it no front, and no repair
      // of the engine's undid it (run 49370498778, 1 of 8 at 20 ms). Counted apart from the switches the engine undid.
      if (row.switch.kept) c.kept++;
      else if (!row.switch.switched && !row.switch.undone && d.personInput && !d.frontmostRestored) c.neverTook++;
      else c.undone++;
      if (row.switch.undone) c.reverted++;
      if (!row.switch.switched) c.notSwitched++;
    }
    if (!row.switch && row.end?.fixtureAbove) c.leftAbove++;  // a switch to the fixture leaves it above by the person's choice
    const ended = ends.find(e => e.postedAt === d.postedAt);
    if (ended) c.watchEnds[ended.reason] = (c.watchEnds[ended.reason] ?? 0) + 1;
  }
  for (const byOffset of Object.values(cells)) {
    for (const c of Object.values(byOffset)) {
      const range = v => (v.length ? [Math.min(...v), median(v), Math.max(...v)] : null);
      c.offsets = range(c.offsets);
      c.releases = range(c.releases);
      c.firstRepairs = range(c.firstRepairs);
    }
  }
  return cells;
}

/// #701: a ⌘-Tab cell's offsets pooled.
export function poolTab(byOffset = {}) {
  const sum = {rows: 0, judged: 0, kept: 0, undone: 0, neverTook: 0, evidence: 0, untested: {}, refusedLeft: 0, refusedRestored: 0, userIntervened: 0};
  for (const c of Object.values(byOffset)) {
    for (const k of ['rows', 'judged', 'kept', 'undone', 'neverTook', 'evidence']) sum[k] += c[k];
    for (const [why, u] of Object.entries(c.untested)) {
      const t = sum.untested[why] ??= {rows: 0, undone: 0};
      t.rows += u.rows;
      t.undone += u.undone;
    }
    sum.refusedLeft += c.answers.refusedLeft ?? 0;
    sum.refusedRestored += c.answers.refusedRestored ?? 0;
    sum.userIntervened += Object.entries(c.answers).filter(([k]) => k.startsWith('userIntervened')).reduce((n, [, v]) => n + v, 0);
  }
  return sum;
}

/// #701: the ⌘-Tab cells' verdict (`summarizeTab`'s, main's beside): every switch that tested the rule (`tabUntested`)
/// kept, in enough rows; how many showed the rule at work (`tabEvidence`) is noted beside main's. Under ruling 1696 the
/// activation's guard stands down on the ⌘-Tab's Command and ends before the switch's front lands, so #671's refusal
/// is not met in `tab-guard` (0 of 36 rows, where main's refusal undid 8 of 34: run 49461597413), and main's reading
/// meets `tab-before`'s evidence in a few rows (3 of 27 there): neither holds a verdict. -> {fails, unsure, notes}.
export function judgeTab(main = {}, branch = {}) {
  const fails = [], unsure = [], notes = [];
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    if (cell.person !== 'tab') continue;
    const b = poolTab(branch[name]), m = poolTab(main[name]);
    if (b.judged < TAB_MIN_ROWS) {
      unsure.push(`${name}: ${b.judged} rows tested the rule (${TAB_MIN_ROWS} needed; ${b.neverTook} took no front; untested ${JSON.stringify(b.untested)})`);
    }
    if (b.undone) fails.push(`${name}: the person's ⌘-Tab undone in ${b.undone} of ${b.judged} rows`);
    notes.push(`main ${name}: the ⌘-Tab undone in ${m.undone} of ${m.judged} rows (refused with the person's app restored ${m.refusedRestored})`);
    notes.push(`${name}: refused with the app left in front ${b.refusedLeft}, userIntervened ${b.userIntervened}; the rule at work in ${b.evidence} judged rows (main ${m.evidence} of ${m.judged})`);
    if (Object.keys(b.untested).length || Object.keys(m.untested).length) notes.push(`${name}: rows that did not test the rule (undone of rows): ${JSON.stringify(b.untested)} | main ${JSON.stringify(m.untested)}`);
    if (b.neverTook) notes.push(`${name}: the ⌘-Tab took no front in ${b.neverTook} rows`);
  }
  return {fails, unsure, notes};
}

/// The branch's verdict on its in-hold cells, main's beside it: every switch kept at every offset, and with no person's
/// input nothing left over TextEdit and nothing read as theirs; and #701's ⌘-Tab cells (`tab`: {main, branch}, by
/// `summarizeTab`). -> {result, why}.
export function judgeInhold(main, branch, tab = null, ret = null) {
  const fails = [], unsure = [], notes = [];
  for (const t of [tab && judgeTab(tab.main, tab.branch), ret && judgeReturn(ret.main, ret.branch)].filter(Boolean)) {
    fails.push(...t.fails);
    unsure.push(...t.unsure);
    notes.push(...t.notes);
  }
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    if (['tab', 'return'].includes(cell.person)) continue;
    for (const offset of cell.offsets) {
      const key = offset == null ? 'none' : String(offset);
      const b = branch?.[name]?.[key];
      const need = cell.person ? INHOLD_MIN_ROWS : Math.ceil(cell.perOffset * 3 / 4);
      if (!b || b.rows < need) { unsure.push(`${name} @${key}: ${b?.rows ?? 0} rows carried a decision (${need} needed; ${b?.voided ?? 0} void, ${b?.errors ?? 0} errors)`); continue; }
      if (cell.inHoldAt?.includes(offset) && b.inHold < need) unsure.push(`${name} @${key}: the person's click landed inside the hold in ${b.inHold} of ${b.rows} rows (${need} needed)`);
      if (cell.repairAfterInput && b.repairAfterInput < need && !b.leftAbove) unsure.push(`${name} @${key}: a repair after the person's input in ${b.repairAfterInput} of ${b.rows} rows (${need} needed)`);
      if (b.neverTook) notes.push(`${name} @${key} ms: the person's click took no front in ${b.neverTook} of ${b.rows} rows, the guard standing down with no repair after it`);
      if (cell.person && cell.person !== 'key' && b.undone) fails.push(`${name} @${key} ms: the person's switch undone in ${b.undone} of ${b.rows} rows`);
      if ((!cell.person || cell.person === 'key') && b.leftAbove) fails.push(`${name}${offset == null ? '' : ` @${key} ms`}: the fixture left over TextEdit in ${b.leftAbove} of ${b.rows} rows`);
      if (!cell.person && b.guardPersonInput) fails.push(`${name}: the engine's own click read as the person's in ${b.guardPersonInput} of ${b.rows} rows`);
      const m = main?.[name]?.[key];
      if (m && cell.person === 'key') notes.push(`main ${name} @${key} ms: left over TextEdit ${m.leftAbove}/${m.rows}`);
      else if (m && cell.person) notes.push(`main ${name} @${key} ms: undone ${m.undone}/${m.rows}`);
    }
  }
  if (fails.length) return {result: 'FAIL', why: [...fails, ...unsure, ...notes]};
  if (unsure.length) return {result: 'NO VERDICT', why: [...unsure, ...notes]};
  return {result: 'PASS', why: notes};
}

async function inhold({out, label, only}) {
  assertGithubHosted(process.env, process.platform, 'the input-clock in-hold pass');
  const {scratch, home, report, finish} = stage({name: `input-clock-inhold-${label}`, issue: 697, out});
  Object.assign(report, {label, rows: []});
  let st = null, sampler = null;
  try {
    st = await stageApps({scratch, home, report});
    const {tool, app} = st;
    const watcher = join(scratch, 'window-order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    const near = (b, f) => Math.abs(b.x - f[0]) < 6 && Math.abs(b.y - f[1]) < 6;
    const windowNumber = async frame => ((await tool.ask({op: 'windows', pid: st.person})).windows ?? []).find(w => near(w.bounds, frame))?.number ?? null;
    const windows = {first: await windowNumber(PERSON_FRAME), second: null};
    report.windows = windows;
    const names = Object.keys(INHOLD_CELLS).filter(n => !only || only.includes(n));
    for (const name of names) {
      const cell = INHOLD_CELLS[name];
      st.resetClients();
      const [mode, extra] = cell.fixture;
      const fixture = await st.launchFixture(mode, extra);
      if (cell.person === 'second' && windows.second == null) {
        // The person's second document, in a window of its own below the first, which is then raised back.
        const document = join(scratch, 'second.txt');
        fs.writeFileSync(document, '');
        execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
        await sleep(1_500);
        report.secondPlaced = await tool.ask({op: 'place', pid: st.person, frame: SECOND_FRAME});
        await sleep(500);
        windows.second = await waitFor(() => windowNumber(SECOND_FRAME), 'the second TextEdit window did not show', 10_000);
      }
      // #701: the Return row's person is an app of its own, which opens a window on their Return (`person-return`).
      let personApp = null;
      if (cell.person === 'return') {
        st.personAppPath ??= buildApp({scratch, source: FIXTURE, name: 'InputClockPerson', bundleId: PERSON_APP_BUNDLE_ID, executable: 'input-clock-person'});
        const log = join(scratch, `person-app-${name}.jsonl`);
        fs.rmSync(log, {force: true});
        execFileSync('/usr/bin/open', ['-n', '-a', st.personAppPath, '--args', '--log', log, '--mode', 'person-return', '--x', String(PERSON_FRAME[0]),
          '--y', String(PERSON_FRAME[1])], {stdio: 'ignore', timeout: 15_000});
        const ready = await waitFor(() => readLines(log).find(r => r.event === 'ready'), 'the person\'s app did not start');
        personApp = {pid: ready.pid, log, front: () => frontmostProcess()?.pid === ready.pid};
        await tool.ask({op: 'activate', pid: personApp.pid});
        await waitFor(personApp.front, 'the person\'s app did not come to the front', 10_000);
        await sleep(500);
        personApp.window = ((await tool.ask({op: 'windows', pid: personApp.pid})).windows ?? [])[0]?.number ?? null;
        report.personApp = {pid: personApp.pid, window: personApp.window};
      }
      const personPid = personApp?.pid ?? st.person;
      await sampler?.stop();
      sampler = orderSampler(watcher, [personPid, fixture.pid]);
      await sleep(300);
      // The events' lead over the click's send, and the tool's post's lateness behind its aim, in the cell's rows so far.
      const leads = [], lates = [];
      let repairsSoFar = 0;
      const reps = cell.offsets.length * cell.perOffset;
      for (let rep = 0; rep <= reps; rep++) {  // rep 0 warms up (its own aim from the first guess) and is not counted
        const offset = cell.offsets[Math.max(0, rep - 1) % cell.offsets.length];
        const row = {cell: name, rep, offset, fixturePid: fixture.pid, ...(rep === 0 ? {warmup: true} : {})};
        try {
          if (st.menuOpen()) await waitFor(() => !st.menuOpen(), 'the fixture\'s menu did not close', 5_000);
          let personLogFrom = 0;
          if (personApp) {
            // The person's app in front with its own window alone, over the fixture's, as each row begins.
            const unclosed = () => { const l = readLines(personApp.log); return l.filter(r => r.event === 'opened').length - l.filter(r => r.event === 'closed').length; };
            if (unclosed() > 0) await waitFor(() => unclosed() <= 0, 'the person\'s app\'s window did not close', 8_000);
            if (!personApp.front()) {
              await tool.ask({op: 'activate', pid: personApp.pid});
              await waitFor(personApp.front, 'the person\'s app did not come back to the front', 5_000);
              row.personBroughtBack = true;
            }
            personLogFrom = readLines(personApp.log).length;
          } else if (!st.personFront()) { await st.bringPerson(); row.personBroughtBack = true; }
          // The person's first window on top as each row begins: over its second (the person's last click), over the
          // fixture's (a raise the last row left).
          const placed = {fixture: fixture.pid, person: personPid};
          if (cell.person === 'second' || orderAt(sampler.lines, Date.now(), placed)?.fixtureAbove) {
            row.personRaised = (await tool.ask({op: 'raise', pid: personPid, ...(personApp ? {} : {at: FIRST_CENTRE})})).raised ?? null;
            await sleep(200);
          }
          if (cell.person === 'tab') {
            // The fixture the app ⌘-Tab goes back to: activated, then TextEdit over it.
            await tool.ask({op: 'activate', pid: fixture.pid});
            row.previousFront = await waitFor(() => (frontmostProcess()?.pid === fixture.pid ? fixture.pid : null), 'the fixture did not come to the front', 5_000)
              .catch(() => frontmostProcess()?.pid ?? -1);
            await tool.ask({op: 'activate', pid: st.person});
            await waitFor(st.personFront, 'TextEdit did not come back to the front', 5_000).catch(st.bringPerson);
          }
          await sleep(Math.max(0, cell.quietMs - QUIET_MS));
          const shot = await st.observe('shared', app);
          const point = imagePoint(shot, centre(fixture.ready.target));
          await sleep(QUIET_MS);
          const logFrom = st.fixtureLog().length;
          const at = cell.person === 'fixture' ? fixtureClick(fixture.ready.frame) : cell.person === 'second' ? SECOND_CLICK
            : ['key', 'tab', 'return'].includes(cell.person) ? {x: 0, y: 0} : null;
          row.lead = median(leads) ?? INHOLD_LEAD_MS;
          row.late = median(lates) ?? 0;
          const startedAt = Date.now();
          // #701: an aim before the click's send (an offset before its events larger than their lead) posts the
          // person's click first and sends the click that long after it.
          let preMs = 0;
          if (at) {
            row.aimMs = Math.round((cell.aimFrom === 'send' ? 0 : row.lead) + offset - row.late);
            row.postAfterMs = Math.max(0, row.aimMs);
            preMs = Math.max(0, -row.aimMs);
            const kind = {key: 'key', tab: 'chord', return: 'key'}[cell.person] ?? 'click';
            await tool.ask({op: 'post', kind, key: TAB_KEY, ...(kind === 'chord' ? {holdMs: TAB_HOLD_MS} : {}), ...(cell.person === 'return' ? {keyCode: RETURN_KEY} : {}),
              afterMs: row.postAfterMs, x: at.x, y: at.y, strict: true});
          }
          if (preMs) await sleep(preMs);
          const sentAt = Date.now();
          const {result, error} = await st.call('shared', 'click', {app, ...point}, shot);
          const answeredAt = Date.now();
          row.ms = answeredAt - sentAt;
          row.answer = answerOf(result, error);
          const d = row.answer.delivery;
          if (d?.postedAt) leads.push(d.postedAt - sentAt);
          const personDue = at ? startedAt + row.postAfterMs + 100 : answeredAt;
          await sleep(Math.max(0, Math.max(answeredAt, personDue) + INHOLD_WATCH_MS - Date.now()));
          const endAt = Date.now();
          let personAt = null;
          if (at) {
            const post = ((await tool.ask({op: 'posted'})).posts ?? []).filter(x => x.at >= startedAt).at(0) ?? null;
            personAt = post?.at ?? null;
            if (cell.person === 'tab' && post) Object.assign(row, {personAt, tabEndAt: post.end ?? null});
            if (personAt != null) lates.push(personAt - startedAt - row.postAfterMs);
            if (personAt != null && d?.postedAt) {
              row.offsetMs = Math.round(personAt - d.postedAt);
              row.inHold = d.releasedAt != null && personAt < d.releasedAt;
            }
            if (personAt != null && cell.person === 'tab') {
              row.fromSendMs = Math.round(personAt - sentAt);
              // From the activation's guard's start: the hold's for a delivered click; a refusal's, its guard's time back
              // from the answer (later by the answer's transit, a few ms).
              const guardAt = d?.holdStartedAt ?? (row.answer.activationGuardMs != null ? answeredAt - row.answer.activationGuardMs : null);
              if (guardAt != null) row.fromGuardMs = Math.round(personAt - guardAt);
              // The app the ⌘-Tab brought to the front: the first front after it other than TextEdit.
              const after = sampler.lines.filter(l => l.t > personAt && l.t <= endAt).map(l => (l.cps > 0 ? l.cps : l.front)).find(f => f !== st.person);
              row.tabFront = after ?? null;
            }
          }
          // #701: the after-action watch's repairs for this row (a refusal's watch has no delivery record to name them),
          // read from the connection's running count on an observation once the watch has ended.
          if (cell.person === 'tab') {
            const repairsNow = (await st.observe('shared', app))?.afterActionRepairs?.repairs ?? 0;
            row.watchRepairs = repairsNow - repairsSoFar;
            repairsSoFar = repairsNow;
          }
          const seen = st.fixtureLog().slice(logFrom);
          if (cell.person === 'fixture') row.personClickSeen = seen.some(r => r.event === 'mouse' && Math.abs(r.x - at.x) < 3 && Math.abs(r.y - at.y) < 3);
          row.fixtureSaw = {raised: seen.filter(r => r.event === 'raised').map(r => r.count ?? 1), active: seen.filter(r => r.event === 'active').map(r => r.state),
            mice: seen.filter(r => r.event === 'mouse').length};
          if (cell.person === 'key' && personAt != null) {
            row.repairsAfterInput = repairsAfter(sampler.lines, {from: personAt, to: endAt, fixture: fixture.pid, person: st.person, first: windows.first});
          }
          if (personApp) {
            const opened = readLines(personApp.log).slice(personLogFrom).find(r => r.event === 'opened') ?? null;
            row.returned = returnOf(sampler.lines, {from: opened?.t ?? null, to: endAt, person: personApp.pid, fixture: fixture.pid,
              oldWindow: personApp.window, newWindow: opened?.window ?? null});
          }
          if (at && personAt != null && !['key', 'return'].includes(cell.person)) {
            row.switch = switchOf(sampler.lines, {from: personAt, to: endAt, kind: cell.person === 'tab' ? 'fixture' : cell.person, fixture: fixture.pid,
              person: st.person, ...windows});
          }
          row.end = orderAt(sampler.lines, endAt, placed);
          const why = inholdVoid(row, cell);
          if (why) row.void = why;
          if (!sampler.alive()) throw new Error('the order sampler exited');
        } catch (error) {
          row.error = String(error?.message ?? error).slice(0, 300);
        }
        if (!row.warmup) report.rows.push(row);
        console.log(`ROW ${JSON.stringify(row)}`);
      }
      if (personApp) {
        // The person's own app gone, TextEdit in front again for any cell after.
        try { process.kill(personApp.pid, 'SIGKILL'); } catch {}
        await waitFor(() => runningApps(PERSON_APP_BUNDLE_ID).length === 0, 'the person\'s app did not go', 15_000).catch(() => {});
        await st.bringPerson();
      }
    }
    report.cells = summarizeInhold(report.rows);
    report.tab = summarizeTab(report.rows);
    report.returned = summarizeReturn(report.rows);
    return finish(0, r => `# input-clock (#697) in-hold, ${label} engine ${r.engine?.engineVersion}: ${r.result}\n${r.problem ? `problem: ${r.problem}\n` : ''}`
      + `${Object.entries(r.cells ?? {}).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`).join('\n')}\n`);
  } catch (error) {
    report.problem = String(error?.stack ?? error).slice(0, 800);
    report.cells = summarizeInhold(report.rows);
    report.tab = summarizeTab(report.rows);
    return finish(2, r => `# input-clock (#697) in-hold, ${label}: ${r.result}\nproblem: ${r.problem}\n`);
  } finally {
    await sampler?.stop();
    await st?.cleanup();
  }
}

/// main's and the branch's in-hold passes judged, the branch's watch ends read from the engine's log.
function judgeInholdAll({out, logFile}) {
  const read = dir => { try { return JSON.parse(fs.readFileSync(join(out, dir, 'report.json'), 'utf8')); } catch { return null; } };
  const logLines = (() => { try { return fs.readFileSync(logFile, 'utf8').split('\n'); } catch { return []; } })();
  const ends = logLines.map(watchEnd).filter(Boolean);
  const followEntries = logLines.map(followLine).filter(Boolean);
  const follows = summarizeFollows(followEntries);
  const main = read('inhold-main'), branch = read('inhold-branch');
  const problems = [['main', main], ['branch', branch]].filter(([, r]) => !r || r.result !== 'PASS').map(([l, r]) => `${l}: ${r?.result ?? 'no report'}${r?.problem ? ` (${r.problem.split('\n')[0]})` : ''}`);
  const mainCells = main ? summarizeInhold(main.rows) : {}, branchCells = branch ? summarizeInhold(branch.rows, ends) : {};
  const mainTab = main ? summarizeTab(main.rows) : {}, branchTab = branch ? summarizeTab(branch.rows) : {};
  const mainReturn = main ? summarizeReturn(main.rows) : {}, branchReturn = branch ? summarizeReturn(branch.rows) : {};
  const verdict = problems.length ? {result: 'NO VERDICT', why: problems}
    : judgeInhold(mainCells, branchCells, {main: mainTab, branch: branchTab}, {main: mainReturn, branch: branchReturn});
  const lines = [`# input-clock (#697) in-hold: ${verdict.result}`, '', ...verdict.why.map(w => `- ${w}`), '',
    `- main: engine ${main?.engine?.engineVersion} build ${String(main?.engine?.build ?? '?').slice(0, 12)}; branch: engine ${branch?.engine?.engineVersion} build ${String(branch?.engine?.build ?? '?').slice(0, 12)}`,
    `- the branch's after-action watch ends read from the engine's log: ${ends.length}`,
    `- the branch's ${followNote(follows)}`, '',
    'Offsets: the person\'s click (or key) from the click\'s events (ms, min / median / max); release: the hold\'s release from the events; first repair: the guard\'s first repair inside the hold, from the events.', '',
    '| cell | offset | engine | rows | void/errors | kept | undone | never took | reverted after the switch | switch never seen | in the hold | guard personInput | watch ends | left above | offsets | release | first repair | repaired after the input |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    if (['tab', 'return'].includes(cell.person)) continue;
    for (const offset of cell.offsets) {
      const key = offset == null ? 'none' : String(offset);
      for (const [l, cells] of [['main', mainCells], ['branch', branchCells]]) {
        const c = cells[name]?.[key];
        if (!c) continue;
        lines.push(`| ${name} | ${key} | ${l} | ${c.rows} | ${c.voided}/${c.errors} | ${c.kept} | ${c.undone} | ${c.neverTook} | ${c.reverted} | ${c.notSwitched} | ${c.inHold} | ${c.guardPersonInput} | ${JSON.stringify(c.watchEnds)} | ${c.leftAbove} | ${c.offsets?.join(' / ') ?? '-'} | ${c.releases?.join(' / ') ?? '-'} | ${c.firstRepairs?.join(' / ') ?? '-'} | ${c.repairAfterInput} |`);
      }
    }
  }
  lines.push('', '⌘-Tab (#701): offsets aimed from the click\'s events (`tab-before`) or its send (`tab-guard`); judged: rows that tested the rule (`tabUntested`); from send / from guard: the ⌘-Tab from the click\'s send and from the guard\'s start; front after: the fixture in front after the ⌘-Tab (ms, min / median / max).', '',
    '| cell | offset | engine | rows | void/errors | judged | kept | undone | took no front | untested (undone) | answers | undone by | from send | from guard | front after |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [name, cell] of Object.entries(INHOLD_CELLS)) {
    if (cell.person !== 'tab') continue;
    for (const offset of cell.offsets) {
      for (const [l, cells] of [['main', mainTab], ['branch', branchTab]]) {
        const c = cells[name]?.[String(offset)];
        if (!c) continue;
        lines.push(`| ${name} | ${offset} | ${l} | ${c.rows} | ${c.voided}/${c.errors} | ${c.judged} | ${c.kept} | ${c.undone} | ${c.neverTook} | ${JSON.stringify(c.untested)} | ${JSON.stringify(c.answers)} | ${JSON.stringify(c.undoneBy)} | ${c.fromSend?.join(' / ') ?? '-'} | ${c.fromGuard?.join(' / ') ?? '-'} | ${c.switchMs?.join(' / ') ?? '-'} |`);
      }
    }
  }
  lines.push('', 'Return (#701): the person\'s app opening its own window on their Return inside the hold; kept: in front, its front window the new one, over the target\'s, the old never over it.', '',
    '| cell | engine | rows | void/errors | kept | not in front | new not on top | under the target | old over new | Return in the hold | tested |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [l, cells] of [['main', mainReturn], ['branch', branchReturn]]) {
    for (const [name, c] of Object.entries(cells)) lines.push(`| ${name} | ${l} | ${c.rows} | ${c.voided}/${c.errors} | ${c.kept} | ${c.notFront} | ${c.newNotOnTop} | ${c.newUnderTarget} | ${c.oldOverNew} | ${c.inHold} | ${c.tested} |`);
  }
  // #701: each of the branch's Return rows with its follows (`followsOfRow`), the reads' times and what they found.
  const returnRows = (branch?.rows ?? []).filter(r => INHOLD_CELLS[r.cell]?.person === 'return' && !r.error);
  if (returnRows.length) {
    lines.push('', 'Return rows\' window follows (branch): Return from the events, the first repair inside the hold, the follows in the row (their reads before the raise, ms, max; those that read the front window again), their front window unread / not sent, the windows after a raise unread, a window opened during a raise raised, raises withheld for a key, keys during a raise without a follow.', '',
      '| rep | offset | Return | first repair | kept | void | follows | before max | read again | front unread / not sent | after unread | opened raised | withheld | key during raise |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const row of returnRows) {
      const f = summarizeFollows(followsOfRow(followEntries, row));
      const r = row.returned ?? {};
      const kept = Boolean(r.front && r.newOnTop && r.newOverTarget && !r.oldOverNew);
      lines.push(`| ${row.rep} | ${row.offset} | ${row.offsetMs ?? '-'} | ${row.answer?.delivery?.restoreLatencyMs ?? '-'} | ${kept} | ${row.void ? 'void' : ''} | ${f.follows} | ${f.beforeMs.max ?? '-'} | ${f.reread} | ${f.frontUnread} / ${f.frontUnsent} | ${f.afterUnread} | ${f.openedRaised} | ${f.withheld} | ${f.keyDuringRaise} |`);
    }
  }
  const voids = [['main', {...mainCells, ...mainTab}], ['branch', {...branchCells, ...branchTab}]].flatMap(([l, cells]) => Object.entries(cells).flatMap(([n, by]) => Object.entries(by)
    .filter(([, c]) => Object.keys(c.voids).length).map(([k, c]) => `- void, ${l} ${n} @${k}: ${JSON.stringify(c.voids)}`)));
  const text = `${[...lines, '', ...voids].join('\n')}\n`;
  fs.writeFileSync(join(out, 'inhold-verdict.json'), `${JSON.stringify({...verdict, main: mainCells, branch: branchCells, mainTab, branchTab, follows}, null, 2)}\n`);
  fs.writeFileSync(join(out, 'inhold-verdict.md'), text);
  process.stdout.write(text);
  return {PASS: 0, FAIL: 1, 'NO VERDICT': 3}[verdict.result];
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const {values} = parseArgs({args: rest, options: {out: {type: 'string'}, only: {type: 'string'}, label: {type: 'string'}, log: {type: 'string'}}});
  const usage = () => { console.error('usage: input-clock-hosted.mjs diagnose|watches|timing|inhold|judge|judge-inhold --out <dir> [--label main|branch] [--only <name,name>] [--log <file>]'); return 2; };
  if (!values.out) return usage();
  const only = values.only?.split(',');
  if (command === 'diagnose') return diagnose({out: values.out, only});
  if ((command === 'watches' || command === 'timing') && values.label) return watches({out: values.out, label: values.label, only, timingOnly: command === 'timing'});
  if (command === 'inhold' && values.label) return inhold({out: values.out, label: values.label, only});
  if (command === 'judge') return judgeAll({out: values.out, logFile: values.log});
  if (command === 'judge-inhold') return judgeInholdAll({out: values.out, logFile: values.log});
  return usage();
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
