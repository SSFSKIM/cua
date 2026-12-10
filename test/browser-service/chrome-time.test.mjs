// Chrome's own time, apart from the page's (#623, rulings 1305 and 1306): on a busy machine a tab Chrome is not showing
// answers CDP commands at 0.12 s at the median and single ones in seconds, and the service's limits, sized for the page,
// failed actions that were only slow. Each limit is tested here on a fake clock (support/controlled-clock.mjs) or a
// fake host: the action's cap, the readying budget ahead of the action, the late answer of a locator command, a click's
// events, typing key by key, a screenshot as a whole, goto's phases, raw CDP, and the rule that only the host's own
// limit detaches the tab. Then the sentence an action with an effect gives when its command was sent and timed out.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ACTION_HANDLERS} from '../../src/browser-service/actions.mjs';
import {BackendApi} from '../../src/browser-service/backend.mjs';
import {
  ACTION_CAP_MS, CALLER_CAP_MARGIN_MS, CLICK_EVENTS_MS, Deadline, LATE_ANSWER_MS, READY_MS, SCREENSHOT_MS, actionCapMs,
  actionDeadline, currentAction, outsideAction, withinAction,
} from '../../src/browser-service/budgets.mjs';
import {CdpController} from '../../src/browser-service/cdp.mjs';
import {Clipboard} from '../../src/browser-service/clipboard.mjs';
import {Cursor} from '../../src/browser-service/cursor.mjs';
import {BrowserServiceError, DEADLINE_EXCEEDED, sentOnce, sentOnceSentence} from '../../src/browser-service/errors.mjs';
import {InjectedScripts} from '../../src/browser-service/injected.mjs';
import {CuaInput, INPUT_HANDLERS} from '../../src/browser-service/input.mjs';
import {ScreenshotSpaces} from '../../src/browser-service/screenshot-limit.mjs';
import {NAVIGATION_HANDLERS} from '../../src/browser-service/navigation.mjs';
import {READ_HANDLERS} from '../../src/browser-service/reads.mjs';
import {takeScreenshot} from '../../src/browser-service/screenshot.mjs';
import {SelectorEngine} from '../../src/browser-service/selectors.mjs';
import {BrowserSession} from '../../src/browser-service/session.mjs';
import {DEFAULT_CDP_TIMEOUT_MS} from '../../src/chrome/host.mjs';
import {FAKE_INJECTED_SOURCE, el, pageWorld} from './support/page-world.mjs';
import {onControlledClock} from './support/controlled-clock.mjs';
import {nativePipe, startRealHost} from './support/real-host.mjs';
import {execute, readyBrowser, scriptedPages, serviceOnHost} from './support/service-on-host.mjs';
import {connect} from '../../src/browser-service/backend.mjs';

const TAB = 6;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const rejection = async promise => { try { await promise; } catch (error) { return error; } assert.fail('expected a rejection'); };
const HOST_SENTENCE = (ms, method) => `Timed out after ${ms}ms waiting for CDP command ${method}.`;
// A page-world call abandoned at its deadline, as BackendApi.executeCdp abandons one: with the host's sentence.
const asBackend = (request, options, answering) => (options?.deadline
  ? options.deadline.race(answering).catch(error => {
    throw error.message === DEADLINE_EXCEEDED ? new BrowserServiceError('timeout', HOST_SENTENCE(request.timeoutMs, request.method)) : error;
  })
  : answering);

// The backend under BackendApi (its request/on surface), playing the host: a command's answer takes `delay(params)`
// ms; past its timeoutMs (the host's own 20 s without one) the host answers its timeout sentence, and detaches the tab
// unless the call asked to keep the debugger (recorded in `detached`). `deadline` abandons the wait as Backend.request
// does. Every request is recorded with the time it was sent.
function hostBackend({delay = () => 0, answer = () => ({})} = {}) {
  const handlers = new Map();
  const requests = [];
  const detached = [];
  return {
    requests, detached,
    on(name, handler) { handlers.set(name, [...(handlers.get(name) ?? []), handler]); return () => {}; },
    onClose() { return () => {}; },
    emit(name, params) { for (const handler of handlers.get(name) ?? []) handler(params); },
    request(method, params, {deadline, expired} = {}) {
      try { deadline?.check(); } catch (error) { return Promise.reject(error); }
      requests.push({method, params, at: Date.now()});
      return new Promise((resolve, reject) => {
        let disarm = () => {};
        const settle = (fn, value) => { disarm(); clearTimeout(limit); fn(value); };
        const command = method === 'executeCdp';
        const ms = delay(command ? params : {method});
        const limitMs = command ? (params.timeoutMs ?? DEFAULT_CDP_TIMEOUT_MS) : Infinity;
        const limit = Number.isFinite(limitMs) && ms > limitMs ? setTimeout(() => {
          if (params.preserveDebuggerOnTimeout !== true) detached.push(params.target.tabId);
          settle(reject, new Error(HOST_SENTENCE(limitMs, params.method)));
        }, limitMs) : undefined;
        if (deadline) disarm = deadline.whenSpent(() => reject(expired ? expired() : new BrowserServiceError('timeout', DEADLINE_EXCEEDED)));
        if (limit === undefined) setTimeout(() => settle(resolve, command ? answer(params) : {}), ms);
      });
    },
  };
}

