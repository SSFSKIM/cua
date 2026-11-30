// The staged onboarding's judge (#117 M5, T3b): reads ./onboarding.mjs's record, stage by stage, against what M4's
// product does with the grants the stage's rows give. checks.mjs `onboarding` is its step check in sitting D.
//
// M4's behaviour, as the code has it:
// - An observation checks Accessibility before anything else (native/engine/Sources/Engine/Skyshot.swift getAppState:
//   requireAccessibility first) and captures under Screen Recording (Screenshot.swift capture: requireScreenRecording);
//   every observation captures, a text one too (src/services/engine/service.mjs, the header's Observation; M4's ruling
//   of 2026-10-22). So a bind needs both grants, and a missing Accessibility grant is the one named first.
// - The refusal is permissionsPending (-10014) with the grant's by-hand steps and the approved bundle's path
//   (Permissions.swift, word for word src/runtime/engine.mjs grantSteps), Screen Recording's saying that a relaunch is
//   pending; its meta.permission rides as _meta['cua/permission'] (service.mjs `call`). scripts/accept/onboarding.mjs
//   permissionGuidance is the check, recorded by the driver as `guidance`.
// - Screen Recording's refusal arms one relaunch, tied to the refusing engine's pid and made on the connection's next
//   observation (src/services/engine/client.mjs relaunchForPermissions: shutdown, launch, observe once on the fresh
//   engine): the recovery once granted. It is judged as accept-native item 14 judges it (scripts/accept/onboarding.mjs,
//   'service relaunch recovery'): the engine just before the retry is the one that refused, with only the test's
//   connection, no other engine process as the retry is sent, and the engine after it is another. No relaunch is NO
//   VERDICT, never FAIL: the engine refuses the relaunch's shutdown as busy while another client is connected
//   (Methods.swift), and the client then replays the attested Screen Recording refusal (client.mjs), so a client that
//   came and went inside the retry leaves the record a relaunch never attempted leaves. Accessibility's refusal arms
//   none; on a runner its row is honoured only at a launch (H0), so the driver relaunches by `cua engine stop` there.
// - doctor's engine row: fail while Accessibility or Screen Recording is not granted, Input Monitoring's absence a warn
//   naming "intervention detection off", its permissions the running engine's status (src/runtime/doctor-engine.mjs
//   GRANT_EFFECT, grantWords).
// - Every result attests the engine that answered (_meta['cua/nativeEngine'], service.mjs): the run's approved cua
//   build, classed as every hosted check classes it (../probe/lib.mjs classifyAttestation).
// - Rulings 1136 and 1141: a cell counts only when TextEdit took front and key before it and no system prompt was front
//   or key before or after it (the driver's `frontKey`, screenState's reading); else it is NO VERDICT. Each reading must
//   show it, not only say it: TextEdit front, the key window's owner read and TextEdit, and a clear screen. Ruling 1316's
//   exception: a cell the driver sent with the Accessibility prompt holding the key counts with TextEdit front and the
//   key not its own only when the judge finds the exception itself: the cell one the driver's CALLS mark as typing
//   nothing (./onboarding-calls.mjs, never a record's flag), the prompt's frame and TextEdit's frames recorded at the
//   check just before the cell was sent and clear of each other under the shared alert guard's rule (recomputed here),
//   the prompt untouched; around such a cell a reading may show the recorded prompt holding the key instead.
//
// Verdicts, in ruling 1149's order (checks.mjs `record`): a result answered on another engine anywhere (the vendor's on
// the cua side, state 1, or another build) is NO VERDICT naming it, before anything else; then FAIL for a behaviour other
// than the expected one, each answered cell judged on its own; then NO VERDICT for any other missing proof: no record, a
// malformed or ambiguous one, fewer than every stage, a result with no attestation, a stage not set (its rows not read
// back or not honoured, its relaunch not shown, its session lost), a cell not sent, held with no answer, or around which
// TextEdit was not front and key, an unread status or doctor. PASS needs positive evidence for every stage. It never
// throws on a record: what it cannot read is NO VERDICT. -> [status, reason].
import {TEXTEDIT_BUNDLE} from '../accept/lib.mjs';
import {ACCESSIBILITY_PROMPT_APP} from '../probe/approval-cycles.mjs';
import {captureCause} from './alert-guard.mjs';
import {CALLS} from './onboarding-calls.mjs';
import {classifyAttestation} from '../probe/lib.mjs';

