/* BURNOUT: Track 3 Systems C11 — Interactive Pilot (3 Nodes + Live Visualizers + Cloud Progress)
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
import { fetchCloudProgress } from './cloud_auth.js?v=20261222.232';
import { earnSharedBytes, reportCloudGameResult, reportAsmPuzzleSolved } from './hub_economy.js?v=20261226.302';
import {
  recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.302';

const STORAGE_KEY = 'burnout_systems_c_v1';

const PILOT_NODES = [
  {
    id: 'sc_01_arena',
    num: 'NODE 01',
    title: 'Safe Memory, Alignment & Arenas',
    sources: 'OpenBSD reallocarray.c · nginx ngx_pool · mmap',
    bridge: 'Hardware link (Refresh Vault): DRAM fetches 64-byte cache lines and RISC-V/ARM64 punish misaligned loads. Real C code packs hot fields tightly and allocates from bump arenas instead of calling malloc() on the hot path.',
    excerptTitle: 'Upstream Pattern — OpenBSD reallocarray(3) Overflow Guard',
    excerpt: `#define MUL_NO_OVERFLOW ((size_t)1 << (sizeof(size_t) * 4))

void *arena_alloc_array(arena_t *a, size_t nmemb, size_t size, size_t align) {
    if ((nmemb >= MUL_NO_OVERFLOW || size >= MUL_NO_OVERFLOW) &&
        nmemb > 0 && SIZE_MAX / nmemb < size) {
        return NULL; /* multiplication would wrap size_t! */
    }
    return arena_alloc_aligned(a, nmemb * size, align);
}`,
    vizType: 'padding',
    labDir: 'labs/systems_c/01_arena',
    labCmd: 'cd labs/systems_c/01_arena && make test',
    labDesc: 'Implement arena_alloc_aligned(), arena_alloc_array(), and O(1) arena_reset() backed by mmap() under ASan + UBSan.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why does OpenBSD check `(nmemb >= MUL_NO_OVERFLOW || size >= MUL_NO_OVERFLOW)` BEFORE running `SIZE_MAX / nmemb < size`?',
        code: `/* On 64-bit, MUL_NO_OVERFLOW is 2^32 (4,294,967,296) */
if ((nmemb >= MUL_NO_OVERFLOW || size >= MUL_NO_OVERFLOW) &&
    nmemb > 0 && SIZE_MAX / nmemb < size) return NULL;`,
        options: [
          'Integer division is slow on CPUs; if both operands are < 2^32, their 64-bit product mathematically cannot overflow, so the fast path skips division.',
          'Because `SIZE_MAX / nmemb` causes signed integer overflow when `nmemb` is small.',
          'To force the compiler to align the buffer to a 64-byte cache line.',
          'Because `size_t` is 32-bit on x86-64 Linux.',
        ],
        answer: 0,
        explain: 'Exact! A 64-bit `div` instruction takes ~20–40 cycles. Since (2^32 - 1) * (2^32 - 1) < 2^64, two quick comparisons avoid division on 99.99% of allocations.',
      },
      {
        id: 'q2',
        prompt: 'What is the hidden bug in this arena bounds check?',
        code: `if (aligned_offset + size > a->cap) return NULL;`,
        options: [
          'Nothing — `size_t` is unsigned so it throws an exception on overflow.',
          'If `size` is attacker-controlled (e.g. `SIZE_MAX - 8`), `aligned_offset + size` wraps around to a tiny number and passes the check!',
          'It leaks memory because `arena_alloc` never calls `free()`.',
          'It fails to align `aligned_offset` to 4 bytes.',
        ],
        answer: 1,
        explain: 'Unsigned addition wraps silently modulo 2^64. Always write `if (aligned_offset > a->cap || size > a->cap - aligned_offset)` so no addition can ever wrap.',
      },
      {
        id: 'q3',
        prompt: 'You want to read a `uint32_t` from an arbitrary `uint8_t *buf` offset without undefined behavior. Which is both legal C11 and zero-cost at `-O2`?',
        code: `uint32_t v;
