import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// #521 (the coordinator's ruling 1ea561bc:1701): #296's re-created match and #305's re-created identity take a
// replacement only when its label verified it (`recreatedLabelVerified`), as a veto on main's own pick. Main took any
// replacement of the node's role, in place, that the record did not refuse (#431) and whose label did not differ: an
// unknown label, a name on one side only (a text button replaced by an icon button named by aria-label), or none on
// either side was pressed and answered ok. Here: the ticket's repro on both paths; every label shape on both paths; and
// a per-line differential against main's own verdicts (1dbcf4ee), frozen in Fixtures/recreated-label-main.txt, in which
// every line that changed is main's re-created keep turned into a refusal of main's own node, in a class whose label
// never verified. The trees are synthetic; every label enters through the record's real decoder (`decodedLabels`).

/// One label slot, as the app answers it.
private enum Slot: CaseIterable, CustomStringConvertible {
  case absent, empty, open, delete, failed, null, nonText
  /// Recorded only: a value the observation withheld (#405, #501).
  case withheld

  static let both: [Slot] = [.absent, .empty, .open, .delete, .failed, .null, .nonText]
  static let few: [Slot] = [.absent, .open, .failed]

  var text: String? {
    switch self {
    case .empty: return ""
    case .open: return "Open"
    case .delete: return "Delete"
    default: return nil
    }
  }
  var description: String {
    switch self {
    case .absent: return "-"
    case .empty: return "e"
    case .open: return "O"
    case .delete: return "D"
    case .failed: return "f"
    case .null: return "n"
    case .nonText: return "#"
    case .withheld: return "w"
    }
  }
}

/// A fake accessibility element: what it reads now (`frame` nil once destroyed).
private final class El {
  let role: String
  var slots: [StalePointLabelPart: Slot] = [:]
  /// The text of a part whose slot is a text, past `Slot.text` (an edited text's value).
  var texts: [StalePointLabelPart: String] = [:]
  var frame: CGRect?
  var actions: [String] = []
  weak var editableAncestor: El?
  weak var parent: El?
  var children: [El] = []

  init(_ role: String, _ frame: CGRect?, title: Slot = .absent, description: Slot = .absent, value: Slot = .absent, actions: [String] = []) {
    self.role = role
    self.frame = frame
    self.actions = actions
    slots = [.title: title, .description: description, .value: value]
  }

  func add(_ child: El) {
    child.parent = self
    children.append(child)
  }

  func text(_ part: StalePointLabelPart) -> String? { texts[part] ?? slots[part]?.text }

  func destroy() {
    frame = nil
    parent?.children.removeAll { $0 === self }
    parent = nil
  }
}

/// The live seam as `StalePointReads.live` answers: `title`/`description`/`value` read a failed, null or non-text slot as
/// none (`liveLabel`); `label` is main's single read; `strictLabel` the strict one.
private var reads: StalePointReads<El> { StalePointReads<El>(
  role: { $0.frame == nil ? nil : $0.role }, frame: { $0.frame }, parent: { $0.parent }, children: { $0.frame == nil ? nil : $0.children },
  title: { $0.text(.title) }, description: { $0.text(.description) }, value: { $0.text(.value) },
  editableAncestor: { $0.editableAncestor }, actions: { $0.frame == nil ? nil : $0.actions },
  label: { el, part in read(el, part, strict: false) }, same: { $0 === $1 }, gone: { $0.frame == nil },
  strictLabel: { el, part in read(el, part, strict: true) }) }

private func read(_ el: El, _ part: StalePointLabelPart, strict: Bool) -> StalePointLabelRead {
  let answer: (CFTypeRef?, AXError)
  switch el.slots[part] ?? .absent {
  case .failed: answer = (nil, .cannotComplete)
  case .null: answer = (kCFNull, .success)
  case .nonText: answer = (nonTextLabelSlot, .success)
  case .absent, .withheld: answer = el.texts[part].map { ($0 as CFString, AXError.success) } ?? (nil, .noValue)
  default: answer = (el.text(part)! as CFString, .success)
  }
  return strict ? stalePointStrictLabelRead(answer.0, answer.1) : stalePointLabelRead(answer.0, answer.1)
}

/// The record an observation with a screenshot makes of `root`'s tree, each label decoded as the walk decodes it; a
/// withheld value recorded unread, as #501 records one.
private struct Record {
  let nodes: [ScreenshotNode<El>]
  let frameless: [ScreenshotNode<El>]
  let members: (El) -> Bool?

