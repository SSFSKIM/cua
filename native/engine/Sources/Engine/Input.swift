import AppKit
import ApplicationServices
import Foundation

// Input methods (the spec's Design, "Input", "Keys", "Text" and "User intervention"; R/F-helper-logic.md §5–6 and §9,
// R/sky-behaviour.md §10–14 and §18): click, press_key and type_text on the route table (Routes.swift): typed text and
// plain keys by route 2′, the plain post with no fake activation, and a ⌘ chord by route 3's held activation when the
// app does not believe it has focus (FocusHold.swift); clicks by route 1 where the element advertises the action and
// the hit-test gate passes (route 3's held activation first when the app does not believe it has focus), else by route
// 3, whose failed guard is refused as activationFailed with the click's own events never posted, or by route 4 in its
// place for an app the owner's override names (ForegroundAssist.swift), refused while the person is pressing keys or
// buttons anywhere on the Mac (#655); in shared mode a click's plain left click that route 3 refuses before anything
// of it reached the app takes route 4 too (#654, `deliverPointer`), unless the owner opted the app out (`routes:
// {<bundle id>: 3}`). The engine activates an app only for route 4, never moves the real pointer, posts
// to the process that owns the target element, and refuses a target served by a forbidden process before anything is
// posted (OwnerPolicy.swift). Every input request passes the intervention guard
// (Intervention.swift) before anything is posted, and a sequence checks it again between its events: between the
// activation and the click, between the presses of a key sequence, between the characters of typed text. Every result
// and every error raised after the arguments validate carries the input meta (Interfaces, EngineProtocol): {inputRoute,
// startedAt, endedAt, receivedAt, hidIdleMs}, startedAt/endedAt null while nothing was posted, inputRoute null until a
// route is chosen; the guard's duration rides as activationGuardMs when route 3 ran one, `intervention: "off"` when
// detection is off, `entered` on a type_text that keyed (never a concealed one), and `routeAdvice` once route 3's guard
// has failed three actions in a row for the app; route 3's pointer actions and the paste route add `delivery` (#200), the paste route its
// value-free diagnostics as `paste` (#187, Paste.swift), and every result on a
// connection whose after-action watch has repaired carries `afterActionRepairs` (Activation.swift AfterActionWatches).
// Route 3's left pointers follow the connection's device mode (#282, Routes.swift): in shared mode one into a Chromium web
// area is refused as backgroundClickRefused with nothing posted, or a plain click there is carried by the hit's own
// action (`elementClick.reason` webArea), and a click's plain left click still refused takes route 4 (#654); one whose
// own down consumed the activation's arm in a view not known to accept first mouse answers clickUnconfirmed after its
// events.
// A type_text, keyed or pasted (#361, Paste.swift), reads the focused field back and answers `typeUnconfirmed` unless
// it holds the text (#354, TypeReadback.swift, meta `typeReadback`), a password field by its length, its success with a
// note (#414, TypeReadbackLength.swift); a focused element that is not a text field, or none, answers success with a
// note that the text is not confirmed (#587); press_key answers once posted, its meta `keyEffect: "unconfirmed"`.
// The settle an action arms runs at the next get_app_state (markActed).
// Spike-only arguments, which the facade never sends: `spikeRoute` ("1"|"2'"|"2"|"3", force one route; route 2, the ⌘
// post, is reachable only this way), `spikeEventSource` ("private", post keys from a private event source instead of
// the HID-system one) and `spikeKeyed` (type_text: key through the layout regardless of the source routing, probe (e)'s
// per-context case; never for a concealed request). A non-concealed type_text that routes to the paste route is pasted
// (Paste.swift).

/// A route that carried an input (the spec's Design, "Input"; Interfaces, EngineProtocol's
/// `inputRoute: 1 | "2'" | 2 | 3 | 4 | "paste"`).
enum InputRoute: Equatable {
  case action       // 1: the element's accessibility action
  case plainPost    // 2′: the events posted to the owning pid, no ⌘ flag, no fake activation
  case commandPost  // 2: the same post, ⌘ added for a click into an inactive app (the vendor's background click); spike only
  case activation   // 3: the fake activation (nothing when the app already believes it has focus), then the plain post
  case foreground   // 4: the app activated, the plain post, the user's app restored (the owner's override, or #654's fallback)
  case paste        // type_text's paste route

  /// The wire's spelling: the numbered routes as numbers, 2′ as the string "2'".
  var wire: Any {
    switch self {
    case .action: return 1
    case .plainPost: return "2'"
    case .commandPost: return 2
    case .activation: return 3
    case .foreground: return 4
    case .paste: return "paste"
    }
  }

  /// The routes `spikeRoute` may force: every synthesized one, and for an element click also route 1.
  static let synthesized: [InputRoute] = [.plainPost, .commandPost, .activation]
  static let elementClick: [InputRoute] = [.action] + synthesized
}

/// The flags of a synthesized click's events: ⌘ for route 2 into an app that is not active (the AppKit convention for a
/// click an inactive window accepts, F §5.4); none for every other route, 2′'s plain post and route 3's included.
func clickFlags(_ route: InputRoute, targetActive: Bool) -> CGEventFlags {
  route == .commandPost && !targetActive ? .maskCommand : []
}

/// The steps of one request that may have taken effect (#212, `InputEffect`), noted as the request takes them. A
/// reference, so every copy of the request's meta (a focusing click's own, `focusingClick`) notes into the one record.
/// Route 3's activation and its clicks are read from what the fake activations actually posted on the request's thread
/// since the record began (`ActivationPosts`), not from the meta's records, which a shared join, an inert click on a
/// join or one as a hold unwinds would misstate.
final class InputEffects {
  private var counts: [InputEffect: Int] = [:]
  private let activationPostsAtStart = ActivationPosts.reading

  func note(_ effect: InputEffect) {
    counts[effect, default: 0] += 1
    AppRequest.current?.note(effect.rawValue)
  }

  /// Preparation writes run outside the action interval. A leaf admission
  /// veto and a real AX attempt can both return cannotComplete; only the
  /// latter may have changed the app. Don't try a fallback after a veto.
  static func preparing(_ effect: InputEffect, effects: InputEffects?, _ body: () -> AXError) throws -> AXError {
    let result = body()
    if let veto = AppRequest.current?.veto { throw veto }
    effects?.note(effect)
    return result
  }

  /// The effects noted and the activation posts made, in `InputEffect`'s order.
  var reached: [InputEffect] {
    let posted = ActivationPosts.effects(since: activationPostsAtStart)
    return InputEffect.allCases.filter { counts[$0, default: 0] > 0 || posted.contains($0) }
  }

  /// Runs `body`, the input it posts noted as `effect` instead (a focusing click's events are the focus's, not the
  /// action's own input).
  func posting<T>(as effect: InputEffect, _ body: () throws -> T) rethrows -> T {
    let before = counts[.input, default: 0]
    defer {
      let posted = counts[.input, default: 0] - before
      if posted > 0 {
        counts[.input] = before
        counts[effect, default: 0] += posted
      }
    }
    return try body()
  }
}

/// The input meta of one request, whatever it answered. The route and the two times fill in as the action proceeds, so
/// an error thrown midway carries the state reached then.
struct InputMeta {
  /// What the request did that may have taken effect, for an intervention's answer (#212); not on the wire otherwise.
  let effects = InputEffects()
  var nativeCleanupUnconfirmed = false
  var inputRoute: InputRoute? = nil  // null before a route is chosen
  var startedAt: Int64? = nil
  var endedAt: Int64? = nil
  var activationGuardMs: Double? = nil
  /// What the inert-point rule decided at the activation point when an activation ran: posted there, or why not.
  var activationClick: ActivationClick? = nil
  /// The click that activation posted (at the activation point, the inert one outside the frame, or none and why).
  var activationClickKind: ActivationClickKind? = nil
  /// How the request came by a held activation (`HeldActivations`: a new one, shared, re-armed, or a spent one replaced);
  /// the last acquire or refresh of the request's wins. Nil when it reached none.
  var activationJoin: ActivationJoin? = nil
  /// A synthesized element click whose hit-test answered nothing or only a container of the element, so the point
  /// could not be confirmed to reach it; reported as `pointUnconfirmed: true`.
  var pointUnconfirmed = false
  /// Intervention detection is off for this request (no Input Monitoring grant, or no tap): `intervention: "off"`.
  var interventionOff = false
  /// A type_text's UTF-16 units entered, on its result and on an error that stopped it; never for a concealed request,
  /// whose count would tell a secret's length. On an `inputSourceChanged` stop (#616, rulings 1291 and 1299) it is 0
  /// before any key down went out and absent after (`enteredRange`).
  var entered: Int?
  /// Why a concealed type_text was refused before anything was posted (`ConcealedRefusal`), so the wrapper names the
  /// cause found; a cause only, never a character, a position or a length.
  var concealedRefusal: ConcealedRefusal?
  /// #616 (rulings 1291, 1299): an `inputSourceChanged` stop after a key down went out: {0, the whole text}, no number
  /// cua could confirm. `entered` is then absent. Never for a concealed request.
  var enteredRange: (low: Int, high: Int)?
  /// #602 (ruling 1260): the engine's positive record that the request stopped before any of its input went out: no key,
  /// no ⌘V or Return, no value write (a scroll, an activation or a focus step may have run). Set only where the engine
  /// knows it, by the stretch of the request that threw, never inferred from a null `startedAt`, which also reads null on
  /// a path that posts nothing it stamps. Sent as `beforeInput: true` only when set; the secret wrapper says nothing was
  /// entered only on it (src/services/sky.mjs).
  var beforeInput = false
  /// The per-app route-4 override named once route 3's guard has failed three actions in a row for the app.
  var routeAdvice: String?
  /// Route 4 only: whether the user's key window is the one it was before the foreground assist (ForegroundAssist).
  var keyWindowRestored: Bool?
  /// Route 4 only: the machine-wide idle readings before its activation and before its events (#655, ForegroundAssist).
  var foregroundIdle: ForegroundIdleRecord?
  /// Route 4 only: whether the user's app was frontmost again after the activation (#655); nil when none ran.
  var foregroundRestored: Bool?
  /// Route 4 only (#654): why it carried the click, the owner's override or the engine's fallback after route 3's refusal.
  var foregroundReason: ForegroundReason?
  /// #654 phase 2(b) (PagePress.swift): `axpress` when a background page's click was carried by Chromium's own AXPress on
  /// the element its handler sits on (route 1, no window raised); `pressRouteDeclined`, why that press was not taken
  /// and the click went on to route 3's refusal and so, unless opted out, route 4.
  var pressRoute: String?
  var pressRouteDeclined: PagePressDecline?
  /// The milliseconds from the engine's last enablement write attempt to the page press's decision; nil with none.
  var pressSinceEnablementMs: Int?
  /// Route 4 only (#654): whether a press by the person came while the app was in front, after the last idle reading
  /// (ForegroundAssist `pressedWhileInFront`); nil when it was not read.
  var foregroundPressedInFront: Bool?
  /// Route 3's pointer actions: what the delivery guard after the action's events saw and did (#200); nil when none ran.
  var delivery: DeliveryGuardOutcome?
  /// #538: a shared pointer refused before its events, no activation standing and another app in front, with the
  /// readings (`PointerRefusalRecord`), on the refusal and on the element route that carried it instead.
  var pointerRefusal: PointerRefusalRecord?
  /// The paste route's value-free diagnostics of its last line (#187, Paste.swift `PasteDiagnostics`); nil off it.
  var paste: PasteDiagnostics?
  /// #663: the focus settle a key sequence ran before its first key after a focus-moving key (FocusSettle.swift).
  var focusSettle: FocusSettleRecord?
  /// An element click's plan, the ladder's reason and the hit-test's answer (#188, Routes.swift ElementClickRecord).
  var elementClick: ElementClickRecord?
  /// set_value's and select_text's focus of a WebKit page's field by its caret, then its press (#324,
  /// `focusByCaretFirst`): the last step and its read-back, and the caret write's AXError when it was not success.
  var fieldFocus: TextEntryFocusRecord?
  /// The sentence a success carries to the model beside the meta (the result's `note`; a focusing click's, #283).
  var note: String? = nil
  /// #582 (rulings 1207 and 1210): the pid the keys went to when their final read's walk was cut off at its time budget;
  /// their result, or an error after they were posted, carries the notice (`keyTargetCutOffNotice`).
  var keyTargetCutOff: pid_t? = nil
  /// A coordinate click's placement, from the screenshot point to the posted events (#259, Routes.swift).
  var coordinateClick: CoordinateClickRecord?
  /// #288's establishment of a page tree not yet seen, before a left click's walk (Routes.swift `establishedPointerView`).
  var pointerEstablish: PointerEstablishRecord?
  /// #296's stale-point guard at a coordinate pointer's point (StalePoint.swift): kept or refused and why, rechecked after an element route's wait.
  var stalePoint: StalePointRecord?
  /// #328's scroll confirmation (ScrollConfirm.swift): the container read, the move seen, the end, the fallback's write.
  var scroll: ScrollConfirmRecord?
  /// #354's read-back of a keyed type_text (TypeReadback.swift): confirmed or why not, its cost, lengths on a mismatch.
  var typeReadback: TypeReadbackRecord?
  /// #354: press_key answers once its keys are posted, so what an editing key did is not confirmed; said on its every
  /// answer once it posts (`keyEffect: "unconfirmed"`).
  var keyEffectUnconfirmed = false
  /// #374's Show Menu confirmation (MenuConfirm.swift): where the new menu was seen, or that none was, and the wait.
  var menu: MenuConfirmRecord?
  /// #454's coordinate click on an open menu's item (MenuItemPoint.swift): delivered as the item's action and its effect,
  /// or why it was refused.
  var menuItemClick: MenuItemClickRecord?
  /// #458's coordinate click on a closed pop-up button or a combo box's arrow (PopUpPoint.swift): delivered as its AXPress,
  /// its effect and the restore of the person's window order, the refusal of a combo box with no pressable arrow, or why
  /// main's path was kept.
  var popUpClick: PopUpClickRecord?
  /// #453's click on a row of a window the app shows over the observed one (OverlayClick.swift): carried by the row's
  /// AXPress and whether its effect was seen, or why #452's refusal stood.
  var overlayClick: OverlayClickRecord?
  /// #359's wait for a posted click before an accessibility action on the text, and set_value's watch after its write
  /// (ClickOrdering.swift); nil when no pointer press to the app was pending.
  var pendingClick: PendingClickRecord?
  /// #390's read-back of a set_value written without the focus fallback (ValueWithoutFocus.swift): its result, reads and
  /// time, never the value.
  var unfocusedValue: UnfocusedValueReadback?
  /// #214's read-back of select_text's selection after its write (TextSelection.swift): the range written, the answer,
  /// the reads and their time, never a text.
  var selectReadback: SelectReadbackRecord?
  /// With detection on, the milliseconds from the app's last attributed user event to the request's receipt (null when
  /// none was attributed while the app was driven); with detection off, the machine-wide HID idle time at receipt.
  var hidIdleMs: Int?
  let context: ExecutionContext

