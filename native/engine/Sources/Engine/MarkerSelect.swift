import ApplicationServices
import Foundation

// #715: select_text in Chromium's and WebKit's rich text writes its selection as a text-marker range
// (AXSelectedTextMarkerRange) built from the field's own markers, and reads it back by them. #214 placed a rich text's
// match in the field's character ranges, which have no place for a block's end in Chromium (an end at a paragraph's end
// takes the break, so #214 refuses it) and land elsewhere in WebKit (its setter counts one break per block where its
// value shows two, so #214 mostly answers selectUnconfirmed). Text markers are the page's own positions. The spike
// (hosted runs 50504631007, 50508425335, 50514445235) measured the rules kept here; the coordinator's rulings of
// 2026-12-19 (the native engine spec's Decision Log, the #715 entry) set them:
// - Scope (`markerRoutePlan`): a field of a Chromium app or a WebKit page that answers a selected marker range and whose
//   marker text is not its value: contenteditable and ProseMirror roots. Inputs, text areas and AppKit text, whose marker
//   text is their value, stay on #214's range path, as does any request the route cannot plan or build. Gecko is out.
// - The plan, before the focus, from reads alone (`markerPlan`): the match aligned with the field's marker text
//   (`markerAlignment`; for a Markdown match its source, the attributed string), its edges there, and which lie beside a
//   break. In Chromium an end right before an inline object (an image) stays refused: no marker holds it.
// - The build, after the focus (`buildMarkers`): each edge from the field's own markers, located by a bounded walk from
//   the index's nearest marker (`MarkerLocator`); an end at a break at the paragraph's or the line's end when its
//   marker-text length is exactly there, never one step on, which in Chromium is the next block's start; the built
//   range's text read before the write and held to the match's.
// - The read-back (`judgeMarkerRead`): the selected marker range's text the built range's, and its ends the markers
//   written (WebKit gives them back), else the same places by zero length, with an edge beside a break on its line by
//   position (Chromium gives other markers for the same places, and a block's end and the next block's start are zero
//   apart). Anything else answers selectUnconfirmed: never ok over a selection not shown to be the request.
// - Privacy (ruling 1ea561bc:824 as the #715 entry narrows it): the field is classified (#405's `classifyingAttributes`
//   and `valueClassification`) just before every marker call, and a field that classifies closed ends the route at once,
//   with no further marker call (`MarkerField`, sticky); a closed field never reaches it, since the search refuses one
//   first. Markers are compared with CFEqual and passed only to the walk, index, text, length, paragraph and line
//   attributes; no marker's bytes or length are read (no such symbol is resolved), and none is emitted, logged or kept
//   past the call: the record carries marker-text offsets, kinds and counts. Every marker a read passes or spans is
//   first held between the field's own ends in document order (`MarkerField.side`), so no text, length, walk,
//   paragraph or line read reaches or spans another element, a password field before the editor included; only the
//   index and the order itself take a place there, a number or a marker's order, never its text.

/// The marker functions HIServices exports, resolved with dlsym (nil when one is absent: the route is then never
/// taken): the two type identifiers, which check what a reply holds before it is used, a range made of two markers, and
/// a range's two ends. Nothing that reads a marker's bytes or length is resolved.
struct SelectMarkerSymbols: @unchecked Sendable {  // immutable; the live closures call C functions
  let markerTypeID: CFTypeID
  let rangeTypeID: CFTypeID
  let create: (CFTypeRef, CFTypeRef) -> CFTypeRef?
  let start: (CFTypeRef) -> CFTypeRef?
  let end: (CFTypeRef) -> CFTypeRef?

  private typealias TypeID = @convention(c) () -> CFTypeID
  private typealias Create = @convention(c) (CFAllocator?, CFTypeRef, CFTypeRef) -> Unmanaged<CFTypeRef>?
  private typealias Copy = @convention(c) (CFTypeRef) -> Unmanaged<CFTypeRef>?

  static let live: SelectMarkerSymbols? = {
    let process = UnsafeMutableRawPointer(bitPattern: -2)  // RTLD_DEFAULT: HIServices is loaded with ApplicationServices
    guard let m = dlsym(process, "AXTextMarkerGetTypeID"), let r = dlsym(process, "AXTextMarkerRangeGetTypeID"),
          let c = dlsym(process, "AXTextMarkerRangeCreate"), let s = dlsym(process, "AXTextMarkerRangeCopyStartMarker"),
          let e = dlsym(process, "AXTextMarkerRangeCopyEndMarker") else { return nil }
    let markerType = unsafeBitCast(m, to: TypeID.self)(), rangeType = unsafeBitCast(r, to: TypeID.self)()
    guard markerType != 0, rangeType != 0, markerType != rangeType else { return nil }
    let create = unsafeBitCast(c, to: Create.self), start = unsafeBitCast(s, to: Copy.self), end = unsafeBitCast(e, to: Copy.self)
    return SelectMarkerSymbols(markerTypeID: markerType, rangeTypeID: rangeType, create: { create(kCFAllocatorDefault, $0, $1)?.takeRetainedValue() },
                               start: { start($0)?.takeRetainedValue() }, end: { end($0)?.takeRetainedValue() })
  }()
}

/// The Accessibility calls the route makes on its field, live (`live`) or a stub in the tests: the classification-only
/// batch, a parameterized read, a batched read, and the symbols. The write is the caller's (`MarkerField.write`).
struct MarkerAX {
  /// The field, as the parameter AXTextMarkerRangeForUIElement takes.
  var element: CFTypeRef
  var classify: () -> AttributeRead?
  var parameterized: (String, CFTypeRef) -> CFTypeRef?
  var batch: ([String]) -> AttributeRead?
  var symbols: SelectMarkerSymbols
  /// Whether an element (AXUIElementForTextMarker's) is the field or lies inside it: its AXParent chain, read up to
  /// `ancestorLimit` levels, reaches the field. Structure only, never a value.
  var contains: (CFTypeRef) -> Bool

  static let ancestorLimit = 24

  static func live(_ element: AXUIElement, ax: AXOps, symbols: SelectMarkerSymbols) -> MarkerAX {
    MarkerAX(element: element, classify: { ax.batch(element, classifyingAttributes) }, parameterized: { name, parameter in
      var value: CFTypeRef?
      return AXUIElementCopyParameterizedAttributeValue(element, name as CFString, parameter, &value) == .success ? value : nil
    }, batch: { ax.batch(element, $0) }, symbols: symbols, contains: { candidate in
      guard CFGetTypeID(candidate) == AXUIElementGetTypeID() else { return false }
      var current = candidate as! AXUIElement
      for _ in 0..<ancestorLimit {
        if CFEqual(current, element) { return true }
        var parent: CFTypeRef?
        guard AXUIElementCopyAttributeValue(current, kAXParentAttribute as CFString, &parent) == .success, let parent,
              CFGetTypeID(parent) == AXUIElementGetTypeID() else { return false }
        current = parent as! AXUIElement
      }
      return false
    })
  }
}

/// A marker call found the field closed just before it (#405): the route ends at once.
struct MarkerFieldClosed: Error, Equatable {}

/// The route's field: every marker call goes through here, after a classification of its own just before it. A field
/// that classifies as a password field, or whose kind cannot be read (`valueReadClosed`), is closed for good: that call
/// and every later one throw `MarkerFieldClosed` without reaching the field.
final class MarkerField {
  let ax: MarkerAX
  /// The field classified closed: nothing more is asked of it.
  private(set) var closed = false
  /// The marker calls that reached the field (each after its classification).
  private(set) var calls = 0
  /// The field's own range's ends (AXTextMarkerRangeForUIElement), once read: every marker a read passes or spans is
  /// first held between them in document order (`side`), so no read reaches or spans another element's text, which only
  /// the field's classification would not keep from a password field before the editor (the high review of
  /// 3a745f14..3eb958a7; WebKit reads a secure field's masked text at its length, the #395 probe).
  private(set) var ends: (start: CFTypeRef, end: CFTypeRef)?
  /// The app gives two markers back in document order (`establishOrder`): until it is shown to, no marker but the
  /// field's own ends is held inside.
  private(set) var ordering = false
  private var insideKnown: [CFTypeRef] = []
  private var outsideKnown: [(marker: CFTypeRef, side: Side)] = []
  /// Markers the order put at one of the field's ends' place, inside or outside by their element (`endPlace`).
  private var tiedKnown: [(marker: CFTypeRef, end: FieldEnd)] = []
  /// Markers at the same place as one of the field's ends by the order, held inside or outside by their element
  /// (`side`): the record's `ties`.
  private(set) var ties = (inside: 0, outside: 0)

  init(_ ax: MarkerAX) { self.ax = ax }

  var symbols: SelectMarkerSymbols { ax.symbols }

  /// The classification just before a marker call: open, or closed for good.
  private func open() -> Bool {
    guard !closed else { return false }
    guard let read = ax.classify(), !valueReadClosed(read) else { closed = true; return false }
    return true
  }

  /// A parameterized read of the field, classified just before it.
  func read(_ name: String, _ parameter: CFTypeRef) throws -> CFTypeRef? {
    guard open() else { throw MarkerFieldClosed() }
    calls += 1
    return ax.parameterized(name, parameter)
  }

  /// The field's text over `range` in its own range space (AXStringForRange: the units its AXSelectedTextRange counts in,
  /// Chromium's leaving out block breaks and images), read only after a classification of its own like any marker
  /// call; nil where the field refuses it (Chromium past its ranges' end).
  func rangedString(_ range: NSRange) throws -> String? {
    guard range.location >= 0, range.length >= 0 else { return nil }
    return plainText(try read(kAXStringForRangeParameterizedAttribute, axRangeValue(CFRange(location: range.location, length: range.length))))
  }

  /// A batched read, classified just before it like any marker call and again by the role and subrole in its own reply
  /// (#405's `classifiedRead`, whose closed reply is dropped whole): nil when it fails.
  func batch(_ names: [String]) throws -> AttributeRead? {
    guard open() else { throw MarkerFieldClosed() }
    switch classifiedRead(names, request: ax.batch) {
    case .closed: closed = true; throw MarkerFieldClosed()
    case .failed: return nil
    case .read(let read): calls += 1; return read
    }
  }

