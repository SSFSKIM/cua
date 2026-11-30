// #623's first review wave: the cap bounds everything inside an action, an effect is never sent twice nor said to be
// sent by a setup call, a gesture names the part of it that was sent, and the tidy-ups after a failure run outside the
// spent cap, keep the debugger and never attach again. On the controlled clock (support/controlled-clock.mjs) and the
// host double of chrome-time.test.mjs, or recording doubles where a command's shape is the point.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {ACTION_HANDLERS} from '../../src/browser-service/actions.mjs';
import {BackendApi} from '../../src/browser-service/backend.mjs';
import {ACTION_CAP_MS, CLEANUP_MS, Deadline, READY_MS, currentAction, readyingDeadline, withinAction} from '../../src/browser-service/budgets.mjs';
import {CdpController} from '../../src/browser-service/cdp.mjs';
import {Clipboard} from '../../src/browser-service/clipboard.mjs';
import {Cursor} from '../../src/browser-service/cursor.mjs';
import {BrowserServiceError, DEADLINE_EXCEEDED} from '../../src/browser-service/errors.mjs';
import {COMMAND_HANDLERS} from '../../src/browser-service/index.mjs';
import {INJECTED_GLOBAL, InjectedScripts, WORLD_NAME} from '../../src/browser-service/injected.mjs';
import {CuaInput, INPUT_HANDLERS} from '../../src/browser-service/input.mjs';
import {NAVIGATION_HANDLERS} from '../../src/browser-service/navigation.mjs';
import {performClipboardShortcut} from '../../src/browser-service/paste.mjs';
import {takeScreenshot} from '../../src/browser-service/screenshot.mjs';
import {SelectorEngine} from '../../src/browser-service/selectors.mjs';
import {DEFAULT_CDP_TIMEOUT_MS} from '../../src/chrome/host.mjs';
import {LOCATOR_DIAGNOSTIC_SCRIPT} from '../../src/cua-api/locator-diagnostic.mjs';
import {FAKE_INJECTED_SOURCE, el, pageWorld} from './support/page-world.mjs';
import {onControlledClock} from './support/controlled-clock.mjs';
import {execute, readyBrowser, serviceOnHost} from './support/service-on-host.mjs';

const TAB = 6;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const never = () => new Promise(() => {});
const rejection = async promise => { try { await promise; } catch (error) { return error; } assert.fail('expected a rejection'); };
const HOST_SENTENCE = (ms, method) => `Timed out after ${ms}ms waiting for CDP command ${method}.`;

// The host behind BackendApi, as chrome-time.test.mjs's: answers after `delay(params)` ms (`fail(params)` may answer
// an error instead), its own 20 s or the named timeoutMs enforced, a detach recorded unless the call keeps the debugger.
function hostBackend({delay = () => 0, answer = () => ({}), fail = () => null} = {}) {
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
        const failure = fail(command ? params : {method});
        const limitMs = command ? (params.timeoutMs ?? DEFAULT_CDP_TIMEOUT_MS) : Infinity;
        const limit = Number.isFinite(limitMs) && ms > limitMs ? setTimeout(() => {
          if (params.preserveDebuggerOnTimeout !== true) detached.push(params.target.tabId);
          settle(reject, new Error(HOST_SENTENCE(limitMs, params.method)));
        }, limitMs) : undefined;
        if (deadline) disarm = deadline.whenSpent(() => reject(expired ? expired() : new BrowserServiceError('timeout', DEADLINE_EXCEEDED)));
        if (limit === undefined) setTimeout(() => (failure ? settle(reject, new Error(failure)) : settle(resolve, command ? answer(params) : {})), ms);
      });
    },
  };
}
const apiOn = backend => new BackendApi(backend, {getTurnMetadata: () => ({session_id: 'session-a', turn_id: 'turn-1'})});
const sent = (backend, predicate = () => true) => backend.requests.filter(r => r.method === 'executeCdp' && predicate(r.params)).map(r => ({...r.params, at: r.at}));
const presses = backend => sent(backend, p => p.commandParams?.type === 'mousePressed');

// --- P1-1: an effect is sent again only after a refusal that proves it never reached the page --------------------------

test('an effect is sent again only after a refusal proven to come before dispatch; a read is retried as before', async t => {
  await onControlledClock(t, async () => {
    for (const [refusal, retried] of [
      ['Debugger unattached', true],
      [`Debugger is not attached to the tab with id: ${TAB}.`, true],
      ['Detached while handling command.', false],
      ['Error: Debugger is not attached (lost mid-command)', false],
    ]) {
      let first = true;
      const backend = hostBackend({fail: params => (params.commandParams?.type === 'mousePressed' && first ? (first = false, refusal) : null)});
      const cdp = new CdpController(apiOn(backend));
      await cdp.attach(TAB);
      const effect = {};
      const press = cdp.call(TAB, 'Input.dispatchMouseEvent', {type: 'mousePressed'}, {deadline: new Deadline(5000), effect});
      if (retried) {
        assert.deepEqual(await press, {}, refusal);
        assert.equal(presses(backend).length, 2, `${refusal}: sent again`);
      } else {
        const error = await rejection(press);
        assert.equal(presses(backend).length, 1, `${refusal}: never sent again`);
        assert.equal(error.sentEffect, effect, `${refusal}: may have landed`);
      }
      let readFirst = true;
      const reads = hostBackend({fail: params => (params.method === 'Runtime.evaluate' && readFirst ? (readFirst = false, refusal) : null)});
      const readCdp = new CdpController(apiOn(reads));
      await readCdp.attach(TAB);
      if (refusal !== 'Detached while handling command.') {
        await readCdp.call(TAB, 'Runtime.evaluate', {expression: '1'}, {deadline: new Deadline(5000)});
        assert.equal(sent(reads, p => p.method === 'Runtime.evaluate').length, 2, `${refusal}: a read is retried`);
      }
    }
  });
});

