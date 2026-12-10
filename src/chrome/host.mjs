#!/usr/bin/env node
// cua's native-messaging host: one per Chrome profile, spawned by Chrome through the launcher `cua chrome register`
// writes. It serves the pinned vendor browser service's backend protocol on a Unix socket and drives Chrome through the
// cua extension's primitives over native messaging (stdin/stdout). Spec:
// docs/doperpowers/specs/2026-10-07-own-chrome-extension-design.md ("The host").
//
//   vendor browser service ──socket (u32-framed JSON-RPC)──▶ this host ──stdio (native messaging)──▶ cua extension
//
// The extension holds no state beyond the debuggees it attached; every session, turn and ownership rule lives here:
// - getInfo is answered from the host's own state (it never waits on the extension: an unanswered getInfo costs every
//   listBrowsers the vendor's 5 s bound) and has no agentRequestHeaderEnabled, so the service runs no identity check
//   and no Codex login is needed; no metadata.extensionId either (M7's rule).
// - A session is created by the first request carrying its session_id and bound to the socket client that sent it. A
//   tab is owned by at most one session; a request naming another session's tab is refused with
//   "tab owned by another session", one naming a tab no session owns with the vendor's "not part of browser session".
// - A tab belongs to the turn that created, claimed, resumed or last used it. turnEnded acts on that turn's tabs only:
//   unmarked created tabs close; unmarked claimed tabs and deliverables are released open (created ones leave the
//   group; cua never groups a user's tab); handoff tabs stay owned with the debugger detached and resume on the
//   session's next turn (a request carrying a turn_id the session has not seen, or at once when their turnEnded
//   arrives after that turn began). A turn that has ended takes no new tabs; a Chrome-internal tab is never claimed.
//   A client disconnect ends every turn of its sessions and releases their handed-off tabs open.
// - executeCdp passes CDP through unchanged (Target.getTargets is the getTargets primitive, as the vendor extension
//   intercepts it), enforces timeoutMs (default 20 s) and on timeout detaches the tab unless preserveDebuggerOnTimeout,
//   answering the vendor extension's timeout wording; the next command then answers "Debugger unattached", the string
//   the service's single re-attach recovers from (browser-service.mjs 47585-47595). A command still waiting at its
//   timeout (a close behind its window check) is never sent.
// - A detach the user caused (canceled_by_user) is forwarded as onCDPDetach and the tab is never attached again.
// - No close the host makes or relays takes a window's last tab with it (closeTab): Chrome closes a window with its last
//   tab, and a profile left with no window unloads, its extension and this host with it, so the next session finds the
//   profile not live (#148). Before a turn's end, a cleanup, or the agent's own Target.closeTarget or Page.close closes
//   the last tab of a normal window (every other tab of it closing too), a New Tab page opens there: inactive,
//   ungrouped, nobody's. That check is waited for at most KEEP_WAIT_MS.
// - Owned tabs are guarded (extension/background.js, "Page guards"): created tabs from creation, every tab again before
//   each attach (waited for at most GUARD_WAIT_MS), until the turn releases or hands it off (not waited for). An attach Chrome refuses because another extension's frame is
//   in the tab ("Cannot access a chrome-extension:// URL of different extension") is retried once after a sweep. A page's
//   window.open in an owned tab of the session's current turn (tabs.popup) opens as the session's tab, active.
// - Every request the extension refuses is logged with its method, debuggee or tab and Chrome's message (never CDP
//   params, which can carry substituted secrets).
// - The browser `viewport` capability (getInfo) arrives as executeUnhandledCommand browser_viewport_set/_reset. The size
//   is kept on the session's active tab (or, with no tab yet, for the next tab the turn attaches) and applied with
//   Emulation.setDeviceMetricsOverride when set on an attached tab, at every attach of the tab and again on an attach of
//   a tab already attached; reset clears it. Chrome drops the override with the debugger, so a released tab loses it
//   and a handoff tab gets it back when the next turn attaches it (the ChatGPT extension's setViewport, Os/Ps and
//   takeViewportSizeForAttach). Frame targets get none: an out-of-process frame is sized by its parent page.
// - Downloads: the service approves a download itself (Fetch.requestPaused → Fetch.continueResponse through executeCdp)
//   and then waits for the backend's onDownloadChange {id, filename, url, status} notifications: `started` matched by
//   the URL it approved, then `complete` | `failed` | `canceled` by id, the filename of the last one being the path
//   PlaywrightDownload.path() answers (browser-service.mjs 60890-61125). The extension reports Chrome's download
//   items (downloads.created, downloads.changed) while it holds a debuggee; the host maps them to that shape and tells
//   every connected client, without session_id, as the ChatGPT extension does (the service matches by URL and id).
//   allowDownload is never asked of an `extension` backend (BS 61001-61010), so it stays unhandled.
// - A peer whose hello carries `profileName` is MAWS's in-app browser (docs/doperpowers/specs/2026-10-08-maws-in-app-
//   browser-design.md, "Host changes for a MAWS peer"): getInfo names that profile (metadata.profileName, what the vendor
//   lists as the backend's profile name), moveMouse becomes the cursor.move primitive (the agent's cursor in the page;
//   for the Chrome extension, which draws none, it stays a no-op), and a leased tab's honoured window.open arrives as
//   tabs.adopted (the child already exists: it is owned as the opener's turn's created tab, never opened a second time).
//   Every peer gets executeCdp's limit as debugger.sendCommand's timeoutMs (the Chrome extension ignores it), so a peer
//   can bound what it holds by the command's own deadline.
// - On macOS, with an extension that offers tabs.activate (0.4.0 on), the tabs a session creates (its popups included)
//   open in a window of cua's own (#626, ruling 1314): Chrome keeps a tab's renderer out of the background band only
//   while it is the active tab of a window part of which shows (docs/doperpowers/specs/2026-11-29-chrome158-background-
//   cdp.md). The window opens unfocused on the session's first created tab (windows.create answers it: no placeholder,
//   nothing judged cua's by a later look), where and at the size Chrome places a new window. The driven tab, the created tab in it that last took attach or executeCdp,
//   is made its active tab (tabs.activate: selected by window and index, so never in another window; neither focuses
//   nor raises it) when Chrome has not said it is (its tabs.activated, the person's selection included). The window
//   closes with its last tab while its session lives (no New Tab page holds it open while another window of the
//   profile has a tab); a tab of the person's in it keeps it open, and a tab of cua's the person drags out stays where
//   they put it. A window handed to the person is released first (windows.release): an activation of it already sent
//   then selects nothing. Claimed tabs and the person's windows get no placement request. Linux keeps the placement below (a
//   CDP press raises the window it lands in there, #622), as do an older extension and a MAWS peer, whose requests are
//   dispatched as on main. A window that opens without its tab is a worker older than its manifest (#656): the host
//   closes it and refuses that create and every later one, naming the reload (refuseStaleWorker).
// Vendor references (@oai/browser-desktop 0.1.1 in ChatGPT 26.928.40906): the backend client browser-service.mjs
// 67808-68110; the ChatGPT extension's session model (hehggadaopoacecdllhhajmbjkdcmajg 1.26.901.11451, background.js):
// endTurnUnlocked, resumeHandoffIfPresent, executeCdp/mg (timeout), Os/Zf (attach, "Another debugger" as success).
import {chmodSync, closeSync, existsSync, mkdirSync, openSync, realpathSync, renameSync, rmSync, writeFileSync, writeSync} from 'node:fs';
import {connect, createServer} from 'node:net';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPeer, frameDecoder, NO_HANDLER} from './protocol.mjs';
import {sessionTrace, traceSession} from './trace.mjs';
import {backendDir, clientModeDir, logDir, PROTOCOL_VERSION, socketNameFor} from './extension.mjs';

