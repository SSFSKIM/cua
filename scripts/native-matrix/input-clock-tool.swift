// #695's side tool (scripts/native-matrix/input-clock-hosted.mjs, the ci-kit gates `input-clock-*`): a line server on
// stdin, one JSON answer per line on stdout, run as a child of the gate's job shell (which holds the runner image's
// Accessibility grant). Hosted runners only.
//
// Its sampler runs from the start on a thread of its own: every `SAMPLE_MS` it reads how long ago the last event of each
// type was, `CGEventSource.secondsSinceLastEventType`, on the HID system state and on the combined session state, for
// each CGEventType number 0 to `MAX_TYPE` and the any-type reading (~0, what the engine's watches read before #695), and
// keeps every movement of one: the type, the state and when the event was (uptime, answered as Unix ms). A reading that
// moves by `JITTER_MS` or less is the same event.
//
//   {"op":"events","from":<unix ms>,"to":<unix ms>}  the movements with an event time inside [from, to]
//   {"op":"stats"}                                    the sampler's samples and its read cost per sample (ms)
//   {"op":"post","kind":"key|chord|click|move|scroll|pid","afterMs":n,"x":n,"y":n,"count":n,"everyMs":n,"holdMs":n,"pid":n,"key":n,"keyCode":n,"strict":b}  the
//       person's input stood in for (`strict`, #697: by a strict timer, on time; else `asyncAfter`, which came 60 to 100 ms
//       late on the hosted runner):
//       posted at the HID event tap `afterMs` from now on a thread of its own, `count` times (1) `everyMs` apart (a key:
//       "x" down and up, or the virtual key `keyCode` (#701: 36, Return); a scroll (#701): one wheel line's worth of pixels
//       at x,y; a chord (#701): Command down, the virtual key `key` (50, the grave accent: ⌘`) down and up with
//       Command's flag, Command up, `holdMs` apart (20, 30, 30 by default); a click: a left down and up at x,y, which moves the cursor there; a move: the cursor
//       moved 40 pt right of x,y by mouse-moved events); answers at once. `pid`: no person's input, but another process's post, an
//       application-defined event posted to `pid` as `make postToPid` does, which brings the HID state's null event as
//       another session's request does, at a time the tool keeps
//   {"op":"posted"}                                   the posts made so far, each with its Unix ms (`at`, as it began; `end`, once
//       its last event went)
//   {"op":"make","what":"hidSource|sessionSource|privateSource|nilEvent|nsAppKit|nsMouse|postToPid","pid":n}  the object
//       made and dropped, nothing posted (`postToPid`: an application-defined event, which no app acts on, posted to `pid`
//       as the engine posts route 3's events): which of the engine's own calls brings the HID state's null event
//   {"op":"mark"}                                     now, on the clock the movements are answered on (Unix ms by this
//       tool's one reading of the offset: the job's wall clock drifts from it by tens of ms over a run)
//   {"op":"cursor"}                                   the cursor's location
//   {"op":"window","pid":n}                           the pid's largest on-screen layer-0 window's bounds and number
//   {"op":"windows","pid":n}                          every on-screen layer-0 window of the pid, front to back: number, bounds
//   {"op":"place","pid":n,"frame":[x,y,w,h]}          the pid's focused window moved and sized through accessibility
//   {"op":"activate","pid":n}                         the pid's app activated (NSRunningApplication, as the engine re-activates
//       the person's app): #701's rows make the fixture the app ⌘-Tab goes back to, then bring TextEdit back over it
//   {"op":"raise","pid":n,"at":{x,y}?}                the pid's focused window (or its window whose frame holds `at`) raised
//       through accessibility (AXRaise, which posts no event): the person's window put back over the fixture's before a
//       row, or the first of the person's two windows put back over the second (#697)
import AppKit
import ApplicationServices
import Foundation

guard ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" else { fputs("hosted runners only\n", stderr); exit(2) }
setvbuf(stdout, nil, _IOLBF, 0)

