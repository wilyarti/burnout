package io.zeroultra.bitscrush

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.Process
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

/**
 * Bare-metal low-latency streaming 48 kHz CW VCA + polyphonic arcade SFX synthesizer
 * using a single persistent AudioTrack (PERFORMANCE_MODE_LOW_LATENCY) on an URGENT_AUDIO thread.
 * Matches the Linux native cw_audio.c engine:
 * - Phase-continuous 600 Hz sine carrier with 2 ms attack / 2.5 ms release VCA
 * - 1.8 ms 3.2 kHz brass-contact click
 * - 16 ms snap-cut preemption so rapid DAH bursts never queue-lag or mush
 * - Live straight-key gate (setKeyDown)
 */
class SynthAudioEngine(context: Context) {

    private companion object {
        const val SR = 48000
        const val CHUNK_FRAMES = 256
        const val CW_Q_CAP = 32
        const val SFX_Q_CAP = 64
        const val MAX_VOICES = 16
    }

    private class CwPulse {
        var onSamples = 0
        var gapSamples = 0
        var freq = 600.0
        var withClick = false
        var preempt = false
    }

    private class SfxCmd {
        var f0 = 440f
        var f1 = 440f
        var gain = 0.2f
        var delay = 0
        var dur = 1
        var wave = 0
    }

