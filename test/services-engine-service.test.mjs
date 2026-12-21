// cua's own macOS engine service (src/services/engine/service.mjs; docs/doperpowers/specs/2026-10-18-own-native-engine-
// design.md, Design "The service" with its Result meta, "Protocol", "Indexes, tokens and handles", "Policy and
// approvals"), driven through the facade as a cell drives it: src/cua-api/sky.mjs and bind-mac-app.mjs over a
// `nodeRepl.rpc` that hands each request to the real trusted wrapper (src/services/sky.mjs), which delegates to the
// service, whose client talks to a fake engine on a Unix socket (test/helpers/fake-engine.mjs). The worker's nodeRepl
// puts the supervisor's approval memory (src/repl-host/elicitation.mjs) in front of the client's answers, as the own
// host does. Synthetic trees only; no app is observed or driven.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {shortScratch} from './fixtures/runtime-fixture.mjs';
import {EngineFailure, NO_REPLY, nativePipe, startFakeEngine} from './helpers/fake-engine.mjs';
import {node} from './native-goldens/builder.mjs';
import {approvalMemory} from '../src/mcp/approval-memory.mjs';
import {createSkyService} from '../src/services/sky.mjs';
import {bind_mac_app} from '../src/cua-api/bind-mac-app.mjs';
import {createEngineClient} from '../src/services/engine/client.mjs';
import {METHODS, createService, cursorParams} from '../src/services/engine/service.mjs';
import {WINDOW_PLACEMENT, noWindowLine} from '../src/services/engine/render.mjs';
import {infoPlist} from '../scripts/spike/engine/assemble.mjs';
import {ENGINE_GRANTS, grantSteps} from '../src/runtime/engine.mjs';

const APPS = {
  TextEdit: {appPath: '/System/Applications/TextEdit.app', bundleIdentifier: 'com.apple.TextEdit', displayName: 'TextEdit', isRunning: true, pid: 501},
  Finder: {appPath: '/System/Library/CoreServices/Finder.app', bundleIdentifier: 'com.apple.finder', displayName: 'Finder', isRunning: true, pid: 502},
  Chrome: {appPath: '/Applications/Google Chrome.app', bundleIdentifier: 'com.google.Chrome', displayName: 'Google Chrome', isRunning: true, pid: 503},
};
const byPath = Object.fromEntries(Object.values(APPS).map(app => [app.appPath, app]));
const NO_LONGER_VALID = 'The element ID is no longer valid. Try to get the on-screen content again and see if that resolves the issue.';
const ENGINE_MS = {resolve_app: 999};
const INPUT_META = {inputRoute: 3, startedAt: 1000, endedAt: 1042, receivedAt: 990, hidIdleMs: 31000, activationGuardMs: 41.5, activationClick: 'posted',
  activationClickKind: {kind: 'activationPoint'}, activationJoin: 'rearmed', pointUnconfirmed: true};
// Route 3's delivery guard after a pointer action (#200): one restore, under the cap.
const DELIVERY = {restores: 1, frontmostRestored: false, otherAppFront: false, restoreLatencyMs: 10, guardMs: 40, screenHoldMs: 52.5, capped: false,
  raiseLeft: false, holdStartedAt: 1793399999947, releasedAt: 1793400000000};

const win = title => node('t0', 0, 'AXWindow', {roleDescription: 'standard window', title, actions: ['AXRaise']});
const button = (token, title) => node(token, 1, 'AXButton', {roleDescription: 'button', title, actions: ['AXPress']});

// The tree the fake engine answers for an app: its lineage, revision and nodes are the test's to move.
function scene(app, overrides = {}) {
  return {
    app: {bundleIdentifier: app.bundleIdentifier, displayName: app.displayName, appPath: app.appPath, pid: app.pid, catalyst: false},
    window: {title: 'Untitled', frame: {x: 0, y: 0, width: 600, height: 400}, pid: app.pid},
    lineage: `L-${app.displayName}`, revision: 1, nodes: [win('Untitled'), button('t1', 'OK'), button('t2', 'Cancel')],
    menuBar: [], truncated: null, screenshot: null, focused: null, selectedText: null, selectedElements: [], timings: {totalMs: 1},
    ...overrides,
  };
}

let facadeInstance = 0;
// The fake engine's identity: at the service's minimum (MIN_ENGINE_VERSION), so the client drives it.
const ENGINE = {engineVersion: '0.2.0', build: 'b1'};

// A session: the fake engine, the worker's nodeRepl, the service behind the real wrapper, and the facade over it.
// `handlers` override the engine's; `answer(request)` is the client's answer to an approval (accept for the session).
async function session(t, {handlers = {}, answer = () => ({action: 'accept', content: null, _meta: {persist: 'session'}}), secrets = {}, env = {},
  identity = ENGINE} = {}) {
  const s = shortScratch('cua-esv-');
  t.after(s.cleanup);
  const socket = join(s.dir, 'engine.sock');
  const shot = join(s.dir, 'shot.jpg');
  writeFileSync(shot, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const trees = new Map(Object.values(APPS).map(app => [app.appPath, scene(app, {screenshot: {url: pathToFileURL(shot).href, width: 600, height: 400, scale: 1}})]));
  const record = {elicitations: [], asked: [], meta: [], items: [], budget: 0, suspendedAt: {}};
  const during = method => { (record.suspendedAt[method] ??= []).push(record.budget > 0); };
  const engine = await startFakeEngine(t, socket, {identity, handlers: {
    'execute:resolve_app': ({args}) => {
      during('resolve_app');
      const app = APPS[args.app] ?? byPath[args.app] ?? Object.values(APPS).find(each => each.bundleIdentifier === args.app);
      if (!app) throw new EngineFailure(-10010, 'invalidApp', 'invalidApp');
      return app;
    },
    'execute:get_app_state': ({args}) => { during('get_app_state'); return trees.get(args.app); },
    'execute:list_apps': () => { during('list_apps'); return [{id: 'com.apple.TextEdit', displayName: 'TextEdit', isRunning: true, windowsOnScreen: 0, extra: 1}, {id: 'io.example.old', displayName: 'Old', isRunning: false, lastUsedDate: 1.5, useCount: 2}]; },
    'execute:click': () => { during('click'); return {meta: INPUT_META}; },
    'execute:press_key': () => ({meta: {...INPUT_META, inputRoute: "2'", activationGuardMs: undefined, activationClick: undefined, activationClickKind: undefined, activationJoin: undefined, pointUnconfirmed: undefined}}),
    'execute:type_text': () => ({meta: {...INPUT_META, inputRoute: "2'"}}),
    ...handlers,
  }});
  // cua's own host: its worker's setting, and the connection's memory stamping every answer it passes on.
  const memory = approvalMemory({connection: 'a5a26df15524', stamped: true});
  const meta = {};
  const nodeRepl = {
    env: {CUA_REPL_TRUSTED_SERVICES: '{}', CUA_ENGINE_APP: join(s.dir, 'cua Engine.app'), TMPDIR: join(s.dir, 'tmp'), CUA_ENGINE_SCREENSHOTS: join(s.dir, 'screenshots'), ...env},
    requestMeta: {'x-codex-turn-metadata': {call_id: 'call-7'}},
    nativePipe: nativePipe(),
    launchServices: {openApplication: async () => assert.fail('the engine is running; nothing launches it')},
    // The connection's side (cua's proxy): a remembered app is answered from memory, anything else asks the client.
    createElicitation: async request => {
      record.elicitations.push(structuredClone(request));
      const message = {message: request.message, _meta: request.meta};
      const recalled = memory.recall(message);
      if (recalled) return recalled;
      record.asked.push(structuredClone(request));
      const reply = answer(request);
      memory.record(message, {result: reply});
      return memory.fromClient(message, {result: reply}).result;
    },
    setResponseMeta: value => { record.meta.push(structuredClone(value)); Object.assign(meta, structuredClone(value)); },
    emitContentItem: item => { record.items.push(item); },
    withSuspendedTimeout: async fn => { record.budget++; try { return await fn(); } finally { record.budget--; } },
  };
  const client = createEngineClient({nodeRepl, appPath: nodeRepl.env.CUA_ENGINE_APP, socketPath: socket, expected: {engineVersion: '0.2.0', build: 'b1'}});
  t.after(() => client.close());
  // The client's round trips, fixed per method: the policy's resolve_app slower than any method's, so a result meta
  // that took its time would show.
  const timed = {get identity() { return client.identity; }, execute: async (method, args, options) => ({...await client.execute(method, args, options), engineMs: ENGINE_MS[method] ?? 7.25})};
  const service = createService({nodeRepl, client: timed});
  const wrapper = createSkyService({loadVendor: async () => service, secrets: {read: async label => secrets[label]}, platform: 'darwin', cuaEngine: true,
    setResponseMeta: nodeRepl.setResponseMeta});
  const saved = globalThis.nodeRepl;
  globalThis.nodeRepl = {rpc: async (name, request) => { assert.equal(name, 'sky'); return wrapper.handleRpc(request); }};
  let sky;
  try { ({sky} = await import(`../src/cua-api/sky.mjs?engine-service=${++facadeInstance}`)); } finally { globalThis.nodeRepl = saved; }
  // One facade call as one execution: its response meta starts empty.
  const call = async fn => { for (const key of Object.keys(meta)) delete meta[key]; return fn(); };
  const getApp = async app => {
    const state = await call(() => sky.get_app_state({app, disableDiff: true}));
    return {state, app: bind_mac_app(sky, state.app)};
  };
  return {engine, sky, service, wrapper, record, meta, trees, call, getApp, nodeRepl, dir: s.dir, shot};
}

const appStates = engine => engine.executes().filter(p => p.method === 'get_app_state');

test('setup answers the facade\'s mac target and its methods; other methods and request types are refused as the vendor\'s service refuses them', async t => {
  const {sky, service, engine} = await session(t);
  assert.equal(sky.target, 'mac');
  assert.deepEqual(METHODS, ['list_apps', 'get_app_state', 'click', 'drag', 'paste', 'perform_secondary_action', 'press_key', 'scroll', 'select_text', 'set_value', 'type_text',
    'modified_click', 'held_press_key']);
  assert.deepEqual(Object.keys(sky), ['target', ...METHODS]);
  await assert.rejects(service.handleRpc({type: 'execute', method: 'launch_app', args: [{app: 'x'}]}), {message: 'Sky runtime method is not available: launch_app'});
  await assert.rejects(service.handleRpc({type: 'drag_start'}), {message: 'Unsupported sky request type: drag_start'});
  assert.equal(engine.received.length, 0, 'none of this needs the engine');
});

test('getApp: resolved once, approved, observed by path with a screenshot, rendered with the service\'s numbering; the meta names the app and the engine', async t => {
  const {getApp, engine, record, meta, dir} = await session(t);
  const {state} = await getApp('TextEdit');
  assert.equal(state.app, APPS.TextEdit.appPath, 'the bound identity is the resolved path, as the vendor binds');
  assert.equal(state.text, 'Window: "Untitled", App: TextEdit.\n0 standard window Untitled, Secondary Actions: Raise\n\t1 button OK\n\t2 button Cancel\n');
  assert.match(state.screenshot.url, /^file:/);
  const [resolve, observe] = engine.executes();
  assert.deepEqual([resolve.method, resolve.args, 'lineage' in resolve], ['resolve_app', {app: 'TextEdit'}, false]);
  assert.deepEqual(observe.args, {app: APPS.TextEdit.appPath, includeScreenshot: true, outputDirectory: join(dir, 'screenshots')},
    'getApp\'s disableDiff stays in the service (#708): the engine keeps the lineage');
  assert.equal(existsSync(observe.args.outputDirectory), false, 'the directory the launcher names is the engine\'s to create: the worker writes nothing');
  assert.deepEqual(record.suspendedAt, {resolve_app: [false], get_app_state: [true]}, 'the observation, its settle and any launch wait run under the suspended budget; the policy round trip does not');
  assert.equal(record.asked.length, 1);
  assert.equal(record.asked[0].message, 'Allow Computer Use to use "TextEdit"?');
  assert.deepEqual(record.asked[0].meta.tool_params, {app: 'com.apple.TextEdit'}, 'the supervisor\'s memory keys on the resolved bundle id');
  assert.deepEqual(meta['codex/toolSurface'], {app: {appId: 'com.apple.TextEdit', kind: 'appId'}, kind: 'computerUse'});
  assert.deepEqual(meta['cua/nativeEngine'], {engine: 'cua', version: '0.2.0', build: 'b1'});
  assert.equal(meta['cua/engineMs'], 7.25, 'the observation\'s own round trip, not the policy\'s');
  assert.equal(meta['cua/settle'], null);
});

test('an observation without the launcher\'s screenshot directory fails with its configuration sentence before anything is asked', async t => {
  for (const value of [undefined, 'relative/screenshots']) {
    const {getApp, engine, record} = await session(t, {env: {CUA_ENGINE_SCREENSHOTS: value}});
    await assert.rejects(getApp('TextEdit'), {message: 'cua: the engine\'s screenshot directory is not configured for this runtime: CUA_ENGINE_SCREENSHOTS must name it by absolute path [engine_not_configured]'});
    assert.deepEqual([engine.executes().length, record.elicitations.length], [0, 0], String(value));
  }
});

test('every call asks; the host\'s memory answers the repeats; resolution is kept per app string, concurrent first calls sharing one', async t => {
  const {getApp, engine, record, call, sky} = await session(t);
  const {app} = await getApp('TextEdit');
  await call(() => app.getAXState());
  await call(() => Promise.all([sky.get_app_state({app: 'com.apple.TextEdit'}), sky.get_app_state({app: 'com.apple.TextEdit'})]));
  assert.equal(record.elicitations.length, 4, 'the policy asks on every call');
  assert.equal(record.asked.length, 1, 'the connection\'s memory answers every repeat for the same bundle, whatever string named it');
  assert.deepEqual(engine.executes().filter(p => p.method === 'resolve_app').map(p => p.args.app), ['TextEdit', APPS.TextEdit.appPath, 'com.apple.TextEdit']);
});

test('the diff per app: a repeat answers the no-change sentence; a screenshot-only observation advances the baseline; disableDiff prints the whole tree on the kept numbering', async t => {
  const {getApp, call, trees, engine} = await session(t);
  const {app} = await getApp('TextEdit');
  assert.equal(await call(() => app.getAXState({emit: false})), 'There has been no change in the accessibility tree for Window: "Untitled".');
  const tree = trees.get(APPS.TextEdit.appPath);
  tree.nodes = [win('Untitled'), button('t2', 'Cancel'), button('t3', 'Help')];
  await call(() => app.getScreenshot({emit: false}));
  assert.equal(await call(() => app.getAXState({emit: false})), 'There has been no change in the accessibility tree for Window: "Untitled".',
    'the screenshot\'s observation was the baseline');
  tree.nodes = [win('Untitled'), button('t2', 'Cancel'), button('t3', 'Help'), button('t4', 'More')];
  assert.match(await call(() => app.getAXState({emit: false})), /^The following is a diff from the previous accessibility tree for Window: "Untitled" .*\n\+\t4 button More$/);
  assert.equal(await call(() => app.getAXState({disableDiffing: true, emit: false})),
    'Window: "Untitled", App: TextEdit.\n0 standard window Untitled, Secondary Actions: Raise\n\t2 button Cancel\n\t3 button Help\n\t4 button More\n');
  // The engine reopened its lineage (a turn's end, a restart): the whole tree, numbered on from the last index issued.
  tree.lineage = 'L-TextEdit-2';
  tree.nodes = [win('Untitled'), button('t1', 'Help'), button('t2', 'More')];
  assert.equal(await call(() => app.getAXState({emit: false})),
    'Window: "Untitled", App: TextEdit.\n5 standard window Untitled, Secondary Actions: Raise\n\t6 button Help\n\t7 button More\n');
  assert.ok(appStates(engine).every(observe => !('disableDiff' in observe.args)), 'disableDiff never reaches the engine (#708)');
});

// #708: an index cached from getApp, the view changed, getApp again: the click by the cached index sends the element it
// named, on the same lineage; once the engine's lineage changes, the cached index is refused and nothing is sent.
test('#708: an index cached before a full read presses the same element after it, or is refused, never another', async t => {
  const {getApp, call, trees, engine} = await session(t);
  const tree = trees.get(APPS.TextEdit.appPath);
  Object.assign(tree, {window: {...tree.window, title: 'Calc'}, nodes: [win('Calc'), button('t1', 'Seven'), button('t2', 'Eight'), button('t3', 'Nine')]});
  const {state, app} = await getApp('TextEdit');
  assert.equal(state.text, 'Window: "Calc", App: TextEdit.\n0 standard window Calc, Secondary Actions: Raise\n\t1 button Seven\n\t2 button Eight\n\t3 button Nine\n',
    'a fresh bind prints as it always has');
  const seven = 1;
  // The view changes: a result line appears above the keys (the engine keeps the keys' tokens on its lineage).
  tree.revision = 2;
  tree.nodes = [win('Calc'), node('t4', 1, 'AXStaticText', {roleDescription: 'text', value: '3', valueType: 'string'}), ...tree.nodes.slice(1)];
  const again = await getApp('TextEdit');
  assert.equal(again.state.text, 'Window: "Calc", App: TextEdit.\n0 standard window Calc, Secondary Actions: Raise\n\t4 text 3\n\t1 button Seven\n\t2 button Eight\n\t3 button Nine\n');
  await call(() => again.app.click(seven));
  assert.deepEqual([engine.executes().at(-1).args.element, engine.executes().at(-1).lineage], ['t1', 'L-TextEdit'], 'the cached index pressed Seven');
  // The engine's lineage ends (here as at a turn's end); its new walk hands out the same token strings to other elements.
  tree.lineage = 'L-TextEdit-2';
  tree.nodes = [win('Calc'), node('t1', 1, 'AXStaticText', {roleDescription: 'text', value: '3', valueType: 'string'}), button('t2', 'Seven'), button('t3', 'Eight'), button('t4', 'Nine')];
  const renewed = await getApp('TextEdit');
  assert.match(renewed.state.text, /^Window: "Calc", App: TextEdit\.\n5 standard window Calc, Secondary Actions: Raise\n\t6 text 3\n\t7 button Seven\n/);
  const sent = engine.executes().length;
  await assert.rejects(call(() => app.click(seven)), {message: `Computer Use server error -10005: ${NO_LONGER_VALID}`});
  assert.equal(engine.executes().length, sent, 'nothing sent');
  assert.ok(appStates(engine).every(observe => !('disableDiff' in observe.args)), 'getApp sends no disableDiff to the engine');
});

// #708: the MCP connection outlives the service (the runtime's idle stop, a replaced worker). The service reports each
// app's next index as cua/indexFloors, and a service that starts over numbers on from the floor its request carries.
test('#708: the floors: every observation reports each app\'s next index; a service started over numbers on from the request\'s floor', async t => {
  const {getApp, call, meta, nodeRepl, engine} = await session(t);
  const {app} = await getApp('TextEdit');
  assert.deepEqual(meta['cua/indexFloors'], {[APPS.TextEdit.appPath]: 3});
  await call(() => app.getAXState({emit: false}));
  assert.deepEqual(meta['cua/indexFloors'], {[APPS.TextEdit.appPath]: 3});
  await getApp('Finder');
  assert.deepEqual(meta['cua/indexFloors'], {[APPS.TextEdit.appPath]: 3, [APPS.Finder.appPath]: 3}, 'every app the service numbered');

  // A new service on the same connection (the runtime restarted after idling): the request carries the floors.
  const again = await session(t, {});
  again.nodeRepl.requestMeta = {...again.nodeRepl.requestMeta, 'cua/indexFloors': {[APPS.TextEdit.appPath]: 3, '/elsewhere': 'x'}};
  const {state, app: rebound} = await again.getApp('TextEdit');
  assert.equal(state.text, 'Window: "Untitled", App: TextEdit.\n3 standard window Untitled, Secondary Actions: Raise\n\t4 button OK\n\t5 button Cancel\n');
  assert.deepEqual(again.meta['cua/indexFloors'], {[APPS.TextEdit.appPath]: 6});
  // A report keeps the request's floors for apps this service has not numbered, so merging it drops none of them.
  again.nodeRepl.requestMeta = {...again.nodeRepl.requestMeta, 'cua/indexFloors': {[APPS.TextEdit.appPath]: 3, [APPS.Chrome.appPath]: 9}};
  await again.call(() => rebound.getAXState({emit: false}));
  assert.deepEqual(again.meta['cua/indexFloors'], {[APPS.TextEdit.appPath]: 6, [APPS.Chrome.appPath]: 9});
  await assert.rejects(again.call(() => rebound.click(1)), {message: `Computer Use server error -10005: ${NO_LONGER_VALID}`}, 'an index of the earlier service is refused');
  assert.equal(again.engine.executes().filter(p => p.method === 'click').length, 0, 'nothing sent');
  // Finder has no floor in that request: its first numbering starts at 0, as on a new connection.
  assert.match((await again.getApp('Finder')).state.text, /\n0 standard window Untitled/);
  assert.ok(engine.executes().length > 0 && nodeRepl.requestMeta['cua/indexFloors'] === undefined);
});

// #712: a device session's seed (the highest next index the device reported to the client in earlier sessions) is every
// app's floor in that session, above the app's own when higher, so an element ID from an earlier task there is refused.
test('#712: a device session\'s seed: every app numbers on from it, an app\'s own higher floor still wins, and at the limit the indexes stay safe integers', async t => {
  const {getApp, call, meta, nodeRepl, engine} = await session(t);
  nodeRepl.requestMeta = {...nodeRepl.requestMeta, 'cua/indexSeed': 40, 'cua/indexFloors': {[APPS.Finder.appPath]: 50}};
  const {state, app} = await getApp('TextEdit');
  assert.equal(state.text, 'Window: "Untitled", App: TextEdit.\n40 standard window Untitled, Secondary Actions: Raise\n\t41 button OK\n\t42 button Cancel\n');
  assert.match((await getApp('Finder')).state.text, /\n50 standard window Untitled/, 'an app\'s own floor above the seed');
  assert.deepEqual(meta['cua/indexFloors'], {[APPS.TextEdit.appPath]: 43, [APPS.Finder.appPath]: 53});
  assert.equal(meta['cua/indexSeedApplied'], 40, 'the service attests the seed it numbered from');
  await assert.rejects(call(() => app.click(7)), {message: `Computer Use server error -10005: ${NO_LONGER_VALID}`}, 'an index of an earlier session is refused');
  assert.equal(engine.executes().filter(p => p.method === 'click').length, 0, 'nothing sent');
  assert.equal(meta['cua/indexSeedApplied'], 40, 'every call that carries the seed attests it');
  const plain = await session(t);
  await plain.getApp('TextEdit');
  assert.equal(Object.hasOwn(plain.meta, 'cua/indexSeedApplied'), false, 'a request with no seed attests none');

  const edge = await session(t);
  edge.nodeRepl.requestMeta = {...edge.nodeRepl.requestMeta, 'cua/indexSeed': 2 ** 52};
  assert.match((await edge.getApp('TextEdit')).state.text, /\n4503599627370496 standard window Untitled, Secondary Actions: Raise\n\t4503599627370497 button OK\n/);
  assert.equal(edge.meta['cua/indexFloors'][APPS.TextEdit.appPath], 2 ** 52 + 3);
});

test('an element index becomes the lineage\'s token, every execute carrying its lineage; input results carry the engine\'s meta and return nothing', async t => {
  const {getApp, call, engine, meta, record} = await session(t);
  const {app} = await getApp('TextEdit');
  assert.equal(await call(() => app.click(2)), undefined);
  const click = engine.executes().at(-1);
  assert.deepEqual([click.method, click.args, click.lineage], ['click', {app: APPS.TextEdit.appPath, element: 't2'}, 'L-TextEdit']);
  assert.deepEqual(record.suspendedAt.click, [true]);
  assert.equal(meta['cua/inputRoute'], 3);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: 1000, endedAt: 1042});
  assert.equal(meta['cua/receivedAt'], 990);
  assert.equal(meta['cua/hidIdleMs'], 31000);
  assert.equal(meta['cua/activationGuardMs'], 41.5);
  assert.equal(meta['cua/activationClick'], 'posted');
  assert.deepEqual(meta['cua/activationClickKind'], {kind: 'activationPoint'});
  assert.equal(meta['cua/activationJoin'], 'rearmed');
  assert.equal(meta['cua/pointUnconfirmed'], true);
  assert.deepEqual(meta['cua/nativeEngine'], {engine: 'cua', version: '0.2.0', build: 'b1'});

  await call(() => app.click([120, 40], {mouseButton: 'right', clickCount: 2}));
  const coordinate = engine.executes().at(-1);
  assert.deepEqual([coordinate.args, coordinate.lineage], [{app: APPS.TextEdit.appPath, x: 120, y: 40, mouse_button: 'right', click_count: 2}, 'L-TextEdit']);

  await call(() => app.pressKey('super+s'));
  assert.equal(engine.executes().at(-1).lineage, 'L-TextEdit', 'keys carry the lineage too');
  assert.equal(meta['cua/inputRoute'], "2'");
  assert.equal(meta['cua/activationGuardMs'], null, 'a key\'s result does not inherit the click\'s guard time');
  assert.equal(meta['cua/activationClick'], null, 'nor its activation click');
  assert.equal(meta['cua/activationClickKind'], null);
  assert.equal(meta['cua/activationJoin'], null, 'nor its join');
  assert.equal(meta['cua/pointUnconfirmed'], null);
  assert.equal(engine.executes().at(-1).args.element, undefined);
});

