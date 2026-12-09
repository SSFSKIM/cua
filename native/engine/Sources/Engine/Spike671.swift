import AppKit
import Foundation

// #671 spike only (branch probe/671-steal-after-guard, never for merge): route 3's click into an app that activates
// itself after the guard passed. A per-click variant, read from `$HOME/.cua-spike-671` (one word; `main` when absent),
// selects the option under test, and every step that matters is appended as a JSON line to `$HOME/spike671-engine.jsonl`
// (written on a queue of its own, off the request path), each stamped `u`: uptime ms on the clock the posted events'
// own timestamps carry, so the harness lines them up with what the fixture dequeued.
//
//   main      main as it is
//   flag      a steal seen after the click's events (the delivery guard's, or the after-action watch's) is repaired as
//             main repairs it, and a steal seen inside the delivery guard answers clickUnconfirmed
//   repair    flag, plus the click's mouse-up posted again to the pid once, before the front is restored
//   precheck  the front read once more just before the events: the app in front refuses as activationFailed, unposted
//   guard3    the activation's guard ends on three stable samples before a delivery, not one (+20 ms each click)
enum Spike671 {
  private static let lock = NSLock()
  nonisolated(unsafe) private static var current = "main"
  nonisolated(unsafe) private static var pid: pid_t = 0
  nonisolated(unsafe) private static var up: CGEvent?
  nonisolated(unsafe) private static var posted = false
  nonisolated(unsafe) private static var repaired = false
  nonisolated(unsafe) private static var stolenInDelivery = false
  nonisolated(unsafe) private static var seq = 0
  private static let queue = DispatchQueue(label: "cua.spike671.log")

  static func uptimeMs() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e6 }

  static var variant: String { lock.withLock { current } }

  private static var home: String { ProcessInfo.processInfo.environment["HOME"] ?? NSHomeDirectory() }

  /// Appends one line off the request path.
  static func log(_ object: [String: Any]) {
    var line = object
    line["u"] = uptimeMs()
    line["t"] = Date().timeIntervalSince1970 * 1000
    let path = home + "/spike671-engine.jsonl"
    queue.async {
      guard let data = try? JSONSerialization.data(withJSONObject: line) else { return }
      if !FileManager.default.fileExists(atPath: path) { FileManager.default.createFile(atPath: path, contents: nil) }
      guard let handle = FileHandle(forWritingAtPath: path) else { return }
      handle.seekToEndOfFile()
      handle.write(data + Data("\n".utf8))
      try? handle.close()
    }
  }

  /// A pointer action starts: the variant is read for it.
  static func begin(pid target: pid_t) {
    let word = (try? String(contentsOfFile: home + "/.cua-spike-671", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
    let chosen = ["flag", "repair", "precheck", "guard3"].contains(word ?? "") ? word! : "main"
    let n = lock.withLock { () -> Int in
      current = chosen
      pid = target
      up = nil
      posted = false
      repaired = false
      stolenInDelivery = false
      seq += 1
      return seq
    }
    log(["kind": "begin", "variant": chosen, "pid": Int(target), "seq": n])
  }

  /// The click's events went to the pid (each event's own timestamp is its post time).
  static func eventsPosted(_ events: [CGEvent]) {
    let ups = events.filter { $0.type == .leftMouseUp }
    lock.withLock {
      up = ups.last
      posted = true
    }
    log(["kind": "posted", "events": events.map { ["type": Int($0.type.rawValue), "u": Double($0.timestamp) / 1e6] }])
  }

  /// The target's process (or the bound app's) was read in front, about to be re-activated away from: `phase` is the
  /// guard's (before any event), the delivery guard's, or the after-action watch's.
  static func stealSeen(_ phase: String, front: pid_t) {
    let (variant, target, repairUp, afterEvents) = lock.withLock { () -> (String, pid_t, CGEvent?, Bool) in
      let afterEvents = posted
      if afterEvents && phase.hasPrefix("delivery") { stolenInDelivery = true }
      var repairUp: CGEvent?
      if current == "repair", afterEvents, !repaired, let up { repaired = true; repairUp = up }
      return (current, pid, repairUp, afterEvents)
    }
    log(["kind": "steal", "phase": phase, "front": Int(front), "afterEvents": afterEvents, "variant": variant])
    if let repairUp {
      repairUp.timestamp = DispatchTime.now().uptimeNanoseconds
      gatedPost(repairUp, target)
      log(["kind": "repairUp", "phase": phase, "eu": Double(repairUp.timestamp) / 1e6])
    }
  }

  /// Whether this click's answer turns into clickUnconfirmed: the steal was seen by its delivery guard after its events.
  static var answersUnconfirmed: Bool {
    lock.withLock { (current == "flag" || current == "repair") && stolenInDelivery }
  }

  static func end(_ answer: String) { log(["kind": "end", "answer": answer]) }
}
