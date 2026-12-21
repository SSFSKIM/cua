// Ported from readable chatgpt-26.928.40906 NR:trusted-worker.js:1-230 (the trusted service process: trusted-code
// containment by real path, the privileged `nodeRepl` and `tmpDir` globals installed before any service loads, lazily
// imported and cached `handleRpc` services, the service/hook result envelope and the turn lifecycle), for
// docs/doperpowers/specs/2026-10-14-own-repl-host-design.md (M2, interfaces TrustedServiceWire and PrivilegedRuntime;
// Design "Trusted services and privileged APIs"). cua's own supervisor (./supervisor.mjs) runs it as
// `<node> --experimental-vm-modules trusted-worker.mjs <cwd>` under the same sandbox as the kernel. Changes from the
// source: an ES module; owned setting names (CUA_REPL_TRUSTED_SERVICES, CUA_REPL_TRUSTED_CODE_PATHS) in place of the
// vendor's NODE_REPL_ ones, which configure nothing here; a service is named only by an absolute path or file: URL
// (the vendor's package-name resolution through NODE_REPL_NODE_MODULE_DIRS is not ported: cua's launch registers
// services by real path, and resolving names through the vendor module tree would reach the legacy services the own
// route excludes); no response-meta tracing (NR:tracing.js, vendor telemetry) and no audio; cua's lifeline watcher
// (./lifeline.mjs) is added, so a worker never outlives its supervisor, and on Linux it takes the engine's held record
// (../services/engine/linux/held-record.mjs) before it starts anything; cua's `kernel_reset` is added (below); and a
// device session's seed (#712) reaches an element-numbering service only once it declared that it honours it, which
// this process declares in its runtime_ready (handleServiceRequest). Every other
// sentence trusted code or a cell can observe is the vendor's. #120's clean-room rewrite replaces this port before distribution.
// Trusted service host. JSONL on stdout is reserved for the supervisor.
import { Console } from "node:console";
import { realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPrivilegedWorkerRuntime } from "./privileged-node-repl.mjs";
import {
  createWorkerRuntime,
  drainExecBackgroundTasks,
} from "./worker-runtime.mjs";
import { watchLifeline } from "./lifeline.mjs";
import { takeHeldRecord } from "../services/engine/linux/held-record.mjs";
import {
  INDEX_SEED_PROTOCOL,
  INDEXED_SERVICES,
  seedOf,
  unhonoured,
} from "../services/engine/index-floors.mjs";

// cua: a child busy in synchronous code never reads its stdin's end, so a watcher thread ends it once its supervisor
// is gone (./lifeline.mjs). First, so the setting has left the environment before anything copies it.
watchLifeline();
// cua: the engine's held record on Linux, which only the engines this worker starts may hold
// (../services/engine/linux/held-record.mjs): taken before anything is started, so nothing else inherits it.
takeHeldRecord();

process.chdir(process.argv[2]);

const stderrConsole = new Console(process.stderr);

const configuredServices = JSON.parse(process.env.CUA_REPL_TRUSTED_SERVICES);
// Each service's module, as its first request loaded it.
const modules = new Map();
const trustedCodeRoots = (process.env.CUA_REPL_TRUSTED_CODE_PATHS ?? "")
  .split(path.delimiter)
  .filter((entry) => path.isAbsolute(entry))
  .flatMap((root) => {
    try {
      // Native realpath accepts Windows verbatim paths and expands short aliases.
      return [realpathSync.native(root)];
    } catch {
      return [];
    }
  });
function isTrustedCodePath(filename) {
  return trustedCodeRoots.some((root) => {
    const relative = path.relative(root, filename);
    return (
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    );
  });
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context);
    if (resolved.url.startsWith("file:")) {
      const filename = realpathSync.native(fileURLToPath(resolved.url));
      if (!isTrustedCodePath(filename)) {
        throw new Error(
          `Trusted RPC dependency must resolve within a configured trusted code path: ${specifier}`,
        );
      }
      return { ...resolved, url: pathToFileURL(filename).href };
    }
    return resolved;
  },
});

const env = Object.freeze(
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([, value]) => typeof value === "string",
    ),
  ),
);
const runtime = createWorkerRuntime({
  cwd: process.cwd(),
  env,
  homeDir: process.env.HOME ?? null,
  tmpDir: os.tmpdir(),
});
const { execContext, send } = runtime;
globalThis.console = runtime.createConsole(stderrConsole);
Object.freeze(runtime.nodeRepl);
const privilegedRuntime = createPrivilegedWorkerRuntime({
  env,
  runtime,
});
Object.defineProperty(globalThis, "nodeRepl", {
  configurable: false,
  enumerable: false,
  value: privilegedRuntime.nodeRepl,
  writable: false,
});
Object.defineProperty(globalThis, "tmpDir", {
  configurable: false,
  enumerable: false,
  value: os.tmpdir(),
  writable: false,
});

