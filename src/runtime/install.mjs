// Pinned runtime installation and activation.
//
// install: acquire the pinned archive (a local file or the official URL), verify its length and SHA-256 before
// anything reads it as an archive, extract it in a staging directory owned by this operation, keep only the pinned
// components, verify the tree (layout, vendor manifest, IPC version, vendor code signatures), record it, move it into
// runtimes/<release> with one rename and only then rewrite the pointer. Any failure before the pointer write leaves
// the previous pointer and every existing release untouched, and the staging directory is always removed.
//
// An existing release tree is never repaired, replaced or deleted: a running connection may still execute from it.
// (The one removal inside a tree is the explicit `cua install --prune-leftovers` of the Codex CLI component its pin no
// longer lists, done apart from this module and only while no session runs: src/runtime/codex-leftovers.mjs.)
// A verified release makes install a no-op; a damaged one is an error with offline recovery guidance; a target path
// that is not positively a release this tool installed (a file, symlink, empty directory, or a directory without a
// valid install record) is refused and left exactly as it is. Vendor
// bytes are never modified: extraction uses `ditto`, which keeps modes, symlinks, extended attributes and quarantine,
// and components move by rename on the same volume.
//
// The vendor's runtime is macOS's alone: on Linux cua installs its own runtime (src/runtime/linux-install.mjs), and since
// cua 0.30.0 (#171 M6b) nothing here fetches or unpacks the vendor's deb. A release an older cua placed there is reported
// and left in place (src/runtime/retired-tree.mjs).
//
// The archive's Chrome plugin (OpenAI's host for the ChatGPT extension) is not installed: #79 removed that route. A
// release installed before keeps the chrome-plugin directory it was given; nothing reads or launches it.
//
// The Linux steps below keep their reads and writes out of the vendor's tree an older cua placed (#171 M6b, the
// pre-flight's §3.4): each refuses a staging/ that is a link before it touches it (vendor-tree.mjs
// stagingOutsideVendorTree), and the helper's installed file is read only once it is shown to lie outside the tree.
//
// installSandboxHelper is `cua install`'s Linux sandbox helper step (#115 M3; src/sandbox/linux.mjs): the pinned asset
// for the machine's architecture, fetched from its pinned URL (Node's fetch) or taken from a local file, checked against
// the pin's length and SHA-256 in staging before anything else reads it, then placed at
// $CUA_HOME/sandbox/<upstreamTag>/codex-linux-sandbox (0755, in a 0755 directory) with one rename. The pin's hash is
// the trust root; the release's provenance attestation is checked when the pin is written, not here. A helper already
// placed with the pinned bytes makes the step a no-op (but for its mode, set back to 0755 if it was changed, since a
// launch refuses a helper it cannot execute); one whose bytes differ is never replaced in place (running
// children may be executing it, and a tampered file is a finding), so the step refuses with the remedy.
//
// installLinuxEngine is `cua install`'s Linux engine step (#171; src/runtime/linux-engine.mjs): the pinned cua-engine
// for the machine's architecture, checked against the pin's SHA-256 in staging, then placed at
// $CUA_HOME/engine/linux/cua-engine with one rename. Unlike the helper, an engine of another version or a local build
// there is replaced: a running engine keeps the file it started from.
//
// installMacosEngine is `cua install`'s macOS engine step (#117 M4; src/runtime/engine.mjs): cua's engine, when it is
// selected or asked for, built and signed into the pending slot beside the approved engine, which keeps serving
// untouched until `cua engine approve` promotes the pending build (ruling 1118).
//
// The signature checker and fetch are injectable for tests through this module API only; the CLI always uses the
// production codesign check and the global fetch.
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, statSync, lstatSync, renameSync, writeFileSync, copyFileSync, createReadStream, createWriteStream} from 'node:fs';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {CuaError, fail} from './errors.mjs';
import {homeLayout, readPointer, writePointer, realHome} from './layout.mjs';
import {findPin, loadPins, locateRuntime, pointerObstruction, readInstalledRecord, assertHostSupports, recoveryHint, isRealDirectory, RECORD_FILE} from './manifest.mjs';
import {moduleRecoveryHint, verifyModuleTree} from './module-tree.mjs';
import {verifyCodeSignatures, verifyRuntimeTree} from './checks.mjs';
import {helperAsset, helperDir, helperPath, loadHelperPin, sha256Of} from '../sandbox/linux.mjs';
import {ENGINE_BINARY, assertEnginePathsOutsideVendorTree, engineAsset, inspectLinuxEngine, linuxEnginePath, loadEnginePin, placeLinuxEngine, readEngineRecord, refuseUnpinned, writeEngineRecord} from './linux-engine.mjs';
import {approveCandidate, buildEngine, engineDirectory, enginePaths, installedEngine} from './engine.mjs';
import {signWaitMs} from './engine-sign.mjs';
import {buildFailureCause} from './engine-build-failure.mjs';
import {pendingMeetsMinimum} from './engine-minimum.mjs';
import {MIN_ENGINE_VERSION as MIN_MACOS_ENGINE_VERSION, versionParts} from '../services/engine/client.mjs';
import {nativeEngineSetting, replHostFor} from './launch.mjs';
import {hostSettingsFrom} from '../mcp/surface.mjs';
import {outsideVendorTree, stagingOutsideVendorTree} from './vendor-tree.mjs';

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options}, (error, stdout, stderr) =>
      error ? reject(Object.assign(error, {stderr})) : resolve(stdout));
  });
}

