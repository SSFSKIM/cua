import Foundation

// #716: type_text's read-back where the field counts its selected range in other units than its value (the native
// engine spec's Decision Log, the #716 entry). The expected value is the snapshot's value with its selected range
// replaced by the typed text (TypeReadback.swift), but Chromium's rich text (any contenteditable, ProseMirror's editor
// among them) shows a line break in AXValue between blocks, and two for an inline image, where its AXSelectedTextRange
// and AXStringForRange count nothing (#214's root cause): past the first block the range replaced the wrong units, and
// text typed exactly answered typeUnconfirmed. So the snapshot places the range in the value's units first, by #214's
// alignment of the value with the range space's own text (`alignedOffsets`), each read of it classified just before
// (#405). An edge of the range at a gap the range space does not count (a block break, an image) has more than one
// place in the value, the gap's either side or inside it, and nothing the field reports tells which: each is a
// candidate, and the field must read one of them exactly, and one no wrong result could read as well
// (`readbackCollidingCandidates`). Where the range space reads the value's own units (inputs, text areas, AppKit text,
// Chromium's first block), nothing changes. Safari's rich text reads its value's units in AXStringForRange but counts
// its range as its text markers do (one break per block where its value shows two), which nothing type_text may read
// tells (ruling 1ea561bc:824 binds its marker route): the range is the value's, and a mismatch past a gap that reads as
// the text typed a little later says the place could not be checked (`readbackTypedLater`, `selectionUnplaced`).

/// Where the snapshot's selected range lies in the value's units.
enum ReadbackPlacement: Equatable {
  /// The range space reads the value's own units through the gap at the range's end and one past it, or there is no
  /// gap before it to differ by (not read): the range is the value's, as before #716.
  case same
  /// Placed in the value's units: every value range the selected range can be, the first being the one where each edge
  /// lies as early as it can.
  case placed([NSRange])
  /// The range space differs from the value but the range could not be placed in it (an alignment that failed, an edge
  /// with no place, more places than `typeReadbackPlacements`): no read confirms, since the range in the value's units
  /// is not known, and the answer says so (`selectionUnplaced`).
  case unplaced
  /// #719: placed in the value's units by the field's own text markers (Safari's rich text, a plain request's only:
  /// `readbackMarkerPlacement`), the value range its selection is, as `placed`, with the value units a typed Return
  /// shows (`returnUnits`: its new block's breaks, as the field shows its own: `readbackMarkerReturnWidth`) and what lies
  /// at the selection's edges that the value cannot show (`ReadbackMarkerBoundary`, `readbackMarkerUnobservable`).
  case marked([NSRange], returnWidth: Int, boundary: ReadbackMarkerBoundary)

  /// The value ranges the expected values are built from: `range` itself unless placed (an unplaced range's then
  /// confirms nothing).
  func ranges(_ range: NSRange) -> [NSRange] {
    switch self {
    case .placed(let ranges), .marked(let ranges, _, _): return ranges
    case .same, .unplaced: return [range]
    }
  }

  var mapped: Bool {
    switch self {
    case .placed, .marked: return true
    case .same, .unplaced: return false
    }
  }

  /// The value units a typed Return shows: one break, or #719's marked placement's width for it.
  var returnUnits: [UInt16] {
    if case .marked(_, let width, _) = self { return [UInt16](repeating: 0x0A, count: width) }
    return [0x0A]
  }
}

