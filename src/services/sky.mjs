// The trusted "sky" service: node_repl's trusted worker loads this module (NODE_REPL_TRUSTED_SERVICES, registered by
// `cua serve` through buildLaunch) in place of the vendor's @oai/sky/service, and every request is delegated to the sky
// service the launcher names in CUA_SKY_SERVICE (never agent input): the vendor's @oai/sky/service, or on macOS cua's own
// (src/services/engine/, #117), which raises the vendor's error classes and names. Either exports only handleRpc; cua's
// registers its one lifecycle hook (end_task's turn-ended hook, which hides the agent cursor, #235) through
// globalThis.nodeRepl itself, the same nodeRepl this wrapper has, so delegating handleRpc keeps everything it does.
//
// Secret substitution. Exactly these pinned commands (@oai/sky 0.7.5, as the cua API sends them through
// nodeRepl.rpc("sky", …)) are eligible, and only when the eligible field is entirely `{{secret:<label>}}`. macOS:
//   {type:"execute", method:"paste",     args:[{app, text, format?}]}      text    (format absent or "text")
//   {type:"execute", method:"type_text", args:[{app, text}]}               text
//   {type:"execute", method:"set_value", args:[{app, element_index, value}]} value   (element_index an integer)
// Linux (tinysky_alt/bind_linux_app.js: paste is sent as type_text; setValue does not exist there):
//   {type:"execute", method:"type_text", args:[{window, text}]}            text    (window as the vendor returns it:
//                                                                                   a plain object of primitives with
//                                                                                   a positive integer id)
// with a string method and string app/text/value: since the vendor looks methods up by coerced property key, a
// reference in a request that only coerces to one of these (e.g. method ["paste"]) fails closed too.
// The stored value is read from the connection's secret store (src/secrets/store.mjs, the directory the launcher
// names) and placed in a copy of the request handed to the vendor. On macOS that copy also carries `concealed: true`,
// which tells cua's engine the text is a secret: it is never pasted, and is keyed only under an input source the engine
// reads reliably, else refused before anything is entered (concealedInputUnavailable, its cause in the meta's
// concealedRefusal); the vendor's service reads only
// the fields it names and ignores the mark. sky_linux gets exactly its pinned shape. Everything else is delegated
// untouched: other methods, other fields, text that merely contains a marker, and arbitrary JavaScript, which is never
// scanned.
//
// Failing closed: a reference with an invalid label, a reserved one (a device credential: secret_reserved) or an unknown
// one, a store file that is unsafe or unreadable, secrets turned off or unavailable, or a reference in any other shape
// of an eligible command fails before anything is delivered. If the vendor fails after substitution, the rejection is a fixed, bounded diagnostic instead of the vendor's error, whose
// message, stack or properties may carry the value (SkyComputerUseError keeps the request it sent). The trusted worker
// returns a rejection's message to model code and console output to the model, so this module never logs, and no
// error it raises carries a cause, a vendor payload or anything derived from the value. Labels are not secret.
//
// Launching applications on Linux (#115 M3, docs/doperpowers/specs/2026-10-17-own-sandbox-design.md, Design "Linux
// computer sessions"): this service runs in the confined trusted worker, and sky_linux, its child, launches an
// application by fork/exec, so the application would start inside the worker's sandbox and die there (#115 M0's probe).
// So `{type: "execute", method: "launch_app", args: [{app}]}` with a string `app` and nothing else is answered here: the
// id must be in sky_linux's own inventory (`list_apps`), else it fails with sky_linux's sentence (`launchable
// application "<app>" was not found`); its desktop entry is found as the XDG specification finds a desktop file id
// (desktopEntryFor), and the supervisor launches it outside the sandbox (nodeRepl.launchServices.openApplication,
// src/repl-host/launch-services.mjs). It answers as the vendor's launch_app does (undefined). Any other launch_app shape
// is refused with LINUX_LAUNCH_SHAPE_REFUSED before anything is asked or sent (#228): a launch delegated to the service
// would reach the engine's own launch_app, which starts the application from the confined worker, inside its sandbox.
// Both routes give the application ACCESSIBILITY_ENABLED=1 (#228); the supervisor's is kept because it launches
// outside the sandbox. On macOS every shape goes to the vendor unchanged. With
// cua's own Linux service (#171), whose engine refuses the first request
// that acts after a late drag and drop it has not reported yet, the launch acts too: just before it, the wrapper calls
// the service's `beforeLaunch` (the engine's `preflight`), whose refusal is the launch's answer; the vendor's service has
// no such export and is not asked. The same goes for `kernelReset`, which the trusted worker calls when the REPL host
// ended the kernel (js_reset, a cell's timeout): passed on only to a loaded service that has it (cua's Linux service).
//
// A device session's seed (#712): this wrapper declares that it honours it (`indexSeedHonoured`) only when the service
// it delegates to declares the same, which cua's macOS engine service does; the vendor's and Linux's do not.
//
// Approvals on Linux (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, "The service", Policy and approvals,
// its Linux sentence): sky_linux has no policy of its own, so this wrapper asks through the policy module
// (./engine/policy.mjs createLinuxPolicy) where the vendor would be reached: after its own refusals (a secret reference
// it will not expand fails without asking), before a secret is read, and for launch_app once the id is found in
// sky_linux's inventory. A request the user did not approve reaches nothing. On macOS the service asks for itself (cua's
// engine service and the vendor's alike), so the wrapper asks nothing there.
import {realpathSync, statSync} from 'node:fs';
import {isAbsolute, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseReference} from '../secrets/reference.mjs';
import {browserDiscoveryRequest, createInputAdmission} from './engine/client.mjs';
import {publishedThrough} from './engine/observations.mjs';
import {errorNameOf} from './engine/error-names.mjs';
import {checkGestureRequest, isHeldInput} from './engine/held-input.mjs';
import {APPROVAL_META, createLinuxPolicy, toolSurface} from './engine/policy.mjs';
import {readInterruption} from './engine/interruption.mjs';
import {INDEX_SEED_PROTOCOL} from './engine/index-floors.mjs';
import {
  SecretInputError, NOTHING_ENTERED, isPlainObject, propertyKey, matchesShape, refuseUnusable, unavailable, readFailure, inputFailed, inputFailedUnentered, concealedInputUnavailable,
  interventionKind, userIntervened, secretMayShow, secretUnentered, secretsFromEnv, foregroundNotRestored, leadingForegroundNotRestored,
  foregroundPressedInFront, leadingForegroundPressedInFront,
} from './secret-input.mjs';

