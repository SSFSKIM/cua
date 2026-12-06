// The trusted sky wrapper with test doubles for the vendor service and the secret store. What the vendor module
// receives is what native input would get; what the wrapper returns or throws is what reaches model code (the trusted
// worker turns a rejection into its message). The live path through node_repl's trusted worker and the real store is
// scripts/probe-secrets.mjs (opt-in). The macOS shapes are tested with platform darwin, the Linux one with linux.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {symlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createSkyService, engineRecordTrusted, isCuaEngineService, skyServiceFromEnv} from '../src/services/sky.mjs';
import {FOREGROUND_NOT_RESTORED, FOREGROUND_PRESSED_IN_FRONT, PREPARATION_EFFECTS} from '../src/services/secret-input.mjs';
import {EFFECT_PHRASES, ENTERING_EFFECTS} from '../src/services/engine/interruption.mjs';
import {SecretStoreError} from '../src/secrets/store.mjs';

const VALUES = {'WORK_PASSWORD': 'sentinel-Value-1f9c', 'OTHER_LABEL': 'sentinel-Other-77ab'};
const REF = label => `{{secret:${label}}}`;
const paste = (text, extra = {}) => ({type: 'execute', method: 'paste', args: [{app: 'com.apple.TextEdit', text, format: 'text', ...extra}]});
const typeText = text => ({type: 'execute', method: 'type_text', args: [{app: 'com.apple.TextEdit', text}]});
const setValue = value => ({type: 'execute', method: 'set_value', args: [{app: 'com.apple.TextEdit', element_index: 4, value}]});

// A vendor double recording each request it is given, answering with `answer(request)` (which may throw). On Linux the
// wrapper asks its approvals first (test/services-sky-linux-policy.test.mjs): the double lists LINUX_WINDOWS for the
// policy's window lookup, which is not recorded, and the client accepts every approval.
// `cuaEngine` (the default here) stands for cua's engine as the selected backend, whose input metas the wrapper reads;
// false for the vendor's service.
function harness({answer = () => undefined, secretsUnavailable = null, read, platform = 'darwin', cuaEngine = true} = {}) {
  const received = [];
  const reads = [];
  const vendor = {handleRpc: async request => {
    if (platform === 'linux' && request.method === 'list_windows') return LINUX_WINDOWS;
    received.push(structuredClone(request));
    return answer(request);
  }};
  const nodeRepl = {requestMeta: {}, createElicitation: async () => ({action: 'accept', content: {}})};
  const secrets = {
    read: read ?? (async label => {
      reads.push(label);
      if (!Object.hasOwn(VALUES, label)) throw new SecretStoreError('not_found', {key: label});
      return VALUES[label];
    }),
  };
  const service = createSkyService({loadVendor: async () => vendor, secrets, secretsUnavailable, platform, nodeRepl, cuaEngine});
  return {service, received, reads};
}

const rejection = async promise => { try { await promise; } catch (error) { return error; } assert.fail('expected a rejection'); };
// Everything a failure exposes: what the trusted worker forwards (message) and anything a logger could print.
const exposed = error => [error?.message, error?.stack, JSON.stringify(error ?? null), String(error?.cause ?? '')].join('\n');
const assertValueFree = (error, ...values) => {
  for (const value of values.length ? values : Object.values(VALUES)) assert.ok(!exposed(error).includes(value), `exposed ${value}`);
};

test('ordinary text input and every other request are delegated unchanged and never read a secret', async () => {
  const {service, received, reads} = harness({answer: request => ({echo: request.method ?? request.type})});
  const requests = [
    {type: 'setup'},
    paste('hello'), typeText('plain text'), setValue('42'),
    paste('x{{secret:WORK_PASSWORD}}'), typeText('{{secret:WORK_PASSWORD}} '), setValue('{{ secret:WORK_PASSWORD }}'),
    {type: 'execute', method: 'list_apps', args: []},
    {type: 'execute', method: 'press_key', args: [{app: 'a', key: REF('WORK_PASSWORD')}]},
    {type: 'execute', method: 'select_text', args: [{app: 'a', element_index: 1, text: REF('WORK_PASSWORD')}]},
    {type: 'execute', method: 'type_text', args: 'not an array'},
    {type: 'execute', method: 'type_text', args: [{app: 'a', text: 7}]},
    {type: 'drag_start', handle_id: 'h', point: [1, 2]},
  ];
  for (const request of requests) {
    const result = await service.handleRpc(request);
    assert.deepEqual(received.at(-1), request);
    assert.deepEqual(result, {echo: request.method ?? request.type});
  }
  assert.deepEqual(reads, []);
});

test('an exact reference in each native text field is replaced by the stored value before the vendor sees it', async () => {
  const {service, received, reads} = harness();
  const cases = [
    [paste(REF('WORK_PASSWORD')), r => r.args[0].text],
    [typeText(REF('WORK_PASSWORD')), r => r.args[0].text],
    [setValue(REF('WORK_PASSWORD')), r => r.args[0].value],
  ];
  for (const [request, field] of cases) {
    const before = structuredClone(request);
    assert.equal(await service.handleRpc(request), undefined);
    const delivered = received.at(-1);
    assert.equal(field(delivered), VALUES['WORK_PASSWORD']);
    assert.deepEqual({...delivered, args: [{...delivered.args[0], text: undefined, value: undefined}]}, {...before, args: [{...before.args[0], text: undefined, value: undefined, concealed: true}]},
      'only the eligible field changes, and the copy is marked concealed');
    assert.deepEqual(request, before, "the caller's request is not modified");
  }
  assert.deepEqual(reads, ['WORK_PASSWORD', 'WORK_PASSWORD', 'WORK_PASSWORD']);
});

test('the concealed mark rides only on the copy a secret was substituted into: never on ordinary input, never on Linux', async () => {
  const {service, received} = harness();
  for (const request of [paste('hello'), typeText('plain'), setValue('42'), paste('x{{secret:WORK_PASSWORD}}')]) {
    await service.handleRpc(request);
    assert.equal(Object.hasOwn(received.at(-1).args[0], 'concealed'), false, JSON.stringify(request));
  }
  for (const request of [paste(REF('WORK_PASSWORD')), typeText(REF('WORK_PASSWORD')), setValue(REF('WORK_PASSWORD'))]) {
    await service.handleRpc(request);
    assert.equal(received.at(-1).args[0].concealed, true, request.method);
  }
  // sky_linux, the Linux engine until #171, is handed exactly the shape it pins (the Linux tests below).
});

// A failure of the native engine raised under one of these names, after substitution: what the wrapper says instead.
class EngineError extends Error {
  constructor(errorName, message, meta = null) { super(message); this.name = 'SkyComputerUseError'; this.errorName = errorName; this.code = -10005; this.meta = meta; }
}

// cua's engine's input meta on an error, with no record either way: startedAt null alone says nothing (#602).
const UNRECORDED = {inputRoute: null, startedAt: null, endedAt: null, receivedAt: 990, hidIdleMs: 31000};
// The engine's positive record that nothing of the input was posted (ruling 1260, `beforeInput`).
const NOTHING_POSTED = {...UNRECORDED, beforeInput: true};

test('an input error whose meta records that nothing was posted answers that nothing was entered, whatever its name; any other keeps "some or all of it may have been entered"', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const cases = [
    [setValue(REF('WORK_PASSWORD')), 'notImplemented'],
    [typeText(REF('WORK_PASSWORD')), 'keyboardLayoutUnavailable'],
    [typeText(REF('WORK_PASSWORD')), 'eventCreationFailed'],
    [typeText(REF('WORK_PASSWORD')), 'invalidArguments'],
    [typeText(REF('WORK_PASSWORD')), 'activationFailed'],
  ];
  for (const [request, name] of cases) {
    const {service} = harness({answer: () => { throw new EngineError(name, `refused ${value}`, NOTHING_POSTED); }});
    const error = await rejection(service.handleRpc(request));
    assert.equal(error.code, 'secret_input_failed', name);
    assert.match(error.message, /"WORK_PASSWORD"/, name);
    assert.match(error.message, /nothing was entered/, name);
    assert.doesNotMatch(error.message, /may have been( partly)? entered/, name);
    assertValueFree(error);
  }
  for (const meta of [{...UNRECORDED, startedAt: 1000, endedAt: 1042}, null]) {
    const {service} = harness({answer: () => { throw new EngineError('eventCreationFailed', `refused ${value}`, meta); }});
    const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.match(error.message, /some or all of it may have been entered/, meta ? 'posted' : 'no meta: not known');
    assertValueFree(error);
  }
});

// #602 (ruling 1260): metas with no positive record that nothing was posted, each of which answers "may have been
// entered", and the records the wrapper does take.
const UNRECORDED_METAS = [
  ['startedAt null alone (an older engine\'s reply)', UNRECORDED],
  ['the record not the literal true', {...UNRECORDED, beforeInput: 'true'}],
  ['the record 1', {...UNRECORDED, beforeInput: 1}],
  ['an unparsed meta, a string', JSON.stringify(NOTHING_POSTED)],
  ['an unparsed meta, an array', [NOTHING_POSTED]],
  ['the record beside an input effect (#212)', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: ['focus', 'input']}}],
  ['the record beside a value effect (#212)', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: ['value']}}],
  ['the record beside an unparsed account', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: 'input'}}],
  ['the record beside an account that is not an object', {...NOTHING_POSTED, interruption: 'inFlight'}],
  // Ruling 1268: an account counts only with a phase the engine sends and preparation-only effects it names.
  ['the record beside an unknown phase', {...NOTHING_POSTED, interruption: {phase: 'unknown', effects: []}}],
  ['the record beside an account with no phase', {...NOTHING_POSTED, interruption: {effects: []}}],
  ['the record beside an unknown effect', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: ['focus', 'somethingNew']}}],
  ['the record beside an effect that is not a string', {...NOTHING_POSTED, interruption: {phase: 'beforeAction', effects: [{effect: 'focus'}]}}],
  ['the record beside an account with no effects', {...NOTHING_POSTED, interruption: {phase: 'beforeAction'}}],
];
const RECORDED_METAS = [
  ['the record', NOTHING_POSTED],
  ['the record after a focus click posted', {...UNRECORDED, inputRoute: '1', startedAt: 1000, endedAt: 1042, beforeInput: true}],
  ['the record beside an account of preparation only (#212)', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: ['scroll', 'focusClick']}}],
  ['the record beside a refusal before the action, every preparation step', {...NOTHING_POSTED, interruption: {phase: 'beforeAction',
    effects: ['scroll', 'activation', 'activationClick', 'focus', 'focusClick', 'activationRelease']}}],
];

test('#602: only the engine\'s record that nothing was posted answers "nothing was entered"; startedAt null alone, an unparsed meta and an entering effect answer "may have been entered"', async () => {
  const value = VALUES['WORK_PASSWORD'];
  for (const request of [typeText(REF('WORK_PASSWORD')), setValue(REF('WORK_PASSWORD'))]) {
    for (const [label, meta] of [...UNRECORDED_METAS, ...RECORDED_METAS]) {
      const unentered = RECORDED_METAS.some(([, recorded]) => recorded === meta);
      const {service} = harness({answer: () => { throw new EngineError('eventCreationFailed', `refused ${value}`, meta); }});
      const error = await rejection(service.handleRpc(request));
      const name = `${request.method}: ${label}`;
      assert.equal(error.code, 'secret_input_failed', name);
      assert.match(error.message, unentered ? /nothing was entered/ : /some or all of it may have been entered/, name);
      assert.doesNotMatch(error.message, /screenshot|getAXState/i, name);
      assertValueFree(error);
    }
  }

});

