package io.zeroultra.bitscrush

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.view.View

/**
 * Morse Code Card Pro custom View matching the web app's PCB binary tree card:
 * - Cream hardware bezel + pitch-obsidian PCB interior
 * - Universal CW standard layout: DIT on the LEFT (E-I-S-H circles), DAH on the RIGHT (T-M-O rectangles)
 * - Live green/red trace lighting as you key elements + pulsing cyan target node
 */
class MorseCardView(context: Context) : View(context) {

    private data class Node(
        val code: String,
        val parent: String,
        val ch: Char,
        val x: Float,
        val y: Float,
        val lx: Float,
        val ly: Float,
        val isDah: Boolean
    )

    private companion object {
        val NODES = arrayOf(
            Node(".",    "",    'E', 132f, 34f,  132f, 20f,  false),
            Node("..",   ".",   'I', 96f,  34f,  96f,  20f,  false),
            Node("...",  "..",  'S', 60f,  34f,  60f,  20f,  false),
            Node("....", "...", 'H', 26f,  34f,  26f,  20f,  false),
            Node("...-", "...", 'V', 60f,  68f,  42f,  72f,  true),
            Node("..-",  "..",  'U', 96f,  68f,  114f, 72f,  true),
            Node("..-.", "..-", 'F', 96f,  98f,  80f,  102f, false),
            Node(".-",   ".",   'A', 132f, 120f, 150f, 124f, true),
            Node(".-.",  ".-",  'R', 96f,  120f, 96f,  137f, false),
            Node(".-..", ".-.", 'L', 60f,  120f, 44f,  124f, false),
            Node(".--",  ".-",  'W', 132f, 156f, 150f, 160f, true),
            Node(".--.", ".--", 'P', 96f,  156f, 80f,  160f, false),
            Node(".---", ".--", 'J', 132f, 180f, 114f, 184f, true),
            Node("-",    "",    'T', 188f, 34f,  188f, 20f,  true),
            Node("--",   "-",   'M', 228f, 34f,  228f, 20f,  true),
            Node("---",  "--",  'O', 270f, 34f,  270f, 20f,  true),
            Node("--.",  "--",  'G', 228f, 66f,  212f, 70f,  false),
            Node("--.-", "--.", 'Q', 270f, 66f,  270f, 83f,  true),
            Node("--..", "--.", 'Z', 228f, 94f,  212f, 98f,  false),
            Node("-.",   "-",   'N', 188f, 114f, 172f, 118f, false),
            Node("-.-",  "-.",  'K', 228f, 114f, 245f, 105f, true),
            Node("-.--", "-.-", 'Y', 270f, 114f, 270f, 102f, true),
            Node("-.-.", "-.-", 'C', 228f, 142f, 212f, 146f, false),
            Node("-..",  "-.",  'D', 188f, 156f, 172f, 160f, false),
            Node("-..-", "-..", 'X', 228f, 156f, 248f, 160f, true),
            Node("-...", "-..", 'B', 188f, 180f, 206f, 184f, false)
        )
    }

