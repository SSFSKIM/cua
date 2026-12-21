// cua's own REPL host (docs/doperpowers/specs/2026-10-14-own-repl-host-design.md, #116): the process `buildLaunch`
// (src/runtime/launch.mjs) starts in place of the vendor's Node -> cua-repl -> Rust node_repl when a connection selects
// cua's host. It speaks MCP (JSON-RPC 2.0, one message per line on stdin/stdout; stdout carries nothing else) with
// cua's proxy (src/mcp/server.mjs), answers the HostMcp contract (./tools.mjs) and supplies the vendor supervisor's
// behaviour around its two children, each launched lazily under a sandbox for the policy each call's
// `codex/sandbox-state-meta` carries, by cua's own sandbox (src/sandbox): on macOS the role's profile under
// /usr/bin/sandbox-exec, which execs the child, so the child process is Node itself; on Linux the pinned helper
// (codex-linux-sandbox), checked against its pin before each child, which runs Node inside bubblewrap and seccomp. The
// kernel's profile adds the launch's deny list (CUA_SANDBOX_DENY_READ): the secret store, ~/.config/cua and cua's home
// (on Linux its private directories and run/), with what the kernel needs re-exposed; the worker's does not, and on
// Linux with the computer surface the worker alone has the network (CUA_REPL_WORKER_NETWORK), which sky_linux needs:
// - the kernel (./kernel.mjs, KernelWire), which runs cells: the host times executions, assembles their results
//   (./results.mjs) and owns the kernel's lifecycle;
// - the trusted worker (./trusted-worker.mjs, TrustedServiceWire), which runs the registered trusted services
//   (CUA_REPL_TRUSTED_SERVICES) with the privileged nodeRepl (./privileged-node-repl.mjs, PrivilegedRuntime). It starts
//   at the first service request and outlives kernel resets and timeouts (a fresh bootstrap sets its services up
//   again), so service state such as browser connections and turn hooks persists; a sandbox-policy change, its own exit
//   or the host's shutdown ends it. What it starts lives and ends with it: on Linux the vendor's Sky service runs
//   sky_linux as the worker's own stdio child, so the helper is in the worker's protected tree (below), outlives kernel
//   ends, and goes when the worker is stopped or reaped with it when it dies.
//
// Executions, in the spec's linearization points:
// - ready + js: an execution id is allocated and the budget (timeout_ms, default 30,000 ms; ./budget.mjs) starts before
//   the code is sent; js and js_reset run one at a time, in arrival order.
// - running + output, images, service requests, elicitations: routed under that execution's id; anything a child
//   sends for another execution is refused (`node_repl exec context not found`) or dropped. MCP control traffic (ping,
//   cancellation, elicitation answers) stays live.
// - running + trusted_service_request / trusted_service_hooks: become the worker's `service` / `run_hooks` with the
//   execution's request meta and form-elicitation support; the worker's `trusted_service_response` goes back to the
//   kernel that asked, by request id, and never to a later kernel generation. The request meta's index floors
//   (`cua/indexFloors`, src/services/engine/index-floors.mjs, #712) are raised to what the execution's reports reached,
//   so a worker that replaced another partway through the cell never reissues an index the cell was already shown. A
//   device session's seeded request reaches a worker only when the worker's current process declared, in its own
//   runtime_ready, that it honours the seed (the worker holds each service that numbers to the same); otherwise it is
//   refused here, nothing sent, and so is everything the cell asks after it, as after the worker's own such refusal.
//   This host declares the rule in every handshake it answers (./tools.mjs).
// - running + suspend_timeout / resume_timeout from the worker, or an elicitation awaiting the client: the budget pauses
//   and resumes (nested). A worker's open levels end with it, so a cell that catches its exit is back on its budget.
// - running + elicit: asked of the client every time. A computer-use app the connection already accepted or declined is
//   answered from cua's MCP connection's approval memory (src/mcp/approval-memory.mjs), which outlives this host.
// - running + submitted_code_complete: the submitted code and its tracked background work have drained; the budget
//   ends there, and the after-code hooks run under their own per-hook deadlines (the worker's), on success and error.
// - running + exec_result: the result is assembled once, with the response meta trusted code set, merged across the
//   execution's service requests and hooks (a later value for a key wins, except the index floors, kept at each app's
//   maximum, and a device session's seed attestation, null for good once a report that reached the engine lacks it or a
//   floor map is unsound, which also fences the cell, #712). An error holds back cua's API documents for its kernel and
//   its next successful result carries them (./results.mjs deferDocuments, #659); they end with the kernel. A
//   successful result names the documents it carries, by digest, in `_meta['cua/documents']`, for the proxy (#666).
// - cancellation: fence this invocation's native work (./native-stop.mjs); the JS result still settles.
// - running + timeout: the kernel's generation ends first (its later messages are dropped), then it is killed; the
//   timeout sentence answers the call once and the next execution starts a fresh kernel, bindings gone.
// - js_reset: the kernel is stopped (bindings gone, a fresh banner next time); the task identity is the proxy's. A
//   ready worker is told at the same time (`kernel_reset`, which only this host sends it; a kernel's messages reach the
//   worker only as `service` and `run_hooks`), so its services release what the ended kernel held (cua's Linux service:
//   a held drag handle's button, #171 M4 T18) before the reset answers; the answer waits for that at most
//   KERNEL_RESET_MS, so a busy engine never holds it longer, and a worker whose services have nothing to release (any
//   but cua's Linux one) answers at once. A cell's timeout ends the kernel the same way, and tells the worker too.
// - turn_ended: the session/turn key is reserved before the worker's turn-ended handlers start (concurrently, each
//   under its own deadline); every request for that key shares the one acknowledgement.
// - a child ends while an execution waits on it: the kernel's exit diagnostic answers the execution; the worker's exit
//   fails the service requests it held (`trusted Node process exited unexpectedly`) and the next request starts a fresh
//   one. Nothing uncertain is ever replayed.
// - a child does not finish starting: each child announces `runtime_ready` (./worker-runtime.mjs) once loaded, and the
//   host holds its work until then. Under the macOS sandbox a start-up can block for good (the time zone's launchd
//   lookup; docs/evidence/2026-10-14-own-repl-host-parity/m2/history-hang/), so a child still not ready after
//   READY_TIMEOUT_MS is stopped and another started, START_ATTEMPTS in all; then the waiting work fails with a sentence.
//   A child that exits while starting is not retried: its exit answers the work, as before.
// - a ready worker does not answer run_hooks or turn_ended: each is bounded by the hooks' deadlines the worker reported
//   (`hook_deadlines`: after-code hooks in sequence, turn-ended handlers concurrently) plus TURN_MARGIN_MS; past it the
//   worker is taken for hung and stopped, so the cell gets its result, the turn's one acknowledgement is sent and the EOF
//   drain finishes.
// - EOF on stdin: nothing new is admitted; what was admitted settles and is answered, then the children are stopped
//   and the host exits 0. A signal stops them at once. What waits on the departed client cannot finish, so the drain
//   bounds itself: the elicitations the client never answered are withdrawn (`notifications/cancelled`) and fail in
//   the worker with ELICITATION_CANCELLED_SENTENCE, new ones fail the same way without being asked, and every
//   admitted execution's budget suspensions end (no new ones begin), so a cell whose worker went silent inside one runs
//   out of what was left of its budget. Each admitted execution has a drain deadline as well, set from where it stands
//   and set again as it moves on: its budget left while its code runs, the bound of its after-code hooks while they
//   run (the bound the host sends them under, so hooks registered after EOF keep theirs), then DRAIN_MARGIN_MS on top.
//   One still unsettled then (a kernel that never reports its result) takes the forced path. A live connection's
//   suspensions are untouched.
//
// What crosses the host between the children and the client is re-serialized with its object keys sorted (arrays kept
// in order), as the vendor's serde maps do: request meta, service requests and results, elicitation schemas and
// answers, response meta (observed on the pinned node_repl, 2026-10-14).
//
// Settings (environment, owned names; src/runtime/launch.mjs builds them): CUA_REPL_NODE_PATH (the Node both children
// run on, absolute), the sandbox launcher (without one no sandboxed execution runs at all): CUA_REPL_SANDBOX_EXEC
// (macOS: sandbox-exec, under which src/sandbox renders each child's profile) or CUA_REPL_SANDBOX_HELPER with
// CUA_REPL_SANDBOX_HELPER_SHA256 (Linux: the pinned helper and its pinned hash), CUA_SANDBOX_DENY_READ (the kernel's deny
// list; without a well-formed one no sandboxed child of either role is launched), CUA_REPL_WORKER_NETWORK (`enabled`:
// the worker's profile has the network), CUA_REPL_TRUSTED_SERVICES and CUA_REPL_TRUSTED_RPC_ENABLED (the worker and
// cells' rpc),
// CUA_REPL_NATIVE_PIPE_CONNECT_TIMEOUT_MS, CUA_REPL_TOOL_OVERRIDES (the tool text, ./tools.mjs), and for the kernel
// CUA_REPL_JS_BANNER, CUA_REPL_UNTRUSTED_ENV_ALLOWLIST (and the names it lists), CUA_REPL_NODE_MODULE_DIRS. The
// kernel's environment is only these and HOME, PATH, TMPDIR, TMP and LC_ALL, never the host's own; the worker, trusted
// code, gets the host's whole (already allowlisted) environment, as the vendor's does.
import {randomUUID} from 'node:crypto';
import {delimiter, dirname, isAbsolute, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {REPL_HOST_META_KEY, REPL_HOST_VERSION} from './identity.mjs';
import {nativeDispatch} from './native-stop.mjs';
import {CONTROLLER_CLOSED, NATIVE_FENCE, InvalidParams, initializeResult, jsArguments, parseToolOverrides, resetArguments, toolsFor, turnEndedArguments} from './tools.mjs';
import {assembleResult, deferDocuments, DOCUMENTS_META, imageFromDataUrl, sentenceResult} from './results.mjs';
import {ownedGroupReaper, servesAsShim, startKernelChild} from './kernel-child.mjs';
import {executionBudget, timer} from './budget.mjs';
import {DEFAULT_CONNECT_TIMEOUT_MS, nativePipeRelay} from './native-pipe.mjs';
import {ELICITATION_CANCELLED_SENTENCE, elicitationOutcome, elicitationParams, formElicitationSupported} from './elicitation.mjs';
import {launchServicesAction} from './launch-services.mjs';
import {SANDBOX_META_KEY, SandboxStateError} from '../runtime/sandbox.mjs';
import {INDEX_FLOORS_META, INDEX_SEED_APPLIED_META, INDEX_SEED_PROTOCOL, UNHONOURED_FENCE, UNSOUND_FENCE, highestFloors, seedOf, unhonoured,
  validFloors} from '../services/engine/index-floors.mjs';
import {parseDenyRead, policyTable, tableKey as launchKey, writeRootsOf} from '../sandbox/policy.mjs';
import {sandboxedLaunch} from '../sandbox/index.mjs';
import {jsonLine, lines} from './jsonl.mjs';

export const KERNEL = fileURLToPath(new URL('./kernel.mjs', import.meta.url));
// What a kernel reads beyond its own code under a restricted profile: cua's facade (src/cua-api), which the banner
// imports, and the first-call documents it reads (docs/cua-api).
export const CUA_API_READ_PATHS = [fileURLToPath(new URL('../cua-api', import.meta.url)), fileURLToPath(new URL('../../docs/cua-api', import.meta.url))];
export const TRUSTED_WORKER = fileURLToPath(new URL('./trusted-worker.mjs', import.meta.url));
const KERNEL_ENV = ['HOME', 'PATH', 'TMPDIR', 'TMP', 'LC_ALL'];
const KERNEL_SETTINGS = ['CUA_REPL_JS_BANNER', 'CUA_REPL_UNTRUSTED_ENV_ALLOWLIST', 'CUA_REPL_NODE_MODULE_DIRS'];
export const TIMEOUT_SENTENCE = 'js execution timed out; kernel reset, rerun your request';
export const RESET_SENTENCE = 'js kernel reset';
export const EMPTY_SOURCE_SENTENCE = 'js expects non-empty JavaScript source';
export const SHUTTING_DOWN_SENTENCE = 'js execution unavailable because the runtime manager is shutting down';
export const NO_SANDBOX_SENTENCE = 'js sandbox unavailable: this host has no sandbox launcher, and JavaScript never runs unconfined in its place; nothing was run';
// A sandboxed child that cannot be launched as asked (`why`: its deny list, a deny target, a state the sandbox cannot
// render) is never launched another way.
export const sandboxRefusedSentence = why => `js sandbox unavailable: ${why}; JavaScript never runs unconfined in its place, and nothing was run`;
export const DENY_LIST_INVALID = 'the launch\'s deny list (CUA_SANDBOX_DENY_READ) is missing or malformed (sandbox_state_invalid)';
class LaunchRefused extends Error {}
export const NO_TRUSTED_SERVICES = 'No trusted RPC services are configured';
export const TRUSTED_EXIT_SENTENCE = 'trusted Node process exited unexpectedly';
export const EXEC_CONTEXT_NOT_FOUND = 'node_repl exec context not found';
// How long a child may take to announce runtime_ready, and how many children are started for one piece of work, before
// the work fails (see the header's "a child does not finish starting").
export const READY_TIMEOUT_MS = 10_000;
export const START_ATTEMPTS = 3;
// What a ready worker is allowed beyond the deadlines it reported for its hooks (`hook_deadlines`) before the host takes
// it for hung and stops it: a run_hooks or turn_ended it never answers then fails or is acknowledged, and the EOF drain
// can finish.
export const TURN_MARGIN_MS = 2_000;
// What the EOF drain allows an admitted execution beyond its budget left and its hooks' bound before it gives up on it
// (the header's EOF): enough that the bounds the host already keeps answer first.
export const DRAIN_MARGIN_MS = 2_000;
// How long js_reset and a cell's timeout wait for the trusted worker's services to release what the ended kernel held
// (the header's js_reset), before they answer anyway.
export const KERNEL_RESET_MS = 1_000;
const hostMarker = {host: 'cua', version: REPL_HOST_VERSION};

// serde_json's maps are sorted, so a JSON value crossing the vendor's host has its keys in byte order, at every depth;
// arrays keep their order.
export const sortedJson = value => (Array.isArray(value) ? value.map(sortedJson)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedJson(value[key])])) : value);

