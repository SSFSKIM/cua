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

// The inline image the documents hold.
const LOGO = '<img alt="logo" width="16" height="16" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22%3E%3Crect width=%2216%22 height=%2216%22 fill=%22%23c33%22/%3E%3C/svg%3E">';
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
  `<p>Logo ${LOGO} after image.</p>`,
  '<p>A <strong>bold <em>mixed</em> run</strong> ends here.</p>',
].join('');

// The controls' values.
export const INPUT_VALUE = 'alpha beta gamma \u{1F600} delta beta';
export const AREA_VALUE = 'first line\nsecond line with \u{1F44D}\u{1F3FD} here\nthird line';
// #214's last round: a small rich editor whose text repeats within one block's shift ("11" twice, overlapping, in
// "111.00" after one paragraph: Safari's write lands a unit late there and still reads "11"), a plain textarea whose
// words repeat after line breaks (a textarea's write does not shift: "so" repeats within the three units the rule for
// rich editors allows after three breaks), and an input the page turns into a password field when it takes focus
// (after select_text's search, before its read-back).
export const MINI_HTML = '<p>Z</p><p>111.00</p>';
export const AREA2_VALUE = 'header\nthe cat sat; the cat ran\n\nso so good';
export const SECURE_VALUE = 'open sesame words';
// #715's high review: a password field right before the rich editors in the document, which no marker read may reach;
// an editor with blank paragraphs at its start and end, a one-character block before the last, and an ordered list
// whose item text begins with its own number; and an editor whose focus handler renders its blocks anew, moving a block
// break so that Chromium's marker text (no unit per block break) reads the same before and after.
export const PASSWORD_VALUE = 'hunter2 swordfish';
export const EDGE_HTML = '<p><br></p><p>Hello there</p><ol><li><p>1 of 3</p></li><li><p>2 of 3</p></li></ol><p>alpha</p><p>Z</p><p><br></p>';
export const REFLOW_HTML = '<p>one two</p><p>three</p>';
export const REFLOWED_HTML = '<p>one</p><p> twothree</p>';
// #715's last re-review, a row per case: an editor with a password field right before and right after it, nothing
// between (Chromium's marker order puts a block's end and the next block's start at one place, so the editor's ends tie
// the passwords'); an editor whose focus handler moves its bold from the first of two like words to the second (the same
// text, another Markdown rendering; two paragraphs, so WebKit's marker text is not its value and the marker route takes
// it); an editor whose list items hold their text bare, with no paragraph.
export const TIE_BEFORE_VALUE = 'crimson lantern';
export const TIE_AFTER_VALUE = 'velvet harbor';
export const PASSWORDS = Object.freeze([PASSWORD_VALUE, TIE_BEFORE_VALUE, TIE_AFTER_VALUE]);
export const TIE_HTML = '<p>Top line here</p><p>bottom words</p>';
export const BOLD_HTML = '<p>one <strong>cat</strong> and cat</p><p>end</p>';
export const BOLD_MOVED_HTML = '<p>one cat and <strong>cat</strong></p><p>end</p>';
export const BARE_HTML = '<ul><li>first bare</li><li>bare item end</li></ul><p>after list</p>';
// #742's live row (../type-rich-hosted.mjs): a document the plain editor holds for that row alone (`reset`'s `doc`),
// where an image before the caret evens out the paragraph break, so Safari's range at a caret right before the second
// image is its value's place (one unit each for the break and the image; two breaks in the value, none for the image).
export const EVENED_HTML = `<p>Top line</p><p>${LOGO}mid${LOGO}tail end</p>`;
// #719's div-line rows: one `<div>` per line, with a list before the caret (the marker text shows its bullet, so the
// markers place the selection) and without one (the marker text is the value where each line shows one break, so they
// place nothing and main's read-back runs), the caret at the same spot in both.
export const DIVS_LIST_HTML = '<div>Top line</div><ul><li>point one</li></ul><div>alpha words</div><div>last line</div>';
export const DIVS_PLAIN_HTML = '<div>Top line</div><div>point one</div><div>alpha words</div><div>last line</div>';
// #742's own shape, live (../type-rich-hosted.mjs, `divImage*`): the div-line document with its list, an inline image
// right after "alpha", where the caret goes; the Safari fake's `divs beforeImage` (one break per line, the markers placing
// the selection, the image right after the caret).
export const DIVS_IMAGE_HTML = `<div>Top line</div><ul><li>point one</li></ul><div>alpha${LOGO} words</div><div>last line</div>`;
const CONTENTS = {evened: EVENED_HTML, divsList: DIVS_LIST_HTML, divsPlain: DIVS_PLAIN_HTML, divsImage: DIVS_IMAGE_HTML};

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
input,textarea{width:708px;font:12px -apple-system,sans-serif;box-sizing:border-box}textarea{height:48px}
.row{display:flex;gap:8px;align-items:flex-start;margin-top:6px}.row #mini{width:120px}.row #area2{width:240px;height:34px}.row #secure{width:180px}
.row #bold{width:160px}
.row #edge{width:200px}.stack{display:flex;flex-direction:column;gap:4px;width:180px}.stack input{width:100%}
#pw{display:block;width:200px;margin:3px 0}</style>
</head><body>
<label for="input">Plain input</label><input id="input" type="text" aria-label="Plain input" autocomplete="off" spellcheck="false">
<label for="area">Plain textarea</label><textarea id="area" aria-label="Plain textarea" spellcheck="false"></textarea>
<input id="pw" type="password" aria-label="Password" autocomplete="off">
<div class="cols"><div class="col"><label>PM editor</label><div id="pmMount"></div></div>
<div class="col"><label>CE editor</label><div id="ce" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="CE editor" spellcheck="false"></div></div></div>
<div class="row"><div id="mini" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Mini editor" spellcheck="false"></div>
<textarea id="area2" aria-label="Second textarea" spellcheck="false"></textarea>
<input id="secure" type="text" aria-label="Turning input" autocomplete="off" spellcheck="false">
<div id="bold" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Bold editor" spellcheck="false"></div></div>
<div class="row"><div id="edge" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Edge editor" spellcheck="false"></div>
<div class="stack"><div id="reflow" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Reflow editor" spellcheck="false"></div>
<div id="bare" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Bare list editor" spellcheck="false"></div></div>
<div class="stack"><input id="pwA" type="password" aria-label="Password before" autocomplete="off"><div id="tie" class="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Tie editor" spellcheck="false"></div><input id="pwB" type="password" aria-label="Password after" autocomplete="off"></div></div>
<script type="module">
const DOC_HTML = ${JSON.stringify(DOC_HTML)};
const INPUT_VALUE = ${JSON.stringify(INPUT_VALUE)};
const AREA_VALUE = ${JSON.stringify(AREA_VALUE)};
const MINI_HTML = ${JSON.stringify(MINI_HTML)};
const AREA2_VALUE = ${JSON.stringify(AREA2_VALUE)};
const SECURE_VALUE = ${JSON.stringify(SECURE_VALUE)};
const PASSWORD_VALUE = ${JSON.stringify(PASSWORD_VALUE)};
const EDGE_HTML = ${JSON.stringify(EDGE_HTML)};
const REFLOW_HTML = ${JSON.stringify(REFLOW_HTML)};
const REFLOWED_HTML = ${JSON.stringify(REFLOWED_HTML)};
const TIE_BEFORE_VALUE = ${JSON.stringify(TIE_BEFORE_VALUE)};
const TIE_AFTER_VALUE = ${JSON.stringify(TIE_AFTER_VALUE)};
const TIE_HTML = ${JSON.stringify(TIE_HTML)};
const BOLD_HTML = ${JSON.stringify(BOLD_HTML)};
const BOLD_MOVED_HTML = ${JSON.stringify(BOLD_MOVED_HTML)};
const BARE_HTML = ${JSON.stringify(BARE_HTML)};
const CONTENTS = ${JSON.stringify(CONTENTS)};
const lane = new URLSearchParams(location.search).get('lane') || '?';
const doc = crypto.randomUUID();
const send = (path, body) => navigator.sendBeacon(path, JSON.stringify({lane, doc, ...body}));
const ce = document.getElementById('ce'), input = document.getElementById('input'), area = document.getElementById('area');
const mini = document.getElementById('mini'), area2 = document.getElementById('area2'), secure = document.getElementById('secure');
const pw = document.getElementById('pw'), edge = document.getElementById('edge'), reflow = document.getElementById('reflow');
const pwA = document.getElementById('pwA'), pwB = document.getElementById('pwB'), tie = document.getElementById('tie');
const bold = document.getElementById('bold'), bare = document.getElementById('bare');
// The reflowing editor: rendered anew once, in its own focus handler, after each reset; the bold editor likewise, its
// bold moved to the other word.
let reflowed = 0, moved = 0;
reflow.addEventListener('focus', () => { if (!reflowed) { reflow.innerHTML = REFLOWED_HTML; reflowed++; } });
bold.addEventListener('focus', () => { if (!moved) { bold.innerHTML = BOLD_MOVED_HTML; moved++; } });
// The turning input: a password field from the moment it takes focus (its type switched in the focus handler itself).
let turned = 0;
secure.addEventListener('focus', () => { if (secure.type !== 'password') { secure.type = 'password'; turned++; } });
// #716's wrong modes (../type-rich-hosted.mjs), set by \`reset\` and off by default: the editors mangle what is typed
// into them, so type_text's read-back must answer typeUnconfirmed. \`drop\` loses every Q, \`swap\` makes it an O,
// \`extra\` doubles every X, \`elsewhere\` puts the first text typed (and so what follows it) at the start of
// "the cat sat", and \`otherSide\` puts it across the block break the caret is at (the end of a block for the next one's
// start, or back): a place the field reports at the same range offset. #742's \`late\` puts it past an image right
// after the caret, where the value reads the same. #719's \`early\` puts it before an image right before the caret, and
// its \`imageTaken\` deletes that image and puts the text where it was: Safari's value shows nothing of an image and its
// AX range counts it as nothing, so both read as the right text does. #719's \`hardBreak\` makes a Return a \`<br>\` (the
// page's own insertLineBreak) where the editor would split its block.
const ELSEWHERE = 'the cat sat;';
let wrong = null, wrongMoved = false;
const wrongInput = text => {
  if (!wrong) return null;
  if (wrong === 'drop' && text === 'Q') return {text: ''};
  if (wrong === 'swap' && text === 'Q') return {text: 'O'};
  if (wrong === 'extra' && text === 'X') return {text: 'XX'};
  if (['elsewhere', 'otherSide', 'late', 'early', 'imageTaken'].includes(wrong) && !wrongMoved) { wrongMoved = true; return {text, to: wrong}; }
  return null;
};
let pm = null, pmError = null;
try {
  const {Schema, DOMParser} = await import('prosemirror-model');
  const {EditorState, Selection, TextSelection} = await import('prosemirror-state');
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
    // #716's wrong modes (\`wrongInput\`): ProseMirror's own hook for typed text, which takes it over.
    handleTextInput: (view, from, to, text) => {
      const plan = wrongInput(text);
      if (!plan) return false;
      const {state} = view;
      let at = from, end = to;
      if (plan.to === 'elsewhere') {
        state.doc.descendants((node, pos) => {
          if (node.isText && at === from) { const i = node.text.indexOf(ELSEWHERE); if (i >= 0) at = pos + i; }
          return at === from;
        });
        end = at;
      } else if (plan.to === 'otherSide') {
        const $from = state.doc.resolve(from);
        const next = $from.parentOffset === $from.parent.content.size ? Selection.findFrom(state.doc.resolve($from.after()), 1, true)
          : $from.parentOffset === 0 ? Selection.findFrom(state.doc.resolve($from.before()), -1, true) : null;
        if (next) { at = next.from; end = next.from; }
      }
      const tr = state.tr.insertText(plan.text, at, end);
      tr.setSelection(TextSelection.create(tr.doc, at + plan.text.length));
      view.dispatch(tr);
      return true;
    },
  });
  pm = {view, reset: () => view.updateState(EditorState.create({doc: parsed()}))};
} catch (error) { pmError = String(error && error.message || error).slice(0, 300); }