  /// The write `perform` makes, classified just before it; nil, and nothing written, when the field is closed.
  func write(_ perform: () throws -> AXError) rethrows -> AXError? {
    guard open() else { return nil }
    calls += 1
    return try perform()
  }

  func marker(_ value: CFTypeRef?) -> CFTypeRef? {
    guard let value, CFGetTypeID(value) == symbols.markerTypeID else { return nil }
    return value
  }
  func range(_ value: CFTypeRef?) -> CFTypeRef? {
    guard let value, CFGetTypeID(value) == symbols.rangeTypeID else { return nil }
    return value
  }

  /// The field's own marker range (AXTextMarkerRangeForUIElement), its ends kept.
  func fieldRange() throws -> CFTypeRef? {
    guard let range = range(try read("AXTextMarkerRangeForUIElement", ax.element)), let a = symbols.start(range), let b = symbols.end(range) else { return nil }
    ends = (a, b)
    return range
  }
  /// A marker's place in the index space (AXIndexForTextMarker): a number, no text. Only a hint for the index search:
  /// in Chromium and WebKit its count is not AXTextMarkerForIndex's (run 50555244596: the field's own index put the
  /// search off by tens of units in the first editor and past the whole of the second).
  func index(_ marker: CFTypeRef) throws -> Int? {
    guard let value = try read("AXIndexForTextMarker", marker), CFGetTypeID(value) == CFNumberGetTypeID() else { return nil }
    return (value as! NSNumber).intValue
  }
  /// Whether `a` lies at or before `b`: AXTextMarkerRangeForUnorderedTextMarkers gives the two back in document order
  /// (Chromium by its positions' order, WebKit by its markers'), so the range's start is `a` or `b`. A place only, never
  /// a text or a length. Nil where the reply is neither order of the two.
  private func atOrBefore(_ a: CFTypeRef, _ b: CFTypeRef) throws -> Bool? {
    guard let r = range(try read("AXTextMarkerRangeForUnorderedTextMarkers", [a, b] as CFArray)), let s = symbols.start(r), let e = symbols.end(r) else { return nil }
    if CFEqual(s, a), CFEqual(e, b) { return true }
    if CFEqual(s, b), CFEqual(e, a) { return false }
    return nil
  }
  /// Whether the app gives two markers back in document order: the field's own ends, asked end first, come back start
  /// first. False where they do not, and then nothing but those ends is held inside (the route builds nothing).
  func establishOrder() throws -> Bool {
    guard let ends, let endFirst = try atOrBefore(ends.end, ends.start) else { return false }
    ordering = !endFirst
    return ordering
  }
  /// Where a marker lies against the field: before its start, inside (its ends included), after its end, or unknown
  /// (the order not shown). A marker the field does not give itself is placed by a strict order against each end, asked
  /// in both orders (the high review of 3a745f14..ce28b170: a marker the order cannot tell from an end, as the end of a
  /// password field right before the editor is from the editor's start, counted as inside). One the order puts at an
  /// end's place is inside only where its own element (AXUIElementForTextMarker) lies in the field: a leaf of the
  /// editor's first or last text, never another element's end or start.
  enum Side { case before, inside, after, unknown }
  enum FieldEnd { case start, end }
  func side(_ marker: CFTypeRef) throws -> Side {
    if let ends, CFEqual(marker, ends.start) || CFEqual(marker, ends.end) { return .inside }
    if insideKnown.contains(where: { CFEqual($0, marker) }) { return .inside }
    if let known = outsideKnown.first(where: { CFEqual($0.marker, marker) }) { return known.side }
    let placed = try place(marker)
    if placed == .before || placed == .after { outsideKnown.append((marker, placed)) }
    return placed
  }
  private func place(_ marker: CFTypeRef) throws -> Side {
    guard ordering, let ends else { return .unknown }
    // Against the start: strictly after it, strictly before it, or at its place.
    var tie = false
    switch try atOrBefore(ends.start, marker) {
    case nil: return .unknown
    case false?: return .before
    case true?:
      switch try atOrBefore(marker, ends.start) {
      case nil: return .unknown
      case true?: tie = true
      case false?: break
      }
    }
    if tie { tiedKnown.append((marker, .start)); return try heldByElement(marker, outside: .before) }
    switch try atOrBefore(marker, ends.end) {
    case nil: return .unknown
    case false?: return .after
    case true?:
      switch try atOrBefore(ends.end, marker) {
      case nil: return .unknown
      case true?: tiedKnown.append((marker, .end)); return try heldByElement(marker, outside: .after)
      case false?: insideKnown.append(marker); return .inside
      }
    }
  }
  /// A marker at an end's place: inside where its element lies in the field, else `outside`.
  private func heldByElement(_ marker: CFTypeRef, outside: Side) throws -> Side {
    guard let element = try read("AXUIElementForTextMarker", marker), ax.contains(element) else { ties.outside += 1; return outside }
    ties.inside += 1
    insideKnown.append(marker)
    return .inside
  }
  /// Whether `marker` lies inside the field (`side`).
  func inside(_ marker: CFTypeRef) throws -> Bool { try side(marker) == .inside }
  /// The field's end whose place `marker` is at by the order alone (one of the ends, or a tie with one, inside or
  /// outside by its element), else nil: a place, read by order only, so a marker held outside is told apart by it with
  /// no other read (Chromium's markers at a field's end, a line's or a paragraph's, take the next element's start for
  /// their element: run 50567729408).
  func endPlace(_ marker: CFTypeRef) throws -> FieldEnd? {
    guard let ends else { return nil }
    if CFEqual(marker, ends.start) { return .start }
    if CFEqual(marker, ends.end) { return .end }
    _ = try side(marker)
    return tiedKnown.first { CFEqual($0.marker, marker) }?.end
  }
  /// A range's text (AXStringForTextMarkerRange), only for a range whose ends lie inside the field; nil otherwise.
  func text(_ range: CFTypeRef) throws -> String? {
    guard let a = symbols.start(range), let b = symbols.end(range), try inside(a), try inside(b) else { return nil }
    return plainText(try read("AXStringForTextMarkerRange", range))
  }
  /// The field's end `marker` is at or past by the order alone: at its place (`endPlace`), or strictly before the start
  /// or after the end. A line's start or end there bounds the line at that end of the field (run 50572997580: Chromium's
  /// last line of an editor ends past the editor's end, so it was never measured or compared).
  func atOrPast(_ marker: CFTypeRef) throws -> FieldEnd? {
    if let place = try endPlace(marker) { return place }
    switch try side(marker) {
    case .before: return .start
    case .after: return .end
    case .inside, .unknown: return nil
    }
  }
  /// The text from one marker to another, "" for the same marker.
  func text(from a: CFTypeRef, to b: CFTypeRef) throws -> String? {
    if CFEqual(a, b) { return "" }
    guard let range = symbols.create(a, b) else { return nil }
    return try text(range)
  }
  // Each read below passes a marker only from inside the field (nil otherwise); what it gives back is held inside before
  // any read passes it on. No step leaves the field by its own ends.
  func next(_ marker: CFTypeRef) throws -> CFTypeRef? {
    if let ends, CFEqual(marker, ends.end) { return nil }
    return try inside(marker) ? self.marker(try read("AXNextTextMarkerForTextMarker", marker)) : nil
  }
  func previous(_ marker: CFTypeRef) throws -> CFTypeRef? {
    if let ends, CFEqual(marker, ends.start) { return nil }
    return try inside(marker) ? self.marker(try read("AXPreviousTextMarkerForTextMarker", marker)) : nil
  }
  /// Index `index`'s marker (AXTextMarkerForIndex): a place, held against the field (`side`) before any read passes it.
  func marker(forIndex index: Int) throws -> CFTypeRef? {
    guard index >= 0 else { return nil }
    return marker(try read("AXTextMarkerForIndex", NSNumber(value: index)))
  }
  func paragraphRange(_ marker: CFTypeRef) throws -> CFTypeRef? { try inside(marker) ? range(try read("AXParagraphTextMarkerRangeForTextMarker", marker)) : nil }
  func lineRange(_ marker: CFTypeRef) throws -> CFTypeRef? { try inside(marker) ? range(try read("AXLineTextMarkerRangeForTextMarker", marker)) : nil }
  func nextLineEnd(_ marker: CFTypeRef) throws -> CFTypeRef? { try inside(marker) ? self.marker(try read("AXNextLineEndTextMarkerForTextMarker", marker)) : nil }

  /// Whether two markers are the same place: CFEqual, else the range between them (AXTextMarkerRangeForUnorderedTextMarkers)
  /// has no length (AXLengthForTextMarkerRange); nil when that cannot be read, or either lies outside the field.
  func samePlace(_ a: CFTypeRef, _ b: CFTypeRef) throws -> Bool? {
    if CFEqual(a, b) { return true }
    guard try inside(a), try inside(b), let between = range(try read("AXTextMarkerRangeForUnorderedTextMarkers", [a, b] as CFArray)),
          let length = try read("AXLengthForTextMarkerRange", between), CFGetTypeID(length) == CFNumberGetTypeID() else { return nil }
    return (length as! NSNumber).intValue == 0
  }

  /// Whether `marker` lies on the line `line` is (by position: the line ranges' starts and ends the same places, never
  /// their text, so two lines that read alike are told apart). A marker outside the field is on none of its lines (its
  /// own line is never read).
  func onLine(_ marker: CFTypeRef, _ line: CFTypeRef) throws -> Bool {
    guard let own = try lineRange(marker), let a = symbols.start(own), let b = symbols.end(own),
          let c = symbols.start(line), let d = symbols.end(line) else { return false }
    // Two line bounds are the same where they are the same place, or both at or past the same end of the field.
    func same(_ x: CFTypeRef, _ y: CFTypeRef) throws -> Bool {
      if try samePlace(x, y) == true { return true }
      guard let place = try atOrPast(x) else { return false }
      return try atOrPast(y) == place
    }
    return try same(a, c) && same(b, d)
  }
}

