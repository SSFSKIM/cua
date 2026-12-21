// Phase G: the target in the stdio server. A stdio connection (createServer over the harness's fake local upstream)
// with a device directory (src/remote/directory.mjs) built from a temporary $HOME's registry and secret store, reaching
// devices served by the real Streamable HTTP handler (src/mcp/http.mjs) on ephemeral loopback ports, whose sessions are
// in-process connections over fake upstreams (mcp-harness.mjs inProcessConnections). A front in front of each device
// rewrites /d/<id>/mcp to /mcp as the relay does, and may answer or cut a request first.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createServer as createHttpServer} from 'node:http';
import {createMcpHttp} from '../src/mcp/http.mjs';
import {settingsFrom} from '../src/mcp/server.mjs';
import {openDeviceSession} from '../src/remote/client.mjs';
import {addDevice} from '../src/remote/devices.mjs';
import {clientSecretKey} from '../src/remote/device.mjs';
import {deviceDirectory} from '../src/remote/directory.mjs';
import {fileStore, storeDir} from '../src/secrets/store.mjs';
import {SEED_BROKEN, SEED_LIMIT} from '../src/services/engine/index-floors.mjs';
import {statusResult} from '../src/mcp/surface.mjs';
import {assertModelSeesText, harness, initialized, inProcessConnections, structured, textOf, tick, UPSTREAM_TOOLS} from './fixtures/mcp-harness.mjs';
import {scratch} from './fixtures/runtime-fixture.mjs';

const CLIENT_INIT = {protocolVersion: '2025-06-18', capabilities: {elicitation: {}}, clientInfo: {name: 'test-client', version: '0'}};

async function until(predicate, label = 'condition', ms = 3000) {
  const deadline = Date.now() + ms;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await tick(2);
  }
}

// A temporary $HOME holding the registry and the store.
function userHome(t) {
  const s = scratch();
  t.after(s.cleanup);
  const env = {HOME: s.dir};
  return {env, store: fileStore({dir: storeDir(env)})};
}

// A device: its own credential, the real handler behind a relay-like front on an ephemeral port.
// `server`: the createServer options of each session's in-process connection.
async function device(t, {server: sessions = {}, ...options} = {}) {
  const credential = randomBytes(32).toString('hex');
  const deviceId = randomBytes(16).toString('base64url');
  const open = inProcessConnections(sessions);
  const diagnostics = [];
  const http = createMcpHttp({home: '/nowhere', env: {}, clientCredential: credential, open, diagnostics: line => diagnostics.push(line), ...options});
  const requests = [];
  const d = {credential, deviceId, http, open, requests, diagnostics, front: null, upstreamOf: n => open.opened[n].upstream};
  const server = createHttpServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const entry = {method: req.method, url: req.url, headers: req.headers, message: body.length ? JSON.parse(body) : undefined, res, body};
    requests.push(entry);
    if (d.front?.(entry)) return;
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    const url = req.url === `/d/${deviceId}/mcp` ? '/mcp' : req.url;
    http.handle({method: req.method, url, headers: req.headers, body: [body], signal: controller.signal}, {
      writeHead: (status, headers) => {
        res.writeHead(status, headers);
        if (headers?.['Content-Type'] === 'text/event-stream') res.flushHeaders();
      },
      write: chunk => res.write(chunk),
      end: chunk => res.end(chunk),
    });
  });
  await new Promise(resolve => server.listen({host: '127.0.0.1', port: 0}, resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await http.close('eof');
  });
  d.relayUrl = `http://127.0.0.1:${server.address().port}`;
  d.posts = method => requests.filter(r => r.method === 'POST' && r.message?.method === method);
  d.deletes = () => requests.filter(r => r.method === 'DELETE');
  return d;
}

// Registers `d` as `name` in the home's registry, its credential stored unless `credential` says otherwise.
async function register(home, name, d, {credential = d.credential} = {}) {
  addDevice({env: home.env, name, relayUrl: d.relayUrl, deviceId: d.deviceId});
  if (credential) await home.store.write(clientSecretKey(d.deviceId), credential);
}

// A local stdio connection with the device tools, initialized.
async function local(t, home, server = {}) {
  const h = harness({server: {devices: deviceDirectory({env: home.env}), surfaces: ['computer', 'browser'], profiles: {list: () => []}, ...server}});
  t.after(async () => {
    h.client.eof();
    await h.server.closed;
  });
  await initialized(h);
  return h;
}

const use = async (h, name) => (await h.client.call('devices_use', {device: name}).response);
// A devices_use answer's fields, less its note and the device's host notes and tool descriptions (asserted where they
// are the subject).
const switchFields = response => { const {note, hostNotes, tools, ...fields} = structured(response); return fields; };
const code = response => structured(response)?.code;

const credentialFree = (h, ...devices) => {
  const seen = JSON.stringify(h.client.frames) + h.client.diagnostics.join('\n');
  for (const d of devices) assert.ok(!seen.includes(d.credential), 'a frame or a diagnostic carries a device credential');
};

test('a connection with a device directory lists devices_list and devices_use after its own tools; without one, neither exists', async t => {
  const home = userHome(t);
  const h = await local(t, home);
  const list = h.client.request('tools/list', {});
  h.upstream.reply(await h.upstream.nextRequest('tools/list'), {tools: UPSTREAM_TOOLS});
  const tools = (await list.response).result.tools;
  assert.deepEqual(tools.map(tool => tool.name), ['js', 'js_reset', 'end_task', 'secrets_list', 'profiles_list', 'devices_list', 'devices_use']);
  assert.deepEqual(tools.find(tool => tool.name === 'devices_use').inputSchema.required, ['device']);

  const plain = harness();
  await initialized(plain);
  const plainList = plain.client.request('tools/list', {});
  plain.upstream.reply(await plain.upstream.nextRequest('tools/list'), {tools: UPSTREAM_TOOLS});
  assert.deepEqual((await plainList.response).result.tools.map(tool => tool.name), ['js', 'js_reset', 'end_task', 'secrets_list']);
  assert.equal((await plain.client.call('devices_list').response).error.code, -32602, 'an unknown tool there');
});

// Catches the target switch replacing the client's feedback request with only the remote host's notes.
test('devices_use preserves device notes and appends the client feedback directory in text and structured content', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const feedbackDir = '~/client-only "feedback"\\notes';
  const h = await local(t, home, settingsFrom({...home.env, CUA_FEEDBACK_DIR: feedbackDir}, {devices: true}));
  const switched = await use(h, 'mini');
  assert.equal(switched.result.isError, false);
  const notes = structured(switched).hostNotes;
  const remoteNotes = settingsFrom({}).hostNotes;
  assert.ok(notes.startsWith(`Upstream.\n\n${remoteNotes}\n`), 'device instructions and rules remain intact');
  const added = notes.slice(`Upstream.\n\n${remoteNotes}\n`.length);
  const encoded = added.match(/file feedback on cua_repl in (.*) on the client:/)?.[1];
  assert.equal(JSON.parse(encoded), feedbackDir, 'the quoted directory comes from the client, not the device');
  assert.match(added, /file feedback on cua_repl.*on the client/);
  assert.equal(added.split('\n').length, 1);
  assert.equal(textOf(switched).split(added).length, 2, 'the text contains the client note exactly once');
  assertModelSeesText(switched);
  assert.equal((await use(h, 'local')).result.isError, false);
  assert.equal(structured(await use(h, 'mini')).hostNotes, notes, 'switching back does not accumulate notes');
});

test('devices_use ignores feedback paths with controls in both response representations', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  for (const control of ['\n', '\r', '\t', '\x00', '\x1f', '\x7f']) {
    const feedbackDir = `~/feedback${control}- injected instruction`;
    const h = await local(t, home, settingsFrom({...home.env, CUA_FEEDBACK_DIR: feedbackDir}, {devices: true}));
    const switched = await use(h, 'mini');
    assert.equal(switched.result.isError, false);
    assert.equal(structured(switched).hostNotes, `Upstream.\n\n${settingsFrom({}).hostNotes}`);
    assert.doesNotMatch(textOf(switched), /file feedback|injected instruction/);
    assert.equal((await use(h, 'local')).result.isError, false);
  }
});

test('devices_use without feedback configured forwards only the device instructions', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home, settingsFrom(home.env, {devices: true}));
  const switched = await use(h, 'mini');
  assert.equal(structured(switched).hostNotes, `Upstream.\n\n${settingsFrom({}).hostNotes}`);
  assert.doesNotMatch(textOf(switched), /file feedback/);
});

test('devices_list: local first and current; each device probed online, locked, unauthorized, credential_missing or offline, with no session opened', async t => {
  const home = userHome(t);
  const mini = await device(t);
  const locked = await device(t, {console: () => ({onConsole: true, locked: true})});
  const wrong = await device(t);
  const bare = await device(t);
  const gone = await device(t);
  await register(home, 'mini', mini);
  await register(home, 'locked', locked);
  await register(home, 'wrong', wrong, {credential: 'f'.repeat(64)});
  await register(home, 'bare', bare, {credential: null});
  addDevice({env: home.env, name: 'gone', relayUrl: 'http://127.0.0.1:1', deviceId: gone.deviceId});
  await home.store.write(clientSecretKey(gone.deviceId), gone.credential);
  const h = await local(t, home);

  const response = await h.client.call('devices_list').response;
  assert.equal(response.result.isError, false);
  assertModelSeesText(response);
  const {guidance, devices, ...summary} = structured(response);
  assert.match(guidance, /Every device on relay http:\/\/127.0.0.1:1/);
  assert.deepEqual({...summary, devices: devices.map(({guidance, ...device}) => device)}, {status: 'ok', current: 'local', devices: [
    {name: 'local', status: 'online'},
    {name: 'bare', deviceId: bare.deviceId, relay: bare.relayUrl, status: 'unauthorized', code: 'credential_missing'},
    {name: 'gone', deviceId: gone.deviceId, relay: 'http://127.0.0.1:1', status: 'offline', code: 'relay_unreachable'},
    {name: 'locked', deviceId: locked.deviceId, relay: locked.relayUrl, status: 'locked'},
    {name: 'mini', deviceId: mini.deviceId, relay: mini.relayUrl, status: 'online'},
    {name: 'wrong', deviceId: wrong.deviceId, relay: wrong.relayUrl, status: 'unauthorized'},
  ]});
  for (const d of [mini, locked, wrong, bare]) {
    assert.equal(d.posts('initialize').length, 0, 'a probe never opens a session');
    assert.equal(d.http.sessions.size, 0);
  }
  credentialFree(h, mini, locked, wrong, gone);
});

