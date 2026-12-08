import ApplicationServices
import Foundation
import XCTest
@testable import Engine

// #654 phase 2(b), the page press (PagePress.swift): what a background page's plain left click presses by Chromium's own
// AXPress (the start, or its parents climbed through text and icons only), never a container of handlers, a position-
// dependent role for a coordinate click, or anything while the process's accessibility may still be coming up.

final class PagePressTests: XCTestCase {
  private final class Node {
    var role: String?
    weak var parent: Node?
    var children: [Node] = []
    var actions: [String]?
    var editable = false
    var canvas = false
    var childrenUnreadable = false
    var loaded: Bool? = true
    var busy: Bool? = false

    @discardableResult
    init(_ role: String?, press: Bool = false, parent: Node? = nil) {
      self.role = role
      actions = press ? ["AXPress", "AXShowMenu", "AXScrollToVisible"] : ["AXShowMenu", "AXScrollToVisible"]
      self.parent = parent
      parent?.children.append(self)
    }
  }

  /// Every read the walk made, counted.
  private var reads = 0

  private var live: PagePressReads<Node> {
    PagePressReads(role: { self.reads += 1; return $0.role }, parent: { self.reads += 1; return $0.parent },
                   children: { self.reads += 1; return $0.childrenUnreadable ? nil : $0.children }, actions: { self.reads += 1; return $0.actions },
                   editable: { $0.editable }, canvas: { $0.canvas }, loaded: { $0.loaded }, busy: { $0.busy })
  }

  /// A page in a window: the AXWebArea, kept alive by the window held in `keep`.
  private var keep: [Node] = []
  private func page() -> Node {
    let window = Node("AXWindow")
    keep.append(window)
    return Node("AXWebArea", parent: Node("AXGroup", parent: window))
  }

  private func target(_ start: Node, coordinate: Bool = true) -> Result<PagePressTarget<Node>, PagePressDecline> {
    var walk: [String] = []
    return pagePressTarget(start, coordinate: coordinate, reads: live, walk: &walk)
  }

  private func pressed(_ start: Node, coordinate: Bool = true) -> Node? {
    guard case .success(let found) = target(start, coordinate: coordinate) else { return nil }
    return found.element
  }

  private func declined(_ start: Node, coordinate: Bool = true) -> PagePressDecline? {
    guard case .failure(let why) = target(start, coordinate: coordinate) else { return nil }
    return why
  }

  // MARK: The element pressed

  func testAHitThatAdvertisesAXPressIsPressedItself() {
    let div = Node("AXGroup", press: true, parent: page())
    Node("AXStaticText", parent: div)
    guard case .success(let found) = target(div) else { return XCTFail("declined") }
    XCTAssertTrue(found.element === div)
    XCTAssertEqual(found.role, "AXGroup")
    XCTAssertFalse(found.climbed)
  }

  func testTheWalkClimbsThroughTextAndAnIconToTheElementWithTheHandler() {
    // The spike's walks: AXStaticText > AXGroup#div*, AXStaticText > AXRow#rtree* in an AXOutline, an icon in a list item.
    let div = Node("AXGroup", press: true, parent: page())
    let label = Node("AXStaticText", parent: div)
    guard case .success(let found) = target(label) else { return XCTFail("declined") }
    XCTAssertTrue(found.element === div)
    XCTAssertTrue(found.climbed)
    let row = Node("AXRow", press: true, parent: Node("AXOutline", parent: page()))
    XCTAssertTrue(pressed(Node("AXStaticText", parent: row)) === row)
    let item = Node("AXGroup", press: true, parent: Node("AXList", parent: page()))
    let icon = Node("AXImage", parent: Node("AXStaticText", parent: item))
    XCTAssertTrue(pressed(icon) === item, "text and icons, any number of them")
  }

  func testTheWalkNeverClimbsThroughAGroupSoTheReactRootIsNeverReached() {
    // A div with no handler of its own inside the React root, which advertises AXPress (React's delegated listeners).
    let root = Node("AXGroup", press: true, parent: page())
    let plain = Node("AXGroup", parent: root)
    let label = Node("AXStaticText", parent: plain)
    XCTAssertEqual(declined(label), .noPress)
    XCTAssertEqual(declined(plain), .noPress)
    // Nor through any other role: a list, an outline, a link without the action.
    for role in ["AXList", "AXOutline", "AXLink", "AXCell"] {
      XCTAssertEqual(declined(Node("AXStaticText", parent: Node(role, parent: root))), .noPress, role)
    }
  }

