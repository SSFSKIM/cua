// #657: an image a js result carries that is larger than a model reads whole gets one text item right after it, saying
// its size in pixels, that coordinates are in those pixels, and the factor to apply. Claude Code shows any image over
// 2000 px a side at 2000 (its note gives the factor, but not which space a click wants), and the model API resizes one
// over its visual-token budget without telling anyone; cua's macOS engine sizes its own screenshots under both
// (native/engine Config.swift `ScreenshotLimit`), and so does cua's browser service its tabs' viewport screenshots
// (src/browser-service/screenshot-limit.mjs, #679), so this label is for what those caps do not reach: the vendor's
// engine, Linux, a full-page or clipped tab screenshot, either cap set to false, an image a cell emitted itself.
import {base64ImageSize, fittedSize as fitted, imageSize} from '../browser-service/screenshot-limit.mjs';

// What Claude Code and a Claude 4.7-or-later model take unresized: 2000 px a side (Claude Code) and 4,784 visual tokens,
// one per 28 × 28 patch (platform.claude.com/docs/en/build-with-claude/vision-coordinates).
export const SHOWN_LIMIT = Object.freeze({maxSide: 2000, maxTokens: 4784});
export const SETTING = '"screenshotLimit": "standard" in ~/.config/cua/engine.json';

const tokens = (w, h) => Math.ceil(w / 28) * Math.ceil(h / 28);
const fits = (w, h, {maxSide, maxTokens}) => w <= maxSide && h <= maxSide && tokens(w, h) <= maxTokens;

// The largest size of the same aspect within `limit` (Anthropic's reference `resized_size`, as the engine's
// `screenshotFittedSize`), and the pixel size in an image's header: the browser service's, which caps tab screenshots
// with the same function (src/browser-service/screenshot-limit.mjs, #679).
export const fittedSize = (width, height, limit = SHOWN_LIMIT) => fitted(width, height, limit);
export {imageSize};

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
    + `If your model reads images below 2000 px (before Claude 4.7), it saw less: multiply by ${width} ÷ the width it saw, and on cua's macOS engine or in a Chrome tab set ${SETTING} so screenshots come at that size.`;
}

// `content` with a label after each image over the limit. Images it cannot read the size of pass alone.
export function labelLargeImages(content) {
  if (!content.some(item => item?.type === 'image')) return content;
  return content.flatMap(item => {
    if (item?.type !== 'image' || typeof item.data !== 'string') return [item];
    const size = base64ImageSize(item.data);
    const label = size && oversizeLabel(size);
    return label ? [item, {type: 'text', text: label}] : [item];
  });
}
