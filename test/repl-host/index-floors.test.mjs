// #712: the index floors (#708; src/services/engine/index-floors.mjs) across a trusted worker replaced partway through
// a cell. A real host (supervisor, kernel and worker over MCP, the sandbox-launcher double) runs cua's macOS facade over
// the real trusted wrapper and engine service, whose client talks to a fake engine on a Unix socket. No app is observed
// or driven; synthetic trees only. Needs Node 24 or later (CUA_NODE); skips visibly otherwise.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {createInterface} from 'node:readline';
import {PassThrough} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {CUA_BOOTSTRAP_BANNER} from '../../src/runtime/launch.mjs';
import {sandboxState} from '../../src/runtime/sandbox.mjs';
import {lazyRuntime} from '../../src/mcp/lazy-runtime.mjs';
import {INDEX_FLOORS_META, SEED_BROKEN, UNSOUND_FENCE} from '../../src/services/engine/index-floors.mjs';
import {startKernelChild} from '../../src/repl-host/kernel-child.mjs';
import {createSupervisor, TRUSTED_EXIT_SENTENCE, TRUSTED_WORKER} from '../../src/repl-host/supervisor.mjs';
import {harness, textOf} from '../fixtures/mcp-harness.mjs';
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
  assert.equal(replaced._meta['cua/indexSeedApplied'], null, 'the replacement numbered without it: the cell\'s attestation is broken for good');
  const engine = await h.js(cell([{meta: {}, attest: true}, {meta: {'cua/nativeEngine': {engine: 'cua'}}}]), seeded);
  assert.equal(engine._meta['cua/indexSeedApplied'], null, 'a call that reached the engine without it');
  const wrong = await h.js(cell([{meta: {'cua/indexFloors': {A: 1}, 'cua/indexSeedApplied': 3}}]), seeded);
  assert.equal(wrong._meta['cua/indexSeedApplied'], null, 'an attestation of another seed is none');
  // A floor map with a valid entry and one that is no whole number, under a correct attestation: judged whole, as sent.
  const mixed = await h.js(`
    await nodeRepl.rpc('attester', {meta: {'cua/indexFloors': {A: 3, B: '43'}}, attest: true});
    let next;
    try { await nodeRepl.rpc('attester', {meta: {}, attest: true}); next = 'sent'; } catch (error) { next = error.message; }
    nodeRepl.write(next);`, seeded);
  assert.equal(mixed._meta['cua/indexSeedApplied'], null, 'the attestation is broken');
  assert.equal(Object.hasOwn(mixed._meta, 'cua/indexFloors'), false, 'no part of the map is merged');
  assert.equal(texts(mixed).at(-1), UNSOUND_FENCE, 'and the cell sends nothing more');
});

