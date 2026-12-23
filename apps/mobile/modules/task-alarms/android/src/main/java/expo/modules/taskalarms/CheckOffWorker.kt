package expo.modules.taskalarms

import android.content.Context
import android.os.Build
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/** Ticks a task off on the server. Android runs it when there's a connection, and again if it fails. */
class CheckOffWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val key = inputData.getString(KEY)!!
    val status = try {
      patch(inputData.getString(URL)!!, inputData.getString(TOKEN)!!)
    } catch (e: IOException) {
      Log.w(TAG, "Couldn't reach the server", e)
      return Result.retry()
    }
    return when (status) {
      // 404: the task no longer exists, so there's nothing left to tick off.
      in 200..299, 404 -> {
        AlarmScheduler.checkOffConfirmed(applicationContext, key)
        AppRefresh.run(applicationContext)
        Result.success()
      }
      // 409: too many changes were being saved at once.
      408, 409, 429, in 500..599 -> Result.retry()
      else -> {
        val reason = if (status == 401) "The server rejected the device token. Check it in Setup." else "Open the app and try it there."
        AlarmScheduler.checkOffRefused(applicationContext, key)
        AlarmNotifications.showRefused(applicationContext, key, inputData.getString(TITLE)!!, reason)
        Result.failure()
      }
    }
  }

  private fun patch(url: String, token: String): Int {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
      connection.requestMethod = "PATCH"
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      // Following a redirect would turn this into a GET, which succeeds without ticking anything off.
      connection.instanceFollowRedirects = false
      connection.doOutput = true
      connection.setRequestProperty("Authorization", "Bearer $token")
      connection.setRequestProperty("Content-Type", "application/json")
      connection.outputStream.use { it.write("""{"done":true}""".toByteArray()) }
      return connection.responseCode
    } finally {
      connection.disconnect()
    }
  }

  companion object {
    private const val TAG = "TaskAlarms"
    private const val TIMEOUT_MS = 30_000
    private const val KEY = "key"
    private const val TITLE = "title"
    private const val URL = "url"
    private const val TOKEN = "token"

    fun enqueue(context: Context, item: AlarmItem, token: String) {
      val request = OneTimeWorkRequestBuilder<CheckOffWorker>()
        .setInputData(workDataOf(KEY to item.key, TITLE to item.title, URL to item.url, TOKEN to token))
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .apply {
          // Before Android 12 this would need a notification of its own.
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        }
        .build()
      WorkManager.getInstance(context)
        .enqueueUniqueWork("check-off:${item.key}", ExistingWorkPolicy.KEEP, request)
        // Until it's saved: the app may be stopped as soon as the button's broadcast returns.
        .result.get()
    }
  }
}
