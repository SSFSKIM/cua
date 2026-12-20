import ApplicationServices
import CoreGraphics
import Foundation

// #470 (the coordinator's brief of 2026-12-14; the spike's counted run 49238486868 on main 6c0acc11e, branch
// spike/470-overlay): an element click by token on a row of Chrome's omnibox popup or a button of its permission prompt.
// Their element's own AXWindow is the overlay's window, not the browser window the observation walked (the walk records
// their trees under it, #453's README §Q3), so main's ladder carried them as any element: the omnibox row's point hits its
// inner group, so the click was synthesized, and route 3's activation raised the browser window over the person's (dedicated
// mode, 10/10) or #282's refusal sent it to route 4, which brought Chrome to the front for a moment (shared mode, 5/10); the
// prompt's button was pressed inside route 3's held activation and Chrome took nothing, answered ok (dedicated mode, 0/10
// taken). #453's overlay route, the one a coordinate click on the same rows takes, took both 8/8 in both modes with
// nothing raised and the frontmost app unchanged.
//
// So such an element is carried by that route: AXPress on the token's own element, nothing posted, nothing activated,
// confirmed by the overlay's window leaving the screen (`overlayClick`), else `clickUnconfirmed`. Which elements: in a
// Chromium-family app, an element whose own window (`ElementPointing.windowID`, read for every element click) is not the
// observed window (the screenshot's number), and whose recorded path from the observed window's root (the lineage, in
// memory) names the omnibox popup (its one web area titled `omniboxPopupTitle`) or a permission prompt (an alert dialog,
// no web area): every other element click is decided before any read is added, by those comparisons alone. Such a
// candidate is never left to route 3 or 4 (ruling 1066, finding 3): the token must name a row or button of the kind
// (`OverlayKind.rowRoles`), never its list or dialog (finding 2); its window must be listed on screen now, the app's, over
// the observed window at its layer, and read as the same kind (`overlayKind`); its live role, label and frame must be the
// token's recorded ones (finding 1: the label parts against the lineage's `ElementIdentity`, its type-tagged value
// decoded, `identityLabel`, and against the screenshot's record of it where that holds it), and it must not read
// disabled. Any of these failing refuses with nothing sent. Findings 4
// and 5 (a descendant at the point, the hit-test's budget) do not arise: the press goes to the token's element itself,
// and no hit-test is taken. Other overlays (a `<datalist>`, tab search's or a bubble's rows) keep main's route.

/// What an element click's element is, as #470 decides it: read for every element click already (its own window's
/// number and frame, `ElementPointing`), or held in memory (the observed window's number and the windows listed with the
/// screenshot, `ObservedScreenshot`; the token's recorded identity and frame, `LineageEntry`).
struct OverlayElementFacts<Element> {
  let element: Element
  let identity: ElementIdentity
  /// The token's recorded frame (global points, top-left), nil when it had none.
  let frame: CGRect?
  /// The element's own AXWindow's number and frame, read now.
  let window: CGWindowID?
  let windowFrame: CGRect?
  /// The observed window's number and the app's windows listed with its screenshot (nil when unread).
  let observedWindow: CGWindowID?
  let listedThen: [ListedWindow]?
  /// The screenshot's record of the element (found by its handle; nil when the record does not hold it): the label the
  /// observation showed, which a readiness refresh of the token's entry (`Lineage.resolve`'s `refreshFromHandle`, ruling
  /// 772) does not replace, as it replaces the entry's identity (the review of 6c0acc11..0890d9ad, item 2).
  var recorded: ScreenshotNode<Element>? = nil
}

/// #470's first test, in memory: a Chromium-family app's element whose own window is known and is not the observed one.
/// False answers main's route with nothing read.
func overlayElementGate(window: CGWindowID?, observedWindow: CGWindowID?, chromium: Bool) -> Bool {
  guard chromium, let window, let observedWindow else { return false }
  return window != observedWindow
}

