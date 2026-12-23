package expo.modules.taskalarms

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import androidx.core.os.HandlerCompat

/**
 * The alarm that's going off. There's one at a time: a newer one takes over,
 * and the older one rings again after it.
 * The service (sound) and the alarm screen follow it through `listeners`.
 * Main thread only, except for `stop`.
 */
object Ringing {
  /** It stops by itself after this. */
  const val LIMIT_MS = 3 * 60_000L

  var item: AlarmItem? = null
    private set

  /** Interrupted by a newer one, and still to be answered. */
  private val waiting = ArrayDeque<AlarmItem>()

  /** The sound was turned off, but the alarm is still on screen. */
  var silenced = false
    private set

  val listeners = mutableSetOf<() -> Unit>()

  private val main = Handler(Looper.getMainLooper())
  private val timeout = Any()
  private var wakeLock: PowerManager.WakeLock? = null

  fun start(context: Context, item: AlarmItem) {
    // Android lets the phone sleep again as soon as the receiver returns, which may be before the service plays.
    val lock = wakeLock ?: context.getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TaskAlarms:ringing")
      .also { it.setReferenceCounted(false) }
    wakeLock = lock
    lock.acquire(LIMIT_MS)

    this.item?.let {
      if (it.key != item.key) {
        AlarmNotifications.cancelAlarm(context, it.key)
        waiting += it
      }
    }
    waiting.removeAll { it.key == item.key }
    this.item = item
    silenced = false

    // What's left when the alarm stops, or a newer one takes over, so the task can still be ticked off.
    AlarmNotifications.showReminder(context, item, quiet = true)
    try {
      ContextCompat.startForegroundService(context, AlarmService.intent(context, item))
    } catch (_: IllegalStateException) {
      // ForegroundServiceStartNotAllowedException: this alarm wasn't an exact one.
      AlarmNotifications.showInsistentAlarm(context, item)
    }

    main.removeCallbacksAndMessages(timeout)
    HandlerCompat.postDelayed(main, { stop(context, item.key) }, timeout, LIMIT_MS)
    changed()
  }

  /** Turns the sound off and leaves the rest. */
  fun silence(context: Context) {
    val item = item ?: return
    silenced = true
    // Only there without the service, where the notification makes the sound.
    AlarmNotifications.cancelAlarm(context, item.key)
    changed()
  }

  /** Ends this task's alarm, and goes on with one that it interrupted. */
  fun stop(context: Context, key: String) {
    if (Looper.myLooper() != main.looper) {
      main.post { stop(context, key) }
      return
    }
    AlarmNotifications.cancelAlarm(context, key)
    waiting.removeAll { it.key == key }
    if (item?.key != key) return
    item = null
    waiting.removeLastOrNull()?.let { return start(context, it) }
    main.removeCallbacksAndMessages(timeout)
    wakeLock?.release()
    changed()
  }

  private fun changed() = listeners.toList().forEach { it() }
}