export async function installRuntime({home, manifest, archivePath, fetch = globalThis.fetch, verifySignatures = verifyCodeSignatures, host, onProgress}) {
  assertHostSupports(manifest, host);
  const real = realHome(home, {create: true});
  const layout = homeLayout(real);
  mkdirSync(layout.runtimes, {recursive: true, mode: 0o700});
  mkdirSync(layout.staging, {recursive: true, mode: 0o700});
  const target = join(layout.runtimes, manifest.release);
  const acquisition = {manifest, archivePath, fetch, onProgress, staging: layout.staging};

  // Idempotent path: a release this tool installed that still verifies is kept byte-for-byte and (re)activated.
  const existing = existingRelease(target, manifest);
  if (existing) {
    try {
      await verifyRuntimeTree(target, manifest, {verifySignatures});
    } catch (error) {
      if (!(error instanceof CuaError)) throw error;
      fail('installed_release_invalid', `installed release ${manifest.release} no longer verifies (${error.message}); it is not repaired in place`, {hint: recoveryHint(target), cause: error});
    }
    activate(real, manifest.release);
    return {release: manifest.release, root: target, record: existing, changed: false};
  }
  assertTargetFree(target);

  return withStage(acquisition, async (stage, {extracted, source}) => {
    const tree = join(stage, 'release');
    mkdirSync(tree, {mode: 0o755});
    for (const [name, from] of Object.entries(manifest.components)) {
      const component = join(extracted, from);
      let stat;
      try { stat = lstatSync(component); } catch { stat = null; }
      if (!stat?.isDirectory() && !stat?.isFile()) fail('layout_invalid', `archive for ${manifest.release} has no component ${from}`);
      renameSync(component, join(tree, name));
    }
    await verifyRuntimeTree(tree, manifest, {verifySignatures});
    rmSync(extracted, {recursive: true, force: true});
    const fresh = {schema: 1, release: manifest.release, archive: {sha256: manifest.archive.sha256, length: manifest.archive.length}, source, installedAt: new Date().toISOString()};
    writeFileSync(join(tree, RECORD_FILE), JSON.stringify(fresh, null, 2) + '\n', {mode: 0o644});

    moveIntoPlace(tree, target);
    activate(real, manifest.release);
    return {release: manifest.release, root: target, record: fresh, changed: true};
  });
}

