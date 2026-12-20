import ApplicationServices
import Foundation

// perform_secondary_action (R/F-helper-logic.md §16.3, R/sky-behaviour.md §16; the Decision Log's M2a vendor reading,
// item 3): `action` is matched against the description of each action the element offers, the word the tree prints
// under Secondary Actions (`Increment`, not `AXIncrement`), exactly and case-sensitively, first hit, over the element's
// live actions **unfiltered** (filterActions is the renderer's, never applied here) plus the disclosure pseudo-actions
// SAIExpand and SAICollapse, which toggle AXDisclosing. The element is scrolled into view first. A page scroll first
// tries the scroll bar's page button. On a menu-bar item, AXPick with a menu records the item (MenuRecord.swift) and
// AXCancel clears the record; neither sends anything. Any other success clears the app's record. Route 1, or route 3
// when the app does not believe it has focus (its activation held, FocusHold.swift). Show Menu (AXShowMenu) answers
// success only once a menu is seen to open within 1 s, else `menuUnconfirmed` (#374, MenuConfirm.swift), where the
// vendor answers success on the Accessibility call's.

/// One action an element offers: its name and the description the model names it by.
struct OfferedAction: Equatable {
  let name: String
  let description: String
}

/// An action's description as FUN_1007816a0 gives it: the fixed English word, else a custom action's `Name:` text, else
/// the system's description, else the action's own name.
func describedAction(_ action: String, system: () -> String?) -> String {
  vendorActionWords[action] ?? customActionName(action) ?? system() ?? action
}

/// What the element offers now (`actions` 0x10077fc24 and `actionDescriptions` 0x10077ffbc on the refetchable element):
/// its live actions in order, then SAIExpand or SAICollapse when it is disclosable (AXDisclosing supported and settable),
/// by its current AXDisclosing.
func offeredActions(of element: AXUIElement, ax: AXOps) -> [OfferedAction] {
  var offered = ax.actions(element).map { action in OfferedAction(name: action, description: describedAction(action) { ax.describe(element, action) }) }
  if ax.isSettable(element, "AXDisclosing") {
    let name = bool(ax.read(element, "AXDisclosing")) == true ? "SAICollapse" : "SAIExpand"
    offered.append(OfferedAction(name: name, description: vendorActionWords[name]!))
  }
  return offered
}

/// The page-scroll actions and the scroll bar page button each tries first (`scrollUsingScrollBar(direction:)`
/// 0x100717ab8: an AXPress on the bar's page button). That the button is the bar's child with the standard page
/// subrole is cua's reading of it; the vendor's lookup was not decompiled.
private let pageButtons: [String: (bar: String, subrole: String)] = [
  "AXScrollUpByPage": (kAXVerticalScrollBarAttribute, kAXDecrementPageSubrole),
  "AXScrollDownByPage": (kAXVerticalScrollBarAttribute, kAXIncrementPageSubrole),
  "AXScrollLeftByPage": (kAXHorizontalScrollBarAttribute, kAXDecrementPageSubrole),
  "AXScrollRightByPage": (kAXHorizontalScrollBarAttribute, kAXIncrementPageSubrole),
]

/// Performs an offered action (`perform(action:)` 0x10077ffdc): a pseudo-action toggles AXDisclosing after re-checking
/// it is settable (a failed re-check does nothing); a page scroll presses the scroll bar's page button, and performs the
/// action only when that fails; anything else is the AX action.
func performOffered(_ action: OfferedAction, on element: AXUIElement, ax: AXOps) -> AXError {
  switch action.name {
  case "SAIExpand", "SAICollapse":
    guard ax.isSettable(element, "AXDisclosing") else { return .success }
    let open = bool(ax.read(element, "AXDisclosing")) == true
    guard NativeStop.current?.requested != true else { return .failure }
    return ax.write(element, "AXDisclosing", open ? kCFBooleanFalse : kCFBooleanTrue)
  default:
    if let page = pageButtons[action.name], let bar = ax.element(element, page.bar),
       let button = ax.children(bar).first(where: { ax.subrole($0) == page.subrole }),
       NativeStop.current?.requested != true, ax.perform(button, kAXPressAction) == .success {
      return .success
    }
    guard NativeStop.current?.requested != true else { return .failure }
    return ax.perform(element, action.name)
  }
}

/// The refusal of an action the element does not offer. The vendor's sentence ends with the decimal element index,
/// which only the service knows: it rewrites the sentence by this name (src/services/engine/service.mjs).
func invalidSecondaryAction(_ action: String) -> EngineError {
  EngineError(name: "invalidSecondaryAction", "\(action.prefix(256)) is not a valid secondary action for the element")
}

