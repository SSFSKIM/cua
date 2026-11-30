// A fake cua extension: the extension protocol's primitives (spec, Interfaces and Dependencies, "The extension
// protocol") over synthetic Chrome state, for the host's tests and the H1 vendor probe. No Chrome is involved: windows,
// tabs, tab groups, debuggees and CDP answers are made up here. Chrome's errors use the documented wordings
// (chrome.tabs: "No tab with id: N."; chrome.debugger: "No tab with given id N.", "Cannot access a chrome:// URL",
// "Debugger is not attached to the tab with id: N."). As the real extension, an attach of a debuggee it already holds
// answers {alreadyHeld: true} (Chromium refuses only the holder's second attach, which the extension adopts; DevTools and
// other extensions attach alongside, so there is no foreign refusal). Another extension's frame in a tab
// (`addForeignFrame`) makes Chrome detach the tab and refuse attaching it ("Cannot access a chrome-extension:// URL of
// different extension") until a tabs.guard sweep removes it; a frame can survive a number of sweeps (`sticky`), as one
// re-inserted by its extension does. As in Chrome, a window closes with its last tab (`lastTabClosesWindow: false`
// keeps it, for a peer whose windows are not Chrome's), and a new window opens on a New Tab page.
//
// Two wirings: `api` ({request(method, params)}, answered on a later turn) plugs straight into createHost, with
// `onNotify` receiving the extension's notifications; `connect({toHost, fromHost})` speaks real native-messaging
// frames to a host's stdin/stdout through src/chrome/protocol.mjs and says hello first, as the extension does.
import {randomUUID} from 'node:crypto';
import {createPeer, frameDecoder} from '../../src/chrome/protocol.mjs';

const later = () => new Promise(resolve => setImmediate(resolve));
const keyOf = debuggee => (debuggee?.targetId !== undefined ? `target:${debuggee.targetId}` : `tab:${debuggee?.tabId}`);
const debuggeeOf = key => (key.startsWith('target:') ? {targetId: key.slice(7)} : {tabId: Number(key.slice(4))});

// The default CDP answers: Runtime.evaluate returns its expression as a string value (so a round trip is visible);
// Target.attachedToTarget is never invented. Everything else answers {}.
export function defaultCdp({method, params}) {
  if (method === 'Runtime.evaluate') return {result: {type: 'string', value: `fake-evaluated:${params?.expression ?? ''}`}};
  return {};
}

