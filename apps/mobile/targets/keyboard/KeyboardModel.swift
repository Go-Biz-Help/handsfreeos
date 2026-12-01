import AudioToolbox
import Combine
import SwiftUI
import UIKit

/// The words only the keyboard says: before it can read the app's copy (Full Access off, nobody signed in) or when
/// that copy is newer than this keyboard. Everything else comes from the app (core's KEYBOARD_PANEL_WORDS).
enum OwnWords {
  static let templates = "Templates"
  static let calendars = "Calendars"
  static let forms = "Forms"
  static let links = "Links"
  static let all = "All"
  static let letters = "ABC"
  static let toLetters = "Letters"
  static let toContent = "Templates and links"
  static let search = "Search templates and links"
  static let searchHint = "Type to find a template or link."
  static let noMatches = "Nothing matches that."
  static let cancel = "Cancel"
  static let done = "Done"
  static let noAccess =
    "Turn on Allow Full Access to see your templates and links: Settings → General → Keyboard → Keyboards → HandsFreeOS. Letters work without it."
  static let missing = "Open HandsFreeOS and sign in to see your templates and links here."
  static let newer = "Update HandsFreeOS from the App Store to see your templates and links here."
  static let noTemplates = "No templates yet."
  static let noBooking = "No booking pages yet."
  static let noForms = "No live forms yet."
  static let noLinks = "No links yet."
  static let askName = "Their first name"
  static let asksName = "Asks for their first name"
  static let add = "Add"
  static let skip = "Skip"
  static let email = "Email"
  static let switchBusiness = "Business"
  static let paste = "Paste"
  static let pasteNothing = "Nothing copied yet. Copy some words, then tap Paste."
  static let pasteBlocked = "The iPhone didn’t allow that paste. Tap Paste again, then Allow Paste."
  static let space = "HandsFreeOS"
  static let searchAll = "Search everything"
  static let searchAllHint = "Type to find a template, a link, a customer, an invoice or anything else."
  static let searching = "Searching…"
  static let searchNoSignal = "Couldn’t search just now. Check your signal, then keep typing to try again."
  static let searchSignedOut = "Open HandsFreeOS once so the keyboard can search again."
  static let pickDetail = "Tap what to type"
  static let gettingLink = "Getting the link…"
  static let linkFailed = "Couldn’t get that link just now. Check your signal and tap it again."
  static let back = "Back"
}

/// A search result: a template or a link from the phone's copy, or anything else in the business that HandsFreeOS
/// found (while Search everything is on).
enum SearchHit: Identifiable {
  case template(KbTemplate)
  case link(KbLink)
  case row(KbSearchRow)

  var id: String {
    switch self {
    case .template(let template): return "t|\(template.id)"
    case .link(let link): return "l|\(link.id)"
    case .row(let row): return "r|\(row.id)"
    }
  }
}

/// Everything the keyboard knows and does; the views only draw it.
@MainActor
final class KeyboardModel: ObservableObject {
  enum Layer { case letters, numbers, symbols }
  enum Shift { case off, once, lock }
  /// What's below the bar: the business's templates and links (where it opens), the letters, search, or the
  /// businesses to pick from.
  enum Mode { case content, keys, search, businesses }
  /// The buttons along the bottom of the templates and links.
  enum Tab: String, CaseIterable, Identifiable {
    case templates, calendars, forms, links
    var id: String { rawValue }
  }

  @Published var layer: Layer = .letters
  @Published var shift: Shift = .off
  @Published var mode: Mode = .keys
  @Published var tab: Tab = .templates
  /// The template folder picked above the templates; nil for all of them.
  @Published var folder: String?
  @Published var query = ""
  @Published var load: KeyboardLoad = .missing
  @Published var business: KbBusiness?
  /// A template waiting for a first name, and what's been typed for it so far.
  @Published var asking: KbTemplate?
  @Published var name = ""
  /// "Fill in {{lead.title}} before you send it.", for a few seconds after such a template goes in.
  @Published var note: String?
  @Published var returnLabel = "return"
  @Published var dark = false
  @Published var landscape = false
  /// Words are copied, so the bar offers Paste. Only whether there are any: they're read when Paste is tapped.
  @Published var canPaste = false

