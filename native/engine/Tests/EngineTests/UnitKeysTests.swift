import XCTest
@testable import Engine

// #420: in a Chromium-family app type_text posts a character the layout cannot key as one Unicode-string press per
// UTF-16 unit (`typedUnits`' `pressPerUnit`). Chromium sends a key down whose text is one unit as a keypress, which a
// page behind the person's app still takes, and longer text as an IME commit, which Blink drops without page focus. A
// surrogate pair's two presses are one unit, and keyText runs no guard, source check, checkpoint or count inside a unit.
// Every other app keeps its runs.
final class UnitKeysTests: XCTestCase {
  /// A layout that keys ASCII but a newline, which goes as Return.
  private let latin: (UInt16) -> KeyPress? = { unit in unit < 0x80 && unit != 0x0D ? KeyPress(keyCode: CGKeyCode(unit), modifiers: []) : nil }
  private let emojiText = "ab\u{1F600}cd"

  private func meta() -> InputMeta {
    InputMeta(ExecutionContext(connection: ConnectionState(id: 1, fd: -1), receivedAt: 1, hidIdleMs: 0, deadline: 2, lineage: nil))
  }

  private func chromium(_ text: String) -> [TypedUnit] { typedUnits(text, press: latin, pressPerUnit: true) }

  // MARK: Posting

  /// Each character the layout cannot key is a unit of its own, posted as one press per UTF-16 unit: key code 0, the
  /// unit on its key down and key up. A pair's two halves are one unit; BMP text goes one character a unit; a keyable
  /// base inside a grapheme (e + U+0301) goes as its Unicode unit with the mark. Keyed characters and newlines are the
  /// presses they are anywhere.
  func testInChromiumEachUnitTheLayoutCannotKeyIsItsOwnPress() {
    let text = "ab\u{1F600}c\n漢字e\u{301}"
    let units = chromium(text)
    XCTAssertEqual(units.map(\.text), [[0x61], [0x62], [0xD83D, 0xDE00], [0x63], [0x0D], [0x6F22], [0x5B57], [0x65, 0x301]])
    XCTAssertEqual(units.map(\.consumed), [1, 1, 2, 1, 1, 1, 1, 2])
    XCTAssertEqual(units.map(\.presses), [1, 1, 2, 1, 1, 1, 1, 2])
    XCTAssertEqual(units.map(\.consumed).reduce(0, +), text.utf16.count)

    let pair = units[2].events
    XCTAssertEqual(pair.map(\.kind), [.flags, .down, .up, .restore, .flags, .down, .up, .restore])
    XCTAssertEqual(pair.map(\.keyCode), Array(repeating: 0, count: 8))
    XCTAssertEqual(pair.compactMap(\.text), [[0xD83D], [0xD83D], [0xDE00], [0xDE00]])
    XCTAssertEqual(units[5].events, keyPressEvents(KeyPress(keyCode: 0, modifiers: []), text: [0x6F22]), "a BMP character: one press")
    XCTAssertEqual(units[7].events.compactMap(\.text), [[0x65], [0x65], [0x301], [0x301]])

    let elsewhere = typedUnits(text, press: latin)
    for index in [0, 1, 3, 4] {
      XCTAssertEqual(units[index], elsewhere.first { $0.text == units[index].text }, "keyed press \(index) unchanged")
      XCTAssertEqual(units[index].events, elsewhere.first { $0.text == units[index].text }?.events)
    }
  }