const OK = 'ok';
const ALL = ['accessibility', 'screenRecording', 'inputMonitoring', 'postEvent'];
export const EXPECTED = Object.freeze({
  none: {relaunch: 'engine stop', removes: ALL, grants: {accessibility: false, screenRecording: false}, calls: {accessibility: 'accessibility', screenRecording: 'accessibility'}, doctorRow: ['fail']},
  accessibility: {relaunch: 'engine stop', adds: ['accessibility'], grants: {accessibility: true, screenRecording: false}, calls: {accessibility: 'screenRecording', screenRecording: 'screenRecording'}, doctorRow: ['fail']},
  screenRecording: {relaunch: 'product', adds: ['screenRecording'], grants: {accessibility: true, screenRecording: true}, calls: {accessibility: OK, screenRecording: OK}, doctorRow: ['pass', 'warn'], recoveryAfter: 'accessibility'},
  full: {relaunch: 'engine stop', adds: ['inputMonitoring', 'postEvent'], grants: {accessibility: true, screenRecording: true, inputMonitoring: true, canPostHid: true}, calls: {accessibility: OK, screenRecording: OK}, doctorRow: ['pass', 'warn']},
});
// The stages in the order the driver runs them (./onboarding.mjs STAGES; its test holds the two equal).
const ORDER = Object.keys(EXPECTED);
const CALL_IDS = ['accessibility', 'screenRecording'];
const NAMES = {accessibility: 'Accessibility', screenRecording: 'Screen Recording'};
const short = build => String(build).slice(0, 12);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// What keeps a stage's record from being read. -> the problem, or null.
function malformed(stage, want) {
  if (!isObject(stage.relaunch) || stage.relaunch.method !== want.relaunch) return 'relaunch';
  if (!isObject(stage.rows)) return 'rows';
  if (!Array.isArray(stage.calls)) return 'calls';
  if (typeof stage.problem === 'string') return null;   // a stage not set holds what it read before it stopped
  if (stage.calls.length !== CALL_IDS.length || stage.calls.some((c, i) => !isObject(c) || c.id !== CALL_IDS[i])) return 'calls';
  for (const call of stage.calls) {
    for (const [field, ok] of [['sent', typeof call.sent === 'boolean'], ['resultPresent', typeof call.resultPresent === 'boolean'], ['completion', typeof call.completion === 'string'],
      ['metadata', isObject(call.metadata)], ['statusAfter', isObject(call.statusAfter)], ['frontKey', isObject(call.frontKey) || (call.sent === false && call.frontKey === null)]])
      if (!ok) return `${call.id} call's ${field}`;
  }
  if (!isObject(stage.status) || !(stage.doctor === null || isObject(stage.doctor))) return 'status or doctor';
  return null;
}

// Whether the stage's rows were read back as its own: every row removed (none), or every row it adds granted.
function readBack(stage, want) {
  if (want.removes) return want.removes.every(key => stage.rows.removed?.removed?.includes(key)) && Array.isArray(stage.rows.removed?.remaining) && stage.rows.removed.remaining.length === 0;
  const granted = stage.rows.granted?.rows?.[0]?.granted;
  return Array.isArray(granted) && want.adds.every(key => granted.includes(key)) && Array.isArray(stage.rows.granted.missing) && stage.rows.granted.missing.length === 0;
}

