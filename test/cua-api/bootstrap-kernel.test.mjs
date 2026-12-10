// CuaBootstrap in a real own-host kernel (src/repl-host/kernel.mjs): the production banner (src/runtime/launch.mjs)
// imports src/cua-api/bootstrap.mjs in the first cell, inside the kernel's vm context with string code generation off,
// and the facade reaches its services only through nodeRepl.rpc, answered here by Sky and browser-service doubles at
// the kernel's trusted_service_request seam (no trusted worker, no browser). It proves the global `cua` and `agent`,
// the enabled-surface checks, the first-call document bytes and their named output order, emit:false and
// rewriteDocumentation's requestMeta suppression. Needs Node 24 or later (CUA_NODE).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kernelNode, startKernel} from '../repl-host/kernel-harness.mjs';
import {CUA_BOOTSTRAP_BANNER} from '../../src/runtime/launch.mjs';
import {API_MANIFEST} from '../../src/browser-service/api-manifest.mjs';
import {browserDouble} from './browser-client-harness.mjs';
import {DELIVERED_DOCUMENTS_META, documentDigest} from '../../src/cua-api/bootstrap-emitter.mjs';

const {node, skip} = kernelNode();
const doc = name => readFileSync(new URL(`../../docs/cua-api/${name}`, import.meta.url), 'utf8');
// A macOS computer surface is served only by cua's own engine on this host, so its core carries the agent cursor's
// paragraph (src/cua-api/documentation.mjs).
const MAC_CORE = `${doc('core.md')}\n${doc('agent-cursor.md')}\n${doc('confirmations.md')}`;
// Its detail is looked up through `agent` (#503); with no browser surface there is no `agent`, so the core carries the
// cursor paragraph and each lookup's text in their place.
const MACOS_LOOKUPS = ['background-web-pages', 'click-checks', 'action-answers', 'accessibility-tree', 'typing'];
const MAC_COMPUTER_ONLY_CORE = `${doc('core.md')}\n${[`${doc('agent-cursor.md').split('\n\n')[0]}\n`, ...MACOS_LOOKUPS.map(name => doc(`macos/${name}.md`))].join('\n')}\n${doc('confirmations.md')}`;
// A Linux computer surface's core carries cua's Linux document in that place, under either engine (the #171 spec's
// Decision Log, M5 pre-flight, F4).
const LINUX_CORE = `${doc('core.md')}\n${doc('linux-engine.md')}\n${doc('confirmations.md')}`;
const BROWSERS = [{id: 'b1', name: 'Chrome', type: 'extension', metadata: {extensionInstanceId: 'inst-1'}}];
const browserAnswer = browserDouble({list_browsers: BROWSERS, get_browser_documentation: 'DOC b1', list_tabs: {tabs: [{id: 't1', title: 'One'}]}, browser_user_open_tabs: {tabs: []}});
const SKY = {
  mac: {setup: {target: 'mac', methods: ['list_apps', 'get_app_state', 'click']}, list_apps: [{id: 'com.apple.Notes', displayName: 'Notes'}], get_app_state: {text: 'AX Notes', screenshot: null, app: 'Notes'}},
  linux: {setup: {target: 'linux', methods: ['list_apps', 'list_windows', 'get_window_state']}, list_apps: [], list_windows: [{id: 3, app: 'gedit'}],
    get_window_state: {window: {id: 3, app: 'gedit'}, ax_tree_source: 'at_spi', ax_tree: {id: 'n1', role: 'frame', name: 'Editor', children: []}, screenshots: []}},
};

