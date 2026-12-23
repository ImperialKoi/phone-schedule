package expo.modules.taskalarms

import android.app.AlarmManager
import android.content.Context
import android.text.format.DateFormat
import java.util.Date

/** Decides what goes off when, and keeps Android's alarms in step with it. */
object AlarmScheduler {
  /** Replaces the list, unless a more recent one got here first. `asOf`: it has every change made before then. */
  @Synchronized
  fun sync(context: Context, token: String, items: List<AlarmItem>, asOf: Long) {
    val old = AlarmStore.read(context)
    val now = System.currentTimeMillis()
    // One from the future is from before the clock was set back.
    if (old.asOf in (asOf + 1)..now) return
    val test = old.items.filter { it.isTest && now < it.alarmAt + Ringing.LIMIT_MS }
    replace(
      context,
      old,
      old.copy(
        token = token,
        items = items + test,
        // The other tick-offs are in this list already.
        confirmed = old.confirmed.filterValues { it in asOf..now },
        asOf = asOf
      )
    )
  }

  /** Forgets everything but the tick-offs that are still on their way to the server. */
  @Synchronized
  fun clear(context: Context) {
    val old = AlarmStore.read(context)
    replace(context, old, AlarmState(pending = old.pending, confirmed = old.confirmed))
  }

  /** A made-up task that isn't on the server: its notification in 5 s, its alarm in 15 s. */
  @Synchronized
  fun test(context: Context) {
    val now = System.currentTimeMillis()
    val startsAt = now + 5 * 60_000
    val item = AlarmItem(
      key = "test",
      title = "Test alarm",
      timeLabel = DateFormat.getTimeFormat(context).format(Date(startsAt)),
      startsAt = startsAt,
      notifyAt = now + 5_000,
      alarmAt = now + 15_000
    )
    val old = AlarmStore.read(context)
    replace(context, old, old.copy(items = old.items.filterNot { it.isTest } + item))
  }

  /** Android forgets its alarms when it restarts or the app is updated, and then also what was on screen (`restarted`). */
  @Synchronized
  fun reschedule(context: Context, restarted: Boolean) {
    for (item in AlarmStore.read(context).active) {
      schedule(context, item)
      if (restarted && item.isDue) AlarmNotifications.showReminder(context, item, quiet = true)
    }
  }

  /** The item, unless it's gone or ticked off. */
  @Synchronized
  fun item(context: Context, key: String): AlarmItem? = AlarmStore.read(context).active.find { it.key == key }

  /** Stops everything about the task at once. The server hears about it when there's a connection. */
  @Synchronized
  fun checkOff(context: Context, key: String) {
    val state = AlarmStore.read(context)
    val item = state.active.find { it.key == key }
    remove(context, key)
    when {
      item == null -> {}
      item.isTest -> AlarmStore.write(context, state.copy(items = state.items - item))
      else -> {
        AlarmStore.write(context, state.copy(pending = state.pending + key))
        CheckOffWorker.enqueue(context, item, state.token)
      }
    }
  }

  /** The server has ticked it off. */
  @Synchronized
  fun checkOffConfirmed(context: Context, key: String) {
    val state = AlarmStore.read(context)
    AlarmStore.write(
      context,
      state.copy(pending = state.pending - key, confirmed = state.confirmed + (key to System.currentTimeMillis()))
    )
  }

  /** The server refused, so the task still needs its alarm. */
  @Synchronized
  fun checkOffRefused(context: Context, key: String) {
    val state = AlarmStore.read(context)
    val new = state.copy(pending = state.pending - key)
    AlarmStore.write(context, new)
    new.active.find { it.key == key }?.let { schedule(context, it) }
  }

  private fun replace(context: Context, old: AlarmState, new: AlarmState) {
    AlarmStore.write(context, new)
    val active = new.active.associateBy { it.key }
    for (item in old.items) {
      // Also when it moved to another time: what's on screen is about the old one.
      if (active[item.key]?.startsAt != item.startsAt) remove(context, item.key)
    }
    val before = old.items.associateBy { it.key }
    for (item in active.values) {
      schedule(context, item, before[item.key])
      // Added, or moved to a time, too late for its reminder: it comes now.
      if (item.isDue && before[item.key]?.startsAt != item.startsAt) AlarmNotifications.showReminder(context, item)
    }
  }

  private fun schedule(context: Context, item: AlarmItem, before: AlarmItem? = null) {
    val now = System.currentTimeMillis()
    for ((action, time) in listOf(AlarmReceiver.NOTIFY to AlarmItem::notifyAt, AlarmReceiver.RING to AlarmItem::alarmAt)) {
      val at = time(item)
      if (at > now) {
        set(context, action, item.key, at)
      } else if (before != null && time(before) != at) {
        // An unchanged one in the past may be about to go off (Android can be late), so it's left alone.
        cancel(context, action, item.key)
      }
    }
  }

  private fun set(context: Context, action: String, key: String, at: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val intent = AlarmReceiver.pendingIntent(context, action, key)
    try {
      if (action == AlarmReceiver.RING) {
        alarms.setAlarmClock(AlarmManager.AlarmClockInfo(at, AlarmNotifications.openApp(context)), intent)
      } else {
        alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
      }
    } catch (_: SecurityException) {
      // Exact alarms are switched off, which Android 12 lets people do. This one can be some minutes late.
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    }
  }

  private fun cancel(context: Context, action: String, key: String) {
    val intent = AlarmReceiver.existingPendingIntent(context, action, key) ?: return
    context.getSystemService(AlarmManager::class.java).cancel(intent)
    intent.cancel()
  }

  private fun remove(context: Context, key: String) {
    cancel(context, AlarmReceiver.NOTIFY, key)
    cancel(context, AlarmReceiver.RING, key)
    AlarmNotifications.cancel(context, key)
    Ringing.stop(context, key)
  }
}
