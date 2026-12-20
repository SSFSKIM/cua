// The observations one connection made of each app (docs/doperpowers/specs/2026-10-18-own-native-engine-design.md,
// Design "Indexes, tokens and handles" and "The service", Diff; the Decision Log's M1a pre-flight item 3 and M1a.3 item
// 3): per (connection, app) the latest observation as the renderer and the diff take it, {skyshot, numbering}, where the
// numbering is ./render.mjs's over the engine's tokens (a kept token keeps its index, a new one takes the next never
// issued, a vanished one's index is retired for good, and a new lineage keeps no index but reissues none either, #708).
//
//   observe(app, skyshot, {disableDiff}) -> the text the model reads: the full tree with disableDiff (the service's
//       alone: the engine is never sent it, so its lineage and the indexes go on, #708), else the diff against the
//       previous observation of the app (the full tree when there is none, it was of another lineage, or the diff would
//       be longer). Every observation advances the baseline, including one whose text the caller discards (a
//       screenshot's).
//   read(app, skyshot, {disableDiff, root, depth, floor}) -> {text, outline}: what observe answers, and the outline the model is
//       shown in its place when that text is longer than OUTLINE_CAP (#658; ./view.mjs), else outline null. With `root`
//       or `depth` it is a view (render.mjs renderView): the full text of its scope, never a diff and never outlined, on
//       the observation's own numbering. `root` is an index the model read before: one of another lineage than the
//       previous observation's, or of an app not observed, answers the "no longer valid" sentence, and one the new
//       numbering does not hold answers as element() does; a refused view advances nothing, so the next observation
//       still answers against the last one the model was shown. The engine has observed by then (its screenshot and
//       lineage moved on), so until an observation of the app succeeds every input to it is refused (`ready`).
//       `floor` is the connection's for the app (./index-floors.mjs), below which no index is issued.
//   floors() -> {app: next}: the next index of every app observed, which the MCP connection keeps as its floors.
//   checkRoot(app, root): the refusal a view's `root` meets against the latest observation, before the engine is asked.
//   ready(app): throws observationRequired while a refused view stands for the app.
//   element(app, index) -> {token, lineage}: the token the latest observation numbered `index`, and the lineage it
//       belongs to, which the action carries. An index never issued for the app on this connection answers the vendor's
//       `<n> is an invalid element ID`; one issued and retired since (in this lineage or an earlier one), or any index
//       for an app this connection has not observed, answers the vendor's "no longer valid" sentence (cua never reuses
//       an index, so a stale one is always refused).
//   lineage(app) -> the lineage of the app's latest observation, which every action carries (a coordinate's too).
//   focus(app) -> {focusedIndex, focusedRole?}: the index the latest observation gave the app's focused element and its
//       role, or focusedIndex null when the observation named none (#188: the focus a selection in the trailer cannot
//       mask; value-free).
//
// The refusals are the engine's sentences under its error form (-10005 with the vendor's envelope), so the model reads
// one form whichever side refuses.
import {randomUUID} from 'node:crypto';
import {diff} from './diff.mjs';
import {advanceNumbering, indexState, render, renderOutline, renderView} from './render.mjs';
import {OUTLINE_CAP} from './view.mjs';
import {SkyComputerUseError} from './protocol.mjs';

const NO_LONGER_VALID = 'The element ID is no longer valid. Try to get the on-screen content again and see if that resolves the issue.';
const OBSERVE_FIRST = 'The app was observed for a view that was then refused, so nothing is sent until it is observed again: call getAXState() first.';
const refused = (errorName, reason) => new SkyComputerUseError({code: -10005, reason, errorName});

// Local to this worker. Compare publication order rather than timestamps (or the
// model's app spelling): resolution, substitution and approval can all yield.
let publication = 0;
export const publishedThrough = () => publication;

