// M2a's residue as cells (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, M2b.1b; the Decision Log's
// "M2b pre-flight" items 1 and 2, "M2a.5 hold", "menu activation held from the record" and "M2a vendor reading" item 6):
// the pure parts of the five cells ./live.mjs runs on the hold harness — route4, minimized-select, enablement, menu,
// hscroll — their verdicts, their rows, and the one adapter that writes a live command's result as the matrix's
// CellResult (./cell-result.mjs), so `native-matrix.mjs summary` reads these cells like any matrix cell. No I/O here.
//
// What leaves the device is what the device side returns: booleans, ranges and scroll-bar values of the run's own
// documents, routes, error names and bounded sentences, bundle ids of apps that activated. No document text but whether
// it holds what the cell put there.
import {cellResult} from './cell-result.mjs';
import {MENU_ITEMS} from './live-checks.mjs';

// ---- The cells, by their registry names ----------------------------------------------------------------------------

// Each residue cell's registry name is its live.mjs command.
export const RESIDUE_CELLS = Object.freeze(['route4', 'minimized-select', 'enablement', 'menu', 'hscroll']);
export const isResidueCell = command => RESIDUE_CELLS.includes(command);

// The selection the minimized-select cell writes, and the one it sets first so a write that did not land is told from one
// that did (two lines of the run's document, each once in it).
export const SELECT_BEFORE = 'Line 01';
export const SELECT_MINIMIZED = 'Line 10';

// ---- route4 ------------------------------------------------------------------------------------------------------

// The prepared home's engine.json: the owner's own settings as read (peerPolicy, routes; read only, never written),
// with `bundleId` given route 4. -> the JSON object.
export function preparedEngineSettings(owner, bundleId) {
  const settings = {};
  if (owner && typeof owner === 'object' && !Array.isArray(owner)) {
    if (owner.peerPolicy !== undefined) settings.peerPolicy = owner.peerPolicy;
    if (owner.routes && typeof owner.routes === 'object' && !Array.isArray(owner.routes)) settings.routes = {...owner.routes};
  }
  settings.routes = {...settings.routes, [bundleId]: 4};
  return settings;
}

// A range the probe read that is a caret: readable, with a zero length. An unreadable read is never one.
const isCaret = range => Number.isInteger(range?.location) && range.length === 0;

// Route 4's click (a synthesized click into the background scene app, the user window in front) judged by outcome: the
// click landed (the selection set before it, read by the probe, collapsed to a caret the probe reads: `landedRange`,
// never the observation's selected text, which a focus read that failed leaves empty too), it went by route 4, and afterwards the user's app is
// frontmost again (lsappinfo), the user's window is the top window (CGWindowList), and the engine read the user's key
// window back (keyWindowRestored). The activations the watcher saw are recorded, not judged (route 4 activates by
// design). -> {valid, invalid?, ok, outcome}.
export function route4Verdict(steps) {
  const s = steps ?? {};
  const invalid = !s.override?.read ? 'the engine did not read the prepared home\'s route-4 override'
    : s.userInFrontBefore !== true ? 'the user window was not in front before the click'
      : s.prepared !== true ? 'the selection the click should collapse could not be set'
        : !s.click ? 'the click was not sent' : null;
  const outcome = {
    landed: isCaret(s.landedRange), route: s.click?.route ?? null, clickOk: s.click?.ok ?? null, errorName: s.click?.errorName ?? null,
    frontRestored: s.after?.frontRestored ?? null, topWindowRestored: s.after?.topWindowRestored ?? null,
    keyWindowRestored: s.click?.keyWindowRestored ?? null, activations: (s.activations ?? []).map(a => `${a.kind} ${a.bundleId ?? 'unknown'}`),
    routeAdvice: 'not exercised: three route-3 guard failures in a row need an app that takes the front during the guard, which no scene does without contrivance (RouteAdviceTests cover it)',
  };
  const ok = !invalid && outcome.clickOk === true && outcome.landed === true && outcome.route === 4 && outcome.frontRestored === true
    && outcome.topWindowRestored === true && outcome.keyWindowRestored === true;
  return {valid: !invalid, ...(invalid ? {invalid} : {}), ok, outcome};
}

// ---- route4-idle (#655) -------------------------------------------------------------------------------------------

// Route 4's idle bound (ForegroundAssist.swift foregroundPressIdleMs): a press within it refuses the activation.
export const ROUTE4_IDLE_BOUND_MS = 1_000;
// What the person types into their TextEdit while the click comes, one keystroke probe per piece at its own time, so
// the typing goes on across the click; and what the engine's own type_text writes there before the control's clicks.
export const ROUTE4_IDLE_TYPED = Object.freeze(['ab', 'cd', 'ef', 'gh']);
export const ROUTE4_IDLE_CONTROL_TEXT = 'xy';

