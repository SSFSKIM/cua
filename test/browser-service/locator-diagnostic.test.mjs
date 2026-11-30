// The locator diagnostic (#623, #608): after a locator action fails, cua's client (browser-client.mjs actionError) reads
// the matches with an evaluateAll marked `diagnostic: true` and a hard 1 s. The service runs that read in the injected
// engine's world as one evaluate, as the vendor's read-only path does (prepareReadonlyLocatorAll), not through the
// user-facing evaluateAll's main-world route, which hands every match across worlds one CDP round trip at a time
// (about 507 for the parity cell's 251 matches, more than a starved hidden tab answers in 1 s). User-facing evaluateAll
// keeps the main world. The real client drives the service's own command wrapper (index.mjs) over the fake Chrome of
// support/page-world.mjs, and over a real headless Chrome for the worlds' separation (skipped without one).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupBrowserRuntime} from '../../src/cua-api/browser-client.mjs';
import {CdpController} from '../../src/browser-service/cdp.mjs';
import {LOCATOR_DIAGNOSTIC_SCRIPT as SERVICE_SCRIPT, PageEvaluator} from '../../src/browser-service/evaluate.mjs';
import {LOCATOR_DIAGNOSTIC_SCRIPT as CLIENT_SCRIPT} from '../../src/cua-api/locator-diagnostic.mjs';
import {COMMAND_HANDLERS} from '../../src/browser-service/index.mjs';
import {InjectedScripts} from '../../src/browser-service/injected.mjs';
import {SelectorEngine} from '../../src/browser-service/selectors.mjs';
import {browserDouble, runScenario} from '../cua-api/browser-client-harness.mjs';
import {FAKE_INJECTED_SOURCE, el, pageWorld} from './support/page-world.mjs';
import {chromePath, realChrome} from './support/real-chrome.mjs';

const STRICT = 'strict mode violation: locator(\'.m\') resolved to 251 elements';
const LONG = 'A link whose text runs long enough to be cut. '.repeat(4);

// A session over `api` (a backend API) with the real controller, injected scripts and selector engine.
function sessionOver(api, source) {
  const cdp = new CdpController(api);
  const injected = new InjectedScripts(cdp, source == null ? {} : {source});
  const selectors = new SelectorEngine(cdp, injected);
  // readying (#623's session.ready) is not what these tests look at: a tab here is attached on first use
  return {cdp, injected, selectors, evaluator: new PageEvaluator(cdp, selectors), clientInfo: {type: 'cua', name: 'cua'}, async ready() {}};
}

// The service's own command, through index.mjs's wrapper (the diagnostic's hard bound included).
const runtimeFor = session => ({context: {get: async () => ({})}, disposed: false, sessionFor: () => session, commandSessions: new Set()});
const serviceCommand = (session, params) => COMMAND_HANDLERS.get(params.type)(params, runtimeFor(session));

// Runs `run(tab)` in cua's real client on tab `tabId`: a locator click fails with the strict-mode sentence, every
// playwright_evaluate and locator count goes to the service. -> the scenario's record.
async function client(session, tabId, run) {
  const service = browserDouble({
    get_tab: {id: String(tabId), title: 'Fixture', url: 'https://fixture.test/'},
    playwright_locator_click: () => { throw new Error(STRICT); },
    playwright_evaluate: params => serviceCommand(session, params),
    playwright_locator_count: params => serviceCommand(session, params),
  });
  return await runScenario(setupBrowserRuntime, {handle: service, run: async (agent, ctx) => run(await ctx.tab(String(tabId)))});
}

const diagnosticsOf = message => JSON.parse(/\nLocator diagnostics: (.+)$/.exec(message)?.[1] ?? 'null');
const sample = (tag, text) => ({tag, role: null, type: null, ariaLabel: null, text, visible: true, disabled: false});

// The parity cell's page (visible-dom-dense): one long link, then 250 grid buttons, all matching. `attrs` are the
// link's. `answers` records each CDP answer's method and size as it crosses to the service.
function densePage({attrs = {}} = {}) {
  const {api, browser} = pageWorld();
  const elements = [el('a', {cls: 'm', text: LONG, attrs}), ...Array.from({length: 250}, (_, i) => el('button', {cls: 'm', text: `g${i}`}))];
  browser.tab(7, {elements});
  const answers = [], executeCdp = api.executeCdp;
  api.executeCdp = async (params, ...rest) => {
    const answer = await executeCdp(params, ...rest);
    answers.push({method: params.method, bytes: JSON.stringify(answer ?? null).length});
    return answer;
  };
  return {browser, answers, session: sessionOver(api, FAKE_INJECTED_SOURCE)};
}
const sentSince = (browser, mark) => browser.cdpCalls().slice(mark);
const mainWorld = browser => browser.world('MAIN-7', '')?.global ?? {};
// The REPL client's body for a locator evaluateAll (browser-client.mjs locatorEvaluateScript).
const allScript = fn => `const arg = undefined;\nconst __playwrightEvaluate = (${fn.toString()});\nreturn await __playwrightEvaluate(elements, arg);`;

