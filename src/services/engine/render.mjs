// The renderer of cua's own macOS engine service (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md,
// "The service", Renderer; Interfaces, SkyshotRenderer): an engine observation (a `Skyshot`, whose nodes carry the
// engine's per-lineage tokens) becomes the text the model reads, in the vendor's grammar. The rules are
// docs/doperpowers/research/2026-10-18-own-native-engine/sky-behaviour.md §5–§8 (cited `[B §n]`), from F-helper-logic.md
// §2–§3 (`[F §n]`) and E-helper-catalogue.md §5 (`[E §n]`); where a rule was settled by the recorded vendor text rather
// than read in the vendor's code, it says `[golden]` (test/native-goldens/, PROVENANCE.md).
//
// Pure: every export is a function of its arguments. The pipeline per observation:
//   1. the vendor's thirteen transformations over the Skyshot's tree, in pipeline order [B §5], keeping each surviving
//      node's token (`present`);
//   2. the numbering: indexes over the surviving tokens (`advanceNumbering`, below);
//   3. the lines: `<tabs><index> <role word> (<flags>) <parts>`, the header and the trailer [B §6–§7] (`render`), or the
//      diff against the previous observation (`./diff.mjs`).
//
// THE NUMBERING (the shape the service keeps per (connection, app) and passes in; decided in the spec's M1a pre-flight
// entry, item 3, and its #708 entry of 2026-12-16):
//
//   Numbering = {lineage: string, indexes: Map<token, index>, next: number}   (frozen; never mutated)
//
//   lineage  the Skyshot lineage it numbers. The engine's tokens are its lineage's own ("t<n>", counted from 0 in each),
//            so a Skyshot of another lineage (the engine connection closed and opened again, as at a turn's end; an
//            engine restart; the app relaunched) keeps no index: each of its tokens takes a new one.
//   indexes  the index of every token the latest observation rendered (live tokens only). The model's index i names
//            the token t with indexes.get(t) === i.
//   next     the next index never issued for this (connection, app), across lineages too (#708). An index below `next`
//            that no live token holds is retired: it is never issued again (cua's departure from the vendor's reuse
//            above the surviving maximum [B §8], and from its numbering a new lineage from 0), so the service answers it
//            "The element ID is no longer valid…", and an index at or above `next` "<n> is an invalid element ID"
//            (`indexState`). So an index the model kept from any earlier observation names the element it named then,
//            or is refused; it never names another.
//
//   advanceNumbering(previous | null, skyshot, floor = 0) → the numbering of `skyshot`: in preorder over the rendered
//   tree (then the trailer's elements that the tree does not print), a token the previous numbering of the same lineage
//   held keeps its index; every other token takes `next`, `next + 1`, …, `next` never below `floor`; a token absent
//   from this observation is retired with its index. A token retired and seen again later is a new element to the
//   model and takes a new index. `floor` is the connection's for the app (./index-floors.mjs): what an earlier service
//   on the same MCP connection issued, before the runtime's idle stop or a replaced worker ended it. So only an app's
//   first numbering on the connection starts at 0.
//
// The service's sequence per observation (M1a.5):
//   const numbering = advanceNumbering(state?.numbering ?? null, skyshot);
//   const text = state && !disableDiff ? diff(state, {skyshot, numbering}) : render(skyshot, numbering);
//   state = {skyshot, numbering};   // every observation advances the baseline [B §9]
// `disableDiff` is the service's alone (#708): it asks for the whole tree in place of the diff and is never sent to the
// engine, where it would end the lineage. So a full read (getApp, `disableDiffing: true`) keeps every index the
// engine's lineage keeps, as a diff does.
//
// A view (#658; `renderView`, over ./view.mjs) prints the same numbering's lines for one element's subtree or to a
// depth, and an outline (`renderOutline`) is the view a plain observation prints past OUTLINE_CAP: neither changes the
// numbering, which advanceNumbering made over the whole presented tree before anything was chosen for printing.
//
// The menu bar: the Skyshot's `menuBar` carries the engine's AXMenuBar node and, under it, the top-level items the
// vendor keeps (the engine leaves out the Apple menu and any titled `Debug`); the vendor prints that element after the
// window's tree, numbered like any other, with its items' actions cleared (`addMenuBarWithImmediateItems` 0x1007569b8).

import {outline, outlineHint, viewLines} from './view.mjs';

// The vendor's selection note [E §5.1], the first of its two variants (they print identically).
export const NOTE = 'Note: Pay special attention to the content selected by the user. If the user asks a question or refers to the content they are looking at on-screen, they might be referring to the selected content (but they might be referring to something else that\'s visible, too).';

// cua's own words for a primary window the engine found off every display or on another Space (#367; the Skyshot's
// `window.placement`): the observation's line, and the reason the facade's getScreenshot gives (`screenshot`). The
// remedy asks the user (ruling 1ea561bc:782): the window's Raise action did nothing for a window on another Space in
// every hosted measurement (run 44122922177) and is unmeasured for one off every display, so the text offers it for
// neither. The engine's windowOnAnotherSpace refusal (native/engine/Sources/Engine/Placement.swift) gives the same
// reason and remedy, ANOTHER_SPACE_REMEDY word for word.
export const ANOTHER_SPACE_REMEDY = 'Ask the user to bring it here or switch to its Space.';
export const WINDOW_PLACEMENT = Object.freeze({
  offScreen: Object.freeze({
    line: '[window off screen: the window lies outside every display, so it may show no content and has no screenshot. Ask the user to move it onto a display.]',
    screenshot: 'the window is off screen, outside every display. Ask the user to move it onto a display.',
  }),
  anotherSpace: Object.freeze({
    line: `[window on another Space: the window is not on the current Space, so it may show no content and has no screenshot. ${ANOTHER_SPACE_REMEDY}]`,
    screenshot: `the window is on another Space. ${ANOTHER_SPACE_REMEDY}`,
  }),
});

