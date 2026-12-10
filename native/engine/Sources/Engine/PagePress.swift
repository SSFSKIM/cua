import ApplicationServices
import Foundation

// #654 phase 2(b), the page press (the coordinator's rulings 1646 and 1647; the native engine spec's Decision Log, "#654
// phase 2(b)"): in shared mode a click's plain left click into a background Chromium or Electron page that #282's
// allowlisted element route cannot carry, and that would otherwise be refused (`backgroundClickRefused`) and so taken by
// phase 1's automatic route 4, is carried by Chromium's own AXPress on the element its handler sits on, with no window
// raised and the person's app kept in front. Measured on GitHub's hosted macOS (Chrome for Testing 155, Electron 44, the
// spike's runs 47986470934 to 47992610295): every such press delivered trusted pointer and mouse events and one click
// exactly once, nothing reordered, on a link, a button, a div, a tree item and a list item, plain or React 18's
// (React sets a no-op `onclick` on every element given `onClick`, so Blink sees a handler on the element itself).
//
// What the press may act on is strict, because a wrong press answers success with nothing delivered:
// - the start (the element token's element, or a coordinate click's hit) when it advertises AXPress; else its parents
//   climbed only through a label's text and an icon (`pagePressClimbRoles`) to the first that does. Nothing else is
//   climbed: the React root container advertises AXPress (React's delegated listeners live there), its frame won the
//   hit-test at a point outside it in 4 of 12 samples, and a press there answers success and runs no handler. An icon
//   climbs only to a control or an item (`pagePressImageParents`): a plain group's listener may read which image was
//   clicked (`event.target`, a gallery), which a press on the group would lose;
// - for an element token whose clickable point hit a strict descendant, the walk from that hit must reach the same node:
//   a nested control (a range input inside a clickable row) keeps the pointer route, as main posts at it;
// - never a node with an AXPress-advertising descendant (that root, or any container of handlers), nor one whose
//   descendants cannot all be read within `pagePressDescendantBound`, nor the AXWebArea itself;
// - for a coordinate click, never a role whose handler reads the pointer's position (`pagePressPositionalRoles`, and a
//   canvas): Chromium plays the press at its own point, not the agent's;
// - never while the process's accessibility may still be coming up: within `pagePressSettleMs` of the engine's own
//   enablement write attempt (`WebAccessibility.lastEnablementAttempt`). Advertising AXPress is no readiness signal:
//   Electron exposes a provisional tree 45-67 ms after the write whose nodes advertise AXPress, swallow the press and
//   answer success (3 of 4 samples); the complete tree came 2.03-2.06 s after it, and every press at 3.2 s delivered.
//   An app the engine found already enabled (no write) counts as settled;
// - never into a document that reads still loading or busy (ruling 1647: a new document is fresh as a new process is;
//   Electron's new window, pressed 100 ms after it opened, had its React root pressed before its children existed).
// Any of those declines to route 4 (the press records why, `pressRouteDeclined`), nothing pressed. A press that goes
// answers as #282's allowlisted press does, success on the AXPress's own success (ruling 757: a dispatched action is a
// dispatch; a role with a value is read back), and only once the element and its document have held for
// `pagePressDocumentWatchMs` after it: an element that left the page, or a page that began replacing its document, as it
// was pressed answers `clickUnconfirmed` (ruling 1647: a press that could have been swallowed never answers as
// delivered; Electron's press on an outgoing document, and Chrome's on an element a React remount was replacing, each
// answered success and reached nothing).

/// The roles the walk from the start may climb through to the node that advertises AXPress: a label's text and an icon,
/// the plain children of an element with a handler (every measured target was the hit or its parent through these).
let pagePressClimbRoles: Set<String> = ["AXStaticText", "AXImage"]

/// The roles whose meaning depends on where the pointer is, never pressed for a coordinate click (AXPress clicks at
/// Chromium's own point): a slider, a scroll bar, a splitter, a stepper, a colour well, a value indicator. A canvas
/// (Chromium's AXImage) is read apart (`PagePressReads.canvas`).
let pagePressPositionalRoles: Set<String> = ["AXSlider", "AXScrollBar", "AXSplitter", "AXIncrementor", "AXColorWell", "AXValueIndicator"]

