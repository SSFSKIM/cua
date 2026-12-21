// What the model sees of the server: the four-tool surface (five with the browser surface, which adds profiles_list),
// server instructions with host notes for the enabled surfaces, and the result rewrites the proxy applies (image MIME
// correction, token-bearing URL redaction). Pure functions; the server applies them to relayed messages.
import {isAbsolute} from 'node:path';
import {fail} from '../runtime/errors.mjs';
import {belowMinimum} from '../services/engine/client.mjs';
import {labelLargeImages, SETTING} from './image-size.mjs';

const SURFACES = ['computer', 'browser'];

// CUA_SHIM_SURFACES: computer (the default), browser, or both (comma-separated, any order), in canonical order.
export function surfacesFrom(value = 'computer') {
  const named = value.split(',').map(s => s.trim());
  if (!named.length || !named.every(s => SURFACES.includes(s)) || new Set(named).size !== named.length)
    fail('invalid_setting', 'CUA_SHIM_SURFACES must be computer, browser or computer,browser');
  return SURFACES.filter(s => named.includes(s));
}

// The CUA_REPL_HOST the caller set: null when unset or empty (each connection then resolves its REPL host,
// src/runtime/launch.mjs replHostFor), else exactly `cua` or `vendor`.
export function replHostFrom(env) {
  const value = env.CUA_REPL_HOST;
  if (value === undefined || value === '') return null;
  if (value !== 'cua' && value !== 'vendor') fail('invalid_setting', 'CUA_REPL_HOST must be cua or vendor');
  return value;
}

// The CUA_NODE the caller set: null when unset or empty (the own REPL host's Node is then the node running cua or the
// first on PATH, src/runtime/launch.mjs ownHostNode), else an absolute path, which is all a value is checked for here.
export function cuaNodeFrom(env) {
  const value = env.CUA_NODE;
  if (value === undefined || value === '') return null;
  if (!isAbsolute(value)) fail('invalid_setting', 'CUA_NODE must be the absolute path of a Node executable');
  return value;
}

// The host settings serve validates before any connection (server.mjs settingsFrom): an install's account of what a
// session gets (install.mjs installMacosEngine) validates them the same way, so it never reports a session serve refuses.
export function hostSettingsFrom(env) {
  return {replHost: replHostFrom(env), cuaNode: cuaNodeFrom(env)};
}

// Upstream tools passed through with their own description and schema. turn_ended (completion is server-owned) and
// js_add_node_module_dir (it would widen what model code can import) stay private. Their search hints name the
// platform the computer surface drives (`os`: macos, or linux on Linux).
const PASSED_THROUGH = new Map([
  ['js', os => `control ${os} apps through their gui (computer use): click, type, read the screen, screenshot`],
  ['js_reset', os => `reset the computer-use session for ${os} gui control`],
]);
// Search hints when the browser surface is on (alone, or with computer use).
// With a MAWS backend configured (`maws`) the in-app browser comes first: tool search matches on this text, and an agent
// that finds js by it never reads profiles_list (#368).
const BROWSER_HINTS = {
  browser: {js: ({maws}) => `operate ${maws ? 'this session\'s MAWS in-app browser and ' : ''}the user's chrome browser profiles: open tabs, read pages, fill forms, screenshot`, js_reset: () => 'reset the browser-use session'},
  both: {js: ({os, maws}) => maws ? `control ${os} apps, this session's MAWS in-app browser and the user's chrome profiles: click, type, fill forms, read, screenshot`
    : `control ${os} apps and the user's chrome browser profiles: click, type, fill forms, read, screenshot`, js_reset: () => 'reset the computer-use and browser-use session'},
};
const hintOs = platform => platform === 'linux' ? 'linux' : 'macos';

const NO_ARGUMENTS = {type: 'object', properties: {}, additionalProperties: false};

