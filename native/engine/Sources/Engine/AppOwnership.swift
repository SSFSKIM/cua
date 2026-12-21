import AppKit
import Foundation

struct AppProcess: Hashable, Sendable {
  let pid: pid_t
  let start: Int64

  // Pass as text to keep the complete start time across JSON implementations.
  var resolutionID: String { "\(pid):\(start)" }

  static func read(_ pid: pid_t) -> AppProcess? {
    processStartMicros(pid: pid).map { AppProcess(pid: pid, start: $0) }
  }
}

private let peerBusy = EngineError(name: "inputBusy", "Another controller is using this app.")
private let peerChanged = EngineError(name: "appChangedByPeer", "The app or its serving process changed. A fresh observation is required.")

// A path is a launch interlock, never a running process's identity. In particular a
// symlink, a case variant and LaunchServices' spelling must converge before open.
func launchKey(_ path: String) -> String {
  var info = stat()
  if stat(path, &info) == 0 { return "\(info.st_dev):\(info.st_ino)" }
  return URL(fileURLWithPath: path).resolvingSymlinksInPath().path
}

/// Held on a lineage, not on a connection name or a pid. The engine proves delivery
/// of a whole frame; the service proves which of those frames it actually rendered.
struct ObservationProof {
  let revision: Int
  let sequence: UInt64
  let processes: [pid_t: AppProcess]
}

/// Only the tables and sequence numbers live under this lock. Resolution, kernel
/// reads, retiring an old lease/watch and **all** native work run outside it.
final class AppOwnership: @unchecked Sendable {
  private struct Change {
    let process: AppProcess
    let sequence: UInt64
    let owner: Int?
  }

  private let lock = NSLock()
  private var sequence: UInt64 = 0
  private var changes: [pid_t: Change] = [:]
  private var active: [pid_t: (id: UInt64, path: String?, passive: Bool)] = [:]
  private var opening: [String: UInt64] = [:]
  private var uncertain: Set<String> = []

  // Non-owning references: a cancelled watch can still be inside a repair, and
  // the timer or close can already be in a release. Drain the same generation,
  // not whatever its connection holds by the time cancellation reaches it.
  enum IdleKind { case activation, repair }
  private struct Idle {
    weak var object: AnyObject?
    let process: AppProcess
    let target: AppProcess
    let owner: Int
    let kind: IdleKind
    let drain: () -> Void
  }
  private var idle: [Idle] = []

  func park(_ object: AnyObject, process: AppProcess, request: AppRequest, kind: IdleKind, drain: @escaping () -> Void) {
    let refused = lock.withLock {
      idle.removeAll { $0.object == nil || ($0.object === object && $0.process == process) }
      if let current = active[process.pid], current.id != request.id, !(kind == .repair && current.passive) { return true }
      if let change = changes[process.pid], change.sequence > request.id { return true }
      idle.append(Idle(object: object, process: process, target: request.target?.process ?? process,
                       owner: request.owner, kind: kind, drain: drain))
      return false
    }
    if refused { drain() }
  }

  // Remember a foreign lease even if a timer or close wins its release during
  // the read and its weak entry is gone by the time we discover the helper.
  func parkedActivations(except owner: Int) -> [AppProcess: AppProcess] {
    lock.withLock {
      var leases: [AppProcess: AppProcess] = [:]
      for hold in idle where hold.kind == .activation && hold.owner != owner && hold.object != nil {
        leases[hold.process] = hold.target
      }
      return leases
    }
  }