  init(_ root: El) {
    var out: [ScreenshotNodeRead<El>] = []
    var next = 0
    func walk(_ el: El, parent: Int?, depth: Int) {
      let number = next
      next += 1
      func parts(_ slot: Slot) -> Set<StalePointLabelPart> { Set(el.slots.filter { $0.value == slot }.map(\.key)) }
      let labels = decodedLabels(role: el.role, title: el.text(.title), description: el.text(.description), value: el.text(.value),
                                 null: parts(.null), failed: parts(.failed), nonText: parts(.nonText))
      let withheld = el.role == "AXStaticText" && el.slots[.value] == .withheld ? Set([StalePointLabelPart.value]) : []
      out.append(ScreenshotNodeRead(element: el, number: number, parent: parent, depth: depth, role: el.role, title: labels.title,
                                    description: labels.description, frame: el.frame, actions: el.actions, childCount: el.children.count,
                                    children: el.children, value: withheld.isEmpty ? screenshotLabelValue(role: el.role, labels.value) : nil,
                                    labelsUnread: labels.unread.union(withheld), labelsNull: labels.null, labelsNonText: labels.nonText,
                                    valueOpen: withheld.isEmpty && labels.valueOpen))
      for child in el.children { walk(child, parent: number, depth: depth + 1) }
    }
    walk(root, parent: nil, depth: 0)
    let record = screenshotRecord(out) { AnyHashable(ObjectIdentifier($0)) }
    (nodes, frameless) = (record.nodes, record.frameless)
    let complete = screenshotChildrenRecorded(out) { ObjectIdentifier($0) }
    members = { complete[ObjectIdentifier($0)] }
  }

  func verdict(at point: CGPoint, shift: CGVector = .zero, hit: El?, reads: StalePointReads<El> = reads) -> StalePointVerdict<El> {
    stalePointVerdict(at: point, windowShift: shift, nodes: nodes, frameless: frameless, recorded: members, hit: hit, reads: reads)
  }
}

private let controlFrame = CGRect(x: 100, y: 100, width: 40, height: 30)
private let point = CGPoint(x: 120, y: 115)

/// The scenes: where the control lies, what lies over it, what the hit is, and what the route presses.
private enum Scene: String, CaseIterable {
  /// #296's direct path in a page: the deepest node at the point is the button; the hit its replacement.
  case direct
  /// The same in a native window (no web area), the window moved by 30 pt since the screenshot.
  case nativeShifted
  /// #305: a deeper group survives over the point (the deepest node), the hit the replacement; the press gate on it.
  case over
  /// The press gate alone: the hit the surviving group itself (kept), the route pressing the replacement. #433's check of
  /// the control beneath runs too: since #709 its re-created match is vetoed as well, so the verdict refuses before the
  /// press gate judges anything.
  case press
  /// An AXStaticText in its link, re-created: the value path.
  case text
  /// An AXStaticText in its recorded editable region, re-created by typing: #298's edited-in-place exemption.
  case edited
  /// `over` with the group re-created too, the replacement button inside it: #431 refuses the group's match (the wrapper
  /// is its twin), so main refuses `nodeGone` whatever #305 makes of the button, and that refusal is kept.
  case overRecreated
  /// An inert image over a button (#433's layer), the image re-created in place and hit: main keeps it through the button
  /// beneath, on its own handle and in place.
  case layerKept
  /// The same, the button beneath moved away since: main refuses it for the button (`frameMoved`, the inert layer's
  /// sentence), and that refusal is kept.
  case layerMoved
  /// The element route after a wait (`StalePointGate`): the first check kept the button on its own handle, then it was
  /// re-created in place, and the route still presses the original. Main kept the replacement at the point and refused
  /// the press of the original, gone (`pressedOther`): that refusal is kept.
  case remountPressed
  /// `edited` with one of the replacement's parent reads failing (the case's `fault`-th): main's rules read exactly what
  /// main reads, the label checked after them, so a refusal main makes keeps its reason.
  case editedFault
  /// The field route after a wait (`StalePointGate`): the first check kept the text on its own handle, then the field
  /// grew by 40 pt and its text was re-created in place, typed over, and the route presses the field; one of the
  /// replacement's parent reads failing (the case's `fault`-th). The press check reads the text's ancestors to reach the
  /// field before any label check reads.
  case fieldResized
}

/// The scenes judged by the element route's gate after a wait: the recheck is the verdict, read inside the gate.
private let gateScenes: Set<Scene> = [.remountPressed, .fieldResized]

/// One scene built with the original control's labels, recorded, then the control replaced in place with `now`'s
/// labels. -> the verdict, the element route's check of what it presses (`StalePointGate.check`), and the elements a
/// line names.
private struct Replay {
  let verdict: StalePointVerdict<El>
  let press: StalePointRecord
  let names: [ObjectIdentifier: String]
  /// The recorded control, for the label's class.
  let recorded: ScreenshotNode<El>
  let replacement: El
}

