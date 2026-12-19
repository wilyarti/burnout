package io.zeroultra.bitscrush

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.view.MotionEvent
import android.view.View
import kotlin.math.cos
import kotlin.math.sin

/**
 * Hardware-accelerated Kotlin Canvas overlay layered seamlessly over GLSurfaceView:
 * - Outlined arcade letters/numbers + dark-rimmed cyan Morse dot/dash pills on every GLES3 packet
 * - Quick Fox 12-drill scrolling ticker ribbon + drill progress pill
 * - Shift Register interactive bit rows
 * - Floating arcade callouts (+PTS, MEGA ZAP!, LIVES LEFT!, LEVEL UP!)
 * - Live Rolling RF Oscilloscope (RF LIVE · ITU-R M.1677 · SPEED) with capture windows
 */
class ArenaOverlayView(
    context: Context,
    private val onShiftRowTap: (Int) -> Unit,
    private val onDrillPillTap: () -> Unit,
) : View(context) {

    private companion object {
        const val BC_FIELD_W = 560f
        const val BC_SCOPE_SAMPLES = 96
        const val BC_MAX_SCOPE_FRAMES = 6
        val DRILL_TITLES = arrayOf(
            "1943 E/T WARMUP", "2-CODE WORDS", "TM 11-459 BASICS", "1936 KOCH SET",
            "RADIO DISPATCH", "1943 FIELD CQ", "SHORT SENTENCE", "HARD LETTERS",
            "QUICK FOX PANGRAM", "PANGRAM II", "PANGRAM III", "PANGRAM IV"
        )
        val SPEED_LABELS = arrayOf("RELAXED", "STANDARD", "FAST 22WPM")
    }

    // Snapshot state copied from GL thread (zero per-frame allocations)
    var gameMode = NativeCore.MODE_MORSE
    var morseSpeed = 1
    var ituStrict = 0
    var shields = 3
    var pangramIdx = 0
    var pangramPos = 0
    var pangramLen = 0
    var fieldH = 600f
    var packetCount = 0
    var floaterCount = 0

    val packets = IntArray(64 * 7)
    val floaters = IntArray(32 * 6)
    val meta = IntArray(32)
    val scopeFrames = IntArray(18)
    val bytes = ByteArray(176)

    private var scrollX = 0f
    private var scrollInit = false
    private val drillPillRect = RectF()
    private val shiftRowRects = Array(4) { RectF() }

    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        textAlign = Paint.Align.CENTER
    }
    private val textStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        textAlign = Paint.Align.CENTER
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
    }
    private val monoPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
        textAlign = Paint.Align.LEFT
    }
    private val rectF = RectF()
    private val scopePath = Path()
    private val morseCodeCache = IntArray(128) { -1 }

    private fun getMorseCode(ch: Int): Int {
        if (ch in 0..127) {
            var v = morseCodeCache[ch]
            if (v < 0) {
                v = NativeCore.morseCodeForChar(ch)
                morseCodeCache[ch] = v
            }
            return v
        }
        return NativeCore.morseCodeForChar(ch)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.action == MotionEvent.ACTION_DOWN) {
            val x = event.x
            val y = event.y
            if (gameMode == NativeCore.MODE_PANGRAM && drillPillRect.contains(x, y)) {
                onDrillPillTap()
                return true
            }
            if (gameMode == NativeCore.MODE_SHIFT) {
                val rows = meta[4].coerceIn(0, 4)
                for (r in 0 until rows) {
                    if (shiftRowRects[r].contains(x, y)) {
                        onShiftRowTap(r)
                        return true
                    }
                }
            }
        }
        return false
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w < 10f || h < 10f) return

        val dp = resources.displayMetrics.density
        val fh = if (fieldH > 50f) fieldH else BC_FIELD_W * (h / w)
        val sx = w / BC_FIELD_W
        val sy = h / fh
        val shx = (meta[22] / 100f) * sx
        val shy = (meta[23] / 100f) * sy

        val morseLen = meta[0].coerceIn(0, 8)
        val hexMode = meta[24] != 0

        when (gameMode) {
            NativeCore.MODE_PANGRAM -> drawQuickFox(canvas, w, h, dp, shx, morseLen)
            NativeCore.MODE_SHIFT -> drawShiftRows(canvas, w, h, dp)
            else -> drawPacketLabels(canvas, sx, sy, shx, shy, dp, morseLen, hexMode)
        }

        drawFloaters(canvas, sx, sy, dp)

        if (gameMode == NativeCore.MODE_MORSE || gameMode == NativeCore.MODE_MORSE_RX || gameMode == NativeCore.MODE_PANGRAM) {
            val scopeH = 66f * dp
            val margin = 10f * dp
            rectF.set(margin, h - scopeH - 8f * dp, w - margin, h - 8f * dp)
            drawRfScope(canvas, rectF, dp)
        }
    }

    private fun drawPacketLabels(
        canvas: Canvas, sx: Float, sy: Float, shx: Float, shy: Float,
        dp: Float, morseLen: Int, hexMode: Boolean
    ) {
        for (i in 0 until packetCount) {
            val base = i * 7
            val px = (packets[base + 2] / 100f) * sx + shx
            val py = (packets[base + 3] / 100f) * sy + shy
            val value = packets[base + 4]
            val isTgt = packets[base + 6] != 0

            if (gameMode == NativeCore.MODE_MORSE) {
                val label = if (value in 32..126) value.toChar().toString() else "?"
                drawOutlinedText(canvas, label, px, py - 2f * dp, 22f * dp, Color.WHITE, Color.argb(240, 12, 8, 28), 3.2f * dp)
                drawMorseGlyphs(
                    canvas, value, px, py + 11f * dp, 5.2f * dp,
                    if (isTgt) morseLen else 0,
                    if (isTgt) Color.rgb(0, 248, 255) else Color.rgb(0, 228, 245)
                )
            } else if (gameMode == NativeCore.MODE_MORSE_RX) {
                drawOutlinedText(canvas, "?", px, py + 7f * dp, 24f * dp, Color.rgb(0, 255, 245), Color.argb(240, 12, 8, 28), 3.2f * dp)
            } else {
                val label = if (hexMode) "0x%02X".format(value) else value.toString()
                drawOutlinedText(canvas, label, px, py + 7f * dp, 20f * dp, Color.WHITE, Color.argb(240, 12, 8, 28), 3.0f * dp)
            }
        }
    }

    private fun drawQuickFox(canvas: Canvas, w: Float, h: Float, dp: Float, shx: Float, morseLen: Int) {
        val dIdx = (pangramIdx % 12 + 12) % 12
        val pillW = (w - 28f * dp).coerceAtMost(350f * dp)
        val pillH = 34f * dp
        drillPillRect.set((w - pillW) * 0.5f, 10f * dp, (w + pillW) * 0.5f, 10f * dp + pillH)

        fillPaint.color = Color.argb(225, 10, 6, 28)
        canvas.drawRoundRect(drillPillRect, 17f * dp, 17f * dp, fillPaint)
        strokePaint.color = Color.argb(180, 0, 240, 255)
        strokePaint.strokeWidth = 1.6f * dp
        canvas.drawRoundRect(drillPillRect, 17f * dp, 17f * dp, strokePaint)

        val pacerOn = meta[26] != 0
        val wpmTxt = when (morseSpeed) { 0 -> "8 WPM"; 2 -> "22 WPM"; else -> "13 WPM" }
        val banner = if (pacerOn) "DRILL ${dIdx + 1}/12 · PACER $wpmTxt · $shields LIVES ›"
                     else "DRILL ${dIdx + 1}/12 · ${DRILL_TITLES[dIdx]} · $shields LIVES ›"
        textPaint.color = Color.rgb(255, 228, 125)
        textPaint.textSize = 11.5f * dp
        canvas.drawText(banner, w * 0.5f, drillPillRect.top + 17f * dp, textPaint)

        val prog = if (pangramLen > 0) pangramPos.toFloat() / pangramLen.toFloat() else 0f
        val barL = drillPillRect.left + 16f * dp
        val barR = drillPillRect.right - 16f * dp
        val barY = drillPillRect.bottom - 7f * dp
        fillPaint.color = Color.argb(45, 255, 255, 255)
        canvas.drawRect(barL, barY, barR, barY + 3f * dp, fillPaint)
        fillPaint.color = Color.rgb(0, 255, 115)
        canvas.drawRect(barL, barY, barL + (barR - barL) * prog.coerceIn(0f, 1f), barY + 3f * dp, fillPaint)

        if (pangramLen <= 0) return

        val cellW = 54f * dp
        val spaceW = 24f * dp
        val charX = FloatArray(64)
        var cur = 0f
        val pLen = pangramLen.coerceAtMost(64)
        for (i in 0 until pLen) {
            val ch = bytes[8 + i].toInt() and 0xFF
            val step = if (ch == 32) spaceW else cellW
            charX[i] = cur + step * 0.5f
            cur += step
        }
        val pacerOn2 = meta[26] != 0
        val pacerPosF = (meta[27] / 100f).coerceIn(0f, pLen.toFloat())
        var pacerPx = cur
        if (pLen > 0) {
            val pi = pacerPosF.toInt().coerceIn(0, pLen - 1)
            val pf = pacerPosF - pi
            val x0 = charX[pi]
            val x1 = if (pi + 1 < pLen) charX[pi + 1] else cur
            pacerPx = x0 + (x1 - x0) * pf
        }
        val curPosPx = if (pangramPos < pLen) charX[pangramPos] else cur
        val targetScroll = if (pacerOn2) maxOf(curPosPx, pacerPx) else curPosPx
        if (!scrollInit) {
            scrollX = targetScroll
            scrollInit = true
        } else {
            scrollX += (targetScroll - scrollX) * (if (pacerOn2) 0.35f else 0.24f)
        }

        val focusX = w * 0.34f
        val ribY = h * 0.42f
        val bandH = 48f * dp
        fillPaint.color = Color.argb(190, 8, 5, 24)
        canvas.drawRect(0f, ribY - bandH, w, ribY + bandH, fillPaint)
        strokePaint.color = Color.argb(110, 0, 240, 255)
        strokePaint.strokeWidth = 1.4f * dp
        canvas.drawLine(0f, ribY - bandH, w, ribY - bandH, strokePaint)
        canvas.drawLine(0f, ribY + bandH, w, ribY + bandH, strokePaint)

        for (i in 0 until pLen) {
            val ch = bytes[8 + i].toInt() and 0xFF
            if (ch == 32) continue
            val x = focusX + (charX[i] - scrollX) + shx
            if (x < -60f * dp || x > w + 60f * dp) continue
            val isCur = (i == pangramPos)
            val isDone = (i < pangramPos)

            if (isCur) {
                rectF.set(x - 26f * dp, ribY - 40f * dp, x + 26f * dp, ribY + 40f * dp)
                fillPaint.color = Color.argb(200, 10, 56, 86)
                canvas.drawRoundRect(rectF, 12f * dp, 12f * dp, fillPaint)
                strokePaint.color = Color.rgb(0, 255, 245)
                strokePaint.strokeWidth = 2.4f * dp
                canvas.drawRoundRect(rectF, 12f * dp, 12f * dp, strokePaint)
            }

            val letter = ch.toChar().toString()
            val col = when {
                isDone -> Color.argb(165, 0, 255, 115)
                isCur -> Color.WHITE
                else -> Color.argb(220, 200, 218, 248)
            }
            drawOutlinedText(canvas, letter, x, ribY - 4f * dp, if (isCur) 30f * dp else 22f * dp, col, Color.argb(220, 8, 6, 20), 2.5f * dp)

            val glyphCol = when {
                isDone -> Color.argb(145, 0, 255, 115)
                isCur -> Color.rgb(255, 225, 95)
                else -> Color.argb(195, 115, 220, 255)
            }
            drawMorseGlyphs(canvas, ch, x, ribY + 21f * dp, if (isCur) 5.8f * dp else 4.2f * dp, if (isCur) morseLen else 0, glyphCol)
        }
        if (pacerOn2) {
            val pxBar = focusX + (pacerPx - scrollX) + shx
            strokePaint.color = Color.argb(120, 255, 60, 175)
            strokePaint.strokeWidth = 7f * dp
            canvas.drawLine(pxBar, ribY - bandH, pxBar, ribY + bandH, strokePaint)
            strokePaint.color = Color.rgb(255, 225, 110)
            strokePaint.strokeWidth = 2.2f * dp
            canvas.drawLine(pxBar, ribY - bandH, pxBar, ribY + bandH, strokePaint)
            textPaint.color = Color.rgb(255, 225, 110)
            textPaint.textSize = 9.5f * dp
            canvas.drawText("ITU PACER", pxBar, ribY - bandH - 4f * dp, textPaint)
        }
    }

    private fun drawShiftRows(canvas: Canvas, w: Float, h: Float, dp: Float) {
        val sel = meta[2]
        val tgt = meta[3]
        val rows = meta[4].coerceIn(0, 4)
        drawOutlinedText(canvas, "TARGET OR MASK: 0x%02X ($tgt)".format(tgt), w * 0.5f, 28f * dp, 16f * dp, Color.rgb(0, 255, 235), Color.BLACK, 2.5f * dp)

        val rowW = w - 24f * dp
        val rowH = 48f * dp
        val gap = 12f * dp
        val startY = 48f * dp

        for (r in 0 until rows) {
            val ry = startY + r * (rowH + gap)
            shiftRowRects[r].set(12f * dp, ry, 12f * dp + rowW, ry + rowH)
            val isSel = (r == sel)
            fillPaint.color = if (isSel) Color.argb(235, 30, 24, 72) else Color.argb(210, 14, 12, 38)
            canvas.drawRoundRect(shiftRowRects[r], 12f * dp, 12f * dp, fillPaint)
            strokePaint.color = if (isSel) Color.rgb(0, 255, 235) else Color.argb(130, 90, 115, 180)
            strokePaint.strokeWidth = if (isSel) 2.2f * dp else 1.2f * dp
            canvas.drawRoundRect(shiftRowRects[r], 12f * dp, 12f * dp, strokePaint)

            val value = meta[10 + r]
            val tmask = meta[14 + r]
            val rgba = meta[18 + r]
            val rowCol = rgbaToColor(rgba, 235)

            textPaint.color = Color.WHITE
            textPaint.textSize = 14f * dp
            canvas.drawText("x${r + 1}", 30f * dp, ry + rowH * 0.62f, textPaint)

            val cellAreaW = rowW - 48f * dp
            val cellW = cellAreaW / 8f
            for (b in 7 downTo 0) {
                val bit = (value ushr b) and 1
                val tbit = (tmask ushr b) and 1
                val bx = 46f * dp + (7 - b) * cellW
                rectF.set(bx + 2f * dp, ry + 7f * dp, bx + cellW - 2f * dp, ry + rowH - 7f * dp)
                fillPaint.color = if (bit != 0) rowCol else Color.rgb(18, 22, 42)
                canvas.drawRoundRect(rectF, 6f * dp, 6f * dp, fillPaint)
                if (tbit != 0) {
                    strokePaint.color = Color.rgb(255, 225, 80)
                    strokePaint.strokeWidth = 2f * dp
                    canvas.drawRoundRect(rectF, 6f * dp, 6f * dp, strokePaint)
                }
                textPaint.color = Color.WHITE
                textPaint.textSize = 14f * dp
                canvas.drawText(if (bit != 0) "1" else "0", rectF.centerX(), rectF.centerY() + 5f * dp, textPaint)
            }
        }
    }

    private fun drawFloaters(canvas: Canvas, sx: Float, sy: Float, dp: Float) {
        for (i in 0 until floaterCount) {
            val base = i * 6
            val code = floaters[base + 0]
            val arg0 = floaters[base + 1]
            val fx = (floaters[base + 2] / 100f) * sx
            val fy = (floaters[base + 3] / 100f) * sy
            val alpha = floaters[base + 4].coerceIn(0, 255)
            val col = rgbaToColor(floaters[base + 5], alpha)
            val msg = when (code) {
                1 -> "+$arg0"
                2 -> if (arg0 >= 5) "HYPER ZAP!" else "MEGA ZAP!"
                3 -> if (arg0 > 0) "$arg0 LIVES LEFT!" else "0 LIVES - RESTART!"
                4 -> "WINDOW MISSED!"
                5 -> "NO SPAMMING!"
                6 -> "LEVEL $arg0!"
                else -> ""
            }
            if (msg.isNotEmpty()) {
                drawOutlinedText(canvas, msg, fx, fy, 18f * dp, col, Color.argb((alpha * 0.85f).toInt(), 0, 0, 0), 3f * dp)
            }
        }
    }

    private fun drawMorseGlyphs(
        canvas: Canvas, ch: Int, cx: Float, cy: Float, unit: Float,
        typedLen: Int, baseCol: Int
    ) {
        val packed = getMorseCode(ch)
        val len = (packed ushr 8) and 0xFF
        val bits = packed and 0xFF
        if (len <= 0) return

        val dahW = unit * 2.75f
        val gap = unit * 0.68f
        var total = 0f
        for (k in 0 until len) {
            total += if (((bits ushr (len - 1 - k)) and 1) != 0) dahW else unit
            if (k + 1 < len) total += gap
        }

        var x = cx - total * 0.5f
        for (k in 0 until len) {
            val isDah = ((bits ushr (len - 1 - k)) and 1) != 0
            var col = baseCol
            if (k < typedLen) {
                val typedCh = (bytes[k].toInt() and 0xFF).toChar()
                val match = (typedCh == if (isDah) '-' else '.')
                col = if (match) Color.rgb(0, 255, 115) else Color.rgb(255, 55, 95)
            }
            if (isDah) {
                val h = unit * 0.84f
                rectF.set(x - 1.2f, cy - h * 0.5f - 1.2f, x + dahW + 1.2f, cy + h * 0.5f + 1.2f)
                fillPaint.color = Color.argb(230, 8, 10, 22)
                canvas.drawRoundRect(rectF, h * 0.6f, h * 0.6f, fillPaint)
                rectF.set(x, cy - h * 0.5f, x + dahW, cy + h * 0.5f)
                fillPaint.color = col
                canvas.drawRoundRect(rectF, h * 0.5f, h * 0.5f, fillPaint)
                x += dahW + gap
            } else {
                val gx = x + unit * 0.5f
                fillPaint.color = Color.argb(230, 8, 10, 22)
                canvas.drawCircle(gx, cy, unit * 0.52f + 1.2f, fillPaint)
                fillPaint.color = col
                canvas.drawCircle(gx, cy, unit * 0.52f, fillPaint)
                x += unit + gap
            }
        }
    }

    private fun drawRfScope(canvas: Canvas, box: RectF, dp: Float) {
        fillPaint.color = Color.argb(215, 7, 10, 24)
        canvas.drawRoundRect(box, 10f * dp, 10f * dp, fillPaint)
        strokePaint.color = Color.argb(120, 0, 240, 255)
        strokePaint.strokeWidth = 1.2f * dp
        canvas.drawRoundRect(box, 10f * dp, 10f * dp, strokePaint)

        val spec = if (ituStrict != 0) "ITU-R M.1677" else "ARCADE"
        val spd = SPEED_LABELS[morseSpeed.coerceIn(0, 2)]
        monoPaint.color = Color.argb(220, 115, 232, 255)
        monoPaint.textSize = 10f * dp
        canvas.drawText("RF LIVE · $spec · $spd", box.left + 10f * dp, box.top + 14f * dp, monoPaint)

        val midY = box.top + box.height() * 0.62f
        val ampH = box.height() * 0.28f
        val left = box.left + 8f * dp
        val width = box.width() - 16f * dp
        val spanMs = 2400f

        strokePaint.color = Color.argb(38, 0, 240, 255)
        strokePaint.strokeWidth = 1f * dp
        canvas.drawLine(left, midY, left + width, midY, strokePaint)

        val head = meta[1]
        val tSec = (System.nanoTime() / 1_000_000_000.0).toFloat()
        scopePath.reset()
        for (i in 0 until BC_SCOPE_SAMPLES) {
            val idx = ((head + BC_SCOPE_SAMPLES - 1 - i) % BC_SCOPE_SAMPLES + BC_SCOPE_SAMPLES) % BC_SCOPE_SAMPLES
            val env = (bytes[72 + idx].toInt() and 0xFF) / 255f
            val px = left + (i.toFloat() / (BC_SCOPE_SAMPLES - 1)) * width
            val noise = sin(i * 1.9f + tSec * 17f) * 0.05f + cos(i * 3.7f - tSec * 23f) * 0.03f
            val carrier = sin(i * 1.35f) * env
            val py = midY - (carrier + noise) * ampH
            if (i == 0) scopePath.moveTo(px, py) else scopePath.lineTo(px, py)
        }
        strokePaint.color = Color.argb(90, 0, 240, 255)
        strokePaint.strokeWidth = 4.2f * dp
        canvas.drawPath(scopePath, strokePaint)
        strokePaint.color = Color.rgb(120, 250, 245)
        strokePaint.strokeWidth = 1.6f * dp
        canvas.drawPath(scopePath, strokePaint)

        for (f in 0 until BC_MAX_SCOPE_FRAMES) {
            val state = scopeFrames[f * 3 + 0]
            if (state == 0) continue
            val sAge = scopeFrames[f * 3 + 1].toFloat()
            val eAge = scopeFrames[f * 3 + 2].toFloat().coerceAtLeast(0f)
            if (eAge > spanMs) continue
            val x1 = (left + (eAge / spanMs) * width).coerceIn(left, left + width)
            val x2 = (left + (sAge / spanMs) * width).coerceIn(left, left + width)
            if (x2 <= left) continue
            val fw = (x2 - x1).coerceAtLeast(4f * dp)
            val col = when (state) {
                2 -> Color.rgb(0, 255, 115) // PASS
                3 -> Color.rgb(255, 50, 90) // FAIL
                else -> Color.rgb(255, 220, 60) // OPEN
            }
            rectF.set(x1, box.top + 18f * dp, x1 + fw, box.bottom - 5f * dp)
            fillPaint.color = Color.argb(38, Color.red(col), Color.green(col), Color.blue(col))
            canvas.drawRoundRect(rectF, 5f * dp, 5f * dp, fillPaint)
            strokePaint.color = col
            strokePaint.strokeWidth = 1.8f * dp
            canvas.drawRoundRect(rectF, 5f * dp, 5f * dp, strokePaint)
        }
    }

    private fun drawOutlinedText(
        canvas: Canvas, txt: String, cx: Float, cy: Float, size: Float,
        fillCol: Int, outlineCol: Int, strokeW: Float
    ) {
        textStrokePaint.textSize = size
        textStrokePaint.strokeWidth = strokeW
        textStrokePaint.color = outlineCol
        canvas.drawText(txt, cx, cy, textStrokePaint)
        textPaint.textSize = size
        textPaint.color = fillCol
        canvas.drawText(txt, cx, cy, textPaint)
    }

    private fun rgbaToColor(rgba: Int, alphaOverride: Int): Int {
        val r = (rgba ushr 24) and 0xFF
        val g = (rgba ushr 16) and 0xFF
        val b = (rgba ushr 8) and 0xFF
        return Color.argb(alphaOverride, r, g, b)
    }
}
