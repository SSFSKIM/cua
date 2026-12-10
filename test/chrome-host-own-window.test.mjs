// #626 (ruling 1314): on macOS, with an extension that offers tabs.activate (0.4.0 and later), the tabs a session
// creates open in a Chrome window of cua's own, opened unfocused at the session's first created tab, the driven tab
// being its active tab, closed with the session's last tab there. The person's windows and the tabs cua claims get no
// placement request; Linux, an older extension and a MAWS peer keep today's placement (test/chrome-host.test.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ACTIVATE_WAIT_MS, createHost} from '../src/chrome/host.mjs';
import {createFakeCuaExtension} from './helpers/fake-cua-extension.mjs';
import {createChromeStub} from './helpers/chrome-stub.mjs';

const settle = () => new Promise(r => setImmediate(r));

// `wrap(request)` -> request: the extension as the host sees it, for a test that interleaves something with a primitive.
function setup({platform = 'darwin', version = '0.4.0', wrap = request => request, ...options} = {}) {
  const ext = createFakeCuaExtension({version, ...options});
  const logs = [];
  const host = createHost({extension: {request: wrap(ext.api.request)}, hello: ext.hello(), home: null, log: line => logs.push(line), platform});
  ext.onNotify = (method, params) => host.onExtensionNotification({method, params});
  const client = () => ({notify() {}});
  const session = (c, sessionId, turn = 't1') => {
    const s = {
      turn,
      call: (method, params = {}) => host.handleBackendRequest(c, {method, params: {...params, session_id: sessionId, turn_id: s.turn, session_context: 'live'}}),
      end: (turnId = s.turn) => host.handleBackendRequest(c, {method: 'turnEnded', params: {session_id: sessionId, turn_id: turnId}}),
    };
    return s;
  };
  const sent = method => ext.calls.filter(x => x.method === method).map(x => x.params);
  // Every request that places, activates, opens or closes a tab or window, in order.
  const placing = () => ext.calls.filter(x => ['windows.create', 'tabs.create', 'tabs.activate', 'tabs.remove'].includes(x.method));
  return {ext, host, client, session, sent, placing, logs};
}

// The person's Chrome: their focused window 1 with their active tab.
const personal = () => ({windows: [{id: 1, focused: true, type: 'normal'}], tabs: [{windowId: 1, title: 'Mine', active: true}]});
const activeIn = (ext, windowId) => [...ext.state.tabs.values()].filter(t => t.windowId === windowId && t.active).map(t => t.id);

test('the session\'s first created tab is the first tab of cua\'s window, opened unfocused; later tabs reuse the window', async () => {
  const {ext, client, session, sent, logs} = setup(personal());
  const mine = [...ext.state.tabs.keys()][0];
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {preferredWindowId: 1});
  assert.deepEqual(sent('windows.create'), [{focused: false, url: 'about:blank', group: {key: 'sA', title: 'cua'}, guard: true}]);
  const win = ext.state.tabs.get(t1.id).windowId;
  assert.notEqual(win, 1, 'not the person\'s window, even when it is the preferred one');
  assert.equal(ext.state.windows.get(win).focused, false);
  assert.deepEqual([...ext.state.tabs.values()].filter(t => t.windowId === win).map(t => t.id), [t1.id], 'no placeholder tab');
  assert.deepEqual(activeIn(ext, win), [t1.id]);
  assert.deepEqual([sent('tabs.create'), sent('tabs.remove'), sent('tabs.activate'), sent('tabs.query')], [[], [], [], []], 'nothing placed, removed, activated or read beside it');
  assert.ok(logs.some(l => l === `session sA opened window ${win} for its tabs`));

  const t2 = await a.call('createTab', {});
  assert.deepEqual(sent('tabs.create'), [{url: 'about:blank', windowId: win, group: {key: 'sA', title: 'cua'}, guard: true}]);
  assert.equal(sent('windows.create').length, 1, 'one window per session');
  assert.equal(ext.state.tabs.get(t2.id).windowId, win);
  assert.deepEqual(activeIn(ext, 1), [mine], 'the person\'s active tab stays theirs');

  // Another session gets a window of its own.
  const b = session(client(), 'sB');
  const t3 = await b.call('createTab', {});
  assert.equal(sent('windows.create').length, 2);
  assert.notEqual(ext.state.tabs.get(t3.id).windowId, win);
});

