#!/usr/bin/env node
// Spike #357 (hosted runners only; never product code): does an observation taken right after an action show a field
// value the document no longer holds? One app per run (Safari, Chrome for Testing, Firefox, or TextEdit as a native
// control), behind a cover or in front. Every trial: the fields reset by the page (TextEdit: by AX), the app put behind
// or in front, an observation (as a model takes before acting), the action, the measured observation at once (its
// `spike357Reuse` arm: main, off or reread), then a reference observation once the page has held still for a second.
// The page logs every change of its texts with Date.now(); the engine's spike timings say when each tree read and
// capture happened; ./pix.swift compares the measured screenshot's field region with the reference's.
//
//   node scripts/spike-357/measure.mjs --app safari|cft|firefox|textedit --placements behind,front --reps 20 \
//     --arms main,off,reread --budget 75 --out <dir> --engine <cua-engine> --side <side> --pix <pix> --axwatch <axwatch>
//
// Writes <dir>/rows.jsonl (one row per trial), <dir>/meta.json, flagged screenshots and crops under <dir>/shots/.
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createConnection} from 'node:net';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {parseArgs} from 'node:util';
import {page, FIELDS, SEED, COUNTER_PREFIX} from './page.mjs';
import {FixtureTransport, FixtureError} from './transport.mjs';
import {placeChromeForTesting} from '../native-matrix/fixtures/chrome-for-testing.mjs';

if (process.env.RUNNER_ENVIRONMENT !== 'github-hosted' || process.platform !== 'darwin') throw new Error('spike 357 runs only on a GitHub-hosted macOS runner');
const {values: opt} = parseArgs({options: {app: {type: 'string'}, placements: {type: 'string', default: 'behind,front'}, reps: {type: 'string', default: '20'},
  arms: {type: 'string', default: 'main,off,reread'}, budget: {type: 'string', default: '75'}, out: {type: 'string'}, engine: {type: 'string'},
  side: {type: 'string'}, pix: {type: 'string'}, axwatch: {type: 'string'}, cells: {type: 'string'}}});
const APP = opt.app, NATIVE = APP === 'textedit', REPS = Number(opt.reps), BUDGET_MS = Number(opt.budget) * 60_000;
const PLACEMENTS = opt.placements.split(','), ARMS = opt.arms.split(',');
if (!['safari', 'cft', 'firefox', 'textedit'].includes(APP) || !PLACEMENTS.every(p => ['behind', 'front'].includes(p)) || !ARMS.every(a => ['main', 'off', 'reread', 'watch'].includes(a)) || !(REPS > 0)) throw new Error('bad arguments');
const OUT = opt.out, SHOTS = join(OUT, 'shots'), TMP = join(process.env.RUNNER_TEMP, 'spike357-shots');
for (const d of [OUT, SHOTS, TMP]) fs.mkdirSync(d, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));
const sh = (c, a) => spawnSync(c, a, {encoding: 'utf8', timeout: 20_000});
const started = Date.now();
const SHORT = ' quiet river stone';
const LONG = ' every small word here goes into the field in order while the page keeps its place and waits for more';
const WIN = {x: 0, y: 40, w: 800, h: 700}, COVER = {x: 830, y: 40, w: 190, h: 220};
const DIAG = NATIVE ? {roles: ['AXTextArea'], prefixes: []} : {roles: ['AXTextField', 'AXTextArea'], prefixes: [COUNTER_PREFIX]};

