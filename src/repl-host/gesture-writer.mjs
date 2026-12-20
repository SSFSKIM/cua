// #721. Supervision is a property of a specific connection in this trusted worker,
// not a fifth nativePipe method. An older host or a copied socket has no entry:
// never fall back to writing a gesture without a supervisor tracking its release.
const writers = new WeakMap();

export function registerGestureWriter(pipe, write) {
  writers.set(pipe, write);
  return pipe;
}

export function gestureWriter(pipe) {
  return writers.get(pipe);
}
