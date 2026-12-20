import AppKit
import ApplicationServices
import Foundation

// #721. A foreground post is the only route that needs neither an activation lease nor
// foreground repair for the duration of the pair. Never borrow the usual fallback routes.
private let unverifiedPoint = EngineError(name: "screenChangedSinceScreenshot",
  "The recorded target, window and current hit could not be verified at the same point. Observe the app again.")

/// A posted point needs positive agreement. The ordinary guard also has permissive outcomes
/// (nothing recorded, no hit, replacement, hit in the same control); none authorizes this pair.
struct HeldPoint<Element: Equatable> {
  let element: Element
  let role: String
  let frame: CGRect
  let point: CGPoint
  let window: CGWindowID
  let windowFrame: CGRect
  let pid: pid_t

  func matches(hit: Element?, systemHit: Element?, role liveRole: String?, publicPid: pid_t, actualPid: pid_t?,
               frame liveFrame: CGRect?, windows: [ListedWindow], engine: pid_t) -> Bool {
    guard hit == element, systemHit == element, pid > 0, pid == publicPid, pid == actualPid,
          role == liveRole, role != "AXUnknown", !role.hasPrefix("AXMenu"), role != kAXWindowRole,
          frame == liveFrame, frame.contains(point), windowFrame.contains(point),
          window != 0, windows.lazy.filter({ $0.number == window }).count == 1,
          let top = windows.first(where: { $0.owner != engine && $0.alpha > 0 && $0.bounds.contains(point) })
    else { return false }
    return top.number == window && top.owner == pid && top.layer == 0 && top.bounds == windowFrame
  }
}

private typealias PreparedClick = (point: HeldPoint<ElementKey>, window: AXUIElement)

