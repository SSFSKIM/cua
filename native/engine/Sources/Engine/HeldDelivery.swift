import AppKit
import ApplicationServices
import Foundation

// #721. A foreground post is the only route that needs neither an activation lease nor
// foreground repair for the duration of the pair. Never borrow the usual fallback routes.
private func unverifiedPoint(_ check: StaticString) -> EngineError {
  EngineError(name: "screenChangedSinceScreenshot",
    "Cannot verify the recorded click target (\(check)). Observe the app again.")
}

private func displayBounds(at point: CGPoint) -> CGRect? {
  var id = CGDirectDisplayID(), count: UInt32 = 0
  guard CGGetDisplaysWithPoint(point, 1, &id, &count) == .success, count == 1 else { return nil }
  return CGDisplayBounds(id)
}

/// AppKit hit-tests a real mouse down, not a window's bounding rectangle. Its screen
/// points are bottom-up relative to the primary display, unlike AX and WindowServer.
private func mouseDownWindow(at point: CGPoint) -> CGWindowID? {
  onMain {
    MainActor.assumeIsolated {
      guard let height = NSScreen.screens.first?.frame.maxY else { return nil }
      let p = CGPoint(x: point.x, y: height - point.y)
      return CGWindowID(exactly: NSWindow.windowNumber(at: p, belowWindowWithWindowNumber: 0))
    }
  }
}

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

  func refusal(hit: Element?, systemHit: Element?, role liveRole: String?, publicPid: pid_t, actualPid: pid_t?,
               frame liveFrame: CGRect?, windows: [ListedWindow], engine: pid_t,
               systemDock: (pid_t) -> Bool = { _ in false }, display: (CGPoint) -> CGRect? = { _ in nil },
               mouseWindow: (CGPoint) -> CGWindowID? = { _ in nil }) -> StaticString? {
    guard hit == element else { return "app hit alignment" }
    guard systemHit == element else { return "system hit alignment" }
    guard pid > 0, pid == publicPid else { return "hit owner" }
    guard pid == actualPid else { return "hit actualPid" }
    guard role == liveRole, role != "AXUnknown", !role.hasPrefix("AXMenu"), role != kAXWindowRole else { return "hit role" }
    guard frame == liveFrame else { return "hit geometry" }
    guard frame.contains(point), windowFrame.contains(point) else { return "point outside target" }
    guard window != 0, windows.lazy.filter({ $0.number == window }).count == 1 else { return "window listing" }
    // The Dock can list a display-sized surface even over unrelated controls. Never
    // infer pass-through from level, geometry or AX alone. Check every other cover.
    var skippedDock = false
    let top = windows.first { candidate in
      guard candidate.owner != engine, candidate.alpha > 0, candidate.bounds.contains(point) else { return false }
      guard candidate.layer == 20, systemDock(candidate.owner), display(point) == candidate.bounds else { return true }
      skippedDock = true
      return false
    }
    guard let top, top.number == window else { return "window order" }
    if skippedDock, mouseWindow(point) != window { return "mouse down window" }
    guard top.owner == pid, top.layer == 0 else { return "window owner or layer" }
    guard top.bounds == windowFrame else { return "listed window geometry" }
    return nil
  }
}

/// An unchanged image/text handle can have been moved into a different link. It is
/// the live nearest acting control, not just the leaf, that must still be the recorded one.
struct HeldControl<Element> {
  let element: Element
  let role: String
  let frame: CGRect

  func reached(from hit: Element, at point: CGPoint, reads: StalePointReads<Element>) -> Bool {
    guard let current = liveControl(at: hit, reads), reads.same(current, element), reads.role(current) == role,
          !role.hasPrefix("AXMenu"), frame.contains(point), reads.frame(current) == frame else { return false }
    return true
  }
}

/// #433 permits a pass-through layer while *any* underlying target survives. That
/// cannot authorize a held pair. Require the hit itself or its recorded acting
/// ancestor, with no competing candidate at any depth, and recheck it before down.
func heldPointControl<Element>(_ hit: ScreenshotNode<Element>, at point: CGPoint, in nodes: [ScreenshotNode<Element>],
                               same: (Element, Element) -> Bool) -> ScreenshotNode<Element>? {
  guard let acts = hit.actionable, let control = acts ? hit.element : hit.control,
        acts || !hit.controlUnknown else { return nil }
  let candidates = nodes.filter {
    $0.actionable != false && !stalePointControlStops.contains($0.role) && $0.shown?.contains(point) == true
  }
  guard candidates.count == 1, let only = candidates.first, only.actionable == true,
        !only.roleUnknown, same(only.element, control) else { return nil }
  return only
}

private struct PreparedClick {
  let point: HeldPoint<ElementKey>
  let window: AXUIElement
  let control: HeldControl<AXUIElement>
  let controlIdentityMatches: () -> Bool
}

