// #679 in a real headless Chrome (support/real-chrome.mjs): a tab whose viewport is over the screenshot limit comes back
// at the fitted size, the image shows the whole viewport (each cell of a grid that fills it has its own colour at the
// image point of its centre, decoded by Chrome itself), and a click, double click, drag and move at a point read off
// that image reach the cell there. Under the default at a 2560-px viewport, the issue's case; under a lowered limit at
// the usual 1000 × 800; and the default at 1000 × 800 changes nothing: the image is the viewport's size and the events
// go to the very points given. The service's own handlers run over the page's CDP socket; the host and the extension
// only relay these commands. A page at a device pixel ratio below 1 (zoomed out) is captured rather than screencast, and
// comes back within the limit too. Skipped where this machine has no Chrome.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromePath, realChrome} from './support/real-chrome.mjs';
import {CuaInput, INPUT_HANDLERS} from '../../src/browser-service/input.mjs';
import {SCREENSHOT_HANDLERS} from '../../src/browser-service/screenshot.mjs';
import {DEFAULT_LIMIT, ScreenshotSpaces, base64ImageSize, fittedSize} from '../../src/browser-service/screenshot-limit.mjs';

const skip = chromePath() == null ? 'no Chrome on this machine' : false;
const timeout = 90_000;
const COLUMNS = 8, ROWS = 4;
// One hue per cell, far enough apart that a JPEG's error cannot make one read as another.
const colour = i => {
  const hue = (i * 360 / (COLUMNS * ROWS) * 7) % 360;
  const light = i % 2 ? 40 : 65;
  return `hsl(${hue}, 90%, ${light}%)`;
};
const cells = Array.from({length: COLUMNS * ROWS}, (_, i) => `<div id="c${i}" style="background:${colour(i)}"></div>`).join('');
const PAGE = `<!doctype html><html><head><style>html,body{margin:0;height:100%;overflow:hidden}
#grid{display:grid;grid-template-columns:repeat(${COLUMNS},1fr);grid-template-rows:repeat(${ROWS},1fr);width:100vw;height:100vh}
</style></head><body><div id="grid">${cells}</div><script>
window.hits = [];
for (const type of ['click', 'dblclick', 'mousedown', 'mouseup']) addEventListener(type, e => hits.push(type + ':' + e.target.id));
addEventListener('mousemove', e => { window.over = e.target.id; });
</script></body></html>`;

// The page's cells as [{id, x, y, rgb}], x and y the centre in CSS pixels, rgb the colour Chrome paints.
const cellsOf = chrome => chrome.evaluate(`[...document.querySelectorAll('#grid > div')].map(e => {
  const r = e.getBoundingClientRect(), c = getComputedStyle(e).backgroundColor.match(/\\d+/g).map(Number);
  return {id: e.id, x: r.left + r.width / 2, y: r.top + r.height / 2, rgb: c};
})`);
// The colours of the JPEG `data` at image points, as Chrome decodes it.
const coloursAt = (chrome, data, points) => chrome.evaluate(`(async () => {
  const img = new Image(); img.src = 'data:image/jpeg;base64,${data}'; await img.decode();
  const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const g = canvas.getContext('2d'); g.drawImage(img, 0, 0);
  return ${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(Math.floor(x), Math.floor(y), 1, 1).data.slice(0, 3)]);
})()`);
const nearest = (rgb, palette) => palette.reduce((best, cell) => {
  const d = cell.rgb.reduce((sum, v, i) => sum + (v - rgb[i]) ** 2, 0);
  return d < best.d ? {id: cell.id, d} : best;
}, {id: null, d: Infinity}).id;

// The service's session over the page's socket: its screenshot and input handlers, with no host between.
function sessionOn(chrome, limit) {
  const cdp = {
    call: (tabId, method, params, options) => chrome.cdp.call(tabId, method, params, options),
    callTarget: (target, method, params, options) => chrome.cdp.call(target.tabId, method, params, options),
    waitForPageLoadEvent: async () => {},
    withInternalScreencast: async (tabId, work) => await work(() => true, () => {}),
    waitForEvent(tabId, predicate, {signal, timeoutMs, timeoutMessage}) {
      return new Promise((resolve, reject) => {
        const stop = chrome.onEvent(event => { if (predicate(event)) { done(); resolve(event); } });
        const timer = setTimeout(() => { done(); reject(new Error(timeoutMessage)); }, timeoutMs);
        const aborted = () => { done(); reject(new Error('aborted')); };
        const done = () => { stop(); clearTimeout(timer); signal?.removeEventListener('abort', aborted); };
        signal?.addEventListener('abort', aborted);
      });
    },
  };
  const input = new CuaInput(cdp, {async moveMouse() { return {}; }}, null, {platform: process.platform === 'darwin' ? 'darwin' : 'linux'});
  return {cdp, input, platform: input.platform, screenshotSpaces: new ScreenshotSpaces(), screenshotLimit: () => limit};
}

