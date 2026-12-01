import Foundation
import Security

/// Search everything from the keyboard (docs/phone-keyboard.md, "Going online"): off until the person turns it on in
/// the app (Settings → Phone keyboard). Then the app keeps two things for the keyboard: where to ask (core's
/// `KeyboardOnline`, a file beside the templates and links) and a sign-in of the keyboard's own (core's
/// `KeyboardSession`, in the keychain the App Group shares). The keyboard asks HandsFreeOS only when the person types
/// in its own search box or taps a result's link, sends only that, and keeps no answer once it closes.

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
    let data = try await ask(
      config, url: "\(config.api)/v1/queries/keyboard.search", body: ["workspaceId": workspaceId, "q": q])
    guard let answer = try? JSONDecoder().decode(KbSearchAnswer.self, from: data) else { throw OnlineError.noSignal }
    return answer
  }

  /// A customer's own link to an invoice or an estimate, as Copy link gives it: asked on the tap, never before.
  func moneyLink(_ config: OnlineConfig, workspaceId: String, kind: String, id: String) async throws -> String {
    struct Answer: Decodable { let url: String }
    let data = try await ask(
      config, url: "\(config.worker)/v1/money/link", body: ["workspaceId": workspaceId, "kind": kind, "id": id])
    guard let answer = try? JSONDecoder().decode(Answer.self, from: data) else { throw OnlineError.noSignal }
    return answer.url
  }

  // MARK: - Asking, signed in

  private struct Refusal: Decodable {
    struct Body: Decodable { let message: String? }
    let error: Body?
  }

  private func ask(_ config: OnlineConfig, url: String, body: [String: String]) async throws -> Data {
    var token = try await accessToken(config, renew: false)
    for attempt in 0..<2 {
      guard let address = URL(string: url) else { throw OnlineError.off }
      var request = URLRequest(url: address)
      request.httpMethod = "POST"
      request.setValue("application/json", forHTTPHeaderField: "content-type")
      request.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
      for (name, value) in config.headers ?? [:] { request.setValue(value, forHTTPHeaderField: name) }
      request.httpBody = try? JSONSerialization.data(withJSONObject: body)
      let data: Data
      let response: URLResponse
      do {
        (data, response) = try await urlSession.data(for: request)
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