test('an input command with no effect identity is not sent again after an unproven refusal either', async t => {
  await onControlledClock(t, async () => {
    let first = true;
    const backend = hostBackend({fail: params => (params.method === 'Input.dispatchKeyEvent' && first ? (first = false, 'Detached while handling command.') : null)});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    await rejection(cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'}, {deadline: new Deadline(5000)}));
    assert.equal(sent(backend, p => p.method === 'Input.dispatchKeyEvent').length, 1);
  });
});

// --- P1-5: a setup call's failure never says the effect was sent ---------------------------------------------------------

test('a click whose press is refused and whose re-attach then times out does not say the click was sent', async t => {
  await onControlledClock(t, async () => {
    let refused = false;
    let attaches = 0;
    // The press is refused before dispatch; the re-attach's Page.enable then times out at the host (its own sentence).
    const backend = hostBackend({
      fail: params => {
        if (params.method === 'attach') { attaches += 1; return null; }
        if (params.commandParams?.type === 'mousePressed' && !refused) { refused = true; return 'Debugger unattached'; }
        return params.method === 'Page.enable' && attaches > 1 ? HOST_SENTENCE(1000, 'Page.enable') : null;
      },
    });
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
    const error = await rejection(input.clickPoint({clickCount: 1, modifiers: 0, point: {x: 1, y: 2}, tabId: TAB, timeoutMs: 3000}));
    assert.ok(attaches >= 2, 'the press was refused and the tab attached again');
    assert.doesNotMatch(error.message, /sent to the page once/, error.message);
  });
});

// --- P1-3 and P1-4: the cap bounds the action itself, setup included ------------------------------------------------------

test('an action is answered at its cap whatever it waits on, and a late completion sends nothing', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend();
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    let release;
    const outside = new Promise(resolve => { release = resolve; });
    const started = Date.now();
    let late;
    const error = await rejection(withinAction(3000, async () => {
      await outside;
      late = cdp.call(TAB, 'Input.dispatchMouseEvent', {type: 'mousePressed'}).catch(e => e);
      await late;
    }));
    assert.equal(error.message, DEADLINE_EXCEEDED);
    const took = Date.now() - started;
    assert.ok(took >= 3000 && took < 3400, `answered at the cap (${took} ms)`);
    release();
    await wait(10);
    assert.equal((await late).message, DEADLINE_EXCEEDED, 'the late completion is refused');
    assert.equal(presses(backend).length, 0, 'nothing sent past the cap');
  });
});

test('inside an action a backend wait with no deadline of its own (the cursor, a frame target\'s attach) ends at the cap', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'moveMouse' || params.method === 'attachTarget' ? 600000 : 0)});
    const api = apiOn(backend);
    const started = Date.now();
    await withinAction(4000, () => new Cursor(api).moveMouse(TAB, 1, 2));    // aiming never fails the action
    assert.ok(Date.now() - started >= 4000 && Date.now() - started < 4400, `the acknowledgment's wait ended at the cap (${Date.now() - started} ms)`);
    await withinAction(2000, async () => {
      await rejection(api.attachTarget(TAB, 'T1'));
      assert.ok(currentAction().expired(), 'ended with the cap');
    }).catch(() => {});
  });
});

test('the host\'s own limit or the cap is chosen at the dispatch, after a slow attach; the attach itself is bounded by the cap', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'attach' ? 10000 : 0)});
    const cdp = new CdpController(apiOn(backend));
    await withinAction(ACTION_CAP_MS, async () => {
      await cdp.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'});
    });
    const [key] = sent(backend, p => p.method === 'Input.dispatchKeyEvent');
    assert.ok(key.timeoutMs > 14000 && key.timeoutMs <= 15000, `the cap's 15 s left at the dispatch, not the host's 20 s (${key.timeoutMs})`);
    assert.equal(key.preserveDebuggerOnTimeout, true);
    const hanging = hostBackend({delay: params => (params.method === 'attach' ? 600000 : 0)});
    const stuck = new CdpController(apiOn(hanging));
    const started = Date.now();
    await rejection(withinAction(5000, () => stuck.call(TAB, 'Input.dispatchKeyEvent', {type: 'keyDown'})));
    assert.ok(Date.now() - started < 5400, `an attach that never answers ends with the cap (${Date.now() - started} ms)`);
  });
});

// --- P1-2: the locator diagnostic is bounded hard at its 1 s ----------------------------------------------------------------

test('through the service: the locator diagnostic answers within its 1 s on a tab whose attach is held, with no readying', async t => {
  const env = await serviceOnHost(t);
  const browserId = await readyBrowser(env.service);
  const {id} = await execute(env.service, {type: 'create_tab', browser_id: browserId});
  env.ext.holdCdp('Emulation.setFocusEmulationEnabled');
  const started = Date.now();
  await rejection(execute(env.service, {type: 'playwright_evaluate', browser_id: browserId, tab_id: id, selector: 'button', selector_mode: 'all',
    script: LOCATOR_DIAGNOSTIC_SCRIPT, timeout_ms: 1000, diagnostic: true}));
  const took = Date.now() - started;
  env.ext.releaseCdp('Emulation.setFocusEmulationEnabled');
  assert.ok(took < 1600, `bounded at its 1 s (${took} ms)`);
});

