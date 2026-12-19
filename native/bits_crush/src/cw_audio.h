/* BURNOUT: BITS CRUSH — Zero-Latency Native CW Audio Engine (miniaudio via raylib AudioStream)
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#ifndef BC_NATIVE_CW_AUDIO_H
#define BC_NATIVE_CW_AUDIO_H

#include "bits_crush.h"

void cw_audio_init(void);
void cw_audio_shutdown(void);
void cw_audio_drain(bc_machine_t *m);
void cw_audio_set_key_down(int down);

#endif /* BC_NATIVE_CW_AUDIO_H */
