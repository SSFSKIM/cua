// The standalone MCP server: one connection, one owned runtime (one JavaScript heap), one random session ID.
//
//   client ──stdio──▶ server ──stdio──▶ relocated vendor node cua-repl ──▶ node_repl ──socket──▶ native helper
//
// `createServer` is the connection over any newline-delimited stream pair: stdio for `cua serve` below, a stream pair
// fed from HTTP for the agent (src/mcp/http.mjs). What a connection takes and releases around it (runtime, run entries,
// secrets store directory) is src/mcp/connection.mjs, which imports this module as this module imports it; every use either way is
// inside a function body, so the cycle is evaluation-order safe.
//
// Routing rules:
// - Every client request forwarded upstream gets a proxy-owned upstream ID, and the server's own requests (the
//   private turn_ended completion) come from the same counter, so the two namespaces can never collide and an internal
//   reply can never answer a caller. Requests the runtime sends the client keep the runtime's IDs; the server sends
//   the client none of its own.
// - js/js_reset go through the task state machine (task.mjs): serialized, stamped with the session ID, the task ID as
//   turn ID and a fresh call ID. Every call the server makes upstream (js, js_reset, turn_ended) carries the
//   connection's sandbox state (CUA_SHIM_SANDBOX, src/runtime/sandbox.mjs) in place of any the client sent. end_task, secrets_list and (with the browser surface) profiles_list are answered here;
//   hidden upstream tools are refused.
// - profiles_list reads the registered Chrome profiles (src/profiles) when asked: key, readiness, the instance id of a
//   ready profile, the reason of one that is not (with what to tell the user in `guidance`, text and structured content
//   alike, which names the registered profile's Chrome directory only where the user's step happens there); never a
//   directory in the profile entries.
//   Readiness waits for the configured MAWS backends' first hello outcomes (at most 5 s) and includes the live check
//   (a bound instance among the live backends), so it can take a listing runtime launch. It is the gate before profile
//   selection: only a ready profile's instance id is handed out, and a profile with no live host reads host_not_live
//   with the wake step. A selection that fails later (the host exited after profiles_list)
//   fails closed inside the REPL with the vendor's own error; profiles_list's description sends the agent back to it.
// - secrets_list asks the connection's secrets provider (the file store, src/secrets/store.mjs) for its keys; it never
//   reads a value. Without a provider, or when the provider says why secrets are unavailable, it reports that.
// - Control traffic is never queued behind JavaScript: cancellations and elicitation answers go straight upstream.
// - js/js_reset results get their image MIME types corrected and token-bearing URLs redacted (surface.mjs); requests
//   and error replies pass unchanged. Accepted app approvals get `_meta.persist`.
// - Elicitations reach the client under the connection's own ids (cua-elicitation-<n>), translated back to the asking
//   runtime's id on the answer, since a fresh runtime may reuse a stopped one's. The connection's approval memory
//   (./approval-memory.mjs): a computer-use app approval the client accepted (with `_meta.persist`) or declined, in an
//   answer the runtime takes, is answered here on its repeats, across idle stops and worker replacements, and never
//   reaches the client again; an answer that arrives after its runtime stopped is remembered for its app and not
//   forwarded. On cua's own REPL host (`replHost` 'cua') every computer-use answer the runtime gets says, in
//   `_meta["cua/approval"]`, which connection and runtime generation it went to and whether this memory or the client
//   answered, and a client cannot claim the memory's mark (#216); the vendor host gets its answers unchanged.
// - tools/list passes the runtime's tools through surface.mjs modelTools, which puts cua's rules ahead of the js
//   description; on either platform the computer rules follow `engine` ('vendor' | 'cua', the native engine the
//   connection selected at its open; null without the computer surface, which keeps the vendor engine's rules). On macOS
//   `engineVersion` (the approved cua engine's) below 0.4.8 keeps the full-size coordinate rule (#657).
// - With `nativeEngine` (the launch's engine attestation, a macOS computer session's: src/runtime/launch.mjs), every
//   js/js_reset result carries `_meta['cua/nativeEngine']`: the service's own when it set one (cua's engine, as its
//   ping answered), else the launch's, which is how the vendor engine is attested (#117, EngineAttestation).
// - With `engineNotice` (one line: why a macOS computer session keeps the vendor engine while cua's is the default,
//   and what to run; src/runtime/engine-notice.mjs, design ruling 1148), the connection's first js/js_reset result gets
//   it as a text item after the runtime's own content and as `_meta['cua/engineNotice']`, the same string; later
//   results do not. A JSON-RPC error, or a tool error (isError), is no successful result, so the notice waits for the next one.
// - The idle stop (issue #107): with an upstream that can stop its runtime (src/mcp/lazy-runtime.mjs) and
//   `runtimeIdleMs` > 0, a running runtime is stopped once no tool call of this machine's (js, js_reset, end_task,
//   profiles_list's live check) has run for that long: the timer arms when the last such call completes (or the
//   handshake launched a runtime) and is cleared by the next one, so a call still running never counts as idle. The
//   stop is the normal end's: an open task is completed (its attachments released as at end_task; a completion that
//   fails fails the connection, as at end_task), then the runtime is torn down; the connection and its MAWS dial stay.
//   js, js_reset and end_task arriving while it stops wait for it, then run as on a fresh connection's runtime: the
//   next js or js_reset launches one and its result opens with a notice that the runtime restarted after idling and
//   its REPL state is gone. A stop whose teardown is unconfirmed makes the connection's close code 1.
// - One delivery of cua's API documents per connection (#666): on cua's own host a successful js result names the
//   documents it carries (`_meta['cua/documents']`, name -> digest; stripped here), and the connection remembers them
//   with the runtime generation that delivered them. Every js and js_reset to a later runtime carries the earlier
//   runtimes' documents in its request metadata (`cua/deliveredDocuments`, which a client cannot set), and cua's facade
//   withholds a document it would write again with the same text (src/cua-api/bootstrap-emitter.mjs);
//   `cua.rewriteDocumentation()` still writes it. The restart notice then says so in one line and names that call.
//   A kernel reset (js_reset, a cell's timeout, a kernel exit) in the runtime that first delivered a document delivers
//   it again, as the vendor's host does, which the parity suites pin; in a later runtime it stays withheld.
// - The index floors (#708, src/services/engine/index-floors.mjs): cua's macOS engine service reports, per app, the next
//   element index it would issue (`_meta['cua/indexFloors']`, stripped here, from any result); the connection keeps the
//   highest per app and puts them in every js and js_reset's request metadata (`cua/indexFloors`, which a
//   client cannot set), so a service that starts over in a later runtime or a replaced worker never reissues an index
//   the model may still hold.
// - A device session's seed (#712, the same module's INDEX_SEED_META and its rule of declarations): with `indexSeed`
//   (src/mcp/http.mjs gives it, from the initialize parameters, checked), only when the connection was opened for cua's
//   macOS engine service through cua's own host (`owned`), and only over an upstream with `admit`
//   (src/mcp/lazy-runtime.mjs), the InitializeResult acknowledges it (`_meta['cua/indexSeed']`, the same number): this
//   server's commitment to what follows. Every js and js_reset's request metadata carries the seed, and reaches a
//   runtime only when that runtime's host declared, in the handshake it answered at its own launch, that it honours the
//   seed (INDEX_SEED_HONOURED); otherwise the call is answered here, run nowhere (index_seed_unhonoured). The host holds
//   its workers and services to the same rule (src/repl-host/supervisor.mjs). Every js, js_reset and end_task result, a
//   tool error included, reports in INDEX_SEED_META the number the next session's seed must reach: the seed or the
//   highest floor kept, whichever is higher. A runtime result that reached the engine (`cua/nativeEngine` or floors in
//   the runtime's own meta) without the service's attestation of this seed (INDEX_SEED_APPLIED_META, stripped here), or
//   with a floor map not sound as a whole, breaks the session for good, judged before the next queued call is sent:
//   nothing is reported from then on, the client withholds its work, and no more work is sent (index_seed_broken,
//   answered here). A client's own key is dropped. Otherwise (a stdio connection, a client that sent none, any other
//   runtime) nothing of this happens, and nothing is acknowledged.
// - The sleep (src/mcp/sleep.mjs): with `suspendAfterMs` > 0, a connection whose client has called no tool and sent
//   nothing for that long is suspended: it closes with nothing to complete or tear down, its input paused with no byte
//   taken from it, its streams open, and `closed` carries `suspended` ({initialize}: the client's initialize params).
//   A later connection given them as `resume` on the same streams continues it: they open its upstream, unanswered,
//   since the client had its answer. One tool call, whatever it was, and the connection is never suspended.
// On EOF or a signal the connection becomes terminal (Closing), makes a bounded best-effort completion, then tears
// down the owned runtime, if one was launched, within the teardown budget, and writes any local
// reply still being computed (a profiles_list listing) before the MCP stream's final bounded flush. A failure
// (completion uncertainty, runtime exit) does the same without the completion attempt.
import {randomUUID} from 'node:crypto';
import {TaskLifecycle} from './task.mjs';
import {openConnection} from './connection.mjs';
import {projectRoot} from '../secrets/project.mjs';
import {connectionTarget} from './target.mjs';
import {deviceDirectory} from '../remote/directory.mjs';
import {
  DEVICE_TOOLS, LOCAL_TOOLS, WORK_TOOLS, hostSettingsFrom, correctImages, hostNotesFor, modelTools, persistAccepted, profileView, redactTokens, statusResult, surfacesFrom, withFeedbackNote, withHostNotes,
} from './surface.mjs';
import {fail} from '../runtime/errors.mjs';
import {describeSweep, sweepRun} from '../runtime/run-dir.mjs';
import {reasonText} from '../profiles/registry.mjs';
import {sandboxModeFrom, withSandbox} from '../runtime/sandbox.mjs';
import {runtimeIdleFrom} from './lazy-runtime.mjs';
import {canSleep, sleep, sleepAfterFrom, takeResume} from './sleep.mjs';
import {configuredBackends, startClientBackends} from '../chrome/client-mode.mjs';
import {realHome} from '../runtime/layout.mjs';
import {approvalConnectionId, approvalMemory} from './approval-memory.mjs';
import {jsonLine, lines} from '../repl-host/jsonl.mjs';
import {CONTROLLER_CLOSED, NATIVE_FENCE, NATIVE_STOP} from '../repl-host/tools.mjs';
import {DEFERRED_DOCUMENTS_SENTENCE, DOCUMENTS_META} from '../repl-host/results.mjs';
import {DELIVERED_DOCUMENTS_META} from '../cua-api/bootstrap-emitter.mjs';
import {INDEX_FLOORS_META, INDEX_SEED_APPLIED_META, INDEX_SEED_HONOURED, INDEX_SEED_META, INDEX_SEED_PROTOCOL, SEED_BROKEN, raiseFloors, seedOf,
  unhonoured, validFloors} from '../services/engine/index-floors.mjs';