private func replay(_ scene: Scene, then: [StalePointLabelPart: Slot], now: [StalePointLabelPart: Slot], editedNow: String? = nil,
                    fault: Int = 0, reads base: StalePointReads<El> = reads) -> Replay {
  // `editedFault`: the replacement's `fault`-th parent read fails.
  var faulted: El?
  var parentReads = 0
  var reads = base
  if fault > 0 {
    reads.parent = { el in
      if el === faulted {
        parentReads += 1
        if parentReads == fault { return nil }
      }
      return base.parent(el)
    }
  }
  let window = El("AXWindow", CGRect(x: 0, y: 0, width: 600, height: 400))
  let shift = scene == .nativeShifted ? CGVector(dx: 30, dy: 0) : .zero
  let bar = El("AXGroup", CGRect(x: 0, y: 80, width: 600, height: 100))
  if scene == .nativeShifted {
    window.add(bar)
  } else {
    let page = El("AXWebArea", CGRect(x: 0, y: 50, width: 600, height: 350))
    window.add(page)
    page.add(bar)
  }
  let editedScene = scene == .edited || scene == .editedFault || scene == .fieldResized
  let textScene = scene == .text || editedScene
  let layer = scene == .layerKept || scene == .layerMoved
  let holder: El
  if editedScene {
    holder = El("AXTextArea", controlFrame.insetBy(dx: -10, dy: -10))
  } else if scene == .text {
    holder = El("AXLink", controlFrame.insetBy(dx: -10, dy: -10), actions: ["AXPress"])
  } else {
    holder = bar
  }
  if textScene { bar.add(holder) }
  // #433's scenes: the button beneath, recorded and surviving, and the layer's wrapper, the image's holder.
  var beneath: El?
  var layerHolder: El?
  if layer {
    let button = El("AXButton", controlFrame, title: .open, actions: ["AXPress"])
    bar.add(button)
    beneath = button
    let wrap = El("AXGroup", controlFrame)
    bar.add(wrap)
    layerHolder = wrap
  }
  func control(_ slots: [StalePointLabelPart: Slot]) -> El {
    let el = El(textScene ? "AXStaticText" : layer ? "AXImage" : "AXButton", controlFrame, actions: textScene || layer ? [] : ["AXPress"])
    for (part, slot) in slots { el.slots[part] = slot }
    if editedScene { el.editableAncestor = holder }
    return el
  }
  let original = control(then)
  if editedScene { original.texts[.value] = "Hello" }
  (layerHolder ?? holder).add(original)
  var group: El?
  var wrapper: El?
  if scene == .over || scene == .press || scene == .overRecreated {
    let wrap = El("AXGroup", controlFrame.insetBy(dx: -10, dy: -10))
    let badge = El("AXGroup", controlFrame)
    wrap.add(badge)
    bar.add(wrap)
    (group, wrapper) = (badge, wrap)
  }
  let record = Record(window)
  // The gate's scenes: the first check, before the remount, on the original.
  let firstKept = gateScenes.contains(scene) ? record.verdict(at: point, hit: original, reads: reads) : nil
  if scene == .nativeShifted {
    for el in [window, bar, original] { el.frame = el.frame?.offsetBy(dx: shift.dx, dy: shift.dy) }
  }
  original.destroy()
  let replacement = control(now)
  faulted = replacement
  if scene == .nativeShifted { replacement.frame = controlFrame.offsetBy(dx: shift.dx, dy: shift.dy) }
  if let editedNow { replacement.texts[.value] = editedNow }
  var groupNow: El?
  if scene == .overRecreated, let group, let wrapper {
    group.destroy()
    let badge = El("AXGroup", controlFrame)
    wrapper.add(badge)
    badge.add(replacement)
    groupNow = badge
  } else {
    (layerHolder ?? holder).add(replacement)
  }
  if scene == .layerMoved { beneath?.frame = controlFrame.offsetBy(dx: 200, dy: 0) }
  if scene == .fieldResized { holder.frame = holder.frame?.insetBy(dx: -20, dy: -20) }
  let posted = CGPoint(x: point.x + shift.dx, y: point.y + shift.dy)
  let hit = scene == .press ? group : replacement
  // What the element route presses: the replacement, the control beneath the layer, or after a wait the original or the
  // field. Without a wait the gate's first check is the verdict; after one, the first is the check before the remount
  // and the verdict is the recheck the gate reads itself, as the route's recheck is.
  let pressed = scene == .remountPressed ? original : scene == .fieldResized ? holder : beneath ?? replacement
  let verdict: StalePointVerdict<El>
  let press: StalePointRecord
  if let firstKept {
    var rechecked: StalePointVerdict<El>?
    let gate = StalePointGate(first: firstKept, firstMs: 0) {
      let again = record.verdict(at: posted, shift: shift, hit: hit, reads: reads)
      rechecked = again
      return StalePointRecheck(again)
    }
    press = gate.check(pressed, waited: true, now: { 0 }, reads: reads).record
    verdict = rechecked!
  } else {
    verdict = record.verdict(at: posted, shift: shift, hit: hit, reads: reads)
    press = StalePointGate(first: verdict, firstMs: 0) { StalePointRecheck(verdict) }.check(pressed, waited: false, now: { 0 }, reads: reads).record
  }
  var names: [ObjectIdentifier: String] = [ObjectIdentifier(original): "A", ObjectIdentifier(replacement): "B"]
  if let group { names[ObjectIdentifier(group)] = "G" }
  if let groupNow { names[ObjectIdentifier(groupNow)] = "H" }
  if let beneath { names[ObjectIdentifier(beneath)] = "U" }
  return Replay(verdict: verdict, press: press, names: names, recorded: record.nodes.first { $0.element === original }!, replacement: replacement)
}