test('concurrent first tabs of one session open one window', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const made = await Promise.all([a.call('createTab', {}), a.call('createTab', {})]);
  assert.equal(sent('windows.create').length, 1);
  assert.equal(new Set(made.map(t => ext.state.tabs.get(t.id).windowId)).size, 1);
});

test('the driven tab, the one in cua\'s window that last took attach or executeCdp, is made active once per change; nothing focuses a window', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  const t2 = await a.call('createTab', {});
  assert.deepEqual(activeIn(ext, win), [t1.id], 'a later tab is created inactive');
  const before = sent('tabs.activate').length;
  await a.call('attach', {tabId: t2.id});
  assert.deepEqual(sent('tabs.activate').slice(before), [{tabId: t2.id, windowId: win}]);
  assert.deepEqual(activeIn(ext, win), [t2.id]);
  for (let i = 0; i < 3; i++) await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.equal(sent('tabs.activate').length, before + 1, 'a run of commands to one tab sends nothing more');
  await a.call('attach', {tabId: t1.id});
  await a.call('executeCdp', {target: {tabId: t1.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.deepEqual(sent('tabs.activate').slice(before), [{tabId: t2.id, windowId: win}, {tabId: t1.id, windowId: win}]);
  assert.deepEqual(activeIn(ext, win), [t1.id]);
  assert.deepEqual(sent('windows.create').map(p => p.focused), [false]);
  assert.deepEqual([...new Set(ext.calls.map(x => x.method))].filter(m => /^windows\./.test(m)).sort(), ['windows.create', 'windows.query']);
});

test('a tab of cua\'s the person dragged into their window stays there and is never made active in it', async () => {
  const {ext, client, session, sent} = setup(personal());
  const mine = [...ext.state.tabs.keys()][0];
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const t2 = await a.call('createTab', {});
  await a.call('attach', {tabId: t2.id});
  await a.call('attach', {tabId: t1.id});
  ext.state.tabs.get(t2.id).windowId = 1;           // dragged into the person's window
  const before = sent('tabs.activate').length;
  await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '2'}});
  assert.equal(sent('tabs.activate').length, before + 1, 'asked once, refused by window, never again');
  assert.deepEqual(activeIn(ext, 1), [mine]);
});

test('the window closes with the session\'s last tab; a tab of the person\'s in it keeps it open', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  await a.call('createTab', {});
  await a.end();
  assert.equal(ext.state.windows.has(win), false, 'closed with its last tab: no New Tab page holds it open');
  assert.deepEqual(sent('tabs.create').filter(p => !p.group), []);

  // Next turn: a new window; the person opens a tab in it, which keeps it open when the session's tabs close.
  a.turn = 't2';
  const t3 = await a.call('createTab', {});
  const win2 = ext.state.tabs.get(t3.id).windowId;
  assert.notEqual(win2, win);
  const theirs = ext.addTab({windowId: win2, title: 'Theirs'});
  await a.end();
  assert.equal(ext.state.tabs.has(t3.id), false);
  assert.equal(ext.state.windows.has(win2), true);
  assert.deepEqual([...ext.state.tabs.values()].filter(t => t.windowId === win2).map(t => t.id), [theirs.id], 'cua never closes the person\'s tab');
  assert.deepEqual(sent('tabs.create').filter(p => !p.group), []);
});

test('a handoff or deliverable tab left in cua\'s window keeps it, and the session\'s next tab reuses it; a window the person closed is replaced', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  await a.call('markTab', {tabId: t1.id, status: 'deliverable'});
  await a.end();
  assert.equal(ext.state.tabs.has(t1.id), true);
  a.turn = 't2';
  const t2 = await a.call('createTab', {});
  assert.equal(ext.state.tabs.get(t2.id).windowId, win);
  assert.equal(sent('windows.create').length, 1);
  for (const id of [t1.id, t2.id]) ext.userCloseTab(id);     // the person closed the window's tabs, so the window
  await settle();
  assert.equal(ext.state.windows.has(win), false);
  const t3 = await a.call('createTab', {});
  assert.equal(sent('windows.create').length, 2);
  assert.notEqual(ext.state.tabs.get(t3.id).windowId, win);
});