// The route4-idle cell (#655), from what ./residue-device.mjs route4IdleCheck returns. Refused: a route-4 click on the
// fixture sent while HID-level typing into the person's TextEdit goes on is refused by route 4's idle check (its
// sentence, nothing posted, the reading under the bound taken before any activation), no character reaches the fixture,
// every piece of the typing lands in TextEdit and TextEdit stays in front. Control: once the typing has been idle past
// the bound, the engine's own type_text into TextEdit and then two route-4 clicks on the fixture are not refused
// (route 4, posted, both readings at or past the bound), each click's own events posted (`startedAt`, after both its
// readings) within the bound of the engine's previous posting (`endedAt`), and each reading longer than that window: a
// reading reset by the engine's own pid-posted keys or click could be no longer than it. A run whose timing or typing
// did not happen as planned (the click not inside the typing, a probe that did not type, a control whose times are
// missing or not within the bound) has no verdict.
// -> {valid, invalid?, ok, failures, outcome}.
export function route4IdleVerdict(steps) {
  const s = steps ?? {};
  const probes = Array.isArray(s.probes) ? s.probes : [];
  const posted = probes.map(p => p?.postedAt).filter(Number.isFinite);
  const clickAt = s.refusal?.meta?.receivedAt;
  const clicks = Array.isArray(s.controlClicks) ? s.controlClicks : [];
  const windows = [windowMs(s.typeText, clicks[0]), windowMs(clicks[0], clicks[1])];
  const invalid = s.override !== true ? 'the engine did not read the prepared home\'s route-4 override for the fixture'
    : s.textEditInFront !== true ? 'the person\'s TextEdit was not in front before the typing'
      : !s.refusal ? 'the click during the typing was not sent'
        : probes.length !== ROUTE4_IDLE_TYPED.length || probes.some(p => p?.exitStatus !== 0) ? 'a keystroke probe did not type all of its piece'
          : !(Number.isFinite(clickAt) && posted.length === probes.length && Math.min(...posted) <= clickAt && clickAt <= Math.max(...posted))
            ? 'the click did not arrive while the typing went on'
            : !s.typeText?.ok ? 'the control\'s type_text into TextEdit did not succeed'
              // A click refused is the control's failure whatever its times; clicks that all went must show theirs.
              : clicks.length !== 2 || (clicks.every(c => c?.ok === true) && windows.some(w => !(Number.isFinite(w) && w >= 0 && w < ROUTE4_IDLE_BOUND_MS)))
                ? 'the control\'s clicks were not each posted within the bound of the engine\'s own previous posting, or a time was missing'
                : null;
  const idle = r => r?.meta?.foregroundIdle ?? null;
  const refusedByIdle = s.refusal?.ok === false && s.refusal.errorName === 'userIntervened' && /The user is still interacting with '.*' or another app: /.test(s.refusal.message ?? '')
    && s.refusal.meta?.inputRoute === 4 && s.refusal.meta?.startedAt == null && idle(s.refusal)?.beforeActivationMs < ROUTE4_IDLE_BOUND_MS
    && idle(s.refusal)?.beforePostMs === undefined && s.refusal.meta?.interruption?.phase === 'beforeAction';
  const clickPassed = (c, window) => c?.ok === true && c.meta?.inputRoute === 4 && Number.isFinite(c.meta?.startedAt) && Number.isFinite(window)
    && [idle(c)?.beforeActivationMs, idle(c)?.beforePostMs].every(reading => Number.isFinite(reading) && reading >= ROUTE4_IDLE_BOUND_MS && reading > window);
  const checks = {
    refusedByIdleCheck: refusedByIdle,
    fixtureUntouchedByTyping: s.fixtureUnchangedAfterTyping === true,
    typingLandedInTextEdit: s.textEditHoldsTyped === true,
    textEditStayedInFront: s.textEditInFrontAfterTyping === true,
    controlClicksNotRefused: clicks.length === 2 && clicks.every((c, i) => clickPassed(c, windows[i])),
    fixtureUntouchedByControl: s.fixtureUnchangedAfterControl === true,
    textEditFrontAfterControl: s.textEditInFrontAfterControl === true,
  };
  const failures = Object.entries(checks).filter(([, held]) => !held).map(([name]) => name);
  const outcome = {checks, refusalReading: idle(s.refusal), controlReadings: clicks.map(idle), clickIntoTypingMs: Number.isFinite(clickAt) && posted.length ? clickAt - Math.min(...posted) : null,
    controlWindowsMs: windows};
  return {valid: !invalid, ...(invalid ? {invalid} : {}), ok: !invalid && failures.length === 0, failures, outcome};
}
// Milliseconds from an answer's last posted event (`endedAt`) to the next click's own events (`startedAt`, which both of
// its idle readings precede), or null when either is missing.
const windowMs = (before, next) => (Number.isFinite(before?.meta?.endedAt) && Number.isFinite(next?.meta?.startedAt) ? next.meta.startedAt - before.meta.endedAt : null);

// ---- route4-auto (#654) -------------------------------------------------------------------------------------------

// The route4-auto cell's plan: the clicks that must land by the automatic route 4, the attempts at a key while the app
// is in front, the letter the keystroke probe types (keyed without a modifier on any layout the runner has), and the
// page's title, which its observation's web area carries.
export const ROUTE4_AUTO_LANDS = 3;
export const ROUTE4_AUTO_ATTEMPTS = 32;
// The plain-use lane: clicks paced as a person's, 1.5 to 3 s apart, no probe key anywhere near.
export const ROUTE4_AUTO_PLAIN = 12;
export const ROUTE4_AUTO_PLAIN_PACE_MS = Object.freeze([1_500, 2_400, 3_000, 1_800, 2_700, 2_000]);
export const ROUTE4_AUTO_LETTER = 'k';
export const ROUTE4_AUTO_PAGE_TITLE = 'cua route4-auto';
// The sentence a route-4 success carries when a press came while the app was in front (ForegroundAssist.swift
// pressedInFrontNotice), and the refusal at the posting boundary once the app was in front (stillPressing, activated).
export const PRESSED_IN_FRONT_NOTE = /A key or mouse button was pressed on this Mac while '.*' was in front for its click, so that input may have reached '/;
// The notice an error carries at its end (ForegroundAssist `pressedInFrontNotice`), its opening only: the cell keeps an
// error's first 600 characters, and an app's path can fill them.
export const PRESSED_IN_FRONT_NOTICE = /A key or mouse button was pressed on this Mac while '/;
export const PRESSED_IN_FLIGHT = /The user is still interacting with '.*' or another app: a key or mouse button was pressed while '.*' was in front for its foreground click, so no pointer event was posted, and that press may have reached '/;

