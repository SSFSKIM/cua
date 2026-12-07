// The device side of #663 and #664's hosted cells (ci-kit gates `focus-anchor` and `space-minimized`): the sequences
// that drive the run's own engine against the Electron fixture's key-log page (./fixtures/electron/keylog.js) and keep
// what ./focus-space-checks.mjs judges. The stages (./focus-anchor-hosted.mjs, ./space-minimized-hosted.mjs, through
// ./focus-space-stage.mjs) supply `io`; nothing here launches, builds or reads a secret. Each step that cannot run
// records its `problem` and the next step checks its own preconditions.
import {FOCUS_ANCHOR_PLAN, awayProof, currentSpace, editorTextPoint, hereProof, minimizedIn, paletteText, shotPoint, spaceIdsOf} from './focus-space-checks.mjs';

const bounded = (value, n = 300) => String(value?.message ?? value).slice(0, n);
const KEEP = ['inputRoute', 'startedAt', 'endedAt', 'receivedAt', 'entered', 'beforeInput', 'focusSettle', 'interruption', 'elementClick',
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

// The #663 cells, the person's TextEdit in front and the fixture behind it (record: {fixture: {app, pid}}): the palette
// race and its two controls, then D1's click cells (a late move after a control's click, the two clicks that arm nothing,
// and the Bold click measured). io: {client, control(op, args) -> the page's answer, keylog() -> every line so far,
// frontTextEdit(), textEditInFront(), screenshots (the observations' outputDirectory), now, sleep}.
export async function focusAnchorCheck({record, io, plan = FOCUS_ANCHOR_PLAN}) {
  const app = record.fixture.app, steps = {};
  const typeText = text => answerOf(() => io.client.execute('type_text', {app, text}));
  const press = key => answerOf(() => io.client.execute('press_key', {app, key}));
  const behind = async () => {
    if (io.textEditInFront()) return true;
    await io.frontTextEdit();
    return io.textEditInFront();
  };
  // Each attempt from a clean page and a quiet engine: the fields emptied, the palette closed, focus in Keys A (or `focus`).
  const fresh = async (args = {}) => {
    const answer = await io.control('reset', {focus: 'keysA', ...args});
    await io.sleep(plan.betweenMs);
    const expected = args.focus ?? 'keysA';
    if (answer?.state?.active !== expected) throw new Error(`the page did not put focus in ${expected} (it is in ${answer?.state?.active ?? 'nothing'})`);
    return answer;
  };
  const run = async (name, fn) => {
    steps[name] = steps[name] ?? {};
    try {
      if (!await behind()) { steps[name].problem = 'TextEdit could not be brought in front of the fixture; nothing was sent'; return; }
      await fn(steps[name]);
    } catch (error) { steps[name].problem = `the ${name} step stopped: ${bounded(error)}`; }
  };

  // Warm: an observation enables the page's accessibility (the settle's focus reads need it), then one keyed text.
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

  // #663 D1, the click-armed settle: from a clean page focused in `focus`, an observation with its screenshot, the click
  // (`aim(shot, i)` -> {node} for an element click or {point} for a coordinate one), at once type_text. `delay(i)`: the
  // Reply's delay for the attempt.
  const observe = async () => (await io.client.execute('get_app_state', {app, includeScreenshot: true, outputDirectory: io.screenshots})).result;
  const clickThenType = async (step, {attempts, focus, aim, text, delay = () => undefined}) => {
    step.attempts = [];
    for (let i = 0; i < attempts; i++) {
      const delayMs = delay(i);
      await fresh({focus, ...(delayMs === undefined ? {} : {replyDelayMs: delayMs})});
      const shot = await observe(), target = aim(shot, i);
      const from = io.keylog().length;
      const click = await answerOf(() => io.client.execute('click', target.point ? {app, x: target.point.x, y: target.point.y} : {app, element: target.node.token}, {lineage: shot.lineage}));
      const clickAnsweredAt = io.now();  // the click's arm is recorded as it answers, a few ms before
      const type = await typeText(text(i));
      step.attempts.push({text: text(i), by: target.point ? 'point' : 'element', ...(delayMs === undefined ? {} : {delayMs}), click, clickAnsweredAt, type,
        lines: await linesSince(io, from)});
    }
  };
  const node = (shot, name) => { const found = named(shot, name); if (!found) throw new Error(`the observation shows no ${name}`); return found; };
  const at = (shot, name, point) => { if (!point) throw new Error(`no point of the screenshot falls on ${name}`); return {point}; };
  // Even attempts click the element, odd ones its label's point.
  const either = name => (shot, i) => (i % 2 ? at(shot, name, shotPoint(shot, node(shot, name).frame, 0.5)) : {node: node(shot, name)});

  // Pairs of attempts (an element click, a coordinate one) share a delay, the pairs cycling through the plan's.
  await run('clickReply', step => clickThenType(step, {attempts: plan.replyAttempts, focus: 'keysA', aim: either('Open reply'), text: i => paletteText(i),
    delay: i => plan.replyDelaysMs[Math.floor(i / 2) % plan.replyDelaysMs.length]}));
  await run('clickField', step => clickThenType(step, {attempts: plan.fieldAttempts, focus: 'keysA', aim: either('Keys B'), text: i => paletteText(10 + i)}));
  await run('clickEditor', step => clickThenType(step, {attempts: plan.editorAttempts, focus: 'editor', text: i => paletteText(14 + i),
    aim: shot => at(shot, 'the editor\'s text', editorTextPoint(shot, node(shot, 'Editor')))}));
  await run('clickBold', step => clickThenType(step, {attempts: plan.boldAttempts, focus: 'editor', aim: either('Bold'), text: i => paletteText(17 + i)}));
  // Measured, against main's: element clicks into Keys B back to back, the path that arms nothing and reads nothing.
  await run('fieldTiming', step => clickThenType(step, {attempts: plan.fieldTimingAttempts, focus: 'keysA', aim: shot => ({node: node(shot, 'Keys B')}),
    text: i => paletteText(i)}));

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