const apiOn = backend => new BackendApi(backend, {getTurnMetadata: () => ({session_id: 'session-a', turn_id: 'turn-1'})});
const sentCdp = backend => backend.requests.filter(r => r.method === 'executeCdp').map(r => r.params);

// --- the cap -------------------------------------------------------------------------------------------------------

test('an action\'s cap: 25 s when the caller named no budget, the caller\'s and 22 s otherwise', () => {
  assert.equal(ACTION_CAP_MS, 25000);
  assert.equal(CALLER_CAP_MARGIN_MS, 22000);
  assert.equal(actionCapMs({}), 25000);
  assert.equal(actionCapMs({timeout_ms: 3000}), 25000);
  assert.equal(actionCapMs({timeout_ms: 60000}), 82000);
  assert.equal(actionCapMs({timeout_ms: 0}), 22000);
  assert.deepEqual({READY_MS, LATE_ANSWER_MS, CLICK_EVENTS_MS, SCREENSHOT_MS}, {READY_MS: 20000, LATE_ANSWER_MS: 10000, CLICK_EVENTS_MS: 15000, SCREENSHOT_MS: 20000});
});

test('inside an action every Deadline ends by the cap and keeps the budget its sentences name; outside it, its own', async t => {
  await onControlledClock(t, async () => {
    assert.equal(currentAction(), undefined);
    assert.equal(actionDeadline().ms, ACTION_CAP_MS, 'outside an action, 25 s from now');
    await withinAction(1000, async () => {
      const own = new Deadline(3000);
      assert.equal(own.ms, 3000);
      assert.ok(own.remaining() <= 1000, `bounded by the cap (${own.remaining()} ms)`);
      assert.equal(actionDeadline(), currentAction());
      await wait(400);
      assert.ok(new Deadline(5000).remaining() <= 600, 'a Deadline made later has what is left of the cap');
      assert.ok(outsideAction(() => new Deadline(5000).remaining()) > 4000, 'a tidy-up outside the action is not capped');
    });
  });
});

test('inside an action a call with no budget uses the host\'s own limit while the cap allows it, the cap after, and none past it', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'Runtime.evaluate' && params.commandParams.expression === 'slow' ? 30000 : 0)});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const error = await withinAction(ACTION_CAP_MS, async () => {
      await cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'});
      assert.equal(sentCdp(backend).at(-1).timeoutMs, undefined, 'with 25 s left: the host\'s own 20 s, the limit that detaches');
      await wait(6000);
      await cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyUp'});
      const {timeoutMs, preserveDebuggerOnTimeout} = sentCdp(backend).at(-1);
      assert.ok(timeoutMs <= ACTION_CAP_MS - 6000 && timeoutMs > 18000, `the cap once tighter (${timeoutMs} ms)`);
      assert.equal(preserveDebuggerOnTimeout, true, 'a limit from the cap keeps the debugger');
      return await rejection(cdp.call(TAB, 'Runtime.evaluate', {expression: 'slow'}));
    });
    assert.equal(error.code, 'timeout');
    assert.match(error.message, /^Timed out after 1\d{4}ms waiting for CDP command Runtime\.evaluate\.$/);
    assert.deepEqual(backend.detached, [], 'the cap ending never detaches the tab');
    const sent = sentCdp(backend).length;
    await withinAction(10, async () => {
      await wait(20);
      assert.equal((await rejection(cdp.call(TAB, 'DOM.enable'))).message, DEADLINE_EXCEEDED);
    });
    assert.equal(sentCdp(backend).length, sent, 'nothing is dispatched past the cap');
  });
});

// --- only the host's own limit detaches ----------------------------------------------------------------------------