  /// Every other app (Safari, AppKit, Firefox) keeps today's posting: runs of up to 20 units, one press each, the pair
  /// inside its run. Keyable text and newlines post the same events in Chromium as anywhere.
  func testEveryOtherAppKeepsItsRuns() {
    let other = typedUnits("a漢字\u{1F600}b", press: latin)
    XCTAssertEqual(other.map(\.text), [[0x61], [0x6F22, 0x5B57, 0xD83D, 0xDE00], [0x62]])
    XCTAssertEqual(other[1].events, keyPressEvents(KeyPress(keyCode: 0, modifiers: []), text: [0x6F22, 0x5B57, 0xD83D, 0xDE00]))
    XCTAssertTrue(other.allSatisfy { $0.presses == 1 && !$0.pressPerUnit })
    XCTAssertEqual(typedUnits("a\u{1F600}", press: latin, pressPerUnit: false), typedUnits("a\u{1F600}", press: latin), "the default is off")

    let keyable = "Hello, world!\r\nsecond line\tend"
    XCTAssertEqual(chromium(keyable), typedUnits(keyable, press: latin))
    XCTAssertEqual(chromium(keyable).flatMap(\.events), typedUnits(keyable, press: latin).flatMap(\.events))
  }

  /// A grapheme is one unit up to 20 UTF-16 units (an 11-unit family emoji: 11 presses, one step); a longer one is cut
  /// only between its scalars, as every app's runs are, so no unit ever holds half a pair.
  func testALongCharacterIsCutOnlyBetweenItsScalars() {
    let family = chromium("\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}")
    XCTAssertEqual(family.count, 1)
    XCTAssertEqual(family[0].presses, 11)
    XCTAssertEqual(family[0].events.count, 44)

    let long = String(repeating: "\u{1F600}\u{200D}", count: 7) + "\u{1F600}"  // one grapheme, 23 units
    XCTAssertEqual(long.count, 1)
    let cut = chromium(long)
    XCTAssertEqual(cut.map(\.consumed), [20, 3])
    for unit in cut {
      XCTAssertFalse(UTF16.isTrailSurrogate(unit.text[0]), "a unit never begins with a pair's second half")
      XCTAssertFalse(UTF16.isLeadSurrogate(unit.text[unit.text.count - 1]), "a unit never ends with a pair's first half")
    }
  }

  // MARK: The pair is indivisible

  /// Between a pair's two presses nothing runs but its own events: no checkpoint, no intervention guard and no
  /// input-source check (the source checked before the unit's first event only). Single-press units keep the check
  /// before every event.
  func testNothingRunsBetweenAPairsTwoPresses() throws {
    var log: [String] = []
    var meta = meta()
    try keyText(chromium(emojiText), concealed: false, checkSource: { entered, _ in log.append("source \(entered)") },
                beforeUnit: { log.append("checkpoint \($0)") }, checkIntervention: { log.append("guard") },
                post: { event in
                  log.append(event.text.map { "\(event.kind) \($0.map { String($0, radix: 16) }.joined())" } ?? "\(event.kind)")
                  return true
                }, pause: {}, meta: &meta)
    let first = try XCTUnwrap(log.firstIndex(of: "down d83d")), last = try XCTUnwrap(log.firstIndex(of: "restore", after: first, skipping: 1))
    XCTAssertEqual(Array(log[first...last]), ["down d83d", "up d83d", "restore", "flags", "down de00", "up de00", "restore"],
                   "the pair's events, with nothing between them")
    XCTAssertEqual(Array(log[(first - 4)..<first]), ["checkpoint 2", "guard", "source 2", "flags"], "the checks before the pair")
    XCTAssertEqual(Array(log[(last + 1)...(last + 3)]), ["checkpoint 3", "guard", "source 4"], "and after it, the pair counted whole")
    XCTAssertEqual(log.filter { $0.hasPrefix("source") }.count, 4 * 4 + 1 + 1, "four single presses checked at every event, the pair once, and after the last")
    XCTAssertEqual(meta.entered, 6)
  }

