package expo.modules.lockscreenwallpaper

import android.app.KeyguardManager
import android.app.WallpaperColors
import android.app.WallpaperManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.opengl.GLES30
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.Process
import android.service.wallpaper.WallpaperService
import android.util.Log
import android.view.Choreographer
import android.view.Display
import android.view.Surface
import android.view.SurfaceHolder
import androidx.annotation.RequiresApi
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The animated wallpaper: a scene with the to-do list on top.
 *
 * It costs nothing while the screen is off or an app covers it, and next to
 * nothing once the scene has come to rest a few seconds after waking. Runs in
 * its own process (see the manifest and plugins/withWallpaperProcess.js), so
 * the app itself, with React Native, doesn't have to stay in memory for it.
 *
 * Renaming this class would make Android drop the wallpaper on the next update.
 */
class WinterWallpaperService : WallpaperService() {
  override fun onCreate() {
    super.onCreate()
    // Nothing runs yet, so a marker that's already here was left by a force-stop or a crash.
    runCatching { LiveStore(applicationContext).runningMarker.delete() }
  }

  override fun onCreateEngine(): Engine = SceneEngine()

  private inner class SceneEngine : Engine(), Choreographer.FrameCallback {
    private val store = LiveStore(applicationContext)
    private val thread = HandlerThread("winter-wallpaper", Process.THREAD_PRIORITY_DISPLAY).apply { start() }
    private val handler = Handler(thread.looper)

    // Everything from here to `colors` belongs to the drawing thread.
    private var choreographer: Choreographer? = null
    private var egl: Egl? = null
    private var renderer: SceneRenderer? = null
    private var live: Live? = null
    private var loadedVersion = 0L
    private var listChanged = false
    private var broken = false
    private var lostFrames = 0
    private var window: Surface? = null
    private var width = 0
    private var height = 0
    private var visible = false
    private var lastFrame = 0L
    /** Seconds of movement so far. Stands still with the scene. */
    private var time = START + Math.random() * 60
    /** Seconds since the screen came on. */
    private var awake = 0.0
    /** When, on that clock, the scene starts coming to rest. */
    private var restAt = 0.0
    /** How fast the scene moves: 1 is full speed, 0 is at rest. */
    private var pace = 0.0
    private var listAlpha = 1f
    private var listWanted = 1f

    @Volatile
    private var colors: Scene? = null

    private val releaseWindow = Runnable { guarded { egl?.detach() } }
    private val releaseAll = Runnable { guarded { tearDown() } }

    /** The app saved a new list or scene. */
    private val replaced: () -> Unit = { handler.post { guarded { reload() } } }

    /** Android can destroy an engine it never got round to creating. Main thread only. */
    private var created = false

    private val unlocked = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) = guarded {
        if (visible) {
          listWanted = wantList()
          stir()
        }
      }
    }

    override fun onCreate(holder: SurfaceHolder) {
      super.onCreate(holder)
      setOffsetNotificationsEnabled(false)
      if (!isPreview) {
        limitSize(holder)
        runCatching { store.runningMarker.createNewFile() }
      }
      LiveWatcher.add(store.dir, replaced)
      registerReceiver(unlocked, IntentFilter(Intent.ACTION_USER_PRESENT), null, handler)
      handler.post {
        guarded {
          choreographer = Choreographer.getInstance()
          reload()
        }
      }
      created = true
    }

    /**
     * Draws at 1080 pixels wide and lets the display scale it up: 44% fewer
     * pixels than the K50 Pro's full resolution. Android hides the switch that
     * allows this from the SDK (its own image wallpaper uses it), so if it's
     * ever missing, the wallpaper draws at full size instead.
     */
    private fun limitSize(holder: SurfaceHolder) {
      try {
        val screen = Point()
        @Suppress("DEPRECATION")
        getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY).getRealSize(screen)
        val short = minOf(screen.x, screen.y)
        if (short <= MAX_WIDTH) return
        Engine::class.java.getMethod("setFixedSizeAllowed", Boolean::class.javaPrimitiveType).invoke(this, true)
        val long = Math.round(maxOf(screen.x, screen.y).toFloat() * MAX_WIDTH / short)
        // Always upright, like the list. Started while a game or video has the screen on its side,
        // the wallpaper would otherwise keep that shape once the phone is upright again.
        holder.setFixedSize(MAX_WIDTH, long)
      } catch (e: Exception) {
        Log.w(TAG, "Drawing at full resolution", e)
      }
    }

    override fun onVisibilityChanged(visible: Boolean) {
      handler.post { guarded { if (visible) wake() else sleep() } }
    }

    override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
      super.onSurfaceChanged(holder, format, width, height)
      // The display was switched to a higher resolution since the wallpaper started.
      if (!isPreview && minOf(width, height) > MAX_WIDTH) limitSize(holder)
      val surface = holder.surface
      handler.post {
        guarded {
          if (width != this.width || height != this.height) dropRenderer()
          egl?.detach()
          window = surface
          this.width = width
          this.height = height
          requestFrame()
        }
      }
    }

    /** The system waits for this before showing the surface, so there's no black flash. */
    override fun onSurfaceRedrawNeeded(holder: SurfaceHolder) {
      super.onSurfaceRedrawNeeded(holder)
      await {
        val shown = render()
        if (shown && (!visible || pace == 0.0)) restSoon()
      }
    }

    override fun onSurfaceDestroyed(holder: SurfaceHolder) {
      await {
        stopFrames()
        egl?.detach()
        window = null
      }
      super.onSurfaceDestroyed(holder)
    }

    override fun onDestroy() {
      if (created) {
        LiveWatcher.remove(replaced)
        unregisterReceiver(unlocked)
        if (!isPreview) runCatching { store.runningMarker.delete() }
      }
      await {
        stopFrames()
        tearDown()
        window = null
      }
      thread.quitSafely()
      super.onDestroy()
    }

    /** A tap on an empty part of the home screen sets a resting scene moving again. */
    override fun onCommand(action: String?, x: Int, y: Int, z: Int, extras: Bundle?, resultRequested: Boolean): Bundle? {
      if (action == WallpaperManager.COMMAND_TAP) handler.post { guarded { if (visible) stir() } }
      return null
    }

    /** Fixed colours, so Android doesn't have to analyse the picture. The hints choose a light or dark clock. */
    @RequiresApi(Build.VERSION_CODES.O_MR1)
    override fun onComputeColors(): WallpaperColors? {
      val scene = colors ?: runCatching { store.load()?.scene }.getOrNull() ?: return null
      val (primary, secondary, tertiary) = scene.colors.map { Color.valueOf(it) }
      return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        WallpaperColors(primary, secondary, tertiary, if (scene.dark) WallpaperColors.HINT_SUPPORTS_DARK_THEME else WallpaperColors.HINT_SUPPORTS_DARK_TEXT)
      } else {
        WallpaperColors(primary, secondary, tertiary)
      }
    }

    // ------------------------------------------------------------------ drawing thread

    /** The screen came on, or an app stopped covering the wallpaper. */
    private fun wake() {
      visible = true
      handler.removeCallbacks(releaseAll)
      // After a failure, try once more each time: it may have been the graphics driver starting over.
      if (broken || store.version != loadedVersion) reload()
      // Kept small so the shaders' arithmetic stays exact.
      if (time > 300) time = START
      listWanted = wantList()
      listAlpha = listWanted
      if (savingPower()) {
        // Battery saver: the finished picture, without the movement.
        awake = ENTRANCE_OVER
        restAt = 0.0
        pace = 0.0
      } else {
        awake = 0.0
        restAt = live?.scene?.settleAfter ?: 0.0
        pace = 1.0
      }
      requestFrame()
    }

    /** Keeps a moving scene going for longer, or sets a resting one moving again. */
    private fun stir() {
      if (!savingPower()) restAt = awake + (live?.scene?.settleAfter ?: 0.0)
      requestFrame()
    }

    private fun savingPower() = getSystemService(PowerManager::class.java).isPowerSaveMode

    /** One wallpaper can be on both screens. The list belongs on the lock screen, not behind the home screen's icons. */
    private fun wantList(): Float {
      val locked = getSystemService(KeyguardManager::class.java).isKeyguardLocked
      return if (isPreview || live?.listOnHome == true || (locked && onLockScreen())) 1f else 0f
    }

    /**
     * Whether the lock screen shows this engine. When it has a picture of its
     * own, the home screen's wallpaper still appears during the unlock, just
     * before Android says the phone is unlocked.
     */
    private fun onLockScreen(): Boolean =
      (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && (wallpaperFlags and WallpaperManager.FLAG_LOCK) != 0) ||
        WallpaperManager.getInstance(applicationContext).getWallpaperId(WallpaperManager.FLAG_LOCK) < 0

    private fun sleep() {
      visible = false
      stopFrames()
      egl?.detach()
      // Quick re-unlocks reuse what's loaded. After a while even that goes.
      handler.removeCallbacks(releaseAll)
      handler.postDelayed(releaseAll, KEEP_LOADED_MS)
    }

    private fun requestFrame() {
      stopFrames()
      lastFrame = 0
      if (visible) choreographer?.postFrameCallback(this)
    }

    private fun stopFrames() {
      choreographer?.removeFrameCallback(this)
      handler.removeCallbacks(releaseWindow)
    }

    override fun doFrame(now: Long) = guarded {
      if (!visible) return@guarded
      val step = if (lastFrame == 0L) 0.0 else ((now - lastFrame) / 1e9).coerceIn(0.0, 0.1)
      lastFrame = now
      val scene = live?.scene?.takeUnless { broken }
      awake += step
      val moving = scene != null && awake < restAt
      pace = if (moving) minOf(1.0, pace + step / EASE_IN) else maxOf(0.0, pace - step / EASE_OUT)
      time += step * pace * pace * (3 - 2 * pace)
      val fade = (step / LIST_FADE).toFloat()
      listAlpha = if (listAlpha < listWanted) minOf(listWanted, listAlpha + fade) else maxOf(listWanted, listAlpha - fade)

      val resting = scene == null || (!moving && pace == 0.0 && listAlpha == listWanted)
      // Asks for the next frame a little early, so it lands on the right refresh
      // at 60, 90 and 120 Hz without waking for the ones in between.
      if (!resting) choreographer?.postFrameCallbackDelayed(this, 1000L / scene!!.fps - 5)
      if (render() && resting) restSoon()
    }

    /** The scene stopped: shortly after, give the window's spare buffers back too. */
    private fun restSoon() {
      handler.removeCallbacks(releaseWindow)
      handler.postDelayed(releaseWindow, 1000)
    }

    private fun render(): Boolean {
      val surface = window ?: return false
      if (!surface.isValid || width == 0 || height == 0) return false
      val gl = egl ?: Egl().also { egl = it }
      if (!gl.attached) gl.attach(surface)
      val current = live
      if (current == null || broken) {
        // Nothing to show yet, or it can't be shown: plain night sky.
        val c = current?.scene?.colors?.firstOrNull() ?: FALLBACK_COLOR
        GLES30.glClearColor(Color.red(c) / 255f, Color.green(c) / 255f, Color.blue(c) / 255f, 1f)
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
      } else {
        val r = renderer ?: SceneRenderer(current.scene, width, height).also {
          renderer = it
          listChanged = true
          store.error = null
        }
        if (listChanged) {
          r.setList(current.list)
          listChanged = false
        }
        r.draw(time.toFloat(), awake.toFloat(), listAlpha)
      }
      if (!gl.swap()) {
        // The graphics driver started over. Build everything again on the next frame.
        tearDown()
        lostFrames += 1
        check(lostFrames < 5) { "The graphics driver keeps failing" }
        choreographer?.removeFrameCallback(this)
        if (visible) choreographer?.postFrameCallbackDelayed(this, 100)
        return false
      }
      lostFrames = 0
      return true
    }

    private fun reload() {
      loadedVersion = store.version
      val next = store.load()
      val sameScene = next != null && next.scene.source == live?.scene?.source
      live = next
      broken = false
      listChanged = true
      if (!sameScene) {
        dropRenderer()
        colors = next?.scene
        awake = if (savingPower()) ENTRANCE_OVER else 0.0
        if (visible && !savingPower()) {
          restAt = next?.scene?.settleAfter ?: 0.0
          pace = 1.0
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) Handler(mainLooper).post { notifyColorsChanged() }
      }
      listWanted = wantList()
      // A changed list on a resting scene needs one new frame, not another round of movement.
      requestFrame()
    }

    /** Textures and shaders go with the context, so a new scene starts from a clean one. */
    private fun dropRenderer() {
      if (renderer != null) tearDown()
    }

    private fun tearDown() {
      renderer = null
      egl?.release()
      egl = null
    }

    /** An exception here would take the wallpaper down, and Android removes one that crashes twice. */
    private fun guarded(block: () -> Unit) {
      try {
        block()
      } catch (e: Throwable) {
        Log.e(TAG, "Couldn't draw the wallpaper", e)
        runCatching { store.error = e.message ?: e.toString() }
        runCatching { tearDown() }
        if (!broken) {
          broken = true
          requestFrame()
        }
      }
    }

    /** Runs on the drawing thread while the caller waits, for a moment at most. */
    private fun await(block: () -> Unit) {
      val done = CountDownLatch(1)
      val posted = handler.post {
        guarded(block)
        done.countDown()
      }
      if (posted) done.await(2, TimeUnit.SECONDS)
    }
  }

  private companion object {
    const val TAG = "WinterWallpaper"
    const val MAX_WIDTH = 1080
    const val START = 20.0
    /** Seconds to come to rest, and to get going again after a tap. */
    const val EASE_OUT = 3.0
    const val EASE_IN = 1.0
    const val LIST_FADE = 0.35
    /** Past any scene's entrance, for `u_wake`. */
    const val ENTRANCE_OVER = 60.0
    const val KEEP_LOADED_MS = 60_000L
    const val FALLBACK_COLOR = 0xFF0A1222.toInt()
  }
}
