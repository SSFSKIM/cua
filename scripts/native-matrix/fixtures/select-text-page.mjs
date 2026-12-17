// #214's loopback page for the select_text cells (../select-text-hosted.mjs): one rich document shown twice, by
// ProseMirror itself (its packages served from SELECT_TEXT_PM, installed by the gate, MIT) and by a plain
// contenteditable holding the same DOM, with a plain input and a textarea as controls. The document carries what a
// ProseMirror document in a real app does: a heading, bullet and ordered lists, a callout whose icon is not editable,
// inline bold, italic and code, an inline image, a hard break, surrogate pairs, a no-break space and a phrase that
// needs a prefix and suffix to be unique.
//
// The page answers commands on an event stream and replies by beacon; every reply carries the document's own id, drawn
// once per load, and its visibility, so the harness takes a reading only from the document it bound at load (as #354's
// kit bound its record to the visible document) and never from a document a reload or a navigation left behind.

// The document, as HTML both editors take (ProseMirror parses it with the schema below; the contenteditable holds it).
export const DOC_HTML = [
  '<h2>Quarterly plan</h2>',
  '<p>We keep the <strong>core team</strong> and ship on time.</p>',
  '<ul><li><p>First item with <em>italic</em> text</p></li><li><p>Second item \u{1F600} emoji</p></li></ul>',
  '<div class="callout"><span class="callout-icon" contenteditable="false">\u{1F4A1}</span><div class="callout-body"><p>Note: keep the budget flat.</p></div></div>',
  '<p>Then we ship no new marketing. Old plans retire.</p>',
  '<ol><li><p>alpha step</p></li><li><p>beta step</p></li></ol>',
  '<p>Run <code>npm test</code> before the \u{1F680} launch.</p>',
  '<p>the cat sat; the cat ran; the dog sat.</p>',
  '<p>price\u00A0100 USD and emoji \u{1F44D}\u{1F3FD} thumbs</p>',
  '<p>line one<br>line two</p>',
  '<p>Logo <img alt="logo" width="16" height="16" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22%3E%3Crect width=%2216%22 height=%2216%22 fill=%22%23c33%22/%3E%3C/svg%3E"> after image.</p>',
  '<p>A <strong>bold <em>mixed</em> run</strong> ends here.</p>',
].join('');

// The controls' values.
export const INPUT_VALUE = 'alpha beta gamma \u{1F600} delta beta';
export const AREA_VALUE = 'first line\nsecond line with \u{1F44D}\u{1F3FD} here\nthird line';

// The ProseMirror packages the page imports, by the path the server answers them at (/pm/<package>/dist/index.js).
export const PM_PACKAGES = Object.freeze(['prosemirror-model', 'prosemirror-state', 'prosemirror-view', 'prosemirror-transform', 'orderedmap']);

