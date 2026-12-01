package expo.modules.hfoskeyboard

import android.annotation.SuppressLint
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.StateListDrawable
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import kotlin.math.abs

/** What the board asks of the keyboard service. */
interface BoardHost {
  fun type(text: String)
  fun deleteBackward()
  /** Takes out that many characters (UTF-16 units) before the cursor at once. */
  fun deleteBefore(count: Int)
  fun enter()
  /** Up to `count` characters before the cursor. */
  fun before(count: Int): String
  /** Moves the cursor one character, left or right. False when it's already at that end of the text. */
  fun moveCursor(left: Boolean): Boolean
  /** Whether the field wants a capital here: the start of a sentence, a name field. */
  fun wantsCapital(): Boolean
  fun nextKeyboard()
  fun pickKeyboard()
  fun enterLabel(): String
}

/**
 * The words only the keyboard says: before the app has written its copy, or when that copy is newer than this
 * keyboard. Everything else comes from the app (core's KEYBOARD_PANEL_WORDS).
 */
private object Own {
  const val templates = "Templates"
  const val calendars = "Calendars"
  const val forms = "Forms"
  const val links = "Links"
  const val all = "All"
  const val letters = "ABC"
  const val toLetters = "Letters"
  const val toContent = "Templates and links"
  const val search = "Search templates and links"
  const val searchHint = "Type to find a template or link."
  const val noMatches = "Nothing matches that."
  const val cancel = "Cancel"
  const val done = "Done"
  const val missing = "Open HandsFreeOS and sign in to see your templates and links here."
  const val newer = "Update HandsFreeOS from the Play Store to see your templates and links here."
  const val noTemplates = "No templates yet."
  const val noBooking = "No booking pages yet."
  const val noForms = "No live forms yet."
  const val noLinks = "No links yet."
  const val askName = "Their first name"
  const val asksName = "Asks for their first name"
  const val add = "Add"
  const val skip = "Skip"
  const val email = "Email"
  const val switchBusiness = "Business"
  const val paste = "Paste"
  const val pasteNothing = "Nothing copied yet. Copy some words, then tap Paste."
  const val space = "HandsFreeOS"
  const val searchAll = "Search everything"
  const val searchAllHint = "Type to find a template, a link, a customer, an invoice or anything else."
  const val searching = "Searching…"
  const val searchNoSignal = "Couldn’t search just now. Check your signal, then keep typing to try again."
  const val searchSignedOut = "Open HandsFreeOS once so the keyboard can search again."
  const val pickDetail = "Tap what to type"
  const val gettingLink = "Getting the link…"
  const val linkFailed = "Couldn’t get that link just now. Check your signal and tap it again."
  const val back = "Back"
  const val ask = "Ask HandsFreeOS"
  const val askHint = "Ask a question, or say what to write. Then tap Ask."
  const val askGo = "Ask"
  const val askThinking = "Thinking…"
  const val askStop = "Stop"
  const val askInsert = "Insert"
  const val askAgain = "Try again"
  const val askFollowUp = "Ask a follow-up"
  const val askUseCopied = "Use what I copied"
  const val askUsingCopied = "Using what you copied"
  const val askNothingCopied = "Nothing copied yet. Copy some words, then tap Use what I copied."
  const val askNoSignal = "Couldn’t ask just now. Check your signal and try again."
  const val askSignedOut = "Open HandsFreeOS once so the keyboard can ask again."
  const val askCancelled = "Cancelled. Nothing was changed."
  const val askDone = "Done."
  const val askWorking = "Working on it…"
  const val rewriting = "Rewriting…"
  const val rewriteNothing = "Type what to rewrite first, or tap Use what I copied."
  const val emoji = "Emoji"
  const val emojiSearch = "Search emoji"
  const val emojiNone = "No emoji for that. Try another word."
  const val emojiRecent = "Used lately"
  val rewrites = listOf(
    KbChoice("friendlier", "Friendlier"),
    KbChoice("shorter", "Shorter"),
    KbChoice("professional", "More professional"),
    KbChoice("spelling", "Fix spelling"),
    KbChoice("translate", "Translate"),
  )
  val languages = listOf(
    KbChoice("es", "Spanish"),
    KbChoice("en", "English"),
    KbChoice("fr", "French"),
    KbChoice("pt", "Portuguese"),
    KbChoice("zh", "Chinese"),
    KbChoice("vi", "Vietnamese"),
    KbChoice("ko", "Korean"),
    KbChoice("tl", "Tagalog"),
  )
}

private enum class Layer { LETTERS, NUMBERS, SYMBOLS }
private enum class Shift { OFF, ONCE, LOCK }

/**
 * What's below the bar: the templates and links (where it opens), the letters, search, the businesses, Ask
 * HandsFreeOS, or the emoji.
 */
private enum class Mode { CONTENT, KEYS, SEARCH, BUSINESSES, ASK, EMOJI }

/** One emoji, and the lower-case words its search finds it by. */
private class Emoji(val emoji: String, val words: List<String>)

/** A group of emoji, split from the app's copy when the emoji open. */
private class EmojiGroup(val id: String, val name: String, val icon: String, val emoji: List<Emoji>)

/** Ask HandsFreeOS: a question being typed, its answer on the way, or the answer showing. */
private enum class AskStage { TYPING, THINKING, ANSWER }

/** A card under an answer, and how its Confirm or Cancel went. */
private class AskCard(val card: KbAskCard) {
  /** Confirm or Cancel was tapped, and HandsFreeOS hasn't answered yet. */
  var working = false
  /** The sentence in place of its buttons once it's answered. */
  var outcome: String? = null
}

/** What Try again asks again. */
private sealed class AskAction {
  class Question(val text: String, val copied: String?) : AskAction()
  class Rewrite(val text: String, val how: String, val language: String?, val keepsCards: Boolean) : AskAction()
}

/** The buttons along the bottom of the templates and links; `key` is what KeyboardStore remembers. */
private enum class Tab(val key: String) {
  TEMPLATES("templates"),
  CALENDARS("calendars"),
  FORMS("forms"),
  LINKS("links"),
}

/** The brand's colours (apps/mobile/src/theme/tokens.ts), for a keyboard: the brand blue bar, a grey tray, keys and
 * cards a step off it. */
private class Palette(dark: Boolean) {
  val bar = if (dark) 0xFF1D4FAE.toInt() else 0xFF2D69D8.toInt()
  val field = if (dark) 0x24FFFFFF else 0x33FFFFFF
  val onBar = 0xFFFFFFFF.toInt()
  val onBar2 = 0xD9FFFFFF.toInt()
  val tray = if (dark) 0xFF15191F.toInt() else 0xFFE3E6EB.toInt()
  val key = if (dark) 0xFF2C3139.toInt() else 0xFFFFFFFF.toInt()
  val keyDown = if (dark) 0xFF3A4049.toInt() else 0xFFD2D6DD.toInt()
  val special = if (dark) 0xFF20252E.toInt() else 0xFFC4C9D1.toInt()
  val specialDown = if (dark) 0xFF2C3139.toInt() else 0xFFAEB4BE.toInt()
  val shadow = if (dark) 0x80000000.toInt() else 0x2E000000
  val text = if (dark) 0xFFF2F4F8.toInt() else 0xFF191D25.toInt()
  val text2 = if (dark) 0xFFA0A5AE.toInt() else 0xFF5B616A.toInt()
  val placeholder = 0xFF8A909A.toInt()
  val ink = 0xFF191D25.toInt()
  val accent = 0xFF2D69D8.toInt()
  val onAccent = 0xFFFFFFFF.toInt()
  val accentSoft = if (dark) 0xFF1F2D48.toInt() else 0xFFE9F0FD.toInt()
  val accentText = if (dark) 0xFF7CA4EB.toInt() else 0xFF2D69D8.toInt()
  val warning = if (dark) 0xFFF5C97A.toInt() else 0xFF6B4300.toInt()
  val warningSoft = if (dark) 0xFF2D2210.toInt() else 0xFFFFEDD8.toInt()
  val divider = if (dark) 0xFF2C3139.toInt() else 0xFFD2D6DD.toInt()
}

private val LETTER_ROWS = listOf("qwertyuiop", "asdfghjkl", "zxcvbnm")
private val NUMBER_ROWS = listOf("1234567890", "-/:;()$&@\"", ".,?!'")
private val SYMBOL_ROWS = listOf("[]{}#%^*+=", "_\\|~<>€£¥•", ".,?!'")

/**
 * A search result: a template or a link from the phone's copy, or anything else in the business that HandsFreeOS
 * found (while Search and Ask is on).
 */
private sealed class Hit {
  data class Template(val template: KbTemplate) : Hit()
  data class Link(val link: KbLink) : Hit()
  data class Row(val row: KbSearchRow) : Hit()
}

/**
 * The HandsFreeOS keyboard's views (docs/phone-keyboard.md): the brand blue bar on top (search, Ask HandsFreeOS, and
 * the button that switches between the templates and links and the letters), then the templates and links, the
 * letters, a search, a question and its answer, or the emoji. Plain Android views, no Compose.
 */
@SuppressLint("ClickableViewAccessibility", "SetTextI18n")
class KeyboardBoard(private val context: Context, private val host: BoardHost) {
  private val handler = Handler(Looper.getMainLooper())
  private val density = context.resources.displayMetrics.density
  private var palette = Palette(isDark())
  private var landscape = false

  val root = LinearLayout(context)
  private val top = FrameLayout(context)
  private val body = FrameLayout(context)

  private var data: KbLoad = KbLoad.Missing
  private var business: KbBusiness? = null
  /** The person's choices on the app's Phone keyboard screen: where it opens, and whether keys click and buzz. */
  private var prefs = KbPrefs()
  private var layer = Layer.LETTERS
  private var shift = Shift.OFF
  private var lastShiftTap = 0L
  private var lastSpaceAt = 0L
  private var mode = Mode.KEYS
  private var tab = Tab.TEMPLATES
  /** The template folder picked above the templates; null for all of them. */
  private var folder: String? = null
  private val query = StringBuilder()

  /**
   * Where to ask HandsFreeOS while Search and Ask is on (Settings → Phone keyboard in the app); null while it's
   * off, and then the keyboard never goes online.
   */
  private var online: OnlineConfig? = null
  /** What HandsFreeOS found for the words in the search box. Shown, and gone when the keyboard closes. */
  private var found: List<KbSearchRow> = emptyList()
  private var searching = false
  /** Why HandsFreeOS found nothing: its own words, no signal, or the keyboard's sign-in ended. */
  private var searchNote: String? = null
  /** The result whose details are showing, to pick what to type. */
  private var picked: KbSearchRow? = null
  /** The detail whose link is on its way, by its label. */
  private var fetching: String? = null
  /** Each goes up when a search or a link is no longer wanted, so a late answer to it is dropped. */
  private var searchTurn = 0
  private var linkTurn = 0
  private val askSearch = Runnable { searchEverything() }

  // Ask HandsFreeOS (docs/phone-keyboard.md, "Ask HandsFreeOS"). All of it is gone when the keyboard closes.
  private var askStage = AskStage.TYPING
  /** The words in the Ask box, typed with the keyboard's own letters. */
  private val question = StringBuilder()
  /** The question whose answer is on the way. */
  private var asked = ""
  /** What the Assistant is doing now ("Looking at the customer"), and the line that shows it. */
  private var askStep: String? = null
  private var stepLine: TextView? = null
  /** The answer in plain words: what Insert types. */
  private var askText = ""
  private var askCards: List<AskCard> = emptyList()
  /** Why the last question got no answer, over the letters until the person types again. */
  private var askNote: String? = null
  /** The person tapped Use what I copied: those words go with the next question, or are what a rewrite rewrites. */
  private var usingCopied = false
  /** What was copied, read on that tap and held only until it's sent or the tap is undone. */
  private var copied: String? = null
  /** A rewrite is on its way. */
  private var rewriting = false
  /** Translate was tapped: the chips are the languages. */
  private var pickingLanguage = false
  private var lastAsk: AskAction? = null
  /** The chat this sitting's questions are in, so a follow-up knows what came before. */
  private var askThread: String? = null
  /** The answer on its way, as Stop names it. */
  private var askRun: String? = null
  /** Goes up whenever Ask moves on, so an answer that comes late is never shown. */
  private var askTurn = 0
  /** Answers Stop was tapped on before their id got here: each is stopped the moment it does. */
  private val stopWhenHeard = HashSet<Int>()
  /** Goes up whenever the cards change, so a Confirm's outcome redraws only the cards it belongs to. */
  private var cardsTurn = 0
  /** Where Ask was opened from, to go back there. */
  private var askCameFrom = Mode.CONTENT
  /** The answer's scroller, so a card's Confirm doesn't jump the list back to its top. */
  private var answerScroll: ScrollView? = null

  // Template shortcuts (docs/phone-keyboard.md, "Template shortcuts").
  /** The templates the bar offers for the "/tha" just typed in the app; none while no shortcut is being typed. */
  private var offered: List<KbTemplate> = emptyList()
  /** The letters after the slash that `offered` is for, lower-case; null while no shortcut is being typed. */
  private var shortcut: String? = null
  /** A shortcut a space just swapped for its template (what was typed, what went in): the next delete undoes it. */
  private var swapped: Pair<String, String>? = null

  // Emoji (docs/phone-keyboard.md, "Emoji"). The list comes with the app's copy; the ones used lately stay on this
  // phone (KeyboardStore).
  private var emojiGroups: List<EmojiGroup> = emptyList()
  /** The group showing: `RECENT` for the ones used lately. */
  private var emojiGroup = ""
  /** The letters are up, typing into the Search emoji box. */
  private var emojiSearching = false
  private val emojiQuery = StringBuilder()
  /**
   * The ones used lately as the grid shows them. It keeps its order while it's showing, so no emoji moves from
   * under a finger; `usedEmoji` is the order as it's saved.
   */
  private var recentEmoji: List<String> = emptyList()
  private var usedEmoji: List<String> = emptyList()