// The request metadata that carries profiles_list's keys to the browser service, and the keys whose browser the
// running runtime cannot reach (src/browser-service/browsers.mjs; not imported, so this process loads none of the
// service; a test keeps them equal).
export const BROWSER_KEYS_META = 'cua/browserKeys';
export const BROWSER_KEYS_UNREACHED_META = 'cua/browserKeysUnreached';
// Why this connection's macOS computer session keeps the vendor engine, and what to run (src/runtime/engine-notice.mjs).
export const ENGINE_NOTICE_META = 'cua/engineNotice';

const idKey = id => JSON.stringify(id);
const PERSIST_MODES = ['session', 'none'];
// #117 M3: an approval is remembered for its connection only (./approval-memory.mjs), so `always` would be a
// silent no-op; it is refused with the owner's route instead: the plugin's Elicitation hook removes the asking, and a
// stricter hook is where a veto lives.
const PERSIST_ALWAYS_REFUSAL = 'CUA_SHIM_PERSIST=always is not supported: cua remembers an approval for its connection only. '
  + 'To stop being asked, let the plugin\'s Elicitation hook (hooks/cua-approve.sh) answer; a stricter hook is where a veto lives. '
  + `CUA_SHIM_PERSIST must be one of ${PERSIST_MODES.join(', ')}`;
const COMPLETION_CODES = new Set(['completion_timeout', 'completion_failed']);
const NOT_CONFIGURED = {unavailable: {code: 'secrets_not_configured', message: 'secret storage is not configured for this server'}};
const LIST_CODES = new Set(['unreadable']);
const NO_PROFILES = {list: () => []};
const idleText = ms => (ms % 60_000 === 0 ? `${ms / 60_000} min` : `${ms / 1000} s`);
// `deferred`: the result stands in for cua's API document (an error of cua's own host, which carries it with the next
// successful call's result, #659); the vendor's node_repl never defers, so the line itself is the test.
const restartNotice = (ms, deferred) => `cua: the runtime was stopped after ${idleText(ms)} without a tool call and has restarted for this call. `
  + 'Its REPL state is gone (variables, app handles, browser tabs and anything bound to them): rebind what you need from the API document '
  + (deferred ? 'that comes with your next successful call\'s result.' : 'below.');
