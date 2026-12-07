import AppKit
import Carbon
import Foundation
import XCTest
@testable import Engine

// Paste (the own native engine spec, Design "Paste" and "Text"; R/F-helper-logic.md §7, R/sky-behaviour.md §14–15): the
// representations per format, the lazy provider and the marker types, the snapshot and the restore guarded by the change
// count, the read and effect waits with their sentences, the engine-wide FIFO lock, and type_text's paste route (its
// text pasted, its newlines as Return presses). The owner's pasteboard is never touched: every test writes a pasteboard
// of its own, named uniquely and released after, and the "app" that reads it is the test reading that pasteboard.

private func unitsOf(_ text: String) -> Int { text.utf16.count }

private func plain(_ text: String) -> [PasteRepresentation] { [PasteRepresentation(type: .string, data: Data(text.utf8))] }

private func meta() -> InputMeta {
  InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
}

/// A pasteboard of the test's own, never the general one.
final class TestPasteboard {
  let board = NSPasteboard(name: NSPasteboard.Name("io.github.ssfskim.cua.engine-test.\(UUID().uuidString)"))
  lazy var access = SystemPasteboard(board)

  /// What an app reading the pasteboard asks for: one type's data, through another handle on the same pasteboard.
  func appReads(_ type: NSPasteboard.PasteboardType = .string) -> String? {
    NSPasteboard(name: board.name).data(forType: type).flatMap { String(data: $0, encoding: .utf8) }
  }

  /// The user copying something of their own.
  func userCopies(_ text: String) {
    board.clearContents()
    board.setString(text, forType: .string)
  }

  func strings() -> [String] { (board.pasteboardItems ?? []).compactMap { $0.string(forType: .string) } }

  deinit { board.releaseGlobally() }
}

/// A pasteboard whose write takes it (clears it, as prepareForNewContents does) and then fails.
private final class ClearThenFail: PasteboardAccess {
  private let inner: SystemPasteboard
  private let board: NSPasteboard
  private(set) var cleared = false

  init(_ board: NSPasteboard) {
    self.board = board
    inner = SystemPasteboard(board)
  }

  var changeCount: Int { inner.changeCount }
  func snapshot() -> PasteboardState { inner.snapshot() }
  func write(_ item: NSPasteboardItem, expecting expected: Int) -> PasteboardWrite? {
    guard board.changeCount == expected else { return nil }
    cleared = true
    return PasteboardWrite(own: board.prepareForNewContents(with: .currentHostOnly), written: false)
  }
  func restore(_ snapshot: PasteboardSnapshot?, expecting own: Int) -> Bool { inner.restore(snapshot, expecting: own) }
}

/// A pasteboard on which the user copies after the engine's last change-count read and before its restore runs: the race
/// a restore that checks ownership apart from its clear would lose (whole-milestone review, P1).
private final class CopyBeforeRestore: PasteboardAccess {
  private let inner: SystemPasteboard
  private let copy: () -> Void

  init(_ pasteboard: TestPasteboard, copy: @escaping () -> Void) {
    inner = pasteboard.access
    self.copy = copy
  }

  var changeCount: Int { inner.changeCount }
  func snapshot() -> PasteboardState { inner.snapshot() }
  func write(_ item: NSPasteboardItem, expecting expected: Int) -> PasteboardWrite? { inner.write(item, expecting: expected) }
  func restore(_ snapshot: PasteboardSnapshot?, expecting own: Int) -> Bool {
    copy()
    return inner.restore(snapshot, expecting: own)
  }
}

// MARK: Formats and representations

final class PasteFormatTests: XCTestCase {
  func testTheFormatDefaultsToTextAndAcceptsOnlyTheVendorsThree() throws {
    XCTAssertEqual(try PasteFormat(wire: nil), .text)
    XCTAssertEqual(try PasteFormat(wire: "text"), .text)
    XCTAssertEqual(try PasteFormat(wire: "md"), .md)
    XCTAssertEqual(try PasteFormat(wire: "html"), .html)
    for bad: Any in ["markdown", "HTML", "", 3, true] {
      XCTAssertThrowsError(try PasteFormat(wire: bad)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "invalidArguments") }
    }
  }

  func testTextIsPlainOnly() throws {
    XCTAssertEqual(try pasteRepresentations("한글 😀\nline", format: .text), plain("한글 😀\nline"))
  }

  /// html: the source as public.html, then RTF, then the rendered text as plain (F §7.2), in that order.
  func testHTMLDeclaresTheSourceTheRTFAndTheRenderedText() throws {
    let source = "<p>Hello <b>bold</b> &amp; <i>more</i></p>"
    let representations = try pasteRepresentations(source, format: .html)
    XCTAssertEqual(representations.map(\.type), [.html, .rtf, .string])
    XCTAssertEqual(String(data: representations[0].data, encoding: .utf8), source)
    XCTAssertTrue(String(data: representations[1].data, encoding: .ascii)?.hasPrefix("{\\rtf") == true)
    let rendered = String(data: representations[2].data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines)
    XCTAssertEqual(rendered, "Hello bold & more", "the plain representation is the rendered text, not the source")
  }

  /// md: converted to HTML first, then exactly as html.
  func testMarkdownGoesThroughHTML() throws {
    let representations = try pasteRepresentations("# Title\n\nSome **bold**", format: .md)
    XCTAssertEqual(representations.map(\.type), [.html, .rtf, .string])
    XCTAssertEqual(String(data: representations[0].data, encoding: .utf8), "<h1>Title</h1>\n<p>Some <strong>bold</strong></p>\n")
    let rendered = String(data: representations[2].data, encoding: .utf8) ?? ""
    XCTAssertTrue(rendered.contains("Title") && rendered.contains("Some bold"), rendered)
  }
}

final class ImportedHTMLTests: XCTestCase {
  /// The import's HTML as a string, failing the test when it cannot be made.
  private func imported(_ html: String) throws -> String { try XCTUnwrap(try? htmlForImport(html)) }

  /// The text AppKit renders from the import's HTML.
  private func rendered(_ html: String) throws -> String {
    let representations = try pasteRepresentations(html, format: .html)
    XCTAssertEqual(String(data: representations[0].data, encoding: .utf8), html, "public.html is the source as given")
    return (String(data: representations[2].data, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  }

  /// An image becomes its alt text, escaped, so the engine never fetches its URL (review finding 3, round 2).
  func testAnImageBecomesItsAltText() throws {
    XCTAssertEqual(try rendered(#"<p>Hi <img src="http://127.0.0.1:9/never" alt="pic"></p>"#), "Hi pic")
    XCTAssertEqual(try rendered(#"<p>a <IMG SRC='y.png' ALT='dog'/> b <img src=z.png> c</p>"#), "a dog b c", "an image without alt leaves nothing")
  }

  /// A `>` inside a quoted attribute does not end the tag.
  func testAQuotedGreaterThanStaysInsideTheTag() throws {
    XCTAssertEqual(try rendered(#"<p>a <img alt="1 > 0" src=x.png> b</p>"#), "a 1 > 0 b")
  }

  /// Alt text that looks like markup stays text: no element comes out of it.
  func testMarkupLookingAltTextStaysText() throws {
    let html = #"<p><img alt="<img src='http://127.0.0.1:9/never'" title=">">x</p>"#
    let result = try imported(html)
    XCTAssertFalse(result.lowercased().contains("<img"), result)
    XCTAssertTrue(result.contains("&lt;img"), result)
    XCTAssertEqual(try rendered(html), "<img src='http://127.0.0.1:9/never'x")
  }

  /// Every element that loads a resource is removed, and no attribute that loads one or carries CSS survives.
  func testEveryResourceLoaderIsRemoved() throws {
    let html = """
      <html><head><link rel="stylesheet" href="http://127.0.0.1:9/s.css"><style>p { background: url(http://127.0.0.1:9/b) }</style>
      <script src="http://127.0.0.1:9/s.js"></script><meta http-equiv="refresh" content="0;url=http://127.0.0.1:9/"><base href="http://127.0.0.1:9/"></head>
      <body style="background: url(http://127.0.0.1:9/body)" background="http://127.0.0.1:9/bg">
      <p style="color: red">kept <a href="https://example.com/">link</a></p>
      <iframe src="http://127.0.0.1:9/f"></iframe><object data="http://127.0.0.1:9/o"></object><embed src="http://127.0.0.1:9/e">
      <video poster="http://127.0.0.1:9/p" src="http://127.0.0.1:9/v"><source src="http://127.0.0.1:9/s"></video>
      <audio src="http://127.0.0.1:9/a"></audio><table background="http://127.0.0.1:9/t"><tr><td>cell</td></tr></table>
      <input type="image" src="http://127.0.0.1:9/i"><frameset><frame src="http://127.0.0.1:9/fr"></frameset>
      </body></html>
      """
    let result = try imported(html).lowercased()
    for name in ["img", "link", "iframe", "frame", "frameset", "object", "embed", "script", "video", "audio", "source", "meta", "base"] {
      XCTAssertFalse(result.contains("<\(name) ") || result.contains("<\(name)>") || result.contains("<\(name)/"), "\(name): \(result)")
    }
    for attribute in ["src=", "background=", "poster=", "data=", "url("] {
      XCTAssertFalse(result.contains(attribute), "\(attribute): \(result)")
    }
    XCTAssertFalse(result.contains("127.0.0.1"), result)
    XCTAssertTrue(result.contains("https://example.com/"), "a link's href loads nothing and is kept")
    XCTAssertTrue(result.contains(#"style="color: red""#), "CSS that loads nothing is kept: \(result)")
    XCTAssertFalse(result.contains("<body style"), "a style attribute left with no declaration is dropped: \(result)")
    let text = try rendered(html)
    XCTAssertTrue(text.contains("kept link") && text.contains("cell"), text)
  }

  /// The engine's RTF keeps the formatting CSS gives (review finding, round 3): a style attribute's bold and colour, and a
  /// style element's rule with a child combinator, whose `>` must reach the import unescaped.
  func testTheRTFKeepsStyleFormatting() throws {
    let html = #"<style>p > b { color: #00ff00 }</style><p><span style="font-weight: bold; color: #ff0000">important</span> <b>green</b></p>"#
    let rtf = try pasteRepresentations(html, format: .html)[1].data
    let back = try XCTUnwrap(NSAttributedString(rtf: rtf, documentAttributes: nil))
    func attributes(of word: String) -> (bold: Bool, red: CGFloat, green: CGFloat) {
      let range = (back.string as NSString).range(of: word)
      let font = back.attribute(.font, at: range.location, effectiveRange: nil) as? NSFont
      let color = (back.attribute(.foregroundColor, at: range.location, effectiveRange: nil) as? NSColor)?.usingColorSpace(.sRGB)
      return (font?.fontDescriptor.symbolicTraits.contains(.bold) ?? false, color?.redComponent ?? -1, color?.greenComponent ?? -1)
    }
    let important = attributes(of: "important")
    XCTAssertTrue(important.bold)
    XCTAssertEqual(important.red, 1, accuracy: 0.01)
    XCTAssertEqual(important.green, 0, accuracy: 0.01)
    XCTAssertEqual(attributes(of: "green").green, 1, accuracy: 0.01, "the child combinator survived the serialization")
  }

  /// A sheet that could close its own element in HTML is dropped whole.
  func testASheetThatCouldCloseItsElementIsDropped() throws {
    let result = try imported(#"<style>p::after { content: "</style><img src=http://127.0.0.1:9/x>" }</style><p>t</p>"#).lowercased()
    XCTAssertFalse(result.contains("<img"), result)
    XCTAssertFalse(result.contains("127.0.0.1"), result)
  }

  /// Text with no markup at all, and the empty string, still import.
  func testPlainTextAndEmptyImport() throws {
    XCTAssertEqual(try rendered("just text & more"), "just text & more")
    XCTAssertEqual(try rendered(""), "")
  }
}

final class MarkdownHTMLTests: XCTestCase {
  func testBlocksAndInlines() throws {
    let markdown = """
      # Title

      Some *em* and **strong** `a<b` [link](https://example.com/?a=1&b=2) text
      soft line

      - one
      - two
        - nested

      1. first
      2. second

      > quote

      ```swift
      let a = 1 < 2
      ```

      ---

      br\u{20}\u{20}
      here
      """
    XCTAssertEqual(try markdownHTML(markdown), """
      <h1>Title</h1>
      <p>Some <em>em</em> and <strong>strong</strong> <code>a&lt;b</code> <a href="https://example.com/?a=1&amp;b=2">link</a> text
      soft line</p>
      <ul>
      <li><p>one</p>
      </li>
      <li><p>two</p>
      <ul>
      <li><p>nested</p>
      </li>
      </ul>
      </li>
      </ul>
      <ol>
      <li><p>first</p>
      </li>
      <li><p>second</p>
      </li>
      </ol>
      <blockquote><p>quote</p>
      </blockquote>
      <pre><code class="language-swift">let a = 1 &lt; 2
      </code></pre>
      <hr>
      <p>br<br>
      here</p>

      """)
  }

  func testATable() throws {
    XCTAssertEqual(try markdownHTML("| a | b |\n|---|---|\n| 1 | 2 |"), """
      <table><tr><th>a</th><th>b</th></tr>
      <tr><td>1</td><td>2</td></tr>
      </table>

      """)
  }

  /// An ordered list keeps its start number (review finding 3).
  func testAnOrderedListKeepsItsStart() throws {
    XCTAssertEqual(try markdownHTML("5. five\n6. six"), "<ol start=\"5\">\n<li><p>five</p>\n</li>\n<li><p>six</p>\n</li>\n</ol>\n")
    XCTAssertTrue(try markdownHTML("1. one").hasPrefix("<ol>\n"))
  }

  /// An image survives in the HTML as `img` with its source and alt text; the target app decides what to do with it.
  func testAnImageSurvivesAsImg() throws {
    XCTAssertEqual(try markdownHTML("See ![a \"cat\"](https://example.com/c.png) here"),
                   "<p>See <img src=\"https://example.com/c.png\" alt=\"a &quot;cat&quot;\"> here</p>\n")
  }

  func testPlainTextEscapes() throws {
    XCTAssertEqual(try markdownHTML("a < b & \"c\""), "<p>a &lt; b &amp; &quot;c&quot;</p>\n")
  }
}

// MARK: The pasteboard, the provider and the markers

final class PasteboardTests: XCTestCase {
  /// The item declares the representations lazily and the two marker types clipboard managers honour; its data is handed
  /// over only when asked, and each hand-over counts as a read.
  func testTheLazyItemCarriesTheMarkersAndCountsAReadOnlyOnAHandOver() throws {
    let pasteboard = TestPasteboard()
    let representations = try pasteRepresentations("<p>x</p>", format: .html)
    let provider = LazyPasteProvider(representations)
    let item = try XCTUnwrap(provider.item())
    let write = try XCTUnwrap(pasteboard.access.write(item, expecting: pasteboard.access.changeCount))
    XCTAssertTrue(write.written)
    XCTAssertEqual(pasteboard.access.changeCount, write.own)
    XCTAssertEqual(Set(pasteboard.board.types?.map(\.rawValue) ?? []).isSuperset(of: ["public.html", "public.rtf", "public.utf8-plain-text",
                                                                                       "org.nspasteboard.ConcealedType", "org.nspasteboard.TransientType"]), true)
    XCTAssertFalse(provider.waitForRead(timeoutMs: 0), "nothing has read it yet")
    XCTAssertEqual(pasteboard.appReads(.html), "<p>x</p>")
    XCTAssertTrue(provider.read)
    XCTAssertTrue(provider.waitForRead(timeoutMs: 0))
  }

  func testTheSnapshotMaterialisesEveryTypeOfEveryItemAndTheRestorePutsThemBack() throws {
    let pasteboard = TestPasteboard()
    let first = NSPasteboardItem()
    first.setString("one", forType: .string)
    first.setData(Data("<i>one</i>".utf8), forType: .html)
    let second = NSPasteboardItem()
    second.setString("two", forType: .string)
    pasteboard.board.clearContents()
    pasteboard.board.writeObjects([first, second])
    let state = pasteboard.access.snapshot()
    XCTAssertEqual(state.changeCount, pasteboard.board.changeCount)
    let snapshot = try XCTUnwrap(state.items)
    XCTAssertEqual(snapshot.count, 2)
    XCTAssertEqual(snapshot[0].first { $0.type == .html }?.data, Data("<i>one</i>".utf8))

    pasteboard.userCopies("replaced")
    pasteboard.access.restore(snapshot, expecting: pasteboard.board.changeCount)
    XCTAssertEqual(pasteboard.strings(), ["one", "two"])
    XCTAssertEqual(pasteboard.appReads(.html), "<i>one</i>")
  }

  /// A restore expecting a count the pasteboard has moved past leaves the newer contents alone.
  func testARestoreWithAStaleCountLeavesTheContentsAlone() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("ours")
    let own = pasteboard.board.changeCount
    pasteboard.userCopies("newer")
    pasteboard.access.restore(nil, expecting: own)
    XCTAssertEqual(pasteboard.strings(), ["newer"])
  }

  func testAnEmptyPasteboardSnapshotsAsNilAndRestoresEmpty() {
    let pasteboard = TestPasteboard()
    pasteboard.board.clearContents()
    XCTAssertNil(pasteboard.access.snapshot().items)
    pasteboard.userCopies("ours")
    pasteboard.access.restore(nil, expecting: pasteboard.board.changeCount)
    XCTAssertEqual(pasteboard.board.pasteboardItems?.count ?? 0, 0)
  }
}

// MARK: The lock

final class FIFOLockTests: XCTestCase {
  func testWaitersAreServedInArrivalOrder() {
    let lock = FIFOLock()
    XCTAssertTrue(lock.acquire(until: .distantFuture))
    let order = Box<[Int]>()
    order.value = []
    let orderLock = NSLock()
    let done = DispatchGroup()
    for n in 0..<5 {
      done.enter()
      Thread {
        XCTAssertTrue(lock.acquire(until: .distantFuture))
        orderLock.lock(); order.value?.append(n); orderLock.unlock()
        lock.release()
        done.leave()
      }.start()
      // Each waiter is queued before the next one starts.
      let queued = Date().addingTimeInterval(2)
      while lock.waiting < n + 1, Date() < queued { usleep(1_000) }
    }
    lock.release()
    XCTAssertEqual(done.wait(timeout: .now() + 5), .success)
    XCTAssertEqual(order.value, [0, 1, 2, 3, 4])
  }

  /// A waiter whose deadline passes gives its place up, and the line behind it moves on.
  func testAWaiterThatTimesOutLeavesTheLine() {
    let lock = FIFOLock()
    XCTAssertTrue(lock.acquire(until: .distantFuture))
    XCTAssertFalse(lock.acquire(until: Date().addingTimeInterval(0.05)))
    XCTAssertEqual(lock.waiting, 0)
    let served = DispatchSemaphore(value: 0)
    Thread {
      if lock.acquire(until: .distantFuture) { served.signal(); lock.release() }
    }.start()
    let queued = Date().addingTimeInterval(2)
    while lock.waiting < 1, Date() < queued { usleep(1_000) }
    lock.release()
    XCTAssertEqual(served.wait(timeout: .now() + 2), .success)
  }

  /// The engine's wrapper: the request's deadline bounds the wait, refused as timeoutReached with nothing done.
  func testThePasteLockRefusesAtTheDeadline() {
    let lock = FIFOLock()
    XCTAssertTrue(lock.acquire(until: .distantFuture))
    var ran = false
    XCTAssertThrowsError(try withPasteLock(lock, deadline: unixMilliseconds() + 30) { ran = true }) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "timeoutReached")
    }
    XCTAssertFalse(ran)
    lock.release()
    XCTAssertNoThrow(try withPasteLock(lock, deadline: unixMilliseconds() + 1_000) { ran = true })
    XCTAssertTrue(ran)
    XCTAssertTrue(lock.acquire(until: Date()), "released after the body")
  }
}

// MARK: The operation

final class PasteOperationTests: XCTestCase {
  private var clock = 0.0

  /// An effect watch on a fake clock: `reading` is the focused element's state as the test sets it.
  private func effect(observer: Bool = false, source: NotificationSource? = nil,
                      reading: @escaping () -> EffectReading = { EffectReading(range: [0, 0], characters: 0) }) -> PasteEffect {
    PasteEffect(source: source ?? (observer ? .trusted : .none), read: reading, now: { [unowned self] in clock }, sleep: { [unowned self] in clock += $0 })
  }

  @discardableResult
  private func run(_ parts: [PastePart], _ pasteboard: TestPasteboard, effect: PasteEffect, readTimeoutMs: Double = 0,
                   remainingMs: () -> Double = { .infinity }, keyFocusAtPaste: () -> KeyFocusReading? = { nil },
                   mainProbe: (@escaping @Sendable () -> Void) -> Void = { $0() },
                   unixNow: () -> Int64 = unixMilliseconds,
                   checkInFlight: () throws -> Void = {}, postPaste: () -> Bool, postReturn: () -> Bool = { true },
                   entered: inout Int, meta: inout InputMeta) throws -> PasteOutcome {
    try runPaste(parts, pasteboard: pasteboard.access, effect: effect, readTimeoutMs: readTimeoutMs, remainingMs: remainingMs,
                 keyFocusAtPaste: keyFocusAtPaste, mainProbe: mainProbe, unixNow: unixNow, checkInFlight: checkInFlight,
                 postPaste: postPaste, postReturn: postReturn, entered: &entered, meta: &meta)
  }

  /// The diagnostics' wire, as the service passes it on.
  private func diagnostics(_ meta: InputMeta) -> [String: Any] { meta.paste?.wire ?? [:] }

  func testAPasteLandsAndThePreviousContentsComeBack() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    let watch = effect { EffectReading(range: [characters, 0], characters: characters) }
    var seen: String?
    var entered = 0
    var meta = meta()
    try run([.content(plain("pasted"), units: 6)], pasteboard, effect: watch, postPaste: {
      seen = pasteboard.appReads()
      characters = 6
      return true
    }, entered: &entered, meta: &meta)
    XCTAssertEqual(seen, "pasted", "the app read the engine's text after ⌘V")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"], "restored")
    XCTAssertEqual(entered, 6)
    XCTAssertNotNil(meta.startedAt)
    XCTAssertNotNil(meta.endedAt)
  }

  /// #663: the focus anchor's check runs before the post gate, and only the intervention check stands between the gate
  /// and the key (the closing review's item 2).
  func testTheFocusCheckRunsBeforeThePostGate() throws {
    let pasteboard = TestPasteboard()
    var characters = 0
    var order: [String] = []
    var entered = 0
    var meta = meta()
    let transport = PasteTransport(sample: { _ in nil }, classifyField: {}, stop: { _ in }, gate: { _ in order.append("gate") })
    try runPaste([.content(plain("pasted"), units: 6)], pasteboard: pasteboard.access,
                 effect: effect { EffectReading(range: [characters, 0], characters: characters) }, readTimeoutMs: 0,
                 transport: transport, checkFocus: { order.append("focus") }, checkInFlight: { order.append("inFlight") },
                 postPaste: { order.append("key"); _ = pasteboard.appReads(); characters = 6; return true }, postReturn: { true },
                 entered: &entered, meta: &meta)
    XCTAssertEqual(Array(order.suffix(4)), ["focus", "gate", "inFlight", "key"])
  }

  /// A human copy after the last ownership read and before the restore's clear: the restore rechecks the count in the
  /// same operation as its clear, so the human's copy is kept, and the answer is the one a restore skipped earlier gives
  /// (whole-milestone review, P1): success for a paste that landed, the paste's own error for one that failed.
  func testAHumanCopyJustBeforeTheRestoreIsKept() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let racing = CopyBeforeRestore(pasteboard) { pasteboard.userCopies("human copy") }
    var characters = 0
    var entered = 0
    var meta = meta()
    try runPaste([.content(plain("pasted"), units: 6)], pasteboard: racing,
                 effect: effect { EffectReading(range: [characters, 0], characters: characters) }, readTimeoutMs: 0,
                 checkInFlight: {}, postPaste: { _ = pasteboard.appReads(); characters = 6; return true }, postReturn: { true },
                 entered: &entered, meta: &meta)
    XCTAssertEqual(pasteboard.strings(), ["human copy"], "the landed paste's restore left the human's copy alone")
    XCTAssertEqual(entered, 6)

    pasteboard.userCopies("the owner's")
    XCTAssertThrowsError(try runPaste([.content(plain("x"), units: 1)], pasteboard: racing, effect: effect(), readTimeoutMs: 0,
                                      checkInFlight: {}, postPaste: { true }, postReturn: { true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardReadTimedOut")
    }
    XCTAssertEqual(pasteboard.strings(), ["human copy"], "the failed paste's restore left the human's copy alone")
  }

  /// The pasteboard taken (cleared) but the write refused: the previous contents come back (review finding 1).
  func testAWriteThatFailsAfterTheClearStillRestores() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let failing = ClearThenFail(pasteboard.board)
    var posted = false
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try runPaste([.content(plain("x"), units: 1)], pasteboard: failing, effect: effect(), readTimeoutMs: 0,
                                      checkInFlight: {}, postPaste: { posted = true; return true }, postReturn: { true },
                                      entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardWriteFailed")
    }
    XCTAssertTrue(failing.cleared, "the write took the pasteboard before it failed")
    XCTAssertFalse(posted)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    XCTAssertEqual(meta.wire["beforeInput"] as? Bool, true, "#602: no ⌘V went out")
  }

  /// #602 (ruling 1260): the paste's record of no ⌘V or Return posted, on whatever stops it before the first (the
  /// in-flight check just before ⌘V, a first event that could not be created, a text that opens with a Return stopped
  /// before it); absent once one went, whatever fails after it.
  func testAStopBeforeTheFirstKeyIsRecordedAndOneAfterItIsNot() {
    let stops: [(String, [PastePart], () throws -> Void, () -> Bool)] = [
      ("the check before ⌘V", [.content(plain("x"), units: 1)], { throw userChanged("x") }, { true }),
      ("⌘V not created", [.content(plain("x"), units: 1)], {}, { false }),
      ("the check before an opening Return", pasteParts(typing: "\nx"), { throw userChanged("x") }, { true }),
    ]
    for (label, parts, check, post) in stops {
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      var entered = 0
      var meta = meta()
      XCTAssertThrowsError(try run(parts, pasteboard, effect: effect(), checkInFlight: check, postPaste: post, postReturn: post,
                                   entered: &entered, meta: &meta), label)
      XCTAssertEqual(meta.wire["beforeInput"] as? Bool, true, label)
    }

    // ⌘V went, and its read timed out: the paste may have landed.
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var timedOut = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), postPaste: { true },
                                 entered: &entered, meta: &timedOut)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardReadTimedOut")
    }
    XCTAssertNil(timedOut.wire["beforeInput"])

    // The second line's check stops it after the first line's ⌘V and Return (each event checked twice: after its write
    // and at its post, scalpel-5#1).
    var characters = 0
    var checks = 0
    var later = meta()
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect { EffectReading(range: [characters, 0], characters: characters) },
                                 checkInFlight: { checks += 1; if checks == 5 { throw userChanged("x") } },
                                 postPaste: { _ = pasteboard.appReads(); characters += 1; return true },
                                 postReturn: { characters += 1; return true }, entered: &entered, meta: &later))
    XCTAssertEqual(checks, 5)
    XCTAssertEqual(characters, 2, "the first line's ⌘V and its Return went")
    XCTAssertNil(later.wire["beforeInput"])
  }

  /// A human copy during a line's effect wait: the next line never retakes the pasteboard, the paste stops as the
  /// conflict, and the human's copy is kept (review finding 2).
  func testAHumanCopyBetweenLinesStopsTheTypedTextAndIsKept() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("older")
    var log: [String] = []
    var characters = 0
    var reads = 0
    var entered = 0
    var meta = meta()
    let reading = {
      reads += 1
      if reads == 2 { pasteboard.userCopies("newer human copy") }  // the first poll of line a's effect wait
      return EffectReading(range: nil, characters: characters)
    }
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect(reading: reading), postPaste: {
      log.append("paste " + (pasteboard.appReads() ?? "nil"))
      characters += 1
      return true
    }, postReturn: { log.append("Return"); characters += 1; return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardConflict")
    }
    XCTAssertEqual(log, ["paste a", "Return"], "line b was never written")
    XCTAssertEqual(pasteboard.strings(), ["newer human copy"])
    XCTAssertEqual(entered, 2)
  }

  /// A human copy while the second line's baseline is read: the write refuses at its own boundary, before taking the
  /// pasteboard, and the human's copy is kept (review finding 1, round 2).
  func testAHumanCopyDuringALaterBaselineIsNeverOverwritten() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("older")
    var log: [String] = []
    var characters = 0
    var afterReturn = false
    var copied = false
    var entered = 0
    var meta = meta()
    let reading = {
      if afterReturn && !copied {  // line b's baseline, read in effect.begin() just before its write
        copied = true
        pasteboard.userCopies("newer human copy")
      }
      return EffectReading(range: nil, characters: characters)
    }
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect(reading: reading), postPaste: {
      log.append("paste " + (pasteboard.appReads() ?? "nil"))
      characters += 1
      return true
    }, postReturn: { afterReturn = true; characters += 1; log.append("Return"); return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardConflict")
    }
    XCTAssertTrue(copied)
    XCTAssertEqual(log, ["paste a", "Return"])
    XCTAssertEqual(pasteboard.strings(), ["newer human copy"])
  }

