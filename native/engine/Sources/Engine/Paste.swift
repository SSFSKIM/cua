import AppKit
import ApplicationServices
import Foundation

// Paste and type_text's paste route (the spec's Design, "Paste" and "Text"; R/F-helper-logic.md §7, R/sky-behaviour.md
// §14–15; the vendor's PasteOperation 0x1001b2d2c–0x1001b8e14). One operation, engine-wide one at a time (the FIFO lock,
// Pasteboard.swift), in the vendor's order: the app given route 3's fake activation when it does not believe it has
// focus, before the pasteboard is touched (FUN_1001b2ed8); the focused element's selected range and character count
// taken as the effect baseline, with an observer on the app for `AXSelectedTextChanged` and `AXValueChanged`; the
// pasteboard snapshotted, then the item written through the lazy provider (FUN_1001b76e0); ⌘V posted to the process
// that owns the focused element, with no gap (FUN_1001b382c); up to 2 s for the app to be handed the data
// (FUN_1001b3cfc); the change count checked against the engine's own, then up to 2 s, every 25 ms, for an effect
// (FUN_1001b493c); and the previous contents restored on every path once the pasteboard was taken (taking it clears it,
// so a write that then fails restores too), only while the change count is still the engine's own, so a human's newer
// clipboard is never overwritten (FUN_1001b5030, FUN_100220174). Every write takes the pasteboard only while its count
// is still the one the engine last saw (the snapshot's, then its own), checked in the same main-thread operation as the
// take, so a human copy before any line's write stops the paste as the conflict and is never overwritten.
// The settle runs at the next observation (markActed), as every action's.
//
// cua's departures (#187, Decision Log 2026-11-01): the two waits answer apart, where the vendor remaps its effect
// timeout to the read sentence (FUN_1001b534c). No read in time is `clipboardReadTimedOut`; a read with no effect seen
// where one could have been is `pasteUnconfirmed`, an error, never a success. Both sentences say that delivery is
// unknown and that the field must be observed before any retry, and type_text's add what was confirmed. When the paste
// has no way to see an effect (the baseline empty and no trusted notification source), it answers as soon as the read
// came, with no wait: success with an unconfirmed note (the result's `note`) when the read came after ⌘V, the vendor's
// blind success gated on that timing, else `pasteUnconfirmed`; a Chromium or Electron app's notifications are trusted only while #244's enablement holds for the
// process. Both waits end at the request's deadline too, with that stage's error. Every paste records value-free
// diagnostics in the meta (`paste`, PasteDiagnostics), among them whether the app held key focus at ⌘V
// (`keyFocusAtPaste`), recorded only: it never refuses, and what the paste's own activation did (`focusEnforcement`):
// its click, at the activation point or the inert one outside the frame, which makes the window key before ⌘V
// (Activation.swift; the Decision Log's #187 inert-click entry, 2026-11-01). The paste's first event goes out through
// route 3's delivery guard inside its activation's hold, and the after-action watch runs on until a second after its
// last event, every line's (`pasteOperation`; the Decision Log's #200 paste entry, 2026-11-01).
//
// type_text's paste route is the same operation over its text's lines, read back as the keyed route is (#361,
// TypeReadback.swift; the native engine spec's Decision Log, the #361 entry): each line pasted, each newline a Return
// press posted to the keys' target, one pasteboard snapshot and one restore around the whole, `entered` counting what
// landed. Its delivery is #187's, unchanged: each line's effect waited for before the next part or the restore, so an
// item stays on the pasteboard until the target shows it took it, and a Return before a later line settled before that
// line's baseline (the slot of 2026-11-01), so a late newline can never confirm the next line's paste; a line or a
// Return whose effect never shows stops the text as `pasteUnconfirmed`. The read-back (#361) decides success: the focused
// field is snapshotted once the paste's activation ran and before the pasteboard is touched (`PasteTyping`), after a
// stable range when that activation clicked inside the window (`activationClickPending`); a Return the field does not
// take as text, after a line no effect showed land, is a checkpoint; and once the pasteboard is restored, the
// activation still held, the field is polled for the snapshot with its selection replaced by the text: success only
// when it reads so, else `typeUnconfirmed`, never with an excerpt or lengths (a read or an effect
// does not prove the target took its ⌘V before the restore, so its field could hold the person's clipboard). Every poll ends by the request's deadline, and
// past it no part is sent. Each line's record rides in `meta.paste.perLine`. Every input method's call order holds (the Decision Log's M2a.1 entry, item 5): the
// intervention guard read, its reading put in the meta, the pre-action refusal, then the in-flight check before each
// ⌘V and each Return. The action interval is the posted events' (`InputMeta.posting`): activation and the pasteboard
// are not input to the app, so a paste stopped before its ⌘V keeps startedAt and endedAt null.

/// The vendor's read and effect waits (F §7.4–7.5) and the effect poll's interval.
let pasteReadTimeoutMs: Double = 2_000
let pasteEffectTimeoutMs: Double = 2_000
let pasteEffectIntervalMs: Double = 25

/// The read stage: ⌘V was posted and no app was handed the text in time (the vendor's sentence, then what the model
/// must know: a late read, or a late ⌘V, can still enter something).
let clipboardReadTimedOut = EngineError(name: "clipboardReadTimedOut",
  "Timed out waiting for the application to read the clipboard: ⌘V was sent, but no app read the pasted text in time. Whether anything was entered is unknown: observe the field with get_app_state before any retry, and never retry blindly.")
/// The effect stage: the text was handed over (to some reader: the hand-over names none), but no change was seen in the
/// field, or the field reports none.
let pasteUnconfirmed = EngineError(name: "pasteUnconfirmed",
  "The paste could not be confirmed: ⌘V was sent and the pasted text was read from the clipboard, but no change was seen in the field. The text may have arrived: observe the field with get_app_state before any retry, and never retry blindly.")
/// The Return between two lines showed no effect in time (#187, the slot of 2026-11-01): the next line is not pasted,
/// since its baseline could not hold the Return's effect and that late effect could then confirm it. The paste stage's
/// name, its own sentence.
let returnUnconfirmed = EngineError(name: "pasteUnconfirmed",
  "The text could not be confirmed: a Return was sent for a newline between lines, but no change was seen in the field, so the next line was not pasted. The Return may have arrived: observe the field with get_app_state before any retry, and never retry blindly.")
/// #361: the request's deadline passed between two parts of type_text's paste route, so the rest was not sent.
let pasteDeadlineReached = EngineError(name: "timeoutReached",
  "timeoutReached: the request's deadline passed while the text was being pasted, so the rest of it was not sent. Observe the field with get_app_state before any retry, and never retry blindly.")
let clipboardConflict = EngineError(name: "clipboardConflict",
  "The user may have conflicted with your paste operation. Check the app's state to ensure the user's content did not paste instead of your intended content before continuing.")

/// One step of a paste operation.
enum PastePart: Equatable {
  /// Representations to paste, accounting for `units` UTF-16 units of the request.
  case content([PasteRepresentation], units: Int)
  /// A Return press for one newline (`units`: 2 for CR LF).
  case returnKey(units: Int)
}

/// type_text's text for the paste route: its lines as plain text, each newline (LF, CR or CR LF) a Return press, empty
/// lines pasting nothing.
func pasteParts(typing text: String) -> [PastePart] {
  var parts: [PastePart] = []
  var line = ""
  func flush() {
    if !line.isEmpty { parts.append(.content([PasteRepresentation(type: .string, data: Data(line.utf8))], units: line.utf16.count)) }
    line = ""
  }
  for character in text {
    if character.unicodeScalars.allSatisfy({ $0 == "\n" || $0 == "\r" }) {
      flush()
      parts.append(.returnKey(units: character.utf16.count))
    } else {
      line.append(character)
    }
  }
  flush()
  return parts
}

/// The focused element's state the effect is judged against: its selected range (location, length) and character count,
/// each nil where the element does not support it.
struct EffectReading: Equatable {
  var range: [Int]? = nil
  var characters: Int? = nil
  /// #405: the focused element is a password field, or one whose role or subrole could not be read: its numbers judge the
  /// paste inside the engine (`pasteEffectSeen`) and never leave it.
  var secure = false

  var isEmpty: Bool { range == nil && characters == nil }

  /// Whether its numbers differ from `other`'s: what movement is decided on, never the `secure` mark (#405). For a password
  /// field (either side `secure`) only a number this reading has counts: a number lost since is no movement.
  func moved(from other: EffectReading) -> Bool {
    guard secure || other.secure else { return range != other.range || characters != other.characters }
    return (range != nil && range != other.range) || (characters != nil && characters != other.characters)
  }

  /// Its numbers for the per-line records (`PasteDiagnostics.perLine`): counts and offsets, never text; for a password
  /// field only that it is one.
  var wire: [String: Any] {
    if secure { return ["secure": true] }
    var wire: [String: Any] = [:]
    if let range { wire["range"] = range }
    if let characters { wire["characters"] = characters }
    return wire
  }
}

