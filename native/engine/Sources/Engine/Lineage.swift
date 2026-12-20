import ApplicationServices
import Foundation

// Tokens and handles (the spec's Design, "Indexes, tokens and handles"; R/F-helper-logic.md §3). Per (connection, app)
// the engine keeps a lineage: an id, the previous revision's tree of handles, and a table from token to element handle
// plus the eleven attributes the vendor re-resolves by and the owning pid. A token is "t" and the lineage's allocation
// number, opaque to the client; the model's indexes are the service's numbering over them. On every observation an
// element keeps its token when its handle is CFEqual to the previous revision's at a matched position (sibling list
// against sibling list under matched parents); a new element takes a new token; a token absent from one revision is
// retired there and never reissued in the lineage, so an element that returns gets a new one (N = 1, the vendor's
// identity rule). cua's one departure (#303, `keepRecreated`): an element of a role Chromium synthesizes for a table
// (an AXColumn, a table's AXGroup header), re-created since the previous revision, keeps its token when it is the old
// element in every way the engine can read, every sibling known on both sides, and the old handle is gone. A walk cut short by the node or byte budget or the deadline retires nothing it left unread: the
// walk spends its budget on what the window shows first (#301), so what it leaves unread lies scattered through the
// tree, and each unread child of a read element has the previous revision's entry for it, with its subtree, carried over
// in its place among its siblings. An action names its lineage and a token; the engine
// refuses a token of another lineage or a retired one with the vendor's "no longer valid" sentence.

/// The wire's spelling of a lineage's `number`th token.
func elementToken(_ number: Int) -> String { "t\(number)" }

/// The allocation number a token spells; nil for anything that is not a token as `elementToken` writes one.
func tokenNumber(_ token: String) -> Int? {
  guard token.hasPrefix("t"), let number = Int(token.dropFirst()), number >= 0, elementToken(number) == token else { return nil }
  return number
}

/// One connection's state, touched only by that connection's thread (but for `afterAction` and `holderLabel`, each under
/// its own lock).
final class ConnectionState: @unchecked Sendable {
  let id: Int
  let fd: Int32
  var lastNativeRequest = 0
  var nativeStop: NativeStop?
  let taskCleanup = NativeCleanup()
  /// The peer's pid at accept (LOCAL_PEERPID), which `status` names this connection by to the others (#237); nil when it
  /// could not be read.
  let peerPid: pid_t?
  /// Fixed on the first request under Server's lock. Unclassified sockets still veto shutdown.
  enum Role { case ordinary, inventory }
  var role: Role?
  /// Lineages by app key (`ResolvedApp.key`).
  var lineages: [String: Lineage] = [:]
  /// Per app this connection drives, the ledger sequence its re-query flag was last cleared at (or it began driving the
  /// app at): an event attributed to the app after it refuses the connection's actions until a fresh get_app_state
  /// completes after the debounce (Intervention.swift).
  var interventionCleared: [String: Int] = [:]
  /// Per app this connection drives, the processes whose attributed events count as the user's on it: the app's own and
  /// every process an observation of it met (a panel's service, whose window takes the user's clicks on the panel).
  var interventionProcesses: [String: Set<pid_t>] = [:]
  /// Apps acted on since their last observation, whose next get_app_state settles first (the vendor's deferred
  /// settle, F §8.6). An input method calls `markActed` once its events are posted.
  var needsSettle: Set<String> = []
  var peerSettle: Set<String> = []
  /// Explicit handoffs affect only this controller and process incarnation.
  var handoffFloors: [AppProcess: UInt64] = [:]
  /// Per app (by lineage key), the menu-bar item a plain click recorded, at which observations root their walk
  /// (MenuRecord.swift).
  var menuRecords: [String: AXUIElement] = [:]
  /// The record's held activation (MenuSpan.swift).
  let menuSpan: ActivationSpan
  /// Route 3's activation held for element actions and key equivalents (FocusHold.swift), and the processes it holds.
  let focusHold: ActivationSpan
  var focusHeld = HeldProcesses()
  /// The session's agent cursor: its label, colour and switch, as its `cursor` requests set them (Cursor/CursorSession.swift).
  var cursor = CursorSession()
  /// Route 3's after-action watch and the repairs it made (#200, Activation.swift); the one member another thread (the
  /// watch's) touches, under its own lock.
  let afterAction = AfterActionWatches()
  /// How many of its own input posts the connection's requests have made (`InputMeta.posting`): a menu item press's
  /// after-action watch starts only after a request that made one (#683).
  var inputsPosted = 0
  /// The device mode this connection's session runs in, as its ping named it (#282; Routes.swift): shared until one says
  /// otherwise. Per connection, never the engine's: one engine serves sessions of either mode.
  var desktop: DesktopMode = .shared

  init(id: Int, fd: Int32, peerPid: pid_t? = nil, menuSpan: ActivationSpan = ActivationSpan(),
       focusHold: ActivationSpan = ActivationSpan(label: "focus", idleMs: focusHoldIdleMs)) {
    self.id = id
    self.fd = fd
    self.peerPid = peerPid
    self.menuSpan = menuSpan
    self.focusHold = focusHold
  }