/* Option A: v = *(uint32_t *)buf; */
/* Option B: memcpy(&v, buf, sizeof(v)); */`,
        options: [
          'Option A — pointer casts are always faster than `memcpy`.',
          'Option B — `memcpy` avoids strict-aliasing & unaligned-access UB, and GCC/Clang compile it to a single load instruction at `-O2`.',
          'Neither — you must allocate a temporary buffer with `malloc`.',
          'Option A, as long as you add `volatile`.',
        ],
        answer: 1,
        explain: 'Casting `uint8_t *` to `uint32_t *` violates both alignment and strict-aliasing rules. `memcpy(&v, buf, 4)` is 100% standard C and optimizes to a single `mov` / `ldr`.',
      },
    ],
  },
  {
    id: 'sc_02_wire',
    num: 'NODE 02',
    title: 'Intrusive Lists & Zero-Copy Wire Parsing',
    sources: 'LibreSSL CBS · OpenBSD <sys/queue.h> · Linux list_head',
    bridge: 'Assembly link (RV32I/AArch64): `CONTAINER_OF` is literally one constant `addi`/`sub` instruction (`ptr - offsetof(...)`). Zero extra mallocs, zero pointer-chasing wrapper nodes.',
    excerptTitle: 'Upstream Pattern — LibreSSL CBS Bounds-Checked Reader',
    excerpt: `bool cbs_get_u32be(cbs_t *cbs, uint32_t *out) {
    if (cbs->len < 4) return false;
    *out = ((uint32_t)cbs->data[0] << 24) |
           ((uint32_t)cbs->data[1] << 16) |
           ((uint32_t)cbs->data[2] << 8)  |
           ((uint32_t)cbs->data[3]);
    cbs->data += 4;
    cbs->len  -= 4;
    return true;
}`,
    vizType: 'wire',
    labDir: 'labs/systems_c/02_wire_cursor',
    labCmd: 'cd labs/systems_c/02_wire_cursor && make test',
    labDesc: 'Build a zero-allocation big-endian CBS packet cursor and an intrusive doubly-linked list using CONTAINER_OF.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why does `cbs_get_u32be` cast `cbs->data[0]` to `(uint32_t)` BEFORE shifting left by 24?',
        code: `uint8_t b = 0xDE;
uint32_t bad  = (b << 24);           /* TRAP! */
uint32_t good = ((uint32_t)b << 24); /* SAFE  */`,
        options: [
          'Without the cast, `uint8_t` promotes to signed `int`; shifting `0xDE` left by 24 overflows signed 32-bit `int`, which is Undefined Behavior in C!',
          'Because `uint8_t` cannot be shifted by more than 7 bits in C11.',
          'To convert big-endian to little-endian automatically.',
          'It is purely stylistic; both produce identical standard behavior.',
        ],
        answer: 0,
        explain: 'Classic C integer promotion trap! `uint8_t` promotes to signed `int` (32-bit). Shifting a 1 into the sign bit of a signed `int` is UB in C99/C11; UBSan catches it immediately.',
      },
      {
        id: 'q2',
        prompt: 'Why do OpenBSD `<sys/queue.h>` and Linux `list_head` embed the link pointers *inside* your struct instead of allocating separate list nodes?',
        code: `typedef struct {
    uint32_t    order_id;
    list_node_t link; /* embedded! */
} order_t;`,
        options: [
          'Zero extra heap allocation per insertion, O(1) self-removal with just a pointer to the struct, and better cache locality.',
          'Because C99 does not support `void *` pointers.',
          'Because intrusive lists automatically sort elements in O(log n).',
          'So the struct can be freed automatically without calling `free()`.',
        ],
        answer: 0,
        explain: 'With intrusive links, inserting an already-allocated `order_t` into a queue or order book can NEVER fail with OOM, needs zero extra `malloc`, and `list_remove(&o->link)` is O(1).',
      },
      {
        id: 'q3',
        prompt: 'In `CONTAINER_OF(ptr, type, member)`, why is `ptr` cast to `(char *)` before subtracting `offsetof(type, member)`?',
        code: `#define CONTAINER_OF(ptr, type, member) \\
    ((type *)((char *)(ptr) - offsetof(type, member)))`,
        options: [
          'Because `offsetof` returns bytes; subtracting from a `list_node_t *` would scale by `sizeof(list_node_t)` (16 bytes) instead of 1 byte!',
          'Because `char *` bypasses CPU cache alignment checks.',
          'Because pointer subtraction is illegal on structs in C99.',
          'To zero out the upper 32 bits of the address.',
        ],
        answer: 0,
        explain: 'Pointer arithmetic scales by `sizeof(*ptr)`. Casting to `(char *)` guarantees byte-granular subtraction matching `offsetof`.',
      },
    ],
  },
  {
    id: 'sc_03_posix',
    num: 'NODE 03',
    title: 'POSIX Mutex/Cond → Lock-Free SPSC Ring',
    sources: 'POSIX <pthread.h> · C11 <stdatomic.h> · Linux kfifo',
    bridge: 'CPU reality: Mutexes are the right default for 95% of code. When a single hot producer/consumer queue stalls in the profiler, a cache-line-padded C11 acquire/release SPSC ring drops latency ~5× with zero syscalls.',
    excerptTitle: 'Upstream Pattern — POSIX Condvar Loop vs C11 Acquire/Release',
    excerpt: `/* POSIX: ALWAYS wait in a while-loop (spurious wakeups!) */
