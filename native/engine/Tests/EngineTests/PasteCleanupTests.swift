import AppKit
import XCTest
@testable import Engine

// No connection to a pasteboard server. Only an unbound provider item and a synthetic owner.
final class PasteCleanupTests: XCTestCase {
  private final class Board: PasteboardAccess {
    var changeCount = 1
    var item: NSPasteboardItem?
    var restored = 0
    var newer = false
    var captured: PasteboardState?
    func snapshot() -> PasteboardState { captured ?? PasteboardState(items: [[PasteRepresentation(type: .string, data: Data([66]))]], changeCount: changeCount) }
    func write(_ item: NSPasteboardItem, expecting expected: Int) -> PasteboardWrite? {
      guard expected == changeCount else { return nil }
      changeCount += 1
      self.item = item
      return PasteboardWrite(own: changeCount, written: true)
    }
    func restore(_ snapshot: PasteboardSnapshot?, expecting own: Int) -> RestoreOutcome {
      restored += 1
      if newer { changeCount += 1 }
      return restoreContents(snapshot, expecting: own, count: { changeCount },
        clear: { changeCount += 1; return changeCount }, write: { _ in
          XCTAssertFalse(newer, "must not overwrite a later copy")
          return false
        })
    }
  }

  private func attempt(_ board: Board, stop: () throws -> Void = {}) -> (error: Error?, meta: InputMeta) {
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 0, hidIdleMs: 0, deadline: 100, lineage: nil))
    var entered = 0, count = 0
    let effect = PasteEffect(source: .trusted, read: { EffectReading(range: [count, 0], characters: count) })
    do {
      _ = try runPaste([.content([PasteRepresentation(type: .string, data: Data([65]))], units: 1)],
        pasteboard: board, effect: effect, readTimeoutMs: 0, mainProbe: { $0() }, checkInFlight: stop,
        postPaste: { _ = board.item?.data(forType: .string); count = 1; return true }, postReturn: { XCTFail(); return false },
        entered: &entered, meta: &meta)
      return (nil, meta)
    } catch { return (error, meta) }
  }

  func testIncompleteSnapshotCannotTakeTheClipboardOrSendTheKey() throws {
    let partial = NSPasteboardItem()
    let missing = LazyPasteProvider([])
    XCTAssertTrue(partial.setData(Data([65]), forType: .string))
    XCTAssertTrue(partial.setDataProvider(missing, forTypes: [.html]))
    XCTAssertNil(partial.data(forType: .html))
    for source: [NSPasteboardItem]? in [nil, [partial], [NSPasteboardItem()]] {
      let board = Board()
      board.captured = PasteboardState.capture(source, at: board.changeCount)
      let result = attempt(board)
      XCTAssertEqual((result.error as? EngineError)?.errorName, "clipboardSnapshotIncomplete")
      XCTAssertEqual(board.changeCount, 1)
      XCTAssertNil(board.item)
      XCTAssertEqual(board.restored, 0)
      XCTAssertTrue(result.meta.beforeInput)
      XCTAssertNil(result.meta.wire["nativeCleanupUnconfirmed"])
    }
    let empty = Board()
    empty.captured = PasteboardState.capture([], at: empty.changeCount)
    let result = attempt(empty)
    XCTAssertNil(result.error)
    XCTAssertEqual(result.meta.paste?.restore, .restored)
  }

  func testFailureAfterClearDoesNotPassForANewerCopy() {
    let board = Board()
    let result = attempt(board)
    XCTAssertEqual(board.restored, 1)
    XCTAssertEqual((result.error as? EngineError)?.errorName, "clipboardRestoreFailed")
    XCTAssertEqual(result.meta.paste?.restore?.rawValue, "failed")
    XCTAssertEqual(result.meta.wire["nativeCleanupUnconfirmed"] as? Bool, true)
    let changed = Board()
    changed.newer = true
    let copy = attempt(changed)
    XCTAssertNil(copy.error)
    XCTAssertEqual(copy.meta.paste?.restore?.rawValue, "skippedChanged")
    XCTAssertNil(copy.meta.wire["nativeCleanupUnconfirmed"])
  }

  func testCleanupFailureSurvivesAnotherStopWithoutReplacingIt() throws {
    let board = Board()
    let result = attempt(board) { throw userChanged("fixture") }
    XCTAssertEqual(board.restored, 1)
    let error = try XCTUnwrap(result.error as? EngineError)
    let answer = withMeta(error, result.meta)
    XCTAssertEqual(answer.errorName, "userIntervened")
    let wire = try XCTUnwrap(answer.extra["meta"] as? [String: Any])
    XCTAssertEqual(wire["nativeCleanupUnconfirmed"] as? Bool, true)
    XCTAssertEqual(wire["beforeInput"] as? Bool, true)
  }

  func testUnexpectedErrorCannotSkipRestoration() throws {
    struct Stop: Error {}
    let board = Board()
    var pair = [Int32](repeating: -1, count: 2)
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
    defer { for fd in pair where fd >= 0 { close(fd) } }
    let connection = ConnectionState(id: 1, fd: pair[0])
    let tag = UUID().uuidString.lowercased()
    let request = Request(id: 1, method: "execute", params: ["method": "paste", "nativeCall": tag])
    var result: (error: Error?, meta: InputMeta)!
    XCTAssertThrowsError(try connection.nativeExecute(request) {
      result = attempt(board) { throw Stop() }
      if let error = result.error { throw error }
      return [String: Any]()
    })
    let receipt = try connection.stopNative(Request(id: -1, method: "stopNative", params: ["nativeCall": tag, "after": 1]))
    XCTAssertEqual(receipt["cleanupConfirmed"] as? Bool, false)
    XCTAssertTrue(result.error is Stop)
    XCTAssertEqual(board.restored, 1)
    XCTAssertEqual(result.meta.wire["nativeCleanupUnconfirmed"] as? Bool, true)
  }
}