  private let holderLock = NSLock()
  private var holderLabelValue: String?
  /// The session's label as its `cursor` requests last gave it (its sminos name or project folder), whatever the
  /// cursor's switches, which `status` names this connection by to the others (#237); read from any connection's thread.
  /// Client-asserted, so a name for a person to ask, never a credential.
  var holderLabel: String? {
    get { holderLock.withLock { holderLabelValue } }
    set { holderLock.withLock { holderLabelValue = newValue } }
  }


  func markActed(_ app: ResolvedApp) { needsSettle.insert(app.key) }
}

/// What a re-fetch matches an element by: the vendor's eleven attributes (F §3.6; exact equality, nil equal to nil),
/// plus the owning pid input is posted to (not part of the match: a panel's elements are matched whichever process
/// serves them now).
struct ElementIdentity {
  let role: String
  let subrole: String?
  let roleDescription: String?
  let title: String?
  let value: String?
  let valueDescription: String?
  let description: String?
  let placeholder: String?
  let help: String?
  let identifier: String?
  let url: String?
  /// #390: the value was not read (a sensitive set_value's re-read), so the match leaves it out, and (#405) its value
  /// description with it. #405: so is a password field's, or one that could not be classified, whose identity keeps
  /// neither: it is matched by its other nine.
  let valueUnread: Bool
  /// #405: the value was wanted and could not be read (`ElementData.valueFailed`): it matches only another such, and
  /// only for the same handle.
  let valueFailed: Bool
  /// #405: the value description's own marks (`ElementData.descriptionUnread`, `descriptionFailed`), as the value's.
  let descriptionUnread: Bool
  let descriptionFailed: Bool
  /// #405: a password field as a read classified it (`ElementData.secure`), whatever role and subrole it kept: a match
  /// needs both sides to agree.
  let secure: Bool
  /// #405: the value was dropped because the classification failed (`ElementData.classificationFailed`): it matches only
  /// another such, and only for the same handle.
  let classificationFailed: Bool
  fileprivate(set) var pid: pid_t

  init(_ data: ElementData, pid: pid_t) {
    role = data.role
    subrole = data.subrole
    roleDescription = data.roleDescription
    title = data.title
    value = identityValue(data.value)
    valueDescription = data.valueDescription
    description = data.description
    placeholder = data.placeholder
    help = data.help
    identifier = data.identifier
    url = data.url
    valueUnread = data.valueUnread
    valueFailed = data.valueFailed
    descriptionUnread = data.descriptionUnread
    descriptionFailed = data.descriptionFailed
    secure = data.secure
    classificationFailed = data.classificationFailed
    self.pid = pid
  }

  /// The vendor's match (FUN_100221838); `ignoringValue` leaves the value out, as the re-check after set_value's write
  /// does (F §3.6, §16.4), and so does an identity whose value was deliberately not read (#390, #405: `valueUnread`); the
  /// value description is left out only when it was not read (`descriptionUnread`). Where either counts, a value that
  /// could not be read matches only another that could not, and only for the same handle (`sameElement`): two failed
  /// reads never make another element this one (#405, `valueFailed`, `descriptionFailed`). A password field matches only
  /// a password field (`secure`). `ignoringPlaceholder` (#398) leaves the placeholder out, for the stored handle's own
  /// re-read alone.
  func matches(_ other: ElementIdentity, ignoringValue: Bool = false, sameElement: Bool = false, ignoringPlaceholder: Bool = false) -> Bool {
    let valueCounts = !ignoringValue && !valueUnread && !other.valueUnread
    let descriptionCounts = !descriptionUnread && !other.descriptionUnread
    func failedAlike(_ mine: Bool, _ theirs: Bool) -> Bool { mine == theirs && (!mine || sameElement) }
    return secure == other.secure && failedAlike(classificationFailed, other.classificationFailed)
      && role == other.role && subrole == other.subrole && roleDescription == other.roleDescription && title == other.title
      && (!valueCounts || (failedAlike(valueFailed, other.valueFailed) && value == other.value))
      && (!descriptionCounts || (failedAlike(descriptionFailed, other.descriptionFailed) && valueDescription == other.valueDescription))
      && description == other.description && (ignoringPlaceholder || placeholder == other.placeholder) && help == other.help
      && identifier == other.identifier
      && url == other.url
  }
}

/// A value's comparable form: its type and its text (strings bounded as the tree carries them).
private func identityValue(_ value: CFTypeRef?) -> String? {
  guard let value else { return nil }
  let type = CFGetTypeID(value)
  if type == CFBooleanGetTypeID() { return "b:\(CFBooleanGetValue((value as! CFBoolean)))" }
  if type == CFNumberGetTypeID() { return "n:\(value as! NSNumber)" }
  if type == CFURLGetTypeID() { return "u:" + bounded((value as! URL).absoluteString) }
  if type == CFStringGetTypeID() { return "s:" + bounded(value as! String) }
  if type == CFAttributedStringGetTypeID() { return "s:" + bounded((value as! NSAttributedString).string) }
  return nil
}

struct LineageEntry {
  var element: AXUIElement
  var identity: ElementIdentity
  var actions: [String]
  let frame: CGRect?
  /// The element's first child as it was read (#303: a re-created column is the old one only if it heads the same cells).
  var firstChild: AXUIElement? = nil
  /// How many children it had, before the width rule (#303: its old children are all known only when that many were kept).
  var listed: Int? = nil
  /// When its identity and actions were read (monotonic ms; ruling 772): the observation's read time, or a backstop's
  /// refresh. Compared with its process's readiness (`recordedBeforeReadiness`); nil when unknown (the unit tests').
  var recordedAt: Double? = nil
}