test('only the host\'s own limit detaches: a command with a named limit asks the host to keep the debugger', async t => {
  assert.equal(DEFAULT_CDP_TIMEOUT_MS, 20000, 'the host\'s own per-command limit');
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'Runtime.releaseObject' || params.commandParams?.type === 'mousePressed' ? 25000 : 0)});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    await cdp.call(TAB, 'Runtime.releaseObject', {objectId: 'x'}, {deadline: new Deadline(100)}).catch(() => {});
    const press = await rejection(cdp.call(TAB, 'Input.dispatchMouseEvent', {type: 'mousePressed'}, {deadline: new Deadline(3000)}));
    assert.equal(press.code, 'timeout');
    assert.deepEqual(backend.detached, [], 'a release and a click whose budgets ran out leave the debugger attached');
    assert.ok(cdp.isTabAttached(TAB));
    const own = await rejection(cdp.call(TAB, 'Input.dispatchMouseEvent', {type: 'mousePressed'}));
    assert.equal(own.message, HOST_SENTENCE(20000, 'Input.dispatchMouseEvent'));
    assert.deepEqual(backend.detached, [TAB], 'the host\'s own 20 s detaches');
  });
});

test('real host: a release and a click event whose limits run out leave the debugger attached, and the next command needs no attach', async t => {
  const host = await startRealHost(t);
  const api = new BackendApi(await connect(host.socketPath, {nativePipe}), {getTurnMetadata: () => ({session_id: 'session-a', turn_id: 'turn-1'})});
  const cdp = new CdpController(api);
  const {id} = await api.createTab();
  await cdp.attach(id);
  host.ext.holdCdp('Runtime.releaseObject');
  host.ext.holdCdp('Input.dispatchMouseEvent');
  await rejection(cdp.call(id, 'Runtime.releaseObject', {objectId: 'x'}, {deadline: new Deadline(100)}));
  await rejection(cdp.call(id, 'Input.dispatchMouseEvent', {type: 'mousePressed', x: 1, y: 1}, {deadline: new Deadline(50)}));
  await wait(50);
  assert.equal(host.ext.state.held.has(`tab:${id}`), true, 'the host kept the debugger');
  const attaches = host.ext.calls.filter(c => c.method === 'debugger.attach').length;
  assert.deepEqual(await cdp.call(id, 'DOM.enable'), {});
  assert.equal(host.ext.calls.filter(c => c.method === 'debugger.attach').length, attaches, 'no re-attach');
  host.ext.releaseCdp('Runtime.releaseObject');
  host.ext.releaseCdp('Input.dispatchMouseEvent');
});

// --- readying, ahead of the action ---------------------------------------------------------------------------------

// A session over the host double: the attach and its setup take what `delay` says.
function sessionOn(backend) {
  return new BrowserSession(apiOn(backend), 'b', {type: 'extension', capabilities: {}}, {platform: 'linux'});
}

test('readying has 20 s of its own: an attach whose setup takes 15 s is ready, then the action\'s budget starts', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'Emulation.setFocusEmulationEnabled' ? 15000 : 0)});
    const session = sessionOn(backend);
    const started = Date.now();
    await session.ready(TAB);
    assert.ok(session.cdp.isTabAttached(TAB));
    assert.ok(Date.now() - started >= 15000);
    const attach = backend.requests.find(r => r.method === 'attach');
    assert.ok(attach, 'the attach request went out');
    const focus = sentCdp(backend).find(p => p.method === 'Emulation.setFocusEmulationEnabled');
    assert.ok(focus.timeoutMs > 19000 && focus.timeoutMs <= READY_MS, `the setup carries the readying budget (${focus.timeoutMs} ms)`);
  });
});