  /// Where to ask HandsFreeOS while Search everything is on (Settings → Phone keyboard in the app); nil while it's
  /// off, and then the keyboard never goes online.
  @Published private(set) var online: OnlineConfig?
  /// What HandsFreeOS found for the words in the search box. Shown, and gone when the keyboard closes.
  @Published private(set) var found: [KbSearchRow] = []
  @Published private(set) var searching = false
  /// Why HandsFreeOS found nothing: its own words, no signal, or the keyboard's sign-in ended.
  @Published private(set) var searchNote: String?
  /// The result whose details are showing, to pick what to type.
  @Published private(set) var picked: KbSearchRow?
  /// The detail whose link is on its way.
  @Published private(set) var fetching: String?

  /// What a key sounds like going down: a letter, delete, or a key that types nothing (shift, 123, return).
  enum KeySound { case input, delete, modifier }

  /// The person's choices on the app's Phone keyboard screen: where it opens, and whether keys click and buzz.
  private var prefs = KeyboardPrefs()
  /// iOS lets a keyboard buzz, click and read what was copied only with Full Access.
  private var fullAccess = false
  private let tapBuzz = UIImpactFeedbackGenerator(style: .light)
  private let stepBuzz = UISelectionFeedbackGenerator()
  private var copiedCheckedAt = Date.distantPast

  private weak var controller: UIInputViewController?
  private var lastShiftTap = Date.distantPast
  private var lastSpaceAt = Date.distantPast
  private var repeatTask: Task<Void, Never>?
  private var noteTask: Task<Void, Never>?
  private var searchTask: Task<Void, Never>?
  private var linkTask: Task<Void, Never>?

  /// The tab last used, in the keyboard's own defaults (no App Group needed), so it opens where the person left it.
  private static let tabKey = "hfos.keyboard.tab"

  init(controller: UIInputViewController) {
    self.controller = controller
  }

  private var proxy: UITextDocumentProxy? { controller?.textDocumentProxy }

  /// For the next-keyboard key, which hands its touches to iOS's own handler on the controller.
  var inputController: UIInputViewController? { controller }

  var words: KbWords? {
    if case .ready(let data) = load { return data.words }
    return nil
  }

  var data: KeyboardData? {
    if case .ready(let data) = load { return data }
    return nil
  }

  /// iOS asks for a next-keyboard key only when the phone has no other way to switch (Face ID phones show a globe below).
  var showsGlobe: Bool { controller?.needsInputModeSwitchKey ?? true }

  var palette: Palette { Palette(dark: dark) }

  // MARK: - Opening and closing

  func open() {
    let hasFullAccess = controller?.hasFullAccess ?? false
    fullAccess = hasFullAccess
    prefs = SharedStore.prefs(hasFullAccess: hasFullAccess)
    load = SharedStore.load(hasFullAccess: hasFullAccess)
    online = KeyboardOnline.config(hasFullAccess: hasFullAccess)
    if hasFullAccess { SharedStore.markSeen() }
    if case .ready(let data) = load {
      business = SharedStore.businessToShow(data)
    } else {
      business = nil
    }
    layer = .letters
    asking = nil
    name = ""
    note = nil
    clearSearch()
    folder = nil
    // The templates and links first, like a GIF keyboard, unless the person chose the letters (Settings → Phone
    // keyboard → Opens on). With nothing to show (no Full Access, nobody signed in) it opens on the letters too, so it
    // types straight away; the button at the top right says why the rest is missing.
    if data != nil, business != nil {
      tab = startTab()
      mode = prefs.opensOnLetters ? .keys : .content
    } else {
      mode = .keys
    }
    if fullAccess, prefs.buzz { tapBuzz.prepare() }
    checkCopied(now: true)
    fieldChanged()
  }

  func close() {
    stopDelete()
    noteTask?.cancel()
    asking = nil
    name = ""
    clearSearch()
  }

  /// The field changed or the cursor moved: its colours, its return key and whether a capital comes next.
  func fieldChanged() {
    dark = proxy?.keyboardAppearance == .dark || controller?.traitCollection.userInterfaceStyle == .dark
    returnLabel = Self.label(for: proxy?.returnKeyType ?? .default)
    checkCopied()
    autoCapital()
  }

  /// Whether words are copied now, for the bar's Paste button. Every key typed lands in `fieldChanged`, so this asks
  /// the phone at most once a second, and always as the keyboard opens.
  private func checkCopied(now: Bool = false) {
    let time = Date()
    guard now || time.timeIntervalSince(copiedCheckedAt) > 1 else { return }
    copiedCheckedAt = time
    let has = fullAccess && UIPasteboard.general.hasStrings
    if has != canPaste { canPaste = has }
  }

  // MARK: - What a touch feels and sounds like

