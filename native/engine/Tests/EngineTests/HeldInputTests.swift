import AppKit
import Darwin
import XCTest
@testable import Engine

final class HeldInputTests: XCTestCase {

  func testOnlyLastDeliveredRevisionCanAuthorizeModifiedClick() throws {
    let lineage = Lineage(observedStart: 42)
    lineage.commit(Revision())
    let raw: [String: Any] = ["element": "t7", "observed_revision": 1, "key": "shift"]
    let gesture = try HeldInput(method: "modified_click", args: raw, lineage: lineage.id)
    XCTAssertEqual(gesture, .click(.element("t7"), .left, .maskShift, 0))
    func permitted(_ revision: Any?, id: String? = nil, start: Int64 = 42, point: Bool = false) -> Bool {
      lineage.permitsHeldClick(id: id ?? lineage.id, revision: revision, start: start, coordinate: point)
    }
    XCTAssertTrue(permitted(1))
    XCTAssertFalse(permitted(1, id: "stale"))
    XCTAssertFalse(permitted(1, start: 43))
    XCTAssertFalse(permitted(1, point: true))
    for invalid: Any? in [nil, NSNull(), false, true, 1.2, "1", 0, 2] { XCTAssertFalse(permitted(invalid)) }
    // The engine committed a second walk but its reply never made it to the caller.
    lineage.commit(Revision())
    XCTAssertFalse(permitted(1))
    XCTAssertTrue(permitted(2))
  }

  func testRefetchCannotTurnAReplacementIntoAnObservedTarget() {
    let walk = Revision()
    walk.recordedAt = 17
    XCTAssertTrue(walk.stillObserved(2, recordedAt: 17))
    XCTAssertFalse(walk.stillObserved(2, recordedAt: 16), "entry carried from a previous walk")
    walk.noteRefetch(2, sameHandle: false, sameIdentity: true)
    walk.noteRefetch(2, sameHandle: true, sameIdentity: true)
    XCTAssertFalse(walk.stillObserved(2, recordedAt: 17), "a retry must not adopt a re-fetched handle")
    XCTAssertTrue(walk.stillObserved(3, recordedAt: 17), "other tokens of the observation remain usable")
    walk.noteRefetch(3, sameHandle: true, sameIdentity: false)
    XCTAssertFalse(walk.stillObserved(3, recordedAt: 17))
  }

