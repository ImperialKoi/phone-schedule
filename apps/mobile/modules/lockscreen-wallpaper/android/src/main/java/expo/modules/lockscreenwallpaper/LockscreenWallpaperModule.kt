package expo.modules.lockscreenwallpaper

import android.app.WallpaperManager
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream

class LockscreenWallpaperModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("LockscreenWallpaper")

    // Sets the image at `uri` (a file:// URI) as the lock screen, the home
    // screen, or both. Streams the file so a large image isn't decoded here.
    AsyncFunction("setWallpaper") { uri: String, target: String ->
      val path = Uri.parse(uri).path ?: throw IllegalArgumentException("Not a file URI: $uri")
      val file = File(path)
      if (!file.exists()) throw IllegalArgumentException("No file at $path")

      val which = when (target) {
        "both" -> WallpaperManager.FLAG_LOCK or WallpaperManager.FLAG_SYSTEM
        "home" -> WallpaperManager.FLAG_SYSTEM
        else -> WallpaperManager.FLAG_LOCK
      }
      val manager = WallpaperManager.getInstance(context)
      if (!manager.isWallpaperSupported || !manager.isSetWallpaperAllowed) {
        throw IllegalStateException("This device doesn't let apps change the wallpaper")
      }
      val id = FileInputStream(file).use { stream -> manager.setStream(stream, null, true, which) }
      // 0 means the system rejected it.
      id != 0
    }

    // Full physical screen size in pixels, so the server renders at exactly
    // the resolution the display is set to (WQHD+ or FHD+ on the K50 Pro).
    Function("getScreenSize") {
      val bounds: Rect = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        context.getSystemService(WindowManager::class.java).maximumWindowMetrics.bounds
      } else {
        val metrics = context.resources.displayMetrics
        Rect(0, 0, metrics.widthPixels, metrics.heightPixels)
      }
      mapOf("width" to bounds.width(), "height" to bounds.height())
    }
  }
}
