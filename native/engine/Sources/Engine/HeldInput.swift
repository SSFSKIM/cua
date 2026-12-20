import AppKit
import Darwin
import Foundation

/// Never pass extra arguments through an ordinary parser: a duration is optional only on a
/// modified click, and a forced route cannot bypass verification.
enum HeldInput: Equatable {
  enum Target: Equatable { case point(CGPoint), element(String) }
  case click(Target, MouseButton, CGEventFlags, Int)
  case key(KeyPress, Int)

  static func ordinaryMethod(_ method: String) -> String? {
    switch method {
    case "modified_click": return "click"
    case "held_press_key": return "press_key"
    default: return nil
    }
  }

  init(method: String, args: [String: Any], lineage: String?) throws {
    let duration: Int
    if let raw = args["duration_ms"] {
      guard let number = numberArg(raw), let ms = Int(exactly: number), (1...30_000).contains(ms) else {
        throw EngineError.invalidArguments("duration_ms must be an integer from 1 to 30000")
      }
      duration = ms
    } else {
      guard method == "modified_click", args["key"] != nil else { throw EngineError.invalidArguments("Missing hold duration") }
      duration = 0
    }
    var modifiers: CarbonModifiers = []
    var ordinary: KeyPress?
    if let raw = args["key"] {
      guard let text = raw as? String, !text.isEmpty else { throw EngineError.invalidArguments("key must be a nonempty chord") }
      for part in text.split(separator: "+", omittingEmptySubsequences: false) {
        let name = String(part)
        if let modifier = name == "option" ? CarbonModifiers.option : modifierNames[name] {
          guard !modifiers.contains(modifier) else { throw EngineError.invalidArguments("Duplicate modifier") }
          modifiers.insert(modifier)
        } else if method == "held_press_key", ordinary == nil, let key = keyTable[name], key.keyCode != 0x39 {
          ordinary = key  // Shift_Lock and Caps_Lock toggle state rather than forming a bounded press.
        } else { throw invalidKey(name) }
      }
    }
    let common: Set<String> = ["app", "pid", "key", "duration_ms"]
    switch method {
    case "held_press_key":
      guard Set(args.keys).isSubset(of: common), let ordinary, let code = ordinary.keyCode else {
        throw EngineError.invalidArguments("A hold needs exactly one key and a duration")
      }
      modifiers.formUnion(ordinary.modifiers)
      guard code != 0x35 || !modifiers.isSuperset(of: [.command, .option]) else {
        throw EngineError.invalidArguments("Cannot hold the system force-quit shortcut")
      }
      self = .key(KeyPress(keyCode: code, modifiers: modifiers), duration)
    case "modified_click":
      guard Set(args.keys).isSubset(of: common.union(["element", "x", "y", "mouse_button", "click_count", "observed_revision"])),
            args["click_count"] == nil || numberArg(args["click_count"]) == 1,
            !(args["mouse_button"] is NSNull), let button = MouseButton(wire: args["mouse_button"]) else {
        throw EngineError.invalidArguments("A modified click takes one click with a left, right or middle button")
      }
      let target: Target
      if let token = try elementTokenArg(args, lineage: lineage), args["x"] == nil, args["y"] == nil {
        target = .element(token)
      } else if args["element"] == nil, let x = numberArg(args["x"]), let y = numberArg(args["y"]), x.isFinite, y.isFinite {
        target = .point(CGPoint(x: x, y: y))
      } else { throw EngineError.invalidArguments("Give an element or x and y, not both") }
      self = .click(target, button, modifiers.eventFlags, duration)
    default: throw EngineError.invalidArguments("Unknown held input method")
    }
  }
}

func heldUnavailable(_ message: String) -> EngineError { EngineError(name: "heldInputUnavailable", message) }

/// Admission never queues input. Termination drains only the bounded posting section, not
/// any AX work, main-thread reads or activation locks a connection may still be waiting for.
final class InputAdmission: @unchecked Sendable {
  private let lock = NSCondition()
  private var requests = 0
  private var exclusive = false
  private var posting = false
  private var closing = false

  func withRequest<T>(exclusive requested: Bool, _ body: () throws -> T) throws -> T {
    lock.lock()
    guard !closing, !exclusive, !requested || requests == 0 else {
      lock.unlock()
      throw EngineError(name: "inputBusy", "Another input is in progress or the engine is stopping. Nothing was sent.")
    }
    requests += 1
    exclusive = requested
    lock.unlock()
    defer {
      lock.lock()
      requests -= 1
      exclusive = false
      lock.unlock()
    }
    return try body()
  }

  func duringPosts(_ body: () throws -> Void) throws {
    lock.lock()
    guard !closing, exclusive, !posting else {
      lock.unlock()
      throw heldUnavailable("Cannot begin a gesture while stopping or without exclusive input.")
    }
    posting = true
    lock.unlock()
    defer {
      lock.lock()
      posting = false
      lock.broadcast()
      lock.unlock()
    }
    try body()
  }

  var stopping: Bool {
    lock.lock()
    defer { lock.unlock() }
    return closing
  }

  func stopAndDrain() {
    lock.lock()
    closing = true
    while posting { lock.wait() }
    lock.unlock()
  }
}

