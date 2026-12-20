import Darwin
import Foundation

// One serial owner of the socket, including while a call is running. The sole frame
// permitted to overtake a request is the bounded stop for exactly that request.
// A peek never claims a receipt: serve() must still read it after execute unwinds.
let nativeStopFrameLimit = 1024

private func requestNumber(_ raw: Any?) -> Int? {
  guard let value = numberArg(raw), abs(value) <= 9_007_199_254_740_991 else { return nil }
  return Int(exactly: value)
}

let nativeStopRequested = EngineError(name: "nativeStopRequested", "Native work stopped. Earlier input may have taken effect.")

/// Release can run on another thread (the idle timer or a handoff). Keep failure
/// evidence with the obligation, not just the thread that happened to release it.
final class NativeCleanup: @unchecked Sendable {
  private let lock = NSLock()
  private var failed = false
  private let task: NativeCleanup?
  let screenReleases = DispatchGroup()

  init(task: NativeCleanup? = nil) { self.task = task }

  // A later invocation neither inherits an earlier call's failure nor erases it
  // from the pipe. The timer/handoff can outlive the invocation's NativeStop.
  func uncertain() {
    lock.withLock { failed = true }
    task?.uncertain()
  }

  func screenHoldBegan() {
    task?.screenReleases.enter()
    screenReleases.enter()
  }

  func screenHoldEnded() {
    screenReleases.leave()
    task?.screenReleases.leave()
  }

  var confirmed: Bool { lock.withLock { !failed } }
}

/// The serial connection remembers just the last app call, through its stop or
/// successor. The capture thread joins before execute returns; it and synchronous
/// main-queue work can also sample the marker but never consume or answer it.
final class NativeStop: @unchecked Sendable {
  @TaskLocal static var current: NativeStop?
  let cleanup: NativeCleanup
  let call: String
  let fd: Int32
  var after: Int
  var apps: Set<String> = []
  // Keep only distinct incarnations touched during this invocation, not one
  // closure or connection reference for every execute in a long-running cell.
  private var affected = Set<AppProcess>()
  private var ownership: AppOwnership?

  func track(_ processes: some Sequence<AppProcess>, in registry: AppOwnership) {
    ownership = registry
    affected.formUnion(processes)
  }
  var ownsWatch = false
  private let lock = NSLock()
  private var revoked = false

  init(call: String, after: Int, fd: Int32, task: NativeCleanup? = nil) {
    cleanup = NativeCleanup(task: task)
    self.call = call
    self.after = after
    self.fd = fd
  }

  static func check() throws {
    if current?.requested == true { throw nativeStopRequested }
  }

  func matches(_ control: Request) -> Bool {
    control.method == "stopNative" && requestNumber(control.id) == -after &&
      control.params["nativeCall"] as? String == call && requestNumber(control.params["after"]) == after
  }

  var requested: Bool {
    lock.withLock {
      if !revoked { revoked = peek() }
      return revoked
    }
  }

  private func peek() -> Bool {
    var item = pollfd(fd: fd, events: Int16(POLLIN), revents: 0)
    let ready = poll(&item, 1, 0)
    if ready == 0 { return false }
    if ready < 0 || item.revents & Int16(POLLHUP | POLLERR | POLLNVAL) != 0 { return true }
    // One frame by contract. Look through a buffered duplicate as well, without
    // ever allocating the size of an untrusted length header.
    var bytes = Data(count: 2 * (4 + nativeStopFrameLimit))
    let n = bytes.withUnsafeMutableBytes { recv(fd, $0.baseAddress, $0.count, MSG_PEEK | MSG_DONTWAIT) }
    if n <= 0 { return n == 0 || errno != EAGAIN }
    var offset = 0
    while offset + 4 <= n {
      let size = bytes.withUnsafeBytes { Int(UInt32(littleEndian: $0.loadUnaligned(fromByteOffset: offset, as: UInt32.self))) }
      offset += 4
      guard size <= nativeStopFrameLimit, offset + size <= n,
            case .success(let control) = parseRequest(bytes.subdata(in: offset..<(offset + size))),
            control.method == "stopNative" else { return false }
      if matches(control) { return true }
      offset += size
    }
    return false
  }