  func testCoverageGapRestoresCurrentFlagsEvenBeforeDownAndAccountsForTheEffect() throws {
    let gate = InputAdmission()
    let connection = ConnectionState(id: 2, fd: -1)
    let press = KeyPress(keyCode: 8, modifiers: [.command, .shift])
    for gap in [KeyEvent.Kind.flags, .down] {
      var covered = true
      var guarding = InterventionGuard.reading(app: "test", cleared: 0, now: 0, latest: { nil })
      guarding.covered = { covered }
      var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 0, hidIdleMs: 0, deadline: 300, lineage: nil))
      var real = CGEventFlags.maskControl
      var events = [KeyEvent]()
      let pair = try HeldEvents<KeyEvent>.key(press, make: { $0 }, currentFlags: { real }, restoring: { event, flags in
        KeyEvent(kind: event.kind, keyCode: event.keyCode, flags: flags, text: event.text)
      })
      do {
        try gate.withRequest(exclusive: true) {
          var clock = 0.0
          try pair.deliver(duration: 100, admission: gate, now: { clock }, remaining: { 300 - clock },
                           sleep: { clock += $0; XCTFail("must not sleep after the gap") }, sameProcess: { true },
                           check: { try guarding.checkHeld(duration: 100, listenGranted: { true }) },
                           post: { event in
            meta.posting {
              events.append(event)
              if event.kind == gap { real = .maskAlternate; covered = false }
              return true
            }
          })
        }
        XCTFail("coverage gap must stop the gesture")
      } catch let error as EngineError {
        XCTAssertEqual(withMeta(error, meta).interruption?.effects, [.input])
        XCTAssertEqual(events.map(\.kind), gap == .flags ? [.flags, .restore] : [.flags, .down, .up, .restore])
        XCTAssertEqual(events.last?.flags, .maskAlternate)
        XCTAssertTrue(events.dropLast().allSatisfy { $0.flags == [.maskCommand, .maskShift] })
        if gap == .down { XCTAssertEqual(events[1].keyCode, events[2].keyCode) }
      }
    }
    XCTAssertThrowsError(try HeldEvents<KeyEvent>.key(press, make: { $0.kind == .up ? nil : $0 },
                                                      currentFlags: { [] }, restoring: { event, _ in event }))
  }

  func testRecycledPIDWhileSamplingRestorationFlagsGetsNoEvent() throws {
    let gate = InputAdmission()
    var alive = true
    var clock = 0.0
    var events = [KeyEvent.Kind]()
    let pair = try HeldEvents<KeyEvent>.key(KeyPress(keyCode: 8, modifiers: [.shift]), make: { $0 },
                                              currentFlags: { alive = false; return [] }, restoring: { event, _ in event })
    XCTAssertThrowsError(try gate.withRequest(exclusive: true) {
      try pair.deliver(duration: 1, admission: gate, now: { clock }, remaining: { 500 - clock },
                       sleep: { clock += $0 }, sameProcess: { alive }, check: {}, post: { events.append($0.kind) })
    })
    XCTAssertEqual(events, [.flags, .down, .up])
  }

  func testSocketLossDuringDownReleasesAndRecordsEffectsBeforeReporting() throws {
    var pair: [Int32] = [-1, -1]
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
    defer { close(pair[0]) }
    let connection = ConnectionState(id: 1, fd: pair[0])
    var meta = InputMeta(ExecutionContext(connection: connection, receivedAt: 0, hidIdleMs: 1, deadline: 500, lineage: nil))
    let events = HeldEvents(flags: "flags", down: "down", up: "up", restore: { "restore" })
    let gate = InputAdmission()
    var posted = [String]()
    var clock = 0.0
    do {
      try gate.withRequest(exclusive: true) {
        try events.deliver(duration: 300, admission: gate, now: { clock }, remaining: { 500 - clock },
                           sleep: { clock += $0 }, sameProcess: { true },
                           check: { try checkHeldEnvironment(connected: !heldPeerClosed(connection.fd), frontmost: true) },
                           post: { event in
          meta.posting {
            posted.append(event)
            if event == "down" { close(pair[1]) }
            return true
          }
        })
      }
      XCTFail("peer loss must not be reported as completion")
    } catch let failure as EngineError {
      XCTAssertEqual(failure.errorName, "heldInputUnavailable")
      XCTAssertEqual(posted, ["flags", "down", "up", "restore"])
      XCTAssertLessThanOrEqual(clock, 25)
      XCTAssertEqual(meta.effects.reached, [.input])
      XCTAssertNotNil(meta.endedAt)
    }
  }

  func testOrderlyStopWaitsForReleaseNotForAXPreparation() throws {
    let run = Run()
    let gate = run.gate
    let drained = DispatchSemaphore(value: 0)
    run.afterPost = { event in
      if event == "down" {
        DispatchQueue.global().async {
          gate.stopAndDrain()
          drained.signal()
        }
        let deadline = DispatchTime.now() + 2
        while !gate.stopping, DispatchTime.now() < deadline { usleep(100) }
        XCTAssertTrue(gate.stopping)
      }
      XCTAssertEqual(drained.wait(timeout: .now()), .timedOut)
    }
    XCTAssertThrowsError(try run.deliver())
    XCTAssertEqual(run.events, ["flags", "down", "up", "restore"])
    XCTAssertEqual(drained.wait(timeout: .now() + 2), .success)
    XCTAssertThrowsError(try gate.withRequest(exclusive: true) {})
  }

  func testMonitoringOffOrLostRefusesTimedInput() throws {
    let off = InterventionGuard.off(app: "Fixture")
    XCTAssertThrowsError(try off.checkHeld(duration: 1, listenGranted: { true }))
    XCTAssertNoThrow(try off.checkHeld(duration: 0, listenGranted: { false }))
    var last: AttributedEvent?
    let on = InterventionGuard.reading(app: "Fixture", cleared: 0, now: 0, latest: { last })
    XCTAssertNoThrow(try on.checkHeld(duration: 1, listenGranted: { true }))
    XCTAssertThrowsError(try on.checkHeld(duration: 1, listenGranted: { false }))
    last = AttributedEvent(sequence: 1, at: 1)
    XCTAssertThrowsError(try on.checkHeld(duration: 1, listenGranted: { true })) {
      XCTAssertEqual(($0 as? EngineError)?.errorName, "userIntervened")
    }
  }

  func testBothPointFormsRequireTheRecordedHitAndAUniqueUncoveredWindow() {
    let frame = CGRect(x: 10, y: 15, width: 200, height: 150)
    let window = ListedWindow(number: 17, owner: 42, layer: 0, bounds: frame)
    let overlay = ListedWindow(number: 18, owner: 42, layer: 101, bounds: frame)
    let expected = HeldPoint(element: 5, role: "AXButton", frame: frame, point: CGPoint(x: 20, y: 20),
                             window: 17, windowFrame: frame, pid: 42)
    func check(_ hit: Int? = 5, _ systemHit: Int? = 5, owner: pid_t? = 42, role: String = "AXButton",
               moved: Bool = false, list: [ListedWindow]? = nil) -> Bool {
      expected.matches(hit: hit, systemHit: systemHit, role: role, publicPid: 42, actualPid: owner,
                       frame: moved ? frame.offsetBy(dx: 1, dy: 1) : frame, windows: list ?? [window], engine: 71)
    }
    XCTAssertTrue(check())
    XCTAssertFalse(check(nil))
    XCTAssertFalse(check(4))
    XCTAssertFalse(check(5, nil))
    XCTAssertFalse(check(5, 4))
    XCTAssertFalse(check(owner: nil))
    XCTAssertFalse(check(owner: 44))
    XCTAssertFalse(check(role: "AXMenuItem"))
    XCTAssertFalse(check(moved: true))
    XCTAssertFalse(check(list: []))
    XCTAssertFalse(check(list: [overlay, window]))
    XCTAssertFalse(check(list: [window, window]))
  }

  func testOnlySingleBoundedGesturesReachPreparation() throws {
    func click(_ options: [String: Any]) throws -> HeldInput {
      try HeldInput(method: "modified_click", args: options.merging(["x": 3, "y": 4]) { given, _ in given }, lineage: "last")
    }
    let point = try click(["key": "alt+cmd+shift+ctrl", "mouse_button": 2, "click_count": 1])
    XCTAssertEqual(point, .click(.point(CGPoint(x: 3, y: 4)), .middle, [.maskAlternate, .maskCommand, .maskShift, .maskControl], 0))
    XCTAssertEqual(try HeldInput(method: "modified_click", args: ["element": "t1", "duration_ms": 30_000], lineage: "last"),
                   .click(.element("t1"), .left, [], 30_000))
    for args: [String: Any] in [[:], ["key": ""], ["key": "cmd+a"], ["key": "option+alt"], ["key": "cmd++ctrl"],
                                ["key": "cmd", "click_count": 2], ["duration_ms": 3, "click_count": true],
                                ["key": "cmd", "mouse_button": false], ["key": "cmd", "mouse_button": NSNull()],
                                ["key": "cmd", "element": "t2"], ["y": false, "key": "cmd"], ["key": "cmd", "spikeRoute": "3"]] {
      XCTAssertThrowsError(try click(args), "\(args)")
    }
    for duration: Any in [false, true, NSNull(), "1", 0, 0.1, -1, 30_001, Double.infinity] {
      XCTAssertThrowsError(try click(["key": "cmd", "duration_ms": duration]))
      XCTAssertThrowsError(try HeldInput(method: "held_press_key", args: ["key": "a", "duration_ms": duration], lineage: nil))
    }
    XCTAssertThrowsError(try HeldInput(method: "held_press_key", args: ["key": "a"], lineage: nil))
    for key in ["", "shift", "a b", "a+b", "cmd+cmd+a", "Caps_Lock", "Shift_Lock", "foo", "shift+a+",
                "cmd+alt+Escape", "Super_L+Escape+option+shift", "ctrl+Alt_R+meta+Escape"] {
      XCTAssertThrowsError(try HeldInput(method: "held_press_key", args: ["key": key, "duration_ms": 1], lineage: nil), key)
    }
    XCTAssertEqual(try HeldInput(method: "held_press_key", args: ["key": "shift+option+a", "duration_ms": 1], lineage: nil),
                   .key(KeyPress(keyCode: 0, modifiers: [.shift, .option]), 1))
  }

  func testCompetingClientsNeverWaitOrPostIntoAGesture() throws {
    let gate = InputAdmission()
    var posts = [Int]()
    try gate.withRequest(exclusive: false) {
      try gate.withRequest(exclusive: false) { posts.append(1) }
      XCTAssertThrowsError(try gate.withRequest(exclusive: true) { posts.append(2) })
    }
    try gate.withRequest(exclusive: true) {
      XCTAssertThrowsError(try gate.withRequest(exclusive: false) { posts.append(3) })
      XCTAssertThrowsError(try gate.withRequest(exclusive: true) { posts.append(4) })
    }
    try gate.withRequest(exclusive: false) { posts.append(5) }
    XCTAssertEqual(posts, [1, 5])
  }

  func testClosedPeerEvenBehindUnreadFrameWithoutConsumingIt() throws {
    var pair: [Int32] = [-1, -1]
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
    defer { close(pair[0]) }
    var byte: UInt8 = 42
    XCTAssertFalse(heldPeerClosed(pair[0]))
    XCTAssertEqual(write(pair[1], &byte, 1), 1)
    XCTAssertFalse(heldPeerClosed(pair[0]))
    close(pair[1])
    XCTAssertTrue(heldPeerClosed(pair[0]))
    byte = 0
    XCTAssertEqual(read(pair[0], &byte, 1), 1)
    XCTAssertEqual(byte, 42)
  }

  private final class Run {
    let gate = InputAdmission()
    var now = 0.0
    var deadline = 1_000.0
    var incarnation: Int64? = 5
    var connected = true, monitoring = true, front = true, interrupted = false
    var events = [String]()
    var times = [Double]()
    var afterPost: (String) -> Void = { _ in }
    var tick: () -> Void = {}
    func deliver(key: Bool = true) throws {
      let pair = HeldEvents(flags: key ? "flags" : nil, down: "down", up: "up", restore: key ? { "restore" } : nil)
      try gate.withRequest(exclusive: true) {
        try pair.deliver(duration: 300, admission: gate, now: { self.now }, remaining: { self.deadline - self.now },
                         sleep: { self.now += $0; self.tick() }, sameProcess: { self.incarnation == 5 },
                         check: {
          if self.interrupted { throw userChanged("app") }
          let guardState = InterventionGuard.reading(app: "Fixture", cleared: 0, now: 0, latest: { nil })
          try guardState.checkHeld(duration: 300, listenGranted: { self.monitoring })
          try checkHeldEnvironment(connected: self.connected, frontmost: self.front)
        }, post: { event in
          self.events.append(event)
          self.times.append(self.now)
          self.afterPost(event)
        })
      }
    }
  }

  func testNormalDurationAndNoCompetingInputUntilRestoration() throws {
    for key in [true, false] {
      let run = Run()
      run.afterPost = { [unowned run] _ in
        var posted = false
        try? run.gate.withRequest(exclusive: false) { posted = true }
        XCTAssertFalse(posted)
      }
      try run.deliver(key: key)
      XCTAssertEqual(run.events, key ? ["flags", "down", "up", "restore"] : ["down", "up"])
      XCTAssertEqual(run.times, key ? [0, 0, 300, 300] : [0, 300])
      XCTAssertNoThrow(try run.gate.withRequest(exclusive: false) {})
    }
  }

  func testStopBeforeFirstEffectOrBetweenFlagsAndDown() {
    let stops: [(Run) -> Void] = [{ $0.interrupted = true }, { $0.deadline = 299 }, { $0.connected = false },
                                  { $0.monitoring = false }, { $0.front = false }]
    for stop in stops {
      let before = Run()
      stop(before)
      XCTAssertThrowsError(try before.deliver())
      XCTAssertEqual(before.events, [])
      let run = Run()
      run.afterPost = { [unowned run] event in if event == "flags" { stop(run) } }
      XCTAssertThrowsError(try run.deliver())
      XCTAssertEqual(run.events, ["flags", "restore"])
      XCTAssertLessThanOrEqual(run.now, 25)
    }
  }

  func testStopDuringHoldAndAtCompletionReleasesOriginalOnce() {
    let stops: [(Run) -> Void] = [{ $0.interrupted = true }, { $0.deadline = 90 }, { $0.connected = false },
                                  { $0.monitoring = false }, { $0.front = false }, { $0.incarnation = 6 }]
    for stop in stops {
      for at in [90.0, 300.0] {
        let run = Run()
        run.tick = { [unowned run] in if run.now >= at { stop(run) } }
        XCTAssertThrowsError(try run.deliver())
        XCTAssertEqual(run.events, run.incarnation == 5 ? ["flags", "down", "up", "restore"] : ["flags", "down"])
        XCTAssertLessThanOrEqual(run.now - at, 25)
        XCTAssertNoThrow(try run.gate.withRequest(exclusive: false) {})
      }
    }
  }
}
