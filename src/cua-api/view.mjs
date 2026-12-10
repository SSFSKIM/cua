// cua's scoped observation views (#658; docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, Decision Log,
// the #658 entry): what `getAXState({root, depth})` prints, and the outline a plain observation prints in place of a
// text past OUTLINE_CAP. Pure, over an already numbered tree whose nodes are {index, text, detailText, unnamed,
// children}: the line `<tabs><index> <text>[ <detailText>]` is the renderer's own, and a node's index is the one the
// full tree prints, so every index a view or an outline prints is the full tree's (the numbering is made before anything
// is chosen).
//
// - A node the platform's renderer marks `unnamed` (a group, by its role, whose line is the bare role word `container`:
//   no flags, no parts, no `(showing …)`) is transparent: it prints no line and counts for no level; its children take
//   its place. The role decides, not the text: a menu item titled `container` prints the same text.
// - `depth` counts the levels printed below the root, or below the window's top level when there is no root; a node at
//   the cut with anything under it ends ` (+k)`, k the elements under it a deeper view would print.
// - Every line but the root's has its text (with its `(showing …)`) cut at VIEW_LINE_CAP characters, ending
//   `…(+n chars)`, at the last whitespace before the cap: a word, a URL or a token is printed whole or not at all, so a
//   cut never prints part of a stored secret the tool result's guard would only recognize whole.
// - Nothing is merged: each printed element is its own line with its own index (the #658 entry's second invariant).
//
// Two copies with the same bytes: src/services/engine/view.mjs (macOS, cua's engine service) and src/cua-api/view.mjs
// (the Linux facade), since the kernel reads only src/cua-api and the macOS service imports nothing from there (ruling
// 1186, as src/cua-api/line-breaks.mjs copies render.mjs's escapeLineBreaks). test/services-engine-view.test.mjs keeps
// them equal.

export const VIEW_LINE_CAP = 300;
// A plain observation whose text is longer than this prints an outline instead (the owner's ruling on #658's decision
// 1): about the largest tree that still leaves a first call room for the 15,000 to 20,000 characters of documentation.
export const OUTLINE_CAP = 30_000;
// The outline prints the deepest level whose text fits this.
export const OUTLINE_BUDGET = 12_000;

const transparent = node => node.unnamed === true;
// A node's children as a view sees them: each transparent child replaced by its own, repeatedly.
export const viewChildren = node => node.children.flatMap(child => (transparent(child) ? viewChildren(child) : [child]));

// The first node in `forest` (preorder, transparent nodes included) whose index is `index`, or null.
export function findNode(forest, index) {
  const wanted = String(index);
  for (const node of forest) {
    if (String(node.index) === wanted) return node;
    const found = findNode(node.children, index);
    if (found) return found;
  }
  return null;
}

// `text` cut at the cap, at the last whitespace at or before it (nothing of a first word longer than the cap).
export function capText(text) {
  if (text.length <= VIEW_LINE_CAP) return text;
  const space = text.slice(0, VIEW_LINE_CAP + 1).search(/\s\S*$/);
  const cut = space < 0 ? 0 : space;
  return `${text.slice(0, cut)}…(+${text.length - cut} chars)`;
}

// Every line a view of `tops` can print, in preorder: {level, line, count}, count the elements under it in the view.
// The tops print at level 0; with `uncappedRoot` their own text is never cut (a `root` view's root).
export function viewEntries(tops, {uncappedRoot = false} = {}) {
  const entries = [];
  const visit = (node, level) => {
    const at = entries.length;
    const own = `${node.text}${node.detailText ? ` ${node.detailText}` : ''}`;
    entries.push({level, line: `${'\t'.repeat(level)}${node.index} ${uncappedRoot && level === 0 ? own : capText(own)}`, count: 0});
    for (const child of viewChildren(node)) visit(child, level + 1);
    entries[at].count = entries.length - at - 1;
  };
  for (const top of tops) visit(top, 0);
  return entries;
}

// The lines of `entries` down to `depth` (all of them when it is undefined), each line at the cut ending ` (+k)`.
export function cutLines(entries, depth) {
  const lines = [];
  for (const entry of entries) {
    if (depth !== undefined && entry.level > depth) continue;
    lines.push(depth !== undefined && entry.level === depth && entry.count > 0 ? `${entry.line} (+${entry.count})` : entry.line);
  }
  return lines;
}

// The view lines of a whole tree (`forest`, its top-level nodes) or of the node `root` names in it, down to `depth`; null
// when `root` names no node of it.
export function viewLines(forest, {root, depth} = {}) {
  if (root === undefined) return cutLines(viewEntries(viewChildren({children: forest})), depth);
  const node = findNode(forest, root);
  return node ? cutLines(viewEntries([node], {uncappedRoot: true}), depth) : null;
}

// The outline of `forest`: the deepest depth whose text, `fixed` characters around the lines (header, markers, hint,
// trailer), fits OUTLINE_BUDGET; never less than the top level. -> {lines, depth, complete}: complete when every level
// is printed (only lines were cut).
export function outline(forest, fixed) {
  const entries = viewEntries(viewChildren({children: forest}));
  let deepest = 0;
  for (const entry of entries) if (entry.level > deepest) deepest = entry.level;
  const lineChars = new Array(deepest + 1).fill(0), cutChars = new Array(deepest + 1).fill(0);
  for (const entry of entries) {
    lineChars[entry.level] += entry.line.length + 1;
    if (entry.count > 0) cutChars[entry.level] += ` (+${entry.count})`.length;
  }
  let total = fixed, depth = 0;
  for (let level = 0; level <= deepest; level++) {
    total += lineChars[level];
    if (level > 0 && total + cutChars[level] > OUTLINE_BUDGET) break;
    depth = level;
  }
  return {lines: cutLines(entries, depth), depth, complete: depth >= deepest};
}

// The line an outline adds after the tree: what the observation would have cost, and how to read the rest.
export function outlineHint({length, depth, complete}) {
  const head = `[outline: this observation is ${length} characters, past the ${OUTLINE_CAP} one read prints, so`;
  if (complete) return `${head} its long lines are cut and unnamed containers left out. Read one element whole with getAXState({root: <index>}).]`;
  return `${head} the tree is shown to depth ${depth}, unnamed containers left out and long lines cut; a line ending (+k) holds k more elements. Read under one with getAXState({root: <index>, depth: 1}), or deeper with getAXState({depth: ${depth + 1}}).]`;
}

// The shape a view's options must have: `root` an element index (a non-negative integer), `depth` a non-negative
// integer, each optional. -> {root, depth, view} with view true when either is given; throws on any other value.
export function viewOptions(options) {
  const root = options?.root, depth = options?.depth;
  if (root !== undefined && !(Number.isSafeInteger(root) && root >= 0)) throw new TypeError('root must be an element ID: a non-negative integer from the accessibility tree');
  if (depth !== undefined && !(Number.isSafeInteger(depth) && depth >= 0)) throw new TypeError('depth must be a non-negative integer');
  return {root, depth, view: root !== undefined || depth !== undefined};
}