export const END_TASK_TOOL = {
  name: 'end_task',
  description: 'Finish the current computer-use task on this connection. Call it once the GUI work is done: it waits '
    + 'up to 5 s for running JavaScript to settle, then has the runtime complete the task. Returns status "ended", or '
    + '"noop" when no task is open. An error means completion could not be confirmed: the runtime is stopped, native '
    + 'cleanup is unconfirmed, and this connection accepts no more work.',
  inputSchema: NO_ARGUMENTS,
  annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false},
  _meta: {'anthropic/searchHint': 'finish end complete the current macos gui computer-use task'},
};
const LINUX_END_TASK_TOOL = {...END_TASK_TOOL, _meta: {'anthropic/searchHint': 'finish end complete the current linux gui computer-use task'}};

export const SECRETS_LIST_TOOL = {
  name: 'secrets_list',
  description: 'List the keys of the secrets the user stored for computer-use input (with /secret KEY in Claude Code or '
    + '`cua secrets set KEY`), for this project or for every project, never their values. A key stored for the project '
    + 'is used in place of a global one of the same name. Returns status "ok" with labels (the keys), or status "unavailable"/"error" '
    + 'with a code when secret storage cannot be used on this connection. To enter a secret the user has authorized, pass exactly "{{secret:<label>}}" '
    + 'as the whole text of typeText or paste, or the whole value of setValue: the stored value is substituted outside '
    + 'your code and never returned. Anywhere else the marker is not expanded. Once entered, the value is in the app like '
    + 'any typed text: a field that does not mask its input shows it in your later screenshots and observations, so enter '
    + 'a secret only into a field that masks it, such as a password field, which still shows its length on screen (one '
    + 'mask character per character).',
  inputSchema: NO_ARGUMENTS,
  annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false},
  _meta: {'anthropic/searchHint': 'list stored secret credential labels for computer-use typing'},
};

// With the browser surface, secret references also work as the whole value of a Chrome tab's locator.fill.
const SECRETS_LIST_BROWSER_TOOL = {
  ...SECRETS_LIST_TOOL,
  description: SECRETS_LIST_TOOL.description.replace('or the whole value of setValue:', 'or the whole value of setValue or of a Chrome tab\'s locator.fill:'),
};

// On Linux setValue does not exist (the vendor's Linux client sends paste as type_text), so the reference is taught
// for typeText and paste only.
const withoutSetValue = tool => ({...tool, description: tool.description.replace('the whole value of setValue or of', 'the whole value of').replace(', or the whole value of setValue', '')});
const LINUX_SECRETS_LIST_TOOL = withoutSetValue(SECRETS_LIST_TOOL);
const LINUX_SECRETS_LIST_BROWSER_TOOL = withoutSetValue(SECRETS_LIST_BROWSER_TOOL);

// The rules: what the vendor's API document leaves out, in rules an agent can follow. Several come from the first
// real-use run (docs/evidence/2026-10-05-homework-1b-dogfooding.md, issue #23): end_task was never called, calls ran in
// parallel, inputs were repeated against an unchanged state, and fixed waits stood in for readiness checks. Claude Code
// caps the server instructions, the vendor's own included, at 2,048 characters, so they carry only the rules for every
// call on every surface (issue #73). A surface's own rules live in the description of the tool they govern: the Chrome
// rules in profiles_list's (the call before any Chrome work), the computer rules in js's, the device rule in
// devices_use's. Claude Code caps each description at 2,048 characters too, keeping the head, so cua's go first.

// The Chrome rules. A failed selection sends the agent back to profiles_list: the REPL client's own error for an id
// that is not live ("The Chrome instance is unavailable.") is raised inside the REPL, where cua cannot see it, while
// profiles_list names a stale binding. Which profile is meant stays the user's call (the dogfood agent bound one
// itself from tab contents). A tab's screenshot comes no larger than a model is shown it and tab.cua's points are its
// pixels (#679, src/browser-service/screenshot-limit.mjs), as on cua's macOS engine. The budget and evaluate lines are
// cua's browser service's (docs/doperpowers/specs/2026-10-13-own-browser-service-design.md): it takes a caller's
// timeoutMs up to 120 s for each
// phase of a call (finding the element, then acting and the load it starts: src/browser-service/actions.mjs) and runs
// evaluate in the page's main world, sent once. A cell timeout resets the kernel, losing the tab handle.
const SERVICE_RULES = [
  '- Locator actions, waits and evaluate take timeoutMs per phase (finding the element, then acting): 3 s by default, at most 120 s, 0 is one attempt; give the js call a timeout_ms covering every call it awaits.',
  '- evaluate runs in the page like its own scripts (DOM, fetch, cookies, navigation) and is sent once: after a timeout or navigation it may have run, so check the page before running it again.',
];
const SELECT_RULE = '- Give cua.getBrowser({extensionInstanceId}) only an id profiles_list returned for the profile the user means; if that fails, call profiles_list again. Never pick or bind a profile for the user.';
const BROWSER_RULES = [
  SELECT_RULE,
  '- Chrome tabs are DOM-only: tab.playwright locators, not native input; press keys on a focusable element, never a frame body; tab.cua.type pastes; tab.cua coordinates are the given screenshot\'s pixels.',
  ...SERVICE_RULES,
  '- createBrowserTab can take 60 s (js timeout_ms of at least 60000); after a timeout a tab may still have opened: tell the user, don\'t retry. In a one-window profile, closing your tab or end_task unloads it; mark a tab handoff to keep it.',
];