  func testTheReactRootContainerIsNeverPressedWhenItIsTheHitOrAboveItsText() {
    // Its frame won the hit-test at a point outside it in 4 of 12 samples; pressing it answers success and runs no handler.
    let root = Node("AXGroup", press: true, parent: page())
    let rdiv = Node("AXGroup", press: true, parent: root)
    Node("AXStaticText", parent: rdiv)
    XCTAssertEqual(declined(root), .pressableContainer)
    XCTAssertEqual(declined(Node("AXStaticText", parent: root)), .pressableContainer, "climbed to it through text")
    // A handler deep below, past plain groups, still makes it a container.
    let deep = Node("AXGroup", press: true, parent: page())
    let inner = Node("AXGroup", parent: Node("AXGroup", parent: deep))
    Node("AXButton", press: true, parent: inner)
    XCTAssertEqual(declined(deep), .pressableContainer)
    XCTAssertTrue(pressed(rdiv) === rdiv, "the element with the handler, below it, is pressed")
  }

  func testAContainerWhoseDescendantsCannotAllBeReadDeclines() {
    let div = Node("AXGroup", press: true, parent: page())
    Node("AXGroup", parent: div).childrenUnreadable = true
    XCTAssertEqual(declined(div), .containerUnread)
    let unreadActions = Node("AXGroup", press: true, parent: page())
    Node("AXStaticText", parent: unreadActions).actions = nil
    XCTAssertEqual(declined(unreadActions), .containerUnread)
    let wide = Node("AXGroup", press: true, parent: page())
    for _ in 0...pagePressDescendantBound { Node("AXStaticText", parent: wide) }
    XCTAssertEqual(declined(wide), .containerUnread, "past the bound: unknown, never taken for none")
    let atBound = Node("AXGroup", press: true, parent: page())
    for _ in 0..<pagePressDescendantBound { Node("AXStaticText", parent: atBound) }
    XCTAssertTrue(pressed(atBound) === atBound)
  }

  func testPositionalRolesAndACanvasAreNeverPressedForACoordinateClick() {
    for role in ["AXSlider", "AXScrollBar", "AXSplitter", "AXIncrementor", "AXColorWell", "AXValueIndicator"] {
      let control = Node(role, press: true, parent: page())
      XCTAssertEqual(declined(control), .positional, role)
      XCTAssertTrue(pressed(control, coordinate: false) === control, "\(role): an element click names the element, not a point")
    }
    let canvas = Node("AXImage", press: true, parent: page())
    canvas.canvas = true
    XCTAssertEqual(declined(canvas), .positional)
    // A canvas climbed through to a handler above it reads the point too.
    let holder = Node("AXGroup", press: true, parent: page())
    let drawn = Node("AXImage", parent: holder)
    drawn.canvas = true
    XCTAssertEqual(declined(drawn), .positional)
    // An image is no canvas.
    XCTAssertTrue(pressed(Node("AXImage", parent: holder)) === holder)
    // Chrome 155 and Electron 44 give a canvas and an image the same role and description; only an image has a URL.
    XCTAssertTrue(pageCanvasReads(role: "AXImage", url: nil))
    XCTAssertTrue(pageCanvasReads(role: "AXImage", url: ""))
    XCTAssertFalse(pageCanvasReads(role: "AXImage", url: URL(string: "data:image/gif;base64,R0lGODlhAQABAAAAACw=")!))
    XCTAssertFalse(pageCanvasReads(role: "AXGroup", url: nil))
  }

  // MARK: The document (ruling 1647)

  func testADocumentStillLoadingOrBusyIsNotPressed() {
    // Electron's new window 100 ms after it opened: its React root pressed before its children existed.
    let area = page()
    let root = Node("AXGroup", press: true, parent: area)
    area.loaded = false
    area.busy = true
    XCTAssertEqual(declined(root), .documentLoading)
    area.busy = false
    XCTAssertEqual(declined(root), .documentLoading, "not loaded")
    area.loaded = nil
    XCTAssertEqual(declined(root), .documentLoading, "unread is not loaded")
    area.loaded = true
    area.busy = true
    XCTAssertEqual(declined(root), .documentLoading, "busy")
    area.busy = nil
    guard case .success(let found) = target(root) else { return XCTFail("a loaded page whose busy state does not read") }
    XCTAssertTrue(found.webArea === area)
  }