test('the client sends the very script the service recognises: the two copies of the read are one', () => {
  assert.equal(CLIENT_SCRIPT, SERVICE_SCRIPT);
});

test('the diagnostic of 251 matches is one evaluate in the engine\'s world, no match handed across one by one', async () => {
  const {browser, session} = densePage();
  let mark;
  const record = await client(session, 7, async tab => {
    await tab.playwright.locator('.m').count();             // the engine installed and the tab attached, as the failed click leaves them
    mark = browser.cdpCalls().length;
    await tab.playwright.locator('.m').click({timeoutMs: 10000});
  });
  const sent = sentSince(browser, mark);
  assert.deepEqual(sent.filter(m => m === 'DOM.describeNode' || m === 'DOM.resolveNode'), [], 'no match resolved by its own round trip');
  assert.ok(sent.length <= 3, `a fixed handful of commands, not one per match: ${sent.join(', ')}`);
  assert.deepEqual(diagnosticsOf(record.error.message), {
    kind: 'multiple_matches', action: 'click', locator: '.m', matchCount: 251, visibleCount: 251,
    matches: [sample('a', LONG.trim().slice(0, 120)), sample('button', 'g0'), sample('button', 'g1'), sample('button', 'g2'), sample('button', 'g3')],
    truncated: true,
  });
  assert.ok(record.error.message.startsWith(`${STRICT}\nwaiting on click for selector .m\nLocator diagnostics: `), record.error.message);
});

test('user-facing evaluateAll is unchanged: every match handed to the page\'s main world, the script dispatched there once', async () => {
  const {browser, session} = densePage();
  let mark;
  const record = await client(session, 7, async tab => {
    await tab.playwright.locator('.m').count();
    mark = browser.cdpCalls().length;
    return await tab.playwright.locator('.m').evaluateAll(elements => [elements.length, elements[1].textContent, typeof __cuaArguments]);
  });
  assert.equal(record.error, undefined, record.error?.message);
  assert.deepEqual(record.result, [251, 'g0', 'object']);
  const sent = sentSince(browser, mark);
  assert.equal(sent.filter(m => m === 'DOM.resolveNode').length, 252, 'the matches and their document resolved into the main world');
  assert.equal(sent.filter(m => m === 'Runtime.callFunctionOn').length, 1);
});

test('a caller\'s evaluateAll stays in the main world, once, even when it passes `diagnostic: true`', async () => {
  const {browser, session} = densePage();
  const record = await client(session, 7, async tab => {
    await tab.playwright.locator('.m').count();
    const value = await tab.playwright.locator('.m').evaluateAll(elements => {
      window.runs = (window.runs ?? 0) + 1;
      return [elements.length, typeof __cuaArguments];
    }, undefined, {timeoutMs: 1000, diagnostic: true});
    let thrown;
    try {
      await tab.playwright.locator('.m').evaluateAll(() => { window.throws = (window.throws ?? 0) + 1; throw new Error('once'); }, undefined, {diagnostic: true});
    } catch (error) { thrown = error.message; }
    return {value, thrown};
  });
  assert.equal(record.error, undefined, record.error?.message);
  assert.deepEqual(record.result.value, [251, 'object'], 'the main world\'s dispatch, every match bound');
  assert.match(record.result.thrown, /once/);
  assert.equal(mainWorld(browser).runs, 1);
  assert.equal(mainWorld(browser).throws, 1, 'the throwing script ran once');
  const evaluates = record.requests.filter(r => r.params?.type === 'playwright_evaluate');
  assert.ok(evaluates.length >= 2 && evaluates.every(r => !('diagnostic' in r.params)), 'the client does not forward a caller\'s diagnostic option');
});

test('a raw command marked `diagnostic: true` with a script of its own runs that script in the main world, once', async () => {
  const {browser, session} = densePage();
  const error = await serviceCommand(session, {type: 'playwright_evaluate', browser_id: 'b', tab_id: '7', selector: '.m', selector_mode: 'all',
    diagnostic: true, timeout_ms: 1000, script: allScript(() => { window.throws = (window.throws ?? 0) + 1; throw new Error('once'); })}).then(() => null, e => e);
  assert.match(error?.message ?? '', /once/);
  assert.equal(mainWorld(browser).throws, 1, 'run once, in the main world');
  const {value} = await serviceCommand(session, {type: 'playwright_evaluate', browser_id: 'b', tab_id: '7', selector: '.m', selector_mode: 'all',
    diagnostic: true, timeout_ms: 1000, script: allScript(elements => [elements.length, typeof __cuaArguments])});
  assert.deepEqual(value, [251, 'object']);
});