// cua's own words for an app running with no window (#659; the Skyshot's `window.placement` "noWindow", which the
// engine's Windowless.swift sets when its pick finds no window, Finder's desktop never being one): the observation's
// line, which names the app and the remedy the observation offers, its menu bar; and the reason the facade's
// getScreenshot gives. The header names no window (`Window: none`). The engine's refusals of input on such an app name
// the same remedy.
export const NO_WINDOW = 'noWindow';
export const noWindowLine = app => `[no open window: ${app} is running with no open window, so there is nothing to show or click in and no screenshot. Open one through its menu bar below (click File by its element, then its New … item), then observe again.]`;
export const NO_WINDOW_SCREENSHOT = 'it has no open window. Open one through its menu bar (getAXState lists it), then observe again.';

// The placement line of a Skyshot, or null for a window on screen (or a placement this renderer does not know).
export function placementLine(skyshot) {
  if (skyshot.window?.placement === NO_WINDOW) return noWindowLine(escapeLineBreaks(skyshot.app?.displayName ?? 'The app'));
  return Object.hasOwn(WINDOW_PLACEMENT, skyshot.window?.placement ?? '') ? WINDOW_PLACEMENT[skyshot.window.placement].line : null;
}

// Why a Skyshot has no screenshot, as the facade's getScreenshot error ends (`screenshotUnavailable`): a window off
// screen (#367) or no window (#659); null otherwise (a minimized window's error ends with the vendor's full stop).
export function screenshotUnavailable(skyshot) {
  const placement = skyshot.window?.placement ?? '';
  if (placement === NO_WINDOW) return NO_WINDOW_SCREENSHOT;
  return Object.hasOwn(WINDOW_PLACEMENT, placement) ? WINDOW_PLACEMENT[placement].screenshot : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Numbering.

export function advanceNumbering(previous, skyshot, floor = 0) {
  const continuing = previous != null && previous.lineage === skyshot.lineage;
  const indexes = new Map();
  // Another lineage keeps no index, and reissues none either (#708): its numbering starts where the last one stopped,
  // or for a service that started over, where the connection's last one did.
  let next = Math.max(previous?.next ?? 0, floor);
  for (const token of presentedTokens(present(skyshot))) {
    if (indexes.has(token)) continue;
    const kept = continuing ? previous.indexes.get(token) : undefined;
    indexes.set(token, kept ?? next++);
  }
  return Object.freeze({lineage: skyshot.lineage, indexes, next});
}

// What an index the model sent names in a numbering: {state: 'live', token}, {state: 'retired'} (issued in this
// lineage and gone since) or {state: 'invalid'} (never issued).
export function indexState(numbering, index) {
  if (!Number.isInteger(index) || index < 0 || index >= numbering.next) return {state: 'invalid'};
  for (const [token, held] of numbering.indexes) if (held === index) return {state: 'live', token};
  return {state: 'retired'};
}

// ---------------------------------------------------------------------------------------------------------------------
// Rendering.

// The full text of one observation [B §6]: the header, one line per rendered element, cua's truncation markers, then
// the trailer.
export function render(skyshot, numbering) {
  const view = layout(skyshot, numbering);
  return `${view.header}\n${[...view.lines, ...view.markers].join('\n')}\n${view.trailer}`;
}

// The numbered, rendered tree of one observation, shared with ./diff.mjs: `roots` are {index, depth, text, detailText,
// children} (text compared by the diff, detailText never [B §9]), `lines` the element lines in preorder, `nodeCount`
// their number (the diff's line budget [B §9]), `window` the header's naming of the window, `placement` the window's
// placement line or null, `markers` cua's lines
// after the tree (the placement line, then the truncation markers), `trailer` the selection or focus trailer (with its
// leading newline), `loose` the trailer's elements the tree does not print, as root-less nodes.
export function layout(skyshot, numbering) {
  const presented = present(skyshot);
  const urls = urlConfiguration(presented);
  const indexOf = token => {
    const index = numbering.indexes.get(token);
    if (index === undefined) throw new Error(`the numbering has no index for token ${token}; advance it over this Skyshot first`);
    return index;
  };
  // `unnamed` (#658, ./view.mjs): a group by its role whose line is the bare role word, which a view leaves out.
  const number = (node, depth) => ({
    index: indexOf(node.token), depth, text: lineText(node, urls), detailText: detailText(node), unnamed: unnamedGroup(node, urls),
    children: node.children.map(child => number(child, depth + 1)),
  });
  const roots = presented.roots.map(root => number(root, 0));
  const lines = [];
  (function visit(nodes) { for (const node of nodes) { lines.push(elementLine(node)); visit(node.children); } })(roots);
  // A trailer line is the element's own line without the width rule's `(showing …)`, which only the tree's layout gives
  // [golden: Finder, the vendor's focused list view].
  const lineOf = node => elementLine({index: indexOf(node.token), depth: 0, text: lineText(node, urls)});
  // The trailer's elements the tree does not print, as nodes a view can take for its root (#658).
  const printed = new Set();
  (function visit(nodes) { for (const node of nodes) { printed.add(node.index); visit(node.children); } })(roots);
  const loose = [...presented.selected, ...(presented.focused ? [presented.focused] : [])]
    .map(node => ({index: indexOf(node.token), depth: 0, text: lineText(node, urls), detailText: null, children: []}))
    .filter(node => !printed.has(node.index));
  // The placement line (#367) comes first among cua's lines after the tree, and stands alone in a diff with no change.
  const placement = placementLine(skyshot);
  const title = escapeLineBreaks(presented.title), appName = escapeLineBreaks(presented.appName);
  // The window as the header and the diff's sentence name it: its quoted title, or `none` for an app with no window (#659).
  const window = skyshot.window?.placement === NO_WINDOW ? 'Window: none' : `Window: "${title}"`;
  return {
    title, appName, window, header: `${window}, App: ${appName}.`,
    roots, loose, lines, nodeCount: lines.length, placement, markers: [...(placement ? [placement] : []), ...truncationMarkers(skyshot)],
    trailer: trailer(presented, lineOf),
  };
}

// cua's scoped view (#658; ./view.mjs): the header, the view's lines of the whole tree or of the element `root` names,
// down to `depth` levels, then cua's markers and the trailer, as render places them. null when `root` names nothing the
// observation numbered (the caller resolves the index against the numbering first).
export function renderView(skyshot, numbering, {root, depth} = {}) {
  const view = layout(skyshot, numbering);
  const lines = viewLines(root === undefined ? view.roots : [...view.roots, ...view.loose], {root, depth});
  return lines && `${view.header}\n${[...lines, ...view.markers].join('\n')}\n${view.trailer}`;
}

// The outline a plain observation prints in place of a text of `length` characters past OUTLINE_CAP (#658, ./view.mjs):
// the view of the whole tree at the deepest depth that fits OUTLINE_BUDGET, cua's markers, the hint line, the trailer.
// A trailer longer than OUTLINE_TRAILER (many selected rows, a long selected text) gives way to a line saying so, so
// the outline stays within its budget; the observation's returned text keeps it whole.
export const OUTLINE_TRAILER = 4_000;
export function renderOutline(skyshot, numbering, length) {
  const view = layout(skyshot, numbering);
  const trailer = view.trailer.length <= OUTLINE_TRAILER ? view.trailer
    : `\n[the selection or focus is ${view.trailer.length} characters, left out of the outline; getAXState() returns it whole]`;
  const around = hint => `${view.header}\n${[...view.markers, hint].join('\n')}\n${trailer}`;
  const shown = outline(view.roots, around(outlineHint({length, depth: 99, complete: false})).length + 1);
  return `${view.header}\n${[...shown.lines, ...view.markers, outlineHint({length, ...shown})].join('\n')}\n${trailer}`;
}

// A group whose line is the bare role word `container`: an unnamed container, which a view leaves out (#658).
const unnamedGroup = (node, urls) => node.role === 'AXGroup' && lineText(node, urls) === 'container' && detailText(node) === null;

// `<tabs><index> <text>[ <detailText>]` [F §2.4, §4.5].
export function elementLine({index, depth, text, detailText}) {
  return `${'\t'.repeat(depth)}${index} ${text}${detailText ? ` ${detailText}` : ''}`;
}

// cua's own markers for the engine's caps (the vendor has none) [B §4; Design, Observation]. A walk of the window spends
// its budgets on what the window shows first and places what it left unread (#301; the design session's ruling
// 66f90453): the total, each omitted part counting once whatever it holds (so a floor), and the direction the parts lie
// in, from the engine's `above` and `below` counts; parts placed neither way count in the total with no direction.
const DIRECTIONS = {above: ', above the visible area', below: ', below the visible area', both: ', above and below the visible area', none: ''};
function truncationMarkers(skyshot) {
  const out = [];
  const truncated = skyshot.truncated;
  if (truncated?.depth != null) out.push(`[truncated: elements deeper than ${truncated.depth} levels omitted]`);
  if (truncated?.count && Number.isInteger(truncated.above) && Number.isInteger(truncated.below)) {
    const direction = DIRECTIONS[truncated.above > 0 ? (truncated.below > 0 ? 'both' : 'above') : truncated.below > 0 ? 'below' : 'none'];
    out.push(`[truncated: at least ${truncated.count} elements omitted${direction}]`);
  } else if (truncated?.count) {
    out.push(`[truncated: ${truncated.count} elements omitted]`);
  }
  return out;
}

// The trailer's precedence: selected text, else selected elements, else the focused element [B §6]. Selected element
// lines carry one tab [golden: Finder]; a blank line then the note follows selected elements [golden: Finder]. The same
// blank line before the note after selected text is an inference: no golden has selected text, F §2.6 reads both
// branches ending "then the note" in the one function, and the one branch pinned shows the blank line (B §6's block,
// without it, is labelled a reading for the goldens to pin). The selected text is printed raw inside its fence, which is
// cua's departure from the vendor's fixed three backticks (#552, ruling 1177; the spec's Decision Log, 2026-11-23,
// #526): the fence is longer than the longest run of backticks in the text, and at least three, so the text cannot
// close it and put a line after it that reads as an element.
export const selectedTextFence = text => '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(run => run[0].length + 1)));
function trailer(presented, lineOf) {
  if (presented.selectedText) {
    const fence = selectedTextFence(presented.selectedText);
    return `\nSelected text: ${fence}\n${presented.selectedText}\n${fence}\n\n${NOTE}`;
  }
  if (presented.selected.length) return `\nSelected:\n${presented.selected.map(node => `\t${lineOf(node)}`).join('\n')}\n\n${NOTE}`;
  if (presented.focused) return `\nThe focused UI element is ${lineOf(presented.focused)}`;
  return '';
}

// ---------------------------------------------------------------------------------------------------------------------
// The presented tree: the Skyshot's nodes after the transformations, memoized per Skyshot object (the numbering and the
// rendering of one observation both need it).

const presentations = new WeakMap();

export function present(skyshot) {
  let presented = presentations.get(skyshot);
  if (!presented) presentations.set(skyshot, presented = presentUncached(skyshot));
  return presented;
}

function presentUncached(skyshot) {
  const context = {bundleIdentifier: skyshot.app?.bundleIdentifier ?? null, catalyst: skyshot.app?.catalyst === true};
  const roots = forest(skyshot.nodes ?? [], context).flatMap(root => transform(root, context));
  roots.push(...menuBar(skyshot.menuBar ?? [], context));
  const inTree = new Map();
  (function visit(nodes) { for (const node of nodes) { if (!inTree.has(node.token)) inTree.set(node.token, node); visit(node.children); } })(roots);
  const raw = new Map([...(skyshot.nodes ?? []), ...(skyshot.menuBar ?? [])].map(node => [node.token, node]));
  // A trailer element the tree does not print (pruned, or merged away) is rendered from its own attributes [B §6,
  // focus-only node].
  const resolve = token => inTree.get(token) ?? (raw.has(token) ? {...element(raw.get(token), context), children: []} : null);
  const selected = (skyshot.selectedElements ?? []).map(resolve).filter(Boolean);
  // The selected text is the focused element's: never printed for a password field (#405).
  const focusedRaw = skyshot.focused != null ? raw.get(skyshot.focused) : undefined;
  const focusedSecure = focusedRaw !== undefined && (secureNode(focusedRaw) || focusedRaw.valueUnread === true);
  return {
    title: skyshot.window?.title ?? 'Unknown', appName: skyshot.app?.displayName ?? 'Unknown', roots,
    selectedText: !focusedSecure && typeof skyshot.selectedText === 'string' && skyshot.selectedText !== '' ? skyshot.selectedText : null,
    selected, focused: skyshot.focused == null ? null : resolve(skyshot.focused),
  };
}

// Tokens in numbering order: the tree in preorder, then trailer elements outside it.
function presentedTokens(presented) {
  const tokens = [];
  (function visit(nodes) { for (const node of nodes) { tokens.push(node.token); visit(node.children); } })(presented.roots);
  for (const node of [...presented.selected, presented.focused]) if (node) tokens.push(node.token);
  return tokens;
}

// The Skyshot's preorder node list (each with its depth) as a tree.
function forest(nodes, context) {
  const roots = [], open = [];
  for (const raw of nodes) {
    const node = element(raw, context);
    while (open.length && open.at(-1).depth >= raw.depth) open.pop();
    (open.length ? open.at(-1).node.children : roots).push(node);
    open.push({depth: raw.depth, node});
  }
  return roots;
}

// A password field (#405): the engine reads nothing of its value and marks its node `secure`; a node whose role or
// subrole is AXSecureTextField counts too, whatever value it carries, so none of it is ever printed.
const SECURE_TEXT = 'secure text';
const secureNode = raw => raw.secure === true || raw.role === 'AXSecureTextField' || raw.subrole === 'AXSecureTextField';
// Another element whose value the engine dropped because its classification failed (ruling 1ea561bc:813): its Value part
// prints `value unread`, so the value reads as missing, not empty.
const VALUE_UNREAD = 'value unread';

// A working copy of one Skyshot node. A text area's value is its Markdown rendering when the engine fetched one
// (retrieveAttributedTextFromTextAreas [B §5]); actions pass filterActions and keep the descriptions the engine read.
// A password field keeps no value, value description or Markdown: its Value part prints `secure text`, and another
// element whose value the engine left unread prints `value unread` (#405).
function element(raw, context) {
  const dropped = secureNode(raw) || raw.valueUnread === true;
  const markdown = !dropped && raw.role === 'AXTextArea' && typeof raw.valueMarkdown === 'string' ? raw.valueMarkdown : null;
  return {
    token: raw.token, role: raw.role, subrole: raw.subrole ?? null, roleDescription: raw.roleDescription ?? null,
    title: raw.title ?? null, description: raw.description ?? null, value: dropped ? null : markdown ?? raw.value ?? null,
    valueType: dropped ? null : markdown != null ? 'string' : raw.valueType ?? null, identifier: raw.identifier ?? null,
    valueDescription: dropped ? null : raw.valueDescription ?? null, placeholder: raw.placeholder ?? null, help: raw.help ?? null,
    url: raw.url ?? null, rowIndexRange: raw.rowIndexRange ?? null, columnIndexRange: raw.columnIndexRange ?? null,
    domClassList: raw.domClassList ?? null, servesAsTitleFor: raw.servesAsTitleFor ?? null, shown: raw.shown ?? null,
    flags: {...raw.flags}, actions: filterActions(raw, context), descriptions: actionDescriptions(raw), children: [],
    ...(dropped ? (secureNode(raw) ? {secure: true} : {valueUnread: true}) : {}),
  };
}

// The engine's description of each action, by name, when the Skyshot carries them (M0's recordings carry none).
function actionDescriptions(raw) {
  if (!Array.isArray(raw.actionDescriptions)) return null;
  return new Map((raw.actions ?? []).map((action, i) => [action, raw.actionDescriptions[i]]));
}

// The menu bar (`addMenuBarWithImmediateItems` 0x1007569b8): the engine's AXMenuBar node, printed by the ordinary line
// (with no role description, the vendor's fallback word `menu bar` [B §6]; golden: all four scenes), whose children are
// the items the engine emitted under it, each with its actions cleared, so an item prints its title and flags. A
// Skyshot without the bar's node (M0's recordings) prints its items as top-level elements.
function menuBar(nodes, context) {
  const roots = forest(nodes, context);
  for (const root of roots) {
    if (root.role !== 'AXMenuBar') continue;
    root.children = root.children.map(item => ({...item, actions: [], actionsCleared: true, children: []}));
  }
  return roots;
}

// ---------------------------------------------------------------------------------------------------------------------
// The transformations [B §5; F §2.1–2.3]. Top-down: a node runs the whole pipeline (a replacement runs it again), then
// its resulting children are transformed. → the node's replacement list (empty when removed).

function transform(node, context) {
  let current = node;
  for (;;) {
    const outcome = pipeline(current, context);
    if (outcome === null) return [];
    if (outcome.replaced) { current = outcome.replaced; continue; }
    current = outcome.node;
    break;
  }
  current.children = current.children.flatMap(child => transform(child, context));
  // An element whose line would be empty (a radio group says nothing: no role word, flags or parts) is not printed;
  // its children take its place [golden: Finder's view-mode segments, printed at the radio group's depth].
  if (lineText(current, DEFAULT_URLS) === '') return current.children;
  return [current];
}

function pipeline(node, context) {
  associateTitleUIElements(node);                                           // (0)
  flattenIntoSelectableAncestor(node);                                      // (1)
  if (prunedAsNonDescriptive(node)) return null;                            // (2)
  if (emptyAndDisabled(node)) return null;                                  // (3)
  const group = singleItemGroup(node);                                      // (4)
  if (group === 'removed') return null;
  if (group) return {replaced: group};
  flattenRedundantHierarchy(node);                                          // (5)
  flattenRepetitiveStaticText(node);                                        // (6)
  flattenLinkIntoMarkdownText(node);                                        // (7)
  mergeTextOnlySiblings(node);                                              // (8)
  removeElementsUnderCalendarEvents(node, context);                         // Mac
  return {node};
}

const nonEmpty = value => value !== null && value !== undefined && value !== '';
const descriptive = node => nonEmpty(node.description) || nonEmpty(node.value) || nonEmpty(node.title) || nonEmpty(node.placeholder) || node.role === 'AXImage' || node.secure === true || node.valueUnread === true;
const descendants = node => node.children.flatMap(child => [child, ...descendants(child)]);
const interesting = node => node.actions.some(action => action !== 'AXScrollToVisible' && action !== 'AXShowMenu');
const userInteractive = node => (node.role === 'AXStaticText' ? node.flags.focusable || node.flags.selectable
  : node.role === 'AXTextArea' || node.role === 'AXGroup' ? node.flags.focusable : true);
const stringValue = node => (typeof node.value === 'string' ? node.value : null);

// (0) A child serving as title for exactly one sibling gives that sibling its text (value, else title, else
// description) and is removed.
function associateTitleUIElements(node) {
  for (const child of [...node.children]) {
    if (child.servesAsTitleFor?.length !== 1) continue;
    const target = node.children.find(sibling => sibling !== child && sibling.token === child.servesAsTitleFor[0]);
    const text = [child.value, child.title, child.description].find(nonEmpty);
    if (!target || text === undefined) continue;
    target.title = String(text);
    node.children = node.children.filter(sibling => sibling !== child);
  }
}

// (1) A selectable, unfocused node (not a table or table row) with no settable or selectable descendant takes its
// subtree's titles, descriptions and string values, and keeps only its toggle descendants as children. Each of the three
// is the vendor's flattenedString (UIElementTree.Item.flattenedString 0x10063eb80, read for #526): the node's and its
// descendants' pieces, each trimmed of CharacterSet.whitespacesAndNewlines, the empty ones dropped, joined by "\n" (the
// small-string literal 0x0a) [golden: M5 pilot B's Finder "go up" row, `Value: Name` then `Date Modified`, `Size`, `Kind`
// on lines of their own]; the element line prints the breaks escaped (escapeLineBreaks). The vendor's flattened role
// words (`radio button` / `radio buttons`, `outline row` / `rows`, E §5.2's "<target> <separator> <container>" reading)
// are not applied: B §5 and E leave their use an inference and no golden prints one, so the node keeps its own role word.
// Foundation's whitespacesAndNewlines, as CharacterSet.whitespacesAndNewlines answers on macOS 27 (every scalar read
// for #526): U+0009–U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000–U+200B (the zero-width space included, which
// Unicode's Z* leaves out), U+2028, U+2029, U+202F, U+205F and U+3000.
const SWIFT_BLANK = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000]+$/g;
const flattenedString = pieces => pieces.filter(piece => typeof piece === 'string').map(piece => piece.replace(SWIFT_BLANK, ''))
  .filter(piece => piece !== '').join('\n') || null;