pthread_mutex_lock(&q->mu);
while (q->count == 0) pthread_cond_wait(&q->not_empty, &q->mu);
uint64_t val = q->buf[q->tail]; ...
pthread_mutex_unlock(&q->mu);

/* C11 SPSC: Producer publishes slot with memory_order_release */
r->buf[head & (Q_CAP - 1)] = val;
atomic_store_explicit(&r->head, head + 1, memory_order_release);`,
    vizType: 'spsc',
    labDir: 'labs/systems_c/03_posix_to_spsc',
    labCmd: 'cd labs/systems_c/03_posix_to_spsc && make test',
    labDesc: 'Build both a POSIX pthread_mutex/pthread_cond bounded queue and a 64B-padded C11 SPSC ring buffer, then benchmark 200k handoffs.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why is `if (q->count == 0) pthread_cond_wait(&q->not_empty, &q->mu);` a real bug in POSIX C?',
        code: `pthread_mutex_lock(&q->mu);
if (q->count == 0) { /* BUG: should be while! */
    pthread_cond_wait(&q->not_empty, &q->mu);
}
val = q->buf[q->tail];`,
        options: [
          'POSIX allows spurious wakeups (and another consumer may steal the item before this thread reacquires the mutex), so you MUST re-check the predicate in a `while` loop.',
          'Because `pthread_cond_wait` does not unlock the mutex unless inside a `while` loop.',
          'Because `if` statements are not atomic on x86-64.',
          'Because `pthread_cond_wait` always returns an error on the first call.',
        ],
        answer: 0,
        explain: 'Spurious wakeups and stolen wakeups are both legal in POSIX. Always guard `pthread_cond_wait` with `while (!predicate)`.',
      },
      {
        id: 'q2',
        prompt: 'Why is `volatile size_t head;` BROKEN for synchronizing producer and consumer threads in C11?',
        code: `/* Producer */
