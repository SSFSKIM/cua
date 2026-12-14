#!/usr/bin/env node
// #420's qualification on a GitHub-hosted macOS runner: ci-kit gate `nonbmp-keys` (dispatch only, .github/ci-kit.yml,
// through ./nonbmp-keys-gate.sh), after a production engine is built and approved in a disposable home that is $HOME
// here. In a Chromium-family app type_text posts each character the layout cannot key one press per UTF-16 unit
// (native/engine Keyboard.swift `typedUnits`), which a page behind the person's app takes; this checks it does.
//
// The stage: a loopback page holding a plain input, a password field, a contenteditable, a React 18 controlled input and
// a model editor (a contenteditable whose beforeinput handler applies the text to its own model, as Slate and Lexical
// do), every key, input and composition event on them beaconed back with its data as UTF-16 units, its fields reset
// and read through an event stream. Loaded, one lane at a time, in Chrome for Testing (the parity pin), the Electron
// fixture in its default window and in MAWS's (`--cua-fixture-maws`) and Safari, each launched behind the person's
// TextEdit, which is in front for every type_text and is the AppKit control (its document read through get_app_state).
// Firefox has no lane: no hosted harness of this repository drives it, and it is not Chromium-family, so its posting is
// main's (UnitKeysTests pins that).
//
//   cells   per lane, field and text one type_text, the field read by the page: REPS of every text, the emoji text
//           EMOJI_REPS times on the plain and password fields of each Chromium lane, and SECRET_REPS of a secret holding
//           emoji typed concealed into each Chromium lane's password field with the pasteboard's change count read
//           before and after; the change count is read around every lane too.
//   timing  --label main-<n>|branch-<n>: TIMING_SAMPLES type_text of the ascii text into the plain field of Chrome for Testing
//           and the default Electron fixture and into TextEdit's document, by the client's wall time, for #192's
//           comparison with main's engine on the same runner.
//   judge   the verdict (`verdict`) and the timings side by side, each engine's turns pooled (`TIMING_TURNS`).
//
//   node scripts/native-matrix/nonbmp-keys-hosted.mjs cells|timing|judge --out <dir> [--label <name>] [--reps <n>]
// Writes <dir>/report.json and report.md (printed to the job log too). Exit 0 PASS, 1 FAIL, 2 the stage failed.
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {assertGithubHosted} from '../hosted-sittings/runner.mjs';
import {TEXTEDIT_BUNDLE_ID, chromeArgs, chromePreferences} from '../repl-parity/scenes-mac.mjs';
import {frontmostProcess, runningApps} from '../repl-parity/scenes-mac-device.mjs';
import {CHROME_FOR_TESTING_BUNDLE_ID, placeChromeForTesting} from './fixtures/chrome-for-testing.mjs';
import {FIXTURE_BUNDLE_ID, FOCUS_SWITCH, buildElectronFixture} from './fixtures/electron-fixture.mjs';
import {engineFor, sleep, stage, stopEngine, typingAidsOff, until, waitFor} from './focus-space-stage.mjs';

const TEXTEDIT_APP = '/System/Applications/TextEdit.app';
const SAFARI_APP = '/Applications/Safari.app';
const SAFARI_BUNDLE_ID = 'com.apple.Safari';
const CHROME_FRAME = Object.freeze({x: 0, y: 60, width: 760, height: 600});
const ELECTRON_BOUNDS = Object.freeze({x: 40, y: 100, width: 720, height: 560});
// As the spike ran Chrome (run 49211957052): its timers and renderer kept running behind TextEdit, so the page's event
// stream and beacons answer; input is never throttled, and the page still lacks focus.
const CHROME_KEEP_RUNNING = Object.freeze(['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-search-engine-choice-screen']);

export const REPS = 2;
export const EMOJI_REPS = 20;
export const SECRET_REPS = 10;
export const TIMING_SAMPLES = 15;
// The timing's turns, in the order the gate runs them (./nonbmp-keys-gate.sh).
export const TIMING_TURNS = Object.freeze(['main-1', 'branch-1', 'main-2', 'branch-2']);
export const CHROMIUM_LANES = Object.freeze(['chrome', 'electron', 'electron-maws']);
export const CONTROL_LANES = Object.freeze(['safari', 'textedit']);
export const KEYED_ROUTE = "2'";

