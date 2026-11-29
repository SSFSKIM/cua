#!/usr/bin/env node
// #610 follow-up (ruling 1302): does a CDP click in the active tab of a window the person is not using take the focus
// when no code of cua's is in the route? focus-linux.sh starts it against a run-owned Chrome for Testing with no
// extension, on a private display.
//   node focus-linux.mjs --udd <user-data-dir> --out <rows.jsonl> [--rounds 30]
// The route is Chrome's own DevTools port (the run's Chrome is started with --remote-debugging-port=0): a page
// session per tab, Input.dispatchMouseEvent sent to it. Three windows, each with its own tab: A active and in front,
// B unfocused and fully covered by A, C minimized. Per round and per window B and C: the arrangement is made and
// read (xdotool, xwininfo), one action is sent, and 400 ms later the active window and C's map state are read again.
// Actions: `evaluate` (Runtime.evaluate, the control), `moved` (mouseMoved alone), `click` (moved, pressed, released,
// as cua's and the vendor's services send a click). Each with focus emulation off and on.
import {appendFileSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {join} from 'node:path';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const UDD = args.udd, OUT = args.out, ROUNDS = Number(args.rounds ?? 30);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({at: new Date().toISOString(), ...row}) + '\n');
const x = (...argv) => spawnSync('xdotool', argv, {encoding: 'utf8'}).stdout.trim();
const mapState = id => /Map State: (\w+)/.exec(spawnSync('xwininfo', ['-id', id], {encoding: 'utf8'}).stdout)?.[1];

const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://x').searchParams.get('w') ?? 'x';
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
  res.end(`<!doctype html><title>cua610f-${name.replace(/[^a-z]/g, '')}</title><body style="margin:0">
<button id="go" style="position:absolute;left:40px;top:40px;width:200px;height:80px">go</button>
<script>window.__clicks = 0; document.getElementById('go').addEventListener('click', () => { window.__clicks++; });</script>`);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const urlOf = name => `http://127.0.0.1:${server.address().port}/?w=${name}`;

const [port, path] = readFileSync(join(UDD, 'DevToolsActivePort'), 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, {once: true}); ws.addEventListener('error', () => reject(new Error('no DevTools socket')), {once: true}); });
let nextId = 0;
const waiting = new Map();
ws.addEventListener('message', event => {
  const m = JSON.parse(event.data), w = waiting.get(m.id);
  if (!w) return;
  waiting.delete(m.id);
  if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  waiting.set(id, {resolve, reject});
  ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})}));
});

const windowFor = async name => {
  for (let i = 0; i < 100; i++) {
    const id = x('search', '--onlyvisible', '--name', `^cua610f-${name} `).split('\n').filter(Boolean)[0];
    if (id) return id;
    await sleep(200);
  }
  throw new Error(`no window for ${name}`);
};
const tabs = {};
// A is the browser's first tab; B and C are opened as new windows
const first = (await send('Target.getTargets')).targetInfos.find(t => t.type === 'page');
for (const name of ['a', 'b', 'c']) {
  const targetId = name === 'a' ? first.targetId : (await send('Target.createTarget', {url: urlOf(name), newWindow: true})).targetId;
  const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
  if (name === 'a') await send('Page.navigate', {url: urlOf('a')}, sessionId);
  tabs[name] = {sessionId, window: await windowFor(name)};
}
const place = (id, left, top, width, height) => { x('windowsize', '--sync', id, String(width), String(height)); x('windowmove', '--sync', id, String(left), String(top)); };
place(tabs.a.window, 0, 0, 1280, 800);
place(tabs.b.window, 60, 60, 1160, 700);
place(tabs.c.window, 120, 120, 1040, 600);
const arrange = async () => {
  x('windowminimize', '--sync', tabs.c.window);
  x('windowactivate', '--sync', tabs.a.window);
  x('windowraise', tabs.a.window);
  await sleep(250);
};
const state = () => ({active: x('getactivewindow'), c: mapState(tabs.c.window)});
const POINT = {x: 140, y: 80, modifiers: 0};
const actions = {
  evaluate: s => send('Runtime.evaluate', {expression: '1 + 1', returnByValue: true}, s),
  moved: s => send('Input.dispatchMouseEvent', {type: 'mouseMoved', ...POINT, button: 'none', buttons: 0}, s),
  click: async s => {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', ...POINT, button: 'none', buttons: 0}, s);
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', ...POINT, button: 'left', buttons: 1, clickCount: 1}, s);
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', ...POINT, button: 'left', buttons: 0, clickCount: 1}, s);
  },
};
record({kind: 'meta', browser: (await send('Browser.getVersion')).product, rounds: ROUNDS});
for (const emulation of [false, true]) {
  for (const name of ['b', 'c']) await send('Emulation.setFocusEmulationEnabled', {enabled: emulation}, tabs[name].sessionId);
  for (const action of ['evaluate', 'moved', 'click']) {
    for (let round = 1; round <= ROUNDS; round++) {
      for (const name of ['b', 'c']) {
        await arrange();
        const before = state();
        const arranged = before.active === tabs.a.window && before.c === 'IsUnMapped';
        const seenBefore = (await send('Runtime.evaluate', {expression: 'window.__clicks', returnByValue: true}, tabs[name].sessionId)).result.value;
        // a mouse move to a tab that draws no frame is answered only after Chrome's 5 s fallback: the window is read
        // 400 ms after the action was sent, answered or not
        const sent = actions[action](tabs[name].sessionId).catch(() => {});
        await Promise.race([sent, sleep(6000)]);
        await sleep(400);
        const after = state();
        const seenAfter = (await send('Runtime.evaluate', {expression: 'window.__clicks', returnByValue: true}, tabs[name].sessionId)).result.value;
        record({kind: 'trial', emulation, action, round, window: name === 'b' ? 'covered' : 'minimized', arranged,
          tookFocus: after.active === tabs[name].window, restored: name === 'c' && after.c === 'IsViewable',
          activeAfter: after.active === tabs.a.window ? 'A' : after.active === tabs.b.window ? 'B' : after.active === tabs.c.window ? 'C' : after.active,
          cAfter: after.c, clickSeen: seenAfter === seenBefore + 1});
      }
    }
  }
}
record({kind: 'end'});
ws.close();
server.close();
process.exit(0);
