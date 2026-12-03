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
  static let ask = "Ask HandsFreeOS"
  static let askHint = "Ask a question, or say what to write. Then tap Ask."
  static let askGo = "Ask"
  static let askThinking = "Thinking…"
  static let askStop = "Stop"
  static let askInsert = "Insert"
  static let askAgain = "Try again"
  static let askFollowUp = "Ask a follow-up"
  static let askUseCopied = "Use what I copied"
  static let askUsingCopied = "Using what you copied"
  static let askNothingCopied = "Nothing copied yet. Copy some words, then tap Use what I copied."
  static let askCopiedBlocked = "The iPhone didn’t allow that. Tap Use what I copied again, then Allow Paste."
  static let askNoSignal = "Couldn’t ask just now. Check your signal and try again."
  static let askSignedOut = "Open HandsFreeOS once so the keyboard can ask again."
  static let askCancelled = "Cancelled. Nothing was changed."
  static let askDone = "Done."
  static let askWorking = "Working on it…"
  static let rewriting = "Rewriting…"
  static let rewriteNothing = "Type what to rewrite first, or tap Use what I copied."
  static let emoji = "Emoji"
  static let emojiSearch = "Search emoji"
  static let emojiNone = "No emoji for that. Try another word."
  static let emojiRecent = "Used lately"
  static let rewrites = [
    KbChoice(id: "friendlier", label: "Friendlier"),
    KbChoice(id: "shorter", label: "Shorter"),
    KbChoice(id: "professional", label: "More professional"),
    KbChoice(id: "spelling", label: "Fix spelling"),
    KbChoice(id: "translate", label: "Translate"),
  ]
  static let languages = [
    KbChoice(id: "es", label: "Spanish"),
    KbChoice(id: "en", label: "English"),
    KbChoice(id: "fr", label: "French"),
    KbChoice(id: "pt", label: "Portuguese"),
    KbChoice(id: "zh", label: "Chinese"),
    KbChoice(id: "vi", label: "Vietnamese"),
    KbChoice(id: "ko", label: "Korean"),
    KbChoice(id: "tl", label: "Tagalog"),
  ]
}