// Acquires and verifies the pinned archive in a staging directory owned by this operation, extracts it there, runs
// `use` with the extracted tree, and always removes the staging directory.
async function withStage({manifest, archivePath, fetch, onProgress, staging}, use) {
  const stage = mkdtempSync(join(staging, `${manifest.release}-`));
  try {
    const archive = join(stage, 'archive.zip');
    const source = archivePath ? 'archive' : 'download';
    if (archivePath) await snapshotArchive(archivePath, archive, manifest.archive);
    else await download(manifest.archive, archive, fetch, onProgress);
    await verifyArchive(archive, manifest.archive);

    const extracted = join(stage, 'extract');
    try {
      await run('/usr/bin/ditto', ['-x', '-k', archive, extracted]);
    } catch (error) {
      fail('extract_failed', `could not extract ${manifest.release}: ${(error.stderr || error.message).trim().split('\n').at(-1)}`);
    }
    rmSync(archive, {force: true});
    return await use(stage, {extracted, source});
  } finally {
    rmSync(stage, {recursive: true, force: true});
  }
}

// Select an installed release: it must have a checked-in pin, an install record matching that pin, and still verify.
// On Linux (#171 M6a; the pre-flight's §4.3) the one release is this cua's own runtime, whose name the record derives:
// its module tree is verified again in full and the pointer names it. The pointer selects nothing there (resolution
// never reads it), so this only records it. Any other name, a vendor release's too, is unknown_release (M6b: no vendor
// pin is read here); and the pointer is read and written only where install would (pointerObstruction: a link, a
// directory or a FIFO there is named to be moved aside, never followed or opened).
export async function useRuntime({home, release, pins, verifySignatures = verifyCodeSignatures, host = {platform: process.platform, arch: process.arch}}) {
  if (host.platform === 'linux') return useOwnLinuxRuntime({home, release, host});
  pins ??= loadPins();
  const pin = findPin(pins, release);
  assertHostSupports(pin, host);
  const real = realHome(home);
  const root = join(homeLayout(real).runtimes, pin.release);
  if (!isRealDirectory(root)) fail('release_not_installed', `release ${pin.release} is not installed in ${real}`, {hint: 'run `cua install` for it first'});
  readInstalledRecord(root, pin);
  await verifyRuntimeTree(root, pin, {verifySignatures});
  activate(real, pin.release);
  return {release: pin.release, root};
}

function useOwnLinuxRuntime({home, release, host}) {
  const runtime = locateRuntime({home, release, host});
  try { verifyModuleTree(runtime.root, runtime.record); } catch (error) {
    if (!(error instanceof CuaError)) throw error;
    fail(error.code, error.message, {hint: moduleRecoveryHint(runtime.root, runtime.release), cause: error});
  }
  const blocked = pointerObstruction({home: runtime.home, release: runtime.release});
  if (blocked) fail(blocked.code, blocked.message, {hint: blocked.hint});
  activate(runtime.home, runtime.release);
  return {release: runtime.release, root: runtime.root};
}

// The install record of a release tree this tool installed, or null when nothing is at the target. Ownership needs
// a real directory (not a symlink) holding a record valid for this pin; anything else present is not ours.
function existingRelease(target, manifest) {
  if (!isRealDirectory(target)) return null;
  try { return readInstalledRecord(target, manifest); } catch (error) { if (error instanceof CuaError) return null; throw error; }
}

function occupied(target) {
  return fail('target_occupied', `${target} exists and was not installed by cua; it is left untouched`, {hint: 'move it aside yourself, then run install again'});
}

