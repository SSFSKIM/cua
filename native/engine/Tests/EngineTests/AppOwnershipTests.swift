import AppKit
import XCTest
@testable import Engine

// Two server connection states and the real execute prologue/epilogue. Interleave at dispatch
// (rather than racing a sleep); only the system call and its receiver are replaced.
final class AppOwnershipTests: XCTestCase {
  private let a = ConnectionState(id: 1, fd: -1)
  private let b = ConnectionState(id: 2, fd: -1)
  private var starts: [pid_t: Int64] = [10: 100, 20: 200, 30: 300]
  private lazy var engine = Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
                              intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                              readProcess: { [unowned self] pid in starts[pid].map { AppProcess(pid: pid, start: $0) } }, processPath: { _ in nil })

  @discardableResult
  private func run(_ who: ConnectionState, _ name: String, _ method: String, lineage: String? = nil, revision: Int? = nil,
                   _ dispatch: @escaping Engine.MethodDispatch) throws -> Any {
    var params: [String: Any] = ["method": method, "args": ["app": name]]
    params["lineage"] = lineage
    params["observedRevision"] = revision
    return try engine.execute(params, who, unixMilliseconds(), dispatch: dispatch)
  }

  private func refused(_ name: String, before: Bool? = nil, _ run: () throws -> Any, line: UInt = #line) {
    XCTAssertThrowsError(try run(), line: line) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, name, line: line)
      if let before {
        let meta = (error as? EngineError)?.wire["meta"] as? [String: Any]
        XCTAssertEqual(meta?["beforeInput"] as? Bool == true, before, line: line)
      }
    }
  }

  func testLaunchClaimsTheBundleBeforeTheOpenNotJustThePIDAfterwards() throws {
    let fixture = ResolvedApp(appPath: "/Fixture.app", bundleIdentifier: "example.fixture", displayName: "Fixture", running: nil)
    engine.apps.cache.store("Fixture", fixture)
    engine.apps.cache.store("example.fixture", fixture)
    var opens: [Int] = []
    try run(a, "Fixture", "get_app_state") { [self] _, _, context, _ in
      opens.append(context.connection.id)
      refused("inputBusy") {
        try run(b, "example.fixture", "get_app_state") { _, _, context, _ in opens.append(context.connection.id); return [:] }
      }
      return [:]
    }
    XCTAssertEqual(opens, [a.id])
  }

  private func app(_ name: String, pid: pid_t = 10, path: String? = nil) {
    engine.apps.cache.store(name, ResolvedApp(appPath: path ?? "/Fixture\(pid).app", bundleIdentifier: "example.fixture",
                                             displayName: name, running: nil, process: AppProcess(pid: pid, start: starts[pid]!)))
  }

  private func input(_ who: ConnectionState, _ name: String, lineage: String? = nil, revision: Int? = nil,
                     method: String = "press_key", fail: Bool = false) throws {
    try run(who, name, method, lineage: lineage, revision: revision) { _, _, context, _ in
      var meta = InputMeta(context)
      meta.posting { true }
      if fail { throw withMeta(EngineError(name: "actionFailed", "Unconfirmed"), meta) }
      return ["meta": meta.wire]
    }
  }

  func testAliasesAndObservationsCollideThroughCleanupButOtherAppsProceed() throws {
    app("editor")
    app("same process", path: "/Alias.app")
    app("another", pid: 20)
    try run(a, "editor", "select_text") { [self] _, _, context, _ in
      var meta = InputMeta(context)
      meta.posting { true }
      defer { refused("inputBusy", before: true) { try input(b, "same process") } }
      refused("inputBusy") { try run(b, "editor", "get_app_state") { _, _, _, _ in [:] } }
      try input(b, "another")
      try run(b, "editor", "resolve_app") { _, _, _, _ in [:] }
      return [:]
    }
    try input(a, "editor", method: "type_text")
    refused("appChangedByPeer", before: true) { try input(b, "editor") }
  }

  func testNoEffectRefusalDoesNotInvalidateButAPartialWriteSurvivesDisconnect() throws {
    app("editor")
    refused("notSent") {
      try run(a, "editor", "click") { _, _, context, _ in throw withMeta(EngineError(name: "notSent", "Refused"), .beforeInput(context)) }
    }
    refused("actionFailed") { try input(b, "editor", fail: true) }
    engine.connectionClosed(b)
    try run(a, "editor", "resolve_app") { _, _, _, _ in [:] }
    refused("appChangedByPeer", before: true) { try input(a, "editor", method: "type_text") }
  }

  func testFirstBareKeyCannotRetargetWhenApprovalOutlivesAProcess() throws {
    app("editor")
    var dispatched = 0
    let params: [String: Any] = ["method": "press_key", "args": ["app": "editor"], "resolvedProcess": "10:100"]
    func key() throws -> Any {
      try engine.execute(params, a, unixMilliseconds()) { _, _, _, _ in dispatched += 1; return [String: Any]() }
    }
    _ = try key()
    starts[10] = 101
    app("editor")
    refused("appChangedByPeer", before: true) { try key() }
    XCTAssertEqual(dispatched, 1)
  }

  func testPIDReuseCannotInheritAnObservationOrRetargetAtDispatch() throws {
    app("editor")
    let lineage = Lineage(observedStart: 100)
    a.lineages["/Fixture10.app#10"] = lineage
    starts[10] = 101
    refused("appChangedByPeer", before: true) { try input(a, "editor", lineage: lineage.id) }
    app("editor")
    refused("appChangedByPeer", before: true) { try input(a, "editor", lineage: lineage.id) }
  }

  private func observe(_ who: ConnectionState, _ name: String, helper: pid_t? = nil) throws -> PendingResponse {
    let result = try run(who, name, "get_app_state") { _, _, context, target in
      let app = try XCTUnwrap(target)
      let lineage = context.connection.lineages[app.key] ?? Lineage(observedStart: app.process?.start)
      context.connection.lineages[app.key] = lineage
      if let helper { try AppRequest.current?.include(helper) }
      lineage.commit(Revision())
      return PendingResponse(result: ["lineage": lineage.id, "revision": lineage.revision], onEncoded: {})
    }
    return try XCTUnwrap(result as? PendingResponse)
  }

  private func deliver(_ observation: PendingResponse, written: Bool = true) {
    XCTAssertEqual(writeResponse(id: 9, outcome: .success(observation), write: { _ in written }), written)
  }

  private func act(_ who: ConnectionState, _ name: String, from result: PendingResponse) throws {
    try input(who, name, lineage: result.result["lineage"] as? String, revision: result.result["revision"] as? Int)
  }

  func testMalformedElementRequestsWithCurrentAndInvalidLineages() throws {
    app("editor")
    let read = try observe(a, "editor")
    deliver(read)
    let issued = try XCTUnwrap(read.result["lineage"] as? String)
    func check(_ method: String, _ extra: [String: Any], _ expected: String) {
      let args = extra.merging(["app": "editor", "element": "t0"]) { old, _ in old }
      let params: [String: Any] = ["method": method, "args": args, "lineage": issued]
      XCTAssertThrowsError(try engine.execute(params, a, unixMilliseconds())) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "invalidArguments")
        XCTAssertEqual((error as? EngineError)?.message, expected)
      }
    }
    check("set_value", [:], "value is required")
    check("select_text", ["text": "a", "selection_type": "cursorAfter"], "selection_type must be text, cursor_before or cursor_after")
    check("perform_secondary_action", [:], "action is required")
    check("click", ["x": 1, "y": 2], "click takes either element or coordinates, not both")
    let args = ["app": "editor", "element": "t0"]
    for (lineage, name) in [("", "invalidArguments"), ("Lother", "appChangedByPeer")] {
      refused(name) { try engine.execute(["method": "click", "args": args, "lineage": lineage], a, unixMilliseconds()) }
    }
    XCTAssertEqual(a.inputsPosted, 0)
  }

  func testReverseHandoffRequiresItsOwnDeliveredRenderedObservation() throws {
    app("editor")
    let before = try observe(a, "editor")
    deliver(before)
    try input(b, "editor", method: "select_text")
    refused("appChangedByPeer", before: true) { try act(a, "editor", from: before) }
    let lost = try observe(a, "editor")
    XCTAssertEqual(lost.result["handoff"] as? Bool, true)
    deliver(lost, written: false)
    refused("appChangedByPeer", before: true) { try act(a, "editor", from: lost) }
    let fresh = try observe(a, "editor")
    XCTAssertEqual(fresh.result["handoff"] as? Bool, true)
    deliver(fresh)
    refused("appChangedByPeer", before: true) { try input(a, "editor", lineage: fresh.result["lineage"] as? String) }
    refused("appChangedByPeer", before: true) { try act(a, "editor", from: lost) }
    try act(a, "editor", from: fresh)
    try input(a, "editor")
    refused("appChangedByPeer", before: true) { try input(b, "editor") }
    let reverse = try observe(b, "editor")
    deliver(reverse)
    try act(b, "editor", from: reverse)
  }

  func testDelayedAnswerCannotCrossAWriteOrASecondObservation() throws {
    app("editor")
    try input(b, "editor")
    let crossing = try observe(a, "editor")
    try input(b, "editor")
    deliver(crossing)
    refused("appChangedByPeer", before: true) { try act(a, "editor", from: crossing) }
    let older = try observe(a, "editor")
    let newer = try observe(a, "editor")
    deliver(newer)
    deliver(older)
    refused("appChangedByPeer", before: true) { try act(a, "editor", from: older) }
    try act(a, "editor", from: newer)
  }

  func testActualHelperConflictAfterFocusRetainsEffectsAndInvalidatesTheApp() throws {
    app("editor")
    app("browser", pid: 20)
    try run(a, "editor", "press_key") { [self] _, _, context, target in
      try engine.actionTargets(30, app: XCTUnwrap(target), connection: context.connection)
      do {
        try run(b, "browser", "click") { [self] _, _, context, target in
          var meta = InputMeta(context)
          meta.posting(as: .focus) { true }
          do { try engine.actionTargets(30, app: XCTUnwrap(target), connection: context.connection) }
          catch let error as EngineError { throw withMeta(error, meta) }
          XCTFail("a late helper conflict must stop the click")
          return [:]
        }
      } catch let error as EngineError {
        XCTAssertEqual(error.errorName, "inputBusy")
        let meta = error.wire["meta"] as? [String: Any]
        XCTAssertEqual(meta?["ownershipEffects"] as? [String], ["focus"])
        XCTAssertNil(meta?["beforeInput"])
        XCTAssertNotNil(meta?["startedAt"] as? Int)
      }
      var meta = InputMeta(context)
      meta.posting { true }
      return [:]
    }
    refused("appChangedByPeer", before: true) { try input(a, "browser") }
    refused("appChangedByPeer", before: true) {
      try run(b, "browser", "press_key") { [self] _, _, context, target in
        try engine.actionTargets(30, app: XCTUnwrap(target), connection: context.connection)
        return [:]
      }
    }
    let observation = try observe(b, "browser", helper: 30)
    XCTAssertEqual(observation.result["handoff"] as? Bool, true)
  }

  func testInFlightObservationOfADifferentAppCannotAcquireAHelperThatChangedDuringItsWalk() throws {
    app("editor")
    app("browser", pid: 20)
    refused("appChangedByPeer") {
      try run(a, "editor", "get_app_state") { [self] _, _, _, _ in
        try run(b, "browser", "press_key") { [self] _, _, context, target in
          try engine.actionTargets(30, app: XCTUnwrap(target), connection: context.connection)
          var meta = InputMeta(context)
          meta.posting { true }
          return [:]
        }
        try AppRequest.current?.include(30)
        return [:]
      }
    }
  }

  func testOldMenuTimerAndRepairCannotTouchTheNextOwner() throws {
    app("editor")
    app("other", pid: 30)
    let seam = GuardSeam(frontmost: 20, reactivationTakesFront: true)
    var releases = 0
    try run(a, "editor", "click") { [self] _, _, context, target in
      var meta = InputMeta(context)
      meta.posting { true }
      a.recordMenu(AXUIElementCreateApplication(1), app: try XCTUnwrap(target).key, release: { releases += 1; return true })
      a.afterAction.watchAfterMenuPress(user: 20, pid: 10, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
      return [:]
    }
    try input(b, "other")
    seam.frontmost = 10
    seam.advance(15)
    XCTAssertEqual(seam.reactivated, [20], "an unrelated app must not turn off the person's guard")
    let fresh = try observe(b, "editor")
    deliver(fresh)
    XCTAssertEqual(releases, 1, "drain the old share before the new observation reads")
    try act(b, "editor", from: fresh)
    seam.frontmost = 10
    seam.advance(15)
    XCTAssertEqual(seam.reactivated, [20])
    a.endMenuInteraction()
    XCTAssertEqual(releases, 1)
  }

  func testHandoffForcesASettleEvenWhenTheWritingControllerIsGone() throws {
    app("editor")
    refused("actionFailed") { try input(a, "editor", method: "select_text", fail: true) }
    engine.connectionClosed(a)
    try run(b, "editor", "get_app_state") { _, _, _, _ in
      let settles = observationSettles(opened: false, armed: false, forced: false)
      var clock = 0.0
      var focus = "old"
      for kind in settles where kind == .afterAction {
        _ = runSettle(sampleMs: settleSampleMs(kind, webShaped: false), now: { clock }, sleep: { clock += $0 },
                      drain: {
                        guard clock >= 150, focus == "old" else { return [] }
                        focus = "new caret"
                        return [SettleEvent(name: kAXFocusedUIElementChangedNotification, at: 150, counts: true)]
                      }, ready: { true })
      }
      XCTAssertEqual(focus, "new caret")
      return [:]
    }
  }

  func testRequireHandoffFencesOnlyThatControllerAndIncarnation() throws {
    app("editor")
    let pending = try observe(a, "editor")
    engine.ownership.requireHandoff([AppProcess(pid: 10, start: 100)], on: a)
    deliver(pending)
    refused("appChangedByPeer", before: true) { try act(a, "editor", from: pending) }
    try input(b, "editor")
    let fresh = try observe(a, "editor")
    deliver(fresh)
    try act(a, "editor", from: fresh)
    try input(a, "editor")
  }

  func testFailedLaunchCannotOpenAnAdmissionGapBeforeCallback() throws {
    engine.apps.cache.store("launch", ResolvedApp(appPath: "/Fixture10.app", bundleIdentifier: nil, displayName: "Test", running: nil))
    var pending: LaunchClaim?
    refused("timeoutReached") {
      try run(a, "launch", "get_app_state") { _, _, _, _ in
        pending = try AppRequest.current?.willOpen()
        throw EngineError(name: "timeoutReached", "Open pending")
      }
    }
    app("running")
    XCTAssertNotNil(pending)
    refused("inputBusy", before: true) { try input(b, "running") }
    pending = nil
    refused("appChangedByPeer", before: true) { try input(b, "running") }
    let fresh = try observe(b, "running")
    XCTAssertEqual(fresh.result["handoff"] as? Bool, true)
    deliver(fresh)
    try act(b, "running", from: fresh)
  }

  func testResolutionIsPinnedAndTheLastGuardRejectsARecycledPIDWithMonitoringOff() throws {
    app("editor")
    refused("appChangedByPeer", before: true) {
      try run(a, "editor", "press_key") { [self] _, args, context, target in
        let app = try XCTUnwrap(target)
        self.app("editor", pid: 20)
        XCTAssertEqual(try engine.resolveApp(args).pid, 10)
        let guardAtStart = engine.interventionGuard(app: app, pid: 10, requestApp: nil, connection: context.connection)
        starts[10] = 101
        try guardAtStart.checkInFlight()
        XCTFail("must stop before the first unit sent to a replacement")
        return [:]
      }
    }
  }

  func testARealInterruptionStillWinsAfterAValidHandoff() throws {
    var tapEnabled = true
    let monitor = InterventionMonitor(listenGranted: { true }, open: { _ in
      InterventionTap(valid: { true }, enabled: { tapEnabled }, enable: { tapEnabled = true }, stop: {})
    })
    engine = Engine(paths: engine.paths, intervention: monitor, screenLocked: { false }, readProcess: { AppProcess(pid: $0, start: 100) })
    app("editor")
    try input(b, "editor")
    let fresh = try observe(a, "editor")
    deliver(fresh)
    for gap in [false, true] {
      let outcome = try run(a, "editor", "get_app_state") { [self] _, _, context, target in
        let app = try XCTUnwrap(target)
        let start = engine.observationBegins(app, pid: 10, connection: context.connection)
        let clearing = engine.observationRead(app, since: start, owners: [10], connection: context.connection)
        return engine.observationAnswered(clearing, connection: context.connection) { [:] }
      }
      deliver(try XCTUnwrap(outcome as? PendingResponse))
      refused("userIntervened") {
        try run(a, "editor", "press_key", lineage: fresh.result["lineage"] as? String,
                revision: fresh.result["revision"] as? Int) { [self] _, _, context, target in
          let guardAtStart = engine.interventionGuard(app: try XCTUnwrap(target), pid: 10, requestApp: nil, connection: context.connection)
          try guardAtStart.checkBeforePosting()
          if gap { tapEnabled = false } else { _ = monitor.ledger.record(10, at: 0) }
          try guardAtStart.checkInFlight()
          XCTFail("person and monitor are independent of the app claim")
          return [:]
        }
      }
    }
  }

  func testFocusLeaseIsDrainedOnceAndAnOldReleaseCannotDeactivateASuccessor() throws {
    app("editor")
    let seam = GuardSeam(frontmost: 20)
    seam.activationPoint = CGPoint(x: 300, y: 70)
    func hold(_ who: ConnectionState, from result: PendingResponse? = nil) throws {
      try run(who, "editor", "press_key", lineage: result?.result["lineage"] as? String,
              revision: result?.result["revision"] as? Int) { [self] _, _, context, target in
        var meta = InputMeta(context)
        try holdFocus(app: XCTUnwrap(target).key, pid: 10, connection: who, activations: engine.heldActivations,
                      activation: { FakeActivation(pid: 10, window: AXUIElementCreateApplication(10),
                                                   windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                                                   windowID: 41, system: seam.system) }, beforeActivating: {}, meta: &meta)
        return [:]
      }
    }
    try hold(a)
    XCTAssertTrue(engine.heldActivations.hasLiveActivation(10))
    let fresh = try observe(b, "editor")
    deliver(fresh)
    XCTAssertFalse(engine.heldActivations.hasLiveActivation(10))
    try hold(b, from: fresh)
    let count = seam.posts.count
    a.endFocusHold()
    XCTAssertEqual(seam.posts.count, count)
    XCTAssertTrue(engine.heldActivations.hasLiveActivation(10))
    engine.heldActivations.realActivationChanged(10)
    XCTAssertFalse(engine.heldActivations.hasLiveActivation(10))
    b.endFocusHold()
    XCTAssertEqual(seam.posts.count, count, "a spent lease cannot deactivate")
  }

  func testHandoffForgetsOldCoordinatesAndRejectsAnUnreadCarriedTokenUntilReread() throws {
    app("editor")
    let tree = FakeTree()
    tree.children = [0: [1]]
    let lineage = Lineage(observedStart: 100)
    _ = walk(tree, lineage)
    a.lineages["/Fixture10.app#10"] = lineage
    let image = CapturedScreenshot(url: "file:///unused.jpg", width: 120, height: 120,
                                   frame: CGRect(x: 0, y: 0, width: 60, height: 60), scale: 2, windowList: [41])
    lineage.screenshot = ObservedScreenshot(window: AXUIElementCreateApplication(10), image: image)
    try input(b, "editor")
    let resolver = ElementResolver(invalidated: { _ in false }, stillValid: { _ in true },
                                   source: { FakeSource(tree) }, tree: { _ in (Engine.element(0), []) })
    try run(a, "editor", "get_app_state") { _, _, _, target in
      let next = Revision()
      next.recordedAt = 22
      XCTAssertTrue(next.carry(1, from: try XCTUnwrap(lineage.current)))
      try AppRequest.current?.observed(app: XCTUnwrap(target), lineage: lineage, settled: true)
      lineage.commit(next)
      return [:]
    }
    XCTAssertNil(lineage.screenshot)
    XCTAssertThrowsError(try lineage.resolve("t1", resolver: resolver))
    let reread = Revision()
    reread.recordedAt = 33
    reread.entries[1] = lineage.entry(1)
    reread.entries[1]?.recordedAt = 33
    lineage.commit(reread)
    XCTAssertNoThrow(try lineage.resolve("t1", resolver: resolver))
  }

  func testAnOldEndTaskCannotResetWebAccessibilityDuringANewObservation() throws {
    app("editor")
    var writes: [Bool] = []
    let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false },
                                  write: { _, enabled in writes.append(enabled); return .success }, current: { true })
    let web = engine.webAccessibility
    _ = web.enable(pid: 10, launched: nil, connection: a.id, access: access)
    try run(b, "editor", "get_app_state") { [self] _, _, _, _ in
      web.release(connection: a.id, immediately: true)
      XCTAssertEqual(writes, [true])
      return [:]
    }
    web.release(connection: b.id, immediately: true)
    XCTAssertEqual(writes, [true, false])
  }

  func testAnObservationWriteStillNeedsItsOwnDeliveredAnswer() throws {
    app("editor")
    try input(a, "editor")
    let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false },
                                  write: { _, _ in .success }, current: { true })
    refused("screenCaptureFailed") {
      try run(b, "editor", "get_app_state") { [self] _, _, context, _ in
        _ = engine.webAccessibility.enable(pid: 10, launched: nil, connection: context.connection.id, access: access)
        throw EngineError(name: "screenCaptureFailed", "Lost")
      }
    }
    refused("appChangedByPeer", before: true) { try input(b, "editor") }
    refused("appChangedByPeer", before: true) { try input(a, "editor") }
  }

  func testAHiddenPanelStillConflictsWhenItsProcessKindIsNotClassified() throws {
    // The AX public owner (20) is the browser at every level. The service
    // actually handling this focused view (30) may not be finished launching.
    let token = AXUIElementCreateApplication(70_001)
    let reads = KeyTargetReads(focused: { _ in token }, parent: { _, _ in nil }, publicPid: { _ in 20 },
                               actualPid: { _ in 30 }, kind: { _ in .unknown }, refuseForbidden: { _ in })
    engine = Engine(paths: engine.paths, intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                    keyTargetReads: reads, readProcess: { [unowned self] pid in starts[pid].map { AppProcess(pid: pid, start: $0) } },
                    processPath: { _ in nil })
    app("editor")
    app("browser", pid: 20)
    try run(a, "editor", "press_key") { [self] _, _, context, target in
      try engine.actionTargets(30, app: XCTUnwrap(target), connection: context.connection)
      refused("inputBusy", before: true) {
        try run(b, "browser", "press_key") { [self] _, _, context, target in
          try engine.finalKeyTarget(token, pid: 20, app: XCTUnwrap(target), context: context)
        }
      }
      return [:]
    }
  }

  func testDestinationLostWithinOneEventBatchCannotCertifyNoInput() throws {
    app("editor")
    refused("appChangedByPeer", before: false) {
      try run(a, "editor", "drag") { [self] _, _, context, _ in
        let scope = try XCTUnwrap(AppRequest.current)
        var meta = InputMeta(context)
        meta.posting {
          XCTAssertTrue(scope.allowsPost(to: 10)) // first post proceeds
          starts[10] = 101
          XCTAssertFalse(scope.allowsPost(to: 10))
          return true
        }
        return ["meta": meta.wire]
      }
    }
  }
}