test('devices_use opens a session with the local client\'s own initialize params and answers with the device\'s notes; every tool then routes there, tagged with the device', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);

  const switched = await use(h, 'mini');
  assert.equal(switched.result.isError, false);
  const {note, hostNotes, tools, ...fields} = structured(switched);
  assert.deepEqual(fields, {status: 'ok', device: 'mini', previous: 'local'});
  assert.match(textOf(switched), /every tool .* now drives mini/);
  assert.match(textOf(switched), /Upstream\.\n\nHost notes:/, 'the device\'s own instructions, its host notes included');
  // Claude Code shows a client only the structured content of a result that has one (its text is dropped), so the
  // notes are in both, once each.
  assert.match(note, /every tool .* now drives mini/);
  assert.match(hostNotes, /^Upstream\.\n\nHost notes:/);
  assert.equal(textOf(switched).split('Host notes:').length, 2, 'the text carries the notes once');
  // The device's surface rules are in its own js description (issue #73), which the client never lists: the answer
  // carries it (this device has no browser surface, so no profiles_list).
  assert.deepEqual(Object.keys(tools), ['js']);
  assert.match(tools.js, /^Host rules \(cua\), before the documentation below:\n- [\s\S]*\n\nUpstream js description\.$/);
  assert.deepEqual(JSON.parse(textOf(switched).split('\n').at(-1)).tools, tools, 'the text\'s JSON line carries them');
  assert.match(note, /its js and profiles_list descriptions \(tools\) apply until devices_use switches again/);
  assertModelSeesText(switched);
  const deviceUp = mini.upstreamOf(0);
  assert.deepEqual((await deviceUp.nextRequest('initialize')).params, CLIENT_INIT, 'the device\'s runtime sees the real client');
  assert.deepEqual(structured(await h.client.call('devices_list').response).current, 'mini');

  const ran = h.client.call('js', {code: 'hostname()', timeout_ms: 5000}, {meta: {progressToken: 'p1'}});
  const js = await deviceUp.nextCall('js');
  assert.deepEqual(js.params.arguments, {code: 'hostname()', timeout_ms: 5000}, 'the client\'s own params');
  assert.equal(js.params._meta.progressToken, 'p1', 'the client\'s _meta reaches the device');
  deviceUp.text(js, 'mini.local');
  const result = (await ran.response).result;
  assert.equal(result.content[0].text, 'mini.local');
  assert.equal(result._meta['cua/device'], 'mini');
  assert.equal(typeof result._meta['cua/taskId'], 'string', 'the device\'s own task id passes through');
  assert.equal(result._meta['cua/deviceSession'], undefined, 'the session devices_use opened is not new to the model');

  const reset = h.client.call('js_reset');
  deviceUp.reply(await deviceUp.nextCall('js_reset'), {content: [{type: 'text', text: 'reset'}], isError: false});
  assert.equal((await reset.response).result._meta['cua/device'], 'mini');

  const secrets = await h.client.call('secrets_list').response;
  assert.equal(secrets.result._meta['cua/device'], 'mini');
  assert.equal(structured(secrets).code, 'secrets_not_configured', 'the device\'s own answer');

  // A JSON-RPC error from the device is relayed as an error (this device has no browser surface).
  const profiles = await h.client.call('profiles_list').response;
  assert.equal(profiles.error.code, -32602);
  assert.match(profiles.error.message, /profiles_list/);

  assert.equal(h.upstream.calls('js').length + h.upstream.calls('js_reset').length, 0, 'the local runtime saw none of it');
  credentialFree(h, mini);
});

test('devices_use is refused task_open while a task is open, local or remote; end_task on the device ends its session; naming the current target is a no-op', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);

  assert.deepEqual(structured(await use(h, 'local')), {status: 'ok', device: 'local', previous: 'local'});
  const localJs = h.client.call('js', {code: '1'});
  h.upstream.text(await h.upstream.nextCall('js'), 'local');
  await localJs.response;
  const refusedLocal = await use(h, 'mini');
  assert.equal(refusedLocal.result.isError, true);
  assert.equal(code(refusedLocal), 'task_open');
  assert.equal(mini.posts('initialize').length, 0, 'nothing was opened');
  const endLocal = h.client.call('end_task');
  h.upstream.reply(await h.upstream.nextCall('turn_ended'), {content: [], isError: false});
  assert.equal(structured(await endLocal.response).status, 'ended');

  assert.equal(structured(await use(h, 'mini')).status, 'ok');
  const deviceUp = mini.upstreamOf(0);
  const ran = h.client.call('js', {code: '2'});
  deviceUp.text(await deviceUp.nextCall('js'), 'remote');
  await ran.response;
  const refusedRemote = await use(h, 'local');
  assert.equal(code(refusedRemote), 'task_open');
  assert.match(textOf(refusedRemote), /end_task/);
  assert.equal(structured(await h.client.call('devices_list').response).current, 'mini', 'the target is unchanged');

  const ended = h.client.call('end_task');
  deviceUp.reply(await deviceUp.nextCall('turn_ended'), {content: [], isError: false});
  const endResult = (await ended.response).result;
  assert.equal(endResult.structuredContent.status, 'ended');
  assert.equal(endResult._meta['cua/device'], 'mini');
  assert.equal(mini.deletes().length, 1, 'end_task ended the device session');
  assert.equal(mini.http.sessions.size, 0, 'and the device released it before end_task answered');

  const returned = structured(await use(h, 'local'));
  assert.deepEqual({...returned, note: undefined}, {status: 'ok', device: 'local', previous: 'mini', note: undefined});
  assert.match(returned.note, /drives this machine \(local\) again/, 'said where the model reads it');
  const after = h.upstream.sent.length;
  const back = h.client.call('js', {code: 'hostname()'});
  h.upstream.text(await h.upstream.nextCall('js', {after}), 'macbook.local');
  const backResult = (await back.response).result;
  assert.equal(backResult.content[0].text, 'macbook.local');
  assert.equal(backResult._meta['cua/device'], undefined, 'a local result is not tagged');
});

test('the first call after end_task opens a new device session lazily and says its REPL state is fresh; end_task with no session answers noop without opening one', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const first = h.client.call('js', {code: '1'});
  mini.upstreamOf(0).text(await mini.upstreamOf(0).nextCall('js'), 'one');
  await first.response;
  const ended = h.client.call('end_task');
  mini.upstreamOf(0).reply(await mini.upstreamOf(0).nextCall('turn_ended'), {content: [], isError: false});
  await ended.response;

  const noop = await h.client.call('end_task').response;
  assert.equal(structured(noop).status, 'noop');
  assertModelSeesText(noop);
  assert.equal(noop.result._meta['cua/device'], 'mini');
  assert.equal(mini.posts('initialize').length, 1, 'no session was opened to say noop');

  const again = h.client.call('js', {code: '2'});
  await until(() => mini.open.opened.length === 2, 'a second device session');
  mini.upstreamOf(1).text(await mini.upstreamOf(1).nextCall('js'), 'two');
  const result = (await again.response).result;
  assert.equal(result._meta['cua/deviceSession'], 'new');
  assert.match(result.content[0].text, /new session on mini.*REPL state is fresh/);
  assert.equal(result.content.at(-1).text, 'two', 'the device\'s own content follows');
  assert.equal(mini.posts('initialize').length, 2);
});

test('a session the device ended with no task open is re-opened once and the call retried; with a task open the call answers device_session_ended', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  // Evicted, being Idle, by another client at the device's cap; the client has not noticed (its standing stream's
  // reopening is held), so the call's own POST is what the device refuses with 404.
  mini.front = entry => entry.method === 'GET';
  await mini.http.endSessions('eof');
  const retried = h.client.call('js', {code: 'after eviction'});
  await until(() => mini.open.opened.length === 2, 'the re-opened session');
  mini.front = null;
  const js = await mini.upstreamOf(1).nextCall('js');
  assert.equal(js.params.arguments.code, 'after eviction');
  mini.upstreamOf(1).text(js, 'ran once');
  const result = (await retried.response).result;
  assert.equal(result._meta['cua/deviceSession'], 'new');
  assert.match(textOf({result}), /REPL state is fresh/);
  assert.equal(result.content.at(-1).text, 'ran once');
  assert.equal(mini.upstreamOf(0).calls('js').length, 0, 'the first session never ran it');
  assert.equal(mini.posts('tools/call').filter(r => r.res.statusCode === 404).length, 1);

  // A task is open now: the session's end loses its REPL state, which no retry can bring back.
  await mini.http.endSessions('eof');
  const lost = await h.client.call('js', {code: 'needs the old state'}).response;
  assert.equal(lost.result.isError, true);
  assert.deepEqual(structured(lost), {status: 'error', code: 'device_session_ended', device: 'mini'});
  assert.match(textOf(lost), /mini.*REPL state is gone/);
  assert.equal(mini.open.opened.length, 2, 'not retried');
  assert.equal(structured(await use(h, 'local')).status, 'ok', 'the lost task does not hold the target');

  // No task open, and the client learned of the end from its standing stream first: the call is never sent on the
  // ended session, so it too is retried on a new one.
  await use(h, 'mini');
  const noticed = () => h.client.diagnostics.filter(line => /^device mini: the device ended the session/.test(line)).length;
  const before = noticed();
  await mini.http.endSessions('eof');
  await until(() => noticed() > before, 'the client noticing the end');
  const again = h.client.call('js', {code: 'after a noticed end'});
  await until(() => mini.open.opened.length === 4, 'another re-opened session');
  mini.upstreamOf(3).text(await mini.upstreamOf(3).nextCall('js'), 'fine');
  assert.equal((await again.response).result._meta['cua/deviceSession'], 'new');
  assert.equal(mini.upstreamOf(2).calls('js').length, 0);
});

