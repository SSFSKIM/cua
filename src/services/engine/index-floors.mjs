// The index floors (#708; docs/doperpowers/specs/2026-10-18-own-native-engine-design.md, the #708 entry): per app, the
// next index the connection's numbering would issue (./render.mjs, `next`), carried by the MCP connection
// (src/mcp/server.mjs) across what ends the service that numbered it while the connection lives on: the runtime's idle
// stop and a replaced trusted worker. A service that starts over numbers each app on from its floor, so it never
// reissues an index the model may still hold, in its context or in a kernel that outlived the worker. Within one cell
// cua's REPL host (src/repl-host/supervisor.mjs, #712) merges the reports by each app's maximum and sends every later
// service request of the cell the request's floors raised to them, so a worker replaced partway through the cell
// numbers on from what the one before it issued.
//
//   result meta   INDEX_FLOORS_META: {<app path>: next}, every app the service has numbered (./service.mjs, after each
//                 observation shown)
//   request meta  INDEX_FLOORS_META: {<app path>: next}, the highest each app reached on the connection (the server's
//                 alone: a client's key is dropped)
export const INDEX_FLOORS_META = 'cua/indexFloors';

const valid = value => Number.isSafeInteger(value) && value >= 0;

// The floor `meta` (a request's metadata) gives `app`, or 0.
export function floorOf(meta, app) {
  const floors = meta?.[INDEX_FLOORS_META];
  const value = floors && typeof floors === 'object' && Object.hasOwn(floors, app) ? floors[app] : undefined;
  return valid(value) ? value : 0;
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
