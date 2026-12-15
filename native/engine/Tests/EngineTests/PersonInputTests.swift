import AppKit
import Foundation
import XCTest
@testable import Engine

// #695: every watch that stands down once the person acts reads one thing, `PersonInput`: the person's hands on the
// machine since the watch began (`personInputTypes` on the HID system state) or the cursor moved from where it was. The
// HID state's any-type reading is never read: the system posts a null event (type 0) as the engine's own requests begin,
// and a reading of any type from 32 up is the any-type one again.
final class PersonInputTests: XCTestCase {
  private let at = CGPoint(x: 500, y: 400)

  /// Input after the moment counts; input before it, or at it unless the reading is inclusive, does not.
  func testInputSinceTheMomentCountsAndInputBeforeItDoesNot() {
    let person = PersonInput(at: 1_000, cursor: nil)
    let none: () -> CGPoint? = { nil }
    XCTAssertEqual(person.acted(secondsSinceInput: 0.02, now: 1_050, cursorNow: none), .input, "20 ms ago, 30 ms after the moment")
    XCTAssertNil(person.acted(secondsSinceInput: 0.08, now: 1_050, cursorNow: none), "80 ms ago: before the moment")
    XCTAssertNil(person.acted(secondsSinceInput: 0.05, now: 1_050, cursorNow: none), "at the moment itself")
    XCTAssertEqual(person.acted(secondsSinceInput: 0.05, now: 1_050, inclusive: true, cursorNow: none), .input, "at the moment, inclusive")
    XCTAssertNil(person.acted(secondsSinceInput: .infinity, now: 1_050, cursorNow: none), "never any input")
  }

  /// A move past the tolerance from where the cursor was counts; a smaller one, an unread cursor then or now, does not;
  /// and the cursor is read only when no input already answered.
  func testAMovePastTheToleranceCounts() {
    let person = PersonInput(at: 0, cursor: at)
    XCTAssertEqual(person.acted(secondsSinceInput: .infinity, now: 10, cursorNow: { CGPoint(x: 505, y: 400) }), .moved)
    XCTAssertNil(person.acted(secondsSinceInput: .infinity, now: 10, cursorNow: { CGPoint(x: 502, y: 402) }), "within the tolerance")
    XCTAssertNil(person.acted(secondsSinceInput: .infinity, now: 10, cursorNow: { nil }), "the cursor unread now")
    XCTAssertNil(PersonInput(at: 0, cursor: nil).acted(secondsSinceInput: .infinity, now: 10, cursorNow: { CGPoint(x: 900, y: 900) }),
                 "the cursor unread when the watch began: no move is counted")
    var cursorReads = 0
    XCTAssertEqual(person.acted(secondsSinceInput: 0.001, now: 10, cursorNow: { cursorReads += 1; return nil }), .input)
    XCTAssertEqual(cursorReads, 0, "input answers first")
  }

  /// #701 (ruling 1696): the reading route 3's guards and watches take before every repair and re-activation counts the
  /// input that can make a switch, and leaves out a key down or up, a move and a scroll, which cannot.
  func testTheSwitchReadingLeavesOutKeysMovesAndScrollAlone() {
    for type: CGEventType in [.keyDown, .keyUp, .mouseMoved, .scrollWheel] {
      XCTAssertFalse(personSwitchTypes.contains(type), "type \(type.rawValue)")
      XCTAssertEqual(secondsSinceLatestPersonSwitchInput { $0 == type ? 0.001 : 1_000 }, 1_000, "type \(type.rawValue) alone: no switch")
    }
    XCTAssertEqual(personSwitchTypes.count, personInputTypes.count - 4, "every other type of the person's counts")
    for type in personSwitchTypes {
      XCTAssertEqual(secondsSinceLatestPersonSwitchInput { $0 == type ? 0.002 : 1_000 }, 0.002, "type \(type.rawValue)")
    }
    XCTAssertEqual(secondsSinceLatestPersonSwitchInput { $0.rawValue == 0 ? 0.001 : 1_000 }, 1_000, "never the null event")
  }

