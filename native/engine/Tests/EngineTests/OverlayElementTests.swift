import ApplicationServices
import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// #470 (OverlayElement.swift; PopUpPoint.swift's `browserPopUpElement` and `browserViewOutcome`): an element click by token
// on a row of Chrome's omnibox popup or a button of its permission prompt is carried by #453's overlay route or refused,
// never left to route 3 or 4; every other element click is decided by comparisons of data in memory, reading nothing.
// And an element click on a Chromium view's own pop-up button (site information, tab search) is refused in shared mode
// with the app behind, as the coordinate click on it is, and elsewhere keeps main's route, its answer saying when Chrome
// brought itself to the front, in the coordinate click's words. Fakes shaped as the spike's counted run found them
// (49238486868): the omnibox row an AXStaticText labelled by its value under the "Omnibox Popup" web area's AXList, the
// prompt's buttons AXButtons titled "Allow" and "Block" under an alert dialog, each in its own window (49) over the
// browser window (28) at its layer; site information and tab search AXPopUpButtons whose AXDOMClassList reads.

final class OverlayElementTests: XCTestCase {
  private final class Node {
    let role: String
    var title: String?
    var description: String?
    var value: String?
    var frame: CGRect?
    var enabled: OverlayEnabledRead = .absent
    var gone = false
    var roleNow: String?
    var null: Set<StalePointLabelPart> = []
    var nonText: Set<StalePointLabelPart> = []
    var viewClass: PopUpViewClass = .answered
    var hasPopup: Bool?
    /// Held strongly (no child links, so no cycle): a toolbar's group lives as long as its buttons.
    var parent: Node?

    init(_ role: String, title: String? = nil, description: String? = nil, value: String? = nil, frame: CGRect? = nil,
         parent: Node? = nil) {
      (self.role, self.title, self.description, self.value, self.frame, self.parent) = (role, title, description, value, frame, parent)
    }
  }

  private let app: pid_t = 501
  private let browserWindow: CGWindowID = 28
  private let popupWindow: CGWindowID = 49
  private let rowFrame = CGRect(x: 515, y: 156, width: 426, height: 40)
  private lazy var popupListed = ListedWindow(number: popupWindow, owner: app, layer: 0, bounds: CGRect(x: 499, y: 56, width: 458, height: 298))
  private lazy var browserListed = ListedWindow(number: browserWindow, owner: app, layer: 0, bounds: CGRect(x: 400, y: 30, width: 620, height: 720))
  private lazy var cover = ListedWindow(number: 36, owner: 300, layer: 0, bounds: CGRect(x: 0, y: 40, width: 380, height: 300))
  /// The on-screen list now (nil: the read fails), and how often it was read.
  private lazy var listNow: [ListedWindow]? = [cover, popupListed, browserListed]
  private var listReads = 0
  /// Every AX read the fakes answered.
  private var axReads = 0

  private var reads: OverlayReads<Node> {
    let count = { [unowned self] in axReads += 1 }
    let label: (Node, StalePointLabelPart) -> StalePointLabelRead = { node, part in
      count()
      if node.gone { return .unreadable }
      if node.null.contains(part) { return stalePointLabelRead(kCFNull, .success) }
      if node.nonText.contains(part) { return stalePointStrictLabelRead(nonTextLabelSlot, .success) }
      switch part {
      case .title: return .text(node.title)
      case .description: return .text(node.description)
      case .value: return .text(node.value)
      }
    }
    let stale = StalePointReads<Node>(
      role: { count(); return $0.gone ? nil : $0.roleNow ?? $0.role }, frame: { count(); return $0.gone ? nil : $0.frame },
      parent: { count(); return $0.parent }, children: { _ in nil }, title: { $0.title }, description: { $0.description }, value: { $0.value },
      label: label, same: { $0 === $1 }, gone: { count(); return $0.gone }, strictLabel: label)
    return OverlayReads(stale: stale, enabled: { count(); return $0.enabled })
  }

  private var popUpReads: PopUpReads<Node> {
    let count = { [unowned self] in axReads += 1 }
    return PopUpReads(role: { count(); return $0.role }, parent: { count(); return $0.parent }, children: { _ in [] }, enabled: { _ in true },
                      actions: { _ in ["AXPress", "AXShowMenu"] }, frame: { $0.frame }, expanded: { _ in nil }, same: { $0 === $1 },
                      viewClass: { count(); return $0.viewClass }, hasPopup: { count(); return $0.hasPopup })
  }

  private func windowsNow() -> [ListedWindow]? {
    listReads += 1
    return listNow
  }

  private func freshMeta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  /// A real `ElementIdentity`, as the walk makes it from the element's attribute values (ruling 1066, finding 1).
  private func identity(_ role: String, title: String? = nil, description: String? = nil, value: CFTypeRef? = nil) -> ElementIdentity {
    var values: [String: CFTypeRef] = [kAXRoleAttribute: role as CFString]
    if let title { values[kAXTitleAttribute] = title as CFString }
    if let description { values[kAXDescriptionAttribute] = description as CFString }
    if let value { values[kAXValueAttribute] = value }
    return ElementIdentity(ElementData(values: values), pid: app)
  }

  private func path(_ nodes: [(String, String?, String?)]) -> [OverlayPathNode] {
    nodes.map { OverlayPathNode(role: $0.0, title: $0.1, subrole: $0.2) }
  }