extension ElementIdentity {
  /// The same identity served by another process (a re-fetch found it there).
  func owned(by owner: pid_t) -> ElementIdentity {
    var moved = self
    moved.pid = owner
    return moved
  }
}

/// One observation's tree of handles, by allocation number: the table, each node's children in order, the window's
/// root and the menu bar's items.
final class Revision {
  var entries: [Int: LineageEntry] = [:]
  var children: [Int: [Int]] = [:]
  var root: Int?
  var menu: [Int] = []
  /// The recorded menu-bar item the observation walked from instead of the window (MenuRecord.swift); nil for a walk of
  /// the window and the menu bar. A re-fetch walks the same root.
  var menuRoot: AXUIElement?
  /// When the observation began reading the tree (monotonic ms; ruling 772), which every entry it emits records as its
  /// `recordedAt`; an entry carried from an earlier revision keeps its own.
  var recordedAt: Double?

  // Ordinary re-fetches may rebind tokens in place. They cannot turn a replacement into
  // evidence that the user of this observation saw that handle at the recorded frame.
  private var rebound: Set<Int> = []

  func noteRefetch(_ number: Int, sameHandle: Bool, sameIdentity: Bool) {
    if !sameHandle || !sameIdentity { rebound.insert(number) }
  }

  func stillObserved(_ number: Int, recordedAt time: Double?) -> Bool {
    time != nil && time == recordedAt && !rebound.contains(number)
  }

  /// A sibling list of this revision with its handles: the menu bar's items, a node's children, or (no parent) the
  /// window's root.
  func siblings(of parent: Int?, menu inMenu: Bool) -> [(index: Int, element: AXUIElement)] {
    let numbers: [Int] = inMenu ? menu : parent.map { children[$0] ?? [] } ?? (root.map { [$0] } ?? [])
    return numbers.compactMap { number in entries[number].map { (number, $0.element) } }
  }

  /// Copies `number` and everything below it in `other` into this revision; false when it is not there or already here.
  func carry(_ number: Int, from other: Revision) -> Bool {
    guard entries[number] == nil, let entry = other.entries[number] else { return false }
    entries[number] = entry
    let below = (other.children[number] ?? []).filter { carry($0, from: other) }
    if !below.isEmpty { children[number] = below }
    return true
  }

  /// The processes serving this revision's elements.
  var owners: Set<pid_t> { Set(entries.values.map(\.identity.pid)) }
}

final class Lineage {
  let id: String
  /// The observation's process incarnation. A path and PID alone cannot authorize a held pair.
  let observedStart: Int64?
  var proof: ObservationProof?
  private var handoffReadFloor: Double?
  private(set) var revision = 0
  private(set) var nextNumber = 0
  private(set) var current: Revision?
  /// The screenshot of the lineage's last observation that returned one, which coordinate clicks are placed in
  /// (Screenshot.swift). An observation without a screenshot leaves it: the model's coordinates still come from it.
  var screenshot: ObservedScreenshot? {
    didSet { screenshotRevision = screenshot == nil ? nil : revision }
  }
  private var screenshotRevision: Int?

  /// A failed observation may have committed a newer walk or left the old screenshot behind.
  /// Only the service's last successfully rendered revision can authorize an enhanced click.
  func permitsHeldClick(id: String?, revision raw: Any?, start: Int64, coordinate: Bool) -> Bool {
    guard id == self.id, start == observedStart, let number = numberArg(raw), let expected = Int(exactly: number),
          expected > 0, expected == revision else { return false }
    return !coordinate || screenshotRevision == expected
  }
  /// Per process serving the lineage's elements, the watch over its layout changes and destroyed elements (F §3.5,
  /// which watches the app alone; cua watches every process whose elements the tree holds, a panel's service too).
  private var watches: [pid_t: (state: InvalidationState, monitor: InvalidationMonitor?)] = [:]

  init(observedStart: Int64? = nil) {
    self.observedStart = observedStart
    id = "L" + UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(12).lowercased()
  }

  /// A new allocation number; none is handed out twice in a lineage.
  func allocate() -> Int {
    defer { nextNumber += 1 }
    return nextNumber
  }

  /// The revision the observation in progress commits as, and so what its Skyshot reports: its screenshot, captured
  /// before the walk commits, is named with this.
  var nextRevision: Int { revision + 1 }

  /// Ends an observation: `next` becomes the revision actions resolve against.
  func commit(_ next: Revision) {
    if AppRequest.current?.handoff == true { handoffReadFloor = next.recordedAt }
    revision += 1
    current = next
  }

  func entry(_ number: Int) -> LineageEntry? { current?.entries[number] }

  /// The entry as it reads now, after a re-check that always re-reads (`Refetch.always`, `.ignoringValue`): its handle,
  /// its identity (which carries the value a write changed) and its actions.
  private func renew(_ number: Int, element: AXUIElement, data: ElementData, owner: pid_t, actions: [String]) {
    let identity = ElementIdentity(data, pid: owner)
    if let previous = entry(number) {
      current?.noteRefetch(number, sameHandle: CFEqual(previous.element, element),
                           sameIdentity: previous.identity.pid == owner && previous.identity.matches(identity, sameElement: true))
    }
    current?.entries[number]?.element = element
    current?.entries[number]?.identity = identity
    current?.entries[number]?.actions = actions
  }

