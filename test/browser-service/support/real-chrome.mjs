// A real headless Chrome for the tests that must see Chrome's own behaviour (the wheel scroll's): started with a
// scratch HOME and user-data dir, no display, its DevTools endpoint on a free port; one page target driven over CDP by
// a WebSocket. `cdp.call(tabId, method, params, {deadline})` has the browser service's controller shape, the
// deadline honoured as the controller does. Pages are served from two loopback origins (127.0.0.1 and localhost), so a
// test can put a cross-origin frame in a page. Without a Chrome on this machine -> null, and the test skips.
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const CANDIDATES = [process.env.CUA_TEST_CHROME, '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
export const chromePath = () => CANDIDATES.find(p => existsSync(p)) ?? null;

// Waits for `child` (a ChildProcess asked to stop) to exit, SIGKILLing it after `killAfterMs` and giving up after
// `boundMs`. A child that has exited has its exitCode set, or its signalCode when a signal ended it; its 'exit' event
// has fired already and will not again.
export async function waitForExit(child, {killAfterMs = 5000, boundMs = 10_000} = {}) {
  if (child.exitCode != null || child.signalCode != null) return;
  let killer, bound, onExit;
  await new Promise(resolve => {
    onExit = resolve;
    child.once('exit', onExit);
    killer = setTimeout(() => child.kill('SIGKILL'), killAfterMs);
    bound = setTimeout(resolve, boundMs);
  });
  clearTimeout(killer);
  clearTimeout(bound);
  child.off('exit', onExit);
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// `work` within `ms`, else the message; the bound's timer is cleared when `work` settles, so it does not hold the test
// process open after the test
async function within(work, ms, message) {
  let timer;
  const bound = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  try { return await Promise.race([work, bound]); } finally { clearTimeout(timer); }
}

// -> {cdp, load(path, {origin}), evaluate(expression), url(path, origin), requests, pageSocketUrl, onEvent(listener)};
// `pages` maps a path to its HTML, read at each request, and `requests` lists what the pages asked for ({host, path,
// found}). `pageSocketUrl` is the page's DevTools WebSocket, for a test that opens debugger sessions of its own beside
// the helper's; `onEvent(listener)` hears the page's CDP events ({method, params}) until the function it returns is
// called. `windowSize` [width, height] is the headless window's, which is the viewport's.
export async function realChrome(t, pages = {}, {windowSize = [1000, 800]} = {}) {
  const path = chromePath();
  if (path == null) return null;
  const requests = [];
  const server = createServer((req, res) => {
    const body = pages[new URL(req.url, 'http://x').pathname];
    requests.push({host: req.headers.host?.split(':')[0], port: Number(req.headers.host?.split(':')[1]), path: new URL(req.url, 'http://x').pathname, found: body != null});
    res.writeHead(body == null ? 404 : 200, {'content-type': 'text/html'});
    res.end(body ?? 'missing');
  });
  // a second port on the same host serves the same table: a same-site, cross-origin frame (Chrome may keep it in the
  // page's own renderer)
  const second = createServer((req, res) => server.emit('request', req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await new Promise(resolve => second.listen(0, '127.0.0.1', resolve));
  const port = server.address().port, port2 = second.address().port;
  const home = mkdtempSync(join(tmpdir(), 'cua-real-chrome-'));
  // Puppeteer's quiet set beside headless: no keychain or password-store prompt (macOS), no background fetches
  const child = spawn(path, ['--headless=new', `--user-data-dir=${join(home, 'profile')}`, '--remote-debugging-port=0', '--no-first-run',
    '--no-default-browser-check', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', `--window-size=${windowSize.join(',')}`, 'about:blank'], {env: {PATH: process.env.PATH, HOME: home}, stdio: 'ignore'});
  let socket = null;
  t.after(async () => {
    socket?.close();
    child.kill();
    await waitForExit(child);
    for (const s of [server, second]) { s.closeAllConnections(); s.close(); }
    // Chrome's helpers can still be writing its profile as it exits (macOS): retried, and a leftover tmp dir is no failure
    try { rmSync(home, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); } catch {}
  });
  // Chrome creates the file before it writes the port into it: read on until its first line is a port, since an empty
  // read becomes `http://127.0.0.1:/json/list`, which is port 80 (#444)
  const portFile = join(home, 'profile', 'DevToolsActivePort');
  const portIn = () => { try { return /^\d+$/.exec(readFileSync(portFile, 'utf8').split('\n')[0].trim())?.[0] ?? null; } catch { return null; } };
  let devtools = portIn();
  for (let i = 0; i < 400 && devtools == null; i++) { await sleep(50); devtools = portIn(); }
  if (devtools == null) throw new Error(`real Chrome (${path}) wrote no port to DevToolsActivePort in 20 s`);
  let target;
  for (let i = 0; i < 100 && target == null; i++) {
    target = (await (await fetch(`http://127.0.0.1:${devtools}/json/list`, {signal: AbortSignal.timeout(5000)})).json()).find(x => x.type === 'page');
    if (target == null) await sleep(50);
  }
  if (target == null) throw new Error('real Chrome listed no page target in 5 s');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await within(new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; }), 10_000, 'real Chrome\'s page socket did not open in 10 s');
  let id = 0;
  const waiting = new Map(), listeners = [];
  socket.onmessage = ({data}) => {
    const msg = JSON.parse(data);
    if (msg.id != null) { const w = waiting.get(msg.id); waiting.delete(msg.id); if (msg.error) w?.reject(new Error(msg.error.message)); else w?.resolve(msg.result); }
    else for (const listener of listeners) listener(msg);
  };
  // every command bounded, so a stalled Chrome fails the test with the command's name instead of hanging the suite
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { waiting.delete(n); reject(new Error(`real Chrome did not answer ${method} in 20 s`)); }, 20_000);
    waiting.set(n, {resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); }});
    socket.send(JSON.stringify({id: n, method, params}));
  });
  const sent = [];
  const cdp = {
    sent,
    async call(tabId, method, params, options = {}) {
      options.deadline?.check();
      sent.push({method, params});
      const work = send(method, params);
      return await (options.deadline ? options.deadline.race(work) : work);
    },
  };
  await send('Page.enable');
  const url = (pathname, origin = '127.0.0.1', {other = false} = {}) => `http://${origin}:${other ? port2 : port}${pathname}`;
  const evaluate = async expression => (await send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})).result?.value;
  const load = async (pathname, {origin} = {}) => {
    const loaded = new Promise(resolve => { const l = msg => { if (msg.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); resolve(); } }; listeners.push(l); });
    await send('Page.navigate', {url: url(pathname, origin)});
    await within(loaded, 20_000, `real Chrome did not load ${pathname} in 20 s`);
    sent.length = 0;
  };
  const onEvent = listener => {
    listeners.push(listener);
    return () => { const at = listeners.indexOf(listener); if (at >= 0) listeners.splice(at, 1); };
  };
  return {cdp, load, evaluate, url, requests, pageSocketUrl: target.webSocketDebuggerUrl, onEvent};
}