extension Engine {
  /// Resolve without scrolling or re-fetching. A refused attempt must not arm a retry
  /// against a new handle by replacing the entry in the lineage.
  private func heldPoint(_ target: HeldInput.Target, app: ResolvedApp, appPid: pid_t,
                         context: ExecutionContext, meta: inout InputMeta) throws -> PreparedClick {
    switch target {
    case .element(let token):
      guard let number = tokenNumber(token), let walk = context.connection.lineages[app.key]?.current,
            let path = walk.recordedPath(to: number, originalOnly: true),
            let root = path.first, let recorded = path.last else { throw unverifiedPoint("original element path") }
      guard root.identity.role == kAXWindowRole, let bounds = root.frame else { throw unverifiedPoint("recorded window") }
      guard let rect = recorded.frame, recorded.identity.pid == appPid else { throw unverifiedPoint("recorded element geometry or owner") }
      guard !path.contains(where: { $0.identity.role.hasPrefix("AXMenu") }) else { throw unverifiedPoint("menu path") }
      let candidates = path.reversed().prefix { !stalePointControlStops.contains($0.identity.role) }
      guard let acting = candidates.first(where: { stalePointInteractiveRoles.contains($0.identity.role) || $0.actions.contains("AXPress") }),
            let controlFrame = acting.frame, acting.identity.pid == appPid else { throw unverifiedPoint("recorded acting control") }
      try refuseElementOnAnotherSpace(recorded.element, role: recorded.identity.role, appPid: appPid, app: app.displayName)
      guard let data = ElementSource().data(recorded.element),
            recorded.identity.matches(ElementIdentity(data, pid: appPid), sameElement: true) else { throw unverifiedPoint("element identity") }
      guard let id = axWindowNumber(root.element) else { throw unverifiedPoint("element window number") }
      guard let point = ElementPointing(recorded.element, owner: appPid).point else { throw unverifiedPoint("visible element point") }
      let expected = HeldPoint(element: ElementKey(element: recorded.element), role: recorded.identity.role, frame: rect,
                               point: point, window: id, windowFrame: bounds, pid: appPid)
      let control = HeldControl(element: acting.element, role: acting.identity.role, frame: controlFrame)
      return PreparedClick(point: expected, window: root.element, control: control) {
        guard let fresh = ElementSource().data(acting.element) else { return false }
        return acting.identity.matches(ElementIdentity(fresh, pid: appPid), sameElement: true)
      }
    case .point(let given):
      let placed = try coordinatePlacement(given.x, given.y, app: app, appPid: appPid, context: context, what: "a click")
      guard let shot = context.connection.observedScreenshot(app: app), let id = axWindowNumber(placed.window),
            shot.windowNumber == id else { throw unverifiedPoint("screenshot window number") }
      guard shot.windowOrigin == placed.windowFrame.origin,
            abs(CGFloat(shot.width) / shot.scaleX - placed.windowFrame.width) < 0.001,
            abs(CGFloat(shot.height) / shot.scaleY - placed.windowFrame.height) < 0.001 else { throw unverifiedPoint("screenshot window geometry") }
      func hit() -> WindowHit<AXUIElement> {
        hitTestOutcome(window: placed.window, pid: appPid, at: placed.point, now: monotonicMilliseconds)
      }
      let initial = hit()
      let stale = stalePointGuard(at: placed.point, windowOrigin: placed.windowFrame.origin, windowID: id,
                                  hit: initial.element, place: initial.place, hitMs: initial.ms,
                                  rehit: { hit().element }, hitTest: hit, app: app, appPid: appPid, context: context)
      meta.stalePoint = stale.record
      if let refusal = stale.refusal { throw refusal }
      guard let node = stale.verdict.node, !node.roleUnknown else { throw unverifiedPoint("recorded screenshot node") }
      guard let first = initial.element, CFEqual(first, node.element), initial.place == .observedWindow(inPopover: false)
      else { throw unverifiedPoint("initial screenshot hit alignment") }
      guard shot.nodes.lazy.filter({ $0.depth == node.depth && $0.shown?.contains(placed.point) == true }).count == 1
      else { throw unverifiedPoint("ambiguous screenshot hit") }
      guard let acting = heldPointControl(node, at: placed.point, in: shot.nodes, same: { CFEqual($0, $1) })
      else { throw unverifiedPoint("missing or ambiguous screenshot control") }
      let click = ClickTarget(point: placed.point, windowFrame: placed.windowFrame, windowID: id, pid: appPid)
      meta.coordinateClick = CoordinateClickRecord(screenshotPoint: given, windowPoint: placed.local, target: click)
      let expected = HeldPoint(element: ElementKey(element: first), role: node.role, frame: node.frame, point: placed.point,
                               window: id, windowFrame: placed.windowFrame, pid: appPid)
      let control = HeldControl(element: acting.element, role: acting.role, frame: acting.frame)
      return PreparedClick(point: expected, window: placed.window, control: control) {
        let reads = StalePointReads<AXUIElement>.live
        for part in [StalePointLabelPart.title, .description] {
          switch stalePointLabelPair(acting.strictLabel(part), reads.readStrictLabel(acting.element, part)) {
          case .unknown: return false
          case .next: continue
          case .texts(let before, let now):
            if before != nil || now != nil { return before == now.map(bounded) }
          }
        }
        return true
      }
    }
  }

