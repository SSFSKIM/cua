// One MCP connection inside a cua process: the per-connection half of what `cua serve` did, so that one process (the
// stdio `serve`, or the HTTP agent's listener, src/mcp/http.mjs) can hold one connection or several.
//
// `openConnection` resolves the installed runtime (per connection, so a `cua runtime use` or a first `cua install`
// takes effect on the next connection without restarting an agent: on macOS the pointer's vendor release, on Linux cua's
// own runtime whatever the pointer says, #171 M6a, its release derived from its parts so the handshake records follow
// them), resolves its selection once (the REPL host, its Node and its engine: on Linux cua's, by its path, the vendor's
// refused since cua 0.30.0, and every launch of the connection takes it from that selection), claims run/<sessionId> (src/runtime/run-dir.mjs),
// resolves the secret store (src/secrets/store.mjs: $HOME/.config/claude-secrets, and with `project` that project's
// directory beneath it, unless secrets are off), plans the
// launch for the enabled surfaces (CUA_SHIM_SURFACES) with their trusted services registered (src/services/sky.mjs for
// computer use, src/services/browser.mjs for the browser) and the store's directories (or the reason there is none) in
// its environment, checks it against the sandbox mode, and serves `input`/`output` through `createServer` until EOF, a
// transport loss, a failure or `close(reason)`. The runtime is spawned in an owned working directory only when the
// first call needs it (src/mcp/lazy-runtime.mjs), and stays until the connection closes or, after CUA_RUNTIME_IDLE_MS
// without a tool call, the idle stop ends it (src/mcp/server.mjs); its working directory goes with it, the session's
// run record and approval file stay with the connection, and the next call launches afresh. With the browser surface, profiles_list
// waits up to 5 s for the MAWS backends' first hello outcomes, then reads $CUA_HOME's profile registry and, when a
// profile is bound, checks it against the live backends with one bounded listing launch (inventory.mjs, no tab counts);
// the connection's close waits for such a listing.
//
// A macOS computer session the default keeps on the vendor engine for want of a usable approved cua engine (the flip's
// first-run state, design ruling 1148) says why and what to run, once, on its first js result (createServer's
// `engineNotice`, src/runtime/engine-notice.mjs); with no runtime either, the open's refusal carries the same reason and
// remedy (withEngineFallback, below).
//
// Before `closed` settles, everything the connection created is released: the session's app-approval file the runtime
// wrote, and its run entries. `closed` resolves (never rejects) {code, reason, completion, teardown, listingLeftover}: `code` is the connection's own (1 when its runtime teardown was unconfirmed or a release step
// failed), and `listingLeftover`
// says a readiness listing's runtime could not be confirmed stopped. An open that fails rejects with the error (its
// `code` classified) after releasing whatever it had taken.
//
// `prepareLaunch` may adjust the launch record, and is called once per launch; it exists for tests and the opt-in live probes
// (scripts/probe-secrets.mjs points the sky service at a controlled fake target) and is not reachable from the CLI. `chrome` (the Chrome facts), `listBackends` (the readiness listing) and `host` ({platform,
// arch}, the process's by default: which pin resolves and the host notes) and
// `probeUserns` (whether bubblewrap can create a user namespace) and `verifyHelper` (the pinned Linux sandbox helper's
// check, src/sandbox/linux.mjs), both asked for a confined launch on Linux, exist for tests
// only, as are `resolveOwnNode` (the own REPL host's Node, src/runtime/launch.mjs replHostFor) and `idleTimer` (createServer's clock for the idle stop). `engine` reaches replHostFor's
// nativeEngineFor (its `config` and `installed`): the live secret fixtures serve with HOME set to a temporary store home
// and pass the account's engine.json and approved engine through it (scripts/accept/secret-seed.mjs accountEngine). `onWithdrawn(requestId)` is told when a cancellation withdrew a request before it reached the runtime, the one
// case in which a request is never answered (the HTTP layer ends the stream that waits for it). `devices` (a device
// directory, src/remote/directory.mjs) gives the connection the device tools and their host-notes rule: the stdio `serve`
// passes one; the HTTP agent never does, so a device never drives a third one through itself. `browserBackends` (the
// stdio `serve`'s MAWS backends, src/chrome/client-mode.mjs) puts their hosts first in the launch's backend list with
// the first one's instance as the default, lists them ahead of the registered profiles in profiles_list, and tells the
// model so in profiles_list's description. `project` (an absolute path, src/secrets/project.mjs) gives the connection
// the project tier of the secret store: the stdio `serve` passes the project it was started in; the HTTP agent never
// does, so a device's remote clients see the global tier only.
//
// `suspendAfterMs` and `resume` (the stdio `serve`'s, src/mcp/sleep.mjs): a connection no tool was called on is suspended
// after that long without a word from its client, released as at any close, with `closed`'s `suspended` holding what the
// connection that continues it takes as `resume`: {initialize, release, replHost, cursor}.
//
// The agent cursor (#235, docs/doperpowers/specs/2026-10-30-macos-agent-cursor-design.md, "Lifecycle and identity"): a
// connection whose sessions can show one (cua's engine on macOS) or hand one to a device (`devices`) resolves its cursor
// context once, from the open (src/runtime/cursor-identity.mjs resolveCursorContext, `resolveCursor` a seam for tests:
// the label's sources, the sminos name among them, bounded at 500 ms), never holding the open up: each launch waits for
// it, and passes it to the launch's worker environment; a device session's open sends it as `cua/cursor`
// (src/mcp/target.mjs). `cursor` is a remote client's checked context (src/mcp/http.mjs), whose fields come first.
import {rmSync} from 'node:fs';
import {join} from 'node:path';
import {BROWSER_KEYS_META, BROWSER_KEYS_UNREACHED_META, createServer, settingsFrom} from './server.mjs';
import {spawnUpstream} from './upstream.mjs';
import {handshakeRecords, lazyRuntime} from './lazy-runtime.mjs';
import {homeLayout, realHome} from '../runtime/layout.mjs';
import {resolveRuntime} from '../runtime/manifest.mjs';
import {assertRunOutsideVendorTree, buildLaunch, createLaunchDirs, nativeEngineFor, removeLaunchDirs, replHostFor, SKY_SERVICE, BROWSER_SERVICE} from '../runtime/launch.mjs';
import {engineFallbackFor, sessionNotice} from '../runtime/engine-notice.mjs';
import {CuaError} from '../runtime/errors.mjs';
import {hostIdentity} from '../repl-host/identity.mjs';
import {claimRunSession} from '../runtime/run-dir.mjs';
import {connectionSecrets} from '../secrets/store.mjs';
import {chromeFacts} from '../profiles/chrome.mjs';
import {profileReadiness} from '../profiles/commands.mjs';
import {listLiveBackends} from '../profiles/inventory.mjs';
import {currentBrowserKeys, keysBeyondLaunch} from '../chrome/discovery.mjs';