  /// The backstop's refresh (ruling 772): `entry` read again from its own handle, nothing else.
  /// The handle is validated before the read and again after it, and the entry changes only once both pass: a refusal
  /// leaves it as recorded, still marked.
  private func refreshFromHandle(_ number: Int, _ entry: LineageEntry, inMenu: Bool, resolver: ElementResolver, now: Double) throws -> LineageEntry {
    guard resolver.stillValid(entry.element) else { throw ElementErrors.noLongerValid }
    let source = resolver.source()
    guard let data = inMenu ? source.listedData(entry.element) : source.data(entry.element) else { throw ElementErrors.noLongerValid }
    let actions = source.actions(entry.element)
    guard resolver.stillValid(entry.element) else { throw ElementErrors.noLongerValid }
    renew(number, element: entry.element, data: data, owner: entry.identity.pid, actions: actions)
    current?.entries[number]?.recordedAt = now
    return self.entry(number)!
  }

  func replace(_ number: Int, element: AXUIElement, owner: pid_t) {
    if let previous = entry(number) {
      current?.noteRefetch(number, sameHandle: CFEqual(previous.element, element), sameIdentity: previous.identity.pid == owner)
    }
    current?.entries[number]?.element = element
    if let identity = current?.entries[number]?.identity { current?.entries[number]?.identity = identity.owned(by: owner) }
  }

  // MARK: The invalidation watch

  /// Watches `pids` from now on, dropping the watches of every other process. A watch that starts after the walk read its
  /// process's elements (`afterRead`) cannot vouch for the time between, so it invalidates that process's elements, and
  /// only those, until the next observation's reset. A process whose monitor cannot be registered stays unwatched, which
  /// `invalidates` treats as invalidated.
  func watch(_ pids: Set<pid_t>, afterRead: Bool) {
    for pid in watches.keys where !pids.contains(pid) { watches[pid] = nil }
    for pid in pids where watches[pid] == nil {
      let state = InvalidationState(invalidatedUntilReset: afterRead)
      guard let monitor = InvalidationMonitor(pid: pid, state: state) else { continue }
      watches[pid] = (state, monitor)
    }
  }

  /// A watch the caller made (the unit tests' seam).
  func adoptWatch(pid: pid_t, _ state: InvalidationState) { watches[pid] = (state, nil) }

  /// Starts a new observation's watch: what happened before it no longer matters.
  func resetWatches() { for watch in watches.values { watch.state.reset() } }

  /// Whether an action on `element`, served by `owner`, needs a re-fetch: a layout change in any watched process, the
  /// element's own destruction, a watch over its process that started after the read, or no watch over its process.
  func invalidates(_ element: AXUIElement, owner: pid_t) -> Bool {
    guard let own = watches[owner] else { return true }
    return own.state.startedAfterRead || own.state.destroyed(element) || watches.values.contains { $0.state.layoutChanged }
  }

  var watched: Int { watches.count }

  // MARK: Resolving a token