const PROFILES_LIST_HEAD = 'List the Chrome profiles the user registered for browser use, by key, with whether each is ready and, '
  + 'when ready, its extensionInstanceId; a profile that is not ready says why, and no other profile stands in for it. '
  + 'Call it before any Chrome work, and drive Chrome by these rules:';
export const PROFILES_LIST_TOOL = {
  name: 'profiles_list',
  description: [PROFILES_LIST_HEAD, ...BROWSER_RULES].join('\n'),
  inputSchema: NO_ARGUMENTS,
  annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false},
  _meta: {'anthropic/searchHint': 'list registered chrome browser profiles for browser use'},
};
// Inside MAWS (a MAWS backend configured, docs/doperpowers/specs/2026-10-08-maws-in-app-browser-design.md): the in-app
// browser (key maws, listed first) is what cua.getBrowser() with no id selects, so the first rule's "never pick" gives
// way to the owner's default: the in-app browser, a Chrome profile only when the user names one.
const MAWS_RULE = '- In MAWS: cua.getBrowser() with no id is this session\'s in-app browser (key maws). Use a Chrome profile only when the user names one.';
// The same rule in js's own rules, which an agent reads without ever loading profiles_list (#368). The no-call
// exemption names the in-app browser and comes before the Chrome sentence, so it cannot be read as covering Chrome.
// It also names the browsers cua serves here (#493): profiles_list's keys select a browser as its ids do, and the
// vendor host's own text (below, not cua's to edit) offers an "iab" browser and its visible option, which MAWS lacks.
const JS_MAWS_RULE = '- In MAWS: cua.getBrowser() with no id is this session\'s in-app browser (key maws); its tabs show in the session\'s Browser panel, which the user watches. Use it for any page; it needs no profiles_list call. Where a browser id goes, "maws" or another profiles_list key works too; there is no "iab" browser, and visible does not apply: leave it out. Use a Chrome profile only when the user names one, and then follow profiles_list\'s rules.';
function profilesListTool(inAppBrowser) {
  const [select, ...rest] = BROWSER_RULES;
  const rules = inAppBrowser ? [select.replace(' Never pick or bind a profile for the user.', ''), MAWS_RULE, ...rest] : [select, ...rest];
  return {...PROFILES_LIST_TOOL, description: [PROFILES_LIST_HEAD, ...rules].join('\n')};
}

// The device tools (Phase G, stdio connections only): the connection's target, `local` or a registered device
// (src/remote/devices.mjs), which every other tool then drives (src/mcp/target.mjs).
export const DEVICES_LIST_TOOL = {
  name: 'devices_list',
  description: 'List the machines this server can drive: "local" (this one) and each registered remote device, with its '
    + 'status (online, offline, locked or unauthorized; a code says more) and which one the tools drive now (current). '
    + 'Asking never opens a session on a device.',
  inputSchema: NO_ARGUMENTS,
  annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true},
  _meta: {'anthropic/searchHint': 'list remote devices: other macs or linux machines this computer use can control'},
};