  func stop(on connection: ConnectionState) {
    lock.withLock { revoked = true }
    if ownsWatch { connection.afterAction.cancel() }
    if connection.menuSpan.belongs(to: cleanup) { connection.endMenuInteraction() }
    connection.focusHold.stopFocus(cleanup, processes: connection.focusHeld)
    if cleanup.screenReleases.wait(timeout: .now() + .seconds(1)) == .timedOut { cleanup.uncertain() }
    for key in apps { connection.lineages[key] = nil }
    ownership?.requireHandoff(affected, on: connection)
  }

  // Always account after the method's defers. Never replace the primary error, and
  // never let a later successful operation erase missing cleanup evidence.
  func account(_ fields: [String: Any]) -> [String: Any] {
    var fields = fields
    var meta = fields["meta"] as? [String: Any] ?? [:]
    if meta["heldCleanupUnconfirmed"] as? Bool == true || meta["nativeCleanupUnconfirmed"] as? Bool == true {
      cleanup.uncertain()
    }
    if !cleanup.confirmed {
      meta["nativeCleanupUnconfirmed"] = true
      fields["meta"] = meta
    }
    return fields
  }
}

extension ConnectionState {
  func nativeExecute(_ request: Request, _ execute: () throws -> Any) throws -> Any {
    if request.params["method"] as? String == "list_apps" { return try execute() }
    guard let tag = request.params["nativeCall"] else {
      nativeStop = nil
      return try execute()
    }
    guard let call = tag as? String, UUID(uuidString: call)?.uuidString.lowercased() == call,
          let id = requestNumber(request.id), id > lastNativeRequest else {
      throw EngineError(rpc: .invalidParams, "Invalid native call or request number.")
    }
    lastNativeRequest = id
    let stop: NativeStop
    if let active = nativeStop, active.call == call {
      stop = active
      stop.after = id
    } else {
      stop = NativeStop(call: call, after: id, fd: fd, task: taskCleanup)
      nativeStop = stop
    }
    return try NativeStop.$current.withValue(stop) {
      do {
        let answer = try execute()
        if let pending = answer as? PendingResponse {
          try NativeStop.check()
          return PendingResponse(result: stop.account(pending.result), onEncoded: {
            if !stop.requested { pending.onEncoded() }
          }, onWritten: {
            if !stop.requested { pending.onWritten?() }
          })
        }
        guard let fields = answer as? [String: Any] else { return answer }
        return stop.account(fields)
      } catch var error as EngineError {
        error.extra = stop.account(error.extra)
        throw error
      }
    }
  }

  func stopNative(_ control: Request) throws -> [String: Any] {
    guard let stop = nativeStop, stop.matches(control) else {
      throw EngineError(rpc: .invalidParams, "No matching native call.")
    }
    nativeStop = nil
    NativeStop.$current.withValue(stop) { stop.stop(on: self) }
    return ["after": stop.after, "stopped": true, "cleanupConfirmed": stop.cleanup.confirmed]
  }

  /// Unlike stop, ending a task must preserve the person's entire window of
  /// protection. A handoff or the guard's own completion can end it early.
  func endTask(web: WebAccessibility) -> [String: Any] {
    guard lastNativeRequest > 0 else {
      return ["released": web.release(connection: id, immediately: true)]
    }
    let deadline = DispatchTime.now() + .milliseconds(Int(menuPressRepairWindowMs) + 500)
    endMenuInteraction()
    endFocusHold()
    let count = web.release(connection: id, immediately: true, cleanup: taskCleanup)
    let finished = DispatchSemaphore(value: 0)
    if afterAction.whenLiveEnds({ finished.signal() }), finished.wait(timeout: deadline) == .timedOut {
      taskCleanup.uncertain()
    }
    if taskCleanup.screenReleases.wait(timeout: deadline) == .timedOut { taskCleanup.uncertain() }
    return ["released": count, "cleanupConfirmed": taskCleanup.confirmed]
  }
}