export function assertTargetFree(target) {
  try { lstatSync(target); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  occupied(target);
}

// Rewrites the pointer only when it does not already name the release, so a repeated install changes nothing.
function activate(home, release) {
  let current = null;
  try { current = readPointer(home); } catch (error) { if (!(error instanceof CuaError)) throw error; }
  if (current === release) return;
  try {
    writePointer(home, release);
  } catch (error) {
    fail('activation_failed', `release ${release} is installed but could not be made active: ${error.message}`, {cause: error});
  }
}

// The target is claimed with an exclusive mkdir, so nothing that appeared there since the earlier check can be
// overwritten (a plain rename would silently replace an empty directory). The rename then replaces only our own
// empty claim. On failure the claim is removed only if it is still empty.
export function moveIntoPlace(tree, target) {
  try {
    mkdirSync(target);
  } catch (error) {
    if (error.code === 'EEXIST') occupied(target);
    throw error;
  }
  try {
    renameSync(tree, target);
  } catch (error) {
    try { rmdirSync(target); } catch {}
    fail('activation_failed', `could not place the verified release at ${target}: ${error.code ?? error.message}`, {cause: error});
  }
}

// A local archive is cloned into staging first (APFS clone; extended attributes and quarantine kept), so the bytes
// that are hashed are exactly the bytes that are extracted.
async function snapshotArchive(path, dest, {length}) {
  let stat;
  try { stat = statSync(path); } catch (error) { fail('archive_missing', `archive ${path} is not readable: ${error.code ?? error.message}`); }
  if (!stat.isFile()) fail('archive_missing', `archive ${path} is not a file`);
  if (stat.size !== length) fail('archive_length_mismatch', `archive ${path} is ${stat.size} bytes; the pin expects ${length}`, {hint: 'pass the pinned ChatGPT archive, or omit --archive to download it'});
  try {
    await run('/bin/cp', ['-c', path, dest]);
  } catch {
    await run('/bin/cp', [path, dest]);
  }
}

// `length` is the pinned length; an asset pinned by its hash alone (cua's Linux engine) gives `maxLength` instead, a
// bound on what is accepted before the hash is checked. `redirect` is fetch's policy: the ModuleTree's tarballs pass
// 'error', so their canonical URL is the one that serves them; every other asset follows redirects, as before.
export async function download({url, length, maxLength, redirect = 'follow'}, dest, fetchImpl, onProgress) {
  let response;
  try {
    response = await fetchImpl(url, {redirect});
  } catch (error) {
    fail('download_failed', `could not fetch ${url}: ${error.cause?.code ?? error.message}`, {cause: error});
  }
  if (!response.ok || !response.body) fail('download_failed', `${url} answered HTTP ${response.status}`);
  const declared = Number(response.headers.get('content-length'));
  if (declared && length !== undefined && declared !== length) fail('archive_length_mismatch', `${url} declares ${declared} bytes; the pin expects ${length}`);
  const limit = length ?? maxLength;
  const bound = length === undefined ? `the ${maxLength}-byte bound` : `the pinned ${length} bytes`;
  if (declared && declared > limit) fail('archive_length_mismatch', `${url} declares ${declared} bytes, more than ${bound}`);
  let received = 0;
  let file = null;
  try {
    // The body first: a body that cannot be read fails before a file is opened, which nothing would then listen to.
    const body = Readable.fromWeb(response.body);
    file = createWriteStream(dest, {mode: 0o600});
    await pipeline(body, async function* (chunks) {
      for await (const chunk of chunks) {
        received += chunk.length;
        if (received > limit) fail('archive_length_mismatch', `${url} sent more than ${bound}`);
        if (length !== undefined) onProgress?.(received, length);
        yield chunk;
      }
    }, file);
  } catch (error) {
    // The pipeline rejects as soon as a stage fails, possibly before the file has finished opening; its creation would
    // then land in a staging directory the caller is already removing (ENOTEMPTY in place of this error, #441). The
    // failure returns once the file is closed.
    if (file) {
      file.destroy();
      if (!file.closed) await new Promise(resolve => file.once('close', resolve));
    }
    if (error instanceof CuaError) throw error;
    fail('download_failed', `download of ${url} failed after ${received} bytes: ${error.message}`, {cause: error});
  }
}

// `length` may be absent for an asset pinned by its hash alone. An npm tarball (the ModuleTree, src/runtime/module-
// tree.mjs) is pinned by its lock's `integrity`, a SHA-512 in base64 (`sha512-…`), in place of a SHA-256.
export async function verifyArchive(path, {length, sha256, integrity}) {
  const size = statSync(path).size;
  if (length !== undefined && size !== length) fail('archive_length_mismatch', `archive is ${size} bytes; the pin expects ${length}`);
  const hash = createHash(integrity ? 'sha512' : 'sha256');
  await pipeline(createReadStream(path), hash);
  if (integrity) {
    const actual = `sha512-${hash.digest('base64')}`;
    if (actual !== integrity) fail('archive_hash_mismatch', `archive SHA-512 is ${actual}; the pin expects ${integrity}`);
    return;
  }
  const actual = hash.digest('hex');
  if (actual !== sha256) fail('archive_hash_mismatch', `archive SHA-256 is ${actual}; the pin expects ${sha256}`);
}

// `cua install`'s Linux sandbox helper step (the header) -> {path, sha256, changed}. `path` is a local copy of the
// pinned asset to take instead of downloading it.
export async function installSandboxHelper({home, pin = loadHelperPin(), path, fetch = globalThis.fetch, host = {platform: process.platform, arch: process.arch}, onProgress}) {
  if (host.platform !== 'linux') fail('unsupported_platform', `cua's sandbox helper is a Linux binary; this host is ${host.platform}-${host.arch}`);
  const asset = helperAsset(pin, host.arch);
  const real = realHome(home, {create: true});
  const target = helperPath(real, pin);
  // What is placed is read only where it lies outside the vendor's tree, by the path the guard resolved.
  const resolved = outsideVendorTree(target, real);
  if (resolved.lead) fail('target_occupied', `${target} leads to ${resolved.lead}, under the vendor's tree, and cua does not install its sandbox helper through it`,
    {hint: `move ${resolved.links[0] ?? target} aside first`});
  const placedAt = resolved.real ?? target;
  let placed = null;
  try { placed = readFileSync(placedAt); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (placed) {
    if (sha256Of(placed) === asset.sha256) {
      // The pinned bytes without their mode would fail at spawn (src/sandbox/linux.mjs verifyHelper refuses them): restored.
      if ((statSync(placedAt).mode & 0o777) === 0o755) return {path: target, sha256: asset.sha256, changed: false};
      chmodSync(placedAt, 0o755);
      return {path: target, sha256: asset.sha256, changed: true};
    }
    fail('sandbox_helper_invalid', `the sandbox helper at ${target} is not the pinned ${pin.upstreamTag} helper for linux-${host.arch}; it is not replaced in place`,
      {hint: `stop any \`cua serve\` using it, remove ${helperDir(real, pin)}, then run \`cua install\` again`});
  }
  const staging = stagingOutsideVendorTree(real);
  mkdirSync(staging, {recursive: true, mode: 0o700});
  const stage = mkdtempSync(join(staging, 'sandbox-helper-'));
  try {
    const staged = join(stage, 'codex-linux-sandbox');
    if (path) {
      let stat;
      try { stat = statSync(path); } catch (error) { fail('archive_missing', `sandbox helper ${path} is not readable: ${error.code ?? error.message}`); }
      if (!stat.isFile()) fail('archive_missing', `sandbox helper ${path} is not a file`);
      copyFileSync(path, staged);
    } else {
      await download(asset, staged, fetch, onProgress);
    }
    await verifyArchive(staged, asset);
    chmodSync(staged, 0o755);
    mkdirSync(helperDir(real, pin), {recursive: true, mode: 0o755});
    renameSync(staged, target);
    return {path: target, sha256: asset.sha256, changed: true};
  } finally {
    rmSync(stage, {recursive: true, force: true});
  }
}

// The engine asset's bound before its hash is checked: the release's engine is about 1.4 MB.
const ENGINE_MAX_BYTES = 64 * 1024 * 1024;

// `cua install`'s Linux engine step (#171; src/runtime/linux-engine.mjs): the pinned asset for the machine's
// architecture, fetched from its pinned URL into staging and checked against the pin's SHA-256 before anything else
// reads it, then placed at $CUA_HOME/engine/linux/cua-engine with one rename, replacing an engine of another version or
// a local build (a running engine keeps its file) -> {path, version, release, sha256, changed}. The pin's hash is the
// trust root; the assets' provenance attestations are checked when the pin is written, not here. The pinned engine
// already placed makes the step a no-op, but for its mode and its record, put back if they were changed. No pin (before
// the engine's first release) is refused, engine_not_pinned.
export async function installLinuxEngine({home, pin = loadEnginePin(), fetch = globalThis.fetch, host = {platform: process.platform, arch: process.arch}}) {
  if (host.platform !== 'linux') fail('unsupported_platform', `cua's Linux engine is a Linux binary; this host is ${host.platform}-${host.arch}`);
  if (!pin) refuseUnpinned();
  const asset = engineAsset(pin, host.arch);
  const real = realHome(home, {create: true});
  const record = {build: 'pinned', version: pin.version, release: pin.release, sha256: asset.sha256, source: asset.url};
  const answer = changed => ({path: linuxEnginePath(real), version: pin.version, release: pin.release, sha256: asset.sha256, changed});
  assertEnginePathsOutsideVendorTree(real);
  const placed = inspectLinuxEngine({home: real, arch: host.arch, pin});
  if (placed.current && lstatSync(placed.path).isFile()) {
    const recorded = readEngineRecord(real);
    const recordKept = recorded && Object.entries(record).every(([key, value]) => recorded[key] === value);
    const modeKept = (statSync(placed.path).mode & 0o777) === 0o755;
    if (recordKept && modeKept) return answer(false);
    if (!modeKept) chmodSync(placed.path, 0o755);
    if (!recordKept) writeEngineRecord(real, {...record, installedAt: new Date().toISOString()});
    return answer(true);
  }
  const staging = stagingOutsideVendorTree(real);
  mkdirSync(staging, {recursive: true, mode: 0o700});
  const stage = mkdtempSync(join(staging, 'linux-engine-'));
  try {
    const staged = join(stage, ENGINE_BINARY);
    await download({url: asset.url, maxLength: ENGINE_MAX_BYTES}, staged, fetch);
    await verifyArchive(staged, asset);
    placeLinuxEngine({home: real, staged, record});
    return answer(true);
  } finally {
    rmSync(stage, {recursive: true, force: true});
  }
}

// `cua install`'s macOS engine step (#117 M4; the native engine's spec, "Install, signing and permissions"): cua's engine
// built and signed beside its one approved location under HOME (buildEngine, as `cua engine build` does; no CUA_HOME
// moves it) when the setting names it (CUA_NATIVE_ENGINE, else engine.json's `engine`, else the default: the preference,
// not the effective selection, since a missing approved engine is what install is for) or when `explicit` (--engine)
// asks, whatever the setting says. The build goes beside the approved engine, which keeps serving (design ruling
// 1118), and is left pending: approving it, which puts it in place, is `cua engine approve`'s, with the owner at the
// console (its grant requests and its capture may raise prompts), never install's, so an ordinary or CI install
// raises no permission or capture prompt. A failure to build (or to read the setting) fails the step only when
// `explicit`; otherwise it is reported (status `warn`) and the rest of the install stands. `sign` 'adhoc' signs ad hoc
// (CI only); `signWait` is --sign-wait, else CUA_SIGN_WAIT_MS, as engine build reads it. `selection` reaches the
// setting's read (`config`, `defaultEngine`); `build`, `installed` (the approved engine, read from the files and the
// signature only) and `engine` (the engine module's own deps) are test seams.
// A warning (design ruling 1148) carries the failure's short `cause` (engine-build-failure.mjs, as `cua doctor` and a
// session's first js result give it); `serves`, what a macOS computer session gets until a build is approved, as its own
// selection decides it (launch.mjs replHostFor, with the approved engine and the own host's Node as they are now):
// {engine: 'cua', build} (an approved build still serves), {engine: 'vendor', reason} (the default's fallback, or an
// explicit vendor host), or {refused: code, message} (the refusal a session would get, in its own words: an explicit
// selection of cua's engine with none usable or no Node 24 for its host, or a host setting serve refuses, checked as
// serve checks it, surface.mjs hostSettingsFrom); and `pending`, a
// build from an earlier build still pending beside it that meets the minimum ({build, engineVersion}, which `cua engine
// approve` takes now), else null; and `stalePending`, only when there is one, a build below the minimum in the pending slot,
// which approve would take first and refuses ({build, version, minimum, slot, record}, the slot and pending.json to remove), as
// on a pass that leaves the bundle in place. `home` (the cua home, where the own host's Node is found), `resolveOwnNode` and
// `pending` are seams for tests, as `build` and `installed` are.
// -> {skipped: 'not_selected'} | {status: 'warn', code, message, hint?, cause, serves, pending} | {status: 'pass',
// ...buildEngine's answer, approved: whether this build is the approved engine}.
export async function installMacosEngine({explicit = false, sign, signWait, env = process.env, selection = {}, build = buildEngine, installed = installedEngine,
  engine = {}, log = () => {}, home, resolveOwnNode, pending = dir => approveCandidate({dir})} = {}) {
  const serves = (dir, failure = null) => {
    try {
      hostSettingsFrom(env);
      const session = replHostFor({platform: 'darwin', surfaces: ['computer'], ambient: env, home, ...(resolveOwnNode ? {resolveOwnNode} : {}),
        engine: {...selection, installed: () => installed({dir, runSync: engine.runSync}), pending: () => pending(dir), buildFailure: () => failure}});
      return session.engine?.engine === 'cua' ? {engine: 'cua', build: session.engine.app.build} : {engine: 'vendor', reason: session.reason};
    } catch (error) {
      if (!(error instanceof CuaError)) throw error;
      return {refused: error.code, message: error.message};
    }
  };
  const approvable = dir => {
    const found = pending(dir);
    return pendingMeetsMinimum(found, MIN_MACOS_ENGINE_VERSION) ? {build: found.build, engineVersion: found.engineVersion} : null;
  };
  // A build below the minimum in the pending slot, which `cua engine approve` would take first and refuses (design ruling
  // 1376): {build, version (major.minor.patch, or 'unreadable'), minimum, slot, record}, the slot and pending.json to
  // remove before approving; else null.
  const stale = dir => {
    const found = pending(dir);
    const paths = enginePaths(dir);
    return found?.bundlePath === paths.pendingBundle && !pendingMeetsMinimum(found, MIN_MACOS_ENGINE_VERSION)
      ? {build: found.build, version: versionParts(found.engineVersion)?.join('.') ?? 'unreadable', minimum: MIN_MACOS_ENGINE_VERSION, slot: paths.pendingDir, record: paths.pending} : null;
  };
  const staleIn = dir => { const found = stale(dir); return found ? {stalePending: found} : {}; };
  // A failed build (`dir`, the engine directory it built in) says its cause and what serves; a setting that cannot be
  // read, which refuses sessions as it refuses the build, says only itself.
  const reported = (error, dir) => ({status: 'warn', code: error.code, message: error.message, ...(error.hint ? {hint: error.hint} : {}),
    ...(dir ? {cause: buildFailureCause(error), serves: serves(dir, {code: error.code, cause: buildFailureCause(error), failedAt: new Date().toISOString()}), pending: approvable(dir), ...staleIn(dir)} : {})});
  if (!explicit) {
    let setting;
    try { setting = nativeEngineSetting({env, ...selection}); } catch (error) { return reported(classified(error, 'invalid_setting')); }
    if (setting.engine !== 'cua') return {skipped: 'not_selected'};
  }
  const dir = engine.dir ?? engineDirectory(env.HOME || homedir());
  let built;
  try {
    const timeoutMs = signWaitMs({flag: signWait, env});
    built = await build({...engine, env, dir, ...(sign === 'adhoc' ? {identity: 'adhoc'} : {}), signOptions: {timeoutMs}, log});
  } catch (error) {
    const failed = classified(error, 'engine_install_failed');
    if (explicit) throw failed;
    return reported(failed, dir);
  }
  return {status: 'pass', ...built, approved: !built.pending && installed({dir, runSync: engine.runSync})?.build === built.build, ...(built.pending ? {} : staleIn(dir))};
}

// A step's failure as a CuaError: a raw one (a filesystem error, a bug) under `code`, its own code kept in the message.
const classified = (error, code) => (error instanceof CuaError ? error : new CuaError(code, `${error.code ?? 'error'}: ${error.message}`, {cause: error}));
