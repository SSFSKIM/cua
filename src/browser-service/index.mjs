// Ported from readable chatgpt-26.928.40906 BS:77562-77606 (X2: setup, execute and executeWithRecovery, and the handleRpc export); see docs/doperpowers/specs/2026-10-13-own-browser-service-design.md "Porting".
// Also: VN, the runtime a setup makes and its command dispatch across zN and Rf (BS:66074-66548); _C, oj and Li, the
// extension-UI sentence (BS:18308-18340).
//
// cua's browser service, registered in node_repl's trusted worker in place of the vendor's @oai/browser-desktop service
// (src/services/browser.mjs delegates every request to it). The REPL contract, exactly as the spec's "The REPL
// contract, exactly" states it:
//   setup {environment, undocumentedApiMembers?, excludedDocumentation?} -> {apiManifest, disabledMemberIds}, with no
//     credentialRecoveryErrorVersion, so the unchanged REPL client uses `execute`;
//   execute {type, ...payload} -> the command's result, or a rejection;
//   executeWithRecovery -> {ok: true, value}, or the same rejection as execute; never {ok: false}.
// Ordinary failures reject with the vendor's sentence; a failure that has a code in the kept vocabulary (errors.mjs) is a
// BrowserServiceError carrying it. Only the message crosses node_repl's trusted RPC boundary to the REPL client.
//
// A setup makes a fresh runtime and disposes the previous one (its backend connections close, its turn-ended hook is
// removed); the page clipboard bridges a runtime could not remove from their pages are left, per backend, to the next
// runtime that attaches their tabs (clipboard-bridge.mjs StrandedPageClipboards). Commands dispatch through
// COMMAND_HANDLERS, the map from wire type to the function execute runs (the inventory's handler gate reads it): the
// selection and documentation commands with the runtime, every other command with the BrowserSession of the backend
// its browser_id names. A type without a handler rejects unsupported_command.
// After each submitted cell, the sessions that ran commands in it report their WebMCP tool changes as one "Browser
// notifications" content item (webmcp.mjs), through the runtime's after-submitted-code hook, as the vendor's do.
// Dropped from VN: telemetry, Sentry, the identity fetch, site status and the security wrapper, the credential
// recovery and observation machinery, the response-meta hook (the Codex confirmation policies), and the
// executeUnhandledCommand fallback for any command without a handler (viewport.mjs registers the backend's
// capability commands by name).
import {ACTION_HANDLERS} from './actions.mjs';
import {ASSET_HANDLERS} from './assets.mjs';
import {AUTH_HANDOFF_HANDLERS} from './authhandoff.mjs';
import {BOT_DETECTION_HANDLERS} from './botdetect.mjs';
import {BrowserContext, SELECTION_HANDLERS} from './browsers.mjs';
import {CHOOSER_HANDLERS} from './chooser.mjs';
import {StrandedPageClipboards} from './clipboard-bridge.mjs';
import {CLIPBOARD_HANDLERS} from './clipboard.mjs';
import {DEVLOG_HANDLERS} from './devlogs.mjs';
import {DIALOG_HANDLERS} from './dialogs.mjs';
import {DOCUMENTATION_HANDLERS, Documentation, documentationAddendum} from './docs.mjs';
import {DOWNLOAD_HANDLERS} from './downloads.mjs';
import {actionCapMs, clamp, withinAction} from './budgets.mjs';
import {serviceError} from './errors.mjs';
import {EVALUATE_HANDLERS, isLocatorDiagnostic} from './evaluate.mjs';
import {EXPORT_HANDLERS} from './exports.mjs';
import {HISTORY_HANDLERS} from './history.mjs';
import {INPUT_HANDLERS} from './input.mjs';
import {API_MANIFEST, browserCapabilities, disabledMemberIds} from './manifest.mjs';
import {NAVIGATION_HANDLERS} from './navigation.mjs';
import {RAW_CDP_HANDLERS} from './rawcdp.mjs';
import {READ_HANDLERS} from './reads.mjs';
import {SCREENSHOT_HANDLERS} from './screenshot.mjs';
import {BrowserSession} from './session.mjs';
import {AX_HANDLERS, SNAPSHOT_HANDLERS} from './snapshot.mjs';
import {TAB_CONTEXT_HANDLERS} from './tab-context.mjs';
import {TAB_HANDLERS} from './tabs.mjs';
import {VIEWPORT_HANDLERS} from './viewport.mjs';
import {VISIBLE_DOM_HANDLERS} from './visible-dom.mjs';
import {WAIT_HANDLERS} from './waits.mjs';
import {WEBMCP_HANDLERS, browserNotifications} from './webmcp.mjs';

