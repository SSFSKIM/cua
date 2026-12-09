import Foundation

// The engine's own settings in $HOME/.config/cua/engine.json (the spec's Decision Log, M1a pre-flight item 4). The file
// is shared: `engine` and `signingIdentity` are other readers' and left alone here. The engine reads four keys, once at
// launch. `peerPolicy` selects the peer check: in #117 its only value is "uid" (absent means "uid"), the policy the owner
// accepted on 2026-10-18; a second value (#174's trusted-ancestor policy) is a new case of PeerPolicy. `routes` is the
// owner's per-app route override (the spec's Design, "Input" route 4): `{<bundle id>: 4}` gives the app route 4 for every
// synthesized click, `{<bundle id>: 3}` keeps it on route 3 alone, its refusals standing, with no automatic route 4
// (#654); an app not named takes route 3 and, in shared mode, route 4 for a plain left click route 3 refuses with
// nothing posted (Routes.swift `autoForegroundApplies`). `cursor` is the agent cursor's per-device switch (#235's spec, "Settings"): `false` turns every
// session's cursor off, absent or `true` leaves it on. `cursorDebug` names one diagnostic arm of the cursor for an attended
// sitting (CursorDebug; #235's Decision Log, 2026-10-31), absent meaning none. Any other value of any of them, or a file
// that is not a JSON object, stops the engine at start with a sentence naming the setting, so a policy, an override or a
// switch the owner wrote is never silently replaced or dropped. `screenshotLimit` (#657) sizes the screenshots and is the one
// key read again while the engine runs (ScreenshotLimitSetting), so an agent whose model reads smaller images can set it
// for its own next screenshot. Every other key is ignored, among them `pasteFocusEnforcement`, the retired switch of
// #187's 3b slot (every activation now posts its click, Activation.swift).

/// Who may hold a connection to the engine (the spec's Design, "Socket and peer check").
enum PeerPolicy: String {
  /// Any process of the engine's own user (getpeereid); the sandbox's seatbelt deny and the forbidden list do the rest.
  case uid

  /// Whether a peer whose uid is `peerUid` may stay connected.
  func admits(peerUid: uid_t) -> Bool {
    switch self {
    case .uid: return peerUid == getuid()
    }
  }
}

/// One diagnostic arm of the agent cursor, `cursorDebug` in engine.json, read at launch: each takes one part of what a
/// visible cursor costs the window server away, or puts one back as an earlier build had it, so a sitting can attribute
/// the cost (#235's Decision Log, 2026-10-31).
enum CursorDebug: String, CaseIterable, Sendable {
  /// The panel is never ordered in; every commit, keyframe install and transition still runs.
  case panelOut
  /// The halo's backdrop blur is hidden, leaving its tint disc (the spec's fallback (a), as an arm).
  case noBackdrop
  /// The cursor never rocks: nothing animates once it settles.
  case noRock
  /// The layers as the sitting's build had them: the rock layer's blur filter installed for the panel's whole life, and
  /// the arrow's shadow with no explicit path.
  case legacyLayers
  /// The cursor's animations at their own frame rates, as before the 60 Hz cap became the default: the glide's keyframes
  /// one animation each asking for up to 120 Hz on a ProMotion display, every other animation Core Animation's default
  /// range (CursorEffects.swift, `CursorFrameRate`). The cap check's uncapped side (the kit's frames.mjs).
  case uncapped
}

struct EngineSettings {
  let peerPolicy: PeerPolicy
  /// Bundle id → route: 4 (the foreground route for every synthesized click) or 3 (no automatic route 4, #654).
  var routes: [String: Int] = [:]
  /// Whether sessions on this device draw the agent cursor.
  var cursor = true
  /// The cursor's diagnostic arm, none by default.
  var cursorDebug: CursorDebug?
  /// The screenshots' size limit as the file held it at launch, validated there (ScreenshotLimitSetting reads it at captures).
  var screenshotLimit = ScreenshotLimit.defaultLimit

  /// A setting the engine cannot run under; `message` names the setting and the file.
  struct Invalid: Error {
    let message: String
  }

  static func path(environment: [String: String] = ProcessInfo.processInfo.environment) -> String {
    let home = environment["HOME"].flatMap { $0.isEmpty ? nil : $0 } ?? NSHomeDirectory()
    return (home as NSString).appendingPathComponent(".config/cua/engine.json")
  }