// The engine: the run's release build, started bare on its own socket (as #354's and #414's kits do).
class Wire {
  static connect(path) { return new Promise((ok, no) => { const s = createConnection(path); s.once('connect', () => ok(new Wire(s))); s.once('error', no); }); }
  constructor(s) {
    this.s = s; this.buf = Buffer.alloc(0); this.pending = new Map(); this.id = 0;
    s.on('data', d => { this.buf = Buffer.concat([this.buf, d]); while (this.buf.length >= 4) { const n = this.buf.readUInt32LE(); if (this.buf.length < 4 + n) break; const r = JSON.parse(this.buf.subarray(4, 4 + n)); this.buf = this.buf.subarray(4 + n); this.pending.get(r.id)?.(r); this.pending.delete(r.id); } });
    s.on('error', () => {});
  }
  call(method, params) {
    const id = ++this.id, b = Buffer.from(JSON.stringify({jsonrpc: '2.0', id, method, params})), h = Buffer.alloc(4); h.writeUInt32LE(b.length);
    return new Promise((ok, no) => { const t = setTimeout(() => { this.pending.delete(id); no(new Error('RPC timeout ' + method)); }, 60_000); this.pending.set(id, r => { clearTimeout(t); ok(r); }); this.s.write(Buffer.concat([h, b])); });
  }
  execute(method, args, lineage) { return this.call('execute', {method, args, deadlineUnixMilliseconds: Date.now() + 55_000, ...(lineage ? {lineage} : {})}); }
}
const socket = join(process.env.RUNNER_TEMP, 's357.sock');
fs.rmSync(socket, {force: true});
const engineLog = fs.createWriteStream(join(OUT, 'engine-stderr.txt'));
const engine = spawn(opt.engine, [], {env: {...process.env, CUA_ENGINE_SOCKET: socket}, stdio: ['ignore', 'ignore', 'pipe']});
engine.stderr.pipe(engineLog);
let wire;
async function connect() {
  for (let i = 0; i < 200; i++) {
    try { const w = await Wire.connect(socket); const r = await w.call('ping', {clientApiVersion: 'cua-engine-1', desktop: 'shared'}); if (r.error) throw new Error(JSON.stringify(r.error)); return {w, ping: r.result}; } catch { await sleep(50); }
  }
  throw new Error('engine unavailable');
}

// Line-protocol helpers: the side tool and the pixel tool.
function lineTool(path, args = []) {
  const child = spawn(path, args, {stdio: ['pipe', 'pipe', 'inherit']}), waiters = [];
  createInterface({input: child.stdout}).on('line', l => { let r; try { r = JSON.parse(l); } catch { r = {error: l}; } waiters.shift()?.(r); });
  return {ask: q => new Promise(ok => { waiters.push(ok); child.stdin.write(JSON.stringify(q) + '\n'); }), kill: () => child.kill('SIGTERM')};
}
const side = lineTool(opt.side), pix = lineTool(opt.pix);
// Foreground by activation, retried, then by System Events (a Firefox launched from its binary has refused the first
// activation on the hosted runner: run 49847338138's firefox-front).
async function front(pid, activate = true) {
  let r;
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await side.ask({op: 'front', pid, activate});
    if (r.ok) return r;
    if (attempt === 1) osa(`tell application "System Events" to set frontmost of (first process whose unix id is ${pid}) to true`);
  }
  throw new Error('foreground ' + JSON.stringify(r));
}

// The AX timeline of the app (./axwatch.swift).
const axlog = [];
let axwatch;
function startAxwatch(pid) {
  axwatch = spawn(opt.axwatch, [String(pid)], {stdio: ['ignore', 'pipe', 'inherit']});
  createInterface({input: axwatch.stdout}).on('line', l => { try { const r = JSON.parse(l); if (!r.ready) axlog.push(r); else fs.writeFileSync(join(OUT, 'axwatch-ready.json'), l); } catch {} });
}