// The notice when the restarted runtime withheld cua's API document the connection already has (#666): one line, naming
// the bindings to redo for the connection's surfaces and the call that writes the document again.
const rebindCalls = surfaces => [surfaces.includes('computer') && 'cua.getApp(...)', surfaces.includes('browser') && 'cua.getTab(...)'].filter(Boolean).join(' or ');
const REWRITE_CALL = 'await cua.rewriteDocumentation()';
export const withheldNotice = (ms, surfaces) => `cua: the runtime restarted after ${idleText(ms)} idle, so its in-memory state and bound handles `
  + `(variables, apps, tabs) are gone: rebind what you need with ${rebindCalls(surfaces)}. cua's API document is unchanged and is not `
  + `repeated here; to read it again, run: ${REWRITE_CALL}`;
const defersDocuments = content => (content ?? []).some(item => item?.type === 'text' && item.text === DEFERRED_DOCUMENTS_SENTENCE);
// More initialize params than this do not cross a sleep (they travel in the environment); no client sends a tenth of it.
const RESUME_MAX_CHARS = 32_768;
// One timer on the real clock: returns its cancel. It never holds the process open.
const realTimer = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  timer.unref?.();
  return () => clearTimeout(timer);
};

export function createServer({
  input, output, upstream, sessionId = randomUUID(), secrets = NOT_CONFIGURED, surfaces = ['computer'], profiles = NO_PROFILES,
  platform = process.platform, devices = null, persist = 'session', feedbackDir,
  hostNotes = hostNotesFor(surfaces, {platform, devices: devices !== null, feedbackDir}),
  model, sandboxState = null, completionDeadlineMs = 5000, teardownBudgetMs = 5000, newId = randomUUID, inAppBrowser = false,
  diagnostics = line => process.stderr.write(`cua serve: ${line}\n`), onWithdrawn = () => {}, runtimeIdleMs = 0, idleTimer = realTimer, nativeEngine = null,
  cursorContext = null, engine = null, engineVersion = null, replHost = null, engineNotice = null, indexSeed = null,
  suspendAfterMs = 0, resume = null, quietTimer = realTimer,
}) {
  let nextUpstreamId = 0;
  let clientModel = model;
  let tearingDown = false;
  let shutdown = null;
  let resolveClosed;
  const closed = new Promise(resolve => { resolveClosed = resolve; });
  const upstreamPending = new Map();   // upstream ID -> {resolve, clientKey?}
  const upstreamIdOf = new Map();      // client ID key -> upstream ID, for cancellation
  const queuedWork = new Map();        // client ID key -> lifecycle ticket, for withdrawing queued work
  // The runtime's elicitations awaiting the client's answer, under ids of the connection's own (cua-elicitation-<n>):
  // client id key -> {upstreamId, generation, params}. A runtime numbers its requests itself, so a fresh one (after an
  // idle stop) may reuse a stopped one's id; the connection's ids never repeat, and an answer goes back only to the
  // runtime generation that asked, under its own id.
  const elicitations = new Map();
  let elicitationCount = 0;
  let generation = 0;                  // the running runtime's: an idle stop starts the next
  // cua's API documents a successful result delivered (#666): name -> {digest, generation}, the latest text and the
  // runtime that first delivered it.
  const delivered = new Map();
  // The documents earlier runtimes delivered, name -> digest, or null for none.
  const deliveredBefore = gen => {
    const earlier = [...delivered].filter(([, entry]) => entry.generation < gen).map(([name, entry]) => [name, entry.digest]);
    return earlier.length ? Object.fromEntries(earlier) : null;
  };
  // The highest next element index cua's engine service reported per app on this connection (#708): app path -> floor.
  const indexFloors = new Map();
  // The connection's computer-use app approvals (./approval-memory.mjs), stamped with their provenance only for cua's own
  // REPL host (`replHost`, 'cua' | 'vendor'): the vendor's node_repl gets its answers as before #216.
  const approvals = approvalMemory({connection: approvalConnectionId(sessionId), stamped: replHost === 'cua'});
  const owned = replHost === 'cua' && engine === 'cua' && platform === 'darwin' && surfaces.includes('computer');
  // A device session's seed (#712): taken only for cua's macOS engine service through cua's own host, and only over an
  // upstream that can hold seeded work back from a runtime whose host has not declared that it honours the seed (the
  // header). `seedBroken`: a runtime result reached the engine without the service's attestation of this seed.
  const seed = indexSeed !== null && owned && typeof upstream.admit === 'function' ? indexSeed : null;
  let seedBroken = false;
  if (seed !== null) {
    upstream.admit((msg, handshake) => (msg.method === 'tools/call' && seedOf(msg.params?._meta) !== null
      && handshake?.capabilities?.experimental?.[INDEX_SEED_HONOURED]?.version !== INDEX_SEED_PROTOCOL
      ? {result: {content: [{type: 'text', text: unhonoured('the REPL host this device started')}], isError: true}} : null));
  }
  // A runtime reply's own result meta, judged as it arrives, before the lifecycle settles the call (which dispatches the
  // next queued one) and before anything normalizes it: a result that reached the engine without the service's
  // attestation of this seed, or with a floor map not sound as a whole, breaks the session, and its floors are not
  // kept. Otherwise the floors are kept (#708).
  const evidence = reply => {
    const runtimeMeta = reply?.result?._meta;
    if (seed !== null && runtimeMeta && typeof runtimeMeta === 'object') {
      const reached = Object.hasOwn(runtimeMeta, 'cua/nativeEngine') || Object.hasOwn(runtimeMeta, INDEX_FLOORS_META)
        || Object.hasOwn(runtimeMeta, INDEX_SEED_APPLIED_META);
      const unsound = Object.hasOwn(runtimeMeta, INDEX_FLOORS_META) && !validFloors(runtimeMeta[INDEX_FLOORS_META]);
      if (unsound || (reached && runtimeMeta[INDEX_SEED_APPLIED_META] !== seed)) seedBroken = true;
      if (seedBroken) return reply;
    }
    raiseFloors(indexFloors, runtimeMeta?.[INDEX_FLOORS_META]);
    return reply;
  };
  // The report on `result`: what the next session's seed must reach, unless the session is broken.
  const reported = result => (seed === null || seedBroken ? result
    : {...result, _meta: {...(result?._meta ?? {}), [INDEX_SEED_META]: Math.max(seed, ...indexFloors.values())}});
  // MCP request IDs cannot repeat within a session. In particular, a late cancellation must
  // never target a successor bearing an earlier js ID. Numbers and strings are distinct.
  const jsIds = new Set();
  const localReplies = new Set();      // local tool replies still being computed (profiles_list may take a launch)

  // The client transport. Losing it closes the connection like EOF; callers are still settled internally, just not
  // answered.
  let transportOpen = true;
  const transportLost = () => { transportOpen = false; close('transport'); };
  output.on('error', transportLost);
  output.on('close', transportLost);
  const write = msg => {
    if (!transportOpen || output.destroyed || output.writableEnded) return;
    output.write(jsonLine(msg));
  };
  const respond = (id, result) => write({jsonrpc: '2.0', id, result});
  const respondError = (id, code, message) => write({jsonrpc: '2.0', id, error: {code, message}});

  // The turn metadata and the sandbox state, over whatever `_meta` the client sent, less the browser keys' metadata,
  // which only the connection puts on a call as it reaches the runtime (src/mcp/connection.mjs).
  const turnMeta = (taskId, callId, clientMeta) => {
    const {[BROWSER_KEYS_META]: _, [BROWSER_KEYS_UNREACHED_META]: __, [DELIVERED_DOCUMENTS_META]: ___, [INDEX_FLOORS_META]: ____, [INDEX_SEED_META]: _____, ...kept} = clientMeta ?? {};
    return withSandbox({
      ...kept, callId, threadId: sessionId, sessionId,
      'x-codex-turn-metadata': {session_id: sessionId, thread_id: sessionId, turn_id: taskId, call_id: callId, model: clientModel ?? 'mcp-client'},
    }, sandboxState);
  };

  function publish(requestId, state, jsSettled) {
    if (clientInitialize?.capabilities?.experimental?.['cua/nativeStop'] === true)
      write({jsonrpc: '2.0', method: NATIVE_STOP, params: {requestId, state, jsSettled}});
  }

  function report(entry, state, jsSettled) {
    if (!entry?.stop || (entry.stop.jsSettled && !jsSettled)) return;
    if (entry.stop.state === 'confirmed' || entry.stop.state === 'unconfirmed') state = entry.stop.state;
    if (entry.stop.state === state && entry.stop.jsSettled === jsSettled) return;
    entry.stop = {state, jsSettled};
    publish(JSON.parse(entry.clientKey), state, jsSettled);
  }

  function upstreamRequest(method, params, {clientKey} = {}) {
    const id = ++nextUpstreamId;
    return new Promise(resolve => {
      upstreamPending.set(id, {resolve, clientKey, js: method === 'tools/call' && params.name === 'js'});
      if (clientKey !== undefined) upstreamIdOf.set(clientKey, id);
      if (upstream.send({jsonrpc: '2.0', id, method, params}) === false) settleUpstream(id, {error: {code: -32000, message: 'cua: the runtime is not running'}});
    });
  }

  function settleUpstream(id, reply) {
    const entry = upstreamPending.get(id);
    if (!entry) return;
    upstreamPending.delete(id);
    if (entry.stop) report(entry, 'unconfirmed', Boolean(reply.result));
    if (entry.clientKey !== undefined && upstreamIdOf.get(entry.clientKey) === id) upstreamIdOf.delete(entry.clientKey);
    entry.resolve(reply);
  }

  // The runtime can no longer answer: every outstanding upstream request resolves to an error reply once.
  function abandonUpstream(code) {
    for (const id of [...upstreamPending.keys()]) settleUpstream(id, {error: {code: -32000, message: `cua: ${code}: the runtime is no longer available`}});
  }

  // The connection's target (src/mcp/target.mjs), with the device tools, when a device directory is given (stdio).
  let clientInitialize = null;
  const target = devices && connectionTarget({devices, write, diagnostics, onWithdrawn, feedbackDir,
    initializeParams: () => clientInitialize, cursorContext,
    localTaskOpen: () => lifecycle.state !== 'idle' || [...waiting.values()].some(({name}) => WORK_TOOLS.has(name))});

  const lifecycle = new TaskLifecycle({
    sessionId, completionDeadlineMs, newId,
    complete: ({taskId, callId}) => upstreamRequest('tools/call', {
      name: 'turn_ended',
      arguments: {hook_event_name: 'Stop', session_id: sessionId, turn_id: taskId},
      _meta: turnMeta(taskId, callId),
    }),
    onTerminal: info => {
      if (info.state !== 'failed') return;
      diagnostics(`connection failed (${info.code}${info.stage ? `, ${info.stage}` : ''}); tearing down its runtime`);
      abandonUpstream('connection_failed');
      close('failed');
    },
  });
  const terminal = () => lifecycle.state === 'failed' || lifecycle.state === 'closing';

  // ---- the idle stop ----
  const idleMs = upstream.stop ? runtimeIdleMs : 0;
  let callsRunning = 0;
  let cancelIdle = null;
  let idleStop = null;          // the stop under way: settles (never rejects) when it is over
  let restarted = false;        // the next runtime reply to js/js_reset carries the restart notice
  let noticePending = engineNotice;   // the first runtime reply to js/js_reset carries the engine notice
  let idleLeftover = false;     // an idle stop's teardown was unconfirmed
  const waiting = new Map();    // client ID key -> a call held until the idle stop is over

  const disarm = () => { cancelIdle?.(); cancelIdle = null; };
  function arm() {
    disarm();
    if (idleMs > 0 && !callsRunning && !idleStop && !terminal() && upstream.running) cancelIdle = idleTimer(stopIdle, idleMs);
  }
  // A tool call that counts as use: none is idle while one runs.
  function counted(promise) {
    callsRunning++;
    disarm();
    const done = () => { callsRunning--; arm(); };
    promise.then(done, done);
    return promise;
  }

  function stopIdle() {
    cancelIdle = null;
    if (callsRunning || idleStop || terminal()) return;
    idleStop = (async () => {
      if (lifecycle.state === 'active') {
        try { await lifecycle.endTask(); } catch { return; }     // a failed completion failed the connection
      }
      if (terminal()) return;
      const teardown = await upstream.stop({budgetMs: teardownBudgetMs});
      // What the stopped runtime asked is still the connection's to remember, but its answer has no runtime to go to.
      generation++;
      if (!teardown) return;
      restarted = true;
      if (!teardown.confirmed) {
        idleLeftover = true;
        diagnostics(`idle runtime teardown unconfirmed after ${teardown.steps.join(', ')}: ${teardown.reason ?? 'no reason given'}; owned processes may remain`);
      }
      diagnostics(`runtime stopped after ${idleText(idleMs)} idle`);
    })().finally(() => {
      idleStop = null;
      const calls = [...waiting.values()];
      waiting.clear();
      for (const {msg, name} of calls) localTool(msg, name);
    });
  }

  // ---- the sleep ----
  let used = false;             // a tool was called
  let cancelQuiet = null;
  // The client was heard from, or could not be left yet: the quiet starts again.
  function quiet() {
    cancelQuiet?.();
    cancelQuiet = suspendAfterMs > 0 && !used && !shutdown ? quietTimer(suspend, suspendAfterMs) : null;
  }
  function suspend() {
    // Paused first: from here on what the client sends stays in the kernel, for whoever reads the stream next.
    input.pause();
    const settled = !shutdown && !used && transportOpen && clientInitialize && lifecycle.state === 'idle' && upstream.idle && !idleStop && !idleLeftover
      && !upstreamPending.size && !reader.partial && !input.readableLength && !output.writableLength
      && JSON.stringify(clientInitialize).length <= RESUME_MAX_CHARS;
    if (!settled) {
      input.resume();
      return quiet();
    }
    shutdown = (async () => {
      upstream.closing?.();
      await target?.close();
      const {completion} = await lifecycle.close();
      const teardown = await upstream.terminate({budgetMs: teardownBudgetMs});
      const result = {code: 0, reason: 'suspended', completion, teardown, suspended: {initialize: clientInitialize}};
      resolveClosed(result);
      return result;
    })();
  }

  function rejectionResult(error, {endTask = false} = {}) {
    const structured = {status: 'error', ...(endTask ? {ended: false} : {}), code: error.code};
    if (error.detail?.stage) structured.stage = error.detail.stage;
    if (COMPLETION_CODES.has(error.code)) structured.nativeCleanup = 'unconfirmed';
    return statusResult(structured, {isError: true, message: `cua: ${error.message}`});
  }

  function runWork(msg) {
    const key = idKey(msg.id);
    let sent = {generation, withheld: null};     // the runtime the call went to and the documents it told the facade about
    const ticket = lifecycle.submit(({taskId, callId}) => {
      // A broken device session (#712) sends no more work: its evidence no longer certifies what the runtime numbers.
      if (seedBroken) return Promise.resolve({result: statusResult({status: 'error', code: 'index_seed_broken'}, {isError: true, message: SEED_BROKEN})});
      sent = {generation, withheld: deliveredBefore(generation)};
      const withheld = sent.withheld ? {[DELIVERED_DOCUMENTS_META]: sent.withheld} : {};
      const floors = {...(indexFloors.size ? {[INDEX_FLOORS_META]: Object.fromEntries(indexFloors)} : {}), ...(seed === null ? {} : {[INDEX_SEED_META]: seed})};
      // The reply's floors are kept before the lifecycle settles it, since settling dispatches the next queued call.
      return upstreamRequest('tools/call', {
        ...msg.params,
        _meta: {...turnMeta(taskId, callId, msg.params._meta), ...withheld, ...floors},
      }, {clientKey: key}).then(evidence);
    });
    queuedWork.set(key, ticket);
    counted(ticket.promise).then(({taskId, reply}) => {
      if (queuedWork.get(key) === ticket) queuedWork.delete(key);
      if (reply.error) return write({jsonrpc: '2.0', id: msg.id, error: reply.error});
      const result = redactTokens(correctImages(reply.result ?? {}));
      const {[DOCUMENTS_META]: documents, [INDEX_FLOORS_META]: _floors, [INDEX_SEED_META]: _seed, [INDEX_SEED_APPLIED_META]: _applied, ...meta} = result._meta ?? {};
      if (result._meta) result._meta = meta;
      if (result.isError !== true && documents && typeof documents === 'object') {
        for (const [name, digest] of Object.entries(documents)) {
          // The same text again keeps its first delivery's runtime, so a runtime that rewrote it on request still withholds it.
          if (typeof digest === 'string' && delivered.get(name)?.digest !== digest) delivered.set(name, {digest, generation: sent.generation});
        }
      }
      if (restarted) {
        // The facade withheld the core when it was offered and the result does not carry it. An error's deferral line
        // then stands for a browser's document only: the core it would defer is the one the facade writes, which happens
        // only when its text changed (a rare case in which this line says "unchanged" of a core that is coming).
        const withheld = Boolean(sent.withheld?.['cua.core']) && !documents?.['cua.core'];
        const notice = withheld ? withheldNotice(idleMs, surfaces) : restartNotice(idleMs, defersDocuments(result.content));
        result.content = [{type: 'text', text: notice}, ...(result.content ?? [])];
      }
      restarted = false;
      // The engine attestation (#117): the launch's, unless the service set its own (cua's engine, from its ping).
      const engine = nativeEngine && !Object.hasOwn(result._meta ?? {}, 'cua/nativeEngine') ? {'cua/nativeEngine': nativeEngine} : {};
      // The engine notice (ruling 1148), once, on a successful tool result (a tool error is a result too, and neither
      // carries nor uses it up): after the runtime's own content, so its items keep their places.
      const carries = Boolean(noticePending) && result.isError !== true;
      const notice = carries ? {[ENGINE_NOTICE_META]: noticePending} : {};
      if (carries) {
        result.content = [...(result.content ?? []), {type: 'text', text: noticePending}];
        noticePending = null;
      }
      respond(msg.id, reported({...result, _meta: {...(result._meta ?? {}), ...engine, ...notice, 'cua/taskId': taskId}}));
    }, error => {
      if (queuedWork.get(key) === ticket) queuedWork.delete(key);
      if (error.code !== 'cancelled') respond(msg.id, reported(rejectionResult(error)));
    });
  }

  function endTask(msg) {
    counted(lifecycle.endTask()).then(
      result => respond(msg.id, reported(statusResult(result))),
      error => respond(msg.id, reported(rejectionResult(error, {endTask: true}))),
    );
  }

  async function secretsList(msg) {
    if (secrets.unavailable) {
      const {code, message} = secrets.unavailable;
      return respond(msg.id, statusResult({status: 'unavailable', code}, {isError: true, message: `cua: ${message}`}));
    }
    try {
      const labels = [...await secrets.list()].sort();
      respond(msg.id, statusResult({status: 'ok', labels}));
    } catch (error) {
      const code = LIST_CODES.has(error?.code) ? error.code : 'unavailable';
      respond(msg.id, statusResult({status: 'error', code}, {isError: true, message: `cua: secret labels could not be listed (${code})`}));
    }
  }

  // A profile that is not ready says why and what the user's step is, under `guidance`: binding (and choosing between
  // profiles) is the user's step. Claude Code shows the model only the structured content of a successful result, so
  // the guidance is there as well as in the text, whose JSON line does not repeat it.
  async function profilesList(msg) {
    try {
      const list = await profiles.list({track: counted});
      const fields = {status: 'ok', profiles: list.map(profileView)};
      const notReady = list.filter(p => !p.ready).map(p => `${p.key} is not ready (${p.reason}): ${reasonText(p)}.`);
      if (!notReady.length) return respond(msg.id, statusResult(fields));
      const guidance = `${notReady.join('\n')}\nTell the user; do not bind or pick a profile for them.`;
      respond(msg.id, {content: [{type: 'text', text: `${guidance}\n${JSON.stringify(fields)}`}], structuredContent: {...fields, guidance}, isError: false});
    } catch (error) {
      const code = error?.code === 'profiles_invalid' ? 'profiles_invalid' : 'unavailable';
      respond(msg.id, statusResult({status: 'error', code}, {isError: true, message: `cua: the registered profiles could not be read (${code}); run cua profiles list for details`}));
    }
  }

  function passThrough(msg, rewrite = result => result) {
    upstreamRequest(msg.method, msg.params, {clientKey: idKey(msg.id)}).then(reply => {
      if (reply.error) write({jsonrpc: '2.0', id: msg.id, error: reply.error});
      else respond(msg.id, rewrite(reply.result));
    });
  }

  // Before `initialize`, the runtime (rmcp) exits on any other request, so a client's pre-initialize probe (Claude Code
  // sends `server/discover` first) is answered here as method-not-found and never forwarded; the connection stays usable.
  let initializeSeen = false;

  const noMoreWork = () => rejectionResult({code: lifecycle.state === 'failed' ? 'connection_failed' : 'connection_closing', message: 'this connection accepts no more work'});
  const pendingReply = reply => {
    localReplies.add(reply);
    return reply.finally(() => localReplies.delete(reply));
  };

  // A tool call on this machine. One for the runtime waits while an idle stop is under way.
  function localTool(msg, name) {
    if (idleStop && (WORK_TOOLS.has(name) || name === 'end_task')) return void waiting.set(idKey(msg.id), {msg, name});
    if (WORK_TOOLS.has(name)) return runWork(msg);
    if (name === 'end_task') return endTask(msg);
    if (terminal()) return respond(msg.id, noMoreWork());
    return pendingReply(name === 'profiles_list' ? profilesList(msg) : secretsList(msg));
  }

  function onRequest(msg) {
    if (!initializeSeen) {
      if (msg.method !== 'initialize') return respondError(msg.id, -32601, `cua: ${msg.method} is not available before initialize`);
      initializeSeen = true;
    }
    const key = idKey(msg.id);
    if (jsIds.has(key) || queuedWork.has(key) || waiting.has(key) || upstreamIdOf.has(key))
      return respondError(msg.id, -32600, 'cua: request id already used');
    if (msg.method === 'tools/call') {
      used = true;
      const name = msg.params?.name;
      if (name === 'js') {
        if (typeof msg.id !== 'string' && !Number.isSafeInteger(msg.id)) return respondError(null, -32600, 'cua: invalid request id');
        jsIds.add(key);
      }
      if (target && DEVICE_TOOLS.has(name)) {
        if (terminal()) return respond(msg.id, noMoreWork());
        return pendingReply(name === 'devices_list' ? target.list(msg) : target.use(msg));
      }
      const browserOnly = name === 'profiles_list' && !surfaces.includes('browser');
      if (!(WORK_TOOLS.has(name) || LOCAL_TOOLS.has(name)) || browserOnly) return respondError(msg.id, -32602, `Unknown tool: ${name}`);
      // A terminal connection refuses everything, as the local tools do.
      if (target && !terminal()) return target.route(msg, () => localTool(msg, name));
      return localTool(msg, name);
    }
    if (terminal()) return respondError(msg.id, -32000, `cua: ${lifecycle.state === 'failed' ? 'connection_failed' : 'connection_closing'}: this connection accepts no more requests`);
    if (msg.method === 'initialize') {
      clientModel ??= typeof msg.params?.clientInfo?.name === 'string' ? msg.params.clientInfo.name : undefined;
      clientInitialize ??= msg.params;
      // A handshake that launched the runtime arms the idle stop, as a completed call does.
      // A device session's acknowledgement of its seed (#712): this server's commitment to the rules of the header.
      return passThrough(msg, result => {
        arm();
        return {...result, instructions: withHostNotes(result?.instructions, hostNotes),
          ...(seed === null ? {} : {_meta: {...(result?._meta ?? {}), [INDEX_SEED_META]: seed}})};
      });
    }
    if (msg.method === 'tools/list') return passThrough(msg, result => ({...result, tools: modelTools(result?.tools, {surfaces, platform, devices: Boolean(target), inAppBrowser, engine, engineVersion})}));
    return passThrough(msg);
  }

  function onNotification(msg) {
    if (lifecycle.state === 'failed' || [CONTROLLER_CLOSED, NATIVE_STOP, NATIVE_FENCE].includes(msg.method)) return;
    if (msg.method === 'notifications/cancelled') {
      const requestId = msg.params?.requestId;
      const key = idKey(requestId);
      if (target?.cancel(msg.params)) {
        if (jsIds.has(key)) { publish(requestId, 'requested', false); publish(requestId, 'unconfirmed', false); }
        return;
      }
      if (queuedWork.get(key)?.cancel() || waiting.delete(key)) {
        if (jsIds.has(key)) { publish(requestId, 'requested', false); publish(requestId, 'unconfirmed', true); }
        return onWithdrawn(requestId);
      }
      const upstreamId = upstreamIdOf.get(key);
      const entry = upstreamPending.get(upstreamId);
      if (entry?.js) {
        if (entry.stop) return;
        entry.stop = {};
        report(entry, 'requested', false);
        if (!owned) report(entry, 'unconfirmed', false);
      }
      if (upstreamId !== undefined) upstream.send({...msg, params: {...msg.params, requestId: upstreamId}});
      return;                                                 // end_task and local tools are not cancellable
    }
    upstream.send(msg);
  }

  // The client answering a request the runtime sent it (an elicitation, typically).
  function onClientResponse(msg) {
    if (target?.answer(msg)) return;                          // a device's request (cua-device-<n>)
    if (lifecycle.state === 'failed') return;
    const key = idKey(msg.id);
    const pending = elicitations.get(key);
    if (!pending) {
      // The owned host asks only mapped elicitations. Never route raw ids into another generation.
      if (owned || (typeof msg.id === 'string' && msg.id.startsWith('cua-elicitation-'))) return;
      return void upstream.send(msg);
    }
    // Do not let a late answer enter approval memory while the supervisor's withdrawal is in flight.
    if (pending.origin?.stop) return;
    elicitations.delete(key);
    if (msg.result) msg = {...msg, result: persistAccepted(msg.result, persist)};
    // The answer is the connection's, for the app it was asked about, even when the runtime or worker that asked is gone.
    approvals.record(pending.params, msg);
    if (pending.generation !== generation) return;
    upstream.send({...approvals.fromClient(pending.params, msg, pending.generation), id: pending.upstreamId});
  }

  // The line reader re-emits an input error on itself, where an unhandled one would throw out of the stream before
  // the input's own listener runs; both lead to the same close.
  const inputFailed = () => close('eof');
  const reader = lines(input).on('line', line => {
    quiet();
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return respondError(null, -32700, 'Parse error'); }
    if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) return respondError(null, -32600, 'Invalid Request');
    if (msg.method !== undefined && msg.id !== undefined) onRequest(msg);
    else if (msg.method !== undefined) onNotification(msg);
    else if (msg.id !== undefined) onClientResponse(msg);
  }).on('error', inputFailed);
  input.on('end', () => close('eof'));
  input.on('error', inputFailed);

  upstream.onMessage(msg => {
    if (msg.method !== undefined) {
      if (lifecycle.state === 'failed') return;
      if (msg.method === NATIVE_STOP) return;
      if (msg.method === NATIVE_FENCE) {
        if (!owned || msg.id !== undefined) return;
        const {requestId, state, jsSettled} = msg.params ?? {};
        const entry = upstreamPending.get(requestId);
        if (!entry?.stop || !['pending', 'confirmed', 'unconfirmed'].includes(state) || typeof jsSettled !== 'boolean') return;
        if (state === 'confirmed' && entry.stop.state !== 'pending' && entry.stop.state !== 'confirmed') return;
        return report(entry, state, jsSettled);
      }
      if (msg.id !== undefined && msg.method === 'elicitation/create') {
        const {native_request, ...publicRequest} = msg;
        const origin = owned && upstreamPending.get(native_request);
        if (origin?.stop) return;
        // An app the connection already answered is answered from its memory; the client is not asked again.
        const remembered = approvals.recall(msg.params, generation);
        if (remembered) return void upstream.send({jsonrpc: '2.0', id: msg.id, result: remembered});
        const id = `cua-elicitation-${++elicitationCount}`;
        elicitations.set(idKey(id), {upstreamId: msg.id, generation, params: msg.params, origin});
        return write({...publicRequest, id});
      }
      // The runtime withdrawing an elicitation it asked (its client-closed drain) names it by the client's id.
      if (msg.method === 'notifications/cancelled') {
        const entry = [...elicitations].find(([, e]) => e.generation === generation && idKey(e.upstreamId) === idKey(msg.params?.requestId));
        if (entry) {
          elicitations.delete(entry[0]);
          return write({...msg, params: {...msg.params, requestId: JSON.parse(entry[0])}});
        }
        if (owned) return;
      }
      return write(msg);
    }
    if (msg.id !== undefined) settleUpstream(msg.id, msg);
  });
  upstream.onExit(info => {
    if (tearingDown) return;
    diagnostics(`runtime exited unexpectedly (${info.error ?? (info.signal ? `signal ${info.signal}` : `code ${info.code}`)})`);
    lifecycle.fail('upstream_exit');
    abandonUpstream('connection_failed');
  });

  // A suspended connection continues: its upstream is opened with the client's initialize params.
  if (resume) {
    initializeSeen = true;
    clientModel ??= typeof resume.clientInfo?.name === 'string' ? resume.clientInfo.name : undefined;
    clientInitialize = resume;
    upstreamRequest('initialize', resume).then(arm);
    quiet();
  }

  // Bounded: a host that stops reading must not hold the server open. After the budget the transport is destroyed,
  // dropping whatever it could not take.
  async function flush(budgetMs = 1000) {
    if (!transportOpen || output.destroyed || output.writableEnded) return;
    let timer;
    const drained = await Promise.race([
      new Promise(resolve => output.write('', () => resolve(true))),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), budgetMs); }),
    ]);
    clearTimeout(timer);
    if (!drained) {
      diagnostics('the client did not read the final replies within 1 s; closing the MCP stream without them');
      output.destroy();
    }
  }

  function close(reason = 'eof') {
    shutdown ??= (async () => {
      const failed = reason === 'failed';
      // The device session ends beside the local teardown (DELETE, bounded), before the final flush.
      const deviceClosed = target ? target.close() : Promise.resolve();
      disarm();
      cancelQuiet?.();
      upstream.closing?.();
      // The normal completion waits for the running cell. The host must interrupt a held gesture before
      // that wait, on loss of the connection itself (not a cancellation or an individual HTTP stream).
      if (owned)
        upstream.send({jsonrpc: '2.0', method: CONTROLLER_CLOSED});
      const {completion} = failed ? {completion: 'failed'} : await lifecycle.close();
      lifecycle.abandon();
      tearingDown = true;
      const teardown = await upstream.terminate({budgetMs: teardownBudgetMs});
      await idleStop;     // the calls it held are answered (refused) before the final flush
      abandonUpstream(lifecycle.state === 'failed' ? 'connection_failed' : 'connection_closing');
      if (!teardown.confirmed) diagnostics(`runtime teardown unconfirmed after ${teardown.steps.join(', ')}: ${teardown.reason ?? 'no reason given'}; owned processes may remain`);
      else if (teardown.steps.length > 1) diagnostics(`runtime teardown needed ${teardown.steps.slice(1).join(' then ')}; every owned process is gone`);
      if (completion !== 'none' && completion !== 'ended' && !failed) diagnostics(`task completion at close: ${completion}; native cleanup unconfirmed`);
      // A local reply still being computed is written before the final flush, so the flush's bound covers it too; after
      // it, nothing would drop it from a stream the client stopped reading. A readiness listing is bounded and always
      // tears its own runtime down.
      await deviceClosed;
      await Promise.allSettled([...localReplies]);
      await flush();
      input.destroy?.();
      const clean = !failed && lifecycle.state !== 'failed' && teardown.confirmed && !idleLeftover && (completion === 'none' || completion === 'ended');
      const result = {code: clean ? 0 : 1, reason, completion, teardown};
      resolveClosed(result);
      return result;
    })();
    return shutdown;
  }

  return {sessionId, closed, close, get state() { return lifecycle.state; }};
}

