package expo.modules.hfoskeyboard

import android.inputmethodservice.InputMethodService
import android.os.Build
import android.text.InputType
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager

/**
 * The HandsFreeOS keyboard on Android (docs/phone-keyboard.md): letters, numbers and symbols, plus a row on top that
 * types the business's templates and links. It reads the copy the app keeps, and the person's choices for it
 * (KeyboardStore), each time it opens, and never keeps or sends anything typed into another app. It goes online only
 * once the person turns on Search everything in the app, and then sends only what they type in its own search or Ask
 * box, and what they copied when they tap Use what I copied (KeyboardOnline).
 */
class HfosKeyboardService : InputMethodService(), BoardHost {
  private var board: KeyboardBoard? = null

  override fun onCreateInputView(): View {
    val created = KeyboardBoard(this, this)
    board = created
    return created.root
  }

  override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
    super.onStartInputView(info, restarting)
    val shown = board
    if (restarting && shown != null && shown.isOpen) {
      shown.sameField()
      return
    }
    val data = KeyboardStore.load(this)
    val business = if (data is KbLoad.Ready) KeyboardStore.businessToShow(this, data) else null
    board?.open(data, business, KeyboardStore.choices(this), KeyboardOnline.config(this))
  }

  override fun onFinishInputView(finishingInput: Boolean) {
    board?.close()
    super.onFinishInputView(finishingInput)
  }

  /**
   * The cursor moved, by the keyboard's own typing or a tap in the field: the bar follows a template shortcut being
   * typed there ("/tha").
   */
  override fun onUpdateSelection(
    oldSelStart: Int,
    oldSelEnd: Int,
    newSelStart: Int,
    newSelEnd: Int,
    candidatesStart: Int,
    candidatesEnd: Int,
  ) {
    super.onUpdateSelection(oldSelStart, oldSelEnd, newSelStart, newSelEnd, candidatesStart, candidatesEnd)
    board?.cursorMoved()
  }

  /** Never the full-screen editor in landscape: the row on top needs the field beside it. */
  override fun onEvaluateFullscreenMode(): Boolean = false

  // ---------- what the board asks for ----------

  override fun type(text: String) {
    currentInputConnection?.commitText(text, 1)
  }

  override fun deleteBackward() {
    val connection = currentInputConnection ?: return
    val selected = connection.getSelectedText(0)
    if (!selected.isNullOrEmpty()) connection.commitText("", 1)
    else sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL)
  }

  /** Takes out that many characters before the cursor at once: a typed shortcut, or the template it became. */
  override fun deleteBefore(count: Int) {
    if (count > 0) currentInputConnection?.deleteSurroundingText(count, 0)
  }

  /** Return: the field's own action (Send, Search, Go) where it has one, else a new line. */
  override fun enter() {
    sendKeyChar('\n')
  }

  override fun before(count: Int): String =
    currentInputConnection?.getTextBeforeCursor(count, 0)?.toString() ?: ""

  /**
   * One character left or right, as the arrow keys move it: a whole emoji at a time, and the right way round in
   * right-to-left text. At either end of the text it stays put (an arrow key there would leave the field).
   */
  override fun moveCursor(left: Boolean): Boolean {
    val connection = currentInputConnection ?: return false
    val beside = if (left) connection.getTextBeforeCursor(1, 0) else connection.getTextAfterCursor(1, 0)
    if (beside.isNullOrEmpty() && connection.getSelectedText(0).isNullOrEmpty()) return false
    sendDownUpKeyEvents(if (left) KeyEvent.KEYCODE_DPAD_LEFT else KeyEvent.KEYCODE_DPAD_RIGHT)
    return true
  }

  override fun wantsCapital(): Boolean {
    val info = currentInputEditorInfo ?: return false
    val connection = currentInputConnection ?: return false
    if (info.inputType and InputType.TYPE_MASK_CLASS != InputType.TYPE_CLASS_TEXT) return false
    return connection.getCursorCapsMode(info.inputType) != 0
  }

  /** Back to the keyboard used before this one, or the phone's picker when there isn't one. */
  override fun nextKeyboard() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && switchToPreviousInputMethod()) return
    pickKeyboard()
  }

  override fun pickKeyboard() {
    (getSystemService(INPUT_METHOD_SERVICE) as? InputMethodManager)?.showInputMethodPicker()
  }

  override fun enterLabel(): String {
    val info = currentInputEditorInfo ?: return "↵"
    if (info.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION != 0) return "↵"
    if (info.inputType and InputType.TYPE_TEXT_FLAG_MULTI_LINE != 0) return "↵"
    return when (info.imeOptions and EditorInfo.IME_MASK_ACTION) {
      EditorInfo.IME_ACTION_GO -> "Go"
      EditorInfo.IME_ACTION_SEARCH -> "Search"
      EditorInfo.IME_ACTION_SEND -> "Send"
      EditorInfo.IME_ACTION_NEXT -> "Next"
      EditorInfo.IME_ACTION_DONE -> "Done"
      else -> "↵"
    }
  }
}
