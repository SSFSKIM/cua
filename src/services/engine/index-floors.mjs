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
//
//   result meta   INDEX_FLOORS_META: {<app path>: next}, every app the service has numbered (./service.mjs, after each
//                 observation shown)
//   request meta  INDEX_FLOORS_META: {<app path>: next}, the highest each app reached on the connection (the server's
//                 alone: a client's key is dropped); INDEX_SEED_META: the device session's seed, every app's floor at
//                 least (the server's alone, and only a device session's)
//   result meta   INDEX_SEED_APPLIED_META: the seed this service numbered from, set by every request that carried one:
//                 the attestation, by the component that assigns indexes, that the seed was honoured. A runtime that does
//                 not set it (an older service, Linux's, the vendor's) never had a seed honoured (src/mcp/server.mjs).
//   device wire   INDEX_SEED_META: the seed in a device session's initialize parameters, and the device's report in a
//                 work result's meta once its service attested the seed: the seed or the highest next index of the
//                 session's apps, whichever is higher (src/mcp/http.mjs, server.mjs, target.mjs)
export const INDEX_FLOORS_META = 'cua/indexFloors';
export const INDEX_SEED_META = 'cua/indexSeed';
export const INDEX_SEED_APPLIED_META = 'cua/indexSeedApplied';
// The highest seed a device session takes or a client carries forward. A session numbers on from it, so it leaves 2^52
// increments before an index stops being a safe integer.
export const SEED_LIMIT = 2 ** 52;

const valid = value => Number.isSafeInteger(value) && value >= 0;
// Whether `value` is a seed a session may number on from.
export const validSeed = value => valid(value) && value <= SEED_LIMIT;
// The seed `meta` (a request's metadata) carries, or null.
export const seedOf = meta => (validSeed(meta?.[INDEX_SEED_META]) ? meta[INDEX_SEED_META] : null);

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
