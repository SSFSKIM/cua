import XCTest
@testable import Engine

// #664: every input whose target window is on another Space is refused (Placement.swift `spaceRefusal`); a Chromium-family
// page's minimized window refuses an advertised action (Minimized.swift `minimizedPageActionRefusal`); and a route-1 press
// on a checkbox or radio button is confirmed by its value (Routes.swift `pressConfirmingValue`). The decisions over
// injected readings; nothing is read live or posted.

final class SpaceRefusalTests: XCTestCase {
  /// A missing on-screen flag is no proof: another Space needs the window's positive membership in a Space not shown
  /// now (the regression check's item 1); an empty or unread membership goes ahead.
  func testAnotherSpaceNeedsPositiveMembership() {
    XCTAssertEqual(confirmedAnotherSpace(.anotherSpace, windowSpaces: { [2] }, currentSpaces: { [1] }), .anotherSpace)
    XCTAssertNil(confirmedAnotherSpace(.anotherSpace, windowSpaces: { [] }, currentSpaces: { [1] }), "membership unread")
    XCTAssertNil(confirmedAnotherSpace(.anotherSpace, windowSpaces: { [1, 2] }, currentSpaces: { [1] }), "on a Space shown now")
    XCTAssertNil(confirmedAnotherSpace(.anotherSpace, windowSpaces: { [2] }, currentSpaces: { [] }), "current Spaces unread")
    var read = false
    XCTAssertEqual(confirmedAnotherSpace(.offScreen, windowSpaces: { read = true; return [] }, currentSpaces: { [] }), .offScreen)
    XCTAssertFalse(read)
  }

  func testAWindowOnAnotherSpaceRefusesAndAWindowHereOrOffScreenDoesNot() {
    var asked = 0
    let app: () -> Bool = { asked += 1; return true }
    XCTAssertEqual(spaceRefusal(.window(.anotherSpace), appOnAnotherSpace: app, app: "MAWS")?.errorName, "windowOnAnotherSpace")
    XCTAssertEqual(spaceRefusal(.window(.anotherSpace), appOnAnotherSpace: app, app: "MAWS")?.message,
                   "The MAWS window is on another Space. Ask the user to bring it here or switch to its Space.")
    XCTAssertNil(spaceRefusal(.window(nil), appOnAnotherSpace: app, app: "MAWS"), "a window here: background work unchanged")
    XCTAssertNil(spaceRefusal(.window(.offScreen), appOnAnotherSpace: app, app: "MAWS"), "off every display still takes input")
    XCTAssertEqual(asked, 0, "the app-level check is read only with no window")
  }

  func testWithNoWindowTheAppLevelCheckStandsIn() {
    XCTAssertEqual(spaceRefusal(.noWindow, appOnAnotherSpace: { true }, app: "MAWS")?.errorName, "windowOnAnotherSpace")
    XCTAssertNil(spaceRefusal(.noWindow, appOnAnotherSpace: { false }, app: "MAWS"))
  }

  /// The app-level check's own rule (#367's ruling 782): a window here vetoes, a Space unread claims nothing.
  func testTheAppLevelCheckNeedsEveryWindowElsewhere() {
    let away = [SpacedWindow(number: 7, layer: 0, onScreen: false)]
    XCTAssertTrue(windowsOnAnotherSpace(away, currentSpaces: { [1] }, spaces: { _ in [2] }, appHidden: { false }))
    XCTAssertFalse(windowsOnAnotherSpace(away + [SpacedWindow(number: 8, layer: 0, onScreen: true)], currentSpaces: { [1] }, spaces: { _ in [2] },
                                         appHidden: { false }))
    XCTAssertFalse(windowsOnAnotherSpace(away, currentSpaces: { [] }, spaces: { _ in [2] }, appHidden: { false }))
  }
}

final class MinimizedPageActionTests: XCTestCase {
  func testAChromiumFamilyMinimizedPageRefusesAnActionAndAnAppKitOneDoesNot() {
    let refusal = minimizedPageActionRefusal(chromium: true, minimized: { true }, insideWebArea: { true }, app: "MAWS")
    XCTAssertEqual(refusal?.errorName, "windowMinimized")
    XCTAssertNil(minimizedPageActionRefusal(chromium: true, minimized: { false }, insideWebArea: { true }, app: "MAWS"))
    var read = false
    XCTAssertNil(minimizedPageActionRefusal(chromium: false, minimized: { read = true; return true }, insideWebArea: { true }, app: "TextEdit"),
                 "an AppKit app keeps Accessibility's exemption")
    XCTAssertFalse(read, "the window is read only for a Chromium-family app")
  }