test('#724: approval cannot turn a first bare key into input to a replacement at the same path', async t => {
  const {sky, nodeRepl, engine, meta} = await session(t, {identity: {...ENGINE, appOwnership: 1}, handlers: {
    'execute:resolve_app': () => ({...APPS.TextEdit, resolvedProcess: '501:100'}),
    'execute:press_key': ({resolvedProcess}) => {
      if (resolvedProcess && resolvedProcess !== '501:101') throw new EngineFailure(-10005, 'Relaunched', 'appChangedByPeer',
        {meta: {beforeInput: true}});
      return {meta: INPUT_META};
    },
  }});
  const approval = Promise.withResolvers(), resume = Promise.withResolvers();
  nodeRepl.createElicitation = () => { approval.resolve(); return resume.promise; };
  const result = sky.press_key({app: 'TextEdit', key: 'x', resolvedProcess: '501:101'});
  await approval.promise;
  resume.resolve({action: 'accept'});
  await assert.rejects(result, /Relaunched/);
  assert.equal(engine.executes().at(-1).resolvedProcess, '501:100');
  assert.equal(meta['cua/beforeInput'], true);
});

test('#724: a failed observation can have partial effects without being an input', async t => {
  const {getApp, meta} = await session(t, {handlers: {'execute:get_app_state': () => {
    throw new EngineFailure(-10005, 'Helper busy', 'inputBusy', {meta: {ownershipEffects: ['launch', 'enablement', 'unknown']}});
  }}});
  await assert.rejects(getApp('TextEdit'), /Helper busy/);
  assert.deepEqual(meta['cua/ownershipEffects'], ['enablement', 'launch']);
  assert.equal(meta['cua/actionInterval'], null);
});

test('#724: ordinary input proves the rendered revision, not an alias, supplied argument or failed reply', async t => {
  let revision = 0;
  const {getApp, sky, engine, meta} = await session(t, {identity: {...ENGINE, appOwnership: 1}, handlers: {
    'execute:get_app_state': () => {
      if (++revision === 2) throw new EngineFailure(-10005, 'frame refused', 'responseTooLarge');
      return scene(APPS.TextEdit, {revision});
    },
    'execute:press_key': ({observedRevision}) => {
      if (observedRevision !== revision) throw new EngineFailure(-10005, 'Observe again.', 'appChangedByPeer',
        {meta: {beforeInput: true, startedAt: null, endedAt: null}});
      return {meta: INPUT_META};
    },
  }});
  const {app} = await getApp('TextEdit');
  await sky.press_key({app: APPS.TextEdit.bundleIdentifier, key: 'Return', observedRevision: 37, observed_revision: 37});
  const key = engine.executes().at(-1);
  assert.deepEqual([key.lineage, key.observedRevision, key.args], ['L-TextEdit', 1, {app: APPS.TextEdit.appPath, key: 'Return'}]);
  await assert.rejects(app.getAXState({emit: false}), /frame refused/);
  await assert.rejects(app.pressKey('a'), /Observe again/);
  assert.equal(engine.executes().at(-1).observedRevision, 1);
  assert.equal(meta['cua/errorName'], 'appChangedByPeer');
  assert.equal(meta['cua/beforeInput'], true);
  await app.getAXState({emit: false});
  await app.click(1);
  assert.equal(engine.executes().at(-1).observedRevision, 3);
  assert.ok(engine.executes().filter(r => ['resolve_app', 'get_app_state'].includes(r.method)).every(r => !('observedRevision' in r)));
});

test('#724: input delayed by approval cannot borrow an observation taken while it waited', async t => {
  const {getApp, nodeRepl, trees, engine, meta} = await session(t, {identity: {...ENGINE, appOwnership: 1}});
  const {app} = await getApp('TextEdit');
  const pending = Promise.withResolvers(), resume = Promise.withResolvers();
  const approve = nodeRepl.createElicitation;
  nodeRepl.createElicitation = request => {
    if (request.meta.tool_name !== 'press_key') return approve(request);
    pending.resolve();
    return resume.promise;
  };
  const old = app.pressKey('Return');
  await pending.promise;
  trees.set(APPS.TextEdit.appPath, scene(APPS.TextEdit, {revision: 2}));
  await app.getAXState({emit: false});
  resume.resolve({action: 'accept'});
  await assert.rejects(old, /observation|observe/i);
  assert.equal(meta['cua/beforeInput'], true);
  assert.equal(engine.executes().filter(r => r.method === 'press_key').length, 0);
  await app.pressKey('a');
  assert.equal(engine.executes().at(-1).observedRevision, 2);
});

test('#724: a pending substitution cannot inherit a newer observation even through another name', async t => {
  const pending = Promise.withResolvers(), resume = Promise.withResolvers();
  const secrets = {get SYNTHETIC() { pending.resolve(); return resume.promise; }};
  const {getApp, sky, engine, trees} = await session(t, {secrets});
  const {app} = await getApp('TextEdit');
  const old = sky.type_text({app: 'TextEdit', text: '{{secret:SYNTHETIC}}'});
  await pending.promise;
  trees.set(APPS.TextEdit.appPath, scene(APPS.TextEdit, {revision: 2}));
  await app.getAXState({emit: false});
  resume.resolve('fixture-only');
  await assert.rejects(old, error => /nothing was entered/.test(error.message) && !error.message.includes('fixture-only'));
  assert.equal(engine.executes().filter(r => r.method === 'type_text').length, 0);
});

