package expo.modules.taskalarms

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.ServiceCompat
import org.json.JSONObject

/** Keeps the app running while an alarm sounds. */
class AlarmService : Service() {
  private val sound by lazy { AlarmSound(this) }
  private var lastStartId = 0
  private val onChange: () -> Unit = {
    if (Ringing.item == null) finish() else if (Ringing.silenced) sound.stop()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    Ringing.listeners += onChange
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    lastStartId = startId
    val item = AlarmItem.fromJson(JSONObject(intent!!.getStringExtra(ITEM)!!))
    // First, and even if the alarm was stopped already: Android crashes an app whose service doesn't do this.
    try {
      ServiceCompat.startForeground(
        this,
        AlarmNotifications.alarmId(item.key),
        AlarmNotifications.alarm(this, item),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED
      )
    } catch (_: RuntimeException) {
      if (Ringing.item?.key == item.key) AlarmNotifications.showInsistentAlarm(this, item)
      stopSelf(startId)
      return START_NOT_STICKY
    }
    if (Ringing.item == null) finish() else if (!Ringing.silenced) sound.start()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    Ringing.listeners -= onChange
    sound.stop()
  }

  private fun finish() {
    sound.stop()
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    // Not if another alarm has just asked for the service.
    stopSelf(lastStartId)
  }

  companion object {
    private const val ITEM = "item"

    fun intent(context: Context, item: AlarmItem): Intent =
      Intent(context, AlarmService::class.java).putExtra(ITEM, item.toJson().toString())
  }
}