/// Whether `reading` shows the paste of `units` UTF-16 units over `baseline`: any change, as F §7.5 judges it; but for a
/// password field (#405, either reading `secure`) with both counts known, only a count that moved by exactly the paste,
/// less the selection it replaced, since that count is all the engine sees of the field. `units` nil (a Return's settle)
/// keeps the change rule.
func pasteEffectSeen(_ reading: EffectReading, baseline: EffectReading, units: Int?) -> Bool {
  guard reading.moved(from: baseline) else { return false }
  guard let units, reading.secure || baseline.secure, let before = baseline.characters else { return true }
  guard let after = reading.characters else { return false }
  return after == before - (baseline.range?[1] ?? 0) + units
}

/// Whether a password field's paste is judged by its count alone (#405): a secure baseline with a count, and the line's
/// length known. A notification then only prompts a reading; it confirms nothing by itself.
func pasteJudgedByCount(baseline: EffectReading, units: Int?) -> Bool { units != nil && baseline.secure && baseline.characters != nil }

/// The paste's notification source for the effect wait (#187): none (no observer registered), one whose notifications
/// count (`trusted`), or one registered on an app that may never post them (`untrusted`, a Chromium or Electron process
/// without #244's enablement), which counts as none.
enum NotificationSource: String {
  case trusted, untrusted, none
}

/// Whether a registered observer's notifications can confirm a paste: any app's, except a Chromium or Electron
/// process's while #244's web-accessibility enablement does not hold for it, since such a process posts no
/// `AXValueChanged` for its page with accessibility off.
func notificationSource(registered: Bool, chromiumFamily: Bool, enablementHolds: Bool) -> NotificationSource {
  guard registered else { return .none }
  return !chromiumFamily || enablementHolds ? .trusted : .untrusted
}

/// How the effect wait ended: an effect seen (by a trusted notification, or by the reading's change), its time run
/// out, or nothing to watch at all (`noChannel`: the baseline empty and no trusted source), answered at once.
enum EffectOutcome: String {
  case notification, reading, timeout, noChannel
}

/// The effect wait of one paste (F §7.5): a trusted observer's notification counts once the app was handed the data and
/// ⌘V was posted; otherwise a change of the reading against its baseline. The reading is given the milliseconds the
/// wait has left (infinite for the baseline), which the engine's reading caps its AX messaging timeouts by, and answers
/// nil when it sent no read. The reading and the clock are replaceable for the tests; the clock also times the paste's
/// diagnostics (`runPaste`).
final class PasteEffect: @unchecked Sendable {
  private var source: NotificationSource
  private let read: (Double) -> EffectReading?
  let now: () -> Double
  private let sleep: (Double) -> Void
  private let lock = NSLock()
  private var handedOver = false
  private var readAt: Double?
  private var postedAt: Double?
  private var readAfterPost: Double?
  private var started = false
  private var seen = false
  private var baseline = EffectReading()
  private var confirming: EffectReading?

  init(source: NotificationSource = .none, readWithin: @escaping (Double) -> EffectReading?, now: @escaping () -> Double = monotonicMilliseconds,
       sleep: @escaping (Double) -> Void = { usleep(UInt32(max(0, $0) * 1000)) }) {
    self.source = source
    self.read = readWithin
    self.now = now
    self.sleep = sleep
  }

  /// A reading that takes no budget (the unit tests' instant one).
  convenience init(source: NotificationSource = .none, read: @escaping () -> EffectReading, now: @escaping () -> Double = monotonicMilliseconds,
                   sleep: @escaping (Double) -> Void = { usleep(UInt32(max(0, $0) * 1000)) }) {
    self.init(source: source, readWithin: { _ in read() }, now: now, sleep: sleep)
  }

  /// Before a write: the baseline taken, the flags reset.
  func begin() {
    let reading = read(.infinity) ?? EffectReading()
    lock.lock()
    handedOver = false
    readAt = nil
    postedAt = nil
    readAfterPost = nil
    started = false
    seen = false
    baseline = reading
    confirming = nil
    lock.unlock()
  }

  /// An observer now reports to this watch (`notification`), its notifications counting only when `trusted`.
  func observed(_ source: NotificationSource) { locked { self.source = source } }
  /// The provider handed a representation over: the first time since `begin` is kept for the diagnostics, and so is the
  /// first at or after ⌘V's post, separately, since each representation of an item (HTML, RTF, plain) is handed over on
  /// its own: a reader before ⌘V and the target after it are two hand-overs (#187 re-review). A representation read
  /// again gives no callback.
  func providerRead() {
    let at = now()
    locked {
      handedOver = true
      if readAt == nil { readAt = at }
      if let postedAt, at >= postedAt, readAfterPost == nil { readAfterPost = at }
    }
  }
  /// ⌘V is about to be posted, at `at` on `now`'s clock (when given: what a hand-over after it is judged against).
  func pasteStarted(at: Double? = nil) {
    locked {
      started = true
      postedAt = at
    }
  }
  /// A Return is about to be posted, at `at` on `now`'s clock: a key has no hand-over, so a notification from here on
  /// counts for its settle (`settle`).
  func keyPosted(at: Double) {
    locked {
      handedOver = true
      started = true
      postedAt = at
    }
  }
  /// An observed `AXSelectedTextChanged` or `AXValueChanged`.
  func notification() { locked { if source == .trusted && handedOver && started { seen = true } } }

  /// The notification source, whether the baseline is empty, and the first hand-over's time on `now`'s clock (nil
  /// before one), for the diagnostics.
  var notificationSource: NotificationSource { locked { source } }
  var baselineEmpty: Bool { locked { baseline.isEmpty } }
  var firstReadAt: Double? { locked { readAt } }
  /// The first hand-over at or after ⌘V's post (nil when none came after it).
  var firstReadAfterPostAt: Double? { locked { readAfterPost } }
  /// The baseline the last `begin` took, and the reading that confirmed the last wait (nil unless it was `reading`).
  var baselineReading: EffectReading { locked { baseline } }
  var confirmingReading: EffectReading? { locked { confirming } }

  /// Polls for the effect until `timeoutMs` passes. With neither a trusted source nor a baseline there is nothing that
  /// could show one, and it answers `noChannel` at once. Each read is given the time left, and a changed reading that
  /// came back after the time ran out is not accepted (#187 review: a slow target's late reply must not confirm a line).
  /// `units`, the length of the text the field takes, judges a password field's reading (`pasteEffectSeen`), and where
  /// its count decides (`pasteJudgedByCount`) a notification does not confirm by itself.
  func wait(timeoutMs: Double = pasteEffectTimeoutMs, intervalMs: Double = pasteEffectIntervalMs, units: Int? = nil) -> EffectOutcome {
    let (baseline, trusted) = locked { (self.baseline, source == .trusted) }
    guard trusted || !baseline.isEmpty else { return .noChannel }
    let byCount = pasteJudgedByCount(baseline: baseline, units: units)
    let start = now()
    while true {
      if !byCount, locked({ seen }) { return .notification }
      let left = timeoutMs - (now() - start)
      if left <= 0 { return .timeout }
      let reading = baseline.isEmpty ? nil : read(left)
      if now() - start >= timeoutMs { return .timeout }
      if let reading, pasteEffectSeen(reading, baseline: baseline, units: units) {
        locked { confirming = reading }
        return .reading
      }
      sleep(max(0, min(intervalMs, timeoutMs - (now() - start))))
    }
  }

  /// The settle of a Return posted between two lines (#187, the slot of 2026-11-01), after `begin` and `keyPosted` before
  /// the Return, so the next line's baseline holds the Return's effect and only that line's own paste can confirm it.
  /// With a baseline, the reading must move from it and then hold for one interval (a reading's requests are not atomic,
  /// and a late half of the Return's effect must not land after the next baseline): `reading`; a reading that moved and
  /// had not held when the time ran out is `timeout`, never success. With none, a trusted notification after the post (`notification`); with
  /// neither, `noChannel` at once (the next line can then be confirmed by no reading either). `timeout` when the effect
  /// never showed; a reading that came back after the time ran out is not accepted, as in `wait`.
  func settle(timeoutMs: Double = pasteEffectTimeoutMs, intervalMs: Double = pasteEffectIntervalMs) -> EffectOutcome {
    let baseline = locked { self.baseline }
    guard !baseline.isEmpty else { return wait(timeoutMs: timeoutMs, intervalMs: intervalMs) }
    let start = now()
    var moved: EffectReading?
    while true {
      let left = timeoutMs - (now() - start)
      if left <= 0 { return .timeout }
      let reading = read(left)
      if now() - start >= timeoutMs { return .timeout }
      if let reading, reading.moved(from: baseline) {
        if let moved, !reading.moved(from: moved) { return .reading }
        moved = reading
      }
      sleep(max(0, min(intervalMs, timeoutMs - (now() - start))))
    }
  }

  private func locked<T>(_ body: () -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    return body()
  }
}