  /// A human copy between the snapshot and the first write: the first write refuses too, so the stale snapshot is
  /// never restored over the human's copy.
  func testAHumanCopyBeforeTheFirstWriteIsNeverOverwritten() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("older")
    var posted = false
    var entered = 0
    var meta = meta()
    var reads = 0
    let reading = {
      reads += 1
      if reads == 1 { pasteboard.userCopies("newer human copy") }  // the first line's baseline, after the snapshot
      return EffectReading(range: nil, characters: 0)
    }
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(reading: reading),
                                 postPaste: { posted = true; return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardConflict")
    }
    XCTAssertFalse(posted)
    XCTAssertNil(meta.startedAt)
    XCTAssertEqual(pasteboard.strings(), ["newer human copy"])
  }

  /// No read within the wait: the read stage's error, whose sentence says delivery is unknown and to observe before any
  /// retry (#187); the previous contents restored, the interval kept (⌘V was posted).
  func testNoReadIsTheReadStageAndStillRestores() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), postPaste: { true },
                                 entered: &entered, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "clipboardReadTimedOut")
      XCTAssertEqual((error as? EngineError)?.message,
                     "Timed out waiting for the application to read the clipboard: ⌘V was sent, but no app read the pasted text in time. Whether anything was entered is unknown: observe the field with get_app_state before any retry, and never retry blindly.")
    }
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    XCTAssertEqual(entered, 0)
    XCTAssertNotNil(meta.startedAt, "⌘V was posted")
    XCTAssertEqual(diagnostics(meta)["readWait"] as? String, "timeout")
    XCTAssertNil(diagnostics(meta)["effectWait"], "the read wait ended it")
    XCTAssertEqual(diagnostics(meta)["stage"] as? String, "read")
    XCTAssertNil(diagnostics(meta)["confirmed"], "never reached the effect stage")
    XCTAssertNil(diagnostics(meta)["readAfterPostMs"], "no read")
    XCTAssertEqual(diagnostics(meta)["restore"] as? String, "restored")
  }

  /// The user copied after the engine wrote: the conflict sentence, and their newer contents are never overwritten.
  func testAUserCopyDuringThePasteIsTheConflictAndIsKept() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("older")
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), postPaste: {
      _ = pasteboard.appReads()
      pasteboard.userCopies("newer")
      return true
    }, entered: &entered, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "clipboardConflict")
      XCTAssertTrue((error as? EngineError)?.message.hasPrefix("The user may have conflicted with your paste operation.") == true)
    }
    XCTAssertEqual(pasteboard.strings(), ["newer"])
  }

  /// A read timeout with a moved count is reported as the conflict (F §7.6), and the newer contents kept.
  func testAReadTimeoutWithAMovedCountIsTheConflict() {
    let pasteboard = TestPasteboard()
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), postPaste: {
      pasteboard.userCopies("newer")
      return true
    }, entered: &entered, meta: &meta)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardConflict") }
    XCTAssertEqual(pasteboard.strings(), ["newer"])
  }

  /// Read, but no effect within 2 s: `pasteUnconfirmed`, an error, where the vendor answers its read sentence (#187;
  /// FUN_1001b534c); the wait polled every 25 ms, the previous contents restored.
  func testNoEffectIsPasteUnconfirmedAfterTwoSeconds() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    clock = 0
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), postPaste: {
      _ = pasteboard.appReads()
      return true
    }, entered: &entered, meta: &meta)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "pasteUnconfirmed")
      XCTAssertEqual((error as? EngineError)?.message,
                     "The paste could not be confirmed: ⌘V was sent and the pasted text was read from the clipboard, but no change was seen in the field. The text may have arrived: observe the field with get_app_state before any retry, and never retry blindly.")
    }
    XCTAssertEqual(clock, 2_000, accuracy: 25)
    XCTAssertEqual(entered, 0)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    XCTAssertEqual(diagnostics(meta)["readWait"] as? String, "handedOver")
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "timeout")
    XCTAssertEqual(diagnostics(meta)["effectWaitMs"] as? Double ?? 0, 2_000, accuracy: 25)
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, false, "a channel, and no change came")
    XCTAssertEqual(diagnostics(meta)["stage"] as? String, "effect")
    XCTAssertEqual(diagnostics(meta)["restore"] as? String, "restored")
  }

  /// No channel up front (the baseline empty, no trusted notification source) and the read came after ⌘V: success at
  /// once, unconfirmed (the vendor's 100 ms blind success, gated on the read's timing; #187), with no wait at all.
  func testWithNoChannelAReadAfterCommandVIsAnUnconfirmedSuccessAtOnce() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    clock = 0
    let outcome = try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(reading: { EffectReading() }), postPaste: { [unowned self] in
      clock += 2
      _ = pasteboard.appReads()  // the app's read, 2 ms after ⌘V's post
      return true
    }, entered: &entered, meta: &meta)
    XCTAssertEqual(outcome, PasteOutcome(pastedLines: 1, unconfirmedLines: 1))
    XCTAssertEqual(entered, 1)
    XCTAssertEqual(clock, 2, "no wait")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, false)
    XCTAssertEqual(diagnostics(meta)["stage"] as? String, "effect")
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "noChannel")
    XCTAssertEqual(diagnostics(meta)["readAfterPostMs"] as? Double, 2)
    XCTAssertEqual(diagnostics(meta)["unconfirmedLines"] as? Int, 1)
    XCTAssertEqual(diagnostics(meta)["baselineEmpty"] as? Bool, true)
    XCTAssertEqual(diagnostics(meta)["notificationSource"] as? String, "none")
    XCTAssertEqual(diagnostics(meta)["restore"] as? String, "restored")
    XCTAssertEqual(pasteUnconfirmedNote(outcome),
                   "Pasted, unconfirmed: the app read the text after ⌘V, but this field can't be read back, so the change couldn't be seen. Observe the field if the next step depends on it.")
  }

  /// Several representations (an HTML paste): a clipboard manager takes the plain text before ⌘V and the target takes
  /// the HTML after it. Separate hand-overs: the one after ⌘V counts, so with no channel the answer is the unconfirmed
  /// success; the first read's time is kept for the diagnostics (#187 re-review, P2).
  func testWithNoChannelAHandOverAfterCommandVCountsThoughAnotherCameBefore() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let representations = [PasteRepresentation(type: .html, data: Data("<b>x</b>".utf8)), PasteRepresentation(type: .string, data: Data("x".utf8))]
    var entered = 0
    var meta = meta()
    clock = 0
    let outcome = try run([.content(representations, units: 1)], pasteboard, effect: effect(reading: { EffectReading() }),
                          checkInFlight: { [unowned self] in
                            guard clock == 0 else { return }  // the first of ⌘V's two checks (the second is at its post)
                            _ = pasteboard.appReads(.string)  // a clipboard manager, 10 ms before ⌘V
                            clock += 10
                          }, postPaste: { [unowned self] in
                            clock += 2
                            _ = pasteboard.appReads(.html)  // the target, 2 ms after ⌘V
                            return true
                          }, entered: &entered, meta: &meta)
    XCTAssertEqual(outcome, PasteOutcome(pastedLines: 1, unconfirmedLines: 1))
    XCTAssertEqual(diagnostics(meta)["readAfterPostMs"] as? Double, -10, "the first hand-over, kept")
    XCTAssertEqual(diagnostics(meta)["firstReadAfterPostMs"] as? Double, 2, "the first hand-over at or after ⌘V")
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, false)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// No channel and the only read came before ⌘V (a foreign reader: the lazy provider is not asked again for the
  /// target): `pasteUnconfirmed`, at once.
  func testWithNoChannelAReadOnlyBeforeCommandVIsPasteUnconfirmed() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    clock = 0
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(reading: { EffectReading() }),
                                 checkInFlight: { [unowned self] in
                                   guard clock == 0 else { return }  // the first of ⌘V's two checks (the second is at its post)
                                   _ = pasteboard.appReads()  // a clipboard manager, before ⌘V
                                   clock += 5
                                 }, postPaste: { _ = pasteboard.appReads(); return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "pasteUnconfirmed")
    }
    XCTAssertEqual(clock, 5, "no wait")
    XCTAssertEqual(entered, 0)
    XCTAssertEqual(diagnostics(meta)["readAfterPostMs"] as? Double, -5)
    XCTAssertNil(diagnostics(meta)["firstReadAfterPostMs"], "the same type read again after ⌘V gives no callback")
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, false)
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "noChannel")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// type_text over a field whose lines have no channel for some of them: it goes on to the next line, and the note
  /// counts the unconfirmed lines.
  func testTypedTextGoesOnPastAnUnconfirmedLineAndCountsIt() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    var line = 1
    var log: [String] = []
    var entered = 0
    var meta = meta()
    let text = "ab\ncd\nef"
    // Line 2's field exposes nothing to read back; lines 1 and 3 show their change.
    let reading = { line == 2 ? EffectReading() : EffectReading(range: nil, characters: characters) }
    let outcome = try run(pasteParts(typing: text), pasteboard, effect: effect(reading: reading), postPaste: {
      log.append("paste " + (pasteboard.appReads() ?? "nil"))
      characters += 2
      return true
    }, postReturn: { line += 1; log.append("Return"); return true }, entered: &entered, meta: &meta)
    XCTAssertEqual(log, ["paste ab", "Return", "paste cd", "Return", "paste ef"])
    XCTAssertEqual(outcome, PasteOutcome(pastedLines: 3, unconfirmedLines: 1))
    XCTAssertEqual(entered, unitsOf(text))
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, true, "the last line's own")
    XCTAssertEqual(diagnostics(meta)["unconfirmedLines"] as? Int, 1, "the operation's count")
    XCTAssertEqual(pasteUnconfirmedNote(outcome),
                   "3 lines pasted, 1 unconfirmed: the app read each after ⌘V, but this field can't be read back, so the change couldn't be seen. Observe the field if the next step depends on it.")
    XCTAssertNil(pasteUnconfirmedNote(PasteOutcome(pastedLines: 3, unconfirmedLines: 0)), "nothing to say when every line was seen")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// A later line's error after an unconfirmed one says how many of the complete lines were unconfirmed.
  func testTheTypedCountClauseNamesUnconfirmedLines() {
    XCTAssertEqual(typedPasteError(pasteUnconfirmed, entered: 6, total: 9, line: 3, lines: 3, unconfirmedLines: 1).message,
                   pasteUnconfirmed.message + " Confirmed entered: 6 of 9 characters (2 of 3 lines complete, 1 of them unconfirmed); line 3 is in an unknown state.")
  }

  /// No read at all with no channel is still the read stage: the read is waited for, the effect never.
  func testWithNoChannelNoReadIsStillTheReadStage() {
    let pasteboard = TestPasteboard()
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(reading: { EffectReading() }), postPaste: { true },
                                 entered: &entered, meta: &meta)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardReadTimedOut") }
    XCTAssertNil(diagnostics(meta)["effectWait"])
  }

  /// An untrusted observer (a Chromium or Electron process without #244's enablement) is no source: with an empty
  /// baseline the answer is at once (here a read after ⌘V: unconfirmed), and its notifications never confirm.
  func testAnUntrustedObserverIsNoSource() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    clock = 0
    let untrusted = effect(source: .untrusted, reading: { EffectReading() })
    let outcome = try run([.content(plain("x"), units: 1)], pasteboard, effect: untrusted, postPaste: {
      _ = pasteboard.appReads()
      untrusted.notification()  // what Chromium may post for its own chrome: not counted
      return true
    }, entered: &entered, meta: &meta)
    XCTAssertEqual(outcome.unconfirmedLines, 1, "not confirmed by the untrusted notification")
    XCTAssertEqual(clock, 0)
    XCTAssertEqual(diagnostics(meta)["notificationSource"] as? String, "untrusted")
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "noChannel")
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, false)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])

    let watch = effect(source: .untrusted, reading: { EffectReading(range: [1, 0], characters: 1) })
    watch.begin()
    watch.pasteStarted()
    watch.providerRead()
    watch.notification()
    clock = 0
    XCTAssertEqual(watch.wait(timeoutMs: 100, intervalMs: 25), .timeout, "an untrusted notification never confirms")
  }

  /// The trust rule: no observer is no source; any app's registered observer is trusted, except a Chromium or Electron
  /// process's without #244's enablement.
  func testTheNotificationSourceRule() {
    XCTAssertEqual(notificationSource(registered: false, chromiumFamily: false, enablementHolds: false), .none)
    XCTAssertEqual(notificationSource(registered: false, chromiumFamily: true, enablementHolds: true), .none)
    XCTAssertEqual(notificationSource(registered: true, chromiumFamily: false, enablementHolds: false), .trusted)
    XCTAssertEqual(notificationSource(registered: true, chromiumFamily: true, enablementHolds: false), .untrusted)
    XCTAssertEqual(notificationSource(registered: true, chromiumFamily: true, enablementHolds: true), .trusted)
  }

  /// A trusted observer with an empty baseline keeps the wait: a notification within it confirms, none answers
  /// `pasteUnconfirmed` at its end.
  func testATrustedObserverWithAnEmptyBaselineKeepsTheWait() throws {
    var notifyAt: Double? = 300
    var watch: PasteEffect?
    let made = PasteEffect(source: .trusted, read: { EffectReading() }, now: { [unowned self] in clock }, sleep: { [unowned self] in
      clock += $0
      if let at = notifyAt, clock >= at { watch?.notification() }
    })
    watch = made
    let pasteboard = TestPasteboard()
    var entered = 0
    var meta = meta()
    clock = 0
    try run([.content(plain("x"), units: 1)], pasteboard, effect: made, postPaste: { _ = pasteboard.appReads(); return true },
            entered: &entered, meta: &meta)
    XCTAssertEqual(clock, 300, accuracy: 25)
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "notification")
    XCTAssertEqual(entered, 1)

    notifyAt = nil
    clock = 0
    XCTAssertThrowsError(try run([.content(plain("y"), units: 1)], pasteboard, effect: made, postPaste: { _ = pasteboard.appReads(); return true },
                                 entered: &entered, meta: &meta)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "pasteUnconfirmed") }
    XCTAssertEqual(clock, 2_000, accuracy: 25)
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "timeout")
    XCTAssertEqual(diagnostics(meta)["notificationSource"] as? String, "trusted")
  }

  /// A copy during the effect wait with no effect seen: the conflict still wins over `pasteUnconfirmed`, and the
  /// human's copy is kept.
  func testAMovedCountDuringAnUnconfirmedEffectIsTheConflict() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("older")
    var reads = 0
    var entered = 0
    var meta = meta()
    let reading = {
      reads += 1
      if reads == 2 { pasteboard.userCopies("newer") }  // the effect wait's first poll
      return EffectReading(range: [0, 0], characters: 0)
    }
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(reading: reading), postPaste: {
      _ = pasteboard.appReads()
      return true
    }, entered: &entered, meta: &meta)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardConflict") }
    XCTAssertEqual(pasteboard.strings(), ["newer"])
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "timeout")
    XCTAssertEqual(diagnostics(meta)["restore"] as? String, "skippedChanged")
  }

  /// The request's deadline before the effect wait's 2 s: `pasteUnconfirmed` at the deadline, recorded as such.
  func testTheDeadlineEndsTheEffectWaitWithItsStagesError() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    clock = 0
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), remainingMs: { [unowned self] in 300 - clock },
                                 postPaste: { _ = pasteboard.appReads(); return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "pasteUnconfirmed")
    }
    XCTAssertEqual(clock, 300, accuracy: 1, "the poll's last sleep is cut at the deadline")
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "deadline")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// The request's deadline before the read wait's 2 s: `clipboardReadTimedOut` at the deadline (a real wait, short).
  func testTheDeadlineEndsTheReadWaitWithItsStagesError() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    let started = Date()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), readTimeoutMs: 2_000, remainingMs: { 30 },
                                 postPaste: { true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardReadTimedOut")
    }
    XCTAssertLessThan(Date().timeIntervalSince(started), 1.0, "ended at the deadline, not at 2 s")
    XCTAssertEqual(diagnostics(meta)["readWait"] as? String, "deadline")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// The diagnostics of a paste that landed: every field value-free, a read before ⌘V (a clipboard manager's) shown as a
  /// negative latency, the 3a predicate's inputs, the main thread's lag and the restore.
  func testTheDiagnosticsOfALandedPasteShowAReadBeforeCommandV() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    var entered = 0
    var meta = meta()
    clock = 0
    try run([.content(plain("pasted"), units: 6)], pasteboard, effect: effect { EffectReading(range: [characters, 0], characters: characters) },
            keyFocusAtPaste: { KeyFocusReading(frontmost: false, keyFocusProcess: true, focusedInWindow: true) },
            mainProbe: { [unowned self] work in clock += 3; work() },
            checkInFlight: { [unowned self] in
              _ = pasteboard.appReads()  // read before ⌘V
              clock += 5
            }, postPaste: { characters = 6; return true }, entered: &entered, meta: &meta)
    let wire = diagnostics(meta)
    XCTAssertEqual(Set(wire.keys), ["line", "lines", "notificationSource", "baselineEmpty", "keyFocusAtPaste", "readWait", "readWaitMs",
                                    "readAfterPostMs", "effectWait", "effectWaitMs", "mainLagMs", "restore", "stage", "confirmed", "posts", "perLine"])
    XCTAssertEqual(wire["readAfterPostMs"] as? Double, -5, "read 5 ms before ⌘V")
    XCTAssertEqual(wire["readWait"] as? String, "handedOver")
    XCTAssertEqual(wire["effectWait"] as? String, "reading")
    XCTAssertEqual(wire["mainLagMs"] as? Double, 3)
    XCTAssertEqual(wire["baselineEmpty"] as? Bool, false)
    XCTAssertEqual(wire["restore"] as? String, "restored")
    XCTAssertEqual(wire["keyFocusAtPaste"] as? [String: Bool], ["holds": true, "frontmost": false, "keyFocusProcess": true, "focusedInWindow": true])
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    XCTAssertNotNil(meta.wire["paste"], "carried in the input meta")
  }

  /// A main thread that had not run the probe by the answer: the lag so far, marked open.
  func testAMainThreadLagStillOpenAtTheAnswerIsMarked() {
    let pasteboard = TestPasteboard()
    var entered = 0
    var meta = meta()
    clock = 0
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), mainProbe: { _ in },
                                 postPaste: { true }, entered: &entered, meta: &meta))
    XCTAssertEqual(diagnostics(meta)["mainLagOpen"] as? Bool, true)
    XCTAssertNotNil(diagnostics(meta)["mainLagMs"])
  }

  /// The 3a predicate: frontmost or key-focus process, and the focused element in the prepared window; recorded only.
  func testTheKeyFocusPredicate() {
    XCTAssertTrue(KeyFocusReading(frontmost: true, keyFocusProcess: false, focusedInWindow: true).holds)
    XCTAssertTrue(KeyFocusReading(frontmost: false, keyFocusProcess: true, focusedInWindow: true).holds)
    XCTAssertFalse(KeyFocusReading(frontmost: false, keyFocusProcess: false, focusedInWindow: true).holds, "hold 3's suspected Chrome state")
    XCTAssertFalse(KeyFocusReading(frontmost: true, keyFocusProcess: true, focusedInWindow: false).holds)
    XCTAssertFalse(KeyFocusReading(frontmost: true, keyFocusProcess: true, focusedInWindow: nil).holds)
    XCTAssertTrue(KeyFocusReading(frontmost: true, keyFocusProcess: false, focusedInWindow: nil).wire["focusedInWindow"] is NSNull)
  }

  /// The predicate's live inputs come from route 3's system (stubs here): no event, no activation.
  func testTheKeyFocusReadingTakesRouteThreesSystem() {
    var system = ActivationSystem()
    system.frontmost = { 990_002 }
    system.keyFocus = { 990_003 }  // the keys' target, a sheet's process
    let application = AXUIElementCreateApplication(990_001)
    let reading = keyFocusReading(pid: 990_001, keyboard: 990_003, application: application, window: nil, system: system)
    XCTAssertEqual(reading, KeyFocusReading(frontmost: false, keyFocusProcess: true, focusedInWindow: nil))
    XCTAssertFalse(reading.holds)
  }

  /// A restore skipped because the human copied just before it is recorded as such; a paste that never took the
  /// pasteboard records that nothing needed restoring.
  func testTheRestoreOutcomeIsRecorded() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let racing = CopyBeforeRestore(pasteboard) { pasteboard.userCopies("human copy") }
    var characters = 0
    var entered = 0
    var meta = meta()
    var later = meta
    try runPaste([.content(plain("pasted"), units: 6)], pasteboard: racing,
                 effect: effect { EffectReading(range: [characters, 0], characters: characters) }, readTimeoutMs: 0,
                 checkInFlight: {}, postPaste: { _ = pasteboard.appReads(); characters = 6; return true }, postReturn: { true },
                 entered: &entered, meta: &meta)
    XCTAssertEqual(diagnostics(meta)["restore"] as? String, "skippedChanged")
    XCTAssertEqual(pasteboard.strings(), ["human copy"])

    var copied = false
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(reading: {
      if !copied { copied = true; pasteboard.userCopies("newer") }  // the baseline, after the snapshot
      return EffectReading()
    }), postPaste: { true }, entered: &entered, meta: &later)) { XCTAssertEqual(($0 as? EngineError)?.errorName, "clipboardConflict") }
    XCTAssertEqual(diagnostics(later)["restore"] as? String, "notTaken")
    XCTAssertEqual(pasteboard.strings(), ["newer"])
  }

  /// type_text's sentence names what was confirmed: the units entered, the lines complete, the failed line unknown.
  func testTypedTextUnconfirmedSaysWhatWasConfirmed() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    var pastes = 0
    var entered = 0
    var meta = meta()
    let text = "ab\ncd\nef"
    XCTAssertThrowsError(try run(pasteParts(typing: text), pasteboard, effect: effect { EffectReading(range: nil, characters: characters) },
                                 postPaste: {
      _ = pasteboard.appReads()
      pastes += 1
      if pastes == 1 { characters += 2 }  // line 1 lands visibly; line 2's effect is never seen
      return true
    }, postReturn: { characters += 1; return true }, entered: &entered, meta: &meta)) { error in
      let typed = typedPasteError(error as! EngineError, entered: entered, total: unitsOf(text), line: meta.paste?.line, lines: meta.paste?.lines)
      XCTAssertEqual(typed.errorName, "pasteUnconfirmed")
      XCTAssertEqual(typed.message, pasteUnconfirmed.message + " Confirmed entered: 3 of 8 characters (1 of 3 lines complete); line 2 is in an unknown state.")
    }
    XCTAssertEqual(entered, 3, "line 1 and its Return")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// The count clause on a one-line text, on the read stage too, and never on another error.
  func testTheTypedCountClause() {
    XCTAssertEqual(typedPasteError(clipboardReadTimedOut, entered: 0, total: 5, line: 1, lines: 1).message,
                   clipboardReadTimedOut.message + " Confirmed entered: 0 of 5 characters; the line being pasted is in an unknown state.")
    XCTAssertEqual(typedPasteError(clipboardConflict, entered: 0, total: 5, line: 1, lines: 1).message, clipboardConflict.message)
    var withMetaError = clipboardReadTimedOut
    withMetaError.extra["meta"] = ["entered": 0]
    XCTAssertNotNil(typedPasteError(withMetaError, entered: 0, total: 5, line: nil, lines: nil).extra["meta"], "the meta kept")
  }

  /// A reading that itself uses up the wait's time (a slow target's AX reply near the deadline) is not accepted: the
  /// wait answers its timeout, not a confirmation that would move multi-line typing on (#187 review, P2). Each read is
  /// given the time left, which the engine's reading turns into its messaging timeouts.
  func testAReadThatUsesUpTheRemainingTimeIsNotAccepted() {
    var budgets: [Double] = []
    var characters = 0
    let watch = PasteEffect(readWithin: { [unowned self] left in
      budgets.append(left)
      if budgets.count > 1 {  // the reads after the baseline: the target answers 500 ms later, changed
        clock += 500
        characters += 1
      }
      return EffectReading(range: nil, characters: characters)
    }, now: { [unowned self] in clock }, sleep: { [unowned self] in clock += $0 })
    clock = 0
    watch.begin()
    watch.pasteStarted()
    watch.providerRead()
    XCTAssertEqual(watch.wait(timeoutMs: 50, intervalMs: 25), .timeout)
    XCTAssertEqual(budgets.first, .infinity, "the baseline, before the write, is not bounded by the wait")
    XCTAssertEqual(budgets.dropFirst().first, 50, "the first poll's read is given the whole budget")

    // Through runPaste with the request's deadline: the stage's error, never a success.
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var reads = 0
    let slow = PasteEffect(readWithin: { [unowned self] _ in
      reads += 1
      if reads > 1 { clock += 500 }
      return EffectReading(range: nil, characters: reads > 1 ? 1 : 0)
    }, now: { [unowned self] in clock }, sleep: { [unowned self] in clock += $0 })
    var entered = 0
    var meta = meta()
    clock = 0
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: slow, remainingMs: { [unowned self] in 50 - clock },
                                 postPaste: { _ = pasteboard.appReads(); return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "pasteUnconfirmed")
    }
    XCTAssertEqual(entered, 0, "line b was never reached")
    XCTAssertEqual(diagnostics(meta)["effectWait"] as? String, "deadline")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// The AX messaging timeout an effect read gets from the time left: at most the usual 1 s, at least 50 ms, none once
  /// the time is spent (no read is sent).
  func testTheBoundedMessagingTimeout() {
    XCTAssertEqual(boundedMessagingTimeout(leftMs: .infinity), elementMessagingTimeout)
    XCTAssertEqual(boundedMessagingTimeout(leftMs: 5_000), elementMessagingTimeout)
    XCTAssertEqual(boundedMessagingTimeout(leftMs: 300) ?? 0, 0.3, accuracy: 0.0001)
    XCTAssertEqual(boundedMessagingTimeout(leftMs: 10) ?? 0, 0.05, accuracy: 0.0001)
    XCTAssertNil(boundedMessagingTimeout(leftMs: 0))
    XCTAssertNil(effectReading(of: AXUIElementCreateApplication(990_001), withinMs: 0), "nothing read once the time is spent")
  }

  /// The observer's notification counts only once the app has read and ⌘V was posted.
  func testANotificationCountsOnlyAfterTheReadAndThePaste() throws {
    let watch = effect(observer: true, reading: { EffectReading(range: [1, 0], characters: 1) })
    watch.begin()
    watch.notification()  // before the read and before ⌘V: not the paste's
    watch.pasteStarted()
    watch.notification()  // before the read
    clock = 0
    XCTAssertEqual(watch.wait(timeoutMs: 100, intervalMs: 25), .timeout)
    watch.providerRead()
    watch.notification()
    XCTAssertEqual(watch.wait(timeoutMs: 100, intervalMs: 25), .notification)
  }

  /// A user event attributed to the app after the write and before ⌘V stops the paste: nothing posted, contents restored.
  func testAnInterventionBeforeCommandVStopsAndRestores() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var posted = false
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), checkInFlight: {
      throw userChanged("TextEdit")
    }, postPaste: { posted = true; return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened")
    }
    XCTAssertFalse(posted)
    XCTAssertNil(meta.startedAt, "nothing posted: the interval stays null")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// A ⌘V that could not be posted leaves the interval null and fails as the write does not.
  func testACommandVThatCannotBeMadeIsRefusedWithNothingPosted() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    XCTAssertThrowsError(try run([.content(plain("x"), units: 1)], pasteboard, effect: effect(), postPaste: { false },
                                 entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "eventCreationFailed")
    }
    XCTAssertNil(meta.startedAt)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// type_text's paste route: each line pasted in turn, each newline a Return press, one snapshot and one restore around
  /// the whole; `entered` counts what landed.
  func testTypedTextPastesItsLinesAndPressesReturnBetween() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var log: [String] = []
    var characters = 0
    var entered = 0
    var meta = meta()
    let parts = pasteParts(typing: "줄1\n줄2")
    try run(parts, pasteboard, effect: effect { EffectReading(range: nil, characters: characters) }, postPaste: {
      log.append("paste " + (pasteboard.appReads() ?? "nil"))
      characters += 1
      return true
    }, postReturn: { log.append("Return"); characters += 1; return true }, entered: &entered, meta: &meta)
    XCTAssertEqual(log, ["paste 줄1", "Return", "paste 줄2"])
    XCTAssertEqual(entered, unitsOf("줄1\n줄2"))
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  func testPastePartsSplitAtNewlinesAndSkipEmptyLines() {
    XCTAssertEqual(pasteParts(typing: "a\nb"), [.content(plain("a"), units: 1), .returnKey(units: 1), .content(plain("b"), units: 1)])
    XCTAssertEqual(pasteParts(typing: "\r\nx\n\n"), [.returnKey(units: 2), .content(plain("x"), units: 1), .returnKey(units: 1), .returnKey(units: 1)])
    XCTAssertEqual(pasteParts(typing: "한글 😀"), [.content(plain("한글 😀"), units: unitsOf("한글 😀"))])
    XCTAssertEqual(pasteParts(typing: ""), [])
  }

  /// A stop midway counts only what landed: the first line and its Return. Each event is checked twice, after its write
  /// and at its post (the whole-branch review's scalpel-5#1), so the fifth check is the second ⌘V's first.
  func testAStopMidwayCountsWhatLanded() {
    let pasteboard = TestPasteboard()
    var checks = 0
    var entered = 0
    var meta = meta()
    var characters = 0
    XCTAssertThrowsError(try run(pasteParts(typing: "ab\ncd"), pasteboard, effect: effect { EffectReading(range: nil, characters: characters) },
                                 checkInFlight: {
      checks += 1
      if checks == 5 { throw userChanged("TextEdit") }
    }, postPaste: { _ = pasteboard.appReads(); characters += 2; return true }, postReturn: { characters += 1; return true },
       entered: &entered, meta: &meta))
    XCTAssertEqual(entered, 3)
  }

  /// Ruling 1341: the paste's diagnostics keep every ⌘V and Return it posted, in order, each with the interval of its
  /// event group in Unix ms: `at` taken just before the group is made and posted, `doneAt` just after its post returns
  /// (the key down, the group's second event, falls between), on success and on a stop alike (sitting C's
  /// chrome/intervention.firesPaste orders them against the person's keystroke). An event the check at its post
  /// withheld is not among them. The posts here take 100 ms on the seam's clock, so the two stamps bound them.
  func testThePastesDiagnosticsKeepEveryPostWithTheUnixIntervalOfItsEvents() throws {
    var unix: Int64 = 1_700_000_000_000
    let tick = { () -> Int64 in unix += 7; return unix }
    let posts = { (meta: InputMeta) -> [NSDictionary] in (meta.paste?.wire["posts"] as? [[String: Any]] ?? []).map { $0 as NSDictionary } }
    var characters = 0
    let watch = effect { EffectReading(range: nil, characters: characters) }
    let pasteboard = TestPasteboard()
    var entered = 0
    var landed = meta()
    try run(pasteParts(typing: "ab\ncd"), pasteboard, effect: watch, unixNow: tick,
            postPaste: { _ = pasteboard.appReads(); characters += 2; unix += 100; return true }, postReturn: { characters += 1; unix += 100; return true },
            entered: &entered, meta: &landed)
    XCTAssertEqual(posts(landed), [["key": "commandV", "at": 1_700_000_000_007, "doneAt": 1_700_000_000_114],
                                   ["key": "return", "at": 1_700_000_000_121, "doneAt": 1_700_000_000_228],
                                   ["key": "commandV", "at": 1_700_000_000_235, "doneAt": 1_700_000_000_342]])
    // Stopped by the check at the second ⌘V's post: the two posts that went, and nothing for the one withheld.
    characters = 0
    unix = 1_700_000_000_000
    var checks = 0
    var stopped = meta()
    XCTAssertThrowsError(try run(pasteParts(typing: "ab\ncd"), pasteboard, effect: watch, unixNow: tick, checkInFlight: {
      checks += 1
      if checks == 6 { throw userChanged("Chrome") }
    }, postPaste: { _ = pasteboard.appReads(); characters += 2; unix += 100; return true }, postReturn: { characters += 1; unix += 100; return true },
       entered: &entered, meta: &stopped))
    XCTAssertEqual(posts(stopped), [["key": "commandV", "at": 1_700_000_000_007, "doneAt": 1_700_000_000_114],
                                    ["key": "return", "at": 1_700_000_000_121, "doneAt": 1_700_000_000_228]])
  }

  // MARK: The Return between lines (#187, the slot of 2026-11-01)

  /// A field whose Return lands `lateMs` after its post (its newline and caret move), and whose pastes land only while
  /// `lands` says so: the reading on the fake clock, for the tests of the Return between lines.
  private final class LateReturnField {
    var characters = 0
    var returnAt: [Double] = []
    var lateMs: Double = 10
    var returnLands = true
    func reading(_ clock: Double) -> EffectReading {
      let returns = returnLands ? returnAt.filter { clock >= $0 + lateMs }.count : 0
      return EffectReading(range: [characters + returns, 0], characters: characters + returns)
    }
  }

  /// The live false success of 2026-11-01 (B#3.5, `줄1⏎줄2` into Chrome): line 2's ⌘V never landed, but its baseline was
  /// taken right after the Return was posted, before the Return's own effect showed, so the Return's late newline
  /// "confirmed" line 2 a poll later. The Return's effect is settled first: line 2's baseline holds it, and only line 2's
  /// own paste could confirm line 2, which here never lands.
  func testAReturnThatLandsLateNeverConfirmsTheNextLine() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let field = LateReturnField()
    var pastes = 0
    var entered = 0
    var meta = meta()
    clock = 0
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect { [unowned self] in field.reading(clock) }, postPaste: {
      _ = pasteboard.appReads()
      pastes += 1
      if pastes == 1 { field.characters += 1 }  // line 1 lands; line 2 is read and never inserted
      return true
    }, postReturn: { [unowned self] in field.returnAt.append(clock); return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "pasteUnconfirmed")
    }
    XCTAssertEqual(entered, 2, "line 1 and its Return, never line 2")
    XCTAssertEqual(diagnostics(meta)["line"] as? Int, 2)
    XCTAssertEqual(diagnostics(meta)["stage"] as? String, "effect")
    XCTAssertEqual(diagnostics(meta)["confirmed"] as? Bool, false)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    let records = try? XCTUnwrap(diagnostics(meta)["perLine"] as? [[String: Any]])
    XCTAssertEqual(records?.last?["baseline"] as? [String: AnyHashable], ["range": [2, 0], "characters": 2], "line 2's baseline holds the Return")
  }

  /// A Return whose effect never shows within the bound: the line it opens is unconfirmed at the Return's own stage, never
  /// a success; that line is never pasted, the Return is not counted, and the sentence says so with what was confirmed.
  func testAReturnWhoseEffectNeverShowsLeavesItsLineUnconfirmedAtItsStage() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let field = LateReturnField()
    field.returnLands = false
    var log: [String] = []
    var entered = 0
    let bareMeta = meta()
    var meta = bareMeta
    clock = 0
    XCTAssertThrowsError(try run(pasteParts(typing: "ab\ncd"), pasteboard, effect: effect { [unowned self] in field.reading(clock) }, postPaste: {
      log.append("paste " + (pasteboard.appReads() ?? "nil"))
      field.characters += 2
      return true
    }, postReturn: { [unowned self] in log.append("Return"); field.returnAt.append(clock); return true }, entered: &entered, meta: &meta)) { error in
      let typed = typedPasteError(error as! EngineError, entered: entered, total: 5, line: meta.paste?.line, lines: meta.paste?.lines)
      XCTAssertEqual(typed.errorName, "pasteUnconfirmed")
      XCTAssertEqual(typed.message, returnUnconfirmed.message + " Confirmed entered: 2 of 5 characters (1 of 2 lines complete); line 2 is in an unknown state.")
    }
    XCTAssertEqual(log, ["paste ab", "Return"], "line 2 never pasted")
    XCTAssertEqual(entered, 2, "line 1 only: the Return was never seen")
    XCTAssertEqual(clock, 2_000, accuracy: 30, "the effect wait's bound")
    let wire = diagnostics(meta)
    XCTAssertEqual(wire["line"] as? Int, 2)
    XCTAssertEqual(wire["stage"] as? String, "returnEffect")
    XCTAssertEqual(wire["confirmed"] as? Bool, false)
    XCTAssertEqual(wire["restore"] as? String, "restored")
    let records = try XCTUnwrap(wire["perLine"] as? [[String: Any]])
    XCTAssertEqual(records.count, 2)
    XCTAssertEqual(records[1]["stage"] as? String, "returnEffect")
    let opening = try XCTUnwrap(records[1]["openingReturn"] as? [String: Any])
    XCTAssertEqual(opening["settle"] as? String, "timeout")
    XCTAssertEqual(opening["settleMs"] as? Double ?? 0, 2_000, accuracy: 30)
    XCTAssertNil(opening["toCommandVMs"], "no ⌘V followed")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])

    // The request's deadline ends the settle first: its stage's error, recorded as "deadline".
    let short = LateReturnField()
    short.returnLands = false
    var shortEntered = 0
    var shortMeta = bareMeta
    clock = 0
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect { [unowned self] in short.reading(clock) },
                                 remainingMs: { [unowned self] in 300 - clock },
                                 postPaste: { _ = pasteboard.appReads(); short.characters += 1; return true },
                                 entered: &shortEntered, meta: &shortMeta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "pasteUnconfirmed")
    }
    let shortOpening = (diagnostics(shortMeta)["perLine"] as? [[String: Any]])?.last?["openingReturn"] as? [String: Any]
    XCTAssertEqual(shortOpening?["settle"] as? String, "deadline")
    XCTAssertEqual(clock, 300, accuracy: 30)
  }

  /// A Return whose effect never shows while the user copies during its settle: the Return's own error, not the
  /// conflict (no one's contents were pasted at that stage), and the human's copy is kept.
  func testAMovedCountDuringAReturnsSettleKeepsItsOwnError() {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    var characters = 0
    clock = 0
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect { EffectReading(range: nil, characters: characters) },
                                 postPaste: { _ = pasteboard.appReads(); characters += 1; return true },
                                 postReturn: { pasteboard.userCopies("human copy"); return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.message, returnUnconfirmed.message)
    }
    XCTAssertEqual(pasteboard.strings(), ["human copy"])
  }

  /// The per-line records: one per line reached, oldest first, value-free (counts and offsets, never text), each with
  /// its stage, whether it was confirmed and by which channel, its waits and times against its own ⌘V, and the Return
  /// that opened it with its post-to-settle and post-to-⌘V times; an empty line between two Returns has its Return's
  /// record only, and the top-level fields stay the last line's.
  func testThePerLineRecords() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let field = LateReturnField()
    var entered = 0
    var meta = meta()
    clock = 0
    try run(pasteParts(typing: "ab\n\ncd"), pasteboard, effect: effect { [unowned self] in field.reading(clock) }, postPaste: { [unowned self] in
      _ = pasteboard.appReads()
      clock += 1
      field.characters += 2
      return true
    }, postReturn: { [unowned self] in field.returnAt.append(clock); return true }, entered: &entered, meta: &meta)
    XCTAssertEqual(entered, 6)
    let wire = diagnostics(meta)
    XCTAssertEqual(wire["line"] as? Int, 3, "the top level is the last line's")
    XCTAssertEqual(wire["lines"] as? Int, 3)
    XCTAssertEqual(wire["effectWait"] as? String, "reading")
    let records = try XCTUnwrap(wire["perLine"] as? [[String: Any]])
    XCTAssertEqual(records.map { $0["line"] as? Int }, [1, 2, 3])

    let first = records[0]
    XCTAssertEqual(first["stage"] as? String, "effect")
    XCTAssertEqual(first["confirmed"] as? Bool, true)
    XCTAssertEqual(first["effectWait"] as? String, "reading")
    XCTAssertEqual(first["readWait"] as? String, "handedOver")
    XCTAssertEqual(first["effectAfterPostMs"] as? Double, 1, "seen at the first poll, 1 ms after ⌘V")
    XCTAssertEqual(first["baseline"] as? [String: AnyHashable], ["range": [0, 0], "characters": 0])
    XCTAssertEqual(first["confirming"] as? [String: AnyHashable], ["range": [2, 0], "characters": 2])
    XCTAssertNil(first["openingReturn"])

    let empty = records[1]
    XCTAssertEqual(empty["stage"] as? String, "returnEffect")
    XCTAssertNil(empty["confirmed"], "nothing pasted on it")
    XCTAssertEqual(empty["baseline"] as? [String: AnyHashable], ["range": [2, 0], "characters": 2], "taken before its Return")
    XCTAssertEqual(empty["openingReturn"] as? [String: AnyHashable], ["settle": "reading", "settleMs": 50.0],
                   "moved at the poll after its 10 ms and held one interval more")

    let last = records[2]
    XCTAssertEqual(last["baseline"] as? [String: AnyHashable], ["range": [4, 0], "characters": 4], "both Returns in it")
    XCTAssertEqual(last["confirming"] as? [String: AnyHashable], ["range": [6, 0], "characters": 6])
    let opening = try XCTUnwrap(last["openingReturn"] as? [String: Any])
    XCTAssertEqual(opening["settle"] as? String, "reading")
    XCTAssertEqual(opening["toCommandVMs"] as? Double, 50, "its ⌘V right after the settle")
    for record in records {
      let keys = Set(record.keys)
      XCTAssertTrue(keys.isSubset(of: ["line", "stage", "confirmed", "keyFocusAtPaste", "readWait", "readWaitMs", "readAfterPostMs",
                                       "firstReadAfterPostMs", "effectWait", "effectWaitMs", "effectAfterPostMs", "baseline", "confirming",
                                       "openingReturn"]), "\(keys)")
    }
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// A Return after the last line is not settled (no later baseline depends on it; a search field's submitting Return
  /// may change nothing), as before: counted, with no record of its own.
  func testATrailingReturnIsNotSettled() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    var entered = 0
    var meta = meta()
    clock = 0
    try run(pasteParts(typing: "ab\n"), pasteboard, effect: effect { EffectReading(range: nil, characters: characters) },
            postPaste: { _ = pasteboard.appReads(); characters += 2; return true }, entered: &entered, meta: &meta)
    XCTAssertEqual(entered, 3)
    XCTAssertEqual(clock, 0, "no settle waited")
    XCTAssertEqual(diagnostics(meta)["line"] as? Int, 1)
    XCTAssertEqual((diagnostics(meta)["perLine"] as? [[String: Any]])?.count, 1)
  }

  /// With nothing to see a Return by (the baseline empty, no trusted source), the settle answers at once and the next
  /// line is answered by its read after ⌘V, as a line with no channel is.
  func testWithNoChannelAReturnIsNotWaitedFor() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var entered = 0
    var meta = meta()
    clock = 0
    let outcome = try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect(reading: { EffectReading() }), postPaste: { [unowned self] in
      clock += 1
      _ = pasteboard.appReads()
      return true
    }, entered: &entered, meta: &meta)
    XCTAssertEqual(outcome, PasteOutcome(pastedLines: 2, unconfirmedLines: 2))
    XCTAssertEqual(entered, 3)
    XCTAssertEqual(clock, 2, "no wait beyond the two reads")
    let opening = (diagnostics(meta)["perLine"] as? [[String: Any]])?.last?["openingReturn"] as? [String: Any]
    XCTAssertEqual(opening?["settle"] as? String, "noChannel")
  }

  /// A text that begins with a newline into a field seen only by its notifications: the Return's sole notification,
  /// arriving while the Return's delivery guard runs, counts for its settle (the review of 0d888300..c32bec9c, finding
  /// 2): the gate is armed before the Return is posted, as it is for a ⌘V.
  func testAReturnsNotificationDuringItsDeliveryGuardCountsForItsSettle() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let watch = effect(observer: true, reading: { EffectReading() })
    var log: [String] = []
    var entered = 0
    var meta = meta()
    clock = 0
    try runPaste(pasteParts(typing: "\nab"), pasteboard: pasteboard.access, effect: watch, readTimeoutMs: 0, mainProbe: { $0() },
                 deliver: { post in
                   post()
                   watch.notification()  // the field's only report of the event, inside the guard's samples
                   return nil
                 }, checkInFlight: {}, postPaste: {
                   log.append("paste " + (pasteboard.appReads() ?? "nil"))
                   return true
                 }, postReturn: { log.append("Return"); return true }, entered: &entered, meta: &meta)
    XCTAssertEqual(log, ["Return", "paste ab"])
    XCTAssertEqual(entered, 3, "the newline and the line")
    let opening = (diagnostics(meta)["perLine"] as? [[String: Any]])?.last?["openingReturn"] as? [String: Any]
    XCTAssertEqual(opening?["settle"] as? String, "notification")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// A Return whose effect half-lands across the settle's bound (the review of 0d888300..c32bec9c, finding 3: the range
  /// moved at 1975 ms, the count at 2025 ms) is unconfirmed at its stage: the settle never saw the reading hold, so it
  /// is no success, and the next line, never pasted, cannot be "confirmed" by the Return's late count.
  func testAReturnThatMovesOnlyAtTheBoundIsUnconfirmed() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    var returnAt: Double?
    var log: [String] = []
    var entered = 0
    var meta = meta()
    clock = 0
    let reading = { [unowned self] () -> EffectReading in
      let since = returnAt.map { clock - $0 } ?? -1
      return EffectReading(range: [characters + (since >= 1_975 ? 1 : 0), 0], characters: characters + (since >= 2_025 ? 1 : 0))
    }
    XCTAssertThrowsError(try run(pasteParts(typing: "a\nb"), pasteboard, effect: effect(reading: reading), postPaste: {
      log.append("paste " + (pasteboard.appReads() ?? "nil"))
      if log.count == 1 { characters += 1 }  // line 1 lands; a line 2 would be read and never inserted
      return true
    }, postReturn: { [unowned self] in log.append("Return"); returnAt = clock; return true }, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.message, returnUnconfirmed.message)
    }
    XCTAssertEqual(log, ["paste a", "Return"], "line 2 never pasted")
    XCTAssertEqual(entered, 1, "line 1 only")
    let wire = diagnostics(meta)
    XCTAssertEqual(wire["stage"] as? String, "returnEffect")
    XCTAssertEqual(wire["confirmed"] as? Bool, false)
    let opening = (wire["perLine"] as? [[String: Any]])?.last?["openingReturn"] as? [String: Any]
    XCTAssertEqual(opening?["settle"] as? String, "timeout")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
  }

  /// The settle on its own: a reading must move and then hold one interval; a trusted notification after the Return's
  /// post counts only with no baseline; a reading that came back after the time ran out is not accepted.
  func testTheReturnsSettle() {
    var characters = 0
    var reads = 0
    let watch = effect { reads += 1; return EffectReading(range: nil, characters: characters) }
    clock = 0
    watch.begin()
    watch.keyPosted(at: 0)
    XCTAssertEqual(watch.settle(timeoutMs: 100, intervalMs: 25), .timeout)
    characters = 1
    watch.begin()
    characters = 2
    clock = 0
    XCTAssertEqual(watch.settle(timeoutMs: 100, intervalMs: 25), .reading)
    XCTAssertEqual(clock, 25, "moved at once, held at the next poll")

    let trusted = effect(observer: true, reading: { EffectReading() })
    trusted.begin()
    trusted.notification()  // before the Return: not its effect
    clock = 0
    trusted.keyPosted(at: 0)
    XCTAssertEqual(trusted.settle(timeoutMs: 50, intervalMs: 25), .timeout)
    trusted.notification()
    XCTAssertEqual(trusted.settle(timeoutMs: 50, intervalMs: 25), .notification)

    var slowReads = 0
    let slow = PasteEffect(readWithin: { [unowned self] _ in  // the baseline, then a moved reading 500 ms late
      slowReads += 1
      clock += 500
      return EffectReading(range: nil, characters: slowReads > 1 ? 1 : 0)
    }, now: { [unowned self] in clock }, sleep: { [unowned self] in clock += $0 })
    slow.begin()
    clock = 0
    slow.keyPosted(at: 0)
    XCTAssertEqual(slow.settle(timeoutMs: 100, intervalMs: 25), .timeout)
  }

  /// #405: a paste into a password field (9 characters, 2 selected) confirms only once its count moved by exactly the
  /// paste less the selection, and neither answer nor meta carries any of the field's numbers.
  func testAPasteIntoAPasswordFieldIsJudgedInsideTheEngineAndReportsNoCount() throws {
    for (after, confirmed) in [(13, true), (12, false)] {
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      var characters = 9
      var entered = 0
      var meta = meta()
      let watch = effect { EffectReading(range: [characters - 2, 2], characters: characters, secure: true) }
      var answer = ""
      do {
        try run([.content(plain("hunter"), units: 6)], pasteboard, effect: watch, postPaste: {
          _ = pasteboard.appReads()
          characters = after
          return true
        }, entered: &entered, meta: &meta)
      } catch let error as EngineError {
        answer = error.message
      }
      XCTAssertEqual(answer.isEmpty, confirmed, "count \(after)")
      XCTAssertEqual(meta.paste?.confirmed, confirmed, "count \(after)")
      let text = String(data: try JSONSerialization.data(withJSONObject: diagnostics(meta), options: [.sortedKeys]), encoding: .utf8)!
      XCTAssertFalse(text.contains("\"characters\"") || text.contains("\"range\""), text)
      XCTAssertTrue(text.contains("\"secure\":true"), text)
      XCTAssertFalse(answer.contains("9") || answer.contains("\(after)"), answer)
    }
  }

  /// #405: a markup paste into a password field is judged against the plain text it delivers, not the markup's length.
  func testAMarkupPasteIntoAPasswordFieldIsJudgedByItsPlainText() throws {
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var characters = 0
    var entered = 0
    var meta = meta()
    let markup = "<b>hunter</b>"
    let representations = [PasteRepresentation(type: .html, data: Data(markup.utf8)), PasteRepresentation(type: .string, data: Data("hunter".utf8))]
    try run([.content(representations, units: markup.utf16.count)], pasteboard, effect: effect { EffectReading(range: [characters, 0], characters: characters, secure: true) },
            postPaste: {
              _ = pasteboard.appReads()
              characters = 6
              return true
            }, entered: &entered, meta: &meta)
    XCTAssertEqual(meta.paste?.confirmed, true)
  }
}


