import XCTest
@testable import Engine

// #719: type_text's read-back in Safari's rich text past its first block, its selection placed in its value's units by
// the field's own text markers (MarkerSelect.swift `markerSelectionOffsets`, TypeReadbackPlacement.swift
// `readbackMarkerPlacement`, TypeReadback.swift's snapshot), under ruling 1708's four conditions and the coordinator's
// fifth: no concealed request takes the marker path. The fake keeps Safari's three unit spaces apart, as the live gates
// read them. (a) The marker text, the pre-edit unit the text markers delimit: one break per block, a list item's
// marker, U+FFFC for an image (#716's probe, run 50520748852). (b) The public AX range (AXSelectedTextRange): one unit
// per block and per hard break, nothing for a list marker and nothing for an inline image (`type-rich`, runs 50735931300
// and 50736702258: "alpha words" read at 24 with the caret before an image, and "alphaXQ words" at 26 both for the text
// typed there and for the text the page put past the image; in two paragraphs with an image opening the second, the
// range 12 where the value counts 13, then 14 for either landing). (c) The value (AXValue): two breaks per block in
// WebKit's paragraphs, one in a `<div>` editor (the div-line rows), nothing for an image or a list marker. The read-back
// runs whole over a fake Safari field.

/// A fake Safari rich text: a document of tokens, each with what its value, its marker text and its range show of it,
/// the DOM selection between tokens, and what typing does to it (a Return a new block). Every marker call the
/// read-back's placement makes is logged in `calls` ("marker …"), each after the read-back's classification of its own.
final class SafariField {
  /// `placeholder`: the `<br>` a browser puts after a trailing hard break so its empty line shows (`placeholderShows`: as
  /// a break in the value, or as nothing).
  enum Token: Equatable { case char(UInt16), block, image, hardBreak, list([UInt16]), placeholder }
  var tokens: [Token]
  /// The DOM selection, as token positions.
  var selection: (start: Int, end: Int)
  var role = "AXTextArea"
  var subrole: ReadbackSubrole = .absent
  /// The role read after which the field reads as a password field (0: the next).
  var secureAfterRoleReads: Int?
  /// What the page does with typed tokens: the tokens it puts in, and where, in place of the selection.
  var mangle: (([Token], (Int, Int)) -> ([Token], (Int, Int)))?
  /// Where the page leaves the caret, from right after what it put in.
  var caretShift = 0
  /// The marker placement's answer for a field whose marker text is not read (`unread`), where not nil.
  var markersUnread = false
  /// A click that lands between the snapshot's range read and the markers' selection read, moving the caret this many
  /// tokens on.
  var clickBeforeMarkerSelection: Int?
  /// Whether the read-back may ask the markers at all (main's engine may not).
  var markersEnabled = true
  /// The marker read in place of this fake's own (the production bridge over another fake's Accessibility calls).
  var markerRead: ((SafariField, [UInt16], NSRange, @escaping () -> Bool) throws -> ReadbackMarkerPlaced)?
  /// What the page holds once the last key has gone in (`deliveries` of them), whatever the keys did before.
  var landing: (tokens: [Token], caret: Int)?
  var deliveries = 0
  var placeholderShows = true
  /// AXSelectedTextRange answers nothing once a key has gone in.
  var rangeUnreadableAfterTyping = false
  private var keyed = false
  var calls: [String] = []
  var clock: Double = 0
  /// How much further the clock moves than a wait asks: fewer reads of a page that holds still.
  var timeScale = 1.0

  /// Blocks of text; in a block, U+FFFC an image and U+2028 a hard break; `lists` a list item's marker by block.
  init(blocks: [String], lists: [Int: String] = [:]) {
    var out: [Token] = []
    for (b, block) in blocks.enumerated() {
      if b > 0 { out.append(.block) }
      if let marker = lists[b] { out.append(.list(Array(marker.utf16))) }
      for unit in block.utf16 {
        switch unit {
        case 0xFFFC: out.append(.image)
        case 0x2028: out.append(.hardBreak)
        default: out.append(.char(unit))
        }
      }
    }
    tokens = out
    selection = (0, 0)
  }

  private func units(_ token: Token, _ space: (Token) -> [UInt16]) -> [UInt16] { space(token) }
  /// The breaks the value shows per block: WebKit's paragraphs two, a `<div>` editor's one.
  var blockBreaks = 2
  func valueUnits(_ t: Token) -> [UInt16] {
    switch t {
    case .char(let u): return [u]
    case .block: return [UInt16](repeating: 0x0A, count: blockBreaks)
    case .image, .list: return []
    case .hardBreak: return [0x0A]
    case .placeholder: return placeholderShows ? [0x0A] : []
    }
  }
  static func markerUnits(_ t: Token) -> [UInt16] {
    switch t { case .char(let u): return [u]; case .block, .hardBreak, .placeholder: return [0x0A]; case .image: return [0xFFFC]; case .list(let m): return m }
  }
  /// Safari's public AX range (AXSelectedTextRange): one unit per block and per hard break, nothing for a list marker or an
  /// inline image (live, runs 50735931300 and 50736702258, above). Not the marker text's unit, which counts an image.
  static func rangeCount(_ t: Token) -> Int {
    switch t { case .char, .block, .hardBreak: return 1; case .image, .list, .placeholder: return 0 }
  }
  private func count(_ upTo: Int, _ measure: (Token) -> Int) -> Int { tokens[0..<upTo].reduce(0) { $0 + measure($1) } }

  var value: String { let u = tokens.flatMap(valueUnits); return String(utf16CodeUnits: u, count: u.count) }
  var markerText: [UInt16] { tokens.flatMap(Self.markerUnits) }
  var reportedRange: NSRange {
    let a = count(selection.start, Self.rangeCount), b = count(selection.end, Self.rangeCount)
    return NSRange(location: a, length: b - a)
  }
  var markerSelection: (Int, Int) { (count(selection.start) { Self.markerUnits($0).count }, count(selection.end) { Self.markerUnits($0).count }) }
  /// The selection in the value's units.
  var valueSelection: NSRange {
    let a = count(selection.start) { self.valueUnits($0).count }, b = count(selection.end) { self.valueUnits($0).count }
    return NSRange(location: a, length: b - a)
  }

  /// The token position right after (or before) `phrase`, which must be text.
  func place(_ phrase: String, end: Bool = false) -> Int {
    let chars = Array(phrase.utf16)
    for start in tokens.indices where start + chars.count <= tokens.count {
      if (0..<chars.count).allSatisfy({ tokens[start + $0] == .char(chars[$0]) }) { return end ? start + chars.count : start }
    }
    XCTFail("no \(phrase.debugDescription)")
    return 0
  }

  func deliver(_ text: [UInt16]) {
    keyed = true
    var typed = text.map { $0 == 0x0D ? Token.block : Token.char($0) }
    var at = selection
    if let mangle { let (t, a) = mangle(typed, at); typed = t; at = (a.0, a.1) }
    tokens.replaceSubrange(at.start..<at.end, with: typed)
    selection = (at.start + typed.count + caretShift, at.start + typed.count + caretShift)
    if let landing {
      deliveries -= 1
      if deliveries == 0 { tokens = landing.tokens; selection = (landing.caret, landing.caret) }
    }
  }

  /// AXStringForRange as Safari answers it: the value's units, nil past its end.
  func string(_ range: NSRange) -> String? {
    let u = Array(value.utf16)
    guard range.location >= 0, range.length > 0, range.location + range.length <= u.count else { return nil }
    return String(utf16CodeUnits: Array(u[range.location..<(range.location + range.length)]), count: range.length)
  }

  /// The marker placement as the live one makes it (`markerSelectionOffsets`' calls, each after `open`), with the
  /// field's marker text and selection as this fake holds them.
  func markerPlacement(_ value: [UInt16], _ range: NSRange, _ open: () -> Bool) throws -> ReadbackMarkerPlaced {
    for call in ["field range", "field text"] {
      guard open() else { throw MarkerFieldClosed() }
      calls.append("marker \(call)")
    }
    if markersUnread { return readbackMarkerPlaced(.unread, value: value) }
    let marker = markerText
    if marker == value { return readbackMarkerPlaced(.plain, value: value) }
    for call in ["order", "order", "selection", "start text", "end text"] {
      guard open() else { throw MarkerFieldClosed() }
      if call == "selection", let n = clickBeforeMarkerSelection { selection = (selection.end + n, selection.end + n) }
      calls.append("marker \(call)")
      // The live read's own check: the range read with the selected markers against the snapshot's.
      if call == "selection", reportedRange != range { return readbackMarkerPlaced(.moved, value: value) }
    }
    let (a, b) = markerSelection
    return readbackMarkerPlaced(.offsets(marker: marker, start: a, end: b), value: value)
  }

  var reads: ReadbackReads<SafariField> {
    ReadbackReads(focused: { .field(self, by: .focus) },
                  stillFocused: { _, _ in .focused },
                  role: { f in
                    f.calls.append("role")
                    if let n = f.secureAfterRoleReads { if n == 0 { f.role = "AXSecureTextField" }; f.secureAfterRoleReads = n - 1 }
                    return f.role
                  },
                  subrole: { f in f.calls.append("subrole"); return f.subrole },
                  value: { f in f.calls.append("value"); return f.value },
                  valueUnits: { f in f.calls.append("value"); return Array(f.value.utf16) },
                  range: { f in f.calls.append("range"); return f.rangeUnreadableAfterTyping && f.keyed ? nil : f.reportedRange },
                  rangedString: { f, range in f.calls.append("ranged"); return f.string(range) },
                  rangeCountsLikeMarkers: true,
                  markerPlacement: !markersEnabled ? nil : { f, value, range, open in
                    try f.markerRead.map { try $0(f, value, range, open) } ?? f.markerPlacement(value, range, open)
                  },
                  now: { self.clock }, sleep: { self.clock += $0 * self.timeScale })
  }
}