// The page's centre as a coordinate click takes it: in the observation's screenshot pixels. The screenshot is the
// observed window's image ({width, height}, Screenshot.swift CapturedScreenshot), sized from the window's frame (points,
// `window.frame`), so a screen point maps by the image's size over the frame's; the page is the web area titled `title`,
// its frame in screen points. -> {x, y} (whole pixels inside the image), or null when any of these is missing.
export function pageTarget(shot, title = ROUTE4_AUTO_PAGE_TITLE) {
  const image = shot?.screenshot, win = shot?.window?.frame;
  const area = (Array.isArray(shot?.nodes) ? shot.nodes : []).find(n => n?.role === 'AXWebArea' && n.title === title);
  const f = area?.frame, finite = (...v) => v.every(Number.isFinite);
  if (!f || !win || !image || !finite(f.x, f.y, f.width, f.height, win.x, win.y, win.width, win.height, image.width, image.height)) return null;
  if (!(f.width > 0 && f.height > 0 && win.width > 0 && win.height > 0)) return null;
  const x = Math.floor((f.x + f.width / 2 - win.x) * image.width / win.width), y = Math.floor((f.y + f.height / 2 - win.y) * image.height / win.height);
  return x >= 0 && y >= 0 && x < image.width && y < image.height ? {x, y} : null;
}

// The keystroke probe's arguments (./probe-args.json's engine side): the named window by its owner's pid and bounds, the
// moment it starts and how long it then waits for that window to come in front, the one letter. -> [argument].
export const route4AutoProbeArgs = ({pid, bounds, at, awaitFrontMs, afterFrontMs = null, letter = ROUTE4_AUTO_LETTER}) => ['keystroke', '--user-pid', String(pid),
  '--user-bounds', [bounds.x, bounds.y, bounds.width, bounds.height].map(String).join(','), '--at', String(Math.round(at)), '--await-front', String(awaitFrontMs),
  ...(afterFrontMs === null ? [] : ['--after-front', String(afterFrontMs)]), letter];
// How long each attempt's probe waits once the page's window is in front before typing, cycled. The app's moment in
// front varies from run to run (hosted: the checks before the events took 100-300 ms in some runs and little in others,
// and the person's app comes back some 50 ms after them), so the delays are small and spread (run 47682163684: 120 ms
// and more always found the front lost; run 47688451913: 30 to 90 ms mostly did).
export const ROUTE4_AUTO_AFTER_FRONT_MS = Object.freeze([0, 10, 20, 5, 15, 25, 0, 12]);

// The page's events of one click or attempt (the loopback server's record, in arrival order, each {type, isTrusted,
// button?, key?, at}), counted: the trusted and untrusted clicks, the trusted key downs at or after `from` (the click's
// sending, on the page's clock, which is this Mac's) and before it, and whether every trusted key down was the
// probe's letter. Nothing of the page but these counts. -> {clicks, untrustedClicks, keys, keysBefore, untrustedKeys, keysAreLetter}.
export function pageEventsOf(events, {from = -Infinity, letter = ROUTE4_AUTO_LETTER} = {}) {
  const list = Array.isArray(events) ? events : [];
  const of = (type, trusted) => list.filter(e => e?.type === type && (e.isTrusted === true) === trusted);
  const keys = of('keydown', true);
  return {clicks: of('click', true).length, untrustedClicks: of('click', false).length, keys: keys.filter(e => !(e.at < from)).length,
    keyTimes: keys.filter(e => !(e.at < from)).map(e => (Number.isFinite(e.at) ? e.at : null)),
    keysBefore: keys.filter(e => e.at < from).length, untrustedKeys: of('keydown', false).length, keysAreLetter: keys.every(e => e.key === letter)};
}

// min, median and max of a list of times, the non-numbers dropped. -> {count, min, median, max} or null when none.
export function timeStats(values) {
  const v = (Array.isArray(values) ? values : []).filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return {count: v.length, min: v[0], median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2, max: v.at(-1)};
}

// How a click's answer reported a press while its app was in front: `note` (a success with foregroundPressedInFront and
// the sentence), `inFlight` (userIntervened at the posting boundary, the activation among its effects, the sentence
// saying the press may have reached the app), `notice` (any other error with foregroundPressedInFront and the notice at
// its end: the intervention guard's "The user changed …" when it attributed the key to the app in front, run
// 47642679498), or null (not reported).
export function pressReport(answer) {
  if (answer?.ok === true) return answer.meta?.foregroundPressedInFront === true && PRESSED_IN_FRONT_NOTE.test(answer.note ?? '') ? 'note' : null;
  if (answer?.ok !== false) return null;
  const interruption = answer.meta?.interruption;
  if (answer.errorName === 'userIntervened' && interruption?.phase === 'inFlight' && Array.isArray(interruption.effects)
    && interruption.effects.includes('foregroundActivation') && PRESSED_IN_FLIGHT.test(answer.message ?? '')) return 'inFlight';
  return answer.meta?.foregroundPressedInFront === true && PRESSED_IN_FRONT_NOTICE.test(answer.message ?? '') ? 'notice' : null;
}

// A check over the items measured: false when any item fails it (a failure is one whatever else happened), null with
// `why` when it was not measured in full, else true.
const judged = (items, holds, complete, why) => (items.some(item => !holds(item)) ? {held: false} : complete ? {held: true} : {held: null, why});

