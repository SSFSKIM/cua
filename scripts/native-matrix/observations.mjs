// The matrix's observations: cells that run and are reported, never judged, in either direction (rulings 1355 and
// 1358: firesPaste). An observation is known by its cell, section and id (ruling 1362), never by a row's own
// `observation` mark: a row recorded before the mark existed is still one, and the mark on any other row is malformed
// and takes nothing out of a verdict. The probe's rows (./probe-run.mjs PROBE_ROWS) carry the mark for the reader.
export const OBSERVATION_CELLS = Object.freeze([Object.freeze({section: 'intervention', id: 'chrome/intervention.firesPaste'})]);

// Whether a row (by section and id) is an observation's. -> boolean.
export const isObservationRow = ({section, id}) => OBSERVATION_CELLS.some(c => c.section === section && c.id === id);