final class TypeReadbackSafariMarkerTests: XCTestCase {
  /// The gate's document (the page's DOC_HTML) as Safari shows it, block for block as its live value reads (`type-rich`,
  /// run 50747092073: the callout's icon a block of its own, then the code and the cat paragraphs): the bullets and the
  /// numbered items real list items, whose markers its marker text shows and its value and AX range do not; the image
  /// and the hard break as the page has them. Its caret right after the image reads 338 in the AX range, as live.
  private let blocks = ["Quarterly plan", "We keep the core team and ship on time.", "First item with italic text", "Second item \u{1F600} emoji",
                        "\u{1F4A1}", "Note: keep the budget flat.", "Then we ship no new marketing. Old plans retire.", "alpha step", "beta step",
                        "Run npm test before the \u{1F680} launch.", "the cat sat; the cat ran; the dog sat.",
                        "price\u{A0}100 USD and emoji \u{1F44D}\u{1F3FD} thumbs", "line one\u{2028}line two", "Logo \u{FFFC} after image.",
                        "A bold mixed run ends here."]
  private let lists = [2: "\u{2022} ", 3: "\u{2022} ", 7: "1. ", 8: "2. "]
  private func doc() -> SafariField { SafariField(blocks: blocks, lists: lists) }

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }
  @discardableResult
  private func type(_ text: String, into field: SafariField, concealed: Bool = false, baseline: BaselineWait? = nil) -> (EngineError?, [String: Any]) {
    var meta = meta()
    let units = typedUnits(text, press: { unit in unit < 0x80 && unit != 0x0D ? KeyPress(keyCode: CGKeyCode(unit), modifiers: []) : nil })
    do {
      try keyTextReadBack(units, concealed: concealed, baseline: baseline, reads: field.reads, checkSource: { _, _ in }, checkIntervention: {},
                          post: { event in
                            if event.kind == .down, let text = event.text { field.deliver(text) }
                            return true
                          }, pause: {}, meta: &meta)
      return (nil, meta.wire["typeReadback"] as? [String: Any] ?? [:])
    } catch {
      return (error as? EngineError, meta.wire["typeReadback"] as? [String: Any] ?? [:])
    }
  }
  private func field(caret phrase: String, end: Bool = false) -> SafariField {
    let f = doc()
    let p = f.place(phrase, end: end)
    f.selection = (p, p)
    return f
  }
  private func field(from a: String, _ aEnd: Bool, to b: String, _ bEnd: Bool) -> SafariField {
    let f = doc()
    f.selection = (f.place(a, end: aEnd), f.place(b, end: bEnd))
    return f
  }

  // MARK: the placement

  func testMarkerOffsetsPlaceAtTheCharacterTheyTouch() {
    let value = Array("ab\n\ncd".utf16), marker = Array("ab\ncd".utf16)
    XCTAssertEqual(readbackMarkerPlacement(value: value, marker: marker, start: 2, end: 2), [NSRange(location: 2, length: 0)], "a block's end: before its breaks")
    XCTAssertEqual(readbackMarkerPlacement(value: value, marker: marker, start: 3, end: 3), [NSRange(location: 4, length: 0)], "the next block's start: after them")
    XCTAssertEqual(readbackMarkerPlacement(value: value, marker: marker, start: 1, end: 4), [NSRange(location: 1, length: 4)], "across the break")
    XCTAssertEqual(readbackMarkerPlacement(value: value, marker: marker, start: 2, end: 3), [NSRange(location: 2, length: 2)], "the break alone")
    // A list item's marker, which the value does not show: before it or after it, the item's first character.
    let item = Array("plan\n\nbeta".utf16), listed = Array("plan\n2. beta".utf16)
    XCTAssertEqual(readbackMarkerPlacement(value: item, marker: listed, start: 5, end: 5), [NSRange(location: 6, length: 0)])
    XCTAssertEqual(readbackMarkerPlacement(value: item, marker: listed, start: 8, end: 8), [NSRange(location: 6, length: 0)])
    XCTAssertEqual(readbackMarkerPlacement(value: item, marker: listed, start: 4, end: 4), [NSRange(location: 4, length: 0)])
    // An image, U+FFFC in the marker text and nothing in the value: either side of it is the one place.
    let logo = Array("a\n\nLogo  after".utf16), image = Array("a\nLogo \u{FFFC} after".utf16)
    XCTAssertEqual(readbackMarkerPlacement(value: logo, marker: image, start: 7, end: 7), [NSRange(location: 8, length: 0)])
    XCTAssertEqual(readbackMarkerPlacement(value: logo, marker: image, start: 8, end: 8), [NSRange(location: 8, length: 0)])
    // A hard break the value and the marker text both show.
    let br = Array("a\n\none\ntwo".utf16), brMarker = Array("a\none\ntwo".utf16)
    XCTAssertEqual(readbackMarkerPlacement(value: br, marker: brMarker, start: 6, end: 6), [NSRange(location: 7, length: 0)])
  }

  func testAnOffsetInsideARunOfBreaksIsBoundedByTheBreaksWidths() {
    // A caret in an empty block between two, no character beside it: each marker break is two value units where the run
    // is all block breaks, so one place, after the first block's break.
    XCTAssertEqual(readbackMarkerPlacement(value: Array("a\n\n\n\nb".utf16), marker: Array("a\n\nb".utf16), start: 2, end: 2),
                   [NSRange(location: 3, length: 0)])
    // Two empty blocks: the first one's place only, never the second's (the review of 44a4352c..ee8b71a1, item 2).
    let empties = Array("a\n\n\n\n\n\nb".utf16), emptiesMarker = Array("a\n\n\nb".utf16)
    XCTAssertEqual(readbackMarkerPlacement(value: empties, marker: emptiesMarker, start: 2, end: 2), [NSRange(location: 3, length: 0)])
    XCTAssertEqual(readbackMarkerPlacement(value: empties, marker: emptiesMarker, start: 3, end: 3), [NSRange(location: 5, length: 0)])
    // The first block break selected: its two units, one range.
    XCTAssertEqual(readbackMarkerPlacement(value: Array("a\n\n\n\nb".utf16), marker: Array("a\n\nb".utf16), start: 1, end: 2),
                   [NSRange(location: 1, length: 2)])
    // A block break and a hard break, three value units for two marker breaks: which is which is not told, so no place
    // (the re-review of 44a4352c..d8964730, item 4: among hard breaks, a second empty block lay within the bounds).
    XCTAssertNil(readbackMarkerPlacement(value: Array("a\n\n\nb".utf16), marker: Array("a\n\nb".utf16), start: 2, end: 2))
    XCTAssertNil(readbackMarkerPlacement(value: Array("a\n\n\n\n\n\n\n\n\n\nb".utf16), marker: Array("a\n\n\n\n\n\nb".utf16), start: 4, end: 4))
    // Every break one unit (a `<div>` editor's blocks): one place, the same offset.
    XCTAssertEqual(readbackMarkerPlacement(value: Array("a\n\n\nb\u{FFFC}".utf16), marker: Array("a\n\n\nb\u{FFFC}".utf16), start: 2, end: 2),
                   [NSRange(location: 2, length: 0)])
    XCTAssertNil(readbackMarkerPlacement(value: Array("ab\n\ncd".utf16), marker: Array("ab\nce".utf16), start: 3, end: 3), "other text")
    XCTAssertNil(readbackMarkerPlacement(value: Array("ab\n\ncd".utf16), marker: Array("ab\ncd".utf16), start: 3, end: 2), "backwards")
    XCTAssertNil(readbackMarkerPlacement(value: Array(("a" + String(repeating: "\n", count: 60) + "b").utf16),
                                         marker: Array(("a" + String(repeating: "\n", count: 40) + "b").utf16), start: 20, end: 20), "mixed widths")
  }

  func testAnImageAtTheSelectionsEdgeConfirmsNothing() {
    // An image the value shows nothing of: selected alone it has no place (#719's high review, item 1: the right
    // replacement and text typed before the image it kept read alike), and with text, or right after the selection,
    // the placement is marked unobservable, so no read confirms.
    let value = Array("a\n\nbc".utf16), marker = Array("a\nb\u{FFFC}c".utf16)
    XCTAssertNil(readbackMarkerPlacement(value: value, marker: marker, start: 3, end: 4))
    XCTAssertEqual(readbackMarkerPlacement(value: value, marker: marker, start: 2, end: 4), [NSRange(location: 3, length: 1)])
    XCTAssertEqual(readbackMarkerBoundary(marker: marker, start: 2, end: 4), ReadbackMarkerBoundary(imageAtEdit: true, breakAfter: false))
    XCTAssertEqual(readbackMarkerBoundary(marker: marker, start: 3, end: 3), ReadbackMarkerBoundary(imageAtEdit: true, breakAfter: false))
    XCTAssertEqual(readbackMarkerBoundary(marker: marker, start: 4, end: 4), ReadbackMarkerBoundary(imageAtEdit: false, breakAfter: false, imageBefore: true),
                   "an image right before the caret, which Safari's AX range counts as nothing")
    for (name, from, to) in [("the image alone", 0, 1), ("text and the image", -1, 1), ("a caret before it", 0, 0), ("a caret after it", 1, 1),
                             ("text after it", 1, 2)] {
      let f = SafariField(blocks: ["Quarterly plan", "We keep it", "Logo \u{FFFC}bc"])
      let at = f.place("Logo ", end: true)
      f.selection = (at + from, at + to)
      let (error, record) = type("XQ", into: f)
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", "\(name): \(record)")
      XCTAssertEqual(record["confirmed"] as? Bool, false, name)
    }
  }

  func testAWidthWithNoReturnTypedKeepsMainsComparison() {
    // #719's high review, item 3: a caret whose AX range is its value's place, past a block, with no Return typed: main's
    // own comparison, which needs no caret, so a caret that cannot be read after the typing loses nothing. A field whose
    // blocks show one break each, a list item's marker making the markers place the selection (an image no longer evens
    // out a doubled break: Safari's AX range counts it as nothing, live).
    let f = SafariField(blocks: ["a", "item", "bcd"], lists: [1: "\u{2022} "])
    f.blockBreaks = 1
    let at = f.place("bcd") + 1
    f.selection = (at, at)
    XCTAssertEqual(f.reportedRange.location, f.valueSelection.location, "the range is its value's place")
    f.rangeUnreadableAfterTyping = true
    let (error, record) = type("X", into: f)
    XCTAssertNil(error, "\(error?.message ?? "") \(record)")
    XCTAssertNil(record["placements"], "main's comparison")
  }

  /// A landing typed over `c`'s selection (`searchField`): the answer, the record, and the field after it.
  private func landed(_ c: SearchCase, _ landing: Landing, markers: Bool, placeholderShows: Bool) -> (EngineError?, [String: Any], SafariField) {
    let f = searchField(c, landing: landing, placeholderShows: placeholderShows)
    f.markersEnabled = markers
    let (error, record) = type(c.text, into: f)
    return (error, record, f)
  }

  /// A right result main confirms that #719 refuses, with its witness: the wrong landing `witness` (from `edits`) reads
  /// as it does, value and caret alike, under a placeholder `<br>` that shows, and main confirms it too. The answer after
  /// the keys went in says the text may have gone in and not to type it again.
  private func assertWitnessedRefusal(_ c: SearchCase, witness witnessName: String, unplaced: String = "ambiguous", file: StaticString = #filePath,
                                      line: UInt = #line) throws {
    let probe = SafariField(blocks: c.blocks, lists: c.lists)
    let (right, wrong) = edits(probe.tokens, (c.from(probe), c.to(probe)), c.text)
    let witness = try XCTUnwrap(wrong.first { $0.0 == witnessName }?.1, file: file, line: line)
    let (_, _, seen) = landed(c, witness, markers: false, placeholderShows: true)
    XCTAssertNil(landed(c, witness, markers: false, placeholderShows: true).0, "main confirms the witness", file: file, line: line)
    for shows in [true, false] {
      let (mains, _, read) = landed(c, right, markers: false, placeholderShows: shows)
      XCTAssertNil(mains, "placeholder \(shows): main confirms the right result", file: file, line: line)
      let (ours, record, _) = landed(c, right, markers: true, placeholderShows: shows)
      XCTAssertEqual(ours?.errorName, "typeUnconfirmed", "placeholder \(shows)", file: file, line: line)
      XCTAssertEqual(record["reason"] as? String, "selectionUnplaced", file: file, line: line)
      XCTAssertEqual(record["unplaced"] as? String, unplaced, file: file, line: line)
      let message = ours?.message ?? ""
      XCTAssertTrue(message.hasPrefix("The text was typed, but ") && message.contains("some or all of it may have gone in")
                    && message.contains("do not type the text again"), message, file: file, line: line)
      XCTAssertEqual(read.value, seen.value, "the witness reads as the right result", file: file, line: line)
      XCTAssertEqual(read.reportedRange, seen.reportedRange, "its caret as well", file: file, line: line)
    }
  }

  func testAReturnOverASelectedBreakBeforeAnEmptyBlockConfirmsNothing() throws {
    // The first block break selected, a Return typed: the field reads as before, its caret one on, as main confirms; a
    // hard break with the placeholder `<br>` a browser pads it with reads the same and main confirms it as well, so no
    // read tells them apart and nothing confirms (the ruling on #719's high re-check: no fallback re-confirms it).
    let separated = ["Quarterly plan", "", "We keep it"]
    let at = { (f: SafariField) in f.place("Quarterly plan", end: true) }
    try assertWitnessedRefusal(SearchCase(name: "separated", blocks: separated, from: at, to: { at($0) + 1 }, text: "\n"),
                               witness: "Returns as hard breaks, padded")
    // The page ignoring the Return and leaving the caret where the selection started: unconfirmed as well.
    let ignored = SafariField(blocks: separated)
    ignored.selection = (at(ignored), at(ignored) + 1)
    ignored.mangle = { _, at in ([.block], at) }
    ignored.caretShift = -1
    let (ignoredError, ignoredRecord) = type("\n", into: ignored)
    XCTAssertEqual(ignoredError?.errorName, "typeUnconfirmed", "\(ignoredRecord)")
    // A caret in the first of two empty blocks: text the page put into the second is not confirmed.
    for (name, shift) in [("right", 0), ("the next empty block", 1)] {
      let f = SafariField(blocks: ["Quarterly plan", "", "", "We keep it"])
      let caret = f.place("Quarterly plan", end: true) + 1
      f.selection = (caret, caret)
      f.mangle = { t, at in (t, (at.0 + shift, at.1 + shift)) }
      let (error, record) = type("XQ", into: f)
      XCTAssertEqual(error == nil, shift == 0, "\(name): \(error?.message ?? "") \(record)")
      XCTAssertEqual(record["markers"] as? String, "placed", name)
    }
  }

  func testAReturnAtTheFieldsEndConfirmsNothingWhereAHardBreakReadsAlike() throws {
    // The re-check of #719's high review found main's placeholder-line keep lost where an image evened out a doubled break
    // before a Return at the field's end, a padded hard break its witness. Safari's AX range counts an image as nothing
    // (live, runs 50735931300 and 50736702258), so no image evens out a break and that field does not exist. The shape
    // stands where the AX range is the value's place: a field whose blocks show one break each, a list item's marker
    // making the markers place the selection. There the new block reads as one break, as a hard break does, value and
    // caret, and main confirms both: nothing confirms.
    let end = { (f: SafariField) in f.place("bcd", end: true) }
    for text in ["\n", "XQ\n"] {
      try assertWitnessedRefusal(SearchCase(name: "divs end", blocks: ["a", "item", "bcd"], lists: [1: "\u{2022} "], blockBreaks: 1, from: end, to: end,
                                            text: text), witness: "Returns as hard breaks")
    }
  }

  func testTextTypedPastAnImageRightAfterTheCaretIsNeverConfirmed() throws {
    // #742: in a field whose paragraphs show one break, the markers place a caret right before an image where main's range
    // is, and main's comparison, which reads no caret once the value changed, confirmed text the page put after the image.
    // Neither the value nor the caret read after the typing tells that late text from the right text: Safari's AX range
    // counts the image as nothing (live, run 50736702258: "alphaXQ words" at 26 for both), and the right text reads, value
    // and caret alike, as the page taking the image too (the converse in #719's high review, item 1), which main confirms
    // as well. So neither confirms: the image at the selection's edge, the right one's refusal witnessed by the image taken.
    let at = { (f: SafariField) in f.place("Logo ", end: true) }
    for text in ["XQ", "X\nQ", "XQ\n", "\n"] {
      let c = SearchCase(name: "divs beforeImage", blocks: blocks, lists: lists, blockBreaks: 1, from: at, to: at, text: text)
      let probe = SafariField(blocks: c.blocks, lists: c.lists)
      let (right, wrong) = edits(probe.tokens, (at(probe), at(probe)), text)
      let late = try XCTUnwrap(wrong.first { $0.0 == "a position late" }?.1)
      let taken = try XCTUnwrap(wrong.first { $0.0 == "image after taken" }?.1)
      for shows in [true, false] {
        let name = "\(text.debugDescription) placeholder \(shows)"
        let (mainLate, _, lateRead) = landed(c, late, markers: false, placeholderShows: shows)
        XCTAssertNil(mainLate, "\(name): main confirms the late text")
        let (ourLate, lateRecord, _) = landed(c, late, markers: true, placeholderShows: shows)
        XCTAssertEqual(ourLate?.errorName, "typeUnconfirmed", name)
        XCTAssertEqual(lateRecord["reason"] as? String, "selectionUnplaced", name)
        let (mainRight, _, rightRead) = landed(c, right, markers: false, placeholderShows: shows)
        XCTAssertNil(mainRight, "\(name): main confirms the right text")
        let (ourRight, rightRecord, _) = landed(c, right, markers: true, placeholderShows: shows)
        XCTAssertEqual(ourRight?.errorName, "typeUnconfirmed", name)
        XCTAssertEqual(rightRecord["unplaced"] as? String, "ambiguous", name)
        let (mainTaken, _, takenRead) = landed(c, taken, markers: false, placeholderShows: shows)
        XCTAssertNil(mainTaken, "\(name): main confirms the image taken")
        // The reads after the typing: one value and one caret for all three.
        XCTAssertEqual(lateRead.value, rightRead.value, name)
        XCTAssertEqual(takenRead.value, rightRead.value, name)
        XCTAssertEqual(lateRead.reportedRange, rightRead.reportedRange, name)
        XCTAssertEqual(takenRead.reportedRange, rightRead.reportedRange, name)
      }
    }
  }

  func testAMarkedPlacementConfirmsOnlyWithItsCaretRightAfterTheText() {
    // A Return as a new paragraph, whose two breaks the value shows: right, the caret right after the text. Two hard
    // breaks read the same value, and Safari's AX range, counting one unit for each, puts the caret one unit further on
    // (the fourth review of #719). An image is no such case: that range counts it as nothing (below).
    let right = field(caret: "no new", end: true)
    let (rightError, rightRecord) = type("X\nQ", into: right)
    XCTAssertNil(rightError, "\(rightError?.message ?? "") \(rightRecord)")
    XCTAssertEqual(rightRecord["markers"] as? String, "placed")
    let hard = field(caret: "no new", end: true)
    hard.mangle = { t, at in (t.flatMap { $0 == .block ? [SafariField.Token.hardBreak, .hardBreak] : [$0] }, at) }
    let (hardError, hardRecord) = type("X\nQ", into: hard)
    XCTAssertEqual(hardError?.errorName, "typeUnconfirmed", "\(hardRecord)")
    XCTAssertEqual(hardRecord["unplaced"] as? String, "caret")
  }

  /// The image right before the caret in #214's document ("Logo <img> after image."), and in a field whose blocks show
  /// one break each, where main's range is the value's place and main confirms.
  private func imageBeforeCases(_ text: String) -> [SearchCase] {
    let at = { (f: SafariField) in f.place(" after image") }
    return [SearchCase(name: "afterImage", blocks: blocks, lists: lists, from: at, to: at, text: text),
            SearchCase(name: "divs afterImage", blocks: blocks, lists: lists, blockBreaks: 1, from: at, to: at, text: text)]
  }

  /// A wrong landing at an image right before the caret, which Safari's AX range counts as nothing (live, runs 50735931300
  /// and 50736702258): #719 confirms neither it nor the right text, which reads alike, value and caret; main confirms
  /// both where its range is the value's place.
  private func assertImageBeforeRefused(_ wrongName: String, file: StaticString = #filePath, line: UInt = #line) throws {
    for text in ["XQ", "X\nQ"] {
      for c in imageBeforeCases(text) {
        let probe = SafariField(blocks: c.blocks, lists: c.lists)
        let (right, wrong) = edits(probe.tokens, (c.from(probe), c.to(probe)), c.text)
        let landing = try XCTUnwrap(wrong.first { $0.0 == wrongName }?.1, file: file, line: line)
        for shows in [true, false] {
          let name = "\(c.name) \(text.debugDescription) placeholder \(shows)"
          let (ours, record, read) = landed(c, landing, markers: true, placeholderShows: shows)
          XCTAssertEqual(ours?.errorName, "typeUnconfirmed", "\(name): \(wrongName) \(record)", file: file, line: line)
          XCTAssertEqual(record["unplaced"] as? String, "ambiguous", name, file: file, line: line)
          let (rightOurs, _, rightRead) = landed(c, right, markers: true, placeholderShows: shows)
          XCTAssertEqual(rightOurs?.errorName, "typeUnconfirmed", "\(name): the right text", file: file, line: line)
          XCTAssertEqual(read.value, rightRead.value, "\(name): the value", file: file, line: line)
          XCTAssertEqual(read.reportedRange, rightRead.reportedRange, "\(name): the caret", file: file, line: line)
          if c.blockBreaks == 1 {
            XCTAssertNil(landed(c, landing, markers: false, placeholderShows: shows).0, "\(name): main confirms it", file: file, line: line)
          }
        }
        if c.blockBreaks == 1 { try assertWitnessedRefusal(c, witness: wrongName, file: file, line: line) }
      }
    }
  }

  func testTheFakeReadsAsLiveSafariDid() throws {
    // Absolute readings, not only alike ones: the AX range and the value before and after the typing as `type-rich` read
    // them live. The gate's document, the caret right after the image (run 50747092073, `afterImageTaken` and
    // `afterImageEarly`): 338, then 340 for the right text, the image taken and the text put in before it. #742's own shape
    // (runs 50736702258 and 50747092073, `divImage` and `divImageLate`): 24, then 26 for the right text and the late one.
    // The two paragraphs with an image opening the second (`evenedImage` and `evenedLate`): 12 where the value counts 13,
    // then 14 for either landing.
    func readings(_ c: SearchCase, _ names: [String]) throws -> (before: NSRange, value: String, after: [String: (NSRange, String)]) {
      let f = SafariField(blocks: c.blocks, lists: c.lists)
      f.blockBreaks = c.blockBreaks
      let at = (c.from(f), c.to(f))
      f.selection = at
      let (right, wrong) = edits(f.tokens, at, c.text)
      var after: [String: (NSRange, String)] = [:]
      for name in names {
        let landing = name == "right" ? right : try XCTUnwrap(wrong.first { $0.0 == name }?.1, name)
        let g = SafariField(blocks: c.blocks, lists: c.lists)
        g.blockBreaks = c.blockBreaks
        g.tokens = landing.tokens
        g.selection = (landing.caret, landing.caret)
        after[name] = (g.reportedRange, g.value)
      }
      return (f.reportedRange, f.value, after)
    }
    let gate = try readings(SearchCase(name: "afterImage", blocks: blocks, lists: lists, from: { $0.place(" after image") }, to: { $0.place(" after image") },
                                       text: "XQ"), ["right", "image before taken", "a position early"])
    XCTAssertEqual(gate.before, NSRange(location: 338, length: 0))
    XCTAssertTrue(gate.value.contains("Logo  after image."), gate.value)
    for (name, (range, value)) in gate.after {
      XCTAssertEqual(range, NSRange(location: 340, length: 0), name)
      XCTAssertTrue(value.contains("Logo XQ after image."), "\(name): \(value)")
    }
    let divs = try readings(SearchCase(name: "divImage", blocks: ["Top line", "point one", "alpha\u{FFFC} words", "last line"], lists: [1: "\u{2022} "],
                                       blockBreaks: 1, from: { $0.place("alpha", end: true) }, to: { $0.place("alpha", end: true) }, text: "XQ"),
                            ["right", "a position late"])
    XCTAssertEqual(divs.before, NSRange(location: 24, length: 0))
    XCTAssertEqual(divs.value, "Top line\npoint one\nalpha words\nlast line")
    for (name, (range, value)) in divs.after {
      XCTAssertEqual(range, NSRange(location: 26, length: 0), name)
      XCTAssertEqual(value, "Top line\npoint one\nalphaXQ words\nlast line", name)
    }
    let evened = try readings(SearchCase(name: "evened", blocks: ["Top line", "\u{FFFC}mid\u{FFFC}tail end"], from: { $0.place("mid", end: true) },
                                         to: { $0.place("mid", end: true) }, text: "XQ"), ["right", "a position late"])
    XCTAssertEqual(evened.before, NSRange(location: 12, length: 0))
    XCTAssertEqual(evened.value, "Top line\n\nmidtail end", "the caret at 13 in the value")
    for (name, (range, value)) in evened.after {
      XCTAssertEqual(range, NSRange(location: 14, length: 0), name)
      XCTAssertEqual(value, "Top line\n\nmidXQtail end", name)
    }
  }

  func testAnImageTakenRightBeforeTheCaretIsNeverConfirmed() throws {
    // The coordinator's image round on #719 (the standing rule: never ok on an image deletion): the page takes the image
    // right before the caret with the typing. Confirmed by the marker path before this fix, as main confirms it.
    try assertImageBeforeRefused("image before taken")
  }

  func testTextPutInBeforeTheImageRightBeforeTheCaretIsNeverConfirmed() throws {
    // The same round: the page puts the text in before the image right before the caret, a position early.
    try assertImageBeforeRefused("a position early")
  }

  func testAnImageSelectedAloneIsNeverLeftToMainsRange() throws {
    // An image selected alone has no place in a value that shows nothing of it, so the markers place nothing; Safari's AX
    // range counts it as nothing too, so #716's range is a caret there, and where it is the value's place (a field whose
    // blocks show one break) main confirms the image kept as well as the right text, which read alike. Refused, never
    // left to main's range, the right text witnessed by the image kept.
    for text in ["XQ", "X\nQ"] {
      let image = SearchCase(name: "divs theImage", blocks: blocks, lists: lists, blockBreaks: 1, from: { $0.place("Logo ", end: true) },
                             to: { $0.place("Logo ", end: true) + 1 }, text: text)
      let probe = SafariField(blocks: image.blocks, lists: image.lists)
      let (_, wrong) = edits(probe.tokens, (image.from(probe), image.to(probe)), text)
      for kept in ["image 0 kept after", "image 0 kept before"] {
        let landing = try XCTUnwrap(wrong.first { $0.0 == kept }?.1)
        for shows in [true, false] {
          XCTAssertNil(landed(image, landing, markers: false, placeholderShows: shows).0, "\(text.debugDescription) \(kept): main confirms it")
          let (ours, record, _) = landed(image, landing, markers: true, placeholderShows: shows)
          XCTAssertEqual(ours?.errorName, "typeUnconfirmed", "\(text.debugDescription) \(kept): \(record)")
          XCTAssertEqual(record["markers"] as? String, "image", kept)
        }
      }
      try assertWitnessedRefusal(image, witness: "image 0 kept after", unplaced: "range")
    }
  }

  func testASelectionThatMovesBeforeTheMarkersAreReadIsNeverAdopted() {
    // A click lands between the snapshot's range read and the markers' selection read: the markers describe the click's
    // caret, not the snapshot's selection (the review of 44a4352c..ee8b71a1, item 1). They place nothing, and the text
    // the click's caret took is not confirmed.
    let f = field(caret: "no new", end: true)
    f.clickBeforeMarkerSelection = 3
    let (error, record) = type("XQ", into: f)
    XCTAssertEqual(error?.errorName, "typeUnconfirmed")
    XCTAssertEqual(record["markers"] as? String, "moved")
    XCTAssertEqual(record["confirmed"] as? Bool, false)
    // Unplaced, so the range as read confirms nothing either (the re-review of 44a4352c..d8964730, item 2).
    XCTAssertEqual(record["reason"] as? String, "selectionUnplaced", "\(record)")
    XCTAssertEqual(record["unplaced"] as? String, "range")
    // Under select_text's range: refused before any key, nothing typed.
    let selected = field(from: "italic", false, to: "italic", true)
    let before = selected.value, written = selected.reportedRange
    selected.clickBeforeMarkerSelection = 2
    let (selError, selRecord) = type("XQ", into: selected, baseline: .selection(written))
    XCTAssertEqual(selError?.errorName, "typeUnconfirmed")
    XCTAssertEqual(selRecord["reason"] as? String, "selectionChanged", "\(selRecord)")
    XCTAssertEqual(selected.value, before, "nothing typed")
    // The live read: a range read with the markers that is not the snapshot's is a move, whatever else the batch gave
    // (the re-review, item 1: a partial batch read as unread let the keys go).
    let partial = FakeMarkerText(.webkit, field: ["Quarterly plan", "We keep the core team"])
    partial.rangeServed = { _, _ in NSRange(location: 20, length: 0) }
    XCTAssertEqual(try markerSelectionOffsets(MarkerField(partial.ax), value: Array(partial.value.utf16), range: NSRange(location: 3, length: 0)), .moved)
    let unverified = FakeMarkerText(.webkit, field: ["Quarterly plan", "We keep the core team"])
    unverified.rangeServed = { _, _ in nil }
    XCTAssertEqual(try markerSelectionOffsets(MarkerField(unverified.ax), value: Array(unverified.value.utf16), range: NSRange(location: 3, length: 0)), .unread)
  }

  func testATypedReturnShowsAsTheFieldShowsItsOwnBlocks() throws {
    // A `<div>` editor's blocks show one break each, with a list, so its marker text is not its value: a Return there is
    // one break, as #716's read-back took it, and a `<br>` reads the same, value and caret, which main confirms too, so
    // nothing confirms (the coordinator's ruling on that class). The same editor with no list or image: its marker text
    // is its value, the markers place nothing, and main's read-back, unchanged, confirms the same Return.
    let lines = ["Quarterly plan", "We keep the core team", "alpha step", "Then we ship no new marketing."]
    let at = { (f: SafariField) in f.place("no new", end: true) }
    try assertWitnessedRefusal(SearchCase(name: "divs", blocks: lines, lists: [2: "\u{2022} "], blockBreaks: 1, from: at, to: at, text: "X\nQ"),
                               witness: "Returns as hard breaks")
    let plain = SafariField(blocks: lines)
    plain.blockBreaks = 1
    plain.selection = (at(plain), at(plain))
    let before = plain.value, place = plain.valueSelection
    let (error, record) = type("X\nQ", into: plain)
    XCTAssertEqual(plain.value, (before as NSString).replacingCharacters(in: place, with: "X\nQ"))
    XCTAssertNil(error, "\(error?.message ?? "") \(record)")
    XCTAssertEqual(record["markers"] as? String, "plain", "the markers place nothing: main's read-back")
    XCTAssertNil(record["placements"])
    // The width read from the field's runs before the selection's end: none doubled, one; one doubled, two.
    let single = Array("a\nb\nc".utf16), singleMarker = Array("a\n\u{2022} b\nc".utf16)
    let doubled = Array("a\n\nb\nc".utf16), doubledMarker = Array("a\nb\nc".utf16)
    // An image at a block's start is no break of its own (the third review of #719, item 1).
    let imaged = Array("a\n\nbc".utf16), imagedMarker = Array("a\n\u{FFFC}bc".utf16)
    for (value, marker, end, width) in [(single, singleMarker, 6, 1), (doubled, doubledMarker, 4, 2), (doubled, doubledMarker, 1, 1),
                                        (imaged, imagedMarker, 4, 2)] {
      guard let alignment = markerAlignment(source: value, marker: marker, engine: .other) else { XCTFail("unaligned"); continue }
      XCTAssertEqual(readbackMarkerReturnWidth(alignment, value: value, marker: marker, end: end), width, "end \(end)")
    }
  }

  // MARK: the read-back, whole

  func testTextTypedPastTheFirstBlockConfirms() {
    let rows: [(String, SafariField, String)] = [
      ("laterMid", field(caret: "no new", end: true), "XQ"),
      ("blockEnd", field(caret: "flat.", end: true), "XQ"),
      ("blockStart", field(caret: "Then"), "XQ"),
      ("listEnd", field(caret: "alpha step", end: true), "XQ"),
      ("listStart", field(caret: "beta step"), "XQ"),
      ("afterBr", field(caret: "line two"), "XQ"),
      ("docEnd", field(caret: "ends here.", end: true), "XQ"),
      ("selMid", field(from: "italic", false, to: "italic", true), "XQ"),
      ("selToEnd", field(from: "beta step", false, to: "beta step", true), "XQ"),
      ("selFromBreak", field(from: "flat.", true, to: "Then", true), "XQ"),
      ("selAcross", field(from: "budget", false, to: "Then we", true), "XQ"),
      ("returnTyped", field(caret: "no new", end: true), "X\nQ"),
      ("emojiTyped", field(caret: "\u{1F44D}\u{1F3FD}", end: true), "\u{1F44D}\u{1F3FD}"),
    ]
    for (name, f, text) in rows {
      let before = f.value, at = f.valueSelection
      let (error, record) = type(text, into: f)
      let typed = text.replacingOccurrences(of: "\n", with: "\n\n")
      XCTAssertEqual(f.value, (before as NSString).replacingCharacters(in: at, with: typed), "\(name): the text went in right")
      XCTAssertNil(error, "\(name): \(error?.message ?? "")")
      XCTAssertEqual(record["confirmed"] as? Bool, true, name)
      XCTAssertEqual(record["markers"] as? String, "placed", name)
      XCTAssertGreaterThanOrEqual(record["placements"] as? Int ?? 0, 1, name)
    }
  }

  func testAWrongResultPastTheFirstBlockStaysUnconfirmed() {
    let char = { (s: String) in s.utf16.map { SafariField.Token.char($0) } }
    let rows: [(String, SafariField, ([SafariField.Token], (Int, Int)) -> ([SafariField.Token], (Int, Int)))] = [
      ("drop", field(caret: "no new", end: true), { t, at in (Array(t.dropLast()), at) }),
      ("extra", field(from: "italic", false, to: "italic", true), { t, at in (t + char("Z"), at) }),
      ("elsewhere", field(caret: "Then"), { t, at in (t, (at.0 + 2, at.1 + 2)) }),
      ("a wrong character", field(caret: "flat.", end: true), { t, at in (t.map { $0 == .char(0x51) ? .char(0x52) : $0 }, at) }),
      ("otherSide of a break", field(caret: "flat.", end: true), { t, at in (t, (at.0 + 1, at.1 + 1)) }),
      ("a dropped Return", field(caret: "no new", end: true), { t, at in (t.filter { $0 != .block }, at) }),
    ]
    for (name, f, mangle) in rows {
      f.mangle = mangle
      let text = name == "a dropped Return" ? "X\nQ" : "XQ"
      let (error, record) = type(text, into: f)
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", name)
      XCTAssertEqual(record["confirmed"] as? Bool, false, name)
      XCTAssertEqual(record["markers"] as? String, "placed", name)
      XCTAssertEqual(record["reason"] as? String, "valueMismatch", "\(name): a mismatch, its excerpt at the place the markers gave")
    }
  }

  func testTheFirstBlockAndPlainFieldsKeepTheirReadBack() {
    // The first block, no gap before the caret: no marker call, confirmed as before.
    let first = field(caret: "Quarterly", end: true)
    let (error, record) = type("XQ", into: first)
    XCTAssertNil(error, error?.message ?? "")
    XCTAssertNil(record["markers"])
    XCTAssertFalse(first.calls.contains { $0.hasPrefix("marker") })
    // The stated residual: a Return typed there is a new block, two breaks in the value, and no marker is asked to say
    // so, so it reads as a mismatch, as on main.
    let firstReturn = field(caret: "Quarterly", end: true)
    let (returnError, returnRecord) = type("X\nQ", into: firstReturn)
    XCTAssertEqual(returnError?.errorName, "typeUnconfirmed")
    XCTAssertEqual(returnRecord["reason"] as? String, "valueMismatch")
    XCTAssertNil(returnRecord["markers"])
    XCTAssertFalse(firstReturn.calls.contains { $0.hasPrefix("marker") })
    // A text area, its marker text its value: asked, found plain, read as before.
    let area = SafariField(blocks: ["first line\u{2028}second line\u{2028}third"])
    area.selection = (area.place("second line", end: true), area.place("second line", end: true))
    let (areaError, areaRecord) = type("XQ", into: area)
    XCTAssertNil(areaError, areaError?.message ?? "")
    XCTAssertEqual(areaRecord["markers"] as? String, "plain")
    XCTAssertNil(areaRecord["placements"])
    // A field whose markers place nothing keeps main's answer: `selectionUnplaced` for the text typed a little later.
    let unread = field(caret: "no new", end: true)
    unread.markersUnread = true
    let (unreadError, unreadRecord) = type("XQ", into: unread)
    XCTAssertEqual(unreadError?.errorName, "typeUnconfirmed")
    XCTAssertEqual(unreadRecord["markers"] as? String, "unread")
    XCTAssertEqual(unreadRecord["reason"] as? String, "selectionUnplaced")
    XCTAssertEqual(unreadRecord["unplaced"] as? String, "later")
  }

  // MARK: the conditions

  func testNoConcealedRequestTakesTheMarkerPath() {
    // Condition 5 (the coordinator's, on ruling 1708): a secret typed into an open field, past the first block where a
    // plain request asks the markers, makes no marker call and keeps today's answer, a mismatch that says nothing of the
    // place or the lengths.
    for (name, f) in [("laterMid", field(caret: "no new", end: true)), ("selMid", field(from: "italic", false, to: "italic", true)),
                      ("docEnd", field(caret: "ends here.", end: true))] {
      let (error, record) = type("s3cr3t", into: f, concealed: true)
      XCTAssertFalse(f.calls.contains { $0.hasPrefix("marker") }, "\(name): \(f.calls)")
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", name)
      XCTAssertEqual(record["reason"] as? String, "concealedMismatch", name)
      XCTAssertNil(record["markers"], name)
      XCTAssertNil(record["placements"], name)
      XCTAssertNil(record["expectedLength"], name)
    }
    // The same field and place, the text not concealed: the markers are asked.
    let plain = field(caret: "no new", end: true)
    type("s3cr3t", into: plain)
    XCTAssertTrue(plain.calls.contains { $0.hasPrefix("marker") })
  }

  func testAPasswordFieldNeverReachesTheMarkerPath() {
    // Condition 2: a field that reads as a password field at the snapshot takes #414's length path, which asks no marker
    // and no range-space text.
    let f = field(caret: "no new", end: true)
    f.secureAfterRoleReads = 0
    let (_, record) = type("XQ", into: f)
    XCTAssertEqual(record["secure"] as? Bool, true, "\(record)")
    XCTAssertFalse(f.calls.contains { $0.hasPrefix("marker") }, "\(f.calls)")
    XCTAssertFalse(f.calls.contains("ranged"), "\(f.calls)")
    XCTAssertNil(record["markers"])
  }

  func testAFieldThatTurnsSecureMidPlacementIsAskedNothingMoreAndTypedNothing() throws {
    // Condition 4: the field turns into a password field before any of the placement's marker calls in turn; the
    // read-back's classification before that call finds it, no marker call follows, and nothing is typed.
    let plain = field(caret: "no new", end: true)
    type("XQ", into: plain)
    let markerCalls = plain.calls.filter { $0.hasPrefix("marker") }.count
    XCTAssertEqual(markerCalls, 7)
    // The role reads up to the first marker call's own classification: the snapshot's, #716's placement's, then it.
    let first = try XCTUnwrap(plain.calls.firstIndex { $0.hasPrefix("marker") })
    let rolesBefore = plain.calls[0..<first].filter { $0 == "role" }.count
    for flip in 0..<markerCalls {
      let f = field(caret: "no new", end: true)
      let before = f.value
      // Each marker call is preceded by one role read of the placement's own: the `rolesBefore + flip`th finds it secure.
      f.secureAfterRoleReads = rolesBefore + flip - 1
      let (error, record) = type("XQ", into: f)
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", "flip \(flip)")
      XCTAssertEqual(record["reason"] as? String, "becameSecure", "flip \(flip)")
      XCTAssertEqual(f.calls.filter { $0.hasPrefix("marker") }.count, flip, "flip \(flip): no marker call after it")
      XCTAssertEqual(f.calls.last, "subrole", "flip \(flip): its classification the last read")
      XCTAssertEqual(f.value, before, "flip \(flip): nothing typed")
    }
  }

  func testEveryMarkerCallIsClassifiedJustBeforeIt() {
    let f = field(caret: "no new", end: true)
    type("XQ", into: f)
    for (i, call) in f.calls.enumerated() where call.hasPrefix("marker") {
      XCTAssertEqual(Array(f.calls[(i - 2)..<i]), ["role", "subrole"], "\(call) at \(i): \(f.calls)")
    }
  }

  // MARK: the collision search (#719's high review: a wrong result that reads as the right one)

  // MARK: the collision search (#719's high review and its re-check)

  /// One typed text at one place, run through the whole read-back over every plausible result the page could make there
  /// (`edits`), with the markers (#719) and without (main's #716), under both readings of a placeholder `<br>` (a break
  /// in the value, or nothing).
  private struct SearchCase { var name: String; var blocks: [String]; var lists: [Int: String] = [:]; var blockBreaks = 2
    var from: (SafariField) -> Int; var to: (SafariField) -> Int; var text: String }
  /// What the page holds once the last key has gone in, its caret, and where the text it put in starts (a witness's caret
  /// may sit there, as a right landing's may sit at its own start).
  private struct Landing: Equatable { var tokens: [SafariField.Token]; var caret: Int; var start: Int }
  /// Whether a read-back confirmed a landing (`markers` #719's, else main's); whether its markers placed the selection
  /// (where they place nothing, #719's read-back is main's, unchanged); and whether it compared by the placement
  /// (`placements` recorded), not by main's comparison.
  private typealias SearchRun = (_ c: SearchCase, _ landing: Landing, _ markers: Bool, _ placeholderShows: Bool) -> (ok: Bool, placed: Bool, marked: Bool)

  private func searchField(_ c: SearchCase, landing: Landing, placeholderShows: Bool) -> SafariField {
    let f = SafariField(blocks: c.blocks, lists: c.lists)
    f.blockBreaks = c.blockBreaks
    f.placeholderShows = placeholderShows
    f.selection = (c.from(f), c.to(f))
    f.landing = (landing.tokens, landing.caret)
    f.deliveries = c.text.utf16.count
    f.timeScale = 25  // the page holds still after the last key: a few reads tell what a hundred would
    return f
  }
  private func searchRun(_ c: SearchCase, _ landing: Landing, _ markers: Bool, _ placeholderShows: Bool) -> (ok: Bool, placed: Bool, marked: Bool) {
    let f = searchField(c, landing: landing, placeholderShows: placeholderShows)
    f.markersEnabled = markers
    let (error, record) = type(c.text, into: f)
    return (error == nil, record["markers"] as? String == "placed", record["placements"] != nil)
  }
  /// What the read-back can see of a landing once the keys have gone in: the value and the range (its role, subrole and
  /// focus read alike for every landing).
  private func observed(_ c: SearchCase, _ landing: Landing, placeholderShows: Bool) -> String {
    let f = searchField(c, landing: landing, placeholderShows: placeholderShows)
    f.tokens = landing.tokens
    f.selection = (landing.caret, landing.caret)
    return "\(f.value.debugDescription) \(f.reportedRange)"
  }

  /// The right result of typing `text` over `selection`, and the plausible wrong ones at its edges: each image or break in
  /// the selection kept (before the text or after it), the image or break right before or after it taken, each Return a
  /// hard break (padded with a placeholder `<br>` where the text ends a block, as a browser pads a trailing one), doubled
  /// or dropped, and the text one position early or late (a list item's marker is no position of the page's: text goes
  /// in on the same side of it either way). Each with its caret right after the text as the page put it.
  private func edits(_ tokens: [SafariField.Token], _ selection: (Int, Int), _ text: String)
    -> (right: Landing, wrong: [(String, Landing)]) {
    let typed = text.utf16.map { $0 == 0x0A ? SafariField.Token.block : .char($0) }
    let (s, e) = selection
    let right = Array(tokens[0..<s]) + typed + Array(tokens[e...])
    let c = s + typed.count
    var wrong: [(String, [SafariField.Token], Int, Int)] = []  // a name, the tokens, the caret, where the text starts
    func with(_ t: [SafariField.Token]) -> [SafariField.Token] { Array(tokens[0..<s]) + t + Array(tokens[e...]) }
    let edge = { (t: SafariField.Token) in t == .image || t == .block || t == .hardBreak }
    for (i, token) in tokens[s..<e].enumerated() where edge(token) {
      var after = right; after.insert(token, at: c); wrong.append(("\(token) \(i) kept after", after, c, s))
      var before = right; before.insert(token, at: s); wrong.append(("\(token) \(i) kept before", before, c + 1, s + 1))
    }
    if c < right.count, edge(right[c]) { var t = right; t.remove(at: c); wrong.append(("\(right[c]) after taken", t, c, s)) }
    if s > 0, edge(right[s - 1]) { var t = right; t.remove(at: s - 1); wrong.append(("\(right[s - 1]) before taken", t, c - 1, s - 1)) }
    if typed.contains(.block) {
      let hard = typed.map { $0 == .block ? SafariField.Token.hardBreak : $0 }
      wrong.append(("Returns as hard breaks", with(hard), c, s))
      if typed.last == .block, e == tokens.count || tokens[e] == .block {
        wrong.append(("Returns as hard breaks, padded", with(hard + [.placeholder]), c, s))
      }
      let doubled = typed.flatMap { $0 == .block ? [SafariField.Token.block, .block] : [$0] }
      wrong.append(("Returns doubled", with(doubled), s + doubled.count, s))
      let dropped = typed.filter { $0 != .block }
      wrong.append(("Returns dropped", with(dropped), s + dropped.count, s))
    }
    if s == e {
      // One position on or back from the caret, past any list marker crossed on the way.
      func isList(_ t: SafariField.Token) -> Bool { if case .list = t { return true }; return false }
      func moved(_ d: Int) -> Int? {
        var p = s
        repeat {
          guard d < 0 ? p > 0 : p < tokens.count else { return nil }
          p += d
        } while isList(tokens[d < 0 ? p : p - 1])
        return p
      }
      for (name, d) in [("late", 1), ("early", -1)] {
        guard let p = moved(d) else { continue }
        wrong.append(("a position \(name)", Array(tokens[0..<p]) + typed + Array(tokens[p...]), p + typed.count, p))
      }
    }
    return (Landing(tokens: right, caret: c, start: s), wrong.filter { $0.1 != right }.map { ($0.0, Landing(tokens: $0.1, caret: $0.2, start: $0.3)) })
  }

  /// What a search found. A right landing main confirms and #719 does not is a lost confirmation, explained only by its
  /// witness: a wrong landing from the same starting state (its caret right after its text, at the text's start, or one
  /// token back, as a right one's may be) that reads as it does, value and range alike, and that main confirms as well.
  /// A witness under either reading of a placeholder `<br>` counts, as nothing read before the typing tells which reading
  /// the browser has. With none, it is a lost keep. A wrong landing #719 confirms by its placement is a wrong ok; one it
  /// leaves to main's comparison although its markers placed the selection is a delegated one; one where they placed
  /// nothing is main's read-back, unchanged (`mainsWrongOk`).
  private struct SearchFindings {
    var runs = 0, rights = 0, wrongs = 0, rightConfirmed = 0, rightMainOk = 0, rightOursOnly = 0
    var wrongOk: [String] = [], delegatedWrongOk: [String] = [], mainsWrongOk: [String] = []
    var ambiguousKeeps: [(keep: String, witness: String)] = []
    var lostKeeps: [String] = []
    /// A right landing #719 refuses where an image lies right before the selection with no wrong landing that reads as it
    /// does, main's answer aside: a refusal by shape alone (the coordinator's image round).
    var imageBeforeUnwitnessed: [String] = []
    /// Landings by kind (a right one by where its caret is, a wrong one by its edit), each under one reading of a
    /// placeholder `<br>`: how many, how many main confirms, how many #719 does, and how many one confirms and the other
    /// refuses.
    var table: [String: [String: Int]] = [:]
    mutating func count(_ row: String, main: Bool, ours: Bool) {
      for (column, holds) in [("landings", true), ("main", main), ("#719", ours), ("main only", main && !ours), ("#719 only", ours && !main)] where holds {
        table[row, default: [:]][column, default: 0] += 1
      }
    }
  }

  private func collisionSearch(_ cases: [SearchCase], run: SearchRun) -> SearchFindings {
    var found = SearchFindings()
    for c in cases {
      let probe = SafariField(blocks: c.blocks, lists: c.lists)
      let start = c.from(probe)
      let (right, wrong) = edits(probe.tokens, (start, c.to(probe)), c.text)
      // The caret right after the text, at the text's own start, or one token back: the right text's, and a witness's
      // alike (a witness's own start: text the page put in before an image it took starts a token earlier).
      func moved(_ l: Landing) -> [(String, Landing)] {
        [("right", l.caret), ("caret at the start", l.start), ("caret a token back", max(0, l.caret - 1))]
          .map { ($0.0, Landing(tokens: l.tokens, caret: $0.1, start: l.start)) }
      }
      let variants = moved(right).enumerated().filter { i, v in i == 0 || v.1.caret != right.caret }.map(\.element)
      // The field: #214's document (the gate's), a small one of WebKit's paragraphs, or one whose paragraphs show one break.
      let field = c.blockBreaks == 1 ? "one-break fields" : c.blocks == blocks ? "#214's document" : "small two-break fields"
      var mains: [String: Bool] = [:]
      func mainConfirms(_ l: Landing, _ shows: Bool) -> Bool {
        let key = "\(l.tokens) \(l.caret) \(shows)"
        if let known = mains[key] { return known }
        found.runs += 1
        let ok = run(c, l, false, shows).ok
        mains[key] = ok
        return ok
      }
      for shows in [true, false] {
        for (name, landing) in variants {
          found.runs += 1
          let ours = run(c, landing, true, shows).ok
          let main = mainConfirms(landing, shows)
          if name == "right" { found.rights += 1; if ours { found.rightConfirmed += 1 }; if main { found.rightMainOk += 1 }; if ours && !main { found.rightOursOnly += 1 } }
          found.count("\(field): " + (name == "right" ? "right, caret right after the text" : "right, caret elsewhere"), main: main, ours: ours)
          let label = "\(c.name) \(name) placeholder \(shows)"
          let seen = observed(c, landing, placeholderShows: shows)
          if !ours, start > 0, probe.tokens[start - 1] == .image,
             !wrong.contains(where: { w in moved(w.1).contains { m in [true, false].contains { observed(c, m.1, placeholderShows: $0) == seen } } }) {
            found.imageBeforeUnwitnessed.append(label)
          }
          guard main, !ours else { continue }
          var witness: String?
          search: for (wrongName, w) in wrong {
            for (caretName, candidate) in moved(w) {
              for wShows in [true, false] where observed(c, candidate, placeholderShows: wShows) == seen && mainConfirms(candidate, wShows) {
                witness = "\(wrongName), \(caretName == "right" ? "its caret right after it" : caretName), placeholder \(wShows)"
                break search
              }
            }
          }
          if let witness { found.ambiguousKeeps.append((label, witness)) } else { found.lostKeeps.append(label) }
        }
        for (name, landing) in wrong {
          found.runs += 1
          found.wrongs += 1
          let ours = run(c, landing, true, shows)
          let kind = name.hasPrefix("image") ? "wrong: an image kept or taken" : name.hasPrefix("Returns as hard breaks, padded") ? "wrong: a padded hard break"
            : name.hasPrefix("Returns as hard breaks") ? "wrong: a hard break" : name.hasPrefix("a position") ? "wrong: one position early or late"
            : name.hasPrefix("Returns") ? "wrong: a Return doubled or dropped" : "wrong: a break kept or taken"
          found.count("\(field): wrong", main: mainConfirms(landing, shows), ours: ours.ok)
          found.count(kind, main: mainConfirms(landing, shows), ours: ours.ok)
          guard ours.ok else { continue }
          let label = "\(c.name) \(name) placeholder \(shows)"
          if !ours.placed { found.mainsWrongOk.append(label) }
          else if !ours.marked { found.delegatedWrongOk.append(label) }
          else { found.wrongOk.append(label) }
        }
      }
    }
    return found
  }

  /// Every place of the search, in #214's document, at its edges (empty blocks, images and hard breaks), around an image
  /// in a small field's second block (`evened`: the re-check had it evening out the doubled break before it, which
  /// Safari's AX range, counting it as nothing, does not), and at a selected break before an empty block; each in
  /// WebKit's paragraphs and in a field whose blocks show one break each, with "XQ", "X\nQ", "XQ\n" and "\n".
  private func searchCases() -> [SearchCase] {
    let places: [(String, (SafariField) -> Int, (SafariField) -> Int)] = [
      ("laterMid", { $0.place("no new", end: true) }, { $0.place("no new", end: true) }),
      ("blockEnd", { $0.place("flat.", end: true) }, { $0.place("flat.", end: true) }),
      ("blockStart", { $0.place("Then") }, { $0.place("Then") }),
      ("listEnd", { $0.place("alpha step", end: true) }, { $0.place("alpha step", end: true) }),
      ("listStart", { $0.place("beta step") }, { $0.place("beta step") }),
      ("beforeImage", { $0.place("Logo ", end: true) }, { $0.place("Logo ", end: true) }),
      ("afterImage", { $0.place(" after image") }, { $0.place(" after image") }),
      ("afterBr", { $0.place("line two") }, { $0.place("line two") }),
      ("docEnd", { $0.place("ends here.", end: true) }, { $0.place("ends here.", end: true) }),
      ("selMid", { $0.place("italic") }, { $0.place("italic", end: true) }),
      ("selToEnd", { $0.place("beta step") }, { $0.place("beta step", end: true) }),
      ("selFromBreak", { $0.place("flat.", end: true) }, { $0.place("Then", end: true) }),
      ("selAcross", { $0.place("budget") }, { $0.place("Then we", end: true) }),
      ("returnSel", { $0.place("flat.") }, { $0.place("flat.", end: true) }),
      ("theImage", { $0.place("Logo ", end: true) }, { $0.place("Logo ", end: true) + 1 }),
      ("overTheImage", { $0.place("Logo") }, { $0.place(" after") }),
      ("aBreak", { $0.place("flat.", end: true) }, { $0.place("flat.", end: true) + 1 }),
    ]
    var cases: [SearchCase] = []
    for (name, from, to) in places {
      for text in ["XQ", "X\nQ", "XQ\n", "\n"] { cases.append(SearchCase(name: "\(name) \(text.debugDescription)", blocks: blocks, lists: lists, from: from, to: to, text: text)) }
    }
    // Empty blocks, an image at a block's edge, and a field whose blocks show one break each.
    let edges = ["Quarterly plan", "", "", "Logo \u{FFFC}", "\u{FFFC}bc", "line one\u{2028}", "end"]
    let edgePlaces: [(String, (SafariField) -> Int, (SafariField) -> Int)] = [
      ("firstEmpty", { $0.place("Quarterly plan", end: true) + 1 }, { $0.place("Quarterly plan", end: true) + 1 }),
      ("secondEmpty", { $0.place("Quarterly plan", end: true) + 2 }, { $0.place("Quarterly plan", end: true) + 2 }),
      ("imageEnd", { $0.place("Logo ", end: true) + 1 }, { $0.place("Logo ", end: true) + 1 }),
      ("imageStart", { $0.place("bc") - 1 }, { $0.place("bc") - 1 }),
      ("afterImageStart", { $0.place("bc") }, { $0.place("bc") }),
      ("hardBreakEnd", { $0.place("line one", end: true) + 1 }, { $0.place("line one", end: true) + 1 }),
      ("beforeHardBreak", { $0.place("line one", end: true) }, { $0.place("line one", end: true) }),
    ]
    for (name, from, to) in edgePlaces {
      for text in ["XQ", "X\nQ", "XQ\n", "\n"] { cases.append(SearchCase(name: "edges \(name) \(text.debugDescription)", blocks: edges, from: from, to: to, text: text)) }
    }
    for (name, from, to) in places {
      for text in ["XQ", "X\nQ", "XQ\n", "\n"] {
        cases.append(SearchCase(name: "divs \(name) \(text.debugDescription)", blocks: blocks, lists: lists, blockBreaks: 1, from: from, to: to, text: text))
      }
    }
    // An image in a small field's second block (the re-check of #719's high review, which had it evening out the doubled
    // break; it does not, live), and a selected break with an empty block after it.
    let evened = ["a", "b\u{FFFC}cd"], separated = ["Quarterly plan", "", "We keep it"]
    let small: [(String, [String], (SafariField) -> Int, (SafariField) -> Int)] = [
      ("evened docEnd", evened, { $0.place("cd", end: true) }, { $0.place("cd", end: true) }),
      ("evened beforeImage", evened, { $0.place("b", end: true) }, { $0.place("b", end: true) }),
      ("evened afterImage", evened, { $0.place("cd") }, { $0.place("cd") }),
      ("evened mid", evened, { $0.place("c", end: true) }, { $0.place("c", end: true) }),
      ("evened selEnd", evened, { $0.place("cd") }, { $0.place("cd", end: true) }),
      ("evened aBreak", evened, { $0.place("a", end: true) }, { $0.place("a", end: true) + 1 }),
      ("separated aBreak", separated, { $0.place("Quarterly plan", end: true) }, { $0.place("Quarterly plan", end: true) + 1 }),
      ("separated empty", separated, { $0.place("Quarterly plan", end: true) + 1 }, { $0.place("Quarterly plan", end: true) + 1 }),
    ]
    for breaks in [2, 1] {
      for (name, doc, from, to) in small {
        for text in ["XQ", "X\nQ", "XQ\n", "\n"] {
          cases.append(SearchCase(name: "\(breaks == 1 ? "divs " : "")\(name) \(text.debugDescription)", blocks: doc, blockBreaks: breaks,
                                  from: from, to: to, text: text))
        }
      }
    }
    return cases
  }

  func testTheCollisionSearchFindsNoWrongResultConfirmedAndNoUnwitnessedKeepLost() {
    let found = collisionSearch(searchCases(), run: searchRun)
    XCTAssertEqual(found.wrongOk, [], "a wrong result #719 confirms")
    XCTAssertEqual(found.delegatedWrongOk, [], "a wrong result #719 leaves to main's comparison, which confirms it (#742)")
    XCTAssertEqual(found.lostKeeps, [], "a result main confirms that #719 refuses with no witness")
    XCTAssertEqual(found.imageBeforeUnwitnessed, [], "a right result #719 refuses at an image right before it, no wrong one reading alike")
    XCTAssertGreaterThan(found.rightOursOnly, 0, "#719 confirms right results main could not")
    // The witnessed lost confirmations by their witness's kind, with how many have the caret right after the text (the
    // rest the page left elsewhere) and the cells (a place and a text) they lie in.
    var kinds: [String: (count: Int, caretRight: Int, cells: Set<String>)] = [:]
    for (keep, witness) in found.ambiguousKeeps {
      let kind = witness.contains("padded") ? "placeholder" : witness.contains("image") ? "image" : witness.contains("hard breaks") ? "hard break" : witness
      let cell = keep.components(separatedBy: " right placeholder").first!.components(separatedBy: " caret ").first!
      kinds[kind, default: (0, 0, [])].count += 1
      if keep.contains(" right placeholder") { kinds[kind]!.caretRight += 1 }
      kinds[kind]!.cells.insert(cell)
    }
    print("collision search: \(searchCases().count) cases, \(found.runs) read-backs, \(found.wrongs) wrong results; none confirmed where the "
          + "markers placed the selection; main's read-back, where they placed nothing, confirms \(found.mainsWrongOk.count) \(found.mainsWrongOk); "
          + "\(found.rightConfirmed) of \(found.rights) right results confirmed (main \(found.rightMainOk)); "
          + "\(found.ambiguousKeeps.count) witnessed lost confirmations")
    for (row, columns) in found.table.sorted(by: { $0.key < $1.key }) {
      print("  | \(row) | " + ["landings", "main", "#719", "main only", "#719 only"].map { "\(columns[$0] ?? 0)" }.joined(separator: " | ") + " |")
    }
    for (kind, value) in kinds.sorted(by: { $0.key < $1.key }) {
      print("  \(kind): \(value.count), \(value.caretRight) with the caret right after the text, in \(value.cells.count) cells \(value.cells.sorted())")
    }
  }

  func testALostConfirmationWithNoWitnessFailsTheSearch() {
    // A read-back that confirms nothing, against a main that confirms everything: every right landing is a lost
    // confirmation. Text typed mid-line has no wrong result that reads as it does, so each is a lost keep; text typed
    // right before an image reads as the image taken, which main confirms too, so each is witnessed.
    let refuses: SearchRun = { _, _, markers, _ in (!markers, true, true) }
    let mid = SearchCase(name: "laterMid", blocks: blocks, lists: lists, from: { $0.place("no new", end: true) }, to: { $0.place("no new", end: true) }, text: "XQ")
    let lost = collisionSearch([mid], run: refuses)
    XCTAssertEqual(lost.lostKeeps.count, 6, "\(lost.lostKeeps)")
    XCTAssertTrue(lost.ambiguousKeeps.isEmpty, "\(lost.ambiguousKeeps)")
    let image = SearchCase(name: "beforeImage", blocks: blocks, lists: lists, from: { $0.place("Logo ", end: true) }, to: { $0.place("Logo ", end: true) }, text: "XQ")
    let witnessed = collisionSearch([image], run: refuses)
    XCTAssertEqual(witnessed.lostKeeps, [])
    XCTAssertEqual(witnessed.ambiguousKeeps.count, 6)
    XCTAssertTrue(witnessed.ambiguousKeeps.allSatisfy { $0.witness.hasPrefix("image after taken,") }, "\(witnessed.ambiguousKeeps)")
  }

  // MARK: the production bridge (#719's high review, item 4)

  func testTheBridgeClassifiesEveryMarkerCallThroughTheReadBack() throws {
    // `readbackMarkerRead`, the live closure's own bridge, over #715's fake marker calls (a field of its own, the read-back
    // reading the Safari fake): every marker call it lets through comes right after the read-back's role and subrole
    // reads, and a field that reads as a password field at any of them is asked nothing more and typed nothing.
    func bridged(_ f: SafariField) -> FakeMarkerText {
      let fake = FakeMarkerText(.webkit, field: ["Quarterly plan", "We keep the core team", "Then we ship"])
      let k = (fake.markerText as NSString).range(of: "core")
      _ = fake.write([fake.marker(Place(fake, k.location)), fake.marker(Place(fake, k.location + k.length))] as CFArray)
      fake.rangeServed = { _, _ in f.reportedRange }
      var ax = fake.ax
      let parameterized = ax.parameterized, batch = ax.batch
      ax.parameterized = { name, parameter in f.calls.append("marker \(name)"); return parameterized(name, parameter) }
      ax.batch = { names in f.calls.append("marker batch"); return batch(names) }
      f.markerRead = { _, value, range, open in try readbackMarkerRead(value: value, range: range, open: open, field: ax) }
      return fake
    }
    let plain = field(caret: "no new", end: true)
    _ = bridged(plain)
    type("XQ", into: plain)
    let markerCalls = plain.calls.indices.filter { plain.calls[$0].hasPrefix("marker") }
    XCTAssertGreaterThan(markerCalls.count, 4, "\(plain.calls)")
    for i in markerCalls where !plain.calls[i - 1].hasPrefix("marker") {
      XCTAssertEqual(Array(plain.calls[(i - 2)..<i]), ["role", "subrole"], "\(plain.calls[i]) at \(i)")
    }
    let first = try XCTUnwrap(markerCalls.first)
    let rolesBefore = plain.calls[0..<first].filter { $0 == "role" }.count
    let classified = plain.calls.filter { $0 == "role" }.count - rolesBefore + 1
    for flip in 0..<min(classified, 8) {
      let f = field(caret: "no new", end: true)
      _ = bridged(f)
      let before = f.value
      f.secureAfterRoleReads = rolesBefore + flip - 1
      let (error, record) = type("XQ", into: f)
      XCTAssertEqual(error?.errorName, "typeUnconfirmed", "flip \(flip)")
      XCTAssertEqual(record["reason"] as? String, "becameSecure", "flip \(flip): \(record)")
      XCTAssertEqual(f.calls.last, "subrole", "flip \(flip): its classification the last read, no marker call after it")
      XCTAssertEqual(f.value, before, "flip \(flip): nothing typed")
    }
  }

  // MARK: the marker reads, on #715's fake text markers

  func testTheMarkerReadsAreTheFieldsOwnAndEachClassifiedFirst() throws {
    let fake = FakeMarkerText(.webkit, field: ["Quarterly plan", "We keep the core team", "Then we ship"], before: "hunter2 secret")
    let field = MarkerField(fake.ax)
    let value = Array(fake.value.utf16)
    let held = NSRange(location: 25, length: 4)
    fake.rangeServed = { _, _ in held }
    // The DOM selection "core" written as the page would hold it.
    let k = (fake.markerText as NSString).range(of: "core")
    let start = Place(fake, k.location), end = Place(fake, k.location + k.length)
    _ = fake.write([fake.marker(start), fake.marker(end)] as CFArray)
    guard case let .offsets(marker, a, b) = try markerSelectionOffsets(field, value: value, range: held) else { return XCTFail("not read") }
    XCTAssertEqual(marker, Array(fake.markerText.utf16))
    XCTAssertEqual([a, b], [k.location, k.location + k.length])
    XCTAssertEqual(readbackMarkerPlacement(value: value, marker: marker, start: a, end: b),
                   [(fake.value as NSString).range(of: "core")], "the value's own \"core\"")
    XCTAssertEqual(fake.askedUnclassified, 1, "every marker call right after a classification of its own, but the write the test made")
    XCTAssertEqual(fake.reachedBefore.filter { !["AXTextMarkerRangeForUnorderedTextMarkers", "AXUIElementForTextMarker"].contains($0) }, [],
                   "no text or line read of the password field before the editor")
    // A plain field's marker text is its value: nothing else is read.
    let area = FakeMarkerText(.webkit, field: ["one line"])
    let plainField = MarkerField(area.ax)
    XCTAssertEqual(try markerSelectionOffsets(plainField, value: Array(area.value.utf16), range: held), .plain)
    XCTAssertEqual(area.asked, ["AXTextMarkerRangeForUIElement", "AXStringForTextMarkerRange"])
  }

  func testAFlipToSecureStopsTheMarkerReadsAtOnce() throws {
    // Condition 4 on the marker reads themselves: the field reads as a password field after each classification in turn.
    let probe = FakeMarkerText(.webkit, field: ["Quarterly plan", "We keep the core team"])
    let at = Place(probe, 20)
    _ = probe.write([probe.marker(at), probe.marker(at)] as CFArray)
    let held = NSRange(location: 20, length: 0)
    probe.rangeServed = { _, _ in held }
    XCTAssertNotEqual(try markerSelectionOffsets(MarkerField(probe.ax), value: Array(probe.value.utf16), range: held), .unread)
    let classifications = probe.classified
    XCTAssertGreaterThan(classifications, 3)
    for n in 0..<classifications {
      let fake = FakeMarkerText(.webkit, field: ["Quarterly plan", "We keep the core team"])
      _ = fake.write([fake.marker(at), fake.marker(at)] as CFArray)
      fake.rangeServed = { _, _ in held }
      fake.closeAfter = n
      XCTAssertThrowsError(try markerSelectionOffsets(MarkerField(fake.ax), value: Array(fake.value.utf16), range: held), "flip after \(n)") {
        XCTAssertTrue($0 is MarkerFieldClosed)
      }
      XCTAssertEqual(fake.askedClosed, 0, "flip after \(n): no marker call once it reads closed")
    }
  }

  /// `FakeMarkerText`'s place at offset `k` of its field's marker text (WebKit's: one break between blocks).
  private func Place(_ fake: FakeMarkerText, _ k: Int) -> FakeMarkerText.Place {
    var start = 0
    for block in 1...fake.lastField {
      let count = fake.blocks[block].count
      if k <= start + count { return FakeMarkerText.Place(block: block, offset: k - start) }
      start += count + 1
    }
    return FakeMarkerText.Place(block: fake.lastField, offset: fake.blocks[fake.lastField].count)
  }
}
