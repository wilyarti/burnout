// BURNOUT: Interactive Command Reference filter & catalog (strict CSP, zero innerHTML).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

const COMMANDS = [
  // --- Data & Arithmetic ---
  {
    name: 'li',
    cat: 'math',
    catLabel: 'Data & Math',
    syntax: 'li rd, imm   (ARM64: mov rd, #imm)',
    where: 'Drone Tier 1 · Memory Tree Starter (Ch 0) · Course Ch 0+',
    desc: 'Load an immediate integer (or direction constant NORTH=0, EAST=1, SOUTH=2, WEST=3, or hex 0x.. / binary 0b..) into register rd. Pseudo-op for addi rd, x0, imm.',
    example: 'li t0, EAST       # t0 = 1\nli a0, 0xA5       # a0 = 165 (0b10100101)',
  },
  {
    name: 'mv',
    cat: 'math',
    catLabel: 'Data & Math',
    syntax: 'mv rd, rs1   (ARM64: mov rd, rs1)',
    where: 'Drone / Memory Tree / Course (pseudo-op: addi rd, rs1, 0)',
    desc: 'Copy the value from register rs1 into register rd without modifying rs1.',
    example: 'mv t1, a0         # t1 = a0',
  },
  {
    name: 'nop',
    cat: 'math',
    catLabel: 'Data & Math',
    syntax: 'nop          (pseudo-op: addi x0, x0, 0)',
    where: 'All modes',
    desc: 'Do nothing for 1 tick/cycle. Useful for timing padding or holding a slot.',
    example: 'nop               # wait 1 cycle',
  },
  {
    name: 'addi',
    cat: 'math',
    catLabel: 'Data & Math',
    syntax: 'addi rd, rs1, imm   (ARM64: add/sub rd, rs1, #imm)',
    where: 'Drone Tier 5 · Memory Tree Starter (Ch 0) · Course Ch 0+',
    desc: 'Add signed immediate imm to register rs1 and store in rd. Use negative imm to subtract (e.g. addi t0, t0, -1).',
    example: 'addi t0, t0, 1    # loop counter++\naddi t1, t1, -1   # countdown--',
  },
  {
    name: 'add',
    cat: 'math',
    catLabel: 'Data & Math',
    syntax: 'add rd, rs1, rs2    (ARM64: add rd, rs1, rs2)',
    where: 'Drone Tier 5 · Memory Tree Unlock "xor / add" (Ch 2) · Course Ch 0+',
    desc: 'Add registers rs1 and rs2 (32-bit wrap-around) and store the sum in rd.',
    example: 'add t2, t0, t1    # t2 = t0 + t1\nadd a0, a0, a0    # double a0',
  },
  {
    name: 'sub',
    cat: 'math',
    catLabel: 'Data & Math',
    syntax: 'sub rd, rs1, rs2    (ARM64: sub rd, rs1, rs2)',
    where: 'Drone Tier 5 · Memory Tree Unlock "xor / add" · Course Ch 1+',
    desc: 'Subtract rs2 from rs1 (rd = rs1 - rs2). Great for computing deltas or negating via sub rd, x0, rs2.',
    example: 'sub t2, t0, t1    # t2 = t0 - t1\nsub a0, x0, a0    # a0 = -a0',
  },
  // --- Bitwise & Shifts ---
  {
    name: 'xori',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'xori rd, rs1, imm',
    where: 'Memory Tree Starter (Ch 0) · Course Ch 4+',
    desc: 'Bitwise XOR with immediate mask. Every 1 bit in imm FLIPS the corresponding bit in rs1; every 0 bit leaves it unchanged.',
    example: 'xori a0, a0, 1    # flip bit 0 (Single Bit region)\nxori a0, a0, 0xFF # invert low 8 bits',
  },
  {
    name: 'xor',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'xor rd, rs1, rs2    (ARM64: eor rd, rs1, rs2)',
    where: 'Drone Tier 8 · Memory Tree Unlock "xor / add" · Course Ch 4+',
    desc: 'Bitwise XOR of two registers. Essential for computing a fault syndrome (bad ^ good) and rebuilding lost words from RAID parity.',
    example: 'xor t2, a0, a1    # syndrome = BAD ^ GOOD\nxor a0, a0, t2    # fix all flipped bits in 1 step',
  },
  {
    name: 'andi',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'andi rd, rs1, imm   (ARM64: and rd, rs1, #imm)',
    where: 'Drone Tier 7 · Memory Tree Unlock "andi / and" (50 B, Ch 4) · Course Ch 4+',
    desc: 'Bitwise AND with immediate mask. Keeps bits where imm has 1, CLEARS bits to 0 where imm has 0. Also performs fast modulo by powers of 2 (e.g. andi t0, t0, 7 -> mod 8).',
    example: 'andi a0, a0, 5    # 0b1111 & 0b0101 -> 0b0101 (clear stuck-at-1)\nandi t1, t0, 7    # wrap ring index 0..7',
  },
  {
    name: 'and',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'and rd, rs1, rs2    (ARM64: and rd, rs1, rs2)',
    where: 'Memory Tree Unlock "andi / and" (Ch 4) · Course Ch 4+',
    desc: 'Bitwise AND of two registers (rd = rs1 & rs2). Useful when the bitmask is computed dynamically in a register.',
    example: 'and a0, a0, t1    # mask a0 with register t1',
  },
  {
    name: 'ori',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'ori rd, rs1, imm',
    where: 'Memory Tree Unlock "ori / or" (140 B, Ch 4) · Course Ch 4+',
    desc: 'Bitwise OR with immediate mask. Forces bits to 1 wherever imm has a 1 bit (fixes stuck-at-0 faults).',
    example: 'ori a0, a0, 0xA5  # 0b00000000 | 0b10100101 -> 0b10100101',
  },
  {
    name: 'or',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'or rd, rs1, rs2     (ARM64: orr rd, rs1, rs2)',
    where: 'Drone Tier 8 · Memory Tree Unlock "ori / or" · Course Ch 4+',
    desc: 'Bitwise OR of two registers (rd = rs1 | rs2). Combines bitfields or applies a dynamic set-mask.',
    example: 'or a0, a0, t1     # set bits from t1 into a0',
  },
  {
    name: 'slli',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'slli rd, rs1, shamt (ARM64: lsl rd, rs1, #shamt)',
    where: 'Drone Tier 7 · Memory Tree Unlock "srli / slli" (360 B, Ch 4) · Course Ch 4+',
    desc: 'Shift bits LEFT by shamt positions, filling low bits with 0. Shifting left by k multiplies by 2^k.',
    example: 'slli t1, t0, 1    # t1 = t0 * 2\nslli t2, t0, 2    # t2 = t0 * 4',
  },
  {
    name: 'srli',
    cat: 'bits',
    catLabel: 'Bitwise & Shifts',
    syntax: 'srli rd, rs1, shamt (ARM64: lsr rd, rs1, #shamt)',
    where: 'Drone Tier 7 · Memory Tree Unlock "srli / slli" (360 B, Ch 4) · Course Ch 4+',
    desc: 'Logical shift RIGHT by shamt positions, filling high bits with 0. Re-aligns shifted words or extracts high bitfields.',
    example: 'srli a0, a0, 2    # align word shifted left by 2\nsrli t0, a0, 5    # extract upper bits',
  },
  // --- Control Flow & Loops ---
  {
    name: 'j',
    cat: 'flow',
    catLabel: 'Control Flow & Loops',
    syntax: 'j label   or   j offset   (ARM64: b label)',
    where: 'Drone Tier 2 · Memory Tree (jal x0, off) · Course Ch 2+',
    desc: 'Unconditional jump. In the text editor use a label like "j loop"; in block mode offset is in bytes (-4 per line up, +4 per line down).',
    example: 'li t0, EAST\nloop:\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)\nj loop            # jumps back to REPAIR, NOT li!',
  },
  {
    name: 'beq',
    cat: 'flow',
    catLabel: 'Control Flow & Loops',
    syntax: 'beq rs1, rs2, label/offset   (ARM64: b.eq after cmp)',
    where: 'Drone Tier 4 · Memory Tree Unlock "bne / blt" (900 B, Ch 2) · Course Ch 2+',
    desc: 'Branch if Equal: if rs1 == rs2, jump to target; otherwise continue to the next line. Perfect for skipping empty/repaired cells or holes.',
    example: 'lw t1, SENSE(gp)\nbeq t1, x0, do_fix # if cell is dead (0), jump to do_fix',
  },
  {
    name: 'bne',
    cat: 'flow',
    catLabel: 'Control Flow & Loops',
    syntax: 'bne rs1, rs2, label/offset   (ARM64: b.ne / cbnz)',
    where: 'Drone Tier 4 · Memory Tree Unlock "bne / blt" (900 B, Ch 2) · Course Ch 2+',
    desc: 'Branch if Not Equal: if rs1 != rs2, jump to target. The workhorse of countdown and row-sweep loops.',
    example: 'loop:\naddi t0, t0, -1\nbne t0, x0, loop  # repeat while t0 != 0',
  },
  {
    name: 'blt',
    cat: 'flow',
    catLabel: 'Control Flow & Loops',
    syntax: 'blt rs1, rs2, label/offset   (ARM64: b.lt)',
    where: 'Drone Tier 5 · Memory Tree Unlock "bne / blt" (900 B, Ch 2) · Course Ch 2+',
    desc: 'Branch if Less Than (signed): if rs1 < rs2, jump to target. Standard for counted "for (i = 0; i < N; i++)" loops and negative checks (blt t1, x0, skip_short).',
    example: 'li t0, 0\nlw t3, ROWS(gp)\nloop:\n  # ... repair row t0 ...\n  addi t0, t0, 1\n  blt t0, t3, loop # while t0 < ROWS',
  },
  {
    name: 'bge',
    cat: 'flow',
    catLabel: 'Control Flow & Loops',
    syntax: 'bge rs1, rs2, label/offset   (ARM64: b.ge)',
    where: 'Drone Tier 5 · Memory Tree Unlock "bne / blt" (900 B, Ch 2) · Course Ch 2+',
    desc: 'Branch if Greater Than or Equal (signed): if rs1 >= rs2, jump to target. Great for bounds checks and max/clamp logic.',
    example: 'bge t0, t1, keep_t0 # if t0 >= t1, keep t0',
  },
  // --- Memory & MMIO ---
  {
    name: 'sw',
    cat: 'mem',
    catLabel: 'Memory & MMIO',
    syntax: 'sw rs2, SLOT(gp)   (ARM64: str rs2, [x28, #SLOT])',
    where: 'Drone Tier 0 (REPAIR) / Tier 1 (MOVE) · Memory Tree Unlock "lw / sw" · Course Ch 5+',
    desc: 'Store Word into a memory-mapped hardware register (MMIO) or scratchpad RAM. Note operand order: the value register rs2 comes FIRST, base address (gp) comes SECOND.',
    example: 'sw x0, REPAIR(gp) # repair DRAM cell under drone\nsw t0, MOVE(gp)   # move drone in direction t0\nsw a0, BAD(gp)    # (Memory Tree) write repaired word',
  },
  {
    name: 'lw',
    cat: 'mem',
    catLabel: 'Memory & MMIO',
    syntax: 'lw rd, SLOT(gp)    (ARM64: ldr rd, [x28, #SLOT])',
    where: 'Drone Tier 3 (SENSE) / Tier 5+ (all slots) · Memory Tree Unlock "lw / sw" · Course Ch 5+',
    desc: 'Load Word from an MMIO sensor or RAM into register rd.',
    example: 'lw t1, SENSE(gp)  # 1=alive, 0=dead, -1=short\nlw a0, BAD(gp)    # (Memory Tree) read faulty row\nlw t3, ROWS(gp)   # (Memory Tree) read row count',
  },
  // --- Functions & Bus ROM ---
  {
    name: 'jal',
    cat: 'call',
    catLabel: 'Functions & Bus ROM',
    syntax: 'jal ra, target     (ARM64: bl target)',
    where: 'Drone Tier 6+ / Bus ROMs · Memory Tree Unlock "jal / ret" · Course Ch 5+',
    desc: 'Jump And Link: saves return address (PC + 4) into ra and jumps to a subroutine or hardware Bus ROM driver (drill_init, scanner_read, beacon_tx, has_moved).',
    example: 'jal ra, drill_init   # run I2C bus init ONCE before loop!\nloop:\n  sw x0, REPAIR(gp)\n  j loop',
  },
  {
    name: 'jalr / ret',
    cat: 'call',
    catLabel: 'Functions & Bus ROM',
    syntax: 'ret   (alias for jalr x0, 0(ra) · ARM64: ret)',
    where: 'Drone Tier 9 · Memory Tree Unlock "jal / ret" · Course Ch 5+',
    desc: 'Return from a subroutine by jumping to the address stored in ra.',
    example: 'ret               # return to caller after jal ra, ...',
  },
  // --- ARM64 Super-Ops ---
  {
    name: 'str (post-index)',
    cat: 'arm64',
    catLabel: 'ARM64 Extensions',
    syntax: 'str xzr, [x28, #REPAIR], #dir',
    where: 'ARM64 Mode (unlock ARM64 architecture in Refresh)',
    desc: 'Fused repair + move in a single tick: repairs the current cell and immediately steps in direction #dir (EAST=1, etc.).',
    example: 'str xzr, [x28, #REPAIR], #EAST',
  },
  {
    name: 'stp',
    cat: 'arm64',
    catLabel: 'ARM64 Extensions',
    syntax: 'stp x0, x1, [x28, #REPAIR]',
    where: 'ARM64 Mode Tier 3+',
    desc: 'Store Pair burst repair: repairs two adjacent cells in one tick.',
    example: 'stp x0, x1, [x28, #REPAIR]',
  },
  {
    name: 'st1 (NEON)',
    cat: 'arm64',
    catLabel: 'ARM64 Extensions',
    syntax: 'st1 {v0.4s}, [x28, #REPAIR]',
    where: 'ARM64 Mode Tier 6+',
    desc: 'SIMD NEON 4-cell row sweep in a single instruction.',
    example: 'st1 {v0.4s}, [x28, #REPAIR]',
  },
  // --- Course Extras ---
  {
    name: 'lui / auipc / srai / slt',
    cat: 'course',
    catLabel: 'Course (Ch 3–9)',
    syntax: 'lui rd, imm · srai rd, rs1, sh · slt rd, rs1, rs2',
    where: 'Interactive Course (index.html Ch 3–9)',
    desc: 'Additional RV32I instructions taught in the full course: lui builds 32-bit constants, srai performs arithmetic (sign-preserving) right shift, slt sets rd = 1 if rs1 < rs2 else 0, plus SIMD (vadd/vmac) in Ch 6 and CSR/mret interrupts in Ch 8–9.',
    example: 'srai x2, x1, 31   # all 1s if negative, 0 otherwise\nslt  x3, x1, x2   # x3 = (x1 < x2) ? 1 : 0',
  },
];

