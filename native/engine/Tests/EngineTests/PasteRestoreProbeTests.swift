import AppKit
import XCTest
@testable import Engine

// #256. Unbound NSPasteboardItems only: no pasteboard server, event posts, AX or wall-clock sleeps.
// The only input to the policy is the current item's post, callback activity, ownership and deadline.
// In particular it cannot inspect who reads, the pending events, the field, or the score.
private enum Policy {
  case current, fixed(Double), afterEffect(Double), rolling(Double)

  func hold(_ item: Item, on clock: Clock, deadline: Double, owns: () -> Bool) {
    let cap = min(deadline, item.post + 150)
    let ready = clock.now
    while owns(), clock.now < cap {
      let end: Double
      switch self {
      case .current: return
      case .fixed(let floor): end = item.post + floor
      case .afterEffect(let grace): end = ready + grace
      case .rolling(let quiet):
        end = item.active > 0 ? cap : max(item.post + 50, item.last + quiet)
      }
      if clock.now >= end { return }
      clock.step(to: min(cap, end)) // recompute after EACH start, end, failure or copy
    }
  }
}

private final class Clock {
  var now = 0.0
  private var queue: [(at: Double, fire: () -> Void)] = []

  func after(_ delay: Double, _ fire: @escaping () -> Void) {
    queue.append((now + delay, fire))
    queue.sort { $0.at < $1.at } // stable; ties in script order
  }

  func step(to end: Double) {
    precondition(end >= now)
    if let next = queue.first, next.at <= end {
      now = next.at
      while queue.first?.at == now { queue.removeFirst().fire() }
    } else { now = end }
  }

  func sleep(_ ms: Double) {
    let end = now + ms
    while let first = queue.first, first.at <= end { step(to: end) }
    now = end
  }

  func drain() { while let first = queue.first { step(to: first.at) } }
}

private final class Item {
  let local: NSPasteboardItem
  let post: Double
  var active = 0
  var last = -Double.infinity
  var cached = Set<NSPasteboard.PasteboardType>()
  init(_ item: NSPasteboardItem, post: Double) { local = item; self.post = post }
}

private enum Event {
  case lookup // the target handles the key: fetch the CURRENT plain value and insert it
  case hint(NSPasteboard.PasteboardType, span: Double = 0, fails: Bool = false) // no insertion
  case unrelated, copy, stop
}

private typealias Script = [(Double, Event)]
private struct Scene {
  var lines: [Script]
  var typed = false
  var rearm = false // counterfactual: another callback even for an already cached type
  var blind = false
  var atReadback = false // negative control: no passage of time releases the key
  var deadline = 5_000.0
}

private struct Score {
  let exact: Bool
  let previous, newer, wrongLine: Int
  let answer: String
  let restored: Bool
  let held, busy: Double // board unavailable; lock through final read-back / time to answer
  let callbacks, stale, peak: Int

  var falseConfirmation: Bool { answer == "confirmed" && !exact }
}

// PasteboardAccess double. A request already in service may finish on its captured old item;
// a fresh lookup always resolves the current board. Only successful completions signal PasteEffect.
private final class World: PasteboardAccess {
  let scene: Scene
  let policy: Policy
  let clock = Clock()
  let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
  var stopped = false
  var movement = 0
  lazy var effect = PasteEffect(source: scene.blind ? .none : .trusted, read: { [unowned self] in
    scene.blind ? EffectReading() : EffectReading(range: [movement, 0], characters: field.value?.utf16.count)
  }, now: { [unowned self] in clock.now }, sleep: clock.sleep)

  var changeCount = 0
  var item: Item?
  var outside = "P"
  var held: Double?
  var restored = false
  var line = 0
  var previous = 0, newer = 0, wrongLine = 0
  var callbacks = 0, stale = 0, peak = 0

  init(_ scene: Scene, _ policy: Policy) { self.scene = scene; self.policy = policy }

  func snapshot() -> PasteboardState {
    PasteboardState(items: [[PasteRepresentation(type: .string, data: Data(outside.utf8))]], changeCount: changeCount)
  }

  func write(_ local: NSPasteboardItem, expecting count: Int) -> PasteboardWrite? {
    guard changeCount == count else { return nil }
    changeCount += 1
    item = Item(local, post: clock.now) // zero post overhead
    return PasteboardWrite(own: changeCount, written: true)
  }

  func restore(_ snapshot: PasteboardSnapshot?, expecting own: Int) -> Bool {
    if let item { policy.hold(item, on: clock, deadline: scene.deadline) { self.changeCount == own } }
    guard changeCount == own else { return false }
    held = clock.now
    item = nil
    outside = String(decoding: snapshot![0][0].data, as: UTF8.self)
    changeCount += 1
    restored = true
    return true
  }