test('a concealed set_value stopped under one of cua\'s set_value names repeats the name, value-free, and says whether anything was entered', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const names = ['valueNotSettable', 'invalidNumber', 'invalidDate', 'unsupportedValueType', 'cannotClickOffscreenElement',
    'backgroundClickRefused', 'elementNoLongerValid', 'elementAmbiguousBeforeRefetch', 'elementAmbiguousAfterRefetch'];
  for (const name of names) {
    const {service} = harness({answer: () => { throw new EngineError(name, `refused ${value}`, NOTHING_POSTED); }});
    const error = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', name);
    assert.match(error.message, new RegExp(`failed \\(${name}\\)`), `${name} is named`);
    assert.match(error.message, /nothing was entered/, name);
    assertValueFree(error);
  }
  // Without the engine's record that nothing was posted (a refused write; an older engine's refusal after its focus
  // click): named, and maybe entered.
  for (const name of ['actionFailed', 'invalidNumber', 'clickUnconfirmed']) {
    const {service} = harness({answer: () => { throw new EngineError(name, `refused ${value}`, {...UNRECORDED, inputRoute: '1', startedAt: 1000, endedAt: 1042}); }});
    const error = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
    assert.match(error.message, new RegExp(`failed \\(${name}\\)`), name);
    assert.match(error.message, /some or all of it may have been entered/, name);
    assertValueFree(error);
  }
});

test('#354: a concealed type_text that keyed and did not match repeats typeUnconfirmed, value-free, and says it may have been entered', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const unread = 'The text was typed, but the field does not match what was typed, so it is not confirmed and some or all of it may have gone in.';
  const {service} = harness({answer: () => { throw new EngineError('typeUnconfirmed', `${unread} ${value}`, {...UNRECORDED, inputRoute: "2'", startedAt: 1000, endedAt: 1042}); }});
  const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.equal(error.code, 'secret_input_failed');
  assert.match(error.message, /failed \(typeUnconfirmed\)/);
  assert.match(error.message, /some or all of it may have been entered/);
  assertValueFree(error);
});

test('#414: a concealed type_text whose password field stopped being one warns, in a fixed sentence, that the field may show the secret; no other reason does', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const warning = 'The password field may have stopped being one while the secret was typed, and may now show it: do not capture the screen or read the app\'s accessibility state; put it right with setValue.';
  const native = `The text was typed, but the password field turned into another kind of field (native-only-sentence) ${value}`;
  const posted = {...UNRECORDED, inputRoute: "2'", startedAt: 1000, endedAt: 1042};
  const record = reason => ({confirmed: false, reason, secure: true, concealed: true, snapshotMs: 1.5});
  const changed = 'Computer Use server error -10016: The user changed \'/Applications/Safari.app\'. Re-query the latest state with `get_app_state` before sending more actions.';
  const hideFirst = 'the user changed the app; ask the user to hide or clear the password field, before any setValue;';
  const cases = [
    {label: 'noLongerSecure', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('noLongerSecure')}, warned: true},
    {label: 'noLongerSecure, then the user changed the app', name: 'userIntervened', message: changed, meta: {...posted, typeReadback: record('noLongerSecure')}, warned: true},
    {label: 'noLongerSecure, nothing posted', name: 'userIntervened', message: changed, meta: {...NOTHING_POSTED, typeReadback: record('noLongerSecure')}, warned: false},
    // A regular batch the engine saw shown as text ends its poll at once, noLongerSecure before a moved focus (the
    // review of f217f062..45172367, 3; ruling 1ea561bc:851): the warning comes.
    {label: 'noLongerSecure, the focus also moved', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('noLongerSecure')}, warned: true},
    {label: 'lengthMismatch', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('lengthMismatch')}, warned: false},
    {label: 'lengthUnreadable', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('lengthUnreadable')}, warned: false},
    // The review of 4a005a8c..a1939d2f (P1-4): a password field the engine could not classify may show the secret too; a
    // plain field's fieldUnreadable (no `secure`, or not true) does not warn.
    {label: 'fieldUnreadable, a password field', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('fieldUnreadable')}, warned: true},
    {label: 'fieldUnreadable, a plain field', name: 'typeUnconfirmed', meta: {...posted, typeReadback: {...record('fieldUnreadable'), secure: false}}, warned: false},
    {label: 'fieldUnreadable, secure not the literal true', name: 'typeUnconfirmed', meta: {...posted, typeReadback: {...record('fieldUnreadable'), secure: 'true'}}, warned: false},
    // The review of a1939d2f..e8e2702e (4): a field classified a password field whose role read then failed warns too; one
    // never classified one does not.
    {label: 'roleUnreadable, a password field', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('roleUnreadable')}, warned: true},
    {label: 'roleUnreadable, a plain field', name: 'typeUnconfirmed', meta: {...posted, typeReadback: {...record('roleUnreadable'), secure: false}}, warned: false},
    {label: 'a reason that only contains it', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record('noLongerSecure ')}, warned: false},
    {label: 'a reason not a string', name: 'typeUnconfirmed', meta: {...posted, typeReadback: record(['noLongerSecure'])}, warned: false},
    {label: 'no record', name: 'typeUnconfirmed', meta: {...posted, typeReadback: null}, warned: false},
    {label: 'no meta', name: 'typeUnconfirmed', meta: null, warned: false},
  ];
  for (const {label, name, message = native, meta, warned} of cases) {
    const {service} = harness({answer: () => { throw new EngineError(name, message, meta); }});
    const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', label);
    assert.match(error.message, new RegExp(`failed \\(${name}\\)`), label);
    assert.equal(error.message.includes(warning), warned, label);
    if (name === 'userIntervened') {
      // The review of f35a42b8..cbce12e2 (P1): a field that may show the secret is never re-queried first; the one
      // instruction is to have the user hide or clear it. Nothing entered, the re-query instruction stays.
      assert.equal(error.message.includes('re-query its state (getAXState)'), meta.beforeInput === true, label);
      assert.equal(error.message.includes(hideFirst), warned, label);
    }
    assert.doesNotMatch(error.message, /native-only-sentence|turned into|Safari|noLongerSecure|lengthMismatch|lengthUnreadable/, `${label}: nothing of the native error or the reason`);
    assert.match(error.message, /The runtime's error is withheld because it can contain the secret \[secret_input_failed\]$/, label);
    assertValueFree(error);
  }
  // A set_value carries no read-back: the same meta warns of nothing there.
  const {service} = harness({answer: () => { throw new EngineError('actionFailed', native, {...posted, typeReadback: record('noLongerSecure')}); }});
  const set = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
  assert.equal(set.message.includes(warning), false);
});