/// The 3a predicate (#187), read just before each ⌘V and recorded only, never refusing: whether the app holds key focus
/// where the paste goes. It holds when the app is frontmost or the window server's key-focus process is the app's (or
/// the keys' target's), and the app's focused element lies in the window route 3 prepared (`primaryWindow`, the app's
/// focused window first). The vendor's analogue is `targetForKeyboardEvent` after `safelyEnforceActiveState`
/// (FUN_1001b382c); cua's activation runs no such step, so a background Chromium can be "active" with no key window.
/// Two process reads and two Accessibility reads: no event, no write.
struct KeyFocusReading: Equatable {
  let frontmost: Bool
  let keyFocusProcess: Bool
  /// Nil when the app's focused element (or its window) could not be read.
  let focusedInWindow: Bool?

  var holds: Bool { (frontmost || keyFocusProcess) && focusedInWindow == true }

  var wire: [String: Any] {
    ["holds": holds, "frontmost": frontmost, "keyFocusProcess": keyFocusProcess, "focusedInWindow": focusedInWindow ?? NSNull()]
  }
}

/// What the paste's own activation did, on every line's diagnostics (`PasteDiagnostics.focusEnforcement`, #187): where
/// the activation point lay against the frame, never the point, and the click it posted (`ActivationClickKind`: at the
/// activation point, the inert one outside the frame, or none and why); the times are from the activation's subtype 1
/// and from its click to the line's ⌘V, on route 3's clock. `activated` false: the app believed it had focus, or the
/// paste shared another holder's activation (an arm still unconsumed there it consumes on joining, recorded in the input meta's activationClickKind), and neither the click nor
/// the times are this paste's.
struct PasteFocusEnforcement {
  var activated = false
  var point: ActivationPointPlace?
  var click: ActivationClickKind?
  var activatedAt: Double?
  var clickPostedAt: Double?
  var activationToCommandVMs: Double?
  var clickToCommandVMs: Double?

  init(activation: FakeActivation?) {
    guard let activation, let at = activation.activatedAt else { return }
    activated = true
    activatedAt = at
    point = activation.pointPlace
    click = activation.clickKind
    clickPostedAt = activation.clickPostedAt
  }

  /// The line's ⌘V is about to be posted, at `at` on route 3's clock.
  mutating func commandV(at: Double) {
    activationToCommandVMs = activatedAt.map { at - $0 }
    clickToCommandVMs = clickPostedAt.map { at - $0 }
  }

  var wire: [String: Any] {
    var wire: [String: Any] = ["activated": activated]
    if let point { wire["point"] = point.rawValue }
    if let click { wire["click"] = click.wire }
    if let activationToCommandVMs { wire["activationToCommandVMs"] = (activationToCommandVMs * 10).rounded() / 10 }
    if let clickToCommandVMs { wire["clickToCommandVMs"] = (clickToCommandVMs * 10).rounded() / 10 }
    return wire
  }
}

/// How the read wait ended: a hand-over, the provider released (the item replaced or the pasteboard cleared), its 2 s
/// run out, or the request's deadline first.
enum ReadOutcome: String {
  case handedOver, released, timeout, deadline
}

/// Only a verified ownership change before the clear qualifies as a clean skip.
enum RestoreOutcome: String {
  case restored, skippedChanged, notTaken, failed
}

/// The Return that opened a line (#187, the slot of 2026-11-01), on that line's diagnostics: how its settle ended (an
/// `EffectOutcome`'s name, or "deadline"), the time from its post to that end, and from its post to the line's ⌘V.
/// `postedAt` is on the paste's clock and stays off the wire.
struct OpeningReturn {
  var postedAt: Double
  var settle: String? = nil
  var settleMs: Double? = nil
  var toCommandVMs: Double? = nil

  var wire: [String: Any] {
    var wire: [String: Any] = [:]
    if let settle { wire["settle"] = settle }
    if let settleMs { wire["settleMs"] = (settleMs * 10).rounded() / 10 }
    if let toCommandVMs { wire["toCommandVMs"] = (toCommandVMs * 10).rounded() / 10 }
    return wire
  }
}

/// One paste's value-free diagnostics (#187), for the last line the operation pasted or tried to (the one that failed,
/// or the last on success), carried in the input meta as `paste`: never the clipboard's contents or the field's text.
/// `perLine` adds one record per line the operation reached (the slot of 2026-11-01): a line is reached when its paste
/// began or the Return opening it was posted and settled (a Return after the last pasted line is not settled, and the
/// line it opens has no record), each with its waits, its times against its own ⌘V, its baseline and confirming
/// readings as numbers only, and its opening Return; the top-level fields stay the last line's. Times are milliseconds on the engine's monotonic clock; `readAfterPostMs` is signed, negative for a
/// read before ⌘V was posted (a clipboard manager's, say). The main thread serves the provider's hand-over, so
/// `mainLagMs` is how long a block queued on it at ⌘V waited to run (`mainLagOpen` while it had not run at the answer:
/// the lag is then at least the value). type_text's read-back answers in `meta.typeReadback` (#361).
struct PasteDiagnostics {
  var line: Int
  var lines: Int
  var notificationSource: NotificationSource
  var baselineEmpty: Bool
  var keyFocusAtPaste: KeyFocusReading? = nil
  /// What the paste's own activation did (#187), nil only when the caller gave none (runPaste's own tests).
  var focusEnforcement: PasteFocusEnforcement? = nil
  var readWait: ReadOutcome? = nil
  var readWaitMs: Double? = nil
  var readAfterPostMs: Double? = nil
  /// The first hand-over at or after ⌘V's post (a representation the target took after a reader took another before):
  /// what a paste with no channel is answered by.
  var firstReadAfterPostMs: Double? = nil
  /// An `EffectOutcome`'s name, or "deadline" when the request's deadline ended the wait before its 2 s.
  var effectWait: String? = nil
  var effectWaitMs: Double? = nil
  var mainLagMs: Double? = nil
  var mainLagOpen = false
  var restore: RestoreOutcome? = nil
  /// The wait the line reached: "returnEffect" once the Return opening it was posted (its settle), "read" once ⌘V was
  /// posted, "effect" once the read wait passed; nil before either.
  var stage: String? = nil
  /// Whether the line's effect was seen, once its effect stage ended (false also for an unconfirmed success).
  var confirmed: Bool? = nil
  /// The operation's lines so far that were pasted with no channel to see them, read after ⌘V (`PasteOutcome`).
  var unconfirmedLines = 0
  /// The line's effect baseline and, when a reading confirmed it, that reading (`perLine` only).
  var baseline: EffectReading? = nil
  var confirming: EffectReading? = nil
  /// When the effect wait ended, from ⌘V's post: the confirmation's time when it was confirmed.
  var effectAfterPostMs: Double? = nil
  /// The Return that opened the line, settled before its baseline (nil for line 1 and a line no settled Return opened).
  var openingReturn: OpeningReturn? = nil
  /// The operation's earlier lines' records, oldest first.
  var earlier: [PasteDiagnostics] = []
  /// Every ⌘V and Return the operation posted so far, in order, each with the Unix-ms interval of its events: taken just
  /// before they are made and posted and just after their post returns, on the clock the action interval uses (ruling
  /// 1341: sitting C's chrome/intervention.firesPaste orders them against the person's keystroke). An event withheld at
  /// its post is not among them.
  var posts: [PastePost] = []

  /// One line's record in `perLine`.
  var lineWire: [String: Any] {
    var wire: [String: Any] = ["line": line]
    if let stage { wire["stage"] = stage }
    if let confirmed { wire["confirmed"] = confirmed }
    if let keyFocusAtPaste { wire["keyFocusAtPaste"] = keyFocusAtPaste.wire }
    if let readWait { wire["readWait"] = readWait.rawValue }
    if let readWaitMs { wire["readWaitMs"] = rounded(readWaitMs) }
    if let readAfterPostMs { wire["readAfterPostMs"] = rounded(readAfterPostMs) }
    if let firstReadAfterPostMs { wire["firstReadAfterPostMs"] = rounded(firstReadAfterPostMs) }
    if let effectWait { wire["effectWait"] = effectWait }
    if let effectWaitMs { wire["effectWaitMs"] = rounded(effectWaitMs) }
    if let effectAfterPostMs { wire["effectAfterPostMs"] = rounded(effectAfterPostMs) }
    if let baseline { wire["baseline"] = baseline.wire }
    if let confirming { wire["confirming"] = confirming.wire }
    if let openingReturn { wire["openingReturn"] = openingReturn.wire }
    return wire
  }