  private func finish(_ owner: Item, _ type: NSPasteboard.PasteboardType, fails: Bool = false) -> Data? {
    defer { owner.active -= 1 }
    guard !fails, let data = owner.local.data(forType: type) else { return nil }
    if !owner.cached.insert(type).inserted { effect.providerRead() } // synthetic rearm
    callbacks += 1
    if owner !== item { stale += 1 }
    owner.last = clock.now
    return data
  }

  private func fire(_ event: Event, key: Int) {
    switch event {
    case .unrelated:
      if scene.typed { movement += 1 } else { effect.notification() }
    case .stop: stopped = true
    case .copy:
      held = held ?? clock.now
      outside = "N"
      changeCount += 1
      item = nil
    case .lookup:
      var value = outside
      if let item {
        let data: Data?
        if !scene.rearm && item.cached.contains(.string) { data = item.local.data(forType: .string) }
        else {
          item.active += 1
          data = finish(item, .string)
        }
        guard let data else { XCTFail("local provision failed"); return }
        value = String(decoding: data, as: UTF8.self)
      }
      if value == "P" { previous += 1 }
      else if value == "N" { newer += 1 }
      else if value != (key == 0 ? "A" : "B") { wrongLine += 1 }
      field.deliver(Array(value.utf16))
    case .hint(let type, let span, let fails):
      guard let item, scene.rearm || !item.cached.contains(type) else { return }
      item.active += 1
      peak = max(peak, item.active)
      if span == 0 { _ = finish(item, type, fails: fails) }
      else { clock.after(span) { [unowned self] in _ = finish(item, type, fails: fails) } }
    }
  }

  private func post() -> Bool {
    let key = line
    line += 1
    for (delay, event) in scene.lines[key] {
      clock.after(delay) { [unowned self] in fire(event, key: key) }
    }
    // LazyPasteProvider's semaphore is wall time, not injectable. Advance here to the first
    // hand-over of THIS item or the budget, then let runPaste poll the real semaphore with 0.
    let limit = min(scene.deadline, clock.now + pasteReadTimeoutMs)
    while let item, item.cached.isEmpty, clock.now < limit { clock.step(to: limit) }
    return true
  }

  func run() -> Score {
    let wanted = scene.lines.count == 1 ? "A" : "A\nB"
    let parts: [PastePart] = scene.typed ? pasteParts(typing: wanted) :
      [.content([.string, .html, .rtf].map { PasteRepresentation(type: $0, data: Data("A".utf8)) }, units: 1)]
    var reads = FakeApp(field).reads
    reads.now = { [unowned self] in clock.now }
    reads.sleep = clock.sleep
    var queued = scene.atReadback
    reads.value = { [unowned self] field in
      if queued && restored { queued = false; fire(.lookup, key: 0) }
      return field.readValue()
    }
    let remaining = { [unowned self] in scene.deadline - clock.now }
    let readback = scene.typed ? TypeReadback(units: pasteReadbackUnits(typing: wanted), concealed: false,
                                             settle: false, reads: reads, remainingMs: remaining) : nil
    let transport = PasteTransport(sample: { _ in nil }, classifyField: {}, stop: { [unowned self] beforeReturn in
      // Delay a line boundary, not just the last restore. Preserve the real Return settle.
      if beforeReturn, let item { policy.hold(item, on: clock, deadline: scene.deadline) { self.item === item } }
    }, gate: { _ in })
    var meta = InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1,
                                         hidIdleMs: 0, deadline: Int64(scene.deadline), lineage: nil))
    var entered = 0
    let answer: String
    do {
      let outcome = try runPaste(parts, pasteboard: self, effect: effect, readTimeoutMs: 0,
        remainingMs: remaining, mainProbe: { $0() }, beforePart: { try readback?.beforeUnit($0) },
        transport: transport, unixNow: { Int64(self.clock.now) }, checkInFlight: {
          if self.stopped { throw EngineError(name: "stopped", "synthetic stop") }
        },
        postPaste: { readback?.keyPosted(at: self.clock.now); return self.post() },
        postReturn: { readback?.keyPosted(at: self.clock.now); self.field.deliver([13]); return true },
        entered: &entered, meta: &meta)
      try readback?.finish()
      answer = (readback != nil ? readback?.record.confirmed == true : outcome.unconfirmedLines == 0)
        ? "confirmed" : "unconfirmed"
    } catch let error as EngineError { answer = error.errorName }
      catch { XCTFail("unexpected error"); answer = "error" }
    let busy = clock.now
    clock.drain() // include damage after the engine has replied
    XCTAssertEqual(meta.paste?.restore, restored ? .restored : .skippedChanged)
    let copied = scene.lines.joined().contains { if case .copy = $0.1 { true } else { false } }
    XCTAssertEqual(outside, copied ? "N" : "P")
    return Score(exact: field.value == wanted, previous: previous, newer: newer, wrongLine: wrongLine,
                 answer: answer, restored: restored, held: held!, busy: busy, callbacks: callbacks, stale: stale, peak: peak)
  }
}

