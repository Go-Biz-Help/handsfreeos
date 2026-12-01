package expo.modules.hfoskeyboard

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * The copy of templates and links the app keeps for the keyboard: core's `KeyboardData` (packages/core/src/keyboard),
 * version 1, written by modules/hfos-shared under the key "keyboard". Everything is worked out by the app; the
 * keyboard only joins a template's parts.
 */

/** Must match core's KEYBOARD_DATA_VERSION. */
const val KEYBOARD_DATA_VERSION = 1

/** modules/hfos-shared's preferences file, and the keys in it. */
private const val SHARED_PREFERENCES = "hfos_shared"
private const val DATA_KEY = "keyboard"
/** The person's choices on the app's Phone keyboard screen: core's `KeyboardPrefs`, written by the app. */
private const val PREFS_KEY = "keyboard-prefs"
/** The keyboard's own: the business it's on, which stays until the person picks another on the keyboard. */
private const val PICK_KEY = "keyboard-pick"
/** The keyboard's own: the button along the bottom last used (templates, calendars, forms, links), to open on it. */
private const val TAB_KEY = "keyboard-tab"
/** The keyboard's own: the emoji used lately, newest first, one a line. They stay on this phone. */
private const val EMOJI_KEY = "keyboard-emoji"
/** Core's KEYBOARD_EMOJI_RECENT. */
private const val EMOJI_RECENT = 32

/** A part of a template: words, or a first name to ask for (with its fallback and an upper or lower filter). */
data class KbPart(val text: String?, val fallback: String, val transform: String?)

data class KbTemplate(
  val id: String,
  val name: String,
  val folder: String?,
  val channel: String,
  val parts: List<KbPart>,
  val asks: Boolean,
  val preview: String,
  val note: String?,
  /** What types it from the letters after a slash ("thanks" for /thanks), worked out by the app from its name. */
  val shortcut: String?,
  /** Its name as plain lower-case words: the start of any of them after a slash offers it on the bar. */
  val match: String,
) {
  /** The words to type, with `name` in place of each first name (or the fallback when it's blank). */
  fun fill(name: String): String = parts.joinToString("") { part ->
    part.text ?: run {
      val value = name.trim().ifEmpty { part.fallback }
      when (part.transform) {
        "upper" -> value.uppercase()
        "lower" -> value.lowercase()
        else -> value
      }
    }
  }
}

data class KbLink(val kind: String, val name: String, val detail: String, val url: String)

/**
 * A group of emoji as the app sends it (core's KEYBOARD_EMOJI): `list` is one emoji a line, the emoji, a space, then
 * the lower-case words its search finds it by. It's split only when the emoji open.
 */
data class KbEmojiGroup(val id: String, val name: String, val icon: String, val list: String)

data class KbBusiness(val id: String, val name: String, val templates: List<KbTemplate>, val links: List<KbLink>)

/**
 * A chip the app names: a rewrite ("Friendlier") or a language to translate into ("Spanish"). The id is what travels
 * to HandsFreeOS.
 */
data class KbChoice(val id: String, val shown: String)

/** The words the app sent, with the keyboard's own for anything missing. */
class KbWords(private val json: JSONObject?) {
  fun get(key: String, fallback: String): String = json?.str(key) ?: fallback
  fun kind(kind: String, fallback: String): String = json?.optJSONObject("kinds")?.str(kind) ?: fallback

  /** A list of chips: `rewrites` (named by `label`) or `languages` (by `name`). */
  fun choices(key: String, fallback: List<KbChoice>): List<KbChoice> {
    val sent = json?.optJSONArray(key) ?: return fallback
    val out = ArrayList<KbChoice>(sent.length())
    for (i in 0 until sent.length()) {
      val o = sent.optJSONObject(i) ?: continue
      val id = o.str("id") ?: continue
      out.add(KbChoice(id, o.str("label") ?: o.str("name") ?: id))
    }
    return out.ifEmpty { fallback }
  }
}

/** Where the keyboard opens, and whether its keys click and buzz. The defaults are core's KEYBOARD_PREFS_DEFAULT. */
data class KbPrefs(val opensOnLetters: Boolean = false, val sounds: Boolean = false, val buzz: Boolean = true)

sealed class KbLoad {
  /** Nothing yet: nobody has signed in to the app on this phone, or they signed out. */
  object Missing : KbLoad()
  /** Written by a newer app than this keyboard knows (they'll match again once the app updates itself). */
  object Newer : KbLoad()
  data class Ready(
    val current: String?,
    val businesses: List<KbBusiness>,
    val words: KbWords,
    /** The emoji behind the smiley key. A copy written before app 1.0.2 has none. */
    val emoji: List<KbEmojiGroup>,
  ) : KbLoad()
}

/** org.json reads a JSON null as the word "null"; this reads it as null, and an empty string too. */
internal fun JSONObject.str(key: String): String? =
  if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