/// The places in the value that range-space offset `k` can be (#716), by the alignment of a prefix of `value` with the
/// range space's text from its start (`alignedOffsets`, whose map covers that prefix): every place between the last value
/// unit paired before `k` and the first paired at or after it, the units between being gap units the range space leaves
/// out; where it shows part of that gap, only the places that leave as many of the gap's units before and after as the
/// range space shows there. Where no unit at or after `k` is paired, `k` is placed only when the range space ended
/// (`rangedEnded`) and the value holds nothing more but gap units. Nil where `k` cannot be placed.
func readbackOffsets(_ k: Int, alignment: RangeSpaceAlignment, value: [UInt16], rangedCount: Int, rangedEnded: Bool) -> ClosedRange<Int>? {
  var low = -1, lowMapped = -1
  var high: Int?, highMapped = rangedCount
  for (i, paired) in alignment.map.enumerated() {
    guard let paired else { continue }
    if paired < k { low = i; lowMapped = paired } else { high = i; highMapped = paired; break }
  }
  let upper: Int
  if let high {
    upper = high
  } else {
    guard rangedEnded, k <= rangedCount, low + 1 <= value.count, value[(low + 1)...].allSatisfy(isGapUnit) else { return nil }
    upper = value.count
  }
  let shownBefore = k - (lowMapped + 1), shownAfter = highMapped - k
  guard shownBefore >= 0, shownAfter >= 0 else { return nil }
  let first = low + 1 + shownBefore, last = upper - shownAfter
  return first <= last ? first...last : nil
}

/// The most value ranges a placement keeps (#716), each an expected value the poll compares: past it the range is
/// `unplaced`. A caret beside a run of empty blocks or images has a place on each side of every gap unit in it, and a
/// selection a pair of them.
let typeReadbackPlacements = 16

/// Whether `value` holds a gap unit (`isGapUnit`) before `range`'s end or right at it: only there can a range space
/// that leaves gaps out count other offsets than the value (#716).
func readbackRangeNearGap(value: [UInt16], range: NSRange) -> Bool {
  let end = range.location + range.length
  guard range.location >= 0, range.length >= 0, end <= value.count else { return false }
  return value[0..<min(value.count, end + 1)].contains(where: isGapUnit)
}

/// Of the expected values, the one a mismatch's excerpt shows (#716): the one that reads like `actual` longest from
/// either end, the first of equals.
func readbackClosest(_ expecteds: [String], to actual: String) -> String {
  let a = Array(actual.utf16)
  func likeness(_ e: String) -> Int {
    let u = Array(e.utf16)
    var head = 0
    while head < u.count, head < a.count, u[head] == a[head] { head += 1 }
    var tail = 0
    while tail < u.count - head, tail < a.count - head, u[u.count - 1 - tail] == a[a.count - 1 - tail] { tail += 1 }
    return head + tail
  }
  return expecteds.max { likeness($0) < likeness($1) } ?? ""
}

