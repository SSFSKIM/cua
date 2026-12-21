// #712: the index floors (#708; src/services/engine/index-floors.mjs) across a trusted worker replaced partway through
// a cell. A real host (supervisor, kernel and worker over MCP, the sandbox-launcher double) runs cua's macOS facade over
// the real trusted wrapper and engine service, whose client talks to a fake engine on a Unix socket. No app is observed
// or driven; synthetic trees only. Needs Node 24 or later (CUA_NODE); skips visibly otherwise.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CUA_BOOTSTRAP_BANNER} from '../../src/runtime/launch.mjs';
import {INDEX_FLOORS_META} from '../../src/services/engine/index-floors.mjs';
import {TRUSTED_EXIT_SENTENCE} from '../../src/repl-host/supervisor.mjs';
import {node as axNode} from '../native-goldens/builder.mjs';
import {startFakeEngine} from '../helpers/fake-engine.mjs';
import {kernelNode} from './kernel-harness.mjs';
import {startHost, texts} from './supervisor-harness.mjs';

const {node, skip} = kernelNode();
const own = {skip, timeout: 30_000};
const moduleURL = name => JSON.stringify(new URL(name, import.meta.url).href);
const identity = {engineVersion: '0.4.8', build: 'fixture'};
const NO_LONGER_VALID = 'The element ID is no longer valid. Try to get the on-screen content again and see if that resolves the issue.';
const CALC = {appPath: '/System/Applications/Calculator.app', bundleIdentifier: 'com.apple.calculator', displayName: 'Calculator', isRunning: true, pid: 601};
const NOTES = {appPath: '/System/Applications/Notes.app', bundleIdentifier: 'com.apple.Notes', displayName: 'Notes', isRunning: true, pid: 602};
const APPS = [CALC, NOTES];

// A service that ends its worker (as a crash would), so the cell's next request starts a fresh one.
const DIE = `export async function handleRpc() { setTimeout(() => process.exit(7), 20); return new Promise(() => {}); }`;
const SKY = `
  import {createEngineClient} from ${moduleURL('../../src/services/engine/client.mjs')};
  import {createService} from ${moduleURL('../../src/services/engine/service.mjs')};
  import {createSkyService} from ${moduleURL('../../src/services/sky.mjs')};
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.cwd + '/engine.sock', expected: ${JSON.stringify(identity)}});
  const service = createService({nodeRepl, client});
  export const {handleRpc} = createSkyService({platform: 'darwin', cuaEngine: true, loadVendor: async () => service});
`;

const win = title => axNode('t0', 0, 'AXWindow', {roleDescription: 'standard window', title, actions: ['AXRaise']});
const button = (token, title) => axNode(token, 1, 'AXButton', {roleDescription: 'button', title, actions: ['AXPress']});
const text = (token, value) => axNode(token, 1, 'AXStaticText', {roleDescription: 'text', value, valueType: 'string'});
const scene = (app, lineage, nodes) => ({
  app: {bundleIdentifier: app.bundleIdentifier, displayName: app.displayName, appPath: app.appPath, pid: app.pid, catalyst: false},
  window: {title: app.displayName, frame: {x: 0, y: 0, width: 600, height: 400}, pid: app.pid},
  lineage, revision: 1, nodes, menuBar: [], truncated: null, screenshot: null, focused: null, selectedText: null, selectedElements: [], timings: {totalMs: 1},
});

async function host(t) {
  // The engine's to create; the fake engine answers no screenshot, so nothing is written there.
  const shots = join(tmpdir(), 'cua-index-floors-unused');
  const h = await startHost(t, {node, services: {sky: SKY, die: DIE}, trustedPaths: [fileURLToPath(new URL('../../', import.meta.url))],
    capabilities: {elicitation: {}}, onServerRequest: () => ({result: {action: 'accept', content: {}}}),
    env: {CUA_REPL_JS_BANNER: CUA_BOOTSTRAP_BANNER, CUA_REPL_ENABLED_SURFACES: 'computer', CUA_REPL_UNTRUSTED_ENV_ALLOWLIST: 'CUA_REPL_ENABLED_SURFACES',
      CUA_ENGINE_SCREENSHOTS: shots}});
  // The engine's trees: Calculator's first two reads (the first worker's) see the keys; later ones see the view
  // changed (a result line above the keys) on a lineage of its own, the tokens handed out again to other elements.
  let calcReads = 0;
  const tree = app => {
    if (app.appPath !== CALC.appPath) return scene(app, `L-${app.displayName}`, [win(app.displayName), button('t1', 'New'), button('t2', 'Delete')]);
    return ++calcReads <= 2
      ? scene(app, 'L-Calc-1', [win('Calculator'), button('t1', 'Seven'), button('t2', 'Eight')])
      : scene(app, 'L-Calc-2', [win('Calculator'), text('t1', '3'), button('t2', 'Seven'), button('t3', 'Eight')]);
  };
  const engine = await startFakeEngine(t, join(h.cwd, 'engine.sock'), {identity, handlers: {
    'execute:resolve_app': ({args}) => APPS.find(app => [app.displayName, app.appPath, app.bundleIdentifier].includes(args.app)),
    'execute:get_app_state': ({args}) => tree(APPS.find(app => app.appPath === args.app)),
    'execute:click': () => ({meta: {}}),
    endTask: () => ({}),
  }});
  return {...h, engine};
}

