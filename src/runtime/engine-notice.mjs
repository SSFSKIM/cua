// Why a macOS computer session keeps the vendor engine while cua's is the default, and what to run, in one line (design
// ruling 1148). "No approved cua engine" is the normal first-run state on every Mac between the install that builds cua's
// engine pending and the owner's first `cua engine approve`, so it is said plainly, the same words everywhere: on the
// first js result of each connection (src/mcp/server.mjs, `cua/engineNotice`), in `cua doctor`'s repl.host and engine
// rows, and in the refusal of a connection that finds no vendor runtime either (src/mcp/connection.mjs).
//
// The reason, for a selection that kept the vendor engine for want of an approved one (nativeEngineFor's
// `engine_not_installed`): a build pending beside the approved location that the service would drive (built, awaiting
// approve), else the last build's recorded failure (engine-build-failure.mjs), else a pending build older than the
// minimum (approving it would not be used, so the remedy builds a newer one first, as outdatedRemedy words it), else not
// built. For an approved engine older than the service's minimum (`engine_outdated`) its version, with outdatedRemedy's
// remedy. No other selection has a notice (an explicit selection gets its engine or a refusal; a missing Node 24 is
// repl.host's own warning).
import {approveCandidate, engineDirectory, readApprovedLocation, shortBuild} from './engine.mjs';
import {engineBuild} from './engine-bundle.mjs';
import {outdatedRemedy, pendingMeetsMinimum} from './engine-minimum.mjs';
import {readBuildFailure} from './engine-build-failure.mjs';
import {configuredIdentity, signatureReport} from './engine-sign.mjs';
import {MIN_ENGINE_VERSION as MIN_MACOS_ENGINE_VERSION, versionParts} from '../services/engine/client.mjs';

// A notice crosses to remote clients (src/mcp/connection.mjs withEngineFallback, src/mcp/http.mjs), and a bundle's
// version and build are its Info.plist's own text (bundleIdentity takes any non-empty string): only a build id (hex, as
// engine-bundle.mjs engineBuild gives it) and the parsed major.minor.patch of a version this cua reads are quoted, never
// its build metadata or prerelease text (ruling 1374); anything else is said in fixed words.
const BUILD_ID = /^[0-9a-f]{12,64}$/;
const buildWords = build => (BUILD_ID.test(String(build)) ? `build ${shortBuild(build)}` : 'a build of unreadable id');
export const versionWords = version => (versionParts(version) ? `version ${versionParts(version).join('.')}` : 'a version this cua cannot read');
// outdatedRemedy's words, a pending build's id and version quoted as above (its version is read: it meets the minimum).
export const remedyFor = (pending, minimum) => (pendingMeetsMinimum(pending, minimum)
  ? `a newer build (${BUILD_ID.test(String(pending.build)) ? shortBuild(pending.build) : 'of unreadable id'}, ${versionWords(pending.engineVersion)}) is pending beside it: approve it with \`cua engine approve\` with the owner at the console`
  : outdatedRemedy(pending, minimum));

const BUILD_THEN_APPROVE = 'run `cua install --engine`, then `cua engine approve` with the owner at the console';
// The stale slot in place (removesStaleSlot): install leaves the bundle in place as it is, and approve would take the
// stale pending build first, so the slot goes, then approve. Path-free: a notice crosses to remote clients.
const REMOVE_SLOT_THEN_APPROVE = 'remove the stale pending build (pending/ and pending.json in cua\'s engine directory), then run `cua engine approve` with the owner at the '
  + 'console, which approves the engine already in place (`cua install --engine` leaves it as it is)';

// The pending build a doctor row names: `found` (engine.mjs approveCandidate's, what approve would take), or the slot's
// own read (`facts.pending`) when that names no bundle.
export const pendingOf = (facts, found) => (found?.bundlePath ? found : facts.pending ?? null);

// Whether the remedy for no approved engine is to remove the pending slot, then approve: the slot's build is below the
// minimum, and the bundle at the approved path already is this plugin's engine source signed by the configured identity,
// which `cua install --engine` leaves as it is (engine.mjs buildEngine), so approve would take the stale build first.
// `facts` {exists, build, signature: {identityMatches}, pending: the slot's build}, as inspectEngine reports the approved
// location; `builds` {pending, source, minimum}.
export function removesStaleSlot(facts, {pending: found, source, minimum}) {
  const pending = pendingOf(facts, found);
  return Boolean(pending) && pending === found && !pendingMeetsMinimum(pending, minimum) && facts.pending?.bundlePath === pending.bundlePath
    && facts.exists && Boolean(source) && facts.build === source && facts.signature?.identityMatches === true;
}