// The route4-auto cell (#654), from what ./residue-device.mjs route4AutoCheck returns. Lands: with no route entry for
// Chrome for Testing, a coordinate click into its background page's centre, TextEdit in front, answers ok by route 4
// for the automatic reason, the person's TextEdit frontmost again (the engine's reading and lsappinfo's), the page
// counting exactly one trusted click, and no press reported (nobody presses on the runner; the click's own button is
// never the person's): three times. Key in front: a keystroke probe waits for the page's window to come in front and
// types one letter at the HID tap. Every key the page got must be reported by the click's answer; a key both stamps put
// after the click's posting ended (the gap #654 detects) must be reported on the success (its note), and with none that
// check is not exercised (no verdict, never a pass); and no
// attempt's click reaches the page other than as its answer says (once when it answered ok, never when nothing was
// posted, never twice). Opted out: with routes {<Chrome for Testing>: 3} read by
// the relaunched engine, the same click is refused backgroundClickRefused with nothing posted and no foreground reason,
// the page gets no click and TextEdit stays in front. A phase stopped by a failed precondition (`problem`) leaves what it
// did not measure without a verdict. -> {result: 'PASS' | 'FAIL' | 'NO VERDICT', ok, failures, unjudged, checks, outcome}.
export function route4AutoVerdict(steps) {
  const s = steps ?? {};
  const lands = s.lands ?? {}, clicks = Array.isArray(lands.clicks) ? lands.clicks : [];
  const landsComplete = !lands.problem && clicks.length === ROUTE4_AUTO_LANDS;
  const landsWhy = lands.problem ?? `${clicks.length} of ${ROUTE4_AUTO_LANDS} clicks were sent`;
  const key = s.keyInFront ?? {}, attempts = Array.isArray(key.attempts) ? key.attempts : [];
  // Every trusted key the page received must be reported by the click's answer, whatever its timing (`keysOnPage`).
  // For the post-to-restore coverage (#654's gap) a key qualifies only when two independent stamps both put it strictly
  // after the end of the click's posting (`endedAt`): the probe's own (`sentAt`, read just before its key down went out)
  // and the page's (each trusted key down's `at`). Same-millisecond, disagreeing or missing stamps leave it unqualified
  // for that check, and a click that posted nothing never qualifies. A key that went to the person's TextEdit reached
  // the app it belonged to.
  const pageGotKey = a => a.events?.keys > 0;
  const keyOrder = a => {
    if (!pageGotKey(a)) return 'none';
    const ended = a.answer?.meta?.endedAt;
    if (!(a.answer?.ok === true && Number.isFinite(ended))) return 'unposted';
    const sent = a.probe?.sentAt, times = a.events?.keyTimes;
    if (!Number.isFinite(sent) || !Array.isArray(times) || !times.length || !times.every(Number.isFinite)) return 'unqualified';
    return sent > ended && times.every(t => t > ended) ? 'afterPost' : 'unqualified';
  };
  const keysOnPage = attempts.filter(pageGotKey);
  const afterPost = attempts.filter(a => keyOrder(a) === 'afterPost');
  const plain = s.plainUse ?? {}, plainClicks = Array.isArray(plain.clicks) ? plain.clicks : [];
  const plainComplete = !plain.problem && plainClicks.length === ROUTE4_AUTO_PLAIN;
  const plainWhy = plain.problem ?? `${plainClicks.length} of ${ROUTE4_AUTO_PLAIN} plain clicks were sent`;
  const keyComplete = !key.problem && attempts.length === ROUTE4_AUTO_ATTEMPTS;
  const keyWhy = key.problem ?? `${attempts.length} of ${ROUTE4_AUTO_ATTEMPTS} attempts were made`;
  const out = s.optOut ?? {};
  const optOutSent = Boolean(out.answer);
  const optOutComplete = optOutSent && !out.problem;
  const optOutWhy = out.problem ?? 'the opted-out click was not sent';
  const results = {
    landsAnswered: judged(clicks, c => c.answer?.ok === true, landsComplete, landsWhy),
    landsByAutoForeground: judged(clicks, c => c.answer?.meta?.inputRoute === 4 && c.answer.meta.foregroundReason === 'autoForeground' && c.answer.meta.foregroundRestored === true, landsComplete, landsWhy),
    landsOnceOnPage: judged(clicks, c => c.events?.clicks === 1 && c.events.untrustedClicks === 0, landsComplete, landsWhy),
    landsTextEditBack: judged(clicks, c => c.frontAfter === true, landsComplete, landsWhy),
    landsNoPressReported: judged(clicks, c => c.answer?.ok !== true || (c.answer.meta?.foregroundPressedInFront === false && !PRESSED_IN_FRONT_NOTE.test(c.answer.note ?? '')), landsComplete, landsWhy),
    // Plain use: every click paced as a person's lands exactly once by the automatic route 4, the person's app back, no
    // press reported; an idle refusal or a decline in front is a usefulness regression and fails it.
    plainUseLands: judged(plainClicks, c => c.answer?.ok === true && c.answer.meta?.inputRoute === 4 && c.answer.meta.foregroundReason === 'autoForeground'
      && c.answer.meta.foregroundRestored === true && c.answer.meta.foregroundPressedInFront === false && c.events?.clicks === 1
      && c.events.untrustedClicks === 0 && c.frontAfter === true, plainComplete, plainWhy),
    // Every trusted key on the page reported: on a success by its note, on a stop by its account or notice.
    keysOnPageReported: judged(keysOnPage, a => pressReport(a.answer) !== null, keyComplete, keyWhy),
    // The gap's coverage: a key qualified as after the posting's end, reported by the success's note; with none, not
    // exercised (no verdict, never a pass), so a detector that always answers false cannot pass.
    keyAfterPostReported: judged(afterPost, a => pressReport(a.answer) === 'note', keyComplete && afterPost.length > 0,
      keyComplete ? `not exercised: no attempt of ${attempts.length} put a key into the page after the click's posting ended` : keyWhy),
    keyAttemptClicksAsAnswered: judged(attempts, a => {
      const n = a.events?.clicks, posted = a.answer?.meta?.startedAt != null;
      return Number.isInteger(n) && n <= 1 && a.events.untrustedClicks === 0 && (a.answer?.ok === true ? n === 1 : posted || n === 0);
    }, keyComplete, keyWhy),
    optOutRefused: judged(optOutSent ? [out] : [], o => o.answer.ok === false && o.answer.errorName === 'backgroundClickRefused' && o.answer.meta?.startedAt == null
      && o.answer.meta?.foregroundReason == null, optOutComplete, optOutWhy),
    optOutNothingOnPage: judged(optOutSent ? [out] : [], o => o.events?.clicks === 0 && o.events.untrustedClicks === 0, optOutComplete, optOutWhy),
    optOutTextEditFront: judged(optOutSent ? [out] : [], o => o.frontAfter === true, optOutComplete, optOutWhy),
  };
  const checks = Object.fromEntries(Object.entries(results).map(([name, r]) => [name, r.held]));
  const failures = Object.keys(checks).filter(name => checks[name] === false);
  const unjudged = Object.fromEntries(Object.entries(results).filter(([, r]) => r.held === null).map(([name, r]) => [name, r.why]));
  const result = failures.length ? 'FAIL' : Object.keys(unjudged).length ? 'NO VERDICT' : 'PASS';
  const gap = item => item?.answer?.meta?.foregroundIdle?.gapMs;
  const outcome = {
    gapMs: {lands: clicks.map(gap), stats: timeStats(clicks.map(gap)), attempts: attempts.map(gap).filter(Number.isFinite)},
    keysOnPage: {all: keysOnPage.length, afterPost: afterPost.length, unposted: attempts.filter(a => keyOrder(a) === 'unposted').length,
      unqualified: attempts.filter(a => keyOrder(a) === 'unqualified').length},
    plainUse: {sent: plainClicks.length, landed: plainClicks.filter(c => c.answer?.ok === true && c.events?.clicks === 1).length,
      declined: plainClicks.filter(c => c.answer?.ok !== true).map(c => c.answer?.errorName ?? null), gapMs: plainClicks.map(gap)},
    attempts: attempts.map(a => ({probe: a.probe?.outcome ?? null, pageGotKey: a.events?.keys > 0, order: keyOrder(a), afterPost: keyOrder(a) === 'afterPost', keyBeforeClick: a.events?.keysBefore > 0, textEditGotKey: a.textEditGotKey ?? null,
      answer: a.answer?.ok === true ? 'ok' : a.answer?.errorName ?? null, phase: a.answer?.meta?.interruption?.phase ?? null,
      pressedInFront: a.answer?.meta?.foregroundPressedInFront ?? null, report: pressReport(a.answer), pageClicks: a.events?.clicks ?? null, gapMs: gap(a) ?? null,
      // When the probe's key went against the click's own events (both on this Mac's clock): negative, before them.
      keySentAfterPostMs: Number.isFinite(a.probe?.sentAt) && Number.isFinite(a.answer?.meta?.startedAt) ? a.probe.sentAt - a.answer.meta.startedAt : null})),
    optOut: optOutSent ? {errorName: out.answer.errorName ?? null, code: out.answer.code ?? null, startedAt: out.answer.meta?.startedAt ?? null,
      foregroundReason: out.answer.meta?.foregroundReason ?? null, route: out.routeRead ?? null} : null,
  };
  return {result, ok: result === 'PASS', valid: result !== 'NO VERDICT', failures, unjudged, checks, outcome};
}