// The worker is replaced between two reads of one cell. The replacement must number on from what the first worker
// issued in the same cell, so an index kept from before is refused and nothing reaches the engine.
test('#712: a worker replaced partway through a cell: an index from before the replacement is refused, never re-aimed', own, async t => {
  const h = await host(t);
  const result = await h.js(`
    const calc = await cua.getApp('Calculator', {emit: false});
    await cua.getApp('Notes', {emit: false});
    const before = await calc.getAXState({emit: false, disableDiffing: true});
    let died;
    try { await nodeRepl.rpc('die', {}); } catch (error) { died = error.message; }
    const after = await (await cua.getApp('Calculator', {emit: false})).getAXState({emit: false, disableDiffing: true});
    let click;
    try { await calc.click(1); click = 'sent'; } catch (error) { click = error.message; }
    nodeRepl.write(JSON.stringify({before, died, after, click}));
  `, {timeoutMs: 20_000});
  assert.equal(result.isError, false, texts(result).join('\n'));
  const {before, died, after, click} = JSON.parse(texts(result).at(-1));
  assert.equal(died, TRUSTED_EXIT_SENTENCE, 'the first worker ended partway through the cell');
  assert.match(before, /\n\t1 button Seven\n/, 'index 1 named Seven');
  const clicks = h.engine.executes().filter(p => p.method === 'click').map(p => [p.lineage, p.args.element]);
  assert.deepEqual([click, clicks], [`Computer Use server error -10005: ${NO_LONGER_VALID}`, []],
    `the kept index is refused and nothing is sent; the replacement numbered the changed view:\n${after}`);
  assert.doesNotMatch(after, /(^|\n)\t?[0-2] /, 'the replacement issues none of the first worker\'s indexes');
  // The cell's report keeps every app either worker numbered, at the highest index each issued.
  assert.deepEqual(result._meta[INDEX_FLOORS_META], {[CALC.appPath]: 7, [NOTES.appPath]: 3});
});

// The host's own half, with fixture services: floor reports merge by each app's maximum, whichever comes last, and every
// later service request of the cell carries the floors reached so far, to a replacement worker as well.
const REPORTER = `export async function handleRpc(request) {
  if (request.report) nodeRepl.setResponseMeta({${JSON.stringify(INDEX_FLOORS_META)}: request.report});
  return nodeRepl.requestMeta?.[${JSON.stringify(INDEX_FLOORS_META)}] ?? null;
}`;

test('#712: floor reports merge by each app\'s maximum, and later requests of the cell, a replaced worker\'s included, carry the floors reached', own, async t => {
  const h = await startHost(t, {node, services: {reporter: REPORTER, die: DIE}});
  const result = await h.js(`
    const seen = [];
    const ask = async report => seen.push(await nodeRepl.rpc('reporter', {report}));
    await ask({A: 5, B: 3});
    await ask({A: 2, C: 1});
    try { await nodeRepl.rpc('die', {}); } catch {}
    await ask({A: 4});
    await ask(null);
    nodeRepl.write(JSON.stringify(seen));
  `, {extra: {[INDEX_FLOORS_META]: {A: 1, D: 9}}});
  assert.equal(result.isError, false, texts(result).join('\n'));
  assert.deepEqual(JSON.parse(texts(result).at(-1)), [
    {A: 1, D: 9},
    {A: 5, B: 3, D: 9},
    {A: 5, B: 3, C: 1, D: 9},
    {A: 5, B: 3, C: 1, D: 9},
  ], 'each request carries the cell\'s floors with every report before it raised over them');
  assert.deepEqual(result._meta[INDEX_FLOORS_META], {A: 5, B: 3, C: 1}, 'no report lowers or drops an app another set');
});

// #712: a device session's seed attestation (cua/indexSeedApplied), which the engine service sets on every call whose
// request carries a seed. The host keeps it for a cell only while every report of a call that numbered or reached the
// engine carries it, so a worker started partway through the cell from a service that ignores the seed breaks it.
const ATTESTER = `export async function handleRpc(request) {
  const seed = nodeRepl.requestMeta?.['cua/indexSeed'];
  nodeRepl.setResponseMeta({...request.meta, ...(request.attest ? {'cua/indexSeedApplied': seed} : {})});
  return null;
}`;

test('#712: a cell keeps its service\'s seed attestation only while every report that reached the engine carries it, a replacement worker\'s included', own, async t => {
  const h = await startHost(t, {node, services: {attester: ATTESTER, die: DIE}});
  const seeded = {extra: {'cua/indexSeed': 7}};
  const cell = calls => `${calls.map(call => call === 'die' ? 'try { await nodeRepl.rpc("die", {}); } catch {}' : `await nodeRepl.rpc('attester', ${JSON.stringify(call)});`).join('\n')}\nnodeRepl.write('ok');`;
  const kept = await h.js(cell([{meta: {'cua/indexFloors': {A: 3}}, attest: true}, {meta: {}, attest: true}, {meta: {'cua/nativeEngine': {engine: 'cua'}}, attest: true}]), seeded);
  assert.equal(kept.isError, false, texts(kept).join('\n'));
  assert.equal(kept._meta['cua/indexSeedApplied'], 7);
  const replaced = await h.js(cell([{meta: {'cua/indexFloors': {A: 3}}, attest: true}, 'die', {meta: {'cua/indexFloors': {A: 5}}}, {meta: {}, attest: true}]), seeded);
  assert.equal(Object.hasOwn(replaced._meta, 'cua/indexSeedApplied'), false, 'the replacement numbered without it: the cell\'s attestation is gone for good');
  const engine = await h.js(cell([{meta: {}, attest: true}, {meta: {'cua/nativeEngine': {engine: 'cua'}}}]), seeded);
  assert.equal(Object.hasOwn(engine._meta, 'cua/indexSeedApplied'), false, 'a call that reached the engine without it');
  const wrong = await h.js(cell([{meta: {'cua/indexFloors': {A: 1}, 'cua/indexSeedApplied': 3}}]), seeded);
  assert.equal(wrong._meta['cua/indexSeedApplied'], undefined, 'an attestation of another seed is none');
});
