// #626 (ruling 1314): on macOS, with an extension that offers tabs.activate (0.4.0 and later), the tabs a session
// creates open in a Chrome window of cua's own, opened unfocused at the session's first created tab, the driven tab
// being its active tab, closed with the session's last tab there. The person's windows and the tabs cua claims get no
// placement request; Linux, an older extension and a MAWS peer keep today's placement (test/chrome-host.test.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHost} from '../src/chrome/host.mjs';
import {createFakeCuaExtension} from './helpers/fake-cua-extension.mjs';

const settle = () => new Promise(r => setImmediate(r));

function setup({platform = 'darwin', version = '0.4.0', ...options} = {}) {
  const ext = createFakeCuaExtension({version, ...options});
  const logs = [];
  const host = createHost({extension: ext.api, hello: ext.hello(), home: null, log: line => logs.push(line), platform});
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

test('the session\'s first created tab opens cua\'s window, unfocused, as its only and active tab; later tabs reuse it', async () => {
  const {ext, client, session, sent, logs} = setup(personal());
  const mine = [...ext.state.tabs.keys()][0];
  const a = session(client(), 'sA');
  const t1 = await a.call('createTab', {preferredWindowId: 1});
  assert.deepEqual(sent('windows.create'), [{focused: false}]);
  const win = ext.state.tabs.get(t1.id).windowId;
  assert.notEqual(win, 1, 'not the person\'s window, even when it is the preferred one');
  assert.equal(ext.state.windows.get(win).focused, false);
  assert.deepEqual([...ext.state.tabs.values()].filter(t => t.windowId === win).map(t => t.id), [t1.id], 'the window\'s New Tab page is gone');
  assert.deepEqual(activeIn(ext, win), [t1.id]);
  assert.deepEqual(sent('tabs.create')[0], {url: 'about:blank', windowId: win, group: {key: 'sA', title: 'cua'}, guard: true});
  assert.ok(logs.some(l => l === `session sA opened window ${win} for its tabs`));

  const t2 = await a.call('createTab', {});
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
  assert.deepEqual(sent('windows.create'), [{focused: false}]);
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
  // That window is now the person's: the session's next tab opens a window of its own.
  a.turn = 't2';
  const t2 = await a.call('createTab', {});
  assert.notEqual(ext.state.tabs.get(t2.id).windowId, win);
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
  assert.deepEqual(sent('windows.create'), [{focused: false}]);
  const popup = sent('tabs.create').at(-1);
  const win = popup.windowId;
  assert.notEqual(win, 1);
  assert.deepEqual(popup, {url: 'https://popup.invalid/x', windowId: win, group: {key: 'sA', title: 'cua'}, guard: true});
  const tabs = await a.call('getTabs', {});
  assert.equal(tabs.find(t => t.active).id, [...ext.state.tabs.values()].find(t => t.windowId === win).id);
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