// The spike's seven (#420's spike, its report's table), then a Hangul and a CJK run alone, which the owner writes: ASCII
// around one pair; chat text's skin-tone modifier and ZWJ sequence; a pair between two CJK characters; BMP text the
// layout cannot key (an accented letter alone, CJK and Hangul runs, a combining mark); flags, a keycap, a family and a
// VS16 emoji; a long message mixing them.
export const TEXTS = Object.freeze({
  ascii: 'the quick brown fox jumps 12345',
  emoji: 'ab\u{1F600}cd',
  chat: 'hi \u{1F44D}\u{1F3FD} ok \u{1F469}\u{200D}\u{1F4BB}!',
  mixed: 'x漢\u{1F600}字y',
  bmp: 'aéb 漢字 한글 e\u{301}!',
  more: '\u{1F1F0}\u{1F1F7} 1\u{FE0F}\u{20E3} \u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466} \u{270C}\u{FE0F} ok',
  long: 'Meeting at 3 \u{1F552} with 김민 and 王, ok \u{1F44D}\u{1F3FD} see you \u{1F389} café naïve 日本語 done',
  hangul: '안녕하세요 반갑습니다 한국어로 씁니다',
  cjk: '日本語の文章と漢字仮名交じり文です',
});
// A secret holding two emoji, typed concealed (a test value on a disposable runner).
export const SECRET = 'Pw-\u{1F600}-\u{1F511}-9z';
export const FIELDS = Object.freeze(['input', 'password', 'editor', 'react', 'model']);

const units = text => Array.from({length: text.length}, (_, i) => text.charCodeAt(i).toString(16));
const fromUnits = list => (Array.isArray(list) ? String.fromCharCode(...list.map(h => parseInt(h, 16))) : null);
const stripNonBmp = text => [...text].filter(ch => ch.codePointAt(0) <= 0xFFFF).join('');

// A field's value against the text typed: exact, missing (only the scalars above U+FFFF absent), or other.
export function shapeOf(value, text) {
  if (value === null || value === undefined) return 'unread';
  if (value === text) return 'exact';
  if (value === stripNonBmp(text)) return 'missing';
  return 'other';
}

// The rows a lane runs in `cells`, in order: REPS of every field and text, the emoji text to EMOJI_REPS on the plain and
// password fields and SECRET_REPS secrets in a Chromium lane; TextEdit's one document.
export function planRows(lane, {reps = REPS} = {}) {
  const chromium = CHROMIUM_LANES.includes(lane);
  const fields = lane === 'textedit' ? ['document'] : FIELDS;
  const rows = [];
  for (let rep = 0; rep < reps; rep++) for (const field of fields) for (const text of Object.keys(TEXTS)) rows.push({lane, field, text, rep});
  if (chromium) {
    for (let rep = reps; rep < EMOJI_REPS; rep++) for (const field of ['input', 'password']) rows.push({lane, field, text: 'emoji', rep});
    for (let rep = 0; rep < SECRET_REPS; rep++) rows.push({lane, field: 'password', text: 'secret', rep, secret: true});
  }
  return rows;
}

// Whether the engine answered success with its read-back confirming the text (a success with no field read back, #587,
// is no confirmation).
export const confirmed = row => row.answer?.ok === true && row.answer?.meta?.typeReadback?.confirmed === true;

// What a row did wrong, judged by its lane: a Chromium row must be exact, confirmed by the engine's read-back, keyed
// (route 2′, never the paste route), and typed into a page without focus with the person's app in front throughout (a
// page with focus takes even the runs main posted); a secret row also with no pasteboard write and no count on its
// answer; a control row exact. Any success over text that is not exact is a wrong success, anywhere.
export function rowProblems(row) {
  const problems = [];
  if (row.problem) problems.push(`harness: ${row.problem}`);
  if (row.answer?.ok && row.shape !== 'exact') problems.push(`wrong success: ${row.shape}`);
  if (row.shape !== 'exact') problems.push(`not exact: ${row.shape}`);
  if (CHROMIUM_LANES.includes(row.lane)) {
    if (!row.answer?.ok) problems.push(`answered ${row.answer?.errorName ?? 'nothing'}`);
    else if (!confirmed(row)) problems.push('success not confirmed by the read-back');
    if (row.answer?.meta?.inputRoute !== KEYED_ROUTE) problems.push(`route ${JSON.stringify(row.answer?.meta?.inputRoute ?? null)}`);
    if (row.front !== 'person') problems.push(`the person's app was not in front after the call (${row.front ?? 'unread'})`);
    if (row.pageFocus !== false) problems.push(`the page ${row.pageFocus ? 'had focus while it took input' : 'reported no focus state'}`);
  }
  if (row.secret) {
    if (row.pasteboardWrites !== 0) problems.push(`pasteboard writes ${row.pasteboardWrites ?? 'unread'}`);
    if (row.answer?.meta && ('entered' in row.answer.meta || 'enteredRange' in row.answer.meta)) problems.push('a concealed answer carried a count');
  }
  return problems;
}