// MARK: the plan: the match in the field's marker text

/// The longest list marker the alignment passes over (`markerAlignment`): "viii. " and "100. " fit.
let markerAlignListMax = 8

/// A source's units (the value, or the attributed string a Markdown match counts in) against the field's marker text.
struct MarkerAlignment: Equatable {
  /// Each source unit's marker-text unit; nil for a gap unit (`isGapUnit`).
  var map: [Int?]
  /// The marker-text runs passed over: list markers the marker text shows and the source does not (WebKit's "1. ").
  var passed: [Range<Int>]
}

/// Two units the same text: a no-break space as a space.
func markerSame(_ a: UInt16, _ b: UInt16) -> Bool { a == b || (a == 0xA0 && b == 0x20) || (a == 0x20 && b == 0xA0) }

/// A list item's marker as WebKit's marker text shows it before the item's text (the spike: "• ", "1. "): a bullet, or
/// digits or up to four Latin letters (a letter, a roman numeral) and "." or ")", then a space. Its length, at most
/// `markerAlignListMax`, or nil.
func webKitListMarkerLength(_ m: [UInt16], at j: Int) -> Int? {
  let spaces: Set<UInt16> = [0x20, 0xA0, 0x09]
  let bullets: Set<UInt16> = [0x2022, 0x25E6, 0x25AA, 0x25AB, 0x25A0, 0x25A1, 0x25CF, 0x25CB, 0x2023, 0x2043, 0x2013, 0x2014, 0x2D, 0x2A]
  guard j < m.count else { return nil }
  if bullets.contains(m[j]) { return j + 1 < m.count && spaces.contains(m[j + 1]) ? 2 : nil }
  func digit(_ u: UInt16) -> Bool { (0x30...0x39).contains(u) }
  func letter(_ u: UInt16) -> Bool { (0x41...0x5A).contains(u) || (0x61...0x7A).contains(u) }
  var k = j
  if digit(m[j]) { while k < m.count, digit(m[k]) { k += 1 } } else { while k < m.count, k - j < 4, letter(m[k]) { k += 1 } }
  guard k > j, k + 1 < m.count, m[k] == 0x2E || m[k] == 0x29, spaces.contains(m[k + 1]), k + 2 - j <= markerAlignListMax else { return nil }
  return k + 2 - j
}

/// The source aligned with the field's marker text on the differences Chromium's and WebKit's rich text show (the
/// spike's probe, run 50508425335), and on no other: gap units on either side pair with nothing (Chromium's marker text
/// has no unit for a block break where its value shows one, an image as U+FFFC where the value shows two breaks;
/// WebKit's shows one break where its value shows two, and U+FFFC where its value shows nothing); text pairs unit for
/// unit, a no-break space as a space; and, in WebKit only, at a block's start (the field's start, or after a gap) the
/// marker text shows a list item's marker (`webKitListMarkerLength`) its value does not, passed over when the whole
/// item, the source's text up to its next gap, is the marker text's after it up to its next gap, whatever the item's
/// first character (the high review of 3a745f14..3eb958a7: "2. " before "2 of 3"; any other text the marker text shows
/// is a difference no rule explains). Both sides are consumed whole. Nil where they differ otherwise.
func markerAlignment(source v: [UInt16], marker m: [UInt16], engine: PageEngine) -> MarkerAlignment? {
  let same = markerSame
  var out = MarkerAlignment(map: [Int?](repeating: nil, count: v.count), passed: [])
  var i = 0, j = 0, boundary = true
  while true {
    let gi = i, gj = j
    while i < v.count, isGapUnit(v[i]) { i += 1 }
    while j < m.count, isGapUnit(m[j]) { j += 1 }
    guard i < v.count else { return j == m.count ? out : nil }
    guard j < m.count else { return nil }
    if engine == .other, boundary || i > gi || j > gj, let p = webKitListMarkerLength(m, at: j) {
      let itemEnd = (i..<v.count).first { isGapUnit(v[$0]) } ?? v.count
      let shownEnd = ((j + p)..<m.count).first { isGapUnit(m[$0]) } ?? m.count
      if itemEnd - i == shownEnd - (j + p), zip(v[i..<itemEnd], m[(j + p)..<shownEnd]).allSatisfy({ same($0, $1) }) {
        out.passed.append(j..<(j + p))
        j += p
      }
    }
    boundary = false
    guard same(v[i], m[j]) else { return nil }
    out.map[i] = j
    i += 1
    j += 1
  }
}

/// Where select_text's match lies in the field's marker text, and what its edges sit beside (`markerPlan`).
struct MarkerPlan: Equatable {
  /// The selection's edges as marker-text offsets.
  var start: Int
  var end: Int
  /// The start lies right after a text unit: the match begins with a break (its first text unit is later).
  var startAfter: Bool
  /// The end lies right after the match's last text unit (else right before the text unit after it: the match ends
  /// with a break).
  var endAfter: Bool
  /// An edge at the field's start or end, or beside a break or an object, in the source or the marker text: its place
  /// is judged with its line, since a block's end and the next block's start can be zero units apart.
  var startBeside: Bool
  var endBeside: Bool
  /// The source shows a break at the edge that the marker text has no unit for (a Chromium block's end): a step lands in
  /// the next block, so only the paragraph's or the line's end can hold the edge.
  var startAtUncountedBreak: Bool
  var endAtUncountedBreak: Bool
  /// The marker-text units of a list marker passed over right before `start` (0 when none): WebKit's text of a range
  /// that starts at the item shows it.
  var listMarker: Int
  /// The end lies right before an object replacement (an inline image) in the marker text.
  var beforeObject: Bool
  /// The field's marker text.
  var marker: [UInt16]
  /// The source shows breaks before its first text unit that the marker text has no unit for (a blank paragraph at a
  /// Chromium field's start): offset 0 is then both the field's start, in the blank paragraph, and its first text's, so
  /// the field's start marker holds only a start the match itself puts at the source's start (the high review of
  /// 3a745f14..3eb958a7).
  var leadingBreaks = false
  /// The match begins at the source's start.
  var startAtSourceStart = false
  /// The match ends at the source's end: an end after its last unit at the marker text's end is the field's own end.
  var endAtSourceEnd = false
  /// The field's value (the source unless the match was found in the attributed string), in whose units the read-back
  /// places the range the field reports (`uniqueValuePlace`).
  var value: [UInt16] = []

  /// The marker text the selection holds.
  var wanted: String { String(utf16CodeUnits: Array(marker[start..<end]), count: end - start) }
  /// `wanted` with the list marker before it, the text WebKit gives a range that starts at the item.
  var listed: String? {
    guard listMarker > 0, start >= listMarker else { return nil }
    return String(utf16CodeUnits: Array(marker[(start - listMarker)..<end]), count: end - start + listMarker)
  }
}

/// The match (a range of `source`'s units) placed in the field's marker text: its start right before its first text
/// unit (or, when it begins with a break, right after the text unit before it), its end right after its last text unit
/// (or, when it ends with a break, right before the text unit after it), with what each edge sits beside. A match that
/// begins or ends with only part of a run of breaks is not planned (the medium review of 3a745f14..62c445a6: an edge
/// taken to the run's far side would select breaks the request left out, and read back as built), but for WebKit's
/// block break, whose two breaks in the source are one in its marker text. Nil when the source and the marker text do
/// not align, or the match holds no text unit.
func markerPlan(_ match: NSRange, source v: [UInt16], marker m: [UInt16], engine: PageEngine) -> MarkerPlan? {
  guard let alignment = markerAlignment(source: v, marker: m, engine: engine) else { return nil }
  let map = alignment.map
  let s = match.location, e = match.location + match.length
  guard match.length > 0, s >= 0, e <= v.count, (s..<e).contains(where: { map[$0] != nil }) else { return nil }
  func gap(_ units: [UInt16], _ k: Int) -> Bool { k >= 0 && k < units.count && isGapUnit(units[k]) }
  // A run of breaks in the source from `a` to `b` taken in part: whole in the marker text only as WebKit's block break.
  func partOfRunPlanned(_ a: Int, _ b: Int) -> Bool {
    let c = a > 0 ? (map[a - 1] ?? -1) + 1 : 0
    var d = c
    while d < m.count, isGapUnit(m[d]) { d += 1 }
    return engine == .other && b - a == 2 && d - c == 1  // WebKit's pages (`PageEngine.other`)
  }
  if map[s] == nil, gap(v, s - 1) {
    var a = s - 1, b = s
    while a > 0, gap(v, a - 1) { a -= 1 }
    while b < v.count, gap(v, b) { b += 1 }
    guard partOfRunPlanned(a, b) else { return nil }
  }
  if map[e - 1] == nil, gap(v, e) {
    var a = e - 1, b = e
    while a > 0, gap(v, a - 1) { a -= 1 }
    while b < v.count, gap(v, b) { b += 1 }
    guard partOfRunPlanned(a, b) else { return nil }
  }
  var start = 0, startAfter = false, end = m.count, endAfter = false
  if let first = map[s] {
    start = first
  } else if let previous = (0..<s).reversed().first(where: { map[$0] != nil }), let at = map[previous] {
    start = at + 1
    startAfter = true
  }
  if let last = map[e - 1] {
    end = last + 1
    endAfter = true
  } else if let following = (e..<v.count).first(where: { map[$0] != nil }), let at = map[following] {
    end = at
  }
  guard start < end else { return nil }
  // The selection's text against the request's own, not against itself (the high review of 3a745f14..3eb958a7): the
  // match's text units are the marker text's over the selection, but for its breaks and the list markers passed over.
  let requested = v[s..<e].filter { !isGapUnit($0) }
  let selected = (start..<end).filter { k in !isGapUnit(m[k]) && !alignment.passed.contains { $0.contains(k) } }.map { m[$0] }
  guard requested.count == selected.count, zip(requested, selected).allSatisfy({ markerSame($0, $1) }) else { return nil }
  let firstText = map.firstIndex { $0 != nil } ?? 0
  let leadingBreaks = firstText > 0 && !(0..<(map[firstText] ?? 0)).contains { isGapUnit(m[$0]) }
  let startBeside = s == 0 || gap(v, s) || gap(v, s - 1) || start == 0 || gap(m, start) || gap(m, start - 1)
  let endBeside = e >= v.count || gap(v, e - 1) || gap(v, e) || end >= m.count || gap(m, end - 1) || gap(m, end)
  return MarkerPlan(start: start, end: end, startAfter: startAfter, endAfter: endAfter, startBeside: startBeside, endBeside: endBeside,
                    startAtUncountedBreak: startAfter && gap(v, s) && !gap(m, start),
                    endAtUncountedBreak: endAfter && gap(v, e) && !gap(m, end),
                    listMarker: startAfter ? 0 : (alignment.passed.first { $0.upperBound == start }?.count ?? 0),
                    beforeObject: endAfter && end < m.count && m[end] == 0xFFFC, marker: m,
                    leadingBreaks: leadingBreaks, startAtSourceStart: s == 0, endAtSourceEnd: e == v.count, value: v)
}

