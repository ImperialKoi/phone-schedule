package expo.modules.taskalarms

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import org.json.JSONObject

/** A task to remind about. Times are epoch ms. */
@OptimizedRecord
data class AlarmItem(
  @Field val key: String = "",
  @Field val title: String = "",
  @Field val timeLabel: String = "",
  @Field val startsAt: Long = 0,
  @Field val notifyAt: Long = 0,
  @Field val alarmAt: Long = 0,
  /** Where to tick it off. Empty for the test alarm, which the server doesn't know. */
  @Field val url: String = ""
) : Record {
  val isTest get() = url.isEmpty()

  /** Between its reminder and its start. */
  val isDue get() = System.currentTimeMillis() in notifyAt until startsAt

  fun toJson(): JSONObject = JSONObject()
    .put("key", key)
    .put("title", title)
    .put("timeLabel", timeLabel)
    .put("startsAt", startsAt)
    .put("notifyAt", notifyAt)
    .put("alarmAt", alarmAt)
    .put("url", url)

  companion object {
    fun fromJson(json: JSONObject) = AlarmItem(
      key = json.getString("key"),
      title = json.getString("title"),
      timeLabel = json.getString("timeLabel"),
      startsAt = json.getLong("startsAt"),
      notifyAt = json.getLong("notifyAt"),
      alarmAt = json.getLong("alarmAt"),
      url = json.getString("url")
    )
  }
}
