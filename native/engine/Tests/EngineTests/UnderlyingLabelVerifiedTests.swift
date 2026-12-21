import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// #709: #433's control beneath an inert layer, re-created in place, counts as the recorded control only where its label
// verified it (#521's `recreatedLabelVerified`), the veto falling on main's final keep and ending the verdict there, so no
// other control beneath is taken in its place. Main took a replacement beneath the layer by #521's lenient rule (role,
// frame, the record, a label that does not differ), kept the point and let the click pass through the layer to it. Here:
// the spike's repro (branch spike/521-unverified-replacement, `testTheControlBeneathAnInertLayerIsMatchedTheSameWay`) as a
// refusal; no other control promoted, by #433's loop or #442's named candidate; the first check refusing inside the
// guard, so no route reads the control beneath; and a per-line differential against main's own verdicts (c20867ba5),
// frozen in Fixtures/underlying-label-main.txt, in which every line that changed is main's keep through a re-created
// control beneath turned into a refusal of that same control, in a class whose label never verified. The trees are
// synthetic; every label enters through the record's real decoder (`decodedLabels`). This file compiles on main's source,
// so it records main's lines too.

/// One label slot, as the app answers it.
private enum Slot: CaseIterable, CustomStringConvertible {
  case absent, empty, open, delete, failed, null, nonText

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
    }
  }
}

/// A fake accessibility element: what it reads now (`frame` nil once destroyed).
private final class El {
  let role: String
  var slots: [StalePointLabelPart: Slot] = [:]
  var frame: CGRect?
  var actions: [String] = []
  weak var parent: El?
  var children: [El] = []
  /// Died between two reads (#442's named candidate, a race): its frame gone and `gone` answering so, while its role,
  /// actions and parent still answer as a moment before.
  var zombie = false
  /// Its parent read that fails, counted from when it was set (0: none).
  var failingParentRead = 0
  var parentReads = 0

  init(_ role: String, _ frame: CGRect?, title: Slot = .absent, actions: [String] = []) {
    self.role = role
    self.frame = frame
    self.actions = actions
    slots = [.title: title, .description: .absent]
  }

  func add(_ child: El) {
    child.parent = self
    children.append(child)
  }

  func text(_ part: StalePointLabelPart) -> String? { slots[part]?.text }

  func destroy() {
    frame = nil
    parent?.children.removeAll { $0 === self }
    parent = nil
  }
}

/// The live seam as `StalePointReads.live` answers: `title`/`description` read a failed, null or non-text slot as none
/// (`liveLabel`); `label` is main's single read; `strictLabel` the strict one.
private var reads: StalePointReads<El> { StalePointReads<El>(
  role: { $0.frame == nil && !$0.zombie ? nil : $0.role }, frame: { $0.frame },
  parent: { el in
    if el.failingParentRead > 0 {
      el.parentReads += 1
      if el.parentReads == el.failingParentRead { return nil }
    }
    return el.parent
  },
  children: { $0.frame == nil ? nil : $0.children },
  title: { $0.text(.title) }, description: { $0.text(.description) }, value: { _ in nil },
  actions: { $0.frame == nil && !$0.zombie ? nil : $0.actions },
  label: { el, part in read(el, part, strict: false) }, same: { $0 === $1 }, gone: { $0.frame == nil },
  strictLabel: { el, part in read(el, part, strict: true) }) }

private func read(_ el: El, _ part: StalePointLabelPart, strict: Bool) -> StalePointLabelRead {
  let answer: (CFTypeRef?, AXError)
  switch el.slots[part] ?? .absent {
  case .failed: answer = (nil, .cannotComplete)
  case .null: answer = (kCFNull, .success)
  case .nonText: answer = (nonTextLabelSlot, .success)
  case .absent: answer = (nil, .noValue)
  default: answer = (el.text(part)! as CFString, .success)
  }
  return strict ? stalePointStrictLabelRead(answer.0, answer.1) : stalePointLabelRead(answer.0, answer.1)
}

