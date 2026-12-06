import XCTest
@testable import Engine

// The engine's own settings in ~/.config/cua/engine.json (the spec's Decision Log, M1a pre-flight item 4): `peerPolicy`,
// whose only value in #117 is "uid", and `routes`, the owner's per-app route-4 override (Design "Input", route 4).

final class EngineSettingsTests: XCTestCase {
  private func parse(_ text: String?) throws -> EngineSettings { try EngineSettings.parse(text.map { Data($0.utf8) }, path: "/h/.config/cua/engine.json") }

  func testAbsentFileOrSettingIsTheUidPolicy() throws {
    XCTAssertEqual(try parse(nil).peerPolicy, .uid)
    XCTAssertEqual(try parse("{}").peerPolicy, .uid)
    XCTAssertEqual(try parse(#"{"engine": "cua", "signingIdentity": "ABC", "routes": {"com.example.app": 4}}"#).peerPolicy, .uid,
                   "the settings other readers own are left alone")
    XCTAssertEqual(try parse(#"{"peerPolicy": "uid"}"#).peerPolicy, .uid)
  }

  func testAnyOtherPeerPolicyStopsTheEngineNamingTheSetting() {
    for text in [#"{"peerPolicy": "ancestor"}"#, #"{"peerPolicy": "UID"}"#, #"{"peerPolicy": ""}"#, #"{"peerPolicy": null}"#,
                 #"{"peerPolicy": 1}"#] {
      XCTAssertThrowsError(try parse(text), text) { error in
        let message = (error as? EngineSettings.Invalid)?.message ?? ""
        XCTAssertTrue(message.contains("peerPolicy") && message.contains("/h/.config/cua/engine.json") && message.contains("\"uid\""), message)
      }
    }
  }

  func testAFileThatIsNotAJSONObjectStopsTheEngine() {
    for text in ["", "not json", "[]", "\"uid\""] {
      XCTAssertThrowsError(try parse(text), text) { error in
        XCTAssertTrue(((error as? EngineSettings.Invalid)?.message ?? "").contains("/h/.config/cua/engine.json"), text)
      }
    }
  }

  func testRoutesAreTheOwnersPerAppRouteFourOverride() throws {
    XCTAssertEqual(try parse(nil).routes, [:], "default none")
    XCTAssertEqual(try parse("{}").routes, [:])
    XCTAssertEqual(try parse(#"{"routes": {}}"#).routes, [:])
    XCTAssertEqual(try parse(#"{"routes": {"com.example.canvas": 4, "com.example.paint": 4}}"#).routes,
                   ["com.example.canvas": 4, "com.example.paint": 4])
    // #654: 3 opts an app out of the automatic route 4.
    XCTAssertEqual(try parse(#"{"routes": {"com.hnc.Discord": 3, "com.example.canvas": 4}}"#).routes,
                   ["com.hnc.Discord": 3, "com.example.canvas": 4])
  }

  /// A route the engine does not have, or a malformed table, stops the engine naming the setting, as peerPolicy does:
  /// an override the owner wrote is never silently dropped.
  func testAnyOtherRoutesValueStopsTheEngineNamingTheSetting() {
    for text in [#"{"routes": {"com.example.app": 2}}"#, #"{"routes": {"com.example.app": 1}}"#, #"{"routes": {"com.example.app": 3.5}}"#,
                 #"{"routes": {"com.example.app": "3"}}"#, #"{"routes": {"com.example.app": "4"}}"#, #"{"routes": {"com.example.app": true}}"#,
                 #"{"routes": {"com.example.app": 4.5}}"#, #"{"routes": {"": 4}}"#, #"{"routes": [4]}"#, #"{"routes": null}"#] {
      XCTAssertThrowsError(try parse(text), text) { error in
        let message = (error as? EngineSettings.Invalid)?.message ?? ""
        XCTAssertTrue(message.contains("routes") && message.contains("/h/.config/cua/engine.json") && message.contains("4"), message)
      }
    }
  }

  /// `cursor`: the agent cursor's per-device switch (#235), on unless the file says `false`; strict like the others.
  func testCursorIsOnUnlessTheFileTurnsItOff() throws {
    XCTAssertTrue(try parse(nil).cursor, "no file: on")
    XCTAssertTrue(try parse("{}").cursor, "absent: on")
    XCTAssertTrue(try parse(#"{"cursor": true}"#).cursor)
    XCTAssertFalse(try parse(#"{"cursor": false}"#).cursor)
  }

  func testAnyOtherCursorValueStopsTheEngineNamingTheSetting() {
    for text in [#"{"cursor": 0}"#, #"{"cursor": 1}"#, #"{"cursor": "false"}"#, #"{"cursor": "off"}"#, #"{"cursor": null}"#, #"{"cursor": {}}"#] {
      XCTAssertThrowsError(try parse(text), text) { error in
        let message = (error as? EngineSettings.Invalid)?.message ?? ""
        XCTAssertTrue(message.contains("cursor") && message.contains("/h/.config/cua/engine.json") && message.contains("true or false"), message)
      }
    }
  }

  /// `cursorDebug`: one diagnostic arm of the agent cursor for an attended sitting (#235's Decision Log, 2026-10-31),
  /// off unless named; strict like the others.
  func testCursorDebugIsOffUnlessTheFileNamesAnArm() throws {
    XCTAssertNil(try parse(nil).cursorDebug, "no file: off")
    XCTAssertNil(try parse("{}").cursorDebug, "absent: off")
    XCTAssertEqual(try parse(#"{"cursorDebug": "panelOut"}"#).cursorDebug, .panelOut)
    XCTAssertEqual(try parse(#"{"cursorDebug": "noBackdrop"}"#).cursorDebug, .noBackdrop)
    XCTAssertEqual(try parse(#"{"cursorDebug": "noRock"}"#).cursorDebug, .noRock)
    XCTAssertEqual(try parse(#"{"cursorDebug": "legacyLayers", "cursor": true}"#).cursorDebug, .legacyLayers)
    XCTAssertEqual(try parse(#"{"cursorDebug": "uncapped"}"#).cursorDebug, .uncapped)
  }

  func testAnyOtherCursorDebugValueStopsTheEngineNamingTheSettingAndItsArms() {
    for text in [#"{"cursorDebug": "panelout"}"#, #"{"cursorDebug": ""}"#, #"{"cursorDebug": null}"#, #"{"cursorDebug": true}"#,
                 #"{"cursorDebug": ["noRock"]}"#, #"{"cursorDebug": "noRockFilter"}"#, #"{"cursorDebug": "fps120"}"#,
                 #"{"cursorDebug": "fps60"}"#] {
      XCTAssertThrowsError(try parse(text), text) { error in
        let message = (error as? EngineSettings.Invalid)?.message ?? ""
        XCTAssertTrue(message.contains("cursorDebug") && message.contains("/h/.config/cua/engine.json")
                      && ["panelOut", "noBackdrop", "noRock", "legacyLayers", "uncapped"].allSatisfy(message.contains), message)
      }
    }
  }

  /// `pasteFocusEnforcement`, the retired switch of #187's 3b slot (every activation now posts its click, Activation.swift;
  /// the Decision Log's #187 entry of 2026-11-01): a file still carrying it, with any value, starts the engine as one
  /// without it does, as every key the engine does not read.
  func testTheRetiredPasteFocusEnforcementKeyIsIgnored() throws {
    for text in [#"{"pasteFocusEnforcement": true, "cursor": false}"#, #"{"pasteFocusEnforcement": false, "cursor": false}"#,
                 #"{"pasteFocusEnforcement": "B", "cursor": false}"#] {
      let settings = try parse(text)
      XCTAssertEqual(settings.peerPolicy, .uid, text)
      XCTAssertFalse(settings.cursor, "the keys beside it are still read: \(text)")
      XCTAssertEqual(settings.routes, [:], text)
    }
  }

  func testTheSettingsLiveUnderHome() {
    XCTAssertEqual(EngineSettings.path(environment: ["HOME": "/Users/x"]), "/Users/x/.config/cua/engine.json")
  }

  func testTheUidPolicyAdmitsOnlyTheEnginesOwnUser() {
    XCTAssertTrue(PeerPolicy.uid.admits(peerUid: getuid()))
    XCTAssertFalse(PeerPolicy.uid.admits(peerUid: getuid() &+ 1))
  }
}