test('#724: the native reply alone cannot clear a handoff when the public screenshot fails', async t => {
  const {getApp, sky, engine, trees, meta, shot} = await session(t, {identity: {...ENGINE, appOwnership: 1}});
  const {app} = await getApp('TextEdit');
  const path = APPS.TextEdit.appPath;
  trees.set(path, scene(APPS.TextEdit, {handoff: true, revision: 2}));
  await assert.rejects(app.getScreenshot({emit: false}), /unavailable/);
  await assert.rejects(app.pressKey('a'), /observe/i);
  assert.equal(meta['cua/beforeInput'], true);
  assert.equal(meta['cua/errorName'], 'appChangedByPeer');
  trees.set(path, scene(APPS.TextEdit, {handoff: true, revision: 3, screenshot: {url: pathToFileURL(shot + '.missing').href}}));
  await assert.rejects(app.getAXStateAndScreenshot({emit: false}), /ENOENT/);
  await assert.rejects(app.pressKey('b'), /observe/i);
  assert.equal(engine.executes().filter(r => r.method === 'press_key').length, 0);
  trees.set(path, scene(APPS.TextEdit, {handoff: true, revision: 4}));
  assert.match(await app.getAXState({emit: false}), /Cancel/, 'do not diff against an undelivered observation');
  await app.pressKey('c');
  assert.equal(engine.executes().at(-1).observedRevision, 4);
  assert.equal(meta['cua/nativeEngine'].appOwnership, 1);
  trees.set(path, scene(APPS.TextEdit, {handoff: true, revision: 5}));
  const raw = await sky.get_app_state({app: path});
  assert.deepEqual(Object.keys(raw).sort(), ['app', 'screenshot', 'screenshotUnavailable', 'text'].filter(k => k !== 'screenshotUnavailable' || raw[k]));
  await sky.press_key({app: 'TextEdit', key: 'd'});
  assert.equal(engine.executes().at(-1).observedRevision, 5);
});

test('#724: delivery receipts cannot cross apps, survive supersession or be replayed', async t => {
  const {service, engine, trees} = await session(t, {identity: {...ENGINE, appOwnership: 1}});
  const app = APPS.TextEdit.appPath;
  const read = revision => {
    trees.set(app, scene(APPS.TextEdit, {handoff: true, revision}));
    return service.handleRpc({type: 'execute', method: 'get_app_state', args: [{app}]});
  };
  const ack = (receipt, target = app) => service.handleRpc({type: 'observation_received', app: target, receipt});
  const key = () => service.handleRpc({type: 'execute', method: 'press_key', args: [{app, key: 'a', observedRevision: 2}]});
  const first = await read(1), next = await read(2);
  assert.equal(await ack(first.handoffReceipt), false);
  assert.equal(await ack(next.handoffReceipt, APPS.Finder.appPath), false);
  assert.equal(await ack(undefined), false);
  await assert.rejects(key(), {errorName: 'appChangedByPeer'});
  assert.equal(await ack(next.handoffReceipt), true);
  assert.equal(await ack(next.handoffReceipt), false);
  await key();
  assert.equal(engine.executes().at(-1).observedRevision, 2);
});

test('#724: stale-owner failure after effects names only known effects and does not claim nothing was sent', async t => {
  const {getApp, meta} = await session(t, {handlers: {'execute:press_key': () => {
    throw new EngineFailure(-10005, 'Could not continue input.', 'appChangedByPeer',
      {meta: {startedAt: 21, endedAt: 25, ownershipEffects: ['focus', 'value', 'unknown-value', 'launch', 'focus']}});
  }}});
  const {app} = await getApp('TextEdit');
  await assert.rejects(app.pressKey('a'), /Could not continue/);
  assert.deepEqual(meta['cua/ownershipEffects'], ['focus', 'value', 'launch']);
  assert.equal(meta['cua/beforeInput'], null);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: 21, endedAt: 25});
  await app.click(1);
  assert.equal(meta['cua/ownershipEffects'], null);
});

test('#724: a contradictory ownership record cannot prove a concealed request entered nothing', async t => {
  const {sky} = await session(t, {secrets: {SYNTHETIC: 'fixture-only'}, handlers: {'execute:type_text': () => {
    throw new EngineFailure(-10005, 'fixture-only', 'appChangedByPeer',
      {meta: {beforeInput: true, ownershipEffects: ['input']}});
  }}});
  await assert.rejects(sky.type_text({app: 'TextEdit', text: '{{secret:SYNTHETIC}}'}), error => {
    assert.doesNotMatch(error.message, /fixture-only|nothing was entered|observe again/i);
    assert.match(error.message, /may have been entered/);
    return true;
  });
});

test('#724: a legacy ping never represents an ownership guarantee or receives new fields', async t => {
  const {getApp, engine, meta} = await session(t);
  const {app} = await getApp('TextEdit');
  await app.pressKey('a');
  assert.equal(meta['cua/nativeEngine'].appOwnership, undefined);
  assert.equal(Object.hasOwn(engine.executes().at(-1), 'observedRevision'), false);
});

// #721: drive the advertised raw methods through the same facade, policy, client and wire as ordinary input.
test('#721: modified clicks and held keys keep the approved app, lineage, exact gesture and input metadata', async t => {
  const {getApp, sky, engine, meta, record} = await session(t, {handlers: {
    'execute:modified_click': () => ({meta: INPUT_META}),
    'execute:held_press_key': () => ({meta: {...INPUT_META, keyEffect: 'unconfirmed'}, note: 'Observe the result.'}),
  }});
  const {app} = await getApp('TextEdit');
  const path = APPS.TextEdit.appPath;
  const expect = async (action, method, args) => {
    assert.equal(await action, undefined);
    const sent = engine.executes().at(-1);
    const proof = method === 'modified_click' ? {observed_revision: 1} : {};
    assert.deepEqual([sent.method, sent.args, sent.lineage], [method, {app: path, ...args, ...proof}, 'L-TextEdit']);
    assert.equal(record.elicitations.at(-1).meta.tool_params.app, APPS.TextEdit.bundleIdentifier);
    assert.equal(meta['cua/approval'].answeredBy, 'memory');
    assert.equal(meta['cua/inputRoute'], 3);
    assert.deepEqual(meta['cua/actionInterval'], {startedAt: 1000, endedAt: 1042});
  };
  await expect(app.modifiedClick(2, {key: 'cmd+shift'}), 'modified_click', {element: 't2', key: 'cmd+shift'});
  await expect(app.modifiedClick([4, 5], {key: 'ctrl+option', durationMs: 300, mouseButton: 'right'}), 'modified_click',
    {x: 4, y: 5, key: 'ctrl+option', duration_ms: 300, mouse_button: 'right'});
  await expect(app.modifiedClick(1, {durationMs: 1}), 'modified_click', {element: 't1', duration_ms: 1});
  await expect(sky.modified_click({app: path, x: 2, y: 3, key: 'alt', click_count: 1, mouse_button: 2}), 'modified_click',
    {x: 2, y: 3, key: 'alt', click_count: 1, mouse_button: 2});
  await expect(app.holdKey('shift+a', {durationMs: 30000}), 'held_press_key', {key: 'shift+a', duration_ms: 30000});
  assert.equal(meta['cua/keyEffect'], 'unconfirmed');
  assert.deepEqual(record.items, ['Observe the result.']);
  assert.equal(record.asked.length, 1, 'the app approval covers every method');
  await assert.rejects(app.modifiedClick(9, {key: 'cmd'}), /invalid element ID/);
  assert.equal(engine.executes().filter(p => p.method === 'modified_click').length, 4);
});

test('#721: a modified click carries only the service’s latest observation; missing pixels cannot reuse an old shot', async t => {
  const {getApp, sky, engine, trees, meta} = await session(t, {handlers: {'execute:modified_click': () => ({meta: INPUT_META})}});
  await assert.rejects(sky.modified_click({app: 'TextEdit', x: 4, y: 5, key: 'shift'}), /Read the app state/);
  assert.equal(meta['cua/errorName'], 'heldInputUnavailable');
  const {app} = await getApp('TextEdit');
  const path = APPS.TextEdit.appPath;
  const gesture = {app: path, key: 'shift', x: 2, y: 3};
  await assert.rejects(sky.modified_click({...gesture, observed_revision: 9}), /Unexpected field/);
  trees.set(path, scene(APPS.TextEdit, {revision: 2, screenshot: null}));
  await app.getAXState({emit: false});
  await assert.rejects(app.modifiedClick([2, 3], {key: 'shift'}), /screenshot/i);
  await app.modifiedClick(1, {key: 'shift'});
  assert.deepEqual(engine.executes().filter(p => p.method === 'modified_click').map(p => p.args),
    [{app: path, key: 'shift', element: 't1', observed_revision: 2}]);
});

test('#721: a decline stops raw gestures, and a native refusal retains its input metadata', async t => {
  const refused = await session(t, {answer: () => ({action: 'decline'})});
  await assert.rejects(refused.sky.modified_click({app: 'TextEdit', x: 1, y: 2, key: 'cmd'}), /not approved/);
  await assert.rejects(refused.sky.held_press_key({app: 'TextEdit', key: 'a', duration_ms: 1}), /not approved/);
  assert.deepEqual(refused.engine.executes().map(p => p.method), ['resolve_app']);
  const {getApp, meta} = await session(t, {handlers: {
    'execute:held_press_key': () => { throw new EngineFailure(-10005, 'monitoring lost', 'heldInputUnavailable', {meta: {...INPUT_META, beforeInput: true}}); },
    'execute:modified_click': () => { throw new EngineFailure(-10005, 'occupied', 'inputBusy'); },
  }});
  const {app} = await getApp('TextEdit');
  await assert.rejects(app.holdKey('a', {durationMs: 1}), /monitoring lost/);
  assert.equal(meta['cua/errorName'], 'heldInputUnavailable');
  assert.equal(meta['cua/beforeInput'], true);
  await assert.rejects(app.modifiedClick(1, {key: 'cmd'}), /occupied/);
  assert.equal(meta['cua/errorName'], 'inputBusy');
  assert.equal(meta['cua/beforeInput'], null);
});

test('#721: malformed raw gestures never reach execute, even when another option alone would be valid', async t => {
  const {sky, engine, getApp} = await session(t);
  await getApp('TextEdit');
  const app = APPS.TextEdit.appPath;
  const click = {app, x: 2, y: 4};
  const key = {app, key: 'a', duration_ms: 100};
  const actions = () => engine.executes().filter(p => !['resolve_app', 'get_app_state'].includes(p.method));
  for (const value of [0, -1, 1.5, 30001, null, true, '1', NaN, Infinity]) {
    await assert.rejects(sky.modified_click({...click, key: 'cmd', duration_ms: value}), /duration/i);
    await assert.rejects(sky.held_press_key({...key, duration_ms: value}), /duration/i);
  }
  for (const value of ['a', 'shift+a', 'cmd+super', 'option+alt', 'ctrl+', 'cmd++shift', ' cmd', 'ctrl cmd', '', null, 1]) {
    await assert.rejects(sky.modified_click({...click, duration_ms: 100, key: value}), /modifier|key/i);
  }
  for (const value of ['shift', 'a b', 'a+b', 'cmd+super+a', 'a+', 'Caps_Lock', 'Shift_Lock', '', null, false,
    'cmd+alt+Escape', 'shift+option+command+Escape', 'Escape+Alt_L+Super_R+ctrl', 'Meta_L+Alt_R+Escape']) {
    await assert.rejects(sky.held_press_key({...key, key: value}), /modifier|key|force.quit/i);
  }
  for (const extra of [{mouse_button: null}, {mouse_button: false}, {mouse_button: 'fourth'}, {click_count: 2}, {click_count: true},
    {element_index: 1}, {x: null}, {y: '4'}, {spikeRoute: 3}, {durationMs: 100}]) {
    await assert.rejects(sky.modified_click({...click, key: 'cmd', ...extra}));
  }
  await assert.rejects(sky.modified_click(click));
  await assert.rejects(sky.modified_click({app, key: 'cmd'}));
  await assert.rejects(sky.held_press_key({app, key: 'a'}));
  await assert.rejects(sky.held_press_key({...key, element_index: 1}));
  await assert.rejects(sky.held_press_key(key, key));
  assert.deepEqual(actions(), []);
});

test('#721: neither misspelled options nor an attempted overload silently send a different action', async t => {
  const {sky, engine, getApp} = await session(t);
  const {app} = await getApp('TextEdit');
  const raw = {app: APPS.TextEdit.appPath};
  for (const invoke of [
    () => app.modifiedClick(1, {key: 'cmd', clickCount: 2}), () => app.modifiedClick(1, {key: 'cmd', duration_ms: 1}),
    () => app.modifiedClick([2, 3, 4], {key: 'ctrl'}), () => app.holdKey('a', {durationMs: 1, key: 'b'}),
    () => app.click(1, {key: 'cmd'}), () => app.click(1, {durationMs: 300}), () => app.pressKey('a', {durationMs: 300}),
    () => app.click(1, {duration: 300}), () => app.pressKey('a', {duration: 300}),
    () => sky.click({...raw, element_index: 1, duration: 300}), () => sky.press_key({...raw, key: 'a', duration: 300}),
    () => sky.click({...raw, element_index: 1, key: 'cmd'}), () => sky.press_key({...raw, key: 'a', duration_ms: 300}),
    () => sky.click({...raw, element_index: 1}, {key: 'cmd'}), () => sky.press_key({...raw, key: 'a'}, {durationMs: 1}),
  ]) await assert.rejects(async () => invoke());
  assert.deepEqual(engine.executes().filter(p => !['resolve_app', 'get_app_state'].includes(p.method)), []);
});

test('#721: missing facade methods, fallback services and older engines cannot downgrade a gesture', async t => {
  const ordinary = [];
  const old = bind_mac_app({click: x => ordinary.push(x), press_key: x => ordinary.push(x)}, 'Example');
  await assert.rejects(async () => old.modifiedClick(1, {key: 'cmd'}));
  await assert.rejects(async () => old.holdKey('a', {durationMs: 1}));
  assert.deepEqual(ordinary, []);
  for (const [platform, cuaEngine] of [['linux', true], ['darwin', false]]) {
    const wrapper = createSkyService({platform, cuaEngine, loadVendor: async () => assert.fail('fallback must not be loaded')});
    for (const method of ['modified_click', 'held_press_key']) {
      await assert.rejects(wrapper.handleRpc({type: 'execute', method, args: [{app: 'Example', key: 'cmd', duration_ms: 1}]}), /not available|requires/i);
    }
  }
  const fallback = createSkyService({platform: 'darwin', loadVendor: async () => ({handleRpc: request => ordinary.push(request)})});
  for (const [method, input] of [['click', {element_index: 1, key: 'cmd'}], ['press_key', {key: 'a', duration_ms: 300}]]) {
    await assert.rejects(fallback.handleRpc({type: 'execute', method, args: [{app: 'Example', ...input}]}));
  }
  assert.deepEqual(ordinary, []);
  const {getApp, engine} = await session(t); // this engine only knows ordinary input
  const {app} = await getApp('TextEdit');
  await assert.rejects(app.modifiedClick(1, {key: 'cmd'}), /Method not found/);
  await assert.rejects(app.holdKey('a', {durationMs: 300}), /Method not found/);
  assert.deepEqual(engine.executes().filter(p => !['resolve_app', 'get_app_state'].includes(p.method)).map(p => p.method),
    ['modified_click', 'held_press_key']);
});