export {SecretInputError};

// Each eligible command's input: its keys and the primitive type each must have (`optional` keys may be absent).
const isString = value => typeof value === 'string';
const isPrimitive = value => value === null || ['string', 'number', 'boolean'].includes(typeof value);
// The Linux window a bound app carries (sky_linux's get_window_state/list_windows entry, measured on Ubuntu 24.04:
// app, focused, height, id, modal, title, width, window_type, x, y): any primitive fields, a positive integer id.
const isLinuxWindow = value => isPlainObject(value) && Number.isSafeInteger(value.id) && value.id > 0 && Object.values(value).every(isPrimitive);
const ELIGIBLE_BY_PLATFORM = {
  darwin: {
    paste: {field: 'text', fields: {app: isString, text: isString, format: value => value === 'text'}, optional: ['format'], conceal: true},
    type_text: {field: 'text', fields: {app: isString, text: isString}, optional: [], conceal: true},
    set_value: {field: 'value', fields: {app: isString, element_index: Number.isInteger, value: isString}, optional: [], conceal: true},
  },
  linux: {
    type_text: {field: 'text', fields: {window: isLinuxWindow, text: isString}, optional: []},
  },
};
// Every method name some platform makes eligible: a reference in any of them is matched, and a shape this platform
// does not pin is refused (unsupported_secret_shape) rather than delivered.
const ALL_METHODS = new Set(Object.values(ELIGIBLE_BY_PLATFORM).flatMap(rules => Object.keys(rules)));
const FIELD_OF = {paste: 'text', type_text: 'text', set_value: 'value'};
const REQUEST_KEYS = ['type', 'method', 'args'];