let MAX_TYPE: UInt32 = 40
let SAMPLE_MS: Double = 2
let JITTER_MS: Double = 1
func uptimeMs() -> Double { Double(clock_gettime_nsec_np(CLOCK_UPTIME_RAW)) / 1e6 }
let unixOffset: Double = {
  let a = uptimeMs(), unix = Date().timeIntervalSince1970 * 1000, b = uptimeMs()
  return unix - (a + b) / 2
}()
func emit(_ object: Any) {
  print(String(data: try! JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]), encoding: .utf8)!)
  fflush(stdout)
}
func r1(_ v: Double) -> Double { (v * 10).rounded() / 10 }

let types: [UInt32] = Array(0...MAX_TYPE) + [~0]
let eventTypes: [CGEventType] = types.map { CGEventType(rawValue: $0) ?? unsafeBitCast($0, to: CGEventType.self) }
let states: [(name: String, id: CGEventSourceStateID)] = [("hid", .hidSystemState), ("session", .combinedSessionState)]

struct Movement { let state: String; let type: Int64; let at: Double; let seen: Double; let previous: Double }
let lock = NSLock()
var movements: [Movement] = []
var samples = 0
var costs: [Double] = []

let sampler = Thread {
  var last: [String: Double] = [:]
  while true {
    let started = uptimeMs()
    for (name, id) in states {
      for (index, type) in eventTypes.enumerated() {
        let seconds = CGEventSource.secondsSinceLastEventType(id, eventType: type)
        let now = uptimeMs()
        guard seconds.isFinite, seconds >= 0, seconds < 1e7 else { continue }
        let at = now - seconds * 1000
        let key = "\(name):\(index)"
        if let previous = last[key] {
          if abs(at - previous) > JITTER_MS {
            let raw = types[index]
            lock.withLock { movements.append(Movement(state: name, type: raw == ~0 ? -1 : Int64(raw), at: at, seen: now, previous: previous)) }
            last[key] = at
          }
        } else {
          last[key] = at
        }
      }
    }
    let cost = uptimeMs() - started
    lock.withLock {
      samples += 1
      if costs.count < 20_000 { costs.append(cost) }
    }
    let wait = SAMPLE_MS - cost
    if wait > 0 { usleep(UInt32(wait * 1000)) }
  }
}
sampler.qualityOfService = .userInteractive
sampler.start()

func events(_ q: [String: Any]) -> [String: Any] {
  let from = (q["from"] as? NSNumber)?.doubleValue ?? 0, to = (q["to"] as? NSNumber)?.doubleValue ?? .infinity
  // `bySeen`: by when the sampler saw the movement, whatever time the clock gives the event.
  let bySeen = (q["bySeen"] as? Bool) ?? false
  let list = lock.withLock { movements }.filter { let t = (bySeen ? $0.seen : $0.at) + unixOffset; return t >= from && t <= to }
  return ["events": list.map { m -> [String: Any] in
    ["state": m.state, "type": m.type, "at": r1(m.at + unixOffset), "seenAfterMs": r1(m.seen - m.at), "previousAt": r1(m.previous + unixOffset)]
  }]
}

func stats() -> [String: Any] {
  let (count, sorted) = lock.withLock { (samples, costs.sorted()) }
  let q = { (p: Double) in sorted.isEmpty ? 0 : r1(sorted[min(sorted.count - 1, Int(p * Double(sorted.count)))]) }
  return ["samples": count, "costMs": ["p50": q(0.5), "p90": q(0.9), "max": sorted.last.map(r1) ?? 0], "types": types.count, "states": states.count]
}

