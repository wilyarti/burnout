#!/usr/bin/env python3
"""Generate a self-contained, navigatable HTML curriculum roadmap for BURNOUT
directly from core/*.c via tools/dump_roadmap.c."""

import html
import json
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

CHAPTER_TITLES = {
    0: "Ch 0 · Boot Camp (Watch / Copy / Do)",
    1: "Ch 1 · Registers & Arithmetic",
    2: "Ch 2 · Branches & Loops",
    3: "Ch 3 · Machine Code & Encoding",
    4: "Ch 4 · Bit Masks & Shifts",
    5: "Ch 5 · Memory, Pointers & Functions",
    6: "Ch 6 · SIMD & Branchless Ops",
    7: "Ch 7 · Cache & Locality",
    8: "Ch 8 · MMIO & Peripherals",
    9: "Ch 9 · Timers, Debounce & UART",
}

STAGE_EDU = [
    ("The mainboard power-on latch (PWR_EN) is stuck in the wrong state.",
     "xori flips any bit where the mask is 1 (0→1, 1→0) and leaves 0 bits alone.",
     "xori a0, a0, 1"),
    ("An EMP tripped the 4-rail PMIC fault latch (3V3, 1V8, DDR, CORE), sticking bits to 1.",
     "andi keeps a bit ONLY where both inputs are 1. A 0 in your mask clears a stuck bit to 0.",
     "andi a0, a0, <GOOD mask>  (weights: b3=8, b2=4, b1=2, b0=1)"),
    ("The 8-bit peripheral enable register (PERIPH_EN) has dead 0 bits keeping bus clocks off.",
     "ori forces a bit to 1 wherever your mask has a 1, while leaving existing 1s untouched.",
     "ori a0, a0, <GOOD>"),
    ("DRAM_CFG lives in memory at address a0, not inside a CPU register.",
     "Load into t0 (lw), flip the broken bits (xori), then store back to 0(a0) (sw).",
     "lw t0, 0(a0) → xori t0, t0, <XOR> → sw t0, 0(a0)"),
    ("12 consecutive bytes in DRAM Bank 1 have stuck-at-1 bits — too many to patch one by one.",
     "Loop with pointer a0 (+4/iter) and counter a2 (-1/iter), branching back with bne while a2 ≠ 0.",
     "lw t0, 0(a0) → andi → sw → addi a0, a0, 4 → addi a2, a2, -1 → bne a2, x0, -20"),
    ("The 16×16 OLED status framebuffer is scrambled; its repair syndrome lives at a4.",
     "Walk two pointers (a0 and a4) together, xor row with syndrome, store back, step both by +4.",
     "lw t0, 0(a0) + lw t1, 0(a4) → xor → sw → advance a0/a4, loop a2"),
    ("Some L2 cache pages are healthy ('holes') and must be skipped; a1 holds a 1-byte damage flag per row.",
     "Load damage byte with lbu t0, 0(a1). If 0, jump over the repair with beq t0, x0, <offset>.",
     "lbu t0, 0(a1) → beq skip → lw/lw/xor/sw → advance a0(+4), a1(+1), a4(+4), loop a2"),
    ("A clock glitch shifted 12 incoming serial RX bytes to the left.",
     "srli slides every bit right by N positions and fills the left with 0s.",
     "lw t0, 0(a0) → srli t0, t0, <shift> → sw t0, 0(a0) → advance a0(+4), loop a2"),
    ("The 16-word DMA ring buffer wraps around from index 15 back to 0.",
     "andi idx, idx, 15 wraps modulo 16 in 1 op; slli off, idx, 2 scales by 4 bytes/word.",
     "Wrap idx (andi 15) → scale (slli 2) → add base a0/a4 → xor-repair → loop with blt"),
    ("Dead DRAM rows are redirected through a Post-Package Repair (PPR) address table at a5.",
     "Load the remapped row pointer from 0(a5) and call a reusable fix_word helper with jal / ret.",
     "Loop a5/a4 → jal ra, fix_word → end helper with ret (jalr x0, 0(ra))"),
    ("All 10 memory and peripheral subsystems are online.",
     "Release the reset vector to boot the mainframe CPU.",
     "Boot CPU (all 10 hardware stages repaired)"),
]

DRONE_TIERS = [
    {"tier": 0, "grid": "1×1 (1 bit)", "cost": "0 B (Start)", "unlocks": "sw x0, REPAIR(gp)",
     "goal": "Mine +1 B/tick on the starter cell. Mining + R0 PWR_EN (+40 B) reaches 50 B.",
     "code": "sw x0, REPAIR(gp)         # mine starter bit (+1 B/tick)"},
    {"tier": 1, "grid": "2×1 (2 bits)", "cost": "50 B", "unlocks": "MOVE (sw rs2, MOVE(gp)), li, j",
     "goal": "Load EAST (1) into t0, loop REPAIR + MOVE to sweep both bits (+2 B/t). Mining + R1 FAULT_CLR (+80 B) reaches 140 B.",
     "code": "li t0, EAST               # 1 = east\nsw x0, REPAIR(gp)         # mine current cell\nsw t0, MOVE(gp)           # step east (wraps 2×1)\nj -8                      # loop REPAIR + MOVE"},
    {"tier": 2, "grid": "4×1 (Nibble)", "cost": "140 B", "unlocks": "4-bit strip throughput (+4 B/t), 14-line cap",
     "goal": "Keep all 4 cells glowing with an EAST sweep loop. Mining + R2 PERIPH_EN (+160 B) & R3 DRAM_CFG (+320 B) easily reaches 420 B.",
     "code": "li t0, EAST\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)\nj -8"},
    {"tier": 3, "grid": "4×4 (2D Grid)", "cost": "420 B", "unlocks": "2D row/col sweeping, 20-line cap",
     "goal": "Add a row counter (addi + bne) and step SOUTH at the end of each 4-cell row to sweep all 16 cells.",
     "code": "li t0, EAST\nli t1, SOUTH\nli t2, 4\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)\naddi t2, t2, -1\nbne t2, x0, -12\nsw t1, MOVE(gp)\nj -24"},
    {"tier": 4, "grid": "8×8 (64-bit Array)", "cost": "1400 B", "unlocks": "Full 64-cell array, 28-line cap, SENSE/CELL smart sweeping",
     "goal": "Poll SENSE(gp) / CELL(gp) to skip healthy cells and Short faults (-4 B), and double-tap Deep faults (+2 B/t).",
     "code": "lw t3, SENSE(gp)          # 1=needs repair, 0=healthy\nbeq t3, x0, 8             # skip healthy cell\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)"},
]


def dump_curriculum_json() -> dict:
    bin_path = Path("/tmp/dump_roadmap")
    cmd = [
        "cc", "-std=c99", "-O1", "-Wall", "-Wextra",
        str(REPO / "tools/dump_roadmap.c"),
        str(REPO / "core/machine.c"),
        str(REPO / "core/isa.c"),
        str(REPO / "core/isa_rv32.c"),
        str(REPO / "core/util.c"),
        str(REPO / "core/mini_bits.c"),
        str(REPO / "core/mini_bubbles.c"),
        str(REPO / "core/mini_games.c"),
        str(REPO / "core/mini_grid.c"),
        str(REPO / "core/lockin.c"),
        str(REPO / "core/mem_tree.c"),
        str(REPO / "core/coach.c"),
        "-o", str(bin_path),
    ]
    subprocess.run(cmd, check=True)
    out = subprocess.check_output([str(bin_path)], text=True)
    return json.loads(out)