/// A line: what the verdict and the press gate answered, the elements named, as main's lines were written.
private func line(_ r: Replay) -> String {
  func name(_ el: El?) -> String { el.map { r.names[ObjectIdentifier($0)] ?? "?" } ?? "-" }
  let v = r.verdict, p = r.press
  return [v.reason.rawValue, v.refused ? "R" : "K", v.identity?.rawValue ?? "-", name(v.node?.element), name(v.current),
          v.recordedHitBy?.rawValue ?? "-", name(v.underlying?.element), v.underlyingIdentity?.rawValue ?? "-",
          p.reason.rawValue, p.verdict == .refused ? "R" : "K", p.recordedHitBy?.rawValue ?? "-"].joined(separator: ",")
}

/// How the label compares under 1146's three-valued reads, the first part either side carries deciding; written here
/// independently of the engine's `recreatedLabelCheck`. #298's edited-in-place exemption: a text in its recorded editable
/// region is judged without its value, and no title or description on either side verifies.
private enum Class: String, CaseIterable { case verified, differ, unknown, oneSided, none }

private func labelClass(_ node: ScreenshotNode<El>, _ now: El, edited: Bool) -> Class {
  let parts: [StalePointLabelPart] = node.role == "AXStaticText" && !edited ? [.title, .description, .value] : [.title, .description]
  for part in parts {
    let then = node.strictLabel(part), live = reads.readStrictLabel(now, part)
    if then == .null, live == .null { continue }
    guard case let .text(a) = then, case let .text(b) = live else { return .unknown }
    let (x, y) = (a.flatMap { $0.isEmpty ? nil : $0 }, b.flatMap { $0.isEmpty ? nil : $0 })
    if let x, let y {
      let same = part == .value ? stalePointLabelWords(x) == stalePointLabelWords(y) : x == y
      return same ? .verified : .differ
    }
    if x == nil, y == nil { continue }
    return .oneSided
  }
  return edited ? .verified : .none
}

/// Every case of a scene, in a fixed order: its name, its labels then and now, the edited text's value now, and the
/// parent read that fails (0: none).
private typealias Case = (key: String, then: [StalePointLabelPart: Slot], now: [StalePointLabelPart: Slot], edited: String?, fault: Int)

private func cases(_ scene: Scene) -> [Case] {
  var out: [Case] = []
  switch scene {
  case .direct, .nativeShifted, .over, .press, .overRecreated, .layerKept, .layerMoved, .remountPressed:
    for t in Slot.both { for d in Slot.both { for t2 in Slot.both { for d2 in Slot.both {
      out.append(("\(t)\(d)>\(t2)\(d2)", [.title: t, .description: d], [.title: t2, .description: d2], nil, 0))
    } } } }
  case .text:
    for t in Slot.few { for d in Slot.few { for t2 in Slot.few { for d2 in Slot.few {
      for v in Slot.both + [.withheld] { for v2 in Slot.both {
        out.append(("\(t)\(d)\(v)>\(t2)\(d2)\(v2)", [.title: t, .description: d, .value: v], [.title: t2, .description: d2, .value: v2], nil, 0))
      } }
    } } } }
  case .edited:
    for t in Slot.few { for d in Slot.few { for t2 in Slot.few { for d2 in Slot.few {
      for typed in ["Hello", "Hello world"] {
        out.append(("\(t)\(d)>\(t2)\(d2)/\(typed)", [.title: t, .description: d, .value: .absent], [.title: t2, .description: d2, .value: .absent], typed, 0))
      }
    } } } }
  case .editedFault, .fieldResized:
    for title in [Slot.absent, .open] { for typed in [nil, "Hello world"] { for fault in 0...10 {
      out.append(("\(title)>\(title)/\(typed ?? "-")/\(fault)", [.title: title, .value: .absent], [.title: title, .value: .absent], typed, fault))
    } } }
  }
  return out
}

/// The frozen lines: `O <id> <line>` gives each distinct line an id; `S <scene> <count> <id>*<run>,...` the scene's lines
/// in `cases` order, run-length coded.
private func mainLines(file: StaticString = #filePath) throws -> [Scene: [String]] {
  let url = URL(fileURLWithPath: "\(file)").deletingLastPathComponent().appendingPathComponent("Fixtures/recreated-label-main.txt")
  let text = try String(contentsOf: url, encoding: .utf8)
  var outcomes: [Int: String] = [:]
  var scenes: [Scene: [String]] = [:]
  for raw in text.split(separator: "\n") where !raw.hasPrefix("#") {
    let fields = raw.split(separator: " ", maxSplits: 3).map(String.init)
    if fields[0] == "O" { outcomes[Int(fields[1])!] = fields[2] }
    if fields[0] == "S", let scene = Scene(rawValue: fields[1]) {
      var lines: [String] = []
      for chunk in fields[3].split(separator: ",") {
        let pair = chunk.split(separator: "*")
        lines += Array(repeating: outcomes[Int(pair[0])!]!, count: Int(pair[1])!)
      }
      XCTAssertEqual(lines.count, Int(fields[2]), scene.rawValue)
      scenes[scene] = lines
    }
  }
  return scenes
}

