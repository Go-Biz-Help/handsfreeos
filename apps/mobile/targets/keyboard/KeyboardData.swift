import Foundation

/// The copy of templates and links the app keeps for the keyboard: core's `KeyboardData`
/// (packages/core/src/keyboard), version 1, written by modules/hfos-shared under the key "keyboard". The app works
/// everything out; the keyboard only joins a template's parts.

/// Must match core's KEYBOARD_DATA_VERSION.
let keyboardDataVersion = 1

struct KeyboardData: Decodable {
  let v: Int
  /// The business the app has open.
  let current: String?
  let businesses: [KbBusiness]
  let words: KbWords?
  /// The emoji behind the smiley key (core's KEYBOARD_EMOJI). A copy written before app 1.0.2 has none.
  let emoji: [KbEmojiGroup]?
}

/// A group of emoji as the app sends it: `list` is one emoji a line, the emoji, a space, then the lower-case words its
/// search finds it by. It's split only when the emoji open (`KeyboardModel.startEmoji`).
struct KbEmojiGroup: Decodable {
  let id: String
  let name: String?
  let icon: String
  let list: String
}

struct KbBusiness: Decodable, Identifiable {
  let id: String
  let name: String
  let templates: [KbTemplate]
  let links: [KbLink]
}

struct KbTemplate: Decodable, Identifiable {
  let id: String
  let name: String
  let folder: String?
  let channel: String
  let parts: [KbPart]
  let asks: Bool
  let preview: String
  let note: String?
  /// What types it from the letters after a slash ("thanks" for /thanks), worked out by the app from its name.
  let shortcut: String?
  /// Its name as plain lower-case words: the start of any of them after a slash offers it on the bar.
  let match: String?

  /// The words to type, with `name` in place of each first name (or the fallback when it's blank).
  func fill(_ name: String) -> String {
    let typed = name.trimmingCharacters(in: .whitespaces)
    return parts.map { part in
      switch part {
      case .text(let words):
        return words
      case .ask(let fallback, let transform):
        let value = typed.isEmpty ? fallback : typed
        switch transform {
        case "upper": return value.uppercased()
        case "lower": return value.lowercased()
        default: return value
        }
      }
    }.joined()
  }
}

/// Words, or a first name to ask for (with its fallback, and an upper or lower filter).
enum KbPart: Decodable {
  case text(String)
  case ask(fallback: String, transform: String?)

  private enum Keys: String, CodingKey {
    case text, fallback, transform
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: Keys.self)
    if let words = try container.decodeIfPresent(String.self, forKey: .text) {
      self = .text(words)
    } else {
      self = .ask(
        fallback: try container.decodeIfPresent(String.self, forKey: .fallback) ?? "there",
        transform: try container.decodeIfPresent(String.self, forKey: .transform)
      )
    }
  }
}

struct KbLink: Decodable, Identifiable {
  let kind: String
  let name: String
  let detail: String
  let url: String
  var id: String { "\(kind)|\(url)|\(name)" }
}

/// The words the app sent (core's KEYBOARD_PANEL_WORDS). Every one is optional, so the keyboard's own stand in.
struct KbWords: Decodable {
  let templates: String?
  let calendars: String?
  let forms: String?
  let links: String?
  let all: String?
  let letters: String?
  let toLetters: String?
  let toContent: String?
  let search: String?
  let searchHint: String?
  let noMatches: String?
  let cancel: String?
  let done: String?
  let noTemplates: String?
  let noBooking: String?
  let noForms: String?
  let noLinks: String?
  let askName: String?
  let asksName: String?
  let add: String?
  let skip: String?
  let email: String?
  let switchBusiness: String?
  let paste: String?
  let pasteNothing: String?
  let pasteBlocked: String?
  let searchAll: String?
  let searchAllHint: String?
  let searching: String?
  let searchNoSignal: String?
  let searchSignedOut: String?
  let pickDetail: String?
  let gettingLink: String?
  let linkFailed: String?
  let back: String?
  let ask: String?
  let askHint: String?
  let askGo: String?
  let askThinking: String?
  let askStop: String?
  let askInsert: String?
  let askAgain: String?
  let askFollowUp: String?
  let askUseCopied: String?
  let askUsingCopied: String?
  let askNothingCopied: String?
  let askCopiedBlocked: String?
  let askNoSignal: String?
  let askSignedOut: String?
  let askCancelled: String?
  let askDone: String?
  let askWorking: String?
  let rewrites: [KbChoice]?
  let languages: [KbChoice]?
  let rewriting: String?
  let rewriteNothing: String?
  let emoji: String?
  let emojiSearch: String?
  let emojiNone: String?
  let emojiRecent: String?
  let kinds: [String: String]?
}