test('model code reaches the raw methods, but only the vendor\'s fields reach the engine: no spike switch, no stray key', async t => {
  const handlers = Object.fromEntries(METHODS.filter(m => !['list_apps', 'get_app_state'].includes(m)).map(m => [`execute:${m}`, () => ({meta: INPUT_META})]));
  const {getApp, call, sky, engine} = await session(t, {handlers});
  await getApp('TextEdit');
  const app = APPS.TextEdit.appPath;
  const spike = {spikeRoute: 3, spikeKeyed: true, spikeEventSource: 1, pid: 9, settle: false, extra: 'x'};
  const sent = [
    ['click', {app, x: 1, y: 2, mouse_button: 'left', click_count: 1}],
    ['click', {app, element_index: 1}],
    ['drag', {app, from_x: 1, from_y: 2, to_x: 3, to_y: 4}],
    ['paste', {app, text: 'a', format: 'text'}],
    ['perform_secondary_action', {app, element_index: 0, action: 'AXRaise'}],
    ['press_key', {app, key: 'Return'}],
    ['scroll', {app, direction: 'down', x: 1, y: 2, pages: 0.5}],
    ['select_text', {app, element_index: 1, text: 'a', prefix: 'b', suffix: 'c', selection_type: 'cursorAfter'}],
    ['set_value', {app, element_index: 1, value: 'v'}],
    ['type_text', {app, text: 'a'}],
  ];
  for (const [method, input] of sent) {
    await call(() => sky[method]({...input, ...spike}));
    const {element_index: index, ...expected} = input;
    if (index !== undefined) expected.element = `t${index}`;
    assert.deepEqual(engine.executes().at(-1).args, expected, method);
  }
  await call(() => sky.type_text({app, text: 'a', concealed: true, spikeKeyed: true}));
  assert.deepEqual(engine.executes().at(-1).args, {app, text: 'a', concealed: true}, 'concealed, on the methods the wrapper conceals');
  await call(() => sky.press_key({app, key: 'a', concealed: true}));
  assert.deepEqual(engine.executes().at(-1).args, {app, key: 'a'}, 'and on no other');
});

// Hold 3's route A/B switch is gone (ruling 1108, #184): no environment lets model code choose a click's route.
test('a click\'s spikeRoute never reaches the engine, whatever the worker\'s environment', async t => {
  const handlers = Object.fromEntries(METHODS.filter(m => !['list_apps', 'get_app_state'].includes(m)).map(m => [`execute:${m}`, () => ({meta: INPUT_META})]));
  const app = APPS.TextEdit.appPath;
  for (const env of [{}, {CUA_ENGINE_SPIKE_ROUTE: '1'}]) {
    const {getApp, call, sky, engine} = await session(t, {handlers, env});
    await getApp('TextEdit');
    for (const route of ['1', "2'", '2', '3', 4]) {
      await call(() => sky.click({app, element_index: 1, spikeRoute: route}));
      assert.deepEqual(engine.executes().at(-1).args, {app, element: 't1'}, `${JSON.stringify(env)} ${route}`);
    }
  }
});

test('an index never issued answers "<n> is an invalid element ID", a retired one the "no longer valid" sentence, before the engine is asked', async t => {
  const {getApp, call, engine, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  const clicks = () => engine.executes().filter(p => p.method === 'click').length;
  await assert.rejects(call(() => app.click(9)), {message: 'Computer Use server error -10005: 9 is an invalid element ID'});
  trees.get(APPS.TextEdit.appPath).nodes = [win('Untitled'), button('t2', 'Cancel')];
  await call(() => app.getAXState({emit: false}));
  await assert.rejects(call(() => app.setValue(1, 'x')), {message: `Computer Use server error -10005: ${NO_LONGER_VALID}`});
  await assert.rejects(call(() => app.performSecondaryAction('1.5', 'AXShowMenu')), {message: 'elementIndex must be an integer'});
  assert.equal(clicks(), 0);
  assert.equal(engine.executes().filter(p => ['set_value', 'perform_secondary_action'].includes(p.method)).length, 0);
});

test('an app not yet observed on the connection: an index is no longer valid, a coordinate click goes without a lineage for the engine to refuse', async t => {
  const {sky, call, engine, meta} = await session(t, {handlers: {'execute:click': ({args, lineage}) => {
    assert.equal(lineage, undefined);
    throw new EngineFailure(-10005, 'There is no screenshot of the app\'s window to place the coordinates in. Use getScreenshot to get one.', 'noScreenshotForCoordinates', {meta: {...INPUT_META, startedAt: null, endedAt: null}});
  }}});
  const app = bind_mac_app(sky, APPS.Finder.appPath);
  await assert.rejects(call(() => app.click(0)), {message: `Computer Use server error -10005: ${NO_LONGER_VALID}`});
  assert.equal(meta['cua/engineMs'], null, 'refused in the service after the policy resolved the app: the click never reached the engine');
  await assert.rejects(call(() => app.click([1, 2])), /noScreenshot|getScreenshot/);
  assert.equal(engine.executes().filter(p => p.method === 'click').length, 1);
});

test('an input error carries the engine\'s meta; the next call\'s meta starts over', async t => {
  const meta0 = {...INPUT_META, startedAt: null, endedAt: null, activationGuardMs: 1000.2, pointUnconfirmed: undefined};
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => {
    throw new EngineFailure(-10005, 'The click was refused: the user\'s app lost the front during the activation guard.', 'activationFailed', {meta: meta0});
  }}});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.click(1)), {message: 'Computer Use server error -10005: The click was refused: the user\'s app lost the front during the activation guard.'});
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: null, endedAt: null});
  assert.equal(meta['cua/activationGuardMs'], 1000.2);
  assert.equal(meta['cua/engineMs'], null, 'a failed call leaves no round trip standing as its own');
  assert.deepEqual(meta['cua/nativeEngine'], {engine: 'cua', version: '0.2.0', build: 'b1'});
  await call(() => app.getAXState({emit: false}));
  for (const key of ['cua/inputRoute', 'cua/actionInterval', 'cua/receivedAt', 'cua/hidIdleMs', 'cua/activationGuardMs', 'cua/pointUnconfirmed']) assert.equal(meta[key], null, key);
});

test('an unknown secondary action answers the vendor\'s sentence with the model\'s index, which only the service knows; its meta rides along', async t => {
  const refusedMeta = {...INPUT_META, inputRoute: 1, startedAt: null, endedAt: null, activationGuardMs: undefined, pointUnconfirmed: undefined};
  const {engine, getApp, call, meta} = await session(t, {handlers: {'execute:perform_secondary_action': () => {
    throw new EngineFailure(-10005, 'Frobnicate is not a valid secondary action for the element', 'invalidSecondaryAction', {meta: refusedMeta});
  }}});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.performSecondaryAction(2, 'Frobnicate')), error => {
    assert.equal(error.message, 'Computer Use server error -10005: Frobnicate is not a valid secondary action for 2');
    assert.equal(error.errorName, 'invalidSecondaryAction');
    return true;
  });
  assert.equal(engine.executes().find(p => p.method === 'perform_secondary_action').args.element, 't2', 'the engine got the token, never the index');
  assert.equal(meta['cua/inputRoute'], 1);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: null, endedAt: null});
});

test('a paste reports its route as "paste", and its clipboard sentences reach the model as the engine wrote them', async t => {
  const pasted = {...INPUT_META, inputRoute: 'paste', pointUnconfirmed: undefined};
  const timedOut = 'Timed out waiting for the application to read the clipboard';
  let fail = false;
  const {getApp, call, meta, engine} = await session(t, {handlers: {'execute:paste': () => {
    if (fail) throw new EngineFailure(-10005, timedOut, 'clipboardReadTimedOut', {meta: pasted});
    return {meta: pasted};
  }}});
  const {app} = await getApp('TextEdit');
  await call(() => app.paste('# Title', {format: 'md'}));
  assert.deepEqual(engine.executes().at(-1).args, {app: APPS.TextEdit.appPath, text: '# Title', format: 'md'});
  assert.equal(meta['cua/inputRoute'], 'paste');
  assert.equal(meta['cua/activationGuardMs'], 41.5);
  fail = true;
  await assert.rejects(call(() => app.paste('x')), {message: `Computer Use server error -10005: ${timedOut}`});
  assert.equal(meta['cua/inputRoute'], 'paste');
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: 1000, endedAt: 1042}, '⌘V was posted before the wait ran out');
});

test('#187: pasteUnconfirmed and its type_text count reach the model in the message, and the paste diagnostics ride as cua/paste on results and errors alone', async t => {
  const diagnostics = {line: 2, lines: 3, notificationSource: 'untrusted', baselineEmpty: true, readWait: 'handedOver', readWaitMs: 1.2,
    readAfterPostMs: -4.5, effectWait: 'noChannel', effectWaitMs: 0, mainLagMs: 0.3, restore: 'restored',
    keyFocusAtPaste: {holds: false, frontmost: false, keyFocusProcess: false, focusedInWindow: true}};
  const unconfirmed = 'The paste could not be confirmed: ⌘V was sent and the pasted text was read from the clipboard, but no change was seen in the field. The text may have arrived: observe the field with get_app_state before any retry, and never retry blindly. Confirmed entered: 3 of 8 characters (1 of 3 lines complete); line 2 is in an unknown state.';
  const typed = {...INPUT_META, inputRoute: 'paste', pointUnconfirmed: undefined, entered: 3, paste: diagnostics};
  const {getApp, call, meta} = await session(t, {handlers: {
    'execute:type_text': () => { throw new EngineFailure(-10005, unconfirmed, 'pasteUnconfirmed', {meta: typed}); },
    'execute:paste': () => ({meta: {...typed, entered: undefined, paste: {...diagnostics, effectWait: 'reading'}}}),
    'execute:press_key': () => ({meta: {...INPUT_META, inputRoute: "2'", pointUnconfirmed: undefined}}),
  }});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.typeText('ab\ncd\nef')), error => {
    assert.equal(error.message, `Computer Use server error -10005: ${unconfirmed}`, 'the whole sentence, the count included');
    assert.equal(error.errorName, 'pasteUnconfirmed');
    return true;
  });
  assert.deepEqual(meta['cua/paste'], diagnostics);
  assert.equal(meta['cua/entered'], 3);
  await call(() => app.paste('x'));
  assert.equal(meta['cua/paste'].effectWait, 'reading', 'a landed paste carries them too');
  await call(() => app.pressKey('a'));
  assert.equal(meta['cua/paste'], null, 'none left standing after a call off the paste route');
});

test('#187, #283, #582: a paste or type_text success the engine could not confirm, a focusing click and a press_key whose panel check was cut off put their note in the tool result\'s text; a confirmed paste and a drag add nothing', async t => {
  const cutOffNote = 'The check for an Open or Save panel timed out, so the keys went to TextEdit by ordinary routing and may not have reached such a panel.';
  const focusNote = 'Chrome\'s text field was focused through accessibility, with the caret at the point. No mouse event was sent, so the page saw no click.';
  const pasteNote = 'Pasted, unconfirmed: the app read the text after ⌘V, but this field can\'t be read back, so the change couldn\'t be seen. Observe the field if the next step depends on it.';
  const typedNote = '3 lines pasted, 1 unconfirmed: the app read each after ⌘V, but this field can\'t be read back, so the change couldn\'t be seen. Observe the field if the next step depends on it.';
  const unconfirmed = {line: 1, lines: 1, notificationSource: 'none', baselineEmpty: true, readWait: 'handedOver', readAfterPostMs: 2, effectWait: 'noChannel',
    stage: 'effect', confirmed: false, unconfirmedLines: 1, restore: 'restored'};
  let confirmedPaste = false;
  const {getApp, call, meta, record} = await session(t, {handlers: {
    'execute:paste': () => (confirmedPaste
      ? {meta: {...INPUT_META, inputRoute: 'paste', paste: {...unconfirmed, effectWait: 'reading', confirmed: true, unconfirmedLines: undefined}}}
      : {meta: {...INPUT_META, inputRoute: 'paste', paste: unconfirmed}, note: pasteNote}),
    'execute:type_text': () => ({meta: {...INPUT_META, inputRoute: 'paste', entered: 8, paste: {...unconfirmed, line: 3, lines: 3, confirmed: true}}, note: typedNote}),
    'execute:click': () => ({meta: INPUT_META, note: focusNote}),
    'execute:press_key': () => ({meta: {...INPUT_META, keyTargetCutOff: {pid: 4242}}, note: cutOffNote}),
    'execute:drag': () => ({meta: INPUT_META, note: 'not a noted method'}),
  }});
  const {app} = await getApp('TextEdit');
  await call(() => app.paste('x'));
  assert.deepEqual(record.items, [pasteNote]);
  assert.equal(meta['cua/paste'].confirmed, false);
  assert.equal(meta['cua/paste'].stage, 'effect');
  await call(() => app.typeText('ab\ncd\nef'));
  assert.deepEqual(record.items, [pasteNote, typedNote]);
  assert.equal(meta['cua/entered'], 8);
  confirmedPaste = true;
  await call(() => app.paste('y'));
  await call(() => app.drag([1, 2], [3, 4]));
  assert.deepEqual(record.items, [pasteNote, typedNote], 'nothing for a confirmed paste, nor for another method');
  await call(() => app.click(1));
  assert.deepEqual(record.items, [pasteNote, typedNote, focusNote], 'a focusing click\'s note (#283)');
  await call(() => app.pressKey('a'));
  assert.deepEqual(record.items, [pasteNote, typedNote, focusNote, cutOffNote], 'press_key\'s cut-off notice (#582)');
  assert.deepEqual(meta['cua/keyTargetCutOff'], {pid: 4242}, 'and its meta');
  await call(() => app.paste('z'));
  assert.equal(meta['cua/keyTargetCutOff'], null, 'reset on the next call');
});

test('intervention, entered and routeAdvice ride as cua/ meta on results and on the userIntervened error that stopped a type_text; the next call starts over', async t => {
  const stopped = {...INPUT_META, inputRoute: "2'", activationGuardMs: undefined, pointUnconfirmed: undefined, entered: 3};
  const {getApp, call, meta} = await session(t, {handlers: {
    'execute:type_text': () => { throw new EngineFailure(-10016, 'The user changed \'/System/Applications/TextEdit.app\'. Re-query the latest state with `get_app_state` before sending more actions.', 'userIntervened', {meta: stopped}); },
    'execute:press_key': () => ({meta: {...INPUT_META, inputRoute: "2'", activationGuardMs: undefined, pointUnconfirmed: undefined, intervention: 'off', hidIdleMs: 52000}}),
    'execute:drag': () => ({meta: {...INPUT_META, delivery: DELIVERY}}),
    'execute:click': () => { throw new EngineFailure(-10005, 'The action was not performed: another app came to the front.', 'activationFailed', {meta: {...INPUT_META, startedAt: null, endedAt: null, routeAdvice: 'add "routes": {"com.apple.TextEdit": 4}'}}); },
  }});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.typeText('hello')), /The user changed/);
  assert.equal(meta['cua/entered'], 3);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: 1000, endedAt: 1042}, 'the stopped action\'s interval');
  assert.equal(meta['cua/intervention'], null, 'detection was on');
  await call(() => app.pressKey('a'));
  assert.equal(meta['cua/intervention'], 'off');
  assert.equal(meta['cua/entered'], null, 'a key press carries no count, and none is left standing');
  assert.equal(meta['cua/hidIdleMs'], 52000);
  await call(() => app.drag([1, 2], [3, 4]));
  assert.deepEqual(meta['cua/delivery'], DELIVERY, 'route 3\'s delivery guard (#200), as the engine sent it');
  await assert.rejects(call(() => app.click(1)), /another app came to the front/);
  assert.equal(meta['cua/delivery'], null, 'a refused click carries none, and none is left standing');
  assert.equal(meta['cua/routeAdvice'], 'add "routes": {"com.apple.TextEdit": 4}');
  assert.equal(meta['cua/intervention'], null);
  await call(() => app.getAXState({emit: false}));
  for (const key of ['cua/intervention', 'cua/entered', 'cua/routeAdvice', 'cua/delivery']) assert.equal(meta[key], null, key);
});

