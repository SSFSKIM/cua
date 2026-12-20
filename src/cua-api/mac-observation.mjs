// #724. A get_app_state RPC can succeed while its public observer still fails
// (e.g. an unreadable screenshot). Delay handoff confirmation until the caller
// has its result. The association is local to this one request, not on the wire.
const deliveries = new WeakMap();

export async function observeMac(sky, input, consume) {
  const delivery = {};
  deliveries.set(input, delivery);
  try {
    const value = await consume(await sky.get_app_state(input));
    await delivery.confirm?.();
    return value;
  } finally {
    deliveries.delete(input);
  }
}

export async function confirmMacObservation(input, confirm) {
  const delivery = deliveries.get(input);
  if (delivery) delivery.confirm = confirm;
  else await confirm(); // raw get_app_state: the RPC result is the observation
}
