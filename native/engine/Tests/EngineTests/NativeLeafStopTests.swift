import AppKit
import Darwin
import XCTest
@testable import Engine

// A foreign repair runs synchronously inside helper admission. Deliver the
// marker there, after the caller's check but before the leaf can commit.
final class NativeLeafStopTests: XCTestCase {
  private var pair = [Int32](repeating: -1, count: 2)
  private lazy var stop = NativeStop(call: "fixture", after: 1, fd: pair[0])
  private let owner = ConnectionState(id: 1, fd: -1)
  private let peer = ConnectionState(id: 2, fd: -1)
  private let field = Engine.element(1)
  private lazy var engine = Engine(
    paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
    intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false }, cursorEnabled: false,
    keyTargetReads: KeyTargetReads(focused: { _ in nil }, parent: { _, _ in nil }, publicPid: { _ in 10 },
                                   actualPid: { _ in 20 }, kind: { _ in .prohibited }, refuseForbidden: { _ in }),
    readProcess: { AppProcess(pid: $0, start: 100) }, processPath: { _ in nil })

  override func setUpWithError() throws {
    guard DesktopGate.closed else { throw EngineError(name: "gateOpen", "Tests require the desktop gate.") }
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
  }

  override func tearDown() {
    for fd in pair where fd >= 0 { close(fd) }
  }

  private func sendStop() {
    XCTAssertTrue(writeFrame(pair[1], encodeJSON(["jsonrpc": "2.0", "method": "stopNative", "id": -1,
                                                  "params": ["nativeCall": stop.call, "after": 1]])!))
  }

  private func withRepair(_ kind: AppOwnership.IdleKind = .repair, pid: pid_t = 20, observing: Bool = false,
                          _ body: (AppRequest) throws -> Void) throws {
    let prior = AppRequest(engine: engine, connection: peer, params: [:], paired: false)
    try prior.include(pid)
    prior.park(peer, pid: pid, kind: kind, drain: sendStop)
    _ = prior.finish()
    let request = AppRequest(engine: engine, connection: owner,
                             params: ["method": observing ? "get_app_state" : "click"], paired: false)
    defer { _ = request.finish() }
    try request.include(10)
    try NativeStop.$current.withValue(stop) {
      try AppRequest.$current.withValue(request) {
        try NativeStop.check()
        try body(request)
        XCTAssertTrue(stop.requested)
      }
    }
  }

  func testHelperDrainStopsFocusWriteWithoutClaimingAnAttempt() throws {
    try withRepair { request in
      let effects = InputEffects()
      XCTAssertThrowsError(try InputEffects.preparing(.focus, effects: effects) {
        gatedWrite(field, kAXFocusedAttribute, kCFBooleanTrue)
      }) { XCTAssertEqual(($0 as? EngineError)?.errorName, "nativeStopRequested") }
      XCTAssertEqual(request.submissions, 0)
      XCTAssertTrue(effects.reached.isEmpty)
    }
    let next = AppRequest(engine: engine, connection: peer, params: [:], paired: false)
    defer { _ = next.finish() }
    try next.include(10)
    try next.include(20)
  }

  func testHelperDrainVetoesEvenAToleratedActionAndKeepsEarlierEffects() throws {
    try withRepair { request in
      var meta = InputMeta(ExecutionContext(connection: owner, receivedAt: 0, hidIdleMs: 0, deadline: 0, lineage: nil))
      meta.posting { request.allowsPost(to: 10) }
      XCTAssertThrowsError(try deliverAction(kAXPressAction, tolerates: { _ in true },
                                            perform: { gatedPerform(self.field, $0) }, meta: &meta)) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "nativeStopRequested")
      }
      XCTAssertEqual(request.veto?.errorName, "nativeStopRequested")
      XCTAssertEqual(request.submissions, 1)
      XCTAssertEqual(owner.inputsPosted, 1)
      XCTAssertEqual(meta.effects.reached, [.input])
    }
  }

  func testVetoedPressCannotTriggerMenuConfirmationOrWindowRepair() throws {
    try withRepair { _ in
      let error = gatedPerform(field, kAXPressAction)
      XCTAssertNotEqual(error, .success)
      XCTAssertFalse(menuItemAmbiguousErrors.contains(error))
      XCTAssertFalse(showMenuSent(error))
    }
  }

  func testLeafStopDoesNotReplaceAPrimaryFailure() throws {
    try withRepair { request in
      let primary = EngineError(name: "eventCreationFailed", "Earlier failure")
      XCTAssertFalse(request.allowsMutation(of: field))
      XCTAssertEqual(request.failure(primary, input: true, receivedAt: 0).errorName, primary.errorName)
    }
  }

  func testStopWhileDrainingMenuRepairDoesNotStartEnablement() throws {
    try withRepair(.menuRepair, pid: 10, observing: true) { _ in
      let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false },
                                    write: { _, _ in XCTFail("unexpected write"); return .failure }, current: { true })
      let result = engine.webAccessibility.enableReporting(pid: 10, launched: nil, connection: owner.id, access: access)
      XCTAssertNil(result.write)
    }
  }

  func testStopDuringEnablementAdmissionDoesNotRollBackAnUnsentWrite() throws {
    try withRepair(observing: true) { request in
      let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false }, write: { _, on in
        guard on else { XCTFail("nothing to roll back"); return .success }
        guard request.allowsMutation(of: self.field) else { return .cannotComplete }
        return .failure
      }, current: { true })
      let result = engine.webAccessibility.enableReporting(pid: 10, launched: nil, connection: owner.id, access: access)
      XCTAssertNil(result.write)
      XCTAssertNil(engine.webAccessibility.lastEnablementAttempt(pid: 10, launched: nil))
      XCTAssertEqual(request.submissions, 0)
    }
  }

  func testOwedEnablementResetCanProceedAfterStop() throws {
    try withRepair { request in
      XCTAssertTrue(request.allowsMutation(of: field, restoringEnablement: true))
      XCTAssertEqual(request.submissions, 1)
      XCTAssertFalse(request.allowsMutation(of: field))
      XCTAssertEqual(request.submissions, 1)
    }
  }

  func testOwedEnablementResetStillNeedsOwnership() throws {
    let busy = AppRequest(engine: engine, connection: peer, params: [:], paired: false)
    defer { _ = busy.finish() }
    try busy.include(20)
    let request = AppRequest(engine: engine, connection: owner, params: [:], paired: false)
    defer { _ = request.finish() }
    try request.include(10)
    sendStop()
    NativeStop.$current.withValue(stop) {
      XCTAssertFalse(request.allowsMutation(of: field, restoringEnablement: true))
      XCTAssertEqual(request.veto?.errorName, "inputBusy")
      XCTAssertEqual(request.submissions, 0)
    }
  }

  func testFailedRollbackAfterStopLeavesCleanupUnconfirmed() {
    var writes = [Bool]()
    let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false }, write: { _, on in
      writes.append(on)
      if on { self.sendStop() }
      return .failure
    }, current: { true })
    let web = WebAccessibility(schedule: { _, _ in }, releaseFailed: { _ in })
    NativeStop.$current.withValue(stop) {
      let result = web.enableReporting(pid: 10, launched: nil, connection: owner.id, access: access)
      XCTAssertEqual(result.write, .failure)
      XCTAssertEqual(writes, [true, false])
      XCTAssertFalse(stop.cleanup.confirmed)
    }
  }

  func testStopDuringJoinedWindowReadForbidsANewHoldButNotPriorCleanup() throws {
    let seam = GuardSeam(frontmost: 90)
    let activation = FakeActivation(pid: 10, window: field, windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                                    windowID: 41, system: seam.system)
    try activation.activate()
    let holds = seam.holds
    seam.onUserWindowRead = sendStop
    try NativeStop.$current.withValue(stop) {
      XCTAssertThrowsError(try activation.deliver(ranBy: nil) { XCTFail("delivery after stop") }) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "nativeStopRequested")
      }
      XCTAssertTrue(stop.requested)
      XCTAssertEqual(seam.holds, holds)
      XCTAssertTrue(activation.deactivate())
      XCTAssertEqual(seam.posts.last?.kind, .appKit(2))
      XCTAssertEqual(seam.releases, holds)
    }
  }
}