test('only the client\'s own read is the locator diagnostic: its script, marked; a caller\'s option is not forwarded', async () => {
  const source = await import('node:fs').then(fs => fs.readFileSync(new URL('../../src/cua-api/browser-client.mjs', import.meta.url), 'utf8'));
  const read = source.slice(source.indexOf('async #locatorDiagnostic('), source.indexOf('async actionError('));
  assert.match(read, /script: LOCATOR_DIAGNOSTIC_SCRIPT,[\s\S]*timeout_ms: 1000,\s*diagnostic: true,/);
  const start = source.indexOf('async evaluateAll(');
  const evaluateAll = source.slice(start, source.indexOf('\n  }\n', start));
  assert.doesNotMatch(evaluateAll, /\bdiagnostic\s*:|\.diagnostic\b/);
});

// --- P2-1, P2-3: the reclaim inside the cap; readying decided by the engine's use ----------------------------------------

// A runtime and session for index.mjs's command wrapper: the reclaim and the readying recorded.
function wrapperRuntime({claim = async id => ({id})} = {}) {
  const readied = [];
  const session = {
    clientInfo: {type: 'extension'},
    tabs: {needsReclaim: () => true, claim, recordAcquired() {}},
    async ready(tabId, options) { readied.push({tabId, ...options}); },
    selectors: {evaluateInFrame: async () => ({})},
  };
  const runtime = {context: {get: async () => ({})}, disposed: false, sessionFor: () => session, commandSessions: new Set()};
  return {runtime, session, readied};
}

test('the cap starts before the tab is claimed again, and bounds the claim', async t => {
  await onControlledClock(t, async () => {
    let inAction = false;
    const {runtime} = wrapperRuntime({claim: () => { inAction = currentAction() != null; return never(); }});
    const started = Date.now();
    const error = await rejection(COMMAND_HANDLERS.get('cua_click')({browser_id: 'b', tab_id: String(TAB), x: 1, y: 2}, runtime));
    assert.equal(inAction, true, 'the claim runs inside the action');
    assert.equal(error.message, DEADLINE_EXCEEDED);
    const took = Date.now() - started;
    assert.ok(took >= ACTION_CAP_MS && took < ACTION_CAP_MS + 500, `${took} ms`);
  });
});

test('the DOM snapshot is readied with the locator engine: readying follows the handler\'s use of it', async () => {
  const {runtime, readied} = wrapperRuntime();
  await COMMAND_HANDLERS.get('playwright_dom_snapshot')({browser_id: 'b', tab_id: String(TAB)}, runtime).catch(() => {});
  await COMMAND_HANDLERS.get('playwright_evaluate')({browser_id: 'b', tab_id: String(TAB), script: 'return 1;'}, runtime).catch(() => {});
  await COMMAND_HANDLERS.get('playwright_evaluate')({browser_id: 'b', tab_id: String(TAB), selector: 'p', script: 'return 1;'}, runtime).catch(() => {});
  assert.deepEqual(readied.map(r => r.locator), [true, false, true]);
});

// --- P2-2: a joining caller waits on its own deadline -------------------------------------------------------------------

test('a caller that joins an attachment under way waits for it on its own deadline; the attachment goes on for its starter', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.method === 'attach' ? 20000 : 0)});
    const cdp = new CdpController(apiOn(backend));
    const starter = cdp.ensureAttachedTab(TAB);                    // a raw-CDP style attachment, no deadline
    await wait(10);
    const started = Date.now();
    const joiner = await rejection(cdp.ensureAttachedTab(TAB, {deadline: new Deadline(2000)}));
    assert.equal(joiner.code, 'timeout');
    assert.ok(Date.now() - started < 2300, `${Date.now() - started} ms`);
    await starter;
    assert.ok(cdp.isTabAttached(TAB), 'the starter\'s attachment was not dropped by the joiner\'s deadline');
  });
});

// --- P2-4: goto's readying is one budget, spent before Page.navigate -----------------------------------------------------

function gotoSession({frameTreeMs = 0} = {}) {
  let backend;
  backend = hostBackend({
    delay: params => (params.method === 'Page.getFrameTree' ? frameTreeMs : 0),
    answer: params => {
      if (params.method === 'Runtime.evaluate') return {result: {type: 'object', value: {href: 'https://a.test/', readyState: 'complete'}}};
      if (params.method === 'Page.getFrameTree') return {frameTree: {frame: {id: 'F'}}};
      if (params.method === 'Page.navigate') {
        setTimeout(() => backend.emit('onCDPEvent', {source: {tabId: TAB}, method: 'Page.loadEventFired', params: {timestamp: 1}}), 10);
        return {frameId: 'F', loaderId: 'L2'};
      }
      return {};
    },
  });
  const cdp = new CdpController(apiOn(backend));
  return {backend, cdp, session: {cdp, getCurrentSessionId: () => 'session-a'}};
}

test('goto fails before Page.navigate when its readying is spent, a swallowed frame-tree timeout included', async t => {
  await onControlledClock(t, async () => {
    const swallowed = gotoSession({frameTreeMs: 60000});
    await swallowed.cdp.attach(TAB);
    const error = await rejection(NAVIGATION_HANDLERS.navigate_tab_url({tab_id: String(TAB), url: 'https://b.test/'}, swallowed.session));
    assert.equal(error.message, DEADLINE_EXCEEDED);
    assert.equal(sent(swallowed.backend, p => p.method === 'Page.navigate').length, 0, 'nothing with an effect was sent');
    const shared = gotoSession();
    await shared.cdp.attach(TAB);
    const outcome = await withinAction(ACTION_CAP_MS, async () => {
      readyingDeadline();                                          // what the attach spent from
      await wait(READY_MS + 500);
      return await rejection(NAVIGATION_HANDLERS.navigate_tab_url({tab_id: String(TAB), url: 'https://b.test/'}, shared.session));
    });
    assert.equal(outcome.message, DEADLINE_EXCEEDED, 'one readying budget for the attach and the probes');
    assert.equal(sent(shared.backend, p => p.method === 'Page.navigate').length, 0);
  });
});