// MARK: The paste's activation

/// type_text's paste route through `engine`, read back over `field` (TypeReadbackTests' fake, #361), with no selection,
/// settle or pending click.
@discardableResult
private func typeByPaste(_ engine: Engine, _ text: String, _ target: PasteTarget, _ context: ExecutionContext,
                         field: FakeField = FakeField(value: "", range: NSRange(location: 0, length: 0)), selection: NSRange? = nil,
                         noFocus: Bool = false, claim: ReadbackIdentity? = nil, app given: FakeApp? = nil,
                         lookup: (() -> ReadbackFound<FakeField>?)? = nil, meta: inout InputMeta) throws -> String? {
  var reads = (given ?? FakeApp(noFocus ? nil : field)).reads
  // Found by the walk (its role alone) or the marker route (its role and subrole), which classified it.
  if let claim { reads.focused = { .field(field, by: claim.subrole == nil ? .walk : .marker, identity: claim) } }
  if let lookup { reads.focused = lookup }
  return try engine.typeTextByPaste(text, target, context, selection: selection, settle: { false }, pointerPending: { false },
                                    reads: reads, meta: &meta)
}

final class PasteActivationTests: XCTestCase {
  private let target: pid_t = 990_001, user: pid_t = 990_002

  /// The paste's route-3 activation fails its guard: refused before the pasteboard is touched, and the guard's duration
  /// kept in the meta for the diagnosis, as a click's is (whole-milestone review, P3), on paste and on type_text's paste
  /// route alike.
  func testAFailedGuardKeepsItsDurationOnBothPastePaths() throws {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user, frontmostAfterPost: target)
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                          intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                          pasteboard: { pasteboard.access }, pasteActivation: seam.system)
      let context = ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0,
                                     deadline: unixMilliseconds() + 60_000, lineage: nil)
      let app = ResolvedApp(appPath: "/Applications/TextEdit.app", bundleIdentifier: nil, displayName: "TextEdit", running: nil)
      let pasteTarget = PasteTarget(app: app, pid: target, application: AXUIElementCreateApplication(target), keyboard: target,
                                    guarding: .off(app: "TextEdit"))
      var meta = InputMeta(context)
      var entered = 0
      XCTAssertThrowsError(try typed
        ? String(describing: typeByPaste(engine, "x\ny", pasteTarget, context, meta: &meta))
        : String(describing: engine.pasteOperation([.content(plain("x"), units: 1)], pasteTarget, context, entered: &entered, meta: &meta))) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "activationFailed", typed ? "type_text" : "paste")
      }
      XCTAssertEqual(meta.inputRoute, .paste)
      XCTAssertNotNil(meta.activationGuardMs, "the failed guard's duration is kept for the diagnosis (\(typed ? "type_text" : "paste"))")
      XCTAssertNil(meta.startedAt, "nothing was posted")
      XCTAssertEqual(meta.wire["beforeInput"] as? Bool, true, "#602: before the operation's keys (\(typed ? "type_text" : "paste"))")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "the pasteboard was never touched")
    }
  }
}

