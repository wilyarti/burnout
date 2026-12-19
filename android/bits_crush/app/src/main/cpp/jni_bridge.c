/* BURNOUT: BITS CRUSH — Android NDK JNI Bridge (Zero malloc, single g_machine).
 * Connects Kotlin Activity + GLSurfaceView + Play Games v2 + SynthAudioEngine to core/bits_crush.c.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <jni.h>
#include <string.h>
#include "bits_crush.h"
#include "gles3_renderer.h"

/* Single static mega-struct provided by core/bits_crush.c via bcw_machine_ptr() */
extern bc_machine_t *bcw_machine_ptr(void);

#define JNI_FN(ret, name) JNIEXPORT ret JNICALL Java_au_com_zeroultra_bitscrush_NativeCore_##name

JNI_FN(void, init)(JNIEnv *env, jclass cls, jint seed) {
  (void)env; (void)cls;
  bc_init(bcw_machine_ptr(), (uint32_t)seed);
}

JNI_FN(void, startRun)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_start_run(bcw_machine_ptr());
}

JNI_FN(void, onSurfaceCreated)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_gl_init();
}

JNI_FN(void, onSurfaceChanged)(JNIEnv *env, jclass cls, jint w, jint h) {
  (void)env; (void)cls;
  bc_gl_resize(w, h);
  if (w > 0 && h > 0) {
    float fh = BC_FIELD_W * ((float)h / (float)w);
    bc_set_field_height(bcw_machine_ptr(), fh);
  }
}

JNI_FN(void, stepAndRender)(JNIEnv *env, jclass cls, jfloat dtMs) {
  (void)env; (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  bc_step(m, dtMs);
  bc_gl_render(m);
}

JNI_FN(void, flipBit)(JNIEnv *env, jclass cls, jint bit) {
  (void)env; (void)cls;
  bc_flip_bit(bcw_machine_ptr(), (uint32_t)bit);
}

JNI_FN(void, clearReg)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_clear_reg(bcw_machine_ptr());
}

JNI_FN(jint, usePowerup)(JNIEnv *env, jclass cls, jint kind) {
  (void)env; (void)cls;
  return (jint)bc_use_powerup(bcw_machine_ptr(), (uint32_t)kind);
}

JNI_FN(void, toggleHexMode)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_toggle_hex_mode(bcw_machine_ptr());
}

JNI_FN(void, toggleTargetMode)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_toggle_target_mode(bcw_machine_ptr());
}

JNI_FN(void, setPaused)(JNIEnv *env, jclass cls, jboolean paused) {
  (void)env; (void)cls;
  bc_set_paused(bcw_machine_ptr(), paused ? 1u : 0u);
}

JNI_FN(jint, spinSlots)(JNIEnv *env, jclass cls, jboolean useCoins) {
  (void)env; (void)cls;
  return (jint)bc_spin_slots(bcw_machine_ptr(), useCoins ? 1u : 0u);
}

JNI_FN(jint, tapCrate)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  return (jint)bc_tap_crate(bcw_machine_ptr());
}

/* Snapshot HUD scalars into a caller-reused int[20] array (zero allocation per frame) */
JNI_FN(void, readHud)(JNIEnv *env, jclass cls, jintArray outArr) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  jint buf[20];
  buf[0]  = (jint)m->phase;
  buf[1]  = (jint)m->score;
  buf[2]  = (jint)m->level;
  buf[3]  = (jint)m->level_clears;
  buf[4]  = (jint)bc_level_clears_target(m->level);
  buf[5]  = (jint)m->shields;
  buf[6]  = (jint)m->max_shields;
  buf[7]  = (jint)m->combo;
  buf[8]  = (jint)m->reg;
  buf[9]  = (jint)bc_enabled_bits(m);
  buf[10] = (jint)m->gatekeeper_active;
  buf[11] = (jint)(m->fever_ms > 0.0f ? (int)m->fever_ms : -(int)m->fever);
  buf[12] = (jint)m->save.coins;
  buf[13] = (jint)m->save.spins;
  buf[14] = (jint)m->save.crates;
  buf[15] = (jint)m->save.best_score;
  buf[16] = (jint)m->pwr[0];
  buf[17] = (jint)m->pwr[1];
  buf[18] = (jint)m->pwr[2];
  buf[19] = (jint)m->pwr[3];
  (*env)->SetIntArrayRegion(env, outArr, 0, 20, buf);
}