test('when cua\'s window is the profile\'s last, its last tab still leaves a New Tab page, so the profile stays live (#148)', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  ext.userCloseTab([...ext.state.tabs.values()].find(t => t.windowId === 1).id);   // the person closed their window
  assert.equal(ext.state.windows.has(1), false);
  await a.end();
  assert.equal(ext.state.windows.has(win), true);
  assert.deepEqual(sent('tabs.create').filter(p => !p.group), [{windowId: win}]);
  const order = ext.calls.map(x => x.method);
  assert.ok(order.indexOf('windows.release') >= 0 && order.indexOf('windows.release') < order.lastIndexOf('tabs.create'),
    'the window is released before the New Tab page makes it the person\'s');
  assert.deepEqual(sent('windows.release'), [{windowId: win}]);
  // That window is now the person's: the session's next tab opens a window of its own.
  a.turn = 't2';
  const t2 = await a.call('createTab', {});
  assert.notEqual(ext.state.tabs.get(t2.id).windowId, win);
});

test('when cua\'s window is the profile\'s last, a slow window check and a slow release still leave the New Tab page before the last tab goes (#148)', async () => {
  const delay = ms => new Promise(r => setTimeout(r, ms));
  let slow = false;
  const {ext, client, session, sent} = setup({...personal(), wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (slow && method === 'tabs.query') await delay(1350);          // the answers are slow, not the requests
    if (slow && method === 'windows.release') await delay(850);
    return result;
  }});
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  ext.userCloseTab([...ext.state.tabs.values()].find(t => t.windowId === 1).id);   // the person closed their window
  slow = true;
  await a.end();
  assert.equal(ext.state.tabs.has(t1.id), false);
  assert.equal(ext.state.windows.has(win), true, 'the window, and with it the profile, stays');
  assert.deepEqual(sent('tabs.create').filter(p => !p.group), [{windowId: win}]);
  assert.equal([...ext.state.tabs.values()].filter(t => t.windowId === win).length, 1, 'holding the New Tab page');
  assert.deepEqual(sent('windows.release'), [{windowId: win}]);
});

