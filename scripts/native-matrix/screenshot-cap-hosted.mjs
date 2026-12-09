#!/usr/bin/env node
// The screenshot-cap cells (#657) on a GitHub-hosted macOS runner: ci-kit gate `screenshot-cap` (dispatch only,
// .github/ci-kit.yml), after the run's own engine is built and approved in a disposable home that is $HOME here.
//
// cua's engine captures a window over engine.json's `screenshotLimit` smaller (native/engine Config.swift
// `ScreenshotLimit`), and maps coordinates by the image it returned. The runner's display is too small for a window over
// the default 2000 px, so the mapping is proven under limits the setting lowers (the display switched to 1920x1080 first,
// and each lowered limit required to bind), on one engine whose setting changes
// between cells (it reads the key again when the file changes): the AppKit grid fixture (./fixtures/grid-window-fixture.swift),
// a window filling the screen with twelve coloured cells.
//
//   default    absent: the fixture and TextEdit's window come back at the vendor's size (frame × scale) when within it
//   off        false: the vendor's size
//   800        each side at most 800 px
//   standard   1568 px and 1,500 tokens
//
// In each cell the screenshot's size must be the fitted size of the window's (src/mcp/image-size.mjs `fittedSize`, the
// engine's rule in JS); then, for every grid cell, the colour the screenshot shows at the cell's centre (read from the
// JPEG through sips) must be that cell's, and a click at that point must reach that cell. A point one past the image's
// width is refused naming the image's size, a drag from one cell to another starts and ends in them, and a scroll lands
// in its cell.
//
//   node scripts/native-matrix/screenshot-cap-hosted.mjs --out <dir>
// Writes <dir>/report.json and report.md. Exit 0 PASS, 1 FAIL, 2 refused or a setup step failed.
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {fittedSize} from '../../src/mcp/image-size.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/grid-window-fixture.swift', import.meta.url));
export const BUNDLE_ID = 'dev.cua.grid-window-fixture';
const TEXTEDIT = '/System/Applications/TextEdit.app';
const DEFAULT_TOKENS = 4600;
// The settings in the order the cells run, with the limit each fits (Config.swift's; null for none).
export const SETTINGS = Object.freeze([
  {name: 'default', value: undefined, limit: {maxSide: 2000, maxTokens: DEFAULT_TOKENS}},
  {name: 'off', value: false, limit: null},
  {name: '800', value: 800, limit: {maxSide: 800, maxTokens: DEFAULT_TOKENS}, mustBind: true},
  {name: 'standard', value: 'standard', limit: {maxSide: 1568, maxTokens: 1500}, mustBind: true},
]);

/// The size row's verdict: the image at the expected size, and, for a lowered limit, a window over it (else the row
/// proves nothing about that limit).
export function judgeSize({setting, image, native, expected}) {
  if (image.width !== expected.width || image.height !== expected.height) return {result: 'FAIL', why: `${image.width} × ${image.height}, expected ${expected.width} × ${expected.height}`};
  if (setting.mustBind && expected.width === native.width && expected.height === native.height) return {result: 'FAIL', why: `the window (${native.width} × ${native.height}) is within the ${setting.name} limit: no proof of it`};
  return {result: 'PASS'};
}

/// The vendor's size for a window frame (points) at a scale, each side rounded up (Screenshot.swift `screenshotPixelSize`).
export const nativeSize = (frame, scale) => ({width: Math.ceil(frame.width * scale), height: Math.ceil(frame.height * scale)});
/// The size a capture of `native` comes back at under `limit`.
export const expectedSize = (native, limit) => (limit ? fittedSize(native.width, native.height, limit) : native);

/// The pixel at (x, y) of a BMP (24 or 32 bits, bottom-up or top-down). -> [r, g, b]
export function bmpPixel(bmp, x, y) {
  const offset = bmp.readUInt32LE(10), width = bmp.readInt32LE(18), height = bmp.readInt32LE(22), bits = bmp.readUInt16LE(28);
  if (bits !== 24 && bits !== 32) throw new Error(`a ${bits}-bit BMP`);
  if (x < 0 || y < 0 || x >= width || y >= Math.abs(height)) throw new Error(`(${x}, ${y}) outside ${width} × ${Math.abs(height)}`);
  const stride = Math.ceil(bits * width / 32) * 4;
  const row = height > 0 ? height - 1 - y : y;
  const at = offset + row * stride + x * (bits / 8);
  return [bmp[at + 2], bmp[at + 1], bmp[at]];
}