function resolveTrustedService(configured) {
  if (configured.startsWith("file:") || path.isAbsolute(configured)) {
    return configured.startsWith("file:")
      ? configured
      : pathToFileURL(configured).href;
  }

  throw new Error(
    `Trusted RPC package must resolve within a configured trusted module directory: ${configured}`,
  );
}

function loadModule(service) {
  let loading = modules.get(service);
  if (loading === undefined) {
    const configured = configuredServices[service];
    if (typeof configured !== "string") {
      throw new Error(`Trusted RPC service is not configured: ${service}`);
    }
    loading = import(resolveTrustedService(configured));
    modules.set(service, loading);
  }
  return loading;
}

async function loadHandler(service) {
  const module = await loadModule(service);
  if (typeof module.handleRpc !== "function") {
    throw new Error(`Trusted RPC service ${service} does not export handleRpc`);
  }
  return module.handleRpc;
}

// cua: the supervisor's `kernel_reset` (js_reset or a cell's timeout ended the kernel; src/repl-host/supervisor.mjs):
// each service already loaded that exports `kernelReset` releases what that kernel held (cua's Linux service, its drag
// handles), all at once. Nothing is loaded for it, a service without the export is not asked, and a failure is the
// service's own: the reset is answered when all have settled.
async function kernelReset() {
  await Promise.allSettled(
    [...modules.values()].map(async (loading) => {
      const module = await loading;
      if (typeof module.kernelReset === "function") await module.kernelReset();
    }),
  );
}

async function runInExecContext(message, operation) {
  const execState = runtime.createExecState(message);
  privilegedRuntime.nativePipeBridge.bind(execState, message);
  execContext.activate(execState.id);
  const response = {
    type: "trusted_service_response",
    id: message.id,
    output: execState.outputEvents,
    content_items: execState.contentItems,
  };
  const sendResponse = (result) => {
    send({ ...response, ...result });
  };
  try {
    const value = await execContext.run(execState, async () => {
      const result = await operation();
      if (message.type !== "run_hooks") {
        await drainExecBackgroundTasks(execState);
      }
      return result ?? null;
    });
    sendResponse({ ok: true, value });
  } catch (error) {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// cua (#712, ../services/engine/index-floors.mjs): whether `service`, as this process loaded it, declares that it
// honours a device session's seed. Loading it runs none of its work; a module that cannot load declares nothing.
async function honoursSeed(service) {
  try {
    const module = await loadModule(service);
    return typeof module.indexSeedHonoured === "function" &&
      (await module.indexSeedHonoured()) === INDEX_SEED_PROTOCOL;
  } catch {
    return false;
  }
}

async function handleServiceRequest(message) {
  // cua: a seeded request reaches a service that issues element indexes only once it declared that it honours the
  // seed; otherwise it is answered here, marked so the supervisor sends nothing more of the cell.
  if (
    seedOf(message.request_meta) !== null &&
    INDEXED_SERVICES.has(message.service) &&
    !(await honoursSeed(message.service))
  ) {
    send({
      type: "trusted_service_response",
      id: message.id,
      output: [],
      content_items: [],
      ok: false,
      error: unhonoured(`the ${message.service} service on this device`),
      index_seed_unhonoured: true,
    });
    return;
  }
  await runInExecContext(message, async () => {
    const handler = await loadHandler(message.service);
    return await handler(message.request);
  });
}

function handleNodeReplMessage(message) {
  if (message.type === "kernel_reset") {
    void kernelReset().finally(() =>
      send({ type: "kernel_reset_result", id: message.id }),
    );
    return;
  }
  if (message.type === "turn_ended") {
    const execState = runtime.createExecState(message);
    execContext.activate(execState.id);
    void execContext
      .run(execState, () =>
        privilegedRuntime.turnEndedHandlers.run(Object.freeze(message.event)),
      )
      .finally(() => {
        execContext.clear(execState.id);
        send({ type: "turn_ended_result", id: message.id });
      });
    return;
  }
  if (message.type === "run_hooks") {
    void runInExecContext(message, () =>
      privilegedRuntime.afterSubmittedCodeHooks.run(),
    ).finally(() => {
      execContext.clear(message.exec_id);
    });
    return;
  }
  if (!runtime.settle(message)) {
    privilegedRuntime.nativePipeBridge.handleMessage(message);
  }
}

// cua: this process declares, for itself, that it hands a device session's seeded work to an element-numbering service
// only once that service declared the same (handleServiceRequest; #712).
runtime.listen(
  (message) => {
    if (message.type === "service") {
      void handleServiceRequest(message);
      return;
    }
    handleNodeReplMessage(message);
  },
  { index_seed_honoured: INDEX_SEED_PROTOCOL },
);
