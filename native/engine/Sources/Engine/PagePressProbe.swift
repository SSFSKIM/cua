import ApplicationServices
import Foundation

// `cua-engine --probe page-press` (#654 phase 2(b), the hosted gate `page-press`, scripts/native-matrix/page-press-hosted.mjs):
// the page press's choice (`pagePressTarget`, as a coordinate click makes it, freshness apart) at a global point of a
// Chromium or Electron process, timed against an action the harness's page takes on a trigger, and optionally the
// press itself, so the gate can ask whether a fresh document (a navigation, a new tab, a large React remount) exposes
// nodes that advertise AXPress and swallow it, as a freshly enabled process does.
//
//   --probe page-press --pid <n> --x <global x> --y <global y> [--enable on] [--trigger <http://127.0.0.1:…>]
//                      [--delay <ms>] [--press on|off] [--describe on]
//
// `--enable on` writes the app's AXEnhancedUserInterface and AXManualAccessibility first (the harness's warm-up). The
// trigger is a GET to the loopback page server, whose page acts when it is answered; `--delay` is then waited, from the
// trigger's answer (or the start without one). One hit-test, the choice, the web area's load state, and the press
// unless `--press off`. `--describe on` adds every attribute name and the role description of each node the walk read.
// Prints one JSON line: Unix ms times, the walk, the decision, the AXError.
//
// Compiled only into the gate's test bundle (`CUA_PAGE_PRESS_PROBE`, defined by scripts/native-matrix/page-press-build.mjs
// in a copy of the source; the high review of 1ae97833e..b1e1a5612, finding 3): it presses in any pid with the bundle's
// Accessibility grant and no forbidden-app check, so no release carries it.
#if CUA_PAGE_PRESS_PROBE
enum PagePressProbe {
  static func run(_ arguments: [String]) -> Int32 {
    var options: [String: String] = [:]
    var i = 0
    while i + 1 < arguments.count {
      if arguments[i].hasPrefix("--") { options[String(arguments[i].dropFirst(2))] = arguments[i + 1] }
      i += 2
    }
    guard let pid = options["pid"].flatMap({ pid_t($0) }), let x = options["x"].flatMap(Double.init), let y = options["y"].flatMap(Double.init) else {
      return Probe.emit(["error": "usage: --probe page-press --pid <n> --x <x> --y <y> [--enable on] [--trigger <url>] [--delay <ms>] [--press on|off] [--describe on]"],
                        status: 64)
    }
    let now = { (Date().timeIntervalSince1970 * 1000).rounded() }
    var out: [String: Any] = ["startedAt": now(), "trusted": AXIsProcessTrusted()]
    let app = prepare(AXUIElementCreateApplication(pid))
    if options["enable"] == "on" {
      out["euiWrite"] = Int(gatedWrite(app, "AXEnhancedUserInterface", kCFBooleanTrue).rawValue)
      out["manualWrite"] = Int(gatedWrite(app, "AXManualAccessibility", kCFBooleanTrue).rawValue)
    }
    var from = now()
    if let trigger = options["trigger"], let url = URL(string: trigger), url.host == "127.0.0.1" {
      out["triggerSentAt"] = now()
      let done = DispatchSemaphore(value: 0)
      var status = -1
      URLSession.shared.dataTask(with: url) { _, response, _ in
        status = (response as? HTTPURLResponse)?.statusCode ?? -1
        done.signal()
      }.resume()
      _ = done.wait(timeout: .now() + 5)
      from = now()
      out["triggeredAt"] = from
      out["triggerStatus"] = status
    }
    if let delay = options["delay"].flatMap(Double.init) {
      let left = delay - (now() - from)
      if left > 0 { usleep(UInt32(left * 1000)) }
    }
    let hitAt = now()
    out["hitAt"] = hitAt
    out["hitMsAfterTrigger"] = hitAt - from
    guard let hit = hitTest(application: pid, at: CGPoint(x: x, y: y)) else {
      out["error"] = "no hit"
      return Probe.emit(out, status: 5)
    }
    let describe = options["describe"] == "on"
    var nodes: [[String: Any]] = []
    var node: AXUIElement? = hit
    var webArea: AXUIElement?
    for _ in 0..<40 {
      guard let current = node else { break }
      let role = attribute(current, kAXRoleAttribute) as? String
      var entry: [String: Any] = ["role": role ?? NSNull(), "id": (attribute(current, "AXDOMIdentifier") as? String) ?? NSNull(),
                                  "press": (establishedActionNames(of: current) ?? []).contains("AXPress")]
      if describe {
        entry["subrole"] = (attribute(current, kAXSubroleAttribute) as? String) ?? NSNull()
        entry["roleDescription"] = (attribute(current, kAXRoleDescriptionAttribute) as? String) ?? NSNull()
        var names: CFArray?
        if AXUIElementCopyAttributeNames(current, &names) == .success { entry["attributes"] = names as? [String] ?? [] }
        if let url = attribute(current, "AXURL") { entry["url"] = "\(url)" }
      }
      nodes.append(entry)
      if role == "AXWebArea" {
        webArea = current
        break
      }
      node = elementAttribute(current, kAXParentAttribute)
    }
    out["walkNodes"] = nodes
    if let webArea {
      var state: [String: Any] = [:]
      for (key, name) in [("loaded", "AXLoaded"), ("progress", "AXLoadingProgress"), ("busy", "AXElementBusy"), ("url", "AXURL")] {
        let value: Any? = attribute(webArea, name)
        state[key] = value.map { "\($0)" as Any } ?? NSNull()
      }
      out["webArea"] = state
    }
    var walk: [String] = []
    let decision = pagePressTarget(hit, coordinate: true, reads: .live, walk: &walk)
    out["walk"] = walk
    out["decidedMs"] = now() - hitAt
    switch decision {
    case .failure(let why):
      out["declined"] = why.rawValue
      return Probe.emit(out, status: 0)
    case .success(let target):
      out["target"] = ["role": target.role, "id": (attribute(target.element, "AXDOMIdentifier") as? String) ?? NSNull(), "climbed": target.climbed]
      guard options["press"] != "off" else { return Probe.emit(out, status: 0) }
      let pressAt = now()
      out["pressAt"] = pressAt
      out["pressMsAfterTrigger"] = pressAt - from
      out["axError"] = Int(gatedPerform(target.element, kAXPressAction).rawValue)
      out["pressDoneAt"] = now()
      // The verdict is the engine's own watch, run as the engine runs it right after the press (`pagePressHeld`).
      let reads = PagePressReads<AXUIElement>.live
      let watchFrom = now()
      // probe/654-short-watch only: `pagePressHeld`'s own sampling (its reads, every `pagePressDocumentSampleMs` from the
      // press's end, the last at or after `pagePressDocumentWatchMs`), kept through a failure with each sample's time,
      // so one press gives both a 100 ms and the 250 ms verdict: a watch of W holds when every sample up to the first at
      // or after W held. `documentHeld` is the 250 ms one, the production watch's answer.
      var samples: [[String: Any]] = []
      let sampleFrom = monotonicMilliseconds()
      while true {
        let ms = monotonicMilliseconds() - sampleFrom
        let held = reads.role(target.element) != nil && reads.role(target.webArea) == "AXWebArea" && reads.loaded(target.webArea) == true
          && reads.busy(target.webArea) != true
        samples.append(["ms": ms, "held": held])
        if ms >= pagePressDocumentWatchMs { break }
        usleep(UInt32(min(pagePressDocumentSampleMs, pagePressDocumentWatchMs - ms) * 1000))
      }
      func verdict(_ watch: Double) -> Bool {
        var all = true
        for sample in samples {
          all = all && (sample["held"] as? Bool ?? false)
          if (sample["ms"] as? Double ?? 0) >= watch { break }
        }
        return all
      }
      out["documentHeld"] = verdict(pagePressDocumentWatchMs)
      out["documentHeld100"] = verdict(100)
      out["watchSamples"] = samples
      // Diagnostics only, never the verdict: the element and its web area every 25 ms after the watch, to 600 ms.
      var after: [[String: Any]] = []
      while now() - watchFrom < 600 {
        after.append(["ms": now() - watchFrom, "element": reads.role(target.element) ?? NSNull(), "role": reads.role(target.webArea) ?? NSNull(),
                      "loaded": reads.loaded(target.webArea).map { $0 as Any } ?? NSNull(),
                      "busy": reads.busy(target.webArea).map { $0 as Any } ?? NSNull()])
        usleep(25_000)
      }
      out["documentAfter"] = after
      return Probe.emit(out, status: 0)
    }
  }
}
#endif
