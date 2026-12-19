package au.com.zeroultra.bitscrush

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * Low-latency native procedural synth & VibrationEffect haptic feedback
 * driven directly by C99 g_machine.sfx_queue events.
 */
class SynthAudioEngine(context: Context) {
    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }

    private val bitNotes = doubleArrayOf(261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25)
    private val pentatonic = doubleArrayOf(523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98, 1760.0)

    fun handleSfxEvents(events: IntArray, count: Int) {
        for (i in 0 until count) {
            val type = events[i * 3]
            val arg0 = events[i * 3 + 1]
            when (type) {
                1, 2 -> { // BIT_ON / BIT_OFF
                    val f = bitNotes[arg0 and 7] * if (type == 1) 1.5 else 0.9
                    playTone(f, 65, 0.28f)
                    haptic(12, 70)
                }
                4, 5 -> { // MATCH / MULTI_KILL
                    val idx = (arg0 - 1).coerceIn(0, pentatonic.lastIndex)
                    playTone(pentatonic[idx], 140, 0.35f)
                    haptic(if (type == 5) 45 else 24, if (type == 5) 220 else 150)
                }
                7, 9, 18, 20 -> { // FEVER / LEVEL_UP / JACKPOT / CRATE_OPEN
                    playTone(1046.5, 220, 0.38f)
                    haptic(60, 255)
                }
                8, 10 -> { // BOSS_SPAWN / DAMAGE
                    playTone(146.8, 240, 0.42f)
                    haptic(85, 255)
                }
                11 -> { // WRONG
                    playTone(165.0, 140, 0.30f)
                    haptic(35, 160)
                }
                21 -> { val u = cwUnitMs(); playCw(600.0, u, 0.50f); haptic(18, 90) }         // MORSE_DIT
                22 -> { val u = cwUnitMs(); playCw(600.0, u * 3, 0.50f); haptic(55, 160) }    // MORSE_DAH
                23 -> { playCwSequence(events[i * 3 + 2], 600.0, cwUnitMs(), 0.54f) }         // MORSE_PLAY
                24 -> { playTone(460.0, 45, 0.25f); haptic(10, 70) }   // SHIFT_SLIDE
                25 -> { playTone(880.0, 220, 0.40f); haptic(65, 255) } // SHIFT_FUSE
                12, 13, 14 -> { // EMP / FREEZE / ZAP
                    playTone(880.0, 180, 0.35f)
                    haptic(40, 200)
                }
            }
        }
    }

    private fun haptic(ms: Long, amp: Int) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        v.vibrate(VibrationEffect.createOneShot(ms, amp.coerceIn(1, 255)))
    }


    private fun cwUnitMs(): Int = when (NativeCore.getMorseSpeed() % 3) {
        0 -> 150 // Slow (~8 WPM)
        2 -> 55  // Fast (~22 WPM)
        else -> 92 // Med (~13 WPM)
    }

    private fun playCwSequence(code: Int, freqHz: Double, unitMs: Int, vol: Float) {
        val len = (code ushr 8) and 7
        val bits = code and 0xFF
        if (len <= 0) return
        thread(isDaemon = true) {
            val sr = 22050
            val ramp = (sr * 3) / 1000
            var totalMs = 0
            for (b in 0 until len) {
                val isDah = ((bits ushr (len - 1 - b)) and 1) != 0
                totalMs += if (isDah) unitMs * 3 else unitMs
                if (b + 1 < len) totalMs += unitMs
            }
            val pcm = ShortArray((sr * totalMs) / 1000)
            var cursor = 0
            for (b in 0 until len) {
                val isDah = ((bits ushr (len - 1 - b)) and 1) != 0
                val durSamples = (sr * (if (isDah) unitMs * 3 else unitMs)) / 1000
                for (i in 0 until durSamples) {
                    if (cursor + i >= pcm.size) break
                    val env = when {
                        i < ramp -> i.toDouble() / ramp
                        i > durSamples - ramp -> (durSamples - i).toDouble() / ramp
                        else -> 1.0
                    }
                    val s = sin(2.0 * PI * freqHz * i.toDouble() / sr) * env * vol * Short.MAX_VALUE
                    pcm[cursor + i] = s.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
                }
                cursor += durSamples + (sr * unitMs) / 1000
            }
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sr)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(pcm.size * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track.write(pcm, 0, pcm.size)
            track.play()
            Thread.sleep((totalMs + 40).toLong())
            track.release()
        }
    }

    private fun playCw(freqHz: Double, durMs: Int, vol: Float) {
        thread(isDaemon = true) {
            val sr = 22050
            val samples = (sr * durMs) / 1000
            val ramp = (sr * 3) / 1000
            val pcm = ShortArray(samples)
            for (i in 0 until samples) {
                val env = when {
                    i < ramp -> i.toDouble() / ramp
                    i > samples - ramp -> (samples - i).toDouble() / ramp
                    else -> 1.0
                }
                val s = sin(2.0 * PI * freqHz * i.toDouble() / sr) * env * vol * Short.MAX_VALUE
                pcm[i] = s.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
            }
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sr)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(pcm.size * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track.write(pcm, 0, pcm.size)
            track.play()
            Thread.sleep((durMs + 30).toLong())
            track.release()
        }
    }

    private fun playTone(freqHz: Double, durMs: Int, vol: Float) {
        thread(isDaemon = true) {
            val sr = 22050
            val samples = (sr * durMs) / 1000
            val pcm = ShortArray(samples)
            for (i in 0 until samples) {
                val t = i.toDouble() / sr
                val env = exp(-t * 14.0)
                val s = sin(2.0 * PI * freqHz * t) * env * vol * Short.MAX_VALUE
                pcm[i] = s.toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
            }
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sr)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(pcm.size * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track.write(pcm, 0, pcm.size)
            track.play()
            Thread.sleep((durMs + 30).toLong())
            track.release()
        }
    }
}
