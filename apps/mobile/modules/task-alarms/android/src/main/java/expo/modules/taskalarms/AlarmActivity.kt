package expo.modules.taskalarms

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** The alarm, over the lock screen. The manifest is what lets it do that and turn the screen on. */
class AlarmActivity : Activity() {
  private val onChange: () -> Unit = { show() }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    Ringing.listeners += onChange
    show()
  }

  override fun onDestroy() {
    Ringing.listeners -= onChange
    super.onDestroy()
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    when (event.keyCode) {
      KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE -> {
        if (event.action == KeyEvent.ACTION_DOWN) Ringing.silence(this)
        return true
      }
    }
    return super.dispatchKeyEvent(event)
  }

  /** The first press turns the sound off, the second closes the alarm. */
  @Suppress("OVERRIDE_DEPRECATION")
  override fun onBackPressed() {
    val item = Ringing.item
    if (item == null || Ringing.silenced) dismiss(item) else Ringing.silence(this)
  }

  private fun dismiss(item: AlarmItem?) {
    if (item == null) finishAndRemoveTask() else Ringing.stop(this, item.key)
  }

  /** Draws the alarm that's going off now, or closes when there's none left. */
  private fun show() {
    val item = Ringing.item ?: return finishAndRemoveTask()
    if (Ringing.silenced) {
      window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    } else {
      window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    setContentView(content(item))
  }

  private fun content(item: AlarmItem): View {
    val ink = getColor(R.color.task_alarms_ink)
    val inkSoft = getColor(R.color.task_alarms_ink_soft)

    val task = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      addView(text(AlarmNotifications.startsIn(item), 18f, inkSoft))
      addView(text(item.title, 34f, ink, bold = true), spaced(12))
      addView(text(item.timeLabel, 26f, ink), spaced(12))
    }
    val page = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      // The title can be long and the text size large, so it scrolls. The buttons stay put.
      addView(
        ScrollView(this@AlarmActivity).apply {
          isFillViewport = true
          addView(task, MATCH_PARENT, WRAP_CONTENT)
        },
        LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f)
      )
      addView(button("Check off", filled = true) { AlarmScheduler.checkOff(this@AlarmActivity, item.key) }, spaced(16))
      addView(button("Dismiss", filled = false) { Ringing.stop(this@AlarmActivity, item.key) }, spaced(12))
    }
    val margin = dp(24)
    page.setPadding(margin, margin, margin, margin)
    // From Android 15 the page is behind the status and navigation bars.
    ViewCompat.setOnApplyWindowInsetsListener(page) { _, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      page.setPadding(margin + bars.left, margin + bars.top, margin + bars.right, margin + bars.bottom)
      WindowInsetsCompat.CONSUMED
    }
    return page
  }

  private fun text(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
    text = value
    textSize = size
    gravity = Gravity.CENTER
    setTextColor(color)
    if (bold) setTypeface(typeface, Typeface.BOLD)
  }

  private fun button(label: String, filled: Boolean, onClick: () -> Unit) = Button(this).apply {
    val ink = getColor(R.color.task_alarms_ink)
    val paper = getColor(R.color.task_alarms_paper)
    text = label
    textSize = 20f
    isAllCaps = false
    stateListAnimator = null
    minHeight = dp(64)
    setTextColor(if (filled) paper else ink)
    val shape = GradientDrawable().apply {
      cornerRadius = dp(18).toFloat()
      setColor(if (filled) ink else paper)
      setStroke(dp(2), ink)
    }
    background = RippleDrawable(ColorStateList.valueOf(Color.argb(60, 128, 128, 128)), shape, null)
    setOnClickListener { onClick() }
  }

  private fun spaced(top: Int) = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(top) }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
