package expo.modules.hfoskeyboard

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import org.json.JSONObject

/**
 * Search everything from the keyboard (docs/phone-keyboard.md, "Going online"): off until the person turns it on in
 * the app (Settings → Phone keyboard). Then the app keeps two things for the keyboard: where to ask (core's
 * `KeyboardOnline`, beside the templates and links) and a sign-in of the keyboard's own (core's `KeyboardSession`,
 * sealed by SecretStore). The keyboard asks HandsFreeOS only when the person types in its own search box or taps a
 * result's link, sends only that, and keeps no answer once it closes.
 */

/** Must match core's KEYBOARD_ONLINE_VERSION. */
const val KEYBOARD_ONLINE_VERSION = 1

/** modules/hfos-shared's preferences file, and the app's keys in it. */
private const val SHARED_PREFERENCES = "hfos_shared"
private const val ONLINE_KEY = "keyboard-online"
private const val SESSION_KEY = "keyboard-session"

/** Where to ask. Nothing secret. `headers` go with every request, as the app sends them: which client, which build. */
data class OnlineConfig(
  val userId: String,
  val api: String,
  val worker: String,
  val auth: String,
  val authKey: String,
  val web: String,
  val headers: Map<String, String>,
)

/**
 * One thing a result can type (core's `KeyboardDetail`): text ready to type, a customer's own link to ask the worker
 * for (`linkKind` and `linkId`), or a page in HandsFreeOS as a web path.
 */
data class KbDetail(
  val label: String,
  val shown: String,
  val value: String?,
  val linkKind: String?,
  val linkId: String?,
  val path: String?,
)

/** A search result as HandsFreeOS answers it (core's `KeyboardSearchRow`): the keyboard only draws it. */
data class KbSearchRow(
  val key: String,
  val icon: String,
  val what: String,
  val title: String,
  val line: String?,
  val details: List<KbDetail>,
)

data class KbSearchAnswer(val rows: List<KbSearchRow>, val note: String?)

/** Why HandsFreeOS didn't answer. */
sealed class OnlineProblem : Exception() {
  /** Supabase refused the keyboard's sign-in: the app gives it a new one the next time it's open. */
  class SignedOut : OnlineProblem()
  /** No signal, or HandsFreeOS didn't answer. */
  class NoSignal : OnlineProblem()
  /** HandsFreeOS said no, in its own words. */
  class Refused(val words: String) : OnlineProblem()
}

object KeyboardOnline {
  private val pool = Executors.newCachedThreadPool()
  private val main = Handler(Looper.getMainLooper())

  /** When the sign-in was last renewed, by this phone's uptime: never twice within a few seconds, whatever answers. */
  private var renewedAt = 0L

  /** Where to ask, or null while Search everything is off. */
  fun config(context: Context): OnlineConfig? {
    val raw = context.getSharedPreferences(SHARED_PREFERENCES, Context.MODE_PRIVATE).getString(ONLINE_KEY, null)
      ?: return null
    return try {
      val o = JSONObject(raw)
      if (o.optInt("v", 0) != KEYBOARD_ONLINE_VERSION) return null
      val headers = HashMap<String, String>()
      o.optJSONObject("headers")?.let { sent ->
        for (name in sent.keys()) sent.str(name)?.let { headers[name] = it }
      }
      OnlineConfig(
        userId = o.str("userId") ?: return null,
        api = o.str("api") ?: return null,
        worker = o.str("worker") ?: return null,
        auth = o.str("auth") ?: return null,
        authKey = o.str("authKey") ?: return null,
        web = o.str("web") ?: return null,
        headers = headers,
      )
    } catch (e: Exception) {
      null
    }
  }

  /**
   * Runs `work` off the main thread and hands what it made, or why it couldn't, back on the main thread. The board
   * decides there whether the answer is still wanted.
   */
  fun <T> run(work: () -> T, done: (T?, OnlineProblem?) -> Unit) {
    pool.execute {
      var made: T? = null
      var problem: OnlineProblem? = null
      try {
        made = work()
      } catch (e: OnlineProblem) {
        problem = e
      } catch (e: Exception) {
        problem = OnlineProblem.NoSignal()
      }
      main.post { done(made, problem) }
    }
  }

  // ---------- what the keyboard asks (never on the main thread) ----------

  /** Search everything in the business, as the person: `keyboard.search`. */
  fun search(context: Context, config: OnlineConfig, workspaceId: String, q: String): KbSearchAnswer {
    val body = JSONObject().put("workspaceId", workspaceId).put("q", q)
    val answer = JSONObject(ask(context, config, "${config.api}/v1/queries/keyboard.search", body))
    val rows = ArrayList<KbSearchRow>()
    val sent = answer.optJSONArray("rows")
    if (sent != null) {
      for (i in 0 until sent.length()) {
        val o = sent.optJSONObject(i) ?: continue
        val key = o.str("key") ?: continue
        val details = ArrayList<KbDetail>()
        val list = o.optJSONArray("details")
        if (list != null) {
          for (j in 0 until list.length()) {
            val d = list.optJSONObject(j) ?: continue
            val link = d.optJSONObject("link")
            details.add(
              KbDetail(
                label = d.str("label") ?: continue,
                shown = d.str("shown") ?: "",
                value = d.str("value"),
                linkKind = link?.str("kind"),
                linkId = link?.str("id"),
                path = d.str("path"),
              ),
            )
          }
        }
        rows.add(
          KbSearchRow(
            key = key,
            icon = o.str("icon") ?: "",
            what = o.str("what") ?: "",
            title = o.str("title") ?: "",
            line = o.str("line"),
            details = details,
          ),
        )
      }
    }
    return KbSearchAnswer(rows, answer.str("note"))
  }