// A device's surface rules are in its own tool descriptions, which the client never lists (it lists this server's), so
// switching returns them beside the device's host notes.
export const DEVICES_USE_TOOL = {
  name: 'devices_use',
  description: 'Switch every tool of this server (js, js_reset, end_task, secrets_list, profiles_list) to another machine: '
    + 'a device name from devices_list, or "local" for this one. Refused with task_open while a task is open: call '
    + 'end_task first. Switching to a device opens a session there and returns that machine\'s host notes (hostNotes) '
    + 'and its own js and profiles_list descriptions (tools): while it is the target, follow those instead of this '
    + 'server\'s. Its REPL starts empty. Switching away ends the device\'s session.',
  inputSchema: {type: 'object', properties: {device: {type: 'string', description: 'A device name from devices_list, or "local".'}}, required: ['device'], additionalProperties: false},
  annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true},
  _meta: {'anthropic/searchHint': 'switch computer use to a remote device: another mac or linux machine'},
};

export const LOCAL_TOOLS = new Set([END_TASK_TOOL.name, SECRETS_LIST_TOOL.name, PROFILES_LIST_TOOL.name]);
export const WORK_TOOLS = new Set(PASSED_THROUGH.keys());
export const DEVICE_TOOLS = new Set([DEVICES_LIST_TOOL.name, DEVICES_USE_TOOL.name]);

// The server instructions' notes: the rules for every call on every surface.
const TITLE = 'Host notes:';
const COMPUTER_HEAD = '- Use when a macOS app\'s GUI is the only way; the first successful js call returns the API docs.';
const LINUX_COMPUTER_HEAD = '- Use when a Linux app\'s GUI is the only way; the first successful js call returns the API docs.';
const BROWSER_HEAD = '- Use for the user\'s existing Chrome profiles when no API or skill fits; the first successful js call returns the API docs.';
// The store is a plain directory. Under scoped and default cua's sandbox denies it to the cells' kernel (a read fails
// with EPERM or EACCES) while the trusted worker, which substitutes from it, still reads it (#115); under disabled any
// cell can read it. The rule keeps the agent on the reference either way. It names the store's root, so it covers the
// projects' directories beneath it (the project tier) as well.
const SECRETS_NOTE = '- Never read ~/.config/claude-secrets; type secrets as {{secret:KEY}}.';
const GENERAL_NOTES = [
  '- Call end_task as soon as the task is done, before your final reply. An error spends the connection: report it.',
  '- One controller per task, one js call at a time. timeout_ms bounds running JavaScript. Cancelling does not end it or prove cleanup.',
  '- Observe, act, verify: a call returning is not success. If the state is unchanged, stop and find out why rather than repeat.',
  '- Batch deterministic steps. Wait for a visible readiness condition in a bounded poll, not a fixed delay.',
  SECRETS_NOTE,
  '- Each tool\'s description carries the rules for its surface: follow them as these.',
];
// Both platforms ask per app (on Linux since #117 M3: a window's app, src/services/engine/policy.mjs; the Linux js rules
// say what is keyed how).
const APPROVAL_NOTE = '- Apps ask for approval once per connection; report a declined app, don\'t retry.';
// The person's windows stay where they are (#200): the 10-23 raises were agents raising or activating apps to reach a
// covered window. On the computer surfaces, beside the approval rule; not in the first-call document, which keeps the
// facade's parity with the vendor's.
const WINDOWS_NOTE = '- Leave the person\'s windows as they are: unless asked, don\'t raise, activate, hide or unhide an app to reach a covered or background window; say what is in the way instead.';
// With the device tools (a stdio connection), last.
const DEVICES_NOTE = '- devices_use moves every tool to that machine, under the notes and descriptions it returns; end_task first.';

export const DEFAULT_HOST_NOTES = [TITLE, COMPUTER_HEAD, ...GENERAL_NOTES, APPROVAL_NOTE, WINDOWS_NOTE].join('\n');
export const LINUX_HOST_NOTES = [TITLE, LINUX_COMPUTER_HEAD, ...GENERAL_NOTES, APPROVAL_NOTE, WINDOWS_NOTE].join('\n');

