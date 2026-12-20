import Foundation
import XCTest
@testable import Engine

// #725: only an untargeted, read-only inventory may bypass execute's admission and prologue.
final class AppDiscoveryTests: XCTestCase {
  private func engine(locked: @autoclosure @escaping () -> Bool, inventory: @escaping () -> [[String: Any]] = { XCTFail("Unexpected inventory read"); return [] }) -> Engine {
    Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
           intervention: InterventionMonitor(listenGranted: { false }), screenLocked: locked, appInventory: inventory)
  }

  func testLockDuringTheReadWithholdsTheResult() {
    var locked = false
    let engine = engine(locked: locked) {
      locked = true
      return [["id": "private"]]
    }
    let request = Request(id: 1, method: "discoverApps", params: ["deadlineUnixMilliseconds": unixMilliseconds() + 5000])
    let result = engine.handle(request, on: ConnectionState(id: 1, fd: -1), receivedAt: unixMilliseconds()).result
    guard case .failure(let error) = result else { return XCTFail("Disclosed inventory after lock") }
    XCTAssertEqual(error.errorName, "screenLocked")
  }

  func testStalledDiscoveryAllowsExclusiveInputWithoutAdmittingOrdinaryExecute() {
    let started = DispatchSemaphore(value: 0), resume = DispatchSemaphore(value: 0), done = DispatchSemaphore(value: 0)
    let engine = engine(locked: false) {
      started.signal()
      XCTAssertEqual(resume.wait(timeout: .now() + 5), .success)
      return [["id": "example", "displayName": "Example", "isRunning": true]]
    }
    DispatchQueue.global().async {
      defer { done.signal() }
      let request = Request(id: 1, method: "discoverApps", params: ["deadlineUnixMilliseconds": unixMilliseconds() + 5000])
      let result = engine.handle(request, on: ConnectionState(id: 1, fd: -1), receivedAt: unixMilliseconds()).result
      guard case .success(let rows) = result else { return XCTFail("Discovery failed") }
      XCTAssertEqual((rows as? [[String: Any]])?.first?["id"] as? String, "example")
    }
    defer {
      resume.signal()
      XCTAssertEqual(done.wait(timeout: .now() + 5), .success)
    }
    guard started.wait(timeout: .now() + 2) == .success else { return XCTFail("Inventory did not start") }
    XCTAssertNoThrow(try engine.inputAdmission.withRequest(exclusive: true) {
      try engine.inputAdmission.duringPosts {
        let request = Request(id: 2, method: "execute", params: ["method": "list_apps", "args": [:]])
        let result = engine.handle(request, on: ConnectionState(id: 2, fd: -1), receivedAt: unixMilliseconds()).result
        guard case .failure(let error) = result else { return XCTFail("Ordinary execute bypassed the held gesture") }
        XCTAssertEqual(error.errorName, "inputBusy")
      }
    })
  }

  func testOnlyADeadlineIsAcceptedAndDiscoveryCannotReadThroughTheLock() {
    let locked = engine(locked: true)
    let connection = ConnectionState(id: 1, fd: -1)
    func refused(_ params: [String: Any], _ name: String) {
      let outcome = locked.handle(Request(id: 1, method: "discoverApps", params: params), on: connection, receivedAt: 100)
      guard case .failure(let error) = outcome.result else { return XCTFail("Inventory returned while locked") }
      XCTAssertEqual(error.errorName, name)
    }
    refused(["deadlineUnixMilliseconds": 101], "screenLocked")
    refused(["deadlineUnixMilliseconds": 100], "deadlineExceeded")
    refused([:], "invalidParams")
    for invalid: Any in [true, "101", 100.5] {
      refused(["deadlineUnixMilliseconds": invalid], "invalidParams")
    }
    for key in ["app", "method", "args", "lineage", "pid"] {
      refused(["deadlineUnixMilliseconds": 101, key: "press_key"], "invalidParams")
    }
  }
}
