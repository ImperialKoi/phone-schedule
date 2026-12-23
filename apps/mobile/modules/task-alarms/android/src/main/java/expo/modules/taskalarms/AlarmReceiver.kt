package expo.modules.taskalarms

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationManagerCompat

/**
 * Where alarms go off and the notifications' buttons arrive. Also hears from
 * Android when the alarms need setting again: after a restart, an app update,
 * a clock or time-zone change, or when exact alarms are switched on.
 */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(receiverContext: Context, intent: Intent) {
    val context = receiverContext.applicationContext
    val key = intent.data?.schemeSpecificPart.orEmpty()
    when (intent.action) {
      NOTIFY -> AlarmScheduler.item(context, key)?.let { AlarmNotifications.showReminder(context, it) }
      RING -> AlarmScheduler.item(context, key)?.let {
        // Without notifications there'd be no button to stop it with.
        if (NotificationManagerCompat.from(context).areNotificationsEnabled()) Ringing.start(context, it)
      }
      DISMISS -> Ringing.stop(context, key)
      CHECK_OFF -> AlarmScheduler.checkOff(context, key)
      else -> AlarmScheduler.reschedule(context, restarted = intent.action in setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED))
    }
  }

  companion object {
    const val NOTIFY = "expo.modules.taskalarms.NOTIFY"
    const val RING = "expo.modules.taskalarms.RING"
    const val DISMISS = "expo.modules.taskalarms.DISMISS"
    const val CHECK_OFF = "expo.modules.taskalarms.CHECK_OFF"

    /** One per action and task. */
    fun pendingIntent(context: Context, action: String, key: String): PendingIntent =
      PendingIntent.getBroadcast(context, 0, intent(context, action, key), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun existingPendingIntent(context: Context, action: String, key: String): PendingIntent? =
      PendingIntent.getBroadcast(context, 0, intent(context, action, key), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)

    private fun intent(context: Context, action: String, key: String) =
      Intent(action, Uri.fromParts("task-alarm", key, null), context, AlarmReceiver::class.java)
  }
}