/// The record an observation with a screenshot makes of `root`'s tree, each label decoded as the walk decodes it.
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
      let labels = decodedLabels(role: el.role, title: el.text(.title), description: el.text(.description), value: nil,
                                 null: parts(.null), failed: parts(.failed), nonText: parts(.nonText))
      out.append(ScreenshotNodeRead(element: el, number: number, parent: parent, depth: depth, role: el.role, title: labels.title,
                                    description: labels.description, frame: el.frame, actions: el.actions, childCount: el.children.count,
                                    children: el.children, labelsUnread: labels.unread, labelsNull: labels.null,
                                    labelsNonText: labels.nonText, valueOpen: labels.valueOpen))
      for child in el.children { walk(child, parent: number, depth: depth + 1) }
    }
    walk(root, parent: nil, depth: 0)
    let record = screenshotRecord(out) { AnyHashable(ObjectIdentifier($0)) }
    (nodes, frameless) = (record.nodes, record.frameless)
    let complete = screenshotChildrenRecorded(out) { ObjectIdentifier($0) }
    members = { complete[ObjectIdentifier($0)] }
  }

  /// The guard's verdict; `corrected`, a Chromium-family app's hit-test taken again after `stalePointCorrectionMs` (#442).
  func verdict(at point: CGPoint, shift: CGVector = .zero, hit: El?, corrected: (() -> El?)? = nil) -> StalePointVerdict<El> {
    stalePointVerdict(at: point, windowShift: shift, nodes: nodes, frameless: frameless, recorded: members, hit: hit,
                      correctedHit: corrected.map { again in { WindowHit(element: again(), place: .observedWindow(inPopover: false)) } },
                      reads: reads)
  }
}

private let controlFrame = CGRect(x: 100, y: 100, width: 40, height: 30)
private let point = CGPoint(x: 120, y: 115)

/// The scenes: what lies beneath the inert layer (an AXGroup over the control, the hit on it), what changes, and which of
/// main's rules judges it. The control under test (`A`) is re-created in place (`B`) with the case's labels.
private enum Scene: String, CaseIterable {
  /// #433's loop, one control beneath, in a page; the click's first check (the guard's), the element route pressing the
  /// layer, the hit (CfT's route).
  case beneath
  /// The same in a native window, moved by 30 pt since the screenshot.
  case nativeShifted
  /// The spike's trap: a checkbox `V` beneath too, alive, judged after A. Main kept on A; V is never taken in its place.
  case promote
  /// A checkbox `V` judged first, moved away since; A judged second. Main kept on A.
  case second
  /// A Chromium-family app: #442 takes the hit again, and it names the replacement through the layer.
  case corrected
  /// `promote` on Chromium, the second hit naming V: #442 takes V, alive, for the control beneath. Main's keep on V.
  case retarget
  /// Chromium, a link `M` recorded elsewhere slid over the point, the second hit naming it: #442 refuses
  /// `otherControlOnTop`. Main's refusal.
  case onTop
  /// Chromium, #442's named candidate re-created: the loop kept A on its handle, then A died in a race (its role,
  /// actions and parent still read, its frame and handle gone) and the second hit named its text `T`, whose parent read
  /// fails on the way back; #442 judges A again and takes the replacement for it.
  case named
  /// A menu item beneath (Chrome's menu, the walk hanging it under the page's groups): #454's route reads it.
  case menu
  /// A pop-up button beneath: #458's route reads it.
  case popUp
  /// The element route after a wait (`StalePointGate`): the first check kept A on its handle, then A was re-created; the
  /// recheck judged and the layer pressed, the label checked after the press check, on its keep.
  case gate
  /// The same, the route pressing the replacement: main's press check refuses it (#305's re-created identity, #521's
  /// veto) and keeps that reason.
  case gateReplacement
  /// `corrected` with the replacement's n-th parent read failing (the case's `fault`): main's rules read exactly what
  /// main reads, so a refusal main makes under it keeps its reason.
  case fault
}

