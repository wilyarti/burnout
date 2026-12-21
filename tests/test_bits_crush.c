/* BURNOUT: BITS CRUSH — C99 Core Unit & Fuzz Sanity Test (ASan/UBSan).
 * Verifies zero-malloc g_machine, MSB-first nibble/byte encoding, pure DEC/HEX,
 * Sequential vs Random target matching, Gatekeeper boss + Level Up, Slots, Crates,
 * and GPU quad/postfx generation. */

#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "../core/bits_crush.h"

static bc_machine_t m;

static void test_size_and_init(void) {
  printf("sizeof(bc_machine_t) = %zu bytes\n", sizeof(bc_machine_t));
  assert(sizeof(bc_machine_t) < 120000u);

  bc_init(&m, 0x1337C0DEu);
  assert(m.phase == BC_PHASE_TITLE);
  assert(m.save.hex_mode == 0u);
  assert(m.save.target_mode == 0u);
  assert(m.save.sound_on == 1u);
  assert(m.save.music_on == 1u);
  assert(m.save.spins == 1u);
  assert(m.save.crates == 1u);
}

static void test_msb_nibble_and_byte_entry(void) {
  bc_init(&m, 0xCAFEBABEu);
  bc_start_run(&m);
  assert(m.phase == BC_PHASE_PLAYING);
  assert(m.level == 1u);
  assert(bc_enabled_bits(&m) == 4u);

  /* Clear packets so auto-match doesn't interfere with pure encoding checks */
  memset(m.packets, 0, sizeof(m.packets));

  /* Nibble mode (4 bits): typing '1','0','1' -> 1010 = 10 */
  bc_type_bit(&m, 1u);
  assert(m.reg == 8u);
  bc_type_bit(&m, 0u);
  assert(m.reg == 8u);
  bc_type_bit(&m, 1u);
  assert(m.reg == 10u);
  bc_type_bit(&m, 1u);
  assert(m.reg == 11u);
  bc_backspace(&m);
  assert(m.reg == 10u);
  bc_clear_reg(&m);
  assert(m.reg == 0u && m.typed_len == 0u);

  /* Byte mode (level >= 3 -> 8 bits): Tab jumps to low nibble, Esc deletes last nibble */
  m.level = 3u;
  assert(bc_enabled_bits(&m) == 8u);
  bc_type_bit(&m, 1u); /* bit 7 -> 128 */
  assert(m.reg == 128u);
  bc_tab_nibble(&m);   /* pads to 4 chars: 1000 */
  assert(m.typed_len == 4u);
  assert(m.reg == 128u);
  bc_type_bit(&m, 0u);
  bc_type_bit(&m, 1u);
  bc_type_bit(&m, 0u);
  bc_type_bit(&m, 1u); /* 1000 0101 = 133 */
  assert(m.reg == 133u);

  /* Esc deletes low nibble (back to 4 chars: 1000 = 128) */
  bc_esc_delete_nibble(&m);
  assert(m.typed_len == 4u);
  assert(m.reg == 128u);

  /* Second Esc deletes high nibble (back to 0) */
  bc_esc_delete_nibble(&m);
  assert(m.typed_len == 0u);
  assert(m.reg == 0u);
}

static void test_pure_dec_hex_and_sequential(void) {
  bc_init(&m, 0xDEADBEEFu);
  bc_start_run(&m);

  /* Pure DEC mode: every spawned packet must have BC_PKT_HEX == 0 */
  for (int i = 0; i < 40; i++) bc_step(&m, 250.0f);
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if (m.packets[i].flags & BC_PKT_ACTIVE) {
      assert((m.packets[i].flags & BC_PKT_HEX) == 0u);
    }
  }

  /* Toggle to HEX mode: all active packets convert to HEX */
  bc_toggle_hex_mode(&m);
  assert(m.save.hex_mode == 1u);
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if (m.packets[i].flags & BC_PKT_ACTIVE) {
      assert((m.packets[i].flags & BC_PKT_HEX) != 0u);
    }
  }

  /* Sequential target mode: only the lowest packet (highest y) can be matched */
  bc_toggle_target_mode(&m);
  assert(m.save.target_mode == 1u);
  memset(m.packets, 0, sizeof(m.packets));
  m.packets[0] = (bc_packet_t){ .id = 10u, .flags = BC_PKT_ACTIVE, .lane = 0u, .val = 5u, .y = 100.0f, .speed = 20.0f, .scale = 1.0f };
  m.packets[1] = (bc_packet_t){ .id = 11u, .flags = BC_PKT_ACTIVE, .lane = 1u, .val = 3u, .y = 260.0f, .speed = 20.0f, .scale = 1.0f };
  assert(bc_active_target_id(&m) == 11u);

  /* Entering 5 (the higher packet) must NOT crush it in Sequential mode */
  m.reg = 5u;
  uint32_t killed = bc_submit_encoder(&m);
  assert(killed == 0u);
  assert((m.packets[0].flags & BC_PKT_ACTIVE) != 0u);
  assert((m.packets[1].flags & BC_PKT_ACTIVE) != 0u);

  /* Entering 3 (the lowest packet) MUST crush it */
  m.reg = 3u;
  killed = bc_submit_encoder(&m);
  assert(killed == 1u);
  assert((m.packets[1].flags & BC_PKT_ACTIVE) == 0u);
  assert(bc_active_target_id(&m) == 10u);
}