  /// The settings in `data`, the contents of the file at `path` (nil: no file).
  static func parse(_ data: Data?, path: String) throws -> EngineSettings {
    guard let data else { return EngineSettings(peerPolicy: .uid) }
    guard let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
      throw Invalid(message: "\(path) is not a JSON object; the engine reads peerPolicy from it")
    }
    var policy = PeerPolicy.uid
    if let given = object["peerPolicy"] {
      guard let name = given as? String, let named = PeerPolicy(rawValue: name) else {
        throw Invalid(message: "peerPolicy in \(path) must be \"uid\" (or absent); this engine has no other peer policy")
      }
      policy = named
    }
    return EngineSettings(peerPolicy: policy, routes: try parseRoutes(object["routes"], path: path), cursor: try parseCursor(object["cursor"], path: path),
                          cursorDebug: try parseCursorDebug(object["cursorDebug"], path: path),
                          screenshotLimit: try ScreenshotLimit.parse(object["screenshotLimit"], path: path))
  }

  /// `cursorDebug`: absent, or the name of one arm.
  private static func parseCursorDebug(_ given: Any?, path: String) throws -> CursorDebug? {
    guard let given else { return nil }
    guard let name = given as? String, let arm = CursorDebug(rawValue: name) else {
      let arms = CursorDebug.allCases.map { "\"\($0.rawValue)\"" }.joined(separator: ", ")
      throw Invalid(message: "cursorDebug in \(path) must be one of \(arms) (or absent); it names one diagnostic arm of the agent cursor")
    }
    return arm
  }

  /// `cursor`: absent, or a JSON boolean (not a number: NSNumber carries both).
  private static func parseCursor(_ given: Any?, path: String) throws -> Bool {
    guard let given else { return true }
    guard let flag = given as? NSNumber, CFGetTypeID(flag) == CFBooleanGetTypeID() else {
      throw Invalid(message: "cursor in \(path) must be true or false (or absent); false turns the agent cursor off on this device")
    }
    return flag.boolValue
  }

  /// `routes`: absent, or an object of bundle ids each mapped to the number 4 or 3.
  private static func parseRoutes(_ given: Any?, path: String) throws -> [String: Int] {
    guard let given else { return [:] }
    let invalid = Invalid(message: "routes in \(path) must map bundle ids to 4, the foreground route for every click, or 3, background clicks only (or be absent); this engine has no other route override")
    guard let table = given as? [String: Any] else { throw invalid }
    var routes: [String: Int] = [:]
    for (bundle, route) in table {
      guard !bundle.isEmpty, let number = route as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
            number.doubleValue == 4 || number.doubleValue == 3 else { throw invalid }
      routes[bundle] = number.intValue
    }
    return routes
  }

  /// The settings of this run; a missing file is the defaults, an unreadable one an error.
  static func load(environment: [String: String] = ProcessInfo.processInfo.environment) throws -> EngineSettings {
    let path = path(environment: environment)
    guard FileManager.default.fileExists(atPath: path) else { return try parse(nil, path: path) }
    guard let data = FileManager.default.contents(atPath: path) else { throw Invalid(message: "\(path) cannot be read; the engine reads peerPolicy from it") }
    return try parse(data, path: path)
  }
}

/// How large a screenshot may be (#657; the engine spec's Decision Log, 2026-12-09), `screenshotLimit` in engine.json. A
/// capture is the window's frame times the backing scale (the vendor's size); one over the limit is captured smaller,
/// its aspect kept (Screenshot.swift `screenshotFittedSize`), so the image the model is shown is the image the engine maps
/// its coordinates in. Claude Code resizes any image over 2000 px a side, and the model API one over its tier's budget of
/// visual tokens (one per 28 × 28 patch), and neither tells the model which space it answers in.
///
///   absent       2000 px a side and 4,600 tokens: Claude Code's edge, and 184 tokens under the 4,784 of Claude 4.7 and
///                later (about 2% a side), so a small change in the API's rounding does not resize it again
///   "standard"   1568 px a side and 1,500 tokens, 68 under the 1,568 of the models before Claude 4.7
///   a number     that many pixels a side (at least 64), under the default's 4,600 tokens
///   false        no limit: every screenshot at the vendor's size
enum ScreenshotLimit: Equatable, Sendable {
  case fit(maxSide: Int, maxTokens: Int)
  case off