// #212 (PR #218's act -> observe -> next-execution regression, ported): a userIntervened error's account rides as
// cua/interruption, a snapshot of the interrupted action (its phase, what may have taken effect, its receipt, route,
// interval and activation data) that stays standing through the rest of the execution: the advised getAXState in the
// same cell, or a later action, clears every other cua/* key but not it. The next execution starts with none (the host
// starts response meta fresh per execution; `call` here). Ordinary and concealed alike: the secret wrapper withholds
// the engine's text, not the meta.
for (const concealed of [false, true]) test(`#212: the interrupted action's snapshot survives the same cell's observation and a later action, and no next execution inherits it (concealed=${concealed})`, async t => {
  const engineText = phase => `The user changed '/System/Applications/TextEdit.app'. Re-query the latest state with \`get_app_state\` before sending more actions. ${phase === 'beforeAction' ? 'The requested input was refused before its first step.' : 'The action was stopped part-way. What may have taken effect: moving focus to the field; a click to focus the field. Nothing was undone.'}`;
  let phase;
  const effects = () => phase === 'beforeAction' ? [] : ['focus', 'focusClick'];
  const {getApp, call, meta} = await session(t, {secrets: {fixture: 'private-value'}, handlers: {
    // Stopped before its value write either way, so the engine's record that nothing was posted rides beside the account (#602).
    'execute:set_value': () => { throw new EngineFailure(-10016, engineText(phase), 'userIntervened', {meta: {...INPUT_META, startedAt: null, endedAt: null, beforeInput: true,
      ...(phase === 'beforeAction' ? {inputRoute: null, activationClick: undefined, activationClickKind: undefined, activationJoin: undefined, activationGuardMs: undefined} : {}),
      interruption: {phase, effects: effects()}}}); },
    'execute:press_key': () => ({meta: {...INPUT_META, inputRoute: "2'", receivedAt: 2000}}),
  }});
  const {app} = await getApp('TextEdit');
  for (phase of ['inFlight', 'beforeAction']) {
    const interrupted = phase === 'inFlight'
      ? {phase, effects: effects(), inputRoute: 3, actionInterval: {startedAt: null, endedAt: null}, receivedAt: 990, hidIdleMs: 31000,
        activationGuardMs: 41.5, activationClick: 'posted', activationClickKind: {kind: 'activationPoint'}, activationJoin: 'rearmed'}
      : {phase, effects: [], inputRoute: null, actionInterval: {startedAt: null, endedAt: null}, receivedAt: 990, hidIdleMs: 31000,
        activationGuardMs: null, activationClick: null, activationClickKind: null, activationJoin: null};
    let caught;
    await call(async () => {
      await assert.rejects(app.setValue(1, concealed ? '{{secret:fixture}}' : 'report.txt'), error => { caught = error; return true; });
      const at = `${phase}, concealed=${concealed}`;
      if (concealed) {
        assert.match(caught.message, phase === 'beforeAction' ? /nothing was entered; it was refused before its first step\./ : /nothing was entered; it was stopped part-way/, at);
        assert.doesNotMatch(caught.message, /private-value|TextEdit\.app/, at);
      } else assert.equal(caught.message, `Computer Use server error -10016: ${engineText(phase)}`, at);
      assert.deepEqual(meta['cua/interruption'], interrupted, at);
      await app.getAXState({emit: false});
      assert.deepEqual(meta['cua/interruption'], interrupted, `${at}: the interrupted action survives the same cell's observation`);
      assert.equal(meta['cua/inputRoute'], null, `${at}: every other cua/* key stays per call`);
      assert.equal(meta['cua/receivedAt'], null, at);
      await app.pressKey('a');
      assert.deepEqual(meta['cua/interruption'], interrupted, `${at}: and a later action that was not interrupted`);
      assert.equal(meta['cua/receivedAt'], 2000, at);
    });
    await call(() => app.getAXState({emit: false}));
    assert.equal(meta['cua/interruption'], undefined, 'a new execution does not inherit an old interruption');
  }
});

test('#616: an inputSourceChanged stop carries cua/enteredRange {0, total} and no count after a key down, or cua/entered 0 with cua/beforeInput before any; the next call starts over', async t => {
  const none = 'The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.';
  const before = 'The input source changed after 0 of 1079 characters were entered.';
  let keyed = true;
  const {getApp, call, meta} = await session(t, {handlers: {
    'execute:type_text': () => {
      if (keyed) throw new EngineFailure(-10005, none, 'inputSourceChanged', {meta: {...INPUT_META, inputRoute: "2'", enteredRange: {low: 0, high: 1079}}});
      throw new EngineFailure(-10005, before, 'inputSourceChanged', {meta: {...INPUT_META, inputRoute: "2'", startedAt: null, endedAt: null, entered: 0, beforeInput: true}});
    },
    'execute:press_key': () => ({meta: {...INPUT_META, inputRoute: "2'"}}),
  }});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.typeText('x')), error => error.message === `Computer Use server error -10005: ${none}` && error.errorName === 'inputSourceChanged');
  assert.equal(meta['cua/entered'], null, 'no number after a key down');
  assert.deepEqual(meta['cua/enteredRange'], {low: 0, high: 1079});
  assert.equal(meta['cua/beforeInput'], null);
  keyed = false;
  await assert.rejects(call(() => app.typeText('x')), error => error.message === `Computer Use server error -10005: ${before}`);
  assert.equal(meta['cua/entered'], 0);
  assert.equal(meta['cua/beforeInput'], true);
  assert.equal(meta['cua/enteredRange'], null);
  await call(() => app.pressKey('a'));
  for (const key of ['cua/enteredRange', 'cua/beforeInput', 'cua/entered']) assert.equal(meta[key], null, `${key}: none left standing`);
});

test('cua/settle rides on the observation whose settle hit its cap, and on no other', async t => {
  const {getApp, call, meta, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  assert.equal(meta['cua/settle'], null);
  trees.get(APPS.TextEdit.appPath).settle = 'capped';
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/settle'], 'capped');
});

// Route 3's after-action watch (#200): its repairs, made after the action answered, ride on the connection's later
// results, an input's meta or an observation's.
const AFTER_ACTION = {repairs: 2, actions: [{postedAt: 1793400000000, repairs: 2, latencyMs: 81.5}]};

test('cua/afterActionRepairs rides on a later input result and on an observation, as the engine sent it, and stands on no other call', async t => {
  let report = AFTER_ACTION;
  const {getApp, call, meta, trees} = await session(t, {handlers: {
    'execute:drag': () => ({meta: {...INPUT_META, delivery: DELIVERY, ...(report ? {afterActionRepairs: report} : {})}}),
  }});
  const {app} = await getApp('TextEdit');
  assert.equal(meta['cua/afterActionRepairs'], null);
  await call(() => app.drag([1, 2], [3, 4]));
  assert.deepEqual(meta['cua/afterActionRepairs'], AFTER_ACTION);
  report = null;
  await call(() => app.drag([1, 2], [3, 4]));
  assert.equal(meta['cua/afterActionRepairs'], null, 'none left standing from the call before');
  trees.get(APPS.TextEdit.appPath).afterActionRepairs = AFTER_ACTION;
  await call(() => app.getAXState({emit: false}));
  assert.deepEqual(meta['cua/afterActionRepairs'], AFTER_ACTION, 'an observation after the last action reports its repairs too');
});

// The engine's observation diagnostics (Skyshot timings) as Chromium and Electron rows need them: enablement, the web
// area's wait and the settle.
const DIAGNOSED_TIMINGS = {totalMs: 1, walkMs: 3.5, nodes: 40, webShaped: true, appRoleReadMs: 0.375, enablementPrior: 'false', enabled: 'AXManualAccessibility', enablementWrite: 'failed', enablementWriteError: -25204, chromium: true, webAreaSeen: true,
  webAreaFound: true, webAreaWaitMs: 12.25, unplacedClips: 1, clipReread: 'unplaced', clipRereadReads: 7, clipRereadMs: 731.5, settle: 'settled', settleMs: 251.5, settleNotifications: 3, settleNotificationCounts: {AXValueChanged: 2, AXFocusedUIElementChanged: 1},
  settleBusyWalks: 0, settleBusyVetoes: 0, settleObserved: true, settleQuietAtMs: 101.125, settleTreeReused: true, focusRead: 'notAnElement', enableMs: 0.5};

test('the observation\'s diagnostics ride only as cua/observation meta, a bounded whitelist; the model-facing result is byte-identical with and without them', async t => {
  const {getApp, call, meta, trees, service} = await session(t);
  const {app} = await getApp('TextEdit');
  const tree = trees.get(APPS.TextEdit.appPath);
  assert.deepEqual(meta['cua/observation'], {focusedIndex: null}, 'timings with none of the diagnostics: the focus read alone (#188)');
  // The same observation with and without the diagnostics: what the facade returns (what a cell prints, the model's
  // text) and what the service answers are the same bytes.
  const plain = {facade: JSON.stringify(await call(() => app.getAXStateAndScreenshot({emit: false, disableDiffing: true})))};
  plain.service = JSON.stringify(await call(() => service.handleRpc({type: 'execute', method: 'get_app_state', args: [{app: APPS.TextEdit.appPath, disableDiff: true}]})));
  plain.meta = {...meta};
  tree.timings = {...DIAGNOSED_TIMINGS, settleNotificationCounts: {...DIAGNOSED_TIMINGS.settleNotificationCounts}, extra: {nested: 'x'}, longLabel: 'y'.repeat(200)};
  const diagnosed = {facade: JSON.stringify(await call(() => app.getAXStateAndScreenshot({emit: false, disableDiffing: true})))};
  diagnosed.service = JSON.stringify(await call(() => service.handleRpc({type: 'execute', method: 'get_app_state', args: [{app: APPS.TextEdit.appPath, disableDiff: true}]})));
  assert.equal(diagnosed.facade, plain.facade);
  assert.equal(diagnosed.service, plain.service);
  for (const word of ['webShaped', 'enablementPrior', 'settleTreeReused', 'webArea', 'unplacedClips', 'clipReread', 'AXManualAccessibility', 'AXValueChanged']) assert.ok(!diagnosed.service.includes(word), word);
  // The js tool result the host assembles from the execution: the content is the cell's output alone; the meta rides
  // apart in _meta, never in content.
  const {assembleResult} = await import('../src/repl-host/results.mjs');
  const output = JSON.parse(diagnosed.service).text;
  assert.deepEqual(assembleResult({ok: true, output, responseMeta: {...meta}}).content, assembleResult({ok: true, output, responseMeta: plain.meta}).content);
  assert.deepEqual(meta['cua/observation'], {webShaped: true, appRoleReadMs: 0.375, enablementPrior: 'false', enabled: 'AXManualAccessibility', enablementWrite: 'failed', enablementWriteError: -25204, chromium: true, webAreaSeen: true, webAreaFound: true,
    webAreaWaitMs: 12.25, unplacedClips: 1, clipReread: 'unplaced', clipRereadReads: 7, clipRereadMs: 731.5, settle: 'settled', settleMs: 251.5, settleNotifications: 3, settleNotificationCounts: {AXValueChanged: 2, AXFocusedUIElementChanged: 1},
    settleBusyWalks: 0, settleBusyVetoes: 0, settleObserved: true, settleQuietAtMs: 101.125, settleTreeReused: true, focusRead: 'notAnElement', focusedIndex: null},
  'the whitelist only: no phase timing, node count or unknown key, nothing nested beyond the notification counts');
  // An input call resets it, and an observation without the diagnostics leaves it reset.
  await call(() => app.click(1));
  assert.equal(meta['cua/observation'], null);
  tree.timings = {totalMs: 1};
  await call(() => app.getAXState({emit: false}));
  assert.deepEqual(meta['cua/observation'], {focusedIndex: null});
});

// #188: the focus a selection cannot mask. The trailer shows selected text instead of the focused element (render.mjs
// trailer), so the observation's meta names the app's focused element by its index and role, and the engine's focus
// read when it named none; never its text.
test('cua/observation names the focused element by index and role whatever the trailer shows, and the focus read when none was named', async t => {
  const {getApp, call, meta, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  const tree = trees.get(APPS.TextEdit.appPath);
  Object.assign(tree, {focused: 't2', selectedText: 'a secret selection'});
  const text = await call(() => app.getAXState({emit: false, disableDiffing: true}));
  assert.ok(text.includes('Selected text:') && !text.includes('The focused UI element is'), 'the selection masks the trailer\'s focus line');
  assert.deepEqual(meta['cua/observation'], {focusedIndex: 2, focusedRole: 'AXButton'});
  assert.ok(!JSON.stringify(meta['cua/observation']).includes('secret'), 'value-free');
  Object.assign(tree, {selectedText: null});
  assert.match(await call(() => app.getAXState({emit: false, disableDiffing: true})), /The focused UI element is 2 /, 'the same index as the unmasked trailer\'s');
  assert.deepEqual(meta['cua/observation'], {focusedIndex: 2, focusedRole: 'AXButton'});
  Object.assign(tree, {focused: null, timings: {totalMs: 1, focusRead: 'AXError -25212'}});
  await call(() => app.getAXState({emit: false}));
  assert.deepEqual(meta['cua/observation'], {focusRead: 'AXError -25212', focusedIndex: null});
});

test('an element click\'s plan rides as cua/elementClick on its result, and stands on no other call', async t => {
  const record = {plan: 'action', action: 'AXPress', reason: 'advertised', hit: 'element', hitTest: 'application'};
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => ({meta: {...INPUT_META, elementClick: record}})}});
  const {app} = await getApp('TextEdit');
  assert.equal(meta['cua/elementClick'], null);
  await call(() => app.click(1));
  assert.deepEqual(meta['cua/elementClick'], record);
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/elementClick'], null, 'reset by the next call');
});

test('a coordinate click\'s placement rides as cua/coordinateClick on its result, and stands on no other call', async t => {
  const point = (x, y) => ({x, y});
  const record = {screenshotPoint: point(120, 168), windowPoint: point(60, 84), postedLocation: point(200, 184), postedWindowLocation: point(60, 84),
    windowFrame: {x: 140, y: 100, width: 720, height: 560}, frameBeforePost: {x: 140, y: 100, width: 720, height: 560}};
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => ({meta: {...INPUT_META, coordinateClick: record}})}});
  const {app} = await getApp('TextEdit');
  assert.equal(meta['cua/coordinateClick'], null);
  await call(() => app.click([120, 168]));
  assert.deepEqual(meta['cua/coordinateClick'], record);
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/coordinateClick'], null, 'reset by the next call');
});

