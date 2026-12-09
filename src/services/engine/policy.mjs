// Policy and approvals of cua's own macOS engine service (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md,
// Design "The service", Policy and approvals; Interfaces, Policy): the vendor's withComputerUsePolicy contract
// (S/targets/mac/computer-use-policy.js; R/A-contract.md §2.6; R/sky-behaviour.md §20) around every app-scoped method:
//
//   1. the response meta's tool surface is reset (no app);
//   2. the input must be an object whose properties are plain data and whose `app` is a non-empty string; it is frozen;
//   3. the app is resolved (the service's `resolve`, the engine's resolve_app); the engine refuses a forbidden app there,
//      and its sentence is raised as the vendor's policy raises its own, a plain Error;
//   4. the tool surface names the resolved bundle (and Chrome's flag);
//   5. a resolved bundle on the forbidden list is refused here too, with the same sentence;
//   6. the approval is asked on every call through nodeRepl.createElicitation, with the vendor's message and meta
//      (`tool_params.app` the resolved bundle id, which the host's per-connection memory keys on and answers repeats
//      from: src/mcp/approval-memory.mjs), and anything but accept fails `Computer Use was not approved to use <app>`,
//      followed by where the refusal came from (notApproved, #216); the answer's provenance is the call's
//      `cua/approval` result meta (approvalMeta);
//   7. the action runs on a frozen copy of the input whose `app` is the resolved path, the bound identity.
//
// The lists are data, below: the forbidden list (password managers and the keychain; system security processes) and
// the risk table (terminals and browsers high, with the subtitle). The engine refuses the same forbidden list on
// resolve_app, on every app-scoped request and on the process an input reaches, from its own copy:
// native/engine/Sources/Engine/Policy.generated.swift, generated from this module by scripts/generate-engine-policy.mjs
// (so an edit to the list changes the engine's build), which test/services-engine-policy.test.mjs regenerates and
// compares.
//
// On Linux the same approval is asked for sky_linux's requests, with no lists: createLinuxPolicy, below.

// Password managers and the keychain: the vendor's list (R/E-helper-catalogue.md §6.1; membership read from the binary's
// string order, an inference). iPhone Mirroring (com.apple.ScreenContinuity) is not on it: the vendor drives that app (its
// own bundle-id constant, an AppInstructions file, a typing gap; R/F-helper-logic.md §6.2), so it is approved as any other.
export const FORBIDDEN = [
  'com.apple.keychainaccess', 'com.apple.Passwords', 'com.1password.1password', 'com.1password.safari', 'com.bitwarden.desktop',
  'com.dashlane.dashlanephonefinal', 'com.lastpass.LastPass', 'com.nordsec.nordpass', 'me.proton.pass.electron', 'me.proton.pass.catalyst',
];
// System security processes (R/E-helper-catalogue.md §6.1), refused with the helper's own sentence.
export const SYSTEM_SECURITY = ['com.apple.UserNotificationCenter', 'com.apple.LocalAuthenticationRemoteService', 'com.apple.SecurityAgent'];
// High risk: terminals, then browsers (R/E-helper-catalogue.md §6.1; Chrome's id, which the binary's string uniquing
// lists elsewhere, included). Chrome for Testing is in no list.
export const HIGH_RISK = [
  'com.apple.Terminal', 'com.googlecode.iterm2', 'dev.warp.Warp-Stable', 'net.kovidgoyal.kitty', 'com.github.wez.wezterm', 'com.mitchellh.ghostty',
  'com.raphaelamorim.rio', 'dev.commandline.waveterm', 'org.alacritty', 'co.zeit.hyper', 'org.tabby',
  'com.apple.Safari', 'com.apple.SafariTechnologyPreview', 'com.openai.atlas', 'com.openai.atlas.alpha', 'com.openai.atlas.beta', 'ai.perplexity.comet',
  'com.brave.Browser', 'com.microsoft.edgemac', 'com.operasoftware.Opera', 'com.vivaldi.Vivaldi', 'company.thebrowser.Browser', 'company.thebrowser.browser',
  'company.thebrowser.dia', 'org.chromium.Chromium', 'org.mozilla.firefox', 'org.mozilla.nightly', 'com.duckduckgo.macos.browser', 'com.google.Chrome',
];
// The vendor's subtitle for a high-risk app, naming Computer Use as every other approval text does (the helper's names
// ChatGPT, its host).
export const RISK_SUBTITLE = 'Allowing Computer Use to use this app introduces new risks, including those related to prompt injection attacks, such as data theft or loss. Carefully monitor Computer Use while it uses this app.';