// A CDP command's limit when the service names none, the only one that detaches the tab (#623: the service names a
// limit for every command a caller's budget bounds, and asks to keep the debugger for it).
export const DEFAULT_CDP_TIMEOUT_MS = 20_000;
// How long an attach waits for the page guard's sweep before attaching anyway.
export const GUARD_WAIT_MS = 1500;
// How long a close waits for the check that keeps its window open (closeTab) before closing anyway.
export const KEEP_WAIT_MS = 2000;
// How long a command waits for its tab to be made the active tab of cua's window before going ahead without it.
export const ACTIVATE_WAIT_MS = 1000;
// The first extension version that offers tabs.activate, which a window of cua's own needs.
const ACTIVATE_VERSION = [0, 4, 0];
// A clear's reply can precede the page reading its restored size (Chromium 152); never hold a reset indefinitely.
export const VIEWPORT_RESET_WAIT_MS = 1000;
const SIZE_POLL_MS = 10;
// Chrome tears the port down on a host->extension message over 1 MB; the extension may send up to 64 MiB.
export const MAX_TO_EXTENSION_BYTES = 1024 * 1024;
export const MAX_FROM_EXTENSION_BYTES = 64 * 1024 * 1024;
const LIVE_PROBE_MS = 500;
const SESSION_EXEMPT = new Set(['getInfo', 'turnEnded', 'ping']);
// The vendor's browser capability, as the ChatGPT extension advertises it (the service validates {id, description}).
export const VIEWPORT_CAPABILITY = {id: 'viewport', description: 'Controls an explicit browser viewport override for responsive or device-size testing. Use it when a task calls for specific dimensions or breakpoint validation; otherwise leave it unset so the browser uses its normal viewport. Reset temporary overrides before finishing unless the user asked to keep them.'};
const MARKS = new Set(['handoff', 'deliverable']);
const OTHER_SESSION = 'tab owned by another session';
const TIMED_OUT = Symbol('timed out');
// Pages chrome.debugger cannot drive and a user tab may not be claimed for (the vendor refuses chrome:// the same way).
const INTERNAL_URL = /^(chrome|chrome-extension|chrome-untrusted|devtools):\/\//;
// Chrome's refusal while another extension's frame is in the tab.
const FOREIGN_FRAME = /Cannot access a chrome-extension:\/\/ URL of different extension/;

class HostError extends Error {
  constructor(message, code = 1) { super(message); this.code = code; }
}
const refuse = (message, code) => { throw new HostError(message, code); };
// Whether a dotted version is at least `floor` ([major, minor, patch]); anything unparsable is not.
function versionAtLeast(version, floor) {
  const parts = /^(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ''))?.slice(1).map(Number);
  if (!parts) return false;
  for (let i = 0; i < 3; i++) if (parts[i] !== floor[i]) return parts[i] > floor[i];
  return true;
}
const notPart = (s, tabId) => `Tab ${tabId} is not part of browser session ${s.id}`;
const turnOver = (s, turn) => (s.closed ? `Browser session ${s.id} has ended: its client disconnected` : `Browser session ${s.id} turn ${turn} has ended`);
const tolerateNotAttached = error => { if (!/not attached/i.test(error?.message ?? '')) throw error; };
// What a refusal is about: the debuggee, tab or window, and the CDP method; never CDP params.
function describe(method, params) {
  const p = params ?? {};
  const d = method === 'debugger.sendCommand' ? p.debuggee : (p.tabId !== undefined || p.targetId !== undefined ? p : null);
  const picked = {
    ...(d?.tabId !== undefined ? {tabId: d.tabId} : {}), ...(d?.targetId !== undefined ? {targetId: d.targetId} : {}),
    ...(p.sessionId !== undefined ? {sessionId: p.sessionId} : {}), ...(p.windowId !== undefined ? {windowId: p.windowId} : {}),
    ...(p.openerTabId !== undefined ? {openerTabId: p.openerTabId} : {}),
  };
  return `${JSON.stringify(picked)}${method === 'debugger.sendCommand' ? ` ${p.method}` : ''}`;
}