export const SERVICE_VERSION = '0.1.0';            // also the content of src/browser-service/VERSION

const ENVIRONMENTS = ['codex-app', 'training', 'cloud', 'orbit'];
// The commands a tab acquired in an earlier turn is not claimed again for (they claim, or read the user's tab, themselves).
const RECLAIM_EXEMPT = new Set(['browser_user_claim_tab', 'browser_user_get_tab_context']);
const FAMILY_NAMES = {chrome: 'Google Chrome', edge: 'Microsoft Edge'};
const FOREIGN_EXTENSION_UI = 'Cannot access a chrome-extension:// URL of different extension';

const messageOf = error => (error instanceof Error ? error.message : typeof error?.message === 'string' ? error.message : String(error ?? ''));

// Chrome refusing the debugger for another extension's UI in the page, in words the person can act on (_C).
function blockedByExtensionUi(error, clientInfo) {
  if (messageOf(error).includes(FOREIGN_EXTENSION_UI)) {
    const name = FAMILY_NAMES[clientInfo?.family ?? 'chrome'] ?? FAMILY_NAMES.chrome;
    return new Error(`${name} is blocking automation because another extension UI is open on this page. Complete or dismiss that extension UI in ${name}, then ask me to continue.`, {cause: error instanceof Error ? error : undefined});
  }
  return error instanceof Error ? error : new Error(messageOf(error));
}

// A command addressed to a browser: its backend's session, the tab claimed again when an earlier turn acquired it
// (extension backends, as the vendor does), then the command. An action (ACTION_COMMANDS) runs inside its cap from the
// reclaim on, its tab readied first. The locator diagnostic (evaluate.mjs isLocatorDiagnostic: the read cua's client
// asks for after a locator action failed) is bounded hard by its own budget: no readying, no late answer, no cap but
// that budget.
function browserCommand(type, run) {
  return async (params, runtime) => {
    if (!('browser_id' in params)) throw new Error('Browser ID must be provided');
    const browser = await runtime.context.get(params.browser_id);
    if (runtime.disposed) throw new Error('Browser runtime is disposed');
    const session = runtime.sessionFor(browser);
    const tabId = Number(params.tab_id);
    const onTab = Number.isSafeInteger(tabId) && tabId > 0;
    const diagnostic = type === 'playwright_evaluate' && isLocatorDiagnostic(params);
    const command = async () => {
      const claimsUserTabs = session.clientInfo.apiSupportOverrides?.['Browser.user'] ?? session.clientInfo.type === 'extension';
      if (claimsUserTabs && !RECLAIM_EXEMPT.has(type) && onTab && session.tabs.needsReclaim(tabId)) {
        const tab = await session.tabs.claim(tabId);
        session.tabs.recordAcquired(tab.id);
      }
      runtime.commandSessions.add(session);
      if (ACTION_COMMANDS.has(type) && !diagnostic && onTab) await session.ready(tabId, {locator: usesLocatorEngine(type, params)});
      return await run(params, session);
    };
    try {
      if (diagnostic) return await withinAction(clamp(params.timeout_ms), command, {lateAnswers: false, settleMs: 0});
      if (ACTION_COMMANDS.has(type)) return await withinAction(actionCapMs(params), command);
      return await command();
    } catch (error) {
      throw blockedByExtensionUi(error, session.clientInfo);
    }
  };
}