  /// The browser window's root, then the omnibox popup's tree down to `last` (the row by default).
  private func omniboxPath(_ last: (String, String?, String?) = ("AXStaticText", nil, nil)) -> [OverlayPathNode] {
    path([("AXWindow", "probe470 page", "AXStandardWindow"), ("AXGroup", nil, nil), ("AXGroup", nil, nil), ("AXWebArea", omniboxPopupTitle, nil),
          ("AXScrollArea", nil, nil), ("AXGroup", nil, nil), ("AXList", nil, nil), last])
  }

  private func permissionPath(_ last: (String, String?, String?) = ("AXButton", "Allow", nil)) -> [OverlayPathNode] {
    path([("AXWindow", "probe470 page", "AXStandardWindow"), ("AXGroup", nil, nil), ("AXGroup", nil, alertDialogSubrole), last])
  }

  private struct Row {
    let node: Node
    let identity: ElementIdentity
    let path: [OverlayPathNode]
  }

  private func omniboxRow() -> Row {
    let label = "probe470 page http://127.0.0.1:49186/results-beta location from history, 4 of 4"
    let node = Node("AXStaticText", title: "", description: "", value: label, frame: rowFrame)
    return Row(node: node, identity: identity("AXStaticText", title: "", description: "", value: label as CFString), path: omniboxPath())
  }

  private func promptButton(_ title: String = "Allow") -> Row {
    let node = Node("AXButton", title: title, description: title, frame: CGRect(x: 754, y: 233, width: 67, height: 36))
    node.enabled = .enabled
    return Row(node: node, identity: identity("AXButton", title: title, description: title), path: permissionPath(("AXButton", title, nil)))
  }

  private func facts(_ row: Row, window: CGWindowID? = nil, windowFrame: CGRect? = nil, observed: CGWindowID? = nil,
                     identity: ElementIdentity? = nil, frame: CGRect?? = .none) -> OverlayElementFacts<Node> {
    OverlayElementFacts(element: row.node, identity: identity ?? row.identity, frame: frame ?? row.node.frame, window: window ?? popupWindow,
                        windowFrame: windowFrame ?? popupListed.bounds, observedWindow: observed ?? browserWindow,
                        listedThen: [cover, popupListed, browserListed])
  }

  private func decide(_ row: Row, _ facts: OverlayElementFacts<Node>? = nil, path: [OverlayPathNode]? = nil, chromium: Bool = true)
    -> OverlayPoint<Node> {
    overlayElementPoint(facts ?? self.facts(row), path: path ?? row.path, chromium: chromium, pids: [app], windowsNow: windowsNow, reads: reads)
  }

  private func refusal(_ decision: OverlayPoint<Node>) -> OverlayRefusal? {
    if case .refuse(let why, _, _, _, _) = decision { return why }
    return nil
  }

  private func click(_ decision: OverlayPoint<Node>, shown: @escaping (CGWindowID) -> Bool?, meta: inout InputMeta,
                     prepare: @escaping (Node) throws -> Void = { _ in }, onPress: @escaping (Node, String) -> AXError) throws -> Bool {
    var clock = 0.0
    return try overlayClick(decision, app: "Google Chrome", reads: reads, windowShown: shown, now: { clock }, sleep: { clock += $0 },
                            prepare: prepare, beforePress: {}, perform: onPress, meta: &meta)
  }

  // MARK: The route

  /// The omnibox row and the prompt's button, in a window of the app's over the observed one: #453's overlay route, the
  /// token's own element pressed with AXPress, nothing posted, success once the overlay's window has left the screen, the
  /// meta naming the element as the signal.
  func testAnOmniboxRowAndAPromptButtonGoByTheOverlayRouteConfirmedByTheOverlayClosing() throws {
    for (kind, row) in [(OverlayKind.omniboxPopup, omniboxRow()), (.permissionBubble, promptButton())] {
      let decision = decide(row)
      guard case .deliver(let target) = decision else { XCTFail("\(kind): delivered, not \(decision)"); continue }
      XCTAssertEqual(target.kind, kind)
      XCTAssertEqual(target.window, popupWindow)
      XCTAssertEqual(target.by, .element)
      var open = true
      var pressed: [(Node, String)] = []
      var meta = freshMeta()
      XCTAssertTrue(try click(decision, shown: { $0 == self.popupWindow ? open : nil }, meta: &meta) { node, action in
        pressed.append((node, action))
        open = false
        return .success
      }, "\(kind)")
      XCTAssertEqual(pressed.count, 1)
      XCTAssertTrue(pressed.first?.0 === row.node, "\(kind): the token's own element")
      XCTAssertEqual(pressed.first?.1, "AXPress")
      XCTAssertEqual(meta.inputRoute, .action)
      let wire = meta.wire["overlayClick"] as? [String: Any]
      XCTAssertEqual(wire?["by"] as? String, "element")
      XCTAssertEqual(wire?["kind"] as? String, kind.rawValue)
      XCTAssertEqual(wire?["confirmed"] as? Bool, true)
      XCTAssertEqual(wire?["route"] as? String, "action")
    }
  }