// Ruling 1316's exception for a sent cell, found from the record's evidence, never from its verdict. -> null when it
// holds, else why not (a cell whose record carries no exception gets 'no exception was recorded').
const isFrame = b => isObject(b) && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(b[k])) && b.width > 0 && b.height > 0;
// A cell the driver's own CALLS mark as typing nothing (`calls`, CALLS unless a test passes its own). -> null, or why not.
export const exceptedCallProblem = (call, calls = CALLS) => (calls.find(c => c.id === call.id)?.types === false ? null : 'the cell may type');
function exceptionProblem(call) {
  const e = call.keyException;
  if (!isObject(e)) return 'no exception was recorded';
  if (e.ruling !== 1316 || e.allowed !== true || e.bundleId !== ACCESSIBILITY_PROMPT_APP || e.untouched !== true) return 'the record does not show the prompt, allowed and untouched';
  const typed = exceptedCallProblem(call);
  if (typed || call.types === true || e.types === true) return typed ?? 'the cell may type';
  if (e.at !== 'dispatch') return 'not checked at dispatch';
  if (!isFrame(e.bounds)) return 'the prompt\'s frame was not recorded';
  if (!Array.isArray(e.textEditFrames) || !e.textEditFrames.length || !e.textEditFrames.every(w => isObject(w) && isFrame(w.bounds))) return 'no TextEdit frame was recorded';
  const cause = captureCause({alerts: [{number: null, layer: 0, bounds: e.bounds}], windows: e.textEditFrames.map(w => ({scene: 'textedit', number: w.number ?? null, bounds: w.bounds}))}, {kind: 'window', scenes: ['textedit']});
  if (cause) return `${cause.category}: ${cause.detail}`;
  // The exception describes the dispatch sample's own key window (review round 2, finding 4): that sample shows the
  // prompt's bundle holding the key, not TextEdit's pid, and the same window, by its number and its frame where read.
  const at = call.frontKey?.before;
  if (holdsTextEditKey(at)) return 'TextEdit held the key at dispatch, against the exception recorded';
  if (!isObject(at) || at.keyOwnerBundleId !== e.bundleId || !sameWindow(e, at)) return 'the exception\'s window is not the key window at dispatch';
  // TextEdit's frames are the final guard's own (one snapshot).
  const guard = finalGuardProblem(call.finalGuard);
  if (guard) return guard;
  const guarded = call.finalGuard.windows.filter(w => isObject(w) && w.scene === 'textedit');
  if (guarded.length !== e.textEditFrames.length || guarded.some((w, i) => w.number !== (e.textEditFrames[i].number ?? null) || !sameFrame(w.bounds, e.textEditFrames[i].bounds)))
    return 'the final guard\'s TextEdit frames are not the exception\'s';
  return null;
}
const sameFrame = (a, b) => isObject(a) && isObject(b) && ['x', 'y', 'width', 'height'].every(k => a[k] === b[k]);
// Whether a reading's key window is the exception's recorded window: the same number where both were read, the same
// frame where the reading has one, and at least one of the two compared.
function sameWindow(e, r) {
  const numbered = Number.isSafeInteger(e.number) && Number.isSafeInteger(r.keyOwnerNumber), framed = isFrame(r.keyOwnerBounds);
  return (numbered || framed) && (!numbered || e.number === r.keyOwnerNumber) && (!framed || sameFrame(e.bounds, r.keyOwnerBounds));
}
// The final snapshot's guard reading as the driver recorded it (dispatchCheck), or why it cannot be read.
const finalGuardProblem = g => (isObject(g) && g.at === 'dispatch' && Array.isArray(g.alerts) && Array.isArray(g.windows) ? null : 'no final guard was recorded');
// Whether a reading shows TextEdit's key by the pid match the driver confirms it by: the key window's owner is TextEdit's
// pid (`appPid`, the reading's own unless given), both read.
const holdsTextEditKey = (r, appPid = r?.appPid) => isObject(r) && Number.isSafeInteger(r.keyOwnerPid) && Number.isSafeInteger(appPid) && r.keyOwnerPid === appPid;

