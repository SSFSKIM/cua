import ApplicationServices
import Foundation

// `cua-engine --probe page-watch` (#654 phase 2(b), probe/654-transition-watch only; the dispatch-only gate
// `probe-654-transition-watch`, scripts/native-matrix/transition-watch-hosted.mjs): a resident probe for one Chromium or
// Electron process that asks whether the page press's 250 ms watch can be armed only where the risk lives. It keeps an
// AXObserver on the application element (every notification name below that the app accepts) on its own thread's run
// loop, timestamps each notification as it arrives, and takes press commands from the harness's loopback server:
//
//   --probe page-watch --pid <n> --server <http://127.0.0.1:port/> --app <label>
//
// GET <server>probe/next?app=<label> answers a command: {op: "press", seq, x, y, trigger?, delay?, preListMs?, postMs?}
// or {op: "quit"}. A press: the trigger GET (when given) and the delay from its answer, as `--probe page-press` takes
// them; one hit-test and the page press's own choice (`pagePressTarget`, as a coordinate click makes it); the chosen
// node's web area and the node itself registered on the observer too; a snapshot of the node's ancestors to the web
// area, its descendants and its siblings; the AXPress with NO watch; then `postMs` waited and every notification from
// `preListMs` before the hit (or the trigger) to `postMs` after the press posted to <server>probe/result, each with its
// time relative to the press and its relation to the pressed node (self, a descendant, a sibling, an ancestor below the
// web area, the web area, above it, or other), plus counts of what arrived in the 2 s and 500 ms before the hit (what
// a "the page changed within N" arm would have seen).
//
// Compiled only into the gate's test bundle (`CUA_PAGE_PRESS_PROBE`): it presses in any pid with no forbidden-app check.
#if CUA_PAGE_PRESS_PROBE

/// The notifications asked for; the ones the application refuses are reported (`refused`).
private let pageWatchNames = [
  "AXUIElementDestroyed", "AXCreated", "AXLayoutChanged", "AXLayoutComplete", "AXLoadComplete", "AXFocusedUIElementChanged",
  "AXChildrenChanged", "AXValueChanged", "AXSelectedChildrenChanged", "AXRowCountChanged", "AXElementBusyChanged",
  "AXLiveRegionChanged", "AXLiveRegionCreated", "AXWindowCreated", "AXFocusedWindowChanged", "AXMainWindowChanged",
  "AXTitleChanged", "AXSelectedTextChanged", "AXInvalidStatusChanged", "AXExpandedChanged", "AXRowExpanded",
  "AXRowCollapsed", "AXMenuOpened", "AXResized", "AXMoved", "AXSelectedRowsChanged", "AXAutocorrectionOccurred",
]
/// What the per-press registrations (the web area, the pressed node) ask for.
private let pageWatchNearNames = ["AXUIElementDestroyed", "AXLayoutChanged", "AXChildrenChanged", "AXLoadComplete", "AXValueChanged"]

private func nullable(_ value: Any?) -> Any { value ?? NSNull() }

private func unixMs() -> Double { (Date().timeIntervalSince1970 * 10_000).rounded() / 10 }

private struct WatchedEvent {
  let t: Double
  let name: String
  let on: String
  let element: AXUIElement
}

private final class WatchRecorder: @unchecked Sendable {
  let lock = NSLock()
  var events: [WatchedEvent] = []
  func record(_ event: WatchedEvent) {
    lock.lock()
    events.append(event)
    if events.count > 60_000 { events.removeFirst(20_000) }
    lock.unlock()
  }
  func since(_ t: Double) -> [WatchedEvent] {
    lock.lock()
    defer { lock.unlock() }
    return events.filter { $0.t >= t }
  }
  func prune(before t: Double) {
    lock.lock()
    events.removeAll { $0.t < t }
    lock.unlock()
  }
}

private final class HTTPAnswer: @unchecked Sendable {
  private let lock = NSLock()
  private var value: (Data, Int)?
  func set(_ v: (Data, Int)) { lock.lock(); value = v; lock.unlock() }
  func get() -> (Data, Int)? { lock.lock(); defer { lock.unlock() }; return value }
}

/// An AXObserver handed to the run-loop thread.
private struct ObserverHandle: @unchecked Sendable { let observer: AXObserver }