function flattenIntoSelectableAncestor(node) {
  if (!node.flags.selectable || node.flags.focused || node.role === 'AXTable' || node.subrole === 'AXTableRow') return;
  const below = descendants(node);
  if (below.some(child => child.flags.settable || child.flags.selectable)) return;
  node.title = flattenedString([node, ...below].map(each => each.title));
  node.description = flattenedString([node, ...below].map(each => each.description));
  node.value = flattenedString([node, ...below].map(stringValue));
  node.valueType = node.value === null ? null : 'string';
  node.flags = {...node.flags, focusable: below.some(child => child.flags.focusable)};
  node.children = below.filter(child => child.valueType === 'boolean' || typeof child.value === 'boolean').map(child => ({...child, children: []}));
}

// (2) Removed unless it, or something under it, can be interacted with or says something.
function prunedAsNonDescriptive(node) {
  if (node.flags.focusable || node.flags.selectable || interesting(node)) return false;
  const below = descendants(node);
  if (descriptive(node) || below.some(descriptive)) return false;
  return !below.some(child => child.flags.focusable || child.flags.selectable || interesting(child));
}

// (3) Disabled, unfocused, childless and saying nothing.
const emptyAndDisabled = node => node.flags.enabled === false && !node.flags.focused && node.children.length === 0 && !descriptive(node);

