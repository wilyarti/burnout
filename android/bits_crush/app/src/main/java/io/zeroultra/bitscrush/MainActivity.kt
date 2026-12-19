package io.zeroultra.bitscrush

import android.graphics.Color
import android.graphics.Typeface
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.Gravity
import android.view.MotionEvent
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/**
 * Pure Native Android Bits Crush Activity (Zero WebView):
 * - Top HUD bar (Gamer Tag, Coins, Score, Leaderboard 🏆, Achievements 🎖️)
 * - Full-bleed OpenGL ES 3.0 GLSurfaceView driven by core/bits_crush.c + gles3_renderer.c
 * - Bottom 8-key Rainbow Piano Dock (128..1) with instant ACTION_DOWN response
 */
class MainActivity : AppCompatActivity() {

    private lateinit var glView: GLSurfaceView
    private lateinit var hudText: TextView
    private lateinit var gamerTagText: TextView
    private lateinit var playGames: PlayGamesManager
    private lateinit var audioEngine: SynthAudioEngine

    private val hudBuf = IntArray(20)
    private val sfxBuf = IntArray(96)
    private val pgsBuf = IntArray(48)
    private val keyButtons = arrayOfNulls<Button>(8)

    private val bitColors = intArrayOf(
        Color.parseColor("#3D5AFE"), Color.parseColor("#0094FF"),
        Color.parseColor("#00FFE6"), Color.parseColor("#00FF59"),
        Color.parseColor("#4AFF00"), Color.parseColor("#E6FF00"),
        Color.parseColor("#FF9C00"), Color.parseColor("#FF2929"),
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        NativeCore.init((System.currentTimeMillis() and 0x7FFFFFFFL).toInt())
        audioEngine = SynthAudioEngine(this)
        playGames = PlayGamesManager(
            activity = this,
            onGamerTagReady = { tag -> runOnUiThread { gamerTagText.text = "👤 $tag" } },
            onCloudSaveLoaded = { bytes -> NativeCore.importSaveBytes(bytes) },
        )
        playGames.initializeAndSignIn()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0D051F"))
        }

        // Top HUD + Play Games v2 Bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(16, 20, 16, 12)
        }
        gamerTagText = TextView(this).apply {
            text = "👤 PLAY GAMES"
            setTextColor(Color.parseColor("#E0C3FC"))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
        }
        hudText = TextView(this).apply {
            text = "SCORE 0 · LV 1"
            setTextColor(Color.WHITE)
            textSize = 15f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val lbBtn = Button(this).apply {
            text = "🏆"
            setOnClickListener { playGames.showLeaderboard() }
        }
        val achBtn = Button(this).apply {
            text = "🎖️"
            setOnClickListener { playGames.showAchievements() }
        }
        topBar.addView(gamerTagText)
        topBar.addView(hudText)
        topBar.addView(lbBtn)
        topBar.addView(achBtn)
        root.addView(topBar)

        // OpenGL ES 3.0 Multi-Pass Juice Arena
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
                    runOnUiThread { updateHudUi() }
                }
            })
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        root.addView(glView)

        // Bottom 8-Key Rainbow Piano Dock (128..1) with instant ACTION_DOWN touch
        val pianoRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(8, 12, 8, 20)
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
                layoutParams = LinearLayout.LayoutParams(0, 180, 1f).apply { setMargins(3, 0, 3, 0) }
                setOnTouchListener { _, ev ->
                    if (ev.action == MotionEvent.ACTION_DOWN) {
                        glView.queueEvent { NativeCore.flipBit(bit) }
                        true
                    } else false
                }
            }
            keyButtons[bit] = btn
            pianoRow.addView(btn)
        }
        root.addView(pianoRow)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(root)
    }

    private fun updateHudUi() {
        val score = hudBuf[1]
        val level = hudBuf[2]
        val shields = hudBuf[5]
        val reg = hudBuf[8]
        val enabledBits = hudBuf[9]
        val coins = hudBuf[12]
        hudText.text = "🛡️$shields · LV $level · $score · 🪙$coins"

        for (bit in 0 until 8) {
            val btn = keyButtons[bit] ?: continue
            val isOn = ((reg shr bit) and 1) != 0
            val locked = bit >= enabledBits
            btn.alpha = if (locked) 0.25f else 1.0f
            btn.setBackgroundColor(if (isOn) bitColors[bit] else Color.parseColor("#1D1135"))
        }
    }

    override fun onPause() {
        super.onPause()
        glView.onPause()
        NativeCore.setPaused(true)
    }

    override fun onResume() {
        super.onResume()
        glView.onResume()
        NativeCore.setPaused(false)
    }
}