test('readying a locator action installs the locator engine in the top document within the readying budget', async t => {
  await onControlledClock(t, async () => {
    const {api, browser} = pageWorld();
    browser.tab(TAB, {elements: [el('p', {id: 'p', text: 'p'})]});
    const execute = api.executeCdp;
    api.executeCdp = async (request, options) => {
      const answering = (async () => {
        if (request.method === 'Runtime.evaluate' && request.commandParams.expression.includes('PlaywrightInjected.InjectedScript')) await wait(9000);
        return await execute(request, options);
      })();
      return await asBackend(request, options, answering);
    };
    api.addCloseListener = () => () => {};
    const session = new BrowserSession(api, 'b', {type: 'extension', capabilities: {}}, {platform: 'linux'});
    session.injected = new InjectedScripts(session.cdp, {source: FAKE_INJECTED_SOURCE});
    session.selectors = new SelectorEngine(session.cdp, session.injected);
    await session.ready(TAB, {locator: true});
    const installs = browser.calls.filter(c => c.method === 'Runtime.evaluate' && c.params.expression.includes('PlaywrightInjected.InjectedScript'));
    assert.equal(installs.length, 1, 'installed once, ahead of the action');
    const started = Date.now();
    assert.deepEqual(await READ_HANDLERS.playwright_locator_count({tab_id: String(TAB), selector: 'p'}, session), {count: 1});
    assert.ok(Date.now() - started < 1000, 'the read itself spends nothing on the install');
    assert.equal(browser.calls.filter(c => c.method === 'Runtime.evaluate' && c.params.expression.includes('PlaywrightInjected.InjectedScript')).length, 1);
  });
});

test('readying past its 20 s fails the action with the timeout; any other failure is left for the action to meet', async t => {
  await onControlledClock(t, async () => {
    const slow = sessionOn(hostBackend({delay: params => (params.method === 'attach' ? 60000 : 0)}));
    const error = await rejection(slow.ready(TAB));
    assert.equal(error.code, 'timeout');
    assert.equal(error.message, `Timed out after ${READY_MS}ms waiting for the debugger to attach to tab ${TAB}.`);
    const refusing = hostBackend();
    const request = refusing.request.bind(refusing);
    refusing.request = (method, params, options) => (method === 'attach' ? Promise.reject(new Error('Tab not found: 6')) : request(method, params, options));
    await sessionOn(refusing).ready(TAB);
  });
});

test('through the service: a click on a tab whose attach takes 3.4 s succeeds, the readying ahead of the click\'s budget', async t => {
  const env = await serviceOnHost(t);
  const browserId = await readyBrowser(env.service);
  const {id} = await execute(env.service, {type: 'create_tab', browser_id: browserId});
  env.ext.holdCdp('Emulation.setFocusEmulationEnabled');
  setTimeout(() => env.ext.releaseCdp('Emulation.setFocusEmulationEnabled'), 3400);
  assert.deepEqual(await execute(env.service, {type: 'cua_click', browser_id: browserId, tab_id: id, x: 5, y: 5}), {});
  const presses = env.ext.calls.filter(c => c.params?.method === 'Input.dispatchMouseEvent' && c.params.params.type === 'mousePressed');
  assert.equal(presses.length, 1);
});

// --- a locator command's late answer ---------------------------------------------------------------------------------

// The locator engine over the real controller against the fake page world, its in-page evaluations answering after
// `slow(request)` ms; abandoned at their deadline as the backend abandons them.
function locatorSession(elements, slow = () => 0) {
  const {api, browser} = pageWorld();
  browser.tab(TAB, {elements});
  const execute = api.executeCdp;
  api.executeCdp = async (request, options) => {
    browser.timeouts ??= [];
    browser.timeouts.push({method: request.method, timeoutMs: request.timeoutMs});
    const ms = slow(request);
    const answering = (async () => { if (ms > 0) await wait(ms); return await execute(request, options); })();
    return await asBackend(request, options, answering);
  };
  const cdp = new CdpController(api);
  const injected = new InjectedScripts(cdp, {source: FAKE_INJECTED_SOURCE});
  return {browser, session: {cdp, injected, selectors: new SelectorEngine(cdp, injected)}};
}
// The read's own evaluation (not the engine's install, which a first use of the document sends first).
const isRead = request => request.method === 'Runtime.evaluate' && request.commandParams.expression.includes('element => element.textContent')
  && !request.commandParams.expression.includes('PlaywrightInjected.InjectedScript');

test('a locator read sent before its 3 s ran out is waited for up to 10 s more: answered at 9 s, it succeeds, with no new attempt', async t => {
  await onControlledClock(t, async () => {
    let reads = 0;
    const {browser, session} = locatorSession([el('p', {id: 'p', text: 'late'})], request => (isRead(request) && ++reads === 1 ? 9000 : 0));
    const started = Date.now();
    assert.deepEqual(await READ_HANDLERS.playwright_locator_text_content({tab_id: String(TAB), selector: '#p'}, session), {value: 'late'});
    assert.ok(Date.now() - started >= 9000);
    assert.equal(reads, 1, 'one attempt');
    const read = browser.timeouts.find(t => t.method === 'Runtime.evaluate' && t.timeoutMs > 3000);
    assert.ok(read.timeoutMs <= 3000 + LATE_ANSWER_MS, `the host is given the budget and the late answer (${read.timeoutMs} ms)`);
  });
});