// Shoots the page under `limit`, checks the image against the viewport and the cells, then acts at points read off it.
// -> {viewport, image, mouse: the Input.dispatchMouseEvent points sent, as [type, x, y]}
async function shootAndAct(chrome, limit, {expectCapped}) {
  const session = sessionOn(chrome, limit);
  const {cssVisualViewport: view} = await chrome.cdp.call(1, 'Page.getLayoutMetrics');
  const viewport = {width: view.clientWidth, height: view.clientHeight};
  const {data} = await SCREENSHOT_HANDLERS.tab_screenshot({tab_id: '1'}, session);
  const image = base64ImageSize(data);
  const fitted = fittedSize(Math.round(viewport.width), Math.round(viewport.height), limit);
  assert.ok(Math.abs(image.width - fitted.width) <= 2 && Math.abs(image.height - fitted.height) <= 2,
    `image ${image.width}×${image.height}, fitted ${fitted.width}×${fitted.height}, viewport ${viewport.width}×${viewport.height}`);
  assert.equal(image.width < Math.round(viewport.width), expectCapped, `capped: ${image.width} against ${viewport.width}`);
  if (limit != null) assert.ok(Math.max(image.width, image.height) <= limit.maxSide && Math.ceil(image.width / 28) * Math.ceil(image.height / 28) <= limit.maxTokens);
  // Each cell's centre, read off the image: that cell's colour there.
  const palette = await cellsOf(chrome);
  const at = cell => ({x: cell.x * image.width / viewport.width, y: cell.y * image.height / viewport.height});
  const colours = await coloursAt(chrome, data, palette.map(cell => [at(cell).x, at(cell).y]));
  assert.deepEqual(colours.map(rgb => nearest(rgb, palette)), palette.map(cell => cell.id), 'the image shows the whole viewport, each cell where it is');
  // Then each input at points read off the image.
  const run = (type, params) => INPUT_HANDLERS[type]({tab_id: '1', ...params}, session);
  const [first, middle, last] = [palette[0], palette[COLUMNS + 3], palette.at(-1)];
  chrome.cdp.sent.length = 0;
  for (const cell of [first, middle, last]) await run('cua_click', at(cell));
  await run('cua_double_click', at(middle));
  await run('cua_drag', {path: [at(first), at(middle), at(last)]});
  await run('cua_move', at(middle));
  const hits = await chrome.evaluate('window.hits');
  assert.deepEqual(hits.filter(h => h.startsWith('click:')).slice(0, 3), [first, middle, last].map(c => `click:${c.id}`));
  assert.ok(hits.includes(`dblclick:${middle.id}`), JSON.stringify(hits));
  assert.deepEqual(hits.filter(h => /^mouse(down|up):/.test(h)).slice(-2), [`mousedown:${first.id}`, `mouseup:${last.id}`], 'the drag from the first cell to the last');
  assert.equal(await chrome.evaluate('window.over'), middle.id);
  const mouse = chrome.cdp.sent.filter(s => s.method === 'Input.dispatchMouseEvent').map(s => [s.params.type, s.params.x, s.params.y]);
  return {viewport, image, at, cells: {first, middle, last}, mouse};
}

const pages = {'/grid': PAGE};

test('real Chrome: a 2560-px viewport comes back within the default limit, and a click read off it hits there', {skip, timeout}, async t => {
  const chrome = await realChrome(t, pages, {windowSize: [2560, 1000]});
  await chrome.load('/grid');
  // A headless window larger than its screen may be held to the screen; the viewport is then set as cua's viewport
  // capability sets it (src/chrome/host.mjs sendViewport).
  if ((await chrome.cdp.call(1, 'Page.getLayoutMetrics')).cssVisualViewport.clientWidth <= 2000) {
    t.diagnostic('the window was held under 2560 px: the viewport is overridden to 2560 × 1000');
    await chrome.cdp.call(1, 'Emulation.setDeviceMetricsOverride', {width: 2560, height: 1000, deviceScaleFactor: 1, mobile: false});
  }
  const {viewport, image} = await shootAndAct(chrome, DEFAULT_LIMIT, {expectCapped: true});
  assert.ok(viewport.width > 2000, `the viewport is ${viewport.width} CSS px wide`);
  assert.ok(image.width <= 2000, `${image.width}`);
});

test('real Chrome: under a limit of 800 the 1000 × 800 viewport comes back at 800 × 640, and the input lands', {skip, timeout}, async t => {
  const chrome = await realChrome(t, pages);
  await chrome.load('/grid');
  const {image} = await shootAndAct(chrome, {maxSide: 800, maxTokens: 4600}, {expectCapped: true});
  assert.equal(image.width, 800);
});

test('real Chrome: the default changes nothing at 1000 × 800: the image is the viewport, the events go to the points given', {skip, timeout}, async t => {
  const chrome = await realChrome(t, pages);
  await chrome.load('/grid');
  const {viewport, image, at, cells: {first, middle, last}, mouse} = await shootAndAct(chrome, DEFAULT_LIMIT, {expectCapped: false});
  assert.deepEqual([image.width, image.height], [Math.round(viewport.width), Math.round(viewport.height)]);
  const pressed = mouse.filter(([type]) => type === 'mousePressed').slice(0, 3).map(([, x, y]) => ({x, y}));
  assert.deepEqual(pressed, [first, middle, last].map(at), 'each press at exactly the point given');
  assert.deepEqual(at(middle), {x: middle.x, y: middle.y});
});

test('real Chrome: a page drawn below one device pixel per CSS pixel (captured, not screencast) comes back within the limit, and input lands', {skip, timeout}, async t => {
  const chrome = await realChrome(t, pages);
  await chrome.load('/grid');
  await chrome.cdp.call(1, 'Emulation.setDeviceMetricsOverride', {width: 2560, height: 1000, deviceScaleFactor: 0.8, mobile: false});
  assert.ok(Math.abs(await chrome.evaluate('devicePixelRatio') - 0.8) < 1e-6);
  const {viewport, image} = await shootAndAct(chrome, DEFAULT_LIMIT, {expectCapped: true});
  t.diagnostic(`viewport ${viewport.width}×${viewport.height} CSS px, image ${image.width}×${image.height}`);
  assert.ok(chrome.cdp.sent.length > 0);
});