/// The snapshot's selected `range` (range-space units, as AXSelectedTextRange reads) placed in `value`'s units (#716).
/// Not read, `same`, where the value holds no gap unit (`isGapUnit`) before the range's end or right at it: there both
/// spaces count alike. Otherwise the range space is read from its start through its gap at the range's end and one unit
/// past it (`read`, AXStringForRange): through the range's end and as many units as the longest gap from the value's
/// unit there on, and one more, since the range space shows no gap longer than the value's (and one more again, a read
/// that ends inside a surrogate pair dropping its cut unit); where the element refuses
/// that far, as Chromium does past its ranges' end, the longest prefix it gives from the range's end on, which it must
/// hold. `same` where it reads the value's own units that far, or gives nothing up to the range's end. Else the value,
/// up to as many text units as the range space read and the gap after them, is aligned with it, and each edge placed
/// (`readbackOffsets`): a caret at each place its offset can be, a selection from each place of its start to each later
/// place of its end. `unplaced` where the text differs, an edge cannot be placed, or the places outnumber
/// `typeReadbackPlacements`. `read` throws when the field classifies closed before a read, which ends the snapshot.
func readbackPlacement(value: [UInt16], range: NSRange, read: (NSRange) throws -> String?) rethrows -> ReadbackPlacement {
  let start = range.location, end = range.location + range.length
  guard readbackRangeNearGap(value: value, range: range) else { return .same }
  // A gap read only in part could look paired (#214's `placedMatch` reads through the whole of it). The range space's
  // gap at its offset `end` lies in the value at `end` or later, as its offsets count no more units than the value's.
  var longest = 0, run = 0
  for unit in value[end...] {
    if isGapUnit(unit) { run += 1; longest = max(longest, run) } else { run = 0 }
  }
  // One unit more than needed, so that a read cut inside a surrogate pair, its cut unit dropped, still holds them all
  // (the review of e1bf37885..1adb05b77: a text area's emoji right after the needed units read as U+FFFD, unplaced).
  let need = end + longest + 1, asked = need + 1, span = min(value.count, need)
  var text = try read(NSRange(location: 0, length: asked)), rangedEnded = false, cut = text != nil
  if text == nil {
    // Refused that far: the range space ends between the range's end, which it holds, and there (a caret at its end);
    // its end found by halving between the two, a few units apart. Nothing up to the range's end: as before. A range at
    // 0 holds the empty prefix (the review of 1adb05b77..ad247f632: a caret at the start of a second block after an
    // empty first one).
    let held: String?
    if end > 0 { held = try read(NSRange(location: 0, length: end)) } else { held = "" }
    guard let held else { return .same }
    var given = end, refused = asked
    text = held
    while refused - given > 1 {
      let middle = (given + refused) / 2
      if let longer = try read(NSRange(location: 0, length: middle)) { given = middle; text = longer } else { refused = middle }
    }
    if given == 0 { return .same }  // nothing read at all: as before (an empty reply the field gave is placed, below)
    rangedEnded = true
  }
  guard let text else { return .same }
  var ranged = Array(text.utf16)
  // A cut half only where the read reached the length asked (one that answers less, whole, keeps its last unit).
  if cut, ranged.count >= asked, let last = ranged.last, (0xD800...0xDBFF).contains(last) || last == 0xFFFD { ranged.removeLast() }
  if ranged.count >= span, Array(ranged[0..<span]) == Array(value[0..<span]) { return .same }
  // The value's prefix holding the range space's text units and the gap after them.
  let texts = ranged.filter { !isGapUnit($0) }.count
  var through = 0, seen = 0
  while through < value.count, seen < texts {
    if !isGapUnit(value[through]) { seen += 1 }
    through += 1
  }
  guard seen == texts else { return .unplaced }
  while through < value.count, isGapUnit(value[through]) { through += 1 }
  guard let alignment = alignedOffsets(value: Array(value[0..<through]), ranged: ranged) else { return .unplaced }
  let place = { (k: Int) in readbackOffsets(k, alignment: alignment, value: value, rangedCount: ranged.count, rangedEnded: rangedEnded) }
  guard let starts = place(start), let ends = range.length == 0 ? starts : place(end),
        starts.count <= typeReadbackPlacements, ends.count <= typeReadbackPlacements else { return .unplaced }
  var ranges: [NSRange] = []
  if range.length == 0 {
    ranges = starts.map { NSRange(location: $0, length: 0) }
  } else {
    for a in starts {
      for b in ends where a < b {
        ranges.append(NSRange(location: a, length: b - a))
        if ranges.count > typeReadbackPlacements { return .unplaced }
      }
    }
  }
  return ranges.isEmpty ? .unplaced : .placed(ranges)
}