final class PasteRestoreProbeTests: XCTestCase {
  func testBoundaries() {
    let start: Script = [(2, .hint(.string)), (5, .unrelated)]
    let late = Scene(lines: [start + [(42, .lookup)]])
    let base = World(late, .current).run()
    XCTAssertTrue(base.falseConfirmation)
    XCTAssertEqual(base.previous, 1)
    XCTAssertEqual(base.held, 27)
    let rolling = World(late, .rolling(25)).run()
    XCTAssertTrue(rolling.exact)
    XCTAssertEqual(rolling.callbacks, 1)
    XCTAssertEqual(rolling.held, 50)
    XCTAssertEqual(World(Scene(lines: [late.lines[0]], blind: true), .current).run().answer, "unconfirmed")
    XCTAssertEqual(World(Scene(lines: [[(2, .hint(.string))]]), .rolling(25)).run().answer, "pasteUnconfirmed")

    // The same type hidden vs rearmed; a later successful provision can help only when visible.
    let repeatRead = start + [(40, .hint(.string)), (60, .lookup)]
    let cached = World(Scene(lines: [repeatRead]), .rolling(25)).run()
    let rearmed = World(Scene(lines: [repeatRead], rearm: true), .rolling(25)).run()
    XCTAssertEqual(cached.previous, 1)
    XCTAssertEqual(cached.callbacks, 1)
    XCTAssertTrue(rearmed.exact)
    XCTAssertEqual(rearmed.callbacks, 3)
    XCTAssertEqual(rearmed.held, 85) // also waits after the target
    let failure = World(Scene(lines: [start + [(40, .hint(.string, fails: true)), (60, .lookup)]],
                              rearm: true), .rolling(25)).run()
    XCTAssertEqual(failure.callbacks, 1)
    XCTAssertEqual(failure.previous, 1)

    // A failed outer request stays active past the nested success, but does not renew the timer.
    let nested = Scene(lines: [start + [(35, .hint(.html, span: 60, fails: true)),
                                      (40, .hint(.rtf, span: 20)), (90, .lookup)]])
    let overlap = World(nested, .rolling(25)).run()
    XCTAssertTrue(overlap.exact)
    XCTAssertEqual(overlap.peak, 2)
    XCTAssertEqual(overlap.callbacks, 2)
    XCTAssertEqual(overlap.held, 95)
    XCTAssertEqual(World(nested, .fixed(60)).run().previous, 1)

    // Ownership is separate from what the target inserts. A copy while waiting must both
    // end the extra hold and win the actual restore guard, even with a completion outstanding.
    let racing = Scene(lines: [start + [(30, .hint(.html, span: 65)), (38, .copy), (60, .lookup)]])
    for policy in [Policy.current, .fixed(60), .afterEffect(40), .rolling(25)] {
      let race = World(racing, policy).run()
      XCTAssertEqual(race.newer, 1)
      XCTAssertEqual(race.restored, race.held < 38)
      XCTAssertEqual(race.busy, race.restored ? 27 : 38)
      XCTAssertTrue(race.falseConfirmation)
      let before = World(Scene(lines: [start + [(15, .copy), (22, .lookup)]]), policy).run()
      XCTAssertFalse(before.restored)
      XCTAssertEqual(before.held, 15)
      XCTAssertEqual(before.newer, 1)
      let cut = World(Scene(lines: [start + [(42, .lookup)]], deadline: 35), policy).run()
      XCTAssertLessThanOrEqual(cut.held, 35)
      XCTAssertEqual(cut.previous, 1)
      let missed = World(Scene(lines: [[(2_010, .lookup)]]), policy).run()
      XCTAssertEqual(missed.answer, "clipboardReadTimedOut")
      XCTAssertEqual(missed.held, 2_000)
      XCTAssertEqual(missed.previous, 1)
    }
  }