// ---- #712: the device's path, every layer from the device server's initialize down to the engine ----
// The device server (createServer with a device session's seed, through the in-memory client) over the real lazy
// runtime, a real host per launch (in process: its children are real), its kernel and trusted worker, the trusted sky
// wrapper and cua's engine service, and a fake engine. On a session whose server acknowledged the seed, no seeded work
// reaches a layer that has not declared, for its current instance, that it honours the seed: a host's handshake, a
// worker's runtime_ready, the wrapper's and its delegate's declarations. An older one stands in for each in turn.
const SEED = 40;
const pathSky = flag => `
  import {existsSync, readFileSync} from 'node:fs';
  import {createEngineClient} from ${moduleURL('../../src/services/engine/client.mjs')};
  import {createService} from ${moduleURL('../../src/services/engine/service.mjs')};
  import {createSkyService} from ${moduleURL('../../src/services/sky.mjs')};
  // What a rolled-back checkout left on disk when this process loaded it: an older wrapper or an older engine service,
  // each numbering as before and declaring nothing.
  const rolled = existsSync(${JSON.stringify(flag)}) ? readFileSync(${JSON.stringify(flag)}, 'utf8') : '';
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.cwd + '/engine.sock', expected: ${JSON.stringify(identity)}});
  // A service whose floor report carries, beside its valid entries, one that is no whole number (\`tamper\` on disk).
  const tamper = ${JSON.stringify(flag + '.tamper')};
  const repl = Object.create(nodeRepl, {setResponseMeta: {value: meta => nodeRepl.setResponseMeta(existsSync(tamper) && meta?.['cua/indexFloors']
    ? {...meta, 'cua/indexFloors': {...meta['cua/indexFloors'], '/Applications/Fake.app': '43'}} : meta)}});
  const service = createService({nodeRepl: repl, client});
  const sky = createSkyService({platform: 'darwin', cuaEngine: true, loadVendor: async () => rolled === 'delegate' ? {handleRpc: service.handleRpc} : service});
  export const {handleRpc} = sky;
  export const indexSeedHonoured = rolled === 'wrapper' ? undefined : sky.indexSeedHonoured;
`;
// Ends its worker; `rollBack` first leaves the older module on disk for the next worker to load.
const pathDie = flag => `
  import {writeFileSync} from 'node:fs';
  export async function handleRpc(request) {
    if (request?.rollBack) writeFileSync(${JSON.stringify(flag)}, request.rollBack);
    setTimeout(() => process.exit(7), 20);
    return new Promise(() => {});
  }
`;

// -> {client, engine, js(code), stop(), launches, sentToHost(): the tools/call names every launch was sent}.
// `olderHost(n)`: the nth launch's host answers its handshake without the declaration; `olderWorker(n)`: the nth
// worker's runtime_ready carries none; `record`: a recorded handshake that answers initialize without a launch;
// `tamper`: the engine service's floor reports carry an entry that is no whole number.
async function devicePath(t, {olderHost = () => false, olderWorker = () => false, record = null, tamper = false} = {}) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'cua-712-path-')));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const flag = join(cwd, 'rolled-back');
  if (tamper) writeFileSync(`${flag}.tamper`, '');
  writeFileSync(join(cwd, 'sky.mjs'), pathSky(flag));
  writeFileSync(join(cwd, 'die.mjs'), pathDie(flag));
  const engine = await startFakeEngine(t, join(cwd, 'engine.sock'), {identity, handlers: {
    'execute:resolve_app': ({args}) => APPS.find(app => [app.displayName, app.appPath, app.bundleIdentifier].includes(args.app)),
    'execute:get_app_state': ({args}) => {
      const app = APPS.find(each => each.appPath === args.app);
      return scene(app, `L-${app.displayName}`, [win(app.displayName), button('t1', 'Seven'), button('t2', 'Eight')]);
    },
    'execute:click': () => ({meta: {}}),
    endTask: () => ({}),
  }});
  const env = {
    HOME: cwd, TMPDIR: cwd, PATH: '/usr/bin:/bin', CUA_REPL_NODE_PATH: node, CUA_REPL_TRUSTED_RPC_ENABLED: '1',
    CUA_REPL_TRUSTED_SERVICES: JSON.stringify({sky: join(cwd, 'sky.mjs'), die: join(cwd, 'die.mjs')}),
    CUA_REPL_TRUSTED_CODE_PATHS: [cwd, fileURLToPath(new URL('../../', import.meta.url))].join(delimiter),
    CUA_REPL_JS_BANNER: CUA_BOOTSTRAP_BANNER, CUA_REPL_ENABLED_SURFACES: 'computer', CUA_REPL_UNTRUSTED_ENV_ALLOWLIST: 'CUA_REPL_ENABLED_SURFACES',
    CUA_ENGINE_SCREENSHOTS: cwd,
  };
  let launches = 0;
  let workers = 0;
  const sent = [];
  const start = async () => {
    const launch = ++launches;
    const input = new PassThrough();
    const output = new PassThrough();
    const supervisor = createSupervisor({input, output, env, cwd, log: () => {}, startKernel(spec, options) {
      if (spec.args.includes(TRUSTED_WORKER) && olderWorker(++workers)) {
        const {onMessage} = options;
        options = {...options, onMessage: message => onMessage(message.type === 'runtime_ready' ? {type: 'runtime_ready'} : message)};
      }
      return startKernelChild(spec, options);
    }});
    t.after(() => supervisor.shutdown());
    return {
      onMessage(fn) {
        createInterface({input: output}).on('line', line => {
          const message = JSON.parse(line);
          if (message.id === 'cua-handshake' && olderHost(launch)) delete message.result.capabilities.experimental?.['cua/indexSeedHonoured'];
          fn(message);
        });
      },
      onExit(fn) { supervisor.closed.then(code => fn({code})); },
      send(message) {
        if (message.method === 'tools/call') sent.push(`${launch}:${message.params.name}`);
        input.write(JSON.stringify(message) + '\n');
        return true;
      },
      async terminate() { await supervisor.shutdown(); return {confirmed: true, steps: ['eof']}; },
    };
  };
  const upstream = lazyRuntime({start, records: {read: () => record, write: () => {}}});
  const {client, output} = harness({upstream, server: {
    engine: 'cua', replHost: 'cua', platform: 'darwin', surfaces: ['computer'], sandboxState: sandboxState('disabled', cwd),
    completionDeadlineMs: 5000, indexSeed: SEED,
  }});
  // Every app approval is accepted, as the person would.
  createInterface({input: output}).on('line', line => {
    const message = JSON.parse(line);
    if (message.method === 'elicitation/create') client.send({jsonrpc: '2.0', id: message.id, result: {action: 'accept', content: {}}});
  });
  const initialized = await client.request('initialize', {protocolVersion: '2025-06-18', capabilities: {elicitation: {}}}).response;
  const js = async code => client.response(client.call('js', {code}).id, {timeoutMs: 20_000});
  return {client, engine, initialized, js, stop: () => upstream.stop(), sentToHost: () => sent, get launches() { return launches; }};
}
const outcomes = `nodeRepl.write(JSON.stringify(seen));`;
const attempt = step => `try { seen.push(await (async () => { ${step} })()); } catch (error) { seen.push(error.message); }`;
const UNHONOURED = /^cua: index_seed_unhonoured: /;