final class RecreatedLabelVerifiedTests: XCTestCase {
  /// The ticket's repro, #305's path: a deeper group survives at the point, a unique button is re-created in place, its
  /// recorded title non-text (a CFNumber), no description, its live title absent. Main kept it as `recordedHit` and the
  /// press gate accepted it; now the verdict refuses `interactiveHit` and the press gate `pressedOther`, the guard's own
  /// sentence asking for a new screenshot.
  func testTheTicketsReproRefusesOnTheRecordedHitPath() {
    let r = replay(.over, then: [.title: .nonText], now: [:])
    XCTAssertEqual(r.recorded.label(.title), .text(nil), "the record reads the numeric title as main did")
    XCTAssertEqual(r.recorded.strictLabel(.title), .nonText)
    XCTAssertEqual(r.verdict.reason, .interactiveHit)
    XCTAssertTrue(r.verdict.refused)
    XCTAssertTrue(r.verdict.node?.element === nil || r.verdict.node?.role == "AXGroup", "the node is main's, the group")
    XCTAssertEqual(r.press.verdict, .refused)
    let outcome = stalePointOutcome(r.verdict, ms: 0, reads: reads)
    XCTAssertEqual(outcome.refusal?.errorName, "screenChangedSinceScreenshot")
    XCTAssertEqual(outcome.refusal?.message,
                   "The screen changed since the screenshot: the AXGroup it showed at this point is no longer what it reaches; AXButton is there now. Nothing was sent. Call getScreenshot for a new screenshot, then give the coordinates in its pixels.")
    XCTAssertEqual(outcome.record.wire["labelUnverified"] as? Bool, true)
    XCTAssertEqual(outcome.record.wire["reason"] as? String, "interactiveHit")
    XCTAssertEqual(r.press.wire["labelUnverified"] as? Bool, true)
  }

  /// #296's direct path: the button itself is the node at the point. Main took the replacement as the node re-created;
  /// now `nodeGone`, nothing named as found.
  func testTheTicketsReproRefusesOnTheDirectPath() {
    let r = replay(.direct, then: [.title: .nonText], now: [:])
    XCTAssertEqual(r.verdict.reason, .nodeGone)
    XCTAssertNil(r.verdict.current)
    XCTAssertNil(r.verdict.identity)
    XCTAssertEqual(r.press.verdict, .refused)
    let outcome = stalePointOutcome(r.verdict, ms: 0, reads: reads)
    XCTAssertEqual(outcome.refusal?.errorName, "screenChangedSinceScreenshot")
    XCTAssertEqual(outcome.refusal?.message,
                   "The screen changed since the screenshot: the AXButton it showed at this point is gone; AXButton is there now. Nothing was sent. Call getScreenshot for a new screenshot, then give the coordinates in its pixels.")
    XCTAssertEqual(outcome.record.wire as NSDictionary, ["verdict": "refused", "reason": "nodeGone", "recordedRole": "AXButton", "hitRole": "AXButton",
                                                         "labelUnverified": true, "ms": 0, "webAreaReads": 2] as NSDictionary)
  }

  /// The live web cell's shape (run 49881926930): a text button "Open" (AXTitle) replaced by an icon button named
  /// "Delete" by aria-label (AXDescription). Main agreed at the title, one side lacking it, and pressed "Delete".
  func testANameMovedToTheDescriptionIsNotVerified() {
    let r = replay(.direct, then: [.title: .open], now: [.description: .delete])
    XCTAssertEqual(r.verdict.reason, .nodeGone)
    XCTAssertEqual(stalePointOutcome(r.verdict, ms: 0, reads: reads).refusal?.message,
                   "The screen changed since the screenshot: the AXButton \"Open\" it showed at this point is gone; AXButton \"Delete\" is there now. Nothing was sent. Call getScreenshot for a new screenshot, then give the coordinates in its pixels.")
  }

  /// Genuine re-creations whose label verifies keep as on main: the same title, the same description, a text's value by
  /// its words, and a text typed over in its editable region (#298's exemption).
  func testAVerifiedReCreationKeeps() {
    for scene in [Scene.direct, .nativeShifted, .over] {
      let r = replay(scene, then: [.title: .open], now: [.title: .open])
      XCTAssertFalse(r.verdict.refused, "\(scene)")
      XCTAssertNil(StalePointRecord(r.verdict, ms: 0).wire["labelUnverified"], "\(scene)")
      XCTAssertEqual(r.press.verdict, .kept, "\(scene)")
      XCTAssertFalse(replay(scene, then: [.description: .delete], now: [.description: .delete]).verdict.refused, "\(scene)")
    }
    let like = replay(.text, then: [.value: .absent], now: [.value: .absent], editedNow: nil)
    XCTAssertTrue(like.verdict.refused, "a text with no label anywhere is `none`")
    let edited = replay(.edited, then: [:], now: [:], editedNow: "Hello world")
    XCTAssertFalse(edited.verdict.refused, "typed over in its region: \(edited.verdict.reason)")
    XCTAssertEqual(edited.verdict.identity, .recreated)
  }

