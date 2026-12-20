// Call-scoped native dispatch. Only the supervisor can admit a write; only the trusted client
// reading the very same pipe can confirm it. A JS result, worker death and EOF prove neither.
import {randomUUID} from 'node:crypto';
import {encodeFrame} from '../services/engine/protocol.mjs';

export const STOP_WAIT_MS = 2000;

export function nativeDispatch({publish, withdraw, worker, turns}) {
  const seen = new Set();
  const admissions = new Map(); // typed upstream id -> invocation, including while queued
  const uncertain = new Set(); // task keys only: never retain the dead worker, cell or its contents
  let closed = false;

  function admit(id, turn) {
    if (seen.has(id) || (typeof id !== 'string' && !Number.isSafeInteger(id))) return null;
    seen.add(id);
    const key = turn?.session_id && turn.turn_id ? JSON.stringify([turn.session_id, turn.turn_id]) : null;
    const call = {id, key, uuid: randomUUID(), stopped: false, settled: false, routes: new Set()};
    admissions.set(id, call);
    if (closed) revoke(call, false);
    return call;
  }

  function allowed(current) {
    return current && !current.expired && !current.native.stopped && !turns.has(current.native.key);
  }

  function dispatch(self, current, message) {
    const call = current?.native;
    if (!allowed(current) || (message.gesture && !call.key) ||
        (message.native_call !== undefined && message.native_call !== call.uuid)) {
      return self.child.send({type: 'native_pipe_response', id: message.id, ok: false, error: 'Native stop requested', refused: true});
    }
    self.relay.handle({...message, op: 'write'}, () => {
      const connection = message.connection_id;
      // A worker can restart within the cell and reuse every pipe id. Keep both obligations.
      let route = [...call.routes].find(r => r.self === self && r.connection === connection);
      if (!route) {
        route = {self, call, connection, pending: new Set()};
        call.routes.add(route);
      }
      if (message.app) {
        route.capable = message.native_call === call.uuid;
        route.after = message.after;
      }
      self.nativeWrites.set(message.id, route);
      if (route.capable || message.gesture) route.pending.add(message.id);
      if (message.gesture) route.gesture = message.id;
    });
  }

  function lose(route) {
    route.call.lost = true;
    uncertain.add(route.call.key);
  }

  function answered(self, message) {
    const route = self.nativeWrites.get(message.id);
    if (!route) return;
    self.nativeWrites.delete(message.id);
    const required = route.pending.delete(message.id);
    if (route.gesture === message.id) route.gesture = null;
    if (message.clean === false || (required && message.clean !== true)) lose(route);
  }

  function report(call) {
    if (!call.cancelled) return;
    const state = call.waiting ? 'pending' : call.confirmed ? 'confirmed' : 'unconfirmed';
    publish({requestId: call.id, state, jsSettled: call.settled});
  }

  function received(self, {native_call, connection_id, after, clean}) {
    const route = self.nativeStops.get(connection_id);
    if (!route || route.call.uuid !== native_call || route.after !== after) return;
    self.nativeStops.delete(connection_id);
    const {call} = route;
    if (clean !== true || route.pending.size) lose(route);
    if (--call.waiting) return;
    clearTimeout(call.deadline);
    call.confirmed = !call.lost && !call.unsupported;
    report(call);
    call.done.resolve();
  }

  function fail(route) {
    received(route.self, {native_call: route.call.uuid, connection_id: route.connection, after: route.after, clean: false});
  }

  function revoke(call, cancelled) {
    if (call.stopped) return;
    call.stopped = true;
    call.cancelled = cancelled;
    const self = worker();
    self?.post({type: 'native_revoke', native_call: call.uuid});
    withdraw(call);
    const routes = [];
    for (const route of call.routes.values()) {
      if (!route.capable) call.unsupported = true;
      else if (route.self !== self) lose(route);
      else routes.push(route);
    }
    call.waiting = routes.length;
    report(call);
    if (!routes.length) return;
    call.done = Promise.withResolvers();
    call.deadline = setTimeout(() => routes.forEach(fail), STOP_WAIT_MS);
    for (const route of routes) {
      const {after, connection} = route;
      self.nativeStops.set(connection, route);
      // Arm before writing, so even a reply in the next read cannot outrun the correlation.
      const frame = encodeFrame({jsonrpc: '2.0', id: -after, method: 'stopNative', params: {nativeCall: call.uuid, after}});
      if (!self.post({type: 'native_arm', native_call: call.uuid, connection_id: connection, after}) ||
          !self.relay.control(connection, frame)) fail(route);
    }
  }

  return {
    admit, allowed, dispatch, answered, received,
    cancel(id) {
      const call = admissions.get(id);
      if (call) revoke(call, true);
    },
    close() {
      closed = true;
      for (const call of admissions.values()) {
        revoke(call, false);
        // Even a prior cancellation cannot replace the disconnect signal on an old engine.
        for (const route of call.routes.values())
          if (route.gesture && !route.capable) route.self.relay.interrupt(route.connection);
      }
    },
    workerEnded(self) {
      for (const route of self.nativeWrites.values()) if (route.pending.size) lose(route);
      for (const route of self.nativeStops.values()) fail(route);
    },
    async finish(call) {
      call.settled = true;
      admissions.delete(call.id);
      report(call);
      // The receipt can arrive after JS finished. Keep turn_ended from closing its socket first.
      if (call.waiting) await call.done.promise;
      for (const route of call.routes.values()) if (route.pending.size) lose(route);
    },
    uncertain(key) {
      if (uncertain.has(key)) return true;
      const self = worker();
      return Boolean(self && ([...self.nativeWrites.values()].some(r => r.call.key === key && r.pending.size)
        || [...self.nativeStops.values()].some(r => r.call.key === key)));
    },
  };
}
