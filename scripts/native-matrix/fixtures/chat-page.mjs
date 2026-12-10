// The busy chat page the views gate loads in the Electron fixture (#658; ../views-hosted.mjs): a window shaped like
// Discord's, which no other fixture page comes near in size. A server rail and a channel list, then a message list of
// ROWS rows, each labelled `author , text , time` as Discord labels its rows, with the author, the text, the time and a
// toolbar of four action buttons inside, in unnamed day sections of at most 60 rows (the engine reads every child of an
// element with up to 100, only the visible ones above that) and a few unnamed wrappers deep. The list scrolls to its end
// as a chat opens, so its last rows are on screen. Every press of a row's button beacons {type: 'click', row, action}.
//
// Served by the gate from a loopback server and loaded with the fixture's --cua-fixture-url (as ../confirmation-hosted.mjs
// loads its page), so the fixture's own source, and the bundle every other gate builds from it, stay as they are.

export const ROWS = 240;
export const SECTION_ROWS = 60;
export const LIST_LABEL = 'Messages in #general';
export const ACTIONS = Object.freeze(['Add reaction', 'Reply', 'Forward', 'More']);
const AUTHORS = ['Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Edsger Dijkstra', 'Barbara Liskov', 'Ken Thompson', 'Margaret Hamilton'];
const PHRASES = ['pushed the fix for the flaky login test', 'can someone review the release notes before lunch',
  'the staging deploy is green again', 'I moved the standup to 10:30 tomorrow', 'here is the trace from the crash on launch',
  'does anyone know why the cache misses doubled', 'thanks, that worked on the second try', 'the design doc is ready for comments'];

// Row `i`'s parts and its label, `author , text , time`.
export function row(i) {
  const author = AUTHORS[i % AUTHORS.length];
  const text = `Message ${i}: ${PHRASES[i % PHRASES.length]}`;
  const time = `${String(9 + Math.floor(i / 60) % 12).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`;
  return {author, text, time, label: `${author} , ${text} , ${time}`};
}

const escape = text => String(text).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

function rowHtml(i) {
  const {author, text, time, label} = row(i);
  const buttons = ACTIONS.map(action => `<button type="button" data-row="${i}" data-action="${escape(action)}" aria-label="${escape(action)}">${action === 'Add reaction' ? '+' : action === 'More' ? '...' : escape(action)}</button>`).join('');
  return `<li role="listitem" aria-label="${escape(label)}" class="row"><div class="avatar" aria-hidden="true"></div><div class="body"><div class="head"><span class="author">${escape(author)}</span> <time>${escape(time)}</time></div><div class="text">${escape(text)}</div></div><div role="toolbar" aria-label="Message actions" class="actions">${buttons}</div></li>`;
}

// The page: `rows` rows in sections of `sectionRows`.
export function chatPage({rows = ROWS, sectionRows = SECTION_ROWS} = {}) {
  const sections = [];
  for (let start = 0; start < rows; start += sectionRows) {
    const items = [];
    for (let i = start; i < Math.min(rows, start + sectionRows); i++) items.push(rowHtml(i));
    sections.push(`<div class="day"><div class="day-rows">${items.join('')}</div></div>`);
  }
  const servers = Array.from({length: 12}, (_, i) => `<button type="button" aria-label="Server ${i + 1}">S${i + 1}</button>`).join('');
  const channels = Array.from({length: 40}, (_, i) => `<a href="#channel-${i}">channel-${i}</a>`).join('');
  return `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><title>chat</title>
<style>html,body{margin:0;height:100%;font:13px -apple-system,sans-serif}.app{display:flex;height:100%}
nav.rail{width:44px;display:flex;flex-direction:column;overflow:hidden}nav.rail button{height:36px;margin:2px}
nav.channels{width:130px;display:flex;flex-direction:column;overflow-y:auto}nav.channels a{padding:2px 6px}
main{flex:1;display:flex;flex-direction:column;min-width:0}header{height:32px;padding:4px 8px}
.scroller{flex:1;overflow-y:auto}ol{list-style:none;margin:0;padding:0}.row{display:flex;gap:6px;padding:4px 8px}
.avatar{width:24px;height:24px;border-radius:12px;background:#99a}.body{flex:1;min-width:0}.actions{display:flex;gap:2px}
.actions button{font-size:11px;padding:0 4px}</style>
</head><body><div class="app">
<nav class="rail" aria-label="Servers">${servers}</nav>
<nav class="channels" aria-label="Channels">${channels}</nav>
<main><header><h1>general</h1></header><div class="scroller" id="scroller"><div class="inner"><div class="wrap">
<ol role="list" aria-label="${escape(LIST_LABEL)}">${sections.join('')}</ol>
</div></div></div></main></div>
<script>
const send = body => navigator.sendBeacon('/event', JSON.stringify({...body, at: Date.now()}));
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-row]');
  if (button) send({type: 'click', row: Number(button.dataset.row), action: button.dataset.action});
});
const scroller = document.getElementById('scroller');
scroller.scrollTop = scroller.scrollHeight;
addEventListener('load', () => { scroller.scrollTop = scroller.scrollHeight; send({type: 'load', rows: document.querySelectorAll('li.row').length}); });
</script></body></html>
`;
}
