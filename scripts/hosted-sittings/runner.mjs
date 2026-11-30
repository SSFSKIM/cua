// The hosted runner's attestation (#117 M5, T10b′; the M4/M5 pre-flight §9 "Three attested runs per side, same
// machine"): on a GitHub-hosted runner "the same machine" is one job's virtual machine and "the approved engine" is the
// run's own ad hoc build, so the facts that named the mini's hardware and the owner's approved runtime are, here, the
// image, the run and its attempt, the VM (one attempt's jobs are several VMs: the sittings of one dispatch share the
// run id and attempt), the run's install and its engine build. The VM is the setup's own id beside the machine's
// platform UUID and boot time, which the harness reads again on its controller (on loopback, the same machine).
//
// The runner's setup (scripts/hosted-sittings.mjs setup) writes this record on the device, the runner itself reached as
// `hosted-macos` over loopback, once the run's install is approved: RUNNER_RECORD_IN_HOME under the account's home. The
// harnesses' preflight reads it on the device (scripts/native-baseline/remote.mjs preflightScript `runner`), and
// hostedRunOf decides meta.hosted from the device's record and the controller's environment together, refusing
// whenever they disagree, so a run is never marked hosted by one side alone.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

export const RUNNER_RECORD_IN_HOME = '.local/share/cua-hosted/runner.json';
export const runnerRecordPath = (home = homedir()) => join(home, RUNNER_RECORD_IN_HOME);
// The device's record as the preflight reads it: null when there is none (a Mac that is not a hosted runner), the
// parsed record, or {error} when one is there but unreadable (which hostedRunOf refuses, never reads as "not hosted").
export function readRunnerRecord(home = homedir()) {
  let text;
  try { text = readFileSync(runnerRecordPath(home), 'utf8'); } catch (error) { return error.code === 'ENOENT' ? null : {error: `unreadable (${error.code ?? error.message})`}; }
  try { return JSON.parse(text); } catch { return {error: 'not JSON'}; }
}

// Whether this process runs on a GitHub-hosted macOS runner, the only place the hosted kit may change anything.
export const isGithubHosted = (env = process.env, platform = process.platform) => env.RUNNER_ENVIRONMENT === 'github-hosted' && platform === 'darwin';
export function assertGithubHosted(env = process.env, platform = process.platform, what = 'the hosted kit') {
  if (env.RUNNER_ENVIRONMENT !== 'github-hosted') throw new Error(`${what}: refused: it runs only on a GitHub-hosted runner (RUNNER_ENVIRONMENT=github-hosted), never on a Mac of the owner's`);
  if (platform !== 'darwin') throw new Error(`${what}: refused: it runs only on a GitHub-hosted macOS runner`);
}

// This machine as the VM it is: its platform UUID (IOPlatformExpertDevice) and its boot time. -> {platformUuid,
// bootedAt} | null when either cannot be read.
export function vmIdentity({exec = (cmd, args) => execFileSync(cmd, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000})} = {}) {
  try {
    const platformUuid = /"IOPlatformUUID" = "([0-9A-Fa-f-]{36})"/.exec(exec('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']))?.[1];
    const sec = /sec = (\d+)/.exec(exec('/usr/sbin/sysctl', ['-n', 'kern.boottime']))?.[1];
    return platformUuid && sec ? {platformUuid, bootedAt: new Date(Number(sec) * 1000).toISOString()} : null;
  } catch { return null; }
}

const text = value => typeof value === 'string' && value.length > 0;
const digits = value => typeof value === 'string' && /^\d+$/.test(value);
const absolute = value => typeof value === 'string' && /^\/[^\0\n]*$/.test(value);
// What keeps `record` from being a hosted runner's record. -> [field: problem].
export function runnerProblems(record) {
  const r = record && typeof record === 'object' ? record : {};
  return [
    r.kind === 'github-hosted' ? null : 'kind: not github-hosted',
    text(r.image?.name) ? null : 'image.name: missing',
    text(r.image?.version) ? null : 'image.version: missing',
    digits(r.run?.id) ? null : 'run.id: not a run id',
    digits(r.run?.attempt) ? null : 'run.attempt: not an attempt number',
    text(r.vm?.id) ? null : 'vm.id: missing',
    text(r.vm?.platformUuid) ? null : 'vm.platformUuid: missing',
    text(r.vm?.bootedAt) ? null : 'vm.bootedAt: missing',
    absolute(r.install?.home) ? null : 'install.home: not an absolute path',
    text(r.install?.release) ? null : 'install.release: missing',
    absolute(r.engine?.bundle) ? null : 'engine.bundle: not an absolute path',
    text(r.engine?.build) ? null : 'engine.build: missing',
    text(r.engine?.engineVersion) ? null : 'engine.engineVersion: missing',
  ].filter(Boolean);
}