  /// Every label shape on both paths (title and description, each absent, empty, "Open", "Delete", failed, null or
  /// non-text, then and now): a re-created match keeps exactly where the label verified it.
  func testEveryLabelShapeKeepsOnlyWhereItVerified() {
    for scene in [Scene.direct, .over] {
      var kept: [Class: Int] = [:], total: [Class: Int] = [:]
      for c in cases(scene) {
        let r = replay(scene, then: c.then, now: c.now)
        let cls = labelClass(r.recorded, r.replacement, edited: false)
        total[cls, default: 0] += 1
        if !r.verdict.refused, r.press.verdict == .kept { kept[cls, default: 0] += 1 }
        XCTAssertEqual(!r.verdict.refused && r.press.verdict == .kept, cls == .verified, "\(scene) \(c.key): \(cls) \(r.verdict.reason)")
      }
      XCTAssertEqual(kept, [.verified: total[.verified]!], "\(scene)")
      print("RECREATED521 \(scene) classes: \(total.sorted { $0.key.rawValue < $1.key.rawValue }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))")
      XCTAssertEqual(total, expectedClasses, "\(scene): the shapes by class")
    }
  }

  /// The differential (the ruling's proof): every scene's every case against main's own line (1dbcf4ee, frozen). A line
  /// may differ only as main's keep through a re-created match turned into a refusal of main's own node, with nothing
  /// found or pressed in its place, in a case whose label never verified. No verified case changes.
  func testOnlyUnverifiedReCreatedKeepsTurnIntoRefusals() throws {
    let record = ProcessInfo.processInfo.environment["CUA_RECORD_RECREATED_LABEL_MAIN"]
    var scenes: [Scene: [String]] = [:]
    var flips: [String: Int] = [:]
    let main = record == nil ? try mainLines() : [:]
    for scene in Scene.allCases {
      let all = cases(scene)
      // Every scene has its frozen lines, one a case, before any is read: a scene missing from the fixture fails.
      var frozen: [String] = []
      if record == nil {
        guard let lines = main[scene] else { XCTFail("no frozen lines for \(scene)"); continue }
        guard lines.count == all.count else { XCTFail("\(scene): \(lines.count) frozen lines for \(all.count) cases"); continue }
        frozen = lines
      }
      var lines: [String] = []
      for (index, c) in all.enumerated() {
        let r = replay(scene, then: c.then, now: c.now, editedNow: c.edited, fault: c.fault)
        let head = line(r)
        lines.append(head)
        guard record == nil else { continue }
        let was = frozen[index]
        // The meta's `labelUnverified` names exactly the lines the veto changed: the verdict's (its first eight fields)
        // and the press gate's (the last three), each on its own. Read from the wire, so main's source runs this too.
        let flaggedVerdict = StalePointRecord(r.verdict, ms: 0).wire["labelUnverified"] as? Bool == true
        let flaggedPress = r.press.wire["labelUnverified"] as? Bool == true
        let (mainParts, headParts) = (was.split(separator: ","), head.split(separator: ","))
        let (verdictChanged, pressChanged) = (Array(headParts[0...7]) != Array(mainParts[0...7]), Array(headParts[8...]) != Array(mainParts[8...]))
        XCTAssertEqual(flaggedVerdict, verdictChanged, "the verdict: \(scene) \(c.key)")
        XCTAssertEqual(flaggedPress, pressChanged, "the press gate: \(scene) \(c.key)")
        if head == was { continue }
        let what = "\(scene) \(c.key): main \(was), head \(head)"
        // A failed parent read leaves the label unknown: #298's region may not read.
        let cls = c.fault > 0 ? .unknown
          : labelClass(r.recorded, r.replacement, edited: editedScenes.contains(scene) && (c.edited != nil || scene != .edited))
        XCTAssertNotEqual(cls, .verified, what)
        XCTAssertNotEqual(cls, .differ, what)
        flips["\(scene) \(cls)", default: 0] += 1
        let m = was.split(separator: ",").map(String.init), h = head.split(separator: ",").map(String.init)
        // main: kept, by a re-created match (its identity re-created, or a recordedHit, or the press gate's recordedHit);
        // a press check that changed, main's press kept too.
        XCTAssertEqual(m[1], "K", what)
        if pressChanged { XCTAssertEqual(m[9], "K", "main's press kept: \(what)") }
        XCTAssertTrue(m[2] == "recreated" || m[0] == "recordedHit" || m[8] == "recordedHit", what)
        // head: refused, main's node, nothing found or pressed in the re-created one's place, #433's beneath main's (#709:
        // where main kept through a re-created control beneath, that control is refused, nothing named as found for it).
        XCTAssertEqual(h[9], "R", what)
        XCTAssertEqual(h[3], m[3], "the same node: \(what)")
        XCTAssertEqual(h[6], m[6], "the control beneath is main's: \(what)")
        let beneath709 = verdictChanged && m[2] != "recreated" && m[7] == "recreated"
        XCTAssertEqual(h[7], beneath709 ? "-" : m[7], what)
        if !verdictChanged {
          // The verdict is main's: the press gate refused it, or after a wait the gate's label check on main's keep.
          XCTAssertTrue(h[8] == "pressedOther" || (gateScenes.contains(scene) && ["nodeGone", "interactiveHit"].contains(h[8])), what)
        } else if m[2] == "recreated" {
          XCTAssertEqual(Array(h[0...2]), ["nodeGone", "R", "-"], what)
          XCTAssertEqual(h[4], "-", what)
        } else if beneath709 {
          // #709: refused for the control beneath, the node and its finding main's; the press gate passes the refusal on.
          XCTAssertEqual(Array(h[0...1]), ["nodeGone", "R"], what)
          XCTAssertEqual(Array(h[2...5]), Array(m[2...5]), what)
          XCTAssertEqual(Array(h[8...10]), ["nodeGone", "R", "-"], what)
        } else {
          XCTAssertEqual(m[0], "recordedHit", what)
          XCTAssertEqual(Array(h[0...2]), ["interactiveHit", "R", m[2]], what)
          XCTAssertEqual(h[4], m[4], what)
        }
      }
      scenes[scene] = lines
    }
    if let record {
      try write(scenes, to: URL(fileURLWithPath: record))
      return
    }
    print("RECREATED521 flips: \(flips.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))")
    XCTAssertEqual(flips, expectedFlips, "the lines that turned into refusals, by scene and class")
  }

