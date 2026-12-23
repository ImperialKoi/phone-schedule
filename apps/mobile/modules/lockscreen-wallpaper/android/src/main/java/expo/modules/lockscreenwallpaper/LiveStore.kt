package expo.modules.lockscreenwallpaper

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.FileObserver
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArraySet

/** One animated wallpaper: complete shaders and settings, as src/scenes/index.ts packs them. */
internal class Scene(json: JSONObject) {
  class Particles(val count: Int, val vert: String, val frag: String)

  init {
    val format = json.getInt("format")
    require(format == 1) { "This scene needs a newer version of the app (format $format)" }
  }

  /** To tell whether a saved scene is the one already running. */
  val source: String = json.toString()
  val dark: Boolean = json.getString("tone") == "dark"
  val colors: List<Int> = json.getJSONArray("colors").let { a -> List(a.length()) { i -> Color.parseColor(a.getString(i)) } }
  val fps: Int = json.getInt("fps").coerceIn(5, 60)
  val settleAfter: Double = json.getDouble("settleAfter")
  val baseWidth: Int = json.getInt("baseWidth")
  val glowWidth: Int = json.getInt("glowWidth")
  val vert: String = json.getString("vert")
  val base: String = json.getString("base")
  val glow: String = json.getString("glow")
  val compose: String = json.getString("compose")
  val particles: List<Particles> = json.getJSONArray("particles").let { a ->
    List(a.length()) { i ->
      val p = a.getJSONObject(i)
      Particles(p.getInt("count").coerceIn(0, 2000), p.getString("vert"), p.getString("frag"))
    }
  }
  val overlayVert: String = json.getJSONObject("overlay").getString("vert")
  val overlayFrag: String = json.getJSONObject("overlay").getString("frag")
}

/** The to-do list: a transparent image and where it goes, as left, top, right, bottom from 0 to 1. */
internal class ListImage(json: JSONObject) {
  private val image: String = json.getString("image")
  val rect: FloatArray = json.getJSONArray("rect").let { a -> FloatArray(4) { i -> a.getDouble(i).toFloat() } }

  fun decode(): Bitmap {
    val bytes = Base64.decode(image, Base64.DEFAULT)
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw IllegalArgumentException("The list image couldn't be read")
  }
}

internal class Live(json: JSONObject) {
  val scene = Scene(json.getJSONObject("scene"))
  val list: ListImage? = json.optJSONObject("list")?.let { ListImage(it) }

  /** Keep the list up on the home screen too, behind the icons. */
  val listOnHome: Boolean = json.optBoolean("listOnHome", false)
}

/**
 * What the app hands the wallpaper. They run in different processes, so it goes
 * through one file, replaced in a single step: the wallpaper never sees half a
 * write, or a list in the wrong ink for its scene.
 */
internal class LiveStore(context: Context) {
  val dir = File(context.filesDir, "live-wallpaper").apply { mkdirs() }
  private val file = File(dir, FILE)
  private val errorFile = File(dir, "error.txt")

  /** Exists while the system runs the wallpaper. */
  val runningMarker = File(dir, "running")

  fun save(json: String) {
    val live = Live(JSONObject(json)) // Refuses anything the wallpaper couldn't read.
    // A different scene isn't to blame for what went wrong with the last one.
    if (runCatching { load()?.scene?.source }.getOrNull() != live.scene.source) error = null
    val next = File(dir, "$FILE.next")
    next.writeText(json)
    if (!next.renameTo(file)) throw IllegalStateException("Couldn't save the wallpaper")
  }

  fun load(): Live? = if (file.exists()) Live(JSONObject(file.readText())) else null

  val version: Long
    get() = file.lastModified()

  /** The last thing that went wrong while drawing, for the app to show. */
  var error: String?
    get() = if (errorFile.exists()) errorFile.readText() else null
    set(value) {
      if (value == null) errorFile.delete() else errorFile.writeText(value)
    }

  companion object {
    const val FILE = "live.json"
  }
}

/**
 * Says when the app has replaced the file. Android keeps a single watch per
 * folder and process, and the preview and the wallpaper itself run side by
 * side in one: with a watch each, closing the preview would end both.
 */
internal object LiveWatcher {
  private val listeners = CopyOnWriteArraySet<() -> Unit>()
  private var observer: FileObserver? = null

  @Synchronized
  fun add(dir: File, listener: () -> Unit) {
    listeners.add(listener)
    if (observer != null) return
    @Suppress("DEPRECATION")
    val created = object : FileObserver(dir.path, FileObserver.MOVED_TO) {
      override fun onEvent(event: Int, path: String?) {
        if (path == LiveStore.FILE) listeners.forEach { it() }
      }
    }
    created.startWatching()
    observer = created
  }

  fun remove(listener: () -> Unit) {
    listeners.remove(listener)
  }
}
