// #657: an image a js result carries that is larger than a model reads whole gets one text item right after it, saying
// its size in pixels, that coordinates are in those pixels, and the factor to apply. Claude Code shows any image over
// 2000 px a side at 2000 (its note gives the factor, but not which space a click wants), and the model API resizes one
// over its visual-token budget without telling anyone; cua's macOS engine sizes its own screenshots under both
// (native/engine Config.swift `ScreenshotLimit`), so this label is for what that cap does not reach: the vendor's engine,
// Linux, a wide browser tab, an image a cell emitted itself.

// What Claude Code and a Claude 4.7-or-later model take unresized: 2000 px a side (Claude Code) and 4,784 visual tokens,
// one per 28 × 28 patch (platform.claude.com/docs/en/build-with-claude/vision-coordinates).
export const SHOWN_LIMIT = Object.freeze({maxSide: 2000, maxTokens: 4784});
export const SETTING = '"screenshotLimit": "standard" in ~/.config/cua/engine.json';

const tokens = (w, h) => Math.ceil(w / 28) * Math.ceil(h / 28);
const fits = (w, h, {maxSide, maxTokens}) => w <= maxSide && h <= maxSide && tokens(w, h) <= maxTokens;

// The largest size of the same aspect within `limit` (Anthropic's reference `resized_size`, as the engine's
// `screenshotFittedSize`). -> {width, height}
export function fittedSize(width, height, limit = SHOWN_LIMIT) {
  if (fits(width, height, limit)) return {width, height};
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

const factor = value => String(Number(value.toFixed(3)));
// The factor for each axis, one when they agree to three decimals (a fitted side is rounded, so they can differ).
const factors = (size, shown) => {
  const x = factor(size.width / shown.width), y = factor(size.height / shown.height);
  return x === y ? `multiply the coordinates you read off it by ${x}` : `multiply x by ${x} (${size.width} ÷ ${shown.width}) and y by ${y} (${size.height} ÷ ${shown.height})`;
};

// The label for an image of `width` × `height` pixels, or null when a model reads it whole.
export function oversizeLabel({width, height}) {
  if (!(width > 0 && height > 0) || fits(width, height, SHOWN_LIMIT)) return null;
  const shown = fittedSize(width, height);
  return `[cua] The image above is ${width}×${height} pixels; a screenshot's click, scroll and drag coordinates are in those pixels. `
    + `It is larger than a model reads whole, so you were likely shown it at about ${shown.width}×${shown.height}: ${factors({width, height}, shown)}. `
    + `If your model reads images below 2000 px (before Claude 4.7), it saw less: multiply by ${width} ÷ the width it saw, and on cua's macOS engine set ${SETTING} so screenshots come at that size.`;
}

// `content` with a label after each image over the limit. Images it cannot read the size of pass alone.
export function labelLargeImages(content) {
  if (!content.some(item => item?.type === 'image')) return content;
  return content.flatMap(item => {
    if (item?.type !== 'image' || typeof item.data !== 'string') return [item];
    let size = null;
    // The header only: a JPEG's frame marker follows its APP segments, under 192 KB for any image seen so far.
    try { size = imageSize(Buffer.from(item.data.slice(0, 262_144), 'base64')); } catch {}
    const label = size && oversizeLabel(size);
    return label ? [item, {type: 'text', text: label}] : [item];
  });
}
