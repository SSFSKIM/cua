// The device side of #663 and #664's hosted cells (ci-kit gates `focus-anchor` and `space-minimized`): the sequences
// that drive the run's own engine against the Electron fixture's key-log page (./fixtures/electron/keylog.js) and keep
// what ./focus-space-checks.mjs judges. The stages (./focus-anchor-hosted.mjs, ./space-minimized-hosted.mjs, through
// ./focus-space-stage.mjs) supply `io`; nothing here launches, builds or reads a secret. Each step that cannot run
// records its `problem` and the next step checks its own preconditions.
import {FOCUS_ANCHOR_PLAN, awayProof, currentSpace, hereProof, minimizedIn, paletteText, plainText, spaceIdsOf} from './focus-space-checks.mjs';

const bounded = (value, n = 300) => String(value?.message ?? value).slice(0, n);
const KEEP = ['inputRoute', 'startedAt', 'endedAt', 'receivedAt', 'entered', 'beforeInput', 'focusSettle', 'focusChanged', 'interruption', 'elementClick',
  'foregroundReason', 'keyWindowRestored', 'typeReadback', 'keyTargetCutOff'];
// An engine answer as the verdicts read it: ok (and its note, bounded) or the error's name, code and sentence, and the
// input meta's members above (value-free).
export async function answerOf(fn) {
  const keep = meta => (meta ? Object.fromEntries(KEEP.filter(k => meta[k] !== undefined).map(k => [k, meta[k]])) : null);
  try {
    const {result} = await fn();
    return {ok: true, meta: keep(result?.meta), ...(typeof result?.note === 'string' ? {note: result.note.slice(0, 400)} : {})};
  } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, ...(Number.isInteger(error?.code) ? {code: error.code} : {}), message: bounded(error, 600), meta: keep(error?.meta)};
  }
}

// The key log's lines from `from` on, once `settleMs` have let the page's last lines arrive.
const linesSince = async (io, from, settleMs = FOCUS_ANCHOR_PLAN.settleMs) => { await io.sleep(settleMs); return io.keylog().slice(from); };

// ---- #663: focus-anchor --------------------------------------------------------------------------------------------

