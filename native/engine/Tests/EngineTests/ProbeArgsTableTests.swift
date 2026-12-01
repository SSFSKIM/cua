import Foundation
import XCTest
@testable import Engine

// Ruling 1370: the keystroke probe's arguments have one table, scripts/native-matrix/probe-args.json, which the device's
// parser and the dry run's double are held to in test/native-matrix/probe-args.test.mjs. Here the engine's own parser
// (`KeystrokeRequest.parse`) is held to the table's engine side: the valid line parses, and every required flag left
// out, every bad value and an unknown flag is a usage error, so the two sides cannot drift.

final class ProbeArgsTableTests: XCTestCase {
  private struct Shape: Decodable { let good: [String]; let bad: [String] }
  private struct Flag: Decodable { let required: Bool; let shape: String? }
  private struct Side: Decodable { let command: [String]; let flags: [String: Flag] }
  private struct Table: Decodable { let shapes: [String: Shape]; let engine: Side }

  private func table() throws -> Table {
    // <repo>/native/engine/Tests/EngineTests/<this file>
    var root = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { root.deleteLastPathComponent() }
    let data = try Data(contentsOf: root.appendingPathComponent("scripts/native-matrix/probe-args.json"))
    return try JSONDecoder().decode(Table.self, from: data)
  }

  func testTheEngineParsesExactlyWhatTheTableAccepts() throws {
    let table = try table()
    let flags = table.engine.flags.sorted { $0.key < $1.key }
    func value(_ flag: Flag) -> [String] { flag.shape.map { [table.shapes[$0]!.good[0]] } ?? [] }
    let required = flags.filter { $0.value.required }.flatMap { [$0.key] + value($0.value) }
    func parses(_ arguments: [String]) -> Bool { (try? KeystrokeRequest.parse(arguments)) != nil }
    XCTAssertTrue(parses(required + ["qz"]), "the valid line")
    for (name, flag) in flags {
      if flag.required {
        let left = flags.filter { $0.value.required && $0.key != name }.flatMap { [$0.key] + value($0.value) }
        XCTAssertFalse(parses(left + ["qz"]), "\(name) left out")
      }
      guard let shape = flag.shape.flatMap({ table.shapes[$0] }) else {
        XCTAssertTrue(parses(required + [name, "qz"]), "the switch \(name)")
        continue
      }
      let others = flags.filter { $0.value.required && $0.key != name }.flatMap { [$0.key] + value($0.value) }
      for good in shape.good { XCTAssertTrue(parses(others + [name, good, "qz"]), "\(name) \(good)") }
      for bad in shape.bad { XCTAssertFalse(parses(others + [name, bad, "qz"]), "\(name) \(bad)") }
    }
    XCTAssertFalse(parses(required + ["--bogus", "x", "qz"]), "an unknown flag")
    XCTAssertFalse(parses(required + ["--bogus", "qz"]), "an unknown flag with no value")
    XCTAssertFalse(parses(required + ["--bogus"]), "an unknown flag where the text goes is no text")
  }
}