// --- P2-5, P2-6, P2-7: what an effect names ---------------------------------------------------------------------------------

// A recording controller whose `slow(method, params)` calls never answer before their deadline; such a call is lost
// with the host's sentence, marked with its effect, as the controller marks it.
function recordingCdp(slow = () => false) {
  const calls = [];
  return {
    calls,
    async callTarget(target, method, params, options = {}) {
      const timeoutMs = options.deadline?.timeoutMs();
      calls.push({method, params, options});
      if (method === 'Page.createIsolatedWorld') return {executionContextId: 77};
      if (method === 'Runtime.evaluate' && params.expression?.includes('focusedFrameElementInRoot')) return {result: {type: 'object', subtype: 'null', value: null}};
      if (!slow(method, params)) {
        if (method === 'Runtime.evaluate' && params.expression?.includes('await pageFunction(')) {
          const args = JSON.parse(params.expression.match(/await pageFunction\((.*)\);\n/)[1]);
          return {result: {type: 'object', value: args.action === 'cut' ? {ok: true, data: {items: [{entries: [{mime_type: 'text/plain', text: 'x'}]}], cutToken: args.cutToken}} : {ok: true, data: {}}}};
        }
        return {};
      }
      await (options.deadline ?? new Deadline(20000)).race(never()).catch(() => {});
      const lost = new BrowserServiceError('timeout', HOST_SENTENCE(timeoutMs, method));
      if (options.effect != null) lost.sentEffect = options.effect;
      throw lost;
    },
    async call(tabId, method, params, options) { return await this.callTarget({tabId}, method, params, options); },
    async waitForPageLoadEvent(target, options) { await options.after; },
  };
}

test('a key press names the part of it that was sent: a modifier alone is never read as the shortcut', async t => {
  await onControlledClock(t, async () => {
    const press = slowKey => {
      const cdp = recordingCdp((method, params) => method === 'Input.dispatchKeyEvent' && params.key === slowKey.key && params.type === slowKey.type);
      const session = {cdp, platform: 'linux', clipboard: new Clipboard(), input: new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'})};
      return rejection(INPUT_HANDLERS.cua_keypress({tab_id: String(TAB), keys: ['Shift', 'Tab']}, session));
    };
    assert.match((await press({key: 'Shift', type: 'rawKeyDown'})).message,
      /\. Shift was sent to the page once and may have taken effect there; Tab was not sent, so Shift\+Tab was not pressed\.$/);
    assert.match((await press({key: 'Tab', type: 'rawKeyDown'})).message,
      /\. The key press Shift\+Tab was sent to the page once and may have taken effect there; it was not sent again\.$/);
  });
});

test('a double click names which of its clicks was sent', async t => {
  await onControlledClock(t, async () => {
    const click = (count, type) => {
      const cdp = recordingCdp((method, params) => method === 'Input.dispatchMouseEvent' && params.type === type && params.clickCount === count);
      const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
      return rejection(input.clickPoint({clickCount: 2, modifiers: 0, point: {x: 1, y: 2}, tabId: TAB}));
    };
    assert.match((await click(1, 'mousePressed')).message,
      /\. The first click of the double click was sent to the page once and may have taken effect there; the second was not sent\.$/);
    assert.match((await click(2, 'mouseReleased')).message, /\. The double click was sent to the page once and may have taken effect there; it was not sent again\.$/);
  });
});

test('a cut\'s commit, the evaluation that deletes, says it may have landed', async t => {
  await onControlledClock(t, async () => {
    const cdp = recordingCdp((method, params) => method === 'Runtime.evaluate' && /await pageFunction\(\{"cutToken"/.test(params.expression ?? ''));
    const clipboard = new Clipboard();
    clipboard.ensurePageClipboard = async () => {};
    const session = {cdp, clipboard, platform: 'linux', tabs: {get: async id => ({id, url: 'https://fixture.test/'})}};
    const error = await rejection(performClipboardShortcut({deadline: new Deadline(3000), commandType: 'cua_keypress', session, keys: ['ctrl', 'x'], tabId: String(TAB)}));
    assert.match(error.message, /\. The cut was sent to the page once and may have taken effect there; it was not sent again\.$/);
    const cutEvaluations = cdp.calls.filter(c => c.method === 'Runtime.evaluate' && c.options.effect != null);
    assert.equal(cutEvaluations.length, 2, 'the cut and its commit each carry an identity of their own');
    assert.notEqual(cutEvaluations[0].options.effect, cutEvaluations[1].options.effect);
  });
});

test('a fill that sets a date\'s value in the page says it may have landed; a missing field keeps today\'s wording', async t => {
  await onControlledClock(t, async () => {
    const {api, browser} = pageWorld();
    browser.tab(TAB, {elements: [el('input', {id: 'date', type: 'date', value: ''})]});
    const execute = api.executeCdp;
    api.executeCdp = async (request, options) => {
      const answering = (async () => {
        const expression = request.method === 'Runtime.evaluate' ? request.commandParams.expression : '';
        // the fill's own evaluation, not the engine's install (whose fake source fills too)
        if (expression.includes('injected.fill(element') && expression.includes('#date') && !expression.includes('PlaywrightInjected.InjectedScript')) await wait(60000);
        return await execute(request, options);
      })();
      return await (options?.deadline ? options.deadline.race(answering).catch(error => {
        throw error.message === DEADLINE_EXCEEDED ? new BrowserServiceError('timeout', HOST_SENTENCE(request.timeoutMs, request.method)) : error;
      }) : answering);
    };
    const cdp = new CdpController(api);
    const injected = new InjectedScripts(cdp, {source: FAKE_INJECTED_SOURCE});
    const clipboard = new Clipboard();
    clipboard.ensurePageClipboard = async () => {};
    const session = {cdp, injected, selectors: new SelectorEngine(cdp, injected), clipboard, platform: 'linux', tabs: {get: async id => ({id, url: 'https://fixture.test/'})}};
    const fill = selector => rejection(ACTION_HANDLERS.playwright_locator_fill({tab_id: String(TAB), selector, value: '2026-11-29'}, session));
    const set = await fill('#date');
    assert.match(set.message, /^Timed out after 3000ms waiting for selector #date: .*\. The fill was sent to the page once and may have taken effect there; it was not sent again\.$/);
    const missing = await fill('#absent');                       // answered at once, every attempt: nothing found
    assert.equal(missing.code, 'timeout');
    assert.doesNotMatch(missing.message, /sent to the page once/);
  });
});

// --- P2-8: a drag's release after the cap -------------------------------------------------------------------------------

test('a drag that reaches the cap releases the button outside it, on its own short budget, keeping the debugger and never attaching', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({delay: params => (params.commandParams?.type === 'mouseMoved' && params.commandParams.buttons === 1 ? 600000 : 0)});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
    await rejection(withinAction(4000, () => input.dragPath({modifiers: 0, path: [{x: 1, y: 1}, {x: 9, y: 9}], tabId: TAB})));
    await wait(1500);
    const [release] = sent(backend, p => p.commandParams?.type === 'mouseReleased');
    assert.ok(release, 'the button was released');
    assert.ok(release.timeoutMs > 0 && release.timeoutMs <= CLEANUP_MS, `on its own ${CLEANUP_MS} ms (${release.timeoutMs})`);
    assert.equal(release.preserveDebuggerOnTimeout, true);
    assert.equal(backend.requests.filter(r => r.method === 'attach').length, 1, 'never attached again');
  });
});

test('the drag\'s release never attaches a tab that was lost', async t => {
  await onControlledClock(t, async () => {
    let backend;
    // Chrome loses the tab as the held move fails (the person cancels the debugging bar, say).
    backend = hostBackend({fail: params => {
      if (params.commandParams?.type !== 'mouseMoved' || params.commandParams.buttons !== 1) return null;
      backend.emit('onCDPDetach', {tabId: TAB});
      return 'boom';
    }});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
    await rejection(input.dragPath({modifiers: 0, path: [{x: 1, y: 1}, {x: 9, y: 9}], tabId: TAB}));
    assert.equal(sent(backend, p => p.commandParams?.type === 'mouseReleased').length, 0);
    assert.equal(backend.requests.filter(r => r.method === 'attach').length, 1);
  });
});

// --- P2-9, P2-10: the screenshot's lock and its tidy-up -----------------------------------------------------------------

test('a screenshot waits for the screencast lock within its 20 s, and starts no screencast once they are spent', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({answer: params => (params.method === 'Runtime.evaluate' ? {result: {value: 1}}
      : params.method === 'Page.getLayoutMetrics' ? {cssVisualViewport: {pageX: 0, pageY: 0, clientWidth: 800, clientHeight: 600}} : {})});
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    let releaseLock;
    cdp.withScreencastLock(TAB, () => new Promise(resolve => { releaseLock = resolve; }));
    const started = Date.now();
    const error = await rejection(takeScreenshot(cdp, TAB, {}, 'css'));
    assert.equal(error.code, 'timeout');
    assert.ok(Date.now() - started < 20500, `${Date.now() - started} ms`);
    releaseLock();
    await wait(50);
    assert.equal(sent(backend, p => p.method === 'Page.startScreencast').length, 0);
  });
});