  init(_ context: ExecutionContext) {
    self.context = context
    hidIdleMs = context.hidIdleMs
  }

  /// The meta of an input request refused in the request's prologue, before its method ran (#602).
  static func beforeInput(_ context: ExecutionContext) -> InputMeta {
    var meta = InputMeta(context)
    meta.beforeInput = true
    return meta
  }

  /// What the request's intervention guard says about it: detection off, or the idle time since the app's last
  /// attributed event.
  mutating func apply(_ guarding: InterventionGuard) {
    if guarding.detection {
      hidIdleMs = guarding.idleMilliseconds(at: context.receivedAt)
    } else {
      interventionOff = true
    }
  }

  /// The action interval's one rule, for every method that posts events: `post` posts one event (or one group posted
  /// back to back) and answers whether it was posted. `startedAt` is stamped as the first post that succeeds begins and
  /// `endedAt` after the last one that succeeded, so a request that posts nothing (refused, stopped before its first
  /// event, empty, or whose first event could not be created) keeps both null (`cua/actionInterval`). The secret wrapper
  /// does not read "nothing entered" from that: only from `beforeInput`, which the stretch that knows sets (#602). A post
  /// is noted as `effect`, the action's own input unless a preparation step says otherwise (#212).
  @discardableResult
  mutating func posting(as effect: InputEffect = .input, _ post: () -> Bool) -> Bool {
    let request = AppRequest.current
    let before = request?.submissions
    let begun = unixMilliseconds()
    guard post(), request?.veto == nil || request?.submissions != before else { return false }
    effects.note(effect)
    if effect == .input { context.connection.inputsPosted += 1 }
    if startedAt == nil { startedAt = begun }
    endedAt = unixMilliseconds()
    return true
  }

  var wire: [String: Any] {
    var wire: [String: Any] = [
      "inputRoute": inputRoute?.wire ?? NSNull(),
      "startedAt": startedAt.map { Int($0) } ?? NSNull(),
      "endedAt": endedAt.map { Int($0) } ?? NSNull(),
      "receivedAt": Int(context.receivedAt),
      "hidIdleMs": hidIdleMs ?? NSNull(),
    ]
    if let activationGuardMs { wire["activationGuardMs"] = activationGuardMs }
    if let activationClick { wire["activationClick"] = activationClick.rawValue }
    if let activationClickKind { wire["activationClickKind"] = activationClickKind.wire }
    if let activationJoin { wire["activationJoin"] = activationJoin.rawValue }
    if nativeCleanupUnconfirmed { wire["nativeCleanupUnconfirmed"] = true }
    if pointUnconfirmed { wire["pointUnconfirmed"] = true }
    if interventionOff { wire["intervention"] = "off" }
    if let entered { wire["entered"] = entered }
    if let concealedRefusal { wire["concealedRefusal"] = concealedRefusal.rawValue }
    if let enteredRange { wire["enteredRange"] = ["low": enteredRange.low, "high": enteredRange.high] }
    if beforeInput { wire["beforeInput"] = true }
    // Only once keys were posted: a refusal before them claims nothing about where keys went.
    if let keyTargetCutOff, startedAt != nil { wire["keyTargetCutOff"] = ["pid": Int(keyTargetCutOff)] }
    if let routeAdvice { wire["routeAdvice"] = routeAdvice }
    if let keyWindowRestored { wire["keyWindowRestored"] = keyWindowRestored }
    if let foregroundIdle { wire["foregroundIdle"] = foregroundIdle.wire }
    if let foregroundRestored { wire["foregroundRestored"] = foregroundRestored }
    if let foregroundReason { wire["foregroundReason"] = foregroundReason.rawValue }
    if let foregroundPressedInFront { wire["foregroundPressedInFront"] = foregroundPressedInFront }
    if let pressRoute { wire["pressRoute"] = pressRoute }
    if let pressRouteDeclined { wire["pressRouteDeclined"] = pressRouteDeclined.rawValue }
    if let pressSinceEnablementMs { wire["pressSinceEnablementMs"] = pressSinceEnablementMs }
    if let delivery { wire["delivery"] = delivery.wire }
    if let pointerRefusal { wire["pointerRefusal"] = pointerRefusal.wire }
    if let paste { wire["paste"] = paste.wire }
    if let focusSettle { wire["focusSettle"] = focusSettle.wire }
    if let elementClick { wire["elementClick"] = elementClick.wire }
    if let fieldFocus {
      var focus: [String: Any] = ["focus": fieldFocus.focus.rawValue, "focusStep": fieldFocus.step.rawValue]
      if let error = fieldFocus.caretWriteError { focus["caretWriteError"] = Int(error) }
      wire["fieldFocus"] = focus
    }
    if let coordinateClick { wire["coordinateClick"] = coordinateClick.wire }
    if let pointerEstablish { wire["pointerEstablish"] = pointerEstablish.wire }
    if let stalePoint { wire["stalePoint"] = stalePoint.wire }
    if let scroll { wire["scroll"] = scroll.wire }
    if let typeReadback { wire["typeReadback"] = typeReadback.wire }
    if keyEffectUnconfirmed { wire["keyEffect"] = "unconfirmed" }
    if let menu { wire["menu"] = menu.wire }
    if let menuItemClick { wire["menuItemClick"] = menuItemClick.wire }
    if let popUpClick { wire["popUpClick"] = popUpClick.wire }
    if let overlayClick { wire["overlayClick"] = overlayClick.wire }
    if let pendingClick { wire["pendingClick"] = pendingClick.wire }
    if let unfocusedValue { wire["unfocusedValue"] = unfocusedValue.wire }
    if let selectReadback { wire["selectReadback"] = selectReadback.wire }
    if let afterActionRepairs = context.connection.afterAction.wire { wire["afterActionRepairs"] = afterActionRepairs }
    return wire
  }
}

/// Attaches `meta` to an error (the wire's `meta` member, beside code, message and errorName), in place of any meta it
/// had, except the permission boundary's marker (Permissions.swift), which an input method's permissionsPending keeps. A
/// userIntervened answer names what the meta reached as what may have taken effect (#212), in its message and as the
/// meta's `interruption`. An answer whose target was seen gone carries it as `targetGone` (#665, TargetGone.swift).
func withMeta(_ error: EngineError, _ meta: InputMeta) -> EngineError {
  var error = error
  var wire = meta.wire
  if let permission = (error.extra["meta"] as? [String: Any])?["permission"] { wire["permission"] = permission }
  if (error.extra["meta"] as? [String: Any])?["nativeCleanupUnconfirmed"] as? Bool == true { wire["nativeCleanupUnconfirmed"] = true }
  if let gone = error.targetGone { wire["targetGone"] = gone.rawValue }
  if (error.extra["meta"] as? [String: Any])?["heldCleanupUnconfirmed"] as? Bool == true { wire["heldCleanupUnconfirmed"] = true }
  error.extra["meta"] = wire
  return error.interrupted(adding: meta.effects.reached)
}

/// A synthesized click's delivery: under route 3 the fake activation first (nothing when the app already believes it has
/// focus), leased from `activations` for the click's duration (shared when a hold keeps the process active, withdrawn
/// only when no other holder relies on it), then the click's events posted back to back to the target's process; under
/// route 4 the events are posted while the foreground assist holds the app in front, `beforeActivating` run before it
/// (whether or not it activates). A failed guard throws before any of
/// the click's events is posted, and nothing is retried (never with ⌘). `beforePosting` runs once the app is prepared,
/// just before the events (the intervention guard's in-flight check: a user event during the activation stops the
/// click); `announce` (the agent cursor's hook, which only enqueues) runs after it, as the events are about to go out.
/// The meta carries the route from the start, so a refusal names the route that failed.
func deliverClick(_ target: ClickTarget, route: InputRoute, button: MouseButton, count: Int, activation: FakeActivation?,
                  activations: HeldActivations = HeldActivations(), foreground: ForegroundAssist? = nil,
                  pointer: PointerTarget = .acceptingFirstMouse, targetActive: () -> Bool,
                  beforeActivating: () throws -> Void = {}, beforePosting: () throws -> Void = {}, announce: () -> Void = {},
                  pointerPosted: () -> Void = {}, post: (CGEvent, pid_t) -> Void, meta: inout InputMeta) throws {
  try deliverPointer(to: target.pid, route: route, activation: activation, activations: activations, postsLeftMouseDown: button == .left,
                     foreground: foreground, pointer: pointer, beforeActivating: beforeActivating, beforePosting: beforePosting,
                     announce: announce, pointerPosted: pointerPosted, post: post, meta: &meta) {
    clickEvents(target, button: button, count: count, flags: clickFlags(route, targetActive: targetActive()))
  }
}

/// What `deliverFrontmostFieldClick` did (#258, ruling 1171).
enum FrontmostFieldDelivery: Equatable {
  case posted
  /// Another app was frontmost just before the events: nothing posted, for main's action route to carry the click.
  case frontmostLost
}

/// #258's carrier for a web page's text field in the frontmost app (ElementClickCarrier `frontmostField`): a plain left
/// click (route 2′) posted to the field's serving process with no activation and no foreground assist, since the app
/// is in front by the gate's own identity (`frontmostIsTarget`: the serving process or the app, never key focus alone),
/// so a helper-served field gets the plain click too. `beforePosting` (the in-flight check) runs first, then the front
/// is read again, immediately before the events: if another app has come forward since the plan, nothing is posted and
/// the answer is `.frontmostLost`, with no route recorded.
func deliverFrontmostFieldClick(_ target: ClickTarget, appPid: pid_t, frontmost: () -> pid_t?, beforePosting: () throws -> Void = {},
                                announce: () -> Void = {}, pointerPosted: () -> Void = {}, post: (CGEvent, pid_t) -> Void,
                                meta: inout InputMeta) throws -> FrontmostFieldDelivery {
  struct FrontmostLost: Error {}
  do {
    try deliverClick(target, route: .plainPost, button: .left, count: 1, activation: nil, targetActive: { true }, beforePosting: {
      try beforePosting()
      guard frontmostIsTarget(frontmost(), pid: target.pid, appPid: appPid) else { throw FrontmostLost() }
    }, announce: announce, pointerPosted: pointerPosted, post: post, meta: &meta)
  } catch is FrontmostLost {
    meta.inputRoute = nil
    return .frontmostLost
  }
  return .posted
}

