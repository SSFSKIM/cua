// Ported from readable chatgpt-26.928.40906 R/cua_node/@oai/cua/dist/lib/js/oai_js_cua/src/tinysky_alt/bind_linux_app.js:7-158
// (a Linux App: the Target methods bound to one window through the trusted Sky service), for
// docs/doperpowers/specs/2026-10-14-own-repl-host-design.md (M3, CuaBootstrap; Table 1 "Target (App + decorated Tab)"
// and "App"). #120's clean-room rewrite replaces this port before distribution.
//
// bind_linux_app(sky, window) -> App bound to `window`; every observation refreshes the bound window from Sky's answer.
// The accessibility state is always full and names its source ("Accessibility source: <source>\n<tree>"). A window has
// at most one screenshot region; a missing screenshot is an error alone (the combined observation returns the state).
// Element ids are String(index); scroll takes { pixels } (a positive finite number) or nothing, never a page count;
// paste is text only and types it; selectText and setValue are unavailable. Each refusal comes before any input.
//
// cua's one addition to the vendor's binder (docs/doperpowers/specs/2026-10-28-own-linux-engine-design.md, Observation;
// #171 M3): a window state whose `truncated` ({nodes, depth, failed}, cua-engine's count of the elements cut by the
// element limit, the depth limit and failed reads) counts any, ends its rendered state with the line
// `Accessibility tree truncated: at least <n> elements not shown (<reason>)`, in getAXState and the combined observation
// alike, emitted or not. Each count is a cut point whose subtree is never read, so <n> is a lower bound. The reason
// names each cause that cut something, with its count when there are several. A state without the field renders as the
// vendor's does.
//
// And its second (the design session's ruling, 2026-11-10; #171 M4 T14): a window state whose `notice` is a non-empty
// string (cua-engine's report of what a drag's after-release watch left pending: a late drag and drop, an unconfirmed
// drop or a failed watch) starts its rendered state with that sentence as its first line, before `Accessibility
// source:`, so the model reads it before it acts again. A state without it, or with an empty one, renders as before,
// byte for byte. The screenshot alone, the window and app lists and the releases show no notice: the next acting
// request is refused with it, so the model cannot act again without meeting it.
//
// And its third (#171 M5, the design session's ruling 897): a drag whose answer carries a `notice` (cua-engine's
// "the page may have started a drag that did not complete", from a Chrome hold that waited for a drag and drop that
// never came) writes that sentence, and a newline, as the cell's state output, so the model reads it though the drag
// resolves to nothing, as before. A drag without one writes nothing.
//
// And its fourth (#228, docs/doperpowers/specs/2026-11-27-electron-a11y-preflight.md E1 and E3; rulings 1251 and 1261):
// cua-engine asks a bare Electron window's application to turn its accessibility on only when a tree is wanted, so
// getScreenshot, which throws the tree away, sends `tree_wanted: false`; every read that wants the tree sends nothing
// new. A window state whose `tree_unavailable` names a reason cua knows (`no_provider`: an Electron window whose process
// is not on the accessibility bus; `asked`: its application was asked and the tree is still bare) ends its rendered
// state with that reason's sentence, after the tree and its truncation line, in getAXState and the combined observation
// alike, emitted or not. The sentence names the window's app, by a name the app itself sets, so its line breaks print
// escaped and it stays one line. A state without the field, or with a reason cua does not know, renders as before.
//
// And its fifth (#658; ./view.mjs, the same views as macOS's engine service): getAXState and getAXStateAndScreenshot
// take `root` (an element id the tree printed) and `depth` (levels below it or the window), and print that view of the
// tree in its place, its source line, notice, truncation line and tree_unavailable sentence kept; `disableDiffing` does
// nothing on Linux, in a view as before. A `root` the window's tree no longer holds is refused, printing nothing. A
// plain read whose state is longer than OUTLINE_CAP writes the tree's outline and its hint line instead, and still
// returns the whole state. getApp (./create-tinysky-alt.mjs) reads through `read_linux_state`, which gives what was read
// and what is shown.
import {image, one_screenshot, positive_pixels, require_plain_text, text} from './display.mjs';
import {escapeLineBreaks} from './line-breaks.mjs';
import {view_forest} from './linux-accessibility-tree.mjs';
import {OUTLINE_CAP, outline, outlineHint, viewLines, viewOptions} from './view.mjs';

// The causes of `truncated`, in the order the line names them.
const TRUNCATION_CAUSES = [['nodes', 'over the element limit'], ['depth', 'below the depth limit'], ['failed', 'unreadable']];

// The truncation line for a state's `truncated`, with the newline that puts it after the tree, or '' when it cut nothing.
function truncation(truncated) {
  const cut = TRUNCATION_CAUSES.map(([key, words]) => [Number.isSafeInteger(truncated?.[key]) && truncated[key] > 0 ? truncated[key] : 0, words]).filter(([count]) => count > 0);
  if (cut.length === 0) return '';
  const total = cut.reduce((sum, [count]) => sum + count, 0);
  const reason = cut.length === 1 ? cut[0][1] : cut.map(([count, words]) => `${count} ${words}`).join(', ');
  return `\nAccessibility tree truncated: at least ${total} elements not shown (${reason})`;
}

// What cua-engine's `tree_unavailable` reasons say, for the window's app.
const TREE_UNAVAILABLE = {
  no_provider: app => `No accessibility tree: ${app}, an Electron app by its window's role, is not on the accessibility bus, which it joins only as it starts; start it again with launch_app to get its elements.`,
  asked: app => `No accessibility tree yet: ${app} was asked to turn its accessibility on and has not shown its elements; observe again.`,
};