  /// The element `token` names in this lineage's current revision (F §3.5–3.7). Without an invalidation since the
  /// observation the handle is only validated (one AXRole read); otherwise it is re-read, then re-fetched by its eleven
  /// attributes under the app's primary window and menu bar, wherever its process. `refetch` other than `.ifNeeded`
  /// re-reads whatever the watch says, and the entry then takes what it reads now (handle, identity, actions). The
  /// vendor's sentences in the vendor's order: no such token → no longer valid; an invalid handle → no longer valid; the
  /// stored attributes matched by more or fewer than one element of the observed tree → "couldn't be started"; none now
  /// → no longer valid; several now → "couldn't be finished".
  ///
  /// `readiness` (ruling 772, ChromiumReadiness.swift): an entry recorded before its process's readiness is first read
  /// again from its own handle, its identity and actions taking what the handle reads now, and its read time now; never
  /// re-found by identity, so no other handle is adopted for it. That resolution stays pinned to the handle: it never
  /// enters the re-read or the re-fetch above, and the handle is validated before its read and again after it; a handle
  /// that no longer validates or reads at any of those points is no longer valid, before anything is written, and the
  /// entry is left as recorded.
  func resolve(_ token: String, resolver: ElementResolver, refetch: Refetch = .ifNeeded, readiness: EntryReadiness? = nil) throws -> LineageEntry {
    guard let number = tokenNumber(token), let entry = entry(number), let observed = current else { throw ElementErrors.noLongerValid }
    // A clipped walk carries old tokens to preserve index continuity. It did
    // not observe them on the new side of the handoff.
    if let floor = handoffReadFloor, (entry.recordedAt ?? -.infinity) < floor { throw ElementErrors.noLongerValid }
    if let readiness, recordedBeforeReadiness(entry.recordedAt, readyAt: readiness.readyAt) {
      return try refreshFromHandle(number, entry, inMenu: observed.menu.contains(number), resolver: resolver, now: readiness.now)
    }
    if refetch == .ifNeeded, !resolver.invalidated(entry) {
      guard resolver.stillValid(entry.element) else { throw ElementErrors.noLongerValid }
      return entry
    }
    let ignoringValue = refetch == .ignoringValue
    let source = resolver.source()
    // A menu-bar entry's identity was recorded through the attributes the element lists; it is read the same way.
    let inMenu = observed.menu.contains(number)
    func read(_ element: AXUIElement) -> ElementData? { inMenu ? source.listedData(element) : source.data(element) }
    func settle(on element: AXUIElement, owner: pid_t, data: ElementData?) throws -> LineageEntry {
      if refetch == .ifNeeded {
        replace(number, element: element, owner: owner)
      } else {
        guard let data else { throw ElementErrors.noLongerValid }
        renew(number, element: element, data: data, owner: owner, actions: source.actions(element))
      }
      return self.entry(number)!
    }
    if let live = read(entry.element) {
      let now = ElementIdentity(live, pid: entry.identity.pid)
      if now.matches(entry.identity, ignoringValue: ignoringValue, sameElement: true) {
        return refetch == .ifNeeded ? entry : try settle(on: entry.element, owner: entry.identity.pid, data: live)
      }
      // #398: the same handle is the same element whatever its placeholder now (focus, input, a mode, Chromium's
      // complete mode). The stored entry stays exactly as observed: once the handle is gone, the walk below and the
      // observed count match strictly, the placeholder and the observed value included, since the placeholder is then
      // evidence of which field this was. The action alone gets what the handle reads now.
      if now.matches(entry.identity, ignoringValue: ignoringValue, sameElement: true, ignoringPlaceholder: true) {
        guard refetch != .ifNeeded else { return entry }
        var acting = entry
        acting.identity = now
        acting.actions = source.actions(entry.element)
        return acting
      }
    }
    let before = observed.entries.values.filter {
      $0.identity.matches(entry.identity, ignoringValue: ignoringValue, sameElement: CFEqual($0.element, entry.element))
    }.count
    var found: [AXUIElement] = []
    if before == 1 {
      let tree = resolver.tree(observed.menuRoot)
      found = matching(entry.identity, ignoringValue: ignoringValue, window: tree.window, menuItems: tree.menuItems, source: source,
                       deadlineMs: resolver.refetchDeadlineMs)
    }
    switch RefetchVerdict.of(before: before, after: found.count) {
    case .ambiguousBefore: throw ElementErrors.ambiguousBeforeRefetch
    case .noLongerValid: throw ElementErrors.noLongerValid
    case .ambiguousAfter: throw ElementErrors.ambiguousAfterRefetch
    case .found: return try settle(on: found[0], owner: source.owner(found[0]), data: read(found[0]))
    }
  }
}

/// When resolving a token re-reads its element: `.ifNeeded` only after an invalidation (F §3.5); `.always` whatever the
/// watch says, after a scroll into view reported moving the tree (`prepareToInteract` re-fetches then, F §16.8), whose
/// notifications may not have arrived yet; `.ignoringValue` as `.always`, with the value left out of the match, after
/// set_value's write (`refetchIfNeeded(validateElement: true, ignoreValueChange: true)`, F §16.4).
enum Refetch: Equatable { case ifNeeded, always, ignoringValue }

/// What resolving a token needs from the live system: the Accessibility API in the engine, a fake tree in the tests.
struct ElementResolver {
  /// Whether the element needs a re-fetch (`Lineage.invalidates`).
  var invalidated: (LineageEntry) -> Bool
  /// The one AXRole read that validates a handle: false only when the handle is no longer valid.
  var stillValid: (AXUIElement) -> Bool
  /// A fresh source for the re-read and the re-fetch's walk.
  var source: () -> ElementSource
  /// What a re-fetch walks: given the recorded menu-bar item the observation walked from, that item alone; otherwise
  /// the app's primary window now and the menu-bar elements an observation reads (the bar, then its items but the Apple
  /// menu; `menuBarElements`).
  var tree: (_ menuRoot: AXUIElement?) -> (window: AXUIElement?, menuItems: [AXUIElement])
  /// How long the re-fetch's walk may take, from its start (an observation's deadline; a test's shorter one).
  var refetchDeadlineMs = Double(observationDeadlineMs)

  /// The engine's: `lineage`'s watches, the live handle, and `pid`'s application element.
  /// `readsValue` false (#390): its sources read no AXValue (`ElementSource.readsValue`).
  static func live(_ lineage: Lineage, pid: pid_t, readsValue: Bool = true) -> ElementResolver {
    ElementResolver(
      invalidated: { lineage.invalidates($0.element, owner: $0.identity.pid) },
      stillValid: { copyAttribute($0, kAXRoleAttribute).error != .invalidUIElement },
      source: {
        let source = ElementSource()
        source.readsValue = readsValue
        return source
      },
      tree: { menuRoot in
        if let menuRoot { return (prepare(menuRoot), []) }
        let application = prepare(AXUIElementCreateApplication(pid))
        // The menu-bar elements as the observation reads them.
        let bar = elementAttribute(application, kAXMenuBarAttribute)
        let menuItems = menuBarElements(bar: bar, items: bar.map { elementList(attribute($0, kAXChildrenAttribute)) } ?? [])
        return (primaryWindow(of: application), menuItems)
      })
  }
}