// ---- minimized-select ------------------------------------------------------------------------------------------------

// The selection's range in the document (UTF-16 offsets, as AXSelectedTextRange counts them). -> {location, length} or null.
export function rangeOf(value, text) {
  if (typeof value !== 'string') return null;
  const at = value.indexOf(text);
  return at < 0 || value.indexOf(text, at + 1) >= 0 ? null : {location: at, length: text.length};
}
const sameRange = (a, b) => Boolean(a && b) && a.location === b.location && a.length === b.length;

// An engine error that says nothing about the case: the user intervened, or the engine timed out (a busy machine).
const INCONCLUSIVE_ERRORS = Object.freeze(['userIntervened', 'timeoutReached']);
// select_text's error as the write's outcome: the minimized-window refusal with nothing posted is the refusal the rule
// would be; any other error (an element or lineage no longer valid, a refusal after posting) is a failure. null when it
// answered ok. (An inconclusive error never reaches here: it makes the sample invalid.)
const selectFailure = select => (select.ok === true ? null
  : select.errorName === 'windowMinimized' ? (select.posted === false ? 'refused (windowMinimized)' : 'failed (windowMinimized, after posting)')
    : `failed (${select.errorName ?? 'an error'})`);

// select_text into a minimized window, told apart (the M2a.5 hold's item 2: it answered ok and the observation showed no
// selection): the write, read by `--probe text-view` (AXSelectedTextRange on the text area itself, past the focused
// element) while the window is still minimized; the engine's read, its observation's selected text then; and both again
// once the window is back. The decision (refuse select_text into a minimized window, or keep it) follows from which
// failed. -> {valid, invalid?, write, read, restored, decision}.
export function minimizedSelectVerdict(steps) {
  const s = steps ?? {};
  const unminimized = ['select', 'probeMinimized', 'engineMinimized'].find(name => s[name] && (s[name].minimizedBefore === false || s[name].minimizedAfter === false));
  const invalid = s.problem ? s.problem
    : unminimized ? `the window was not minimized around ${unminimized}`
      : !sameRange(s.prior?.range, s.expected?.before) ? 'the selection set before minimizing did not read back'
        : !s.select ? 'select_text was not sent'
          : s.select.ok !== true && INCONCLUSIVE_ERRORS.includes(s.select.errorName) ? `select_text ended ${s.select.errorName}: the sample says nothing about a minimized window`
            : !s.probeMinimized?.range ? 'the text view could not be read while minimized' : null;
  const expected = s.expected?.minimized ?? null;
  const failure = invalid ? null : selectFailure(s.select);
  const write = invalid ? null : failure ? failure
    : sameRange(s.probeMinimized.range, expected) ? 'landed' : sameRange(s.probeMinimized.range, s.expected?.before) ? 'did not land' : 'landed elsewhere';
  const read = invalid ? null : s.engineMinimized?.selectedText === SELECT_MINIMIZED ? 'saw it'
    : write === 'landed' ? 'missed it' : 'nothing to see';
  const restored = s.restored ? {probe: sameRange(s.restored.range, expected), engine: s.restored.selectedText === SELECT_MINIMIZED} : null;
  const decision = invalid ? null
    : write === 'landed' ? (read === 'saw it' ? 'keep select_text into a minimized window: the write lands and the observation shows it'
      : 'keep select_text into a minimized window: the write lands; the observation of a minimized window does not show the selection (a read gap, not a write failure)')
      : write.startsWith('refused') ? 'select_text is refused already; nothing to decide'
        : write.startsWith('failed') ? null
          : 'refuse select_text into a minimized window: it answers ok and the selection does not change';
  return {valid: !invalid, ...(invalid ? {invalid} : {}), write, read, restored, decision};
}