extension PasteActivationTests {
  /// The paste rechecks the intervention guard once the registry's lock is held: a user event after the paste lock's
  /// check, while the paste waited for the activation, stops it before the activation and the pasteboard (the second
  /// review, finding 5).
  func testAUserEventWhileThePasteWaitsForTheActivationStopsIt() {
    let seam = GuardSeam(frontmost: 990_002)
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                        pasteboard: { pasteboard.access }, pasteActivation: seam.system)
    let context = ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0,
                                   deadline: unixMilliseconds() + 60_000, lineage: nil)
    let app = ResolvedApp(appPath: "/Applications/TextEdit.app", bundleIdentifier: nil, displayName: "TextEdit", running: nil)
    var reads = 0
    var lockedAtSecondCheck = false
    // The first check (after the paste lock) sees nothing; the user's event lands before the second (under the registry).
    let guarding = InterventionGuard(detection: true, verdict: .proceed, app: "TextEdit", start: 0, latest: {
      reads += 1
      if reads == 2 { lockedAtSecondCheck = engine.heldActivations.isLocked }
      return reads >= 2 ? AttributedEvent(sequence: 1, at: 2) : nil
    }, lastAtCheck: nil)
    let target: pid_t = 990_001
    let pasteTarget = PasteTarget(app: app, pid: target, application: AXUIElementCreateApplication(target), keyboard: target, guarding: guarding)
    var meta = InputMeta(context)
    var entered = 0
    XCTAssertThrowsError(try engine.pasteOperation([.content(plain("x"), units: 1)], pasteTarget, context, entered: &entered, meta: &meta)) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened")
    }
    XCTAssertTrue(lockedAtSecondCheck, "the recheck runs under the registry's lock")
    XCTAssertEqual(meta.wire["beforeInput"] as? Bool, true, "#602: stopped before runPaste")
    XCTAssertTrue(seam.posts.isEmpty, "no activation")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"], "the pasteboard was never touched")
  }
}

