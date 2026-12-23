package expo.modules.taskalarms

import android.app.AlarmManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.app.AlarmManagerCompat
import androidx.core.app.NotificationManagerCompat

/** What the phone lets the module do, and the settings pages to change it. */
object AlarmSettings {
  fun status(context: Context): Map<String, Boolean> {
    val notifications = NotificationManagerCompat.from(context)
    return mapOf(
      "notifications" to notifications.areNotificationsEnabled(),
      "exactAlarms" to AlarmManagerCompat.canScheduleExactAlarms(context.getSystemService(AlarmManager::class.java)),
      "fullScreen" to notifications.canUseFullScreenIntent()
    )
  }

  /** Opens the app's own settings page when the phone doesn't have the one asked for. */
  fun open(context: Context, which: String) {
    val app = Uri.fromParts("package", context.packageName, null)
    val page = when (which) {
      "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      "exactAlarms" -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app)
      "fullScreen" -> Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app)
      // Xiaomi's "Other permissions": "Show on Lock screen" and "Open new windows while running in the background".
      "xiaomi" -> Intent("miui.intent.action.APP_PERM_EDITOR").putExtra("extra_pkgname", context.packageName)
      else -> throw IllegalArgumentException("No settings page called $which")
    }
    try {
      context.startActivity(page.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: Exception) {
      if (e !is ActivityNotFoundException && e !is SecurityException) throw e
      context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
