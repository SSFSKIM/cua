import ApplicationServices
import XCTest
@testable import Engine

// Synthetic process generations and opaque AX tokens only. Exercise the same
// request reservation and leaf veto as execute, without dispatching any input.
final class AdmissionBoundaryTests: XCTestCase {
  private let application = AXUIElementCreateApplication(70_100)
  private let field = AXUIElementCreateApplication(70_101)
  private let app = ResolvedApp(appPath: "/Synthetic.app", bundleIdentifier: nil, displayName: "Synthetic",
                                running: nil, process: AppProcess(pid: 10, start: 100))
  private let safari = ResolvedApp(appPath: "/Safari.app", bundleIdentifier: "com.apple.Safari", displayName: "Safari",
                             running: nil, process: AppProcess(pid: 10, start: 100))
  private var focused: AXUIElement?
  private var focusError: AXError?
  private var actual: pid_t? = 10
  private var kind = OwningProcessKind.prohibited
  private let a = ConnectionState(id: 1, fd: -1)
  private let b = ConnectionState(id: 2, fd: -1)

  private func engine(spi: Bool = true, configure: (inout KeyTargetReads) -> Void = { _ in }) -> Engine {
    var reads = KeyTargetReads(focused: { [unowned self] _ in
      if let focusError { return try KeyTargetReads.keyboardFocus((nil, focusError)) }
      return focused
    }, parent: { _, _ in nil }, publicPid: { _ in 10 }, actualPid: { [unowned self] _ in actual },
       kind: { [unowned self] in $0 == 10 ? .application : kind },
       isSafari: { $0 == 10 }, setMessagingTimeout: { _, _ in .success }, refuseForbidden: { _ in })
    if !spi { reads.actualPid = nil }
    configure(&reads)
    return Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
                  intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                  cursorEnabled: false, keyTargetReads: reads,
                  readProcess: { AppProcess(pid: $0, start: Int64($0) * 10) }, processPath: { _ in nil })
  }

  private func request(_ engine: Engine, _ who: ConnectionState) -> AppRequest {
    AppRequest(engine: engine, connection: who, params: ["method": "press_key"], paired: false)
  }

  private func withApp(_ engine: Engine, target: ResolvedApp? = nil, _ body: (ExecutionContext) throws -> Void) throws {
    let active = request(engine, a)
    defer { _ = active.finish() }
    try active.admit(target ?? app)
    try AppRequest.$current.withValue(active) {
      try body(ExecutionContext(connection: a, receivedAt: 1, hidIdleMs: 0, deadline: unixMilliseconds() + 60_000, lineage: nil))
    }
  }

  private func refused<T>(_ name: String, _ operation: @autoclosure () throws -> T, line: UInt = #line) {
    XCTAssertThrowsError(try operation(), line: line) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, name, line: line)
    }
  }

  func testFailedOrMalformedFocusCannotAuthorizeAnAppKey() throws {
    let engine = engine()
    try withApp(engine) { context in
      for error in [AXError.cannotComplete, .invalidUIElement, .attributeUnsupported, .success] {
        focusError = error
        refused("appChangedByPeer", try engine.earlyKeyTarget(application, pid: 10, app: app, context: context))
        refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: app, context: context))
      }
      focusError = .noValue
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: app, context: context).pid, 10)
    }
  }

  func testMissingOrUnclassifiedServingProcessIsNotEvidenceForThePublicPID() throws {
    focused = field
    for spi in [false, true] {
      let engine = engine(spi: spi)
      try withApp(engine) { context in
        actual = 20
        kind = .unknown
        refused("appChangedByPeer", try engine.earlyKeyTarget(application, pid: 10, app: app, context: context))
        actual = nil
        refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: app, context: context))
      }
    }
  }

  // Safari's focused field and web area report Safari publicly but are served by a
  // WebContent process that NSRunningApplication does not classify. The enclosing
  // native group is served by Safari itself. The app and renderer must both be held.
  func testSafariWebContentUsesTheAppWhileReservingBothProcesses() throws {
    let webArea = AXUIElementCreateApplication(70_102)
    focused = field
    kind = .unknown
    let engine = engine { reads in
      reads.isWebContent = { $0 == 20 }
      reads.actualPid = { [self] item in CFEqual(item, application) ? 10 : 20 }
      reads.parent = { [self] item, _ in CFEqual(item, field) ? webArea : application }
    }
    try withApp(engine, target: safari) { context in
      XCTAssertEqual(try engine.earlyKeyTarget(application, pid: 10, app: safari, context: context), 10)
      let peer = request(engine, b)
      defer { _ = peer.finish() }
      refused("inputBusy", try peer.include(10))
      refused("inputBusy", try peer.include(20))
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: safari, context: context).pid, 10)
    }
  }

  func testAnAppParentAloneCannotVouchForAnUnknownService() throws {
    focused = field
    actual = 20
    kind = .unknown
    let other = AXUIElementCreateApplication(70_103)
    var verified = false
    var signedHost = true
    var parent: AXUIElement? = application
    var otherOwner: pid_t? = 30
    var clock = 0.0
    let engine = engine { reads in
      reads.isWebContent = { $0 == 20 && verified }
      reads.isSafari = { $0 == 10 && signedHost }
      reads.parent = { [self] item, _ in
        clock += 1
        return CFEqual(item, field) ? parent : application
      }
      reads.actualPid = { [self] item in
        if CFEqual(item, application) { return 10 }
        return CFEqual(item, other) ? otherOwner : actual
      }
      reads.now = { clock }
    }
    try withApp(engine, target: safari) { context in
      func rejected() {
        refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: safari, context: context))
      }
      rejected() // unverified service even though parent belongs to Safari
      verified = true
      signedHost = false
      rejected() // a matching bundle id cannot stand in for Apple's signature
      signedHost = true
      parent = nil
      rejected()
      parent = other
      rejected() // a third, unreserved process in the chain
      otherOwner = nil
      rejected()
      parent = field
      rejected() // cyclic or unresponsive chain
      XCTAssertLessThanOrEqual(clock, keyTargetWalkBudgetMs + 5)
      kind = .prohibited
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: safari, context: context).pid, 20)
    }
    kind = .unknown
    parent = application
    try withApp(engine) { context in
      refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: app, context: context))
    }
  }

  // #745: the press starts immediately after a coordinate click. The field
  // gains focus while WebContent's ownership is being checked. The same
  // change during the key proof itself must still withhold the keys.
  func testSafariClickFinishesItsFocusMoveBeforeKeyAdmission() throws {
    let page = AXUIElementCreateApplication(70_125)
    let other = AXUIElementCreateApplication(70_126)
    var clock = 0.0
    var changed = false
    func focus() -> AXUIElement { changed ? other : clock < 6 ? page : field }
    kind = .unknown
    let engine = engine { reads in
      reads.focused = { _ in focus() }
      reads.now = { clock }
      reads.isWebContent = { _ in clock += 8; return true }
      reads.actualPid = { [self] item in CFEqual(item, application) ? 10 : 20 }
      reads.parent = { [self] _, _ in application }
    }
    waitForSafariEditor(field, focus: focus, isPage: { CFEqual($0, page) }, left: { 50 - clock }, sleep: { clock += $0 })
    XCTAssertGreaterThanOrEqual(clock, 6)
    XCTAssertLessThan(clock, 12)
    try withApp(engine, target: safari) { context in
      XCTAssertEqual(try engine.earlyKeyTarget(application, pid: 10, app: safari, context: context), 10)
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: safari, context: context).pid, 10)
      changed = true
      refused("appChangedByPeer", try AppRequest.current?.checkWebFocusBeforeFirstKey?())
    }
  }

  func testSafariClickDoesNotWaitOnAnEditorOrFollowAnotherFocus() {
    let page = AXUIElementCreateApplication(70_125)
    let other = AXUIElementCreateApplication(70_126)
    for initial in [field, other, nil] {
      var remaining = 50.0
      waitForSafariEditor(field, focus: { initial }, isPage: { CFEqual($0, page) }, left: { remaining },
                          sleep: { _ in remaining = 0; XCTFail("no delayed page focus") })
    }
    var reads = 0
    var clock = 0.0
    waitForSafariEditor(field, focus: { reads += 1; return reads == 1 ? page : other }, isPage: { _ in true },
                        left: { 50 - clock }, sleep: { clock += $0 })
    XCTAssertEqual(reads, 2, "a different element ends the wait, including another page")
  }

  func testSafariClickWaitBoundsReadsAndStopsWhenItsBudgetCloses() {
    let page = AXUIElementCreateApplication(70_125)
    var clock = 0.0
    var reads = 0
    waitForSafariEditor(field, focus: { reads += 1; return page }, isPage: { _ in true }, left: { 11 - clock },
                        sleep: { clock += $0 })
    XCTAssertEqual(clock, 11)
    XCTAssertEqual(reads, 3)
    var left = 50.0
    waitForSafariEditor(field, focus: { left = 0; return page }, isPage: { _ in XCTFail("stopped"); return false },
                        left: { left }, sleep: { _ in XCTFail("stopped") })
    waitForSafariEditor(field, focus: { XCTFail("deadline expired"); return page }, isPage: { _ in false },
                        left: { 0 }, sleep: { _ in XCTFail("deadline expired") })
  }

  private func webReads() -> KeyTargetReads {
    var reads = engine().keyTargetReads
    reads.isWebContent = { $0 == 20 }
    reads.actualPid = { [self] item in CFEqual(item, application) ? 10 : 20 }
    return reads
  }

  func testSafariFocusRecheckUsesOnlyTheWalkTimeLeftAndRestoresTheTimeout() throws {
    var reads = webReads()
    var clock = 0.0
    var timeout = elementMessagingTimeout
    var observed: [Float] = []
    var elapsed = 175.0
    var focusMs = 0.0
    reads.now = { clock }
    reads.parent = { [self] _, _ in clock += elapsed; return application }
    reads.setMessagingTimeout = { [self] item, seconds in
      XCTAssertTrue(CFEqual(item, application))
      timeout = seconds
      return .success
    }
    reads.focused = { [self] _ in
      observed.append(timeout)
      clock += focusMs
      if let focusError { return try KeyTargetReads.keyboardFocus((nil, focusError)) }
      return field
    }
    func check() throws -> Bool {
      try reads.webContentBelongsToApp(field, application: application, renderer: 20, app: 10, deadline: unixMilliseconds() + 60_000)
    }
    XCTAssertTrue(try check())
    XCTAssertEqual(observed, [0.075])
    XCTAssertEqual(timeout, elementMessagingTimeout)
    elapsed = 245
    focusError = .cannotComplete
    refused("appChangedByPeer", try check())
    XCTAssertEqual(observed, [0.075, 0.05])
    XCTAssertEqual(timeout, elementMessagingTimeout)
    elapsed = 250
    XCTAssertFalse(try check())
    XCTAssertEqual(observed.count, 2)
    focusError = nil
    elapsed = 245
    focusMs = 6
    XCTAssertFalse(try check(), "an answer within AX's 50 ms floor can still miss the walk cutoff")
    XCTAssertEqual(observed.count, 3)
    XCTAssertEqual(timeout, elementMessagingTimeout)
    elapsed = 10
    reads.setMessagingTimeout = { _, _ in .cannotComplete }
    XCTAssertFalse(try check())
    XCTAssertEqual(observed.count, 3)
  }

  func testSafariFocusRecheckHonorsAStopDuringEitherRead() throws {
    for stopInParent in [true, false] {
      let stop = NativeStop(call: "fixture", after: 1, fd: -1)
      var reads = webReads()
      reads.parent = { [self] _, _ in
        if stopInParent { stop.stop(on: a) }
        return application
      }
      reads.focused = { [self] _ in
        XCTAssertFalse(stopInParent, "a stop during ancestry must prevent the focus read")
        stop.stop(on: a)
        return field
      }
      try NativeStop.$current.withValue(stop) {
        refused("nativeStopRequested", try reads.webContentBelongsToApp(field, application: application, renderer: 20,
                                                                        app: 10, deadline: unixMilliseconds() + 60_000))
      }
    }
  }

  func testSafariFocusAndServingIdentityMustSurviveTheWalk() throws {
    kind = .unknown
    let other = AXUIElementCreateApplication(70_104)
    var change: () -> Void = {}
    let engine = engine { reads in
      reads.isWebContent = { $0 == 20 }
      reads.parent = { [self] _, _ in change(); return application }
      reads.actualPid = { [self] item in CFEqual(item, application) ? 10 : actual }
    }
    try withApp(engine, target: safari) { context in
      for move: () -> Void in [{ self.focused = other }, { self.actual = 30 }, { self.focused = nil }] {
        focused = field
        actual = 20
        change = move
        refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: safari, context: context))
      }
      XCTAssertEqual(AppRequest.current?.submissions, 0)
    }
  }

  func testSafariCannotBypassAForbiddenOrReservedRenderer() throws {
    focused = field
    kind = .unknown
    var forbidden = true
    let engine = engine { reads in
      reads.isWebContent = { _ in XCTFail("must refuse before classifying"); return true }
      reads.refuseForbidden = { pid in
        if pid == 20 && forbidden { throw EngineError(name: "appForbidden", "forbidden") }
      }
    }
    try withApp(engine, target: safari) { context in
      actual = 20
      refused("appForbidden", try engine.earlyKeyTarget(application, pid: 10, app: safari, context: context))
      forbidden = false
      let peer = request(engine, b)
      defer { _ = peer.finish() }
      try peer.include(20)
      refused("inputBusy", try engine.finalKeyTarget(application, pid: 10, app: safari, context: context))
    }
  }

  func testAppItselfAndNoFocusDoNotRequireThePrivateSymbol() throws {
    let engine = engine(spi: false)
    try withApp(engine) { context in
      XCTAssertEqual(try engine.earlyKeyTarget(application, pid: 10, app: app, context: context), 10)
      focused = application
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: app, context: context).pid, 10)
    }
  }

  func testAKnownPanelNeedsPositiveEvidenceOfANewDestination() throws {
    let engine = engine()
    try withApp(engine) { context in
      focused = field
      actual = 20
      XCTAssertEqual(try engine.earlyKeyTarget(application, pid: 10, app: app, context: context), 20)
      let peer = request(engine, b)
      defer { _ = peer.finish() }
      refused("inputBusy", try peer.include(20))
      focusError = .cannotComplete
      refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: app, context: context))
      focusError = .noValue
      refused("appChangedByPeer", try engine.finalKeyTarget(application, pid: 10, app: app, context: context))
      // A verified new focus after activation is different from a missing answer.
      focusError = nil
      actual = 10
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: app, context: context).pid, 10)
    }
  }

  func testObservationBecomingAWriteJoinsOnlyItsAXDestinations() throws {
    let engine = engine()
    actual = 20
    let writer = request(engine, b)
    var joined = Set<pid_t>()
    for pid: pid_t in [10, 20, 30] {
      try writer.include(pid)
      writer.park(b, pid: pid, kind: .repair) { joined.insert(pid) }
    }
    _ = writer.finish()
    let read = AppRequest(engine: engine, connection: a, params: ["method": "get_app_state"], paired: false)
    defer { _ = read.finish() }
    try read.include(30)
    try read.include(field)
    XCTAssertTrue(joined.isEmpty)
    XCTAssertTrue(read.allowsMutation(of: field))
    XCTAssertEqual(joined, [10, 20])
  }

  func testBusyHelperDoesNotArmResetForAnUnsentEnablement() throws {
    let engine = engine()
    actual = 20
    let busy = request(engine, b)
    defer { _ = busy.finish() }
    try busy.include(20)
    let read = AppRequest(engine: engine, connection: a, params: ["method": "get_app_state"], paired: false)
    defer { _ = read.finish() }
    try read.include(10)
    let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in false }, write: { _, on in
      guard on else { XCTFail("no enablement to roll back"); return .success }
      return read.allowsMutation(of: self.field) ? .success : .cannotComplete
    }, current: { true })
    let result = AppRequest.$current.withValue(read) {
      engine.webAccessibility.enableReporting(pid: 10, launched: nil, connection: a.id, access: access)
    }
    XCTAssertEqual(read.veto?.errorName, "inputBusy")
    XCTAssertNil(result.write)
    XCTAssertNil(engine.webAccessibility.lastEnablementAttempt(pid: 10, launched: nil))
  }

  func testBusyScrollAndFocusAreNotAttemptsAndCannotInvalidateAnotherController() throws {
    for scroll in [true, false] {
      let engine = engine()
      let busy = request(engine, b)
      try busy.include(20)
      actual = 20
      let effects = InputEffects()
      try withApp(engine) { _ in
        var ax = AXOps()
        ax.frame = { _ in nil }
        ax.actions = { _ in [] }
        ax.role = { _ in scroll ? kAXCellRole : kAXTextFieldRole }
        ax.isSettable = { _, _ in true }
        ax.read = { _, _ in kCFBooleanFalse }
        // The real gatedWrite must stop at the busy service, before DesktopGate.
        if scroll {
          refused("inputBusy", try positionElement(field, ax: ax, effects: effects))
        } else {
          refused("inputBusy", try focusFieldIfNeeded(field, bundleIdentifier: nil, ax: ax, effects: effects) {
            XCTFail("a veto cannot fall through to a click")
          })
        }
        XCTAssertEqual(effects.reached, [])
      }
      _ = busy.finish()
      let successor = request(engine, b)
      defer { _ = successor.finish() }
      XCTAssertNoThrow(try successor.admit(app))
    }
  }

  func testALeafVetoIsNotAPostEvenWhenTheCallReportsPossibleSuccess() throws {
    let engine = engine()
    let busy = request(engine, b)
    defer { _ = busy.finish() }
    try busy.include(20)
    actual = 20
    try withApp(engine) { context in
      var meta = InputMeta(context)
      meta.posting {
        _ = gatedWrite(field, kAXFocusedAttribute, kCFBooleanTrue)
        return true
      }
      XCTAssertTrue(meta.effects.reached.isEmpty)
      XCTAssertNil(meta.startedAt)
      XCTAssertEqual(a.inputsPosted, 0)
    }
  }

  func testAMidBatchVetoDoesNotEraseAnEarlierPost() throws {
    let engine = engine()
    let busy = request(engine, b)
    defer { _ = busy.finish() }
    try busy.include(20)
    actual = 20
    try withApp(engine) { context in
      let active = try XCTUnwrap(AppRequest.current)
      var meta = InputMeta(context)
      meta.posting {
        XCTAssertTrue(active.allowsPost(to: 10))
        XCTAssertFalse(active.allowsMutation(of: field))
        return true
      }
      XCTAssertEqual(meta.effects.reached, [.input])
      XCTAssertNotNil(meta.startedAt)
      XCTAssertEqual(a.inputsPosted, 1)
    }
    let successor = request(engine, b)
    defer { _ = successor.finish() }
    refused("appChangedByPeer", try successor.admit(app))
  }

  func testAnAttemptReturningAnAXErrorStillInvalidates() throws {
    let engine = engine()
    try withApp(engine) { _ in
      var ax = AXOps()
      ax.frame = { _ in nil }
      ax.actions = { _ in ["AXScrollToVisible"] }
      ax.perform = { _, _ in .cannotComplete }
      let effects = InputEffects()
      XCTAssertEqual(try positionElement(field, ax: ax, effects: effects), .unscrollable)
      XCTAssertEqual(effects.reached, [.scroll])
    }
    let successor = request(engine, b)
    defer { _ = successor.finish() }
    refused("appChangedByPeer", try successor.admit(app))
  }
}