// The cells' verdict: every row without a problem, every lane run, each Chromium lane's emoji text exact and answered
// success EMOJI_REPS of EMOJI_REPS on the plain and password fields, and no lane's pasteboard written.
export function verdict(report) {
  const rows = report.rows ?? [];
  const failures = [];
  const reps = report.reps ?? REPS;
  if (!Number.isInteger(reps) || reps < REPS || reps > EMOJI_REPS) failures.push(`reps ${reps}: a qualification runs ${REPS} to ${EMOJI_REPS}`);
  for (const row of rows) {
    const problems = rowProblems(row);
    if (problems.length) failures.push(`${row.lane}/${row.field} ${row.text} rep ${row.rep}: ${problems.join('; ')}`);
  }
  for (const lane of [...CHROMIUM_LANES, ...CONTROL_LANES]) {
    const record = report.lanes?.[lane];
    if (!record) { failures.push(`${lane}: the lane did not run`); continue; }
    if (record.problem) failures.push(`${lane}: ${record.problem}`);
    const planned = planRows(lane, {reps}).length, ran = rows.filter(r => r.lane === lane).length;
    if (ran !== planned) failures.push(`${lane}: ${ran} of ${planned} rows ran`);
    if (CHROMIUM_LANES.includes(lane)) {
      if (record.pasteboardWrites !== 0) failures.push(`${lane}: the pasteboard was written ${record.pasteboardWrites ?? 'unread'} times`);
      for (const field of ['input', 'password']) {
        const emoji = rows.filter(r => r.lane === lane && r.field === field && r.text === 'emoji');
        const good = emoji.filter(r => r.shape === 'exact' && confirmed(r)).length;
        if (good < EMOJI_REPS || good !== emoji.length) failures.push(`${lane}/${field}: emoji text ${good} of ${emoji.length} exact and confirmed (${EMOJI_REPS} required)`);
      }
    }
  }
  return {pass: failures.length === 0, failures};
}

// The median of the finite numbers in `list`, null for none.
export const median = list => {
  const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null;
};