// The commands that drive a tab's page through Chrome (#623): each runs as one action, inside its cap, with its tab
// readied first on a budget of its own. Waits for the person (a dialog, a download, a file chooser), the commands that
// only manage tabs, and raw CDP (the caller's own commands, on its own budget, behind a capability cua's host does not
// announce) are not actions; the accessibility commands are refusals.
const ACTION_COMMANDS = new Set(Object.keys({...ACTION_HANDLERS, ...READ_HANDLERS, ...EVALUATE_HANDLERS, ...SNAPSHOT_HANDLERS,
  ...VISIBLE_DOM_HANDLERS, ...INPUT_HANDLERS, ...WAIT_HANDLERS, ...SCREENSHOT_HANDLERS, ...NAVIGATION_HANDLERS}));
for (const type of ['playwright_locator_download_media', 'playwright_wait_for_timeout']) ACTION_COMMANDS.delete(type);
// The actions whose handlers resolve a locator (the injected script's engine): the locator actions and reads, the DOM
// snapshot (getAXState() through it), and evaluate when it names a selector.
const LOCATOR_COMMANDS = new Set(Object.keys({...ACTION_HANDLERS, ...READ_HANDLERS, ...SNAPSHOT_HANDLERS}));
const usesLocatorEngine = (type, params) => LOCATOR_COMMANDS.has(type) || (type === 'playwright_evaluate' && params.selector != null);

export const COMMAND_HANDLERS = new Map([
  ...Object.entries(SELECTION_HANDLERS),
  ...Object.entries(DOCUMENTATION_HANDLERS),
  ...Object.entries({...TAB_HANDLERS, ...AX_HANDLERS, ...NAVIGATION_HANDLERS, ...READ_HANDLERS, ...EVALUATE_HANDLERS, ...SNAPSHOT_HANDLERS,
    ...VISIBLE_DOM_HANDLERS, ...ACTION_HANDLERS, ...INPUT_HANDLERS, ...WAIT_HANDLERS, ...SCREENSHOT_HANDLERS, ...DIALOG_HANDLERS,
    ...CHOOSER_HANDLERS, ...DOWNLOAD_HANDLERS, ...CLIPBOARD_HANDLERS, ...DEVLOG_HANDLERS, ...VIEWPORT_HANDLERS, ...RAW_CDP_HANDLERS,
    ...EXPORT_HANDLERS, ...ASSET_HANDLERS, ...BOT_DETECTION_HANDLERS, ...TAB_CONTEXT_HANDLERS, ...HISTORY_HANDLERS, ...AUTH_HANDOFF_HANDLERS,
    ...WEBMCP_HANDLERS}).map(([type, run]) => [type, browserCommand(type, run)]),
]);

// What one setup made: the backends, the documentation and a session per backend connection.
class ServiceRuntime {
  // `strandedClipboards(path)` is the StrandedPageClipboards of the backend at socket `path`, kept across setups.
  constructor(runtime, {undocumentedApiMembers, excludedDocumentation}, strandedClipboards = () => undefined) {
    this.nodeRepl = runtime;
    this.strandedClipboards = strandedClipboards;
    this.env = runtime.env ?? {};
    this.disabledMemberIds = disabledMemberIds(this.env);
    this.context = new BrowserContext(runtime);
    this.docs = new Documentation({
      apiManifest: API_MANIFEST, disabledMemberIds: this.disabledMemberIds, serviceVersion: SERVICE_VERSION,
      undocumentedApiMembers, excludedDocumentation, addendum: documentationAddendum(this.env),
    });
  }

  nodeRepl;
  strandedClipboards;
  env;
  disabledMemberIds;
  context;
  docs;
  sessions = new Map();          // BackendApi -> BrowserSession
  commandSessions = new Set();   // the sessions that ran a command since the last cell's notifications (the vendor's E_)
  disposed = false;
  disposing;