/// How long after the engine's own enablement write attempt a process's page is taken to be complete (the spike's
/// fresh-AX ladder, run 47992610295: the complete tree 2.03-2.06 s after the write in both apps, every press at 3.2 s
/// delivered; the rest is margin).
let pagePressSettleMs: Double = 3_500

/// How many descendants the container check reads before it answers unknown (and the press declines).
let pagePressDescendantBound = 400

/// What an icon's walk may climb to (the high review of 1ae97833e..b1e1a5612, finding 4): a control or an item, whose own
/// handler a press reaches as a click would. No group qualifies, a list item's included (the re-review: one item can
/// hold several thumbnails under one listener that reads `event.target`); such a click goes to route 4.
let pagePressImageParents: Set<String> = ["AXButton", "AXLink", "AXRow", "AXCell", "AXMenuItem", "AXTab", "AXRadioButton", "AXCheckBox"]

/// Why the page press declined, nothing pressed (`pressRouteDeclined` on the wire).
enum PagePressDecline: String, Error, Equatable {
  /// Within `pagePressSettleMs` of the engine's enablement write attempt.
  case fresh
  /// The walk met a text-entry element (#283's focus route is the one for it).
  case editable
  /// A coordinate click on a position-dependent role or a canvas.
  case positional
  /// Nothing advertises AXPress at the start or above it through text and icons (the page itself is never pressed).
  case noPress
  /// The node that advertises AXPress has a descendant that does too.
  case pressableContainer
  /// Its descendants could not all be read within the bound.
  case containerUnread
  /// The page's document reads still loading or busy (ruling 1647).
  case documentLoading
  /// An icon's walk reached a node that is neither a control nor an item (a plain group whose listener may read the
  /// image clicked).
  case imageDelegated
  /// An element token's point hit a strict descendant whose own walk does not reach the token's node (a nested control).
  case nestedHit
  /// The node does not lie in a web area.
  case outsideWebArea
  /// A role or a parent could not be read.
  case incompleteAncestry
}

/// The reads the page press makes (the unit tests' seams).
struct PagePressReads<Element> {
  var role: (Element) -> String?
  var parent: (Element) -> Element?
  /// How many children an element has; nil when it could not be read.
  var childCount: (Element) -> Int?
  /// The first `max` children; nil when they could not be read.
  var children: (Element, Int) -> [Element]?
  /// Nil when the actions could not be read.
  var actions: (Element) -> [String]?
  var editable: (Element) -> Bool
  var canvas: (Element) -> Bool
  /// A web area's document: whether it reads loaded (AXLoaded) and busy (AXElementBusy); nil where unread.
  var loaded: (Element) -> Bool? = { _ in true }
  var busy: (Element) -> Bool? = { _ in false }
}

/// Where a click's page press starts: a coordinate click's hit, or an element token's node with the hit at its clickable
/// point (`pagePressElementDecision`) and the check that the token's node still holds at the action boundary.
enum PagePressStart {
  case coordinate(hit: AXUIElement, rehit: () -> AXUIElement?)
  case element(token: AXUIElement, hit: AXUIElement, rehit: () -> AXUIElement?, targetHolds: () -> Bool)
}

/// The node the page press presses, its role, whether the walk climbed to it, and the web area it lies in.
struct PagePressTarget<Element> {
  let element: Element
  let role: String
  let climbed: Bool
  let webArea: Element
}

extension PagePressReads where Element == AXUIElement {
  /// The live reads. A canvas is Chromium's AXImage (`nativeRoleFromAXRole` maps kCanvas to it, with no subrole) told
  /// from an image by `pageCanvas`.
  static var live: PagePressReads<AXUIElement> {
    PagePressReads(role: { attribute($0, kAXRoleAttribute) as? String }, parent: { elementAttribute($0, kAXParentAttribute) },
                   childCount: childCountRead, children: pageChildrenRead(_:max:), actions: establishedActionNames(of:),
                   editable: { attribute($0, "AXEditableAncestor") != nil },
                   canvas: pageCanvas, loaded: { optionalBool(attribute($0, "AXLoaded")) },
                   busy: { optionalBool(attribute($0, "AXElementBusy")) })
  }
}