export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>nonbmp keys</title>
<style>body{font:16px -apple-system,sans-serif;margin:12px;background:#f6f6f6}label{display:block;margin:8px 0 2px}
input,#editor,#model{width:420px;font:16px -apple-system,sans-serif;box-sizing:border-box}#editor,#model{min-height:40px;background:#fff;border:1px solid #888;padding:4px}</style>
</head><body>
<label for="input">Plain input</label><input id="input" type="text" aria-label="Plain input" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
<label>Rich editor</label><div id="editor" contenteditable="true" role="textbox" aria-label="Rich editor" spellcheck="false"></div>
<label for="password">Password field</label><input id="password" type="password" aria-label="Password field" autocomplete="off">
<label>React input</label><div id="reactRoot"></div>
<label>Model editor</label><div id="model" contenteditable="true" role="textbox" aria-label="Model editor" spellcheck="false"></div>
<script src="/react.js"></script><script src="/react-dom.js"></script>
<script>
const app = new URLSearchParams(location.search).get('app') || '?';
const send = (path, body) => navigator.sendBeacon(path, JSON.stringify({app, ...body}));
const units = s => (s === null || s === undefined) ? null : Array.from({length: s.length}, (_, i) => s.charCodeAt(i).toString(16));
const modelEl = document.getElementById('model');
let model = '';
const renderModel = () => { modelEl.textContent = model; const r = document.createRange(); r.selectNodeContents(modelEl); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
modelEl.addEventListener('beforeinput', e => {
  if (!['insertText', 'insertReplacementText', 'insertFromPaste'].includes(e.inputType)) return;
  e.preventDefault();
  model += e.data ?? (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '') ?? '';
  renderModel();
});
let setReact = null;
if (window.React && window.ReactDOM) {
  const R = window.React;
  const Controlled = () => { const [v, setV] = R.useState(''); setReact = setV; return R.createElement('input', {id: 'react', 'aria-label': 'React input', value: v, onChange: e => setV(e.target.value), autoComplete: 'off', spellCheck: false}); };
  ReactDOM.flushSync(() => ReactDOM.createRoot(document.getElementById('reactRoot')).render(R.createElement(Controlled)));
}
const fields = {input: document.getElementById('input'), editor: document.getElementById('editor'), password: document.getElementById('password'),
  get react() { return document.getElementById('react'); }, model: modelEl};
// Whether the page had focus when any key or input event of the row reached it (reset per row).
let focusedInput = false;
const valueOf = el => !el ? null : el === modelEl ? model : el.isContentEditable ? el.textContent : el.value;
const name = el => el ? (el.id || el.tagName.toLowerCase()) : null;
for (const type of ['keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'textInput'])
  document.addEventListener(type, e => { const el = e.target; if (!el || !el.id) return; const focus = document.hasFocus(); if (focus) focusedInput = true;
    send('/event', {f: el.id, type, key: units(e.key ?? null), keyCode: e.keyCode ?? null, inputType: e.inputType ?? null, data: units(e.data ?? null), focus, at: Date.now()}); }, true);
const state = () => ({active: name(document.activeElement), hasFocus: document.hasFocus(), focusedInput, react: !!fields.react,
  values: Object.fromEntries(['input', 'editor', 'password', 'react', 'model'].map(k => [k, units(valueOf(fields[k]))]))});
const commands = new EventSource('/commands?app=' + encodeURIComponent(app));
commands.onmessage = m => {
  let c; try { c = JSON.parse(m.data); } catch { return; }
  if (c.op === 'reset') {
    for (const k of ['input', 'editor', 'password']) { const el = fields[k]; if (el.isContentEditable) el.textContent = ''; else el.value = ''; }
    model = ''; modelEl.textContent = '';
    if (setReact) ReactDOM.flushSync(() => setReact(''));
    focusedInput = false;
    const to = fields[c.focus];
    if (to) { to.focus(); if (to.isContentEditable) { const r = document.createRange(); r.selectNodeContents(to); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } }
  }
  send('/reply', {id: c.id, op: c.op, state: state(), at: Date.now()});
};
commands.onopen = () => send('/load', {at: Date.now(), ua: navigator.userAgent});
</script></body></html>
`;

// The loopback server: the page, its beacons and replies, and one command stream per app (the latest it opened).
async function pageServer() {
  const events = [], replies = new Map(), loads = {}, streams = {};
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      response.end(PAGE);
      return;
    }
    if (request.method === 'GET' && (url.pathname === '/react.js' || url.pathname === '/react-dom.js')) {
      const dir = process.env.NONBMP_REACT;
      const file = dir && join(dir, url.pathname === '/react.js' ? 'react/umd/react.production.min.js' : 'react-dom/umd/react-dom.production.min.js');
      response.writeHead(200, {'content-type': 'text/javascript'});
      response.end(file && fs.existsSync(file) ? fs.readFileSync(file) : '');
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
    if (request.method === 'POST' && ['/event', '/reply', '/load'].includes(url.pathname)) {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 65_536) body += chunk; });
      request.on('end', () => {
        try {
          const e = JSON.parse(body);
          if (url.pathname === '/event') events.push({...e, receivedAt: Date.now()});
          else if (url.pathname === '/reply') replies.set(e.id, e);
          else loads[e.app] = e;
        } catch {}
        response.writeHead(204);
        response.end();
      });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}/`;
  const control = async (app, op, args = {}) => {
    const to = (streams[app] ?? []).at(-1);
    if (!to) throw new Error(`no command stream from ${app}`);
    const id = randomBytes(6).toString('hex');
    to.write(`data: ${JSON.stringify({id, op, ...args})}\n\n`);
    return waitFor(() => replies.get(id), `${app} did not answer ${op}`, 8_000);
  };
  return {url: base, events, loads, control,
    close: () => new Promise(resolve => { for (const list of Object.values(streams)) for (const r of list) r.end(); server.close(resolve); server.closeAllConnections(); })};
}

// An engine answer with what the report keeps of its meta.
async function answerOf(fn) {
  const keep = meta => {
    if (!meta) return null;
    const out = {};
    for (const k of ['inputRoute', 'entered', 'enteredRange', 'beforeInput', 'focusSettle', 'typeReadback', 'concealedRefusal', 'keyTargetCutOff', 'interruption']) {
      if (meta[k] !== undefined) out[k] = meta[k];
    }
    return out;
  };
  try {
    const {result} = await fn();
    return {ok: true, meta: keep(result?.meta), note: typeof result?.note === 'string' ? result.note.slice(0, 120) : null};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 400), meta: keep(error?.meta)};
  }
}

// The general pasteboard's change count on this runner (no contents read), null when unread.
function pasteboardCount() {
  try {
    const out = execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', 'ObjC.import("AppKit"); $.NSPasteboard.generalPasteboard.changeCount'],
      {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15_000}).trim();
    return /^\d+$/.test(out) ? Number(out) : null;
  } catch { return null; }
}
const writesBetween = (before, after) => (Number.isInteger(before) && Number.isInteger(after) ? after - before : null);

const compactEvent = e => {
  const key = e.key ? fromUnits(e.key) : null;
  const what = e.type.startsWith('key') ? `${e.keyCode}:${key && key.length <= 4 ? units(key).join('.') : key}` : (e.inputType ?? '');
  return `${e.type} ${what}${e.data ? ` [${e.data.join('.')}]` : ''}`;
};

