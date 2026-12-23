package expo.modules.taskalarms

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Vibrator
import android.os.VibratorManager
import java.io.IOException

/** The phone's alarm sound, over and over, with vibration. It plays at the alarm volume, so also on silent. */
class AlarmSound(private val context: Context) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ALARM)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
    .build()
  private val vibrator: Vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
    context.getSystemService(VibratorManager::class.java).defaultVibrator
  } else {
    context.getSystemService(Vibrator::class.java)
  }
  private var player: MediaPlayer? = null

  @Suppress("DEPRECATION") // The replacements need newer Android versions than the app does.
  fun start() {
    stop()
    // Pauses music.
    audio.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    // The alarm sound can be set to none, or be a file that's gone.
    player = listOf(RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE, RingtoneManager.TYPE_NOTIFICATION)
      .firstNotNullOfOrNull { play(RingtoneManager.getDefaultUri(it)) }
    vibrator.vibrate(longArrayOf(0, 600, 400), 0, attributes)
  }

  @Suppress("DEPRECATION")
  fun stop() {
    vibrator.cancel()
    player?.release()
    player = null
    audio.abandonAudioFocus(null)
  }

  private fun play(sound: Uri): MediaPlayer? {
    val player = MediaPlayer()
    return try {
      player.setAudioAttributes(attributes)
      player.setDataSource(context, sound)
      player.isLooping = true
      player.prepare()
      player.start()
      player
    } catch (_: IOException) {
      player.release()
      null
    }
  }
}
