import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// Spike for #521 (not for merge): does main still accept, and press, a control re-created in place whose label never
// verified it? Two paths: #305's re-created identity of a recorded hit (`recordedHitAtPoint`, on the verdict and in the
// element route's press gate `stalePointPressVerdict`), and #296's re-created match of the node at the point
// (`recreatedHandle` in the verdict). The scenes are synthetic trees read through the record's real decoder
// (`decodedLabels`), so a numeric (non-text) title slot enters at decode time as #519 records it.

/// A slot of one label part, at the screenshot or now.
private enum Slot: CaseIterable, CustomStringConvertible {
  case absent, open, delete, nonText, failed, null
  var text: String? { self == .open ? "Open" : self == .delete ? "Delete" : nil }
  var description: String {
    switch self {
    case .absent: return "-"
    case .open: return "Open"
    case .delete: return "Delete"
    case .nonText: return "num"
    case .failed: return "fail"
    case .null: return "null"
    }
  }
}

/// A fake accessibility element: what it reads now (`frame` nil once destroyed).
private final class El {
  let role: String
  var title: String?
  var desc: String?
  var frame: CGRect?
  var actions: [String] = []
  var unreadable: Set<StalePointLabelPart> = []
  var null: Set<StalePointLabelPart> = []
  /// #519: parts whose slot holds a value that is no text (a CFNumber AXTitle).
  var nonText: Set<StalePointLabelPart> = []
  weak var parent: El?
  var children: [El] = []

  init(_ role: String, _ frame: CGRect?, title: String? = nil, desc: String? = nil, actions: [String] = [], _ children: [El] = []) {
    self.role = role
    self.frame = frame
    self.title = title
    self.desc = desc
    self.actions = actions
    for child in children { add(child) }
  }

  func add(_ child: El) {
    child.parent = self
    children.append(child)
  }

  /// Sets a part from a slot.
  func set(_ part: StalePointLabelPart, _ slot: Slot) {
    unreadable.remove(part)
    null.remove(part)
    nonText.remove(part)
    switch slot {
    case .nonText: nonText.insert(part)
    case .failed: unreadable.insert(part)
    case .null: null.insert(part)
    default: break
    }
    if part == .title { title = slot.text } else if part == .description { desc = slot.text }
  }

  func destroy() {
    frame = nil
    title = nil
    desc = nil
    parent?.children.removeAll { $0 === self }
    parent = nil
  }
}

/// The live seam as `StalePointReads.live` answers: a non-text or failed slot reads none through `title`/`description`
/// (`liveLabel`), main's single read (`label`) answers `.text(nil)` for non-text and `.null` for kCFNull, and only the
/// strict read answers `.nonText`.
private var reads: StalePointReads<El> { StalePointReads<El>(
  role: { $0.frame == nil ? nil : $0.role }, frame: { $0.frame }, parent: { $0.parent }, children: { $0.frame == nil ? nil : $0.children },
  title: { $0.unreadable.union($0.null).union($0.nonText).contains(.title) ? nil : $0.title },
  description: { $0.unreadable.union($0.null).union($0.nonText).contains(.description) ? nil : $0.desc },
  value: { _ in nil }, editableAncestor: { _ in nil }, actions: { $0.frame == nil ? nil : $0.actions },
  label: { el, part in
    if el.unreadable.contains(part) { return .unreadable }
    if el.null.contains(part) { return stalePointLabelRead(kCFNull, .success) }
    if el.nonText.contains(part) { return stalePointLabelRead(nonTextLabelSlot, .success) }
    return .text(part == .title ? el.title : part == .description ? el.desc : nil)
  }, same: { $0 === $1 }, gone: { $0.frame == nil },
  strictLabel: { el, part in
    if el.unreadable.contains(part) { return .unreadable }
    if el.null.contains(part) { return stalePointStrictLabelRead(kCFNull, .success) }
    if el.nonText.contains(part) { return stalePointStrictLabelRead(nonTextLabelSlot, .success) }
    return .text(part == .title ? el.title : part == .description ? el.desc : nil)
  }) }

