import Foundation

// #716: type_text's read-back where the field counts its selected range in other units than its value (the native
// engine spec's Decision Log, the #716 entry). The expected value is the snapshot's value with its selected range
// replaced by the typed text (TypeReadback.swift), but Chromium's rich text (any contenteditable, ProseMirror's editor
// among them) shows a line break in AXValue between blocks, and two for an inline image, where its AXSelectedTextRange
// and AXStringForRange count nothing (#214's root cause): past the first block the range replaced the wrong units, and
// text typed exactly answered typeUnconfirmed. So the snapshot places the range in the value's units first, by #214's
// alignment of the value with the range space's own text (`rangeSpacePrefix`, `alignedOffsets`), each read of it
// classified just before (#405). An edge of the range at a gap the range space does not count (a block break, an image)
// has more than one place in the value, the gap's either side or inside it, and nothing the field reports tells which:
// each is a candidate, and the field must read one of them exactly. Where the range space reads the value's own units
// (inputs, text areas, AppKit text, Chromium's first block), nothing changes. Safari's rich text reads its value's units
// in AXStringForRange but counts its range in its text markers' (one break per block where its value shows two): it is
// not placed, and a mismatch past its first block says the place could not be checked (`selectionUnplaced`).

/// Where the snapshot's selected range lies in the value's units.
enum ReadbackPlacement: Equatable {
  /// The range space reads the value's own units up to one past the range, or there is no gap before it to differ by
  /// (not read): the range is the value's, as before #716.
  case same
  /// Placed in the value's units: every value range the selected range can be, the first being the one where each edge
  /// lies as early as it can.
  case placed([NSRange])
  /// The range space differs from the value but the range could not be placed in it: the range is taken as the value's,
  /// as before #716, so a mismatch may be the units' alone (`selectionUnplaced`).
  case unplaced

  /// The value ranges the expected value is built from: `range` itself unless placed.
  func ranges(_ range: NSRange) -> [NSRange] {
    if case .placed(let ranges) = self { return ranges }
    return [range]
  }

  var mapped: Bool {
    if case .placed = self { return true }
    return false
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
/// spaces count alike. Otherwise the range space is read from its start through the value's gap at the range's end and
/// one unit past it (`read`, AXStringForRange; where the element refuses that far, as Chromium does past its ranges'
/// end, the longest prefix it gives from the range's end on, which it must hold); `same` where it reads the value's own
/// units that far, or gives nothing up to the range's end. Else the
/// value, up to as many text units as the range space read and the gap after them, is aligned with it, and each edge
/// placed (`readbackOffsets`): a caret at each place its offset can be, a selection from each place of its start to each
/// later place of its end. `unplaced` where the text differs or an edge cannot be placed. `read` throws when the field
/// classifies closed before a read, which ends the snapshot.
func readbackPlacement(value: [UInt16], range: NSRange, read: (NSRange) throws -> String?) rethrows -> ReadbackPlacement {
  let start = range.location, end = range.location + range.length
  guard readbackRangeNearGap(value: value, range: range) else { return .same }
  // Through the whole gap at the range's end and one unit past it, as #214's `placedMatch` reads: a gap read only in
  // part could look paired. Else (the range space ending there, a caret at its end) the longest prefix.
  var past = end
  while past < value.count, isGapUnit(value[past]) { past += 1 }
  let asked = past + 1, span = min(value.count, asked)
  var text = try read(NSRange(location: 0, length: asked)), rangedEnded = false
  if text == nil {
    // Refused that far: the range space ends between the range's end, which it holds, and there (a caret at its end);
    // its end found by halving between the two, a few units apart. Nothing up to the range's end: as before.
    guard end > 0, let held = try read(NSRange(location: 0, length: end)) else { return .same }
    var given = end, refused = asked
    text = held
    while refused - given > 1 {
      let middle = (given + refused) / 2
      if let longer = try read(NSRange(location: 0, length: middle)) { given = middle; text = longer } else { refused = middle }
    }
    rangedEnded = true
  }
  guard let text else { return .same }
  let ranged = Array(text.utf16)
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
  guard let starts = place(start), let ends = range.length == 0 ? starts : place(end) else { return .unplaced }
  var ranges: [NSRange] = []
  if range.length == 0 {
    ranges = starts.map { NSRange(location: $0, length: 0) }
  } else {
    for a in starts { for b in ends where a < b { ranges.append(NSRange(location: a, length: b - a)) } }
  }
  return ranges.isEmpty ? .unplaced : .placed(ranges)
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