// Each list's refusal: the sentence before and after the bundle id.
const REFUSALS = [
  {list: 'systemSecurity', ids: SYSTEM_SECURITY, before: 'Computer use actions are not allowed for system security process: ', after: ''},
  {list: 'forbidden', ids: FORBIDDEN, before: 'Computer Use is not allowed to use the app \'', after: '\' for safety reasons.'},
];
const lowered = ids => new Set(ids.map(id => id.toLowerCase()));
const REFUSAL_SETS = REFUSALS.map(refusal => ({...refusal, set: lowered(refusal.ids)}));
const HIGH_RISK_SET = lowered(HIGH_RISK);

// The sentence refusing `bundleIdentifier`, or null when it is on no list (bundle ids compare without case).
export function refusal(bundleIdentifier) {
  if (typeof bundleIdentifier !== 'string') return null;
  const found = REFUSAL_SETS.find(({set}) => set.has(bundleIdentifier.toLowerCase()));
  return found ? `${found.before}${bundleIdentifier}${found.after}` : null;
}

export const riskOf = bundleIdentifier => (typeof bundleIdentifier === 'string' && HIGH_RISK_SET.has(bundleIdentifier.toLowerCase()) ? 'high' : 'low');

// The approval the vendor's policy asks for `target` ({appPath, bundleIdentifier, displayName}) before `toolName`. An
// app without a bundle id is named by its path, so the host's memory still has a key for it. `risk` is the table's
// unless given (Linux has no table: linuxApprovalRequest).
export function approvalRequest({toolName, target, callId, risk = riskOf(target.bundleIdentifier)}) {
  return {
    message: `Allow Computer Use to use "${target.displayName}"?`,
    meta: {
      codex_approval_kind: 'mcp_tool_call', connector_id: 'computer-use', connector_name: 'Computer Use', persist: ['session'], riskLevel: risk,
      ...(risk === 'high' ? {subtitle: RISK_SUBTITLE} : {}), ...(callId ? {tool_call_id: callId} : {}),
      tool_name: toolName, tool_params: {app: target.bundleIdentifier ?? target.appPath},
      tool_params_display: [{name: 'app', display_name: 'App', value: target.displayName}],
    },
  };
}

// Where an approval's answer came from (#216), told only where it can be told reliably. On cua's own REPL host, cua's
// MCP connection stamps every computer-use answer it passes on with `_meta["cua/approval"]` (src/mcp/approval-memory.mjs):
// its opaque id, the runtime generation, the scope and who answered, "memory" (the connection's memory; the client was
// not asked) or "client"; a client cannot claim the memory's answer, since the connection overwrites that key and removes
// the persisted-state mark from a client's content. The stamp is read there and nowhere else. On the vendor's node_repl
// nothing stamps (it gets every answer as before #216) and a client's reply passes through as sent, so neither a stamp
// nor the persisted-state mark (`content.source`) is the connection's word: an answer with the mark may be a remembered
// one or a client's copy, and its provenance is unavailable (null). Without the mark it is the client's: every
// remembered answer carries the mark, the connection's and the vendor host's own store's alike. The mark keeps the
// meaning it had before #216 for the vendor's own code, which reads it from the unaltered reply.
const PERSISTED_STATE_SOURCE = 'computer-use-persisted-state';
export const APPROVAL_META = 'cua/approval';
const ANSWERED_BY = ['memory', 'client'];
const plainRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);
// Whether the policy runs under cua's own host: its trusted worker is configured by cua's own setting
// (CUA_REPL_TRUSTED_SERVICES, which src/repl-host/trusted-worker.mjs cannot start without and src/runtime/launch.mjs
// names only for the own host; the vendor's worker reads NODE_REPL_TRUSTED_SERVICES). A cell cannot set the worker's env.
export const onCuaHost = nodeRepl => typeof nodeRepl?.env?.CUA_REPL_TRUSTED_SERVICES === 'string';
// -> the stamp cua's connection put on `answer` (on cua's host only), or null.
function stampOf(answer, cuaHost) {
  const stamp = cuaHost && plainRecord(answer?._meta) ? answer._meta[APPROVAL_META] : undefined;
  return plainRecord(stamp) && ANSWERED_BY.includes(stamp.answeredBy) ? stamp : null;
}
// -> 'memory', 'client', or null when it cannot be told.
function answeredBy(answer, cuaHost) {
  if (cuaHost) return stampOf(answer, true)?.answeredBy ?? null;
  return plainRecord(answer?.content) && answer.content.source === PERSISTED_STATE_SOURCE ? null : 'client';
}

