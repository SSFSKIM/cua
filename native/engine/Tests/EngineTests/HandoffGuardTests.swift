import AppKit
import XCTest
@testable import Engine

// Two controllers, a shared panel service and the person's app. The clock, process
// table, focus release and enablement are synthetic; the request and guards are real.
final class HandoffGuardTests: XCTestCase {
  private let writer = ConnectionState(id: 1, fd: -1)
  private let reader = ConnectionState(id: 2, fd: -1)
  private let seam = GuardSeam(frontmost: 20, reactivationTakesFront: true)
  private let engine = Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
                              intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                              readProcess: { AppProcess(pid: $0, start: 100) }, processPath: { _ in nil })

  @discardableResult
  private func run(_ who: ConnectionState, pid: pid_t = 10, observing: Bool = true, from observation: PendingResponse? = nil,
                   helpers: Set<pid_t>? = nil, _ work: @escaping (AppRequest) throws -> Void) throws -> PendingResponse? {
    let name = "Fixture\(pid)"
    engine.apps.cache.store(name, ResolvedApp(appPath: "/\(name).app", bundleIdentifier: nil, displayName: name,
                                             running: nil, process: AppProcess(pid: pid, start: 100)))
    var params: [String: Any] = ["method": observing ? "get_app_state" : "press_key", "args": ["app": name]]
    params["lineage"] = observation?.result["lineage"]
    params["observedRevision"] = observation?.result["revision"]
    let result = try engine.execute(params, who, unixMilliseconds()) { _, _, _, target in
      let request = try XCTUnwrap(AppRequest.current)
      if !observing { try work(request); return [:] }
      let app = try XCTUnwrap(target)
      let lineage = who.lineages[app.key] ?? Lineage(observedStart: 100)
      who.lineages[app.key] = lineage
      let settled = observationSettles(opened: false, armed: false, forced: false).contains(.afterAction)
      try work(request)
      try request.observed(app: app, lineage: lineage, settled: settled, helpers: helpers)
      lineage.commit(Revision())
      return PendingResponse(result: ["lineage": lineage.id, "revision": lineage.revision], onEncoded: {})
    }
    guard let response = result as? PendingResponse else { return nil }
    XCTAssertTrue(writeResponse(id: 1, outcome: .success(response), write: { _ in true }))
    return response
  }

  private func menuPress() throws {
    try run(writer, observing: false) { [self] request in
      // The press ends its menu span before the guard starts. The reusable
      // span object outlives that particular activation on the connection.
      writer.recordMenu(AXUIElementCreateApplication(10), app: try XCTUnwrap(request.target).key, release: { true })
      request.note("input")
      writer.endMenuInteraction()
      writer.afterAction.watchAfterMenuPress(user: 20, pid: 10, pressBegan: seam.clock, cursorAtPress: nil, system: seam.system)
    }
  }

  private func steal() {
    seam.frontmost = 10
    seam.advance(15)
  }

  func testObservationAtEitherEndKeepsTheGuardUntilAnAdmittedAction() throws {
    try menuPress()
    let fresh = try run(reader) { [self] _ in steal() }
    try run(reader, pid: 20) { [self] _ in steal() }
    XCTAssertEqual(seam.reactivated, [20, 20])
    try run(reader, observing: false, from: fresh) { [self] _ in steal() }
    XCTAssertEqual(seam.reactivated, [20, 20], "the successor's action must not be undone")
  }

  private func duringPaste(_ work: @escaping () throws -> Void) throws {
    try run(writer, observing: false) { [self] _ in
      let activation = FakeActivation(pid: 10, window: AXUIElementCreateApplication(10),
        windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860), windowID: 41, system: seam.system)
      try activation.activate()
      let repair = RepairWindow()
      defer { repair.ended(); _ = activation.deactivate() }
      _ = try activation.deliver(watches: writer.afterAction, repairWindow: repair, ranBy: activation) {
        repair.posted(at: seam.clock)
      }
      // A multi-line paste can keep posting long after a click's repair window.
      seam.advance(deliveryRepairWindowMs + 20)
      try work()
    }
  }

  func testPassiveReadCannotEndTheGuardBetweenPasteLines() throws {
    try duringPaste { [self] in
      try run(reader, pid: 20) { [self] _ in steal() }
      XCTAssertEqual(seam.reactivated, [20])
      try run(reader, pid: 20, observing: false) { [self] _ in steal() }
      XCTAssertEqual(seam.reactivated, [20], "a conflicting mutation must still join the guard")
    }
  }

  func testPasteGuardCanStartDuringAPassiveReadOfThePersonsApp() throws {
    try run(reader, pid: 20) { [self] _ in
      try duringPaste { [self] in steal() }
    }
    XCTAssertEqual(seam.reactivated, [20])
  }

  func testAlreadyObservingThePersonDoesNotRejectANewGuard() throws {
    try run(reader, pid: 20) { [self] _ in
      try menuPress()
      steal()
    }
    XCTAssertEqual(seam.reactivated, [20])
    try run(reader, pid: 20, observing: false) { [self] _ in steal() }
    XCTAssertEqual(seam.reactivated, [20])
  }

  func testCloseDoesNotMakeAPassiveObservationEndTheGuard() throws {
    try menuPress()
    engine.closedWatches.adopt(writer.afterAction)
    try run(reader) { [self] _ in steal() }
    XCTAssertEqual(seam.reactivated, [20])
    seam.advance(menuPressRepairWindowMs)
    XCTAssertEqual(engine.closedWatches.count, 0)
  }

  func testEnablementRetiresTheGuardBeforeTheWrite() throws {
    try menuPress()
    try run(reader) { [self] _ in
      let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false },
                                    write: { [self] _, _ in steal(); return .success }, current: { true })
      _ = engine.webAccessibility.enable(pid: 10, launched: nil, connection: reader.id, access: access)
    }
    XCTAssertEqual(seam.reactivated, [])
  }

  private func holdPanel(release: @escaping () -> Void) throws {
    try run(writer, observing: false) { [self] request in
      try request.include(30)
      request.note("focus")
      writer.focusHeld.add(30) { release(); return true }
    }
  }

  func testLatePanelDrainRejectsEvenASettledReadAndRequiresFreshInputProof() throws {
    var focus = "held"
    try holdPanel { focus = "released" }
    XCTAssertThrowsError(try run(reader) { request in
      XCTAssertTrue(request.requiresSettle, "the primary already settled")
      XCTAssertEqual(focus, "held")
      try request.include(30)
    }) { XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer") }
    XCTAssertEqual(focus, "released")
    XCTAssertThrowsError(try run(reader, observing: false) { _ in XCTFail("no stale input") })
    let fresh = try run(reader) { request in
      XCTAssertTrue(request.requiresSettle)
      XCTAssertEqual(focus, "released")
      try request.include(30)
    }
    try run(reader, observing: false, from: fresh) { try $0.include(30) }
  }

  func testLeaseFinishedByCloseDuringTheReadStillRequiresAFreshObservation() throws {
    try holdPanel {}
    XCTAssertThrowsError(try run(reader) { [self] request in
      XCTAssertTrue(writer.focusHeld.releaseAll())
      try request.include(30)
    }) { XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer") }
    try run(reader) { try $0.include(30) }
  }

  func testAReleaseOutsideTheRequestCannotLeaveTheOldProofUsable() throws {
    let before = try run(reader) { _ in }
    // Joining an existing activation can park a share without posting.
    try run(writer, pid: 40, observing: false) { [self] request in
      try request.include(30)
      writer.focusHeld.add(30) { true }
    }
    XCTAssertThrowsError(try run(reader) { [self] request in
      XCTAssertTrue(writer.focusHeld.releaseAll())
      try request.include(30)
    })
    XCTAssertThrowsError(try run(reader, observing: false, from: before) { _ in XCTFail("admitted with a pre-release proof") }) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer")
    }
    let fresh = try run(reader) { try $0.include(30) }
    try run(reader, observing: false, from: fresh) { try $0.include(30) }
  }

  func testPreviousPanelNowHeldForAnotherAppIsNotDrainedOnSpeculation() throws {
    try run(reader) { try $0.include(30) }
    var releases = 0
    try run(writer, pid: 40, observing: false) { [self] request in
      try request.include(30)
      request.note("focus")
      writer.focusHeld.add(30) { releases += 1; return true }
    }
    try run(reader, helpers: []) { _ in }
    XCTAssertEqual(releases, 0)
    XCTAssertTrue(writer.focusHeld.releaseAll())
    XCTAssertEqual(releases, 1)
  }

  func testPreclaimIsNotAReceiptForAPanelThatDisappeared() throws {
    try run(reader) { try $0.include(30) }
    try holdPanel {}
    let fresh = try run(reader, helpers: []) { _ in }
    XCTAssertThrowsError(try run(reader, observing: false, from: fresh) { try $0.include(30) }) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer")
    }
  }

  func testKnownPanelIsDrainedBeforeSettle() throws {
    try run(reader) { try $0.include(30) }
    var focus = "held"
    try holdPanel { focus = "released" }
    let fresh = try run(reader) { request in
      XCTAssertEqual(focus, "released", "the previous observation already identified this service")
      try request.include(30)
    }
    try run(reader, observing: false, from: fresh) { try $0.include(30) }
  }
}