// The notes for the enabled surfaces on `platform` (the host's by default), with the devices rule where the device
// tools exist.
// With a MAWS backend configured (`inAppBrowser`) and the browser surface on, the MAWS rule follows the head (#368).
export function hostNotesFor(surfaces, {platform = process.platform, devices = false, feedbackDir, inAppBrowser = false} = {}) {
  const notes = !surfaces.includes('computer') ? [TITLE, BROWSER_HEAD, ...GENERAL_NOTES].join('\n')
    : platform === 'linux' ? LINUX_HOST_NOTES : DEFAULT_HOST_NOTES;
  const [title, head, ...rest] = notes.split('\n');
  const named = inAppBrowser && surfaces.includes('browser') ? [title, head, MAWS_RULE, ...rest].join('\n') : notes;
  return withFeedbackNote([named, ...(devices ? [DEVICES_NOTE] : [])].join('\n'), feedbackDir);
}

// Feedback belongs to the agent's client, even while the tools drive a remote device.
export function withFeedbackNote(notes, feedbackDir) {
  // Unsupported path controls must not become additional host-instruction lines.
  if (!feedbackDir || /[\x00-\x1f\x7f]/.test(feedbackDir)) return notes;
  return [notes, `- Before your final reply, file feedback on cua_repl in ${JSON.stringify(feedbackDir)} on the client: problems, friction, overall experience, features you wished for; one Markdown file per task, problems first.`].filter(Boolean).join('\n');
}

