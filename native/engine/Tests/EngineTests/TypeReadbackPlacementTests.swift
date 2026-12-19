import XCTest
@testable import Engine

// #716: type_text's read-back where the field counts its selected range in other units than its value
// (TypeReadbackPlacement.swift `readbackPlacement`, `readbackOffsets`; TypeReadback.swift's snapshot and poll). The
// placement runs on #214's measured document (SelectTextReadbackTests: Chromium's rich text breaks the line between
// blocks in its value and shows an inline image as two breaks, its ranges counting neither); the read-back runs whole
// over a fake rich text whose DOM selection lies in the value's units and whose ranges leave those units out.

/// A fake rich text: its units, each counted in the range space or not (a block break, an image's two breaks), its DOM
/// selection in the value's units, and what typing does to them.
final class RichField {
  var role = "AXTextArea"
  var subrole: ReadbackSubrole = .absent
  /// The value's units, and whether the range space counts each.
  var units: [(unit: UInt16, ranged: Bool)]
  /// The DOM's selection, in the value's units.
  var selection: NSRange
  /// AXStringForRange reads the value's own units (WebKit's rich text), though AXSelectedTextRange counts the ranged ones;
  /// the reads then say the range may count as text markers do, as Safari's live reads do.
  var rangeReadsValue = false
  /// What the page does with typed text: the text it puts in, and where (a value range), in place of the selection.
  var mangle: ((String, NSRange) -> (String, NSRange))?
  /// A role read that turns the field into a password field after this many role reads.
  var secureAfterRoleReads: Int?
  var calls: [String] = []

  init(_ text: String, omitting: (String, Int) -> Bool = { text, i in text.utf16[text.utf16.index(text.utf16.startIndex, offsetBy: i)] == 0x0A }, caret: NSRange) {
    units = Array(text.utf16).enumerated().map { (i, u) in (u, !omitting(text, i)) }
    selection = caret
  }

  /// A document of blocks: a line break between them that the range space leaves out, an image as two breaks it leaves
  /// out too (`imageMark`, U+FFFC in the source, as "\n\n"), and hard breaks ("\u{2028}" in the source, as "\n") it counts.
  /// WebKit's (`webKit`): two breaks between blocks, the range space counting one.
  convenience init(blocks: [String], caret: NSRange, webKit: Bool = false) {
    self.init("", caret: caret)
    var out: [(UInt16, Bool)] = []
    for (b, block) in blocks.enumerated() {
      if b > 0 { out += webKit ? [(0x0A, true), (0x0A, false)] : [(0x0A, false)] }
      for unit in block.utf16 {
        switch unit {
        case 0xFFFC: out += [(0x0A, false), (0x0A, false)]
        case 0x2028: out.append((0x0A, true))
        default: out.append((unit, true))
        }
      }
    }
    units = out
  }

  var value: String { let u = units.map(\.unit); return String(utf16CodeUnits: u, count: u.count) }
  private var rangedUnits: [UInt16] { units.filter(\.ranged).map(\.unit) }
  /// The range space's offset of a value offset: its ranged units before it.
  func rangedOffset(_ valueOffset: Int) -> Int { units[0..<valueOffset].filter(\.ranged).count }
  var reportedRange: NSRange {
    let start = rangedOffset(selection.location)
    return NSRange(location: start, length: rangedOffset(selection.location + selection.length) - start)
  }
  func string(_ range: NSRange) -> String? {
    let space = rangeReadsValue ? units.map(\.unit) : rangedUnits
    guard range.location >= 0, range.length > 0, range.location + range.length <= space.count else { return nil }
    let slice = Array(space[range.location..<(range.location + range.length)])
    return String(utf16CodeUnits: slice, count: slice.count)
  }

  func deliver(_ text: [UInt16]) {
    var typed = String(utf16CodeUnits: text, count: text.count)
    var at = selection
    if let mangle { (typed, at) = mangle(typed, at) }
    // A Return makes a new block, whose break the range space leaves out.
    let inserted = typed.utf16.map { $0 == 0x0D ? (UInt16(0x0A), false) : ($0, true) }
    units.replaceSubrange(at.location..<(at.location + at.length), with: inserted)
    selection = NSRange(location: at.location + inserted.count, length: 0)
  }
}

final class RichApp {
  let field: RichField
  var clock: Double = 0
  init(_ field: RichField) { self.field = field }