  /// #701 (ruling 1696): the one rule every repair and re-activation of route 3's reads (`PersonInput.stops`): a
  /// system-defined key (14: Mission Control, Launchpad, the media row), fn (a modifier change, as ⌘-Tab's), a click and
  /// a drag stop it; typing, a move (its event, or the cursor gone far from where it was) and a scroll stop nothing.
  func testInputThatCanMakeASwitchStopsARepairAndKeysMovesAndScrollDoNot() {
    let person = PersonInput(at: 1_000, cursor: at)
    func system(_ type: CGEventType?, cursor: CGPoint? = nil) -> ActivationSystem {
      var system = ActivationSystem()
      system.now = { 1_050 }
      let read: (CGEventType) -> Double = { $0 == type ? 0.01 : 1_000 }
      system.secondsSincePersonInput = { secondsSinceLatestPersonInput(read) }
      system.secondsSincePersonSwitchInput = { secondsSinceLatestPersonSwitchInput(read) }
      system.cursorLocation = { cursor ?? self.at }
      return system
    }
    for (name, type) in [("a system-defined key", CGEventType(rawValue: 14)), ("fn, a modifier change", .flagsChanged),
                         ("a click", .leftMouseDown), ("a drag", .leftMouseDragged), ("a swipe", CGEventType(rawValue: 31))] {
      XCTAssertTrue(person.stops(system(type)), name)
    }
    for (name, type) in [("a key down", CGEventType.keyDown), ("a key up", .keyUp), ("a move", .mouseMoved), ("a scroll", .scrollWheel)] {
      XCTAssertFalse(person.stops(system(type)), name)
      XCTAssertEqual(person.acted(system(type)), .input, "\(name): still the person's input to every other watch")
    }
    XCTAssertFalse(person.stops(system(nil, cursor: CGPoint(x: 540, y: 400))), "the cursor moved: no switch")
    XCTAssertFalse(person.stops(system(nil)))
    XCTAssertFalse(PersonInput(at: 1_045, cursor: at).stops(system(.leftMouseDown)), "a click before the moment")
  }

  /// The reading over the HID state's types: the person's kinds count, and the null event, AppKit's own (13, the kind
  /// an activation's events are), the any-type reading and the types from 32 up (the any-type reading again) never do.
  func testTheReadingNeverCountsTheNullEventOrTheAnyTypeReading() {
    XCTAssertEqual(secondsSinceLatestPersonInput { $0 == .leftMouseUp ? 0.01 : 1_000 }, 0.01)
    XCTAssertEqual(secondsSinceLatestPersonInput { $0 == .keyUp ? 0.01 : 1_000 }, 0.01)
    XCTAssertEqual(secondsSinceLatestPersonInput { $0 == .mouseMoved ? 0.01 : 1_000 }, 0.01, "a move, read by its type too")
    for raw: UInt32 in [0, 13, 32, 36, 40, ~0] {
      XCTAssertEqual(secondsSinceLatestPersonInput { $0.rawValue == raw ? 0.001 : 1_000 }, 1_000, "type \(raw)")
    }
  }

  /// `PersonInput(system)`: from the system's clock now, the cursor read now.
  func testTheBaselineIsTakenOnTheSystemsClockAndCursor() {
    var system = ActivationSystem()
    system.now = { 1_234 }
    system.cursorLocation = { self.at }
    XCTAssertEqual(PersonInput(system), PersonInput(at: 1_234, cursor: at))
  }

  /// #458/#463's signals read the same: the person's move since the press stops the restore's watch, as their input does;
  /// the null event does not.
  func testThePopUpSignalsReadTheCursorAndNotTheNullEvent() {
    var cursor: CGPoint? = at
    var reading = secondsSinceLatestPersonInput { $0.rawValue == 0 ? 0.001 : 1_000 }  // the null event, just now
    var clock = 1_000.0
    let front: pid_t? = 77
    let signals = PopUpPersonSignals(secondsSincePersonInput: { reading }, cursorLocation: { cursor }, frontmost: { front })
    let intervened = signals.since(clock, now: { clock })
    clock += 40
    XCTAssertFalse(intervened(), "the null event is not the person's")
    cursor = CGPoint(x: 530, y: 400)
    XCTAssertTrue(intervened(), "the person moved the mouse")
    cursor = at
    reading = 0.01  // a key 10 ms ago, after the press
    XCTAssertTrue(intervened())
  }

  /// #463's `activated`: the target app come to the front with only the null event since is the action's own activation;
  /// with the person's move or input since, it is their switch.
  func testAnActivationWithOnlyTheNullEventSinceIsTheActions() {
    var cursor: CGPoint? = at
    var reading = secondsSinceLatestPersonInput { $0.rawValue == 0 ? 0.001 : 1_000 }
    var front: pid_t? = 77
    var clock = 1_000.0
    let signals = PopUpPersonSignals(secondsSincePersonInput: { reading }, cursorLocation: { cursor }, frontmost: { front })
    let activated = signals.activated(since: clock, pids: [88], now: { clock })
    clock += 40
    XCTAssertFalse(activated(), "the front not changed")
    front = 88
    XCTAssertTrue(activated(), "the app's own activation, the null event notwithstanding")
    cursor = CGPoint(x: 540, y: 410)
    XCTAssertFalse(activated(), "the person moved: their switch")
    cursor = at
    reading = 0.04  // at the press itself
    XCTAssertFalse(activated(), "input at the press counts as the person's")
  }
}
