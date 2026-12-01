// cua doctor's `engine` row (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md: acceptance 1; "Install,
// signing and permissions"; the Input section's route 4; the Decision Log's "M3 pre-flight" item 1) and the report's
// `engine` object, which `cua doctor --json` carries beside the checks.
//
// Two selections are reported. `selected` is the engine a session here actually drives: repl.host's own selection
// (launch.mjs replHostFor, whose computer-surface rows follow the engine × host table), null when every session is
// refused. `preferred` is the engine the setting names (CUA_NATIVE_ENGINE, else engine.json's `engine`, else the
// default), which onboarding needs beside it: a preferred cua engine that sessions do not use (no approved engine, no
// Node 24, a refused host) is what this row exists to explain.
//
// When cua's engine is preferred, the row reads the approved location through engine.mjs inspectEngine: the bundle and
// its records, the signature as a match and a kind (never the identity), and an engine's `status`, which gives the
// three grants (Input Monitoring the intervention tap's), whether the socket's owner is the approved bundle, the probe
// mode's ability, whether keys reach remote-view panels (`actualPid`, #582), the route-4 overrides the engine read at launch, the apps `routeAdvice` names and the agent cursor's
// device switch (`cursor: on`, or `cursor: off (engine.json)`; #235), the running engine's, else engine.json's, and the
// device mode sessions here run it in (#282: launch.mjs desktopModeFor, as on Linux; an invalid one fails the row). An
// engine already running is read and left alone. Only when sessions do drive cua's engine does inspectEngine launch the approved bundle
// to read it, and stop it after (never a pending or unapproved one). When the vendor's engine is preferred, nothing is
// launched, connected to or signed: the row says so, how to select cua's, and what the approved location holds, from
// its files only. Off macOS, or without the computer surface, no native engine applies.
//
// Status: `fail` where every session is refused or cannot observe (cua's engine preferred and sessions refused, an
// unknown setting, an engine.json the engine refuses to start with, a bundle that is not cua's engine, the engine
// unreadable or unlaunchable, another engine at the socket, Accessibility or Screen Recording not granted); `warn`
// where sessions run with less than the design means (the default's fallback to the vendor engine, Input Monitoring
// missing so intervention detection is off, `_AXUIElementGetActualPid` unavailable so keys never reach a remote-view
// panel, the signature not the configured identity's, route 3 advising an override,
// an engine doctor launched and could not stop, the approved build not this plugin's engine source); `skip` where cua's
// engine is not preferred; else `pass`. The probe's ability is reported, not judged.
// The service's minimum (#117 M5, R4; src/services/engine/client.mjs MIN_ENGINE_VERSION): an approved engine older
// than it is not driven (launch.mjs nativeEngineFor), and the row says so with the remedy, `cua engine approve` for a
// build pending beside it that meets the minimum, else `cua install --engine` then `cua engine approve` (ruling 1118).
// Whichever engine sessions use, the row names the approved build, the build pending beside it ("a new build is
// pending; cua engine approve to use it"; no fallback) and whether the approved build is this plugin's engine source
// (engine-bundle.mjs engineBuild), from files only where nothing would use cua's engine. A source that differs warns
// where cua's engine is preferred (in use, explicitly selected, or the default's), and is stated without a verdict
// where the vendor's is: that row is a skip, and an engine no session uses is not a fault.
//
// On Linux (#171; docs/doperpowers/specs/2026-10-28-own-linux-engine-design.md, "Doctor") the row reports cua's own
// engine, cua-engine in the cua home: the engine sessions here run (the installed one, or what CUA_LINUX_ENGINE_BIN
// names), its version, release and SHA-256 against this cua's pin, or that it is a local build (`cua engine build`), an
// older release or an unknown file; the service that drives it (`cua`, cua's own Linux service, src/services/engine/
// linux); the device mode; and the engine's capability report. For the report doctor starts the engine as a session's
// service does (the version check, `server --desktop <mode>`, `capabilities` first), with the session's display and
// bus, and stops it once it has answered; it starts nothing while cua's engine is not what sessions run, no file it does
// not recognize, and nothing without a display, since the engine starts only on one (the report is then unread, and the
// display row says why). `pass` for the pinned engine with every capability; `warn` for a local build, a recorded
// release behind or ahead of the pin, CUA_LINUX_ENGINE_BIN, an unread report for want of a display, or a capability the
// backend lacks; `fail` for sessions refused while cua's engine is preferred, by the default too (since #171 M6a's F3 no
// other engine stands in: none installed, one older than this cua needs or whose record does not match it), a vendor
// selection, which cua 0.30.0 retired on Linux (M6b: engine_retired, with the selection's sentence and what the home
// holds), an unknown or unexecutable file, an invalid device mode, or an engine whose report fails as a session's start
// would. Every remedy names this cua's own installer by its absolute path, `node <this cua>/bin/cua.mjs install
// --engine` (ruling 1110).
import {realpathSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {homedir} from 'node:os';
import {CuaError} from './errors.mjs';
import {BUNDLE_ID, engineBuild} from './engine-bundle.mjs';
import {ENGINE_GRANTS, engineDirectory, engineRecords, grantSteps, inspectEngine, shortBuild} from './engine.mjs';
import {outdatedRemedy, pendingEngine, pendingMeetsMinimum} from './engine-minimum.mjs';
import {engineFallbackFor, fallbackLine} from './engine-notice.mjs';
import {readEngineSettings} from './engine-sign.mjs';
import {desktopModeFor, nativeEngineSetting} from './launch.mjs';
import {MIN_ENGINE_VERSION as MIN_MACOS_ENGINE_VERSION} from '../services/engine/client.mjs';
import {desktopSessionEnv} from './linux-desktop.mjs';
import {ENGINE_BINARY, ENGINE_RECORD, inspectLinuxEngine, linuxEngineDir, loadEnginePin} from './linux-engine.mjs';
import {realHome} from './layout.mjs';
import {outsideVendorTree} from './vendor-tree.mjs';
import {ownInstaller} from './manifest.mjs';
import {surfacesFrom} from '../mcp/surface.mjs';

const result = (name, status, detail) => ({name, status, detail});
const SETTINGS = '~/.config/cua/engine.json';
const UNREAD = Object.freeze({accessibility: null, screenRecording: null, inputMonitoring: null});
const SEVERITY = ['pass', 'warn', 'fail'];
const worst = statuses => statuses.reduce((a, b) => (SEVERITY.indexOf(b) > SEVERITY.indexOf(a) ? b : a), 'pass');

// `location`, when given, is the approved location already read (doctor's shared read), reused so its codesign runs once.
export const defaultInspectEngine = ({env, mayLaunch, location}) => inspectEngine({dir: engineDirectory(env.HOME || homedir()), env, mayLaunch, location: location?.()});
export const defaultEngineRecords = ({env}) => engineRecords({dir: engineDirectory(env.HOME || homedir())});
// This plugin's engine build (the hash `cua engine build` would give its native/engine source), or null when unreadable.
export const defaultSourceBuild = () => { try { return engineBuild(); } catch { return null; } };
// The build pending beside the approved engine under HOME (engine-minimum.mjs pendingEngine: files only).
export const defaultPendingEngine = ({env}) => pendingEngine({dir: engineDirectory(env.HOME || homedir())});

// The Linux engine placed in the cua home, against this cua's pin (src/runtime/linux-engine.mjs inspectLinuxEngine); a
// pin this checkout cannot parse is reported as none, with why (`pinProblem`). The engine and its record are read where
// the selection reads them (launch.mjs linuxEngineFor): resolved by vendor-tree.mjs outsideVendorTree, so one that leads
// into the vendor's tree, or does not resolve, reads as absent, and nothing under that tree is read.
export function defaultInspectLinuxEngine({home, arch}) {
  const real = realHome(home);
  const resolved = name => outsideVendorTree(join(linuxEngineDir(real), name), real).real ?? null;
  const at = {engine: resolved(ENGINE_BINARY), record: resolved(ENGINE_RECORD)};
  let pin = null, pinProblem = null;
  try { pin = loadEnginePin(); } catch (error) {
    if (!(error instanceof CuaError)) throw error;
    pinProblem = error.message;
  }
  return {...inspectLinuxEngine({home, arch, pin, at}), ...(pinProblem ? {pinProblem} : {})};
}

// The capability report of the Linux engine at `path`, started as cua's service starts it (its client: the version
// check, then `server --desktop <desktop>` with `env`, `capabilities` first) and stopped once it has answered, or after
// `timeoutMs`. Rejects with the client's sentence, as a session's first computer call would.
export async function defaultReadLinuxCapabilities({path, desktop, env, timeoutMs = 10000}) {
  const {createEngineClient} = await import('../services/engine/linux/client.mjs');   // loaded only where it runs
  const client = createEngineClient({path, desktop, env});
  const report = client.capabilities();
  // An engine whose start was still under way at the deadline is stopped when the start ends.
  report.then(() => client.close(), () => client.close());
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`cua-engine did not answer capabilities within ${timeoutMs / 1000} s`)), timeoutMs); });
  try {
    return await Promise.race([report, deadline]);
  } finally {
    clearTimeout(timer);
    client.close();
  }
}

