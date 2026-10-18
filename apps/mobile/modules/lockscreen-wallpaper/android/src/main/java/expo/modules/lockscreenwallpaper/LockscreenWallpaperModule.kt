package expo.modules.lockscreenwallpaper

import android.annotation.SuppressLint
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
import java.io.InputStream

class LockscreenWallpaperModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /**
   * Opens an image given as a file:// or content:// URI, an absolute path, or
   * the bare resource name that expo-asset reports for images bundled into a
   * release build (e.g. "assets_testwallpaper").
   */
  @SuppressLint("DiscouragedApi")
  private fun openImage(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return when (parsed.scheme) {
      "file" -> FileInputStream(File(parsed.path ?: throw IllegalArgumentException("Bad file URI: $uri")))
      "content", "android.resource" ->
        context.contentResolver.openInputStream(parsed) ?: throw IllegalArgumentException("Can't open $uri")
      null ->
        if (uri.startsWith("/")) {
          FileInputStream(File(uri))
        } else {
          val res = context.resources
          val id = listOf("drawable", "raw")
            .map { type -> res.getIdentifier(uri, type, context.packageName) }
            .firstOrNull { it != 0 }
            ?: throw IllegalArgumentException("No file or bundled image called $uri")
          res.openRawResource(id)
        }
      else -> throw IllegalArgumentException("Unsupported image URI: $uri")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("LockscreenWallpaper")

    // Sets the image as the lock screen, the home screen, or both. Streams it,
    // so a large image isn't decoded here.
    AsyncFunction("setWallpaper") { uri: String, target: String ->
      val which = when (target) {
        "both" -> WallpaperManager.FLAG_LOCK or WallpaperManager.FLAG_SYSTEM
        "home" -> WallpaperManager.FLAG_SYSTEM
        else -> WallpaperManager.FLAG_LOCK
      }
      val manager = WallpaperManager.getInstance(context)
      if (!manager.isWallpaperSupported || !manager.isSetWallpaperAllowed) {
        throw IllegalStateException("This device doesn't let apps change the wallpaper")
      }
      val id = openImage(uri).use { stream -> manager.setStream(stream, null, true, which) }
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