// Why a reading around a cell does not show TextEdit front with the key its own (or, under ruling 1316's exception
// `exception`, the recorded prompt window's), or null when it does. TextEdit's key is shown by the pid match (the key
// window's owner is TextEdit's pid), as the driver confirms it; the window's bundle id, which the probe may not read, is
// then optional but never contradicting. TextEdit's pid unread in this reading alone is `dispatchPid`, the one the
// dispatch reading proved by the pid match (review round 3, finding 3). The prompt's key is shown by its bundle id, exactly, and by the
// recorded window: its number and its frame where read; another of the prompt's windows is not the one shown clear of
// TextEdit (finding 2). A state string never stands alone: it must agree with what was read.
function readingProblem(r, when, exception, dispatchPid = null) {
  const prompt = exception?.bundleId ?? null;
  if (!isObject(r) || (r.state !== 'clear' && r.state !== 'alert')) return `unread: front and key ${when} the cell were not read`;
  if (r.state === 'alert' && !(prompt && r.front === TEXTEDIT_BUNDLE && r.keyOwnerBundleId === prompt)) return `alert: ${r.front ?? 'a system prompt'} front or key ${when} the cell`;
  if (typeof r.front !== 'string' || !Number.isSafeInteger(r.keyOwnerPid)) return `unread: front and key ${when} the cell were not read`;
  if (holdsTextEditKey(r, Number.isSafeInteger(r.appPid) ? r.appPid : dispatchPid)) {
    if (r.keyOwnerBundleId !== null && r.keyOwnerBundleId !== TEXTEDIT_BUNDLE) return `contradictory: TextEdit's pid holds the key, but its window reads ${r.keyOwnerBundleId}'s ${when} the cell`;
    return r.front === TEXTEDIT_BUNDLE ? null : `not TextEdit's: ${r.front} front, TextEdit's key ${when} the cell`;
  }
  if (typeof r.keyOwnerBundleId !== 'string') return `unread: the key window's owner ${when} the cell was not read`;
  if (r.state === 'clear' && r.keyOwnerBundleId === ACCESSIBILITY_PROMPT_APP) return `contradictory: a clear screen with ${ACCESSIBILITY_PROMPT_APP} holding the key ${when} the cell`;
  if (r.keyOwnerBundleId === TEXTEDIT_BUNDLE) return `contradictory: the key window reads TextEdit's, but not TextEdit's pid ${when} the cell`;
  if (r.front !== TEXTEDIT_BUNDLE || r.keyOwnerBundleId !== prompt) return `not TextEdit's: ${r.front} front, ${r.keyOwnerBundleId} key ${when} the cell`;
  if (!sameWindow(exception, r)) return `not the exception's window: another ${prompt} window holds the key ${when} the cell`;
  return null;
}