// The host's settings from its environment.
export function hostSettings(env, {cwd}) {
  const node = env.CUA_REPL_NODE_PATH;
  if (typeof node !== 'string' || !isAbsolute(node)) throw new Error('CUA_REPL_NODE_PATH must be the absolute path of the kernel\'s Node');
  const absolute = value => (typeof value === 'string' && isAbsolute(value) ? value : null);
  const launcher = absolute(env.CUA_REPL_SANDBOX_EXEC) ? {kind: 'seatbelt', platform: 'darwin', exec: env.CUA_REPL_SANDBOX_EXEC}
    : absolute(env.CUA_REPL_SANDBOX_HELPER) ? {kind: 'helper', platform: 'linux', helper: {path: env.CUA_REPL_SANDBOX_HELPER, sha256: env.CUA_REPL_SANDBOX_HELPER_SHA256}} : null;
  const moduleDirs = (env.CUA_REPL_NODE_MODULE_DIRS ?? '').split(delimiter).filter(dir => isAbsolute(dir));
  const kernelEnv = {};
  for (const key of KERNEL_ENV) if (typeof env[key] === 'string') kernelEnv[key] = env[key];
  for (const key of KERNEL_SETTINGS) if (typeof env[key] === 'string') kernelEnv[key] = env[key];
  const rpcEnabled = env.CUA_REPL_TRUSTED_RPC_ENABLED === '1';
  if (rpcEnabled) kernelEnv.CUA_REPL_TRUSTED_RPC_ENABLED = '1';
  for (const name of (env.CUA_REPL_UNTRUSTED_ENV_ALLOWLIST ?? '').split(',').map(s => s.trim()).filter(Boolean))
    if (typeof env[name] === 'string') kernelEnv[name] = env[name];
  let services = {};
  if (env.CUA_REPL_TRUSTED_SERVICES) {
    try { services = JSON.parse(env.CUA_REPL_TRUSTED_SERVICES); } catch { services = null; }
    if (services === null || typeof services !== 'object' || Array.isArray(services)) throw new Error('CUA_REPL_TRUSTED_SERVICES must be a JSON object');
  }
  const pipeTimeout = Number(env.CUA_REPL_NATIVE_PIPE_CONNECT_TIMEOUT_MS);
  const workerEnv = Object.fromEntries(Object.entries(env).filter(([, value]) => typeof value === 'string'));
  // On Linux, the cua-engine the worker's service runs (src/services/engine/linux/service.mjs reads the same name): a
  // stop of the worker lets it drain first (kernel-child.mjs stopProcessTree). macOS stops as before.
  const engine = process.platform === 'linux' ? absolute(env.CUA_ENGINE_BIN) : null;
  return {node, launcher, engine, denyRead: parseDenyRead(env.CUA_SANDBOX_DENY_READ), workerNetwork: env.CUA_REPL_WORKER_NETWORK === 'enabled' ? 'enabled' : 'restricted', workingDir: cwd,
    kernelDir: absolute(env.CUA_REPL_KERNEL_DIR), kernelEnv, workerEnv,
    services: rpcEnabled && Object.keys(services).length > 0, toolOverrides: parseToolOverrides(env.CUA_REPL_TOOL_OVERRIDES),
    pipeConnectTimeoutMs: Number.isSafeInteger(pipeTimeout) && pipeTimeout > 0 ? pipeTimeout : DEFAULT_CONNECT_TIMEOUT_MS,
    readPaths: [dirname(node), dirname(KERNEL), ...CUA_API_READ_PATHS, ...moduleDirs], sessionId: randomUUID().replaceAll('-', '')};
}

