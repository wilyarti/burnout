package io.zeroultra.bitscrush

/**
 * Zero-allocation JNI bridge to the shared freestanding C99 core (core/bits_crush.c)
 * and native OpenGL ES 3.0 multi-pass juice renderer (gles3_renderer.c).
 */
object NativeCore {
    init {
        System.loadLibrary("bits_crush")
    }

    const val MODE_BINARY   = 0
    const val MODE_MORSE    = 1
    const val MODE_SHIFT    = 2
    const val MODE_MORSE_RX = 3
    const val MODE_PANGRAM  = 4

    external fun init(seed: Int)
    external fun startRun()
    external fun onSurfaceCreated()
    external fun onSurfaceChanged(width: Int, height: Int)
    external fun stepAndRender(dtMs: Float)

    external fun flipBit(bit: Int)
    external fun clearReg()
    external fun usePowerup(kind: Int): Int
    external fun toggleHexMode()
    external fun toggleTargetMode()
    external fun setPaused(paused: Boolean)
    external fun spinSlots(useCoins: Boolean): Int
    external fun tapCrate(): Int
    external fun setGameMode(mode: Int)
    external fun morseTap(isDah: Boolean)
    external fun morseKeyDown()
    external fun morseKeyUp()
    external fun morseCommit(): Int
    external fun toggleMorseKeyMode()
    external fun toggleItuStrict()
    external fun pangramNext()
    external fun togglePangramPacer()
    external fun morseCodeForChar(ch: Int): Int
    external fun shiftSelect(row: Int)
    external fun shiftSlide(row: Int, dir: Int)
    external fun shiftFuse(): Int
    external fun morseRxGuess(ch: Int): Int
    external fun morseRxReplay()
    external fun setMorseSpeed(speed: Int)
    external fun getMorseSpeed(): Int

    external fun readHud(outArr: IntArray)
    external fun readPackets(outArr: IntArray): Int
    external fun readFloaters(outArr: IntArray): Int
    external fun readOverlayState(outMeta: IntArray, outScopeFrames: IntArray, outBytes: ByteArray)
    external fun drainSfx(outArr: IntArray): Int
    external fun drainPgs(outArr: IntArray): Int
    external fun exportSaveBytes(): ByteArray
    external fun importSaveBytes(data: ByteArray)
}