  static let defaultTokens = 4600
  static let defaultLimit = ScreenshotLimit.fit(maxSide: 2000, maxTokens: defaultTokens)
  static let standard = ScreenshotLimit.fit(maxSide: 1568, maxTokens: 1500)
  static let minimumSide = 64

  /// `screenshotLimit`: absent, "standard", a whole number of pixels of at least 64, or false.
  static func parse(_ given: Any?, path: String) throws -> ScreenshotLimit {
    guard let given else { return defaultLimit }
    if let name = given as? String, name == "standard" { return standard }
    if let number = given as? NSNumber {
      if CFGetTypeID(number) == CFBooleanGetTypeID() {
        if !number.boolValue { return .off }
      } else if number.doubleValue.rounded() == number.doubleValue, number.doubleValue >= Double(minimumSide), number.doubleValue <= 100_000 {
        return .fit(maxSide: number.intValue, maxTokens: defaultTokens)
      }
    }
    throw EngineSettings.Invalid(message: "screenshotLimit in \(path) must be \"standard\" (for models before Claude 4.7), a whole number of pixels a side of at least \(minimumSide), or false for no limit (or absent: 2000 px a side and 4,600 visual tokens)")
  }

  /// The setting as the observation's timings name it.
  var name: String {
    switch self {
    case .off: return "off"
    case .fit(let side, let tokens) where side == 2000 && tokens == ScreenshotLimit.defaultTokens: return "default"
    case .fit(let side, let tokens) where side == 1568 && tokens == 1500: return "standard"
    case .fit(let side, _): return String(side)
    }
  }
}

/// `screenshotLimit` as engine.json holds it now: read at launch with the other settings, and again before a capture
/// whenever the file's modification time, size or inode changed since (one stat when none did), so a change applies to
/// the next screenshot without stopping the engine, which `cua engine stop` refuses while a session uses it. A value the
/// engine cannot use fails that observation (`screenCaptureFailed`) with the sentence naming the setting, and the file is
/// read again at the next.
final class ScreenshotLimitSetting: @unchecked Sendable {
  private struct Stamp: Equatable {
    let seconds: Int
    let nanoseconds: Int
    let size: Int64
    let inode: UInt64
  }

  private let lock = NSLock()
  private let path: String?
  private var stamp: Stamp?
  /// Whether the file was read here yet: the first capture reads it whatever its stamp, since the launch read it
  /// before this was made and an edit in between would otherwise pair the old value with the new stamp.
  private var read = false
  private var value: ScreenshotLimit

  /// A fixed limit, read from no file (the unit tests' engines).
  init(fixed: ScreenshotLimit = .defaultLimit) {
    path = nil
    value = fixed
  }

  /// The file at `path`, first read at the first capture (the launch validated it).
  init(path: String) {
    self.path = path
    value = .defaultLimit
  }

  private static func stamp(_ path: String) -> Stamp? {
    var info = stat()
    guard stat(path, &info) == 0 else { return nil }
    return Stamp(seconds: info.st_mtimespec.tv_sec, nanoseconds: info.st_mtimespec.tv_nsec, size: Int64(info.st_size), inode: UInt64(info.st_ino))
  }

  func current() throws -> ScreenshotLimit {
    lock.lock()
    defer { lock.unlock() }
    guard let path else { return value }
    let now = Self.stamp(path)
    if read && now == stamp { return value }
    let fresh: ScreenshotLimit
    if now == nil {
      fresh = .defaultLimit
    } else {
      do {
        guard let data = FileManager.default.contents(atPath: path),
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
          throw EngineSettings.Invalid(message: "\(path) is not a JSON object; the engine reads screenshotLimit from it")
        }
        fresh = try ScreenshotLimit.parse(object["screenshotLimit"], path: path)
      } catch let invalid as EngineSettings.Invalid {
        throw screenCaptureFailed("No screenshot was taken: \(invalid.message).")
      }
    }
    value = fresh
    stamp = now
    read = true
    return fresh
  }
}