/// The expected values (`expecteds`: `value` with each of `candidates` replaced by `typed`) that a wrong result reads as
/// well, so that a read of one confirms nothing (#716): another candidate's expected value with the run of gap units at
/// the typed text's start or end (a Return there) shorter, or longer, as a dropped or doubled Return makes it, or the
/// field partway through typing it. Two candidates differ only in the gap units at the range's edges, which the range
/// space leaves out, so only a candidate of another length can, and only where the typed text has gap units at an edge:
/// the text "X" and a Return over the paragraph "b" of "a", "b", "c" reads "a", "X", "", "c" where the break after "b"
/// was kept, and "a", "X", "c" where it was taken and the Return was typed, or where it was kept and the Return was
/// dropped. A caret's candidates are all one length, and none collides. Compared unit by unit, nothing copied (a
/// secret's units among them).
func readbackCollidingCandidates(_ expecteds: [[UInt16]], value: [UInt16], candidates: [NSRange], typed: [UInt16]) -> Set<Int> {
  guard candidates.count > 1, candidates.count == expecteds.count else { return [] }
  var lead = 0
  while lead < typed.count, isGapUnit(typed[lead]) { lead += 1 }
  var trail = 0
  if lead < typed.count { while isGapUnit(typed[typed.count - 1 - trail]) { trail += 1 } }  // all gaps: one run, the lead
  guard lead + trail > 0 else { return [] }
  var colliding = Set<Int>()
  outer: for i in expecteds.indices {
    for j in candidates.indices where j != i {
      // `i`'s value read as `j`'s with its edge runs `d` units longer in all (shorter where negative).
      let d = expecteds[i].count - expecteds[j].count
      guard d != 0 else { continue }
      let leads = d < 0 ? max(d, -lead)...0 : 0...(lead > 0 ? d : 0)
      for dl in leads {
        let dr = d - dl
        guard d < 0 ? (dr <= 0 && dr >= -trail) : (dr >= 0 && (trail > 0 || dr == 0)) else { continue }
        if readbackReadsAs(expecteds[i], value: value, range: candidates[j], typed: typed, lead: dl, trail: dr) {
          colliding.insert(i)
          continue outer
        }
      }
    }
  }
  return colliding
}

/// Whether `e` reads as `value` with `range` replaced by `typed`, the typed text's leading run of gap units `lead` units
/// longer (shorter where negative) and its trailing run `trail` units: unit by unit, nothing copied.
private func readbackReadsAs(_ e: [UInt16], value: [UInt16], range: NSRange, typed: [UInt16], lead: Int, trail: Int) -> Bool {
  let end = range.location + range.length
  guard range.location >= 0, range.length >= 0, end <= value.count, let first = typed.first, let last = typed.last else { return false }
  let bodyStart = max(0, -lead), bodyEnd = typed.count - max(0, -trail)
  guard bodyStart <= bodyEnd,
        e.count == range.location + max(0, lead) + (bodyEnd - bodyStart) + max(0, trail) + (value.count - end) else { return false }
  var k = 0
  func next(_ unit: UInt16) -> Bool {
    defer { k += 1 }
    return e[k] == unit
  }
  for i in 0..<range.location where !next(value[i]) { return false }
  for _ in 0..<max(0, lead) where !next(first) { return false }
  for i in bodyStart..<bodyEnd where !next(typed[i]) { return false }
  for _ in 0..<max(0, trail) where !next(last) { return false }
  for i in end..<value.count where !next(value[i]) { return false }
  return true
}

/// Whether `actual` is `before` with `typed` in place of some range other than `range`, and later than it at each edge
/// by no more than the gap units before that edge, and longer than it by no more than the gap units inside it (#716):
/// the text as typed, where a field whose range leaves out up to one unit per gap unit (Safari's rich text counts one
/// break per block where its value shows two) would have put it. Only where a run of two or more gap units (a block
/// break as WebKit's value shows it) lies before that place, and never for a field that reads as before (the review of
/// e1bf37885..1adb05b77: a dropped character read as itself typed over itself). Not a claim that the text is right:
/// only that the mismatch may be the units' alone.
func readbackTypedLater(before: [UInt16], actual: [UInt16], range: NSRange, typed: [UInt16]) -> Bool {
  let removed = before.count + typed.count - actual.count  // the replaced range's length in the value
  let end = range.location + range.length
  guard removed >= 0, range.location >= 0, range.length >= 0, end <= before.count, actual != before else { return false }
  var head = 0
  while head < before.count, head < actual.count, before[head] == actual[head] { head += 1 }
  var tail = 0
  while tail < before.count, tail < actual.count, before[before.count - 1 - tail] == actual[actual.count - 1 - tail] { tail += 1 }
  // `p`: where the typed text starts; its value before `p` and after it the same as before's.
  let low = max(range.location, actual.count - typed.count - tail), high = min(head, actual.count - typed.count)
  guard low <= high else { return false }
  var gaps = [Int](repeating: 0, count: before.count + 1)  // gap units before each offset
  var doubled = [Bool](repeating: false, count: before.count + 1)  // a run of two or more gap units before each offset
  for (i, unit) in before.enumerated() {
    gaps[i + 1] = gaps[i] + (isGapUnit(unit) ? 1 : 0)
    doubled[i + 1] = doubled[i] || (i > 0 && isGapUnit(unit) && isGapUnit(before[i - 1]))
  }
  for p in low...high {
    let q = p + removed
    // A caret stays a caret in either units (the review of 1adb05b77..ad247f632: a dropped Return borrowed a break).
    guard q >= end, q <= before.count, p != range.location || q != end, doubled[p], range.length > 0 || removed == 0,
          p - range.location <= gaps[p], removed - range.length >= 0, removed - range.length <= gaps[q] - gaps[p],
          typed.indices.allSatisfy({ actual[p + $0] == typed[$0] }) else { continue }
    return true
  }
  return false
}