// A child launch of `command` ([node, ...args]) with `env` in `role` for `policy` (policyTable's, carrying the call's
// `state`) -> {command, args, env, cwd, key}. `key` is the policy state's (src/sandbox/policy.mjs tableKey), the same for
// both children, so a call under another state gets fresh ones. Throws LaunchRefused, with the sentence the call is answered with, when
// the sandbox cannot launch it as asked.
function childLaunch(settings, policy, role, command, env) {
  const key = launchKey(policy);
  if (policy.disabled) return {command: command[0], args: command.slice(1), env: {...env}, cwd: settings.workingDir, key};
  const {launcher} = settings;
  if (!settings.denyRead) throw new LaunchRefused(sandboxRefusedSentence(DENY_LIST_INVALID));
  try {
    const launch = sandboxedLaunch({platform: launcher.platform, state: policy.state, role, command, env, cwd: settings.workingDir, readPaths: settings.readPaths,
      denyRead: settings.denyRead, network: role === 'worker' ? settings.workerNetwork : 'restricted', helper: launcher.helper});
    return launcher.kind === 'seatbelt' ? {...launch, command: launcher.exec, key} : {...launch, key};
  } catch (error) {
    if (error instanceof SandboxStateError || error?.code) throw new LaunchRefused(sandboxRefusedSentence(error.message));
    throw error;
  }
}

// Under the default mode with a kernel directory (CUA_REPL_KERNEL_DIR, Linux: src/runtime/launch.mjs kernelDir) the
// kernel works there, its TMPDIR (and so its lifeline) that directory's tmp/: run/ is denied to it whole, and the
// helper re-binds nothing of the run directory inside it when nothing is writable. The worker keeps the run directory.
export function kernelLaunch(settings, policy) {
  const own = policy.state === undefined && !policy.disabled ? settings.kernelDir : null;
  const workingDir = own ?? settings.workingDir;
  const env = own ? {...settings.kernelEnv, TMPDIR: join(own, 'tmp'), ...(settings.kernelEnv.TMP ? {TMP: join(own, 'tmp')} : {})} : settings.kernelEnv;
  return childLaunch({...settings, workingDir}, policy, 'kernel', [settings.node, '--experimental-vm-modules', KERNEL, '--session-id', settings.sessionId, '--working-dir', workingDir], env);
}

export function workerLaunch(settings, policy) {
  return childLaunch(settings, policy, 'worker', [settings.node, '--experimental-vm-modules', TRUSTED_WORKER, settings.workingDir], settings.workerEnv);
}

