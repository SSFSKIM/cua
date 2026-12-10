// #679: a tab's viewport screenshot no larger than a model is shown it, and tab.cua's points in that screenshot's pixels
// (src/browser-service/screenshot-limit.mjs, screenshot.mjs, input.mjs). First the size function against the engine's
// own vectors (native/engine Tests/EngineTests/ScreenshotLimitTests.swift), the setting's shapes and its file, and the
// mapping; then through the service on the real host with the fake extension: the screencast and the capture sized
// under each setting, each pointer command's point scaled by the returned image over the viewport, and a viewport
// within the limit sent exactly what it was before. This file's HOME is its own, so engine.json is the test's.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  DEFAULT_LIMIT, STANDARD_LIMIT, ScreenshotLimitSetting, ScreenshotSpaces, fittedSize, parseScreenshotLimit, settingsPath,
} from '../../src/browser-service/screenshot-limit.mjs';
import {execute, readyBrowser, rejection, scriptedPages, serviceOnHost} from './support/service-on-host.mjs';

const HOME = mkdtempSync(join(tmpdir(), 'cua-679-'));
process.env.HOME = HOME;
process.on('exit', () => rmSync(HOME, {recursive: true, force: true}));
const SETTINGS = join(HOME, '.config', 'cua', 'engine.json');
mkdirSync(join(HOME, '.config', 'cua'), {recursive: true});
const setting = text => (text == null ? rmSync(SETTINGS, {force: true}) : writeFileSync(SETTINGS, text));

const tokens = ({width, height}) => Math.ceil(width / 28) * Math.ceil(height / 28);
const size = (w, h, limit) => { const s = fittedSize(w, h, limit); return [s.width, s.height]; };
const side = n => ({maxSide: n, maxTokens: 4600});

// --- the size function, the engine's vectors -----------------------------------------------------------------------

test('a size within the limit is kept; over it, the largest of its aspect within 2000 px a side and 4,600 tokens', () => {
  for (const [w, h] of [[1220, 1720], [1172, 976], [2000, 1281], [1920, 1080], [601, 401], [1, 1], [2000, 1]]) assert.deepEqual(size(w, h), [w, h]);
  assert.deepEqual(size(2560, 1640), [2000, 1281]);
  assert.deepEqual(size(3024, 1964), [2000, 1299]);
  assert.deepEqual(size(1000, 3000), [667, 2000]);
  const square = fittedSize(2800, 2600);
  assert.ok(square.width < 2000 && tokens(square) <= 4600, JSON.stringify(square));
  assert.ok(tokens({width: square.width + 28, height: square.height + 28}) > 4600, 'the largest that fits');
  assert.ok(tokens(fittedSize(2000, 2000)) <= 4600);
  for (const limit of [DEFAULT_LIMIT, STANDARD_LIMIT, side(800)]) {
    for (const [w, h] of [[5120, 2880], [2560, 1640], [3024, 1964], [2800, 2600], [1000, 3000], [6000, 400], [400, 6000], [1999, 1999]]) {
      const fitted = fittedSize(w, h, limit);
      assert.ok(Math.max(fitted.width, fitted.height) <= limit.maxSide && tokens(fitted) <= limit.maxTokens, `${w}×${h} ${JSON.stringify(limit)}`);
      const long = w >= h ? fitted.width / w : fitted.height / h;
      assert.ok(Math.abs((w >= h ? fitted.height : fitted.width) - Math.min(w, h) * long) <= 1, `${w}×${h}: the aspect kept`);
    }
  }
  assert.deepEqual(size(2560, 1640, STANDARD_LIMIT), [1344, 861]);
  assert.deepEqual(size(1200, 800, STANDARD_LIMIT), [1200, 800]);
  assert.deepEqual(size(1920, 1080, side(800)), [800, 450]);
  assert.deepEqual(size(700, 500, side(800)), [700, 500]);
  assert.deepEqual(size(5120, 2880, null), [5120, 2880], 'false: no limit');
});

test('the setting\'s shapes are the engine\'s; any other value names the setting', () => {
  const path = '/h/.config/cua/engine.json';
  assert.equal(parseScreenshotLimit(undefined, path), DEFAULT_LIMIT);
  assert.deepEqual(DEFAULT_LIMIT, {maxSide: 2000, maxTokens: 4600});
  assert.deepEqual(parseScreenshotLimit('standard', path), {maxSide: 1568, maxTokens: 1500});
  assert.deepEqual(parseScreenshotLimit(1000, path), {maxSide: 1000, maxTokens: 4600});
  assert.deepEqual(parseScreenshotLimit(64, path), {maxSide: 64, maxTokens: 4600});
  assert.equal(parseScreenshotLimit(false, path), null);
  for (const value of [true, 'Standard', 'off', 63, 800.5, -1, null, '1000', 100_001]) {
    assert.throws(() => parseScreenshotLimit(value, path), {message: 'screenshotLimit in /h/.config/cua/engine.json must be "standard" (for models before Claude 4.7), a whole number of pixels a side of at least 64, or false for no limit (or absent: 2000 px a side and 4,600 visual tokens)'}, String(value));
  }
});

