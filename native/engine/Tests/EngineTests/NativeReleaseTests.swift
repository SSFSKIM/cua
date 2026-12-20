import AppKit
import Darwin
import XCTest
@testable import Engine

// Real tagged request accounting, activation registry and serial engine receipts.
// All posts, timers and activation/enablement reads use synthetic systems.
final class NativeReleaseTests: XCTestCase {
  private var pair = [Int32](repeating: -1, count: 2)
  private let app: pid_t = 990_001, panel: pid_t = 990_002, person: pid_t = 990_003
  private let engine = Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
                              intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                              readProcess: { AppProcess(pid: $0, start: 1) }, processPath: { _ in nil })
  private var connection: ConnectionState!
  private var id = 0, call = ""

  override func setUpWithError() throws {
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
    connection = ConnectionState(id: 1, fd: pair[0])
  }

  override func tearDown() {
    for fd in pair where fd >= 0 { close(fd) }
  }

  private func invoke(_ work: () throws -> Void = {}) throws {
    id += 1
    call = UUID().uuidString.lowercased()
    let request = Request(id: id, method: "execute", params: ["method": "click", "nativeCall": call])
    _ = try connection.nativeExecute(request) {
      try work()
      return [String: Any]()
    }
  }

  private func receipt(stop: Bool = false) throws -> Bool? {
    let request = stop ? Request(id: -id, method: "stopNative", params: ["nativeCall": call, "after": id])
                       : Request(id: id + 1, method: "endTask", params: [:])
    let answer = try engine.handle(request, on: connection, receivedAt: 0).result.get()
    return (answer as? [String: Any])?["cleanupConfirmed"] as? Bool
  }

  func testEndTaskDrainsBothHoldsAndCannotForgetAnEarlierFailure() throws {
    var menu = 0, focus = 0
    try invoke {
      connection.menuSpan.hold(app: "app") { menu += 1; return false }
      connection.focusHold.hold(app: "app") { focus += 1; return true }
    }
    try invoke()
    XCTAssertEqual(try receipt(stop: true), true)
    XCTAssertEqual(menu + focus, 0)
    XCTAssertEqual(try receipt(), false)
    XCTAssertEqual(menu, 1)
    XCTAssertEqual(focus, 1)
    XCTAssertEqual(try receipt(), false)
    XCTAssertEqual(menu + focus, 2)
  }

  func testIdleLapseAfterReplySurvivesReplacementWithoutPoisoningTheNextStop() throws {
    try invoke { connection.menuSpan.hold(app: "app") { false } }
    connection.menuSpan.retire(serial: connection.menuSpan.serial)
    try invoke()
    XCTAssertEqual(try receipt(stop: true), true)
    XCTAssertEqual(try receipt(), false)
  }

  func testHandoffCannotLoseAFailedReleaseThatBypassesTheFocusSpan() throws {
    var releases = 0
    try invoke {
      let writer = AppRequest(engine: engine, connection: connection, params: ["method": "press_key"], paired: false)
      defer { _ = writer.finish() }
      try writer.include(panel)
      AppRequest.$current.withValue(writer) {
        let held = connection.focusHeld
        held.add(panel) { releases += 1; return false }
        connection.focusHold.hold(app: "app") { held.releaseAll() }
      }
    }
    try invoke()
    let peer = AppRequest(engine: engine, connection: ConnectionState(id: 2, fd: -1), params: ["method": "get_app_state"], paired: false)
    try peer.include(panel)
    _ = peer.finish()
    XCTAssertEqual(releases, 1)
    XCTAssertEqual(try receipt(), false)
    XCTAssertEqual(releases, 1)
  }

  func testLateRepairRefusalSurvivesReplacement() throws {
    let seam = GuardSeam(frontmost: person, reactivates: false)
    try invoke {
      connection.afterAction.watchAfterMenuPress(user: person, pid: app, pressBegan: 0, cursorAtPress: nil, system: seam.system)
    }
    try invoke()
    seam.frontmost = app
    seam.advance(activationGuardSampleMs)
    XCTAssertEqual(seam.reactivated, [person])
    seam.frontmost = 42
    seam.advance(activationGuardSampleMs)
    XCTAssertEqual(try receipt(), false)
  }

  func testEndTaskWaitsForTheMenuGuardAndForAnEarlierQueuedScreenRelease() throws {
    let release = DispatchSemaphore(value: 0)
    let start = DispatchSemaphore(value: 0)
    let done = DispatchSemaphore(value: 0)
    var system = seam.system
    system.schedule = { _, tick in
      DispatchQueue.global().async {
        guard start.wait(timeout: .now() + 1) == .success else { return }
        // A third app legitimately ends this menu guard.
        tick()
        release.signal()
      }
    }
    system.frontmost = { 42 }
    try invoke {
      connection.afterAction.watchAfterMenuPress(user: person, pid: app, pressBegan: 0, cursorAtPress: nil, system: system)
      connection.focusHold.hold(app: "app") { start.signal(); return true }
      let queue = ScreenUpdateReleases(label: "test.release")
      let finish = queue.hold {
        {
          guard release.wait(timeout: .now() + 1) == .success else { return }
          done.signal()
        }
      }
      finish()
    }
    try invoke()
    XCTAssertEqual(try receipt(), true)
    XCTAssertEqual(done.wait(timeout: .now()), .success)
    XCTAssertFalse(connection.afterAction.watching)
  }

  func testAnotherConnectionRetainingEnablementDoesNotOweAReset() throws {
    var writes = [Bool]()
    let launched = Date(timeIntervalSince1970: 1)
    let access = EnablementAccess(listed: { ["AXEnhancedUserInterface"] }, readRole: {}, read: { _ in false },
                                  write: { _, on in writes.append(on); return .success }, current: { true })
    try invoke {
      _ = engine.webAccessibility.enable(pid: app, launched: launched, connection: connection.id, access: access)
      engine.webAccessibility.noteActivity(pid: app, launched: launched, connection: 2)
    }
    XCTAssertEqual(try receipt(), true)
    XCTAssertEqual(writes, [true])
    engine.webAccessibility.release(connection: 2, immediately: true)
    XCTAssertEqual(writes, [true, false])
  }

  func testEndTaskCannotConfirmAFailedWebReset() throws {
    var writes = [Bool]()
    let access = EnablementAccess(listed: { ["AXEnhancedUserInterface"] }, readRole: {}, read: { _ in false },
                                  write: { _, on in writes.append(on); return on ? .success : .failure }, current: { true })
    try invoke {
      _ = engine.webAccessibility.enable(pid: app, launched: Date(timeIntervalSince1970: 1), connection: connection.id, access: access)
    }
    XCTAssertEqual(try receipt(), false)
    XCTAssertEqual(writes, [true, false])
  }

  private let seam = GuardSeam(frontmost: 990_003)
  private func activation(_ pid: pid_t) -> FakeActivation {
    seam.activationPoint = CGPoint(x: -1, y: 1441)
    return FakeActivation(pid: pid, window: Engine.element(1), windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                          windowID: 41, system: seam.system)
  }

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: connection, receivedAt: 0, hidIdleMs: 0, deadline: 1000, lineage: nil))
  }

  private func focus(_ pid: pid_t) throws {
    var input = meta()
    try holdFocus(app: "app", pid: pid, connection: connection, activations: engine.heldActivations,
                  activation: { self.activation(pid) }, beforeActivating: {}, meta: &input)
  }

  private func pointer(_ expected: ActivationJoin) throws {
    var input = meta()
    let release = try engine.heldActivations.acquire(pid: app, holder: ActivationHolder(connection: connection.id), pointer: PointerHold(),
                                                     beforeActivating: {}, make: { self.activation(self.app) }, meta: &input)
    XCTAssertEqual(input.activationJoin, expected)
    XCTAssertTrue(release())
  }

  private var withdrawals: [pid_t] { seam.posts.filter { $0.kind == .appKit(2) }.map(\.pid) }

  func testRearmTransfersTheSurvivingShareButNotAnUnrelatedPanel() throws {
    try invoke { try focus(app); try focus(panel) }
    try invoke { try pointer(.rearmed) }
    XCTAssertEqual(withdrawals, [app])
    XCTAssertEqual(try receipt(stop: true), true)
    XCTAssertEqual(withdrawals, [app, app])
    XCTAssertFalse(connection.focusHeld.contains(app))
    XCTAssertTrue(connection.focusHeld.contains(panel))
    XCTAssertEqual(try receipt(), true)
    XCTAssertEqual(withdrawals, [app, app, panel])
  }

  func testStaleReplacementTransfersBothMenuAndFocusShares() throws {
    try invoke {
      try focus(app)
      var input = meta()
      try recordHeldMenu(Engine.element(2), app: "app", pid: app, connection: connection, activations: engine.heldActivations,
                         activation: { self.activation(self.app) }, beforeActivating: {}, meta: &input)
    }
    engine.heldActivations.realActivationChanged(app)
    try invoke { try pointer(.replacedSpent) }
    XCTAssertEqual(try receipt(stop: true), true)
    XCTAssertEqual(withdrawals, [app])
    XCTAssertNil(connection.menuSpan.app)
    XCTAssertNil(connection.focusHold.app)
  }

  func testRefreshingOrAddingAHelperDoesNotAdoptTheEarlierProcesses() throws {
    try invoke { try focus(app) }
    try invoke { try focus(panel) }
    XCTAssertEqual(try receipt(stop: true), true)
    XCTAssertEqual(withdrawals, [panel])
    try invoke { try focus(panel) }
    engine.heldActivations.realActivationChanged(panel)
    try invoke { try focus(panel) }
    XCTAssertEqual(try receipt(stop: true), true)
    XCTAssertEqual(withdrawals, [panel, panel])
    XCTAssertEqual(try receipt(), true)
    XCTAssertEqual(withdrawals, [panel, panel, app])
  }
}
