// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Loads core.wasm (no imports, fixed memory) and gives string helpers.
export async function loadCore(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('core.wasm: HTTP ' + res.status);
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
  const ex = instance.exports;
  const dec = new TextDecoder();
  const str = (n) => dec.decode(new Uint8Array(ex.memory.buffer, ex.text_ptr(), n));
  // s('pal_name', 2) calls an export that writes a string to the scratch buffer and decodes it.
  return { ex, s: (name, ...a) => str(ex[name](...a)) };
}