test('#712: every layer current: the device server acknowledges the seed, the engine service numbers on from it, and every result reports', own, async t => {
  const p = await devicePath(t);
  assert.equal(p.initialized.result._meta['cua/indexSeed'], SEED, 'the server acknowledges at initialize');
  const result = await p.js(`const seen = [];
    ${attempt(`return (await cua.getApp('Calculator', {emit: false})).getAXState({emit: false, disableDiffing: true});`)}
    ${outcomes}`);
  const [tree] = JSON.parse(textOf(result).split('\n').at(-1));
  assert.match(tree, /\n40 standard window Calculator.*\n\t41 button Seven\n\t42 button Eight\n/, `the first index is the seed:\n${tree}`);
  assert.equal(result.result._meta['cua/indexSeed'], 43, 'the report: the next index');
  assert.equal(Object.hasOwn(result.result._meta, 'cua/indexSeedApplied'), false);
});

test('#712: a host that does not declare, in the handshake of its own launch, that it honours the seed runs no seeded work; a declaration never carries to a later launch, nor comes from a recorded handshake', own, async t => {
  // The first launch's host is older; after the idle stop, the second's is current.
  const p = await devicePath(t, {olderHost: n => n === 1});
  const refused = await p.js(`await cua.getApp('Calculator', {emit: false}); nodeRepl.write('ran');`);
  assert.equal(refused.result.isError, true);
  assert.match(textOf(refused), /^cua: index_seed_unhonoured: the REPL host this device started does not declare/);
  assert.equal(refused.result._meta['cua/indexSeed'], SEED, 'nothing ran: the report is the seed');
  assert.deepEqual([p.sentToHost(), p.engine.received.length], [[], 0], 'nothing reached the host or the engine');
  await p.stop();
  const ran = await p.js(`await cua.getApp('Calculator', {emit: false}); nodeRepl.write('ran');`);
  assert.equal(textOf(ran).split('\n').at(-1), 'ran', 'the next launch declared for itself');
  assert.equal(p.launches, 2);

  // The other order: a current launch, then an older one after the idle stop.
  const q = await devicePath(t, {olderHost: n => n === 2});
  assert.equal(textOf(await q.js(`await cua.getApp('Calculator', {emit: false}); nodeRepl.write('ran');`)).split('\n').at(-1), 'ran');
  await q.stop();
  const before = q.engine.received.length;
  const later = await q.js(`await cua.getApp('Notes', {emit: false}); nodeRepl.write('ran');`);
  assert.match(textOf(later), /^cua: index_seed_unhonoured: the REPL host this device started/);
  assert.deepEqual([q.sentToHost().filter(call => call.startsWith('2:')), q.engine.received.length - before], [[], 0],
    'the earlier launch\'s declaration is not the later one\'s');

  // A recorded handshake that declares answers initialize; the host the first call launches does not declare.
  const r = await devicePath(t, {olderHost: () => true, record: {initialize: {protocolVersion: '2025-06-18',
    capabilities: {experimental: {'cua/indexSeedHonoured': {version: 1}}, tools: {listChanged: true}}, serverInfo: {name: 'cua-repl-host', version: '0.5.14'}},
  tools: {tools: []}}});
  assert.equal(r.launches, 0, 'initialize was answered from the record');
  assert.equal(r.initialized.result._meta['cua/indexSeed'], SEED);
  const recorded = await r.js(`await cua.getApp('Calculator', {emit: false}); nodeRepl.write('ran');`);
  assert.match(textOf(recorded), /^cua: index_seed_unhonoured: the REPL host this device started/, 'a record declares nothing for the host a launch starts');
  assert.deepEqual([r.sentToHost(), r.engine.received.length], [[], 0]);
});