/// The reads an observation with a screenshot emits for `root`'s tree, labels decoded as the walk decodes them.
private func walked(_ root: El) -> [ScreenshotNodeRead<El>] {
  var out: [ScreenshotNodeRead<El>] = []
  var next = 0
  func walk(_ el: El, parent: Int?, depth: Int) {
    let number = next
    next += 1
    let labels = decodedLabels(role: el.role, title: el.title, description: el.desc, value: nil, null: el.null, failed: el.unreadable,
                               nonText: el.nonText)
    out.append(ScreenshotNodeRead(element: el, number: number, parent: parent, depth: depth, role: el.role, title: labels.title,
                                  description: labels.description, frame: el.frame, actions: el.actions, childCount: el.children.count,
                                  children: el.children, labelsUnread: labels.unread, labelsNull: labels.null,
                                  labelsNonText: labels.nonText, valueOpen: labels.valueOpen))
    for child in el.children { walk(child, parent: number, depth: depth + 1) }
  }
  walk(root, parent: nil, depth: 0)
  return out
}

private struct Record {
  let nodes: [ScreenshotNode<El>]
  let frameless: [ScreenshotNode<El>]
  let members: (El) -> Bool?
  init(_ root: El) {
    let reads = walked(root)
    let record = screenshotRecord(reads) { AnyHashable(ObjectIdentifier($0)) }
    (nodes, frameless) = (record.nodes, record.frameless)
    let complete = screenshotChildrenRecorded(reads) { ObjectIdentifier($0) }
    members = { complete[ObjectIdentifier($0)] }
  }
  func verdict(at point: CGPoint, hit: El?) -> StalePointVerdict<El> {
    stalePointVerdict(at: point, nodes: nodes, frameless: frameless, recorded: members, hit: hit, reads: reads)
  }
}

private let buttonFrame = CGRect(x: 100, y: 100, width: 40, height: 30)
private let point = CGPoint(x: 120, y: 115)

/// A scene: a window, a web area (or none: a native window), a bar holding the button; with `overGroup`, a deeper group
/// that survives over the button's point (#305's shape: the deepest recorded node there is the group, not the button).
/// `peer` adds another button elsewhere in the same region (a twin candidate for #431).
private struct Scene {
  let window = El("AXWindow", CGRect(x: 0, y: 0, width: 600, height: 400))
  let bar = El("AXGroup", CGRect(x: 0, y: 80, width: 600, height: 100))
  let button = El("AXButton", buttonFrame, actions: ["AXPress"])
  var group: El?
  init(web: Bool = true, overGroup: Bool, peer: El? = nil) {
    if web {
      let page = El("AXWebArea", CGRect(x: 0, y: 50, width: 600, height: 350))
      window.add(page)
      page.add(bar)
    } else {
      window.add(bar)
    }
    bar.add(button)
    if overGroup {
      let wrap = El("AXGroup", CGRect(x: 90, y: 90, width: 60, height: 50))
      let badge = El("AXGroup", buttonFrame)
      wrap.add(badge)
      bar.add(wrap)
      group = badge
    }
    if let peer { bar.add(peer) }
  }

  /// The button destroyed and another created at its frame, in its place, reading `title`/`desc` now.
  func recreate(title: Slot, desc: Slot) -> El {
    button.destroy()
    let again = El("AXButton", buttonFrame, actions: ["AXPress"])
    again.set(.title, title)
    again.set(.description, desc)
    bar.add(again)
    return again
  }
}

/// How the label compares under 1146's three-valued reads (strict reads, like with like): the first part either side
/// carries decides. `verified`: both texts, equal. `differ`: both texts, unequal. `unknown`: failed, non-text, or null on
/// one side only. `oneSided`: a text on one side, known absent on the other. `none`: known absent (or null both) on every part.
/// `unknownThenVerified`: unknown at a part, and a later part both texts and equal (main's encoding falls past the unknown
/// part to it); `unknown` covers the rest of the unknown shapes.
private enum Strict: String, CaseIterable { case verified, differ, unknown, unknownThenVerified, oneSided, none }

