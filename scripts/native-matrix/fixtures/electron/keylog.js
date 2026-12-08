// The key-log page (#663 and #664's hosted cells, scripts/native-matrix/focus-space-device.mjs; ./main.js
// --cua-fixture-page=keylog, loaded by ./renderer.js): below the fixture's own controls, two fields (Keys A, a textarea;
// Keys B, a one-line input, so the two differ in role), a palette input that ⌘K opens and focuses after a random 30-80 ms,
// as a command palette mounting its input does, and a tab row (Tab One, Tab Two, and Tab Dead, whose click does nothing).
// For the click-armed settle (#663's D1): an "Open reply" button that takes focus as it is clicked (as a mouse click on a
// button gives it, whatever route clicks it) and focuses a Reply input it shows 120 ms later (or reset's
// `replyDelayMs`), as a "Reply" or "New chat" button mounting an autofocusing composer does; a Bold button a mouse
// click does not focus (its mousedown prevented, as an editor's toolbar does; Chromium's AXPress focuses it anyway, run
// 47881197443); and a rich editor (a contenteditable textbox holding one line of text).
//
// Every key down is logged in the capture phase, before any handler of the page, with the element it landed in and two
// times: the event's own (`at`, performance.timeOrigin + timeStamp, which Chromium takes from the native event, so
// about when it was posted) and the handler's (`handledAt`). Each focus the page moves itself (the palette's, the move
// after `moveAfter` characters in Keys A, a control's) is logged where it is called, since a page in an inactive window
// sets its focused element without firing focus events; the focus events that do fire are logged too. Lines go to the
// main process through the preload bridge, which appends them to the key log; the harness's control requests come back
// the same way and each is answered by a `control` line holding the page's state.
(() => {
  const now = () => performance.timeOrigin + performance.now();
  const log = line => window.cuaFixture?.keylog(JSON.stringify(line));
  const name = element => element?.id || (element === document.body ? 'body' : element ? element.tagName.toLowerCase() : null);
  const make = (tag, props, attributes = {}) => {
    const element = Object.assign(document.createElement(tag), props);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const off = {autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false'};
  const keysA = make('textarea', {id: 'keysA', rows: 3}, {'aria-label': 'Keys A', ...off});
  const keysB = make('input', {id: 'keysB', type: 'text'}, {'aria-label': 'Keys B', ...off});
  const palette = make('input', {id: 'palette', type: 'text', hidden: true}, {'aria-label': 'Palette', ...off});
  const tablist = make('div', {}, {role: 'tablist', 'aria-label': 'Fixture tabs'});
  const tabs = ['One', 'Two', 'Dead'].map(label => make('button', {id: `tab${label}`, type: 'button', textContent: `Tab ${label}`}, {role: 'tab', 'aria-selected': 'false'}));
  tablist.append(...tabs);
  const EDITOR_TEXT = 'the editor holds one line of text for a click to land in';
  let replyDelayMs = 120;  // reset's `replyDelayMs` sets it
  const replyButton = make('button', {id: 'replyButton', type: 'button', textContent: 'Open reply'});
  const bold = make('button', {id: 'bold', type: 'button', textContent: 'Bold'});
  const toolbar = make('div', {id: 'toolbar'}, {role: 'toolbar', 'aria-label': 'Fixture toolbar'});
  toolbar.append(replyButton, bold);
  const reply = make('input', {id: 'reply', type: 'text', hidden: true}, {'aria-label': 'Reply', ...off});
  const editor = make('div', {id: 'editor', contentEditable: 'true', textContent: EDITOR_TEXT}, {role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Editor', spellcheck: 'false'});
  const section = make('section', {id: 'keylog'});
  section.append(palette, keysA, keysB, tablist, toolbar, editor, reply);  // the Reply last: shown, it moves nothing
  document.body.classList.add('keylog');
  document.querySelector('main').append(section);

  let moveAfter = null, moved = false, paletteTimer = null, replyTimer = null, bolds = 0;
  const selectTab = id => { for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.id === id)); };
  const selectedTab = () => tabs.find(tab => tab.getAttribute('aria-selected') === 'true')?.id ?? null;
  const focusTo = (element, why) => { element.focus(); log({kind: 'focus-call', target: element.id, why, at: now(), active: name(document.activeElement)}); };
  selectTab('tabOne');

  window.addEventListener('keydown', e => {
    log({kind: 'key', key: e.key, code: e.code, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, target: name(e.target), active: name(document.activeElement),
      trusted: e.isTrusted, at: performance.timeOrigin + e.timeStamp, handledAt: now()});
    if (e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (paletteTimer !== null) return;
      const delayMs = 30 + Math.floor(Math.random() * 51);
      palette.hidden = false;
      log({kind: 'palette-open', delayMs, at: now()});
      paletteTimer = setTimeout(() => { paletteTimer = null; focusTo(palette, 'palette'); }, delayMs);
    }
  }, true);
  keysA.addEventListener('input', () => {
    if (moveAfter === null || moved || keysA.value.length < moveAfter) return;
    moved = true;
    focusTo(keysB, 'move');
  });
  for (const tab of tabs) tab.addEventListener('click', () => {
    if (tab.id === 'tabDead') return;
    selectTab(tab.id);
    log({kind: 'tab', selected: tab.id, at: now()});
  });
  replyButton.addEventListener('click', () => {
    focusTo(replyButton, 'reply-button');
    if (replyTimer !== null) return;
    log({kind: 'reply-open', delayMs: replyDelayMs, at: now()});
    replyTimer = setTimeout(() => { replyTimer = null; reply.hidden = false; focusTo(reply, 'reply'); }, replyDelayMs);
  });
  bold.addEventListener('mousedown', e => e.preventDefault());
  bold.addEventListener('click', () => { bolds += 1; log({kind: 'bold', at: now(), active: name(document.activeElement)}); });
  document.addEventListener('focusin', e => log({kind: 'focusin', target: name(e.target), at: now()}), true);
  window.addEventListener('focus', () => log({kind: 'page-focus', at: now()}));
  window.addEventListener('blur', () => log({kind: 'page-blur', at: now()}));

  const state = () => ({active: name(document.activeElement), hasFocus: document.hasFocus(), paletteOpen: !palette.hidden, replyOpen: !reply.hidden,
    selectedTab: selectedTab(), moveAfter, bolds,
    values: {keysA: keysA.value.slice(0, 4000), keysB: keysB.value.slice(0, 4000), palette: palette.value.slice(0, 4000), reply: reply.value.slice(0, 4000),
      editor: String(editor.textContent ?? '').slice(0, 4000)}});
  const targets = {keysA, keysB, palette, editor};
  // reset {focus?, moveAfter?, tab?, fill?}: the fields emptied (Keys A then holding `fill`, the editor its one line), the
  // palette and the reply closed, the move armed after `moveAfter` characters (or not), the tab selected if named, focus
  // put in `focus`. focus {target}: focus moved there. state: nothing changed.
  window.cuaFixture?.onControl(request => {
    const {id, op} = request ?? {};
    if (op === 'reset') {
      if (paletteTimer !== null) { clearTimeout(paletteTimer); paletteTimer = null; }
      if (replyTimer !== null) { clearTimeout(replyTimer); replyTimer = null; }
      keysA.value = keysB.value = palette.value = reply.value = '';
      editor.textContent = EDITOR_TEXT;
      if (typeof request.fill === 'string') keysA.value = request.fill.slice(0, 4000);
      palette.hidden = reply.hidden = true;
      moveAfter = Number.isInteger(request.moveAfter) ? request.moveAfter : null;
      replyDelayMs = Number.isInteger(request.replyDelayMs) ? request.replyDelayMs : 120;
      moved = false;
      if (tabs.some(tab => tab.id === request.tab)) selectTab(request.tab);
      if (targets[request.focus]) focusTo(targets[request.focus], 'control');
    } else if (op === 'focus' && targets[request.target]) focusTo(targets[request.target], 'control');
    log({kind: 'control', id, op, at: now(), state: state()});
  });
  focusTo(keysA, 'load');
  log({kind: 'ready', at: now(), state: state()});
})();