    var typedCode: String = ""
    var targetChar: Char = '\u0000'

    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
        textAlign = Paint.Align.CENTER
    }
    private val outerRect = RectF()
    private val innerRect = RectF()
    private val nodeRect = RectF()

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w < 20f || h < 20f) return
        val dp = resources.displayMetrics.density

        // Cream hardware bezel + obsidian PCB interior
        outerRect.set(6f * dp, 2f * dp, w - 6f * dp, h - 2f * dp)
        fillPaint.color = Color.rgb(242, 235, 214)
        canvas.drawRoundRect(outerRect, 14f * dp, 14f * dp, fillPaint)

        val pad = 6f * dp
        innerRect.set(outerRect.left + pad, outerRect.top + pad, outerRect.right - pad, outerRect.bottom - pad)
        fillPaint.color = Color.rgb(8, 10, 16)
        canvas.drawRoundRect(innerRect, 10f * dp, 10f * dp, fillPaint)

        val sx = innerRect.width() / 320f
        val sy = innerRect.height() / 194f
        val ox = innerRect.left
        val oy = innerRect.top

        // Legends + lanyard hole + center antenna
        textPaint.color = Color.argb(230, 238, 229, 200)
        textPaint.textSize = (9.5f * sy).coerceIn(8.5f * dp, 12f * dp)
        canvas.drawText("MORSE", ox + 78f * sx, oy + 10.5f * sy, textPaint)
        canvas.drawText("CODE", ox + 242f * sx, oy + 10.5f * sy, textPaint)

        fillPaint.color = Color.rgb(242, 235, 214)
        canvas.drawCircle(ox + 302f * sx, oy + 12f * sy, 5f * sx, fillPaint)

        strokePaint.color = Color.argb(210, 230, 220, 190)
        strokePaint.strokeWidth = 1.6f * dp
        canvas.drawLine(ox + 152f * sx, oy + 10f * sy, ox + 168f * sx, oy + 10f * sy, strokePaint)
        canvas.drawLine(ox + 152f * sx, oy + 10f * sy, ox + 160f * sx, oy + 22f * sy, strokePaint)
        canvas.drawLine(ox + 168f * sx, oy + 10f * sy, ox + 160f * sx, oy + 22f * sy, strokePaint)
        canvas.drawLine(ox + 160f * sx, oy + 10f * sy, ox + 160f * sx, oy + 34f * sy, strokePaint)

        // Draw PCB traces
        for (n in NODES) {
            var px = 160f
            var py = 34f
            if (n.parent.isNotEmpty()) {
                for (p in NODES) {
                    if (p.code == n.parent) {
                        px = p.x; py = p.y; break
                    }
                }
            }
            val isLit = typedCode.isNotEmpty() && typedCode.startsWith(n.code)
            strokePaint.color = when {
                isLit && n.isDah -> Color.rgb(255, 65, 95)
                isLit -> Color.rgb(0, 255, 115)
                else -> Color.argb(175, 210, 202, 178)
            }
            strokePaint.strokeWidth = if (isLit) 2.5f * dp else 1.2f * dp
            canvas.drawLine(ox + px * sx, oy + py * sy, ox + n.x * sx, oy + n.y * sy, strokePaint)
        }

        // Draw PCB nodes & letters
        val letterSize = (11.5f * sy).coerceIn(10f * dp, 14f * dp)
        textPaint.textSize = letterSize
        for (n in NODES) {
            val isLit = typedCode.isNotEmpty() && typedCode.startsWith(n.code)
            val isTgt = !isLit && targetChar != '\u0000' && n.ch == targetChar
            val nx = ox + n.x * sx
            val ny = oy + n.y * sy

            val fillCol = when {
                isLit && n.isDah -> Color.rgb(255, 65, 95)
                isLit -> Color.rgb(0, 255, 115)
                isTgt -> Color.rgb(0, 245, 255)
                else -> Color.rgb(10, 12, 18)
            }
            val rimCol = when {
                isLit -> Color.WHITE
                isTgt -> Color.rgb(150, 255, 255)
                else -> Color.rgb(235, 228, 205)
            }

            if (isTgt) {
                fillPaint.color = Color.argb(90, 0, 245, 255)
                canvas.drawCircle(nx, ny, 9.5f * sx, fillPaint)
            }

            fillPaint.color = fillCol
            strokePaint.color = rimCol
            strokePaint.strokeWidth = if (isLit || isTgt) 2.0f * dp else 1.3f * dp
            if (n.isDah) {
                val rw = 12f * sx
                val rh = 6.8f * sy
                nodeRect.set(nx - rw * 0.5f, ny - rh * 0.5f, nx + rw * 0.5f, ny + rh * 0.5f)
                canvas.drawRoundRect(nodeRect, 2.2f * dp, 2.2f * dp, fillPaint)
                canvas.drawRoundRect(nodeRect, 2.2f * dp, 2.2f * dp, strokePaint)
            } else {
                val rad = 4.5f * sx
                canvas.drawCircle(nx, ny, rad, fillPaint)
                canvas.drawCircle(nx, ny, rad, strokePaint)
            }

            textPaint.color = if (isTgt) Color.rgb(0, 255, 245) else Color.rgb(242, 235, 214)
            canvas.drawText(n.ch.toString(), ox + n.lx * sx, oy + n.ly * sy + letterSize * 0.32f, textPaint)
        }
    }
}