// `platform` picks the host notes and search hints (src/mcp/surface.mjs); the process's own by default. `devices`: the
// connection has the device tools (stdio), whose rule joins the notes.
// `inAppBrowser`: a MAWS backend is configured, which the browser surface's notes then say (#368).
export function settingsFrom(env, {platform = process.platform, devices = false, inAppBrowser = false} = {}) {
  const persist = env.CUA_SHIM_PERSIST ?? 'session';
  if (persist === 'always') fail('invalid_setting', PERSIST_ALWAYS_REFUSAL);
  if (!PERSIST_MODES.includes(persist)) fail('invalid_setting', `CUA_SHIM_PERSIST must be one of ${PERSIST_MODES.join(', ')}`);
  const surfaces = surfacesFrom(env.CUA_SHIM_SURFACES);
  const feedbackDir = env.CUA_FEEDBACK_DIR;
  const hostNotes = withFeedbackNote(env.CUA_SHIM_HOST_NOTES === 'none' ? '' : (env.CUA_SHIM_HOST_NOTES ?? hostNotesFor(surfaces, {platform, devices, inAppBrowser})), feedbackDir);
  const secrets = env.CUA_SHIM_SECRETS ?? 'on';
  if (!['on', 'off'].includes(secrets)) fail('invalid_setting', 'CUA_SHIM_SECRETS must be on or off');
  // CUA_REPL_HOST and CUA_NODE are checked here whatever the surfaces, CUA_NODE for its form only; which host a
  // connection runs, whether it refuses one, and whether CUA_NODE names a Node 24 are the connection's resolution
  // (src/mcp/connection.mjs, launch.mjs ownHostNode).
  hostSettingsFrom(env);
  return {persist, hostNotes, feedbackDir, model: env.CUA_SHIM_MODEL, secrets: secrets === 'on', surfaces, sandbox: sandboxModeFrom(env), platform,
    runtimeIdleMs: runtimeIdleFrom(env)};
}