private func strictCompare(_ node: ScreenshotNode<El>, _ now: El) -> Strict {
  var sawUnknown = false
  for part in [StalePointLabelPart.title, .description] {
    switch stalePointLabelPair(node.strictLabel(part), reads.readStrictLabel(now, part)) {
    case .next: continue
    case .unknown:
      if sawUnknown { return .unknown }
      sawUnknown = true
    case let .texts(a, b):
      let (x, y) = (a.flatMap { $0.isEmpty ? nil : $0 }, b.flatMap { $0.isEmpty ? nil : $0 })
      if let x, let y { return x == y ? (sawUnknown ? .unknownThenVerified : .verified) : (sawUnknown ? .unknown : .differ) }
      if x == nil, y == nil { continue }
      return sawUnknown ? .unknown : .oneSided
    }
  }
  return sawUnknown ? .unknown : .none
}

final class Spike521UnverifiedReplacementTests: XCTestCase {
  /// The ticket's repro, #305's path: a deeper surviving group at the point, a unique button re-created in place, its
  /// recorded title non-text (numeric), no description, its live title absent. Main keeps it as `recordedHit`, and the
  /// element route's press gate accepts it: the replacement is pressed though no label verified it.
  func testRecordedHitAcceptsAnUnverifiedReplacement() {
    let scene = Scene(overGroup: true)
    scene.button.set(.title, .nonText)
    let record = Record(scene.window)
    XCTAssertTrue(deepestScreenshotNode(at: point, in: record.nodes)?.element === scene.group, "the deepest node is the group")
    let recordedButton = record.nodes.first { $0.element === scene.button }!
    XCTAssertEqual(recordedButton.label(.title), .text(nil), "main reads the numeric title as absent")
    XCTAssertEqual(recordedButton.strictLabel(.title), .nonText)
    XCTAssertTrue(recordedButton.regionCovered)
    let again = scene.recreate(title: .absent, desc: .absent)
    XCTAssertEqual(recordedHitAtPoint(again, at: point, windowShift: .zero, nodes: record.nodes, frameless: record.frameless,
                                      recorded: record.members, reads), .hit)
    let verdict = record.verdict(at: point, hit: again)
    XCTAssertEqual(verdict.reason, .recordedHit)
    XCTAssertEqual(verdict.recordedHitBy, .hit)
    XCTAssertFalse(verdict.refused)
    XCTAssertNil(stalePointOutcome(verdict, ms: 0, reads: reads).refusal, "the coordinate click is posted")
    let press = stalePointPressVerdict(again, verdict, reads: reads)
    XCTAssertEqual(press.reason, .recordedHit, "the element route's gate accepts the replacement")
    XCTAssertFalse(press.refused)
    XCTAssertEqual(strictCompare(recordedButton, again), .unknown, "and no label verified it")
  }

  /// #296's direct path: the deepest node at the point is the button itself. Main takes the replacement as the button
  /// re-created (`recreatedHandle`), keeps the point `sameElement`, and the press gate passes it as the node.
  func testDirectReCreatedMatchAcceptsAnUnverifiedReplacement() {
    let scene = Scene(overGroup: false)
    scene.button.set(.title, .nonText)
    let record = Record(scene.window)
    XCTAssertTrue(deepestScreenshotNode(at: point, in: record.nodes)?.element === scene.button)
    let again = scene.recreate(title: .absent, desc: .absent)
    let verdict = record.verdict(at: point, hit: again)
    XCTAssertEqual(verdict.reason, .sameElement)
    XCTAssertEqual(verdict.identity, .recreated)
    XCTAssertTrue(verdict.current === again)
    XCTAssertNil(stalePointOutcome(verdict, ms: 0, reads: reads).refusal)
    XCTAssertFalse(stalePointPressVerdict(again, verdict, reads: reads).refused)
  }