// cua's rules for js, ahead of the vendor's description (whose tail Claude Code may cut at 2,048 characters): the
// computer rules by platform and, with the browser surface, a pointer to profiles_list's rules, which the agent has
// read by then (only that tool hands out a profile's id).
//
// On Linux (Phase F) they differ where the vendor's Linux target does: apps are bound by X11 window, key names are X
// keysyms, setValue and selectText do not exist and paste types. Approvals (#117 M3, replacing Phase F's allow-all;
// docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Policy and approvals, whose friction the plugin's
// Elicitation hook removes) are asked by the trusted wrapper per app: a window's app as listWindows() names it,
// launch_app's id (so a launch and the first action on its window are two apps), and the whole desktop for input that
// names no window. Approval is consent, not confinement: under CUA_SHIM_SANDBOX=disabled a cell can talk to X directly
// (DISPLAY and XAUTHORITY reach the runtime; since #115 a confined cell has no socket to reach X with). Text input was
// F2's measurement of the vendor's helper on Ubuntu 24.04 arm64 (docs/evidence/2026-10-06-linux-acceptance.md): its
// typeText and paste inserted through AT-SPI and crashed the GTK3 editors gedit and mousepad, while pressKey typed;
// cua's engine, the only one on Linux since cua 0.30.0, has its own text rule (below).
const JS_TITLE = 'Host rules (cua), before the documentation below:';
// On macOS the text rule follows the engine (#117 M4; the own native engine spec's "Input" and
// "Install, signing and permissions"). cua's typeText keys what a reliably read Latin layout can, sends the rest as
// Unicode and Return, and pastes under any other input source (native/engine Routes.swift textRoute), so the vendor's
// workaround is not needed. A {{secret:…}} is never pasted, and is keyed only under a Latin layout the engine reads
// reliably (Routes.swift textRoute; otherwise concealedInputUnavailable, nothing entered), so setValue comes first and
// saying so up front saves the refused call. A missing grant fails permissionsPending, whose name the model never sees:
// the trusted worker forwards only the message, "Computer Use server error -10014: cua Engine needs <pane>: …" with
// the by-hand steps (native/engine Permissions.swift), so the rule quotes that sentence's start and makes the steps the
// user's to take, since a model driving the Mac could otherwise open System Settings itself. The budget is tight: with the computer surface
// alone the runtime's js description is 1,511 characters and Claude Code cuts at 2,048, which leaves cua's engine about
// 200 characters for its lines (test/mcp-browser-surface.test.mjs checks it).
//
// Coordinates (#657): Claude Code shows an image over 2000 px a side smaller, and the model API resizes one over its
// visual-token budget; a click takes the pixels of the image the engine returned. cua's engine returns screenshots no
// larger than both allow (native/engine Config.swift `ScreenshotLimit`), so on it the pixels the model reads are the
// click's, except for a model before Claude 4.7, whose smaller budget the setting `standard` fits: the only engine rule
// that names it, at the cost of #117 M4's "typeText enters any text under any input source", which the budget could not
// also hold (cua's first-call documentation says the same of typeText). The vendor's engine keeps its full-size pixels,
// which the proxy labels after an image larger than a model reads whole (./image-size.mjs).
const macosComputerRules = (coordinates, engineRules) => [
  `- Prefer ${coordinates}; role names are in the system language.`,
  '- Drop a quit app\'s handle: getAXState() relaunches it.',
  ...engineRules,
  '- If REPL state is confused, js_reset and rebind; never also use osascript.',
];
const FULL_SIZE_COORDINATES = 'coordinates are the screenshot\'s full-size pixels (scale what you read by full ÷ shown size)';
const CUA_ENGINE_RULES = [
  '- A {{secret:KEY}}: setValue, or typeText under a Latin layout; never paste.',
  '- "cua Engine needs …": the user grants it, not you; then retry.',
];
const COMPUTER_RULES = {
  vendor: macosComputerRules(`accessibility element indexes; ${FULL_SIZE_COORDINATES}`,
    ['- typeText drops characters the layout cannot key (emoji); paste those and multiline text.']),
  cua: macosComputerRules('element indexes; coordinates are the given screenshot\'s pixels', [
    `- Model before Claude 4.7? Set ${SETTING}.`,
    ...CUA_ENGINE_RULES,
  ]),
  // cua's engine before it capped its screenshots (SCREENSHOT_CAP_ENGINE): the full-size rule, its own rules otherwise.
  cuaUncapped: macosComputerRules(`accessibility element indexes; ${FULL_SIZE_COORDINATES}`, CUA_ENGINE_RULES),
};
// The first engine version that fits its screenshots under `screenshotLimit` (#657, native/engine Version.swift).
export const SCREENSHOT_CAP_ENGINE = '0.4.8';
// The Linux text rule F2 measured (above) was the vendor engine's, which cua 0.30.0 retired on Linux (#171 M6b). With
// cua's own Linux engine (#171; its spec's Decision Log, M5 pre-flight) the same calls insert exact text through one
// verified paste, and an app that ignores background input is refused on a shared desktop with nothing sent ("<App>
// does not accept background input; ..."), so a Linux computer session's rules are cua's, whatever `engine` is passed.
const LINUX_COMPUTER_RULES = [
  '- Bind by window: cua.getApp({windowId}) with an id from listWindows(); if REPL state is confused, js_reset and rebind.',
  '- setValue and selectText do not exist; paste types like typeText.',
  '- typeText and paste insert exact text, Unicode and newlines included; pressKey takes X keysyms (minus, space).',
  '- "does not accept background input": nothing was sent, since this desktop is shared; use the element\'s action, or tell the user.',
  `- Prefer accessibility element indexes; ${FULL_SIZE_COORDINATES}.`,
  '- Approval is per app: a window\'s app as listWindows() names it, launch_app\'s id, and the whole desktop for input without a window.',
];
const BROWSER_POINTER = '- Chrome: follow the rules in profiles_list\'s description (DOM-only tabs, coordinates in the given screenshot\'s pixels, per-phase budgets up to 120 s, evaluate in the page, slow createBrowserTab).';

// `engine`: the native engine the connection selected (launch.mjs nativeEngineFor's `engine`), which decides the
// engine's rules above on macOS; any other value, or none, keeps the vendor's there. Linux has cua's alone.
// `engineVersion`: the approved cua engine's version (launch.mjs's selection `app.engineVersion`); one older than
// SCREENSHOT_CAP_ENGINE still returns full-size screenshots, so its coordinate rule is the full-size one. None: current.
export function jsRulesFor(surfaces, {platform = process.platform, engine, engineVersion = null, inAppBrowser = false} = {}) {
  const macos = engine !== 'cua' ? 'vendor' : engineVersion && belowMinimum(engineVersion, SCREENSHOT_CAP_ENGINE) ? 'cuaUncapped' : 'cua';
  const computer = !surfaces.includes('computer') ? [] : platform === 'linux' ? LINUX_COMPUTER_RULES : COMPUTER_RULES[macos];
  return [JS_TITLE, ...computer, ...(surfaces.includes('browser') ? [...(inAppBrowser ? [JS_MAWS_RULE] : []), BROWSER_POINTER] : [])].join('\n');
}