// The page's server and its visible-document-bound channel (#354's transport).
const transport = new FixtureTransport({onEvent: e => fs.appendFileSync(join(OUT, 'transport.jsonl'), JSON.stringify(e) + '\n')});
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const u = new globalThis.URL(req.url, 'http://fixture');
  if (u.pathname === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(page()); return; }
  res.setHeader('Content-Type', 'application/json');
  if (u.pathname === '/cmd') { transport.poll({pageId: u.searchParams.get('pageId'), timeOrigin: Number(u.searchParams.get('timeOrigin'))}, res); return; }
  if (u.pathname === '/answer') { let b = ''; for await (const c of req) b += c; try { const a = JSON.parse(b); res.statusCode = (a.op === 'ready' ? transport.register(a) : transport.accept(a)) ? 200 : 409; } catch { res.statusCode = 400; } res.end('{}'); return; }
  res.statusCode = 404; res.end('{}');
});
async function until(fn, ms = 10_000) { const deadline = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() >= deadline) throw new Error('condition timeout'); await sleep(5); } }
async function command(q) {
  const n = transport.send(q);
  let done = false;
  try { const r = await until(() => transport.getAnswers(n)[0]); if (r.error) throw new FixtureError('fixture ' + JSON.stringify(r)); done = true; return r; }
  catch (e) { throw e.fixtureFailure ? e : new FixtureError('fixture ' + q.op + ': ' + String(e)); }
  finally { transport.cancel(n, done ? 'completed' : 'command-failed'); }
}