test('a screenshot whose 20 s end with its screencast running answers at once; the stop holds the lock until it settles, keeps the debugger, never attaches', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({
      delay: params => (params.method === 'Page.startScreencast' ? 600000 : params.method === 'Page.stopScreencast' ? 700 : 0),
      answer: params => (params.method === 'Runtime.evaluate' ? {result: {value: 1}}
        : params.method === 'Page.getLayoutMetrics' ? {cssVisualViewport: {pageX: 0, pageY: 0, clientWidth: 800, clientHeight: 600}} : {}),
    });
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const started = Date.now();
    await rejection(takeScreenshot(cdp, TAB, {}, 'css'));
    const answeredAt = Date.now();
    assert.ok(answeredAt - started < 20300, `answered at the end of its 20 s (${answeredAt - started} ms)`);
    let nextAt;
    await cdp.withScreencastLock(TAB, async () => { nextAt = Date.now(); });
    const [stop] = sent(backend, p => p.method === 'Page.stopScreencast');
    assert.ok(stop, 'the screencast was stopped');
    assert.ok(stop.timeoutMs > 0 && stop.timeoutMs <= CLEANUP_MS);
    assert.equal(stop.preserveDebuggerOnTimeout, true);
    assert.ok(nextAt - stop.at >= 690, `the lock passed on once the stop settled (${nextAt - stop.at} ms after it)`);
    assert.equal(backend.requests.filter(r => r.method === 'attach').length, 1);
  });
});

// --- #623's second review wave ---------------------------------------------------------------------------------------

// The fill's own evaluation (not the engine's install, whose fake source fills too) on a page of one date field.
const isDateFill = request => request.method === 'Runtime.evaluate' && request.commandParams.expression.includes('injected.fill(element')
  && request.commandParams.expression.includes('#date') && !request.commandParams.expression.includes('PlaywrightInjected.InjectedScript');