test('past the budget and its 10 s the read fails with the selector\'s sentence naming the command, and no attempt follows', async t => {
  await onControlledClock(t, async () => {
    let reads = 0;
    const {session} = locatorSession([el('p', {id: 'p', text: 'x'})], request => (isRead(request) ? (++reads, 30000) : 0));
    const started = Date.now();
    const error = await rejection(READ_HANDLERS.playwright_locator_text_content({tab_id: String(TAB), selector: '#p'}, session));
    const took = Date.now() - started;
    assert.equal(error.code, 'timeout');
    assert.match(error.message, /^Timed out after 3000ms waiting for selector #p: Timed out after 1\d{4}ms waiting for CDP command Runtime\.evaluate\.$/);
    assert.ok(took >= 12900 && took < 13500, `ended at the budget and the late answer (${took} ms)`);
    assert.equal(reads, 1);
  });
});

test('a missing element still fails at 3 s: the late answer is for a command already sent, not for more attempts', async t => {
  await onControlledClock(t, async () => {
    const {session} = locatorSession([]);
    const started = Date.now();
    const error = await rejection(READ_HANDLERS.playwright_locator_text_content({tab_id: String(TAB), selector: '#absent'}, session));
    assert.equal(error.code, 'timeout');
    assert.ok(Date.now() - started < 3300, `${Date.now() - started} ms`);
  });
});

// --- a click's events ------------------------------------------------------------------------------------------------

// A recording controller whose Input calls take `delay(params)` ms, abandoned at their deadline with the host's
// sentence and marked sent, as the real controller does; loads recorded.
function inputOn(delay = () => 0) {
  const log = [];
  const loads = [];
  const cdp = {
    async callTarget(target, method, params, options = {}) {
      const timeoutMs = options.deadline?.timeoutMs();
      log.push({method, params, timeoutMs, at: Date.now()});
      const ms = delay(params ?? {}, method);
      if (ms === 0) return {};
      return await options.deadline.race(wait(ms)).catch(error => {
        const sent = new BrowserServiceError('timeout', HOST_SENTENCE(timeoutMs, method));
        sent.sentEffect = options.effect;
        throw error.message === DEADLINE_EXCEEDED ? sent : error;
      });
    },
    async call(tabId, method, params, options) { return await this.callTarget({tabId}, method, params, options); },
    async waitForPageLoadEvent(target, options) { loads.push({options, at: Date.now()}); const deadline = await options.after; loads.at(-1).deadline = deadline; loads.at(-1).armedAt = Date.now(); },
  };
  const cursor = new Cursor({async moveMouse() { return {}; }});
  const session = {cdp, cursor, platform: 'linux', input: new CuaInput(cdp, cursor, null, {platform: 'linux'}), screenshotSpaces: new ScreenshotSpaces()};
  return {log, loads, session, run: (type, params) => INPUT_HANDLERS[type]({browser_id: 'b', tab_id: '4', ...params}, session)};
}

test('a click\'s cursor and events have 15 s: events answered at 4 s each land, and the load wait keeps the click\'s 3 s after them', async t => {
  await onControlledClock(t, async () => {
    const {log, loads, run} = inputOn(params => (params.type === 'mousePressed' || params.type === 'mouseReleased' ? 4000 : 0));
    const started = Date.now();
    assert.deepEqual(await run('cua_click', {x: 1, y: 2}), {});
    const events = log.filter(e => e.method === 'Input.dispatchMouseEvent');
    assert.equal(events.length, 3);
    assert.ok(events[0].timeoutMs > 14900 && events[0].timeoutMs <= CLICK_EVENTS_MS, `${events[0].timeoutMs} ms`);
    assert.equal(loads.length, 1);
    assert.equal(loads[0].options.timeoutMs, 3000, 'the load wait keeps the click\'s 3 s');
    assert.ok(loads[0].armedAt - started >= 8000, 'and begins after the events');
    assert.equal(loads[0].deadline.ms, 3000);
  });
});

test('a click whose press outlasts its 15 s says it may have landed and was not sent again; a stalled move says nothing of it', async t => {
  await onControlledClock(t, async () => {
    const pressed = inputOn(params => (params.type === 'mousePressed' ? 30000 : 0));
    const error = await rejection(pressed.run('cua_click', {x: 1, y: 2}));
    assert.equal(error.code, 'timeout');
    assert.match(error.message, /^Timed out after 15000ms waiting for CDP command Input\.dispatchMouseEvent\. The click was sent to the page once and may have taken effect there; it was not sent again\.$/);
    assert.equal(error.retryable, false);
    assert.equal(pressed.log.filter(e => e.params?.type === 'mousePressed').length, 1, 'not sent again');
    assert.equal(pressed.log.filter(e => e.params?.type === 'mouseReleased').length, 0);
    const double = inputOn(params => (params.type === 'mouseReleased' && params.clickCount === 2 ? 30000 : 0));
    assert.match((await rejection(double.run('cua_double_click', {x: 1, y: 2}))).message, /The double click was sent to the page once/);
    const moved = inputOn(params => (params.type === 'mouseMoved' ? 30000 : 0));
    assert.equal((await rejection(moved.run('cua_click', {x: 1, y: 2}))).message, HOST_SENTENCE(15000, 'Input.dispatchMouseEvent'),
      'the press was never sent: today\'s wording');
  });
});

test('inside the cap a click that follows a slow readying ends at the action\'s 25 s, not 15 s after it began', async t => {
  await onControlledClock(t, async () => {
    const {run} = inputOn(params => (params.type === 'mousePressed' ? 30000 : 0));
    const started = Date.now();
    const error = await withinAction(ACTION_CAP_MS, async () => {
      await wait(18000);                    // what a slow readying spent
      return await rejection(run('cua_click', {x: 1, y: 2}));
    });
    assert.equal(error.code, 'timeout');
    const took = Date.now() - started;
    assert.ok(took >= 24900 && took < 25500, `ended at the cap (${took} ms)`);
  });
});

// --- typing key by key -------------------------------------------------------------------------------------------------

function typingSession(slowKeys) {
  const {api, browser} = pageWorld();
  browser.tab(TAB, {elements: [el('input', {id: 'text', type: 'text', value: ''})]});
  const execute = api.executeCdp;
  const dispatched = [];
  api.executeCdp = async (request, options) => {
    if (request.method === 'Input.dispatchKeyEvent') dispatched.push(`${request.commandParams.type} ${request.commandParams.key}`);
    const answering = (async () => {
      if (request.method === 'Input.dispatchKeyEvent') await wait(slowKeys(request));
      return await execute(request, options);
    })();
    return await asBackend(request, options, answering);
  };
  const cdp = new CdpController(api);
  const injected = new InjectedScripts(cdp, {source: FAKE_INJECTED_SOURCE});
  const session = {cdp, injected, selectors: new SelectorEngine(cdp, injected), cursor: new Cursor({async moveMouse() { return {}; }}),
    clipboard: new Clipboard(), platform: 'linux'};
  const keys = () => [...dispatched];
  return {session, keys, run: params => ACTION_HANDLERS.playwright_locator_press_sequentially({tab_id: String(TAB), selector: '#text', ...params}, session)};
}

test('typing key by key runs until the action\'s 25 s: ten characters at 0.4 s a key event take 8 s and all land', async t => {
  await onControlledClock(t, async () => {
    const {keys, run} = typingSession(() => 400);
    const started = Date.now();
    assert.deepEqual(await run({value: 'abcdefghij'}), {});
    assert.ok(Date.now() - started > 8000, 'longer than the vendor\'s 5 s');
    assert.equal(keys().length, 20);
  });
});

test('typing past the action\'s 25 s stops there; a key sent and timed out names its character', async t => {
  await onControlledClock(t, async () => {
    const {keys, run} = typingSession(request => (request.commandParams.key === 'c' && request.commandParams.type === 'keyDown' ? 60000 : 100));
    const started = Date.now();
    const error = await rejection(run({value: 'abcdef'}));
    const took = Date.now() - started;
    assert.equal(error.code, 'timeout');
    assert.match(error.message, /^Timed out after 2\d{4}ms waiting for CDP command Input\.dispatchKeyEvent\. Character 3 of 6 was sent to the page once and may have taken effect there; it was not sent again\.$/);
    assert.ok(took >= 24900 && took < 25500, `${took} ms`);
    assert.deepEqual(keys(), ['keyDown a', 'keyUp a', 'keyDown b', 'keyUp b', 'keyDown c']);
  });
});

test('the field is still made ready within the vendor\'s 5 s', async t => {
  await onControlledClock(t, async () => {
    const {session} = typingSession(() => 0);
    const started = Date.now();
    const error = await rejection(ACTION_HANDLERS.playwright_locator_press_sequentially({tab_id: String(TAB), selector: '#absent', value: 'x', timeout_ms: 60000}, session));
    assert.equal(error.code, 'timeout');
    assert.ok(Date.now() - started < 5300, `${Date.now() - started} ms`);
  });
});

// --- a key press, a paste, a navigation, and a read --------------------------------------------------------------------

test('the sentence names what may have landed, only for the effect whose own dispatch it was, and leaves every other failure as it was', () => {
  const effect = {};
  const sent = new BrowserServiceError('timeout', HOST_SENTENCE(3000, 'Input.dispatchKeyEvent'));
  sent.sentEffect = effect;
  const press = sentOnce(sent, effect, sentOnceSentence('The key press'));
  assert.equal(press.message, 'Timed out after 3000ms waiting for CDP command Input.dispatchKeyEvent. The key press was sent to the page once and may have taken effect there; it was not sent again.');
  assert.equal(press.code, 'timeout');
  assert.equal(press.cause, sent);
  assert.equal(sentOnce(sent, {}, sentOnceSentence('The key press')), sent, 'another effect\'s mark earns nothing');
  const unsent = new BrowserServiceError('timeout', DEADLINE_EXCEEDED);
  assert.equal(sentOnce(unsent, effect, sentOnceSentence('The key press')), unsent, 'a command never sent keeps today\'s wording');
  const other = new Error('Debugger unattached');
  assert.equal(sentOnce(other, effect, sentOnceSentence('The key press')), other);
});

test('the controller marks the effect\'s own dispatch that was sent and timed out, not one refused before dispatch, not a call without an effect', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'Input.dispatchKeyEvent' ? 9000 : 0)});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const effect = {};
    const sent = await rejection(cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'}, {deadline: new Deadline(1000), effect}));
    assert.equal(sent.sentEffect, effect);
    const plain = await rejection(cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'}, {deadline: new Deadline(1000)}));
    assert.equal(plain.sentEffect, undefined);
    const unsent = await rejection(cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'}, {deadline: new Deadline(0), effect: {}}));
    assert.equal(unsent.sentEffect, undefined);
  });
});