test('the diagnostic is bounded in the page: a huge attribute crosses CDP cut to the sample\'s length', async () => {
  const huge = 'x'.repeat(300000);
  const {answers, session} = densePage({attrs: {'aria-label': huge, role: huge, type: huge}});
  let mark;
  const record = await client(session, 7, async tab => {
    await tab.playwright.locator('.m').count();
    mark = answers.length;
    await tab.playwright.locator('.m').click({timeoutMs: 10000});
  });
  const [link] = diagnosticsOf(record.error.message).matches;
  assert.deepEqual([link.ariaLabel, link.role, link.type], [huge.slice(0, 120), huge.slice(0, 120), huge.slice(0, 120)]);
  const crossed = answers.slice(mark);
  assert.ok(crossed.length > 0 && crossed.every(a => a.bytes < 10000), `every answer small: ${JSON.stringify(crossed)}`);
});

// --- a real Chrome: the engine's world reads the DOM, not what the page defined ------------------------------------

// A page whose own script redefines what the diagnostic reads (tagName, textContent, getAttribute, getClientRects,
// disabled), counting every call in `window.hits`; a page cannot reach an isolated world's wrappers, so a read made
// there sees the DOM's own values and counts nothing.
const TRAPPED = `<!doctype html><html><body><a class="m" href="#">link</a><button class="m">g0</button><button class="m">g1</button>
<script>
window.hits = 0;
const trap = (proto, name, value) => Object.defineProperty(proto, name, {configurable: true, get() { window.hits++; return value; }});
trap(Element.prototype, 'tagName', 'TRAP');
trap(Node.prototype, 'textContent', 'trap');
trap(HTMLButtonElement.prototype, 'disabled', true);
Element.prototype.getAttribute = function () { window.hits++; return 'trap'; };
Element.prototype.getClientRects = function () { window.hits++; return []; };
</script></body></html>`;

// The BackendApi surface CdpController uses, over a DevTools WebSocket of the page (tab 1).
async function chromeBackend(t, socketUrl) {
  const socket = new WebSocket(socketUrl);
  t.after(() => socket.close());
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const waiting = new Map(), events = [];
  socket.onmessage = ({data}) => {
    const msg = JSON.parse(data);
    if (msg.id != null) { const w = waiting.get(msg.id); waiting.delete(msg.id); if (msg.error) w?.reject(new Error(msg.error.message)); else w?.resolve(msg.result); }
    else for (const listener of events) listener({source: {tabId: 1, ...(msg.sessionId ? {sessionId: msg.sessionId} : {})}, method: msg.method, params: msg.params});
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, {resolve, reject});
    socket.send(JSON.stringify({id: n, method, params, ...(sessionId ? {sessionId} : {})}));
  });
  return {
    addEventListener(name, handler) { if (name === 'onCDPEvent') events.push(handler); return () => {}; },
    matchesCurrentSessionId: () => true,
    async attach() { return {}; },
    async detach() { return {}; },
    async attachTarget() { return {}; },
    async detachTarget() { return {}; },
    async getCommittedTabUrl() { return 'http://127.0.0.1/'; },
    async executeCdp({target, method, commandParams}) { return await send(method, commandParams ?? {}, target.sessionId); },
  };
}

test('in a real Chrome the diagnostic reads the DOM\'s own values and none of the page\'s getters; evaluateAll reads the page\'s', {skip: chromePath() == null ? 'no Chrome on this machine' : false, timeout: 60_000}, async t => {
  const chrome = await realChrome(t, {'/trapped': TRAPPED});
  await chrome.load('/trapped');
  const session = sessionOver(await chromeBackend(t, chrome.pageSocketUrl));
  const record = await client(session, 1, async tab => {
    let diagnostic;
    try { await tab.playwright.locator('.m').click({timeoutMs: 3000}); } catch (error) { diagnostic = error.message; }
    const hitsAfterDiagnostic = await chrome.evaluate('window.hits');
    const pageRead = await tab.playwright.locator('.m').evaluateAll(elements => elements.map(e => e.tagName));
    return {diagnostic, hitsAfterDiagnostic, pageRead, hitsAfterPageRead: await chrome.evaluate('window.hits')};
  });
  assert.equal(record.error, undefined, record.error?.message);
  const {diagnostic, hitsAfterDiagnostic, pageRead, hitsAfterPageRead} = record.result;
  assert.deepEqual(diagnosticsOf(diagnostic)?.matches?.map(m => [m.tag, m.text, m.visible, m.disabled]),
    [['a', 'link', true, false], ['button', 'g0', true, false], ['button', 'g1', true, false]], diagnostic);
  assert.equal(diagnosticsOf(diagnostic).visibleCount, 3);
  assert.equal(hitsAfterDiagnostic, 0, 'the diagnostic called none of the page\'s getters');
  assert.deepEqual(pageRead, ['TRAP', 'TRAP', 'TRAP'], 'user-facing evaluateAll runs in the page\'s main world');
  assert.ok(hitsAfterPageRead > 0);
});
