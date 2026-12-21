// The index floors (#708; docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, the #708 entry): per app, the
// next index the connection's numbering would issue (./render.mjs, `next`), carried by the MCP connection
// (src/mcp/server.mjs) across what ends the service that numbered it while the connection lives on: the runtime's idle
// stop and a replaced trusted worker. A service that starts over numbers each app on from its floor, so it never
// reissues an index the model may still hold, in its context or in a kernel that outlived the worker. Within one cell
// cua's REPL host (src/repl-host/supervisor.mjs, #712) merges the reports by each app's maximum and sends every later
// service request of the cell the request's floors raised to them, so a worker replaced partway through the cell
// numbers on from what the one before it issued.
//
//
// A device session (#712, the same spec's #712 entry) cannot carry per-app floors across sessions: the client keeps one
// high-water number per device instead, the seed, which the next session's server puts under every app's floor.
// Prevention comes before dispatch: on a session whose server acknowledged the seed, no seeded work reaches a component
// unless every layer down to the service that numbers has declared, for its current instance, that it honours the seed
// (INDEX_SEED_PROTOCOL): it numbers on from the seed, or hands seeded work only to a next layer that declared the same.
// A layer that has not declared gets none, and is told why (unhonoured).
//
//   declarations  the REPL host: its InitializeResult's capabilities.experimental[INDEX_SEED_HONOURED], {version}, on
//                 every launch (src/repl-host/tools.mjs; the device server reads each launch's own, src/mcp/server.mjs);
//                 a trusted worker: `index_seed_honoured` in its runtime_ready (src/repl-host/trusted-worker.mjs); a
//                 service module that issues element indexes (INDEXED_SERVICES): an `indexSeedHonoured()` export that
//                 returns or resolves the version (src/services/sky.mjs, from its delegate; ./service.mjs)
//
//   result meta   INDEX_FLOORS_META: {<app path>: next}, every app the service has numbered (./service.mjs, after each
//                 observation shown)
//   request meta  INDEX_FLOORS_META: {<app path>: next}, the highest each app reached on the connection (the server's
//                 alone: a client's key is dropped); INDEX_SEED_META: the device session's seed, every app's floor at
//                 least (the server's alone, and only a device session's)
//   result meta   INDEX_SEED_APPLIED_META: the seed this service numbered from, set by every request that carried one;
//                 a result that reached the engine without it, or with a floor map not sound as a whole (validFloors),
//                 breaks the session, and nothing more is sent on it (src/repl-host/supervisor.mjs, src/mcp/server.mjs)
//   device wire   INDEX_SEED_META: the seed in a device session's initialize parameters, the device server's
//                 acknowledgement in its InitializeResult's meta (the same number), and its report in every work result's
//                 meta from the first: the seed or the highest next index of the session's apps, whichever is higher
//                 (src/mcp/http.mjs, server.mjs, target.mjs)
export const INDEX_FLOORS_META = 'cua/indexFloors';
export const INDEX_SEED_META = 'cua/indexSeed';
export const INDEX_SEED_APPLIED_META = 'cua/indexSeedApplied';
export const INDEX_SEED_HONOURED = 'cua/indexSeedHonoured';
// The version of the declarations above; any other value, or none, is no declaration.
export const INDEX_SEED_PROTOCOL = 1;
// The trusted services that issue element indexes, the computer surface's (src/runtime/launch.mjs SURFACE_SERVICES).
// Others issue none the floors cover (the browser service's AX actions are unavailable,
// src/browser-service/snapshot.mjs), so their requests need only a worker that declared.
export const INDEXED_SERVICES = new Set(['sky']);
// Why seeded work was not handed to `layer`, which has not declared that it honours the seed; and why a cell's later
// work was not sent once one of its requests met such a layer. Either took no effect.
const UPDATE = 'it may be older than the rest of cua on this device: update cua there';
export const unhonoured = layer => `cua: index_seed_unhonoured: ${layer} does not declare that it numbers element IDs on `
  + `from this device's earlier sessions, so nothing was sent to it and this took no effect (${UPDATE})`;
export const UNHONOURED_FENCE = 'cua: index_seed_unhonoured: an earlier request of this cell met a part of cua that does not '
  + `declare that it numbers element IDs on from this device's earlier sessions, so no later request of the cell is sent and this took no effect (${UPDATE})`;
// Why a cell's later work, or a session's, was not sent once a report of element-index floors was not sound.
export const UNSOUND_FENCE = 'cua: index_report_invalid: an earlier request of this cell reported element-index floors that are '
  + 'not whole numbers, so no later request of the cell is sent and this took no effect';
export const SEED_BROKEN = 'cua: index_seed_broken: an earlier result of this device session came without a sound element-index '
  + 'report, so the session runs no more work and this took no effect; call end_task, and the next call opens a new session';
// The highest seed a device session takes or a client carries forward. A session numbers on from it, so it leaves 2^52
// increments before an index stops being a safe integer.
export const SEED_LIMIT = 2 ** 52;

const valid = value => Number.isSafeInteger(value) && value >= 0;
// Whether `value` is a seed a session may number on from.
export const validSeed = value => valid(value) && value <= SEED_LIMIT;
// The seed `meta` (a request's metadata) carries, or null.
export const seedOf = meta => (validSeed(meta?.[INDEX_SEED_META]) ? meta[INDEX_SEED_META] : null);

// Whether `given` (a result's INDEX_FLOORS_META, as sent) is a sound floor map as a whole: a plain object whose every
// entry is a whole number from 0. A device session's layers judge the raw map before any normalization (raiseFloors,
// highestFloors) could drop the evidence; a map with any other entry breaks the session's attestation (#712).
export const validFloors = given => Boolean(given) && typeof given === 'object' && !Array.isArray(given)
  && Object.values(given).every(valid);

// The floor `meta` (a request's metadata) gives `app`: its own, or the device session's seed when that is higher, or 0.
export function floorOf(meta, app) {
  const floors = meta?.[INDEX_FLOORS_META];
  const value = floors && typeof floors === 'object' && Object.hasOwn(floors, app) ? floors[app] : undefined;
  const seed = meta?.[INDEX_SEED_META];
  return Math.max(valid(value) ? value : 0, validSeed(seed) ? seed : 0);
}

// Raises `floors` (a Map of app path to floor) to every valid entry of `given` (a result's INDEX_FLOORS_META); a floor
// never comes down. Returns `floors`.
export function raiseFloors(floors, given) {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return floors;
  for (const [app, value] of Object.entries(given)) if (valid(value) && value > (floors.get(app) ?? 0)) floors.set(app, value);
  return floors;
}

// The per-app maximum of `given` (each a request's or a result's INDEX_FLOORS_META, any of them absent) as a plain
// object, or null when none has a valid entry.
export function highestFloors(...given) {
  const floors = new Map();
  for (const each of given) raiseFloors(floors, each);
  return floors.size ? Object.fromEntries(floors) : null;
}
