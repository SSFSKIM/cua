// Ported from readable chatgpt-26.928.40906 BS:9102-9330 (J0, Cg and tT, the navigation URL check and its sentences; eT and tt, the security error); see docs/doperpowers/specs/2026-10-13-own-browser-service-design.md "Porting".
// Also: Cz (BS:37738-37765, the check's caller), the CDP deadline sentence and its test (BS:48758-48767, kv and of),
// the dialog sentence (BS:48749), "Tab not found" (BS:62061-62071), "Browser is not available" (BS:68379-68385).
//
// What is kept of the vendor's error class: one error type with a code from a closed vocabulary and a retryable flag.
// What is dropped: the security framing ("Browser Use rejected this action due to browser security policy...", the
// workaround warning), the decision sources and every reason that belonged to site status, approval, Auto-review,
// enterprise policy, persisted grants and the extension's navigation blocking (the spec, "What the service keeps,
// lifts and drops"). The wrapper (src/services/browser.mjs) classifies a rejection by `name` and `code` alone.

export const KEPT_REASONS = new Set([
  'invalid_url', 'unsupported_protocol', 'tab_not_found', 'browser_not_found', 'dialog_open', 'tab_detached',
  'strict_mode_violation', 'timeout', 'evaluate_interrupted', 'download_not_found', 'file_chooser_not_found',
  'unsupported_command', 'unsupported_backend', 'browser_capability_unavailable',
]);

// A failure the same call may get past by being made again, unchanged, once the moment has passed.
const RETRYABLE = new Set(['timeout', 'tab_detached', 'browser_not_found']);

export class BrowserServiceError extends Error {
  name = 'BrowserServiceError';
  code;
  retryable;
  constructor(code, message, {retryable = RETRYABLE.has(code), cause} = {}) {
    if (!KEPT_REASONS.has(code)) throw new TypeError(`unknown browser service error code: ${String(code)}`);
    if (typeof message !== 'string' || message === '') throw new TypeError(`browser service error ${code} needs a message`);
    super(message, cause === undefined ? undefined : {cause});
    this.code = code;
    this.retryable = retryable;
  }
}

// The vendor's sentence for a CDP operation whose command ran out of budget (kv).
export const DEADLINE_EXCEEDED = 'CDP operation exceeded its deadline before command dispatch';

// A command with an effect (a click, a key, typed text, a paste or a cut, a fill's value, a navigation) that was handed
// to the browser and then failed without an answer that rules out its effect: it may have landed, so the sentence says
// so and that it was not sent again, in the form playwright.evaluate's no-replay sentence has (ruling 1306: a press
// answered late had landed 7 times in 8, and "timed out" alone invites a second click). Only the effect's own dispatch
// can earn it: the call carries an identity of its own (`effect`, a fresh object), and the controller marks a failure
// of that very dispatch with it (`sentEffect`; a locator's evaluation, InjectedScripts.evaluate, marks any failure after
// its dispatch short of a proven refusal); a failure of a setup call made on its way (an attach, a re-attach's
// Page.enable) never carries it. Any other failure is returned as it is.
export const sentOnceSentence = subject => `${subject} was sent to the page once and may have taken effect there; it was not sent again.`;
export const sentBy = (error, effect) => effect != null && error instanceof Error && error.sentEffect === effect;
export function sentOnce(error, effect, sentence) {
  if (!sentBy(error, effect)) return error;
  const message = `${/[.!?]$/.test(error.message) ? error.message : `${error.message}.`} ${sentence}`;
  if (!(error instanceof BrowserServiceError)) return new Error(message, {cause: error});
  return new BrowserServiceError(error.code, message, {retryable: false, cause: error});
}

const ALLOWED_PROTOCOLS = Object.freeze(['http:', 'https:']);
const quotedList = items => (items.length === 0 ? 'none' : items.map(item => JSON.stringify(item)).join(', '));
const ALWAYS_ALLOWED = new Set(['about:blank']);
const CANNOT_VISIT = 'Browser use cannot visit the requested page.';

// The sentences of the reasons the service raises itself, by code. Reasons whose sentence comes from a later
// milestone's port (strict mode, evaluate interruption, downloads, file choosers) are built there with
// `new BrowserServiceError(code, message)`.
const SENTENCES = {
  invalid_url: () => `${CANNOT_VISIT} The requested URL is invalid.`,
  unsupported_protocol: () => `${CANNOT_VISIT} The requested URL protocol is not allowed. Allowed protocols: ${ALLOWED_PROTOCOLS.map(p => `"${p}"`).join(', ')}.`,
  tab_not_found: (tabId, tabs = []) => `Tab not found: ${tabId}. Existing tabs: ${tabs.length
    ? tabs.map(t => `${t.id}|${t.title ?? '<no title>'}|${t.url ?? '<no url>'}`).join(', ') : 'none'}`,
  // cua's addition (#493): a selection's miss names what would have been found, the vendor's sentence first.
  // A profile registered under a backend type or family (`selectorKey`, its instance) is pointed to its instance id.
  browser_not_found: (id, available) => `Browser is not available: ${id}${available?.ids === undefined ? ''
    : `. Browser ids: ${quotedList(available.ids)}; profiles_list keys: ${quotedList(available.keys ?? [])}.`}${available?.selectorKey === undefined ? ''
    : ` ${JSON.stringify(id)} names a browser type or family, not the profile registered under it: select that profile with cua.getBrowser({extensionInstanceId: ${JSON.stringify(available.selectorKey)}}).`}${available?.unreached !== true ? ''
    : ` The profile keyed ${JSON.stringify(id)} was bound after this runtime launched, and this runtime cannot reach its browser: a new session can.`}`,
  dialog_open: type => `A ${type} JavaScript dialog is active in this tab. Use \`tab.getJsDialog()\` to get it and dismiss it first.`,
  timeout: () => DEADLINE_EXCEEDED,
  tab_detached: () => 'Debugger unattached',
  unsupported_command: type => `Unsupported browser command: ${type}`,
  unsupported_backend: () => 'This browser backend is not supported by the cua browser service: it requires the ChatGPT extension\'s agent request headers.',
  browser_capability_unavailable: id => `This browser does not provide the "${id}" capability.`,
};

// -> a BrowserServiceError with the code's sentence; a code without a sentence of its own takes `args[0]` as its message.
export function serviceError(code, ...args) {
  const sentence = SENTENCES[code];
  return new BrowserServiceError(code, sentence ? sentence(...args) : String(args[0]));
}

// The vendor's navigation URL check (Cz over J0): about:blank and http(s) pass, anything else is refused before a
// navigation is attempted. A missing URL is no check.
export function checkNavigationUrl(url) {
  if (typeof url !== 'string' || ALWAYS_ALLOWED.has(url)) return;
  let parsed;
  try { parsed = new URL(url); } catch { throw serviceError('invalid_url'); }
  if (!ALLOWED_PROTOCOLS.includes(parsed.protocol)) throw serviceError('unsupported_protocol');
}

// The vendor's test for a failure that is a deadline or a timeout (of): such failures are rethrown where other
// failures of an optional setup step are tolerated.
export function isDeadlineError(error) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /(?:deadline|timed out)/i.test(message);
}