  /// A small buzz, while Key buzz is on (Settings → Phone keyboard).
  private func buzz() {
    guard fullAccess, prefs.buzz else { return }
    tapBuzz.impactOccurred()
    tapBuzz.prepare()
  }

  /// A key going down: the buzz, and the phone's own click for that key while Key sounds is on. A phone on silent
  /// stays quiet, because iOS mutes these with the ringer.
  func keyDown(_ sound: KeySound) {
    guard fullAccess else { return }
    buzz()
    guard prefs.sounds else { return }
    switch sound {
    case .input: AudioServicesPlaySystemSound(1104)
    case .delete: AudioServicesPlaySystemSound(1155)
    case .modifier: AudioServicesPlaySystemSound(1156)
    }
  }

  // MARK: - The cursor, and what was copied

  /// Moves the cursor that many characters, left when negative: sliding along the space bar. iOS counts the move in
  /// UTF-16 units, so an emoji counts for as many as it's made of, and a step never stops inside one.
  func moveCursor(by steps: Int) {
    guard let proxy, steps != 0 else { return }
    let count = abs(steps)
    let beside: [Character] =
      steps < 0
      ? Array((proxy.documentContextBeforeInput ?? "").suffix(count))
      : Array((proxy.documentContextAfterInput ?? "").prefix(count))
    // iOS hands a keyboard only the text near the cursor, and sometimes none at a line's edge: a plain step
    // crosses it, and does nothing at either end of the text.
    let units = beside.reduce(0) { $0 + $1.utf16.count } + (count - beside.count)
    proxy.adjustTextPosition(byCharacterOffset: steps < 0 ? -units : units)
    if fullAccess, prefs.buzz { stepBuzz.selectionChanged() }
  }

  /// Types what the person copied last, where the cursor is. It's read on this tap alone (iOS may ask first), and
  /// never kept.
  func paste() {
    guard fullAccess else { return }
    buzz()
    guard UIPasteboard.general.hasStrings else {
      canPaste = false
      say(words?.pasteNothing ?? OwnWords.pasteNothing)
      return
    }
    guard let copied = UIPasteboard.general.string, !copied.isEmpty else {
      say(words?.pasteBlocked ?? OwnWords.pasteBlocked)
      return
    }
    proxy?.insertText(copied)
    autoCapital()
  }