export const PAGE = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>select text</title>
<script type="importmap">${JSON.stringify({imports: Object.fromEntries(PM_PACKAGES.map(p => [p, `/pm/${p}/dist/index.js`]))})}</script>
<style>body{font:12px -apple-system,sans-serif;margin:6px;background:#f6f6f6}label{display:block;margin:3px 0 1px;font-weight:600}
.cols{display:flex;gap:8px;align-items:flex-start}.col{width:350px}
.ed{background:#fff;border:1px solid #888;padding:2px 6px;white-space:pre-wrap;word-wrap:break-word;font:12px/1.25 -apple-system,sans-serif}
.ed h2{font-size:13px;margin:2px 0}.ed p{margin:1px 0}.ed ul,.ed ol{margin:1px 0;padding-left:20px}
.callout{display:flex;gap:4px;background:#eef;border-radius:4px;padding:1px 4px;margin:1px 0}.callout-body{flex:1}
input,textarea{width:708px;font:12px -apple-system,sans-serif;box-sizing:border-box}textarea{height:48px}</style>
</head><body>
<label for="input">Plain input</label><input id="input" type="text" aria-label="Plain input" autocomplete="off" spellcheck="false">
<label for="area">Plain textarea</label><textarea id="area" aria-label="Plain textarea" spellcheck="false"></textarea>
<div class="cols"><div class="col"><label>PM editor</label><div id="pmMount"></div></div>
<div class="col"><label>CE editor</label><div id="ce" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="CE editor" spellcheck="false"></div></div></div>
<script type="module">
const DOC_HTML = ${JSON.stringify(DOC_HTML)};
const INPUT_VALUE = ${JSON.stringify(INPUT_VALUE)};
const AREA_VALUE = ${JSON.stringify(AREA_VALUE)};
const lane = new URLSearchParams(location.search).get('lane') || '?';
const doc = crypto.randomUUID();
const send = (path, body) => navigator.sendBeacon(path, JSON.stringify({lane, doc, ...body}));
const ce = document.getElementById('ce'), input = document.getElementById('input'), area = document.getElementById('area');
let pm = null, pmError = null;
try {
  const {Schema, DOMParser} = await import('prosemirror-model');
  const {EditorState} = await import('prosemirror-state');
  const {EditorView} = await import('prosemirror-view');
  const schema = new Schema({
    nodes: {
      doc: {content: 'block+'},
      paragraph: {group: 'block', content: 'inline*', toDOM: () => ['p', 0], parseDOM: [{tag: 'p'}]},
      heading: {group: 'block', content: 'inline*', defining: true, toDOM: () => ['h2', 0], parseDOM: [{tag: 'h2'}]},
      bullet_list: {group: 'block', content: 'list_item+', toDOM: () => ['ul', 0], parseDOM: [{tag: 'ul'}]},
      ordered_list: {group: 'block', content: 'list_item+', toDOM: () => ['ol', 0], parseDOM: [{tag: 'ol'}]},
      list_item: {content: 'paragraph block*', defining: true, toDOM: () => ['li', 0], parseDOM: [{tag: 'li'}]},
      callout: {group: 'block', content: 'paragraph+', defining: true,
        toDOM: () => ['div', {class: 'callout'}, ['span', {class: 'callout-icon', contenteditable: 'false'}, '\\u{1F4A1}'], ['div', {class: 'callout-body'}, 0]],
        parseDOM: [{tag: 'div.callout', contentElement: 'div.callout-body'}]},
      text: {group: 'inline'},
      hard_break: {inline: true, group: 'inline', selectable: false, toDOM: () => ['br'], parseDOM: [{tag: 'br'}]},
      image: {inline: true, group: 'inline', atom: true, draggable: true, attrs: {src: {}, alt: {default: ''}},
        toDOM: n => ['img', {src: n.attrs.src, alt: n.attrs.alt, width: '16', height: '16'}],
        parseDOM: [{tag: 'img[src]', getAttrs: d => ({src: d.getAttribute('src'), alt: d.getAttribute('alt')})}]},
    },
    marks: {
      strong: {toDOM: () => ['strong', 0], parseDOM: [{tag: 'strong'}]},
      em: {toDOM: () => ['em', 0], parseDOM: [{tag: 'em'}]},
      code: {toDOM: () => ['code', 0], parseDOM: [{tag: 'code'}]},
    },
  });
  const parsed = () => { const holder = document.createElement('div'); holder.innerHTML = DOC_HTML; return DOMParser.fromSchema(schema).parse(holder); };
  const view = new EditorView(document.getElementById('pmMount'), {
    state: EditorState.create({doc: parsed()}),
    attributes: {id: 'pm', class: 'ed', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'PM editor', spellcheck: 'false'},
  });
  pm = {view, reset: () => view.updateState(EditorState.create({doc: parsed()}))};
} catch (error) { pmError = String(error && error.message || error).slice(0, 300); }

const reset = () => {
  if (pm) pm.reset();
  ce.innerHTML = DOC_HTML;
  input.value = INPUT_VALUE;
  area.value = AREA_VALUE;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  getSelection().removeAllRanges();
};
const within = (el, node) => !!node && (el === node || el.contains(node));
// The DOM's own selection in an editor: its text, whether it lies in the editor, and 12 characters of text each side.
const editorSelection = el => {
  const s = getSelection();
  const out = {domText: s.toString(), collapsed: s.isCollapsed, rangeCount: s.rangeCount,
    inside: s.rangeCount > 0 && within(el, s.anchorNode) && within(el, s.focusNode)};
  if (out.inside) {
    const r = s.getRangeAt(0);
    const before = document.createRange(); before.selectNodeContents(el); before.setEnd(r.startContainer, r.startOffset);
    const after = document.createRange(); after.selectNodeContents(el); after.setStart(r.endContainer, r.endOffset);
    const b = before.toString(), a = after.toString();
    out.before = b.slice(-12); out.after = a.slice(0, 12); out.offset = b.length;
  }
  return out;
};
const state = which => {
  const out = {visibility: document.visibilityState, hasFocus: document.hasFocus(), active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName.toLowerCase()) : null, pmError};
  if (which === 'pm' && pm) {
    const {from, to, empty} = pm.view.state.selection, d = pm.view.state.doc;
    const between = (a, b) => d.textBetween(Math.max(0, a), Math.min(d.content.size, b), '\\n', '\\ufffc');
    Object.assign(out, editorSelection(pm.view.dom), {pm: {from, to, empty, text: between(from, to), before: between(from - 12, from), after: between(to, to + 12), focused: pm.view.hasFocus()}});
  } else if (which === 'ce') {
    Object.assign(out, editorSelection(ce));
  } else if (which === 'input' || which === 'area') {
    const el = which === 'input' ? input : area, s = el.selectionStart, e = el.selectionEnd;
    Object.assign(out, {value: el.value, start: s, end: e, domText: el.value.slice(s, e), collapsed: s === e, inside: document.activeElement === el,
      before: el.value.slice(Math.max(0, s - 12), s), after: el.value.slice(e, e + 12)});
  }
  return out;
};
reset();
const commands = new EventSource('/commands?lane=' + encodeURIComponent(lane));
commands.onmessage = m => {
  let c; try { c = JSON.parse(m.data); } catch { return; }
  if (c.op === 'reset') reset();
  send('/reply', {id: c.id, op: c.op, state: state(c.which), at: Date.now()});
};
commands.onopen = () => send('/load', {at: Date.now(), ua: navigator.userAgent, pm: !!pm, pmError});
</script></body></html>
`;