// (4) A plain group (not selectable, not focused, saying nothing) is replaced by its only child (one without a
// partial-array marker), or removed when it has none. → the replacement, 'removed', or null.
function singleItemGroup(node) {
  if (node.role !== 'AXGroup' || node.flags.selectable || node.flags.focused || descriptive(node)) return null;
  if (node.children.length === 0) return 'removed';
  if (node.children.length === 1 && !node.children[0].shown) return node.children[0];
  return null;
}

// (5) Under a node saying nothing (not selectable, not focused), a child of the same role whose line is the node's own
// is replaced by its children. One level: a promoted grandchild is not compared again [golden: Chrome, the browser
// view's nested containers].
function flattenRedundantHierarchy(node) {
  if (node.flags.selectable || node.flags.focused || descriptive(node)) return;
  const own = lineText(node, DEFAULT_URLS);
  node.children = node.children.flatMap(child => (child.role === node.role && !child.shown && lineText(child, DEFAULT_URLS) === own ? child.children : [child]));
}

// (6) Under a node that cannot be interacted with, a child whose text the node already says is dissolved into its
// children, repeatedly.
function flattenRepetitiveStaticText(node) {
  if (node.flags.focusable || node.flags.selectable || descendants(node).some(userInteractive)) return;
  const description = typeof node.description === 'string' ? node.description : '';
  const value = stringValue(node) ?? '';
  const repeats = child => {
    const ownDescription = typeof child.description === 'string' ? child.description.trim() : '';
    const ownValue = stringValue(child)?.trim() ?? '';
    return (ownDescription !== '' && description.includes(ownDescription)) || (ownValue !== '' && value.includes(ownValue));
  };
  for (let changed = true; changed;) {
    changed = false;
    node.children = node.children.flatMap(child => (repeats(child) ? (changed = true, child.children) : [child]));
  }
}

