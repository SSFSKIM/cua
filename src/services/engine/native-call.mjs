// Private to the owned worker. Neither request metadata nor the four-method pipe carries this
// authority. A vendor nodeRepl and a copied socket have no registration.
const runtimes = new WeakMap();
const writers = new WeakMap();

export function registerNativeRuntime(nativePipe, runtime) {
  runtimes.set(nativePipe, runtime);
}

export function nativeRuntime(nodeRepl) {
  return runtimes.get(nodeRepl?.nativePipe);
}

export function registerNativeWriter(pipe, writer) {
  writers.set(pipe, writer);
  return pipe;
}

export function nativeWriter(pipe) {
  return writers.get(pipe);
}