/// The overlay the recorded path names (root first, the element last): the omnibox popup (exactly one web area on it,
/// titled `omniboxPopupTitle`), or a permission prompt (no web area, an alert dialog); nil for any other.
func overlayElementCandidate(_ path: [OverlayPathNode]) -> OverlayKind? {
  let pages = path.filter { $0.role == "AXWebArea" }
  if pages.count == 1, pages[0].title == omniboxPopupTitle { return .omniboxPopup }
  if pages.isEmpty, path.contains(where: { $0.subrole == alertDialogSubrole }) { return .permissionBubble }
  return nil
}

/// Ruling 1066, finding 1: a label part as the token's `ElementIdentity` recorded it. The title and the description are
/// its text (none when absent); the value is type-tagged by the lineage (`identityValue`: "s:" and the text for a string,
/// "n:", "b:", "u:" for a number, a boolean, a URL), so a string's is its text after the tag and any other is no text
/// (`nonText`), never compared as text. A value the read withheld or failed (#390, #405) is unreadable.
func identityLabel(_ identity: ElementIdentity, _ part: StalePointLabelPart) -> StalePointLabelRead {
  switch part {
  case .title: return .text(identity.title)
  case .description: return .text(identity.description)
  case .value:
    if identity.valueUnread || identity.valueFailed || identity.classificationFailed { return .unreadable }
    guard let value = identity.value else { return .text(nil) }
    return value.hasPrefix("s:") ? .text(String(value.dropFirst(2))) : .nonText
  }
}

/// Whether the element reads now, part by part (`overlayLabelParts`), the label the token recorded (`identityLabel`), the
/// live part cut by `bounded` as the recorded one was and an empty part counting as none, read strictly (#519). The
/// identity keeps no null (#500: the walk decodes a null slot as none), so a part recorded as none that reads null now is
/// passed over; any other unread, null or non-text part disagrees, and so does a comparison of no part at all.
func overlayIdentityLabelsAgree<Element>(_ identity: ElementIdentity, element: Element, reads: StalePointReads<Element>) -> Bool {
  func text(_ value: String?) -> String? { value.flatMap { $0.isEmpty ? nil : $0 } }
  var compared = false
  for part in overlayLabelParts(identity.role) {
    switch (identityLabel(identity, part), reads.readStrictLabel(element, part)) {
    case let (.text(recorded), .text(now)):
      guard text(recorded) == text(now.map(bounded)) else { return false }
      compared = true
    case (.text(nil), .null): continue
    default: return false
    }
  }
  return compared
}

/// The token's element read now against what the token recorded: alive, its recorded role, its recorded label
/// (`overlayIdentityLabelsAgree`) and, where the screenshot's record holds it, the label the observation showed
/// (`overlayLabelsAgree`, #453's strict comparison), its frame within `stalePointFrameTolerance` of the recorded one moved
/// by its window's move (`shift`), and enabled (or no AXEnabled at all); the first that fails, nil when all hold. Read
/// for the decision and again just before the press (`OverlayTarget.identity`).
func overlayElementIdentityRefusal<Element>(_ element: Element, identity: ElementIdentity, frame recorded: CGRect?, shift: CGVector,
                                            node: ScreenshotNode<Element>? = nil, reads: OverlayReads<Element>) -> OverlayRefusal? {
  let stale = reads.stale
  guard !stale.isGone(element) else { return .gone }
  guard stale.role(element) == identity.role else { return .roleChanged }
  guard overlayIdentityLabelsAgree(identity, element: element, reads: stale) else { return .labelChanged }
  if let node, node.role != identity.role || !overlayLabelsAgree(node, reads: stale) { return .labelChanged }
  guard let recorded, let frame = stale.frame(element),
        frameDistance(frame, recorded.offsetBy(dx: shift.dx, dy: shift.dy)) <= stalePointFrameTolerance else { return .frameMoved }
  switch reads.enabled(element) {
  case .enabled, .absent: return nil
  case .disabled, .failed: return .disabled
  }
}

