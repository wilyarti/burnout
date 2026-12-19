/* BURNOUT: BITS CRUSH — Native OpenGL ES 3.0 Multi-Pass HDR Juice Renderer (Zero malloc).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#ifndef BC_GLES3_RENDERER_H
#define BC_GLES3_RENDERER_H

#include "bits_crush.h"

void bc_gl_init(void);
void bc_gl_resize(int w, int h);
void bc_gl_render(const bc_machine_t *m);
void bc_gl_destroy(void);

#endif /* BC_GLES3_RENDERER_H */