// Browsers (#316's launchers, Chrome for Testing the repo's pinned build).
const osa = s => sh('osascript', ['-e', s]);
const placePid = (pid, {x, y, w, h}) => osa(`tell application "System Events"\ntell (first process whose unix id is ${pid})\nset position of window 1 to {${x}, ${y}}\nset size of window 1 to {${w}, ${h}}\nend tell\nend tell`).status;
function firefoxProfile(dir) {
  fs.mkdirSync(dir, {recursive: true});
  const prefs = {'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'browser.startup.homepage_override.mstone': 'ignore',
    'startup.homepage_welcome_url': '', 'browser.startup.firstrunSkipsHomepage': true, 'datareporting.policy.dataSubmissionEnabled': false,
    'toolkit.telemetry.reportingpolicy.firstRun': false, 'app.update.disabledForTesting': true, 'app.update.auto': false, 'browser.sessionstore.resume_from_crash': false,
    'browser.tabs.warnOnClose': false, 'browser.warnOnQuit': false, 'browser.translations.automaticallyPopup': false, 'browser.translations.enable': false,
    'browser.newtabpage.enabled': false, 'browser.discovery.enabled': false, 'browser.uitour.enabled': false, 'toolkit.startup.max_resumed_crashes': -1,
    'browser.toolbars.bookmarks.visibility': 'never', 'browser.startup.upgradeDialog.enabled': false, 'browser.startup.page': 0, 'browser.startup.homepage': 'about:blank',
    'trailhead.firstrun.didSeeAboutWelcome': true, 'browser.rights.3.shown': true, 'browser.preonboarding.enabled': false, 'termsofuse.bypassNotification': true,
    'termsofuse.acceptedVersion': 999, 'termsofuse.acceptedDate': String(Date.now()), 'datareporting.policy.dataSubmissionPolicyBypassNotification': true,
    'datareporting.policy.dataSubmissionPolicyAcceptedVersion': 999, 'datareporting.policy.dataSubmissionPolicyNotifiedTime': String(Date.now()),
    'browser.ml.chat.enabled': false, 'sidebar.revamp': false, 'browser.tabs.firefox-view': false, 'layout.spellcheckDefault': 0};
  fs.writeFileSync(join(dir, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n') + '\n');
}
async function launchBrowser(url) {
  const profile = join(process.env.RUNNER_TEMP, 'spike357-profile');
  if (APP === 'safari') {
    sh('open', ['-a', 'Safari', url]);
    let pid = null;
    for (let i = 0; i < 80 && !pid; i++) { await sleep(250); pid = Number(sh('pgrep', ['-x', 'Safari']).stdout.trim().split('\n')[0]) || null; }
    if (!pid) throw new Error('Safari did not start');
    return {pid, version: 'Safari ' + sh('defaults', ['read', '/Applications/Safari.app/Contents/Info', 'CFBundleShortVersionString']).stdout.trim()};
  }
  if (APP === 'firefox') {
    firefoxProfile(profile);
    const bin = '/Applications/Firefox.app/Contents/MacOS/firefox';
    const child = spawn(bin, ['-profile', profile, '-no-remote', '-new-instance', url], {stdio: 'ignore'});
    return {pid: child.pid, version: sh(bin, ['--version']).stdout.trim()};
  }
  const placed = await placeChromeForTesting();
  const bin = join(placed.appPath, 'Contents/MacOS/Google Chrome for Testing');
  fs.mkdirSync(join(profile, 'Default'), {recursive: true});
  fs.writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({translate: {enabled: false}, intl: {accept_languages: 'en-US,en'}}));
  const child = spawn(bin, [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--password-store=basic',
    '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--disable-search-engine-choice-screen',
    '--disable-features=MediaRouter,DialMediaRouteProvider,Translate,TranslateUI,OptimizationHints,AimEnabled', '--lang=en-US',
    `--window-position=${WIN.x},${WIN.y}`, `--window-size=${WIN.w},${WIN.h}`, '--new-window', url], {stdio: 'ignore'});
  return {pid: child.pid, version: sh(bin, ['--version']).stdout.trim()};
}

// Observations and actions.
const keep = n => ({role: n.role, description: n.description ?? null, title: n.title ?? null, value: n.value ?? null, valueMarkdown: n.valueMarkdown ?? null, frame: n.frame ?? null, token: n.token, focused: n.flags?.focused ?? null});
// The value a model reads for a node: a text area's Markdown rendering when the engine fetched one (render.mjs `element`).
// Markdown's code and emphasis marks are stripped, so the text compares with the document's.
const modelValue = n => (n ? (n.role === 'AXTextArea' && typeof n.valueMarkdown === 'string' ? n.valueMarkdown.replace(/[`*_]/g, '') : n.value) : undefined);
function targetNodes(nodes, cell) {
  if (cell.field === 'out') return nodes.filter(n => n.role === 'AXStaticText' && typeof n.value === 'string' && n.value.startsWith(COUNTER_PREFIX));
  if (NATIVE) return nodes.filter(n => n.role === 'AXTextArea');
  const label = FIELDS[cell.field];
  return nodes.filter(n => (n.description === label || n.title === label) && ['AXTextField', 'AXTextArea'].includes(n.role));
}
let pid, coverPid, shotSerial = 0;
async function rpc(method, args, lineage) {
  const tCall = Date.now(), raw = await wire.execute(method, {pid, ...args}, lineage), tRet = Date.now();
  return {tCall, tRet, raw, result: raw.result, error: raw.error ?? null};
}
async function observe(cell, extra = {}) {
  const dir = join(TMP, String(++shotSerial));
  fs.mkdirSync(dir, {recursive: true});
  const r = await rpc('get_app_state', {includeScreenshot: true, outputDirectory: dir, spike357Diag: DIAG, ...extra});
  const nodes = r.result?.nodes ?? [];
  const targets = targetNodes(nodes, cell).map(keep);
  const shotUrl = r.result?.screenshot?.url;
  return {tCall: r.tCall, tRet: r.tRet, error: r.error, lineage: r.result?.lineage, revision: r.result?.revision, window: r.result?.window?.frame ?? null,
    screenshot: r.result?.screenshot ? {...r.result.screenshot, path: shotUrl ? fileURLToPath(shotUrl) : null} : null, timings: r.result?.timings ?? null,
    spike357: r.result?.spike357 ?? null, settle: r.result?.settle ?? null, nodeCount: nodes.length, targets, focusedToken: r.result?.focused ?? null,
    button: nodes.find(n => n.role === 'AXButton' && (n.title === 'Change text' || n.description === 'Change text' || n.value === 'Change text'))?.token ?? null};
}
function actionArgs(cell, pre) {
  if (cell.action === 'type-short') return ['type_text', {text: SHORT}];
  if (cell.action === 'type-long') return ['type_text', {text: LONG}];
  if (cell.action === 'key-backspace') return ['press_key', {key: 'BackSpace'}];
  if (cell.action === 'key-cmd-backspace') return ['press_key', {key: 'cmd+BackSpace'}];
  if (cell.action.startsWith('click')) return ['click', {element: pre.button}, pre.lineage];
  throw new Error('unknown action');
}
const actMeta = r => { const m = r.result?.meta ?? r.error?.data?.meta ?? r.error?.meta ?? null; return m && {inputRoute: m.inputRoute ?? null, typeReadback: m.typeReadback ?? null, entered: m.entered ?? null, startedAt: m.startedAt ?? null, endedAt: m.endedAt ?? null, keyEffect: m.keyEffect ?? null, note: m.note ?? null, focusSettle: m.focusSettle ?? null}; };

// The document's timeline: the page's log (browsers) or the AX timeline (TextEdit's text area).
const norm = v => (typeof v === 'string' ? v.replace(/ /g, ' ').replace(/\n+$/, '') : v);
function valueAt(timeline, t) { let v; for (const e of timeline) { if (e.at <= t) v = e.v; else break; } return v; }
const changesIn = (timeline, a, b) => timeline.filter(e => e.at > a && e.at <= b);

// The pixels: the field's rect in the reference's screenshot, from the reference node's frame.
function cropRect(obs, node) {
  const f = node?.frame, w = obs.window, s = obs.screenshot;
  if (!f || !w || !s) return null;
  const sx = s.width / w.width, sy = s.height / w.height;
  return {x: (f.x - w.x) * sx + 2, y: (f.y - w.y) * sy + 2, width: f.width * sx - 4, height: f.height * sy - 4};
}
async function compare(a, b, rect, crops) {
  if (!a?.screenshot?.path || !b?.screenshot?.path || !rect) return null;
  return pix.ask({a: a.screenshot.path, b: b.screenshot.path, rect, ...crops});
}

const cellsAll = NATIVE
  ? ['type-short', 'type-long', 'key-backspace', 'key-cmd-backspace'].map(action => ({action, field: 'document'}))
  : [...['input', 'textarea', 'editable'].flatMap(field => ['type-short', 'type-long', 'key-backspace', 'key-cmd-backspace'].map(action => ({action, field}))),
    {action: 'click', field: 'out', delay: 0}, {action: 'click-delay300', field: 'out', delay: 300}, {action: 'click-delay600', field: 'out', delay: 600}];
const CELLS = opt.cells ? cellsAll.filter(c => opt.cells.split(',').includes(`${c.action}/${c.field}`)) : cellsAll;
const expectedFinal = cell => cell.action === 'type-short' ? SEED + SHORT : cell.action === 'type-long' ? SEED + LONG : cell.action === 'key-backspace' ? SEED.slice(0, -1)
  : cell.action === 'key-cmd-backspace' ? '' : cell.action.startsWith('click') ? `${COUNTER_PREFIX}1: birch` : null;

let rows = 0;
async function setup(cell, placement) {
  if (NATIVE) {
    await front(pid);
    const reset = await side.ask({op: 'te-reset', pid, text: SEED});
    if (reset.error || reset.value !== SEED) throw new Error('TextEdit reset ' + JSON.stringify(reset));
    if (placement === 'behind') await front(coverPid);
    await sleep(300);
    const check = await side.ask({op: 'te-read', pid});
    if (check.value !== SEED || check.range?.[0] !== SEED.length) throw new Error('TextEdit state moved ' + JSON.stringify(check));
    return {reset, check, since: axlog.length};
  }
  await front(pid);
  const title = await side.ask({op: 'window-title', pid});
  if (!title.windowTitle?.includes('probe357:' + transport.owner?.pageId)) throw new FixtureError('the bound page is not the front window ' + JSON.stringify(title));
  const reset = await command({op: 'reset', seed: SEED, focus: cell.field === 'out' ? 'btn' : cell.field, clickDelay: cell.delay ?? 0});
  if (placement === 'behind') await front(coverPid);
  await sleep(300);
  const check = await command({op: 'read'});
  const want = cell.field === 'out' ? 'btn' : cell.field;
  if (check.focused !== want || check.visibility !== 'visible' || check.values.input !== SEED || check.values.editable !== SEED) throw new Error('page state moved ' + JSON.stringify(check));
  return {resetAt: reset.at, check: {focused: check.focused, documentHasFocus: check.documentHasFocus, visibility: check.visibility}, since: check.logLength, frontmost: (await side.ask({op: 'window-title', pid})).frontmostPid};
}

async function trial(cell, placement, arm, rep) {
  const id = [APP, placement, cell.action, cell.field, arm, rep].join('/');
  const row = {id, app: APP, placement, action: cell.action, field: cell.field, arm, rep, startedAt: Date.now(), expected: expectedFinal(cell)};
  const shots = [];
  try {
    row.setup = await setup(cell, placement);
    const pre = await observe(cell);
    shots.push(pre);
    if (pre.error) throw new Error('pre observation ' + JSON.stringify(pre.error));
    const [method, args, lineage] = actionArgs(cell, pre);
    if (cell.action === 'click' && !pre.button) throw new Error('no button token in the pre observation');
    const act = await rpc(method, args, lineage);
    row.act = {method, tCall: act.tCall, tRet: act.tRet, error: act.error ? {code: act.error.code, name: act.error.data?.name ?? act.error.name ?? null, message: String(act.error.message ?? '').slice(0, 300)} : null, meta: actMeta(act)};
    const obs = await observe(cell, {spike357Reuse: arm});
    shots.push(obs);
    await sleep(obs.tRet + 1000 - Date.now());
    const ref = await observe(cell);
    shots.push(ref);
    let ref2 = null;
    if (rep % 4 === 0) { ref2 = await observe(cell); shots.push(ref2); }
    // The document's timeline over the trial.
    let timeline;
    if (NATIVE) {
      const last = await side.ask({op: 'te-read', pid});
      row.finalRead = {value: last.value, range: last.range, at: last.endedAt};
      timeline = [{at: row.setup.reset.endedAt, v: SEED, why: 'reset'}, ...axlog.slice(row.setup.since).filter(e => e.role === 'AXTextArea' && typeof e.value === 'string').map(e => ({at: e.at, v: e.value, why: 'ax'}))];
    } else {
      const read = await command({op: 'read', since: row.setup.since});
      timeline = read.log.filter(e => e.k === cell.field).map(e => ({at: e.at, v: e.v, why: e.why}));
      timeline.unshift({at: row.setup.resetAt, v: cell.field === 'out' ? `${COUNTER_PREFIX}0: start` : SEED, why: 'reset'});
      row.finalValues = read.values;
      row.axTimeline = axlog.filter(e => e.at >= row.startedAt && (cell.field === 'out' || e.description === FIELDS[cell.field])).map(e => ({at: e.at, v: e.value, role: e.role}));
    }
    timeline.sort((a, b) => a.at - b.at);
    row.timeline = timeline;
    const strip = o => o && {tCall: o.tCall, tRet: o.tRet, error: o.error, revision: o.revision, nodeCount: o.nodeCount, targets: o.targets, timings: o.timings, spike357: o.spike357, settle: o.settle, screenshot: o.screenshot && {width: o.screenshot.width, height: o.screenshot.height, scale: o.screenshot.scale}, window: o.window};
    row.pre = strip(pre); row.obs = strip(obs); row.ref = strip(ref); row.ref2 = strip(ref2);
    // Judgments (the offline table recomputes them from the row).
    const docAtReturn = valueAt(timeline, obs.tRet), docAtCall = valueAt(timeline, obs.tCall);
    const tree = modelValue(obs.targets[0]);
    // The tree's reads began at the settle's last busy walk when it was reused, else at the observation's walk.
    const readStart = obs.timings?.settleTreeReused ? obs.spike357?.busyWalkStartedAt : obs.spike357?.walkStartedAt;
    row.judge = {
      tree: tree ?? null, treeTargets: obs.targets.length, docAtCall: docAtCall ?? null, docAtReturn: docAtReturn ?? null, readStart: readStart ?? null,
      docChangesDuringObservation: changesIn(timeline, obs.tCall, obs.tRet).length, docChangesDuringRead: readStart ? changesIn(timeline, readStart, obs.tRet).length : null,
      docChangesAfterObservation: changesIn(timeline, obs.tRet, ref.tRet).length,
      treeMatchesDoc: norm(tree) === norm(docAtReturn), refMatchesDoc: norm(modelValue(ref.targets[0])) === norm(valueAt(timeline, ref.tRet)),
      finalMatchesExpected: row.expected === null ? null : norm(valueAt(timeline, ref.tRet)) === norm(row.expected), reused: obs.timings?.settleTreeReused ?? null,
    };
    const rect = cropRect(ref, ref.targets[0]);
    row.rect = rect;
    row.pix = {obsRef: await compare(obs, ref, rect), preRef: await compare(pre, ref, rect), preObs: await compare(pre, obs, rect), refRef2: ref2 ? await compare(ref, ref2, rect) : null};
    row.valid = true;
  } catch (e) {
    row.valid = false; row.problem = String(e.stack ?? e).slice(0, 2000);
    if (e.fixtureFailure) row.fixtureFailure = true;
  } finally {
    row.endedAt = Date.now();
    // Keep the screenshots of a flagged trial (tree or pixels apart from the document, or invalid) and of each cell's first rep.
    const flagged = !row.valid || row.judge?.treeMatchesDoc === false || (row.pix?.obsRef?.diff ?? 0) > 0 || (row.pix?.refRef2?.diff ?? 0) > 0;
    if (flagged || rep === 1) {
      const dir = join(SHOTS, id.replace(/[^a-z0-9]+/gi, '_'));
      fs.mkdirSync(dir, {recursive: true});
      for (const [i, s] of shots.entries()) if (s?.screenshot?.path && fs.existsSync(s.screenshot.path)) fs.copyFileSync(s.screenshot.path, join(dir, ['pre', 'obs', 'ref', 'ref2'][i] + '.jpg'));
      row.keptShots = dir;
    }
    for (const s of shots) if (s?.screenshot?.path) fs.rmSync(s.screenshot.path, {force: true});
    fs.appendFileSync(join(OUT, 'rows.jsonl'), JSON.stringify(row) + '\n');
    rows++;
    console.log('357', id, row.valid ? `tree=${row.judge.treeMatchesDoc ? 'ok' : row.judge.docChangesDuringRead ? 'RACED' : 'STALE'} reused=${row.judge.reused} pix=${row.pix.obsRef?.diff ?? '-'} pre=${row.pix.preRef?.diff ?? '-'} null=${row.pix.refRef2?.diff ?? '-'} act=${row.act?.error?.name ?? 'ok'}` : 'INVALID ' + row.problem.split('\n')[0]);
  }
  return row;
}

const meta = {app: APP, placements: PLACEMENTS, arms: ARMS, reps: REPS, cells: CELLS, kit: process.env.GITHUB_SHA, image: process.env.ImageVersion, imageOS: process.env.ImageOS,
  sw: sh('sw_vers', []).stdout, started, short: SHORT, long: LONG, seed: SEED, window: WIN, cover: COVER};
try {
  ({w: wire, ping: meta.engine} = await connect());
  if (NATIVE) {
    const doc = join(process.env.RUNNER_TEMP, 'spike357.txt');
    fs.writeFileSync(doc, SEED);
    sh('open', ['-a', 'TextEdit', doc]);
    await sleep(2000);
    pid = Number(sh('pgrep', ['-x', 'TextEdit']).stdout.trim().split('\n')[0]);
    coverPid = Number(sh('pgrep', ['-x', 'Finder']).stdout.trim().split('\n')[0]);
    placePid(pid, {...WIN, h: 500});
    meta.version = 'TextEdit ' + sh('defaults', ['read', '/System/Applications/TextEdit.app/Contents/Info', 'CFBundleShortVersionString']).stdout.trim();
    await front(pid);
  } else {
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const browser = await launchBrowser(url);
    pid = browser.pid; meta.version = browser.version;
    await until(() => transport.clients.size > 0, 60_000);
    await sleep(APP === 'cft' ? 8000 : 2000);
    for (let i = 0; i < 40 && placePid(pid, WIN) !== 0; i++) await sleep(250);
    const doc = join(process.env.RUNNER_TEMP, 'cover.txt');
    fs.writeFileSync(doc, 'The probe cover.');
    sh('open', ['-a', 'TextEdit', doc]);
    await sleep(1500);
    coverPid = Number(sh('pgrep', ['-x', 'TextEdit']).stdout.trim().split('\n')[0]);
    placePid(coverPid, COVER);
    await front(pid);
    // Bind the page the browser shows (its window title carries the nonce).
    let bound = null;
    for (let i = 0; i < 60 && !bound; i++) {
      const t = await side.ask({op: 'window-title', pid});
      try { if (t.windowTitle?.includes('probe357:')) { bound = transport.bindVisible(t.windowTitle); await until(() => transport.hasPoll(), 3000); } } catch (e) { bound = null; meta.bindProblem = String(e); }
      if (!bound) await sleep(250);
    }
    if (!bound) throw new Error('could not bind the visible page');
    meta.bound = bound;
  }
  meta.pid = pid; meta.coverPid = coverPid;
  startAxwatch(pid);
  // The first observations enable the app's accessibility and let a Chromium tree arrive (#354's warm-up).
  for (let i = 0; i < 3; i++) { const w = await rpc('get_app_state', {includeScreenshot: false}); meta[`warmup${i}`] = {error: w.error, nodes: w.result?.nodes?.length, timings: w.result?.timings?.totalMs}; await sleep(1200); }
  fs.writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
  let consecutiveInvalid = 0;
  outer: for (let rep = 1; rep <= REPS; rep++) {
    for (const placement of PLACEMENTS) for (const cell of CELLS) {
      const arms = ARMS.map((_, i) => ARMS[(i + rep) % ARMS.length]);  // the arms' order rotates with the rep
      for (const arm of arms) {
        if (Date.now() - started > BUDGET_MS) { meta.stoppedAtBudget = {rep, placement, cell}; break outer; }
        const row = await trial(cell, placement, arm, rep);
        consecutiveInvalid = row.valid ? 0 : consecutiveInvalid + 1;
        if (row.fixtureFailure) {
          // Rebind once to the visible page before going on.
          const t = await side.ask({op: 'window-title', pid});
          try { transport.retire('rebind'); meta.rebinds = (meta.rebinds ?? 0) + 1; await front(pid); transport.bindVisible((await side.ask({op: 'window-title', pid})).windowTitle); await until(() => transport.hasPoll(), 3000); } catch (e) { meta.rebindProblem = String(e) + ' ' + JSON.stringify(t); }
        }
        if (consecutiveInvalid >= 8) throw new Error('eight invalid trials in a row');
      }
    }
  }
} catch (e) {
  meta.failure = String(e.stack ?? e);
  console.error(meta.failure);
} finally {
  meta.finishedAt = Date.now(); meta.rows = rows;
  fs.writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
  fs.writeFileSync(join(OUT, 'axlog.jsonl'), axlog.map(e => JSON.stringify(e)).join('\n') + '\n');
  try { transport.retire('shutdown'); } catch {}
  engine.kill('SIGTERM'); side.kill(); pix.kill(); axwatch?.kill('SIGTERM');
  server.closeAllConnections?.(); server.close();
  setTimeout(() => process.exit(0), 2000);
}