/// The scenes judged by the element route's gate after a wait: the recheck is the verdict, read inside the gate.
private let gateScenes: Set<Scene> = [.gate, .gateReplacement]

/// One scene recorded with A's labels, then changed. -> the verdict, the element route's check of what it presses
/// (`StalePointGate.check`), what #454's and #458's routes read from a kept first check, and the elements a line names.
private struct Replay {
  let record: Record
  let verdict: StalePointVerdict<El>
  let press: StalePointRecord
  /// #454's recorded item and #458's recorded pop-up, read from the first check's verdict only where its outcome kept
  /// (as the click's routes read it); nil otherwise.
  let menu: El?
  let popUp: El?
  let names: [ObjectIdentifier: String]
  /// A's recorded node, for the label's class.
  let recorded: ScreenshotNode<El>
  let original: El
  let replacement: El
  let layer: El
  let other: El?
}

private func replay(_ scene: Scene, then: [StalePointLabelPart: Slot], now: [StalePointLabelPart: Slot], fault: Int = 0) -> Replay {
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
  let role = scene == .menu ? kAXMenuItemRole : scene == .popUp ? kAXPopUpButtonRole : "AXButton"
  func control(_ slots: [StalePointLabelPart: Slot]) -> El {
    let el = El(role, controlFrame, actions: ["AXPress"])
    for (part, slot) in slots { el.slots[part] = slot }
    return el
  }
  let original = control(then)
  var other: El?
  var text: El?
  var onTop: El?
  switch scene {
  case .promote, .retarget:
    // V earlier in the walk: A, the later at the same depth, is judged first.
    let v = El("AXCheckBox", controlFrame.insetBy(dx: -4, dy: -4), title: .delete, actions: ["AXPress"])
    bar.add(v)
    bar.add(original)
    other = v
  case .second:
    let v = El("AXCheckBox", controlFrame.insetBy(dx: -4, dy: -4), title: .delete, actions: ["AXPress"])
    bar.add(original)
    bar.add(v)
    other = v
  case .named:
    let t = El("AXStaticText", CGRect(x: 102, y: 102, width: 8, height: 8))
    original.add(t)
    bar.add(original)
    text = t
  case .onTop:
    let m = El("AXLink", CGRect(x: 300, y: 100, width: 40, height: 30), title: .delete, actions: ["AXPress"])
    bar.add(original)
    bar.add(m)
    onTop = m
  default:
    bar.add(original)
  }
  let layer = El("AXGroup", controlFrame)
  bar.add(layer)
  let record = Record(window)
  let replacement = control(now)
  let posted = CGPoint(x: point.x + shift.dx, y: point.y + shift.dy)
  func recreate() {
    if scene == .nativeShifted {
      for el in [window, bar, original, layer] { el.frame = el.frame?.offsetBy(dx: shift.dx, dy: shift.dy) }
    }
    original.destroy()
    replacement.frame = controlFrame.offsetBy(dx: shift.dx, dy: shift.dy)
    bar.add(replacement)
  }
  // The gate's scenes: the first check, before the re-creation, on the original.
  let firstKept = gateScenes.contains(scene) ? record.verdict(at: posted, hit: layer) : nil
  // `named`: recorded and kept on its handle by #433's loop; the race comes before #442's second hit (`corrected` below).
  if scene != .named { recreate() }
  if scene == .second { other?.frame = other?.frame?.offsetBy(dx: 200, dy: 0) }
  if scene == .onTop { onTop?.frame = controlFrame }
  if scene == .fault { replacement.failingParentRead = fault }
  let corrected: (() -> El?)?
  switch scene {
  case .corrected, .fault: corrected = { replacement }
  case .retarget: corrected = { other }
  case .onTop: corrected = { onTop }
  case .named:
    corrected = {
      // A dies between #433's loop and #442's second hit: its handle gone, its last reads answering; the replacement takes
      // its place; and the text's next parent read (#442's, after `firstActing`'s) fails.
      (original.zombie, original.frame) = (true, nil)
      bar.add(replacement)
      text?.failingParentRead = 2
      return text
    }
  default: corrected = nil
  }
  // What the element route presses: the layer (the hit), or after a wait the layer or the replacement.
  let pressed = scene == .gateReplacement ? replacement : layer
  let verdict: StalePointVerdict<El>
  let press: StalePointRecord
  var menu: El?
  var popUp: El?
  if let firstKept {
    var rechecked: StalePointVerdict<El>?
    let gate = StalePointGate(first: firstKept, firstMs: 0) {
      let again = record.verdict(at: posted, shift: shift, hit: layer)
      rechecked = again
      return StalePointRecheck(again)
    }
    press = gate.check(pressed, waited: true, now: { 0 }, reads: reads).record
    verdict = rechecked!
  } else {
    verdict = record.verdict(at: posted, shift: shift, hit: layer, corrected: corrected)
    press = StalePointGate(first: verdict, firstMs: 0) { StalePointRecheck(verdict) }.check(pressed, waited: false, now: { 0 }, reads: reads).record
    // #454's and #458's routes read the first check only where it kept (Input.swift: `stale.refusal == nil`).
    if stalePointOutcome(verdict, ms: 0, reads: reads).refusal == nil {
      menu = recordedMenuItems(verdict).identified?.element
      popUp = recordedPopUp(verdict, same: { $0 === $1 })?.element
    }
  }
  var names: [ObjectIdentifier: String] = [ObjectIdentifier(original): "A", ObjectIdentifier(replacement): "B", ObjectIdentifier(layer): "L"]
  if let other { names[ObjectIdentifier(other)] = "V" }
  if let onTop { names[ObjectIdentifier(onTop)] = "M" }
  if let text { names[ObjectIdentifier(text)] = "T" }
  return Replay(record: record, verdict: verdict, press: press, menu: menu, popUp: popUp, names: names,
                recorded: record.nodes.first { $0.element === original }!, original: original, replacement: replacement, layer: layer,
                other: other)
}

