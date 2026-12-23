package expo.modules.lockscreenwallpaper

import android.graphics.Bitmap
import android.graphics.Matrix
import android.opengl.GLES30
import android.opengl.GLUtils
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Draws a scene with OpenGL ES 3. Every call needs a current context, on one
 * thread. tools/player.js does the same in a browser: keep the two in step.
 *
 * Per frame: the glow into a small texture, one full-screen pass that adds it
 * to the landscape, a few hundred points, and the list. The CPU only sets the
 * time; shaders work out every position.
 */
internal class SceneRenderer(scene: Scene, private val width: Int, private val height: Int) {
  private class Program(val id: Int) {
    fun uniform(name: String): Int = GLES30.glGetUniformLocation(id, name)
    val res = uniform("u_res")
    val time = uniform("u_time")
    val wake = uniform("u_wake")
    val lsb = uniform("u_lsb")
    val base = uniform("u_base")
    val glow = uniform("u_glow")
  }

  private class Target(val texture: Int, val framebuffer: Int, val width: Int, val height: Int)

  private val base = target(scene.baseWidth)
  private val glow = target(scene.glowWidth)
  private val glowProgram = program("glow", scene.vert, scene.glow)
  private val composeProgram = program("compose", scene.vert, scene.compose)
  private val particles = scene.particles.mapIndexed { i, p -> p.count to program("particles $i", p.vert, p.frag) }
  private val overlayProgram = program("overlay", scene.overlayVert, scene.overlayFrag)
  private val overlayList = overlayProgram.uniform("u_list")
  private val overlayRect = overlayProgram.uniform("u_rect")
  private val overlayAlpha = overlayProgram.uniform("u_alpha")
  private var listTexture = 0
  private var listRect: FloatArray? = null

  init {
    // The landscape doesn't move, so it's drawn once and then only copied.
    val baseProgram = program("base", scene.vert, scene.base)
    GLES30.glDisable(GLES30.GL_BLEND)
    begin(base)
    use(baseProgram, base.width, base.height, 0f, 0f)
    GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
    GLES30.glDeleteProgram(baseProgram.id)
    val error = GLES30.glGetError()
    check(error == GLES30.GL_NO_ERROR) { "Drawing the landscape failed (GL 0x${Integer.toHexString(error)})" }
  }

