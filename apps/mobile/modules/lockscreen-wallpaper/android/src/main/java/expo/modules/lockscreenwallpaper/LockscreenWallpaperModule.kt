package expo.modules.lockscreenwallpaper

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.WallpaperInfo
import android.app.WallpaperManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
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

  private val winterWallpaper
    get() = ComponentName(context, WinterWallpaperService::class.java)

  /** A force-stop ends the process without a chance to remove its marker. */
  private fun wallpaperProcessRuns(): Boolean =
    context.getSystemService(ActivityManager::class.java).runningAppProcesses.orEmpty().any { it.processName.endsWith(":wallpaper") }

  /**
   * Where the animated wallpaper is showing, as far as Android says. The lock
   * screen shows the home screen's wallpaper unless it has one of its own.
   */
  private fun liveStatus(): Map<String, Any?> {
    val manager = WallpaperManager.getInstance(context)
    val store = LiveStore(context)
    val isOurs = { info: WallpaperInfo? -> info?.component == winterWallpaper }
    val home = when {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> isOurs(manager.getWallpaperInfo(WallpaperManager.FLAG_SYSTEM))
      // Android 13 doesn't tell ordinary apps, so go by whether it's running.
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> isOurs(manager.wallpaperInfo) || (store.runningMarker.exists() && wallpaperProcessRuns())
      else -> isOurs(manager.wallpaperInfo)
    }
    val ownLockWallpaper = manager.getWallpaperId(WallpaperManager.FLAG_LOCK) >= 0
    val lock = if (ownLockWallpaper) {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && isOurs(manager.getWallpaperInfo(WallpaperManager.FLAG_LOCK))
    } else {
      home
    }
    return mapOf("home" to home, "lock" to lock, "error" to store.error)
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

    // Hands the animated wallpaper its scene and list. It redraws by itself.
    AsyncFunction("saveLive") { json: String ->
      LiveStore(context).save(json)
    }

    Function("getLiveStatus") { liveStatus() }

    // Only a person can turn a live wallpaper on, in Android's own preview.
    AsyncFunction("openLivePreview") {
      val activity = appContext.throwingActivity
      try {
        activity.startActivity(
          Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER)
            .putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, winterWallpaper),
        )
      } catch (_: ActivityNotFoundException) {
        activity.startActivity(Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER))
      }
    }

    // Removes a lock screen picture, so the lock screen shows the home screen's wallpaper.
    AsyncFunction("clearLockPicture") {
      WallpaperManager.getInstance(context).clear(WallpaperManager.FLAG_LOCK)
    }

    // One frame of what saveLive was given, as a JPEG at `uri`.
    AsyncFunction("renderStill") { uri: String, width: Int, height: Int ->
      val live = LiveStore(context).load() ?: throw IllegalStateException("No animated wallpaper has been chosen")
      // A different moment each time.
      val picture = renderStill(live, width, height, (20 + Math.random() * 200).toFloat())
      val file = File(Uri.parse(uri).path ?: throw IllegalArgumentException("Bad file URI: $uri"))
      file.outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, 92, it) }
      picture.recycle()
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