/// An element's number of children (AXUIElementGetAttributeValueCount); 0 for none, nil when unread.
private func childCountRead(_ element: AXUIElement) -> Int? {
  var count: CFIndex = 0
  switch AXUIElementGetAttributeValueCount(element, kAXChildrenAttribute as CFString, &count) {
  case .success: return count
  case .noValue, .attributeUnsupported: return 0
  default: return nil
  }
}

/// An element's first `max` children (AXUIElementCopyAttributeValues), never more; nil when unread.
private func pageChildrenRead(_ element: AXUIElement, max: Int) -> [AXUIElement]? {
  guard max > 0 else { return [] }
  var values: CFArray?
  switch AXUIElementCopyAttributeValues(element, kAXChildrenAttribute as CFString, 0, max, &values) {
  case .success: return elementList(values).map(prepare)
  case .noValue, .attributeUnsupported: return []
  default: return nil
  }
}

/// A boolean attribute's value, nil when it did not read as one.
private func optionalBool(_ value: Any?) -> Bool? {
  (value as? NSNumber)?.boolValue
}

/// Whether a page node is a canvas (the page-press gate's attribute dump, run 47997483883: Chrome for Testing 155 and
/// Electron 44 give a `<canvas>` and an `<img>` the same role, AXImage, no subrole and the role description "image";
/// only the image's AXURL reads, its source): an AXImage with no AXURL. An ARIA `role="img"` element reads the same and
/// is taken for a canvas too, which sends its coordinate click to route 4, never to a wrong point.
func pageCanvas(_ element: AXUIElement) -> Bool {
  pageCanvasReads(role: attribute(element, kAXRoleAttribute) as? String, url: attribute(element, "AXURL"))
}

/// `pageCanvas` on its two reads.
func pageCanvasReads(role: String?, url: Any?) -> Bool {
  guard role == "AXImage" else { return false }
  guard let url else { return true }
  return "\(url)".isEmpty
}

/// Whether a process's page is settled for the press at `now`: no enablement write attempt by the engine, or the last
/// one at least `pagePressSettleMs` ago (monotonic ms).
func pagePressSettled(lastEnablementAttempt: Double?, now: Double) -> Bool {
  guard let lastEnablementAttempt else { return true }
  return now - lastEnablementAttempt >= pagePressSettleMs
}

/// What the page press presses from `start` (the module comment's rules, freshness apart), the roles it read recorded
/// in `walk`: the node, its role, and whether it was climbed to. `coordinate`: the start is a coordinate click's hit.
func pagePressTarget<Element>(_ start: Element, coordinate: Bool, reads: PagePressReads<Element>,
                              walk: inout [String]) -> Result<PagePressTarget<Element>, PagePressDecline> {
  var current = start
  var level = 0
  var climbedImage = false
  while true {
    guard let role = reads.role(current) else {
      walk.append("unreadable")
      return .failure(.incompleteAncestry)
    }
    walk.append(role)
    if webAreaEditableRoles.contains(role) || reads.editable(current) { return .failure(.editable) }
    if coordinate, pagePressPositionalRoles.contains(role) || reads.canvas(current) { return .failure(.positional) }
    if role == "AXWebArea" { return .failure(.noPress) }  // the page itself is never pressed
    guard let actions = reads.actions(current) else { return .failure(.incompleteAncestry) }
    if actions.contains("AXPress") {
      if climbedImage, !pagePressImageParents.contains(role) {
        return .failure(.imageDelegated)
      }
      switch hasPressableDescendant(current, reads: reads, bound: pagePressDescendantBound) {
      case true?: return .failure(.pressableContainer)
      case nil: return .failure(.containerUnread)
      case false?: break
      }
      switch pageWebArea(above: current, reads: reads) {
      case .success(let webArea):
        // Ruling 1647: a document still loading is not pressed (Electron's new window 100 ms after it opened, whose
        // React root was pressed before its children existed).
        guard reads.loaded(webArea) == true, reads.busy(webArea) != true else { return .failure(.documentLoading) }
        return .success(PagePressTarget(element: current, role: role, climbed: level > 0, webArea: webArea))
      case .failure(let why): return .failure(why)
      }
    }
    guard pagePressClimbRoles.contains(role), level < 300 else { return .failure(.noPress) }
    if role == "AXImage" { climbedImage = true }
    guard let next = reads.parent(current) else { return .failure(.incompleteAncestry) }
    current = next
    level += 1
  }
}