// MARK: the build: the field's own markers at the plan's offsets

/// The route could not place a marker within its bounds: the request goes back to #214's range path.
struct MarkerNotLocated: Error, Equatable {}

/// Markers of the field found by their offset in its marker text (ruling 2 of the #715 entry): the index's nearest
/// marker (AXTextMarkerForIndex, which counts from the document's start in both engines, in other units in each), found
/// by a galloping search over the index whose every probe is first placed against the field (`MarkerField.side`: before
/// it, inside, or after) and, inside, measured by the length of the field's marker text up to it; then a bounded walk by
/// AXNextTextMarkerForTextMarker, each step's text length read. No read reaches before the field's start or past its end
/// (the high review of 3a745f14..3eb958a7: the search read the document from its start). Index search alone drifts in
/// Chromium (a unit between fields, and no marker found at some offsets in the spike's run 4); the walk alone is linear
/// in the offset.
final class MarkerLocator {
  let field: MarkerField
  let fieldStart: CFTypeRef
  let fieldEnd: CFTypeRef
  /// The field's marker-text length.
  let count: Int
  static let probeLimit = 64
  static let stepLimit = 32
  private(set) var probes = 0
  private(set) var steps = 0
  /// Where the index counts the field's start, as the search has found it: the field's own AXIndexForTextMarker at first
  /// (a hint), then each inside probe's index less its offset.
  private var anchor: Int
  private enum Probe { case before, inside(CFTypeRef, Int), after }
  private var probed: [Int: Probe] = [:]

  /// Nil until the field's ends are read and its markers shown to come back in order (`MarkerField.fieldRange`,
  /// `establishOrder`).
  init?(field: MarkerField, count: Int) throws {
    guard let ends = field.ends, field.ordering else { return nil }
    self.field = field
    fieldStart = ends.start
    fieldEnd = ends.end
    self.count = count
    anchor = max(0, try field.index(ends.start) ?? 0)
  }

  /// A marker's offset in the field's marker text, read as the length of that text up to it; nil for a marker outside
  /// the field (`MarkerField.text` reads no range that leaves it).
  func fieldOffset(_ marker: CFTypeRef) throws -> Int? {
    if CFEqual(marker, fieldStart) { return 0 }
    return try field.text(from: fieldStart, to: marker)?.utf16.count
  }

  /// A line's bound's offset in the field: its `fieldOffset`, or none or all of the marker text where it lies before the
  /// field's start or past its end (`MarkerField.atOrPast`): the line runs to that end of the field.
  func boundOffset(_ marker: CFTypeRef) throws -> Int? {
    if let offset = try fieldOffset(marker) { return offset }
    return try field.atOrPast(marker).map { $0 == .start ? 0 : count }
  }

  /// Index `i`'s marker placed against the field, and inside it its offset from the field's start; a probe that gives no
  /// marker, or one placed nowhere, counts as after.
  private func probe(_ i: Int) throws -> Probe {
    if i < 0 { return .before }
    if let known = probed[i] { return known }
    guard probes < Self.probeLimit else { throw MarkerNotLocated() }
    probes += 1
    var found = Probe.after
    if let marker = try field.marker(forIndex: i) {
      switch try field.side(marker) {
      case .before: found = .before
      case .inside:
        if let offset = try fieldOffset(marker) {
          found = .inside(marker, offset)
          anchor = i - offset
        }
      case .after, .unknown: break
      }
    }
    probed[i] = found
    return found
  }

  /// The index's marker with the greatest offset not past `t`: galloping from where the index counts `t` (the anchor
  /// plus `t`: Chromium's index counts marker-text units, give or take a unit; WebKit's fewer, not its list markers),
  /// then halving; the field's start when no index gives an inside marker at or before `t`.
  func floor(_ t: Int) throws -> (marker: CFTypeRef, offset: Int)? {
    func within(_ i: Int) throws -> Bool {
      switch try probe(i) {
      case .before: return true
      case .inside(_, let offset): return offset <= t
      case .after: return false
      }
    }
    let guess = max(0, anchor + max(0, t))
    var low: Int, high: Int
    if try within(guess) {
      low = guess
      var step = 1
      while true {
        let next = low + step
        if try within(next) { low = next; step *= 2 } else { high = next; break }
      }
    } else {
      high = guess
      var step = 1
      while true {
        let next = high - step
        if next < 0 { low = -1; break }
        if try within(next) { low = next; break }
        high = next
        step *= 2
      }
    }
    while high - low > 1 {
      let middle = (low + high) / 2
      if try within(middle) { low = middle } else { high = middle }
    }
    if case let .inside(marker, offset) = try probe(low) { return (marker, offset) }
    return (fieldStart, 0)
  }

  /// The marker reached at exactly offset `t` walking on from `from`, each step's length read; nil when a step passes `t`.
  private func walk(from: (marker: CFTypeRef, offset: Int), to t: Int) throws -> CFTypeRef? {
    var (marker, offset) = from
    while offset < t {
      guard steps < Self.stepLimit else { throw MarkerNotLocated() }
      steps += 1
      guard let next = try field.next(marker), !CFEqual(next, marker), let step = try field.text(from: marker, to: next)?.utf16.count else { return nil }
      offset += step
      marker = next
    }
    return offset == t ? marker : nil
  }

  /// `marker` when the field's marker text up to it is exactly `t` units long.
  private func held(_ marker: CFTypeRef?, at t: Int) throws -> CFTypeRef? {
    guard let marker, try fieldOffset(marker) == t else { return nil }
    return marker
  }

  /// A marker at offset `t` as a walk reaches it from before (`after` a unit): the floor of `t - 1` walked on.
  func reach(_ t: Int) throws -> CFTypeRef? {
    guard t > 0 else { return t == 0 ? fieldStart : nil }
    guard t <= count, let floor = try floor(t - 1) else { return nil }
    return try held(walk(from: floor, to: t), at: t)
  }

  /// A marker at offset `t` as the index gives it (`before` a unit), else as the walk reaches it.
  func at(_ t: Int) throws -> CFTypeRef? {
    guard t > 0 else { return t == 0 ? fieldStart : nil }
    guard t <= count, let floor = try floor(t) else { return nil }
    if floor.offset == t { return try held(floor.marker, at: t) }
    return try held(walk(from: floor, to: t), at: t)
  }
}

/// How an edge was built (the record's `startBuilt` and `endBuilt`).
enum MarkerEdgeKind: String, Equatable {
  /// The field's own start or end marker.
  case field
  /// Found at its offset (`MarkerLocator.at` or `reach`).
  case located
  /// One step back from the marker after the edge's first unit (WebKit: a list item's start, whose text shows its marker).
  case stepBack
  /// The end of the paragraph range, or the next line end, of the marker before the unit, at exactly the edge's offset.
  case paragraphEnd, lineEnd
}

/// The selection the route writes: its two ends (the field's own markers), its range, the text that range holds, the
/// lines an edge beside a break must read back on (nil where none was read: only the markers written then confirm it).
struct BuiltMarkers {
  var start: CFTypeRef
  var end: CFTypeRef
  var range: CFTypeRef
  var text: String
  var startLine: CFTypeRef?
  var endLine: CFTypeRef?
  var startKind: MarkerEdgeKind
  var endKind: MarkerEdgeKind
}