  /// What bounds the shape on main: #431's twin search. With the recorded label unknown (main: absent), every other
  /// button in the region agrees with it, so any second button refuses the match; a native window's own title-bar buttons
  /// (no title) are such peers. The shape needs the control unique by role in its region (a web area, or the window
  /// outside every web area), and the region recorded whole.
  func testATwinAnywhereInTheRegionRefusesItOnMain() {
    for (name, peer, web) in [("titled peer in the page", El("AXButton", CGRect(x: 300, y: 100, width: 60, height: 30), title: "Help"), true),
                              ("untitled peer in a native window", El("AXButton", CGRect(x: 8, y: 4, width: 14, height: 14), desc: "close button"), false)] {
      for overGroup in [true, false] {
        let scene = Scene(web: web, overGroup: overGroup, peer: peer)
        scene.button.set(.title, .nonText)
        let record = Record(scene.window)
        let again = scene.recreate(title: .absent, desc: .absent)
        let verdict = record.verdict(at: point, hit: again)
        XCTAssertTrue(verdict.refused, "\(name), overGroup \(overGroup): \(verdict.reason)")
      }
    }
    // A native window with no other button keeps, as in a page.
    for overGroup in [true, false] {
      let scene = Scene(web: false, overGroup: overGroup)
      scene.button.set(.title, .nonText)
      let record = Record(scene.window)
      let again = scene.recreate(title: .absent, desc: .absent)
      XCTAssertFalse(record.verdict(at: point, hit: again).refused, "native, unique, overGroup \(overGroup)")
    }
  }

  /// The matrix: every recorded (title, description) slot against every live one, on both paths, main's verdict and the
  /// press gate's, classified by `strictCompare`. Printed as a table; asserts that main never keeps `differ`, and counts
  /// main's keeps in the unverified classes.
  func testTheMatrixOfLabelShapes() {
    var table: [String: [Strict: (kept: Int, total: Int)]] = [:]
    var examples: [String: [String]] = [:]
    for overGroup in [true, false] {
      let path = overGroup ? "#305 recordedHit" : "#296 recreated"
      for rt in Slot.allCases { for rd in Slot.allCases { for nt in Slot.allCases { for nd in Slot.allCases {
        let scene = Scene(overGroup: overGroup)
        scene.button.set(.title, rt)
        scene.button.set(.description, rd)
        let record = Record(scene.window)
        let recordedButton = record.nodes.first { $0.element === scene.button }!
        let again = scene.recreate(title: nt, desc: nd)
        let verdict = record.verdict(at: point, hit: again)
        let press = stalePointPressVerdict(again, verdict, reads: reads)
        let kept = !verdict.refused && !press.refused
        if !verdict.refused {
          XCTAssertEqual(verdict.reason, overGroup ? .recordedHit : .sameElement, "\(path) \(rt)/\(rd) -> \(nt)/\(nd)")
        }
        let strict = strictCompare(recordedButton, again)
        var row = table[path, default: [:]]
        var cell = row[strict, default: (0, 0)]
        cell.total += 1
        if kept { cell.kept += 1 }
        row[strict] = cell
        table[path] = row
        if strict == .differ { XCTAssertFalse(kept, "\(path): main keeps a differing label \(rt)/\(rd) -> \(nt)/\(nd)") }
        if kept, strict != .verified, (examples["\(path) \(strict)"]?.count ?? 0) < 6 {
          examples["\(path) \(strict)", default: []].append("\(rt)/\(rd)->\(nt)/\(nd)")
        }
      } } } }
    }
    var lines = ["SPIKE521 matrix (title/description, recorded -> now; 6^4 = 1296 shapes per path): class kept/total"]
    for (path, row) in table.sorted(by: { $0.key < $1.key }) {
      lines.append("SPIKE521 \(path): " + Strict.allCases.map { "\($0.rawValue) \(row[$0]?.kept ?? 0)/\(row[$0]?.total ?? 0)" }.joined(separator: ", "))
    }
    for (key, list) in examples.sorted(by: { $0.key < $1.key }) { lines.append("SPIKE521 e.g. \(key): \(list.joined(separator: " "))") }
    print(lines.joined(separator: "\n"))
    for path in table.keys {
      XCTAssertGreaterThan(table[path]?[.unknown]?.kept ?? 0, 0, "\(path) keeps an unknown label")
      XCTAssertGreaterThan(table[path]?[.oneSided]?.kept ?? 0, 0, "\(path) keeps a one-sided label")
    }
  }

