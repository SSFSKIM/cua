import ApplicationServices
import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// Route 3's window-order reading (Activation.swift `windowIsInFront`, #654 phase 2(a)): a target window counts as in front
// of the person's window only within its layer, so a floating, utility or always-on-top window, above the ordinary layer
// by its level, is never read as a raise the guard must undo; a raise within the layer still is, and so is a window the
// activation moved up a layer, by its layer read before the activation.
final class WindowOrderLayerTests: XCTestCase {
  private func row(_ number: Int, layer: Int) -> [String: Any] { [kCGWindowNumber as String: number, kCGWindowLayer as String: layer] }
  private func inFront(_ list: [[String: Any]], before: Int? = nil) -> Bool { windowIsInFront(7, of: 3, layerBefore: before, in: list) }

  func testATargetAboveInTheSameLayerIsInFront() {
    XCTAssertTrue(inFront([row(7, layer: 0), row(3, layer: 0)]))
  }

  func testATargetBelowInTheSameLayerIsNot() {
    XCTAssertFalse(inFront([row(3, layer: 0), row(7, layer: 0)]))
  }

  func testATargetInAHigherLayerIsNotRaisedByUs() {
    for layer in [3, 8, 25] {  // floating and utility panels, modal panels, status-bar level (always on top)
      XCTAssertFalse(inFront([row(7, layer: layer), row(3, layer: 0)], before: layer), "layer \(layer)")
    }
  }

  /// No baseline (the window was not on screen before the activation, or nothing read it) is no proof the window was
  /// already above by its level: the order alone decides, as before #654.
  func testWithNoLayerReadBeforeTheOrderAloneDecides() {
    for layer in [0, 3, 25] {
      XCTAssertTrue(inFront([row(7, layer: layer), row(3, layer: 0)]), "layer \(layer)")
    }
    XCTAssertFalse(inFront([row(3, layer: 0), row(7, layer: 0)]))
  }

  func testATargetTheActivationMovedUpALayerIsStillRaised() {
    XCTAssertTrue(inFront([row(7, layer: 3), row(3, layer: 0)], before: 0), "ordinary before the activation, floating after")
    XCTAssertTrue(inFront([row(7, layer: 0), row(3, layer: 0)], before: 3), "the lower of the two layers is compared")
  }

  func testWindowsBetweenThemDoNotMatter() {
    XCTAssertTrue(inFront([row(9, layer: 3), row(7, layer: 0), row(5, layer: 0), row(3, layer: 0)], before: 0))
    XCTAssertFalse(inFront([row(7, layer: 3), row(5, layer: 0), row(3, layer: 0)], before: 3))
  }

  func testThePersonsWindowInAHigherLayerToo() {
    XCTAssertTrue(inFront([row(7, layer: 3), row(3, layer: 3)], before: 3))
  }

  func testAPersonsWindowNotListedLeavesTheTargetInFrontAsBefore() {
    XCTAssertTrue(inFront([row(7, layer: 0)]))
    XCTAssertTrue(inFront([row(7, layer: 3)], before: 3))
    XCTAssertFalse(inFront([row(3, layer: 0)]))
    XCTAssertFalse(inFront([]))
  }

  /// The guard reads the target window's layer once, before subtype 1, and gives that reading to every window-order read
  /// of its guard and of the delivery guard after the action's events.
  func testTheGuardReadsTheLayerBeforeTheActivationAndComparesWithIt() throws {
    let user: pid_t = 990_001, target: pid_t = 990_003
    let seam = GuardSeam(frontmost: user)
    seam.windowLayer = 3
    seam.activationPoint = CGPoint(x: 110, y: 76)
    seam.activationHit = ActivationHit(role: "AXWindow", actions: [])
    let subject = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                                 windowID: 41, system: seam.system)
    subject.holdsThroughDelivery = true
    try subject.activate()
    XCTAssertEqual(seam.windowLayerReads, [0], "read once, before anything was posted")
    _ = try subject.deliver(ranBy: subject) {}
    subject.deactivate()
    XCTAssertFalse(seam.layersBefore.isEmpty)
    XCTAssertEqual(Set(seam.layersBefore.map { $0 ?? -1 }), [3], "the guard's reads and the delivery guard's")
    XCTAssertEqual(subject.layerBefore, 3)
  }

  private func activation(_ seam: GuardSeam) -> FakeActivation {
    let target: pid_t = 990_003
    seam.activationPoint = CGPoint(x: 110, y: 76)
    seam.activationHit = ActivationHit(role: "AXWindow", actions: [])
    let subject = FakeActivation(pid: target, window: AXUIElementCreateApplication(target), windowFrame: CGRect(x: 80, y: 60, width: 610, height: 860),
                                 windowID: 41, system: seam.system)
    subject.holdsThroughDelivery = true
    return subject
  }

  /// A target window not on screen before the activation has no baseline: every read of the guard and the delivery
  /// guard gets none, so the order alone decides for them.
  func testATargetNotListedBeforeTheActivationGetsNoBaseline() throws {
    let seam = GuardSeam(frontmost: 990_001)
    let subject = activation(seam)
    try subject.activate()
    _ = try subject.deliver(ranBy: subject) {}
    subject.deactivate()
    XCTAssertNil(subject.layerBefore)
    XCTAssertFalse(seam.layersBefore.isEmpty)
    XCTAssertTrue(seam.layersBefore.allSatisfy { $0 == nil })
  }

  /// A click stamped with another of the process's windows than the activation's reads that window's own layer before
  /// its events go, and the delivery guard compares with it, not with the activation's window's.
  func testADeliveryIntoAnotherWindowReadsThatWindowsLayerBeforeItsEvents() throws {
    let seam = GuardSeam(frontmost: 990_001)
    seam.windowLayers = [41: 3, 77: 0]
    let subject = activation(seam)
    try subject.activate()
    let guardReads = seam.layersBefore.count
    var queriedAtPost: [CGWindowID] = []
    _ = try subject.deliver(window: 77, ranBy: subject) { queriedAtPost = seam.windowLayerQueries }
    subject.deactivate()
    XCTAssertEqual(queriedAtPost, [41, 77], "the activation's window before subtype 1, the click's before its events")
    let deliveryReads = seam.layersBefore.dropFirst(guardReads)
    XCTAssertFalse(deliveryReads.isEmpty)
    XCTAssertTrue(deliveryReads.allSatisfy { $0 == 0 }, "the click's window's layer, not the activation's")
  }
}