/// The plan's edges built from the field's own markers (the spike's rules): a start right before a text unit is the
/// marker at its offset, else one step back from the marker after that unit; an edge right after a text unit, where it
/// lies at a break, is the end of the paragraph range or the next line end of the marker before that unit, when the
/// field's marker text up to it is exactly the edge's offset, and otherwise the marker a walk reaches at the offset, but
/// never where the break has no marker-text unit (Chromium: that is the next block's start). The built range's text must
/// be the plan's (`MarkerPlan.wanted`), or, for a start at a list item's start, that text with the item's marker before
/// it. Nil when an edge cannot be built so.
func buildMarkers(_ plan: MarkerPlan, locator: MarkerLocator, miss: inout MarkerBuildMiss?) throws -> BuiltMarkers? {
  let field = locator.field, m = plan.marker
  func unitAt(_ k: Int) -> Int { k + 1 < m.count && UTF16.isLeadSurrogate(m[k]) && UTF16.isTrailSurrogate(m[k + 1]) ? 2 : 1 }
  func unitBefore(_ k: Int) -> Int { k >= 2 && UTF16.isTrailSurrogate(m[k - 1]) && UTF16.isLeadSurrogate(m[k - 2]) ? 2 : 1 }
  // The start of the unit at `k` in that unit's own block: one step back from past it. Where a block's end and the
  // next block's start are zero units apart (Chromium), the marker at an offset can be either, and a step past a block's
  // only unit can be the next block's start; one step back from past the unit is neither (run 50559675030: a start built
  // at the block before read back on that block's line). And no marker holds a WebKit list item's first character.
  func unitStart(_ k: Int) throws -> CFTypeRef? {
    guard k < m.count, let after = try locator.reach(k + unitAt(k)) else { return nil }
    return try field.previous(after)
  }
  // The markers that can stand for the unit at `k` where an edge lies beside it, each tried in turn and held to where it
  // reads (`before`, `after`, `lineHolding`): the one at its offset and the one a step back from past it. Where a block's
  // end and the next block's start are zero units apart (Chromium), either can read the block across the break (run
  // 50563083088: one step back from past a block's last unit read the next block's paragraph, so no end at a block's
  // end built; one step back onto a block's first unit read the line before it, so a start there never confirmed).
  func standIns(_ k: Int, atOffsetFirst: Bool) -> [(read: () throws -> CFTypeRef?, kind: MarkerEdgeKind)] {
    let atOffset: (read: () throws -> CFTypeRef?, kind: MarkerEdgeKind) = ({ try locator.at(k) }, .located)
    let stepBack: (read: () throws -> CFTypeRef?, kind: MarkerEdgeKind) = ({ try unitStart(k) }, .stepBack)
    return atOffsetFirst ? [atOffset, stepBack] : [stepBack, atOffset]
  }
  // A line that holds the unit at `k`: its start at or before it and its end past it, by the field's marker text up to
  // each, so never the line across a break.
  func holds(_ line: CFTypeRef?, _ k: Int) throws -> Bool {
    guard let line, let a = field.symbols.start(line), let b = field.symbols.end(line),
          let from = try locator.boundOffset(a), let to = try locator.boundOffset(b) else { return false }
    return from <= k && k < to
  }
  // The edge right before the unit at `k`: beside a break or an object, that unit's start in its own block, the first
  // stand-in whose own line holds the unit (or, with none read so, one step back from past it); elsewhere the marker at
  // its offset.
  func before(_ k: Int, beside: Bool) throws -> (marker: CFTypeRef, kind: MarkerEdgeKind)? {
    // Offset 0 past blank paragraphs the marker text does not count is the first text's start, one step back from past
    // its first unit, never the field's own start, which lies in the blank paragraph.
    if k == 0, !plan.leadingBreaks { return (locator.fieldStart, .field) }
    if beside || k == 0 {
      for standIn in standIns(k, atOffsetFirst: false) where k > 0 || standIn.kind == .stepBack {
        if let marker = try standIn.read(), try holds(try field.lineRange(marker), k) { return (marker, standIn.kind) }
      }
      if let back = try unitStart(k) { return (back, .stepBack) }
    }
    if k > 0, let at = try locator.at(k) { return (at, .located) }
    return try unitStart(k).map { ($0, .stepBack) }
  }
  func after(_ k: Int, atBreak: Bool, uncounted: Bool) throws -> (marker: CFTypeRef, kind: MarkerEdgeKind)? {
    if atBreak, k > 0 {
      for standIn in standIns(k - unitBefore(k), atOffsetFirst: true) {
        guard let inside = try standIn.read() else { continue }
        if let paragraph = try field.paragraphRange(inside), let end = field.symbols.end(paragraph), try locator.fieldOffset(end) == k,
           try field.inside(end) {
          return (end, .paragraphEnd)
        }
        if let end = try field.nextLineEnd(inside), try locator.fieldOffset(end) == k, try field.inside(end) { return (end, .lineEnd) }
      }
    }
    if uncounted { return nil }
    return try locator.reach(k).map { ($0, .located) }
  }
  let startBuilt = plan.startAfter ? try after(plan.start, atBreak: true, uncounted: plan.startAtUncountedBreak)
    : plan.start == 0 && plan.startAtSourceStart ? (locator.fieldStart, .field) : try before(plan.start, beside: plan.startBeside)
  let endBuilt: (marker: CFTypeRef, kind: MarkerEdgeKind)?
  if plan.endAfter {
    // At the field's end, its own end marker: Chromium's markers made there (a paragraph's or line's end, a step on)
    // are at the place of the next element's start, and their element is that one's (run 50567729408: the end of an
    // editor a password field follows never built).
    endBuilt = plan.end >= m.count && plan.endAtSourceEnd ? (locator.fieldEnd, .field)
      : try after(plan.end, atBreak: plan.endBeside, uncounted: plan.endAtUncountedBreak)
  } else {
    endBuilt = plan.end >= m.count ? (locator.fieldEnd, .field) : try before(plan.end, beside: plan.endBeside)
  }
  guard let startBuilt else { miss = .start; return nil }
  guard let endBuilt else { miss = .end; return nil }
  guard let range = field.symbols.create(startBuilt.marker, endBuilt.marker), let text = try field.text(range) else { miss = .range; return nil }
  // WebKit gives a range that starts at a list item's start the item's marker before its text, whether the start was
  // found at its offset or stepped back to (run 50523488017: a start at an item's first character never built).
  guard sameUnits(text, plan.wanted) || sameUnits(text, plan.listed) else { miss = .text(built: text.utf16.count, wanted: plan.wanted.utf16.count); return nil }
  // The line each edge beside a break must read back on: its own unit's (the first unit's for a start before it, the
  // last unit's for an end after it), or, for an edge on a break's other side, the unit's beside it on that side: the
  // line of the first stand-in for that unit (`standIns`) whose line holds it, by the field's marker text up to the
  // line's start and end, so the reference is never the line across the break.
  func line(_ reference: CFTypeRef?) throws -> CFTypeRef? { try reference.flatMap { try field.lineRange($0) } }
  func lineHolding(_ k: Int, after: Bool) throws -> CFTypeRef? {
    for standIn in standIns(k, atOffsetFirst: after) {
      guard let marker = try standIn.read(), let line = try field.lineRange(marker), try holds(line, k) else { continue }
      return line
    }
    return nil
  }
  var startLine: CFTypeRef?, endLine: CFTypeRef?
  // An edge that is the field's own start or end reads its own line: a blank paragraph there is where it lies, past a
  // break the marker text may not count (the high review of 3a745f14..3eb958a7).
  if plan.startBeside {
    startLine = startBuilt.kind == .field ? try line(startBuilt.marker)
      : try lineHolding(plan.startAfter ? plan.start - unitBefore(plan.start) : plan.start, after: plan.startAfter)
  }
  if plan.endBeside {
    endLine = endBuilt.kind == .field ? try line(endBuilt.marker)
      : try lineHolding(plan.endAfter ? plan.end - unitBefore(plan.end) : plan.end, after: plan.endAfter)
  }
  return BuiltMarkers(start: startBuilt.marker, end: endBuilt.marker, range: range, text: text, startLine: startLine, endLine: endLine,
                      startKind: startBuilt.kind, endKind: endBuilt.kind)
}

// MARK: the read-back

/// One read of the field's selection after the marker write: AXSelectedTextRange (what type_text's #359 wait compares,
/// never judged here) and the selected marker range's ends, in one batch with the role and subrole (`MarkerField.batch`).
/// `absent`: the field said outright it has no selected marker range.
struct MarkerSelectionRead {
  var range: NSRange?
  var selection: CFTypeRef?
  var start: CFTypeRef?
  var end: CFTypeRef?
  var absent = false
  /// The field's own AXFocused in the same batch: true, false, or nil where unread.
  var focused: Bool?
}

/// What one marker read showed, and the selected text read for it (shown in an unconfirmed answer).
struct MarkerJudgement {
  var check: SelectionCheck
  var by: MarkerConfirmation?
  var text: String?
  /// The text read was the expected one, but the place was not.
  var elsewhere = false
  /// Where a mismatch was found (the record's `mismatchAt`): the text, an end's place, or an end's line.
  var at: MarkerMismatch? = nil
  /// Where an edge's line did not hold, what was read there (the record's `lineSeen`).
  var lineSeen: MarkerLineSeen? = nil
}

/// What the read-back saw where an edge was not on its line (the record's `lineSeen`): the edge's offset in the field's
/// marker text, its own line's start and end offsets, those of the marker written there, and those of the line it had
/// to be on; -1 where one was not read (an edge outside the field, whose line is never read). Offsets only, read as
/// every offset is (`fieldOffset`).
struct MarkerLineSeen: Equatable {
  var edge: Int
  var own: [Int]
  var written: [Int]
  var want: [Int]
  var wire: [String: Any] { ["edge": edge, "own": own, "written": written, "want": want] }
}

/// The read-back's check a mismatch failed (the record's `mismatchAt`): no selected marker range (`absent`), its text, an
/// end's place, or an end's line.
enum MarkerMismatch: String, Equatable {
  case absent, text, start, end, startLine, endLine
}

/// How a confirmed marker read was confirmed (the record's `confirmedBy`).
enum MarkerConfirmation: String, Equatable {
  /// Its ends are the markers written (WebKit).
  case identity
  /// Its ends are the places written, by zero length (Chromium).
  case zero
  /// And each edge beside a break on its line.
  case zeroLine = "zero+line"
}

/// The field's selection, read in one classified batch.
func markerSelectionRead(_ field: MarkerField) throws -> MarkerSelectionRead {
  guard let read = try field.batch([kAXSelectedTextRangeAttribute, selectedTextMarkerRangeAttribute, kAXFocusedAttribute]) else {
    return MarkerSelectionRead()
  }
  var out = MarkerSelectionRead()
  if let focused = read.values[kAXFocusedAttribute], CFGetTypeID(focused) == CFBooleanGetTypeID() { out.focused = CFBooleanGetValue((focused as! CFBoolean)) }
  out.range = rangeWire(read.values[kAXSelectedTextRangeAttribute]).flatMap { wire -> NSRange? in
    guard let location = wire["location"], let length = wire["length"], location >= 0, length >= 0,
          location <= readbackLengthLimit, length <= readbackLengthLimit - location else { return nil }
    return NSRange(location: location, length: length)
  }
  if let selection = field.range(read.values[selectedTextMarkerRangeAttribute]) {
    out.selection = selection
    out.start = field.symbols.start(selection)
    out.end = field.symbols.end(selection)
  }
  out.absent = read.absent.contains(selectedTextMarkerRangeAttribute)
  return out
}

