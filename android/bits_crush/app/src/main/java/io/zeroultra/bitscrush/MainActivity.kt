package io.zeroultra.bitscrush

import android.annotation.SuppressLint
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/**
 * Native Android Bits Crush Activity:
 * - Full-bleed OpenGL ES 3.0 5-pass HDR Bloom & Shader Arena (GLSurfaceView + gles3_renderer.c)
 * - Hardware-accelerated Canvas overlay (ArenaOverlayView) for crisp packet letters, Morse pills,
 *   Quick Fox 12-drill ticker, Shift rows, callouts, and live RF oscilloscope
 * - Morse Code Card Pro (MorseCardView, standard CW: DIT left / DAH right)
 * - Bare-metal 48 kHz low-latency streaming VCA CW audio + haptics (SynthAudioEngine)
 */
class MainActivity : AppCompatActivity() {

    private companion object {
        val MODE_NAMES = arrayOf("BINARY", "MORSE TX", "SHIFT", "MORSE RX", "QUICK FOX")
        val SPEED_NAMES = arrayOf("SLOW", "MED", "FAST")
        val KEY_NAMES = arrayOf("KEY", "KEY", "PAD", "CARD")
    }

    private lateinit var glView: GLSurfaceView
    private lateinit var overlayView: ArenaOverlayView
    private lateinit var morseCardView: MorseCardView
    private lateinit var playGames: PlayGamesManager
    private lateinit var audioEngine: SynthAudioEngine

    // Top HUD views
    private lateinit var shieldsText: TextView
    private lateinit var levelScoreText: TextView
    private lateinit var modeBtn: TextView
    private lateinit var speedBtn: TextView
    private lateinit var keyModeBtn: TextView
    private lateinit var feverBarFill: View
    private lateinit var feverText: TextView

    // Mode-specific bottom docks
    private lateinit var morseDock: LinearLayout
    private lateinit var morsePadRow: LinearLayout
    private lateinit var straightKeyBtn: TextView
    private lateinit var binaryDock: LinearLayout
    private lateinit var shiftDock: LinearLayout
    private lateinit var rxDock: LinearLayout
    private val keyButtons = arrayOfNulls<Button>(8)
    private val rxButtons = arrayOfNulls<TextView>(4)

    // Zero-allocation JNI snapshot buffers
    private val hudBuf = IntArray(28)
    private val pktBuf = IntArray(64 * 7)
    private val fltBuf = IntArray(32 * 6)
    private val metaBuf = IntArray(32)
    private val scopeFrameBuf = IntArray(18)
    private val bytesBuf = ByteArray(176)
    private val sfxBuf = IntArray(96)
    private val pgsBuf = IntArray(48)

    private var lastRenderedMode = -1
    private var lastRenderedKeyMode = -1
    private var straightKeyHeld = false

