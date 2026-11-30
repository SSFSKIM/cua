// The locator diagnostic (#623, #608): what cua's client appends to a failed locator action's error ("Locator
// diagnostics: ..."), read from the action's matches. The client (browser-client.mjs actionError) sends
// LOCATOR_DIAGNOSTIC_SCRIPT as a playwright_evaluate marked `diagnostic: true`; cua's service recognises exactly that
// script and runs its own copy of the read (src/browser-service/evaluate.mjs locatorDiagnostic), in the selector
// engine's world. The two copies are one script (locator-diagnostic.test.mjs holds them equal): each side loads only
// from its own paths. Run as an ordinary evaluate the script gives the same answer.

// Runs in the page: the matches' count, how many are visible, and the first five, each string cut to 120 characters
// there, so a page's huge attribute does not cross CDP. It reads only DOM properties.
export function locatorDiagnostic(elements) {
  const cut = value => (typeof value === 'string' && value.length > 120 ? value.slice(0, 120) : value);
  const visible = element => element.getClientRects().length > 0;
  return {
    matchCount: elements.length,
    visibleCount: elements.reduce((count, element) => count + +visible(element), 0),
    matches: elements.slice(0, 5).map(element => ({
      tag: cut(element.tagName.toLowerCase()),
      role: cut(element.getAttribute('role')),
      type: cut(element.getAttribute('type')),
      ariaLabel: cut(element.getAttribute('aria-label')),
      text: element.textContent?.trim().slice(0, 120) ?? '',
      visible: visible(element),
      disabled: 'disabled' in element && !!element.disabled,
    })),
  };
}

// The script as the client's evaluateAll would send it (browser-client.mjs locatorEvaluateScript).
export const LOCATOR_DIAGNOSTIC_SCRIPT = ['const arg = undefined;', `const __playwrightEvaluate = (${locatorDiagnostic.toString()});`,
  'return await __playwrightEvaluate(elements, arg);'].join('\n');