r->buf[idx] = val;
r->head = head + 1; /* even if head is volatile! */`,
        options: [
          '`volatile` only stops the compiler from caching reads/writes (for MMIO registers); it gives NO atomicity and NO CPU memory barrier, so ARM64/RISC-V can reorder `head` before `buf[idx]`!',
          '`volatile` is deprecated and refuses to compile in C11.',
          '`volatile` locks the entire L3 cache on every read.',
          'It works fine on all CPUs as long as you compile with `-O2`.',
        ],
        answer: 0,
        explain: 'Classic systems trap: `volatile` is for hardware MMIO registers, NOT threads. Use `_Atomic` with `memory_order_release` / `memory_order_acquire`.',
      },
      {
        id: 'q3',
        prompt: 'Why does `spsc_ring_t` put `alignas(64)` on BOTH `head` and `tail`?',
        code: `typedef struct {
    alignas(64) _Atomic size_t head;
    alignas(64) _Atomic size_t tail;
    alignas(64) uint64_t       buf[Q_CAP];
} spsc_ring_t;`,
        options: [
          'To prevent false sharing: if `head` and `tail` share one 64-byte cache line, every producer write invalidates the consumer core’s cache line (and vice versa).',
          'Because C11 `_Atomic` variables cannot be smaller than 64 bytes.',
          'To double the ring capacity from 1024 to 2048.',
          'Because `pthread_create` requires 64-byte aligned arguments.',
        ],
        answer: 0,
        explain: 'Cache coherence works at 64-byte cache-line granularity. Isolating producer-written `head` and consumer-written `tail` stops cache-line ping-pong between cores.',
      },
    ],
  },
];

const WAVE2_PREVIEW = [
  { num: 'NODE 04 · WAVE 2', title: 'Hot-Swap Plugins (dlopen ABI)', sources: 'SQLite VFS · PipeWire SPA' },
  { num: 'NODE 05 · WAVE 2', title: 'Signals, MMIO & Simulated ISR', sources: 'NetBSD bus_dma · sigaction' },
  { num: 'NODE 06 · WAVE 2', title: 'Framebuffers & Pixel Pipelines', sources: 'Linux DRM dumb buffer · stride' },
  { num: 'NODE 07 · WAVE 2', title: 'Non-Blocking Sockets & TUN/UDP', sources: 'OpenBSD relayd · WireGuard' },
];

const appState = {
  activeNodeId: PILOT_NODES[0].id,
  solvedQ: {},      // { "sc_01_arena:q1": true }
  solvedNodes: {},  // { "sc_01_arena": true }
  picked: {},       // { "sc_01_arena:q1": optionIdx }
  viz: {
    packed: false,
    wireStep: 0,
    wireTrunc: false,
    ringPadded: true,
    ringHead: 0,
    ringTail: 0,
    ringData: [null, null, null, null, null, null, null, null],
    ringNextVal: 101,
  },
};

function loadLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      if (raw.solvedQ) appState.solvedQ = raw.solvedQ;
      if (raw.solvedNodes) appState.solvedNodes = raw.solvedNodes;
    }
  } catch {}
}

function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      solvedQ: appState.solvedQ,
      solvedNodes: appState.solvedNodes,
    }));
  } catch {}
}

function showBanner(text) {
  const b = document.getElementById('sc-banner');
  if (!b) return;
  b.textContent = text;
  b.hidden = false;
}

async function syncCloudLoad() {
  try {
    const rows = await fetchCloudProgress('systems_c');
    for (const r of rows) {
      if (r.status === 'solved' || r.status === 'mastered') {
        appState.solvedNodes[r.item_id] = true;
      }
    }
    saveLocal();
    renderAll();
  } catch {}
}

async function syncNodeSolved(node) {
  if (appState.solvedNodes[node.id]) return;
  appState.solvedNodes[node.id] = true;
  saveLocal();
  const solvedCount = PILOT_NODES.filter((n) => appState.solvedNodes[n.id]).length;
  recordLevelUnlock('systems_c', solvedCount, `Systems C11 ${node.num}: ${node.title}`);
  if (solvedCount >= PILOT_NODES.length) {
    markGameCompleted('systems_c', {
      score: solvedCount * 1000,
      level: solvedCount,
      stage: 1,
      meta: { nodes: solvedCount },
    });
  }
  const res = await reportAsmPuzzleSolved('systems_c', node.id, { title: node.title });
  const awarded = res ? Number(res.coins_award || 0) : 0;
  showBanner(awarded > 0
    ? `⚡ ${node.title} mastered! +${awarded} Bytes credited to your account.`
    : res
      ? `✅ ${node.title} mastered and synced to your account.`
      : `✅ ${node.title} mastered locally! Sign in via Account to earn account Bytes.`);
}

function nodeQCount(node) {
  let n = 0;
  for (const q of node.questions) {
    if (appState.solvedQ[`${node.id}:${q.id}`]) n++;
  }
  return n;
}

function renderTree() {
  const el = document.getElementById('sc-tree');
  const pill = document.getElementById('sc-progress-pill');
  if (!el) return;
  el.innerHTML = '';

  let solvedCount = 0;
  for (const node of PILOT_NODES) {
    const done = !!appState.solvedNodes[node.id] || nodeQCount(node) === node.questions.length;
    if (done) solvedCount++;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sc-node'
      + (appState.activeNodeId === node.id ? ' is-active' : '')
      + (done ? ' is-solved' : '');

    const top = document.createElement('div');
    top.className = 'sc-node-top';
    const numSpan = document.createElement('span');
    numSpan.textContent = node.num;
    const statusSpan = document.createElement('span');
    statusSpan.textContent = done ? '✓ MASTERED' : `${nodeQCount(node)}/${node.questions.length} Qs`;
    top.append(numSpan, statusSpan);

    const title = document.createElement('div');
    title.className = 'sc-node-title';
    title.textContent = node.title;

    const src = document.createElement('div');
    src.className = 'sc-node-src';
    src.textContent = node.sources;

    btn.append(top, title, src);
    btn.addEventListener('click', () => {
      appState.activeNodeId = node.id;
      renderAll();
    });
    el.appendChild(btn);
  }

  for (const w2 of WAVE2_PREVIEW) {
    const div = document.createElement('div');
    div.className = 'sc-node is-soon';
    const top = document.createElement('div');
    top.className = 'sc-node-top';
    const numSpan = document.createElement('span');
    numSpan.textContent = w2.num;
    const lockSpan = document.createElement('span');
    lockSpan.textContent = 'COMING NEXT';
    top.append(numSpan, lockSpan);

    const title = document.createElement('div');
    title.className = 'sc-node-title';
    title.textContent = w2.title;

    const src = document.createElement('div');
    src.className = 'sc-node-src';
    src.textContent = w2.sources;

    div.append(top, title, src);
    el.appendChild(div);
  }

  if (pill) pill.textContent = `${solvedCount} / ${PILOT_NODES.length} Pilot Nodes`;
}

function buildPaddingViz() {
  const wrap = document.createElement('div');
  wrap.className = 'sc-card';

  const h3 = document.createElement('h3');
  h3.textContent = 'Interactive Visualizer · Struct Padding & Cache Lines';
  wrap.appendChild(h3);

  const ctrls = document.createElement('div');
  ctrls.className = 'sc-viz-controls';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sc-btn sc-btn-primary';
  btn.textContent = appState.viz.packed ? 'Switch to Naive Order (24B)' : 'Reorder Fields Largest→Smallest (16B)';
  btn.addEventListener('click', () => {
    appState.viz.packed = !appState.viz.packed;
    renderStage();
  });

  const stat = document.createElement('span');
  stat.className = 'sc-viz-stat';
  stat.textContent = appState.viz.packed
    ? 'sizeof = 16 bytes · 2 bytes tail padding (fits 4 structs per 64B cache line)'
    : 'sizeof = 24 bytes · 10 bytes wasted padding (only 2.6 structs per 64B cache line)';
  ctrls.append(btn, stat);
  wrap.appendChild(ctrls);

  const cells = appState.viz.packed
    ? [
        ...Array(8).fill({ lbl: 'u64 b', cls: 'is-field-b' }),
        ...Array(4).fill({ lbl: 'u32 d', cls: 'is-field-d' }),
        { lbl: 'u8 a', cls: 'is-field-a' },
        { lbl: 'u8 c', cls: 'is-field-c' },
        { lbl: 'PAD', cls: 'is-pad' },
        { lbl: 'PAD', cls: 'is-pad' },
      ]
    : [
        { lbl: 'u8 a', cls: 'is-field-a' },
        ...Array(7).fill({ lbl: 'PAD', cls: 'is-pad' }),
        ...Array(8).fill({ lbl: 'u64 b', cls: 'is-field-b' }),
        { lbl: 'u8 c', cls: 'is-field-c' },
        ...Array(3).fill({ lbl: 'PAD', cls: 'is-pad' }),
        ...Array(4).fill({ lbl: 'u32 d', cls: 'is-field-d' }),
      ];

  const grid = document.createElement('div');
  grid.className = 'sc-byte-grid';
  cells.forEach((c, idx) => {
    const cell = document.createElement('div');
    cell.className = `sc-byte ${c.cls}`;
    cell.textContent = `${idx}:${c.lbl}`;
    grid.appendChild(cell);
  });
  wrap.appendChild(grid);
  return wrap;
}

function buildWireViz() {
  const wrap = document.createElement('div');
  wrap.className = 'sc-card';

  const h3 = document.createElement('h3');
  h3.textContent = 'Interactive Visualizer · LibreSSL CBS Bounds-Checked Cursor';
  wrap.appendChild(h3);

  const bytes = ['41', '01', 'F4', 'DE', 'AD', 'BE', 'EF', '04', '41', '41', '50', '4C'];
  const steps = [
    { off: 0, msg: 'Initial: cbs.data = &pkt[0], cbs.len = 12' },
    { off: 1, msg: 'cbs_get_u8() → msg_type = 0x41 · remaining len = 11' },
    { off: 3, msg: 'cbs_get_u16be() → qty = 500 (0x01F4) · remaining len = 9' },
    { off: 7, msg: 'cbs_get_u32be() → order_id = 0xDEADBEEF · remaining len = 5' },
    { off: 8, msg: 'cbs_get_u8() → sym_len = 4 · remaining len = 4' },
    { off: 12, msg: 'cbs_get_bytes(4) → slice "AAPL" (zero-copy!) · remaining len = 0' },
  ];

  const cur = steps[appState.viz.wireStep];
  const ctrls = document.createElement('div');
  ctrls.className = 'sc-viz-controls';

  const stepBtn = document.createElement('button');
  stepBtn.type = 'button';
  stepBtn.className = 'sc-btn sc-btn-primary';
  stepBtn.textContent = appState.viz.wireStep < steps.length - 1 ? 'Step Next Read →' : 'Reset Cursor ↺';
  stepBtn.addEventListener('click', () => {
    appState.viz.wireTrunc = false;
    appState.viz.wireStep = (appState.viz.wireStep + 1) % steps.length;
    renderStage();
  });

  const truncBtn = document.createElement('button');
  truncBtn.type = 'button';
  truncBtn.className = 'sc-btn';
  truncBtn.textContent = 'Test Truncated u32 Read';
  truncBtn.addEventListener('click', () => {
    appState.viz.wireTrunc = true;
    renderStage();
  });

  const stat = document.createElement('span');
  stat.className = 'sc-viz-stat';
  stat.textContent = appState.viz.wireTrunc
    ? 'cbs_get_u32be() on len=3 → returns false cleanly (0 bytes consumed, zero OOB read!)'
    : cur.msg;
  ctrls.append(stepBtn, truncBtn, stat);
  wrap.appendChild(ctrls);

  const grid = document.createElement('div');
  grid.className = 'sc-byte-grid';
  bytes.forEach((hex, idx) => {
    const cell = document.createElement('div');
    const cls = idx < cur.off ? 'is-read' : (idx === cur.off ? 'is-cur is-field-c' : 'is-field-a');
    cell.className = `sc-byte ${cls}`;
    cell.textContent = `0x${hex}`;
    grid.appendChild(cell);
  });
  wrap.appendChild(grid);
  return wrap;
}

function buildSpscViz() {
  const wrap = document.createElement('div');
  wrap.className = 'sc-card';

  const h3 = document.createElement('h3');
  h3.textContent = 'Interactive Visualizer · Lock-Free SPSC Ring & Cache-Line Isolation';
  wrap.appendChild(h3);

  const v = appState.viz;
  const ctrls = document.createElement('div');
  ctrls.className = 'sc-viz-controls';

  const pushBtn = document.createElement('button');
  pushBtn.type = 'button';
  pushBtn.className = 'sc-btn sc-btn-primary';
  pushBtn.textContent = 'Producer Push (release)';
  pushBtn.addEventListener('click', () => {
    if (v.ringHead - v.ringTail < 8) {
      v.ringData[v.ringHead & 7] = v.ringNextVal++;
      v.ringHead++;
    }
    renderStage();
  });

  const popBtn = document.createElement('button');
  popBtn.type = 'button';
  popBtn.className = 'sc-btn';
  popBtn.textContent = 'Consumer Pop (acquire)';
  popBtn.addEventListener('click', () => {
    if (v.ringTail < v.ringHead) {
      v.ringData[v.ringTail & 7] = null;
      v.ringTail++;
    }
    renderStage();
  });

  const padBtn = document.createElement('button');
  padBtn.type = 'button';
  padBtn.className = 'sc-btn';
  padBtn.textContent = v.ringPadded ? 'Remove alignas(64)' : 'Enable alignas(64)';
  padBtn.addEventListener('click', () => {
    v.ringPadded = !v.ringPadded;
    renderStage();
  });

  const stat = document.createElement('span');
  stat.className = 'sc-viz-stat';
  stat.textContent = `head=${v.ringHead} (slot ${v.ringHead & 7}) · tail=${v.ringTail} (slot ${v.ringTail & 7}) · count=${v.ringHead - v.ringTail}/8`;
  ctrls.append(pushBtn, popBtn, padBtn, stat);
  wrap.appendChild(ctrls);

  const grid = document.createElement('div');
  grid.className = 'sc-ring-grid';
  for (let i = 0; i < 8; i++) {
    const slot = document.createElement('div');
    const filled = v.ringData[i] !== null;
    slot.className = 'sc-slot'
      + (filled ? ' is-filled' : '')
      + ((v.ringHead & 7) === i ? ' is-head' : '')
      + ((v.ringTail & 7) === i ? ' is-tail' : '');
    slot.textContent = filled ? `#${v.ringData[i]}` : `[${i}]`;
    grid.appendChild(slot);
  }
  wrap.appendChild(grid);

  const note = document.createElement('div');
  note.className = 'sc-cache-note ' + (v.ringPadded ? 'is-good' : 'is-bad');
  note.textContent = v.ringPadded
    ? '✓ alignas(64) ON: Producer head (Line 0) and Consumer tail (Line 1) live on separate 64-byte cache lines — zero false sharing.'
    : '⚠ alignas(64) OFF: head and tail share Line 0 — every Producer store invalidates the Consumer core’s L1 cache line!';
  wrap.appendChild(note);
  return wrap;
}