private final class WatchTag {
  let recorder: WatchRecorder
  let on: String
  init(_ recorder: WatchRecorder, _ on: String) { self.recorder = recorder; self.on = on }
}

private let pageWatchCallback: AXObserverCallback = { _, element, name, refcon in
  guard let refcon else { return }
  let tag = Unmanaged<WatchTag>.fromOpaque(refcon).takeUnretainedValue()
  tag.recorder.record(WatchedEvent(t: unixMs(), name: name as String, on: tag.on, element: element))
}

enum PageWatchProbe {
  static func run(_ arguments: [String]) -> Int32 {
    var options: [String: String] = [:]
    var i = 0
    while i + 1 < arguments.count {
      if arguments[i].hasPrefix("--") { options[String(arguments[i].dropFirst(2))] = arguments[i + 1] }
      i += 2
    }
    guard let pid = options["pid"].flatMap({ pid_t($0) }), let server = options["server"].flatMap(URL.init(string:)), server.host == "127.0.0.1",
          let label = options["app"] else {
      return Probe.emit(["error": "usage: --probe page-watch --pid <n> --server <http://127.0.0.1:port/> --app <label>"], status: 64)
    }
    let recorder = WatchRecorder()
    let appTag = Unmanaged.passRetained(WatchTag(recorder, "app")).toOpaque()
    let webTag = Unmanaged.passRetained(WatchTag(recorder, "web")).toOpaque()
    let elTag = Unmanaged.passRetained(WatchTag(recorder, "el")).toOpaque()
    var made: AXObserver?
    guard AXObserverCreate(pid, pageWatchCallback, &made) == .success, let observer = made else {
      return Probe.emit(["error": "AXObserverCreate failed", "trusted": AXIsProcessTrusted()], status: 5)
    }
    let ready = DispatchSemaphore(value: 0)
    let handle = ObserverHandle(observer: observer)
    let loop = Thread {
      CFRunLoopAddSource(CFRunLoopGetCurrent(), AXObserverGetRunLoopSource(handle.observer), .defaultMode)
      ready.signal()
      while true { CFRunLoopRunInMode(.defaultMode, 3600, false) }
    }
    loop.start()
    ready.wait()
    let app = prepare(AXUIElementCreateApplication(pid))
    var accepted: [String] = [], refused: [String: Int] = [:]
    for name in pageWatchNames {
      let error = AXObserverAddNotification(observer, app, name as CFString, appTag)
      if error == .success { accepted.append(name) } else { refused[name] = Int(error.rawValue) }
    }
    let base = server.absoluteString.hasSuffix("/") ? server.absoluteString : server.absoluteString + "/"
    let appQuery = label.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? label
    _ = http(URL(string: "\(base)probe/hello?app=\(appQuery)")!, body: ["pid": Int(pid), "accepted": accepted, "refused": refused, "trusted": AXIsProcessTrusted()],
             timeout: 10)
    var webRegistered: AXUIElement?
    while true {
      guard let answer = http(URL(string: "\(base)probe/next?app=\(appQuery)")!, body: nil, timeout: 600), answer.1 == 200,
            let command = (try? JSONSerialization.jsonObject(with: answer.0)) as? [String: Any] else {
        usleep(200_000)
        continue
      }
      if command["op"] as? String == "quit" { break }
      guard command["op"] as? String == "press" else { continue }
      var out = press(command, pid: pid, recorder: recorder, observer: observer, webTag: webTag, elTag: elTag, webRegistered: &webRegistered)
      out["seq"] = nullable(command["seq"])
      _ = http(URL(string: "\(base)probe/result?app=\(appQuery)")!, body: out, timeout: 30)
      recorder.prune(before: unixMs() - 6_000)
    }
    return Probe.emit(["quit": true], status: 0)
  }

