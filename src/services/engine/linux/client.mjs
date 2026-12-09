// The engine client of cua's Linux service (docs/doperpowers/specs/2026-10-28-own-linux-engine-design.md, Design "The
// service" and "Process model"; Interfaces): the service's one cua-engine, a stdio child of the trusted worker.
//
// Starting. Before each start the client runs `<engine> --version` and refuses an engine older than
// MIN_ENGINE_VERSION, the oldest whose wire and behaviour this service relies on (0.4.0: `animated_action`, which the settle
// reads; 0.4.1: an Electron drop settled before its release, so its ok is never a drop that did not land; 0.4.2: a
// Chromium-family drag held until its page can take it, so a drag Chrome refused never answers as a plain one, and the
// hold's notice beside the ok; 0.4.3: a long Chrome drag and a Chrome source's drag-handle end released on a tail that
// refreshes Chrome's drop status at the path's end, for #459's drops on a position the path had left, which 0.4.2
// answered ok under load; a residual is measured and bounded, not zero; 0.4.4: an Electron drop's settle rests its
// press source's family's rest, where 0.4.3 rested the named window's, none for GTK 4, so its accept could answer for
// a place the pointer had left, #487; 0.4.5: an in-floor Chrome drag whose path's last motion the X server acknowledged
// after floor_until takes the after-path tail, where 0.4.4 released on the floor's schedule and Chrome's activation could
// confirm a drop the page did not take, and a tail that dropped a visit answers unconfirmed, #512; 0.4.7:
// get_window_state takes `tree_wanted`, which getScreenshot sends as false so no Electron app is asked to turn its
// accessibility on for a picture, and which 0.4.6 refuses as an unknown field, #228), or one whose version line it
// cannot read;
// nothing is spawned then. It spawns `<engine> server --desktop <mode>` and sends `capabilities` as the new process's
// first request, keeping that process's answer once its own `version` passes the same minimum (else the process is
// ended and every request waiting on the start is refused with the same sentence). A request may carry a check of the report, made against the process the request is then written to. Requests
// made while it starts wait for it, in call order.
//
// The wire is the vendor's (R/A §1.6): one `{id, command, input}` line per request on stdin, ids increasing from 1 for
// the client's life; each stdout line `{id, ok, output | error, restart?}` settles the pending request with that id, so
// requests may be pipelined (the engine executes them one at a time, in order). `output` is the command's JSON value.
// An error answer rejects with its sentence. A line may carry cua's `notice` (what a drag's after-release watch left
// pending, #171 M4 T14): `exchange` resolves to it beside the output, and an error answer's sentence is followed by it on
// a line of its own, so a failed read still reports it. An error answer's `meta` (from 0.4.8, `{beforeInput: true}` on a
// failure that posted none of its input, #604) rides on the error as its `meta`, as cua's macOS client carries its own,
// only from a process whose executable held, just before its spawn, the bytes the launch verified (`sha256`,
// engineDigest; fix waves 2 and 3): an override, a replacement with other bytes, or an older engine (which sends none)
// leave the secret wrapper answering that the secret may have been entered.
// `restart: true` ends that engine and fails every other request pending on
// it with the same sentence, never the answer's meta, which is its own request's; a line that is not JSON or carries no numeric id ends it too; an engine that exits fails what
// was pending with its status and the last 8 KiB of its stderr. The next request starts a fresh engine. As the vendor's
// transport does, the child's pipes are unref'd and the child is ref'd only while a request is pending, so an idle
// engine never holds the worker; the engine ends with the worker.
// The vendor's SkyLinuxTransport (@oai/sky 0.7.5 targets/linux/sky_linux_transport.js) is the reference; its sentences
// that name sky_linux name cua-engine here.
import {execFile, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync, constants, fstatSync, openSync, readSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {heldRecordStdio} from './held-record.mjs';
import {jsonLine} from '../../../repl-host/jsonl.mjs';

export const MIN_ENGINE_VERSION = '0.4.7';
const STDERR_TAIL = 8192;
const VERSION_TIMEOUT_MS = 5000;
// The remedy names this cua's own installer by its absolute path, with --engine, as src/runtime/installer.mjs's
// ownInstaller spells it (#171 M6a, F9: a `cua` on PATH from another checkout installs that checkout's engine). It is
// spelled here rather than imported: this module loads in the trusted worker, which refuses an import outside the
// launch's trusted code paths, and src/runtime is none of them (test/services-engine-linux/trusted-load.test.mjs). The
// service's tests hold the two spellings equal.
const CUA_ENTRY = fileURLToPath(new URL('../../../../bin/cua.mjs', import.meta.url));
const shellWord = word => /^[A-Za-z0-9_./:=@%+,-]+$/.test(word) ? word : `'${word.replaceAll('\'', '\'\\\'\'')}'`;
const REMEDY = `run \`node ${shellWord(CUA_ENTRY)} install --engine\``;

// The version a `cua-engine --version` line names (`cua-engine 0.3.0 (9381f166e106)`), or null.
export function engineVersionOf(line) {
  return /^cua-engine (\d+\.\d+\.\d+) /.exec(String(line))?.[1] ?? null;
}

// Whether version `found` is older than `wanted`, both `major.minor.patch`.
export function isOlder(found, wanted) {
  const a = found.split('.').map(Number), b = wanted.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

const bounded = text => (text.length > 200 ? `${text.slice(0, 200)}…` : text);

// Resolves once the engine at `path` is new enough; rejects with the sentence that says why not.
function checkVersion(path, timeoutMs, env) {
  return new Promise((resolve, reject) => {
    execFile(path, ['--version'], {timeout: timeoutMs, env}, (error, stdout) => {
      if (error) return reject(new Error(`cua-engine at ${path} could not be run (${error.code ?? error.signal ?? error.message}); ${REMEDY}`));
      const line = stdout.split('\n')[0].trim();
      const found = engineVersionOf(line);
      if (found === null) return reject(new Error(`cua-engine at ${path} printed no version this cua recognizes (${JSON.stringify(bounded(line))}); ${REMEDY}`));
      if (isOlder(found, MIN_ENGINE_VERSION)) return reject(new Error(`cua-engine ${found} is older than ${MIN_ENGINE_VERSION}, which this cua needs; ${REMEDY}`));
      resolve();
    });
  });
}

// The refusal of a started server's own capability report, or null: its `version` must be one this cua reads and at
// least MIN_ENGINE_VERSION. `--version` and `server` are two executions of one path, so an install from another checkout
// can replace the file between them (#228's whole-branch review); the report is the running process's own word.
function reportRefusal(path, report) {
  const version = report?.version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version))
    return `cua-engine at ${path} reported no version this cua recognizes in its capabilities (${version === undefined ? 'undefined' : JSON.stringify(bounded(String(version)))}); ${REMEDY}`;
  if (isOlder(version, MIN_ENGINE_VERSION)) return `cua-engine ${version} is older than ${MIN_ENGINE_VERSION}, which this cua needs; ${REMEDY}`;
  return null;
}

