package expo.modules.taskalarms

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.RingtoneManager
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import kotlin.math.roundToInt

/** Every notification of this module, and what its buttons do. */
object AlarmNotifications {
  private const val REMINDERS = "task-reminders"
  private const val ALARMS = "task-alarms"
  private const val INSISTENT_ALARMS = "task-alarms-insistent"

  // Ids under the task's key as the tag.
  private const val REMINDER = 1
  private const val REFUSED = 2

  /** `quiet`: update it, or put it back, without a sound or popping up. */
  fun showReminder(context: Context, item: AlarmItem, quiet: Boolean = false) {
    val notification = base(context, REMINDERS, item)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setContentText("${startsIn(item)}. Already done?")
      .setContentIntent(openApp(context))
      .setSilent(quiet)
      .addAction(0, "Check off", AlarmReceiver.pendingIntent(context, AlarmReceiver.CHECK_OFF, item.key))
      .build()
    notify(context, item.key, REMINDER, notification)
  }

  /** The alarm's own notification. Opens the alarm screen by itself when the phone is locked or its screen is off. */
  fun alarm(context: Context, item: AlarmItem): Notification {
    createChannels(context)
    return alarmBuilder(context, ALARMS, item).build()
  }

  /** For when Android won't let the service run: the notification itself plays the alarm sound until it's answered. */
  fun showInsistentAlarm(context: Context, item: AlarmItem) {
    val notification = alarmBuilder(context, INSISTENT_ALARMS, item)
      .setSound(alarmSound, AudioManager.STREAM_ALARM)
      .setTimeoutAfter(Ringing.LIMIT_MS)
      .build()
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    notify(context, null, alarmId(item.key), notification)
  }

  fun showRefused(context: Context, key: String, title: String, reason: String) {
    val notification = base(context, REMINDERS)
      .setCategory(NotificationCompat.CATEGORY_ERROR)
      .setContentTitle("Couldn’t check off $title")
      .setContentText(reason)
      .setContentIntent(openApp(context))
      .setAutoCancel(true)
      .build()
    notify(context, key, REFUSED, notification)
  }

  fun cancel(context: Context, key: String) {
    val manager = NotificationManagerCompat.from(context)
    manager.cancel(key, REMINDER)
    manager.cancel(key, REFUSED)
  }

  fun cancelAlarm(context: Context, key: String) = NotificationManagerCompat.from(context).cancel(alarmId(key))

  /** Its own id per task, so that a newer alarm is a new notification and opens the alarm screen again. Never 0, which services can't use. */
  fun alarmId(key: String): Int = key.hashCode() or 1

  fun openApp(context: Context): PendingIntent =
    PendingIntent.getActivity(context, 0, context.packageManager.getLaunchIntentForPackage(context.packageName)!!, PendingIntent.FLAG_IMMUTABLE)

  /** `Starts in 5 minutes` */
  fun startsIn(item: AlarmItem): String {
    val minutes = ((item.startsAt - System.currentTimeMillis()) / 60_000.0).roundToInt()
    return when {
      minutes > 1 -> "Starts in $minutes minutes"
      minutes == 1 -> "Starts in 1 minute"
      minutes == 0 -> "Starts now"
      else -> "Already started"
    }
  }

  private val alarmSound get() = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)

  private fun base(context: Context, channel: String) = NotificationCompat.Builder(context, channel)
    .setSmallIcon(R.drawable.task_alarms_icon)
    .setColor(ContextCompat.getColor(context, R.color.task_alarms_ink))
    .setPriority(NotificationCompat.PRIORITY_MAX)
    // The lock screen has the whole list on it anyway.
    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

  private fun base(context: Context, channel: String, item: AlarmItem) =
    base(context, channel).setContentTitle("${item.title} at ${item.timeLabel}")

  private fun alarmBuilder(context: Context, channel: String, item: AlarmItem): NotificationCompat.Builder {
    val screen = PendingIntent.getActivity(context, 0, Intent(context, AlarmActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    val dismiss = AlarmReceiver.pendingIntent(context, AlarmReceiver.DISMISS, item.key)
    return base(context, channel, item)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setContentText(startsIn(item))
      .setContentIntent(screen)
      .setFullScreenIntent(screen, true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setOngoing(true)
      // From Android 14 even an ongoing notification can be swiped away.
      .setDeleteIntent(dismiss)
      .addAction(0, "Dismiss", dismiss)
      .addAction(0, "Check off", AlarmReceiver.pendingIntent(context, AlarmReceiver.CHECK_OFF, item.key))
  }

  // Without the permission Android drops the notification, which the app's setup screen warns about.
  @SuppressLint("MissingPermission")
  private fun notify(context: Context, tag: String?, id: Int, notification: Notification) {
    createChannels(context)
    NotificationManagerCompat.from(context).notify(tag, id, notification)
  }

  private fun createChannels(context: Context) {
    val high = NotificationManagerCompat.IMPORTANCE_HIGH
    val alarmAudio = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
    NotificationManagerCompat.from(context).createNotificationChannelsCompat(
      listOf(
        NotificationChannelCompat.Builder(REMINDERS, high).setName("Before a task").setVibrationEnabled(true).build(),
        // AlarmService makes the sound.
        NotificationChannelCompat.Builder(ALARMS, high).setName("Alarms").setSound(null, null).build(),
        NotificationChannelCompat.Builder(INSISTENT_ALARMS, high).setName("Alarms (backup)")
          .setSound(alarmSound, alarmAudio).setVibrationEnabled(true).build()
      )
    )
  }
}