test('the setting is read from the file when it changes: absent is the default, an invalid value fails each read until fixed', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cua-679-setting-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const path = join(dir, 'engine.json');
  const read = new ScreenshotLimitSetting(path);
  assert.equal(read.current(), DEFAULT_LIMIT);
  writeFileSync(path, '{"screenshotLimit": 800}');
  assert.deepEqual(read.current(), side(800));
  writeFileSync(path, '{"engine": "cua", "screenshotLimit": "standard"}');
  assert.equal(read.current(), STANDARD_LIMIT);
  writeFileSync(path, '{"screenshotLimit": "off"}');
  assert.throws(() => read.current(), {message: `No screenshot was taken: screenshotLimit in ${path} must be "standard" (for models before Claude 4.7), a whole number of pixels a side of at least 64, or false for no limit (or absent: 2000 px a side and 4,600 visual tokens).`});
  assert.throws(() => read.current(), /screenshotLimit in/, 'again, while the file is unchanged');
  writeFileSync(path, '[1, 2]');
  assert.throws(() => read.current(), {message: `No screenshot was taken: ${path} is not a JSON object; cua reads screenshotLimit from it.`});
  writeFileSync(path, '{"screenshotLimit": false}');
  assert.equal(read.current(), null);
  rmSync(path);
  assert.equal(read.current(), DEFAULT_LIMIT);
  assert.equal(settingsPath({HOME: '/h'}), '/h/.config/cua/engine.json');
});

test('a point follows the tab\'s latest capped screenshot; with none it is the same object', () => {
  const spaces = new ScreenshotSpaces();
  const point = {x: 10, y: 20};
  assert.equal(spaces.toViewport(4, point), point);
  spaces.record(4, {image: {width: 2000, height: 781}, viewport: {width: 2560, height: 1000}});
  assert.deepEqual(spaces.toViewport(4, {x: 1000, y: 390.5}), {x: 1280, y: 500});
  assert.equal(spaces.toViewport(5, point), point, 'another tab');
  spaces.record(4, null);
  assert.equal(spaces.toViewport(4, point), point, 'a screenshot within the limit');
});

// --- through the service ---------------------------------------------------------------------------------------------

const u16be = n => [(n >> 8) & 0xff, n & 0xff];
// A JPEG's header up to its frame marker: what the service reads the returned size from.
const jpeg = (w, h) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...u16be(16), ...Buffer.alloc(14, 0x41),
  0xff, 0xc0, ...u16be(17), 8, ...u16be(h), ...u16be(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, 0, 12]).toString('base64');