/// A line: the verdict (reason, kept/refused, identity, node, current, the control beneath, how it was found, whether the
/// refusal is its, the hit's correction, the control on top), the press gate's reason and kept/refused, what #454's and
/// #458's routes read, and the meta's `labelUnverified` on the verdict's record and the press gate's (from the wire, so
/// main's #521 flags are main's).
private func line(_ r: Replay) -> String {
  func name(_ el: El?) -> String { el.map { r.names[ObjectIdentifier($0)] ?? "?" } ?? "-" }
  let v = r.verdict, p = r.press
  return [v.reason.rawValue, v.refused ? "R" : "K", v.identity?.rawValue ?? "-", name(v.node?.element), name(v.current),
          name(v.underlying?.element), v.underlyingIdentity?.rawValue ?? "-", v.underlyingRefused ? "U" : "-",
          v.hitCorrection?.rawValue ?? "-", name(v.onTop),
          p.reason.rawValue, p.verdict == .refused ? "R" : "K", name(r.menu), name(r.popUp),
          flagged(v) ? "F" : "-", p.wire["labelUnverified"] as? Bool == true ? "F" : "-"].joined(separator: ",")
}

/// How the label compares under 1146's three-valued reads, the first part either side carries deciding (a control: its
/// title, then its description); written here independently of the engine's `recreatedLabelCheck`.
private enum Class: String, CaseIterable { case verified, differ, unknown, oneSided, none }