/// The carets a placed range's field can read right after the text (#716): its range space counts the typed text's
/// characters, and a Return either as one unit (a hard break) or as none (a new block, as a block break counts none).
func readbackPlacedCarets(range: NSRange, typed: [UInt16]) -> [Int] {
  let breaks = typed.filter(isGapUnit).count
  return breaks == 0 ? [range.location + typed.count] : [range.location + typed.count, range.location + typed.count - breaks]
}

/// A field closed while the placement read it: the reason the snapshot answers.
struct ReadbackPlacementClosed: Error {
  let reason: TypeReadbackReason
}

// MARK: #719: Safari's rich text, placed by its text markers

/// #719: the marker units the value has nothing for at all, by #715's `markerAlignment` of the two: the list markers it
/// passed over and U+FFFC (an image the value shows nothing for).
func readbackMarkerDropped(_ alignment: MarkerAlignment, marker: [UInt16]) -> [Bool] {
  var dropped = [Bool](repeating: false, count: marker.count)
  for run in alignment.passed { for j in run where j < marker.count { dropped[j] = true } }
  for (j, unit) in marker.enumerated() where unit == 0xFFFC { dropped[j] = true }
  return dropped
}

/// #719: the value units a Return typed into the field shows, its new block's breaks as the field shows its own: two
/// where a run of breaks starting before marker offset `end` (the selection's end) shows more units in the value than in
/// the marker text (WebKit's paragraphs, two breaks each), else one, as #716's read-back took it. So wherever no such run
/// lies before the selection's end, which is where the value and the range count alike up to there and #716's read-back
/// could confirm, a Return is taken as it took it (no keep lost to a field whose blocks show one break each: a `<div>`
/// editor with a list), and past a doubled run as the field showed its own paragraphs (gate `type-rich`'s `returnTyped`
/// and `returnSel`, run 50686195573: confirmed with two). The units the value has nothing for (`readbackMarkerDropped`:
/// U+FFFC, a list marker) are no break (the third review of #719, item 1: an image at a block's edge counted as one).
func readbackMarkerReturnWidth(_ alignment: MarkerAlignment, value: [UInt16], marker: [UInt16], end: Int) -> Int {
  let dropped = readbackMarkerDropped(alignment, marker: marker)
  var valueOf = [Int?](repeating: nil, count: marker.count)  // each paired marker unit's value unit
  for (i, j) in alignment.map.enumerated() { if let j, j < marker.count { valueOf[j] = i } }
  var lastPaired = (marker: -1, value: -1)
  var j = 0
  while j < marker.count {
    if let i = valueOf[j] { lastPaired = (j, i); j += 1; continue }
    guard isGapUnit(marker[j]), !dropped[j] else { j += 1; continue }
    let runStart = j
    var breaks = 0
    while j < marker.count, valueOf[j] == nil, isGapUnit(marker[j]) || dropped[j] {
      if !dropped[j] { breaks += 1 }
      j += 1
    }
    guard runStart < end else { break }
    let valueEnd = j < marker.count ? valueOf[j] ?? value.count : value.count
    let shown = value[(lastPaired.value + 1)..<max(lastPaired.value + 1, valueEnd)].filter(isGapUnit).count
    if shown > breaks { return 2 }
  }
  return 1
}

