import Foundation
import Security

/// Search everything and Ask HandsFreeOS from the keyboard (docs/phone-keyboard.md, "Going online"): off until the
/// person turns it on in the app (Settings → Phone keyboard). Then the app keeps two things for the keyboard: where to
/// ask (core's `KeyboardOnline`, a file beside the templates and links) and a sign-in of the keyboard's own (core's
/// `KeyboardSession`, in the keychain the App Group shares). The keyboard asks HandsFreeOS only when the person types
/// in its own search or Ask box, taps a result's link, or answers a card there. It sends only that (and what was
/// copied, when they tap Use what I copied), and keeps no answer once it closes.

/// Must match core's KEYBOARD_ONLINE_VERSION.
let keyboardOnlineVersion = 1

/// Where to ask. Nothing secret.
struct OnlineConfig: Decodable {
  let v: Int
  let userId: String
  let api: String
  let worker: String
  let auth: String
  let authKey: String
  let web: String
  /// Sent with every request, as the app sends them: which client and which build.
  let headers: [String: String]?
}

/// The keyboard's own sign-in. Times are this phone's clock alone: when the access token was got, in milliseconds,
/// and how many seconds it lasts from then.
struct OnlineSession: Codable {
  let v: Int
  let userId: String
  var access: String
  var refresh: String
  var expiresIn: Double
  var gotAt: Double
}

/// One thing a result can type (core's `KeyboardDetail`): text ready to type, a customer's own link to ask the worker
/// for, or a page in HandsFreeOS as a web path.
struct KbDetail: Decodable, Identifiable {
  struct Link: Decodable {
    let kind: String
    let id: String
  }

  let label: String
  let shown: String
  let value: String?
  let link: Link?
  let path: String?
  var id: String { label }
}

/// A search result as HandsFreeOS answers it (core's `KeyboardSearchRow`): the keyboard only draws it.
struct KbSearchRow: Decodable, Identifiable {
  let key: String
  let kind: String
  let icon: String
  let what: String
  let title: String
  let line: String?
  let details: [KbDetail]
  var id: String { key }
}

struct KbSearchAnswer: Decodable {
  let q: String
  let rows: [KbSearchRow]
  let note: String?
}

/// A card under an Ask HandsFreeOS answer (core's `KeyboardAskCard`): a title and a few lines. `confirm` waits for
/// Confirm or Cancel; every other kind is only shown. Anything missing reads as empty, so a newer HandsFreeOS still
/// draws.
struct KbAskCard: Decodable {
  let kind: String
  /// A confirm card's tool call, which Confirm and Cancel answer.
  let callId: String?
  let title: String
  let lines: [String]
  let body: String?
  let warnings: [String]
  /// The Confirm button's words; nil when the card can't be answered on a keyboard, and then `note` says where.
  let confirm: String?
  let note: String?

  private enum Keys: String, CodingKey {
    case kind, id, title, lines, body, warnings, confirm, note
  }

  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: Keys.self)
    kind = (try? values.decodeIfPresent(String.self, forKey: .kind)) ?? "info"
    callId = try? values.decodeIfPresent(String.self, forKey: .id)
    title = (try? values.decodeIfPresent(String.self, forKey: .title)) ?? ""
    lines = (try? values.decodeIfPresent([String].self, forKey: .lines)) ?? []
    body = try? values.decodeIfPresent(String.self, forKey: .body)
    warnings = (try? values.decodeIfPresent([String].self, forKey: .warnings)) ?? []
    confirm = try? values.decodeIfPresent(String.self, forKey: .confirm)
    note = try? values.decodeIfPresent(String.self, forKey: .note)
  }
}

/// An Ask HandsFreeOS answer (core's `KeyboardAskAnswer`): plain words to Insert, and its cards.
struct KbAskAnswer: Decodable {
  let threadId: String
  let text: String
  let cards: [KbAskCard]
}

/// What Confirm or Cancel on a card came to (core's `AssistantToolCallOut`): one sentence either way.
struct KbDecision: Decodable {
  let status: String?
  let outcome: String?
  let error: String?
}