/* Drain SFX queue into caller-reused int[96] (3 ints per event: type, arg0, arg1) */
JNI_FN(jint, drainSfx)(JNIEnv *env, jclass cls, jintArray outArr) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  uint32_t n = m->sfx_count;
  if (n > BC_MAX_SFX_EVENTS) n = BC_MAX_SFX_EVENTS;
  if (n > 0u) {
    jint tmp[BC_MAX_SFX_EVENTS * 3];
    for (uint32_t i = 0; i < n; i++) {
      tmp[i * 3 + 0] = (jint)m->sfx_queue[i].type;
      tmp[i * 3 + 1] = (jint)m->sfx_queue[i].arg0;
      tmp[i * 3 + 2] = (jint)m->sfx_queue[i].arg1;
    }
    (*env)->SetIntArrayRegion(env, outArr, 0, (jsize)(n * 3), tmp);
    m->sfx_count = 0u;
  }
  return (jint)n;
}

/* Drain Google Play Games v2 event queue into caller-reused int[48] (3 ints per event) */
JNI_FN(jint, drainPgs)(JNIEnv *env, jclass cls, jintArray outArr) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  uint32_t n = m->pgs_count;
  if (n > BC_MAX_PGS_EVENTS) n = BC_MAX_PGS_EVENTS;
  if (n > 0u) {
    jint tmp[BC_MAX_PGS_EVENTS * 3];
    for (uint32_t i = 0; i < n; i++) {
      tmp[i * 3 + 0] = (jint)m->pgs_queue[i].type;
      tmp[i * 3 + 1] = (jint)m->pgs_queue[i].id;
      tmp[i * 3 + 2] = (jint)m->pgs_queue[i].value;
    }
    (*env)->SetIntArrayRegion(env, outArr, 0, (jsize)(n * 3), tmp);
    m->pgs_count = 0u;
  }
  return (jint)n;
}

/* Serialize / Hydrate bc_save_t (44 bytes) for Google Play Games Snapshots Cloud Save */
JNI_FN(jbyteArray, exportSaveBytes)(JNIEnv *env, jclass cls) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  jbyteArray out = (*env)->NewByteArray(env, (jsize)sizeof(bc_save_t));
  if (out) (*env)->SetByteArrayRegion(env, out, 0, (jsize)sizeof(bc_save_t), (const jbyte *)&m->save);
  return out;
}

JNI_FN(void, importSaveBytes)(JNIEnv *env, jclass cls, jbyteArray data) {
  (void)cls;
  if (!data || (*env)->GetArrayLength(env, data) < (jsize)sizeof(bc_save_t)) return;
  bc_machine_t *m = bcw_machine_ptr();
  (*env)->GetByteArrayRegion(env, data, 0, (jsize)sizeof(bc_save_t), (jbyte *)&m->save);
}

JNI_FN(void, setGameMode)(JNIEnv *env, jclass cls, jint mode) {
  (void)env; (void)cls;
  bc_set_game_mode(bcw_machine_ptr(), (uint32_t)mode);
}

JNI_FN(void, morseTap)(JNIEnv *env, jclass cls, jboolean isDah) {
  (void)env; (void)cls;
  bc_morse_tap(bcw_machine_ptr(), isDah ? 1u : 0u);
}

JNI_FN(jint, morseCommit)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  return (jint)bc_morse_commit(bcw_machine_ptr());
}

JNI_FN(void, shiftSelect)(JNIEnv *env, jclass cls, jint row) {
  (void)env; (void)cls;
  bc_shift_select(bcw_machine_ptr(), (uint32_t)row);
}

JNI_FN(void, shiftSlide)(JNIEnv *env, jclass cls, jint row, jint dir) {
  (void)env; (void)cls;
  bc_shift_slide(bcw_machine_ptr(), (uint32_t)row, (int32_t)dir);
}

JNI_FN(jint, shiftFuse)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  return (jint)bc_shift_fuse(bcw_machine_ptr());
}

JNI_FN(jint, morseRxGuess)(JNIEnv *env, jclass cls, jint ch) {
  (void)env; (void)cls;
  return (jint)bc_morse_rx_guess(bcw_machine_ptr(), (uint32_t)ch);
}

JNI_FN(void, morseRxReplay)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_morse_rx_replay(bcw_machine_ptr());
}

JNI_FN(void, setMorseSpeed)(JNIEnv *env, jclass cls, jint speed) {
  (void)env; (void)cls;
  bc_set_morse_speed(bcw_machine_ptr(), (uint32_t)speed);
}

JNI_FN(jint, getMorseSpeed)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  return (jint)bcw_machine_ptr()->save.morse_speed;
}
