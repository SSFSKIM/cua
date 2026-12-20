// #721, #724: MCP through a real kernel and trusted worker to a Unix-socket engine double.
// No desktop, LaunchServices or real engine. Tests can supply a service exercising approval.
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {createInterface} from 'node:readline';
import {PassThrough} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {lazyRuntime} from '../../src/mcp/lazy-runtime.mjs';
import {startKernelChild} from '../../src/repl-host/kernel-child.mjs';
import {createSupervisor, TRUSTED_WORKER} from '../../src/repl-host/supervisor.mjs';
import {sandboxState} from '../../src/runtime/sandbox.mjs';
import {harness} from '../fixtures/mcp-harness.mjs';
import {startFakeEngine} from '../helpers/fake-engine.mjs';
import {kernelNode} from './kernel-harness.mjs';

const {node, skip} = kernelNode();
export const own = {skip, timeout: 30_000};
export const identity = {engineVersion: '0.4.8', build: 'fixture'};
const clientModule = new URL('../../src/services/engine/client.mjs', import.meta.url);
const service = `
  import {createEngineClient} from ${JSON.stringify(clientModule.href)};
  const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.env.SOCKET,
    expected: ${JSON.stringify(identity)}});
  nodeRepl.addTurnEndedHandler({timeoutMs: 1500, run: () => client.release()});
  export async function handleRpc(method) {
    await client.execute(method, {key: 'shift', duration_ms: 300});
  }
`;
export const rpc = method => `await nodeRepl.rpc('engine', ${JSON.stringify(method)})`;

export function scratch(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'cua-hold-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  return root;
}

export async function setup(t, execute, {handlers = {}, capabilities = {}, source = service, intercept, launchServices = async () => { throw Error('no launches'); }} = {}) {
  const cwd = scratch(t);
  const path = join(cwd, 'engine.sock');
  const engine = await startFakeEngine(t, path, {identity, handlers: {execute, endTask: () => ({released: 0, cleanupConfirmed: true}), ...handlers}});
  const module = join(cwd, 'service.mjs');
  writeFileSync(module, source);
  const env = {
    HOME: cwd, TMPDIR: cwd, PATH: '/usr/bin:/bin', CUA_REPL_NODE_PATH: node, SOCKET: path, CUA_ENGINE_APP: '/fixture.app', CUA_ENGINE_SCREENSHOTS: cwd,
    CUA_REPL_TRUSTED_RPC_ENABLED: '1', CUA_REPL_TRUSTED_SERVICES: JSON.stringify({engine: module}),
    CUA_REPL_TRUSTED_CODE_PATHS: [cwd, fileURLToPath(new URL('../../', clientModule))].join(delimiter),
  };
  const input = new PassThrough();
  const output = new PassThrough();
  let worker;
  const supervisor = createSupervisor({input, output, env, cwd, launchServices, log: () => {}, startKernel(launch, options) {
    if (intercept && launch.args.includes(TRUSTED_WORKER)) {
      const {onMessage} = options;
      options = {...options, onMessage: message => intercept(message, () => onMessage(message))};
    }
    const child = startKernelChild(launch, options);
    if (launch.args.includes(TRUSTED_WORKER)) worker = child;
    return child;
  }});
  t.after(() => supervisor.shutdown());
  const runtime = {
    onMessage(fn) { createInterface({input: output}).on('line', line => fn(JSON.parse(line))); },
    onExit(fn) { supervisor.closed.then(code => fn({code})); },
    send(message) { input.write(JSON.stringify(message) + '\n'); return true; },
    async terminate() { await supervisor.shutdown(); return {confirmed: true, steps: ['eof']}; },
  };
  const upstream = lazyRuntime({start: async () => runtime, records: {read: () => null}});
  const {client, server} = harness({upstream, server: {
    engine: 'cua', replHost: 'cua', sandboxState: sandboxState('disabled', cwd), completionDeadlineMs: 5000,
  }});
  await client.request('initialize', {protocolVersion: '2025-06-18', capabilities}).response;
  const js = code => {
    const {id} = client.call('js', {code});
    return client.response(id, {timeoutMs: 15_000});
  };
  // Exercise the host's turn correlation directly too: the public connection is terminal after failed completion.
  let index = 0;
  const direct = (name, args, session, turn) => new Promise(resolve => {
    const id = `direct-${++index}`;
    const replies = createInterface({input: output});
    replies.on('line', line => {
      const message = JSON.parse(line);
      if (message.id !== id) return;
      replies.close();
      resolve(message.result);
    });
    runtime.send({jsonrpc: '2.0', id, method: 'tools/call', params: {name, arguments: args, _meta: {
      'x-codex-turn-metadata': {session_id: session, turn_id: turn}, 'codex/sandbox-state-meta': sandboxState('disabled', cwd),
    }}});
  });
  return {client, server, engine, js, stopWorker: () => worker.stop(), direct, eof: () => input.end()};
}