def build_html(data: dict) -> str:
    payload = json.dumps({
        "insn_groups": data["insn_groups"],
        "regions": data["regions"],
        "puzzles": data["puzzles"],
        "chapter_titles": CHAPTER_TITLES,
        "stage_edu": [
            {"hw": hw, "rule": rule, "how": how}
            for (hw, rule, how) in STAGE_EDU
        ],
        "drone_tiers": DRONE_TIERS,
    }, ensure_ascii=False)
    # Prevent </script> breakout
    payload = payload.replace("</", "<\\/")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BURNOUT · Programmatic Curriculum &amp; Hardware Roadmap</title>
<style>
  :root {{
    --bg: #f5f6f8;
    --surface: #ffffff;
    --surface-2: #eef1f6;
    --border: #cfd6e2;
    --border-strong: #8c98ad;
    --text: #161b26;
    --text-dim: #546075;
    --accent: #2563eb;
    --accent-bg: #dbeafe;
    --ok: #15803d;
    --ok-bg: #dcfce7;
    --warn: #b45309;
    --warn-bg: #fef3c7;
    --err: #b91c1c;
    --err-bg: #fee2e2;
    --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    --sans: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  }}
  [data-theme="dark"] {{
    --bg: #0f131a;
    --surface: #171d27;
    --surface-2: #1f2735;
    --border: #2c3648;
    --border-strong: #4b5a75;
    --text: #e6edf7;
    --text-dim: #97a5bd;
    --accent: #60a5fa;
    --accent-bg: #172554;
    --ok: #4ade80;
    --ok-bg: #052e16;
    --warn: #fbbf24;
    --warn-bg: #451a03;
    --err: #f87171;
    --err-bg: #450a0a;
  }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0;
    background: var(--bg); color: var(--text);
    font-family: var(--sans); font-size: 14px; line-height: 1.5;
  }}
  .mono {{ font-family: var(--mono); }}

  /* Top Bar */
  .topbar {{
    position: sticky; top: 0; z-index: 30;
    display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
    padding: 10px 16px;
    background: var(--surface); border-bottom: 2px solid var(--border-strong);
  }}
  .brand {{
    font-weight: 800; font-size: 15px; letter-spacing: 0.03em;
    display: flex; align-items: center; gap: 8px;
  }}
  .brand-tag {{
    font-family: var(--mono); font-size: 11px; font-weight: 700;
    padding: 2px 6px; border: 1px solid var(--accent); color: var(--accent); background: var(--accent-bg);
  }}
  .track-tabs {{
    display: flex; gap: 4px; flex-wrap: wrap;
  }}
  .tab-btn {{
    padding: 6px 12px; cursor: pointer; font-weight: 700; font-size: 12.5px;
    background: var(--surface-2); color: var(--text);
    border: 1px solid var(--border-strong);
  }}
  .tab-btn.is-on {{
    background: var(--accent); color: #fff; border-color: var(--accent);
  }}
  .top-right {{
    margin-left: auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }}
  .search-in {{
    padding: 5px 9px; min-width: 210px; font-size: 12.5px;
    background: var(--bg); color: var(--text); border: 1px solid var(--border-strong);
  }}
  .ctrl-btn {{
    padding: 5px 10px; cursor: pointer; font-size: 12px; font-weight: 600;
    background: var(--surface-2); color: var(--text); border: 1px solid var(--border-strong);
  }}
  .ctrl-btn:hover {{ border-color: var(--accent); color: var(--accent); }}

  /* Layout */
  .layout {{
    display: grid; grid-template-columns: 270px minmax(0, 1fr);
    min-height: calc(100vh - 54px);
  }}
  @media (max-width: 860px) {{
    .layout {{ grid-template-columns: 1fr; }}
    .sidebar {{ position: static !important; max-height: none !important; border-right: 0 !important; border-bottom: 2px solid var(--border-strong); }}
  }}
  .sidebar {{
    position: sticky; top: 54px; align-self: start;
    max-height: calc(100vh - 54px); overflow-y: auto;
    background: var(--surface); border-right: 1px solid var(--border-strong);
    padding: 10px 0;
  }}
  .toc-group-hdr {{
    padding: 8px 14px 4px; font-size: 10.5px; font-weight: 800;
    text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-dim);
  }}
  .toc-item {{
    display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
    width: 100%; text-align: left; border: 0; background: transparent;
    padding: 6px 14px; cursor: pointer; color: var(--text); font-size: 12.5px;
    border-left: 3px solid transparent;
  }}
  .toc-item:hover {{ background: var(--surface-2); }}
  .toc-item.is-active {{
    background: var(--accent-bg); border-left-color: var(--accent); font-weight: 700;
  }}
  .toc-sub {{ font-family: var(--mono); font-size: 10.5px; color: var(--text-dim); flex-shrink: 0; }}

  /* Main Content */
  .main {{
    padding: 18px 24px 64px; max-width: 980px; width: 100%;
  }}
  .summary-strip {{
    display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px; margin-bottom: 18px;
  }}
  .stat-card {{
    background: var(--surface); border: 1px solid var(--border-strong); padding: 10px 12px;
  }}
  .stat-lbl {{ font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-dim); }}
  .stat-val {{ font-family: var(--mono); font-size: 18px; font-weight: 800; margin-top: 2px; }}

  .chapter-banner {{
    margin: 22px 0 10px; padding: 8px 12px;
    background: var(--surface-2); border: 1px solid var(--border-strong); border-left: 4px solid var(--accent);
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
  }}
  .chapter-banner h2 {{ margin: 0; font-size: 14.5px; }}

  .card {{
    background: var(--surface); border: 1px solid var(--border-strong);
    margin-bottom: 14px; scroll-margin-top: 72px;
  }}
  .card-head {{
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    padding: 10px 14px; background: var(--surface-2); border-bottom: 1px solid var(--border);
  }}
  .card-title {{ font-weight: 800; font-size: 14.5px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }}
  .pill {{
    font-family: var(--mono); font-size: 11px; font-weight: 700;
    padding: 2px 6px; border: 1px solid var(--border-strong); background: var(--surface);
  }}
  .pill.is-accent {{ border-color: var(--accent); color: var(--accent); background: var(--accent-bg); }}
  .pill.is-ok {{ border-color: var(--ok); color: var(--ok); background: var(--ok-bg); }}
  .pill.is-warn {{ border-color: var(--warn); color: var(--warn); background: var(--warn-bg); }}

  .card-body {{ padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }}
  .edu-grid {{
    display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 6px 10px;
    padding: 8px 10px; background: var(--bg); border: 1px solid var(--border); border-left: 3px solid var(--accent);
    font-size: 12.5px;
  }}
  .edu-k {{ font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-dim); padding-top: 1px; }}

  .meta-row {{ display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; }}
  .jump-link {{
    font-family: var(--mono); font-size: 11.5px; font-weight: 700;
    padding: 3px 8px; cursor: pointer;
    border: 1px solid var(--accent); color: var(--accent); background: var(--accent-bg);
  }}
  .jump-link:hover {{ background: var(--accent); color: #fff; }}

  .code-box {{
    margin: 0; padding: 8px 10px; background: var(--bg); border: 1px solid var(--border);
    font-family: var(--mono); font-size: 12px; white-space: pre-wrap; overflow-x: auto;
  }}

  /* Quiz / Bit tables */
  .q-list {{ display: flex; flex-direction: column; gap: 8px; }}
  .q-card {{ border: 1px solid var(--border); background: var(--bg); padding: 8px 10px; }}
  .q-head {{ font-family: var(--mono); font-size: 11.5px; font-weight: 700; margin-bottom: 6px; color: var(--text-dim); }}
  .bit-table {{ width: 100%; border-collapse: collapse; font-family: var(--mono); font-size: 12px; }}
  .bit-table th, .bit-table td {{
    border: 1px solid var(--border); padding: 4px 8px; text-align: left;
  }}
  .bit-table th {{ background: var(--surface-2); font-size: 10.5px; color: var(--text-dim); }}
  .bad-val {{ color: var(--err); font-weight: 700; }}
  .good-val {{ color: var(--ok); font-weight: 700; }}

  .ops-row {{ display: flex; flex-wrap: wrap; gap: 4px; }}
  .op-chip {{
    font-family: var(--mono); font-size: 11px; padding: 2px 6px;
    border: 1px solid var(--border-strong); background: var(--surface-2);
  }}

  .stepper {{
    display: flex; justify-content: space-between; align-items: center; gap: 10px;
    padding-top: 8px; border-top: 1px solid var(--border);
  }}
  .hint-details summary {{
    cursor: pointer; font-size: 12px; font-weight: 700; color: var(--warn);
  }}
  .hint-details p {{ margin: 6px 0 0; font-size: 12.5px; }}
  .empty-msg {{
    padding: 24px; text-align: center; background: var(--surface);
    border: 1px solid var(--border-strong); color: var(--text-dim);
  }}

  /* Complete Mainframe Circuit Board Unit */
  .unit-panel {{
    background: var(--surface); border: 2px solid var(--border-strong);
    margin-bottom: 18px; padding: 12px 14px;
  }}
  .unit-head {{
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; margin-bottom: 10px;
  }}
  .unit-title {{
    font-weight: 800; font-size: 14px; display: flex; align-items: center; gap: 8px;
  }}
  .unit-controls {{
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }}
  .unit-slider {{ width: 150px; accent-color: var(--accent); cursor: pointer; }}
  .unit-svg-wrap {{ width: 100%; overflow-x: auto; }}
  .unit-svg {{
    display: block; width: 100%; min-width: 640px; height: auto; user-select: none;
  }}
  .pcb-board {{ fill: #0e1e18; stroke: #2c4a3e; stroke-width: 2.5; }}
  .pcb-zone {{ fill: rgba(255,255,255,0.03); stroke: #28473b; stroke-width: 1; stroke-dasharray: 4 3; }}
  .pcb-zone-lbl {{
    fill: #7fa896; font-family: var(--mono); font-size: 9px; font-weight: 700; letter-spacing: 0.1em;
  }}
  .pcb-silk {{
    fill: #9ec4b2; font-family: var(--mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em;
  }}
  .pcb-hole {{ fill: #09130f; stroke: #d4a84f; stroke-width: 2; }}
  .pcb-bus {{
    fill: none; stroke: #284238; stroke-width: 2.5; stroke-linecap: square; stroke-linejoin: miter;
    transition: stroke 180ms ease;
  }}
  .pcb-bus.is-pwr {{ stroke: #473822; }}
  .pcb-bus.is-lit {{ stroke: #22c55e; stroke-width: 3; }}
  .pcb-bus.is-lit.is-pwr {{ stroke: #f59e0b; stroke-width: 3; }}
  .pcb-bus.is-active {{ stroke: #60a5fa; stroke-width: 3; stroke-dasharray: 6 4; }}
  .pcb-bus-lbl {{
    fill: #6d9685; font-family: var(--mono); font-size: 8px; font-weight: 700;
  }}
  .pcb-ic {{ cursor: pointer; }}
  .pcb-ic-body {{
    fill: #16222c; stroke: #445a6b; stroke-width: 1.6; transition: fill 180ms ease, stroke 180ms ease;
  }}
  .pcb-ic-pin {{ stroke: #8c98ad; stroke-width: 1.5; }}
  .pcb-ic.is-done .pcb-ic-body {{ fill: #123324; stroke: #22c55e; stroke-width: 2; }}
  .pcb-ic.is-done .pcb-ic-pin {{ stroke: #22c55e; }}
  .pcb-ic.is-active .pcb-ic-body {{ fill: #2b2210; stroke: #f59e0b; stroke-width: 2.4; }}
  .pcb-ic.is-active .pcb-ic-pin {{ stroke: #f59e0b; }}
  .pcb-ic.is-selected .pcb-ic-body {{ stroke: #60a5fa; stroke-width: 2.8; }}
  .pcb-ic-tag {{ fill: #8ba3b8; font-family: var(--mono); font-size: 8px; font-weight: 700; }}
  .pcb-ic-name {{ fill: #e6edf7; font-family: var(--mono); font-size: 10.5px; font-weight: 800; }}
  .pcb-ic-sub {{ fill: #9bb0c4; font-family: var(--mono); font-size: 8px; }}
  .pcb-ic.is-done .pcb-ic-sub {{ fill: #86efac; }}
  .pcb-ic.is-active .pcb-ic-sub {{ fill: #fde68a; }}
  .pcb-led {{ fill: #334155; }}
  .pcb-ic.is-done .pcb-led {{ fill: #22c55e; }}
  .pcb-ic.is-active .pcb-led {{ fill: #f59e0b; }}
  .pcb-oled-bg {{ fill: #070b10; stroke: #334155; stroke-width: 1; }}
  .pcb-oled-px {{ fill: #1e293b; }}
  .pcb-ic.is-done .pcb-oled-px.is-on {{ fill: #22c55e; }}
  .unit-footer {{
    margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border);
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 8px; font-size: 12.5px;
  }}
  .unit-legend {{ display: flex; gap: 12px; flex-wrap: wrap; font-family: var(--mono); font-size: 11px; color: var(--text-dim); }}
  .leg-dot {{ display: inline-block; width: 9px; height: 9px; margin-right: 4px; vertical-align: middle; }}
  .leg-off {{ background: #334155; }}
  .leg-act {{ background: #f59e0b; }}
  .leg-on {{ background: #22c55e; }}
</style>
</head>
<body>
<header class="topbar">
  <div class="brand">
    <span>BURNOUT</span>
    <span class="brand-tag">CURRICULUM ROADMAP</span>
  </div>
  <nav class="track-tabs" role="tablist" aria-label="Curriculum tracks">
    <button class="tab-btn is-on" data-track="hw" type="button">Track 1 · Hardware Bring-Up (11)</button>
    <button class="tab-btn" data-track="course" type="button">Track 2 · RV32I Course (67)</button>
    <button class="tab-btn" data-track="drone" type="button">Drone Funnel (5 Tiers)</button>
  </nav>
  <div class="top-right">
    <input id="search-in" class="search-in" type="search" placeholder="Filter by op, stage, title, hint…">
    <button id="mode-btn" class="ctrl-btn" type="button" title="Toggle Read-All vs Single-Card walkthrough">Mode: All</button>
    <button id="theme-btn" class="ctrl-btn" type="button">Theme</button>
  </div>
</header>

<div class="layout">
  <aside id="sidebar" class="sidebar" aria-label="Roadmap navigation"></aside>
  <main id="main" class="main"></main>
</div>

<script>
const DATA = {payload};

const state = {{
  track: 'hw',      // 'hw' | 'course' | 'drone'
  query: '',
  singleMode: false,
  selectedId: 0,
  bringUpStep: 0,   // 0..11 simulated repairs completed on the unit PCB
  animTimer: null,
  theme: 'light',
}};

const igById = new Map(DATA.insn_groups.map(g => [g.id, g]));
const puzzleById = new Map(DATA.puzzles.map(p => [p.id, p]));

// Map each course chapter/puzzle to the Hardware Bring-Up regions it unlocks
const regionsByChapter = new Map();
for (const r of DATA.regions) {{
  if (r.id >= 10) continue;
  const list = regionsByChapter.get(r.chapter) || [];
  list.push(r);
  regionsByChapter.set(r.chapter, list);
}}

function fmtBin(val, bits) {{
  const u = (val >>> 0);
  const mask = bits >= 32 ? 0xFFFFFFFF : (((1 << bits) - 1) >>> 0);
  const v = (u & mask) >>> 0;
  if (bits <= 8) {{
    const s = v.toString(2).padStart(bits, '0');
    return bits === 8 ? s.slice(0, 4) + '_' + s.slice(4) : s;
  }}
  return '0x' + v.toString(16).toUpperCase().padStart(Math.ceil(bits / 4), '0');
}}

function fmtHex(val, bits) {{
  const u = (val >>> 0);
  const mask = bits >= 32 ? 0xFFFFFFFF : (((1 << bits) - 1) >>> 0);
  const v = (u & mask) >>> 0;
  return '0x' + v.toString(16).toUpperCase().padStart(Math.max(1, Math.ceil(bits / 4)), '0');
}}

function el(tag, cls, txt) {{
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined && txt !== null) n.textContent = String(txt);
  return n;
}}

function matchesQuery(text) {{
  if (!state.query) return true;
  return text.toLowerCase().includes(state.query);
}}

function jumpTo(track, id) {{
  state.track = track;
  state.selectedId = id;
  state.query = '';
  document.getElementById('search-in').value = '';
  render();
  const target = document.getElementById(`item-${{track}}-${{id}}`);
  if (target) target.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
}}

function renderSidebar(items) {{
  const sb = document.getElementById('sidebar');
  sb.replaceChildren();
  if (state.track === 'hw') {{
    sb.appendChild(el('div', 'toc-group-hdr', 'Track 1 · Hardware Bring-Up'));
    for (const r of items) {{
      const btn = el('button', 'toc-item' + (state.selectedId === r.id ? ' is-active' : ''));
      btn.type = 'button';
      btn.append(
        el('span', '', `R${{r.id}} · ${{r.title.split(' (')[0]}}`),
        el('span', 'toc-sub', r.id < 10 ? `${{r.questions.length}}Q` : 'BOOT')
      );
      btn.addEventListener('click', () => {{
        state.selectedId = r.id;
        render();
        document.getElementById(`item-hw-${{r.id}}`)?.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
      }});
      sb.appendChild(btn);
    }}
  }} else if (state.track === 'course') {{
    let lastCh = -1;
    for (const p of items) {{
      if (p.chapter !== lastCh) {{
        lastCh = p.chapter;
        sb.appendChild(el('div', 'toc-group-hdr', DATA.chapter_titles[p.chapter] || `Chapter ${{p.chapter}}`));
      }}
      const btn = el('button', 'toc-item' + (state.selectedId === p.id ? ' is-active' : ''));
      btn.type = 'button';
      const rnd = p.chapter === 0 ? ['Watch', 'Copy', 'Do'][p.round] || '' : p.kind;
      btn.append(
        el('span', '', `#${{p.id + 1}} ${{p.title}}`),
        el('span', 'toc-sub', rnd)
      );
      btn.addEventListener('click', () => {{
        state.selectedId = p.id;
        render();
        document.getElementById(`item-course-${{p.id}}`)?.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
      }});
      sb.appendChild(btn);
    }}
  }} else {{
    sb.appendChild(el('div', 'toc-group-hdr', 'Drone Mining Funnel'));
    for (const d of items) {{
      const btn = el('button', 'toc-item' + (state.selectedId === d.tier ? ' is-active' : ''));
      btn.type = 'button';
      btn.append(el('span', '', `Tier ${{d.tier}} · ${{d.grid}}`), el('span', 'toc-sub', d.cost));
      btn.addEventListener('click', () => {{
        state.selectedId = d.tier;
        render();
        document.getElementById(`item-drone-${{d.tier}}`)?.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
      }});
      sb.appendChild(btn);
    }}
  }}
}}

function renderStepper(items, curIdx, idKey) {{
  const bar = el('div', 'stepper');
  const prevBtn = el('button', 'ctrl-btn', '← Previous');
  prevBtn.type = 'button';
  prevBtn.disabled = curIdx <= 0;
  prevBtn.addEventListener('click', () => {{
    state.selectedId = items[curIdx - 1][idKey];
    render();
    document.getElementById(`item-${{state.track}}-${{state.selectedId}}`)?.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
  }});
  const pos = el('span', 'mono toc-sub', `${{curIdx + 1}} / ${{items.length}}`);
  const nextBtn = el('button', 'ctrl-btn', 'Next →');
  nextBtn.type = 'button';
  nextBtn.disabled = curIdx >= items.length - 1;
  nextBtn.addEventListener('click', () => {{
    state.selectedId = items[curIdx + 1][idKey];
    render();
    document.getElementById(`item-${{state.track}}-${{state.selectedId}}`)?.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
  }});
  bar.append(prevBtn, pos, nextBtn);
  return bar;
}}

function buildUnitBoardPanel() {{
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs, txt) => {{
    const n = document.createElementNS(SVG_NS, tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (txt !== undefined) n.textContent = String(txt);
    return n;
  }};

  const panel = el('section', 'unit-panel');
  const head = el('div', 'unit-head');
  const title = el('div', 'unit-title');
  const onlineTxt = state.bringUpStep >= 11 ? 'CPU BOOTED (11/11)' : `${{state.bringUpStep}}/10 SUBSYSTEMS ONLINE`;
  title.append(
    el('span', '', 'Complete Machine Unit · BURNOUT Mainframe PCB'),
    el('span', 'pill ' + (state.bringUpStep >= 11 ? 'is-ok' : 'is-accent'), onlineTxt)
  );

  const ctrls = el('div', 'unit-controls');
  const sliderLbl = el('span', 'mono toc-sub', `Bring-Up Step: ${{state.bringUpStep}}/11`);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '11';
  slider.value = String(state.bringUpStep);
  slider.className = 'unit-slider';
  slider.setAttribute('aria-label', 'Simulate hardware bring-up progress');
  slider.addEventListener('input', (e) => {{
    stopUnitAnim();
    state.bringUpStep = Number(e.target.value);
    state.selectedId = Math.min(10, state.bringUpStep);
    render();
  }});

  const playBtn = el('button', 'ctrl-btn', state.animTimer ? '⏸ Pause' : '▶ Animate Bring-Up');
  playBtn.type = 'button';
  playBtn.addEventListener('click', () => {{
    if (state.animTimer) {{
      stopUnitAnim();
      render();
      return;
    }}
    if (state.bringUpStep >= 11) state.bringUpStep = 0;
    state.animTimer = setInterval(() => {{
      if (state.bringUpStep >= 11) {{
        stopUnitAnim();
        render();
        return;
      }}
      state.bringUpStep++;
      state.selectedId = Math.min(10, state.bringUpStep);
      render();
    }}, 850);
    render();
  }});
  ctrls.append(sliderLbl, slider, playBtn);
  head.append(title, ctrls);
  panel.appendChild(head);

  // Build Complete Unit PCB SVG (viewBox 860 x 370)
  const svg = s('svg', {{
    viewBox: '0 0 860 370',
    class: 'unit-svg',
    role: 'img',
    'aria-label': 'Complete BURNOUT mainframe circuit board showing how all 11 hardware bring-up stages connect into one machine',
  }});

  // Main PCB green-black substrate + brass mounting holes + silkscreen
  svg.appendChild(s('rect', {{ x: 6, y: 6, width: 848, height: 358, class: 'pcb-board' }}));
  for (const [cx, cy] of [[22, 22], [838, 22], [22, 348], [838, 348]]) {{
    svg.appendChild(s('circle', {{ cx, cy, r: 5.5, class: 'pcb-hole' }}));
  }}
  svg.appendChild(s('text', {{ x: 38, y: 25, class: 'pcb-silk' }}, 'BURNOUT MAINFRAME UNIT · REV 4.2 · EMP RECOVERY ARCHITECTURE'));

  // 4 Architectural Zones on the single PCB
  svg.appendChild(s('rect', {{ x: 24, y: 40, width: 196, height: 306, class: 'pcb-zone' }}));
  svg.appendChild(s('text', {{ x: 34, y: 55, class: 'pcb-zone-lbl' }}, 'ZONE 1 · POWER & CLOCKS'));

  svg.appendChild(s('rect', {{ x: 236, y: 40, width: 364, height: 186, class: 'pcb-zone' }}));
  svg.appendChild(s('text', {{ x: 246, y: 55, class: 'pcb-zone-lbl' }}, 'ZONE 2 · DRAM & CACHE MEMORY BUS'));

  svg.appendChild(s('rect', {{ x: 236, y: 238, width: 364, height: 108, class: 'pcb-zone' }}));
  svg.appendChild(s('text', {{ x: 246, y: 253, class: 'pcb-zone-lbl' }}, 'ZONE 3 · DISPLAY, SERIAL I/O & DMA'));

  svg.appendChild(s('rect', {{ x: 616, y: 40, width: 220, height: 306, class: 'pcb-zone' }}));
  svg.appendChild(s('text', {{ x: 626, y: 55, class: 'pcb-zone-lbl' }}, 'ZONE 4 · MAINFRAME CPU'));

  // External DC Power Jack entering left edge into R0
  svg.appendChild(s('rect', {{ x: 6, y: 84, width: 18, height: 32, fill: '#334155', stroke: '#94a3b8', 'stroke-width': 1.2 }}));
  svg.appendChild(s('text', {{ x: 30, y: 74, class: 'pcb-bus-lbl' }}, '+12V IN'));

  // Architectural Copper Traces (power rails in amber when lit, data/memory buses in green when lit)
  const traces = [
    {{ req: 0,  pwr: true,  d: 'M24 100 H44' }},                                   // DC In -> R0
    {{ req: 0,  pwr: true,  d: 'M122 126 V154' }},                                 // R0 PWR_EN -> R1 PMIC
    {{ req: 1,  pwr: true,  d: 'M122 214 V252' }},                                 // R1 PMIC -> R2 PERIPH_EN
    {{ req: 1,  pwr: true,  d: 'M200 176 H648 V124' }},                            // R1 4-Rail Power Spine -> CPU CORE
    {{ req: 2,  pwr: false, d: 'M200 282 H224 V98 H254' }},                        // R2 Clocks -> R3 DRAM_CFG
    {{ req: 2,  pwr: false, d: 'M200 296 H254' }},                                 // R2 Periph En -> R7 RX_SYNC
    {{ req: 3,  pwr: false, d: 'M394 98 H434' }},                                  // R3 DRAM_CFG -> R4 DRAM Bank
    {{ req: 4,  pwr: false, d: 'M510 126 V154' }},                                 // R4 DRAM Bank -> R6 Bad-Page Table
    {{ req: 4,  pwr: false, d: 'M584 98 H648' }},                                  // R4 -> CPU Memory Port
    {{ req: 5,  pwr: false, d: 'M726 248 V266' }},                                 // CPU -> R5 OLED Status Bezel
    {{ req: 6,  pwr: false, d: 'M434 182 H394' }},                                 // R6 Page Table -> R9 Spare-Row PPR
    {{ req: 7,  pwr: false, d: 'M394 298 H434' }},                                 // R7 RX_SYNC -> R8 DMA_RING
    {{ req: 8,  pwr: false, d: 'M584 298 H628 V212 H648' }},                       // R8 DMA_RING -> CPU DMA Port
    {{ req: 9,  pwr: false, d: 'M324 210 V224 H608 V162 H648' }},                  // R9 PPR_MAP -> CPU Clean RAM Bus
  ];

  for (const tr of traces) {{
    const isLit = state.bringUpStep > tr.req;
    const isAct = state.bringUpStep === tr.req;
    const cls = 'pcb-bus' + (tr.pwr ? ' is-pwr' : '') + (isLit ? ' is-lit' : (isAct ? ' is-active' : ''));
    svg.appendChild(s('path', {{ d: tr.d, class: cls }}));
  }}

  // Bus Silkscreen Labels
  svg.appendChild(s('text', {{ x: 416, y: 171, class: 'pcb-bus-lbl' }}, '3V3 / 1V8 / DDR / CORE RAILS'));
  svg.appendChild(s('text', {{ x: 594, y: 92, class: 'pcb-bus-lbl' }}, 'MEM BUS'));
  svg.appendChild(s('text', {{ x: 594, y: 292, class: 'pcb-bus-lbl' }}, 'DMA'));

  // All 11 Hardware Subsystems placed physically on the unit PCB
  const chips = [
    // Zone 1: Power & Clocks (Left)
    {{ id: 0,  x: 44,  y: 72,  w: 156, h: 54, tag: 'R0 · 1-BIT',  name: 'PWR_EN',    sub: 'Power-On Latch' }},
    {{ id: 1,  x: 44,  y: 154, w: 156, h: 60, tag: 'R1 · 4-BIT',  name: 'FAULT_CLR', sub: '4-Rail PMIC' }},
    {{ id: 2,  x: 44,  y: 252, w: 156, h: 60, tag: 'R2 · 8-BIT',  name: 'PERIPH_EN', sub: 'Clock & Bus Gate' }},

    // Zone 2: Memory & Cache (Center-Top)
    {{ id: 3,  x: 254, y: 72,  w: 140, h: 54, tag: 'R3 · 1×8',    name: 'DRAM_CFG',  sub: 'MMIO Ctrl Reg' }},
    {{ id: 4,  x: 434, y: 72,  w: 150, h: 54, tag: 'R4 · 12×8',   name: 'DRAM BANK', sub: 'Bank 1 Scrubber' }},
    {{ id: 9,  x: 254, y: 154, w: 140, h: 56, tag: 'R9 · 32×32',  name: 'PPR_MAP',   sub: 'Spare-Row Remap' }},
    {{ id: 6,  x: 434, y: 154, w: 150, h: 56, tag: 'R6 · 16×32',  name: 'PAGE_TBL',  sub: 'L2 Bad-Page Map' }},

    // Zone 3: Serial I/O & DMA (Center-Bottom)
    {{ id: 7,  x: 254, y: 270, w: 140, h: 56, tag: 'R7 · 12×8',   name: 'RX_SYNC',   sub: 'Serial Bit-Slip' }},
    {{ id: 8,  x: 434, y: 270, w: 150, h: 56, tag: 'R8 · 16×32',  name: 'DMA_RING',  sub: 'Circular DMA' }},

    // Zone 4: Mainframe CPU & Status OLED Bezel (Right)
    {{ id: 10, x: 648, y: 76,  w: 156, h: 172, tag: 'R10 · RESET', name: 'CPU CORE',  sub: 'RV32I Mainframe' }},
    {{ id: 5,  x: 648, y: 266, w: 156, h: 64,  tag: 'R5 · 16×16',  name: 'OLED VRAM', sub: 'Status Display' }},
  ];

  for (const c of chips) {{
    const isDone = state.bringUpStep > c.id;
    const isAct = state.bringUpStep === c.id;
    const isSel = state.selectedId === c.id;
    const cls = 'pcb-ic' + (isDone ? ' is-done' : (isAct ? ' is-active' : '')) + (isSel ? ' is-selected' : '');
    const g = s('g', {{ class: cls, tabindex: '0', role: 'button', 'aria-label': `R${{c.id}} ${{c.name}} — ${{c.sub}}` }});

    // IC pins
    const pins = c.id === 10 ? 7 : 5;
    for (let i = 0; i < pins; i++) {{
      const px = c.x + 14 + i * ((c.w - 28) / (pins - 1));
      g.appendChild(s('line', {{ x1: px, y1: c.y - 4, x2: px, y2: c.y, class: 'pcb-ic-pin' }}));
      g.appendChild(s('line', {{ x1: px, y1: c.y + c.h, x2: px, y2: c.y + c.h + 4, class: 'pcb-ic-pin' }}));
    }}
    if (c.id === 10) {{
      for (let i = 0; i < 6; i++) {{
        const py = c.y + 18 + i * ((c.h - 36) / 5);
        g.appendChild(s('line', {{ x1: c.x - 4, y1: py, x2: c.x, y2: py, class: 'pcb-ic-pin' }}));
        g.appendChild(s('line', {{ x1: c.x + c.w, y1: py, x2: c.x + c.w + 4, y2: py, class: 'pcb-ic-pin' }}));
      }}
    }}

    g.appendChild(s('rect', {{ x: c.x, y: c.y, width: c.w, height: c.h, class: 'pcb-ic-body' }}));
    g.appendChild(s('rect', {{ x: c.x + c.w - 14, y: c.y + 7, width: 7, height: 7, class: 'pcb-led' }}));

    g.appendChild(s('text', {{ x: c.x + 10, y: c.y + 15, class: 'pcb-ic-tag' }}, c.tag));
    g.appendChild(s('text', {{ x: c.x + 10, y: c.y + 33, class: 'pcb-ic-name' }}, c.name));
    const stText = isDone ? '● ONLINE' : (isAct ? '◐ NEXT TO REPAIR' : c.sub);
    g.appendChild(s('text', {{ x: c.x + 10, y: c.y + 47, class: 'pcb-ic-sub' }}, stText));

    // Special visual details inside key ICs
    if (c.id === 10) {{
      // CPU internal die square
      g.appendChild(s('rect', {{ x: c.x + 26, y: c.y + 66, width: c.w - 52, height: 68, fill: isDone ? '#052e16' : '#0f172a', stroke: isDone ? '#22c55e' : '#475569', 'stroke-width': 1.5 }}));
      g.appendChild(s('text', {{ x: c.x + c.w / 2, y: c.y + 98, 'text-anchor': 'middle', class: 'pcb-ic-name' }}, isDone ? 'BOOTED' : 'HALTED'));
      g.appendChild(s('text', {{ x: c.x + c.w / 2, y: c.y + 114, 'text-anchor': 'middle', class: 'pcb-ic-sub' }}, isDone ? 'ECALL OK' : 'RESET HELD'));
    }} else if (c.id === 5) {{
      // Mini 4x4 OLED display panel inside R5
      const ox = c.x + c.w - 42;
      const oy = c.y + 20;
      g.appendChild(s('rect', {{ x: ox, y: oy, width: 32, height: 28, class: 'pcb-oled-bg' }}));
      const pat = [0,1,1,0, 1,1,1,1, 1,0,0,1, 0,1,1,0];
      for (let py = 0; py < 4; py++) {{
        for (let px = 0; px < 4; px++) {{
          g.appendChild(s('rect', {{
            x: ox + 4 + px * 6.5, y: oy + 4 + py * 5.5, width: 4.5, height: 4,
            class: 'pcb-oled-px' + (pat[py * 4 + px] ? ' is-on' : ''),
          }}));
        }}
      }}
    }}

    const selectChip = () => {{
      stopUnitAnim();
      state.selectedId = c.id;
      render();
      document.getElementById(`item-hw-${{c.id}}`)?.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
    }};
    g.addEventListener('click', selectChip);
    g.addEventListener('keydown', (ev) => {{
      if (ev.key === 'Enter' || ev.key === ' ') {{ ev.preventDefault(); selectChip(); }}
    }});
    svg.appendChild(g);
  }}

  const wrap = el('div', 'unit-svg-wrap');
  wrap.appendChild(svg);
  panel.appendChild(wrap);

  const foot = el('div', 'unit-footer');
  const activeRegion = DATA.regions[state.selectedId] || DATA.regions[0];
  const activeEdu = DATA.stage_edu[state.selectedId] || {{ hw: '' }};
  foot.appendChild(el('div', '', `Selected: R${{activeRegion.id}} · ${{activeRegion.title}} — ${{activeEdu.hw}}`));

  const leg = el('div', 'unit-legend');
  for (const [cls, lbl] of [['leg-off', 'Offline'], ['leg-act', 'Next to Repair'], ['leg-on', 'Online']]) {{
    const sp = el('span', '');
    sp.append(el('span', 'leg-dot ' + cls), document.createTextNode(lbl));
    leg.appendChild(sp);
  }}
  foot.appendChild(leg);
  panel.appendChild(foot);
  return panel;
}}

function stopUnitAnim() {{
  if (state.animTimer) {{
    clearInterval(state.animTimer);
    state.animTimer = null;
  }}
}}

function renderHwTrack(main) {{
  const items = DATA.regions.filter(r => {{
    const edu = DATA.stage_edu[r.id] || {{ hw: '', rule: '', how: '' }};
    return matchesQuery(`${{r.title}} ${{r.req_insn}} ${{r.fix_hint}} ${{edu.hw}} ${{edu.rule}} ${{edu.how}} R${{r.id}}`);
  }});
  renderSidebar(items);

  const totalQs = DATA.regions.reduce((a, r) => a + r.questions.length, 0);
  const strip = el('div', 'summary-strip');
  strip.append(
    statBox('Track 1 Stages', '10 Hardware + CPU Boot'),
    statBox('Verification Quizzes', `${{totalQs}} Total Questions`),
    statBox('Total Bounties (Base)', `${{DATA.regions.reduce((a, r) => a + r.bytes_reward, 0).toLocaleString()}} B`),
    statBox('Progression Rule', 'Sequential · 0 B Gate')
  );
  main.appendChild(strip);
  main.appendChild(buildUnitBoardPanel());

  if (items.length === 0) {{
    main.appendChild(el('div', 'empty-msg', 'No hardware stages match your filter.'));
    return;
  }}

  const visible = state.singleMode
    ? [items.find(x => x.id === state.selectedId) || items[0]]
    : items;

  for (const r of visible) {{
    const idx = items.findIndex(x => x.id === r.id);
    const card = el('article', 'card');
    card.id = `item-hw-${{r.id}}`;

    const head = el('div', 'card-head');
    const title = el('div', 'card-title');
    title.append(
      el('span', 'pill is-accent', `R${{r.id}}`),
      el('span', '', r.title)
    );
    const right = el('div', 'meta-row');
    right.append(
      el('span', 'pill is-ok', `+${{r.bytes_reward.toLocaleString()}} B`),
      el('span', 'pill', `Par ${{r.par_size}} ops`),
      el('span', 'pill', r.needs_loops ? 'Loops Required' : 'Straight-line OK')
    );
    head.append(title, right);

    const body = el('div', 'card-body');
    const edu = DATA.stage_edu[r.id];
    if (edu) {{
      const grid = el('div', 'edu-grid');
      grid.append(
        el('div', 'edu-k', 'Hardware'), el('div', '', edu.hw),
        el('div', 'edu-k', 'How it works'), el('div', '', edu.rule),
        el('div', 'edu-k', 'Target Op'), el('div', 'mono', edu.how)
      );
      body.appendChild(grid);
    }}

    // Unlock requirements + jump to Track 2 lesson
    const reqRow = el('div', 'meta-row');
    reqRow.appendChild(el('strong', '', 'Required to pass:'));
    const reqGroups = [];
    for (let g = 0; g < 8; g++) {{
      if ((r.req_ig_mask >> g) & 1) {{
        const ig = igById.get(g);
        if (ig) reqGroups.push(ig);
      }}
    }}
    if (reqGroups.length) {{
      for (const ig of reqGroups) {{
        const btn = el('button', 'jump-link', `Unlock ${{ig.label}} (Ch ${{ig.chapter}} · Puzzle #${{ig.lesson_puzzle + 1}}) →`);
        btn.type = 'button';
        btn.addEventListener('click', () => jumpTo('course', ig.lesson_puzzle));
        reqRow.appendChild(btn);
      }}
    }} else {{
      reqRow.appendChild(el('span', 'pill is-ok', 'Repair R0–R9 to unlock CPU Boot'));
    }}
    reqRow.appendChild(el('span', 'pill', `Budgets: Hard ${{r.budgets.hard}} · Norm ${{r.budgets.normal}} · Relx ${{r.budgets.relaxed}} · Easy ${{r.budgets.easy}}`));
    body.appendChild(reqRow);

    if (r.id < 10) {{
      body.appendChild(el('pre', 'code-box', r.preload));

      // Every Verification Quiz Question
      const qWrap = el('div', 'q-list');
      for (const q of r.questions) {{
        const qc = el('div', 'q-card');
        qc.appendChild(el('div', 'q-head', `Verification Question ${{q.q}} of ${{r.questions.length}} · ${{q.rows_total}} row${{q.rows_total === 1 ? '' : 's'}} × ${{r.bits}}-bit`));
        const tbl = el('table', 'bit-table');
        const thead = el('thead');
        const hr = el('tr');
        for (const htxt of ['Row', 'BAD (Input)', 'GOOD (Target)', 'XOR Diff', 'Hex (BAD → GOOD)']) {{
          hr.appendChild(el('th', '', htxt));
        }}
        thead.appendChild(hr);
        tbl.appendChild(thead);

        const tbody = el('tbody');
        for (const row of q.sample_rows) {{
          const tr = el('tr');
          const diff = ((row.bad ^ row.good) >>> 0);
          tr.append(
            el('td', '', `Row ${{row.row}}`),
            el('td', 'bad-val', fmtBin(row.bad, r.bits)),
            el('td', 'good-val', fmtBin(row.good, r.bits)),
            el('td', '', fmtBin(diff, r.bits)),
            el('td', '', `${{fmtHex(row.bad, r.bits)}} → ${{fmtHex(row.good, r.bits)}}`)
          );
          tbody.appendChild(tr);
        }}
        if (q.rows_total > q.sample_rows.length) {{
          const tr = el('tr');
          const td = el('td', 'toc-sub', `… +${{q.rows_total - q.sample_rows.length}} more rows in this region`);
          td.colSpan = 5;
          tr.appendChild(td);
          tbody.appendChild(tr);
        }}
        tbl.appendChild(tbody);
        qc.appendChild(tbl);
        qWrap.appendChild(qc);
      }}
      body.appendChild(qWrap);
    }}

    body.appendChild(renderStepper(items, idx, 'id'));
    card.append(head, body);
    main.appendChild(card);
  }}
}}

function renderCourseTrack(main) {{
  const items = DATA.puzzles.filter(p =>
    matchesQuery(`${{p.title}} ${{p.intro}} ${{p.goal}} ${{p.hint}} ${{p.allowed_ops.join(' ')}} ch${{p.chapter}} #${{p.id + 1}}`)
  );
  renderSidebar(items);

  const strip = el('div', 'summary-strip');
  strip.append(
    statBox('Total Lessons / Puzzles', `${{DATA.puzzles.length}}`),
    statBox('Chapters', 'Ch 0 (Boot Camp) + Ch 1–9'),
    statBox('Instruction Groups', `${{DATA.insn_groups.length}} Unlock Bridges`),
    statBox('Matching Filter', `${{items.length}} shown`)
  );
  main.appendChild(strip);

  if (items.length === 0) {{
    main.appendChild(el('div', 'empty-msg', 'No course lessons match your filter.'));
    return;
  }}

  const visible = state.singleMode
    ? [items.find(x => x.id === state.selectedId) || items[0]]
    : items;

  let lastCh = -1;
  for (const p of visible) {{
    const idx = items.findIndex(x => x.id === p.id);
    if (!state.singleMode && p.chapter !== lastCh) {{
      lastCh = p.chapter;
      const chBanner = el('div', 'chapter-banner');
      chBanner.appendChild(el('h2', '', DATA.chapter_titles[p.chapter] || `Chapter ${{p.chapter}}`));
      const linked = regionsByChapter.get(p.chapter) || [];
      if (linked.length) {{
        const row = el('div', 'meta-row');
        for (const r of linked) {{
          const b = el('button', 'jump-link', `Feeds R${{r.id}} · ${{r.title.split(' (')[0]}} →`);
          b.type = 'button';
          b.addEventListener('click', () => jumpTo('hw', r.id));
          row.appendChild(b);
        }}
        chBanner.appendChild(row);
      }}
      main.appendChild(chBanner);
    }}

    const card = el('article', 'card');
    card.id = `item-course-${{p.id}}`;

    const head = el('div', 'card-head');
    const title = el('div', 'card-title');
    title.append(
      el('span', 'pill is-accent', `#${{p.id + 1}}`),
      el('span', '', p.title)
    );
    if (p.chapter === 0) {{
      const rnd = ['Watch', 'Copy', 'Do'][p.round] || 'Step';
      title.appendChild(el('span', 'pill is-warn', `Lesson ${{p.lesson + 1}} · ${{rnd}}`));
    }} else {{
      title.appendChild(el('span', 'pill', `Ch ${{p.chapter}} · ${{p.kind.toUpperCase()}}`));
    }}

    const right = el('div', 'meta-row');
    right.append(
      el('span', 'pill is-ok', `Par ${{p.par_lines}}L / ${{p.par_cycles}}c`),
      el('span', 'pill', `${{p.nsets}} test set${{p.nsets === 1 ? '' : 's'}}`)
    );
    head.append(title, right);

    const body = el('div', 'card-body');
    const grid = el('div', 'edu-grid');
    if (p.intro) grid.append(el('div', 'edu-k', 'Lesson'), el('div', '', p.intro));
    if (p.goal) grid.append(el('div', 'edu-k', 'Goal'), el('div', '', p.goal));
    if (p.bonus) grid.append(el('div', 'edu-k', 'Bonus'), el('div', '', p.bonus));
    body.appendChild(grid);

    if (p.regs.length) {{
      const tbl = el('table', 'bit-table');
      const thead = el('thead');
      const hr = el('tr');
      for (const htxt of ['Register', 'Role', 'Initial Value', 'Expected (Want)']) hr.appendChild(el('th', '', htxt));
      thead.appendChild(hr);
      tbl.appendChild(thead);
      const tbody = el('tbody');
      for (const rg of p.regs) {{
        const tr = el('tr');
        const roleTxt = rg.role === 1 ? 'IN' : rg.role === 2 ? 'OUT' : 'INIT';
        tr.append(
          el('td', '', rg.name),
          el('td', '', roleTxt),
          el('td', '', `${{rg.in}} (0x${{(rg.in >>> 0).toString(16).toUpperCase()}})`),
          el('td', rg.role === 2 ? 'good-val' : '', rg.role === 2 ? `${{rg.want}} (0x${{(rg.want >>> 0).toString(16).toUpperCase()}})` : '—')
        );
        tbody.appendChild(tr);
      }}
      tbl.appendChild(tbody);
      body.appendChild(tbl);
    }}

    if (p.allowed_ops.length) {{
      const opsWrap = el('div', 'ops-row');
      opsWrap.appendChild(el('span', 'edu-k', 'Allowed ops:'));
      for (const op of p.allowed_ops) opsWrap.appendChild(el('span', 'op-chip', op));
      body.appendChild(opsWrap);
    }}

    if (p.hint) {{
      const det = el('details', 'hint-details');
      det.append(el('summary', '', '💡 Show Lesson Hint'), el('p', '', p.hint));
      body.appendChild(det);
    }}

    body.appendChild(renderStepper(items, idx, 'id'));
    card.append(head, body);
    main.appendChild(card);
  }}
}}

function renderDroneTrack(main) {{
  const items = DATA.drone_tiers.filter(d =>
    matchesQuery(`${{d.grid}} ${{d.unlocks}} ${{d.goal}} ${{d.code}}`)
  );
  renderSidebar(items);

  const strip = el('div', 'summary-strip');
  strip.append(
    statBox('Drone Board Tiers', '5 Expansions (1×1 → 8×8)'),
    statBox('Shared Economy', 'Drone Bytes + Hardware Bounties'),
    statBox('Funnel Rule', '2×1 Unlocks MOVE, li & j')
  );
  main.appendChild(strip);

  const visible = state.singleMode
    ? [items.find(x => x.tier === state.selectedId) || items[0]]
    : items;

  for (const d of visible) {{
    const idx = items.findIndex(x => x.tier === d.tier);
    const card = el('article', 'card');
    card.id = `item-drone-${{d.tier}}`;

    const head = el('div', 'card-head');
    const title = el('div', 'card-title');
    title.append(el('span', 'pill is-accent', `Tier ${{d.tier}}`), el('span', '', d.grid));
    head.append(title, el('span', 'pill is-ok', d.cost));

    const body = el('div', 'card-body');
    const grid = el('div', 'edu-grid');
    grid.append(
      el('div', 'edu-k', 'Unlocks'), el('div', 'mono', d.unlocks),
      el('div', 'edu-k', 'Funnel Goal'), el('div', '', d.goal)
    );
    body.append(grid, el('pre', 'code-box', d.code), renderStepper(items, idx, 'tier'));
    card.append(head, body);
    main.appendChild(card);
  }}
}}

function statBox(lbl, val) {{
  const d = el('div', 'stat-card');
  d.append(el('div', 'stat-lbl', lbl), el('div', 'stat-val', val));
  return d;
}}

function render() {{
  document.documentElement.dataset.theme = state.theme;
  for (const b of document.querySelectorAll('.tab-btn')) {{
    b.classList.toggle('is-on', b.dataset.track === state.track);
  }}
  document.getElementById('mode-btn').textContent = state.singleMode ? 'Mode: Step-by-Step' : 'Mode: All';
  const main = document.getElementById('main');
  main.replaceChildren();
  if (state.track === 'hw') renderHwTrack(main);
  else if (state.track === 'course') renderCourseTrack(main);
  else renderDroneTrack(main);
}}

for (const b of document.querySelectorAll('.tab-btn')) {{
  b.addEventListener('click', () => {{
    state.track = b.dataset.track;
    state.selectedId = 0;
    render();
    window.scrollTo({{ top: 0, behavior: 'smooth' }});
  }});
}}
document.getElementById('search-in').addEventListener('input', (e) => {{
  state.query = e.target.value.trim().toLowerCase();
  render();
}});
document.getElementById('mode-btn').addEventListener('click', () => {{
  state.singleMode = !state.singleMode;
  render();
}});
document.getElementById('theme-btn').addEventListener('click', () => {{
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  render();
}});

render();
</script>
</body>
</html>
"""


def main() -> None:
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else (REPO / "docs/roadmap.html")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    data = dump_curriculum_json()
    html_out = build_html(data)
    out_path.write_text(html_out, encoding="utf-8")
    print(f"Generated {out_path} ({len(html_out):,} bytes): "
          f"{len(data['regions'])} hardware stages, {len(data['puzzles'])} lessons, {len(DRONE_TIERS)} drone tiers.")


if __name__ == "__main__":
    main()