  func testThePressedElementAndItsDocumentAreWatchedAfterThePress() {
    var clock = 0.0
    var slept: [Double] = []
    let area = page()
    let div = Node("AXGroup", press: true, parent: area)
    let held = pagePressHeld(PagePressTarget(element: div, role: "AXGroup", climbed: false, webArea: area), reads: live, now: { clock },
                             sleep: { slept.append($0); clock += $0 })
    XCTAssertTrue(held)
    XCTAssertEqual(slept.reduce(0, +), pagePressDocumentWatchMs)
    // 100 ms in: the element gone (a React remount replacing it), the web area gone with its document (an outgoing page),
    // or loading, or busy: not held, at once.
    let changes: [(Node, Node) -> Void] = [{ element, _ in element.role = nil }, { _, area in area.role = nil },
                                            { _, area in area.loaded = false }, { _, area in area.busy = true }]
    for change in changes {
      let changing = page()
      let element = Node("AXGroup", press: true, parent: changing)
      clock = 0
      let result = pagePressHeld(PagePressTarget(element: element, role: "AXGroup", climbed: false, webArea: changing), reads: live,
                                 now: { clock }, sleep: { ms in
        clock += ms
        if clock >= 100 { change(element, changing) }
      })
      XCTAssertFalse(result)
      XCTAssertLessThanOrEqual(clock, 100)
    }
  }