function renderStage() {
  const stage = document.getElementById('sc-stage');
  if (!stage) return;
  stage.innerHTML = '';

  const node = PILOT_NODES.find((n) => n.id === appState.activeNodeId) || PILOT_NODES[0];

  // 1. Overview & Upstream Excerpt
  const intro = document.createElement('div');
  intro.className = 'sc-card';
  const h3 = document.createElement('h3');
  h3.textContent = `${node.num} · ${node.title}`;
  const bridge = document.createElement('div');
  bridge.className = 'sc-bridge';
  bridge.textContent = node.bridge;
  const exTitle = document.createElement('div');
  exTitle.className = 'sc-meta';
  exTitle.textContent = node.excerptTitle;
  const pre = document.createElement('pre');
  pre.className = 'sc-code';
  pre.textContent = node.excerpt;
  intro.append(h3, bridge, exTitle, pre);
  stage.appendChild(intro);

  // 2. Interactive Visualizer
  if (node.vizType === 'padding') stage.appendChild(buildPaddingViz());
  else if (node.vizType === 'wire') stage.appendChild(buildWireViz());
  else if (node.vizType === 'spsc') stage.appendChild(buildSpscViz());

  // 3. GetCracked-Style Dissection Challenges
  const qCard = document.createElement('div');
  qCard.className = 'sc-card';
  const qh = document.createElement('h3');
  qh.textContent = `Code Dissections (${nodeQCount(node)}/${node.questions.length} solved)`;
  qCard.appendChild(qh);

  const qList = document.createElement('div');
  qList.className = 'sc-quiz-list';
  node.questions.forEach((q, qi) => {
    const key = `${node.id}:${q.id}`;
    const solved = !!appState.solvedQ[key];
    const pickedIdx = appState.picked[key];

    const qEl = document.createElement('div');
    qEl.className = 'sc-q' + (solved ? ' is-done' : '');

    const head = document.createElement('div');
    head.className = 'sc-q-head';
    const pSpan = document.createElement('span');
    pSpan.textContent = `Q${qi + 1}. ${q.prompt}`;
    const bSpan = document.createElement('span');
    bSpan.textContent = solved ? '✓ SOLVED' : 'UNSOLVED';
    head.append(pSpan, bSpan);
    qEl.appendChild(head);

    const code = document.createElement('pre');
    code.className = 'sc-code';
    code.textContent = q.code;
    qEl.appendChild(code);

    const opts = document.createElement('div');
    opts.className = 'sc-opts';
    q.options.forEach((optText, oi) => {
      const ob = document.createElement('button');
      ob.type = 'button';
      ob.className = 'sc-opt';
      if (solved && oi === q.answer) ob.classList.add('is-right');
      else if (pickedIdx === oi && oi !== q.answer) ob.classList.add('is-wrong');
      ob.textContent = optText;
      ob.addEventListener('click', () => {
        appState.picked[key] = oi;
        if (oi === q.answer) {
          const isNewQ = !appState.solvedQ[key];
          appState.solvedQ[key] = true;
          saveLocal();
          if (isNewQ) {
            earnSharedBytes(25, 'systems_c', { idempotencyKey: `systems_c:${key}`, clear: true, label: `Systems C ${node.id} (${q.id})` });
          }
          if (nodeQCount(node) === node.questions.length) {
            syncNodeSolved(node);
          }
          const totalQ = Object.values(appState.solvedQ).filter(Boolean).length;
          const totalNodes = Object.values(appState.solvedNodes).filter(Boolean).length;
          reportCloudGameResult({
            gameId: 'systems_c',
            boardKey: 'nodes',
            score: totalQ * 100 + totalNodes * 250,
            level: totalNodes + 1,
            completed: totalNodes >= PILOT_NODES.length,
            meta: { node: node.id, solvedQ: totalQ, solvedNodes: totalNodes },
          });
        }
        renderAll();
      });
      opts.appendChild(ob);
    });
    qEl.appendChild(opts);

    if (solved || pickedIdx !== undefined) {
      const exp = document.createElement('div');
      exp.className = 'sc-explain';
      exp.textContent = solved
        ? `✓ ${q.explain}`
        : '✗ Not quite — re-read the C11/hardware rule carefully and try another option.';
      qEl.appendChild(exp);
    }
    qList.appendChild(qEl);
  });
  qCard.appendChild(qList);
  stage.appendChild(qCard);

  // 4. Native Linux C11 Companion Lab Card
  const lab = document.createElement('div');
  lab.className = 'sc-lab-box';
  const lh = document.createElement('h3');
  lh.textContent = `🛠️ Companion Terminal Lab · ${node.labDir}`;
  const ld = document.createElement('div');
  ld.textContent = node.labDesc;
  const lc = document.createElement('pre');
  lc.className = 'sc-code';
  lc.textContent = `${node.labCmd}\n# Reference solution: make test-solution\n# Inspect -O2 assembly: make asm`;
  lab.append(lh, ld, lc);
  stage.appendChild(lab);
}

function renderAll() {
  renderTree();
  renderStage();
}

loadLocal();
document.addEventListener('DOMContentLoaded', () => {
  renderAll();
  syncCloudLoad();
});
