#!/usr/bin/env node
// #620's fixture page, served on 127.0.0.1 before Chrome starts so the person's tab can open on it.
//   node fixture.mjs <port-file>        writes the port to <port-file> once it listens
// /page?cell=<name>[&mutate=1]: a button that counts its clicks (its label shows the count), a scroll box, a drag pad,
// and a log of the pointer events each saw. With mutate=1 the page changes its DOM every 100 ms (a node added and,
// past 20, one removed), so a DOM agent that streamed mutations would be seen.
import {writeFileSync} from 'node:fs';
import {createServer} from 'node:http';

const page = (cell, mutate) => `<!doctype html><meta charset="utf-8"><title>cua620-${cell}</title>
<body style="margin:0;font:16px sans-serif;background:#fff">
<button id="go" style="position:absolute;left:40px;top:40px;width:200px;height:80px">clicks: 0</button>
<div id="box" style="position:absolute;left:300px;top:40px;width:300px;height:200px;overflow:auto;border:1px solid #888">
${Array.from({length: 60}, (_, i) => `<div style="height:20px">row ${i}</div>`).join('')}</div>
<div id="pad" style="position:absolute;left:40px;top:280px;width:560px;height:120px;background:#eef"></div>
<div id="live" style="position:absolute;left:40px;top:420px;width:560px;height:80px;overflow:hidden;font-size:12px"></div>
<script>
window.__clicks = 0; window.__events = []; window.__dragMoves = 0;
const go = document.getElementById('go');
go.addEventListener('click', () => { window.__clicks++; go.textContent = 'clicks: ' + window.__clicks; });
for (const type of ['pointermove', 'mousedown', 'mouseup', 'click']) go.addEventListener(type, () => window.__events.push(type));
document.getElementById('pad').addEventListener('pointermove', e => { if (e.buttons === 1) window.__dragMoves++; });
${mutate ? `const live = document.getElementById('live'); let n = 0;
setInterval(() => { const s = document.createElement('span'); s.textContent = ' t' + (n++); live.appendChild(s);
  if (live.childNodes.length > 20) live.removeChild(live.firstChild); }, 100);` : ''}
</script>`;

// /frame-host?cell=<name>: a page on 127.0.0.1 whose only content is an iframe from localhost, another site, so Chrome
// runs it out of process: at left 40, top 40, 400 by 300, no border. /framed: the iframe's page, a button at its
// left 20, top 20, 200 by 80 (so at the tab's 60..260 by 60..140), that counts its clicks and tells the host page each
// pointer event it saw (postMessage), so the count is read from the tab's own document.
const frameHost = (cell, port) => `<!doctype html><meta charset="utf-8"><title>cua620-${cell}</title>
<body style="margin:0">
<iframe src="http://localhost:${port}/framed?cell=${cell}" style="position:absolute;left:40px;top:40px;width:400px;height:300px;border:0"></iframe>
<script>
window.__frameClicks = 0; window.__frameEvents = [];
addEventListener('message', e => { if (e.data?.cua620) { window.__frameEvents.push(e.data.type); if (e.data.type === 'click') window.__frameClicks++; } });
</script>`;
const framed = `<!doctype html><meta charset="utf-8"><title>framed</title>
<body style="margin:0;background:#ffe">
<button id="go" style="position:absolute;left:20px;top:20px;width:200px;height:80px">framed</button>
<script>
const go = document.getElementById('go');
for (const type of ['pointermove', 'mousedown', 'mouseup', 'click']) go.addEventListener(type, () => parent.postMessage({cua620: true, type}, '*'));
</script>`;

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const cell = (url.searchParams.get('cell') ?? 'none').replace(/[^a-z0-9-]/g, '');
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
  if (url.pathname === '/frame-host') res.end(frameHost(cell, server.address().port));
  else if (url.pathname === '/framed') res.end(framed);
  else res.end(page(cell, url.searchParams.get('mutate') === '1'));
});
server.listen(0, '127.0.0.1', () => writeFileSync(process.argv[2], String(server.address().port)));
