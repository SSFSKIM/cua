import Darwin
import Foundation

// The socket server (the spec's Design, "Socket and peer check" and "Process model"): `engine.sock` beside the bundle
// (from Bundle.main.bundlePath) or at CUA_ENGINE_SOCKET for a direct run, in a 0700 directory; `flock` on `engine.lock`
// beside it before the socket is unlinked or bound, the loser exiting at once; every connection the peer policy does not
// admit closed on accept (Config.swift: `peerPolicy`, whose one value is "uid", getpeereid's uid against the engine's);
// an admitted one's peer pid is read too (LOCAL_PEERPID), only so `status` can name who holds the engine (#237).
// One thread per connection, which reads its next request only after answering the last. An engine that finds another
// one already serving at the socket (connect succeeds) exits rather than replacing it.
// Every exit is logged with its reason (Lifecycle.swift).

struct ServerPaths {
  let socket: String
  let directory: String
  let lock: String
  let usage: String

  /// The enablement record's directory beside the socket (#293, EnablementRecord.swift).
  var enablementRecord: String { directory + "/enablement" }

  /// Exit status when no socket can be chosen (EX_USAGE), the lock or a live socket shows another engine (EX_TEMPFAIL),
  /// or the settings name a peer policy this engine does not have (EX_CONFIG).
  static let usageExit: Int32 = 64
  static let lockHeldExit: Int32 = 75
  static let configExit: Int32 = 78

  static func resolve(environment: [String: String] = ProcessInfo.processInfo.environment) -> ServerPaths {
    let socket: String
    if let override = environment["CUA_ENGINE_SOCKET"], !override.isEmpty {
      socket = override
    } else if isBundled {
      socket = (Bundle.main.bundlePath as NSString).deletingLastPathComponent + "/engine.sock"
    } else {
      fail(usageExit, "cua-engine runs outside cua Engine.app: set CUA_ENGINE_SOCKET to the socket path it should bind")
    }
    guard socket.hasPrefix("/") else { fail(usageExit, "CUA_ENGINE_SOCKET must be an absolute path") }
    let directory = (socket as NSString).deletingLastPathComponent
    return ServerPaths(socket: socket, directory: directory, lock: directory + "/engine.lock", usage: directory + "/usage.json")
  }
}

func fail(_ status: Int32, _ message: String) -> Never {
  FileHandle.standardError.write(Data("cua-engine: \(message)\n".utf8))
  Lifecycle.exit(message, status: status)
}

final class Server: @unchecked Sendable {
  let paths: ServerPaths
  let peerPolicy: PeerPolicy
  let engine: Engine
  private var listener: Int32 = -1
  private var lockFD: Int32 = -1
  private let lock = NSLock()
  private var open: [Int: ConnectionState] = [:]
  private var nextConnection = 1
  /// Set, with the listener closed, under `lock` once a shutdown is accepted: nothing is accepted after it.
  private var shuttingDown = false

  init(paths: ServerPaths, settings: EngineSettings) {
    self.paths = paths
    self.peerPolicy = settings.peerPolicy
    // The server is made on the main thread (main.swift), where the cursor's panels and its screen readings live. With the
    // device's cursor off (engine.json), the hub draws nothing and observes nothing.
    let cursor = settings.cursor ? MainActor.assumeIsolated { CursorHub.live(debug: settings.cursorDebug) } : CursorHub()
    if let arm = settings.cursorDebug { FileHandle.standardError.write(Data("cua-engine: cursor: the diagnostic arm \(arm.rawValue) is on (engine.json cursorDebug)\n".utf8)) }
    self.engine = Engine(paths: paths, routes: settings.routes, cursor: cursor, cursorEnabled: settings.cursor, cursorDebug: settings.cursorDebug,
                         enablementRecord: .live(directory: paths.enablementRecord),
                         screenshotLimits: ScreenshotLimitSetting(path: EngineSettings.path()))
  }