// The #663 cells, the person's TextEdit in front and the fixture behind it (record: {fixture: {app, pid}, textEdit:
// {app, pid, bounds}}). io: {client, secondClient() -> a second connection's client, control(op, args) -> the page's answer, keylog() -> every line so far, watchFocus(pid,
// intervalMs, durationMs) -> {done: Promise<[changes]>}, activateFixture() -> the call's time, frontTextEdit(),
// textEditInFront(), probeLaunch(args), probeAwait(handle), textEditLength() -> number | null, now, sleep}.
export async function focusAnchorCheck({record, io, plan = FOCUS_ANCHOR_PLAN}) {
  const app = record.fixture.app, steps = {};
  const typeText = text => answerOf(() => io.client.execute('type_text', {app, text}));
  const press = key => answerOf(() => io.client.execute('press_key', {app, key}));
  const behind = async () => {
    if (io.textEditInFront()) return true;
    await io.frontTextEdit();
    return io.textEditInFront();
  };
  // Each attempt from a clean page and a quiet engine: the fields emptied, the palette closed, focus in Keys A.
  const fresh = async (args = {}) => {
    const answer = await io.control('reset', {focus: 'keysA', ...args});
    await io.sleep(plan.betweenMs);
    if (answer?.state?.active !== 'keysA') throw new Error(`the page did not put focus in Keys A (it is in ${answer?.state?.active ?? 'nothing'})`);
    return answer;
  };
  const run = async (name, fn) => {
    steps[name] = steps[name] ?? {};
    try {
      if (!await behind()) { steps[name].problem = 'TextEdit could not be brought in front of the fixture; nothing was sent'; return; }
      await fn(steps[name]);
    } catch (error) { steps[name].problem = `the ${name} step stopped: ${bounded(error)}`; }
  };

  // Warm: an observation enables the page's accessibility (the anchor's focus reads need it), then one keyed text.
  await run('warm', async step => {
    step.observe = await answerOf(() => io.client.execute('get_app_state', {app, includeScreenshot: false}));
    await fresh();
    step.type = await typeText('warm');
  });

  await run('palette', async step => {
    step.attempts = [];
    for (let i = 0; i < plan.paletteAttempts; i++) {
      await fresh();
      const from = io.keylog().length, text = paletteText(i);
      const k = await press('super+k');
      const t = await typeText(text);
      step.attempts.push({text, press: k, type: t, lines: await linesSince(io, from)});
    }
  });

  await run('autofocus', async step => {
    step.attempts = [];
    for (let i = 0; i < plan.autofocusAttempts; i++) {
      await fresh();
      const from = io.keylog().length, text = paletteText(20 + i);
      const k = await press('super+k');
      await io.sleep(plan.autofocusWaitMs);
      const t = await typeText(text);
      step.attempts.push({text, press: k, type: t, waitedMs: plan.autofocusWaitMs, lines: await linesSince(io, from)});
    }
  });

  await run('move', async step => {
    step.attempts = [];
    const text = plainText(plan.moveText);
    for (let i = 0; i < plan.moveAttempts; i++) {
      await fresh({moveAfter: plan.moveAfter});
      const from = io.keylog().length;
      const watcher = io.watchFocus(record.fixture.pid, plan.anchorSampleMs, 8_000);
      await watcher.ready;
      const t = await typeText(text);
      const lines = await linesSince(io, from);
      const watch = await watcher.done;
      step.attempts.push({text: `${text.length} characters`, type: t, lines, watch});
    }
  });

  await run('steady', async step => {
    const text = plainText(plan.moveText);
    await fresh();
    const from = io.keylog().length;
    step.text = text;
    step.type = await typeText(text);
    step.lines = await linesSince(io, from);
  });

  await run('submit', async step => {
    await fresh();
    const from = io.keylog().length;
    step.type = await typeText('submit anchor text');
    step.moved = await io.control('focus', {target: 'keysB'});
    await io.sleep(300);
    const mark = io.keylog().length;
    step.press = await press('Return');
    step.after = (await linesSince(io, mark)).filter(l => l.kind !== 'control' && l.kind !== 'control-received');
    step.lines = io.keylog().slice(from).length;
  });

  await run('submitControl', async step => {
    await fresh();
    step.type = await typeText('submit control text');
    await io.sleep(300);
    const mark = io.keylog().length;
    step.press = await press('Return');
    step.after = await linesSince(io, mark);
  });

  // Two connections: A types into Keys A; B (a second client on the same engine) observes the fixture and types into
  // Keys B; the page moves focus back to Keys A (or, the control, leaves it in Keys B) and A presses Return. Nothing
  // waits between the steps, so A's Return is inside the 5 s after its type_text.
  const twoConnections = async (step, back) => {
    const b = io.secondClient();
    await fresh();
    const from = io.keylog().length;
    step.typeA = await typeText(plan.twoConnectionText.a);
    step.observeB = await answerOf(() => b.execute('get_app_state', {app, includeScreenshot: false}));
    step.toB = await io.control('focus', {target: 'keysB'});
    step.typeB = await answerOf(() => b.execute('type_text', {app, text: plan.twoConnectionText.b}));
    step.focusBeforeReturn = back ? await io.control('focus', {target: 'keysA'}) : await io.control('state');
    await io.sleep(100);
    const mark = io.keylog().length;
    step.press = await press('Return');
    step.after = (await linesSince(io, mark)).filter(l => l.kind !== 'control' && l.kind !== 'control-received');
    step.lines = io.keylog().slice(from, mark);
  };
  await run('twoConnection', step => twoConnections(step, true));
  await run('twoConnectionControl', step => twoConnections(step, false));

  // An emoji text into the background fixture (Chromium drops it from a key event, so type_text pastes it), then a
  // Return within the 5 s: it lands in Keys A, where the pasted text went.
  await run('emojiReturn', async step => {
    await fresh();
    const from = io.keylog().length;
    step.text = plan.emojiText;
    step.type = await typeText(plan.emojiText);
    await io.sleep(300);
    step.typed = await io.control('state');
    const mark = io.keylog().length;
    step.press = await press('Return');
    step.after = (await linesSince(io, mark)).filter(l => l.kind !== 'control' && l.kind !== 'control-received');
    step.final = await io.control('state');
    step.lines = io.keylog().slice(from, mark);
  });

  // The owner typing in TextEdit while a long type_text goes to the fixture: the probe's first key at `at`, the request
  // sent just before it.
  await run('owner', async step => {
    const text = plainText(plan.longText);
    await fresh();
    const lengthBefore = await io.textEditLength();
    const from = io.keylog().length, at = io.now() + plan.probeLeadMs;
    const b = record.textEdit.bounds;
    const handle = io.probeLaunch(['keystroke', '--user-pid', String(record.textEdit.pid), '--user-bounds', `${b.x},${b.y},${b.width},${b.height}`, '--at', String(at), plan.probeText]);
    await io.sleep(Math.max(0, at - 60 - io.now()));
    step.text = text;
    step.type = await typeText(text);
    let probe;
    try { probe = io.probeAwait(handle); } catch (error) { probe = {exitStatus: null, error: bounded(error)}; }
    step.lines = await linesSince(io, from);
    const lengthAfter = await io.textEditLength();
    step.probe = {exitStatus: probe?.exitStatus ?? null, outcome: probe?.exitStatus === 0 ? 'typed' : probe?.refused ? 'refused' : probe?.error ? 'error' : 'unknown',
      ...(Number.isFinite(probe?.postedAt) ? {postedAt: probe.postedAt} : {}), ...(Number.isFinite(probe?.sentAt) ? {sentAt: probe.sentAt} : {}),
      ...(probe?.refused ? {refused: bounded(probe.refused)} : {}), ...(probe?.error ? {error: bounded(probe.error)} : {}),
      textEditGrew: Number.isInteger(lengthBefore) && Number.isInteger(lengthAfter) ? lengthAfter > lengthBefore : null};
  });

  // Last, since each attempt brings the fixture in front: the harness activates it while a long type_text runs.
  await run('activation', async step => {
    step.attempts = [];
    const text = plainText(plan.longText);
    for (let i = 0; i < plan.activationAttempts; i++) {
      if (!await behind()) throw new Error(`TextEdit could not be brought in front before activation attempt ${i + 1}`);
      await fresh();
      const from = io.keylog().length;
      const pending = typeText(text);
      await io.sleep(plan.activateAfterMs);
      const activatedAt = await io.activateFixture();
      const t = await pending;
      step.attempts.push({text: `${text.length} characters`, type: t, activatedAt, lines: await linesSince(io, from)});
    }
  });
  await io.frontTextEdit().catch(() => {});
  return {steps};
}