  /// A refusal main makes keeps its reason: the veto falls only on main's final keep, after #305's, #330's, #431's, #433's
  /// and #442's rules have judged it as main's (the review of d9239c4e).
  func testARefusalMainMakesKeepsItsReason() {
    func flagged(_ v: StalePointVerdict<El>) -> Bool { StalePointRecord(v, ms: 0).wire["labelUnverified"] as? Bool == true }
    // #431 refuses the re-created group's match (its wrapper a twin); #305 would take the nameless button inside it.
    let group = replay(.overRecreated, then: [:], now: [:])
    XCTAssertEqual(group.verdict.reason, .nodeGone)
    XCTAssertNil(group.verdict.current)
    XCTAssertFalse(flagged(group.verdict))
    // #433: the button beneath a re-created nameless layer moved away refuses as main, for the button, in its sentence.
    let moved = replay(.layerMoved, then: [:], now: [:])
    XCTAssertEqual(moved.verdict.reason, .frameMoved)
    XCTAssertTrue(moved.verdict.underlyingRefused)
    XCTAssertFalse(flagged(moved.verdict))
    // With the button in place main kept through the layer, a match no label verified: the veto's, the button reported.
    let kept = replay(.layerKept, then: [:], now: [:])
    XCTAssertEqual(kept.verdict.reason, .nodeGone)
    XCTAssertTrue(flagged(kept.verdict))
    XCTAssertEqual(kept.verdict.underlyingIdentity, .handle)
    XCTAssertEqual(kept.press.verdict, .refused)
  }

  /// The element route after a wait (the high review of 72bf9ab3): the first check kept button "Open" on its own handle,
  /// a focus hold intervened, and the recheck met its same-frame replacement named "Delete" by its description, while the
  /// route still presses the original. Main kept the replacement at the point and refused the press of the original,
  /// gone; that refusal and its sentence stand, never the veto's.
  func testAPressOfTheOriginalAfterARemountKeepsMainsRefusal() {
    let r = replay(.remountPressed, then: [.title: .open], now: [.description: .delete])
    XCTAssertEqual(r.verdict.reason, .sameElement, "the recheck inside the gate is main's, its label check left to the gate")
    XCTAssertEqual(r.press.verdict, .refused)
    XCTAssertEqual(r.press.reason, .pressedOther)
    XCTAssertEqual(r.press.identity, .recreated, "main's keep judged, the replacement found")
    XCTAssertNil(r.press.wire["labelUnverified"])
    // The field route after a wait: the field grown by 40 pt, its text re-created and typed over in its region; the press
    // reaches the field through its text, and the region verifies the text.
    let field = replay(.fieldResized, then: [:], now: [:], editedNow: "Hello world")
    XCTAssertEqual(field.press.verdict, .kept, "the field typed over in its region, the press reaching it through its text")
  }