  var wire: [String: Any] {
    var wire: [String: Any] = ["line": line, "lines": lines, "notificationSource": notificationSource.rawValue, "baselineEmpty": baselineEmpty]
    if let stage { wire["stage"] = stage }
    if let confirmed { wire["confirmed"] = confirmed }
    if unconfirmedLines > 0 { wire["unconfirmedLines"] = unconfirmedLines }
    if let keyFocusAtPaste { wire["keyFocusAtPaste"] = keyFocusAtPaste.wire }
    if let focusEnforcement { wire["focusEnforcement"] = focusEnforcement.wire }
    if let readWait { wire["readWait"] = readWait.rawValue }
    if let readWaitMs { wire["readWaitMs"] = rounded(readWaitMs) }
    if let readAfterPostMs { wire["readAfterPostMs"] = rounded(readAfterPostMs) }
    if let firstReadAfterPostMs { wire["firstReadAfterPostMs"] = rounded(firstReadAfterPostMs) }
    if let effectWait { wire["effectWait"] = effectWait }
    if let effectWaitMs { wire["effectWaitMs"] = rounded(effectWaitMs) }
    if let mainLagMs { wire["mainLagMs"] = rounded(mainLagMs) }
    if mainLagOpen { wire["mainLagOpen"] = true }
    if let restore { wire["restore"] = restore.rawValue }
    wire["posts"] = posts.map { ["key": $0.key.rawValue, "at": Int($0.at), "doneAt": Int($0.doneAt)] as [String: Any] }
    wire["perLine"] = (earlier + [self]).map { $0.lineWire }
    return wire
  }

  private func rounded(_ ms: Double) -> Double { (ms * 10).rounded() / 10 }
}

/// One key the paste posted (`PasteDiagnostics.posts`): which, and its events' interval in Unix milliseconds: `at` before
/// the group is made and posted, `doneAt` after its post returned. The key down, the group's second event, lies between.
struct PastePost: Equatable {
  enum Key: String { case commandV, `return` }
  let key: Key
  let at: Int64
  let doneAt: Int64
}

/// When a block queued on the main thread at ⌘V ran (the main thread's lag, `PasteDiagnostics.mainLagMs`).
private final class MainLag: @unchecked Sendable {
  private let lock = NSLock()
  private var ran: Double?
  var ranAt: Double? { lock.withLock { ran } }
  func mark(_ at: Double) { lock.withLock { ran = at } }
}