/// What a left pointer action aims at, for #282's rules (Routes.swift): the view its point hits, the app's name for the
/// sentences, the action's noun, and the element route a refused plain click takes instead (the hit's own action, which
/// fills the meta it is given; nil where there is none, and the action is refused).
struct PointerTarget {
  let view: PointerView
  let app: String
  var noun = "click"
  /// The page engine of the app the pointer aims at (#315): its refusal names what still works there
  /// (`backgroundFieldAlternative`).
  var engine: PageEngine = .other
  var elementRoute: ((inout InputMeta) throws -> Void)? = nil
  /// #458: the route that takes the pointer's place outright, decided before delivery (a qualifying `<select>`'s press on
  /// #282's element route): run instead of any activation or event, whatever the activation would click, never as a
  /// fallback the activation's refusal alone reaches (the re-review of 75fecad2..1d70a333, item 1).
  var pressRoute: ((inout InputMeta) throws -> Void)? = nil
  /// #296's refusal of a stale point (StalePoint.swift), thrown before anything is posted on every path that would post
  /// the pointer's events; nil when the guard kept the point or did not run (an element's own point).
  var staleRefusal: EngineError? = nil

  /// The unit tests' default: a view known to accept first mouse, where a pointer's path is the one before #282.
  static var acceptingFirstMouse: PointerTarget { PointerTarget(view: .acceptsFirstMouse, app: "the app") }
  /// A pointer into a view known to accept first mouse in `app`, named in its sentences: every button's before #282's
  /// left-pointer reading, so a right or middle click's refusal names the app (#538, ruling 1174).
  static func acceptingFirstMouse(in app: ResolvedApp) -> PointerTarget { PointerTarget(view: .acceptsFirstMouse, app: app.displayName) }
}

/// A synthesized pointer action's delivery (a click's, a drag's), as `deliverClick` describes it: `events` makes the
/// action's events once the app is prepared, and they are posted back to back to `pid`. `activations` is the engine's
/// registry; the default, a registry of the action's own, shares with nothing (the unit tests'). `beforeActivating` (the
/// in-flight intervention check) runs under the registry's lock, so a user event that lands while the action waits
/// behind another holder's activation stops it before its activation and activation click; `beforePosting` runs again
/// just before the events, and `announce` once they are made and about to be posted. Under route 3 the events go out
/// through the standing activation's delivery guard (`FakeActivation.deliver`, #200), inside the activation's own
/// screen-update hold when this action ran it, on the window the events name; in shared mode held until the window order
/// reads back, to a 200 ms cap after the events under a 300 ms ceiling from the hold's start (#324), when that
/// activation clicked its in-window activation point (#321). An action whose
/// events open with a left mouse down (`postsLeftMouseDown`: a left click, a drag) lets that consume the activation's
/// arm, as before #187's inert click: no inert click goes before it, and one goes at the release only when none went (a
/// stop before the events); the click that consumed it rides in the meta when this action ran the activation or
/// consumed its arm.
///
/// #282 (Routes.swift), by the connection's device mode, for a left pointer (`postsLeftMouseDown`) under route 3: in
/// shared mode one into a Chromium or (#315) Gecko web area, or such a hit not established outside one (`pointer.view.mayBeWebArea`), meeting an activation that clicks no activation point is
/// refused by the registry before anything is posted, and answers by `pointer.elementRoute` when it has one, else as
/// `backgroundClickRefused`; only one into a view known to accept first mouse re-arms a spent hold. In dedicated mode the
/// arm's inert click goes early, no hold is re-armed, and the events go out with no delivery guard and no after-action
/// watch: the window may come forward and stays so. Everywhere, events whose own mouse down consumed the arm into a view
/// not known to accept first mouse answer `clickUnconfirmed` once they are out.
///
/// #296: a pointer whose point the stale-point guard refused (`pointer.staleRefusal`) throws that refusal before anything
/// is posted, activated, withdrawn or pressed, #282's element route included (the design session's ruling 1ea561bc
/// ca82a6f4); a kept point's element route checks again what it presses (StalePoint.swift `StalePointGate`).
///
/// #538 (ruling 1173): in shared mode, a pointer with no activation standing (the app believed it had focus: key focus
/// with another app frontmost, or a front lost since) is refused by the delivery guard's front read just before its
/// events when another app is in front, nothing posted, and answers as #282's refusal does: by `pointer.elementRoute`
/// when it has one, else as `keyFocusOnlyRefused`; the meta's `pointerRefusal` carries the readings either way.
///
/// #359: `pointerPosted` runs once the action's own events are posted (ClickOrdering.swift: the window in which an
/// accessibility action on the process's text waits for them to land); never on #282's element route, which posts none.
func deliverPointer(to pid: pid_t, route: InputRoute, activation: FakeActivation?, activations: HeldActivations = HeldActivations(),
                    postsLeftMouseDown: Bool = true, dragWindow: ClickTarget? = nil, foreground: ForegroundAssist? = nil, pointer: PointerTarget = .acceptingFirstMouse,
                    beforeActivating: () throws -> Void = {}, beforePosting: () throws -> Void = {}, announce: () -> Void = {},
                    pointerPosted: () -> Void = {}, post: (CGEvent, pid_t) -> Void, meta: inout InputMeta, events: () -> [CGEvent]) throws {
  meta.inputRoute = route
  if let stale = pointer.staleRefusal { throw stale }
  if let pressRoute = pointer.pressRoute {
    try NativeStop.check()
    try pressRoute(&meta)
    return
  }
  let shared = meta.context.connection.desktop == .shared
  // An earlier action's after-action watch ends before anything of this one happens (its activation included).
  let watches = meta.context.connection.afterAction
  watches.cancel()
  var release: (() -> Bool)?
  var standing: FakeActivation?
  var reportsArm = false
  var consumedArm = false
  defer {
    _ = release?()  // every path out of the action, error or success, ends its lease
    if reportsArm, let kind = standing?.clickKind { meta.activationClickKind = kind }  // a release's inert click included
  }
  defer { activation?.releaseOpenHold() }  // a stop before the events ends the activation's hold with the action
  // The interval is stamped as the events are posted, so an error after them (route 4's restore) still says they were.
  // `ready` is route 4's last idle reading (ForegroundAssist), taken once only the events' posting is left.
  func send(_ ready: () throws -> Void = {}) throws {
    try beforePosting()
    let made = events()
    guard !made.isEmpty else { throw EngineError(name: "eventCreationFailed", "The mouse events could not be created.") }
    try ready()
    // The interval is the events' own posting, inside the delivery guard's hold when one stands: the guard's setup and its
    // samples after the events are its own time (`delivery.guardMs`), not the action's.
    var stopped = false
    func postAll() -> Bool {
      // The arm may just have become available after waiting out another holder.
      // A refused first down must leave it for the release's inert click.
      let posted = meta.posting {
        var last: CGEvent?
        for event in made {
          if NativeStop.current?.requested == true {
            stopped = true
            guard let last else { return false }
            switch event.type {
            case .leftMouseUp, .rightMouseUp, .otherMouseUp:
              // A drag ends where it stopped, never at the requested drop point.
              if let dragWindow {
                event.location = last.location
                stampWindow(event, id: dragWindow.windowID, frame: dragWindow.windowFrame,
                            point: last.location, windowIDField: false)
              }
            case .leftMouseDragged: continue
            default: return true
            }
          }
          event.timestamp = DispatchTime.now().uptimeNanoseconds
          post(event, pid)
          last = event
        }
        return true
      }
      if posted { pointerPosted() }
      return posted
    }
    // The agent cursor is told only once the events are sure to go out: inside the delivery guard's `post`, after its
    // refusal (#538, ruling 1174: a refused pointer moves no cursor, and its element route announces its own action).
    func postEvents() {
      if NativeStop.current?.requested == true { stopped = true; return }
      announce()
      if let standing { if standing.postAction(made, postAll) { reportsArm = true; consumedArm = true } } else { _ = postAll() }
    }
    // Dedicated mode puts nothing back: no delivery guard, no after-action watch (the Linux foreground route's choice).
    if let standing, shared {
      meta.delivery = try standing.deliver(window: stampedWindow(of: made), watches: watches, pointer: true, ranBy: activation, postEvents)
    } else { postEvents() }
    if stopped { throw nativeStopRequested }
  }
  // Route 4: the events posted while the assist holds the app in front, its readings and reason into the meta.
  func assisted(_ foreground: ForegroundAssist) throws {
    meta.inputRoute = .foreground
    defer {  // on a refusal or a restore failure too
      meta.foregroundReason = foreground.reason
      meta.keyWindowRestored = foreground.keyWindowRestored
      meta.foregroundIdle = foreground.idle
      meta.foregroundRestored = foreground.restored
      meta.foregroundPressedInFront = foreground.pressedWhileInFront
      if foreground.activated { meta.effects.note(.foregroundActivation) }
    }
    // One assist at a time engine-wide (#654), held from before the caller's last checks to after the restore, so what
    // they and the eligibility read is what the activation meets. Not taken within the bound: nothing is sent.
    guard foregroundAssistLock.lock(before: Date(timeIntervalSinceNow: foregroundAssistWaitMs / 1000)) else {
      if foreground.reason == .autoForeground { throw AutoForegroundDeclined() }
      throw EngineError(name: "activationFailed",
                        "The action was not performed: another click held an app in front for longer than this one could wait. Nothing was clicked; try again.")
    }
    defer { foregroundAssistLock.unlock() }
    foreground.engaged = true
    try beforeActivating()  // route 4's too: after the stale point's and the press route's turns, before the assist
    try foreground.run(send)
    if foreground.pressedWhileInFront == true {
      meta.note = [meta.note, pressedInFrontNotice(foreground.app)].compactMap { $0 }.joined(separator: " ")
    }
  }
  // #654: route 3's refusal of a click before anything of it was posted (-10005), carried by route 4 instead when the
  // caller gave the automatic assist (`autoForegroundApplies`); `error` stands otherwise. No lease or activation stands
  // on that path (#282's refusal comes before subtype 1, #538's with none standing), so the assist posts its events
  // plainly. An `activationFailed` never falls back: route 3's undoing of the activation can post its kept inert click to
  // the process, and a click after it could be a second one (phase 2 of #654).
  let automatic = route == .activation && foreground?.reason == .autoForeground ? foreground : nil
  func fallingBack(_ error: EngineError) throws {
    guard let automatic else { throw error }
    _ = release?()
    release = nil
    standing = nil
    reportsArm = false
    do {
      try assisted(automatic)
    } catch is AutoForegroundDeclined {
      // Declined before anything was activated: the caller's check found the target changed, no other app was known to
      // be in front to put back, or another assist held the front past the bound. Route 3's answer stands.
      meta.inputRoute = .activation
      meta.foregroundReason = nil
      meta.foregroundIdle = nil
      throw error
    }
  }
  // #282's and #538's refusal, nothing posted: the pointer's element route when it has one, else `refusal`. A
  // `backgroundClickRefused` from either, with nothing of the request's input, focus or activation click reached since
  // its start (`InputEffects`), falls back (#654); every other answer of the element route stands, its press included.
  func refused(_ refusal: EngineError) throws {
    do {
      guard let elementRoute = pointer.elementRoute else { throw refusal }
      try NativeStop.check()
      try elementRoute(&meta)
    } catch let error as EngineError where error.errorName == "backgroundClickRefused" {
      guard meta.startedAt == nil, meta.effects.reached.allSatisfy(autoForegroundTolerates.contains) else { throw error }
      try fallingBack(error)
    }
  }
  if route == .activation, let activation {
    activation.holdsThroughDelivery = shared
    activation.holdsUntilOrderReadsBack = shared  // #321: when its activation clicks its in-window activation point
    let hold = postsLeftMouseDown
      ? PointerHold(defersArmClick: shared, rearmsSpentArm: shared && pointer.view == .acceptsFirstMouse,
                    refusedWithoutActivationPointClick: shared && pointer.view.mayBeWebArea)
      : nil
    // A failed guard says how long it held; a shared activation runs none and leaves the meta's time in place (a
    // focusing click inside set_value's held activation), unless the action re-arms a hold of its own connection whose
    // arm was spent early (`HeldActivations.acquire`), whose new activation's guard and click are recorded as a run's.
    do {
      // #671: a refusal because the app came to the front is watched after, as a delivered click is (dedicated mode
      // puts nothing back).
      release = try activations.acquire(pid: activation.pid, holder: ActivationHolder(connection: meta.context.connection.id),
                                        pointer: hold, watches: shared ? watches : nil, beforeActivating: beforeActivating,
                                        make: { activation }, meta: &meta)
    } catch is PointerRefused {
      try refused(backgroundClickRefused(pointer.app, engine: pointer.engine))
      return
    }
    standing = activations.activation(of: activation.pid)
    reportsArm = standing === activation
  }
  if route == .foreground, let foreground {
    try assisted(foreground)
  } else {
    do {
      try send()
    } catch let refusedHere as PointerRefused {
      // #538: refused by the delivery guard, nothing posted. The lease of an activation that never ran is given back
      // first, so the element route starts from what #282's refusal before the activation leaves.
      guard let record = refusedHere.keyFocusOnly else { throw refusedHere }
      meta.pointerRefusal = record
      _ = release?()
      release = nil
      try refused(keyFocusOnlyRefused(pointer.app, noun: pointer.noun, record))
      return
    }
  }
  if consumedArm, pointer.view != .acceptsFirstMouse { throw clickUnconfirmed(pointer.app, noun: pointer.noun) }
}