test('a call running when the device ends its session answers device_session_ended, never retried', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const running = h.client.call('js', {code: 'long'});
  await mini.upstreamOf(0).nextCall('js');
  await mini.http.endSessions('eof');
  const response = await running.response;
  assert.equal(code(response), 'device_session_ended');
  assert.match(textOf(response), /whether it ran there is unknown/);
  await tick(50);
  assert.equal(mini.open.opened.length, 1, 'a js cell must not run twice');
  const next = h.client.call('js', {code: 'next'});
  await until(() => mini.open.opened.length === 2, 'a new session for the next call');
  mini.upstreamOf(1).text(await mini.upstreamOf(1).nextCall('js'), 'ok');
  assert.equal((await next.response).result._meta['cua/deviceSession'], 'new');
});

test('an elicitation from the device reaches the local client as cua-device-<n>, and its answer returns under the device\'s id, unchanged', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home, {persist: 'none'});       // the device's own mode is session
  await use(h, 'mini');
  const deviceUp = mini.upstreamOf(0);
  const ran = h.client.call('js', {code: 'open Calculator'});
  const js = await deviceUp.nextCall('js');
  deviceUp.emit({jsonrpc: '2.0', id: 7, method: 'elicitation/create', params: {message: 'Allow Calculator?', requestedSchema: {type: 'object', properties: {}}}});
  deviceUp.emit({jsonrpc: '2.0', method: 'notifications/message', params: {level: 'info', data: 'hello'}});
  const asked = await h.client.next(m => m.method === 'elicitation/create', {label: 'the elicitation'});
  assert.equal(asked.id, 'cua-device-1');
  assert.equal(asked.params.message, 'Allow Calculator?');
  assert.deepEqual((await h.client.next(m => m.method === 'notifications/message', {label: 'the notification'})).params, {level: 'info', data: 'hello'});
  h.client.send({jsonrpc: '2.0', id: 'cua-device-1', result: {action: 'accept', content: {}}});
  const answer = await deviceUp.next(m => m.id === 7 && m.method === undefined, {label: 'the answer on the device'});
  assert.deepEqual(answer.result, {action: 'accept', content: {}, _meta: {persist: 'session'}}, 'the device\'s own persist mode, not the local one');
  assert.equal(h.upstream.sent.filter(m => m.id === 'cua-device-1' || m.id === 7).length, 0, 'the local runtime never sees it');
  // A request the device withdraws is withdrawn under the id the local client knows it by.
  deviceUp.emit({jsonrpc: '2.0', id: 8, method: 'elicitation/create', params: {message: 'Allow Notes?', requestedSchema: {type: 'object', properties: {}}}});
  assert.equal((await h.client.next(m => m.method === 'elicitation/create' && m.id === 'cua-device-2', {label: 'the second elicitation'})).params.message, 'Allow Notes?');
  deviceUp.emit({jsonrpc: '2.0', method: 'notifications/cancelled', params: {requestId: 8, reason: 'the cell timed out'}});
  const withdrawn = await h.client.next(m => m.method === 'notifications/cancelled', {label: 'the withdrawal'});
  assert.deepEqual(withdrawn.params, {requestId: 'cua-device-2', reason: 'the cell timed out'});
  deviceUp.text(js, 'opened');
  assert.equal((await ran.response).result.content[0].text, 'opened');
});

test('a local cancellation becomes the device\'s notifications/cancelled; a call the device withdraws is never answered', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const deviceUp = mini.upstreamOf(0);
  const running = h.client.call('js', {code: 'long'});
  const js = await deviceUp.nextCall('js');
  const queued = h.client.call('js', {code: 'queued behind it'});
  await until(() => mini.posts('tools/call').length === 2, 'the queued call on the device');
  await tick(30);
  h.client.notify('notifications/cancelled', {requestId: queued.id, reason: 'the user pressed escape'});
  h.client.notify('notifications/cancelled', {requestId: running.id});
  const cancelled = await deviceUp.next(m => m.method === 'notifications/cancelled', {label: 'the running call\'s cancellation'});
  assert.equal(cancelled.params.requestId, js.id, 'the device runtime\'s own id for it');
  deviceUp.text(js, 'stopped');
  assert.equal((await running.response).result.content[0].text, 'stopped', 'a dispatched call still answers');
  await tick(100);
  assert.deepEqual(h.client.responsesFor(queued.id), [], 'the withdrawn call is never answered');
  assert.equal(deviceUp.calls('js').length, 1);
});

test('a call cancelled while its lazy open is under way is never answered, and the open is abandoned', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const first = h.client.call('js', {code: '1'});
  mini.upstreamOf(0).text(await mini.upstreamOf(0).nextCall('js'), 'one');
  await first.response;
  const ended = h.client.call('end_task');
  mini.upstreamOf(0).reply(await mini.upstreamOf(0).nextCall('turn_ended'), {content: [], isError: false});
  await ended.response;

  let held = null;
  mini.front = entry => entry.message?.method === 'initialize' && (held = entry, true);
  const opening = h.client.call('js', {code: 'never'});
  await until(() => held, 'the held initialize');
  h.client.notify('notifications/cancelled', {requestId: opening.id});
  await tick(100);
  assert.deepEqual(h.client.responsesFor(opening.id), []);
  mini.front = null;
  const next = h.client.call('js', {code: 'next'});
  await until(() => mini.open.opened.length === 2, 'a fresh open');
  mini.upstreamOf(1).text(await mini.upstreamOf(1).nextCall('js'), 'fine');
  assert.equal((await next.response).result._meta['cua/deviceSession'], 'new');
});

test('a devices_use cancelled while the device lists its tools is withdrawn, even when the device answers the list anyway', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  let held = null;
  mini.front = entry => entry.message?.method === 'tools/list' && (held = entry, true);
  const switching = h.client.call('devices_use', {device: 'mini'});
  await until(() => held, 'the held tools/list');
  h.client.notify('notifications/cancelled', {requestId: switching.id});
  await tick(50);
  held.res.writeHead(200, {'Content-Type': 'application/json'});
  held.res.end(JSON.stringify({jsonrpc: '2.0', id: held.message.id, result: {tools: UPSTREAM_TOOLS}}));
  await until(() => mini.deletes().length, 'the new session ended');
  assert.deepEqual(h.client.responsesFor(switching.id), [], 'a withdrawn request is never answered');
  mini.front = null;
  assert.equal(structured(await h.client.call('devices_list').response).current, 'local', 'the target is unchanged');
});

test('a POST stream cut mid-call is resumed by Last-Event-ID and the result delivered in the same call, with no new initialize', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const deviceUp = mini.upstreamOf(0);
  const ran = h.client.call('js', {code: 'long'});
  const js = await deviceUp.nextCall('js');
  await tick(30);
  mini.posts('tools/call')[0].res.destroy();
  await until(() => mini.requests.some(r => r.method === 'GET' && r.headers['last-event-id']), 'the resume');
  deviceUp.text(js, 'finished while the stream was down');
  const result = (await ran.response).result;
  assert.equal(result.content[0].text, 'finished while the stream was down');
  assert.equal(result._meta['cua/deviceSession'], undefined);
  assert.equal(mini.posts('initialize').length, 1);
  assert.equal(mini.posts('tools/call').length, 1, 'never resent');
});

test('devices_use failures are classified and leave the target unchanged', async t => {
  const home = userHome(t);
  const mini = await device(t);
  const wrong = await device(t);
  const bare = await device(t);
  const busy = await device(t);
  const broken = await device(t);
  const unlisted = await device(t);
  await register(home, 'mini', mini);
  await register(home, 'unlisted', unlisted);
  await register(home, 'wrong', wrong, {credential: 'f'.repeat(64)});
  await register(home, 'bare', bare, {credential: null});
  await register(home, 'busy', busy);
  await register(home, 'broken', broken);
  addDevice({env: home.env, name: 'gone', relayUrl: 'http://127.0.0.1:1', deviceId: randomBytes(16).toString('base64url')});
  await home.store.write(clientSecretKey((await import('../src/remote/devices.mjs')).readDevices({env: home.env}).gone.deviceId), 'a'.repeat(64));
  broken.open.failWith = 'runtime_not_installed';
  // A device whose session cannot list its tools (where its surface rules are) is not switched to.
  unlisted.front = entry => {
    if (entry.message?.method !== 'tools/list') return false;
    entry.res.writeHead(200, {'Content-Type': 'application/json'});
    entry.res.end(JSON.stringify({jsonrpc: '2.0', id: entry.message.id, error: {code: -32603, message: 'no tools'}}));
    return true;
  };
  // Another client holds the busy device's only session with a call running.
  const other = await openDeviceSession({endpoint: `${busy.relayUrl}/d/${busy.deviceId}/mcp`, credential: busy.credential, initializeParams: CLIENT_INIT});
  t.after(() => other.close());
  other.request('tools/call', {name: 'js', arguments: {code: 'busy'}}).catch(() => {});
  await busy.upstreamOf(0).nextCall('js');
  const h = await local(t, home);
  await use(h, 'mini');

  const cases = {
    nowhere: 'device_unknown', bare: 'credential_missing', wrong: 'device_unauthorized', gone: 'device_offline',
    busy: 'session_limit', broken: 'device_failed', unlisted: 'device_protocol',
  };
  for (const [name, expected] of Object.entries(cases)) {
    const response = await use(h, name);
    assert.equal(response.result.isError, true, name);
    assert.equal(code(response), expected, `${name}: ${textOf(response)}`);
    assert.equal(structured(await h.client.call('devices_list').response).current, 'mini', `${name}: the target is unchanged`);
  }
  assert.match(textOf(await use(h, 'bare')), new RegExp(`/secret ${clientSecretKey(bare.deviceId)}`), 'the user\'s step is named');
  assert.match(textOf(await use(h, 'broken')), /runtime_not_installed/);
  assert.equal(mini.http.sessions.size, 1, 'the current device session is kept');
  assert.equal(unlisted.http.sessions.size, 0, 'the session that could not list its tools is ended');
  const invalid = await h.client.call('devices_use', {}).response;
  assert.equal(invalid.error.code, -32602);
  credentialFree(h, mini, wrong, busy, broken, unlisted);
});

