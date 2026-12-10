#!/usr/bin/env node
// An app running with no window (#659) on a GitHub-hosted macOS runner: ci-kit gate `windowless` (dispatch only,
// .github/ci-kit.yml, through ./windowless-gate.sh), after an engine is built and approved in a disposable home that is
// $HOME here. The engine's own client, in shared mode, drives Finder behind the person's TextEdit.
//
//   cells   (this checkout's engine)
//     background  Finder with every window closed (AppleScript) and a probe file selected on its desktop: getApp binds
//                 at once, windowless (no reopen, no 5 s wait), its text `Window: none` with the no-window line and the
//                 menu bar, no screenshot and its reason; list_apps counts Finder 0 windows on screen.
//     refusals    every input aimed at a window on that handle: a click, scroll (at a point and at the centre) and drag
//                 at a point, keys (super+BackSpace, which would trash the desktop's selection, and a type-select key),
//                 typed text and a paste: each noWindowsAvailable naming the menu bar, nothing posted (no `startedAt`),
//                 the probe file still on the desktop and still selected, the pasteboard unchanged, TextEdit in front.
//     menu        File (by its element: the menu record, route 3's held activation with no window to click in), then
//                 New Finder Window by its element: a Finder window opens, TextEdit in front throughout (a 2 ms
//                 front sampler, ./order-watch.swift). The open risk: the activation's click wants a window number.
//     rebind      the next observation binds that window normally, with a screenshot; list_apps counts it.
//     frontmost   Finder activated with no window, the desktop holding its focus: windowless again, and a key refused.
//     minimized   a Finder window minimized: the minimized rule (no screenshot, keys refused windowMinimized), never
//                 windowless.
//     anotherSpace a Finder window fullscreen on a Space of its own, the run switched back (#367's route): refused
//                 windowOnAnotherSpace or observed with placement anotherSpace, never windowless. NO VERDICT when the
//                 runner cannot make the Space.
//     textedit    TextEdit with every document closed: windowless.
//     applet      the native matrix's stay-open applet (no window ever): windowless at once.
//   timing  --label main|branch: 30 list_apps and 30 TextEdit get_app_state on the engine in $HOME, by the engine's
//           own round trip (`engineMs`), for #192's re-measure against main.
//   judge   the cells' verdict and the two timings side by side.
//
//   node scripts/native-matrix/windowless-hosted.mjs cells|timing|judge --out <dir> [--label <name>]
// Writes <dir>/report.json and report.md. Exit 0 PASS, 1 FAIL, 3 NO VERDICT, 2 refused or the stage failed.
import {execFileSync, spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {userInfo} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {advanceNumbering, render as renderText, screenshotUnavailable} from '../../src/services/engine/render.mjs';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {awayProof, currentSpace, hereProof, spaceIdsOf} from './focus-space-checks.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, until, waitFor, windowTool} from './focus-space-stage.mjs';
import {WINDOWLESS, windowlessApp} from './matrix-device.mjs';

const FINDER = 'com.apple.finder';
const ORDER_WATCH = fileURLToPath(new URL('./order-watch.swift', import.meta.url));
const PROBE_FILE = 'cua-659-probe.txt';
const PASTEBOARD = 'cua-659 pasteboard marker';
export const SAMPLES = 30;
export const NO_WINDOW_LINE = /\n\[no open window: \S.* is running with no open window, so there is nothing to show or click in and no screenshot\. Open one through its menu bar below/;
export const REFUSAL = what => `has no open window, so there is nowhere for ${what} to go; nothing was sent. Open a window through its menu bar (getAXState lists it), then observe again.`;
// The inputs refused on a windowless handle, each with what its refusal names.
export const REFUSED = Object.freeze([
  {name: 'click at a point', method: 'click', args: {x: 10, y: 10}, what: 'a click at a point', lineage: true},
  {name: 'scroll at a point', method: 'scroll', args: {x: 10, y: 10, direction: 'down', pages: 1}, what: 'a scroll', lineage: true},
  {name: 'scroll at the centre', method: 'scroll', args: {direction: 'down', pages: 1}, what: 'a scroll', lineage: true},
  {name: 'drag', method: 'drag', args: {from_x: 10, from_y: 10, to_x: 60, to_y: 60}, what: 'a drag', lineage: true},
  {name: 'super+BackSpace', method: 'press_key', args: {key: 'super+BackSpace'}, what: 'keys'},
  {name: 'type-select key', method: 'press_key', args: {key: 'c'}, what: 'keys'},
  {name: 'typeText', method: 'type_text', args: {text: 'cua'}, what: 'typed text'},
  {name: 'paste', method: 'paste', args: {text: 'cua-659 pasted'}, what: 'a paste'},
]);

const osa = (...lines) => execFileSync('/usr/bin/osascript', lines.flatMap(line => ['-e', line]), {encoding: 'utf8', timeout: 20_000}).trim();
const finderWindows = () => Number(osa('tell application "Finder" to count Finder windows'));
const closeFinderWindows = () => osa('tell application "Finder" to close every Finder window');
// The names Finder's selection holds (with no window, the desktop's), one per line; "" when it holds none.
const desktopSelection = () => osa('tell application "Finder"', 'set out to ""', 'repeat with i in (get selection)', 'set out to out & (name of i) & linefeed',
  'end repeat', 'return out', 'end tell');
const pasteboard = () => execFileSync('/usr/bin/pbpaste', {encoding: 'utf8', timeout: 10_000});
const bounded = error => String(error?.message ?? error).slice(0, 400);

const brief = meta => (meta ? Object.fromEntries(['inputRoute', 'startedAt', 'endedAt', 'beforeInput', 'activationGuardMs', 'activationClick', 'activationClickKind',
  'activationJoin', 'delivery', 'menu', 'elementClick', 'pressRoute'].filter(k => meta[k] !== undefined).map(k => [k, meta[k]])) : null);
async function answerOf(fn) {
  const t0 = performance.now();
  try {
    const {result, engineMs} = await fn();
    return {ok: true, ms: Math.round(performance.now() - t0), engineMs, meta: brief(result?.meta), result};
  } catch (error) {
    return {ok: false, ms: Math.round(performance.now() - t0), errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 600), meta: brief(error?.meta)};
  }
}
const slimShot = shot => (shot ? {window: shot.window, lineage: undefined, screenshot: shot.screenshot ? 'taken' : null, screenshotOmitted: shot.screenshotOmitted ?? null,
  nodes: shot.nodes?.length ?? null, menuBar: shot.menuBar?.length ?? null, reopened: shot.timings?.reopened ?? false, windowless: shot.timings?.windowless ?? false,
  minimized: shot.timings?.minimized ?? false, placement: shot.timings?.placement ?? null} : null);

// ---- Verdicts (pure) ---------------------------------------------------------------------------------------------------

// A windowless observation as the model would read it: the Skyshot, its rendering and the screenshot's reason.
export function windowlessProblems(answer, {appName, boundMs = 2_000} = {}) {
  if (!answer?.ok) return [`the observation failed: ${answer?.errorName ?? 'error'} ${String(answer?.message ?? '').slice(0, 200)}`];
  const shot = answer.result, problems = [];
  if (shot?.window?.placement !== 'noWindow') problems.push(`placement ${shot?.window?.placement ?? 'none'}, expected noWindow`);
  if (shot?.window?.title != null || shot?.window?.frame != null) problems.push('the windowless window carries a title or frame');
  if (shot?.screenshot) problems.push('a screenshot was taken');
  if (shot?.screenshotOmitted !== 'noWindow') problems.push(`screenshotOmitted ${shot?.screenshotOmitted ?? 'absent'}`);
  if ((shot?.nodes?.length ?? 0) !== 0) problems.push(`${shot?.nodes?.length} window nodes`);
  if ((shot?.menuBar?.length ?? 0) < 2) problems.push('no menu bar');
  if (shot?.timings?.reopened || shot?.timings?.launched) problems.push('the app was opened');
  if (answer.ms > boundMs) problems.push(`took ${answer.ms} ms, over ${boundMs}`);
  const text = answer.text ?? '';
  if (!text.startsWith(`Window: none, App: ${appName}.`)) problems.push(`header ${JSON.stringify(text.split('\n')[0])}`);
  if (!NO_WINDOW_LINE.test(text)) problems.push('no no-window line');
  if (!/^it has no open window\. Open one through its menu bar/.test(answer.screenshotReason ?? '')) problems.push(`screenshot reason ${JSON.stringify(answer.screenshotReason)}`);
  return problems;
}

// One refused input: the name, the sentence, nothing posted.
export function refusalProblems(answer, what) {
  if (answer?.ok) return ['answered ok'];
  const problems = [];
  if (answer?.errorName !== 'noWindowsAvailable') problems.push(`answered ${answer?.errorName}`);
  if (!String(answer?.message ?? '').includes(REFUSAL(what))) problems.push(`sentence ${JSON.stringify(String(answer?.message ?? '').slice(0, 200))}`);
  if (answer?.meta?.startedAt != null) problems.push('input was posted');
  return problems;
}

// What the front sampler saw between `from` and `to` (unix ms): every front the person's app.
export function frontKept(lines, {from, to, person}) {
  const frontOf = row => (row.cps > 0 ? row.cps : row.front);
  let before = null;
  for (const l of lines) { if (l.t < from) before = l; else break; }
  const seen = [before, ...lines.filter(l => l.t >= from && l.t <= to)].filter(Boolean);
  const fronts = [...new Set(seen.map(frontOf))];
  return {fronts, kept: seen.length > 0 && fronts.every(f => f === person)};
}

const row = (problems, extra = {}) => ({result: problems.length ? 'FAIL' : 'PASS', ...(problems.length ? {problems} : {}), ...extra});
const noVerdict = why => ({result: 'NO VERDICT', why});

// The cells' rows from their steps. -> {rows, result}.
export function cellsVerdict(steps) {
  const rows = {};
  const s = steps;
  rows.background = s.background?.answer ? row([...windowlessProblems(s.background.answer, {appName: 'Finder'}),
    ...(s.background.finderWindowsAfter !== 0 ? [`Finder has ${s.background.finderWindowsAfter} windows after`] : []),
    ...(s.background.windowsOnScreen !== 0 ? [`list_apps counts Finder ${s.background.windowsOnScreen} windows on screen`] : []),
    ...(s.background.frontAfter !== 'person' ? ['TextEdit left the front'] : [])]) : noVerdict(s.background?.problem ?? 'not run');
  rows.refusals = s.refusals?.answers ? row([
    ...s.refusals.answers.flatMap(a => refusalProblems(a.answer, a.what).map(p => `${a.name}: ${p}`)),
    ...(s.refusals.probeOnDesktop !== true ? ['the probe file left the desktop'] : []),
    ...(s.refusals.selectionAfter !== s.refusals.selectionBefore ? [`the desktop selection changed: ${JSON.stringify(s.refusals.selectionBefore)} -> ${JSON.stringify(s.refusals.selectionAfter)}`] : []),
    ...(s.refusals.pasteboardKept !== true ? ['the pasteboard changed'] : []),
    ...(s.refusals.finderWindowsAfter !== 0 ? ['a Finder window opened'] : []),
    ...(s.refusals.front?.kept !== true ? [`fronts ${JSON.stringify(s.refusals.front?.fronts)}`] : [])]) : noVerdict(s.refusals?.problem ?? 'not run');
  rows.menu = s.menu?.press ? row([
    ...(!s.menu.record?.ok ? [`File: ${s.menu.record?.errorName} ${s.menu.record?.message ?? ''}`] : []),
    ...(!s.menu.press?.ok ? [`New Finder Window: ${s.menu.press?.errorName} ${s.menu.press?.message ?? ''}`] : []),
    ...(s.menu.opened !== true ? ['no Finder window opened'] : []),
    // The front judged against the control: a windowless Finder must keep the person's app in front exactly as a
    // windowed one does. Run 48493400971 found both losing it once the new window shows (Finder brings itself forward
    // for a window its menu opens, ~0.3 s after the press), a menu press's behaviour on any Finder, reported apart.
    ...(s.menuControl?.front && s.menu.front?.kept !== s.menuControl.front.kept ? [`fronts ${JSON.stringify(s.menu.front?.fronts)} where the windowed control's were ${JSON.stringify(s.menuControl.front.fronts)}`] : []),
    ...(!s.menuControl?.front && s.menu.front?.kept !== true ? [`fronts ${JSON.stringify(s.menu.front?.fronts)}`] : [])],
    {frontKept: s.menu.front?.kept ?? null}) : noVerdict(s.menu?.problem ?? 'not run');
  rows.menuControl = s.menuControl?.press ? row([
    ...(!s.menuControl.record?.ok || !s.menuControl.press?.ok ? ['the menu press failed'] : []),
    ...(s.menuControl.opened !== true ? ['no Finder window opened'] : [])], {frontKept: s.menuControl.front?.kept ?? null}) : noVerdict(s.menuControl?.problem ?? 'not run');
  rows.rebind = s.rebind?.answer ? row([
    ...(!s.rebind.answer.ok ? [`observation ${s.rebind.answer.errorName}`] : []),
    ...(s.rebind.answer.result?.window?.placement ? [`placement ${s.rebind.answer.result.window.placement}`] : []),
    ...(!s.rebind.answer.result?.screenshot ? ['no screenshot'] : []),
    ...((s.rebind.answer.result?.nodes?.length ?? 0) === 0 ? ['no window nodes'] : []),
    ...(s.rebind.windowsOnScreen !== 1 ? [`list_apps counts Finder ${s.rebind.windowsOnScreen} windows on screen`] : [])]) : noVerdict(s.rebind?.problem ?? 'not run');
  rows.frontmost = s.frontmost?.answer ? row([...windowlessProblems(s.frontmost.answer, {appName: 'Finder'}),
    ...refusalProblems(s.frontmost.key, 'keys').map(p => `key: ${p}`),
    ...(s.frontmost.selectionAfter !== s.frontmost.selectionBefore ? ['the desktop selection changed'] : [])]) : noVerdict(s.frontmost?.problem ?? 'not run');
  rows.minimized = s.minimized?.answer ? row([
    ...(!s.minimized.answer.ok ? [`observation ${s.minimized.answer.errorName} ${s.minimized.answer.message}`] : []),
    ...(s.minimized.answer.result?.screenshotOmitted !== 'windowMinimized' ? [`screenshotOmitted ${s.minimized.answer.result?.screenshotOmitted}`] : []),
    ...(s.minimized.answer.result?.window?.placement === 'noWindow' ? ['observed windowless'] : []),
    ...(s.minimized.key?.errorName !== 'windowMinimized' ? [`key answered ${s.minimized.key?.ok ? 'ok' : s.minimized.key?.errorName}`] : [])]) : noVerdict(s.minimized?.problem ?? 'not run');
  if (s.anotherSpace?.answer) {
    const a = s.anotherSpace.answer;
    const refused = !a.ok && a.errorName === 'windowOnAnotherSpace', placed = a.ok && a.result?.window?.placement === 'anotherSpace';
    rows.anotherSpace = row(refused || placed ? [] : [`answered ${a.ok ? `placement ${a.result?.window?.placement ?? 'none'}` : a.errorName}`], {answered: refused ? 'windowOnAnotherSpace' : placed ? 'placement anotherSpace' : null});
  } else rows.anotherSpace = noVerdict(s.anotherSpace?.problem ?? 'not run');
  rows.textedit = s.textedit?.answer ? row(windowlessProblems(s.textedit.answer, {appName: 'TextEdit'})) : noVerdict(s.textedit?.problem ?? 'not run');
  rows.applet = s.applet?.answer ? row(windowlessProblems(s.applet.answer, {appName: WINDOWLESS.name})) : noVerdict(s.applet?.problem ?? 'not run');
  const results = Object.values(rows).map(r => r.result);
  // The another-Space row needs a Space the runner may not make: its NO VERDICT is reported, not the run's.
  const required = Object.entries(rows).filter(([name]) => name !== 'anotherSpace').map(([, r]) => r.result);
  return {rows, result: results.includes('FAIL') ? 'FAIL' : required.includes('NO VERDICT') ? 'NO VERDICT' : 'PASS'};
}

export const percentile = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null;
};
export const summary = values => ({n: values.filter(Number.isFinite).length, p50: percentile(values, 0.5), p90: percentile(values, 0.9)});

