package expo.modules.lockscreenwallpaper

import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.view.Surface

/** An OpenGL ES 3 context for one thread, drawing to a window or to memory. */
internal class Egl {
  private val display: EGLDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
  private val config: EGLConfig
  private val context: EGLContext
  private var surface: EGLSurface = EGL14.EGL_NO_SURFACE

  val attached: Boolean
    get() = surface != EGL14.EGL_NO_SURFACE

  init {
    val version = IntArray(2)
    if (!EGL14.eglInitialize(display, version, 0, version, 1)) throw failure("eglInitialize")
    config = chooseConfig()
    val attributes = mutableListOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3)
    // Let whatever the person is doing go first on the GPU.
    if (EGL14.eglQueryString(display, EGL14.EGL_EXTENSIONS).orEmpty().contains("EGL_IMG_context_priority")) {
      attributes += listOf(CONTEXT_PRIORITY_LEVEL_IMG, CONTEXT_PRIORITY_LOW_IMG)
    }
    attributes += EGL14.EGL_NONE
    context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, attributes.toIntArray(), 0)
    if (context == EGL14.EGL_NO_CONTEXT) throw failure("eglCreateContext")
  }

  /** 8 bits a channel, and no alpha, depth or stencil: nothing here needs them. */
  private fun chooseConfig(): EGLConfig {
    val wanted = intArrayOf(
      EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR,
      EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT or EGL14.EGL_PBUFFER_BIT,
      EGL14.EGL_RED_SIZE, 8,
      EGL14.EGL_GREEN_SIZE, 8,
      EGL14.EGL_BLUE_SIZE, 8,
      EGL14.EGL_NONE,
    )
    val configs = arrayOfNulls<EGLConfig>(64)
    val count = IntArray(1)
    if (!EGL14.eglChooseConfig(display, wanted, 0, configs, 0, configs.size, count, 0)) throw failure("eglChooseConfig")
    val found = configs.take(count[0]).filterNotNull()
    fun size(c: EGLConfig, attribute: Int): Int {
      val value = IntArray(1)
      EGL14.eglGetConfigAttrib(display, c, attribute, value, 0)
      return value[0]
    }
    return found
      .filter { size(it, EGL14.EGL_RED_SIZE) == 8 }
      .minByOrNull { size(it, EGL14.EGL_ALPHA_SIZE) + size(it, EGL14.EGL_DEPTH_SIZE) + size(it, EGL14.EGL_STENCIL_SIZE) + 100 * size(it, EGL14.EGL_SAMPLES) }
      ?: throw IllegalStateException("No suitable display format")
  }

  fun attach(window: Surface) = use(EGL14.eglCreateWindowSurface(display, config, window, intArrayOf(EGL14.EGL_NONE), 0))

  fun attachOffscreen(width: Int, height: Int) =
    use(EGL14.eglCreatePbufferSurface(display, config, intArrayOf(EGL14.EGL_WIDTH, width, EGL14.EGL_HEIGHT, height, EGL14.EGL_NONE), 0))

  private fun use(created: EGLSurface?) {
    if (created == null || created == EGL14.EGL_NO_SURFACE) throw failure("Creating the surface")
    surface = created
    if (!EGL14.eglMakeCurrent(display, surface, surface, context)) throw failure("eglMakeCurrent")
  }

  /** Puts the frame on screen. False when the context is gone and has to be made again. */
  fun swap(): Boolean = EGL14.eglSwapBuffers(display, surface)

  /** Gives back the window's spare buffers. The last frame stays on screen, and textures stay loaded. */
  fun detach() {
    if (!attached) return
    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
    EGL14.eglDestroySurface(display, surface)
    surface = EGL14.EGL_NO_SURFACE
  }

  /** Frees everything, textures and shaders included. */
  fun release() {
    detach()
    EGL14.eglDestroyContext(display, context)
    EGL14.eglReleaseThread()
    // Android counts these against eglInitialize, so this doesn't affect the app's own drawing.
    EGL14.eglTerminate(display)
  }

  private fun failure(what: String) = IllegalStateException("$what failed (EGL 0x${Integer.toHexString(EGL14.eglGetError())})")

  private companion object {
    const val CONTEXT_PRIORITY_LEVEL_IMG = 0x3100
    const val CONTEXT_PRIORITY_LOW_IMG = 0x3103
  }
}