// `setupError`: Sky's setup is refused with this message (the trusted service failing at setup). `disabled`: the
// browser service's disabled member ids.
function reply(target, services, setupError, disabled = []) {
  return message => {
    if (message.type !== 'trusted_service_request') return undefined;
    services.push(message.service === 'sky' ? message.request.type === 'setup' ? 'sky.setup' : `sky.${message.request.method}` : `browser.${message.request.method === 'setup' ? 'setup' : message.request.params.type}`);
    if (setupError !== undefined && message.service === 'sky' && message.request.type === 'setup') return {type: 'trusted_service_response', id: message.id, ok: false, error: setupError};
    const answer = message.service === 'sky'
      ? SKY[target][message.request.type === 'setup' ? 'setup' : message.request.method]
      : message.request.method === 'setup' ? {apiManifest: API_MANIFEST, disabledMemberIds: disabled} : browserAnswer(message.request.params);
    return {type: 'trusted_service_response', id: message.id, ok: true, value: answer ?? null};
  };
}

function facadeKernel(t, {surfaces = 'browser,computer', target = 'mac', setupError, disabled} = {}) {
  const kernel = startKernel(t, {node, env: {CUA_REPL_JS_BANNER: CUA_BOOTSTRAP_BANNER, CUA_REPL_TRUSTED_RPC_ENABLED: '1',
    CUA_REPL_UNTRUSTED_ENV_ALLOWLIST: 'CUA_REPL_ENABLED_SURFACES,CUA_REPL_BROWSER_ENV', ...(surfaces === null ? {} : {CUA_REPL_ENABLED_SURFACES: surfaces})}});
  const services = [];
  const exec = async (code, requestMeta) => (await kernel.exec(code, {requestMeta, reply: reply(target, services, setupError, disabled)})).result;
  return {exec, services};
}

const ok = result => { assert.equal(result.error, null, `cell failed: ${result.error}`); return result; };

test('the first cell installs cua and agent for the enabled surfaces and writes the first-call document as cua.core', {skip}, async t => {
  const {exec, services} = facadeKernel(t);
  const first = ok(await exec('nodeRepl.write(JSON.stringify([Object.keys(cua).sort(), cua.initialize === cua.getState, typeof agent, cua.browsers === agent.browsers, cua.computer.target]));', {turn: 1}));
  assert.deepEqual(JSON.parse(first.output), [['browsers', 'computer', 'createBrowserTab', 'getApp', 'getBrowser', 'getState', 'getTab', 'initialize', 'listApps', 'listBrowsers', 'listTabs', 'rewriteDocumentation'],
    true, 'object', true, 'mac']);
  assert.deepEqual(first.named_outputs, [MAC_CORE], 'the core document, the agent cursor\'s paragraph and the bundled policy, once');
  assert.deepEqual(services.sort(), ['browser.setup', 'sky.setup']);
  const setup = ok(await exec('nodeRepl.write(typeof cua.listWindows);'));
  assert.equal(setup.output, 'undefined', 'listWindows is Linux\'s');
  assert.deepEqual(setup.named_outputs, [], 'the core is written once per bootstrap');
});

test('on macOS agent.documentation.get reads the agent cursor\'s lookups itself and passes other names to the service; computer-only carries their text', {skip}, async t => {
  const {exec, services} = facadeKernel(t);
  ok(await exec('1;'));
  for (const name of MACOS_LOOKUPS) assert.equal(ok(await exec(`nodeRepl.write(await agent.documentation.get("macos/${name}"));`)).output, doc(`macos/${name}.md`), name);
  assert.deepEqual(services.sort(), ['browser.setup', 'sky.setup'], 'the browser service is not asked');
  assert.equal(ok(await exec('nodeRepl.write(JSON.stringify([Object.keys(agent.documentation), typeof agent.documentation.get]));')).output, '[[],"function"]', 'shaped as the client\'s');
  ok(await exec('await agent.documentation.get("screenshots");'));
  assert.deepEqual(services.slice(-1), ['browser.get_documentation']);
  // Detached from its object, as the client's bound get is.
  assert.equal(ok(await exec('const {get} = agent.documentation; nodeRepl.write(await get("macos/typing"));')).output, doc('macos/typing.md'), 'a detached get');
  ok(await exec('await get("screenshots");'));
  assert.deepEqual(services.slice(-1), ['browser.get_documentation'], 'a detached get passes other names on');
  const computerOnly = facadeKernel(t, {surfaces: 'computer'});
  const first = ok(await computerOnly.exec('nodeRepl.write(typeof agent);'));
  assert.deepEqual([first.output, first.named_outputs], ['undefined', [MAC_COMPUTER_ONLY_CORE]]);
});