/// Range-space offset `k` (the units the field's AXSelectedTextRange and AXStringForRange count) in `value`'s units, where
/// it has one place only: #716's `readbackPlacement` of a caret there, over the field's own range-space text (`read`,
/// each read classified; one that finds the field closed throws). Itself where the value holds no gap unit up to one
/// past it (both spaces count alike there, #214); nil where nothing is placed or more than one place fits (a caret
/// beside a gap the range space does not count lies on either side of it, or inside it), and nil where the field gave
/// no text that bears it out (`readbackPlacement` takes a read that fails for the value's own units): nothing guessed.
func uniqueValuePlace(_ k: Int, value: [UInt16], read: (NSRange) throws -> String?) rethrows -> Int? {
  guard k >= 0, k <= value.count else { return nil }
  let caret = NSRange(location: k, length: 0)
  guard readbackRangeNearGap(value: value, range: caret) else { return k }
  var held = 0
  let placement = try readbackPlacement(value: value, range: caret, read: { range in
    let text = try read(range)
    if let units = text.map({ Array($0.utf16) }), units.count <= value.count, Array(value[0..<units.count]) == units { held = max(held, units.count) }
    return text
  })
  switch placement {
  case .placed(let places): return places.count == 1 ? places[0].location : nil
  case .same: return held >= min(value.count, k + 1) ? k : nil
  case .unplaced, .marked: return nil
  }
}

/// The read-back's rule for the marker route (the spike's, run 50514445235): a read with no selected marker range judges
/// nothing (a mismatch where the field said it has none); then the selected range's text must be `expected` (a caret's
/// is not read); then its ends are the markers written (`start`, `end`), or the same places by zero length, with an edge
/// beside a break on the line it must read on (`startLine`, `endLine`; with none read there, only the markers written
/// confirm that edge). Anything else is a mismatch.
func judgeMarkerRead(_ read: MarkerSelectionRead, start: CFTypeRef, end: CFTypeRef, expected: String?, startBeside: Bool, endBeside: Bool,
                     startLine: CFTypeRef?, endLine: CFTypeRef?, field: MarkerField,
                     reaches: (NSRange, MarkerField.FieldEnd) throws -> Bool = { _, _ in false },
                     offset: (CFTypeRef) throws -> Int? = { _ in nil }) throws -> MarkerJudgement {
  guard var selection = read.selection, let readStart = read.start, let readEnd = read.end else {
    return MarkerJudgement(check: read.absent ? .mismatch : .unread, at: read.absent ? .absent : nil)
  }
  // An edge read outside the field, by the order (past an end, or at its place where its element is another's), is
  // never the field's by its place alone (the final check of 4892f8aa..71eac3cc: a caret that landed at the end of the
  // field above, or at the start of the one after, confirmed as the editor's): only where the field itself reports, in
  // the same batch, that it is focused and holds a selection reaching that end (`reaches`: its AXSelectedTextRange's
  // edge there, placed in its value's units with one place only), collapsed for a caret. Then the edge stands for the
  // field's own end marker there.
  let caret = CFEqual(start, end)
  func own(_ edge: CFTypeRef) throws -> CFTypeRef? {
    if try field.inside(edge) { return edge }
    guard let ends = field.ends, let place = try field.endPlace(edge), read.focused == true, let range = read.range,
          !caret || range.length == 0, try reaches(range, place) else { return nil }
    return place == .start ? ends.start : ends.end
  }
  guard let s = try own(readStart) else { return MarkerJudgement(check: .mismatch, at: .start) }
  guard let e = try own(readEnd) else { return MarkerJudgement(check: .mismatch, at: .end) }
  if !CFEqual(s, readStart) || !CFEqual(e, readEnd), let held = field.symbols.create(s, e) { selection = held }
  var text: String?
  if let expected {
    text = try field.text(selection)
    guard sameUnits(text, expected) else { return MarkerJudgement(check: .mismatch, text: text, at: .text) }
  }
  if CFEqual(s, start), CFEqual(e, end) { return MarkerJudgement(check: .confirmed, by: .identity, text: text) }
  func elsewhere(_ at: MarkerMismatch) -> MarkerJudgement { MarkerJudgement(check: .mismatch, text: text, elsewhere: true, at: at) }
  guard try field.samePlace(s, start) == true else { return elsewhere(.start) }
  guard try field.samePlace(e, end) == true else { return elsewhere(.end) }
  func offBy(_ edge: CFTypeRef, written: CFTypeRef, _ line: CFTypeRef?, _ at: MarkerMismatch) throws -> MarkerJudgement {
    func place(_ marker: CFTypeRef?) throws -> Int { try marker.flatMap { try offset($0) } ?? -1 }
    func span(_ range: CFTypeRef?) throws -> [Int] { [try place(range.flatMap(field.symbols.start)), try place(range.flatMap(field.symbols.end))] }
    var judgement = elsewhere(at)
    judgement.lineSeen = MarkerLineSeen(edge: try place(edge), own: try span(try field.lineRange(edge)), written: try span(try field.lineRange(written)),
                                        want: try span(line))
    return judgement
  }
  if startBeside { guard let startLine, try field.onLine(s, startLine) else { return try offBy(s, written: start, startLine, .startLine) } }
  if endBeside { guard let endLine, try field.onLine(e, endLine) else { return try offBy(e, written: end, endLine, .endLine) } }
  return MarkerJudgement(check: .confirmed, by: startBeside || endBeside ? .zeroLine : .zero, text: text)
}

/// The marker route's read-back: `read` every `selectReadbackIntervalMs` for at most `selectReadbackWindowMs` until a
/// read is confirmed, as #214's `awaitSelection` reads (an app applies the write in its own time: Chromium's first read
/// still shows the old selection). A read that judges nothing ends it early after `selectReadbackUnreadReads` in a row
/// with none mismatched. -> the judgement (the last mismatch's when no read confirmed and one mismatched), the last read,
/// the reads and their time. Throws `MarkerFieldClosed` the moment the field classifies closed.
func awaitMarkerSelection(judge: (MarkerSelectionRead) throws -> MarkerJudgement, read: () throws -> MarkerSelectionRead, now: () -> Double,
                          sleep: (Double) -> Void) throws -> (judgement: MarkerJudgement, last: MarkerSelectionRead, reads: Int, ms: Double) {
  let started = now()
  var reads = 0, unreadInARow = 0
  var mismatch: (MarkerJudgement, MarkerSelectionRead)?
  while true {
    let last = try read()
    reads += 1
    let judged = try judge(last)
    let elapsed = now() - started
    if judged.check == .confirmed { return (judged, last, reads, elapsed) }
    if judged.check == .mismatch { mismatch = (judged, last); unreadInARow = 0 } else { unreadInARow += 1 }
    if elapsed >= selectReadbackWindowMs || (mismatch == nil && unreadInARow >= selectReadbackUnreadReads) {
      if let mismatch { return (mismatch.0, mismatch.1, reads, elapsed) }
      return (judged, last, reads, elapsed)
    }
    sleep(min(selectReadbackIntervalMs, selectReadbackWindowMs - elapsed))
  }
}

// MARK: the route, end to end

/// The marker route's record (the read-back record's `markers`): offsets in the field's marker text, how each edge was
/// built, how the read-back confirmed, and the route's counts and time. Never a marker, never a text.
struct MarkerSelectRecord: Equatable {
  var start: Int
  var end: Int
  var startBuilt: MarkerEdgeKind?
  var endBuilt: MarkerEdgeKind?
  var beside: (start: Bool, end: Bool)
  var confirmedBy: MarkerConfirmation?
  var caretBy: MarkerConfirmation?
  var probes = 0
  var steps = 0
  var calls = 0
  var buildMs: Double = 0
  /// Markers the order put at an end's place, held inside or outside by their element (`MarkerField.side`).
  var ties = (inside: 0, outside: 0)
  /// Why the route built nothing, where it did not.
  var miss: MarkerBuildMiss?
  /// The read-back's check the last mismatched read failed, where none confirmed (the text's read-back, or the caret's).
  var mismatchAt: MarkerMismatch?
  /// Where that check was an edge's line: what was read there.
  var lineSeen: MarkerLineSeen?

  static func == (a: MarkerSelectRecord, b: MarkerSelectRecord) -> Bool {
    a.start == b.start && a.end == b.end && a.startBuilt == b.startBuilt && a.endBuilt == b.endBuilt && a.beside == b.beside
      && a.confirmedBy == b.confirmedBy && a.caretBy == b.caretBy && a.probes == b.probes && a.steps == b.steps && a.calls == b.calls && a.buildMs == b.buildMs
      && a.ties == b.ties && a.miss == b.miss && a.mismatchAt == b.mismatchAt && a.lineSeen == b.lineSeen
  }

  var wire: [String: Any] {
    var wire: [String: Any] = ["start": start, "end": end, "beside": ["start": beside.start, "end": beside.end], "probes": probes, "steps": steps,
                               "calls": calls, "buildMs": (buildMs * 10).rounded() / 10]
    if let startBuilt { wire["startBuilt"] = startBuilt.rawValue }
    if let endBuilt { wire["endBuilt"] = endBuilt.rawValue }
    if let confirmedBy { wire["confirmedBy"] = confirmedBy.rawValue }
    if let caretBy { wire["caretBy"] = caretBy.rawValue }
    if let miss { wire["miss"] = miss.wire }
    if let mismatchAt { wire["mismatchAt"] = mismatchAt.rawValue }
    if let lineSeen { wire["lineSeen"] = lineSeen.wire }
    if ties != (0, 0) { wire["ties"] = ["inside": ties.inside, "outside": ties.outside] }
    return wire
  }
}