  fun setList(list: ListImage?) {
    if (list == null) {
      listRect = null
      return
    }
    if (listTexture == 0) listTexture = texture()
    GLES30.glActiveTexture(GLES30.GL_TEXTURE2)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, listTexture)
    val bitmap = list.decode()
    GLUtils.texImage2D(GLES30.GL_TEXTURE_2D, 0, bitmap, 0)
    bitmap.recycle()
    listRect = list.rect
  }

  fun draw(time: Float, wake: Float, listAlpha: Float) {
    GLES30.glDisable(GLES30.GL_BLEND)
    GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, base.texture)
    GLES30.glActiveTexture(GLES30.GL_TEXTURE1)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
    begin(glow)
    use(glowProgram, glow.width, glow.height, time, wake)
    GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)

    begin(null)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, glow.texture)
    use(composeProgram, width, height, time, wake)
    GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)

    // Colours are premultiplied, here and in the list's image.
    GLES30.glEnable(GLES30.GL_BLEND)
    GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE_MINUS_SRC_ALPHA)
    for ((count, program) in particles) {
      use(program, width, height, time, wake)
      GLES30.glDrawArrays(GLES30.GL_POINTS, 0, count)
    }
    listRect?.takeIf { listAlpha > 0f }?.let { rect ->
      GLES30.glUseProgram(overlayProgram.id)
      GLES30.glActiveTexture(GLES30.GL_TEXTURE2)
      GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, listTexture)
      GLES30.glUniform1i(overlayList, 2)
      GLES30.glUniform4fv(overlayRect, 1, rect, 0)
      GLES30.glUniform1f(overlayAlpha, listAlpha)
      GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4)
    }
  }

  /** Copies the last frame out. Slow; only for still pictures. */
  fun read(): Bitmap {
    val pixels = ByteBuffer.allocateDirect(width * height * 4).order(ByteOrder.nativeOrder())
    GLES30.glPixelStorei(GLES30.GL_PACK_ALIGNMENT, 1)
    GLES30.glReadPixels(0, 0, width, height, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, pixels)
    val upsideDown = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    upsideDown.setHasAlpha(false)
    pixels.rewind()
    upsideDown.copyPixelsFromBuffer(pixels)
    val upright = Bitmap.createBitmap(upsideDown, 0, 0, width, height, Matrix().apply { setScale(1f, -1f) }, false)
    upsideDown.recycle()
    return upright
  }

  private fun begin(target: Target?) {
    GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, target?.framebuffer ?: 0)
    GLES30.glViewport(0, 0, target?.width ?: width, target?.height ?: height)
    // Tells a tile-based GPU not to load what was there before.
    GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
  }

  private fun use(p: Program, w: Int, h: Int, time: Float, wake: Float) {
    GLES30.glUseProgram(p.id)
    GLES30.glUniform2f(p.res, w.toFloat(), h.toFloat())
    GLES30.glUniform1f(p.time, time)
    GLES30.glUniform1f(p.wake, wake)
    GLES30.glUniform3f(p.lsb, LSB, LSB, LSB)
    GLES30.glUniform1i(p.base, 0)
    GLES30.glUniform1i(p.glow, 1)
  }

  private fun texture(): Int {
    val id = IntArray(1)
    GLES30.glGenTextures(1, id, 0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, id[0])
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
    return id[0]
  }

  /** A texture to draw into, in the screen's shape. */
  private fun target(maxWidth: Int): Target {
    val w = minOf(maxWidth, width)
    val h = Math.round(w.toFloat() * height / width)
    val texture = texture()
    GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA8, w, h, 0, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, null)
    val id = IntArray(1)
    GLES30.glGenFramebuffers(1, id, 0)
    GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, id[0])
    GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_TEXTURE_2D, texture, 0)
    check(GLES30.glCheckFramebufferStatus(GLES30.GL_FRAMEBUFFER) == GLES30.GL_FRAMEBUFFER_COMPLETE) { "Can't draw into a ${w}x$h texture" }
    return Target(texture, id[0], w, h)
  }

  private fun program(label: String, vert: String, frag: String): Program {
    val id = GLES30.glCreateProgram()
    val shaders = listOf(GLES30.GL_VERTEX_SHADER to vert, GLES30.GL_FRAGMENT_SHADER to frag).map { (type, source) ->
      val shader = GLES30.glCreateShader(type)
      GLES30.glShaderSource(shader, source)
      GLES30.glCompileShader(shader)
      val ok = IntArray(1)
      GLES30.glGetShaderiv(shader, GLES30.GL_COMPILE_STATUS, ok, 0)
      check(ok[0] == GLES30.GL_TRUE) { "The $label shader doesn't compile: ${GLES30.glGetShaderInfoLog(shader)}" }
      GLES30.glAttachShader(id, shader)
      shader
    }
    GLES30.glLinkProgram(id)
    val ok = IntArray(1)
    GLES30.glGetProgramiv(id, GLES30.GL_LINK_STATUS, ok, 0)
    check(ok[0] == GLES30.GL_TRUE) { "The $label shader doesn't link: ${GLES30.glGetProgramInfoLog(id)}" }
    shaders.forEach { GLES30.glDeleteShader(it) }
    return Program(id)
  }

  private companion object {
    /** One step of an 8-bit channel. */
    const val LSB = 1f / 255f
  }
}

/** Draws one frame to memory: the still version of an animated wallpaper. */
internal fun renderStill(live: Live, width: Int, height: Int, time: Float): Bitmap {
  val egl = Egl()
  try {
    egl.attachOffscreen(width, height)
    val renderer = SceneRenderer(live.scene, width, height)
    renderer.setList(live.list)
    renderer.draw(time, wake = 60f, listAlpha = 1f)
    return renderer.read()
  } finally {
    egl.release()
  }
}