var posts: [[String: Any]] = []
let postLock = NSLock()
let postQueue = DispatchQueue(label: "post", qos: .userInteractive)
/// Runs `work` `ms` from now by a strict one-shot dispatch timer with no leeway (#697's `strict` posts): `asyncAfter` in
/// this process, which has no UI, fired 60 to 100 ms late (run 49354860058), as the engine's hold timers did before #324
/// made them strict. #695's cells keep `asyncAfter`, which their timings were measured on (`popup-activate-post`'s lead).
var timers: [DispatchSourceTimer] = []
func strictly(after ms: Double, _ work: @escaping () -> Void) {
  let timer = DispatchSource.makeTimerSource(flags: .strict, queue: postQueue)
  timer.schedule(deadline: .now() + .microseconds(Int(max(0, ms) * 1000)), repeating: .never, leeway: .nanoseconds(0))
  timer.setEventHandler { [weak timer] in
    timer?.cancel()
    work()
  }
  postLock.withLock { timers.append(timer) }
  timer.resume()
}
func post(_ q: [String: Any]) -> [String: Any] {
  guard let kind = q["kind"] as? String, ["key", "chord", "click", "move", "scroll", "pid"].contains(kind) else { return ["error": "args"] }
  let keyCode = CGKeyCode((q["keyCode"] as? NSNumber)?.intValue ?? 7)  // kVK_ANSI_X
  let chordKey = CGKeyCode((q["key"] as? NSNumber)?.intValue ?? 50)  // kVK_ANSI_Grave
  let target = (q["pid"] as? NSNumber)?.int32Value
  if kind == "pid" && target == nil { return ["error": "args"] }
  let after = (q["afterMs"] as? NSNumber)?.doubleValue ?? 0
  let x = (q["x"] as? NSNumber)?.doubleValue ?? 0, y = (q["y"] as? NSNumber)?.doubleValue ?? 0
  let count = max(1, (q["count"] as? NSNumber)?.intValue ?? 1), every = (q["everyMs"] as? NSNumber)?.doubleValue ?? 0
  let hold = (q["holdMs"] as? NSNumber)?.doubleValue
  let strict = (q["strict"] as? Bool) ?? false
  let schedule: (Double, @escaping () -> Void) -> Void = strict ? { strictly(after: $0, $1) } : { ms, work in
    postQueue.asyncAfter(deadline: .now() + .microseconds(Int(max(0, ms) * 1000)), execute: work)
  }
  for i in 0..<count {
  schedule(after + Double(i) * every) {
    let source = CGEventSource(stateID: .hidSystemState)
    let at = Date().timeIntervalSince1970 * 1000
    switch kind {
    case "key":
      for down in [true, false] {
        CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: down)?.post(tap: .cghidEventTap)
        usleep(UInt32((hold ?? 30) * 1000))
      }
    case "chord":
      // Command's own flagsChanged, the key with Command's flag, Command released: ⌘` as a keyboard makes it.
      let command = CGEvent(keyboardEventSource: source, virtualKey: 55, keyDown: true)  // kVK_Command
      command?.type = .flagsChanged
      command?.flags = .maskCommand
      command?.post(tap: .cghidEventTap)
      usleep(UInt32((hold ?? 20) * 1000))
      for down in [true, false] {
        let key = CGEvent(keyboardEventSource: source, virtualKey: chordKey, keyDown: down)
        key?.flags = .maskCommand
        key?.post(tap: .cghidEventTap)
        usleep(UInt32((hold ?? 30) * 1000))
      }
      let release = CGEvent(keyboardEventSource: source, virtualKey: 55, keyDown: false)
      release?.type = .flagsChanged
      release?.flags = []
      release?.post(tap: .cghidEventTap)
    case "scroll":
      let wheel = CGEvent(scrollWheelEvent2Source: source, units: .pixel, wheelCount: 1, wheel1: -12, wheel2: 0, wheel3: 0)
      wheel?.location = CGPoint(x: x, y: y)
      wheel?.post(tap: .cghidEventTap)
    case "click":
      let point = CGPoint(x: x, y: y)
      for type in [CGEventType.leftMouseDown, .leftMouseUp] {
        CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
        usleep(UInt32((hold ?? 40) * 1000))
      }
    case "pid":
      NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil,
                         subtype: 0, data1: 0, data2: 0)?.cgEvent?.postToPid(target!)
    default:
      for dx in [20.0, 40.0] {
        CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x + dx, y: y), mouseButton: .left)?.post(tap: .cghidEventTap)
        usleep(20_000)
      }
    }
    // `end`: once its last event went (#701: a ⌘-Tab judged before the click's events must be over by then).
    let end = Date().timeIntervalSince1970 * 1000
    postLock.withLock { posts.append(["kind": kind, "at": r1(at), "end": r1(end)]) }
  }
  }
  return ["scheduled": kind, "afterMs": after, "count": count]
}