  // Passive peer reads do not replace the writer's foreground guard. A menu
  // can still open, or a paste can still post later lines. Before a write
  // (including an idle deactivation), close admission and join existing samples.
  func drain(_ process: AppProcess, request: AppRequest, mutating: Bool = false) -> Bool {
    var repairs: [() -> Void] = []
    var releases: [() -> Void] = []
    lock.withLock {
      guard active[process.pid]?.id == request.id else { return }
      let foreign: (Idle) -> Bool = { $0.process.pid == process.pid && ($0.owner != request.owner || $0.process != process) }
      if mutating || idle.contains(where: { foreign($0) && $0.kind == .activation && $0.object != nil }) {
        active[process.pid]?.passive = false
      }
      let passive = active[process.pid]?.passive == true
      idle.removeAll {
        if $0.object == nil { return true }
        guard foreign($0) else { return false }
        if $0.kind == .repair && passive && $0.process == process { return false }
        if $0.kind == .activation { releases.append($0.drain) } else { repairs.append($0.drain) }
        return true
      }
    }
    for repair in repairs { repair() }
    for release in releases { release() }
    return !releases.isEmpty
  }

  /// Called on this connection's serial queue. Never overwrite a different
  /// controller's later change or invalidate that controller's observations.
  func requireHandoff(_ processes: Set<AppProcess>, on connection: ConnectionState) {
    let floor = begin()
    for process in processes { connection.handoffFloors[process] = floor }
  }

  func begin() -> UInt64 {
    lock.withLock { sequence += 1; return sequence }
  }

  func reserveOpen(_ path: String, id: UInt64) throws {
    try lock.withLock {
      guard opening[path] == nil, !active.values.contains(where: { $0.path == path }) else { throw peerBusy }
      opening[path] = id
    }
  }

  // An open may complete after its request timed out. Keep the path excluded through
  // both the completion handler and the request's cleanup, whichever finishes last.
  func releaseOpen(_ path: String, id: UInt64, unconfirmed: Bool) {
    lock.withLock {
      guard opening[path] == id else { return }
      if unconfirmed { uncertain.insert(path) }
      opening[path] = nil
    }
  }

  func claim(_ process: AppProcess, path: String?, request: AppRequest) throws -> Bool {
    try lock.withLock {
      let pid = process.pid
      guard active[pid] == nil, path.flatMap({ opening[$0] }).map({ $0 == request.id }) ?? true else { throw peerBusy }
      if let path, uncertain.remove(path) != nil {
        sequence += 1
        changes[pid] = Change(process: process, sequence: sequence, owner: nil)
      }
      let change = changes[pid]
      var floor = request.connection.handoffFloors[process] ?? 0
      if let change, change.process == process, change.owner != request.owner {
        floor = max(floor, change.sequence)
      }
      if floor > 0 {
        if request.observing {
          // A helper discovered after the walk might have changed while it was read.
          guard request.processes.isEmpty || floor <= request.id else { throw peerChanged }
        } else {
          guard let proof = request.proof, proof.sequence >= floor, proof.processes[pid] == process else { throw peerChanged }
        }
      }
      if !request.observing, let previous = request.proof?.processes[pid], previous != process { throw peerChanged }
      active[pid] = (request.id, path, request.observing)
      return floor > 0
    }
  }

  func finish(_ request: AppRequest) -> UInt64 {
    lock.withLock {
      sequence += 1
      for (pid, process) in request.processes where active[pid]?.id == request.id {
        active[pid] = nil
        guard request.changed.contains(pid) else { continue }
        // An observing write over a foreign change must not let that observer bypass
        // receipt of its own answer (including a failed screenshot or failed render).
        if !request.observing { request.connection.handoffFloors[process] = nil }
        let sticky = request.observing && request.handoff
        changes[pid] = Change(process: process, sequence: sequence, owner: sticky ? nil : request.owner)
      }
      return sequence
    }
  }
}

/// A launch's callback retains the claim even after the synchronous wait expires.
final class LaunchClaim: @unchecked Sendable {
  private let registry: AppOwnership
  fileprivate let path: String
  private let id: UInt64
  var posted = false
  var bound = false

  init(_ path: String, id: UInt64, registry: AppOwnership) throws {
    self.path = path
    self.id = id
    self.registry = registry
    try registry.reserveOpen(path, id: id)
  }