  /// The window's own chrome (its close button), outside every web page, keeps main's behaviour (the regression check's
  /// item 3).
  func testAMinimizedWindowsOwnChromeIsNotRefused() {
    XCTAssertNil(minimizedPageActionRefusal(chromium: true, minimized: { true }, insideWebArea: { false }, app: "MAWS"))
  }
}

final class PressConfirmingValueTests: XCTestCase {
  private func press(role: String, values: [String?], unconfirmed: EngineError? = nil, goneIsSuccess: Bool = false) -> (error: EngineError?, pressed: Int) {
    var reads = values
    var pressed = 0
    var clock = 0.0
    do {
      try pressConfirmingValue(app: "MAWS", checksValue: true, role: role, unconfirmed: unconfirmed, goneIsSuccess: goneIsSuccess,
                               readValue: { reads.count > 1 ? reads.removeFirst() : reads.first ?? nil }, now: { clock },
                               sleep: { clock += $0 }) { pressed += 1 }
      return (nil, pressed)
    } catch {
      return (error as? EngineError, pressed)
    }
  }

  func testAPressThatChangesTheValueSucceeds() {
    XCTAssertNil(press(role: kAXRadioButtonRole, values: ["0", "0", "1"]).error)
    XCTAssertNil(press(role: kAXCheckBoxRole, values: ["1", "0"]).error)
  }

  func testAPressWithNoEffectIsUnconfirmedInItsOwnSentence() {
    let (error, pressed) = press(role: kAXCheckBoxRole, values: ["0"], unconfirmed: actionValueUnconfirmed("MAWS"))
    XCTAssertEqual(pressed, 1, "pressed once, never again")
    XCTAssertEqual(error?.errorName, "clickUnconfirmed")
    XCTAssertTrue(error?.message.contains("accessibility action in MAWS, but the control's state did not change") == true)
    XCTAssertEqual(press(role: kAXRadioButtonRole, values: ["0"]).error?.errorName, "clickUnconfirmed")
    XCTAssertEqual(press(role: kAXCheckBoxRole, values: [nil]).error?.errorName, "clickUnconfirmed", "an unread baseline confirms nothing")
  }

  /// A control that no longer reads after an accepted press (gone with it) answers as the press did; only a readable,
  /// unchanged value is unconfirmed (the regression check's item 4).
  func testAControlThatGoesAwayWithItsPressIsNotUnconfirmed() {
    XCTAssertNil(press(role: kAXCheckBoxRole, values: ["0", nil], goneIsSuccess: true).error)
    XCTAssertNil(press(role: kAXRadioButtonRole, values: ["1", nil], goneIsSuccess: true).error)
    XCTAssertEqual(press(role: kAXCheckBoxRole, values: ["0", "0"], goneIsSuccess: true).error?.errorName, "clickUnconfirmed")
    XCTAssertEqual(press(role: kAXCheckBoxRole, values: ["0", nil]).error?.errorName, "clickUnconfirmed", "#282's web-area rule kept")
  }

  /// A radio button (a tab) already selected stays selected: its press is success.
  func testAPressOnAnAlreadySelectedRadioButtonSucceeds() {
    let (error, pressed) = press(role: kAXRadioButtonRole, values: ["1"])
    XCTAssertNil(error)
    XCTAssertEqual(pressed, 1)
    XCTAssertEqual(press(role: kAXCheckBoxRole, values: ["1"]).error?.errorName, "clickUnconfirmed", "a checkbox toggles: no change is none")
    XCTAssertEqual(press(role: kAXRadioButtonRole, values: ["1", "0"]).error?.errorName, "clickUnconfirmed",
                   "deselected by the time of the press: not the requested state")
  }
}

final class SecondaryPressTests: XCTestCase {
  /// The high review's item 8: a secondary Press on a checkbox or radio button is value-confirmed, as an element click is.
  func testASecondaryPressOnAValueRoleIsConfirmed() {
    XCTAssertTrue(secondaryPressChecksValue(action: kAXPressAction, role: kAXCheckBoxRole))
    XCTAssertTrue(secondaryPressChecksValue(action: kAXPressAction, role: kAXRadioButtonRole))
    XCTAssertFalse(secondaryPressChecksValue(action: kAXPressAction, role: kAXButtonRole))
    XCTAssertFalse(secondaryPressChecksValue(action: kAXShowMenuAction, role: kAXCheckBoxRole))
  }
}