  sessionFor(browser) {
    let session = this.sessions.get(browser.api);
    if (session == null) {
      session = new BrowserSession(browser.api, browser.id, browser.info, {
        preferredWindowId: this.context.preferredWindowIdFor(browser.info), capabilities: browserCapabilities(this.env, browser.info.capabilities),
        requestMeta: () => this.nodeRepl.requestMeta, strandedClipboards: this.strandedClipboards(browser.path),
      });
      this.sessions.set(browser.api, session);
      browser.api.addCloseListener(() => {
        this.sessions.delete(browser.api);
        this.commandSessions.delete(session);
      });
    }
    return session;
  }

  // The "Browser notifications" content item after a cell, of the sessions that ran commands in it (HN), or ''.
  async notifications() {
    const sessions = [...this.commandSessions];
    this.commandSessions.clear();
    return this.disposed ? '' : await browserNotifications(sessions);
  }

  async executeAgentCommand(command) {
    if (this.disposed) throw new Error('Browser runtime is disposed');
    const {type, ...params} = command;
    // A command this service does not serve is refused as such, before asking for documentation it could not use.
    const handler = COMMAND_HANDLERS.get(type);
    if (typeof handler !== 'function') throw serviceError('unsupported_command', type);
    this.docs.assertRequiredDocumentationRead(type);
    return await handler(params, this);
  }

  async dispose() {
    this.disposed = true;
    this.disposing ??= (async () => {
      await Promise.all([...this.sessions.values()].map(session => session.dispose().catch(() => {})));
      await this.context.dispose();
    })();
    await this.disposing;
  }
}

// A service over `runtime`, the trusted worker's nodeRepl (env, requestMeta, nativePipe, addTurnEndedHandler); by
// default the global one, read at each setup.
export function createBrowserService({runtime} = {}) {
  let current = null;            // the promise of the last setup's ServiceRuntime (the vendor's ig)
  const stranded = new Map();    // backend socket path -> StrandedPageClipboards, outliving each runtime
  const strandedClipboards = path => {
    if (!stranded.has(path)) stranded.set(path, new StrandedPageClipboards());
    return stranded.get(path);
  };
  let notifying = false;         // the after-cell hook is registered (the vendor's GN)

  // After every submitted cell, the browser notifications of the last setup's runtime as a content item (the vendor's
  // addAfterSubmittedCodeHook in VN); a runtime without the hook gets none.
  const registerNotifications = nodeRepl => {
    if (notifying || typeof nodeRepl?.addAfterSubmittedCodeHook !== 'function') return;
    nodeRepl.addAfterSubmittedCodeHook({
      timeoutMs: 12000,
      run: async () => {
        try {
          const text = await (await current?.catch(() => null))?.notifications();
          if (text) nodeRepl.emitContentItem(text);
        } catch {}
      },
    });
    notifying = true;
  };

  const methods = {
    async setup({environment, undocumentedApiMembers, excludedDocumentation} = {}) {
      if (!ENVIRONMENTS.includes(environment)) throw new Error('Invalid browser service environment');
      if (environment !== 'codex-app') throw new Error(`Browser service environment is not supported by the cua browser service: ${environment}`);
      registerNotifications(runtime ?? globalThis.nodeRepl);
      const previous = current;
      current = (async () => {
        await (await previous?.catch(() => null))?.dispose();
        return new ServiceRuntime(runtime ?? globalThis.nodeRepl, {undocumentedApiMembers, excludedDocumentation}, strandedClipboards);
      })();
      const made = await current;
      return {apiManifest: API_MANIFEST, disabledMemberIds: [...made.disabledMemberIds]};
    },
    async execute(command) {
      if (current == null) throw new Error('Browser runtime has not been initialized');
      return await (await current).executeAgentCommand(command);
    },
    async executeWithRecovery(command) {
      return {ok: true, value: await methods.execute(command)};
    },
  };

  return {
    async handleRpc(request) {
      const method = Object.getOwnPropertyDescriptor(methods, request?.method)?.value;
      if (typeof method !== 'function') throw new Error('Unsupported browser service request');
      return await method(request.params);
    },
    async dispose() {
      const last = current;
      current = null;
      await (await last?.catch(() => null))?.dispose();
    },
  };
}

const service = createBrowserService();

export async function handleRpc(request) {
  return await service.handleRpc(request);
}