// The approval's result meta, `cua/approval`, on every app-scoped call that asked (null when none did): the answer's
// action and who gave it (null: unavailable), and on cua's host the connection's id, runtime generation and scope from
// its stamp. Only these fields, each checked; never the answer's content or any other part of the client's reply.
export function approvalMeta(answer, cuaHost = false) {
  const stamp = stampOf(answer, cuaHost);
  const action = ['accept', 'decline', 'cancel'].includes(answer?.action) ? answer.action : null;
  return {
    action, answeredBy: answeredBy(answer, cuaHost),
    connection: typeof stamp?.connection === 'string' && /^[0-9a-f]{1,32}$/.test(stamp.connection) ? stamp.connection : null,
    runtimeGeneration: Number.isSafeInteger(stamp?.runtimeGeneration) && stamp.runtimeGeneration >= 0 ? stamp.runtimeGeneration : null,
    scope: stamp?.scope === 'connection' ? 'connection' : null,
  };
}

// The refusal of an approval answered with anything but accept (#216): the vendor's sentence, then where the answer came
// from, so a refusal is never read as one a person gave, nor a cancel as a decline. A decline the memory answered was
// given earlier on this connection and the client was not asked. A decline or a cancel the client gave is its answer to
// this request; the client may be a person, a hook answering for them, or the client itself (Claude Code 2.1.330 answers
// decline when an Elicitation hook blocks, and cancel when the request is aborted, refused by its own limits or its
// handler fails; docs/evidence/2026-11-23-own-native-engine/gates/216.md). A declined app is remembered for the connection
// and a cancelled one is asked again, as the memory does; neither sentence suggests a way around the answer. A decline
// whose provenance cannot be told (approvalMeta) says only that it was declined. A cancel is always the client's: the
// memory never answers one.
export function notApproved(displayName, answer, cuaHost = false) {
  const refused = `Computer Use was not approved to use ${displayName}`;
  if (answer?.action === 'decline') {
    const by = answeredBy(answer, cuaHost);
    if (by === 'memory') return `${refused}: it was declined earlier on this connection, so it was not asked again.`;
    if (by === 'client') return `${refused}: the client declined the approval request; it is not asked again on this connection.`;
    return `${refused}: the approval request was declined.`;
  }
  if (answer?.action === 'cancel') return `${refused}: the client cancelled the approval request without an answer.`;
  return refused;
}

// The response meta naming the app a call works on (null: none yet), as the vendor's policy sets it.
export function toolSurface(bundleIdentifier) {
  return {
    'codex/toolSurface': {app: bundleIdentifier == null ? null : {appId: bundleIdentifier, kind: 'appId'}, kind: 'computerUse'},
    ...(bundleIdentifier === 'com.google.Chrome' ? {'codex/computerUseChrome': true} : {}),
  };
}

// The call id of the turn metadata (its call_id, else item_id), as the vendor's policy reads it for tool_call_id.
function toolCallId(nodeRepl) {
  let metadata = nodeRepl?.requestMeta?.['x-codex-turn-metadata'];
  if (typeof metadata === 'string') { try { metadata = JSON.parse(metadata); } catch { return undefined; } }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return undefined;
  for (const key of ['call_id', 'item_id']) if (typeof metadata[key] === 'string' && metadata[key].trim()) return metadata[key].trim();
  return undefined;
}

// The vendor policy's input check: a frozen copy of `input`, every property plain data, `app` a non-empty string,
// replaced by `app` when given.
function checkedInput(input, app) {
  if (typeof input !== 'object' || input === null) throw new Error('Computer Use app approval requires an object input');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const given = descriptors.app;
  if (!given || !('value' in given)) throw new Error('Computer Use app approval requires app to be a plain data property');
  if (typeof given.value !== 'string' || given.value.trim() === '') throw new Error('Computer Use app approval requires a non-empty app');
  const copy = {};
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (!('value' in descriptor)) throw new Error(`Computer Use app approval requires ${key} to be a plain data property`);
    Object.defineProperty(copy, key, {configurable: false, enumerable: descriptor.enumerable, writable: false, value: key === 'app' ? (app ?? given.value) : descriptor.value});
  }
  return Object.freeze(copy);
}