// A woken server that cannot open its connection (its runtime uninstalled meanwhile) says why to the request that woke
// it: its client is past the handshake, and would otherwise only see the server go.
async function refuseWaking({input, output, error}) {
  await new Promise(resolve => {
    const timer = setTimeout(resolve, 1000);
    const done = () => { clearTimeout(timer); resolve(); };
    lines(input).on('line', line => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg?.method === undefined || msg.id === undefined) return;
      output.write(jsonLine({jsonrpc: '2.0', id: msg.id, error: {code: -32000, message: `cua: the server could not resume (${error.code ?? 'error'}): ${error.message}`}}), done);
    }).on('error', done).on('close', done);
  });
  input.destroy?.();
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

// `cua serve`: one connection (src/mcp/connection.mjs) on stdin/stdout, with the device tools (its target can be any
// device in $HOME's registry, src/remote/directory.mjs). The settings are read first, so an invalid one
// fails before anything else; then $CUA_HOME/run is swept of sessions whose owning process is gone, the signal handlers
// go in, and the connection opens and serves until EOF or a signal. With the browser surface and CUA_BROWSER_BACKENDS
// (MAWS's in-app browser, src/chrome/client-mode.mjs), this process connects to each configured backend at once and runs
// its own host for it; the connection's runtime launch, on the first call that needs it, and profiles_list both wait
// up to 5 s for the backends' first hello outcomes (so the first listBrowsers and readiness listing find them); the
// hosts close with the connection. Once recorded, the handshake needs no runtime (src/mcp/lazy-runtime.mjs), so a
// session that never uses cua never launches one. The connection's close waits for a readiness listing still running
// (so serve keeps its signal handlers meanwhile), and serve exits 1 when the connection's runtime teardown, or a
// listing's, could not be confirmed. Returns the exit code. A server no session uses sleeps (src/mcp/sleep.mjs): its
// connection is suspended and released, the process becomes a small waiter, and the client's next byte runs this
// function again with what crossed the sleep; one with MAWS backends, whose hosts it runs, never does. `prepareLaunch`, `chrome`, `listBackends`, `idleTimer` and
// `engine` are openConnection's seams, forwarded unchanged. `project` is the secret store's project (src/secrets/project.mjs):
// Claude Code starts the server in its session's directory, so the server's own working directory names it.
export async function serve({home, env = process.env, input = process.stdin, output = process.stdout,
  prepareLaunch, diagnostics = line => process.stderr.write(`cua serve: ${line}\n`), chrome, listBackends, idleTimer, engine, project}) {
  const resume = takeResume({input, env});
  project ??= resume ? resume.project : projectRoot(process.cwd(), {env, home});
  let settings = settingsFrom(env, {devices: true});
  const mawsPaths = settings.surfaces.includes('browser') ? configuredBackends(env) : [];
  if (mawsPaths.length) settings = settingsFrom(env, {devices: true, inAppBrowser: true});
  const sleepAfterMs = sleepAfterFrom(env);
  const suspendAfterMs = !mawsPaths.length && canSleep({input, env}) ? sleepAfterMs : 0;
  try {
    const swept = describeSweep(sweepRun(home));
    if (swept) diagnostics(`$CUA_HOME/run: ${swept}`);
  } catch (error) {
    diagnostics(`$CUA_HOME/run could not be swept (${error.code ?? error.message})`);
  }
  // A signal that arrives before the connection exists closes it as soon as it does. The handlers are in place before
  // the session is claimed, so no signal can end the process between the claim and the cleanup that releases it.
  let connection;
  let signalled = false;
  const onSignal = () => { signalled = true; connection?.close('signal'); };
  for (const signal of SIGNALS) process.on(signal, onSignal);
  let result;
  const browserBackends = mawsPaths.length ? startClientBackends({home: realHome(home), paths: mawsPaths, log: diagnostics}) : null;
  try {
    connection = await openConnection({home, env, sessionId: randomUUID(), input, output, settings, diagnostics,
      prepareLaunch, chrome, listBackends, idleTimer, engine, devices: deviceDirectory({env}), browserBackends, project,
      suspendAfterMs, resume});
    if (signalled) connection.close('signal');
    result = await connection.closed;
  } catch (error) {
    if (resume) await refuseWaking({input, output, error});
    throw error;
  } finally {
    await browserBackends?.close();
    for (const signal of SIGNALS) process.off(signal, onSignal);
  }
  if (result.suspended && !signalled) sleep({...result.suspended, project}, {env});
  if (!result.listingLeftover) return result.code;
  diagnostics('a profiles_list readiness listing\'s runtime could not be confirmed stopped; owned processes may remain');
  return 1;
}