/// Why the route built nothing (the record's `miss`): the field's marker text was not the plan's, or its range could not
/// be read, or its markers did not come back in order (`field`); a walk or search ran past its bound (`bound`); the start or the end could not
/// be built (`start`, `end`); no range of the two, or no text of it, was read (`range`); its text was not the plan's
/// (`text`).
enum MarkerBuildMiss: Equatable {
  case field, bound, start, end, range
  /// With the built range's and the plan's text lengths.
  case text(built: Int, wanted: Int)

  var wire: Any {
    switch self {
    case .field: return "field"
    case .bound: return "bound"
    case .start: return "start"
    case .end: return "end"
    case .range: return "range"
    case let .text(built, wanted): return ["text": ["built": built, "wanted": wanted]]
    }
  }
}

/// What the route ended with (`runMarkerRoute`).
enum MarkerRouteOutcome {
  /// Nothing was written: an edge could not be built within the bounds, or the built range did not hold the match's text.
  case unbuilt(MarkerSelectRecord)
  /// The write was refused: nothing selected.
  case writeRefused(MarkerSelectRecord)
  /// Written and read back. `caretStep`: the text read back confirmed and the caret written after it did not.
  /// `changed`: the read back confirmed, but the field's text was then no longer the text planned in (a mismatch).
  case answered(check: SelectionCheck, record: MarkerSelectRecord, judgement: MarkerJudgement, last: MarkerSelectionRead, reads: Int, ms: Double,
                caretStep: Bool, changed: Bool = false)
}

/// The marker route after the focus (`MarkerPlan` made before it): the field's own range and marker text read again (a
/// field whose marker text changed is not built), its markers' order shown (`establishOrder`), the edges built (`buildMarkers`), the range
/// written as AXSelectedTextMarkerRange (`write`, classified just before it), then read back; for a caret, the collapsed
/// range at the start or the end written after the text confirmed and read back at its place. Once confirmed, the
/// field's text is held to the text planned in (`stillPlanned`), and then the range the confirming read gave is handed
/// to type_text (`handOff`, #359's `typingExpectation`), never one read after it: a range read later can be a late
/// click's (the final check of 4892f8aa..71eac3cc). Throws `MarkerFieldClosed` the moment the field classifies closed,
/// whatever the step, with no marker call after it.
func runMarkerRoute(_ plan: MarkerPlan, type: TextSelectionType, field: MarkerField, write: (CFTypeRef) throws -> AXError, now: () -> Double,
                    sleep: (Double) -> Void, stillPlanned: () throws -> Bool = { true }, handOff: (NSRange) -> Void = { _ in }) throws -> MarkerRouteOutcome {
  let started = now()
  var record = MarkerSelectRecord(start: plan.start, end: plan.end, beside: (plan.startBeside, plan.endBeside))
  func finish() -> MarkerSelectRecord { record.calls = field.calls; record.ties = field.ties; return record }
  guard let fieldRange = try field.fieldRange(), let text = try field.text(fieldRange), Array(text.utf16) == plan.marker,
        try field.establishOrder(), let locator = try MarkerLocator(field: field, count: plan.marker.count) else {
    record.buildMs = now() - started
    record.miss = .field
    return .unbuilt(finish())
  }
  let built: BuiltMarkers?
  var miss: MarkerBuildMiss?
  do { built = try buildMarkers(plan, locator: locator, miss: &miss) } catch is MarkerNotLocated { built = nil; miss = .bound }
  record.miss = built == nil ? miss : nil
  record.probes = locator.probes
  record.steps = locator.steps
  record.buildMs = now() - started
  guard let built else { return .unbuilt(finish()) }
  record.startBuilt = built.startKind
  record.endBuilt = built.endKind
  guard let written = try field.write({ try write(built.range) }) else { throw MarkerFieldClosed() }
  guard written == .success else { return .writeRefused(finish()) }
  // A range the field reports reaches one of its ends where that edge, placed in the value's units by the field's own
  // range-space text (the focused check of 07890642: Chromium's range counts no image, so `A<img>B` reads 2 at its
  // end where its marker text counts 3 and its value 4), has one place only, and it is that end. Placed once per edge.
  var placed: [Int: Int?] = [:]
  func reaches(_ range: NSRange, _ end: MarkerField.FieldEnd) throws -> Bool {
    let k = end == .start ? range.location : range.location + range.length
    if placed[k] == nil { placed[k] = .some(try uniqueValuePlace(k, value: plan.value, read: { try field.rangedString($0) })) }
    return placed[k]! == (end == .start ? 0 : plan.value.count)
  }
  var result = try awaitMarkerSelection(judge: {
    try judgeMarkerRead($0, start: built.start, end: built.end, expected: built.text, startBeside: plan.startBeside, endBeside: plan.endBeside,
                        startLine: built.startLine, endLine: built.endLine, field: field, reaches: reaches,
                        offset: { try locator.fieldOffset($0) })
  }, read: { try markerSelectionRead(field) }, now: now, sleep: sleep)
  record.confirmedBy = result.judgement.by
  record.mismatchAt = result.judgement.check == .confirmed ? nil : result.judgement.at
  record.lineSeen = result.judgement.check == .confirmed ? nil : result.judgement.lineSeen
  func answered(_ judgement: MarkerJudgement, last: MarkerSelectionRead, reads: Int, ms: Double, caretStep: Bool) throws -> MarkerRouteOutcome {
    var changed = false
    if judgement.check == .confirmed { if try stillPlanned() { handOff(typingExpectation(last.range)) } else { changed = true } }
    return .answered(check: judgement.check == .confirmed && !changed ? .confirmed : .mismatch, record: finish(), judgement: judgement, last: last,
                     reads: reads, ms: ms, caretStep: caretStep, changed: changed)
  }
  guard type != .text, result.judgement.check == .confirmed else {
    return try answered(result.judgement, last: result.last, reads: result.reads, ms: result.ms, caretStep: false)
  }
  // The caret, at the text's start or end, after the text read back right.
  let caret = type == .cursorBefore ? built.start : built.end
  let beside = type == .cursorBefore ? plan.startBeside : plan.endBeside
  let line = type == .cursorBefore ? built.startLine : built.endLine
  guard let collapsed = field.symbols.create(caret, caret) else { return .writeRefused(finish()) }
  guard let caretWritten = try field.write({ try write(collapsed) }) else { throw MarkerFieldClosed() }
  guard caretWritten == .success else { return .writeRefused(finish()) }
  let caretResult = try awaitMarkerSelection(judge: {
    try judgeMarkerRead($0, start: caret, end: caret, expected: nil, startBeside: beside, endBeside: beside, startLine: line, endLine: line, field: field,
                        reaches: reaches, offset: { try locator.fieldOffset($0) })
  }, read: { try markerSelectionRead(field) }, now: now, sleep: sleep)
  record.caretBy = caretResult.judgement.by
  record.mismatchAt = caretResult.judgement.check == .confirmed ? nil : caretResult.judgement.at
  record.lineSeen = caretResult.judgement.check == .confirmed ? nil : caretResult.judgement.lineSeen
  result = (caretResult.judgement, caretResult.last, result.reads + caretResult.reads, result.ms + caretResult.ms)
  return try answered(result.judgement, last: result.last, reads: result.reads, ms: result.ms, caretStep: caretResult.judgement.check != .confirmed)
}

// MARK: the route's place in select_text

/// What the route planned before the focus, for `runMarkerRoute` after it.
struct MarkerRoute {
  var plan: MarkerPlan
  var symbols: SelectMarkerSymbols
  /// The field the plan read, closed for good once any of its classifications found it closed: the route asks it again.
  var field: MarkerField
}

/// Why a request stays on #214's range path (the read-back record's `rangeBecause`).
enum MarkerRouteAbsence: String, Equatable {
  /// The app's pages are Gecko's (Firefox), out of the route's scope, or the marker functions are not exported.
  case outOfScope
  /// The field's AXSelectedTextMarkerRange is not settable (AppKit text, among others).
  case noMarkers
  /// The field's marker text is its value: an input, a text area, AppKit text, a contenteditable of one plain paragraph.
  case plain
  /// The field gives no marker text, or the match could not be placed in it.
  case unplanned
  /// Planned, but after the focus an edge could not be built, or the field's marker text had changed.
  case unbuilt
}

/// #715's decision before the focus, from reads alone, each classified (#405): the route (a field of a Chromium app or a
/// WebKit page whose AXSelectedTextMarkerRange is settable (`settable`, read before: no value), whose marker text is not
/// its value, with the match placed in that text: `markerPlan` over the plain value, or for a Markdown match over the
/// attributed string its offsets count in), or why not. A Chromium end right before an inline object is refused here,
/// before anything is written or focused (`selectBeforeObjectRefused`), unless only a caret before the text is asked. A
/// field that classifies closed throws `selectTextSecure`.
func markerRoutePlan(engine: PageEngine, symbols: SelectMarkerSymbols?, settable: () -> Bool, field: () -> MarkerField?, found: TextMatch, plain: String?,
                     attributed: String?, type: TextSelectionType, refuseBeforeObject: () -> EngineError) throws -> (route: MarkerRoute?, absence: MarkerRouteAbsence?) {
  guard engine != .gecko, let symbols, let field = field() else { return (nil, .outOfScope) }
  guard settable() else { return (nil, .noMarkers) }
  do {
    guard let range = try field.fieldRange(), let text = try field.text(range) else { return (nil, .unplanned) }
    let marker = Array(text.utf16)
    guard let plain, marker != Array(plain.utf16) else { return (nil, plain == nil ? .unplanned : .plain) }
    let source = found.markdown ? attributed : plain
    guard let source, var plan = markerPlan(found.range, source: Array(source.utf16), marker: marker, engine: engine) else { return (nil, .unplanned) }
    // A list item's marker, which WebKit's value does not show and its attributed string, where a match is found first,
    // does: the value's alignment says where they are, since a range from an item's start shows its marker (run
    // 50534641463: every request at an item's first character found in the attributed string built nothing).
    if found.markdown, !plan.startAfter, plan.listMarker == 0, let listed = markerAlignment(source: Array(plain.utf16), marker: marker, engine: engine) {
      plan.listMarker = listed.passed.first { $0.upperBound == plan.start }?.count ?? 0
    }
    if engine == .chromium, plan.beforeObject, type != .cursorBefore { throw refuseBeforeObject() }
    plan.value = Array(plain.utf16)
    return (MarkerRoute(plan: plan, symbols: symbols, field: field), nil)
  } catch is MarkerFieldClosed {
    throw selectTextSecure
  }
}