test('#288: a click\'s establishment of a page tree not yet seen rides as cua/pointerEstablish, on a refusal too', async t => {
  const record = {ms: 312.5, webAreaFound: true, rehits: 9};
  const refusal = "Google Chrome for Testing's web page does not accept a background click; use a dedicated desktop, or ask the person to bring Google Chrome for Testing forward";
  let refuse = false;
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => {
    if (refuse) throw new EngineFailure(-10005, refusal, 'backgroundClickRefused', {meta: {...INPUT_META, pointerEstablish: record}});
    return {meta: {...INPUT_META, pointerEstablish: record}};
  }}});
  const {app} = await getApp('TextEdit');
  await call(() => app.click([120, 168]));
  assert.deepEqual(meta['cua/pointerEstablish'], record);
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/pointerEstablish'], null, 'reset by the next call');
  refuse = true;
  await assert.rejects(call(() => app.click([120, 168])));
  assert.deepEqual(meta['cua/pointerEstablish'], record);
});

test('#296: the stale-point guard\'s verdict rides as cua/stalePoint, and its refusal reaches the model with its sentence, name and meta', async t => {
  const kept = {verdict: 'kept', reason: 'nonInteractiveHit', identity: 'handle', recordedRole: 'AXButton', hitRole: 'AXStaticText', ms: 0.912};
  const refused = {verdict: 'refused', reason: 'frameMoved', identity: 'handle', recordedRole: 'AXButton', hitRole: 'AXButton', ms: 0.4};
  const sentence = 'The screen changed since the screenshot: the AXButton "Reload" it showed at this point has moved away from it. Nothing was sent. Call getScreenshot for a new screenshot, then give the coordinates in its pixels.';
  let refuse = false;
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => {
    if (refuse) throw new EngineFailure(-10005, sentence, 'screenChangedSinceScreenshot', {meta: {...INPUT_META, startedAt: null, endedAt: null, stalePoint: refused}});
    return {meta: {...INPUT_META, stalePoint: kept}};
  }}});
  const {app} = await getApp('TextEdit');
  await call(() => app.click([120, 168]));
  assert.deepEqual(meta['cua/stalePoint'], kept);
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/stalePoint'], null, 'reset by the next call');
  refuse = true;
  await assert.rejects(call(() => app.click([918, 188])), error => {
    assert.equal(error.message, `Computer Use server error -10005: ${sentence}`, 'the whole sentence');
    assert.equal(error.errorName, 'screenChangedSinceScreenshot');
    return true;
  });
  assert.deepEqual(meta['cua/stalePoint'], refused);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: null, endedAt: null}, 'nothing posted');
});

test('#453: an overlay row\'s click rides as cua/overlayClick, carried or with #452\'s refusal standing, reset by the next call', async t => {
  const carried = {window: 49, by: 'axHit', kind: 'omniboxPopup', route: 'action', confirmed: true, polls: 3, ms: 41.2,
    row: {role: 'AXStaticText', frame: [100, 100, 426, 40]}};
  const refused = {window: 49, by: 'axHit', kind: 'appKitPopover', refused: 'partlyRecorded', row: {role: 'AXButton', frame: [100, 100, 13, 13]},
    refusedBy: {role: 'AXButton', reason: 'childrenUnread'}};
  const sentence = 'Google Chrome has a window of its own over the one the screenshot showed at this point (a suggestion list, popup or panel), and a click here would reach the window under it, not what the screenshot shows. Nothing was sent. Use keys instead (the arrow keys and Return for a suggestion list, Escape to close it), or call getAXState() and click an element it lists.';
  let refuse = false;
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => {
    if (refuse) throw new EngineFailure(-10005, sentence, 'appWindowOverPoint', {meta: {...INPUT_META, inputRoute: null, startedAt: null, endedAt: null, overlayClick: refused}});
    return {meta: {...INPUT_META, inputRoute: 'action', overlayClick: carried}};
  }}});
  const {app} = await getApp('TextEdit');
  await call(() => app.click([300, 120]));
  assert.deepEqual(meta['cua/overlayClick'], carried);
  assert.equal(meta['cua/inputRoute'], 'action');
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/overlayClick'], null, 'reset by the next call');
  refuse = true;
  await assert.rejects(call(() => app.click([300, 120])), error => error.errorName === 'appWindowOverPoint');
  assert.deepEqual(meta['cua/overlayClick'], refused);
});

test('#538: a pointer refused in the key-focus-only state rides as cua/pointerRefusal, with its sentence and name, reset by the next call', async t => {
  const record = {reason: 'keyFocusOnly', frontmostPid: 501, keyFocusPid: 777, keyFocusIsTarget: true};
  const sentence = 'Another app is in front of TextEdit while TextEdit holds keyboard focus, so nothing was sent: a click sent now could bring TextEdit\'s window over the person\'s. Act on TextEdit through its elements\' own actions (performSecondaryAction, setValue) or keys (typeText, pressKey), or ask the person to bring TextEdit to the front.';
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => {
    throw new EngineFailure(-10005, sentence, 'backgroundClickRefused', {meta: {...INPUT_META, startedAt: null, endedAt: null, pointerRefusal: record}});
  }}});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.click([300, 120])), error => {
    assert.equal(error.message, `Computer Use server error -10005: ${sentence}`);
    assert.equal(error.errorName, 'backgroundClickRefused');
    return true;
  });
  assert.deepEqual(meta['cua/pointerRefusal'], record);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: null, endedAt: null}, 'nothing posted');
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/pointerRefusal'], null, 'reset by the next call');
});

test('#328: a scroll\'s confirmation rides as cua/scroll, its at-end note reaches the tool result\'s text, and scrollUnconfirmed and the out-of-screenshot refusal reach the model with their sentence, name and meta', async t => {
  const moved = {container: 'scrollArea', outcome: 'moved', moved: 120, by: 'content', polls: 3, readMs: 4.1, ms: 49.2, walked: 61};
  const atEnd = {container: 'scrollArea', outcome: 'atEnd', atEnd: true, endBefore: true, barBefore: 1, polls: 0, readMs: 3, ms: 3.2, walked: 40};
  const unconfirmed = {container: null, outcome: 'unconfirmed', polls: 0, readMs: 0.3, ms: 0.5};
  const endNote = 'What is at that point in TextEdit is already scrolled as far down as it goes.';
  const unsent = 'The scroll was sent to TextEdit, but nothing at that point was seen to move. Observe the app (take a screenshot or call getAXState()) before scrolling again.';
  const outside = 'The point (600, 2000) lies outside the screenshot, which is 1220 × 860 pixels. Give a point inside it: x from 0 to 1219 and y from 0 to 859.';
  let answer = 'moved';
  const {getApp, call, meta, record} = await session(t, {handlers: {'execute:scroll': () => {
    if (answer === 'moved') return {meta: {...INPUT_META, scroll: moved}};
    if (answer === 'atEnd') return {meta: {...INPUT_META, scroll: atEnd}, note: endNote};
    if (answer === 'outside') throw new EngineFailure(-10005, outside, 'pointOutsideScreenshot', {meta: {...INPUT_META, inputRoute: null, startedAt: null, endedAt: null}});
    throw new EngineFailure(-10005, unsent, 'scrollUnconfirmed', {meta: {...INPUT_META, scroll: unconfirmed}});
  }}});
  const {app} = await getApp('TextEdit');
  await call(() => app.scroll([300, 400], 'down', 1));
  assert.deepEqual(meta['cua/scroll'], moved);
  assert.deepEqual(record.items, [], 'no note for a move');
  answer = 'atEnd';
  await call(() => app.scroll([300, 400], 'down', 1));
  assert.deepEqual(meta['cua/scroll'], atEnd);
  assert.deepEqual(record.items, [endNote]);
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/scroll'], null, 'reset by the next call');
  answer = 'unconfirmed';
  await assert.rejects(call(() => app.scroll([300, 400], 'down', 1)), error => {
    assert.equal(error.message, `Computer Use server error -10005: ${unsent}`, 'the whole sentence');
    assert.equal(error.errorName, 'scrollUnconfirmed');
    return true;
  });
  assert.deepEqual(meta['cua/scroll'], unconfirmed);
  answer = 'outside';
  await assert.rejects(call(() => app.scroll([600, 2000], 'down', 1)), error => error.errorName === 'pointOutsideScreenshot' && error.message.endsWith(outside));
  assert.equal(meta['cua/scroll'], null);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: null, endedAt: null}, 'nothing posted');
});

test('#354: type_text\'s read-back rides as cua/typeReadback, typeUnconfirmed reaches the model with its excerpt, and press_key says its effect is unconfirmed', async t => {
  const confirmed = {confirmed: true, snapshotMs: 1.2, pollMs: 21.4, reads: 3};
  const mismatch = {confirmed: false, reason: 'valueMismatch', snapshotMs: 1.1, pollMs: 1003.2, reads: 201, expectedLength: 8, actualLength: 10};
  const sentence = 'The text was typed, but the field does not read as expected, so it is not confirmed and some or all of it may have gone in. Observe the field with getAXState() before going on, then use setValue to put it right; do not type the text again. From character 1, expected "word  is"; the field reads "word. . is". The expected text is 8 characters long, the field\'s 10.';
  let answer = 'confirmed';
  const {getApp, call, meta} = await session(t, {handlers: {
    'execute:type_text': () => {
      if (answer === 'confirmed') return {meta: {...INPUT_META, inputRoute: "2'", entered: 3, typeReadback: confirmed}};
      throw new EngineFailure(-10005, sentence, 'typeUnconfirmed', {meta: {...INPUT_META, inputRoute: "2'", entered: 4, typeReadback: mismatch}});
    },
    'execute:press_key': () => ({meta: {...INPUT_META, inputRoute: "2'", keyEffect: 'unconfirmed'}}),
  }});
  const {app} = await getApp('TextEdit');
  await call(() => app.typeText('abc'));
  assert.deepEqual(meta['cua/typeReadback'], confirmed);
  assert.equal(meta['cua/keyEffect'], null);
  answer = 'mismatch';
  await assert.rejects(call(() => app.typeText('  is')), error => {
    assert.equal(error.message, `Computer Use server error -10005: ${sentence}`, 'the whole sentence, the excerpt included');
    assert.equal(error.errorName, 'typeUnconfirmed');
    return true;
  });
  assert.deepEqual(meta['cua/typeReadback'], mismatch);
  assert.equal(meta['cua/entered'], 4);
  await call(() => app.pressKey('super+a'));
  assert.equal(meta['cua/keyEffect'], 'unconfirmed');
  assert.equal(meta['cua/typeReadback'], null, 'reset by the next call');
});

test('#414: a password field\'s length confirmation rides as cua/typeReadback with its strength and its note reaches the tool result\'s text; a plain confirmation adds no text', async t => {
  const lengthNote = 'Typed into a password field, confirmed by its length only: the field took exactly as many characters as were typed, in place of any selected text, so none was dropped or added. A password field\'s characters are never read, so whether they are the right ones is not confirmed: a keyboard layout, an input method or the page itself can change what goes in.';
  const byLength = {confirmed: true, snapshotMs: 0.4, secure: true, confirmation: 'length'};
  const exact = {confirmed: true, snapshotMs: 1.2, pollMs: 21.4, reads: 3};
  let field = 'password';
  const {getApp, call, meta, record} = await session(t, {handlers: {
    'execute:type_text': () => (field === 'password'
      ? {meta: {...INPUT_META, inputRoute: "2'", entered: 4, typeReadback: byLength}, note: lengthNote}
      : {meta: {...INPUT_META, inputRoute: "2'", entered: 3, typeReadback: exact}}),
  }});
  const {app} = await getApp('TextEdit');
  await call(() => app.typeText('pass'));
  assert.deepEqual(meta['cua/typeReadback'], byLength);
  assert.deepEqual(record.items, [lengthNote], 'what a length proves, and what it cannot, in the text the model reads');
  field = 'text';
  await call(() => app.typeText('abc'));
  assert.deepEqual(meta['cua/typeReadback'], exact, 'a plain field\'s exact read-back names no strength');
  assert.deepEqual(record.items, [lengthNote], 'and adds no text');
});

test('#587, #590: a type_text into a focused element that is not a text field answers with its note in the tool result\'s text, and a failed read\'s record rides as cua/typeReadback', async t => {
  const unreadNote = 'The text was typed, but the focused element is not a text field, so the text could not be read back to confirm it. Observe the app (take a screenshot or call getAXState()) before relying on it or typing it again.';
  const notTextField = {confirmed: false, reason: 'notTextField', snapshotMs: 0.3, pollMs: 0, reads: 0};
  const readFailure = {phase: 'poll', read: 'role', axError: -25204, retries: 2, msSinceLastKey: 230.4, role: 'AXTextArea'};
  const unreadable = {confirmed: false, reason: 'fieldUnreadable', snapshotMs: 1.1, pollMs: 230.4, reads: 0, readFailure};
  let target = 'outline';
  const {getApp, call, meta, record} = await session(t, {handlers: {
    'execute:type_text': () => {
      if (target === 'outline') return {meta: {...INPUT_META, inputRoute: "2'", entered: 4, typeReadback: notTextField}, note: unreadNote};
      throw new EngineFailure(-10005, 'The text was typed, but the field\'s text could not be read back, so it is not confirmed and some or all of it may have gone in. Observe the field with getAXState() before going on, then use setValue to put it right; do not type the text again.',
        'typeUnconfirmed', {meta: {...INPUT_META, inputRoute: "2'", entered: 3, typeReadback: unreadable}});
    },
  }});
  const {app} = await getApp('Finder');
  await call(() => app.typeText('Docs'));
  assert.deepEqual(meta['cua/typeReadback'], notTextField);
  assert.deepEqual(record.items, [unreadNote], 'the note in the text the model reads');
  target = 'field';
  await assert.rejects(call(() => app.typeText('abc')), /could not be read back/);
  assert.deepEqual(meta['cua/typeReadback'], unreadable, 'the failed read named, never its value');
});

test('#374: a Show Menu\'s confirmation rides as cua/menu, and menuUnconfirmed reaches the model with its sentence, name and meta', async t => {
  const seen = {seen: 'ancestor', openBefore: 0, polls: 2, ms: 21.4};
  const unseen = {seen: null, openBefore: 1, polls: 51, ms: 1000.2, actionError: -25204};
  const unconfirmed = 'The Show Menu action was sent to TextEdit, but no menu was seen to open within 1 s. TextEdit may have shown a menu of its own that accessibility does not expose (a web page\'s own menu, for one), or ignored the request. Observe the app (take a screenshot or call getAXState()) before any retry, and never retry blindly.';
  const actionMeta = {...INPUT_META, inputRoute: 1, activationGuardMs: undefined, pointUnconfirmed: undefined};
  let shown = true;
  const {getApp, call, meta} = await session(t, {handlers: {'execute:perform_secondary_action': () => {
    if (shown) return {meta: {...actionMeta, menu: seen}};
    throw new EngineFailure(-10005, unconfirmed, 'menuUnconfirmed', {meta: {...actionMeta, menu: unseen}});
  }}});
  const {app} = await getApp('TextEdit');
  await call(() => app.performSecondaryAction(2, 'Show Menu'));
  assert.deepEqual(meta['cua/menu'], seen);
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/menu'], null, 'reset by the next call');
  shown = false;
  await assert.rejects(call(() => app.performSecondaryAction(2, 'Show Menu')), error => {
    assert.equal(error.message, `Computer Use server error -10005: ${unconfirmed}`, 'the whole sentence');
    assert.equal(error.errorName, 'menuUnconfirmed');
    return true;
  });
  assert.deepEqual(meta['cua/menu'], unseen);
  assert.deepEqual(meta['cua/actionInterval'], {startedAt: 1000, endedAt: 1042}, 'the action was sent');
});

