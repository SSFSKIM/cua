import AppKit
import ApplicationServices
import Foundation

// #654 phase 2(b), spike only (branch probe/654-noraise, never for merge): `--probe noraise`, one plain left click into
// a background Chromium or Electron page by a candidate route, its own event times reported in Unix ms so the harness
// (scripts/probe-654/noraise-hosted.mjs) lines them up with the page's event log and its window-order sampler.
//
//   --probe noraise --mode first-native|ax-point|axpress --pid <n> --x <global x> --y <global y> --user-pid <n> [--guard on|off]
//
//   first-native  subtype 1, then an activation click at an in-frame native point of the window (the first inert,
//                 non-web hit along the top strip: Chrome's tab strip, Electron's title bar), then the page click.
//   ax-point      the vendor's recipe as read from SkyComputerUseService 26.928 (FUN_10071f65c: no in-frame test):
//                 subtype 1, the activation click at the window's AXActivationPoint wherever it lies, then the page
//                 click with no flags (a web view's click takes no ⌘).
//   axpress       no activation: the app's complete accessibility mode asked for (AXEnhancedUserInterface and
//                 AXManualAccessibility), the hit at the point awaited inside an AXWebArea, then AXPress on the nearest
//                 element advertising it.
//   --guard on    the two activation modes under a screen-update hold, with route 3's repair for 400 ms after the
//                 page click (the person's app re-activated if it lost the front, AXRaise on its focused window when the
//                 target's window orders above it); off: nothing held or repaired. Both end with subtype 2.
enum NoRaiseSpike {
  private typealias ConnectionID = @convention(c) () -> Int32
  private typealias Update = @convention(c) (Int32) -> Int32
  private typealias GetFrontProcess = @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>) -> Int16
  private typealias GetProcessPID = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafeMutablePointer<pid_t>) -> Int32
  private static let mainConnection: ConnectionID? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SLSMainConnectionID").map { unsafeBitCast($0, to: ConnectionID.self) }
  private static let disableUpdate: Update? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SLSDisableUpdate").map { unsafeBitCast($0, to: Update.self) }
  private static let reenableUpdate: Update? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "SLSReenableUpdate").map { unsafeBitCast($0, to: Update.self) }
  private static let getFrontProcess: GetFrontProcess? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetFrontProcess").map { unsafeBitCast($0, to: GetFrontProcess.self) }
  private static let getProcessPID: GetProcessPID? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetProcessPID").map { unsafeBitCast($0, to: GetProcessPID.self) }

  static let inertRoles: Set<String> = ["AXWindow", "AXGroup", "AXToolbar", "AXStaticText", "AXImage", "AXTabGroup", "AXSplitGroup", "AXUnknown"]

  static func any<T>(_ value: T?) -> Any { value.map { $0 as Any } ?? NSNull() }

  static func unixMs() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }

  /// The front process: the Process Manager's, else the owner of the front ordinary-layer window.
  static func frontPid() -> pid_t? {
    if let getFrontProcess, let getProcessPID {
      var psn = ProcessSerialNumber()
      var pid: pid_t = 0
      if getFrontProcess(&psn) == 0, getProcessPID(&psn, &pid) == 0, pid > 0 { return pid }
    }
    guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
    return list.first { ($0[kCGWindowLayer as String] as? Int) == 0 }.flatMap { ($0[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) }
  }

  static func rectWire(_ r: CGRect?) -> Any { any(r.map { ["x": $0.minX, "y": $0.minY, "width": $0.width, "height": $0.height] }) }
  static func pointWire(_ p: CGPoint?) -> Any { any(p.map { ["x": $0.x, "y": $0.y] }) }

  static func role(_ e: AXUIElement) -> String? { attribute(e, kAXRoleAttribute) as? String }

  /// Whether an AXWebArea lies at or above `e` (at most 40 parents).
  static func inWebArea(_ e: AXUIElement) -> Bool {
    var node: AXUIElement? = e
    for _ in 0..<40 {
      guard let current = node else { return false }
      if role(current) == "AXWebArea" { return true }
      node = elementAttribute(current, kAXParentAttribute)
    }
    return false
  }

  static func describe(_ e: AXUIElement?) -> Any {
    guard let e else { return NSNull() }
    return ["role": any(role(e)), "subrole": any(attribute(e, kAXSubroleAttribute) as? String),
            "actions": establishedActionNames(of: e) ?? [], "inWebArea": inWebArea(e)] as [String: Any]
  }

  /// The app's window whose frame holds `point`.
  static func targetWindow(_ app: AXUIElement, containing point: CGPoint) -> (AXUIElement, CGRect)? {
    for window in elementList(attribute(app, kAXWindowsAttribute)) {
      let w = prepare(window)
      if let f = frame(of: w), f.contains(point) { return (w, f) }
    }
    return nil
  }

  static func post(_ events: [CGEvent], _ pid: pid_t) {
    for event in events {
      event.timestamp = DispatchTime.now().uptimeNanoseconds
      gatedPost(event, pid)
    }
  }

  static func postSubtype(_ subtype: Int16, windowID: CGWindowID?, pid: pid_t) -> Bool {
    guard let event = NSEvent.otherEvent(with: .appKitDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: 0xC0000), timestamp: 0,
                                         windowNumber: Int(windowID ?? 0), context: nil, subtype: subtype, data1: 0, data2: 0)?.cgEvent else { return false }
    post([event], pid)
    return true
  }

  static func run(_ arguments: [String]) -> Int32 {
    var options: [String: String] = [:]
    var i = 0
    while i + 1 < arguments.count {
      if arguments[i].hasPrefix("--") { options[String(arguments[i].dropFirst(2))] = arguments[i + 1] }
      i += 2
    }
    guard let mode = options["mode"], ["first-native", "ax-point", "axpress"].contains(mode), let pid = options["pid"].flatMap({ pid_t($0) }),
          let x = options["x"].flatMap(Double.init), let y = options["y"].flatMap(Double.init), let user = options["user-pid"].flatMap({ pid_t($0) }) else {
      return Probe.emit(["error": "usage: --probe noraise --mode first-native|ax-point|axpress --pid <n> --x <x> --y <y> --user-pid <n> [--guard on|off] [--target-id <id>] [--delay <ms>] [--until-advertised on]"], status: 64)
    }
    let guarded = options["guard"] == "on"
    let page = CGPoint(x: x, y: y)
    var out: [String: Any] = ["mode": mode, "guard": guarded, "startedAt": unixMs(), "trusted": AXIsProcessTrusted(), "frontAtStart": any(frontPid().map(Int.init))]
    let app = prepare(AXUIElementCreateApplication(pid))
    // AXPress touches no window: the enablement is its first Accessibility call on the app (the fresh-AX ladder's clock).
    if mode == "axpress" { return axpress(app: app, pid: pid, page: page, options: options, out: out) }
    guard let found = targetWindow(app, containing: page) else {
      out["error"] = "no window of the pid holds the point"
      return Probe.emit(out, status: 3)
    }
    let (window, windowFrame) = found
    let windowID = windowNumber(of: window, pid: pid, frame: windowFrame)
    out["windowFrame"] = rectWire(windowFrame)
    out["windowID"] = any(windowID.map(Int.init))

    let activationPoint = point(attribute(window, "AXActivationPoint"))
    out["activationPoint"] = pointWire(activationPoint)
    out["activationPointInside"] = any(activationPoint.map { windowFrame.contains($0) })
    let arm: CGPoint
    if mode == "first-native" {
      var chosen: CGPoint? = nil
      var scanned: [[String: Any]] = []
      var xs: [CGFloat] = []
      var cx = windowFrame.minX + windowFrame.width * 0.55
      while cx < windowFrame.maxX - 50 { xs.append(cx); cx += 24 }
      for px in xs {
        let candidate = CGPoint(x: px.rounded(), y: windowFrame.minY + 12)
        let hit = hitTest(application: pid, at: candidate)
        let hitRole = hit.flatMap { role($0) }
        let actions = hit.flatMap { establishedActionNames(of: $0) } ?? []
        let web = hit.map { inWebArea($0) } ?? true
        scanned.append(["x": candidate.x, "role": any(hitRole), "actions": actions, "inWebArea": web])
        if let hitRole, inertRoles.contains(hitRole), !actions.contains("AXPress"), !web { chosen = candidate; break }
        if scanned.count >= 12 { break }
      }
      out["nativeScan"] = scanned
      out["nativeChosenByScan"] = chosen != nil
      arm = chosen ?? CGPoint(x: (windowFrame.minX + windowFrame.width * 0.6).rounded(), y: windowFrame.minY + 12)
    } else {
      arm = activationPoint ?? CGPoint(x: windowFrame.minX - 24, y: windowFrame.midY)
      out["armFallback"] = activationPoint == nil
    }
    out["armPoint"] = pointWire(arm)
    out["armHit"] = describe(hitTest(application: pid, at: arm))
    out["pageHit"] = describe(hitTest(application: pid, at: page))

    let userApp = prepare(AXUIElementCreateApplication(user))
    let userWindow = elementAttribute(userApp, kAXFocusedWindowAttribute)
    let userWindowID = userWindow.flatMap { windowNumber(of: $0, pid: user, frame: frame(of: $0)) }
    out["userWindowID"] = any(userWindowID.map(Int.init))
    out["targetAboveUserBefore"] = any(windowID.flatMap { w in userWindowID.map { windowIsInFront(w, of: $0) } })

    var held = false
    var heldAt = 0.0, releasedAt = 0.0
    let connection = mainConnection?()
    if guarded, let connection, let disable = disableUpdate, reenableUpdate != nil {
      _ = disable(connection)
      held = true
      heldAt = unixMs()
    }
    let release = {
      if held, let connection, let reenable = reenableUpdate { _ = reenable(connection); held = false; releasedAt = unixMs() }
    }
    let subtype1At = unixMs()
    out["subtype1Posted"] = postSubtype(NSEvent.EventSubtype.applicationActivated.rawValue, windowID: windowID, pid: pid)
    let armEvents = clickEvents(ClickTarget(point: arm, windowFrame: windowFrame, windowID: windowID, pid: pid), button: .left, count: 1, flags: [])
    post(armEvents, pid)
    let armAt = unixMs()
    let pageEvents = clickEvents(ClickTarget(point: page, windowFrame: windowFrame, windowID: windowID, pid: pid), button: .left, count: 1, flags: [])
    post(pageEvents, pid)
    let pageAt = unixMs()
    out["events"] = ["subtype1At": subtype1At, "armAt": armAt, "armEvents": armEvents.count, "pageAt": pageAt, "pageEvents": pageEvents.count]

    var guardRecord: [String: Any] = [:]
    if guarded {
      var frontRestores = 0, raises = 0, samples = 0
      var firstFrontLossMs: Double? = nil, firstAboveMs: Double? = nil
      var fronts: [Int] = []
      let end = pageAt + 400
      while unixMs() < end {
        samples += 1
        let front = frontPid()
        if let front, !fronts.contains(Int(front)) { fronts.append(Int(front)) }
        if let front, front != user {
          if firstFrontLossMs == nil { firstFrontLossMs = unixMs() - pageAt }
          if NSRunningApplication(processIdentifier: user)?.activate(options: []) == true { frontRestores += 1 }
        }
        if let windowID, let userWindowID, let userWindow, windowIsInFront(windowID, of: userWindowID) {
          if firstAboveMs == nil { firstAboveMs = unixMs() - pageAt }
          _ = gatedPerform(userWindow, kAXRaiseAction)
          raises += 1
        }
        if held, unixMs() - (heldAt > 0 ? heldAt : subtype1At) >= 300 { release() }
        usleep(2_000)
      }
      release()
      guardRecord = ["samples": samples, "frontRestores": frontRestores, "raises": raises, "firstFrontLossMs": any(firstFrontLossMs),
                     "firstAboveMs": any(firstAboveMs), "fronts": fronts, "heldAt": heldAt, "releasedAt": releasedAt]
    } else {
      usleep(100_000)
    }
    let frontBeforeDeactivate = frontPid()
    let deactivate = frontBeforeDeactivate != pid
    if deactivate { _ = postSubtype(NSEvent.EventSubtype.applicationDeactivated.rawValue, windowID: windowID, pid: pid) }
    guardRecord["subtype2"] = deactivate
    guardRecord["doneAt"] = unixMs()
    out["guard"] = guardRecord
    out["frontAtEnd"] = any(frontPid().map(Int.init))
    out["targetAboveUserAtEnd"] = any(windowID.flatMap { w in userWindowID.map { windowIsInFront(w, of: $0) } })
    out["doneAt"] = unixMs()
    return Probe.emit(out, status: 0)
  }

  /// The second pass (#654 2b: React, roles and the fresh-AX bound). `--target-id <DOM id>`: press only the element of
  /// that AXDOMIdentifier or a descendant on the hit's walk (never an ancestor), and record every node of the walk to the
  /// AXWebArea with whether it advertises AXPress. `--delay <ms>`: the fresh-AX ladder: the enablement written first,
  /// then exactly this long, then one hit-test and the press (no wait for the tree). `--until-advertised on`: after the
  /// write, poll every 20 ms until the target advertises AXPress (up to 6 s), then press at once.
  static func axpress(app: AXUIElement, pid: pid_t, page: CGPoint, options: [String: String], out given: [String: Any]) -> Int32 {
    var out = given
    let targetID = options["target-id"]
    let delay = options["delay"].flatMap(Double.init)
    let untilAdvertised = options["until-advertised"] == "on"
    let enabledAt = unixMs()
    out["enabledAt"] = enabledAt
    out["euiWrite"] = Int(gatedWrite(app, "AXEnhancedUserInterface", kCFBooleanTrue).rawValue)
    out["manualWrite"] = Int(gatedWrite(app, "AXManualAccessibility", kCFBooleanTrue).rawValue)
    if let delay {
      let left = delay - (unixMs() - enabledAt)
      if left > 0 { usleep(UInt32(left * 1000)) }
    }

    struct Walk { var nodes: [[String: Any]] = []; var press: AXUIElement? = nil; var pressDepth = -1; var targetSeen = false; var ancestorPress: [String: Any]? = nil }
    func walk(_ hit: AXUIElement) -> Walk {
      var w = Walk()
      var node: AXUIElement? = hit
      var depth = 0
      while let current = node, depth < 40 {
        let r = role(current) ?? "?"
        let id = attribute(current, "AXDOMIdentifier") as? String
        let presses = (establishedActionNames(of: current) ?? []).contains("AXPress")
        w.nodes.append(["role": r, "id": any(id), "press": presses])
        if r == "AXWebArea" { break }
        if let targetID {
          if presses, w.press == nil, !w.targetSeen { w.press = current; w.pressDepth = depth }
          if id == targetID { w.targetSeen = true }
          else if w.targetSeen, presses, w.ancestorPress == nil { w.ancestorPress = ["role": r, "id": any(id), "depth": depth] }
        } else if presses, w.press == nil { w.press = current; w.pressDepth = depth; break }
        node = elementAttribute(current, kAXParentAttribute)
        depth += 1
      }
      if targetID != nil, !w.targetSeen { w.press = nil }
      return w
    }

    var hit: AXUIElement? = nil
    var found = Walk()
    let waitStart = unixMs()
    if delay != nil {
      hit = hitTest(application: pid, at: page)
      if let h = hit { found = walk(h) }
    } else {
      while unixMs() - waitStart < 6_000 {
        if let h = hitTest(application: pid, at: page), inWebArea(h), role(h) != "AXWebArea" {
          hit = h
          found = walk(h)
          if !untilAdvertised || found.press != nil { break }
        }
        usleep(untilAdvertised ? 20_000 : 100_000)
      }
    }
    out["readyMs"] = unixMs() - enabledAt
    out["waitedMs"] = unixMs() - waitStart
    out["pageHit"] = describe(hit)
    out["walk"] = found.nodes
    out["targetSeen"] = found.targetSeen
    out["advertised"] = found.press != nil
    out["ancestorPress"] = any(found.ancestorPress)
    guard let target = found.press else {
      out["error"] = hit == nil ? "no hit at the point" : (targetID != nil && !found.targetSeen) ? "the target was not on the hit's walk" : "nothing at or below the target advertises AXPress"
      out["doneAt"] = unixMs()
      return Probe.emit(out, status: 5)
    }
    out["pressed"] = describe(target)
    out["pressedId"] = any(attribute(target, "AXDOMIdentifier") as? String)
    out["pressedDepth"] = found.pressDepth
    let pressAt = unixMs()
    let error = gatedPerform(target, kAXPressAction)
    out["events"] = ["pressAt": pressAt, "pressDoneAt": unixMs()]
    out["pressMsAfterEnable"] = pressAt - enabledAt
    out["axError"] = Int(error.rawValue)
    usleep(100_000)
    out["frontAtEnd"] = any(frontPid().map(Int.init))
    out["doneAt"] = unixMs()
    return Probe.emit(out, status: 0)
  }
}