// profiles_list's keys as browser ids (#493), put on a tools/call as it reaches the runtime (lazy-runtime.mjs
// `outgoing`): a first call held by the launch is stamped after the MAWS backends' hellos. With them, the keys whose
// socket the runtime was not launched with (a profile bound since), which its browser service cannot dial: an optional
// hint, left out, with a diagnostic, when its lookup fails, so the call is still delivered (the keys themselves are
// read failure-free: a registry that cannot be read contributes none).
export function browserKeysStamp({home, mawsKeys, launchPaths, diagnostics = () => {}}) {
  return msg => {
    const meta = msg.params?._meta;
    if (msg.method !== 'tools/call' || meta === null || typeof meta !== 'object') return msg;
    const keys = currentBrowserKeys(home, {mawsKeys: mawsKeys()});
    let unreached = [];
    try { unreached = keysBeyondLaunch(home, keys, launchPaths()); } catch (error) {
      diagnostics(`the browser keys a relaunch would reach could not be told (${error.code ?? error.message}); the call goes without that hint`);
    }
    return {...msg, params: {...msg.params, _meta: {...meta, [BROWSER_KEYS_META]: keys, ...(unreached.length ? {[BROWSER_KEYS_UNREACHED_META]: unreached} : {})}}};
  };
}
import {assertSandboxConfines, assertSandboxFits, sandboxState as sandboxStateFor} from '../runtime/sandbox.mjs';
import {resolveCursorContext} from '../runtime/cursor-identity.mjs';