  /// Claims the directory and the lock, restores the web enablement dead engines left on (#293: after the lock, so no
  /// other engine of this directory runs, and before the socket, so before any connection), claims the socket, then
  /// accepts on a thread of its own.
  func start() {
    signal(SIGPIPE, SIG_IGN)
    prepareDirectory()
    takeLock()
    engine.webAccessibility.restoreRecorded()
    bindSocket()
    engine.server = self
    Lifecycle.drainInput = engine.inputAdmission.stopAndDrain
    Lifecycle.beforeSignalExit = { [engine] in engine.webAccessibility.releaseAll() }  // SIGTERM's stop releases too (#292)
    Lifecycle.started(socket: paths.socket)
    let thread = Thread { [self] in acceptLoop() }
    thread.name = "cua-engine accept"
    thread.start()
  }

  private func prepareDirectory() {
    let dir = paths.directory
    let parent = (dir as NSString).deletingLastPathComponent
    try? FileManager.default.createDirectory(atPath: parent, withIntermediateDirectories: true)
    if mkdir(dir, 0o700) != 0 && errno != EEXIST { fail(1, "cannot create \(dir): \(String(cString: strerror(errno)))") }
    var info = stat()
    guard lstat(dir, &info) == 0, (info.st_mode & S_IFMT) == S_IFDIR else { fail(1, "\(dir) is not a directory") }
    guard info.st_uid == getuid() else { fail(1, "uid refusal: \(dir) belongs to another user") }
    if info.st_mode & 0o777 != 0o700 && chmod(dir, 0o700) != 0 { fail(1, "cannot make \(dir) private: \(String(cString: strerror(errno)))") }
  }

  private func takeLock() {
    lockFD = Darwin.open(paths.lock, O_RDWR | O_CREAT | O_CLOEXEC, 0o600)
    if lockFD < 0 { fail(1, "cannot open \(paths.lock): \(String(cString: strerror(errno)))") }
    if flock(lockFD, LOCK_EX | LOCK_NB) != 0 {
      if errno == EWOULDBLOCK { fail(ServerPaths.lockHeldExit, "lock loser: another engine holds \(paths.lock); exiting") }
      fail(1, "cannot lock \(paths.lock): \(String(cString: strerror(errno)))")
    }
  }

  private func bindSocket() {
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    let pathBytes = Array(paths.socket.utf8)
    let capacity = MemoryLayout.size(ofValue: address.sun_path)
    guard pathBytes.count < capacity else { fail(1, "the socket path is longer than \(capacity - 1) bytes: \(paths.socket)") }
    withUnsafeMutableBytes(of: &address.sun_path) { raw in
      raw.copyBytes(from: pathBytes)
      raw[pathBytes.count] = 0
    }
    address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
    // Only a stale socket is replaced: anything else at the path is someone's file, and a socket that still accepts a
    // connection is another engine's (one that predates the lock, or holds another lock file).
    var existing = stat()
    if lstat(paths.socket, &existing) == 0 {
      guard (existing.st_mode & S_IFMT) == S_IFSOCK else { fail(1, "\(paths.socket) exists and is not a socket") }
      if isLive(&address) { fail(ServerPaths.lockHeldExit, "live socket found: another engine answers at \(paths.socket); exiting") }
      unlink(paths.socket)
    }
    listener = socket(AF_UNIX, SOCK_STREAM, 0)
    if listener < 0 { fail(1, "socket: \(String(cString: strerror(errno)))") }
    _ = fcntl(listener, F_SETFD, FD_CLOEXEC)
    let bound = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(listener, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
    }
    if bound != 0 { fail(1, "cannot bind \(paths.socket): \(String(cString: strerror(errno)))") }
    chmod(paths.socket, 0o600)
    if listen(listener, 16) != 0 { fail(1, "listen: \(String(cString: strerror(errno)))") }
  }

  private func isLive(_ address: inout sockaddr_un) -> Bool {
    let probe = socket(AF_UNIX, SOCK_STREAM, 0)
    guard probe >= 0 else { return false }
    defer { close(probe) }
    let connected = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(probe, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
    }
    return connected == 0
  }

  private func acceptLoop() {
    while true {
      let fd = accept(listener, nil, nil)
      if fd < 0 {
        if errno == EINTR || errno == ECONNABORTED { continue }
        return
      }
      _ = fcntl(fd, F_SETFD, FD_CLOEXEC)
      var on: Int32 = 1
      setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
      var uid: uid_t = 0
      var gid: gid_t = 0
      guard getpeereid(fd, &uid, &gid) == 0, peerPolicy.admits(peerUid: uid) else {
        Lifecycle.refused("peer refusal (\(peerPolicy.rawValue) policy): a connection from uid \(uid) closed")
        close(fd)
        continue
      }
      guard let connection = register(fd, peerPid: peerPid(fd)) else { continue }
      let thread = Thread { [self] in serve(connection) }
      thread.name = "cua-engine connection \(connection.id)"
      thread.stackSize = 4 << 20
      thread.start()
    }
  }