/// #654: the automatic assist declined before anything was activated (a caller's `beforeActivating` found the click's
/// target changed since route 3's refusal, whose element route may have waited seconds re-reading the page; no other
/// app was known to be in front; the assist lock was not had in time): route 3's answer stands instead.
struct AutoForegroundDeclined: Error {}

/// #654: the automatic assist's check at the posting boundary, the app in front, found the click's target changed since
/// it was aimed (an app may swap a control as it comes forward): nothing is posted, and the person's app is restored.
func targetChangedInFront(_ app: String, element: Bool) -> EngineError {
  EngineError(name: "screenChangedSinceScreenshot",
    "The click was not sent: '\(app)' was brought to the front for it, but \(element ? "the element moved or changed" : "what was at the point changed") by then. Observe the app again before clicking.")
}

/// #654: what a request may have done before route 3's refusal and still fall back to route 4: a scroll into view, and an
/// activation's subtype 1 and its undoing (no click). An activation click, a focus step, a value or the action's own input
/// bars it: something of the request may have reached the app, and a click after it could be a second one.
let autoForegroundTolerates: Set<InputEffect> = [.scroll, .activation, .activationRelease]

/// Typed text keyed unit by unit (the spec's Design, "Text"): the input source checked before every event and after the
/// last, the intervention guard between units (never between a key down and its key up), `pause` after every event. A
/// unit of several presses (`TypedUnit.presses`, #420: a character posted one press per UTF-16 unit, a surrogate pair's
/// two halves among them) is one step: its source check runs before its first event only, so no stop falls between its
/// presses and `entered` never counts part of it. The meta's interval runs from the first event to the last one posted,
/// and `entered` counts the UTF-16 units entered, stopped or not, unless the request is concealed. `beforeUnit` runs
/// before each unit's guard (#354's checkpoint before a key, TypeReadback.swift), so a stop there leaves the unit unsent
/// and the guard runs after its wait. Anything it throws before its first key event is posted (a checkpoint, the guard,
/// the source check, a first event that could not be created) marks the meta `beforeInput` (#602): an intervention then
/// is `userIntervened` as one between keys is, and only the mark tells the two apart.
///
/// #616 (rulings 1291, 1299): the source check stops the keys by throwing `InputSourceChange`, which this answers as
/// `inputSourceChanged` (`inputSourceChanged(_:total:concealed:)`), reading nothing. Keys posted before the check that
/// saw the switch can land after it, a unit whose key down went out (its text rides on it) may be in the field while
/// its key up was never sent, and no read-back of the field can be relied on to tell how far it got, so once any key
/// down has gone out the stop states no number: meta `enteredRange` {0, the whole text}, no `entered`. Only a stop
/// before any key down went out says 0. A concealed request carries neither.
func keyText(_ units: [TypedUnit], concealed: Bool, checkSource: (_ entered: Int, _ total: Int) throws -> Void,
             beforeUnit: (_ index: Int) throws -> Void = { _ in },
             checkIntervention: () throws -> Void, post: (KeyEvent) -> Bool, pause: () -> Void, meta: inout InputMeta) throws {
  let total = units.reduce(0) { $0 + $1.consumed }
  var entered = 0
  var downPosted = false  // the current unit's key down went out
  var keyed = false
  var stop: EnteredCount?
  defer {
    if !concealed {
      switch stop {
      case .unconfirmed?: meta.entered = nil; meta.enteredRange = (0, total)
      case .nothing?: meta.entered = 0
      case nil: meta.entered = entered
      }
    }
  }
  do {
    for (index, unit) in units.enumerated() {
      try beforeUnit(index)
      try checkIntervention()
      let single = unit.presses == 1
      try postKeyUnit(unit.events, before: { position in
        if single || position == 0 { try checkSource(entered, total) }
        // The source lookup can wait for the main queue, even between flags
        // and down. Once down commits, never block the rest of this unit.
        if index == 0, !downPosted, let check = AppRequest.current?.checkWebFocusBeforeFirstKey {
          try check()
          try checkIntervention()
        }
      }, post: { spec in
        guard meta.posting({ post(spec) }) else { return false }
        keyed = true
        if spec.kind == .down { downPosted = true }
        return true
      }, pause: pause)
      entered += unit.consumed
      downPosted = false
    }
    try checkSource(entered, total)
  } catch is InputSourceChange {
    if !keyed { meta.beforeInput = true }
    stop = entered == 0 && !downPosted ? .nothing : .unconfirmed
    throw inputSourceChanged(stop!, total: total, concealed: concealed)
  } catch {
    if !keyed { meta.beforeInput = true }
    throw error
  }
}

/// #616: the source check's stop (`Engine.checkInputSource`), answered by keyText as `inputSourceChanged`.
struct InputSourceChange: Error {}

/// #616 (rulings 1291, 1299): what an `inputSourceChanged` stop can say was entered: nothing (no key down went out), or
/// no number at all.
enum EnteredCount: Equatable {
  case nothing
  case unconfirmed
}

/// #616 (rulings 1291, 1299): the `inputSourceChanged` sentence: 0 before any key down went out, otherwise no number,
/// and the field to be read before going on. A concealed request's tells no count (it would tell the secret's
/// length), and once anything may have gone in it advises no observation (ruling 1247, d).
func inputSourceChanged(_ count: EnteredCount, total: Int, concealed: Bool) -> EngineError {
  let message: String
  switch (count, concealed) {
  case (.nothing, true): message = "The input source changed before the text was typed; nothing was entered."
  case (.unconfirmed, true): message = "The input source changed while the text was typed, so some or all of it may have been entered. " + readbackConcealedRemedy
  case (.nothing, false): message = "The input source changed after 0 of \(total) characters were entered."
  case (.unconfirmed, false):
    message = "The input source changed part-way, so cua could not confirm how much was entered; read the field before continuing."
  }
  return EngineError(name: "inputSourceChanged", message)
}

/// A key sequence's presses, each its four events with no gap (F §6.4), the intervention guard between presses. Answered
/// once posted, as the vendor's (#354: no tested signal fences a key's effect), so once anything is posted the meta says
/// the keys' effect is unconfirmed.
func keyPresses(_ presses: [KeyPress], checkIntervention: () throws -> Void, post: (KeyEvent) -> Bool, meta: inout InputMeta) throws {
  defer { if meta.startedAt != nil { meta.keyEffectUnconfirmed = true } }
  if !presses.isEmpty { try AppRequest.current?.checkWebFocusBeforeFirstKey?() }
  for press in presses {
    try checkIntervention()
    try postKeyUnit(keyPressEvents(press), post: { spec in meta.posting { post(spec) } })
  }
}

/// An element's own action, route 1, or route 3 when the held activation came first: performed, and refused as
/// actionFailed when the element does not accept it (no fall-through to a synthesized click, which could click twice
/// after an action that took effect and still erred). `tolerates` (#458's `<select>` press on #282's route) is handed a
/// non-success error and answers whether the caller judges it by the action's effect instead.
func deliverAction(_ action: String, route: InputRoute = .action, tolerates: ((AXError) -> Bool)? = nil, perform: (String) -> AXError,
                   meta: inout InputMeta) throws {
  meta.inputRoute = route
  var error = AXError.failure
  try NativeStop.check()
  meta.posting { error = perform(action); return true }
  if let veto = AppRequest.current?.veto { throw veto }
  guard error == .success || tolerates?(error) == true else {
    throw EngineError(name: "actionFailed", "The element did not accept the \(action) action.")
  }
}

/// An action's delivery with the deferred settle armed (`acted`, markActed) whenever `meta` says something was posted,
/// a failure after the posting included (route 4's foregroundRestoreFailed, after every event; a route-1 action the
/// element performed and erred on), and never when nothing was (a refusal before the first event).
func armingSettle<T>(_ meta: inout InputMeta, acted: () -> Void, _ deliver: (inout InputMeta) throws -> T) throws -> T {
  defer { if meta.startedAt != nil { acted() } }
  return try deliver(&meta)
}

extension Engine {
  // MARK: click