/// The operation over `parts`, the lock already held and the app already prepared: the snapshot first, then per part the
/// write, ⌘V and the two waits, or a Return press; the previous contents restored once anything was written, on every
/// path, while the change count is the engine's own. `entered` counts the units of the parts that landed. Both waits end
/// at `remainingMs` (the request's deadline from now) when it comes before their own time, with that stage's error;
/// `keyFocusAtPaste` is read just before each ⌘V and `mainProbe` queues the main-thread probe there, both for
/// `meta.paste` only, as is `focusEnforcement`, whose times to ⌘V are read on `activationNow` (route 3's clock) there
/// too. A line with no channel to see its effect (`EffectOutcome.noChannel`) counts as pasted, unconfirmed,
/// when its read came after ⌘V was posted (positive evidence of delivery, none against it), and is `pasteUnconfirmed`
/// when the only read came before (a foreign reader's: the provider is not asked again for the target). Every ⌘V and
/// Return goes out through `deliver`, which posts it and answers the delivery guard's outcome when one ran (#200 on the
/// paste route: the engine's runs it on the first event alone), kept as `meta.delivery`.
///
/// `beforePart`, type_text's read-back (#361, `PasteTyping`), runs before each line and before a Return that no effect
/// evidence showed the text before it land: there it is the checkpoint before a Return the field does not take as text,
/// whose failure withholds that Return; where the effect wait or the Return's settle saw the field change, the Return
/// goes as it does on #187's path, and the read-back's final poll decides. The effect wait, the Return's settle and the
/// clipboard's holding are #187's on every path: an item stays on the pasteboard until its line's effect is seen, so
/// no restore lands under a ⌘V the target has not handled (the hosted run 44429799569: Chrome read a later line's ⌘V
/// after a restore that did not wait). With `beforePart`, past the request's deadline no further part is sent
/// (`pasteDeadlineReached`).
///
/// `transport`, type_text's (#600, rulings 1272 and 1273): R3's post gate (`PasteTransport.gate`) runs in the one
/// posting function immediately before every ⌘V and Return, and safety rests on it alone. For the answer, every reading
/// the effect watch takes is classified at the reading (`sample`); after a line's wait and a Return's settle, `stop`
/// raises a change they saw before the line or the Return counts and before a timeout's generic error; a notification,
/// which reads nothing, has the field itself classified first (`classifyField`).
///
/// `unixNow` stamps each key that went (`PasteDiagnostics.posts`, ruling 1341), read just before its events and again
/// just after their post returns.
@discardableResult
func runPaste(_ parts: [PastePart], pasteboard: PasteboardAccess, effect: PasteEffect, readTimeoutMs: Double = pasteReadTimeoutMs,
              remainingMs: () -> Double = { .infinity }, keyFocusAtPaste: () -> KeyFocusReading? = { nil },
              focusEnforcement: PasteFocusEnforcement? = nil, activationNow: () -> Double = monotonicMilliseconds,
              mainProbe: (@escaping @Sendable () -> Void) -> Void = { DispatchQueue.main.async(execute: $0) },
              deliver: (() -> Void) throws -> DeliveryGuardOutcome? = { $0(); return nil },
              beforePart: ((Int) throws -> Void)? = nil, transport: PasteTransport? = nil, unixNow: () -> Int64 = unixMilliseconds,
              checkInFlight: () throws -> Void, beforeFirstKey: () throws -> Void = {}, postPaste: () -> Bool, postReturn: () -> Bool,
              keyFailure: () -> EngineError? = { nil },
              entered: inout Int, meta: inout InputMeta) throws -> PasteOutcome {
  try NativeStop.check()
  let state = pasteboard.snapshot()
  let snapshot = state.items
  var own: Int?
  let lines = 1 + parts.filter { if case .returnKey = $0 { return true } else { return false } }.count
  var line = 1
  var outcome = PasteOutcome(pastedLines: 0, unconfirmedLines: 0)
  var probe: (postAt: Double, lag: MainLag)?
  /// Whether the last part's effect was seen (the line's effect wait, or the Return's settle): #361's checkpoint before a
  /// Return runs only where it was not.
  var lastSeen = false
  /// Every key posted, for the diagnostics (`PasteDiagnostics.posts`).
  var posts: [PastePost] = []
  /// The answer's diagnostics: the main thread's lag as of now, the restore's outcome and the keys posted.
  func finish(_ restored: RestoreOutcome) {
    if restored == .failed {
      meta.nativeCleanupUnconfirmed = true
      NativeStop.current?.cleanup.uncertain()
    }
    guard meta.paste != nil else { return }
    meta.paste?.posts = posts
    if let probe {
      let ran = probe.lag.ranAt
      meta.paste?.mainLagMs = (ran ?? effect.now()) - probe.postAt
      meta.paste?.mainLagOpen = ran == nil
    }
    meta.paste?.restore = restored
  }
  /// The line `number`'s diagnostics, its baseline just taken, made the meta's: the earlier lines' records carried on
  /// (`perLine`), and the line's own opening Return when its record was begun at that Return.
  func beginLine(_ number: Int) {
    var record = PasteDiagnostics(line: number, lines: lines, notificationSource: effect.notificationSource, baselineEmpty: effect.baselineEmpty,
                                  focusEnforcement: focusEnforcement, unconfirmedLines: outcome.unconfirmedLines)
    record.baseline = effect.baselineReading
    if var current = meta.paste {
      if current.line == number {
        record.openingReturn = current.openingReturn
        record.earlier = current.earlier
      } else {
        record.earlier = current.earlier
        current.earlier = []
        record.earlier.append(current)
      }
    }
    meta.paste = record
  }
  /// One ⌘V or Return posted through `deliver`; the action interval is the events' own, never the guard's samples.
  /// `beforeFirstKey` runs just before the first of them (ruling 1207: the deadline, after the snapshot, the baseline,
  /// the write and the key-focus read), inside the restore's reach.
  /// `anyPosted`: whether any of them went (#602), noted as it goes, so a delivery guard that throws after the events
  /// still counts them.
  ///
  /// #600 (ruling 1273), R3: this is type_text's one posting function for every ⌘V and Return, and `transport.gate`
  /// runs inside the delivery, immediately before the events, with nothing posted in between; a gate that stops
  /// posts nothing and its error is raised once the delivery returns. `checkInFlight` runs there last, after the gate, the
  /// same way. `isReturn`: the event withheld is a Return.
  var keyed = false
  var anyPosted = false
  func posting(_ events: () -> Bool, isReturn: Bool) throws -> Bool {
    if !keyed {
      try beforeFirstKey()
      keyed = true
    }
    return try withoutActuallyEscaping(events) { events in
      try withoutActuallyEscaping(remainingMs) { remainingMs in
      try withoutActuallyEscaping(checkInFlight) { checkInFlight in
      try withoutActuallyEscaping(unixNow) { unixNow in
      var posted = false
      var gated: Error?
      if let outcome = try deliver({
        if let transport {
          do { try transport.gate(isReturn) } catch { gated = error; return }
          // A gate's reads take time: past the request's deadline nothing is posted after it (ruling 1275).
          if remainingMs() <= 0 { gated = pasteDeadlineReached; return }
        }
        // The intervention check runs again as the last step before the events (the whole-branch review's scalpel-5#1):
        // the key-focus reading, the delivery guard's and the gate's reads all come after the check that follows a
        // write, and a person's event during them stops the key it would otherwise go after.
        do {
          if !anyPosted { try AppRequest.current?.checkWebFocusBeforeFirstKey?() }
          try checkInFlight()
          try NativeStop.check()
        } catch { gated = error; return }
        let at = unixNow()
        posted = meta.posting(events)
        let doneAt = unixNow()
        if posted {
          anyPosted = true
          posts.append(PastePost(key: isReturn ? .return : .commandV, at: at, doneAt: doneAt))
        }
      }) { meta.delivery = outcome }
      if let gated { throw gated }
      if !posted, let failure = keyFailure() { throw failure }
      return posted
      }
      }
      }
    }
  }
  // A Return before a later line is settled (its effect waited for) before that line's baseline; one after the last
  // pasted line is not, since no later baseline depends on it.
  let lastContent = parts.lastIndex { if case .content = $0 { return true } else { return false } }
  do {
    // Do not even post a leading Return if a later line would require
    // destroying data we cannot restore. Return-only input needs no take.
    if lastContent != nil && !state.complete {
      throw EngineError(name: "clipboardSnapshotIncomplete", "The clipboard could not be saved in full. It was left untouched and no paste or Return was sent.")
    }
    for (index, part) in parts.enumerated() {
      try NativeStop.check()
      // #600: whether the part after this one is a Return, which a stop after this part's waits withholds.
      let returnNext: Bool
      if index + 1 < parts.count, case .returnKey = parts[index + 1] { returnNext = true } else { returnNext = false }
      // #361: the read-back before each line, and its checkpoint before a Return no effect showed the text before land.
      if case .returnKey = part, lastSeen {} else { try beforePart?(index) }
      // #361: no part of type_text's goes out past the request's deadline.
      if beforePart != nil, remainingMs() <= 0 { throw pasteDeadlineReached }
      switch part {
      case .content(let representations, let units):
        let provider = LazyPasteProvider(representations) { effect.providerRead() }
        effect.begin()
        beginLine(line)
        probe = nil
        guard let item = provider.item() else { throw clipboardWriteFailed }
        // The write takes the pasteboard only while it still holds what the engine last saw there (the snapshot's count
        // for the first line, its own write's for a later one), checked at the take itself: a human copy at any moment
        // before it, the baseline's reads included, stops the paste as the conflict, and the restore below, guarded by
        // the same count, leaves their contents alone.
        try NativeStop.check()
        guard let write = pasteboard.write(item, expecting: own ?? state.changeCount) else {
          try NativeStop.check()
          throw clipboardConflict
        }
        // Taking the pasteboard cleared it: the restore is armed from here, whether or not the item was written.
        own = write.own
        guard write.written else { throw clipboardWriteFailed }
        let written = write.own
        try checkInFlight()
        meta.paste?.keyFocusAtPaste = keyFocusAtPaste()
        meta.paste?.focusEnforcement?.commandV(at: activationNow())
        let postAt = effect.now()
        if let returnAt = meta.paste?.openingReturn?.postedAt { meta.paste?.openingReturn?.toCommandVMs = postAt - returnAt }
        effect.pasteStarted(at: postAt)
        let lag = MainLag()
        mainProbe { [effect] in lag.mark(effect.now()) }
        probe = (postAt, lag)
        guard try posting(postPaste, isReturn: false) else { throw EngineError(name: "eventCreationFailed", "The paste key events could not be created.") }
        meta.paste?.stage = "read"

        // The read wait: its 2 s, or the request's deadline when that comes first.
        let readBudget = min(readTimeoutMs, max(0, remainingMs()))
        let readStart = effect.now()
        let handed = provider.waitForRead(timeoutMs: readBudget)
        meta.paste?.readWaitMs = effect.now() - readStart
        meta.paste?.readAfterPostMs = effect.firstReadAt.map { $0 - postAt }
        meta.paste?.firstReadAfterPostMs = effect.firstReadAfterPostAt.map { $0 - postAt }
        meta.paste?.readWait = handed ? (provider.read ? .handedOver : .released) : (readBudget < readTimeoutMs ? .deadline : .timeout)
        guard handed else { throw clipboardReadTimedOut }
        guard pasteboard.changeCount == written else { throw clipboardConflict }

        // The effect wait, bounded the same way.
        meta.paste?.stage = "effect"
        let effectBudget = min(pasteEffectTimeoutMs, max(0, remainingMs()))
        let effectStart = effect.now()
        // A password field's count is judged against the text it takes: the plain text, not a markup source (#405).
        let seen = effect.wait(timeoutMs: effectBudget, units: deliveredUnits(representations) ?? units)
        // #600: a notification is no reading: the field itself is classified before it is relied on. Then any change a
        // reading saw stops the paste before the line counts, before the generic timeout, the next Return withheld.
        if seen == .notification { transport?.classifyField() }
        try transport?.stop(returnNext)
        meta.paste?.effectWaitMs = effect.now() - effectStart
        meta.paste?.effectAfterPostMs = effect.now() - postAt
        meta.paste?.confirming = effect.confirmingReading
        meta.paste?.effectWait = seen == .timeout && effectBudget < pasteEffectTimeoutMs ? "deadline" : seen.rawValue
        let confirmed = seen == .notification || seen == .reading
        meta.paste?.confirmed = confirmed
        lastSeen = confirmed
        if !confirmed {
          // No channel, and a hand-over came at or after ⌘V (any representation's, not only the first read): pasted,
          // unconfirmed. Anything else is unconfirmed as an error.
          guard seen == .noChannel, effect.firstReadAfterPostAt != nil else { throw pasteUnconfirmed }
          outcome.unconfirmedLines += 1
          meta.paste?.unconfirmedLines = outcome.unconfirmedLines
        }
        outcome.pastedLines += 1
        entered += units
      case .returnKey(let units):
        // The Return's settle (#187, the slot of 2026-11-01): its baseline taken before it is posted, on the record of the
        // line it opens, then its effect waited for, bounded as the effect wait is, so the next line's baseline holds it.
        let settles = lastContent.map { index < $0 } ?? false
        if settles {
          effect.begin()
          beginLine(line + 1)
        }
        try checkInFlight()
        let returnAt = effect.now()
        // The notification gate is armed before the post, as for a ⌘V: a field's only report of the Return may come while
        // its delivery guard still samples.
        if settles { effect.keyPosted(at: returnAt) }
        guard try posting(postReturn, isReturn: true) else { throw EngineError(name: "eventCreationFailed", "A key event could not be created.") }
        line += 1
        lastSeen = false
        if settles {
          meta.paste?.stage = "returnEffect"
          meta.paste?.openingReturn = OpeningReturn(postedAt: returnAt)
          let budget = min(pasteEffectTimeoutMs, max(0, remainingMs()))
          let settled = effect.settle(timeoutMs: budget)
          // #600: as after a line's wait: a notification classifies the field itself; a change stops before the settle
          // counts, and before its timeout, the next Return withheld when one follows ("a\n\nb").
          if settled == .notification { transport?.classifyField() }
          try transport?.stop(returnNext)
          meta.paste?.openingReturn?.settleMs = effect.now() - returnAt
          meta.paste?.openingReturn?.settle = settled == .timeout && budget < pasteEffectTimeoutMs ? "deadline" : settled.rawValue
          if settled == .timeout {
            // The Return's effect never showed: the line it opens is unconfirmed and not pasted, and the Return not counted.
            meta.paste?.confirmed = false
            throw returnUnconfirmed
          }
          lastSeen = settled == .reading || settled == .notification
        }
        entered += units
      }
      // A committed paste still owns the clipboard through the read/effect waits.
      if let failure = keyFailure() { throw failure }
    }
  } catch {
    // #602: stopped before its first ⌘V or Return went out (a write refused, the guard, the deadline, a first event that
    // could not be created), nothing of the text was posted.
    if !anyPosted { meta.beforeInput = true }
    // A read or effect timeout with the count moved is the conflict (F §7.6): the user's copy, not the app's silence. A
    // Return's settle is no paste of anyone's contents, so its error stays its own.
    let moved = own.map { pasteboard.changeCount != $0 } ?? false
    let pasting = meta.paste?.stage != "returnEffect"
    finish(restore(snapshot, own: own, on: pasteboard))
    if moved && pasting, let failure = error as? EngineError,
       [clipboardReadTimedOut.errorName, pasteUnconfirmed.errorName].contains(failure.errorName) { throw clipboardConflict }
    throw error
  }
  let restored = restore(snapshot, own: own, on: pasteboard)
  finish(restored)
  if restored == .failed {
    throw EngineError(name: "clipboardRestoreFailed", "The previous clipboard contents could not be restored. Input may already have arrived; do not retry blindly.")
  }
  return outcome
}

/// A paste operation that answered success: the lines it pasted, and how many of them had no channel to see their
/// effect and were pasted on their read after ⌘V alone.
struct PasteOutcome: Equatable {
  var pastedLines: Int
  var unconfirmedLines: Int
}