test('a claimed tab and the person\'s windows get no placement request: claimed tabs stay where they are and are never activated', async () => {
  const {ext, client, session, placing} = setup({windows: [{id: 1, focused: true, type: 'normal'}, {id: 2, focused: false, type: 'normal'}],
    tabs: [{windowId: 1, title: 'Mine', active: true}, {windowId: 1, title: 'Claim me'}, {windowId: 2, title: 'Other', active: true}]});
  const [mine, claim] = [...ext.state.tabs.keys()];
  const a = session(client(), 'sA');
  await a.call('claimUserTab', {tabId: claim});
  await a.call('attach', {tabId: claim});
  await a.call('executeCdp', {target: {tabId: claim}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.deepEqual(placing(), [], 'claiming and driving a tab opens no window');
  const t1 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  await a.call('attach', {tabId: claim});
  await a.call('executeCdp', {target: {tabId: claim}, method: 'Runtime.evaluate', commandParams: {expression: '2'}});
  await a.end();
  const touched = placing().filter(x => [1, 2].includes(x.params.windowId) || [mine, claim].includes(x.params.tabId) || ext.state.tabs.get(x.params.tabId)?.windowId <= 2);
  assert.deepEqual(touched, []);
  assert.equal(ext.state.tabs.get(claim).windowId, 1);
  assert.deepEqual(activeIn(ext, 1), [mine]);

  // A tab of the person's opened in cua's window and claimed there is not made its active tab either.
  a.turn = 't2';
  const t2 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t2.id).windowId;
  await a.call('attach', {tabId: t2.id});
  const theirs = ext.addTab({windowId: win, title: 'Theirs'});
  await a.call('claimUserTab', {tabId: theirs.id});
  await a.call('attach', {tabId: theirs.id});
  await a.call('executeCdp', {target: {tabId: theirs.id}, method: 'Runtime.evaluate', commandParams: {expression: '3'}});
  assert.deepEqual(placing().filter(x => x.params.tabId === theirs.id), []);
  assert.deepEqual(activeIn(ext, win), [t2.id]);
});

test('a popup the session takes opens in its window, opened for it if need be, whatever window its opener is in', async () => {
  const {ext, host, client, session, sent} = setup(personal());
  const user = ext.addTab({windowId: 1, title: 'Claim me'});
  const a = session(client(), 'sA');
  await a.call('claimUserTab', {tabId: user.id});
  await host.onExtensionNotification({method: 'tabs.popup', params: {openerTabId: user.id, url: 'https://popup.invalid/x'}});
  assert.deepEqual(sent('windows.create'), [{focused: false, url: 'https://popup.invalid/x', group: {key: 'sA', title: 'cua'}, guard: true}]);
  assert.deepEqual(sent('tabs.create'), [], 'the window opens on the popup itself');
  const popup = [...ext.state.tabs.values()].find(t => t.url === 'https://popup.invalid/x');
  assert.notEqual(popup.windowId, 1);
  const tabs = await a.call('getTabs', {});
  assert.equal(tabs.find(t => t.active).id, popup.id);
});

test('Linux keeps today\'s placement: the focused window, no window of cua\'s, no activation', async () => {
  const {ext, client, session, sent} = setup({platform: 'linux', ...personal()});
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  assert.equal(ext.state.tabs.get(t1.id).windowId, 1);
  assert.deepEqual([sent('windows.create'), sent('tabs.activate')], [[], []]);
});

test('an extension without tabs.activate (before 0.4.0) keeps today\'s placement on macOS', async () => {
  for (const version of ['0.3.0', '0.3.9', 'garbled']) {
    const {ext, client, session, sent} = setup({version, ...personal()});
    const a = session(client(), 'sA');
    const t1 = await a.call('createTab', {});
    await a.call('attach', {tabId: t1.id});
    assert.equal(ext.state.tabs.get(t1.id).windowId, 1, version);
    assert.deepEqual([sent('windows.create'), sent('tabs.activate')], [[], []], version);
  }
});

test('a MAWS peer keeps its own placement on macOS, whatever version it reports', async () => {
  const {ext, client, session, sent} = setup({version: '9.0.0', helloFields: {profileName: 'MAWS'}, extraPrimitives: {'cursor.move': () => ({})},
    lastTabClosesWindow: false, newWindowTab: false, ...personal()});
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  assert.equal(ext.state.tabs.get(t1.id).windowId, 1);
  assert.deepEqual([sent('windows.create'), sent('tabs.activate')], [[], []]);
});

// --- the review's interleavings (#626 fix wave 1) -------------------------------------------------------------------

test('a tab of the person\'s that lands in cua\'s new window the moment it opens is never closed', async () => {
  let ext = null;
  const {client, session, sent, ...rest} = setup({...personal(), wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (method === 'windows.create') ext.addTab({windowId: result.id, title: 'Theirs'});   // the person's, at once
    return result;
  }});
  ext = rest.ext;
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  const theirs = [...ext.state.tabs.values()].find(t => t.windowId === win && t.id !== t1.id);
  assert.ok(theirs && ext.state.tabs.has(theirs.id), 'the person\'s tab is still there');
  assert.deepEqual(sent('tabs.remove'), []);
});