// -> {row, report}; `report` is undefined off macOS and Linux. `session` is repl.host's selection for a session here
// (replHostFor's answer, or {code, message} when refused; undefined when repl.host refused every connection before
// selecting). `engine` carries nativeEngineFor's inputs ({config, installed, defaultEngine, location, pending,
// minimumVersion}), shared with repl.host, and `sourceBuild`, this plugin's engine build (defaultSourceBuild by default;
// `pending` defaults to defaultPendingEngine); `inspect` and
// `records` read the approved location on macOS, `inspectLinux` the engine placed in the cua home `home` on Linux, for a
// machine of `arch`, and `readCapabilities` the Linux engine's capability report (defaultReadLinuxCapabilities'
// contract) (seams for tests, which never launch anything).
export async function engineCheck({env, platform, arch = process.arch, home, session, engine = {}, inspect = defaultInspectEngine, records = defaultEngineRecords, inspectLinux = defaultInspectLinuxEngine,
  readCapabilities = defaultReadLinuxCapabilities}) {
  if (platform !== 'darwin' && platform !== 'linux') return {row: result('engine', 'skip', `cua's native engine is for macOS and Linux; this host is ${platform}`)};
  const linux = platform === 'linux';
  let surfaces;
  try { surfaces = surfacesFrom(env.CUA_SHIM_SURFACES); } catch (error) {
    if (!(error instanceof CuaError)) throw error;
    return {row: result('engine', 'skip', 'CUA_SHIM_SURFACES is not valid (see repl.host), so no session runs here'), report: notApplicable('invalid_surfaces')};
  }
  if (!surfaces.includes('computer'))
    return {row: result('engine', 'skip', 'the computer surface is off here (CUA_SHIM_SURFACES), so no session drives a native engine'), report: notApplicable('computer_surface_off')};
  if (!session) return {row: result('engine', 'skip', 'repl.host refuses every connection here before any engine is selected (see repl.host)'), report: notApplicable('repl_host_refused_all')};

  const config = engine.config ?? (() => readEngineSettings({env}));
  let preferred;
  try { preferred = nativeEngineSetting({env, platform, config, ...(engine.defaultEngine ? {defaultEngine: engine.defaultEngine} : {})}); } catch (error) {
    if (!(error instanceof CuaError)) throw error;
    const refused = {code: error.code, message: error.message};
    return {row: result('engine', 'fail', `${error.message}; every ${linux ? 'Linux' : 'macOS'} computer session is refused (${error.code})${linux ? `: ${SETTING_FIX.engine}` : ''}`),
      report: linux ? {...linuxReport({refused, preferred: null}), reason: error.code} : {...notApplicable(error.code), refused}};
  }
  const refused = session.code ? {code: session.code, message: session.message, ...(session.hint ? {hint: session.hint} : {})} : null;
  const selection = {selected: refused ? null : session.engine?.engine ?? null, reason: refused ? refused.code : session.engine?.reason ?? null, refused,
    preferred: {engine: preferred.engine, reason: preferred.reason}};
  if (linux) return linuxRow(selection, {env, config, session, facts: inspectLinux({home, arch}), readCapabilities});
  const builds = {pending: (engine.pending ?? (() => defaultPendingEngine({env})))(), source: (engine.sourceBuild ?? defaultSourceBuild)(),
    minimum: engine.minimumVersion ?? MIN_MACOS_ENGINE_VERSION};
  if (preferred.engine === 'vendor') return vendorRow(selection, records({env}), builds);
  const facts = await inspect({env, mayLaunch: selection.selected === 'cua', location: engine.location});
  const settings = settingsOf(config);
  if (selection.selected === 'cua') return installedRow(selection, facts, settings, deviceMode({env, config}), builds);
  // The default's fallback says why and what to run in the words a session's first js result uses (ruling 1148).
  const fallback = selection.refused ? null : engineFallbackFor({selection: session.engine, env, engine: {...engine, pending: () => builds.pending, minimumVersion: builds.minimum}});
  return notInUseRow(selection, facts, settings, builds, fallback);
}