/// poll sees hangup even when the next frame is still buffered; a peek also catches EOF on
/// a half-closed socket. Only serve() consumes the stream.
func heldPeerClosed(_ fd: Int32) -> Bool {
  guard fd >= 0 else { return true }
  var item = pollfd(fd: fd, events: Int16(POLLIN), revents: 0)
  let ready = poll(&item, 1, 0)
  if ready == 0 { return false }
  if ready < 0 || item.revents & Int16(POLLHUP | POLLERR | POLLNVAL) != 0 { return true }
  var byte: UInt8 = 0
  return recv(fd, &byte, 1, MSG_PEEK | MSG_DONTWAIT) <= 0
}

extension InterventionGuard {
  /// Never start a timed press under an off guard. A working guard remains authoritative
  /// for intervention and tap continuity; also stop on loss of the system listen grant.
  func checkHeld(duration: Int, listenGranted: () -> Bool = { CGPreflightListenEventAccess() }) throws {
    try checkInFlight()
    guard detection ? listenGranted() : duration == 0 else { throw heldUnavailable("Timed input requires working Input Monitoring.") }
  }
}

func checkHeldEnvironment(connected: Bool, frontmost: Bool) throws {
  guard connected else { throw heldUnavailable("The input controller disconnected.") }
  guard frontmost else { throw heldUnavailable("This gesture requires the target app to stay in front.") }
}

/// An unreadable start time is not evidence of exit. Signal zero checks for ESRCH
/// without sending a signal; permission errors and all other failures remain unknown.
enum HeldDestination: Equatable {
  case original, gone, unknown

  init(expected: Int64, current: Int64?, gone: () -> Bool) {
    if let current { self = current == expected ? .original : .gone }
    else { self = gone() ? .gone : .unknown }
  }

  static func read(pid: pid_t, start: Int64) -> Self {
    Self(expected: start, current: processStartMicros(pid: pid), gone: { kill(pid, 0) < 0 && errno == ESRCH })
  }
}

/// All events (in particular the matching up) exist before the first effect. No AX, activation
/// or synchronous main-thread work belongs inside deliver. The posting thread alone owes cleanup,
/// even when shutdown, interruption and expiry coincide. Never retarget a release on focus change.
struct HeldEvents<Event> {
  let flags: Event?
  let down: Event
  let up: Event
  let restore: (() -> Event)?

  /// Allocate the restore event up front too, but sample the person's actual modifiers
  /// only at release, not the possibly different state at preparation.
  static func key(_ press: KeyPress, make: (KeyEvent) -> Event?, currentFlags: @escaping () -> CGEventFlags,
                  restoring: @escaping (Event, CGEventFlags) -> Event) throws -> Self {
    let made = keyPressEvents(press).compactMap(make)
    guard made.count == 4 else { throw heldUnavailable("Cannot prepare the complete key press.") }
    return Self(flags: made[0], down: made[1], up: made[2], restore: { restoring(made[3], currentFlags()) })
  }

  func deliver(duration: Int, admission: InputAdmission, now: () -> Double, remaining: () -> Double,
               sleep: (Double) -> Void, destination: () -> HeldDestination, check: () throws -> Void,
               downCommitted: () -> Void = {}, post: (Event) -> Void) throws {
    // AppKit can spend a frame processing flags before dispatching the following key (#721).
    // Let it do so before starting the pair, not out of the requested hold. No physical modifier is held.
    let preparation = flags == nil ? 0.0 : 20.0
    func ready(reserving required: Double) throws {
      try check()
      let budget = remaining()
      guard budget > 0, budget >= required else {
        throw EngineError(rpc: .deadlineExceeded, "The request deadline cannot accommodate this gesture.")
      }
      guard destination() == .original, !admission.stopping else { throw heldUnavailable("The engine or original input target stopped.") }
      try NativeStop.check()
    }
    var skipped = false
    var unconfirmed = false
    func release(_ prepared: Event) {
      // Sample the restore flags first; even that read can straddle process exit.
      switch destination() {
      case .original: post(prepared)
      case .gone: skipped = true
      case .unknown: skipped = true; unconfirmed = true
      }
    }
    do {
      try admission.duringPosts {
        func wait(until end: Double, reserving required: Double) throws {
          while true {
            try ready(reserving: required)
            let left = end - now()
            if left <= 0 { return }
            sleep(min(left, 10))
          }
        }
        let hold = Double(duration)
        try ready(reserving: preparation + hold)
        if let flags { post(flags) }
        defer { if let restore, flags != nil { release(restore()) } }
        if flags != nil { try wait(until: now() + preparation, reserving: hold) }
        try NativeStop.check()
        post(down)
        defer { release(up) }
        let end = now() + hold
        downCommitted()
        try wait(until: end, reserving: 0)
      }
      if skipped { throw heldUnavailable("The original destination could not be verified at release. Input may have taken effect.") }
    } catch {
      // Both defers have run. Keep the original stop and effects, even if it was
      // intervention or expiry that made us discover the missing release proof.
      guard unconfirmed else { throw error }
      var failure = error as? EngineError ?? heldUnavailable("Input stopped with cleanup unconfirmed.")
      var meta = failure.extra["meta"] as? [String: Any] ?? [:]
      meta["heldCleanupUnconfirmed"] = true
      failure.extra["meta"] = meta
      throw failure
    }
  }
}