const SERVICES = {computer: {sky: SKY_SERVICE}, browser: {browser: BROWSER_SERVICE}};

// A macOS computer open with no vendor runtime (ruling 1148, state 2): where the default would have kept the vendor
// engine for want of an approved cua engine, the refusal carries that reason and its remedy beside the runtime's own.
// An explicit selection (CUA_NATIVE_ENGINE, engine.json, CUA_REPL_HOST=cua), whose own refusal names its remedy, another
// platform or surface, and an approved engine, keep the runtime's refusal as it is.
const NO_RUNTIME = new Set(['runtime_not_installed', 'release_not_installed']);
function withEngineFallback(error, {host, surfaces, env, engine}) {
  if (!NO_RUNTIME.has(error?.code) || host.platform !== 'darwin' || !surfaces.includes('computer')) return error;
  let fallback;
  try {
    const requestedHost = env.CUA_REPL_HOST === undefined || env.CUA_REPL_HOST === '' ? null : env.CUA_REPL_HOST;
    const selection = nativeEngineFor({env, requestedHost, ...engine});
    fallback = selection.reason === 'engine_not_installed' || selection.reason === 'engine_outdated' ? engineFallbackFor({selection, env, engine}) : null;
  } catch { return error; }
  if (!fallback) return error;
  const refused = new CuaError(error.code, `${error.message}, and cua's engine cannot serve macOS computer sessions instead: ${fallback.why}`,
    {hint: error.hint ? `${error.hint}; ${fallback.remedy}` : fallback.remedy, cause: error});
  // The reason and remedy alone, one line with no path: what crosses to a device's remote client (src/mcp/http.mjs).
  refused.engineNotice = `cua's engine cannot serve macOS computer sessions instead: ${fallback.why}; ${fallback.remedy}`;
  return refused;
}