// The stage both phases share: the page server, Chrome for Testing placed, the Electron fixture built (cached for the
// run, so each phase builds it once), the person's TextEdit in front with an empty document, and the engine's client.
async function setStage(home, report) {
  report.versions = {macOS: execFileSync('/usr/bin/sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim(),
    safari: execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', `${SAFARI_APP}/Contents/Info.plist`], {encoding: 'utf8'}).trim(),
    inputSource: (() => { try { return execFileSync('/usr/bin/defaults', ['read', 'com.apple.HIToolbox', 'AppleCurrentKeyboardLayoutInputSourceID'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim(); } catch { return 'unread'; } })()};
  const engine = engineFor(home);
  report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
  const server = await pageServer();
  try {
    typingAidsOff();
    const cache = name => join(process.env.RUNNER_TEMP ?? home, name);  // shared by the phases, whose homes differ
    const placed = await placeChromeForTesting({cacheRoot: cache('nonbmp-cft-cache')});
    report.versions.chromeForTesting = placed.version;
    const built = buildElectronFixture({cacheRoot: cache('nonbmp-electron-cache')});
    report.versions.electron = built.electronVersion;
    return {engine, client: engine.client, server, chromePath: placed.appPath, electronPath: built.appPath};
  } catch (error) {
    // The listener would keep the process alive past its failure, and the gate's next phase waiting on it.
    try { engine.client.close(); } catch {}
    await server.close();
    throw error;
  }
}

const activate = path => execFileSync('/usr/bin/open', ['-a', path], {stdio: 'ignore', timeout: 15_000});

// The person's TextEdit, its document in front: one file for the run, so a later phase finds the same window. -> {pid,
// front()}.
async function personsTextEdit(home) {
  const document = join(process.env.RUNNER_TEMP ?? home, 'nonbmp-person.txt');
  if (!fs.existsSync(document)) fs.writeFileSync(document, '');
  execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
  const pid = await waitFor(() => { const front = frontmostProcess(); return front?.bundleId === TEXTEDIT_BUNDLE_ID && front.pid; }, 'TextEdit did not come to the front');
  await sleep(1_500);
  const front = async () => {
    if (frontmostProcess()?.pid === pid) return;
    activate(TEXTEDIT_APP);
    await waitFor(() => frontmostProcess()?.pid === pid, 'TextEdit did not come back to the front', 10_000);
    await sleep(400);
  };
  return {pid, front};
}

// One web lane's app launched in the background on the page, brought to the front once (its window made key, as a
// person's would have been), then put behind TextEdit, and its accessibility warmed by one observation.
// -> {label, path, pid, bundleId, web: true}.
async function launchLane(label, s, scratch, person) {
  const url = `${s.server.url}?app=${label}`;
  let bundleId, path, launch;
  if (label === 'chrome') {
    bundleId = CHROME_FOR_TESTING_BUNDLE_ID; path = s.chromePath;
    launch = () => {
      const dir = join(scratch, 'profile-chrome');
      fs.mkdirSync(join(dir, 'Default'), {recursive: true, mode: 0o700});
      fs.writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify(chromePreferences()), {mode: 0o600});
      const args = chromeArgs({userDataDir: dir, url, placement: CHROME_FRAME});
      args.splice(-1, 0, ...CHROME_KEEP_RUNNING);
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', path, '--args', ...args], {stdio: 'ignore', timeout: 30_000});
    };
  } else if (label === 'electron' || label === 'electron-maws') {
    bundleId = FIXTURE_BUNDLE_ID; path = s.electronPath;
    launch = () => {
      const dir = join(scratch, `profile-${label}`);
      fs.mkdirSync(dir, {recursive: true, mode: 0o700});
      const b = ELECTRON_BOUNDS;
      execFileSync('/usr/bin/open', ['-n', '-g', '-a', path, '--args', `--cua-fixture-user-data=${dir}`, `--cua-fixture-bounds=${b.x},${b.y},${b.width},${b.height}`,
        `--cua-fixture-url=${url}`, FOCUS_SWITCH, ...(label === 'electron-maws' ? ['--cua-fixture-maws'] : [])], {stdio: 'ignore', timeout: 30_000});
    };
  } else if (label === 'safari') {
    // The engine binds an app by its bundle's real path: /Applications/Safari.app is a link into the cryptex.
    bundleId = SAFARI_BUNDLE_ID; path = fs.realpathSync(SAFARI_APP);
    launch = () => execFileSync('/usr/bin/open', ['-g', '-a', SAFARI_APP, url], {stdio: 'ignore', timeout: 30_000});
  } else throw new Error(`no lane ${label}`);
  const before = new Set(runningApps(bundleId).map(a => a.pid));
  delete s.server.loads[label];
  launch();
  await waitFor(() => s.server.loads[label], `the page did not load in ${label}`, 180_000);
  const pid = await waitFor(() => runningApps(bundleId).map(a => a.pid).find(p => !before.has(p)) ?? runningApps(bundleId)[0]?.pid, `${label} did not register`);
  activate(path);
  await waitFor(() => frontmostProcess()?.pid === pid, `${label} did not come to the front once`, 15_000);
  await sleep(1_000);
  await person.front();
  const lane = {label, path, pid, bundleId, web: true};
  const warm = await answerOf(() => s.client.execute('get_app_state', {app: path, includeScreenshot: false}));
  lane.warm = warm.ok ? 'ok' : `${warm.errorName}: ${warm.message}`;
  await sleep(1_000);
  return lane;
}

// The lane's app quit (the harness's own process on a disposable runner), so the next lane's app is the only one.
async function quitLane(lane) {
  try { process.kill(lane.pid, 'SIGTERM'); } catch {}
  if (!await until(() => !runningApps(lane.bundleId).some(a => a.pid === lane.pid), 20_000)) {
    try { process.kill(lane.pid, 'SIGKILL'); } catch {}
    await until(() => !runningApps(lane.bundleId).some(a => a.pid === lane.pid), 10_000);
  }
  await sleep(500);
}

// One type_text row: the field reset and focused (the page's, or TextEdit's document cleared), the text typed with the
// person's TextEdit in front, the field read back, the page's events kept.
async function typeRow(s, lane, person, row, {concealed = false} = {}) {
  const text = row.secret ? SECRET : TEXTS[row.text];
  try {
    if (lane.web) {
      const reset = await s.server.control(lane.label, 'reset', {focus: row.field});
      row.before = {active: reset.state.active, hasFocus: reset.state.hasFocus};
    } else {
      const {node, lineage} = await textArea(s.client);
      if (!node) throw new Error('TextEdit shows no AXTextArea');
      const cleared = await answerOf(() => s.client.execute('set_value', {app: TEXTEDIT_APP, element: node.token, value: ''}, {lineage}));
      if (!cleared.ok) row.resetProblem = cleared.errorName;
    }
    await person.front();
    await sleep(200);
    const from = s.server.events.length;
    const pasteboardBefore = row.secret ? pasteboardCount() : null;
    const started = Date.now();
    row.answer = await answerOf(() => s.client.execute('type_text', {app: lane.path, text, ...(concealed ? {concealed: true} : {})}));
    row.wallMs = Date.now() - started;
    if (row.secret) row.pasteboardWrites = writesBetween(pasteboardBefore, pasteboardCount());
    row.front = frontmostProcess()?.pid === person.pid ? 'person' : 'other';
    await sleep(350);
    let value;
    if (lane.web) {
      const read = await s.server.control(lane.label, 'state');
      value = fromUnits(read.state.values[row.field]);
      row.pageFocus = read.state.focusedInput === true || read.state.hasFocus === true;
      row.events = s.server.events.slice(from).filter(e => e.app === lane.label).slice(0, 60).map(compactEvent);
    } else {
      value = (await textArea(s.client)).node?.value ?? null;
    }
    row.value = typeof value === 'string' ? units(value) : null;
    row.shape = shapeOf(value, text);
  } catch (error) {
    row.problem = String(error.message).slice(0, 300);
    row.shape ??= 'unread';
    row.answer ??= {ok: false, errorName: 'harness'};
  }
  return row;
}

async function textArea(client) {
  const {result} = await client.execute('get_app_state', {app: TEXTEDIT_APP, includeScreenshot: false});
  return {node: (result?.nodes ?? []).find(n => n.role === 'AXTextArea'), lineage: result?.lineage};
}

export const LANES = Object.freeze([...CHROMIUM_LANES, 'safari', 'textedit']);
// The timing's lanes: Safari is launched once a run (its relaunch could restore the first phase's window).
export const TIMING_LANES = Object.freeze(['chrome', 'electron', 'textedit']);

// Runs `each(lane)` for every lane of `labels`, one app at a time, the pasteboard's change count read around its rows.
async function eachLane(s, scratch, person, report, labels, each) {
  report.lanes = {};
  for (const label of labels) {
    const record = report.lanes[label] = {};
    let lane = null, before = null;
    try {
      lane = label === 'textedit' ? {label, path: TEXTEDIT_APP, pid: person.pid, bundleId: TEXTEDIT_BUNDLE_ID, web: false} : await launchLane(label, s, scratch, person);
      record.warm = lane.warm ?? null;
      before = pasteboardCount();
      // One unjudged row first, as a person's first text after the app came up (the spike's first Electron row after a
      // lane switch read a stale field).
      record.warmUp = (await typeRow(s, lane, person, {lane: label, field: lane.web ? 'input' : 'document', text: 'ascii', rep: -1})).shape;
      await each(lane);
    } catch (error) {
      record.problem = String(error.message).slice(0, 300);
    } finally {
      record.pasteboardWrites = writesBetween(before, pasteboardCount());
      if (lane?.web) await quitLane(lane);
    }
  }
}

const log = row => process.stdout.write(`${JSON.stringify({lane: row.lane, field: row.field, text: row.text, rep: row.rep, shape: row.shape, ok: row.answer?.ok,
  error: row.answer?.errorName ?? null, route: row.answer?.meta?.inputRoute ?? null, wallMs: row.wallMs, pb: row.pasteboardWrites ?? null, problem: row.problem ?? null})}\n`);

async function cells(s, scratch, person, report, reps) {
  report.reps = reps;
  report.rows = [];
  await eachLane(s, scratch, person, report, LANES, async lane => {
    for (const planned of planRows(lane.label, {reps})) {
      const row = await typeRow(s, lane, person, {...planned}, {concealed: planned.secret === true});
      report.rows.push(row);
      log(row);
    }
  });
}

async function timing(s, scratch, person, report) {
  report.samples = [];
  await eachLane(s, scratch, person, report, TIMING_LANES, async lane => {
    for (let n = 0; n < TIMING_SAMPLES; n++) {
      const row = await typeRow(s, lane, person, {lane: lane.label, field: lane.web ? 'input' : 'document', text: 'ascii', rep: n});
      report.samples.push({lane: row.lane, n, wallMs: row.wallMs, shape: row.shape, ok: row.answer?.ok ?? false, route: row.answer?.meta?.inputRoute ?? null});
      log(row);
    }
  });
  report.medians = Object.fromEntries(TIMING_LANES.map(lane => [lane, median(report.samples.filter(r => r.lane === lane && r.shape === 'exact').map(r => r.wallMs))]));
}

const cell = v => (v === null || v === undefined ? '-' : String(v));

export function render(report) {
  const lines = [`# nonbmp-keys (#420): ${report.result}`, ''];
  for (const [k, v] of Object.entries(report.versions ?? {})) lines.push(`- ${k}: ${v}`);
  if (report.engine) lines.push(`- engine: ${report.engine.engineVersion} build ${String(report.engine.build).slice(0, 12)}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const [lane, r] of Object.entries(report.lanes ?? {})) {
    lines.push(`- ${lane}: warm ${cell(r.warm)}, warm-up row ${cell(r.warmUp)}, pasteboard writes ${cell(r.pasteboardWrites)}${r.problem ? `, problem ${r.problem}` : ''}`);
  }
  const rows = report.rows ?? [];
  if (rows.length) {
    const lanes = [...new Set(rows.map(r => r.lane))];
    const fieldsOf = lane => [...new Set(rows.filter(r => r.lane === lane).map(r => r.field))];
    const tally = rs => {
      const exact = rs.filter(r => r.shape === 'exact').length, ok = rs.filter(r => r.answer?.ok).length;
      const others = {};
      for (const r of rs) if (r.shape !== 'exact') others[r.shape] = (others[r.shape] ?? 0) + 1;
      return `${exact}/${rs.length} ok ${ok}${Object.keys(others).length ? ` (${Object.entries(others).map(([k, n]) => `${k} ${n}`).join(', ')})` : ''}`;
    };
    lines.push('', '## Per app and field: exact/rows, answered success (every text)', '', '| app | field | rows |', '|---|---|---|');
    for (const lane of lanes) for (const field of fieldsOf(lane)) lines.push(`| ${lane} | ${field} | ${tally(rows.filter(r => r.lane === lane && r.field === field))} |`);
    const texts = [...Object.keys(TEXTS), 'secret'];
    lines.push('', '## Per app and text: exact/rows, answered success (every field)', '', `| app | ${texts.join(' | ')} |`, `|---|${texts.map(() => '---').join('|')}|`);
    for (const lane of lanes) lines.push(`| ${lane} | ${texts.map(t => { const rs = rows.filter(r => r.lane === lane && r.text === t); return rs.length ? tally(rs) : '-'; }).join(' | ')} |`);
    lines.push('', '## The secret rows (concealed, password field)', '');
    for (const lane of lanes) {
      const rs = rows.filter(r => r.lane === lane && r.secret);
      if (rs.length) lines.push(`- ${lane}: ${tally(rs)}, keyed ${rs.filter(r => r.answer?.meta?.inputRoute === KEYED_ROUTE).length}, pasteboard writes ${rs.map(r => cell(r.pasteboardWrites)).join(' ')}`);
    }
    lines.push('', '## type_text wall time, ms (median of the rows)', '', `| app | ${Object.keys(TEXTS).join(' | ')} |`, `|---|${Object.keys(TEXTS).map(() => '---').join('|')}|`);
    for (const lane of lanes) lines.push(`| ${lane} | ${Object.keys(TEXTS).map(t => cell(median(rows.filter(r => r.lane === lane && r.text === t).map(r => r.wallMs)))).join(' | ')} |`);
    const bad = rows.filter(r => rowProblems(r).length);
    lines.push('', `## Rows with a problem (${bad.length})`);
    for (const r of bad.slice(0, 80)) {
      lines.push(`- ${r.lane}/${r.field} ${r.text} rep ${r.rep}: ${rowProblems(r).join('; ')}; value [${(r.value ?? []).join(' ')}]`
        + `${r.answer?.ok ? '' : ` ${JSON.stringify({reason: r.answer?.meta?.typeReadback?.reason ?? null, msg: (r.answer?.message ?? '').slice(0, 160)})}`}`);
      if (r.events?.length) lines.push(`  - ${r.events.slice(0, 40).join(' ; ')}`);
    }
    lines.push('', '## Events of the emoji and chat texts, rep 0, plain input');
    for (const r of rows.filter(x => x.rep === 0 && x.field === 'input' && ['emoji', 'chat'].includes(x.text))) lines.push(`- ${r.lane} ${r.text}: ${(r.events ?? []).slice(0, 48).join(' ; ')}`);
  }
  if (report.medians) {
    lines.push('', `## Timing (${report.label}): ascii text, ${TIMING_SAMPLES} samples per app, median ms`, '');
    for (const [lane, m] of Object.entries(report.medians)) lines.push(`- ${lane}: ${cell(m)} (exact ${(report.samples ?? []).filter(r => r.lane === lane && r.shape === 'exact').length})`);
  }
  if (report.timing) {
    lines.push('', `## #192: the ascii text's median type_text wall time, ms, on the same runner (turns of ${TIMING_SAMPLES} samples per app, in this order)`, '',
      `| app | ${TIMING_TURNS.join(' | ')} | main pooled | branch pooled | branch − main |`, `|---|${TIMING_TURNS.map(() => '---').join('|')}|---|---|---|`);
    for (const lane of TIMING_LANES) {
      const m = report.timing.pooled?.main?.[lane], b = report.timing.pooled?.branch?.[lane];
      lines.push(`| ${lane} | ${TIMING_TURNS.map(t => cell(report.timing.turns?.[t]?.[lane])).join(' | ')} | ${cell(m)} | ${cell(b)} | ${Number.isFinite(m) && Number.isFinite(b) ? b - m : '-'} |`);
    }
  }
  if (report.failures?.length) {
    lines.push('', `## Verdict failures (${report.failures.length})`);
    for (const f of report.failures.slice(0, 80)) lines.push(`- ${f}`);
  }
  return `${lines.join('\n')}\n`;
}

async function phase(mode, values) {
  assertGithubHosted(process.env, process.platform, 'the nonbmp-keys gate');
  const {scratch, home, report, finish} = stage({name: `nonbmp-keys-${mode}${values.label ? `-${values.label}` : ''}`, issue: 420, out: values.out});
  report.label = values.label ?? null;
  let s = null;
  try {
    s = await setStage(home, report);
    const person = await personsTextEdit(home);
    const t0 = Date.now();
    if (mode === 'cells') await cells(s, scratch, person, report, values.reps ? Number(values.reps) : REPS);
    else await timing(s, scratch, person, report);
    report.elapsedMs = Date.now() - t0;
    if (mode === 'cells') {
      const judged = verdict(report);
      report.failures = judged.failures;
      return finish(judged.pass ? 0 : 1, render);
    }
    return finish(0, render);
  } catch (error) {
    report.problem = String(error.message).slice(0, 600);
    return finish(2, render);
  } finally {
    try { s?.engine.client.close(); } catch {}
    stopEngine();
    try { await s?.server.close(); } catch {}
  }
}

// The cells' report and both timings, judged: the cells' verdict decides; the timing is reported, never gated (#192's
// comparison is the reader's, against the run-to-run noise the spike measured).
function judge(out) {
  const read = dir => { try { return JSON.parse(fs.readFileSync(join(out, dir, 'report.json'), 'utf8')); } catch { return null; } };
  const cellsReport = read('cells');
  const turns = Object.fromEntries(TIMING_TURNS.map(t => [t, read(`timing-${t}`)]));
  const pooled = engine => Object.fromEntries(TIMING_LANES.map(lane => [lane, median(TIMING_TURNS.filter(t => t.startsWith(`${engine}-`))
    .flatMap(t => (turns[t]?.samples ?? []).filter(r => r.lane === lane && r.shape === 'exact').map(r => r.wallMs)))]));
  const report = {cell: 'nonbmp-keys', issue: 420, versions: cellsReport?.versions, engine: cellsReport?.engine, lanes: cellsReport?.lanes, reps: cellsReport?.reps,
    rows: cellsReport?.rows ?? [], timing: {turns: Object.fromEntries(TIMING_TURNS.map(t => [t, turns[t]?.medians ?? null])), pooled: {main: pooled('main'), branch: pooled('branch')}},
    mainEngine: turns['main-1']?.engine ?? null, problem: cellsReport ? cellsReport.problem ?? null : 'the cells did not report'};
  const judged = cellsReport ? verdict(cellsReport) : {pass: false, failures: ['the cells did not report']};
  report.failures = judged.failures;
  report.result = judged.pass && !report.problem ? 'PASS' : 'FAIL';
  fs.writeFileSync(join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  const text = render(report);
  fs.writeFileSync(join(out, 'report.md'), text);
  process.stdout.write(text);
  return report.result === 'PASS' ? 0 : 1;
}

export async function main(argv = process.argv.slice(2)) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {out: {type: 'string'}, label: {type: 'string'}, reps: {type: 'string'}}});
  const mode = positionals[0];
  if (!['cells', 'timing', 'judge'].includes(mode) || !values.out || (mode === 'timing' && !values.label)) {
    console.error('usage: nonbmp-keys-hosted.mjs cells|timing|judge --out <dir> [--label main|branch] [--reps <n>]');
    return 2;
  }
  if (mode === 'judge') return judge(values.out);
  return phase(mode, values);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