/// The vendor's sibling rule (F §3.2), as old numbers for the new list (nil: a new element). The common prefix of
/// CFEqual handles keeps its tokens; of the rest, an element found among the remaining old siblings keeps its token
/// only when it is in the longest run whose old positions increase (the stable set), so a reordered element takes a
/// new one.
func matchSiblings(old: [(index: Int, element: AXUIElement)], new: [AXUIElement]) -> [Int?] {
  var result = [Int?](repeating: nil, count: new.count)
  var prefix = 0
  while prefix < old.count, prefix < new.count, CFEqual(old[prefix].element, new[prefix]) {
    result[prefix] = old[prefix].index
    prefix += 1
  }
  var remaining: [ElementKey: Int] = [:]
  for offset in prefix..<old.count where remaining[ElementKey(element: old[offset].element)] == nil {
    remaining[ElementKey(element: old[offset].element)] = offset
  }
  var candidates: [(position: Int, offset: Int)] = []
  for position in prefix..<new.count {
    if let offset = remaining.removeValue(forKey: ElementKey(element: new[position])) { candidates.append((position, offset)) }
  }
  for chosen in longestIncreasingRun(candidates.map(\.offset)) {
    let candidate = candidates[chosen]
    result[candidate.position] = old[candidate.offset].index
  }
  return result
}

/// A new sibling as `keepRecreated` sees it once read: its identity, its frame and its first child.
struct SiblingRead {
  let identity: ElementIdentity
  let frame: CGRect?
  let firstChild: AXUIElement?
}

/// cua's departure from the vendor's sibling rule (#303): Chromium re-creates the AXColumn elements it synthesizes for
/// a table, and a table's header AXGroup, between observations (run 42243553112), so under `matchSiblings` alone they
/// took new tokens every time. After it, a new sibling it left unmatched keeps the token of the old sibling it left
/// unkept when the two are the same in everything the engine reads: a synthesized role (AXColumn under any parent, an
/// AXGroup under an AXTable or AXOutline), the same place among that role's siblings, the eleven identity attributes
/// equal, the frame equal within a point once the parent's own move is taken out (`parentShift`: a scroll moves table
/// and columns together), the same first child (CFEqual: a column heads its cells, which Chromium does not re-create),
/// and, asked last and only then, the old handle gone (`gone`). A frame or a first child missing on either side is no
/// match: a frameless or childless element takes a new token, as under the vendor's rule. So is a first child that
/// heads more than one sibling of the role on either side (a header cell spanning several columns is every one of their
/// first children): it tells no column apart, and with Chromium framing every column as the whole table nothing else
/// would. Places and first children are only known when every sibling is: the previous observation emitted (or
/// carried) all of the `oldListed` children the parent had, and this walk kept all `newListed` (the width rule showed
/// them all, `count` of them) and read every one; otherwise nothing is kept, since an unknown sibling could head the
/// same first child (the reviews of 9062cda7..80b493d1 and of c08c3ac5: a walk cut, or a width rule's subset shown,
/// after an inserted column under a widened spanning header handed it the first column's token). A real replacement fails one of these:
/// an element of any other role, an old element still alive, a column inserted (the columns after it head other cells
/// than the old ones at their places), a changed header. `entry` is the previous revision's entry by number; `read` a
/// new sibling's by position, nil where the walk did not read it. Nothing is read, built or asked unless the vendor's
/// rule left both a new sibling and an old synthesized one unmatched.
func keepRecreated(_ matched: [Int?], old: [(index: Int, element: AXUIElement)], oldListed: Int?, entry: (Int) -> LineageEntry?,
                   new count: Int, newListed: Int, read: (Int) -> SiblingRead?, parentRole: String?,
                   parentShift: () -> CGVector, gone: (AXUIElement) -> Bool) -> [Int?] {
  guard matched.contains(where: { $0 == nil }) else { return matched }
  let synthesized = { (role: String) in
    role == kAXColumnRole || (role == kAXGroupRole && (parentRole == kAXTableRole || parentRole == kAXOutlineRole))
  }
  let kept = Set(matched.compactMap { $0 })
  var oldAt: [String: [(index: Int, entry: LineageEntry)?]] = [:]
  var unkept = false
  for sibling in old {
    guard let found = entry(sibling.index), synthesized(found.identity.role) else { continue }
    let free = !kept.contains(sibling.index)
    unkept = unkept || free
    oldAt[found.identity.role, default: []].append(free ? (sibling.index, found) : nil)
  }
  guard unkept, old.count == oldListed, count == newListed else { return matched }
  let all = (0..<count).map(read)
  guard !all.contains(where: { $0 == nil }) else { return matched }
  let shift = parentShift()
  let reads = all.map { $0.flatMap { synthesized($0.identity.role) ? $0 : nil } }
  // How many siblings of a role each first child heads, on each side: only a first child heading one is an anchor.
  var oldHeads: [String: [ElementKey: Int]] = [:], newHeads: [String: [ElementKey: Int]] = [:]
  for sibling in old {
    guard let found = entry(sibling.index), synthesized(found.identity.role), let child = found.firstChild else { continue }
    oldHeads[found.identity.role, default: [:]][ElementKey(element: child), default: 0] += 1
  }
  for found in reads.compactMap({ $0 }) {
    guard let child = found.firstChild else { continue }
    newHeads[found.identity.role, default: [:]][ElementKey(element: child), default: 0] += 1
  }
  var result = matched
  var places: [String: Int] = [:]
  for position in 0..<count {
    guard let read = reads[position] else { continue }
    let role = read.identity.role
    let place = places[role, default: 0]
    places[role] = place + 1
    guard result[position] == nil, let candidates = oldAt[role], place < candidates.count, let candidate = candidates[place] else { continue }
    let entry = candidate.entry
    guard read.identity.matches(entry.identity) else { continue }
    // Nothing missing counts as a match: a frameless or childless element keeps the vendor's rule (a new token).
    guard let now = read.frame, let before = entry.frame,
          abs(now.minX - shift.dx - before.minX) <= 1, abs(now.minY - shift.dy - before.minY) <= 1,
          abs(now.width - before.width) <= 1, abs(now.height - before.height) <= 1,
          let child = read.firstChild, let oldChild = entry.firstChild, CFEqual(child, oldChild),
          oldHeads[role]?[ElementKey(element: oldChild)] == 1, newHeads[role]?[ElementKey(element: child)] == 1 else { continue }
    guard gone(entry.element) else { continue }
    result[position] = candidate.index
  }
  return result
}