/// #719: the places in `value` that offset `k` in the field's marker text can be, the value aligned with that text by
/// #715's `markerAlignment` (WebKit's: one break per block where the value shows two, U+FFFC for an image the value shows
/// nothing for, a list item's marker the value does not show). The marker units the value has nothing for at all
/// (`readbackMarkerDropped`) are taken out, and #716's `readbackOffsets` places `k` in what is left. An offset that
/// touches a character, with nothing but such units between, is that character's own place, one end of those places: a
/// selection's marker stands at a character, so one at the end of a block lies before its break and one at the next
/// block's start after it, where the value's two breaks would otherwise leave either side. One inside a run of breaks,
/// no character beside it, is bounded by the breaks' widths (`readbackBreakWidths`). Nil where it has no place.
func readbackMarkerOffsets(_ k: Int, alignment: MarkerAlignment, value: [UInt16], marker: [UInt16]) -> ClosedRange<Int>? {
  guard k >= 0, k <= marker.count, alignment.map.count == value.count else { return nil }
  let dropped = readbackMarkerDropped(alignment, marker: marker)
  var before = [Int](repeating: 0, count: marker.count + 1)  // the dropped units before each offset
  for j in marker.indices { before[j + 1] = before[j] + (dropped[j] ? 1 : 0) }
  var paired = [Bool](repeating: false, count: marker.count)
  for case let j? in alignment.map where j < marker.count { paired[j] = true }
  let kept = RangeSpaceAlignment(map: alignment.map.map { $0.map { $0 - before[$0] } }, ambiguous: [], owners: [:])
  let reduced = marker.indices.filter { !dropped[$0] }.map { marker[$0] }
  guard let places = readbackOffsets(k - before[k], alignment: kept, value: value, rangedCount: reduced.count, rangedEnded: true) else { return nil }
  var next = k
  while next < marker.count, dropped[next] { next += 1 }
  if next < marker.count, paired[next] { return places.upperBound...places.upperBound }
  var last = k
  while last > 0, dropped[last - 1] { last -= 1 }
  if last > 0, paired[last - 1] { return places.lowerBound...places.lowerBound }
  return readbackBreakWidths(k - before[k], kept: kept, value: value, reduced: reduced, places: places)
}

/// #719: an offset inside a run of breaks with no character beside it (`readbackMarkerOffsets`), `k` in the marker text
/// with the dropped units out (`reduced`), bounded by what each break can stand for: WebKit's marker text shows one break
/// per block where its value shows two, and a hard break one in each, so each of the run's marker breaks is one or two
/// value units, and the `j` before `k` of the run's `m` are between `j` and `2j` of its `v`, the rest between `m - j` and
/// `2(m - j)` (the review of 44a4352c..ee8b71a1, item 2: every place in the run let text typed into another empty block
/// confirm, and a selected block break collide with its own Return). One place only: a run all of one width (every
/// break doubled, or none) has one, and a mixed run, whose blocks and hard breaks are not told apart, has none, as a run
/// whose units are not all breaks or whose widths fall outside that (the re-review, item 4: a second empty block among
/// hard breaks lay within the bounds).
func readbackBreakWidths(_ k: Int, kept: RangeSpaceAlignment, value: [UInt16], reduced: [UInt16], places: ClosedRange<Int>) -> ClosedRange<Int>? {
  var low = -1, lowMapped = -1, upper = value.count, highMapped = reduced.count
  for (i, paired) in kept.map.enumerated() {
    guard let paired else { continue }
    if paired < k { low = i; lowMapped = paired } else { upper = i; highMapped = paired; break }
  }
  let m = highMapped - lowMapped - 1, v = upper - low - 1, j = k - lowMapped - 1
  guard m > 0, j >= 0, j <= m, m <= v, v <= 2 * m, reduced[(lowMapped + 1)..<highMapped].allSatisfy(isGapUnit),
        value[(low + 1)..<upper].allSatisfy(isGapUnit) else { return nil }
  let first = max(places.lowerBound, low + 1 + max(j, v - 2 * (m - j))), last = min(places.upperBound, low + 1 + min(2 * j, v - (m - j)))
  return first == last ? first...last : nil
}