  var reads: ReadbackReads<RichField> {
    ReadbackReads(focused: { .field(self.field, by: .focus) },
                  stillFocused: { _, _ in .focused },
                  role: { f in
                    f.calls.append("role")
                    if let n = f.secureAfterRoleReads { if n == 0 { f.role = "AXSecureTextField" }; f.secureAfterRoleReads = n - 1 }
                    return f.role
                  },
                  subrole: { f in f.calls.append("subrole"); return f.subrole },
                  value: { f in f.calls.append("value"); return f.value },
                  valueUnits: { f in f.calls.append("value"); return Array(f.value.utf16) },
                  range: { f in f.calls.append("range"); return f.reportedRange },
                  rangedString: { f, range in f.calls.append("ranged \(range.location)+\(range.length)"); return f.string(range) },
                  rangeCountsLikeMarkers: field.rangeReadsValue,
                  now: { self.clock },
                  sleep: { self.clock += $0 })
  }
}

final class TypeReadbackPlacementTests: XCTestCase {
  // MARK: the placement (#214's measured document)

  private let blocks = ["Quarterly plan", "We keep the core team and ship on time.", "\u{2022} First item with italic text", "\u{2022} Second item \u{1F600} emoji",
                        "\u{1F4A1}", "Note: keep the budget flat.", "Then we ship no new marketing. Old plans retire.", "1. alpha step", "2. beta step",
                        "Run npm test before the \u{1F680} launch.", "the cat sat; the cat ran; the dog sat.", "price\u{A0}100 USD and emoji \u{1F44D}\u{1F3FD} thumbs",
                        "line one\nline two", "Logo \n\n after image.", "A bold mixed run ends here."]
  private var value: [UInt16] { Array(blocks.joined(separator: "\n").utf16) }
  private var ranged: String { blocks.map { $0.replacingOccurrences(of: " \n\n ", with: "  ") }.joined() }
  /// AXStringForRange over `text`: nil past its end, as Chromium answers.
  private func reader(_ text: String, calls: UnsafeMutablePointer<[NSRange]>? = nil) -> (NSRange) -> String? {
    { range in
      calls?.pointee.append(range)
      let ns = text as NSString
      return range.length > 0 && range.location + range.length <= ns.length ? ns.substring(with: range) : nil
    }
  }
  /// The value offset of `phrase`'s start (or end) in the document, and its range-space offset.
  private func at(_ phrase: String, end: Bool = false) -> (value: Int, ranged: Int) {
    let v = (blocks.joined(separator: "\n") as NSString).range(of: phrase), r = (ranged as NSString).range(of: phrase.replacingOccurrences(of: " \n\n ", with: "  "))
    XCTAssertNotEqual(v.location, NSNotFound, phrase)
    return end ? (v.location + v.length, r.location + r.length) : (v.location, r.location)
  }
  private func place(_ range: NSRange, calls: UnsafeMutablePointer<[NSRange]>? = nil) -> ReadbackPlacement {
    readbackPlacement(value: value, range: range, read: reader(ranged, calls: calls))
  }

  func testACaretInsideALaterBlockHasOnePlace() {
    let p = at("no new", end: true)
    XCTAssertEqual(place(NSRange(location: p.ranged, length: 0)), .placed([NSRange(location: p.value, length: 0)]))
    XCTAssertEqual(p.value - p.ranged, 6, "six block breaks before it: main replaced six units early")
  }

  func testACaretAtABlockBreakIsEitherSideOfIt() {
    let end = at("flat.", end: true), start = at("Then")
    XCTAssertEqual(end.ranged, start.ranged, "the end of one block and the start of the next are one range offset")
    XCTAssertEqual(place(NSRange(location: end.ranged, length: 0)),
                   .placed([NSRange(location: end.value, length: 0), NSRange(location: start.value, length: 0)]))
  }

  func testACaretAtTheImageIsBeforeItInsideItOrAfterIt() {
    let p = at("Logo ", end: true)
    XCTAssertEqual(place(NSRange(location: p.ranged, length: 0)),
                   .placed([NSRange(location: p.value, length: 0), NSRange(location: p.value + 1, length: 0), NSRange(location: p.value + 2, length: 0)]))
  }

  func testASelectionWithinALaterBlockHasOnePlace() {
    let a = at("italic"), b = at("italic", end: true)
    XCTAssertEqual(place(NSRange(location: a.ranged, length: b.ranged - a.ranged)), .placed([NSRange(location: a.value, length: 6)]))
  }