  deinit { registry.releaseOpen(path, id: id, unconfirmed: posted && !bound) }
}

/// One synchronous execute, scoped through its last defer. The task-local binding
/// reaches nested AX operations (including scroll bars and secondary page buttons)
/// without leaking a lease to a timer, another thread or the next socket request.
final class AppRequest: @unchecked Sendable {
  @TaskLocal static var current: AppRequest?
  let id: UInt64
  let owner: Int
  let observing: Bool
  let paired: Bool
  private let registry: AppOwnership
  private let web: WebAccessibility
  private let read: (pid_t) -> AppProcess?
  fileprivate let connection: ConnectionState
  private let processPath: (pid_t) -> String?
  private let reads: KeyTargetReads
  private(set) var veto: EngineError?
  private let revision: Int?
  private let lineageID: String?
  private let resolvedProcess: String?
  private(set) var target: ResolvedApp?
  private(set) var processes: [pid_t: AppProcess] = [:]
  private(set) var proof: ObservationProof?
  private(set) var handoff = false
  private var leasesBeforeRead: [AppProcess: AppProcess] = [:]
  private var lateRelease = false
  private var observedProcesses: [pid_t: AppProcess]?
  var requiresSettle: Bool { handoff || target.map { connection.peerSettle.contains($0.key) } == true }
  private(set) var changed = Set<pid_t>()
  private var effects = Set<String>()
  private var submitted = Set<pid_t>()
  // One interval can contain several leaves. A veto of the second does not
  // undo the first, even if both targeted an already-recorded pid.
  private(set) var submissions = 0
  // Set by the last keyboard routing decision. Snapshotting a field or materializing
  // a clipboard item can block between that decision and the first post.
  var checkWebFocusBeforeFirstKey: (() throws -> Void)?
  private var launch: LaunchClaim?

  init(engine: Engine, connection: ConnectionState, params: [String: Any], paired: Bool) {
    self.paired = paired
    registry = engine.ownership
    web = engine.webAccessibility
    read = engine.readProcess
    reads = engine.keyTargetReads
    processPath = engine.processPath
    id = registry.begin()
    owner = connection.id
    self.connection = connection
    observing = params["method"] as? String == "get_app_state"
    lineageID = params["lineage"] as? String
    resolvedProcess = params["resolvedProcess"] as? String
    revision = numberArg(params["observedRevision"]).flatMap { Int(exactly: $0) }
  }

  func admit(_ app: ResolvedApp) throws {
    target = app
    if !observing, lineageID?.isEmpty == true { throw EngineError.invalidArguments("lineage must not be empty") }
    if !observing, let resolvedProcess, app.process?.resolutionID != resolvedProcess { throw peerChanged }
    let path = launchKey(app.appPath)
    guard let pid = app.pid else {
      if observing { launch = try LaunchClaim(path, id: id, registry: registry) }
      return
    }
    guard let identity = app.process, identity == read(pid), app.running?.isTerminated != true else { throw peerChanged }
    if let running = app.running {
      guard NSRunningApplication(processIdentifier: pid) == running,
            running.bundleURL.map({ launchKey($0.path) }) == path else { throw peerChanged }
    }
    let lineage = connection.lineages[app.key]
    if !observing {
      if let prior = lineage?.observedStart, prior != identity.start { throw peerChanged }
      if let lineageID, lineage?.id != lineageID || lineage?.observedStart != identity.start { throw peerChanged }
      if let revision, let lineage, lineageID == lineage.id, revision == lineage.revision, lineage.proof?.revision == revision {
        proof = lineage.proof
      }
    }
    try claim(identity, path: path)
    if observing {
      leasesBeforeRead = registry.parkedActivations(except: owner)
      // A delivered read can name an earlier panel, not prove it is still
      // present. Drain only a live matching lease, before settle can cache
      // any tree. Only helpers actually read again enter the new receipt.
      if let previous = lineage?.proof, previous.processes[pid] == identity {
        for (helper, app) in leasesBeforeRead where app == identity && previous.processes[helper.pid] == helper && read(helper.pid) == helper {
          try claim(helper, path: processPath(helper.pid).map(launchKey))
        }
      }
    }
    if let launch, launch.posted {
      guard launch.path == path else { throw peerChanged }
      launch.bound = true
      changed.insert(pid)
    }
  }