test('with no lookups to serve, agent.documentation is the client\'s own; with its get disabled, the macOS core carries the detail inline', {skip}, async t => {
  for (const surfaces of ['browser', 'browser,computer']) {
    const {exec, services} = facadeKernel(t, {surfaces, target: 'linux'});
    const kept = ok(await exec('const {get} = agent.documentation; nodeRepl.write(agent.documentation.constructor.name); await get("macos/typing");'));
    assert.equal(kept.output, 'Documentation', `${surfaces}: the client's object`);
    assert.deepEqual(services.slice(-1), ['browser.get_documentation'], `${surfaces}: a detached get reaches the service`);
  }
  const {exec} = facadeKernel(t, {disabled: ['Documentation.get']});
  const first = ok(await exec('nodeRepl.write(typeof agent.documentation.get);'));
  assert.deepEqual([first.output, first.named_outputs], ['undefined', [MAC_COMPUTER_ONLY_CORE]], 'no pointer to a lookup that cannot be read');
});

test('a selected browser\'s documents come before the state; emit:false suppresses only the value; rewriteDocumentation skips the same requestMeta', {skip}, async t => {
  const {exec} = facadeKernel(t);
  ok(await exec('1;'));
  const selected = ok(await exec('const browser = await cua.getBrowser({id: "b1"}); await cua.getState(); await cua.getState({emit: false});'));
  const state = {apps: [{id: 'com.apple.Notes', displayName: 'Notes'}], browsers: [{...BROWSERS[0], tabs: [{id: 't1', title: 'One'}]}]};
  assert.deepEqual(selected.named_outputs, [`${doc('other-browser-apis.md')}\n\nDOC b1`, JSON.stringify(state)]);
  const rewritten = ok(await exec('await cua.rewriteDocumentation(); await cua.rewriteDocumentation();', {turn: 2}));
  assert.deepEqual(rewritten.named_outputs, [MAC_CORE, `${doc('other-browser-apis.md')}\n\nDOC b1`], 'each document once for this request');
  const app = ok(await exec('const notes = await cua.getApp("Notes"); await cua.listApps({emit: false}); nodeRepl.write(typeof notes.getAXState);'));
  assert.deepEqual([app.output, app.named_outputs], ['function', ['AX Notes']], 'getApp emits the initial state; listApps({emit:false}) nothing');
});

test('a fresh kernel withholds the documents the request names as delivered with the same text; rewriteDocumentation as its first cell writes the core (#666)', {skip}, async t => {
  const browserDocument = `${doc('other-browser-apis.md')}\n\nDOC b1`;
  const delivered = {[DELIVERED_DOCUMENTS_META]: {'cua.core': documentDigest(MAC_CORE), 'cua.browser.b1': documentDigest(browserDocument)}};
  const {exec} = facadeKernel(t);
  const first = ok(await exec('await cua.rewriteDocumentation();', delivered));
  assert.deepEqual(first.named_outputs, [MAC_CORE], 'the first cell after a restart, nothing bound: the call writes the core, once');
  const selected = ok(await exec('await cua.getBrowser({id: "b1"}); nodeRepl.write("selected");', delivered));
  assert.deepEqual([selected.named_outputs, selected.output], [[], 'selected'], 'the browser\'s document withheld');
  assert.deepEqual(ok(await exec('await cua.rewriteDocumentation();', delivered)).named_outputs, [MAC_CORE, browserDocument], 'and written on request');

  const plain = facadeKernel(t);
  const withheld = ok(await plain.exec('nodeRepl.write(typeof cua.getApp);', delivered));
  assert.deepEqual([withheld.named_outputs, withheld.output], [[], 'function'], 'a plain first cell: the facade installed, the core withheld');
  const other = facadeKernel(t);
  const changed = ok(await other.exec('1;', {[DELIVERED_DOCUMENTS_META]: {'cua.core': documentDigest('an older core')}}));
  assert.deepEqual(changed.named_outputs, [MAC_CORE], 'a core whose text differs from the delivered one is written');
});