export function createObservations() {
  const latest = new Map();   // app -> {skyshot, numbering}
  const stopped = new Map(); // app -> index floor, the only part that survives native stop
  const stale = new Set();    // apps whose last observation was a refused view

  function rootRefusal(numbering, root) {
    const named = indexState(numbering, root);
    if (named.state === 'invalid') return refused('invalidElementID', `${root} is an invalid element ID`);
    if (named.state === 'retired') return refused('elementNoLongerValid', NO_LONGER_VALID);
    return null;
  }

  function read(app, skyshot, {disableDiff = false, root, depth, floor = 0} = {}) {
    const previous = latest.get(app) ?? null;
    floor = Math.max(floor, stopped.get(app) ?? 0);
    const current = {skyshot, numbering: advanceNumbering(previous?.numbering ?? null, skyshot, floor)};
    let rendered;
    if (root !== undefined || depth !== undefined) {
      if (root !== undefined) {
        const refusal = previous?.numbering.lineage !== skyshot.lineage ? refused('elementNoLongerValid', NO_LONGER_VALID) : rootRefusal(current.numbering, root);
        if (refusal) { stale.add(app); throw refusal; }
      }
      rendered = {text: renderView(skyshot, current.numbering, {root, depth}), outline: null};
    } else {
      const text = disableDiff || previous?.receipt || skyshot.handoff === true ? render(skyshot, current.numbering) : diff(previous, current);
      rendered = {text, outline: text.length > OUTLINE_CAP ? renderOutline(skyshot, current.numbering, text.length) : null};
    }
    if (skyshot.handoff === true) {
      // Return a one-use receipt, never an observation number the caller can choose.
      // Failed screenshot reads and failed output leave this observation pending.
      current.receipt = randomUUID();
      rendered.handoffReceipt = current.receipt;
    } else current.published = ++publication;
    latest.set(app, current);
    stale.delete(app);
    stopped.delete(app);
    return rendered;
  }

  return {
    observe: (app, skyshot, options) => read(app, skyshot, options).text,
    read,

    // A stop retires even a delivered observation. Keep its index floor but neither reuse
    // the tokens on the next read nor let a late handoff receipt restore authority.
    invalidate(app) {
      stopped.set(app, latest.get(app)?.numbering.next ?? stopped.get(app) ?? 0);
      latest.delete(app);
    },

    checkRoot(app, root) {
      const numbering = latest.get(app)?.numbering;
      const refusal = numbering ? rootRefusal(numbering, root) : refused('elementNoLongerValid', NO_LONGER_VALID);
      if (refusal) throw refusal;
    },

    received(app, receipt) {
      const current = latest.get(app);
      if (!current?.receipt || current.receipt !== receipt) return false;
      delete current.receipt;
      current.published = ++publication;
      return true;
    },

    revisionForInput(app, admitted) {
      const current = latest.get(app);
      if (current?.receipt || current?.published > admitted) {
        throw new SkyComputerUseError({code: -10005, errorName: current.receipt ? 'appChangedByPeer' : 'inputBusy',
          reason: 'The observation changed or was not delivered. Nothing was sent. Observe the app again before acting.',
          meta: {beforeInput: true}});
      }
      const revision = current?.skyshot.revision;
      return Number.isSafeInteger(revision) && revision > 0 ? revision : undefined;
    },

    ready(app) {
      if (stopped.has(app)) throw refused('observationRequired', 'Native work was stopped. Fresh app state is required before input.');
      if (stale.has(app)) throw refused('observationRequired', OBSERVE_FIRST);
    },

    element(app, index) {
      if (!Number.isInteger(index)) throw new TypeError('elementIndex must be an integer');
      if (stale.has(app)) throw refused('observationRequired', OBSERVE_FIRST);
      const numbering = latest.get(app)?.numbering;
      if (!numbering) throw refused('elementNoLongerValid', NO_LONGER_VALID);
      const named = indexState(numbering, index);
      if (named.state === 'invalid') throw refused('invalidElementID', `${index} is an invalid element ID`);
      if (named.state === 'retired') throw refused('elementNoLongerValid', NO_LONGER_VALID);
      return {token: named.token, lineage: numbering.lineage};
    },

    // #721: an engine that failed to return a frame can already have advanced its tree and screenshot.
    // An action must name the revision we rendered, not merely the lineage shared by both revisions.
    clickRevision(app, needsPixels) {
      const shot = latest.get(app)?.skyshot;
      if (!shot?.lineage || !Number.isSafeInteger(shot.revision) || shot.revision < 1) {
        throw refused('heldInputUnavailable', 'Read the app state before a modified click.');
      }
      if (needsPixels && !shot.screenshot?.url) {
        throw refused('noScreenshotForCoordinates', 'Get a fresh screenshot before a modified click at coordinates.');
      }
      return shot.revision;
    },

    lineage(app) {
      return latest.get(app)?.numbering.lineage;
    },

    floors() {
      return Object.fromEntries([...stopped, ...[...latest].map(([app, {numbering}]) => [app, numbering.next])]);
    },

    focus(app) {
      const {skyshot, numbering} = latest.get(app) ?? {};
      const index = skyshot?.focused == null ? undefined : numbering.indexes.get(skyshot.focused);
      if (index === undefined) return {focusedIndex: null};
      const role = [...(skyshot.nodes ?? []), ...(skyshot.menuBar ?? [])].find(node => node.token === skyshot.focused)?.role;
      return {focusedIndex: index, ...(typeof role === 'string' ? {focusedRole: role} : {})};
    },
  };
}