/// The AXWebArea `element` lies in: its parents read up to one, never past a window, sheet or application
/// (`outsideWebArea`), every role and parent read within 300 levels (`incompleteAncestry`).
func pageWebArea<Element>(above element: Element, reads: PagePressReads<Element>) -> Result<Element, PagePressDecline> {
  var current = element
  for _ in 0...300 {
    guard let next = reads.parent(current), let above = reads.role(next) else { return .failure(.incompleteAncestry) }
    if above == "AXWebArea" { return .success(next) }
    if ["AXWindow", "AXSheet", "AXApplication"].contains(above) { return .failure(.outsideWebArea) }
    current = next
  }
  return .failure(.incompleteAncestry)
}

/// Whether any descendant of `element` advertises AXPress, read breadth-first: nil (unknown) when a node's children or
/// actions could not be read, or as soon as the nodes read and waiting would pass `bound` (a wide list is counted before
/// any of it is fetched, and never fetched past the bound).
func hasPressableDescendant<Element>(_ element: Element, reads: PagePressReads<Element>, bound: Int) -> Bool? {
  var pending: [Element] = []
  var next = 0
  func enqueue(_ node: Element) -> Bool {
    guard let count = reads.childCount(node), pending.count + count <= bound,
          let below = reads.children(node, count), below.count == count else { return false }
    pending.append(contentsOf: below)
    return true
  }
  guard enqueue(element) else { return nil }
  while next < pending.count {
    let node = pending[next]
    next += 1
    guard let actions = reads.actions(node) else { return nil }
    if actions.contains("AXPress") { return true }
    guard enqueue(node) else { return nil }
  }
  return false
}

/// The page press's decision: declined as `fresh` before anything is read while the process may still be coming up
/// (a fresh tree is never pressed, so never answers success unconfirmed), else `pagePressTarget`'s.
func pagePressDecision<Element>(_ start: Element, coordinate: Bool, settled: Bool, reads: PagePressReads<Element>,
                                walk: inout [String]) -> Result<PagePressTarget<Element>, PagePressDecline> {
  guard settled else { return .failure(.fresh) }
  return pagePressTarget(start, coordinate: coordinate, reads: reads, walk: &walk)
}

/// An element token's page press (the high review's finding 1): the token's own decision (`pagePressDecision`, not a
/// coordinate click's), and, where its clickable point hit a strict descendant (`hit`, not `same` as the token), that
/// hit's own walk, as a coordinate hit's (positional roles and a canvas refused), must reach the same node; else
/// `nestedHit`, and the click keeps the pointer route as main does.
func pagePressElementDecision<Element>(token: Element, hit: Element, same: (Element, Element) -> Bool, settled: Bool,
                                       reads: PagePressReads<Element>, walk: inout [String]) -> Result<PagePressTarget<Element>, PagePressDecline> {
  let decided = pagePressDecision(token, coordinate: false, settled: settled, reads: reads, walk: &walk)
  guard case .success(let target) = decided, !same(hit, token) else { return decided }
  var hitWalk: [String] = []
  guard case .success(let fromHit) = pagePressTarget(hit, coordinate: true, reads: reads, walk: &hitWalk), same(fromHit.element, target.element) else {
    walk = hitWalk
    return .failure(.nestedHit)
  }
  return decided
}

/// Whether a click may take the page press at all: the automatic route 4's eligibility (`autoForegroundApplies`: a
/// click method's plain left click on the ladder's own route 3, shared mode, the app not opted out) into a
/// Chromium-family process. The owner's `routes` override wins either way: 3 keeps the refusal, 4 never reaches route 3.
func pagePressApplies(automatic: Bool, route: InputRoute, forced: InputRoute?, button: MouseButton, count: Int, desktop: DesktopMode,
                      optedOut: Bool, engine: PageEngine) -> Bool {
  automatic && engine == .chromium
    && autoForegroundApplies(route: route, forced: forced, button: button, count: count, desktop: desktop, optedOut: optedOut)
}