// ---- enablement ------------------------------------------------------------------------------------------------------

// The fixture's accessibility record (JSON lines {at, enabled, source}) parsed, unreadable lines dropped.
export const parseAccessibilityRecord = text => String(text ?? '').split('\n').flatMap(line => {
  try { const r = JSON.parse(line); return typeof r?.enabled === 'boolean' && Number.isFinite(r.at) ? [r] : []; } catch { return []; }
});
// The mode at `t` by the record: the last reading at or before it (null before the first).
export const modeAt = (record, t) => [...record].filter(r => r.at <= t).at(-1)?.enabled ?? null;

// Enablement released (M2a.4 item 3; the critique's A3), judged by Chromium's own mode as the Electron fixture records it
// (app.isAccessibilitySupportEnabled and its change event), never by the attribute's readback: off before the cell,
// on after a connection's observation, off again after that connection closed; twice, the second connection proving the
// release left the app re-enableable. Chrome for Testing is not judged (`chrome`). -> {valid, invalid?, cycles, released}.
export function enablementVerdict(steps) {
  const s = steps ?? {};
  const invalid = s.problem ? s.problem
    : s.initial !== false ? `Chromium's mode read ${s.initial === true ? 'on' : 'nothing'} before the cell: the engine would not own the attribute, so its release says nothing`
      : null;
  const cycles = (s.cycles ?? []).map(c => ({enabledByObservation: c.enabledAt != null, releasedAfterClose: c.releasedAt != null,
    releaseMs: c.releasedAt != null && c.closedAt != null ? c.releasedAt - c.closedAt : null, attributePrior: c.engine?.prior ?? null}));
  const released = !invalid && cycles.length === 2 && cycles.every(c => c.enabledByObservation && c.releasedAfterClose);
  return {valid: !invalid, ...(invalid ? {invalid} : {}), cycles, released};
}
export const CHROME_NOT_JUDGED = 'Chrome for Testing is not judged: its accessibility mode is readable only through chrome://accessibility, a WebUI page that needs a second tab or window in the scene\'s process, or CDP\'s Accessibility domain, whose enable itself turns renderer accessibility on; the enablement attribute\'s readback is AppKit\'s, not Chromium\'s mode (Surprises, M2a.5 enablement). The release path is the same engine code for both attributes; Electron\'s AXManualAccessibility is judged.';

// ---- menu ------------------------------------------------------------------------------------------------------------

// One cua menu item's label (./live-checks.mjs menuItemLabel) as a row: ground truth is the item acting (Select All
// selects the document, Bold bolds its first line), on either engine. An item whose lane lost the background condition
// is invalid; one the lane never reached likewise.
const LABEL_INVALID = ['invalid', 'unattempted'];
const menuRow = (id, engine, label, extra) => ({section: 'residue', id: `menu/textedit-behind-finder/${id}`, engine, sample: 1,
  ok: label === 'acts', ...(LABEL_INVALID.includes(label) ? {invalid: `the item is ${label}`} : {}), scene: 'textedit', user: 'finder', regime: 'background', method: 'click', outcome: {label, ...extra}});

// ---- hscroll ---------------------------------------------------------------------------------------------------------