  /// Adjacent (not #521's two paths): #433's control beneath an inert layer is matched by the same `recreatedHandle`
  /// (`underlyingRefusal`). A transparent overlay group over the button, the hit on the overlay (Chromium's first answer,
  /// or a layer without pointer-events), the button re-created with the same unverified label: main keeps the point with
  /// the control beneath `recreated`, and the click passes through the layer to the replacement.
  func testTheControlBeneathAnInertLayerIsMatchedTheSameWay() {
    let scene = Scene(overGroup: false)
    scene.button.set(.title, .nonText)
    let layer = El("AXGroup", buttonFrame)
    scene.bar.add(layer)
    let record = Record(scene.window)
    XCTAssertTrue(deepestScreenshotNode(at: point, in: record.nodes)?.element === layer)
    _ = scene.recreate(title: .absent, desc: .absent)
    let verdict = record.verdict(at: point, hit: layer)
    XCTAssertFalse(verdict.refused, "\(verdict.reason)")
    XCTAssertEqual(verdict.reason, .sameElement, "the hit is the layer itself; #433 judges the control beneath")
    XCTAssertTrue(verdict.underlying?.element === scene.button)
    XCTAssertEqual(verdict.underlyingIdentity, .recreated)
  }

  /// The trap a veto inside the candidate loops would fall into (#519's P1-1): #433's loop moves to the next control
  /// beneath when the first refuses. Two controls beneath the layer: the first re-created with an unverified label, the
  /// second alive. Main keeps on the first (`underlying` the first); a veto that marked the first's match refused would make
  /// the loop keep on the second, a target change (MenuItemPoint and PopUpPoint read `underlying`), not a refusal.
  func testAVetoInsideTheLoopWouldPromoteTheNextControl() {
    let scene = Scene(overGroup: false)
    scene.button.set(.title, .nonText)
    let second = El("AXCheckBox", buttonFrame.insetBy(dx: -4, dy: -4), title: "Other", actions: ["AXPress"])
    second.parent = scene.bar
    scene.bar.children.insert(second, at: 0)  // earlier in the walk than the button, so the button is judged first
    let layer = El("AXGroup", buttonFrame)
    scene.bar.add(layer)
    let record = Record(scene.window)
    let targets = underlyingTargets(of: record.nodes.first { $0.element === layer }!, current: layer, at: point, in: record.nodes, reads)
    XCTAssertEqual(targets.map(\.role), ["AXButton", "AXCheckBox"])
    _ = scene.recreate(title: .absent, desc: .absent)
    let verdict = record.verdict(at: point, hit: layer)
    print("SPIKE521 trap: targets \(targets.map(\.role)) verdict \(verdict.reason) underlying \(verdict.underlying?.role ?? "-") \(verdict.underlyingIdentity?.rawValue ?? "-")")
    XCTAssertFalse(verdict.refused)
    // Main's choice: the first target that keeps. With the button first, it is the re-created button.
    if targets.first?.element === scene.button {
      XCTAssertTrue(verdict.underlying?.element === scene.button, "main keeps on the re-created button")
      // The loop's next candidate keeps on its own handle: what a veto inside the match would promote.
      let next = underlyingRefusal(targets[1], at: point, windowShift: .zero, hit: layer, nodes: record.nodes, frameless: record.frameless,
                                   recorded: record.members, reads)
      XCTAssertNil(next.refusal, "the second control would keep, so a vetoed first would promote it")
    }
  }
}