test('#712: a trusted worker that does not declare, in its own runtime_ready, that it honours the seed gets no seeded work: from the start, or as a replacement partway through a cell, whose later requests are fenced', own, async t => {
  // From the start: the cell's first request to the worker (the cua API's own, as the cell begins) is refused, and the
  // cell with it.
  const p = await devicePath(t, {olderWorker: n => n === 1});
  const fresh = await p.js(`const seen = [];
    ${attempt(`return (await cua.getApp('Calculator', {emit: false})).getAXState({emit: false, disableDiffing: true});`)}
    ${outcomes}`);
  assert.equal(fresh.result.isError, true);
  assert.match(textOf(fresh), /^cua: index_seed_unhonoured: the trusted worker on this device does not declare/);
  assert.equal(p.engine.received.length, 0, 'nothing reached the engine');
  assert.equal(fresh.result._meta['cua/indexSeed'], SEED, 'nothing numbered: the report is the seed');

  // The first worker declares and observes Notes; the one that replaces it partway through the cell does not.
  const q = await devicePath(t, {olderWorker: n => n === 2});
  const replaced = await q.js(`const seen = [];
    ${attempt(`return (await cua.getApp('Notes', {emit: false})).getAXState({emit: false, disableDiffing: true});`)}
    ${attempt(`return nodeRepl.rpc('die', {});`)}
    ${attempt(`return (await cua.getApp('Calculator', {emit: false})).getAXState({emit: false, disableDiffing: true});`)}
    ${attempt(`const calc = await cua.getApp('Calculator', {emit: false}); await calc.click(2); return 'clicked';`)}
    ${outcomes}`);
  const [notes, died, calc, click] = JSON.parse(textOf(replaced).split('\n').at(-1));
  assert.match(notes, /\n40 standard window Notes/);
  assert.equal(died, TRUSTED_EXIT_SENTENCE);
  assert.match(calc, /^cua: index_seed_unhonoured: the trusted worker on this device does not declare/);
  assert.match(click, /^cua: index_seed_unhonoured: an earlier request of this cell met a part of cua/);
  const calculator = q.engine.executes().filter(each => each.args?.app === CALC.appPath || each.args?.app === 'Calculator' || each.method === 'click');
  assert.deepEqual(calculator, [], 'nothing of Calculator reached the engine');
});

