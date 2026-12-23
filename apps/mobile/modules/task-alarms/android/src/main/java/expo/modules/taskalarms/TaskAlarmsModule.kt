package expo.modules.taskalarms

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.CopyOnWriteArraySet

class TaskAlarmsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private val onCheckedOff: () -> Unit = { sendEvent(CHECKED_OFF) }

  override fun definition() = ModuleDefinition {
    Name("TaskAlarms")

    Events(CHECKED_OFF)

    OnStartObserving(CHECKED_OFF) { checkedOffListeners += onCheckedOff }

    OnStopObserving(CHECKED_OFF) { checkedOffListeners -= onCheckedOff }

    OnDestroy { checkedOffListeners -= onCheckedOff }

    AsyncFunction("sync") { token: String, items: List<AlarmItem>, asOf: Long ->
      AlarmScheduler.sync(context, token, items, asOf)
    }

    AsyncFunction("clear") { -> AlarmScheduler.clear(context) }

    AsyncFunction("test") { -> AlarmScheduler.test(context) }

    Function("status") { -> AlarmSettings.status(context) }

    Function("openSettings") { which: String -> AlarmSettings.open(context, which) }
  }

  companion object {
    private const val CHECKED_OFF = "onCheckedOff"

    /** The running app's, if there is one. Called when a tick-off made outside it has reached the server. */
    val checkedOffListeners = CopyOnWriteArraySet<() -> Unit>()
  }
}