test('switching from one device to another ends the first device\'s session; the local connection\'s close ends the current one before closed settles', async t => {
  const home = userHome(t);
  const mini = await device(t);
  const macbook = await device(t);
  await register(home, 'mini', mini);
  await register(home, 'macbook', macbook);
  const h = harness({server: {devices: deviceDirectory({env: home.env})}});
  await initialized(h);
  await use(h, 'mini');
  assert.deepEqual(switchFields(await use(h, 'macbook')), {status: 'ok', device: 'macbook', previous: 'mini'});
  assert.equal(mini.deletes().length, 1);
  assert.equal(mini.http.sessions.size, 0);
  assert.equal(macbook.http.sessions.size, 1);

  h.client.eof();
  await h.server.closed;
  assert.equal(macbook.deletes().length, 1);
  assert.equal(macbook.http.sessions.size, 0, 'released before the local connection closed');
});

test('calls that arrive while devices_use is switching wait for it, so each runs on the target its arrival order implies', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  let held = null;
  mini.front = entry => entry.message?.method === 'initialize' && (held = entry, true);
  const switching = h.client.call('devices_use', {device: 'mini'});
  const ran = h.client.call('js', {code: 'after the switch'});
  await until(() => held, 'the held initialize');
  await tick(30);
  assert.equal(h.upstream.calls('js').length, 0, 'the call did not run locally meanwhile');
  mini.front = null;
  mini.requests.splice(mini.requests.indexOf(held), 1);
  // Hand the held initialize to the handler now.
  const replay = await fetch(`${mini.relayUrl}/d/${mini.deviceId}/mcp`, {method: 'POST', headers: held.headers, body: held.body});
  held.res.writeHead(replay.status, Object.fromEntries(replay.headers));
  held.res.end(Buffer.from(await replay.arrayBuffer()));
  assert.equal(structured(await switching.response).status, 'ok');
  const js = await mini.upstreamOf(0).nextCall('js');
  mini.upstreamOf(0).text(js, 'on mini');
  assert.equal((await ran.response).result._meta['cua/device'], 'mini');
});

// Ends the device task on `mini` (session n) so the next call opens a session lazily.
async function endRemoteTask(h, mini, n = 0) {
  const ran = h.client.call('js', {code: 'task'});
  mini.upstreamOf(n).text(await mini.upstreamOf(n).nextCall('js'), 'done');
  await ran.response;
  const ended = h.client.call('end_task');
  mini.upstreamOf(n).reply(await mini.upstreamOf(n).nextCall('turn_ended'), {content: [], isError: false});
  await ended.response;
}

// Holds the next initialize the device receives; release() hands it to the handler.
function holdInitialize(d) {
  const hold = {entry: null};
  d.front = entry => entry.message?.method === 'initialize' && (hold.entry = entry, true);
  hold.release = async () => {
    d.front = null;
    const {entry} = hold;
    const replay = await fetch(`${d.relayUrl}/d/${d.deviceId}/mcp`, {method: 'POST', headers: entry.headers, body: entry.body});
    entry.res.writeHead(replay.status, Object.fromEntries(replay.headers));
    entry.res.end(Buffer.from(await replay.arrayBuffer()));
  };
  return hold;
}

test('a js waiting for its lazy open already holds the task open: devices_use is refused task_open', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  await endRemoteTask(h, mini);
  const hold = holdInitialize(mini);
  const ran = h.client.call('js', {code: 'opening'});
  await until(() => hold.entry, 'the held initialize');
  assert.equal(code(await use(h, 'local')), 'task_open');
  await hold.release();
  mini.upstreamOf(1).text(await mini.upstreamOf(1).nextCall('js'), 'ran');
  assert.equal((await ran.response).result.content.at(-1).text, 'ran');
  assert.equal(mini.http.sessions.size, 1, 'the session with the open task was kept');
  assert.equal(code(await use(h, 'local')), 'task_open');
});

test('the new-session note goes on the first answer a lazily opened session gives, once, even when the call that opened it was withdrawn', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  await endRemoteTask(h, mini);
  const hold = holdInitialize(mini);
  const opener = h.client.call('js', {code: 'withdrawn'});
  await until(() => hold.entry, 'the held initialize');
  const secrets = [h.client.call('secrets_list'), h.client.call('secrets_list')];
  await tick(20);
  h.client.notify('notifications/cancelled', {requestId: opener.id});
  await hold.release();
  const listed = await Promise.all(secrets.map(async call => (await call.response).result));
  assert.deepEqual(listed.map(result => result._meta['cua/deviceSession']).filter(Boolean), ['new'], 'one note for the session, on the first answer');
  assert.match(listed.find(result => result._meta['cua/deviceSession']).content[0].text, /new session on mini/);
  const after = h.client.call('js', {code: 'later'});
  mini.upstreamOf(1).text(await mini.upstreamOf(1).nextCall('js'), 'later');
  assert.equal((await after.response).result._meta['cua/deviceSession'], undefined, 'said once per session');
  assert.deepEqual(h.client.responsesFor(opener.id), []);
  assert.equal(mini.upstreamOf(1).calls('js').length, 1, 'the withdrawn call never ran');
});

test('stray ids are dropped: an answer to a cua-device- id no longer awaited, and a device cancellation naming no request of its', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const deviceUp = mini.upstreamOf(0);
  const ran = h.client.call('js', {code: 'x'});
  const js = await deviceUp.nextCall('js');
  h.client.send({jsonrpc: '2.0', id: 'cua-device-99', result: {action: 'accept', content: {}}});
  deviceUp.emit({jsonrpc: '2.0', method: 'notifications/cancelled', params: {requestId: 42}});
  deviceUp.emit({jsonrpc: '2.0', method: 'notifications/message', params: {level: 'info', data: 'after'}});
  await h.client.next(m => m.method === 'notifications/message', {label: 'the later notification'});
  assert.equal(h.client.frames.filter(m => m.method === 'notifications/cancelled').length, 0, 'the device\'s raw id never reaches the client');
  await tick(30);
  assert.equal(h.upstream.sent.filter(m => m.id === 'cua-device-99').length, 0, 'never sent to the local runtime');
  assert.equal(deviceUp.sent.filter(m => m.id === 'cua-device-99').length, 0);
  assert.ok(h.client.diagnostics.some(line => /cua-device-99.*dropped/.test(line)));
  deviceUp.text(js, 'x');
  await ran.response;
});

test('end_task on a device gone offline answers device_offline with ended:false and frees the target', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const ran = h.client.call('js', {code: 'x'});
  mini.upstreamOf(0).text(await mini.upstreamOf(0).nextCall('js'), 'x');
  await ran.response;
  mini.front = entry => {
    entry.res.writeHead(503, {'Content-Type': 'application/json'});
    entry.res.end(JSON.stringify({jsonrpc: '2.0', id: null, error: {code: -32000, message: 'cua-relay: device offline'}}));
    return true;
  };
  const ended = await h.client.call('end_task').response;
  assert.deepEqual(structured(ended), {status: 'error', ended: false, code: 'device_offline', device: 'mini'});
  assert.match(textOf(ended), /the device session is closed; devices_use still works/);
  assert.deepEqual(switchFields(await use(h, 'local')), {status: 'ok', device: 'local', previous: 'mini'});
});

test('a cancelled devices_use is never answered and leaves the target; a js queued behind a switch can be cancelled and never runs', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  let hold = holdInitialize(mini);
  const switching = h.client.call('devices_use', {device: 'mini'});
  await until(() => hold.entry, 'the held initialize');
  h.client.notify('notifications/cancelled', {requestId: switching.id});
  await tick(50);
  assert.deepEqual(h.client.responsesFor(switching.id), []);
  assert.equal(structured(await h.client.call('devices_list').response).current, 'local');
  hold.entry.res.destroy();

  hold = holdInitialize(mini);
  const again = h.client.call('devices_use', {device: 'mini'});
  await until(() => hold.entry, 'the second held initialize');
  const queued = h.client.call('js', {code: 'never'});
  await tick(20);
  h.client.notify('notifications/cancelled', {requestId: queued.id});
  await hold.release();
  assert.equal(structured(await again.response).status, 'ok');
  await tick(50);
  assert.deepEqual(h.client.responsesFor(queued.id), []);
  assert.equal(mini.upstreamOf(0).calls('js').length + h.upstream.calls('js').length, 0);
});