// Why a cell has no proof of the product's answer, or null when it has: not sent, a wait, no result, no attestation, or
// the screen around it (rulings 1136 and 1141).
function cellUnproved(call, attestation) {
  if (!call.sent && call.alertGuard) return `${call.alertGuard.cause}: the alert guard refused the capture (${call.alertGuard.detail})`;
  if (!call.sent) return call.skipped === 'activation' ? `activation: TextEdit did not take front and key${call.keyException?.why ? ` (ruling 1316 not met: ${call.keyException.why})` : ''}` : `not sent (${call.skipped ?? 'no reason recorded'})`;
  if (call.waited || call.completion === 'timeout') return `no answer within its bound (${call.waitedBy ?? 'a wait'}): the product waited, and nothing answered it`;
  if (call.transportError || !call.resultPresent || call.completion === 'missing-result') return `no result (${call.errorText ?? 'transport'})`;
  if (attestation.status !== 'ok') return attestation.problem;
  const fk = call.frontKey;
  if (fk.activate?.front !== true) return 'activation: TextEdit did not take front and key';
  // At the final snapshot (the reading before the cell), TextEdit's key: the strict rule, with no exception recorded;
  // or ruling 1316's exception, held to its evidence. Either way the activation took the front.
  const exception = call.keyException === undefined ? null : exceptionProblem(call);
  if (exception) return `activation: TextEdit did not take front and key (ruling 1316: ${exception})`;
  // A capture cell (by the driver's CALLS) is held to the shared alert guard's capture rule on that same snapshot,
  // read again here from the guard the driver recorded.
  if (CALLS.find(c => c.id === call.id)?.capture) {
    const unreadGuard = finalGuardProblem(call.finalGuard);
    if (unreadGuard) return `capture guard: ${unreadGuard}`;
    // Its target must be read: a TextEdit window, every one with a comparable frame (review round 3, finding 1).
    const targets = call.finalGuard.windows.filter(w => isObject(w) && w.scene === 'textedit');
    if (!targets.length) return 'capture guard: no TextEdit target was read';
    const unframed = targets.find(w => !isFrame(w.bounds));
    if (unframed) return `capture guard: TextEdit window ${unframed.number ?? '?'} has no readable frame`;
    const cause = captureCause(call.finalGuard, {kind: 'window', scenes: ['textedit']});
    if (cause) return `${cause.category}: the final capture guard (${cause.detail})`;
  }
  // TextEdit's pid as the dispatch reading proved it: by the pid match there, not by a lookup alone.
  const dispatchPid = holdsTextEditKey(fk.before) ? fk.before.appPid : null;
  for (const [when, pid] of [['before', null], ['after', dispatchPid]]) {
    const why = readingProblem(fk[when], when, call.keyException ?? null, pid);
    if (why) return why;
  }
  return null;
}

// Every answer's attestation in the record, read before any stage's own evidence is (ruling 1149): wherever a call is
// identifiable and carries one, in a stage set or not, malformed or not. -> [why] for every answer on another engine.
function answeredElsewhere(stages, attest) {
  const found = [];
  stages.forEach((stage, i) => {
    if (!isObject(stage) || !Array.isArray(stage.calls)) return;
    const where = typeof stage.id === 'string' ? stage.id : `stage ${i + 1}`;
    for (const call of stage.calls) {
      if (!isObject(call) || !isObject(call.nativeEngine)) continue;
      const attestation = attest(call.nativeEngine);
      if (!['ok', 'missing'].includes(attestation.status)) found.push(`${where}: ${typeof call.id === 'string' ? call.id : 'a'} call: ${attestation.problem}`);
    }
  });
  return found;
}

