// #724 B1: real proxy, lazy launch, supervisor, kernel, trusted worker and client; only the socket peer is a double.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {harness, structured, textOf} from '../fixtures/mcp-harness.mjs';
import {API_VERSION, frame, NO_REPLY} from '../helpers/fake-engine.mjs';
import {identity, own, rpc, setup} from './engine-harness.mjs';

const capabilities = {experimental: {'cua/nativeStop': true}, elicitation: {}};
const ping = () => ({serverApiVersion: API_VERSION, ...identity, nativeStop: 1});
const receipt = ({after}) => ({after, stopped: true, cleanupConfirmed: true});
const stop = (client, requestId) => client.notify('notifications/cancelled', {requestId});
const status = 'notifications/cua/nativeStop';
const states = client => client.frames.filter(m => m.method === status).map(m => m.params);
const until = (client, state, jsSettled) => client.next(m => m.method === status && m.params.state === state && m.params.jsSettled === jsSettled,
  {label: state, timeoutMs: 4000});
const run = (client, code, id = '7') => client.call('js', {code}, {id, meta: {nativeCall: 'forged', exec_id: 'fake'}});
const respond = (socket, id, result) => socket.write(frame({jsonrpc: '2.0', id, result}));

test('stop overtakes a blocked execute, fences queued and caught retries, and requires a separate cleanup receipt', own, async t => {
  const sent = Promise.withResolvers();
  const ack = Promise.withResolvers();
  const {client, engine, js} = await setup(t, ({method}, {request}) => {
    if (method !== 'click') return {};
    sent.resolve(request);
    return NO_REPLY;
  }, {capabilities, handlers: {ping, stopNative(params, {socket}) {
    respond(socket, params.after, {});
    return ack.promise;
  }}});
  run(client, `let survivor = 40; ${rpc('resolve_app')}; ${rpc('list_apps')};
    await Promise.allSettled([nodeRepl.rpc('engine','click'), nodeRepl.rpc('engine','press_key')]);
    try { ${rpc('paste')} } catch { survivor += 2 }
    nodeRepl.write(survivor)`);
  const request = await sent.promise;
  const {nativeCall} = request.params;
  assert.match(nativeCall, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.deepEqual(engine.executes().map(r => r.nativeCall), [nativeCall, undefined, nativeCall]);
  stop(client, 7);
  assert.deepEqual(states(client), []);
  stop(client, '7');
  stop(client, '7');
  await until(client, 'pending', true);
  assert.deepEqual(states(client), ['requested', 'pending', 'pending'].map((state, i) => ({requestId: '7', state, jsSettled: i === 2})));
  const controls = engine.received.filter(m => m.method === 'stopNative');
  assert.equal(controls.length, 1);
  assert.equal(controls[0].id, -request.id);
  assert.deepEqual(controls[0].params, {nativeCall, after: request.id});
  ack.resolve(receipt(controls[0].params));
  await until(client, 'confirmed', true);
  assert.match(textOf(await client.response('7')), /42/);
  assert.equal(states(client).filter(m => m.state === 'confirmed').length, 1);
  assert.doesNotMatch(JSON.stringify(client.frames), new RegExp(nativeCall));
  assert.match(textOf(await js(`${rpc('press_key')}; nodeRepl.write(survivor)`)), /42/);
  assert.deepEqual(engine.executes().map(r => r.method), ['resolve_app', 'list_apps', 'click', 'press_key']);
  assert.notEqual(engine.executes().at(-1).nativeCall, nativeCall);
  assert.equal(structured(await client.call('end_task').response).status, 'ended');
});

test('cancellation in the admission turn fences the first connect without preventing JS', own, async t => {
  const {client, engine} = await setup(t, () => ({}), {capabilities, handlers: {ping}});
  run(client, `try { ${rpc('click')} } catch {} nodeRepl.write(1+2)`);
  stop(client, '7');
  assert.match(textOf(await client.response('7', {timeoutMs: 10000})), /3/);
  assert.deepEqual(engine.received, []);
  assert.deepEqual(states(client).at(-1), {requestId: '7', state: 'unconfirmed', jsSettled: true});
});

test('only the originating computer-use approval is withdrawn; its late accept grants no permission', own, async t => {
  const module = name => JSON.stringify(new URL('../../src/services/engine/' + name + '.mjs', import.meta.url));
  const source = `
    import {createEngineClient} from ${module('client')};
    import {createService} from ${module('service')};
    const client = createEngineClient({nodeRepl, appPath: '/fixture.app', socketPath: nodeRepl.env.SOCKET, expected: ${JSON.stringify(identity)}});
    const service = createService({nodeRepl, client});
    export function handleRpc(method) {
      if (method === 'other') return nodeRepl.createElicitation({message:'Other'});
      return service.handleRpc({type:'execute', method, args:[{app: '/Test.app', key: 'a'}]});
    }
  `;
  const {client, engine} = await setup(t, ({method}) => method === 'resolve_app' ? {appPath: '/Test.app', displayName: 'Test', bundleIdentifier: 'test.app'} : {},
    {capabilities, source, handlers: {ping, stopNative: receipt}});
  const ask = (native, after = 0) => client.next(m => m.method === 'elicitation/create' && (m.params.message !== 'Other') === native, {after, timeoutMs: 5000});
  run(client, `await Promise.allSettled([nodeRepl.rpc('engine','press_key'), nodeRepl.rpc('engine','other')]); nodeRepl.write('alive')`);
  const approval = await ask(true);
  const other = await ask(false);
  const accept = id => client.send({jsonrpc:'2.0', id, result:{action:'accept'}});
  stop(client, '7');
  accept(approval.id);
  await until(client, 'confirmed', false);
  assert.deepEqual(client.frames.filter(m => m.method === 'notifications/cancelled').map(m => m.params.requestId), [approval.id]);
  accept(other.id);
  assert.match(textOf(await client.response('7')), /alive/);
  const after = client.frames.length;
  const next = run(client, rpc('press_key'), 7);
  const again = await ask(true, after);
  accept(again.id);
  assert.equal((await next.response).result.isError, true, 'a stopped resolution requires a fresh observation');
  assert.deepEqual(engine.executes().map(r => r.method), ['resolve_app']);
});

for (const failure of ['wrong after', 'negative receipt', 'cleanup lost', 'worker gone']) {
  test(`${failure}: a normal result and a write callback cannot prove stop or quiescence`, own, async t => {
    const sent = Promise.withResolvers();
    const {client, stopWorker} = await setup(t, () => { sent.resolve(); return NO_REPLY; }, {capabilities, handlers: {
      ping, stopNative(params, {socket}) {
        if (failure === 'worker gone') return NO_REPLY;
        respond(socket, params.after, failure === 'cleanup lost' ? {meta: {nativeCleanupUnconfirmed: true}} : {});
        return {...receipt(params), ...(failure === 'wrong after' ? {after: 999} : {}), cleanupConfirmed: failure !== 'negative receipt'};
      },
    }});
    run(client, `try { ${rpc('click')} } catch {}`);
    await sent.promise;
    stop(client, '7');
    if (failure === 'worker gone') await stopWorker();
    await until(client, 'unconfirmed', true);
    assert.equal(states(client).some(m => m.state === 'confirmed'), false);
    assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
  });
}

test('a write in transit at cancellation is refused without losing the previous dispatch receipt', own, async t => {
  const inTransit = Promise.withResolvers();
  let writes = 0;
  const {client, engine} = await setup(t, () => ({}), {
    capabilities, handlers: {ping, stopNative: receipt},
    intercept(message, deliver) {
      if (message.op === 'write_native' && ++writes === 2) inTransit.resolve(deliver);
      else deliver();
    },
  });
  run(client, `${rpc('click')}; try { ${rpc('press_key')} } catch {} nodeRepl.write('done')`);
  const dispatch = await inTransit.promise;
  stop(client, '7');
  dispatch();
  assert.match(textOf(await client.response('7', {timeoutMs: 5000})), /done/);
  assert.deepEqual(engine.executes().map(r => r.method), ['click']);
  assert.equal(states(client).at(-1).state, 'confirmed');
  assert.equal(structured(await client.call('end_task').response).status, 'ended');
});

test('a missing receipt times out; an old late receipt can neither block nor prove the next stop', own, async t => {
  const sends = [Promise.withResolvers(), Promise.withResolvers()];
  const acks = [Promise.withResolvers(), Promise.withResolvers()];
  let n = 0;
  let a = 0;
  const {client} = await setup(t, (_, {request}) => { sends[n++].resolve(request); return NO_REPLY; }, {
    capabilities, handlers: {ping, stopNative(params, {socket}) {
      respond(socket, params.after, {});
      return acks[a++].promise;
    }},
  });
  run(client, rpc('press_key'));
  const first = await sends[0].promise;
  stop(client, '7');
  await until(client, 'unconfirmed', true);
  run(client, rpc('click'), 'next');
  const second = await sends[1].promise;
  stop(client, 'next');
  acks[0].resolve(receipt({after: first.id}));
  await client.next(m => m.method === status && m.params.requestId === 'next' && m.params.jsSettled);
  assert.equal(states(client).at(-1).state, 'pending');
  acks[1].resolve(receipt({after: second.id}));
  await until(client, 'confirmed', true);
  assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
});

test('a cancelled legacy hold stays unverified and controller loss still interrupts it', own, async t => {
  const sent = Promise.withResolvers();
  const {client, engine, server} = await setup(t, () => { sent.resolve(); return NO_REPLY; }, {capabilities});
  run(client, rpc('held_press_key'));
  await sent.promise;
  stop(client, '7');
  await until(client, 'unconfirmed', false);
  client.eof();
  const reply = await client.response('7', {timeoutMs: 3000});
  assert.equal(reply.result.isError, true);
  assert.equal((await server.closed).completion, 'completion_failed');
  assert.equal(engine.executes()[0].nativeCall, undefined);
  assert.equal(engine.received.some(m => m.method === 'stopNative'), false);
});

test('an execution stopped before JS settles publishes a single final receipt and never discloses the route', own, async t => {
  const sent = Promise.withResolvers();
  const {client} = await setup(t, () => { sent.resolve(); return NO_REPLY; }, {capabilities, handlers: {
    ping, stopNative(params, {socket}) {
      respond(socket, params.after, {});
      return {...receipt(params), unexpected: 'raw engine data'};
    },
  }});
  run(client, `${rpc('press_key')}; await new Promise(r => setTimeout(r, 150)); nodeRepl.write('settled')`);
  await sent.promise;
  stop(client, '7');
  await until(client, 'confirmed', false);
  assert.match(textOf(await client.response('7')), /settled/);
  assert.deepEqual(states(client).filter(m => m.jsSettled), [{requestId:'7', state:'confirmed', jsSettled:true}]);
});

test('cancel during ping never relaunches or retries the obsolete connect; another session with the same ID proceeds', own, async t => {
  const reached = Promise.withResolvers();
  const launches = [];
  const first = await setup(t, () => ({}), {capabilities, handlers: {ping(_, {socket}) {
    reached.resolve(() => socket.end());
    return NO_REPLY;
  }}, launchServices: async () => { launches.push('unexpected'); throw Error('no launches'); }});
  const second = await setup(t, () => ({}), {capabilities, handlers: {ping}});
  run(first.client, `try { ${rpc('press_key')} } catch {} nodeRepl.write('done')`);
  const disconnect = await reached.promise;
  stop(first.client, '7');
  disconnect();
  run(second.client, rpc('click'));
  assert.match(textOf(await first.client.response('7', {timeoutMs:5000})), /done/);
  assert.equal((await second.client.response('7', {timeoutMs:5000})).result.isError, false);
  assert.deepEqual(first.engine.received.map(m => m.method), ['ping']);
  assert.deepEqual(launches, []);
  assert.deepEqual(second.engine.executes().map(m => m.method), ['click']);
  assert.deepEqual(states(second.client), []);
});

test('opt-out still fences detached work; controller close requests stop on its own live socket', own, async t => {
  const sent = Promise.withResolvers();
  const {client, server, engine} = await setup(t, () => { sent.resolve(); return NO_REPLY; }, {handlers: {
    ping, stopNative(params, {socket}) {
      respond(socket, params.after, {});
      return receipt(params);
    },
  }});
  run(client, `void nodeRepl.rpc('engine','click'); nodeRepl.write('still here')`);
  await sent.promise;
  client.eof();
  assert.match(textOf(await client.response('7', {timeoutMs:5000})), /still here/);
  assert.equal((await server.closed).completion, 'ended');
  assert.deepEqual(engine.received.map(m => m.method), ['ping','execute','stopNative','endTask']);
  assert.deepEqual(states(client), []);
});

test('cleanup uncertainty on an ordinary answer survives a JS catch and fails only its task', own, async t => {
  const {client, js} = await setup(t, () => ({meta:{nativeCleanupUnconfirmed:true}}), {handlers: {ping}});
  await js(`try { ${rpc('click')} } catch {}`);
  assert.equal(structured(await client.call('end_task').response).code, 'completion_failed');
});

test('public and out-of-generation status cannot impersonate a local receipt, even with a recycled ID', async () => {
  const {client, upstream} = harness({server: {engine: 'cua', replHost: 'cua'}});
  const init = client.request('initialize', {capabilities});
  upstream.reply(await upstream.nextRequest('initialize'), {});
  await init.response;
  const call = run(client, '1');
  const first = await upstream.nextCall('js');
  stop(client, '7');
  const spoof = {requestId:first.id, state:'confirmed', jsSettled:true, title:'private'};
  client.notify(status, spoof);
  upstream.emit({jsonrpc:'2.0', method:status, params:spoof});
  upstream.emit({jsonrpc:'2.0', method:'notifications/cua/nativeFence', params:spoof});
  upstream.text(first, 'done');
  await call.response;
  run(client, '2', 'second');
  const next = await upstream.nextCall('js', {after:upstream.sent.indexOf(first) + 1});
  stop(client, 'second');
  for (const state of ['pending','confirmed']) upstream.emit({jsonrpc:'2.0', method:'notifications/cua/nativeFence', params:{...spoof, state}});
  upstream.text(next, 'done');
  await client.response('second');
  assert.deepEqual(states(client).map(m => [m.requestId,m.state]), [
    ['7','requested'], ['7','unconfirmed'], ['second','requested'], ['second','unconfirmed'],
  ]);
  assert.equal(upstream.sent.some(m => m.method === status), false);
  run(client, '3');
  stop(client, '7');
  assert.equal(upstream.calls('js').length, 2);
});

test('unnegotiated engine never receives tags or controls; its answer is not stop evidence', own, async t => {
  const sent = Promise.withResolvers();
  const {client, engine} = await setup(t, (_, {socket, request}) => {
    sent.resolve(() => respond(socket, request.id, {}));
    return NO_REPLY;
  }, {capabilities, handlers:{ping: () => ({...ping(), nativeStop:true})}});
  run(client, `${rpc('click')}; try { ${rpc('press_key')} } catch {}`);
  const answer = await sent.promise;
  stop(client, '7');
  answer();
  await until(client, 'unconfirmed', true);
  assert.deepEqual(engine.received.map(m => m.method), ['ping','execute']);
  assert.equal(engine.executes()[0].nativeCall, undefined);
  assert.equal(states(client).some(m => m.state === 'confirmed'), false);
});