// The record of this job, from its own environment, its VM ({id, platformUuid, bootedAt}: the setup's own id and
// vmIdentity's reading) and the run's install (CUA_HOME, its runtime release) and approved engine (the bundle, its build
// and version), and the venue setup chose (./venue.mjs venueRecord, ruling 1169): the frames the scenes are launched at
// on this runner, which the device's scenes read from here (venueFramesOf) and every lane keeps as meta.venue.
// -> record; throws on a field it cannot fill.
export function runnerRecord(env, {install, engine, vm, venue = null, now = Date.now}) {
  if (env.RUNNER_ENVIRONMENT !== 'github-hosted') throw new Error('a hosted-runner record is written only on a GitHub-hosted runner (RUNNER_ENVIRONMENT=github-hosted)');
  const record = {kind: 'github-hosted', image: {name: env.ImageOS ?? null, version: env.ImageVersion ?? null}, run: {id: env.GITHUB_RUN_ID ?? null, attempt: env.GITHUB_RUN_ATTEMPT ?? null},
    vm: {id: vm?.id ?? null, platformUuid: vm?.platformUuid ?? null, bootedAt: vm?.bootedAt ?? null},
    install: {home: install?.home ?? null, release: install?.release ?? null},
    engine: {bundle: engine?.bundle ?? null, build: engine?.build ?? null, engineVersion: engine?.engineVersion ?? null}, writtenAt: new Date(now()).toISOString(),
    ...(venue ? {venue} : {})};
  const problems = runnerProblems(record);
  if (problems.length) throw new Error(`the hosted-runner record cannot be written: ${problems.join('; ')}`);
  return record;
}

// The run a record names: what makes two runs one machine (one job's VM, one image).
export const runnerKey = r => `${r.image.name} ${r.image.version}, run ${r.run.id} attempt ${r.run.attempt}, VM ${r.vm.id}`;
// The attestation line a summary prints and compares (null off a hosted runner).
export const runnerText = r => (r ? `GitHub-hosted ${runnerKey(r)}; the run's install ${r.install.release} at ${r.install.home}; its engine build ${String(r.engine.build).slice(0, 12)} (cua ${r.engine.engineVersion})` : null);

// The venue a device's record names, every venue read's one way in, only when all hold: the device's own environment is
// a GitHub-hosted macOS runner's (isGithubHosted, checked at the point of use: loopback.sh hands the device's ssh
// sessions RUNNER_ENVIRONMENT, the mini's sshd never does); the record attests one (runnerProblems: none, the record
// setup writes there); and it was written on this machine in this boot (#560): `vm()`, this machine's identity
// (vmIdentity), is the record's platform UUID and boot time. Anything else (a hand-made record, an attested one read off
// a runner, one copied, restored or left over from another VM or boot, a machine whose identity cannot be read) leaves
// every scene and the TextEdit document as the mini's. -> the venue, or null.
export const boundVenue = (record, at) => bindRecord(record, at).record?.venue ?? null;
// The binding itself: `record` when all three hold, else null and why not. -> {record, why}.
export function bindRecord(record, {env = process.env, platform = process.platform, vm = vmIdentity} = {}) {
  const unbound = why => ({record: null, why});
  if (!isGithubHosted(env, platform)) return unbound('not on a GitHub-hosted macOS runner');
  const problems = runnerProblems(record);
  if (problems.length) return unbound(`not a hosted runner's record (${problems[0]}${problems.length > 1 ? `, and ${problems.length - 1} more` : ''})`);
  const here = vm();
  if (!here) return unbound('this machine\'s identity (its platform UUID and boot time) could not be read');
  if (here.platformUuid !== record.vm.platformUuid || here.bootedAt !== record.vm.bootedAt) return unbound('written on another VM or in another boot');
  return {record, why: null};
}
// The record under `home` (readRunnerRecord), bound as bindRecord binds it: the sitting's own reads (sitting.md's venue,
// scripts/hosted-sittings.mjs; the scratch document's command, ./scratch-textedit.mjs). `present`: whether a record is
// there at all, so a report tells a record it cannot attest from none. -> {record, why, present}.
export function deviceRecord({home = homedir(), ...at} = {}) {
  const raw = readRunnerRecord(home);
  return raw === null ? {record: null, why: 'no runner record on this machine', present: false} : {...bindRecord(raw, at), present: true};
}
// Why a device refuses a window move (./guard-device.mjs placeWindow, ../native-matrix/matrix-device.mjs placeScene):
// a move is a hosted-only write, so off a GitHub-hosted runner the frame probe is never asked.
export const MOVE_REFUSED_OFF_HOSTED = 'a window is moved only on a GitHub-hosted runner (RUNNER_ENVIRONMENT=github-hosted): off one the frame probe is not asked';
// And on one, only on the machine and in the boot the device's record names (#560): the write's why follows.
export const MOVE_REFUSED_UNBOUND = 'a hosted-only write is made only on the machine and in the boot the device\'s runner record names (#560)';
// A `place` command's answer, and every other write after setup's (a panel cancelled, a field emptied: the device's
// writes), off a GitHub-hosted runner (io.env, io.platform: the device's own, process's by default) or on one whose
// record is not bound to this VM and boot (io.binding() -> deviceRecord's answer; by default the device's own record,
// read under io.home with io.vm, deviceRecord's defaults), shaped like every other place answer; or null, where the
// write goes ahead. Off a hosted runner the record is not read.
export function moveRefusal(io, requested) {
  const env = io.env ?? process.env, platform = io.platform ?? process.platform;
  const refusal = refused => ({requested, readBack: null, matched: false, exitStatus: null, refused});
  if (!isGithubHosted(env, platform)) return refusal(MOVE_REFUSED_OFF_HOSTED);
  const {record, why} = io.binding ? io.binding() : deviceRecord({home: io.home, env, platform, vm: io.vm});
  return record ? null : refusal(`${MOVE_REFUSED_UNBOUND}: ${why}`);
}
// The scene frames a device's record names (its venue's, ruling 1169): {scene: {x, y, width, height}} for each well-formed
// frame, or null off a hosted runner (no record, an unattested one, or one with no venue), where every scene keeps its
// own frame.
const isFrame = f => Boolean(f) && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(f[k])) && f.width > 0 && f.height > 0;
// `at`: the device's {env, platform, vm} (boundVenue), process's and vmIdentity by default.
export function venueFramesOf(record, at) {
  const frames = boundVenue(record, at)?.frames;
  if (!frames || typeof frames !== 'object') return null;
  return Object.fromEntries(Object.entries(frames).filter(([, f]) => isFrame(f)).map(([scene, {x, y, width, height}]) => [scene, {x, y, width, height}]));
}
// The view size the venue gives TextEdit's scene document (./venue.mjs TEXTEDIT_DOCUMENT_VIEW), which the device's
// `up textedit` writes into the run's RTF: {width, height} in whole positive points, or null (no venue, an unattested
// record, or none declared), where the document keeps the mini's bytes.
const isPoints = n => Number.isSafeInteger(n) && n > 0;
export function venueTextEditViewOf(record, at) {
  const view = boundVenue(record, at)?.textEditDocument?.view;
  return isPoints(view?.width) && isPoints(view?.height) ? {width: view.width, height: view.height} : null;
}