const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

let activeCat = 'all';

function renderCommands() {
  const grid = document.getElementById('doc-cmd-grid');
  const count = document.getElementById('doc-cmd-count');
  const qEl = document.getElementById('doc-search');
  if (!grid) return;
  const q = (qEl ? qEl.value : '').trim().toLowerCase();

  const filtered = COMMANDS.filter((c) => {
    if (activeCat !== 'all' && c.cat !== activeCat) return false;
    if (!q) return true;
    const hay = `${c.name} ${c.catLabel} ${c.syntax} ${c.where} ${c.desc} ${c.example}`.toLowerCase();
    return hay.includes(q);
  });

  grid.replaceChildren();
  if (count) {
    count.textContent = `Showing ${filtered.length} of ${COMMANDS.length} documented instructions`;
  }

  if (!filtered.length) {
    grid.append(h('p', 'doc-lead', 'No commands matched your filter. Try searching "loop", "andi", "REPAIR", or "branch".'));
    return;
  }

  for (const c of filtered) {
    const card = h('article', 'doc-cmd');
    const head = h('div', 'doc-cmd-head');
    head.append(h('span', 'doc-cmd-name mono', c.name), h('span', 'doc-badge', c.catLabel));
    card.append(
      head,
      h('div', 'doc-cmd-syn mono', c.syntax),
      h('p', 'doc-cmd-desc', c.desc),
      h('div', 'doc-cmd-meta', `Unlocked: ${c.where}`),
      h('pre', 'doc-cmd-ex mono', c.example)
    );
    grid.append(card);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const qEl = document.getElementById('doc-search');
  if (qEl) qEl.addEventListener('input', renderCommands);

  const chips = document.querySelectorAll('.doc-chip[data-cat]');
  chips.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.cat || 'all';
      chips.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderCommands();
    });
  });

  renderCommands();
});