test('a session end with no task open retries secrets_list once on a new session', async t => {
  const home = userHome(t);
  const mini = await device(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  mini.front = entry => entry.method === 'GET';
  await mini.http.endSessions('eof');
  const listed = h.client.call('secrets_list');
  await until(() => mini.open.opened.length === 2, 'the re-opened session');
  mini.front = null;
  const result = (await listed.response).result;
  assert.equal(result.structuredContent.code, 'secrets_not_configured', 'the device\'s answer');
  assert.equal(result._meta['cua/deviceSession'], 'new');
  assert.match(result.structuredContent['cua/note'], /new session on mini.*REPL state is fresh/, 'in the structured content too, which is all Claude Code shows');
});

test('closing the connection answers what is in flight connection_closing: a remote js, and a devices_use still opening', async t => {
  const home = userHome(t);
  const mini = await device(t);
  const other = await device(t);
  await register(home, 'mini', mini);
  await register(home, 'other', other);
  const h = harness({server: {devices: deviceDirectory({env: home.env})}});
  await initialized(h);
  await use(h, 'mini');
  await endRemoteTask(h, mini);
  const ran = h.client.call('js', {code: 'long'});
  await until(() => mini.open.opened.length === 2, 'the lazy session');
  await mini.upstreamOf(1).nextCall('js');
  h.client.eof();
  await h.server.closed;
  const response = await ran.response;
  assert.equal(code(response), 'connection_closing');
  assert.doesNotMatch(textOf(response), /next call/);
  assert.equal(mini.http.sessions.size, 0);

  const second = await device(t);
  await register(home, 'second', second);
  const h2 = harness({server: {devices: deviceDirectory({env: home.env})}});
  await initialized(h2);
  const hold = holdInitialize(second);
  const switching = h2.client.call('devices_use', {device: 'second'});
  await until(() => hold.entry, 'the held initialize');
  h2.client.eof();
  await h2.server.closed;
  assert.equal(code(await switching.response), 'connection_closing');
  hold.entry.res.destroy();
});

test('a call queued between two devices_use runs on the target of the first, and the second is refused task_open', async t => {
  const home = userHome(t);
  const mini = await device(t);
  const mac = await device(t);
  await register(home, 'mini', mini);
  await register(home, 'mac', mac);
  const h = await local(t, home);
  const first = h.client.call('devices_use', {device: 'mini'});
  const ran = h.client.call('js', {code: 'on mini'});
  const second = h.client.call('devices_use', {device: 'mac'});
  assert.equal(structured(await first.response).status, 'ok');
  const js = await mini.upstreamOf(0).nextCall('js');
  assert.equal(js.params.arguments.code, 'on mini');
  const refused = await second.response;
  assert.equal(code(refused), 'task_open');
  assert.equal(mac.posts('initialize').length, 0, 'the second switch opened nothing');
  mini.upstreamOf(0).text(js, 'mini');
  const result = (await ran.response).result;
  assert.equal(result._meta['cua/device'], 'mini');
  assert.equal(structured(await h.client.call('devices_list').response).current, 'mini');
});

test('a connection closing while devices_use DELETEs the previous device\'s session ends the new one too and answers connection_closing before closed settles', async t => {
  const home = userHome(t);
  const mini = await device(t);
  const mac = await device(t);
  await register(home, 'mini', mini);
  await register(home, 'mac', mac);
  const h = harness({server: {devices: deviceDirectory({env: home.env})}});
  await initialized(h);
  await use(h, 'mini');
  let heldDelete = null;
  mini.front = entry => entry.method === 'DELETE' && (heldDelete = entry, true);
  const switching = h.client.call('devices_use', {device: 'mac'});
  await until(() => heldDelete, 'mini\'s held DELETE');
  assert.equal(mac.http.sessions.size, 1, 'mac\'s session is open, not yet the target');
  h.client.eof();
  await h.server.closed;
  assert.equal(mac.deletes().length, 1, 'the new device\'s session is DELETEd');
  assert.equal(mac.http.sessions.size, 0);
  // Asserted as answered: the devices_use settles inside the close, before its final flush.
  assert.equal(h.client.responsesFor(switching.id).length, 1, 'answered before closed settled');
  assert.equal(code(h.client.responsesFor(switching.id)[0]), 'connection_closing');
  heldDelete.res.destroy();
});

test('devices_list distinguishes an unreachable relay from an unlinked device and groups relay outages', async t => {
  const entries = [
    {name: 'a', deviceId: 'a', relayUrl: 'https://down.example'},
    {name: 'b', deviceId: 'b', relayUrl: 'https://down.example'},
    {name: 'c', deviceId: 'c', relayUrl: 'https://live.example'},
  ];
  const probes = {a: {status: 'offline', code: 'timeout'}, b: {status: 'offline', code: 'relay_unreachable'}, c: {status: 'offline'}};
  const h = await local(t, userHome(t), {devices: {list: async () => entries, probe: async name => probes[name]}});
  const response = await h.client.call('devices_list', {}).response;
  const fields = structured(response);
  assert.match(fields.devices.find(d => d.name === 'a').guidance, /relay origin.*not answering/i);
  assert.match(fields.devices.find(d => d.name === 'c').guidance, /relay.*answered.*no live link/i);
  assert.match(fields.guidance, /every device.*https:\/\/down.example/i);
  assert.equal(fields.guidance.split('\n').length, 1);
  assertModelSeesText(response, 'https://down.example');
  probes.b = {status: 'online'};
  const mixed = structured(await h.client.call('devices_list', {}).response);
  assert.equal(mixed.guidance, undefined, 'a healthy device on the same relay rules out an all-device outage');
});

test('devices_list curl guidance passes IPv6 relay origins intact through zsh',
  {skip: !existsSync('/bin/zsh') && 'needs zsh for the IPv6 guidance regression'}, async t => {
  const home = userHome(t);
  const entries = [
    {name: 'loopback', deviceId: 'loopback', relayUrl: 'http://[::1]:17800'},
    {name: 'hosted', deviceId: 'hosted', relayUrl: 'https://[2001:db8::1]'},
  ];
  const h = await local(t, home, {devices: {list: async () => entries, probe: async () => ({status: 'offline', code: 'relay_unreachable'})}});
  const response = await h.client.call('devices_list', {}).response;
  const fields = structured(response);
  for (const entry of entries) {
    const guidance = fields.devices.find(device => device.name === entry.name).guidance;
    assertModelSeesText(response, guidance);
    const command = guidance.match(/\bcurl .+?(?=, and\b)/)?.[0];
    assert.ok(command, 'the guidance supplies a curl command');
    // A shell-local curl double prints argv; no network request or shell startup files are used.
    const run = spawnSync('/bin/zsh', ['-f', '-c', `curl() { printf '%s\\n' "$@"; }\n${command}`],
      {env: {...process.env, HOME: home.env.HOME}, cwd: home.env.HOME, encoding: 'utf8'});
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, `${entry.relayUrl}/\n`);
  }
});

// The agent cursor of a remote session (#235's spec, "Remote devices"): the client's own context goes in the device
// session's initialize parameters as `cua/cursor`, and reaches that session's open on the device checked.
test('a device session\'s initialize carries the client\'s cursor context as cua/cursor; without one, no key', async t => {
  const home = userHome(t);
  const opened = [];
  const base = inProcessConnections();
  const wrapped = async options => { opened.push(options.cursor); return base(options); };
  wrapped.opened = base.opened;
  const mini = await device(t, {open: wrapped});
  await register(home, 'mini', mini);
  const context = {label: 'cursor235', color: '#8250df', enabled: true};
  const h = await local(t, home, {cursorContext: () => Promise.resolve(context)});
  assert.equal((await use(h, 'mini')).result.isError, false);
  const [init] = mini.posts('initialize');
  assert.deepEqual(init.message.params['cua/cursor'], context);
  assert.deepEqual(init.message.params.clientInfo, CLIENT_INIT.clientInfo, 'the client\'s own params beside it');
  assert.deepEqual(opened, [context], 'the device\'s open is given it, checked');
  const plain = await device(t);
  await register(home, 'plain', plain);
  const other = await local(t, home, {cursorContext: () => Promise.resolve({label: null, color: '#57606a', enabled: false})});
  assert.equal((await use(other, 'plain')).result.isError, false);
  assert.deepEqual(plain.posts('initialize')[0].message.params['cua/cursor'], {color: '#57606a', enabled: false}, 'no label: none sent');
  const none = await device(t);
  await register(home, 'none', none);
  const bare = await local(t, home);
  assert.equal((await use(bare, 'none')).result.isError, false);
  assert.equal(Object.hasOwn(none.posts('initialize')[0].message.params, 'cua/cursor'), false);
});


// ---- #712: element index floors across a device's sessions ----
// end_task closes the device session, so the next task's device-side server and runtime started with no floors. The
// connection now carries, per device identity and per displayed name, the highest next index the device reported, and
// seeds every new session with it, so cua's macOS engine service there numbers each app on from it and an element ID
// the model kept from an earlier task is refused, never re-aimed (the service's half: services-engine-service.test.mjs,
// '#712: a device session's seed'). The model is told nothing of it: a new session's note says to observe again.
const CALC = '/System/Applications/Calculator.app';
const NOTES = '/System/Applications/Notes.app';
const FRESH = device => `cua: this is a new session on ${device}: its REPL state is fresh (rebind apps and tabs, and observe again before using an element ID).`;
const TOOK_EFFECT = 'The call ran there and may already have taken effect: observe the app before acting again, and do not simply repeat the call.';
// A session served by cua's macOS engine service through cua's own host, the one that honours the seed; its runtime's
// host declares so in each handshake (`open.honoursSeed`), as cua's own host does (src/repl-host/tools.mjs).
const FLOOR_AWARE = {replHost: 'cua', engine: 'cua', platform: 'darwin', surfaces: ['computer'], nativeEngine: {engine: 'cua', version: '0.4.31', build: 'test'}};
const floorAware = async t => {
  const d = await device(t, {server: FLOOR_AWARE});
  d.open.honoursSeed = true;
  return d;
};
// The seed the nth initialize sent to `d` carried.
const seedSent = (d, n) => d.posts('initialize')[n].message.params['cua/indexSeed'];
const meta = response => response.result?._meta ?? {};
const noSeedKeys = (response, label) => {
  assert.equal(Object.hasOwn(meta(response), 'cua/indexSeed'), false, `${label}: the model never sees the reports`);
  assert.equal(Object.hasOwn(meta(response), 'cua/indexFloors'), false, `${label}: nor any floors`);
};

const CUA_ENGINE = {engine: 'cua', version: '0.4.31', build: 'test'};
// What a runtime's engine service puts in a result after an observation that issued indexes up to `floors`: `service`
// 'current' attests the seed it numbered from (#712); 'older' (cua's service before #712, the brand still cua) does not.
const serviceMeta = (floors, seed, service = 'current') => (floors ? {'cua/nativeEngine': CUA_ENGINE, 'cua/indexFloors': floors,
  ...(service === 'current' && seed !== undefined ? {'cua/indexSeedApplied': seed} : {})} : {});

// One js on `d`'s nth session, whose runtime's service reports `floors` (null: a cell that never reached the service)
// → {js: what that runtime was sent, response: the local client's answer}.
async function runReporting(h, d, n, floors, {code = 'await cua.getApp("Calculator")', clientMeta, text = 'tree', service = 'current', runtimeMeta = {}} = {}) {
  // Counted before the call: a lazily opened session can answer its handshake and take the js between two polls.
  const after = d.open.opened[n]?.upstream.sent.length ?? 0;
  const call = h.client.call('js', {code}, clientMeta ? {meta: clientMeta} : undefined);
  await until(() => d.open.opened.length > n, `the device's session ${n}`);
  const up = d.upstreamOf(n);
  const js = await up.nextCall('js', {after});
  up.text(js, text, {_meta: {...serviceMeta(floors, js.params._meta?.['cua/indexSeed'], service), ...runtimeMeta}});
  return {js, response: await call.response};
}

async function endTaskOn(h, d, n) {
  const up = d.upstreamOf(n);
  const after = up.sent.length;
  const ended = h.client.call('end_task');
  up.reply(await up.nextCall('turn_ended', {after}), {content: [], isError: false});
  return (await ended.response).result;
}