// (7) A link with a URL becomes a `link` text whose title is its text and whose value is the URL [golden: Chrome,
// "link Scene section, Value: 127.0.0.1:…/#section"]; its children go.
function flattenLinkIntoMarkdownText(node) {
  if (node.role !== 'AXLink' || !nonEmpty(node.url)) return;
  const text = nonEmpty(node.title) ? node.title : subtreeText(node);
  Object.assign(node, {role: 'AXStaticText', roleDescription: 'link', title: text || null, value: {url: node.url}, valueType: 'string', url: null, children: []});
}

const subtreeText = node => descendants(node).map(child => [child.title, stringValue(child), child.description].find(nonEmpty)).filter(Boolean).join(' ');

// (8) Under a node that is neither selectable nor focusable, a run of text-only children (static text with a string
// value, or a leaf link with a URL) merges into its first element, links as Markdown. The join is not read [B §5]; one
// space.
function mergeTextOnlySiblings(node) {
  if (node.flags.selectable || node.flags.focusable) return;
  const textOnly = child => child.children.length === 0
    && ((child.role === 'AXStaticText' && typeof child.value === 'string' && child.value !== '') || (child.role === 'AXLink' && nonEmpty(child.url)));
  const spansOf = child => (child.role === 'AXLink' ? [{text: nonEmpty(child.title) ? child.title : '', url: child.url}] : child.value.spans ?? [{text: child.value}]);
  const merged = [];
  for (let i = 0; i < node.children.length;) {
    const child = node.children[i];
    let end = i + 1;
    while (textOnly(child) && end < node.children.length && textOnly(node.children[end])) end++;
    if (end - i > 1) merged.push({...child, role: 'AXStaticText', url: null, value: {spans: node.children.slice(i, end).flatMap(spansOf)}, valueType: 'string'});
    else merged.push(child);
    i = end;
  }
  node.children = merged;
}