  func willOpen() throws -> LaunchClaim {
    guard let launch, let target, launchKey(target.appPath) == launch.path else { throw peerChanged }
    launch.posted = true
    effects.insert("launch")
    return launch
  }

  func include(_ pid: pid_t) throws {
    guard pid > 0, let process = read(pid) else { throw peerChanged }
    if let held = processes[pid] {
      guard held == process else { throw peerChanged }
      return
    }
    let path = processPath(pid).map(launchKey)
    try claim(process, path: path, duringRead: observing)
  }

  @discardableResult
  func include(_ element: AXUIElement, expected: pid_t? = nil) throws -> (owner: pid_t, actual: pid_t?) {
    let owner = reads.publicPid(element)
    guard owner > 0, expected == nil || expected == owner else { throw peerChanged }
    if processes[owner] == nil { try reads.refuseForbidden(owner) }
    try include(owner)
    let actual = reads.actualPid?(element)
    if reads.actualPid != nil {
      guard let actual, actual > 0 else { throw peerChanged }
      if actual != owner {
        if processes[actual] == nil { try reads.refuseForbidden(actual) }
        try include(actual)
      }
    }
    try validate()
    return (owner, actual)
  }

  func allowsPost(to pid: pid_t) -> Bool {
    // Paired gestures already check the original destination and account for
    // unknown release themselves. A previous hold on another app owns its
    // own lifetime check. Do not suppress cleanup just because a request failed.
    guard !paired, let process = processes[pid] else { return true }
    guard read(pid) == process else { veto = peerChanged; return false }
    // The interval recorder may group down, drag and up in one posting.
    // Losing the destination midway must not erase the first event.
    submitted.insert(pid)
    submissions += 1
    return true
  }

  // AX's leaf closures return AXError, not throws. Latch a refusal there so
  // even code tolerating an AX error cannot turn it into success or retry.
  func allowsMutation(of element: AXUIElement, restoringEnablement: Bool = false) -> Bool {
    do {
      try validate()
      let (owner, actual) = try include(element)
      // A passive read can become a write even on an already known helper.
      // Join repairs only for the destinations of this mutation.
      if observing {
        willMutate(owner)
        if let actual, actual != owner { willMutate(actual) }
        try validate()
      }
      // Including a helper may drain a repair or wait for a web reset.
      // Fence after that wait, before counting even a possible submission.
      // Only undoing our own enablement is owed despite a stop.
      if !restoringEnablement { try NativeStop.check() }
      submitted.formUnion(processes.keys)
      submissions += 1
      return true
    } catch {
      veto = error as? EngineError ?? peerChanged
      return false
    }
  }

  private func claim(_ process: AppProcess, path: String?, duringRead: Bool = false) throws {
    let foreign = try registry.claim(process, path: path, request: self)
    processes[process.pid] = process
    handoff = handoff || foreign
    let released = registry.drain(process, request: self, mutating: launch?.posted == true)
    if observing && (released || leasesBeforeRead[process] != nil) {
      // The release may have run on a close/timer thread, without this
      // request's effect recorder. Do not let an older receipt survive it.
      registry.requireHandoff([target?.process ?? process, process], on: connection)
      handoff = true
      if duringRead { lateRelease = true }
    }
    web.beginUse(process, connection: owner)
    try validate()
  }

  func willMutate(_ pid: pid_t) {
    guard observing, let process = processes[pid] else { return }
    _ = registry.drain(process, request: self, mutating: true)
  }

