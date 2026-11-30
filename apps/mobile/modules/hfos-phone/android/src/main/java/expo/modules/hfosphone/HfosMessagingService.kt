package expo.modules.hfosphone

import com.google.firebase.messaging.RemoteMessage
import com.twiliovoicereactnative.VoiceFirebaseMessagingService
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate

/**
 * Every push Firebase brings the app (30 Nov 2026). A customer's call (Twilio's push, `twi_message_type` in its data)
 * goes to Twilio's calling kit, which rings the phone with its own notification, even with the app closed; every other
 * push goes to expo-notifications exactly as when it was the only receiver. Android gives a push to one receiver only,
 * so this is the app's one (its manifest, beside this file), and app.config.ts takes out the two libraries' own.
 */
class HfosMessagingService : VoiceFirebaseMessagingService() {
  private val expoPushes by lazy { FirebaseMessagingDelegate(this) }

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    if (remoteMessage.data.containsKey("twi_message_type")) super.onMessageReceived(remoteMessage)
    else expoPushes.onMessageReceived(remoteMessage)
  }

  /** The phone's push address changed: expo-notifications tells the app, which registers it again. */
  override fun onNewToken(token: String) {
    expoPushes.onNewToken(token)
  }

  override fun onDeletedMessages() {
    expoPushes.onDeletedMessages()
  }
}