/// The answer's text for a success with unconfirmed lines, which the service adds to the tool result's content (the
/// result's `note`); nil when every line's effect was seen. The paste method's: type_text's paste route answers its
/// read-back instead (#361).
func pasteUnconfirmedNote(_ outcome: PasteOutcome) -> String? {
  guard outcome.unconfirmedLines > 0 else { return nil }
  let tail = "but this field can't be read back, so the change couldn't be seen. Observe the field if the next step depends on it."
  if outcome.pastedLines <= 1 { return "Pasted, unconfirmed: the app read the text after ⌘V, " + tail }
  return "\(outcome.pastedLines) lines pasted, \(outcome.unconfirmedLines) unconfirmed: the app read each after ⌘V, " + tail
}

/// The restore (F §7.6): only after a write, and only while the pasteboard still holds what the engine wrote, which the
/// restore itself checks at its clear.
private func restore(_ snapshot: PasteboardSnapshot?, own: Int?, on pasteboard: PasteboardAccess) -> RestoreOutcome {
  guard let own else { return .notTaken }
  return pasteboard.restore(snapshot, expecting: own)
}

/// type_text's paste-route error, for the two whose delivery is unknown, with what was confirmed: the units entered
/// of the text's, the lines before the failed one complete (how many of them unconfirmed, pasted on their read alone),
/// and that line's state unknown; and (#361) for the deadline between two parts, the units entered before it. Any other
/// error, the read-back's `typeUnconfirmed` among them, is as is.
func typedPasteError(_ error: EngineError, entered: Int, total: Int, line: Int?, lines: Int?, unconfirmedLines: Int = 0) -> EngineError {
  if error.errorName == pasteDeadlineReached.errorName, error.message == pasteDeadlineReached.message {
    return EngineError(name: error.errorName, error.message + " Entered before it: \(entered) of \(total) characters.", extra: error.extra)
  }
  guard [clipboardReadTimedOut.errorName, pasteUnconfirmed.errorName].contains(error.errorName) else { return error }
  let confirmed: String
  if let line, let lines, lines > 1 {
    let unconfirmed = unconfirmedLines > 0 ? ", \(unconfirmedLines) of them unconfirmed" : ""
    confirmed = " Confirmed entered: \(entered) of \(total) characters (\(line - 1) of \(lines) lines complete\(unconfirmed)); line \(line) is in an unknown state."
  } else {
    confirmed = " Confirmed entered: \(entered) of \(total) characters; the line being pasted is in an unknown state."
  }
  return EngineError(name: error.errorName, error.message + confirmed, extra: error.extra)
}

/// What the paste operates on, as the input method's checks found it: the app, its application element, the process that
/// owns its focused element (the keys' target) and the request's intervention guard.
struct PasteTarget {
  let app: ResolvedApp
  let pid: pid_t
  let application: AXUIElement
  /// The keys' process as read before anything was touched (the forbidden list's early check).
  let keyboard: pid_t
  let guarding: InterventionGuard
  /// The keys' process read again once the paste's activation has run, checked and driven (`Engine.finalKeyTarget`,
  /// ruling 1206); nil keeps `keyboard` (the unit tests' fixed target).
  var reread: (() throws -> KeyTarget)? = nil
}

extension Engine {
  // MARK: paste

  /// `paste {app, text, format?, concealed?}`: the text in its format (RichText.swift) pasted into the app's focused
  /// element, reported as `inputRoute: "paste"`. A concealed request is refused before anything is touched: secrets
  /// never take the pasteboard, which clipboard managers poll and keep.
  func paste(_ args: [String: Any], _ context: ExecutionContext) throws -> Any {
    var meta = InputMeta(context)
    var named: (pid: pid_t, name: String)?
    // #602: until the operation begins nothing is pasted; from then on it marks the meta `beforeInput` itself.
    var pasteBegun = false
    if (args["concealed"] as? NSNumber)?.boolValue == true {
      meta.beforeInput = true
      throw withMeta(EngineError(name: "concealedInputUnavailable",
                                 "Nothing was entered: a concealed value is never pasted. Use set_value on a settable element instead."), meta)
    }
    do {
      guard let text = args["text"] as? String else { throw EngineError.invalidArguments("Missing text to paste") }
      let format = try PasteFormat(wire: args["format"])
      let app = try resolveApp(args)
      guard let pid = app.pid else { throw EngineError(.runningApplicationNotFound, "Running application not found: \(app.displayName)") }
      named = (pid, app.displayName)  // an error after the keys were posted names where they went
      try requireAccessibility()
      let guarding = interventionGuard(app: app, pid: pid, requestApp: args["app"] as? String, connection: context.connection)
      meta.apply(guarding)
      try guarding.checkBeforePosting()
      let application = prepare(AXUIElementCreateApplication(pid))
      // The forbidden list on the keys' process before anything is touched, which is driven from now on; read again
      // after the paste's activation.
      let keyboard = try earlyKeyTarget(application, pid: pid, app: app, context: context)
      // A minimized window takes no ⌘V (Minimized.swift), nor one on another Space (#664) or an app with no window
      // (#659): refused before the pasteboard is snapshotted or written.
      try refuseKeyboardInput(application: application, pid: pid, app: app.displayName, what: "a paste")
      // Converted before the app or the pasteboard is touched, so a conversion that fails changes nothing.
      let representations = try pasteRepresentations(text, format: format)
      var entered = 0
      pasteBegun = true
      let outcome = try pasteOperation([.content(representations, units: text.utf16.count)],
                                       PasteTarget(app: app, pid: pid, application: application, keyboard: keyboard, guarding: guarding,
                                                   reread: { try self.finalKeyTarget(application, pid: pid, app: app, context: context) }),
                                       context, entered: &entered, meta: &meta)
      return keyInputResult(meta, note: pasteUnconfirmedNote(outcome), appPid: pid, appName: app.displayName)
    } catch let error as EngineError {
      if !pasteBegun { meta.beforeInput = true }
      throw named.map { keyInputError(error, meta, appPid: $0.pid, appName: $0.name) } ?? withMeta(error, meta)
    }
  }

  /// type_text's paste route, after type_text's own checks chose it, and never for a concealed request, which
  /// `textRoute` refuses first: the text's lines pasted, its newlines pressed as Return, delivered as #187 delivers them
  /// and read back as the keyed route's text is (#361, `keyTextReadBack`'s machinery over `pasteReadbackUnits`). The
  /// snapshot is taken once the paste's activation ran, before the pasteboard is touched (`PasteTyping`), with `selection`
  /// and `settle` as the keyed route takes them and a stable range first when a click may still land (`pointerPending`, or
  /// the activation's own click inside the window); the checkpoint before a Return runs where no effect showed the text
  /// before it land (`runPaste`); the final poll runs once the pasteboard is restored, while the activation still holds
  /// (`PasteTyping.finish`). A mismatch carries no excerpt and no lengths: no read or effect proves a ⌘V was not
  /// handled after the restore, so the field could hold the person's clipboard. `entered` and the sentence of an
  /// error whose delivery is unknown are #187's (`typedPasteError`); the read-back's record rides in the meta whatever
  /// the answer. Answers a password field's length note (`readbackLengthNote`), as the keyed route does. Empty text
  /// pastes nothing and reads nothing.
  func typeTextByPaste<Element>(_ text: String, _ target: PasteTarget, _ context: ExecutionContext, selection: NSRange?,
                                settle: @escaping () -> Bool, pointerPending: @escaping () -> Bool, reads: ReadbackReads<Element>,
                                meta: inout InputMeta) throws -> String? {
    let parts = pasteParts(typing: text)
    let units = pasteReadbackUnits(typing: text)
    var readback: TypeReadback<Element>?
    var entered = 0
    defer {
      meta.entered = entered
      if let readback {
        // No lengths on this route: they are the field's, which may hold what a late ⌘V took from the restored pasteboard.
        meta.typeReadback = readback.record
        meta.typeReadback?.expectedLength = nil
        meta.typeReadback?.actualLength = nil
      }
    }
    let typing = units.isEmpty ? nil : PasteTyping(snapshot: { activationClickPending in
      // The literal text only: a concealed request never reaches the paste route.
      let made = TypeReadback(units: units, concealed: false, settle: settle(),
                              baseline: baselineWait(selection: selection, pointerPending: activationClickPending || pointerPending()), reads: reads,
                              remainingMs: { Double(context.deadline - unixMilliseconds()) })
      readback = made
      // #359's selection gone, or the latch (ruling 1275): nothing is pasted and the pasteboard is never touched.
      if made.refusesTyping { throw made.refusal(pasted: true) }
    }, beforePart: { try readback?.beforeUnit($0) }, finish: { try readback?.finish() },
       posted: { readback?.keyPosted(at: reads.now()) },
       transport: reads.effect == nil ? nil : PasteTransport(sample: { readback?.transportHold(.effect($0), application: target.application) },
                                                           classifyField: { _ = readback?.transportHold(.field, application: target.application) },
                                                           stop: { try readback?.transportStop(beforeKey: $0) },
                                                           gate: { try readback?.transportGate(beforeKey: $0, application: target.application) }))
    do {
      try pasteOperation(parts, target, context, typing: typing, entered: &entered, meta: &meta)
    } catch let error as EngineError {
      // No excerpt on this route, a checkpoint's or the final poll's: neither a read nor an effect proves the target took
      // its ⌘V before the restore (a clipboard manager can make the read, an unrelated change the effect), so the field
      // may hold the person's clipboard. The reason alone; the agent observes the field.
      if let record = readback?.record, record.reason == .valueMismatch, error.errorName == "typeUnconfirmed" {
        throw typeUnconfirmed(.valueMismatch, beforeKey: record.stoppedBeforeKey)
      }
      throw typedPasteError(error, entered: entered, total: text.utf16.count, line: meta.paste?.line, lines: meta.paste?.lines,
                            unconfirmedLines: meta.paste?.unconfirmedLines ?? 0)
    }
    if let note = readback?.note { meta.note = note }  // a password field's length note (#414), or no field to read (#587)
    return meta.note
  }