  func park(_ object: AnyObject, pid: pid_t, kind: AppOwnership.IdleKind = .activation, drain: @escaping () -> Void) {
    guard let process = processes[pid] ?? read(pid) else { drain(); return }
    registry.park(object, process: process, request: self, kind: kind, drain: drain)
  }

  func lifetime(_ pids: Set<pid_t>) -> () -> Bool {
    let identities = pids.compactMap { processes[$0] ?? read($0) }
    return { [read] in identities.count == pids.count && identities.allSatisfy { read($0.pid) == $0 } }
  }

  func validate() throws {
    if let veto { throw veto }
    guard processes.values.allSatisfy({ read($0.pid) == $0 }) else { throw peerChanged }
  }

  func note(_ effect: String, pid: pid_t? = nil) {
    guard veto == nil else { return }
    effects.insert(effect)
    if let pid {
      if processes[pid] != nil {
        changed.insert(pid)
        if let app = target?.pid { changed.insert(app) }
      }
    } else {
      changed.formUnion(processes.keys)
    }
  }

  func finish() -> UInt64 {
    if !submitted.isEmpty {
      changed.formUnion(submitted)
      if let app = target?.pid { changed.insert(app) }
      if effects.isEmpty { effects.insert("input") }
    }
    NativeStop.current?.track(processes.values, in: registry)
    for process in processes.values { web.endUse(process) }
    let sequence = registry.finish(self)
    launch = nil
    return sequence
  }

  func failure(_ error: EngineError, input: Bool, receivedAt: Int64) -> EngineError {
    var error = error
    // A stop veto fences success, not an independent failure already in flight.
    if var veto, veto.errorName != nativeStopRequested.errorName { veto.extra = error.extra; error = veto }
    guard error.errorName == "inputBusy" || error.errorName == "appChangedByPeer" else { return error }
    let context = ExecutionContext(connection: connection, receivedAt: receivedAt, hidIdleMs: hidIdleMilliseconds(),
                                   deadline: receivedAt, lineage: lineageID)
    var meta = error.extra["meta"] as? [String: Any] ?? InputMeta(context).wire
    if effects.isEmpty {
      if input {
        meta["beforeInput"] = true
        meta["startedAt"] = NSNull()
        meta["endedAt"] = NSNull()
      }
    } else {
      meta["beforeInput"] = nil
      meta["ownershipEffects"] = effects.sorted()
    }
    var answer = error
    if input || !effects.isEmpty { answer.extra["meta"] = meta }
    if !effects.isEmpty {
      return EngineError(name: error.errorName, "Ownership changed after possible effects. The action was stopped.", extra: answer.extra)
    }
    return answer
  }
}

extension AppRequest {
  func observed(app: ResolvedApp, lineage: Lineage, settled: Bool, helpers: Set<pid_t>? = nil) throws {
    if handoff {
      // Drain all helpers in one pass before refusing. Even an earlier settle
      // of the primary cannot vouch for a read spanning a helper's release.
      guard settled && !lateRelease else { connection.peerSettle.insert(app.key); throw peerChanged }
      lineage.screenshot = nil
    }
    if let helpers { observedProcesses = processes.filter { $0.key == app.pid || helpers.contains($0.key) } }
    connection.peerSettle.remove(app.key)
  }

  func answer(_ result: Any, sequence: UInt64) -> Any {
    guard observing, let response = result as? PendingResponse, let app = target,
          let lineage = connection.lineages[app.key], lineage.id == response.result["lineage"] as? String,
          let revision = response.result["revision"] as? Int, lineage.revision == revision else { return result }
    var wire = response.result
    if handoff { wire["handoff"] = true }
    let receipt = ObservationProof(revision: revision, sequence: sequence, processes: observedProcesses ?? processes)
    return PendingResponse(result: wire, onEncoded: response.onEncoded, onWritten: { [weak lineage] in
      guard let lineage, lineage.revision == revision else { return }
      lineage.proof = receipt
    })
  }
}
