import AppKit
import ApplicationServices
import Foundation

// #654 phase 2(a), spike only (branch probe/654-activation-failed, never for merge): `--probe actfail`, one plain left
// click into a background app by route 3 as shared mode takes it (the engine's own FakeActivation: a pointer holder that
// defers its inert click, its hold kept through delivery), and, when the guard fails, an unwind and route 4's automatic
// bring-forward (the engine's own ForegroundAssist), each event time in Unix ms so the harness lines them up with the
// fixture's event log and the window-order sampler (scripts/probe-654/actfail-hosted.mjs).
//
//   --probe actfail --pid <n> --x <global x> --y <global y> --unwind today|no-pair|none [--route4 on|off]
//                   [--third <pid>] [--control route3|route4]
//
//   --unwind today    route 3's own unwind (`deactivate()`: the kept inert pair when the arm is still set, then subtype 2)
//            no-pair  subtype 2 alone, the arm left set (the kept inert pair never posted)
//            none     nothing: the app keeps believing it is active
//   --route4 on       then route 4 with reason autoForeground (#655's idle checks, the restore), the click posted in front
//   --third <pid>     the guard's first sample is preceded by a real activation of that app (the "another app came to
//                     the front" failure, as a person's own switch makes it)
//   --control route3  no failure expected: the activation, then the click through the arm (`postAction`), then the release
//   --control route4  no route 3 at all: route 4 alone
//
// The probe runs no main run loop, so NSWorkspace's frontmost application is never updated in it (run 48226475360: the
// guard and route 4 read the front as it was at launch). Every front reading here, the engine's seams included, is the
// Process Manager's instead.
enum ActFailSpike {
  private typealias GetFrontProcess = @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>) -> Int16
  private typealias GetProcessPID = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafeMutablePointer<pid_t>) -> Int32
  private static let getFrontProcess: GetFrontProcess? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetFrontProcess").map { unsafeBitCast($0, to: GetFrontProcess.self) }
  private static let getProcessPID: GetProcessPID? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetProcessPID").map { unsafeBitCast($0, to: GetProcessPID.self) }
  static func frontPid() -> pid_t? {
    guard let getFrontProcess, let getProcessPID else { return nil }
    var psn = ProcessSerialNumber()
    var pid: pid_t = 0
    return getFrontProcess(&psn) == 0 && getProcessPID(&psn, &pid) == 0 && pid > 0 ? pid : nil
  }
  static func any<T>(_ value: T?) -> Any { value.map { $0 as Any } ?? NSNull() }
  static func unixMs() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }
  static func pointWire(_ p: CGPoint?) -> Any { any(p.map { ["x": $0.x, "y": $0.y] }) }

  static func postSubtype(_ subtype: Int16, windowID: CGWindowID?, pid: pid_t) -> Bool {
    guard let event = NSEvent.otherEvent(with: .appKitDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: 0xC0000), timestamp: 0,
                                         windowNumber: Int(windowID ?? 0), context: nil, subtype: subtype, data1: 0, data2: 0)?.cgEvent else { return false }
    event.timestamp = DispatchTime.now().uptimeNanoseconds
    gatedPost(event, pid)
    return true
  }

  static func kindWire(_ kind: ActivationClickKind?) -> Any { any(kind.map { String(describing: $0) }) }

  /// main's `windowIsInFront` before #654 phase 2(a): list order alone, every layer compared.
  static func windowIsInFrontAnyLayer(_ window: CGWindowID, of other: CGWindowID) -> Bool {
    guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return false }
    for info in list {
      guard let number = (info[kCGWindowNumber as String] as? Int).map({ CGWindowID($0) }) else { continue }
      if number == window { return true }
      if number == other { return false }
    }
    return false
  }

  static func run(_ arguments: [String]) -> Int32 {
    var options: [String: String] = [:]
    var i = 0
    while i + 1 < arguments.count {
      if arguments[i].hasPrefix("--") { options[String(arguments[i].dropFirst(2))] = arguments[i + 1] }
      i += 2
    }
    guard let pid = options["pid"].flatMap({ pid_t($0) }), let x = options["x"].flatMap(Double.init), let y = options["y"].flatMap(Double.init) else {
      return Probe.emit(["error": "usage: --probe actfail --pid <n> --x <x> --y <y> --unwind today|no-pair|none [--route4 on|off] [--third <pid>] [--control route3|route4]"], status: 64)
    }
    let unwind = options["unwind"] ?? "today"
    let control = options["control"]
    let route4 = options["route4"] == "on"
    let third = options["third"].flatMap { pid_t($0) }
    let clickPoint = CGPoint(x: x, y: y)
    var out: [String: Any] = ["unwind": unwind, "route4": route4, "control": any(control), "third": any(third.map(Int.init)),
                              "startedAt": unixMs(), "trusted": AXIsProcessTrusted(), "frontAtStart": any(frontPid().map(Int.init))]
    let app = prepare(AXUIElementCreateApplication(pid))
    var found: (AXUIElement, CGRect)?
    for candidate in elementList(attribute(app, kAXWindowsAttribute)) {
      let w = prepare(candidate)
      if let f = frame(of: w), f.contains(clickPoint) { found = (w, f); break }
    }
    guard let (window, windowFrame) = found else {
      out["error"] = "no window of the pid holds the point"
      return Probe.emit(out, status: 3)
    }
    let windowID = windowNumber(of: window, pid: pid, frame: windowFrame)
    out["windowFrame"] = ["x": windowFrame.minX, "y": windowFrame.minY, "width": windowFrame.width, "height": windowFrame.height]
    out["windowID"] = any(windowID.map(Int.init))
    out["activationPoint"] = pointWire(point(attribute(window, "AXActivationPoint")))
    let target = ClickTarget(point: clickPoint, windowFrame: windowFrame, windowID: windowID, pid: pid)
    var events: [String: Any] = [:]

    var system = ActivationSystem()
    system.frontmost = frontPid
    // --order legacy: main's window-order reading, which ignores window layers (the head before #654 phase 2(a)).
    if options["order"] == "legacy" { system.isInFront = windowIsInFrontAnyLayer }
    out["order"] = options["order"] ?? "layer"
    func runRoute4() {
      let foreground = ForegroundAssist(appPid: pid, app: "actfail fixture", reason: .autoForeground, system: system)
      var r4: [String: Any] = ["startedAt": unixMs()]
      do {
        try foreground.run { beforePosting in
          let made = clickEvents(target, button: .left, count: 1, flags: [])
          try beforePosting()
          r4["postedAt"] = unixMs()
          _ = postToProcess(made, pid: pid)
          r4["eventCount"] = made.count
        }
        r4["answer"] = "ok"
      } catch is AutoForegroundDeclined {
        r4["answer"] = "declined"
      } catch let error as EngineError {
        r4["answer"] = "error"
        r4["errorName"] = error.errorName
        r4["message"] = String(error.message.prefix(300))
      } catch {
        r4["answer"] = "error"
        r4["message"] = String(describing: error)
      }
      r4["doneAt"] = unixMs()
      r4["activated"] = foreground.activated
      r4["restored"] = any(foreground.restored)
      r4["keyWindowRestored"] = any(foreground.keyWindowRestored)
      r4["pressedWhileInFront"] = any(foreground.pressedWhileInFront)
      out["route4"] = r4
    }

    if control == "route4" {
      runRoute4()
      out["doneAt"] = unixMs()
      out["frontAtEnd"] = any(frontPid().map(Int.init))
      return Probe.emit(out, status: 0)
    }

    if let third {
      let sleep = system.sleep
      var fired = false
      system.sleep = { ms in
        if !fired {
          fired = true
          events["thirdAt"] = unixMs()
          events["thirdAnswered"] = NSRunningApplication(processIdentifier: third)?.activate(options: []) ?? false
          for _ in 0..<50 where frontPid() != third { usleep(2_000) }
          events["thirdFrontAt"] = frontPid() == third ? unixMs() : NSNull()
        }
        sleep(ms)
      }
    }
    let activation = FakeActivation(pid: pid, window: window, windowFrame: windowFrame, windowID: windowID, system: system)
    activation.defersArmClick = true
    activation.holdsThroughDelivery = true
    activation.holdsUntilOrderReadsBack = true
    let posts = ActivationPosts.current
    events["activateAt"] = unixMs()
    var failure: EngineError?
    do {
      try activation.activate()
    } catch let error as EngineError {
      failure = error
    } catch {
      out["activateThrew"] = String(describing: error)
    }
    events["guardDoneAt"] = unixMs()
    out["guardMs"] = any(activation.guardMs)
    out["activationClick"] = any(activation.click.map { String(describing: $0) })
    out["clickKindAtFailure"] = kindWire(activation.clickKind)
    out["activated"] = activation.activated
    out["postsAfterGuard"] = ["activations": posts.activations, "clicks": posts.clicks, "deactivations": posts.deactivations]
    if let failure {
      out["guard"] = ["errorName": failure.errorName, "message": String(failure.message.prefix(300))]
    } else {
      out["guard"] = "passed"
    }

    if failure == nil {
      // Route 3 delivered as shared mode does (Input.swift `deliverPointer`): the click through the arm inside the
      // delivery guard, the after-action watch, then the activation withdrawn.
      let made = clickEvents(target, button: .left, count: 1, flags: [])
      let watches = AfterActionWatches()
      events["clickAt"] = unixMs()
      var consumed = false
      do {
        let outcome = try activation.deliver(window: windowID, watches: watches, pointer: true, ranBy: activation) {
          consumed = activation.postAction(made) { _ = postToProcess(made, pid: pid) }
        }
        out["delivery"] = any(outcome?.wire)
      } catch {
        out["deliveryError"] = String(describing: error)
      }
      out["consumedArm"] = consumed
      activation.releaseOpenHold()
      events["releaseAt"] = unixMs()
      usleep(UInt32(deliveryRepairWindowMs * 1000) + 200_000)
      watches.cancel()
      out["afterActionRepairs"] = any(watches.wire)
      out["deactivated"] = activation.deactivate()
    } else {
      events["unwindAt"] = unixMs()
      switch unwind {
      case "today":
        out["deactivated"] = activation.deactivate()
      case "no-pair":
        if activation.activated, frontPid() != pid {
          out["deactivated"] = postSubtype(NSEvent.EventSubtype.applicationDeactivated.rawValue, windowID: windowID, pid: pid)
        } else {
          out["deactivated"] = "not due"
        }
      default:
        out["deactivated"] = "skipped"
      }
      events["unwindDoneAt"] = unixMs()
      out["clickKindAfterUnwind"] = kindWire(activation.clickKind)
      if route4 {
        usleep(50_000)
        runRoute4()
      }
    }
    out["posts"] = ["activations": posts.activations, "clicks": posts.clicks, "deactivations": posts.deactivations]
    out["events"] = events
    out["doneAt"] = unixMs()
    out["frontAtEnd"] = any(frontPid().map(Int.init))
    return Probe.emit(out, status: 0)
  }
}