  /// A stop just before the pair and one just after it each count what went in, and the field holds exactly that: never
  /// a lone first half, never an `entered` counting one.
  func testAStopJustBeforeOrAfterAPairCountsWhatWentIn() {
    for (guardCall, entered) in [(3, 2), (4, 4)] {  // the guard runs before a, b, the pair, c, d
      var meta = meta()
      var guards = 0
      var typed: [UInt16] = []
      XCTAssertThrowsError(try keyText(chromium(emojiText), concealed: false, checkSource: { _, _ in },
                                       checkIntervention: { guards += 1; if guards == guardCall { throw userChanged("x") } },
                                       post: { event in if event.kind == .down, let text = event.text { typed += text }; return true },
                                       pause: {}, meta: &meta)) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "userIntervened")
      }
      XCTAssertEqual(meta.entered, entered, "stopped at guard \(guardCall)")
      XCTAssertEqual(typed, Array(emojiText.utf16.prefix(entered)), "stopped at guard \(guardCall): the field took what entered counts")
    }
  }

  /// An input-source switch seen at any check stops between units only: what was posted never ends in a pair's first
  /// half, and the stop states 0 before any key down and no number after (#616), as for any unit.
  func testASourceSwitchAtAnyCheckNeverLeavesHalfAPair() {
    let units = chromium(emojiText)
    let checks = 4 * 4 + 1 + 1
    for switchAt in 0..<checks {
      var meta = meta()
      var checked = 0
      var typed: [UInt16] = []
      XCTAssertThrowsError(try keyText(units, concealed: false, checkSource: { _, _ in
                                         defer { checked += 1 }
                                         if checked == switchAt { throw InputSourceChange() }
                                       }, checkIntervention: {},
                                       post: { event in if event.kind == .down, let text = event.text { typed += text }; return true },
                                       pause: {}, meta: &meta)) { error in
        XCTAssertEqual((error as? EngineError)?.errorName, "inputSourceChanged")
      }
      if let last = typed.last { XCTAssertFalse(UTF16.isLeadSurrogate(last), "switch at check \(switchAt): \(typed)") }
      XCTAssertEqual(meta.entered, typed.isEmpty ? 0 : nil, "switch at check \(switchAt)")
    }
  }

  // MARK: Read-back

  /// The read-back's expected text joins the units before it makes a String of them, so units that each hold half a
  /// pair confirm a field holding the pair; a String per unit reads each half as U+FFFD (the spike's run 2).
  func testTheReadBackJoinsUnitsBeforeMakingTheText() {
    let halves = [TypedUnit(press: latin(0x61), text: [0x61], consumed: 1), TypedUnit(press: nil, text: [0xD83D], consumed: 1),
                  TypedUnit(press: nil, text: [0xDE00], consumed: 1), TypedUnit(press: KeyPress(keyCode: returnKeyCode, modifiers: []), text: [0x0D], consumed: 1)]
    XCTAssertEqual(Array(readbackInsertion(halves).utf16), [0x61, 0xD83D, 0xDE00, 0x0A])

    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    var meta = meta()
    XCTAssertNoThrow(try keyTextReadBack(Array(halves.dropLast()), concealed: false, reads: FakeApp(field).reads, checkSource: { _, _ in },
                                         checkIntervention: {}, post: page(field), pause: {}, meta: &meta))
    XCTAssertEqual(field.value, "a\u{1F600}")
    XCTAssertEqual((meta.wire["typeReadback"] as? [String: Any])?["confirmed"] as? Bool, true)
  }

  /// End to end over the fake field, a page that rejoins the pair as Blink does: the text typed exactly and confirmed,
  /// every UTF-16 unit counted.
  func testAChromiumFieldTakesTheTextAndConfirmsIt() {
    for text in [emojiText, "hi \u{1F44D}\u{1F3FD} ok \u{1F469}\u{200D}\u{1F4BB}!", "aéb 漢字 한글 e\u{301}!", "x漢\u{1F600}字y"] {
      let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
      var meta = meta()
      XCTAssertNoThrow(try keyTextReadBack(chromium(text), concealed: false, reads: FakeApp(field).reads, checkSource: { _, _ in },
                                           checkIntervention: {}, post: page(field), pause: {}, meta: &meta), text)
      XCTAssertTrue(field.value?.utf16.elementsEqual(text.utf16) == true, text)
      XCTAssertEqual((meta.wire["typeReadback"] as? [String: Any])?["confirmed"] as? Bool, true, text)
      XCTAssertEqual(meta.entered, text.utf16.count, text)
    }
  }

  // MARK: Secrets

  /// Ruling 1128's refusal is lifted: a secret holding a character above U+FFFF is keyed in every app, Chromium's
  /// included, under a reliable Latin reading, and refused only for the input source otherwise; it never takes the
  /// paste route. Non-secret text holding one is keyed too (the #420 paste rule is gone).
  func testATextHoldingACharacterAboveUFFFFIsKeyed() throws {
    let latinSource = InputSourceInfo(id: "com.apple.keylayout.ABC", name: "ABC", keyboardLayout: true, asciiCapable: true)
    for concealed in [true, false] {
      var meta = meta()
      XCTAssertEqual(try typedTextRoute("pw-\u{1F600}-Zq7", concealed: concealed, source: latinSource, perContextUnknown: false,
                                        spikeKeyed: false, meta: &meta), .keyed, "concealed \(concealed)")
      XCTAssertNil(meta.wire["concealedRefusal"])
      XCTAssertNil(meta.startedAt)
    }
    let korean = InputSourceInfo(id: "com.apple.inputmethod.Korean.2SetKorean", name: "2-Set Korean", keyboardLayout: false, asciiCapable: false)
    var refused = meta()
    XCTAssertThrowsError(try typedTextRoute("pw-\u{1F600}-Zq7", concealed: true, source: korean, perContextUnknown: false, spikeKeyed: false,
                                            meta: &refused))
    XCTAssertEqual(refused.wire["concealedRefusal"] as? String, "inputSource")
  }

  /// A secret holding an emoji, keyed into a Chromium password field: one press per unit, the pair one step, confirmed
  /// by its length with the password note, and no count on the answer (#616).
  func testASecretWithAnEmojiIsKeyedIntoAPasswordFieldWithNoCount() {
    let secret = "pw\u{1F600}\u{1F511}9"
    let field = FakeField(value: "", range: NSRange(location: 0, length: 0))
    field.role = "AXTextField"
    field.subrole = .value("AXSecureTextField")
    var meta = meta()
    var guards = 0
    XCTAssertNoThrow(try keyTextReadBack(chromium(secret), concealed: true, reads: FakeApp(field).reads, checkSource: { _, _ in },
                                         checkIntervention: { guards += 1 }, post: page(field), pause: {}, meta: &meta))
    XCTAssertTrue(field.value?.utf16.elementsEqual(secret.utf16) == true)
    XCTAssertEqual(guards, 5, "one guard per character: p, w, each pair, 9")
    XCTAssertEqual(meta.note, readbackLengthNote)
    XCTAssertNil(meta.wire["entered"])
    XCTAssertNil(meta.wire["enteredRange"])

    var stopped = self.meta()
    var typed: [UInt16] = []
    var stopGuards = 0
    XCTAssertThrowsError(try keyText(chromium(secret), concealed: true, checkSource: { _, _ in },
                                     checkIntervention: { stopGuards += 1; if stopGuards == 4 { throw userChanged("x") } },
                                     post: { event in if event.kind == .down, let text = event.text { typed += text }; return true },
                                     pause: {}, meta: &stopped))
    XCTAssertEqual(typed, Array("pw\u{1F600}".utf16), "the stop falls after the pair, never inside it")
    XCTAssertNil(stopped.wire["entered"], "a concealed stop carries no count")
  }

  /// The page's side: each key down's unit inserted, a lone first half held until its pair arrives (Blink inserts each
  /// half and the field rejoins them; the fake field's own String would not hold a lone half).
  private func page(_ field: FakeField) -> (KeyEvent) -> Bool {
    var held: [UInt16] = []
    return { event in
      guard event.kind == .down, let text = event.text else { return true }
      if text.count == 1, UTF16.isLeadSurrogate(text[0]) { held = text; return true }
      field.deliver(held + text)
      held = []
      return true
    }
  }
}

private extension Array where Element == String {
  /// The index of the `skipping + 1`-th `element` after `start`.
  func firstIndex(of element: String, after start: Int, skipping: Int) -> Int? {
    var left = skipping
    for index in (start + 1)..<count where self[index] == element {
      if left == 0 { return index }
      left -= 1
    }
    return nil
  }
}