static void test_boss_level_up_slots_crates_gpu(void) {
  bc_init(&m, 0x42424242u);
  bc_start_run(&m);
  bc_set_field_height(&m, 520.0f);

  /* Force Gatekeeper boss spawn by setting level_clears to target */
  uint32_t target = bc_level_clears_target(m.level);
  m.level_clears = target - 1u;
  memset(m.packets, 0, sizeof(m.packets));
  m.packets[0] = (bc_packet_t){ .id = 50u, .flags = BC_PKT_ACTIVE, .lane = 2u, .val = 6u, .y = 120.0f, .speed = 25.0f, .scale = 1.0f };
  m.reg = 6u;
  assert(bc_submit_encoder(&m) == 1u);
  assert(m.gatekeeper_active == 1u);

  /* Find boss packet and crush it -> Level 2 + Crate + Free Spin + PGS event */
  uint32_t boss_val = 0u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if ((m.packets[i].flags & (BC_PKT_ACTIVE | BC_PKT_BOSS)) == (BC_PKT_ACTIVE | BC_PKT_BOSS)) {
      boss_val = m.packets[i].val;
      break;
    }
  }
  assert(boss_val > 0u);
  uint32_t crates_before = m.save.crates;
  m.reg = boss_val;
  assert(bc_submit_encoder(&m) == 1u);
  assert(m.level == 2u);
  assert(m.gatekeeper_active == 0u);
  assert(m.gatekeepers_beaten == 1u);
  assert(m.save.crates == crates_before + 1u);

  /* Powerups */
  m.pwr[BC_PWR_EMP] = 1u;
  assert(bc_use_powerup(&m, BC_PWR_EMP) == 1u);
  m.pwr[BC_PWR_FREEZE] = 1u;
  assert(bc_use_powerup(&m, BC_PWR_FREEZE) == 1u);
  assert(m.freeze_ms > 0.0f);

  /* Slots & Crates */
  uint32_t spins_before = m.save.spins;
  assert(bc_spin_slots(&m, 0u) == 1u);
  assert(m.save.spins == spins_before - 1u);

  assert(bc_tap_crate(&m) == 1u);
  assert(bc_tap_crate(&m) == 2u);
  assert(bc_tap_crate(&m) == 3u);
  assert(m.save.total_crates_opened == 1u);

  /* Step simulation & check GPU quad buffer + postfx */
  for (int i = 0; i < 60; i++) bc_step(&m, 16.666f);
  assert(m.quad_count > 0u && m.quad_count <= BC_MAX_QUADS);
  assert(m.postfx.field_w == BC_FIELD_W);
  assert(m.postfx.field_h == 520.0f);
  assert(m.pgs_count > 0u);
}