func make(_ q: [String: Any]) -> [String: Any] {
  let at = Date().timeIntervalSince1970 * 1000
  var made = false
  switch q["what"] as? String {
  case "hidSource": made = CGEventSource(stateID: .hidSystemState) != nil
  case "sessionSource": made = CGEventSource(stateID: .combinedSessionState) != nil
  case "privateSource": made = CGEventSource(stateID: .privateState) != nil
  case "nilEvent": made = CGEvent(source: nil) != nil
  case "nsAppKit":
    made = NSEvent.otherEvent(with: .appKitDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: 0xC0000), timestamp: 0,
                              windowNumber: 0, context: nil, subtype: 1, data1: 0, data2: 0)?.cgEvent != nil
  case "postToPid":
    guard let pid = (q["pid"] as? NSNumber)?.int32Value,
          let event = NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil,
                                         subtype: 0, data1: 0, data2: 0)?.cgEvent else { return ["error": "args"] }
    event.postToPid(pid)
    made = true
  case "nsMouse":
    made = NSEvent.mouseEvent(with: .leftMouseDown, location: CGPoint(x: 500, y: 500), modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil,
                              eventNumber: 1, clickCount: 1, pressure: 1)?.cgEvent != nil
  default: return ["error": "args"]
  }
  return ["made": made, "at": r1(at)]
}

func cursor() -> [String: Any] {
  guard let p = CGEvent(source: nil)?.location else { return ["error": "no event"] }
  return ["x": r1(p.x), "y": r1(p.y)]
}

func windowOf(_ q: [String: Any]) -> [String: Any] {
  guard let pid = (q["pid"] as? NSNumber)?.int32Value else { return ["error": "args"] }
  let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
  var best: (area: Double, bounds: [String: Double], number: Int)?
  for info in list where (info[kCGWindowOwnerPID as String] as? Int).map(Int32.init) == pid && (info[kCGWindowLayer as String] as? Int) == 0 {
    guard let b = info[kCGWindowBounds as String] as? [String: Double], let n = info[kCGWindowNumber as String] as? Int else { continue }
    let area = (b["Width"] ?? 0) * (b["Height"] ?? 0)
    if area > (best?.area ?? 0) { best = (area, ["x": b["X"] ?? 0, "y": b["Y"] ?? 0, "width": b["Width"] ?? 0, "height": b["Height"] ?? 0], n) }
  }
  guard let best else { return ["error": "no window"] }
  return ["bounds": best.bounds, "number": best.number]
}

func windowsOf(_ q: [String: Any]) -> [String: Any] {
  guard let pid = (q["pid"] as? NSNumber)?.int32Value else { return ["error": "args"] }
  let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
  return ["windows": list.compactMap { info -> [String: Any]? in
    guard (info[kCGWindowOwnerPID as String] as? Int).map(Int32.init) == pid, (info[kCGWindowLayer as String] as? Int) == 0,
          let b = info[kCGWindowBounds as String] as? [String: Double], let n = info[kCGWindowNumber as String] as? Int else { return nil }
    return ["number": n, "bounds": ["x": b["X"] ?? 0, "y": b["Y"] ?? 0, "width": b["Width"] ?? 0, "height": b["Height"] ?? 0]]
  }]
}

