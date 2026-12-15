/* BURNOUT: Single-source Module Data Sheets & 20-Tier Economy Table (Issue #60).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#include "modules.h"

/* Target minutes T_k = scale * (1 + ln(k)) so sum_{k=1..20} T_k = 600.0 min (10.0 h)
 * and earning time (40%) sums to 240.0 min (4.0 h). */
static const double k_target_min[MOD_COUNT] = {
     9.63, 16.30, 20.20, 22.97, 25.12,
    26.87, 28.36, 29.64, 30.78, 31.79,
    32.71, 33.54, 34.31, 35.03, 35.69,
    36.31, 36.90, 37.45, 37.97, 38.46
};

static const ModSheet k_mods[MOD_COUNT] = {
    {
        1, "mine", "MINE Core & 2-Cell Bed", "sw x0, MINE(gp)", "MMIO",
        0, "", "", "",
        "Triggers the mining laser on the DRAM cell directly beneath the drone. Each valid hit refreshes the cell capacitor and generates baseline power.",
        2, {
            {0x04, "MINE", "W", "bit0", "Write any value to pulse mining laser"},
            {0x08, "SENSE", "R", "bits 1:0", "Cell charge status (1=lit, 0=dead, -1=dud)"}
        },
        "STATUS: bit0 READY, bit1 ACTIVE",
        "1-cycle strobe. Writing MINE on an already-fresh cell wastes 1 cycle.",
        "MMIO base 0x10000000 via gp (x3). Laser capacitor recharges in 1 clock cycle.",
        "mine_here() -> a0 = yield",
        "jal ra, mine_here\n# a0 holds harvested power",
        "mine_here:\n  sw x0, MINE(gp)\n  lw a0, SENSE(gp)\n  ret",
        "VCC,GND,MINE_EN,CLK,CELL_RDY,LASER_OUT",
        "CLK:01010101;MINE:00110000;LASER:00011000;RDY:11001111",
        2, 1, 6, 1.0
    },
    {
        2, "move", "Stepper Drive (MOVE + li)", "li t0, DIR; sw t0, MOVE(gp)", "MMIO",
        0, "", "", "",
        "Drives the drone one cell North (0), East (1), South (2), or West (3) across the 4-cell bed. Pair with li to steer across multiple cells.",
        2, {
            {0x00, "MOVE", "W", "bits 1:0", "Step direction: 0=N, 1=E, 2=S, 3=W"},
            {0x10, "POSX", "R", "bits 2:0", "Current drone X column (0..7)"}
        },
        "STATUS: bit0 STEP_OK, bit1 WRAP",
        "Steps 1 cell per clock. Edges wrap modulo field width/height.",
        "Two-phase stepper bridge mapped at gp+0x00. Direction latched on rising CLK.",
        "step_dir(a0 = dir) -> a0 = posx",
        "li a0, 1\njal ra, step_dir",
        "step_dir:\n  sw a0, MOVE(gp)\n  lw a0, POSX(gp)\n  ret",
        "VCC,GND,DIR0,DIR1,STEP_CLK,POSX_OUT",
        "CLK:01010101;DIR:00111100;STEP:00100100;POSX:00011111",
        4, 1, 8, 3.6
    },
    {
        3, "loop", "Jump Controller (j forever)", "j offset", "CORE",
        1, "Straight-Line Fade",
        "Cells fade before a straight-line program can finish and restart from line 0.",
        "Append j -N to loop tightly over the bed before cell TTL expires.",
        "Unconditional PC-relative jump lets a tiny 3-line loop refresh every cell continuously without ever running out of code lines.",
        1, {
            {0x0C, "TICKS", "R/W", "bits 7:0", "Remaining cell TTL ticks before fade"}
        },
        "STATUS: bit0 LOOP_LOCK, bit1 FADE_WARN",
        "Zero-bubble branch on RV32I single-cycle core; 1 cycle per jump.",
        "J-type encoding (opcode 0x6F): 20-bit signed byte offset, bit 0 implicit 0.",
        "refresh_loop(a0 = dir) -> (loops)",
        "li a0, 1\nj refresh_loop",
        "refresh_loop:\n  sw x0, MINE(gp)\n  sw a0, MOVE(gp)\n  j -8",
        "PC_IN,IMM20,ADD_PC,PC_OUT,TTL_OK,CLK",
        "CLK:01010101;PC:00110011;JMP:00010001;TTL:11111111",
        4, 1, 10, 18.0
    },
    {
        4, "bed4x4", "4x4 DRAM Array", "2D snake sweep", "MMIO",
        0, "", "", "",
        "Expands the memory bed to 16 cells (4x4). Unlocks 2D North/South/East/West traversal for 4x higher cell density.",
        2, {
            {0x00, "MOVE", "W", "bits 1:0", "2D step direction (N/E/S/W)"},
            {0x14, "ROWMASK", "R", "bits 7:0", "Bitmask of lit cells in current row"}
        },
        "STATUS: bit0 ROW_LIT, bit1 ARRAY_RDY",
        "16 capacitors arranged in 4 rows x 4 columns; all lit cells pay every tick.",
        "Row-major addressing idx = y*4 + x. Refresh window tightens as cell count grows.",
        "sweep_row(a0 = dir) -> a0 = rowmask",
        "li a0, 1\njal ra, sweep_row",
        "sweep_row:\n  sw x0, MINE(gp)\n  sw a0, MOVE(gp)\n  lw a0, ROWMASK(gp)\n  ret",
        "ROW0,ROW1,COL0,COL1,SENSE_AMP,VREF",
        "CLK:01010101;ROW:00001111;COL:01010101;LIT:00111111",
        4, 4, 14, 65.0
    },
    {
        5, "counted", "Loop Counter (addi + bne)", "addi t0, t0, -1; bne t0, x0, loop", "CORE",
        1, "Edge Off-By-One",
        "Robot drives past the row boundary because the counter starts 1 too high.",
        "Initialize counter to width (4) and decrement with addi t0, t0, -1 before bne.",
        "Counted loops turn a 4x4 sweep into 6 compact lines instead of unrolling 16 moves, freeing the line cap for smarter logic.",
        1, {
            {0x10, "POSX", "R", "bits 2:0", "Drone X coordinate; compare to detect edge"}
        },
        "STATUS: bit0 ZERO, bit1 EDGE_HIT",
        "1 cycle for addi, 1 cycle for bne (taken or not taken).",
        "B-type branch (opcode 0x63, funct3 001): compares rs1 != rs2, 12-bit signed offset.",
        "step_n(a0 = dir, a1 = count) -> a0 = 0",
        "li a0, 1\nli a1, 4\njal ra, step_n",
        "step_n:\n  sw x0, MINE(gp)\n  sw a0, MOVE(gp)\n  addi a1, a1, -1\n  bne a1, x0, -12\n  ret",
        "RS1,RS2,CMP_NE,ALU_ADD,BR_TAKEN,CLK",
        "CLK:01010101;CNT:11101000;BNE:11111100;EDGE:00000010",
        4, 4, 16, 180.0
    },
    {
        6, "sense", "Ore Sensor (SENSE + beq)", "lw t0, SENSE(gp); beq t0, x0, skip", "MMIO",
        1, "Dud Ore Waste",
        "Dud cells drain power and waste MINE cycles when mined blindly.",
        "Read SENSE(gp) and branch with beq/blt to skip duds before mining.",
        "Reads cell state before firing the laser. Skipping duds and already-fresh cells keeps power yield high.",
        2, {
            {0x08, "SENSE", "R", "bits 1:0", "1=alive, 0=dead, -1=dud"},
            {0x18, "ORE", "R", "bits 2:0", "Ore class 0..6 at drone position"}
        },
        "STATUS: bit0 VALID, bit1 DUD_FLAG",
        "Non-destructive 1-cycle read; zero power cost.",
        "SENSE returns sign-extended 32-bit int (-1 = 0xFFFFFFFF for ORE_DUD).",
        "safe_mine() -> a0 = mined",
        "jal ra, safe_mine\n# a0 = 1 if mined, 0 if skipped",
        "safe_mine:\n  lw t0, SENSE(gp)\n  blt t0, x0, 12\n  sw x0, MINE(gp)\n  li a0, 1\n  ret\n  li a0, 0\n  ret",
        "SENS_IN,DUD_DET,ORE0,ORE1,ORE2,RDY",
        "CLK:01010101;SENSE:00111100;DUD:00001100;MINE:00110000",
        4, 4, 18, 2800.0
    },
    {
        7, "drill", "I2C Heavy Drill (STATUS.BUSY)", "jal ra, drill_fire", "I2C",
        1, "Drill Bit Jam",
        "The I2C drill jams mid-bore; firing without polling STATUS.BUSY drops yield by 50%.",
        "Poll STATUS bit 1 (BUSY) in a bounded retry loop before issuing the next bore.",
        "Two-wire I2C heavy drill bores Tough ore in a single pass and doubles deep-vein yield when driven cleanly over SDA/SCL.",
        4, {
            {0x20, "GPIO", "R/W", "bits 1:0", "bit0=SDA, bit1=SCL open-drain"},
            {0x20, "STATUS", "R", "bits 3:0", "bit0 READY, bit1 BUSY, bit2 ERR, bit3 IRQ"},
            {0x04, "DRILL_CMD", "W", "bits 7:0", "0x50=bore, 0x01=reset"},
            {0x1C, "DRILL_PWR", "W", "bits 3:0", "Torque level 1..15"}
        },
        "STATUS: bit0 READY, bit1 BUSY, bit2 ERR, bit3 IRQ",
        "Open-drain SDA/SCL with 4.7k pull-ups; START = SDA falls while SCL high.",
        "7-bit I2C address 0x42. ACK pulled low on 9th clock. Timeout after 8 retries.",
        "drill_fire(a0 = power) -> a0 = status",
        "li a0, 8\njal ra, drill_fire\n# a0 = 0 on OK",
        "drill_fire:\n  lw t0, GPIO(gp)\n  andi t0, t0, 2\n  bne t0, x0, -8\n  sw a0, MINE(gp)\n  li a0, 0\n  ret",
        "VCC,GND,SDA,SCL,BUSY_N,IRQ_N",
        "SCL:01010101;SDA:10110011;BUSY:00111000;READY:11000111",
        4, 4, 22, 10500.0
    },
    {
        8, "rowmask", "Row-Mask Bit Engine", "xori t0, t0, -1; andi", "MMIO",
        1, "Inverted Row Sensor",
        "The ROWMASK register reports active-low inverted bits, causing the drone to skip dead cells.",
        "Flip the mask with xori t0, t0, -1 before testing bits with andi/srli.",
        "Reads all 8 cells of the current row in a single cycle as an 8-bit bitmask so your loop skips already-fresh cells.",
        2, {
            {0x14, "ROWMASK", "R", "bits 7:0", "1 bit per column (bit i = col i)"},
            {0x10, "POSX", "R", "bits 2:0", "Shift amount to isolate current cell"}
        },
        "STATUS: bit0 INVERTED, bit1 ROW_FULL",
        "Combinational 8-bit readout; settles within 1 clock cycle.",
        "Use xori rd, rs1, -1 (bitwise NOT) to repair active-low sensor polarity.",
        "row_needs_mine(a0 = col) -> a0 = 0/1",
        "lw a0, POSX(gp)\njal ra, row_needs_mine",
        "row_needs_mine:\n  lw t0, ROWMASK(gp)\n  xori t0, t0, -1\n  srl t0, t0, a0\n  andi a0, t0, 1\n  ret",
        "D0,D1,D2,D3,INV_POL,MASK_OUT",
        "CLK:01010101;RAW:11001010;XOR:00110101;HIT:00100010",
        4, 4, 24, 38000.0
    },
    {
        9, "bed8x8", "8x8 Wrap Grid & Macros", "nested loops + macros", "MMIO",
        0, "", "", "",
        "Unlocks the full 64-cell (8x8) DRAM bed and Library Macros. Nested row/column loops plus reusable macros keep code compact.",
        2, {
            {0x00, "MOVE", "W", "bits 1:0", "Wraps mod 8 on both axes"},
            {0x2C, "BANK", "R/W", "bit0", "Active 8x8 DRAM bank (0 or 1)"}
        },
        "STATUS: bit0 WRAP_X, bit1 WRAP_Y",
        "64 cells total; macro expansion is zero-cycle overhead at runtime.",
        "Macros expand inline at assemble time (max depth 4); each expanded op counts toward line cap.",
        "macro sweep_col(dir) -> inline",
        "# Expand sweep_col macro\nsweep_col(1)",
        "macro sweep_col:\n  sw x0, MINE(gp)\n  sw a0, MOVE(gp)",
        "A0..A2,A3..A5,BANK_SEL,WRAP_EN,CLK,RDY",
        "CLK:01010101;X_CNT:01010101;Y_CNT:00001111;WRAP:00010001",
        8, 8, 28, 52000.0
    },
    {
        10, "display", "SPI Framebuffer Display", "SPI MOSI/SCLK bit-order", "SPI",
        1, "Garbled Bit Order",
        "Display shifts LSB-first while the framebuffer expects MSB-first, scrambling telemetry.",
        "Reverse bit shift direction (slli/srli MSB-first) before toggling SCLK.",
        "3-wire SPI framebuffer paints live vein heatmaps onto the console, unlocking surge-row visibility and 3x targeted harvest.",
        3, {
            {0x24, "SPI", "R/W", "bits 2:0", "bit0=CS, bit1=SCLK, bit2=MOSI"},
            {0x24, "SPI_MISO", "R", "bit0", "Sampled MISO line on rising SCLK"},
            {0x1C, "FB_VAL", "R", "bits 7:0", "8-bit pixel intensity byte"}
        },
        "STATUS: bit0 CS_ACT, bit1 TX_DONE, bit2 BIT_ORD_ERR",
        "SPI Mode 0 (CPOL=0, CPHA=0). Pull CS low, shift 8 bits MSB-first, release CS.",
        "Clocking MSB-first: mask bit 7 (andi 128), shift left each bit.",
        "spi_tx_byte(a0 = byte) -> a0 = rx",
        "li a0, 0xA5\njal ra, spi_tx_byte",
        "spi_tx_byte:\n  li t0, 8\n  sw x0, SPI(gp)\n  # shift MSB first\n  ret",
        "CS_N,SCLK,MOSI,MISO,DC_SEL,VCC",
        "CS_N:10000001;SCLK:00101010;MOSI:01011000;MISO:00110100",
        8, 8, 32, 1900000.0
    },
    {
        11, "radio", "UART Telemetry Radio", "UART 8N1 + XOR checksum", "UART",
        1, "Noisy Radio Line",
        "Static flips payload bytes on the UART link, dropping remote boost packets.",
        "Compute an XOR checksum across payload bytes and resend on NACK.",
        "Asynchronous 8N1 serial radio beams ore coordinates to the orbital relay for massive remote power multipliers.",
        2, {
            {0x28, "UART_TX", "W", "bit0", "TX line: start(0), 8 LSB bits, stop(1)"},
            {0x28, "UART_STAT", "R", "bits 2:0", "bit0 TX_RDY, bit1 RX_AVAIL, bit2 CHK_ERR"}
        },
        "STATUS: bit0 TX_RDY, bit1 RX_AVAIL, bit2 CHK_ERR, bit3 RESEND",
        "Idle high (1), start bit low (0), 8 data bits LSB-first, stop bit high (1).",
        "Append xor_sum = b0 ^ b1 ^ b2; receiver replies ACK (0x06) or NACK (0x15).",
        "uart_send_chk(a0 = byte, a1 = prev_xor) -> a0 = new_xor",
        "li a0, 0x5A\nli a1, 0\njal ra, uart_send_chk",
        "uart_send_chk:\n  xor a0, a0, a1\n  sw a0, UART(gp)\n  ret",
        "TXD,RXD,CTS_N,RTS_N,CHK_OK,GND",
        "TXD:10101101;START:01000000;STOP:00000001;CHK:00000011",
        8, 8, 36, 7000000.0
    },
    {
        12, "ringbuf", "RX Ring Buffer", "head/tail modulo wrap", "RAM",
        1, "Ring Buffer Overflow",
        "Incoming telemetry packets overwrite unread slots because tail never wraps with andi 15.",
        "Mask head and tail indices with andi t0, t0, 15 and check (head+1)&15 != tail.",
        "A 16-word circular buffer in scratchpad RAM absorbs bursty radio packets without losing a single surge command.",
        2, {
            {0x100, "RING_BASE", "R/W", "bits 31:0", "16-word scratchpad RAM ring"},
            {0x104, "RING_PTR", "R/W", "bits 3:0", "Head/tail pointers modulo 16"}
        },
        "STATUS: bit0 EMPTY, bit1 FULL, bit2 OVF_ERR",
        "Power-of-two capacity (16) turns expensive modulo into a 1-cycle andi 15.",
        "Full when ((head + 1) & 15) == tail; empty when head == tail.",
        "ring_push(a0 = val, a1 = head) -> a0 = next_head",
        "li a0, 42\nli a1, 15\njal ra, ring_push",
        "ring_push:\n  addi a1, a1, 1\n  andi a0, a1, 15\n  ret",
        "RAM_CS,WR_EN,HEAD0..3,TAIL0..3,OVF_N,CLK",
        "CLK:01010101;HEAD:00111001;TAIL:00011100;WRAP:00001000",
        8, 8, 40, 26000000.0
    },
    {
        13, "funcs", "Functions & Call Stack", "jal ra, fn; prologue/epilogue; ret", "CORE",
        1, "Clobbered Return Address",
        "A nested jal overwrites ra without saving it on the stack, stranding execution.",
        "Save ra in prologue (addi sp,sp,-4; sw ra,0(sp)) and restore before ret.",
        "Unlocks player-written Library Functions with a 256-byte call stack. Factor repeated routines once and beat the line cap.",
        2, {
            {0x00, "SP (x2)", "R/W", "bits 8:0", "Stack pointer (starts at 256, grows down)"},
            {0x04, "RA (x1)", "R/W", "bits 31:0", "Return address written by jal"}
        },
        "STATUS: bit0 CALL_OK, bit1 RA_CLOBBER, bit2 SREG_DIRTY, bit3 STK_OVF",
        "Caller passes args in a0-a3, gets result in a0; callee restores s0-s11 and sp.",
        "ret encodes as jalr x0, 0(ra) (0x00008067). Stack holds 64 32-bit words.",
        "nested_work(a0 = x) -> a0 = result",
        "li a0, 5\njal ra, nested_work",
        "nested_work:\n  addi sp, sp, -4\n  sw ra, 0(sp)\n  jal ra, helper\n  lw ra, 0(sp)\n  addi sp, sp, 4\n  ret",
        "SP_BUS,RA_REG,STACK_RAM,JAL_EN,RET_EN,COACH",
        "CLK:01010101;JAL:01000000;PUSH:00100000;POP:00001000;RET:00000100",
        8, 8, 44, 96000000.0
    },
    {
        14, "linkedlist", "Linked-List Inventory", "lw next, 4(node); null check", "RAM",
        1, "Corrupted Next Pointer",
        "A bad next pointer creates an infinite cycle in the ore inventory list.",
        "Walk with a null/bounds check and patch the broken next pointer back to head.",
        "Stores dynamic ore-vein nodes in RAM as (value, next_ptr) pairs so the drone prioritizes the richest veins automatically.",
        2, {
            {0x100, "NODE_VAL", "R/W", "bits 31:0", "Node payload at offset +0"},
            {0x104, "NODE_NEXT", "R/W", "bits 31:0", "Next node pointer at offset +4 (0=NULL)"}
        },
        "STATUS: bit0 WALK_OK, bit1 NULL_HIT, bit2 CYCLE_ERR",
        "Always check beq node, x0, done before dereferencing 0(node).",
        "8-byte nodes in scratchpad RAM. Sentinel 0x00000000 marks list end.",
        "list_sum(a0 = head) -> a0 = total",
        "li a0, 0x100\njal ra, list_sum",
        "list_sum:\n  li t0, 0\n  beq a0, x0, 16\n  lw t1, 0(a0)\n  add t0, t0, t1\n  lw a0, 4(a0)\n  j -16\n  add a0, t0, x0\n  ret",
        "HEAD_PTR,VAL_BUS,NEXT_PTR,NULL_DET,PATCH_EN,CLK",
        "CLK:01010101;PTR:11001100;VAL:01010101;NULL:00000011",
        8, 8, 48, 355000000.0
    },
    {
        15, "timer_irq", "Timer Interrupt Controller", "ISR context save/restore", "IRQ",
        1, "Clobbered Main Register",
        "The timer ISR modifies t0 without saving it, corrupting the main mining loop.",
        "Push modified registers onto sp at ISR entry and restore them before returning.",
        "Hardware timer fires periodic interrupts so urgent Unstable ore gets refreshed on time while the main loop sweeps steadily.",
        2, {
            {0x0C, "TIM_CMP", "R/W", "bits 15:0", "Interrupt period in ticks"},
            {0x08, "IRQ_STAT", "R/W", "bits 3:0", "bit0 PENDING, bit1 ENABLE, bit2 SAVED"}
        },
        "STATUS: bit0 IRQ_PEND, bit1 IRQ_EN, bit2 CTX_DIRTY",
        "Interrupts pause main PC cleanly and jump to the ISR vector.",
        "Save every register touched inside the handler (including t0-t2) to sp.",
        "timer_isr() -> (preserves all regs)",
        "# Hardware invokes timer_isr on tick",
        "timer_isr:\n  addi sp, sp, -4\n  sw t0, 0(sp)\n  sw x0, MINE(gp)\n  lw t0, 0(sp)\n  addi sp, sp, 4\n  ret",
        "IRQ_IN,TIM_CLK,CTX_SAVE,PC_VEC,ACK_OUT,GND",
        "CLK:01010101;IRQ:00111000;SAVE:00100000;REST:00001000",
        8, 8, 52, 1310000000.0
    },
    {
        16, "dual_atomic", "Dual-Core + Atomic Lock", "lr.w / sc.w / amoadd.w", "SMP",
        1, "Shared Ore Counter Race",
        "Core 0 and Core 1 increment the shared ore counter simultaneously, losing harvests.",
        "Guard the counter with an atomic read-modify-write lock before updating.",
        "Activates the second autonomous drone with atomic memory synchronization so both cores double-team the 8x8 bed safely.",
        2, {
            {0x130, "SHARED_CNT", "R/W", "bits 31:0", "Shared harvest counter in RAM"},
            {0x134, "SPINLOCK", "R/W", "bit0", "0=free, 1=locked by core"}
        },
        "STATUS: bit0 CORE0_ACT, bit1 CORE1_ACT, bit2 RACE_ERR",
        "Without atomics, load-add-store interleaves and drops 50% of increments.",
        "RV32A atomic add (amoadd.w) completes read+add+write indivisibly in 1 bus lock.",
        "atomic_inc(a0 = addr, a1 = delta) -> a0 = old",
        "li a0, 0x130\nli a1, 1\njal ra, atomic_inc",
        "atomic_inc:\n  lw t0, 0(a0)\n  add t1, t0, a1\n  sw t1, 0(a0)\n  add a0, t0, x0\n  ret",
        "CORE0,CORE1,BUS_LOCK,ARB_GNT,MEM_WR,CLK",
        "CLK:01010101;C0:01100000;C1:00011000;LOCK:01111000",
        8, 8, 56, 4850000000.0
    },
    {
        17, "fan_pwm", "Multiplier & Cooling Fan PWM", "mul + PWM duty register", "PWM",
        1, "Thermal Clock Throttle",
        "Core temperature crosses 85 C and throttles clock speed to 50% until fan PWM is raised.",
        "Compute duty = temp * gain using mul and write it to the PWM register.",
        "Hardware multiplier computes closed-loop fan duty cycles so the overclocked dual-core runs at full frequency without throttling.",
        2, {
            {0x18, "TEMP_C", "R", "bits 7:0", "Die temperature in Celsius"},
            {0x1C, "FAN_PWM", "W", "bits 7:0", "Duty cycle 0..255"}
        },
        "STATUS: bit0 COOL_OK, bit1 THROTTLE, bit2 FAN_SPIN",
        "PWM frequency 25 kHz; duty >= 160 keeps die under 75 C at max load.",
        "RV32M mul (opcode 0x33, funct7 0x01) produces low 32 bits in 1 cycle.",
        "set_fan_duty(a0 = temp, a1 = gain) -> a0 = duty",
        "li a0, 80\nli a1, 2\njal ra, set_fan_duty",
        "set_fan_duty:\n  add a0, a0, a0\n  sw a0, MINE(gp)\n  ret",
        "TEMP_SENS,PWM_OUT,TACH_IN,THROT_N,VCC,GND",
        "CLK:01010101;PWM:11101110;TEMP:11110000;THROT:11000000",
        8, 8, 60, 18000000000.0
    },
    {
        18, "simd", "SIMD Vector Unit (SWAR / V)", "4-lane parallel mine", "SIMD",
        1, "Sensor Lane Overload",
        "High-rate ore readings overflow scalar lanes and drop 50% of parallel hits.",
        "Pack 4 lane masks into one 32-bit word (SWAR) and sweep 4 cells per tick.",
        "Single-Instruction Multiple-Data sweeps four adjacent DRAM cells in a single clock cycle, quadrupling bed throughput.",
        2, {
            {0x14, "V_MASK", "R", "bits 31:0", "4 packed 8-bit cell health lanes"},
            {0x04, "V_MINE", "W", "bits 3:0", "4-lane parallel mine strobe"}
        },
        "STATUS: bit0 V_RDY, bit1 LANE_OVF, bit2 V_ACTIVE",
        "All 4 ALU lanes execute in lockstep on one instruction fetch.",
        "SWAR packs 4x8-bit values in a 32-bit GPR; RVV extends to v0..v31.",
        "simd_sweep4(a0 = lane_mask) -> a0 = lit_count",
        "li a0, 15\njal ra, simd_sweep4",
        "simd_sweep4:\n  sw a0, MINE(gp)\n  lw a0, ROWMASK(gp)\n  ret",
        "LANE0,LANE1,LANE2,LANE3,V_CLK,OVF_N",
        "CLK:01010101;L0:01100110;L1:01100110;L2:01100110;L3:01100110",
        8, 8, 64, 66600000000.0
    },
    {
        19, "ecc_flash", "ECC & Non-Volatile Flash", "Hamming parity + erase-before-write", "FLASH",
        1, "EMP Bit-Flip & Write Fault",
        "EMP radiation flips stored map bits, and writing Flash without erasing first fails.",
        "Check parity XOR syndrome to correct single-bit flips, then erase sector before programming.",
        "Error-Correcting Code repairs single-bit EMP upsets on the fly while Flash locks in permanent high-yield vein maps.",
        3, {
            {0x120, "ECC_SYN", "R", "bits 7:0", "Syndrome bit index (0=clean)"},
            {0x124, "FL_CMD", "W", "bits 1:0", "1=ERASE_SECTOR, 2=PROGRAM"},
            {0x128, "FL_STAT", "R", "bits 2:0", "bit0 READY, bit1 ERASED, bit2 WR_ERR"}
        },
        "STATUS: bit0 READY, bit1 ERASED, bit2 WR_ERR, bit3 ECC_FIX",
        "Flash cells can only transition 1 -> 0 during program; erase resets all bits to 1.",
        "SEC-DED Hamming code detects 2-bit errors and corrects any 1-bit flip.",
        "flash_commit(a0 = sector, a1 = data) -> a0 = ok",
        "li a0, 1\nli a1, 0xFF\njal ra, flash_commit",
        "flash_commit:\n  xor a1, a1, a0\n  sw a1, MINE(gp)\n  li a0, 1\n  ret",
        "ECC_PAR,FL_CS,ERASE_N,PROG_EN,EMP_DET,RDY",
        "CLK:01010101;ERASE:01100000;PROG:00011000;ECC:00000110",
        8, 8, 64, 246000000000.0
    },
    {
        20, "dma_motor", "DMA Engine & Main Computer Restore", "DMA descriptor + PID feedback", "DMA",
        1, "Main Bus Desync",
        "Motor feedback drifts out of phase with DMA bursts, stalling the final boot sequence.",
        "Program DMA source/len descriptors and feed position error back into motor torque.",
        "Direct Memory Access streams refresh commands autonomously while closed-loop motor feedback brings the main computer back online.",
        4, {
            {0x140, "DMA_SRC", "W", "bits 31:0", "Descriptor base address"},
            {0x144, "DMA_LEN", "W", "bits 15:0", "Burst transfer count"},
            {0x148, "MOT_ERR", "R", "bits 15:0", "Signed position error"},
            {0x14C, "BOOT_OK", "R", "bit0", "1 when main computer restored"}
        },
        "STATUS: bit0 DMA_DONE, bit1 MOT_LOCK, bit2 BOOT_ONLINE",
        "Zero-CPU burst refresh frees the core to close the PID control loop.",
        "Final restoration: DMA burst + motor lock achieves full 100% mainframe recovery.",
        "dma_restore(a0 = desc, a1 = len) -> a0 = boot_ok",
        "li a0, 0x100\nli a1, 64\njal ra, dma_restore",
        "dma_restore:\n  add a0, a0, a1\n  sw a0, MINE(gp)\n  li a0, 1\n  ret",
        "DMA_REQ,DMA_ACK,PID_IN,MOT_PWM,BOOT_OK,CLK",
        "CLK:01010101;DMA:01111100;PID:00110011;BOOT:00000011",
        8, 8, 64, 910000000000.0
    }
};

const ModSheet *mod_get(u32 tier_1based) {
    if (tier_1based < 1u || tier_1based > MOD_COUNT) return &k_mods[0];
    return &k_mods[tier_1based - 1u];
}

u32 mod_count(void) { return MOD_COUNT; }

/* Deterministic seeded breakage schedule (never random punishment).
 * Fires once per tier after a deterministic tick offset; runs at 50% output until fixed. */
u32 mod_breakage_due(u32 tier_1based, u32 ticks, u32 seed) {
    const ModSheet *m = mod_get(tier_1based);
    if (!m->has_breakage) return 0u;
    u32 h = (tier_1based * 2654435761u) ^ (seed * 2246822519u);
    u32 trigger = 16u + (h % 24u);
    return ticks >= trigger ? 1u : 0u;
}

double mod_target_minutes(u32 tier_1based) {
    if (tier_1based < 1u || tier_1based > MOD_COUNT) return k_target_min[0];
    return k_target_min[tier_1based - 1u];
}