    private class Voice {
        var f0 = 440f
        var f1 = 440f
        var gain = 0.2f
        var phase = 0f
        var delay = 0
        var elapsed = 0
        var dur = 1
        var wave = 0
        var active = false
    }

    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }

    private val bitNotes = floatArrayOf(261.63f, 293.66f, 329.63f, 392.00f, 440.00f, 523.25f, 587.33f, 659.25f)
    private val pentatonic = floatArrayOf(261.63f, 293.66f, 329.63f, 392.00f, 440.00f, 523.25f, 587.33f, 659.25f, 783.99f, 880.00f)

    private val cwQueue = Array(CW_Q_CAP) { CwPulse() }
    private val cwHead = AtomicInteger(0)
    private val cwTail = AtomicInteger(0)

    private val sfxQueue = Array(SFX_Q_CAP) { SfxCmd() }
    private val sfxHead = AtomicInteger(0)
    private val sfxTail = AtomicInteger(0)

    private val keyDown = AtomicBoolean(false)
    private val clickTrig = AtomicBoolean(false)
    private val running = AtomicBoolean(true)

    private var audioTrack: AudioTrack? = null
    private var audioThread: Thread? = null

    init {
        startStream()
    }

    private fun startStream() {
        val minBuf = AudioTrack.getMinBufferSize(
            SR,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(CHUNK_FRAMES * 4)

        val builder = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(SR)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(minBuf)
            .setTransferMode(AudioTrack.MODE_STREAM)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
        }

        val track = try {
            builder.build()
        } catch (_: Throwable) {
            null
        } ?: return

        audioTrack = track
        track.play()

        audioThread = Thread({
            try {
                Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
            } catch (_: Throwable) {
            }

            val pcm = ShortArray(CHUNK_FRAMES)
            val voices = Array(MAX_VOICES) { Voice() }

            var cwPhase = 0.0
            var cwEnv = 0.0f
            var cwFreq = 600.0
            var cwOnRem = 0
            var cwGapRem = 0
            var clickEnv = 0.0f
            var clickPh = 0.0

            val atkStep = 1.0f / (0.0020f * SR)
            val relStep = 1.0f / (0.0025f * SR)
            val clickDecay = 0.965f
            val twoPiSr = (2.0 * PI) / SR
            val snapGapSamples = (SR * 16) / 1000

            while (running.get()) {
                // Drain SFX queue
                var st = sfxTail.get()
                val sh = sfxHead.get()
                while (st != sh) {
                    val cmd = sfxQueue[st and (SFX_Q_CAP - 1)]
                    for (v in voices) {
                        if (!v.active) {
                            v.f0 = cmd.f0
                            v.f1 = cmd.f1
                            v.gain = cmd.gain
                            v.phase = 0f
                            v.delay = cmd.delay
                            v.elapsed = 0
                            v.dur = cmd.dur
                            v.wave = cmd.wave
                            v.active = true
                            break
                        }
                    }
                    st++
                }
                sfxTail.set(st)

                if (clickTrig.getAndSet(false)) {
                    clickEnv = 0.22f
                    clickPh = 0.0
                }
                val held = keyDown.get()

                for (i in 0 until CHUNK_FRAMES) {
                    if (!held) {
                        val ct = cwTail.get()
                        val ch = cwHead.get()
                        if (ct != ch) {
                            val p = cwQueue[ct and (CW_Q_CAP - 1)]
                            if (p.preempt && (cwOnRem > 0 || cwGapRem > snapGapSamples)) {
                                cwOnRem = 0
                                if (cwGapRem == 0 || cwGapRem > snapGapSamples) {
                                    cwGapRem = snapGapSamples
                                }
                            }
                            if (cwOnRem == 0 && cwGapRem == 0) {
                                cwOnRem = p.onSamples
                                cwGapRem = p.gapSamples
                                cwFreq = p.freq
                                if (p.withClick) {
                                    clickEnv = 0.20f
                                    clickPh = 0.0
                                }
                                cwTail.set(ct + 1)
                            }
                        }
                    }

                    val gate = when {
                        held -> {
                            cwFreq = 600.0
                            true
                        }
                        cwOnRem > 0 -> {
                            cwOnRem--
                            true
                        }
                        cwGapRem > 0 -> {
                            cwGapRem--
                            false
                        }
                        else -> false
                    }

                    if (gate) {
                        cwEnv += atkStep
                        if (cwEnv > 1.0f) cwEnv = 1.0f
                    } else {
                        cwEnv -= relStep
                        if (cwEnv < 0.0f) cwEnv = 0.0f
                    }

                    var sample = 0.0f
                    if (cwEnv > 0.0001f) {
                        sample += (sin(cwPhase) * cwEnv * 0.50).toFloat()
                    }
                    cwPhase += twoPiSr * cwFreq
                    if (cwPhase > 2.0 * PI) cwPhase -= 2.0 * PI

                    if (clickEnv > 0.001f) {
                        sample += (sin(clickPh) * clickEnv).toFloat()
                        clickPh += twoPiSr * 3200.0
                        clickEnv *= clickDecay
                    }

                    for (v in voices) {
                        if (!v.active) continue
                        if (v.delay > 0) {
                            v.delay--
                            continue
                        }
                        val t = v.elapsed.toFloat() / v.dur.toFloat()
                        if (t >= 1.0f) {
                            v.active = false
                            continue
                        }
                        var env = (1.0f - t) * (1.0f - t)
                        if (v.elapsed < 96) env *= (v.elapsed / 96.0f)
                        val f = v.f0 + (v.f1 - v.f0) * t
                        v.phase += (twoPiSr * f).toFloat()
                        if (v.phase > (2.0 * PI).toFloat()) v.phase -= (2.0 * PI).toFloat()
                        val w = when (v.wave) {
                            0 -> sin(v.phase.toDouble()).toFloat()
                            1 -> 4.0f * abs(v.phase / (2.0 * PI).toFloat() - 0.5f) - 1.0f
                            2 -> (v.phase / PI.toFloat()) - 1.0f
                            else -> if (v.phase < PI.toFloat()) 0.7f else -0.7f
                        }
                        sample += w * env * v.gain
                        v.elapsed++
                    }

                    if (sample > 0.95f) sample = 0.95f
                    else if (sample < -0.95f) sample = -0.95f
                    pcm[i] = (sample * 32000.0f).toInt().toShort()
                }

                try {
                    track.write(pcm, 0, CHUNK_FRAMES)
                } catch (_: Throwable) {
                    break
                }
            }
        }, "BitsCrushCW").apply {
            isDaemon = true
            start()
        }
    }

    fun setKeyDown(down: Boolean) {
        keyDown.set(down)
        if (down) {
            clickTrig.set(true)
            haptic(10, 95)
        }
    }

    fun release() {
        running.set(false)
        try {
            audioThread?.join(150)
        } catch (_: Throwable) {
        }
        try {
            audioTrack?.stop()
            audioTrack?.release()
        } catch (_: Throwable) {
        }
        audioTrack = null
    }

    private fun pushCw(durSec: Float, gapSec: Float, freqHz: Double, withClick: Boolean, preempt: Boolean) {
        val h = cwHead.get()
        val t = cwTail.get()
        val maxQ = if (preempt) 2 else 12
        if (h - t >= maxQ) return
        val p = cwQueue[h and (CW_Q_CAP - 1)]
        p.onSamples = (durSec * SR).toInt().coerceAtLeast(1)
        p.gapSamples = (gapSec * SR).toInt().coerceAtLeast(1)
        p.freq = freqHz
        p.withClick = withClick
        p.preempt = preempt
        cwHead.set(h + 1)
    }

    private fun pushSfx(f0: Float, f1: Float, durSec: Float, gain: Float, wave: Int, delaySec: Float = 0f) {
        val h = sfxHead.get()
        val t = sfxTail.get()
        if (h - t >= SFX_Q_CAP - 1) return
        val c = sfxQueue[h and (SFX_Q_CAP - 1)]
        c.f0 = f0
        c.f1 = if (f1 > 0f) f1 else f0
        c.gain = gain
        c.delay = (delaySec * SR).toInt().coerceAtLeast(0)
        c.dur = (durSec * SR).toInt().coerceAtLeast(1)
        c.wave = wave
        sfxHead.set(h + 1)
    }

    private fun cwUnitSec(): Float = when (NativeCore.getMorseSpeed() % 3) {
        0 -> 0.150f // SLOW 8 WPM
        2 -> 0.055f // FAST 22 WPM
        else -> 0.092f // MED 13 WPM
    }

    fun handleSfxEvents(events: IntArray, count: Int) {
        val u = cwUnitSec()
        val gap = (u * 0.85f).coerceAtLeast(0.024f)
        for (i in 0 until count) {
            val type = events[i * 3]
            val arg0 = events[i * 3 + 1]
            val arg1 = events[i * 3 + 2]
            when (type) {
                1, 2 -> { // BIT_ON / BIT_OFF
                    val f = bitNotes[arg0 and 7]
                    val on = (type == 1)
                    pushSfx(if (on) f * 1.5f else f * 0.9f, if (on) f * 2.0f else f * 0.65f, 0.075f, if (on) 0.22f else 0.14f, if (on) 1 else 0)
                    haptic(10, 75)
                }
                4, 5 -> { // MATCH / MULTI_KILL
                    val idx = (arg0 - 1).coerceIn(0, pentatonic.lastIndex)
                    val f = pentatonic[idx]
                    pushSfx(f, f * 1.5f, 0.15f, 0.24f, 1, 0f)
                    pushSfx(f * 1.5f, f * 2.0f, 0.14f, 0.18f, 0, 0.045f)
                    if (arg1 >= 14 || type == 5) {
                        pushSfx(110f, 44f, 0.28f, 0.30f, 0, 0f)
                        pushSfx(f * 2.0f, f * 3.0f, 0.22f, 0.20f, 2, 0.08f)
                    }
                    haptic(if (type == 5) 36 else 18, if (type == 5) 220 else 145)
                }
                7, 9, 18, 20 -> { // FEVER / LEVEL_UP / JACKPOT / CRATE_OPEN
                    pushSfx(523.25f, 523.25f, 0.14f, 0.20f, 1, 0.00f)
                    pushSfx(659.25f, 659.25f, 0.14f, 0.20f, 1, 0.06f)
                    pushSfx(783.99f, 783.99f, 0.18f, 0.22f, 1, 0.12f)
                    pushSfx(1046.5f, 1046.5f, 0.24f, 0.24f, 0, 0.18f)
                    haptic(45, 235)
                }
                8, 10 -> { // BOSS_SPAWN / DAMAGE
                    pushSfx(190f, 62f, 0.26f, 0.28f, 2, 0f)
                    haptic(65, 240)
                }
                11 -> { // WRONG
                    pushSfx(175f, 92f, 0.20f, 0.26f, 2, 0f)
                    haptic(28, 155)
                }
                21 -> { // MORSE_DIT
                    pushCw(u, gap, 600.0, withClick = true, preempt = true)
                    haptic(8, 85)
                }
                22 -> { // MORSE_DAH
                    pushCw(u * 3.0f, gap, 600.0, withClick = true, preempt = true)
                    haptic(16, 140)
                }
                23 -> { // MORSE_PLAY (RX character broadcast)
                    val packed = NativeCore.morseCodeForChar(arg0)
                    val len = (packed ushr 8) and 0xFF
                    val bits = packed and 0xFF
                    for (k in 0 until len) {
                        val isDah = ((bits ushr (len - 1 - k)) and 1) != 0
                        pushCw(if (isDah) u * 3.0f else u, u, 600.0, withClick = false, preempt = false)
                    }
                }
                24 -> { // SHIFT_SLIDE
                    pushSfx(if (arg1 != 0) 460f else 380f, if (arg1 != 0) 540f else 310f, 0.06f, 0.16f, 1, 0f)
                    haptic(8, 70)
                }
                25 -> { // SHIFT_FUSE
                    pushSfx(392f, 784f, 0.18f, 0.24f, 1, 0f)
                    pushSfx(523.25f, 1046.5f, 0.22f, 0.20f, 0, 0.05f)
                    haptic(45, 235)
                }
                12, 13, 14 -> { // EMP / FREEZE / ZAP
                    pushSfx(880f, 440f, 0.18f, 0.26f, 1, 0f)
                    haptic(32, 190)
                }
            }
        }
    }

    private fun haptic(ms: Long, amp: Int) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        v.vibrate(VibrationEffect.createOneShot(ms, amp.coerceIn(1, 255)))
    }
}
