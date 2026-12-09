#!/usr/bin/env node
// The route4-auto cell (#654) on a GitHub-hosted macOS runner: ci-kit gate `route4-auto` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here (as
// route4-idle's gate does). This sets the stage and hands the cell to ./residue-device.mjs route4AutoCheck, judged by
// ./residue-checks.mjs route4AutoVerdict:
//   - the runner record the keystroke probe requires (ruling 1392), written to the runner user's own home, where the
//     probe reads it (as ./route4-idle-hosted.mjs does);
//   - a loopback server (127.0.0.1, an ephemeral port) serving one page (PAGE): a full-page div whose clicks a document
//     listener reports (no handler of its own, so no AXPress for #654 phase 2(b)'s page press) and with no role,
//     tabindex or link, which route 3 refuses to click in the background, and a key-down listener on the
//     window; each event is sent back by beacon and kept in arrival order (pageEvent: its type, whether trusted, the
//     button, whether the key was a letter or digit, the page's time);
//   - the pinned Chrome for Testing (./fixtures/chrome-for-testing.mjs) launched in the background on its own profile
//     with the parity scenes' quiet switches (../repl-parity/scenes-mac.mjs chromeArgs), at a frame in the strip clear of
//     replayd's alerts (../hosted-sittings/venue.mjs), its renderer kept running while occluded; then the person's
//     TextEdit, on an empty document of the run's, opened in front with the system's typing aids off;
//   - the engine started and restarted by the cell (`relaunch`) on engine.json in the home: no route entry, then
//     Chrome for Testing's opted out with route 3.
//
//   node scripts/native-matrix/route4-auto-hosted.mjs --out <dir>
//
// Writes <dir>/report.json and <dir>/report.md. Exit 0 PASS, 1 FAIL, 3 NO VERDICT (a phase did not run as planned, or
// no attempt put a key into the page), 2 refused or a setup step failed.
import {execFileSync, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {homedir, userInfo} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {installedEngine} from '../../src/runtime/engine.mjs';
import {assertGithubHosted, runnerRecord, runnerRecordPath, vmIdentity} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {appWindows, frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {engineClientFor} from './goldens-device.mjs';
import {awaitProbe, launchProbe} from './live-device.mjs';
import {ROUTE4_AUTO_LETTER, ROUTE4_AUTO_PAGE_TITLE, route4AutoVerdict} from './residue-checks.mjs';
import {route4AutoCheck} from './residue-device.mjs';

const CUA = fileURLToPath(new URL('../../bin/cua.mjs', import.meta.url));
const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
// Chrome for Testing's frame: inside x 0-822, the strip replayd's capture alerts leave clear at 1920x1080, and inside a
// 1024x768 display too.
const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 800, height: 600});
// Chromium keeps an occluded or background window's renderer and timers running with these, so the page's listeners
// and beacons run while TextEdit is in front.
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-search-engine-choice-screen']);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// The page: nothing on it changes on a click or a key (the engine's stale-point check compares the screenshot's point
// with the tree when the click comes).
export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate">
<title>${ROUTE4_AUTO_PAGE_TITLE}</title>
<style>html,body{margin:0;height:100%;overflow:hidden}#target{position:fixed;inset:0;background:#dfe8f3;cursor:default}</style>
</head><body><div id="target"></div>
<script>
const send = event => navigator.sendBeacon('/event', JSON.stringify(event));
const report = e => send({type: e.type, isTrusted: e.isTrusted, ...(e.type === 'click' ? {button: e.button} : {key: e.key}), at: Date.now()});
// On the document, never the div (#654 phase 2(b)): a handler on the div makes Chromium advertise its AXPress, which the
// engine presses with no window raised; with none the click stays route 3's refusal and so route 4.
document.addEventListener('click', e => { if (e.target.id === 'target') report(e); });
window.addEventListener('keydown', report);
window.addEventListener('load', () => send({type: 'load', isTrusted: true, at: Date.now()}));
</script></body></html>
`;

// One beacon's body as the cell keeps it: {type, isTrusted, button?, key?, at}, where the key is kept only as the cell's
// own letter, another letter or digit (`other`), or anything else (`special`). -> the event, or null when malformed.
export function pageEvent(body) {
  let e;
  try { e = JSON.parse(body); } catch { return null; }
  if (!e || !['click', 'keydown', 'load'].includes(e.type) || typeof e.isTrusted !== 'boolean' || !Number.isFinite(e.at)) return null;
  return {type: e.type, isTrusted: e.isTrusted, at: e.at, ...(e.type === 'click' && Number.isInteger(e.button) ? {button: e.button} : {}),
    ...(e.type === 'keydown' ? {key: e.key === ROUTE4_AUTO_LETTER ? ROUTE4_AUTO_LETTER : typeof e.key === 'string' && /^[A-Za-z0-9]$/.test(e.key) ? 'other' : 'special'} : {})};
}

// The loopback server: the page at `/`, beacons at `/event`. -> {url, events, close}.
export async function pageServer() {
  const events = [];
  const server = createServer((request, response) => {
    if (request.method === 'GET' && (request.url === '/' || request.url.startsWith('/?'))) {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(PAGE);
      return;
    }
    if (request.method === 'POST' && request.url === '/event') {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 4_096) body += chunk; });
      request.on('end', () => {
        const event = pageEvent(body);
        if (event) events.push({...event, receivedAt: Date.now()});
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

async function waitFor(test, what, boundMs = 20_000) {
  for (const t0 = Date.now(); ;) {
    const value = await test();
    if (value) return value;
    if (Date.now() - t0 >= boundMs) throw new Error(`${what} within ${boundMs / 1000} s`);
    await sleep(250);
  }
}

const stopEngine = () => spawnSync(process.execPath, [CUA, 'engine', 'stop', '--json'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000});

const held = value => (value === true ? 'held' : value === false ? 'FAILED' : 'no verdict');
export function render(report) {
  const v = report.verdict;
  const lines = [`# route4-auto (#654): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.chrome) lines.push(`- Chrome for Testing ${report.chrome.version}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const phase of ['lands', 'plainUse', 'keyInFront', 'optOut']) if (report.steps?.[phase]?.problem) lines.push(`- ${phase} stopped: ${report.steps[phase].problem}`);
  if (v) {
    for (const [name, value] of Object.entries(v.checks)) lines.push(`- ${name}: ${held(value)}${value === null ? ` (${v.unjudged[name]})` : ''}`);
    const g = v.outcome.gapMs;
    lines.push(`- gapMs, the last idle reading to the person's app frontmost again, lands: ${JSON.stringify(g.lands)}${g.stats ? ` (min ${g.stats.min}, median ${g.stats.median}, max ${g.stats.max})` : ''}; key attempts: ${JSON.stringify(g.attempts)}`);
    const p = v.outcome.plainUse;
    if (p) lines.push(`- plain use: ${p.landed} of ${p.sent} clicks landed once${p.declined.length ? `; declined: ${p.declined.join(', ')}` : ''}; gapMs ${JSON.stringify(p.gapMs)}`);
    lines.push(`- keys on the page: ${JSON.stringify(v.outcome.keysOnPage)}`);
    v.outcome.attempts.forEach((a, i) => lines.push(`- attempt ${i + 1}: probe ${a.probe}; page got the key: ${a.pageGotKey ? `yes (${a.order})` : 'no'}${a.keyBeforeClick ? ' (one before the click)' : ''}; TextEdit got it: ${a.textEditGotKey === null ? '?' : a.textEditGotKey ? 'yes' : 'no'}; click ${a.answer}${a.phase ? ` (${a.phase})` : ''}, pressed in front ${a.pressedInFront}, reported ${a.report ?? 'no'}; page clicks ${a.pageClicks}; gapMs ${a.gapMs}; key sent ${a.keySentAfterPostMs ?? '?'} ms after the click's events`));
    if (v.outcome.optOut) lines.push(`- opted out (route ${v.outcome.optOut.route}): ${v.outcome.optOut.errorName} (code ${v.outcome.optOut.code}), startedAt ${v.outcome.optOut.startedAt}, foregroundReason ${v.outcome.optOut.foregroundReason}`);
  }
  return `${lines.join('\n')}\n`;
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: route4-auto-hosted.mjs --out <dir>'); return 2; }
  assertGithubHosted(process.env, process.platform, 'the route4-auto cell');
  const out = values.out, home = homedir(), scratch = join(process.env.RUNNER_TEMP ?? home, 'route4-auto');
  fs.mkdirSync(out, {recursive: true});
  fs.rmSync(scratch, {recursive: true, force: true});
  fs.mkdirSync(scratch, {recursive: true});
  const report = {cell: 'route4-auto', issue: 654, home, result: null, engineStops: []};
  const finish = code => {
    report.result = {0: 'PASS', 1: 'FAIL', 3: 'NO VERDICT'}[code] ?? 'SETUP FAILED';
    fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    fs.writeFileSync(join(out, 'report.md'), render(report));
    process.stdout.write(render(report));
    return code;
  };
  let client = null, server = null;
  try {
    const installed = installedEngine();
    if (!installed) throw new Error(`no approved engine under ${home}`);
    report.engine = {build: installed.build, engineVersion: installed.engineVersion};
    const bundle = fs.realpathSync(installed.bundlePath);
    const underHome = args => ['-n', '-g', '--env', `HOME=${home}`, ...args];
    // The probe's venue (ruling 1392): this VM in this boot, recorded in the runner user's home, where it reads it.
    const vm = vmIdentity();
    if (!vm) throw new Error('this VM\'s identity could not be read');
    const record = runnerRecord(process.env, {install: {home, release: 'none (the route4-auto cell installs no runtime)'}, engine: {bundle, build: installed.build, engineVersion: installed.engineVersion},
      vm: {id: `route4-auto-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`, ...vm}});
    const recordPath = runnerRecordPath(userInfo().homedir);
    fs.mkdirSync(join(recordPath, '..'), {recursive: true});
    fs.writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    const settings = join(home, '.config/cua/engine.json');
    fs.mkdirSync(join(home, '.config/cua'), {recursive: true, mode: 0o700});

    const placed = await placeChromeForTesting();
    report.chrome = {version: placed.version, reused: placed.reused};
    server = await pageServer();
    const userDataDir = join(scratch, 'chrome-user-data');
    fs.mkdirSync(join(userDataDir, 'Default'), {recursive: true, mode: 0o700});
    fs.writeFileSync(join(userDataDir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
    const args = chromeArgs({userDataDir, url: server.url, placement: CHROME_FRAME});
    args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
    execFileSync('/usr/bin/open', ['-n', '-g', '-a', placed.appPath, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
    await waitFor(() => server.events.some(e => e.type === 'load'), 'the page did not report its load in Chrome for Testing', 180_000);
    const chromePid = await waitFor(() => runningApps(CHROME_FOR_TESTING_BUNDLE_ID)[0]?.pid, 'Chrome for Testing did not register with LaunchServices');
    for (const [domain, key] of [['-g', 'NSAutomaticInlinePredictionEnabled'], ['-g', 'NSAutomaticTextCompletionEnabled'], ['-g', 'NSAutomaticSpellingCorrectionEnabled'],
      ['kCFPreferencesAnyApplication', 'TSMLanguageIndicatorEnabled']]) execFileSync('/usr/bin/defaults', ['write', domain, key, '-bool', 'false'], {stdio: 'ignore', timeout: 15_000});
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    const textEditPid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
    await sleep(1_500);  // its document window drawn and key

    // The engine stopped (the approval's, or the cell's last), engine.json holding `routes` or none, and a client whose
    // first request starts the engine under the home again (`open --env HOME=<home>`, the route4 cell's way). A stop
    // refused while the closed connection is still counted is tried again.
    const relaunch = async routes => {
      if (client) { try { client.close(); } catch {} client = null; await sleep(500); }
      let stopped = stopEngine();
      for (let i = 0; i < 5 && stopped.status !== 0; i++) { await sleep(1_000); stopped = stopEngine(); }
      report.engineStops.push(stopped.status);
      if (stopped.status !== 0) throw new Error(`the engine could not be stopped (cua engine stop exited ${stopped.status})`);
      fs.writeFileSync(settings, `${JSON.stringify(routes ? {routes} : {})}\n`, {mode: 0o600});
      client = engineClientFor(installed.bundlePath, {open: app => execFileSync('/usr/bin/open', underHome(['-a', app]), {stdio: 'ignore', timeout: 15_000})});
      return client;
    };
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const io = {
      relaunch, now: Date.now, sleep, screenshots,
      frontmost: () => frontmostProcess(),
      // Chrome for Testing's window as the window list has it (the keystroke probe's gate compares that list): its
      // largest on screen, so a small window of its own (a bubble) is never the one named.
      chromeWindow: () => {
        const area = b => b.width * b.height;
        const [w] = appWindows(chromePid).filter(x => x.onScreen !== false && x.bounds).sort((a, b) => area(b.bounds) - area(a.bounds));
        return w ? {pid: chromePid, bounds: w.bounds} : null;
      },
      // launchProbe's own `open -n -g …`, the disposable home passed to the probe as its HOME.
      probeLaunch: probeArgs => launchProbe(bundle, probeArgs, {exec: (command, given, options) => {
        if (command !== '/usr/bin/open' || given[0] !== '-n' || given[1] !== '-g') throw new Error('an unexpected probe launch');
        return execFileSync(command, underHome(given.slice(2)), options);
      }}),
      probeAwait: handle => awaitProbe(handle),
      events: () => server.events,
    };
    const check = await route4AutoCheck({record: {chrome: {app: placed.appPath, bundleId: CHROME_FOR_TESTING_BUNDLE_ID}, textEdit: {app: TEXTEDIT_APP, pid: textEditPid}}, io});
    report.steps = check.steps;
    report.verdict = route4AutoVerdict(check.steps);
    return finish({PASS: 0, FAIL: 1}[report.verdict.result] ?? 3);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    return finish(2);
  } finally {
    try { client?.close(); } catch {}
    stopEngine();
    await server?.close();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
