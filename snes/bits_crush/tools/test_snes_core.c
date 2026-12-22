#include <assert.h>
#include <stdio.h>
#include "../src/bc_snes_core.h"

int main(void) {
  bc_snes_player_t p1, p2;

  /* 1. Verify shared-seed 2P determinism */
  bc_snes_player_init(&p1, BC_SNES_MODE_BINARY, 0x1234);
  bc_snes_player_init(&p2, BC_SNES_MODE_BINARY, 0x1234);
  assert(p1.pkts[0].active && p2.pkts[0].active);
  assert(p1.pkts[0].value == p2.pkts[0].value);

  /* Crush P1's first binary packet by typing its exact bits */
  uint8_t target = p1.pkts[0].value;
  int top = 7;
  while (top > 0 && ((target >> top) & 1) == 0) top--;
  for (int b = top; b >= 0; b--) {
    if ((target >> b) & 1) bc_snes_input_dah_or_1(&p1);
    else bc_snes_input_dit_or_0(&p1);
  }
  assert(p1.score > 0);
  assert((p1.sfx_flags & BC_SFX_CRUSH) != 0);

  /* 2. Verify Morse TX decoding & 600Hz DIT/DAH SFX flags */
  bc_snes_player_init(&p1, BC_SNES_MODE_MORSE, 0x4242);
  char ch = (char)p1.pkts[0].value;
  const char *code = bc_snes_morse_for_char(ch);
  assert(code[0] != '\0');
  p1.sfx_flags = 0;
  for (int i = 0; code[i]; i++) {
    if (code[i] == '.') bc_snes_input_dit_or_0(&p1);
    else bc_snes_input_dah_or_1(&p1);
  }
  /* Auto-commit after 26 frames */
  for (int f = 0; f < 26; f++) bc_snes_player_step(&p1);
  assert(p1.score > 0);
  assert((p1.sfx_flags & BC_SFX_CRUSH) != 0);

  /* 3. Verify Quick Fox pangram progression ('T' = '-', 'H' = '....') */
  bc_snes_player_init(&p1, BC_SNES_MODE_QUICKFOX, 0x9999);
  assert(bc_snes_quickfox_char(0) == 'T');
  bc_snes_input_dah_or_1(&p1);
  bc_snes_input_submit(&p1);
  assert(p1.fox_pos == 1 && p1.score > 0);

  printf("ALL SNES CORE TESTS PASSED (sizeof(bc_snes_player_t) = %zu bytes)\n", sizeof(bc_snes_player_t));
  return 0;
}