    private val bitColors = intArrayOf(
        Color.parseColor("#3D5AFE"), Color.parseColor("#0094FF"),
        Color.parseColor("#00FFE6"), Color.parseColor("#00FF59"),
        Color.parseColor("#4AFF00"), Color.parseColor("#E6FF00"),
        Color.parseColor("#FF9C00"), Color.parseColor("#FF2929"),
    )

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun makePillBg(fillHex: String, strokeHex: String, radiusDp: Int = 14, strokeDp: Int = 1): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(Color.parseColor(fillHex))
            setStroke(dp(strokeDp).coerceAtLeast(2), Color.parseColor(strokeHex))
        }
    }

    private fun makePadBg(topHex: String, botHex: String, strokeHex: String, radiusDp: Int = 14): GradientDrawable {
        return GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(Color.parseColor(topHex), Color.parseColor(botHex))
        ).apply {
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(2), Color.parseColor(strokeHex))
        }
    }

    private fun makeHudPill(text: String, fillHex: String, strokeHex: String, textHex: String = "#FFFFFF", onClick: () -> Unit): TextView {
        return TextView(this).apply {
            this.text = text
            setTextColor(Color.parseColor(textHex))
            textSize = 10f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = makePillBg(fillHex, strokeHex, 14, 1)
            setPadding(dp(6), dp(4), dp(6), dp(4))
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(dp(2), 0, dp(2), 0) }
            setOnClickListener { onClick() }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        NativeCore.init((System.currentTimeMillis() and 0x7FFFFFFFL).toInt())
        audioEngine = SynthAudioEngine(this)
        playGames = PlayGamesManager(
            activity = this,
            onGamerTagReady = { _ -> },
            onCloudSaveLoaded = { bytes -> NativeCore.importSaveBytes(bytes) },
        )
        playGames.initializeAndSignIn()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0A0618"))
        }

        // ---------- TOP HUD BAR ----------
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#0E0922"))
            setPadding(dp(8), dp(6), dp(8), dp(6))
        }

        shieldsText = TextView(this).apply {
            text = "🛡️🛡️🛡️"
            textSize = 13f
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { setMargins(0, 0, dp(6), 0) }
        }
        levelScoreText = TextView(this).apply {
            text = "LV 1  0"
            setTextColor(Color.parseColor("#70F5FF"))
            textSize = 11f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        modeBtn = makeHudPill("MORSE TX", "#1A1240", "#00F0FF", "#FFFFFF") {
            glView.queueEvent {
                val next = (hudBuf[20] + 1) % 5
                NativeCore.setGameMode(next)
                NativeCore.startRun()
            }
        }
        speedBtn = makeHudPill("⚡ MED", "#0D2B38", "#00E5B8", "#9EFFEC") {
            glView.queueEvent {
                val next = (hudBuf[21] + 1) % 3
                NativeCore.setMorseSpeed(next)
            }
        }
        keyModeBtn = makeHudPill("🃏 CARD", "#2E2410", "#F0C850", "#FFE999") {
            glView.queueEvent { NativeCore.toggleMorseKeyMode() }
        }
        val gearBtn = makeHudPill("⚙", "#1A1533", "#00E5FF", "#E8F9FF") { showOptionsMenu() }

        topBar.addView(shieldsText)
        topBar.addView(levelScoreText)
        topBar.addView(modeBtn)
        topBar.addView(speedBtn)
        topBar.addView(keyModeBtn)
        topBar.addView(gearBtn)
        root.addView(topBar)

        // ---------- FEVER PROGRESS STRIP ----------
        val feverContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#130C2B"))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(18))
        }
        feverBarFill = View(this).apply {
            setBackgroundColor(Color.parseColor("#66FF9020"))
            layoutParams = FrameLayout.LayoutParams(0, FrameLayout.LayoutParams.MATCH_PARENT)
        }
        feverText = TextView(this).apply {
            text = "FEVER 0%"
            setTextColor(Color.parseColor("#DDD0FF"))
            textSize = 9.5f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }
        feverContainer.addView(feverBarFill)
        feverContainer.addView(feverText)
        root.addView(feverContainer)

        // ---------- ARENA: GLES3 SHADERS + CANVAS2D OVERLAY ----------
        val arenaFrame = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        glView = GLSurfaceView(this).apply {
            setEGLContextClientVersion(3)
            setRenderer(object : GLSurfaceView.Renderer {
                private var lastNs = System.nanoTime()
                override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
                    NativeCore.onSurfaceCreated()
                    NativeCore.startRun()
                }
                override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
                    NativeCore.onSurfaceChanged(width, height)
                }
                override fun onDrawFrame(gl: GL10?) {
                    val now = System.nanoTime()
                    val dtMs = ((now - lastNs) / 1_000_000f).coerceIn(1f, 50f)
                    lastNs = now
                    NativeCore.stepAndRender(dtMs)

                    val sfxN = NativeCore.drainSfx(sfxBuf)
                    if (sfxN > 0) audioEngine.handleSfxEvents(sfxBuf, sfxN)

                    val pgsN = NativeCore.drainPgs(pgsBuf)
                    if (pgsN > 0) {
                        playGames.dispatchEvents(pgsBuf, pgsN) { NativeCore.exportSaveBytes() }
                    }

                    NativeCore.readHud(hudBuf)
                    val pktN = NativeCore.readPackets(pktBuf)
                    val fltN = NativeCore.readFloaters(fltBuf)
                    NativeCore.readOverlayState(metaBuf, scopeFrameBuf, bytesBuf)

                    // Copy lightweight snapshot to overlay view on UI thread
                    val snapHud = hudBuf.clone()
                    val snapMeta = metaBuf.clone()
                    val snapScope = scopeFrameBuf.clone()
                    val snapBytes = bytesBuf.clone()
                    val snapPkts = if (pktN > 0) pktBuf.copyOf(pktN * 7) else null
                    val snapFlts = if (fltN > 0) fltBuf.copyOf(fltN * 6) else null

                    runOnUiThread {
                        updateUiFromSnapshot(snapHud, snapMeta, snapScope, snapBytes, snapPkts, pktN, snapFlts, fltN)
                    }
                }
            })
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }

        overlayView = ArenaOverlayView(
            context = this,
            onShiftRowTap = { row -> glView.queueEvent { NativeCore.shiftSelect(row) } },
            onDrillPillTap = { glView.queueEvent { NativeCore.pangramNext() } }
        ).apply {
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }

        arenaFrame.addView(glView)
        arenaFrame.addView(overlayView)
        root.addView(arenaFrame)

        // ---------- BOTTOM DOCKS ----------
        val dockWrapper = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B081A"))
            setPadding(dp(6), dp(6), dp(6), dp(8))
        }

        // 1. MORSE TX / QUICK FOX DOCK (Card Pro + DIT Left / ((●)) / DAH Right)
        morseDock = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT)
        }
        morseCardView = MorseCardView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(200)).apply {
                bottomMargin = dp(6)
            }
        }
        morseDock.addView(morseCardView)

        morsePadRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(64))
        }

        // Universal CW standard: DIT on LEFT, ((●)) center, DAH on RIGHT
        val ditPad = TextView(this).apply {
            text = "●  DIT"
            setTextColor(Color.WHITE)
            textSize = 18f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = makePadBg("#00D47E", "#008A54", "#6BFFBE", 14)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                setMargins(dp(4), 0, dp(4), 0)
            }
            setOnTouchListener { v, ev ->
                when (ev.action) {
                    MotionEvent.ACTION_DOWN -> {
                        v.alpha = 0.78f
                        v.translationY = dp(2).toFloat()
                        glView.queueEvent {
                            NativeCore.morseTap(false)
                            val n = NativeCore.drainSfx(sfxBuf)
                            if (n > 0) audioEngine.handleSfxEvents(sfxBuf, n)
                        }
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.alpha = 1.0f
                        v.translationY = 0f
                        true
                    }
                    else -> false
                }
            }
        }

        val centerKeyPad = TextView(this).apply {
            text = "((●))"
            setTextColor(Color.parseColor("#E6F8FF"))
            textSize = 16f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = makePadBg("#222638", "#121520", "#4A5270", 14)
            layoutParams = LinearLayout.LayoutParams(dp(72), LinearLayout.LayoutParams.MATCH_PARENT).apply {
                setMargins(dp(2), 0, dp(2), 0)
            }
            setOnTouchListener { v, ev ->
                when (ev.action) {
                    MotionEvent.ACTION_DOWN -> {
                        v.alpha = 0.75f
                        glView.queueEvent {
                            NativeCore.morseCommit()
                            val n = NativeCore.drainSfx(sfxBuf)
                            if (n > 0) audioEngine.handleSfxEvents(sfxBuf, n)
                        }
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.alpha = 1.0f
                        true
                    }
                    else -> false
                }
            }
        }

        val dahPad = TextView(this).apply {
            text = "▬  DAH"
            setTextColor(Color.WHITE)
            textSize = 18f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = makePadBg("#E82E58", "#A31538", "#FF7A99", 14)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                setMargins(dp(4), 0, dp(4), 0)
            }
            setOnTouchListener { v, ev ->
                when (ev.action) {
                    MotionEvent.ACTION_DOWN -> {
                        v.alpha = 0.78f
                        v.translationY = dp(2).toFloat()
                        glView.queueEvent {
                            NativeCore.morseTap(true)
                            val n = NativeCore.drainSfx(sfxBuf)
                            if (n > 0) audioEngine.handleSfxEvents(sfxBuf, n)
                        }
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.alpha = 1.0f
                        v.translationY = 0f
                        true
                    }
                    else -> false
                }
            }
        }

        morsePadRow.addView(ditPad)
        morsePadRow.addView(centerKeyPad)
        morsePadRow.addView(dahPad)
        morseDock.addView(morsePadRow)

        // Full-width Straight Key (visible in KEY mode)
        straightKeyBtn = TextView(this).apply {
            text = "STRAIGHT KEY  (TAP = DIT · HOLD = DAH)"
            setTextColor(Color.WHITE)
            textSize = 15f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = makePadBg("#8C6214", "#47300A", "#FFD45A", 14)
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(72)).apply {
                setMargins(dp(4), 0, dp(4), 0)
            }
            setOnTouchListener { v, ev ->
                when (ev.action) {
                    MotionEvent.ACTION_DOWN -> {
                        straightKeyHeld = true
                        v.alpha = 0.80f
                        audioEngine.setKeyDown(true)
                        glView.queueEvent { NativeCore.morseKeyDown() }
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        if (straightKeyHeld) {
                            straightKeyHeld = false
                            v.alpha = 1.0f
                            audioEngine.setKeyDown(false)
                            glView.queueEvent {
                                NativeCore.morseKeyUp()
                                val n = NativeCore.drainSfx(sfxBuf)
                                if (n > 0) audioEngine.handleSfxEvents(sfxBuf, n)
                            }
                        }
                        true
                    }
                    else -> false
                }
            }
        }
        morseDock.addView(straightKeyBtn)
        dockWrapper.addView(morseDock)

        // 2. BINARY 8-KEY RAINBOW PIANO DOCK
        binaryDock = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(72))
        }
        for (bit in 7 downTo 0) {
            val weightVal = 1 shl bit
            val btn = Button(this).apply {
                text = weightVal.toString()
                setTextColor(Color.WHITE)
                textSize = 12f
                maxLines = 1
                setPadding(0, 0, 0, 0)
                typeface = Typeface.DEFAULT_BOLD
                setBackgroundColor(Color.parseColor("#1D1135"))
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                    setMargins(dp(2), 0, dp(2), 0)
                }
                setOnTouchListener { _, ev ->
                    if (ev.action == MotionEvent.ACTION_DOWN) {
                        glView.queueEvent { NativeCore.flipBit(bit) }
                        true
                    } else false
                }
            }
            keyButtons[bit] = btn
            binaryDock.addView(btn)
        }
        dockWrapper.addView(binaryDock)

        // 3. SHIFT REGISTER DOCK
        shiftDock = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(64))
        }
        val rolBtn = TextView(this).apply {
            text = "◀ ROL"
            setTextColor(Color.WHITE); textSize = 15f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
            background = makePadBg("#0A589C", "#06325C", "#00F0FF", 12)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply { setMargins(dp(3), 0, dp(3), 0) }
            setOnTouchListener { _, ev -> if (ev.action == MotionEvent.ACTION_DOWN) { glView.queueEvent { NativeCore.shiftSlide(metaBuf[2], -1) }; true } else false }
        }
        val fuseBtn = TextView(this).apply {
            text = "FUSE (OR)"
            setTextColor(Color.WHITE); textSize = 15f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
            background = makePadBg("#8C6C14", "#4D3908", "#FFE055", 12)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1.15f).apply { setMargins(dp(3), 0, dp(3), 0) }
            setOnTouchListener { _, ev -> if (ev.action == MotionEvent.ACTION_DOWN) { glView.queueEvent { NativeCore.shiftFuse() }; true } else false }
        }
        val rorBtn = TextView(this).apply {
            text = "ROR ▶"
            setTextColor(Color.WHITE); textSize = 15f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
            background = makePadBg("#96146E", "#540A3D", "#FF4AD8", 12)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply { setMargins(dp(3), 0, dp(3), 0) }
            setOnTouchListener { _, ev -> if (ev.action == MotionEvent.ACTION_DOWN) { glView.queueEvent { NativeCore.shiftSlide(metaBuf[2], 1) }; true } else false }
        }
        shiftDock.addView(rolBtn); shiftDock.addView(fuseBtn); shiftDock.addView(rorBtn)
        dockWrapper.addView(shiftDock)

        // 4. MORSE RX CHOICE DOCK
        rxDock = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(64))
        }
        for (i in 0 until 4) {
            val idx = i
            val btn = TextView(this).apply {
                text = "?"
                setTextColor(Color.WHITE); textSize = 20f; typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER
                background = makePadBg("#1B2B5C", "#0E1736", "#00F0FF", 12)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply { setMargins(dp(3), 0, dp(3), 0) }
                setOnTouchListener { _, ev ->
                    if (ev.action == MotionEvent.ACTION_DOWN) {
                        val ch = metaBuf[6 + idx]
                        if (ch > 0) glView.queueEvent { NativeCore.morseRxGuess(ch) }
                        true
                    } else false
                }
            }
            rxButtons[i] = btn
            rxDock.addView(btn)
        }
        val replayBtn = TextView(this).apply {
            text = "🔊"
            setTextColor(Color.WHITE); textSize = 20f; gravity = Gravity.CENTER
            background = makePadBg("#3A2510", "#1F1306", "#FFD45A", 12)
            layoutParams = LinearLayout.LayoutParams(dp(54), LinearLayout.LayoutParams.MATCH_PARENT).apply { setMargins(dp(3), 0, dp(3), 0) }
            setOnTouchListener { _, ev -> if (ev.action == MotionEvent.ACTION_DOWN) { glView.queueEvent { NativeCore.morseRxReplay() }; true } else false }
        }
        rxDock.addView(replayBtn)
        dockWrapper.addView(rxDock)

        root.addView(dockWrapper)

        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(root)
    }

    private fun updateUiFromSnapshot(
        hud: IntArray, meta: IntArray, scopeF: IntArray, bytes: ByteArray,
        pkts: IntArray?, pktN: Int, flts: IntArray?, fltN: Int
    ) {
        val score = hud[1]
        val level = hud[2]
        val shields = hud[5].coerceIn(0, 5)
        val reg = hud[8]
        val enabledBits = hud[9]
        val feverRaw = hud[11]
        val mode = hud[20].coerceIn(0, 4)
        val speed = hud[21].coerceIn(0, 2)
        val keyMode = hud[22].coerceIn(0, 3)
        val ituStrict = hud[23]

        shieldsText.text = if (shields > 0) "🛡️".repeat(shields) else "💀"
        levelScoreText.text = "L$level $score"
        modeBtn.text = MODE_NAMES[mode]
        speedBtn.text = "⚡ ${SPEED_NAMES[speed]}"
        keyModeBtn.text = if (keyMode == 3) "🃏 CARD" else KEY_NAMES[keyMode]
        val isMorseMode = (mode == NativeCore.MODE_MORSE || mode == NativeCore.MODE_PANGRAM)
        speedBtn.visibility = if (isMorseMode || mode == NativeCore.MODE_MORSE_RX) View.VISIBLE else View.GONE
        keyModeBtn.visibility = if (isMorseMode) View.VISIBLE else View.GONE

        // Update Fever bar
        val feverParentW = (feverBarFill.parent as? View)?.width ?: 0
        if (feverRaw > 0) {
            feverBarFill.setBackgroundColor(Color.parseColor("#99FF37A5"))
            feverBarFill.layoutParams.width = feverParentW
            feverText.text = "SUGAR FEVER 2x!  (${"%.1f".format(feverRaw / 1000f)}s)"
        } else {
            val pct = (-feverRaw).coerceIn(0, 100)
            feverBarFill.setBackgroundColor(Color.parseColor("#66FF9020"))
            feverBarFill.layoutParams.width = (feverParentW * pct) / 100
            feverText.text = "FEVER $pct%"
        }
        feverBarFill.requestLayout()

        // Switch bottom dock when mode or keyMode changes
        if (mode != lastRenderedMode || keyMode != lastRenderedKeyMode) {
            lastRenderedMode = mode
            lastRenderedKeyMode = keyMode
            morseDock.visibility = if (isMorseMode) View.VISIBLE else View.GONE
            binaryDock.visibility = if (mode == NativeCore.MODE_BINARY) View.VISIBLE else View.GONE
            shiftDock.visibility = if (mode == NativeCore.MODE_SHIFT) View.VISIBLE else View.GONE
            rxDock.visibility = if (mode == NativeCore.MODE_MORSE_RX) View.VISIBLE else View.GONE

            val isCard = (keyMode == 3)
            val isStraight = (keyMode == 0 || keyMode == 1)
            morseCardView.visibility = if (isCard) View.VISIBLE else View.GONE
            straightKeyBtn.visibility = if (isStraight && !isCard) View.VISIBLE else View.GONE
            morsePadRow.visibility = if (isStraight && !isCard) View.GONE else View.VISIBLE
        }

        // Update Morse Card live trace & target highlight
        if (isMorseMode && keyMode == 3) {
            val mlen = meta[0].coerceIn(0, 8)
            val sb = StringBuilder(mlen)
            for (i in 0 until mlen) sb.append((bytes[i].toInt() and 0xFF).toChar())
            morseCardView.typedCode = sb.toString()
            val tgt = meta[25]
            morseCardView.targetChar = if (tgt in 32..126) tgt.toChar() else '\u0000'
            morseCardView.invalidate()
        }

        // Update Binary piano state
        if (mode == NativeCore.MODE_BINARY) {
            for (bit in 0 until 8) {
                val btn = keyButtons[bit] ?: continue
                val isOn = ((reg shr bit) and 1) != 0
                val locked = bit >= enabledBits
                btn.alpha = if (locked) 0.25f else 1.0f
                btn.setBackgroundColor(if (isOn) bitColors[bit] else Color.parseColor("#1D1135"))
            }
        }

        // Update Morse RX choices
        if (mode == NativeCore.MODE_MORSE_RX) {
            for (i in 0 until 4) {
                val ch = meta[6 + i]
                rxButtons[i]?.text = if (ch in 32..126) ch.toChar().toString() else "?"
            }
        }

        // Push snapshot to Canvas overlay & redraw
        overlayView.gameMode = mode
        overlayView.morseSpeed = speed
        overlayView.ituStrict = ituStrict
        overlayView.shields = shields
        overlayView.pangramIdx = hud[24]
        overlayView.pangramPos = hud[25]
        overlayView.pangramLen = hud[26]
        overlayView.fieldH = hud[27] / 100f
        overlayView.packetCount = pktN
        overlayView.floaterCount = fltN
        if (pkts != null) System.arraycopy(pkts, 0, overlayView.packets, 0, pkts.size)
        if (flts != null) System.arraycopy(flts, 0, overlayView.floaters, 0, flts.size)
        System.arraycopy(meta, 0, overlayView.meta, 0, 32)
        System.arraycopy(scopeF, 0, overlayView.scopeFrames, 0, 18)
        System.arraycopy(bytes, 0, overlayView.bytes, 0, 176)
        overlayView.invalidate()
    }


    private fun showOptionsMenu() {
        val mode = hudBuf[20].coerceIn(0, 4)
        val speed = hudBuf[21].coerceIn(0, 2)
        val keyMode = hudBuf[22].coerceIn(0, 3)
        val ituStrict = hudBuf[23] != 0
        val pacerOn = metaBuf[26] != 0
        val drillNum = (hudBuf[24] % 12 + 12) % 12 + 1
        val wpmStr = when (speed) { 0 -> "8 WPM"; 2 -> "22 WPM"; else -> "13 WPM" }

        val items = arrayOf(
            "Game Mode:  ${MODE_NAMES[mode]}  (Tap to cycle)",
            "CW Speed:  ${SPEED_NAMES[speed]} ($wpmStr)",
            "Keyer Style:  ${if (keyMode == 3) "MORSE CARD PRO" else if (keyMode == 2) "DUAL PADDLE" else "STRAIGHT KEY"}",
            "Quick Fox Pacer:  ${if (pacerOn) "ON (ITU-R $wpmStr)" else "OFF (Free Pace)"}",
            "Timing Spec:  ${if (ituStrict) "ITU-R M.1677-1 STRICT" else "ARCADE"}",
            "Skip Quick Fox Drill  (Drill $drillNum/12 → Next)",
            "🏆 Play Games Leaderboard",
            "🎖️ Play Games Achievements",
            "🔄 Restart Run"
        )

        AlertDialog.Builder(this)
            .setTitle("⚙  BITS CRUSH OPTIONS")
            .setItems(items) { _, which ->
                when (which) {
                    0 -> glView.queueEvent {
                        NativeCore.setGameMode((hudBuf[20] + 1) % 5)
                        NativeCore.startRun()
                    }
                    1 -> glView.queueEvent { NativeCore.setMorseSpeed((hudBuf[21] + 1) % 3) }
                    2 -> glView.queueEvent { NativeCore.toggleMorseKeyMode() }
                    3 -> glView.queueEvent { NativeCore.togglePangramPacer() }
                    4 -> glView.queueEvent { NativeCore.toggleItuStrict() }
                    5 -> glView.queueEvent {
                        if (hudBuf[20] != NativeCore.MODE_PANGRAM) {
                            NativeCore.setGameMode(NativeCore.MODE_PANGRAM)
                            NativeCore.startRun()
                        } else {
                            NativeCore.pangramNext()
                        }
                    }
                    6 -> playGames.showLeaderboard()
                    7 -> playGames.showAchievements()
                    8 -> glView.queueEvent { NativeCore.startRun() }
                }
            }
            .setNegativeButton("Close", null)
            .show()
    }

    override fun onPause() {
        super.onPause()
        audioEngine.setKeyDown(false)
        glView.onPause()
        NativeCore.setPaused(true)
    }

    override fun onResume() {
        super.onResume()
        glView.onResume()
        NativeCore.setPaused(false)
    }

    override fun onDestroy() {
        audioEngine.release()
        super.onDestroy()
    }
}
