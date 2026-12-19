/* BURNOUT: BITS CRUSH — Android NDK JNI Bridge (Zero malloc, single g_machine).
 * Connects Kotlin Activity + GLSurfaceView + ArenaOverlayView + Play Games v2 + SynthAudioEngine to core/bits_crush.c.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <jni.h>
#include <string.h>
#include "bits_crush.h"
#include "gles3_renderer.h"

/* Single static mega-struct provided by core/bits_crush.c via bcw_machine_ptr() */
extern bc_machine_t *bcw_machine_ptr(void);

#define JNI_FN(ret, name) JNIEXPORT ret JNICALL Java_io_zeroultra_bitscrush_NativeCore_##name

JNI_FN(void, init)(JNIEnv *env, jclass cls, jint seed) {
  (void)env; (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  bc_init(m, (uint32_t)seed);
  /* Default to Morse TX + Card Pro + MED speed to match web experience */
  m->save.game_mode = BC_MODE_MORSE;
  m->save.morse_speed = 1u;
  m->save.morse_key_mode = 3u;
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

JNI_FN(void, setGameMode)(JNIEnv *env, jclass cls, jint mode) {
  (void)env; (void)cls;
  bc_set_game_mode(bcw_machine_ptr(), (uint32_t)mode);
}

JNI_FN(void, morseTap)(JNIEnv *env, jclass cls, jboolean isDah) {
  (void)env; (void)cls;
  bc_morse_tap(bcw_machine_ptr(), isDah ? 1u : 0u);
}

JNI_FN(void, morseKeyDown)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_morse_key_down(bcw_machine_ptr());
}

JNI_FN(void, morseKeyUp)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_morse_key_up(bcw_machine_ptr());
}

JNI_FN(jint, morseCommit)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  return (jint)bc_morse_commit(bcw_machine_ptr());
}

JNI_FN(void, toggleMorseKeyMode)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_toggle_morse_key_mode(bcw_machine_ptr());
}

JNI_FN(void, toggleItuStrict)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  m->save.itu_strict_mode = m->save.itu_strict_mode ? 0u : 1u;
}

JNI_FN(void, pangramNext)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_pangram_next(bcw_machine_ptr());
}

JNI_FN(void, togglePangramPacer)(JNIEnv *env, jclass cls) {
  (void)env; (void)cls;
  bc_toggle_pangram_pacer(bcw_machine_ptr());
}

JNI_FN(jint, morseCodeForChar)(JNIEnv *env, jclass cls, jint ch) {
  (void)env; (void)cls;
  return (jint)bc_morse_code_for_char((uint32_t)ch);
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

/* Snapshot HUD scalars into a caller-reused int[28] array (zero allocation per frame) */
JNI_FN(void, readHud)(JNIEnv *env, jclass cls, jintArray outArr) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  jint buf[28];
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
  buf[20] = (jint)m->save.game_mode;
  buf[21] = (jint)m->save.morse_speed;
  buf[22] = (jint)m->save.morse_key_mode;
  buf[23] = (jint)m->save.itu_strict_mode;
  buf[24] = (jint)m->pangram_idx;
  buf[25] = (jint)m->pangram_pos;
  buf[26] = (jint)m->pangram_len;
  buf[27] = (jint)(m->field_h * 100.0f);
  (*env)->SetIntArrayRegion(env, outArr, 0, 28, buf);
}

/* Snapshot active packets into int[BC_MAX_PACKETS * 7]:
 * [id, lane, x_x100, y_x100, val, flags, is_target] -> returns count */
JNI_FN(jint, readPackets)(JNIEnv *env, jclass cls, jintArray outArr) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  uint32_t active_tgt = bc_active_target_id(m);
  jint tmp[BC_MAX_PACKETS * 7];
  uint32_t count = 0u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    const bc_packet_t *p = &m->packets[i];
    if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
    float lx = 56.0f + ((BC_FIELD_W - 112.0f) * (float)p->lane) / (float)(BC_LANES - 1u);
    tmp[count * 7 + 0] = (jint)p->id;
    tmp[count * 7 + 1] = (jint)p->lane;
    tmp[count * 7 + 2] = (jint)(lx * 100.0f);
    tmp[count * 7 + 3] = (jint)(p->y * 100.0f);
    tmp[count * 7 + 4] = (jint)p->val;
    tmp[count * 7 + 5] = (jint)p->flags;
    tmp[count * 7 + 6] = (p->id == active_tgt) ? 1 : 0;
    count++;
  }
  if (count > 0u) {
    (*env)->SetIntArrayRegion(env, outArr, 0, (jsize)(count * 7u), tmp);
  }
  return (jint)count;
}

/* Snapshot active floating callouts into int[BC_MAX_FLOATERS * 6]:
 * [code, arg0, x_x100, y_x100, alpha_255, color_rgba] -> returns count */