  /// The operation, holding the engine-wide lock: the app prepared by route 3's activation when it does not believe it
  /// has focus, then pasted into. Its first event (a ⌘V, or a Return opening the text) goes out through the delivery
  /// guard, inside the hold the paste's own activation left open, as a pointer action's events do (#200 on the paste
  /// route, the Decision Log's 2026-11-01 entry); the after-action watch that follows runs on while the later lines and
  /// Returns go out and until a second after the last of them (`RepairWindow`), on its own thread: the paste's waits and
  /// its restore never wait for it. `typing`, type_text's read-back (#361), takes its snapshot after the activation and
  /// before the pasteboard, checks before Returns (`runPaste`), and runs its final poll after the restore, still under the
  /// activation; the delivery, its effect waits and its clipboard handling are #187's either way.
  @discardableResult
  func pasteOperation(_ parts: [PastePart], _ target: PasteTarget, _ context: ExecutionContext, typing: PasteTyping? = nil,
                      entered: inout Int, meta: inout InputMeta) throws -> PasteOutcome {
    meta.inputRoute = .paste
    // #602: everything before `runPaste` (the lock, the guard's rechecks, the activation, the snapshot, the keys' process,
    // the deadline) goes before any ⌘V or Return, so an error there posted none; `runPaste` marks its own.
    var pasting = false
    do {
      return try pasteOperationLocked(parts, target, context, typing: typing, pasting: &pasting, entered: &entered, meta: &meta)
    } catch {
      if !pasting { meta.beforeInput = true }
      throw error
    }
  }

  private func pasteOperationLocked(_ parts: [PastePart], _ target: PasteTarget, _ context: ExecutionContext, typing: PasteTyping?,
                                    pasting: inout Bool, entered: inout Int, meta: inout InputMeta) throws -> PasteOutcome {
    try withPasteLock(pasteLock, deadline: context.deadline) {
      // Waiting for the lock took time: a user event since the guard was read stops the paste before anything is done.
      try target.guarding.checkInFlight()
      // An earlier action's after-action watch ends before anything of this one happens (its activation included).
      let watches = context.connection.afterAction
      watches.cancel()
      let repairWindow = RepairWindow()
      defer { repairWindow.ended() }  // on every path out: the window closes a second after the paste's last event
      // Route 3's activation leased for the paste (shared when a hold keeps the process active); every path out, error
      // or success, ends the lease. A guard that failed still says how long it held. The in-flight check runs again once
      // the registry's lock is held: a user event while the paste waited behind another holder's activation stops it
      // before its activation. Its click, at the activation point or the inert one outside the frame, makes the window
      // key before ⌘V (#187); the paste's own activation is kept for its diagnostics, and its guard leaves its hold open
      // for the delivery guard at the paste's first event.
      let application = target.application
      let system = pasteActivation
      let activated = primaryWindow(of: application) ?? application
      let placed = system.windowPlacement(activated, target.pid)
      var release: (() -> Bool)?
      defer { _ = release?() }
      var made: FakeActivation?
      defer { made?.releaseOpenHold() }  // a stop before the first event ends the activation's hold with the paste
      release = try heldActivations.acquire(pid: target.pid, holder: ActivationHolder(connection: context.connection.id), watches: watches,
                                            beforeActivating: target.guarding.checkInFlight, make: {
        let activation = FakeActivation(pid: target.pid, window: activated, windowFrame: placed.frame, windowID: placed.id, system: system)
        activation.holdsThroughDelivery = true
        made = activation
        return activation
      }, meta: &meta)
      let enforcement = PasteFocusEnforcement(activation: made)
      // The activation the paste's events go out under, its own or the one it shares; its guard checks the paste's window.
      let standing = heldActivations.activation(of: target.pid)
      var guarded = false
      // Never refused: #538's refusal is a pointer's alone (`FakeActivation.deliver`), so the paste's events go as before.
      func deliver(_ post: () -> Void) throws -> DeliveryGuardOutcome? {
        try withoutActuallyEscaping(post) { post in
          let posting = { post(); repairWindow.posted(at: system.now()) }  // the window's end runs from the event itself
          guard !guarded, let standing else {
            posting()
            return nil
          }
          guarded = true  // one delivery guard, and one hold, an action
          return try standing.deliver(window: placed.id, watches: watches, repairWindow: repairWindow, ranBy: made, posting)
        }
      }

      defer { context.connection.markActed(target.app) }  // a paste stopped midway may have changed the app too
      // #361: the field as the paste finds it, so after the activation, whose subtype 1 can restore the window's focus
      // and a page's select-on-focus run, and whose click inside the window can land after a read (`awaitRange`'s stable
      // wait then runs first), and before the pasteboard is touched, so a refusal leaves it alone.
      try typing?.snapshot(standing.map { activationClickPending($0, now: system.now()) } ?? false)
      let reading = pasteEffectReading ?? { effectReading(of: $0, withinMs: $1) }
      // #600: type_text's effect readings are taken only through the read-back's hold, which classifies each one as it is
      // read (`TypeReadback.transportHold`); standalone paste's, and a test's fixed reading, are the plain one.
      let transport = pasteEffectReading == nil ? typing?.transport : nil
      let effect = PasteEffect(readWithin: transport?.sample ?? { reading(application, $0) }, now: system.now, sleep: system.sleep)
      let observer = NotificationObserver(pid: target.pid, names: ["AXSelectedTextChanged", "AXValueChanged"], keep: false) { _ in
        effect.notification()
      }
      defer { observer?.invalidate() }
      effect.observed(pasteNotifications?(effect) ?? pasteNotificationSource(registered: observer != nil, app: target.app, pid: target.pid))
      let window = primaryWindow(of: application)
      // #582 (ruling 1206): the keys' process read again now that the activation has run, the last step before the
      // pasteboard and the first event; past the request's deadline nothing is sent.
      let keys = try target.reread?() ?? KeyTarget(pid: target.keyboard)
      meta.keyTargetCutOff = keys.walkCutOff ? keys.pid : nil
      let keyboard = keys.pid
      try refuseLateKeys(deadline: context.deadline)
      pasting = true
      // Only a down can trigger the paste. Restore flags even on a stop before it, and
      // keep the normal paste waits when a release failed after the down.
      let poster = EventPoster(source: CGEventSource(stateID: .hidSystemState)) { system.post($0, keyboard) }
      var keyFailure: EngineError?
      func press(_ key: KeyPress) -> Bool {
        var down = false
        do {
          try postKeyUnit(keyPressEvents(key), post: { event in
            guard poster.post(event) else { return false }
            if event.kind == .down { down = true }
            return true
          })
        } catch {
          keyFailure = error as? EngineError ?? EngineError(name: "eventCreationFailed", "A key event could not be created.")
        }
        if down { typing?.posted() }
        return down
      }
      let outcome = try runPaste(parts, pasteboard: pasteboardAccess(), effect: effect,
                   remainingMs: { Double(context.deadline - unixMilliseconds()) },
                   keyFocusAtPaste: { keyFocusReading(pid: target.pid, keyboard: keyboard, application: application, window: window, system: system) },
                   focusEnforcement: enforcement, activationNow: system.now, deliver: deliver,
                   beforePart: typing?.beforePart, transport: transport,
                   checkInFlight: target.guarding.checkInFlight,
                   beforeFirstKey: { try refuseLateKeys(deadline: context.deadline) },
                   postPaste: { press(commandV) }, postReturn: { press(KeyPress(keyCode: returnKeyCode, modifiers: [])) },
                   keyFailure: { keyFailure },
                   entered: &entered, meta: &meta)
      // #361: the final poll (a field the snapshot could not read answers its reason here) once the pasteboard is
      // restored, but while the activation still holds: a background Safari or Electron names no focused element once it
      // is released (the hosted probe: Electron 100 of 100, Safari 58 of 100), and the read-back's identity check asks
      // for it again.
      try typing?.finish()
      return outcome
    }
  }