private func labelClass(_ node: ScreenshotNode<El>, _ now: El) -> Class {
  for part in [StalePointLabelPart.title, .description] {
    let then = node.strictLabel(part), live = reads.readStrictLabel(now, part)
    if then == .null, live == .null { continue }
    guard case let .text(a) = then, case let .text(b) = live else { return .unknown }
    let (x, y) = (a.flatMap { $0.isEmpty ? nil : $0 }, b.flatMap { $0.isEmpty ? nil : $0 })
    if let x, let y { return x == y ? .verified : .differ }
    if x == nil, y == nil { continue }
    return .oneSided
  }
  return .none
}

/// Every case of a scene, in a fixed order: its name, A's labels then and the replacement's now, and the parent read that
/// fails (0: none).
private typealias Case = (key: String, then: [StalePointLabelPart: Slot], now: [StalePointLabelPart: Slot], fault: Int)

private func cases(_ scene: Scene) -> [Case] {
  var out: [Case] = []
  if scene == .fault {
    for (then, now) in [(Slot.open, Slot.open), (.absent, .absent)] { for fault in 0...4 {
      out.append(("\(then)>\(now)/\(fault)", [.title: then], [.title: now], fault))
    } }
    return out
  }
  for t in Slot.allCases { for d in Slot.allCases { for t2 in Slot.allCases { for d2 in Slot.allCases {
    out.append(("\(t)\(d)>\(t2)\(d2)", [.title: t, .description: d], [.title: t2, .description: d2], 0))
  } } } }
  return out
}

private let fixtureName = "Fixtures/underlying-label-main.txt"

