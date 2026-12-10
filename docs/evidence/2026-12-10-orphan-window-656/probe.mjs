#!/usr/bin/env node
// #656 on GitHub's hosted macOS runner: a worker older than its manifest, through the product. hosted-macos.sh starts
// it (it places Chrome for Testing, registers cua's real host and builds the scratch extension directory).
//   node probe.mjs --tree <cua checkout> --ext <scratch extension dir> --fresh <extension/background.js> --udd <user-data-dir>
//        --chrome <binary> --home <CUA_HOME> --out <rows.jsonl>
//
// The scratch extension is this checkout's extension/ (manifest 0.4.0) with stale-background.js beside this file as its
// worker: extension/background.js at a138e6408, the commit that raised the manifest to 0.4.0 while windows.create still
// ignored `url` and answered {id} alone (fix wave 1b06e0585 changed the handler without raising the version). The
// probe is the browser service's place on the host socket; it reads Chrome apart from the route under test, through
// Chrome's DevTools port: the source of the running worker's windows.create handler, Chrome's windows and tabs
// (chrome.windows.getAll in the worker, read only) and a count of the windows Chrome opened (windows.onCreated).
//   1. stale   the stale worker running; background.js replaced on disk by this checkout's (an unpacked checkout that
//              moved, no reload). createTab is refused with the reload, and no window is left; a second createTab, in
//              another session, opens no window.
//   2. restart Chrome closed (Browser.close) and started again on the same profile and directory: which script runs
//              now is recorded; if still the stale one, 1's checks again.
//   3. reload  chrome://extensions' reload (developerPrivate.reload, what its button calls): the worker runs this checkout's script;
//              createTab opens cua's window on the session's tab, and the turn's end closes it. And Chrome's own answer
//              to windows.create {focused: false, url} on macOS (the ticket's other candidate), five times.
// Exit 0 when every check held.
import {appendFileSync, copyFileSync, existsSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {connect} from 'node:net';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const need = k => args[k] ?? (() => { throw new Error(`--${k} is required`); })();
const TREE = need('tree'), EXT = need('ext'), FRESH = need('fresh'), UDD = need('udd'), CHROME = need('chrome'), HOME = need('home'), OUT = need('out');
const EXTENSION_ID = 'jkejaaijdfpohkdhankllbekkhmnippb';
const RELOAD = /service worker is older than its manifest \(0\.4\.0\).*Reload the cua extension at chrome:\/\/extensions/;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const record = row => appendFileSync(OUT, JSON.stringify({at: new Date().toISOString(), ...row}) + '\n');
const say = line => process.stdout.write(`probe-656: ${line}\n`);
const checks = [];
const check = (phase, name, ok, detail = '') => {
  checks.push({phase, name, ok: !!ok});
  record({kind: 'check', phase, name, ok: !!ok, detail});
  say(`${ok ? 'PASS' : 'FAIL'} [${phase}] ${name}${detail ? `: ${detail}` : ''}`);
};
const note = (phase, line) => { record({kind: 'note', phase, line}); say(`NOTE [${phase}] ${line}`); };
const {createPeer, frameDecoder} = await import(pathToFileURL(join(TREE, 'src/chrome/protocol.mjs')).href);
const sockDir = join(HOME, 'chrome', 'b');

// --- Chrome, started and closed by the probe ------------------------------------------------------------------------
let chrome = null;
function launch() {
  rmSync(join(UDD, 'DevToolsActivePort'), {force: true});
  for (const f of existsSync(sockDir) ? readdirSync(sockDir) : []) rmSync(join(sockDir, f), {force: true});
  chrome = spawn(CHROME, [`--user-data-dir=${UDD}`, '--profile-directory=Default', '--no-first-run', '--no-default-browser-check',
    '--use-mock-keychain', '--disable-search-engine-choice-screen', '--remote-debugging-port=0', '--remote-allow-origins=*',
    `--load-extension=${EXT}`, 'about:blank'], {stdio: 'ignore'});
}
async function until(what, fn, ms = 90_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`${what}: not after ${ms} ms`);
    await sleep(250);
  }
}