  /// A line over the keys for a few seconds: what's left to fill in a template, or why nothing was pasted.
  private func say(_ text: String?) {
    note = text
    noteTask?.cancel()
    guard text != nil else { return }
    noteTask = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 6_000_000_000)
      if !Task.isCancelled { self?.note = nil }
    }
  }

  private static func label(for type: UIReturnKeyType) -> String {
    switch type {
    case .go: return "go"
    case .google, .yahoo, .search: return "search"
    case .join: return "join"
    case .next: return "next"
    case .route: return "route"
    case .send: return "send"
    case .done: return "done"
    case .emergencyCall: return "call"
    case .continue: return "continue"
    default: return "return"
    }
  }

  // MARK: - What's below the bar

  /// The button at the top right: the letters from the templates and links, and back.
  func showKeys() {
    buzz()
    clearSearch()
    mode = .keys
    layer = .letters
    autoCapital()
  }

  func showContent() {
    buzz()
    mode = .content
  }

  func showTab(_ next: Tab) {
    buzz()
    tab = next
    mode = .content
    UserDefaults.standard.set(next.rawValue, forKey: Self.tabKey)
  }

  func toggleBusinesses() {
    buzz()
    mode = mode == .businesses ? .content : .businesses
  }

  func pickFolder(_ next: String?) {
    buzz()
    folder = next
  }

  /// Where it opens: the tab last used, unless that one is empty and another isn't.
  private func startTab() -> Tab {
    let saved = UserDefaults.standard.string(forKey: Self.tabKey).flatMap(Tab.init(rawValue:)) ?? .templates
    if !isEmpty(saved) { return saved }
    return Tab.allCases.first { !isEmpty($0) } ?? saved
  }

  func isEmpty(_ tab: Tab) -> Bool {
    tab == .templates ? (business?.templates.isEmpty ?? true) : links(for: tab).isEmpty
  }

  /// Booking pages under Calendars, forms (and surveys and quizzes) under Forms, the review link and website under Links.
  func links(for tab: Tab) -> [KbLink] {
    let all = business?.links ?? []
    switch tab {
    case .templates: return []
    case .calendars: return all.filter { $0.kind == "booking" }
    case .forms: return all.filter { $0.kind == "form" }
    case .links: return all.filter { $0.kind != "booking" && $0.kind != "form" }
    }
  }

  /// The template folders, A to Z, for the chips above the templates.
  var folders: [String] {
    let named = Set((business?.templates ?? []).compactMap { $0.folder })
    return named.sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
  }

  /// The templates in the folder picked, most used first as the app sent them.
  var shownTemplates: [KbTemplate] {
    let all = business?.templates ?? []
    guard let folder else { return all }
    return all.filter { $0.folder == folder }
  }

  // MARK: - Search

  func startSearch() {
    buzz()
    guard data != nil, business != nil else {
      mode = .content
      return
    }
    clearSearch()
    layer = .letters
    shift = .off
    mode = .search
  }

  func cancelSearch() {
    clearSearch()
    mode = .content
  }

  /// Nothing of a search is kept: not the words, not what HandsFreeOS found, and no request still on its way.
  private func clearSearch() {
    searchTask?.cancel()
    linkTask?.cancel()
    query = ""
    found = []
    searchNote = nil
    searching = false
    picked = nil
    fetching = nil
  }

  /// Templates and links with every word typed in them, those named that way first. Case and accents don't matter.
  var results: [SearchHit] {
    let wanted = Self.fold(query).split(separator: " ").map(String.init)
    guard !wanted.isEmpty, let business else { return [] }
    func has(_ text: String) -> Bool {
      let folded = Self.fold(text)
      return wanted.allSatisfy { folded.contains($0) }
    }
    var named: [SearchHit] = []
    var rest: [SearchHit] = []
    for template in business.templates {
      if has(template.name) {
        named.append(.template(template))
      } else if has("\(template.name) \(template.folder ?? "") \(template.preview)") {
        rest.append(.template(template))
      }
    }
    for link in business.links {
      if has(link.name) {
        named.append(.link(link))
      } else if has("\(link.name) \(link.detail) \(link.url)") {
        rest.append(.link(link))
      }
    }
    return Array((named + rest).prefix(30))
  }

  /// The templates and links found on the phone, then what HandsFreeOS found. In that order so a card never moves
  /// from under a finger when HandsFreeOS answers.
  var hits: [SearchHit] {
    let fromHandsFreeOS: [SearchHit] = found.map { SearchHit.row($0) }
    return results + fromHandsFreeOS
  }

  // MARK: - Search everything

  /// The words in the search box changed. While Search everything is on, ask HandsFreeOS for them once the typing
  /// pauses, so a word is one search and not one for every letter. Only these words are sent, and only now.
  private func queryChanged() {
    searchTask?.cancel()
    searchNote = nil
    let wanted = query.trimmingCharacters(in: .whitespaces)
    guard let online, let business, mode == .search, wanted.count >= 2 else {
      found = []
      searching = false
      return
    }
    searching = true
    let workspaceId = business.id
    searchTask = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 350_000_000)
      if Task.isCancelled { return }
      do {
        let answer = try await KeyboardOnline.shared.search(online, workspaceId: workspaceId, q: wanted)
        guard let self, !Task.isCancelled else { return }
        self.found = answer.rows
        self.searchNote = answer.rows.isEmpty ? answer.note : nil
        self.searching = false
      } catch {
        guard let self, !Task.isCancelled else { return }
        self.found = []
        self.searchNote = self.reason(for: error, else: self.words?.searchNoSignal ?? OwnWords.searchNoSignal)
        self.searching = false
      }
    }
  }

  /// Why HandsFreeOS didn't answer: its own words when it refused, where to go when the keyboard's sign-in ended.
  private func reason(for error: Error, else fallback: String) -> String {
    guard let problem = error as? OnlineError else { return fallback }
    switch problem {
    case .refused(let message): return message
    case .signedOut: return words?.searchSignedOut ?? OwnWords.searchSignedOut
    case .off, .noSignal: return fallback
    }
  }

  /// A result HandsFreeOS found: show its details, to pick what to type.
  func open(_ row: KbSearchRow) {
    buzz()
    linkTask?.cancel()
    fetching = nil
    picked = row
  }

  /// Back to the results.
  func closePicked() {
    buzz()
    linkTask?.cancel()
    fetching = nil
    picked = nil
  }

  /// One detail of a result goes in: a phone number, an address, a link. The details stay up, so a second one can
  /// follow it. A customer's own pay link is asked for on this tap, as Copy link asks in the app.
  func use(_ detail: KbDetail) {
    buzz()
    if let value = detail.value {
      insertSpaced(value)
      return
    }
    guard let online else { return }
    if let path = detail.path {
      insertSpaced(online.web + path)
      return
    }
    guard let link = detail.link, let business, fetching == nil else { return }
    fetching = detail.id
    let workspaceId = business.id
    linkTask?.cancel()
    linkTask = Task { @MainActor [weak self] in
      do {
        let url = try await KeyboardOnline.shared.moneyLink(
          online, workspaceId: workspaceId, kind: link.kind, id: link.id)
        guard let self, !Task.isCancelled else { return }
        self.fetching = nil
        self.insertSpaced(url)
      } catch {
        guard let self, !Task.isCancelled else { return }
        self.fetching = nil
        self.say(self.reason(for: error, else: self.words?.linkFailed ?? OwnWords.linkFailed))
      }
    }
  }

  /// With a space before it when it follows a word, as a link goes in.
  private func insertSpaced(_ text: String) {
    let before = proxy?.documentContextBeforeInput ?? ""
    let spaced = before.last.map { !$0.isWhitespace } ?? false
    proxy?.insertText(spaced ? " \(text)" : text)
  }

  private static func fold(_ text: String) -> String {
    text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
  }

  // MARK: - Keys

  func tapShift() {
    let now = Date()
    switch shift {
    case .off: shift = .once
    case .once: shift = now.timeIntervalSince(lastShiftTap) < 0.35 ? .lock : .off
    case .lock: shift = .off
    }
    lastShiftTap = now
  }

  func switchLayer(_ next: Layer) {
    layer = next
  }

  func nextKeyboard() {
    controller?.advanceToNextInputMode()
  }

  private func wantsCapital() -> Bool {
    guard let proxy else { return false }
    let before = proxy.documentContextBeforeInput ?? ""
    switch proxy.autocapitalizationType ?? .sentences {
    case .none:
      return false
    case .allCharacters:
      return true
    case .words:
      return before.isEmpty || before.last?.isWhitespace == true
    case .sentences:
      if before.isEmpty || before.last?.isNewline == true { return true }
      guard before.last?.isWhitespace == true else { return false }
      let trimmed = before.trimmingCharacters(in: .whitespaces)
      guard let last = trimmed.last else { return true }
      return last == "." || last == "!" || last == "?"
    @unknown default:
      return false
    }
  }

  /// After anything but a letter: a capital where the field wants one, unless caps lock is on.
  private func autoCapital() {
    guard shift != .lock, asking == nil, mode != .search else { return }
    shift = wantsCapital() ? .once : .off
  }

  func type(_ character: String) {
    // A first name, or a search: the letters type into the bar, not the app.
    if asking != nil || mode == .search {
      let typed = shift != .off ? character.uppercased() : character
      if asking != nil {
        if name.count < 40 { name += typed }
      } else if query.count < 40 {
        query += typed
        queryChanged()
      }
      if shift == .once { shift = .off }
      return
    }
    guard let proxy else { return }
    if character == " " {
      let now = Date()
      let before = proxy.documentContextBeforeInput ?? ""
      let tail = Array(before.suffix(2))
      // Two spaces after a word end the sentence, as on the phone's own keyboard.
      if now.timeIntervalSince(lastSpaceAt) < 0.8, tail.count == 2, tail[0].isLetter || tail[0].isNumber,
        tail[1] == " "
      {
        proxy.deleteBackward()
        proxy.insertText(". ")
        lastSpaceAt = .distantPast
      } else {
        proxy.insertText(" ")
        lastSpaceAt = now
      }
      autoCapital()
      return
    }
    lastSpaceAt = .distantPast
    if character.first?.isLetter == true {
      proxy.insertText(shift != .off ? character.uppercased() : character)
      if shift == .once { shift = .off }
    } else {
      proxy.insertText(character)
      // A sentence's end goes back to the letters, as the phone's own keyboard does.
      if layer != .letters, [".", "?", "!", "'"].contains(character) { layer = .letters }
      autoCapital()
    }
  }

  func deleteBackward() {
    if asking != nil {
      if !name.isEmpty { name.removeLast() }
      return
    }
    if mode == .search {
      // With a result's details up, delete is for the words just typed into the app.
      if picked != nil {
        proxy?.deleteBackward()
        return
      }
      if !query.isEmpty {
        query.removeLast()
        queryChanged()
      }
      return
    }
    proxy?.deleteBackward()
    autoCapital()
  }

  /// Delete: once on the touch, then again and again while it's held.
  func startDelete() {
    deleteBackward()
    repeatTask?.cancel()
    repeatTask = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 400_000_000)
      while !Task.isCancelled {
        self?.deleteBackward()
        try? await Task.sleep(nanoseconds: 70_000_000)
      }
    }
  }

  func stopDelete() {
    repeatTask?.cancel()
    repeatTask = nil
  }

  func enter() {
    if asking != nil {
      finishAsking(skip: false)
      return
    }
    if mode == .search {
      cancelSearch()
      return
    }
    proxy?.insertText("\n")
    autoCapital()
  }

  /// The key under the letters' return: Add for a first name, Done for a search, else what the field wants.
  var enterLabel: String {
    if asking != nil { return words?.add ?? OwnWords.add }
    if mode == .search { return words?.done ?? OwnWords.done }
    return returnLabel
  }

  // MARK: - Templates and links

  /// After a search result goes in, back to the templates and links; anywhere else it stays where it is, as a GIF
  /// keyboard does.
  private func leaveSearch() {
    if mode == .search {
      clearSearch()
      mode = .content
    }
  }

  func use(_ template: KbTemplate) {
    buzz()
    leaveSearch()
    if template.asks {
      asking = template
      name = ""
      // A name starts with a capital.
      shift = .once
      layer = .letters
      return
    }
    typeTemplate(template, name: "")
  }

  func finishAsking(skip: Bool) {
    guard let template = asking else { return }
    let typed = skip ? "" : name
    asking = nil
    name = ""
    typeTemplate(template, name: typed)
  }

  private func typeTemplate(_ template: KbTemplate, name: String) {
    proxy?.insertText(template.fill(name))
    layer = .letters
    say(template.note)
    shift = .off
    autoCapital()
  }

  /// A link goes in with a space before it when it follows a word.
  func use(_ link: KbLink) {
    buzz()
    leaveSearch()
    insertSpaced(link.url)
    autoCapital()
  }

  func pick(_ chosen: KbBusiness) {
    buzz()
    SharedStore.pick(chosen.id)
    business = chosen
    folder = nil
    clearSearch()
    mode = .content
  }

  func dismissNote() {
    noteTask?.cancel()
    note = nil
  }

  /// The panel's words when there's nothing to list.
  var unavailable: String? {
    switch load {
    case .noAccess: return OwnWords.noAccess
    case .missing: return OwnWords.missing
    case .newer: return OwnWords.newer
    case .ready: return business == nil ? OwnWords.missing : nil
    }
  }
}