function required(nodeRepl, name) {
  if (typeof nodeRepl?.[name] !== 'function') throw new Error(`Computer Use requires nodeRepl.${name}`);
  return nodeRepl[name].bind(nodeRepl);
}

// `nodeRepl` is the trusted worker's (setResponseMeta, requestMeta, createElicitation); `resolve(app)` resolves an app
// string to {appPath, bundleIdentifier, displayName, …} through the engine (the service keeps it per app string).
export function createPolicy({nodeRepl, resolve}) {
  const setMeta = meta => nodeRepl?.setResponseMeta?.(meta);

  async function targetOf(app) {
    try {
      return await resolve(app);
    } catch (error) {
      // The engine's refusal of a forbidden app is the policy's refusal: its bare sentence, as the vendor's policy
      // raises one, not a server error.
      if (error?.name === 'SkyComputerUseError' && error.errorName === 'appNotAllowed') throw new Error(error.message.replace(/^Computer Use server error -?\d+: /, ''));
      throw error;
    }
  }

  // Runs `fn(input with app = the resolved path, target)` once the app is resolved, allowed and approved.
  async function withPolicy(toolName, input, fn) {
    setMeta({...toolSurface(null), [APPROVAL_META]: null});
    const checked = checkedInput(input);
    const createElicitation = required(nodeRepl, 'createElicitation');
    const target = await targetOf(checked.app);
    setMeta(toolSurface(target.bundleIdentifier));
    const refused = refusal(target.bundleIdentifier);
    if (refused) throw new Error(refused);
    const answer = await createElicitation(approvalRequest({toolName, target, callId: toolCallId(nodeRepl)}));
    setMeta({[APPROVAL_META]: approvalMeta(answer, onCuaHost(nodeRepl))});
    if (answer?.action !== 'accept') throw new Error(notApproved(target.displayName, answer, onCuaHost(nodeRepl)));
    return fn(checkedInput(checked, target.appPath), target);
  }

  return {withPolicy};
}

// ---------------------------------------------------------------------------------------------------------------------
// Linux (the Design's "The service", Policy and approvals, its Linux sentence; Decision Log "M3 pre-flight" item 4):
// sky_linux, the Linux engine until #171, is approved through the same elicitation, asked by the trusted sky wrapper
// (src/services/sky.mjs) before a request reaches it, and remembered per connection by the supervisor's approval memory
// as on macOS. The key is the app a request reaches:
// - a method that reads or drives one window: the app sky_linux itself lists for that window's id (list_windows), never
//   the `app` the request carries, so a window object cannot borrow another app's approval (macOS resolves the app
//   through the engine for the same reason);
// - launch_app: the app id it launches (the launched window's first action then asks for its own app, a second key);
// - input that names no window (absent or null, which sky_linux reads as desktop-wide input), move_relative (which takes
//   none) and a drag handle's start (desktop coordinates): the whole desktop, one key of its own.
// Listing (list_apps, list_windows), the desktop screenshot (get_screenshot) and releasing a clipboard handle reach no app
// and ask nothing; so do a drag handle's moves and end, which sky_linux refuses unless the start (approved) made it. Any
// other method is the vendor's to refuse. The policy asks and never forbids: the forbidden list and the risk table above
// are macOS bundle ids, and a Linux list would be content with no source; if one is wanted it is #171's (cua's own Linux
// engine). Every Linux approval is low risk.
export const LINUX_WINDOW_METHODS = Object.freeze(['get_window_state', 'click', 'press_key', 'type_text', 'scroll', 'drag', 'move',
  'perform_secondary_action', 'activate_window', 'key_down', 'key_up', 'clipboard_read', 'clipboard_write']);
const WINDOW_METHODS = new Set(LINUX_WINDOW_METHODS);
// The desktop's key and its name in the message: no window app is spelt with parentheses (a desktop file id or an X11
// class), so the key cannot be a window's.
export const DESKTOP_APPROVAL = Object.freeze({key: '(desktop)', display: 'the whole desktop'});

// The Linux approval for `key` (the app, or the desktop's key) named `display`: the macOS request with no risk table.
export function linuxApprovalRequest({toolName, key, display, callId}) {
  return approvalRequest({toolName, target: {bundleIdentifier: key, displayName: display}, callId, risk: 'low'});
}

const isPositiveId = value => Number.isSafeInteger(value) && value > 0;
const plainObject = value => typeof value === 'object' && value !== null && !Array.isArray(value);
const NO_INPUT = 'Computer Use app approval requires an object input';
const NO_WINDOW = 'Computer Use app approval requires a window from listWindows()';
const NO_APP = 'Computer Use app approval requires a non-empty app';

