import ApplicationServices
import Foundation

// #665: an action whose target is gone just after it. A click whose control left the page and a set_value whose field
// the app replaced each stay unconfirmed (the engine cannot read its effect on a target that is no longer there), but
// the answer says what was seen, the target gone, often the action's own effect, in its sentence and as the meta's
// `targetGone`, so the agent observes before it retries rather than reading a failure. Gone is said only on positive
// evidence (`targetGone`): the handle reads invalid (kAXErrorInvalidUIElement), or its parent no longer lists it. A
// target that merely no longer reads stays the answer it was.

/// What became of an action's target (the meta's `targetGone`): `removed`, it left the app; `replaced`, it left and a
/// new element of its role now stands among its former parent's children, as when an app re-renders a field. Only a
/// target whose former place was observed (set_value's, from the observation) can read `replaced`; a click's reads
/// `removed`.
enum TargetGone: String, Equatable {
  case removed
  case replaced
}

/// Where the target stood before the action: its parent, the parent's children then (nil when they are not all known),
/// and its own role.
struct FormerPlace<Element> {
  let parent: Element
  let siblings: [Element]?
  let role: String
}

/// The reads `targetGone` makes: the live ones, or a test's fakes.
struct TargetGoneReads<Element> {
  /// Whether the handle answers kAXErrorInvalidUIElement.
  var invalid: (Element) -> Bool
  var parent: (Element) -> Element?
  /// Nil when they could not be read.
  var children: (Element) -> [Element]?
  var role: (Element) -> String?
  var same: (Element, Element) -> Bool
}

extension TargetGoneReads where Element == AXUIElement {
  static var live: TargetGoneReads<AXUIElement> {
    TargetGoneReads(invalid: { copyAttribute($0, kAXRoleAttribute).error == .invalidUIElement },
                    parent: { elementAttribute($0, kAXParentAttribute) },
                    children: { element in attribute(element, kAXChildrenAttribute).map { elementList($0) } },
                    role: { stringAttribute($0, kAXRoleAttribute) },
                    same: { CFEqual($0, $1) })
  }
}

/// Whether `element` is gone after an action, and how; nil without positive evidence. Gone: its handle reads invalid,
/// or the parent it reads (else its former one) lists children that do not hold it. A handle that still reads and whose
/// parent cannot be read, or that moved to another parent, is not gone. Replaced: gone, and its former parent's children
/// now hold an element of its role that was not among them before.
func targetGone<Element>(_ element: Element, former: FormerPlace<Element>? = nil, reads: TargetGoneReads<Element>) -> TargetGone? {
  let gone: Bool
  if reads.invalid(element) {
    gone = true
  } else if let holder = reads.parent(element) ?? former?.parent, let children = reads.children(holder) {
    gone = !children.contains { reads.same($0, element) }
  } else {
    gone = false
  }
  guard gone else { return nil }
  guard let former, let before = former.siblings, let now = reads.children(former.parent) else { return .removed }
  // At most `targetGoneRoleReads` newcomers' roles are read (the review of 7fb7b9a39..16e94e46b: a parent rebuilt with
  // many children must not hold the answer up); none of its role among them is `removed`.
  let newcomers = now.lazy.filter { child in !reads.same(child, element) && !before.contains { reads.same($0, child) } }
  return newcomers.prefix(targetGoneRoleReads).contains { reads.role($0) == former.role } ? .replaced : .removed
}

/// How many new children of a gone target's former parent `targetGone` reads the role of before it answers `removed`.
let targetGoneRoleReads = 16

/// #665: `clickUnconfirmed` for a press whose control was gone from the page just after it (`pressConfirmingValue`'s
/// value check, the page press's watch). The press went; a control's own handler often removes it (a tab's close
/// button), though a page re-rendering it as it was pressed can leave the press unreached (ruling 1647), so the remedy
/// is to observe. Carries `targetGone`.
func pressTargetGone(_ app: String, _ gone: TargetGone) -> EngineError {
  var error = EngineError(name: "clickUnconfirmed",
    "The click could not be confirmed: the control was gone from \(app)'s page just after it was pressed. That is often the click's own effect, as a close button removes its tab, but a page re-rendering the control as it was pressed can also leave the click unreached. Observe the app with get_app_state to see what happened before any retry, and never retry blindly.")
  error.targetGone = gone
  return error
}