/// The index of the colour nearest `rgb` among `colours`.
export function nearest(rgb, colours) {
  let best = -1, distance = Infinity;
  colours.forEach((c, i) => {
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < distance) { distance = d; best = i; }
  });
  return best;
}

/// A cell's centre in the image's pixels, as the engine maps: the window-local point times the image's size over the frame.
export const imagePoint = (cell, win, image) => ({
  x: Math.floor((cell.frame.x + cell.frame.width / 2 - win.x) * image.width / win.width),
  y: Math.floor((cell.frame.y + cell.frame.height / 2 - win.y) * image.height / win.height),
});

/// One click row's verdict: the screenshot showed the cell at the point, and the click reached it.
export function judgeClick({cell, shown, reached, answer}) {
  if (shown !== cell) return {result: 'FAIL', why: `the screenshot shows cell ${shown} at cell ${cell}'s centre`};
  if (reached.length !== 1 || reached[0] !== cell) return {result: 'FAIL', why: `the click reached ${JSON.stringify(reached)} (answer ${answer?.ok ? 'ok' : answer?.errorName})`};
  return {result: 'PASS'};
}

export function render(report) {
  const lines = [`# screenshot-cap (#657): ${report.result}`, '', `- engine: ${report.engine?.engineVersion ?? '?'} build ${String(report.engine?.build ?? '?').slice(0, 12)}`];
  if (report.displayMode) lines.push(`- display mode: ${report.displayMode.ok ? 'switched' : `not switched (${report.displayMode.detail})`}, read back ${JSON.stringify(report.displayMode.readBack?.bounds ?? null)}`);
  if (report.fixture) lines.push(`- fixture window: ${report.fixture.frame.width} × ${report.fixture.frame.height} points at scale ${report.fixture.scale}`);
  if (report.problem) lines.push(`- problem: ${report.problem}`);
  for (const cell of report.cells ?? []) {
    lines.push('', `## ${cell.setting}: ${cell.result}`, '',
      `- screenshot ${cell.image ? `${cell.image.width} × ${cell.image.height}` : '?'}, window's own size ${cell.native ? `${cell.native.width} × ${cell.native.height}` : '?'}, expected ${cell.expected ? `${cell.expected.width} × ${cell.expected.height}` : '?'}${cell.capped ? ` (capped: ${JSON.stringify(cell.capped)})` : ''}`);
    for (const row of cell.rows ?? []) lines.push(`- ${row.what}: ${row.verdict?.result ?? '?'}${row.verdict?.why ? ` (${row.verdict.why})` : ''}${row.point ? ` at (${row.point.x}, ${row.point.y})` : ''}`);
    if (cell.problem) lines.push(`- problem: ${cell.problem}`);
  }
  return `${lines.join('\n')}\n`;
}

const readLog = file => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } };

async function attempt(fn) {
  try { const {result} = await fn(); return {ok: true, route: result?.meta?.inputRoute ?? null}; } catch (error) {
    return {ok: false, errorName: error?.errorName ?? null, message: String(error?.message ?? error).slice(0, 300)};
  }
}