// Error names a SkyComputerUseError may carry that a diagnostic repeats: the pinned vendor's (ServerErrorCode in @oai/sky
// errors.js); the five cua's engine raises that the vendor has no name for (the native engine spec's Interfaces); and
// the names a concealed set_value can stop under in cua's engine: its element's resolution, the element not settable,
// the value not of the element's type, the focus click finding nothing to click, refused in a background web page or
// unconfirmed (#282), the write refused; and typeUnconfirmed, which a concealed type_text that keyed ends with in cua's
// engine when its field is a password field or does not match what was typed (#354; a match is success). All are fixed
// names, never the value. invalidNumber and invalidDate do say the secret does not parse as the element's type, which
// is what the model must know to stop retrying it there. Anything else from the service is withheld.
const ADMITTED_ERROR_NAMES = new Set([
  'senderProcessNotAuthenticated', 'couldNotGetRequestData', 'couldNotGetRequestTypeName', 'couldNotResolveRequestType',
  'unhandledEvent', 'unknownError', 'appNotAllowed', 'runningApplicationNotFound', 'accessibilityError',
  'permissionsNotGranted', 'invalidApp', 'noActiveSession', 'userStoppedSession', 'incompatibleClientVersion',
  'permissionsPending', 'blockedURL', 'userIntervened', 'couldNotGetSenderPID', 'ambiguousApp',
  'couldNotGetBootstrapPort', 'screenLocked', 'jsonRPCError',
  'concealedInputUnavailable', 'inputSourceChanged', 'noScreenshotForCoordinates', 'activationFailed', 'windowMinimized', 'typeUnconfirmed',
  'elementNoLongerValid', 'elementAmbiguousBeforeRefetch', 'elementAmbiguousAfterRefetch', 'valueNotSettable', 'invalidNumber',
  'invalidDate', 'unsupportedValueType', 'cannotClickOffscreenElement', 'backgroundClickRefused', 'clickUnconfirmed', 'actionFailed',
]);

// The substitution a request asks for: null to delegate it untouched, or {method, rule, input, reference, request}.
// The vendor indexes its client with request.method, so eligibility uses the coerced key (see propertyKey).
function substitutionFor(request, eligible) {
  if (request === null || typeof request !== 'object' || Array.isArray(request) || request.type !== 'execute') return null;
  const method = propertyKey(request.method);
  if (method === null || !ALL_METHODS.has(method)) return null;
  if (!Array.isArray(request.args) || request.args[0] === null || typeof request.args[0] !== 'object') return null;
  const field = FIELD_OF[method];
  const input = request.args[0];
  const reference = parseReference(input[field]);
  if (!reference) return null;
  return {method, rule: Object.hasOwn(eligible, method) ? eligible[method] : null, field, input, reference, request};
}

// Exactly the pinned request: a string method, one plain-object argument, only the pinned keys, each of its pinned
// primitive type (paste only in text format).
function checkShape({method, rule, field, input, request}) {
  if (!rule) throw new SecretInputError('unsupported_secret_shape', `a {{secret:…}} reference is not expanded in ${method} on this platform; ${NOTHING_ENTERED}`);
  const keys = Object.keys(rule.fields);
  const pinned = typeof request.method === 'string'
    && request.args.length === 1
    && Object.keys(request).every(key => REQUEST_KEYS.includes(key))
    && matchesShape(input, rule.fields, rule.optional);
  if (!pinned) throw new SecretInputError('unsupported_secret_shape', `a {{secret:…}} reference is expanded only as the whole ${field} of ${method} in its pinned shape (${keys.join(', ')}${method === 'paste' ? '; text format' : ''}); ${NOTHING_ENTERED}`);
}