  func testASelectionToABlocksEndMayTakeTheBreakAfterIt() {
    let a = at("beta step"), b = at("beta step", end: true)
    XCTAssertEqual(place(NSRange(location: a.ranged, length: b.ranged - a.ranged)),
                   .placed([NSRange(location: a.value, length: 9), NSRange(location: a.value, length: 10)]))
  }

  func testASelectionAcrossABreakStartsEitherSideOfIt() {
    let a = at("flat.", end: true), b = at("Then", end: true)
    XCTAssertEqual(place(NSRange(location: a.ranged, length: b.ranged - a.ranged)),
                   .placed([NSRange(location: a.value, length: 5), NSRange(location: a.value + 1, length: 4)]))
  }

  func testSurrogatePairsAndTheNoBreakSpaceCountAlikeInBoth() {
    let p = at("\u{1F44D}\u{1F3FD}", end: true)
    XCTAssertEqual(place(NSRange(location: p.ranged, length: 0)), .placed([NSRange(location: p.value, length: 0)]))
    let n = at("100 USD")
    XCTAssertEqual(place(NSRange(location: n.ranged, length: 7)), .placed([NSRange(location: n.value, length: 7)]))
  }

  func testTheHardBreakCountsInBoth() {
    let p = at("line two")
    XCTAssertEqual(place(NSRange(location: p.ranged, length: 0)), .placed([NSRange(location: p.value, length: 0)]))
  }

  func testACaretAtTheDocumentsEndIsPlacedFromTheLongestPrefix() {
    var calls: [NSRange] = []
    let p = at("ends here.", end: true)
    let placed = withUnsafeMutablePointer(to: &calls) { place(NSRange(location: p.ranged, length: 0), calls: $0) }
    XCTAssertEqual(placed, .placed([NSRange(location: value.count, length: 0)]))
    XCTAssertEqual(calls, [NSRange(location: 0, length: p.ranged + 2), NSRange(location: 0, length: p.ranged), NSRange(location: 0, length: p.ranged + 1)],
                   "past the end refused, then the range space to the caret, then one halving")
  }

  func testNoGapBeforeTheRangeReadsNothing() {
    var calls: [NSRange] = []
    let placed = withUnsafeMutablePointer(to: &calls) { place(NSRange(location: 4, length: 3), calls: $0) }
    XCTAssertEqual(placed, .same)
    XCTAssertTrue(calls.isEmpty, "the first block before its end: both spaces count alike, nothing is read")
  }

  func testARangeSpaceThatReadsTheValueLeavesTheRangeAsItIs() {
    let area = Array("first line\nsecond line\nthird".utf16)
    var calls: [NSRange] = []
    let placed = withUnsafeMutablePointer(to: &calls) {
      readbackPlacement(value: area, range: NSRange(location: 14, length: 2), read: reader("first line\nsecond line\nthird", calls: $0))
    }
    XCTAssertEqual(placed, .same)
    XCTAssertEqual(calls, [NSRange(location: 0, length: 19)], "one read, through the longest gap after the range, one unit past it and one more")
    XCTAssertEqual(readbackPlacement(value: area, range: NSRange(location: 14, length: 0), read: { _ in nil }), .same, "no range-space text: as before")
  }

  func testAReadCutInsideASurrogatePairLeavesARangeSpaceThatReadsTheValueAsItIs() {
    // The review of e1bf37885..1adb05b77: the read's last unit the high half of an emoji, read as U+FFFD.
    let area = "a\nb\u{1F600}\nc", units = Array(area.utf16)
    for cutReads in [{ (r: NSRange) -> String? in
      let slice = Array(units[r.location..<min(units.count, r.location + r.length)])
      return r.location + r.length <= units.count ? String(decoding: slice, as: UTF16.self) : nil  // U+FFFD for the cut half
    }, reader(area)] {
      XCTAssertEqual(readbackPlacement(value: units, range: NSRange(location: 2, length: 0), read: cutReads), .same)
      XCTAssertEqual(readbackPlacement(value: units, range: NSRange(location: 1, length: 0), read: cutReads), .same)
    }
  }

  func testACaretAtTheRangeSpacesStartAfterAnEmptyBlockIsPlaced() {
    // The review of 1adb05b77..ad247f632: refused past the range space's end, a caret at 0 halves from the empty prefix.
    XCTAssertEqual(readbackPlacement(value: Array("\nab".utf16), range: NSRange(location: 0, length: 0), read: reader("ab")),
                   .placed([NSRange(location: 0, length: 0), NSRange(location: 1, length: 0)]))
  }