/// A search result: a template or a link from the phone's copy, or anything else in the business that HandsFreeOS
/// found (while Search and Ask is on).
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
  /// What's below the bar: the business's templates and links (where it opens), the letters, search, the
  /// businesses to pick from, Ask HandsFreeOS, or the emoji.
  enum Mode { case content, keys, search, businesses, ask, emoji }
  /// Ask HandsFreeOS: a question being typed, its answer on the way, or the answer showing.
  enum AskStage { case typing, thinking, answer }
  /// A card under an answer, and how its Confirm or Cancel went.
  struct AskCard: Identifiable {
    let id: Int
    let card: KbAskCard
    /// Confirm or Cancel was tapped, and HandsFreeOS hasn't answered yet.
    var working = false
    /// The sentence in place of its buttons once it's answered.
    var outcome: String?
  }
  /// The buttons along the bottom of the templates and links.
  enum Tab: String, CaseIterable, Identifiable {
    case templates, calendars, forms, links
    var id: String { rawValue }
  }
  /// One emoji, and the lower-case words its search finds it by.
  struct Emoji {
    let emoji: String
    let words: [String]
  }
  /// A group of emoji, split from the app's copy when the emoji open.
  struct EmojiGroup {
    let id: String
    let name: String
    let icon: String
    let emoji: [Emoji]
  }
  /// A button along the bottom of the emoji: the ones used lately, or a group.
  struct EmojiTab: Identifiable {
    let id: String
    let name: String
    let icon: String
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

  /// Where to ask HandsFreeOS while Search and Ask is on (Settings → Phone keyboard in the app); nil while it's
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

  // Ask HandsFreeOS (docs/phone-keyboard.md, "Ask HandsFreeOS"). All of it is gone when the keyboard closes.
  @Published private(set) var askStage: AskStage = .typing
  /// The words in the Ask box, typed with the keyboard's own letters.
  @Published private(set) var question = ""
  /// The question whose answer is on the way.
  @Published private(set) var asked = ""
  /// What the Assistant is doing now ("Looking at the customer").
  @Published private(set) var askStep: String?
  /// The answer in plain words: what Insert types.
  @Published private(set) var askText = ""
  @Published private(set) var askCards: [AskCard] = []
  /// Why the last question got no answer, over the letters until the person types again.
  @Published private(set) var askNote: String?
  /// The person tapped Use what I copied: those words go with the next question, or are what a rewrite rewrites.
  @Published private(set) var usingCopied = false
  /// A rewrite is on its way.
  @Published private(set) var rewriting = false
  /// Translate was tapped: the chips are the languages.
  @Published private(set) var pickingLanguage = false

  /// What Try again asks again.
  private enum AskAction {
    case question(text: String, copied: String?)
    case rewrite(text: String, how: String, language: String?, keepsCards: Bool)
  }
  private var lastAsk: AskAction?
  /// The chat this sitting's questions are in, so a follow-up knows what came before.
  private var askThread: String?
  /// The answer on its way, as Stop names it.
  private var askRun: String?
  /// What was copied, read on the tap of Use what I copied and held only until it's sent or the tap is undone.
  private var copied: String?
  private var askTask: Task<Void, Never>?
  /// Goes up whenever Ask moves on, so an answer that comes late is never shown.
  private var askToken = 0
  /// Answers Stop was tapped on before their id got here: each is stopped the moment it does.
  private var stopWhenHeard: Set<Int> = []
  /// Goes up whenever the cards change, so a Confirm's outcome lands only on the card that was tapped.
  private var cardsToken = 0
  /// Where Ask was opened from, to go back there.
  private var askCameFrom: Mode = .content
  /// As many characters as HandsFreeOS takes: core's KEYBOARD_ASK_MAX and KEYBOARD_COPIED_MAX.
  private static let askMax = 600
  private static let copiedMax = 4000

  // Template shortcuts (docs/phone-keyboard.md, "Template shortcuts").
  /// The templates the bar offers for the "/tha" just typed in the app; none while no shortcut is being typed.
  @Published private(set) var offered: [KbTemplate] = []
  /// The letters after the slash that `offered` is for, lower-case; nil while no shortcut is being typed.
  private var shortcut: String?
  /// A shortcut a space just swapped for its template: the very next delete puts the shortcut back.
  private var swapped: (typed: String, put: String)?
  /// How many templates the bar offers, and the longest template a delete takes back.
  private static let offerMax = 8
  private static let swapMax = 600
  /// Core's KEYBOARD_SHORTCUT.max.
  private static let shortcutMax = 24

  // Emoji (docs/phone-keyboard.md, "Emoji"). The list comes with the app's copy; the ones used lately stay on this
  // phone, in the keyboard's own defaults.
  @Published private(set) var emojiGroups: [EmojiGroup] = []
  /// The group showing: `recentEmojiGroup` for the ones used lately.
  @Published private(set) var emojiGroup = ""
  /// The letters are up, typing into the Search emoji box.
  @Published private(set) var emojiSearching = false
  @Published private(set) var emojiQuery = ""
  /// What the search found, or the ones used lately while nothing is typed.
  @Published private(set) var emojiFound: [String] = []
  /// The ones used lately as the grid shows them. It keeps its order while it's showing, so no emoji moves from
  /// under a finger; `usedEmoji` is the order as it's saved.
  @Published private(set) var recentEmoji: [String] = []
  private var usedEmoji: [String] = []
  static let recentEmojiGroup = "recent"
  private static let emojiKey = "hfos.keyboard.emoji"
  /// Core's KEYBOARD_EMOJI_RECENT.
  private static let emojiRecentMax = 32
  private static let emojiFoundMax = 60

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
    clearAsk(stopping: false)
    clearEmoji()
    // The emoji are split again from this copy when they next open.
    emojiGroups = []
    swapped = nil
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
    swapped = nil
    clearSearch()
    clearEmoji()
    // An answer still on its way isn't stopped: it's in the app's Assistant when the person gets there.
    clearAsk(stopping: false)
  }

  /// The field changed or the cursor moved: its colours, its return key and whether a capital comes next.
  func fieldChanged() {
    dark = proxy?.keyboardAppearance == .dark || controller?.traitCollection.userInterfaceStyle == .dark
    returnLabel = Self.label(for: proxy?.returnKeyType ?? .default)
    checkCopied()
    autoCapital()
    shortcutChanged()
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
    swapped = nil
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
    swapped = nil
    proxy?.insertText(copied)
    autoCapital()
    shortcutChanged()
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
    clearAsk(stopping: true)
    clearEmoji()
    mode = .keys
    layer = .letters
    autoCapital()
    shortcutChanged()
  }

  func showContent() {
    buzz()
    swapped = nil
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
    swapped = nil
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

  /// The words in the search box changed. While Search and Ask is on, ask HandsFreeOS for them once the typing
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
  private func reason(for error: Error, else fallback: String, signedOut: String? = nil) -> String {
    guard let problem = error as? OnlineError else { return fallback }
    switch problem {
    case .refused(let message): return message
    case .signedOut: return signedOut ?? words?.searchSignedOut ?? OwnWords.searchSignedOut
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

  // MARK: - Ask HandsFreeOS

  /// Ask is offered once the keyboard may go online (the same switch as Search everything) and has a business to ask
  /// about.
  var canAsk: Bool { online != nil && business != nil }

  /// The one-tap rewrites, and the languages Translate offers, as the app names them.
  var rewrites: [KbChoice] { words?.rewrites ?? OwnWords.rewrites }
  var languages: [KbChoice] { words?.languages ?? OwnWords.languages }

  /// An answer is there to go back to.
  private var hasAnswer: Bool { !askText.isEmpty || !askCards.isEmpty }

  private var askNoSignal: String { words?.askNoSignal ?? OwnWords.askNoSignal }

  private func askReason(_ error: Error) -> String {
    reason(for: error, else: askNoSignal, signedOut: words?.askSignedOut ?? OwnWords.askSignedOut)
  }

  /// The button on the bar: the Ask box, typed with the letters below.
  func startAsk() {
    buzz()
    guard canAsk else { return }
    askCameFrom = mode == .keys ? .keys : .content
    clearSearch()
    clearAsk(stopping: true)
    swapped = nil
    asking = nil
    name = ""
    layer = .letters
    mode = .ask
    askCapital()
  }

  /// Cancel beside the Ask box: back to the answer when there is one, else out of Ask.
  func cancelAsk() {
    if askStage == .typing, hasAnswer {
      buzz()
      endAsk(stopping: false)
      rewriting = false
      pickingLanguage = false
      question = ""
      askNote = nil
      askStage = .answer
      return
    }
    leaveAsk()
  }

  /// Done: out of Ask, back to where it was opened from. Nothing of it is kept.
  func leaveAsk() {
    buzz()
    clearAsk(stopping: true)
    mode = askCameFrom
    if mode == .keys {
      layer = .letters
      autoCapital()
      shortcutChanged()
    }
  }

  /// Lets go of whatever Ask is waiting for, so nothing that answers late is shown. `stopping` (Stop, Cancel) also
  /// tells HandsFreeOS to stop an answer on its way. Closing the keyboard doesn't: that answer is in the app's
  /// Assistant when the person gets there.
  private func endAsk(stopping: Bool) {
    let token = askToken
    let thinking = askStage == .thinking
    let run = askRun
    askToken += 1
    askRun = nil
    if stopping, thinking, run == nil {
      // Its id isn't here yet: it's stopped the moment it is (`ask`), and the request ends with it.
      stopWhenHeard.insert(token)
    } else {
      askTask?.cancel()
      if stopping, let online, let run {
        Task { await KeyboardOnline.shared.stop(online, runId: run) }
      }
    }
    askTask = nil
  }

  /// Nothing of Ask is kept: not the question, not the answer, not what was copied.
  private func clearAsk(stopping: Bool) {
    endAsk(stopping: stopping)
    askStage = .typing
    question = ""
    asked = ""
    askStep = nil
    askText = ""
    cardsToken += 1
    askCards = []
    askNote = nil
    usingCopied = false
    copied = nil
    rewriting = false
    pickingLanguage = false
    lastAsk = nil
    askThread = nil
  }

  /// In the Ask box: a capital to start with, and after a sentence's end.
  private func askCapital() {
    guard shift != .lock else { return }
    guard let last = question.last else {
      shift = .once
      return
    }
    guard last == " ", let before = question.last(where: { $0 != " " }) else {
      shift = .off
      return
    }
    shift = before == "." || before == "!" || before == "?" ? .once : .off
  }

  /// At most `max` UTF-16 units, which is how HandsFreeOS counts, and never cut inside a character.
  private static func capped(_ text: String, to max: Int) -> String {
    guard text.utf16.count > max else { return text }
    var out = ""
    var units = 0
    for character in text {
      units += character.utf16.count
      if units > max { break }
      out.append(character)
    }
    return out
  }

  /// The Ask key: the words in the Ask box go to HandsFreeOS. Only those, and what was copied if the person chose it.
  func sendQuestion() {
    let text = question.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    let with = usingCopied ? copied : nil
    // What was copied goes with this one question, and isn't held after it.
    usingCopied = false
    copied = nil
    ask(text, copied: with, again: false)
  }

  private func ask(_ text: String, copied with: String?, again: Bool) {
    guard let online, let business else { return }
    endAsk(stopping: false)
    let token = askToken
    let workspaceId = business.id
    let thread = askThread
    lastAsk = .question(text: text, copied: with)
    asked = text
    question = ""
    askStep = nil
    askNote = nil
    rewriting = false
    pickingLanguage = false
    askStage = .thinking
    let heardRun: @MainActor @Sendable (String, String?) -> Void = { [weak self] run, chat in
      guard let self else { return }
      if self.askToken == token {
        self.askRun = run
        if let chat { self.askThread = chat }
      } else if self.stopWhenHeard.remove(token) != nil, let online = self.online {
        // Stop was tapped before this id got here.
        Task { await KeyboardOnline.shared.stop(online, runId: run) }
      }
    }
    let heardStep: @MainActor @Sendable (String) -> Void = { [weak self] label in
      guard let self, self.askToken == token else { return }
      self.askStep = label
    }
    askTask = Task { @MainActor [weak self] in
      do {
        let answer = try await KeyboardOnline.shared.question(
          online, workspaceId: workspaceId, text: text, threadId: thread, copied: with, again: again,
          onRun: heardRun, onStep: heardStep)
        guard let self, self.askToken == token else { return }
        self.askThread = answer.threadId
        if answer.text.isEmpty, answer.cards.isEmpty {
          self.askFailed(text, why: self.askNoSignal)
        } else {
          self.show(answer.text, cards: answer.cards)
        }
      } catch {
        guard let self, self.askToken == token else { return }
        self.askFailed(text, why: self.askReason(error))
      }
    }
  }

  /// No answer: the question is back in the Ask box, with why over the letters, to change it or tap Ask again.
  private func askFailed(_ text: String, why: String) {
    askRun = nil
    askStep = nil
    question = text
    askStage = .typing
    layer = .letters
    askNote = why
    askCapital()
  }

  /// An answer, or a rewrite: the words Insert types. `cards` is nil to keep the cards that are there (a rewrite of
  /// the answer's words).
  private func show(_ text: String, cards: [KbAskCard]?) {
    if let cards {
      cardsToken += 1
      askCards = cards.enumerated().map { AskCard(id: $0.offset, card: $0.element) }
    }
    askText = text
    askRun = nil
    askStep = nil
    askNote = nil
    rewriting = false
    pickingLanguage = false
    question = ""
    askStage = .answer
  }

  /// Stop, while an answer is on its way: HandsFreeOS is told to stop, and the question is back in the Ask box.
  func stopAsk() {
    buzz()
    guard askStage == .thinking else { return }
    let text = asked
    endAsk(stopping: true)
    askStep = nil
    question = text
    askStage = .typing
    layer = .letters
    askCapital()
  }

  /// Insert: the answer is typed where the cursor is, and the letters come back to finish the message.
  func insertAnswer() {
    guard !askText.isEmpty else { return }
    buzz()
    insertSpaced(askText)
    clearAsk(stopping: false)
    mode = .keys
    layer = .letters
    autoCapital()
  }

  /// A line of a card goes in, as a result's detail does. The answer stays up, so another can follow it.
  func insertLine(_ line: String) {
    buzz()
    insertSpaced(line)
  }

  /// Try again: the same question for a different answer, or the same rewrite once more.
  func tryAgain() {
    buzz()
    guard !rewriting, let lastAsk else { return }
    switch lastAsk {
    case .question(let text, let with):
      ask(text, copied: with, again: true)
    case .rewrite(let text, let how, let language, let keepsCards):
      rewrite(text, how: how, language: language, keepsCards: keepsCards)
    }
  }

  /// The box over an answer: a follow-up, in the same chat, typed with the letters.
  func followUp() {
    buzz()
    question = ""
    askNote = nil
    pickingLanguage = false
    askStage = .typing
    layer = .letters
    askCapital()
  }

  func dismissAskNote() {
    askNote = nil
  }

  /// Use what I copied: read on this tap alone (iOS may ask first), sent only with the next question or rewrite, and
  /// never kept. A second tap leaves it out again.
  func toggleCopied() {
    buzz()
    if usingCopied {
      usingCopied = false
      copied = nil
      return
    }
    guard fullAccess, UIPasteboard.general.hasStrings else {
      canPaste = false
      say(words?.askNothingCopied ?? OwnWords.askNothingCopied)
      return
    }
    let read = UIPasteboard.general.string?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    guard !read.isEmpty else {
      say(words?.askCopiedBlocked ?? OwnWords.askCopiedBlocked)
      return
    }
    copied = Self.capped(read, to: Self.copiedMax)
    usingCopied = true
    askNote = nil
  }

  /// A rewrite chip. Translate asks for a language first.
  func tapRewrite(_ how: String) {
    buzz()
    guard !rewriting else { return }
    if how == "translate" {
      pickingLanguage = true
      return
    }
    rewriteShown(how: how, language: nil)
  }

  func tapLanguage(_ language: String) {
    buzz()
    guard !rewriting else { return }
    rewriteShown(how: "translate", language: language)
  }

  func closeLanguages() {
    buzz()
    pickingLanguage = false
  }

  /// What a rewrite rewrites: the answer showing, else the words in the Ask box, else what was copied and chosen.
  /// Never what's typed in the app.
  private func rewriteShown(how: String, language: String?) {
    let typed = question.trimmingCharacters(in: .whitespacesAndNewlines)
    var target = ""
    var keepsCards = false
    if askStage == .answer {
      target = askText
      keepsCards = true
    } else if !typed.isEmpty {
      target = typed
    } else if usingCopied, let copied {
      target = copied
    }
    guard !target.isEmpty else {
      pickingLanguage = false
      say(words?.rewriteNothing ?? OwnWords.rewriteNothing)
      return
    }
    rewrite(Self.capped(target, to: Self.copiedMax), how: how, language: language, keepsCards: keepsCards)
  }

  private func rewrite(_ text: String, how: String, language: String?, keepsCards: Bool) {
    guard let online, let business else { return }
    endAsk(stopping: false)
    let token = askToken
    let workspaceId = business.id
    lastAsk = .rewrite(text: text, how: how, language: language, keepsCards: keepsCards)
    askNote = nil
    rewriting = true
    askTask = Task { @MainActor [weak self] in
      do {
        let rewritten = try await KeyboardOnline.shared.rewrite(
          online, workspaceId: workspaceId, text: text, how: how, language: language)
        guard let self, self.askToken == token else { return }
        // What was copied has been used: it isn't held after this.
        self.usingCopied = false
        self.copied = nil
        let noCards: [KbAskCard] = []
        self.show(rewritten, cards: keepsCards ? nil : noCards)
      } catch {
        guard let self, self.askToken == token else { return }
        self.rewriting = false
        self.pickingLanguage = false
        let why = self.askReason(error)
        if self.askStage == .typing { self.askNote = why } else { self.say(why) }
      }
    }
  }

  /// Confirm or Cancel on a card that waits for the person's OK, answered as the app's own card is. A tap that went
  /// out isn't taken back by leaving Ask.
  func decide(_ id: Int, confirm: Bool) {
    buzz()
    guard let online, let business, let index = askCards.firstIndex(where: { $0.id == id }) else { return }
    let card = askCards[index]
    guard let callId = card.card.callId, !card.working, card.outcome == nil else { return }
    askCards[index].working = true
    let sitting = cardsToken
    let workspaceId = business.id
    Task { @MainActor [weak self] in
      var decision: KbDecision?
      var problem: Error?
      do {
        decision = try await KeyboardOnline.shared.decide(
          online, workspaceId: workspaceId, callId: callId, confirm: confirm)
      } catch {
        problem = error
      }
      guard let self, self.cardsToken == sitting, let at = self.askCards.firstIndex(where: { $0.id == id }) else {
        return
      }
      self.askCards[at].working = false
      if let decision {
        self.askCards[at].outcome = self.sentence(for: decision, confirmed: confirm)
      } else if let refused = problem as? OnlineError, case .refused(let message) = refused {
        // Already answered, or gone: HandsFreeOS's own words, and nothing more to tap.
        self.askCards[at].outcome = message
      } else if let problem {
        // No signal: the buttons stay, to tap again.
        self.say(self.askReason(problem))
      }
    }
  }

  /// How a card went, in one sentence: HandsFreeOS's own when it sent one.
  private func sentence(for decision: KbDecision, confirmed: Bool) -> String {
    if let error = decision.error, !error.isEmpty { return error }
    if let outcome = decision.outcome, !outcome.isEmpty { return outcome }
    let done = words?.askDone ?? OwnWords.askDone
    let cancelled = words?.askCancelled ?? OwnWords.askCancelled
    return confirmed ? done : cancelled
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
    guard shift != .lock, asking == nil, mode != .search, mode != .ask, mode != .emoji else { return }
    shift = wantsCapital() ? .once : .off
  }

  /// The letters type into the bar, not the app: a template's first name, a search, a question, or an emoji's name.
  var typesInBar: Bool {
    asking != nil || mode == .search || (mode == .ask && askStage == .typing) || (mode == .emoji && emojiSearching)
  }

  func type(_ character: String) {
    // A first name, a search or a question: the letters type into the bar, not the app.
    if typesInBar {
      let typed = shift != .off ? character.uppercased() : character
      if asking != nil {
        if name.count < 40 { name += typed }
      } else if mode == .ask {
        if question.utf16.count < Self.askMax { question += typed }
        if askNote != nil { askNote = nil }
        // A sentence's end goes back to the letters, with a capital after it.
        if layer != .letters, [".", "?", "!", "'"].contains(character) { layer = .letters }
        askCapital()
        return
      } else if mode == .emoji {
        if emojiQuery.count < 30 {
          emojiQuery += typed.lowercased()
          findEmoji()
        }
      } else if query.count < 40 {
        query += typed
        queryChanged()
      }
      if shift == .once { shift = .off }
      return
    }
    guard let proxy else { return }
    swapped = nil
    if character == " " {
      // A space after a template's own shortcut ("/thanks") swaps it for the template.
      if let typed = typedShortcut(), let template = named(typed) {
        swapIn(template, typed: typed)
        return
      }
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
      shortcutChanged()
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
    shortcutChanged()
    // A slash that starts a shortcut goes back to the letters too, to type the template's name.
    if character == "/", shortcut != nil { layer = .letters }
  }

  func deleteBackward() {
    if asking != nil {
      if !name.isEmpty { name.removeLast() }
      return
    }
    if mode == .ask {
      if askStage == .typing {
        if !question.isEmpty { question.removeLast() }
        askCapital()
      } else {
        // Under an answer, delete is for the words just typed into the app.
        proxy?.deleteBackward()
      }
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
    if mode == .emoji {
      if emojiSearching {
        if !emojiQuery.isEmpty {
          emojiQuery.removeLast()
          findEmoji()
        }
      } else {
        // Under the emoji, delete is for what was just typed into the app.
        proxy?.deleteBackward()
      }
      return
    }
    if let undo = swapped {
      swapped = nil
      // Straight after a shortcut became its template, delete puts the shortcut back. Only while the cursor still
      // sits at the template's end, as far as the app shows the keyboard what's before it.
      let before = proxy?.documentContextBeforeInput ?? ""
      if before.hasSuffix(undo.put) || (before.count >= 12 && undo.put.hasSuffix(before)) {
        for _ in 0..<undo.put.count { proxy?.deleteBackward() }
        proxy?.insertText(undo.typed)
        autoCapital()
        shortcutChanged()
        return
      }
    }
    proxy?.deleteBackward()
    autoCapital()
    shortcutChanged()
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
    if mode == .ask {
      if askStage == .typing { sendQuestion() }
      return
    }
    if mode == .emoji {
      if emojiSearching { endEmojiSearch() }
      return
    }
    swapped = nil
    proxy?.insertText("\n")
    autoCapital()
    shortcutChanged()
  }

  /// The key under the letters' return: Add for a first name, Done for a search (of everything, or for an emoji),
  /// Ask for a question, else what the field wants.
  var enterLabel: String {
    if asking != nil { return words?.add ?? OwnWords.add }
    if mode == .search || mode == .emoji { return words?.done ?? OwnWords.done }
    if mode == .ask { return words?.askGo ?? OwnWords.askGo }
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
    begin(template)
  }

  /// The template goes in, after its first name when it asks for one.
  private func begin(_ template: KbTemplate) {
    swapped = nil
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
    shortcutChanged()
  }

  /// A link goes in with a space before it when it follows a word.
  func use(_ link: KbLink) {
    buzz()
    leaveSearch()
    swapped = nil
    insertSpaced(link.url)
    autoCapital()
  }

  // MARK: - Template shortcuts

  /// The letters of a shortcut being typed in the app, as typed and without the slash: "tha" for "/tha" just before
  /// the cursor, and nothing yet for a slash alone. The slash has to start a word, so a web address or 3/4 is no
  /// shortcut. Read on the phone from the few characters before the cursor, and never kept or sent.
  private func typedShortcut() -> String? {
    guard mode == .keys, asking == nil, !(business?.templates.isEmpty ?? true) else { return nil }
    guard let before = proxy?.documentContextBeforeInput, !before.isEmpty else { return nil }
    var rest = Substring(before)
    var typed: [Character] = []
    while let last = rest.last, last.isASCII, last.isLetter || last.isNumber {
      typed.append(last)
      rest = rest.dropLast()
      if typed.count > Self.shortcutMax { return nil }
    }
    guard rest.last == "/" else { return nil }
    rest = rest.dropLast()
    if let lead = rest.last, !lead.isWhitespace { return nil }
    return String(typed.reversed())
  }

  /// What's before the cursor changed: the bar offers the templates for the shortcut being typed, or goes back to
  /// search and the rest.
  private func shortcutChanged() {
    let typed = typedShortcut()?.lowercased()
    guard typed != shortcut else { return }
    shortcut = typed
    offered = typed.map { offers(for: $0) } ?? []
  }

  /// The templates a typed shortcut offers: the one it names, then those whose shortcut starts with it, then those
  /// with a word in their name that does. A slash alone offers the most used, as the app sent them.
  private func offers(for typed: String) -> [KbTemplate] {
    let all = business?.templates ?? []
    if typed.isEmpty { return Array(all.prefix(Self.offerMax)) }
    var exact: [KbTemplate] = []
    var starts: [KbTemplate] = []
    var named: [KbTemplate] = []
    for template in all {
      let own = template.shortcut ?? ""
      if own == typed {
        exact.append(template)
      } else if own.hasPrefix(typed) {
        starts.append(template)
      } else if (template.match ?? "").split(separator: " ").contains(where: { $0.hasPrefix(typed) }) {
        named.append(template)
      }
    }
    return Array((exact + starts + named).prefix(Self.offerMax))
  }

  /// The template whose own shortcut was typed in full.
  private func named(_ typed: String) -> KbTemplate? {
    let wanted = typed.lowercased()
    guard !wanted.isEmpty else { return nil }
    return business?.templates.first { $0.shortcut == wanted }
  }

  /// Takes the typed shortcut, and its slash, back out of the app.
  private func removeShortcut(_ typed: String) {
    for _ in 0...typed.count { proxy?.deleteBackward() }
    shortcut = nil
    offered = []
  }

  /// A tap on a template the bar offers: the "/tha" typed so far goes, and the template takes its place.
  func expand(_ template: KbTemplate) {
    buzz()
    if let typed = typedShortcut() { removeShortcut(typed) }
    begin(template)
  }

  /// A space after a template's own shortcut: "/thanks" goes and the template takes its place. The very next delete
  /// puts the shortcut back, in case those words were meant. A template that asks for a first name asks first, and
  /// then there's nothing to take back.
  private func swapIn(_ template: KbTemplate, typed: String) {
    removeShortcut(typed)
    lastSpaceAt = .distantPast
    begin(template)
    guard !template.asks else { return }
    // Delete takes one character at a time, so only a template made of plain characters can be counted back out.
    let put = template.fill("")
    if put.count <= Self.swapMax, put.allSatisfy({ $0.unicodeScalars.count == 1 }) {
      swapped = (typed: "/" + typed, put: put)
    }
  }

  // MARK: - Emoji

  /// The smiley key is there once the app's copy has the emoji (app 1.0.2 and later, with Full Access).
  var hasEmoji: Bool { !(data?.emoji ?? []).isEmpty }

  /// The smiley key: the emoji, in place of the letters.
  func startEmoji() {
    guard hasEmoji else { return }
    if emojiGroups.isEmpty { emojiGroups = Self.split(data?.emoji ?? []) }
    guard !emojiGroups.isEmpty else { return }
    usedEmoji = UserDefaults.standard.stringArray(forKey: Self.emojiKey) ?? []
    recentEmoji = usedEmoji
    emojiSearching = false
    emojiQuery = ""
    emojiFound = []
    emojiGroup = recentEmoji.isEmpty ? (emojiGroups.first?.id ?? "") : Self.recentEmojiGroup
    swapped = nil
    mode = .emoji
  }

  /// ABC under the emoji: back to the letters.
  func leaveEmoji() {
    buzz()
    clearEmoji()
    mode = .keys
    layer = .letters
    autoCapital()
    shortcutChanged()
  }

  private func clearEmoji() {
    emojiSearching = false
    emojiQuery = ""
    emojiFound = []
  }

  /// One emoji a line: the emoji, a space, then its search words.
  private static func split(_ groups: [KbEmojiGroup]) -> [EmojiGroup] {
    groups.compactMap { (group: KbEmojiGroup) -> EmojiGroup? in
      let emoji: [Emoji] = group.list.split(separator: "\n").compactMap { (line: Substring) -> Emoji? in
        let parts = line.split(separator: " ")
        guard let first = parts.first else { return nil }
        return Emoji(emoji: String(first), words: parts.dropFirst().map(String.init))
      }
      guard !emoji.isEmpty else { return nil }
      return EmojiGroup(id: group.id, name: group.name ?? group.id, icon: group.icon, emoji: emoji)
    }
  }

  /// The buttons along the bottom of the emoji: the ones used lately when there are some, then each group.
  var emojiTabs: [EmojiTab] {
    var tabs = emojiGroups.map { EmojiTab(id: $0.id, name: $0.name, icon: $0.icon) }
    if !recentEmoji.isEmpty {
      let name = words?.emojiRecent ?? OwnWords.emojiRecent
      tabs.insert(EmojiTab(id: Self.recentEmojiGroup, name: name, icon: ""), at: 0)
    }
    return tabs
  }

  /// The name over the grid.
  var emojiGroupName: String {
    if emojiGroup == Self.recentEmojiGroup { return words?.emojiRecent ?? OwnWords.emojiRecent }
    return emojiGroups.first { $0.id == emojiGroup }?.name ?? ""
  }

  /// The emoji in the grid: the ones used lately, or the group picked.
  var shownEmoji: [String] {
    if emojiGroup == Self.recentEmojiGroup { return recentEmoji }
    return emojiGroups.first { $0.id == emojiGroup }?.emoji.map { $0.emoji } ?? []
  }

  func pickEmojiGroup(_ id: String) {
    buzz()
    recentEmoji = usedEmoji
    emojiGroup = id
  }

  /// An emoji goes in where the cursor is. The emoji stay up, so a second one can follow it.
  func use(emoji: String) {
    buzz()
    proxy?.insertText(emoji)
    var used = usedEmoji.filter { $0 != emoji }
    used.insert(emoji, at: 0)
    usedEmoji = Array(used.prefix(Self.emojiRecentMax))
    UserDefaults.standard.set(usedEmoji, forKey: Self.emojiKey)
  }

  /// A tap on Search emoji: the letters come up, typing into its box.
  func startEmojiSearch() {
    buzz()
    recentEmoji = usedEmoji
    emojiQuery = ""
    emojiSearching = true
    layer = .letters
    shift = .off
    findEmoji()
  }

  /// Cancel, or Done on the letters: back to the grid.
  func endEmojiSearch() {
    buzz()
    clearEmoji()
    recentEmoji = usedEmoji
    if emojiGroup == Self.recentEmojiGroup, recentEmoji.isEmpty { emojiGroup = emojiGroups.first?.id ?? "" }
    layer = .letters
  }

  /// The emoji with a word that starts with each word typed. With nothing typed yet: the ones used lately, then
  /// the first of the list.
  private func findEmoji() {
    let wanted = emojiQuery.split(separator: " ").map(String.init)
    var found: [String] = []
    if wanted.isEmpty {
      found = recentEmoji
      let more = emojiGroups.first?.emoji.prefix(Self.emojiFoundMax).map { $0.emoji } ?? []
      for emoji in more where !found.contains(emoji) { found.append(emoji) }
    } else {
      search: for group in emojiGroups {
        for emoji in group.emoji
        where wanted.allSatisfy({ word in emoji.words.contains { $0.hasPrefix(word) } }) {
          found.append(emoji.emoji)
          if found.count >= Self.emojiFoundMax { break search }
        }
      }
    }
    emojiFound = Array(found.prefix(Self.emojiFoundMax))
  }

  func pick(_ chosen: KbBusiness) {
    buzz()
    SharedStore.pick(chosen.id)
    business = chosen
    folder = nil
    clearSearch()
    clearAsk(stopping: true)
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