  /// `click {app, element | x, y, mouse_button?, click_count?}`, `element` a token of the request's `lineage` (the
  /// service's translation of the facade's element_index). An element is first scrolled into view (positionElement,
  /// Positioning.swift). An element click takes route 1 (AXPick, else AXPress) for a plain left click on an element
  /// that advertises the action and whose clickable point does not land on a strict descendant of it (the vendor's
  /// nested-content gate, applied to every element by cua), nor, for a text-entry role in a web page of the frontmost
  /// app, on the element itself (#258, `elementClickGate`), which is carried by a plain click, the front read again just
  /// before its events, main's action where it was lost (ruling 1171); every other element click is synthesized by route 3 at the
  /// midpoint of the element's visible frame (`synthesizedClick`), its activation click sparing the element for any
  /// button but the left; its meta records the plan, the ladder's reason and the hit-test's answer (`elementClick`,
  /// ElementClickRecord). Where the ladder chose the action for a text-entry element (#313, `textEntryClickRoute`), the action
  /// answers clickUnconfirmed unless the field then reads focused; a WebKit page's field still unfocused gets its caret
  /// written first and is read again. AXFocused is never written there. A plain left click on a menu-bar item with a menu records the item (MenuRecord.swift) and
  /// posts nothing; any other click on a menu-bar item or the menu bar is refused before anything is posted. A
  /// successful element click clears the app's menu record. A coordinate click is in the pixels of the last screenshot
  /// of the app's primary window on this connection, refused (`noScreenshotForCoordinates`, nothing posted) when there
  /// is none, and goes by route 3; it is refused, nothing posted, when what that screenshot showed at the point has gone,
  /// moved off it, or given way to another interactive element (`screenChangedSinceScreenshot`, #296, StalePoint.swift);
  /// where #282 element-routes it, the element pressed must be that node or its control, checked again after any wait. A
  /// plain left click refused there on a row of one of the app's own overlays (its omnibox popup, `<datalist>` list,
  /// permission bubble, or an AppKit popover) goes as the AXPress of the row the screenshot's record holds at the point,
  /// by its recorded handle, confirmed by the overlay closing, or the refusal stands (#453, OverlayClick.swift). A
  /// kept plain left click on an item of a menu open in a window of the app's own goes as the item's AXPick or AXPress,
  /// confirmed by its effect, or is refused, never posted (#454, MenuItemPoint.swift); one on a closed pop-up button goes
  /// as the button's AXPress, one on a native combo box's arrow as the arrow's, each confirmed by what it opens and the
  /// person's window order put back; a combo box whose arrow has no action, the app not frontmost, is refused; none is
  /// posted (#458, PopUpPoint.swift). With the app not frontmost (#463), a kept left click on an AppKit menu button or
  /// colour well goes as its AXPress and one on a page's `<input list>` by the element click's route, each confirmed by
  /// what it opens; in shared mode a click on a Chromium view's own popup button and every kept right click are refused,
  /// nothing posted.
  /// Route 4 takes route 3's place for an app the owner's override names, and in shared mode for a plain left click route
  /// 3 refuses before anything of it reached the app (#654), unless the owner opted the app out. The process serving the
  /// target receives the input, after the forbidden list has been checked against it.
  func click(_ args: [String: Any], _ context: ExecutionContext) throws -> Any {
    let token = try elementTokenArg(args, lineage: context.lineage)
    let hasElement = token != nil
    let hasPoint = numberArg(args["x"]) != nil && numberArg(args["y"]) != nil
    guard hasElement != hasPoint else {
      throw EngineError.invalidArguments(hasElement ? "click takes either element or coordinates, not both"
                                                  : "click needs element or x and y coordinates")
    }
    guard let button = MouseButton(wire: args["mouse_button"]) else {
      throw EngineError.invalidArguments("mouseButton must be left, right, middle, l, r, m, 0, 1, or 2")
    }
    let count = (args["click_count"] as? NSNumber)?.intValue ?? 1
    guard count >= 1 else { throw EngineError.invalidArguments("click_count must be at least 1") }
    let forced = try spikeRouteArg(args, usable: hasElement ? InputRoute.elementClick : InputRoute.synthesized)

    var meta = InputMeta(context)
    do {
      let (app, appPid, guarding) = try signposted("click.inputPrologue") { try inputPrologue(args, context, meta: &meta) }
      let foreground = routeFourOverride(app.bundleIdentifier, routes: routes)

      if let token {
        let resolved = try targetElement(token, app: app, appPid: appPid, context: context)
        let ax = AXOps.live
        if forced == nil, button == .left, count == 1, resolved.entry.identity.role == kAXMenuBarItemRole,
           menuOfMenuBarItem(resolved.element, ax: ax) != nil {
          meta.inputRoute = .action  // nothing is pressed or posted to the item; the app's activation is held (MenuSpan.swift)
          try holdMenuRecord(resolved.element, storedFrame: resolved.entry.frame, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
          return ["meta": meta.wire]
        }
        // #664 (Minimized.swift): a Chromium-family page in a minimized window, refused before anything scrolls it.
        if let refusal = minimizedPageActionRefusal(chromium: webAccessibility.isChromiumFamily(app.appPath),
                                                    minimized: { elementWindowMinimized(resolved.element, ax: .live) },
                                                insideWebArea: { liveInsideWebArea(resolved.element) }, app: app.displayName) {
          throw refusal
        }
        let target = try positionedTarget(resolved, token: token, app: app, appPid: appPid, context: context, guarding: guarding, effects: meta.effects)
        let pointing = ElementPointing(target.element, owner: target.owner, ax: ax)
        let engine = webAccessibility.pageEngine(app.appPath)
        // #470: an element of one of the app's overlay windows (Chrome's omnibox popup, a permission prompt) is carried by
        // #453's overlay route, AXPress confirmed by the overlay closing, or refused; never route 3 or 4. Decided from what
        // the click already read and the lineage in memory (OverlayElement.swift).
        if forced == nil, button == .left, count == 1,
           try overlayElementClick(target, token: token, pointing: pointing, app: app, appPid: appPid, chromium: engine == .chromium,
                                   guarding: guarding, context: context, meta: &meta) {
          context.connection.clearMenuRecord(app: app.key)
          return ["meta": meta.wire]
        }
        // #470: a Chromium view's own button that opens a menu or a bubble (site information, tab search), which brings
        // the app to the front to show it: refused in shared mode with the app behind, as the coordinate click on it is
        // (#463); elsewhere main's route, whose answer says when the app came to the front (PopUpPoint.swift).
        var browserViewWatch: BrowserViewWatch?
        let role = target.entry.identity.role
        let shared = context.connection.desktop == .shared
        if forced == nil, button == .left, count == 1, role == kAXPopUpButtonRole || (role == kAXButtonRole && shared),
           webAccessibility.isChromiumFamily(app.appPath) {
          let inside = context.lineage.flatMap { context.connection.recordedPath(token, app: app, lineage: $0) }
            .map { path in path.contains { $0.identity.role == "AXWebArea" } }
          let pids: Set<pid_t> = [appPid, target.owner]
          let frontmost = { frontmostPid().map(pids.contains) == true }
          let decision = browserPopUpElement(target.element, role: role, insideRecordedWebArea: inside, shared: shared, reads: .live,
                                             frontmost: frontmost)
          if try applyBrowserPopUpElement(decision, role: role, app: app.displayName, meta: &meta) {
            browserViewWatch = armBrowserViewWatch(pids: pids, control: target.entry.frame ?? frame(of: target.element),
                                                   appWindow: pointing.windowID, windows: onScreenWindowListRead)
          }
        }
        // #258 (ruling 1170): in the frontmost app, a web page's text field whose point hits the field itself is synthesized
        // there, as the vendor's click is; behind another app it keeps main's route. The field's web-area ancestry is read
        // at most once for the gate and #313's route together.
        let routes = try elementClickRoutes(
          forced: forced, button: button, count: count, role: target.entry.identity.role, actions: target.entry.actions,
          synthesized: synthesizedClickRoute(forced: nil, foreground: foreground), engine: engine,
          frontmost: { frontmostIsTarget(frontmostPid(), pid: target.owner, appPid: appPid) },
          insideWebArea: {
            elementInsideWebArea(target.element, role: { attribute($0, kAXRoleAttribute) as? String }, parent: { elementAttribute($0, kAXParentAttribute) })
          }) {
          pointing.relation  // no point, or no answer: the action needs no point
        }
        let entry = routes.textEntry
        meta.elementClick = elementClickRecord(routes.plan, forced: forced, button: button, count: count, actions: target.entry.actions,
                                               hit: pointing.taken)
        var focusArm: FocusState<AXUIElement>?
        try armingSettle(&meta, acted: { context.connection.markActed(app) }) { meta in
          // A synthesized click takes its reach check's hit-test itself: recorded on a refusal too.
          defer { meta.elementClick?.hit = pointing.taken }
          func carryAction(_ action: String, _ meta: inout InputMeta) throws {
            // Route 3's held activation first when the app does not believe it has focus (FocusHold.swift); the cursor at
            // the element's clickable point, as the action goes out.
            // #313: a text-entry element's action answers success only once its focus reads back, and on a WebKit page a
            // field still unfocused gets its caret written and is read again. Nothing writes AXFocused.
            let element = target.element
            // #359: a text field's action, within the window of a pointer press posted to the app, after its range settles.
            if entry != .press { awaitPendingClick(on: element, pids: [appPid, target.owner], meta: &meta) }
            // #664: a checkbox's or radio button's (a tab's) press is confirmed by its value, so a press with no effect
            // answers clickUnconfirmed whatever the cause; a radio button already selected is success.
            let role = target.entry.identity.role
            try carryActionClick(entry, app: app.displayName, press: {
              let route = forced == nil ? actionRoute(for: target, app: app, connection: context.connection) : .action
              try pressConfirmingValue(app: app.displayName, checksValue: entry == .press && webAreaValueCheckedRoles.contains(role), role: role,
                                       unconfirmed: actionValueUnconfirmed(app.displayName), goneIsSuccess: true,
                                       readValue: { attribute(element, kAXValueAttribute).map { "\($0)" } }, now: monotonicMilliseconds,
                                       sleep: { usleep(UInt32($0 * 1000)) }) {
                try elementActionClick(element, owner: target.owner, action: action, route: route, point: pointing.point,
                                       windowID: pointing.windowID, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
              }
            }, focused: { bool(attribute(element, kAXFocusedAttribute)) }, caretOffset: {
              // #283's caret from the field's own boxes; a password field's value and range are never read.
              textEntryCaretOffset(point: pointing.point, secure: {
                secureTextField(role: attribute(element, kAXRoleAttribute) as? String, subrole: subroleRead(element))
              }, offset: { fieldCaretOffset(element, at: $0) })
            }, writeSelection: { offset in
              try guarding.checkInFlight()
              var written = AXError.success
              _ = meta.posting { written = gatedWrite(element, kAXSelectedTextRangeAttribute, axRangeValue(CFRange(location: offset, length: 0))); return true }
              return written
            }, selection: {
              guard let range = rangeWire(attribute(element, kAXSelectedTextRangeAttribute)), let location = range["location"],
                    let length = range["length"] else { return nil }
              return (location, length)
            }, noted: { record in
              meta.elementClick?.focus = record.focus.rawValue
              meta.elementClick?.focusStep = record.step.rawValue
              meta.elementClick?.caretWriteError = record.caretWriteError
              guard let caret = record.caret else { return }
              switch caret {
              case .atPoint: meta.elementClick?.caret = "placed"
              case .atStart(let why), .unconfirmed(let why): meta.elementClick?.caret = why.rawValue
              }
              meta.note = caretFocusNote(app.displayName, caret)
            }, now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) })
          }
          // #663 D1 (FocusSettle.swift): a control's click reads the app's focus before its events, to arm the settle.
          focusArm = clickFocusArm(hit: target.element, role: target.entry.identity.role, button: button, count: count, pid: appPid)
          switch routes.carrier {
          case .action(let action):
            try carryAction(action, &meta)
          case .synthesized(let route):
            try synthesizedClick(pointing, route: route, button: button, count: count, app: app, appPid: appPid, guarding: guarding,
                                 context: context, autoForeground: true, forced: forced, identity: target.entry.identity, meta: &meta)
          case .frontmostField(let fallback):
            // #258 (ruling 1171): the plain click while the app is in front, read again just before the events; an app
            // that lost the front by then gets main's action, nothing posted, and the record says so.
            if try frontmostFieldClick(pointing, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta) == .frontmostLost {
              meta.elementClick = ElementClickRecord(plan: .action(fallback), reason: .webTextEntryFrontmostLost, hit: pointing.taken)
              try carryAction(fallback, &meta)
            }
          }
        }
        let unconfirmed = browserViewWatch.flatMap {
          browserViewOutcome($0, app: app.displayName, windows: onScreenWindowListRead, now: monotonicMilliseconds,
                             sleep: { usleep(UInt32(max(0, $0) * 1000)) }, meta: &meta)
        }
        recordClickFocusArm(focusArm, pid: appPid, meta: meta)
        context.connection.clearMenuRecord(app: app.key)
        if let unconfirmed { throw unconfirmed }
      } else {
        // Each step a timing interval of its own (Signposts.swift), so a sitting can place what moves in a click.
        let given = CGPoint(x: numberArg(args["x"])!, y: numberArg(args["y"])!)
        let placed = try signposted("click.coordinatePoint") {
          try coordinatePlacement(given.x, given.y, app: app, appPid: appPid, context: context, what: "a click at a point")
        }
        let (hitOutcome, owner) = signposted("click.hitTest") { () -> (WindowHit<AXUIElement>, pid_t) in
          let outcome = hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds)
          return (outcome, outcome.element.map { ownerPid(of: $0, fallback: appPid) } ?? appPid)
        }
        let hit = hitOutcome.element
        try signposted("click.owner") {
          try refuseForbiddenOwner(owner)
          try actionTargets(owner, element: hit, app: app, connection: context.connection)
        }
        let windowID = signposted("click.windowNumber") { windowNumber(of: placed.window, pid: appPid, frame: placed.windowFrame) }
        let target = ClickTarget(point: placed.point, windowFrame: placed.windowFrame, windowID: windowID, pid: owner)
        // #259's record; the window's frame is read again just before the events, on every path that reaches them.
        meta.coordinateClick = CoordinateClickRecord(screenshotPoint: given, windowPoint: placed.local, target: target)
        var frameBeforePost: CGRect?
        defer { meta.coordinateClick?.frameBeforePost = frameBeforePost }
        let (route, activation) = signposted("click.route") { () -> (InputRoute, FakeActivation?) in
          let route = coordinateClickRoute(forced: forced, foreground: foreground)
          let sparing = button == .left ? nil : activationSparing(button: button, target: pointArea(placed.point, hitFrame: hit.flatMap { frame(of: $0) }))
          return (route, route == .activation
            ? FakeActivation(pid: owner, appPid: appPid, window: placed.window, windowFrame: placed.windowFrame, windowID: windowID, sparing: sparing) : nil)
        }
        // What a left click by route 3 points into (#282, #315): in shared mode a Chromium or Gecko web area's plain click
        // takes the hit's own action when it has one, any other is refused, before anything is posted.
        var pointer = PointerTarget.acceptingFirstMouse(in: app)
        var pointerHit = hit
        // #452: the hit-test whose hit the guard judges, #288's last re-hit when it ran (the review of 023a3bee, P1).
        let latest = LatestHit(hitOutcome) { hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds) }
        if route == .activation, button == .left {
          let established: PointerTarget
          (established, pointerHit) = signposted("click.pointerView") {
            clickPointerTarget(hit: hit, window: placed.window, rehit: latest.rehit, app: app, appPid: appPid, meta: &meta)
          }
          pointer = established
        }
        // #296: what the screenshot showed at the point is checked against what is there now (#316: and the app's windows
        // above the screenshot's against the screenshot's window list; #452: where that hit-test answered), every button
        // and route; a refusal is thrown before anything is posted or pressed (deliverPointer), #282's element route included.
        // Its re-hits go through `latest`, so #454 reads the timed outcome of the hit the guard judged.
        let stale = signposted("click.stalePoint") {
          stalePointGuard(at: placed.point, windowOrigin: placed.windowFrame.origin, windowID: windowID, hit: pointerHit,
                          place: latest.outcome.place, hitMs: latest.outcome.ms,
                          rehit: latest.rehit, hitTest: { hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds) },
                          app: app,
                          appPid: appPid, context: context)
        }
        meta.stalePoint = stale.record
        pointer.staleRefusal = stale.refusal
        // The guard may have recovered a hit the first hit-test missed (a node mid-replacement, `stalePointRehits`): the
        // route and the view it is classified by are read from that one.
        if case .recovered(let recovered) = stalePointRouteHit(pointerHit, stale.verdict, same: { CFEqual($0, $1) }) {
          pointerHit = recovered
          if route == .activation, button == .left { pointer = pointerTarget(hit: recovered, app: app, appPid: appPid) }
          pointer.staleRefusal = stale.refusal
        }
        // #453 (ruling 1071): where #452 refused a plain left click on a window of the app's own over the observed one, a
        // row of one of the overlays it lists that the screenshot showed at the point is carried by AXPress on its recorded
        // handle; anything else keeps the refusal, which main's path throws below. Never posted, never activated.
        if overlayPressApplies(stale.verdict, button: button, count: count, forced: forced != nil),
           try overlayPointClick(stale.verdict, answered: latest.outcome.answered, shift: stale.shift, point: placed.point,
                                 observedWindow: windowID, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta) {
          return ["meta": meta.wire]
        }
        // #454: a kept point on an open menu's item is carried by the item's own action, or refused; never posted.
        if stale.refusal == nil, forced == nil, button == .left, count == 1 {
          let reads = MenuItemReads<AXUIElement>.live(appPid: appPid)
          let answered = latest.outcome.answered
          let decision = signposted("click.menuItem") {
            menuItemPoint(hit: answered, recorded: recordedMenuItems(stale.verdict), reads: reads) {
              let pids: Set<pid_t> = [appPid, answered.map { ownerPid(of: $0, fallback: appPid) } ?? appPid]
              return menuWindowOverPoint(placed.point, target: windowID, pids: pids, list: onScreenWindowList())?.number
            }
          }
          let carried = try armingSettle(&meta, acted: { context.connection.markActed(app) }) { meta in
            try menuItemClick(decision, app: app.displayName, reads: reads, menuWindowShown: { number in
              onScreenWindowIDs().map { $0.contains(number) }  // nil when the list does not read: unknown, never closed
            }, now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) },
              // A parentless menu's control is looked for among the recorded pop-ups and combo boxes (Chrome's `<select>`).
              // All of them: past `menuOpenerCandidateLimit` the search answers unknown, never a partial match.
              openers: stale.verdict.nodes.filter { menuOpenerRoles.contains($0.role) }.map(\.element),
              deadlinePassed: { unixMilliseconds() >= context.deadline },
              prepareOwner: { item in
              // The item's own process (a helper's menu can be served by another than main's bounded hit).
              let owner = ownerPid(of: item, fallback: appPid)
              try refuseForbiddenOwner(owner)
              try actionTargets(owner, element: item, app: app, connection: context.connection)
            }, checkInFlight: guarding.checkInFlight,
              announce: { cursor.act(connection: context.connection.id, app: app.key, window: windowID, .click(placed.point)) },
              perform: { gatedPerform($0, $1) }, meta: &meta)
          }
          if carried { return ["meta": meta.wire] }
        }
        // #458: a kept point on a closed pop-up button or a combo box's arrow is carried by its AXPress, confirmed by what
        // it opens, the person's window order put back; never posted. A web page behind in shared mode keeps #282's
        // route, which presses a `<select>` itself; there its press gets the same check before it, effect and restore.
        // #463: with the app behind, an AppKit menu button or colour well (AXPress) and a page's `<input list>` (the element
        // click's route) are carried the same way; a Chromium view's popup button and any right click are refused in shared
        // mode, nothing sent.
        var webAreaPopUp: PopUpTarget<AXUIElement>?
        if stale.refusal == nil, forced == nil, button == .left || button == .right, count == 1, route == .activation {
          let shared = context.connection.desktop == .shared
          let leftToWebAreaRoute = button == .left && shared && pointer.view.mayBeWebArea
            && !ActivationSystem().believesItHasFocus(owner)
          let answered = latest.outcome.answered
          let pressOwner = answered.map { ownerPid(of: $0, fallback: appPid) } ?? appPid
          let pids: Set<pid_t> = [appPid, pressOwner]
          let frontmost = { frontmostPid().map(pids.contains) == true }
          let recordedAt = recordedHolds(stale.verdict, same: { CFEqual($0, $1) })
          let decision = signposted("click.popUp") {
            button == .left
              ? popUpPoint(hit: answered, recorded: recordedPopUp(stale.verdict, same: { CFEqual($0, $1) }), point: placed.point, pids: pids,
                           reads: .live, shared: shared, recordedAt: recordedAt, frontmost: frontmost, windows: onScreenWindowListRead)
              : contextMenuPoint(hit: answered, reads: .live, shared: shared, frontmost: frontmost)
          }
          if leftToWebAreaRoute, popUpLeftToWebAreaRoute(decision) {
            if case .press(let target) = decision { webAreaPopUp = target }
          } else {
            var pressRoute = InputRoute.action
            if case .press = decision { pressRoute = actionRoute(owner: pressOwner, app: app, connection: context.connection) }
            func carry(_ meta: inout InputMeta) throws -> Bool {
              try popUpClick(decision, app: app.displayName, route: pressRoute, appWindow: windowID, pids: pids, reads: .live,
                             windows: onScreenWindowListRead, now: monotonicMilliseconds, sleep: { usleep(UInt32(max(0, $0) * 1000)) },
                             deadlinePassed: { unixMilliseconds() >= context.deadline }, person: .live, hold: { element, meta in
                try refuseForbiddenOwner(pressOwner)
                try actionTargets(pressOwner, element: element, app: app, connection: context.connection)
                // The element click's route: its focus hold when the app does not believe it has focus, then the guard's
                // last check on the button, as #282's element route makes it.
                if pressRoute == .activation {
                  try holdElementFocus(element: element, owner: pressOwner, app: app, appPid: appPid, guarding: guarding, context: context, meta: &meta)
                }
                // #456's recheck: the same window rules as the click's own guard, as #282's route's gate.
                let gate = StalePointGate(first: stale.verdict, record: stale.record, app: app.displayName) { [self] in
                  stalePointRecheck(at: placed.point, shift: stale.shift, window: placed.window, windowID: windowID, appPid: appPid, app: app,
                                    context: context)
                }
                try finalStalePointCheck(gate, pressing: element)?(pressRoute == .activation, &meta)
              }, checkInFlight: guarding.checkInFlight,
                announce: { cursor.act(connection: context.connection.id, app: app.key, window: windowID, .click(placed.point)) },
                perform: { gatedPerform($0, $1) }, restore: livePopUpRestore, meta: &meta)
            }
            let carried = try armingSettle(&meta, acted: { context.connection.markActed(app) }) { meta -> Bool in
              guard case .press = decision else { return try carry(&meta) }
              // The press's route-3 activation is counted as the posted click's is (routeAdvice); a kept decision is not.
              var carried = false
              try recordingRouteAdvice(pressRoute, app: app, meta: &meta) { meta in carried = try carry(&meta) }
              return carried
            }
            if carried { return popUpResult(meta) }
          }
        }
        if pointer.view.mayBeWebArea, let hit = pointerHit {
          // A kept point's element route presses only the node or its control, the guard run again after any wait.
          let gate = StalePointGate(first: stale.verdict, record: stale.record, app: app.displayName) { [self] in
            stalePointRecheck(at: placed.point, shift: stale.shift, window: placed.window, windowID: windowID, appPid: appPid, app: app,
                              context: context)
          }
          let checks = webAreaPopUp == nil ? nil : PopUpPressChecks()
          // #654 phase 2(b): a click no allowlisted control carries is pressed on the hit's handler (PagePress.swift).
          let pressable = webAreaPopUp == nil
            && pagePressApplies(automatic: true, route: route, forced: forced, button: button, count: count, desktop: context.connection.desktop,
                                optedOut: routeThreeOverride(app.bundleIdentifier, routes: routes), engine: pointer.engine)
          let elementRoute = webAreaPress(hit, button: button, count: count, point: placed.point, windowID: windowID, app: app,
                                          appPid: appPid, guarding: guarding, context: context, stalePoint: gate, popUpPress: checks,
                                          pagePress: pressable ? .coordinate(hit: hit, rehit: { hitTest(window: placed.window, pid: appPid, at: placed.point) }) : nil)
          if let target = webAreaPopUp, let checks, let elementRoute {
            // Decided: the press takes the pointer's place outright, whatever the activation would click (an Electron
            // page's in-window activation point included), never a posted click behind it.
            let pids: Set<pid_t> = [appPid, ownerPid(of: target.element, fallback: appPid)]
            pointer.pressRoute = { meta in
              try popUpConfirmingRoute(target, app: app.displayName, appWindow: windowID, pids: pids, reads: .live,
                                       windows: onScreenWindowListRead, now: monotonicMilliseconds,
                                       sleep: { usleep(UInt32(max(0, $0) * 1000)) },
                                       deadlinePassed: { unixMilliseconds() >= context.deadline }, person: .live,
                                       restore: livePopUpRestore, route: { beforePress, tolerates, meta in
                try withoutActuallyEscaping(beforePress) { check in
                  try withoutActuallyEscaping(tolerates) { judge in
                    (checks.check, checks.actionError) = (check, judge)
                    defer { (checks.check, checks.actionError) = (nil, nil) }
                    try elementRoute(&meta)
                  }
                }
              }, meta: &meta)
            }
          } else {
            pointer.elementRoute = elementRoute
          }
        }
        let assist = foregroundAssist(route: route, forced: forced, button: button, count: count, automatic: true, app: app, appPid: appPid,
                                      guarding: guarding, context: context)
        // #654: the automatic assist's target check, behind the app before its activation and in front at the posting
        // boundary: the window's frame unchanged (the events carry its first frame's window-local point), the point's
        // hit the one route 3 refused (or none as before) and served by the same process, and the screenshot's guard
        // passing at the point again.
        if stale.refusal == nil, let pointerHit { try actionTargets(owner, element: pointerHit, app: app, connection: context.connection) }
        let refusedHit = pointerHit
        func fallbackTargetHolds() -> Bool {
          guard frame(of: placed.window) == placed.windowFrame else { return false }
          // Any first answer other than the refused hit or its owner declines (a Chromium page's answer by bounds
          // included, which #442 saw settle 25-61 ms later: tech-debt-tracker), reported, never posted.
          let fresh = hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds)
          switch (fresh.element, refusedHit) {
          case (nil, nil): break
          case let (now?, then?): guard CFEqual(now, then), ownerPid(of: now, fallback: appPid) == owner else { return false }
          default: return false
          }
          return stalePointGuard(at: placed.point, windowOrigin: placed.windowFrame.origin, windowID: windowID,
                                 hit: fresh.element, place: fresh.place, hitMs: fresh.ms,
                                 rehit: { hitTest(window: placed.window, pid: appPid, at: placed.point) },
                                 hitTest: { hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds) },
                                 app: app, appPid: appPid, context: context).refusal == nil
        }
        let automatic = assist?.reason == .autoForeground
        // #663 D1 (FocusSettle.swift): on the hit the click finally resolved, a control's click reads the app's focus
        // before its events, to arm the settle.
        let focusArm = clickFocusArm(hit: pointerHit, button: button, count: count, pid: appPid)
        var postedPointer = false
        // #470: main's posted click on a Chromium view's own pop-up button with the app not frontmost (`popUpClick.kept:
        // browserView`, dedicated mode): the answer says when the app brought itself to the front, as the element click's.
        let activationPids: Set<pid_t> = [appPid, owner]
        let browserViewWatch = browserViewWatchApplies(meta.popUpClick, frontmost: { frontmostPid().map(activationPids.contains) == true })
          ? armBrowserViewWatch(pids: activationPids, control: pointerHit.flatMap { frame(of: $0) } ?? CGRect(origin: placed.point, size: .zero),
                                appWindow: windowID, windows: onScreenWindowListRead) : nil
        try armingSettle(&meta, acted: { context.connection.markActed(app) }) { meta in
          try recordingRouteAdvice(route, app: app, meta: &meta) { meta in
            try signposted("click.deliver") { try deliverClick(target, route: route, button: button, count: count, activation: activation, activations: heldActivations,
                             foreground: assist, pointer: pointer,
                             targetActive: { NSRunningApplication(processIdentifier: owner)?.isActive == true },
                             // Route 4 reads the frame before its activation (after the stale point's refusal), so the
                             // app is in front for the posting alone (#655); #654's fallback engages the assist first.
                             beforeActivating: {
                               try guarding.checkInFlight()
                               guard assist?.engaged == true else { return }
                               frameBeforePost = frame(of: placed.window)
                               // #654: behind the app, a changed target declines the fallback (route 3's refusal stands).
                               if automatic, !fallbackTargetHolds() { throw AutoForegroundDeclined() }
                             },
                             beforePosting: {
                               try guarding.checkInFlight()
                               guard assist?.engaged == true else { frameBeforePost = frame(of: placed.window); return }
                               // #654: in front, before the last idle reading: a changed target posts nothing; the
                               // intervention guard is asked again after these reads, which can block.
                               if automatic {
                                 guard fallbackTargetHolds() else { throw targetChangedInFront(app.displayName, element: false) }
                                 try guarding.checkInFlight()
                               }
                             },
                             announce: { cursor.act(connection: context.connection.id, app: app.key, window: windowID, .click(placed.point)) },
                             pointerPosted: {
                               postedPointer = true
                               clickOrdering.pointerPosted(pids: [owner, appPid])
                             },
                             post: gatedPost, meta: &meta) }
          }
        }
        let unconfirmed = browserViewWatch.flatMap {
          browserViewOutcome($0, app: app.displayName, windows: onScreenWindowListRead, now: monotonicMilliseconds,
                             sleep: { usleep(UInt32(max(0, $0) * 1000)) }, meta: &meta)
        }
        recordClickFocusArm(focusArm, pid: appPid, meta: meta)
        if let unconfirmed { throw unconfirmed }
        if postedPointer, button == .left, count == 1, app.bundleIdentifier == "com.apple.Safari",
           let pointerHit, frontmostPid() == appPid {
          settleSafariEditorClick(hit: pointerHit, pid: appPid, deadline: context.deadline)
        }
      }
      var result: [String: Any] = ["meta": meta.wire]
      if let note = meta.note { result["note"] = note }
      return result
    } catch let error as EngineError {
      throw withMeta(error, meta)
    }
  }

  // MARK: press_key

  /// `press_key {app, key}`: the vendor's grammar (Keyboard.swift), four events per press with no gap, posted to the
  /// process that owns the app's focused element: plain keys by route 2′, with no fake activation (the second sitting:
  /// keys by 2′ delivered on every scene without firing the app's activation hooks); a sequence holding a ⌘ chord, a
  /// menu key equivalent, by route 3 when the app does not believe it has focus, its activation held (FocusHold.swift)
  /// and taken before the first press. A sequence stops between presses at a user event attributed to the app. A spike
  /// cell may force route 3's per-action activation first, or label the post route 2. It answers once its keys are
  /// posted, not once the app has acted on them (#354): the meta says `keyEffect: "unconfirmed"`, since an editing key's
  /// effect (⌘A, ⌘Z, ⌘V) can land after text typed right after it.
  func pressKey(_ args: [String: Any], _ context: ExecutionContext) throws -> Any {
    guard let key = args["key"] as? String else { throw EngineError.invalidArguments("key is required") }
    let presses = try parseKeySequence(key)  // validated before anything is resolved, so an unknown name never posts
    let forced = try spikeRouteArg(args, usable: InputRoute.synthesized)

    var meta = InputMeta(context)
    var named: (pid: pid_t, name: String)?
    do {
      let app = try resolveApp(args)
      guard let pid = app.pid else { throw EngineError(.runningApplicationNotFound, "Running application not found: \(app.displayName)") }
      named = (pid, app.displayName)  // an error after the keys were posted names where they went
      try requireAccessibility()
      let guarding = interventionGuard(app: app, pid: pid, requestApp: args["app"] as? String, connection: context.connection)
      meta.apply(guarding)
      try guarding.checkBeforePosting()
      let application = prepare(AXUIElementCreateApplication(pid))
      // The forbidden list on the keys' process before anything is touched; read again after any activation (below).
      try signposted("pressKey.keyboardTarget") { try earlyKeyTarget(application, pid: pid, app: app, context: context) }
      // Keys land nowhere in a minimized window (Minimized.swift) or one on another Space (#664, Placement.swift), and
      // reach whatever holds the focus of an app with no window (#659, Windowless.swift).
      try signposted("pressKey.minimizedCheck") {
        try refuseKeyboardInput(application: application, pid: pid, app: app.displayName, what: "keys")
      }
      meta.inputRoute = pressKeyRoute(forced: forced, presses: presses, believesFocus: ActivationSystem().believesItHasFocus(pid),
                                      engine: webAccessibility.pageEngine(app.appPath))
      if forced == nil, meta.inputRoute == .activation {
        try holdKeyFocus(app, pid: pid, application: application, guarding: guarding, context: context, meta: &meta)
      }
      let release = try forcedActivation(forced, pid: pid, application: application, guarding: guarding, meta: &meta)
      defer { _ = release?() }  // every path out of the posting, error or success, ends a forced activation's lease
      // #663 (FocusSettle.swift): the focus settled after a focus-moving key on the app; and, when this sequence holds
      // one, the focus read before its keys, so the next sequence's settle can tell when it moved. An editing chord first
      // drops a control click's arm (D1): it works on the focus the agent chose.
      let focusReads = FocusReads.live(pid: pid)
      let editingFirst = presses.first.map(isEditingChord) ?? false
      signposted("pressKey.focusSettle") {
        settleFocusBeforeKeys(pid: pid, reads: focusReads, opensWithEditingChord: editingFirst, meta: &meta)
      }
      try keyGuardsAfterSettle(meta.focusSettle) {  // the wait can end with the window minimized, moved (a ⌘M) or closed
        try refuseKeyboardInput(application: application, pid: pid, app: app.displayName, what: "keys")
      }
      let focusBefore = presses.contains(where: movesFocusByItself) ? focusReads.state(focusReadTimeoutMs) : nil
      defer { if let focusBefore, meta.startedAt != nil { recentFocusMoves.record(pid: pid, before: focusBefore) } }
      // #582 (ruling 1206): the keys go to the process serving the focused element once the activation has run.
      let keys = try signposted("pressKey.finalKeyTarget") { try finalKeyTarget(application, pid: pid, app: app, context: context) }
      meta.keyTargetCutOff = keys.walkCutOff ? keys.pid : nil
      let poster = EventPoster.toProcess(keys.pid, sourceState: privateSourceArg(args) ? .privateState : .hidSystemState)
      defer { context.connection.markActed(app) }  // a sequence stopped midway changed the app too
      defer { if meta.startedAt != nil { recentKeys.record(pid: pid) } }  // its effect may land after a type_text's snapshot
      try refuseLateKeys(deadline: context.deadline)  // past the deadline nothing is posted late
      try signposted("pressKey.post") { try keyPresses(presses, checkIntervention: guarding.checkInFlight, post: { poster.post($0) }, meta: &meta) }
      return keyInputResult(meta, note: nil, appPid: pid, appName: app.displayName)
    } catch let error as EngineError {
      throw named.map { keyInputError(error, meta, appPid: $0.pid, appName: $0.name) } ?? withMeta(error, meta)
    }
  }

  // MARK: type_text

  /// `type_text {app, text, concealed?, spikeKeyed?}`: routed by the active input source (the spec's Design, "Text").
  /// Under a Latin layout whose reading is reliable the text is keyed as the vendor keys it, by route 2′ with no fake
  /// activation, with the source checked before every event and after the last; anything else takes the paste route
  /// (Paste.swift), its newlines pressed as Return. A concealed request never takes the paste route and never keys
  /// under a reading it cannot trust: it fails closed as concealedInputUnavailable before anything is entered. A keyed
  /// request stops between characters at a user event attributed to the app, reporting what it entered. Either route
  /// answers success only once the focused field reads its text in place of the selection, else `typeUnconfirmed`
  /// (#354, TypeReadback.swift; the paste route's since #361, its snapshot after the paste's activation).
  func typeText(_ args: [String: Any], _ context: ExecutionContext) throws -> Any {
    guard let text = args["text"] as? String else { throw EngineError(name: "invalidArguments", "Missing text to type") }
    let concealed = (args["concealed"] as? NSNumber)?.boolValue ?? false
    let spikeKeyed = (args["spikeKeyed"] as? NSNumber)?.boolValue ?? false
    let forced = try spikeRouteArg(args, usable: InputRoute.synthesized)

    var meta = InputMeta(context)
    var named: (pid: pid_t, name: String)?
    // #602: until a route's text stretch begins (the paste route's operation, or the keys), nothing of the text has gone
    // out; from then on the stretch marks the meta `beforeInput` itself when it knows.
    var textBegun = false
    do {
      let app = try resolveApp(args)
      guard let pid = app.pid else { throw EngineError(.runningApplicationNotFound, "Running application not found: \(app.displayName)") }
      named = (pid, app.displayName)  // an error after the keys were posted names where they went
      try requireAccessibility()
      let guarding = interventionGuard(app: app, pid: pid, requestApp: args["app"] as? String, connection: context.connection)
      meta.apply(guarding)
      try guarding.checkBeforePosting()
      // The forbidden list on the process the keys would reach comes before anything else is decided.
      let application = prepare(AXUIElementCreateApplication(pid))
      let early = try earlyKeyTarget(application, pid: pid, app: app, context: context)
      // Neither route reaches a minimized window (Minimized.swift), one on another Space (#664) or an app with no window
      // (#659); a concealed request is refused the same way.
      try refuseKeyboardInput(application: application, pid: pid, app: app.displayName, what: "typed text")

      // #359: select_text's range, taken whichever route types, so a later type_text never expects it again.
      let selection = clickOrdering.takeSelection(pid: pid)
      // #663 (FocusSettle.swift): the focus settled after a focus-moving key on the app, before the input source that
      // chooses the route is read, so the keyed route checks the source that chose it.
      settleFocusBeforeKeys(pid: pid, reads: FocusReads.live(pid: pid), meta: &meta)
      try keyGuardsAfterSettle(meta.focusSettle) {  // the wait can end with the window minimized, moved (a ⌘M) or closed
        try refuseKeyboardInput(application: application, pid: pid, app: app.displayName, what: "typed text")
      }
      let source = currentInputSource()
      // macOS may hold a source per app; the session's reading then says nothing about a background app.
      let perContextUnknown = perContextInputEnabled() && frontmostPid() != pid
      // A concealed request is refused here, before any event and any pasteboard write.
      switch try typedTextRoute(text, concealed: concealed, source: source, perContextUnknown: perContextUnknown,
                                spikeKeyed: spikeKeyed, meta: &meta) {
      case .paste:
        // #361: read back as the keyed route is, over the same live reads, its snapshot taken after the paste's activation.
        // The paste reads the keys' process again once its activation has run (`PasteTarget.reread`).
        textBegun = true
        let note = try typeTextByPaste(text, PasteTarget(app: app, pid: pid, application: application, keyboard: early, guarding: guarding,
                                                         reread: { try self.finalKeyTarget(application, pid: pid, app: app, context: context) }),
                                       context, selection: selection, settle: { self.recentKeys.settles(pid: pid) },
                                       pointerPending: { self.clickOrdering.pointerPending(pids: [pid, early]) },
                                       reads: .live(pid: pid, markerRoute: readbackMarkerRoute(
                                         bundleIdentifier: NSRunningApplication(processIdentifier: pid)?.bundleIdentifier)),
                                       meta: &meta)
        return keyInputResult(meta, note: note, appPid: pid, appName: app.displayName)
      case .keyed: break
      }
      guard let layout = KeyLayout.current() else {
        throw EngineError(name: "keyboardLayoutUnavailable", "Unable to get the current keyboard layout.")
      }
      meta.inputRoute = keyRoute(forced: forced)
      let release = try forcedActivation(meta.inputRoute, pid: pid, application: application, guarding: guarding, meta: &meta)
      defer { _ = release?() }  // an inputSourceChanged mid-typing ends a forced activation's lease too
      // #582 (ruling 1206): the keys go to the process serving the focused element once the activation has run.
      let keys = try finalKeyTarget(application, pid: pid, app: app, context: context)
      meta.keyTargetCutOff = keys.walkCutOff ? keys.pid : nil
      let target = keys.pid
      let poster = EventPoster.toProcess(target, sourceState: privateSourceArg(args) ? .privateState : .hidSystemState)
      var posted = false
      let initialSource = source.id  // the source that chose this route: a switch since stops the keys (#616)
      defer { context.connection.markActed(app) }  // text stopped midway changed the app too
      // #354: the focused field snapshotted here, the last thing before the first event, and read back after the last;
      // settled first when press_key posted to the app within the window (ruling 1ea561bc:754); before that, #359's wait
      // for select_text's range or, within a posted click's window, a stable range (ruling 1ea561bc:785). In Safari, by
      // the bundle identifier of the process read, a field no focus attribute names is found by WebKit's text-marker
      // route before the walk (#395, ruling 1ea561bc:824). In a Chromium-family app what the layout cannot key goes one
      // press per UTF-16 unit (#420, `typedUnits`), which its page takes from the background, a secret's included.
      textBegun = true
      try keyTextReadBack(typedUnits(text, press: layout.press(for:), pressPerUnit: webAccessibility.isChromiumFamily(app.appPath)),
                          concealed: concealed,
                          settle: recentKeys.settles(pid: pid),
                          baseline: baselineWait(selection: selection, pointerPending: clickOrdering.pointerPending(pids: [pid, target])),
                          reads: .live(pid: pid, markerRoute: readbackMarkerRoute(
                            bundleIdentifier: NSRunningApplication(processIdentifier: pid)?.bundleIdentifier)),
                          remainingMs: { Double(context.deadline - unixMilliseconds()) },  // as the paste route's (P2-7)
                          checkSource: { _, _ in
                            if !posted { try refuseLateKeys(deadline: context.deadline) }  // before the first event, not late
                            try self.checkInputSource(initialSource)
                          },
                          checkIntervention: guarding.checkInFlight, post: { posted = true; return poster.post($0) },
                          pause: { usleep(250) },  // the vendor's gap between typed-text events (F §12)
                          meta: &meta)
      // #414: a password field's success carries what its length confirmation proves (`readbackLengthNote`).
      return keyInputResult(meta, note: meta.note, appPid: pid, appName: app.displayName)
    } catch let error as EngineError {
      if !textBegun { meta.beforeInput = true }
      throw named.map { keyInputError(error, meta, appPid: $0.pid, appName: $0.name) } ?? withMeta(error, meta)
    }
  }

  /// A spike cell's forced route 3 for keys: the app's activation for its primary window, leased before the keys;
  /// answers the lease's release. Nil for every other route, the default 2′ included.
  private func forcedActivation(_ route: InputRoute?, pid: pid_t, application: AXUIElement, guarding: InterventionGuard,
                                meta: inout InputMeta) throws -> (() -> Bool)? {
    guard route == .activation else { return nil }
    return try heldActivations.acquire(pid: pid, holder: ActivationHolder(connection: meta.context.connection.id),
                                       watches: meta.context.connection.afterAction, beforeActivating: guarding.checkInFlight, make: {
      FakeActivation(pid: pid, window: primaryWindow(of: application) ?? application)
    }, meta: &meta)
  }

  /// The source check before every event and after the last (the spec's Design, "Text"): a switch mid-request stops it,
  /// rather than letting another input method compose the remaining keys; keyText answers how much was entered (#616).
  private func checkInputSource(_ initial: String) throws {
    guard currentInputSourceID() == initial else { throw InputSourceChange() }
  }
}