  /// Registers an accepted connection; nil (the connection closed) once a shutdown was accepted.
  func register(_ fd: Int32, peerPid: pid_t? = nil) -> ConnectionState? {
    lock.lock()
    defer { lock.unlock() }
    if shuttingDown {
      close(fd)
      return nil
    }
    let connection = ConnectionState(id: nextConnection, fd: fd, peerPid: peerPid)
    nextConnection += 1
    open[connection.id] = connection
    return connection
  }

  /// A connection closed: it stops counting at once (`others`, so status and shutdown's busy count), and its state goes,
  /// but for two things that finish first (#237): its after-action watch runs on to its natural end, unless a request on
  /// any connection ends it sooner, and a fade under way plays out before its cursor's panel goes.
  func unregister(_ connection: ConnectionState) {
    retire(connection)
    close(connection.fd)
    connection.endMenuInteraction()  // a held menu activation goes with its connection (MenuSpan.swift)
    connection.endFocusHold()  // and its focus hold (FocusHold.swift)
    engine.connectionClosed(connection)  // its drives end, the intervention tap with the last (Intervention.swift)
    engine.webAccessibility.release(connection: connection.id)  // enablement no connection observes now, after its grace (Enablement.swift)
    engine.cursor.closed(connection: connection.id)  // its cursor's panel goes, after a fade under way (Cursor/CursorHub.swift)
  }

  /// The close's first step, one move under the lock: the connection leaves `open` and its after-action watch, if one
  /// runs, joins the closed connections' (Activation.swift `ClosedConnectionWatches`). So whatever finds the connection
  /// gone (a status, a shutdown's count, another connection's execute) finds its watch where an execute or the shutdown
  /// ends it: never in between (#237's review).
  func retire(_ connection: ConnectionState) {
    lock.lock()
    defer { lock.unlock() }
    engine.closedWatches.adopt(connection.afterAction)
    open[connection.id] = nil
  }

  /// A disposable inventory can be blocked in an OS read well after its caller gave up.
  /// Only a first-frame opt-in can surrender the shutdown veto. It irrevocably
  /// excludes execute, cursor, approval, shutdown and any future privileged method.
  func admit(_ request: Request, on connection: ConnectionState) throws {
    let inventory = request.method == "ping" && request.params["inventoryOnly"] as? Bool == true
    lock.lock()
    defer { lock.unlock() }
    if connection.role == nil { connection.role = inventory ? .inventory : .ordinary }
    if connection.role == .inventory {
      guard inventory || request.method == "discoverApps" else {
        throw EngineError(rpc: .invalidParams, "This connection is for app discovery only")
      }
    } else if inventory {
      throw EngineError(rpc: .invalidParams, "Only the first request can select discovery-only mode")
    }
  }

