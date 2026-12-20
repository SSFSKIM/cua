// EngineClient (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Design "The service", Client;
// Interfaces, EngineClient): the service's one connection to cua's engine, reached only through the trusted worker's
// `nodeRepl.nativePipe.createConnection(path)` (the host's relay opens the socket outside the sandbox), at `engine.sock`
// beside the bundle CUA_ENGINE_APP names.
//
// Connect, as the vendor's native pipe does (R/A-contract.md §2.1): a 250 ms connect-and-ping loop, then a launch of the
// bundle through `nodeRepl.launchServices.openApplication({applicationPath})` (the own host runs `open -n -g -a`), then
// reconnects for up to 5 s, retrying every 100 ms. A connection that opened gets its own full second for the ping,
// whatever is left of the window (the vendor's waits min(1000 ms, the remainder)): a ping cut short by a slow open
// would launch over a healthy engine. The ping speaks `cua-engine-1`, and the answer's engineVersion and
// build must equal the bundle's (its Info.plist): a mismatch fails at once with a diagnostic naming the remedy
// (`cua engine stop` for an engine started from another build; `cua install --engine`, then `cua engine approve`, for
// another release's), never retried, launched over or shut down, since a service never replaces an engine it did not
// launch (another checkout's session may be using it); only an engine that passed this check may be relaunched for a
// grant (below). An engine that never answers fails with a diagnostic pointing at the unified log, where the engine
// records why it stopped (an invalid peerPolicy setting stops it before it listens).
//
// Permission recovery (the spec's Design, "Install, signing and permissions"; the Decision Log's M4 contracts refresh):
// macOS applies a Screen Recording grant only to a relaunched process, so a screenshot-bearing observation that fails
// permissionsPending with `meta.permission` "screenRecording" arms one relaunch, made on the next such observation and
// never on the failure itself, so the owner reads the grant's steps first. That observation sends `shutdown` on its
// checked connection (the engine refuses `busy` while another client is connected: the engine is left running and the
// observation fails with the original sentence and marker), waits for the engine to close the socket, launches the
// bundle through the relay and observes once on the fresh engine; grants are never polled, since a running process may
// not see its own new grant. The recovery is tied to the failing engine's pid, read with `status` before a connection's
// first screenshot: an engine with another pid (the owner's Quit & Reopen, another session's restart) already is the
// relaunch, while a reconnect or a launch request that reaches the same pid is not. Accessibility's permissionsPending,
// an input's or a text-only observation's, arms nothing: that grant applies to the running engine.
//
// Requests are chained, one in flight at a time, each with its deadline (120 s by default) sent as
// deadlineUnixMilliseconds, computed when its frame is written, not when it is queued. The engine enforces the deadline
// itself (it cancels a settle or a launch wait at it, answering timeoutReached), so the client waits a grace beyond it
// before giving up on the connection: an answer the engine sends at the deadline arrives, and the connection with its
// lineages survives. A request with no answer past that, an oversized or malformed frame, or a closed socket fails what
// is in flight and drops the connection; the next request reconnects (and the engine's lineages of this connection end).
//
// The cell's budget: the connect (with any launch wait) and every request but the ones the caller marks `suspend: false`
// run under `nodeRepl.withSuspendedTimeout`, so an engine launch, an action, a settle or an app's launch wait never spends
// the cell's own time; suspensions nest. Errors are ./protocol.mjs's, the vendor's classes.
//
// The agent cursor (docs/doperpowers/specs/2026-10-30-macos-agent-cursor-design.md, "Lifecycle and identity"): with a
// `cursor` context ({label?, color?, enabled}, the service's), every new connection sends the `cursor` request right
// after its ping, so it reaches the engine before anything else the connection sends (the engine answers one request at
// a time, in order). The connect's request is awaited by no request, and nothing that comes of it fails one: an
// unanswered cursor request is abandoned at its bound (5 s) without closing the connection, another failure is logged,
// and an engine without the method answers methodNotFound, that connection sent no more of them.
//
// end_task (#237, `release`): the live connection is unpublished at once (a request after it reconnects), whatever it
// still waits for fails at once, and it is sent `{hide: true}` (when the session has a cursor, unawaited) and then
// `endTask` (#292), which tells the engine the task ended, so it writes back at once the web enablement no other
// connection holds, where a close alone (a transport failure) leaves it for the engine's grace. The connection closes
// once endTask is answered, at its bound, or on an error: the relay closes fully, and
// the engine stops reading a connection whose answer it could not write, so closing before endTask was read could
// lose it (the review of d2568c76..96c6f093). Legacy and discovery-only releases are best effort (one second).
// After tagged app work the engine drains holds and the remaining repair window before its receipt. The trusted
// writer confirms this pipe to the supervisor only on a positive answer, independent of the best-effort hook. Nothing is
// connected or launched for it, and a connect or request of the ended task still pending never reaches the engine
// (the client's generation).
import {AsyncLocalStorage} from 'node:async_hooks';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {nativeRuntime, nativeWriter} from './native-call.mjs';
import {isHeldInput} from './held-input.mjs';
import {
  CLIENT_API_VERSION, FrameDecoder, SkyComputerUseError, SkyComputerUseTransportError, VENDOR_CODES, encodeFrame, serverError, validResponse,
} from './protocol.mjs';