export async function main(argv = process.argv.slice(2)) {
  const {values} = parseArgs({args: argv, options: {out: {type: 'string'}}});
  if (!values.out) { console.error('usage: screenshot-cap-hosted.mjs --out <dir>'); return 2; }
  // Loaded here, so the pure helpers above load anywhere (the unit test imports them).
  const {assertGithubHosted} = await import('../hosted-sittings/runner.mjs');
  const {engineFor, sleep, stage, stopEngine, typingAidsOff, waitFor} = await import('./focus-space-stage.mjs');
  assertGithubHosted(process.env, process.platform, 'the screenshot-cap cells');
  const {scratch, home, report, finish} = stage({name: 'screenshot-cap', issue: 657, out: values.out});
  report.cells = [];
  let engine = null, fixturePid = null;
  const settingsFile = join(home, '.config/cua/engine.json');
  // engine.json with `screenshotLimit` set to `value` (absent for undefined), its other keys kept; written whole and
  // renamed into place, as an editor saves.
  const setLimit = value => {
    let object = {};
    try { object = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch {}
    if (value === undefined) delete object.screenshotLimit; else object.screenshotLimit = value;
    fs.mkdirSync(dirname(settingsFile), {recursive: true});
    fs.writeFileSync(`${settingsFile}.tmp`, `${JSON.stringify(object)}\n`);
    fs.renameSync(`${settingsFile}.tmp`, settingsFile);
  };
  try {
    setLimit(undefined);
    engine = engineFor(home);
    report.engine = {build: engine.installed.build, engineVersion: engine.installed.engineVersion};
    const app = join(scratch, 'GridWindowFixture.app'), macos = join(app, 'Contents/MacOS');
    fs.mkdirSync(macos, {recursive: true});
    execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', join(macos, 'grid-window-fixture'), FIXTURE], {stdio: 'inherit', timeout: 300_000});
    fs.writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
<key>CFBundleName</key><string>GridWindowFixture</string>
<key>CFBundleExecutable</key><string>grid-window-fixture</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
`);
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'inherit'});
    typingAidsOff();
    // The image's 1024x768 display holds no window over the lowered limits' sizes: 1920x1080 at 1x, as the sittings'
    // setup switches it (../hosted-sittings/display-mode.mjs), for the session.
    const {switchDisplayMode} = await import('../hosted-sittings/display-mode.mjs');
    const mode = await switchDisplayMode();
    report.displayMode = {ok: mode.ok !== false, detail: mode.detail ?? null, readBack: mode.record?.readBack ?? null};
    console.log(`screenshot-cap: display mode ${JSON.stringify(report.displayMode)}`);
    const screenshots = join(scratch, 'screenshots');
    fs.mkdirSync(screenshots, {recursive: true});
    const observe = async target => {
      const {result} = await engine.client.execute('get_app_state', {app: target, includeScreenshot: true, outputDirectory: screenshots});
      return result;
    };

    // A normal window under the default: TextEdit's, at its own size.
    const document = join(scratch, 'person.txt');
    fs.writeFileSync(document, '');
    execFileSync('/usr/bin/open', ['-a', 'TextEdit', document], {stdio: 'ignore', timeout: 15_000});
    await sleep(2_000);
    const edit = await observe(TEXTEDIT);
    const editNative = nativeSize(edit.window.frame, edit.screenshot.scale);
    report.textEdit = {frame: edit.window.frame, scale: edit.screenshot.scale, image: {width: edit.screenshot.width, height: edit.screenshot.height}, native: editNative,
      verdict: edit.screenshot.width === editNative.width && edit.screenshot.height === editNative.height ? {result: 'PASS'} : {result: 'FAIL', why: 'TextEdit\'s window did not come back at its own size'}};
    console.log(`screenshot-cap: TextEdit ${report.textEdit.verdict.result} ${edit.screenshot.width}×${edit.screenshot.height} of ${editNative.width}×${editNative.height}`);
    try { execFileSync('/usr/bin/osascript', ['-e', 'tell application "TextEdit" to quit saving no'], {stdio: 'ignore', timeout: 15_000}); } catch {}

    const log = join(scratch, 'grid.jsonl');
    execFileSync('/usr/bin/open', ['-n', '-a', app, '--args', '--log', log], {stdio: 'ignore', timeout: 15_000});
    const ready = await waitFor(() => readLog(log).find(r => r.event === 'ready'), 'the grid fixture did not start');
    fixturePid = ready.pid;
    report.fixture = {frame: ready.frame, scale: ready.scale};
    await sleep(1_000);
    const colours = ready.cells.map(c => c.rgb);
    const columns = Math.round(ready.cells.length / 3);
    const eventsSince = (t, kind) => readLog(log).filter(r => r.event === 'event' && r.t >= t && r.kind === kind).map(r => r.cell);

    for (const setting of SETTINGS) {
      const cell = {setting: setting.name, rows: []};
      report.cells.push(cell);
      try {
        setLimit(setting.value);
        const shot = await observe(app);
        const win = shot.window.frame, image = {width: shot.screenshot.width, height: shot.screenshot.height};
        cell.image = image;
        cell.window = win;
        cell.native = nativeSize(win, shot.screenshot.scale);
        cell.expected = expectedSize(cell.native, setting.limit);
        cell.capped = shot.timings?.screenshotCapped ?? null;
        cell.rows.push({what: 'size', verdict: judgeSize({setting, image, native: cell.native, expected: cell.expected})});
        const jpeg = fileURLToPath(shot.screenshot.url), bmp = join(scratch, `${setting.name}.bmp`);
        fs.copyFileSync(jpeg, join(values.out, `${setting.name}.jpg`));
        execFileSync('/usr/bin/sips', ['-s', 'format', 'bmp', jpeg, '--out', bmp], {stdio: 'ignore', timeout: 30_000});
        const pixels = fs.readFileSync(bmp);
        const at = {};
        for (const c of ready.cells) {
          const point = imagePoint(c, win, image);
          at[c.index] = point;
          const shown = nearest(bmpPixel(pixels, point.x, point.y), colours);
          const t = Date.now();
          const answer = await attempt(() => engine.client.execute('click', {app, x: point.x, y: point.y}, {lineage: shot.lineage}));
          await sleep(400);
          const row = {what: `click cell ${c.index}`, point, shown, reached: eventsSince(t - 20, 'down'), answer};
          row.verdict = judgeClick({cell: c.index, ...row});
          cell.rows.push(row);
        }
        // One past the image's width: refused, naming the image's size.
        const outside = await attempt(() => engine.client.execute('click', {app, x: image.width, y: 1}, {lineage: shot.lineage}));
        cell.rows.push({what: 'click one past the width', answer: outside,
          verdict: !outside.ok && outside.errorName === 'pointOutsideScreenshot' && outside.message.includes(`${image.width} × ${image.height}`) ? {result: 'PASS'}
            : {result: 'FAIL', why: `${outside.ok ? 'ok' : outside.errorName}: ${outside.message ?? ''}`}});
        // A drag from the first cell to the one diagonally below it, and a scroll in the last.
        const to = columns + 1, last = ready.cells.length - 1;
        let t = Date.now();
        const drag = await attempt(() => engine.client.execute('drag', {app, from_x: at[0].x, from_y: at[0].y, to_x: at[to].x, to_y: at[to].y}, {lineage: shot.lineage}));
        await sleep(600);
        const downs = eventsSince(t - 20, 'down'), ups = eventsSince(t - 20, 'up');
        cell.rows.push({what: `drag cell 0 to cell ${to}`, answer: drag, downs, ups,
          verdict: downs.length === 1 && downs[0] === 0 && ups.length === 1 && ups[0] === to ? {result: 'PASS'} : {result: 'FAIL', why: `downs ${JSON.stringify(downs)}, ups ${JSON.stringify(ups)} (answer ${drag.ok ? 'ok' : drag.errorName})`}});
        t = Date.now();
        const scroll = await attempt(() => engine.client.execute('scroll', {app, x: at[last].x, y: at[last].y, direction: 'down', pages: 1}, {lineage: shot.lineage}));
        await sleep(600);
        const scrolls = eventsSince(t - 20, 'scroll');
        cell.rows.push({what: `scroll in cell ${last}`, answer: scroll, scrolls: scrolls.length,
          verdict: scrolls.length > 0 && scrolls.every(c => c === last) ? {result: 'PASS'} : {result: 'FAIL', why: `scroll events in ${JSON.stringify([...new Set(scrolls)])} (answer ${scroll.ok ? 'ok' : scroll.errorName})`}});
      } catch (error) {
        cell.problem = String(error?.message ?? error).slice(0, 400);
      }
      cell.result = !cell.problem && cell.rows.length && cell.rows.every(r => r.verdict.result === 'PASS') ? 'PASS' : 'FAIL';
      console.log(`screenshot-cap: ${setting.name} ${cell.result} ${cell.image?.width}×${cell.image?.height} of ${cell.native?.width}×${cell.native?.height}`
        + `${cell.problem ? ` problem=${cell.problem}` : ''} ${cell.rows.filter(r => r.verdict.result !== 'PASS').map(r => `${r.what}: ${r.verdict.why}`).join('; ')}`);
    }
    setLimit(undefined);
    const failed = report.textEdit.verdict.result !== 'PASS' || report.cells.some(c => c.result !== 'PASS');
    return finish(failed ? 1 : 0, render);
  } catch (error) {
    report.problem = String(error?.message ?? error).slice(0, 600);
    return finish(2, render);
  } finally {
    if (fixturePid) { try { process.kill(fixturePid); } catch {} }
    try { engine?.client.close(); } catch {}
    stopEngine();
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