// MARK: Argument helpers

/// A number argument that is not a JSON boolean.
func numberArg(_ value: Any?) -> Double? {
  guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
  return number.doubleValue
}

/// The spike-only route override: nil (the spec's rule decides) or one of `usable`. The harness sends the routes as JSON
/// strings ("1", "2'", "2", "3"), the protocol tests the numbered ones as numbers; both spellings parse, anything else
/// is an argument error. Route 2′ has only its string spelling, "2'" with an ASCII apostrophe.
func spikeRouteArg(_ args: [String: Any], usable: [InputRoute]) throws -> InputRoute? {
  guard let given = args["spikeRoute"] else { return nil }
  let route: InputRoute?
  switch given {
  case let number as NSNumber where CFGetTypeID(number) != CFBooleanGetTypeID():
    route = [1: InputRoute.action, 2: .commandPost, 3: .activation][number.doubleValue == number.doubleValue.rounded() ? number.intValue : 0]
  case let text as String:
    route = ["1": InputRoute.action, "2'": .plainPost, "2": .commandPost, "3": .activation][text]
  default: route = nil
  }
  guard let route else { throw EngineError.invalidArguments("spikeRoute must be 1, 2', 2 or 3") }
  guard usable.contains(route) else {
    let names = usable.map { "\($0.wire)" }.joined(separator: ", ")
    throw EngineError.invalidArguments("spikeRoute \(route.wire) cannot carry this action (routes \(names) apply)")
  }
  return route
}