// The device mode sessions here run cua's engine in (launch.mjs desktopModeFor; Linux since #171, macOS since #282) ->
// {desktop: {mode, reason} | null, words, verdict: 'fail' | null}; an invalid one fails the row, as every session's launch.
function deviceMode({env, config}) {
  try {
    const desktop = desktopModeFor({env, config});
    return {desktop, words: `device mode ${desktop.mode} (${DESKTOP_WORDS[desktop.reason](desktop.mode)})`, verdict: null};
  } catch (error) {
    if (!(error instanceof CuaError)) throw error;
    return {desktop: null, words: error.message, verdict: 'fail'};
  }
}

const SOURCE_WORDS = {
  explicit: engine => `CUA_NATIVE_ENGINE=${engine}`,
  settings: engine => `"engine": "${engine}" in ${SETTINGS}`,
  default: () => 'the default engine',
};

function notApplicable(reason) {
  return {selected: null, reason, refused: null, preferred: null, bundle: null, exists: null, version: null, build: null, approved: null, approvedBuild: null, approvedAt: null,
    pending: null, signature: null, running: null, launched: null, statusError: null, socket: null, permissions: UNREAD, probe: {canPostHid: null}, actualPid: null, routes: null, routeAdvice: null};
}

// ---- the vendor's engine preferred ----

function vendorRow(selection, records, builds) {
  const why = selection.preferred.reason === 'default' ? 'the default engine is the vendor\'s' : SOURCE_WORDS[selection.preferred.reason]('vendor');
  const serves = selection.refused ? `; sessions here are refused (${selection.refused.code}; see repl.host)` : ', so macOS computer sessions use the vendor\'s Codex Computer Use helper (helper.live)';
  // With approved.json present the pending build is buildWords' alone to name, so it is named once.
  const install = '(cua install --engine, then cua engine approve with the owner at the console)';
  const approved = records.approved && `approved.json approves build ${shortBuild(records.approved.build)}`;
  const holds = approved ? (records.exists ? `${approved} at ${records.bundlePath}` : `${approved}, but no bundle is at ${records.bundlePath}${builds.pending ? '' : ` ${install}`}`)
    : records.pending ? `build ${shortBuild(records.pending.build)} is pending at ${records.pending.bundlePath} (cua engine approve, with the owner at the console, puts it in place)`
    : records.exists ? `a bundle at ${records.bundlePath} is not approved (cua engine approve)`
    : `none is installed on this Mac ${install}`;
  return {
    row: result('engine', 'skip', `cua's engine is not selected: ${why}${serves}. `
      + `CUA_NATIVE_ENGINE=cua, or "engine": "cua" in ${SETTINGS}, selects cua's own, which runs an approved engine: ${holds}`
      + (records.approved ? buildWords(records.approved.build, builds, (_, text) => text).map(words => `; ${words}`).join('') : '')),
    report: {...notApplicable(selection.reason), selected: selection.selected, refused: selection.refused, preferred: selection.preferred, bundle: records.bundlePath, exists: records.exists,
      approved: records.exists ? null : false, approvedBuild: records.approved?.build ?? null, approvedAt: records.approved?.approvedAt ?? null, pending: records.pending},
  };
}

// ---- Linux (#171) ----

// The report's facts on Linux: the selection; `runs`, the engine sessions here run ({path, source: 'installed' |
// 'override'}, null when refused); `installed`, what the cua home holds (inspectLinuxEngine's facts, null when unread);
// `pinned`, this cua's pin for this machine; `service`, what drives the engine (`cua`, cua's own Linux service; null
// when refused); and where cua's engine runs, the device mode and its capability report (`capabilities`, or why it is
// unread, `capabilitiesUnread`).
function linuxReport({selected = null, reason = null, refused = null, preferred = null, facts = null, runs = null, desktop = null}) {
  const service = selected === 'cua' ? 'cua' : null;
  const installed = facts && {path: facts.path, exists: facts.exists, executable: facts.executable, sha256: facts.sha256, version: facts.version, build: facts.build,
    release: facts.release, current: facts.current};
  return {selected, reason, refused, preferred, service, runs, installed, pinned: facts?.pinned ?? null, desktop, capabilities: null, capabilitiesUnread: null};
}