/// #470's decision for a plain left element click (`facts`, `path` the recorded path from the observed window's root down
/// to the element, root first): `.notOverlay` keeps main's route; a candidate (`overlayElementCandidate`) is delivered
/// by #453's overlay route or refused, never left to main's. `windowsNow` reads the on-screen list (nil when unread),
/// only for a candidate; `pids` the app's and the element's processes.
func overlayElementPoint<Element>(_ facts: OverlayElementFacts<Element>, path: [OverlayPathNode], chromium: Bool, pids: Set<pid_t>,
                                  windowsNow: () -> [ListedWindow]?, reads: OverlayReads<Element>) -> OverlayPoint<Element> {
  guard overlayElementGate(window: facts.window, observedWindow: facts.observedWindow, chromium: chromium),
        let window = facts.window, let observed = facts.observedWindow, let kind = overlayElementCandidate(path) else { return .notOverlay }
  let identity = facts.identity
  let note = OverlayNote(row: facts.frame.map { OverlayNodeNote(role: identity.role, frame: $0) })
  func refuse(_ why: OverlayRefusal) -> OverlayPoint<Element> {
    var refused = note
    refused.refusedBy = (identity.role, why.rawValue)
    return .refuse(why, kind: kind, window: window, by: .element, note: refused)
  }
  // Finding 2: the row or button itself, never the list or dialog that holds it.
  guard kind.rowRoles.contains(identity.role) else { return refuse(.notARow) }
  // The overlay on screen now, the app's, over the observed window at its layer, and of the kind the path names.
  guard let list = windowsNow(), let over = list.firstIndex(where: { $0.number == window }),
        let at = list.firstIndex(where: { $0.number == observed }), over < at, pids.contains(list[over].owner), list[over].alpha > 0 else {
    return refuse(.notOneOverlay)
  }
  guard overlayKind(path, by: .element, chromium: chromium, overLayer: list[over].layer, observedLayer: list[at].layer) == kind else {
    return refuse(.unknownKind)
  }
  // The overlay's window's move since the screenshot, which the recorded frame is read against.
  var shift = CGVector.zero
  if let then = facts.listedThen?.first(where: { $0.number == window })?.bounds.origin, let now = facts.windowFrame?.origin {
    shift = CGVector(dx: now.x - then.x, dy: now.y - then.y)
  }
  let element = facts.element
  let recordedFrame = facts.frame
  let node = facts.recorded
  if let why = overlayElementIdentityRefusal(element, identity: identity, frame: recordedFrame, shift: shift, node: node, reads: reads) {
    return refuse(why)
  }
  let row = ScreenshotNode(element: element, role: identity.role, title: identity.title, description: identity.description,
                           subrole: identity.subrole, value: nil, editableAncestor: nil, labelsUnread: [], frame: recordedFrame ?? .zero,
                           shown: recordedFrame, depth: max(0, path.count - 1), subtreeRecorded: true)
  return .deliver(OverlayTarget(kind: kind, window: window, by: .element, row: row, shift: shift, identity: { reads in
    overlayElementIdentityRefusal(element, identity: identity, frame: recordedFrame, shift: shift, node: node, reads: reads)
  }))
}

/// #470's refusal of an element click it does not carry, nothing sent: the token names the overlay's list or dialog
/// (`notARow`), or the overlay or its row is not as the token recorded it (closed, gone, relabelled, moved, disabled).
func overlayElementRefused(app: String, why: OverlayRefusal, kind: OverlayKind?) -> EngineError {
  let overlay: String
  switch kind {
  case .omniboxPopup?: overlay = "address bar's suggestion list"
  case .permissionBubble?: overlay = "permission prompt"
  default: overlay = "popup"
  }
  switch why {
  case .notARow:
    return EngineError.invalidArguments(
      "This element ID names \(app)'s \(overlay) itself or a part that holds its rows or buttons, not one of them, so nothing was sent. Click the row or button by its own element ID.")
  case .disabled:
    return EngineError(name: "actionFailed", "\(app)'s \(overlay) button or row reads disabled, so nothing was sent.")
  default:
    return EngineError(name: "screenChangedSinceScreenshot",
      "The click was not sent: \(app)'s \(overlay) is no longer as the last observation showed it (\(overlayElementChange(why))). Observe \(app) with get_app_state, then click the row or button again by its new element ID.")
  }
}