extension PasteActivationTests {
  /// The engine's trust decision for a paste's observer (#187): a Chromium app's is untrusted until the engine's
  /// enablement holds for the process, then trusted; another app's is trusted; no observer is no source.
  func testAChromiumAppsObserverIsTrustedOnlyOnceItsEnablementHolds() throws {
    let bundle = FileManager.default.temporaryDirectory.appendingPathComponent("cua-187-\(UUID().uuidString)/Fake Chrome.app")
    try FileManager.default.createDirectory(at: bundle.appendingPathComponent("Contents"), withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: bundle.deletingLastPathComponent()) }
    try (["NSPrincipalClass": "BrowserCrApplication"] as NSDictionary).write(to: bundle.appendingPathComponent("Contents/Info.plist"))
    let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false })
    let chrome = ResolvedApp(appPath: bundle.path, bundleIdentifier: nil, displayName: "Fake Chrome", running: nil)
    let textEdit = ResolvedApp(appPath: "/System/Applications/TextEdit.app", bundleIdentifier: nil, displayName: "TextEdit", running: nil)
    XCTAssertEqual(engine.pasteNotificationSource(registered: true, app: chrome, pid: target), .untrusted)
    XCTAssertEqual(engine.pasteNotificationSource(registered: true, app: textEdit, pid: target), .trusted)
    XCTAssertEqual(engine.pasteNotificationSource(registered: false, app: textEdit, pid: target), .none)
    var value = false
    let access = EnablementAccess(listed: { ["AXManualAccessibility"] }, readRole: {}, read: { _ in value },
                                  write: { _, written in value = written; return .success }, current: { true })
    let launched = processGeneration(launchDate: nil, pid: target)
    XCTAssertEqual(engine.webAccessibility.enable(pid: target, launched: launched, connection: 1, access: access), "AXManualAccessibility")
    XCTAssertEqual(engine.pasteNotificationSource(registered: true, app: chrome, pid: target), .trusted)
    engine.webAccessibility.release(connection: 1, immediately: true)  // end_task (#292)
    XCTAssertEqual(engine.pasteNotificationSource(registered: true, app: chrome, pid: target), .untrusted, "written back")
  }
}

// MARK: The paste's activation click (#187: an activation never leaves an arm)

/// Every event route 3 was asked to post, kept whole (the activation click's window fields are read from them).
private final class PostedEvents {
  var events: [CGEvent] = []
}

extension PasteActivationTests {
  /// Chrome's window and its AXActivationPoint outside the frame (U13's corner).
  private static let chromeFrame = CGRect(x: 80, y: 60, width: 610, height: 860)
  private static let outsidePoint = CGPoint(x: -1, y: 1441)