static void test_morse_and_shift_modes(void) {
  /* 1. Morse Crush (Koch Method + Iambic Dit/Dah) */
  bc_init(&m, 0x55AA1234u);
  bc_set_game_mode(&m, BC_MODE_MORSE);
  bc_start_run(&m);
  assert(m.save.game_mode == BC_MODE_MORSE);
  memset(m.packets, 0, sizeof(m.packets));
  m.packets[0] = (bc_packet_t){ .id = 1u, .flags = BC_PKT_ACTIVE, .lane = 2u, .val = (uint32_t)'A', .y = 140.0f, .speed = 20.0f, .scale = 1.0f };
  /* 'A' = .- -> auto-crushes immediately because no longer prefix is on screen */
  bc_morse_tap(&m, 0u);
  assert(m.morse_len == 1u);
  bc_morse_tap(&m, 1u);
  assert(m.morse_len == 0u);
  assert((m.packets[0].flags & BC_PKT_ACTIVE) == 0u);
  assert(m.total_clears == 1u);

  /* 2. Shift Crush (Assembler Barrel-Shifter & Bitfield Packer) */
  bc_init(&m, 0x778899AAu);
  bc_set_game_mode(&m, BC_MODE_SHIFT);
  bc_start_run(&m);
  assert(m.save.game_mode == BC_MODE_SHIFT);
  assert(m.shift_row_count == 3u);
  uint32_t clears_before = m.total_clears;
  /* Slide each row right until it matches target_mask (max 8 rotations) -> auto-fuses! */
  for (uint32_t r = 0; r < m.shift_row_count && m.total_clears == clears_before; r++) {
    for (int step = 0; step < 8 && m.total_clears == clears_before; step++) {
      if (m.shift_rows[r].value == m.shift_rows[r].target_mask) break;
      bc_shift_slide(&m, r, 1);
    }
  }
  assert(m.total_clears == clears_before + 1u);
  bc_step(&m, 16.666f);
  assert(m.quad_count > 20u);

  /* 3. Morse RX (Audio Copy: hear CW tone, pick matching letter) */
  bc_init(&m, 0x11223344u);
  bc_set_game_mode(&m, BC_MODE_MORSE_RX);
  bc_start_run(&m);
  bc_step(&m, 20.0f);
  assert(m.rx_choice_count == 4u);
  uint32_t tid = bc_active_target_id(&m);
  assert(tid != 0u);
  uint32_t target_ch = 0u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if ((m.packets[i].flags & BC_PKT_ACTIVE) && m.packets[i].id == tid) target_ch = m.packets[i].val;
  }
  assert(target_ch != 0u);
  int found_in_choices = 0;
  for (uint32_t i = 0; i < m.rx_choice_count; i++) if (m.rx_choices[i] == (uint8_t)target_ch) found_in_choices = 1;
  assert(found_in_choices == 1);
  assert(bc_morse_rx_guess(&m, target_ch) == 1u);

  /* 4. Quick Fox 12-Tier Progression + 3 Lives before restart */
  bc_init(&m, 0xCAFEBABEu);
  bc_set_game_mode(&m, BC_MODE_PANGRAM);
  bc_start_run(&m);
  assert(m.pangram_pos == 0u);
  assert(m.shields == 3u);
  assert(m.pangram_text[0] == (uint8_t)'E'); /* Drill 1: "EE TT ET TE ETE TET" */
  bc_morse_tap(&m, 0u); /* 'E' = . */
  assert(m.pangram_pos == 1u);
  bc_morse_tap(&m, 1u); /* mistake 1 ('-' for 'E'): drops to 2 lives, keeps pos! */
  assert(m.shields == 2u);
  assert(m.pangram_pos == 1u);
  assert(m.scope_win_state == BC_WIN_FAIL);
  bc_morse_tap(&m, 1u); /* mistake 2: drops to 1 life, keeps pos! */
  assert(m.shields == 1u);
  assert(m.pangram_pos == 1u);
  bc_morse_tap(&m, 1u); /* mistake 3: 0 lives -> restarts drill at pos 0 with 3 fresh lives! */
  assert(m.pangram_pos == 0u);
  assert(m.level_clears == 0u);
  assert(m.shields == 3u);

  /* 5. Rolling Capture Frames + ITU-R M.1677-1 Option on Drill 2 ("EAT TEA...") */
  bc_init(&m, 0xBEEF1234u);
  bc_set_game_mode(&m, BC_MODE_PANGRAM);
  m.save.itu_strict_mode = 1u;
  bc_start_run(&m);
  bc_step(&m, 25.0f);
  /* Complete Drill 1? Or just test DAH on 'T' after two 'E's ("EE TT...") */
  bc_morse_tap(&m, 0u); /* 'E' */
  bc_morse_tap(&m, 0u); /* 'E' -> skips space to 'T' at pos 3 */
  assert(m.pangram_text[m.pangram_pos] == (uint8_t)'T');
  for (int i = 0; i < 20; i++) bc_step(&m, 25.0f);
  bc_morse_tap(&m, 1u); /* 'T' = - -> opens & closes GREEN rolling frame */
  assert(m.scope_win_state == BC_WIN_PASS);
  uint32_t pass_slot = m.scope_win_cursor;
  assert(m.scope_frames[pass_slot].state == BC_WIN_PASS);
  for (int i = 0; i < 16; i++) bc_step(&m, 25.0f); /* 400ms: 276ms DAH finished + rolled 124ms right */
  assert(m.scope_frames[pass_slot].end_age >= 120.0f);
  assert((m.scope_frames[pass_slot].start_age - m.scope_frames[pass_slot].end_age) >= 275.0f);

  /* 6. Laser Burst power-up must stay disabled in Quick Fox (BC_MODE_PANGRAM) */
  assert(m.laser_charge == 0.0f);
  assert(m.laser_bursts_fired == 0u);
  assert(m.laser_overdrive_ms == 0.0f);
  m.laser_charge = 100.0f;
  assert(bc_trigger_laser_burst(&m) == 0u);
  assert(m.laser_bursts_fired == 0u);
  bc_toggle_laser_bar_mode(&m);
  assert(m.save.laser_bar_mode == 0u);
}


int main(void) {

  test_size_and_init();
  test_msb_nibble_and_byte_entry();
  test_pure_dec_hex_and_sequential();
  test_boss_level_up_slots_crates_gpu();
  test_morse_and_shift_modes();
  printf("ALL BITS CRUSH C99 TESTS PASSED! (quad_count=%u, pgs_events=%u)\n",
         m.quad_count, m.pgs_count);
  return 0;
}