// `extraPrimitives` adds primitives another peer serves (the fake MAWS peer's cursor.move); `helloFields` adds fields to
// its hello (profileName, a peer's own extensionId).
export function createFakeCuaExtension({instanceId = randomUUID(), version = '0.1.0', protocolVersion = 1,
  windows = [{id: 1, focused: true, type: 'normal'}], tabs = [], cdp = defaultCdp, extraPrimitives = {}, helloFields = {},
  lastTabClosesWindow = true, newWindowTab = true,
  displays = [{id: '1', isPrimary: true, bounds: {left: 0, top: 0, width: 1512, height: 982}, workArea: {left: 0, top: 37, width: 1512, height: 870}}]} = {}) {
  let nextTabId = 100;
  let nextWindowId = 50;
  let nextGroupId = 900;
  let connected = true;
  const state = {
    windows: new Map(windows.map(w => [w.id, {...w}])),
    tabs: new Map(),
    groups: new Map(),          // groupId -> {id, windowId, key, title}
    held: new Set(),            // debuggee keys this extension holds
    guarded: new Set(),         // tabIds the host asked to guard
    foreign: new Map(),         // tabId -> [{extensionId, sticky}] other extensions' frames in the tab
  };
  const calls = [];             // every primitive the host asked for: {method, params}
  const hold = new Map();       // CDP method -> pending resolvers: never answered while held
  const stalled = new Set();    // primitives that never answer (a page whose open dialog blocks chrome.scripting)
  const holding = new Map();    // primitive -> pending resolvers: each asked one runs when released
  let onNotify = () => {};

  function addTab({windowId = [...state.windows.keys()][0], url = 'https://user.fixture.invalid/', title = 'User tab', active = false} = {}) {
    const id = nextTabId++;
    state.tabs.set(id, {id, windowId, url, title, active, groupId: -1, status: 'complete'});
    return state.tabs.get(id);
  }
  for (const t of tabs) addTab(t);

  const tabOr = (tabId, message) => { const tab = state.tabs.get(tabId); if (!tab) throw new Error(message); return tab; };
  function groupFor(windowId, key, title) {
    for (const g of state.groups.values()) if (g.windowId === windowId && g.key === key) return g;
    const g = {id: nextGroupId++, windowId, key, title};
    state.groups.set(g.id, g);
    return g;
  }
  function requireDebuggee(debuggee) {
    if (debuggee?.targetId !== undefined) {
      const [tabId] = String(debuggee.targetId).match(/^T-(\d+)/)?.slice(1).map(Number) ?? [];
      if (!state.tabs.has(tabId)) throw new Error(`No target with given id ${debuggee.targetId}.`);
    } else tabOr(debuggee?.tabId, `No tab with given id ${debuggee?.tabId}.`);
  }
  const notAttached = debuggee => (debuggee?.targetId !== undefined
    ? `Debugger is not attached to the target with id: ${debuggee.targetId}.`
    : `Debugger is not attached to the tab with id: ${debuggee?.tabId}.`);

  const primitives = {
    'tabs.query': () => [...state.tabs.values()].map(({id, windowId, url, title, active, groupId}) => ({id, windowId, url, title, active, groupId})),
    'tabs.create': ({url = 'about:blank', windowId, group, openerTabId, guard}) => {
      const w = windowId ?? (openerTabId !== undefined ? tabOr(openerTabId, `No tab with id: ${openerTabId}.`).windowId : undefined);
      if (!state.windows.has(w)) throw new Error(`No window with id: ${w}.`);
      const tab = addTab({windowId: w, url, title: '', active: false});
      if (openerTabId !== undefined) tab.openerTabId = openerTabId;
      if (group) tab.groupId = groupFor(w, group.key, group.title).id;
      if (guard === true) state.guarded.add(tab.id);
      return {id: tab.id, windowId: w};
    },
    'tabs.guard': ({tabId}) => {
      tabOr(tabId, `No tab with id: ${tabId}.`);
      state.guarded.add(tabId);
      const frames = state.foreign.get(tabId) ?? [];
      const left = frames.filter(f => f.sticky-- > 0);
      state.foreign.set(tabId, left);
      return {frames: 1, blanked: frames.length};
    },
    'tabs.unguard': ({tabId}) => { state.guarded.delete(tabId); return {}; },
    // As the extension's: the tab's window checked, then the tab selected in that window, and Chrome's onActivated
    // reported for it.
    'tabs.activate': ({tabId, windowId}) => {
      const tab = tabOr(tabId, `No tab with id: ${tabId}.`);
      if (tab.windowId !== windowId) return {active: false, windowId: tab.windowId};
      select(tabId);
      return {active: true};
    },
    'tabs.remove': ({tabId}) => {
      tabOr(tabId, `No tab with id: ${tabId}.`);
      removeTab(tabId);
      return {};
    },
    'tabs.get': ({tabId}) => {
      const {id, windowId, url, title, status} = tabOr(tabId, `No tab with id: ${tabId}.`);
      return {id, windowId, url, title, status};
    },
    'tabs.ungroup': ({tabId}) => { tabOr(tabId, `No tab with id: ${tabId}.`).groupId = -1; return {}; },
    'group.title': ({windowId, key, title}) => {
      for (const g of state.groups.values()) if (g.windowId === windowId && g.key === key) g.title = title;
      return {};
    },
    // chrome.system.display.getInfo(): each display's id, whether primary, bounds and work area (less the menu bar and
    // the Dock), in DIPs.
    'displays.query': () => displays.map(d => structuredClone(d)),
    'windows.query': () => [...state.windows.values()].map(({id, focused, type}) => ({id, focused, type})),
    // As Chrome's, a new window opens on a New Tab page, its active tab (`newWindowTab: false`: a peer's window opens
    // empty).
    // As Chrome's, the window opens on its first tab: `url`, else a New Tab page; that tab grouped and guarded as
    // tabs.create's are. -> {id, tabId}
    'windows.create': ({focused = false, url, group, guard, left, top, width, height}) => {
      const id = nextWindowId++;
      state.windows.set(id, {id, focused, type: 'normal', ...(left !== undefined ? {left, top, width, height} : {})});
      if (!newWindowTab) return {id};
      const tab = addTab({windowId: id, url: url ?? 'chrome://newtab/', title: url == null ? 'New Tab' : '', active: true});
      if (group) tab.groupId = groupFor(id, group.key, group.title).id;
      if (guard === true) state.guarded.add(tab.id);
      return {id, tabId: tab.id};
    },
    'debugger.attach': debuggee => {
      requireDebuggee(debuggee);
      const key = keyOf(debuggee);
      if (state.held.has(key)) return {alreadyHeld: true};
      if (debuggee?.tabId !== undefined && state.tabs.get(debuggee.tabId).url.startsWith('chrome://')) throw new Error('Cannot access a chrome:// URL');
      const tabId = debuggee?.tabId ?? Number(String(debuggee.targetId).match(/^T-(\d+)/)[1]);
      if (state.foreign.get(tabId)?.length) throw new Error('Cannot access a chrome-extension:// URL of different extension');
      state.held.add(key);
      return {alreadyHeld: false};
    },
    'debugger.detach': debuggee => {
      if (!state.held.delete(keyOf(debuggee))) throw new Error(notAttached(debuggee));
      return {};
    },
    'debugger.sendCommand': async ({debuggee, sessionId, method, params}) => {
      if (!state.held.has(keyOf(debuggee))) throw new Error(notAttached(debuggee));
      if (hold.has(method)) return await new Promise(resolve => hold.get(method).push(resolve));
      return cdp({debuggee, sessionId, method, params});
    },
    'debugger.getTargets': () => [...state.tabs.values()].map(t => ({type: 'page', id: `T-${t.id}`, tabId: t.id, attached: state.held.has(`tab:${t.id}`), title: t.title, url: t.url})),
    held: () => [...state.held].map(debuggeeOf),
    ...extraPrimitives,
  };

  // The tab becomes its window's active tab, reported as Chrome's tabs.onActivated is.
  function select(tabId) {
    const tab = state.tabs.get(tabId);
    if (tab.active) return;
    for (const t of state.tabs.values()) if (t.windowId === tab.windowId) t.active = t.id === tabId;
    emit('tabs.activated', {tabId, windowId: tab.windowId});
  }

  function removeTab(tabId) {
    for (const key of [...state.held]) {
      const d = debuggeeOf(key);
      if (d.tabId === tabId || String(d.targetId ?? '').startsWith(`T-${tabId}-`)) { state.held.delete(key); emit('debugger.detached', {debuggee: d, reason: 'target_closed'}); }
    }
    const windowId = state.tabs.get(tabId)?.windowId, wasActive = state.tabs.get(tabId)?.active;
    state.tabs.delete(tabId);
    // Chrome activates another tab of the window when its active tab goes.
    const next = wasActive ? [...state.tabs.values()].filter(t => t.windowId === windowId).at(-1) : null;
    if (next) { next.active = true; emit('tabs.activated', {tabId: next.id, windowId}); }
    state.guarded.delete(tabId);
    if (lastTabClosesWindow && ![...state.tabs.values()].some(t => t.windowId === windowId)) state.windows.delete(windowId);
    emit('tabs.removed', {tabId});
  }

  function emit(method, params) { if (connected) onNotify(method, params); }

  async function handle(method, params = {}) {
    calls.push({method, params});
    await later();
    if (!connected) throw new Error('extension disconnected');
    const primitive = Object.hasOwn(primitives, method) ? primitives[method] : null;
    if (!primitive) throw Object.assign(new Error(`No handler registered for method: ${method}`), {code: -1});
    if (stalled.has(method)) return await new Promise(() => {});
    if (holding.has(method)) await new Promise(resolve => holding.get(method).push(resolve));
    return await primitive(params);
  }

  const hello = () => ({extensionId: 'jkejaaijdfpohkdhankllbekkhmnippb', extensionInstanceId: instanceId, version, protocolVersion, ...helloFields});

  return {
    instanceId, version, state, calls, hello,
    api: {request: handle},
    // A notification of the extension's own, as a peer built on this fake sends it (tabs.adopted, say).
    emit,
    set onNotify(fn) { onNotify = fn; },
    addTab,
    addWindow({focused = false, type = 'normal'} = {}) { const id = nextWindowId++; state.windows.set(id, {id, focused, type}); return id; },
    // Browser-side happenings a test drives.
    cdpEvent(debuggee, method, params, sessionId) {
      if (state.held.has(keyOf(debuggee))) emit('debugger.event', {debuggee, ...(sessionId ? {sessionId} : {}), method, params});
    },
    userCancel(debuggee) {
      if (state.held.delete(keyOf(debuggee))) emit('debugger.detached', {debuggee, reason: 'canceled_by_user'});
    },
    userCloseTab(tabId) { if (state.tabs.has(tabId)) removeTab(tabId); },
    // The user selects a tab in its window.
    userSelectTab(tabId) { select(tabId); },
    // Another extension draws a frame into the tab: Chrome detaches every debuggee of the tab.
    addForeignFrame(tabId, {extensionId = 'pejdijmoenmkgeppbflobdenhhabjlaj', sticky = 0} = {}) {
      state.foreign.set(tabId, [...(state.foreign.get(tabId) ?? []), {extensionId, sticky}]);
      for (const key of [...state.held]) {
        const d = debuggeeOf(key);
        if (d.tabId === tabId || String(d.targetId ?? '').startsWith(`T-${tabId}-`)) { state.held.delete(key); emit('debugger.detached', {debuggee: d, reason: 'target_closed'}); }
      }
    },
    // A guarded page asking for a popup (the extension's page guard), as the extension tells the host.
    popup(openerTabId, url) { if (state.guarded.has(openerTabId)) emit('tabs.popup', {openerTabId, url}); },
    // Chrome creating a download and changing one, reported (as the extension does) only while a debuggee is held;
    // the fields are the ones the extension forwards from the DownloadItem and the onChanged delta's `current`s.
    downloadCreated(item) { if (state.held.size) emit('downloads.created', {...item}); },
    downloadChanged(id, delta) { if (state.held.size) emit('downloads.changed', {id, ...delta}); },
    holdCdp(method) { hold.set(method, []); },
    // Primitives of `method` are asked but never answer from now on.
    stall(method) { stalled.add(method); },
    releaseCdp(method, result = {}) { for (const resolve of hold.get(method) ?? []) resolve(result); hold.delete(method); },
    // Primitives of `method` are asked but answer only once released: each then runs on the state of that moment.
    hold(method) { holding.set(method, []); },
    release(method) { for (const resolve of holding.get(method) ?? []) resolve(); holding.delete(method); },
    // The native port, as the real extension holds it: hello first, then requests answered and notifications sent.
    connect({toHost, fromHost, sendHello = true, helloParams}) {
      const received = [];
      const peer = createPeer({send: bytes => { if (!toHost.destroyed && !toHost.writableEnded) toHost.write(bytes); },
        handlers: Object.fromEntries(Object.keys(primitives).map(m => [m, params => handle(m, params)]))});
      const push = frameDecoder();
      fromHost.on('data', chunk => { for (const m of push(chunk)) { received.push(m); peer.receive(m); } });
      onNotify = (method, params) => { try { peer.notify(method, params); } catch {} };
      if (sendHello) peer.notify('hello', helloParams ?? hello());
      return {
        peer, received,
        // The port dropping: the extension stops answering and the host's stdin ends.
        disconnect() { connected = false; peer.close('port closed'); if (!toHost.writableEnded) toHost.end(); },
      };
    },
    disconnect() { connected = false; },
  };
}