export async function openConnection({home, env = process.env, sessionId, input, output, host = {platform: process.platform, arch: process.arch},
  devices = null, settings = settingsFrom(env, {platform: host.platform, devices: devices !== null}),
  diagnostics = line => process.stderr.write(`cua serve: ${line}\n`), prepareLaunch = launch => launch, chrome = chromeFacts({host, env}),
  listBackends, onWithdrawn, probeUserns, verifyHelper, browserBackends = null, project = null, idleTimer, onProfilesList, resolveOwnNode, engine,
  cursor = null, resolveCursor = resolveCursorContext, indexSeed = null, suspendAfterMs = 0, resume = null}) {
  const {secrets: secretsEnabled, sandbox, ...serverSettings} = settings;
  let runtime;
  try { runtime = resolveRuntime({home, host}); } catch (error) {
    throw withEngineFallback(error, {host, surfaces: serverSettings.surfaces, env, engine});
  }
  // The readiness listing runs under this connection's own mode (src/profiles/inventory.mjs listLiveBackends).
  listBackends ??= () => listLiveBackends({home, runtime, ambient: env, tabCounts: false, sandbox, probeUserns, verifyHelper, resolveOwnNode});
  // On Linux run/ is kept out of the vendor's tree before the session's record is written there (#589, #171 M6b).
  if (host.platform === 'linux') assertRunOutsideVendorTree(home, sessionId);
  const claim = claimRunSession(home, sessionId);
  let launch;
  let listingLeftover = false;

  // Everything the connection took, in the order serve has always released it. The approval file: the runtime records
  // a "session" app approval under this connection's random session ID, which no later connection can use; it goes
  // with the connection. Other sessions' files are never touched. Each step runs whatever the one before it did; a
  // step that fails is reported and makes the release incomplete (false), never an exception: in the HTTP agent a
  // throw here would end every other session with the process.
  const release = async () => {
    let complete = true;
    const step = async (what, fn) => {
      try { await fn(); } catch (error) {
        complete = false;
        diagnostics(`${what} failed at close (${error.code ?? error.message}); left in place`);
      }
    };
    if (launch?.env.CODEX_HOME) await step('removing the session\'s approval file', () => rmSync(join(launch.env.CODEX_HOME, 'computer-use', 'sessions', `${sessionId}.toml`), {force: true}));
    await step('removing the run entries', () => {
      const leftovers = claim.release();
      if (leftovers.length) diagnostics(`this connection's run entries could not all be removed (${leftovers.join(', ')}); the next cua serve or cua doctor sweeps them`);
    });
    return complete;
  };

  let server;
  let replHost;
  let cursorContext;
  try {
    const secrets = connectionSecrets({enabled: secretsEnabled, env, project});
    // The REPL host is resolved once, at the open, from the caller's own environment, and every launch of this
    // connection (the first, and any after an idle stop) uses it: the recorded handshake is that host's, so nothing that
    // changes meanwhile may switch the runtime under it. An explicit CUA_REPL_HOST the connection cannot honour fails
    // the open.
    // The own host's Node is resolved with the selection, once (its probe runs `--version` on up to three candidates),
    // and only when the selection would be cua's own host: a default that finds no Node 24 keeps the vendor host
    // (own_host_node_unavailable), and the handshake records follow the host selected. A new connection resolves again,
    // so a Node installed meanwhile takes effect on the next connection.
    // On Linux the selection also carries the engine (launch.mjs linuxEngineFor): cua's engine by its path, resolved once
    // here, so every later launch of the connection runs what this open resolved.
    // A suspended connection (`resume`, src/mcp/sleep.mjs) keeps the selection of its open for as long as its release is
    // the active one.
    replHost = resume?.release === runtime.release ? resume.replHost : replHostFor({platform: runtime.manifest.platform, arch: runtime.manifest.arch, surfaces: serverSettings.surfaces, ambient: env, home, resolveOwnNode, engine});
    // Why a macOS computer session keeps the vendor engine while cua's is the default (ruling 1148), for the first js
    // result: read once, at the open, as the selection is.
    const fallback = runtime.manifest.platform === 'darwin' ? engineFallbackFor({selection: replHost.engine, env, engine}) : null;
    const launchFor = (extra = {}) => buildLaunch({
      ...extra, runtime, home, sessionId, ambient: env, replHost, surfaces: serverSettings.surfaces, sandbox,
      services: Object.assign({}, ...serverSettings.surfaces.map(s => SERVICES[s])),
      secretsDir: secrets.dir, secretsProjectDir: secrets.projectDir, secretsUnavailable: secrets.unavailable?.code,
      browserBackends: browserBackends && {hostPaths: browserBackends.hostPaths(), defaultInstance: browserBackends.defaultInstance()},
    });
    // The open checks the launch as it would be built now, so a misconfiguration fails the connection before its
    // handshake; nothing is spawned or created for it.
    const planned = launchFor();
    assertSandboxFits(sandbox, planned);
    await assertSandboxConfines(sandbox, {platform: runtime.manifest.platform, launch: planned, probe: probeUserns, verifyHelper});
    // The agent cursor's context, resolving from now; a launch and a device session's open wait for it.
    cursorContext = planned.env.CUA_ENGINE_APP || devices !== null ? resolveCursor({env, given: resume?.cursor ?? cursor, log: diagnostics}) : null;
    // The launch itself (lazy-runtime.mjs): on the first call that needs the runtime, after the MAWS backends' hellos
    // (so the launch prefers the in-app browser's instance and the first listBrowsers finds its host).
    const start = async ({signal}) => {
      if (browserBackends && !signal.aborted) await Promise.race([browserBackends.waitForHellos(), new Promise(resolve => signal.addEventListener('abort', resolve, {once: true}))]);
      if (signal.aborted) return null;
      const resolved = cursorContext ? await cursorContext : null;
      if (signal.aborted) return null;
      launch = prepareLaunch(launchFor(resolved ? {cursor: resolved} : {}));
      assertSandboxFits(sandbox, launch);
      createLaunchDirs(launch);
      return spawnUpstream(launch);
    };
    // An idle stop removes the runtime's working directory; if removal fails, the next launch reuses it.
    const stopped = () => {
      try { removeLaunchDirs(launch); } catch (error) {
        diagnostics(`the stopped runtime's working directory could not be removed (${error.code ?? error.message}); the next launch reuses it and the connection's close retries removal`);
      }
    };
    const stamp = serverSettings.surfaces.includes('browser')
      ? browserKeysStamp({home, mawsKeys: () => browserBackends?.keys() ?? null, launchPaths: () => launch?.env.BROWSER_USE_BACKEND_PATHS ?? '', diagnostics})
      : msg => msg;
    const upstream = lazyRuntime({start, stopped, diagnostics, outgoing: stamp,
      records: handshakeRecords({dir: join(homeLayout(realHome(home)).handshake, runtime.release), surfaces: planned.env.CUA_REPL_ENABLED_SURFACES.split(','),
        host: hostIdentity({host: replHost.host, release: runtime.release})})});
    // `track` (createServer's): the live check counts as use of the runtime for the idle stop.
    const profiles = {list: async ({track = promise => promise} = {}) => {
      onProfilesList?.();
      await browserBackends?.waitForHellos();
      const {profiles: list, listingError} = await profileReadiness({home, chrome, listBackends: () => track(listBackends())});
      if (listingError) diagnostics(`profiles_list: the live Chrome extension backends could not be listed (${listingError.code})`);
      if (listingError?.code === 'runtime_teardown_unconfirmed') listingLeftover = true;
      return [...(browserBackends?.entries() ?? []), ...list];
    }};
    server = createServer({input, output, sessionId, upstream, secrets, profiles, diagnostics,
      sandboxState: sandboxStateFor(sandbox, planned.cwd), onWithdrawn, devices, inAppBrowser: Boolean(browserBackends), nativeEngine: planned.nativeEngine,
      // The engine every launch of this connection drives, for the js rules (src/mcp/surface.mjs jsRulesFor).
      engine: replHost.engine?.engine ?? null,
      // The approved macOS engine's version: one before #657's screenshot cap keeps the full-size coordinate rule.
      engineVersion: replHost.engine?.app?.engineVersion ?? null,
      // The REPL host every launch runs, which decides whether approval answers carry their provenance (#216).
      replHost: replHost.host,
      cursorContext: cursorContext ? () => cursorContext : null,
      engineNotice: fallback ? sessionNotice(fallback) : null,
      // A device session's seed (#712; src/mcp/http.mjs checked it).
      indexSeed,
      suspendAfterMs, resume: resume?.initialize ?? null,
      ...(idleTimer ? {idleTimer} : {}), ...serverSettings});
  } catch (error) {
    await release();
    throw error;
  }

  const closed = server.closed.then(async result => {
    const released = await release();
    const suspended = result.suspended && {suspended: {...result.suspended, release: runtime.release, replHost, cursor: await cursorContext}};
    return {...result, code: released ? result.code : 1, listingLeftover, ...suspended};
  });
  return {
    sessionId,
    closed,
    close: reason => { server.close(reason); return closed; },
    // The task state (src/mcp/task.mjs): `idle` means no task is open.
    get state() { return server.state; },
  };
}
