package expo.modules.taskalarms

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException

data class AlarmState(
  val token: String = "",
  val items: List<AlarmItem> = emptyList(),
  /** Ticked off here, but not on the server yet. */
  val pending: Set<String> = emptySet(),
  /** Ticked off here and on the server → when. A list from before that still has the task. */
  val confirmed: Map<String, Long> = emptyMap(),
  /** How recent `items` are. */
  val asOf: Long = 0
) {
  /** The items still to remind about. */
  val active get() = items.filter { it.key !in pending && it.key !in confirmed }
}

/**
 * What to remind about, kept so that it survives a restart. Holds the device
 * token, so it's in the folder that's left out of Google's backups.
 */
object AlarmStore {
  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "task-alarms.json"))

  fun read(context: Context): AlarmState {
    return try {
      val json = JSONObject(file(context).readFully().decodeToString())
      val items = json.getJSONArray("items")
      val pending = json.getJSONArray("pending")
      val confirmed = json.getJSONObject("confirmed")
      AlarmState(
        token = json.getString("token"),
        items = List(items.length()) { AlarmItem.fromJson(items.getJSONObject(it)) },
        pending = List(pending.length()) { pending.getString(it) }.toSet(),
        confirmed = confirmed.keys().asSequence().associateWith { confirmed.getLong(it) },
        asOf = json.getLong("asOf")
      )
    } catch (_: IOException) {
      AlarmState() // Nothing saved yet.
    } catch (_: JSONException) {
      AlarmState()
    }
  }

  fun write(context: Context, state: AlarmState) {
    val json = JSONObject()
      .put("token", state.token)
      .put("items", JSONArray(state.items.map { it.toJson() }))
      .put("pending", JSONArray(state.pending))
      .put("confirmed", JSONObject(state.confirmed))
      .put("asOf", state.asOf)
    val file = file(context)
    val stream = file.startWrite()
    try {
      stream.write(json.toString().toByteArray())
      file.finishWrite(stream)
    } catch (e: IOException) {
      file.failWrite(stream)
      throw e
    }
  }
}