// `answer(n)` is the failure the n-th fill evaluation gets instead of its reply, after it ran in the page when `ran`.
function dateFillSession(answer, {ran = false} = {}) {
  const {api, browser} = pageWorld();
  browser.tab(TAB, {elements: [el('input', {id: 'date', type: 'date', value: ''})]});
  const execute = api.executeCdp;
  const fills = [];
  api.executeCdp = async (request, options) => {
    if (isDateFill(request)) {
      fills.push(request);
      const failure = answer(fills.length);
      if (failure != null) {
        if (ran) await execute(request, options);
        throw new Error(failure);
      }
    }
    return await execute(request, options);
  };
  const cdp = new CdpController(api);
  const injected = new InjectedScripts(cdp, {source: FAKE_INJECTED_SOURCE});
  const clipboard = new Clipboard();
  clipboard.ensurePageClipboard = async () => {};
  const session = {cdp, injected, selectors: new SelectorEngine(cdp, injected), clipboard, platform: 'linux', tabs: {get: async id => ({id, url: 'https://fixture.test/'})}};
  const run = () => ACTION_HANDLERS.playwright_locator_fill({tab_id: String(TAB), selector: '#date', value: '2026-11-29'}, session);
  return {fills, browser, run, fill: () => rejection(run())};
}

test('a fill whose evaluation loses its execution context is not sent again: it says it may have landed', async t => {
  await onControlledClock(t, async () => {
    const {fills, fill} = dateFillSession(n => (n === 1 ? 'Execution context was destroyed.' : null));
    const error = await fill();
    assert.equal(fills.length, 1, 'the fill was sent once');
    assert.equal(error.code, 'evaluate_interrupted');
    assert.equal(error.message, 'Execution context was destroyed. The fill was sent to the page once and may have taken effect there; it was not sent again.');
  });
});

test('a fill lost with its tab keeps the detach\'s code and wording, polling no more', async t => {
  await onControlledClock(t, async () => {
    const {fills, fill} = dateFillSession(() => 'Detached while handling command.');
    const started = Date.now();
    const error = await fill();
    assert.equal(fills.length, 1, 'the fill was sent once');
    assert.equal(error.code, 'tab_detached');
    assert.equal(error.message, 'Detached while handling command. The fill was sent to the page once and may have taken effect there; it was not sent again.');
    assert.ok(Date.now() - started < 1000, `answered at once (${Date.now() - started} ms)`);
  });
});

test('a marked evaluation: a context lost while the engine installs, or the guard\'s missing helper, is tried again; any context lost after its dispatch is not', async () => {
  const {api, browser} = pageWorld();
  browser.tab(TAB, {elements: [el('p', {id: 'hello', text: 'Hello'})]});
  const injected = new InjectedScripts(new CdpController(api), {source: FAKE_INJECTED_SOURCE});
  const marked = () => browser.calls.filter(c => c.method === 'Runtime.evaluate' && c.params.expression.includes('"marked"'));
  const evaluate = effect => injected.evaluate({tabId: TAB}, undefined, {expression: '"marked"', returnByValue: true}, {deadline: new Deadline(2000), effect});

  browser.fail('Runtime.evaluate', 'Execution context was destroyed.', 1);      // the first use's install
  assert.equal((await evaluate({})).result.value, 'marked');
  assert.equal(marked().length, 1, 'the install was retried, the evaluation sent once');

  browser.calls.length = 0;
  vm.runInContext(`delete window.${INJECTED_GLOBAL}`, browser.world(`MAIN-${TAB}`, WORLD_NAME).context);   // the guard refuses before the expression
  assert.equal((await evaluate({})).result.value, 'marked');
  assert.equal(marked().length, 2);

  // Chrome looks the context up again after the expression and its microtasks ran: "not found" proves nothing either.
  // A context or navigation lost: evaluate_interrupted, in Chrome's words (the extension's JSON-wrapped form unwrapped).
  for (const [lost, said] of [
    ['Execution context was destroyed.', 'Execution context was destroyed.'],
    ['Cannot find context with specified id', 'Cannot find context with specified id.'],
    ['Inspected target navigated or closed', 'Inspected target navigated or closed.'],
    ['{"code":-32000,"message":"Inspected target navigated or closed"}', 'Inspected target navigated or closed.'],
  ]) {
    await evaluate({});                                  // the world made again and the engine installed
    browser.calls.length = 0;
    browser.fail('Runtime.evaluate', lost, 1);
    const effect = {};
    const error = await rejection(evaluate(effect));
    assert.equal(marked().length, 1, `not sent again after "${lost}"`);
    assert.equal(error.code, 'evaluate_interrupted');
    assert.equal(error.sentEffect, effect);
    assert.equal(error.message, said);
  }

  // Any other failure after the dispatch: its own wording, marked, never tried again.
  await evaluate({});
  browser.calls.length = 0;
  browser.fail('Runtime.evaluate', 'Something no one has seen before', 1);
  const effect = {};
  const unknown = await rejection(evaluate(effect));
  assert.equal(marked().length, 1);
  assert.equal(unknown.message, 'Something no one has seen before');
  assert.equal(unknown.sentEffect, effect);

  // A refusal by the budget's last check, before the write: not sent, so not marked.
  browser.calls.length = 0;
  browser.fail('Runtime.evaluate', DEADLINE_EXCEEDED, 1);
  const refused = await rejection(evaluate({}));
  assert.equal(refused.sentEffect, undefined);
});

test('a fill whose reply is lost to a navigation after it ran is not sent again, nor one lost to an unknown error', async t => {
  await onControlledClock(t, async () => {
    for (const [failure, code, said] of [
      ['Inspected target navigated or closed', 'evaluate_interrupted', 'Inspected target navigated or closed.'],
      ['Something no one has seen before', undefined, 'Something no one has seen before.'],
    ]) {
      const {fills, fill} = dateFillSession(n => (n === 1 ? failure : null), {ran: true});
      const error = await fill();
      assert.equal(fills.length, 1, `the fill was sent once (${failure})`);
      assert.equal(error.code, code);
      assert.equal(error.message, `${said} The fill was sent to the page once and may have taken effect there; it was not sent again.`);
    }
  });
});