// A model-visible profile entry: key and readiness, the instance id when bound, the reason when not ready. Never the
// Chrome directory (the text guidance names it where the user has to act in that profile).
export const profileView = ({key, ready, reason, extensionInstanceId}) => ({key, ready, ...(extensionInstanceId && ready ? {extensionInstanceId} : {}), ...(reason ? {reason} : {})});

export function withHostNotes(instructions, hostNotes) {
  return [instructions, hostNotes].filter(Boolean).join('\n\n');
}

const hintFor = (name, surfaces, platform, maws) => (!surfaces.includes('browser') ? PASSED_THROUGH.get(name)(hintOs(platform))
  : BROWSER_HINTS[surfaces.includes('computer') ? 'both' : 'browser'][name]({os: hintOs(platform), maws}));

// `inAppBrowser`: a MAWS backend is configured (profiles_list's description, js's hint and rules say so). `engine`: as
// jsRulesFor's.
export function modelTools(upstreamTools, {surfaces = ['computer'], platform = process.platform, devices = false, inAppBrowser = false, engine, engineVersion} = {}) {
  const jsRules = jsRulesFor(surfaces, {platform, engine, engineVersion, inAppBrowser});
  const passed = (Array.isArray(upstreamTools) ? upstreamTools : [])
    .filter(tool => PASSED_THROUGH.has(tool.name))
    .map(tool => ({
      ...tool,
      ...(tool.name === 'js' ? {description: [jsRules, tool.description].filter(Boolean).join('\n\n')} : {}),
      _meta: {...(tool._meta ?? {}), 'anthropic/searchHint': hintFor(tool.name, surfaces, platform, inAppBrowser && surfaces.includes('browser'))},
    }));
  const linux = platform === 'linux';
  const endTask = linux ? LINUX_END_TASK_TOOL : END_TASK_TOOL;
  const local = surfaces.includes('browser')
    ? [...passed, endTask, linux ? LINUX_SECRETS_LIST_BROWSER_TOOL : SECRETS_LIST_BROWSER_TOOL, profilesListTool(inAppBrowser)]
    : [...passed, endTask, linux ? LINUX_SECRETS_LIST_TOOL : SECRETS_LIST_TOOL];
  return devices ? [...local, DEVICES_LIST_TOOL, DEVICES_USE_TOOL] : local;
}

// node_repl labels JPEG screenshots image/png; the bytes say what they are.
const MAGIC = [['/9j/', 'image/jpeg'], ['iVBOR', 'image/png'], ['R0lGOD', 'image/gif'], ['UklGR', 'image/webp']];
function sniff(item) {
  if (item?.type !== 'image' || typeof item.data !== 'string') return item;
  const hit = MAGIC.find(([magic]) => item.data.startsWith(magic));
  return hit && hit[1] !== item.mimeType ? {...item, mimeType: hit[1]} : item;
}

// The MIME type corrected, and an image larger than a model reads whole labelled with its size (./image-size.mjs, #657).
export function correctImages(result) {
  return Array.isArray(result?.content) ? {...result, content: labelLargeImages(result.content.map(sniff))} : result;
}