// `extension` is {request(method, params)}; a client is {notify(method, params)}; `hello` is the extension's hello.
// With a `home`, the status (<name>.json beside the socket) is rewritten on every change.
// `statusName` names the status file (the client-mode host's per-process name); by default the instance id's.
// `peerCheck` is what the status says of the socket's peer check: 'on', 'unavailable' (the check refuses every client)
// or 'off' (none: the Chrome route). `platform` is where Chrome runs (the host runs beside it).
export function createHost({extension: port, hello, home = null, now = () => new Date(), log = () => {}, pid = process.pid, statusName = null,
  peerCheck = 'off', platform = process.platform}) {
  const sessions = new Map();           // session_id -> session
  const owners = new Map();             // tabId -> {session, tab}
  const targets = new Map();            // attached OOPIF targetId -> owning tabId
  const downloads = new Map();          // Chrome download id -> {filename, url} of a download still in progress
  const statusPath = home ? join(backendDir(home), `${statusName ?? socketNameFor(hello.extensionInstanceId)}.json`) : null;
  // A peer that names its profile (MAWS) draws the agent's cursor; the Chrome extension's hello names none.
  const cursorPeer = typeof hello.profileName === 'string' && hello.profileName !== '';
  // The tabs sessions create open in windows of cua's own (the header's macOS rule); the ids of those windows.
  const ownWindows = platform === 'darwin' && !cursorPeer && versionAtLeast(hello.version, ACTIVATE_VERSION);
  const cuaWindows = new Map();         // windowId -> the session it is cua's window for, while that session lives
  // Set once a windows.create with a url came back without its first tab (#656), the refusal every later create gets.
  let staleWorker = null;
  let closed = false;
  // The extension's primitives, every refusal logged (the log is how a refused attach is diagnosed after the fact).
  const extension = {request: (method, params) => port.request(method, params).catch(error => {
    log(`extension refused ${method} ${describe(method, params)}: ${error?.message ?? error}`);
    throw error;
  })};
  const quiet = promise => promise.catch(() => {});   // already logged

  function status() {
    return {
      instanceId: hello.extensionInstanceId, extensionVersion: hello.version, protocolVersion: hello.protocolVersion, pid, peerCheck,
      ...(staleWorker ? {staleWorker} : {}),
      sessions: [...sessions.values()].map(s => ({session_id: s.id, turn_id: s.turn,
        tabs: [...s.tabs.values()].map(t => ({tabId: t.tabId, origin: t.origin, mark: t.mark, attached: t.attached}))})),
      updatedAt: now().toISOString(),
    };
  }

  function changed() {
    if (!statusPath || closed) return;
    const tmp = `${statusPath}.${pid}.tmp`;
    try {
      writeFileSync(tmp, `${JSON.stringify(status(), null, 1)}\n`, {mode: 0o600});
      renameSync(tmp, statusPath);
    } catch (error) { log(`status_write_failed: ${error.message}`); }
  }

  // --- sessions, turns and ownership --------------------------------------------------------------------------------

  function sessionFor(client, sessionId, turn) {
    let s = sessions.get(sessionId);
    if (!s) {
      s = {tracePath: sessionTrace(home), id: sessionId, client, turn: null, seen: new Set(), ended: new Set(), title: 'cua', activeTabId: null, tabs: new Map(), closed: false, pendingViewport: null,
        window: null, windowing: Promise.resolve()};
      sessions.set(sessionId, s);
      log(`session ${sessionId} opened`);
    }
    s.client = client;
    if (!s.seen.has(turn)) {
      s.seen.add(turn);
      s.turn = turn;
      for (const tab of s.tabs.values()) {
        if (tab.state !== 'handoff') continue;
        Object.assign(tab, {state: 'active', mark: 'none', turnId: turn});
        s.activeTabId ??= tab.tabId;
      }
      changed();
    }
    return s;
  }

  const newTab = (tabId, windowId, turnId, origin) => ({tabId, windowId, turnId, origin, mark: 'none', state: 'active', attached: false, targets: new Set(), canceledByUser: false, viewport: null});

  function own(s, tab) {
    s.tabs.set(tab.tabId, tab);
    owners.set(tab.tabId, {session: s, tab});
  }

  function dropTarget(tab, targetId) {
    tab.targets.delete(targetId);
    if (targets.get(targetId) === tab.tabId) targets.delete(targetId);
  }

  function release(s, tab) {
    s.tabs.delete(tab.tabId);
    if (owners.get(tab.tabId)?.tab === tab) owners.delete(tab.tabId);
    for (const targetId of [...tab.targets]) dropTarget(tab, targetId);
    if (s.activeTabId === tab.tabId) s.activeTabId = null;
  }

  function ownedTab(s, tabId, method) {
    if (!Number.isInteger(tabId)) refuse(`${method} requires an integer tabId`);
    const owner = owners.get(tabId);
    if (owner && owner.session !== s) refuse(OTHER_SESSION);
    if (!owner || owner.tab.state !== 'active') refuse(notPart(s, tabId));
    return owner.tab;
  }

  // The current turn adopts a tab it uses, so a late turnEnded for an earlier turn never closes it.
  function touch(s, tab, turn) {
    if (turn !== s.turn || tab.turnId === turn || s.ended.has(turn)) return;
    tab.turnId = turn;
    changed();
  }

  const stillOwned = (s, tab) => owners.get(tab.tabId)?.tab === tab && tab.state === 'active' && !s.closed;

  // Detaches every debuggee of a tab, forgetting them first so events racing the detach are dropped.
  function detachAll(tab) {
    const debuggees = [...(tab.attached ? [{tabId: tab.tabId}] : []), ...[...tab.targets].map(targetId => ({targetId}))];
    tab.attached = false;
    for (const targetId of [...tab.targets]) dropTarget(tab, targetId);
    return Promise.all(debuggees.map(d => quiet(extension.request('debugger.detach', d).catch(tolerateNotAttached))));
  }

  async function endTurn(s, turn) {
    if (s.pendingViewport?.turn === turn) s.pendingViewport = null;
    const work = [];
    for (const tab of [...s.tabs.values()]) {
      if (tab.state !== 'active' || tab.turnId !== turn) continue;
      const detached = detachAll(tab);
      if (tab.mark === 'handoff') {
        // A late turnEnded: the session's next turn has already begun, so the handoff resumes into it now (waiting for
        // the next first-seen turn would strand the tab for the whole of the current one).
        if (turn !== s.turn && s.turn !== null && !s.ended.has(s.turn) && !s.closed) {
          Object.assign(tab, {mark: 'none', turnId: s.turn});
          s.activeTabId ??= tab.tabId;
        } else {
          tab.state = 'handoff';
          unguard(tab);                     // the user works in it until the session resumes it
        }
        work.push(detached);
        continue;
      }
      release(s, tab);
      work.push(detached.then(() => {
        if (tab.origin === 'created' && tab.mark === 'none') return quiet(closeTab(tab.tabId));
        unguard(tab);
        if (tab.origin === 'created') return quiet(extension.request('tabs.ungroup', {tabId: tab.tabId}));
      }));
    }
    changed();
    await Promise.all(work);
    log(`session ${s.id} turn ${turn} ended`);
  }

  // Never awaited: a page that cannot run scripts now (an open alert or beforeunload dialog blocks its renderer) must not
  // hold up a turn's end.
  const unguard = tab => { quiet(extension.request('tabs.unguard', {tabId: tab.tabId})); };

  // A sweep of the tab, waited for at most GUARD_WAIT_MS: an open JavaScript dialog stops chrome.scripting until it is
  // dismissed, and attaching is how the agent dismisses it. Resolves the sweep's result, or null.
  async function sweep(tabId) {
    let timer;
    const bound = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), GUARD_WAIT_MS); });
    try {
      const result = await Promise.race([extension.request('tabs.guard', {tabId}).catch(() => null), bound]);
      if (result !== TIMED_OUT) return result;
      log(`tab ${tabId}: guard unanswered after ${GUARD_WAIT_MS} ms; attaching without waiting for it`);
      return null;
    } finally { clearTimeout(timer); }
  }

  // Attaches a debuggee of an owned tab after guarding the tab; Chrome refusing it for another extension's frame gets one
  // more sweep and one retry.
  async function attachGuarded(tabId, debuggee) {
    await sweep(tabId);
    try {
      return await extension.request('debugger.attach', debuggee);
    } catch (error) {
      if (!FOREIGN_FRAME.test(error?.message ?? '')) throw error;
      const swept = await sweep(tabId);
      log(`tab ${tabId}: another extension's frame blocked the debugger; swept ${JSON.stringify(swept)}, retrying once`);
      return await extension.request('debugger.attach', debuggee);
    }
  }

  // The session's logical active tab, as getTabs reports it (live tabs aside): the last created or claimed, else the first.
  function activeTabOf(s) {
    const tabs = [...s.tabs.values()].filter(t => t.state === 'active');
    return tabs.find(t => t.tabId === s.activeTabId) ?? tabs[0] ?? null;
  }

  // Sends the tab's viewport override (or its clearing) to the attached tab debuggee.
  const sendViewport = tab => extension.request('debugger.sendCommand', {debuggee: {tabId: tab.tabId},
    ...(tab.viewport ? {method: 'Emulation.setDeviceMetricsOverride', params: {...tab.viewport, deviceScaleFactor: 1, mobile: false}}
      : {method: 'Emulation.clearDeviceMetricsOverride', params: {}})});

  // browser_viewport_set ({width, height}) and browser_viewport_reset (null): applied at once to an attached tab; a tab
  // Chrome detached behind the host's back is forgotten as detached, so the service's re-attach applies it.
  async function setViewport(s, turn, size) {
    if (s.ended.has(turn)) refuse(turnOver(s, turn));
    const tab = activeTabOf(s);
    if (!tab) {
      s.pendingViewport = size ? {turn, size} : null;
      return {};
    }
    touch(s, tab, turn);
    const previous = tab.viewport;
    tab.viewport = size;
    s.pendingViewport = null;
    if (tab.attached) {
      if (!size && previous) await resetViewport(tab, previous);
      else await sendViewport(tab).catch(error => forgetLostDebugger(tab, error));
    }
    return {};
  }

  // Observe the actual overridden CSS layout before clearing: zoom and scrollbar gutters mean the requested size is
  // not the layout size. Unlike MAWS, the host does not know the natural bounds; equality with the baseline remains
  // ambiguous, so the deadline is success too. One bound covers both observation stages, including unanswered reads;
  // an unavailable baseline skips comparison, never the clear (a lost debugger already dropped the override).
  async function resetViewport(tab, previous) {
    const until = Date.now() + VIEWPORT_RESET_WAIT_MS;
    let timer, expired = false, reading = false, last = 'no layout reading';
    const bound = new Promise(resolve => { timer = setTimeout(() => { expired = true; resolve(TIMED_OUT); }, VIEWPORT_RESET_WAIT_MS); });
    const read = async () => {
      reading = true;
      const metrics = await Promise.race([extension.request('debugger.sendCommand', {
        debuggee: {tabId: tab.tabId}, method: 'Page.getLayoutMetrics', params: {}, timeoutMs: Math.max(1, until - Date.now()),
      }).catch(error => ({error})), bound]);
      if (metrics === TIMED_OUT) return null;
      reading = false;
      if (metrics?.error) {
        // A refusal is already logged. Losing the debugger still updates host state; other read failures only end
        // this best-effort observation, not the reset.
        try { forgetLostDebugger(tab, metrics.error); } catch {}
        return null;
      }
      const {clientWidth: width, clientHeight: height} = metrics?.cssLayoutViewport ?? {};
      if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
      last = `layout ${width}x${height} CSS px`;
      return {width, height};
    };
    try {
      const before = await read();
      if (tab.attached) await sendViewport(tab).catch(error => forgetLostDebugger(tab, error));
      while (before && !expired && Date.now() < until && tab.attached && !tab.viewport) {
        const after = await read();
        if (!after) break;
        if (after.width !== before.width || after.height !== before.height) return;
        await Promise.race([new Promise(resolve => setTimeout(resolve, SIZE_POLL_MS)), bound]);
      }
      if ((expired || Date.now() >= until) && tab.attached && !tab.viewport) log(`tab ${tab.tabId}: viewport reset size change unconfirmed after ${VIEWPORT_RESET_WAIT_MS} ms (cleared ${previous.width}x${previous.height}; ${last}${reading ? '; Page.getLayoutMetrics unanswered' : ''}); natural size may match the override`);
    } finally { clearTimeout(timer); }
  }

  // Chrome answering "Debugger is not attached" for a tab the host holds: the host forgets the attachment (the next
  // attach is real and applies the viewport); anything else is the caller's error.
  function forgetLostDebugger(tab, error) {
    if (!/Debugger is not attached/.test(error?.message ?? '')) throw error;
    if (tab.attached) { tab.attached = false; changed(); }
  }

  const positiveInt = v => Number.isSafeInteger(v) && v > 0;
  const unhandled = {
    browser_viewport_set: ({width, height}, s, turn) => {
      if (!positiveInt(width) || !positiveInt(height)) refuse('browser_viewport_set requires positive integer width and height');
      return setViewport(s, turn, {width, height});
    },
    browser_viewport_reset: (params, s, turn) => setViewport(s, turn, null),
  };

  // --- a window of cua's own (macOS: the header's rule) -------------------------------------------------------------

  // A tab the session creates, in its window: the window it has while that window lives and is still cua's, else a new
  // one, opened unfocused on the tab itself (windows.create answers its first tab: no placeholder is made, and no tab is
  // judged cua's by a later look at the window). One at a time per session, so concurrent first tabs open one window.
  // Reusing the window runs where the window checks of closes do (windowsExclusive). A tab that still lands in a window
  // just handed to the person stays there, the session's and inactive (the placement without a window of cua's). -> {id,
  // windowId}
  function createInWindow(s, url) {
    const run = s.windowing.then(() => createInWindowNow(s, url));
    s.windowing = run.catch(() => {});
    return run;
  }
  async function createInWindowNow(s, url) {
    const group = {key: s.id, title: s.title};
    const w = s.window;
    if (w && cuaWindows.get(w.id) === s) {
      const lives = async () => (await extension.request('windows.query', {})).some(x => x.id === w.id);
      const created = await windowsExclusive(async () => {
        if (cuaWindows.get(w.id) !== s || !(await lives())) return null;
        try {
          return await extension.request('tabs.create', {url, windowId: w.id, group, guard: true});
        } catch (error) {
          if (await lives()) throw error;
          return null;                      // the window closed meanwhile: a fresh one
        }
      });
      if (created) {
        if (cuaWindows.get(w.id) !== s) log(`tab ${created.id} reached window ${w.id} after it became the person's: left there, inactive`);
        return created;
      }
    }
    if (staleWorker) refuse(staleWorker);
    // Chrome's own placement and size (bounds asked for do not decide where it lands, #626's hosted probe 46410016977)
    const opened = await extension.request('windows.create', {focused: false, url, group, guard: true});
    if (!Number.isInteger(opened?.tabId)) await refuseStaleWorker(s, opened?.id);
    if (s.window && cuaWindows.get(s.window.id) === s) cuaWindows.delete(s.window.id);   // only the current window is cua's
    cuaWindows.set(opened.id, s);
    s.window = {id: opened.id, pending: null};  // `pending`: an activation in flight
    log(`session ${s.id} opened window ${opened.id} for its tabs`);
    return {id: opened.tabId, windowId: opened.id};
  }
  // A windows.create with a url answered without its tab (#656) is a worker that predates its manifest: before 0.4.0's
  // final handler, windows.create ignored `url` and answered {id} alone, and Chrome keeps running the script it
  // registered while the manifest's version is unchanged (an unpacked checkout that moved without a reload, or a
  // restart). The refusal is set first, so no create of another session opens a window meanwhile. The window just
  // opened holds Chrome's New Tab page, which no session can claim or close, so the host closes it as a window of cua's
  // (closeTab: the profile's last window is kept, #148) while it holds that one tab alone; a tab the person put there
  // first makes it theirs, left open. Nothing falls back to the placement in the person's window: there a created tab's
  // renderer is starved on Chrome 158 (the header's rule), and the reload the refusal names fixes the worker for good.
  // A reload restarts the host with the worker.
  async function refuseStaleWorker(s, windowId) {
    staleWorker = `the cua extension's service worker is older than its manifest (${hello.version}): it opened a window without the tab cua asked for. `
      + 'Reload the cua extension at chrome://extensions (its reload button), then try again';
    changed();
    let closedIt = !Number.isInteger(windowId);
    if (!closedIt) {
      try {
        const tabs = (await extension.request('tabs.query', {})).filter(t => t.windowId === windowId);
        if (tabs.length === 1) {
          cuaWindows.set(windowId, s);
          await closeTab(tabs[0].id);
        }
        closedIt = !(await extension.request('windows.query', {})).some(w => w.id === windowId);
      } catch (error) {
        log(`window ${windowId}: closing it failed: ${error?.message ?? error}`);
      } finally {
        if (cuaWindows.get(windowId) === s) cuaWindows.delete(windowId);
      }
    }
    log(`window ${windowId} opened without its first tab: ${closedIt ? 'closed' : 'left open'}; the extension's worker is stale, every later create is refused`);
    refuse(closedIt ? staleWorker : `${staleWorker}. cua did not close window ${windowId}: close it yourself`);
  }
  // The session's window stops being cua's: its session has gone (any close it made has run).
  async function giveUpWindow(s) {
    if (s.window && cuaWindows.get(s.window.id) === s) await releaseWindow(s.window.id);
  }
  // No activation is sent to a window once it is no longer in cuaWindows, but one already sent may still be on its way
  // to its selection. windows.release tells the extension, whose tabs.activate declines in the step that would select
  // once its window is released; its answer means no activation of the window can select any more. Waited for at most
  // ACTIVATE_WAIT_MS: an extension that does not answer is not running the activation's selection either, and the
  // handback goes ahead.
  async function releaseWindow(windowId) {
    cuaWindows.delete(windowId);
    let timer;
    const bound = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), ACTIVATE_WAIT_MS); });
    try {
      const answer = await Promise.race([extension.request('windows.release', {windowId}).catch(error => log(`window ${windowId}: windows.release failed: ${error?.message ?? error}`)), bound]);
      if (answer === TIMED_OUT) log(`window ${windowId}: windows.release unanswered after ${ACTIVATE_WAIT_MS} ms; handed to the person without it`);
    } finally { clearTimeout(timer); }
  }

  // Chrome's account of each window's active tab (tabs.activated), the person's selections included, with a count of
  // those reports: an activation's reply is believed only if no report for its window came after its request went out
  // (the reply describes an earlier moment). A window not reported on yet has no known active tab. `seq` is the report's
  // place among all reports, so a window's only grows, across its entry's renewal and its eviction.
  const activations = new Map();        // windowId -> {tabId, seq}
  let reports = 0;
  const activeIn = windowId => activations.get(windowId)?.tabId ?? null;
  const seqOf = windowId => activations.get(windowId)?.seq ?? 0;

  // Whether the tab is a created tab in the session's window, still cua's, that Chrome has not said is its active tab.
  // Checked synchronously, so a request with nothing to activate is dispatched as it is without a window of cua's.
  const needsDrive = (s, tab) => !!s.window && cuaWindows.get(s.window.id) === s && tab.origin === 'created' && tab.windowId === s.window.id
    && activeIn(s.window.id) !== tab.tabId;

  // The driven tab becomes the active tab of the session's window (tabs.activate, confined to that window). An
  // activation in flight for the tab is joined, not repeated; only Chrome's answer (when no newer report came) or its
  // tabs.activated marks the tab active, so one that failed or timed out is asked for again by the next request. Waited
  // for at most ACTIVATE_WAIT_MS; never fails the request it comes before. A tab the person dragged into another window
  // is left there, and not asked about again.
  async function drive(s, tab) {
    const w = s.window;
    let attempt = w.pending?.tabId === tab.tabId ? w.pending.promise : null;
    if (!attempt) {
      const seq = seqOf(w.id);
      attempt = extension.request('tabs.activate', {tabId: tab.tabId, windowId: w.id}).then(result => {
        if (result?.active === true && seqOf(w.id) === seq) activations.set(w.id, {tabId: tab.tabId, seq});
        else if (Number.isInteger(result?.windowId) && result.windowId !== w.id) {
          log(`tab ${tab.tabId} is in window ${result.windowId} now, not cua's window ${w.id}: left there`);
          tab.windowId = result.windowId;
        }
      }, () => {});                         // a refusal is logged; the next request asks again
      const entry = {tabId: tab.tabId, promise: attempt};
      w.pending = entry;
      attempt.then(() => { if (w.pending === entry) w.pending = null; });
    }
    let timer;
    const bound = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), ACTIVATE_WAIT_MS); });
    try {
      if (await Promise.race([attempt, bound]) === TIMED_OUT) log(`tab ${tab.tabId}: tabs.activate unanswered after ${ACTIVATE_WAIT_MS} ms; going ahead without it`);
    } finally { clearTimeout(timer); }
  }

  async function pickWindow(preferred) {
    const normal = (await extension.request('windows.query', {})).filter(w => w.type === 'normal');
    const chosen = normal.find(w => w.id === preferred) ?? normal.find(w => w.focused) ?? normal[0];
    if (chosen) return chosen.id;
    return (await extension.request('windows.create', {focused: false})).id;
  }

  // A tab is going while a close of it is in flight (`attempts` counts them: a failed one withdraws only itself), and
  // once a close of it succeeded or Chrome reported it removed, until a check's own tabs.query no longer lists it
  // (`gone`): a check holding a list taken before the removal still sees the tab go. An id a list lacks is gone for good
  // (Chrome never reuses a tab id within a browser run), so a check prunes `gone` by its list, of the ids it held when
  // it asked (one added since may be a tab created after the list). A Page.close the page's beforeunload refuses
  // succeeds without closing the tab, which then stays going while it lives: at most one New Tab page its window did
  // not need, where expiring it would risk the window. The checks run one at a time, so of tabs a turn's end closes
  // together exactly one opens the New Tab page; each is waited for at most KEEP_WAIT_MS, then its close goes ahead.
  // A MAWS peer's windows are its app's, which decides itself what a window without tabs does.
  const attempts = new Map();           // tabId -> closes in flight
  const gone = new Set();
  const going = tabId => attempts.has(tabId) || gone.has(tabId);
  let keeping = Promise.resolve();
  // Runs `fn` where the window checks run, one at a time with them; the next check waits for it at most KEEP_WAIT_MS.
  function windowsExclusive(fn) {
    const run = keeping.then(fn);
    let timer;
    keeping = Promise.race([run.then(() => {}, () => {}), new Promise(resolve => { timer = setTimeout(resolve, KEEP_WAIT_MS); })])
      .finally(() => clearTimeout(timer));
    return run;
  }
  function closeTab(tabId, close = () => extension.request('tabs.remove', {tabId})) {
    if (cursorPeer) return close();
    attempts.set(tabId, (attempts.get(tabId) ?? 0) + 1);
    const settled = () => { const left = attempts.get(tabId) - 1; if (left) attempts.set(tabId, left); else attempts.delete(tabId); };
    const kept = keeping.then(() => keepWindow(tabId)).catch(() => {});   // a refusal is logged; the close goes ahead
    keeping = kept;
    return kept.then(close).then(result => { gone.add(tabId); settled(); return result; }, error => { settled(); throw error; });
  }
  // An unanswered tabs.query, windows.query or tabs.create would otherwise hold up every later close of every session.
  async function keepWindow(tabId) {
    let timer;
    const bound = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), KEEP_WAIT_MS); });
    try {
      if (await Promise.race([checkWindow(tabId), bound]) === TIMED_OUT) log(`tab ${tabId}: window check unanswered after ${KEEP_WAIT_MS} ms; closing without it`);
    } finally { clearTimeout(timer); }
  }
  async function checkWindow(tabId) {
    const held = [...gone];
    const [tabs, windows] = await Promise.all([extension.request('tabs.query', {}), extension.request('windows.query', {})]);
    const listed = new Set(tabs.map(t => t.id));
    for (const id of held) if (!listed.has(id)) gone.delete(id);
    const windowId = tabs.find(t => t.id === tabId)?.windowId;
    if (windows.find(w => w.id === windowId)?.type !== 'normal') return;
    if (tabs.some(t => t.windowId === windowId && !going(t.id))) return;
    // A window of cua's closes with its last tab while another window of the profile holds a tab (cua's while the
    // session it was opened for lives: clientClosed gives it up after the session's closes).
    if (cuaWindows.has(windowId) && windows.some(w => w.type === 'normal' && w.id !== windowId && tabs.some(t => t.windowId === w.id && !going(t.id)))) {
      log(`window ${windowId} of cua's closes with its last tab ${tabId}`);
      return;
    }
    // The person's from now on, before the New Tab page is asked for: no reuse of it, no activation in it, while that
    // request is on its way. A session's next tab opens a window of its own. The release is sent first (the extension
    // handles messages in order) and waited for after the New Tab page is asked for, so its wait does not spend the
    // close's KEEP_WAIT_MS.
    const releasing = cuaWindows.has(windowId) ? releaseWindow(windowId) : null;
    try { await extension.request('tabs.create', {windowId}); } finally { await releasing; }
    log(`window ${windowId} kept open with a New Tab page: tab ${tabId} was its last`);
  }

  // The tab a CDP command sent to tab `tabId` closes, else null: Page.close on the tab's own debuggee, or
  // Target.closeTarget of a tab's page target (the service's tab.close()).
  async function closedBy(tabId, {method, sessionId, targetId, params}) {
    if (method === 'Page.close') return sessionId == null && targetId == null ? tabId : null;
    if (method !== 'Target.closeTarget' || typeof params?.targetId !== 'string') return null;
    const info = (await extension.request('debugger.getTargets', {}).catch(() => [])).find(t => t.id === params.targetId);
    return info?.type === 'page' && Number.isInteger(info.tabId) ? info.tabId : null;
  }

  // --- the backend methods ------------------------------------------------------------------------------------------

  const handlers = {
    getInfo: () => ({type: 'extension', family: 'chrome', name: 'cua', version: hello.version, capabilities: {browser: [VIEWPORT_CAPABILITY], tab: []},
      metadata: {extensionInstanceId: hello.extensionInstanceId, ...(cursorPeer ? {profileName: hello.profileName} : {})}}),

    ping: () => 'pong',

    // The vendor aims the cursor before a locator action (and swallows any failure of it).
    async moveMouse({tabId, x, y}, s, turn) {
      if (!cursorPeer) return {};
      const tab = ownedTab(s, tabId, 'moveMouse');
      touch(s, tab, turn);
      await extension.request('cursor.move', {tabId, x, y});
      return {};
    },

    async getTabs(params, s) {
      const live = new Map((await extension.request('tabs.query', {})).map(t => [t.id, t]));
      const out = [];
      let stale = false;
      for (const tab of [...s.tabs.values()]) {
        if (tab.state !== 'active') continue;
        const info = live.get(tab.tabId);
        if (!info) { release(s, tab); stale = true; continue; }
        out.push({id: tab.tabId, title: info.title, url: info.url, active: false});
      }
      const activeId = out.some(t => t.id === s.activeTabId) ? s.activeTabId : out[0]?.id;
      for (const t of out) t.active = t.id === activeId;
      if (stale) changed();
      return out;
    },

    async createTab({preferredWindowId}, s, turn) {
      if (s.ended.has(turn)) refuse(turnOver(s, turn));
      // A window of cua's own takes the tab whatever window the service prefers: that is one of the person's.
      const windowId = ownWindows ? null : await pickWindow(preferredWindowId);
      const created = ownWindows ? await createInWindow(s, 'about:blank')
        : await extension.request('tabs.create', {url: 'about:blank', windowId, group: {key: s.id, title: s.title}, guard: true});
      if (s.closed || s.ended.has(turn)) {
        await quiet(closeTab(created.id));
        if (s.closed) await giveUpWindow(s);   // its window answered after the session left: no longer cua's
        refuse(turnOver(s, turn));
      }
      own(s, newTab(created.id, created.windowId ?? windowId, turn, 'created'));
      s.activeTabId = created.id;
      changed();
      return {id: created.id, title: '', url: 'about:blank', active: true};
    },

    async attach({tabId}, s, turn) {
      const tab = ownedTab(s, tabId, 'attach');
      if (tab.canceledByUser) refuse(`Tab ${tabId}: the user canceled debugging; cua does not attach it again`);
      touch(s, tab, turn);
      if (needsDrive(s, tab)) await drive(s, tab);
      // A size set before the turn had a tab goes to the first tab it attaches (another turn's is never applied).
      if (s.pendingViewport?.turn === turn && !tab.viewport) {
        tab.viewport = s.pendingViewport.size;
        s.pendingViewport = null;
      }
      if (tab.attached) {
        if (!tab.viewport) return {};
        // Re-applied, as the ChatGPT extension does; a debuggee Chrome lost without telling us is attached again.
        try { await sendViewport(tab); return {}; } catch (error) { forgetLostDebugger(tab, error); }
      }
      await attachGuarded(tabId, {tabId});
      if (!stillOwned(s, tab)) {
        await quiet(extension.request('debugger.detach', {tabId}).catch(tolerateNotAttached));
        refuse(notPart(s, tabId));
      }
      tab.attached = true;
      changed();
      if (tab.viewport) await sendViewport(tab);
      return {};
    },

    async detach({tabId}, s) {
      const tab = ownedTab(s, tabId, 'detach');
      if (!tab.attached) return {};
      tab.attached = false;
      changed();
      await extension.request('debugger.detach', {tabId}).catch(tolerateNotAttached);
      return {};
    },

    async attachTarget({tabId, targetId}, s, turn) {
      const tab = ownedTab(s, tabId, 'attachTarget');
      if (typeof targetId !== 'string' || !targetId) refuse('attachTarget requires a targetId');
      const holder = targets.get(targetId);
      if (holder !== undefined && holder !== tabId) refuse(owners.get(holder)?.session === s ? `Target ${targetId} belongs to tab ${holder}` : OTHER_SESSION);
      if (tab.canceledByUser) refuse(`Tab ${tabId}: the user canceled debugging; cua does not attach it again`);
      touch(s, tab, turn);
      if (tab.targets.has(targetId)) return {};
      await attachGuarded(tabId, {targetId});
      if (!stillOwned(s, tab)) {
        await quiet(extension.request('debugger.detach', {targetId}).catch(tolerateNotAttached));
        refuse(notPart(s, tabId));
      }
      tab.targets.add(targetId);
      targets.set(targetId, tabId);
      return {};
    },

    async detachTarget({tabId, targetId}, s) {
      const tab = ownedTab(s, tabId, 'detachTarget');
      if (!tab.targets.has(targetId)) return {};
      dropTarget(tab, targetId);
      await extension.request('debugger.detach', {targetId}).catch(tolerateNotAttached);
      return {};
    },

    async executeCdp({target, method, commandParams, timeoutMs, preserveDebuggerOnTimeout}, s, turn) {
      if (typeof method !== 'string') refuse('executeCdp requires a method');
      const {tabId, sessionId, targetId} = target ?? {};
      if (sessionId != null && targetId != null) refuse('CDP target must provide either sessionId or targetId, not both.');
      const tab = ownedTab(s, tabId, 'executeCdp');
      touch(s, tab, turn);
      if (!tab.attached) refuse('Debugger unattached');
      let debuggee = {tabId};
      if (targetId != null) {
        if (!tab.targets.has(targetId)) refuse(`Debugger is not attached to the target with id: ${targetId}.`);
        debuggee = {targetId};
      }
      const limit = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_CDP_TIMEOUT_MS;
      // A close's preflight (closedBy's target lookup, the window check) can outlast the limit: once the caller has been
      // told the command timed out, the send behind it is refused, never dispatched.
      let late = false;
      const send = () => {
        if (late) refuse(`CDP command ${method} timed out before it was sent`);
        return extension.request('debugger.sendCommand', {debuggee, ...(sessionId != null ? {sessionId} : {}), method, params: commandParams ?? {}, timeoutMs: limit});
      };
      const dispatch = () => (method === 'Target.getTargets'
        ? extension.request('debugger.getTargets', {}).then(targetInfos => ({targetInfos}))
        : cursorPeer ? send() : closedBy(tabId, {method, sessionId, targetId, params: commandParams}).then(closes => (closes === null || late ? send() : closeTab(closes, send))));
      // A tab to make the active tab of cua's window first (drive), inside the command's limit; any other is dispatched
      // at once, as it is without a window of cua's.
      const command = needsDrive(s, tab) ? drive(s, tab).then(dispatch) : dispatch();
      let timer;
      const timeout = new Promise((resolve, reject) => { timer = setTimeout(() => { late = true; reject(TIMED_OUT); }, limit); });
      try {
        return await Promise.race([command, timeout]);
      } catch (error) {
        if (error === TIMED_OUT) {
          if (preserveDebuggerOnTimeout !== true && tab.attached) {
            tab.attached = false;
            changed();
            await quiet(extension.request('debugger.detach', {tabId}).catch(tolerateNotAttached));
          }
          refuse(`Timed out after ${limit}ms waiting for CDP command ${method}.`);
        }
        // Chrome lost the debuggee without telling us: forget it, so the service's re-attach really attaches.
        if (targetId == null && /Debugger is not attached/.test(error?.message ?? '') && tab.attached) { tab.attached = false; changed(); }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },

    // The service's commands without a handler of its own (browser-service.mjs executeUnhandledCommand); the ChatGPT
    // extension's wording for one it does not know.
    executeUnhandledCommand(params, s, turn) {
      const handler = Object.hasOwn(unhandled, params.type) ? unhandled[params.type] : null;
      if (!handler) refuse(`cua does not support command "${params.type}".`);
      return handler(params, s, turn);
    },

    async getUserTabs() {
      return (await extension.request('tabs.query', {})).filter(t => !owners.has(t.id))
        .map(({id, title, url}) => ({id, ...(title != null ? {title} : {}), ...(url != null ? {url} : {})}));
    },

    async claimUserTab({tabId}, s, turn) {
      if (!Number.isInteger(tabId)) refuse('claimUserTab requires an integer tabId');
      if (owners.has(tabId) && owners.get(tabId).session !== s) refuse(OTHER_SESSION);
      if (s.ended.has(turn)) refuse(turnOver(s, turn));
      const info = await extension.request('tabs.get', {tabId});
      if (INTERNAL_URL.test(info.url ?? '')) refuse(`Chrome internal tab ${tabId} cannot be claimed`);
      const owner = owners.get(tabId);
      if (owner && owner.session !== s) refuse(OTHER_SESSION);
      if (s.closed || s.ended.has(turn)) refuse(turnOver(s, turn));
      const tab = owner?.tab ?? newTab(tabId, info.windowId, turn, 'claimed');
      if (!owner) own(s, tab);
      if (tab.state === 'handoff') Object.assign(tab, {state: 'active', mark: 'none'});
      touch(s, tab, turn);
      s.activeTabId = tabId;
      changed();
      return {id: tabId, ...(info.title != null ? {title: info.title} : {}), ...(info.url != null ? {url: info.url} : {}), active: true};
    },

    async getCommittedTabUrl({tabId}, s) {
      ownedTab(s, tabId, 'getCommittedTabUrl');
      return (await extension.request('tabs.get', {tabId})).url ?? null;
    },

    markTab({tabId, status: mark}, s, turn) {
      if (!MARKS.has(mark)) refuse('markTab status must be "handoff" or "deliverable"');
      const tab = ownedTab(s, tabId, 'markTab');
      touch(s, tab, turn);
      tab.mark = mark;
      changed();
      return {};
    },

    async nameSession({name}, s) {
      if (typeof name !== 'string' || !name.trim()) refuse('nameSession requires a name');
      s.title = name;
      const windows = new Set([...s.tabs.values()].filter(t => t.origin === 'created').map(t => t.windowId));
      for (const windowId of windows) await extension.request('group.title', {windowId, key: s.id, title: name});
      return {};
    },

    async turnEnded({session_id: sessionId, turn_id: turn}) {
      if (typeof sessionId !== 'string' || typeof turn !== 'string') refuse('turnEnded requires session_id and turn_id');
      const s = sessions.get(sessionId);
      if (!s) return {};
      s.seen.add(turn);
      s.ended.add(turn);
      await endTurn(s, turn);
      return {};
    },
  };

  // --- what the extension tells the host ----------------------------------------------------------------------------

  function ownerOf(debuggee) {
    const targetId = debuggee?.targetId;
    const tabId = targetId !== undefined ? targets.get(targetId) : debuggee?.tabId;
    const owner = owners.get(tabId);
    if (!owner || owner.tab.state !== 'active') return null;
    if (targetId === undefined && !owner.tab.attached) return null;
    return {...owner, tabId, targetId};
  }

  function tell(s, method, params) {
    try {
      s.client?.notify(method, params);
      traceSession(s, 'notification', method, params, {ok: true});
    } catch (error) {
      traceSession(s, 'notification', method, params, {ok: false});
      log(`notify ${method} to session ${s.id} failed: ${error.message}`);
    }
  }

  // What every client with a session is told (a download belongs to no session the host can name).
  function tellAll(method, params) {
    for (const client of new Set([...sessions.values()].map(s => s.client))) {
      let ok = true;
      try { client.notify(method, params); } catch (error) { ok = false; log(`notify ${method} failed: ${error.message}`); }
      for (const s of sessions.values()) if (s.client === client) traceSession(s, 'notification', method, params, {ok});
    }
  }

  // The service's status for Chrome's download state: a change without a state keeps the download in progress (a
  // filename arriving); interrupted is the user's cancel or a failure (chrome.downloads.InterruptReason).
  function downloadStatus({state, error}) {
    if (state === 'complete') return 'complete';
    if (state === 'interrupted') return error === 'USER_CANCELED' ? 'canceled' : 'failed';
    return 'in_progress';
  }

  const notifications = {
    'debugger.event'({debuggee, sessionId, method, params}) {
      const o = ownerOf(debuggee);
      if (!o) return;
      tell(o.session, 'onCDPEvent', {source: {tabId: o.tabId, ...(sessionId ? {sessionId} : {}), ...(o.targetId !== undefined ? {targetId: o.targetId} : {})}, method, params});
    },
    'debugger.detached'({debuggee, reason}) {
      const o = ownerOf(debuggee);
      if (!o) return;
      if (o.targetId !== undefined) dropTarget(o.tab, o.targetId); else o.tab.attached = false;
      if (reason === 'canceled_by_user') o.tab.canceledByUser = true;
      changed();
      tell(o.session, 'onCDPDetach', {tabId: o.tabId, ...(o.targetId !== undefined ? {targetId: o.targetId} : {}), reason});
    },
    // Chrome's account of a window's active tab (the person's selection included): what the session's window has.
    'tabs.activated'({tabId, windowId}) {
      if (!ownWindows || !Number.isInteger(windowId)) return;
      activations.delete(windowId);         // kept in report order; the oldest window's entry goes first
      activations.set(windowId, {tabId, seq: ++reports});
      if (activations.size > 64) activations.delete(activations.keys().next().value);
    },
    'tabs.removed'({tabId}) {
      if (!cursorPeer) gone.add(tabId);
      const owner = owners.get(tabId);
      if (!owner) return;
      release(owner.session, owner.tab);
      changed();
    },
    // Chrome's download items as the extension reports them (while it holds a debuggee), in the service's shape: the
    // id as a string, the url the download ended at, the filename Chrome has settled on so far (its full path once
    // known). A change of a download that began unreported is dropped: the service never saw its start.
    'downloads.created'({id, url, finalUrl, filename}) {
      if (id == null) return;
      const d = {filename: typeof filename === 'string' ? filename : '', url: typeof finalUrl === 'string' && finalUrl ? finalUrl : (typeof url === 'string' ? url : '')};
      downloads.set(id, d);
      tellAll('onDownloadChange', {id: String(id), filename: d.filename, url: d.url, status: 'started'});
    },
    'downloads.changed'({id, filename, finalUrl, state, error}) {
      const d = downloads.get(id);
      if (!d) return;
      if (typeof filename === 'string') d.filename = filename;
      if (typeof finalUrl === 'string' && finalUrl) d.url = finalUrl;
      const status = downloadStatus({state, error});
      if (status !== 'in_progress') downloads.delete(id);
      tellAll('onDownloadChange', {id: String(id), filename: d.filename, url: d.url, status});
    },
    // A guarded page opening a URL: the session whose current turn owns the opener takes it as a created tab, the turn's
    // active one, as if the agent had created it; anything else (the turn is over, the opener was released) is dropped.
    async 'tabs.popup'({openerTabId, url}) {
      const owner = owners.get(openerTabId);
      const s = owner?.session, turn = owner?.tab.turnId;
      const live = () => owners.get(openerTabId)?.tab === owner.tab && owner.tab.state === 'active' && !s.closed && turn === s.turn && !s.ended.has(turn);
      if (!owner || !live() || typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
        log(`popup from tab ${openerTabId} dropped: no current turn owns the tab`);
        return;
      }
      // In a window of cua's own the popup opens there, without its opener, which may be in another window.
      const created = ownWindows ? await createInWindow(s, url)
        : await extension.request('tabs.create', {url, openerTabId, group: {key: s.id, title: s.title}, guard: true});
      if (!live()) {
        await quiet(closeTab(created.id));
        if (s.closed) await giveUpWindow(s);
        return;
      }
      own(s, newTab(created.id, created.windowId, turn, 'created'));
      s.activeTabId = created.id;
      changed();
      log(`session ${s.id} took popup tab ${created.id} from tab ${openerTabId}`);
    },
    // A MAWS peer honoured a leased tab's window.open: the child is a tab already (about:blank included), announced by
    // id. The session whose current turn owns the opener owns it as a tab that turn created, its active one; otherwise it
    // stays the person's.
    'tabs.adopted'({openerTabId, tabId, url}) {
      const owner = owners.get(openerTabId);
      const s = owner?.session, turn = owner?.tab.turnId;
      const live = owner && owner.tab.state === 'active' && !s.closed && turn === s.turn && !s.ended.has(turn);
      if (!live || !Number.isInteger(tabId)) {
        log(`adopted tab ${tabId} from tab ${openerTabId} left to the person: no current turn owns the opener`);
        return;
      }
      if (owners.has(tabId)) { log(`adopted tab ${tabId} from tab ${openerTabId} is owned already`); return; }
      own(s, newTab(tabId, owner.tab.windowId, turn, 'created'));
      s.activeTabId = tabId;
      changed();
      log(`session ${s.id} adopted tab ${tabId} from tab ${openerTabId}`);
    },
  };

  if (ownWindows) log(`the tabs sessions create open in windows of cua's own (macOS, extension ${hello.version})`);
  changed();
  return {
    methods: Object.keys(handlers),
    async handleBackendRequest(client, {method, params}) {
      const p = params ?? {};
      let s = sessions.get(p.session_id);
      const started = performance.now();
      try {
        const handler = Object.hasOwn(handlers, method) ? handlers[method] : null;
        if (!handler) refuse(NO_HANDLER(method), -1);
        if (!SESSION_EXEMPT.has(method)) {
          if (typeof p.session_id !== 'string' || typeof p.turn_id !== 'string') refuse(`${method} requires session_id and turn_id`);
          s = sessionFor(client, p.session_id, p.turn_id);
        }
        const value = await handler(p, s, p.turn_id);
        traceSession(s, 'request', method, p, {ms: performance.now() - started, ok: true});
        return value;
      } catch (error) {
        traceSession(s, 'request', method, p, {ms: performance.now() - started, ok: false,
          ...(typeof error.code === 'number' ? {code: error.code} : {})});
        throw error;
      }
    },
    async clientClosed(client) {
      await Promise.all([...sessions.values()].filter(s => s.client === client).map(async s => {
        s.closed = true;
        sessions.delete(s.id);
        for (const turn of new Set([...s.tabs.values()].filter(t => t.state === 'active').map(t => t.turnId))) await endTurn(s, turn);
        for (const tab of [...s.tabs.values()]) {
          release(s, tab);
          if (tab.origin === 'created') await quiet(extension.request('tabs.ungroup', {tabId: tab.tabId}));
        }
        // Its closes done, a window of the session's that survives them is the person's (it holds their tabs or the
        // session's released ones): no later close takes it without the New Tab page.
        await giveUpWindow(s);
        changed();
        log(`session ${s.id} closed with its client`);
      }));
    },
    // Resolves when the notification has been handled (tests await it; the program does not).
    async onExtensionNotification({method, params}) {
      if (!Object.hasOwn(notifications, method)) return;
      try { await notifications[method](params ?? {}); } catch (error) { log(`extension notification ${method} failed: ${error?.message ?? error}`); }
    },
    extensionClosed() {
      closed = true;
      for (const s of sessions.values()) s.closed = true;
      sessions.clear();
      owners.clear();
      targets.clear();
      cuaWindows.clear();
    },
    status,
  };
}