// One stage. `prior`: the stage before and whether it was set. -> {fail: [why], missing: [why], summary}. Answers on
// another engine are answeredElsewhere's, before this.
function judgeStage(stage, {attest, prior}) {
  const want = EXPECTED[stage.id];
  const out = {fail: [], missing: [], summary: null};
  const shape = malformed(stage, want);
  if (shape) return {...out, missing: [`malformed: ${shape}`]};
  if (stage.problem) return {...out, missing: [`not set: ${stage.problem}`]};
  if (!readBack(stage, want)) return {...out, missing: ['not set: the rows\' read-back is not recorded']};
  const attestations = stage.calls.map(c => (c.sent && !c.waited && c.resultPresent ? attest(c.nativeEngine) : {status: 'ok'}));
  // Each cell's proof, judged apart: a cell without it is NO VERDICT for itself, its sibling still judged.
  const proven = stage.calls.map((c, i) => {
    if (!['ok', 'missing'].includes(attestations[i].status)) return false;
    const why = cellUnproved(c, attestations[i]);
    if (why) out.missing.push(`${c.id} call: ${why}`);
    return !why;
  });
  if (want.relaunch === 'engine stop' && !(stage.relaunch.stop?.ok === true && stage.relaunched === true)) { out.missing.push('not set: the relaunch is not shown'); return out; }
  const status = stage.status;
  if (want.recoveryAfter) {
    // The relaunch is owed to the engine that last refused Screen Recording on this connection (client.mjs).
    const last = prior?.set ? prior.stage.calls.filter(c => c.sent).at(-1) : null;
    const refusedBy = last && !last.waited && last.isError === true && last.metadata?.permission === 'screenRecording' ? last.statusAfter?.pid ?? null : null;
    const notSet = why => { out.missing.unshift(`not set: ${why}`); return out; };
    if (refusedBy === null || stage.relaunch.refusedBy !== refusedBy) return notSet(`the recovery follows a Screen Recording refusal in the ${want.recoveryAfter} stage, and none was observed`);
    const before = stage.relaunch.before ?? {};
    if (before.pid !== refusedBy) return notSet(`the engine before the retry (pid ${before.pid ?? 'unread'}) is not the one that refused Screen Recording (pid ${refusedBy})`);
    if (before.connections !== 1) return notSet(`${before.connections ?? 'unread'} connections at the engine before the retry, where only the test's may be`);
    const at = stage.relaunch.atDispatch?.pids;
    if (!Array.isArray(at) || at.length !== 1 || at[0] !== before.pid) return notSet(`the engine at the retry (pids ${Array.isArray(at) && at.length ? at.join(', ') : 'unread'}) is not the baseline's (pid ${before.pid})`);
    // A busy-refused relaunch and one never attempted answer alike (the header): no relaunch is unproven, never a FAIL.
    if (stage.relaunched === false) { out.missing.push(`the relaunch did not happen (pid ${before.pid} throughout); a relaunch the engine refused as busy and one never attempted answer alike (the client replays the Screen Recording refusal), so this is unproven`); return out; }
    if (stage.relaunched !== true) return notSet('the relaunch was not read');
  }
  if (!status.read || !status.running) { out.missing.push(`capabilities unread (${status.problem ?? 'no engine running'})`); return out; }
  const unset = Object.entries(want.grants).filter(([key, value]) => status[key] !== value);
  if (unset.length) { out.missing.push(...unset.map(([key]) => `not set: ${key} reads ${status[key]} with the stage's rows`)); return out; }
  stage.calls.forEach((call, i) => {
    if (!proven[i]) return;
    const outcome = want.calls[call.id], where = `${call.id} call`;
    if (outcome === OK) {
      if (call.isError) out.fail.push(`${where}: refused (${call.metadata?.permission ?? call.errorName ?? 'an error'}) with the grants present: ${call.errorText ?? ''}`.trim());
      else if (call.id === 'accessibility' ? call.bound !== true : !(call.screenshotBytes > 0)) out.fail.push(`${where}: answered without its ${call.id === 'accessibility' ? 'bind' : 'screenshot'}`);
    } else if (!call.isError) out.fail.push(`${where}: answered where ${NAMES[outcome]} is missing`);
    else if (call.metadata?.permission !== outcome) out.fail.push(`${where}: cua/permission ${call.metadata?.permission ?? 'absent'}, expected ${outcome} (${call.errorText ?? ''})`);
    else if (call.guidance !== true) out.fail.push(`${where}: the refusal lacks the ${NAMES[outcome]} grant's steps or the approved bundle's path`);
  });
  const doctor = stage.doctor;
  if (!doctor?.received) out.missing.push(`doctor unread (${doctor?.problem ?? 'not run'})`);
  else {
    const differs = ['accessibility', 'screenRecording', 'inputMonitoring'].filter(key => doctor.permissions?.[key] !== status[key]);
    if (differs.length) out.fail.push(`doctor's permissions differ from the engine's status: ${differs.join(', ')}`);
    if (!doctor.engineRow?.present || !want.doctorRow.includes(doctor.engineRow.status)) out.fail.push(`doctor's engine row is ${doctor.engineRow?.status ?? 'absent'}, expected ${want.doctorRow.join(' or ')}`);
    if (doctor.engineRow?.interventionOff !== (status.inputMonitoring !== true)) out.fail.push(`doctor's engine row ${doctor.engineRow?.interventionOff ? 'says' : 'does not say'} intervention detection off with Input Monitoring ${status.inputMonitoring}`);
  }
  const refused = [...new Set(Object.values(want.calls).filter(o => o !== OK))].map(o => `refused ${NAMES[o]} with its steps`);
  out.summary = refused.length ? refused.join(', ') : want.recoveryAfter ? `recovered through the product's relaunch (pid ${stage.relaunch.before.pid} → ${stage.calls[0].statusAfter?.pid})`
    : `answered, intervention ${status.inputMonitoring ? 'on' : 'off'}`;
  return out;
}