/// How long after the press the pressed element and its page's document are watched (ruling 1647), and how often. A press
/// that lands as the page replaces its document, or as the element leaves it, can answer success and reach nothing (the
/// page-press gate: run 47997483883, Electron 44, a press 166 ms after the page's own navigation began, on the outgoing
/// document; run 48001487916, Chrome 155, a press 96 ms after a React root's remount began, on the element the remount
/// was replacing; each AXError 0 with no event on the page). 150 ms (the Decision Log's "#654 phase 2(b)", the watch's
/// length): every swallow sampled across three hosted runs first read failing within 108 ms of the press, while a longer
/// watch also catches rows a live list legitimately replaced (a delivered press answered unconfirmed: 1.0 % of a churning
/// list's presses at 150 ms, 8.7 % at 250 ms). It runs on every press, because nothing seen before the press marks a
/// changing page.
let pagePressDocumentWatchMs: Double = 150
let pagePressDocumentSampleMs: Double = 50

/// Whether the pressed element and its page hold for `pagePressDocumentWatchMs` after the press: false as soon as the
/// element no longer reads (gone from the page), or the web area no longer reads as one (gone with its document), reads
/// not loaded, or busy. An element the click's own handler removes reads the same, and so answers unconfirmed too.
func pagePressHeld<Element>(_ target: PagePressTarget<Element>, reads: PagePressReads<Element>, now: () -> Double,
                            sleep: (Double) -> Void) -> Bool {
  let end = now() + pagePressDocumentWatchMs
  while true {
    guard reads.role(target.element) != nil, reads.role(target.webArea) == "AXWebArea", reads.loaded(target.webArea) == true,
          reads.busy(target.webArea) != true else { return false }
    let left = end - now()
    guard left > 0 else { return true }
    sleep(min(pagePressDocumentSampleMs, left))
  }
}

/// The press's answer (ruling 1647: a press that could have been swallowed never answers as delivered): the press, then
/// the element and its document watched (`pagePressHeld`); either changed answers `clickUnconfirmed`. #665: when the
/// document still holds and the element is shown gone (`gone`, asked only then), the answer says so (`pressTargetGone`).
func pagePressConfirmed(app: String, press: () throws -> Void, held: () -> Bool, gone: () -> TargetGone? = { nil }) throws {
  try press()
  guard held() else { throw gone().map { pressTargetGone(app, $0) } ?? pagePressPageChanged(app) }
}

/// #665: whether the pressed element's page still reads as the same loaded document (`pagePressHeld`'s document checks
/// alone), so an element gone from it left that page rather than going with a new document.
func pagePressDocumentHolds<Element>(_ target: PagePressTarget<Element>, reads: PagePressReads<Element>) -> Bool {
  reads.role(target.webArea) == "AXWebArea" && reads.loaded(target.webArea) == true && reads.busy(target.webArea) != true
}

/// The page press's answer when its element left the page, or the page began replacing its document, as it was pressed.
func pagePressPageChanged(_ app: String) -> EngineError {
  EngineError(name: "clickUnconfirmed",
    "The click could not be confirmed: \(app)'s page replaced the element or began loading a new document as the click was pressed, so it may not have reached the element. Observe the app with get_app_state before any retry, and never retry blindly.")
}

/// Whether a decision made again at the action boundary, on a fresh hit, reaches the node first chosen (the re-review's
/// finding 1: a control that appeared at the point during the scan or the hold, a slider over a row, must not leave the
/// row pressed). A decline, or another node, is not.
func pagePressSameTarget<Element>(_ pressed: Element, again: Result<PagePressTarget<Element>, PagePressDecline>,
                                  same: (Element, Element) -> Bool) -> Bool {
  guard case .success(let now) = again else { return false }
  return same(now.element, pressed)
}

/// The page press's refusal at the action boundary (the high review's finding 2): the element token's node changed since
/// it was aimed (its point, window, frame, cover or identity; a virtualized list reuses a handle for another row).
func pagePressTargetChanged(_ app: String) -> EngineError {
  EngineError(name: "screenChangedSinceScreenshot",
    "The click was not sent: the element in \(app) moved or changed since it was observed. Observe the app again before clicking.")
}