/// One chip the app names: a rewrite ("Friendlier", by `label`) or a language to translate into ("Spanish", by
/// `name`). The id is what travels to HandsFreeOS.
struct KbChoice: Decodable, Identifiable {
  let id: String
  let label: String?
  let name: String?

  init(id: String, label: String) {
    self.id = id
    self.label = label
    self.name = nil
  }

  var shown: String { label ?? name ?? id }
}

/// The person's choices on the app's Phone keyboard screen (core's `KeyboardPrefs`, written by the app under the key
/// "keyboard-prefs"): where the keyboard opens, and whether its keys click and buzz. The defaults are core's
/// KEYBOARD_PREFS_DEFAULT.
struct KeyboardPrefs {
  var opensOnLetters = false
  var sounds = false
  var buzz = true

  private struct Saved: Decodable {
    let opensOn: String?
    let sounds: Bool?
    let buzz: Bool?
  }

  init() {}

  init(json: Data) {
    guard let saved = try? JSONDecoder().decode(Saved.self, from: json) else { return }
    opensOnLetters = saved.opensOn == "letters"
    sounds = saved.sounds ?? false
    buzz = saved.buzz ?? true
  }
}

/// What the keyboard can show.
enum KeyboardLoad {
  /// Full Access is off, so the App Group can't be read.
  case noAccess
  /// Nothing yet: nobody has signed in to the app on this phone, or they signed out.
  case missing
  /// Written by a newer app than this keyboard knows.
  case newer
  case ready(KeyboardData)
}

/// The App Group the app shares with its keyboard and widgets (app.json `ios.entitlements`; the app's side is
/// modules/hfos-shared/ios/HfosSharedModule.swift).
enum SharedStore {
  static let appGroup = "group.com.gobizhelp.handsfreeos"

  private struct Version: Decodable {
    let v: Int
  }

  static func folder() -> URL? {
    FileManager.default
      .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
      .appendingPathComponent("hfos-shared", isDirectory: true)
  }

  static func load(hasFullAccess: Bool) -> KeyboardLoad {
    guard hasFullAccess else { return .noAccess }
    guard let file = folder()?.appendingPathComponent("keyboard.json"),
      let data = try? Data(contentsOf: file)
    else { return .missing }
    guard let version = try? JSONDecoder().decode(Version.self, from: data) else { return .missing }
    if version.v > keyboardDataVersion { return .newer }
    guard version.v == keyboardDataVersion,
      let decoded = try? JSONDecoder().decode(KeyboardData.self, from: data)
    else { return .missing }
    return .ready(decoded)
  }

  /// Tells the app's Settings → Phone keyboard screen that the keyboard opened with Full Access. Never anything typed.
  static func markSeen() {
    guard let folder = folder() else { return }
    let stamp = ISO8601DateFormatter().string(from: Date())
    let json = "{\"at\":\"\(stamp)\",\"fullAccess\":true}"
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try? Data(json.utf8).write(
      to: folder.appendingPathComponent("keyboard-seen.json"),
      options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
    )
  }

  /// The person's choices, or the defaults: for any the app hasn't saved, and without Full Access (no App Group).
  static func prefs(hasFullAccess: Bool) -> KeyboardPrefs {
    guard hasFullAccess, let file = folder()?.appendingPathComponent("keyboard-prefs.json"),
      let data = try? Data(contentsOf: file)
    else { return KeyboardPrefs() }
    return KeyboardPrefs(json: data)
  }

  // The business the keyboard is on: the keyboard's own, in its own defaults (no App Group needed).
  private static let pickKey = "hfos.keyboard.pick"

  /// The keyboard's own business, which stays put until the person picks another on the keyboard (the owner's pick,
  /// 1 December 2026), wherever the app goes. The first time, and when that business is no longer on this phone, it's
  /// the one the app has open, and the keyboard stays on that.
  static func businessToShow(_ data: KeyboardData) -> KbBusiness? {
    let saved = UserDefaults.standard.string(forKey: pickKey)
    // 1.0.1 saved "<business>|<the app's business then>", and the pick lasted only while the app stayed there.
    let old = saved?.components(separatedBy: "|") ?? []
    let picked: String? = old.count == 2 ? (old[1] == (data.current ?? "") ? old[0] : nil) : saved
    let shown =
      data.businesses.first { $0.id == picked }
      ?? data.businesses.first { $0.id == data.current }
      ?? data.businesses.first
    if let shown, shown.id != saved { pick(shown.id) }
    return shown
  }

  static func pick(_ businessId: String) {
    UserDefaults.standard.set(businessId, forKey: pickKey)
  }
}
