package expo.modules.hfoskeyboard

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * A sign-in the app keeps for the keyboard (docs/phone-keyboard.md, "Going online"): sealed with a key that never
 * leaves the phone's key store (AES-256-GCM), then kept, sealed, in the preferences file the keyboard already reads.
 * The app writes it when the person turns Search everything on and removes it when they turn it off or sign out; the
 * keyboard, part of the app on Android, reads it and writes it back each time it renews.
 *
 * Nothing here is backed up or moved to a new phone: the app's backup rules leave preferences out, and the key can't
 * leave this phone anyway, so a copy of the sealed value opens nowhere else.
 */
object SecretStore {
  private const val KEY_STORE = "AndroidKeyStore"
  private const val ALIAS = "hfos_keyboard_secret"
  private const val PREFERENCES = "hfos_shared"
  private const val IV_BYTES = 12
  private const val TAG_BITS = 128
  private val NAME = Regex("^[a-z0-9-]{1,40}$")

  /** Sealed values sit beside the plain ones under a name the app's plain `write` can never reach (it takes no dot). */
  private fun sealedName(key: String) = "$key.sealed"

  private fun secretKey(): SecretKey {
    val store = KeyStore.getInstance(KEY_STORE).apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEY_STORE)
    generator.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    return generator.generateKey()
  }

  /** Saves the value sealed under the key, or removes it with null. False when it couldn't. */
  @Synchronized
  fun write(context: Context, key: String, value: String?): Boolean {
    if (!NAME.matches(key)) return false
    val prefs = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    if (value == null) return prefs.edit().remove(sealedName(key)).commit()
    return try {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, secretKey())
      val sealed = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
      prefs.edit().putString(sealedName(key), Base64.encodeToString(sealed, Base64.NO_WRAP)).commit()
    } catch (e: Exception) {
      false
    }
  }

  /** The value saved under the key, or null: nothing there, or it can't be opened (the key store was reset). */
  @Synchronized
  fun read(context: Context, key: String): String? {
    if (!NAME.matches(key)) return null
    val saved = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
      .getString(sealedName(key), null) ?: return null
    return try {
      val sealed = Base64.decode(saved, Base64.NO_WRAP)
      if (sealed.size <= IV_BYTES) return null
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(TAG_BITS, sealed, 0, IV_BYTES))
      String(cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES), Charsets.UTF_8)
    } catch (e: Exception) {
      null
    }
  }
}
