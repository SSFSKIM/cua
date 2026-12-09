import ApplicationServices
import XCTest
@testable import Engine

// #657: a screenshot over engine.json's `screenshotLimit` is captured smaller, so the image the model is shown is the one
// the engine maps its coordinates in (Config.swift `ScreenshotLimit`, Screenshot.swift `screenshotFittedSize`).

final class ScreenshotFittedSizeTests: XCTestCase {
  private func fitted(_ w: Int, _ h: Int, _ limit: ScreenshotLimit = .defaultLimit) -> [Int] {
    let size = screenshotFittedSize(w, h, limit: limit)
    return [size.width, size.height]
  }

  private func tokens(_ size: [Int]) -> Int { ((size[0] + 27) / 28) * ((size[1] + 27) / 28) }

  func testAWindowWithinTheLimitKeepsTheVendorsSize() {
    for size in [[1220, 1720], [1172, 976], [2000, 1281], [1920, 1080], [601, 401], [1, 1], [2000, 1]] {
      XCTAssertEqual(fitted(size[0], size[1]), size, "\(size)")
    }
  }

  func testTheDefaultFitsBothClaudeCodesEdgeAndTheTokenBudget() {
    // The issue's window: Claude Code would show 2000 × 1281; the cap returns that image.
    XCTAssertEqual(fitted(2560, 1640), [2000, 1281])
    // A 14-inch MacBook's full-screen window at 2x.
    XCTAssertEqual(fitted(3024, 1964), [2000, 1299])
    // A tall window: the long side is the height.
    XCTAssertEqual(fitted(1000, 3000), [667, 2000])
    // A near-square window: 2000 × 1857 would be 4,824 tokens, so the token budget binds below the edge.
    let square = fitted(2800, 2600)
    XCTAssertLessThan(square[0], 2000)
    XCTAssertLessThanOrEqual(tokens(square), ScreenshotLimit.defaultTokens)
    XCTAssertGreaterThan(tokens([square[0] + 28, square[1] + 28]), ScreenshotLimit.defaultTokens, "the largest that fits")
    // 2000 × 2000 is 5,184 tokens: within Claude Code's edge, over the API's budget.
    XCTAssertLessThanOrEqual(tokens(fitted(2000, 2000)), ScreenshotLimit.defaultTokens)
  }

  func testEveryFittedSizeIsWithinTheLimitAndKeepsTheAspect() {
    for limit in [ScreenshotLimit.defaultLimit, .standard, .fit(maxSide: 800, maxTokens: ScreenshotLimit.defaultTokens)] {
      guard case let .fit(side, budget) = limit else { continue }
      for (w, h) in [(5120, 2880), (2560, 1640), (3024, 1964), (2800, 2600), (1000, 3000), (6000, 400), (400, 6000), (1999, 1999)] {
        let size = fitted(w, h, limit)
        XCTAssertLessThanOrEqual(max(size[0], size[1]), side, "\(w)×\(h) \(limit)")
        XCTAssertLessThanOrEqual(tokens(size), budget, "\(w)×\(h) \(limit)")
        let long = max(w, h) == w ? Double(size[0]) : Double(size[1])
        let ratio = long / Double(max(w, h))
        let short = Double(min(w, h)) * ratio
        XCTAssertEqual(Double(max(w, h) == w ? size[1] : size[0]), short, accuracy: 1, "\(w)×\(h) \(limit): the aspect kept")
      }
    }
  }

  func testStandardFitsTheModelsBeforeClaude47() {
    // The API would resize 2000 × 1281 to about 1372 × 879 for such a model; the standard limit stays under its budget.
    let size = fitted(2560, 1640, .standard)
    XCTAssertLessThanOrEqual(tokens(size), 1500)
    XCTAssertLessThanOrEqual(size[0], 1568)
    XCTAssertEqual(size, [1344, 861])
    XCTAssertEqual(fitted(1200, 800, .standard), [1200, 800], "1,290 tokens: within it")
  }

  func testANumberCapsEachSide() {
    XCTAssertEqual(fitted(1920, 1080, .fit(maxSide: 800, maxTokens: ScreenshotLimit.defaultTokens)), [800, 450])
    XCTAssertEqual(fitted(700, 500, .fit(maxSide: 800, maxTokens: ScreenshotLimit.defaultTokens)), [700, 500])
  }

  func testOffKeepsEverySize() {
    XCTAssertEqual(fitted(5120, 2880, .off), [5120, 2880])
    XCTAssertEqual(fitted(2560, 1640, .off), [2560, 1640])
  }