// Hands `entry` to the device's handler as `message` (default: what the client sent), with what the device answers
// held back until the returned release() when `hold` (then written to a client that may have gone).
function forward(d, entry, {message, hold = false} = {}) {
  const res = entry.res;
  const held = [];
  let released = !hold;
  const flush = () => { for (const [op, args] of held.splice(0)) if (!res.destroyed && !res.writableEnded) res[op](...args); };
  const step = op => (...args) => { held.push([op, args]); if (released) flush(); };
  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });
  const body = message === undefined ? entry.body : Buffer.from(JSON.stringify(message));
  d.http.handle({method: entry.method, url: '/mcp', headers: entry.headers, body: [body], signal: controller.signal},
    {writeHead: step('writeHead'), write: step('write'), end: step('end')});
  return () => { released = true; flush(); };
}

// The front answering a tools/call in the device's place with `result`.
function answer(entry, result) {
  entry.res.writeHead(200, {'Content-Type': 'application/json'});
  entry.res.end(JSON.stringify({jsonrpc: '2.0', id: entry.message.id, result}));
}
const toolCall = (entry, name, code) => entry.method === 'POST' && entry.message?.method === 'tools/call' && entry.message.params?.name === name
  && (code === undefined || entry.message.params.arguments?.code === code);

test('#712: two tasks on one device: the second session is seeded with the highest index the first reported; a client\'s own keys decide nothing and the model sees none', async t => {
  const home = userHome(t);
  const mini = await floorAware(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  const switched = await use(h, 'mini');
  assert.equal(seedSent(mini, 0), 0, 'the first session is offered 0');
  assert.match(structured(switched).note, /in a new session there \(its REPL state is fresh: rebind apps and tabs, and observe again before using an element ID\)/);
  assert.equal(Object.hasOwn((await mini.upstreamOf(0).nextRequest('initialize')).params, 'cua/indexSeed'), false, 'the device\'s runtime never sees the key');

  const first = await runReporting(h, mini, 0, {[CALC]: 23, [NOTES]: 4});
  assert.equal(first.js.params._meta['cua/indexSeed'], 0);
  noSeedKeys(first.response, 'the first task');
  noSeedKeys({result: await endTaskOn(h, mini, 0)}, 'end_task');
  assert.equal(mini.deletes().length, 1, 'end_task ended the first session');

  const second = await runReporting(h, mini, 1, {[CALC]: 30}, {clientMeta: {'cua/indexSeed': 0, 'cua/indexFloors': {[CALC]: 0}}});
  assert.equal(seedSent(mini, 1), 23, 'the next open is seeded with the highest next index any app of the first session reached');
  assert.equal(second.js.params._meta['cua/indexSeed'], 23, 'its runtime numbers every app on from it, whatever the client sent');
  assert.equal(Object.hasOwn(second.js.params._meta, 'cua/indexFloors'), false, 'and is given no floors the client wrote');
  assert.equal(second.response.result.content[0].text, FRESH('mini'), 'the note claims nothing about earlier IDs: it says to observe again');
  noSeedKeys(second.response, 'the second task');
  await endTaskOn(h, mini, 1);
  await runReporting(h, mini, 2, null);
  assert.equal(seedSent(mini, 2), 30, 'and the third with what the second reached');
});

test('#712: a js that end_task overtook is never shown, the next session\'s seed covers what it ran though its answer arrives after that session\'s initialize, and the retired session announces nothing', async t => {
  const home = userHome(t);
  const mini = await floorAware(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  assert.equal(structured(await h.client.call('end_task').response).status, 'noop', 'devices_use\'s session ends with no task');
  let releaseA = null;
  let holdDeletes = false;
  const deletes = [];
  mini.front = entry => {
    if (entry.method === 'DELETE' && holdDeletes) return Boolean(deletes.push(entry));
    if (!toolCall(entry, 'js', 'A')) return false;
    releaseA = forward(mini, entry, {hold: true});
    return true;
  };
  holdDeletes = true;
  // A opens the next session lazily, so that session's first answer, were it shown, would announce it.
  const a = h.client.call('js', {code: 'A'});
  await until(() => mini.open.opened.length === 2, 'A\'s session');
  const l1 = mini.upstreamOf(1);
  l1.text(await l1.nextCall('js'), 'A-RESULT', {_meta: serviceMeta({[CALC]: 23}, 0)});
  await until(() => releaseA !== null, 'the device to have A');
  // The device has answered A on a stream the client has not read; end_task, which the device answers only after A,
  // reaches the client first, and the client's DELETE of that session is held.
  const ended = h.client.call('end_task');
  l1.reply(await l1.nextCall('turn_ended'), {content: [], isError: false});
  await until(() => deletes.length === 1, 'the retired session\'s DELETE');

  const b = h.client.call('js', {code: 'B'});
  await until(() => mini.posts('initialize').length === 3, 'the next session\'s initialize');
  releaseA();   // A's answer arrives now, after that initialize is out
  const l2 = mini.upstreamOf(2);
  l2.text(await l2.nextCall('js'), 'B-RESULT');
  const bResult = (await b.response).result;
  assert.deepEqual(bResult.content.map(item => item.text), [FRESH('mini'), 'B-RESULT'], 'the new session announces itself');
  assert.equal(seedSent(mini, 2), 23, 'end_task\'s answer carried what A ran');
  holdDeletes = false;
  for (const entry of deletes) forward(mini, entry);
  const endedResult = (await ended.response).result;
  assert.equal(endedResult.structuredContent.status, 'ended');
  assert.equal(endedResult._meta['cua/deviceSession'], undefined, 'a retired session announces nothing');
  assert.doesNotMatch(JSON.stringify(endedResult), /new session/, 'its answer is the completion status alone');
  const aAnswer = (await a.response).result;
  assert.equal(aAnswer.structuredContent?.code, 'device_session_ended', `the closed session settled A, never its late answer: ${JSON.stringify(aAnswer.content)}`);
  await tick(20);
  assert.equal(h.client.responsesFor(a.id).length, 1, 'A was answered once');
  assert.doesNotMatch(JSON.stringify(h.client.frames), /A-RESULT/, 'and its result never reached the model');
});

test('#712: the seed follows the device and the name: an alias shares its device\'s number, another device keeps its own, and a name pointed elsewhere keeps every number it has denoted, on devices_use and a lazy reopen', async t => {
  const home = userHome(t);
  const a = await floorAware(t);
  const b = await floorAware(t);
  await register(home, 'mini', a);
  await register(home, 'twin', a);
  await register(home, 'other', b);
  const h = await local(t, home);
  await use(h, 'mini');
  await runReporting(h, a, 0, {[CALC]: 23});
  await endTaskOn(h, a, 0);
  await use(h, 'other');
  assert.equal(seedSent(b, 0), 0, 'another device starts from its own');
  await runReporting(h, b, 0, {[NOTES]: 5});
  await endTaskOn(h, b, 0);
  await use(h, 'local');
  await use(h, 'twin');
  assert.equal(seedSent(a, 1), 23, 'an alias of the same device carries its number');
  await use(h, 'mini');
  assert.equal(seedSent(a, 2), 23);
  await runReporting(h, a, 2, {[CALC]: 30});
  await endTaskOn(h, a, 2);
  // `mini` is pointed at the other device while the connection lives: its next session, opened lazily, is b's, and is
  // seeded above every ID `mini` ever showed.
  addDevice({env: home.env, name: 'mini', relayUrl: b.relayUrl, deviceId: b.deviceId, replace: true});
  await runReporting(h, b, 1, {[NOTES]: 7});
  assert.equal(seedSent(b, 1), 30, 'the lazy reopen of the repointed name: a\'s 30, not b\'s 5');
  await endTaskOn(h, b, 1);
  await use(h, 'local');
  await use(h, 'mini');
  assert.equal(seedSent(b, 2), 30, 'and devices_use the same');
  await use(h, 'other');
  assert.equal(seedSent(b, 3), 30, 'b\'s own number, which now counts what its session under `mini` numbered from 30');
  for (const d of [a, b]) for (const post of d.posts('initialize')) assert.deepEqual(Object.keys(post.message.params).filter(key => key.startsWith('cua/')), ['cua/indexSeed'], 'no name and no app path crosses');
});

test('#712: a device refuses a seed that is no integer from 0 to the limit before a session opens; at the limit it takes it, and its runtime and reports see it', async t => {
  const mini = await floorAware(t);
  const endpoint = `${mini.relayUrl}/d/${mini.deviceId}/mcp`;
  for (const seed of ['23', -1, 1.5, SEED_LIMIT + 1, Number.MAX_SAFE_INTEGER, null, {}]) {
    const response = await fetch(endpoint, {method: 'POST', headers: {authorization: `Bearer ${mini.credential}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json'},
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'initialize', params: {...CLIENT_INIT, 'cua/indexSeed': seed}})});
    assert.equal(response.status, 400, JSON.stringify(seed));
    assert.match((await response.json()).error.message, /^cua: index_seed_invalid: /);
  }
  assert.equal(mini.open.opened.length, 0, 'no session opened');

  const session = await openDeviceSession({endpoint, credential: mini.credential, initializeParams: {...CLIENT_INIT, 'cua/indexSeed': 3}, indexSeed: SEED_LIMIT});
  t.after(() => session.close());
  assert.equal(session.initializeResult._meta['cua/indexSeed'], SEED_LIMIT, 'the handshake acknowledges the seed it took');
  assert.equal(mini.posts('initialize').at(-1).message.params['cua/indexSeed'], SEED_LIMIT, 'the client\'s own key is never what is sent');
  const up = mini.upstreamOf(0);
  const cell = async (meta, clientMeta = {}) => {
    const after = up.sent.length;
    const ran = session.request('tools/call', {name: 'js', arguments: {code: '1'}, _meta: clientMeta});
    const js = await up.nextCall('js', {after});
    up.text(js, 'tree', {_meta: meta});
    return {js, result: (await ran).result};
  };
  const plain = await cell({}, {'cua/indexSeed': 0});
  assert.equal(plain.js.params._meta['cua/indexSeed'], SEED_LIMIT, 'a client\'s per-call key is dropped');
  assert.equal(plain.result._meta['cua/indexSeed'], SEED_LIMIT, 'every result reports from the first: a cell that never reached the service, the seed');
  const attested = await cell(serviceMeta({[CALC]: SEED_LIMIT + 3}, SEED_LIMIT));
  assert.equal(attested.result._meta['cua/indexSeed'], SEED_LIMIT + 3, 'the highest floor kept, past the seed');
  assert.equal(Object.hasOwn(attested.result._meta, 'cua/indexSeedApplied'), false, 'the service\'s attestation stays on the device');
});

test('#712: only cua\'s macOS engine service through cua\'s own host takes the seed: Linux and the vendor\'s engine or host neither acknowledge nor report, and their sessions number as before', async t => {
  const runtimes = {
    linux: {replHost: 'cua', engine: 'cua', platform: 'linux', surfaces: ['computer']},
    'vendor engine': {replHost: 'cua', engine: 'vendor', platform: 'darwin', surfaces: ['computer'], nativeEngine: {engine: 'vendor', version: '1', build: 'b'}},
    'vendor host': {replHost: 'vendor', engine: 'vendor', platform: 'darwin', surfaces: ['computer'], nativeEngine: {engine: 'vendor', version: '1', build: 'b'}},
  };
  for (const [label, server] of Object.entries(runtimes)) {
    const d = await device(t, {server});
    const session = await openDeviceSession({endpoint: `${d.relayUrl}/d/${d.deviceId}/mcp`, credential: d.credential, initializeParams: CLIENT_INIT, indexSeed: 23});
    t.after(() => session.close());
    assert.equal(Object.hasOwn(session.initializeResult._meta ?? {}, 'cua/indexSeed'), false, `${label}: not acknowledged`);
    const ran = session.request('tools/call', {name: 'js', arguments: {code: '1'}});
    const js = await d.upstreamOf(0).nextCall('js');
    assert.equal(Object.hasOwn(js.params._meta, 'cua/indexSeed'), false, `${label}: its runtime is given no seed`);
    d.upstreamOf(0).text(js, 'tree', {_meta: {'cua/indexFloors': {[CALC]: 4}}});
    assert.equal(Object.hasOwn((await ran).result._meta, 'cua/indexSeed'), false, `${label}: and nothing is reported`);
  }
  // Through the client: such a device's results are shown as they are, nothing withheld, under the same note.
  const home = userHome(t);
  const linux = await device(t, {server: runtimes.linux});
  await register(home, 'linux', linux);
  const h = await local(t, home);
  await use(h, 'linux');
  assert.equal(seedSent(linux, 0), 0, 'offered');
  assert.equal((await runReporting(h, linux, 0, {[CALC]: 4})).response.result.content.at(-1).text, 'tree');
  await endTaskOn(h, linux, 0);
  const reopened = await runReporting(h, linux, 1, null);
  assert.equal(reopened.response.result.content[0].text, FRESH('linux'));
  assert.equal(seedSent(linux, 1), 0, 'reports it never acknowledged go unread');
});

test('#712: on an acknowledged link a result that reached the engine without the service\'s attestation of the seed, or with a floor map not sound as a whole, is withheld, and the session sends and reports nothing more, whether an older cua service (the brand still cua), the vendor\'s engine or an unsound report, first or after attested work', async t => {
  const home = userHome(t);
  const h = await local(t, home);
  const VENDOR = {'cua/nativeEngine': {engine: 'vendor', version: '1', build: 'b'}};
  // Each from a fresh link: [label, what the device's runtime answers in turn]. 'older' is cua's service from before
  // #712: it brands its results cua and reports its floors, but numbers from 0 whatever the seed, and attests nothing;
  // 'vendor' names the vendor's engine and attests nothing; 'mixed' attests the seed correctly but reports a floor map
  // with a valid entry and one that is no whole number, which a merge would drop. The last answer is withheld, and the
  // call after it is answered on the device, never sent.
  const cases = [
    ['an older service first', ['older']],
    ['an older service after attested work', ['current', 'older']],
    ['the vendor\'s engine after attested work', ['current', 'vendor']],
    ['an unsound floor map after attested work', ['current', 'mixed']],
  ];
  for (const [n, [label, runs]] of cases.entries()) {
    const d = await floorAware(t);
    await register(home, `d${n}`, d);
    await use(h, `d${n}`);
    for (const [k, run] of runs.entries()) {
      const text = `${12 + k} button ${label}`;
      const floors = run === 'vendor' ? null : run === 'mixed' ? {[CALC]: 14, [NOTES]: String(12 + k + 30)} : {[CALC]: 12 + k};
      const {response} = await runReporting(h, d, 0, floors, {service: run === 'older' ? 'older' : 'current', runtimeMeta: run === 'vendor' ? VENDOR : {}, text});
      if (k < runs.length - 1) {
        assert.equal(response.result.content.at(-1).text, text, `${label}: ${run} is shown`);
        continue;
      }
      assert.equal(code(response), 'index_report_missing', `${label}: ${run} is withheld`);
      assert.ok(textOf(response).includes(TOOK_EFFECT));
      assert.doesNotMatch(JSON.stringify(h.client.frames), new RegExp(text));
    }
    const up = d.upstreamOf(0);
    const sent = up.calls('js').length;
    const after = await h.client.call('js', {code: 'after'}).response;
    assert.deepEqual([code(after), textOf(after).split('\n')[0]], ['index_seed_broken', SEED_BROKEN], `${label}: the session sends nothing more`);
    assert.equal(up.calls('js').length, sent, `${label}: nothing reached the runtime`);
    await endTaskOn(h, d, 0);
    if (runs.length > 1) {
      await runReporting(h, d, 1, null);
      assert.equal(seedSent(d, 1), 12, `${label}: the next session is seeded with what the shown results certified, never what the withheld one reported`);
      await endTaskOn(h, d, 1);
    }
    await use(h, 'local');
  }

  // A queued call behind an unsound report is not sent: the session broke before the lifecycle dispatched it.
  const queued = await floorAware(t);
  await register(home, 'queued', queued);
  await use(h, 'queued');
  const first = h.client.call('js', {code: 'first'});
  const up = queued.upstreamOf(0);
  const js = await up.nextCall('js');
  const second = h.client.call('js', {code: 'second'});
  await until(() => queued.posts('tools/call').filter(entry => entry.message.params.name === 'js').length === 2, 'the second call at the device');
  up.text(js, '41 button Seven', {_meta: {'cua/nativeEngine': CUA_ENGINE, 'cua/indexFloors': {[CALC]: 42, [NOTES]: '43'}, 'cua/indexSeedApplied': js.params._meta['cua/indexSeed']}});
  assert.equal(code(await first.response), 'index_report_missing');
  assert.equal(code(await second.response), 'index_seed_broken');
  assert.deepEqual(up.calls('js').map(call => call.params.arguments.code), ['first'], 'the queued call never reached the runtime');
  assert.doesNotMatch(JSON.stringify(h.client.frames), /41 button Seven/);

  // The device's own answers: an older service's floors never become a report, and the session sends nothing more.
  const direct = await floorAware(t);
  const session = await openDeviceSession({endpoint: `${direct.relayUrl}/d/${direct.deviceId}/mcp`, credential: direct.credential, initializeParams: CLIENT_INIT, indexSeed: 23});
  t.after(() => session.close());
  assert.equal(session.initializeResult._meta['cua/indexSeed'], 23);
  const directUp = direct.upstreamOf(0);
  const ran = session.request('tools/call', {name: 'js', arguments: {code: '1'}});
  directUp.text(await directUp.nextCall('js'), 'tree', {_meta: serviceMeta({[CALC]: 4}, 23, 'older')});
  assert.equal(Object.hasOwn((await ran).result._meta, 'cua/indexSeed'), false, 'no report from a session an older service numbered');
  const later = (await session.request('tools/call', {name: 'js', arguments: {code: '2'}})).result;
  assert.deepEqual([later.structuredContent.code, Object.hasOwn(later._meta ?? {}, 'cua/indexSeed'), directUp.calls('js').length], ['index_seed_broken', false, 1]);
});

test('#712: a device whose runtime\'s host does not declare, in the handshake it answered, that it honours the seed runs none of the session\'s work: each call is answered there, run nowhere', async t => {
  const home = userHome(t);
  const mini = await floorAware(t);
  mini.open.honoursSeed = false;   // a host older than #712 behind a server after it
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  assert.equal(seedSent(mini, 0), 0);
  for (const [tool, args] of [['js', {code: 'await cua.getApp("Calculator")'}], ['js_reset', {}]]) {
    const refused = await h.client.call(tool, args).response;
    assert.equal(refused.result.isError, true, tool);
    assert.match(textOf(refused), /^cua: index_seed_unhonoured: the REPL host this device started does not declare that it numbers element IDs on from this device's earlier sessions, so nothing was sent to it and this took no effect/);
    noSeedKeys(refused, tool);
  }
  const up = mini.upstreamOf(0);
  assert.deepEqual(up.calls('js').concat(up.calls('js_reset')), [], 'nothing reached its runtime');
  assert.deepEqual(up.refused.map(msg => msg.params.name), ['js', 'js_reset']);
});

test('#712: an acknowledgement that names another seed than the one sent contradicts the open, which is refused with nothing run', async t => {
  const home = userHome(t);
  const mini = await floorAware(t);
  await register(home, 'mini', mini);
  mini.front = entry => {
    if (entry.method !== 'POST' || entry.message?.method !== 'initialize') return false;
    forward(mini, entry, {message: {...entry.message, params: {...entry.message.params, 'cua/indexSeed': entry.message.params['cua/indexSeed'] + 5}}});
    return true;
  };
  const h = await local(t, home);
  const refused = await use(h, 'mini');
  assert.equal(code(refused), 'index_seed_contrary');
  assert.match(textOf(refused), /the device acknowledged 5 as its element-index seed, not the 0 it was sent, so its session was closed with nothing run there/);
  await until(() => mini.deletes().length === 1, 'the contrary session closed');
  assert.deepEqual(mini.upstreamOf(0).calls('js'), []);
});

test('#712: an unusable report (past the limit, not a whole number, below the seed its session acknowledged) withholds its result and leaves no safe number: no further session opens under that device or any name that denoted it; an out-of-order report at or above the seed is kept', async t => {
  const home = userHome(t);
  const mini = await floorAware(t);
  const other = await floorAware(t);
  const fresh = await floorAware(t);
  const edge = await floorAware(t);
  await register(home, 'mini', mini);
  await register(home, 'other', other);
  await register(home, 'edge', edge);
  await register(home, 'spare', fresh);
  const h = await local(t, home);

  await use(h, 'mini');
  const past = await runReporting(h, mini, 0, {[CALC]: SEED_LIMIT + 1}, {text: '15 button Seven'});
  assert.equal(code(past.response), 'index_report_invalid');
  assert.match(textOf(past.response), /cannot go on from \(4503599627370497 is past 4503599627370496\), so its answer is not shown/);
  assert.ok(textOf(past.response).includes(TOOK_EFFECT));
  await endTaskOn(h, mini, 0);
  const refused = await h.client.call('js', {code: '1'}).response;
  assert.equal(code(refused), 'index_seed_unsafe');
  assert.equal(mini.posts('initialize').length, 1, 'nothing was sent to open another');
  await use(h, 'local');
  assert.equal(code(await use(h, 'mini')), 'index_seed_unsafe', 'devices_use is refused the same way');
  // The name carries its device's state: pointed at a device with nothing against it, it still opens nothing.
  addDevice({env: home.env, name: 'mini', relayUrl: fresh.relayUrl, deviceId: fresh.deviceId, replace: true});
  assert.equal(code(await use(h, 'mini')), 'index_seed_unsafe', 'a name that denoted an unsafe device');
  assert.equal(fresh.posts('initialize').length, 0);
  assert.equal(structured(await use(h, 'spare')).status, 'ok', 'that device under a name with no such past opens');

  // Not a whole number, and below the seed, each through a front answering in the device's place.
  await use(h, 'other');
  await runReporting(h, other, 0, {[CALC]: 23});
  await endTaskOn(h, other, 0);
  const reports = {x: 40, y: 30, z: 10};
  other.front = entry => {
    const code = entry.message?.params?.arguments?.code;
    if (!toolCall(entry, 'js') || !Object.hasOwn(reports, code)) return false;
    answer(entry, {content: [{type: 'text', text: `${code}-result`}], isError: false, _meta: {'cua/indexSeed': reports[code]}});
    return true;
  };
  const x = await h.client.call('js', {code: 'x'}).response;
  assert.equal(seedSent(other, 1), 23);
  assert.equal(x.result.content.at(-1).text, 'x-result');
  assert.equal((await h.client.call('js', {code: 'y'}).response).result.content.at(-1).text, 'y-result', 'below the latest (40) but not the seed (23): only out of order');
  const z = await h.client.call('js', {code: 'z'}).response;
  assert.equal(code(z), 'index_report_invalid');
  assert.match(textOf(z), /\(10 is below the seed 23 the session acknowledged\)/);
  assert.doesNotMatch(JSON.stringify(h.client.frames), /z-result|15 button Seven/);
  other.front = null;
  await endTaskOn(h, other, 1).catch(() => {});
  assert.equal(code(await h.client.call('js', {code: '2'}).response), 'index_seed_unsafe');

  await use(h, 'edge');
  edge.front = entry => {
    if (!toolCall(entry, 'js', 'malformed')) return false;
    answer(entry, {content: [{type: 'text', text: 'tree'}], isError: false, _meta: {'cua/indexSeed': '7'}});
    return true;
  };
  const malformed = await h.client.call('js', {code: 'malformed'}).response;
  assert.equal(code(malformed), 'index_report_invalid');
  assert.match(textOf(malformed), /\(a report that is not a whole number\)/);

  await h.client.call('end_task').response;
  const limit = await floorAware(t);
  await register(home, 'limit', limit);
  await use(h, 'local');
  await use(h, 'limit');
  await runReporting(h, limit, 0, {[CALC]: SEED_LIMIT});
  await endTaskOn(h, limit, 0);
  await runReporting(h, limit, 1, null);
  assert.equal(seedSent(limit, 1), SEED_LIMIT, 'a report at the limit is carried');
});

test('#712: a work result without its report from a device that acknowledged the seed is never shown, and a known refusal without one is rebuilt from its code; only answers that cannot show an ID pass; the reopen covers every ID shown', async t => {
  const home = userHome(t);
  const mini = await floorAware(t);
  await register(home, 'mini', mini);
  const h = await local(t, home);
  await use(h, 'mini');
  const first = await runReporting(h, mini, 0, {[CALC]: 10}, {text: '9 button Seven'});
  assert.equal(first.response.result.content.at(-1).text, '9 button Seven');
  // The device leaves its report off (its front answers in its place): these answers could show IDs from 10 on, which
  // the number the client holds (10) does not cover, so a reopen seeded with it could give them to other elements.
  mini.front = entry => {
    if (toolCall(entry, 'js', 'unreported')) answer(entry, {content: [{type: 'text', text: '15 button Seven'}], isError: false, _meta: {'cua/taskId': 't'}});
    else if (toolCall(entry, 'js', 'thrown')) answer(entry, {content: [{type: 'text', text: '16 button Eight\nError: thrown'}], isError: true});
    else if (toolCall(entry, 'js_reset')) answer(entry, {content: [{type: 'text', text: 'js kernel reset'}], isError: false});
    else if (toolCall(entry, 'js', 'ending')) answer(entry, {content: [{type: 'text', text: '17 button Nine'}], isError: true, structuredContent: {status: 'error', code: 'task_ending', extra: '18 text'}});
    else if (toolCall(entry, 'js', 'locked')) answer(entry, statusResult({status: 'error', code: 'console_locked'}, {isError: true, message: 'cua: 19 button Locked'}));
    else if (toolCall(entry, 'secrets_list')) answer(entry, statusResult({status: 'ok', labels: []}));
    else return false;
    return true;
  };
  for (const [tool, args] of [['js', {code: 'unreported'}], ['js', {code: 'thrown'}], ['js_reset', {}]]) {
    const withheld = await h.client.call(tool, args).response;
    assert.equal(code(withheld), 'index_report_missing', `${tool} ${JSON.stringify(args)}`);
    assert.equal(textOf(withheld).split('\n')[0], `cua: mini: the device answered without the element-index report it agreed to give, so its answer is not shown. ${TOOK_EFFECT} An element ID its answer showed could later be given to another element`);
  }
  const ending = await h.client.call('js', {code: 'ending'}).response;
  assert.deepEqual([code(ending), textOf(ending).split('\n')[0]], ['task_ending', 'cua: the current task is ending; send new work after end_task returns'], 'rebuilt from its code alone');
  const locked = await h.client.call('js', {code: 'locked'}).response;
  assert.deepEqual([code(locked), textOf(locked).split('\n')[0]], ['console_locked', 'cua: the Mac\'s screen is locked or the session is not on the console; unlock it and retry']);
  assert.equal(structured(await h.client.call('secrets_list').response).status, 'ok', 'another tool\'s answer passes');
  assert.doesNotMatch(JSON.stringify(h.client.frames), /15 button Seven|16 button Eight|17 button Nine|18 text|19 button Locked/, 'no ID the number does not cover reached the model');
  mini.front = null;
  await endTaskOn(h, mini, 0);
  const reopened = await runReporting(h, mini, 1, null);
  assert.equal(seedSent(mini, 1), 10, 'the reopen numbers from 10: the 9 the model was shown is refused there, never given to another element');
  assert.equal(reopened.response.result.content[0].text, FRESH('mini'));
});

test('#712: a device that does not acknowledge the seed (older than #712) numbers as before and is never claimed to carry IDs; acknowledged, then older, then acknowledged again, the last is seeded with the first\'s number and claims nothing', async t => {
  const home = userHome(t);
  const later = await floorAware(t);
  await register(home, 'later', later);
  // An older device: its handler never sees the key, as one that ignores it, so it neither acknowledges nor reports.
  let older = false;
  later.front = entry => {
    if (!older || entry.method !== 'POST' || entry.message?.method !== 'initialize') return false;
    const {'cua/indexSeed': _, ...params} = entry.message.params;
    forward(later, entry, {message: {...entry.message, params}});
    return true;
  };
  const h = await local(t, home);
  await use(h, 'later');
  await runReporting(h, later, 0, {[CALC]: 9});
  await endTaskOn(h, later, 0);
  older = true;   // replaced by an older cua while the connection lives
  const old = await runReporting(h, later, 1, {[CALC]: 3}, {text: '5 button Five'});
  assert.equal(seedSent(later, 1), 9, 'offered');
  assert.equal(Object.hasOwn(old.js.params._meta, 'cua/indexSeed'), false, 'the older device numbers as before');
  assert.deepEqual(old.response.result.content.map(item => item.text), [FRESH('later'), '5 button Five'], 'its results are shown, and its note claims nothing');
  await endTaskOn(h, later, 1);
  older = false;
  const again = await runReporting(h, later, 2, null);
  assert.equal(seedSent(later, 2), 9, 'the older interval\'s numbering is not counted as covered: the seed is the first session\'s');
  assert.equal(again.response.result.content[0].text, FRESH('later'), 'and the note says to observe again');
  assert.doesNotMatch(JSON.stringify(h.client.frames), /still name the same element|carry into this session/, 'no continuity is ever claimed');

  // A client older than #712 sends no seed: the device neither acknowledges nor reports, and its runtime numbers as before.
  const plain = await floorAware(t);
  const session = await openDeviceSession({endpoint: `${plain.relayUrl}/d/${plain.deviceId}/mcp`, credential: plain.credential, initializeParams: CLIENT_INIT});
  t.after(() => session.close());
  assert.equal(Object.hasOwn(session.initializeResult._meta ?? {}, 'cua/indexSeed'), false);
  const ran = session.request('tools/call', {name: 'js', arguments: {code: '1'}});
  const js = await plain.upstreamOf(0).nextCall('js');
  assert.equal(Object.hasOwn(js.params._meta, 'cua/indexSeed'), false);
  plain.upstreamOf(0).text(js, 'tree', {_meta: {'cua/indexFloors': {[CALC]: 4}}});
  assert.equal(Object.hasOwn((await ran).result._meta, 'cua/indexSeed'), false);
});