test('a key press and a navigation that were sent and timed out say they may have landed; a read keeps its wording', async t => {
  await onControlledClock(t, async () => {
    const delays = {'Input.dispatchKeyEvent': 30000, 'Page.navigate': 30000};
    const backend = hostBackend({delay: params => delays[params.method] ?? 0, answer: params => (params.method === 'Runtime.evaluate'
      ? {result: {type: 'object', value: {href: 'https://a.test/', readyState: 'complete'}}}
      : params.method === 'Page.getFrameTree' ? {frameTree: {frame: {id: 'F'}}} : {})});
    const session = sessionOn(backend);
    await session.cdp.attach(TAB);
    const press = await rejection(INPUT_HANDLERS.cua_keypress({tab_id: String(TAB), keys: ['Enter']}, session));
    assert.match(press.message, /^Timed out after 20000ms waiting for CDP command Input\.dispatchKeyEvent\. The key press Enter was sent to the page once/);
    const goto = await rejection(NAVIGATION_HANDLERS.navigate_tab_url({tab_id: String(TAB), url: 'https://b.test/'}, session));
    assert.match(goto.message, /^Timed out after \d+ms waiting for CDP command Page\.navigate\. The navigation was sent to the page once and may have taken effect there; it was not sent again\.$/);
    delays['Runtime.evaluate'] = 30000;
    const read = await rejection(READ_HANDLERS.playwright_locator_count({tab_id: String(TAB), selector: 'p'}, session));
    assert.doesNotMatch(read.message, /sent to the page once/, 'a read keeps today\'s wording');
  });
});