// A tab whose viewport is `viewport` CSS px at device pixel ratio `dpr`. The screencast answers with a frame of
// the size it was bounded to (`frameSize` can say otherwise), unless `screencast` is false; the capture with a JPEG of
// its clip's size at its scale times the ratio.
async function tabOn(t, {viewport: [width, height], dpr = 1, screencast = true, frameSize, zoomBlind = false}) {
  const pages = scriptedPages();
  let ext;
  const view = {pageX: 0, pageY: 0, clientWidth: width, clientHeight: height};
  const cdp = request => {
    const {debuggee: {tabId}, method, params} = request;
    if (method === 'Runtime.evaluate' && params?.expression === 'window.devicePixelRatio') return {result: {type: 'number', value: dpr}};
    if (method === 'Page.getLayoutMetrics') return {cssVisualViewport: view, cssContentSize: {x: 0, y: 0, width, height: height * 3}};
    // The wheel scroll's probe finds a scroller with no room, so the wheel answers at once (wheel-scroll.test.mjs).
    if (method === 'DOM.getNodeForLocation') return {backendNodeId: 'wheel-hit'};
    if (method === 'DOM.resolveNode' && params?.backendNodeId === 'wheel-hit') return {object: {type: 'object', objectId: 'wheel-node'}};
    if (method === 'Runtime.callFunctionOn' && params?.objectId === 'wheel-node') return {result: {type: 'object', objectId: 'probe'}};
    if (method === 'Runtime.callFunctionOn' && params?.objectId === 'probe') return {result: {type: 'object', value: {observable: true, room: false}}};
    if (method === 'Page.startScreencast') {
      pages.sent.push({tabId, method, params});
      if (!screencast) throw new Error('screencast unavailable');
      const [w, h] = frameSize ?? [params.maxWidth, params.maxHeight];
      setImmediate(() => ext.cdpEvent({tabId}, 'Page.screencastFrame', {data: jpeg(w, h), sessionId: 1, metadata: {timestamp: Date.now() / 1000 + 1}}));
      return {};
    }
    if (method === 'Page.captureScreenshot') {
      pages.sent.push({tabId, method, params});
      const {clip} = params;
      // zoomBlind: as if Chrome took the clip's CSS size for its own pixels, so a zoomed-out page comes back larger.
      const ratio = zoomBlind ? 1 : dpr;
      return {data: jpeg(Math.round(clip.width * clip.scale * ratio), Math.round(clip.height * clip.scale * ratio))};
    }
    return pages.cdp(request);
  };
  const env = await serviceOnHost(t, {pages: {...pages, cdp, bind(extension) { ext = extension; pages.bind(extension); }}});
  const browserId = await readyBrowser(env.service);
  const {id} = await execute(env.service, {type: 'create_tab', browser_id: browserId});
  const run = (type, params = {}) => execute(env.service, {type, browser_id: browserId, tab_id: id, ...params});
  const sent = method => pages.sent.filter(s => s.method === method).map(s => s.params);
  // The mouse events the page was sent since the last call, as [type, x, y].
  let seen = 0;
  const mouse = () => {
    const events = pages.sent.filter(s => s.method === 'Input.dispatchMouseEvent' && s.params.type !== 'mouseWheel');
    const fresh = events.slice(seen);
    seen = events.length;
    return fresh.map(s => [s.params.type, s.params.x, s.params.y]);
  };
  return {run, sent, mouse, shoot: params => run('tab_screenshot', params)};
}
const sizeOf = data => { const b = Buffer.from(data, 'base64'); return [b.readUInt16BE(b.indexOf(Buffer.from([0xff, 0xc0])) + 7), b.readUInt16BE(b.indexOf(Buffer.from([0xff, 0xc0])) + 5)]; };

test('a 2560 × 1000 viewport comes back at 2000 × 781, and every pointer command\'s point is scaled to the page', async t => {
  setting(null);
  const {shoot, sent, run, mouse} = await tabOn(t, {viewport: [2560, 1000]});
  assert.deepEqual(sizeOf((await shoot()).data), [2000, 781]);
  assert.deepEqual(sent('Page.startScreencast'), [{everyNthFrame: 1, format: 'jpeg', maxHeight: 781, maxWidth: 2000, quality: 80}]);
  mouse();
  await run('cua_click', {x: 1000, y: 390.5});
  assert.deepEqual(mouse(), [['mouseMoved', 1280, 500], ['mousePressed', 1280, 500], ['mouseReleased', 1280, 500]]);
  await run('cua_double_click', {x: 500, y: 0});
  assert.deepEqual(mouse().map(e => e.slice(1)), Array(5).fill([640, 0]));
  await run('cua_drag', {path: [{x: 0, y: 0}, {x: 2000, y: 781}]});
  assert.deepEqual(mouse(), [['mouseMoved', 0, 0], ['mousePressed', 0, 0], ['mouseMoved', 2560, 1000], ['mouseReleased', 2560, 1000]]);
  await run('cua_move', {x: 100, y: 0});
  assert.deepEqual(mouse(), [['mouseMoved', 128, 0]]);
  await run('cua_scroll', {x: 1000, y: 390.5, scroll_x: 0, scroll_y: 400});
  const wheel = sent('Input.dispatchMouseEvent').filter(p => p.type === 'mouseWheel');
  assert.deepEqual(wheel.map(p => [p.x, p.y, p.deltaX, p.deltaY]), [[1280, 500, 0, 400]], 'the point scaled, the distance not');
});

test('the point follows the returned image\'s size, not the asked one', async t => {
  setting(null);
  const {shoot, run, mouse} = await tabOn(t, {viewport: [2560, 1000], frameSize: [1999, 781]});
  await shoot();
  mouse();
  await run('cua_click', {x: 1999, y: 781});
  assert.deepEqual(mouse()[1], ['mousePressed', 2560, 1000]);
});