// removesStaleSlot read from the engine directory under `env.HOME`: the approved location once (`engine.location`, as
// doctor shares it, else readApprovedLocation, one codesign), and this plugin's engine build (`engine.sourceBuild`, else
// engine-bundle.mjs engineBuild).
export function staleSlotIn({env, engine = {}, pending, minimum}) {
  const {onDisk, pending: slot} = (engine.location ?? (() => readApprovedLocation({dir: engineDirectory(env.HOME)})))();
  let source;
  try { source = (engine.sourceBuild ?? engineBuild)(); } catch { source = null; }
  return removesStaleSlot({exists: onDisk.exists, build: onDisk.build ?? null, signature: signatureReport(onDisk.signature, configuredIdentity({env})), pending: slot},
    {pending, source, minimum});
}

// -> {why, remedy} | null. `pending` (engine.mjs approveCandidate's: what `cua engine approve` would take) and `buildFailure` (readBuildFailure's) are
// read for engine_not_installed; an outdated selection carries its own.
export function engineFallback({selection, pending = null, buildFailure = null, minimum = MIN_MACOS_ENGINE_VERSION, staleSlot}) {
  if (selection?.engine !== 'vendor') return null;
  if (selection.reason === 'engine_not_installed') return missingEngine({pending, buildFailure, minimum, staleSlot});
  if (selection.reason === 'engine_outdated')
    return {why: `the approved cua engine is ${versionWords(selection.outdated.engineVersion)}, older than ${selection.minimum}, the oldest this cua drives`,
      remedy: remedyFor(selection.pending, selection.minimum)};
  return null;
}

// Why there is no approved cua engine, and what to run -> {why, remedy}: the default's fallback and an explicit
// selection's refusal (launch.mjs nativeEngineFor) say it alike. A build pending at or above the minimum speaks first
// (approving it is what works). Otherwise the newer of the last failure and a build pending below the minimum, by
// failedAt against the pending build's builtAt; a pending build with no recorded build time yields to the failure,
// whose time is always recorded. `staleSlot` (asked whenever a build below the minimum is pending, whatever the reason
// names) says whether the bundle in place makes the remedy removing the slot (removesStaleSlot), never install then
// approve.
export function missingEngine({pending = null, buildFailure = null, minimum = MIN_MACOS_ENGINE_VERSION, staleSlot = () => false}) {
  if (pendingMeetsMinimum(pending, minimum))
    return {why: `no approved cua engine (${buildWords(pending.build)} built, awaiting approve)`, remedy: 'to use it, run `cua engine approve` with the owner at the console'};
  // A build pending below the minimum: approving it would leave the session on the vendor engine (ruling 1118's rule,
  // as outdatedRemedy words it for an approved engine).
  // The remedy follows what approve would promote: with the stale slot in place it removes the slot, whichever of the
  // failure and the stale build the reason names.
  const removeSlot = Boolean(pending?.bundlePath) && staleSlot();
  if (pending?.bundlePath && (!buildFailure || newer(pending.builtAt, buildFailure.failedAt)))
    return {why: `no approved cua engine (${buildWords(pending.build)} pending is ${versionWords(pending.engineVersion)}, older than ${minimum}, the oldest this cua drives)`,
      remedy: `to use cua's engine, ${removeSlot ? REMOVE_SLOT_THEN_APPROVE : remedyFor(pending, minimum)}`};
  if (buildFailure) return {why: `no approved cua engine (build failed: ${buildFailure.cause})`, remedy: removeSlot ? `to use cua's engine, ${REMOVE_SLOT_THEN_APPROVE}` : `fix that, then ${BUILD_THEN_APPROVE}`};
  return {why: 'no approved cua engine (not built)', remedy: `to use cua's engine, ${BUILD_THEN_APPROVE}`};
}
const newer = (at, than) => Boolean(at) && Boolean(than) && Date.parse(at) > Date.parse(than);

// engineFallback with its inputs read: `engine` carries nativeEngineFor's seams (`pending`, `minimumVersion`,
// `staleSlot`) and `buildFailure`; without them, the files of the engine directory under `env.HOME` (staleSlotIn for
// `staleSlot`, read only when asked). Nothing is read for a selection with no notice.
export function engineFallbackFor({selection, env, engine = {}}) {
  if (selection?.engine !== 'vendor' || selection.reason !== 'engine_not_installed') return engineFallback({selection});
  const dir = () => engineDirectory(env.HOME);
  const pending = (engine.pending ?? (() => approveCandidate({dir: dir()})))();
  const buildFailure = (engine.buildFailure ?? (() => readBuildFailure({dir: dir()})))();
  const minimum = engine.minimumVersion ?? MIN_MACOS_ENGINE_VERSION;
  const staleSlot = engine.staleSlot ?? (() => staleSlotIn({env, engine, pending, minimum}));
  return engineFallback({selection, pending, buildFailure, minimum, staleSlot});
}

// `subject` with its verb ('this session keeps', 'macOS computer sessions keep').
export const fallbackLine = (subject, {why, remedy}) => `${subject} the vendor engine: ${why}; ${remedy}`;
// The line a connection's first js result carries, text and `cua/engineNotice` alike.
export const sessionNotice = fallback => fallbackLine('cua: this session keeps', fallback);
