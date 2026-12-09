import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// The probe's `keystroke` command (Interfaces, UserProbe; the Decision Log's "M2b pre-flight" item 1): its arguments and
// the events it posts, with and without `--key-codes-only`. Nothing here posts an event or reads the session's layout:
// the layout is a synthetic press map.

final class KeystrokeProbeTests: XCTestCase {
  private let base = ["--user-pid", "600", "--user-bounds", "400,20,600,800"]

  func testTheArguments() throws {
    let plain = try KeystrokeRequest.parse(base + ["rk"])
    XCTAssertEqual(plain, KeystrokeRequest(pid: 600, bounds: CGRect(x: 400, y: 20, width: 600, height: 800), at: nil, mode: .typed, text: "rk"))
    let keyed = try KeystrokeRequest.parse(["--key-codes-only"] + base + ["--at", "1700000000000", "rk"])
    XCTAssertEqual(keyed, KeystrokeRequest(pid: 600, bounds: CGRect(x: 400, y: 20, width: 600, height: 800), at: 1_700_000_000_000, mode: .keyCodesOnly, text: "rk"))
    XCTAssertEqual(try KeystrokeRequest.parse(base + ["rk", "--key-codes-only"]).mode, .keyCodesOnly, "the flag may come after the text")
    XCTAssertEqual(try KeystrokeRequest.parse(base + ["--ansi-keys", "rk"]).mode, .ansiKeys)
    XCTAssertEqual(try KeystrokeRequest.parse(base + ["\n"]).text, "\n")
    // Ruling 1362 (r6 item 4): the title the harness read when it selected the window, as its SHA-256.
    XCTAssertEqual(try KeystrokeRequest.parse(base + ["--user-title-hash", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "rk"]).titleHash, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    XCTAssertNil(plain.titleHash)
    // #654: wait for the named window to come in front.
    XCTAssertEqual(try KeystrokeRequest.parse(base + ["--await-front", "8000", "rk"]).awaitFrontMs, 8_000)
    XCTAssertNil(plain.awaitFrontMs)
    XCTAssertEqual(try KeystrokeRequest.parse(base + ["--await-front", "8000", "--after-front", "150", "rk"]).afterFrontMs, 150)
    XCTAssertThrowsError(try KeystrokeRequest.parse(base + ["--after-front", "x", "rk"]))
    for bad in ["x", "", "-5", "+5"] {
      XCTAssertThrowsError(try KeystrokeRequest.parse(base + ["--await-front", bad, "rk"]), bad)
    }
  }

  /// #654: without the flag the front is read once; with it, read again until it holds or the bound has passed.
  func testTheProbeAwaitsTheFrontOnlyWhenAskedAndOnlyForItsBound() {
    var clock: Int64 = 0, reads = 0
    let tick = { clock += 1 }
    XCTAssertFalse(awaitFront(nil, now: { clock }, sleep: tick) { reads += 1; return false })
    XCTAssertEqual(reads, 1, "one read without the flag")
    reads = 0
    XCTAssertTrue(awaitFront(50, now: { clock }, sleep: tick) { reads += 1; return reads == 5 })
    XCTAssertEqual(reads, 5)
    clock = 0; reads = 0
    XCTAssertFalse(awaitFront(10, now: { clock }, sleep: tick) { reads += 1; return false })
    XCTAssertEqual(reads, 11, "read until the bound has passed")
  }

  func testMalformedArgumentsAreUsageErrors() {
    let cases: [([String], String)] = [
      (["--user-bounds", "1,2,3,4", "rk"], "keystroke needs --user-pid, --user-bounds and a text"),
      (["--user-pid", "x"] + Array(base.suffix(2)) + ["rk"], "--user-pid needs a number"),
      (["--user-pid", "600", "--user-bounds", "1,2,3", "rk"], "--user-bounds needs x,y,w,h"),
      (base + ["--at"], "--at needs a unix ms number"),
      (base + ["rk", "more"], "keystroke takes one text argument"),
      (base, "keystroke needs --user-pid, --user-bounds and a text"),
      (base + ["--key-codes-only", "--ansi-keys", "rk"], "keystroke takes at most one of --key-codes-only, --ansi-keys and --keys"),
      (base + ["--keys", "--ansi-keys", "r"], "keystroke takes at most one of --key-codes-only, --ansi-keys and --keys"),
      (base + ["--keys"], "keystroke needs --user-pid, --user-bounds and a text"),
      (base + ["--user-title-hash", "abc", "rk"], "--user-title-hash needs a SHA-256, 64 lowercase hex digits"),
      (base + ["rk", "--user-title-hash"], "--user-title-hash needs a SHA-256, 64 lowercase hex digits"),
    ]
    for (arguments, message) in cases {
      XCTAssertThrowsError(try KeystrokeRequest.parse(arguments), "\(arguments)") { error in
        XCTAssertEqual(error as? ProbeUsage, ProbeUsage(message: message), "\(arguments)")
      }
    }
  }

  // A Latin layout: r and k unmodified, Return its own key.
  private let latin: (UInt16) -> KeyPress? = { unit in
    [UInt16(0x72): KeyPress(keyCode: 15, modifiers: []), 0x6B: KeyPress(keyCode: 40, modifiers: []),
     0x0D: KeyPress(keyCode: returnKeyCode, modifiers: [])][unit]
  }

  func testTheDefaultCarriesEachCharactersStringAsToday() throws {
    let units = try XCTUnwrap(keystrokeUnits("rk", mode: .typed, press: latin))
    XCTAssertEqual(units, typedUnits("rk", press: latin).map(\.events), "the default is the typed units' events, unchanged")
    XCTAssertEqual(units.map { $0.filter { $0.kind == .down }.map(\.text) }, [[[0x72]], [[0x6B]]])
  }

  func testKeyCodesOnlyIsTheSamePressesWithNoStringOnAnyEvent() throws {
    let keyed = try XCTUnwrap(keystrokeUnits("rk\n", mode: .keyCodesOnly, press: latin))
    let typed = try XCTUnwrap(keystrokeUnits("rk\n", mode: .typed, press: latin))
    XCTAssertTrue(keyed.joined().allSatisfy { $0.text == nil }, "no CGEventKeyboardSetUnicodeString on any event")
    let shape = { (units: [[KeyEvent]]) in units.map { $0.map { [Int($0.keyCode), Int($0.flags.rawValue)] + [$0.kind == .down ? 1 : $0.kind == .up ? 2 : 0] } } }
    XCTAssertEqual(shape(keyed), shape(typed), "the same key codes, flags and event kinds as the default")
    XCTAssertEqual(keyed.map { $0.first { $0.kind == .down }?.keyCode }, [15, 40, returnKeyCode])
  }

  func testKeyCodesOnlyKeepsTheLayoutsModifiers() throws {
    // A layout whose r and k sit under Option (as the 2-Set Hangul layout's do): the press keeps the mask.
    let optioned: (UInt16) -> KeyPress? = { unit in
      [UInt16(0x72): KeyPress(keyCode: 15, modifiers: .option), 0x6B: KeyPress(keyCode: 40, modifiers: .option)][unit]
    }
    let units = try XCTUnwrap(keystrokeUnits("rk", mode: .keyCodesOnly, press: optioned))
    XCTAssertEqual(units.map { $0.first { $0.kind == .down }?.flags }, [.maskAlternate, .maskAlternate])
    XCTAssertTrue(units.joined().allSatisfy { $0.text == nil })
  }

  func testKeyCodesOnlyRefusesACharacterTheLayoutCannotKey() {
    XCTAssertNil(keystrokeUnits("r가", mode: .keyCodesOnly, press: latin), "가 could only go as a string; nothing is sent")
    XCTAssertNotNil(keystrokeUnits("r가", mode: .typed, press: latin), "the default sends it as a string run, as today")
  }

  func testThePressesAsTheProbeReportsThem() throws {
    let units = try XCTUnwrap(keystrokeUnits("rk", mode: .typed, press: latin))
    XCTAssertEqual(pressesWire(units) as NSArray, [["keyCode": 15, "flags": 0, "unicode": "r"], ["keyCode": 40, "flags": 0, "unicode": "k"]] as NSArray)
    let keyed = try XCTUnwrap(keystrokeUnits("rk", mode: .keyCodesOnly, press: { KeyPress(keyCode: $0 == 0x72 ? 15 : 40, modifiers: .option) }))
    XCTAssertEqual(pressesWire(keyed) as NSArray, [["keyCode": 15, "flags": Int(CGEventFlags.maskAlternate.rawValue), "unicode": NSNull()],
                                                     ["keyCode": 40, "flags": Int(CGEventFlags.maskAlternate.rawValue), "unicode": NSNull()]] as NSArray)
  }
  // A layout under which r and k sit under Option and nothing else keys: the fixed codes never consult it.
  private let hangul: (UInt16) -> KeyPress? = { unit in
    [UInt16(0x72): KeyPress(keyCode: 15, modifiers: .option), 0x6B: KeyPress(keyCode: 40, modifiers: .option)][unit]
  }

  func testAnsiKeysAreTheVendorsFixedCodesWithNoFlagsAndNoString() throws {
    let units = try XCTUnwrap(keystrokeUnits("rk\n", mode: .ansiKeys, press: hangul))
    XCTAssertEqual(units.map { $0.first { $0.kind == .down }?.keyCode }, [0x0F, 0x28, returnKeyCode], "press_key's table: r, k, Return")
    XCTAssertEqual(units.map { $0.first { $0.kind == .down }?.keyCode }, ["r", "k", "Return"].map { keyTable[$0]?.keyCode })
    XCTAssertTrue(units.joined().allSatisfy { $0.text == nil }, "no string on any event")
    XCTAssertTrue(units.joined().filter { $0.kind != .restore }.allSatisfy { $0.flags.isEmpty }, "no modifier flag on any event")
    XCTAssertEqual(units.map(\.count), [4, 4, 4], "the vendor's four events per press")
  }

  func testAnsiKeysRefuseACharacterOutsideTheTableOrUnderAModifier() {
    XCTAssertNil(keystrokeUnits("r가", mode: .ansiKeys, press: latin), "가 has no fixed key")
    XCTAssertNil(keystrokeUnits("R", mode: .ansiKeys, press: latin), "R is r under Shift: a modifier flag")
    XCTAssertNil(keystrokeUnits("r k", mode: .ansiKeys, press: latin), "a space is named, not keyed by its character")
    XCTAssertNotNil(keystrokeUnits("09az", mode: .ansiKeys, press: { _ in nil }), "digits and lower-case letters need no layout")
  }

  // MARK: Key specs (`--keys`, MAWS P4-B2's L6/L7)

  func testTheKeysArgumentsArePressKeysKeyStringOneSpecPerArgument() throws {
    let keys = try KeystrokeRequest.parse(base + ["--keys", "r", "k", "BackSpace", "k"])
    XCTAssertEqual(keys, KeystrokeRequest(pid: 600, bounds: CGRect(x: 400, y: 20, width: 600, height: 800), at: nil, mode: .keySpecs, text: "r k BackSpace k"))
    XCTAssertEqual(try KeystrokeRequest.parse(["r", "--keys"] + base + ["alt+Return"]).text, "r alt+Return", "flags in any order")
  }

  func testKeySpecsArePressKeysGrammarAndTable() throws {
    let units = try keySpecUnits("r k BackSpace k")
    XCTAssertEqual(units.count, 4, "one unit per spec")
    XCTAssertEqual(units.map { $0.first { $0.kind == .down }?.keyCode }, [0x0F, 0x28, 0x33, 0x28])
    XCTAssertEqual(try keySpecUnits("r k").map { $0.first { $0.kind == .down }?.keyCode }, ["r", "k"].map { keyTable[$0]?.keyCode },
                   "letters are press_key's fixed ANSI codes, as --ansi-keys keys them")
    let named: [(String, CGKeyCode)] = [("BackSpace", 0x33), ("Left", 0x7B), ("Right", 0x7C), ("Return", 0x24), ("Escape", 0x35)]
    for (name, code) in named {
      let unit = try XCTUnwrap(try keySpecUnits(name).first, name)
      XCTAssertEqual(unit.first { $0.kind == .down }?.keyCode, code, name)
      XCTAssertEqual(unit.first { $0.kind == .down }?.flags, [], name)
    }
    let chord = try XCTUnwrap(try keySpecUnits("alt+Return").first)
    XCTAssertEqual(chord.first { $0.kind == .down }?.keyCode, 0x24)
    XCTAssertEqual(chord.first { $0.kind == .down }?.flags, alt, "option+Return, spelled in press_key's modifier names")
  }

  func testAnUnknownOrUnparseableSpecRefuses() {
    for spec in ["r Bogus", "option+Return", "ctrl++", "a+b"] {
      XCTAssertThrowsError(try keySpecUnits(spec), spec) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "invalidKey", spec)
      }
    }
  }

  func testAPlainLetterOrNamedKeyIsItsKeyDownAndUpAlone() throws {
    for (spec, code) in [("r", CGKeyCode(0x0F)), ("BackSpace", 0x33)] {
      let events = try XCTUnwrap(try keySpecUnits(spec).first, spec)
      XCTAssertEqual(events, [KeyEvent(kind: .down, keyCode: code, flags: [], text: nil), KeyEvent(kind: .up, keyCode: code, flags: [], text: nil)],
                     "a keyboard sends no flags-changed event without a modifier")
    }
  }

  // A keyboard's flags: each modifier's generic mask with its left-hand device bit (NX_DEVICEL…KEYMASK).
  private let alt = CGEventFlags(rawValue: 0x80000 | 0x20), ctl = CGEventFlags(rawValue: 0x40000 | 0x01)
  private let shf = CGEventFlags(rawValue: 0x20000 | 0x02)

  func testAChordPostsAsAKeyboardDoes() throws {
    let option = CGKeyCode(0x3A)
    XCTAssertEqual(alt.rawValue, 0x80020)
    XCTAssertEqual(try keySpecUnits("alt+Return").first, [
      KeyEvent(kind: .flags, keyCode: option, flags: alt, text: nil),
      KeyEvent(kind: .down, keyCode: returnKeyCode, flags: alt, text: nil),
      KeyEvent(kind: .up, keyCode: returnKeyCode, flags: alt, text: nil),
      KeyEvent(kind: .flags, keyCode: option, flags: [], text: nil),
    ])
    let control = CGKeyCode(0x3B), shift = CGKeyCode(0x38)
    XCTAssertEqual(try keySpecUnits("ctrl+shift+Tab").first, [
      KeyEvent(kind: .flags, keyCode: control, flags: ctl, text: nil),
      KeyEvent(kind: .flags, keyCode: shift, flags: ctl.union(shf), text: nil),
      KeyEvent(kind: .down, keyCode: 0x30, flags: ctl.union(shf), text: nil),
      KeyEvent(kind: .up, keyCode: 0x30, flags: ctl.union(shf), text: nil),
      KeyEvent(kind: .flags, keyCode: shift, flags: ctl, text: nil),
      KeyEvent(kind: .flags, keyCode: control, flags: [], text: nil),
    ], "each modifier goes down in turn and comes up in reverse, every event carrying the flags then held")
    XCTAssertEqual(try keySpecUnits("R").first?.map(\.keyCode), [shift, 0x0F, 0x0F, shift], "an upper-case letter is r under Shift")
    XCTAssertEqual(try keySpecUnits("shift").first, [KeyEvent(kind: .flags, keyCode: shift, flags: shf, text: nil),
                                                      KeyEvent(kind: .flags, keyCode: shift, flags: [], text: nil)])
    XCTAssertTrue(try keySpecUnits("r BackSpace alt+Return ctrl+shift+Tab").joined().allSatisfy { $0.text == nil }, "no string on any event")
    XCTAssertFalse(try keySpecUnits("alt+Return").joined().contains { $0.kind == .restore }, "every flag is explicit, none read back")
  }

  func testTheMadeEventsAreAKeyboardsTypesAndKeyCodes() throws {
    let poster = EventPoster(source: nil) { _ in }
    let events = try XCTUnwrap(try keySpecUnits("alt+Return").first).map { try XCTUnwrap(poster.event($0)) }
    XCTAssertEqual(events.map(\.type), [.flagsChanged, .keyDown, .keyUp, .flagsChanged])
    XCTAssertEqual(events.map { $0.getIntegerValueField(.keyboardEventKeycode) }, [0x3A, 0x24, 0x24, 0x3A])
    XCTAssertEqual(events.map(\.flags).map { $0.intersection([.maskAlternate, .maskShift, .maskControl, .maskCommand, CGEventFlags(rawValue: 0x2B)]) },
                   [alt, alt, alt, []])
    let pressKeys = try XCTUnwrap(poster.event(KeyEvent(kind: .flags, keyCode: 0, flags: .maskCommand, text: nil)))
    XCTAssertEqual(pressKeys.getIntegerValueField(.keyboardEventKeycode), 0, "press_key's combined flags event keeps key code 0")
  }

  func testTheKeysReportSeparatesTheFlagsChangedEvents() throws {
    let units = try keySpecUnits("r alt+Return")
    XCTAssertEqual(pressesWire(units) as NSArray, [["keyCode": 0x0F, "flags": 0, "unicode": NSNull()],
                                                   ["keyCode": 0x24, "flags": 0x80020, "unicode": NSNull()]] as NSArray)
    XCTAssertEqual(flagsChangedWire(units) as NSArray, [[], [["keyCode": 0x3A, "flags": 0x80020],
                                                             ["keyCode": 0x3A, "flags": 0]]] as NSArray)
  }

  func testPressKeysEventsKeepTheGenericFlagsAlone() throws {
    // press_key's own events are untouched by the probe's device bits: the generic mask only, read back from the made
    // events too.
    let press = try XCTUnwrap(try parseKeySequence("alt+Return").first)
    let events = keyPressEvents(press)
    XCTAssertEqual(events, [
      KeyEvent(kind: .flags, keyCode: 0, flags: .maskAlternate, text: nil),
      KeyEvent(kind: .down, keyCode: returnKeyCode, flags: .maskAlternate, text: nil),
      KeyEvent(kind: .up, keyCode: returnKeyCode, flags: .maskAlternate, text: nil),
      KeyEvent(kind: .restore, keyCode: 0, flags: [], text: nil),
    ])
    let poster = EventPoster(source: nil) { _ in }
    let made = try events.prefix(3).map { try XCTUnwrap(poster.event($0)) }
    XCTAssertEqual(made.map { $0.flags.rawValue & 0xFF }, [0, 0, 0], "no device bit on press_key's events")
    XCTAssertEqual(made.map { $0.flags.contains(.maskAlternate) }, [true, true, true])
  }

  // MARK: The send's own times (ruling 1341's review)

  private let qz: [[KeyEvent]] = [
    [KeyEvent(kind: .down, keyCode: 12, flags: [], text: [0x71]), KeyEvent(kind: .up, keyCode: 12, flags: [], text: [0x71])],
    [KeyEvent(kind: .down, keyCode: 6, flags: [], text: [0x7A]), KeyEvent(kind: .up, keyCode: 6, flags: [], text: [0x7A])],
  ]

  /// When the person's key went out: `sentAt` read immediately before the first event's post and `sentDoneAt`
  /// immediately after it returns, after the front-window check before it; `postedAt` comes before that check, so a
  /// paste key posted during it is not after any event of the probe's. Only the first event is stamped.
  func testTheSendIsStampedAroundTheFirstEventsPostAfterTheGate() {
    var unix: Int64 = 1_700_000_000_000
    var posted: [KeyEvent] = []
    let send = postKeystrokeUnits(qz, gate: { unix += 50; return .open }, post: { posted.append($0); unix += 3; return true },
                                  pause: {}, unixNow: { unix += 1; return unix })
    XCTAssertEqual(send, KeystrokeSend(outcome: .posted, sentAt: 1_700_000_000_051, sentDoneAt: 1_700_000_000_055))
    XCTAssertEqual(posted, qz.flatMap { $0 })
    XCTAssertEqual(send.wire as NSDictionary, ["sentAt": 1_700_000_000_051, "sentDoneAt": 1_700_000_000_055])
  }

  /// A gate that closes before the first unit sends nothing and stamps nothing; one that closes between units keeps the
  /// first event's times; an event that could not be made is no send.
  func testAGateOrAFailedEventStopsTheSendWithTheTimesOfWhatWent() {
    var unix: Int64 = 1_700_000_000_000
    let tick = { () -> Int64 in unix += 1; return unix }
    var gates = 0
    var posted = 0
    let closed = postKeystrokeUnits(qz, gate: { .frontLost }, post: { _ in posted += 1; return true }, pause: {}, unixNow: tick)
    XCTAssertEqual([closed.outcome == .aborted, closed.sentAt == nil, posted == 0], [true, true, true])
    XCTAssertEqual(closed.wire as NSDictionary, [:])
    let between = postKeystrokeUnits(qz, gate: { gates += 1; return gates == 1 ? .open : .frontLost }, post: { _ in posted += 1; return true }, pause: {}, unixNow: tick)
    XCTAssertEqual(between, KeystrokeSend(outcome: .aborted, sentAt: 1_700_000_000_001, sentDoneAt: 1_700_000_000_002))
    XCTAssertEqual(posted, 2)
    let unmade = postKeystrokeUnits(qz, gate: { .open }, post: { _ in false }, pause: {}, unixNow: tick)
    XCTAssertEqual([unmade.outcome == .eventFailed, unmade.sentAt == nil], [true, true])
  }

  // MARK: The gate at the post boundary: the named window holds the keyboard (ruling 1342's follow-up)

  private let named = NamedWindow(pid: 600, bounds: CGRect(x: 400, y: 20, width: 600, height: 800), title: "notes")
  private let elsewhere = CGRect(x: 700, y: 300, width: 420, height: 160)

  private func listed(_ pid: pid_t, layer: Int, _ bounds: CGRect, owner: String? = nil) -> [String: Any] {
    var entry: [String: Any] = [kCGWindowOwnerPID as String: NSNumber(value: pid), kCGWindowLayer as String: NSNumber(value: layer),
                                kCGWindowBounds as String: bounds.dictionaryRepresentation]
    if let owner { entry[kCGWindowOwnerName as String] = owner }
    return entry
  }

  /// The session's chrome above layer 0 (the menu bar, the Dock), never key, and the named window first at layer 0.
  private var session: [[String: Any]] {
    [listed(90, layer: 25, CGRect(x: 0, y: 0, width: 1920, height: 25), owner: "Control Center"),
     listed(91, layer: 24, CGRect(x: 0, y: 0, width: 1920, height: 25), owner: "Window Server"),
     listed(92, layer: 20, CGRect(x: 0, y: 1000, width: 1920, height: 80), owner: "Dock"),
     listed(600, layer: 0, named.bounds, owner: "TextEdit")]
  }

  private var namedHoldsKey: FocusReading { FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: named.bounds, windowTitle: "notes") }

  /// `frontmost`: the frontmost application's pid as read (the named app's unless given; nil inside: unread).
  private func gate(_ windows: [[String: Any]]?, focus: FocusReading? = nil, frontmost: pid_t?? = .some(600), bundles: [pid_t: String] = [:],
                    engine: Set<pid_t> = []) -> KeystrokeGate {
    keystrokeGate(named: named, windows: windows, isEngine: { engine.contains($0) }, bundleId: { bundles[$0] }, focus: focus ?? namedHoldsKey,
                  frontmost: frontmost ?? nil)
  }

  private func refusal(_ result: KeystrokeGate, file: StaticString = #filePath, line: UInt = #line) -> String {
    guard case .refused(let why) = result else { XCTFail("not refused: \(result)", file: file, line: line); return "" }
    return why
  }

  /// Open only with the named window first at layer 0 (the engine's own cursor panels passed over) and holding the key;
  /// another window first at layer 0 is the gate as it always was (`frontLost`).
  func testTheGateOpensOnlyWhenTheNamedWindowIsInFrontAndHoldsTheKeyboard() {
    XCTAssertEqual(gate(session), .open)
    XCTAssertEqual(gate([listed(700, layer: 0, CGRect(x: 0, y: 0, width: 1920, height: 1080))] + session, engine: [700]), .open)
    XCTAssertEqual(gate([listed(610, layer: 0, elsewhere)] + session), .frontLost)
  }

  /// The keys go to the key holder, so a prompt on screen is no refusal by itself: a hosted venue holds UserNotificationCenter
  /// alerts above layer 0 for a whole sitting, clear of the scenes, neither key nor frontmost, and the named window
  /// holding the key is open beside them.
  func testAHeldAlertThatIsNeitherKeyNorFrontLeavesTheGateOpen() {
    let held = [listed(95, layer: 8, CGRect(x: 830, y: 40, width: 260, height: 120), owner: "UserNotificationCenter"),
                listed(95, layer: 8, CGRect(x: 830, y: 180, width: 260, height: 120), owner: "UserNotificationCenter")]
    XCTAssertEqual(gate(held + session, bundles: [95: "com.apple.UserNotificationCenter"]), .open)
    XCTAssertEqual(gate(held + session), .open, "by process name alike")
  }

  /// A system prompt that is the focused or the frontmost application holds, or may hold, the keyboard: refused, named by
  /// its bundle id, or by its window's process name where no bundle id was read.
  func testAPromptThatIsTheFocusedOrFrontmostApplicationRefusesThePost() {
    let prompts: [(pid_t, String, String, Int)] = [(95, "com.apple.UserNotificationCenter", "UserNotificationCenter", 8),
                                                   (96, "com.apple.SecurityAgent", "SecurityAgent", 1000),
                                                   (97, "com.apple.accessibility.universalAccessAuthWarn", "universalAccessAuthWarn", 2000)]
    for (pid, bundle, name, layer) in prompts {
      let windows = [listed(pid, layer: layer, elsewhere, owner: name)] + session
      let focused = FocusReading(appPid: pid, bundleIdentifier: bundle, windowPid: pid, windowFrame: elsewhere)
      XCTAssertTrue(refusal(gate(windows, focus: focused, bundles: [pid: bundle])).contains(bundle), "\(name) focused")
      // Frontmost while the named window still reads as focused: refused by the frontmost reading alone.
      XCTAssertTrue(refusal(gate(windows, frontmost: pid, bundles: [pid: bundle])).contains(bundle), "\(name) frontmost")
      XCTAssertTrue(refusal(gate(windows, frontmost: pid)).contains(name), "\(name) frontmost, by process name")
    }
    // A prompt app frontmost with no window listed is still refused, by its bundle id.
    XCTAssertTrue(refusal(gate(session, frontmost: 96, bundles: [96: "com.apple.SecurityAgent"])).contains("com.apple.SecurityAgent"))
  }

  /// The frontmost application receives the keys: any other one refuses, though Accessibility names the named window as
  /// focused, whether it owns a window above layer 0, only windows behind the named one, or none listed at all.
  func testAnyOtherFrontmostApplicationRefusesThePost() {
    let floating = listed(610, layer: 3, elsewhere, owner: "Helper")
    XCTAssertTrue(refusal(gate([floating] + session, frontmost: 610)).contains("Helper"))
    XCTAssertEqual(gate([floating] + session), .open, "neither key nor front")
    XCTAssertTrue(refusal(gate(session + [listed(611, layer: 0, elsewhere, owner: "Notes")], frontmost: 611)).contains("frontmost"),
                  "a newly active ordinary app, its window behind")
    XCTAssertTrue(refusal(gate(session, frontmost: 612)).contains("pid 612"), "an unidentified frontmost app with no window listed")
  }

  /// The key held by any other window, whatever its layer or owner, refuses: another app's, or another of the named app's.
  func testAKeyWindowThatIsNotTheNamedOneRefusesThePost() {
    let floating = listed(610, layer: 3, elsewhere, owner: "Helper")
    let other = FocusReading(appPid: 610, bundleIdentifier: nil, windowPid: 610, windowFrame: elsewhere)
    XCTAssertTrue(refusal(gate([floating] + session, focus: other)).contains("does not hold the keyboard"))
    XCTAssertTrue(refusal(gate(session + [listed(610, layer: 0, elsewhere)], focus: other)).contains("does not hold the keyboard"))
    let panel = FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: elsewhere)
    XCTAssertTrue(refusal(gate(session, focus: panel)).contains("does not hold the keyboard"))
  }

  /// What cannot be read refuses: the window list, the focused application or its focused window, or the frontmost
  /// application.
  func testAnUnreadableListOrKeyHolderRefusesThePost() {
    XCTAssertTrue(refusal(gate(session, frontmost: .some(nil))).contains("frontmost application could not be read"))
    XCTAssertTrue(refusal(gate(nil)).contains("window list could not be read"))
    XCTAssertTrue(refusal(gate(session, focus: FocusReading(appPid: nil, bundleIdentifier: nil, windowPid: nil, windowFrame: nil))).contains("could not be read"))
    XCTAssertTrue(refusal(gate(session, focus: FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: nil))).contains("could not be read"))
  }

  /// A refusal at a boundary posts nothing from there on and keeps its reason; the answer carries it apart from a gate
  /// that found the front taken (`aborted`) and from any error, with exit status 6.
  func testARefusalPostsNothingFromItsBoundaryAndTheAnswerSaysWhy() {
    var unix: Int64 = 1_700_000_000_000
    let tick = { () -> Int64 in unix += 1; return unix }
    var posted = 0
    let first = postKeystrokeUnits(qz, gate: { .refused("a system prompt") }, post: { _ in posted += 1; return true }, pause: {}, unixNow: tick)
    XCTAssertEqual([first.outcome == .refused("a system prompt"), first.sentAt == nil, posted == 0], [true, true, true])
    var gates = 0
    let second = postKeystrokeUnits(qz, gate: { gates += 1; return gates == 1 ? .open : .refused("the key") }, post: { _ in posted += 1; return true },
                                    pause: {}, unixNow: tick)
    XCTAssertEqual(second, KeystrokeSend(outcome: .refused("the key"), sentAt: 1_700_000_000_001, sentDoneAt: 1_700_000_000_002))
    XCTAssertEqual(posted, 2)
    let (answer, status) = keystrokeAnswer(first, report: ["mode": "typed"], postedAt: 1_700_000_000_000, units: 2, size: ["chars": 2])
    XCTAssertEqual(status, 6)
    XCTAssertEqual(answer as NSDictionary, ["mode": "typed", "postedAt": 1_700_000_000_000, "units": 2, "refused": "a system prompt"])
    let (during, _) = keystrokeAnswer(second, report: [:], postedAt: 1_700_000_000_000, units: 2, size: [:])
    XCTAssertEqual(during as NSDictionary, ["postedAt": 1_700_000_000_000, "units": 2, "refused": "the key",
                                            "sentAt": 1_700_000_000_001, "sentDoneAt": 1_700_000_000_002])
    let (lost, lostStatus) = keystrokeAnswer(KeystrokeSend(outcome: .aborted), report: [:], postedAt: 5, units: 2, size: [:])
    XCTAssertEqual([lost as NSDictionary, lostStatus as Int32 as NSNumber], [["postedAt": 5, "aborted": true, "units": 2] as NSDictionary, 4 as NSNumber])
    let (done, doneStatus) = keystrokeAnswer(KeystrokeSend(outcome: .posted, sentAt: 7, sentDoneAt: 8), report: [:], postedAt: 5, units: 2, size: ["chars": 2])
    XCTAssertEqual(done as NSDictionary, ["postedAt": 5, "units": 2, "chars": 2, "sentAt": 7, "sentDoneAt": 8])
    XCTAssertEqual(doneStatus, 0)
  }

  // MARK: The frontmost application read fresh at each boundary (HIGH round 2, P1-2)

  /// The main run loop is serviced before either reading, so every activation delivered by then is applied; the reading
  /// counts only when the last activation notification and NSWorkspace's property agree. Disagreement is the window in
  /// which the property still names the previous app (CursorSystem's FrontmostApp: 1-17 ms): unread, so the gate refuses.
  func testTheFrontmostApplicationCountsOnlyWhenTheNotificationAndTheWorkspaceAgreeAfterTheRunLoopIsServiced() {
    var steps: [String] = []
    var notified: pid_t? = 600
    var property: pid_t? = 600
    var idle = true
    let read = { freshFrontmost(service: { steps.append("service"); return idle }, notified: { steps.append("notified"); return notified },
                                property: { steps.append("property"); return property }) }
    XCTAssertEqual(read(), 600)
    XCTAssertEqual(steps.first, "service", "the run loop serviced before anything is read")
    // An alert took the front: the notification names it, the property still the previous app.
    notified = 95
    XCTAssertNil(read())
    property = 95
    XCTAssertEqual(read(), 95, "caught up: the alert, which the gate then refuses as frontmost")
    notified = nil
    XCTAssertNil(read())
    notified = 600
    property = nil
    XCTAssertNil(read())
    // The run loop's budget spent with sources still handled: an activation may be queued behind them, so both readings
    // agreeing on the previous app proves nothing. Unread.
    property = 600
    idle = false
    XCTAssertNil(read())
  }

  /// The service reaches idle, or says it did not: every pass handling a source exhausts the budget.
  func testServicingTheRunLoopReportsWhetherItReachedIdle() {
    var passes = 0
    XCTAssertTrue(serviceRunLoop(budget: 5) { passes += 1; return passes < 3 })
    XCTAssertEqual(passes, 3)
    passes = 0
    XCTAssertFalse(serviceRunLoop(budget: 5) { passes += 1; return true })
    XCTAssertEqual(passes, 5)
  }

  // MARK: The send stamped around the key down (HIGH round 2, P1-3)

  /// A typed unit opens with a flags-changed event (keyPressEvents: flags, down, up, restore), which the engine's
  /// intervention monitor does not see (interventionEventMask). The send is stamped around the first key down, so a
  /// scheduling gap after the flags post leaves the paste's keys in it before the person's key, as the monitor sees it.
  func testTheSendIsStampedAroundTheFirstKeyDownNotTheFlagsBeforeIt() {
    let typed = [keyPressEvents(KeyPress(keyCode: 12, modifiers: []), text: [0x71]), keyPressEvents(KeyPress(keyCode: 6, modifiers: []), text: [0x7A])]
    XCTAssertEqual(typed[0].map(\.kind), [.flags, .down, .up, .restore], "the unit as typed")
    var unix: Int64 = 1_700_000_000_000
    let send = postKeystrokeUnits(typed, gate: { .open }, post: { event in
      unix += event.kind == .flags ? 40 : 2  // descheduled for 40 ms after the flags post
      return true
    }, pause: {}, unixNow: { unix += 1; return unix })
    XCTAssertEqual(send, KeystrokeSend(outcome: .posted, sentAt: 1_700_000_000_041, sentDoneAt: 1_700_000_000_044))
  }

  // MARK: The key holder revalidated at the key down (HIGH round 3, S1)

  /// The key-down check: a fresh frontmost application and Accessibility's focused application, both the named app's.
  func testTheKeyDownCheckRefusesAnyChangeOrAnUnreadHolder() {
    let held = namedHoldsKey
    let alert = FocusReading(appPid: 95, bundleIdentifier: nil, windowPid: 95, windowFrame: elsewhere)
    XCTAssertEqual(keyDownCheck(named: named, frontmost: 600, focus: held), .open)
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: alert)).contains("pid 95"))
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 95, focus: held)).contains("pid 95"))
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: nil, focus: held)).contains("could not be read"))
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: FocusReading(appPid: nil, bundleIdentifier: nil, windowPid: nil, windowFrame: nil)))
      .contains("could not be read"))
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: nil)))
      .contains("could not be read"))
  }

  // MARK: The named window's identity: pid, bounds and title (the closing check's r5 item 1)

  /// Two windows of the named app with the same bounds, told apart by their titles alone: the other one holding the
  /// key is refused at the unit's gate and at the key down; a title that cannot be read refuses there too.
  func testTwoSameBoundsWindowsOfTheNamedAppAreToldApartByTitle() {
    let twin = FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: named.bounds, windowTitle: "notes 2")
    XCTAssertTrue(refusal(gate(session, focus: twin)).contains("does not hold the keyboard"))
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: twin)).contains("not the named one"))
    let untitled = FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: named.bounds, windowTitle: nil)
    XCTAssertTrue(refusal(gate(session, focus: untitled)).contains("title could not be read"))
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: untitled)).contains("title could not be read"))
    // A named window whose title was never read opens nothing.
    let unread = NamedWindow(pid: 600, bounds: named.bounds)
    XCTAssertTrue(refusal(keystrokeGate(named: unread, windows: session, isEngine: { _ in false }, bundleId: { _ in nil }, focus: namedHoldsKey, frontmost: 600))
      .contains("title"))
    XCTAssertTrue(refusal(keyDownCheck(named: unread, frontmost: 600, focus: namedHoldsKey)).contains("title"))
  }

  /// The named window's title, read once before anything is sent from its application's windows by pid and bounds:
  /// exactly one window at those bounds, its title read; two at the same bounds cannot be told apart, so nothing goes.
  func testTheNamedTitleIsReadFromTheOneWindowAtTheNamedBounds() {
    let at = named.bounds
    XCTAssertEqual(namedWindowTitle([(frame: elsewhere, title: "other"), (frame: at, title: "notes")], bounds: at), .success("notes"))
    XCTAssertEqual(namedWindowTitle([(frame: at, title: "")], bounds: at), .success(""), "an empty title is a title")
    func why(_ result: Result<String, TitleRefusal>) -> String { if case .failure(let r) = result { return r.message }; XCTFail("not refused"); return "" }
    XCTAssertTrue(why(namedWindowTitle([(frame: at, title: "notes"), (frame: at, title: "notes 2")], bounds: at)).contains("same bounds"))
    XCTAssertTrue(why(namedWindowTitle([(frame: at, title: nil)], bounds: at)).contains("title could not be read"))
    XCTAssertTrue(why(namedWindowTitle([(frame: elsewhere, title: "other")], bounds: at)).contains("not among"))
    XCTAssertTrue(why(namedWindowTitle(nil, bounds: at)).contains("could not be read"))
  }

  /// Ruling 1362 (r6 item 4): the window is bound when the harness selected it, by its title's hash, not when the probe
  /// wakes: a window of the same app that took the named bounds during the wait (the selected one closed or moved) has
  /// another title, so nothing is sent; the selected one's title is the one the gate and every key down then check.
  func testTheTitleIsTheOneTheHarnessSelectedNotWhateverHoldsTheBoundsAfterTheWait() {
    let at = named.bounds
    func why(_ result: Result<String, TitleRefusal>) -> String { if case .failure(let r) = result { return r.message }; XCTFail("not refused"); return "" }
    XCTAssertEqual(selectedWindowTitle([(frame: at, title: "notes")], bounds: at, titleHash: valueHash("notes")), .success("notes"))
    XCTAssertTrue(why(selectedWindowTitle([(frame: at, title: "notes 2")], bounds: at, titleHash: valueHash("notes"))).contains("not the window the harness selected"))
    // The listing's own refusals stand (two at the bounds, a title unread).
    XCTAssertTrue(why(selectedWindowTitle([(frame: at, title: "notes"), (frame: at, title: "notes")], bounds: at, titleHash: valueHash("notes"))).contains("same bounds"))
    XCTAssertTrue(why(selectedWindowTitle([(frame: at, title: nil)], bounds: at, titleHash: valueHash("notes"))).contains("title could not be read"))
    // No hash given (a harness that selects no title): the listing's title, as before.
    XCTAssertEqual(selectedWindowTitle([(frame: at, title: "notes 2")], bounds: at, titleHash: nil), .success("notes 2"))
  }

  // MARK: A sheet on the named window (ruling 1383)

  /// The named window's sheet: a window of its own in the window list, in front of the window it lies on.
  private let sheetFrame = CGRect(x: 505, y: 48, width: 390, height: 318)
  private var sheetUp: [[String: Any]] { [listed(600, layer: 0, sheetFrame, owner: "TextEdit")] + session }
  private var namedParent: ParentWindow { ParentWindow(pid: 600, frame: named.bounds, title: "notes") }
  /// The front layer-0 window a key down reads fresh: the sheet itself.
  private var sheetInFront: () -> [String: Any]? { { self.listed(600, layer: 0, self.sheetFrame) } }
  /// The focused window a sheet (by default; `role` another), its own title unread as a sheet's reads, lying on `parent`.
  private func sheet(on parent: ParentWindow?, role: String? = "AXSheet", pid: pid_t = 600) -> FocusReading {
    FocusReading(appPid: pid, bundleIdentifier: nil, windowPid: pid, windowFrame: sheetFrame, windowTitle: nil, windowRole: role, sheetParent: parent)
  }
  private func opens(_ result: KeystrokeGate) -> Bool {
    switch result { case .open, .openThroughSheet: return true; case .frontLost, .refused: return false }
  }

  /// A focused sheet in front whose AXParent is the named window by its pid, bounds and title holds the named window's
  /// keyboard, at the unit's gate and at every key down alike; the send records the sheet's own frame, and so does the
  /// answer. The sheet must be the window in front: one behind another window of the app is the front lost.
  func testASheetWhoseParentIsTheNamedWindowHoldsItsKeyboard() {
    let focused = sheet(on: namedParent)
    XCTAssertEqual(gate(sheetUp, focus: focused), .openThroughSheet(sheetFrame))
    XCTAssertEqual(keyDownCheck(named: named, frontmost: 600, focus: focused, front: sheetInFront), .openThroughSheet(sheetFrame))
    XCTAssertEqual(gate([listed(600, layer: 0, elsewhere)] + sheetUp, focus: focused), .frontLost, "the sheet not in front")
    let typed = [keyPressEvents(KeyPress(keyCode: 12, modifiers: []), text: [0x71]), keyPressEvents(KeyPress(keyCode: 6, modifiers: []), text: [0x7A])]
    let send = postKeystrokeUnits(typed, gate: { self.gate(self.sheetUp, focus: focused) }, keyDown: { keyDownCheck(named: self.named, frontmost: 600, focus: focused, front: self.sheetInFront) },
                                  post: { _ in true }, pause: {}, unixNow: { 7 })
    XCTAssertEqual(send.outcome, .posted)
    XCTAssertEqual(send.throughSheet, [sheetFrame])
    let (answer, status) = keystrokeAnswer(send, report: [:], postedAt: 5, units: 2, size: ["chars": 2])
    XCTAssertEqual(status, 0)
    XCTAssertEqual(answer["throughSheet"] as? [[String: Double]], [["x": 505, "y": 48, "width": 390, "height": 318]])
    let (plain, _) = keystrokeAnswer(KeystrokeSend(outcome: .posted, sentAt: 7, sentDoneAt: 8), report: [:], postedAt: 5, units: 2, size: [:])
    XCTAssertNil(plain["throughSheet"], "a send through the named window itself records none")
  }

  /// A sheet on another window refuses at the gate and at the key down: another document of the named app (the same
  /// pid, another frame or another title), a parent in another process, or a sheet in another process.
  func testASheetOnAnotherWindowRefuses() {
    let others = [ParentWindow(pid: 600, frame: elsewhere, title: "notes"), ParentWindow(pid: 600, frame: named.bounds, title: "notes 2"),
                  ParentWindow(pid: 610, frame: named.bounds, title: "notes")]
    for parent in others {
      XCTAssertFalse(opens(gate(sheetUp, focus: sheet(on: parent))), "\(parent)")
      XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: sheet(on: parent), front: sheetInFront)).contains("not the named one"), "\(parent)")
    }
    let foreign = sheet(on: ParentWindow(pid: 610, frame: named.bounds, title: "notes"), pid: 610)
    XCTAssertFalse(opens(gate([listed(610, layer: 0, sheetFrame)] + session, focus: foreign)))
    XCTAssertFalse(opens(keyDownCheck(named: named, frontmost: 600, focus: foreign, front: { self.listed(610, layer: 0, self.sheetFrame) })))
  }

  /// A sheet whose AXParent could not be read, or whose parent's title could not be read, refuses at the gate and at the
  /// key down: nothing ties it to the named window.
  func testASheetWhoseParentCannotBeReadRefuses() {
    for parent in [nil, ParentWindow(pid: nil, frame: nil, title: nil), ParentWindow(pid: 600, frame: named.bounds, title: nil)] as [ParentWindow?] {
      XCTAssertFalse(opens(gate(sheetUp, focus: sheet(on: parent))), "\(String(describing: parent))")
      XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: sheet(on: parent), front: sheetInFront)).contains("could not be read"), "\(String(describing: parent))")
    }
  }

  /// A focused window over the named one that is no sheet refuses at the gate and at the key down, whatever parent it
  /// names: an ordinary window, a floating panel, or one whose role could not be read.
  func testAWindowOverTheNamedOneThatIsNoSheetRefuses() {
    for role in ["AXWindow", "AXFloatingWindow", nil] as [String?] {
      XCTAssertFalse(opens(gate(sheetUp, focus: sheet(on: namedParent, role: role))), "\(String(describing: role))")
      XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: sheet(on: namedParent, role: role), front: sheetInFront)).contains("not the named one"), "\(String(describing: role))")
    }
  }

  /// HIGH review P1-1: the key down judges the front window as the gate does (`frontHolds`), read fresh: Accessibility
  /// naming the bound document's sheet focused while another window is the front layer-0 one (or none is read) is the
  /// front lost, and the send stops there with no key down posted.
  func testAKeyDownThroughASheetThatIsNotInFrontStops() {
    let focused = sheet(on: namedParent)
    let another: () -> [String: Any]? = { self.listed(600, layer: 0, self.elsewhere) }
    XCTAssertEqual(keyDownCheck(named: named, frontmost: 600, focus: focused, front: sheetInFront), .openThroughSheet(sheetFrame))
    XCTAssertEqual(keyDownCheck(named: named, frontmost: 600, focus: focused, front: another), .frontLost)
    XCTAssertEqual(keyDownCheck(named: named, frontmost: 600, focus: focused, front: { nil }), .frontLost, "a front unread")
    let typed = [keyPressEvents(KeyPress(keyCode: 12, modifiers: []), text: [0x71])]
    var posted: [KeyEvent.Kind] = []
    let send = postKeystrokeUnits(typed, gate: { .open }, keyDown: { keyDownCheck(named: self.named, frontmost: 600, focus: focused, front: another) },
                                  post: { posted.append($0.kind); return true }, pause: {})
    XCTAssertEqual(send.outcome, .aborted)
    XCTAssertFalse(posted.contains(.down), "\(posted)")
  }

  /// HIGH review P1-2: a title is the bound one by its bytes, never by Swift's canonical equivalence: a window, or a
  /// sheet's parent, titled with the decomposed spelling of the bound precomposed title (equal as Swift Strings, another
  /// SHA-256) is another window, at the gate and at the key down.
  func testATitleIsTheBoundOneByItsBytesNotByCanonicalEquivalence() {
    let bound = "Caf\u{E9}", decomposed = "Cafe\u{301}"
    XCTAssertEqual(bound, decomposed, "the premise: String == is canonical equivalence")
    XCTAssertNotEqual(valueHash(bound), valueHash(decomposed))
    let cafe = NamedWindow(pid: 600, bounds: named.bounds, title: bound)
    func gateOf(_ windows: [[String: Any]], _ focus: FocusReading) -> KeystrokeGate {
      keystrokeGate(named: cafe, windows: windows, isEngine: { _ in false }, bundleId: { _ in nil }, focus: focus, frontmost: 600)
    }
    let window = { (title: String) in FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: self.named.bounds, windowTitle: title) }
    XCTAssertEqual(gateOf(session, window(bound)), .open)
    XCTAssertFalse(opens(gateOf(session, window(decomposed))))
    XCTAssertFalse(opens(keyDownCheck(named: cafe, frontmost: 600, focus: window(decomposed))))
    let onDecomposed = sheet(on: ParentWindow(pid: 600, frame: named.bounds, title: decomposed))
    XCTAssertEqual(gateOf(sheetUp, sheet(on: ParentWindow(pid: 600, frame: named.bounds, title: bound))), .openThroughSheet(sheetFrame))
    XCTAssertFalse(opens(gateOf(sheetUp, onDecomposed)))
    XCTAssertFalse(opens(keyDownCheck(named: cafe, frontmost: 600, focus: onDecomposed, front: sheetInFront)))
  }

  /// HIGH review P2-7: the sheet itself must be the named pid's: a sheet whose own pid is another, or 0 (a failed pid
  /// read), refuses at the gate and at the key down though the focused application and the parent are the named ones.
  func testASheetWhoseOwnPidIsNotTheNamedOneRefuses() {
    for pid: pid_t in [610, 0] {
      let focus = FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: pid, windowFrame: sheetFrame, windowTitle: nil, windowRole: "AXSheet", sheetParent: namedParent)
      XCTAssertFalse(opens(gate(sheetUp, focus: focus)), "\(pid)")
      XCTAssertFalse(opens(keyDownCheck(named: named, frontmost: 600, focus: focus, front: sheetInFront)), "\(pid)")
    }
  }

  /// Another window of the named app taking the key between the unit's gate and its key down (a second Chrome window):
  /// the application is unchanged, the focused window is not the named one, so the key down does not go.
  func testASameAppWindowSwitchBeforeTheKeyDownStopsIt() {
    let other = FocusReading(appPid: 600, bundleIdentifier: nil, windowPid: 600, windowFrame: elsewhere, windowTitle: "notes")
    XCTAssertTrue(refusal(keyDownCheck(named: named, frontmost: 600, focus: other)).contains("not the named one"))
    let typed = [keyPressEvents(KeyPress(keyCode: 12, modifiers: []), text: [0x71])]
    var switched = false
    var posted: [KeyEvent.Kind] = []
    let send = postKeystrokeUnits(typed, gate: { .open }, keyDown: { keyDownCheck(named: self.named, frontmost: 600, focus: switched ? other : self.namedHoldsKey) },
                                  post: { event in posted.append(event.kind); if event.kind == .flags { switched = true }; return true }, pause: {})
    XCTAssertEqual(posted, [.flags, .restore])
    guard case .refused = send.outcome else { return XCTFail("not refused: \(send.outcome)") }
  }

  /// An alert that takes the keyboard during the gate's own reads (the gate saw the named window) is caught by the check
  /// immediately before the key down: no key down goes, and the unit's flags are restored.
  func testAKeyHolderChangeDuringTheGatesReadsStopsBeforeTheKeyDown() {
    let typed = [keyPressEvents(KeyPress(keyCode: 12, modifiers: []), text: [0x71])]
    var posted: [KeyEvent.Kind] = []
    let send = postKeystrokeUnits(typed, gate: { .open }, keyDown: { .refused("pid 95 is the focused application") },
                                  post: { posted.append($0.kind); return true }, pause: {})
    XCTAssertEqual(send, KeystrokeSend(outcome: .refused("pid 95 is the focused application")))
    XCTAssertEqual(posted, [.flags, .restore], "no key down or up; the flags restored")
  }

  /// One that takes it in the pause between the unit's flags and its key down is caught the same way: the check runs
  /// after the flags post, immediately before the key down, and the send is stamped after it.
  func testAKeyHolderChangeBetweenTheFlagsAndTheKeyDownStopsBeforeTheKeyDown() {
    let typed = [keyPressEvents(KeyPress(keyCode: 12, modifiers: []), text: [0x71])]
    var alert = false
    var steps: [String] = []
    let send = postKeystrokeUnits(typed, gate: { .open }, keyDown: {
      steps.append("check")
      return alert ? .refused("pid 95 is the frontmost application") : .open
    }, post: { event in
      steps.append("\(event.kind)")
      if event.kind == .flags { alert = true }  // the alert takes the keyboard while the probe is descheduled
      return true
    }, pause: {})
    XCTAssertEqual(send.outcome, .refused("pid 95 is the frontmost application"))
    XCTAssertEqual(steps, ["flags", "check", "restore"])
    // Unchanged, the check runs immediately before the key down, then the stamp, then the post.
    var order: [String] = []
    let clear = postKeystrokeUnits(typed, gate: { .open }, keyDown: { order.append("check"); return .open },
                                   post: { order.append("\($0.kind)"); return true }, pause: {}, unixNow: { order.append("stamp"); return 1 })
    XCTAssertEqual(clear.outcome, .posted)
    XCTAssertEqual(order, ["flags", "check", "stamp", "down", "stamp", "up", "restore"])
  }

  /// A chord stopped at its key down releases its modifiers (the flags-changed events after the key up), and nothing else.
  func testAChordStoppedAtItsKeyDownReleasesItsModifiers() throws {
    let chord = try keySpecUnits("alt+r")
    var posted: [KeyEvent] = []
    let send = postKeystrokeUnits(chord, gate: { .open }, keyDown: { .refused("moved") }, post: { posted.append($0); return true }, pause: {})
    XCTAssertEqual(send.outcome, .refused("moved"))
    XCTAssertEqual(posted.map(\.kind), [.flags, .flags])
    XCTAssertEqual(posted.last?.flags, [], "the option key released")
  }

  // MARK: The venue (ruling 1392): a hosted VM's bound record, or nothing is posted

  private let here = MachineIdentity(platformUuid: "6F1A2B3C-0000-4000-8000-00000000ABCD", bootSeconds: 1_796_000_000)
  /// A runner record as setup writes it (scripts/hosted-sittings/runner.mjs runnerRecord), the VM fields given.
  private func record(kind: String = "github-hosted", uuid: String? = "6F1A2B3C-0000-4000-8000-00000000ABCD", bootedAt: String? = "2026-11-30T00:53:20.000Z") -> Data {
    var vm: [String: Any] = ["id": "vm-1"]
    if let uuid { vm["platformUuid"] = uuid }
    if let bootedAt { vm["bootedAt"] = bootedAt }
    let r: [String: Any] = ["kind": kind, "image": ["name": "macos27", "version": "1"], "run": ["id": "1", "attempt": "1"], "vm": vm]
    return try! JSONSerialization.data(withJSONObject: r)
  }

  /// The keystroke probe posts only on the GitHub-hosted VM its runner record was written on, in that boot: a record of
  /// this machine's platform UUID and boot time opens; no record, another kind, a malformed one, another VM or another
  /// boot, or an identity that cannot be read refuses, naming why.
  func testTheProbePostsOnlyOnTheHostedVMItsRecordIsBoundTo() {
    XCTAssertNil(keystrokeVenueRefusal(record: record(), here: here))
    XCTAssertNil(keystrokeVenueRefusal(record: record(bootedAt: "2026-11-30T00:53:20Z"), here: here), "without fractional seconds alike")
    let refusals: [(Data?, MachineIdentity?, String)] = [
      (nil, here, "no runner record"),
      (Data("not json".utf8), here, "not a hosted runner's record"),
      (record(kind: "mini"), here, "not a hosted runner's record"),
      (record(uuid: nil), here, "not a hosted runner's record"),
      (record(bootedAt: "yesterday"), here, "not a hosted runner's record"),
      (record(uuid: "00000000-0000-4000-8000-000000000000"), here, "another VM or in another boot"),
      (record(bootedAt: "2026-11-30T00:53:21.000Z"), here, "another VM or in another boot"),
      (record(), nil, "identity"),
    ]
    for (data, identity, why) in refusals {
      let refused = keystrokeVenueRefusal(record: data, here: identity)
      XCTAssertNotNil(refused, why)
      XCTAssertTrue(refused?.contains(why) == true, "\(refused ?? "nil") lacks \(why)")
      XCTAssertTrue(refused?.contains("GitHub-hosted") == true)
    }
  }

  /// Off the bound venue the probe's entry refuses before its wait and before anything is read or sent: a far `--at`
  /// is not waited out, and the answer is the refusal, exit 6.
  func testTheProbesEntryRefusesOffTheBoundVenueBeforeItsWait() {
    let at = Int64(Date().timeIntervalSince1970 * 1000) + 5_000
    let started = Date()
    let status = Probe.keystroke(["--user-pid", "1", "--user-bounds", "0,0,10,10", "--at", String(at), "q"], venue: { "no runner record on this machine" })
    XCTAssertEqual(status, 6)
    XCTAssertLessThan(Date().timeIntervalSince(started), 1, "refused before the wait")
  }
}