extension Engine {
  /// Resolve *without* scrolling into view. Bind an element to the original handle and window
  /// even when an ordinary re-fetch would be willing to follow its identity to a replacement.
  private func heldPoint(_ target: HeldInput.Target, app: ResolvedApp, appPid: pid_t,
                         context: ExecutionContext, meta: inout InputMeta) throws -> PreparedClick {
    switch target {
    case .element(let token):
      guard let number = tokenNumber(token), let walk = context.connection.lineages[app.key]?.current,
            let path = walk.recordedPath(to: number, originalOnly: true),
            let root = path.first, let recorded = path.last, root.identity.role == kAXWindowRole,
            let bounds = root.frame, let rect = recorded.frame, recorded.identity.pid == appPid,
            !path.contains(where: { $0.identity.role.hasPrefix("AXMenu") }) else { throw unverifiedPoint }
      // Read this handle only, without letting the ordinary re-fetch update the lineage
      // (even a refused attempt must not arm a retry against a different element).
      try refuseElementOnAnotherSpace(recorded.element, role: recorded.identity.role, appPid: appPid, app: app.displayName)
      guard let data = ElementSource().data(recorded.element),
            recorded.identity.matches(ElementIdentity(data, pid: appPid), sameElement: true),
            let id = axWindowNumber(root.element), let point = ElementPointing(recorded.element, owner: appPid).point
      else { throw unverifiedPoint }
      return (HeldPoint(element: ElementKey(element: recorded.element), role: recorded.identity.role, frame: rect, point: point,
                        window: id, windowFrame: bounds, pid: appPid), root.element)
    case .point(let given):
      let placed = try coordinatePlacement(given.x, given.y, app: app, appPid: appPid, context: context, what: "a click")
      guard let shot = context.connection.observedScreenshot(app: app), let id = axWindowNumber(placed.window),
            shot.windowNumber == id, shot.windowOrigin == placed.windowFrame.origin,
            abs(CGFloat(shot.width) / shot.scaleX - placed.windowFrame.width) < 0.001,
            abs(CGFloat(shot.height) / shot.scaleY - placed.windowFrame.height) < 0.001 else { throw unverifiedPoint }
      func hit() -> WindowHit<AXUIElement> {
        hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds)
      }
      let initial = hit()
      let stale = stalePointGuard(at: placed.point, windowOrigin: placed.windowFrame.origin, windowID: id,
                                  hit: initial.element, place: initial.place, hitMs: initial.ms,
                                  rehit: { hit().element }, hitTest: hit, app: app, appPid: appPid, context: context)
      meta.stalePoint = stale.record
      if let refusal = stale.refusal { throw refusal }
      guard let node = stale.verdict.node, !node.roleUnknown, let first = initial.element, CFEqual(first, node.element),
            initial.place == .observedWindow(inPopover: false),
            shot.nodes.lazy.filter({ other in
              other.depth == node.depth && other.shown?.contains(placed.point) == true
            }).count == 1 else { throw unverifiedPoint }
      let click = ClickTarget(point: placed.point, windowFrame: placed.windowFrame, windowID: id, pid: appPid)
      meta.coordinateClick = CoordinateClickRecord(screenshotPoint: given, windowPoint: placed.local, target: click)
      return (HeldPoint(element: ElementKey(element: first), role: node.role, frame: node.frame, point: placed.point,
                        window: id, windowFrame: placed.windowFrame, pid: appPid), placed.window)
    }
  }

  /// The last AX reads, after preparing both events. Check the app's own bounded hit as well
  /// as the system hit; neither a covered window nor a view served by a helper can qualify.
  private func verifyClick(_ prepared: PreparedClick, application: AXUIElement) throws {
    let (expected, window) = prepared
    guard let focused = elementAttribute(application, kAXFocusedWindowAttribute), CFEqual(focused, window),
          axWindowNumber(window) == expected.window, frame(of: window) == expected.windowFrame,
          !isMinimized(window), pid(of: window) == expected.pid else { throw unverifiedPoint }
    let outcome = hitTestOutcome(window: window, pid: expected.pid, at: expected.point, now: monotonicMilliseconds)
    guard outcome.place == .observedWindow(inPopover: false), let hit = outcome.element else { throw unverifiedPoint }
    let (error, systemHit) = elementAtPosition(prepare(AXUIElementCreateSystemWide()), expected.point)
    guard error == .success,
          expected.matches(hit: ElementKey(element: hit), systemHit: systemHit.map { ElementKey(element: $0) },
                           role: attribute(hit, kAXRoleAttribute) as? String, publicPid: pid(of: hit),
                           actualPid: keyTargetReads.actualPid?(hit), frame: frame(of: hit),
                           windows: onScreenWindowList(), engine: getpid()) else { throw unverifiedPoint }
  }

  func performHeld(_ gesture: HeldInput, args: [String: Any], context: ExecutionContext, app target: ResolvedApp?) throws -> Any {
    var meta = InputMeta(context)
    do {
      guard let app = target, let appPid = app.pid, appPid > 0, let start = processStartMicros(pid: appPid),
            let running = NSRunningApplication(processIdentifier: appPid), running == app.running, !running.isTerminated,
            running.bundleURL?.standardizedFileURL.path == app.appPath, let bundle = app.bundleIdentifier, !bundle.isEmpty,
            running.bundleIdentifier == bundle, owningBundleIdentifiers(appPid).contains(bundle) else {
        throw heldUnavailable("Cannot verify the running app's identity.")
      }
      try refuseForbiddenOwner(appPid)
      try requireAccessibility()
      let connection = context.connection
      let guarding = interventionGuard(app: app, pid: appPid, requestApp: args["app"] as? String, connection: connection)
      meta.apply(guarding)
      try guarding.checkBeforePosting()
      guard frontmostPid() == appPid, heldActivations.holders(appPid) == 0 else {
        throw heldUnavailable("This gesture requires the app already in front without a held activation.")
      }
      let application = prepare(AXUIElementCreateApplication(appPid))
      let events: HeldEvents<CGEvent>
      let duration: Int
      var focusBefore: FocusState<AXUIElement>?
      let keyboard: Bool
      switch gesture {
      case .click(let target, let button, let flags, let milliseconds):
        duration = milliseconds
        keyboard = false
        let coordinate: Bool
        switch target { case .point: coordinate = true; case .element: coordinate = false }
        guard connection.lineages[app.key]?.permitsHeldClick(id: context.lineage, revision: args["observed_revision"],
                                                            start: start, coordinate: coordinate) == true else { throw unverifiedPoint }
        let prepared = try heldPoint(target, app: app, appPid: appPid, context: context, meta: &meta)
        let point = prepared.point
        let click = ClickTarget(point: point.point, windowFrame: point.windowFrame, windowID: point.window, pid: appPid)
        let pair = clickEvents(click, button: button, count: 1, flags: flags)
        guard pair.count == 2 else { throw heldUnavailable("Cannot prepare both mouse events.") }
        events = HeldEvents(flags: nil, down: pair[0], up: pair[1], restore: nil)
        focusBefore = clickFocusArm(hit: point.element.element, role: point.role, button: button, count: 1, pid: appPid)
        cursor.act(connection: connection.id, app: app.key, window: point.window, .click(point.point))
        try verifyClick(prepared, application: application)
      case .key(let press, let milliseconds):
        duration = milliseconds
        keyboard = true
        let poster = EventPoster.toProcess(appPid)
        events = try .key(press, make: poster.event, currentFlags: { CGEventSource.flagsState(.combinedSessionState) },
                          restoring: { event, flags in event.flags = flags; return event })
        guard try earlyKeyTarget(application, pid: appPid, app: app, context: context) == appPid else {
          throw heldUnavailable("The keyboard is served by a different process.")
        }
        try refuseKeyboardInput(application: application, pid: appPid, app: app.displayName, what: "keys")
        let reads = FocusReads.live(pid: appPid)
        settleFocusBeforeKeys(pid: appPid, reads: reads, opensWithEditingChord: isEditingChord(press), meta: &meta)
        try keyGuardsAfterSettle(meta.focusSettle) {
          try refuseKeyboardInput(application: application, pid: appPid, app: app.displayName, what: "keys")
        }
        if movesFocusByItself(press) { focusBefore = reads.state(focusReadTimeoutMs) }
        let keys = try finalKeyTarget(application, pid: appPid, app: app, context: context)
        guard keys.pid == appPid, !keys.walkCutOff, let focused = keyTargetReads.focused(application),
              keyTargetReads.publicPid(focused) == appPid, keyTargetReads.actualPid?(focused) == appPid,
              let window = elementAttribute(application, kAXFocusedWindowAttribute), pid(of: window) == appPid,
              let id = axWindowNumber(window), onScreenWindowList().contains(where: { $0.number == id && $0.owner == appPid }),
              CFEqual(window, focused) || elementAttribute(focused, kAXWindowAttribute).map({ CFEqual($0, window) }) == true
        else { throw heldUnavailable("Cannot verify the focused window and keyboard destination.") }
      }
      meta.inputRoute = .plainPost
      defer {
        if meta.startedAt != nil {
          connection.markActed(app)
          if keyboard {
            recentKeys.record(pid: appPid)
            if let focusBefore { recentFocusMoves.record(pid: appPid, before: focusBefore) }
          } else {
            clickOrdering.pointerPosted(pids: [appPid])
            recordClickFocusArm(focusBefore, pid: appPid, meta: meta)
          }
        }
      }
      try events.deliver(duration: duration, admission: inputAdmission, now: monotonicClock,
                         remaining: { Double(context.deadline - unixMilliseconds()) }, sleep: pause,
                         sameProcess: { processStartMicros(pid: appPid) == start }, check: {
        try refuseWhenLocked(isLocked: screenLocked)
        try guarding.checkHeld(duration: duration)
        try checkHeldEnvironment(connected: !heldPeerClosed(connection.fd), frontmost: frontmostPid() == appPid)
      }, post: { event in
        meta.posting {
          event.timestamp = DispatchTime.now().uptimeNanoseconds
          gatedPost(event, appPid)
          return true
        }
        if keyboard { meta.keyEffectUnconfirmed = true }
      })
      if !keyboard { connection.clearMenuRecord(app: app.key) }
      return ["meta": meta.wire]
    } catch let error as EngineError {
      meta.beforeInput = meta.startedAt == nil
      throw withMeta(error, meta)
    }
  }
}