  /// Accepts a shutdown atomically with accept: with no other potential controller, closes the listener under the
  /// lock, so no connection can arrive between the count and the exit, and answers no holder; else the holders that make
  /// it busy (`holders(than:)`).
  func beginShutdown(_ connection: ConnectionState) -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    let others = holdersLocked(than: connection, vetoesOnly: true)
    guard others.isEmpty else { return others }
    shuttingDown = true
    close(listener)
    return []
  }

  /// `status.connections` includes even read-only sockets; only active-capable peers veto shutdown.
  func others(than connection: ConnectionState) -> Int {
    lock.lock()
    defer { lock.unlock() }
    return open.keys.filter { $0 != connection.id }.count
  }

  /// The open connections other than `connection`, in accept order, each as `status.holders` names it (#237): {pid, the
  /// peer's at accept, or null; label, the session's cursor label, or null}.
  func holders(than connection: ConnectionState) -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    return holdersLocked(than: connection)
  }

  private func holdersLocked(than connection: ConnectionState, vetoesOnly: Bool = false) -> [[String: Any]] {
    open.values.filter { $0.id != connection.id && (!vetoesOnly || $0.role != .inventory) }
      .sorted { $0.id < $1.id }.map(holderRow)
  }

  private func serve(_ connection: ConnectionState) {
    defer { unregister(connection) }
    while true {
      switch readFrame(connection.fd) {
      case .closed:
        return
      case .tooLarge(let length):
        let error = EngineError(rpc: .invalidRequest, "frame is too large: \(length) bytes (the maximum is \(maxFrameSize))")
        writeFrame(connection.fd, responseBody(id: NSNull(), outcome: .failure(error)))
        return
      case .frame(let body):
        let receivedAt = unixMilliseconds()
        switch parseRequest(body) {
        case .failure(let failure):
          writeFrame(connection.fd, responseBody(id: failure.id, outcome: .failure(failure.error)))
        case .success(let request):
          let outcome = engine.handle(request, on: connection, receivedAt: receivedAt)
          let written = writeResponse(id: request.id, outcome: outcome.result) { writeFrame(connection.fd, $0) }
          // An accepted shutdown has closed the listener: the engine exits whether or not the answer reached the client.
          if outcome.exitAfter { stopAndExit() }
          guard written else {
            // The client closed (end_task's relay closes fully): a task's end it sent first is still honoured (#292).
            endTasksAfterFailedWrite(connection.fd) { _ = engine.handle($0, on: connection, receivedAt: unixMilliseconds()) }
            return
          }
        }
      }
    }
  }

  /// After an accepted shutdown (the listener already closed): the socket removed, then exit, which releases the lock.
  func stopAndExit() -> Never {
    engine.inputAdmission.stopAndDrain()
    lock.lock()
    let connections = open.values.filter { $0.role != .inventory }
    lock.unlock()
    for connection in connections {  // held activations end before the exit
      connection.menuSpan.end()
      connection.endFocusHold()
      engine.cursor.closed(connection: connection.id)
    }
    engine.closedWatches.cancelAll()  // a closed connection's after-action watch ends with the engine (#237)
    engine.cursor.drain()
    ScreenUpdateReleases.shared.drain()  // a route-3 release still pending runs before the exit
    engine.webAccessibility.releaseAll()  // the engine's enablement goes with it
    unlink(paths.socket)
    Lifecycle.exit("shutdown requested", status: 0)
  }
}

/// After a response could not be written (the client is gone: the relay ends and then destroys its socket, so an
/// answer still being written meets EPIPE), the frames the client sent before it closed are still in the socket's
/// buffer: they are read, for at most a second each, and an `endTask` among them handled, so the task's end (an
/// immediate release of the web enablement, #292) is not lost to an earlier answer's failed write. Nothing else is
/// handled or answered.
func endTasksAfterFailedWrite(_ fd: Int32, handle: (Request) -> Void) {
  var timeout = timeval(tv_sec: 1, tv_usec: 0)
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
  while case .frame(let body) = readFrame(fd) {
    if case .success(let request) = parseRequest(body), request.method == "endTask" { handle(request) }
  }
}

/// The pid of the process at the other end of the Unix socket `fd` (LOCAL_PEERPID, the pid that connected); nil when it
/// cannot be read.
func peerPid(_ fd: Int32) -> pid_t? {
  var pid: pid_t = 0
  var length = socklen_t(MemoryLayout<pid_t>.size)
  guard getsockopt(fd, SOL_LOCAL, LOCAL_PEERPID, &pid, &length) == 0, pid > 0 else { return nil }
  return pid
}

/// The longest holder label `status` carries: a session's name, never a document.
let holderLabelLimit = 64

/// How `status` names a connection to the others: its peer's pid and its session's label, each null when unknown.
func holderRow(_ connection: ConnectionState) -> [String: Any] {
  ["pid": connection.peerPid.map { Int($0) as Any } ?? NSNull(), "label": connection.holderLabel.map { String($0.prefix(holderLabelLimit)) as Any } ?? NSNull()]
}

func unixMilliseconds() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }

/// Monotonic milliseconds, for durations.
func monotonicMilliseconds() -> Double { Double(clock_gettime_nsec_np(CLOCK_UPTIME_RAW)) / 1_000_000 }
