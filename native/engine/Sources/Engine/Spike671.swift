import AppKit
import Foundation

// #671 spike only (branch probe/671-steal-after-guard, never for merge): route 3's click into an app that activates
// itself after the guard passed. A per-click variant, read from `$HOME/.cua-spike-671` (flags joined by `+`; `main` when
// absent), selects the options under test, and every step that matters is appended as a JSON line to
// `$HOME/spike671-engine.jsonl` (written on a queue of its own, off the request path), each stamped `u`: uptime ms on the
// clock the posted events' own timestamps carry, so the harness lines them up with what the fixture dequeued.
//
//   main        main as it is
//   flag        a steal seen inside the delivery guard after the click's events answers clickUnconfirmed
//   repair      flag, plus the click's mouse-up posted again to the pid once, before the front is restored
//   precheck    the front read once more just before the events: the app in front refuses as activationFailed, unposted
//   guard3      the activation's guard ends on three stable samples before a delivery, not one (+20 ms each click)
//   cps         every front reading of route 3 (`frontmostPid`) is the Process Manager's (GetFrontProcess), not
//               NSWorkspace's, which the engine's main thread updates from notifications, late
//   guardwatch  after the guard's "came to the front" refusal re-activated the person's app, a watch like the
//               after-action watch's re-activates it again while the app keeps taking the front, for 1 s
//   nodeliver   no delivery guard and no after-action watch (#654's spike probe, which lacked both)
enum Spike671 {
  private static let lock = NSLock()
  nonisolated(unsafe) private static var current = "main"
  nonisolated(unsafe) private static var flags: Set<String> = []
  nonisolated(unsafe) private static var pid: pid_t = 0
  nonisolated(unsafe) private static var up: CGEvent?
  nonisolated(unsafe) private static var posted = false
  nonisolated(unsafe) private static var repaired = false
  nonisolated(unsafe) private static var stolenInDelivery = false
  nonisolated(unsafe) private static var seq = 0
  private static let queue = DispatchQueue(label: "cua.spike671.log")
  private static let known: Set<String> = ["flag", "repair", "precheck", "guard3", "cps", "guardwatch", "nodeliver"]

  static func uptimeMs() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e6 }

  static var variant: String { lock.withLock { current } }
  static func has(_ flag: String) -> Bool { lock.withLock { flags.contains(flag) } }

  private typealias GetFrontProcess = @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>) -> Int16
  private typealias GetProcessPID = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafeMutablePointer<pid_t>) -> Int32
  private static let getFrontProcess: GetFrontProcess? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetFrontProcess").map { unsafeBitCast($0, to: GetFrontProcess.self) }
  private static let getProcessPID: GetProcessPID? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "GetProcessPID").map { unsafeBitCast($0, to: GetProcessPID.self) }
  /// The Process Manager's front process.
  static func cpsFront() -> pid_t? {
    guard let getFrontProcess, let getProcessPID else { return nil }
    var psn = ProcessSerialNumber()
    var found: pid_t = 0
    return getFrontProcess(&psn) == 0 && getProcessPID(&psn, &found) == 0 && found > 0 ? found : nil
  }
  private static func wire(_ p: pid_t?) -> Any { p.map { Int($0) as Any } ?? NSNull() }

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
    let word = (try? String(contentsOfFile: home + "/.cua-spike-671", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "main"
    let chosen = Set(word.split(separator: "+").map(String.init)).intersection(known)
    let name = chosen.isEmpty ? "main" : chosen.sorted().joined(separator: "+")
    let n = lock.withLock { () -> Int in
      current = name
      flags = chosen
      pid = target
      up = nil
      posted = false
      repaired = false
      stolenInDelivery = false
      seq += 1
      return seq
    }
    log(["kind": "begin", "variant": name, "pid": Int(target), "seq": n])
  }

  /// The activation's guard passed: the two front readings as it ended.
  static func guardPassed(nsFront: pid_t?, user: pid_t, pid: pid_t) {
    log(["kind": "guardPassed", "ns": wire(nsFront), "cps": wire(cpsFront()), "user": Int(user), "target": Int(pid)])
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
  /// guard's (before any event), the delivery guard's, the after-action watch's, or the refusal's watch.
  static func stealSeen(_ phase: String, front: pid_t) {
    let (variant, target, repairUp, afterEvents) = lock.withLock { () -> (String, pid_t, CGEvent?, Bool) in
      let afterEvents = posted
      if afterEvents && phase.hasPrefix("delivery") { stolenInDelivery = true }
      var repairUp: CGEvent?
      if flags.contains("repair"), afterEvents, !repaired, let up { repaired = true; repairUp = up }
      return (current, pid, repairUp, afterEvents)
    }
    log(["kind": "steal", "phase": phase, "front": Int(front), "ns": wire(NSWorkspace.shared.frontmostApplication?.processIdentifier), "cps": wire(cpsFront()),
         "afterEvents": afterEvents, "variant": variant])
    if let repairUp {
      repairUp.timestamp = DispatchTime.now().uptimeNanoseconds
      gatedPost(repairUp, target)
      log(["kind": "repairUp", "phase": phase, "eu": Double(repairUp.timestamp) / 1e6])
    }
  }

  /// `guardwatch`: after the guard's "came to the front" refusal, the front watched every 10 ms for 1 s off the request
  /// path; the app in front again is answered with the person's app re-activated, a third app or the person's input ends it.
  static func watchAfterRefusal(_ box: SystemBox, user: pid_t, pid: pid_t, appPid: pid_t) {
    let started = box.system.now()
    DispatchQueue.global(qos: .userInteractive).async {
      let system = box.system
      while system.now() - started < deliveryRepairWindowMs {
        usleep(10_000)
        guard let front = system.frontmost() else { continue }
        if front == user { continue }
        guard front == pid || front == appPid else { log(["kind": "guardWatchEnd", "why": "thirdApp"]); return }
        guard system.secondsSinceInput() * 1000 >= system.now() - started else { log(["kind": "guardWatchEnd", "why": "personInput"]); return }
        stealSeen("guardWatch", front: front)
        guard system.reactivate(user) else { log(["kind": "guardWatchEnd", "why": "refused"]); return }
      }
    }
  }

  /// Whether this click's answer turns into clickUnconfirmed: the steal was seen by its delivery guard after its events.
  static var answersUnconfirmed: Bool {
    lock.withLock { (flags.contains("flag") || flags.contains("repair")) && stolenInDelivery }
  }

  static func end(_ answer: String) { log(["kind": "end", "answer": answer]) }
}

/// Carries a route 3 seam set to another thread (spike only).
final class SystemBox: @unchecked Sendable {
  let system: ActivationSystem
  init(_ system: ActivationSystem) { self.system = system }
}