  /// A paste through the engine into a window the seam places (frame and number 41) whose activation point lies outside
  /// its frame, stopped by a user event at the in-flight check just before ⌘V (the third: after the paste lock's and the
  /// activation's), so nothing reaches the real desktop. The meta it stopped with.
  private func pasteStoppedBeforeCommandV(seam: GuardSeam, posted: PostedEvents, typed: Bool = false) -> InputMeta {
    seam.activationPoint = Self.outsidePoint
    var system = seam.system
    let post = system.post
    system.post = { event, pid in
      posted.events.append(event.copy()!)
      post(event, pid)
    }
    system.windowPlacement = { _, _ in (Self.chromeFrame, 41) }
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
                        pasteboard: { pasteboard.access }, pasteActivation: system)
    let context = ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0,
                                   deadline: unixMilliseconds() + 60_000, lineage: nil)
    let app = ResolvedApp(appPath: "/Applications/TextEdit.app", bundleIdentifier: nil, displayName: "Chrome", running: nil)
    var checks = 0
    let guarding = InterventionGuard(detection: true, verdict: .proceed, app: "Chrome", start: 0, latest: {
      checks += 1
      return checks >= 3 ? AttributedEvent(sequence: 1, at: 2) : nil
    }, lastAtCheck: nil)
    let pasteTarget = PasteTarget(app: app, pid: target, application: AXUIElementCreateApplication(target), keyboard: target, guarding: guarding)
    var meta = InputMeta(context)
    var entered = 0
    XCTAssertThrowsError(try typed
      ? String(describing: typeByPaste(engine, "x\ny", pasteTarget, context, meta: &meta))
      : String(describing: engine.pasteOperation([.content(plain("x"), units: 1)], pasteTarget, context, entered: &entered, meta: &meta))) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened", "stopped before ⌘V")
    }
    XCTAssertEqual(checks, 3, "the stop is the check just before ⌘V")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"], "restored")
    XCTAssertEqual(meta.wire["beforeInput"] as? Bool, true, "#602: the activation's click went, no ⌘V")
    return meta
  }

  /// The paste route's activation (paste and type_text alike): the inert click pair goes at Chrome's outside point,
  /// which lies far beyond the frame, right after subtype 1, with route 3's activation click recipe (the window's number
  /// in the NSEvent and in fields 91 and 92, no flags, subtype 3), so the window is key before ⌘V. The activation's guard
  /// still runs after it and repairs a raise; the deactivation still follows; the meta records where the point lay and
  /// the click's kind. What the slot's B arm did, now with no switch.
  func testThePastesActivationPostsTheInertClickAtTheOutsidePointAndStillGuards() throws {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = true  // the target's window found above the user's at the guard's first sample, repaired
      let posted = PostedEvents()
      let meta = pasteStoppedBeforeCommandV(seam: seam, posted: posted, typed: typed)
      XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp), .appKit(2)], typed ? "type_text" : "paste")
      XCTAssertEqual(seam.posts[1].location, Self.outsidePoint)
      XCTAssertEqual(seam.posts[2].location, Self.outsidePoint)
      XCTAssertEqual(seam.posts[1].flags, [], "no ⌘: an activation click, not route 2's")
      for event in posted.events[1...2] {
        XCTAssertEqual(event.getIntegerValueField(CGEventField(rawValue: 91)!), 41, "kCGMouseEventWindowUnderMousePointer")
        XCTAssertEqual(event.getIntegerValueField(CGEventField(rawValue: 92)!), 41, "…ThatCanHandleThisEvent")
        XCTAssertEqual(NSEvent(cgEvent: event)?.windowNumber, 41, "the NSEvent's window number")
        XCTAssertEqual(event.getIntegerValueField(.mouseEventSubtype), 3)
      }
      XCTAssertEqual(seam.raises, 1, "the activation's guard repaired the raise")
      XCTAssertNotNil(meta.activationGuardMs)
      XCTAssertEqual(meta.activationClick, .outsideFrame, "the activation point's own decision")
      XCTAssertEqual(meta.wire["activationClickKind"] as? NSDictionary, ["kind": "inertOutside", "point": "activationPoint", "when": "early"])
      let record = try XCTUnwrap(meta.paste?.wire["focusEnforcement"] as? [String: Any])
      XCTAssertEqual(record["activated"] as? Bool, true)
      XCTAssertEqual(record["point"] as? String, "outside")
      XCTAssertEqual(record["click"] as? NSDictionary, ["kind": "inertOutside", "point": "activationPoint", "when": "early"])
      XCTAssertNil(record["arm"], "no switch, no arm")
      XCTAssertNil(record["liftedClick"], "retired: `click` says what was posted")
      XCTAssertNil(record["clickToCommandVMs"], "stopped before ⌘V: no time to it")
      XCTAssertEqual(seam.holds, 1, "one screen-update hold for the paste")
      XCTAssertEqual(seam.releases, 1, "a stop before the first ⌘V ends the hold the activation left open")
      XCTAssertNil(meta.delivery, "no event of the paste's own went out: no delivery guard")
    }
  }

  // MARK: The delivery guard and the after-action watch on the paste route (#200's, the slot of 2026-11-01)

  /// A paste through the engine to its end on the seam, into a window it places (frame and number 41): the paste's keys
  /// go out through route 3's post (the seam's), the fake app reads the pasteboard at each ⌘V's key down into its field
  /// (type_text's, which its read-back reads, #361), and `onKeyDown` runs at each key down with its key code (⌘V's 0x09,
  /// Return's 0x24). `before` runs on the engine first (another holder's activation). The meta it answered with.
  private func pasteToItsEnd(_ text: String, typed: Bool, seam: GuardSeam, connection: ConnectionState, pasteboard: TestPasteboard,
                             onKeyDown: @escaping (CGKeyCode) -> Void = { _ in }, keyboard: pid_t? = nil,
                             reread: (() throws -> KeyTarget)? = nil, deadlineMs: Int64 = 60_000,
                             effectReading: ((AXUIElement, Double) -> EffectReading?)? = nil,
                             app fakeApp: FakeApp? = nil, notifies: Bool = false, onEvent: @escaping (CGEvent) -> Void = { _ in },
                             lookup: (() -> ReadbackFound<FakeField>?)? = nil,
                             intervention: InterventionMonitor = InterventionMonitor(listenGranted: { false }),
                             keyTargetReads: KeyTargetReads = .live(),
                             prepare: ((Engine, ResolvedApp, ExecutionContext) throws -> (guarding: InterventionGuard, keyboard: pid_t))? = nil,
                             field given: FakeField? = nil, selection: NSRange? = nil, noFocus: Bool = false, claim: ReadbackIdentity? = nil,
                             thrown: ((Error) -> Void)? = nil,
                             before: (Engine, ActivationSystem) throws -> Void = { _, _ in }) throws -> InputMeta {
    let field = given ?? FakeField(value: "", range: NSRange(location: 0, length: 0))
    var system = seam.system
    let post = system.post
    // #600: a field whose only reports are its notifications, posted to the paste's watch once the app took each event.
    var watch: PasteEffect?
    system.post = { event, pid in
      if event.type == .keyDown {
        let code = CGKeyCode(event.getIntegerValueField(.keyboardEventKeycode))
        if code == 0x09, let pasted = pasteboard.appReads() { field.deliver(Array(pasted.utf16)) }
        if code == returnKeyCode { field.deliver([0x0D]) }
        onKeyDown(code)
      }
      if [.keyDown, .keyUp, .flagsChanged].contains(event.type) { onEvent(event) }
      post(event, pid)
      if notifies, event.type == .keyUp { watch?.notification() }
    }
    system.windowPlacement = { _, _ in (Self.chromeFrame, 41) }
    let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        intervention: intervention, screenLocked: { false },
                        pasteboard: { pasteboard.access }, pasteActivation: system, pasteEffectReading: effectReading,
                        pasteNotifications: notifies ? { watch = $0; return .trusted } : nil, keyTargetReads: keyTargetReads)
    let context = ExecutionContext(connection: connection, receivedAt: 1, hidIdleMs: 0, deadline: unixMilliseconds() + deadlineMs, lineage: nil)
    let app = ResolvedApp(appPath: "/Applications/TextEdit.app", bundleIdentifier: nil, displayName: "TextEdit", running: nil)
    let prepared = try prepare?(engine, app, context)
    let pasteTarget = PasteTarget(app: app, pid: target, application: AXUIElementCreateApplication(target),
                                  keyboard: prepared?.keyboard ?? keyboard ?? target,
                                  guarding: prepared?.guarding ?? .off(app: "TextEdit"), reread: reread)
    try before(engine, system)
    var meta = InputMeta(context)
    var entered = 0
    if typed, let thrown {
      do {
        try typeByPaste(engine, text, pasteTarget, context, field: field, selection: selection, noFocus: noFocus, claim: claim, app: fakeApp,
                        lookup: lookup, meta: &meta)
      } catch { thrown(error) }
    } else if typed {
      try typeByPaste(engine, text, pasteTarget, context, field: field, meta: &meta)
      if given == nil { XCTAssertEqual(meta.typeReadback?.confirmed, true, "read back") }
    } else {
      try engine.pasteOperation([.content(plain(text), units: text.utf16.count)], pasteTarget, context, entered: &entered, meta: &meta)
    }
    return meta
  }

  /// #587 on the paste route (a background app's, whose source is not known): a focused element that is not a text field
  /// is pasted into and answered as the keyed route answers it, success with the note, unconfirmed.
  func testTypeTextsPasteRouteIntoANonTextFieldAnswersSuccessWithTheNote() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let pasteboard = TestPasteboard()
    let row = FakeField(value: nil, range: nil)
    row.role = "AXOutline"
    let meta = try pasteToItsEnd("Documents", typed: true, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                 field: row)
    XCTAssertEqual(meta.note, readbackUnreadNote(.notTextField))
    XCTAssertEqual(meta.typeReadback?.reason, .notTextField)
    XCTAssertEqual(meta.typeReadback?.confirmed, false)
    XCTAssertEqual(meta.entered, 9)
  }

  /// P2-6 on the paste route: a focused element that is not a text field under select_text's range pastes nothing
  /// (`selectionChanged`), the pasteboard untouched.
  /// Ruling 1247 (e) as well: no focused element found under select_text's range pastes nothing; and ruling 1249 (2): an
  /// editor the walk found by its role that now reads AXGroup pastes nothing either.
  func testTypeTextsPasteRouteIntoANonTextFieldUnderSelectTextsRangePastesNothing() throws {
    let walked = ReadbackIdentity(role: "AXTextField", subrole: nil, secure: false)
    for (noFocus, claim) in [(false, nil), (true, nil), (false, walked)] as [(Bool, ReadbackIdentity?)] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      let row = FakeField(value: nil, range: nil)
      row.role = "AXOutline"
      var error: Error?
      var keys = 0
      let meta = try pasteToItsEnd("Documents", typed: true, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                   onKeyDown: { _ in keys += 1 }, field: row, selection: NSRange(location: 0, length: 3), noFocus: noFocus,
                                   claim: claim, thrown: { error = $0 })
      XCTAssertTrue((error as? EngineError)?.message.hasPrefix("Nothing was typed") ?? false, "noFocus \(noFocus): \(String(describing: error))")
      XCTAssertEqual(keys, 0, "noFocus \(noFocus): no ⌘V")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "noFocus \(noFocus)")
      XCTAssertEqual(meta.typeReadback?.reason, .selectionChanged, "noFocus \(noFocus)")
    }
  }

  /// Ruling 1250 on the paste route: the snapshot's classification points (the lookup's against the snapshot's first
  /// read, #359's wait, a value read's retry) × every transition of a text field × select_text's range pending or not.
  /// R2: under the range, every answer but proceeding pastes nothing (no ⌘V, the pasteboard untouched); with nothing
  /// pending, the text is pasted (one ⌘V) and the answer is R1's.
  func testTypeTextsPasteRouteHoldsTheSnapshotsClassificationAndTheRange() throws {
    let walked = ReadbackIdentity(role: "AXTextField", subrole: nil, secure: false)
    let marked = ReadbackIdentity(role: "AXTextField", subrole: .absent, secure: false)
    // (name, claim, prepare, the classification read that is the point's: its role read's number and whether before any
    // value read), the wait only under the range.
    let points: [(String, ReadbackIdentity?, (FakeField) -> Void, (FakeField) -> Bool, Bool)] = [
      ("lookup (walk) → snapshot", walked, { _ in }, { $0.count("role") == 0 }, false),
      ("lookup (marker) → snapshot", marked, { _ in }, { $0.count("role") == 0 }, false),
      ("#359's wait", nil, { _ in }, { $0.count("role") == 1 && $0.count("value") == 0 }, true),
      ("a snapshot read's retry", nil, { $0.failing["value"] = 1 }, { $0.count("value") >= 1 }, false),
    ]
    let transitions: [(String, String?, ReadbackSubrole?, Bool, String?)] = [
      ("unchanged", nil, nil, false, nil),
      ("text → text", "AXTextArea", nil, false, "fieldChanged"),
      ("text → non-text", "AXGroup", nil, false, "fieldChanged"),
      ("open → secure by role", "AXSecureTextField", nil, false, "becameSecure"),
      ("open → secure by subrole", nil, .value("AXSecureTextField"), false, "becameSecure"),
      ("a subrole change while open", nil, .value("AXSearchField"), false, "fieldChanged"),
      ("a read that fails", nil, nil, true, "fieldUnreadable"),
    ]
    var runs = 0
    for (point, claim, prepare, at, onlyPending) in points {
      for (transition, role, subrole, fails, reason) in transitions {
        for selecting in onlyPending ? [true] : [false, true] {
          let label = "\(point) × \(transition) × \(selecting ? "pending" : "nothing pending")"
          let seam = GuardSeam(frontmost: user)
          seam.targetAbove = false
          let pasteboard = TestPasteboard()
          pasteboard.userCopies("the owner's")
          let field = FakeField(value: "ab", range: NSRange(location: selecting ? 0 : 2, length: selecting ? 2 : 0))
          field.role = "AXTextField"
          prepare(field)
          var applied = false
          field.onClassify = { field, read in
            guard !applied, read == "role", at(field) else { return }
            applied = true
            if let role { field.role = role }
            if let subrole { field.subrole = subrole }
            if fails { field.failing["role"] = .max; field.failingAfterTyping["role"] = .max }
          }
          var error: Error?
          var commandVs = 0
          let meta = try pasteToItsEnd("c", typed: true, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                       onKeyDown: { if $0 == 0x09 { commandVs += 1 } }, field: field,
                                       selection: selecting ? NSRange(location: 0, length: 2) : nil, claim: claim, thrown: { error = $0 })
          runs += 1
          var wanted = reason
          // The walk read no subrole: the first one it is given is the baseline's, so a password field's is no transition,
          // and the field is then confirmed by its length.
          if claim?.subrole == nil, claim != nil, subrole != nil { wanted = nil }
          if fails, claim != nil { wanted = "roleUnreadable" }  // the snapshot's first role read, retried, then refused
          let lengthPath = claim?.subrole == nil && claim != nil && subrole == .value("AXSecureTextField")
          if selecting, wanted != nil || lengthPath {
            XCTAssertEqual(meta.typeReadback?.reason, .selectionChanged, label)
            XCTAssertEqual(commandVs, 0, "\(label): no ⌘V")
            XCTAssertEqual(pasteboard.strings(), ["the owner's"], "\(label): the pasteboard untouched")
            continue
          }
          XCTAssertEqual(error == nil ? nil : meta.typeReadback?.reason?.rawValue, wanted, label)
          // The latch (ruling 1275): an R1 refusal at the snapshot pastes nothing.
          let latched = wanted.map { readbackLatches.contains(TypeReadbackReason(rawValue: $0)!) } ?? false
          XCTAssertEqual(commandVs, latched ? 0 : 1, "\(label): pasted unless latched")
          if latched { XCTAssertEqual(meta.beforeInput, true, label) }
        }
      }
    }
    XCTAssertEqual(runs, 3 * 7 * 2 + 7)
  }

  // MARK: #600, the paste transport (rulings 1272, 1273)

  /// How the snapshot found the field: the application's focus (the effect samples the field itself), the walk (the
  /// effect samples another element), or the marker route (the application names no focused element: the effect samples
  /// none, and only the field's notifications report it).
  private enum TransportLookup: String, CaseIterable {
    case focus, walk, marker
    /// Ruling 1274: no focused element found, the one snapshot that holds no field and still types (#597).
    case noFocus = "no focused element"
    /// Ruling 1275: snapshots the latch refuses before anything is typed: the found element's role unreadable, a closed
    /// marker claim.
    case roleUnread = "an unreadable role", closedClaim = "a closed claim"
    var holdsAField: Bool { [.focus, .walk, .marker].contains(self) }
    var latched: Bool { [.roleUnread, .closedClaim].contains(self) }
  }

  /// One type_text through the paste route over a fake field, every classifying read and every hold recorded, and the
  /// trace's log holding R3's gates and the keyboard events posted, in order.
  private struct TransportRun {
    var error: EngineError?
    var meta: InputMeta
    var commandVs = 0
    var returns = 0
    /// At each hold of the transport's readings: its kind and the ⌘Vs and Returns posted when it ran.
    var holds: [(kind: String, commandVs: Int, returns: Int)] = []
    /// At each gate: the ⌘Vs and Returns posted before it, and whether the event it guards is a Return.
    var gates: [(commandVs: Int, returns: Int)] = []
    var classifying: [(read: String, inHold: Bool, inReadback: Bool)] = []
    var log: [String] = []
    var pasteboard: [String] = []
    var reason: TypeReadbackReason? { error == nil ? nil : meta.typeReadback?.reason }
  }

  /// A transition made to the field (or the application's focus) at one point.
  private struct TransportChange {
    var name: String
    var role: String? = nil
    var subrole: ReadbackSubrole? = nil
    var roleFails = false
    var subroleFails = false
    /// The application's focus moves to another element, or names none (the post gate reads it for a focus lookup).
    var focusElsewhere = false
    /// For a focus lookup, the effect samples another element whose role cannot be read.
    var sampleElsewhereUnread = false
    /// The gate's focus read takes this long, in real time (the request's deadline passes during it).
    var slowFocusMs: Int = 0
    var focusNone = false
    /// Ruling 1274: the application's focus names this element now (a password field appearing, a plain one), or its
    /// read fails.
    var focusOn: (role: String, subrole: ReadbackSubrole)? = nil
    var focusFails = false
    /// Ruling 1275 (P1-3): the focus moves to another field, a password field B, while A stays present and open.
    var focusMovedOff = false
    /// Ruling 1276: the next effect sample names another element classified so (an explicit secure observation).
    var sampleSecure: (role: String?, subrole: ReadbackSubrole)? = nil
    /// The element the application's focus names appears with its role read failing.
    var focusOnRoleFails = false
    func apply(to field: FakeField, _ app: FakeApp, decoy: FakeField) {
      if let role { field.role = role }
      if let subrole { field.subrole = subrole }
      if roleFails { field.failing["role"] = .max; field.failingAfterTyping["role"] = .max }
      if subroleFails { field.failing["subrole"] = .max; field.failingAfterTyping["subrole"] = .max }
      if focusElsewhere { app.applicationFocus = { .value(decoy) } }
      if focusNone { app.applicationFocus = { .absent } }
      if let sampleSecure {
        let sampled = FakeField(value: nil, range: nil)
        sampled.role = sampleSecure.role
        sampled.subrole = sampleSecure.subrole
        app.nextSample = sampled
      }
      if let focusOn {
        let appeared = FakeField(value: "", range: NSRange(location: 0, length: 0))
        appeared.role = focusOn.role
        appeared.subrole = focusOn.subrole
        if focusOnRoleFails { appeared.failing["role"] = .max; appeared.failingAfterTyping["role"] = .max }
        app.applicationFocus = { .value(appeared) }
      }
      if focusFails { app.applicationFocus = { .failed } }
      if sampleElsewhereUnread { decoy.role = nil }
      if slowFocusMs > 0 {
        let wait = slowFocusMs
        app.applicationFocus = { [unowned app] in usleep(UInt32(wait) * 1000); return app.focused.map { .value($0) } ?? .absent }
      }
      if focusMovedOff {
        let b = FakeField(value: "", range: NSRange(location: 0, length: 0))
        b.role = "AXSecureTextField"
        app.focused = b
      }
    }
  }

  private func transportRun(_ text: String, role: String, lookup: TransportLookup, gateChange: (Int, TransportChange)? = nil,
                            holdChange: (Int, TransportChange)? = nil, ignoresInput: Bool = false, deadlineMs: Int64 = 60_000) throws -> TransportRun {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    field.role = role
    field.returnInserts = role == "AXTextArea"  // a single-line field's Return submits, adding nothing
    field.ignoresInput = ignoresInput
    let decoy = FakeField(value: nil, range: nil)
    decoy.role = "AXWebArea"
    let app = FakeApp(field)  // the read-back's own focus checks find the field
    let trace = ReadbackTrace()
    var run = TransportRun(meta: InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil)))
    trace.onHold = { number, kind in
      run.holds.append((kind, run.commandVs, run.returns))
      if let (at, change) = holdChange, at == number { change.apply(to: field, app, decoy: decoy) }
    }
    app.trace = trace
    app.effect = { [unowned app] _ in
      if let sampled = app.nextSample {
        // One sample of another element, as it classifies, over the field's numbers.
        app.nextSample = nil
        let range = field.reportedRange
        let reading = EffectReading(range: range.map { [$0.location, $0.length] }, characters: field.value.map { ($0 as NSString).length })
        return EffectSample(reading: reading, role: sampled.role, subrole: sampled.subrole, element: sampled)
      }
      switch lookup {
      case .marker, .noFocus, .roleUnread, .closedClaim: return EffectSample(reading: EffectReading())
      case .focus, .walk:
        let subrole = field.subrole
        let range = field.reportedRange
        let reading = EffectReading(range: range.map { [$0.location, $0.length] }, characters: field.value.map { ($0 as NSString).length },
                                    secure: field.role.map { readbackSecure(role: $0, subrole: subrole) } ?? true)
        if lookup == .focus, decoy.role == nil { return EffectSample(reading: reading, role: nil, subrole: .absent, element: decoy) }
        return lookup == .focus ? EffectSample(reading: reading, role: field.role, subrole: subrole, element: field)
          : EffectSample(reading: reading, role: decoy.role, subrole: .absent, element: decoy)
      }
    }
    var gateNumber = 0
    let claim: ReadbackIdentity?
    switch lookup {
    case .focus: claim = nil
    case .walk: claim = ReadbackIdentity(role: role, subrole: nil, secure: false)
    case .marker: claim = ReadbackIdentity(role: role, subrole: .absent, secure: false)
    case .noFocus, .roleUnread, .closedClaim: claim = nil
    }
    // The snapshots that classify no field.
    let found: (() -> ReadbackFound<FakeField>?)?
    switch lookup {
    case .noFocus:
      found = { nil }
      app.applicationFocus = { .absent }
    case .roleUnread:
      found = nil
      field.failing["role"] = .max
      field.failingAfterTyping["role"] = .max
    case .closedClaim: found = { .closed(.secure) }
    case .focus, .walk, .marker: found = nil
    }
    // The change is made as the n-th gate starts, before its reads.
    let gateHook = { (number: Int) in
      if let (at, change) = gateChange, at == number { change.apply(to: field, app, decoy: decoy) }
    }
    trace.onGate = { gateNumber += 1; run.gates.append((run.commandVs, run.returns)); gateHook(gateNumber) }
    run.meta = try pasteToItsEnd(text, typed: true, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                 onKeyDown: { code in
                                   if code == 0x09 { run.commandVs += 1 }
                                   if code == returnKeyCode { run.returns += 1 }
                                 }, deadlineMs: deadlineMs, app: app, notifies: lookup == .marker,
                                 onEvent: { event in
                                   let code = event.getIntegerValueField(.keyboardEventKeycode)
                                   trace.note("event \(event.type == .keyDown ? "down" : event.type == .keyUp ? "up" : "flags") \(code)")
                                 }, lookup: found, field: field, claim: claim, thrown: { run.error = $0 as? EngineError })
    run.classifying = app.classifying
    run.log = trace.log
    run.pasteboard = pasteboard.strings()
    return run
  }

  /// The text shapes R3's proof runs, generated: leading, trailing and doubled newlines, a CRLF, an empty line between
  /// two, a single line; each in a text area and a single-line field, for every lookup.
  private var transportShapes: [(text: String, role: String, lookup: TransportLookup)] {
    allTransportShapes.filter { $0.lookup.holdsAField }
  }

  /// The same shapes for the snapshots that classified no field too (ruling 1274).
  private var allTransportShapes: [(text: String, role: String, lookup: TransportLookup)] {
    let texts = ["\nab", "ab\n", "ab\n\n", "a\n\nb", "ab\r\ncd", "ab\n\ncd", "ab", "ab\ncd"]
    return texts.flatMap { text in ["AXTextArea", "AXTextField"].flatMap { role in TransportLookup.allCases.map { (text, role, $0) } } }
  }

  private func shapeName(_ shape: (text: String, role: String, lookup: TransportLookup)) -> String {
    "\(shape.text.debugDescription) in \(shape.role == "AXTextArea" ? "a text area" : "a single-line field"), found by \(shape.lookup.rawValue)"
  }

  /// Ruling 1273's structure, by a recording fake, over every generated shape: every ⌘V and every Return on type_text's
  /// paste route is immediately preceded by a gate that compared the field's classification with nothing posted in
  /// between (the trace's log: a gate, then exactly one press's keyboard events); and every classifying read of the
  /// transport (the effect's sample, the application's focus, the field's role and subrole outside the read-back's own
  /// points) runs inside a hold or the gate.
  func testEveryPostOfThePasteRouteIsImmediatelyPrecededByAGateThatCompared() throws {
    var posts = 0
    for shape in allTransportShapes {
      let name = shapeName(shape)
      let run = try transportRun(shape.text, role: shape.role, lookup: shape.lookup)
      if shape.lookup.latched {
        // The latch (ruling 1275): nothing posted, no gate, the refusal says nothing was typed.
        XCTAssertEqual([run.commandVs, run.returns], [0, 0], name)
        XCTAssertFalse(run.log.contains { $0.hasPrefix("gate") }, name)
        XCTAssertEqual(run.meta.beforeInput, true, name)
        XCTAssertTrue(run.error?.message.hasPrefix("Nothing was typed: ") ?? false, "\(name): \(run.error?.message ?? "")")
        continue
      }
      if shape.lookup == .walk || shape.lookup == .marker, run.commandVs + run.returns > 0 {
        XCTAssertTrue(run.classifying.contains { $0.read == "fieldFocused" && $0.inHold }, "\(name): the gate's fieldFocused read")
      }
      // A field's snapshot is gated by a gate that compared it; one that classified no field by its focus read (1274).
      let gate = shape.lookup.holdsAField ? "gate" : "gate no field"
      XCTAssertTrue(run.log.allSatisfy { !$0.hasPrefix("gate") || $0 == gate }, "\(name): only \(gate) entries: \(run.log)")
      if run.commandVs + run.returns > 0 {
        XCTAssertEqual(run.classifying.contains { $0.read == "focus" && $0.inHold }, !shape.lookup.holdsAField || shape.lookup == .focus,
                       "\(name): the gate's focus read")
      }
      // A segment of the log starts at a gate; each press's events must lie in a segment of their own, after a gate that
      // compared, with nothing before the first gate.
      var gated = false, downs = 0
      for entry in run.log {
        switch entry {
        case gate: (gated, downs) = (true, 0)
        case "gate", "gate no field", "gate stopped": (gated, downs) = (false, 0)
        default:
          XCTAssertTrue(gated, "\(name): \(entry) with no gate that compared before it: \(run.log)")
          if entry.hasPrefix("event down") {
            downs += 1
            posts += 1
            XCTAssertEqual(downs, 1, "\(name): two presses after one gate: \(run.log)")
          }
        }
      }
      XCTAssertEqual(run.log.filter { $0.hasPrefix("event down") }.count, run.commandVs + run.returns, "\(name): every press logged")
      for read in run.classifying {
        XCTAssertTrue(read.inHold || read.inReadback, "\(name): \(read.read) read outside a hold, the gate and the read-back's points")
        if read.read == "effect" || read.read == "focus" { XCTAssertTrue(read.inHold, "\(name): \(read.read) outside a hold or the gate") }
      }
    }
    XCTAssertGreaterThan(posts, 150)
    // Ruling 1275 (P1-3): the focus moved off a still-open field to a password field at each shape's last gate: that gate
    // stops (the application's focus for a focus lookup, the field's own AXFocused for a walk's or the marker's), and no
    // press follows it.
    for shape in transportShapes {
      let unchanged = try transportRun(shape.text, role: shape.role, lookup: shape.lookup)
      guard !unchanged.gates.isEmpty else { continue }
      let run = try transportRun(shape.text, role: shape.role, lookup: shape.lookup,
                                 gateChange: (unchanged.gates.count, TransportChange(name: "moved off", focusMovedOff: true)))
      let name = shapeName(shape)
      XCTAssertEqual(run.reason, .fieldChanged, name)
      guard let stopped = run.log.firstIndex(of: "gate stopped") else { XCTFail("\(name): no gate stopped: \(run.log)"); continue }
      XCTAssertFalse(run.log[stopped...].contains { $0.hasPrefix("event") }, "\(name): a press after the stop: \(run.log)")
      let read = shape.lookup == .focus ? "focus" : "fieldFocused"
      XCTAssertTrue(run.classifying.contains { $0.read == read && $0.inHold }, "\(name): the gate's \(read) read")
    }
  }

  /// R3's table, over the same generated shapes × every gate position (each shape's unchanged run lists its gates) ×
  /// every transition, made to the field as that gate starts. The gate stops the paste before its event, with R1's
  /// reason (or `fieldUnreadable` for a read it could not complete), and the counts are those before that gate: no ⌘V or
  /// Return after it. A withheld Return after a post is `stoppedBeforeKey`; before anything was posted the answer says
  /// nothing was typed and is `beforeInput` (#602), and only then. The application's focus moving to another element,
  /// or naming none, stops a focus lookup's gate; a walk's or the marker's holds the field's own handle, which still
  /// reads the same, and goes on.
  func testThePostGateStopsEveryTransitionBeforeItsEvent() throws {
    let changes: [(TransportChange, TypeReadbackReason?, TypeReadbackReason?)] = [
      // (the change, the answer for a focus lookup, for a walk's or the marker's)
      (TransportChange(name: "a role change, text → text", role: "AXSearchField"), .fieldChanged, .fieldChanged),
      (TransportChange(name: "text → non-text", role: "AXGroup"), .fieldChanged, .fieldChanged),
      (TransportChange(name: "open → secure by role", role: "AXSecureTextField"), .becameSecure, .becameSecure),
      (TransportChange(name: "open → secure by subrole", subrole: .value("AXSecureTextField")), .becameSecure, .becameSecure),
      (TransportChange(name: "a subrole change while open", subrole: .value("AXSearchField")), .fieldChanged, .fieldChanged),
      (TransportChange(name: "its role unreadable", roleFails: true), .fieldUnreadable, .fieldUnreadable),
      (TransportChange(name: "its subrole unreadable", subroleFails: true), .fieldUnreadable, .fieldUnreadable),
      (TransportChange(name: "the application's focus on another element", focusElsewhere: true), .fieldChanged, nil),
      (TransportChange(name: "the application's focus naming no element", focusNone: true), .fieldUnreadable, nil),
      // Ruling 1275 (P1-3): A still there and open, the focus on a password field B: the application's focus for a
      // focus lookup, A's own AXFocused for a walk's or the marker's.
      (TransportChange(name: "the focus moved off a still-open field to a password field", focusMovedOff: true), .fieldChanged, .fieldChanged),
      // Ruling 1276: the role read failing never skips the subrole's: a secure subrole latches becameSecure.
      (TransportChange(name: "its role unreadable, its subrole a password field's", subrole: .value("AXSecureTextField"), roleFails: true),
       .becameSecure, .becameSecure),
    ]
    var runs = 0, positions = 0
    for shape in transportShapes {
      let unchanged = try transportRun(shape.text, role: shape.role, lookup: shape.lookup)
      positions += unchanged.gates.count
      for (number, gate) in unchanged.gates.enumerated().map({ ($0.offset + 1, $0.element) }) {
        let isReturn = unchanged.log.split(separator: "gate", omittingEmptySubsequences: false).dropFirst(number).first?
          .contains { $0.hasPrefix("event down 36") } ?? false
        for (change, focusAnswer, otherAnswer) in changes {
          let label = "\(shapeName(shape)) × gate \(number) (after \(gate.commandVs) ⌘V, \(gate.returns) Return) × \(change.name)"
          let run = try transportRun(shape.text, role: shape.role, lookup: shape.lookup, gateChange: (number, change))
          runs += 1
          XCTAssertEqual(run.pasteboard, ["the owner's"], "\(label): the pasteboard restored")
          guard let reason = shape.lookup == .focus ? focusAnswer : otherAnswer else {
            XCTAssertEqual([run.commandVs, run.returns], [unchanged.commandVs, unchanged.returns], "\(label): goes on")
            XCTAssertEqual(run.reason, unchanged.reason, label)
            continue
          }
          XCTAssertEqual(run.reason, reason, label)
          XCTAssertEqual([run.commandVs, run.returns], [gate.commandVs, gate.returns], "\(label): nothing posted at or after the gate")
          let nothing = gate.commandVs == 0 && gate.returns == 0
          XCTAssertEqual(run.meta.beforeInput, nothing, "\(label): beforeInput only when nothing was posted")
          XCTAssertEqual(run.error?.message.hasPrefix("Nothing was typed: "), nothing, "\(label): \(run.error?.message ?? "")")
          if !nothing {
            XCTAssertEqual(run.meta.typeReadback?.stoppedBeforeKey, isReturn, "\(label): a withheld Return is stoppedBeforeKey")
          }
        }
      }
    }
    XCTAssertGreaterThan(positions, 100)
    XCTAssertEqual(runs, positions * changes.count)
  }

  /// Ruling 1274: a snapshot that classified no field holds "no field" as its baseline, and its gate reads the
  /// application's focus before every ⌘V and Return: a password field appearing (by role or by subrole) stops the paste
  /// `becameSecure` before that event (the counts those before the gate); a plain field appearing, or a focus read that
  /// fails, posts as before (#597's exemption: with no baseline there is nothing to fail closed against).
  func testTheNoFieldGateStopsOnlyAPasswordFieldAppearing() throws {
    let changes: [(TransportChange, TypeReadbackReason?)] = [
      (TransportChange(name: "a password field appearing, by role", focusOn: ("AXSecureTextField", .absent)), .becameSecure),
      (TransportChange(name: "a password field appearing, by subrole", focusOn: ("AXTextField", .value("AXSecureTextField"))), .becameSecure),
      (TransportChange(name: "a plain field appearing", focusOn: ("AXTextField", .absent)), nil),
      (TransportChange(name: "the focus read failing", focusFails: true), nil),
      (TransportChange(name: "a password field appearing, its role unreadable and its subrole secure",
                       focusOn: ("AXTextField", .value("AXSecureTextField")), focusOnRoleFails: true), .becameSecure),
    ]
    var runs = 0, positions = 0
    for shape in allTransportShapes where shape.lookup == .noFocus {
      let unchanged = try transportRun(shape.text, role: shape.role, lookup: shape.lookup)
      XCTAssertNotNil(unchanged.reason, "\(shapeName(shape)): its refusal answers it")
      positions += unchanged.gates.count
      for (number, gate) in unchanged.gates.enumerated().map({ ($0.offset + 1, $0.element) }) {
        let isReturn = unchanged.log.split(separator: "gate no field", omittingEmptySubsequences: false).dropFirst(number).first?
          .contains { $0.hasPrefix("event down 36") } ?? false
        for (change, reason) in changes {
          let label = "\(shapeName(shape)) × gate \(number) (after \(gate.commandVs) ⌘V, \(gate.returns) Return) × \(change.name)"
          let run = try transportRun(shape.text, role: shape.role, lookup: shape.lookup, gateChange: (number, change))
          runs += 1
          XCTAssertEqual(run.pasteboard, ["the owner's"], "\(label): the pasteboard restored")
          guard let reason else {
            XCTAssertEqual([run.commandVs, run.returns], [unchanged.commandVs, unchanged.returns], "\(label): posts as before")
            XCTAssertEqual(run.reason, unchanged.reason, label)
            continue
          }
          XCTAssertEqual(run.reason, reason, label)
          XCTAssertEqual([run.commandVs, run.returns], [gate.commandVs, gate.returns], "\(label): nothing posted at or after the gate")
          let nothing = gate.commandVs == 0 && gate.returns == 0
          XCTAssertEqual(run.meta.beforeInput, nothing, "\(label): beforeInput only when nothing was posted")
          XCTAssertEqual(run.error?.message.hasPrefix("Nothing was typed: "), nothing, "\(label): \(run.error?.message ?? "")")
          if !nothing { XCTAssertEqual(run.meta.typeReadback?.stoppedBeforeKey, isReturn, "\(label): a withheld Return") }
        }
      }
    }
    XCTAssertGreaterThan(positions, 30)
    XCTAssertEqual(runs, positions * changes.count)
  }

  /// Ruling 1276, the secure latch, at every sample point of every shape, for every lookup that types (a field held, or
  /// no element found): a sample naming an element that is AXSecureTextField by role, or by subrole, latches
  /// `becameSecure`, and with the application reporting no focus at the gate from then on, nothing more is posted: the
  /// counts are those at the sample; before anything was posted it says nothing was typed and is `beforeInput`.
  func testAnExplicitSecureSampleLatchesWhateverTheGateReadsAfter() throws {
    var runs = 0
    for shape in allTransportShapes where !shape.lookup.latched {
      let unchanged = try transportRun(shape.text, role: shape.role, lookup: shape.lookup)
      for (number, hold) in unchanged.holds.enumerated().map({ ($0.offset + 1, $0.element) }) where hold.kind == "effect" {
        for (by, secure) in [("by role", ("AXSecureTextField", ReadbackSubrole.absent)), ("by subrole", ("AXTextField", .value("AXSecureTextField")))] as [(String, (String, ReadbackSubrole))] {
          let label = "\(shapeName(shape)) × sample \(number) (after \(hold.commandVs) ⌘V, \(hold.returns) Return) × a password field \(by)"
          let run = try transportRun(shape.text, role: shape.role, lookup: shape.lookup,
                                     holdChange: (number, TransportChange(name: by, focusNone: true, sampleSecure: secure)))
          runs += 1
          XCTAssertEqual(run.reason, .becameSecure, label)
          XCTAssertEqual([run.commandVs, run.returns], [hold.commandVs, hold.returns], "\(label): nothing posted after the sample")
          let nothing = hold.commandVs == 0 && hold.returns == 0
          XCTAssertEqual(run.meta.beforeInput, nothing, label)
          XCTAssertEqual(run.error?.message.hasPrefix("Nothing was typed: "), nothing, "\(label): \(run.error?.message ?? "")")
          XCTAssertEqual(run.pasteboard, ["the owner's"], label)
        }
      }
    }
    XCTAssertGreaterThan(runs, 200)
  }

  /// For the answer, a transition one of the effect watch's readings saw stops the paste no later than the next post: the
  /// counts are those at the reading (the post gate stops at the latest), whatever the reading point.
  func testATransitionAReadingSawStopsBeforeTheNextPost() throws {
    for shape in transportShapes where shape.lookup != .marker {
      let unchanged = try transportRun(shape.text, role: shape.role, lookup: shape.lookup)
      for (number, hold) in unchanged.holds.enumerated().map({ ($0.offset + 1, $0.element) }) {
        let label = "\(shapeName(shape)) × hold \(number) (\(hold.kind), after \(hold.commandVs) ⌘V, \(hold.returns) Return)"
        let run = try transportRun(shape.text, role: shape.role, lookup: shape.lookup,
                                   holdChange: (number, TransportChange(name: "secure", subrole: .value("AXSecureTextField"))))
        XCTAssertEqual(run.reason, .becameSecure, label)
        XCTAssertEqual([run.commandVs, run.returns], [hold.commandVs, hold.returns], "\(label): nothing posted after the reading")
      }
    }
  }

  /// R3 fails closed where R1 would read on: a password field's subrole that cannot be read is presumed secure by R1's
  /// batches, but the gate cannot complete its read, so it stops (`fieldUnreadable`), nothing typed.
  func testTheGateFailsClosedOnAPasswordFieldsUnreadableSubrole() throws {
    let run = try transportRun("ab", role: "AXSecureTextField", lookup: .focus, gateChange: (1, TransportChange(name: "unread", subroleFails: true)))
    XCTAssertEqual(run.reason, .fieldUnreadable)
    XCTAssertEqual([run.commandVs, run.returns], [0, 0])
    XCTAssertEqual(run.meta.beforeInput, true)
    // Ruling 1275 (P2): nothing typed, the failed read reported, and a password field's remedy: no observation advised.
    XCTAssertEqual(run.error?.message, "Nothing was typed: the password field could not be read before the text was pasted, so none of it was sent. The field may now show its text, so if it holds a secret, do not take a screenshot of it or call getAXState(); check the field with the person before typing again.")
  }

  /// Ruling 1275 (P2): for a focus snapshot, an effect sample of another element whose role cannot be read is the focus
  /// moving all the same: identity before the role. The line's wait sees it, so the Return is withheld.
  func testAnEffectSampleOfAnotherElementCountsWhateverItsRole() throws {
    let run = try transportRun("ab\ncd", role: "AXTextArea", lookup: .focus, holdChange: (2, TransportChange(name: "elsewhere", sampleElsewhereUnread: true)))
    XCTAssertEqual(run.reason, .fieldChanged)
    XCTAssertEqual([run.commandVs, run.returns], [1, 0])
    XCTAssertEqual(run.meta.typeReadback?.stoppedBeforeKey, true)
  }

  /// Ruling 1275 (P2): a gate whose reads outlast the request's deadline posts nothing after it.
  func testAGateThatOutlastsTheDeadlinePostsNothing() throws {
    let run = try transportRun("ab", role: "AXTextArea", lookup: .focus, gateChange: (1, TransportChange(name: "slow", slowFocusMs: 1_200)),
                               deadlineMs: 900)
    XCTAssertEqual(run.error?.errorName, pasteDeadlineReached.errorName, run.error?.message ?? "")
    XCTAssertEqual([run.commandVs, run.returns], [0, 0])
    XCTAssertEqual(run.meta.beforeInput, true)
  }

  /// Ruling 1275 (P1-2) on the paste route: a snapshot retry's re-classification sees the field turn secure, and it turns
  /// back before the first ⌘V: still nothing pasted, the pasteboard untouched.
  func testTheLatchHoldsAChangeThatRevertedBeforeTheFirstPaste() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    field.role = "AXTextArea"
    field.failing["value"] = 1  // the snapshot's value read fails once: its retry re-classifies the field
    field.onClassify = { field, read in
      guard read == "role" else { return }
      if field.count("role") == 1 { field.subrole = .value("AXSecureTextField") }
      if field.count("role") == 2 { field.subrole = .absent }
    }
    var commandVs = 0
    var error: Error?
    let meta = try pasteToItsEnd("ab\ncd", typed: true, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                 onKeyDown: { if $0 == 0x09 { commandVs += 1 } }, field: field, thrown: { error = $0 })
    XCTAssertEqual(meta.typeReadback?.reason, .becameSecure)
    XCTAssertEqual(commandVs, 0)
    XCTAssertEqual(meta.beforeInput, true)
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    XCTAssertEqual((error as? EngineError)?.message,
                   "Nothing was typed: the field turned into a password field before the text was pasted, so none of it was sent. Observe the app (take a screenshot or call getAXState()) before typing it again.")
  }

  /// Ruling 1275, the latch on the paste route: an element found whose snapshot refuses it by R1 (a walk's claim read as
  /// another role, a claim whose role re-read fails, a closed claim, a change the stable wait saw, then reverted) pastes
  /// nothing, the pasteboard untouched, and answers "Nothing was typed" with R1's reason and beforeInput.
  func testTheLatchPastesNothingAfterASnapshotR1Refusal() throws {
    for (name, lookup, change, reason) in [("a closed claim", TransportLookup.closedClaim, nil, TypeReadbackReason.secure),
                                           ("a claim whose role re-read fails", .roleUnread, nil, .roleUnreadable)] as [(String, TransportLookup, TransportChange?, TypeReadbackReason)] {
      _ = change
      let run = try transportRun("ab\ncd", role: "AXTextArea", lookup: lookup)
      XCTAssertEqual(run.reason, reason, name)
      XCTAssertEqual([run.commandVs, run.returns], [0, 0], name)
      XCTAssertEqual(run.meta.beforeInput, true, name)
      XCTAssertTrue(run.error?.message.hasPrefix("Nothing was typed: ") ?? false, "\(name): \(run.error?.message ?? "")")
      XCTAssertEqual(run.pasteboard, ["the owner's"], name)
    }
  }

  /// P2: "a\n\nb": a change the first Return's settle saw withholds the second Return: stoppedBeforeKey.
  func testAChangeTheSettleSawWithholdsTheNextReturn() throws {
    let unchanged = try transportRun("a\n\nb", role: "AXTextArea", lookup: .focus)
    guard let settle = unchanged.holds.indices.first(where: { unchanged.holds[$0].returns == 1 && unchanged.holds[$0].commandVs == 1 }) else {
      return XCTFail("no settle reading after the first Return: \(unchanged.holds)")
    }
    let run = try transportRun("a\n\nb", role: "AXTextArea", lookup: .focus,
                               holdChange: (settle + 1, TransportChange(name: "secure", subrole: .value("AXSecureTextField"))))
    XCTAssertEqual(run.reason, .becameSecure)
    XCTAssertEqual([run.commandVs, run.returns], [1, 1])
    XCTAssertEqual(run.meta.typeReadback?.stoppedBeforeKey, true, "the second Return withheld")
  }

  /// P2-5: before anything was posted, the stop's answer keeps R1's reason and says nothing was typed.
  func testAStopBeforeAnythingWasPostedSaysNothingWasTyped() throws {
    let run = try transportRun("\nab", role: "AXTextArea", lookup: .focus,
                               gateChange: (1, TransportChange(name: "secure", subrole: .value("AXSecureTextField"))))
    XCTAssertEqual(run.error?.message,
                   "Nothing was typed: the field turned into a password field before the text was pasted, so none of it was sent. Observe the app (take a screenshot or call getAXState()) before typing it again.")
    XCTAssertEqual(run.meta.typeReadback?.reason, .becameSecure)
    XCTAssertEqual(run.meta.beforeInput, true)
    XCTAssertEqual([run.commandVs, run.returns], [0, 0])
    XCTAssertEqual(readbackNothingTyped(.fieldChanged).message,
                   "Nothing was typed: the focused field changed before the text was pasted, so none of it was sent. Observe the app (take a screenshot or call getAXState()) before typing it again.")
    XCTAssertTrue(readbackNothingTyped(.noLongerSecure).message.contains("do not take a screenshot of it or call getAXState()"))
  }

  /// P2-4: the field takes nothing from the first ⌘V on (its count never moves), and the wait's first reading (hold 2)
  /// sees it turn secure: R1's reason, not pasteUnconfirmed; the count unchanged and the line not counted entered.
  func testATransitionWithAnUnmovedCountIsR1sReason() throws {
    let run = try transportRun("ab\ncd", role: "AXTextArea", lookup: .focus,
                               holdChange: (2, TransportChange(name: "secure", subrole: .value("AXSecureTextField"))), ignoresInput: true)
    XCTAssertEqual(run.holds.count >= 2, true)
    XCTAssertEqual(run.reason, .becameSecure)
    XCTAssertEqual(run.error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(run.meta.entered, 0, "the line is not counted")
    XCTAssertNotEqual(run.meta.paste?.confirmed, true)
    XCTAssertEqual([run.commandVs, run.returns], [1, 0], "the Return withheld")
  }

  /// #600: standalone paste (the `paste` method, no read-back) takes no sample and holds nothing: a field whose reading
  /// turns secure with its count moved by the paste is confirmed by #405's count rule, as before.
  func testStandalonePasteKeepsItsEffectRule() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    var readings = 0
    let meta = try pasteToItsEnd("ab", typed: false, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: TestPasteboard(),
                                 effectReading: { _, _ in
                                   readings += 1
                                   // The baseline open and empty; after ⌘V a password field holding exactly the paste.
                                   return readings == 1 ? EffectReading(range: [0, 0], characters: 0) : EffectReading(range: [2, 0], characters: 2, secure: true)
                                 })
    XCTAssertEqual(meta.paste?.confirmed, true, "#405's count rule confirms it, as before")
    XCTAssertNil(meta.typeReadback)
  }

  /// #590 on the paste route: a read after the ⌘V that keeps failing is timed from that ⌘V, the paste's last key.
  func testTypeTextsPasteRouteTimesAFailedReadFromItsLastKey() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    field.failingAfterTyping["role"] = .max
    var error: Error?
    let meta = try pasteToItsEnd("ab", typed: true, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: TestPasteboard(),
                                 field: field, thrown: { error = $0 })
    XCTAssertEqual((error as? EngineError)?.errorName, "typeUnconfirmed")
    let failure = try XCTUnwrap(meta.typeReadback?.readFailure)
    XCTAssertEqual(failure.phase, .poll)
    XCTAssertEqual(failure.read, .role)
    XCTAssertEqual(failure.retries, typeReadbackReadRetries)
    XCTAssertEqual(failure.msSinceLastKey, Double(typeReadbackReadRetries) * typeReadbackRetryIntervalMs, "timed from the ⌘V")
  }

  /// The paste's first ⌘V goes out through the delivery guard, inside the screen-update hold its activation left open:
  /// a raise of the target's window at ⌘V is undone before the hold is released, one hold for the whole action, and
  /// the result carries `delivery` as a pointer action's does; the activation's own guard ends on one sample.
  func testThePastesFirstCommandVGoesThroughTheDeliveryGuardInsideTheActivationsHold() throws {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      var commandVs = 0
      var heldAtRaise = false
      let meta = try pasteToItsEnd(typed ? "a\nb" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                                   pasteboard: pasteboard) { code in
        guard code == 0x09 else { return }
        commandVs += 1
        if commandVs == 1 {
          seam.targetAbove = true  // the app raises its window at the first ⌘V
          heldAtRaise = seam.holds > seam.releases
        }
      }
      let label = typed ? "type_text" : "paste"
      XCTAssertEqual(commandVs, typed ? 2 : 1, label)
      XCTAssertTrue(heldAtRaise, "the first ⌘V went out inside the activation's hold (\(label))")
      XCTAssertEqual(seam.targetAbove, false, "the user's window is back on top (\(label))")
      XCTAssertEqual(seam.raises, 1, label)
      XCTAssertEqual(seam.repairsOutsideHold, 0, "repaired inside the hold (\(label))")
      XCTAssertEqual(seam.holds, 1, "one hold for the activation and the paste (\(label))")
      XCTAssertEqual(seam.releases, 1, label)
      let delivery = try XCTUnwrap(meta.delivery, label)
      XCTAssertEqual(delivery.restores, 1, label)
      XCTAssertFalse(delivery.raiseLeft, label)
      XCTAssertNotNil(meta.wire["delivery"], "on the wire as a pointer action's (\(label))")
      XCTAssertEqual(meta.activationGuardMs, 10, "the activation's guard settles on one sample when a delivery guard follows (\(label))")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "restored (\(label))")
    }
  }

  /// #582: with the keys' target a remote-view panel's service (`PasteTarget.keyboard`, not the app), every ⌘V and Return
  /// goes to the service while the paste's activation (subtypes 1 and 2, its click) stays the app's, on paste and on
  /// type_text's paste route alike; nothing is refused for the service not being the frontmost app.
  func testThePastesKeysGoToTheRemoteViewServiceAndItsActivationToTheApp() throws {
    let service: pid_t = 990_009
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      let meta = try pasteToItsEnd(typed ? "a\nb" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                                   pasteboard: pasteboard, keyboard: service)
      let label = typed ? "type_text" : "paste"
      let keys = seam.posts.filter { $0.kind == .other }
      XCTAssertFalse(keys.isEmpty, label)
      XCTAssertEqual(Set(keys.map(\.pid)), [service], "every key event to the service (\(label))")
      let activation = seam.posts.filter { $0.kind != .other }
      XCTAssertFalse(activation.isEmpty, label)
      XCTAssertEqual(Set(activation.map(\.pid)), [target], "the activation's events to the app (\(label))")
      XCTAssertNil(meta.pointerRefusal, label)
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "restored (\(label))")
    }
  }

  /// Ruling 1206: the keys' process read again once the paste's activation has run names where the keys go, both ways:
  /// the document focused before the activation and its panel after (keys to the service), and the panel before and
  /// the document after (keys to the app). The read happens after the activation's subtype 1 went out.
  func testThePastesKeysGoToTheProcessReadAfterItsActivation() throws {
    let service: pid_t = 990_009
    for (before, after) in [(target, service), (service, target)] {
      for typed in [false, true] {
        let seam = GuardSeam(frontmost: user)
        seam.targetAbove = false
        let pasteboard = TestPasteboard()
        pasteboard.userCopies("the owner's")
        var rereads = 0
        var activatedAtReread = false
        _ = try pasteToItsEnd(typed ? "a\nb" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                              pasteboard: pasteboard, keyboard: before, reread: {
          rereads += 1
          activatedAtReread = seam.posts.contains { $0.kind == .appKit(1) }
          return KeyTarget(pid: activatedAtReread ? after : before)
        })
        let label = "\(typed ? "type_text" : "paste"), \(before) then \(after)"
        XCTAssertEqual(rereads, 1, label)
        XCTAssertTrue(activatedAtReread, "read after the activation (\(label))")
        let keys = seam.posts.filter { $0.kind == .other }
        XCTAssertFalse(keys.isEmpty, label)
        XCTAssertEqual(Set(keys.map(\.pid)), [after], "every key to the process read after the activation (\(label))")
        XCTAssertEqual(Set(seam.posts.filter { $0.kind != .other }.map(\.pid)), [target], "the activation stays the app's (\(label))")
      }
    }
  }

  /// Ruling 1206: a forbidden process on the read after the activation refuses the paste before the pasteboard and any key.
  func testAForbiddenProcessReadAfterThePastesActivationRefusesIt() {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      XCTAssertThrowsError(try pasteToItsEnd(typed ? "a\nb" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                                             pasteboard: pasteboard, reread: { throw EngineError(name: "appForbidden", "forbidden") })) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "appForbidden")
      }
      XCTAssertTrue(seam.posts.filter { $0.kind == .other }.isEmpty, "no key")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "the pasteboard untouched")
    }
  }

  /// Ruling 1207: the early read drives the panel's service for the app before the paste's lock and activation, so a key
  /// the person types into the panel during the activation stops the paste before its ⌘V. The control: an event on a
  /// process nobody drives is not recorded, and the paste goes on.
  func testAPersonsKeyIntoTheEarlyReadServiceDuringTheActivationStopsThePaste() throws {
    let service: pid_t = 990_009
    let focused = AXUIElementCreateApplication(70_200)
    var reads = KeyTargetReads.live(actualPid: nil)
    reads.focused = { _ in focused }
    reads.parent = { _, _ in nil }
    reads.publicPid = { _ in self.target }
    reads.actualPid = { _ in service }
    reads.kind = { $0 == service ? .prohibited : .application }
    reads.refuseForbidden = { _ in }
    for registered in [true, false] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let monitor = InterventionMonitor(listenGranted: { true }, createsTap: false)
      seam.onHold = { monitor.ledger.record(service, at: unixMilliseconds()) }  // the person's key into the panel
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      let paste = {
        try self.pasteToItsEnd("x", typed: false, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                               intervention: monitor, keyTargetReads: reads) { engine, app, context in
          let guarding = engine.interventionGuard(app: app, pid: self.target, requestApp: nil, connection: context.connection)
          let application = AXUIElementCreateApplication(self.target)
          let keyboard = registered ? try engine.earlyKeyTarget(application, pid: self.target, app: app, context: context)
                                    : engine.keyboardTarget(application, fallback: self.target)
          return (guarding, keyboard)
        }
      }
      if registered {
        XCTAssertThrowsError(try paste()) { XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened") }
        XCTAssertTrue(seam.posts.filter { $0.kind == .other }.isEmpty, "no key")
      } else {
        XCTAssertNoThrow(try paste(), "unseen without the early registration")
        XCTAssertEqual(Set(seam.posts.filter { $0.kind == .other }.map(\.pid)), [service])
      }
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "restored or untouched")
    }
  }

  /// The whole-branch review's scalpel-5#1: a person's event on the app after the in-flight check that follows the
  /// pasteboard write, during the reads that come before ⌘V (the key-focus reading at ⌘V here), stops the paste before
  /// its ⌘V: the check runs again as the last step before the post. On paste and on type_text's paste route, the route a
  /// Chromium app's text outside the BMP takes on a reliable layout (#420).
  func testAPersonsEventDuringTheReadsBeforeCommandVStopsThePaste() throws {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let monitor = InterventionMonitor(listenGranted: { true }, createsTap: false)
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      let owners = pasteboard.board.changeCount
      var recorded = false
      // The first frontmost read once the engine took the pasteboard is the key-focus reading at ⌘V: the write and the
      // check after it come with no read between them, so the event lands after that check.
      seam.onFrontmostRead = {
        guard !recorded, pasteboard.board.changeCount != owners else { return }
        recorded = true
        monitor.ledger.record(self.target, at: unixMilliseconds())
      }
      var keys = 0
      XCTAssertThrowsError(try pasteToItsEnd(typed ? "😀" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                                             pasteboard: pasteboard, onKeyDown: { _ in keys += 1 }, intervention: monitor) { engine, app, context in
        (engine.interventionGuard(app: app, pid: self.target, requestApp: nil, connection: context.connection), self.target)
      }) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened", "typed \(typed)")
      }
      XCTAssertTrue(recorded, "typed \(typed): the event landed after the check that follows the write")
      XCTAssertEqual(keys, 0, "typed \(typed): no ⌘V")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "typed \(typed): restored")
    }
  }

  /// Ruling 1207: a deadline that passes during the effect baseline, after the activation and the check before setup,
  /// refuses at the first key: nothing is keyed and the pasteboard is restored.
  func testADeadlinePassedDuringThePastesBaselineRefusesAtTheFirstKey() {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      var readings = 0
      XCTAssertThrowsError(try pasteToItsEnd(typed ? "a\nb" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                                             pasteboard: pasteboard, deadlineMs: 150, effectReading: { _, _ in
        readings += 1
        if readings == 1 { usleep(300_000) }  // the baseline outlasts the request's deadline
        return nil
      })) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "timeoutReached")
        XCTAssertTrue(($0 as? EngineError)?.message.hasPrefix(keysDeadlinePassed.message) == true, "\(($0 as? EngineError)?.message ?? "")")
      }
      XCTAssertGreaterThanOrEqual(readings, 1, "the baseline was read")
      XCTAssertTrue(seam.posts.filter { $0.kind == .other }.isEmpty, "no key (\(typed))")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "restored (\(typed))")
    }
  }

  /// Ruling 1207: a paste whose read after the activation was cut off at the walk's time budget answers with the notice.
  func testAPasteWhoseFinalReadWasCutOffCarriesTheNotice() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let meta = try pasteToItsEnd("x", typed: false, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                 reread: { KeyTarget(pid: self.target, walkCutOff: true) })
    XCTAssertEqual(meta.keyTargetCutOff, target)
    XCTAssertEqual(keyInputResult(meta, note: nil, appPid: target, appName: "TextEdit")["note"] as? String,
                   keyTargetCutOffNotice(destination: "TextEdit"))
  }

  /// Ruling 1206: a deadline that passes during the paste's activation refuses the paste before the pasteboard and any key.
  func testADeadlinePassedDuringThePastesActivationSendsNothing() {
    for typed in [false, true] {
      let seam = GuardSeam(frontmost: user)
      seam.targetAbove = false
      seam.onHold = { usleep(300_000) }  // the activation outlasts the request's deadline
      let pasteboard = TestPasteboard()
      pasteboard.userCopies("the owner's")
      XCTAssertThrowsError(try pasteToItsEnd(typed ? "a\nb" : "x", typed: typed, seam: seam, connection: ConnectionState(id: 1, fd: -1),
                                             pasteboard: pasteboard, deadlineMs: 150)) {
        XCTAssertEqual(($0 as? EngineError)?.errorName, "timeoutReached")
        XCTAssertEqual(($0 as? EngineError)?.message, keysDeadlinePassed.message, "refused at the check before the keys")
      }
      XCTAssertTrue(seam.posts.filter { $0.kind == .other }.isEmpty, "no key (\(typed))")
      XCTAssertEqual(pasteboard.strings(), ["the owner's"], "the pasteboard untouched (\(typed))")
    }
  }

  /// The after-action watch covers the whole paste: it runs while every later line and Return goes out, however long
  /// the lines' waits (here past the first ⌘V's own second), and until a second after the paste's last event; the paste
  /// answers, its pasteboard restored, while the watch still runs. Its repairs are keyed by the delivery's `postedAt`.
  func testTheWatchCoversEveryLineAndASecondAfterThePastesLastEvent() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    let connection = ConnectionState(id: 7, fd: -1)
    var raisesAtTheReturn: Int?
    var lastCommandVAt: Double?
    var commandVs = 0
    let meta = try pasteToItsEnd("a\nb", typed: true, seam: seam, connection: connection, pasteboard: pasteboard) { code in
      if code == returnKeyCode {
        seam.advance(1_200)  // line 1's waits outlast a second after the first ⌘V
        seam.targetAbove = true
        seam.advance(20)
        raisesAtTheReturn = seam.raises
      } else if code == 0x09 {
        commandVs += 1
        if commandVs == 2 { lastCommandVAt = seam.clock }
      }
    }
    XCTAssertEqual(raisesAtTheReturn, 1, "a raise between the lines, past the first ⌘V's second, is repaired")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"], "the paste answered with its restore done")
    XCTAssertTrue(connection.afterAction.watching, "and the watch still running")
    let last = try XCTUnwrap(lastCommandVAt)
    seam.targetAbove = true
    seam.advance(last + deliveryRepairWindowMs - 100 - seam.clock)
    XCTAssertEqual(seam.raises, 2, "repaired inside the second after the last ⌘V")
    XCTAssertEqual(seam.targetAbove, false)
    seam.advance(200)
    XCTAssertFalse(connection.afterAction.watching, "past it the watch has ended")
    seam.targetAbove = true
    seam.advance(100)
    XCTAssertEqual(seam.raises, 2)
    let wire = try XCTUnwrap(connection.afterAction.wire)
    XCTAssertEqual(wire["repairs"] as? Int, 2)
    let actions = try XCTUnwrap(wire["actions"] as? [[String: Any]])
    XCTAssertEqual(actions.count, 1)
    XCTAssertEqual(actions[0]["postedAt"] as? Int, Int(try XCTUnwrap(meta.delivery).postedAt), "keyed by the paste's delivery")
  }

  /// A paste that joins a hold whose arm no mouse down has consumed (a pointer action's activation on Chrome, awaiting its
  /// own click) posts the kept inert click itself, before its first ⌘V, so ⌘V reaches a key window; its meta records it.
  func testAPasteJoiningAnUnconsumedHoldClicksBeforeItsCommandV() throws {
    let seam = GuardSeam(frontmost: user)
    seam.activationPoint = Self.outsidePoint
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var postsAtCommandV: [GuardPost.Kind]?
    var pointerRelease: (() -> Bool)?
    let meta = try pasteToItsEnd("x", typed: false, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                 onKeyDown: { code in
      if code == 0x09 && postsAtCommandV == nil { postsAtCommandV = seam.posts.map(\.kind) }
    }, before: { engine, system in
      var pointerMeta = InputMeta(ExecutionContext(connection: ConnectionState(id: 2, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
      pointerRelease = try engine.heldActivations.acquire(pid: self.target, holder: ActivationHolder(connection: 2), pointer: PointerHold(), beforeActivating: {}, make: {
        FakeActivation(pid: self.target, window: AXUIElementCreateApplication(self.target), windowFrame: Self.chromeFrame, windowID: 41, system: system)
      }, meta: &pointerMeta)
      XCTAssertEqual(seam.posts.map(\.kind), [.appKit(1)], "the pointer holder's activation, its arm unconsumed")
    })
    XCTAssertEqual(Array(try XCTUnwrap(postsAtCommandV).prefix(3)), [.appKit(1), .mouse(.leftMouseDown), .mouse(.leftMouseUp)],
                   "the inert click before ⌘V")
    XCTAssertEqual(seam.posts[1].location, Self.outsidePoint)
    XCTAssertEqual(meta.wire["activationClickKind"] as? NSDictionary, ["kind": "inertOutside", "point": "activationPoint", "when": "early"])
    XCTAssertEqual((meta.paste?.wire["focusEnforcement"] as? [String: Any])?["activated"] as? Bool, false, "the activation is the other holder's")
    XCTAssertEqual(pasteboard.strings(), ["the owner's"])
    _ = pointerRelease?()
    XCTAssertEqual(seam.posts.filter { $0.kind == .mouse(.leftMouseDown) }.count, 1, "no second click at the release")
    XCTAssertEqual(seam.posts.last?.kind, .appKit(2))
  }

  /// #321's review: a paste that shares a pointer action's activation before the pointer's events (another connection's
  /// click into Safari, its activation point clicked, its hold left open for its own delivery guard) never takes that
  /// pending hold, with its 200 ms cap and 150 ms least wait: it takes one of its own under main's 100 ms cap.
  func testAPasteSharingAPointersPendingHoldTakesItsOwnUnderMainsCap() throws {
    let seam = GuardSeam(frontmost: user)
    seam.targetAbove = false
    seam.activationPoint = CGPoint(x: 110, y: 76)
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var pointer: FakeActivation?
    var pointerRelease: (() -> Bool)?
    var raised = false
    seam.onFrontmostRead = { if raised { seam.targetAbove = true } }  // the order never reads back
    let meta = try pasteToItsEnd("x", typed: false, seam: seam, connection: ConnectionState(id: 1, fd: -1), pasteboard: pasteboard,
                                 onKeyDown: { code in if code == 0x09 { raised = true } }, before: { engine, system in
      var pointerMeta = InputMeta(ExecutionContext(connection: ConnectionState(id: 2, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
      pointerRelease = try engine.heldActivations.acquire(pid: self.target, holder: ActivationHolder(connection: 2), pointer: PointerHold(defersArmClick: true),
                                                          beforeActivating: {}, make: {
        let made = FakeActivation(pid: self.target, window: AXUIElementCreateApplication(self.target), windowFrame: Self.chromeFrame, windowID: 41, system: system)
        made.holdsThroughDelivery = true
        made.holdsUntilOrderReadsBack = true
        pointer = made
        return made
      }, meta: &pointerMeta)
      XCTAssertEqual(pointer?.clickKind, .activationPoint)
      XCTAssertEqual(seam.holds - seam.releases, 1, "the pointer's hold pending")
    })
    let delivery = try XCTUnwrap(meta.delivery)
    XCTAssertEqual(seam.holds, 2, "the paste's own hold beside the pointer's")
    XCTAssertEqual(delivery.screenHoldMs, activationHoldCapMs, "main's cap")
    XCTAssertEqual(Double(delivery.releasedAt - delivery.holdStartedAt), activationHoldCapMs)
    XCTAssertTrue(delivery.capped)
    pointer?.releaseOpenHold()
    _ = pointerRelease?()
  }

  /// The retired switch is not in the engine's status: an engine.json still carrying it changes nothing.
  func testTheStatusNoLongerReportsTheRetiredSwitch() {
    let engine = Engine(paths: ServerPaths(socket: "/tmp/x.sock", directory: "/tmp", lock: "/tmp/x.lock", usage: "/tmp/cua-engine-test-usage.json"),
                        intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false })
    XCTAssertNil(engine.status(ConnectionState(id: 1, fd: -1))["pasteFocusEnforcement"])
  }
}

extension PasteOperationTests {
  /// The paste's activation record rides on every line's diagnostics, with the times from the activation and from its
  /// click to that line's ⌘V on route 3's clock; without a record from the caller there is none.
  func testTheFocusEnforcementRecordTimesEachLinesCommandV() throws {
    var record = PasteFocusEnforcement(activation: nil)
    XCTAssertEqual(record.wire as NSDictionary, ["activated": false], "no activation of the paste's own")
    record.activated = true
    record.point = .outside
    record.click = .inertOutside(.activationPoint, .early)
    record.activatedAt = 100
    record.clickPostedAt = 101
    let pasteboard = TestPasteboard()
    pasteboard.userCopies("the owner's")
    var activationClock = 150.0
    var characters = 0
    var entered = 0
    var bare = meta()
    var meta = meta()
    try runPaste([.content(plain("a"), units: 1), .returnKey(units: 1), .content(plain("b"), units: 1)], pasteboard: pasteboard.access,
                 effect: effect { EffectReading(range: [characters, 0], characters: characters) }, readTimeoutMs: 0,
                 focusEnforcement: record, activationNow: { activationClock }, mainProbe: { $0() }, checkInFlight: {},
                 postPaste: { _ = pasteboard.appReads(); characters += 1; activationClock += 20; return true },
                 postReturn: { characters += 1; return true },
                 entered: &entered, meta: &meta)
    let wire = try XCTUnwrap(meta.paste?.wire["focusEnforcement"] as? [String: Any])
    XCTAssertEqual(wire["point"] as? String, "outside")
    XCTAssertEqual(wire["click"] as? NSDictionary, ["kind": "inertOutside", "point": "activationPoint", "when": "early"])
    XCTAssertEqual(wire["activationToCommandVMs"] as? Double, 70, "line 2's ⌘V, 20 ms after line 1's at 150")
    XCTAssertEqual(wire["clickToCommandVMs"] as? Double, 69)
    try run([.content(plain("c"), units: 1)], pasteboard, effect: effect { EffectReading(range: [characters, 0], characters: characters) },
            postPaste: { _ = pasteboard.appReads(); characters += 1; return true }, entered: &entered, meta: &bare)
    XCTAssertNil(bare.paste?.wire["focusEnforcement"])
  }
}

// MARK: Which sources key and which paste

/// The routing predicate (review finding 4): a source keys when its TIS type is a keyboard layout, whatever its script,
/// since a layout's keys compose nothing; an input method or input mode (Korean, Japanese) takes the paste route. Read
/// from the installed sources by id; nothing is selected.
final class InputSourceRouteTests: XCTestCase {
  private func installed(_ id: String) throws -> InputSourceInfo {
    let filter = [kTISPropertyInputSourceID as String: id] as CFDictionary
    guard let list = TISCreateInputSourceList(filter, true)?.takeRetainedValue() as? [TISInputSource], let source = list.first else {
      throw XCTSkip("\(id) is not installed on this Mac")
    }
    return inputSourceInfo(source)
  }

  private func route(_ info: InputSourceInfo) -> TextRoute {
    textRoute(keyboardLayout: info.keyboardLayout, perContextUnknown: false, concealed: false, spikeKeyed: false)
  }

  func testKeyboardLayoutsOfAnyScriptAreKeyed() throws {
    for id in ["com.apple.keylayout.ABC", "com.apple.keylayout.US", "com.apple.keylayout.Russian", "com.apple.keylayout.Greek"] {
      let info = try installed(id)
      XCTAssertTrue(info.keyboardLayout, id)
      XCTAssertEqual(route(info), .keyed, id)
    }
  }

  func testInputMethodsAndModesPaste() throws {
    for id in ["com.apple.inputmethod.Korean.2SetKorean", "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese"] {
      let info = try installed(id)
      XCTAssertFalse(info.keyboardLayout, id)
      XCTAssertEqual(route(info), .paste, id)
    }
  }
}


// MARK: CSS

/// Declarations and sheets keep what cannot load and lose what can, matched after comments and escapes are decoded;
/// what cannot be parsed confidently is dropped whole (review finding, round 3).
final class CSSSanitizerTests: XCTestCase {
  func testDeclarationsKeepWhatCannotLoad() {
    XCTAssertEqual(sanitizedDeclarations("font-weight: bold; color: #ff0000"), "font-weight: bold; color: #ff0000")
    XCTAssertEqual(sanitizedDeclarations("color: red; background: url(http://127.0.0.1:9/x); margin: 0;"), "color: red; margin: 0")
    XCTAssertEqual(sanitizedDeclarations("color: red /* url(x) */"), "color: red /* url(x) */", "a comment loads nothing")
  }

  func testEveryLoadingFunctionAndPropertyIsRemoved() {
    for declaration in ["background: URL(x)", "background-image: image-set(\"a.png\" 1x)", "background: -webkit-image-set(\"a.png\" 1x)",
                        "background: image(\"a.png\")", "background: cross-fade(url(a), url(b), 50%)", "background: -moz-element(#a)",
                        "width: expression(alert(1))", "behavior: url(x.htc)", "-moz-binding: url(x.xml#b)", "content: \"url(x)\""] {
      XCTAssertEqual(sanitizedDeclarations("color: red; " + declaration), "color: red", declaration)
    }
  }

  func testAURLBehindAnEscapeOrACommentIsRemoved() {
    for declaration in [#"background: u\72l(x)"#, #"background: \75 rl(x)"#, #"background: \000075\000072\00006c(x)"#,
                        #"background: \u\r\l(x)"#, "background: url/**/(x)", "background: u/* */rl(x)", #"background: \55 RL(x)"#] {
      XCTAssertEqual(sanitizedDeclarations("color: red; " + declaration), "color: red", declaration)
    }
  }

  /// Comment-looking text inside strings is not a comment: a loading token between two such strings is seen and removed
  /// (review finding, round 4), in a declaration list and in a sheet.
  func testCommentDelimitersInsideStringsHideNothing() {
    let hidden = #"background-image: var(--a, "/*"), url(http://127.0.0.1:9/x.png), var(--b, "*/")"#
    XCTAssertEqual(sanitizedDeclarations("--a: none; --b: none; " + hidden), "--a: none; --b: none")
    XCTAssertEqual(sanitizedDeclarations(#"color: red; content: '/*' url(x) '*/'"#), "color: red")
    XCTAssertEqual(sanitizedDeclarations(#"color: red; content: "\"/*" url(x) "*/""#), "color: red", "an escaped quote does not end the string")
    XCTAssertEqual(sanitizedSheet("p { --a: none; --b: none; \(hidden); }"), "p { --a: none; --b: none }")
    XCTAssertEqual(sanitizedSheet(#"p { color: red } i[title="/*"] { background: url(x) } b[title="*/"] { color: blue }"#),
                   #"p { color: red }"# + "\n" + #"b[title="*/"] { color: blue }"#)
  }

  /// The converse: a real comment between two strings still hides nothing and loads nothing.
  func testARealCommentBetweenStringsIsStillAComment() {
    XCTAssertEqual(sanitizedDeclarations(#"color: red; font-family: "a" /* url(x) */ "b""#), #"color: red; font-family: "a" /* url(x) */ "b""#)
    XCTAssertEqual(sanitizedDeclarations(#"color: red; background: "a" /* x */ url(y)"#), "color: red")
  }

  /// A sheet may end with a closed comment.
  func testASheetMayEndWithAComment() {
    XCTAssertEqual(sanitizedSheet("p{font-weight:bold} /* c */"), "p { font-weight:bold }")
    XCTAssertEqual(sanitizedSheet("p{font-weight:bold} /* c */ \n /* d */"), "p { font-weight:bold }")
    XCTAssertNil(sanitizedSheet("p{font-weight:bold} /* open"))
  }

  func testWhatCannotBeParsedIsDroppedWhole() {
    for text in [#"color: red; content: "abc"#, "color: red; /* open", "color: red; width: calc(1px", "color: red; } p { x: y",
                 "color red", #"color: red; background: url(x"#, "color: red\\"] {
      XCTAssertNil(sanitizedDeclarations(text), text)
    }
  }

  func testSheetsKeepTheirRulesAndLoseTheLoadingOnes() {
    let sheet = #"""
      @charset "utf-8";
      @import url(http://127.0.0.1:9/a.css);
      @IMPORT "b.css";
      @\69mport "c.css";
      @namespace svg url(http://www.w3.org/2000/svg);
      @font-face { font-family: X; src: url(x.woff) }
      p > b { color: red; background: url(y) }
      i { background: url(z) }
      @media screen { b { font-weight: bold; list-style-image: url(w) } }
      @keyframes k { from { opacity: 0 } to { opacity: 1 } }
      @unknown-rule { p { color: blue } }
      """#
    XCTAssertEqual(sanitizedSheet(sheet), """
      @charset "utf-8";
      p > b { color: red }
      @media screen { b { font-weight: bold } }
      @keyframes k { from { opacity: 0 }
      to { opacity: 1 } }
      """)
  }

  func testASheetThatCannotBeParsedIsDroppedWhole() {
    for sheet in ["p { color: red", "p { color: red } }", #"p { content: "a }"#, "/* p { color: red }", "p { color: red } <x"] {
      XCTAssertNil(sanitizedSheet(sheet), sheet)
    }
  }
}