  func testAnEmptyReplyIsNoEvidenceTheRangeIsTheValues() {
    // The review of ad247f632..ac3164a12: an element that answers "" where it should give text leaves the range unplaced,
    // never the value's own; one that answers nothing at all, as before.
    XCTAssertEqual(readbackPlacement(value: Array("a\nb".utf16), range: NSRange(location: 1, length: 1), read: { _ in "" }), .unplaced)
    XCTAssertEqual(readbackPlacement(value: Array("\nab".utf16), range: NSRange(location: 0, length: 0), read: { _ in nil }), .same)
  }

  func testAReadThatAnswersLessThanAskedKeepsItsLastUnit() {
    // The review of 1adb05b77..ad247f632: a field that answers its whole text for a longer range, ending in U+FFFD.
    let area = Array("a\nb\u{FFFD}".utf16)
    XCTAssertEqual(readbackPlacement(value: area, range: NSRange(location: 4, length: 0), read: { _ in "a\nb\u{FFFD}" }), .same)
  }

  func testARangeSpaceWhoseTextDiffersIsUnplaced() {
    XCTAssertEqual(readbackPlacement(value: Array("one\ntwo".utf16), range: NSRange(location: 4, length: 0), read: reader("onx two")), .unplaced)
  }

  func testAGapTheRangeSpaceShowsInPartKeepsItsShownUnitsOnTheirSide() {
    // A block break beside a hard break: two breaks in the value, one in the ranges.
    let value = Array("a\n\nb".utf16)
    XCTAssertEqual(readbackPlacement(value: value, range: NSRange(location: 1, length: 0), read: reader("a\nb")),
                   .placed([NSRange(location: 1, length: 0), NSRange(location: 2, length: 0)]))
    XCTAssertEqual(readbackPlacement(value: value, range: NSRange(location: 2, length: 0), read: reader("a\nb")),
                   .placed([NSRange(location: 2, length: 0), NSRange(location: 3, length: 0)]))
  }

  func testAGapTheRangeSpaceShowsInPartAfterTheRangeIsReadThroughToItsTextAfter() {
    // The review of cd3dc5fd9..e1bf37885: the range space's gap at its offset lies later in the value than the value's
    // unit at that offset, so the read runs through the longest gap after it, here to the end the range space refuses past.
    let value = Array("a\nb\n\nc".utf16)
    var calls: [NSRange] = []
    let placed = withUnsafeMutablePointer(to: &calls) { readbackPlacement(value: value, range: NSRange(location: 2, length: 0), read: reader("ab\nc", calls: $0)) }
    XCTAssertEqual(placed, .placed([NSRange(location: 3, length: 0), NSRange(location: 4, length: 0)]))
    XCTAssertEqual(calls.map(\.length), [6, 2, 4, 5], "refused at 6, then the range space to the caret and halving to its end")
  }

  func testPlacesPastTheBoundAreUnplaced() {
    // A caret beside a run of empty blocks has a place on each side of every break; past the bound, none is kept.
    let run = Array(("a" + String(repeating: "\n", count: 20) + "b").utf16)
    XCTAssertEqual(readbackPlacement(value: run, range: NSRange(location: 1, length: 0), read: reader("ab")), .unplaced)
    // A selection's pairs of places, each edge within the bound, past it together.
    let pairs = Array("a\n\n\n\nb\n\n\n\nc".utf16)
    XCTAssertEqual(readbackPlacement(value: pairs, range: NSRange(location: 1, length: 1), read: reader("abc")), .unplaced)
    let fewer = Array("a\n\nb\n\nc".utf16)
    guard case .placed(let ranges) = readbackPlacement(value: fewer, range: NSRange(location: 1, length: 1), read: reader("abc")) else {
      return XCTFail("three places at each edge are within the bound")
    }
    XCTAssertEqual(ranges.count, 9)
  }