private fun <T> JSONArray?.list(read: (JSONObject) -> T?): List<T> {
  if (this == null) return emptyList()
  val out = ArrayList<T>(length())
  for (i in 0 until length()) optJSONObject(i)?.let(read)?.let(out::add)
  return out
}

object KeyboardStore {
  private fun prefs(context: Context) = context.getSharedPreferences(SHARED_PREFERENCES, Context.MODE_PRIVATE)

  fun load(context: Context): KbLoad {
    val raw = prefs(context).getString(DATA_KEY, null) ?: return KbLoad.Missing
    return try {
      val root = JSONObject(raw)
      val version = root.optInt("v", 0)
      if (version > KEYBOARD_DATA_VERSION) return KbLoad.Newer
      if (version != KEYBOARD_DATA_VERSION) return KbLoad.Missing
      KbLoad.Ready(
        current = root.str("current"),
        businesses = root.optJSONArray("businesses").list { business(it) },
        words = KbWords(root.optJSONObject("words")),
        emoji = root.optJSONArray("emoji").list { emojiGroup(it) },
      )
    } catch (e: Exception) {
      KbLoad.Missing
    }
  }

  private fun business(o: JSONObject): KbBusiness? {
    val id = o.str("id") ?: return null
    return KbBusiness(
      id = id,
      name = o.str("name") ?: "",
      templates = o.optJSONArray("templates").list { template(it) },
      links = o.optJSONArray("links").list { link(it) },
    )
  }

  private fun template(o: JSONObject): KbTemplate? {
    val id = o.str("id") ?: return null
    val parts = o.optJSONArray("parts").list { p ->
      if (p.has("text")) KbPart(p.optString("text"), "", null)
      else KbPart(null, p.str("fallback") ?: "there", p.str("transform"))
    }
    return KbTemplate(
      id = id,
      name = o.str("name") ?: "",
      folder = o.str("folder"),
      channel = o.str("channel") ?: "sms",
      parts = parts,
      asks = parts.any { it.text == null },
      preview = o.str("preview") ?: "",
      note = o.str("note"),
      shortcut = o.str("shortcut"),
      match = o.str("match") ?: "",
    )
  }

  private fun emojiGroup(o: JSONObject): KbEmojiGroup? {
    val id = o.str("id") ?: return null
    val list = o.str("list") ?: return null
    return KbEmojiGroup(id, o.str("name") ?: id, o.str("icon") ?: "", list)
  }

  private fun link(o: JSONObject): KbLink? {
    val url = o.str("url") ?: return null
    return KbLink(o.str("kind") ?: "", o.str("name") ?: url, o.str("detail") ?: "", url)
  }

  /** The person's choices, or the defaults for any the app hasn't saved. */
  fun choices(context: Context): KbPrefs {
    val raw = prefs(context).getString(PREFS_KEY, null) ?: return KbPrefs()
    return try {
      val saved = JSONObject(raw)
      KbPrefs(
        opensOnLetters = saved.str("opensOn") == "letters",
        sounds = saved.optBoolean("sounds", false),
        buzz = saved.optBoolean("buzz", true),
      )
    } catch (e: Exception) {
      KbPrefs()
    }
  }

  /**
   * The business to show: the keyboard's own, which stays put until the person picks another on the keyboard (the
   * owner's pick, 1 December 2026), wherever the app goes. The first time, and when that business is no longer on
   * this phone, it's the one the app has open, and the keyboard stays on that.
   */
  fun businessToShow(context: Context, data: KbLoad.Ready): KbBusiness? {
    val saved = prefs(context).getString(PICK_KEY, null)
    // 1.0.1 saved "<business>|<the app's business then>", and the pick lasted only while the app stayed there.
    val old = saved?.split("|")?.takeIf { it.size == 2 }
    val picked = if (old != null) old[0].takeIf { old[1] == (data.current ?: "") } else saved
    val shown = data.businesses.firstOrNull { it.id == picked }
      ?: data.businesses.firstOrNull { it.id == data.current }
      ?: data.businesses.firstOrNull()
    if (shown != null && shown.id != saved) pick(context, shown.id)
    return shown
  }

  fun pick(context: Context, businessId: String) {
    prefs(context).edit().putString(PICK_KEY, businessId).apply()
  }

  fun tab(context: Context): String? = prefs(context).getString(TAB_KEY, null)

  fun saveTab(context: Context, tab: String) {
    prefs(context).edit().putString(TAB_KEY, tab).apply()
  }

  /** The emoji used lately, newest first. */
  fun emojiUsed(context: Context): List<String> =
    prefs(context).getString(EMOJI_KEY, null)?.split('\n')?.filter { it.isNotEmpty() }?.take(EMOJI_RECENT).orEmpty()

  /** `emoji` was just typed: it leads the ones used lately. Returns them as saved. */
  fun useEmoji(context: Context, emoji: String): List<String> {
    val used = (listOf(emoji) + emojiUsed(context).filter { it != emoji }).take(EMOJI_RECENT)
    prefs(context).edit().putString(EMOJI_KEY, used.joinToString("\n")).apply()
    return used
  }
}