export {SkyComputerUseError, SkyComputerUseTransportError};

export const DEFAULT_DEADLINE_MS = 120_000;
export const DEADLINE_GRACE_MS = 2_000;
const FIRST_CONNECT_MS = 250;
const LAUNCH_WAIT_MS = 5_000;
const RETRY_MS = 100;
const PING_MS = 1_000;
// The bound on a permission relaunch's shutdown answer, and then on the engine's closing the socket.
const SHUTDOWN_WAIT_MS = 10_000;
// The bound on a cursor request's answer (bookkeeping on the engine's side, answered at once); past it the request is
// abandoned, never the connection.
const CURSOR_MS = 5_000;
// The bound on end_task's wait for endTask's answer before the close (#292).
const END_TASK_MS = 1_000;
// A menu repair can still be protecting the person's window for up to 3 s.
const NATIVE_END_TASK_MS = 4_000;
const DISCOVERY_MS = 5_000;
const discoveryTimeout = () => new Error('App discovery timed out after 5 s. Ignore this for browser work; use cua.listApps() if you need native apps.');
const METHOD_NOT_FOUND = -32601;
const UNIFIED_LOG = 'log show --last 10m --info --predicate \'subsystem == "io.github.ssfskim.cua.engine"\'';

export const socketPathFor = appPath => join(dirname(appPath), 'engine.sock');

// #725: only the non-acting discoverApps RPC is outside input admission. Never forward
// caller-owned data on this path: it could change between the wrapper's check and dispatch.
const DISCOVERY_REQUEST = Object.freeze({type: 'execute', method: 'list_apps', args: Object.freeze([Object.freeze({forBrowserState: true})])});
export function browserDiscoveryRequest(method, args) {
  if (method !== 'list_apps' || !Array.isArray(args) || args.length !== 1) return null;
  const options = args[0];
  return options && typeof options === 'object' && !Array.isArray(options) && Reflect.ownKeys(options).length === 1
    && Object.getOwnPropertyDescriptor(options, 'forBrowserState')?.value === true ? DISCOVERY_REQUEST : null;
}

// Match the engine's execute admission: even an observation can end an activation hold. Never enqueue
// a competing request to run on changed state. The sky wrapper covers substitution, a standalone
// service covers policy waits, and the client covers the socket queue. Separate scopes let a service
// call resolve its own target without mistaking that nested operation for a competing request.
export function createInputAdmission(onBusy) {
  let active = 0;
  let exclusive = false;
  return async (method, run) => {
    const held = isHeldInput(method);
    if (exclusive || (held && active > 0)) {
      onBusy?.();
      throw new SkyComputerUseError({code: VENDOR_CODES.unknownError, errorName: 'inputBusy',
        reason: 'Another input is in progress. Nothing was sent and nothing was entered.', meta: {beforeInput: true}});
    }
    active++;
    exclusive = held;
    try { return await run(); } finally { active--; exclusive = false; }
  };
}

// MIN_ENGINE_VERSION, the oldest cua's engine this service drives (#117 M5, R4: Linux's rule, #171 F5). engineVersion
// stood at 0.1.0 through some fifty-five engine changes and moves with every change to the engine's program from 0.2.0
// on (scripts/engine-version-check.mjs, the `engine-version` gate). Raised to 0.2.0 with the macOS default's flip to
// cua's engine (ruling 1126), which merges only after the owner's Mac has approved a 0.2.0 build: every build before
// it reports 0.1.0. The selection (src/runtime/launch.mjs nativeEngineFor) enforces it from the approved bundle's
// version before anything launches, and the client again at each connect, from the bundle it is about to launch or
// talk to: a default session keeps the vendor's engine, with a warning, while the approved engine is older, and an
// explicit one is refused.
export const MIN_ENGINE_VERSION = '0.2.0';

