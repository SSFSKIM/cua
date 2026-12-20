import Darwin
import XCTest
@testable import Engine

// The serial stop wrapper must preserve the observation's two different commit points.
// No live app: real socket state, resolution cache, prologue and delivery, synthetic dispatch.
final class StopHandoffTests: XCTestCase {
  private var pair = [Int32](repeating: -1, count: 2)
  private var owner: ConnectionState!
  private let engine = Engine(paths: ServerPaths(socket: "/unused", directory: "/unused", lock: "/unused", usage: "/unused"),
    intervention: InterventionMonitor(listenGranted: { false }), screenLocked: { false },
    readProcess: { AppProcess(pid: $0, start: 100) }, processPath: { _ in nil })
  private let tag = UUID().uuidString.lowercased()

  override func setUpWithError() throws {
    XCTAssertEqual(socketpair(AF_UNIX, SOCK_STREAM, 0, &pair), 0)
    owner = ConnectionState(id: 1, fd: pair[0])
    for name in ["editor", "alias"] {
      engine.apps.cache.store(name, ResolvedApp(appPath: "/Fixture.app", bundleIdentifier: "example.fixture",
        displayName: name, running: nil, process: AppProcess(pid: 10, start: 100)))
    }
  }

  override func tearDown() {
    for fd in pair where fd >= 0 { close(fd) }
  }

  private func scoped(_ method: String, id: Int = 1) throws -> Any {
    let request = Request(id: id, method: "execute", params: ["nativeCall": tag, "method": method, "args": ["app": "editor"]])
    return try owner.nativeExecute(request) {
      try engine.execute(request.params, owner, unixMilliseconds()) { method, _, context, target in
        guard method == "get_app_state" else { return [String: Any]() }
        let app = try XCTUnwrap(target)
        let lineage = Lineage(observedStart: app.process?.start)
        context.connection.lineages[app.key] = lineage
        lineage.commit(Revision())
        return PendingResponse(result: ["lineage": lineage.id, "revision": lineage.revision], onEncoded: {})
      }
    }
  }

  private func act(_ who: ConnectionState, proof: [String: Any] = [:]) throws {
    var params: [String: Any] = ["method": "press_key", "args": ["app": "alias"]]
    params["lineage"] = proof["lineage"]
    params["observedRevision"] = proof["revision"]
    _ = try engine.execute(params, who, unixMilliseconds()) { _, _, context, _ in
      var meta = InputMeta(context)
      meta.posting { true }
      return ["meta": meta.wire]
    }
  }

  func testTaggedObservationOnlyAuthorizesInputAfterSuccessfulWrite() throws {
    try act(ConnectionState(id: 2, fd: -1))
    let pending = try XCTUnwrap(try scoped("get_app_state") as? PendingResponse)
    XCTAssertEqual(pending.result["handoff"] as? Bool, true)
    XCTAssertTrue(writeResponse(id: 1, outcome: .success(pending)) { _ in
      do {
        try self.act(self.owner, proof: pending.result)
        XCTFail("Observation authorized before the write succeeded")
      } catch {
        XCTAssertEqual((error as? EngineError)?.errorName, "appChangedByPeer")
      }
      return true
    })
    try act(owner, proof: pending.result)
  }

  func testStopDuringApprovalRetiresTheResolvedProcessBeforeAnyInput() throws {
    _ = try scoped("resolve_app")
    let stop = Request(id: -1, method: "stopNative", params: ["nativeCall": tag, "after": 1])
    XCTAssertEqual(try owner.stopNative(stop)["cleanupConfirmed"] as? Bool, true)
    XCTAssertThrowsError(try act(owner)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "appChangedByPeer")
    }
  }

  func testStoppedControllerCannotSkipObservationEvenThroughAnAlias() throws {
    _ = try scoped("press_key")
    let stop = Request(id: -1, method: "stopNative", params: ["nativeCall": tag, "after": 1])
    XCTAssertEqual(try owner.stopNative(stop)["cleanupConfirmed"] as? Bool, true)
    XCTAssertThrowsError(try act(owner)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "appChangedByPeer")
    }
    // Revocation alone is not a mutation by this app's other controller.
    try act(ConnectionState(id: 2, fd: -1))
  }
}