// The run's input sources the venue could not enable (ruling 1189, ./input-sources.mjs): the ids its setup did not read
// back as enabled and selectable, or [] when it read them all back; null off a hosted runner, or with no record of the
// step (a record from before it), where nothing is declared.
export function venueInputMissingOf(record, at) {
  const sources = boundVenue(record, at)?.inputSources;
  return Array.isArray(sources?.missing) ? sources.missing.filter(id => typeof id === 'string') : null;
}

// meta.hosted and meta.runner, from the device's record (preflight's `runner`, null when it has none) and the
// controller's environment; with the approved paths the harness was given, those must be the run's own install.
// A controller on a GitHub-hosted runner drives the runner itself (no remote device is reachable from one), so its run
// is hosted whatever the device says: with no record it is hosted and unattested (runner null), which the judges report
// as missing proof, never as a run off a runner. `controllerVm`: this controller's own VM (vmIdentity), which must be
// the record's. The record's venue is handed out as its own block (meta.venue), apart from the attestation.
// -> {hosted, runner, venue?}; throws when the device attests a run and the controller is not on a runner, the
// record is not one, it names another job's run or another VM, or the approved paths are not its.
export function hostedRunOf(record, env = process.env, {approvedRuntime, approvedEngine, controllerVm = vmIdentity} = {}) {
  const controller = env?.RUNNER_ENVIRONMENT === 'github-hosted';
  if (record === null || record === undefined) return {hosted: controller, runner: null};
  const problems = runnerProblems(record);
  if (problems.length) throw new Error(`the device's hosted-runner record is not one: ${problems.join('; ')}`);
  if (!controller) throw new Error('the device attests a GitHub-hosted run, but this controller is not on one: a hosted run is driven from the runner itself');
  const job = {id: env.GITHUB_RUN_ID ?? record.run.id, attempt: env.GITHUB_RUN_ATTEMPT ?? record.run.attempt};
  if (job.id !== record.run.id || job.attempt !== record.run.attempt)
    throw new Error(`the device's record names run ${record.run.id} attempt ${record.run.attempt}, not this job's run ${job.id} attempt ${job.attempt}: a stale record`);
  const here = controllerVm();
  if (!here) throw new Error('this controller\'s VM could not be read (its platform UUID and boot time): the device\'s record cannot be checked against it');
  if (here.platformUuid !== record.vm.platformUuid || here.bootedAt !== record.vm.bootedAt)
    throw new Error(`the device's record was written on another VM (${record.vm.platformUuid}, booted ${record.vm.bootedAt}), not this controller's (${here.platformUuid}, booted ${here.bootedAt})`);
  if (approvedRuntime !== undefined && approvedRuntime !== record.install.home) throw new Error(`--approved-runtime ${approvedRuntime} is not the run's install (${record.install.home})`);
  if (approvedEngine !== undefined && approvedEngine !== record.engine.bundle) throw new Error(`--approved-engine ${approvedEngine} is not the run's engine (${record.engine.bundle})`);
  const {venue, ...runner} = record;
  return {hosted: true, runner, ...(venue ? {venue} : {})};
}