// An engine version's [major, minor, patch]; a `+metadata` suffix (the harnesses' fixture engine carries one) is set
// aside. Null for a version this cua cannot read.
export function versionParts(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:\+[0-9A-Za-z.-]+)?$/.exec(String(version));
  return match ? match.slice(1, 4).map(Number) : null;
}

// Whether `a` orders before `b`, both versionParts.
export const precedes = (a, b) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

// Whether engine `version` is older than `minimum`; a version this cua cannot read counts as older, since nothing says
// what it can do.
export function belowMinimum(version, minimum = MIN_ENGINE_VERSION) {
  const parts = versionParts(version);
  return parts === null || precedes(parts, versionParts(minimum));
}

// The string value of `key` in the text of an XML Info.plist, its entities unescaped, or null.
export function plistString(text, key) {
  const match = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(text);
  return match ? match[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
}

// The bundle's {engineVersion, build}, from its Info.plist (CFBundleShortVersionString, CUAEngineBuild), as the
// assembling script writes them.
export function bundleIdentity(appPath) {
  const path = join(appPath, 'Contents', 'Info.plist');
  let text;
  try { text = readFileSync(path, 'utf8'); } catch (error) { throw new Error(`cua engine: cannot read the bundle's Info.plist at ${path} (${error.code ?? error.message})`); }
  const engineVersion = plistString(text, 'CFBundleShortVersionString');
  const build = plistString(text, 'CUAEngineBuild');
  if (!engineVersion || !build) throw new Error(`cua engine: the bundle's Info.plist at ${path} names no CFBundleShortVersionString or CUAEngineBuild`);
  return {engineVersion, build};
}

// A connect attempt that found no engine within its window (internal: the caller launches, or gives up).
class NotYet extends Error {
  constructor(cause) { super('no engine answered'); this.cause = cause; }
}
// A ping answer that must not be retried: another API, version or build.
class Mismatch extends SkyComputerUseTransportError {}
// The task this connect or request belonged to was ended by `release` (end_task) before it published or was written.
class Released extends SkyComputerUseTransportError {
  constructor() { super('cua engine: the task ended (end_task) before this request reached the engine'); }
}

// One socket connection: frames in and out, the requests waiting for their answers.
class Connection {
  constructor(pipe) {
    this.pipe = pipe;
    this.pending = new Map();
    this.nextId = 1;
    this.closed = false;
    this.pid = null;  // the engine's process, read with status before this connection's first screenshot
    this.decoder = new FrameDecoder();
    this.writer = nativeWriter(pipe);
    this.writer?.onStop((call, after, reply) => {
      // A later write may already be on its way to the supervisor, where the fence will
      // refuse it. Only a *dispatched* id matters: still awaiting its answer, or just answered.
      if (this.closed || !(this.pending.get(after)?.nativeCall === call ||
          (this.answered?.id === after && this.answered.nativeCall === call))) return reply(false);
      this.stop?.reply(false); // a previous timed-out control; a late -N cannot answer its successor
      this.stop = {after, reply};
    });
    pipe.on('data', chunk => {
      try {
        for (const message of this.decoder.push(chunk)) {
          if (!validResponse(message)) throw new SkyComputerUseTransportError('cua engine returned an invalid JSON-RPC response');
          this.settle(message);
        }
      } catch (error) {
        this.close(error);
      }
    });
    pipe.on('error', error => this.close(new SkyComputerUseTransportError(`cua engine connection failed: ${error?.message ?? error}`, {cause: error})));
    // Resolves when the peer closes, not on our own close(): a permission relaunch waits for the engine to have gone.
    this.peerClosed = new Promise(resolve => pipe.on('close', () => {
      this.close(new SkyComputerUseTransportError('cua engine connection closed before response'));
      resolve();
    }));
  }

  // Writes one request; its answer, or a transport error when none comes within `waitMs`. A request no answer came to
  // closes the connection, unless it is `optional` (the cursor's): then only its waiter is abandoned, and a late answer
  // to it is dropped.
  call(method, params, waitMs, {optional = false} = {}) {
    if (this.closed) return Promise.reject(new SkyComputerUseTransportError('cua engine connection is closed'));
    const app = method === 'execute' && params.method !== 'list_apps';
    const gesture = method === 'execute' && isHeldInput(params.method);
    if (gesture && !this.writer)
      return Promise.reject(new SkyComputerUseTransportError('cua engine: modified clicks and held keys require the cua REPL host'));
    const id = this.nextId++;
    let bytes;
    try { bytes = encodeFrame({jsonrpc: '2.0', id, method, params}); } catch (error) { return Promise.reject(error); }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        waiter.acknowledge?.(null); // transport lost, distinct from an explicit cleanup failure
        reject(new SkyComputerUseTransportError(optional ? `cua engine ${method}: no answer within ${waitMs} ms` : `cua engine ${method} timed out`));
        // The engine may still be working on it; a fresh connection is the only state the next request can trust.
        if (!optional) this.close(new SkyComputerUseTransportError('cua engine connection closed after a timed-out request'));
      }, waitMs);
      const waiter = {resolve, reject, timer, release: method === 'endTask' && Boolean(this.answered)};
      this.pending.set(id, waiter);
      try {
        if (this.writer && (app || method === 'shutdown')) {
          waiter.nativeCall = params.nativeCall;
          waiter.acknowledge = this.writer.write(bytes, {after: id, native_call: params.nativeCall, gesture, app}, error => {
            if (!this.pending.delete(id)) return;
            clearTimeout(timer);
            reject(error);
          });
        } else this.pipe.write(bytes);
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  settle(message) {
    // A serial receipt follows the ordinary answer. Never bank an unsolicited negative id, or
    // accept an affirmative response from a different connection or before the action answered.
    if (message.id < 0) {
      const stop = this.stop;
      if (!stop || message.id !== -stop.after) return;
      this.stop = null;
      const result = message.result;
      stop.reply(message.method === undefined && !this.pending.has(stop.after) && result?.after === stop.after &&
        result.stopped === true && result.cleanupConfirmed === true && result.meta?.nativeCleanupUnconfirmed !== true &&
        result.meta?.heldCleanupUnconfirmed !== true);
      return;
    }
    const waiter = this.pending.get(message.id);
    if (!waiter) return;
    this.pending.delete(message.id);
    clearTimeout(waiter.timer);
    // The engine reports even a skipped release (e.g. the original process exited). Only a valid
    // answer to this exact request with cleanup confirmed retires the supervisor's obligation.
    if (waiter.nativeCall) this.answered = {id: message.id, nativeCall: waiter.nativeCall};
    const meta = (message.error ?? message.result)?.meta;
    waiter.acknowledge?.(meta?.heldCleanupUnconfirmed !== true && meta?.nativeCleanupUnconfirmed !== true);
    if (waiter.release) {
      const result = message.result;
      if (message.method !== undefined || result?.cleanupConfirmed !== true || !Number.isSafeInteger(result.released) ||
          result.released < 0 || meta?.nativeCleanupUnconfirmed === true || meta?.heldCleanupUnconfirmed === true) {
        waiter.reject(new SkyComputerUseTransportError('cua engine did not confirm native cleanup'));
        return;
      }
      this.writer.released();
    }
    if (Object.hasOwn(message, 'result')) waiter.resolve(message.result);
    else waiter.reject(serverError(message.error));
  }

  // Fails every request still waiting, now; a late answer to one is dropped. The connection stays open.
  abandon(error) {
    for (const {reject, timer, acknowledge} of this.pending.values()) {
      clearTimeout(timer);
      acknowledge?.(null);
      reject(error);
    }
    this.pending.clear();
  }

  close(error = new SkyComputerUseTransportError('cua engine connection is closed')) {
    if (this.closed) return;
    this.closed = true;
    this.stop?.reply(false);
    this.stop = null;
    this.abandon(error);
    try { this.pipe.end(); } catch { /* already gone */ }
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// `promise`, or `message` as a transport error once `ms` have passed. The timeout gives way to I/O already done: after a
// stall (a loaded machine) the loop runs its due timers before the I/O that completed meanwhile, so the rejection waits
// one turn (setImmediate runs after that I/O), and an engine that accepted the connect during the stall is not judged
// absent and launched over (#441).
function within(promise, ms, message) {
  let timer;
  let turn;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { turn = setImmediate(() => reject(new SkyComputerUseTransportError(message))); }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => { clearTimeout(timer); clearImmediate(turn); });
}

// `nodeRepl` is the trusted worker's (nativePipe, launchServices, withSuspendedTimeout); `expected` the bundle's
// {engineVersion, build} or a function reading them (bundleIdentity by default, read at each connect, so a replaced
// bundle is seen); `cursor` the session's cursor request params, or null for none; `desktop` the session's device mode
// ('shared' | 'dedicated', #282), which every connection's ping names so the engine applies it to that connection alone
// (one engine serves sessions of either mode), or null to name none (the engine takes shared); `log` the worker's
// diagnostics (its stderr), told of a cursor request that failed other than as an older engine's methodNotFound;
// `minimumVersion` the oldest engine it drives (MIN_ENGINE_VERSION): a bundle older than it, read at the connect, is
// refused before anything is connected to or launched, since the bundle may have changed since the selection read it.
export function createEngineClient({nodeRepl, appPath, socketPath = socketPathFor(appPath), expected = () => bundleIdentity(appPath), minimumVersion = MIN_ENGINE_VERSION,
  firstConnectMs = FIRST_CONNECT_MS, launchWaitMs = LAUNCH_WAIT_MS, deadlineGraceMs = DEADLINE_GRACE_MS, cursor = null, cursorWaitMs = CURSOR_MS, endTaskWaitMs,
  shutdownWaitMs = SHUTDOWN_WAIT_MS, desktop = null, log = line => process.stderr.write(`cua engine client: ${line}\n`)}) {
  const runtime = nativeRuntime(nodeRepl);
  let connection = null;
  let identity = null;
  let connecting = null;
  let tail = Promise.resolve();
  const admit = createInputAdmission();
  // The Screen Recording failure a relaunch is owed for: {error, pid} of the engine that answered it, or null.
  let permissionsPending = null;
  // The task's generation: `release` (end_task) starts a new one, and a connect or a queued request of an older one
  // neither publishes a connection nor writes a frame (#237's review: a connect in flight at end_task would otherwise
  // publish a live connection and send the ended task's request after end_task returned).
  let epoch = 0;
  const releasedSince = born => {
    if (born !== epoch) throw new Released();
    runtime?.checkOrigin(); // No publishing or retrying a revoked connect, even after a wait.
  };

  function suspended(fn) {
    if (typeof nodeRepl?.withSuspendedTimeout !== 'function') throw new Error('Computer Use requires nodeRepl.withSuspendedTimeout');
    return nodeRepl.withSuspendedTimeout(fn);
  }

  const anotherRelease = `the engine answering ${socketPath} is from another release and is left running. Install this release's engine with cua install --engine, which builds it beside the approved one, then put it in place with cua engine approve (the owner at the console)`;
  // The engine's own refusal of this client's API version (its ping's incompatibleClientVersion), with the same remedy.
  const refusedClient = error => new SkyComputerUseError({code: error.code, errorName: error.errorName, meta: error.meta,
    reason: `${error.message.replace(/^Computer Use server error -?\d+: /, '')} ${anotherRelease[0].toUpperCase()}${anotherRelease.slice(1)}`});

  function check(answer, want) {
    if (answer?.serverApiVersion !== CLIENT_API_VERSION) {
      throw new Mismatch(`cua engine API version mismatch: client=${CLIENT_API_VERSION} server=${String(answer?.serverApiVersion)}; ${anotherRelease}`);
    }
    if (answer.engineVersion !== want.engineVersion || answer.build !== want.build) {
      throw new Mismatch(`cua engine mismatch: the engine answering ${socketPath} is version ${answer.engineVersion} build ${answer.build}, but ${appPath} is version ${want.engineVersion} build ${want.build}; that engine was started from another build and is left running. Once no session uses it, stop it with cua engine stop: the next session launches the bundle at ${appPath}`);
    }
    // `variant`: a non-shipping build's name (#187's control build, `control-no-inert-click`), absent for a release.
    return {serverApiVersion: answer.serverApiVersion, engineVersion: answer.engineVersion, build: answer.build,
      ...(answer.appOwnership === 1 ? {appOwnership: 1} : {}),
      ...(answer.nativeStop === 1 && runtime ? {nativeStop: 1} : {}),
      ...(typeof answer.variant === 'string' ? {variant: answer.variant.slice(0, 64)} : {})};
  }

  // The worker runs one cell at a time. A new cell can inherit a launch still pending
  // after discovery timed out, but not the old cell's authority. Bind only startup
  // steps to the latest live waiter; each request resumes in its own original context.
  function startupOrigin(born) {
    runtime?.current(); // A stale or revoked caller must not replace a live waiter.
    return AsyncLocalStorage.bind(step => {
      if (born !== epoch) throw new Released();
      runtime?.current();
      return step();
    });
  }

  async function attempt(budgetMs, want, startup) {
    const deadline = Date.now() + budgetMs;
    let last;
    for (;;) {
      const remaining = deadline - Date.now();
      const opening = startup.run(() => {
        if (remaining <= 0) throw new NotYet(last);
        return runtime ? runtime.connect(socketPath) : nodeRepl.nativePipe.createConnection(socketPath);
      });
      let pipe = null;
      try { pipe = await within(opening, remaining, 'cua engine connection timed out'); } catch (error) {
        opening.then(late => late.end(), () => {});
        last = error;
      }
      if (pipe && startup.born !== epoch) pipe.end();  // released while it opened
      else if (pipe) {
        const candidate = new Connection(pipe);
        try {
          const answer = await startup.run(() => candidate.call('ping', {clientApiVersion: CLIENT_API_VERSION, ...(desktop ? {desktop} : {})}, PING_MS));
          const checked = check(answer, want);
          return startup.run(() => {
            connection = candidate;
            identity = checked;
            if (cursor) sendCursor(candidate, cursor);
            return checked;
          });
        } catch (error) {
          candidate.close();
          if (error instanceof SkyComputerUseError && error.errorName === 'incompatibleClientVersion') throw refusedClient(error);
          if (error instanceof Mismatch || error instanceof Released) throw error;
          last = error;
        }
      }
      if (Date.now() >= deadline) throw new NotYet(last);
      await sleep(RETRY_MS);
    }
  }

  async function establish(startup) {
    if (typeof nodeRepl?.nativePipe?.createConnection !== 'function') {
      throw new SkyComputerUseTransportError('cua engine native pipe is unavailable: the trusted nodeRepl has no nativePipe');
    }
    let want;
    try { want = typeof expected === 'function' ? expected() : expected; } catch (error) { throw new SkyComputerUseTransportError(error.message, {cause: error}); }
    if (belowMinimum(want.engineVersion, minimumVersion))
      throw new Mismatch(`cua engine too old: ${appPath} is version ${want.engineVersion}, older than ${minimumVersion}, the oldest this cua drives; nothing was launched. Approve a newer build with cua engine approve (the owner at the console) if one is pending, else build one with cua install --engine, then cua engine approve`);
    try { return await attempt(firstConnectMs, want, startup); } catch (error) { if (!(error instanceof NotYet)) throw error; }
    return launch(want, startup);
  }

  // Launches the bundle through the relay and connects to what answers, as `want` must.
  async function launch(want, startup) {
    await startup.run(async () => {
      try { await nodeRepl.launchServices.openApplication({applicationPath: appPath}); } catch (cause) {
        throw new SkyComputerUseTransportError(`cua engine launch request failed for ${appPath}: ${String(cause?.message ?? cause).slice(0, 300)}`, {cause});
      }
    });
    try { return await attempt(launchWaitMs, want, startup); } catch (error) {
      if (!(error instanceof NotYet)) throw error;
      throw new SkyComputerUseTransportError(`cua engine did not start: nothing answered at ${socketPath} within ${launchWaitMs} ms of launching ${appPath}. The engine logs why it stopped (a peerPolicy in ~/.config/cua/engine.json it does not have, a lock or socket another engine holds) to the unified log: ${UNIFIED_LOG}`, {cause: error.cause});
    }
  }

  // One cursor request on `target`, optional: methodNotFound (an older engine) marks the connection as having no cursor;
  // any other failure is logged, and none of them touches the connection or a request on it.
  function sendCursor(target, params) {
    return target.call('cursor', params, cursorWaitMs, {optional: true}).catch(error => {
      if (error instanceof SkyComputerUseError && error.code === METHOD_NOT_FOUND) { target.noCursor = true; return; }
      if (target.closed) return;  // the connection went for its own reason, which its requests report
      try { log(`the cursor request failed (${String(error?.message ?? error).slice(0, 300)}); the session goes on without it`); } catch { /* logging is best effort */ }
    });
  }

  // Resolves the engine's identity ({serverApiVersion, engineVersion, build}) once a checked connection is live; the
  // connect, and any launch wait, runs under the suspended budget except for optional discovery.
  // Share the launch, never the suspension: an ordinary request joining a cold discovery
  // after its five seconds still suspends its own cell's budget for the remaining wait.
  function connect({suspend = true} = {}) {
    if (connection && !connection.closed) return Promise.resolve(identity);
    const wait = () => {
      const run = startupOrigin(epoch);
      if (connecting?.born !== epoch) {
        const pending = {born: epoch, run};
        pending.promise = establish(pending).finally(() => { if (connecting === pending) connecting = null; });
        connecting = pending;
      } else connecting.run = run;
      return connecting.promise;
    };
    return suspend ? suspended(wait) : wait();
  }

  // The live connection, its engine's pid read once before its first screenshot, so an exit right after a permission
  // failure cannot lose which process failed. A pending recovery owed by another pid is spent: that engine already
  // restarted. A pid that is reused keeps the recovery pending, which costs one relaunch and never skips one. The
  // connection is the one the status went to, and an end_task while it was read cancels the request (`Released`).
  async function screenshotConnection(born) {
    releasedSince(born);
    const target = connection;
    if (target.pid === null) {
      const status = await target.call('status', {}, PING_MS);
      releasedSince(born);
      if (!Number.isSafeInteger(status?.pid) || status.pid <= 0) {
        throw new SkyComputerUseTransportError('cua engine status named no valid process id, so its screenshot permission recovery cannot be followed');
      }
      target.pid = status.pid;
    }
    if (permissionsPending && permissionsPending.pid !== target.pid) permissionsPending = null;
    return target;
  }

  // A checked app answer, including an ordinary error, can leave obligations on this pipe.
  // No tagged app answer: legacy/inventory, or the supervisor already counts a lost write.
  async function endTask(target) {
    const required = Boolean(target.answered);
    try {
      await target.call('endTask', {}, endTaskWaitMs ?? (required ? NATIVE_END_TASK_MS : END_TASK_MS), {optional: true});
    } catch (error) {
      if (required) {
        target.close();
        throw error;
      }
    }
  }

  // The owed relaunch (see the header): shutdown on `target`, the checked connection, the engine's close awaited, then a
  // launch, none of it for a task that ended meanwhile: end_task leaves the pipe open until endTask is answered, so the
  // generation is checked before each frame or launch.
  async function relaunchForPermissions(target, born) {
    releasedSince(born);
    if (target.answered) {
      // Before intentionally losing a capable pipe, settle its own obligations.
      await endTask(target);
      releasedSince(born);
    }
    try { await target.call('shutdown', {}, shutdownWaitMs); } catch (error) {
      if (error instanceof SkyComputerUseError && error.errorName === 'busy') throw permissionsPending.error;
      throw error;
    }
    releasedSince(born);
    await within(target.peerClosed, shutdownWaitMs, 'cua engine did not close after shutdown; its permission relaunch is still pending');
    if (connection === target) connection = null;
    await launch(identity, {born, run: startupOrigin(born)});
  }

  // One request at a time, in call order, a permission relaunch included: -> {result, engineMs}, engineMs the round trip
  // on the socket. `params` may be a function, called just before the frame is written (execute's deadline is computed
  // then, after any relaunch, which so spends none of it). Only a `screenshot` request takes part in permission recovery.
  function call(method, params, {waitMs = DEFAULT_DEADLINE_MS + deadlineGraceMs, suspend = true, screenshot = false} = {}) {
    const born = epoch;
    const run = async () => {
      releasedSince(born);  // queued behind a request when end_task came: never sent, never reconnected for
      await connect();
      releasedSince(born);
      let live = connection;
      // After every await below, the generation is checked before anything is written: end_task may have come between
      // the awaited step's own check and this request's resuming.
      if (screenshot) {
        live = await screenshotConnection(born);
        releasedSince(born);
        if (permissionsPending) {
          await relaunchForPermissions(live, born);
          live = await screenshotConnection(born);
          releasedSince(born);
          // What answered after the launch is the process that failed: no replacement is confirmed, so nothing is
          // observed on it, and the relaunch stays owed.
          if (permissionsPending) throw permissionsPending.error;
        }
      }
      const body = typeof params === 'function' ? params() : params;
      const started = performance.now();
      try {
        const result = await live.call(method, body, waitMs);
        return {result, engineMs: performance.now() - started};
      } catch (error) {
        if (screenshot && error instanceof SkyComputerUseError && error.errorName === 'permissionsPending'
          && error.meta?.permission === 'screenRecording') permissionsPending = {error, pid: live.pid};
        throw error;
      }
    };
    const queued = () => (suspend ? suspended(run) : run());
    const result = tail.then(queued, queued);
    tail = result.then(() => {}, () => {});
    return result;
  }

  // #725: the engine reads a connection serially. An overdue list must neither strand
  // the next action behind it nor close the socket that holds the session's state. Use
  // the ordinary connect (the only launch path), then a verified, inventory-only socket.
  // No cursor, permissions recovery, suspension or input ever belongs to that socket.
  let inventory;
  async function readInventory(flight) {
    const checkActive = () => {
      releasedSince(flight.born);
      if (flight.expired) throw discoveryTimeout();
    };
    checkActive();
    const want = await connect({suspend: false});
    checkActive();
    const target = new Connection(await nodeRepl.nativePipe.createConnection(socketPath));
    flight.target = target;
    try {
      checkActive();
      const answer = await target.call('ping', {clientApiVersion: CLIENT_API_VERSION, inventoryOnly: true, ...(desktop ? {desktop} : {})}, PING_MS);
      check(answer, want);
      checkActive();
      const started = performance.now();
      // The additive method is its own capability check. Never fall back to execute:
      // even list_apps there can keep all clients out of exclusive input after timeout.
      try {
        const result = await target.call('discoverApps', {deadlineUnixMilliseconds: flight.deadline}, DEFAULT_DEADLINE_MS + deadlineGraceMs);
        return {result, engineMs: performance.now() - started};
      } catch (error) {
        if (error instanceof SkyComputerUseError && error.code === METHOD_NOT_FOUND)
          throw new Error('This engine does not support isolated app discovery. Ignore this for browser work; use cua.listApps() if you need native apps.');
        if (error instanceof SkyComputerUseError && error.errorName === 'deadlineExceeded') throw discoveryTimeout();
        throw error;
      }
    } finally {
      target.close();
    }
  }

  // The five seconds include the queue and startup. Wait for earlier actions but never
  // append this separate socket's work to their queue: subsequent callers must be able
  // to join a cold launch immediately. Share the expired promise until the actual lookup
  // settles (including its normal transport backstop); only this promise reaches service
  // metadata and the worker's RPC drain.
  function discoverApps() {
    if (inventory) return inventory.reply;
    const flight = {born: epoch, deadline: Date.now() + DISCOVERY_MS};
    inventory = flight;
    const timeout = Promise.withResolvers();
    const timer = setTimeout(() => {
      flight.expired = true;
      timeout.reject(discoveryTimeout());
    }, DISCOVERY_MS);
    const lookup = tail.then(() => readInventory(flight)).finally(() => {
      clearTimeout(timer);
      if (inventory === flight) inventory = undefined;
    });
    flight.reply = Promise.race([lookup, timeout.promise]);
    return flight.reply;
  }

  return {
    get connected() { return Boolean(connection && !connection.closed); },
    get identity() { return identity; },
    connect,
    // `execute {method, args, deadlineUnixMilliseconds, lineage?, observedRevision?}` -> {result, engineMs}.
    execute(method, args, {deadlineMs = DEFAULT_DEADLINE_MS, lineage, observedRevision, resolvedProcess, suspend = true, discovery = false} = {}) {
      if (method === 'list_apps' && discovery === true) return discoverApps();
      const params = () => ({method, args, deadlineUnixMilliseconds: Date.now() + deadlineMs, ...(lineage ? {lineage} : {}),
        ...(method !== 'list_apps' && identity?.nativeStop === 1 ? {nativeCall: runtime.current().id} : {}),
        ...(resolvedProcess !== undefined && identity?.appOwnership === 1 ? {resolvedProcess} : {}),
        ...(lineage && identity?.appOwnership === 1 && observedRevision !== undefined ? {observedRevision} : {})});
      return admit(method, () => call('execute', params, {waitMs: deadlineMs + deadlineGraceMs, suspend,
        screenshot: method === 'get_app_state' && args?.includeScreenshot === true}));
    },
    // The engine's `status` answer (its identity, grants and other connections).
    async status() {
      return (await call('status', {}, {suspend: false})).result;
    },
    // end_task (see the header): the live connection unpublished and its waiting requests failed at once, the hide
    // (when the session has a cursor and the engine the method), then endTask, whose answer, bounded, the close waits
    // for. Resolves once the connection is closed. A connect still in flight and the requests queued behind it belong to
    // the ended task, and neither publishes a connection nor writes a frame. A request made after this reconnects.
    async release() {
      epoch += 1;
      inventory?.target?.close(new Released());
      inventory = undefined;
      const target = connection;
      if (!target || target.closed) return;
      connection = null;
      target.abandon(new SkyComputerUseTransportError('cua engine connection closed by end_task before response'));
      if (cursor && !target.noCursor) sendCursor(target, {hide: true});
      try { await endTask(target); } finally { target.close(); }
    },
    close() { inventory?.target?.close(); connection?.close(); },
  };
}