test('the request\'s valid confirmations override replaces the bundled policy in the core document', {skip}, async t => {
  const {exec} = facadeKernel(t, {surfaces: 'browser'});
  const first = ok(await exec('nodeRepl.write(JSON.stringify([Object.keys(cua).sort(), typeof agent]));', {'openai/confirmation_policies': {computer_use: 'POLICY'}}));
  assert.deepEqual(first.named_outputs, [`${doc('core.md')}\nPOLICY`]);
  assert.deepEqual(JSON.parse(first.output), [['browsers', 'createBrowserTab', 'getBrowser', 'getState', 'getTab', 'initialize', 'listBrowsers', 'listTabs', 'rewriteDocumentation'], 'object'],
    'browser-only: no computer members');
});

test('computer-only on Linux: no agent and no browser members; listWindows and a windowId getApp', {skip}, async t => {
  const {exec, services} = facadeKernel(t, {surfaces: 'computer', target: 'linux'});
  const first = ok(await exec('nodeRepl.write(JSON.stringify([Object.keys(cua).sort(), typeof agent, cua.computer.target]));'));
  assert.deepEqual(JSON.parse(first.output), [['computer', 'getApp', 'getState', 'initialize', 'listApps', 'listWindows', 'rewriteDocumentation'], 'undefined', 'linux']);
  assert.deepEqual(first.named_outputs, [LINUX_CORE], 'the Linux document, and no agent cursor paragraph, off macOS');
  assert.deepEqual(services, ['sky.setup']);
  const refused = await exec('await cua.getApp("gedit");');
  assert.equal(refused.error, 'linux getApp requires { windowId } from listApps() or listWindows().');
  assert.equal((await exec('await cua.getApp({windowId: 99});')).error, 'Window 99 is unavailable.');
  const bound = ok(await exec('const editor = await cua.getApp({windowId: 3}); nodeRepl.write(typeof editor.typeText);'));
  assert.deepEqual([bound.output, bound.named_outputs], ['function', ['Accessibility source: at_spi\nn1 frame Editor']], 'the window\'s full initial state before the App returns');
  assert.deepEqual(services.slice(-2), ['sky.list_windows', 'sky.get_window_state']);
});

test('the enabled surfaces are required and known; a refused bootstrap fails the cell with the vendor sentence', {skip}, async t => {
  assert.equal((await facadeKernel(t, {surfaces: 'browser,audio'}).exec('1;')).error, 'unknown CUA_REPL_ENABLED_SURFACES surface=audio');
  assert.equal((await facadeKernel(t, {surfaces: null}).exec('1;')).error, 'CUA_REPL_ENABLED_SURFACES is required');
});

test('a refused computer setup fails each cell with its own sentence, and no unhandled rejection resets the kernel (#236)', {skip}, async t => {
  for (const surfaces of ['computer', 'browser,computer']) {
    const {exec, services} = facadeKernel(t, {surfaces, setupError: 'sky helper unavailable'});
    assert.equal((await exec('1;')).error, 'sky helper unavailable', `${surfaces}: the bootstrap rejects with the setup error`);
    assert.ok(services.includes('sky.setup'));
    assert.equal((await exec('1;')).error, 'sky helper unavailable', `${surfaces}: the same kernel answers again, no unhandled rejection reset it`);
  }
});