  /// Each label part is read once (the review of d9239c4e): a text typed over in its editable region whose live title
  /// fails on the first strict read and reads absent on any later one is unknown, never vouched for by its region on a
  /// re-read. Through the verdict alone, so main's source compiles this file (the recorder).
  func testEachLabelPartIsReadOnce() {
    XCTAssertFalse(replay(.edited, then: [:], now: [:], editedNow: "Hello world").verdict.refused, "typed over in its region, no label anywhere")
    var titleReads = 0
    var changing = reads
    changing.strictLabel = { el, part in
      // The live text: the replacement, the original gone.
      guard el.frame != nil, el.role == "AXStaticText", part == .title else { return read(el, part, strict: true) }
      titleReads += 1
      return titleReads == 1 ? stalePointStrictLabelRead(nil, .cannotComplete) : stalePointStrictLabelRead(nil, .noValue)
    }
    let r = replay(.edited, then: [:], now: [:], editedNow: "Hello world", reads: changing)
    XCTAssertEqual(r.verdict.reason, .nodeGone)
    XCTAssertEqual(titleReads, 1)
  }

  /// #709 (UnderlyingLabelVerifiedTests): #433's control beneath an inert layer is vetoed as well, its re-created match
  /// refused where its label never verified it, as #433 refuses a control beneath gone; the press gate passes it on.
  func testTheControlBeneathAnInertLayerIsVetoedToo() {
    let r = replay(.press, then: [.title: .nonText], now: [:])
    XCTAssertEqual(r.verdict.reason, .nodeGone)
    XCTAssertTrue(r.verdict.underlyingRefused)
    XCTAssertNil(r.verdict.underlyingIdentity)
    XCTAssertEqual(StalePointRecord(r.verdict, ms: 0).wire["labelUnverified"] as? Bool, true)
    XCTAssertEqual(r.press.verdict, .refused)
    XCTAssertEqual(r.press.reason, .nodeGone)
  }
}

/// The scenes of #298's edited-in-place exemption.
private let editedScenes: Set<Scene> = [.edited, .editedFault, .fieldResized]

/// The shapes of `testEveryLabelShapeKeepsOnlyWhereItVerified`'s cases, by class.
private let expectedClasses: [Class: Int] = [.verified: 108, .differ: 108, .unknown: 1728, .oneSided: 432, .none: 25]

/// The flips the differential expects, by scene and class.
private let expectedFlips: [String: Int] = [
  "direct none": 25, "direct oneSided": 432, "direct unknown": 1688,
  "nativeShifted none": 25, "nativeShifted oneSided": 432, "nativeShifted unknown": 1688,
  "over none": 25, "over oneSided": 432, "over unknown": 1688,
  "press none": 25, "press oneSided": 432, "press unknown": 1688,
  "text none": 5, "text oneSided": 1128, "text unknown": 2809,
  "edited oneSided": 40, "edited unknown": 100,
  // `overRecreated` and `layerMoved`: none, every one of main's lines a refusal it keeps.
  "layerKept none": 25, "layerKept oneSided": 432, "layerKept unknown": 1688,
  // `remountPressed`: none, the press of the original main's `pressedOther` in every case.
  // `editedFault`: a keep of main's whose region walk, after main's reads, met the failed read; every refusal main's.
  "editedFault unknown": 2,
  // `fieldResized`: likewise after the press check reached the field through the text; main's `pressedOther` kept.
  "fieldResized unknown": 2,
]

private func write(_ scenes: [Scene: [String]], to url: URL) throws {
  var ids: [String: Int] = [:]
  var outcomes: [String] = []
  var body: [String] = []
  for scene in Scene.allCases {
    guard let lines = scenes[scene] else { continue }
    var runs: [(Int, Int)] = []
    for line in lines {
      let id = ids[line] ?? { let id = outcomes.count; ids[line] = id; outcomes.append(line); return id }()
      if let last = runs.last, last.0 == id { runs[runs.count - 1].1 += 1 } else { runs.append((id, 1)) }
    }
    body.append("S \(scene.rawValue) \(lines.count) \(runs.map { "\($0.0)*\($0.1)" }.joined(separator: ","))")
  }
  let header = [
    "# RecreatedLabelVerifiedTests.testOnlyUnverifiedReCreatedKeepsTurnIntoRefusals: main's own line for every case, written by",
    "# the test with CUA_RECORD_RECREATED_LABEL_MAIN=<this file> on main's engine source (1dbcf4eee's StalePoint.swift and",
    "# StalePointTests.swift in place, before #521). A line: reason, kept/refused, identity, node, current, recordedHitBy,",
    "# control beneath, its identity, then the press gate's reason, kept/refused and recordedHitBy; elements A (the",
    "# original), B (the replacement), G (the surviving group), H (the group re-created), U (the button beneath the layer).",
    "# O <id> <line>; S <scene> <cases> <id>*<run>,... in the test's case order.",
  ]
  let text = (header + outcomes.enumerated().map { "O \($0.offset) \($0.element)" } + body).joined(separator: "\n") + "\n"
  try text.write(to: url, atomically: true, encoding: .utf8)
}