test('the close exemption ends with the session: a window the person kept after its session left gets the New Tab page again', async () => {
  const holder = {};
  const closing = ({debuggee, method}) => {
    if (method === 'Page.close') setImmediate(() => holder.ext.userCloseTab(debuggee.tabId));
    return {};
  };
  const {ext, host, client, session, sent} = setup({...personal(), cdp: closing});
  holder.ext = ext;
  const ca = client();
  const a = session(ca, 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  const theirs = ext.addTab({windowId: win, title: 'Theirs'});
  await host.clientClosed(ca);                       // session A goes: its tab closes, the person's keeps the window
  assert.equal(ext.state.tabs.has(t1.id), false);
  assert.equal(ext.state.windows.has(win), true);
  const b = session(client(), 'sB');
  await b.call('claimUserTab', {tabId: theirs.id});
  await b.call('attach', {tabId: theirs.id});
  await b.call('executeCdp', {target: {tabId: theirs.id}, method: 'Page.close', commandParams: {}});
  await settle();
  assert.equal(ext.state.windows.has(win), true, 'the window the person kept stays');
  assert.deepEqual(sent('tabs.create').filter(p => !p.group), [{windowId: win}]);
});

test('a tab that lands in cua\'s window just as it becomes the person\'s stays there, the session\'s, inactive and never activated (main\'s placement)', async () => {
  let ended = null, gate = null;
  const {ext, client, session, sent} = setup({...personal(), wrap: request => async (method, params) => {
    // the next turn's reuse of the window reaches Chrome only once the turn's end has settled the window
    if (method === 'tabs.create' && params.group && gate) await gate;
    return await request(method, params);
  }});
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  ext.userCloseTab([...ext.state.tabs.values()].find(t => t.windowId === 1).id);   // the person closed their window
  gate = new Promise(resolve => { ended = resolve; });
  a.turn = 't2';
  const making = a.call('createTab', {});
  await settle();
  const ending = a.end('t1');
  await ending;
  ended();
  const t2 = await making;
  assert.equal(ext.state.tabs.get(t2.id).windowId, win, 'left where it landed');
  assert.equal(ext.state.tabs.get(t2.id).active, false);
  assert.deepEqual([sent('windows.create').length, sent('tabs.remove').filter(p => p.tabId === t2.id)], [1, []], 'neither replaced nor closed');
  assert.ok((await a.call('getTabs', {})).some(t => t.id === t2.id), 'the session\'s tab, so its turn\'s end finds it');
  await a.call('attach', {tabId: t2.id});
  await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.deepEqual(sent('tabs.activate').filter(p => p.tabId === t2.id), [], 'never activated in the person\'s window');
  const t3 = await a.call('createTab', {});
  assert.notEqual(ext.state.tabs.get(t3.id).windowId, win, 'the next tab opens a window of cua\'s');
});

test('a selection the person makes in cua\'s window is seen: the driven tab is made active again; a pending activation is joined, not repeated', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  const t2 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  const base = sent('tabs.activate').length;         // the first tab's activity is not assumed: asked once
  ext.hold('tabs.activate');
  const attaching = a.call('attach', {tabId: t2.id});
  await settle();
  const again = a.call('attach', {tabId: t2.id});
  await settle();
  assert.equal(sent('tabs.activate').length, base + 1, 'the second request joins the activation in flight');
  ext.release('tabs.activate');
  await Promise.all([attaching, again]);
  assert.deepEqual(activeIn(ext, win), [t2.id]);
  await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '2'}});
  assert.equal(sent('tabs.activate').length, base + 1, 'confirmed: nothing more');
  ext.userSelectTab(t1.id);                          // the person clicks the other tab of cua's window
  await settle();
  await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '3'}});
  assert.equal(sent('tabs.activate').length, base + 2);
  assert.deepEqual(activeIn(ext, win), [t2.id]);
});