// --- DevTools: the worker's script and Chrome's own account ---------------------------------------------------------
let ws = null, nextId = 0, workerSession = null;
const waiting = new Map();
async function devtools() {
  const [port, path] = await until('DevToolsActivePort', async () => {
    const t = readFileSync(join(UDD, 'DevToolsActivePort'), 'utf8').trim().split('\n');
    return t.length === 2 ? t : null;
  });
  ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, {once: true}); ws.addEventListener('error', () => reject(new Error('devtools socket')), {once: true}); });
  ws.addEventListener('message', event => {
    const m = JSON.parse(event.data), w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.reject(new Error(`devtools ${w.method}: ${m.error.message}`)); else w.resolve(m.result);
  });
  workerSession = null;
}
const dt = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  waiting.set(id, {resolve, reject, method});
  ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})}));
});
async function inWorker(expression) {
  if (!workerSession) {
    const worker = await until('the extension\'s worker', async () => (await dt('Target.getTargets')).targetInfos
      .find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${EXTENSION_ID}/`)), 30_000);
    workerSession = (await dt('Target.attachToTarget', {targetId: worker.targetId, flatten: true})).sessionId;
  }
  const r = await dt('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}, workerSession);
  if (r.exceptionDetails) throw new Error(`worker: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
}
// The running worker's windows.create handler, and whether it passes `url` on (0.4.0's final handler does).
const handler = () => inWorker(`String(primitives['windows.create'])`);
const passesUrl = source => /url/.test(source);
const windows = () => inWorker(`chrome.windows.getAll({populate: true}).then(ws => ws.map(w => ({id: w.id, tabs: w.tabs.map(t => ({id: t.id, url: t.url || t.pendingUrl}))})))`);
const countCreated = () => inWorker(`globalThis.__656 ??= (chrome.windows.onCreated.addListener(() => globalThis.__656.n++), {n: 0}), globalThis.__656.n`);
const created = () => inWorker('globalThis.__656.n');
const ids = ws => ws.map(w => w.id).sort((a, b) => a - b).join(',');

// --- the host socket: the backend protocol, as the browser service speaks it ----------------------------------------
async function hostPeer(ms = 90_000) {
  const sock = await until('the host socket', async () => {
    for (const name of readdirSync(sockDir).filter(f => f.endsWith('.sock'))) {
      const s = connect(join(sockDir, name));
      const ok = await new Promise(resolve => { s.once('connect', () => resolve(true)); s.once('error', () => resolve(false)); });
      if (ok) return s;
    }
    return null;
  }, ms);
  const decode = frameDecoder();
  const peer = createPeer({send: bytes => sock.write(bytes), handlers: {ping: () => 'pong', onCDPEvent: () => {}, onCDPDetach: () => {}, onDownloadChange: () => {}}});
  sock.on('data', chunk => { for (const m of decode(chunk)) peer.receive(m); });
  const info = await Promise.race([peer.request('getInfo', {}), sleep(5000).then(() => { throw new Error('getInfo unanswered'); })]);
  return {sock, info, session: (session_id, turn_id = 't1') => ({
    call: (method, params = {}) => peer.request(method, {session_id, turn_id, session_context: 'live', ...params}),
    end: () => peer.request('turnEnded', {session_id, turn_id}),
  })};
}
const messageOf = error => String(error?.message ?? error);

// A create the stale worker answers without its tab: refused with the reload, and no window left. -> the refusal
async function staleCreate(phase, host, sessionId, {first}) {
  const before = await windows();
  const n0 = await created();
  const refusal = await host.session(sessionId).call('createTab', {}).then(r => `answered ${JSON.stringify(r)}`, messageOf);
  await sleep(1500);
  const after = await windows();
  const opened = (await created()) - n0;
  check(phase, `createTab (${sessionId}) is refused with the reload`, RELOAD.test(refusal), refusal);
  check(phase, `no window left (${sessionId})`, ids(before) === ids(after), `windows before ${ids(before)}, 1.5 s after ${ids(after)}; Chrome opened ${opened}`);
  check(phase, first ? 'Chrome opened exactly the one window cua closed' : 'no window opened at all', opened === (first ? 1 : 0), `${opened}`);
  return refusal;
}

try {
  // 1. the stale worker, its directory updated in place without a reload
  launch();
  await devtools();
  let host = await hostPeer();
  note('stale', `host getInfo version ${host.info?.version}; manifest on disk ${JSON.parse(readFileSync(join(EXT, 'manifest.json'), 'utf8')).version}`);
  await countCreated();
  const staleSource = await handler();
  check('stale', 'the running worker\'s windows.create ignores url (setup)', !passesUrl(staleSource), staleSource.replace(/\s+/g, ' ').slice(0, 200));
  copyFileSync(FRESH, join(EXT, 'background.js'));
  await sleep(1000);
  check('stale', 'after background.js is replaced on disk, the running worker still ignores url', !passesUrl(await handler()));
  await staleCreate('stale', host, 'sA', {first: true});
  await staleCreate('stale', host, 'sB', {first: false});
  host.sock.destroy();

  // 2. Chrome closed and started again on the same profile and directory
  await dt('Browser.close').catch(() => {});
  await until('Chrome to exit', async () => chrome.exitCode !== null || chrome.signalCode !== null, 30_000).catch(() => { chrome.kill('SIGKILL'); });
  ws.close();
  launch();
  await devtools();
  host = await hostPeer();
  await countCreated();
  const restarted = await handler();
  note('restart', `after a restart the worker runs the ${passesUrl(restarted) ? 'fresh' : 'STALE'} script (manifest version unchanged)`);
  record({kind: 'restart', fresh: passesUrl(restarted), source: restarted.replace(/\s+/g, ' ').slice(0, 300)});
  if (!passesUrl(restarted)) await staleCreate('restart', host, 'sC', {first: true});
  else {
    const t = await host.session('sC').call('createTab', {});
    check('restart', 'createTab with the fresh worker answers its tab', Number.isInteger(t?.id), JSON.stringify(t));
    await host.session('sC').end();
  }
  host.sock.destroy();

  // 3. the remedy: reload (chrome://extensions' reload button)
  // the person's reload: chrome://extensions' reload button (developerPrivate.reload), with no DevTools session on the
  // worker (one could hold the old version)
  await dt('Target.detachFromTarget', {sessionId: workerSession}).catch(() => {});
  workerSession = null;
  const page = async url => {
    const {targetId} = await dt('Target.createTarget', {url, newWindow: false, background: true});
    const {sessionId} = await dt('Target.attachToTarget', {targetId, flatten: true});
    const evaluate = async expression => {
      const r = await dt('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true}, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await until(`${url} loaded`, async () => (await evaluate('document.readyState')) === 'complete', 15_000);
    return {targetId, evaluate};
  };
  const extensionsPage = await page('chrome://extensions');
  const info = () => extensionsPage.evaluate(`chrome.developerPrivate.getExtensionsInfo({includeDisabled: true, includeTerminated: true})
    .then(xs => JSON.stringify(xs.filter(x => x.id === '${EXTENSION_ID}').map(x => ({state: x.state, version: x.version, location: x.location,
      disableReasons: x.disableReasons, manifestErrors: x.manifestErrors?.map(e => e.message), runtimeErrors: x.runtimeErrors?.map(e => e.message)}))))`);
  await until('developerPrivate', () => extensionsPage.evaluate(`typeof chrome.developerPrivate?.reload === 'function'`), 15_000);
  // A person who loaded the extension unpacked has developer mode on; the harness's fresh profile does not (it was
  // loaded by --load-extension), and with it off the reloaded extension was not loaded again (runs 48559731270,
  // 48560468697; README.md).
  note('reload', `developer mode: ${await extensionsPage.evaluate(`chrome.developerPrivate.getProfileConfiguration().then(c => c.inDeveloperMode)`)}; turned on: ${await extensionsPage.evaluate(`chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode: true}).then(() => chrome.developerPrivate.getProfileConfiguration()).then(c => c.inDeveloperMode)`)}`);
  note('reload', `before: ${await info()}`);
  const reloaded = await Promise.race([extensionsPage.evaluate(`chrome.developerPrivate.reload('${EXTENSION_ID}', {failQuietly: false})
    .then(r => 'reloaded ' + JSON.stringify(r ?? null), e => 'refused: ' + e.message)`), sleep(20_000).then(() => 'unanswered after 20 s')]);
  note('reload', `chrome://extensions reload: ${reloaded}`);
  await sleep(3000);
  note('reload', `3 s after: ${await info()}`);
  const extTargets = async () => (await dt('Target.getTargets')).targetInfos.filter(t => t.url.startsWith(`chrome-extension://${EXTENSION_ID}/`)).map(t => `${t.type} ${t.url}`);
  host = await hostPeer(30_000).catch(() => null);
  if (!host) {
    note('reload', `no host 30 s after the reload; the extension's targets: ${JSON.stringify(await extTargets())}; sockets: ${JSON.stringify(readdirSync(sockDir))}`);
    const internals = await page('chrome://serviceworker-internals/?devtools');
    await sleep(2000);
    const text = await internals.evaluate(`document.body.innerText`).catch(e => `unread: ${e.message}`);
    const mine = String(text).split(/\n(?=Scope:)/).filter(block => block.includes(EXTENSION_ID)).join('\n---\n');
    note('reload', `serviceworker-internals for the extension: ${JSON.stringify(mine.slice(0, 1500))}`);
    const pop = await page(`chrome-extension://${EXTENSION_ID}/popup.html`);
    const regs = await pop.evaluate(`navigator.serviceWorker.getRegistrations().then(rs => rs.map(r => ({scope: r.scope, active: r.active?.state ?? null, installing: r.installing?.state ?? null, waiting: r.waiting?.state ?? null})))`).catch(e => `error: ${e.message}`);
    const status = await pop.evaluate(`chrome.runtime.sendMessage({type: 'cua.status'}).then(r => JSON.stringify(r), e => 'error: ' + e.message)`).catch(e => `error: ${e.message}`);
    note('reload', `registrations ${JSON.stringify(regs)}; worker status ${status}`);
    host = await hostPeer(20_000).catch(() => null);
    note('reload', `after the popup: host ${host ? 'up' : 'still none'}; targets ${JSON.stringify(await extTargets())}`);
    note('reload', `at the end: ${await info()}`);
    if (!host) throw new Error('no host after the reload');
  }
  await dt('Target.closeTarget', {targetId: extensionsPage.targetId}).catch(() => {});
  await countCreated();
  check('reload', 'after the reload the worker runs this checkout\'s script', passesUrl(await handler()));
  const before = await windows();
  const t = await host.session('sD').call('createTab', {}).catch(error => ({error: messageOf(error)}));
  check('reload', 'createTab answers the session\'s tab', Number.isInteger(t?.id), JSON.stringify(t));
  const during = await windows();
  const own = during.find(w => !before.some(b => b.id === w.id));
  check('reload', 'cua\'s window opened on that tab alone', own?.tabs.length === 1 && own.tabs[0].id === t?.id, JSON.stringify(own));
  await host.session('sD').end();
  await sleep(1500);
  const after = await windows();
  check('reload', 'the turn\'s end closes cua\'s window', ids(after) === ids(before), `before ${ids(before)}, after ${ids(after)}`);
  // Chrome's own answer to windows.create {focused: false, url} on macOS (the ticket's other candidate)
  const answers = await inWorker(`(async () => { const out = []; for (let i = 0; i < 5; i++) {
    const w = await chrome.windows.create({focused: false, type: 'normal', url: 'about:blank'});
    out.push({tabs: w.tabs?.length ?? null, focused: w.focused}); await chrome.windows.remove(w.id); } return out; })()`);
  check('reload', 'Chrome answers windows.create {focused: false, url} with its tab, 5 of 5', answers.every(a => a.tabs === 1), JSON.stringify(answers));
  host.sock.destroy();
} catch (error) {
  check('probe', 'ran to the end', false, messageOf(error).slice(0, 400));
}
try { await dt('Browser.close'); } catch {}
ws?.close();
const failed = checks.filter(c => !c.ok).length;
say(`${checks.length - failed} of ${checks.length} checks held`);
process.exit(failed ? 1 : 0);