// One lane's horizontal scroll by its read-back position: the scene's horizontal scroll bar's value before (both bars
// set mid-way by the probe, so a scroll either way shows) and after, read by `--probe text-view` for either engine alike.
// The lane is judged only from a usable start (hscrollStartProblem), and its motion is the lane's only when its scroll
// was carried out (cua's: answered ok, posted; the vendor's: its cell found the text area and its scroll returned).
// cua's own failure to scroll is its failure; the vendor's, an intervention or a timeout say nothing. `direction` is
// where the content went: `right` (the bar's value grew: what "right" asks for), `left` (the opposite sign), `none`. -> {valid, invalid?, sent, scrollError?, direction, moved, before, after}.
export const HSCROLL_START_BAND = Object.freeze([0.2, 0.8]);
const HSCROLL_EPSILON = 0.001;
const finite = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
// Why a lane's start, its reading before the scroll (residue-device.mjs hscrollRead with the start written), gives no
// evidence, or null; each lane refuses to send its scroll on one. A bar read mid-way; horizontally scrollable content,
// which the bar reading the written value does not show: hold 1 (2026-10-21) read TextEdit's page view laid out within
// its window take 0.5 on a disabled bar and move nothing, so the bar must not read disabled and the start's write,
// made after the far end, must have moved the content (the probe's `contentMoved`); and the text area's midpoint
// showing, so the element scroll's preparation (positionElement, the vendor's and cua's alike: Positioning.swift) has
// nothing to move before the wheel.
export function hscrollStartProblem(before) {
  const horizontal = finite(before?.horizontal), moved = before?.set?.horizontal?.contentMoved;
  const [low, high] = HSCROLL_START_BAND;
  return horizontal === null ? `the scene shows no horizontal scroll bar to read${before?.error ? ` (${before.error})` : ''}`
    : horizontal < low || horizontal > high ? `the horizontal bar did not start mid-way (read ${horizontal}): a scroll one way could not show`
      : before.horizontalEnabled === false ? 'no horizontally scrollable content: the horizontal scroll bar is disabled'
        : moved !== true ? `no horizontally scrollable content: the content did not move when the start was written${moved === false ? '' : ' (its position could not be read)'}`
          : before.midpointShows !== true ? 'the text area\'s midpoint did not show before the scroll: the element scroll\'s preparation would move the view before the wheel'
            : null;
}
// The vertical start at which the text area's midpoint shows, from a scan of the vertical bar (residue-device.mjs
// hscrollRead): the middle of the longest run of scanned values at which it showed, so the midpoint sits well inside
// the view rather than at its edge; null when it showed at none. The probe reads only whether the midpoint shows, not
// the frames, so the start is found by reading rather than computed. scan: [{vertical, midpointShows}], ascending.
export function hscrollVerticalStart(scan) {
  let best = null, run = null;
  for (const {vertical, midpointShows} of scan) {
    if (midpointShows !== true) { run = null; continue; }
    run = run ? {...run, last: vertical, length: run.length + 1} : {first: vertical, last: vertical, length: 1};
    if (!best || run.length > best.length) best = run;
  }
  return best ? Math.round((best.first + best.last) / 2 * 1000) / 1000 : null;
}
export function hscrollLane(lane, engine) {
  const before = finite(lane?.before?.horizontal), after = finite(lane?.after?.horizontal), scroll = lane?.scroll ?? null;
  const sent = engine === 'vendor' ? scroll?.found === true && scroll?.scrolled === true : scroll?.ok === true && scroll?.posted === true;
  const scrollError = sent ? null : !scroll ? 'not sent'
    : engine === 'vendor' ? (scroll.found === false ? 'the vendor found no text area' : scroll.scrollError ?? 'not scrolled') : scroll.errorName ?? 'nothing posted';
  const saysNothing = !sent && (engine === 'vendor' || !scroll || INCONCLUSIVE_ERRORS.includes(scroll.errorName));
  const invalid = lane?.problem ? lane.problem : hscrollStartProblem(lane?.before)
    ?? (saysNothing ? `the scroll was not carried out (${scrollError})`
      : sent && after === null ? `the horizontal bar was not read after the scroll (${lane?.after?.error ?? 'no value'})`
        : lane?.userInFront === false ? 'the user window left the front' : null);
  const direction = invalid || !sent ? null : after > before + HSCROLL_EPSILON ? 'right' : after < before - HSCROLL_EPSILON ? 'left' : 'none';
  return {valid: !invalid, ...(invalid ? {invalid} : {}), sent, ...(sent ? {} : {scrollError}), direction, moved: direction === 'right', before, after};
}
export const HSCROLL_DEFECT = 'the vendor\'s one-wheel horizontal scroll moves nothing, either way, from a mid-way start (its delta rides in the second wheel of a one-wheel event); declared as the vendor\'s defect, as Finder\'s capped item count is (M2a vendor reading item 6)';
// The verdict of item 6, by direction, on two valid lanes whose scrolls were carried out: the vendor's moving as cua's
// does is equivalent; moving nothing (where cua's moves) is its defect, declared; moving the other way is a sign
// difference, recorded and not declared.
export function hscrollVerdict(cua, vendor) {
  const c = hscrollLane(cua, 'cua'), v = hscrollLane(vendor, 'vendor');
  const verdict = !c.valid || !v.valid ? 'no verdict: a lane is not valid'
    : !c.sent ? `cua's scroll failed (${c.scrollError})`
      : c.direction === 'none' ? 'cua\'s horizontal scroll moves nothing'
        : v.direction === c.direction ? 'equivalent: the vendor\'s moves as cua\'s does'
          : v.direction === 'none' ? 'vendor defect: its one-wheel horizontal scroll moves nothing where cua\'s moves'
            : `opposite sign: the vendor's scroll moves ${v.direction} where cua's moves ${c.direction}`;
  return {cua: c, vendor: v, verdict, vendorDefect: verdict.startsWith('vendor defect'), oppositeSign: verdict.startsWith('opposite sign')};
}

// ---- Rows and the adapter --------------------------------------------------------------------------------------------

const row = (id, engine, judged, extra = {}) => ({section: 'residue', id, engine, sample: 1, ok: judged.valid === true && judged.ok === true,
  ...(judged.valid === false ? {invalid: judged.invalid} : {}), ...extra});