test('without a screencast frame the capped viewport is captured at the fitted scale', async t => {
  setting(null);
  const {shoot, sent, run, mouse} = await tabOn(t, {viewport: [2560, 1000], dpr: 2, screencast: false});
  assert.deepEqual(sizeOf((await shoot()).data), [2000, 781]);
  assert.deepEqual(sent('Page.captureScreenshot'), [{format: 'jpeg', quality: 80, clip: {x: 0, y: 0, width: 2560, height: 1000, scale: 0.5 * 2000 / 2560}}],
    'the long side\'s ratio, at the CSS scale');
  mouse();
  await run('cua_click', {x: 1000, y: 390.5});
  assert.deepEqual(mouse()[1], ['mousePressed', 1280, 500]);
});

test('a zoomed-out capture that still comes back over the limit is taken once more at the scale that fits it', async t => {
  setting(null);
  const {shoot, sent, run, mouse} = await tabOn(t, {viewport: [2400, 1350], dpr: 0.8, zoomBlind: true});
  assert.deepEqual(sizeOf((await shoot()).data), [2000, 1125]);
  assert.deepEqual(sent('Page.captureScreenshot').map(p => p.clip.scale.toFixed(6)), [(1.25 * 2000 / 2400).toFixed(6), (1.25 * 0.8 * 2000 / 2400).toFixed(6)]);
  mouse();
  await run('cua_click', {x: 1000, y: 562.5});
  assert.deepEqual(mouse()[1], ['mousePressed', 1200, 675]);
  // Within the limit even so: one capture, as before, and no scaling.
  const small = await tabOn(t, {viewport: [1000, 800], dpr: 0.8, zoomBlind: true});
  assert.deepEqual(sizeOf((await small.shoot()).data), [1250, 1000]);
  assert.equal(small.sent('Page.captureScreenshot').length, 1);
  small.mouse();
  await small.run('cua_click', {x: 5, y: 7});
  assert.deepEqual(small.mouse()[1], ['mousePressed', 5, 7]);
});

test('a viewport within the limit is sent exactly what it was before, and a capped tab\'s next uncapped screenshot ends the scaling', async t => {
  setting(null);
  const {shoot, sent, run, mouse} = await tabOn(t, {viewport: [800, 600]});
  assert.deepEqual(sizeOf((await shoot()).data), [800, 600]);
  assert.deepEqual(sent('Page.startScreencast'), [{everyNthFrame: 1, format: 'jpeg', maxHeight: 600, maxWidth: 800, quality: 80}]);
  mouse();
  await run('cua_click', {x: 5, y: 7});
  assert.deepEqual(mouse(), [['mouseMoved', 5, 7], ['mousePressed', 5, 7], ['mouseReleased', 5, 7]]);
  // Under 640 the same viewport is capped; back to the default, the next screenshot is not, and neither is the point.
  setting('{"screenshotLimit": 640}');
  assert.deepEqual(sizeOf((await shoot()).data), [640, 480]);
  await run('cua_click', {x: 320, y: 240});
  assert.deepEqual(mouse()[1], ['mousePressed', 400, 300]);
  setting(null);
  assert.deepEqual(sizeOf((await shoot()).data), [800, 600]);
  await run('cua_click', {x: 320, y: 240});
  assert.deepEqual(mouse()[1], ['mousePressed', 320, 240]);
});

test('engine.json\'s screenshotLimit sizes the tab too: a number, "standard", false; an invalid value fails only a viewport screenshot', async t => {
  const {shoot, sent, run, mouse} = await tabOn(t, {viewport: [2560, 1000]});
  setting('{"screenshotLimit": 800}');
  assert.deepEqual(sizeOf((await shoot()).data), [800, 313]);
  mouse();
  await run('cua_click', {x: 400, y: 156.5});
  assert.deepEqual(mouse()[1], ['mousePressed', 1280, 500]);
  setting('{"screenshotLimit": "standard"}');
  const standard = sizeOf((await shoot()).data);
  assert.ok(standard[0] <= 1568 && tokens({width: standard[0], height: standard[1]}) <= 1500, String(standard));
  setting('{"screenshotLimit": false}');
  assert.deepEqual(sizeOf((await shoot()).data), [2560, 1000]);
  await run('cua_click', {x: 1280, y: 500});
  assert.deepEqual(mouse()[1], ['mousePressed', 1280, 500]);
  setting('{"screenshotLimit": true}');
  assert.match((await rejection(shoot())).message, /^No screenshot was taken: screenshotLimit in .*engine\.json must be "standard"/);
  assert.deepEqual(sizeOf((await shoot({fullPage: true})).data), [2560, 3000], 'a full page is never capped, and never asks the setting');
  assert.deepEqual(sizeOf((await shoot({cropX: 0, cropY: 0, cropWidth: 2400, cropHeight: 100})).data), [2400, 100]);
  assert.equal(sent('Page.startScreencast').length, 3);
  setting(null);
});