enum OnlineError: Error {
  /// Search everything is off, or Full Access is.
  case off
  /// Supabase refused the keyboard's sign-in: the app gives it a new one the next time it's open.
  case signedOut
  /// No signal, or HandsFreeOS didn't answer.
  case noSignal
  /// HandsFreeOS said no, in its own words.
  case refused(String)
}

/// The keychain item the app writes (modules/hfos-shared/ios/HfosSharedModule.swift says the same): one generic
/// password per key in the App Group's keychain group.
enum OnlineKeychain {
  private static let service = "com.gobizhelp.handsfreeos.shared"
  private static let account = "keyboard-session"

  private static var item: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecAttrAccessGroup as String: SharedStore.appGroup,
    ]
  }

  static func read() -> OnlineSession? {
    var wanted = item
    wanted[kSecReturnData as String] = true
    wanted[kSecMatchLimit as String] = kSecMatchLimitOne
    var found: CFTypeRef?
    guard SecItemCopyMatching(wanted as CFDictionary, &found) == errSecSuccess, let data = found as? Data,
      let session = try? JSONDecoder().decode(OnlineSession.self, from: data),
      session.v == keyboardOnlineVersion
    else { return nil }
    return session
  }

  /// Writes the renewed sign-in over the one that was there. Only ever an update: the app makes the item.
  @discardableResult
  static func write(_ session: OnlineSession) -> Bool {
    guard let data = try? JSONEncoder().encode(session) else { return false }
    return SecItemUpdate(item as CFDictionary, [kSecValueData as String: data] as CFDictionary) == errSecSuccess
  }

  static func remove() {
    SecItemDelete(item as CFDictionary)
  }
}