// Calendar: an `Event` static text's single static-text child is cleared.
function removeElementsUnderCalendarEvents(node, {bundleIdentifier}) {
  if (bundleIdentifier === 'com.apple.iCal' && node.role === 'AXStaticText' && node.roleDescription === 'Event'
    && node.children.length === 1 && node.children[0].role === 'AXStaticText') node.children = [];
}

// filterActions [B §5]: the vendor's predicate FUN_100782c24, per action (true keeps it). AXShowDefaultUI and
// AXShowAlternateUI never show; AXCancel not in a Catalyst app (the engine's app.catalyst: ApplicationUIElement.
// isCatalystApp 0x100704c88 reads `exhibitsMacCatalystBehavior` and the transformation context's init 0x100747490 calls
// it; that the context's field is the param_2 filterActions reads is an inference) nor on the menu bar or a menu item;
// AXPick not on a menu item; AXConfirm not on a text field; a horizontal page scroll only on an element with an
// AXHorizontalScrollBar, a vertical one only with an AXVerticalScrollBar (the engine's `scrollBars`, read only for an
// element with a page scroll; a Skyshot without it, M0's recordings, keeps them); AXIncrement and AXDecrement not on an
// element whose value is settable (the AccessibilityNode witness at +0xb8, TransformedUIElement's isValueSettable,
// 0x100750ffc).
function keepsAction(action, raw, {catalyst}) {
  switch (action) {
    case 'AXShowDefaultUI': case 'AXShowAlternateUI': return false;
    case 'AXCancel': return !catalyst && raw.role !== 'AXMenuBar' && raw.role !== 'AXMenuItem';
    case 'AXPick': return raw.role !== 'AXMenuItem';
    case 'AXScrollLeftByPage': case 'AXScrollRightByPage': return raw.scrollBars?.horizontal ?? true;
    case 'AXScrollUpByPage': case 'AXScrollDownByPage': return raw.scrollBars?.vertical ?? true;
    case 'AXConfirm': return raw.role !== 'AXTextField';
    case 'AXIncrement': case 'AXDecrement': return !raw.flags?.settable;
    default: return true;
  }
}
function filterActions(raw, context) {
  return (raw.actions ?? []).filter(action => keepsAction(action, raw, context));
}

// ---------------------------------------------------------------------------------------------------------------------
// The element line [B §6; F §2.4].

// `text`: the non-empty pieces of [role word, flags, parts], joined by one space, its line breaks escaped.
function lineText(node, urls) {
  return escapeLineBreaks([roleWord(node), flagsOf(node), parts(node, urls)].filter(Boolean).join(' '));
}