test('a paste sent and timed out says it may have landed', async t => {
  await onControlledClock(t, async () => {
    const {api, browser} = pageWorld();
    browser.tab(TAB, {elements: [el('input', {id: 'text', type: 'text', value: ''})]});
    const execute = api.executeCdp;
    api.executeCdp = async (request, options) => {
      if (request.method === 'Runtime.evaluate' && request.commandParams.expression.includes('const pageFunction')) {
        await options.deadline.race(wait(60000)).catch(() => {});
        const error = new Error(HOST_SENTENCE(request.timeoutMs, 'Runtime.evaluate'));
        throw error;
      }
      return await execute(request, options);
    };
    const cdp = new CdpController(api);
    const clipboard = new Clipboard();
    clipboard.ensurePageClipboard = async () => {};
    const session = {cdp, clipboard, platform: 'linux', tabs: {get: async id => ({id, url: 'https://fixture.test/'})}};
    const error = await rejection(INPUT_HANDLERS.cua_type({tab_id: String(TAB), text: 'hi'}, session));
    assert.match(error.message, /^Timed out after \d+ms waiting for CDP command Runtime\.evaluate\. The paste was sent to the page once and may have taken effect there; it was not sent again\.$/);
  });
});

// --- goto ----------------------------------------------------------------------------------------------------------------