test('a control build\'s variant rides in cua/nativeEngine, on its results and its input errors alike', async t => {
  const {getApp, call, meta} = await session(t, {identity: {engineVersion: '0.2.0', build: 'b1', variant: 'control-no-inert-click'},
    handlers: {'execute:press_key': () => { throw new EngineFailure(-10005, 'activationFailed', 'activationFailed', {meta: INPUT_META}); }}});
  const {app} = await getApp('TextEdit');
  const control = {engine: 'cua', version: '0.2.0', build: 'b1', variant: 'control-no-inert-click'};
  assert.deepEqual(meta['cua/nativeEngine'], control);
  await assert.rejects(call(() => app.pressKey('super+l')));
  assert.deepEqual(meta['cua/nativeEngine'], control);
});

test('an observation of a minimized window carries no screenshot and its meta says why; the next observation clears it', async t => {
  const {getApp, call, meta, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  assert.equal(meta['cua/screenshotOmitted'], null);
  const tree = trees.get(APPS.TextEdit.appPath);
  const shown = tree.screenshot;
  Object.assign(tree, {screenshot: null, screenshotOmitted: 'windowMinimized'});
  const state = await call(() => app.getAXStateAndScreenshot({emit: false}));
  assert.equal(state.screenshot, undefined, 'the facade returns the state alone');
  assert.equal(meta['cua/screenshotOmitted'], 'windowMinimized');
  await assert.rejects(call(() => app.getScreenshot({emit: false})), {message: `Screenshot unavailable for ${APPS.TextEdit.appPath}.`});
  assert.equal(meta['cua/screenshotOmitted'], 'windowMinimized', 'getScreenshot\'s refusal is the facade\'s; the meta says why');
  Object.assign(tree, {screenshot: shown, screenshotOmitted: undefined});
  await call(() => app.getAXState({emit: false}));
  assert.equal(meta['cua/screenshotOmitted'], null);
});

test('#367: a window off screen or on another Space: the state says so in one line and getScreenshot names the reason; back on screen, both are as before', async t => {
  const {getApp, call, meta, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  const tree = trees.get(APPS.TextEdit.appPath);
  const shown = {screenshot: tree.screenshot, window: tree.window};
  // On screen: the text and the screenshot as ever, pinned byte for byte.
  const before = await call(() => app.getAXState({emit: false, disableDiffing: true}));
  assert.equal(before, 'Window: "Untitled", App: TextEdit.\n0 standard window Untitled, Secondary Actions: Raise\n\t1 button OK\n\t2 button Cancel\n');
  assert.deepEqual([...await call(() => app.getScreenshot({emit: false}))], [0xff, 0xd8, 0xff, 0xd9]);

  for (const [placement, omitted, reason] of [
    ['offScreen', 'windowOffScreen', 'the window is off screen, outside every display. Ask the user to move it onto a display.'],
    ['anotherSpace', 'windowOnAnotherSpace', 'the window is on another Space. Ask the user to bring it here or switch to its Space.'],
  ]) {
    Object.assign(tree, {screenshot: null, screenshotOmitted: omitted, window: {...shown.window, placement}});
    const state = await call(() => app.getAXState({emit: false, disableDiffing: true}));
    assert.equal(state, `${before}${WINDOW_PLACEMENT[placement].line}\n`, 'one line after the tree');
    assert.equal(meta['cua/screenshotOmitted'], omitted);
    await assert.rejects(call(() => app.getScreenshot({emit: false})), {message: `Screenshot unavailable for ${APPS.TextEdit.appPath}: ${reason}`});
    const both = await call(() => app.getAXStateAndScreenshot({emit: false}));
    assert.equal(both.screenshot, undefined, 'the combined observation returns the state alone');
    assert.ok(both.state.includes(WINDOW_PLACEMENT[placement].line), 'its diff keeps the line');
  }

  Object.assign(tree, {...shown, screenshotOmitted: undefined});
  assert.equal(await call(() => app.getAXState({emit: false, disableDiffing: true})), before, 'back on screen: byte for byte as before');
  assert.deepEqual([...await call(() => app.getScreenshot({emit: false}))], [0xff, 0xd8, 0xff, 0xd9]);
  assert.equal(meta['cua/screenshotOmitted'], null);
});

// #659: an app running with no window, as the engine observes it (Windowless.swift): its menu bar alone, the header naming
// no window and one line naming the remedy; getScreenshot fails naming the reason; the meta says why there is no image.
test('#659: an app with no window: the state is its menu bar with the no-window line, getScreenshot names the reason, a window back is as before', async t => {
  const {getApp, call, meta, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  const tree = trees.get(APPS.TextEdit.appPath);
  const shown = {...tree};
  const before = await call(() => app.getAXState({emit: false, disableDiffing: true}));
  Object.assign(tree, {nodes: [], menuBar: [node('mb', 0, 'AXMenuBar'), node('m1', 1, 'AXMenuBarItem', {title: 'File', actions: ['AXCancel', 'AXPress', 'AXPick']})],
    screenshot: null, screenshotOmitted: 'noWindow', window: {title: null, frame: null, pid: shown.window.pid, placement: 'noWindow'}});
  const state = await call(() => app.getAXState({emit: false, disableDiffing: true}));
  assert.equal(state, `Window: none, App: TextEdit.\n3 menubar\n\t4 File\n${noWindowLine('TextEdit')}\n`);
  assert.equal(meta['cua/screenshotOmitted'], 'noWindow');
  await assert.rejects(call(() => app.getScreenshot({emit: false})),
    {message: `Screenshot unavailable for ${APPS.TextEdit.appPath}: it has no open window. Open one through its menu bar (getAXState lists it), then observe again.`});
  const both = await call(() => app.getAXStateAndScreenshot({emit: false}));
  assert.equal(both.screenshot, undefined, 'the combined observation returns the state alone');
  Object.assign(tree, {...shown, screenshotOmitted: undefined});
  // A window again: as before, its elements under new indexes (the ones the window had were retired with it).
  assert.equal(await call(() => app.getAXState({emit: false, disableDiffing: true})), before.replace('0 standard', '5 standard').replace('1 button', '6 button').replace('2 button', '7 button'));
  assert.equal(meta['cua/screenshotOmitted'], null);
  assert.deepEqual([...await call(() => app.getScreenshot({emit: false}))], [0xff, 0xd8, 0xff, 0xd9]);
});

test('a declined app fails "Computer Use was not approved to use <app>" with nothing observed; a forbidden one the vendor\'s sentence with nothing asked', async t => {
  const declined = await session(t, {answer: () => ({action: 'decline', content: null, _meta: null})});
  await assert.rejects(declined.getApp('TextEdit'), {message: 'Computer Use was not approved to use TextEdit: the client declined the approval request; it is not asked again on this connection.'});
  assert.equal(declined.meta['cua/engineMs'], null, 'the policy\'s resolve_app is not the declined call\'s round trip');
  await assert.rejects(declined.getApp('TextEdit'), {message: 'Computer Use was not approved to use TextEdit: it was declined earlier on this connection, so it was not asked again.'}, 'the repeat names the connection\'s memory (#216)');
  assert.deepEqual(declined.engine.executes().map(p => p.method), ['resolve_app'], 'nothing past the policy');
  assert.equal(declined.record.asked.length, 1, 'the decline is remembered for the connection');

  const forbidden = await session(t, {handlers: {'execute:resolve_app': () => {
    throw new EngineFailure(-10006, 'Computer Use is not allowed to use the app \'com.apple.keychainaccess\' for safety reasons.', 'appNotAllowed');
  }}});
  await assert.rejects(forbidden.getApp('Keychain Access'), {message: 'Computer Use is not allowed to use the app \'com.apple.keychainaccess\' for safety reasons.'});
  assert.equal(forbidden.record.elicitations.length, 0);
});

test('the untrusted engine: its Accessibility permissionsPending reaches the model with the grant\'s steps and rides as cua/permission; the grant applies without a restart', async t => {
  const sentence = `${grantSteps(ENGINE_GRANTS[0], '/approved/cua Engine.app')}, then retry.`;
  let granted = false;
  const {getApp, call, meta, engine, sky} = await session(t, {handlers: {'execute:get_app_state': () => {
    if (!granted) throw new EngineFailure(-10014, sentence, 'permissionsPending', {meta: {permission: 'accessibility'}});
    return scene(APPS.TextEdit);
  }}});
  await assert.rejects(getApp('TextEdit'), {message: `Computer Use server error -10014: ${sentence}`});
  assert.equal(meta['cua/permission'], 'accessibility');
  assert.equal(meta['cua/actionInterval'], null, 'an observation\'s error carries no input meta');
  granted = true;
  await getApp('TextEdit');
  assert.equal(meta['cua/permission'], null, 'the marker does not stand on the next result');
  assert.equal(engine.received.some(r => r.method === 'shutdown'), false);
  await call(() => sky.list_apps());
  assert.equal(meta['cua/permission'], null);
});

test('an input\'s permissionsPending carries cua/permission beside its input meta', async t => {
  const sentence = `${grantSteps(ENGINE_GRANTS[0], '/approved/cua Engine.app')}, then retry.`;
  const {getApp, call, meta} = await session(t, {handlers: {'execute:click': () => {
    throw new EngineFailure(-10014, sentence, 'permissionsPending', {meta: {...INPUT_META, permission: 'accessibility'}});
  }}});
  const {app} = await getApp('TextEdit');
  await assert.rejects(call(() => app.click(1)), {message: `Computer Use server error -10014: ${sentence}`});
  assert.equal(meta['cua/permission'], 'accessibility');
  assert.equal(meta['cua/inputRoute'], INPUT_META.inputRoute);
});

test('Screen Recording: no text-only fallback, its marker rides on each refusal, busy repeats the guidance, and the next screenshot once free relaunches the engine once', async t => {
  const sentence = `${grantSteps(ENGINE_GRANTS[1], '/approved/cua Engine.app')}; a relaunch of the engine is pending before screenshots can use it. Retry after granting it.`;
  let granted = true;
  let busy = true;
  const s = await session(t, {handlers: {
    'execute:get_app_state': () => {
      if (!granted) throw new EngineFailure(-10014, sentence, 'permissionsPending', {meta: {permission: 'screenRecording'}});
      return scene(APPS.TextEdit);
    },
    shutdown: () => {
      if (busy) throw new EngineFailure(-10005, 'busy', 'busy', {connections: 1});
      setImmediate(() => s.engine.stop());
      return {};
    },
  }});
  const {app} = await s.getApp('TextEdit');
  granted = false;
  await assert.rejects(s.call(() => app.getAXState({emit: false})), {message: `Computer Use server error -10014: ${sentence}`});
  assert.equal(s.meta['cua/permission'], 'screenRecording');
  assert.equal(s.engine.received.some(r => r.method === 'shutdown'), false, 'the first failure does not restart the engine');
  assert.ok(appStates(s.engine).every(request => request.args.includeScreenshot === true), 'a text observation still asks for the capture');
  await assert.rejects(s.call(() => app.getScreenshot()), {message: `Computer Use server error -10014: ${sentence}`});
  assert.equal(s.meta['cua/permission'], 'screenRecording', 'busy repeats the marker too');
  assert.equal(appStates(s.engine).length, 2, 'busy never observes again on the engine that failed');
  busy = false;
  let launches = 0;
  s.nodeRepl.launchServices.openApplication = async ({applicationPath}) => {
    assert.equal(applicationPath, s.nodeRepl.env.CUA_ENGINE_APP);
    launches++;
    await startFakeEngine(t, join(s.dir, 'engine.sock'), {identity: ENGINE, handlers: {
      'execute:get_app_state': () => scene(APPS.TextEdit, {lineage: 'after-relaunch', screenshot: {url: pathToFileURL(s.shot).href, width: 600, height: 400, scale: 1}}),
    }});
  };
  await s.call(() => app.getScreenshot());
  assert.equal(launches, 1);
  assert.equal(s.meta['cua/permission'], null);
  assert.equal(s.meta['cua/nativeEngine'].build, 'b1');
});

test('the kept identity: a new pid drops it so the next call resolves again; a new bundle is never shown, the call redone once; a vanished app is resolved again', async t => {
  let pid = 501;
  let bundle = 'com.apple.TextEdit';
  const {getApp, call, engine, record} = await session(t, {handlers: {
    'execute:resolve_app': () => ({...APPS.TextEdit, pid}),
    'execute:get_app_state': () => { const tree = scene(APPS.TextEdit, {lineage: `L-${pid}`}); return {...tree, app: {...tree.app, pid, bundleIdentifier: bundle}}; },
    'execute:click': () => { throw new EngineFailure(-10007, 'Running application not found: TextEdit', 'runningApplicationNotFound'); },
  }});
  const resolves = () => engine.executes().filter(p => p.method === 'resolve_app').length;
  const {app} = await getApp('TextEdit');
  await call(() => app.getAXState({emit: false}));
  assert.equal(resolves(), 2, 'one resolution per app string: the name, then the bound path');
  pid = 777;   // the app relaunched: the same bundle at the same path, a new process
  assert.ok((await call(() => app.getAXState({emit: false}))).startsWith('Window: "Untitled", App: TextEdit.\n3 '),
    'the observation stands, a new lineage in full, numbered on from the last index issued (#708)');
  assert.equal(resolves(), 2);
  await call(() => app.getAXState({emit: false}));
  assert.equal(resolves(), 3, 'the pid moved, so the kept identity was dropped and the path resolved again');

  bundle = 'io.example.impostor';
  await assert.rejects(call(() => app.getAXState({emit: false})), /could not observe .*TextEdit\.app: the app it names changed during the call; retry/);
  assert.equal(appStates(engine).length, 6, 'observed, discarded, and redone once');
  assert.equal(resolves(), 4, 'the redo resolved again');
  bundle = 'com.apple.TextEdit';
  await call(() => app.getAXState({emit: false}));
  const before = resolves();
  // The relaunched app's lineage numbered on from 3 (#708): the first process's index 1 names nothing now.
  await assert.rejects(call(() => app.click(1)), {message: `Computer Use server error -10005: ${NO_LONGER_VALID}`});
  await assert.rejects(call(() => app.click(4)), /Running application not found/);
  await call(() => app.getAXState({emit: false}));
  assert.equal(resolves(), before + 1, 'the engine reported the app gone: resolved again');
  assert.ok(record.elicitations.length >= 9, 'and every call asked');
});

test('a secret typed through the wrapper reaches the engine concealed; the engine\'s concealedInputUnavailable is the wrapper\'s own sentence, unchanged', async t => {
  const {getApp, call, engine} = await session(t, {secrets: {WORK_PASSWORD: 'hunter2-value'}, handlers: {'execute:type_text': ({args}) => {
    // The engine's refusal before anything is entered, with its record that nothing was posted (#602).
    if (args.concealed) throw new EngineFailure(-10005, 'Concealed text is keyed only under a reliable Latin input source.', 'concealedInputUnavailable', {meta: {...INPUT_META, startedAt: null, endedAt: null, beforeInput: true}});
    return {meta: INPUT_META};
  }}});
  const {app} = await getApp('TextEdit');
  const error = await call(() => app.typeText('{{secret:WORK_PASSWORD}}')).then(() => assert.fail('expected a refusal'), e => e);
  assert.match(error.message, /^cua: type_text with secret "WORK_PASSWORD" was refused and nothing was entered: /);
  assert.ok(!error.message.includes('hunter2-value'));
  const sent = engine.executes().at(-1);
  assert.deepEqual([sent.method, sent.args.concealed, sent.args.text], ['type_text', true, 'hunter2-value']);
});

test('list_apps: no policy, the tool surface naming no app, the vendor\'s row shape', async t => {
  const {sky, call, meta, record, engine} = await session(t);
  // #659: cua's windowsOnScreen passes, 0 included; any other key the engine sends does not.
  assert.deepEqual(await call(() => sky.list_apps()), [{id: 'com.apple.TextEdit', displayName: 'TextEdit', isRunning: true, windowsOnScreen: 0}, {id: 'io.example.old', displayName: 'Old', isRunning: false, lastUsedDate: 1.5, useCount: 2}]);
  assert.deepEqual(meta['codex/toolSurface'], {app: null, kind: 'computerUse'});
  assert.deepEqual(meta['cua/nativeEngine'], {engine: 'cua', version: '0.2.0', build: 'b1'});
  assert.equal(record.elicitations.length, 0);
  assert.deepEqual(record.suspendedAt.list_apps, [false]);
  assert.deepEqual(engine.executes().map(p => p.method), ['list_apps']);
});

test('#216: cua/approval is per call: a list_apps after an app-scoped call in the same execution carries null, not the earlier approval', async t => {
  const {sky, call, meta} = await session(t);
  let approved;
  await call(async () => {
    await sky.get_app_state({app: 'TextEdit', disableDiff: true});
    approved = meta['cua/approval'];
    await sky.list_apps();
  });
  assert.equal(approved?.action, 'accept', 'the app-scoped call carried its approval');
  assert.equal(meta['cua/approval'], null, 'list_apps reset it');
});

test('Chrome: the tool surface carries the vendor\'s Chrome flag, and the approval is high risk with the subtitle', async t => {
  const {getApp, meta, record} = await session(t);
  await getApp('Chrome');
  assert.equal(meta['codex/computerUseChrome'], true);
  assert.equal(record.asked[0].meta.riskLevel, 'high');
  assert.match(record.asked[0].meta.subtitle, /^Allowing Computer Use to use this app introduces new risks/);
});

// The agent cursor (#235's spec, "Lifecycle and identity", Interfaces): the session's cursor request is made from the
// three variables the launcher put in the worker's environment, sent on the service's own connection at connect, and
// end_task's turn-ended hook hides it and closes the connection (#237).
test('the cursor request the service sends for each environment: the label, a #rrggbb colour, and CUA_CURSOR=0\'s off switch', () => {
  assert.deepEqual(cursorParams({}), {enabled: true});
  assert.deepEqual(cursorParams({CUA_CURSOR_LABEL: 'Research', CUA_CURSOR_COLOR: '#2f6feb'}), {label: 'Research', color: '#2f6feb', enabled: true});
  assert.deepEqual(cursorParams({CUA_CURSOR_LABEL: 'linux171', CUA_CURSOR_COLOR: '#8250df', CUA_CURSOR: '0'}), {label: 'linux171', color: '#8250df', enabled: false});
  assert.deepEqual(cursorParams({CUA_CURSOR_LABEL: '', CUA_CURSOR_COLOR: 'blue', CUA_CURSOR: '1'}), {enabled: true}, 'what is not a label or a colour is not sent');
  assert.deepEqual(cursorParams(undefined), {enabled: true});
});

// The service as the trusted worker makes it: its own client, from CUA_ENGINE_APP (a fixture bundle with the engine's
// Info.plist), the socket beside it, and the turn-ended hook it registers.
async function ownService(t, env, {handlers = {}} = {}) {
  const s = shortScratch('cua-esc-');
  t.after(s.cleanup);
  const app = join(s.dir, 'cua Engine.app');
  mkdirSync(join(app, 'Contents'), {recursive: true});
  writeFileSync(join(app, 'Contents', 'Info.plist'), infoPlist({version: '0.2.0', build: 'b1'}));
  const engine = await startFakeEngine(t, join(s.dir, 'engine.sock'), {identity: ENGINE, handlers: {
    'execute:list_apps': () => [], cursor: () => ({cursor: 'on', reason: null}), ...handlers}});
  const hooks = [];
  const nodeRepl = {env: {CUA_ENGINE_APP: app, ...env}, nativePipe: nativePipe(), launchServices: {openApplication: async () => assert.fail('no launch')},
    setResponseMeta: () => {}, withSuspendedTimeout: fn => fn(), addTurnEndedHandler: hook => { hooks.push(hook); return () => {}; }};
  const service = createService({nodeRepl});
  const turnEnded = () => Promise.all(hooks.map(hook => hook.run({session_id: 's', turn_id: 't'})));
  return {service, engine, hooks, turnEnded};
}

// Resolves once `check()` holds, polling; fails the test past `ms`.
async function until(check, ms = 2_000) {
  for (const end = Date.now() + ms; !check();) {
    if (Date.now() > end) assert.fail('the condition never held');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

test('the service tells the engine its session\'s cursor at connect, and end_task\'s turn-ended hook hides it, ends the task (#292) and closes the connection (#237)', async t => {
  const {service, engine, hooks, turnEnded} = await ownService(t, {CUA_CURSOR_LABEL: 'linux171', CUA_CURSOR_COLOR: '#8250df'});
  assert.equal(hooks.length, 1);
  assert.ok(Number.isSafeInteger(hooks[0].timeoutMs) && hooks[0].timeoutMs > 0);
  await turnEnded();
  assert.equal(engine.received.length, 0, 'a session that never reached the engine has nothing to hide or close, and connects for neither');
  await service.handleRpc({type: 'execute', method: 'list_apps', args: [{}]});
  assert.equal(engine.sockets.size, 1);
  await turnEnded();
  await until(() => engine.sockets.size === 0);
  assert.deepEqual(engine.received.map(r => [r.method, r.method === 'cursor' ? r.params : r.params?.method ?? null]),
    [['ping', null], ['cursor', {label: 'linux171', color: '#8250df', enabled: true}], ['execute', 'list_apps'], ['cursor', {hide: true}], ['endTask', null]]);
  // The next task's first engine-bound call reconnects, and its end_task closes that connection too.
  assert.deepEqual(await service.handleRpc({type: 'execute', method: 'list_apps', args: [{}]}), []);
  assert.equal(engine.sockets.size, 1);
  assert.deepEqual(engine.received.slice(5).map(r => r.method), ['ping', 'cursor', 'execute']);
  await turnEnded();
  await until(() => engine.sockets.size === 0);
  assert.deepEqual(engine.received.slice(8).map(r => r.method), ['cursor', 'endTask'], 'that task\'s end too');
});

test('the service names its session\'s device mode in the ping (#282): CUA_DESKTOP_MODE, shared when the launch names none', async t => {
  for (const [env, desktop] of [[{}, 'shared'], [{CUA_DESKTOP_MODE: ''}, 'shared'], [{CUA_DESKTOP_MODE: 'dedicated'}, 'dedicated']]) {
    const {service, engine} = await ownService(t, {CUA_CURSOR: '0', ...env});
    await service.handleRpc({type: 'execute', method: 'list_apps', args: [{}]});
    assert.deepEqual(engine.received[0], {...engine.received[0], method: 'ping', params: {clientApiVersion: 'cua-engine-1', desktop}}, JSON.stringify(env));
  }
  const {service, engine} = await ownService(t, {CUA_DESKTOP_MODE: 'kiosk'});
  await assert.rejects(service.handleRpc({type: 'execute', method: 'list_apps', args: [{}]}), {message: 'cua: CUA_DESKTOP_MODE must be shared or dedicated [invalid_setting]'});
  assert.equal(engine.received.length, 0, 'nothing reaches the engine in a mode it was not given');
});

test('#282: the engine\'s background-click refusal and clickUnconfirmed reach the model with their sentence, name and meta', async t => {
  const refusal = "Google Chrome for Testing's web page does not accept a background click; use a dedicated desktop, or ask the person to bring Google Chrome for Testing forward";
  const unconfirmed = 'The click could not be confirmed: it was sent to Example in the background, but it may only have activated the window without reaching what is under the pointer. Observe the app with get_app_state before any retry, and never retry blindly.';
  for (const [name, message, meta] of [['backgroundClickRefused', refusal, {...INPUT_META, startedAt: null, endedAt: null, activationJoin: 'fresh'}],
    ['clickUnconfirmed', unconfirmed, {...INPUT_META, activationClickKind: {kind: 'action', when: 'consumedByAction'}}]]) {
    const {getApp, call, meta: seen} = await session(t, {handlers: {'execute:click': () => { throw new EngineFailure(-10005, message, name, {meta}); }}});
    const {app} = await getApp('TextEdit');
    await assert.rejects(call(() => app.click([10, 20])), error => {
      assert.equal(error.message, `Computer Use server error -10005: ${message}`, 'the whole sentence');
      assert.equal(error.errorName, name);
      return true;
    });
    assert.equal(seen['cua/inputRoute'], meta.inputRoute, name);
    assert.deepEqual(seen['cua/actionInterval'], {startedAt: meta.startedAt, endedAt: meta.endedAt}, `the interval says whether anything was posted: ${name}`);
  }
});

test('#665: a target seen gone after the action rides as cua/targetGone on clickUnconfirmed and valueUnconfirmed, the sentence whole, reset by the next call', async t => {
  const clicked = "The click could not be confirmed: the control was gone from Example's page just after it was pressed. That is often the click's own effect, as a close button removes its tab, but a page re-rendering the control as it was pressed can also leave the click unreached. Observe the app with get_app_state to see what happened before any retry, and never retry blindly.";
  const written = 'The value was sent to Example and accepted, but the field was then replaced by another element, so it could not be read again to confirm the value. That is often the app\'s own response to the value, as a dialog or a new view takes the field\'s place. Observe the app (take a screenshot or call getAXState()) to see what happened before any retry, and never retry blindly.';
  const {getApp, call, meta} = await session(t, {handlers: {
    'execute:click': () => { throw new EngineFailure(-10005, clicked, 'clickUnconfirmed', {meta: {...INPUT_META, targetGone: 'removed'}}); },
    'execute:set_value': () => { throw new EngineFailure(-10005, written, 'valueUnconfirmed', {meta: {...INPUT_META, targetGone: 'replaced'}}); },
  }});
  const {app} = await getApp('TextEdit');
  for (const [name, message, act, gone] of [['clickUnconfirmed', clicked, () => app.click([10, 20]), 'removed'],
    ['valueUnconfirmed', written, () => app.setValue(1, 'x'), 'replaced']]) {
    await assert.rejects(call(act), error => {
      assert.equal(error.message, `Computer Use server error -10005: ${message}`, 'the whole sentence');
      assert.equal(error.errorName, name, 'the code agents key on is kept');
      return true;
    });
    assert.equal(meta['cua/targetGone'], gone, name);
    await call(() => app.getAXState({emit: false}));
    assert.equal(meta['cua/targetGone'], null, 'reset by the next call');
  }
});

test('against an engine without the cursor method the session goes on, and end_task still ends the task and closes the connection, sending no hide', async t => {
  const {service, engine, turnEnded} = await ownService(t, {CUA_CURSOR: '0'}, {handlers: {cursor: undefined}});
  assert.deepEqual(await service.handleRpc({type: 'execute', method: 'list_apps', args: [{}]}), []);
  await turnEnded();
  await until(() => engine.sockets.size === 0);
  assert.deepEqual(engine.received.map(r => r.method), ['ping', 'cursor', 'execute', 'endTask']);
  assert.deepEqual(engine.received[1].params, {enabled: false});
});

test('end_task\'s hook waits at most endTask\'s bound: a hide and an endTask the engine never answers hold it no longer', async t => {
  const {service, engine, turnEnded} = await ownService(t, {CUA_CURSOR_LABEL: 'linux171'}, {handlers: {cursor: ({hide}) => (hide ? NO_REPLY : {cursor: 'on', reason: null}),
    endTask: () => NO_REPLY}});
  await service.handleRpc({type: 'execute', method: 'list_apps', args: [{}]});
  const started = performance.now();
  await turnEnded();
  const waited = performance.now() - started;
  assert.ok(waited < 1_500, `the hook returned within endTask's 1 s bound (${Math.round(waited)} ms), under its own 2 s`);
  await until(() => engine.sockets.size === 0);
});

test('a view (#658): root and depth stay in the service and never send disableDiff, so its indexes are the lineage\'s and a click by one hits that element; past the cap the answer carries the outline', async t => {
  const {getApp, call, engine, trees, sky} = await session(t);
  const {app} = await getApp('TextEdit');
  assert.equal(await call(() => app.getAXState({depth: 0, disableDiffing: true, emit: false})),
    'Window: "Untitled", App: TextEdit.\n0 standard window Untitled, Secondary Actions: Raise (+2)\n');
  assert.equal(await call(() => app.getAXState({root: 2, emit: false})), 'Window: "Untitled", App: TextEdit.\n2 button Cancel\n');
  for (const observe of appStates(engine).slice(1)) assert.deepEqual(Object.keys(observe.args).sort(), ['app', 'includeScreenshot', 'outputDirectory'], 'neither disableDiff nor the view options reach the engine');
  await call(() => app.click(2));
  const click = engine.executes().at(-1);
  assert.deepEqual([click.args.element, click.lineage], ['t2', 'L-TextEdit']);
  await assert.rejects(call(() => app.getAXState({root: 7})), {message: /7 is an invalid element ID/});
  const asked = appStates(engine).length;
  await assert.rejects(call(() => app.getAXState({depth: -1})), {message: 'depth must be a non-negative integer'});
  assert.equal(appStates(engine).length, asked, 'a malformed option is refused before the engine observes');
  const tree = trees.get(APPS.TextEdit.appPath);
  tree.nodes = [win('Untitled'), ...Array.from({length: 600}, (_, i) => button(`b${i}`, `A button whose title says a great deal about item ${i}`))];
  const answer = await call(() => sky.get_app_state({app: APPS.TextEdit.appPath}));
  assert.ok(answer.text.length > 30_000 && !answer.text.includes('[outline:'), `${answer.text.length}`);
  assert.match(answer.outline, /^Window: "Untitled", App: TextEdit\.\n\d+ standard window Untitled, Secondary Actions: Raise \(\+600\)\n\[outline: this observation is \d+ characters, past the 30000 one read prints, so the tree is shown to depth 0,/);
});

test('a view whose root vanished while the engine observed is refused, and no input goes to the app until an observation succeeds (#658)', async t => {
  const {getApp, call, engine, trees} = await session(t);
  const {app} = await getApp('TextEdit');
  const tree = trees.get(APPS.TextEdit.appPath);
  tree.nodes = [win('Untitled'), button('t1', 'OK')];
  const observed = appStates(engine).length;
  await assert.rejects(call(() => app.getAXState({root: 2})), {message: /The element ID is no longer valid/});
  assert.equal(appStates(engine).length, observed + 1, 'the engine observed: index 2 was live before the read');
  const sent = engine.executes().length;
  await assert.rejects(call(() => app.click([5, 5])), {message: /nothing is sent until it is observed again: call getAXState\(\) first\./});
  await assert.rejects(call(() => app.click(1)), {message: /call getAXState\(\) first/});
  assert.equal(engine.executes().length, sent, 'no input reached the engine');
  await assert.rejects(call(() => app.getAXState({root: 2})), {message: /no longer valid/}, 'still gone');
  assert.equal(appStates(engine).length, observed + 2);
  assert.match(await call(() => app.getAXState({emit: false})), /Removed element IDs: 2/, 'the diff is against the last observation shown');
  await call(() => app.click(1));
  assert.deepEqual(engine.executes().at(-1).args.element, 't1');
});