  /// The paste's notification source (`notificationSource`): a Chromium or Electron app's observer is trusted only while
  /// #244's enablement holds for the process generation (`WebAccessibility.enablementHolds`).
  func pasteNotificationSource(registered: Bool, app: ResolvedApp, pid: pid_t) -> NotificationSource {
    guard registered else { return .none }
    let chromium = webAccessibility.isChromiumFamily(app.appPath)
    let holds = chromium && webAccessibility.enablementHolds(pid: pid, launched: processGeneration(launchDate: app.running?.launchDate, pid: pid))
    return notificationSource(registered: true, chromiumFamily: chromium, enablementHolds: holds)
  }
}

/// The 3a predicate's inputs (`KeyFocusReading`) as they stand now: the frontmost app and the key-focus process from
/// route 3's system (its stubs in the unit tests), and whether the app's focused element's window is `window`.
func keyFocusReading(pid: pid_t, keyboard: pid_t, application: AXUIElement, window: AXUIElement?, system: ActivationSystem) -> KeyFocusReading {
  let focus = system.keyFocus()
  var inWindow: Bool?
  if let window, let focused = elementAttribute(application, kAXFocusedUIElementAttribute) {
    inWindow = CFEqual(focused, window) ? true : elementAttribute(focused, kAXWindowAttribute).map { CFEqual($0, window) }
  }
  return KeyFocusReading(frontmost: system.frontmost() == pid, keyFocusProcess: focus == pid || focus == keyboard, focusedInWindow: inWindow)
}

/// ⌘V as the vendor sends it: `super+v` through the key table (F §7.3).
private let commandV = KeyPress(keyCode: 0x09, modifiers: .command)

/// The application's focused element's selected range and character count (F §7.1's baseline), each where supported.
/// Bounded by `withinMs` (the effect wait's time left, #187 review): each of its three requests gets the time left then
/// as its messaging timeout (`boundedMessagingTimeout`), and nil is answered, with no request sent, once it is spent.
/// The application element's usual timeout is put back after.
func effectReading(of application: AXUIElement, withinMs budget: Double = .infinity) -> EffectReading? {
  effectSample(of: application, withinMs: budget)?.reading
}

/// `effectReading` with what its batch classified (#600): the role and subrole it read and the element it read them of,
/// which type_text's paste route hands to the read-back's hold (`ReadbackReads.effect`). The same reads, nothing more;
/// `focused` and `batch` are the read-back's own AX layer there (`ReadbackAX`), the live calls by default.
func effectSample(of application: AXUIElement, withinMs budget: Double = .infinity,
                  focused focusedOf: (AXUIElement) -> AXUIElement? = { elementAttribute($0, kAXFocusedUIElementAttribute) },
                  batch: @escaping (AXUIElement, [String]) -> AttributeRead? = { fetchAttributesAsTimed($0, $1) }) -> EffectSample<AXUIElement>? {
  let end = monotonicMilliseconds() + budget
  func bound(_ element: AXUIElement) -> Bool {
    guard budget.isFinite else { return true }
    guard let timeout = boundedMessagingTimeout(leftMs: end - monotonicMilliseconds()) else { return false }
    AXUIElementSetMessagingTimeout(element, timeout)
    return true
  }
  defer { if budget.isFinite { AXUIElementSetMessagingTimeout(application, elementMessagingTimeout) } }
  guard bound(application) else { return nil }
  guard let focused = focusedOf(application) else { return EffectSample(reading: EffectReading()) }
  // The batch keeps the timeout `bound` set: `fetchAttributes` would put back the usual one.
  var role: String?, subrole = ReadbackSubrole.absent
  guard let reading = focusedEffectReading(focused, bound: bound, batch: batch,
                                           classified: { role = $0; subrole = $1 }) else { return nil }
  return EffectSample(reading: reading, role: role, subrole: subrole, element: focused)
}

/// The focused element's reading, its request `bound` first (nil once the budget is spent). #405: its role, subrole,
/// range and count are read in one batch, and a reading whose classification in that batch is closed (a password field,
/// or a role or subrole that cannot be read) is marked `secure`: its numbers judge the paste here and never leave the
/// engine. A batch that fails is no reading (nil), as a poll the budget stopped is, never one that lost its numbers.
func focusedEffectReading<Element>(_ focused: Element, bound: (Element) -> Bool,
                                   batch: (Element, [String]) -> AttributeRead?,
                                   classified: ((String?, ReadbackSubrole) -> Void)? = nil) -> EffectReading? {
  guard bound(focused) else { return nil }
  guard let read = batch(focused, classifyingAttributes + [kAXSelectedTextRangeAttribute, kAXNumberOfCharactersAttribute]) else { return nil }
  classified?(readbackBatchRole(read), readbackBatchSubrole(read))
  var reading = EffectReading()
  reading.secure = valueReadClosed(read)
  if let range = rangeWire(read.values[kAXSelectedTextRangeAttribute]), let location = range["location"], let length = range["length"] {
    reading.range = [location, length]
  }
  reading.characters = (read.values[kAXNumberOfCharactersAttribute] as? NSNumber)?.intValue
  return reading
}

/// The UTF-16 length of the plain text a paste delivers (its `.string` representation), which a field that takes only
/// plain text, a password field, receives; nil without one.
func deliveredUnits(_ representations: [PasteRepresentation]) -> Int? {
  representations.first { $0.type == .string }.flatMap { String(data: $0.data, encoding: .utf8) }.map { $0.utf16.count }
}

// MARK: type_text's read-back on the paste route (#361)

/// type_text's read-back as the paste operation drives it (`TypeReadback`, the keyed route's): `snapshot` once the
/// paste's activation ran and before the pasteboard is touched, told whether that activation's click inside the window
/// may still land (`activationClickPending`), throwing when nothing may be pasted; `beforePart` before each line and
/// before a Return no effect showed the text before it land, a checkpoint ahead of a Return the field does not take as
/// text (`runPaste`); `finish`, the final poll, once the pasteboard is restored and before the activation and the lock
/// are released, since a background app can name no focused element once its activation ends and the poll's identity
/// check asks for it (#361's hosted probe).
struct PasteTyping {
  let snapshot: (_ activationClickPending: Bool) throws -> Void
  let beforePart: (_ index: Int) throws -> Void
  let finish: () throws -> Void
  /// After each ⌘V or Return that was posted: a failed read after it says how long after (#590).
  var posted: () -> Void = {}
  /// #600: the read-back's hold of the paste transport, when its reads take the effect's sample (`ReadbackReads.effect`).
  var transport: PasteTransport? = nil
}

/// #600 (rulings 1272, 1273): type_text's paste transport as the read-back holds it, over the paste's prepared
/// application element. `gate` is R3's post gate, which `runPaste`'s one posting function runs immediately before every
/// ⌘V and Return (`TypeReadback.transportGate`): safety rests on it alone. For the answer, `sample` is the effect watch's
/// only reading, classified at the reading (`transportHold`), `classifyField` the field's classification where a
/// notification read nothing, and `stop`, after a line's wait and a Return's settle, raises a change they saw before
/// the line or Return counts, `beforeKey` when the next Return is withheld.
struct PasteTransport {
  let sample: (Double) -> EffectReading?
  let classifyField: () -> Void
  let stop: (_ beforeKey: Bool) throws -> Void
  let gate: (_ beforeKey: Bool) throws -> Void
}

/// type_text's text as the read-back's units, one for one with `pasteParts(typing:)`'s parts, split the same way, so a
/// part's index is its unit's: a line is text with no key (never a checkpoint: a Tab in it is pasted as text), a
/// newline a Return (one "\n" in a field that takes it as text, a checkpoint in one that does not), each counting the
/// request's units it stands for. Taken from the text itself, never decoded back from the pasteboard's bytes, which
/// would drop a leading U+FEFF (`String(data:encoding:)` reads it as a byte order mark) and expect what the field lacks.
func pasteReadbackUnits(typing text: String) -> [TypedUnit] {
  var units: [TypedUnit] = []
  var line = ""
  func flush() {
    if !line.isEmpty { units.append(TypedUnit(press: nil, text: Array(line.utf16), consumed: line.utf16.count)) }
    line = ""
  }
  for character in text {
    if character.unicodeScalars.allSatisfy({ $0 == "\n" || $0 == "\r" }) {
      flush()
      units.append(TypedUnit(press: KeyPress(keyCode: returnKeyCode, modifiers: []), text: [0x0D], consumed: character.utf16.count))
    } else {
      line.append(character)
    }
  }
  flush()
  return units
}

/// Whether the activation the paste goes out under (its own or one it shares) clicked its in-window activation point
/// within #359's window (`pendingClickWindowMs`, on route 3's clock `now`): that click is posted, and an app can take
/// it in after an accessibility read, so the read-back's snapshot first waits for a stable range, as after any posted
/// click (ClickOrdering.swift). The inert click outside the frame lands on no field and asks for no wait.
func activationClickPending(_ activation: FakeActivation, now: Double) -> Bool {
  guard activation.clickKind == .activationPoint, let at = activation.clickPostedAt else { return false }
  return now - at <= pendingClickWindowMs
}
