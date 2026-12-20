// Ported from readable chatgpt-26.928.40906 R/cua_node/@oai/cua/dist/lib/js/oai_js_cua/src/tinysky_alt/bind_mac_app.js:5-156
// (a macOS App: the Target methods bound to one app through the trusted Sky service), for
// docs/doperpowers/specs/2026-10-14-own-repl-host-design.md (M3, CuaBootstrap; Table 1 "Target (App + decorated Tab)"
// and "App"). #120's clean-room rewrite replaces this port before distribution.
//
// bind_mac_app(sky, app) -> App. Element indexes and [x, y] coordinates map to Sky's snake_case payloads; scroll takes a
// page count (an object distance is refused before any input); paste defaults to text; screenshots are read from Sky's
// data: or file: URL and returned as bytes, a missing one an error (the combined observation returns the state alone).
// cua's additions: the error ends with the reason when the service gives one (`screenshotUnavailable`, cua's own
// engine for a window off screen, #367), else with the vendor's full stop; and getAXState and getAXStateAndScreenshot
// pass cua's view options `root` and `depth` (#658; src/services/engine/view.mjs), and write the service's `outline`
// in place of the text when it gives one (a plain observation past its cap), still returning the whole text.
import {observeMac} from './mac-observation.mjs';
import {image, screenshot_bytes, text} from './display.mjs';

// #721: use separate verbs all the way to the engine. An older layer may discard
// unfamiliar options on click or pressKey. Don't let serialization drop one here.
function gestureOptions(options, click) {
  const allowed = click ? ['key', 'durationMs', 'mouseButton'] : ['durationMs'];
  if (!options || typeof options !== 'object' || Array.isArray(options) || Reflect.ownKeys(options).some(k => !allowed.includes(k))) {
    throw new Error(`Expected options with only ${allowed.join(', ')}`);
  }
  const {key, durationMs, mouseButton} = options;
  const fields = {};
  if (click && key !== undefined) {
    if (typeof key !== 'string') throw new Error('key must be a modifier string');
    fields.key = key;
  }
  if (durationMs !== undefined) {
    if (!Number.isInteger(durationMs)) throw new Error('durationMs must be an integer');
    fields.duration_ms = durationMs;
  }
  if (click && mouseButton !== undefined) {
    if (typeof mouseButton !== 'string' && !Number.isInteger(mouseButton)) throw new Error('Invalid mouseButton');
    fields.mouse_button = mouseButton;
  }
  return fields;
}

// A duration from another API is still intent to hold; never silently send an ordinary tap.
function hasHoldOption(options) {
  return options?.durationMs !== undefined || options?.duration_ms !== undefined || options?.duration !== undefined;
}

function clickTarget(target) {
  return Array.isArray(target) ? {x: target[0], y: target[1]} : {element_index: target};
}

export function bind_mac_app(sky, app) {
  return {
    async getAXState(options) {
      return observeMac(sky, appStateRequest(app, options), async appState => {
        await text(appState.outline ?? appState.text, options);
        return appState.text;
      });
    },
    async getScreenshot(options) {
      return observeMac(sky, {app}, async appState => {
        if (appState.screenshot === null) throw new Error(`Screenshot unavailable for ${app}${typeof appState.screenshotUnavailable === 'string' ? `: ${appState.screenshotUnavailable}` : '.'}`);
        const bytes = await screenshot_bytes(appState.screenshot.url);
        await image({bytes, options});
        return bytes;
      });
    },
    async getAXStateAndScreenshot(options) {
      return observeMac(sky, appStateRequest(app, options), async appState => {
        const state = appState.text;
        await text(appState.outline ?? state, options);
        if (appState.screenshot === null) return {state};
        const bytes = await screenshot_bytes(appState.screenshot.url);
        await image({bytes, options});
        return {state, screenshot: bytes};
      });
    },
    paste(value, options) {
      const format = (options == null ? undefined : options.format) ?? 'text';
      return sky.paste({app, text: value, format});
    },
    click(target, options) {
      if (options?.key !== undefined || hasHoldOption(options)) {
        throw new Error('Use modifiedClick for a modifier or a duration');
      }
      const request = {app, ...clickTarget(target)};
      if ((options == null ? undefined : options.mouseButton) !== undefined) request.mouse_button = options.mouseButton;
      if ((options == null ? undefined : options.clickCount) !== undefined) request.click_count = options.clickCount;
      return sky.click(request);
    },
    async modifiedClick(target, options) {
      if (Array.isArray(target) ? target.length !== 2 || !Number.isFinite(target[0]) || !Number.isFinite(target[1]) : !Number.isSafeInteger(target)) {
        throw new Error('modifiedClick requires an element ID or [x, y]');
      }
      return sky.modified_click({app, ...clickTarget(target), ...gestureOptions(options, true)});
    },
    drag(from, to) {
      const [fromX, fromY] = from;
      const [toX, toY] = to;
      return sky.drag({app, from_x: fromX, from_y: fromY, to_x: toX, to_y: toY});
    },
    pressKey(key, options = undefined) {
      if (hasHoldOption(options)) throw new Error('Use holdKey for a duration');
      return sky.press_key({app, key});
    },
    async holdKey(key, options) {
      if (typeof key !== 'string') throw new Error('holdKey requires a key string');
      return sky.held_press_key({app, key, ...gestureOptions(options, false)});
    },
    scroll(target, direction, pages) {
      if (typeof pages == 'object') throw new Error('macOS scroll accepts pages, not pixels.');
      const request = {app, direction};
      if (Array.isArray(target)) {
        request.x = target[0];
        request.y = target[1];
      } else {
        request.element_index = target;
      }
      if (pages !== undefined) request.pages = pages;
      return sky.scroll(request);
    },
    selectText(elementIndex, value, options) {
      const request = {app, element_index: elementIndex, text: value};
      if ((options == null ? undefined : options.prefix) !== undefined) request.prefix = options.prefix;
      if ((options == null ? undefined : options.suffix) !== undefined) request.suffix = options.suffix;
      if ((options == null ? undefined : options.selectionType) !== undefined) request.selection_type = options.selectionType;
      return sky.select_text(request);
    },
    setValue: (elementIndex, value) => sky.set_value({app, element_index: elementIndex, value}),
    typeText: value => sky.type_text({app, text: value}),
    performSecondaryAction: (elementIndex, action) => sky.perform_secondary_action({app, element_index: elementIndex, action}),
  };
}

export function appStateRequest(app, options) {
  const request = {app};
  if ((options == null ? undefined : options.disableDiffing) !== undefined) request.disableDiff = options.disableDiffing;
  if (options?.root !== undefined) request.root = options.root;
  if (options?.depth !== undefined) request.depth = options.depth;
  return request;
}