  func testTypedAndStale() {
    let start: Script = [(2, .hint(.string)), (5, .unrelated)]
    let delayed = Scene(lines: [start + [(42, .lookup)]], typed: true)
    let two = Scene(lines: [start + [(60, .lookup)], [(20, .lookup)]], typed: true)
    let control = Scene(lines: [start], typed: true, atReadback: true)
    for policy in [Policy.current, .fixed(60), .afterEffect(40), .rolling(25)] {
      let typed = World(delayed, policy).run()
      let lines = World(two, policy).run()
      let negative = World(control, policy).run()
      print("typed", policy, "42ms", typed, "two", lines, "on readback", negative)
      XCTAssertEqual(typed.answer, typed.exact ? "confirmed" : "typeUnconfirmed")
      XCTAssertEqual(lines.answer, lines.exact ? "confirmed" : "typeUnconfirmed")
      XCTAssertEqual(negative.answer, "typeUnconfirmed")
      XCTAssertEqual(negative.previous, 1)
      XCTAssertTrue(negative.restored)
    }
    XCTAssertEqual(World(two, .current).run().wrongLine, 1)
    XCTAssertTrue(World(two, .fixed(60)).run().exact)
    XCTAssertTrue(World(delayed, .rolling(25)).run().exact)

    // Quiet must not cross generations. A's 170 ms rearmed read outlives the 150 ms
    // cap and the Return settle, completing at 210 while B is on the board.
    let stale = Scene(lines: [[(2, .lookup), (40, .hint(.string, span: 170))], [(5, .lookup)]],
                      typed: true, rearm: true)
    let result = World(stale, .rolling(25)).run()
    XCTAssertTrue(result.exact)
    XCTAssertEqual(result.stale, 1)
    XCTAssertEqual(result.held, 225) // 150 + 25 settle + 50; not 210 + quiet
    let short = World(Scene(lines: two.lines, typed: true, deadline: 40), .rolling(25)).run()
    XCTAssertEqual(short.answer, "timeoutReached")
    XCTAssertEqual(short.held, 40)
    XCTAssertEqual(short.previous, 1)

    // Cancellation observed at the next input gate cannot retract the key already sent.
    let stopped = Scene(lines: [start + [(12, .stop), (90, .lookup)], [(5, .lookup)]], typed: true)
    let world = World(stopped, .rolling(25))
    let cleanup = world.run()
    XCTAssertEqual(cleanup.answer, "stopped")
    XCTAssertTrue(cleanup.restored)
    XCTAssertEqual(cleanup.previous, 1)
    XCTAssertEqual(world.line, 1)
    XCTAssertFalse(world.field.value!.contains("\n"))
  }

  // The same lookup-time marginal with and without predictive callback timing. In the
  // independent arm take the Cartesian product rather than using random jitter.
  private func workload(paired: Bool, rearm: Bool) -> [Scene] {
    let hints: [(Double, Double)] = [(10, 0), (10, 30), (30, 0), (30, 30), (45, 0), (45, 30)]
    var scenes: [Scene] = []
    for type in [NSPasteboard.PasteboardType.string, .html] {
      for (at, span) in hints {
        for (base, duration) in paired ? [(at, span)] : hints {
          for gap in stride(from: 2.5, through: 47.5, by: 5) {
            let events: Script = [(2, .hint(.string)), (5, .unrelated),
                                  (at, .hint(type, span: span)),
                                  (base + duration + gap, .lookup)]
            scenes.append(Scene(lines: [events], rearm: rearm))
            scenes.append(Scene(lines: [[(10, .lookup)]])) // equal weight for ordinary fast pastes
          }
        }
      }
    }
    return scenes
  }

  func testMatchedBudget() {
    for (paired, rearm) in [(true, false), (false, false), (true, true), (false, true)] {
      let scenes = workload(paired: paired, rearm: rearm)
      func measure(_ policy: Policy) -> Double {
        let rows = scenes.map { World($0, policy).run() }
        let held = rows.map(\.held).reduce(0, +) / Double(rows.count)
        let fifo = rows.map(\.busy).sorted()
        let misses = rows.filter { $0.previous > 0 }.count
        XCTAssertTrue(rows.allSatisfy { $0.restored && $0.busy == $0.held && $0.answer == "confirmed" })
        XCTAssertEqual(rows.filter(\.falseConfirmation).count, misses)
        XCTAssertEqual(rows.filter(\.exact).count + misses, rows.count)
        let n = rows.count / 2
        let split = (0..<2).map { i in rows[(i * n)..<(i * n + n)].filter { $0.previous > 0 }.count }
        print(paired ? "paired" : "independent", rearm ? "rearmed" : "cached", rows.count, policy, "previous/false", misses, split,
              "mean", held, "p95", fifo[(95 * fifo.count - 1) / 100], "wait>60", fifo.filter { $0 > 60 }.count)
        return held
      }
      let base = measure(.current)
      for quiet in [10.0, 25, 50] {
        let mean = measure(.rolling(quiet))
        // All unextended decisions here occur by 27 ms, before the 50 ms floor;
        // no copies, timeouts or read-back. Both matches therefore have closed forms.
        XCTAssertEqual(measure(.fixed(mean)), mean, accuracy: 0.0001)
        XCTAssertEqual(measure(.afterEffect(mean - base)), mean, accuracy: 0.0001)
      }
    }
  }
}