/// The pid's window whose accessibility frame holds `at` (global, top-left).
func windowAt(_ pid: pid_t, _ at: CGPoint) -> AXUIElement? {
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 2)
  var value: CFTypeRef?
  guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &value) == .success, let windows = value as? [AXUIElement] else { return nil }
  return windows.first { window in
    var position: CFTypeRef?, size: CFTypeRef?
    guard AXUIElementCopyAttributeValue(window, kAXPositionAttribute as CFString, &position) == .success,
          AXUIElementCopyAttributeValue(window, kAXSizeAttribute as CFString, &size) == .success else { return false }
    var p = CGPoint.zero, s = CGSize.zero
    guard AXValueGetValue(position as! AXValue, .cgPoint, &p), AXValueGetValue(size as! AXValue, .cgSize, &s) else { return false }
    return CGRect(origin: p, size: s).contains(at)
  }
}

func focusedWindow(_ pid: pid_t) -> AXUIElement? {
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 2)
  var value: CFTypeRef?
  guard AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute as CFString, &value) == .success, let value,
        CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
  return (value as! AXUIElement)
}

func raise(_ q: [String: Any]) -> [String: Any] {
  guard let pid = (q["pid"] as? NSNumber)?.int32Value else { return ["error": "args"] }
  let at = (q["at"] as? [String: Any]).flatMap { a -> CGPoint? in
    guard let x = (a["x"] as? NSNumber)?.doubleValue, let y = (a["y"] as? NSNumber)?.doubleValue else { return nil }
    return CGPoint(x: x, y: y)
  }
  guard let window = at.map({ windowAt(pid, $0) }) ?? focusedWindow(pid) else { return ["error": "no such window"] }
  let raised = AXUIElementPerformAction(window, kAXRaiseAction as CFString).rawValue
  // A window chosen by its point is made the app's main window too, so it is the focused one the engine's guard keeps.
  guard at != nil else { return ["raised": raised] }
  return ["raised": raised, "main": AXUIElementSetAttributeValue(window, kAXMainAttribute as CFString, kCFBooleanTrue).rawValue]
}

func activate(_ q: [String: Any]) -> [String: Any] {
  guard let pid = (q["pid"] as? NSNumber)?.int32Value, let app = NSRunningApplication(processIdentifier: pid) else { return ["error": "args"] }
  return ["activated": app.activate(options: [])]
}

func place(_ q: [String: Any]) -> [String: Any] {
  guard let pid = (q["pid"] as? NSNumber)?.int32Value, let f = q["frame"] as? [Double], f.count == 4 else { return ["error": "args"] }
  guard let window = focusedWindow(pid) else { return ["error": "no focused window"] }
  var point = CGPoint(x: f[0], y: f[1]), size = CGSize(width: f[2], height: f[3])
  let moved = AXValueCreate(.cgPoint, &point).map { AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, $0).rawValue } ?? -1
  let sized = AXValueCreate(.cgSize, &size).map { AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, $0).rawValue } ?? -1
  return ["moved": moved, "sized": sized]
}

while let line = readLine() {
  guard let data = line.data(using: .utf8), let q = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { emit(["error": "bad request"]); continue }
  switch q["op"] as? String {
  case "events": emit(events(q))
  case "stats": emit(stats())
  case "post": emit(post(q))
  case "posted": emit(["posts": postLock.withLock { posts }])
  case "make": emit(make(q))
  case "mark": emit(["at": r1(uptimeMs() + unixOffset)])
  case "cursor": emit(cursor())
  case "window": emit(windowOf(q))
  case "windows": emit(windowsOf(q))
  case "place": emit(place(q))
  case "raise": emit(raise(q))
  case "activate": emit(activate(q))
  default: emit(["error": "unknown op"])
  }
}