// cua's departure from the vendor (#526, ruling 1175; the spec's Decision Log, 2026-11-23): the vendor prints an
// attribute's line breaks raw, so a page or a document could put a line into the tree that reads as an element
// (`[99] button Delete`, or `\t\t99 button Delete`). cua prints each break escaped, so nothing an element says starts a
// line: LF and CR as `\n` and `\r`, as the vendor's own Linux rendering escapes them (src/cua-api/
// linux-accessibility-tree.mjs), and every other character a reader may break a line at (VT, FF, the three information
// separators, NEL, LS, PS) as `\uXXXX`. A backslash stays as it is, as the Linux rendering leaves it. Applied to the
// whole element text after its parts are ordered, so the vendor's long-part rule still reads the raw text [F §2.4], and
// to the header's window title and app name. The selected text stays raw inside a fence it cannot close (trailer,
// ruling 1177). The Linux facade prints with a copy of this rule (src/cua-api/line-breaks.mjs, #558, ruling 1186): a
// copy, not an import, so this service imports nothing from the facade's directory, which the vendor host does not
// trust; test/services-engine-render.test.mjs keeps the two equal.
const LINE_BREAKS = /[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/g;
export const escapeLineBreaks = text => text.replace(LINE_BREAKS, c => (c === '\n' ? '\\n' : c === '\r' ? '\\r' : `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));

// The width rule's partial children [B §6]: `(showing <lo-hi>, … of <count> items)`, present only with ranges.
function detailText(node) {
  const ranges = node.shown?.ranges;
  if (!ranges?.length) return null;
  return `(showing ${ranges.map(([lo, hi]) => `${lo}-${hi}`).join(', ')} of ${node.shown.of} items)`;
}

// The vendor's presentation kinds [F §2.4], from the role (the vendor's role-to-kind table is not read).
function kindOf({role, subrole}) {
  if (role === 'AXRow' || subrole === 'AXTableRow' || subrole === 'AXOutlineRow') return 'row';
  return {
    AXButton: 'button', AXCheckBox: 'checkBox', AXMenu: 'menu', AXMenuBar: 'menuBar', AXMenuBarItem: 'menuBarItem',
    AXMenuButton: 'menuButton', AXMenuItem: 'menuItem', AXRadioGroup: 'radioGroup',
  }[role] ?? 'other';
}

function roleWord(node) {
  const kind = kindOf(node);
  if (kind === 'row') return 'row';
  if (kind === 'menuBarItem' || kind === 'menuItem' || kind === 'radioGroup') return '';
  // The vendor's `element` (kind generic, no description) is not printed for any role these rules know: AXUnknown, the
  // first guess, prints its role description [golden: Finder's AXUnknown line].
  if (node.role === 'AXGroup') return 'container';
  if (nonEmpty(node.roleDescription)) return node.roleDescription;
  return kind === 'menu' ? 'menu' : kind === 'menuBar' ? 'menu bar' : 'unknown';
}

// `(selectable, selected, disabled, expanded|collapsed, settable[, <type>], sent by me)` [B §6].
function flagsOf(node) {
  const {flags} = node, out = [];
  if (flags.selectable && !flags.selected) out.push('selectable');
  if (flags.selected) out.push('selected');
  if (flags.enabled === false && node.role !== 'AXGroup' && node.role !== 'AXStaticText') out.push('disabled');
  if (flags.disclosable) out.push(flags.expanded ? 'expanded' : 'collapsed');
  if (flags.settable) {
    const type = valueTypeName(node);
    out.push(type === 'string' ? 'settable' : `settable, ${type}`);
  }
  if (node.domClassList?.includes('is-sender')) out.push('sent by me');
  return out.length ? `(${out.join(', ')})` : '';
}

// The vendor's six type names, float, integer, boolean, string, date or unknown (valueTypeName, FUN_10074a794), as the
// engine names them. M0's recordings name a CFNumber "number", which is split by the value.
const VALUE_TYPES = new Set(['float', 'integer', 'boolean', 'string', 'date', 'unknown']);
function valueTypeName({valueType, value}) {
  if (VALUE_TYPES.has(valueType)) return valueType;
  if (typeof value === 'boolean') return 'boolean';
  if (valueType === 'number' || typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'float';
  return 'string';
}

const LONG_PART = 100;   // characters; a part this long, or with a newline, prints after the short ones [B §6]

// The details: title (bare), then the labelled parts in the vendor's order; a repeated value skipped, long parts last,
// a lone part (not Secondary Actions) printed without its label [B §6].
function parts(node, urls) {
  const candidates = [
    [null, node.title], ['Description', node.description], ['Rows', range(node.rowIndexRange)], ['Columns', range(node.columnIndexRange)],
    ['URL', nonEmpty(node.url) ? shortenUrl(node.url, urls) : null], ['Help', node.help], ['Value', node.secure ? SECURE_TEXT : node.valueUnread ? VALUE_UNREAD : valueText(node.value, urls)],
    ['Details', node.valueDescription], ['Placeholder', node.placeholder],
    ['ID', typeof node.identifier === 'string' && !/^(_|NS)/.test(node.identifier) ? node.identifier : null],
    ['Secondary Actions', secondaryActions(node).join(', ')],
  ];
  const seen = new Set(), kept = [];
  for (const [label, value] of candidates) {
    if (!nonEmpty(value)) continue;
    const text = String(value);
    if (seen.has(text)) continue;
    seen.add(text);
    kept.push({label, text});
  }
  const long = part => part.text.length >= LONG_PART || part.text.includes('\n');
  const ordered = [...kept.filter(part => !long(part)), ...kept.filter(long)];
  if (ordered.length === 1 && ordered[0].label !== 'Secondary Actions') return ordered[0].text;
  return ordered.map(part => (part.label ? `${part.label}: ${part.text}` : part.text)).join(', ');
}

// `a-b`, only when lower < upper [B §6], over the closed range the vendor holds: the Skyshot carries the CFRange's
// half-open bounds [location, location + length] (M1a.1's Fetch.swift), so a span of one row or column (a plain table
// cell) prints nothing [golden: Finder's cells, none of which prints Rows or Columns] and a span of n > 1 prints
// `location-(location + n - 1)`.
const range = pair => (Array.isArray(pair) && pair.length === 2 && pair[1] - pair[0] > 1 ? `${pair[0]}-${pair[1] - 1}` : null);

// A value as the vendor prints it: a number as NSNumber describes it (%.16g) [golden: TextEdit's ruler markers], a
// Boolean as on/off [golden: Chrome's tab, "on"], a link's URL shortened, merged text with its links as Markdown.
function valueText(value, urls) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'object' && 'url' in value) return shortenUrl(value.url, urls);
  if (typeof value === 'object' && Array.isArray(value.spans)) {
    return value.spans.map(span => {
      if (!span.url) return span.text;
      const url = shortenUrl(span.url, urls);
      return url === null ? span.text : `[${span.text.replace(/[[\]]/g, match => `\\${match}`)}](${url})`;
    }).join(' ');
  }
  return String(value);
}

// C's %.16g, which NSNumber's description uses: 16 significant digits, trailing zeros dropped, exponent form below
// 1e-4 and from 1e16.
export function formatNumber(number) {
  if (!Number.isFinite(number)) return String(number);
  if (number === 0) return '0';
  const [mantissa, exponentText] = number.toExponential(15).split('e');
  const exponent = Number(exponentText);
  const trim = digits => (digits.includes('.') ? digits.replace(/0+$/, '').replace(/\.$/, '') : digits);
  if (exponent < -4 || exponent >= 16) return `${trim(mantissa)}e${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`;
  return trim(number.toFixed(15 - exponent));
}

// The vendor describes an action by the first of (FUN_1007816a0): a fixed English word (FUN_100783260, its statics at
// 0x1014033e8; so AXRaise prints `Raise` on the Korean mini too [golden]), a custom action's `Name:` (FUN_100783928),
// the system's description (AXUIElementCopyActionDescription, localized to the Mac's language: `zoom the window` in
// TextEdit, `윈도우 확대/축소` in Chrome on the Korean mini), else the action's name (FUN_1007515a8). The engine asks the
// system only past the first two and carries the answer in the Skyshot's `actionDescriptions`. A Skyshot without them
// (M0's recordings) prints the AX name split into words instead (`Zoom Window`, a declared difference in the goldens).
const ACTION_WORDS = {
  AXPress: 'Press', AXPick: 'Pick', AXIncrement: 'Increment', AXDecrement: 'Decrement', AXConfirm: 'Confirm', AXCancel: 'Cancel',
  AXShowDefaultUI: 'Show Default UI', AXShowAlternateUI: 'Show Alternate UI', AXRaise: 'Raise', AXShowMenu: 'Show Menu',
  AXScrollToVisible: 'Scroll to Visible', AXScrollLeftByPage: 'Scroll Left', AXScrollRightByPage: 'Scroll Right',
  AXScrollUpByPage: 'Scroll Up', AXScrollDownByPage: 'Scroll Down', AXDelete: 'Delete', SAIExpand: 'Expand', SAICollapse: 'Collapse',
};
// Kinds press, showMenu and scrollToVisible are not secondary [B §6]; AXPick is the vendor's click action [B §10].
const PRIMARY_ACTIONS = new Set(['AXPress', 'AXPick', 'AXShowMenu', 'AXScrollToVisible']);
const DROPPED_DESCRIPTIONS = new Set(['Add comment', 'Remove unused rows', 'Remove unused columns', 'Remove unused rows and columns']);

// The pseudo-actions SAIExpand and SAICollapse follow a disclosable element's state, last in the vendor's action order
// [E §2.1; golden: Finder's expanded sidebar sections carry one 8-character secondary action].
function secondaryActions(node) {
  if (node.actionsCleared) return [];
  const describe = action => ACTION_WORDS[action] ?? customActionName(action) ?? node.descriptions?.get(action) ?? splitName(action);
  const names = node.actions.filter(action => !PRIMARY_ACTIONS.has(action)).map(describe).filter(name => name && !DROPPED_DESCRIPTIONS.has(name));
  if (node.flags.disclosable) names.push(node.flags.expanded ? 'Collapse' : 'Expand');
  return names;
}

// FUN_100783928: an NSScanner scans `Name:` off, skips whitespace and newlines (its default), and scans up to the next
// newline; null when nothing is left.
function customActionName(action) {
  if (!action.startsWith('Name:')) return null;
  return action.slice(5).replace(/^\s+/, '').split('\n')[0] || null;
}

function splitName(action) {
  return action.replace(/^AX/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}

// ---------------------------------------------------------------------------------------------------------------------
// URLs [B §7]: per URL, webdoc: and data: are not rendered, http(s):, a leading // and the host's www. go; over the
// per-URL limit, the first limit − 1 characters and `…`. Per tree, a budget of 4,000 URL characters: fragments go,
// then queries, then the per-URL limit falls from 120 to 20 in steps of 10.

const URL_BUDGET = 4000;
const DEFAULT_URLS = Object.freeze({includeFragment: true, includeQuery: true, limit: null});

export function shortenUrl(url, {includeFragment, includeQuery, limit} = DEFAULT_URLS) {
  let text = String(url);
  if (/^(webdoc|data):/i.test(text)) return null;
  if (!includeFragment) text = text.replace(/#.*$/s, '');
  if (!includeQuery) text = text.replace(/\?[^#]*/s, '');
  text = text.replace(/^https?:/i, '').replace(/^\/\//, '').replace(/^www\./i, '');
  if (limit !== null && text.length > limit) text = `${text.slice(0, limit - 1)}…`;
  return text;
}

function urlConfiguration(presented) {
  const urls = [];
  (function visit(nodes) {
    for (const node of nodes) {
      if (nonEmpty(node.url)) urls.push(node.url);
      if (node.value && typeof node.value === 'object') {
        if ('url' in node.value) urls.push(node.value.url);
        else for (const span of node.value.spans ?? []) if (span.url) urls.push(span.url);
      }
      visit(node.children);
    }
  })(presented.roots);
  const total = configuration => urls.reduce((sum, url) => sum + (shortenUrl(url, configuration)?.length ?? 0), 0);
  const steps = [DEFAULT_URLS, {...DEFAULT_URLS, includeFragment: false}, {...DEFAULT_URLS, includeFragment: false, includeQuery: false}];
  for (let limit = 120; limit >= 20; limit -= 10) steps.push({includeFragment: false, includeQuery: false, limit});
  return steps.find(configuration => total(configuration) <= URL_BUDGET) ?? steps.at(-1);
}
