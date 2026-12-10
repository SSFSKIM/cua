// #679: a tab's viewport screenshot no larger than a model is shown it, and the points `tab.cua.*` takes in that
// screenshot's pixels, as cua's macOS engine does for windows since #657 (native/engine Config.swift `ScreenshotLimit`,
// Screenshot.swift `screenshotFittedSize`; the engine spec's Decision Log, 2026-12-09). Claude Code shows any image over
// 2000 px a side at 2000, and the model API resizes one over its visual-token budget, neither saying so; a tab's
// screenshot is in CSS pixels, so a viewport over the limit (a maximized Chrome on a 2560-px display at 1x) was shown
// smaller than the CSS pixels a click took, and a point read off it missed.
//
// The limit is engine.json's `screenshotLimit` (~/.config/cua/engine.json, the engine's own file and rules: absent,
// "standard", a whole number of pixels a side of at least 64, or false), read again when the file changes, so one
// setting sizes both the macOS engine's and the tabs' screenshots. A value the engine would refuse fails the screenshot
// with the engine's sentence; a file that cannot be read is no file (the default), as the engine reads a missing one.
//
// A tab's coordinates follow its latest viewport screenshot (ScreenshotSpaces): a point read off a capped image is
// scaled by the viewport's CSS size over the image's size before any input is sent. With no screenshot, or one taken
// at the viewport's own size, a point passes through unchanged.
import {readFileSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

const DEFAULT_TOKENS = 4600;
// 2000 px a side (Claude Code's edge) and 4,600 visual tokens, 184 under Claude 4.7's 4,784, as the engine's default.
export const DEFAULT_LIMIT = Object.freeze({maxSide: 2000, maxTokens: DEFAULT_TOKENS});
// For models before Claude 4.7: 1568 px a side and 1,500 tokens.
export const STANDARD_LIMIT = Object.freeze({maxSide: 1568, maxTokens: 1500});
export const MINIMUM_SIDE = 64;

const tokens = (w, h) => Math.ceil(w / 28) * Math.ceil(h / 28);
const fits = (w, h, {maxSide, maxTokens}) => w <= maxSide && h <= maxSide && tokens(w, h) <= maxTokens;

// The largest size of the same aspect within `limit` ({maxSide, maxTokens}; null: no limit), the size itself when it
// fits: Anthropic's reference `resized_size` (platform.claude.com/docs/en/build-with-claude/vision-coordinates), a
// binary search along the long side with the short side rounded, as the engine's `screenshotFittedSize`. -> {width, height}
export function fittedSize(width, height, limit = DEFAULT_LIMIT) {
  if (limit == null || !(width > 0 && height > 0) || fits(width, height, limit)) return {width, height};
  if (height > width) {
    const turned = fittedSize(height, width, limit);
    return {width: turned.height, height: turned.width};
  }
  const aspect = width / height;
  const short = long => Math.max(Math.round(long / aspect), 1);
  let lo = 1, hi = width;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid, short(mid), limit)) lo = mid; else hi = mid;
  }
  return {width: lo, height: short(lo)};
}

// The pixel size in an image's header (PNG, JPEG, GIF, WebP), or null when the bytes are none of these or cut short.
export function imageSize(bytes) {
  const b = bytes;
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return {width: b.readUInt32BE(16), height: b.readUInt32BE(20)};
  if (b.length >= 10 && b.toString('latin1', 0, 4) === 'GIF8') return {width: b.readUInt16LE(6), height: b.readUInt16LE(8)};
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const chunk = b.toString('latin1', 12, 16);
    if (chunk === 'VP8X') return {width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3)};
    if (chunk === 'VP8 ') return {width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff};
    if (chunk === 'VP8L') { const v = b.readUInt32LE(21); return {width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff)}; }
    return null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    // The first start-of-frame marker (SOF0 to SOF15, less DHT, JPG and DAC) holds the height, then the width.
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) { i += 1; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return {width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5)};
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

// The size of a base64 image's header: a JPEG's frame marker follows its APP segments, under 192 KB for any image seen.
export function base64ImageSize(data) {
  try { return imageSize(Buffer.from(data.slice(0, 262_144), 'base64')); } catch { return null; }
}

export const settingsPath = (env = process.env) => join(env.HOME || homedir(), '.config', 'cua', 'engine.json');

// `screenshotLimit` as engine.json holds it (`given`; undefined: absent) -> the limit, or null for false (no limit).
// Anything else throws the engine's sentence (Config.swift ScreenshotLimit.parse).
export function parseScreenshotLimit(given, path) {
  if (given === undefined) return DEFAULT_LIMIT;
  if (given === 'standard') return STANDARD_LIMIT;
  if (given === false) return null;
  if (typeof given === 'number' && Number.isInteger(given) && given >= MINIMUM_SIDE && given <= 100_000) return {maxSide: given, maxTokens: DEFAULT_TOKENS};
  throw new Error(`screenshotLimit in ${path} must be "standard" (for models before Claude 4.7), a whole number of pixels a side of at least ${MINIMUM_SIDE}, or false for no limit (or absent: 2000 px a side and 4,600 visual tokens)`);
}

// The setting as the file at `path` holds it now: read at the first screenshot and again whenever the file's
// modification time, size or inode changed since (one stat when none did). An invalid value throws at each screenshot
// until the file changes, naming the setting, as the engine fails its capture.
export class ScreenshotLimitSetting {
  #path;
  #stamp = undefined;
  #value = DEFAULT_LIMIT;
  #error = null;

  constructor(path = settingsPath()) { this.#path = path; }

  current() {
    let info = null;
    try { info = statSync(this.#path, {bigint: true}); } catch {}
    const stamp = info && `${info.mtimeNs}:${info.size}:${info.ino}`;
    if (stamp !== this.#stamp) {
      this.#stamp = stamp;
      [this.#value, this.#error] = this.#read(info != null);
    }
    if (this.#error) throw new Error(`No screenshot was taken: ${this.#error}.`);
    return this.#value;
  }

  #read(present) {
    if (!present) return [DEFAULT_LIMIT, null];
    let text;
    try { text = readFileSync(this.#path, 'utf8'); } catch { return [DEFAULT_LIMIT, null]; }
    let object;
    try { object = JSON.parse(text); } catch {}
    if (object === null || typeof object !== 'object' || Array.isArray(object)) return [DEFAULT_LIMIT, `${this.#path} is not a JSON object; cua reads screenshotLimit from it`];
    try { return [parseScreenshotLimit(object.screenshotLimit, this.#path), null]; } catch (error) { return [DEFAULT_LIMIT, error.message]; }
  }
}

let shared;
// The process's setting, at $HOME/.config/cua/engine.json.
export const currentScreenshotLimit = () => (shared ??= new ScreenshotLimitSetting()).current();

// Each tab's latest viewport screenshot space, kept only for a capped capture: the image's size against the viewport's
// CSS size it shows.
export class ScreenshotSpaces {
  #spaces = new Map();

  // After a viewport screenshot of tab `tabId`: `space` {image: {width, height}, viewport: {width, height}} when it was
  // capped, else null.
  record(tabId, space) {
    if (space == null) this.#spaces.delete(tabId);
    else this.#spaces.set(tabId, space);
  }

  // `point` {x, y} read off the tab's latest screenshot, in the viewport's CSS pixels: the same object when that
  // screenshot was at the viewport's own size, or none was taken.
  toViewport(tabId, point) {
    const space = this.#spaces.get(tabId);
    if (space == null) return point;
    return {x: point.x * space.viewport.width / space.image.width, y: point.y * space.viewport.height / space.image.height};
  }
}