  /** A customer's own link to an invoice or an estimate, as Copy link gives it: asked on the tap, never before. */
  fun moneyLink(context: Context, config: OnlineConfig, workspaceId: String, kind: String, id: String): String {
    val body = JSONObject().put("workspaceId", workspaceId).put("kind", kind).put("id", id)
    val answer = JSONObject(ask(context, config, "${config.worker}/v1/money/link", body))
    return answer.str("url") ?: throw OnlineProblem.NoSignal()
  }

  // ---------- asking, signed in ----------

  private fun ask(context: Context, config: OnlineConfig, url: String, body: JSONObject): String {
    var token = accessToken(context, config, renew = false)
    for (attempt in 0..1) {
      val (status, text) = post(url, config.headers + ("authorization" to "Bearer $token"), body.toString())
      if (status in 200..299) return text
      // The access token ran out sooner than this phone's clock said: renew it once and ask again.
      if (status == 401 && attempt == 0) {
        token = accessToken(context, config, renew = true)
        continue
      }
      if (status == 401) throw OnlineProblem.SignedOut()
      val words = try {
        JSONObject(text).optJSONObject("error")?.str("message")
      } catch (e: Exception) {
        null
      }
      throw if (words != null) OnlineProblem.Refused(words) else OnlineProblem.NoSignal()
    }
    throw OnlineProblem.NoSignal()
  }

  /**
   * The keyboard's access token, renewed first when it has run out. One at a time, and read from the sealed store
   * every time: the app may have given the keyboard a new sign-in since. Times are this phone's clock alone: when
   * the token was got, in milliseconds, and how many seconds it lasts from then.
   */
  @Synchronized
  private fun accessToken(context: Context, config: OnlineConfig, renew: Boolean): String {
    val saved = SecretStore.read(context, SESSION_KEY) ?: throw OnlineProblem.SignedOut()
    val session = try {
      JSONObject(saved)
    } catch (e: Exception) {
      throw OnlineProblem.SignedOut()
    }
    val access = session.str("access")
    val refresh = session.str("refresh")
    if (session.optInt("v", 0) != KEYBOARD_ONLINE_VERSION || session.str("userId") != config.userId ||
      access == null || refresh == null
    ) {
      throw OnlineProblem.SignedOut()
    }
    val age = (System.currentTimeMillis() - session.optDouble("gotAt", 0.0)) / 1000
    // A minute's room. A clock set back (a negative age) proves nothing about the token, so renew then too.
    val fresh = age >= 0 && age < session.optDouble("expiresIn", 0.0) - 60
    if (fresh && !renew) return access
    if (renewedAt != 0L && SystemClock.elapsedRealtime() - renewedAt < 5000) return access
    val (status, text) = post(
      "${config.auth}/auth/v1/token?grant_type=refresh_token",
      mapOf("apikey" to config.authKey),
      JSONObject().put("refresh_token", refresh).toString(),
    )
    if (status in 200..299) {
      val renewed = try {
        JSONObject(text)
      } catch (e: Exception) {
        throw OnlineProblem.NoSignal()
      }
      val nextAccess = renewed.str("access_token") ?: throw OnlineProblem.NoSignal()
      val nextRefresh = renewed.str("refresh_token") ?: throw OnlineProblem.NoSignal()
      renewedAt = SystemClock.elapsedRealtime()
      session.put("access", nextAccess)
      session.put("refresh", nextRefresh)
      session.put("expiresIn", renewed.optDouble("expires_in", 3600.0))
      session.put("gotAt", System.currentTimeMillis())
      SecretStore.write(context, SESSION_KEY, session.toString())
      return nextAccess
    }
    // Supabase says this sign-in is over (signed out everywhere, or unused too long): the keyboard lets go of it,
    // and the app gives it a new one the next time it's open while the switch is on.
    if (status == 400 || status == 401 || status == 403) {
      // Unless the app replaced it while this was on its way.
      val now = SecretStore.read(context, SESSION_KEY)
      if (now == saved) SecretStore.write(context, SESSION_KEY, null)
      throw OnlineProblem.SignedOut()
    }
    throw OnlineProblem.NoSignal()
  }

  /** One POST of JSON. Nothing kept on the phone: no cache, and a short wait, since a keyboard that hangs is worse
   * than one that says to try again. */
  private fun post(url: String, headers: Map<String, String>, body: String): Pair<Int, String> {
    val connection = try {
      URL(url).openConnection() as HttpURLConnection
    } catch (e: Exception) {
      throw OnlineProblem.NoSignal()
    }
    try {
      connection.requestMethod = "POST"
      connection.connectTimeout = 8000
      connection.readTimeout = 12000
      connection.useCaches = false
      connection.doOutput = true
      connection.setRequestProperty("content-type", "application/json")
      headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
      val status = connection.responseCode
      val stream = if (status in 200..299) connection.inputStream else connection.errorStream
      val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
      return status to text
    } catch (e: IOException) {
      throw OnlineProblem.NoSignal()
    } finally {
      connection.disconnect()
    }
  }
}