/// #719: the field's selection, `start` to `end` in its marker text (`markerSelectionOffsets`), placed in `value`'s
/// units (`readbackMarkerOffsets`): each place of its start before each of its end, a caret's every place, at most
/// `typeReadbackPlacements`. Nil where the value does not align with the marker text, an edge has no place (a selection
/// of units the value shows nothing of, an image alone, has none: #719's high review, item 1), or the places outnumber the
/// bound: the read-back then keeps its range as before.
func readbackMarkerPlacement(value: [UInt16], marker: [UInt16], start: Int, end: Int) -> [NSRange]? {
  guard start >= 0, start <= end, end <= marker.count, let alignment = markerAlignment(source: value, marker: marker, engine: .other),
        let starts = readbackMarkerOffsets(start, alignment: alignment, value: value, marker: marker),
        let ends = start == end ? starts : readbackMarkerOffsets(end, alignment: alignment, value: value, marker: marker),
        starts.count <= typeReadbackPlacements, ends.count <= typeReadbackPlacements else { return nil }
  var ranges: [NSRange] = []
  if start == end {
    ranges = starts.map { NSRange(location: $0, length: 0) }
  } else {
    for a in starts {
      for b in ends where a < b {
        ranges.append(NSRange(location: a, length: b - a))
        if ranges.count > typeReadbackPlacements { return nil }
      }
    }
  }
  return ranges.isEmpty ? nil : ranges
}

/// #719: what lies at the edges of a selection placed by its markers that the field's reads after the typing cannot show,
/// so that a wrong result there reads as the right one does (#719's high review, items 1 and 2, and the collision search
/// of `TypeReadbackSafariMarkerTests`), found in the marker text (the pre-edit unit the markers delimit, where an image
/// is U+FFFC): an image in the selection or right after it, or right before it (AXValue shows nothing of an image, and
/// Safari's public AX range, where the caret is read, counts an inline image as nothing either: `type-rich` runs
/// 50735931300 and 50736702258, the caret read alike for text typed before an image and for text put past it; so
/// whether an image at the selection's edge was kept or taken, or the text went in on its far side, is not seen), and
/// a break or the field's end right after the selection (where a Return typed last can be a hard break the browser pads
/// with a placeholder `<br>`, which reads as a new paragraph's two breaks).
struct ReadbackMarkerBoundary: Equatable {
  var imageAtEdit = false
  var breakAfter = false
  /// An image right before the selection: taken with the typing, or the text put in before it, the value and the AX
  /// range's caret read as for the right text (the coordinator's image round on #719, after the live readings above).
  var imageBefore = false
}

/// #719: the boundary of the selection `start` to `end` in the field's marker text (`ReadbackMarkerBoundary`).
func readbackMarkerBoundary(marker: [UInt16], start: Int, end: Int) -> ReadbackMarkerBoundary {
  guard start >= 0, start <= end, end <= marker.count else { return ReadbackMarkerBoundary(imageAtEdit: true, breakAfter: true, imageBefore: true) }
  let after = end < marker.count ? marker[end] : nil
  return ReadbackMarkerBoundary(imageAtEdit: marker[start..<end].contains(0xFFFC) || after == 0xFFFC,
                                breakAfter: after.map { isGapUnit($0) && $0 != 0xFFFC } ?? true,
                                imageBefore: start > 0 && marker[start - 1] == 0xFFFC)
}