/// The positions in `values` of one longest strictly increasing subsequence.
func longestIncreasingRun(_ values: [Int]) -> [Int] {
  var tails: [Int] = []  // per run length, the position of the smallest value ending such a run
  var previous = [Int](repeating: -1, count: values.count)
  for (position, value) in values.enumerated() {
    var low = 0, high = tails.count
    while low < high {
      let middle = (low + high) / 2
      if values[tails[middle]] < value { low = middle + 1 } else { high = middle }
    }
    if low > 0 { previous[position] = tails[low - 1] }
    if low == tails.count { tails.append(position) } else { tails[low] = position }
  }
  var run: [Int] = []
  var position = tails.last ?? -1
  while position >= 0 {
    run.append(position)
    position = previous[position]
  }
  return run.reversed()
}

enum ElementErrors {
  static let noLongerValid = EngineError(name: "elementNoLongerValid",
    "The element ID is no longer valid. Try to get the on-screen content again and see if that resolves the issue.")
  static let ambiguousBeforeRefetch = EngineError(name: "elementAmbiguousBeforeRefetch",
    "The element was invalidated, and an attempt was made to refetch it, but the refetch couldn't be started because multiple elements were found that match the criteria. Try to get the on-screen content again and see if that resolves the issue.")
  static let ambiguousAfterRefetch = EngineError(name: "elementAmbiguousAfterRefetch",
    "The element was invalidated, and an attempt was made to refetch it, but the refetch couldn't be finished because multiple elements were found that match the criteria. Try to get the on-screen content again and see if that resolves the issue.")
}

/// The re-fetch's verdict from its two counts (F §3.6): the stored element's matches in the observed tree (anything
/// but one: "couldn't be started"), then in the tree walked now (none: no longer valid; several: "couldn't be
/// finished").
enum RefetchVerdict: Equatable {
  case ambiguousBefore, noLongerValid, ambiguousAfter, found

  static func of(before: Int, after: Int) -> RefetchVerdict {
    guard before == 1 else { return .ambiguousBefore }
    switch after {
    case 0: return .noLongerValid
    case 1: return .found
    default: return .ambiguousAfter
    }
  }
}

/// An action's element argument (Interfaces, EngineProtocol: `args.element`, the service's translation of the facade's
/// element_index): a token, which must come with the lineage it belongs to. Nil when the request names no element.
/// Checked before anything is resolved or read, so a malformed request is refused without touching the app.
func elementTokenArg(_ args: [String: Any], lineage: String?) throws -> String? {
  if args["element_index"] != nil { throw EngineError.invalidArguments("element_index is the facade's; the engine takes element, a token") }
  guard let given = args["element"] else { return nil }
  guard let token = given as? String, tokenNumber(token) != nil else { throw EngineError.invalidArguments("element must be an element token") }
  guard let lineage, !lineage.isEmpty else { throw EngineError.invalidArguments("lineage is required with an element token") }
  return token
}

extension ConnectionState {
  /// The element `token` names in the app's current lineage, which must be `wanted` (the lineage guard: a token of
  /// another lineage, or of one that ended with disableDiff, a relaunch or a reconnect, is no longer valid).
  func element(_ token: String, app: ResolvedApp, lineage wanted: String, refetch: Refetch = .ifNeeded, readiness: EntryReadiness? = nil,
               resolver: (Lineage) -> ElementResolver) throws -> LineageEntry {
    guard let lineage = lineages[app.key], wanted == lineage.id else { throw ElementErrors.noLongerValid }
    return try lineage.resolve(token, resolver: resolver(lineage), refetch: refetch, readiness: readiness)
  }

  /// #470: the recorded path from the observed window's root down to `token`'s element in the app's current lineage, which
  /// must be `wanted` (`Revision.recordedPath`); nil when either is unknown.
  func recordedPath(_ token: String, app: ResolvedApp, lineage wanted: String) -> [LineageEntry]? {
    guard let lineage = lineages[app.key], wanted == lineage.id, let number = tokenNumber(token) else { return nil }
    return lineage.current?.recordedPath(to: number)
  }

  /// #665: where `token`'s element stood in the app's current lineage, which must be `wanted` (TargetGone.swift): its
  /// parent's handle, the parent's children's handles when the observation kept every one, and its role. Nil for an
  /// unknown token, the window's root, or a menu-bar entry.
  func formerPlace(_ token: String, app: ResolvedApp, lineage wanted: String) -> FormerPlace<AXUIElement>? {
    guard let lineage = lineages[app.key], wanted == lineage.id, let number = tokenNumber(token) else { return nil }
    return lineage.current?.formerPlace(of: number)
  }
}