// A residue command's check as matrix rows (Row in ./cell-result.mjs). -> [Row].
export function residueRows(command, check) {
  if (!check) return [];
  if (command === 'route4') {
    const v = route4Verdict(check.steps);
    return [row('route4/textedit-behind-finder/click', 'cua', v, {scene: 'textedit', user: 'finder', regime: 'background', method: 'click',
      case: 'synthesized element click', inputRoute: v.outcome.route, outcome: v.outcome})];
  }
  if (command === 'minimized-select') {
    const v = minimizedSelectVerdict(check.steps);
    const base = {scene: 'textedit', method: 'select_text', case: 'minimized window', inputRoute: check.steps?.select?.route ?? null};
    return [
      row('minimized-select/textedit/write', 'cua', {valid: v.valid, invalid: v.invalid, ok: v.write === 'landed' || v.write === 'refused (windowMinimized)'}, {...base, outcome: {write: v.write}}),
      row('minimized-select/textedit/read', 'cua', {valid: v.valid && v.write === 'landed', invalid: v.invalid ?? 'the write did not land: nothing to read', ok: v.read === 'saw it'},
        {...base, outcome: {read: v.read, restored: v.restored}}),
    ];
  }
  if (command === 'enablement') {
    const v = enablementVerdict(check.steps);
    return (v.valid ? v.cycles : [{}, {}]).map((c, i) => row(`enablement/electron/release-${i + 1}`, 'cua',
      {valid: v.valid, invalid: v.invalid, ok: c.enabledByObservation === true && c.releasedAfterClose === true}, {scene: 'electron', outcome: c}));
  }
  if (command === 'menu') {
    const items = check.comparison?.items ?? {};
    return Object.keys(MENU_ITEMS).flatMap(id => [
      ...(items[id]?.cua ? [menuRow(id, 'cua', items[id].cua.label, {enabled: items[id].cua.enabled, effect: items[id].cua.effect, route: items[id].cua.route ?? null})] : []),
      ...(items[id]?.vendor ? [menuRow(id, 'vendor', items[id].vendor.label, {enabled: items[id].vendor.enabled, effect: items[id].vendor.effect})] : []),
    ]);
  }
  if (command === 'hscroll') {
    const v = hscrollVerdict(check.cua, check.vendor);
    const base = {scene: 'textedit', user: 'finder', regime: 'background', method: 'scroll', case: 'right, 1 page, wide page'};
    return [
      row('hscroll/textedit-wide-page/right', 'cua', {...v.cua, ok: v.cua.moved}, {...base, inputRoute: check.cua?.scroll?.route ?? null,
        outcome: {direction: v.cua.direction, before: v.cua.before, after: v.cua.after, ...(v.cua.sent ? {} : {scrollError: v.cua.scrollError})}}),
      row('hscroll/textedit-wide-page/right', 'vendor', {...v.vendor, ok: v.vendor.moved}, {...base, outcome: {direction: v.vendor.direction, before: v.vendor.before, after: v.vendor.after,
        ...(v.vendor.sent ? {} : {scrollError: v.vendor.scrollError}), verdict: v.verdict},
        ...(v.vendorDefect ? {declared: {kind: 'vendor-defect', cause: HSCROLL_DEFECT}} : {})}),
    ];
  }
  return [];
}

// The rows a residue cell cannot be judged without, by (id, engine): every lane and item it compares. (The minimized-
// select read row is not: it has something to read only when the write landed.)
const MANDATORY_ROWS = {
  route4: () => [['route4/textedit-behind-finder/click', 'cua']],
  'minimized-select': () => [['minimized-select/textedit/write', 'cua']],
  enablement: () => [1, 2].map(i => [`enablement/electron/release-${i}`, 'cua']),
  menu: () => Object.keys(MENU_ITEMS).flatMap(id => ['cua', 'vendor'].map(engine => [`menu/textedit-behind-finder/${id}`, engine])),
  hscroll: () => ['cua', 'vendor'].map(engine => ['hscroll/textedit-wide-page/right', engine]),
};
// The mandatory evidence a cell's rows lack: each mandatory row missing or invalid, as `<id> (<engine>): <why>`. A
// cell with any is incomplete (./cell-result.mjs: an incomplete cell never passes), its invalid rows kept. -> [string].
export function residueGaps(command, rows) {
  return (MANDATORY_ROWS[command]?.() ?? []).flatMap(([id, engine]) => {
    const found = rows.find(r => r.id === id && r.engine === engine);
    return !found ? [`${id} (${engine}): not measured`] : found.invalid ? [`${id} (${engine}): ${found.invalid}`] : [];
  });
}
export const gapProblem = gap => `no valid evidence: ${gap}`;

// The lanes a residue cell measured: cua's engine through its socket (no host), and the vendor's through the vendor
// host for the cells that compare. -> [{host, engine, build, version}].
export function residueLanes(command, live) {
  const lanes = [{host: null, engine: 'cua', build: live?.engine?.build ?? null, version: live?.engine?.engineVersion ?? null}];
  if (['menu', 'hscroll'].includes(command)) lanes.push({host: 'vendor', engine: 'vendor', build: live?.vendor?.release ?? null, version: null});
  return lanes;
}

// The one adapter: a live command's result (schema native-live-1, ./live.mjs) as a CellResult. The live result's own
// fields stay (check, putBack, recovery, frontApp, ... : every read path the runbook names), the CellResult's
// (schema, cell, lanes, verdict, rows; complete and problems kept) are laid over them.
export function asCellResult(command, live) {
  const rows = residueRows(command, live.check);
  const gaps = live.refused ? [] : residueGaps(command, rows).map(gapProblem);
  const problems = [...(live.problems ?? []), ...gaps.filter(gap => !(live.problems ?? []).includes(gap))];
  const shaped = cellResult({cell: command, device: live.device ?? null, started: live.started, finished: live.finished ?? new Date().toISOString(),
    lanes: residueLanes(command, live), complete: live.complete === true && gaps.length === 0, refused: Boolean(live.refused), problems,
    rows, ...(live.putBack !== undefined && live.putBack !== null ? {putBack: live.putBack} : {})});
  return {...live, ...shaped};
}

// The minimized-select cell's expected ranges in the run's document value. -> {before, minimized}.
export const minimizedSelectRanges = value => ({before: rangeOf(value, SELECT_BEFORE), minimized: rangeOf(value, SELECT_MINIMIZED)});