  func testCoordinatesFollowTheCappedImage() throws {
    // A 1280 × 820-point window at 2x is 2560 × 1640 pixels, captured at 2000 × 1281: a point read off that image maps to
    // the window's point, and the refusal names the capped size.
    let app = ResolvedApp(appPath: "/Applications/Fake.app", bundleIdentifier: "com.example.fake", displayName: "Fake", running: nil)
    let window = AXUIElementCreateApplication(61_003)
    let frame = CGRect(x: 0, y: 0, width: 1280, height: 820)
    let native = screenshotPixelSize(frame, scale: 2)
    let size = screenshotFittedSize(native.width, native.height, limit: .defaultLimit)
    let connection = ConnectionState(id: 1, fd: -1)
    let lineage = Lineage()
    lineage.commit(Revision())
    lineage.screenshot = ObservedScreenshot(window: window, image: CapturedScreenshot(url: "file:///x.jpg", width: size.width, height: size.height, frame: frame, scale: 2))
    connection.lineages[app.key] = lineage
    let point = try connection.screenshotPoint(1000, 640.5, app: app, window: window, lineage: nil)
    XCTAssertEqual(point.x, 640, accuracy: 1e-9)
    XCTAssertEqual(point.y, 640.5 * 820 / 1281, accuracy: 1e-9)
    XCTAssertNoThrow(try connection.screenshotPoint(1999, 1280, app: app, window: window, lineage: nil))
    XCTAssertThrowsError(try connection.screenshotPoint(2000, 10, app: app, window: window, lineage: nil)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "pointOutsideScreenshot")
      XCTAssertTrue((error as? EngineError)?.message.contains("2000 × 1281") == true)
    }
    XCTAssertThrowsError(try connection.screenshotPoint(2559, 10, app: app, window: window, lineage: nil, dragEnd: true)) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "pointOutsideScreenshot", "a drag's end at the uncapped size is outside")
    }
  }
}

final class ScreenshotLimitSettingTests: XCTestCase {
  private let path = "/h/.config/cua/engine.json"

  private func parse(_ text: String?) throws -> EngineSettings { try EngineSettings.parse(text.map { Data($0.utf8) }, path: path) }

  func testTheSettingsShapes() throws {
    XCTAssertEqual(try parse(nil).screenshotLimit, .defaultLimit)
    XCTAssertEqual(try parse("{}").screenshotLimit, .defaultLimit)
    XCTAssertEqual(ScreenshotLimit.defaultLimit, .fit(maxSide: 2000, maxTokens: 4600))
    XCTAssertEqual(try parse(#"{"screenshotLimit": "standard"}"#).screenshotLimit, .fit(maxSide: 1568, maxTokens: 1500))
    XCTAssertEqual(try parse(#"{"screenshotLimit": 1000}"#).screenshotLimit, .fit(maxSide: 1000, maxTokens: 4600))
    XCTAssertEqual(try parse(#"{"screenshotLimit": 64}"#).screenshotLimit, .fit(maxSide: 64, maxTokens: 4600))
    XCTAssertEqual(try parse(#"{"screenshotLimit": false}"#).screenshotLimit, .off)
    XCTAssertEqual(ScreenshotLimit.defaultLimit.name, "default")
    XCTAssertEqual(ScreenshotLimit.standard.name, "standard")
    XCTAssertEqual(ScreenshotLimit.off.name, "off")
    XCTAssertEqual(ScreenshotLimit.fit(maxSide: 800, maxTokens: 4600).name, "800")
  }

  func testAnyOtherValueStopsTheEngineNamingTheSetting() {
    for text in [#"{"screenshotLimit": true}"#, #"{"screenshotLimit": "Standard"}"#, #"{"screenshotLimit": "off"}"#, #"{"screenshotLimit": 63}"#,
                 #"{"screenshotLimit": 800.5}"#, #"{"screenshotLimit": -1}"#, #"{"screenshotLimit": null}"#, #"{"screenshotLimit": "1000"}"#] {
      XCTAssertThrowsError(try parse(text), text) { error in
        let message = (error as? EngineSettings.Invalid)?.message ?? ""
        XCTAssertTrue(message.contains("screenshotLimit") && message.contains(self.path) && message.contains("\"standard\""), message)
      }
    }
  }

  func testAChangeToTheFileAppliesToTheNextCapture() throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("cua-limit-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: dir) }
    let file = dir.appendingPathComponent("engine.json").path
    let write = { (text: String) in
      // A different size every time, so the change is seen whatever the file system's time resolution.
      try Data(text.utf8).write(to: URL(fileURLWithPath: file), options: .atomic)
    }
    let setting = ScreenshotLimitSetting(path: file)
    XCTAssertEqual(try setting.current(), .defaultLimit, "no file")
    try write(#"{"screenshotLimit": "standard"}"#)
    XCTAssertEqual(try setting.current(), .standard)
    XCTAssertEqual(try ScreenshotLimitSetting(path: file).current(), .standard, "a fresh setting reads the file at its first capture")
    try write(#"{"cursor": false, "screenshotLimit": 800}"#)
    XCTAssertEqual(try setting.current(), .fit(maxSide: 800, maxTokens: 4600))
    try write(#"{"screenshotLimit": "huge"}"#)
    XCTAssertThrowsError(try setting.current()) { error in
      XCTAssertEqual((error as? EngineError)?.errorName, "screenCaptureFailed")
      XCTAssertTrue((error as? EngineError)?.message.contains("screenshotLimit in \(file)") == true)
    }
    XCTAssertThrowsError(try setting.current(), "read again, still refused")
    try write(#"{"screenshotLimit": false}"#)
    XCTAssertEqual(try setting.current(), .off)
    try FileManager.default.removeItem(atPath: file)
    XCTAssertEqual(try setting.current(), .defaultLimit, "the file removed: the default")
    XCTAssertEqual(try ScreenshotLimitSetting(fixed: .standard).current(), .standard)
  }
}
