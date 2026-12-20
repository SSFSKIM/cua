import AppKit
import Darwin
import XCTest
@testable import Engine

final class NativeStopTests: XCTestCase {
  private let call = "31c55738-c495-46d8-a7ec-45ad24b2117d"
  private let next = "23e80c70-4686-4c00-a122-607adcde512a"
  private var pair = [Int32](repeating: -1, count: 2)
  private var connection: ConnectionState!
  private var engine: Engine!

  override func setUpWithError() throws {
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
    // A regression that consumes the peeked marker must fail, not hang readFrame.
    var timeout = timeval(tv_sec: 1, tv_usec: 0)
    XCTAssertEqual(setsockopt(pair[0], SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size)), 0)
    connection = ConnectionState(id: 1, fd: pair[0])
    engine = Engine(paths: ServerPaths(socket: "/tmp/native-stop.sock", directory: "/tmp", lock: "/tmp/native-stop.lock",
                                       usage: "/tmp/native-stop-usage.json"),
                    intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false })
  }

  override func tearDown() {
    for fd in pair where fd >= 0 { close(fd) }
  }

  private func execute(_ id: Int, call: String? = nil) -> Request {
    Request(id: id, method: "execute", params: ["nativeCall": call ?? self.call, "method": "resolve_app"])
  }

  private func marker(_ after: Int, call: String? = nil) -> Data {
    encodeJSON(["jsonrpc": "2.0", "method": "stopNative", "id": -after,
                "params": ["nativeCall": call ?? self.call, "after": after]])!
  }

  private func handle(_ request: Request) -> Result<Any, EngineError> {
    engine.handle(request, on: connection, receivedAt: unixMilliseconds()).result
  }

  private func receipt(_ request: Request) throws -> NSDictionary {
    try XCTUnwrap(handle(request).get() as? NSDictionary)
  }

  func testMarkerOvertakesExecutionButRemainsForTheSerialReader() throws {
    let ping = try receipt(Request(id: 1, method: "ping", params: ["clientApiVersion": serverApiVersion]))
    XCTAssertEqual(ping["nativeStop"] as? Int, 1)
    XCTAssertTrue(writeFrame(pair[1], marker(2)))
    XCTAssertThrowsError(try handle(execute(2)).get()) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "nativeStopRequested")
    }
    guard case .frame(let frame) = readFrame(pair[0]) else { return XCTFail("control frame consumed") }
    let control = try parseRequest(frame).get()
    XCTAssertEqual(try receipt(control), ["after": 2, "stopped": true, "cleanupConfirmed": true])
    XCTAssertThrowsError(try handle(control).get(), "a duplicate must not release anything else")
  }

  func testWrongInvocationAndLateControlsCannotWithdrawSuccessor() throws {
    XCTAssertTrue(writeFrame(pair[1], marker(5, call: next)))
    XCTAssertThrowsError(try handle(execute(5)).get()) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "invalidArguments", "normal dispatch, no app supplied")
    }
    guard case .frame(let frame) = readFrame(pair[0]) else { return XCTFail("control frame consumed") }
    XCTAssertThrowsError(try handle(parseRequest(frame).get()).get())
    _ = handle(execute(6, call: next))
    XCTAssertThrowsError(try handle(parseRequest(marker(5)).get()).get())
    XCTAssertEqual(try receipt(parseRequest(marker(6, call: next)).get())["stopped"] as? Bool, true)
  }

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: connection, receivedAt: 0, hidIdleMs: 0, deadline: 1000, lineage: nil))
  }

  private func interrupt(_ work: () throws -> Void) {
    XCTAssertThrowsError(try connection.nativeExecute(execute(1)) {
      try work()
      return [:] as [String: Any]
    }) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "nativeStopRequested")
    }
  }

  private func sendStop() { XCTAssertTrue(writeFrame(pair[1], marker(1))) }

  func testHeldReleaseAndRestoreAtNextTickWithoutWaitingForTheDeadline() throws {
    let admission = InputAdmission()
    let events = HeldEvents(flags: "flags", down: "down", up: "up", restore: { "restore" })
    var posted = [String](), time = 0.0, stopped = 0.0
    interrupt {
      try admission.withRequest(exclusive: true) {
        try events.deliver(duration: 1000, admission: admission, now: { time }, remaining: { 5000 },
                           sleep: { time += $0 }, destination: { .original }, check: {}, downCommitted: {
          stopped = time
          self.sendStop()
        }, post: { posted.append($0) })
      }
    }
    XCTAssertEqual(posted, ["flags", "down", "up", "restore"])
    XCTAssertLessThanOrEqual(time - stopped, 25)
  }

  func testAStopAfterFlagsRestoresInsteadOfStartingADown() throws {
    var meta = meta(), posted = [KeyEvent.Kind]()
    interrupt {
      try keyPresses([KeyPress(keyCode: 5, modifiers: [.command])], checkIntervention: {}, post: { event in
        posted.append(event.kind)
        if posted.count == 1 { self.sendStop() }
        return true
      }, meta: &meta)
    }
    XCTAssertEqual(posted, [.flags, .restore])
  }

  func testOrdinaryPressReleasesAndSkipsRemainingKeysEvenWithMonitoringOff() throws {
    var meta = meta(), posted = [KeyEvent.Kind]()
    let press = KeyPress(keyCode: 5, modifiers: [.command])
    interrupt {
      try keyPresses([press, press], checkIntervention: InterventionGuard.off(app: "fixture").checkInFlight, post: { event in
        posted.append(event.kind)
        if posted.count == 2 { self.sendStop() }
        return true
      }, meta: &meta)
    }
    XCTAssertEqual(posted, [.flags, .down, .up, .restore])
  }

  func testAConcealedMultipartUnitFinishesButDoesNotStartAnother() throws {
    let units = typedUnits("\u{1d11e}z", press: { _ in nil }, pressPerUnit: true)
    var meta = meta(), posted = [KeyEvent.Kind]()
    interrupt {
      try keyText(units, concealed: true, checkSource: { _, _ in }, checkIntervention: {}, post: { event in
        posted.append(event.kind)
        if posted.count == 2 { self.sendStop() }
        return true
      }, pause: {}, meta: &meta)
    }
    XCTAssertEqual(posted, [.flags, .down, .up, .restore, .flags, .down, .up, .restore])
    XCTAssertNil(meta.wire["entered"])
    XCTAssertNil(meta.wire["enteredRange"])
  }

  private var target: ClickTarget {
    ClickTarget(point: CGPoint(x: 300, y: 400), windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                windowID: 41, pid: 990_001)
  }

  func testStopBetweenMouseDownAndUpCompletesOnlyThatClick() throws {
    var meta = meta(), posted = [CGEventType]()
    interrupt {
      try deliverClick(target, route: .plainPost, button: .left, count: 3, activation: nil, targetActive: { true },
                       post: { event, _ in
        posted.append(event.type)
        if posted.count == 1 { self.sendStop() }
      }, meta: &meta)
    }
    XCTAssertEqual(posted, [.leftMouseDown, .leftMouseUp])
  }

  func testStopAfterActivationDisarmsWithOnlyTheInertPairAndDeactivates() throws {
    var meta = meta()
    let seam = GuardSeam(frontmost: 990_002)
    let activation = FakeActivation(pid: target.pid, window: Engine.element(1), windowFrame: target.windowFrame,
                                    windowID: 41, system: seam.system)
    interrupt {
      try deliverClick(target, route: .activation, button: .left, count: 1, activation: activation, targetActive: { false },
                       beforePosting: { self.sendStop() }, post: seam.system.post, meta: &meta)
    }
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)])
    XCTAssertFalse(seam.posts.contains { $0.location == target.point })
    XCTAssertEqual(seam.holds, seam.releases)
    XCTAssertEqual(try receipt(parseRequest(marker(1)).get())["cleanupConfirmed"] as? Bool, true)
  }

  func testStopBetweenCaretAndFallbackBlocksSecondAXMutation() throws {
    let guarding = InterventionGuard.off(app: "fixture")
    var written = 0, pressed = 0, now = 0.0
    interrupt {
      try focusByCaretFirst(app: "fixture", beforeMutating: guarding.checkInFlight, writeCaret: {
        written += 1
        self.sendStop()
        return .success
      }, actions: { ["AXPress"] }, press: { _ in pressed += 1 }, focused: { false }, noted: { _ in },
         now: { now }, sleep: { now += $0 })
    }
    XCTAssertEqual(written, 1)
    XCTAssertEqual(pressed, 0)
  }

  func testSerialStopRetiresMatchingHoldAndLineageAndCarriesReleaseFailure() throws {
    let app = ResolvedApp(appPath: "/Applications/Fixture.app", bundleIdentifier: "example.fixture", displayName: "Fixture", running: nil)
    engine.apps.cache.store("fixture", app)
    var releases = 0
    connection.lineages[app.key] = Lineage()
    connection.lineages["other"] = Lineage()
    _ = try connection.nativeExecute(execute(1)) {
      try engine.execute(["method": "resolve_app", "args": ["app": "fixture"]], connection, unixMilliseconds()) { _, _, _, _ in
        self.connection.focusHold.hold(app: app.key) { releases += 1; return false }
        return [String: Any]()
      }
    }
    let result = try receipt(parseRequest(marker(1)).get())
    XCTAssertEqual(result["cleanupConfirmed"] as? Bool, false)
    XCTAssertEqual(releases, 1)
    XCTAssertNil(connection.lineages[app.key])
    XCTAssertNotNil(connection.lineages["other"])
  }

  func testFailedReleasePreservesPrimaryErrorAndSurvivesNextReplyForSameCall() throws {
    let press = KeyPress(keyCode: 5, modifiers: [.command])
    var meta = meta(), posted = [KeyEvent.Kind]()
    XCTAssertThrowsError(try connection.nativeExecute(execute(1)) {
      do {
        try keyPresses([press], checkIntervention: {}, post: {
          posted.append($0.kind)
          return $0.kind != .up
        }, meta: &meta)
      } catch let error as EngineError {
        throw withMeta(error, meta)
      }
      return ["meta": meta.wire]
    }) {
      let failure = $0 as? EngineError
      XCTAssertEqual(failure?.errorName, "eventCreationFailed")
      XCTAssertEqual((failure?.extra["meta"] as? NSDictionary)?["nativeCleanupUnconfirmed"] as? Bool, true)
    }
    XCTAssertEqual(posted.last, .restore)
    _ = handle(execute(2))
    XCTAssertEqual(try receipt(parseRequest(marker(2)).get())["cleanupConfirmed"] as? Bool, false)
  }

  func testDisconnectFencesFurtherInputEvenWithoutMonitoring() throws {
    XCTAssertEqual(shutdown(pair[1], SHUT_WR), 0)
    interrupt { try InterventionGuard.off(app: "fixture").checkInFlight() }
  }

  private final class Board: PasteboardAccess {
    var changeCount = 1
    var writes = 0
    var restores = 0
    var onWrite = {}
    func snapshot() -> PasteboardState { PasteboardState(items: nil, changeCount: changeCount) }
    func write(_ item: NSPasteboardItem, expecting expected: Int) -> PasteboardWrite? {
      writes += 1
      changeCount += 1
      onWrite()
      return PasteboardWrite(own: changeCount, written: true)
    }
    func restore(_ snapshot: PasteboardSnapshot?, expecting own: Int) -> RestoreOutcome {
      restores += 1
      return own == changeCount ? .restored : .skippedChanged
    }
  }

  func testStopDuringPastePreparationWithholdsTheWrite() throws {
    let board = Board()
    let effect = PasteEffect(read: { self.sendStop(); return EffectReading() })
    var meta = meta(), entered = 0
    interrupt {
      try runPaste(pasteParts(typing: "fixture"), pasteboard: board, effect: effect, readTimeoutMs: 0, checkInFlight: {},
                   postPaste: { XCTFail("paste key"); return true }, postReturn: { false }, entered: &entered, meta: &meta)
    }
    XCTAssertEqual(board.writes, 0)
    XCTAssertEqual(board.restores, 0)
  }

  func testStopAfterTakeWithholdsPasteAndReturnButRestoresTheBoard() throws {
    let board = Board()
    board.onWrite = sendStop
    let effect = PasteEffect(read: { EffectReading() })
    var meta = meta(), entered = 0, posted = 0
    interrupt {
      try runPaste(pasteParts(typing: "one\ntwo"), pasteboard: board, effect: effect, readTimeoutMs: 0, checkInFlight: {},
                   postPaste: { posted += 1; return true }, postReturn: { posted += 1; return true }, entered: &entered, meta: &meta)
    }
    XCTAssertEqual(board.writes, 1)
    XCTAssertEqual(board.restores, 1)
    XCTAssertEqual(posted, 0)
  }

  func testStopDuringFailedPageButtonPressPreventsTheFallback() throws {
    var ax = AXOps()
    let bar = Engine.element(2), button = Engine.element(3)
    ax.element = { _, _ in bar }
    ax.children = { _ in [button] }
    ax.subrole = { _ in kAXIncrementPageSubrole }
    var actions = [String]()
    ax.perform = { _, action in
      actions.append(action)
      if actions.count == 1 { self.sendStop() }
      return .failure
    }
    _ = try connection.nativeExecute(execute(1)) {
      performOffered(OfferedAction(name: "AXScrollDownByPage", description: "Scroll Down"), on: Engine.element(1), ax: ax)
    }
    XCTAssertEqual(actions, [kAXPressAction])
  }

  func testObservationStopAfterResolutionDoesNotOpenAnApp() throws {
    var opened = false
    interrupt {
      self.sendStop()
      _ = try prepareTarget(pid: nil, deadline: 200, now: { 1 }, sleep: {}, read: { _ in .absent },
                            absentRefusal: { _ in nil }, open: { _ in opened = true; return (1, 2) })
    }
    XCTAssertFalse(opened)
  }

  func testStopDuringEnablementReadCannotWriteAfterIt() throws {
    var writes = [Bool]()
    let access = EnablementAccess(listed: { ["AXEnhancedUserInterface"] }, readRole: {}, read: { _ in
      self.sendStop()
      return false
    }, write: { _, enabled in writes.append(enabled); return .success }, current: { true })
    _ = try connection.nativeExecute(execute(1)) {
      engine.webAccessibility.enableReporting(pid: 990_001, launched: Date(timeIntervalSince1970: 1), connection: 1, access: access)
    }
    XCTAssertEqual(writes, [])
  }

  func testStopAfterObservationButBeforeEncodingDoesNotCommitIt() throws {
    var committed = false
    let answer = try connection.nativeExecute(execute(1)) {
      PendingResponse(result: ["lineage": "test"], onEncoded: { committed = true })
    }
    sendStop()
    _ = responseBody(id: 1, outcome: .success(answer))
    XCTAssertFalse(committed)
  }

  func testNoSafeArmPointCannotReceiveACleanReceipt() throws {
    let seam = GuardSeam(frontmost: 990_002)
    var meta = meta()
    interrupt {
      let activation = FakeActivation(pid: target.pid, window: Engine.element(1), windowFrame: nil, windowID: nil, system: seam.system)
      try deliverClick(target, route: .activation, button: .left, count: 1, activation: activation, targetActive: { false },
                       beforePosting: { self.sendStop() }, post: seam.system.post, meta: &meta)
    }
    XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .appKit(2)])
    XCTAssertEqual(try receipt(parseRequest(marker(1)).get())["cleanupConfirmed"] as? Bool, false)
  }

  func testHeldUnknownReleaseSurvivesAnOrdinaryReplyAndStop() throws {
    let admission = InputAdmission()
    let events = HeldEvents<String>(flags: nil, down: "down", up: "up", restore: nil)
    var released = false, stopped = false
    XCTAssertThrowsError(try connection.nativeExecute(execute(1)) {
      try admission.withRequest(exclusive: true) {
        try events.deliver(duration: 10, admission: admission, now: { 0 }, remaining: { 5000 }, sleep: { _ in },
                           destination: { stopped ? .unknown : .original }, check: {}, downCommitted: { stopped = true },
                           post: { if $0 == "up" { released = true } })
      }
    }) {
      let fields = ($0 as? EngineError)?.extra["meta"] as? NSDictionary
      XCTAssertEqual(fields?["heldCleanupUnconfirmed"] as? Bool, true)
      XCTAssertEqual(fields?["nativeCleanupUnconfirmed"] as? Bool, true)
    }
    XCTAssertFalse(released)
    XCTAssertEqual(try receipt(parseRequest(marker(1)).get())["cleanupConfirmed"] as? Bool, false)
  }

  func testPreDispatchStopCarriesPositiveInputEvidence() throws {
    sendStop()
    let request = Request(id: 1, method: "execute", params: ["nativeCall": call, "method": "type_text", "args": ["concealed": true]])
    XCTAssertThrowsError(try handle(request).get()) {
      let error = $0 as? EngineError
      XCTAssertEqual(error?.errorName, "nativeStopRequested")
      XCTAssertEqual((error?.extra["meta"] as? NSDictionary)?["beforeInput"] as? Bool, true)
    }
  }

  func testStoppingResolutionDoesNotReleaseAnEarlierInvocationsHoldOnTheSameApp() throws {
    let app = ResolvedApp(appPath: "/Applications/Fixture.app", bundleIdentifier: "example.fixture", displayName: "Fixture", running: nil)
    engine.apps.cache.store("fixture", app)
    var releases = 0
    connection.focusHold.hold(app: app.key) { releases += 1; return true }
    _ = try connection.nativeExecute(execute(1)) {
      try engine.execute(["method": "resolve_app", "args": ["app": "fixture"]], connection, unixMilliseconds()) { _, _, _, _ in
        [String: Any]()
      }
    }
    _ = try receipt(parseRequest(marker(1)).get())
    XCTAssertEqual(releases, 0)
    connection.endFocusHold()
    XCTAssertEqual(releases, 1)
  }

  func testCancelledPasteLeavesTheQueueBeforeItsDeadline() throws {
    let lock = FIFOLock()
    XCTAssertTrue(lock.acquire(until: .distantFuture))
    defer { lock.release() }
    interrupt {
      sendStop()
      try withPasteLock(lock, deadline: unixMilliseconds() + 100) { XCTFail("the other paste is still running") }
    }
    XCTAssertEqual(lock.waiting, 0)
  }

  func testStopLeavesDragAtLastCommittedLocation() throws {
    var meta = meta(), posted = [CGEventType](), points = [CGPoint]()
    let drop = CGPoint(x: 450, y: 600)
    interrupt {
      try deliverPointer(to: target.pid, route: .plainPost, activation: nil, dragWindow: target, post: { event, _ in
        points.append(event.location)
        posted.append(event.type)
        if posted.count == 3 { self.sendStop() }
      }, meta: &meta, events: { dragEvents(from: target.point, to: drop, window: target, flags: []) })
    }
    XCTAssertEqual(posted, [.leftMouseDown, .leftMouseDragged, .leftMouseDragged, .leftMouseUp])
    XCTAssertEqual(points.last, CGPoint(x: 375, y: 500))
  }

  func testPartialControlIsNotAStopUntilCompleteAndIsConsumedOnlyOnce() throws {
    let control = marker(1)
    var size = UInt32(control.count).littleEndian
    XCTAssertEqual(write(pair[1], &size, 4), 4)
    interrupt {
      try NativeStop.check()
      XCTAssertEqual(control.withUnsafeBytes { write(pair[1], $0.baseAddress, $0.count) }, control.count)
      try NativeStop.check()
    }
    guard case .frame(let body) = readFrame(pair[0]) else { return XCTFail("lost marker") }
    XCTAssertEqual(body, control)
    XCTAssertEqual(try receipt(parseRequest(body).get())["cleanupConfirmed"] as? Bool, true)
  }

  func testInvalidFrameOrCallCannotClaimOrDisplaceTheReceipt() throws {
    _ = handle(execute(3))
    for id: Any in [true, "4", 4.5, -1, 0, 2, 3] as [Any] {
      XCTAssertThrowsError(try handle(Request(id: id, method: "execute", params: execute(4).params)).get()) {
        XCTAssertEqual(($0 as? EngineError)?.code, RPCCode.invalidParams.rawValue)
      }
    }
    XCTAssertThrowsError(try handle(execute(4, call: call.uppercased())).get())
    XCTAssertThrowsError(try handle(Request(id: -2, method: "stopNative", params: ["nativeCall": call, "after": 3])).get())
    XCTAssertThrowsError(try handle(Request(id: -3, method: "stopNative", params: ["nativeCall": call, "after": "3"])).get())
    XCTAssertEqual(try receipt(parseRequest(marker(3)).get())["cleanupConfirmed"] as? Bool, true)
  }

  func testCleanupFailureOnASuccessfulReplyOutlivesThatAnswerNotItsInvocation() throws {
    var meta = meta()
    meta.nativeCleanupUnconfirmed = true
    let answer = try connection.nativeExecute(execute(1)) { ["meta": meta.wire] }
    XCTAssertEqual((answer as? NSDictionary)?["meta"] as? NSDictionary, meta.wire as NSDictionary)
    _ = handle(execute(2))
    XCTAssertEqual(try receipt(parseRequest(marker(2)).get())["cleanupConfirmed"] as? Bool, false)
    _ = handle(execute(3, call: next))
    XCTAssertEqual(try receipt(parseRequest(marker(3, call: next)).get())["cleanupConfirmed"] as? Bool, true)
  }

  func testCaptureThreadCannotPromptAfterAStop() throws {
    sendStop()
    interrupt {
      let capture = PendingCapture<Int> { _ in
        try EnginePermission.screenRecording.require(granted: { false }, request: { XCTFail("a withdrawn permission prompt") })
        return 1
      }
      _ = try capture.wait().result.get()
    }
  }

  func testStopDuringACachedCaptureSkipsTheRetry() throws {
    var attempts = 0, refreshes = 0
    XCTAssertThrowsError(try connection.nativeExecute(execute(1)) {
      try captureSamplingList(cached: true, list: { 1 }, capture: { () throws -> Int in
        attempts += 1
        if attempts == 1 { self.sendStop(); throw screenCaptureFailed("no image") }
        return 2
      }, refresh: { refreshes += 1 })
    })
    XCTAssertEqual(attempts, 1)
    XCTAssertEqual(refreshes, 0)
  }

  func testReplyEncodingFailureCannotHideMissingCleanupEvidence() throws {
    let invalid: [String: Any] = ["meta": ["nativeCleanupUnconfirmed": true], "bad": Double.nan]
    let answer = try connection.nativeExecute(execute(1)) { invalid }
    let wire = responseBody(id: 1, outcome: .success(answer))
    let result = try XCTUnwrap(JSONSerialization.jsonObject(with: wire) as? NSDictionary)
    let error = try XCTUnwrap(result["error"] as? NSDictionary)
    XCTAssertEqual(error["errorName"] as? String, "encodingFailed")
    XCTAssertEqual((error["meta"] as? NSDictionary)?["nativeCleanupUnconfirmed"] as? Bool, true)
  }

  func testStaleDuplicateAheadOfTheCurrentStopCannotHideIt() throws {
    _ = handle(execute(1))
    XCTAssertTrue(writeFrame(pair[1], marker(1)))
    XCTAssertTrue(writeFrame(pair[1], marker(2, call: next)))
    XCTAssertThrowsError(try handle(execute(2, call: next)).get()) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "nativeStopRequested")
    }
    guard case .frame(let stale) = readFrame(pair[0]), case .frame(let current) = readFrame(pair[0]) else { return XCTFail("lost frames") }
    XCTAssertThrowsError(try handle(parseRequest(stale).get()).get())
    XCTAssertEqual(try receipt(parseRequest(current).get())["cleanupConfirmed"] as? Bool, true)
  }

  func testLateFocusRepairFailureBelongsToTheInvocationsReceipt() throws {
    let seam = GuardSeam(frontmost: 990_002, reactivates: false)
    _ = try connection.nativeExecute(execute(1)) {
      connection.afterAction.watchAfterMenuPress(user: 990_002, pid: target.pid, pressBegan: 0, cursorAtPress: nil, system: seam.system)
      return [String: Any]()
    }
    seam.frontmost = target.pid
    seam.advance(activationGuardSampleMs)
    XCTAssertEqual(seam.reactivated, [990_002])
    XCTAssertEqual(try receipt(parseRequest(marker(1)).get())["cleanupConfirmed"] as? Bool, false)
    seam.advance(activationGuardSampleMs * 3)
    XCTAssertEqual(seam.reactivated, [990_002], "no delayed repair after the receipt")
  }

  func testFailedKeyWindowRestorationIsNotACleanStop() throws {
    let seam = GuardSeam(frontmost: 990_002, reactivationTakesFront: true)
    seam.keyWindowAfterFirstRead = nil
    _ = try connection.nativeExecute(execute(1)) {
      try ForegroundAssist(appPid: target.pid, app: "fixture", system: seam.system).run { _ in self.sendStop() }
      return [String: Any]()
    }
    XCTAssertEqual(seam.reactivated, [target.pid, 990_002])
    XCTAssertEqual(try receipt(parseRequest(marker(1)).get())["cleanupConfirmed"] as? Bool, false)
  }

  func testAfterPartialEffectStopNeverInventsBeforeInput() throws {
    XCTAssertThrowsError(try connection.nativeExecute(execute(1)) {
      try engine.execute(["method": "type_text"], connection, unixMilliseconds()) { _, _, context, _ in
        var meta = InputMeta(context)
        meta.posting { true }
        self.sendStop()
        try NativeStop.check()
        return [:] as [String: Any]
      }
    }) {
      let error = $0 as? EngineError
      XCTAssertEqual(error?.errorName, "nativeStopRequested")
      XCTAssertNotEqual((error?.extra["meta"] as? NSDictionary)?["beforeInput"] as? Bool, true)
    }
  }
}