  /// Ruling 1647: a press that could have been swallowed never answers as delivered.
  func testAPressWhosePageChangedAnswersClickUnconfirmedNeverSuccess() {
    var pressed = 0
    XCTAssertThrowsError(try pagePressConfirmed(app: "Discord", press: { pressed += 1 }, held: { false })) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "clickUnconfirmed")
      XCTAssertTrue((error as? EngineError)?.message.contains("never retry blindly") == true)
    }
    XCTAssertEqual(pressed, 1, "pressed once, never again")
    XCTAssertNoThrow(try pagePressConfirmed(app: "Discord", press: { pressed += 1 }, held: { true }))
    var watched = false
    XCTAssertThrowsError(try pagePressConfirmed(app: "Discord", press: { throw EngineError(name: "actionFailed", "x") }, held: { watched = true; return true }))
    XCTAssertFalse(watched, "a failed press answers as it failed")
  }

  func testTextEntryAndAnythingEditableDecline() {
    for role in webAreaEditableRoles { XCTAssertEqual(declined(Node(role, press: true, parent: page())), .editable, role) }
    let region = Node("AXGroup", press: true, parent: page())
    region.editable = true
    XCTAssertEqual(declined(region), .editable)
  }

  func testThePageItselfAndAnythingOutsideAPageAreNeverPressed() {
    let area = page()
    area.actions = ["AXPress"]
    XCTAssertEqual(declined(area), .noPress)
    XCTAssertEqual(declined(Node("AXStaticText", parent: area)), .noPress)
    let window = Node("AXWindow")
    keep.append(window)
    XCTAssertEqual(declined(Node("AXGroup", press: true, parent: Node("AXGroup", parent: window))), .outsideWebArea)
    let orphan = Node("AXGroup", press: true)
    XCTAssertEqual(declined(orphan), .incompleteAncestry)
    XCTAssertEqual(declined(Node(nil, press: true, parent: page())), .incompleteAncestry)
    let unread = Node("AXGroup", press: true, parent: page())
    unread.actions = nil
    XCTAssertEqual(declined(unread), .incompleteAncestry)
  }

  // MARK: Freshness, and the misreport guard

  func testThePressWaitsThreeAndAHalfSecondsAfterTheEnginesEnablementWrite() {
    XCTAssertEqual(pagePressSettleMs, 3_500)
    XCTAssertTrue(pagePressSettled(lastEnablementAttempt: nil, now: 0), "an app the engine found enabled counts as settled")
    XCTAssertFalse(pagePressSettled(lastEnablementAttempt: 10_000, now: 10_045), "Electron's provisional tree, 45-67 ms after the write")
    XCTAssertFalse(pagePressSettled(lastEnablementAttempt: 10_000, now: 13_499))
    XCTAssertTrue(pagePressSettled(lastEnablementAttempt: 10_000, now: 13_500))
  }

  /// A fresh tree is never pressed, whatever it advertises, so it can never answer success unconfirmed: the decision
  /// declines before it reads anything, and the click goes on to route 3's refusal (and so route 4).
  func testAFreshTreeIsNeverPressedAndNothingIsRead() {
    let div = Node("AXGroup", press: true, parent: page())
    var walk: [String] = []
    reads = 0
    guard case .failure(.fresh) = pagePressDecision(div, coordinate: true, settled: false, reads: live, walk: &walk) else {
      return XCTFail("a fresh tree was pressed")
    }
    XCTAssertEqual(reads, 0)
    XCTAssertEqual(walk, [])
    guard case .success(let found) = pagePressDecision(div, coordinate: true, settled: true, reads: live, walk: &walk) else {
      return XCTFail("declined once settled")
    }
    XCTAssertTrue(found.element === div)
    XCTAssertEqual(walk, ["AXGroup"])
  }

  func testTheEngineRecordsEveryEnablementWriteAttemptAndNoneForAnAppAlreadyOn() {
    var clock = 10_000.0
    let web = WebAccessibility(releaseGraceMs: 0, now: { clock })
    let launched = Date(timeIntervalSince1970: 1_000)
    var values: [String: Bool] = [:]
    var answer = AXError.cannotComplete
    func access() -> EnablementAccess {
      EnablementAccess(listed: { ["AXEnhancedUserInterface"] }, readRole: {}, read: { values[$0] ?? false },
                       write: { name, value in
                         if answer == .success { values[name] = value }
                         return answer
                       }, current: { true })
    }
    _ = web.enable(pid: 7, launched: launched, connection: 1, access: access())
    XCTAssertEqual(web.lastEnablementAttempt(pid: 7, launched: launched), 10_000, "a failed write is an attempt too")
    XCTAssertNil(web.lastEnablementWrite(pid: 7, launched: launched))
    clock = 12_000
    answer = .success
    _ = web.enable(pid: 7, launched: launched, connection: 1, access: access())
    XCTAssertEqual(web.lastEnablementAttempt(pid: 7, launched: launched), 12_000)
    // Another process, already on before the engine touched it: no write, no attempt, settled at once.
    let other = WebAccessibility(releaseGraceMs: 0, now: { clock })
    values = ["AXEnhancedUserInterface": true]
    _ = other.enable(pid: 8, launched: launched, connection: 1, access: access())
    XCTAssertNil(other.lastEnablementAttempt(pid: 8, launched: launched))
  }

  // MARK: Which clicks may take it

  func testOnlyTheAutomaticRouteFoursClicksIntoAChromiumPageMayTakeIt() {
    func applies(automatic: Bool = true, route: InputRoute = .activation, forced: InputRoute? = nil, button: MouseButton = .left, count: Int = 1,
                 desktop: DesktopMode = .shared, optedOut: Bool = false, engine: PageEngine = .chromium) -> Bool {
      pagePressApplies(automatic: automatic, route: route, forced: forced, button: button, count: count, desktop: desktop, optedOut: optedOut,
                       engine: engine)
    }
    XCTAssertTrue(applies())
    XCTAssertFalse(applies(automatic: false), "focusField's fallback click keeps its refusal")
    XCTAssertFalse(applies(route: .foreground), "routes {bundle: 4}: route 4 for every synthesized click")
    XCTAssertFalse(applies(optedOut: true), "routes {bundle: 3}: the refusal stands")
    XCTAssertFalse(applies(forced: .activation), "the spike's forced route")
    XCTAssertFalse(applies(button: .right))
    XCTAssertFalse(applies(count: 2))
    XCTAssertFalse(applies(desktop: .dedicated), "dedicated mode is unchanged")
    XCTAssertFalse(applies(engine: .gecko))
    XCTAssertFalse(applies(engine: .other))
  }
}
