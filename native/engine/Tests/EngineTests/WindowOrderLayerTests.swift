import CoreGraphics
import Foundation
import XCTest
@testable import Engine

// Route 3's window-order reading (Activation.swift `windowIsInFront`, #654 phase 2(a)): a target window counts as in front
// of the person's window only within the same window layer, so a floating, utility or always-on-top window, above the
// ordinary layer by its level, is never read as a raise the guard must undo, and a raise within the layer still is.
final class WindowOrderLayerTests: XCTestCase {
  private func row(_ number: Int, layer: Int) -> [String: Any] { [kCGWindowNumber as String: number, kCGWindowLayer as String: layer] }

  func testATargetAboveInTheSameLayerIsInFront() {
    XCTAssertTrue(windowIsInFront(7, of: 3, in: [row(7, layer: 0), row(3, layer: 0)]))
  }

  func testATargetBelowInTheSameLayerIsNot() {
    XCTAssertFalse(windowIsInFront(7, of: 3, in: [row(3, layer: 0), row(7, layer: 0)]))
  }

  func testATargetInAHigherLayerIsNotRaisedByUs() {
    for layer in [3, 8, 25] {  // floating and utility panels, modal panels, status-bar level (always on top)
      XCTAssertFalse(windowIsInFront(7, of: 3, in: [row(7, layer: layer), row(3, layer: 0)]), "layer \(layer)")
    }
  }

  func testWindowsBetweenThemDoNotMatter() {
    XCTAssertTrue(windowIsInFront(7, of: 3, in: [row(9, layer: 3), row(7, layer: 0), row(5, layer: 0), row(3, layer: 0)]))
    XCTAssertFalse(windowIsInFront(7, of: 3, in: [row(7, layer: 3), row(5, layer: 0), row(3, layer: 0)]))
  }

  func testThePersonsWindowInAHigherLayerToo() {
    XCTAssertTrue(windowIsInFront(7, of: 3, in: [row(7, layer: 3), row(3, layer: 3)]))
  }

  func testAPersonsWindowNotListedLeavesTheTargetInFrontAsBefore() {
    XCTAssertTrue(windowIsInFront(7, of: 3, in: [row(7, layer: 0)]))
    XCTAssertFalse(windowIsInFront(7, of: 3, in: [row(3, layer: 0)]))
    XCTAssertFalse(windowIsInFront(7, of: 3, in: []))
  }
}