// `path` and `exit`: where the record should be and how the driver ended, for the reason when there is none. `engine`:
// the side the step measures (plan.mjs's `engine`, cua's), which the record's expected attestation must be.
export function judgeOnboarding(record, {path = 'onboarding.json', exit = null, engine = 'cua'} = {}) {
  if (!record) return ['NO VERDICT', `no onboarding record at ${path} (exit ${exit})`];
  if (!isObject(record) || record.kind !== 'hosted-onboarding' || !Array.isArray(record.stages)) return ['NO VERDICT', `${path} is not an onboarding record`];
  if (record.hosted !== true) return ['NO VERDICT', 'not a hosted run'];
  const left = ORDER.length - record.stages.length;
  const notRun = left > 0 || !record.complete ? `incomplete: ${left} stage(s) not run${record.problem ? ` (${record.problem})` : ''}` : null;
  const expected = record.expected;
  if (!isObject(expected)) return ['NO VERDICT', notRun ?? 'the record names no expected engine attestation'];
  if (expected.engine !== engine || !expected.build) return ['NO VERDICT', `the record's engine is ${expected.engine}, not the ${engine} side the step measures`];
  const attest = attested => classifyAttestation(attested, expected);
  let elsewhere;
  try { elsewhere = answeredElsewhere(record.stages, attest); } catch (error) { return ['NO VERDICT', `malformed record: ${error.message}`]; }
  if (elsewhere.length) return ['NO VERDICT', elsewhere.join('; ')];
  const bad = record.stages.findIndex(s => !isObject(s));
  if (bad >= 0) return ['NO VERDICT', `malformed: stage ${bad + 1} is not a stage`];
  const ids = record.stages.map(s => s.id);
  if (ids.some((id, i) => id !== ORDER[i])) return ['NO VERDICT', `ambiguous: its stages are ${ids.join(', ')}, not ${ORDER.join(', ')} in that order`];
  const fails = [], missing = [], summaries = [];
  try {
    let prior = null;
    for (const stage of record.stages) {
      const judged = judgeStage(stage, {attest, prior});
      fails.push(...judged.fail.map(why => `${stage.id}: ${why}`));
      missing.push(...judged.missing.map(why => `${stage.id}: ${why}`));
      if (judged.summary) summaries.push(`${stage.id}: ${judged.summary}`);
      prior = {stage, set: !judged.missing.some(why => why.startsWith('not set') || why.startsWith('malformed'))};
    }
  } catch (error) { return ['NO VERDICT', `malformed record: ${error.message}`]; }
  if (notRun) missing.push(notRun);
  if (fails.length) return ['FAIL', fails.join('; ')];
  if (missing.length || summaries.length !== ORDER.length) return ['NO VERDICT', missing.join('; ') || 'a stage holds no evidence'];
  return ['PASS', `${summaries.join('; ')}; every result attested cua ${short(expected.build)}`];
}