/// The spike-only private event source for keys.
func privateSourceArg(_ args: [String: Any]) -> Bool { (args["spikeEventSource"] as? String) == "private" }

/// AXUIElementCopyElementAtPosition asked of `root`, which must be an application (or the system-wide element): asked
/// of a window it answers kAXErrorIllegalArgument (-25201) and no element (#282, found live on the hosted runner).
func elementAtPosition(_ root: AXUIElement, _ point: CGPoint) -> (AXError, AXUIElement?) {
  var hit: AXUIElement?
  let error = AXUIElementCopyElementAtPosition(root, Float(point.x), Float(point.y), &hit)
  return (error, hit.map(prepare))
}

/// What a coordinate's hit-test answered (#282, #452): the hit bounded to the window the point was placed in, as main
/// takes it (`element`: nil for a hit in another window of the app's, one whose ancestry reads to no window, or no
/// answer), where it answered (`place`, #452's signal) and how long it took (`ms`, nil when not timed).
struct WindowHit<Element> {
  let element: Element?
  let place: PointHitPlace
  var ms: Double?
  /// #454: the element the hit-test answered, whatever window its chain reads to (Chrome's `<select>` menu, an app-level
  /// AXMenu whose chain reaches none); nil for no answer or one past `pointHitSignalDeadlineMs`.
  var answered: Element? = nil
}