// The sentence for a state's `tree_unavailable` with the newline that puts it after the tree, or '' for none cua knows.
function unavailable(state) {
  const reason = state.tree_unavailable?.reason;
  if (typeof reason !== 'string' || !Object.hasOwn(TREE_UNAVAILABLE, reason)) return '';
  return `\n${TREE_UNAVAILABLE[reason](escapeLineBreaks(state.window.app))}`;
}

// A state's pending drag notice as its first line, with the newline that puts the rest after it, or ''. The notice
// names the app the drag went into by a name the app itself sets (its GTK application id or WM_CLASS), so its line
// breaks print escaped as the tree's do (#558, ruling 1178; ./line-breaks.mjs), and it stays one line.
const pending = notice => (typeof notice === 'string' && notice !== '' ? `${escapeLineBreaks(notice)}\n` : '');

// Each bound app's reader, for read_linux_state.
const readers = new WeakMap();

// What `app` (a bind_linux_app result) reads with `options` (getAXState's): {state, shown}, the state getAXState returns
// and the text it writes. Nothing is written here.
export function read_linux_state(app, options) {
  return readers.get(app)(options);
}

// A state's text, the tree given as its lines (or as one string).
function stateText(state, tree) {
  return `${pending(state.notice)}Accessibility source: ${state.ax_tree_source}\n${tree}${truncation(state.truncated)}${unavailable(state)}`;
}

// The state read with `options`: a view of the tree when they name `root` or `depth`, else the whole tree, shown as its
// outline past OUTLINE_CAP. -> {state, shown}.
function present(observed, options) {
  const {root, depth, view} = viewOptions(options);
  if (view) {
    const lines = viewLines(view_forest(observed.ax_tree), {root, depth});
    if (lines === null) throw new Error(`Unknown element ID ${root} for this window; observe it again with getAXState() for its current IDs.`);
    const state = stateText(observed, lines.join('\n'));
    return {state, shown: state};
  }
  const state = stateText(observed, observed.ax_tree.to_string());
  if (state.length <= OUTLINE_CAP) return {state, shown: state};
  const forest = view_forest(observed.ax_tree);
  const around = stateText(observed, `\n${outlineHint({length: state.length, depth: 99, complete: false})}`).length;
  const shown = outline(forest, around);
  return {state, shown: stateText(observed, [...shown.lines, outlineHint({length: state.length, ...shown})].join('\n'))};
}

export function bind_linux_app(sky, window) {
  async function windowState({include_screenshot, tree_wanted}) {
    const state = await sky.get_window_state({window, include_screenshot, ...(tree_wanted === false ? {tree_wanted} : {})});
    window = state.window;
    return state;
  }
  const read = async options => {
    viewOptions(options);
    return present(await windowState({include_screenshot: false}), options);
  };
  const app = {
    async getAXState(options) {
      const {state, shown} = await read(options);
      await text(shown, options);
      return state;
    },
    async getScreenshot(options) {
      const state = await windowState({include_screenshot: true, tree_wanted: false});
      const shot = one_screenshot(state.screenshots, window.id);
      if (shot === undefined) throw new Error(`Screenshot unavailable for window ${window.id}.`);
      const bytes = shot.bytes;
      await image({bytes, options});
      return bytes;
    },
    async getAXStateAndScreenshot(options) {
      viewOptions(options);
      const observed = await windowState({include_screenshot: true});
      const {state, shown} = present(observed, options);
      await text(shown, options);
      const shot = one_screenshot(observed.screenshots, window.id);
      if (shot === undefined) return {state};
      const bytes = shot.bytes;
      await image({bytes, options});
      return {state, screenshot: bytes};
    },
    click(target, options) {
      const request = {window};
      if (Array.isArray(target)) {
        request.x = target[0];
        request.y = target[1];
      } else {
        request.element_id = String(target);
      }
      if ((options == null ? undefined : options.mouseButton) !== undefined) request.mouse_button = options.mouseButton;
      if ((options == null ? undefined : options.clickCount) !== undefined) request.click_count = options.clickCount;
      return sky.click(request);
    },
    async drag(from, to) {
      const answer = await sky.drag({window, path: [{x: from[0], y: from[1]}, {x: to[0], y: to[1]}]});
      if (typeof answer?.notice === 'string' && answer.notice !== '') await text(`${answer.notice}\n`);
    },
    scroll(target, direction, distance) {
      if (typeof distance == 'number') throw new Error('Linux scroll accepts { pixels }, not pages.');
      const request = {window, direction};
      if (Array.isArray(target)) {
        request.x = target[0];
        request.y = target[1];
      } else {
        request.element_id = String(target);
      }
      if (distance !== undefined) request.pixels = positive_pixels(distance.pixels);
      return sky.scroll(request);
    },
    async selectText() {
      throw new Error('selectText is unavailable on Linux.');
    },
    async setValue() {
      throw new Error('setValue is unavailable on Linux; use click, pressKey, and typeText.');
    },
    paste: (value, options) => {
      require_plain_text(options, 'Linux');
      return sky.type_text({window, text: value});
    },
    pressKey: key => sky.press_key({window, key}),
    typeText: value => sky.type_text({window, text: value}),
    performSecondaryAction(elementIndex, action) {
      const elementId = String(elementIndex);
      return sky.perform_secondary_action({window, element_id: elementId, action});
    },
  };
  readers.set(app, read);
  return app;
}