/// The frozen lines: `O <id> <line>` gives each distinct line an id; `S <scene> <count> <id>*<run>,...` the scene's lines
/// in `cases` order, run-length coded.
private func mainLines(file: StaticString = #filePath) throws -> [Scene: [String]] {
  let url = URL(fileURLWithPath: "\(file)").deletingLastPathComponent().appendingPathComponent(fixtureName)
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

private func flagged(_ v: StalePointVerdict<El>) -> Bool { StalePointRecord(v, ms: 0).wire["labelUnverified"] as? Bool == true }

final class UnderlyingLabelVerifiedTests: XCTestCase {
  /// The spike's repro (`testTheControlBeneathAnInertLayerIsMatchedTheSameWay`): a transparent group over a button, the
  /// hit on the group, the button re-created in place with its recorded title non-text (a CFNumber) and none now. Main
  /// kept the point with the control beneath `recreated`, and the click passed through the layer to the replacement. Now
  /// it refuses as #433 refuses a control beneath gone, the label veto's, the button still the control beneath.
  func testTheSpikesReproRefuses() {
    let r = replay(.beneath, then: [.title: .nonText], now: [:])
    XCTAssertEqual(r.recorded.label(.title), .text(nil), "the record reads the numeric title as main did")
    XCTAssertEqual(r.recorded.strictLabel(.title), .nonText)
    XCTAssertTrue(r.verdict.node?.element === r.layer, "the deepest node is the layer")
    XCTAssertEqual(r.verdict.reason, .nodeGone)
    XCTAssertTrue(r.verdict.refused)
    XCTAssertTrue(r.verdict.underlyingRefused)
    XCTAssertTrue(r.verdict.underlying?.element === r.original, "the control beneath is main's, the button")
    XCTAssertNil(r.verdict.underlyingIdentity, "nothing named as found for it")
    XCTAssertTrue(r.verdict.current === r.layer, "the layer itself is main's, on its handle")
    XCTAssertEqual(r.press.verdict, .refused)
    let outcome = stalePointOutcome(r.verdict, ms: 0, reads: reads)
    XCTAssertEqual(outcome.refusal?.errorName, "screenChangedSinceScreenshot")
    XCTAssertEqual(outcome.refusal?.message,
                   "The screen changed since the screenshot: the point lies on an AXGroup that does not act on its own, over the AXButton the screenshot showed there, which a click passes through to; that control is gone or was replaced. Nothing was sent. Call getScreenshot for a new screenshot and aim again from what it shows; the same point would reach whatever lies under the AXGroup now.")
    XCTAssertEqual(outcome.record.wire as NSDictionary, ["verdict": "refused", "reason": "nodeGone", "identity": "handle", "recordedRole": "AXGroup",
                                                         "hitRole": "AXGroup", "underlyingRole": "AXButton", "labelUnverified": true,
                                                         "ms": 0] as NSDictionary)
    // A verified replacement keeps as on main, through the layer.
    let verified = replay(.beneath, then: [.title: .open], now: [.title: .open])
    XCTAssertFalse(verified.verdict.refused)
    XCTAssertEqual(verified.verdict.underlyingIdentity, .recreated)
    XCTAssertFalse(flagged(verified.verdict))
  }

  /// No other control is promoted (the spike's `testAVetoInsideTheLoopWouldPromoteTheNextControl`): with a checkbox V
  /// beneath too, alive and judged after A, main kept on A; the veto refuses the verdict for A, never keeping on V, which
  /// would keep on its own. #442's named candidate likewise: A kept on its handle by #433's loop, then re-created in a race
  /// and taken again by #442 through its replacement, refuses for A rather than standing on the loop's judgment of a
  /// handle now gone.
  func testNoOtherControlIsPromoted() {
    let r = replay(.promote, then: [.title: .nonText], now: [:])
    let targets = underlyingTargets(of: r.record.nodes.first { $0.element === r.layer }!, current: r.layer, at: point,
                                    in: r.record.nodes, reads)
    XCTAssertEqual(targets.map(\.role), ["AXButton", "AXCheckBox"], "A judged first, V after it")
    XCTAssertTrue(r.verdict.refused)
    XCTAssertEqual(r.verdict.reason, .nodeGone)
    XCTAssertTrue(flagged(r.verdict))
    XCTAssertTrue(r.verdict.underlying?.element === r.original, "refused for A, never kept on V")
    let v = r.record.nodes.first { $0.element === r.other }!
    XCTAssertNil(underlyingRefusal(v, at: point, windowShift: .zero, hit: r.layer, nodes: r.record.nodes, frameless: r.record.frameless,
                                   recorded: r.record.members, reads).refusal, "V alone would keep: the refusal is A's")
    // #442's named candidate.
    let named = replay(.named, then: [.title: .nonText], now: [:])
    XCTAssertEqual(named.verdict.reason, .nodeGone)
    XCTAssertTrue(named.verdict.underlyingRefused)
    XCTAssertTrue(flagged(named.verdict))
    XCTAssertTrue(named.verdict.underlying?.element === named.original)
    XCTAssertEqual(named.verdict.hitCorrection, .changed, "the second hit, A's text, was judged")
    let namedVerified = replay(.named, then: [.title: .open], now: [.title: .open])
    XCTAssertFalse(namedVerified.verdict.refused)
    XCTAssertEqual(namedVerified.verdict.underlyingIdentity, .recreated, "#442 took the replacement for A: the path is reached")
  }

  /// The click's first check (`stalePointGuard`, which runs `stalePointVerdict` with no deferral, so the label checks run
  /// before it returns): the refusal is decided inside the guard, with nothing left pending for a route, so the click
  /// throws it before #454's menu-item route or #458's pop-up route (Input.swift runs both only on `stale.refusal == nil`)
  /// reads the control beneath; and a route handed the refused verdict all the same names nothing from it, neither the
  /// control beneath nor any other recorded item or pop-up at the point. Under the recheck's binding (`StalePointGate`)
  /// the same verdict keeps with its one check pending, which the gate runs after the press check.
  func testTheFirstCheckRefusesInsideTheGuardBeforeAnyRouteReadsIt() {
    XCTAssertFalse(StalePointLabelChecks.deferred, "the guard's binding")
    for scene in [Scene.menu, .popUp] {
      let r = replay(scene, then: [.title: .nonText], now: [:])
      XCTAssertTrue(r.verdict.refused, "\(scene)")
      XCTAssertTrue(r.verdict.labelChecks.isEmpty, "\(scene): nothing pending past the guard")
      XCTAssertTrue(flagged(r.verdict), "\(scene)")
      XCTAssertTrue(r.verdict.underlying?.element === r.original, "\(scene): the refusal names the control beneath")
      XCTAssertNotNil(stalePointOutcome(r.verdict, ms: 0, reads: reads).refusal, "\(scene): the click throws it")
      XCTAssertNil(r.menu, "\(scene): #454's route not reached")
      XCTAssertNil(r.popUp, "\(scene): #458's route not reached")
      let items = recordedMenuItems(r.verdict)
      XCTAssertNil(items.identified, "\(scene)")
      XCTAssertTrue(items.holding.isEmpty, "\(scene): no recorded row stands in")
      XCTAssertNil(recordedPopUp(r.verdict, same: { $0 === $1 }), "\(scene)")
      let holds = recordedHolds(r.verdict, same: { $0 === $1 })
      XCTAssertFalse(holds(r.original) || holds(r.replacement) || holds(r.layer), "\(scene)")
      // The verified case: the route reads main's control beneath.
      let verified = replay(scene, then: [.title: .open], now: [.title: .open])
      XCTAssertTrue((scene == .menu ? verified.menu : verified.popUp) === verified.original, "\(scene): main's reader")
    }
    let deferred = StalePointLabelChecks.$deferred.withValue(true) { replay(.beneath, then: [.title: .nonText], now: [:]) }
    XCTAssertFalse(deferred.verdict.refused, "the recheck's binding leaves the check to the gate")
    XCTAssertEqual(deferred.verdict.labelChecks.count, 1)
    let gate = replay(.gate, then: [.title: .nonText], now: [:])
    XCTAssertEqual(gate.press.verdict, .refused, "the gate runs it after the press check")
    XCTAssertEqual(gate.press.wire["labelUnverified"] as? Bool, true)
  }

  /// The differential (the ruling's proof, as #521's): every scene's every case against main's own line (c20867ba5,
  /// frozen). A line may differ only as main's keep through a re-created control beneath turned into a refusal of that same
  /// control, with nothing found in its place, in a case whose label never verified; the press gate's line with it (the
  /// verdict's refusal), or after a wait its keep of main's press. No verified case changes, no refusal of main's, and no
  /// target: the node, its finding, the control beneath and what the routes read are main's wherever the head keeps.
  func testOnlyUnverifiedKeepsBeneathALayerTurnIntoRefusals() throws {
    let record = ProcessInfo.processInfo.environment["CUA_RECORD_UNDERLYING_LABEL_MAIN"]
    var scenes: [Scene: [String]] = [:]
    var flips: [String: Int] = [:]
    let main = record == nil ? try mainLines() : [:]
    for scene in Scene.allCases {
      let all = cases(scene)
      var frozen: [String] = []
      if record == nil {
        guard let lines = main[scene] else { XCTFail("no frozen lines for \(scene)"); continue }
        guard lines.count == all.count else { XCTFail("\(scene): \(lines.count) frozen lines for \(all.count) cases"); continue }
        frozen = lines
      }
      var lines: [String] = []
      for (index, c) in all.enumerated() {
        let r = replay(scene, then: c.then, now: c.now, fault: c.fault)
        let head = line(r)
        lines.append(head)
        guard record == nil else { continue }
        let was = frozen[index]
        let m = was.split(separator: ",").map(String.init), h = head.split(separator: ",").map(String.init)
        let verdictChanged = Array(h[0...9]) != Array(m[0...9])
        let pressChanged = Array(h[10...11]) != Array(m[10...11])
        // The meta's `labelUnverified` is set on exactly the records the veto changed; elsewhere it is main's (#521's).
        XCTAssertEqual(h[14], verdictChanged ? "F" : m[14], "the verdict's flag: \(scene) \(c.key)")
        XCTAssertEqual(h[15], pressChanged ? "F" : m[15], "the press gate's flag: \(scene) \(c.key)")
        if head == was { continue }
        let what = "\(scene) \(c.key): main \(was), head \(head)"
        let cls = labelClass(r.recorded, r.replacement)
        XCTAssertNotEqual(cls, .verified, what)
        XCTAssertNotEqual(cls, .differ, what)
        flips["\(scene) \(cls)", default: 0] += 1
        if verdictChanged {
          // main: kept through a re-created control beneath; head: that control refused as gone, everything else main's.
          XCTAssertEqual([m[1], m[6], m[7], m[14]], ["K", "recreated", "-", "-"], what)
          XCTAssertEqual(Array(h[0...1]), ["nodeGone", "R"], what)
          XCTAssertEqual(Array(h[2...5]), Array(m[2...5]), "the node, its finding and the control beneath main's: \(what)")
          XCTAssertEqual(Array(h[6...7]), ["-", "U"], what)
          XCTAssertEqual(Array(h[8...9]), Array(m[8...9]), what)
          XCTAssertEqual(Array(h[10...13]), ["nodeGone", "R", "-", "-"], "the press gate refuses with it, no route reads it: \(what)")
        } else {
          // After a wait: main's verdict, and main's kept press refused by the check the gate runs after it.
          XCTAssertTrue(gateScenes.contains(scene), what)
          XCTAssertEqual(m[6], "recreated", what)
          XCTAssertEqual(m[11], "K", what)
          XCTAssertEqual(Array(h[10...11]), ["nodeGone", "R"], what)
          XCTAssertEqual(Array(h[12...13]), Array(m[12...13]), what)
        }
      }
      scenes[scene] = lines
    }
    if let record {
      try write(scenes, to: URL(fileURLWithPath: record))
      return
    }
    print("UNDERLYING709 flips: \(flips.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", "))")
    XCTAssertEqual(flips, expectedFlips, "the lines that turned into refusals, by scene and class")
  }
}

/// The flips the differential expects, by scene and class: in every scene where main kept through a re-created control
/// beneath, each unverified shape it kept (of 2401: 25 none, 432 one-sided, 1728 unknown, 1688 of which main kept),
/// after a wait on the press of the layer; none where #442 took a live control (`retarget`) or refused (`onTop`), nor
/// where main's press check already refused the replacement (`gateReplacement`); `fault`: the `none` shape on the four
/// faults main kept through.
private let expectedFlips: [String: Int] = {
  var flips: [String: Int] = ["fault none": 4]
  for scene in ["beneath", "nativeShifted", "promote", "second", "corrected", "named", "menu", "popUp", "gate"] {
    (flips["\(scene) none"], flips["\(scene) oneSided"], flips["\(scene) unknown"]) = (25, 432, 1688)
  }
  return flips
}()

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
    "# UnderlyingLabelVerifiedTests.testOnlyUnverifiedKeepsBeneathALayerTurnIntoRefusals: main's own line for every case,",
    "# written by the test with CUA_RECORD_UNDERLYING_LABEL_MAIN=<this file> on main's engine source (c20867ba5, before #709)",
    "# with this test file in place. A line: the verdict's reason, kept/refused, identity, node, current, control beneath,",
    "# its identity, whether the refusal is its (U), the hit's correction, the control on top; the press gate's reason and",
    "# kept/refused; what #454's and #458's routes read from a kept first check; the verdict's and the press gate's",
    "# labelUnverified (F). Elements: A (the control beneath), B (its replacement), L (the layer), V (another control",
    "# beneath), M (a control slid on top), T (A's text).",
    "# O <id> <line>; S <scene> <cases> <id>*<run>,... in the test's case order.",
  ]
  let text = (header + outcomes.enumerated().map { "O \($0.offset) \($0.element)" } + body).joined(separator: "\n") + "\n"
  try text.write(to: url, atomically: true, encoding: .utf8)
}