extension Revision {
  /// #470: the recorded entries from the observed window's root down to `number`, root first, from the tree in memory (no
  /// read); nil for a number the tree does not hold under its root (a menu-bar entry, an unknown number).
  func recordedPath(to number: Int, originalOnly: Bool = false) -> [LineageEntry]? {
    guard entries[number] != nil, let root else { return nil }
    var parentOf: [Int: Int] = [:]
    parentOf.reserveCapacity(entries.count)
    for (parent, below) in children { for child in below { parentOf[child] = parent } }
    var path = [number]
    var current = number
    while current != root {
      guard let parent = parentOf[current], path.count <= entries.count else { return nil }
      path.append(parent)
      current = parent
    }
    if originalOnly && path.contains(where: { !stillObserved($0, recordedAt: entries[$0]?.recordedAt) }) { return nil }
    let found = path.reversed().compactMap { entries[$0] }
    return found.count == path.count ? found : nil
  }

  /// #665: `number`'s parent's handle, its siblings' handles when the observation kept all the parent's children
  /// (`listed`), and its role; nil when it has no parent here.
  func formerPlace(of number: Int) -> FormerPlace<AXUIElement>? {
    guard let entry = entries[number], let parentNumber = children.first(where: { $0.value.contains(number) })?.key,
          let parent = entries[parentNumber], let kept = children[parentNumber] else { return nil }
    let siblings = parent.listed == kept.count ? kept.compactMap { entries[$0]?.element } : nil
    return FormerPlace(parent: parent.element, siblings: siblings, role: entry.identity.role)
  }
}

/// The elements an observation would emit now (the window's tree within its depth, width and node caps and its deadline,
/// what the window shows first as the walk spends its budget (#301, `TreeWalk.select`: a subtree that shows
/// beyond a strip in what its clipping ancestors leave of the window is walked first, the rest in the document's order),
/// then the menu-bar elements, read through the
/// attributes they list and without a Debug item, as the walk reads them) whose eleven attributes equal the identity's,
/// whichever process serves them.
private func matching(_ identity: ElementIdentity, ignoringValue: Bool, window: AXUIElement?, menuItems: [AXUIElement],
                      source: ElementSource, deadlineMs: Double) -> [AXUIElement] {
  struct Pending { let element: AXUIElement; let depth: Int; let descend: Bool; let path: [Int]; var clip: CGRect? = nil }
  var found: [AXUIElement] = []
  // Menu-bar elements are matched but never walked into, as the observation does.
  var stack: [Pending] = menuItems.reversed().map { Pending(element: prepare($0), depth: 0, descend: false, path: []) }
  let windowFrame = window.flatMap { source.frame($0) }
  if let window { stack.append(Pending(element: prepare(window), depth: 0, descend: true, path: [], clip: windowFrame)) }
  // Read elements whose children wait because nothing of them shows, latest in the document's order first.
  var deferred: [(path: [Int], depth: Int, clip: CGRect?, children: [AXUIElement])] = []
  func push(_ children: [AXUIElement], depth: Int, path: [Int], clip: CGRect?) {
    for (position, child) in children.enumerated().reversed() {
      stack.append(Pending(element: prepare(child), depth: depth, descend: true, path: path + [position], clip: clip))
    }
  }
  var visited = 0
  var seen = Set<ElementKey>()
  let deadline = monotonicMilliseconds() + deadlineMs
  while visited < maxObservedNodes, monotonicMilliseconds() < deadline {
    guard let next = stack.popLast() else {
      guard let resumed = deferred.popLast() else { break }
      push(resumed.children, depth: resumed.depth, path: resumed.path, clip: resumed.clip)
      continue
    }
    guard seen.insert(ElementKey(element: next.element)).inserted,
          let data = next.descend ? source.data(next.element) : source.listedData(next.element) else { continue }
    if !next.descend, data.role != kAXMenuBarRole, isDebugMenuItem(data) { continue }
    visited += 1
    if ElementIdentity(data, pid: identity.pid).matches(identity, ignoringValue: ignoringValue) { found.append(next.element) }
    guard next.descend && next.depth < maxDepth else { continue }
    // What it leaves showing to its children: the walk's clipping rule (`childrenClip`), which the width rule judges in.
    let clip = childrenClip(next.clip, frame: data.frame, role: data.role, actions: source.actions(next.element))
    let children = chooseChildren(of: next.element, data: data, source: source, visibleFrame: windowFrame, shownIn: clip,
                                  expired: { monotonicMilliseconds() >= deadline }).children
    let unplaced = data.frame.map { unplacedFrame($0) && clipsDescendants(role: data.role, actions: source.actions(next.element)) } ?? false
    if next.depth == 0 || next.clip == nil || unplaced || data.frame.map({ showsBeyondStrip($0, in: next.clip!) }) ?? true {
      push(children, depth: next.depth + 1, path: next.path, clip: clip)
    } else {
      var low = 0, high = deferred.count
      while low < high {
        let middle = (low + high) / 2
        if documentPrecedes(next.path, deferred[middle].path) { low = middle + 1 } else { high = middle }
      }
      deferred.insert((next.path, next.depth + 1, clip, children), at: low)
    }
  }
  return found
}