extension Engine {
  /// `perform_secondary_action {app, element, action}`.
  func performSecondaryAction(_ args: [String: Any], _ context: ExecutionContext) throws -> Any {
    guard let action = args["action"] as? String else { throw EngineError.invalidArguments("action is required") }
    let token = try requiredElementToken(args, context, method: "perform_secondary_action")

    var meta = InputMeta(context)
    do {
      let (app, appPid, guarding) = try inputPrologue(args, context, meta: &meta)
      let resolved = try targetElement(token, app: app, appPid: appPid, context: context)
      meta.inputRoute = .action
      let ax = AXOps.live
      // #664 (Minimized.swift): a Chromium-family page in a minimized window does not act on an accessibility action;
      // refused before anything scrolls it into view.
      if let refusal = minimizedPageActionRefusal(chromium: webAccessibility.isChromiumFamily(app.appPath),
                                                  minimized: { elementWindowMinimized(resolved.element, ax: ax) },
                                                insideWebArea: { liveInsideWebArea(resolved.element) }, app: app.displayName) {
        throw refusal
      }
      let target = try positionedTarget(resolved, token: token, app: app, appPid: appPid, context: context, guarding: guarding, effects: meta.effects)
      guard let chosen = offeredActions(of: target.element, ax: ax).first(where: { $0.description == action }) else {
        throw invalidSecondaryAction(action)
      }
      // Ruling 1ea561bc:782 (Placement.swift): a Raise on a window on another Space answers success and does nothing,
      // so it is refused before anything is sent.
      if let refusal = raiseRefusal(action: chosen.name, role: target.entry.identity.role, placement: {
        livePlacement(of: target.element, application: AXUIElementCreateApplication(target.owner), frame: frame(of: target.element))
      }, app: app.displayName) {
        throw refusal
      }
      // #664: and again once positioned, the element read afresh (a window minimized meanwhile).
      if let refusal = minimizedPageActionRefusal(chromium: webAccessibility.isChromiumFamily(app.appPath),
                                                  minimized: { elementWindowMinimized(target.element, ax: ax) },
                                                insideWebArea: { liveInsideWebArea(target.element) }, app: app.displayName) {
        throw refusal
      }
      if target.entry.identity.role == kAXMenuBarItemRole {
        if chosen.name == kAXPickAction, menuOfMenuBarItem(target.element, ax: ax) != nil {
          try holdMenuRecord(target.element, storedFrame: target.entry.frame, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
          return ["meta": meta.wire]
        }
        if chosen.name == kAXCancelAction {
          context.connection.clearMenuRecord(app: app.key)
          return ["meta": meta.wire]
        }
      }
      // Route 3's held activation when the app does not believe it has focus (FocusHold.swift); route 1 inside a
      // recorded menu's span.
      if actionRoute(for: target, app: app, connection: context.connection) == .activation {
        try holdElementFocus(target, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
      }
      // #374: a Show Menu answers success only once a menu is seen to open (MenuConfirm.swift); the menus open before
      // it are read first, so one already open, or a source whose baseline did not read, confirms nothing.
      let showsMenu = chosen.name == kAXShowMenuAction
      let menuScope = showsMenu ? MenuScope(element: target.element, hosts: menuHosts(of: target.element, ax: ax),
                                            applications: menuApplicationPids(owner: target.owner, appPid: appPid).map { prepare(AXUIElementCreateApplication($0)) }) : nil
      let menusBefore = menuScope.map { openMenus($0, ax: ax) } ?? MenuReading()
      var performed = AXError.failure
      // #664: a Press on a checkbox or radio button (a tab) is confirmed by its value, as an element click's is.
      let role = target.entry.identity.role
      try pressConfirmingValue(app: app.displayName, checksValue: secondaryPressChecksValue(action: chosen.name, role: role), role: role,
                               unconfirmed: actionValueUnconfirmed(app.displayName), goneIsSuccess: true,
                               readValue: { attribute(target.element, kAXValueAttribute).map { "\($0)" } }, now: monotonicMilliseconds,
                               sleep: { usleep(UInt32($0 * 1000)) }) {
        try guarding.checkInFlight()  // the last check, after the value's baseline read, just before the action
        // The cursor points at the element after the action returns, and only when it succeeded (Cursor/CursorHub.swift).
        cursor.afterElementAction(connection: context.connection.id, app: app.key, element: target.element, storedFrame: target.entry.frame) {
          meta.posting { performed = performOffered(chosen, on: target.element, ax: ax); return true }
          return performed == .success
        }
        context.connection.markActed(app)
        try NativeStop.check()
        guard performed == .success || (showsMenu && showMenuSent(performed)) else {
          throw EngineError(name: "actionFailed", "The element did not accept the \(chosen.description.prefix(256)) action.")
        }
      }
      context.connection.clearMenuRecord(app: app.key)
      if let menuScope {
        let record = awaitShownMenu(menuScope, before: menusBefore, performed: performed, ax: ax)
        meta.menu = record
        try menuAnswer(record, app: app.displayName)
      }
      return ["meta": meta.wire]
    } catch let error as EngineError {
      throw withMeta(error, meta)
    }
  }
}

/// #664: whether a secondary action's success needs its value confirmed: a Press on a checkbox or radio button (a tab).
func secondaryPressChecksValue(action: String, role: String) -> Bool {
  action == kAXPressAction && webAreaValueCheckedRoles.contains(role)
}
