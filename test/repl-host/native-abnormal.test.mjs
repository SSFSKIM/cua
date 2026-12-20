// #724: a fatal async error skips the kernel's normal drain of tracked RPCs.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'node:test';
import {textOf} from '../fixtures/mcp-harness.mjs';
import {API_VERSION, frame, NO_REPLY} from '../helpers/fake-engine.mjs';
import {identity, own, scratch, setup} from './engine-harness.mjs';

// Crash the real kernel with a trusted RPC outstanding. Hold either the socket
// response or, one step later, the worker's delivery of the result to the kernel.
async function crash(t, method, handlers, answered = false) {
  const marker = join(scratch(t), 'dispatched');
  const host = await setup(t, () => {
    if (answered) return {};
    writeFileSync(marker, '');
    return NO_REPLY;
  }, {handlers, capabilities: {experimental: {'cua/nativeStop': true}},
    intercept(message, deliver) {
      if (answered && message.type === 'trusted_service_response') writeFileSync(marker, '');
      else deliver();
    },
  });
  const call = host.client.call('js', {code: `
    const fs = await import('node:fs');
    void nodeRepl.rpc('engine', ${JSON.stringify(method)});
    while (!fs.existsSync(${JSON.stringify(marker)})) await new Promise(r => setTimeout(r, 5));
    setTimeout(() => { throw new Error('fatal during execute') }, 0);
    await new Promise(() => {});
  `});
  const fatal = host.client.response(call.id, {timeoutMs: 8000}).then(reply => {
    assert.match(textOf(reply), /kernel uncaught exception: fatal during execute/);
  });
  return {...host, id: call.id, fatal};
}

for (const phase of ['execute pending', 'execute answered', 'worker lost before receipt']) {
  test(`disconnect after fatal kernel result waits for native cleanup: ${phase}`, own, async t => {
    const loss = phase === 'worker lost before receipt';
    const answered = phase === 'execute answered';
    const stopped = Promise.withResolvers();
    const ack = Promise.withResolvers();
    const {client, engine, server, stopWorker, fatal, id} = await crash(t, 'click', {
      ping: () => ({serverApiVersion: API_VERSION, ...identity, nativeStop: 1}),
      stopNative(params, {socket}) {
        if (!answered) socket.write(frame({jsonrpc: '2.0', id: params.after, result: {}}));
        stopped.resolve(params);
        return ack.promise;
      },
    }, answered);
    const params = await Promise.race([stopped.promise, fatal]);
    assert.ok(params, 'the fatal JS reply escaped without stopping the live native call');
    const execute = engine.received.find(m => m.method === 'execute');
    assert.deepEqual(params, {nativeCall: execute.params.nativeCall, after: execute.id});
    // An explicit cancellation can join the in-flight fence even after JS settled.
    client.notify('notifications/cancelled', {requestId: id});
    const status = state => client.next(m => m.method === 'notifications/cua/nativeStop' &&
      m.params.requestId === id && m.params.jsSettled && m.params.state === state);
    await status('pending');
    client.eof();
    if (loss) await stopWorker();
    else ack.resolve({after: params.after, stopped: true, cleanupConfirmed: true});
    await status(loss ? 'unconfirmed' : 'confirmed');
    await fatal;
    assert.equal((await server.closed).completion, loss ? 'completion_failed' : 'ended');
    assert.equal(engine.received.filter(m => m.method === 'stopNative').length, 1);
  });
}

test('a fatal JS reply cannot orphan a legacy hold on controller disconnect', own, async t => {
  const {client, engine, server, fatal} = await crash(t, 'held_press_key');
  await fatal;
  client.eof();
  assert.equal((await server.closed).completion, 'completion_failed');
  assert.deepEqual(engine.received.map(m => m.method), ['ping', 'execute'],
    'the held pipe must be interrupted, not left open for turn cleanup behind the hold');
});

for (const [method, capable, completion] of [
  ['click', true, 'completion_failed'],
  ['list_apps', true, 'ended'],
  ['click', false, 'ended'],
]) {
  test(`worker lost after answered ${method} (capable=${capable}) before task release`, own, async t => {
    const {client, server, js, stopWorker} = await setup(t, () => ({}), {
      handlers: capable ? {ping: () => ({serverApiVersion: API_VERSION, ...identity, nativeStop: 1})} : {},
    });
    assert.equal((await js(`await nodeRepl.rpc('engine', '${method}')`)).result.isError, false);
    await stopWorker();
    client.eof();
    assert.equal((await server.closed).completion, completion);
  });
}