test('goto: its first three commands are Chrome\'s, on 20 s of their own; the page\'s 10 s start at Page.navigate', async t => {
  await onControlledClock(t, async () => {
    let backend;
    backend = hostBackend({
      delay: params => (['Runtime.evaluate', 'Page.enable', 'Page.getFrameTree'].includes(params.method) ? 4000 : 0),
      answer: params => {
        if (params.method === 'Runtime.evaluate') return {result: {type: 'object', value: {href: 'https://a.test/', readyState: 'complete'}}};
        if (params.method === 'Page.getFrameTree') return {frameTree: {frame: {id: 'F'}}};
        if (params.method === 'Page.navigate') {
          setTimeout(() => {
            backend.emit('onCDPEvent', {source: {tabId: TAB}, method: 'Page.frameNavigated', params: {frame: {id: 'F', url: 'https://b.test/'}, type: 'Navigation'}});
            backend.emit('onCDPEvent', {source: {tabId: TAB}, method: 'Page.loadEventFired', params: {timestamp: 1}});
          }, 8000);
          return {frameId: 'F', loaderId: 'L2'};
        }
        return {};
      },
    });
    const session = sessionOn(backend);
    await session.cdp.attach(TAB);
    const started = Date.now();
    assert.deepEqual(await NAVIGATION_HANDLERS.navigate_tab_url({tab_id: String(TAB), url: 'https://b.test/'}, session), {});
    assert.ok(Date.now() - started >= 20000, 'twelve seconds before the navigation, eight after it: past the old shared 10 s');
    const navigate = sentCdp(backend).find(p => p.method === 'Page.navigate');
    assert.ok(navigate.timeoutMs > 9900 && navigate.timeoutMs <= 10000, `the page's 10 s from Page.navigate (${navigate.timeoutMs} ms)`);
    const enable = sentCdp(backend).filter(p => p.method === 'Page.enable').at(-1);
    assert.ok(enable.timeoutMs > 15000 && enable.timeoutMs <= READY_MS, `the readying's 20 s (${enable.timeoutMs} ms)`);
  });
});

// --- a screenshot as a whole ---------------------------------------------------------------------------------------------

test('a screenshot has 20 s in all: a capture command answered at 12 s lands, and the whole ends at 20 s', async t => {
  await onControlledClock(t, async () => {
    const calls = [];
    const fake = slow => ({
      async call(tabId, method, params, options = {}) {
        const timeoutMs = options.deadline?.timeoutMs(options.timeoutMs);
        calls.push({method, timeoutMs, deadline: options.deadline?.ms});
        const ms = slow[method] ?? 0;
        if (ms > 0) await options.deadline.race(wait(ms));
        if (method === 'Runtime.evaluate') return {result: {value: 1}};
        if (method === 'Page.getLayoutMetrics') return {cssVisualViewport: {pageX: 0, pageY: 0, clientWidth: 800, clientHeight: 600}};
        if (method === 'Page.captureScreenshot') return {data: 'Q0FQ'};
        return {};
      },
      async withInternalScreencast() { return undefined; },
    });
    assert.deepEqual(await takeScreenshot(fake({'Page.getLayoutMetrics': 12000}), TAB, {}, 'css'), {data: 'Q0FQ'});
    assert.ok(calls.every(c => c.deadline === SCREENSHOT_MS), 'every command on the screenshot\'s 20 s');
    assert.equal(calls.find(c => c.method === 'Page.captureScreenshot').timeoutMs, 5000, 'the capture keeps its 5 s inside it');
    calls.length = 0;
    const started = Date.now();
    const error = await rejection(takeScreenshot(fake({'Runtime.evaluate': 0, 'Page.getLayoutMetrics': 30000}), TAB, {fullPage: true}, 'css'));
    assert.equal(error.code, 'timeout');
    assert.ok(Date.now() - started <= SCREENSHOT_MS + 50, `${Date.now() - started} ms`);
  });
});