test('ruling 1247 (d): no answer after a secret\'s first key may have posted advises observing the app, on any branch', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const posted = {...UNRECORDED, inputRoute: "2'", startedAt: 1000, endedAt: 1042};
  const record = (reason, extra = {}) => ({confirmed: false, reason, concealed: true, snapshotMs: 1.5, ...extra});
  const changed = 'Computer Use server error -10016: The user changed \'/Applications/Finder.app\'. Re-query the latest state with `get_app_state` before sending more actions.';
  const still = 'Computer Use server error -10016: The user is still interacting with \'/Applications/Finder.app\'. Wait 5 seconds and retry.';
  const readback = ['notTextField', 'noFocusedElement', 'fieldChanged', 'valueMismatch', 'concealedMismatch', 'unchanged', 'possiblyTruncated',
    'roleUnreadable', 'fieldUnreadable', 'valueUnreadable', 'rangeUnreadable', 'becameSecure', 'secure', 'lengthMismatch', 'caretMismatch',
    'lengthUnreadable', 'selectionUnreadable', 'noLongerSecure'];
  const engine = (name, meta, message = `${name} ${value} take a screenshot or call getAXState()`) => () => { const e = new EngineError(name, message, meta); if (name === 'userIntervened') e.code = -10016; throw e; };
  const branches = [
    ...readback.map(reason => [`typeUnconfirmed ${reason}`, engine('typeUnconfirmed', {...posted, typeReadback: record(reason)})]),
    ['typeUnconfirmed, a password field unclassified', engine('typeUnconfirmed', {...posted, typeReadback: record('fieldUnreadable', {secure: true})})],
    ['userIntervened changed, posted', engine('userIntervened', posted, changed)],
    ['userIntervened changed, posted, a password field', engine('userIntervened', {...posted, typeReadback: record('noLongerSecure', {secure: true})}, changed)],
    ['userIntervened changed, the account: stopped after input', engine('userIntervened', {...posted, interruption: {phase: 'inFlight', effects: ['focus', 'input']}}, changed)],
    ['userIntervened changed, the account: stopped part-way, a password field', engine('userIntervened',
      {...posted, typeReadback: record('noLongerSecure', {secure: true}), interruption: {phase: 'inFlight', effects: []}}, changed)],
    // #212's guard stopping keyText before its first key, without the engine's record (an older engine): the keyed route
    // with nothing posted, and route 3 after its activation click; with the record but from the vendor's backend.
    ['userIntervened changed, #212 stop before the first key, no record', engine('userIntervened',
      {...UNRECORDED, inputRoute: "2'", interruption: {phase: 'inFlight', effects: []}}, changed)],
    ['userIntervened changed, #212 stop after an activation click, no record', engine('userIntervened',
      {...UNRECORDED, inputRoute: '3', interruption: {phase: 'inFlight', effects: ['activation', 'activationClick']}}, changed)],
    ['the vendor backend: userIntervened changed, #212 stop before the first key, the record', engine('userIntervened',
      {...NOTHING_POSTED, inputRoute: "2'", interruption: {phase: 'inFlight', effects: []}}, changed), {cuaEngine: false}],
    ['userIntervened changed, the vendor', engine('userIntervened', null, changed)],
    ['userIntervened still interacting', engine('userIntervened', posted, still)],
    ['userIntervened, another sentence', engine('userIntervened', posted)],
    // #602: no positive record that nothing was posted, so entry is possible on every one of them.
    ...UNRECORDED_METAS.flatMap(([label, meta]) => [
      [`userIntervened changed, ${label}`, engine('userIntervened', meta, changed)],
      [`eventCreationFailed, ${label}`, engine('eventCreationFailed', meta)],
    ]),
    ['userIntervened changed, unrecorded, a password field', engine('userIntervened', {...UNRECORDED, typeReadback: record('noLongerSecure', {secure: true})}, changed)],
    // Ruling 1268: still interacting and concealedInputUnavailable rest on the record too; and the vendor's record is none.
    ...UNRECORDED_METAS.flatMap(([label, meta]) => [
      [`userIntervened still interacting, ${label}`, engine('userIntervened', meta, still)],
      [`concealedInputUnavailable, ${label}`, engine('concealedInputUnavailable', meta)],
    ]),
    ['userIntervened still interacting, the vendor', engine('userIntervened', null, still)],
    ['concealedInputUnavailable, no meta', engine('concealedInputUnavailable', null)],
    ...RECORDED_METAS.flatMap(([label, meta]) => [
      [`the vendor backend: userIntervened changed, ${label}`, engine('userIntervened', meta, changed), {cuaEngine: false}],
      [`the vendor backend: userIntervened still interacting, ${label}`, engine('userIntervened', meta, still), {cuaEngine: false}],
      [`the vendor backend: eventCreationFailed, ${label}`, engine('eventCreationFailed', meta), {cuaEngine: false}],
      [`the vendor backend: concealedInputUnavailable, ${label}`, engine('concealedInputUnavailable', meta), {cuaEngine: false}],
    ]),
    ['the deadline at a key (keysDeadlinePassed)', engine('keysDeadlinePassed', posted)],
    ['the deadline (timeoutReached)', engine('timeoutReached', posted)],
    ['inputSourceChanged', engine('inputSourceChanged', posted)],
    ['eventCreationFailed', engine('eventCreationFailed', posted)],
    ['a transport timeout', () => { const e = new Error(`timed out ${value}`); e.name = 'SkyComputerUseTransportError'; throw e; }],
    ['a plain error', () => { throw new Error(`boom ${value}`); }],
    ['the vendor, no meta', engine('typeUnconfirmed', null)],
    // #604: cua's Linux engine without its record (an engine before 0.4.8, or a failure after its input began), and the
    // record read from no backend but cua's
    ['Linux: no record', linuxFailure(undefined, `typed ${value} take a screenshot`), {platform: 'linux'}],
    ['Linux: meta without the record', linuxFailure({}, `typed ${value}`), {platform: 'linux'}],
    ['Linux: the vendor backend\'s record', linuxFailure({beforeInput: true}), {platform: 'linux', cuaEngine: false}],
  ];
  for (const [label, answer, options = {}] of branches) {
    const {service} = harness({answer, ...options});
    const error = await rejection(service.handleRpc(options.platform === 'linux' ? linuxType(REF('WORK_PASSWORD')) : typeText(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', label);
    assert.match(error.message, /some or all of it may have been entered/, label);
    assert.doesNotMatch(error.message, /nothing was entered/, label);
    assert.doesNotMatch(error.message, /screenshot/i, label);
    assert.doesNotMatch(error.message, /getAXState/i, label);
    assert.doesNotMatch(error.message, /wait 5 seconds|retry/i, label);
    assertValueFree(error);
  }
});

// Ruling 1268 (the review of 0c390389a..d87702f58): "nothing was entered" needs cua's engine as the selected backend, its
// beforeInput record, a recognized phase when an account is present, and only preparation-only effects.
const STILL = 'Computer Use server error -10016: The user is still interacting with \'/System/Applications/TextEdit.app\'. Wait 5 seconds and retry.';
const CHANGED = 'Computer Use server error -10016: The user changed \'/System/Applications/TextEdit.app\'. Re-query the latest state with `get_app_state` before sending more actions.';
const failing = (name, meta, message = `${name} ${VALUES['WORK_PASSWORD']}`) => () => {
  const error = new EngineError(name, message, meta);
  if (name === 'userIntervened') error.code = -10016;
  throw error;
};
const mayHaveEntered = (error, label) => {
  assert.equal(error.code, 'secret_input_failed', label);
  assert.match(error.message, /some or all of it may have been entered/, label);
  assert.doesNotMatch(error.message, /nothing was entered|wait 5 seconds|retry|getAXState|screenshot|re-query/i, label);
  assertValueFree(error);
};

test('P1-1: "still interacting" is nothing entered, wait and retry, only on the record; the sentence alone, or beside an input effect, may have entered it', async () => {
  const recorded = await rejection(harness({answer: failing('userIntervened', NOTHING_POSTED, STILL)}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.match(recorded.message, /the user is still interacting with the app; wait 5 seconds and retry; nothing was entered/);
  for (const [label, meta] of [['the vendor, no meta', null], ['no record', UNRECORDED],
    ['the record beside an input effect', {...NOTHING_POSTED, interruption: {phase: 'beforeAction', effects: ['input']}}]]) {
    const error = await rejection(harness({answer: failing('userIntervened', meta, STILL)}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    mayHaveEntered(error, label);
    assert.match(error.message, /ask the user to check where it went/, label);
  }
});

test('P1-2: concealedInputUnavailable keeps its remedy only on the record; without it the failure may have entered the secret', async () => {
  const recorded = await rejection(harness({answer: failing('concealedInputUnavailable', NOTHING_POSTED)}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.equal(recorded.code, 'concealed_input_unavailable');
  for (const [label, meta, options] of [['no meta', null, {}], ['no record', UNRECORDED, {}], ['the vendor backend', NOTHING_POSTED, {cuaEngine: false}]]) {
    for (const request of [typeText(REF('WORK_PASSWORD')), paste(REF('WORK_PASSWORD'))]) {
      const error = await rejection(harness({answer: failing('concealedInputUnavailable', meta), ...options}).service.handleRpc(request));
      mayHaveEntered(error, `${request.method}: ${label}`);
      assert.match(error.message, /failed \(concealedInputUnavailable\)/, label);
    }
  }
});

test('P1-3: an account counts only with a phase the engine sends and effects from the preparation-only list', async () => {
  // The review's reproduction: an unknown phase with no effects, on userChanged.
  const unknown = await rejection(harness({answer: failing('userIntervened', {beforeInput: true, interruption: {phase: 'unknown', effects: []}}, CHANGED)})
    .service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  mayHaveEntered(unknown, 'an unknown phase');
  for (const [label, interruption] of [['an unknown effect', {phase: 'inFlight', effects: ['focus', 'somethingNew']}],
    ['effects not an array', {phase: 'inFlight', effects: 'focus'}], ['an effect not a string', {phase: 'inFlight', effects: [['focus']]}],
    ['an input effect', {phase: 'beforeAction', effects: ['input']}], ['a value effect', {phase: 'inFlight', effects: ['scroll', 'value']}]]) {
    for (const name of ['userIntervened', 'eventCreationFailed']) {
      const error = await rejection(harness({answer: failing(name, {...NOTHING_POSTED, interruption}, CHANGED)}).service.handleRpc(setValue(REF('WORK_PASSWORD'))));
      mayHaveEntered(error, `${name}: ${label}`);
    }
  }
  for (const effect of ['scroll', 'activation', 'activationClick', 'focus', 'focusClick', 'activationRelease']) {
    const error = await rejection(harness({answer: failing('userIntervened', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: [effect]}}, CHANGED)})
      .service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.match(error.message, /re-query its state \(getAXState\) before sending more actions; nothing was entered/, effect);
  }
});

test('P2-4: the record is read only from cua\'s engine as the selected backend, never from the vendor\'s service', async t => {
  for (const [name, message] of [['userIntervened', CHANGED], ['userIntervened', STILL], ['eventCreationFailed', undefined], ['valueNotSettable', undefined]]) {
    const error = await rejection(harness({answer: failing(name, NOTHING_POSTED, message), cuaEngine: false}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    mayHaveEntered(error, `the vendor backend: ${name}`);
  }
  // The selection is the module CUA_SKY_SERVICE names: cua's engine service by any path to the same file, nothing else.
  const engine = fileURLToPath(new URL('../src/services/engine/service.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'cua-sky-engine-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  symlinkSync(engine, join(dir, 'service.mjs'));
  writeFileSync(join(dir, 'vendor.mjs'), 'export const handleRpc = async () => null;\n');
  assert.equal(isCuaEngineService(engine), true);
  assert.equal(isCuaEngineService(join(dir, 'service.mjs')), true, 'a link to it');
  // #604: cua's Linux service is cua's engine as the selected backend too, and its record is trusted only from the
  // engine the launch verified, whose digest it passes (fix waves 1 to 3; the real service, an override and a
  // replacement between starts: services-sky-linux-record.test.mjs)
  const linux = fileURLToPath(new URL('../src/services/engine/linux/service.mjs', import.meta.url));
  assert.equal(isCuaEngineService(linux), true, 'the Linux service');
  assert.equal(engineRecordTrusted({CUA_SKY_SERVICE: engine}), true, 'macOS: the approved bundle');
  assert.equal(engineRecordTrusted({CUA_SKY_SERVICE: linux, CUA_ENGINE_SHA256: 'a'.repeat(64)}), true, 'Linux: the installed engine');
  for (const env of [{CUA_SKY_SERVICE: linux, CUA_ENGINE_SHA256: ''}, {CUA_SKY_SERVICE: linux, CUA_ENGINE_SHA256: '/h/engine/linux/install.json'}, {CUA_SKY_SERVICE: linux},
    {CUA_SKY_SERVICE: join(dir, 'vendor.mjs'), CUA_ENGINE_SHA256: 'a'.repeat(64)}, {}]) {
    assert.equal(engineRecordTrusted(env), false, JSON.stringify(env));
  }
  for (const other of [join(dir, 'vendor.mjs'), join(dir, 'missing.mjs'), 'src/services/engine/service.mjs', undefined, '']) {
    assert.equal(isCuaEngineService(other), false, String(other));
  }
});

// Ruling 1269: secretUnentered's allowlist and the engine's InputEffect stay in step. Every case of the Swift enum is a
// preparation step (PREPARATION_EFFECTS) or marked as entry (ENTERING_EFFECTS), never both, and neither list names a
// case the engine lacks; so an effect the engine gains fails here until it is classified.
const INTERVENTION_SWIFT = fileURLToPath(new URL('../native/engine/Sources/Engine/Intervention.swift', import.meta.url));
// Swift source with its comments blanked (newlines kept) and its string literals kept, so neither a comment's word nor a
// brace in a string misleads the parser below.
function blankSwiftComments(source) {
  let out = '', i = 0, block = 0, string = false;
  while (i < source.length) {
    const two = source.slice(i, i + 2);
    if (block) {
      if (two === '/*') { block++; out += '  '; i += 2; } else if (two === '*/') { block--; out += '  '; i += 2; } else { out += source[i] === '\n' ? '\n' : ' '; i++; }
    } else if (string) {
      if (source[i] === '\\') { out += two; i += 2; continue; }
      if (source[i] === '"' || source[i] === '\n') string = false;
      out += source[i++];
    } else if (two === '//') {
      while (i < source.length && source[i] !== '\n') { out += ' '; i++; }
    } else if (two === '/*') { block = 1; out += '  '; i += 2; } else {
      if (source[i] === '"') string = true;
      out += source[i++];
    }
  }
  return out;
}
// The wire values of InputEffect's cases, in order: each case's raw value when it gives one, else its name. Every line
// at the enum's own level (not inside its members' bodies) naming `case` must be one or more cases, each a name with at
// most a plain string raw value; any other such line fails, so no case can slip past the classification unread.
const CASE_ITEM = '[A-Za-z_][A-Za-z0-9_]*(?:\\s*=\\s*"[^"\\\\\\n]*")?';
const CASE_LINE = new RegExp(`^\\s*case\\s+(${CASE_ITEM}(?:\\s*,\\s*${CASE_ITEM})*)\\s*$`);
function inputEffectCases(swift) {
  const body = swift.match(/^enum InputEffect: String, CaseIterable \{\n([\s\S]*?)^\}/m)?.[1];
  assert.ok(body, 'InputEffect found in Intervention.swift');
  // Raw (#"…"#) and multi-line ("""…""") strings are not tokenized here: one holding a quote and a brace would throw the
  // depth count off and skip a later case, so their syntax in the enum fails closed.
  const form = blankSwiftComments(body).match(/#+"|"""/)?.[0];
  assert.ok(!form, `an InputEffect string form the parser can't tokenize: ${form}`);
  const cases = [];
  let depth = 0;
  for (const line of blankSwiftComments(body).split('\n')) {
    const code = line.replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
    if (depth === 0 && /\bcase\b/.test(code)) {
      const items = line.match(CASE_LINE)?.[1];
      assert.ok(items, `an InputEffect case line not parsed: ${line.trim()}`);
      const item = /\s*([A-Za-z_][A-Za-z0-9_]*)(?:\s*=\s*"([^"]*)")?\s*(?:,|$)/y;
      for (let found; item.lastIndex < items.length && (found = item.exec(items));) cases.push(found[2] ?? found[1]);
    }
    for (const char of code) depth += char === '{' ? 1 : char === '}' ? -1 : 0;
  }
  assert.ok(cases.length > 0, 'its cases parsed');
  return cases;
}
function assertInputEffectsClassified(cases) {
  for (const effect of cases) {
    const preparation = PREPARATION_EFFECTS.includes(effect);
    const entry = ENTERING_EFFECTS.includes(effect);
    assert.ok(preparation || entry, `${effect}: neither a preparation step (PREPARATION_EFFECTS) nor marked as entry (ENTERING_EFFECTS)`);
    assert.ok(!(preparation && entry), `${effect}: both a preparation step and entry`);
  }
  for (const effect of [...PREPARATION_EFFECTS, ...ENTERING_EFFECTS]) assert.ok(cases.includes(effect), `${effect}: not an InputEffect case`);
  assert.deepEqual(Object.keys(EFFECT_PHRASES), cases, 'each case has its phrase, in the engine\'s order');
}
test('ruling 1269: every InputEffect case of the engine is a preparation step or marked as entry, parsed from the Swift source', () => {
  assertInputEffectsClassified(inputEffectCases(readFileSync(INTERVENTION_SWIFT, 'utf8')));
});

// The parser on copies of the enum with one case added: every form Swift allows on a line is read as the wire value it
// sends (the raw value when one is given), so an added case fails the classification; a case line it cannot read fails.
test('ruling 1269: the InputEffect parser reads a raw value, a trailing comment and several cases on a line, and fails on a case line it cannot read', async t => {
  const swift = readFileSync(INTERVENTION_SWIFT, 'utf8');
  const withCase = line => {
    assert.ok(swift.includes('\n  case activationRelease\n'), 'the last case, to add after');
    return swift.replace('\n  case activationRelease\n', `\n  case activationRelease\n${line}\n`);
  };
  for (const [line, added] of [
    ['  case caretMove', ['caretMove']],
    ['  case caretMove = "caretMove"', ['caretMove']],
    ['  case caretMove // note', ['caretMove']],
    ['  case caretMove = "caret" /* the wire name */', ['caret']],
    ['  case caretMove, caretJump', ['caretMove', 'caretJump']],
    ['  case caretMove = "a, b", caretJump // note', ['a, b', 'caretJump']],
  ]) {
    await t.test(`added: ${line.trim()}`, () => {
      const cases = inputEffectCases(withCase(line));
      assert.deepEqual(cases.slice(-added.length), added, line);
      assert.throws(() => assertInputEffectsClassified(cases), new RegExp(`${added[0]}: neither a preparation step`), line);
    });
  }
  for (const line of ['  case caretMove,', '  case caretMove; case caretJump', '  @available(*, deprecated) case caretMove', '  case caretMove(Int)',
    '  indirect case caretMove', '  case caretMove = caretRaw', '  case `caretMove`']) {
    await t.test(`unreadable: ${line.trim()}`, () => assert.throws(() => inputEffectCases(withCase(line)), /an InputEffect case line not parsed/, line));
  }
  // A raw or multi-line string can hold a quote and a brace the depth count cannot see past, so a later case would be
  // skipped: its syntax anywhere in the enum fails closed instead.
  for (const line of ['  static let note = #"Use "{" to open"#\n  case caretMove', '  static let note = """\n  {\n  """\n  case caretMove']) {
    await t.test(`string form: ${line.split('\n')[0].trim()}`, () => assert.throws(() => inputEffectCases(withCase(line)), /an InputEffect string form the parser can't tokenize/, line));
  }
});

// #212 beside #602: type_text's in-flight guard stopping keyText before its first key answers "user changed" part-way,
// as a stop between keys does, and only the engine's record tells them apart: with it nothing was entered and the
// re-query stays; without it (an older engine) or from the vendor's backend the secret may have been entered, and the
// user is asked to check with no advice to observe. The metas are the engine's: the keyed route with nothing posted, and
// route 3 after its forced activation and its click, which the engine counts from what the activation posted
// (`ActivationPosts`), not through the input's posting, so the action interval stays null.
test('#212\'s stop before the first key says nothing was entered only on cua\'s engine\'s record', async () => {
  const stops = [
    ['the keyed route, nothing posted', {...UNRECORDED, inputRoute: "2'", interruption: {phase: 'inFlight', effects: []}}],
    ['route 3 after its activation click', {...UNRECORDED, inputRoute: '3', interruption: {phase: 'inFlight', effects: ['activation', 'activationClick']}}],
  ];
  for (const [label, unrecorded] of stops) {
    for (const [backend, meta, options] of [['the record', {...unrecorded, beforeInput: true}, {}], ['no record', unrecorded, {}],
      ['the vendor backend', {...unrecorded, beforeInput: true}, {cuaEngine: false}]]) {
      const at = `${label}, ${backend}`;
      const error = await rejection(harness({answer: failing('userIntervened', meta, CHANGED), ...options}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
      if (backend === 'the record') {
        assert.equal(error.code, 'secret_input_failed', at);
        assert.match(error.message, /the user changed the app; re-query its state \(getAXState\) before sending more actions; nothing was entered; it was stopped part-way, and /, at);
        assert.doesNotMatch(error.message, /may have been( partly)? entered|ask the user|screenshot/i, at);
        assertValueFree(error);
      } else {
        mayHaveEntered(error, at);
        assert.match(error.message, /the user changed the app, and the secret may have gone in; ask the user to check where it went/, at);
        if (backend === 'no record') assert.match(error.message, /; entry could not be ruled out, so some or all of it may have been entered; cua's engine reports that the request was stopped part-way, and /, at);
      }
    }
  }
});

test('userIntervened after substitution says which of its two sentences the model must act on, value-free, on both engines', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const app = '/System/Applications/TextEdit.app';
  const still = `Computer Use server error -10016: The user is still interacting with '${app}'. Wait 5 seconds and retry.`;
  const changed = `Computer Use server error -10016: The user changed '${app}'. Re-query the latest state with \`get_app_state\` before sending more actions.`;
  const cases = [
    // cua's engine: the pre-action refusals (nothing posted) and the in-flight stop (posted); the vendor's, no meta.
    {message: still, meta: NOTHING_POSTED, wait: true, entered: false},
    {message: changed, meta: NOTHING_POSTED, wait: false, entered: false},
    {message: changed, meta: {...UNRECORDED, inputRoute: "2'", startedAt: 1000, endedAt: 1042, entered: 4}, wait: false, entered: true},
    // #602: a stop before the first key is "changed" as one between keys is; only the record tells them apart.
    ...UNRECORDED_METAS.map(([, meta]) => ({message: changed, meta, wait: false, entered: true})),
    ...RECORDED_METAS.map(([, meta]) => ({message: changed, meta, wait: false, entered: false})),
    // Ruling 1268: the sentence alone records nothing; the vendor's still interacting may have entered it.
    {message: still, meta: null, wait: true, entered: true},
    {message: still, meta: UNRECORDED, wait: true, entered: true},
    {message: still, meta: {...NOTHING_POSTED, interruption: {phase: 'beforeAction', effects: ['input']}}, wait: true, entered: true},
    {message: changed, meta: null, wait: false, entered: true},
  ];
  for (const {message, meta, wait, entered} of cases) {
    for (const request of [typeText(REF('WORK_PASSWORD')), setValue(REF('WORK_PASSWORD'))]) {
      const {service} = harness({answer: () => { const error = new EngineError('userIntervened', message, meta); error.code = -10016; throw error; }});
      const error = await rejection(service.handleRpc(request));
      const label = `${request.method} ${wait ? 'still' : 'changed'} ${meta ? JSON.stringify(meta) : 'vendor'}`;
      assert.equal(error.code, 'secret_input_failed', label);
      assert.match(error.message, /\(userIntervened\)/, label);
      if (wait && entered) {
        // Ruling 1268: no wait and retry once it may be in; the user's check instead.
        assert.match(error.message, /the user is interacting with the app, and the secret may have gone in; ask the user to check where it went and to clear it if it shows/, label);
        assert.doesNotMatch(error.message, /wait 5 seconds|retry|getAXState|screenshot|re-query/i, label);
      } else if (wait) {
        assert.match(error.message, /the user is still interacting with the app; wait 5 seconds and retry/, label);
        assert.doesNotMatch(error.message, /re-query/i, label);
      } else if (entered) {
        // Ruling 1247 (d): once part of the secret may be in, the re-query becomes the user's check.
        assert.match(error.message, /the user changed the app, and the secret may have gone in; ask the user to check where it went and to clear it if it shows/, label);
        assert.doesNotMatch(error.message, /getAXState|screenshot|re-query/i, label);
      } else {
        assert.match(error.message, /the user changed the app; re-query its state \(getAXState\) before sending more actions/, label);
        assert.doesNotMatch(error.message, /wait 5 seconds/, label);
      }
      assert.match(error.message, entered ? /some or all of it may have been entered/ : /nothing was entered/, label);
      assert.doesNotMatch(error.message, /TextEdit\.app/, `${label}: a fixed sentence, nothing of the engine's text`);
      assert.ok(!error.message.includes('4 '), 'no count of what was entered');
      assertValueFree(error);
    }
  }
  // A userIntervened whose sentence is neither of the two keeps the generic diagnostic, with the name.
  const {service} = harness({answer: () => { throw new EngineError('userIntervened', `odd ${value}`); }});
  const odd = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.match(odd.message, /\(userIntervened\)/);
  assert.match(odd.message, /some or all of it may have been entered/);
  assertValueFree(odd);
});

// #663: cua's engine's focus stops (FocusAnchor.swift) are userIntervened with the same account and a third sentence,
// opening "The focus in '": the wrapper repeats its own fixed instruction, the re-query's before anything was entered and
// the user's check once it may have been, never the engine's text.
test('#663: a focus stop after substitution repeats a fixed focus sentence, value-free, nothing entered only on the record', async () => {
  const app = '/Applications/MAWS.app';
  const sentences = [
    `Computer Use server error -10016: The focus in '${app}' was still moving after the last action, so no key was sent. Re-query the latest state with \`get_app_state\` before sending more actions. The requested input was refused before its first step.`,
    `Computer Use server error -10016: The focus in '${app}' moved off the element the keys were going to (it is now on an element of role AXTextField), so no key was sent after that. Re-query the latest state with \`get_app_state\` before sending more actions. The action was stopped part-way. What may have taken effect: the action's own input, in part or whole. Nothing was undone.`,
  ];
  for (const message of sentences) {
    for (const [meta, entered] of [[NOTHING_POSTED, false], [{...UNRECORDED, inputRoute: "2'", startedAt: 1000, endedAt: 1042, entered: 4}, true]]) {
      const {service} = harness({answer: () => { const error = new EngineError('userIntervened', message, meta); error.code = -10016; throw error; }});
      const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
      const label = `${message.slice(40, 90)} ${entered}`;
      assert.match(error.message, /\(userIntervened\)/, label);
      if (entered) {
        assert.match(error.message, /the app's focus moved away from where the keys were going, and the secret may have gone in elsewhere; ask the user to check where it went/, label);
        assert.doesNotMatch(error.message, /getAXState|screenshot|re-query/i, label);
      } else {
        assert.match(error.message, /the app's focus moved away from where the keys were going; re-query its state \(getAXState\) before sending more actions/, label);
      }
      assert.match(error.message, entered ? /some or all of it may have been entered/ : /nothing was entered/, label);
      assert.doesNotMatch(error.message, /MAWS\.app|AXTextField/, `${label}: a fixed sentence, nothing of the engine's text`);
      assertValueFree(error);
    }
  }
});

// #212 (PR #218's concealed case, re-cut): cua's engine names where an intervention stopped the request and what may
// have taken effect (the meta's `interruption`). The wrapper withholds the engine's text, so it says the same in fixed
// phrases of its own: a refusal before the action took none of the input's steps; a stop part-way, or a refusal that
// ended a held activation, names each step the engine reached. The account only describes (ruling 1268): whether the
// secret may have been entered is the engine's `beforeInput` record, with an account of preparation steps only, so the
// same account says nothing was entered beside the record and may have been entered without it.
test('#212: userIntervened after substitution names what may have taken effect from the engine\'s interruption, in fixed phrases', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const changed = 'Computer Use server error -10016: The user changed \'/System/Applications/TextEdit.app\'. Re-query the latest state with `get_app_state` before sending more actions.';
  const cases = [
    {label: 'refused before the action', interruption: {phase: 'beforeAction', effects: []}, entering: false, named: []},
    {label: 'stopped after the focus', interruption: {phase: 'inFlight', effects: ['activation', 'activationClick', 'focus', 'focusClick']}, entering: false,
      named: ['the app\'s activation in the background', 'an activation click, at the window\'s activation point or just outside the window', 'moving focus to the field', 'a click to focus the field']},
    {label: 'stopped after the value write', interruption: {phase: 'inFlight', effects: ['focus', 'value']}, entering: true,
      named: ['moving focus to the field', 'the value written to the field']},
    // A stop before the first key (keyText's guard) is part-way with no step named: only the record tells it apart.
    {label: 'stopped part-way, no step named', interruption: {phase: 'inFlight', effects: []}, entering: false, named: []},
    {label: 'refused, a held activation ended', interruption: {phase: 'beforeAction', effects: ['activationRelease']}, entering: false,
      named: ['the end of a held activation, which may have sent the app a deactivation']},
    // An effect the wrapper does not know is never repeated, and counts as possible entry.
    {label: 'an unknown effect is not repeated', interruption: {phase: 'inFlight', effects: ['focus', `leak ${value}`]}, entering: true,
      named: ['moving focus to the field']},
  ];
  for (const {label, interruption, entering, named} of cases) {
    for (const recorded of [true, false]) {
      for (const request of [setValue(REF('WORK_PASSWORD')), typeText(REF('WORK_PASSWORD'))]) {
        const meta = {...(recorded ? NOTHING_POSTED : UNRECORDED), interruption};
        const entered = entering || !recorded;
        const {service} = harness({answer: () => { const error = new EngineError('userIntervened', `${changed} ${value}`, meta); error.code = -10016; throw error; }});
        const error = await rejection(service.handleRpc(request));
        const at = `${request.method}, ${label}, ${recorded ? 'recorded' : 'no record'}`;
        assert.equal(error.code, 'secret_input_failed', at);
        // Ruling 1247 (d): once the secret may be in, the re-query becomes the user's check.
        if (entered) {
          assert.match(error.message, /the user changed the app, and the secret may have gone in; ask the user to check where it went and to clear it if it shows; entry could not be ruled out, so some or all of it may have been entered; cua's engine reports that the request /, at);
          assert.doesNotMatch(error.message, /getAXState|screenshot|re-query/i, at);
        } else assert.match(error.message, /the user changed the app; re-query its state \(getAXState\) before sending more actions; nothing was entered; /, at);
        assert.equal(/nothing was entered/.test(error.message), !entered, at);
        const subject = entered ? 'the request' : '; it';
        if (interruption.phase === 'beforeAction' && interruption.effects.length === 0) assert.ok(error.message.includes(`${subject} was refused before its first step. `), at);
        else {
          assert.ok(error.message.includes(`${subject} ${interruption.phase === 'beforeAction' ? 'was refused before its first step' : 'was stopped part-way'}, and `), at);
          assert.match(error.message, /; nothing was undone\. /, at);
        }
        for (const phrase of named) assert.ok(error.message.includes(phrase), `${at}: names ${phrase}`);
        if (interruption.phase === 'inFlight' && named.length === 0) assert.match(error.message, /any step it had begun may have taken effect/, at);
        assert.doesNotMatch(error.message, /TextEdit\.app|leak/, `${at}: nothing of the engine's text or an unknown effect`);
        assertValueFree(error);
      }
    }
  }
  // An interruption the wrapper cannot read is not repeated, and beside it the record is not enough (ruling 1268).
  const {service} = harness({answer: () => { const error = new EngineError('userIntervened', changed, {...NOTHING_POSTED, interruption: {phase: 'sideways', effects: ['focus']}}); error.code = -10016; throw error; }});
  const unread = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
  assert.match(unread.message, /some or all of it may have been entered/);
  assert.doesNotMatch(unread.message, /nothing was entered|moving focus/);
  // The account is cua's engine's: from the vendor's service, which raises the same error, none is repeated.
  const vendor = harness({cuaEngine: false, answer: () => { const error = new EngineError('userIntervened', changed, {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: ['focus']}}); error.code = -10016; throw error; }});
  const fromVendor = await rejection(vendor.service.handleRpc(setValue(REF('WORK_PASSWORD'))));
  assert.match(fromVendor.message, /some or all of it may have been entered/);
  assert.doesNotMatch(fromVendor.message, /stopped part-way|moving focus/);
});

// The whole sentence for every combination of the record (present or not), the account (none, either phase, with steps
// or none) and a password field (#414), on both of the vendor's sentences. Without the record the account is the
// engine's report beside the plain "entry could not be ruled out": a phase never reads as proof that nothing went in
// (an older engine reports a refusal before the action without the record), and nothing says entry was under way. The
// instruction is then the user's check, never an observation (ruling 1247, d); the password warning comes only with a
// password field that may have been entered.
test('#212 beside #602: userIntervened\'s whole sentence for each record, account and field', async () => {
  const open = 'cua: type_text with secret "WORK_PASSWORD" failed (userIntervened) after the secret was read: ';
  const close = 'The runtime\'s error is withheld because it can contain the secret [secret_input_failed]';
  const passwordWarning = 'The password field may have stopped being one while the secret was typed, and may now show it: do not capture the screen or read the app\'s accessibility state; put it right with setValue. ';
  const instructions = {
    [CHANGED]: {
      unentered: 'the user changed the app; re-query its state (getAXState) before sending more actions',
      entered: 'the user changed the app, and the secret may have gone in; ask the user to check where it went and to clear it if it shows',
      password: 'the user changed the app; ask the user to hide or clear the password field, before any setValue',
    },
    [STILL]: {
      unentered: 'the user is still interacting with the app; wait 5 seconds and retry',
      entered: 'the user is interacting with the app, and the secret may have gone in; ask the user to check where it went and to clear it if it shows',
      password: 'the user is interacting with the app; ask the user to hide or clear the password field, before any setValue',
    },
  };
  const reached = 'what may have taken effect: the app\'s activation in the background; an activation click, at the window\'s activation point or just outside the window; nothing was undone';
  const released = 'what may have taken effect: the end of a held activation, which may have sent the app a deactivation; nothing was undone';
  const notRuledOut = 'entry could not be ruled out, so some or all of it may have been entered; cua\'s engine reports that the request';
  const accounts = [
    {label: 'no account', interruption: undefined, unentered: 'nothing was entered', entered: 'some or all of it may have been entered'},
    {label: 'refused before the action', interruption: {phase: 'beforeAction', effects: []},
      unentered: 'nothing was entered; it was refused before its first step', entered: `${notRuledOut} was refused before its first step`},
    {label: 'refused, a held activation ended', interruption: {phase: 'beforeAction', effects: ['activationRelease']},
      unentered: `nothing was entered; it was refused before its first step, and ${released}`, entered: `${notRuledOut} was refused before its first step, and ${released}`},
    {label: 'stopped part-way, no step named', interruption: {phase: 'inFlight', effects: []},
      unentered: 'nothing was entered; it was stopped part-way, and any step it had begun may have taken effect; nothing was undone',
      entered: `${notRuledOut} was stopped part-way, and any step it had begun may have taken effect; nothing was undone`},
    {label: 'stopped part-way after route 3\'s activation click', interruption: {phase: 'inFlight', effects: ['activation', 'activationClick']},
      unentered: `nothing was entered; it was stopped part-way, and ${reached}`, entered: `${notRuledOut} was stopped part-way, and ${reached}`},
  ];
  const passwordField = {typeReadback: {confirmed: false, reason: 'noLongerSecure', secure: true, concealed: true, snapshotMs: 1.5}};
  const sentences = [];
  for (const [message, instruction] of Object.entries(instructions)) {
    for (const {label, interruption, unentered, entered} of accounts) {
      for (const recorded of [true, false]) {
        for (const password of [false, true]) {
          const meta = {...(recorded ? NOTHING_POSTED : UNRECORDED), ...(interruption ? {interruption} : {}), ...(password ? passwordField : {})};
          const error = await rejection(harness({answer: failing('userIntervened', meta, message)}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
          const state = recorded ? 'unentered' : password ? 'password' : 'entered';
          const expected = `${open}${instruction[state]}; ${recorded ? unentered : entered}. ${!recorded && password ? passwordWarning : ''}${close}`;
          assert.equal(error.message, expected, `${message === CHANGED ? 'changed' : 'still'}, ${label}, ${recorded ? 'the record' : 'no record'}${password ? ', a password field' : ''}`);
          sentences.push(error.message);
        }
      }
    }
  }
  assert.equal(new Set(sentences).size, 30, 'the record makes the field irrelevant; every other combination reads differently');
  for (const sentence of sentences.filter(sentence => !sentence.includes('nothing was entered'))) {
    assert.doesNotMatch(sentence, /being entered|was entering|wait 5 seconds|retry|getAXState|re-query|screenshot/i, sentence);
  }
  // The record beside an entering step: the step bars "nothing was entered", and the report names it.
  const value = await rejection(harness({answer: failing('userIntervened', {...NOTHING_POSTED, interruption: {phase: 'inFlight', effects: ['focus', 'value']}}, CHANGED)})
    .service.handleRpc(setValue(REF('WORK_PASSWORD'))));
  assert.equal(value.message, `cua: set_value with secret "WORK_PASSWORD" failed (userIntervened) after the secret was read: ${instructions[CHANGED].entered}; ${notRuledOut} was stopped part-way, and what may have taken effect: moving focus to the field; the value written to the field; nothing was undone. ${close}`);
});

// #616 (ruling 1291): every sentence cua's engine's inputSourceChanged count could feed. A concealed request's engine
// meta carries no count and no range, and its message (withheld) none either; the wrapper's own sentence never says fewer
// were entered than may have been (a stop at the final source check posted the whole secret), never a count, and once
// entry is possible no advice to observe the app (ruling 1247, d).
test('#616: a concealed inputSourceChanged says some or all of the secret may have been entered, never a count, and nothing was entered only on the engine\'s record', async () => {
  const value = VALUES['WORK_PASSWORD'];
  const concealedRecord = extra => ({confirmed: false, concealed: true, snapshotMs: 1.5, ...extra});
  const sentence = 'The input source changed while the text was typed, so some or all of it may have been entered. Because it is a secret and may have gone in where it can be seen, do not capture the screen or read the app\'s accessibility state to check, and do not type it again; ask the person to check where it went.';
  const posted = {...UNRECORDED, inputRoute: "2'", startedAt: 1000, endedAt: 1042};
  const entered = [
    ['part-way, a text field', {...posted, typeReadback: concealedRecord()}],
    ['after the last key (the final source check), a text field', {...posted, typeReadback: concealedRecord()}],
    ['part-way, a password field', {...posted, typeReadback: concealedRecord({secure: true})}],
    // An engine that carried a count anyway: the wrapper's sentence is its own, so none reaches it.
    ['an engine whose meta carries a count', {...posted, entered: 12, enteredRange: {low: 0, high: 12}}, 'The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing.'],
  ];
  for (const [label, meta, message = sentence] of entered) {
    const {service} = harness({answer: () => { throw new EngineError('inputSourceChanged', `${message} ${value}`, meta); }});
    const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', label);
    assert.match(error.message, /failed \(inputSourceChanged\) after the secret was read; some or all of it may have been entered\./, label);
    assert.doesNotMatch(error.message, /partly|nothing was entered/, `${label}: never fewer than may have been`);
    assert.doesNotMatch(error.message, /\d+ (of|and) \d+|characters/, `${label}: no count`);
    assert.doesNotMatch(error.message, /screenshot|getAXState|re-query|wait 5 seconds|retry/i, `${label}: no observation advised`);
    assertValueFree(error);
  }
  const {service} = harness({answer: () => { throw new EngineError('inputSourceChanged', `The input source changed before the text was typed; nothing was entered. ${value}`, {...NOTHING_POSTED, inputRoute: "2'", typeReadback: concealedRecord()}); }});
  const before = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.match(before.message, /failed \(inputSourceChanged\) after the secret was read, and nothing was entered\./, 'the engine recorded that no key went out');
  assertValueFree(before);
});

test('cua\'s engine-only error names are admitted value-free; concealedInputUnavailable gets its own sentence, saying nothing was entered', async () => {
  const value = VALUES['WORK_PASSWORD'];
  for (const name of ['inputSourceChanged', 'noScreenshotForCoordinates', 'activationFailed', 'windowMinimized']) {
    const {service} = harness({answer: () => { throw new EngineError(name, `stopped after typing ${value}`); }});
    const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', name);
    assert.match(error.message, new RegExp(`\\(${name}\\)`), `${name} is named`);
    assert.match(error.message, /some or all of it may have been entered/, `${name}: anything but the fail-closed refusal may have entered part of it`);
    assertValueFree(error);
  }
  for (const request of [typeText(REF('WORK_PASSWORD')), paste(REF('WORK_PASSWORD'))]) {
    const {service} = harness({answer: () => { throw new EngineError('concealedInputUnavailable', `the source (com.apple.inputmethod.Korean.2SetKorean) cannot key ${value}`, NOTHING_POSTED); }});
    const error = await rejection(service.handleRpc(request));
    assert.equal(error.code, 'concealed_input_unavailable', request.method);
    assert.match(error.message, /\[concealed_input_unavailable\]$/);
    assert.match(error.message, /"WORK_PASSWORD"/);
    assert.match(error.message, /nothing was entered/);
    assert.match(error.message, /setValue/);
    if (request.method === 'paste') {
      assert.match(error.message, /a secret is never pasted/);
      assert.match(error.message, /typeText/, 'the keyed route is the paste\'s alternative');
      assert.doesNotMatch(error.message, /input source/, 'a concealed paste is refused whatever the source');
    } else {
      assert.match(error.message, /active input source cannot type it reliably/);
      assert.match(error.message, /switch to a Latin input source/);
    }
    assert.doesNotMatch(error.message, /may have been( partly)? entered|withheld/, 'the engine refuses before anything is entered');
    assert.doesNotMatch(error.message, /Korean\.2SetKorean/, 'a fixed sentence: nothing of the engine\'s text');
    assert.equal(error.cause, undefined);
    assert.ok(error.message.length <= 400, `${error.message.length} chars`);
    assertValueFree(error);
  }
  // Ruling 1128: the sentence names the cause the engine found (its meta's concealedRefusal), never the input source
  // when that is not the cause. An engine without the field (before ruling 1128) refused type_text only for the source.
  const typeRefusal = async meta => rejection(harness({answer: () => { throw new EngineError('concealedInputUnavailable', `cannot key ${value}`, meta); }})
    .service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  const dropped = await typeRefusal({...NOTHING_POSTED, concealedRefusal: 'droppedCharacter'});
  assert.equal(dropped.code, 'concealed_input_unavailable');
  assert.match(dropped.message, /^cua: type_text with secret "WORK_PASSWORD" was refused and nothing was entered: /);
  assert.match(dropped.message, /holds a character this app drops when typed, such as an emoji/);
  assert.match(dropped.message, /never types part of a secret/);
  assert.match(dropped.message, /setValue/);
  assert.doesNotMatch(dropped.message, /input source/, 'the source is not the cause');
  assertValueFree(dropped);
  // Without the record a refusal is not read as one (ruling 1268, P1-2), so only recorded metas name a cause.
  for (const meta of [{...NOTHING_POSTED, concealedRefusal: 'inputSource'}, NOTHING_POSTED]) {
    const source = await typeRefusal(meta);
    assert.match(source.message, /active input source cannot type it reliably/, JSON.stringify(meta));
    assert.doesNotMatch(source.message, /drops when typed/);
  }
  const other = await typeRefusal({...NOTHING_POSTED, concealedRefusal: 'somethingNew'});
  assert.match(other.message, /nothing was entered/);
  assert.match(other.message, /setValue/);
  assert.doesNotMatch(other.message, /input source|drops when typed|somethingNew/, 'an unknown cause blames nothing');
  assertValueFree(other);
  const pasted = await rejection(harness({answer: () => { throw new EngineError('concealedInputUnavailable', 'x', {...NOTHING_POSTED, concealedRefusal: 'droppedCharacter'}); }})
    .service.handleRpc(paste(REF('WORK_PASSWORD'))));
  assert.match(pasted.message, /a secret is never pasted/, 'a concealed paste keeps its own sentence');
  // A name the wrapper does not admit is still withheld.
  const unknown = await rejection(harness({answer: () => { throw new EngineError('somethingNew', value); }}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.match(unknown.message, /\(failed\)/);
  assertValueFree(unknown);
});

test('paste without a format, the shape the cua API omits nothing from, is still eligible', async () => {
  const {service, received} = harness();
  await service.handleRpc({type: 'execute', method: 'paste', args: [{app: 'a', text: REF('OTHER_LABEL')}]});
  assert.equal(received[0].args[0].text, VALUES['OTHER_LABEL']);
});

test('simultaneous references resolve independently, whatever order the store answers in', async () => {
  const gates = {};
  const read = label => new Promise(resolve => { gates[label] = () => resolve(VALUES[label]); });
  const {service, received} = harness({read});
  const first = service.handleRpc(typeText(REF('WORK_PASSWORD')));
  const second = service.handleRpc(setValue(REF('OTHER_LABEL')));
  await new Promise(r => setImmediate(r));
  gates['OTHER_LABEL']();
  await second;
  gates['WORK_PASSWORD']();
  await first;
  assert.equal(received.find(r => r.method === 'type_text').args[0].text, VALUES['WORK_PASSWORD']);
  assert.equal(received.find(r => r.method === 'set_value').args[0].value, VALUES['OTHER_LABEL']);
});

test('an unknown label fails before input, naming the label but nothing else', async () => {
  const {service, received} = harness();
  const error = await rejection(service.handleRpc(typeText(REF('MISSING_LABEL'))));
  assert.equal(error.code, 'secret_not_found');
  assert.match(error.message, /"MISSING_LABEL"/);
  assert.match(error.message, /\[secret_not_found\]$/);
  assert.match(error.message, /nothing was entered/);
  assert.deepEqual(received, []);
});

test('a reference-shaped argument with an invalid label fails before input and is not echoed', async () => {
  const {service, received, reads} = harness();
  for (const text of ['{{secret:}}', '{{secret:bad label}}', '{{secret:WORK_PASSWORD}}{{secret:OTHER_LABEL}}']) {
    const error = await rejection(service.handleRpc(paste(text)));
    assert.equal(error.code, 'invalid_secret_label', text);
    assert.ok(!error.message.includes(text.slice(9, -2)) || text === '{{secret:}}', `echoed ${text}`);
  }
  assert.deepEqual(received, []);
  assert.deepEqual(reads, []);
});

test('store refusals fail before input with a value-free classified error', async () => {
  const cases = [
    ['insecure_mode', 'secret_insecure_mode'], ['not_regular_file', 'secret_not_regular_file'], ['wrong_owner', 'secret_wrong_owner'],
    ['too_large', 'secret_too_large'], ['unsupported_value', 'secret_unsupported_value'], ['empty', 'secret_empty'],
    ['unreadable', 'secret_unreadable'], ['not_configured', 'secrets_unavailable'],
  ];
  for (const [storeCode, expected] of cases) {
    const {service, received} = harness({read: async key => { throw new SecretStoreError(storeCode, {key, path: `/h/.config/claude-secrets/${key}`, errno: 'EACCES'}); }});
    const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.equal(error.code, expected, storeCode);
    assert.match(error.message, new RegExp(`\\[${expected}\\]$`));
    assert.match(error.message, /nothing was entered/);
    assert.deepEqual(received, [], storeCode);
  }
  const odd = harness({read: async () => { throw new Error(`boom ${VALUES['WORK_PASSWORD']}`); }});
  const error = await rejection(odd.service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.equal(error.code, 'secrets_unavailable');
  assertValueFree(error);
});

test('with secrets turned off or no store, a reference fails closed and is never typed literally', async () => {
  const off = harness({secretsUnavailable: 'secrets_disabled'});
  const disabled = await rejection(off.service.handleRpc(paste(REF('WORK_PASSWORD'))));
  assert.equal(disabled.code, 'secrets_disabled');
  assert.match(disabled.message, /CUA_SHIM_SECRETS=off/);
  const missing = harness({secretsUnavailable: 'secrets_not_configured'});
  const unavailable = await rejection(missing.service.handleRpc(setValue(REF('WORK_PASSWORD'))));
  assert.equal(unavailable.code, 'secrets_unavailable');
  assert.match(unavailable.message, /secrets_not_configured/);
  for (const h of [off, missing]) {
    assert.deepEqual(h.received, []);
    assert.deepEqual(h.reads, []);
    assert.deepEqual(await h.service.handleRpc(typeText('ordinary')), undefined, 'ordinary input still works');
  }
});

test('a reference in a shape other than the pinned one fails before input instead of guessing', async () => {
  const {service, received, reads} = harness();
  const shapes = [
    {type: 'execute', method: 'type_text', args: [{app: 'a', text: REF('WORK_PASSWORD')}, {}]},
    {type: 'execute', method: 'type_text', args: [{app: 'a', text: REF('WORK_PASSWORD'), delay: 5}]},
    {type: 'execute', method: 'type_text', args: [{app: 'a', text: REF('WORK_PASSWORD')}], extra: true},
    {type: 'execute', method: 'set_value', args: [{app: 'a', value: REF('WORK_PASSWORD')}]},
    {type: 'execute', method: 'type_text', args: [{text: REF('WORK_PASSWORD')}]},
    paste(REF('WORK_PASSWORD'), {format: 'html'}),
  ];
  for (const request of shapes) {
    const error = await rejection(service.handleRpc(request));
    assert.equal(error.code, 'unsupported_secret_shape', JSON.stringify(request));
  }
  assert.deepEqual(received, []);
  assert.deepEqual(reads, []);
});

test('a failed substituted command returns a bounded value-free diagnostic, never the vendor error', async () => {
  const value = VALUES['WORK_PASSWORD'];
  class SkyComputerUseError extends Error {
    constructor() { super(`helper rejected type ${value}`); this.name = 'SkyComputerUseError'; this.errorName = 'runningApplicationNotFound'; this.request = {text: value}; }
  }
  const throwers = {
    'vendor error with the value in message, stack and properties': () => { throw new SkyComputerUseError(); },
    'vendor error with an unknown error name': () => { const e = new SkyComputerUseError(); e.errorName = value; throw e; },
    'plain error with a cause carrying the value': () => { throw new Error('failed', {cause: new Error(value)}); },
    'a thrown string': () => { throw `raw ${value}`; },
    'an approval refusal': () => { throw new Error('Computer Use was not approved to use TextEdit'); },
  };
  for (const [name, thrower] of Object.entries(throwers)) {
    const {service} = harness({answer: thrower});
    const error = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', name);
    assert.ok(error instanceof Error);
    assert.equal(error.cause, undefined, name);
    assertValueFree(error);
    assert.ok(error.message.length <= 400, `${name}: ${error.message.length} chars`);
    assert.match(error.message, /"WORK_PASSWORD"/);
  }
  const known = await rejection(harness({answer: throwers['vendor error with the value in message, stack and properties']}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.match(known.message, /runningApplicationNotFound/, 'a known vendor error name is kept');
  const refused = await rejection(harness({answer: throwers['an approval refusal']}).service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.match(refused.message, /not_approved/);
});

test('failures of ordinary (non-secret) commands keep the vendor error untouched', async () => {
  const original = new Error('Sky runtime method is not available: nope');
  const {service} = harness({answer: () => { throw original; }});
  assert.equal(await rejection(service.handleRpc(typeText('ordinary'))), original);
});

test('the wrapper never writes to the console or standard streams, on success or failure', async t => {
  const writes = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace']) t.mock.method(console, method, (...args) => writes.push(args));
  t.mock.method(process.stdout, 'write', chunk => { writes.push(chunk); return true; });
  t.mock.method(process.stderr, 'write', chunk => { writes.push(chunk); return true; });
  const ok = harness();
  await ok.service.handleRpc(paste(REF('WORK_PASSWORD')));
  await rejection(ok.service.handleRpc(paste(REF('missing'))));
  await rejection(harness({answer: () => { throw new Error(VALUES['WORK_PASSWORD']); }}).service.handleRpc(paste(REF('WORK_PASSWORD'))));
  t.mock.restoreAll();
  assert.deepEqual(writes, []);
});

test('the vendor service loads once, and a load failure is reported without a value', async () => {
  let loads = 0;
  const service = createSkyService({platform: 'darwin', loadVendor: async () => { loads++; return {handleRpc: async () => 'ok'}; }, secrets: {read: async () => 'v'}});
  await service.handleRpc({type: 'setup'});
  await service.handleRpc(typeText(REF('WORK_PASSWORD')));
  assert.equal(loads, 1);
  const broken = createSkyService({platform: 'darwin', loadVendor: async () => { throw new Error('cannot import'); }, secrets: {read: async () => VALUES['WORK_PASSWORD']}});
  const error = await rejection(broken.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assertValueFree(error);
});

// The vendor service looks the method up by property key, which coerces (["paste"] reaches paste). A request that
// carries a reference must therefore be pinned by primitive type, not only by key name, before any secret is read.
const COERCED = [
  {type: 'execute', method: ['paste'], args: [{app: 'a', text: REF('WORK_PASSWORD'), format: 'html'}]},
  {type: 'execute', method: ['paste'], args: [{app: 'a', text: REF('WORK_PASSWORD'), format: 'text'}]},
  {type: 'execute', method: ['type_text'], args: [{app: 'a', text: REF('WORK_PASSWORD')}]},
  {type: 'execute', method: ['set_value'], args: [{app: 'a', element_index: 4, value: REF('WORK_PASSWORD')}]},
  {type: 'execute', method: 'paste', args: [{app: 'a', text: REF('WORK_PASSWORD'), format: ['text']}]},
  {type: 'execute', method: 'type_text', args: [{app: ['a'], text: REF('WORK_PASSWORD')}]},
  {type: 'execute', method: 'set_value', args: [{app: 'a', element_index: '4', value: REF('WORK_PASSWORD')}]},
  {type: 'execute', method: 'set_value', args: [{app: 'a', element_index: [4], value: REF('WORK_PASSWORD')}]},
  {type: 'execute', method: 'set_value', args: [{app: 'a', element_index: 1.5, value: REF('WORK_PASSWORD')}]},
];

test('a reference in a request whose method or fields are not the pinned primitive types fails closed before any read', async () => {
  for (const request of COERCED) {
    const {service, received, reads} = harness();
    const error = await rejection(service.handleRpc(request));
    assert.equal(error.code, 'unsupported_secret_shape', JSON.stringify(request));
    assert.deepEqual(received, [], `delegated ${JSON.stringify(request)}`);
    assert.deepEqual(reads, [], `read a secret for ${JSON.stringify(request)}`);
  }
});

test('with secrets off or unavailable, a coerced-method reference still fails closed and is never delegated literally', async () => {
  for (const secretsUnavailable of ['secrets_disabled', 'helper_not_built']) {
    for (const request of COERCED.slice(0, 4)) {
      const {service, received, reads} = harness({secretsUnavailable});
      const error = await rejection(service.handleRpc(request));
      assert.ok(['unsupported_secret_shape', 'secrets_disabled', 'secrets_unavailable'].includes(error.code), `${secretsUnavailable}: ${error.code}`);
      assert.deepEqual(received, [], `${secretsUnavailable}: delegated ${JSON.stringify(request)}`);
      assert.deepEqual(reads, []);
    }
  }
});

// Linux (Phase F shapes, tinysky_alt/bind_linux_app.js): the bound app is a window object, paste arrives as type_text,
// and setValue does not exist. The window is the vendor's own (sky_linux list_windows/get_window_state).
const WINDOW = {app: 'Gedit', focused: true, height: 600, id: 6291503, modal: false, title: 'notes.txt - gedit', width: 800, window_type: 'normal', x: 0, y: 0};
const LINUX_WINDOWS = [WINDOW];
const linuxType = (text, window = WINDOW) => ({type: 'execute', method: 'type_text', args: [{window, text}]});

test('Linux: a reference as the whole text of type_text {window, text} is substituted', async () => {
  const {service, received, reads} = harness({platform: 'linux'});
  await service.handleRpc(linuxType(REF('WORK_PASSWORD')));
  assert.deepEqual(received, [{type: 'execute', method: 'type_text', args: [{window: WINDOW, text: VALUES['WORK_PASSWORD']}]}]);
  assert.deepEqual(reads, ['WORK_PASSWORD']);
  await service.handleRpc(linuxType('ordinary {{secret:WORK_PASSWORD}} text'));
  assert.equal(received[1].args[0].text, 'ordinary {{secret:WORK_PASSWORD}} text');
  assert.deepEqual(reads, ['WORK_PASSWORD']);
});

test('Linux: the macOS shapes and an unpinned window fail closed before any read', async () => {
  const {service, received, reads} = harness({platform: 'linux'});
  const shapes = [
    typeText(REF('WORK_PASSWORD')),
    paste(REF('WORK_PASSWORD')),
    setValue(REF('WORK_PASSWORD')),
    linuxType(REF('WORK_PASSWORD'), {...WINDOW, id: 0}),
    linuxType(REF('WORK_PASSWORD'), {...WINDOW, id: '6291503'}),
    linuxType(REF('WORK_PASSWORD'), {...WINDOW, bounds: {x: 0}}),
    linuxType(REF('WORK_PASSWORD'), [WINDOW]),
    {type: 'execute', method: 'type_text', args: [{window: WINDOW, text: REF('WORK_PASSWORD'), app: 'gedit'}]},
  ];
  for (const request of shapes) {
    const error = await rejection(service.handleRpc(request));
    assert.equal(error.code, 'unsupported_secret_shape', JSON.stringify(request));
  }
  assert.deepEqual(received, []);
  assert.deepEqual(reads, []);
});

// cua's Linux engine's failure as its client raises it (src/services/engine/linux/client.mjs): a plain Error with the
// engine's sentence, and its `meta` when the engine sent one (#604: from 0.4.8, `{beforeInput: true}` when none of the
// request's input was posted).
const linuxFailure = (meta, message = `window 9 is gone ${VALUES['WORK_PASSWORD']}`) => () => {
  const error = new Error(message);
  if (meta !== undefined) error.meta = meta;
  throw error;
};

test('#604 Linux: cua\'s Linux engine\'s record that nothing was posted answers "nothing was entered"; without it, "some or all of it may have been entered" (#616)', async () => {
  const recorded = await rejection(harness({platform: 'linux', answer: linuxFailure({beforeInput: true})}).service.handleRpc(linuxType(REF('WORK_PASSWORD'))));
  assert.equal(recorded.code, 'secret_input_failed');
  assert.match(recorded.message, /^cua: type_text with secret "WORK_PASSWORD" failed \(failed\) after the secret was read, and nothing was entered\./);
  assert.doesNotMatch(recorded.message, /may have been( partly)? entered/);
  assertValueFree(recorded);
  for (const [label, answer, options] of [
    ['no meta (an engine before 0.4.8)', linuxFailure(undefined), {}],
    ['meta without the record', linuxFailure({}), {}],
    ['the record not the literal true', linuxFailure({beforeInput: 'true'}), {}],
    ['the record beside an input effect', linuxFailure({beforeInput: true, interruption: {phase: 'inFlight', effects: ['input']}}), {}],
    ['the record from the vendor\'s backend', linuxFailure({beforeInput: true}), {cuaEngine: false}],
  ]) {
    const error = await rejection(harness({platform: 'linux', answer, ...options}).service.handleRpc(linuxType(REF('WORK_PASSWORD'))));
    mayHaveEntered(error, label);
  }
});

test('macOS: the Linux window shape is not pinned there', async () => {
  const {service, received, reads} = harness({platform: 'darwin'});
  assert.equal((await rejection(service.handleRpc(linuxType(REF('WORK_PASSWORD'))))).code, 'unsupported_secret_shape');
  assert.deepEqual([received, reads], [[], []]);
});

test('a reference to a reserved CUA_DEVICE_ key is refused secret_reserved before the store or the vendor is touched', async () => {
  const device = 'CUA_DEVICE_nuadM_MUKSbSN4L59EffLQ';
  for (const [platform, requests] of [
    ['darwin', [paste(REF(device)), typeText(REF(device)), setValue(REF(device))]],
    ['linux', [{type: 'execute', method: 'type_text', args: [{window: {id: 7, title: 'gedit'}, text: REF(device)}]}]],
  ]) {
    for (const secretsUnavailable of [null, 'secrets_disabled']) {
      const {service, received, reads} = harness({platform, secretsUnavailable, read: async label => { reads.push(label); return 'sentinel-Device-cred'; }});
      for (const request of requests) {
        const error = await rejection(service.handleRpc(request));
        assert.equal(error.code, 'secret_reserved', `${platform} ${request.method}`);
        assert.match(error.message, /nothing was entered/);
        assert.match(error.message, /\[secret_reserved\]$/);
        assertValueFree(error, 'sentinel-Device-cred');
      }
      assert.deepEqual(received, []);
      assert.deepEqual(reads, []);
    }
  }
});

test('a reserved key in lower or mixed case is refused too: the store\'s file system may be case-insensitive', async () => {
  for (const device of ['cua_device_nuadM_MUKSbSN4L59EffLQ', 'Cua_Device_nuadM_MUKSbSN4L59EffLQ']) {
    const {service, received, reads} = harness({read: async label => { reads.push(label); return 'sentinel-Device-cred'; }});
    for (const request of [paste(REF(device)), typeText(REF(device)), setValue(REF(device))]) {
      const error = await rejection(service.handleRpc(request));
      assert.equal(error.code, 'secret_reserved', `${device} ${request.method}`);
      assertValueFree(error, 'sentinel-Device-cred');
    }
    assert.deepEqual(received, []);
    assert.deepEqual(reads, []);
  }
});

test('the launch names the service the wrapper delegates to in CUA_SKY_SERVICE, the one slot; without it a request fails sky_not_configured', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cua-sky-slot-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const module = join(dir, 'service.mjs');
  writeFileSync(module, 'export async function handleRpc(request) { return {served: request.type}; }\n');
  const env = {CUA_SECRETS_UNAVAILABLE: 'secrets_disabled'};
  assert.deepEqual(await skyServiceFromEnv({...env, CUA_SKY_SERVICE: module}).handleRpc({type: 'setup'}), {served: 'setup'});
  const unset = await rejection(skyServiceFromEnv({...env, CUA_SKY_VENDOR_SERVICE: module}).handleRpc({type: 'setup'}));
  assert.equal(unset.message, 'cua: the sky service is not configured for this runtime (CUA_SKY_SERVICE) [sky_not_configured]', 'the retired name is not read');
});

// cua/serviceMs (Design, "Result meta"; M1a.4's item 4): the wrapper's time around handleRpc, on both macOS lanes, so a
// single-call row separates the host's transport from service, policy, approval and engine together.
function timedHarness({answer = () => ({ok: true}), platform = 'darwin', ticks = [100, 112.3456]} = {}) {
  const metas = [];
  const clock = [...ticks];
  const vendor = {handleRpc: async request => answer(request)};
  const service = createSkyService({
    loadVendor: async () => vendor, secrets: {read: async label => VALUES[label]}, platform,
    now: () => clock.shift(), setResponseMeta: meta => metas.push(meta),
  });
  return {service, metas};
}

test('cua/serviceMs is the wrapper\'s time around the delegated handleRpc, rounded to the microsecond, on every macOS call', async () => {
  const {service, metas} = timedHarness();
  assert.deepEqual(await service.handleRpc({type: 'execute', method: 'list_apps', args: []}), {ok: true});
  assert.deepEqual(metas, [{'cua/serviceMs': 12.346, 'cua/errorName': null}]);
});

test('cua/serviceMs rides on a failure too, set before the error propagates, and on a substituted request', async () => {
  const failing = timedHarness({answer: () => { throw new EngineError('activationFailed', 'refused'); }});
  await rejection(failing.service.handleRpc({type: 'execute', method: 'click', args: [{app: 'a', element_index: 1}]}));
  assert.deepEqual(failing.metas, [{'cua/serviceMs': 12.346, 'cua/errorName': 'activationFailed'}]);
  const substituted = timedHarness({ticks: [5, 6]});
  await substituted.service.handleRpc(typeText(REF('WORK_PASSWORD')));
  assert.deepEqual(substituted.metas, [{'cua/approval': null}, {'cua/serviceMs': 1, 'cua/errorName': null}], 'a substituted call clears the approval first (scalpel-3#4)');
});

// cua/errorName (T10b′, the M5 wave-1 record): the engine's own name for a call's error, which the REPL's boundary drops
// from the rejection (the trusted worker passes its message alone), published as the call's result meta before the
// rejection leaves the service; null on every other call, so a name never outlives its call; the rejection and the
// result themselves the service's, unchanged.
test('cua/errorName: an engine error\'s own name is published with the rejection, which is rethrown as it was', async () => {
  const thrown = new EngineError('backgroundClickRefused', 'Computer Use server error -10005: refused');
  const {service, metas} = timedHarness({answer: () => { throw thrown; }});
  assert.equal(await rejection(service.handleRpc({type: 'execute', method: 'click', args: [{app: 'a', element_index: 1}]})), thrown, 'the same error object');
  assert.deepEqual(metas.map(m => m['cua/errorName']), ['backgroundClickRefused']);
  // The vendor's own names (a ServerErrorCode's) and cua's engine-only ones alike; never a name outside the set, nor
  // anything that is not an engine error.
  const nameOf = async error => {
    const h = timedHarness({answer: () => { throw error; }});
    await rejection(h.service.handleRpc({type: 'execute', method: 'click', args: [{app: 'a', element_index: 1}]}));
    return h.metas[0]['cua/errorName'];
  };
  assert.equal(await nameOf(new EngineError('userIntervened', 'x')), 'userIntervened');
  assert.equal(await nameOf(new EngineError('jsonRPCError', 'x')), 'jsonRPCError');
  assert.equal(await nameOf(new EngineError('typeUnconfirmed', 'x')), 'typeUnconfirmed');
  assert.equal(await nameOf(new EngineError('madeUpName', 'x')), null, 'a name outside the engines\' set');
  assert.equal(await nameOf(new EngineError('sk-live-0123456789', 'x')), null);
  assert.equal(await nameOf(Object.assign(new Error('x'), {errorName: 'typeUnconfirmed'})), null, 'not an engine error');
  assert.equal(await nameOf(Object.assign(new Error('transport'), {name: 'SkyComputerUseTransportError'})), null);
  assert.equal(await nameOf('a thrown string'), null);
});

test('cua/errorName is reset per call: a success or an unclassified failure after a refusal publishes null', async () => {
  let next = [];
  const metas = [];
  const vendor = {handleRpc: async () => { const step = next.shift(); if (step instanceof Error) throw step; return step; }};
  const service = createSkyService({loadVendor: async () => vendor, secrets: {read: async label => VALUES[label]}, platform: 'darwin',
    now: () => 0, setResponseMeta: meta => metas.push(meta['cua/errorName'])});
  const click = {type: 'execute', method: 'click', args: [{app: 'a', element_index: 1}]};
  next = [new EngineError('clickUnconfirmed', 'x'), {ok: true}, new EngineError('backgroundClickRefused', 'x'), new Error('unclassified')];
  await rejection(service.handleRpc(click));
  assert.deepEqual(await service.handleRpc(click), {ok: true}, 'the result unchanged');
  await rejection(service.handleRpc(click));
  await rejection(service.handleRpc(click));
  assert.deepEqual(metas, ['clickUnconfirmed', null, 'backgroundClickRefused', null]);
  // A concealed request's failure is the wrapper's own diagnostic, which names its kind in its message: no engine name.
  next = [new EngineError('typeUnconfirmed', 'x', {startedAt: 1})];
  const concealed = await rejection(service.handleRpc(typeText(REF('WORK_PASSWORD'))));
  assert.notEqual(concealed.name, 'SkyComputerUseError');
  assert.equal(metas.at(-1), null);
});

// The whole-branch review's scalpel-3#4: response meta merges by key across a cell's calls, and a substituted call the
// wrapper refuses itself (an unusable reference, a shape it does not expand, no store, a failed read) never reaches the
// service's per-call reset. Its approval provenance is reset first, so a cell ending on such a call does not carry an
// earlier call's approval of another app as its own.
test('a substituted call the wrapper refuses before the service carries no earlier call\'s cua/approval', async () => {
  for (const [label, refused, options] of [
    ['an unusable reference', typeText(REF('lowercase-label')), {}],
    ['a shape it does not expand', paste(REF('WORK_PASSWORD'), {format: 'html'}), {}],
    ['no store', typeText(REF('WORK_PASSWORD')), {secretsUnavailable: 'secrets_disabled'}],
    ['a failed read', typeText(REF('MISSING_LABEL')), {}],
  ]) {
    const merged = {};
    const vendor = {handleRpc: async () => { merged['cua/approval'] = {action: 'accept', answeredBy: 'client'}; return {ok: true}; }};
    const service = createSkyService({loadVendor: async () => vendor, secrets: {read: async name => {
      if (!(name in VALUES)) throw new SecretStoreError('not_found', {key: name});
      return VALUES[name];
    }}, platform: 'darwin', cuaEngine: true, now: () => 0, setResponseMeta: meta => Object.assign(merged, meta), ...options});
    await service.handleRpc({type: 'execute', method: 'click', args: [{app: 'com.example.A', element_index: 1}]});
    assert.equal(merged['cua/approval']?.action, 'accept', `${label}: app A's call was approved`);
    await rejection(service.handleRpc(refused));
    assert.equal(merged['cua/approval'], null, `${label}: the refused call asked nothing`);
  }
});

test('Linux results carry no cua/serviceMs: the separation is the macOS comparisons\'', async () => {
  const {service, metas} = timedHarness({platform: 'linux'});
  await service.handleRpc({type: 'execute', method: 'list_apps', args: []});
  assert.deepEqual(metas, []);
});

// #655: a concealed set_value whose focus fallback took route 4 and was refused after the activation, its restore failed
// too: the engine's record says nothing was entered (the activation is preparation), and the wrapper, which withholds
// the engine's message and with it the restore's notice, says from the value-free `foregroundRestored: false` that the
// user may be left in front of the target app, before its advice to wait and retry. Only cua's engine's record counts.
test('#655: route 4\'s failed restore is said first, ahead of the retry advice, from cua\'s engine\'s record only', async () => {
  const app = '/Applications/Discord.app';
  const still = `Computer Use server error -10016: The user is still interacting with '${app}' or another app: a key or mouse button was pressed while '${app}' was in front for its foreground click, so no pointer event was posted, and that press may have reached '${app}'. Wait 5 seconds and retry.`;
  const stopped = {...NOTHING_POSTED, inputRoute: 4, interruption: {phase: 'inFlight', effects: ['foregroundActivation']}};
  for (const [label, meta, options, leads] of [
    ['restore failed', {...stopped, foregroundRestored: false}, {}, true],
    ['restore took', {...stopped, foregroundRestored: true}, {}, false],
    ['the vendor backend', {...stopped, foregroundRestored: false}, {cuaEngine: false}, false],
  ]) {
    const {service} = harness({answer: () => { const error = new EngineError('userIntervened', still, meta); error.code = -10016; throw error; }, ...options});
    const error = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', label);
    assertValueFree(error);
    if (leads) {
      assert.ok(error.message.startsWith(`cua: ${FOREGROUND_NOT_RESTORED}. `), `${label}: ${error.message}`);
      assert.ok(error.message.indexOf(FOREGROUND_NOT_RESTORED) < error.message.indexOf('wait 5 seconds and retry'), label);
      assert.match(error.message, /nothing was entered/, label);
    } else {
      assert.ok(!error.message.includes(FOREGROUND_NOT_RESTORED), label);
    }
  }
});

// #654: a press by the person while route 4 held the target app in front, after the last idle reading: the engine's
// value-free `foregroundPressedInFront: true` is said first, as the failed restore is; only cua's engine's record counts.
test('#654: a press while the target app was in front is said first, from cua\'s engine\'s record only', async () => {
  const failed = 'Computer Use server error -10005: The mouse events could not be created. A key or mouse button was pressed on this Mac while \'/Applications/Discord.app\' was in front for its click, so that input may have reached it.';
  for (const [label, meta, options, leads] of [
    ['pressed', {...NOTHING_POSTED, inputRoute: 4, foregroundRestored: true, foregroundPressedInFront: true}, {}, true],
    ['not pressed', {...NOTHING_POSTED, inputRoute: 4, foregroundRestored: true, foregroundPressedInFront: false}, {}, false],
    ['the vendor backend', {...NOTHING_POSTED, inputRoute: 4, foregroundPressedInFront: true}, {cuaEngine: false}, false],
  ]) {
    const {service} = harness({answer: () => { const error = new EngineError('eventCreationFailed', failed, meta); error.code = -10005; throw error; }, ...options});
    const error = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
    assert.equal(error.code, 'secret_input_failed', label);
    assertValueFree(error);
    assert.equal(error.message.startsWith(`cua: ${FOREGROUND_PRESSED_IN_FRONT}. `), leads, `${label}: ${error.message}`);
  }
  // A restore that timed out with a press read at its bound: both, the restore's first.
  const both = {...NOTHING_POSTED, inputRoute: 4, foregroundRestored: false, foregroundPressedInFront: true};
  const {service} = harness({answer: () => { const error = new EngineError('foregroundRestoreFailed', failed, both); error.code = -10005; throw error; }});
  const error = await rejection(service.handleRpc(setValue(REF('WORK_PASSWORD'))));
  assert.ok(error.message.startsWith(`cua: ${FOREGROUND_NOT_RESTORED}. ${FOREGROUND_PRESSED_IN_FRONT}. `), error.message);
});
