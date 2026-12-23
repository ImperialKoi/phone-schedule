package expo.modules.taskalarms

import android.content.Context
import android.util.Log
import expo.modules.backgroundtask.BackgroundTaskConsumer
import expo.modules.backgroundtask.BackgroundTaskScheduler
import expo.modules.interfaces.taskManager.TaskServiceProviderHelper
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Shows a tick-off in the app, and on the lock screen if that updates by itself. If it fails, they catch up at the next refresh. */
object AppRefresh {
  private const val TAG = "TaskAlarms"
  private const val LIMIT_S = 60L

  /** Waits until the lock screen is redrawn, for at most `LIMIT_S`. Not on the main thread. */
  fun run(context: Context) {
    attempt { TaskAlarmsModule.checkedOffListeners.forEach { it() } }
    // With the app open, its listener is enough.
    if (!BackgroundTaskScheduler.inForeground) attempt { runBackgroundTask(context) }
  }

  private fun attempt(step: () -> Unit) {
    try {
      step()
    } catch (e: Exception) {
      Log.w(TAG, "Couldn't refresh the app after a tick-off", e)
    }
  }

  /**
   * Runs the app's own background task (src/wallpaperTask.ts), starting its
   * JavaScript if needed. BackgroundTaskScheduler.runTasks does the same, but
   * also schedules another periodic run each time.
   */
  private fun runBackgroundTask(context: Context) {
    val consumers = TaskServiceProviderHelper.getTaskServiceImpl(context)
      ?.getTaskConsumers(context.packageName)
      .orEmpty()
      .filterIsInstance<BackgroundTaskConsumer>()
    val running = CountDownLatch(consumers.size)
    consumers.forEach { it.executeTask { running.countDown() } }
    running.await(LIMIT_S, TimeUnit.SECONDS)
  }
}