/// The change a refusal names, in a few words.
private func overlayElementChange(_ why: OverlayRefusal) -> String {
  switch why {
  case .gone: return "the element is gone"
  case .roleChanged, .labelChanged: return "the element now reads otherwise"
  case .frameMoved: return "the element moved"
  case .notOneOverlay: return "it is no longer showing over the window"
  default: return "it could not be read as recorded"
  }
}

extension Engine {
  /// #470 for a plain left element click, before main's ladder (`click`): false leaves the click to main's route; a
  /// candidate is carried by #453's overlay route (true once its window was seen to close; `clickUnconfirmed` otherwise)
  /// or refused, nothing sent. Reads nothing beyond main's for an element whose window is the observed one.
  func overlayElementClick(_ target: ElementTarget, token: String, pointing: ElementPointing, app: ResolvedApp, appPid: pid_t,
                           chromium: Bool, guarding: InterventionGuard, context: ExecutionContext, meta: inout InputMeta) throws -> Bool {
    let screenshot = context.connection.observedScreenshot(app: app)
    guard overlayElementGate(window: pointing.windowID, observedWindow: screenshot?.windowNumber, chromium: chromium),
          let lineage = context.lineage, let recorded = context.connection.recordedPath(token, app: app, lineage: lineage) else { return false }
    let path = recorded.map { OverlayPathNode(role: $0.identity.role, title: $0.identity.title, subrole: $0.identity.subrole) }
    guard overlayElementCandidate(path) != nil else { return false }
    let reads = OverlayReads<AXUIElement>.live
    let facts = OverlayElementFacts(element: target.element, identity: target.entry.identity, frame: target.entry.frame, window: pointing.windowID,
                                    windowFrame: pointing.windowFrame, observedWindow: screenshot?.windowNumber, listedThen: screenshot?.windowsListed,
                                    recorded: screenshot?.nodes.first { CFEqual($0.element, target.element) })
    let decision = signposted("click.overlayElement") {
      overlayElementPoint(facts, path: path, chromium: chromium, pids: [appPid, target.owner], windowsNow: onScreenWindowListRead, reads: reads)
    }
    meta.elementClick = ElementClickRecord(plan: .action(kAXPressAction), reason: .overlay)
    var kind: OverlayKind?
    switch decision {
    case .notOverlay: return false
    case .deliver(let carried): kind = carried.kind
    case .refuse(_, let refusedKind, _, _, _): kind = refusedKind
    }
    let point = pointing.point
    let carried = try armingSettle(&meta, acted: { context.connection.markActed(app) }) { meta in
      try overlayClick(decision, app: app.displayName, reads: reads, windowShown: { number in onScreenWindowIDs().map { $0.contains(number) } },
                       now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) }, prepare: { [self] row in
        if unixMilliseconds() >= context.deadline { throw overlayDeadlinePassed }
        let owner = ownerPid(of: row, fallback: appPid)
        try refuseForbiddenOwner(owner)
        try actionTargets(owner, element: row, app: app, connection: context.connection)
        try guarding.checkInFlight()
      }, beforePress: {
        if unixMilliseconds() >= context.deadline { throw overlayDeadlinePassed }
        try guarding.checkInFlight()
      }, announce: { [self] in
        if let point { cursor.act(connection: context.connection.id, app: app.key, window: pointing.windowID, .click(point)) }
      }, perform: { gatedPerform($0, $1) }, meta: &meta)
    }
    // Never main's route for a candidate: a refusal, at the decision or at the identity read again before the press.
    guard carried else { throw overlayElementRefused(app: app.displayName, why: meta.overlayClick?.refused ?? .unread, kind: kind) }
    return true
  }
}