// Serves MCP on `input`/`output` -> {closed: Promise<exit code>, shutdown()}. `startKernel` is the child seam for both
// children (tests); `launchServices` the LaunchServices boundary; `log` gets diagnostics (stderr).
export function createSupervisor({input, output, env, cwd = process.cwd(), startKernel = startKernelChild, log = line => process.stderr.write(`cua-repl-host: ${line}\n`),
  reaper = env.CUA_REPL_OWNED_GROUP === '1' ? ownedGroupReaper : () => null, launchServices = launchServicesAction, readyTimeoutMs = READY_TIMEOUT_MS,
  shimProbe = servesAsShim}) {
  const settings = hostSettings(env, {cwd});
  // In the proxy's owned group (src/runtime/launch.mjs sets CUA_REPL_OWNED_GROUP; the reaper checks the group itself),
  // whatever a finished child left in the group is removed with it. Every live child, kernel and trusted worker alike, is
  // registered with `own` while it runs, so another child's end never takes it or what it started.
  const groupReaper = reaper({engine: settings.engine});
  const reap = groupReaper?.reap ?? (() => {});
  const sandboxed = settings.launcher !== null;
  let initialized = false;
  let formSupported = false;  // the client's initialize offered form elicitation
  let closing = false;
  let kernel = null;          // the current kernel generation {child, key}: only its messages reach an execution
  let worker = null;          // the current trusted worker {child, key, pending, turns, resets, relay, release}
  let terminated = false;     // a forced shutdown began: nothing launches any more
  let execCounter = 0;
  let execution = null;       // the execution waiting on the kernel
  let work = Promise.resolve();
  const turns = new Map();    // JSON [session, turn] -> the acknowledgement promise
  const native = nativeDispatch({worker: () => worker, turns,
    publish: params => write({jsonrpc: '2.0', method: NATIVE_FENCE, params}),
    withdraw: call => cancelClientRequests(call),
  });
  let turnCounter = 0;
  let clientRequestCounter = 0;
  const clientRequests = new Map();   // MCP id this host sent the client -> {worker, id, origin, resume} (an elicitation)
  let resolveClosed;
  const closed = new Promise(resolve => { resolveClosed = resolve; });

  const write = message => { if (!output.destroyed && output.writable) output.write(jsonLine(message)); };
  const respond = (id, result) => write({jsonrpc: '2.0', id, result});
  const respondError = (id, code, message) => write({jsonrpc: '2.0', id, error: {code, message}});
  const toolResult = (id, result) => respond(id, {...result, _meta: {...(result._meta ?? {}), [REPL_HOST_META_KEY]: {...hostMarker}}});
  // The execution a child's message is for, if it is the one waiting.
  const executionOf = message => (execution && message.exec_id === execution.id ? execution : null);

  // ---- the kernel ----
  // Each child's tree is protected from the reaper while it lives (`own`), so a reap after another child's end never
  // takes it; a child releases its own protection only in its own cleanup, then reaps what it left.
  function launchKernel(launch) {
    const self = {key: launch.key, release: () => {}, ready: false, pendingDocuments: []};
    self.readied = new Promise(resolve => { self.markReady = resolve; });
    self.child = startKernel(launch, {reap: () => { self.release(); return reap(); },
      onMessage: message => {
        if (kernel !== self) return;
        if (message.type === 'runtime_ready') { self.ready = true; return self.markReady(true); }
        fromKernel(self, message);
      },
      onEnd: ({expected, diagnostic}) => {
        self.markReady(false);
        if (kernel === self) kernel = null;
        if (expected) return;
        if (execution?.kernel === self) settle(execution, sentenceResult(diagnostic));
        else log(diagnostic);
      },
    });
    // Registered before anything else can run: no other child's end may take the kernel or what its cells started.
    if (self.child.pid && groupReaper) self.release = groupReaper.own(self.child.pid);
    return self;
  }

  // Ends a child's generation, then stops it: nothing it sends from here on reaches an execution. Every caller waits
  // for every stop in flight, so nothing (a drain, a forced shutdown) sees a child gone while its cleanup, reaping
  // included, is still running.
  const stops = new Set();
  const stopping = child => { const stop = Promise.resolve(child.stop()); stops.add(stop); stop.finally(() => stops.delete(stop)); };
  async function stopKernel() {
    const current = kernel;
    if (current) {
      kernel = null;
      stopping(current.child);
    }
    await Promise.all([...stops]);
  }

  // An emitted image for `current` (or for no execution) -> the reply to the child that sent it.
  function emitImage(current, message) {
    if (!current) return {type: 'emit_image_result', id: message.id, ok: false, error: EXEC_CONTEXT_NOT_FOUND};
    const {image, error} = imageFromDataUrl(message.image_url);
    if (error) return {type: 'emit_image_result', id: message.id, ok: false, error};
    current.images.push(image);
    return {type: 'emit_image_result', id: message.id, ok: true};
  }

  function fromKernel(self, message) {
    const current = execution?.kernel === self && message.exec_id === execution.id ? execution : null;
    switch (message.type) {
      case 'submitted_code_complete':
        if (current) {
          current.durationMs = typeof message.execution_duration_ms === 'number' ? message.execution_duration_ms : null;
          current.budget.stop();
          armDrainDeadline(current);
        }
        return;
      case 'exec_result':
        if (execution?.kernel === self && message.id === execution.id) {
          // cua's documents an error holds back are this kernel's (self.pendingDocuments), so they end with it (#659).
          const ok = message.ok === true;
          const names = Array.isArray(message.named_output_names) ? message.named_output_names : [];
          const named = (Array.isArray(message.named_outputs) ? message.named_outputs : []).map((value, i) => [typeof names[i] === 'string' ? names[i] : null, String(value)]);
          const held = deferDocuments({ok, named, pending: self.pendingDocuments});
          self.pendingDocuments = held.pending;
          settle(execution, assembleResult({
            ok, error: typeof message.error === 'string' ? message.error : String(message.error),
            output: typeof message.output === 'string' ? message.output : '', namedOutputs: held.namedOutputs, documentsDeferred: held.deferred,
            images: execution.images, contentItems: Array.isArray(message.content_items) ? message.content_items : [], durationMs: execution.durationMs,
            responseMeta: held.documents ? {...(execution.responseMeta ?? {}), [DOCUMENTS_META]: held.documents} : execution.responseMeta,
          }));
        }
        return;
      case 'emit_image':
        return self.child.send(emitImage(current, message));
      case 'trusted_service_request':
      case 'trusted_service_hooks':
        return toWorker(self, current, message);
      default:
    }
  }

  function settle(current, result) {
    if (current.settled) return;
    current.settled = true;
    // An async fatal exec_result or a dead kernel skips the usual RPC drain. Fence even
    // work still in an approval or connect, before it can become a native write.
    if (worker && [...worker.pending.values()].some(request => request.execId === current.id))
      native.abandon(current.native);
    current.budget?.stop();
    current.cancelDrainDeadline?.();
    worker?.suspensions.delete(current);
    if (execution === current) execution = null;
    current.resolve(result);
  }

  // ---- the trusted worker (TrustedServiceWire) ----
  // A kernel's request for the worker: `service` for nodeRepl.rpc, `run_hooks` for the after-code hooks. Without
  // services there is nothing to run: requests fail as the vendor's do, hooks are done at once; without a running worker
  // no hook was ever registered, so hooks never start one.
  function toWorker(kernelSelf, current, message) {
    const answer = fields => kernelSelf.child.send({type: 'trusted_service_response', id: message.id, ...fields});
    const hooks = message.type === 'trusted_service_hooks';
    if (!settings.services) return answer(hooks ? {ok: true, value: null} : {ok: false, error: NO_TRUSTED_SERVICES});
    if (!current) return answer({ok: false, error: EXEC_CONTEXT_NOT_FOUND});
    // A cell one of whose seeded requests met a layer that does not honour the seed, or reported unsound floors, sends
    // nothing more (#712).
    if (current.seedFence) return answer({ok: false, error: current.seedFence});
    if (hooks && !worker) return answer({ok: true, value: null});
    let self;
    try { self = worker ?? launchWorker(current.policy); } catch (error) {
      if (error instanceof LaunchRefused) return answer({ok: false, error: error.message});
      throw error;
    }
    if (!self) return answer({ok: false, error: TRUSTED_EXIT_SENTENCE});
    self.pending.set(message.id, {kernelSelf, execId: current.id, current});
    // A device session's seeded request (#712) goes only to a worker whose current process declared that it honours
    // the seed, checked as it is sent (a worker still starting declares in its runtime_ready), never from an earlier one.
    const refuse = seedOf(current.requestMeta) === null ? null : () => {
      self.pending.delete(message.id);
      answered(self, message.id);
      hooksAnswered(message.id);
      current.seedFence ??= UNHONOURED_FENCE;
      if (kernel === kernelSelf) answer({ok: false, error: unhonoured('the trusted worker on this device')});
    };
    const sent = self.post(sortedJson({
      type: hooks ? 'run_hooks' : 'service', id: message.id, exec_id: current.id,
      ...(hooks ? {} : {service: message.service, request: message.request}),
      request_meta: serviceRequestMeta(current), form_elicitation_supported: formSupported,
      native_call: current.native.uuid, native_stopped: current.native.stopped,
    }), refuse);
    if (sent === 'refused') return;
    if (!sent) {
      self.pending.delete(message.id);
      answer({ok: false, error: TRUSTED_EXIT_SENTENCE});
    } else if (hooks) {
      const limit = boundAnswer(self, message.id, 'run_hooks', self.deadlines.afterCode + TURN_MARGIN_MS);
      current.hooks = {id: message.id, until: performance.now() + limit};
      armDrainDeadline(current);
    }
  }

  // The request meta a service request or hook run of `current` carries: the call's, its index floors raised to what
  // the execution's reports reached (#712), which a worker started partway through the cell has no other way to know.
  function serviceRequestMeta(current) {
    const reported = current.responseMeta?.[INDEX_FLOORS_META];
    if (!reported) return current.requestMeta;
    return {...current.requestMeta, [INDEX_FLOORS_META]: highestFloors(current.requestMeta?.[INDEX_FLOORS_META], reported)};
  }

  function launchWorker(policy) {
    if (terminated) return null;
    const self = {key: null, launch: workerLaunch(settings, policy), sandboxed: !policy.disabled, pending: new Map(), turns: new Map(), resets: new Map(), queue: [], attempts: 0, ready: false, failed: false,
      deadlines: {afterCode: 0, turnEnded: 0}, bounds: new Map(), suspensions: new Map(), nativeWrites: new Map(), nativeStops: new Map()};
    self.key = self.launch.key;
    // Work for the worker waits in `queue` until it announced it is ready (the header). `refuse`, for a device session's
    // seeded work, answers it in place of sending it when the worker's current process has not declared that it honours
    // the seed (#712); then post returns 'refused'.
    self.post = (message, refuse = null) => {
      if (!self.ready) { self.queue.push([message, refuse]); return true; }
      if (refuse && !self.honoursSeed) { refuse(); return 'refused'; }
      return self.child.send(message);
    };
    worker = self;
    startWorkerChild(self);
    return self;
  }

  let shimServed;  // whether settings.engine serves as the launcher's shim, checked at the first worker's start
  function startWorkerChild(self) {
    self.attempts++;
    self.ready = false;
    self.honoursSeed = false;
    let release = () => {};
    // on Linux the engine is also the launcher's resident shim, when it serves as one (checked once): the shim SIGKILLs
    // the worker's tree when this process dies, however it ends, then releases what the engine's record still holds, and
    // only then may its launcher be held (holdLauncher)
    self.shimmed = Boolean(settings.engine) && (shimServed ??= shimProbe(settings.engine));
    const child = startKernel(self.launch, {exitSentence: TRUSTED_EXIT_SENTENCE, engine: settings.engine, shim: self.shimmed ? settings.engine : null,
      reap: () => { release(); return reap(); },
      onMessage: message => {
        if (worker !== self || self.child !== child) return;
        if (message.type === 'runtime_ready') return workerReady(self, message);
        fromWorker(self, message);
      },
      onEnd: ending => { if (self.child === child && !self.failed) workerEnded(self, ending); },
    });
    self.child = child;
    self.relay = nativePipeRelay({send: message => child.send(message), connectTimeoutMs: settings.pipeConnectTimeoutMs,
      own: pid => groupReaper?.own(pid) ?? (() => {})});
    // Registered before anything else can run: no other child's end may take the worker or what it starts.
    if (child.pid && groupReaper) release = groupReaper.own(child.pid);
    self.cancelReady = timer(readyTimeoutMs, () => workerNotReady(self, child));
  }

  // `message`, the runtime_ready of the worker's current process, carries what that process declares (#712).
  function workerReady(self, message) {
    self.ready = true;
    self.honoursSeed = message.index_seed_honoured === INDEX_SEED_PROTOCOL;
    self.cancelReady();
    holdLauncher(self);
    for (const [queued, refuse] of self.queue.splice(0)) {
      if (refuse && !self.honoursSeed) refuse();
      else self.child.send(queued);
    }
  }

  // Once the input has ended, the trusted worker's sandbox launcher is held (kernel-child.mjs holdLauncher; Linux, where
  // the engine drains at the worker's stop): the owned group's SIGTERM at upstream's by(0.4), sent while admitted work
  // still holds the drain, would otherwise make codex-linux-sandbox end the sandbox at once, the engine in it SIGKILLed
  // with nothing released (measured in M4 T7b's fix, task 57). Held only once the worker is ready, its sandbox started;
  // the worker itself runs on. With the sandbox disabled there is no launcher, and the engine takes that SIGTERM itself.
  // Held only when the launcher was started through the shim: a held launcher must never outlive this process (the
  // design session, M4 T7b), and its shim is what takes it when nothing else can. An engine that does not serve as the
  // shim (before T7b's fix 4) leaves the launcher unheld, as before T7b.
  function holdLauncher(self) {
    if (closing && settings.engine && self?.sandboxed && self.ready && self.shimmed) self.child.holdLauncher?.();
  }

  // The worker stayed silent past its bound: another is started, or, after START_ATTEMPTS, the work it held fails.
  function workerNotReady(self, child) {
    if (self.ready || self.child !== child || worker !== self) return;
    if (self.attempts >= START_ATTEMPTS) {
      self.failed = true;
      const sentence = `trusted Node process did not start within ${readyTimeoutMs} ms, ${START_ATTEMPTS} attempts`;
      workerEnded(self, {expected: false, diagnostic: sentence, sentence});
      stopping(child);
      return;
    }
    log(`trusted Node process did not start within ${readyTimeoutMs} ms; starting another (attempt ${self.attempts + 1} of ${START_ATTEMPTS})`);
    self.relay.closeAll();
    startWorkerChild(self);
    stopping(child);
  }

  // Bounds the worker's answer to request `id` (run_hooks or turn_ended): past `ms` it is taken for hung and stopped.
  function boundAnswer(self, id, kind, ms) {
    const limit = ms + (self.ready ? 0 : readyTimeoutMs * START_ATTEMPTS);
    self.bounds.set(id, timer(limit, () => {
      self.bounds.delete(id);
      if (self.failed || (!self.pending.has(id) && !self.turns.has(id))) return;
      log(`trusted Node process did not answer ${kind} within ${limit} ms; stopping it`);
      self.failed = true;
      workerEnded(self, {expected: true, diagnostic: ''});
      stopping(self.child);
    }));
    return limit;
  }
  const answered = (self, id) => { self.bounds.get(id)?.(); self.bounds.delete(id); };

  function workerEnded(self, {expected, diagnostic, sentence = TRUSTED_EXIT_SENTENCE}) {
    if (worker === self) worker = null;
    self.cancelReady?.();
    for (const cancel of self.bounds.values()) cancel();
    self.bounds.clear();
    self.queue.length = 0;
    native.workerEnded(self);
    self.relay.closeAll();
    // The service requests it held fail for whichever kernel still waits on them; its turn handlers are over.
    for (const [id, {kernelSelf}] of self.pending) {
      kernelSelf.child.send({type: 'trusted_service_response', id, ok: false, error: sentence, output: [], content_items: []});
      hooksAnswered(id);
    }
    self.pending.clear();
    for (const resolve of self.turns.values()) resolve();
    self.turns.clear();
    for (const resolve of self.resets.values()) resolve();
    // Its elicitations stay open at the client: the cell is back on its budget, and a late answer is still the
    // connection's (cua's proxy remembers it: src/mcp/approval-memory.mjs).
    for (const request of clientRequests.values()) if (request.worker === self) request.resume();
    // A withSuspendedTimeout it never closed ends with it: the cell that catches the failure is back on its budget.
    for (const [execution, depth] of self.suspensions) for (let i = 0; i < depth; i++) execution.budget.resume();
    self.suspensions.clear();
    if (!expected) log(diagnostic);
  }

  async function stopWorker() {
    const current = worker;
    if (current) {
      native.workerEnded(current);
      worker = null;
      current.cancelReady?.();
      stopping(current.child);
    }
    await Promise.all([...stops]);
  }

  function fromWorker(self, message) {
    const reply = payload => self.child.send(payload);
    const current = executionOf(message);
    switch (message.type) {
      case 'hook_deadlines':
        self.deadlines = {afterCode: Number(message.after_code_ms) || 0, turnEnded: Number(message.turn_ended_ms) || 0};
        return;
      case 'trusted_service_response': {
        const request = self.pending.get(message.id);
        if (!request) return;
        const {kernelSelf, current} = request;
        self.pending.delete(message.id);
        answered(self, message.id);
        hooksAnswered(message.id);
        // The worker refused a seeded request for a service that has not declared that it honours the seed (#712):
        // the cell sends nothing more.
        if (message.index_seed_unhonoured === true && current) current.seedFence ??= UNHONOURED_FENCE;
        // Only to the kernel that asked, and only while it lives: a later generation never sees an earlier one's reply.
        if (kernel === kernelSelf) kernelSelf.child.send(sortedJson(message));
        return;
      }
      case 'kernel_reset_result':
        return self.resets.get(message.id)?.();
      case 'turn_ended_result': {
        const resolve = self.turns.get(message.id);
        self.turns.delete(message.id);
        answered(self, message.id);
        return resolve?.();
      }
      case 'emit_image':
        return reply(emitImage(current, message));
      case 'elicit':
        return elicit(self, current, message);
      // The levels each worker holds are counted, so the ones a dying worker leaves open are released (workerEnded).
      case 'suspend_timeout':
        if (!current) return;
        self.suspensions.set(current, (self.suspensions.get(current) ?? 0) + 1);
        return current.budget.suspend();
      case 'resume_timeout': {
        const depth = current ? self.suspensions.get(current) ?? 0 : 0;
        if (!depth) return;
        if (depth === 1) self.suspensions.delete(current); else self.suspensions.set(current, depth - 1);
        return current.budget.resume();
      }
      case 'response_meta': {
        // Each service request and hook run has its own worker-side state, so the host merges what they set across the
        // execution (the vendor host keeps every RPC's and hook's keys; a later value for a key wins). The index floors
        // are kept at each app's maximum (#712): a replacement worker's report never lowers or drops the first one's.
        const given = message.response_meta;
        if (!execution || message.id !== execution.id || !given || typeof given !== 'object' || Array.isArray(given)) return;
        // A device session's seed attestation (#712) holds for the execution only while every report of a call that
        // numbered or reached the engine carries it, and every floor map reported is sound as a whole (judged as sent,
        // before any merge): a worker started partway through the cell from a service that ignores the seed must not
        // shelter behind the first worker's, and an unsound map, whose entries a merge would drop, ends the attestation
        // and fences the cell, so no earlier high-water mark is certified past an index it showed. A broken attestation is
        // passed on as null.
        const seed = seedOf(execution.requestMeta);
        const unsound = seed !== null && Object.hasOwn(given, INDEX_FLOORS_META) && !validFloors(given[INDEX_FLOORS_META]);
        if (unsound) {
          execution.seedUnattested = true;
          execution.seedFence ??= UNSOUND_FENCE;
        }
        const merged = {...execution.responseMeta, ...given};
        if (Object.hasOwn(given, INDEX_FLOORS_META)) {
          const floors = highestFloors(execution.responseMeta?.[INDEX_FLOORS_META], unsound ? null : given[INDEX_FLOORS_META]);
          if (floors) merged[INDEX_FLOORS_META] = floors; else delete merged[INDEX_FLOORS_META];
        }
        const engineReport = Object.hasOwn(given, INDEX_FLOORS_META) || Object.hasOwn(given, 'cua/nativeEngine');
        if (seed !== null && engineReport && given[INDEX_SEED_APPLIED_META] !== seed) execution.seedUnattested = true;
        if (execution.seedUnattested) merged[INDEX_SEED_APPLIED_META] = null;
        execution.responseMeta = sortedJson(merged);
        return;
      }
      case 'launch_services_action':
        if (!current || (settings.workerEnv.CUA_ENGINE_APP && message.application_path === settings.workerEnv.CUA_ENGINE_APP && !native.allowed(current)))
          return reply({type: 'privileged_result', id: message.id, ok: false, error: EXEC_CONTEXT_NOT_FOUND});
        // Nothing the sandbox lets a child write is launched outside it (./launch-services.mjs): the session's run
        // directory and temp, whatever the policy, and every root the call's policy makes writable.
        return void launchServices(message, {writeRoots: [settings.workingDir, settings.kernelEnv.TMPDIR,
          ...(current.policy.disabled ? [] : writeRootsOf(current.policy, {cwd: settings.workingDir, tmpdir: settings.kernelEnv.TMPDIR}))].filter(Boolean)}).then(
          () => reply({type: 'privileged_result', id: message.id, ok: true}),
          error => reply({type: 'privileged_result', id: message.id, ok: false, error: error.message}));
      case 'native_pipe_request':
        if (message.op === 'write_native') return native.dispatch(self, current, message);
        if (message.op === 'connect' && message.exec_id && !native.allowed(current))
          return reply({type: 'native_pipe_response', id: message.id, ok: false, error: 'Native stop requested'});
        return self.relay.handle(message);
      case 'native_answered': return native.answered(self, message);
      case 'native_receipt': return native.received(self, message);
      // Only the worker's registered writer, after checking the matching endTask
      // answer, can retire this pipe. Hook completion alone means nothing.
      case 'native_released': return self.nativeReleases?.delete(message.connection_id);
      default:
        // A privileged request this host does not serve (the vendor's config, fetch and telemetry bridges, which the
        // ported worker never sends) is refused rather than left waiting.
        if (typeof message.id === 'string' && typeof message.type === 'string')
          reply({type: 'privileged_result', id: message.id, ok: false, error: `unsupported trusted request: ${message.type}`});
    }
  }

  // nodeRepl.createElicitation: asked of the client through cua's proxy (which answers a remembered app approval
  // itself); the answer goes back to the worker that asked.
  function elicit(self, current, message) {
    const answer = fields => self.child.send(sortedJson({type: 'elicitation_result', id: message.id, ...fields}));
    if (!current) return answer({ok: false, error: EXEC_CONTEXT_NOT_FOUND});
    const {params, error} = elicitationParams(message, {formSupported});
    if (error) return answer({ok: false, error});
    // The client is gone (the EOF drain): nobody can answer it.
    if (closing) return answer({ok: false, error: ELICITATION_CANCELLED_SENTENCE});
    const origin = settings.workerEnv.CUA_ENGINE_APP && message.meta?.connector_id === 'computer-use' ? current.native : null;
    if (origin && !native.allowed(current)) return answer({ok: false, error: 'Native stop requested'});
    const id = clientRequestCounter++;
    // The vendor host pauses the cell's budget while the client decides, as withSuspendedTimeout would (observed on the
    // pinned node_repl: a 650 ms answer succeeds under timeout_ms 300); it resumes when the answer arrives. The entry
    // holds the budget and native admission, not the execution, since a dead worker's entry may wait unanswered.
    const {budget} = current;
    budget.suspend();
    let resumed = false;
    const resume = () => { if (!resumed) { resumed = true; budget.resume(); } };
    clientRequests.set(id, {worker: self, id: message.id, origin, resume});
    write({jsonrpc: '2.0', id, method: 'elicitation/create', params: sortedJson(params), ...(origin ? {native_request: origin.id} : {})});
  }

  function onClientResponse(msg) {
    const request = clientRequests.get(msg.id);
    if (!request) return;
    clientRequests.delete(msg.id);
    request.resume();
    // A replaced worker's answer goes nowhere here; cua's proxy has remembered it for the connection.
    const outcome = elicitationOutcome(msg);
    if (worker !== request.worker) return;
    request.worker.child.send(sortedJson({type: 'elicitation_result', id: request.id, ...outcome}));
  }

  // ---- tool calls ----
  // Serialized js/js_reset work; returns once the call's result was written.
  function enqueue(task) {
    work = work.then(task).catch(error => log(`internal error: ${error.stack ?? error.message}`));
    return work;
  }

  async function runJs({code, timeoutMs}, policy, requestMeta, admission) {
    if (terminated) return sentenceResult(SHUTTING_DOWN_SENTENCE);
    if (!policy.disabled && !sandboxed) return sentenceResult(NO_SANDBOX_SENTENCE);
    // A launch the sandbox refuses answers the call, and nothing runs.
    let launch;
    try { launch = kernelLaunch(settings, policy); } catch (error) {
      if (error instanceof LaunchRefused) return sentenceResult(error.message);
      throw error;
    }
    // A policy change takes both children: neither keeps running under the old policy.
    if (kernel && kernel.key !== launch.key) await stopKernel();
    if (worker && worker.key !== launch.key) await stopWorker();
    // A forced shutdown may have begun while the old children stopped: then nothing launches or runs.
    if (terminated) return sentenceResult(SHUTTING_DOWN_SENTENCE);
    const current = {id: `exec-${++execCounter}`, native: admission, kernel: null, policy, requestMeta, images: [], durationMs: null, responseMeta: null, settled: false};
    const result = new Promise(resolve => { current.resolve = resolve; });
    execution = current;
    current.budget = executionBudget(timeoutMs, async () => {
      if (current.settled) return;
      current.expired = true;
      if (kernel && kernel === current.kernel) await Promise.all([stopKernel(), kernelReset()]);
      settle(current, sentenceResult(TIMEOUT_SENTENCE));
    });
    if (closing) drainExecution(current);
    // The exec goes to a kernel that announced it is ready; one that stays silent is replaced (the header).
    for (let attempt = 1; !current.settled && !current.expired; attempt++) {
      kernel ??= launchKernel(launch);
      const self = current.kernel = kernel;
      const ready = self.ready || await within(self.readied, readyTimeoutMs);
      if (current.settled || current.expired) break;   // its exit, the budget or a shutdown answered the call
      if (ready) {
        self.child.send({type: 'exec', id: current.id, code, ...(requestMeta ? {request_meta: requestMeta} : {}), form_elicitation_supported: formSupported});
        break;
      }
      await stopKernel();
      if (attempt >= START_ATTEMPTS) settle(current, sentenceResult(`failed to start Node runtime: the kernel did not start within ${readyTimeoutMs} ms, ${START_ATTEMPTS} attempts`));
      else if (terminated) settle(current, sentenceResult(SHUTTING_DOWN_SENTENCE));
      else log(`node_repl kernel did not start within ${readyTimeoutMs} ms; starting another (attempt ${attempt + 1} of ${START_ATTEMPTS})`);
    }
    return result;
  }

  // `promise`'s value, or false once `ms` passed first.
  function within(promise, ms) {
    let cancel;
    return Promise.race([promise, new Promise(resolve => { cancel = timer(ms, () => resolve(false)); })]).finally(() => cancel());
  }

  async function runReset(id) {
    if (terminated) return toolResult(id, sentenceResult(SHUTTING_DOWN_SENTENCE));
    await Promise.all([stopKernel(), kernelReset()]);
    toolResult(id, sentenceResult(RESET_SENTENCE, {isError: false}));
  }

  // The kernel generation has ended (stopKernel ran first, so nothing it sends reaches the worker any more): a ready
  // worker's services release what it held (the header's js_reset); resolves when the worker has answered, it ends, or
  // KERNEL_RESET_MS passed. A worker not yet ready has loaded no service, so it is not asked.
  let resetCounter = 0;
  function kernelReset() {
    const self = worker;
    if (!self?.ready || terminated) return Promise.resolve();
    const id = `kernel-reset-${resetCounter++}`;
    const answered = new Promise(resolve => {
      self.resets.set(id, resolve);
      if (!self.post({type: 'kernel_reset', id})) resolve();
    });
    return within(answered, KERNEL_RESET_MS).finally(() => self.resets.delete(id));
  }

  // The worker's turn-ended handlers for this turn; resolves when they are done (or there is no worker to run any).
  function notifyTurnEnded({hookEventName, sessionId, turnId}, requestMeta) {
    const self = worker;
    if (!self || terminated) return Promise.resolve();
    const id = `turn-ended-${turnCounter++}`;
    return new Promise(resolve => {
      self.turns.set(id, resolve);
      const sent = self.post(sortedJson({type: 'turn_ended', id, event: {hook_event_name: hookEventName, session_id: sessionId, turn_id: turnId}, request_meta: requestMeta}));
      if (!sent) { self.turns.delete(id); resolve(); }
      else boundAnswer(self, id, 'turn_ended', self.deadlines.turnEnded + TURN_MARGIN_MS);
    });
  }

  // The key is reserved before the handlers start; every request for it shares the one acknowledgement.
  function turnEnded(id, args, requestMeta) {
    const key = JSON.stringify([args.sessionId, args.turnId]);
    if (!turns.has(key)) turns.set(key, notifyTurnEnded(args, requestMeta).then(() => {
      // The hook is best effort. A lost engine response (even one caught by the cell), or a lost
      // worker, is not evidence of release. Fail only that task's completion, including every repeat.
      if (native.uncertain(key)) return sentenceResult('The engine did not confirm native cleanup.');
      return sentenceResult('{}', {isError: false});
    }));
    return turns.get(key).then(result => toolResult(id, result));
  }

  // The call's `_meta` without the sandbox state, sorted, or null.
  function requestMetaOf(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
    const {[SANDBOX_META_KEY]: _sandbox, ...rest} = meta;
    return sortedJson(rest);
  }

  function toolsCall(msg) {
    const params = msg.params ?? {};
    const {name, arguments: args, _meta: meta} = params;
    if (typeof name !== 'string') return respondError(msg.id, -32601, 'tools/call');
    try {
      if (name === 'js') {
        const parsed = jsArguments(args);
        let policy;
        const state = meta && Object.hasOwn(meta, SANDBOX_META_KEY) ? meta[SANDBOX_META_KEY] : undefined;
        try { policy = {...policyTable(state, {readPaths: settings.readPaths}), state}; } catch (error) {
          if (error instanceof SandboxStateError) throw new InvalidParams(`js: ${SANDBOX_META_KEY}: ${error.message}`);
          throw error;
        }
        if (!parsed.code.trim()) return toolResult(msg.id, sentenceResult(EMPTY_SOURCE_SENTENCE));
        const requestMeta = requestMetaOf(meta);
        if (closing) return toolResult(msg.id, sentenceResult(SHUTTING_DOWN_SENTENCE));
        const admission = native.admit(msg.id, requestMeta?.['x-codex-turn-metadata']);
        if (!admission) return respondError(msg.id, -32600, 'js: invalid or reused request id');
        return enqueue(async () => {
          let result;
          try { result = await runJs(parsed, policy, requestMeta, admission); }
          finally { await native.finish(admission); }
          toolResult(msg.id, result);
        });
      }
      if (name === 'js_reset') {
        resetArguments(args);
        return enqueue(() => runReset(msg.id));
      }
      if (name === 'turn_ended') return turnEnded(msg.id, turnEndedArguments(args), requestMetaOf(meta));
      return toolResult(msg.id, sentenceResult(`unknown tool: ${name}`));
    } catch (error) {
      if (error instanceof InvalidParams) return respondError(msg.id, -32602, error.message);
      throw error;
    }
  }

  function onRequest(msg) {
    if (msg.method === 'initialize') {
      initialized = true;
      formSupported = formElicitationSupported(msg.params?.capabilities);
      return respond(msg.id, initializeResult({protocolVersion: msg.params?.protocolVersion, sandboxed, overrides: settings.toolOverrides}));
    }
    if (!initialized) return respondError(msg.id, -32002, 'server not initialized');
    switch (msg.method) {
      case 'ping': return respond(msg.id, {});
      case 'tools/list': return respond(msg.id, {tools: toolsFor({sandboxed, overrides: settings.toolOverrides})});
      case 'tools/call': return toolsCall(msg);
      case 'resources/list': return respond(msg.id, {resources: []});
      case 'resources/templates/list': return respond(msg.id, {resourceTemplates: []});
      case 'prompts/list': return respond(msg.id, {prompts: []});
      default: return respondError(msg.id, -32601, String(msg.method));
    }
  }

  lines(input).on('line', line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return log(`dropped a non-JSON line (${line.length} characters)`); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    // Cancellation fences native work, never the running JS cell.
    // Responses answer the elicitations this host asked the client.
    if (msg.method !== undefined && msg.id !== undefined) onRequest(msg);
    else if (msg.method === CONTROLLER_CLOSED) native.close();
    else if (msg.method === 'notifications/cancelled' && settings.workerEnv.CUA_ENGINE_APP) native.cancel(msg.params?.requestId);
    else if (msg.method === undefined && msg.id !== undefined) onClientResponse(msg);
  });

  // EOF: what was admitted settles and is answered, then the children go and the host exits. A signal (forced) does
  // not wait, and overrides a drain under way: the waiting execution is answered that the host is shutting down,
  // nothing queued launches, and the children are stopped at once.
  const flushed = () => new Promise(resolve => (output.writableEnded || output.destroyed ? resolve() : output.write('', resolve)));
  let draining = null;
  let forced = null;
  // An admitted execution under the drain (the header's EOF): its budget can no longer be suspended, and past its
  // deadline the drain gives up on it.
  function drainExecution(current) {
    current.budget.endSuspensions();
    armDrainDeadline(current);
  }

  // (Re)sets a draining execution's deadline from where it stands: the budget left while its code runs (the budget
  // ends that phase itself), the bound its after-code hooks were sent under while they run, then DRAIN_MARGIN_MS for
  // the kernel to report. Each phase sets it once, so the drain stays bounded.
  function armDrainDeadline(current) {
    if (!closing || current.settled) return;
    const hooks = current.hooks && !current.hooks.answered ? Math.max(0, current.hooks.until - performance.now()) : 0;
    const ms = Math.ceil(current.budget.remaining + hooks + DRAIN_MARGIN_MS);
    current.cancelDrainDeadline?.();
    current.cancelDrainDeadline = timer(ms, () => {
      if (current.settled) return;
      log(`EOF drain did not finish within ${ms} ms; stopping`);
      shutdown({drain: false});
    });
  }

  // The worker answered (or, ending, failed) the execution's after-code hooks: the kernel has only its result to send.
  function hooksAnswered(id) {
    if (!execution?.hooks || execution.hooks.id !== id) return;
    execution.hooks.answered = true;
    armDrainDeadline(execution);
  }

  // The client is gone: the elicitations it never answered are withdrawn, and the worker that asked is told so.
  function cancelClientRequests(origin = null) {
    const reason = origin ? 'Native stop requested' : ELICITATION_CANCELLED_SENTENCE;
    for (const [id, request] of clientRequests) {
      if (origin && request.origin !== origin) continue;
      clientRequests.delete(id);
      request.resume();
      write({jsonrpc: '2.0', method: 'notifications/cancelled', params: {requestId: id, reason}});
      if (worker === request.worker) request.worker.child.send(sortedJson({type: 'elicitation_result', id: request.id, ok: false, error: reason}));
    }
  }

  function shutdown({drain}) {
    native.close();
    closing = true;
    if (drain) {
      if (!draining) {
        holdLauncher(worker);
        cancelClientRequests();
        if (execution) drainExecution(execution);
      }
      draining ??= (async () => {
        await Promise.all([work, ...turns.values()]);
        await Promise.all([stopKernel(), stopWorker()]);
        await flushed();
        resolveClosed(0);
      })();
      return forced ?? draining;
    }
    forced ??= (async () => {
      terminated = true;
      if (execution) settle(execution, sentenceResult(SHUTTING_DOWN_SENTENCE));
      await Promise.all([stopKernel(), stopWorker()]);
      await flushed();
      resolveClosed(0);
    })();
    return forced;
  }
  input.once('end', () => shutdown({drain: true}));
  input.once('error', () => shutdown({drain: true}));

  return {closed, shutdown: () => shutdown({drain: false})};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let supervisor;
  try {
    supervisor = createSupervisor({input: process.stdin, output: process.stdout, env: process.env});
  } catch (error) {
    process.stderr.write(`cua-repl-host: ${error.message}\n`);
    process.exit(1);
  }
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(signal, () => { supervisor.shutdown().then(() => process.exit(0)); });
  supervisor.closed.then(code => process.exit(code));
}