test('a fill whose evaluation was refused before anything ran is sent again once, and fills', async t => {
  await onControlledClock(t, async () => {
    for (const refusal of ['Debugger unattached', `Debugger is not attached to the tab with id: ${TAB}.`]) {
      const {fills, run} = dateFillSession(n => (n === 1 ? refusal : null));
      assert.deepEqual(await run(), {});
      assert.equal(fills.length, 2, `sent twice, the first refused (${refusal})`);
    }
  });
});

test('#620\'s frame readying before an effect\'s input is never the effect: it runs before the dispatch hook, and its failure is its own, swallowed', async t => {
  await onControlledClock(t, async () => {
    for (const frameFails of [{delay: 600000}, {fail: 'boom'}]) {
      const frameEnable = params => params.target?.sessionId === 'frame-1' && params.method === 'DOM.enable';
      const backend = hostBackend({
        delay: params => (frameEnable(params) ? frameFails.delay ?? 0 : 0),
        fail: params => (frameEnable(params) ? frameFails.fail ?? null : null),
      });
      const cdp = new CdpController(apiOn(backend), {unbufferedInput: true});
      await cdp.attach(TAB);
      backend.emit('onCDPEvent', {source: {tabId: TAB}, method: 'Target.attachedToTarget', params: {sessionId: 'frame-1', targetInfo: {targetId: 'F1', type: 'iframe'}}});
      let hooked;
      const effect = {};
      await cdp.callTarget({tabId: TAB}, 'Input.dispatchMouseEvent', {type: 'mousePressed', x: 1, y: 1, button: 'left', buttons: 1, clickCount: 1},
        {effect, beforeDispatch: () => { hooked = backend.requests.map(r => (r.params?.target?.sessionId ?? '') + r.params?.method); }});
      assert.ok(hooked.includes('frame-1DOM.enable'), 'the frame was readied before the dispatch hook ran');
      assert.equal(hooked.filter(m => m === 'Input.dispatchMouseEvent').length, 0, 'and before the press was sent');
      assert.equal(presses(backend).length, 1, 'the press was sent once');
    }
  });
});

test('a drag whose press the backend refused before writing it sends no release', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend();
    const request = backend.request.bind(backend);
    let refused = false;
    backend.request = (method, params, options) => (!refused && params?.commandParams?.type === 'mousePressed'
      ? (refused = true, Promise.reject(new BrowserServiceError('timeout', DEADLINE_EXCEEDED)))
      : request(method, params, options));
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
    const error = await rejection(input.dragPath({modifiers: 0, path: [{x: 1, y: 1}, {x: 9, y: 9}], tabId: TAB}));
    assert.equal(error.message, DEADLINE_EXCEEDED);
    assert.deepEqual(sent(backend, p => p.method === 'Input.dispatchMouseEvent').map(p => p.commandParams.type), ['mouseMoved']);
  });
});

test('a caller\'s budget past the timer\'s range does not fire the cap at once, nor spend a deadline early', async () => {
  const huge = 2147483647 + 22000;
  const result = await withinAction(huge, async () => {
    const cap = currentAction();
    let fired = false;
    const disarm = cap.whenSpent(() => { fired = true; });
    await wait(30);
    disarm();
    assert.equal(fired, false, 'the cap was not spent');
    assert.equal(cap.expired(), false);
    assert.ok(cap.timeoutMs() <= 2147483647, `a call's timeout stays in the timer's range (${cap.timeoutMs()})`);
    return 'done';
  });
  assert.equal(result, 'done');
});

test('the cap\'s own timer spends the cap: work still going once the action was answered sends nothing', async t => {
  const backend = hostBackend();
  const cdp = new CdpController(apiOn(backend));
  await cdp.attach(TAB);
  t.mock.timers.enable({apis: ['setTimeout']});          // the timer fires; the clock does not move
  try {
    let resume;
    const held = new Promise(resolve => { resume = resolve; });
    let after;
    const answered = rejection(withinAction(1000, async () => {
      await held;
      after = {expired: currentAction().expired(), remaining: currentAction().remaining()};
      await cdp.callTarget({tabId: TAB}, 'Input.dispatchMouseEvent', {type: 'mousePressed', x: 1, y: 1, button: 'left', buttons: 1, clickCount: 1});
    }));
    t.mock.timers.tick(1250);
    const error = await answered;
    assert.equal(error.message, DEADLINE_EXCEEDED);
    resume();
    for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(after, {expired: true, remaining: 0});
    assert.equal(presses(backend).length, 0, 'nothing was sent after the answer');
  } finally {
    t.mock.timers.reset();
  }
});

// A controller double for a drag: `outcome(type)` decides each Input event: 'ok', 'refused' (failed before its dispatch)
// or 'lost' (failed after it); `sent` lists the events dispatched, a cleanup's (attach: false) as 'cleanup ...'.
function dragCdp(outcome) {
  const dispatched = [];
  return {
    dispatched,
    async call(tabId, method, params, options) { return await this.callTarget({tabId}, method, params, options); },
    async callTarget(target, method, params, options = {}) {
      const result = options.attach === false ? 'ok' : outcome(params.type);
      if (result === 'refused') throw new BrowserServiceError('tab_detached', 'Debugger unattached');
      options.beforeDispatch?.();
      // Refused after the dispatch hook, before the write: by the budget's last check, or as unattached.
      if (result === 'deadline') throw new BrowserServiceError('timeout', DEADLINE_EXCEEDED);
      if (result === 'unattached') throw new BrowserServiceError('tab_detached', 'Debugger unattached');
      dispatched.push(options.attach === false ? `cleanup ${params.type}` : params.type);
      if (result === 'lost') {
        const lost = new BrowserServiceError('timeout', HOST_SENTENCE(1000, method));
        if (options.effect != null) lost.sentEffect = options.effect;
        throw lost;
      }
      return {};
    },
  };
}
const drag = async outcome => {
  const cdp = dragCdp(outcome);
  const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
  await input.dragPath({modifiers: 0, path: [{x: 1, y: 1}, {x: 9, y: 9}], tabId: TAB}).catch(() => {});
  return cdp.dispatched;
};