// A fixed classification of a vendor failure, never its text.
function vendorFailureKind(error) {
  if (error instanceof Error) {
    if (error.name === 'SkyComputerUseError' && ADMITTED_ERROR_NAMES.has(error.errorName)) return error.errorName;
    if (error.name === 'SkyComputerUseTransportError') return 'transport';
    if (/^Computer Use was not approved to use /.test(error.message)) return 'not_approved';
    if (/^Computer Use is (blocked from using|not allowed to use) the app /.test(error.message)) return 'app_blocked';
  }
  return 'failed';
}

// The desktop entry of desktop file id `id` (`org.gnome.gedit.desktop`, `kde-okular.desktop`) in the XDG data
// directories `env` names ($XDG_DATA_HOME or ~/.local/share first, then $XDG_DATA_DIRS or /usr/local/share:/usr/share),
// or null. As the Desktop Entry Specification maps them, a dash in the id may stand for a subdirectory of
// applications/; the first directory that has the entry wins.
export function desktopEntryFor(id, env) {
  if (typeof id !== 'string' || !/^[^/.][^/]*\.desktop$/.test(id)) return null;
  const file = path => { try { return statSync(path).isFile(); } catch { return false; } };
  const dir = path => { try { return statSync(path).isDirectory(); } catch { return false; } };
  const find = (base, rest) => {
    if (file(join(base, rest))) return join(base, rest);
    for (let i = rest.indexOf('-'); i > 0; i = rest.indexOf('-', i + 1)) {
      const sub = join(base, rest.slice(0, i));
      if (dir(sub)) { const found = find(sub, rest.slice(i + 1)); if (found) return found; }
    }
    return null;
  };
  const home = isAbsolute(env.XDG_DATA_HOME ?? '') ? env.XDG_DATA_HOME : join(env.HOME ?? '/', '.local', 'share');
  for (const data of [home, ...(env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(isAbsolute)]) {
    const found = find(join(data, 'applications'), id);
    if (found) return found;
  }
  return null;
}

// What a Linux launch_app in any shape but the one below is answered (#228).
export const LINUX_LAUNCH_SHAPE_REFUSED = 'launch_app on Linux takes exactly one input, {app: <application id>}, and nothing else; nothing was launched';

// Exactly `{type: 'execute', method: 'launch_app', args: [{app: <string>}]}`: the app id, else null.
function launchAppId(request) {
  if (!isPlainObject(request) || request.type !== 'execute' || request.method !== 'launch_app' || !Object.keys(request).every(key => REQUEST_KEYS.includes(key))) return null;
  const input = Array.isArray(request.args) && request.args.length === 1 ? request.args[0] : null;
  return isPlainObject(input) && Object.keys(input).length === 1 && typeof input.app === 'string' ? input.app : null;
}

// `loadVendor` resolves the vendor service module; `secrets` reads a label's value (the file store);
// `secretsUnavailable`, when set, is the launch's reason this connection has no store; `platform` picks the pinned
// shapes (the process's own; the vendor target matches the platform it runs on). On Linux `openApplication` (the
// trusted worker's nodeRepl.launchServices.openApplication) launches a desktop entry outside the sandbox, and `env`
// names the XDG data directories it is found in. On Linux the approvals are asked through `nodeRepl` (the trusted
// worker's: createElicitation, requestMeta).
// On macOS every request's time through handleRpc, success or failure, is set as `cua/serviceMs` through
// `setResponseMeta` (the trusted worker's nodeRepl.setResponseMeta, on either host) read with `now`, and beside it
// `cua/errorName`: the engine's name for the error the request threw (./engine/error-names.mjs), else null. On either
// platform a substituted request clears `cua/approval` through it before its own checks. `cuaEngine`
// says the selected backend's record that nothing was posted is one a failure's diagnostic may rest on
// (engineRecordTrusted: cua's macOS engine, or cua's Linux service on the engine the launch verified); with any other
// backend every failure after substitution may have entered the secret.
export function createSkyService({loadVendor, secrets, secretsUnavailable = null, platform = process.platform, env = process.env, cuaEngine = false,
  nodeRepl = globalThis.nodeRepl, openApplication = target => globalThis.nodeRepl.launchServices.openApplication(target),
  now = () => performance.now(), setResponseMeta = meta => globalThis.nodeRepl?.setResponseMeta?.(meta)}) {
  const eligible = ELIGIBLE_BY_PLATFORM[platform] ?? {};
  // A substitution can wait for a read before the engine service even sees the request. Refuse a
  // conflicting call here, before reading any value or inheriting the last call's approval.
  const admit = platform === 'darwin' && cuaEngine ? createInputAdmission(() => {
    setResponseMeta({...toolSurface(null), [APPROVAL_META]: null, 'cua/beforeInput': true});
  }) : null;
  let vendor = null;
  const vendorService = () => (vendor ??= loadVendor());
  const linuxPolicy = platform === 'linux'
    ? createLinuxPolicy({nodeRepl, listWindows: async () => (await vendorService()).handleRpc({type: 'execute', method: 'list_windows', args: []})})
    : null;
  // Resolves once `request` may reach the vendor: on Linux, approved (or not app-scoped); elsewhere at once.
  const approved = request => linuxPolicy?.approve(request, propertyKey(request?.method));

  async function launchLinuxApp(app, request) {
    const apps = await (await vendorService()).handleRpc({type: 'execute', method: 'list_apps', args: []});
    const entry = Array.isArray(apps) && apps.some(listed => listed?.id === app) ? desktopEntryFor(app, env) : null;
    if (!entry) throw new Error(`launchable application "${app}" was not found`);
    await approved(request);
    // cua's own Linux service only: the engine's preflight, so a late drag and drop the engine has not reported yet is
    // this launch's answer, the launch not made (src/services/engine/linux/service.mjs beforeLaunch)
    const service = await vendorService();
    if (typeof service.beforeLaunch === 'function') await service.beforeLaunch();
    await openApplication({applicationPath: entry});
  }

  // cua/serviceMs (the native engine spec's Design, "Result meta"): everything below the wrapper, the service's policy
  // and approval and the engine together, so a single-call row separates the host's transport from it, on the vendor's
  // engine and on cua's alike. Response meta merges by key per execution, so a multi-call cell keeps its last call's.
  // cua/errorName: the engine's own name for the error the call threw, set before the rejection leaves the service, since
  // the trusted worker passes on a rejection's message alone (on either host) and the cell catches a plain Error. Every
  // call sets it, null when the call succeeded or its error is not an engine error of a known name (the wrapper's own
  // diagnostics among them), so a name never outlives its call. The rejection itself, and every result, is the service's
  // unchanged.
  async function handleRpc(request) {
    if (platform !== 'darwin') return delegate(request);
    const started = now();
    let errorName = null;
    try {
      if (admit && request?.type === 'execute') {
        const method = request.method;
        const discovery = browserDiscoveryRequest(method, request.args);
        if (discovery) return await delegate(discovery);
        return await admit(method, () => delegate(request, publishedThrough()));
      }
      return await delegate(request);
    } catch (error) {
      errorName = errorNameOf(error);
      throw error;
    } finally {
      setResponseMeta({'cua/serviceMs': Math.round((now() - started) * 1000) / 1000, 'cua/errorName': errorName});
    }
  }

  async function delegate(request, admitted) {
    // #721: neither a fallback engine nor Linux can honor a macOS gesture.
    if ((platform !== 'darwin' || !cuaEngine) && request?.type === 'execute') {
      const method = propertyKey(request.method);
      if (isHeldInput(method)) throw new Error('Held input is not available without the native cua macOS engine');
      if (platform === 'darwin') checkGestureRequest(method, request.args);
    }
    const app = platform === 'linux' ? launchAppId(request) : null;
    if (app !== null) return launchLinuxApp(app, request);
    // by the key the service looks the method up by, so an array naming it is launch_app too
    if (platform === 'linux' && request?.type === 'execute' && propertyKey(request.method) === 'launch_app') throw new Error(LINUX_LAUNCH_SHAPE_REFUSED);
    const plan = substitutionFor(request, eligible);
    if (!plan) {
      await approved(request);
      const service = await vendorService();
      return admitted === undefined ? service.handleRpc(request) : service.handleRpc(request, admitted);
    }

    const {method, rule, field, input, reference} = plan;
    // The checks below can refuse before the policy's own reset (the service's on macOS, `approved` on Linux), and
    // response meta merges by key across a cell's calls: cleared here first, so a refused call never carries an earlier
    // call's approval as its own (the whole-branch review's scalpel-3#4).
    setResponseMeta({[APPROVAL_META]: null});
    refuseUnusable(reference);
    checkShape(plan);
    if (secretsUnavailable) throw unavailable(secretsUnavailable);
    const service = await vendorService();
    await approved(request);
    let value;
    try { value = await secrets.read(reference.label); } catch (error) { throw readFailure(error, reference.label); }

    try {
      const substituted = {type: 'execute', method, args: [{...input, [field]: value, ...(rule.conceal ? {concealed: true} : {})}]};
      return await (admitted === undefined ? service.handleRpc(substituted) : service.handleRpc(substituted, admitted));
    } catch (error) {
      // #655: route 4 left another app in front, and #654: the person pressed something while it was in front (cua's
      // macOS engine's value-free records), said before anything else, the restore's first.
      const engineMeta = cuaEngine && error?.name === 'SkyComputerUseError' ? error.meta : null;
      let failure = secretFailure(error, method, reference);
      if (foregroundPressedInFront(engineMeta)) failure = leadingForegroundPressedInFront(failure);
      if (foregroundNotRestored(engineMeta)) failure = leadingForegroundNotRestored(failure);
      throw failure;
    }
  }

  // The withheld failure of a substituted request's `method` with the secret `reference`: a SecretInputError, returned.
  function secretFailure(error, method, reference) {
    const kind = vendorFailureKind(error);
    // cua's engine, the selected backend, recorded that nothing of the input was posted (secretUnentered), whatever the
    // error's name; never read from the vendor's service, which raises the same error class (ruling 1268). On macOS the
    // record rides on the SkyComputerUseError's input meta; on Linux on the meta cua's Linux client puts on the error
    // it raises for the engine's failure (./engine/linux/client.mjs, #604), the only error there that has one.
    const unentered = cuaEngine && (platform === 'linux' || error?.name === 'SkyComputerUseError') && secretUnentered(error?.meta);
    // cua's engine refused the concealed request before entering anything: no keyed route it trusts, and no paste. Its
    // meta names the cause, a fixed word that only picks the sentence.
    if (kind === 'concealedInputUnavailable' && unentered) return concealedInputUnavailable(method, reference.label, error.meta.concealedRefusal);
    // Which warning a failure that may have entered part of the secret carries (secretMayShow): a password field that
    // may now show it (#414), or text not confirmed where it went, which every other such failure gets too.
    const mayShow = (method === 'type_text' && error?.name === 'SkyComputerUseError' ? secretMayShow(error.meta) : null) ?? 'unplaced';
    // Distinguish a live debounce, a user change and an interruption of monitoring itself (#723).
    // #212: cua's engine's account of where it stopped and what may have taken effect, when it gives one; read from cua's
    // engine alone, as its record is, and only described: what was entered is `unentered` (ruling 1268).
    const intervened = kind === 'userIntervened' ? interventionKind(error.message) : null;
    const interruption = intervened && cuaEngine && error?.name === 'SkyComputerUseError' ? readInterruption(error.meta) : null;
    if (intervened) return userIntervened(method, reference.label, intervened, unentered, mayShow, interruption);
    if (unentered) return inputFailedUnentered(method, reference.label, kind);
    return inputFailed(method, reference.label, kind, mayShow);
  }

  // The REPL host's kernel reset (js_reset or a cell's timeout; src/repl-host/trusted-worker.mjs): passed to the
  // service already loaded when it has one of its own (cua's Linux service, which releases a held drag handle). The
  // vendor's services and macOS's have none; nothing is loaded for it.
  async function kernelReset() {
    if (vendor === null) return;
    const service = await Promise.resolve(vendor).catch(() => null);
    if (typeof service?.kernelReset === 'function') await service.kernelReset();
  }
  // Whether this wrapper honours a device session's seed (#712, ./engine/index-floors.mjs): only as its delegate
  // declares it does, so the trusted worker hands it seeded work only when the service it would reach numbers on from
  // the seed. Loading the delegate runs none of its work.
  async function indexSeedHonoured() {
    const service = await vendorService();
    return typeof service?.indexSeedHonoured === 'function' && await service.indexSeedHonoured() === INDEX_SEED_PROTOCOL ? INDEX_SEED_PROTOCOL : null;
  }
  return {handleRpc, kernelReset, indexSeedHonoured};
}

// cua's own engine services, macOS's (./engine/service.mjs, #602) and Linux's (./engine/linux/service.mjs, #604): the
// module CUA_SKY_SERVICE names is one when both resolve to the same file.
const MACOS_ENGINE_SERVICE = fileURLToPath(new URL('./engine/service.mjs', import.meta.url));
const LINUX_ENGINE_SERVICE = fileURLToPath(new URL('./engine/linux/service.mjs', import.meta.url));
const realPath = path => { try { return realpathSync(path); } catch { return null; } };
const isService = (servicePath, service) => {
  if (typeof servicePath !== 'string' || !isAbsolute(servicePath)) return false;
  const named = realPath(servicePath);
  return named !== null && realPath(service) === named;
};
export const isCuaEngineService = servicePath => isService(servicePath, MACOS_ENGINE_SERVICE) || isService(servicePath, LINUX_ENGINE_SERVICE);

// Whether the launch environment `env` selects a backend whose record that nothing was posted the wrapper may rest on:
// cua's macOS engine service, which drives the approved engine bundle; or cua's Linux service driving the installed
// engine, whose verified digest the launch passes (CUA_ENGINE_SHA256, src/runtime/launch.mjs; #604's fix waves 1 to 3).
// The Linux service is the same module whatever engine it spawns, and an override (CUA_LINUX_ENGINE_BIN) only has to run
// and report a version, so its record could claim nothing was posted after it posted: an override, which has no digest,
// keeps every failure on "may have been entered". The file may still be replaced between starts, so the service's
// client carries a record only from a process whose bytes matched the digest at its spawn (./engine/linux/client.mjs).
export function engineRecordTrusted(env) {
  const servicePath = env.CUA_SKY_SERVICE;
  if (isService(servicePath, MACOS_ENGINE_SERVICE)) return true;
  return isService(servicePath, LINUX_ENGINE_SERVICE) && /^[0-9a-f]{64}$/.test(env.CUA_ENGINE_SHA256 ?? '');
}

// The service as the trusted worker runs it, configured by the launch environment; `platform` is the process's unless a
// test names another.
export function skyServiceFromEnv(env = process.env, {platform} = {}) {
  const servicePath = env.CUA_SKY_SERVICE;
  return createSkyService({
    ...(platform === undefined ? {} : {platform}),
    cuaEngine: engineRecordTrusted(env),
    loadVendor: async () => {
      if (!servicePath) throw new Error('cua: the sky service is not configured for this runtime (CUA_SKY_SERVICE) [sky_not_configured]');
      return import(pathToFileURL(servicePath).href);
    },
    ...secretsFromEnv(env),
    env,
  });
}

let service = null;
export function handleRpc(request) {
  service ??= skyServiceFromEnv();
  return service.handleRpc(request);
}
export async function kernelReset() {
  await service?.kernelReset();
}
export function indexSeedHonoured() {
  service ??= skyServiceFromEnv();
  return service.indexSeedHonoured();
}