/// #452 (the review of 023a3bee, P1): a coordinate's hit-test and the re-hits #288's establishment takes in its place
/// (`rehit`, handed to it as its re-hit), keeping the outcome of the last, whose hit the action goes on with, so the
/// guard's signal is that hit-test's own place and time, never one inferred from the hits being alike.
final class LatestHit<Element> {
  private(set) var outcome: WindowHit<Element>
  private let hitTest: () -> WindowHit<Element>

  init(_ first: WindowHit<Element>, hitTest: @escaping () -> WindowHit<Element>) {
    outcome = first
    self.hitTest = hitTest
  }

  /// A re-hit: the hit-test again, its outcome kept as the latest, its hit answered.
  func rehit() -> Element? {
    outcome = hitTest()
    return outcome.element
  }
}

/// The element `window`'s process answers at a global screen point, kept only when it lies in `window` (#282): asked of
/// the process's application element, then the hit's AXWindow ancestor must be `window` itself (CFEqual). A hit in
/// another window of the app at that point, one whose ancestry cannot be read to a window, or no answer is nil
/// (`hitTestOutcome` tells them apart).
func hitTest(window: AXUIElement, pid: pid_t, at point: CGPoint) -> AXUIElement? {
  windowHit(application: prepare(AXUIElementCreateApplication(pid)), window: window, at: point, elementAt: elementAtPosition,
            role: { attribute($0, kAXRoleAttribute) as? String }, parent: { elementAttribute($0, kAXParentAttribute) },
            same: { CFEqual($0, $1) }).element
}

/// `hitTest(window:pid:at:)`'s answer with where it answered and its time on the engine's clock (`now`), another
/// window's number read before the deadline (`pointHitSignalDeadlineMs` from the hit-test's start, an absolute cutoff):
/// the SPI first, and only where it gives none, the cutoff not yet passed, the window's frame, each read asked with what
/// is left (`frame(of:before:now:)`).
func hitTestOutcome(window: AXUIElement, pid: pid_t, at point: CGPoint, now: @escaping () -> Double) -> WindowHit<AXUIElement> {
  windowHit(application: prepare(AXUIElementCreateApplication(pid)), window: window, at: point, elementAt: elementAtPosition,
            role: { attribute($0, kAXRoleAttribute) as? String }, parent: { elementAttribute($0, kAXParentAttribute) },
            same: { CFEqual($0, $1) }, number: { other, leftMs in
              let cutoff = now() + (leftMs ?? pointHitSignalDeadlineMs)
              return windowNumber(of: other, pid: pid, readFrame: { frame(of: other, before: cutoff, now: now) })
            }, now: now)
}

/// `hitTestOutcome(window:pid:at:)` over its AX calls (the unit tests' seam): the hit-test asked of `application`, never
/// of `window`; the hit kept when it is `window` or its first AXWindow ancestor (parents walked up to 300 levels) is, its
/// place noting an AXPopover passed on the way. `window` met on the way whatever its role (an AXSheet observed as the
/// window, the review of 023a3bee, P2) places the hit in it, the hit itself main's (none, its first AXWindow ancestor
/// not being `window`). Another AXWindow ancestor answers as that window's place, numbered by `number` (given the
/// milliseconds left of the deadline, nil untimed; none asked for an untimed hit-test's element alone) only within the
/// deadline. The walk is main's, each read bounded by the messaging timeout; past `pointHitSignalDeadlineMs` (design
/// ruling 940) the place is `unread`, so #452 keeps main's verdict, and the hit is still main's. `answered` is the
/// hit-test's own answer, unbounded to the window, within the deadline (#454's signal).
func windowHit<Element>(application: Element, window: Element, at point: CGPoint, elementAt: (Element, CGPoint) -> (AXError, Element?),
                        role: (Element) -> String?, parent: (Element) -> Element?, same: (Element, Element) -> Bool,
                        number: ((Element, Double?) -> CGWindowID?)? = nil, now: (() -> Double)? = nil) -> WindowHit<Element> {
  let started = now?()
  var answered: Element?
  func elapsed() -> Double? { now.flatMap { now in started.map { now() - $0 } } }
  func answer(_ element: Element?, _ place: PointHitPlace) -> WindowHit<Element> {
    let ms = elapsed()
    let late = (ms ?? 0) > pointHitSignalDeadlineMs
    return WindowHit(element: element, place: late ? .unread : place, ms: ms, answered: late ? nil : answered)
  }
  let (error, found) = elementAt(application, point)
  guard error == .success, let hit = found else { return answer(nil, .unread) }
  answered = hit
  var current = hit
  var inPopover = false
  for _ in 0...300 {
    let currentRole = role(current)
    if currentRole == kAXWindowRole {
      if same(current, window) { return answer(hit, .observedWindow(inPopover: inPopover)) }
      let left = elapsed().map { pointHitSignalDeadlineMs - $0 }
      guard (left ?? 1) >= 0 else { return answer(nil, .unread) }
      return answer(nil, .otherWindow(number.flatMap { $0(current, left) }))
    }
    if same(current, window) { return answer(nil, .observedWindow(inPopover: inPopover)) }
    if currentRole == kAXPopoverRole { inPopover = true }
    guard let next = parent(current) else { return answer(nil, .unread) }
    current = next
  }
  return answer(nil, .unread)
}

/// The element a process's application answers at a global screen point (the gate's hit-test: what that app would
/// deliver a click at the point to, whatever other apps' windows lie above it).
func hitTest(application pid: pid_t, at point: CGPoint) -> AXUIElement? {
  let (error, hit) = elementAtPosition(prepare(AXUIElementCreateApplication(pid)), point)
  return error == .success ? hit : nil
}

/// An element's advertised actions, read now; nil when the query failed (an element with no actions answers an empty
/// list or no value, never an error).
func establishedActionNames(of element: AXUIElement) -> [String]? {
  var names: CFArray?
  return decodedActionNames(AXUIElementCopyActionNames(element, &names), names)
}

/// An AXUIElementCopyActionNames answer as action names: the names on success, none for kAXErrorNoValue (an element
/// with no actions), nil for any other error (unread). The observation's record and the click read it alike (#431's
/// review of 849bcdad..38a55469, item 2).
func decodedActionNames(_ error: AXError, _ names: CFArray?) -> [String]? {
  switch error {
  case .success: return names as? [String] ?? []
  case .noValue: return []
  default: return nil
  }
}

/// An element's advertised actions, read now.
func actionNames(of element: AXUIElement) -> [String] {
  var names: CFArray?
  return AXUIElementCopyActionNames(element, &names) == .success ? (names as? [String] ?? []) : []
}

/// The process that serves an element; `fallback` when the Accessibility API cannot say.
func ownerPid(of element: AXUIElement, fallback: pid_t) -> pid_t {
  let owner = pid(of: element)
  return owner > 0 ? owner : fallback
}