/// The keyboard's calls to HandsFreeOS. An actor, so only one renewal of its sign-in runs at a time.
actor KeyboardOnline {
  static let shared = KeyboardOnline()

  /// Nothing kept on the phone: no cache, no cookies, and a short wait, since a keyboard that hangs is worse than one
  /// that says to try again.
  private let urlSession: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 12
    configuration.timeoutIntervalForResource = 20
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.httpShouldSetCookies = false
    return URLSession(configuration: configuration)
  }()

  /// For an answer that takes a while (Ask HandsFreeOS, a rewrite, a card's Confirm): the worker sends a line every
  /// 15 seconds while it works, so a quiet 40 seconds means the signal went.
  private let slowSession: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 40
    configuration.timeoutIntervalForResource = 300
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.httpShouldSetCookies = false
    return URLSession(configuration: configuration)
  }()

  /// Where to ask, or nil while Search everything is off (or Full Access is, which the App Group needs).
  static func config(hasFullAccess: Bool) -> OnlineConfig? {
    guard hasFullAccess, let file = SharedStore.folder()?.appendingPathComponent("keyboard-online.json"),
      let data = try? Data(contentsOf: file),
      let config = try? JSONDecoder().decode(OnlineConfig.self, from: data),
      config.v == keyboardOnlineVersion
    else { return nil }
    return config
  }

  // MARK: - What the keyboard asks

  /// Search everything in the business, as the person: `keyboard.search`.
  func search(_ config: OnlineConfig, workspaceId: String, q: String) async throws -> KbSearchAnswer {
    let data = try await send(
      config, url: "\(config.api)/v1/queries/keyboard.search", body: ["workspaceId": workspaceId, "q": q])
    guard let answer = try? JSONDecoder().decode(KbSearchAnswer.self, from: data) else { throw OnlineError.noSignal }
    return answer
  }

  /// A customer's own link to an invoice or an estimate, as Copy link gives it: asked on the tap, never before.
  func moneyLink(_ config: OnlineConfig, workspaceId: String, kind: String, id: String) async throws -> String {
    struct Answer: Decodable { let url: String }
    let data = try await send(
      config, url: "\(config.worker)/v1/money/link", body: ["workspaceId": workspaceId, "kind": kind, "id": id])
    guard let answer = try? JSONDecoder().decode(Answer.self, from: data) else { throw OnlineError.noSignal }
    return answer.url
  }

  // MARK: - Ask HandsFreeOS

  /// One line of the worker's answer stream (core's `KeyboardAskEvent`). A `type` this keyboard doesn't know is skipped.
  private struct AskEvent: Decodable {
    let type: String
    let runId: String?
    let threadId: String?
    let label: String?
    let answer: KbAskAnswer?
    let message: String?
  }

  /// A question from the Ask box, answered by the same Assistant as in the app, as the person. `copied` travels only
  /// when they tapped Use what I copied. While it works, `onRun` hears the answer's id (so Stop can reach it) with the
  /// chat it's in, and `onStep` what it is doing now.
  func question(
    _ config: OnlineConfig, workspaceId: String, text: String, threadId: String?, copied: String?, again: Bool,
    onRun: @MainActor @Sendable (String, String?) -> Void, onStep: @MainActor @Sendable (String) -> Void
  ) async throws -> KbAskAnswer {
    var body: [String: Any] = ["workspaceId": workspaceId, "text": text]
    if let threadId { body["threadId"] = threadId }
    if let copied, !copied.isEmpty { body["copied"] = copied }
    if again { body["again"] = true }
    var token = try await accessToken(config, renew: false)
    for attempt in 0..<2 {
      let request = try signed(config, url: "\(config.worker)/v1/keyboard/ask", token: token, body: body)
      let bytes: URLSession.AsyncBytes
      let response: URLResponse
      do {
        (bytes, response) = try await slowSession.bytes(for: request)
      } catch {
        throw OnlineError.noSignal
      }
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      if status == 401, attempt == 0 {
        token = try await accessToken(config, renew: true)
        continue
      }
      if status == 401 { throw OnlineError.signedOut }
      if !(200..<300).contains(status) {
        // A refusal is one small JSON body: HandsFreeOS's own words for why.
        var refused = Data()
        do {
          for try await byte in bytes {
            refused.append(byte)
            if refused.count > 16_384 { break }
          }
        } catch {
          throw OnlineError.noSignal
        }
        if let message = (try? JSONDecoder().decode(Refusal.self, from: refused))?.error?.message, !message.isEmpty {
          throw OnlineError.refused(message)
        }
        throw OnlineError.noSignal
      }
      do {
        for try await line in bytes.lines {
          guard line.hasPrefix("data: ") else { continue }
          guard let event = try? JSONDecoder().decode(AskEvent.self, from: Data(line.dropFirst(6).utf8)) else {
            continue
          }
          switch event.type {
          case "run":
            if let runId = event.runId { await onRun(runId, event.threadId) }
          case "step":
            if let label = event.label { await onStep(label) }
          case "answer":
            if let answer = event.answer { return answer }
          case "error":
            if let message = event.message, !message.isEmpty { throw OnlineError.refused(message) }
            throw OnlineError.noSignal
          default:
            continue
          }
        }
      } catch let problem as OnlineError {
        throw problem
      } catch {
        throw OnlineError.noSignal
      }
      // The stream ended with no answer: the signal went, or the worker restarted.
      throw OnlineError.noSignal
    }
    throw OnlineError.noSignal
  }

  /// Stop, while an answer is on its way. Best effort: with no signal the answer just isn't shown.
  func stop(_ config: OnlineConfig, runId: String) async {
    _ = try? await send(config, url: "\(config.worker)/v1/assistant/runs/\(runId)/stop", body: [:])
  }

  /// A one-tap rewrite of the Ask box's words, the answer showing, or what the person copied and chose to use.
  func rewrite(_ config: OnlineConfig, workspaceId: String, text: String, how: String, language: String?) async throws
    -> String
  {
    struct Answer: Decodable { let text: String }
    var body = ["workspaceId": workspaceId, "text": text, "how": how]
    if let language { body["language"] = language }
    let data = try await send(config, url: "\(config.worker)/v1/keyboard/rewrite", body: body, slow: true)
    guard let answer = try? JSONDecoder().decode(Answer.self, from: data), !answer.text.isEmpty else {
      throw OnlineError.noSignal
    }
    return answer.text
  }

  /// Confirm or Cancel on a card that waits for the person's OK, answered as the app's own card is.
  func decide(_ config: OnlineConfig, workspaceId: String, callId: String, confirm: Bool) async throws -> KbDecision {
    let data = try await send(
      config, url: "\(config.worker)/v1/assistant/tool-calls/\(callId)/\(confirm ? "confirm" : "cancel")",
      body: ["workspaceId": workspaceId], slow: true)
    guard let decision = try? JSONDecoder().decode(KbDecision.self, from: data) else { throw OnlineError.noSignal }
    return decision
  }

  // MARK: - Asking, signed in

  private struct Refusal: Decodable {
    struct Body: Decodable { let message: String? }
    let error: Body?
  }

  /// One request, signed in as the keyboard.
  private func signed(_ config: OnlineConfig, url: String, token: String, body: [String: Any]) throws -> URLRequest {
    guard let address = URL(string: url) else { throw OnlineError.off }
    var request = URLRequest(url: address)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
    for (name, value) in config.headers ?? [:] { request.setValue(value, forHTTPHeaderField: name) }
    request.httpBody = try? JSONSerialization.data(withJSONObject: body)
    return request
  }

  private func send(_ config: OnlineConfig, url: String, body: [String: String], slow: Bool = false) async throws
    -> Data
  {
    var token = try await accessToken(config, renew: false)
    for attempt in 0..<2 {
      let request = try signed(config, url: url, token: token, body: body)
      let data: Data
      let response: URLResponse
      do {
        (data, response) = try await (slow ? slowSession : urlSession).data(for: request)
      } catch {
        throw OnlineError.noSignal
      }
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      if (200..<300).contains(status) { return data }
      // The access token ran out sooner than this phone's clock said: renew it once and ask again.
      if status == 401, attempt == 0 {
        token = try await accessToken(config, renew: true)
        continue
      }
      if status == 401 { throw OnlineError.signedOut }
      if let message = (try? JSONDecoder().decode(Refusal.self, from: data))?.error?.message, !message.isEmpty {
        throw OnlineError.refused(message)
      }
      throw OnlineError.noSignal
    }
    throw OnlineError.noSignal
  }

  /// When the sign-in was last renewed, by this phone's clock: never twice within a few seconds, whatever answers.
  private var renewedAt = Date.distantPast

  /// The keyboard's access token, renewed first when it has run out. Read from the keychain every time: the app may
  /// have given the keyboard a new sign-in since.
  private func accessToken(_ config: OnlineConfig, renew: Bool) async throws -> String {
    guard let session = OnlineKeychain.read(), session.userId == config.userId else { throw OnlineError.signedOut }
    let now = Date().timeIntervalSince1970 * 1000
    let age = (now - session.gotAt) / 1000
    // A minute's room. A clock set back (a negative age) proves nothing about the token, so renew then too.
    let fresh = age >= 0 && age < session.expiresIn - 60
    if fresh, !renew { return session.access }
    if Date().timeIntervalSince(renewedAt) < 5 { return session.access }
    guard let address = URL(string: "\(config.auth)/auth/v1/token?grant_type=refresh_token") else {
      throw OnlineError.off
    }
    var request = URLRequest(url: address)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue(config.authKey, forHTTPHeaderField: "apikey")
    request.httpBody = try? JSONSerialization.data(withJSONObject: ["refresh_token": session.refresh])
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await urlSession.data(for: request)
    } catch {
      throw OnlineError.noSignal
    }
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    struct Renewed: Decodable {
      let access_token: String
      let refresh_token: String
      let expires_in: Double
    }
    if (200..<300).contains(status), let renewed = try? JSONDecoder().decode(Renewed.self, from: data) {
      renewedAt = Date()
      var next = session
      next.access = renewed.access_token
      next.refresh = renewed.refresh_token
      next.expiresIn = renewed.expires_in
      next.gotAt = Date().timeIntervalSince1970 * 1000
      OnlineKeychain.write(next)
      return next.access
    }
    // Supabase says this sign-in is over (signed out everywhere, or unused too long): the keyboard lets go of it,
    // and the app gives it a new one the next time it's open while the switch is on.
    if status == 400 || status == 401 || status == 403 {
      // Unless the app replaced it while this was on its way.
      if OnlineKeychain.read()?.refresh == session.refresh { OnlineKeychain.remove() }
      throw OnlineError.signedOut
    }
    throw OnlineError.noSignal
  }
}