  func testOnlyCandidatesOfAnotherLengthCollideAndOnlyAtATypedEdgeReturn() {
    let value = Array("a\nb\nc".utf16)
    func expecteds(_ ranges: [NSRange], _ typed: [UInt16]) -> [[UInt16]] {
      ranges.map { Array(value[0..<$0.location]) + typed + value[($0.location + $0.length)...] }
    }
    let carets = [NSRange(location: 3, length: 0), NSRange(location: 4, length: 0)]
    XCTAssertEqual(readbackCollidingCandidates(expecteds(carets, Array("X\n".utf16)), value: value, candidates: carets, typed: Array("X\n".utf16)), [],
                   "a caret's candidates are one length")
    let selections = [NSRange(location: 2, length: 1), NSRange(location: 2, length: 2)]  // "b", its break kept or taken
    XCTAssertEqual(readbackCollidingCandidates(expecteds(selections, Array("XQ".utf16)), value: value, candidates: selections, typed: Array("XQ".utf16)), [],
                   "no Return at the typed text's edge")
    XCTAssertEqual(readbackCollidingCandidates(expecteds(selections, Array("X\nQ".utf16)), value: value, candidates: selections, typed: Array("X\nQ".utf16)), [],
                   "a Return inside the typed text")
    XCTAssertEqual(readbackCollidingCandidates(expecteds(selections, Array("X\n".utf16)), value: value, candidates: selections, typed: Array("X\n".utf16)), [0, 1],
                   "the break taken reads as the Return dropped with it kept, and the break kept as the Return doubled with it taken")
    XCTAssertEqual(readbackCollidingCandidates(expecteds(selections, Array("\nX".utf16)), value: value, candidates: selections, typed: Array("\nX".utf16)), [],
                   "a leading Return beside a break the candidates share")
  }

  func testAClosedFieldEndsThePlacement() {
    struct Closed: Error {}
    XCTAssertThrowsError(try readbackPlacement(value: value, range: NSRange(location: 60, length: 0), read: { _ in throw Closed() }))
  }

  func testTheCaretsAfterATypedReturnCountItOrNot() {
    XCTAssertEqual(readbackPlacedCarets(range: NSRange(location: 10, length: 3), typed: Array("ab".utf16)), [12])
    XCTAssertEqual(readbackPlacedCarets(range: NSRange(location: 10, length: 0), typed: Array("a\nb".utf16)), [13, 12])
  }