const PIN_NOTE = 'runtime/engine/linux-engine.json comes with the engine\'s first release';
// The remedy every Linux engine sentence names: this cua's own installer by its absolute path, with --engine (#171 M6a,
// ruling 1110; manifest.mjs ownInstaller).
const engineInstall = () => `\`${ownInstaller().command} --engine\``;
// What the cua home holds, judged against this cua's pin: `say(status, text)` records a verdict where it is short of the
// pinned engine.
function linuxHeld(facts, say) {
  const {path, pinned} = facts;
  const install = engineInstall();
  const pinWords = facts.pinProblem ? `this cua's pin cannot be read (${facts.pinProblem})` : `this cua pins none yet (${PIN_NOTE})`;
  if (!facts.exists) return pinned ? `no engine is installed in this cua home (${path}): ${install} installs the pinned cua-engine ${pinned.version} (${pinned.release})`
    : `no engine is installed in this cua home (${path}), and ${pinWords}: cua engine build installs a local build`;
  const words = facts.build === 'pinned' && facts.current ? `the pinned cua-engine ${facts.version} (${facts.release}) at ${path}, SHA-256 ${facts.sha256}`
    : facts.build === 'pinned' ? say('warn', `cua-engine ${facts.version} from ${facts.release} at ${path} (SHA-256 ${facts.sha256}), ${pinned ? `which is not this cua's pinned ${pinned.version}: ${install} replaces it` : `and ${pinWords}`}`)
    : facts.build === 'local' ? say('warn', `a local build of cua-engine ${facts.version} at ${path} (cua engine build), SHA-256 ${facts.sha256}, not the pinned engine (${pinned ? `${pinned.version}; ${install} puts it back` : 'this cua pins none yet'})`)
    : say('fail', `the file at ${path} (SHA-256 ${facts.sha256}) is neither this cua's pinned engine nor a build cua recorded: ${install} replaces it`);
  return facts.executable ? words : `${words}; ${say('fail', `it is not executable, so no session runs it: ${install} places it again`)}`;
}
// What the cua home holds, as facts alone, for a row whose one remedy is another sentence's (a vendor selection's,
// #171 M6b's §2.3): never a command.
function linuxHeldFacts(facts) {
  const {path, pinned} = facts;
  if (!facts.exists) return `no engine is installed in this cua home (${path})`;
  const words = facts.build === 'pinned' && facts.current ? `the pinned cua-engine ${facts.version} (${facts.release}) at ${path}, SHA-256 ${facts.sha256}`
    : facts.build === 'pinned' ? `cua-engine ${facts.version} from ${facts.release} at ${path} (SHA-256 ${facts.sha256})${pinned ? `, which is not this cua's pinned ${pinned.version}` : ''}`
    : facts.build === 'local' ? `a local build of cua-engine ${facts.version} at ${path}, SHA-256 ${facts.sha256}, not the pinned engine`
    : `the file at ${path} (SHA-256 ${facts.sha256}), neither this cua's pinned engine nor a build cua recorded`;
  return facts.executable ? words : `${words}, not executable`;
}

// The correction of a Linux setting no installer can fix: where it is set, what it may name (cua alone there since
// 0.30.0, which retired the vendor's engine).
const SETTING_FIX = {
  engine: 'name cua there, or remove the setting for the default',
  desktop: 'name shared or dedicated there, or remove the setting for shared',
};

const DESKTOP_WORDS = {
  explicit: mode => `CUA_DESKTOP_MODE=${mode}`,
  settings: mode => `"desktop": "${mode}" in ${SETTINGS}`,
  default: () => `the default: CUA_DESKTOP_MODE=dedicated, or "desktop": "dedicated" in ${SETTINGS}, gives the agent the desktop`,
};

async function linuxRow(selection, {env, config, session, facts, readCapabilities}) {
  const verdicts = [];
  const say = (status, text) => { verdicts.push(status); return text; };
  const source = SOURCE_WORDS[selection.preferred.reason];
  const report = linuxReport({...selection, facts});
  const {refused} = selection;
  if (selection.preferred.engine === 'vendor') {
    // The vendor's engine, retired on Linux by cua 0.30.0 (#171 M6b): every computer session is refused at the open
    // (launch.mjs linuxEngineFor), in the selection's own words. A session refused before its engine is asked for is
    // repl.host's to fail. What the home holds is said as facts: the selection's sentence is the row's one remedy.
    const selected = `the vendor's engine is selected (${source('vendor')})`;
    if (refused?.code !== 'engine_retired') return {row: result('engine', 'skip', `${selected}; sessions here are refused (${refused?.code}; see repl.host)`), report};
    return {row: result('engine', 'fail', `${selected}, and every Linux computer session is refused (${refused.code}; see repl.host): ${refused.message}; ${refused.hint}; `
      + `in this home: ${linuxHeldFacts(facts)}`), report};
  }
  // cua's engine preferred, by the default too, runs or is refused at the open (#171 M6a, F3): no other engine stands
  // in for it.
  // The selection's own sentence and remedy (an engine's refusal names the engine's installer; a Node's or a setting's,
  // their own), never the installed engine's facts in its place.
  if (refused)
    return {row: result('engine', 'fail', `cua's engine is preferred (${source('cua')}), but sessions here are refused (${refused.code}): ${refused.message}${refused.hint ? `; ${refused.hint}` : ''}`), report};

  const bin = session.engine.bin;
  const device = deviceMode({env, config});
  const desktop = device.desktop;
  const mode = device.verdict ? say(device.verdict, `${device.words}: ${SETTING_FIX.desktop}`) : device.words;
  // An invalid device mode has failed the row already, and no session starts the engine in it.
  const caps = desktop ? await linuxCapabilities({bin, facts, desktop: desktop.mode, env, readCapabilities}) : {report: null, unread: 'the device mode is invalid', words: ''};
  if (caps.verdict) verdicts.push(caps.verdict);
  // A start that failed as a session's would carries the row's one remedy (#171 M6b, fix wave 2), so what the home holds
  // is then said as facts alone.
  const held = caps.startFailed ? linuxHeldFacts(facts) : linuxHeld(facts, say);
  const runs = bin.source === 'override'
    ? say('warn', `${bin.path}, which CUA_LINUX_ENGINE_BIN names in place of the installed engine (a harness setting), ${SERVICE_WORDS}; installed: ${held}`)
    : `${held}, ${SERVICE_WORDS}`;
  return {row: result('engine', worst(verdicts), `cua's engine is selected (${source('cua')}): sessions here run ${runs}; ${mode}${caps.words}`),
    report: {...report, service: 'cua', runs: {path: bin.path, source: bin.source}, desktop, capabilities: caps.report, capabilitiesUnread: caps.unread}};
}

const SERVICE_WORDS = 'behind service cua (cua\'s own Linux service)';
// An engine that could not open its display says so in its stderr, which the client's sentence carries.
const NO_DISPLAY = /failed to connect to the X server/;
const noDisplay = why => ({verdict: 'warn', words: `; its capability report is unread: no X display is reachable here (${why}; see display), and cua-engine starts only on one`});

// The capability report of the engine sessions here run, read as a session's start reads it, with the desktop session
// the launch hands a session -> {report, unread, verdict?, startFailed?, words}. The engine is started only where a session would
// start it: a file cua placed or recorded, or the one CUA_LINUX_ENGINE_BIN names, on a display.
async function linuxCapabilities({bin, facts, desktop, env, readCapabilities}) {
  if (bin.source !== 'override' && facts.build !== 'pinned' && facts.build !== 'local') {
    const unread = 'doctor does not start a file it does not recognize';
    return {report: null, unread, words: `; its capability report is unread: ${unread}`};
  }
  if (!env.DISPLAY) return {report: null, unread: 'DISPLAY is not set', ...noDisplay('DISPLAY is not set')};
  let report;
  try {
    report = await readCapabilities({path: bin.path, desktop, env: {...desktopSessionEnv(env), ...(env.HOME ? {HOME: env.HOME} : {})}});
  } catch (error) {
    if (NO_DISPLAY.test(error.message)) return {report: null, unread: error.message, ...noDisplay(error.message)};
    // The remedy, in the selection's form (#171 M6b, §2.1), one for the whole row: for an engine CUA_LINUX_ENGINE_BIN
    // names, its unset as the prerequisite, then the one command, since the home may hold no engine to fall back to; an
    // installed one may be placed again, and the session's environment (display, bus, sandbox) is what doctor's other
    // rows describe. The client's own sentence stays as it is (N5): where it already names the installer, the row adds
    // only the prerequisite.
    const named = error.message.includes(ownInstaller().command);
    const remedy = bin.source === 'override' ? (named ? 'unset CUA_LINUX_ENGINE_BIN before running it' : `unset CUA_LINUX_ENGINE_BIN, then run ${engineInstall()}`)
      : `${named ? '' : `if the engine is at fault, run ${engineInstall()} to place the pinned one again; `}the display, accessibility and sandbox rows describe the session's environment`;
    return {report: null, unread: error.message, verdict: 'fail', startFailed: true,
      words: `; its capability report could not be read, and sessions here fail the same way: ${error.message}; ${remedy}`};
  }
  const {CANNOT} = await import('../services/engine/linux/methods.mjs');   // the service's words, loaded only on Linux
  const lacking = Object.keys(CANNOT).filter(key => [undefined, null, false].includes(key.split('.').reduce((at, part) => at?.[part], report)));
  return {report, unread: null, verdict: lacking.length ? 'warn' : null,
    words: `; capabilities, from cua-engine started for this check and stopped: ${flatten(report).join(', ')}`
      + lacking.map(key => `; it reports no ${key} capability, so sessions here cannot ${CANNOT[key]}`).join('')};
}

// A report as `path value` pairs, each field in the order the engine answered it.
const flatten = (value, prefix = '') => (value && typeof value === 'object' && !Array.isArray(value)
  ? Object.entries(value).flatMap(([key, inner]) => flatten(inner, prefix ? `${prefix}.${key}` : key))
  : [`${prefix} ${typeof value === 'string' ? value : JSON.stringify(value)}`]);

// ---- cua's engine preferred ----

// The report's facts from inspectEngine's read.
function factsReport(selection, facts, settings) {
  const status = facts.status;
  const owned = Boolean(status) && ownsSocket(facts);
  const permissions = owned ? {accessibility: status.accessibility === true, screenRecording: status.screenRecording === true, inputMonitoring: status.inputMonitoring === true} : UNREAD;
  return {
    selected: selection.selected, reason: selection.reason, refused: selection.refused, preferred: selection.preferred,
    bundle: facts.bundlePath, exists: facts.exists, version: facts.engineVersion, build: facts.build,
    approved: facts.approved, approvedBuild: facts.approvedBuild, approvedAt: facts.approvedAt, pending: facts.pending,
    signature: facts.signature, running: facts.running, launched: facts.launch, statusError: facts.statusError,
    socket: {path: status?.socket ?? null, ownerIsApproved: status ? ownsSocket(facts) : null},
    permissions, probe: {canPostHid: owned ? status.canPostHid === true : null},
    // #582: whether the engine resolved _AXUIElementGetActualPid (keys reach a remote-view panel's service); null when
    // unread, or for an engine older than the field.
    actualPid: owned && typeof status.actualPid === 'boolean' ? status.actualPid : null,
    routes: status ? status.routes ?? {} : settings.routes, routeAdvice: status ? status.routeAdvice ?? [] : null,
    // The agent cursor's device switch: the running engine's ('on' | 'off'; null for one with no cursor), else engine.json's.
    cursor: status ? (status.cursor === 'on' || status.cursor === 'off' ? status.cursor : null) : settings.cursor === false ? 'off' : 'on',
  };
}

const real = path => { try { return realpathSync(path); } catch { return path; } };
// Whether the engine that answered is the approved bundle: its own report of where it runs from and its build.
const ownsSocket = facts => facts.approved === true && real(facts.status.bundlePath) === real(facts.bundlePath) && facts.status.build === facts.build;

// cua's engine preferred, and sessions do not drive it: refused, or kept on the vendor's engine by the default's
// fallback (no approved engine, or no Node 24 for cua's own host). Nothing is launched (inspectEngine's mayLaunch). A
// fallback for want of a usable approved engine (`fallback`, engine-notice.mjs) opens the row with the session's line
// (ruling 1148), its reason and remedy, then the bundle's state.
function notInUseRow(selection, facts, settings, builds, fallback) {
  const source = SOURCE_WORDS[selection.preferred.reason]('cua');
  const code = selection.refused?.code ?? selection.reason;
  const notInstalled = code === 'engine_not_installed';
  const outdated = code === 'engine_outdated';
  const consequence = selection.refused ? `so every macOS computer session is refused (${code})` : `so macOS computer sessions keep the vendor host and engine (${code})`;
  const cause = notInstalled ? 'no approved engine is installed'
    : outdated ? `the approved engine is version ${facts.engineVersion}, older than ${builds.minimum}, the oldest this cua drives`
    : code === 'own_host_node_unavailable' || code === 'repl_host_node' ? `cua's own host finds no Node 24 or later (see repl.host)` : `repl.host refuses it (see repl.host)`;
  const parts = [facts.approved === true
    ? `the approved cua Engine.app at ${facts.bundlePath} (version ${facts.engineVersion}, build ${shortBuild(facts.build)}) is installed, and doctor does not launch it while no session would use it`
    : installState(facts, builds)];
  // Below the minimum the remedy speaks for the pending build and the source (the fallback's line says it first);
  // otherwise the builds are named as in use.
  if (outdated && !fallback) parts.push(outdatedRemedy(builds.pending, builds.minimum));
  else if (!outdated && facts.approved === true) parts.push(...buildWords(facts.build, builds, (_, text) => text));
  if (settings.problem) parts.push(settings.problem);
  const status = selection.refused || settings.problem ? 'fail' : 'warn';
  // Where the bundle's state advises removing a stale pending slot (removesStaleSlot), the fallback's generic remedy
  // (install, then approve) would leave the slot for approve to take first, so the row gives the reason alone and the
  // state's advice is its one instruction.
  if (fallback) {
    const opening = facts.approved !== true && removesStaleSlot(facts, builds) ? `macOS computer sessions keep the vendor engine: ${fallback.why}`
      : fallbackLine('macOS computer sessions keep', fallback);
    return {row: result('engine', status, `${opening} (${code}). cua's engine is preferred (${source}): ${parts.join('; ')}`), report: factsReport(selection, facts, settings)};
  }
  return {row: result('engine', status, `cua's engine is preferred (${source}), but ${cause}, ${consequence}: ${parts.join('; ')}`),
    report: factsReport(selection, facts, settings)};
}

// Why the bundle at the approved location is not the approved engine, and what to run. A build pending beside it is
// what approve takes first, unless it is older than the minimum, when approving it would not be used (the whole-branch
// review's scalpel-3#5): install builds this plugin's engine pending in its place, unless the bundle at the approved path
// already is this plugin's engine source signed by the configured identity, which install leaves as it is, pending build
// and all (engine.mjs buildEngine: the same build signed as asked); one unsigned, unreadably signed or signed otherwise
// install rebuilds pending, and approve would refuse it, so then nothing is advised removed. The pending build is
// `builds.pending` (engine-minimum.mjs pendingEngine, the slot authoritative): the one answer the session's notice and
// this row's opening line read too (ruling 1148); only a build in the pending slot (`facts.pending`) is advised removed.
// The pending build installState names: `builds.pending`, or the slot's own read when pendingEngine names no bundle.
const pendingOf = (facts, found) => (found?.bundlePath ? found : facts.pending ?? null);

// Whether installState advises removing the pending slot: its build is below the minimum and is the slot's, and the
// bundle at the approved path already is this plugin's engine source signed by the configured identity, which install
// leaves as it is.
function removesStaleSlot(facts, {pending: found, source, minimum}) {
  const pending = pendingOf(facts, found);
  return Boolean(pending) && pending === found && !pendingMeetsMinimum(pending, minimum) && facts.pending?.bundlePath === pending.bundlePath
    && facts.exists && Boolean(source) && facts.build === source && facts.signature?.identityMatches === true;
}

function installState(facts, builds) {
  const {pending: found, minimum} = builds;
  const at = facts.bundlePath;
  // The slot's own read stands in when pendingEngine names no bundle; a build whose version is not read is still the one
  // to approve.
  const pending = pendingOf(facts, found);
  if (pending) {
    const state = `${facts.exists ? `the bundle at ${at} is not approved` : `no bundle at ${at}`}, and build ${shortBuild(pending.build)} is pending beside it (${pending.bundlePath})`;
    if (pending !== found || pendingMeetsMinimum(pending, minimum)) return `${state}: cua engine approve, with the owner at the console, puts it in place and approves it`;
    const stale = `${state}, but its version ${pending.engineVersion} is older than ${minimum}, the oldest this cua drives, so approving it would not be used`;
    if (!removesStaleSlot(facts, builds)) return `${stale}: cua install --engine builds this plugin's engine pending in its place, then approve it with cua engine approve (the owner at the console)`;
    const slot = dirname(pending.bundlePath);
    return `${stale}, and the bundle at ${at} already is this plugin's engine source, which cua install --engine leaves as it is: `
      + `remove ${slot} and ${join(dirname(slot), 'pending.json')}, then cua engine approve (the owner at the console) approves that bundle`;
  }
  if (!facts.exists) return `no bundle at ${at}: build it with cua install --engine, then approve it with cua engine approve (the owner at the console)`;
  if (facts.approved === null) return `the signature of the bundle at ${at} could not be read (${facts.signature?.reason ?? 'unknown'}), so it is not taken as approved; codesign may be waiting behind a prompt at the console`;
  if (facts.approvedBuild && facts.approvedBuild !== facts.build) return `the bundle at ${at} is build ${shortBuild(facts.build)}, but approved.json approves build ${shortBuild(facts.approvedBuild)}: run cua engine approve with the owner at the console`;
  if (facts.approvedBuild) return `the bundle at ${at} is not signed as approved.json records: rebuild it with cua engine build, then cua engine approve`;
  return `the bundle at ${at} (build ${shortBuild(facts.build)}) is not approved: run cua engine approve with the owner at the console`;
}

function installedRow(selection, facts, settings, device, builds) {
  const report = {...factsReport(selection, facts, settings), desktop: device.desktop};
  const verdicts = [];
  const say = (status, text) => { verdicts.push(status); return text; };
  const parts = [`the approved cua Engine.app at ${facts.bundlePath} (version ${facts.engineVersion}, build ${shortBuild(facts.build)})`];
  parts.push(...buildWords(facts.build, builds, say));
  parts.push(signatureWords(facts.signature, say));
  if (facts.bundleId !== BUNDLE_ID) parts.push(say('fail', `but it is not cua's engine (bundle id ${facts.bundleId ?? 'unreadable'}), so doctor does not launch it`));
  else parts.push(processWords(facts, report, say));
  if (report.socket.ownerIsApproved) {
    parts.push(...grantWords(facts.status, facts.bundlePath, say));
    parts.push(facts.status.canPostHid === true ? 'the probe mode can post HID events (cua-engine --probe keystroke)' : 'the probe mode cannot post HID events, so the harnesses\' keystroke cells refuse');
    if (report.actualPid === true) parts.push('keys reach remote-view panels such as Open and Save (_AXUIElementGetActualPid)');
    if (report.actualPid === false)
      parts.push(say('warn', '_AXUIElementGetActualPid is unavailable on this macOS, so keys for a remote-view panel (an Open or Save panel) go to its app, which never passes them on: pressKey and typeText there do nothing'));
  }
  parts.push(...routeWords(report, settings, facts.status, say));
  parts.push(...cursorWords(report, settings, facts.status));
  parts.push(device.verdict ? say(device.verdict, device.words) : device.words);
  return {row: result('engine', worst(verdicts),`cua's engine is selected (${SOURCE_WORDS[selection.preferred.reason]('cua')}): ${parts.join('; ')}`), report};
}

// The approved build `approvedBuild` against what else there is (#117 M5, R4 and ruling 1118): the build pending beside
// it (`builds.pending`, engine-minimum.mjs pendingEngine's), which sessions do not use until it is approved, and this
// plugin's engine source (`builds.source`, null when unread, which is not judged). `say` records a verdict: a source
// that differs warns, as the caller's row judges it (notInUseRow's row is a warning or worse already; vendorRow passes
// one that records nothing).
function buildWords(approvedBuild, {pending, source, minimum}, say) {
  const words = [];
  if (pending && pendingMeetsMinimum(pending, minimum))
    words.push(`a new build is pending; cua engine approve to use it (pending build ${shortBuild(pending.build)}, version ${pending.engineVersion}, built ${pending.builtAt ?? 'at an unknown time'})`);
  else if (pending?.bundlePath) {
    // Install replaces it only when the approved build is not this plugin's source already; where it is, install is a
    // no-op that keeps the pending build (engine.mjs buildEngine), and there is nothing to approve (scalpel-3#6).
    const stale = `build ${shortBuild(pending.build)} is pending beside it, but its version ${pending.engineVersion} is older than ${minimum}, the oldest this cua drives, so approving it would not be used`;
    words.push(source && approvedBuild === source
      ? `${stale}; the approved build already is this plugin's engine source, so nothing needs approving (cua install --engine leaves this pending build as it is)`
      : `${stale}: cua install --engine builds this plugin's engine pending in its place`);
  }
  else if (pending)
    words.push(`pending.json names build ${shortBuild(pending.build)}, which no bundle here holds: cua install --engine builds this plugin's engine pending`);
  const approvable = pending && pendingMeetsMinimum(pending, minimum) && pending.build === source;
  if (source && approvedBuild !== source)
    words.push(say('warn', `the approved build is not this plugin's engine source (build ${shortBuild(source)})${approvable ? ', which is the one pending'
      : ': cua install --engine builds it pending approval, then cua engine approve with the owner at the console puts it in use'}`));
  return words;
}

// The agent cursor's device switch, as `cua engine status` says it too; a file the running engine has not read is noted.
function cursorWords(report, settings, status) {
  if (report.cursor === null) return ['cursor: none (this engine has no agent cursor)'];
  const words = [report.cursor === 'off' ? 'cursor: off (engine.json)' : 'cursor: on'];
  const filed = settings.cursor === false ? 'off' : settings.cursor === true || settings.cursor === undefined ? 'on' : null;
  if (status && filed && filed !== report.cursor)
    words.push(`${SETTINGS} now turns it ${filed}, which the running engine has not read: cua engine stop applies it at the next launch`);
  return words;
}

function signatureWords(signature, say) {
  if (signature?.kind === 'adhoc') return say('warn', 'signed ad hoc, so its grants do not survive a rebuild: set signingIdentity in ' + SETTINGS + ', then cua engine build and cua engine approve');
  if (signature?.identityMatches === true) return 'signed by the configured identity';
  if (signature?.identityMatches === false) return say('warn', 'signed, but not by the configured signing identity: cua engine build re-signs it with that identity, then cua engine approve');
  return say('warn', `signed, but no signing identity is configured to compare it with (signingIdentity in ${SETTINGS}, or CUA_SIGNING_IDENTITY; a rebuild needs one)`);
}

// Who answered at the socket: the engine already running, the one doctor launched, or none.
function processWords(facts, report, say) {
  const {status, launch} = facts;
  if (facts.statusError) return say('fail', `the engine at its socket answered status with an error: ${facts.statusError}`);
  if (launch?.error && !launch.pid) return say('fail', `no engine was running, and launching this bundle to read its grants failed: ${launch.error}; sessions launch it the same way`);
  if (launch?.mismatch)
    return say('fail', `no engine was running, so doctor launched this bundle to read its grants, but the engine that answered (pid ${launch.pid}) runs ${launch.mismatch.bundlePath}, build ${shortBuild(launch.mismatch.build)}, not this bundle: doctor left it alone, and sessions refuse it on its build`);
  if (status && report.socket.ownerIsApproved === false)
    return say('fail', `the engine answering at ${status.socket} (pid ${status.pid}) is not this bundle: it runs ${status.bundlePath}, build ${shortBuild(status.build)}; sessions refuse it on its build: stop it with cua engine stop`);
  if (facts.running) return `the engine answering at ${status.socket} (pid ${status.pid}) is this bundle, already running: read and left alone`;
  if (launch?.stopped) return `no engine was running, so doctor launched this bundle (open -n -g -a, pid ${launch.pid}) to read its grants and stopped it`;
  if (launch?.replaced) return say('warn', `no engine was running, so doctor launched this bundle (pid ${launch.pid}) to read its grants; by the stop another engine answered at the socket, and doctor left it alone (${launch.detail})`);
  if (launch?.leftRunning) return `no engine was running, so doctor launched this bundle (pid ${launch.pid}) to read its grants; a session connected before doctor could stop it, so it was left running for that session (${launch.detail})`;
  if (launch?.error) return say('warn', `no engine was running, so doctor launched this bundle (pid ${launch.pid}) to read its grants, and could not stop it: ${launch.error}`);
  return say('fail', 'no engine is running and doctor did not launch one, so its grants are unread');
}

const GRANT_LABEL = {accessibility: 'Accessibility', screenRecording: 'Screen Recording', inputMonitoring: 'Input Monitoring'};
const GRANT_EFFECT = {
  accessibility: ['fail', 'so every observation fails permissionsPending'],
  screenRecording: ['fail', 'so every observation fails permissionsPending (a text observation captures too)'],
  inputMonitoring: ['warn', 'so the engine runs with intervention detection off'],
};
function grantWords(status, bundle, say) {
  return ENGINE_GRANTS.map(grant => {
    if (status[grant.key] === true) return `${GRANT_LABEL[grant.key]} granted${grant.key === 'inputMonitoring' ? ' (the intervention tap\'s)' : ''}`;
    const [verdict, effect] = GRANT_EFFECT[grant.key];
    return say(verdict, `${GRANT_LABEL[grant.key]} not granted, ${effect}: ${grantSteps(grant, bundle)}`);
  });
}

// The route-4 overrides (the running engine's, read at its launch; else engine.json's, read at the next) and the apps
// route 3's guard has failed three actions in a row for.
function routeWords(report, settings, status, say) {
  const words = [];
  if (settings.problem) words.push(say('fail', settings.problem));
  const apps = Object.keys(report.routes ?? {}).sort();
  words.push(apps.length ? `route 4 (the foreground assist) for ${apps.join(', ')}, by the owner's override${status ? '' : ` in ${SETTINGS}, read at the engine's next launch`}` : 'no route-4 override');
  if (status && settings.routes) {
    const filed = Object.keys(settings.routes).sort();
    if (filed.join('\n') !== apps.join('\n'))
      words.push(`${SETTINGS} now lists ${filed.length ? filed.join(', ') : 'no override'}, which the running engine has not read: cua engine stop applies it at the next launch`);
  }
  if (report.routeAdvice?.length)
    words.push(say('warn', `route 3 could not prepare ${report.routeAdvice.join(', ')} for a background click three actions in a row: if the owner accepts a moment in front for it, add "routes": {"<bundle id>": 4} to ${SETTINGS}`));
  return words;
}

// engine.json's keys the engine reads at launch (native/engine/Sources/Engine/Config.swift), checked as it checks them:
// a value it refuses stops it at start. -> {routes: {...} | null, cursor: boolean | undefined, problem: string | null}.
function settingsOf(config) {
  let settings;
  try { settings = config(); } catch { return {routes: null, problem: null}; } // unreadable: nativeEngineFor refused already
  if (!settings || typeof settings !== 'object') return {routes: null, problem: null};
  const problems = [];
  if (settings.peerPolicy !== undefined && settings.peerPolicy !== 'uid') problems.push(`peerPolicy in ${SETTINGS} must be "uid" (or absent)`);
  if (settings.cursor !== undefined && typeof settings.cursor !== 'boolean') problems.push(`cursor in ${SETTINGS} must be true or false (or absent)`);
  let routes = {};
  if (settings.routes !== undefined) {
    const table = settings.routes;
    const valid = table && typeof table === 'object' && !Array.isArray(table) && Object.entries(table).every(([id, route]) => id && route === 4);
    if (valid) routes = {...table};
    else { routes = null; problems.push(`routes in ${SETTINGS} must map bundle ids to 4, the foreground route (or be absent)`); }
  }
  return {routes, cursor: typeof settings.cursor === 'boolean' ? settings.cursor : undefined,
    problem: problems.length ? `${problems.join(', and ')}, so the engine refuses to start (exit 78)` : null};
}