test('an activation that never answers holds a command at most ACTIVATE_WAIT_MS, is not taken as done, and holds up no create', async () => {
  const {ext, client, session, sent} = setup(personal());
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const t2 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  const base = sent('tabs.activate').length;
  ext.stall('tabs.activate');
  const started = Date.now();
  await a.call('attach', {tabId: t2.id});
  assert.ok(Date.now() - started >= ACTIVATE_WAIT_MS - 50 && Date.now() - started < ACTIVATE_WAIT_MS + 1000);
  const t3 = await a.call('createTab', {});
  assert.ok(t3.id, 'a create is not held up by it');
  await a.call('executeCdp', {target: {tabId: t1.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.equal(sent('tabs.activate').length, base + 1, 't1 is still the window\'s active tab as far as Chrome said: nothing to ask');
  const again = Date.now();
  await a.call('attach', {tabId: t2.id});
  assert.ok(Date.now() - again >= ACTIVATE_WAIT_MS - 50, 'the unanswered one was not taken as done: t2 waits for its activation again');
  assert.equal(sent('tabs.activate').length, base + 1, 'joined, the first still being in flight');
});

test('a first tab that cannot be made leaves no window of cua\'s behind, and the next tab opens one holding it alone', async () => {
  let refusals = 1;
  const {ext, client, session} = setup({...personal(), wrap: request => async (method, params) => {
    // the step that makes the session's first tab: its own create, or the window's creation that carries it
    if (params?.group && refusals-- > 0) throw new Error('Tabs cannot be edited right now (user may be dragging a tab).');
    return await request(method, params);
  }});
  const a = session(client(), 'sA');
  await assert.rejects(a.call('createTab', {}), /cannot be edited/);
  assert.deepEqual([...ext.state.windows.keys()], [1], 'no window left holding a placeholder');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  assert.notEqual(win, 1);
  assert.deepEqual([...ext.state.tabs.values()].filter(t => t.windowId === win).map(t => t.id), [t1.id]);
});

test('a MAWS peer\'s executeCdp reaches the extension before a detach sent right after it, as on main', async () => {
  const {ext, client, session} = setup({helloFields: {profileName: 'MAWS'}, extraPrimitives: {'cursor.move': () => ({})}, lastTabClosesWindow: false, newWindowTab: false, ...personal()});
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  const before = ext.calls.length;
  const running = a.call('executeCdp', {target: {tabId: t1.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  const detaching = a.call('detach', {tabId: t1.id});
  await Promise.allSettled([running, detaching]);
  assert.deepEqual(ext.calls.slice(before).map(x => x.method), ['debugger.sendCommand', 'debugger.detach']);
  await running;
});

// --- the re-review's interleavings (#626 fix wave 2) -----------------------------------------------------------------

test('a window being handed to the person (its protective New Tab page still on its way) is neither reused nor activated in', async () => {
  let release = null;
  const {ext, client, session, sent} = setup({...personal(), wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (method === 'tabs.create' && !params.group && release === null) await new Promise(resolve => { release = resolve; });   // the protective create made, its reply late
    return result;
  }});
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  ext.userCloseTab([...ext.state.tabs.values()].find(t => t.windowId === 1).id);   // the person closed their window
  const ending = a.end();
  for (let i = 0; i < 20 && release === null; i++) await settle();
  assert.ok(release, 'the protective create is on its way');
  a.turn = 't2';
  const t2 = await a.call('createTab', {});
  await a.call('attach', {tabId: t2.id});
  release();
  await ending;
  assert.notEqual(ext.state.tabs.get(t2.id).windowId, win, 'not reused while being handed over');
  assert.deepEqual(sent('tabs.activate').filter(p => p.windowId === win), [], 'no activation in it');
});

test('a window whose creation answers after the session\'s client left gives up cua\'s exemption: a tab of the person\'s there is protected again', async () => {
  const holder = {};
  let hold = null, held = null;
  const closing = ({debuggee, method}) => {
    if (method === 'Page.close') setImmediate(() => holder.ext.userCloseTab(debuggee.tabId));
    return {};
  };
  const {ext, host, client, session, sent} = setup({...personal(), cdp: closing, wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (method === 'windows.create' && hold === null) {
      hold = ext.addTab({windowId: result.id, title: 'Theirs'});   // the person opens a tab in the new window at once
      await new Promise(resolve => { held = resolve; });
    }
    return result;
  }});
  holder.ext = ext;
  const ca = client();
  const a = session(ca, 'sA');
  const making = a.call('createTab', {}).catch(error => error);
  for (let i = 0; i < 20 && held === null; i++) await settle();
  await host.clientClosed(ca);
  held();
  await making;
  const win = hold.windowId;
  assert.deepEqual([...ext.state.tabs.values()].filter(t => t.windowId === win).map(t => t.id), [hold.id], 'its own tab closed, the person\'s left');
  const b = session(client(), 'sB');
  await b.call('claimUserTab', {tabId: hold.id});
  await b.call('attach', {tabId: hold.id});
  await b.call('executeCdp', {target: {tabId: hold.id}, method: 'Page.close', commandParams: {}});
  await settle();
  assert.equal(ext.state.windows.has(win), true, 'the window the person kept stays');
  assert.deepEqual(sent('tabs.create').filter(p => !p.group), [{windowId: win}]);
});

test('an activation\'s reply never overrides a selection Chrome reported after the request went out', async () => {
  let ext = null, clickAfter = null;
  const {client, session, sent, ...rest} = setup({...personal(), wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (method === 'tabs.activate' && clickAfter) { ext.userSelectTab(clickAfter); clickAfter = null; await settle(); }   // the person clicks before the reply lands
    return result;
  }});
  ext = rest.ext;
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const t2 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  clickAfter = t1.id;
  await a.call('attach', {tabId: t2.id});              // activates t2; the reply says so, but t1 was selected after
  const before = sent('tabs.activate').length;
  await a.call('executeCdp', {target: {tabId: t2.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.equal(sent('tabs.activate').length, before + 1, 'the newer selection counts: t2 is asked for again');
});

test('a selection in cua\'s new window reported before the window\'s creation answers is kept, not assumed away', async () => {
  let ext = null;
  const {client, session, sent, ...rest} = setup({...personal(), wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (method === 'windows.create') {
      const theirs = ext.addTab({windowId: result.id, title: 'Theirs'});
      ext.userSelectTab(theirs.id);                    // reported before the reply reaches the host
      await settle();
    }
    return result;
  }});
  ext = rest.ext;
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  await a.call('attach', {tabId: t1.id});
  assert.deepEqual(sent('tabs.activate').map(p => p.tabId), [t1.id], 'the session\'s tab is not taken for the active one');
});

test('an activation\'s reply never overrides a later selection, whatever Chrome reported before it (the window\'s report count only grows)', async () => {
  let ext = null, clickAfter = null;
  const {client, session, sent, ...rest} = setup({...personal(), wrap: request => async (method, params) => {
    const result = await request(method, params);
    if (method === 'tabs.activate' && clickAfter) { ext.userSelectTab(clickAfter); clickAfter = null; await settle(); }   // the person clicks before the reply lands
    return result;
  }});
  ext = rest.ext;
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {});
  const t2 = await a.call('createTab', {});
  ext.userSelectTab(t2.id);                            // the window's active tab is already reported: a populated cache
  await settle();
  clickAfter = t2.id;
  await a.call('attach', {tabId: t1.id});              // activates t1; the reply says so, but t2 was selected after
  const before = sent('tabs.activate').length;
  assert.equal(before, 1);
  await a.call('executeCdp', {target: {tabId: t1.id}, method: 'Runtime.evaluate', commandParams: {expression: '1'}});
  assert.equal(sent('tabs.activate').length, before + 1, 'the newer selection counts: t1 is asked for again');
});

test('a handback whose windows.release goes unanswered completes after ACTIVATE_WAIT_MS, and says so', async () => {
  const {ext, host, client, session, logs} = setup(personal());
  const ca = client();
  const a = session(ca, 'sA');
  const t1 = await a.call('createTab', {});
  const win = ext.state.tabs.get(t1.id).windowId;
  await a.call('markTab', {tabId: t1.id, status: 'deliverable'});
  ext.stall('windows.release');
  const started = Date.now();
  await host.clientClosed(ca);
  const took = Date.now() - started;
  assert.ok(took >= ACTIVATE_WAIT_MS - 50 && took < ACTIVATE_WAIT_MS + 1000, `${took} ms`);
  assert.ok(logs.some(l => l === `window ${win}: windows.release unanswered after ${ACTIVATE_WAIT_MS} ms; handed to the person without it`), logs.join('\n'));
  assert.equal(ext.state.tabs.has(t1.id), true, 'the deliverable stays');
});

// The extension's own tabs.activate (extension/background.js, under the chrome.* stub), the host in this process.
test('an activation already on its way when the session leaves selects nothing in the window it leaves to the person', async () => {
  const stub = createChromeStub({nativeHost: 'fake'});
  stub.load();
  for (let i = 0; i < 200 && !stub.hostPeers[0]?.hello; i++) await new Promise(r => setTimeout(r, 2));
  const peer = stub.hostPeers[0];
  stub.addTab({windowId: 1, active: true});
  const host = createHost({extension: {request: (m, p) => peer.request(m, p)}, hello: peer.hello, home: null, log: () => {}, platform: 'darwin'});
  let seen = 0;
  const pump = async () => {
    for (let i = 0; i < 5; i++) {
      await settle();
      while (seen < peer.received.length) {
        const m = peer.received[seen++];
        if (m.method && m.id === undefined) await host.onExtensionNotification({method: m.method, params: m.params});
      }
    }
  };
  const c = {notify() {}};
  const call = (method, params = {}) => host.handleBackendRequest(c, {method, params: {...params, session_id: 'sA', turn_id: 't1', session_context: 'live'}});
  const t1 = await call('createTab', {});
  const win = stub.state.tabs.get(t1.id).windowId;
  await call('markTab', {tabId: t1.id, status: 'deliverable'});
  const theirs = stub.addTab({windowId: win});          // the person opens a tab in cua's window and selects it
  await stub.chrome.tabs.update(theirs.id, {active: true});
  await pump();
  // Chrome's read of the deliverable is slow: the activation an attach sends is held there.
  const get = stub.chrome.tabs.get;
  let release = null, reached = null;
  const reading = new Promise(r => { reached = r; });
  stub.chrome.tabs.get = async tabId => {
    const info = await get(tabId);
    if (tabId === t1.id && !release) { reached(); await new Promise(r => { release = r; }); }
    return info;
  };
  const attaching = call('attach', {tabId: t1.id});
  await reading;
  await host.clientClosed(c);                           // the session leaves; its window is the person's now
  release();
  await attaching.catch(() => {});
  await pump();
  stub.chrome.tabs.get = get;
  assert.equal(stub.state.tabs.get(theirs.id).active, true, 'the person\'s selected tab is still the one they see');
  assert.equal(stub.state.tabs.get(t1.id).active, false);
  assert.deepEqual(stub.callsOf('tabs.highlight'), [], 'nothing selected in the person\'s window');
});

// #656: a worker older than its manifest (pre-0.4.0's windows.create ignored `url` and answered {id} alone) opens a
// window on Chrome's New Tab page and answers no tab. The host closes that window and refuses with the fix.
const staleCreate = request => async (method, params) => {
  if (method !== 'windows.create') return request(method, params);
  const {id} = await request(method, {focused: params.focused});
  return {id};
};
const RELOAD = /service worker is older than its manifest \(0\.4\.0\).*Reload the cua extension at chrome:\/\/extensions/;

test('a window opened without its first tab is closed, and the refusal names the reload; later creates open nothing (#656)', async () => {
  const {ext, host, client, session, sent, logs} = setup({...personal(), wrap: staleCreate});
  const before = [...ext.state.windows.keys()];
  const mine = [...ext.state.tabs.values()].map(t => ({...t}));
  const a = session(client(), 'sA');
  await assert.rejects(a.call('createTab', {}), RELOAD);
  assert.equal(sent('windows.create').length, 1);
  assert.deepEqual([...ext.state.windows.keys()], before, 'the window it opened is gone; the person\'s stays');
  assert.deepEqual([...ext.state.tabs.values()], mine, 'the person\'s tabs untouched');
  assert.equal(sent('tabs.remove').length, 1, 'only the New Tab page of the window it opened');
  assert.match(host.status().staleWorker, RELOAD);
  assert.ok(logs.some(l => /opened without its first tab: closed/.test(l)));

  const b = session(client(), 'sB');
  await assert.rejects(b.call('createTab', {}), RELOAD);
  await assert.rejects(a.call('createTab', {}), RELOAD);
  assert.equal(sent('windows.create').length, 1, 'no further window opened');
  assert.deepEqual([...ext.state.windows.keys()], before);
});

// The stale create, then `after(windowId)` before the host looks at the window.
const staleThen = after => request => {
  const stale = staleCreate(request);
  return async (method, params) => {
    const result = await stale(method, params);
    if (method === 'windows.create') await after(result.id);
    return result;
  };
};
async function refusedCreate({wrap, ...options}) {
  let ext;
  const made = setup({...personal(), ...options, wrap: request => wrap(request, () => ext)});
  ext = made.ext;
  const before = new Set(ext.state.windows.keys());
  const refusal = await made.session(made.client(), 'sA').call('createTab', {}).then(() => null, error => error.message);
  const [opened] = [...ext.state.windows.keys()].filter(id => !before.has(id));
  return {...made, refusal, opened};
}

test('a window the host could not close is named in the refusal (#656)', async () => {
  const {refusal, opened} = await refusedCreate({wrap: request => {
    const stale = staleCreate(request);
    return async (method, params) => {
      if (method === 'tabs.remove') throw new Error('Tabs cannot be edited right now (user may be dragging a tab).');
      return stale(method, params);
    };
  }});
  assert.match(refusal, new RegExp(`${RELOAD.source}.*cua did not close window ${opened}: close it yourself`));
});

test('a tab of the person\'s in the window before the host looks makes it theirs: nothing in it is closed (#656)', async () => {
  let mine;
  const {ext, sent, refusal, opened} = await refusedCreate({wrap: (request, ext) => staleThen(windowId => { mine = ext().addTab({windowId}).id; })(request)});
  assert.match(refusal, new RegExp(`${RELOAD.source}.*cua did not close window ${opened}: close it yourself`));
  assert.deepEqual(sent('tabs.remove'), []);
  assert.equal(ext.state.tabs.get(mine).windowId, opened);
});

test('when the window is the profile\'s last, it is kept with a New Tab page, as #148 keeps cua\'s (#656)', async () => {
  const {ext, refusal, opened} = await refusedCreate({wrap: (request, ext) => staleThen(() => {
    for (const t of [...ext().state.tabs.values()].filter(x => x.windowId === 1)) ext().userCloseTab(t.id);   // the person closed theirs
  })(request)});
  assert.equal(ext.state.windows.has(1), false);
  assert.deepEqual([...ext.state.windows.keys()], [opened], 'the profile keeps a window');
  assert.match(refusal, new RegExp(`${RELOAD.source}.*cua did not close window ${opened}: close it yourself`));
});
