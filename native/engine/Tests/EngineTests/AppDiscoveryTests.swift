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

  func testStalledInventoryCannotVetoPermissionRelaunchOrBecomeAnAppPeer() throws {
    let started = DispatchSemaphore(value: 0), resume = DispatchSemaphore(value: 0), done = DispatchSemaphore(value: 0)
    let engine = engine(locked: false) {
      started.signal()
      XCTAssertEqual(resume.wait(timeout: .now() + 5), .success)
      return []
    }
    let server = Server(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
                        settings: EngineSettings(peerPolicy: .uid, cursor: false))
    engine.server = server
    let primary = try XCTUnwrap(server.register(-1)), inventory = try XCTUnwrap(server.register(-1))
    let peer = try XCTUnwrap(server.register(-1))
    func ping(_ connection: ConnectionState, inventoryOnly: Bool) throws {
      let request = Request(id: 1, method: "ping", params: ["clientApiVersion": serverApiVersion, "inventoryOnly": inventoryOnly])
      _ = try engine.handle(request, on: connection, receivedAt: unixMilliseconds()).result.get()
    }
    try ping(inventory, inventoryOnly: true)
    try ping(peer, inventoryOnly: false)
    XCTAssertThrowsError(try ping(peer, inventoryOnly: true), "a previously ordinary peer cannot drop its veto")
    let execute = Request(id: 2, method: "execute", params: ["method": "list_apps", "deadlineUnixMilliseconds": 0])
    let denied = engine.handle(execute, on: inventory, receivedAt: 1).result
    guard case .failure(let error) = denied else { return XCTFail("inventory accepted execute") }
    XCTAssertEqual(error.errorName, "invalidParams", "refuse before the execute prologue, even for a late request")
    DispatchQueue.global().async {
      defer { done.signal() }
      let request = Request(id: 3, method: "discoverApps", params: ["deadlineUnixMilliseconds": unixMilliseconds() + 5000])
      _ = engine.handle(request, on: inventory, receivedAt: unixMilliseconds())
    }
    defer { resume.signal(); XCTAssertEqual(done.wait(timeout: .now() + 5), .success) }
    guard started.wait(timeout: .now() + 2) == .success else { return XCTFail("inventory did not start") }
    XCTAssertEqual(server.beginShutdown(primary).count, 1, "a real peer still blocks relaunch")
    server.retire(peer)
    XCTAssertTrue(server.beginShutdown(primary).isEmpty, "the blocking OS read cannot act on this engine")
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