JNI_FN(jint, readFloaters)(JNIEnv *env, jclass cls, jintArray outArr) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();
  jint tmp[BC_MAX_FLOATERS * 6];
  uint32_t count = 0u;
  for (uint32_t i = 0; i < BC_MAX_FLOATERS; i++) {
    const bc_floater_t *fl = &m->floaters[i];
    if (!fl->active || fl->life_ms <= 0.0f || fl->max_ms <= 0.0f) continue;
    float t = fl->life_ms / fl->max_ms;
    if (t > 1.0f) t = 1.0f;
    tmp[count * 6 + 0] = (jint)fl->code;
    tmp[count * 6 + 1] = (jint)fl->arg0;
    tmp[count * 6 + 2] = (jint)(fl->x * 100.0f);
    tmp[count * 6 + 3] = (jint)(fl->y * 100.0f);
    tmp[count * 6 + 4] = (jint)(t * 255.0f);
    tmp[count * 6 + 5] = (jint)fl->color_rgba;
    count++;
  }
  if (count > 0u) {
    (*env)->SetIntArrayRegion(env, outArr, 0, (jsize)(count * 6u), tmp);
  }
  return (jint)count;
}

/* Snapshot Morse buffer, Pangram text, RF Scope, Shift rows, and RX choices:
 * outMeta[32]:
 *   [0] morse_len, [1] scope_head, [2] shift_sel, [3] shift_target, [4] shift_row_count,
 *   [5] rx_choice_count, [6..9] rx_choices[0..3],
 *   [10..13] shift_rows[0..3].value, [14..17] shift_rows[0..3].target_mask,
 *   [18..21] shift_rows[0..3].color_rgba,
 *   [22] shake_x_x100, [23] shake_y_x100, [24] hex_mode, [25] active_target_val
 * outScopeFrames[18]: 6 frames * 3 ints [state, start_age_ms, end_age_ms]
 * outBytes[176]:
 *   [0..7]     morse_buf[8]
 *   [8..71]    pangram_text[64]
 *   [72..167]  scope_env[96] */
JNI_FN(void, readOverlayState)(JNIEnv *env, jclass cls,
                               jintArray outMeta, jintArray outScopeFrames, jbyteArray outBytes) {
  (void)cls;
  bc_machine_t *m = bcw_machine_ptr();

  jint meta[32];
  memset(meta, 0, sizeof(meta));
  meta[0] = (jint)m->morse_len;
  meta[1] = (jint)m->scope_head;
  meta[2] = (jint)m->shift_sel;
  meta[3] = (jint)m->shift_target;
  meta[4] = (jint)m->shift_row_count;
  meta[5] = (jint)m->rx_choice_count;
  for (uint32_t i = 0; i < 4u; i++) {
    meta[6 + i] = (jint)m->rx_choices[i];
    meta[10 + i] = (jint)m->shift_rows[i].value;
    meta[14 + i] = (jint)m->shift_rows[i].target_mask;
    meta[18 + i] = (jint)m->shift_rows[i].color_rgba;
  }
  meta[22] = (jint)(m->postfx.shake_x * 100.0f);
  meta[23] = (jint)(m->postfx.shake_y * 100.0f);
  meta[24] = (jint)m->save.hex_mode;

  uint32_t tgt_val = 0u;
  if (m->save.game_mode == BC_MODE_PANGRAM && m->pangram_pos < m->pangram_len) {
    tgt_val = m->pangram_text[m->pangram_pos];
  } else {
    uint32_t aid = bc_active_target_id(m);
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      if ((m->packets[i].flags & BC_PKT_ACTIVE) && m->packets[i].id == aid) {
        tgt_val = m->packets[i].val;
        break;
      }
    }
  }
  meta[25] = (jint)tgt_val;
  meta[26] = (jint)m->save.pangram_pacer;
  meta[27] = (jint)(m->pangram_pacer_pos * 100.0f);
  (*env)->SetIntArrayRegion(env, outMeta, 0, 32, meta);

  jint sf[BC_MAX_SCOPE_FRAMES * 3];
  for (uint32_t f = 0; f < BC_MAX_SCOPE_FRAMES; f++) {
    sf[f * 3 + 0] = (jint)m->scope_frames[f].state;
    sf[f * 3 + 1] = (jint)m->scope_frames[f].start_age;
    sf[f * 3 + 2] = (jint)m->scope_frames[f].end_age;
  }
  (*env)->SetIntArrayRegion(env, outScopeFrames, 0, (jsize)(BC_MAX_SCOPE_FRAMES * 3u), sf);

  jbyte b[176];
  memset(b, 0, sizeof(b));
  uint32_t mlen = m->morse_len < 8u ? m->morse_len : 8u;
  for (uint32_t i = 0; i < mlen; i++) b[i] = (jbyte)m->morse_buf[i];
  uint32_t plen = m->pangram_len < 64u ? m->pangram_len : 64u;
  for (uint32_t i = 0; i < plen; i++) b[8u + i] = (jbyte)m->pangram_text[i];
  uint32_t slen = BC_SCOPE_SAMPLES < 96u ? BC_SCOPE_SAMPLES : 96u;
  for (uint32_t i = 0; i < slen; i++) b[72u + i] = (jbyte)m->scope_env[i];
  (*env)->SetByteArrayRegion(env, outBytes, 0, 176, b);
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

/* Serialize / Hydrate bc_save_t for Google Play Games Snapshots Cloud Save */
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