const reset = (mode, content) => {
  wrong = mode || null;
  wrongMoved = false;
  if (pm) pm.reset();
  ce.innerHTML = Object.hasOwn(CONTENTS, content ?? '') ? CONTENTS[content] : DOC_HTML;
  input.value = INPUT_VALUE;
  area.value = AREA_VALUE;
  mini.innerHTML = MINI_HTML;
  area2.value = AREA2_VALUE;
  secure.type = 'text';
  secure.value = SECURE_VALUE;
  turned = 0;
  pw.value = PASSWORD_VALUE;
  edge.innerHTML = EDGE_HTML;
  reflow.innerHTML = REFLOW_HTML;
  reflowed = 0;
  pwA.value = TIE_BEFORE_VALUE;
  pwB.value = TIE_AFTER_VALUE;
  tie.innerHTML = TIE_HTML;
  bold.innerHTML = BOLD_HTML;
  moved = 0;
  bare.innerHTML = BARE_HTML;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  getSelection().removeAllRanges();
  // Every row starts from the page's top: a focus that scrolled an editor into view leaves no field above off the page
  // (run 50567729408: the plain input off the page after the bottom editors' rows).
  window.scrollTo(0, 0);
};
const within = (el, node) => !!node && (el === node || el.contains(node));
// The CE editors' wrong modes: the browser's own insertion of typed text, taken over before it lands.
for (const el of [ce, mini]) el.addEventListener('beforeinput', e => {
  if (wrong === 'hardBreak' && e.inputType === 'insertParagraph') { e.preventDefault(); document.execCommand('insertLineBreak'); return; }
  if (e.inputType !== 'insertText' || typeof e.data !== 'string') return;
  const plan = wrongInput(e.data);
  if (!plan) return;
  e.preventDefault();
  if (plan.to === 'elsewhere' || plan.to === 'otherSide') {
    const sr = serial(el), s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
    let place = null;
    if (plan.to === 'elsewhere') {
      const i = sr.text.indexOf(ELSEWHERE);
      if (i >= 0 && sr.at[i]) place = sr.at[i];
    } else if (r && sr.start !== null) {
      let q = sr.start;
      if (sr.text[q] === BREAK) { while (q < sr.text.length && !sr.at[q]) q++; if (sr.at[q]) place = sr.at[q]; }
      else if (q > 0 && sr.text[q - 1] === BREAK) { q--; while (q > 0 && !sr.at[q]) q--; if (sr.at[q]) place = [sr.at[q][0], sr.at[q][1] + 1]; }
    }
    if (place) s.collapse(place[0], place[1]);
  } else if (plan.to === 'late') {
    const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
    if (r) {
      const c = r.startContainer, o = r.startOffset;
      const next = c.nodeType === 3 ? (o === c.nodeValue.length ? c.nextSibling : null) : c.childNodes[o];
      if (next && next.nodeName === 'IMG') s.collapse(next.parentNode, Array.prototype.indexOf.call(next.parentNode.childNodes, next) + 1);
    }
  } else if (plan.to === 'early' || plan.to === 'imageTaken') {
    // The image right before the caret: a caret at a text node's start past it, or at an element offset right after it.
    const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
    if (r) {
      const c = r.startContainer, o = r.startOffset;
      const prev = c.nodeType === 3 ? (o === 0 ? c.previousSibling : null) : c.childNodes[o - 1];
      if (prev && prev.nodeName === 'IMG') {
        const parent = prev.parentNode, at = Array.prototype.indexOf.call(parent.childNodes, prev);
        if (plan.to === 'imageTaken') { prev.remove(); if (c.nodeType === 3) s.collapse(c, 0); else s.collapse(parent, at); }
        else s.collapse(parent, at);
      }
    }
  }
  if (plan.text) document.execCommand('insertText', false, plan.text);
}, true);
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
// #214's fallback rows (../select-text-fallback.mjs): the editor's text with each block's start as U+2029, a hard
// break as \\n and an image as U+FFFC, and the DOM selection's ends as offsets into it, so a selection is judged at its
// exact place (a caret at a paragraph's end reads apart from one at the next paragraph's start, an end before an image
// from one after it). ProseMirror's own separator and trailing-break hacks are not text.
const BLOCK_TAGS = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'UL', 'OL', 'DIV', 'BLOCKQUOTE', 'PRE']);
const BREAK = '\\u2029';
const serial = el => {
  const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
  const out = {text: '', start: null, end: null, images: 0, at: []};
  const mark = (node, offset) => {
    if (!r) return;
    if (out.start === null && node === r.startContainer && offset === r.startOffset) out.start = out.text.length;
    if (out.end === null && node === r.endContainer && offset === r.endOffset) out.end = out.text.length;
  };
  const walk = node => {
    if (node.nodeType === 3) {
      const base = out.text.length, length = node.nodeValue.length;
      if (r && out.start === null && node === r.startContainer) out.start = base + Math.min(r.startOffset, length);
      if (r && out.end === null && node === r.endContainer) out.end = base + Math.min(r.endOffset, length);
      for (let k = 0; k < length; k++) out.at[base + k] = [node, k];
      out.text += node.nodeValue;
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.classList && (node.classList.contains('ProseMirror-separator') || node.classList.contains('ProseMirror-trailingBreak'))) return;
    if (node.tagName === 'BR') { out.text += '\\n'; return; }
    if (node.tagName === 'IMG') { out.images++; out.text += '\\ufffc'; return; }
    if (node !== el && BLOCK_TAGS.has(node.tagName) && out.text.length) out.text += BREAK;
    const kids = node.childNodes;
    for (let k = 0; k < kids.length; k++) { mark(node, k); walk(kids[k]); }
    mark(node, kids.length);
  };
  walk(el);
  out.inside = !!r && within(el, r.startContainer) && within(el, r.endContainer);
  return out;
};
// #716: the DOM selection set in an editor, focused first, from one text place to another: \`{want, edge}\`, just before
// the first character of \`want\` (edge 'start') or just after its last ('end'), so a place at a block break is the end of
// the block before it or the start of the one after, as given.
const placeOf = (sr, spec) => {
  const i = sr.text.indexOf(spec.want);
  if (i < 0 || sr.text.indexOf(spec.want, i + 1) >= 0) return null;
  if (spec.edge === 'end') { const p = sr.at[i + spec.want.length - 1]; return p ? [p[0], p[1] + 1] : null; }
  return sr.at[i] ?? null;
};
const fieldOf = which => (which === 'input' ? input : which === 'area' ? area : which === 'area2' ? area2 : null);
const select = (which, from, to) => {
  const field = fieldOf(which);
  if (field) {
    const at = spec => { const i = field.value.indexOf(spec.want); return i < 0 || field.value.indexOf(spec.want, i + 1) >= 0 ? null : spec.edge === 'end' ? i + spec.want.length : i; };
    const a = at(from), b = at(to ?? from);
    if (a === null || b === null) return {error: 'the text is not there once'};
    field.focus();
    field.setSelectionRange(a, b);
    return null;
  }
  const el = editorOf(which);
  if (!el) return {error: 'no editor'};
  if (which === 'pm' && pm) pm.view.focus(); else el.focus();
  const sr = serial(el), a = placeOf(sr, from), b = placeOf(sr, to ?? from);
  if (!a || !b) return {error: 'the text is not there once'};
  getSelection().setBaseAndExtent(a[0], a[1], b[0], b[1]);
  return null;
};
const EDITORS = {ce, mini, edge, reflow, tie, bold, bare};
const editorOf = which => (which === 'pm' ? pm && pm.view.dom : EDITORS[which] ?? null);
// Where a click lands just before the first character of \`want\` (edge 'start': in that character's left quarter) or
// just after its last (edge 'end': 3 px right of it; inside the narrow last character, as a period, the click fell
// before it in run 49988018867), in the page's own coordinates, with the editor's box: the harness places it on the
// screen by the editor's frame in the observation.
const point = (which, want, edge) => {
  const el = editorOf(which);
  if (!el) return {error: 'no editor'};
  const sr = serial(el), i = sr.text.indexOf(want);
  if (i < 0 || sr.text.indexOf(want, i + 1) >= 0) return {error: 'the text is not there once'};
  const graphemes = [...new Intl.Segmenter('en', {granularity: 'grapheme'}).segment(want)];
  const g = edge === 'end' ? graphemes[graphemes.length - 1] : graphemes[0];
  const from = sr.at[i + g.index], to = sr.at[i + g.index + g.segment.length - 1];
  if (!from || !to) return {error: 'the character is no text'};
  const range = document.createRange();
  range.setStart(from[0], from[1]);
  range.setEnd(to[0], to[1] + 1);
  const rect = range.getBoundingClientRect(), box = el.getBoundingClientRect();
  const dx = Math.min(2, rect.width / 4);
  return {x: edge === 'end' ? rect.right + 3 : rect.left + dx, y: rect.top + rect.height / 2, char: rect.toJSON(), editor: box.toJSON()};
};
const state = which => {
  const out = {visibility: document.visibilityState, hasFocus: document.hasFocus(), active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName.toLowerCase()) : null, pmError};
  if (which === 'pm' && pm) {
    const {from, to, empty} = pm.view.state.selection, d = pm.view.state.doc;
    const between = (a, b) => d.textBetween(Math.max(0, a), Math.min(d.content.size, b), '\\n', '\\ufffc');
    Object.assign(out, editorSelection(pm.view.dom), {pm: {from, to, empty, text: between(from, to), before: between(from - 12, from), after: between(to, to + 12), focused: pm.view.hasFocus()}});
    const {at, ...kept} = serial(pm.view.dom);
    out.serial = kept;
  } else if (Object.hasOwn(EDITORS, which)) {
    const el = editorOf(which);
    Object.assign(out, editorSelection(el));
    const {at, ...kept} = serial(el);
    out.serial = kept;
    if (which === 'reflow') out.reflowed = reflowed;
    if (which === 'bold') out.moved = moved;
  } else if (which === 'input' || which === 'area' || which === 'area2') {
    const el = which === 'input' ? input : which === 'area' ? area : area2, s = el.selectionStart, e = el.selectionEnd;
    Object.assign(out, {value: el.value, start: s, end: e, domText: el.value.slice(s, e), collapsed: s === e, inside: document.activeElement === el,
      before: el.value.slice(Math.max(0, s - 12), s), after: el.value.slice(e, e + 12)});
  } else if (which === 'secure') {
    // Never the field's text once it is a password field: only its type, whether it turned, and its selection's offsets.
    Object.assign(out, {type: secure.type, turned, start: secure.selectionStart, end: secure.selectionEnd, inside: document.activeElement === secure,
      collapsed: secure.selectionStart === secure.selectionEnd});
  }
  return out;
};
reset(null);
const commands = new EventSource('/commands?lane=' + encodeURIComponent(lane));
commands.onmessage = m => {
  let c; try { c = JSON.parse(m.data); } catch { return; }
  if (c.op === 'reset') reset(c.wrong, c.doc);
  if (c.op === 'select') {
    const failed = select(c.which, c.from, c.to);
    if (failed) { send('/reply', {id: c.id, op: c.op, state: failed, at: Date.now()}); return; }
    // ProseMirror takes the DOM's selection on its selectionchange: the reply waits a frame for it.
    setTimeout(() => send('/reply', {id: c.id, op: c.op, state: state(c.which), at: Date.now()}), 50);
    return;
  }
  send('/reply', {id: c.id, op: c.op, state: c.op === 'point' ? point(c.which, c.want, c.edge) : state(c.which), at: Date.now()});
};
commands.onopen = () => send('/load', {at: Date.now(), ua: navigator.userAgent, pm: !!pm, pmError});
</script></body></html>
`;