/// #719: whether text typed over a marked placement can read as the right result while it went in wrong, so that no read
/// may confirm it: an image at the selection's edge, in it or right after it (`imageAtEdit`) or right before it
/// (`imageBefore`: the image taken, or the text typed before it, reads as the right text, value and caret, as Safari's AX
/// range counts no image); a Return where a new paragraph shows one break, as a hard break does (the coordinator's
/// ruling on that class: a one-break width does not show what the Return made); a Return typed last before a break or
/// the field's end, which a hard break and its placeholder `<br>` read as. Each is refused only with a wrong landing
/// that reads as its right one (the collision search's witnesses). `returns`: whether the text holds a Return;
/// `endsInReturn`: whether its last key is one. Where the markers place nothing (a field whose marker text is its
/// value), main's read-back runs unchanged and none of this applies.
func readbackMarkerUnobservable(_ boundary: ReadbackMarkerBoundary, returnWidth: Int, returns: Bool, endsInReturn: Bool) -> Bool {
  boundary.imageAtEdit || boundary.imageBefore || (returns && returnWidth < 2) || (endsInReturn && boundary.breakAfter)
}

/// #719: the placement a confirmation of `typed` runs on. A marked one whose right result a wrong one can read as
/// (`readbackMarkerUnobservable`) stays marked, so that nothing confirms it, main's comparison and its placeholder line
/// included: no fallback re-confirms an edit the reads cannot tell (the coordinator's ruling on #719's high re-check).
/// Otherwise one whose expected value is the one main's read-back expects of the range as read (the text put in at that
/// range, a Return one break) is main's own reading: the read-back stays main's (`same`), its rules and its answers, so
/// no keep of main's is lost (#719's high review, item 3). Any other placement as it is, its confirmation held to the
/// caret.
func readbackMarkedOrMains(_ placement: ReadbackPlacement, before: String, range: NSRange, typed: [TypedUnit]) -> ReadbackPlacement {
  guard case .marked(let ranges, let width, let boundary) = placement, ranges.count == 1,
        !readbackMarkerUnobservable(boundary, returnWidth: width, returns: typed.contains { $0.text == [0x0D] },
                                    endsInReturn: typed.last?.text == [0x0D]),
        let ours = readbackExpected(before: before, range: ranges[0], typed: readbackInsertion(typed, returnUnits: placement.returnUnits)),
        let mains = readbackExpected(before: before, range: range, typed: readbackInsertion(typed)),
        ours.utf16.elementsEqual(mains.utf16) else { return placement }
  return .same
}

/// #719: what the snapshot keeps of the marker read (`markerSelectionOffsets`): the selection placed in `value`'s units
/// (`readbackMarkerPlacement`) with the units a typed Return shows (`readbackMarkerReturnWidth`) and its boundary
/// (`readbackMarkerBoundary`), or why not.
func readbackMarkerPlaced(_ offsets: MarkerSelectionOffsets, value: [UInt16]) -> ReadbackMarkerPlaced {
  switch offsets {
  case .plain: return .missed(.plain)
  case .unread: return .missed(.unread)
  case .moved: return .missed(.moved)
  case let .offsets(marker, start, end):
    guard let ranges = readbackMarkerPlacement(value: value, marker: marker, start: start, end: end),
          let alignment = markerAlignment(source: value, marker: marker, engine: .other) else {
      let inField = start >= 0 && start <= end && end <= marker.count
      let edge = inField ? readbackMarkerBoundary(marker: marker, start: start, end: end) : ReadbackMarkerBoundary()
      return .missed(edge.imageAtEdit || edge.imageBefore ? .image : .unaligned)
    }
    return .placed(ranges, returnWidth: readbackMarkerReturnWidth(alignment, value: value, marker: marker, end: end),
                   boundary: readbackMarkerBoundary(marker: marker, start: start, end: end))
  }
}