// Token-bearing URLs in js/js_reset results (issue #24): a page or tab inventory can carry a credential the agent has
// no use for, and a tool result stays in the client's transcript. The value of a query or fragment parameter named
// like a token, key or secret (its decoded name's last word is token, key, secret or apikey, so access_token, apiKey,
// client_secret, X-Refresh-Token; not monkey, keyword or tokens_left) becomes <redacted>, raw or URL-encoded, also
// inside a redirect parameter: a parameter start is recognized at the start of a string or after a non-space character
// (so `int &key=v;` in source text is not one), and a non-secret value is scanned on rather than skipped. A value runs
// to the next delimiter of its URL or a closing bracket it did not open, less trailing `}`, `,` or `.`. Every parameter
// value of the Playwright MCP extension's connect URL (chrome-extension://<id>/connect.html?mcpRelayUrl=…&token=…) and
// the path of its loopback relay URL are redacted too. Text content and structured content only; images, _meta and
// requests are untouched. This is the only output filtering cua does.
const REDACTED = '<redacted>';
const SECRET_WORDS = new Set(['token', 'key', 'secret', 'apikey']);
const decodeOnce = name => { try { return decodeURIComponent(name); } catch { return name; } };
// Twice: a name inside an encoded redirect carries its own escapes encoded again (%2574oken is token).
const decoded = name => decodeOnce(decodeOnce(name));
const secretName = name => SECRET_WORDS.has(decoded(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).at(-1));
// A parameter start: a raw or encoded ?, & or # at the start of a string or after a non-space character, a name (percent escapes allowed, except the
// encoded delimiters themselves), then a raw or encoded =.
const PARAM = /(?<!\s)(?:[?&#]|%3F|%26|%23)((?:[\w.-]|%(?!3[DF]|2[36])[0-9A-F]{2})+)(=|%3D)/gi;
const DELIMITER = /[&#\s"'<>]/;
const TRAILING = /[},.]/;
const CONNECT_URL = /(chrome-extension:\/\/[a-p]{32}\/connect\.html\?)([^\s"'<>#]*)/g;
const RELAY_URL = /(wss?:\/\/(?:127\.0\.0\.1|\[::1\]|localhost)(?::\d+)?\/extension\/)[^\s"'<>]+/g;

// Where a value ends, in one forward scan: at a URL delimiter (also %26 or %23 inside an encoded URL) or at a closing
// bracket it did not open (the `)` of a Markdown link, the `]` of a citation). One pass keeps the scanner linear.
function valueEnd(text, start, encoded) {
  const depth = {'(': 0, '[': 0};
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (DELIMITER.test(c)) return i;
    if (encoded && c === '%' && /^%(?:26|23)$/.test(text.slice(i, i + 3))) return i;
    if (c === '(' || c === '[') depth[c]++;
    else if (c === ')' || c === ']') {
      const open = c === ')' ? '(' : '[';
      if (!depth[open]) return i;
      depth[open]--;
    }
  }
  return text.length;
}

function redactParams(text) {
  let out = '';
  let last = 0;
  PARAM.lastIndex = 0;
  for (let match; (match = PARAM.exec(text));) {
    if (!secretName(match[1])) continue;
    const start = PARAM.lastIndex;
    let end = valueEnd(text, start, match[2] !== '=');
    while (end > start && TRAILING.test(text[end - 1])) end--;
    if (end === start) continue;
    out += text.slice(last, start) + REDACTED;
    last = PARAM.lastIndex = end;
  }
  return out + text.slice(last);
}

function redactText(text) {
  return redactParams(text
    .replace(CONNECT_URL, (_, head, query) => head + query.split('&').map(part => part.replace(/=.*/s, `=${REDACTED}`)).join('&'))
    .replace(RELAY_URL, `$1${REDACTED}`));
}

function redactValue(value) {
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactValue(v)]));
  return value;
}

export function redactTokens(result) {
  if (!result || typeof result !== 'object') return result;
  const out = {...result};
  if (Array.isArray(result.content)) out.content = result.content.map(item => item?.type === 'text' && typeof item.text === 'string' ? {...item, text: redactText(item.text)} : item);
  if (result.structuredContent !== undefined) out.structuredContent = redactValue(result.structuredContent);
  return out;
}

// An accepted app-approval elicitation gets `_meta.persist`, which node_repl uses to remember the approval.
export function persistAccepted(result, persist) {
  if (result?.action !== 'accept') return result;
  const out = {...result};
  if (out.content == null) out.content = {};
  if (persist !== 'none' && out._meta == null) out._meta = {persist};
  return out;
}

// A model-visible tool result carrying a value-free structured status.
// The device's answer to a js or js_reset while its Mac's console refuses them (src/mcp/http.mjs), which a client
// rebuilds from its code (src/mcp/target.mjs, #712).
export const CONSOLE_LOCKED_MESSAGE = 'cua: the Mac\'s screen is locked or the session is not on the console; unlock it and retry';

export function statusResult(structured, {isError = false, message} = {}) {
  const text = message ? `${message}\n${JSON.stringify(structured)}` : JSON.stringify(structured);
  return {content: [{type: 'text', text}], structuredContent: structured, isError};
}