  /// One GET (no body) or POST of JSON, synchronous; nil on a transport failure.
  private static func http(_ url: URL, body: Any?, timeout: TimeInterval) -> (Data, Int)? {
    var request = URLRequest(url: url, timeoutInterval: timeout)
    if let body {
      request.httpMethod = "POST"
      request.httpBody = try? JSONSerialization.data(withJSONObject: body)
      request.setValue("application/json", forHTTPHeaderField: "content-type")
    }
    let done = DispatchSemaphore(value: 0)
    let box = HTTPAnswer()
    URLSession.shared.dataTask(with: request) { data, response, _ in
      if let response = response as? HTTPURLResponse { box.set((data ?? Data(), response.statusCode)) }
      done.signal()
    }.resume()
    _ = done.wait(timeout: .now() + timeout + 5)
    return box.get()
  }

  private static func press(_ command: [String: Any], pid: pid_t, recorder: WatchRecorder, observer: AXObserver, webTag: UnsafeMutableRawPointer,
                            elTag: UnsafeMutableRawPointer, webRegistered: inout AXUIElement?) -> [String: Any] {
    var out: [String: Any] = [:]
    guard let x = (command["x"] as? NSNumber)?.doubleValue, let y = (command["y"] as? NSNumber)?.doubleValue else { return ["error": "no point"] }
    let preListMs = (command["preListMs"] as? NSNumber)?.doubleValue ?? 300
    let postMs = (command["postMs"] as? NSNumber)?.doubleValue ?? 300
    var from = unixMs()
    var listFrom: Double? = nil
    if let trigger = command["trigger"] as? String, let url = URL(string: trigger), url.host == "127.0.0.1" {
      out["triggerSentAt"] = unixMs()
      listFrom = unixMs() - preListMs
      let answer = http(url, body: nil, timeout: 5)
      from = unixMs()
      out["triggeredAt"] = from
      out["triggerStatus"] = answer?.1 ?? -1
    }
    if let delay = (command["delay"] as? NSNumber)?.doubleValue {
      let left = delay - (unixMs() - from)
      if left > 0 { usleep(UInt32(left * 1000)) }
    }
    let hitAt = unixMs()
    out["hitAt"] = hitAt
    let before = recorder.since(hitAt - 2_000).filter { $0.t < hitAt }
    out["pre2000"] = counts(before)
    out["pre500"] = counts(before.filter { $0.t >= hitAt - 500 })
    guard let hit = hitTest(application: pid, at: CGPoint(x: x, y: y)) else {
      out["error"] = "no hit"
      return out
    }
    var walk: [String] = []
    let decision = pagePressTarget(hit, coordinate: true, reads: .live, walk: &walk)
    out["walk"] = walk.joined(separator: ">")
    out["decidedAt"] = unixMs()
    guard case .success(let target) = decision else {
      if case .failure(let why) = decision { out["declined"] = why.rawValue }
      return out
    }
    out["target"] = ["role": target.role, "id": (attribute(target.element, "AXDOMIdentifier") as? String) ?? NSNull(), "climbed": target.climbed]
    // The node's surroundings, for each notification's relation.
    var ancestors: [AXUIElement] = [], above: [AXUIElement] = []
    var node = elementAttribute(target.element, kAXParentAttribute)
    let parent: AXUIElement? = node
    var pastWeb = false
    for _ in 0..<60 {
      guard let current = node else { break }
      if CFEqual(current, target.webArea) { pastWeb = true } else if pastWeb { above.append(current) } else { ancestors.append(current) }
      node = elementAttribute(current, kAXParentAttribute)
    }
    var descendants: [AXUIElement] = []
    var queue = [target.element]
    while !queue.isEmpty, descendants.count < 120 {
      let next = queue.removeFirst()
      let kids = elementList(attribute(next, kAXChildrenAttribute)).map(prepare)
      descendants.append(contentsOf: kids)
      queue.append(contentsOf: kids)
    }
    let siblings = parent.map { elementList(attribute($0, kAXChildrenAttribute)).filter { !CFEqual($0, target.element) } } ?? []
    out["snapshot"] = ["ancestors": ancestors.count, "above": above.count, "descendants": descendants.count, "siblings": siblings.count]
    // The web area and the node registered too (the per-element delivery, in case the app element's misses any).
    if webRegistered.map({ !CFEqual($0, target.webArea) }) ?? true {
      if let old = webRegistered { for name in pageWatchNearNames { AXObserverRemoveNotification(observer, old, name as CFString) } }
      for name in pageWatchNearNames { AXObserverAddNotification(observer, target.webArea, name as CFString, webTag) }
      webRegistered = target.webArea
    }
    for name in pageWatchNearNames { AXObserverAddNotification(observer, target.element, name as CFString, elTag) }
    out["snapshotAt"] = unixMs()
    let pressAt = unixMs()
    out["pressAt"] = pressAt
    out["axError"] = Int(gatedPerform(target.element, kAXPressAction).rawValue)
    let pressDoneAt = unixMs()
    out["pressDoneAt"] = pressDoneAt
    // The watch's own reads, every `sampleMs` from the press's end to `postMs` (the first time each changed): the element
    // gone, and the web area gone, not loaded or busy (`pagePressHeld`'s conditions), so any watch length can be judged.
    let sampleMs = (command["sampleMs"] as? NSNumber)?.doubleValue ?? 0
    if sampleMs > 0 {
      let reads = PagePressReads<AXUIElement>.live
      var samples = 0
      while unixMs() - pressDoneAt < postMs {
        let at = unixMs() - pressDoneAt
        samples += 1
        if out["goneMs"] == nil, reads.role(target.element) == nil { out["goneMs"] = at }
        if out["docMs"] == nil, reads.role(target.webArea) != "AXWebArea" || reads.loaded(target.webArea) != true || reads.busy(target.webArea) == true {
          out["docMs"] = at
        }
        let left = sampleMs - (unixMs() - pressDoneAt - at)
        if left > 0 { usleep(UInt32(left * 1000)) }
      }
      out["samples"] = samples
    } else {
      usleep(UInt32(postMs * 1000))
    }
    // The web area's state after the wait (as the watch reads it).
    out["after"] = ["element": nullable(attribute(target.element, kAXRoleAttribute) as? String),
                    "web": nullable(attribute(target.webArea, kAXRoleAttribute) as? String),
                    "loaded": nullable((attribute(target.webArea, "AXLoaded") as? NSNumber)?.boolValue),
                    "busy": nullable((attribute(target.webArea, "AXElementBusy") as? NSNumber)?.boolValue)]
    for name in pageWatchNearNames { AXObserverRemoveNotification(observer, target.element, name as CFString) }
    let relation: (AXUIElement) -> String = { element in
      if CFEqual(element, target.element) { return "self" }
      if descendants.contains(where: { CFEqual($0, element) }) { return "desc" }
      if siblings.contains(where: { CFEqual($0, element) }) { return "sib" }
      if ancestors.contains(where: { CFEqual($0, element) }) { return "anc" }
      if CFEqual(element, target.webArea) { return "web" }
      if above.contains(where: { CFEqual($0, element) }) { return "up" }
      return "other"
    }
    let window = recorder.since(listFrom ?? (hitAt - preListMs)).filter { $0.t <= pressDoneAt + postMs }
    var listed: [[String: Any]] = []
    var tally: [String: [String: Any]] = [:]
    var described = 0
    for event in window {
      let rel = relation(event.element)
      let key = "\(event.name)|\(event.on)|\(rel)"
      var entry = tally[key] ?? ["n": 0, "first": event.t - pressAt, "last": event.t - pressAt]
      entry["n"] = (entry["n"] as! Int) + 1
      entry["last"] = event.t - pressAt
      tally[key] = entry
      // Each near one listed; the rest only counted, but the first few of each kind listed with their role.
      if listed.count < 160, rel != "other" || (tally[key]!["n"] as! Int) <= 3 {
        var row: [String: Any] = ["t": event.t - pressAt, "n": event.name, "on": event.on, "rel": rel]
        if rel == "other", described < 40, event.name != "AXUIElementDestroyed" {
          described += 1
          row["role"] = (attribute(event.element, kAXRoleAttribute) as? String).map { $0 as Any } ?? NSNull()
          row["id"] = (attribute(event.element, "AXDOMIdentifier") as? String).map { $0 as Any } ?? NSNull()
        }
        listed.append(row)
      }
    }
    out["events"] = listed
    out["tally"] = tally
    return out
  }

  private static func counts(_ events: [WatchedEvent]) -> [String: Int] {
    var out: [String: Int] = [:]
    for event in events where event.on == "app" { out[event.name, default: 0] += 1 }
    return out
  }
}
#endif