  // MARK: the expected value, read back whole

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }
  @discardableResult
  private func type(_ text: String, into field: RichField, concealed: Bool = false) -> (EngineError?, [String: Any]) {
    var meta = meta()
    let app = RichApp(field)
    let units = typedUnits(text, press: { unit in unit < 0x80 && unit != 0x0D ? KeyPress(keyCode: CGKeyCode(unit), modifiers: []) : nil })
    do {
      try keyTextReadBack(units, concealed: concealed, reads: app.reads, checkSource: { _, _ in }, checkIntervention: {},
                          post: { event in
                            if event.kind == .down, let text = event.text { field.deliver(text) }
                            return true
                          }, pause: {}, meta: &meta)
      return (nil, meta.wire["typeReadback"] as? [String: Any] ?? [:])
    } catch {
      return (error as? EngineError, meta.wire["typeReadback"] as? [String: Any] ?? [:])
    }
  }
  private func doc(caretAt phrase: String, end: Bool = false, length: Int = 0) -> RichField {
    RichField(blocks: blocks.map { $0.replacingOccurrences(of: " \n\n ", with: " \u{FFFC} ").replacingOccurrences(of: "line one\nline two", with: "line one\u{2028}line two") },
              caret: NSRange(location: at(phrase, end: end).value, length: length))
  }
  /// The document as Safari's rich text shows it: its value two breaks between blocks, AXStringForRange the value's units,
  /// its range one break per block.
  private func webKitDoc(caretAt phrase: String, end: Bool = false, length: Int = 0) -> RichField {
    let field = RichField(blocks: blocks.map { $0.replacingOccurrences(of: " \n\n ", with: " \u{FFFC} ").replacingOccurrences(of: "line one\nline two", with: "line one\u{2028}line two") },
                          caret: NSRange(location: 0, length: 0), webKit: true)
    let found = (field.value as NSString).range(of: phrase)
    XCTAssertNotEqual(found.location, NSNotFound, phrase)
    field.selection = NSRange(location: end ? found.location + found.length : found.location, length: length)
    field.rangeReadsValue = true
    return field
  }

  func testTextTypedAtACaretInALaterBlockConfirms() {
    let field = doc(caretAt: "no new", end: true)
    let (error, record) = type("XQ", into: field)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertTrue(field.value.contains("no newXQ marketing"))
    XCTAssertEqual(record["confirmed"] as? Bool, true)
    XCTAssertEqual(record["placements"] as? Int, 1)
    XCTAssertNil(record["placement"])
  }

  func testTextTypedAtEitherSideOfABlockBreakConfirmsTheSideItWentIn() {
    let after = doc(caretAt: "flat.", end: true)
    let (afterError, afterRecord) = type("XQ", into: after)
    XCTAssertNil(afterError, afterError?.message ?? "")
    XCTAssertTrue(after.value.contains("flat.XQ\nThen"))
    XCTAssertEqual(afterRecord["placements"] as? Int, 2)
    XCTAssertEqual(afterRecord["placement"] as? Int, 0)
    let before = doc(caretAt: "Then")
    let (beforeError, beforeRecord) = type("XQ", into: before)
    XCTAssertNil(beforeError, beforeError?.message ?? "")
    XCTAssertTrue(before.value.contains("flat.\nXQThen"))
    XCTAssertEqual(beforeRecord["placement"] as? Int, 1)
  }

  func testTextTypedBeforeOrAfterTheImageConfirms() {
    for (phrase, end, shown) in [("Logo ", true, "Logo XQ\n\n after"), (" after image", false, "Logo \n\nXQ after")] {
      let field = doc(caretAt: phrase, end: end)
      let (error, _) = type("XQ", into: field)
      XCTAssertNil(error, "\(phrase): \(error?.message ?? "")")
      XCTAssertTrue(field.value.contains(shown), phrase)
    }
  }

  func testASelectionReplacedInALaterBlockConfirms() {
    let field = doc(caretAt: "italic", length: 6)
    XCTAssertNil(type("XQ", into: field).0)
    XCTAssertTrue(field.value.contains("with XQ text"))
    // A selection to a block's end, its break kept or taken with it.
    let kept = doc(caretAt: "beta step", length: 9)
    XCTAssertNil(type("XQ", into: kept).0)
    XCTAssertTrue(kept.value.contains("2. XQ\nRun"))
    let taken = doc(caretAt: "beta step", length: 10)
    XCTAssertNil(type("XQ", into: taken).0)
    XCTAssertTrue(taken.value.contains("2. XQRun"))
  }

  func testSurrogatePairsTypedAfterSurrogatePairsConfirm() {
    let field = doc(caretAt: "\u{1F44D}\u{1F3FD}", end: true)
    let (error, _) = type("\u{1F680}\u{1F44D}\u{1F3FD}", into: field)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertTrue(field.value.contains("\u{1F44D}\u{1F3FD}\u{1F680}\u{1F44D}\u{1F3FD} thumbs"))
  }

  func testAReturnTypedInALaterBlockConfirmsItsNewBlock() {
    let field = doc(caretAt: "no new", end: true)
    let (error, _) = type("X\nQ", into: field)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertTrue(field.value.contains("no newX\nQ marketing"))
  }

  func testASecretTypedInALaterBlockConfirmsAndSaysNothingOfThePlace() {
    let field = doc(caretAt: "flat.", end: true)
    let (error, record) = type("s3cr3t", into: field, concealed: true)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertEqual(record["concealed"] as? Bool, true)
    XCTAssertNil(record["placements"])
    XCTAssertNil(record["placement"])
  }

  func testADroppedCharacterInALaterBlockIsUnconfirmedWithTheClosestExcerpt() {
    let field = doc(caretAt: "flat.", end: true)
    field.mangle = { text, at in (text == "Q" ? "" : text, at) }
    let (error, record) = type("XQ", into: field)
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "valueMismatch")
    XCTAssertTrue(error?.message.contains("expected \"") == true && error?.message.contains("flat.XQ\\nThen") == true, error?.message ?? "")
  }

  func testTextThatWentInAnotherBlockIsUnconfirmed() {
    let field = doc(caretAt: "flat.", end: true)
    let elsewhere = at("the cat sat;").value
    var moved = false
    field.mangle = { text, at in
      defer { moved = true }
      return (text, moved ? at : NSRange(location: elsewhere, length: 0))
    }
    let (error, record) = type("XQ", into: field)
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "valueMismatch")
  }

  func testTextThatWentAcrossTheBreakFromTheCaretConfirmsAsTheFieldReportsBoth() {
    // The stated residual: the field reports one range offset for either side of a block break, so text the page put
    // on the other side of it than its caret reads as one of the places the range can be.
    let field = doc(caretAt: "flat.", end: true)
    let other = at("Then").value
    var moved = false
    field.mangle = { text, at in
      defer { moved = true }
      return (text, moved ? at : NSRange(location: other, length: 0))
    }
    XCTAssertNil(type("XQ", into: field).0)
    XCTAssertTrue(field.value.contains("flat.\nXQThen"))
  }

  func testEachRangeSpaceReadIsClassifiedJustBeforeIt() {
    let field = doc(caretAt: "flat.", end: true)
    type("XQ", into: field)
    let reads = field.calls.indices.filter { field.calls[$0].hasPrefix("ranged") }
    XCTAssertFalse(reads.isEmpty)
    for i in reads { XCTAssertEqual(Array(field.calls[(i - 2)..<i]), ["role", "subrole"], "\(field.calls[i]) after \(field.calls[..<i].suffix(3))") }
  }

  func testAFieldThatTurnsSecureBeforeARangeSpaceReadIsReadNoFurtherAndTypedNothing() {
    let field = doc(caretAt: "flat.", end: true)
    field.secureAfterRoleReads = 1  // the snapshot's own role read, then the placement's classification finds it secure
    let before = field.value
    let (error, record) = type("XQ", into: field)
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "becameSecure")
    XCTAssertFalse(field.calls.contains { $0.hasPrefix("ranged") }, "no range-space read of a field that classified secure")
    XCTAssertEqual(field.value, before, "nothing typed")
  }

  func testAPlainTextAreaPastItsFirstLineIsReadAsBefore() {
    // Every unit counted in both spaces: the range is the value's.
    let field = RichField("first line\nsecond line\nthird", omitting: { _, _ in false }, caret: NSRange(location: 17, length: 5))
    let (error, record) = type("XQ", into: field)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertEqual(field.value, "first line\nsecondXQ\nthird")
    XCTAssertNil(record["placements"])
    XCTAssertNil(record["unplaced"])
  }

  func testAReturnTypedAtACaretAtABlocksEndConfirms() {
    // Every candidate of a caret is one length: an ending Return there collides with nothing.
    let field = RichField(blocks: ["a", "b", "c"], caret: NSRange(location: 3, length: 0))
    let (error, record) = type("X\n", into: field)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertEqual(field.value, "a\nbX\n\nc")
    XCTAssertEqual(record["placements"] as? Int, 2)
  }

  func testADroppedReturnOverASelectionToABlocksEndIsNeverConfirmed() {
    // The review of cd3dc5fd9..e1bf37885: "b" selected with its break kept, "X" and a Return typed, the Return dropped,
    // reads as the right result of the break taken with it.
    let field = RichField(blocks: ["a", "b", "c"], caret: NSRange(location: 2, length: 1))
    field.mangle = { text, at in (text == "\r" ? "" : text, at) }
    let (error, record) = type("X\n", into: field)
    XCTAssertEqual(field.value, "a\nX\nc")
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "selectionUnplaced")
    XCTAssertEqual(record["unplaced"] as? String, "ambiguous")
    XCTAssertNil(record["expectedLength"], "no excerpt claims a mismatch")
  }

  func testAReturnTypedOverASelectionToABlocksEndIsUnconfirmedAsTheDoubledOneWouldRead() {
    // The stated cost: the right result reads as the break taken and the Return doubled, so it is not confirmed either.
    let field = RichField(blocks: ["a", "b", "c"], caret: NSRange(location: 2, length: 1))
    let (error, record) = type("X\n", into: field)
    XCTAssertEqual(field.value, "a\nX\n\nc")
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "selectionUnplaced")
    XCTAssertEqual(record["unplaced"] as? String, "ambiguous")
  }

  func testASecretOverASelectionWhoseCandidatesDifferInLengthConfirmsNothingWhereverItsReturnLies() {
    // The review of e1bf37885..1adb05b77: the snapshot alone decides, so a secret starting with a Return and one with a
    // Return inside answer alike, with the same reads.
    var schedules: [[String]] = []
    for secret in ["\nXY", "X\nY"] {
      let field = RichField(blocks: ["a", "bc"], caret: NSRange(location: 2, length: 1))
      let (error, record) = type(secret, into: field, concealed: true)
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", secret.debugDescription)
      XCTAssertEqual(record["reason"] as? String, "concealedMismatch", secret.debugDescription)
      XCTAssertNil(record["unplaced"], "a secret's answer names nothing of the place")
      schedules.append(field.calls.filter { $0 == "value" || $0 == "range" })
    }
    XCTAssertEqual(schedules[0], schedules[1], "the same reads whatever the secret")
    // At a caret every candidate is one length: a secret with a Return confirms.
    let caret = RichField(blocks: ["a", "bc"], caret: NSRange(location: 1, length: 0))
    XCTAssertNil(type("\nXY", into: caret, concealed: true).0)
  }

  func testAnUnplacedRangeConfirmsNothing() {
    let field = RichField(blocks: ["a" + String(repeating: "\u{FFFC}", count: 9), "b"], caret: NSRange(location: 1, length: 0))
    let (error, record) = type("XQ", into: field)
    XCTAssertTrue(field.value.hasPrefix("aXQ"), "the text went in at the range's own offset")
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "selectionUnplaced")
    XCTAssertEqual(record["unplaced"] as? String, "range")
  }

  func testWebKitsRichTextPastItsFirstBlockIsUnplacedNeverAWrongMismatch() {
    // AXStringForRange reads the value while the range counts the ranged units: the expected value lies at the wrong
    // place, so a right result reads as a mismatch, which, read as the text typed a little later, is answered as one the
    // units may make. No marker is read (ruling 1ea561bc:824).
    for (phrase, end, length, shown) in [("no new", true, 0, "no newXQ marketing"), ("italic", false, 6, "with XQ text")] {
      let field = webKitDoc(caretAt: phrase, end: end, length: length)
      let (error, record) = type("XQ", into: field)
      XCTAssertTrue(field.value.contains(shown), "\(phrase): the text went in right")
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", phrase)
      XCTAssertEqual(record["reason"] as? String, "selectionUnplaced", phrase)
      XCTAssertEqual(record["unplaced"] as? String, "later", phrase)
      XCTAssertNil(record["expectedLength"], "\(phrase): no excerpt claims a mismatch")
      XCTAssertFalse(error?.message.contains("expected") ?? true, phrase)
      XCTAssertTrue(error?.message.contains("may count its selection in other units than its text") ?? false, phrase)
      XCTAssertFalse(field.calls.contains { $0.hasPrefix("marker") }, phrase)
    }
  }

  func testWebKitsRichTextPastItsFirstBlockStillShowsAWrongResultsMismatch() {
    let field = webKitDoc(caretAt: "no new", end: true)
    field.mangle = { text, at in (text == "Q" ? "" : text, at) }
    let (error, record) = type("XQ", into: field)
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "valueMismatch", "not the text as typed anywhere: a mismatch, with its excerpt")
    XCTAssertNil(record["unplaced"])
  }

  func testWebKitsRichTextInItsFirstBlockConfirmsAsBefore() {
    let field = webKitDoc(caretAt: "Quarterly", end: true)
    let (error, record) = type("XQ", into: field)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertNil(record["unplaced"])
  }

  func testASafariTextAreasDroppedTextKeepsItsMismatch() {
    // The review of e1bf37885..1adb05b77: a character dropped in a text area read as itself typed over itself.
    let field = RichField("a\nQ", omitting: { _, _ in false }, caret: NSRange(location: 2, length: 0))
    field.rangeReadsValue = true
    field.mangle = { _, at in ("", at) }
    let (error, record) = type("Q", into: field)
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["reason"] as? String, "valueMismatch")
    XCTAssertNil(record["unplaced"])
  }

  func testTheTextTypedLaterIsBoundByTheGapsBeforeIt() {
    let before = Array("ab\n\ncd".utf16), typed = Array("X".utf16)
    XCTAssertTrue(readbackTypedLater(before: before, actual: Array("ab\n\ncXd".utf16), range: NSRange(location: 3, length: 0), typed: typed),
                  "two gap units before the place, two units later")
    XCTAssertFalse(readbackTypedLater(before: before, actual: Array("ab\n\ncdX".utf16), range: NSRange(location: 3, length: 0), typed: typed),
                   "three units later, with two gap units before it")
    XCTAssertFalse(readbackTypedLater(before: before, actual: Array("Xab\n\ncd".utf16), range: NSRange(location: 3, length: 0), typed: typed),
                   "earlier than the range")
    XCTAssertFalse(readbackTypedLater(before: before, actual: Array("ab\n\ncY".utf16), range: NSRange(location: 3, length: 0), typed: typed),
                   "not the text as typed")
    XCTAssertFalse(readbackTypedLater(before: Array("ab\ncd".utf16), actual: Array("ab\ncXd".utf16), range: NSRange(location: 3, length: 0), typed: typed),
                   "no block break as WebKit shows one before it")
    XCTAssertFalse(readbackTypedLater(before: Array("ab\n\ncd".utf16), actual: Array("ab\n\nXd".utf16), range: NSRange(location: 3, length: 0), typed: typed),
                   "a caret that became a selection of text")
    XCTAssertFalse(readbackTypedLater(before: Array("a\n\n\nb".utf16), actual: Array("a\n\nX\nb".utf16), range: NSRange(location: 3, length: 0),
                                      typed: Array("X\n".utf16)), "a caret that became a selection of a break: a dropped Return")
  }
}