  /// The press taken but the overlay's window still showing after the whole wait: `clickUnconfirmed`, never a plain ok.
  func testTheOverlayStillShowingAnswersUnconfirmed() {
    let decision = decide(promptButton())
    var meta = freshMeta()
    XCTAssertThrowsError(try click(decision, shown: { _ in true }, meta: &meta) { _, _ in .success }) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "clickUnconfirmed")
    }
    XCTAssertEqual((meta.wire["overlayClick"] as? [String: Any])?["confirmed"] as? Bool, false)
  }

  /// An ordinary element click (its window the observed one), a non-Chromium app's, and an element whose window number
  /// did not read: main's route, decided with nothing read, the window list included (#192).
  func testAnOrdinaryElementClickKeepsMainsRouteAndReadsNothing() {
    let row = omniboxRow()
    let cases: [(String, OverlayPoint<Node>)] = [
      ("the observed window", decide(row, facts(row, window: browserWindow))),
      ("no window number", decide(row, OverlayElementFacts(element: row.node, identity: row.identity, frame: rowFrame, window: nil,
                                                           windowFrame: nil, observedWindow: browserWindow, listedThen: nil))),
      ("no screenshot", decide(row, OverlayElementFacts(element: row.node, identity: row.identity, frame: rowFrame, window: popupWindow,
                                                        windowFrame: nil, observedWindow: nil, listedThen: nil))),
      ("not Chromium", decide(row, chromium: false)),
    ]
    for (what, decision) in cases {
      guard case .notOverlay = decision else { XCTFail("\(what): main's route, not \(decision)"); continue }
    }
    XCTAssertEqual(axReads, 0)
    XCTAssertEqual(listReads, 0)
    XCTAssertTrue(overlayElementGate(window: popupWindow, observedWindow: browserWindow, chromium: true))
    XCTAssertFalse(overlayElementGate(window: browserWindow, observedWindow: browserWindow, chromium: true))
    XCTAssertFalse(overlayElementGate(window: popupWindow, observedWindow: browserWindow, chromium: false))
  }

  /// Other overlays of the app's (a `<datalist>` list, tab search's rows in their own web area, a bubble's view) keep
  /// main's route, read nothing more.
  func testOtherOverlaysKeepMainsRoute() {
    let row = omniboxRow()
    let others: [(String, [OverlayPathNode])] = [
      ("datalist", path([("AXWindow", nil, nil), ("AXGroup", nil, nil), ("AXScrollArea", nil, nil), ("AXList", "Autofill", nil), ("AXStaticText", nil, nil)])),
      ("tab search", path([("AXWindow", nil, nil), ("AXGroup", nil, nil), ("AXWebArea", "Tab Search", nil), ("AXList", nil, nil), ("AXStaticText", nil, nil)])),
      ("bubble", path([("AXWindow", nil, nil), ("AXGroup", nil, nil), ("AXGroup", nil, "AXUnknown"), ("AXButton", "Cookies", nil)])),
    ]
    for (what, others) in others {
      guard case .notOverlay = decide(row, path: others) else { XCTFail("\(what): main's route"); continue }
    }
    XCTAssertNil(overlayElementCandidate(omniboxPath() + path([("AXWebArea", omniboxPopupTitle, nil)])), "two pages: no omnibox")
    XCTAssertEqual(axReads, 0)
    XCTAssertEqual(listReads, 0)
  }

  /// Ruling 1066, finding 2: an ID naming the overlay's list, its dialog or a group that holds its rows is refused with
  /// nothing sent, never pressed (its press would land on whichever child Chromium takes) and never left to route 3.
  func testAContainerIDIsRefusedNeverPressed() {
    let list = Node("AXList", frame: CGRect(x: 515, y: 116, width: 426, height: 160))
    let dialog = Node("AXGroup", frame: CGRect(x: 600, y: 120, width: 300, height: 160))
    let cases: [(Row, OverlayKind)] = [
      (Row(node: list, identity: identity("AXList"), path: Array(omniboxPath().dropLast())), .omniboxPopup),
      (Row(node: dialog, identity: identity("AXGroup"), path: Array(permissionPath().dropLast())), .permissionBubble),
      (Row(node: Node("AXWebArea", title: omniboxPopupTitle, frame: rowFrame), identity: identity("AXWebArea", title: omniboxPopupTitle),
           path: Array(omniboxPath().prefix(4))), .omniboxPopup),
    ]
    for (row, kind) in cases {
      let decision = decide(row)
      XCTAssertEqual(refusal(decision), .notARow, "\(row.identity.role)")
      if case .refuse(_, let refusedKind, let window, let by, _) = decision {
        XCTAssertEqual(refusedKind, kind)
        XCTAssertEqual(window, popupWindow)
        XCTAssertEqual(by, .element)
      }
      XCTAssertEqual(overlayElementRefused(app: "Google Chrome", why: .notARow, kind: kind).errorName, "invalidArguments")
    }
    XCTAssertEqual(axReads, 0, "refused before any read")
  }

  /// The overlay must be on screen now, the app's, in front of the observed window at its layer: a list that does not
  /// read, a window gone from it or behind the observed one, another process's, or at another layer refuses with nothing
  /// sent, never route 3.
  func testTheOverlayMustShowOverTheObservedWindowNow() {
    let row = promptButton()
    let lists: [(String, [ListedWindow]?, OverlayRefusal)] = [
      ("unread", nil, .notOneOverlay),
      ("closed", [cover, browserListed], .notOneOverlay),
      ("behind", [cover, browserListed, popupListed], .notOneOverlay),
      ("another process's", [cover, ListedWindow(number: popupWindow, owner: 999, layer: 0, bounds: popupListed.bounds), browserListed], .notOneOverlay),
      ("transparent", [cover, ListedWindow(number: popupWindow, owner: app, layer: 0, bounds: popupListed.bounds, alpha: 0), browserListed], .notOneOverlay),
      ("above the layer", [cover, ListedWindow(number: popupWindow, owner: app, layer: 999, bounds: popupListed.bounds), browserListed], .unknownKind),
    ]
    for (what, list, why) in lists {
      listNow = list
      XCTAssertEqual(refusal(decide(row)), why, what)
      XCTAssertEqual(overlayElementRefused(app: "Google Chrome", why: why, kind: .permissionBubble).errorName, "screenChangedSinceScreenshot", what)
    }
  }

  // MARK: The token's identity (ruling 1066, finding 1)

  /// The identity's value is type-tagged by the lineage; the comparison decodes it. A string's text after "s:"; a number
  /// or a boolean is no text, so it never compares as text.
  func testTheIdentitysTypeTaggedValueIsDecoded() {
    let text = identity("AXStaticText", value: "results-beta, 4 of 4" as CFString)
    XCTAssertEqual(text.value, "s:results-beta, 4 of 4", "the lineage's tag, which a raw comparison would trip on")
    XCTAssertEqual(identityLabel(text, .value), .text("results-beta, 4 of 4"))
    XCTAssertEqual(identityLabel(identity("AXStaticText", value: 42 as CFNumber), .value), .nonText)
    XCTAssertEqual(identityLabel(identity("AXStaticText", value: kCFBooleanTrue), .value), .nonText)
    XCTAssertEqual(identityLabel(identity("AXStaticText"), .value), .text(nil))
    XCTAssertEqual(identityLabel(identity("AXButton", title: "Allow", description: "Allow site"), .title), .text("Allow"))
    XCTAssertEqual(identityLabel(identity("AXButton", title: "Allow", description: "Allow site"), .description), .text("Allow site"))
  }

  /// The row's live label against the token's: the same text delivers; another value, title or description, a value that
  /// is no text then or now, or a part that does not read now refuses `labelChanged`, nothing sent.
  func testTheLiveLabelMustBeTheTokensRecordedOne() {
    XCTAssertNotNil(deliver(decide(omniboxRow())))
    var row = omniboxRow()
    row.node.value = "probe470 page http://127.0.0.1:49186/results-alpha location from history, 3 of 4"
    XCTAssertEqual(refusal(decide(row)), .labelChanged, "another row now")
    row = omniboxRow()
    XCTAssertEqual(refusal(decide(row, facts(row, identity: identity("AXStaticText", title: "", description: "", value: 42 as CFNumber)))),
                   .labelChanged, "a recorded value that is no text")
    row = omniboxRow()
    row.node.nonText = [.value]
    XCTAssertEqual(refusal(decide(row)), .labelChanged, "a live value that is no text")
    let button = promptButton("Allow")
    button.node.title = "Block"
    XCTAssertEqual(refusal(decide(button)), .labelChanged, "Allow relabelled Block")
    let unread = promptButton()
    unread.node.null = [.title]
    XCTAssertEqual(refusal(decide(unread)), .labelChanged, "a title recorded as text that reads null now")
  }

  /// The review of 6c0acc11..0890d9ad, item 2: a readiness refresh (`refreshFromHandle`) replaces the token's identity
  /// with what its handle reads then, so the label the observation showed is read from the screenshot's record of the
  /// element too: a suggestion relabelled in place since the observation is refused even when the refreshed identity
  /// agrees with it; the record agreeing delivers.
  func testARowRelabelledSinceTheObservationIsRefusedThoughTheIdentityWasRefreshed() {
    let row = omniboxRow()
    let shown = row.node.value
    row.node.value = "probe470 page http://127.0.0.1:49186/results-alpha location from history, 4 of 4"
    let refreshed = identity("AXStaticText", title: "", description: "", value: row.node.value! as CFString)
    func record(_ value: String?) -> ScreenshotNode<Node> {
      ScreenshotNode(element: row.node, role: "AXStaticText", title: "", description: "", subrole: nil, value: value, editableAncestor: nil,
                     labelsUnread: [], frame: rowFrame, shown: rowFrame, depth: 7, subtreeRecorded: true)
    }
    var facts = self.facts(row, identity: refreshed)
    XCTAssertNotNil(deliver(decide(row, facts)), "the refreshed identity alone agrees")
    facts.recorded = record(shown)
    XCTAssertEqual(refusal(decide(row, facts)), .labelChanged)
    facts.recorded = record(row.node.value)
    XCTAssertNotNil(deliver(decide(row, facts)))
  }

  /// The identity keeps no null (the walk decodes a null slot as none): a part recorded as none that reads null now is
  /// passed over, like with like, and the others still compare; a row with nothing compared is refused.
  func testANullPartRecordedAsNoneIsPassedOver() {
    let node = Node("AXButton", title: nil, description: "Allow", frame: CGRect(x: 754, y: 233, width: 67, height: 36))
    node.null = [.title]
    let row = Row(node: node, identity: identity("AXButton", description: "Allow"), path: permissionPath())
    XCTAssertNotNil(deliver(decide(row)))
    let blank = Node("AXButton", frame: CGRect(x: 754, y: 233, width: 67, height: 36))
    blank.null = [.title, .description]
    XCTAssertEqual(refusal(decide(Row(node: blank, identity: identity("AXButton"), path: permissionPath()))), .labelChanged,
                   "nothing compared")
  }

  /// Gone, another role, a frame more than 2 pt from the recorded one after the overlay window's move, disabled or an
  /// AXEnabled that fails: refused, nothing sent. The window's move alone, the row moving with it, delivers.
  func testAnElementThatChangedIsRefused() {
    var row = promptButton()
    row.node.gone = true
    XCTAssertEqual(refusal(decide(row)), .gone)
    row = promptButton()
    row.node.roleNow = "AXGroup"
    XCTAssertEqual(refusal(decide(row)), .roleChanged)
    let recorded = promptButton().node.frame
    row = promptButton()
    row.node.frame = recorded!.offsetBy(dx: 0, dy: 30)
    XCTAssertEqual(refusal(decide(row, facts(row, frame: .some(recorded)))), .frameMoved)
    row = promptButton()
    row.node.frame = recorded!.offsetBy(dx: 40, dy: 10)
    XCTAssertNotNil(deliver(decide(row, facts(row, windowFrame: popupListed.bounds.offsetBy(dx: 40, dy: 10), frame: .some(recorded)))),
                    "moved with its window")
    XCTAssertEqual(refusal(decide(row, facts(row, frame: .some(recorded)))), .frameMoved, "moved, its window not")
    for state in [OverlayEnabledRead.disabled, .failed] {
      row = promptButton()
      row.node.enabled = state
      XCTAssertEqual(refusal(decide(row)), .disabled)
    }
    XCTAssertEqual(overlayElementRefused(app: "Google Chrome", why: .disabled, kind: .permissionBubble).errorName, "actionFailed")
    XCTAssertEqual(overlayElementRefused(app: "Google Chrome", why: .gone, kind: .omniboxPopup).errorName, "screenChangedSinceScreenshot")
  }

  /// The identity is read again just before the press: a row relabelled during the preparation is not pressed, the meta
  /// says why, and the element route answers the refusal (`overlayElementRefused`), never main's route.
  func testTheIdentityIsReadAgainJustBeforeThePress() throws {
    let row = promptButton()
    let decision = decide(row)
    var meta = freshMeta()
    var pressed = 0
    let carried = try click(decision, shown: { _ in true }, meta: &meta, prepare: { node in node.title = "Block" }) { _, _ in
      pressed += 1
      return .success
    }
    XCTAssertFalse(carried)
    XCTAssertEqual(pressed, 0)
    XCTAssertNil(meta.startedAt, "nothing sent")
    XCTAssertEqual(meta.overlayClick?.refused, .labelChanged)
  }

  // MARK: The lineage's path

  /// The recorded path from the window's root down to a token's entry, from the tree in memory: root first; nil for a
  /// number the tree does not hold under its root.
  func testTheRecordedPathRunsFromTheRootToTheEntry() {
    let revision = Revision()
    func entry(_ role: String, title: String? = nil, subrole: String? = nil) -> LineageEntry {
      var values: [String: CFTypeRef] = [kAXRoleAttribute: role as CFString]
      if let title { values[kAXTitleAttribute] = title as CFString }
      if let subrole { values[kAXSubroleAttribute] = subrole as CFString }
      return LineageEntry(element: AXUIElementCreateApplication(app), identity: ElementIdentity(ElementData(values: values), pid: app),
                          actions: [], frame: nil)
    }
    revision.entries = [0: entry("AXWindow"), 1: entry("AXGroup"), 2: entry("AXWebArea", title: omniboxPopupTitle), 3: entry("AXList"),
                        4: entry("AXStaticText"), 5: entry("AXButton"), 9: entry("AXGroup")]
    revision.children = [0: [1, 5], 1: [2], 2: [3], 3: [4]]
    revision.root = 0
    let found = revision.recordedPath(to: 4)?.map { OverlayPathNode(role: $0.identity.role, title: $0.identity.title, subrole: $0.identity.subrole) }
    XCTAssertEqual(found?.map(\.role), ["AXWindow", "AXGroup", "AXWebArea", "AXList", "AXStaticText"])
    XCTAssertEqual(found.flatMap(overlayElementCandidate), .omniboxPopup)
    XCTAssertEqual(revision.recordedPath(to: 5)?.count, 2)
    XCTAssertNil(revision.recordedPath(to: 9), "not under the root")
    XCTAssertNil(revision.recordedPath(to: 42), "unknown")
  }

  // MARK: Site information and tab search (the coordinator's ruling (a))

  private func toolbar() -> (window: Node, siteInfo: Node, tabSearch: Node, profile: Node, back: Node) {
    let window = Node("AXWindow", frame: browserListed.bounds)
    let bar = Node("AXGroup", parent: window)
    let siteInfo = Node("AXPopUpButton", description: "View site information", frame: CGRect(x: 488, y: 66, width: 28, height: 28), parent: bar)
    let tabSearch = Node("AXPopUpButton", description: "Tab search", frame: CGRect(x: 410, y: 36, width: 28, height: 28), parent: bar)
    let profile = Node("AXButton", description: "You", frame: CGRect(x: 950, y: 66, width: 28, height: 28), parent: bar)
    profile.hasPopup = true
    let back = Node("AXButton", description: "Back", frame: CGRect(x: 410, y: 66, width: 28, height: 28), parent: bar)
    back.hasPopup = false
    return (window, siteInfo, tabSearch, profile, back)
  }

  private func element(_ node: Node, inside: Bool? = false, shared: Bool, frontmost: Bool = false) -> BrowserPopUpElement {
    browserPopUpElement(node, role: node.role, insideRecordedWebArea: inside, shared: shared, reads: popUpReads, frontmost: { frontmost })
  }

  /// Shared mode, Chrome behind: the element click on site information, tab search or the profile button is refused before
  /// anything is sent, in the coordinate click's words and meta (#463's `browserPopUpRefused`, `popUpClick.refused`).
  func testSharedModeRefusesTheToolbarsBubbleButtonsAsTheCoordinateClickDoes() throws {
    let bar = toolbar()
    for node in [bar.siteInfo, bar.tabSearch, bar.profile] {
      let decision = element(node, shared: true)
      XCTAssertEqual(decision, .refuse, node.description ?? "")
      var meta = freshMeta()
      XCTAssertThrowsError(try applyBrowserPopUpElement(decision, role: node.role, app: "Google Chrome", meta: &meta)) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "backgroundClickRefused")
        XCTAssertEqual((error as? EngineError)?.message, browserPopUpRefused(app: "Google Chrome").message)
      }
      XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary, ["role": node.role, "refused": "browserView"] as NSDictionary)
      XCTAssertNil(meta.startedAt, "nothing sent")
    }
    // The coordinate click's own decision and meta on site information, for comparison.
    let coordinate = popUpPoint(hit: bar.siteInfo, recorded: RecordedPopUp(element: bar.siteInfo, role: kAXPopUpButtonRole), point: CGPoint(x: 502, y: 80),
                                pids: [app], reads: popUpReads, shared: true, frontmost: { false }, windows: { [] })
    guard case .refuse(.browserView, let role) = coordinate else { return XCTFail("the coordinate click refuses: \(coordinate)") }
    XCTAssertEqual(role, kAXPopUpButtonRole)
  }

  /// What is not the class keeps main's route, unrecorded: a button the observation recorded inside a page (read nothing),
  /// AppKit's pop-up button (no AXDOMClassList), a pop-up button whose class does not read, a plain Chromium button (Back),
  /// another role; the profile button outside shared mode (the coordinate click decides it only there).
  func testWhatIsNotTheClassKeepsMainsRoute() {
    let bar = toolbar()
    XCTAssertEqual(element(bar.siteInfo, inside: true, shared: true), .notBrowserView)
    XCTAssertEqual(element(bar.profile, inside: true, shared: true), .notBrowserView)
    XCTAssertEqual(axReads, 0, "a page's button reads nothing")
    XCTAssertEqual(element(bar.profile, inside: nil, shared: true), .notBrowserView, "a button whose place the lineage does not tell")
    let appKit = Node("AXPopUpButton", parent: bar.window)
    appKit.viewClass = .unsupported
    XCTAssertEqual(element(appKit, shared: true), .notBrowserView)
    let unread = Node("AXPopUpButton", parent: bar.window)
    unread.viewClass = .unread
    XCTAssertEqual(element(unread, shared: true), .notBrowserView)
    XCTAssertEqual(element(bar.back, shared: true), .notBrowserView)
    XCTAssertEqual(element(Node("AXLink", parent: bar.window), shared: true), .notBrowserView)
    XCTAssertEqual(element(bar.profile, shared: false), .notBrowserView)
    let page = Node("AXWebArea", parent: bar.window)
    let select = Node("AXPopUpButton", parent: page)
    XCTAssertEqual(element(select, inside: nil, shared: true), .notBrowserView, "a page's select, its place read live")
  }

  /// Chrome frontmost: main's route, recorded as the coordinate click's (`kept: browserView`), and no watch, since the app
  /// cannot come to the front.
  func testFrontmostKeepsMainsRouteRecordedWithNoWatch() throws {
    let bar = toolbar()
    XCTAssertEqual(element(bar.siteInfo, shared: true, frontmost: true), .kept(watch: false))
    XCTAssertEqual(element(bar.tabSearch, shared: false, frontmost: true), .kept(watch: false))
    var meta = freshMeta()
    XCTAssertFalse(try applyBrowserPopUpElement(.kept(watch: false), role: kAXPopUpButtonRole, app: "Google Chrome", meta: &meta))
    XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary, ["role": kAXPopUpButtonRole, "kept": "browserView"] as NSDictionary)
  }

  /// The watch after main's delivery on a fake clock: NSWorkspace names Chrome frontmost from `frontAt` ms (never when
  /// nil); the browser window is listed over the person's from `crossAt` ms (never when nil); a window of Chrome's
  /// (`bounds`: site information's bubble by default) is listed from `openAt` ms until `closeAt` ms (never when `openAt`
  /// is nil). The list before the click holds the
  /// person's window over the browser window. The watch is anchored at site information's button (`near`, nil for no
  /// frame); `before: false` is a list that did not read when it was armed.
  private func outcome(frontAt: Double?, openAt: Double?, closeAt: Double? = nil, crossAt: Double? = nil,
                       bounds: CGRect = CGRect(x: 521, y: 111, width: 320, height: 280), before: Bool = true,
                       near: CGRect? = CGRect(x: 526, y: 82, width: 24, height: 24), meta: inout InputMeta) -> (EngineError?, Double) {
    let bubble = ListedWindow(number: 352, owner: app, layer: 0, bounds: bounds)
    var clock = 0.0
    let person = cover.owner
    let watch = BrowserViewWatch(frontmost: { (frontAt.map { clock >= $0 } ?? false) ? self.app : person }, before: before ? [cover, browserListed] : nil,
                                 pids: [app], near: near?.insetBy(dx: -popUpMenuMargin, dy: -popUpMenuMargin), appWindow: browserWindow)
    let showing = { (openAt.map { clock >= $0 } ?? false) && (closeAt.map { clock < $0 } ?? true) }
    let order = { (crossAt.map { clock >= $0 } ?? false) ? [self.browserListed, self.cover] : [self.cover, self.browserListed] }
    let error = browserViewOutcome(watch, app: "Google Chrome", windows: { (showing() ? [bubble] : []) + order() },
                                   now: { clock }, sleep: { clock += $0 }, meta: &meta)
    return (error, clock)
  }

  /// NSWorkspace's frontmost app lags the main run loop: the browser window listed over the person's is the front change
  /// too. No input clock is read (whole rounds of the gate's rows read input during the watch, runs 49264674642 and
  /// 49273075271). The browser window staying under the person's with NSWorkspace unchanged is no front change.
  func testTheBrowserWindowListedOverThePersonsIsTheFrontChange() {
    var meta = freshMeta()
    meta.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
    XCTAssertNil(outcome(frontAt: nil, openAt: 120, crossAt: 100, meta: &meta).0)
    XCTAssertEqual(meta.note, browserViewActivatedNote(app: "Google Chrome"))
    XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary,
                   ["role": kAXPopUpButtonRole, "kept": "browserView", "activated": true, "menuWindow": 352] as NSDictionary)
    var nothing = freshMeta()
    nothing.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
    XCTAssertEqual(outcome(frontAt: nil, openAt: nil, crossAt: 100, meta: &nothing).0?.errorName, "clickUnconfirmed")
    // Neither reading: the bubble listed over the person's window while the browser window stays under it.
    var under = freshMeta()
    under.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
    let (error, clock) = outcome(frontAt: nil, openAt: 120, meta: &under)
    XCTAssertNil(error)
    XCTAssertNil(under.note)
    XCTAssertEqual(clock, browserViewActivationWatchMs)
  }

  /// Dedicated mode, Chrome behind: the element click is delivered by main's route, and once Chrome has brought itself to
  /// the front and its bubble's window is listed, the answer says so: `popUpClick.activated` and the note #463's carried
  /// press already gives, the bubble's window recorded as #463's `menuWindow`.
  func testDedicatedModeDeliversAndTheAnswerSaysChromeCameToTheFront() throws {
    let bar = toolbar()
    for node in [bar.siteInfo, bar.tabSearch] {
      let decision = element(node, shared: false)
      XCTAssertEqual(decision, .kept(watch: true))
      var meta = freshMeta()
      XCTAssertTrue(try applyBrowserPopUpElement(decision, role: node.role, app: "Google Chrome", meta: &meta))
      let (error, clock) = outcome(frontAt: 120, openAt: 160, meta: &meta)
      XCTAssertNil(error)
      XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary,
                     ["role": kAXPopUpButtonRole, "kept": "browserView", "activated": true, "menuWindow": 352] as NSDictionary)
      XCTAssertEqual(meta.note, browserViewActivatedNote(app: "Google Chrome"))
      XCTAssertEqual(meta.note, popUpActivatedNote(app: "Google Chrome", kind: .popUpButton, noun: "menu or panel"))
      XCTAssertEqual(clock, 160, "the watch ends once both are seen")
    }
  }

  /// Chrome came to the front and no window of its opened (the coordinate click on site information, 6/6 in run
  /// 49255340996): `clickUnconfirmed` saying Chrome came to the front, never a success; the same with no list to compare
  /// against. The front change is recorded either way.
  func testAFrontChangeWithNothingOpenedIsUnconfirmed() {
    for before in [true, false] {
      var meta = freshMeta()
      meta.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
      let (error, clock) = outcome(frontAt: 100, openAt: before ? nil : 140, before: before, meta: &meta)
      XCTAssertEqual(error?.errorName, "clickUnconfirmed")
      XCTAssertEqual(error?.message, browserViewUnconfirmed(app: "Google Chrome").message)
      XCTAssertTrue(error?.message.contains("brought Google Chrome to the front over the person's window") == true)
      XCTAssertNil(meta.note)
      var want: [String: Any] = ["role": kAXPopUpButtonRole, "kept": "browserView", "activated": true]
      if !before { want["baselineUnread"] = true }
      XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary, want as NSDictionary)
      XCTAssertEqual(clock, browserViewActivationWatchMs)
    }
  }

  /// A window that is not what the click opened is not taken for it, and the front change with it is unconfirmed: one
  /// that closed again before Chrome came forward, one of Chrome's far from the button (a prompt over another window),
  /// and any window when the button's frame did not read.
  func testOnlyAWindowShowingAtTheButtonConfirmsTheOpen() {
    let cases: [(String, (inout InputMeta) -> (EngineError?, Double))] = [
      ("closed before the front change", { self.outcome(frontAt: 120, openAt: 40, closeAt: 80, meta: &$0) }),
      ("far from the button", { self.outcome(frontAt: 100, openAt: 100, bounds: CGRect(x: 1200, y: 400, width: 320, height: 180), meta: &$0) }),
      ("no frame for the button", { self.outcome(frontAt: 100, openAt: 100, near: nil, meta: &$0) }),
    ]
    for (name, run) in cases {
      var meta = freshMeta()
      meta.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
      let (error, clock) = run(&meta)
      XCTAssertEqual(error?.errorName, "clickUnconfirmed", name)
      XCTAssertNil(meta.note, name)
      XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary, ["role": kAXPopUpButtonRole, "kept": "browserView", "activated": true] as NSDictionary, name)
      XCTAssertEqual(clock, browserViewActivationWatchMs, name)
    }
    // Tab search's bubble, touching its button's lower edge, is at the button.
    var meta = freshMeta()
    meta.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
    XCTAssertNil(outcome(frontAt: 100, openAt: 120, bounds: CGRect(x: 492, y: 65, width: 320, height: 173),
                         near: CGRect(x: 492, y: 37, width: 28, height: 28), meta: &meta).0)
    XCTAssertEqual(meta.note, browserViewActivatedNote(app: "Google Chrome"))
  }

  /// Chrome not seen coming to the front within the watch: nothing is said, as main, whether or not something opened, and
  /// the watch ends at its bound.
  func testNoFrontChangeSaysNothing() {
    for openAt in [nil, 80.0] {
      var meta = freshMeta()
      meta.popUpClick = PopUpClickRecord(role: kAXPopUpButtonRole, kept: .browserView)
      let (error, clock) = outcome(frontAt: nil, openAt: openAt, meta: &meta)
      XCTAssertNil(error)
      XCTAssertNil(meta.note)
      var want: [String: Any] = ["role": kAXPopUpButtonRole, "kept": "browserView"]
      if openAt != nil { want["menuWindow"] = 352 }
      XCTAssertEqual(meta.wire["popUpClick"] as? NSDictionary, want as NSDictionary)
      XCTAssertEqual(clock, browserViewActivationWatchMs)
    }
  }

  /// The coordinate click on the same buttons in dedicated mode reports identically: its decision keeps main's posted
  /// click (`kept: browserView`), its watch applies with Chrome behind, and its meta and note after Chrome came to the
  /// front are the element click's, field for field.
  func testTheCoordinateClickReportsTheFrontChangeIdentically() throws {
    let bar = toolbar()
    let decision = popUpPoint(hit: bar.siteInfo, recorded: RecordedPopUp(element: bar.siteInfo, role: kAXPopUpButtonRole), point: CGPoint(x: 502, y: 80),
                              pids: [app], reads: popUpReads, shared: false, frontmost: { false }, windows: { [] })
    guard case .kept(.browserView, _) = decision else { return XCTFail("main's posted click kept: \(decision)") }
    var coordinate = freshMeta()
    XCTAssertFalse(try popUpClick(decision, app: "Google Chrome", route: .activation, appWindow: browserWindow, pids: [app], reads: popUpReads,
                                  windows: { [] }, now: { 0 }, sleep: { _ in }, hold: { _, _ in }, checkInFlight: {}, perform: { _, _ in .success },
                                  restore: { persons, _, _ in PopUpRestoreRecord(windows: persons.count) }, meta: &coordinate))
    XCTAssertTrue(browserViewWatchApplies(coordinate.popUpClick, frontmost: { false }))
    XCTAssertFalse(browserViewWatchApplies(coordinate.popUpClick, frontmost: { true }), "Chrome frontmost: no watch")
    XCTAssertFalse(browserViewWatchApplies(PopUpClickRecord(role: kAXMenuButtonRole, kept: .browserView), frontmost: { false }),
                   "a browser view's menu button: no watch")
    XCTAssertFalse(browserViewWatchApplies(PopUpClickRecord(role: kAXPopUpButtonRole, kept: .notRecorded), frontmost: { false }))
    var element = freshMeta()
    XCTAssertTrue(try applyBrowserPopUpElement(self.element(bar.siteInfo, shared: false), role: kAXPopUpButtonRole, app: "Google Chrome", meta: &element))
    XCTAssertNil(outcome(frontAt: 60, openAt: 80, meta: &coordinate).0)
    XCTAssertNil(outcome(frontAt: 60, openAt: 80, meta: &element).0)
    XCTAssertEqual(coordinate.wire["popUpClick"] as? NSDictionary, element.wire["popUpClick"] as? NSDictionary)
    XCTAssertEqual(coordinate.wire["popUpClick"] as? NSDictionary,
                   ["role": kAXPopUpButtonRole, "kept": "browserView", "activated": true, "menuWindow": 352] as NSDictionary)
    XCTAssertEqual(coordinate.note, element.note)
    XCTAssertEqual(coordinate.note, browserViewActivatedNote(app: "Google Chrome"))
    // Nothing opened: both unconfirmed alike.
    var coordinateNothing = freshMeta(), elementNothing = freshMeta()
    coordinateNothing.popUpClick = coordinate.popUpClick.map { PopUpClickRecord(role: $0.role, kept: $0.kept) }
    elementNothing.popUpClick = element.popUpClick.map { PopUpClickRecord(role: $0.role, kept: $0.kept) }
    let a = outcome(frontAt: 60, openAt: nil, meta: &coordinateNothing).0, b = outcome(frontAt: 60, openAt: nil, meta: &elementNothing).0
    XCTAssertEqual(a?.errorName, "clickUnconfirmed")
    XCTAssertEqual(a?.message, b?.message)
    XCTAssertEqual(coordinateNothing.wire["popUpClick"] as? NSDictionary, elementNothing.wire["popUpClick"] as? NSDictionary)
  }

  private func deliver(_ decision: OverlayPoint<Node>) -> OverlayTarget<Node>? {
    if case .deliver(let target) = decision { return target }
    return nil
  }
}