// The largest executable hashed: cua-engine is a few MB; anything larger is not one, and is not read.
const MAX_ENGINE_BYTES = 64 * 1024 * 1024;

// The SHA-256 of the regular file at `path`, or null (#604 fix wave 3). Opened without following a link and without
// blocking (O_NOFOLLOW, O_NONBLOCK), then refused unless it is a regular file within MAX_ENGINE_BYTES, before anything is
// read: a FIFO or another special file is never read, so the hash cannot block the worker. Read from the one descriptor
// it checked, to the size it found and no further.
export function engineDigest(path) {
  let fd = null;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_ENGINE_BYTES) return null;
    const hash = createHash('sha256');
    const chunk = Buffer.alloc(1024 * 1024);
    for (let left = stat.size; left > 0;) {
      const read = readSync(fd, chunk, 0, Math.min(chunk.length, left), null);
      if (read === 0) return null;
      hash.update(chunk.subarray(0, read));
      left -= read;
    }
    return hash.digest('hex');
  } catch {
    return null;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

// `path` the engine; `desktop` the device mode it is started in; `env` its environment (this process's when absent);
// `held` what its spawn adds for the launcher shim's held record (./held-record.mjs: the trusted worker's, when the
// REPL host handed one down); `sha256` the digest the launch verified the engine's bytes by (CUA_ENGINE_SHA256), or none
// for an engine it did not verify (an override).
export function createEngineClient({path, desktop = 'shared', env, versionTimeoutMs = VERSION_TIMEOUT_MS, held = heldRecordStdio(), sha256}) {
  let child = null;
  let starting = null;
  // Each process's capability report, so a request is judged by the report of the process it is sent to.
  const reports = new WeakMap();
  // The processes whose executable held the bytes `sha256` names just before each was spawned (#604 fix wave 2): only
  // their failures carry their input record. The file may be replaced between starts, and the next start runs what is
  // there, checked again then.
  const verified = new WeakSet();
  let nextId = 1;
  let stdoutBuffer = '';
  let stderrTail = '';
  const pending = new Map();

  // Ends `proc` as the current engine (if it still is) and fails every request pending on it with `error`.
  function retire(proc, error) {
    if (child === proc) {
      child = null;
      stdoutBuffer = '';
      stderrTail = '';
    }
    proc.unref();
    if (proc.exitCode === null && proc.signalCode === null) proc.kill();
    for (const [id, waiter] of pending) {
      if (waiter.proc !== proc) continue;
      pending.delete(id);
      waiter.reject(error);
    }
  }

  function settle(proc, line) {
    let answer;
    try { answer = JSON.parse(line); } catch {
      return retire(proc, new Error(`cua-engine server emitted invalid JSON: ${bounded(line)}`));
    }
    if (answer === null || typeof answer !== 'object' || typeof answer.id !== 'number') return retire(proc, new Error('cua-engine server response missing numeric id'));
    const waiter = pending.get(answer.id);
    if (!waiter) return;
    pending.delete(answer.id);
    if (![...pending.values()].some(other => other.proc === proc)) proc.unref();
    const notice = typeof answer.notice === 'string' && answer.notice !== '' ? answer.notice : undefined;
    if (answer.ok === true) return waiter.resolve({output: answer.output, notice});
    const sentence = typeof answer.error === 'string' ? answer.error : `cua-engine request failed: ${waiter.command}`;
    const error = new Error(notice === undefined ? sentence : `${sentence}\n${notice}`);
    // the failure's input record (#604: `{beforeInput: true}` when none of the request's input was posted), as the
    // error's `meta`, which the secret wrapper reads as it reads macOS's (src/services/sky.mjs, secretUnentered); only
    // from a process whose bytes the launch's digest named at its spawn
    const meta = answer.meta;
    if (verified.has(proc) && meta !== null && typeof meta === 'object' && !Array.isArray(meta)) error.meta = {...meta};
    // the other requests pending on the engine fail with the sentence alone: the answer's record is its own request's,
    // and one of theirs may have posted its input (#604)
    if (answer.restart === true) retire(proc, new Error(error.message));
    waiter.reject(error);
  }

  function launch() {
    // the bytes read and checked just before the spawn, with nothing awaited between: a file replaced after the read and
    // before the exec is the one window this leaves (#604 fix wave 2)
    const named = typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256) && engineDigest(path) === sha256;
    const proc = spawn(path, ['server', '--desktop', desktop], held
      ? {env: {...(env ?? process.env), ...held.env}, stdio: ['pipe', 'pipe', 'pipe', ...held.stdio]}
      : {env, stdio: ['pipe', 'pipe', 'pipe']});
    if (named) verified.add(proc);
    for (const stream of [proc.stdin, proc.stdout, proc.stderr]) stream.unref?.();
    proc.stdin.on('error', error => retire(proc, error));
    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', chunk => {
      if (child !== proc) return;
      stdoutBuffer += chunk;
      for (let end; child === proc && (end = stdoutBuffer.indexOf('\n')) !== -1;) {
        const line = stdoutBuffer.slice(0, end).trim();
        stdoutBuffer = stdoutBuffer.slice(end + 1);
        if (line !== '') settle(proc, line);
      }
    });
    proc.stderr.on('data', chunk => { if (child === proc) stderrTail = `${stderrTail}${chunk}`.slice(-STDERR_TAIL); });
    proc.on('exit', (code, signal) => {
      const status = signal == null ? `exit=${code ?? 'unknown'}` : `signal=${signal}`;
      const tail = child === proc ? stderrTail.trim() : '';
      retire(proc, new Error(`cua-engine stopped (${status})${tail ? `: ${tail}` : ''}`));
    });
    proc.on('error', error => retire(proc, error));
    return proc;
  }

  function send(proc, command, input) {
    const id = nextId++;
    proc.ref();
    return new Promise((resolve, reject) => {
      pending.set(id, {proc, command, resolve, reject});
      proc.stdin.write(jsonLine({id, command, input}), 'utf8');
    });
  }

  // The running engine, started (version checked, capabilities read) if there is none.
  function engine() {
    if (starting) return starting;
    if (child) return Promise.resolve(child);
    starting = (async () => {
      await checkVersion(path, versionTimeoutMs, env);
      const proc = launch();
      child = proc;
      try {
        const report = (await send(proc, 'capabilities', {})).output;
        // Checked before the start resolves, so no request queued behind it reaches a server this cua cannot drive.
        const refusal = reportRefusal(path, report);
        if (refusal !== null) throw new Error(refusal);
        reports.set(proc, report);
      } catch (error) {
        retire(proc, error);
        throw error;
      }
      return proc;
    })().finally(() => { starting = null; });
    return starting;
  }

  return {
    // Sends `command` with `input`; resolves to its output. `check`, when given, is called with the capability report of
    // the process the request is about to be written to, with nothing awaited in between, so no restart can come
    // between the check and the dispatch; it throws to refuse, and then nothing is sent.
    async request(command, input, check) {
      return (await this.exchange(command, input, check)).output;
    },
    // `request`, resolving to {output, notice}: `notice` the pending drag notice the engine put beside the output, or
    // undefined.
    async exchange(command, input, check) {
      const proc = await engine();
      check?.(reports.get(proc));
      return send(proc, command, input);
    },
    // The capability report of the running engine, which is started if there is none.
    async capabilities() {
      return reports.get(await engine());
    },
    close() {
      if (child) retire(child, new Error('cua-engine was closed'));
    },
  };
}