// --- the program ----------------------------------------------------------------------------------------------------

// A socket file with a listener behind it is live; one refusing (or not a socket) is stale and removed. A listener that
// neither accepts nor refuses within the bound counts as live: it is never stolen.
function socketIsLive(path) {
  if (!existsSync(path)) return Promise.resolve(false);
  return new Promise(resolve => {
    const socket = connect(path);
    const done = live => { clearTimeout(timer); socket.destroy(); if (!live) rmSync(path, {force: true}); resolve(live); };
    const timer = setTimeout(() => done(true), LIVE_PROBE_MS);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

const listen = (server, path) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(path, () => { server.off('error', reject); resolve(); });
});

// The program's main, over any stream pair: waits for the extension's hello, listens at $CUA_HOME/chrome/b/<name>.sock,
// serves socket clients until the native port closes, then cleans up and resolves {code, reason}. It refuses (code 1,
// a `hostRefused {code, message}` notification to the extension) a hello of another protocol major
// (protocol_mismatch), one without an instance id (hello_invalid), and a socket another host serves (already_served).
// A client-mode host (`socketName`, src/chrome/client-mode.mjs: the stream pair is a socket cua connected to a MAWS
// backend) has its name before any hello: it listens at $CUA_HOME/chrome/m/<socketName>.sock, and its status file
// (chrome/b) and log (chrome/logs, appended across reconnects) take the same name. `onListening({hello, socketPath})` is
// told once the socket accepts clients.
// `authorize` ({peerCheck, check(socket)}, src/chrome/client-mode.mjs relayAuthorizer) checks each client before
// anything of it is read (docs/doperpowers/specs/2026-10-09-maws-socket-peer-auth-design.md): the socket is accepted
// paused, and a refusal ({reason, pid}) destroys it and logs one line with the pid and the reason. Without it (the
// Chrome route, whose vendor client is not this process's descendant) every client is served as it connects.
export async function runHost({stdin, stdout, env = process.env, home = env.CUA_HOME, pid = process.pid, captureProcessErrors = false,
  socketName = null, onListening = () => {}, authorize = null}) {
  if (!home) return {code: 2, reason: 'home_missing', message: 'CUA_HOME is not set; the launcher `cua chrome register` writes sets it'};
  const backends = backendDir(home), logs = logDir(home);
  const listenDir = socketName ? clientModeDir(home) : backends;
  mkdirSync(backends, {recursive: true, mode: 0o700});
  mkdirSync(listenDir, {recursive: true, mode: 0o700});
  mkdirSync(logs, {recursive: true, mode: 0o700});
  let logPath = join(logs, `${socketName ?? pid}.log`);
  const logFd = openSync(logPath, socketName ? 'a' : 'w', 0o600);
  const log = line => { try { writeSync(logFd, `${new Date().toISOString()} ${line}\n`); } catch {} };
  log(`start pid=${pid} node=${process.version}`);
  if (captureProcessErrors) {
    const fatal = error => { log(`fatal: ${error?.stack ?? error}`); process.exit(1); };
    process.on('uncaughtException', fatal);
    process.on('unhandledRejection', fatal);
  }

  let host = null;
  let portClosed;
  const closedPort = new Promise(resolve => { portClosed = resolve; });
  let gotHello;
  const helloSeen = new Promise(resolve => { gotHello = resolve; });
  const forward = method => params => host?.onExtensionNotification({method, params});
  const extension = createPeer({
    send: bytes => { if (!stdout.destroyed && !stdout.writableEnded) stdout.write(bytes); },
    maxFrameBytes: MAX_TO_EXTENSION_BYTES,
    onError: (error, method) => log(`extension notification ${method} failed: ${error?.stack ?? error}`),
    handlers: {hello: params => gotHello(params), 'debugger.event': forward('debugger.event'), 'debugger.detached': forward('debugger.detached'),
      'tabs.removed': forward('tabs.removed'), 'tabs.updated': forward('tabs.updated'), 'tabs.popup': forward('tabs.popup'), 'tabs.adopted': forward('tabs.adopted'),
      'tabs.activated': forward('tabs.activated'),
      'downloads.created': forward('downloads.created'), 'downloads.changed': forward('downloads.changed')},
  });
  const push = frameDecoder(MAX_FROM_EXTENSION_BYTES);
  stdin.on('data', chunk => {
    let messages;
    try { messages = push(chunk); } catch (error) { log(`extension frame error: ${error.message}`); portClosed('frame_error'); return; }
    for (const message of messages) extension.receive(message);
  });
  stdin.once('end', () => portClosed('end'));
  stdin.once('close', () => portClosed('close'));
  stdin.on('error', error => { log(`stdin error: ${error.message}`); portClosed('stdin_error'); });
  stdout.on('error', error => { log(`stdout error: ${error.message}`); portClosed('stdout_error'); });

  const finish = (code, reason) => { log(`exit ${code} (${reason})`); try { closeSync(logFd); } catch {} return {code, reason, logPath}; };
  const refuseExtension = async (code, message) => {
    log(`refused ${code}: ${message}`);
    try { extension.notify('hostRefused', {code, message}); } catch {}
    await new Promise(resolve => (stdout.destroyed || stdout.writableEnded ? resolve() : stdout.write(Buffer.alloc(0), resolve)));
    return finish(1, code);
  };

  const first = await Promise.race([helloSeen.then(hello => ({hello})), closedPort.then(reason => ({reason}))]);
  if (!first.hello) return finish(1, 'port_closed_before_hello');
  const hello = first.hello;
  if (typeof hello.extensionInstanceId !== 'string' || !hello.extensionInstanceId) return await refuseExtension('hello_invalid', 'hello carries no extensionInstanceId');
  if (Math.trunc(Number(hello.protocolVersion)) !== PROTOCOL_VERSION)
    return await refuseExtension('protocol_mismatch', `the extension speaks protocol ${hello.protocolVersion}; this host speaks ${PROTOCOL_VERSION}`);

  const name = socketName ?? socketNameFor(hello.extensionInstanceId);
  log(`hello instance=${hello.extensionInstanceId} version=${hello.version} protocol=${hello.protocolVersion} socket=${name}`);
  const socketPath = join(listenDir, `${name}.sock`);
  if (await socketIsLive(socketPath)) return await refuseExtension('already_served', `another host serves ${socketPath}`);

  const sockets = new Set();
  const server = createServer({pauseOnConnect: authorize !== null}, socket => {
    if (authorize) {
      const refusal = authorize.check(socket);
      if (refusal) {
        log(`relay ${name}: refused peer${refusal.pid === null ? '' : ` pid ${refusal.pid}`} (${refusal.reason})`
          + (refusal.reason === 'module_unavailable' ? '; run scripts/build-peer-auth.sh' : ''));
        socket.destroy();
        return;
      }
    }
    sockets.add(socket);
    const client = {notify: (method, params) => peer.notify(method, params)};
    const peer = createPeer({
      send: bytes => { if (!socket.destroyed) socket.write(bytes); },
      onError: (error, method) => log(`client notification ${method} failed: ${error?.message ?? error}`),
      handlers: Object.fromEntries(host.methods.map(method => [method, params => host.handleBackendRequest(client, {method, params})])),
    });
    const decode = frameDecoder();
    socket.on('data', chunk => {
      try { for (const message of decode(chunk)) peer.receive(message); } catch (error) { log(`client frame error: ${error.message}`); socket.destroy(); }
    });
    socket.on('error', () => {});
    socket.once('close', () => {
      sockets.delete(socket);
      peer.close('client closed');
      host.clientClosed(client).catch(error => log(`client cleanup failed: ${error.message}`));
    });
    if (authorize) socket.resume();
  });
  try {
    await listen(server, socketPath);
  } catch (error) {
    if (error.code === 'EADDRINUSE') return await refuseExtension('already_served', `another host serves ${socketPath}`);
    return await refuseExtension('listen_failed', `cannot listen at ${socketPath}: ${error.message}`);
  }
  chmodSync(socketPath, 0o600);
  // Connections are accepted from the next turn on; the host exists before the first one arrives.
  host = createHost({extension, hello, home, log, pid, statusName: name, peerCheck: authorize?.peerCheck ?? 'off'});
  // The log takes the profile's name only now: a host refused above never replaces the serving host's log. The previous
  // host's log stays beside it as <name>.prev.log: how that host ended is what a profile found not live asks.
  if (!socketName) {
    const named = join(logs, `${name}.log`);
    try { renameSync(named, join(logs, `${name}.prev.log`)); } catch {}
    try { renameSync(logPath, named); logPath = named; } catch (error) { log(`log rename failed: ${error.message}`); }
  }
  log(`listening ${socketPath}`);
  onListening({hello, socketPath});

  const reason = await closedPort;
  log(`native port closed (${reason})`);
  extension.close('extension disconnected');
  host.extensionClosed();
  await new Promise(resolve => setImmediate(resolve));       // refused requests' replies reach their clients
  // The status file goes first, then close() unlinks the socket path at once (libuv) while waiting for clients: from
  // then on a successor may take the path, so nothing at it is removed after this point.
  rmSync(join(backends, `${name}.json`), {force: true});
  for (const socket of sockets) socket.end();
  const ended = new Promise(resolve => server.close(resolve));
  const forced = setTimeout(() => { for (const socket of sockets) socket.destroy(); }, 1000);
  await ended;
  clearTimeout(forced);
  return finish(0, 'port_closed');
}

async function main() {
  const result = await runHost({stdin: process.stdin, stdout: process.stdout, env: process.env, captureProcessErrors: true});
  if (result.reason === 'home_missing') process.stderr.write(`cua host: home_missing: ${result.message}\n`);
  process.exit(result.code);
}

const invoked = process.argv[1] && (() => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (invoked) main();