/// A range no field reads: type_text, holding the caret to it, types nothing (`typingExpectation`).
let selectionUnestablished = NSRange(location: NSNotFound, length: 0)

/// The range a type_text right after must find selected (#359's `selectionWritten`): the confirmed read's own
/// AXSelectedTextRange, else `selectionUnestablished`, so the typing guard holds closed (the high reviews of
/// 3a745f14..3eb958a7 and ..ce28b170: markers confirm a selection without the range, and a range read again later is no
/// longer the confirmed one: a late click's caret would be taken and typed at).
func typingExpectation(_ confirmed: NSRange?) -> NSRange { confirmed ?? selectionUnestablished }

/// #715's kept refusal: in a Chromium app's rich text, a selection ending right before an inline object (an image), or a
/// caret right after such text: no marker holds that place (the spike: ProseMirror's atom image read back past it), so
/// nothing is selected. The fallback #214's gate `select-text-fallback` measured for it, a click and a character at a
/// time (the line's end does not end there: shift+Command+Right runs past the image), with the check before typing; none
/// where `reach` puts it out of reach (a Chrome page behind another window).
func selectBeforeObjectRefused(app: String, type: TextSelectionType, reach: FallbackReach = .inReach) -> EngineError {
  let what = type == .text ? "a selection cannot end there without taking the image with it, so typing over it could delete the image"
    : "a caret placed there lands past the image"
  let instead: String
  if reach == .browserBehind {
    instead = fallbackOutOfReach(app)
  } else if type == .text {
    instead = "Instead, click just before the text's first character, then press pressKey(\"shift+Right\") once per character, and check the selection (take a screenshot or call getAXState()) before typing over it."
  } else {
    instead = "Instead, click just before the text's first character, then press pressKey(\"Right\") once per character, and check where the caret is (take a screenshot or call getAXState()) before typing."
  }
  return EngineError(name: "selectionNotSettable", "Nothing was selected: the requested text ends right before an inline image in \(app)'s field, where \(what). \(instead)")
}

/// #715's answer when the marker route's read-back did not show the request (`runMarkerRoute`'s mismatch), of #214's
/// `selectUnconfirmed` family: the selection was written and accepted, but the field reports other text selected, the
/// requested text at another place (an edge on another line, past a paragraph's end), or no text for it. A caret is
/// placed only after its text read back right (`caretStep`: it was the caret that did not show). `changed`: the field's
/// text changed between the plan and the confirmation.
func selectMarkersUnconfirmed(app: String, type: TextSelectionType, judgement: MarkerJudgement, caretStep: Bool, changed: Bool = false,
                              reach: FallbackReach = .inReach) -> EngineError {
  let remedy = "Observe the app (take a screenshot or call getAXState()) before any retry, and never retry blindly. \(selectByKeys(type, app: app, reach: reach))"
  if caretStep {
    return EngineError(name: "selectUnconfirmed",
      "The caret could not be confirmed: the requested text read back selected in \(app)'s field, but the caret written \(type == .cursorBefore ? "before" : "after") it does not show where it was written, so typing now could go elsewhere. Do not type yet. \(remedy)")
  }
  var seen = ""
  if changed { seen = " The field's text changed while it was selected, so the selection may not hold the requested text." }
  else if judgement.elsewhere { seen = " The field reports the requested text selected, but not at its place: an edge of the selection is elsewhere, such as past the end of a paragraph." }
  else if let excerpt = selectionExcerpt(judgement.text) { seen = " The field reports \(excerpt) selected." }
  else if judgement.check == .mismatch { seen = " The field reports a selection elsewhere, or none." }
  let placing = type == .text ? "" : ", so no caret was placed beside it"
  return EngineError(name: "selectUnconfirmed",
    "The selection could not be confirmed: it was written to \(app)'s field and accepted, but the field does not report the requested text as selected\(placing), and typing now could replace other text.\(seen) Do not type over this selection. \(remedy)")
}

extension Engine {
  /// #715: the marker route after the focus (`runMarkerRoute`), with select_text's write (the cursor's hook, the post
  /// noted, the app marked acted on) and answers: ok when the field read back the request and its text is still the
  /// text the plan was made in (`unchanged`); `selectUnconfirmed` when it did not (never ok with a note: a field that
  /// answered markers and then shows none is not confirmed), or its text changed, and when the field classified closed
  /// after the write; `selectTextSecure` when it did before. Nil when the route built nothing (the caller's range path
  /// then runs, its record keeping the route's in `unbuilt`). The range type_text right after expects (#359) is the one
  /// the route hands off, from the read that confirmed (`typingExpectation`).
  func markerSelect(_ route: MarkerRoute, type: TextSelectionType, target: ElementTarget, app: ResolvedApp, appPid: pid_t,
                    guarding: InterventionGuard, context: ExecutionContext, reach: () -> FallbackReach, meta: inout InputMeta,
                    replanned: Bool = false, unchanged: () throws -> Bool = { true }, unbuilt: inout MarkerSelectRecord?) throws -> Any? {
    let ax = AXOps.live
    let field = route.field
    var wrote = false
    // Once anything is written, the observation settles after it however the route ends (the high review's item 8).
    defer { if wrote { context.connection.markActed(app) } }
    let outcome: MarkerRouteOutcome
    do {
      outcome = try runMarkerRoute(route.plan, type: type, field: field, write: { range in
        try guarding.checkInFlight()
        var written = AXError.failure
        cursor.afterElementAction(connection: context.connection.id, app: app.key, element: target.element, storedFrame: target.entry.frame) {
          meta.posting { written = ax.write(target.element, selectedTextMarkerRangeAttribute, range); return true }
          return written == .success
        }
        wrote = true
        return written
      }, now: ax.now, sleep: ax.sleep, stillPlanned: unchanged, handOff: { clickOrdering.selectionWritten(pid: appPid, range: $0) })
    } catch is MarkerFieldClosed {
      if wrote { throw selectClosedAfterWrite(app: app.displayName) }
      throw selectTextSecure
    }
    switch outcome {
    case .unbuilt(let record): unbuilt = record; return nil
    case .writeRefused(let record):
      meta.selectReadback = SelectReadbackRecord(written: nil, check: .unread, reads: 0, ms: 0, lastRange: nil, markers: record, replanned: replanned)
      throw EngineError(name: "actionFailed", "The element did not accept the text selection.")
    case let .answered(check, record, judgement, last, reads, ms, caretStep, changed):
      meta.selectReadback = SelectReadbackRecord(written: nil, check: check, reads: reads, ms: ms, lastRange: last.range, markers: record, replanned: replanned)
      // The field's text read once more (the high review of 3a745f14..3eb958a7, in `runMarkerRoute`): its accessibility
      // can show a render the focus caused only after select_text read it again, and a render that moved a Chromium block
      // break shows the same marker text, so a selection its own reads confirm is held to the text it was planned in.
      if changed {
        meta.selectReadback?.changedAfter = true
        throw selectMarkersUnconfirmed(app: app.displayName, type: type, judgement: judgement, caretStep: false, changed: true, reach: reach())
      }
      guard check == .confirmed else {
        throw selectMarkersUnconfirmed(app: app.displayName, type: type, judgement: judgement, caretStep: caretStep, reach: reach())
      }
      return ["meta": meta.wire]
    }
  }
}

// MARK: #719: type_text's read-back in Safari's rich text

/// #719: the field's selection by its own text markers, for type_text's read-back in Safari's rich text (ruling 1708's
/// narrowing of ruling 824, extended to type_text's snapshot): its marker text, and the offsets in it of its
/// AXSelectedTextMarkerRange's edges, each held inside the field before the text up to it is read, its length the
/// offset. The AXSelectedTextRange read in the same batch as the selected markers holds them to the selection the caller
/// read before (`range`, `held` here): another is a selection that moved between the two reads (`moved`, whatever else the batch
/// gave: the review of 44a4352c..ee8b71a1, item 1, and its re-review, item 1), and one not read leaves them unverified
/// (`unread`). Every call goes through `field` (`MarkerField`: classified just before it, closed for good at the first
/// closed classification); no marker leaves this function. `plain` where the marker text is the value itself (a plain
/// field, whose range counts its value's units), and no selection is read; `unread` where the field's own range or
/// text, the markers' order, the selection or its range is not read, or an edge lies outside the field. Throws
/// `MarkerFieldClosed` the moment the field classifies closed.
func markerSelectionOffsets(_ field: MarkerField, value: [UInt16], range held: NSRange) throws -> MarkerSelectionOffsets {
  guard let range = try field.fieldRange(), let text = try field.text(range) else { return .unread }
  let marker = Array(text.utf16)
  guard marker != value else { return .plain }
  guard try field.establishOrder(), let ends = field.ends else { return .unread }
  let read = try markerSelectionRead(field)
  guard let selected = read.range else { return .unread }
  guard selected == held else { return .moved }
  func offset(_ edge: CFTypeRef) throws -> Int? {
    CFEqual(edge, ends.start) ? 0 : try field.text(from: ends.start, to: edge)?.utf16.count
  }
  guard let s = read.start, let e = read.end, let a = try offset(s), let b = try offset(e), a <= b, b <= marker.count else { return .unread }
  return .offsets(marker: marker, start: a, end: b)
}

/// #719: the field's selection in its marker text (`markerSelectionOffsets`).
enum MarkerSelectionOffsets: Equatable {
  case offsets(marker: [UInt16], start: Int, end: Int)
  case plain
  case unread
  /// The range read with the selected markers was not the caller's: the selection moved between the two reads.
  case moved
}