// `nodeRepl` is the trusted worker's (createElicitation, requestMeta); `listWindows()` answers sky_linux's list_windows.
// `approve(request, method)` resolves once `request` (method `method`, the key the vendor looks it up by) needs no
// approval or was accepted, and throws otherwise.
export function createLinuxPolicy({nodeRepl, listWindows}) {
  const desktop = toolName => ({toolName, key: DESKTOP_APPROVAL.key, display: DESKTOP_APPROVAL.display});

  async function windowApp(toolName, window) {
    if (!plainObject(window) || !isPositiveId(window.id)) throw new Error(NO_WINDOW);
    const listed = (await listWindows())?.find?.(candidate => candidate?.id === window.id);
    if (!listed) throw new Error(`Window ${window.id} is unavailable.`);
    if (typeof listed.app !== 'string' || !listed.app.trim()) throw new Error(`Window ${window.id} names no app to approve.`);
    return {toolName, key: listed.app, display: listed.app};
  }

  // The approval `request` needs, or null.
  async function scopeOf(request, method) {
    if (request?.type === 'drag_start') return desktop('drag_handle');
    if (request?.type !== 'execute') return null;
    const input = Array.isArray(request.args) ? request.args[0] : undefined;
    if (method === 'move_relative') return desktop(method);
    if (method === 'launch_app') {
      if (!plainObject(input)) throw new Error(NO_INPUT);
      if (typeof input.app !== 'string' || !input.app.trim()) throw new Error(NO_APP);
      return {toolName: method, key: input.app, display: input.app};
    }
    if (!WINDOW_METHODS.has(method)) return null;
    if (!plainObject(input)) throw new Error(NO_INPUT);
    return input.window == null ? desktop(method) : windowApp(method, input.window);
  }

  async function approve(request, method) {
    nodeRepl?.setResponseMeta?.({[APPROVAL_META]: null});
    const scope = await scopeOf(request, method);
    if (!scope) return;
    const createElicitation = required(nodeRepl, 'createElicitation');
    const answer = await createElicitation(linuxApprovalRequest({...scope, callId: toolCallId(nodeRepl)}));
    nodeRepl?.setResponseMeta?.({[APPROVAL_META]: approvalMeta(answer, onCuaHost(nodeRepl))});
    if (answer?.action !== 'accept') throw new Error(notApproved(scope.display, answer, onCuaHost(nodeRepl)));
  }

  return {approve};
}

// ---------------------------------------------------------------------------------------------------------------------
// The engine's copy.

export const SWIFT_POLICY_FILE = 'native/engine/Sources/Engine/Policy.generated.swift';

// A Swift string literal's body for `text` (plain text only: the lists and sentences carry no control characters).
function swiftLiteral(text) {
  if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error(`no control characters in the engine's policy: ${JSON.stringify(text)}`);
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

// The Swift source of native/engine/Sources/Engine/Policy.generated.swift.
export function swiftPolicySource() {
  const set = ids => ids.map(id => `    "${swiftLiteral(id.toLowerCase())}",\n`).join('');
  const check = REFUSALS.map(({list, before, after}) => `    if ${list}.contains(id) {
      throw EngineError(.appNotAllowed, "${swiftLiteral(before)}\\(bundleIdentifier!)${swiftLiteral(after)}")
    }
`).join('');
  return `// Generated by scripts/generate-engine-policy.mjs from src/services/engine/policy.mjs, the one copy of the forbidden list
// (the spec's Interfaces, Policy). Do not edit: change the list there and regenerate; test/services-engine-policy.test.mjs
// fails while this file differs from what policy.mjs generates.
import Foundation

// The engine's copy of the forbidden list (the spec's Design, "Socket and peer check" and "The service", Policy): the
// engine refuses these on resolve_app, on every app-scoped request and on the process an input reaches, whoever the
// client is.
enum Policy {
  /// System security processes, refused with the helper's own sentence.
  static let systemSecurity: Set<String> = [
${set(SYSTEM_SECURITY)}  ]

  /// Password managers and the keychain.
  static let forbidden: Set<String> = [
${set(FORBIDDEN)}  ]

  /// Throws \`appNotAllowed\` when \`bundleIdentifier\` is on either list (bundle ids compare without case).
  static func check(_ bundleIdentifier: String?) throws {
    guard let id = bundleIdentifier?.lowercased() else { return }
${check}  }
}
`;
}