// ---- Rendering ---------------------------------------------------------------------------------------------------------

export function render(report) {
  const lines = [`# windowless (#659): ${report.result}`, ''];
  if (report.engine) lines.push(`- engine ${report.engine.engineVersion} build ${String(report.engine.build ?? '?').slice(0, 12)}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [name, r] of Object.entries(report.verdict?.rows ?? {})) lines.push(`- ${name}: ${r.result}${r.why ? ` (${r.why})` : ''}${r.problems ? `: ${r.problems.join('; ')}` : ''}${r.answered ? ` (${r.answered})` : ''}${typeof r.frontKept === 'boolean' ? ` (the person's app ${r.frontKept ? 'kept' : 'lost'} the front)` : ''}`);
  const menu = report.steps?.menu;
  if (menu?.press) lines.push('', `- menu: File ${menu.record?.ok ? 'ok' : menu.record?.errorName} ${JSON.stringify(menu.record?.meta ?? {})}; New Finder Window ${menu.press?.ok ? 'ok' : menu.press?.errorName} ${JSON.stringify(menu.press?.meta ?? {})}; fronts ${JSON.stringify(menu.front?.fronts)}`);
  if (report.steps?.background?.text) lines.push('', '```', report.steps.background.text.slice(0, 1200), '```');
  for (const [label, t] of Object.entries(report.timing ?? {})) lines.push(`- timing ${label}: list_apps ${JSON.stringify(t.listApps)} ms; TextEdit get_app_state ${JSON.stringify(t.getAppState)} ms (engineMs)`);
  return `${lines.join('\n')}\n`;
}

// ---- The live run ------------------------------------------------------------------------------------------------------

function sampler(path, pids) {
  const child = spawn(path, ['2', pids.join(',')], {stdio: ['pipe', 'pipe', 'inherit']});
  const lines = [];
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    for (let i; (i = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
      try { const r = JSON.parse(line); if (!r.done) lines.push(r); } catch {}
    }
  });
  const stop = () => new Promise(resolve => { child.once('close', resolve); child.stdin.end(); setTimeout(() => child.kill('SIGKILL'), 3_000).unref(); });
  return {lines, stop};
}

async function personInFront(document) {
  execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
  return waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
}

async function cells({out}) {
  const {scratch, home, report, finish} = stage({name: 'windowless', issue: 659, out});
  const steps = report.steps = {};
  let engine = null, watch = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const client = engine.client, tool = windowTool(scratch);
    const watcher = join(scratch, 'order-watch');
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', watcher, ORDER_WATCH], {stdio: 'inherit', timeout: 300_000});
    typingAidsOff();
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const desktop = join(userInfo().homedir, 'Desktop'), probe = join(desktop, PROBE_FILE);
    fs.mkdirSync(desktop, {recursive: true});
    fs.writeFileSync(probe, 'cua #659\n');
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    const person = await personInFront(document);
    const finderPid = await waitFor(() => runningApps(FINDER)[0]?.pid, 'Finder is not running');
    report.pids = {person, finder: finderPid};
    watch = sampler(watcher, [person, finderPid]);
    await sleep(500);
    const observe = async (app, includeScreenshot = true) => {
      const answer = await answerOf(() => client.execute('get_app_state', {app, includeScreenshot, outputDirectory: screenshots}));
      if (answer.ok) {
        answer.text = renderText(answer.result, advanceNumbering(null, answer.result));
        answer.screenshotReason = screenshotUnavailable(answer.result);
      }
      return answer;
    };
    const finderRow = async () => (await client.execute('list_apps', {})).result.find(r => r.id === FINDER)?.windowsOnScreen ?? null;
    const slim = answer => ({...answer, result: slimShot(answer.result)});

    // background: no Finder window, the probe file selected on the desktop.
    const b = steps.background = {};
    try {
      closeFinderWindows();
      // The desktop lists a new file after a moment: selected once Finder sees it.
      await waitFor(() => { try { osa(`tell application "Finder" to select file "${PROBE_FILE}" of desktop`); return true; } catch { return false; } }, 'Finder did not select the probe file');
      closeFinderWindows();
      await personInFront(document);
      b.finderWindowsBefore = finderWindows();
      b.roles = tool.call(['roles', String(finderPid)]);
      b.selection = desktopSelection();
      b.probeSelected = b.selection.split('\n').includes(PROBE_FILE);
      const answer = await observe(FINDER);
      b.text = answer.text;
      b.finderWindowsAfter = finderWindows();
      b.windowsOnScreen = await finderRow();
      b.frontAfter = frontmostProcess()?.pid === person ? 'person' : 'other';
      b.answer = answer;
      steps.handle = answer;
    } catch (error) { b.problem = `the background step stopped: ${bounded(error)}`; }

    // refusals on the handle.
    const r = steps.refusals = {};
    try {
      if (!steps.handle?.ok) throw new Error('no windowless handle');
      execFileSync('/bin/sh', ['-c', `printf %s '${PASTEBOARD}' | /usr/bin/pbcopy`], {timeout: 10_000});
      r.selectionBefore = desktopSelection();
      const from = Date.now();
      r.answers = [];
      for (const c of REFUSED) {
        const answer = await answerOf(() => client.execute(c.method, {app: FINDER, ...c.args}, c.lineage ? {lineage: steps.handle.result.lineage} : {}));
        r.answers.push({name: c.name, what: c.what, answer});
      }
      await sleep(800);
      r.front = frontKept(watch.lines, {from, to: Date.now(), person});
      r.probeOnDesktop = fs.existsSync(probe);
      r.selectionAfter = desktopSelection();
      r.pasteboardKept = pasteboard() === PASTEBOARD;
      r.finderWindowsAfter = finderWindows();
    } catch (error) { r.problem = `the refusals step stopped: ${bounded(error)}`; }

    // The menu interaction: File, then New Finder Window, by their elements, with when each step ran and what the front
    // sampler saw around them. -> the step's record.
    const menuOpen = async () => {
      const m = {};
      const shot = await observe(FINDER, false);
      if (!shot.ok) throw new Error(`observation ${shot.errorName}`);
      const file = shot.result.menuBar.find(n => n.role === 'AXMenuBarItem' && n.title === 'File');
      if (!file) throw new Error('the menu bar lists no File');
      const from = Date.now();
      m.at = {from};
      m.record = await answerOf(() => client.execute('click', {app: FINDER, element: file.token}, {lineage: shot.result.lineage}));
      m.at.recorded = Date.now();
      const menu = await observe(FINDER, false);
      m.menuObserved = menu.ok ? {nodes: menu.result.nodes.length, titles: menu.result.nodes.map(n => n.title).filter(Boolean).slice(0, 30)} : menu.errorName;
      const item = menu.ok ? menu.result.nodes.find(n => n.role === 'AXMenuItem' && n.title === 'New Finder Window') : null;
      if (!item) throw new Error(`the File menu lists no New Finder Window: ${JSON.stringify(m.menuObserved)}`);
      const windowsBefore = finderWindows();
      m.at.press = Date.now();
      m.press = await answerOf(() => client.execute('click', {app: FINDER, element: item.token}, {lineage: menu.result.lineage}));
      m.at.pressed = Date.now();
      m.opened = await until(() => finderWindows() > windowsBefore, 5_000);
      m.at.opened = Date.now();
      await sleep(800);
      m.front = frontKept(watch.lines, {from, to: Date.now(), person});
      m.timeline = watch.lines.filter(l => l.t >= from - 200 && l.t <= Date.now()).map(l => ({t: l.t, front: l.front, cps: l.cps, top: l.top}));
      delete m.record.result;
      delete m.press.result;
      return m;
    };
    let m = steps.menu = {};
    try { m = steps.menu = await menuOpen(); } catch (error) { m.problem = `the menu step stopped: ${bounded(error)}`; }

    // rebind: the window the menu opened, observed normally.
    const rb = steps.rebind = {};
    try {
      if (!m.opened) throw new Error('no window to bind');
      rb.answer = await observe(FINDER);
      rb.windowsOnScreen = await finderRow();
    } catch (error) { rb.problem = `the rebind step stopped: ${bounded(error)}`; }

    // The control: the same menu interaction on Finder with a window, the person's TextEdit in front.
    const mc = steps.menuControl = {};
    try {
      if (!m.opened) throw new Error('no window from the menu step');
      await personInFront(document);
      await sleep(500);
      Object.assign(mc, await menuOpen());
    } catch (error) { mc.problem = `the menu control stopped: ${bounded(error)}`; }
    try { closeFinderWindows(); await personInFront(document); } catch {}

    // frontmost: Finder activated with no window.
    const f = steps.frontmost = {};
    try {
      closeFinderWindows();
      osa('tell application "Finder" to activate');
      f.finderFront = await until(() => frontmostProcess()?.pid === finderPid, 5_000);
      if (!f.finderFront) throw new Error('Finder did not come to the front');
      await sleep(500);
      f.roles = tool.call(['roles', String(finderPid)]);
      f.selectionBefore = desktopSelection();
      f.answer = await observe(FINDER);
      f.key = await answerOf(() => client.execute('press_key', {app: FINDER, key: 'c'}));
      await sleep(400);
      f.selectionAfter = desktopSelection();
    } catch (error) { f.problem = `the frontmost step stopped: ${bounded(error)}`; }
    try { await personInFront(document); } catch {}

    // minimized: a Finder window minimized, the person's TextEdit in front.
    const mn = steps.minimized = {};
    try {
      closeFinderWindows();
      osa('tell application "Finder" to make new Finder window');
      await waitFor(() => finderWindows() === 1, 'no Finder window opened');
      const number = await waitFor(() => tool.call(['info', String(finderPid)]).windows?.find(w => Number.isInteger(w.number))?.number, 'no Finder window number');
      mn.window = number;
      mn.minimize = tool.call(['minimize', String(finderPid), 'true', `--window=${number}`]);
      mn.minimizedRead = await until(() => tool.call(['info', String(finderPid), `--window=${number}`]).windows?.some(w => w.number === number && w.minimized === true), 5_000);
      await personInFront(document);
      mn.roles = tool.call(['roles', String(finderPid)]);
      mn.answer = await observe(FINDER);
      mn.key = await answerOf(() => client.execute('press_key', {app: FINDER, key: 'c'}));
      mn.restore = tool.call(['minimize', String(finderPid), 'false', `--window=${number}`]);
      await sleep(800);
    } catch (error) { mn.problem = `the minimized step stopped: ${bounded(error)}`; }
    try { closeFinderWindows(); await personInFront(document); } catch {}

    // anotherSpace: a Finder window fullscreen on its own Space, the run switched back.
    const sp = steps.anotherSpace = {};
    try {
      osa('tell application "Finder" to make new Finder window');
      await waitFor(() => finderWindows() === 1, 'no Finder window opened');
      const number = await waitFor(() => tool.call(['info', String(finderPid)]).windows?.find(w => Number.isInteger(w.number))?.number, 'no Finder window number');
      const info = () => tool.call(['info', String(finderPid), `--window=${number}`]);
      const start = info();
      sp.startSpace = currentSpace(start);
      sp.fullscreen = tool.call(['fullscreen', String(finderPid), 'true', `--window=${number}`]);
      const isNew = now => spaceIdsOf(now).some(id => !spaceIdsOf(start).includes(id));
      sp.created = await until(() => { const now = info(); return now.windows?.some(w => w.number === number && w.fullScreen === true) && isNew(now); }, 15_000);
      if (!sp.created) throw new Error('the Finder window did not go fullscreen on a Space of its own');
      osa('tell application "Finder" to activate');
      sp.entered = await until(() => { const now = info(); return currentSpace(now) !== sp.startSpace && hereProof(now); }, 12_000);
      for (let i = 0; i < 4 && currentSpace(info()) !== sp.startSpace; i++) {
        (sp.switches ??= []).push(tool.call(['switch-left']));
        await until(() => currentSpace(info()) === sp.startSpace, 6_000);
      }
      sp.away = await until(() => awayProof(info()), 8_000);
      if (!sp.away) throw new Error('the Finder window was not proven on another Space after switching back');
      execFileSync('/usr/bin/open', ['-a', 'TextEdit'], {stdio: 'ignore', timeout: 15_000});
      await sleep(1_000);
      sp.roles = tool.call(['roles', String(finderPid)]);
      sp.answer = await observe(FINDER);
      for (let i = 0; i < 4 && !hereProof(info()); i++) {
        (sp.returns ??= []).push(tool.call(['switch-right']));
        await until(() => hereProof(info()), 6_000);
      }
      sp.exit = tool.call(['fullscreen', String(finderPid), 'false', `--window=${number}`]);
      sp.back = await until(() => { const now = info(); return now.windows?.some(w => w.number === number && w.fullScreen === false) && currentSpace(now) === sp.startSpace; }, 15_000);
    } catch (error) { sp.problem = `the another-Space step stopped: ${bounded(error)}`; }
    try { closeFinderWindows(); await personInFront(document); } catch {}

    // applet: the matrix's stay-open applet, which never shows a window.
    const ap = steps.applet = {};
    try {
      const app = windowlessApp({cache: join(scratch, 'windowless-cache')});
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', app], {stdio: 'ignore', timeout: 15_000});
      ap.pid = await waitFor(() => runningApps(WINDOWLESS.bundleId)[0]?.pid, 'the applet did not register');
      await sleep(1_500);
      ap.answer = await observe(WINDOWLESS.bundleId);
      try { osa(`tell application id "${WINDOWLESS.bundleId}" to quit`); } catch {}
    } catch (error) { ap.problem = `the applet step stopped: ${bounded(error)}`; }

    // textedit: every document closed (last: the person's app loses its window).
    const te = steps.textedit = {};
    try {
      te.close = tool.call(['close', String(person)]);
      te.closed = await until(() => (tool.call(['info', String(person)]).windows ?? []).length === 0, 5_000);
      if (!te.closed) throw new Error('TextEdit kept a window');
      te.answer = await observe(TEXTEDIT_BUNDLE_ID);
    } catch (error) { te.problem = `the TextEdit step stopped: ${bounded(error)}`; }

    delete steps.handle;
    report.verdict = cellsVerdict(steps);
    // The report keeps the Skyshots slim, the rendered text dropped but the first observation's.
    for (const step of Object.values(steps)) if (step?.answer) step.answer = slim(step.answer);
    for (const step of Object.values(steps)) if (step?.answer) delete step.answer.text;
    return finish({PASS: 0, FAIL: 1, 'NO VERDICT': 3}[report.verdict.result], render);
  } catch (error) {
    report.problem = bounded(error);
    return finish(2, render);
  } finally {
    if (watch) { report.frontLines = watch.lines.length; await watch.stop(); }
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

async function timing({out, label}) {
  const {scratch, home, report, finish} = stage({name: `windowless-timing-${label}`, issue: 659, out});
  let engine = null;
  try {
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const client = engine.client;
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, 'timing\n');
    await personInFront(document);
    await sleep(1_000);
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    // Warm: the engine started, TextEdit observed once.
    await client.execute('list_apps', {});
    await client.execute('get_app_state', {app: TEXTEDIT_BUNDLE_ID, includeScreenshot: true, outputDirectory: screenshots});
    const listApps = [], getAppState = [];
    for (let i = 0; i < SAMPLES; i++) {
      listApps.push((await client.execute('list_apps', {})).engineMs);
      getAppState.push((await client.execute('get_app_state', {app: TEXTEDIT_BUNDLE_ID, includeScreenshot: true, outputDirectory: screenshots})).engineMs);
    }
    const rows = (await client.execute('list_apps', {})).result;
    report.timing = {[label]: {listApps: summary(listApps), getAppState: summary(getAppState), samples: {listApps, getAppState},
      windowsOnScreen: Object.fromEntries(rows.filter(r => r.isRunning).map(r => [r.id, r.windowsOnScreen ?? null]))}};
    report.verdict = {rows: {}, result: 'PASS'};
    return finish(0, render);
  } catch (error) {
    report.problem = bounded(error);
    return finish(2, render);
  } finally {
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

// The cells' report and both timings, side by side: the cells' verdict stands; the timing is reported, judged by
// the reader against #192's noise (no threshold here).
function judge({out}) {
  const read = dir => { try { return JSON.parse(fs.readFileSync(join(out, dir, 'report.json'), 'utf8')); } catch { return null; } };
  const cellsReport = read('cells'), main = read('timing-main'), branch = read('timing-branch');
  const report = {cell: 'windowless', issue: 659, engine: cellsReport?.engine, verdict: cellsReport?.verdict, steps: cellsReport?.steps,
    timing: {...(main?.timing ?? {}), ...(branch?.timing ?? {})}, problem: cellsReport?.problem ?? null};
  const t = report.timing;
  if (t.main && t.branch) report.timingDelta = {listAppsP50: t.branch.listApps.p50 - t.main.listApps.p50, getAppStateP50: t.branch.getAppState.p50 - t.main.getAppState.p50};
  // The comparison needs both timings whole: without them the run proves the cells but not #192's re-measure.
  const whole = label => t[label]?.listApps?.n === SAMPLES && t[label]?.getAppState?.n === SAMPLES;
  report.result = cellsReport?.result ?? 'SETUP FAILED';
  if (report.result === 'PASS' && !(whole('main') && whole('branch'))) {
    report.result = 'NO VERDICT';
    report.problem = `the timing is not whole: main ${JSON.stringify(t.main?.listApps ?? null)}, branch ${JSON.stringify(t.branch?.listApps ?? null)}`;
  }
  fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  const text = `${render(report)}${report.timingDelta ? `- p50 delta branch - main: list_apps ${report.timingDelta.listAppsP50.toFixed(3)} ms, get_app_state ${report.timingDelta.getAppStateP50.toFixed(3)} ms\n` : ''}`;
  fs.writeFileSync(join(out, 'report.md'), text);
  process.stdout.write(text);
  return {PASS: 0, FAIL: 1, 'NO VERDICT': 3}[report.result] ?? 2;
}

export async function main(argv = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {out: {type: 'string'}, label: {type: 'string'}}});
  const [command] = positionals;
  if (!values.out || !['cells', 'timing', 'judge'].includes(command) || (command === 'timing' && !values.label)) {
    console.error('usage: windowless-hosted.mjs cells|timing|judge --out <dir> [--label main|branch]');
    return 2;
  }
  if (command === 'judge') return judge(values);
  assertGithubHosted(process.env, process.platform, 'the windowless cells');
  return command === 'cells' ? cells(values) : timing(values);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