/// The brand's colours (apps/mobile/src/theme/tokens.ts), for a keyboard: the brand blue bar on top, a grey tray,
/// keys and cards a step off it.
struct Palette {
  let bar: Color
  let field: Color
  let tray: Color
  let key: Color
  let keyDown: Color
  let special: Color
  let specialDown: Color
  let shadow: Color
  let divider: Color
  let text: Color
  let text2: Color
  let accent: Color
  let onAccent: Color
  let accentSoft: Color
  let accentText: Color
  let warning: Color
  let warningSoft: Color

  init(dark: Bool) {
    bar = Color(hex: dark ? 0x1D4FAE : 0x2D69D8)
    field = Color.white.opacity(dark ? 0.14 : 0.2)
    tray = Color(hex: dark ? 0x15191F : 0xE3E6EB)
    key = Color(hex: dark ? 0x2C3139 : 0xFFFFFF)
    keyDown = Color(hex: dark ? 0x3A4049 : 0xD2D6DD)
    special = Color(hex: dark ? 0x20252E : 0xC4C9D1)
    specialDown = Color(hex: dark ? 0x2C3139 : 0xAEB4BE)
    shadow = Color.black.opacity(dark ? 0.5 : 0.18)
    divider = Color(hex: dark ? 0x2C3139 : 0xD2D6DD)
    text = Color(hex: dark ? 0xF2F4F8 : 0x191D25)
    text2 = Color(hex: dark ? 0xA0A5AE : 0x5B616A)
    accent = Color(hex: 0x2D69D8)
    onAccent = Color(hex: 0xFFFFFF)
    accentSoft = Color(hex: dark ? 0x1F2D48 : 0xE9F0FD)
    accentText = Color(hex: dark ? 0x7CA4EB : 0x2D69D8)
    warning = Color(hex: dark ? 0xF5C97A : 0x6B4300)
    warningSoft = Color(hex: dark ? 0x2D2210 : 0xFFEDD8)
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255
    )
  }
}