  /// The last AX reads, after preparing both events. Check the app's own bounded hit as well
  /// as the system hit; neither a covered window nor a view served by a helper can qualify.
  private func verifyClick(_ prepared: PreparedClick, application: AXUIElement) throws {
    let expected = prepared.point, window = prepared.window, control = prepared.control
    guard let focused = elementAttribute(application, kAXFocusedWindowAttribute), CFEqual(focused, window)
    else { throw unverifiedPoint("focused window") }
    guard axWindowNumber(window) == expected.window, pid(of: window) == expected.pid else { throw unverifiedPoint("live window identity") }
    guard frame(of: window) == expected.windowFrame, !isMinimized(window) else { throw unverifiedPoint("live window geometry") }
    let outcome = hitTestOutcome(window: window, pid: expected.pid, at: expected.point, now: monotonicMilliseconds)
    guard outcome.place == .observedWindow(inPopover: false), let hit = outcome.element else { throw unverifiedPoint("window-bounded app hit") }
    guard control.reached(from: hit, at: expected.point, reads: .live) else { throw unverifiedPoint("live acting control") }
    guard pid(of: control.element) == expected.pid, keyTargetReads.actualPid?(control.element) == expected.pid
    else { throw unverifiedPoint("control owner or actualPid") }
    guard prepared.controlIdentityMatches() else { throw unverifiedPoint("control identity") }
    let (error, systemHit) = elementAtPosition(prepare(AXUIElementCreateSystemWide()), expected.point)
    guard error == .success else { throw unverifiedPoint("system hit read") }
    if let reason = expected.refusal(hit: ElementKey(element: hit), systemHit: systemHit.map { ElementKey(element: $0) },
                                     role: attribute(hit, kAXRoleAttribute) as? String, publicPid: pid(of: hit),
                                     actualPid: keyTargetReads.actualPid?(hit), frame: frame(of: hit),
                                     windows: onScreenWindowList(), engine: getpid(),
                                     systemDock: { executablePath(of: $0) == "/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock" },
                                     display: displayBounds(at:), mouseWindow: mouseDownWindow(at:)) { throw unverifiedPoint(reason) }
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
      guard frontmostPid() == appPid, !heldActivations.hasLiveActivation(appPid) else {
        throw heldUnavailable("This gesture requires the app already in front without a held activation.")
      }
      let application = prepare(AXUIElementCreateApplication(appPid))
      let events: HeldEvents<CGEvent>
      let duration: Int
      var focusBefore: FocusState<AXUIElement>?
      let keyboard: Bool
      var downCommitted: () -> Void = {}
      switch gesture {
      case .click(let target, let button, let flags, let milliseconds):
        duration = milliseconds
        keyboard = false
        let coordinate: Bool
        switch target { case .point: coordinate = true; case .element: coordinate = false }
        guard connection.lineages[app.key]?.permitsHeldClick(id: context.lineage, revision: args["observed_revision"],
                                                            start: start, coordinate: coordinate) == true else { throw unverifiedPoint("observation lineage, revision or process") }
        let prepared = try heldPoint(target, app: app, appPid: appPid, context: context, meta: &meta)
        let point = prepared.point
        let click = ClickTarget(point: point.point, windowFrame: point.windowFrame, windowID: point.window, pid: appPid)
        let pair = clickEvents(click, button: button, count: 1, flags: flags)
        guard pair.count == 2 else { throw heldUnavailable("Cannot prepare both mouse events.") }
        events = HeldEvents(flags: nil, down: pair[0], up: pair[1], restore: nil)
        focusBefore = clickFocusArm(hit: point.element.element, role: point.role, button: button, count: 1, pid: appPid)
        downCommitted = { [cursor] in cursor.act(connection: connection.id, app: app.key, window: point.window, .click(point.point)) }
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
        guard keys.pid == appPid, !keys.walkCutOff, let focused = try keyTargetReads.focused(application),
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
                         destination: { .read(pid: appPid, start: start) }, check: {
        try refuseWhenLocked(isLocked: screenLocked)
        try guarding.checkHeld(duration: duration)
        try checkHeldEnvironment(connected: !heldPeerClosed(connection.fd), frontmost: frontmostPid() == appPid)
      }, downCommitted: downCommitted, post: { event in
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
