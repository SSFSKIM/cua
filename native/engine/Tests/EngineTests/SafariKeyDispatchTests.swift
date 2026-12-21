import AppKit
import XCTest
@testable import Engine

// Only opaque AX tokens, a synthetic process table and an unbound pasteboard item.
// Both original processes stay alive even when the keyboard destination changes.
final class SafariKeyDispatchTests: XCTestCase {
  private let application = AXUIElementCreateApplication(71_100)
  private let field = AXUIElementCreateApplication(71_101)
  private let other = AXUIElementCreateApplication(71_102)
  private var renderer: pid_t = 20
  private lazy var focus: AXUIElement? = field
  private let app = ResolvedApp(appPath: "/Safari.app", bundleIdentifier: "com.apple.Safari", displayName: "Safari",
                                running: nil, process: AppProcess(pid: 10, start: 100))

  private func prepared(_ method: String, run: (inout InputMeta) throws -> Void) throws {
    guard DesktopGate.closed else { throw EngineError(name: "gateOpen", "Tests require the desktop gate.") }
    let connection = ConnectionState(id: 1, fd: -1)
    let context = ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0,
                                   deadline: unixMilliseconds() + 60_000, lineage: nil)
    var reads = KeyTargetReads(focused: { [self] _ in focus }, parent: { [self] _, _ in application },
       publicPid: { _ in 10 }, actualPid: { [self] element in CFEqual(element, application) ? 10 : renderer },
       kind: { $0 == 10 ? .application : .unknown }, refuseForbidden: { _ in })
    reads.isSafari = { $0 == 10 }
    reads.isWebContent = { $0 == 20 }
    reads.setMessagingTimeout = { _, _ in .success }
    let engine = Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
                        intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                        cursorEnabled: false, keyTargetReads: reads,
                        readProcess: { AppProcess(pid: $0, start: Int64($0) * 10) }, processPath: { _ in nil })
    let request = AppRequest(engine: engine, connection: connection, params: ["method": method], paired: false)
    defer { _ = request.finish() }
    try request.admit(app)
    var meta = InputMeta(context)
    try AppRequest.$current.withValue(request) {
      XCTAssertEqual(try engine.finalKeyTarget(application, pid: 10, app: app, context: context).pid, 10)
      try run(&meta)
    }
  }

  func testRendererSwitchDuringReadbackWithholdsEvenTheFirstModifier() throws {
    try prepared("type_text") { meta in
      var events = 0
      XCTAssertThrowsError(try keyText(typedUnits("X", press: { _ in nil }), concealed: true, checkSource: { _, _ in },
        beforeUnit: { _ in self.renderer = 30 }, checkIntervention: {}, post: { _ in events += 1; return true },
        pause: {}, meta: &meta)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer") }
      XCTAssertEqual(events, 0)
      XCTAssertTrue(meta.beforeInput)
      XCTAssertNil(meta.entered)
    }
  }

  func testFocusChangeDuringSourceLookupWithholdsDownAndRestoresOnlyOwedFlags() throws {
    for afterFlags in [false, true] {
      focus = field
      try prepared("type_text") { meta in
        var events = [KeyEvent.Kind]()
        XCTAssertThrowsError(try keyText(typedUnits("X", press: { _ in nil }), concealed: true, checkSource: { _, _ in
          if !afterFlags || !events.isEmpty { self.focus = self.other }
        }, checkIntervention: {}, post: { events.append($0.kind); return true }, pause: {}, meta: &meta)) {
          XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer")
        }
        XCTAssertEqual(events, afterFlags ? [.flags, .restore] : [])
        XCTAssertNil(meta.entered)
      }
    }
  }

  func testMovedFocusInTheSameRendererWithholdsTheFirstPress() throws {
    try prepared("press_key") { meta in
      focus = other
      var events = 0
      XCTAssertThrowsError(try keyPresses([KeyPress(keyCode: 1, modifiers: [])], checkIntervention: {},
        post: { _ in events += 1; return true }, meta: &meta)) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer")
      }
      XCTAssertEqual(events, 0)
      XCTAssertNil(meta.startedAt)
    }
  }

  private final class Board: PasteboardAccess {
    var changeCount = 1
    var restored = false
    func snapshot() -> PasteboardState { PasteboardState(items: nil, changeCount: changeCount) }
    func write(_ item: NSPasteboardItem, expecting expected: Int) -> PasteboardWrite? {
      changeCount += 1
      return PasteboardWrite(own: changeCount, written: true)
    }
    func restore(_ snapshot: PasteboardSnapshot?, expecting own: Int) -> RestoreOutcome {
      restored = own == changeCount
      return restored ? .restored : .failed
    }
  }

  func testFocusLostInsideDeliveryRestoresTheBoardWithoutPasting() throws {
    try prepared("paste") { meta in
      let board = Board(), effect = PasteEffect(read: { EffectReading() })
      var entered = 0, events = 0
      XCTAssertThrowsError(try runPaste(pasteParts(typing: "fixture"), pasteboard: board, effect: effect, readTimeoutMs: 0,
        mainProbe: { $0() }, deliver: { post in self.focus = nil; post(); return nil }, checkInFlight: {},
        postPaste: { events += 1; return true }, postReturn: { events += 1; return true }, entered: &entered, meta: &meta)) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "appChangedByPeer")
      }
      XCTAssertEqual(events, 0)
      XCTAssertTrue(board.restored)
      XCTAssertTrue(meta.beforeInput)
    }
  }
}