  /** A template waiting for a first name, and what's been typed for it so far. */
  private var asking: KbTemplate? = null
  private val name = StringBuilder()
  private var note: String? = null
  private val hideNote = Runnable {
    note = null
    drawBody()
  }

  private val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager

  /** Something was copied (or the copy was cleared) while the keyboard is up: the bar's Paste button follows. */
  private val copiedChanged = ClipboardManager.OnPrimaryClipChangedListener {
    if (asking == null && mode != Mode.SEARCH) drawTop()
    // Use what I copied is offered only while words are copied.
    if (mode == Mode.ASK && askStage == AskStage.TYPING) drawStrip()
  }

  private val letterKeys = ArrayList<Pair<TextView, Char>>()
  private var shiftKey: TextView? = null
  private var repeating: Runnable? = null

  init {
    root.orientation = LinearLayout.VERTICAL
    root.addView(top, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(TOP)))
    root.addView(body, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(BODY)))
    // Clear of the navigation bar where the system draws the keyboard behind it (Android 15's edge to edge).
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      root.setOnApplyWindowInsetsListener { view, insets ->
        val bottom = insets.getInsets(WindowInsets.Type.navigationBars()).bottom
        view.setPadding(0, 0, 0, bottom)
        insets
      }
    }
  }

  // ---------- opening and closing ----------

  /** Up, between `open` and `close`. */
  var isOpen = false
    private set

  /**
   * The same field again while the keyboard is up (the app restarted its input, as some do after every send): what's
   * showing stays, a search or an answer included. Only the capital is worked out again.
   */
  fun sameField() {
    autoCapital()
    shortcutChanged()
  }

  /** The cursor moved in the field: the bar follows a template shortcut being typed there. */
  fun cursorMoved() {
    if (isOpen) shortcutChanged()
  }

  fun open(loaded: KbLoad, shown: KbBusiness?, choices: KbPrefs, goesOnline: OnlineConfig?) {
    isOpen = true
    prefs = choices
    online = goesOnline
    palette = Palette(isDark())
    landscape = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    top.layoutParams = top.layoutParams.apply { height = dp(if (landscape) TOP_LANDSCAPE else TOP) }
    body.layoutParams = body.layoutParams.apply { height = dp(if (landscape) BODY_LANDSCAPE else BODY) }
    data = loaded
    business = shown
    layer = Layer.LETTERS
    asking = null
    name.setLength(0)
    clearSearch()
    clearAsk(stopping = false)
    clearEmoji()
    // The emoji are split again from this copy when they next open.
    emojiGroups = emptyList()
    swapped = null
    folder = null
    note = null
    handler.removeCallbacks(hideNote)
    // The templates and links first, like a GIF keyboard, unless the person chose the letters (Settings → Phone
    // keyboard → Opens on). With nothing to show (nobody signed in) it opens on the letters too, so it types straight
    // away; the button at the top right says why the rest is missing.
    if (loaded is KbLoad.Ready && shown != null) {
      tab = startTab()
      mode = if (choices.opensOnLetters) Mode.KEYS else Mode.CONTENT
    } else {
      mode = Mode.KEYS
    }
    shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
    root.setBackgroundColor(palette.tray)
    clipboard?.removePrimaryClipChangedListener(copiedChanged)
    clipboard?.addPrimaryClipChangedListener(copiedChanged)
    readShortcut()
    drawTop()
    drawBody()
  }

  fun close() {
    isOpen = false
    stopRepeat()
    clipboard?.removePrimaryClipChangedListener(copiedChanged)
    handler.removeCallbacks(hideNote)
    asking = null
    name.setLength(0)
    swapped = null
    clearSearch()
    clearEmoji()
    // An answer still on its way isn't stopped: it's in the app's Assistant when the person gets there.
    clearAsk(stopping = false)
  }

  private val words: KbWords?
    get() = (data as? KbLoad.Ready)?.words

  private fun word(key: String, fallback: String) = words?.get(key, fallback) ?: fallback

  private fun redraw() {
    drawTop()
    drawBody()
  }

  // ---------- what's below the bar ----------

  /** Where it opens: the tab last used, unless that one is empty and another isn't. */
  private fun startTab(): Tab {
    val saved = Tab.entries.firstOrNull { it.key == KeyboardStore.tab(context) } ?: Tab.TEMPLATES
    if (!isEmpty(saved)) return saved
    return Tab.entries.firstOrNull { !isEmpty(it) } ?: saved
  }

  private fun isEmpty(t: Tab): Boolean =
    if (t == Tab.TEMPLATES) business?.templates.isNullOrEmpty() else linksFor(t).isEmpty()

  /** Booking pages under Calendars, forms (and surveys and quizzes) under Forms, the review link and website under Links. */
  private fun linksFor(t: Tab): List<KbLink> {
    val all = business?.links.orEmpty()
    return when (t) {
      Tab.TEMPLATES -> emptyList()
      Tab.CALENDARS -> all.filter { it.kind == "booking" }
      Tab.FORMS -> all.filter { it.kind == "form" }
      Tab.LINKS -> all.filter { it.kind != "booking" && it.kind != "form" }
    }
  }

  /** The template folders, A to Z, for the chips above the templates. */
  private fun folders(): List<String> =
    business?.templates.orEmpty().mapNotNull { it.folder }.distinct().sortedWith(String.CASE_INSENSITIVE_ORDER)

  private fun showTab(next: Tab) {
    tab = next
    mode = Mode.CONTENT
    KeyboardStore.saveTab(context, next.key)
    redraw()
  }

  private fun showKeys() {
    clearSearch()
    clearAsk(stopping = true)
    clearEmoji()
    mode = Mode.KEYS
    layer = Layer.LETTERS
    shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
    readShortcut()
    redraw()
  }

  private fun showContent() {
    swapped = null
    mode = Mode.CONTENT
    redraw()
  }

  private fun startSearch() {
    if (data !is KbLoad.Ready || business == null) {
      showContent()
      return
    }
    clearSearch()
    swapped = null
    layer = Layer.LETTERS
    shift = Shift.OFF
    mode = Mode.SEARCH
    redraw()
  }

  private fun cancelSearch() {
    clearSearch()
    mode = Mode.CONTENT
    redraw()
  }

  /** Nothing of a search is kept: not the words, not what HandsFreeOS found, and no answer still on its way. */
  private fun clearSearch() {
    handler.removeCallbacks(askSearch)
    searchTurn++
    linkTurn++
    query.setLength(0)
    found = emptyList()
    searchNote = null
    searching = false
    picked = null
    fetching = null
  }

  /** Templates and links with every word typed in them, those named that way first. Case and accents don't matter. */
  private fun results(): List<Hit> {
    val wanted = fold(query.toString()).split(' ').filter { it.isNotEmpty() }
    val current = business
    if (wanted.isEmpty() || current == null) return emptyList()
    fun has(text: String): Boolean {
      val folded = fold(text)
      return wanted.all { folded.contains(it) }
    }
    val named = ArrayList<Hit>()
    val rest = ArrayList<Hit>()
    for (t in current.templates) {
      if (has(t.name)) named.add(Hit.Template(t))
      else if (has("${t.name} ${t.folder ?: ""} ${t.preview}")) rest.add(Hit.Template(t))
    }
    for (l in current.links) {
      if (has(l.name)) named.add(Hit.Link(l))
      else if (has("${l.name} ${l.detail} ${l.url}")) rest.add(Hit.Link(l))
    }
    return (named + rest).take(30)
  }

  private fun fold(text: String): String =
    java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFD)
      .replace(Regex("\\p{Mn}+"), "")
      .lowercase()

  // ---------- search everything ----------

  /**
   * The words in the search box changed. While Search and Ask is on, ask HandsFreeOS for them once the typing
   * pauses, so a word is one search and not one for every letter. Only these words are sent, and only now.
   */
  private fun queryChanged() {
    handler.removeCallbacks(askSearch)
    searchTurn++
    searchNote = null
    if (online == null || business == null || mode != Mode.SEARCH || query.toString().trim().length < 2) {
      found = emptyList()
      searching = false
      return
    }
    searching = true
    handler.postDelayed(askSearch, 350)
  }

  private fun searchEverything() {
    val config = online ?: return
    val current = business ?: return
    val wanted = query.toString().trim()
    val turn = searchTurn
    KeyboardOnline.run({ KeyboardOnline.search(context, config, current.id, wanted) }) { answer, problem ->
      if (turn == searchTurn) {
        searching = false
        found = answer?.rows.orEmpty()
        searchNote = when {
          answer == null -> reason(problem, word("searchNoSignal", Own.searchNoSignal))
          answer.rows.isEmpty() -> answer.note
          else -> null
        }
        drawStrip()
      }
    }
  }

  /** Why HandsFreeOS didn't answer: its own words when it refused, where to go when the keyboard's sign-in ended. */
  private fun reason(problem: OnlineProblem?, fallback: String, signedOut: String? = null): String = when (problem) {
    is OnlineProblem.Refused -> problem.words
    is OnlineProblem.SignedOut -> signedOut ?: word("searchSignedOut", Own.searchSignedOut)
    else -> fallback
  }

  /** A result HandsFreeOS found: show its details, to pick what to type. */
  private fun openRow(row: KbSearchRow) {
    linkTurn++
    fetching = null
    picked = row
    redraw()
  }

  /** Back to the results. */
  private fun closePicked() {
    linkTurn++
    fetching = null
    picked = null
    redraw()
  }

  /**
   * One detail of a result goes in: a phone number, an address, a link. The details stay up, so a second one can
   * follow it. A customer's own pay link is asked for on this tap, as Copy link asks in the app.
   */
  private fun useDetail(detail: KbDetail) {
    if (detail.value != null) {
      typeSpaced(detail.value)
      return
    }
    val config = online ?: return
    if (detail.path != null) {
      typeSpaced(config.web + detail.path)
      return
    }
    val current = business ?: return
    val kind = detail.linkKind ?: return
    val id = detail.linkId ?: return
    if (fetching != null) return
    fetching = detail.label
    val turn = ++linkTurn
    drawBody()
    KeyboardOnline.run({ KeyboardOnline.moneyLink(context, config, current.id, kind, id) }) { url, problem ->
      if (turn == linkTurn) {
        fetching = null
        if (url != null) {
          typeSpaced(url)
          drawBody()
        } else {
          say(reason(problem, word("linkFailed", Own.linkFailed)))
        }
      }
    }
  }

  /** With a space before it when it follows a word, as a link goes in. */
  private fun typeSpaced(text: String) {
    val before = host.before(1)
    host.type(if (before.isNotEmpty() && !before[0].isWhitespace()) " $text" else text)
  }

  /** What the search box says it searches: everything once the person turned that on, else what's on this phone. */
  private fun searchLabel(): String =
    if (online != null) word("searchAll", Own.searchAll) else word("search", Own.search)

  // ---------- the bar on top ----------

  private fun drawTop() {
    top.removeAllViews()
    top.setBackgroundColor(palette.bar)
    val row = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      val v = if (landscape) dp(5) else dp(8)
      setPadding(dp(8), v, dp(8), v)
    }
    top.addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    when {
      asking != null -> {
        // A template's first name: typed with the letters below.
        val box = whiteBox()
        box.addView(TextView(context).apply {
          text = word("askName", Own.askName)
          textSize = 12f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(palette.accent)
          setSingleLine()
          setPadding(0, 0, dp(8), 0)
        })
        box.addView(TextView(context).apply {
          text = name.toString()
          textSize = 16f
          setTextColor(palette.ink)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.START
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
          weight = 0f
        })
        box.addView(caret())
        row.addView(box, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(barButton(word("skip", Own.skip), filled = false) { finishAsking(skip = true) })
        row.addView(barButton(word("add", Own.add), filled = true) { finishAsking(skip = false) })
      }
      picked != null -> {
        // A result's details: back to the results, what the result is, and the letters.
        val shown = picked
        row.addView(LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(2), 0, dp(8), 0)
          contentDescription = word("back", Own.back)
          addView(icon(R.drawable.hfos_kb_back, palette.onBar, 18), LinearLayout.LayoutParams(dp(18), dp(18)))
          addView(TextView(context).apply {
            text = word("back", Own.back)
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(palette.onBar)
            setSingleLine()
          })
          setOnClickListener {
            buzz(it)
            closePicked()
          }
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
        row.addView(LinearLayout(context).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER_VERTICAL
          addView(TextView(context).apply {
            text = shown?.title
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(palette.onBar)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
          })
          addView(TextView(context).apply {
            text = shown?.what
            textSize = 11.5f
            setTextColor(palette.onBar2)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
          })
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(FrameLayout(context).apply {
          contentDescription = word("toLetters", Own.toLetters)
          addView(icon(R.drawable.hfos_kb_keyboard, palette.onBar, 26), FrameLayout.LayoutParams(dp(26), dp(26), Gravity.CENTER))
          setOnClickListener {
            buzz(it)
            showKeys()
          }
        }, LinearLayout.LayoutParams(dp(46), ViewGroup.LayoutParams.MATCH_PARENT).apply { setMargins(dp(8), 0, 0, 0) })
      }
      mode == Mode.ASK -> askBar(row)
      mode == Mode.SEARCH -> {
        val box = whiteBox()
        box.addView(icon(R.drawable.hfos_kb_search, palette.placeholder, 18), LinearLayout.LayoutParams(dp(18), dp(18))
          .apply { setMargins(0, 0, dp(8), 0) })
        if (query.isEmpty()) {
          box.addView(caret())
          box.addView(TextView(context).apply {
            text = searchLabel()
            textSize = 16f
            setTextColor(palette.placeholder)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
          })
        } else {
          box.addView(TextView(context).apply {
            text = query.toString()
            textSize = 16f
            setTextColor(palette.ink)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.START
          })
          box.addView(caret())
        }
        row.addView(box, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(barButton(word("cancel", Own.cancel), filled = false) { cancelSearch() })
      }
      mode == Mode.EMOJI -> emojiBar(row)
      // A shortcut is being typed on the letters ("/tha"): the templates it could be.
      mode == Mode.KEYS && offered.isNotEmpty() -> shortcutBar(row)
      else -> {
        val ready = data as? KbLoad.Ready
        val current = business
        if (ready != null && ready.businesses.size > 1 && current != null) {
          val on = mode == Mode.BUSINESSES
          val pill = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(9), 0, dp(6), 0)
            background = rounded(if (on) palette.onBar else palette.field, 11f)
            contentDescription = "${word("switchBusiness", Own.switchBusiness)}: ${current.name}"
            addView(TextView(context).apply {
              text = initials(current.name)
              textSize = 13f
              typeface = Typeface.DEFAULT_BOLD
              setTextColor(if (on) palette.accent else palette.onBar)
            })
            addView(icon(R.drawable.hfos_kb_chevron, if (on) palette.accent else palette.onBar, 14), LinearLayout.LayoutParams(dp(14), dp(14)))
            setOnClickListener {
              buzz(it)
              mode = if (mode == Mode.BUSINESSES) Mode.CONTENT else Mode.BUSINESSES
              redraw()
            }
          }
          row.addView(pill, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT)
            .apply { setMargins(0, 0, dp(8), 0) })
        }
        val field = LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(11), 0, dp(11), 0)
          background = rounded(palette.field, 11f)
          contentDescription = searchLabel()
          addView(icon(R.drawable.hfos_kb_search, palette.onBar2, 18), LinearLayout.LayoutParams(dp(18), dp(18))
            .apply { setMargins(0, 0, dp(8), 0) })
          addView(TextView(context).apply {
            text = searchLabel()
            textSize = 16f
            setTextColor(palette.onBar2)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
          })
          setOnClickListener {
            buzz(it)
            startSearch()
          }
        }
        row.addView(field, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        // Ask HandsFreeOS, once the keyboard may go online (Settings → Phone keyboard in the app).
        if (canAsk()) {
          val ask = FrameLayout(context).apply {
            contentDescription = word("ask", Own.ask)
            addView(icon(R.drawable.hfos_kb_ask, palette.onBar, 22), FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER))
            setOnClickListener {
              buzz(it)
              startAsk()
            }
          }
          row.addView(ask, LinearLayout.LayoutParams(dp(40), ViewGroup.LayoutParams.MATCH_PARENT).apply {
            setMargins(dp(4), 0, 0, 0)
          })
        }
        // Paste, while there are words copied: it types them where the cursor is.
        if (hasCopiedText()) {
          val paste = FrameLayout(context).apply {
            contentDescription = word("paste", Own.paste)
            addView(
              icon(R.drawable.hfos_kb_paste, palette.onBar, 22),
              FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER),
            )
            setOnClickListener {
              buzz(it)
              paste()
            }
          }
          row.addView(paste, LinearLayout.LayoutParams(dp(40), ViewGroup.LayoutParams.MATCH_PARENT).apply {
            setMargins(dp(4), 0, 0, 0)
          })
        }
        // The button at the top right: the letters from the templates and links, and back.
        val toLetters = mode != Mode.KEYS
        val swap = FrameLayout(context).apply {
          contentDescription = if (toLetters) word("toLetters", Own.toLetters) else word("toContent", Own.toContent)
          val image = if (toLetters) icon(R.drawable.hfos_kb_keyboard, palette.onBar, 26)
          else ImageView(context).apply {
            setImageResource(R.drawable.hfos_kb_mark)
            scaleType = ImageView.ScaleType.FIT_CENTER
          }
          addView(image, FrameLayout.LayoutParams(dp(if (toLetters) 26 else 25), dp(if (toLetters) 26 else 25), Gravity.CENTER))
          setOnClickListener {
            buzz(it)
            if (toLetters) showKeys() else showContent()
          }
        }
        row.addView(swap, LinearLayout.LayoutParams(dp(46), ViewGroup.LayoutParams.MATCH_PARENT).apply {
          setMargins(dp(8), 0, 0, 0)
        })
      }
    }
  }

  /**
   * Whether anything that reads as words is copied. This asks only what kind of thing it is: the words themselves
   * are read when Paste is tapped, and never kept.
   */
  private fun hasCopiedText(): Boolean = try {
    val description = clipboard?.primaryClipDescription
    description != null && (
      description.hasMimeType(ClipDescription.MIMETYPE_TEXT_PLAIN) ||
        description.hasMimeType(ClipDescription.MIMETYPE_TEXT_HTML)
      )
  } catch (e: Exception) {
    false
  }

  private fun paste() {
    val copied = try {
      clipboard?.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()
    } catch (e: Exception) {
      null
    }
    if (copied.isNullOrEmpty()) {
      say(word("pasteNothing", Own.pasteNothing))
      return
    }
    swapped = null
    host.type(copied)
    autoCapital()
    shortcutChanged()
  }

  /** A line over the keys for a few seconds: what's left to fill in a template, or why nothing was pasted. */
  private fun say(text: String?) {
    note = text
    handler.removeCallbacks(hideNote)
    if (text != null) handler.postDelayed(hideNote, 6000)
    drawBody()
  }

  private fun whiteBox() = LinearLayout(context).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(12), 0, dp(12), 0)
    background = rounded(0xFFFFFFFF.toInt(), 11f)
  }

  private fun caret() = View(context).apply {
    background = rounded(palette.accent, 1f)
    layoutParams = LinearLayout.LayoutParams(dp(2), dp(20)).apply { setMargins(dp(1), 0, dp(1), 0) }
  }

  private fun barButton(label: String, filled: Boolean, press: () -> Unit): TextView = TextView(context).apply {
    text = label
    textSize = 15f
    typeface = Typeface.DEFAULT_BOLD
    gravity = Gravity.CENTER
    setSingleLine()
    setTextColor(if (filled) palette.accent else palette.onBar)
    background = if (filled) rounded(0xFFFFFFFF.toInt(), 11f) else null
    setPadding(dp(11), 0, dp(11), 0)
    layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT)
      .apply { setMargins(dp(8), 0, 0, 0) }
    contentDescription = label
    setOnClickListener {
      buzz(it)
      press()
    }
  }

  /** "Lone Star HVAC" → "LS". */
  private fun initials(name: String): String =
    name.split(' ').filter { it.isNotEmpty() }.take(2).map { it.first() }.joinToString("").uppercase().ifEmpty { "•" }

  // ---------- the panel below ----------

  private fun drawBody() {
    body.removeAllViews()
    strip = null
    val row = picked
    val panel = when {
      asking != null -> keys()
      row != null -> details(row)
      mode == Mode.KEYS -> keys()
      mode == Mode.CONTENT -> content()
      mode == Mode.SEARCH -> search()
      mode == Mode.ASK -> askPanel()
      mode == Mode.EMOJI -> emojiPanel()
      else -> businessList()
    }
    body.addView(panel, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    note?.let { shown ->
      // Over the buttons along the bottom, where there are some: under the templates and links, a result's details,
      // an answer, and the emoji.
      val bottomBar = mode == Mode.CONTENT || picked != null || (mode == Mode.ASK && askStage != AskStage.TYPING) ||
        (mode == Mode.EMOJI && !emojiSearching)
      val above = if (asking == null && bottomBar) tabHeight() + dp(6) else dp(6)
      body.addView(TextView(context).apply {
        text = shown
        textSize = 13.5f
        setTextColor(palette.warning)
        maxLines = 4
        ellipsize = TextUtils.TruncateAt.END
        setPadding(dp(12), dp(8), dp(12), dp(8))
        background = rounded(palette.warningSoft, 10f)
        elevation = dp(3).toFloat()
        setOnClickListener { hideNote.run() }
      }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM)
        .apply { setMargins(dp(8), 0, dp(8), above) })
    }
  }

  private fun tabHeight() = dp(if (landscape) 40 else 48)

  private fun columns() = if (landscape) 3 else 2

  // ---------- the templates and links ----------

  private fun content(): View {
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    val list: View = unavailable()?.let { message(it) } ?: if (tab == Tab.TEMPLATES) templates() else links()
    column.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    column.addView(tabBar(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, tabHeight()))
    return column
  }

  private fun tabBar(): View {
    val bar = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(dp(4), 0, dp(4), 0)
    }
    val wrap = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      addView(View(context).apply { setBackgroundColor(palette.divider) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
      addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    }
    bar.addView(globeButton(), LinearLayout.LayoutParams(dp(44), ViewGroup.LayoutParams.MATCH_PARENT))
    for (t in Tab.entries) {
      val on = t == tab
      val color = if (on) palette.accentText else palette.text2
      val label = when (t) {
        Tab.TEMPLATES -> word("templates", Own.templates)
        Tab.CALENDARS -> word("calendars", Own.calendars)
        Tab.FORMS -> word("forms", Own.forms)
        Tab.LINKS -> word("links", Own.links)
      }
      val drawable = when (t) {
        Tab.TEMPLATES -> R.drawable.hfos_kb_templates
        Tab.CALENDARS -> R.drawable.hfos_kb_calendar
        Tab.FORMS -> R.drawable.hfos_kb_forms
        Tab.LINKS -> R.drawable.hfos_kb_links
      }
      bar.addView(LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        contentDescription = label
        isSelected = on
        val size = if (landscape) 18 else 21
        addView(icon(drawable, color, size), LinearLayout.LayoutParams(dp(size), dp(size)))
        addView(TextView(context).apply {
          text = label
          textSize = if (landscape) 9.5f else 10.5f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(color)
          setSingleLine()
          gravity = Gravity.CENTER
        })
        setOnClickListener {
          buzz(it)
          showTab(t)
        }
      }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
    }
    bar.addView(deleteButton(), LinearLayout.LayoutParams(dp(56), ViewGroup.LayoutParams.MATCH_PARENT))
    return wrap
  }

  /** The next keyboard: a tap goes back to the one used before, a long press shows the phone's picker. */
  private fun globeButton(): View = FrameLayout(context).apply {
    contentDescription = "Next keyboard"
    addView(icon(R.drawable.hfos_kb_globe, palette.text2, 22), FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER))
    setOnClickListener { host.nextKeyboard() }
    setOnLongClickListener {
      host.pickKeyboard()
      true
    }
  }

  /** Delete: once on the touch, then again and again while it's held. */
  private fun deleteButton(): View = FrameLayout(context).apply {
    contentDescription = "Delete"
    val face = FrameLayout(context)
    face.addView(icon(R.drawable.hfos_kb_delete, palette.text, 22), FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER))
    addView(face, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT).apply {
      setMargins(dp(4), dp(6), dp(4), dp(6))
    })
    setOnClickListener { deleteBackward() }
    setOnTouchListener { view, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          face.background = rounded(palette.keyDown, 8f)
          buzz(view)
          deleteBackward()
          startRepeat { deleteBackward() }
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          face.background = null
          stopRepeat()
        }
      }
      true
    }
  }

  private fun templates(): View {
    val all = business?.templates.orEmpty()
    if (all.isEmpty()) return message(word("noTemplates", Own.noTemplates))
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    val folders = folders()
    if (folders.isNotEmpty()) {
      val chips = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(8), 0, dp(8), 0)
      }
      chips.addView(folderChip(word("all", Own.all), folder == null) { pickFolder(null) })
      folders.forEach { f -> chips.addView(folderChip(f, folder == f) { pickFolder(f) }) }
      column.addView(HorizontalScrollView(context).apply {
        isHorizontalScrollBarEnabled = false
        addView(chips, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
      }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(if (landscape) 34 else 40)))
    }
    val shown = folder?.let { f -> all.filter { it.folder == f } } ?: all
    column.addView(grid(shown.map { t -> templateCard(t, null) }, padTop = folders.isEmpty()),
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    return column
  }

  private fun pickFolder(next: String?) {
    folder = next
    drawBody()
  }

  private fun links(): View {
    val links = linksFor(tab)
    if (links.isEmpty()) {
      return message(when (tab) {
        Tab.CALENDARS -> word("noBooking", Own.noBooking)
        Tab.FORMS -> word("noForms", Own.noForms)
        else -> word("noLinks", Own.noLinks)
      })
    }
    return grid(links.map { l -> linkCard(l, null) }, padTop = true)
  }

  /** Cards two to a row (three in landscape), scrolling. */
  private fun grid(cards: List<View>, padTop: Boolean): View {
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(5), if (padTop) dp(5) else 0, dp(5), dp(5))
    }
    cards.chunked(columns()).forEach { rowCards ->
      val row = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
      rowCards.forEach { card ->
        val height = card.layoutParams?.height ?: ViewGroup.LayoutParams.WRAP_CONTENT
        row.addView(card, LinearLayout.LayoutParams(0, height, 1f).apply {
          setMargins(dp(3), dp(3), dp(3), dp(3))
        })
      }
      repeat(columns() - rowCards.size) {
        row.addView(View(context), LinearLayout.LayoutParams(0, 1, 1f).apply { setMargins(dp(3), 0, dp(3), 0) })
      }
      column.addView(row)
    }
    return ScrollView(context).apply {
      isVerticalScrollBarEnabled = true
      addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
  }

  private fun folderChip(label: String, on: Boolean, press: () -> Unit): TextView = TextView(context).apply {
    text = label
    textSize = 13.5f
    typeface = Typeface.DEFAULT_BOLD
    gravity = Gravity.CENTER
    setSingleLine()
    setTextColor(if (on) palette.onAccent else palette.text)
    background = if (on) rounded(palette.accent, 14f) else lifted(palette.key, 14f)
    setPadding(dp(13), 0, dp(13), 0)
    layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(28))
      .apply { setMargins(0, 0, dp(6), 0) }
    contentDescription = label
    isSelected = on
    setOnClickListener {
      buzz(it)
      press()
    }
  }

  /** A card a template or link goes in with; darker while pressed, so a tap is felt. */
  private fun card(width: Int?, height: Int, press: () -> Unit): LinearLayout = LinearLayout(context).apply {
    background = StateListDrawable().apply {
      addState(intArrayOf(android.R.attr.state_pressed), lifted(palette.keyDown, 12f))
      addState(intArrayOf(), lifted(palette.key, 12f))
    }
    minimumHeight = dp(height)
    layoutParams = LinearLayout.LayoutParams(width?.let { dp(it) } ?: ViewGroup.LayoutParams.MATCH_PARENT, dp(height))
    setOnClickListener {
      buzz(it)
      press()
    }
  }

  private fun templateCard(t: KbTemplate, width: Int?): View = card(width, 66) { useTemplate(t) }.apply {
    orientation = LinearLayout.VERTICAL
    setPadding(dp(11), dp(7), dp(9), dp(7))
    val head = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
    head.addView(TextView(context).apply {
      text = t.name
      textSize = 14.5f
      typeface = Typeface.DEFAULT_BOLD
      setTextColor(palette.text)
      setSingleLine()
      ellipsize = TextUtils.TruncateAt.END
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    val badge = when {
      t.asks -> R.drawable.hfos_kb_person
      t.channel == "email" -> R.drawable.hfos_kb_mail
      else -> null
    }
    if (badge != null) {
      head.addView(icon(badge, palette.accentText, 14), LinearLayout.LayoutParams(dp(14), dp(14)).apply {
        setMargins(dp(4), dp(2), 0, 0)
      })
    }
    addView(head)
    addView(TextView(context).apply {
      // What types it from the letters ("/thanks"), ahead of its first words.
      text = if (t.shortcut == null) t.preview else SpannableStringBuilder("/${t.shortcut}  ${t.preview}").apply {
        val end = t.shortcut.length + 1
        setSpan(ForegroundColorSpan(palette.accentText), 0, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        setSpan(StyleSpan(Typeface.BOLD), 0, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      }
      textSize = 12.5f
      setTextColor(palette.text2)
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
    })
    contentDescription = listOfNotNull(
      t.name,
      t.shortcut?.let { "/$it" },
      if (t.asks) word("asksName", Own.asksName) else null,
      if (t.channel == "email") word("email", Own.email) else null,
      t.preview,
    ).joinToString(". ")
  }

  private fun linkCard(l: KbLink, width: Int?): View = card(width, 56) { typeLink(l.url) }.apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(10), 0, dp(10), 0)
    val drawable = when (l.kind) {
      "booking" -> R.drawable.hfos_kb_calendar
      "form" -> R.drawable.hfos_kb_forms
      "review" -> R.drawable.hfos_kb_star
      "website" -> R.drawable.hfos_kb_globe
      else -> R.drawable.hfos_kb_links
    }
    addView(FrameLayout(context).apply {
      background = rounded(palette.accentSoft, 9f)
      addView(icon(drawable, palette.accentText, 18), FrameLayout.LayoutParams(dp(18), dp(18), Gravity.CENTER))
    }, LinearLayout.LayoutParams(dp(34), dp(34)).apply { setMargins(0, 0, dp(10), 0) })
    // A form says what it is (Form, Survey, Quiz); anything else shows its address, without the https://.
    val detail = if (l.kind == "form") l.detail else l.url.replace(Regex("^(?i)(https?://)?(www\\.)?"), "")
    addView(LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      addView(TextView(context).apply {
        text = l.name
        textSize = 14.5f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(palette.text)
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.END
      })
      addView(TextView(context).apply {
        text = detail
        textSize = 12.5f
        setTextColor(palette.text2)
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.MIDDLE
      })
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    contentDescription = "${l.name}. $detail"
  }

  /** Something HandsFreeOS found: a customer, an invoice, an appointment. A tap shows what it can type. */
  private fun rowCard(r: KbSearchRow, width: Int?): View = card(width, 56) { openRow(r) }.apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(10), 0, dp(8), 0)
    // Core names the picture (`KeyboardSearchRow.icon`); a name this keyboard doesn't know gets the plain one.
    val drawable = when (r.icon) {
      "person" -> R.drawable.hfos_kb_person
      "building" -> R.drawable.hfos_kb_building
      "lead" -> R.drawable.hfos_kb_star
      "money" -> R.drawable.hfos_kb_money
      "message" -> R.drawable.hfos_kb_templates
      "calendar" -> R.drawable.hfos_kb_calendar
      "task" -> R.drawable.hfos_kb_task
      "form" -> R.drawable.hfos_kb_forms
      else -> R.drawable.hfos_kb_file
    }
    addView(FrameLayout(context).apply {
      background = rounded(palette.accentSoft, 9f)
      addView(icon(drawable, palette.accentText, 18), FrameLayout.LayoutParams(dp(18), dp(18), Gravity.CENTER))
    }, LinearLayout.LayoutParams(dp(34), dp(34)).apply { setMargins(0, 0, dp(10), 0) })
    // "Contact · (512) 555-0134".
    val detail = if (r.line.isNullOrEmpty()) r.what else "${r.what} · ${r.line}"
    addView(LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      addView(TextView(context).apply {
        text = r.title
        textSize = 14.5f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(palette.text)
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.END
      })
      addView(TextView(context).apply {
        text = detail
        textSize = 12.5f
        setTextColor(palette.text2)
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.END
      })
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    addView(icon(R.drawable.hfos_kb_chevron, palette.text2, 14).apply { rotation = -90f }, LinearLayout.LayoutParams(dp(14), dp(14)))
    contentDescription = "${r.title}. $detail"
  }

  /** A result's details: tap one to type it. They stay up after a tap, so a phone number can follow a name. */
  private fun details(r: KbSearchRow): View {
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    val cards = r.details.map { d ->
      val getting = fetching == d.label
      card(null, 62) { useDetail(d) }.apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(11), dp(7), dp(9), dp(7))
        addView(TextView(context).apply {
          text = d.label
          textSize = 12f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(palette.accentText)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.END
        })
        addView(TextView(context).apply {
          text = if (getting) word("gettingLink", Own.gettingLink) else d.shown
          textSize = 14f
          setTextColor(palette.text)
          maxLines = 2
          ellipsize = TextUtils.TruncateAt.END
        })
        contentDescription = "${d.label}. ${d.shown}"
      }
    }
    column.addView(grid(cards, padTop = true), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    // Along the bottom, as under the templates and links: the next keyboard, what to do here, and delete.
    val bar = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(4), 0, dp(4), 0)
    }
    bar.addView(globeButton(), LinearLayout.LayoutParams(dp(44), ViewGroup.LayoutParams.MATCH_PARENT))
    bar.addView(TextView(context).apply {
      text = word("pickDetail", Own.pickDetail)
      textSize = 13f
      setTextColor(palette.text2)
      gravity = Gravity.CENTER
      setSingleLine()
      ellipsize = TextUtils.TruncateAt.END
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
    bar.addView(deleteButton(), LinearLayout.LayoutParams(dp(56), ViewGroup.LayoutParams.MATCH_PARENT))
    column.addView(View(context).apply { setBackgroundColor(palette.divider) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
    column.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, tabHeight()))
    return column
  }

  // ---------- search ----------

  /** The results above the keys while searching, redrawn as each letter is typed (the keys stay put). */
  private var strip: FrameLayout? = null

  private fun search(): View {
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    val holder = FrameLayout(context)
    strip = holder
    drawStrip()
    column.addView(holder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(if (landscape) 58 else 72)))
    column.addView(keys(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    return column
  }

  private fun drawStrip() {
    val holder = strip ?: return
    holder.removeAllViews()
    if (mode == Mode.ASK) {
      holder.addView(askStrip(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      return
    }
    if (mode == Mode.EMOJI) {
      holder.addView(emojiStrip(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      return
    }
    // The templates and links found on the phone, then what HandsFreeOS found: in that order so a card never moves
    // from under a finger when HandsFreeOS answers.
    val hits = results() + found.map { Hit.Row(it) }
    val shown: View = when {
      query.isBlank() ->
        hint(if (online != null) word("searchAllHint", Own.searchAllHint) else word("searchHint", Own.searchHint))
      // Still asking HandsFreeOS, then why it found nothing (its own words), else nothing on this phone matches.
      hits.isEmpty() ->
        hint(if (searching) word("searching", Own.searching) else searchNote ?: word("noMatches", Own.noMatches))
      else -> {
        val row = LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(5), 0, dp(5), 0)
        }
        hits.forEach { hit ->
          val card = when (hit) {
            is Hit.Template -> templateCard(hit.template, 200)
            is Hit.Link -> linkCard(hit.link, 200)
            is Hit.Row -> rowCard(hit.row, 220)
          }
          row.addView(card, (card.layoutParams as LinearLayout.LayoutParams).apply { setMargins(dp(3), 0, dp(3), 0) })
        }
        // After the cards from this phone: HandsFreeOS is still looking, or why it found nothing more.
        val late = searchNote
        if (searching) {
          row.addView(ProgressBar(context).apply {
            isIndeterminate = true
            indeterminateTintList = android.content.res.ColorStateList.valueOf(palette.text2)
            contentDescription = word("searching", Own.searching)
          }, LinearLayout.LayoutParams(dp(24), dp(24)).apply { setMargins(dp(10), 0, dp(10), 0) })
        } else if (late != null && found.isEmpty() && online != null) {
          row.addView(TextView(context).apply {
            text = late
            textSize = 12.5f
            setTextColor(palette.text2)
            maxLines = 3
            ellipsize = TextUtils.TruncateAt.END
          }, LinearLayout.LayoutParams(dp(200), ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(dp(6), 0, dp(6), 0) })
        }
        HorizontalScrollView(context).apply {
          isHorizontalScrollBarEnabled = false
          addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
      }
    }
    holder.addView(shown, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }

  private fun hint(text: String): View = TextView(context).apply {
    this.text = text
    textSize = 14f
    setTextColor(palette.text2)
    gravity = Gravity.CENTER
    maxLines = 2
    setPadding(dp(16), 0, dp(16), 0)
  }

  // ---------- Ask HandsFreeOS ----------

  /**
   * Ask is offered once the keyboard may go online (the same switch as Search everything) and has a business to ask
   * about.
   */
  private fun canAsk(): Boolean = online != null && business != null && data is KbLoad.Ready

  /** The one-tap rewrites, and the languages Translate offers, as the app names them. */
  private fun rewrites(): List<KbChoice> = words?.choices("rewrites", Own.rewrites) ?: Own.rewrites

  private fun languages(): List<KbChoice> = words?.choices("languages", Own.languages) ?: Own.languages

  private fun askReason(problem: OnlineProblem?): String =
    reason(problem, word("askNoSignal", Own.askNoSignal), word("askSignedOut", Own.askSignedOut))

  /** The button on the bar: the Ask box, typed with the letters below. */
  private fun startAsk() {
    if (!canAsk()) return
    askCameFrom = if (mode == Mode.KEYS) Mode.KEYS else Mode.CONTENT
    clearSearch()
    clearAsk(stopping = true)
    swapped = null
    asking = null
    name.setLength(0)
    layer = Layer.LETTERS
    mode = Mode.ASK
    askCapital()
    redraw()
  }

  /** Cancel beside the Ask box: back to the answer when there is one, else out of Ask. */
  private fun cancelAsk() {
    if (askStage == AskStage.TYPING && (askText.isNotEmpty() || askCards.isNotEmpty())) {
      endAsk(stopping = false)
      rewriting = false
      pickingLanguage = false
      question.setLength(0)
      askNote = null
      askStage = AskStage.ANSWER
      redraw()
      return
    }
    leaveAsk()
  }

  /** Done: out of Ask, back to where it was opened from. Nothing of it is kept. */
  private fun leaveAsk() {
    clearAsk(stopping = true)
    mode = askCameFrom
    if (mode == Mode.KEYS) {
      layer = Layer.LETTERS
      shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
      readShortcut()
    }
    redraw()
  }

  /**
   * Lets go of whatever Ask is waiting for, so nothing that answers late is shown. `stopping` (Stop, Cancel) also
   * tells HandsFreeOS to stop an answer on its way. Closing the keyboard doesn't: that answer is in the app's
   * Assistant when the person gets there.
   */
  private fun endAsk(stopping: Boolean) {
    val turn = askTurn
    val thinking = askStage == AskStage.THINKING
    val run = askRun
    val config = online
    askTurn++
    askRun = null
    if (!stopping || !thinking || config == null) return
    if (run != null) {
      KeyboardOnline.run({ KeyboardOnline.stop(context, config, run) }) { _, _ -> }
    } else {
      // Its id isn't here yet: it's stopped the moment it is (`ask`).
      stopWhenHeard.add(turn)
    }
  }

  /** Nothing of Ask is kept: not the question, not the answer, not what was copied. */
  private fun clearAsk(stopping: Boolean) {
    endAsk(stopping)
    askStage = AskStage.TYPING
    question.setLength(0)
    asked = ""
    askStep = null
    stepLine = null
    askText = ""
    cardsTurn++
    askCards = emptyList()
    answerScroll = null
    askNote = null
    usingCopied = false
    copied = null
    rewriting = false
    pickingLanguage = false
    lastAsk = null
    askThread = null
  }

  /** In the Ask box: a capital to start with, and after a sentence's end. */
  private fun askCapital() {
    if (shift != Shift.LOCK) {
      val last = question.lastOrNull()
      val before = question.trimEnd(' ').lastOrNull()
      shift = when {
        last == null -> Shift.ONCE
        last == ' ' && (before == '.' || before == '!' || before == '?') -> Shift.ONCE
        else -> Shift.OFF
      }
    }
    updateCase()
  }

  /** At most `max` characters as HandsFreeOS counts them, and never half of an emoji. */
  private fun capped(text: String, max: Int): String {
    if (text.length <= max) return text
    return text.substring(0, if (Character.isHighSurrogate(text[max - 1])) max - 1 else max)
  }

  /** The Ask key: the words in the Ask box go to HandsFreeOS. Only those, and what was copied if the person chose it. */
  private fun sendQuestion() {
    val text = question.toString().trim()
    if (text.isEmpty()) return
    val with = if (usingCopied) copied else null
    // What was copied goes with this one question, and isn't held after it.
    usingCopied = false
    copied = null
    ask(text, with, again = false)
  }

  private fun ask(text: String, with: String?, again: Boolean) {
    val config = online ?: return
    val current = business ?: return
    endAsk(stopping = false)
    val turn = askTurn
    val thread = askThread
    lastAsk = AskAction.Question(text, with)
    asked = text
    question.setLength(0)
    askStep = null
    askNote = null
    rewriting = false
    pickingLanguage = false
    askStage = AskStage.THINKING
    redraw()
    val onRun = { run: String, chat: String? ->
      if (turn == askTurn) {
        askRun = run
        if (chat != null) askThread = chat
      } else if (stopWhenHeard.remove(turn)) {
        // Stop was tapped before this id got here.
        KeyboardOnline.run({ KeyboardOnline.stop(context, config, run) }) { _, _ -> }
      }
    }
    val onStep = { label: String ->
      if (turn == askTurn) {
        askStep = label
        stepLine?.text = label
      }
    }
    KeyboardOnline.run({
      KeyboardOnline.question(context, config, current.id, text, thread, with, again, onRun, onStep)
    }) { answer, problem ->
      if (turn == askTurn) {
        if (answer != null) askThread = answer.threadId
        if (answer == null || (answer.text.isEmpty() && answer.cards.isEmpty())) askFailed(text, askReason(problem))
        else show(answer.text, answer.cards)
      }
    }
  }

  /** No answer: the question is back in the Ask box, with why over the letters, to change it or tap Ask again. */
  private fun askFailed(text: String, why: String) {
    askRun = null
    askStep = null
    question.setLength(0)
    question.append(text)
    askStage = AskStage.TYPING
    layer = Layer.LETTERS
    askNote = why
    askCapital()
    redraw()
  }

  /**
   * An answer, or a rewrite: the words Insert types. `cards` is null to keep the cards that are there (a rewrite of
   * the answer's words).
   */
  private fun show(text: String, cards: List<KbAskCard>?) {
    if (cards != null) {
      cardsTurn++
      askCards = cards.map { AskCard(it) }
    }
    askText = text
    askRun = null
    askStep = null
    askNote = null
    rewriting = false
    pickingLanguage = false
    question.setLength(0)
    askStage = AskStage.ANSWER
    // A new answer starts at its top.
    answerScroll = null
    redraw()
  }

  /** Stop, while an answer is on its way: HandsFreeOS is told to stop, and the question is back in the Ask box. */
  private fun stopAsk() {
    if (askStage != AskStage.THINKING) return
    val text = asked
    endAsk(stopping = true)
    askStep = null
    question.setLength(0)
    question.append(text)
    askStage = AskStage.TYPING
    layer = Layer.LETTERS
    askCapital()
    redraw()
  }

  /** Insert: the answer is typed where the cursor is, and the letters come back to finish the message. */
  private fun insertAnswer() {
    if (askText.isEmpty()) return
    typeSpaced(askText)
    clearAsk(stopping = false)
    mode = Mode.KEYS
    layer = Layer.LETTERS
    shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
    redraw()
  }

  /** Try again: the same question for a different answer, or the same rewrite once more. */
  private fun tryAgain() {
    if (rewriting) return
    when (val last = lastAsk) {
      is AskAction.Question -> ask(last.text, last.copied, again = true)
      is AskAction.Rewrite -> rewrite(last.text, last.how, last.language, last.keepsCards)
      null -> Unit
    }
  }

  /** The box over an answer: a follow-up, in the same chat, typed with the letters. */
  private fun followUp() {
    question.setLength(0)
    askNote = null
    pickingLanguage = false
    askStage = AskStage.TYPING
    layer = Layer.LETTERS
    askCapital()
    redraw()
  }

  /**
   * Use what I copied: read on this tap alone, sent only with the next question or rewrite, and never kept. A second
   * tap leaves it out again.
   */
  private fun toggleCopied() {
    if (usingCopied) {
      usingCopied = false
      copied = null
      drawStrip()
      return
    }
    val read = try {
      clipboard?.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()?.trim()
    } catch (e: Exception) {
      null
    }
    if (read.isNullOrEmpty()) {
      say(word("askNothingCopied", Own.askNothingCopied))
      return
    }
    copied = capped(read, COPIED_MAX)
    usingCopied = true
    askNote = null
    drawStrip()
  }

  /** A rewrite chip. Translate asks for a language first. */
  private fun tapRewrite(how: String) {
    if (rewriting) return
    if (how == "translate") {
      pickingLanguage = true
      drawChips()
      return
    }
    rewriteShown(how, null)
  }

  /** The chips changed: over the letters only their strip is drawn again, so the keys stay put. */
  private fun drawChips() {
    if (askStage == AskStage.TYPING) drawStrip() else drawBody()
  }

  /**
   * What a rewrite rewrites: the answer showing, else the words in the Ask box, else what was copied and chosen.
   * Never what's typed in the app.
   */
  private fun rewriteShown(how: String, language: String?) {
    val typed = question.toString().trim()
    val held = copied
    val answer = askStage == AskStage.ANSWER
    val target = when {
      answer -> askText
      typed.isNotEmpty() -> typed
      usingCopied && held != null -> held
      else -> ""
    }
    if (target.isEmpty()) {
      pickingLanguage = false
      say(word("rewriteNothing", Own.rewriteNothing))
      return
    }
    rewrite(capped(target, COPIED_MAX), how, language, keepsCards = answer)
  }

  private fun rewrite(text: String, how: String, language: String?, keepsCards: Boolean) {
    val config = online ?: return
    val current = business ?: return
    endAsk(stopping = false)
    val turn = askTurn
    lastAsk = AskAction.Rewrite(text, how, language, keepsCards)
    askNote = null
    rewriting = true
    drawChips()
    KeyboardOnline.run({ KeyboardOnline.rewrite(context, config, current.id, text, how, language) }) { rewritten, problem ->
      if (turn == askTurn) {
        if (rewritten != null) {
          // What was copied has been used: it isn't held after this.
          usingCopied = false
          copied = null
          show(rewritten, if (keepsCards) null else emptyList())
        } else {
          rewriting = false
          pickingLanguage = false
          val why = askReason(problem)
          if (askStage == AskStage.TYPING) {
            askNote = why
            drawStrip()
          } else {
            say(why)
          }
        }
      }
    }
  }

  /**
   * Confirm or Cancel on a card that waits for the person's OK, answered as the app's own card is. A tap that went
   * out isn't taken back by leaving Ask.
   */
  private fun decide(card: AskCard, confirm: Boolean) {
    val config = online ?: return
    val current = business ?: return
    val callId = card.card.callId ?: return
    if (card.working || card.outcome != null) return
    card.working = true
    val turn = cardsTurn
    drawBody()
    KeyboardOnline.run({ KeyboardOnline.decide(context, config, current.id, callId, confirm) }) { decision, problem ->
      card.working = false
      if (decision != null) {
        // How it went, in one sentence: HandsFreeOS's own when it sent one.
        card.outcome = decision.error ?: decision.outcome
          ?: if (confirm) word("askDone", Own.askDone) else word("askCancelled", Own.askCancelled)
      } else if (problem is OnlineProblem.Refused) {
        // Already answered, or gone: HandsFreeOS's own words, and nothing more to tap.
        card.outcome = problem.words
      }
      if (turn == cardsTurn && mode == Mode.ASK) {
        // With no signal the buttons stay, to tap again.
        if (card.outcome == null) say(askReason(problem)) else drawBody()
      }
    }
  }

  /**
   * The bar while asking: the Ask box, typed with the letters below; then the question while its answer is on the
   * way; then a box to ask a follow-up.
   */
  private fun askBar(row: LinearLayout) {
    when (askStage) {
      AskStage.TYPING -> {
        val box = whiteBox()
        box.addView(icon(R.drawable.hfos_kb_ask, palette.accent, 18), LinearLayout.LayoutParams(dp(18), dp(18))
          .apply { setMargins(0, 0, dp(8), 0) })
        if (question.isEmpty()) {
          box.addView(caret())
          box.addView(TextView(context).apply {
            text = word("ask", Own.ask)
            textSize = 16f
            setTextColor(palette.placeholder)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
          })
        } else {
          // A long question shows its end, with the cursor still after it: only the words give way.
          val line = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
          }
          line.addView(TextView(context).apply {
            text = question.toString()
            textSize = 16f
            setTextColor(palette.ink)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.START
          }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
          line.addView(caret())
          box.addView(line, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        row.addView(box, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(barButton(word("cancel", Own.cancel), filled = false) { cancelAsk() })
      }
      AskStage.THINKING -> {
        row.addView(TextView(context).apply {
          text = asked
          textSize = 15f
          typeface = Typeface.DEFAULT_BOLD
          gravity = Gravity.CENTER_VERTICAL
          setTextColor(palette.onBar)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.END
          setPadding(dp(4), 0, dp(4), 0)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(barButton(word("askStop", Own.askStop), filled = true) { stopAsk() })
      }
      AskStage.ANSWER -> {
        val field = LinearLayout(context).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(11), 0, dp(11), 0)
          background = rounded(palette.field, 11f)
          contentDescription = word("askFollowUp", Own.askFollowUp)
          addView(icon(R.drawable.hfos_kb_ask, palette.onBar2, 18), LinearLayout.LayoutParams(dp(18), dp(18))
            .apply { setMargins(0, 0, dp(8), 0) })
          addView(TextView(context).apply {
            text = word("askFollowUp", Own.askFollowUp)
            textSize = 16f
            setTextColor(palette.onBar2)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
          })
          setOnClickListener {
            buzz(it)
            followUp()
          }
        }
        row.addView(field, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(barButton(word("done", Own.done), filled = false) { leaveAsk() })
      }
    }
  }

  /** Below the bar while asking: the letters under a strip of rewrites, then the answer. */
  private fun askPanel(): View {
    if (askStage != AskStage.TYPING) return askAnswer()
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    val holder = FrameLayout(context)
    strip = holder
    drawStrip()
    column.addView(holder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(if (landscape) 58 else 72)))
    column.addView(keys(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    return column
  }

  /**
   * Over the letters while a question is typed: why the last one got no answer (a tap puts it away), or what to do
   * here and the one-tap rewrites.
   */
  private fun askStrip(): View {
    val why = askNote
    if (why != null) {
      return FrameLayout(context).apply {
        setPadding(dp(8), dp(3), dp(8), dp(3))
        addView(TextView(context).apply {
          text = why
          textSize = 12.5f
          includeFontPadding = false
          setTextColor(palette.warning)
          maxLines = if (landscape) 3 else 4
          ellipsize = TextUtils.TruncateAt.END
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(10), 0, dp(10), 0)
          background = rounded(palette.warningSoft, 10f)
        }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setOnClickListener {
          askNote = null
          drawStrip()
        }
      }
    }
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    column.addView(TextView(context).apply {
      text = word("askHint", Own.askHint)
      textSize = 13f
      setTextColor(palette.text2)
      gravity = Gravity.CENTER_VERTICAL
      setSingleLine()
      ellipsize = TextUtils.TruncateAt.END
      setPadding(dp(12), 0, dp(12), 0)
    }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    column.addView(rewriteChips(withCopied = true),
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(if (landscape) 34 else 40)))
    return column
  }

  private fun spinner(): ProgressBar = ProgressBar(context).apply {
    isIndeterminate = true
    indeterminateTintList = android.content.res.ColorStateList.valueOf(palette.text2)
  }

  /**
   * The one-tap rewrites, as chips: of the answer showing, else of the words in the Ask box, else of what was copied.
   * Translate swaps them for the languages. Over the letters (`withCopied`), the first chip is Use what I copied,
   * while there are words copied.
   */
  private fun rewriteChips(withCopied: Boolean): View {
    if (rewriting) {
      return LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(12), 0, dp(12), 0)
        addView(spinner(), LinearLayout.LayoutParams(dp(20), dp(20)).apply { setMargins(0, 0, dp(8), 0) })
        addView(TextView(context).apply {
          text = word("rewriting", Own.rewriting)
          textSize = 13.5f
          setTextColor(palette.text2)
          setSingleLine()
        })
      }
    }
    val chips = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(8), 0, dp(8), 0)
    }
    if (pickingLanguage) {
      chips.addView(folderChip(word("back", Own.back), false) {
        pickingLanguage = false
        drawChips()
      })
      languages().forEach { l -> chips.addView(folderChip(l.shown, false) { tapLanguage(l.id) }) }
    } else {
      if (withCopied && (usingCopied || hasCopiedText())) {
        val label = if (usingCopied) word("askUsingCopied", Own.askUsingCopied) else word("askUseCopied", Own.askUseCopied)
        chips.addView(folderChip(label, usingCopied) { toggleCopied() })
      }
      rewrites().forEach { r -> chips.addView(folderChip(r.shown, false) { tapRewrite(r.id) }) }
    }
    return HorizontalScrollView(context).apply {
      isHorizontalScrollBarEnabled = false
      addView(chips, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
  }

  private fun tapLanguage(language: String) {
    if (rewriting) return
    rewriteShown("translate", language)
  }

  /**
   * An answer on its way, then the answer: its words, its cards, the rewrites, and Try again and Insert along the
   * bottom.
   */
  private fun askAnswer(): View {
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    val thinking = askStage == AskStage.THINKING
    stepLine = null
    if (thinking) {
      val waiting = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(dp(16), 0, dp(16), 0)
        addView(spinner(), LinearLayout.LayoutParams(dp(26), dp(26)).apply { setMargins(0, 0, 0, dp(10)) })
      }
      val line = TextView(context).apply {
        text = askStep ?: word("askThinking", Own.askThinking)
        textSize = 14f
        setTextColor(palette.text2)
        gravity = Gravity.CENTER
        maxLines = 2
        ellipsize = TextUtils.TruncateAt.END
      }
      stepLine = line
      waiting.addView(line)
      column.addView(waiting, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    } else {
      val list = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(8), dp(8), dp(8), dp(2))
      }
      val gap = { LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        .apply { setMargins(0, 0, 0, dp(8)) } }
      if (askText.isNotEmpty()) {
        list.addView(TextView(context).apply {
          text = askText
          textSize = 15f
          setTextColor(palette.text)
          setPadding(dp(12), dp(10), dp(12), dp(10))
          background = rounded(palette.key, 12f)
        }, gap())
      }
      askCards.forEach { card -> list.addView(askCardView(card), gap()) }
      // Where the list was, when only a card changed.
      val keep = answerScroll?.scrollY ?: 0
      val scroll = ScrollView(context).apply {
        addView(list, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      }
      if (keep > 0) scroll.post { scroll.scrollTo(0, keep) }
      answerScroll = scroll
      column.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
      if (askText.isNotEmpty()) {
        column.addView(rewriteChips(withCopied = false),
          LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(if (landscape) 32 else 38)))
      }
    }
    // Along the bottom, as under the templates and links: the next keyboard, Try again, Insert, and delete.
    val bar = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(4), 0, dp(4), 0)
    }
    bar.addView(globeButton(), LinearLayout.LayoutParams(dp(44), ViewGroup.LayoutParams.MATCH_PARENT))
    if (thinking) {
      bar.addView(View(context), LinearLayout.LayoutParams(0, 1, 1f))
    } else {
      val side = { LinearLayout.LayoutParams(0, dp(34), 1f).apply { setMargins(dp(3), 0, dp(3), 0) } }
      bar.addView(askButton(word("askAgain", Own.askAgain), filled = false) { tryAgain() }, side())
      bar.addView(askButton(word("askInsert", Own.askInsert), filled = true) { insertAnswer() }.apply {
        if (askText.isEmpty()) {
          isEnabled = false
          alpha = 0.45f
        }
      }, side())
    }
    bar.addView(deleteButton(), LinearLayout.LayoutParams(dp(56), ViewGroup.LayoutParams.MATCH_PARENT))
    column.addView(View(context).apply { setBackgroundColor(palette.divider) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
    column.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, tabHeight()))
    return column
  }

  /**
   * A button under an answer or on a card: filled for the one that goes ahead (Insert, Confirm). `face` is the colour
   * of one that isn't filled, for where the key colour wouldn't show (on a card).
   */
  private fun askButton(label: String, filled: Boolean, face: Int = palette.key, press: () -> Unit): TextView =
    TextView(context).apply {
      text = label
      textSize = 14.5f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setSingleLine()
      ellipsize = TextUtils.TruncateAt.END
      setTextColor(if (filled) palette.onAccent else palette.text)
      background = rounded(if (filled) palette.accent else face, 9f)
      setPadding(dp(10), 0, dp(10), 0)
      contentDescription = label
      setOnClickListener {
        buzz(it)
        press()
      }
    }

  /**
   * A card under an answer: a title and a few lines, each a tap to type. One that waits for the person's OK has
   * Cancel and Confirm, as in the app, then says how it went.
   */
  private fun askCardView(card: AskCard): View = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    setPadding(dp(12), dp(10), dp(12), dp(10))
    background = lifted(palette.key, 12f)
    val shown = card.card
    val waits = shown.kind == "confirm"
    val below = { LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      .apply { setMargins(0, dp(5), 0, 0) } }
    addView(TextView(context).apply {
      text = if (shown.kind == "done") "✓ ${shown.title}" else shown.title
      textSize = 14.5f
      typeface = Typeface.DEFAULT_BOLD
      setTextColor(palette.text)
    })
    shown.lines.forEach { line ->
      addView(TextView(context).apply {
        text = line
        textSize = 13.5f
        setTextColor(if (waits) palette.text2 else palette.text)
        if (!waits) {
          // Room for a finger.
          setPadding(0, dp(4), 0, dp(4))
          setOnClickListener {
            buzz(it)
            typeSpaced(line)
          }
        }
      }, below().apply { if (!waits) setMargins(0, dp(1), 0, 0) })
    }
    shown.body?.let { message ->
      addView(TextView(context).apply {
        text = message
        textSize = 13.5f
        setTextColor(palette.text)
        setPadding(dp(8), dp(8), dp(8), dp(8))
        background = rounded(palette.tray, 8f)
      }, below())
    }
    shown.warnings.forEach { warning ->
      addView(TextView(context).apply {
        text = warning
        textSize = 12.5f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(palette.warning)
        setPadding(dp(8), dp(5), dp(8), dp(5))
        background = rounded(palette.warningSoft, 8f)
      }, below())
    }
    shown.note?.let { note ->
      addView(TextView(context).apply {
        text = note
        textSize = 12.5f
        setTextColor(palette.text2)
      }, below())
    }
    val outcome = card.outcome
    when {
      // How it went. A tap types it: a link or a code shown only once is here to pass on.
      outcome != null -> addView(TextView(context).apply {
        text = outcome
        textSize = 13.5f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(palette.accentText)
        setPadding(0, dp(4), 0, dp(4))
        setOnClickListener {
          buzz(it)
          typeSpaced(outcome)
        }
      }, below())
      card.working -> addView(LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(spinner(), LinearLayout.LayoutParams(dp(18), dp(18)).apply { setMargins(0, 0, dp(8), 0) })
        addView(TextView(context).apply {
          text = word("askWorking", Own.askWorking)
          textSize = 13.5f
          setTextColor(palette.text2)
        })
      }, below())
      waits && shown.callId != null && shown.confirm != null -> addView(LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        addView(
          askButton(word("cancel", Own.cancel), filled = false, face = palette.tray) { decide(card, confirm = false) },
          LinearLayout.LayoutParams(0, dp(34), 1f).apply { setMargins(0, 0, dp(4), 0) },
        )
        addView(
          askButton(shown.confirm, filled = true) { decide(card, confirm = true) },
          LinearLayout.LayoutParams(0, dp(34), 1f).apply { setMargins(dp(4), 0, 0, 0) },
        )
      }, below().apply { setMargins(0, dp(8), 0, 0) })
    }
  }

  // ---------- the keys ----------

  private fun keys(): View {
    letterKeys.clear()
    shiftKey = null
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(3), dp(4), dp(3), dp(4))
    }
    val rows = when (layer) {
      Layer.LETTERS -> LETTER_ROWS
      Layer.NUMBERS -> NUMBER_ROWS
      Layer.SYMBOLS -> SYMBOL_ROWS
    }
    // Row 1: ten keys.
    column.addView(row().apply { rows[0].forEach { addView(charKey(it), weight(1f)) } }, rowParams())
    // Row 2: nine letters inset by half a key, or ten numbers and symbols.
    column.addView(row().apply {
      if (layer == Layer.LETTERS) addView(View(context), weight(0.5f))
      rows[1].forEach { addView(charKey(it), weight(1f)) }
      if (layer == Layer.LETTERS) addView(View(context), weight(0.5f))
    }, rowParams())
    // Row 3: shift (or the other symbols), the rest, delete.
    column.addView(row().apply {
      when (layer) {
        Layer.LETTERS -> addView(shiftKeyView(), weight(1.5f))
        Layer.NUMBERS -> addView(specialKey("#+=") { switchLayer(Layer.SYMBOLS) }, weight(1.5f))
        Layer.SYMBOLS -> addView(specialKey("123") { switchLayer(Layer.NUMBERS) }, weight(1.5f))
      }
      val wide = if (layer == Layer.LETTERS) 1f else 1.4f
      rows[2].forEach { addView(charKey(it), weight(wide)) }
      addView(
        specialKey("⌫", repeat = true, sound = AudioManager.FX_KEYPRESS_DELETE) { deleteBackward() }
          .apply { contentDescription = "Delete" },
        weight(1.5f),
      )
    }, rowParams())
    // Row 4: letters or numbers, the next keyboard, the emoji, space, return.
    column.addView(row().apply {
      if (layer == Layer.LETTERS) addView(specialKey("123") { switchLayer(Layer.NUMBERS) }, weight(1.5f))
      else addView(specialKey(word("letters", Own.letters)) { switchLayer(Layer.LETTERS) }, weight(1.5f))
      addView(
        specialKey("🌐", onLong = { host.pickKeyboard() }) { host.nextKeyboard() }
          .apply { contentDescription = "Next keyboard" },
        weight(1.2f),
      )
      // The emoji, while the letters type into the app (a first name, a search and a question take none).
      val smiley = mode == Mode.KEYS && asking == null && hasEmoji()
      if (smiley) {
        addView(
          specialKey("🙂") { startEmoji() }.apply { contentDescription = word("emoji", Own.emoji) },
          weight(1.2f),
        )
      }
      addView(spaceKey(), weight(if (smiley) 3.8f else 5f))
      addView(enterKey(), weight(2.3f))
    }, rowParams())
    updateCase()
    return column
  }

  /**
   * Add for a first name and Ask for a question (in the brand blue), Done for a search (of everything, or for an
   * emoji), else what the field wants.
   */
  private fun enterKey(): View {
    val label = when {
      asking != null -> word("add", Own.add)
      mode == Mode.SEARCH || mode == Mode.EMOJI -> word("done", Own.done)
      mode == Mode.ASK -> word("askGo", Own.askGo)
      else -> host.enterLabel()
    }
    if (asking == null && mode != Mode.ASK) {
      return specialKey(label, sound = AudioManager.FX_KEYPRESS_RETURN) { enter() }
    }
    val face = key(label, special = true, repeat = false, onLong = null, sound = AudioManager.FX_KEYPRESS_RETURN) { enter() }
    face.background = rounded(palette.accent, 7f)
    face.setTextColor(palette.onAccent)
    return wrap(face)
  }

  private fun row() = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }

  private fun rowParams() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)

  private fun weight(w: Float) = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, w)

  private fun charKey(c: Char): View {
    val view = key(c.toString(), special = false, repeat = false, onLong = null) { typeChar(c) }
    if (c.isLetter()) letterKeys.add(view to c)
    return wrap(view)
  }

  /**
   * Space. A tap types one; a slide along it moves the cursor, a character for every few millimetres, as Gboard's
   * does. Sliding types no space. A first name, a search or a question has no cursor to move, so there it only types.
   */
  private fun spaceKey(): View {
    val face = TextView(context).apply {
      text = Own.space
      textSize = 14f
      gravity = Gravity.CENTER
      setTextColor(palette.text2)
      setSingleLine()
      background = rounded(palette.key, 7f)
      contentDescription = "Space"
      // TalkBack's double tap clicks; fingers use the touches below.
      setOnClickListener { typeChar(' ') }
    }
    var startX = 0f
    var moved = 0
    var sliding = false
    face.setOnTouchListener { view, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          face.background = rounded(palette.keyDown, 7f)
          keyDown(view, AudioManager.FX_KEYPRESS_SPACEBAR)
          startX = event.rawX
          moved = 0
          sliding = false
        }
        MotionEvent.ACTION_MOVE -> if (asking == null && mode != Mode.SEARCH && mode != Mode.ASK && mode != Mode.EMOJI) {
          val across = event.rawX - startX
          if (!sliding && abs(across) >= dp(SLIDE_START)) {
            sliding = true
            swapped = null
          }
          if (sliding) {
            val wanted = (across / dp(SLIDE_STEP)).toInt()
            while (moved != wanted) {
              val left = wanted < moved
              if (host.moveCursor(left)) buzz(view, HapticFeedbackConstants.CLOCK_TICK)
              moved += if (left) -1 else 1
            }
          }
        }
        MotionEvent.ACTION_UP -> {
          face.background = rounded(palette.key, 7f)
          if (sliding) autoCapital() else typeChar(' ')
        }
        MotionEvent.ACTION_CANCEL -> {
          face.background = rounded(palette.key, 7f)
          if (sliding) autoCapital()
        }
      }
      true
    }
    return wrap(face)
  }

  // ---------- what a touch feels and sounds like ----------

  /** A small buzz, while Key buzz is on (Settings → Phone keyboard) and the phone's own touch feedback allows it. */
  private fun buzz(view: View, kind: Int = HapticFeedbackConstants.KEYBOARD_TAP) {
    if (prefs.buzz) view.performHapticFeedback(kind)
  }

  /**
   * A key going down: the buzz, and the phone's own click for that key while Key sounds is on. The person asked for
   * the click on that screen, so it plays whatever the phone's touch sounds are set to; a phone on silent or
   * vibrate stays quiet, because Android mutes these with the ringer.
   */
  private fun keyDown(view: View, sound: Int) {
    buzz(view)
    if (prefs.sounds) audio?.playSoundEffect(sound, -1f)
  }

  private fun specialKey(
    label: String,
    repeat: Boolean = false,
    onLong: (() -> Unit)? = null,
    sound: Int = AudioManager.FX_KEYPRESS_STANDARD,
    press: () -> Unit,
  ): View = wrap(key(label, special = true, repeat = repeat, onLong = onLong, sound = sound, press = press))

  private fun shiftKeyView(): View {
    val view = key("⇧", special = true, repeat = false, onLong = null) { tapShift() }
    view.contentDescription = "Shift"
    shiftKey = view
    return wrap(view)
  }

  /** The key's face inside a cell that takes the touches in the gaps around it too. */
  private fun wrap(face: TextView): View = FrameLayout(context).apply {
    setPadding(dp(3), dp(4), dp(3), dp(4))
    addView(face, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    setOnTouchListener { _, event -> face.dispatchTouchEvent(event) }
  }

  private fun key(
    label: String,
    special: Boolean,
    repeat: Boolean,
    onLong: (() -> Unit)?,
    sound: Int = AudioManager.FX_KEYPRESS_STANDARD,
    press: () -> Unit,
  ): TextView {
    val up = if (special) palette.special else palette.key
    val down = if (special) palette.specialDown else palette.keyDown
    return TextView(context).apply {
      text = label
      textSize = if (label.length > 2) 15f else 21f
      gravity = Gravity.CENTER
      setTextColor(palette.text)
      setSingleLine()
      background = rounded(up, 7f)
      contentDescription = label
      // TalkBack's double tap clicks; fingers use the touches below.
      setOnClickListener { press() }
      var longFired = false
      val longPress = Runnable {
        longFired = true
        onLong?.invoke()
      }
      setOnTouchListener { view, event ->
        when (event.actionMasked) {
          MotionEvent.ACTION_DOWN -> {
            background = rounded(down, 7f)
            keyDown(view, sound)
            longFired = false
            if (repeat) {
              press()
              startRepeat(press)
            } else if (onLong != null) {
              handler.postDelayed(longPress, 450)
            }
          }
          MotionEvent.ACTION_UP -> {
            background = rounded(up, 7f)
            handler.removeCallbacks(longPress)
            if (repeat) stopRepeat() else if (!longFired) press()
          }
          MotionEvent.ACTION_CANCEL -> {
            background = rounded(up, 7f)
            handler.removeCallbacks(longPress)
            stopRepeat()
          }
        }
        true
      }
    }
  }

  private fun startRepeat(press: () -> Unit) {
    stopRepeat()
    val again = object : Runnable {
      override fun run() {
        press()
        handler.postDelayed(this, 60)
      }
    }
    repeating = again
    handler.postDelayed(again, 400)
  }

  private fun stopRepeat() {
    repeating?.let { handler.removeCallbacks(it) }
    repeating = null
  }

  private fun switchLayer(next: Layer) {
    layer = next
    drawBody()
  }

  private fun tapShift() {
    val now = SystemClock.uptimeMillis()
    shift = when (shift) {
      Shift.OFF -> Shift.ONCE
      Shift.ONCE -> if (now - lastShiftTap < 350) Shift.LOCK else Shift.OFF
      Shift.LOCK -> Shift.OFF
    }
    lastShiftTap = now
    updateCase()
  }

  private fun updateCase() {
    val upper = shift != Shift.OFF
    for ((view, c) in letterKeys) view.text = if (upper) c.uppercaseChar().toString() else c.toString()
    shiftKey?.apply {
      text = if (shift == Shift.LOCK) "⇪" else "⇧"
      setTextColor(if (shift == Shift.OFF) palette.text else palette.accent)
    }
  }

  /** After anything but a letter: a capital where the field wants one, unless caps lock is on. */
  private fun autoCapital() {
    if (shift == Shift.LOCK || asking != null || mode == Mode.SEARCH || mode == Mode.ASK || mode == Mode.EMOJI) return
    shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
    updateCase()
  }

  // ---------- typing ----------

  private fun typeChar(c: Char) {
    // A first name, a search, a question or an emoji's name: the letters type into the bar, not the app.
    if (asking != null || mode == Mode.SEARCH || mode == Mode.ASK || mode == Mode.EMOJI) {
      val typed = if (c.isLetter() && shift != Shift.OFF) c.uppercaseChar() else c
      if (asking != null) {
        if (name.length < 40) name.append(typed)
      } else if (mode == Mode.ASK) {
        if (askStage != AskStage.TYPING) return
        if (question.length < ASK_MAX) question.append(typed)
        val hadNote = askNote != null
        askNote = null
        // A sentence's end goes back to the letters, with a capital after it.
        val toLetters = layer != Layer.LETTERS && (c == '.' || c == '?' || c == '!' || c == '\'')
        if (toLetters) layer = Layer.LETTERS
        askCapital()
        drawTop()
        if (toLetters) drawBody() else if (hadNote) drawStrip()
        return
      } else if (mode == Mode.EMOJI) {
        if (!emojiSearching) return
        if (emojiQuery.length < 30) emojiQuery.append(typed.lowercaseChar())
      } else if (query.length < 40) {
        query.append(typed)
        queryChanged()
      }
      if (shift == Shift.ONCE) shift = Shift.OFF
      updateCase()
      drawTop()
      if (asking == null) drawStrip()
      return
    }
    swapped = null
    if (c == ' ') {
      // A space after a template's own shortcut ("/thanks") swaps it for the template.
      val typed = typedShortcut()
      val template = typed?.let { named(it) }
      if (typed != null && template != null) {
        swapIn(template, typed)
        return
      }
      val now = SystemClock.uptimeMillis()
      val before = host.before(2)
      // Two spaces after a word end the sentence, as on the phone's own keyboard.
      if (now - lastSpaceAt < 800 && before.length == 2 && before[0].isLetterOrDigit() && before[1] == ' ') {
        host.deleteBackward()
        host.type(". ")
        lastSpaceAt = 0
      } else {
        host.type(" ")
        lastSpaceAt = now
      }
      autoCapital()
      shortcutChanged()
      return
    }
    lastSpaceAt = 0
    if (c.isLetter()) {
      host.type(if (shift != Shift.OFF) c.uppercaseChar().toString() else c.toString())
      if (shift == Shift.ONCE) {
        shift = Shift.OFF
        updateCase()
      }
    } else {
      host.type(c.toString())
      // A sentence's end goes back to the letters, as the phone's own keyboard does.
      if (layer != Layer.LETTERS && (c == '.' || c == '?' || c == '!' || c == '\'')) switchLayer(Layer.LETTERS)
      autoCapital()
    }
    shortcutChanged()
    // A slash that starts a shortcut goes back to the letters too, to type the template's name.
    if (c == '/' && shortcut != null && layer != Layer.LETTERS) switchLayer(Layer.LETTERS)
  }

  private fun deleteBackward() {
    if (asking != null) {
      if (name.isNotEmpty()) name.setLength(name.length - 1)
      drawTop()
      return
    }
    if (mode == Mode.ASK) {
      if (askStage == AskStage.TYPING) {
        if (question.isNotEmpty()) question.setLength(question.length - 1)
        askCapital()
        drawTop()
      } else {
        // Under an answer, delete is for the words just typed into the app.
        host.deleteBackward()
      }
      return
    }
    if (mode == Mode.SEARCH) {
      // With a result's details up, delete is for the words just typed into the app.
      if (picked != null) {
        host.deleteBackward()
        return
      }
      if (query.isNotEmpty()) {
        query.setLength(query.length - 1)
        queryChanged()
      }
      drawTop()
      drawStrip()
      return
    }
    if (mode == Mode.EMOJI) {
      if (emojiSearching) {
        if (emojiQuery.isNotEmpty()) emojiQuery.setLength(emojiQuery.length - 1)
        drawTop()
        drawStrip()
      } else {
        // Under the emoji, delete is for what was just typed into the app.
        host.deleteBackward()
      }
      return
    }
    val undo = swapped
    swapped = null
    if (undo != null) {
      // Straight after a shortcut became its template, delete puts the shortcut back. Only while the cursor still
      // sits at the template's end.
      val tail = undo.second.takeLast(40)
      if (tail.isNotEmpty() && host.before(tail.length) == tail) {
        host.deleteBefore(undo.second.length)
        host.type(undo.first)
        autoCapital()
        shortcutChanged()
        return
      }
    }
    host.deleteBackward()
    autoCapital()
    shortcutChanged()
  }

  private fun enter() {
    if (asking != null) {
      finishAsking(skip = false)
      return
    }
    if (mode == Mode.SEARCH) {
      cancelSearch()
      return
    }
    if (mode == Mode.ASK) {
      if (askStage == AskStage.TYPING) sendQuestion()
      return
    }
    if (mode == Mode.EMOJI) {
      if (emojiSearching) endEmojiSearch()
      return
    }
    swapped = null
    host.enter()
    autoCapital()
    shortcutChanged()
  }

  // ---------- templates and links ----------

  private fun message(text: String): View = TextView(context).apply {
    this.text = text
    textSize = 15f
    setTextColor(palette.text2)
    gravity = Gravity.CENTER
    setPadding(dp(24), dp(16), dp(24), dp(16))
  }

  /** The panel's words when there's nothing to list: no copy yet, or a newer one. */
  private fun unavailable(): String? = when (data) {
    is KbLoad.Missing -> Own.missing
    is KbLoad.Newer -> Own.newer
    is KbLoad.Ready -> if (business == null) Own.missing else null
  }

  private fun businessList(): View {
    val ready = data as? KbLoad.Ready ?: return message(Own.missing)
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(8), dp(5), dp(8), dp(8))
    }
    ready.businesses.forEach { b ->
      column.addView(card(null, 46) {
        KeyboardStore.pick(context, b.id)
        business = b
        folder = null
        clearSearch()
        clearAsk(stopping = true)
        mode = Mode.CONTENT
        redraw()
      }.apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(14), 0, dp(14), 0)
        addView(TextView(context).apply {
          text = if (b.id == business?.id) "✓  ${b.name}" else b.name
          textSize = 15f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(palette.text)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.END
        })
        contentDescription = b.name
        (layoutParams as LinearLayout.LayoutParams).setMargins(0, dp(3), 0, dp(3))
      })
    }
    return ScrollView(context).apply {
      addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
  }

  /** After a search result goes in, back to the templates and links; anywhere else it stays, as a GIF keyboard does. */
  private fun leaveSearch() {
    if (mode == Mode.SEARCH) {
      clearSearch()
      mode = Mode.CONTENT
    }
  }

  private fun useTemplate(template: KbTemplate) {
    leaveSearch()
    swapped = null
    if (template.asks) {
      asking = template
      name.setLength(0)
      // A name starts with a capital.
      shift = Shift.ONCE
      layer = Layer.LETTERS
      redraw()
      return
    }
    typeTemplate(template, "")
  }

  private fun finishAsking(skip: Boolean) {
    val template = asking ?: return
    val typed = if (skip) "" else name.toString()
    asking = null
    name.setLength(0)
    typeTemplate(template, typed)
  }

  private fun typeTemplate(template: KbTemplate, firstName: String) {
    host.type(template.fill(firstName))
    layer = Layer.LETTERS
    note = template.note
    handler.removeCallbacks(hideNote)
    if (note != null) handler.postDelayed(hideNote, 6000)
    shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
    readShortcut()
    redraw()
  }

  /** A link goes in with a space before it when it follows a word. */
  private fun typeLink(url: String) {
    leaveSearch()
    swapped = null
    typeSpaced(url)
    autoCapital()
    redraw()
  }

  // ---------- template shortcuts ----------

  /**
   * The letters of a shortcut being typed in the app, as typed and without the slash: "tha" for "/tha" just before
   * the cursor, and nothing yet for a slash alone. The slash has to start a word, so a web address or 3/4 is no
   * shortcut. Read on the phone from the few characters before the cursor, and never kept or sent.
   */
  private fun typedShortcut(): String? {
    if (mode != Mode.KEYS || asking != null || business?.templates.isNullOrEmpty()) return null
    val before = host.before(SHORTCUT_MAX + 2)
    var at = before.length
    while (at > 0 && before[at - 1].code < 128 && before[at - 1].isLetterOrDigit()) at--
    if (before.length - at > SHORTCUT_MAX) return null
    if (at == 0 || before[at - 1] != '/') return null
    if (at >= 2 && !before[at - 2].isWhitespace()) return null
    return before.substring(at)
  }

  /** Reads the shortcut being typed, and the templates the bar offers for it. True when either changed. */
  private fun readShortcut(): Boolean {
    val typed = typedShortcut()?.lowercase()
    if (typed == shortcut) return false
    shortcut = typed
    offered = typed?.let { offersFor(it) }.orEmpty()
    return true
  }

  /**
   * What's before the cursor changed: the bar offers the templates for the shortcut being typed, or goes back to
   * search and the rest.
   */
  private fun shortcutChanged() {
    if (readShortcut() && mode == Mode.KEYS && asking == null) drawTop()
  }

  /**
   * The templates a typed shortcut offers: the one it names, then those whose shortcut starts with it, then those
   * with a word in their name that does. A slash alone offers the most used, as the app sent them.
   */
  private fun offersFor(typed: String): List<KbTemplate> {
    val all = business?.templates.orEmpty()
    if (typed.isEmpty()) return all.take(OFFER_MAX)
    val exact = ArrayList<KbTemplate>()
    val starts = ArrayList<KbTemplate>()
    val named = ArrayList<KbTemplate>()
    for (t in all) {
      val own = t.shortcut ?: ""
      when {
        own == typed -> exact.add(t)
        own.startsWith(typed) -> starts.add(t)
        t.match.split(' ').any { it.startsWith(typed) } -> named.add(t)
      }
    }
    return (exact + starts + named).take(OFFER_MAX)
  }

  /** The template whose own shortcut was typed in full. */
  private fun named(typed: String): KbTemplate? {
    val wanted = typed.lowercase()
    if (wanted.isEmpty()) return null
    return business?.templates?.firstOrNull { it.shortcut == wanted }
  }

  /** Takes the typed shortcut, and its slash, back out of the app. */
  private fun removeShortcut(typed: String) {
    host.deleteBefore(typed.length + 1)
    shortcut = null
    offered = emptyList()
  }

  /** A tap on a template the bar offers: the "/tha" typed so far goes, and the template takes its place. */
  private fun expand(template: KbTemplate) {
    typedShortcut()?.let { removeShortcut(it) }
    useTemplate(template)
  }

  /**
   * A space after a template's own shortcut: "/thanks" goes and the template takes its place. The very next delete
   * puts the shortcut back, in case those words were meant. A template that asks for a first name asks first, and
   * then there's nothing to take back.
   */
  private fun swapIn(template: KbTemplate, typed: String) {
    removeShortcut(typed)
    lastSpaceAt = 0
    useTemplate(template)
    if (!template.asks) swapped = "/$typed" to template.fill("")
  }

  /** The bar while a shortcut is typed: the templates it could be, the likeliest first, then the usual button. */
  private fun shortcutBar(row: LinearLayout) {
    val chips = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    offered.forEach { t ->
      chips.addView(LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(11), 0, dp(11), 0)
        background = rounded(0xFFFFFFFF.toInt(), 11f)
        contentDescription = if (t.shortcut == null) t.name else "${t.name}. /${t.shortcut}"
        addView(TextView(context).apply {
          text = t.name
          textSize = 14.5f
          typeface = Typeface.DEFAULT_BOLD
          setTextColor(palette.ink)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.END
          maxWidth = dp(170)
        })
        if (t.shortcut != null) {
          addView(TextView(context).apply {
            text = "/${t.shortcut}"
            textSize = 12.5f
            setTextColor(palette.accent)
            setSingleLine()
            setPadding(dp(6), 0, 0, 0)
          })
        }
        setOnClickListener {
          buzz(it)
          expand(t)
        }
      }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT).apply {
        setMargins(0, 0, dp(6), 0)
      })
    }
    row.addView(HorizontalScrollView(context).apply {
      isHorizontalScrollBarEnabled = false
      isFillViewport = true
      addView(chips, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
    row.addView(FrameLayout(context).apply {
      contentDescription = word("toContent", Own.toContent)
      addView(ImageView(context).apply {
        setImageResource(R.drawable.hfos_kb_mark)
        scaleType = ImageView.ScaleType.FIT_CENTER
      }, FrameLayout.LayoutParams(dp(25), dp(25), Gravity.CENTER))
      setOnClickListener {
        buzz(it)
        showContent()
      }
    }, LinearLayout.LayoutParams(dp(46), ViewGroup.LayoutParams.MATCH_PARENT).apply { setMargins(dp(2), 0, 0, 0) })
  }

  // ---------- emoji ----------

  /** The smiley key is there once the app's copy has the emoji (app 1.0.2 and later). */
  private fun hasEmoji(): Boolean = (data as? KbLoad.Ready)?.emoji?.isNotEmpty() == true

  /** The smiley key: the emoji, in place of the letters. */
  private fun startEmoji() {
    if (emojiGroups.isEmpty()) emojiGroups = splitEmoji((data as? KbLoad.Ready)?.emoji.orEmpty())
    if (emojiGroups.isEmpty()) return
    usedEmoji = KeyboardStore.emojiUsed(context)
    recentEmoji = usedEmoji
    clearEmoji()
    emojiGroup = if (recentEmoji.isEmpty()) emojiGroups.first().id else RECENT
    swapped = null
    mode = Mode.EMOJI
    redraw()
  }

  /** ABC under the emoji: back to the letters. */
  private fun leaveEmoji() {
    clearEmoji()
    mode = Mode.KEYS
    layer = Layer.LETTERS
    shift = if (host.wantsCapital()) Shift.ONCE else Shift.OFF
    readShortcut()
    redraw()
  }

  private fun clearEmoji() {
    emojiSearching = false
    emojiQuery.setLength(0)
  }

  /** One emoji a line: the emoji, a space, then its search words. An emoji this phone's font can't draw is left out. */
  private fun splitEmoji(sent: List<KbEmojiGroup>): List<EmojiGroup> {
    val paint = Paint()
    return sent.mapNotNull { group ->
      val emoji = group.list.split('\n').mapNotNull { line ->
        val parts = line.split(' ').filter { it.isNotEmpty() }
        val first = parts.firstOrNull()
        if (first == null || !paint.hasGlyph(first)) null else Emoji(first, parts.drop(1))
      }
      if (emoji.isEmpty()) null else EmojiGroup(group.id, group.name, group.icon, emoji)
    }
  }

  /** The emoji in the grid: the ones used lately, or the group picked. */
  private fun shownEmoji(): List<String> =
    if (emojiGroup == RECENT) recentEmoji
    else emojiGroups.firstOrNull { it.id == emojiGroup }?.emoji?.map { it.emoji }.orEmpty()

  private fun pickEmojiGroup(id: String) {
    recentEmoji = usedEmoji
    emojiGroup = id
    drawBody()
  }

  /** An emoji goes in where the cursor is. The emoji stay up, so a second one can follow it. */
  private fun useEmoji(emoji: String) {
    host.type(emoji)
    usedEmoji = KeyboardStore.useEmoji(context, emoji)
  }

  /** A tap on Search emoji: the letters come up, typing into its box. */
  private fun startEmojiSearch() {
    recentEmoji = usedEmoji
    emojiQuery.setLength(0)
    emojiSearching = true
    layer = Layer.LETTERS
    shift = Shift.OFF
    redraw()
  }

  /** Cancel, or Done on the letters: back to the grid. */
  private fun endEmojiSearch() {
    clearEmoji()
    recentEmoji = usedEmoji
    if (emojiGroup == RECENT && recentEmoji.isEmpty()) emojiGroup = emojiGroups.firstOrNull()?.id ?: ""
    layer = Layer.LETTERS
    redraw()
  }

  /**
   * The emoji with a word that starts with each word typed. With nothing typed yet: the ones used lately, then the
   * first of the list.
   */
  private fun foundEmoji(): List<String> {
    val wanted = emojiQuery.split(' ').filter { it.isNotEmpty() }
    if (wanted.isEmpty()) {
      val first = emojiGroups.firstOrNull()?.emoji.orEmpty().map { it.emoji }
      return (recentEmoji + first).distinct().take(EMOJI_FOUND)
    }
    val found = ArrayList<String>()
    for (group in emojiGroups) {
      for (e in group.emoji) {
        if (wanted.all { word -> e.words.any { it.startsWith(word) } }) {
          found.add(e.emoji)
          if (found.size >= EMOJI_FOUND) return found
        }
      }
    }
    return found
  }

  /**
   * The bar over the emoji: a box to find one by name, and the way back to the letters. While searching, the words
   * typed with the letters below.
   */
  private fun emojiBar(row: LinearLayout) {
    val label = word("emojiSearch", Own.emojiSearch)
    if (emojiSearching) {
      val box = whiteBox()
      box.addView(icon(R.drawable.hfos_kb_search, palette.placeholder, 18), LinearLayout.LayoutParams(dp(18), dp(18))
        .apply { setMargins(0, 0, dp(8), 0) })
      if (emojiQuery.isEmpty()) {
        box.addView(caret())
        box.addView(TextView(context).apply {
          text = label
          textSize = 16f
          setTextColor(palette.placeholder)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.END
        })
      } else {
        box.addView(TextView(context).apply {
          text = emojiQuery.toString()
          textSize = 16f
          setTextColor(palette.ink)
          setSingleLine()
          ellipsize = TextUtils.TruncateAt.START
        })
        box.addView(caret())
      }
      row.addView(box, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
      row.addView(barButton(word("cancel", Own.cancel), filled = false) { endEmojiSearch() })
      return
    }
    row.addView(LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(11), 0, dp(11), 0)
      background = rounded(palette.field, 11f)
      contentDescription = label
      addView(icon(R.drawable.hfos_kb_search, palette.onBar2, 18), LinearLayout.LayoutParams(dp(18), dp(18))
        .apply { setMargins(0, 0, dp(8), 0) })
      addView(TextView(context).apply {
        text = label
        textSize = 16f
        setTextColor(palette.onBar2)
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.END
      })
      setOnClickListener {
        buzz(it)
        startEmojiSearch()
      }
    }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
    row.addView(FrameLayout(context).apply {
      contentDescription = word("toLetters", Own.toLetters)
      addView(icon(R.drawable.hfos_kb_keyboard, palette.onBar, 26), FrameLayout.LayoutParams(dp(26), dp(26), Gravity.CENTER))
      setOnClickListener {
        buzz(it)
        leaveEmoji()
      }
    }, LinearLayout.LayoutParams(dp(46), ViewGroup.LayoutParams.MATCH_PARENT).apply { setMargins(dp(8), 0, 0, 0) })
  }

  /**
   * Below the bar: the emoji of one group over the buttons for the groups, or, while searching, what was found over
   * the letters.
   */
  private fun emojiPanel(): View {
    val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    if (emojiSearching) {
      val holder = FrameLayout(context)
      strip = holder
      drawStrip()
      column.addView(holder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(if (landscape) 58 else 72)))
      column.addView(keys(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
      return column
    }
    column.addView(emojiGrid(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    column.addView(View(context).apply { setBackgroundColor(palette.divider) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
    column.addView(emojiTabs(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, tabHeight()))
    return column
  }

  /** An emoji to tap: a little darker while pressed, so the tap is felt. */
  private fun emojiKey(emoji: String, size: Float): TextView = TextView(context).apply {
    text = emoji
    textSize = size
    gravity = Gravity.CENTER
    setTextColor(palette.text)
    includeFontPadding = false
    background = StateListDrawable().apply {
      addState(intArrayOf(android.R.attr.state_pressed), rounded(palette.keyDown, 8f))
      addState(intArrayOf(), rounded(0x00000000, 8f))
    }
    setOnClickListener {
      buzz(it)
      useEmoji(emoji)
    }
  }

  /** One group's emoji under its name. A tap types one, and the grid stays for the next. */
  private fun emojiGrid(): View {
    val across = if (landscape) 14 else 8
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(4), 0, dp(4), dp(4))
    }
    column.addView(TextView(context).apply {
      text = if (emojiGroup == RECENT) word("emojiRecent", Own.emojiRecent)
      else emojiGroups.firstOrNull { it.id == emojiGroup }?.name ?: ""
      textSize = 11.5f
      typeface = Typeface.DEFAULT_BOLD
      setTextColor(palette.text2)
      setSingleLine()
      setPadding(dp(6), dp(6), dp(6), dp(2))
    })
    shownEmoji().chunked(across).forEach { line ->
      val row = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
      line.forEach { row.addView(emojiKey(it, if (landscape) 22f else 25f), LinearLayout.LayoutParams(0, dp(if (landscape) 36 else 42), 1f)) }
      repeat(across - line.size) { row.addView(View(context), LinearLayout.LayoutParams(0, 1, 1f)) }
      column.addView(row)
    }
    return ScrollView(context).apply {
      isVerticalScrollBarEnabled = true
      addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
  }

  /** What the search found, in a row over the letters. */
  private fun emojiStrip(): View {
    val found = foundEmoji()
    if (found.isEmpty()) return hint(word("emojiNone", Own.emojiNone))
    val row = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(6), dp(4), dp(6), dp(4))
    }
    found.forEach { row.addView(emojiKey(it, 26f), LinearLayout.LayoutParams(dp(46), ViewGroup.LayoutParams.MATCH_PARENT)) }
    return HorizontalScrollView(context).apply {
      isHorizontalScrollBarEnabled = false
      addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
  }

  /**
   * Along the bottom of the emoji: ABC back to the letters (where the next-keyboard key is), the ones used lately and
   * each group, and delete.
   */
  private fun emojiTabs(): View {
    val bar = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(dp(4), 0, dp(4), 0)
    }
    bar.addView(TextView(context).apply {
      text = word("letters", Own.letters)
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setTextColor(palette.text)
      setSingleLine()
      contentDescription = word("toLetters", Own.toLetters)
      setOnClickListener {
        buzz(it)
        leaveEmoji()
      }
    }, LinearLayout.LayoutParams(dp(48), ViewGroup.LayoutParams.MATCH_PARENT))
    val tabs = ArrayList<Triple<String, String, String>>()
    if (recentEmoji.isNotEmpty()) tabs.add(Triple(RECENT, word("emojiRecent", Own.emojiRecent), "🕒"))
    emojiGroups.forEach { tabs.add(Triple(it.id, it.name, it.icon)) }
    for ((id, label, picture) in tabs) {
      val on = id == emojiGroup
      bar.addView(FrameLayout(context).apply {
        contentDescription = label
        isSelected = on
        addView(TextView(context).apply {
          text = picture
          textSize = if (landscape) 15f else 16f
          gravity = Gravity.CENTER
          setTextColor(palette.text)
          includeFontPadding = false
          background = if (on) rounded(palette.accentSoft, 9f) else null
        }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(32), Gravity.CENTER).apply {
          setMargins(dp(1), 0, dp(1), 0)
        })
        setOnClickListener {
          buzz(it)
          pickEmojiGroup(id)
        }
      }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
    }
    bar.addView(deleteButton(), LinearLayout.LayoutParams(dp(56), ViewGroup.LayoutParams.MATCH_PARENT))
    return bar
  }

  // ---------- drawing helpers ----------

  private fun dp(value: Int): Int = (value * density).toInt()

  private fun isDark(): Boolean =
    context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

  private fun rounded(color: Int, radius: Float): GradientDrawable = GradientDrawable().apply {
    setColor(color)
    cornerRadius = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, radius, context.resources.displayMetrics)
  }

  /** A rounded face with a hairline shadow under it, as the keys have on the phone's own keyboard. */
  private fun lifted(color: Int, radius: Float): Drawable =
    LayerDrawable(arrayOf(rounded(palette.shadow, radius), rounded(color, radius))).apply {
      setLayerInset(1, 0, 0, 0, dp(1).coerceAtLeast(1))
    }

  /** One of the keyboard's icons (res/drawable/hfos_kb_*.xml, white), in `color`. */
  private fun icon(drawable: Int, color: Int, size: Int): ImageView = ImageView(context).apply {
    setImageResource(drawable)
    setColorFilter(color, PorterDuff.Mode.SRC_IN)
    scaleType = ImageView.ScaleType.FIT_CENTER
    layoutParams = LinearLayout.LayoutParams(dp(size), dp(size))
  }

  private companion object {
    /** The bar on top, and the panel below it: four rows of keys, or the templates and links in their place. */
    const val TOP = 54
    const val BODY = 236
    const val TOP_LANDSCAPE = 46
    const val BODY_LANDSCAPE = 168

    /** Sliding along the space bar: how far before it's a slide and not a tap, and how far for each character. */
    const val SLIDE_START = 16
    const val SLIDE_STEP = 9

    /** As many characters as HandsFreeOS takes: core's KEYBOARD_ASK_MAX and KEYBOARD_COPIED_MAX. */
    const val ASK_MAX = 600
    const val COPIED_MAX = 4000

    /** Core's KEYBOARD_SHORTCUT.max, and how many templates the bar offers for a shortcut. */
    const val SHORTCUT_MAX = 24
    const val OFFER_MAX = 8

    /** The ones used lately, among the emoji's groups; and how many a search shows. */
    const val RECENT = "recent"
    const val EMOJI_FOUND = 60
  }
}