// ---- #664: space-minimized -----------------------------------------------------------------------------------------

const nodesOf = shot => (Array.isArray(shot?.nodes) ? shot.nodes : []);
const named = (shot, name) => nodesOf(shot).find(n => n.title === name || n.description === name) ?? null;
const nodeSummary = n => (n ? {role: n.role ?? null, subrole: n.subrole ?? null, value: n.value ?? null} : null);

// The #664 cells (record: {fixture: {app, pid}, appKit: {app, pid}}). io: {client, control, keylog, tool(args) ->
// ./window-tool.swift's JSON, appKitState() -> '0' | '1' | null, activateFixture(), until(test, ms) -> whether it held,
// now, sleep}.
export async function spaceMinimizedCheck({record, io}) {
  const {fixture, appKit} = record, steps = {};
  const observe = async target => (await io.client.execute('get_app_state', {app: target, includeScreenshot: false})).result;
  const click = (target, shot, node) => answerOf(() => io.client.execute('click', {app: target, element: node.token}, {lineage: shot.lineage}));
  const page = () => io.control('state');
  const info = (pid, window) => io.tool(['info', String(pid), ...(window ? [`--window=${window}`] : [])]);
  const tab = (shot, name) => { const node = named(shot, name); if (!node) throw new Error(`the observation shows no ${name}`); return node; };

  // On screen: the selected tab, the dead tab, an unselected tab and back.
  const tabs = steps.tabs = {};
  try {
    await io.control('reset', {tab: 'tabOne'});
    let shot = await observe(fixture.app);
    tabs.nodes = Object.fromEntries(['Tab One', 'Tab Two', 'Tab Dead'].map(name => [name, nodeSummary(named(shot, name))]));
    const pressTab = async (name, key) => {
      const before = await page();
      shot = await observe(fixture.app);
      const answer = await click(fixture.app, shot, tab(shot, name));
      await io.sleep(400);
      tabs[key] = {answer, before: before.state, after: (await page()).state};
    };
    await pressTab('Tab One', 'selected');
    await pressTab('Tab Dead', 'dead');
    await pressTab('Tab Two', 'unselected');
    await pressTab('Tab One', 'back');
  } catch (error) { tabs.problem = `the on-screen tab step stopped: ${bounded(error)}`; }

  // Minimized: the Electron fixture's Tab Two by a token taken on screen, refused; AppKit's checkbox, acted on.
  const m = steps.minimized = {};
  try {
    await io.control('reset', {tab: 'tabOne'});
    const shot = await observe(fixture.app), two = tab(shot, 'Tab Two');
    const e = m.electron = {before: (await page()).state};
    e.minimize = io.tool(['minimize', String(fixture.pid), 'true']);
    await io.until(() => minimizedIn(info(fixture.pid)), 8_000);
    e.infoBefore = info(fixture.pid);
    e.answer = await click(fixture.app, shot, two);
    await io.sleep(600);
    e.infoAfter = info(fixture.pid);
    e.unminimize = io.tool(['minimize', String(fixture.pid), 'false']);
    e.restored = await io.until(() => { const now = info(fixture.pid); return now.windows?.length > 0 && !minimizedIn(now); }, 8_000);
    await io.sleep(600);
    e.after = (await page()).state;
  } catch (error) { m.problem = `the minimized Electron step stopped: ${bounded(error)}`; }
  try {
    const shot = await observe(appKit.app);
    const check = nodesOf(shot).find(n => n.role === 'AXCheckBox' && (n.title === 'AppKit check' || n.description === 'AppKit check'));
    if (!check) throw new Error('the AppKit fixture\'s observation shows no checkbox');
    const k = m.appKit = {node: nodeSummary(check), stateBefore: io.appKitState()};
    k.minimize = io.tool(['minimize', String(appKit.pid), 'true']);
    await io.until(() => minimizedIn(info(appKit.pid)), 8_000);
    k.infoBefore = info(appKit.pid);
    k.answer = await click(appKit.app, shot, check);
    await io.sleep(600);
    k.stateAfter = io.appKitState();
    k.infoAfter = info(appKit.pid);
    k.unminimize = io.tool(['minimize', String(appKit.pid), 'false']);
  } catch (error) { (m.appKit ??= {}).problem = `the minimized AppKit step stopped: ${bounded(error)}`; }

  // Another Space, by #367's route: the fixture's window put fullscreen (its own Space), entered, then left by
  // Control-Left; Tab Two clicked by a token taken on screen, then a type_text; back by Control-Right, fullscreen left,
  // the page read; the control, Tab Two on screen.
  const s = steps.space = {};
  try {
    await io.control('reset', {tab: 'tabOne', focus: 'keysA'});
    const shot = await observe(fixture.app), two = tab(shot, 'Tab Two');
    const start = info(fixture.pid), number = start.windows?.[0]?.number;
    if (!Number.isInteger(number)) throw new Error('the fixture\'s window number could not be read');
    s.window = number;
    s.startSpace = currentSpace(start);
    s.fullscreen = io.tool(['fullscreen', String(fixture.pid), 'true', `--window=${number}`]);
    const isNew = now => spaceIdsOf(now).some(id => !spaceIdsOf(start).includes(id));
    s.created = await io.until(() => { const now = info(fixture.pid, number); return now.windows?.[0]?.fullScreen === true && isNew(now); }, 15_000);
    if (!s.created) throw new Error('the fixture\'s window did not go fullscreen on a Space of its own');
    s.activated = await io.activateFixture();
    s.entered = await io.until(() => { const now = info(fixture.pid, number); return currentSpace(now) !== s.startSpace && hereProof(now); }, 12_000);
    if (!s.entered) throw new Error('the fixture\'s Space was not entered');
    s.route = 'fullscreen';
    for (let i = 0; i < 4 && currentSpace(info(fixture.pid, number)) !== s.startSpace; i++) {
      (s.switches ??= []).push(io.tool(['switch-left']));
      await io.until(() => currentSpace(info(fixture.pid, number)) === s.startSpace, 6_000);
    }
    s.away = await io.until(() => awayProof(info(fixture.pid, number)), 8_000);
    if (!s.away) throw new Error('the fixture\'s window was not proven on another Space after switching back');
    const from = io.keylog().length;
    s.infoBeforeClick = info(fixture.pid, number);
    s.click = {before: (await page()).state, answer: await click(fixture.app, shot, two)};
    s.typing = {answer: await answerOf(() => io.client.execute('type_text', {app: fixture.app, text: 'away text'}))};
    s.observeAway = await answerOf(() => io.client.execute('get_app_state', {app: fixture.app, includeScreenshot: false}));
    await io.sleep(600);
    s.infoAfterTyping = info(fixture.pid, number);
    s.typing.lines = io.keylog().slice(from);
    // Back: the fixture's Space entered again, fullscreen left, the window here.
    for (let i = 0; i < 4 && !hereProof(info(fixture.pid, number)); i++) {
      (s.returns ??= []).push(io.tool(['switch-right']));
      await io.until(() => hereProof(info(fixture.pid, number)), 6_000);
    }
    s.exit = io.tool(['fullscreen', String(fixture.pid), 'false', `--window=${number}`]);
    s.back = await io.until(() => { const now = info(fixture.pid, number); return now.windows?.[0]?.fullScreen === false && hereProof(now) && currentSpace(now) === s.startSpace; }, 15_000);
    if (!s.back) throw new Error('the fixture\'s window did not come back to the first Space');
    await io.sleep(1_000);
    s.returned = (await page()).state;
    const fresh = await observe(fixture.app);
    s.control = {before: s.returned, info: info(fixture.pid, number), answer: await click(fixture.app, fresh, tab(fresh, 'Tab Two'))};
    await io.sleep(400);
    s.control.after = (await page()).state;
  } catch (error) { s.problem = `the another-Space step stopped: ${bounded(error)}`; }
  return {steps};
}