test('a drag releases the button once when a press may have landed and no release was sent; a sent release is never replayed', async () => {
  assert.deepEqual(await drag(type => (type === 'mousePressed' ? 'lost' : 'ok')), ['mouseMoved', 'mousePressed', 'cleanup mouseReleased']);
  assert.deepEqual(await drag(type => (type === 'mousePressed' ? 'refused' : 'ok')), ['mouseMoved']);
  assert.deepEqual(await drag(type => (type === 'mouseReleased' ? 'refused' : 'ok')), ['mouseMoved', 'mousePressed', 'mouseMoved', 'cleanup mouseReleased']);
  assert.deepEqual(await drag(type => (type === 'mouseReleased' ? 'lost' : 'ok')), ['mouseMoved', 'mousePressed', 'mouseMoved', 'mouseReleased']);
  assert.deepEqual(await drag(() => 'ok'), ['mouseMoved', 'mousePressed', 'mouseMoved', 'mouseReleased']);
  // The press's release is dropped only when the budget's last check proves no mouse-down was posted.
  assert.deepEqual(await drag(type => (type === 'mousePressed' ? 'deadline' : 'ok')), ['mouseMoved']);
  assert.deepEqual(await drag(type => (type === 'mousePressed' ? 'unattached' : 'ok')), ['mouseMoved', 'cleanup mouseReleased']);
  // A release refused before its write is not sent: the tidy-up releases.
  assert.deepEqual(await drag(type => (type === 'mouseReleased' ? 'deadline' : 'ok')), ['mouseMoved', 'mousePressed', 'mouseMoved', 'cleanup mouseReleased']);
  assert.deepEqual(await drag(type => (type === 'mouseReleased' ? 'unattached' : 'ok')), ['mouseMoved', 'mousePressed', 'mouseMoved', 'cleanup mouseReleased']);
});

test('a drag whose release the backend refused before writing it (its deadline spent) is released by the tidy-up', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend();
    const request = backend.request.bind(backend);
    let refused = false;
    // The backend's last check before the write: the cap ran out between the controller's dispatch hook and the write.
    backend.request = (method, params, options) => (!refused && params?.commandParams?.type === 'mouseReleased'
      ? (refused = true, Promise.reject(new BrowserServiceError('timeout', DEADLINE_EXCEEDED)))
      : request(method, params, options));
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const input = new CuaInput(cdp, new Cursor({async moveMouse() { return {}; }}), null, {platform: 'linux'});
    const error = await rejection(input.dragPath({modifiers: 0, path: [{x: 1, y: 1}, {x: 9, y: 9}], tabId: TAB}));
    assert.equal(error.message, DEADLINE_EXCEEDED);
    assert.deepEqual(sent(backend, p => p.method === 'Input.dispatchMouseEvent').map(p => p.commandParams.type),
      ['mouseMoved', 'mousePressed', 'mouseMoved', 'mouseReleased']);
    const [release] = sent(backend, p => p.commandParams?.type === 'mouseReleased');
    assert.ok(release.timeoutMs > 0 && release.timeoutMs <= CLEANUP_MS, `the tidy-up's own ${CLEANUP_MS} ms (${release.timeoutMs})`);
  });
});

test('a screenshot\'s frames stay out of the raw queue while its stop holds the lock, a frame of an unrecorded session included', async t => {
  await onControlledClock(t, async () => {
    const backend = hostBackend({
      delay: params => (params.method === 'Page.startScreencast' ? 600000 : params.method === 'Page.stopScreencast' ? 700 : 0),
      answer: params => (params.method === 'Runtime.evaluate' ? {result: {value: 1}}
        : params.method === 'Page.getLayoutMetrics' ? {cssVisualViewport: {pageX: 0, pageY: 0, clientWidth: 800, clientHeight: 600}} : {}),
    });
    const cdp = new CdpController(apiOn(backend));
    await cdp.attach(TAB);
    const started = Date.now();
    await rejection(takeScreenshot(cdp, TAB, {}, 'css'));
    assert.ok(Date.now() - started < 20300, `the answer was not delayed (${Date.now() - started} ms)`);
    // The screencast Chrome started late sends its first frame while the stop is on its way.
    backend.emit('onCDPEvent', {source: {tabId: TAB}, method: 'Page.screencastFrame', params: {sessionId: 41, data: ''}});
    await cdp.withScreencastLock(TAB, async () => {});
    const frames = (cdp.rawCdpEventsByTabId.get(TAB) ?? []).filter(event => event.method === 'Page.screencastFrame');
    assert.deepEqual(frames, []);
  });
});

test('a waiter that gave up on the screencast lock leaves no queue behind once the holder is done', async t => {
  await onControlledClock(t, async () => {
    const cdp = new CdpController(apiOn(hostBackend()));
    let releaseFirst;
    const first = cdp.withScreencastLock(TAB, () => new Promise(resolve => { releaseFirst = resolve; }));
    const error = await rejection(cdp.withScreencastLock(TAB, async () => {}, {deadline: new Deadline(50)}));
    assert.equal(error.message, DEADLINE_EXCEEDED);
    releaseFirst();
    await first;
    await wait(1);
    assert.equal(cdp.screencastQueuesByTabId.has(TAB), false);
  });
});