test('#712: a service module that does not declare that it honours the seed gets no seeded work: an older wrapper or an older engine service loaded by a replacement partway through a cell, after the cell observed another app', own, async t => {
  for (const rolled of ['wrapper', 'delegate']) {
    const p = await devicePath(t);
    const result = await p.js(`const seen = [];
      ${attempt(`return (await cua.getApp('Notes', {emit: false})).getAXState({emit: false, disableDiffing: true});`)}
      ${attempt(`return nodeRepl.rpc('die', {rollBack: ${JSON.stringify(rolled)}});`)}
      ${attempt(`const calc = await cua.getApp('Calculator', {emit: false}); return calc.getAXState({emit: false, disableDiffing: true});`)}
      ${attempt(`const calc = await cua.getApp('Calculator', {emit: false}); await calc.click(2); return 'clicked';`)}
      ${outcomes}`);
    const [notes, died, calc, click] = JSON.parse(textOf(result).split('\n').at(-1));
    assert.match(notes, /\n40 standard window Notes/, rolled);
    assert.equal(died, TRUSTED_EXIT_SENTENCE);
    assert.match(calc, /^cua: index_seed_unhonoured: the sky service on this device does not declare/, rolled);
    assert.match(click, /^cua: index_seed_unhonoured: an earlier request of this cell met a part of cua/, rolled);
    const calculator = p.engine.executes().filter(each => each.args?.app === CALC.appPath || each.args?.app === 'Calculator' || each.method === 'click');
    assert.deepEqual(calculator, [], `${rolled}: nothing of Calculator reached the engine`);
    assert.equal(result.result._meta['cua/indexSeed'], 43, `${rolled}: the report covers what the first worker numbered`);
  }
});

test('#712: an unsound floor map under a correct attestation breaks the evidence before anything else is sent: the cell\'s later click is fenced, the result is not certified, and a queued call is never dispatched', own, async t => {
  const p = await devicePath(t, {tamper: true});
  // The observation as the cell begins shows its tree (41 is Seven) and reports the unsound map.
  const cell = p.client.call('js', {code: `const seen = [];
    const calc = await cua.getApp('Calculator');
    ${attempt(`await calc.click(41); return 'clicked';`)}
    ${outcomes}`});
  const queued = p.client.call('js', {code: `await cua.getApp('Notes', {emit: false}); nodeRepl.write('ran');`});
  const result = await p.client.response(cell.id, {timeoutMs: 20_000});
  const [click] = JSON.parse(textOf(result).split('\n').at(-1));
  assert.match(textOf(result), /\n\t41 button Seven\n/, 'the observation showed 41');
  assert.equal(click, UNSOUND_FENCE, 'the cell sent nothing after the unsound report');
  assert.deepEqual(p.engine.executes().filter(each => each.method === 'click'), [], 'no click reached the engine');
  assert.equal(Object.hasOwn(result.result._meta, 'cua/indexSeed'), false, 'the result is not certified: the client withholds it');
  const later = await p.client.response(queued.id, {timeoutMs: 20_000});
  assert.deepEqual([later.result.structuredContent?.code, textOf(later).split('\n')[0]], ['index_seed_broken', SEED_BROKEN]);
  assert.deepEqual(p.sentToHost(), ['1:js'], 'the queued call never reached the host');
  assert.deepEqual(p.engine.executes().filter(each => each.args?.app === NOTES.appPath || each.args?.app === 'Notes'), [], 'nor the engine');
});
