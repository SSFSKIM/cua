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
        // Only an actual negotiated app write incurs a task-release obligation.
        // An execute answer or stop receipt retires the call, not the pipe's endTask.
        if (route.capable) {
          self.nativeReleases ??= new Map();
          if (!self.nativeReleases.has(connection)) self.nativeReleases.set(connection, new Set());
          self.nativeReleases.get(connection).add(call.key);
        }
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

  // A fatal kernel result can precede the trusted RPC's unwind. Keep the controller's
  // handle until the last required answer (or loss of its worker) and stop receipt.
  function retire(call) {
    if (call.settled && !call.waiting && ![...call.routes].some(route => route.pending.size))
      admissions.delete(call.id);
  }

  function answered(self, message) {
    const route = self.nativeWrites.get(message.id);
    if (!route) return;
    self.nativeWrites.delete(message.id);
    const required = route.pending.delete(message.id);
    if (route.gesture === message.id) route.gesture = null;
    if (message.clean === false || (required && message.clean !== true)) lose(route);
    retire(route.call);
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
    if (call.stopped) {
      // Cancellation can join a fence already issued for a failed kernel.
      if (cancelled && !call.cancelled) {
        call.cancelled = true;
        report(call);
      }
      return;
    }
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

  function abandon(call) {
    revoke(call, false);
    // Even a prior cancellation cannot replace the disconnect signal on an old engine.
    for (const route of call.routes)
      if (route.gesture && !route.capable) route.self.relay.interrupt(route.connection);
  }

  return {
    admit, allowed, dispatch, answered, received, abandon,
    cancel(id) {
      const call = admissions.get(id);
      if (call) revoke(call, true);
    },
    close() {
      closed = true;
      for (const call of admissions.values()) abandon(call);
    },
    workerEnded(self) {
      for (const keys of self.nativeReleases?.values() ?? [])
        for (const key of keys) uncertain.add(key);
      for (const route of self.nativeWrites.values()) {
        if (route.pending.size) lose(route);
        route.pending.clear();
        route.gesture = null;
        retire(route.call);
      }
      for (const route of self.nativeStops.values()) fail(route);
    },
    async finish(call) {
      call.settled = true;
      // Even a trusted handler could return with an outstanding write.
      if ([...call.routes].some(route => route.pending.size)) abandon(call);
      report(call);
      // The receipt can arrive after JS finished. Keep turn_ended from closing its socket first.
      if (call.waiting) await call.done.promise;
      retire(call);
    },
    uncertain(key) {
      if (uncertain.has(key)) return true;
      const self = worker();
      return Boolean(self && ([...self.nativeWrites.values()].some(r => r.call.key === key && r.pending.size)
        || [...self.nativeReleases?.values() ?? []].some(keys => keys.has(key))
        || [...self.nativeStops.values()].some(r => r.call.key === key)));
    },
  };
}
